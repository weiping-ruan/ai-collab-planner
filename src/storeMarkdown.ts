import type {
  GroupKind,
  GrowthKind,
  NodeStatus,
  PlanDialog,
  PlanDialogSection,
  PlanNode,
  PlannerTask,
  TagSchemaKey,
  TagSchemaOption,
  TaskProjectLink
} from './storeTypes';

export interface MarkdownExporterDeps {
  ensureTaskDialogs(task: PlannerTask): boolean;
  resolveGroupKind(dlg?: Partial<PlanDialog> | null): GroupKind;
  getGroupDisplayIcon(dlg?: Partial<PlanDialog> | null): string;
  getDialogDisplayLabel(dlg?: Partial<PlanDialog> | null): string;
  getNodeDisplayTitle(node: Partial<PlanNode>): string;
  getInheritedParentTask(task?: PlannerTask | null, allTasks?: PlannerTask[] | null): PlannerTask | undefined;
  getEffectiveTaskProjectLinks(
    task?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null,
    inheritedParent?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null
  ): TaskProjectLink[];
  normalizeTaskDescription(raw: unknown): string | undefined;
  getDefaultTagSchema(): TagSchemaKey[];
  formatSchemaTagSummaryLabel(key: TagSchemaKey, opt: TagSchemaOption): string;
}

export interface MarkdownExporter {
  taskToMarkdown(task: PlannerTask, tagSchema?: TagSchemaKey[], allTasks?: PlannerTask[]): string;
}

export function createMarkdownExporter(deps: MarkdownExporterDeps): MarkdownExporter {
  const {
    ensureTaskDialogs,
    resolveGroupKind,
    getGroupDisplayIcon,
    getDialogDisplayLabel,
    getNodeDisplayTitle,
    getInheritedParentTask,
    getEffectiveTaskProjectLinks,
    normalizeTaskDescription
  } = deps;

  const STATUS_LABELS: Record<NodeStatus, string> = {
    draft: '○ 待撰写',
    reviewing: '◷ 排队中',
    waiting: '◔ AI正在跑',
    done: '✓ 完成'
  };

  const GROWTH_LABELS: Record<GrowthKind, string> = {
    main: '主线/顺延',
    deepen: '↳ 深挖追问',
    bundle: '⏭ 顺延下步',
    unexpected: '⚡ 意外转入'
  };

  function taskToMarkdown(task: PlannerTask, tagSchema?: TagSchemaKey[], allTasks?: PlannerTask[]): string {
    const flatNodes: PlanNode[] = [];
    const collectFlat = (nodes: PlanNode[], parentEffSid: string) => {
      for (const n of nodes) {
        const effSid = (n.sessionId || '').trim() || (n.dialogMode === 'new' ? '' : parentEffSid);
        flatNodes.push(n.sessionId || !effSid || n.dialogMode === 'new' ? { ...n } : { ...n, sessionId: effSid });
        if (n.children?.length) collectFlat(n.children, effSid);
      }
    };
    const rootSidFlat = (task.rootSessionId || '').trim();
    collectFlat(task.nodes || [], rootSidFlat);

    const normalizedTask: PlannerTask = {
      ...task,
      dialogs: (task.dialogs || []).map((d) => ({ ...d })),
      nodes: flatNodes
    };
    ensureTaskDialogs(normalizedTask);

    interface MdGroup {
      id: string;
      label: string;
      kind: GroupKind;
      aiTool: string;
      workspacePaths: string[];
      logFilePath: string;
      isNewDialog: boolean;
      archived: boolean;
      sections: PlanDialogSection[];
      contextSummary: string;
      realNeed: string;
      assetValue: string;
      nodes: PlanNode[];
    }
    const rootSid = (normalizedTask.rootSessionId || '').trim();
    const groupMap = new Map<string, MdGroup>();
    const groups: MdGroup[] = [];

    for (const dlg of normalizedTask.dialogs || []) {
      const gKind = resolveGroupKind(dlg);
      const icon = getGroupDisplayIcon(dlg);
      const archived = Boolean(dlg.archived);
      const aiTool = (dlg.aiTool || '').trim();
      const aiTag = aiTool ? ` · \`${aiTool}\`` : '';
      const label =
        gKind === 'topic'
          ? `${icon} ${(dlg.title || '').trim() || '草稿箱'}${aiTag} · \`草稿\``
          : `${icon} ${(dlg.title || '').trim() || '对话'}${aiTag} · ${dlg.sessionId ? `\`${dlg.sessionId}\`` : '`待填编号`'}`;
      const g: MdGroup = {
        id: dlg.id,
        label,
        kind: gKind,
        aiTool,
        workspacePaths: gKind !== 'topic' && Array.isArray(dlg.workspacePaths) ? dlg.workspacePaths : [],
        logFilePath: (dlg.logFilePath || '').trim(),
        isNewDialog: false,
        archived,
        sections: gKind !== 'topic' && Array.isArray(dlg.sections) ? dlg.sections : [],
        contextSummary: (dlg.contextSummary || '').trim(),
        realNeed: (dlg.realNeed || '').trim(),
        assetValue: (dlg.assetValue || '').trim(),
        nodes: []
      };
      groupMap.set(dlg.id, g);
      groups.push(g);
    }

    for (const node of normalizedTask.nodes) {
      const g = node.dialogId ? groupMap.get(node.dialogId) : groups[0];
      if (g) {
        g.nodes.push(node);
      }
    }

    interface MdTreeEntry {
      node: PlanNode;
      depth: number;
      treeNum: string;
    }

    const dlgNameMap = new Map<string, string>();
    for (const dlg of normalizedTask.dialogs || []) {
      dlgNameMap.set(dlg.id, getDialogDisplayLabel(dlg));
    }
    const groupEntriesMap = new Map<string, MdTreeEntry[]>();
    const titleMap = new Map<string, string>();

    for (const g of groups) {
      const inGroupIds = new Set(g.nodes.map((n) => n.id));
      const childrenByParent = new Map<string, PlanNode[]>();
      const roots: PlanNode[] = [];

      for (const n of g.nodes) {
        const pid = n.parentId && inGroupIds.has(n.parentId) && n.parentId !== n.id ? n.parentId : '';
        if (pid) {
          const list = childrenByParent.get(pid) ?? [];
          list.push(n);
          childrenByParent.set(pid, list);
        } else {
          roots.push(n);
        }
      }

      const built: MdTreeEntry[] = [];
      const visit = (nodes: PlanNode[], depth: number, prefix: string) => {
        nodes.forEach((n, idx) => {
          const treeNum = prefix ? `${prefix}.${idx + 1}` : `${idx + 1}`;
          built.push({ node: n, depth, treeNum });
          const kids = childrenByParent.get(n.id) ?? [];
          if (kids.length > 0) visit(kids, depth + 1, treeNum);
        });
      };
      visit(roots, 0, '');
      groupEntriesMap.set(g.id, built);

      const dTitle = dlgNameMap.get(g.id) || '对话';
      for (const e of built) {
        titleMap.set(e.node.id, `[${dTitle}] #${e.treeNum} ${getNodeDisplayTitle(e.node)}`);
      }
    }

    const originPrompt = (normalizedTask.firstPrompt || '').trim() || (flatNodes[0]?.promptText || '').trim();
    const lines: string[] = [];
    const archivedBadge = normalizedTask.archived ? '[📦 已归档] ' : '';
    const inheritedParent = getInheritedParentTask(normalizedTask, allTasks);
    lines.push(`# ${archivedBadge}${normalizedTask.title || '未命名任务'}`);
    lines.push('');
    if (inheritedParent) {
      lines.push(`- **隶属主主题**: ${inheritedParent.title || inheritedParent.id}`);
    }
    const taskLinks = getEffectiveTaskProjectLinks(normalizedTask, inheritedParent);
    const taskDescription = normalizeTaskDescription(normalizedTask.description);
    const taskGoal = normalizeTaskDescription(normalizedTask.goalSummary);
    const taskConstraints = normalizeTaskDescription(normalizedTask.constraintsNotes);
    const taskMeta = (Array.isArray(normalizedTask.customMeta) ? normalizedTask.customMeta : [])
      .map((m) => ({ k: (m.key || '').trim(), v: (m.value || '').trim() }))
      .filter((m) => Boolean(m.k || m.v));
    if (taskLinks.length === 1 && !taskLinks[0].title) {
      lines.push(`- **关联项目库**: \`${taskLinks[0].path}\``);
    } else if (taskLinks.length > 0) {
      lines.push(`- **关联项目库**:`);
      for (const lnk of taskLinks) {
        lines.push(lnk.title ? `  - ${lnk.title}: \`${lnk.path}\`` : `  - \`${lnk.path}\``);
      }
    }
    if (taskDescription) {
      lines.push(`- **任务说明**: ${taskDescription.includes('\n') ? '' : taskDescription}`);
      if (taskDescription.includes('\n')) {
        lines.push('');
        lines.push(`> ${taskDescription.replace(/\n/g, '\n> ')}`);
      }
    }
    if (taskGoal) {
      lines.push(`- **核心目标与完成标准**: ${taskGoal.includes('\n') ? '' : taskGoal}`);
      if (taskGoal.includes('\n')) {
        lines.push('');
        lines.push(`> ${taskGoal.replace(/\n/g, '\n> ')}`);
      }
    }
    if (taskConstraints) {
      lines.push(`- **关键约束与备忘**: ${taskConstraints.includes('\n') ? '' : taskConstraints}`);
      if (taskConstraints.includes('\n')) {
        lines.push('');
        lines.push(`> ${taskConstraints.replace(/\n/g, '\n> ')}`);
      }
    }
    if (taskMeta.length > 0) {
      lines.push(
        `- **任务扩展信息**: ${taskMeta.map((m) => (m.k && m.v ? `${m.k}: ${m.v}` : m.k || m.v)).join(' ｜ ')}`
      );
    }
    const aiNotes = normalizeTaskDescription(normalizedTask.aiConfig?.manualNotes);
    const aiSnap = normalizedTask.aiConfig?.snapshot;
    if (aiNotes || (aiSnap && aiSnap.tools.some((t) => t.configured))) {
      const activeTools = (aiSnap?.tools || [])
        .filter((t) => t.configured)
        .map((t) => `${t.label}(${t.activeSkillCount} Skill / ${t.activeRuleCount} 规则${t.shelvedCount ? ` / ${t.shelvedCount} 已忽略或未启用` : ''})`);
      if (activeTools.length > 0) {
        lines.push(`- **AI 工具配置概览**: ${activeTools.join(' ｜ ')}`);
      }
      if (aiNotes) {
        lines.push(`- **本项目用 AI 必看备注**: ${aiNotes.replace(/\n+/g, ' / ')}`);
      }
    }
    lines.push(`- **主对话编号**: \`${rootSid || '未绑定'}\``);
    if (originPrompt) {
      lines.push(`- **第 1 轮起始指令**:`);
      lines.push('');
      lines.push(`> ${originPrompt.replace(/\n/g, '\n> ')}`);
    }
    lines.push('');
    lines.push('## 一、按主题待办与对话框推进');
    lines.push('');

    const activeMdGroups = groups.filter((g) => !g.archived);
    const archivedMdGroups = groups.filter((g) => g.archived);
    const appendMdGroup = (g: MdGroup, prefixArchivedTag = false) => {
      lines.push(`### ${prefixArchivedTag ? '[已归档] ' : ''}${g.label}`);
      lines.push('');
      let hasMetaOrInsight = false;
      if (g.workspacePaths.length > 0) {
        hasMetaOrInsight = true;
        lines.push(`- **📁 本对话权限目录（快照）**：${g.workspacePaths.map((p) => `\`${p}\``).join('、')}`);
      }
      if (g.logFilePath) {
        hasMetaOrInsight = true;
        lines.push(`- **📂 本地对话文件（真实上下文基准）**：\`${g.logFilePath}\``);
      }
      const insightPairs: [string, string][] = [
        ['🗺 线性分段与续接雷达', g.contextSummary],
        ['💎 纵向提炼·真实需求', g.realNeed],
        ['🏛 高价值资产与沉淀', g.assetValue]
      ];
      for (const [heading, text] of insightPairs) {
        if (!text) continue;
        hasMetaOrInsight = true;
        const singleLine = !text.includes('\n');
        if (singleLine) {
          lines.push(`- **${heading}**：${text}`);
        } else {
          lines.push(`- **${heading}**：`);
          lines.push('');
          for (const tLine of text.split('\n')) {
            lines.push(`  > ${tLine}`);
          }
        }
      }
      if (hasMetaOrInsight) lines.push('');
      const entries = groupEntriesMap.get(g.id) ?? [];
      if (entries.length === 0) {
        lines.push(g.kind === 'topic' ? '_（此草稿箱尚无条目）_' : '_（此对话尚无记录）_');
        lines.push('');
        return;
      }
      const sectionTitleById = new Map<string, string>();
      for (const sec of g.sections) {
        sectionTitleById.set(sec.id, sec.title);
      }
      let lastSectionKey: string | undefined;
      entries.forEach((entry, idx) => {
        const { node, depth, treeNum } = entry;
        if (g.kind !== 'topic' && g.sections.length > 0 && depth === 0) {
          const secKey = node.sectionId && sectionTitleById.has(node.sectionId) ? node.sectionId : '__plain__';
          if (secKey !== lastSectionKey) {
            const prevKey = lastSectionKey;
            lastSectionKey = secKey;
            if (secKey === '__plain__') {
              if (prevKey !== undefined) {
                if (idx > 0) lines.push('');
                lines.push('#### ↳ 独立需求条（未分组）');
                lines.push('');
              }
            } else {
              if (idx > 0) lines.push('');
              lines.push(`#### 📂 需求分段：${sectionTitleById.get(secKey)}`);
              lines.push('');
            }
          }
        }
        const pad = '  '.repeat(depth);
        const statusLabel = STATUS_LABELS[node.status] ?? STATUS_LABELS.draft;
        if (g.kind === 'topic') {
          const topicHeading = `${pad}- **#${treeNum} [${statusLabel}]** ${getNodeDisplayTitle(node)}`;
          lines.push(topicHeading);
        } else {
          const dialogLabel =
            depth > 0
              ? '💬 同对话 · ↳ 深层追问（承接未竟需求层级）'
              : (idx > 0
                  ? '💬 同对话 · ⏭ 顺序顺延（承接前步改后的终版文件/现状）'
                  : '💬 同对话 · 初始起点');
          const dep = (idx === 0 || depth > 0) ? '按当前所在对话顺序发出' : '按本对话顺序承接上步现状后发出';
          const growthLabel = GROWTH_LABELS[node.growthKind] ?? GROWTH_LABELS.main;
          lines.push(
            `${pad}- **#${treeNum} [${statusLabel}][${growthLabel}]** ${getNodeDisplayTitle(node)}`
          );
          lines.push(`${pad}  - **发前决断**：${dialogLabel} ｜ 何时发出: ${dep}`);
        }
        const nodeAiTool = (node.aiTool || '').trim();
        if (nodeAiTool && nodeAiTool !== g.aiTool) {
          lines.push(`${pad}  - **AI 产品**：\`${nodeAiTool}\``);
        }
        const promptTrimmed = (node.promptText || '').trim();
        const promptHeading = g.kind === 'topic' ? '📝 草稿正文' : '📝 本轮记录';
        const nodeAtts = Array.isArray(node.attachments) ? node.attachments : [];
        const promptAtts = nodeAtts.filter((a) => (a.scope || 'prompt') !== 'waiting');
        const waitAtts = nodeAtts.filter((a) => a.scope === 'waiting');
        if (promptTrimmed) {
          lines.push(`${pad}  - **${promptHeading}**：`);
          lines.push(`${pad}    \`\`\`text`);
          for (const pLine of promptTrimmed.split('\n')) {
            lines.push(`${pad}    ${pLine}`);
          }
          lines.push(`${pad}    \`\`\``);
        }
        if (promptAtts.length > 0) {
          lines.push(`${pad}  - **📎 附件**：`);
          for (const att of promptAtts) {
            lines.push(`${pad}    - \`${att.path}\` (${att.kind === 'image' ? '图片' : '文件'})`);
          }
        }
        const nodeRefs = Array.isArray(node.refs) ? node.refs : [];
        const promptRefs = nodeRefs.filter((r) => (r.scope || 'prompt') !== 'waiting');
        if (promptRefs.length > 0) {
          lines.push(
            `${pad}  - **🔗 关联记录**：${promptRefs.map((r) => titleMap.get(r.nodeId) || `\`${r.nodeId}\``).join(' ｜ ')}`
          );
        }
        const waitTrimmed = (node.waitingNotes || '').trim();
        if (waitTrimmed) {
          lines.push(`${pad}  - **备注说明**：`);
          lines.push(`${pad}    \`\`\`text`);
          for (const wLine of waitTrimmed.split('\n')) {
            lines.push(`${pad}    ${wLine}`);
          }
          lines.push(`${pad}    \`\`\``);
        }
        if (waitAtts.length > 0) {
          lines.push(`${pad}  - **备注附件**：`);
          for (const att of waitAtts) {
            lines.push(`${pad}    - \`${att.path}\` (${att.kind === 'image' ? '图片' : '文件'})`);
          }
        }
      });
      lines.push('');
    };

    if (activeMdGroups.length === 0) {
      lines.push('_（当前活跃区均已归档）_');
      lines.push('');
    } else {
      for (const g of activeMdGroups) {
        appendMdGroup(g, false);
      }
    }

    if (archivedMdGroups.length > 0) {
      lines.push('## 二、已归档分组（历史留档）');
      lines.push('');
      for (const g of archivedMdGroups) {
        appendMdGroup(g, true);
      }
    }

    return lines.join('\n');
  }

  return { taskToMarkdown };
}
