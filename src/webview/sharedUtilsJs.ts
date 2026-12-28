import { SYSTEM_META_SKILL_ZH } from '../aiCommandAdvisor';

export const SHARED_UTILS_JS = /* js */ `
  const SYSTEM_META_SKILL_ZH_CLIENT = ${JSON.stringify(SYSTEM_META_SKILL_ZH)};
  const STATUS_ORDER = ['draft', 'reviewing', 'waiting', 'done'];
  const STATUS_META = {
    draft:     { glyph: '○', cls: 's-draft',     label: '○ 待撰写',   short: '待撰写' },
    reviewing: { glyph: '◷', cls: 's-reviewing', label: '◷ 排队中',   short: '排队中' },
    waiting:   { glyph: '◔', cls: 's-waiting',   label: '◔ 已发等回复', short: '已发等回复' },
    done:      { glyph: '✓', cls: 's-done',      label: '✓ 完成',     short: '完成' }
  };

  let toastTimer = null;

  // Report clicks/focus/Escape inside all child iframes (including sidebar) so parent shell can dismiss topbar popovers & track split pane focus
  if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
    const __reportPaneFocusToShell = () => {
      try {
        const vid = typeof VIEW_ID !== 'undefined' ? VIEW_ID : '';
        if (vid && vid !== 'sidebar') {
          window.parent.postMessage({ __acpPaneFocus: true, viewId: vid }, '*');
        } else {
          window.parent.postMessage({ __acpShellDismissPopovers: true }, '*');
        }
      } catch {}
    };
    document.addEventListener('pointerdown', __reportPaneFocusToShell, true);
    window.addEventListener('focus', __reportPaneFocusToShell);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.isComposing) {
        try {
          window.parent.postMessage({ __acpShellEscape: true }, '*');
        } catch {}
      }
    }, false);
    // 四页统一：无论焦点在输入框还是普通区域，Cmd/Ctrl+F 都交由外壳快捷搜索浮层
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && String(e.key || '').toLowerCase() === 'f') {
        e.preventDefault();
        e.stopPropagation();
        try {
          window.parent.postMessage({ __acpOpenQuickSearch: true }, '*');
        } catch {}
      }
    }, true);
  }

  function uid(prefix = 'id') {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function extractPromptFirstLine(promptText) {
    const lines = String(promptText || '').split(/\\r?\\n/);
    for (const raw of lines) {
      const cleaned = raw
        .trim()
        .replace(/^#{1,6}\\s*/, '')
        .replace(/^[-*•]\\s*(?:\\[(?: |x|X)\\]\\s*)?/, '')
        .replace(/^\\d+(?:\\.\\d+)*[、.)]\\s*/, '')
        .replace(/^[⏳✅✓○◉◷↻⏸✕🔒]+\\s*/g, '')
        .replace(/^\\[弃\\]\\s*/, '')
        .replace(/^(?:需求|目标|任务)[:：]\\s*/, '')
        .trim();
      if (cleaned) {
        return cleaned.length > 42 ? cleaned.slice(0, 42) + '…' : cleaned;
      }
    }
    return '';
  }

  function getNodeDisplayTitle(node) {
    const custom = (node && node.title || '').trim();
    if (custom) return custom;
    const firstLine = extractPromptFirstLine(node && node.promptText);
    if (firstLine) return firstLine;
    const atts = Array.isArray(node && node.attachments) ? node.attachments : [];
    if (atts.length > 0) {
      const first = (atts[0] && atts[0].name) || '附件';
      return atts.length > 1 ? ('📎 ' + first + ' 等' + atts.length + '个') : ('📎 ' + first);
    }
    return '（未写内容）';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  function copyText(text, successMsg) {
    if (!text || !text.trim()) {
      showToast('内容为空');
      return;
    }
    vscode.postMessage({ type: 'copyText', text });
    showToast(successMsg || '已复制');
  }

  function getActiveTask() {
    if (state.activeTaskId) {
      const matched = state.tasks.find(t => t.id === state.activeTaskId);
      if (matched) return matched;
    }
    return state.tasks.find(t => !t.archived) || null;
  }

  function getPathBasenameClient(rawPath) {
    const clean = String(rawPath || '').trim().replace(/[\\/]+$/, '');
    if (!clean) return '';
    const parts = clean.split(/[\\/]/);
    return parts[parts.length - 1] || clean;
  }

  /**
   * 与 store.ts splitTaskProjectLinksByRole 保持同口径：
   * role='ai' 优先；只有 role='related' 表示用户显式清空了 AI 库；老数据按备注「ai库」/首个有效目录推导。
   */
  function splitProjectLinksByRoleClient(links, fallbackPath) {
    const list = (Array.isArray(links) ? links : [])
      .map((l, idx) => ({
        id: (l && l.id) || ('proj_' + (idx + 1)),
        title: String((l && l.title) || '').trim(),
        path: String((l && l.path) || '').trim().replace(/^(['"])(.*)\\1$/, '$2').trim(),
        role: l && (l.role === 'ai' || l.role === 'related') ? l.role : '',
        ...(l && l.scanEnabled === false ? { scanEnabled: false } : {})
      }))
      .filter(l => l.path);
    const explicitAiIdx = list.findIndex(l => l.role === 'ai');
    if (explicitAiIdx >= 0) {
      return { aiLink: list[explicitAiIdx], relatedLinks: list.filter((_, idx) => idx !== explicitAiIdx) };
    }
    if (list.some(l => l.role === 'related')) {
      return { aiLink: null, relatedLinks: list };
    }
    const named = list.find(l => /ai\\s*库/i.test(l.title));
    const fallback = String(fallbackPath || '').trim() ? { id: 'primary', title: '', path: String(fallbackPath || '').trim() } : null;
    const aiLink = named || list[0] || fallback;
    return { aiLink, relatedLinks: aiLink ? list.filter(l => l !== aiLink) : list };
  }

  /** 从编辑中的草稿 links 推导 AI 库下标（保留标题但无路径的行不参与 AI 判定） */
  function resolveAiProjectLinkIndexClient(links) {
    const list = Array.isArray(links) ? links : [];
    const explicitAiIdx = list.findIndex(l => l && l.role === 'ai');
    if (explicitAiIdx >= 0) return explicitAiIdx;
    if (list.some(l => l && l.role === 'related')) return -1;
    const withPath = list
      .map((l, idx) => ({ l, idx }))
      .filter(x => String((x.l && x.l.path) || '').trim());
    if (withPath.length === 0) return -1;
    const named = withPath.find(x => /ai\\s*库/i.test(String((x.l && x.l.title) || '')));
    return (named || withPath[0]).idx;
  }

  /** 渲染时 AI 槽位可绑定的草稿下标；没有条目时回落到唯一的空占位行 */
  function resolveAiDraftLinkIndexClient(links) {
    const list = Array.isArray(links) ? links : [];
    const resolved = resolveAiProjectLinkIndexClient(list);
    if (resolved >= 0) return resolved;
    const hasContent = list.some(l => String((l && (l.title || l.path)) || '').trim());
    if (!hasContent) return 0;
    return list.length;
  }

  function syncTaskProjectPathFromLinksClient(task, links) {
    if (!task) return;
    const idx = resolveAiProjectLinkIndexClient(links);
    const aiPath = idx >= 0 ? String((links[idx] && links[idx].path) || '').trim() : '';
    if (aiPath) task.projectPath = aiPath;
    else delete task.projectPath;
  }

  function isNodeUnsentClient(node) {
    return Boolean(node && !node.isSentLocked && (!node.status || node.status === 'draft'));
  }

  function formatOriginContextSummary(oc) {
    if (!oc) return '';
    const parts = [];
    if (oc.taskTitle) parts.push(oc.taskTitle);
    if (oc.dialogTitle) parts.push(oc.dialogTitle);
    let base = parts.join(' › ');
    if (oc.linkedNodeTitle) {
      base += (base ? ' · ' : '') + '关联：' + oc.linkedNodeTitle;
    }
    return base;
  }

  function getSessionActivityTimestampClient(g, liveMetaByDialogId) {
    if (!g || g.isTopic) return 0;
    const liveMeta = (g.key && liveMetaByDialogId) ? liveMetaByDialogId[g.key] : null;
    if (liveMeta && typeof liveMeta.lastActiveAtMs === 'number' && isFinite(liveMeta.lastActiveAtMs) && liveMeta.lastActiveAtMs > 0) {
      return liveMeta.lastActiveAtMs;
    }
    if (g.dialog && typeof g.dialog.lastActiveAt === 'number' && isFinite(g.dialog.lastActiveAt) && g.dialog.lastActiveAt > 0) {
      return g.dialog.lastActiveAt;
    }
    let maxNodeTs = 0;
    const nodes = Array.isArray(g.rawNodes) ? g.rawNodes : [];
    for (let i = 0; i < nodes.length; i++) {
      const ts = nodes[i] && typeof nodes[i].updatedAt === 'number' && isFinite(nodes[i].updatedAt) ? nodes[i].updatedAt : 0;
      if (ts > maxNodeTs) maxNodeTs = ts;
    }
    return maxNodeTs;
  }

  function sortSessionGroupsByRecentActivityClient(groups, liveMetaByDialogId) {
    if (!Array.isArray(groups) || groups.length <= 1) return Array.isArray(groups) ? groups.slice() : [];
    const topics = [];
    const sessions = [];
    groups.forEach((g, idx) => {
      if (!g) return;
      if (g.isTopic) {
        topics.push(g);
      } else {
        sessions.push({ g, idx, ts: getSessionActivityTimestampClient(g, liveMetaByDialogId) });
      }
    });
    sessions.sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      return a.idx - b.idx;
    });
    return [...topics, ...sessions.map(item => item.g)];
  }

  function getClientJumpTooltipClient(_aiTool, sid) {
    const shortSid = sid ? ('#' + String(sid).slice(0, 6)) : '';
    return '复制对话编号 ' + shortSid + '，切到 Antigravity 并尝试自动打开搜索填入（确认后按回车跳转）';
  }

  function resolveEffectiveAiTool(node, dlg) {
    const dlgKind = dlg ? resolveGroupKind(dlg) : 'dialog';
    if (dlgKind === 'topic') {
      return ((node && node.aiTool) || (dlg && dlg.aiTool) || '').trim();
    }
    return ((dlg && dlg.aiTool) || (node && node.aiTool) || '').trim();
  }

  function resolveGroupKind(dlg) {
    if (!dlg) return 'dialog';
    if (dlg.kind === 'topic') return 'topic';
    if (dlg.kind === 'dialog' || dlg.kind === 'clean') return 'dialog';
    if (dlg.isDefaultInbox || dlg.id === 'dlg_default_inbox' || dlg.id === 'dlg_inbox') return 'topic';
    if (!dlg.isNew && !(dlg.sessionId || '').trim() && /^(?:待办池|待办主题(?:\\s+\\d+)?|草稿箱(?:\\s+\\d+)?)$/i.test((dlg.title || '').trim())) {
      return 'topic';
    }
    return 'dialog';
  }

  function wasSessionPreviouslyOrganized(dlg) {
    if (!dlg || resolveGroupKind(dlg) === 'topic') return false;
    if (typeof dlg.outlineAppliedAt === 'number' && dlg.outlineAppliedAt > 0) return true;
    if (Array.isArray(dlg.sections) && dlg.sections.length > 0) return true;
    return false;
  }

  function getOrganizableDialogNodesClient(nodes) {
    const list = Array.isArray(nodes) ? nodes.filter(Boolean) : [];
    let trailingDraftCount = 0;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const n = list[i];
      if (!n.isSentLocked && n.status === 'draft') trailingDraftCount += 1;
      else break;
    }
    return trailingDraftCount > 0 && trailingDraftCount < list.length
      ? list.slice(0, list.length - trailingDraftCount)
      : list;
  }

  function getDialogSectionedNodeIds(dlg, nodes) {
    if (!dlg || !Array.isArray(dlg.sections) || dlg.sections.length === 0) return [];
    const secIds = new Set(dlg.sections.map(s => s && s.id).filter(Boolean));
    if (secIds.size === 0) return [];
    return (nodes || [])
      .filter(n => n && n.sectionId && secIds.has(n.sectionId))
      .map(n => n.id)
      .filter(Boolean);
  }

  function snapshotLegacySectionedBaseline(task, dlg) {
    if (!task || !dlg || resolveGroupKind(dlg) === 'topic') return;
    if (typeof dlg.outlineAppliedAt === 'number' && dlg.outlineAppliedAt > 0) return;
    if (typeof dlg.outlineNodeCount === 'number' && dlg.outlineNodeCount >= 0) return;
    if (!Array.isArray(dlg.sections) || dlg.sections.length === 0) return;
    const dlgNodes = (task.nodes || []).filter(n => n && n.dialogId === dlg.id);
    dlg.outlineNodeCount = getDialogSectionedNodeIds(dlg, dlgNodes).length;
  }

  function isUnorganizedDialog(dlg, nodeCount, opts) {
    if (!dlg || resolveGroupKind(dlg) === 'topic') return false;
    const safeCount = (Number.isFinite(nodeCount) && nodeCount > 0) ? Math.floor(nodeCount) : 0;
    const unsynced = (opts && typeof opts.unsyncedPromptCount === 'number' && Number.isFinite(opts.unsyncedPromptCount) && opts.unsyncedPromptCount > 0)
      ? Math.floor(opts.unsyncedPromptCount)
      : 0;
    if (safeCount + unsynced < 1) return false;
    if (unsynced > 0) return true;
    if (typeof dlg.outlineAppliedAt === 'number' && dlg.outlineAppliedAt > 0) {
      const baseCount = (typeof dlg.outlineNodeCount === 'number' && dlg.outlineNodeCount >= 0) ? dlg.outlineNodeCount : 0;
      if (safeCount > baseCount) return true;
      if (Array.isArray(dlg.outlineNodeIds) && dlg.outlineNodeIds.length > 0 && opts && Array.isArray(opts.nodeIds)) {
        const covered = new Set(dlg.outlineNodeIds);
        if (opts.nodeIds.some(id => Boolean(id) && !covered.has(id))) return true;
      }
      return false;
    }
    if (typeof dlg.outlineNodeCount === 'number' && dlg.outlineNodeCount >= 0 && safeCount > dlg.outlineNodeCount) {
      return true;
    }
    if (Array.isArray(dlg.sections) && dlg.sections.length > 0) {
      if (opts && Array.isArray(opts.sectionedNodeIds)) {
        if (Array.isArray(opts.nodeIds) && opts.nodeIds.length > 0) {
          const sectioned = new Set(opts.sectionedNodeIds);
          return opts.nodeIds.some(id => Boolean(id) && !sectioned.has(id));
        }
        return safeCount > opts.sectionedNodeIds.length;
      }
      return false;
    }
    return true;
  }

  function getGroupDisplayIcon(dlg) {
    const kind = resolveGroupKind(dlg);
    if (kind === 'topic') {
      const t = (dlg && dlg.title || '').trim();
      return /^(?:inbox|待办池|收件箱|待整理|草稿箱)/i.test(t) ? '📥' : '🗂';
    }
    return '💬';
  }

  function getDialogDisplayLabel(dlg) {
    const kind = resolveGroupKind(dlg);
    const customTitle = (dlg && dlg.title || '').trim();
    if (kind === 'topic') {
      return customTitle || '草稿箱';
    }
    if (customTitle) {
      return customTitle;
    }
    const sid = (dlg && dlg.sessionId || '').trim();
    return sid ? ('对话 #' + sid.slice(0, 6)) : '对话（未绑编号）';
  }

  function nextClientDialogTitle(dialogs, kindOrIsNew) {
    const kind = typeof kindOrIsNew === 'string' ? (kindOrIsNew === 'topic' ? 'topic' : 'dialog') : 'dialog';
    if (kind !== 'topic') return '';
    const used = new Set((dialogs || []).filter(d => resolveGroupKind(d) === 'topic').map(d => d.title));
    if (!used.has('待办池') && !used.has('草稿箱')) return '草稿箱';
    let idx = Math.max(2, (dialogs || []).filter(d => resolveGroupKind(d) === 'topic').length + 1);
    let candidate = '草稿箱 ' + idx;
    while (used.has(candidate)) {
      idx += 1;
      candidate = '草稿箱 ' + idx;
    }
    return candidate;
  }

  function normalizeClientDialogSectionsArray(rawSections) {
    if (rawSections === undefined) return { sections: undefined, changed: false };
    if (!Array.isArray(rawSections)) return { sections: undefined, changed: true };
    const seen = new Set();
    const out = [];
    let changed = false;
    for (const item of rawSections) {
      if (!item || typeof item !== 'object') {
        changed = true;
        continue;
      }
      const trimmedId = typeof item.id === 'string' ? item.id.trim() : '';
      const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
      if (!trimmedId && !rawTitle) {
        changed = true;
        continue;
      }
      const id = trimmedId || uid('sec');
      if (seen.has(id)) {
        changed = true;
        continue;
      }
      seen.add(id);
      const title = rawTitle || ('阶段 ' + (out.length + 1));
      const collapsed = Boolean(item.collapsed);
      if (id !== item.id || title !== item.title || (item.collapsed !== undefined && item.collapsed !== true)) {
        changed = true;
      }
      const nextSec = { id, title };
      if (collapsed) nextSec.collapsed = true;
      out.push(nextSec);
    }
    if (out.length === 0) return { sections: undefined, changed: true };
    return { sections: out, changed };
  }

  function normalizeClientDialogSectionsForNodes(task, byId) {
    let mutated = false;
    const nodes = task.nodes || [];
    const nodeById = new Map(nodes.map(n => [n.id, n]));
    const secIndexByDlg = new Map();

    byId.forEach((dlg, dlgId) => {
      const kind = resolveGroupKind(dlg);
      if (kind !== 'topic' && Array.isArray(dlg.sections) && dlg.sections.length > 0) {
        const order = new Map();
        dlg.sections.forEach((s, idx) => order.set(s.id, idx));
        secIndexByDlg.set(dlgId, { order, firstId: dlg.sections[0].id });
      }
    });

    nodes.forEach(node => {
      const dlg = node.dialogId ? byId.get(node.dialogId) : null;
      const secInfo = dlg ? secIndexByDlg.get(dlg.id) : null;
      if (!dlg || !secInfo) {
        if (node.sectionId !== undefined) {
          delete node.sectionId;
          mutated = true;
        }
        return;
      }
      let root = node;
      const seen = new Set([node.id]);
      while (root.parentId && nodeById.has(root.parentId)) {
        const parent = nodeById.get(root.parentId);
        if (!parent || parent.dialogId !== dlg.id || seen.has(parent.id)) break;
        seen.add(parent.id);
        root = parent;
      }
      const targetSecId = (root.sectionId && secInfo.order.has(root.sectionId)) ? root.sectionId : undefined;
      if (targetSecId !== undefined) {
        if (node.sectionId !== targetSecId) {
          node.sectionId = targetSecId;
          mutated = true;
        }
      } else if (node.sectionId !== undefined) {
        delete node.sectionId;
        mutated = true;
      }
    });

    secIndexByDlg.forEach((secInfo, dlgId) => {
      const dlg = byId.get(dlgId);
      const dlgSections = (dlg && Array.isArray(dlg.sections)) ? dlg.sections : [];
      const positions = [];
      const dlgNodes = [];
      nodes.forEach((n, idx) => {
        if (n.dialogId !== dlgId) return;
        positions.push(idx);
        dlgNodes.push(n);
      });
      if (dlgNodes.length <= 1) return;

      const seenSecs = new Set();
      let prevSecId = undefined;
      let lastSecOrd = -1;
      let needsReorder = false;
      for (let i = 0; i < dlgNodes.length; i++) {
        const s = dlgNodes[i].sectionId;
        if (s !== prevSecId) {
          if (s !== undefined) {
            if (seenSecs.has(s)) {
              needsReorder = true;
              break;
            }
            seenSecs.add(s);
            const ord = secInfo.order.get(s) ?? 0;
            if (ord < lastSecOrd) {
              needsReorder = true;
              break;
            }
            lastSecOrd = ord;
          }
          prevSecId = s;
        }
      }

      if (needsReorder) {
        const nodesBySec = new Map();
        const slotted = new Set();
        const template = [];
        dlgNodes.forEach(n => {
          if (!n.sectionId) {
            template.push({ kind: 'plain', node: n });
          } else {
            if (!nodesBySec.has(n.sectionId)) nodesBySec.set(n.sectionId, []);
            nodesBySec.get(n.sectionId).push(n);
            if (!slotted.has(n.sectionId)) {
              slotted.add(n.sectionId);
              template.push({ kind: 'secSlot' });
            }
          }
        });
        const orderedSecIds = dlgSections.map(s => s.id).filter(id => nodesBySec.has(id));
        const rebuilt = [];
        let secCursor = 0;
        template.forEach(item => {
          if (item.kind === 'plain') {
            rebuilt.push(item.node);
          } else {
            const secId = orderedSecIds[secCursor++];
            if (secId && nodesBySec.has(secId)) {
              nodesBySec.get(secId).forEach(sn => rebuilt.push(sn));
            }
          }
        });
        positions.forEach((pos, idx) => {
          if (rebuilt[idx]) nodes[pos] = rebuilt[idx];
        });
        mutated = true;
      }
    });

    return mutated;
  }

  function ensureTaskDialogsClient(task) {
    if (!task) return false;
    let mutated = false;
    const rootSid = (task.rootSessionId || '').trim();
    const dialogs = [];
    const byId = new Map();
    const bySid = new Map();

    if (Array.isArray(task.dialogs)) {
      for (const raw of task.dialogs) {
        if (!raw || typeof raw !== 'object') {
          mutated = true;
          continue;
        }
        const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : uid('dlg');
        if (byId.has(id)) {
          mutated = true;
          continue;
        }
        const kind = resolveGroupKind(raw);
        const sessionId = kind === 'topic' ? '' : (typeof raw.sessionId === 'string' ? raw.sessionId.trim() : '');
        const isNew = false;
        const archived = Boolean(raw.archived);
        const aiTool = typeof raw.aiTool === 'string' ? raw.aiTool.trim() : '';
        if (kind === 'topic') {
          const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
          const title = rawTitle || nextClientDialogTitle(dialogs, 'topic');
          if (title !== raw.title) mutated = true;
          raw.title = title;
          if (raw.sections !== undefined) {
            delete raw.sections;
            mutated = true;
          }
        } else {
          const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
          if (rawTitle) {
            if (raw.title !== rawTitle) {
              raw.title = rawTitle;
              mutated = true;
            }
          } else if (raw.title !== undefined) {
            delete raw.title;
            mutated = true;
          }
          const secRes = normalizeClientDialogSectionsArray(raw.sections);
          if (secRes.changed) mutated = true;
          if (secRes.sections) raw.sections = secRes.sections;
          else delete raw.sections;
        }
        if (sessionId !== raw.sessionId || id !== raw.id || isNew !== Boolean(raw.isNew) || (raw.kind !== undefined && raw.kind !== kind) || (raw.archived !== undefined && raw.archived !== true) || (aiTool ? raw.aiTool !== aiTool : raw.aiTool !== undefined)) {
          mutated = true;
        }
        raw.id = id;
        raw.sessionId = sessionId;
        raw.isNew = isNew;
        if (archived) raw.archived = true;
        else delete raw.archived;
        if (aiTool) raw.aiTool = aiTool;
        else delete raw.aiTool;
        for (const insightKey of ['contextSummary', 'realNeed', 'assetValue']) {
          const insightVal = raw[insightKey];
          if (typeof insightVal === 'string') {
            if (!insightVal.trim()) {
              delete raw[insightKey];
              mutated = true;
            }
          } else if (insightVal !== undefined) {
            delete raw[insightKey];
            mutated = true;
          }
        }
        if (raw.kind !== undefined || kind === 'topic') raw.kind = kind;
        dialogs.push(raw);
        byId.set(raw.id, raw);
        if (kind !== 'topic' && raw.sessionId && !bySid.has(raw.sessionId)) bySid.set(raw.sessionId, raw);
      }
    } else {
      mutated = true;
    }

    (task.nodes || []).forEach(node => {
      const existingDlg = node.dialogId ? byId.get(node.dialogId) : null;
      if (existingDlg) {
        const dlgKind = resolveGroupKind(existingDlg);
        const targetSid = dlgKind === 'topic' ? '' : existingDlg.sessionId;
        const targetMode = 'inherit';
        if (node.sessionId !== targetSid) {
          node.sessionId = targetSid;
          mutated = true;
        }
        if (node.dialogMode !== targetMode) {
          node.dialogMode = targetMode;
          mutated = true;
        }
        return;
      }

      const rawSid = (node.sessionId || '').trim();
      let targetDlg = null;
      if (rawSid) {
        targetDlg = bySid.get(rawSid) || null;
        if (!targetDlg) {
          targetDlg = {
            id: uid('dlg'),
            sessionId: rawSid,
            isNew: false,
            kind: 'dialog'
          };
          dialogs.push(targetDlg);
          byId.set(targetDlg.id, targetDlg);
          bySid.set(rawSid, targetDlg);
        }
      } else if (node.dialogMode === 'new') {
        targetDlg = dialogs.find(d => !d.archived && resolveGroupKind(d) === 'dialog' && !d.sessionId)
          || dialogs.find(d => resolveGroupKind(d) === 'dialog' && !d.sessionId)
          || null;
        if (!targetDlg) {
          targetDlg = {
            id: uid('dlg'),
            sessionId: '',
            isNew: false,
            kind: 'dialog'
          };
          dialogs.push(targetDlg);
          byId.set(targetDlg.id, targetDlg);
        }
      } else {
        if (rootSid) {
          const byRoot = bySid.get(rootSid) || null;
          if (byRoot && !byRoot.archived) targetDlg = byRoot;
        }
        if (!targetDlg) {
          targetDlg = dialogs.find(d => !d.archived && resolveGroupKind(d) === 'dialog')
            || dialogs.find(d => !d.archived && resolveGroupKind(d) !== 'topic')
            || dialogs.find(d => !d.archived)
            || dialogs.find(d => resolveGroupKind(d) === 'dialog')
            || dialogs[0]
            || null;
        }
        if (!targetDlg) {
          targetDlg = {
            id: uid('dlg'),
            sessionId: rootSid,
            isNew: false,
            kind: 'dialog'
          };
          dialogs.push(targetDlg);
          byId.set(targetDlg.id, targetDlg);
          if (rootSid) bySid.set(rootSid, targetDlg);
        }
      }

      const targetKind = resolveGroupKind(targetDlg);
      node.dialogId = targetDlg.id;
      node.sessionId = targetKind === 'topic' ? '' : targetDlg.sessionId;
      node.dialogMode = 'inherit';
      mutated = true;
    });

    if (dialogs.length === 0) {
      const sole = {
        id: uid('dlg'),
        sessionId: rootSid,
        isNew: false,
        kind: 'dialog'
      };
      dialogs.push(sole);
      byId.set(sole.id, sole);
      mutated = true;
    }

    const primaryDlg = dialogs.find(d => !d.archived && resolveGroupKind(d) === 'dialog')
      || dialogs.find(d => !d.archived && resolveGroupKind(d) !== 'topic')
      || dialogs.find(d => resolveGroupKind(d) === 'dialog')
      || dialogs.find(d => resolveGroupKind(d) !== 'topic')
      || dialogs[0];
    const nextRootSid = primaryDlg && resolveGroupKind(primaryDlg) !== 'topic' ? primaryDlg.sessionId : '';
    if (task.rootSessionId !== nextRootSid) {
      task.rootSessionId = nextRootSid;
      mutated = true;
    }

    task.dialogs = dialogs;
    if (normalizeClientDialogSectionsForNodes(task, byId)) {
      mutated = true;
    }
    return mutated;
  }

  function addClientDialog(task, title = '', sessionId = '', kindOrIsNew = 'dialog') {
    ensureTaskDialogsClient(task);
    const kind = (typeof kindOrIsNew === 'string' && kindOrIsNew === 'topic') ? 'topic' : 'dialog';
    const dlg = {
      id: uid('dlg'),
      ...(kind === 'topic' ? { title: (title || '').trim() || nextClientDialogTitle(task.dialogs, 'topic') } : {}),
      sessionId: kind === 'topic' ? '' : (sessionId || '').trim(),
      isNew: false,
      kind,
      ...(kind !== 'topic' ? { lastActiveAt: Date.now() } : {})
    };
    task.dialogs.push(dlg);
    return dlg;
  }

  function isInboxTopicDialog(dlg) {
    return Boolean(dlg && resolveGroupKind(dlg) === 'topic' && /^(?:inbox|待办池|收件箱|待整理|草稿箱)/i.test((dlg.title || '').trim()));
  }

  function findOrCreateClientTopicInbox(task) {
    ensureTaskDialogsClient(task);
    const dialogs = task.dialogs || [];
    let inbox = dialogs.find(d => !d.archived && isInboxTopicDialog(d))
      || dialogs.find(d => !d.archived && resolveGroupKind(d) === 'topic');
    if (!inbox) {
      inbox = {
        id: uid('dlg'),
        title: nextClientDialogTitle(dialogs, 'topic'),
        sessionId: '',
        isNew: false,
        kind: 'topic'
      };
      dialogs.push(inbox);
      task.dialogs = dialogs;
    }
    return inbox;
  }

  function deriveDialogTitleFromNode(task, node, fallbackKind = 'dialog') {
    ensureTaskDialogsClient(task);
    const raw = (node && (node.title || '').trim()) || extractPromptFirstLine(node && node.promptText) || '';
    let base = raw.replace(/\\s+/g, ' ').trim();
    if (base.length > 18) base = base.slice(0, 18).trim() + '…';
    if (!base) return nextClientDialogTitle(task.dialogs || [], fallbackKind);
    const usedTitles = new Set((task.dialogs || []).map(d => d.title));
    if (!usedTitles.has(base)) return base;
    let suffix = 2;
    let cand = base + ' ' + suffix;
    while (usedTitles.has(cand)) {
      suffix += 1;
      cand = base + ' ' + suffix;
    }
    return cand;
  }

  function isAntigravityToolClient(aiTool) {
    return /(?:antigravity|\\bagy\\b)/i.test(String(aiTool || '').trim());
  }

  function getTaskFolderPathsClient(task, allTasks) {
    const out = [];
    const seen = new Set();
    const pushPath = (raw) => {
      const cleaned = String(raw || '').trim().replace(/^(['"])(.*)\\1$/, '$2').trim();
      if (!cleaned) return;
      const key = cleaned.replace(/[\\\\/]+$/, '').toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    };
    const collectFrom = (t) => {
      if (!t) return;
      if (Array.isArray(t.projectLinks)) {
        t.projectLinks.forEach(l => { if (l && l.path) pushPath(l.path); });
      }
      if (t.projectPath) pushPath(t.projectPath);
    };
    collectFrom(task);
    if (out.length === 0 && task && task.parentTaskId && Array.isArray(allTasks)) {
      const parent = allTasks.find(t => t && t.id === task.parentTaskId);
      collectFrom(parent);
    }
    return out;
  }

  function snapshotAntigravityWorkspaceIfNeeded(task, dlg, allTasks) {
    if (!task || !dlg) return;
    if (resolveGroupKind(dlg) === 'topic') return;
    if (!isAntigravityToolClient(dlg.aiTool)) return;
    if (Array.isArray(dlg.workspacePaths)) return;
    const inherited = getTaskFolderPathsClient(task, allTasks);
    if (inherited.length > 0) {
      dlg.workspacePaths = inherited;
    }
  }

  function findDuplicateDialogSessionOwnerClient(tasks, sessionId, excludeDialogId) {
    const key = String(sessionId || '').trim().toLowerCase();
    if (!key || !Array.isArray(tasks) || tasks.length === 0) return null;
    const excludeId = String(excludeDialogId || '').trim();
    const orderedTasks = [
      ...tasks.filter(t => t && !t.archived),
      ...tasks.filter(t => t && Boolean(t.archived))
    ];
    for (const t of orderedTasks) {
      const dlgs = Array.isArray(t.dialogs) ? t.dialogs : [];
      const orderedDlgs = [
        ...dlgs.filter(d => d && !d.archived),
        ...dlgs.filter(d => d && Boolean(d.archived))
      ];
      for (const d of orderedDlgs) {
        if (excludeId && d.id === excludeId) continue;
        if (resolveGroupKind(d) === 'topic') continue;
        const dKey = String(d.sessionId || '').trim().toLowerCase();
        if (dKey && dKey === key) {
          return {
            taskId: t.id,
            taskTitle: (t.title || '').trim() || '未命名主题',
            taskArchived: Boolean(t.archived),
            dialogId: d.id,
            dialogLabel: getDialogDisplayLabel(d),
            dialogArchived: Boolean(d.archived)
          };
        }
      }
    }
    return null;
  }

  function formatDuplicateSessionOwnerClient(owner) {
    if (!owner) return '';
    const archSuffix = (owner.taskArchived || owner.dialogArchived) ? '（已归档）' : '';
    return '「' + owner.taskTitle + ' · ' + owner.dialogLabel + '」' + archSuffix;
  }

  function updateDialogMetaClient(task, groupKey, rawTitle, rawSid, rawAiTool) {
    if (!task || !groupKey) return null;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const dlg = (task.dialogs || []).find(d => d.id === groupKey);
    if (!dlg) return null;
    const gKind = resolveGroupKind(dlg);
    const nextTitle = typeof rawTitle === 'string' ? rawTitle.trim() : undefined;
    const nextSid = typeof rawSid === 'string' ? rawSid.trim() : undefined;
    const nextAiTool = typeof rawAiTool === 'string' ? rawAiTool.trim() : undefined;
    if (gKind === 'topic') {
      if (nextTitle) dlg.title = nextTitle;
    } else if (nextTitle !== undefined) {
      if (nextTitle) dlg.title = nextTitle;
      else delete dlg.title;
    }
    if (gKind === 'topic') {
      dlg.sessionId = '';
    } else if (nextSid !== undefined) {
      dlg.sessionId = nextSid;
    }
    if (nextAiTool !== undefined) {
      if (nextAiTool) dlg.aiTool = nextAiTool;
      else delete dlg.aiTool;
      if (gKind !== 'topic' && isAntigravityToolClient(dlg.aiTool)) {
        snapshotAntigravityWorkspaceIfNeeded(task, dlg, typeof state !== 'undefined' && state && Array.isArray(state.tasks) ? state.tasks : []);
      }
    }
    const now = Date.now();
    (task.nodes || []).forEach(n => {
      if (n.dialogId === dlg.id) {
        n.sessionId = gKind === 'topic' ? '' : dlg.sessionId;
        n.dialogMode = 'inherit';
        if (nextAiTool !== undefined) {
          delete n.aiTool;
        }
      }
    });
    const primary = task.dialogs.find(d => !d.archived && resolveGroupKind(d) === 'dialog')
      || task.dialogs.find(d => !d.archived && resolveGroupKind(d) !== 'topic')
      || task.dialogs.find(d => resolveGroupKind(d) === 'dialog')
      || task.dialogs.find(d => resolveGroupKind(d) !== 'topic')
      || task.dialogs[0];
    if (primary && primary.id === dlg.id && resolveGroupKind(primary) !== 'topic') {
      task.rootSessionId = dlg.sessionId;
    }
    task.updatedAt = now;
    return dlg;
  }

  function moveSubtreeToNewDialogClient(task, nodeId, kind = 'dialog', customTitle = '') {
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const { map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry) return null;
    const oldGroupKey = entry.groupKey;
    const newDlg = addClientDialog(task, customTitle, '', kind);
    moveNodeToDialog(task, entry.node.id, newDlg.id);
    if (entry.node.parentId) {
      const pEntry = map.get(entry.node.parentId);
      if (pEntry && pEntry.groupKey === oldGroupKey) {
        entry.node.parentId = '';
        if (entry.node.growthKind === 'deepen') entry.node.growthKind = 'main';
      }
    }
    task.updatedAt = Date.now();
    return newDlg;
  }

  function dispatchNodeToNewDialogClient(task, nodeId, preferredKind) {
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry) return null;
    const curGroup = groupMap.get(entry.groupKey);
    const curDlg = curGroup && curGroup.dialog;
    const curKind = curDlg ? resolveGroupKind(curDlg) : 'dialog';
    const subtreeIds = curGroup ? getSubtreeIdsFromEntries(curGroup.allEntries || [], nodeId) : [nodeId];
    const hasOthers = Boolean(curGroup && (curGroup.allEntries || []).length > subtreeIds.length);

    if (curDlg && curKind === 'topic' && !isInboxTopicDialog(curDlg) && !hasOthers) {
      const upgradedKind = preferredKind === 'topic' ? 'topic' : 'dialog';
      const pendingTool = (entry.node && entry.node.aiTool || '').trim();
      curDlg.kind = upgradedKind;
      curDlg.isNew = false;
      delete curDlg.title;
      if (pendingTool && !(curDlg.aiTool || '').trim()) {
        curDlg.aiTool = pendingTool;
      }
      if (entry.node && curDlg.aiTool && entry.node.aiTool === curDlg.aiTool) {
        delete entry.node.aiTool;
      }
      updateDialogMetaClient(task, curDlg.id, null, '');
      return { dialog: curDlg, upgradedInPlace: true };
    }

    const nextKind = preferredKind === 'topic' ? 'topic' : 'dialog';
    const inheritedTool = resolveEffectiveAiTool(entry.node, curDlg);
    const newDlg = moveSubtreeToNewDialogClient(task, nodeId, nextKind, '');
    if (newDlg && inheritedTool) {
      newDlg.aiTool = inheritedTool;
      if (entry.node && entry.node.aiTool === inheritedTool) {
        delete entry.node.aiTool;
      }
    }
    ensureTaskDialogsClient(task);
    return newDlg ? { dialog: newDlg, upgradedInPlace: false } : null;
  }

  function moveNodesToTaskClient(sourceTask, targetTask, movingIds, explicitTargetDialogId) {
    if (!sourceTask || !targetTask || sourceTask.id === targetTask.id || !movingIds || !movingIds.length) {
      return { movedCount: 0, targetDialog: null };
    }
    ensureFlatNodes(sourceTask);
    ensureFlatNodes(targetTask);
    ensureTaskDialogsClient(sourceTask);
    ensureTaskDialogsClient(targetTask);

    const moveSet = new Set(movingIds);
    const movingNodes = (sourceTask.nodes || []).filter(n => moveSet.has(n.id));
    if (movingNodes.length === 0) return { movedCount: 0, targetDialog: null };

    let targetDlg = explicitTargetDialogId
      ? (targetTask.dialogs || []).find(d => d.id === explicitTargetDialogId) || null
      : null;
    if (!targetDlg) {
      targetDlg = findOrCreateClientTopicInbox(targetTask);
    }
    const targetKind = resolveGroupKind(targetDlg);

    sourceTask.nodes = (sourceTask.nodes || []).filter(n => !moveSet.has(n.id));
    (sourceTask.nodes || []).forEach(rem => {
      if (rem.parentId && moveSet.has(rem.parentId)) rem.parentId = '';
      if (rem.dependsOnId && moveSet.has(rem.dependsOnId)) rem.dependsOnId = '';
    });

    if (movingNodes.length > 0) {
      snapshotLegacySectionedBaseline(targetTask, targetDlg);
    }

    const now = Date.now();
    movingNodes.forEach(n => {
      if (n.parentId && !moveSet.has(n.parentId)) n.parentId = '';
      if (n.dependsOnId && !moveSet.has(n.dependsOnId)) n.dependsOnId = '';
      n.dialogId = targetDlg.id;
      delete n.sectionId;
      n.sessionId = targetKind === 'topic' ? '' : targetDlg.sessionId;
      n.dialogMode = 'inherit';
      n.updatedAt = now;
      targetTask.nodes.push(n);
    });

    sourceTask.updatedAt = now;
    targetTask.updatedAt = now;
    return { movedCount: movingNodes.length, targetDialog: targetDlg };
  }

  function moveGroupToTaskClient(sourceTask, targetTask, groupId) {
    if (!sourceTask || !targetTask || sourceTask.id === targetTask.id) {
      return { movedCount: 0, movedGroup: null };
    }
    ensureFlatNodes(sourceTask);
    ensureFlatNodes(targetTask);
    ensureTaskDialogsClient(sourceTask);
    ensureTaskDialogsClient(targetTask);

    const srcDialogs = sourceTask.dialogs || [];
    if (srcDialogs.length <= 1) return { movedCount: 0, movedGroup: null };
    const dlgIdx = srcDialogs.findIndex(d => d.id === groupId);
    if (dlgIdx === -1) return { movedCount: 0, movedGroup: null };

    const [dlg] = srcDialogs.splice(dlgIdx, 1);
    const movingNodes = (sourceTask.nodes || []).filter(n => n.dialogId === dlg.id);
    const moveSet = new Set(movingNodes.map(n => n.id));

    sourceTask.nodes = (sourceTask.nodes || []).filter(n => n.dialogId !== dlg.id);
    (sourceTask.nodes || []).forEach(rem => {
      if (rem.parentId && moveSet.has(rem.parentId)) rem.parentId = '';
      if (rem.dependsOnId && moveSet.has(rem.dependsOnId)) rem.dependsOnId = '';
    });

    if (resolveGroupKind(dlg) === 'topic') {
      const baseTitle = (dlg.title || '').trim() || '草稿箱';
      const usedTitles = new Set((targetTask.dialogs || []).filter(d => resolveGroupKind(d) === 'topic').map(d => d.title));
      if (usedTitles.has(baseTitle)) {
        let suffix = 2;
        let candidate = baseTitle + ' ' + suffix;
        while (usedTitles.has(candidate)) {
          suffix += 1;
          candidate = baseTitle + ' ' + suffix;
        }
        dlg.title = candidate;
      } else {
        dlg.title = baseTitle;
      }
    } else {
      delete dlg.title;
    }

    targetTask.dialogs = targetTask.dialogs || [];
    targetTask.dialogs.push(dlg);

    const now = Date.now();
    movingNodes.forEach(n => {
      if (n.parentId && !moveSet.has(n.parentId)) n.parentId = '';
      if (n.dependsOnId && !moveSet.has(n.dependsOnId)) n.dependsOnId = '';
      n.updatedAt = now;
      targetTask.nodes.push(n);
    });

    sourceTask.updatedAt = now;
    targetTask.updatedAt = now;
    ensureTaskDialogsClient(sourceTask);
    ensureTaskDialogsClient(targetTask);
    return { movedCount: movingNodes.length, movedGroup: dlg };
  }

  function ensureFlatNodes(task) {
    if (!task || !Array.isArray(task.nodes)) return false;
    let hasNested = false;
    for (const n of task.nodes) {
      if (n.children && n.children.length) {
        hasNested = true;
        break;
      }
    }
    if (!hasNested) return false;
    const flat = [];
    const rootSid = (task.rootSessionId || '').trim();
    (function walk(nodes, parentEffSid, parentId) {
      (nodes || []).forEach(n => {
        const own = (n.sessionId || '').trim();
        const eff = own || (n.dialogMode === 'new' ? '' : parentEffSid);
        if (!n.dialogId && !own && eff && n.dialogMode !== 'new') n.sessionId = eff;
        if (!n.parentId && parentId) n.parentId = parentId;
        const kids = n.children || [];
        n.children = [];
        flat.push(n);
        if (kids.length) walk(kids, eff, n.id);
      });
    })(task.nodes, rootSid, '');
    task.nodes = flat;
    return true;
  }

  function normalizeTreeParentsClient(task) {
    const nodes = (task && task.nodes) || [];
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    nodes.forEach(n => {
      if (n.parentId === undefined) {
        if (n.growthKind === 'deepen' && n.dependsOnId && nodeMap.has(n.dependsOnId) && n.dependsOnId !== n.id) {
          n.parentId = n.dependsOnId;
        } else {
          n.parentId = '';
        }
      } else if (n.parentId && (!nodeMap.has(n.parentId) || n.parentId === n.id)) {
        n.parentId = '';
      }
    });
    nodes.forEach(n => {
      if (!n.parentId) return;
      const seen = new Set([n.id]);
      let cur = nodeMap.get(n.parentId);
      while (cur && cur.parentId) {
        if (seen.has(cur.id)) {
          n.parentId = '';
          break;
        }
        seen.add(cur.id);
        cur = nodeMap.get(cur.parentId);
      }
    });
  }

  function getSubtreeIdsFromEntries(allEntries, rootId) {
    const ids = [];
    const startIdx = (allEntries || []).findIndex(e => e.node.id === rootId);
    if (startIdx === -1) return [rootId];
    const startDepth = allEntries[startIdx].depth;
    ids.push(rootId);
    for (let i = startIdx + 1; i < allEntries.length; i++) {
      if (allEntries[i].depth <= startDepth) break;
      ids.push(allEntries[i].node.id);
    }
    return ids;
  }

  function indexSessionGroups(task) {
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    normalizeTreeParentsClient(task);

    const dialogs = task && Array.isArray(task.dialogs) ? task.dialogs : [];
    const nodeById = new Map((task && task.nodes || []).map(n => [n.id, n]));
    const groupMap = new Map();
    const groups = [];

    dialogs.forEach((dlg, gIdx) => {
      const gKind = resolveGroupKind(dlg);
      const effSid = gKind === 'topic' ? '' : (dlg.sessionId || '').trim();
      const displayLabel = getDialogDisplayLabel(dlg);
      const g = {
        key: dlg.id,
        id: dlg.id,
        dialog: dlg,
        title: gKind === 'topic' ? ((dlg.title || '').trim() || '草稿箱') : '',
        sid: effSid,
        aiTool: (dlg.aiTool || '').trim(),
        label: displayLabel,
        groupKind: gKind,
        groupIcon: getGroupDisplayIcon(dlg),
        isTopic: gKind === 'topic',
        isArchived: Boolean(dlg.archived),
        isNewDialog: false,
        isPendingNew: false,
        isUnbound: gKind === 'dialog' && !effSid,
        hasNewDialogStarter: false,
        isFirstGroup: gIdx === 0,
        sections: [],
        unsectionedAllEntries: [],
        unsectionedEntries: [],
        rawNodes: [],
        allEntries: [],
        entries: [],
        totalCount: 0
      };
      groupMap.set(dlg.id, g);
      groups.push(g);
    });

    (task && task.nodes || []).forEach(node => {
      const g = (node.dialogId && groupMap.get(node.dialogId)) || groups[0];
      if (g) g.rawNodes.push(node);
    });

    const map = new Map();

    const buildGroupTree = (g, gIdx, rawNodeList) => {
      const inGroupIds = new Set(rawNodeList.map(n => n.id));
      const childrenByParent = new Map();
      const roots = [];
      const sectionTitleMap = new Map(
        (!g.isTopic && g.dialog && Array.isArray(g.dialog.sections) ? g.dialog.sections : []).map(s => [s.id, s.title])
      );

      rawNodeList.forEach(n => {
        const pid = (n.parentId && inGroupIds.has(n.parentId) && n.parentId !== n.id) ? n.parentId : '';
        if (pid) {
          if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
          childrenByParent.get(pid).push(n);
        } else {
          roots.push(n);
        }
      });

      const allRawEntries = [];
      const visibleBuilt = [];

      function visit(nodes, depth, prefix, ancestorHasMore, ancestorCollapsed) {
        nodes.forEach((node, idx) => {
          const isLastSibling = idx === nodes.length - 1;
          const treeNum = prefix ? (prefix + '.' + (idx + 1)) : String(idx + 1);
          const kids = childrenByParent.get(node.id) || [];
          const hasChildren = kids.length > 0;
          const parentIdInGroup = (node.parentId && inGroupIds.has(node.parentId) && node.parentId !== node.id) ? node.parentId : '';
          const secId = (!g.isTopic && node.sectionId && sectionTitleMap.has(node.sectionId)) ? node.sectionId : '';
          const entry = {
            node,
            dialog: g.dialog,
            groupKey: g.key,
            groupLabel: g.label,
            groupKind: g.groupKind,
            groupIcon: g.groupIcon,
            isTopic: g.isTopic,
            effSid: g.sid,
            effAiTool: resolveEffectiveAiTool(node, g.dialog),
            sectionId: secId,
            sectionTitle: secId ? (sectionTitleMap.get(secId) || '') : '',
            groupIndex: gIdx,
            depth,
            treeNum,
            stepNum: treeNum,
            num: treeNum,
            isLastSibling,
            ancestorHasMore: ancestorHasMore.slice(),
            hasChildren,
            hiddenByCollapse: Boolean(ancestorCollapsed),
            parentIdInGroup,
            siblingIndex: idx,
            siblingCount: nodes.length,
            isFirstInGroup: idx === 0,
            isLastInGroup: isLastSibling,
            groupSize: rawNodeList.length
          };
          allRawEntries.push(entry);
          if (!ancestorCollapsed) visibleBuilt.push(entry);
          if (kids.length > 0) {
            visit(
              kids,
              depth + 1,
              treeNum,
              ancestorHasMore.concat(!isLastSibling),
              ancestorCollapsed || Boolean(node.collapsed)
            );
          }
        });
      }

      visit(roots, 0, '', [], false);
      return { allRawEntries, visibleBuilt };
    };

    groups.forEach((g, gIdx) => {
      const fullTree = buildGroupTree(g, gIdx, g.rawNodes);
      g.allEntries = fullTree.allRawEntries;
      g.entries = fullTree.visibleBuilt;

      if (!g.isTopic && g.dialog && Array.isArray(g.dialog.sections) && g.dialog.sections.length > 0) {
        const secIdSet = new Set(g.dialog.sections.map(s => s.id));
        g.sections = g.dialog.sections.map(sec => {
          const secAllEntries = g.allEntries.filter(e => e.node.sectionId === sec.id);
          const secVisibleEntries = g.entries.filter(e => e.node.sectionId === sec.id);
          return {
            id: sec.id,
            title: sec.title,
            collapsed: Boolean(sec.collapsed),
            allEntries: secAllEntries,
            entries: secVisibleEntries,
            totalCount: secAllEntries.length,
            doneCount: secAllEntries.filter(e => e.node.status === 'done').length,
            runningCount: secAllEntries.filter(e => e.node.status === 'waiting').length,
            reviewingCount: secAllEntries.filter(e => e.node.status === 'reviewing').length
          };
        });
        g.unsectionedAllEntries = g.allEntries.filter(e => !e.node.sectionId || !secIdSet.has(e.node.sectionId));
        g.unsectionedEntries = g.entries.filter(e => !e.node.sectionId || !secIdSet.has(e.node.sectionId));
      }

      g.allEntries.forEach(entry => {
        map.set(entry.node.id, entry);
      });
      g.totalCount = g.allEntries.length;
    });

    const activeGroups = [];
    const archivedGroups = [];
    groups.forEach(g => {
      (g.isArchived ? archivedGroups : activeGroups).push(g);
    });
    const orderedList = [];
    activeGroups.forEach(g => g.entries.forEach(e => orderedList.push(e)));
    archivedGroups.forEach(g => g.entries.forEach(e => orderedList.push(e)));

    return { groups, activeGroups, archivedGroups, groupMap, map, list: orderedList };
  }

  function spliceSubtreeNodes(task, movingIds, anchorId, insertAfter) {
    const nodes = task.nodes || [];
    const nodeById = new Map(nodes.map(n => [n.id, n]));
    const movingSet = new Set(movingIds);
    const movingNodes = movingIds.map(id => nodeById.get(id)).filter(Boolean);
    if (movingNodes.length === 0) return false;
    const remaining = nodes.filter(n => !movingSet.has(n.id));
    if (anchorId) {
      const idx = remaining.findIndex(n => n.id === anchorId);
      if (idx !== -1) {
        remaining.splice(insertAfter ? idx + 1 : idx, 0, ...movingNodes);
        task.nodes = remaining;
        return true;
      }
    }
    remaining.push(...movingNodes);
    task.nodes = remaining;
    return true;
  }

  function syncSubtreeSectionClient(task, movingIds, sectionId) {
    const moveSet = new Set(movingIds);
    (task.nodes || []).forEach(n => {
      if (!moveSet.has(n.id)) return;
      if (sectionId) n.sectionId = sectionId;
      else delete n.sectionId;
    });
  }

  function moveStepWithinGroup(task, nodeId, delta) {
    ensureFlatNodes(task);
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry) return false;
    const g = groupMap.get(entry.groupKey);
    if (!g) return false;
    const siblings = g.allEntries.filter(e => e.parentIdInGroup === entry.parentIdInGroup);
    const pos = siblings.findIndex(e => e.node.id === nodeId);
    const swapPos = pos + delta;
    if (pos === -1 || swapPos < 0 || swapPos >= siblings.length) return false;
    const siblingEntry = siblings[swapPos];
    const movingIds = getSubtreeIdsFromEntries(g.allEntries, nodeId);
    if (!entry.parentIdInGroup && !g.isTopic && siblingEntry.node.sectionId !== entry.node.sectionId) {
      syncSubtreeSectionClient(task, movingIds, siblingEntry.node.sectionId || '');
    }
    if (delta < 0) {
      return spliceSubtreeNodes(task, movingIds, siblingEntry.node.id, false);
    }
    const targetIds = getSubtreeIdsFromEntries(g.allEntries, siblingEntry.node.id);
    return spliceSubtreeNodes(task, movingIds, targetIds[targetIds.length - 1], true);
  }

  function indentNodeInGroup(task, nodeId) {
    ensureFlatNodes(task);
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry) return false;
    const g = groupMap.get(entry.groupKey);
    if (!g) return false;
    const siblings = g.allEntries.filter(e => e.parentIdInGroup === entry.parentIdInGroup);
    const pos = siblings.findIndex(e => e.node.id === nodeId);
    if (pos <= 0) return false;
    const prevSib = siblings[pos - 1];
    const prevIds = getSubtreeIdsFromEntries(g.allEntries, prevSib.node.id);
    const movingIds = getSubtreeIdsFromEntries(g.allEntries, nodeId);
    entry.node.parentId = prevSib.node.id;
    prevSib.node.collapsed = false;
    if (!g.isTopic) {
      syncSubtreeSectionClient(task, movingIds, prevSib.node.sectionId || '');
    }
    return spliceSubtreeNodes(task, movingIds, prevIds[prevIds.length - 1], true);
  }

  function outdentNodeInGroup(task, nodeId) {
    ensureFlatNodes(task);
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry || !entry.parentIdInGroup) return false;
    const g = groupMap.get(entry.groupKey);
    const parentEntry = map.get(entry.parentIdInGroup);
    if (!g || !parentEntry) return false;
    const movingIds = getSubtreeIdsFromEntries(g.allEntries, nodeId);
    const movingSet = new Set(movingIds);
    const parentIds = getSubtreeIdsFromEntries(g.allEntries, parentEntry.node.id).filter(id => !movingSet.has(id));
    entry.node.parentId = parentEntry.parentIdInGroup || '';
    const anchorId = parentIds[parentIds.length - 1] || parentEntry.node.id;
    return spliceSubtreeNodes(task, movingIds, anchorId, true);
  }

  function moveStepToTarget(task, sourceId, targetNodeId, modeOrAfter, targetGroupKey, targetSectionId) {
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    if (targetNodeId === sourceId) return false;
    let mode = 'before';
    if (modeOrAfter === 'child' || modeOrAfter === 'after' || modeOrAfter === 'before') mode = modeOrAfter;
    else if (modeOrAfter === true) mode = 'after';

    const { groupMap, map } = indexSessionGroups(task);
    const srcEntry = map.get(sourceId);
    if (!srcEntry) return false;
    const srcGroup = groupMap.get(srcEntry.groupKey);
    const movingIds = srcGroup ? getSubtreeIdsFromEntries(srcGroup.allEntries, sourceId) : [sourceId];
    const movingSet = new Set(movingIds);
    if (targetNodeId && movingSet.has(targetNodeId)) return false;

    const targetEntry = targetNodeId ? map.get(targetNodeId) : null;
    const targetGroup = targetGroupKey
      ? (groupMap.get(targetGroupKey) || null)
      : (targetEntry ? groupMap.get(targetEntry.groupKey) : null);

    let resolvedSectionId = '';
    if (targetGroup && targetGroup.dialog) {
      const targetKind = resolveGroupKind(targetGroup.dialog);
      const targetSections = targetKind !== 'topic' && Array.isArray(targetGroup.dialog.sections)
        ? targetGroup.dialog.sections
        : [];
      if (targetKind !== 'topic' && targetSections.length > 0) {
        if (targetEntry) {
          resolvedSectionId = (targetEntry.node.sectionId && targetSections.some(s => s.id === targetEntry.node.sectionId))
            ? targetEntry.node.sectionId
            : '';
        } else if (targetSectionId === '__tail__') {
          resolvedSectionId = '';
        } else if (targetSectionId && targetSections.some(s => s.id === targetSectionId)) {
          resolvedSectionId = targetSectionId;
        } else {
          resolvedSectionId = '';
        }
      }
      const isCrossGroupMove = Boolean(targetGroup.key !== srcEntry.groupKey);
      if (isCrossGroupMove && movingIds.length > 0) {
        snapshotLegacySectionedBaseline(task, targetGroup.dialog);
      }
      const nodeById = new Map((task.nodes || []).map(n => [n.id, n]));
      movingIds.forEach(id => {
        const n = nodeById.get(id);
        if (n) {
          if (isCrossGroupMove && n.parentId && !movingSet.has(n.parentId)) {
            n.parentId = '';
          }
          n.dialogId = targetGroup.dialog.id;
          n.sessionId = targetKind === 'topic' ? '' : targetGroup.dialog.sessionId;
          n.dialogMode = 'inherit';
          if (resolvedSectionId) n.sectionId = resolvedSectionId;
          else delete n.sectionId;
        }
      });
      if (isCrossGroupMove) {
        (task.nodes || []).forEach(rem => {
          if (!movingSet.has(rem.id) && rem.parentId && movingSet.has(rem.parentId)) {
            rem.parentId = '';
          }
        });
      }
    }

    if (mode === 'child' && targetEntry && targetGroup) {
      srcEntry.node.parentId = targetEntry.node.id;
      targetEntry.node.collapsed = false;
      const tIds = getSubtreeIdsFromEntries(targetGroup.allEntries, targetEntry.node.id).filter(id => !movingSet.has(id));
      const anchor = tIds[tIds.length - 1] || targetEntry.node.id;
      return spliceSubtreeNodes(task, movingIds, anchor, true);
    }

    if (targetEntry && targetGroup) {
      srcEntry.node.parentId = targetEntry.parentIdInGroup || '';
      if (mode === 'before') {
        return spliceSubtreeNodes(task, movingIds, targetEntry.node.id, false);
      }
      const tIds = getSubtreeIdsFromEntries(targetGroup.allEntries, targetEntry.node.id).filter(id => !movingSet.has(id));
      const anchor = tIds[tIds.length - 1] || targetEntry.node.id;
      return spliceSubtreeNodes(task, movingIds, anchor, true);
    }

    // Moving onto a section header or dialog header without specific target row
    if (srcEntry.node.parentId) {
      srcEntry.node.parentId = '';
    }
    if (resolvedSectionId && targetGroup && targetGroup.dialog && Array.isArray(targetGroup.dialog.sections)) {
      const secList = targetGroup.dialog.sections;
      const targetSecIdx = secList.findIndex(s => s.id === resolvedSectionId);
      const remainingEntries = targetGroup.allEntries.filter(e => !movingSet.has(e.node.id));
      const inTargetSec = remainingEntries.filter(e => e.node.sectionId === resolvedSectionId);
      if (inTargetSec.length > 0) {
        return spliceSubtreeNodes(task, movingIds, inTargetSec[inTargetSec.length - 1].node.id, true);
      }
      for (let i = targetSecIdx - 1; i >= 0; i--) {
        const prevEntries = remainingEntries.filter(e => e.node.sectionId === secList[i].id);
        if (prevEntries.length > 0) {
          return spliceSubtreeNodes(task, movingIds, prevEntries[prevEntries.length - 1].node.id, true);
        }
      }
      for (let i = targetSecIdx + 1; i < secList.length; i++) {
        const nextEntries = remainingEntries.filter(e => e.node.sectionId === secList[i].id);
        if (nextEntries.length > 0) {
          return spliceSubtreeNodes(task, movingIds, nextEntries[0].node.id, false);
        }
      }
    }
    const remainingLast = targetGroup
      ? targetGroup.allEntries.filter(e => !movingSet.has(e.node.id)).pop()
      : null;
    return spliceSubtreeNodes(task, movingIds, remainingLast ? remainingLast.node.id : '', true);
  }

  function addSectionToDialogClient(task, groupKey) {
    if (!task || !groupKey) return null;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const dlg = (task.dialogs || []).find(d => d.id === groupKey);
    if (!dlg || resolveGroupKind(dlg) === 'topic') return null;
    const dlgNodes = (task.nodes || []).filter(n => n.dialogId === dlg.id);
    if (!Array.isArray(dlg.sections) || dlg.sections.length === 0) {
      if (dlgNodes.length > 0) {
        const firstSec = { id: uid('sec'), title: '阶段 1' };
        const secondSec = { id: uid('sec'), title: '阶段 2' };
        dlg.sections = [firstSec, secondSec];
        dlgNodes.forEach(n => { n.sectionId = firstSec.id; });
        task.updatedAt = Date.now();
        return secondSec;
      }
      const soleSec = { id: uid('sec'), title: '阶段 1' };
      dlg.sections = [soleSec];
      task.updatedAt = Date.now();
      return soleSec;
    }
    const newSec = { id: uid('sec'), title: '阶段 ' + (dlg.sections.length + 1) };
    dlg.sections.push(newSec);
    task.updatedAt = Date.now();
    return newSec;
  }

  function splitSectionAtNodeClient(task, nodeId) {
    if (!task || !nodeId) return null;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry || entry.isTopic || entry.parentIdInGroup) return null;
    const g = groupMap.get(entry.groupKey);
    const dlg = g && g.dialog;
    if (!g || !dlg) return null;

    const assignRootSubtree = (rootEntry, secId) => {
      const ids = new Set(getSubtreeIdsFromEntries(g.allEntries, rootEntry.node.id));
      (task.nodes || []).forEach(n => {
        if (ids.has(n.id)) n.sectionId = secId;
      });
    };

    if (!Array.isArray(dlg.sections) || dlg.sections.length === 0) {
      const roots = g.allEntries.filter(e => e.depth === 0);
      const splitIdx = roots.findIndex(e => e.node.id === nodeId);
      if (splitIdx === -1) return null;
      if (splitIdx === 0) {
        const sec1 = { id: uid('sec'), title: '阶段 1' };
        dlg.sections = [sec1];
        roots.forEach(r => assignRootSubtree(r, sec1.id));
        task.updatedAt = Date.now();
        return { dialog: dlg, createdSection: sec1 };
      }
      const sec1 = { id: uid('sec'), title: '阶段 1' };
      const sec2 = { id: uid('sec'), title: '阶段 2' };
      dlg.sections = [sec1, sec2];
      roots.forEach((r, idx) => assignRootSubtree(r, idx < splitIdx ? sec1.id : sec2.id));
      task.updatedAt = Date.now();
      return { dialog: dlg, createdSection: sec2 };
    }

    const secIdSet = new Set(dlg.sections.map(s => s.id));
    const curSecId = (entry.node.sectionId && secIdSet.has(entry.node.sectionId)) ? entry.node.sectionId : '';
    if (!curSecId) {
      const allRoots = g.allEntries.filter(e => e.depth === 0);
      const startIdx = allRoots.findIndex(e => e.node.id === nodeId);
      if (startIdx === -1) return null;
      const runRoots = [];
      let nextSecId = '';
      for (let i = startIdx; i < allRoots.length; i++) {
        const r = allRoots[i];
        const rSec = (r.node.sectionId && secIdSet.has(r.node.sectionId)) ? r.node.sectionId : '';
        if (rSec) {
          nextSecId = rSec;
          break;
        }
        runRoots.push(r);
      }
      const newSec = { id: uid('sec'), title: '阶段 ' + (dlg.sections.length + 1) };
      const insertIdx = nextSecId ? dlg.sections.findIndex(s => s.id === nextSecId) : -1;
      if (insertIdx !== -1) dlg.sections.splice(insertIdx, 0, newSec);
      else dlg.sections.push(newSec);
      runRoots.forEach(r => assignRootSubtree(r, newSec.id));
      task.updatedAt = Date.now();
      return { dialog: dlg, createdSection: newSec };
    }

    const curSecIdx = dlg.sections.findIndex(s => s.id === curSecId);
    if (curSecIdx === -1) return null;
    const secRoots = g.allEntries.filter(e => e.depth === 0 && e.node.sectionId === curSecId);
    const splitPos = secRoots.findIndex(e => e.node.id === nodeId);
    if (splitPos <= 0) return null;

    const newSec = { id: uid('sec'), title: '阶段 ' + (dlg.sections.length + 1) };
    dlg.sections.splice(curSecIdx + 1, 0, newSec);
    for (let i = splitPos; i < secRoots.length; i++) {
      assignRootSubtree(secRoots[i], newSec.id);
    }
    task.updatedAt = Date.now();
    return { dialog: dlg, createdSection: newSec };
  }

  function packTailToSectionClient(task, groupKey) {
    if (!task || !groupKey) return null;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const dlg = (task.dialogs || []).find(d => d.id === groupKey);
    if (!dlg || resolveGroupKind(dlg) === 'topic' || !Array.isArray(dlg.sections) || dlg.sections.length === 0) return null;
    const secIdSet = new Set(dlg.sections.map(s => s.id));
    const tailNodes = (task.nodes || []).filter(n => n.dialogId === dlg.id && (!n.sectionId || !secIdSet.has(n.sectionId)));
    if (tailNodes.length === 0) return null;
    const newSec = { id: uid('sec'), title: '阶段 ' + (dlg.sections.length + 1) };
    dlg.sections.push(newSec);
    tailNodes.forEach(n => { n.sectionId = newSec.id; });
    task.updatedAt = Date.now();
    return newSec;
  }

  function releaseNodeFromSectionClient(task, nodeId) {
    if (!task || !nodeId) return false;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry || entry.isTopic || entry.parentIdInGroup) return false;
    const g = groupMap.get(entry.groupKey);
    const oldSecId = entry.node.sectionId || '';
    if (!g || !g.dialog || !oldSecId) return false;
    const subIds = getSubtreeIdsFromEntries(g.allEntries, nodeId);
    const subSet = new Set(subIds);
    const sameSecRoots = g.allEntries.filter(e => e.depth === 0 && e.node.sectionId === oldSecId);
    const rootPos = sameSecRoots.findIndex(e => e.node.id === nodeId);
    (task.nodes || []).forEach(n => {
      if (subSet.has(n.id)) delete n.sectionId;
    });
    // Only relocate if releasing a middle root inside a section, so the section stays contiguous
    if (rootPos > 0 && rootPos < sameSecRoots.length - 1) {
      const lastSecRoot = sameSecRoots[sameSecRoots.length - 1];
      const lastSecIds = getSubtreeIdsFromEntries(g.allEntries, lastSecRoot.node.id);
      const anchorId = lastSecIds[lastSecIds.length - 1] || lastSecRoot.node.id;
      spliceSubtreeNodes(task, subIds, anchorId, true);
    }
    task.updatedAt = Date.now();
    return true;
  }

  function moveSectionInDialogClient(task, groupKey, sectionId, direction) {
    if (!task || !groupKey || !sectionId) return false;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const dlg = (task.dialogs || []).find(d => d.id === groupKey);
    if (!dlg || !Array.isArray(dlg.sections) || dlg.sections.length <= 1) return false;
    const idx = dlg.sections.findIndex(s => s.id === sectionId);
    if (idx === -1) return false;
    let targetIdx = idx;
    if (direction === 'top') targetIdx = 0;
    else if (direction === 'up') targetIdx = Math.max(0, idx - 1);
    else if (direction === 'down') targetIdx = Math.min(dlg.sections.length - 1, idx + 1);
    if (targetIdx === idx) return false;
    const [sec] = dlg.sections.splice(idx, 1);
    dlg.sections.splice(targetIdx, 0, sec);
    ensureTaskDialogsClient(task);
    task.updatedAt = Date.now();
    return true;
  }

  function dissolveSectionShellClient(task, groupKey, sectionId) {
    if (!task || !groupKey || !sectionId) return null;
    ensureFlatNodes(task);
    ensureTaskDialogsClient(task);
    const dlg = (task.dialogs || []).find(d => d.id === groupKey);
    if (!dlg || !Array.isArray(dlg.sections)) return null;
    const secIdx = dlg.sections.findIndex(s => s.id === sectionId);
    if (secIdx === -1) return null;
    const [removed] = dlg.sections.splice(secIdx, 1);
    if (dlg.sections.length === 0) {
      delete dlg.sections;
    }
    (task.nodes || []).forEach(n => {
      if (n.dialogId === dlg.id && n.sectionId === sectionId) {
        delete n.sectionId;
      }
    });
    ensureTaskDialogsClient(task);
    task.updatedAt = Date.now();
    return removed;
  }

  function renameSectionClient(task, groupKey, sectionId, rawTitle) {
    if (!task || !groupKey || !sectionId) return false;
    const dlg = (task.dialogs || []).find(d => d.id === groupKey);
    if (!dlg || !Array.isArray(dlg.sections)) return false;
    const sec = dlg.sections.find(s => s.id === sectionId);
    if (!sec) return false;
    const next = (rawTitle || '').trim();
    if (next && next !== sec.title) {
      sec.title = next;
      task.updatedAt = Date.now();
      return true;
    }
    return false;
  }

  function moveNodeToDialog(task, nodeId, targetDialogId) {
    return moveStepToTarget(task, nodeId, '', 'after', targetDialogId);
  }

  function moveDialogToTarget(task, srcGroupKey, targetGroupKey, mode) {
    if (!task || !srcGroupKey || !targetGroupKey || srcGroupKey === targetGroupKey) return false;
    ensureTaskDialogsClient(task);
    const dialogs = task.dialogs || [];
    const fromIdx = dialogs.findIndex(d => d.id === srcGroupKey);
    const toIdx = dialogs.findIndex(d => d.id === targetGroupKey);
    if (fromIdx === -1 || toIdx === -1) return false;
    const [moved] = dialogs.splice(fromIdx, 1);
    let insertIdx = dialogs.findIndex(d => d.id === targetGroupKey);
    if (insertIdx === -1) insertIdx = dialogs.length;
    else if (mode === 'after') insertIdx += 1;
    if (insertIdx === fromIdx) {
      dialogs.splice(insertIdx, 0, moved);
      return false;
    }
    dialogs.splice(insertIdx, 0, moved);
    return true;
  }

  function getOriginPromptText(task, orderedEntries) {
    const explicit = (task && task.firstPrompt || '').trim();
    if (explicit) return explicit;
    const first = orderedEntries && orderedEntries[0];
    return first && first.node && first.node.promptText ? first.node.promptText.trim() : '';
  }

  function findNodeAndParent(nodes, targetId, parent = null) {
    for (let i = 0; i < (nodes || []).length; i++) {
      if (nodes[i].id === targetId) {
        return { node: nodes[i], parent, list: nodes, index: i };
      }
      const found = findNodeAndParent(nodes[i].children || [], targetId, nodes[i]);
      if (found) return found;
    }
    return null;
  }

  function createClientNode(opts = {}) {
    return {
      id: uid('node'),
      title: opts.title !== undefined ? opts.title : '',
      growthKind: opts.growthKind || 'main',
      status: opts.status || 'draft',
      promptText: opts.promptText || '',
      isSentLocked: Boolean(opts.isSentLocked),
      sentCardCollapsed: Boolean(opts.sentCardCollapsed),
      waitingNotes: opts.waitingNotes || '',
      attachments: Array.isArray(opts.attachments) ? opts.attachments : [],
      criteria: opts.criteria || [],
      extraNotes: opts.extraNotes || '',
      parentId: opts.parentId || '',
      dialogId: opts.dialogId || '',
      ...(opts.sectionId ? { sectionId: opts.sectionId } : {}),
      dialogMode: opts.dialogMode || 'inherit',
      sessionId: opts.sessionId || '',
      dependsOnId: opts.dependsOnId || '',
      collapsed: false,
      children: [],
      updatedAt: Date.now()
    };
  }

  function getDefaultTopicInboxClient(task) {
    const dialogs = Array.isArray(task && task.dialogs) ? task.dialogs : [];
    return dialogs.find(d => d && !d.archived && isInboxTopicDialog(d))
      || dialogs.find(d => d && !d.archived && resolveGroupKind(d) === 'topic')
      || null;
  }

  function pickPreferredDefaultNodeId(task) {
    const nodes = Array.isArray(task && task.nodes) ? task.nodes : [];
    if (nodes.length === 0) return null;
    const dialogs = Array.isArray(task && task.dialogs) ? task.dialogs : [];
    const archivedIds = new Set(dialogs.filter(d => d && d.archived).map(d => d.id));
    const topicIds = new Set(dialogs.filter(d => d && !d.archived && resolveGroupKind(d) === 'topic').map(d => d.id));
    const liveNodes = nodes.filter(n => n && (!n.dialogId || !archivedIds.has(n.dialogId)));
    const pool = liveNodes.length > 0 ? liveNodes : nodes;
    const pickLatest = (list) => {
      if (!list.length) return null;
      let best = list[list.length - 1];
      let bestTs = Number((best && (best.updatedAt || best.createdAt)) || 0);
      for (let i = list.length - 2; i >= 0; i--) {
        const cand = list[i];
        const ts = Number((cand && (cand.updatedAt || cand.createdAt)) || 0);
        if (ts > bestTs) {
          best = cand;
          bestTs = ts;
        }
      }
      return best ? best.id : null;
    };
    const isDraft = (n) => !n.status || n.status === 'draft';
    const isUndone = (n) => n.status !== 'done';
    const inTopic = (n) => Boolean(n.dialogId && topicIds.has(n.dialogId));
    return (
      pickLatest(pool.filter(n => inTopic(n) && isDraft(n))) ||
      pickLatest(pool.filter(n => inTopic(n) && isUndone(n))) ||
      pickLatest(pool.filter(n => isDraft(n))) ||
      pickLatest(pool.filter(n => isUndone(n))) ||
      (pool[0] && pool[0].id) ||
      (nodes[0] && nodes[0].id) ||
      null
    );
  }

  function inheritDeepenMaterials(parentNode, inheritedSid = '') {
    return createClientNode({
      title: '',
      growthKind: 'deepen',
      status: 'draft',
      parentId: parentNode.id,
      dialogId: parentNode.dialogId || '',
      ...(parentNode.sectionId ? { sectionId: parentNode.sectionId } : {}),
      dialogMode: parentNode.dialogMode || 'inherit',
      sessionId: (parentNode.sessionId || '').trim() || inheritedSid || '',
      dependsOnId: '',
      isSentLocked: false,
      waitingNotes: ''
    });
  }

  function buildInlineRefTokenEntriesClient(refCtx) {
    if (!refCtx || !refCtx.node || !Array.isArray(refCtx.node.refs) || refCtx.node.refs.length === 0) {
      return [];
    }
    const targetScope = refCtx.scope === 'waiting' ? 'waiting' : 'prompt';
    return refCtx.node.refs
      .filter(r => r && r.nodeId && r.token && ((r.scope || 'prompt') === targetScope))
      .map(r => {
        const hit = findNodeAcrossTasksClient(refCtx.tasks || [], r.nodeId);
        const fullLabel = hit && hit.node ? getNodeDisplayLabelForRefClient(hit.node) : ('失效需求 ' + String(r.nodeId).slice(-5));
        const taskTitle = hit && hit.task ? String(hit.task.title || '当前任务').trim() : '';
        const escTok = escapeHtml(r.token);
        const resolvedTaskId = hit && hit.task ? hit.task.id : (r.taskId || '');
        const isMissing = !hit || !hit.node;
        const tip = isMissing
          ? '关联需求已删除（可直接删除此引用文字）'
          : ('🔗 ' + fullLabel + (taskTitle ? (' · ' + taskTitle) : '') + '\\n点击跳转详情页 · 悬停可选「◫ 分屏」');
        const spanHtml = '<span class="hl-node-ref' + (isMissing ? ' is-missing' : '') + '"' +
          ' data-ref-node-id="' + escapeHtml(r.nodeId) + '"' +
          ' data-ref-task-id="' + escapeHtml(resolvedTaskId) + '"' +
          ' data-ref-scope="' + escapeHtml(targetScope) + '"' +
          ' data-ref-token="' + escapeHtml(r.token) + '"' +
          ' data-ref-label="' + escapeHtml(fullLabel) + '"' +
          ' title="' + escapeHtml(tip) + '">' + escTok + '</span>';
        return {
          ref: r,
          escTok,
          spanHtml
        };
      })
      .sort((a, b) => b.escTok.length - a.escTok.length);
  }

  function highlightInlineNodeRefsHtml(htmlWithTags, refCtx, prebuiltEntries) {
    const tokenEntries = Array.isArray(prebuiltEntries)
      ? prebuiltEntries
      : buildInlineRefTokenEntriesClient(refCtx);
    if (tokenEntries.length === 0) return htmlWithTags;

    let hasAny = false;
    for (const item of tokenEntries) {
      if (item.escTok && htmlWithTags.includes(item.escTok)) {
        hasAny = true;
        break;
      }
    }
    if (!hasAny) return htmlWithTags;

    const parts = String(htmlWithTags || '').split(/(<[^>]+>)/g);
    return parts.map(part => {
      if (!part || part[0] === '<') return part;
      let segment = part;
      for (const item of tokenEntries) {
        if (!item.escTok || !segment.includes(item.escTok)) continue;
        segment = segment.split(item.escTok).join(item.spanHtml);
      }
      return segment;
    }).join('');
  }

  function highlightInlineBackdrop(escapedBody, refCtx, prebuiltEntries) {
    const base = escapedBody
      .replace(/(\`[^\`]+?\`)/g, '<span class="hl-code">$1</span>')
      .replace(/(\\*\\*[^*]+?\\*\\*)/g, '<span class="hl-bold">$1</span>')
      .replace(/(\\[弃\\]|⏳|✅|✓|🔒|⚠️)/g, '<span class="hl-emoji">$1</span>');
    return highlightInlineNodeRefsHtml(base, refCtx, prebuiltEntries);
  }

  function renderIndentGuides(ws) {
    let html = '';
    let i = 0;
    let lvl = 0;
    while (i < ws.length) {
      if (ws[i] === '\\t') {
        html += '<span class="hl-ig hl-ig-' + (lvl % 4) + '">\\t</span>';
        lvl += 1;
        i += 1;
      } else if (ws[i] === ' ' && ws[i + 1] === ' ') {
        html += '<span class="hl-ig hl-ig-' + (lvl % 4) + '">  </span>';
        lvl += 1;
        i += 2;
      } else {
        html += ' ';
        i += 1;
      }
    }
    return { html, lvl };
  }

  function renderEditorBackdropLine(line, inFenceBefore, refCtx, prebuiltEntries) {
    if (line === '') {
      return {
        html: '<div class="hl-line hl-blank' + (inFenceBefore ? ' hl-fence' : '') + '">&#8203;</div>',
        inFenceAfter: inFenceBefore
      };
    }

    if (/^\\s*\`{3,4}/.test(line)) {
      return {
        html: '<div class="hl-line hl-fence hl-dim">' + escapeHtml(line) + '</div>',
        inFenceAfter: !inFenceBefore
      };
    }

    if (inFenceBefore) {
      return {
        html: '<div class="hl-line hl-fence">' + escapeHtml(line) + '</div>',
        inFenceAfter: true
      };
    }

    if (/^\\s*---+\\s*$/.test(line)) {
      return {
        html: '<div class="hl-line hl-hr hl-dim">' + escapeHtml(line) + '</div>',
        inFenceAfter: false
      };
    }

    const hMatch = line.match(/^(#{1,4})(\\s+)(.*)$/);
    if (hMatch) {
      const lvl = Math.min(hMatch[1].length, 3);
      return {
        html: '<div class="hl-line hl-h hl-h' + lvl + '">' +
          '<span class="hl-dim">' + escapeHtml(hMatch[1]) + '</span>' +
          escapeHtml(hMatch[2]) +
          '<span class="hl-h-text">' + highlightInlineBackdrop(escapeHtml(hMatch[3]), refCtx, prebuiltEntries) + '</span>' +
        '</div>',
        inFenceAfter: false
      };
    }

    const taskMatch = line.match(/^([ \\t]*)([-*]\\s+\\[( |x|X)\\])(\\s*)(.*)$/);
    if (taskMatch) {
      const { html: igHtml } = renderIndentGuides(taskMatch[1]);
      const isDone = taskMatch[3].toLowerCase() === 'x';
      return {
        html: '<div class="hl-line ' + (isDone ? 'hl-done' : '') + '">' +
          igHtml +
          '<span class="' + (isDone ? 'hl-check-done' : 'hl-check-todo') + '">' + escapeHtml(taskMatch[2]) + '</span>' +
          escapeHtml(taskMatch[4]) +
          highlightInlineBackdrop(escapeHtml(taskMatch[5]), refCtx, prebuiltEntries) +
        '</div>',
        inFenceAfter: false
      };
    }

    const ulMatch = line.match(/^([ \\t]*)([-*•]|\\d+\\.)(\\s+)(.*)$/);
    if (ulMatch) {
      const { html: igHtml, lvl } = renderIndentGuides(ulMatch[1]);
      return {
        html: '<div class="hl-line hl-list-line">' +
          igHtml +
          '<span class="hl-bullet hl-b-' + (lvl % 4) + '">' + escapeHtml(ulMatch[2]) + '</span>' +
          escapeHtml(ulMatch[3]) +
          highlightInlineBackdrop(escapeHtml(ulMatch[4]), refCtx, prebuiltEntries) +
        '</div>',
        inFenceAfter: false
      };
    }

    const qtMatch = line.match(/^([ \\t]*)(>\\s?)(.*)$/);
    if (qtMatch) {
      const { html: igHtml } = renderIndentGuides(qtMatch[1]);
      return {
        html: '<div class="hl-line hl-quote">' +
          igHtml +
          '<span class="hl-quote-mark">' + escapeHtml(qtMatch[2]) + '</span>' +
          highlightInlineBackdrop(escapeHtml(qtMatch[3]), refCtx, prebuiltEntries) +
        '</div>',
        inFenceAfter: false
      };
    }

    const wsMatch = line.match(/^([ \\t]+)(.*)$/);
    if (wsMatch) {
      const { html: igHtml } = renderIndentGuides(wsMatch[1]);
      return {
        html: '<div class="hl-line">' + igHtml + highlightInlineBackdrop(escapeHtml(wsMatch[2]), refCtx, prebuiltEntries) + '</div>',
        inFenceAfter: false
      };
    }

    return {
      html: '<div class="hl-line">' + highlightInlineBackdrop(escapeHtml(line), refCtx, prebuiltEntries) + '</div>',
      inFenceAfter: false
    };
  }

  /**
   * Renders a 1:1 character-and-wrap-locked syntax & indent-guide layer behind textarea.
   * Deliberately preserves exact font-size, letter-spacing and zero horizontal borders/margins.
   */
  function renderEditorBackdrop(rawText, refCtx) {
    const lines = String(rawText || '').replace(/\\r\\n?/g, '\\n').split('\\n');
    const prebuiltEntries = buildInlineRefTokenEntriesClient(refCtx);
    let inFence = false;
    const out = new Array(lines.length);
    for (let i = 0; i < lines.length; i += 1) {
      const rendered = renderEditorBackdropLine(lines[i], inFence, refCtx, prebuiltEntries);
      out[i] = rendered.html;
      inFence = rendered.inFenceAfter;
    }
    return out.join('');
  }

  function updateEditorBackdropIncremental(backdropEl, rawText, refCtx) {
    if (!backdropEl) return 'noop';
    const normalized = String(rawText || '').replace(/\\r\\n?/g, '\\n');
    const lines = normalized.split('\\n');
    const prebuiltEntries = buildInlineRefTokenEntriesClient(refCtx);
    const refSig = prebuiltEntries.map(e => e.escTok + ':' + e.ref.nodeId).join('|');
    const fencesBefore = new Array(lines.length);
    let fenceState = false;
    for (let i = 0; i < lines.length; i += 1) {
      fencesBefore[i] = fenceState;
      if (/^\\s*\`{3,4}/.test(lines[i])) {
        fenceState = !fenceState;
      }
    }

    const prevLines = backdropEl.__acpLines;
    const prevFences = backdropEl.__acpFences;
    const prevRefSig = backdropEl.__acpRefSig;

    if (
      !Array.isArray(prevLines) ||
      !Array.isArray(prevFences) ||
      prevRefSig !== refSig ||
      backdropEl.children.length !== prevLines.length
    ) {
      const htmlParts = new Array(lines.length);
      for (let i = 0; i < lines.length; i += 1) {
        htmlParts[i] = renderEditorBackdropLine(lines[i], fencesBefore[i], refCtx, prebuiltEntries).html;
      }
      backdropEl.innerHTML = htmlParts.join('');
      backdropEl.__acpLines = lines;
      backdropEl.__acpFences = fencesBefore;
      backdropEl.__acpRefSig = refSig;
      return 'full';
    }

    let prefix = 0;
    const minLen = Math.min(prevLines.length, lines.length);
    while (prefix < minLen && prevLines[prefix] === lines[prefix] && prevFences[prefix] === fencesBefore[prefix]) {
      prefix += 1;
    }

    if (prefix === prevLines.length && prefix === lines.length) {
      return 'noop';
    }

    let suffix = 0;
    while (
      suffix < (prevLines.length - prefix) &&
      suffix < (lines.length - prefix) &&
      prevLines[prevLines.length - 1 - suffix] === lines[lines.length - 1 - suffix] &&
      prevFences[prevLines.length - 1 - suffix] === fencesBefore[lines.length - 1 - suffix]
    ) {
      suffix += 1;
    }

    const oldEnd = prevLines.length - suffix;
    const newEnd = lines.length - suffix;
    const oldChangedCount = oldEnd - prefix;
    const newChangedCount = newEnd - prefix;

    // 大范围变化（例如粘贴整篇文档或切换节点）直接全量替换更高效
    if (newChangedCount > 40 && newChangedCount > lines.length * 0.6) {
      const htmlParts = new Array(lines.length);
      for (let i = 0; i < lines.length; i += 1) {
        htmlParts[i] = renderEditorBackdropLine(lines[i], fencesBefore[i], refCtx, prebuiltEntries).html;
      }
      backdropEl.innerHTML = htmlParts.join('');
      backdropEl.__acpLines = lines;
      backdropEl.__acpFences = fencesBefore;
      backdropEl.__acpRefSig = refSig;
      return 'full';
    }

    const tmp = document.createElement('div');
    if (newChangedCount > 0) {
      const fragParts = new Array(newChangedCount);
      for (let i = 0; i < newChangedCount; i += 1) {
        const lineIdx = prefix + i;
        fragParts[i] = renderEditorBackdropLine(lines[lineIdx], fencesBefore[lineIdx], refCtx, prebuiltEntries).html;
      }
      tmp.innerHTML = fragParts.join('');
    }

    const anchorNode = backdropEl.children[oldEnd] || null;
    for (let i = oldEnd - 1; i >= prefix; i -= 1) {
      const child = backdropEl.children[i];
      if (child) backdropEl.removeChild(child);
    }
    const frag = document.createDocumentFragment();
    while (tmp.firstChild) {
      frag.appendChild(tmp.firstChild);
    }
    backdropEl.insertBefore(frag, anchorNode);

    backdropEl.__acpLines = lines;
    backdropEl.__acpFences = fencesBefore;
    backdropEl.__acpRefSig = refSig;
    return oldChangedCount === 0 && newChangedCount === 0 ? 'noop' : 'incremental';
  }

  function applyNodeTextPatchToStateClient(stateObj, msg) {
    if (!stateObj || !Array.isArray(stateObj.tasks) || !msg || !msg.nodeId) return null;
    const field = msg.field === 'waitingNotes' ? 'waitingNotes' : (msg.field === 'promptText' ? 'promptText' : '');
    if (!field) return null;
    const targetTask = (msg.taskId ? stateObj.tasks.find(t => t && t.id === msg.taskId) : null)
      || stateObj.tasks.find(t => t && Array.isArray(t.nodes) && Boolean(findNodeAndParent(t.nodes, msg.nodeId)));
    if (!targetTask || !Array.isArray(targetTask.nodes)) return null;
    const hit = findNodeAndParent(targetTask.nodes, msg.nodeId);
    if (!hit || !hit.node) return null;
    hit.node[field] = typeof msg.value === 'string' ? msg.value : '';
    if (msg.hasRefsPatch) {
      if (Array.isArray(msg.refs) && msg.refs.length > 0) hit.node.refs = msg.refs;
      else delete hit.node.refs;
    }
    if (typeof msg.updatedAt === 'number' && isFinite(msg.updatedAt)) {
      hit.node.updatedAt = msg.updatedAt;
    }
    return { task: targetTask, node: hit.node, field };
  }

  function removeNodePreservingChildren(task, nodeId) {
    const nodes = task.nodes || [];
    const target = nodes.find(n => n.id === nodeId);
    if (!target) return false;
    const nextParentId = target.parentId || '';
    nodes.forEach(n => {
      if (n.parentId === nodeId) n.parentId = nextParentId;
      if (n.dependsOnId === nodeId) n.dependsOnId = '';
    });
    task.nodes = nodes.filter(n => n.id !== nodeId);
    return true;
  }

  function formatPathForTerminal(filePath) {
    const raw = String(filePath || '').trim();
    if (!raw) return '';
    if (/[\\s"'()$&!*?;<>|]/.test(raw) || raw.indexOf('\`') !== -1) {
      return '"' + raw.replace(/"/g, '\\\\"') + '"';
    }
    return raw;
  }

  function getNodeAttachmentsByScope(node, scope) {
    const list = Array.isArray(node && node.attachments) ? node.attachments : [];
    const targetScope = scope || 'prompt';
    return list.filter(att => att && att.path && ((att.scope || 'prompt') === targetScope));
  }

  const MODULE_STALE_MS_CLIENT = 30 * 24 * 60 * 60 * 1000;

  function getModuleLastUsedMsClient(mod) {
    if (!mod) return 0;
    const raw = mod.lastUsedAt || mod.updatedAt || mod.createdAt || '';
    if (!raw) return 0;
    const t = typeof raw === 'number' ? raw : Date.parse(String(raw));
    return isFinite(t) ? t : 0;
  }

  function getNodeActiveModuleIdsClient(node) {
    if (!node) return [];
    const out = [];
    const seen = new Set();
    const push = (raw) => {
      const id = typeof raw === 'string' ? raw.trim() : '';
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push(id);
    };
    if (Array.isArray(node.activeModuleIds)) {
      for (let i = 0; i < node.activeModuleIds.length; i += 1) push(node.activeModuleIds[i]);
    }
    push(node.activeModuleId);
    return out;
  }

  function setNodeActiveModuleIdsClient(node, ids) {
    if (!node) return [];
    const out = [];
    const seen = new Set();
    for (let i = 0; i < (Array.isArray(ids) ? ids.length : 0); i += 1) {
      const id = typeof ids[i] === 'string' ? ids[i].trim() : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    if (out.length === 0) {
      delete node.activeModuleId;
      delete node.activeModuleIds;
      delete node.excludedModulePaths;
      delete node.excludeModuleContextNote;
      delete node.excludedModuleNoteIds;
      return out;
    }
    node.activeModuleId = out[0];
    if (out.length > 1) node.activeModuleIds = out;
    else delete node.activeModuleIds;
    return out;
  }

  function isModuleNoteExcludedForNodeClient(node, moduleId) {
    if (!node) return false;
    const targetId = typeof moduleId === 'string' ? moduleId.trim() : '';
    if (Array.isArray(node.excludedModuleNoteIds) && targetId && node.excludedModuleNoteIds.includes(targetId)) {
      return true;
    }
    if (node.excludeModuleContextNote === true) {
      const ids = getNodeActiveModuleIdsClient(node);
      if (!targetId || ids.length <= 1 || ids[0] === targetId) return true;
    }
    return false;
  }

  function getModuleContextNoteClient(mod) {
    if (!mod) return '';
    return String(mod.contextNote || '').trim().slice(0, 4000);
  }

  function resolveModuleContextNotesForCopyClient(task, node, scope, bodyText) {
    if ((scope || 'prompt') !== 'prompt') return [];
    if (!task || !node) return [];
    const mods = getLinkedModulesClient(task, node);
    if (mods.length === 0) return [];
    const body = String(bodyText || '');
    const out = [];
    for (let i = 0; i < mods.length; i += 1) {
      const mod = mods[i];
      if (!mod || isModuleNoteExcludedForNodeClient(node, mod.id)) continue;
      const note = getModuleContextNoteClient(mod);
      if (!note) continue;
      if (body && body.includes(note)) continue;
      out.push({ moduleId: mod.id, moduleName: String(mod.name || '活动模块'), note: note });
    }
    return out;
  }

  function resolveModuleContextNoteForCopyClient(task, node, scope, bodyText) {
    const list = resolveModuleContextNotesForCopyClient(task, node, scope, bodyText);
    return list.length > 0 ? list[0] : null;
  }

  function formatModuleContextNotesBlockClient(notes) {
    const list = Array.isArray(notes) ? notes.filter(n => n && n.note) : [];
    if (list.length === 0) return '';
    const namesText = list.map(n => '「' + String(n.moduleName || '活动模块') + '」').join('');
    const header = '[补充背景参考（来自活动模块' + namesText + '；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]';
    if (list.length === 1) {
      return header + '\\n' + String(list[0].note || '');
    }
    const body = list.map(n => '【' + String(n.moduleName || '活动模块') + '】\\n' + String(n.note || '')).join('\\n\\n');
    return header + '\\n' + body;
  }

  function formatModuleContextNoteBlockClient(info) {
    return formatModuleContextNotesBlockClient(info ? [info] : []);
  }

  function isModuleStaleClient(mod, now) {
    if (!mod || mod.status === 'archived') return false;
    const last = getModuleLastUsedMsClient(mod);
    if (!last) return false;
    return (now || Date.now()) - last > MODULE_STALE_MS_CLIENT;
  }

  function scoreModuleRelevanceClient(mod, text) {
    if (!mod) return 0;
    const raw = String(text || '').trim().toLowerCase();
    if (!raw) return 0;
    let score = 0;
    const name = String(mod.name || '').trim().toLowerCase();
    if (name && raw.includes(name)) score += 6;
    const kws = Array.isArray(mod.keywords) ? mod.keywords : [];
    for (let i = 0; i < kws.length; i += 1) {
      const kw = String(kws[i] || '').trim().toLowerCase();
      if (kw && raw.includes(kw)) score += 3;
    }
    if (score === 0 && name) {
      const parts = name.split(/[\\s,，、;；/\\\\|_-]+/).map(x => x.trim()).filter(x => x.length >= 2);
      for (let i = 0; i < parts.length; i += 1) {
        if (raw.includes(parts[i])) { score += 2; break; }
      }
    }
    // 不依赖手动关键词：路径基名 / 说明 / 模块说明同样参与本地联想
    const pathNames = [];
    const modPaths = Array.isArray(mod.paths) ? mod.paths : [];
    for (let i = 0; i < modPaths.length; i += 1) {
      const segs = String(modPaths[i] || '').trim().split(/[\\\\/]+/).filter(Boolean);
      const base = (segs[segs.length - 1] || '').toLowerCase();
      if (!base) continue;
      pathNames.push(base);
      const stem = base.replace(/\\.[a-z0-9]{1,8}$/, '');
      if (stem && stem !== base) pathNames.push(stem);
    }
    for (let i = 0; i < pathNames.length; i += 1) {
      if (pathNames[i].length >= 2 && raw.includes(pathNames[i])) { score += 3; break; }
    }
    const looseTexts = [mod.description, mod.contextNote];
    for (let t = 0; t < looseTexts.length; t += 1) {
      const parts = String(looseTexts[t] || '').toLowerCase().split(/[\\s,，、;；/\\\\|_\\-()（）:：.。!！?？]+|处理|避免|进行|用于|负责|需要|必须|可以|不要|不能|自动|相关|统一|以及|或者|然后|并且|同时|如果|因为|所以|的|了|与|和|及|或|把|将|按|先|再|时|后|前/).filter(x => x.length >= 2);
      let hit = false;
      for (let i = 0; i < parts.length; i += 1) {
        if (raw.includes(parts[i])) { hit = true; break; }
      }
      if (hit) { score += 2; break; }
    }
    return score;
  }

  function sortActiveModulesForTextClient(modules, text, now) {
    const arr = (Array.isArray(modules) ? modules : []).filter(
      m => m && m.id && m.name && m.status !== 'archived' && !isModuleStaleClient(m, now)
    );
    return arr.slice().sort((a, b) => {
      const sa = scoreModuleRelevanceClient(a, text);
      const sb = scoreModuleRelevanceClient(b, text);
      if (sb !== sa) return sb - sa;
      return getModuleLastUsedMsClient(b) - getModuleLastUsedMsClient(a);
    });
  }

  function pickSuggestedModuleClient(modules, text, now) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    let best = null;
    let bestScore = 0;
    const list = Array.isArray(modules) ? modules : [];
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      if (!m || !m.id || !m.name || m.status === 'archived' || isModuleStaleClient(m, now)) continue;
      const sc = scoreModuleRelevanceClient(m, raw);
      if (sc > bestScore) { best = m; bestScore = sc; }
    }
    return best ? { module: best, score: bestScore } : null;
  }

  function getLinkedModulesClient(task, node) {
    if (!task || !node) return [];
    const ids = getNodeActiveModuleIdsClient(node);
    if (ids.length === 0) return [];
    const list = Array.isArray(task.activeModules) ? task.activeModules : [];
    const out = [];
    for (let i = 0; i < ids.length; i += 1) {
      const hit = list.find(m => m && m.id === ids[i]);
      if (hit) out.push(hit);
    }
    return out;
  }

  function getLinkedModuleClient(task, node) {
    const mods = getLinkedModulesClient(task, node);
    return mods.length > 0 ? mods[0] : null;
  }

  function getModuleMissingPathSetClient(health, moduleId) {
    const set = new Set();
    const item = health && health.moduleHealth && moduleId ? health.moduleHealth[moduleId] : null;
    const missing = item && Array.isArray(item.missingPaths) ? item.missingPaths : [];
    for (let i = 0; i < missing.length; i += 1) {
      const k = String(missing[i] || '').trim();
      if (k) set.add(k);
    }
    return set;
  }

  function getNodeExcludedModulePathSetClient(node) {
    const set = new Set();
    const arr = node && Array.isArray(node.excludedModulePaths) ? node.excludedModulePaths : [];
    for (let i = 0; i < arr.length; i += 1) {
      const k = String(arr[i] || '').trim();
      if (k) set.add(k);
    }
    return set;
  }

  function getPromptContextEntriesClient(task, node, scope, opts) {
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    const health = opts && opts.health ? opts.health : null;
    const missingOverride = opts && opts.missingPaths instanceof Set ? opts.missingPaths : null;
    const entries = [];
    const seen = new Set();
    if (targetScope === 'prompt' && task && node) {
      const mods = getLinkedModulesClient(task, node);
      for (let mIdx = 0; mIdx < mods.length; mIdx += 1) {
        const mod = mods[mIdx];
        if (!mod) continue;
        const excluded = getNodeExcludedModulePathSetClient(node);
        const missing = missingOverride || getModuleMissingPathSetClient(health, mod.id);
        const note = getModuleContextNoteClient(mod);
        if (note) {
          entries.push({
            path: '',
            name: '模块说明',
            kind: 'note',
            source: 'module-note',
            moduleId: mod.id,
            moduleName: mod.name || '',
            moduleNote: note,
            excluded: isModuleNoteExcludedForNodeClient(node, mod.id),
            invalid: false
          });
        }
        const paths = Array.isArray(mod.paths) ? mod.paths : [];
        for (let i = 0; i < paths.length; i += 1) {
          const p = String(paths[i] || '').trim();
          if (!p || seen.has(p)) continue;
          seen.add(p);
          entries.push({
            path: p,
            name: getPathBasenameClient(p) || p,
            kind: isImageAttachmentClient(p, '') ? 'image' : 'file',
            source: 'module',
            moduleId: mod.id,
            moduleName: mod.name || '',
            excluded: excluded.has(p),
            invalid: missing.has(p)
          });
        }
      }
    }
    const atts = getNodeAttachmentsByScope(node, targetScope);
    for (let i = 0; i < atts.length; i += 1) {
      const att = atts[i];
      const p = String(att && att.path || '').trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      entries.push({
        path: p,
        name: att.name || getPathBasenameClient(p) || p,
        kind: isImageAttachmentClient(p, att.kind) ? 'image' : 'file',
        source: 'manual',
        moduleId: '',
        moduleName: '',
        excluded: false,
        invalid: false
      });
    }
    return entries;
  }

  function isFileAttachmentEntryClient(entry) {
    return Boolean(entry && entry.source !== 'module-note' && String(entry.path || '').trim());
  }

  function getEffectiveFileAttachmentCountClient(entries) {
    const list = Array.isArray(entries) ? entries : [];
    let count = 0;
    for (let i = 0; i < list.length; i += 1) {
      const e = list[i];
      if (isFileAttachmentEntryClient(e) && !e.excluded && !e.invalid) count += 1;
    }
    return count;
  }

  function getEffectiveModuleNoteEntriesClient(entries) {
    const list = Array.isArray(entries) ? entries : [];
    return list.filter(e => e && e.source === 'module-note' && !e.excluded && !e.invalid);
  }

  function appendAttachmentsForTerminal(bodyText, node, scope, opts) {
    let text = String(bodyText || '');
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    const task = opts && opts.task ? opts.task : null;
    if (task && node) {
      const notes = resolveModuleContextNotesForCopyClient(task, node, targetScope, text);
      if (notes.length > 0) {
        const noteBlock = formatModuleContextNotesBlockClient(notes);
        text = text.trim() ? (text.replace(/\\s+$/, '') + '\\n\\n' + noteBlock) : noteBlock;
      }
    }
    const entries = getPromptContextEntriesClient(task, node, targetScope, opts || {});
    const atts = entries.filter(e => !e.excluded && !e.invalid && e.source !== 'module-note' && e.path);
    if (atts.length === 0) return text;
    const unmentioned = atts.filter(att => {
      const raw = String(att.path || '').trim();
      const formatted = formatPathForTerminal(raw);
      return raw && !text.includes(raw) && (!formatted || !text.includes(formatted));
    });
    if (unmentioned.length === 0) return text;
    const block = '[附件路径（可直接供终端 AI 读取）]\\n' +
      unmentioned.map(att => formatPathForTerminal(att.path)).join('\\n');
    return text.trim() ? (text.replace(/\\s+$/, '') + '\\n\\n' + block) : block;
  }

  function findNodeAcrossTasksClient(tasks, targetNodeId) {
    const id = String(targetNodeId || '').trim();
    if (!id || !Array.isArray(tasks)) return null;
    for (const t of tasks) {
      if (!t || !Array.isArray(t.nodes)) continue;
      const hit = findNodeAndParent(t.nodes, id);
      if (hit && hit.node) {
        return { task: t, node: hit.node, parent: hit.parent || null };
      }
    }
    return null;
  }

  function extractPastedNodeRefIdClient(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed || trimmed.includes('\\n')) return '';
    const wrapped = trimmed.match(/^\\[\\[node:([a-zA-Z0-9_-]+)\\]\\]$/);
    if (wrapped) return wrapped[1];
    if (/^node_[a-zA-Z0-9_]{6,}$/.test(trimmed)) return trimmed;
    return '';
  }

  function getNodeDisplayLabelForRefClient(node) {
    if (!node) return '未命名需求';
    const title = String(node.title || '').trim();
    if (title) return title;
    const first = extractPromptFirstLine(node.promptText);
    if (first) return first;
    const waitFirst = extractPromptFirstLine(node.waitingNotes);
    return waitFirst || '未命名需求';
  }

  function truncateRefLabelClient(rawTitle, maxChars = 8) {
    const clean = String(rawTitle || '').replace(/\\s+/g, ' ').trim();
    if (!clean) return '未命名需求';
    const chars = Array.from(clean);
    if (chars.length <= maxChars) return clean;
    return chars.slice(0, maxChars).join('') + '…';
  }

  function getNodeRefsByScopeClient(node, scope) {
    const list = Array.isArray(node && node.refs) ? node.refs : [];
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    return list.filter(r => r && r.nodeId && ((r.scope || 'prompt') === targetScope));
  }

  function buildUniqueRefTokenClient(ownerNode, targetNode, scope) {
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    const fullLabel = getNodeDisplayLabelForRefClient(targetNode);
    const shortBase = truncateRefLabelClient(fullLabel, 6);
    const refs = getNodeRefsByScopeClient(ownerNode, targetScope);
    const usedByOthers = new Set(
      refs
        .filter(r => r && r.nodeId !== (targetNode && targetNode.id) && r.token)
        .map(r => r.token)
    );
    let candidate = '「🔗' + shortBase + '」';
    let suffix = 2;
    while (usedByOthers.has(candidate)) {
      candidate = '「🔗' + shortBase + '·' + suffix + '」';
      suffix += 1;
    }
    return candidate;
  }

  function pruneDeletedInlineRefsClient(node, scope, text) {
    if (!node || !Array.isArray(node.refs) || node.refs.length === 0) return;
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    const body = String(text || '');
    const next = node.refs.filter(r => {
      if (!r || !r.nodeId) return false;
      if ((r.scope || 'prompt') !== targetScope) return true;
      if (!r.token) return true;
      return body.includes(r.token);
    });
    if (next.length !== node.refs.length) {
      if (next.length > 0) node.refs = next;
      else delete node.refs;
    }
  }

  function addNodeRefClient(stateObj, ownerNode, targetNodeId, scope) {
    const refId = String(targetNodeId || '').trim();
    if (!ownerNode || !refId) return { ok: false, reason: '无效需求 ID' };
    if (refId === ownerNode.id) return { ok: false, isSelf: true, reason: '不能关联当前需求自身' };
    const hit = findNodeAcrossTasksClient(stateObj && stateObj.tasks, refId);
    if (!hit || !hit.node) return { ok: false, notFound: true, reason: '未找到对应需求节点' };
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    if (!Array.isArray(ownerNode.refs)) ownerNode.refs = [];
    const existing = ownerNode.refs.find(r => r && r.nodeId === hit.node.id && (r.scope || 'prompt') === targetScope);
    const fullLabel = getNodeDisplayLabelForRefClient(hit.node);
    const shortLabel = truncateRefLabelClient(fullLabel, 8);
    if (existing) {
      if (!existing.token) {
        existing.token = buildUniqueRefTokenClient(ownerNode, hit.node, targetScope);
      }
      return { ok: true, reused: true, targetTask: hit.task, targetNode: hit.node, fullLabel, shortLabel, token: existing.token };
    }
    const token = buildUniqueRefTokenClient(ownerNode, hit.node, targetScope);
    ownerNode.refs.push({
      nodeId: hit.node.id,
      taskId: hit.task.id,
      scope: targetScope,
      token
    });
    ownerNode.updatedAt = Date.now();
    return { ok: true, reused: false, targetTask: hit.task, targetNode: hit.node, fullLabel, shortLabel, token };
  }

  function resolvePromptWithRefsForAiClient(bodyText, ownerNode, tasks, scope = 'prompt') {
    let out = String(bodyText || '');
    const allTasks = Array.isArray(tasks) ? tasks : [];
    const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
    const refs = getNodeRefsByScopeClient(ownerNode, targetScope);
    if (refs.length === 0 && !out.includes('[[node:') && !/\\bnode_[a-zA-Z0-9_]{6,}\\b/.test(out)) {
      return out;
    }

    const orderedTargets = [];
    const targetIndexByNodeId = new Map();
    const ensureTargetEntry = (targetNodeId) => {
      if (targetIndexByNodeId.has(targetNodeId)) {
        return targetIndexByNodeId.get(targetNodeId);
      }
      const hit = findNodeAcrossTasksClient(allTasks, targetNodeId);
      if (!hit || !hit.node || (ownerNode && hit.node.id === ownerNode.id)) return null;
      const idx = orderedTargets.length + 1;
      const fullLabel = getNodeDisplayLabelForRefClient(hit.node);
      const tTitle = String((hit.task && hit.task.title) || '当前任务').trim();
      const { map: tMap } = indexSessionGroups(hit.task);
      const tEntry = tMap.get(hit.node.id);
      const stepTag = tEntry ? ('#' + tEntry.treeNum) : '';
      const item = {
        idx,
        node: hit.node,
        task: hit.task,
        fullLabel,
        taskTitle: tTitle,
        stepTag
      };
      orderedTargets.push(item);
      targetIndexByNodeId.set(hit.node.id, item);
      return item;
    };

    for (const r of refs) {
      if (!r || !r.nodeId) continue;
      if (r.token && out.includes(r.token)) {
        const entry = ensureTargetEntry(r.nodeId);
        if (entry) {
          const inlineExpansion = '「关联需求：' + entry.fullLabel + '（见下方引用 #' + entry.idx + '）」';
          out = out.split(r.token).join(inlineExpansion);
        }
      } else if (!r.token) {
        ensureTargetEntry(r.nodeId);
      }
    }

    out = out.replace(/\\[\\[node:([a-zA-Z0-9_-]+)\\]\\]|\\b(node_[a-zA-Z0-9_]{6,})\\b/g, (full, wrappedId, bareId) => {
      const id = wrappedId || bareId;
      const entry = ensureTargetEntry(id);
      if (!entry) return full;
      return '「关联需求：' + entry.fullLabel + '（见下方引用 #' + entry.idx + '）」';
    });

    if (orderedTargets.length === 0) return out;

    const refBlocks = orderedTargets.map(item => {
      const pText = String(item.node.promptText || '').trim();
      const wText = String(item.node.waitingNotes || '').trim();
      const head = item.idx + '. [' + (item.stepTag ? (item.stepTag + ' ') : '') + item.fullLabel + ']（所属任务：' + item.taskTitle + '）：';
      const bodyParts = [];
      if (pText) bodyParts.push(pText);
      if (wText) bodyParts.push('（备注说明：' + wText + '）');
      if (bodyParts.length === 0) bodyParts.push('（该关联需求暂未填写正文内容）');
      return head + '\\n' + bodyParts.join('\\n');
    });

    const section = '[关联需求引用内容]\\n' + refBlocks.join('\\n\\n');
    return out.trim() ? (out.replace(/\\s+$/, '') + '\\n\\n' + section) : section;
  }

  function isImageAttachmentClient(filePath, kind) {
    if (kind === 'image') return true;
    return /\\.(png|jpe?g|gif|webp|bmp|svg|heic|ico)$/i.test(String(filePath || '').trim());
  }

  function isMarkdownAttachmentClient(filePath) {
    return /\\.(md|markdown|mdx)$/i.test(String(filePath || '').trim());
  }

  function isTextPreviewableAttachmentClient(filePath, kind) {
    if (isImageAttachmentClient(filePath, kind)) return false;
    const clean = String(filePath || '').trim();
    if (!clean) return false;
    if (/\\.(txt|md|markdown|mdx|log|json|jsonl|yaml|yml|toml|csv|tsv|ini|conf|cfg|xml|sql|sh|bash|zsh|js|mjs|cjs|ts|tsx|jsx|css|scss|less|html|htm|py|rb|go|rs|java|c|h|cpp|hpp|swift|kt|vue|svelte|env)$/i.test(clean)) {
      return true;
    }
    const base = getPathBasenameClient(clean);
    return /^(\\.gitignore|\\.editorconfig|\\.npmrc|\\.env(?:\\.[^.]+)?|makefile|dockerfile|readme|license|changelog)$/i.test(base);
  }

  function isPreviewableAttachmentClient(filePath, kind) {
    return isImageAttachmentClient(filePath, kind) || isTextPreviewableAttachmentClient(filePath, kind);
  }

  function resolveImagePreviewUriClient(filePath, previewMap) {
    const clean = String(filePath || '').trim();
    if (!clean) return '';
    if (previewMap && previewMap[clean]) return previewMap[clean];
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'acp:') {
      return 'acp://app/local-file?path=' + encodeURIComponent(clean);
    }
    return '';
  }

  function openInPlaceImageLightboxClient(items, index, sourceViewId) {
    const list = Array.isArray(items)
      ? items.filter(it => it && ((it.kind === 'text' && it.filePath) || it.src))
      : [];
    if (list.length === 0) return false;
    const safeIdx = Math.max(0, Math.min(Number(index) || 0, list.length - 1));
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          __acpImagePreview: true,
          items: list,
          index: safeIdx,
          sourceViewId: sourceViewId || 'detail'
        }, '*');
        return true;
      }
    } catch {}

    // Standalone fallback overlay when not hosted inside desktop shell iframe (images only)
    const imageOnlyList = list.filter(it => it && it.src && it.kind !== 'text');
    if (imageOnlyList.length === 0) return false;
    const old = document.getElementById('acp-local-lightbox');
    if (old) old.remove();
    let curIdx = Math.max(0, Math.min(safeIdx, imageOnlyList.length - 1));
    const overlay = document.createElement('div');
    overlay.id = 'acp-local-lightbox';
    overlay.tabIndex = -1;
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(12,14,18,0.8);backdrop-filter:blur(4px);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;';
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;top:12px;left:16px;right:16px;display:flex;align-items:center;justify-content:space-between;color:#f3f4f6;font-size:12px;';
    const titleEl = document.createElement('span');
    titleEl.style.cssText = 'font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:70vw;';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕ 关闭';
    closeBtn.style.cssText = 'border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.1);color:#fff;border-radius:5px;padding:3px 10px;cursor:pointer;font-size:12px;';
    bar.appendChild(titleEl);
    bar.appendChild(closeBtn);
    const img = document.createElement('img');
    img.style.cssText = 'max-width:92vw;max-height:86vh;object-fit:contain;border-radius:6px;box-shadow:0 16px 48px rgba(0,0,0,0.5);';
    const renderCur = () => {
      const item = imageOnlyList[curIdx] || imageOnlyList[0];
      img.src = item.src;
      img.alt = item.name || '';
      titleEl.textContent = (imageOnlyList.length > 1 ? ('[' + (curIdx + 1) + '/' + imageOnlyList.length + '] ') : '') + (item.name || item.filePath || '');
    };
    const cleanup = () => {
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); cleanup(); }
      else if (ev.key === 'ArrowLeft' && imageOnlyList.length > 1) { curIdx = (curIdx - 1 + imageOnlyList.length) % imageOnlyList.length; renderCur(); }
      else if (ev.key === 'ArrowRight' && imageOnlyList.length > 1) { curIdx = (curIdx + 1) % imageOnlyList.length; renderCur(); }
    };
    closeBtn.addEventListener('click', cleanup);
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) cleanup(); });
    window.addEventListener('keydown', onKey, true);
    overlay.appendChild(bar);
    overlay.appendChild(img);
    document.body.appendChild(overlay);
    renderCur();
    overlay.focus();
    return true;
  }

  const DEFAULT_MAX_TOP_LEVEL_TODOS = 3;

  function resolveMaxTopLevelTodosClient(st) {
    const raw = st && st.maxTopLevelTodos;
    if (raw === 0) return 0;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return Math.max(1, Math.min(20, Math.round(raw)));
    }
    return DEFAULT_MAX_TOP_LEVEL_TODOS;
  }

  function getActiveTopLevelTodosClient(task) {
    if (!task) return [];
    const { activeGroups } = indexSessionGroups(task);
    const out = [];
    for (const g of activeGroups) {
      if (!g || !g.isTopic || g.isArchived) continue;
      for (const e of (g.allEntries || [])) {
        if (e && e.depth === 0 && e.node && e.node.status !== 'done') {
          out.push(e);
        }
      }
    }
    return out;
  }

  function getTopLevelTodoLimitStatusClient(task, st, incomingDelta = 1) {
    const limit = resolveMaxTopLevelTodosClient(st);
    const activeEntries = getActiveTopLevelTodosClient(task);
    const count = activeEntries.length;
    if (limit <= 0) {
      return { limit: 0, count, remaining: Infinity, isAtLimit: false, wouldExceed: false, activeEntries };
    }
    const delta = Math.max(0, Math.floor(incomingDelta));
    return {
      limit,
      count,
      remaining: Math.max(0, limit - count),
      isAtLimit: count >= limit,
      wouldExceed: delta > 0 && (count + delta) > limit,
      activeEntries
    };
  }

  function wouldOutdentIncreaseTopLevelTodosClient(task, nodeId) {
    if (!task || !nodeId) return false;
    const { groupMap, map } = indexSessionGroups(task);
    const entry = map.get(nodeId);
    if (!entry || !entry.parentIdInGroup) return false;
    const g = groupMap.get(entry.groupKey);
    if (!g || !g.isTopic || g.isArchived) return false;
    if (entry.node.status === 'done') return false;
    const parentEntry = map.get(entry.parentIdInGroup);
    return Boolean(parentEntry && !parentEntry.parentIdInGroup);
  }

  function wouldMoveStepIncreaseTopLevelTodosClient(task, sourceId, targetNodeId, modeOrAfter, targetGroupKey) {
    if (!task || !sourceId) return false;
    let mode = 'before';
    if (modeOrAfter === 'child' || modeOrAfter === 'after' || modeOrAfter === 'before') mode = modeOrAfter;
    else if (modeOrAfter === true) mode = 'after';
    const { groupMap, map } = indexSessionGroups(task);
    const srcEntry = map.get(sourceId);
    if (!srcEntry || !srcEntry.node || srcEntry.node.status === 'done') return false;
    const srcGroup = groupMap.get(srcEntry.groupKey);
    const wasCounted = Boolean(srcGroup && srcGroup.isTopic && !srcGroup.isArchived && !srcEntry.parentIdInGroup);
    const targetEntry = targetNodeId ? map.get(targetNodeId) : null;
    const targetGroup = targetGroupKey
      ? (groupMap.get(targetGroupKey) || null)
      : (targetEntry ? groupMap.get(targetEntry.groupKey) : null);
    const targetIsActiveTopic = Boolean(targetGroup && targetGroup.isTopic && !targetGroup.isArchived);
    let willBeRoot = true;
    if (mode === 'child' && targetEntry && targetGroup) {
      willBeRoot = false;
    } else if (targetEntry && targetGroup) {
      willBeRoot = !targetEntry.parentIdInGroup;
    }
    const willBeCounted = Boolean(targetIsActiveTopic && willBeRoot);
    return (willBeCounted ? 1 : 0) - (wasCounted ? 1 : 0) > 0;
  }

  function extractCmdBareClient(raw) {
    const s = String(raw || '').trim();
    const m = /^\\[\\/?([a-zA-Z][a-zA-Z0-9_-]{0,40})\\]\\(slashCommand;[^)]+\\)$/i.exec(s);
    if (m) return m[1];
    return s.replace(/^\\/+/, '').trim();
  }

  function resolveInheritedParentTaskClient(task) {
    if (!task || !task.parentTaskId) return null;
    const all = (typeof state !== 'undefined' && Array.isArray(state.tasks)) ? state.tasks : [];
    const direct = all.find(t => t && t.id === task.parentTaskId && t.id !== task.id);
    if (!direct) return null;
    if (direct.parentTaskId) {
      const root = all.find(t => t && t.id === direct.parentTaskId && t.id !== task.id && !t.parentTaskId);
      if (root) return root;
    }
    return direct;
  }

  function getBuiltinAdvisorCommandsClient(_toolKind) {
    return [
      { key: 'builtin:plan', id: 'plan', name: '先规划方案', trigger: '/plan', description: '事情比较大或要改多个地方时，先让 AI 列分步计划再动手', isDefaultQuick: true },
      { key: 'builtin:grill-me', id: 'grill-me', name: '反问对齐', trigger: '/grill-me', description: '有些细节拿不准时，让 AI 先逐轮提问对齐再写方案', isDefaultQuick: true },
      { key: 'builtin:boost', id: 'boost', name: '深度排查', trigger: '/boost', description: '遇到复杂难题时，换多角度深挖并严格核验结果' },
      { key: 'builtin:compact', id: 'compact', name: '精简前文对话', trigger: '/compact', description: '对话太长时先总结精简，避免聊着聊着忘掉前面重点' },
      { key: 'builtin:teamwork', id: 'teamwork', name: '多助手协作', trigger: '/teamwork', description: '遇到复杂大任务时，拆成多个助手并行协作处理' },
      { key: 'builtin:goal', id: 'goal', name: '自主推进', trigger: '/goal', description: '目标和结果标准明确时，让 AI 连续推进直到做好' },
      { key: 'builtin:browser', id: 'browser', name: '网页检查', trigger: '/browser', description: '需要打开真实网页查看效果或操作页面时使用' },
      { key: 'builtin:learn', id: 'learn', name: '固化规则', trigger: '/learn', description: '把刚纠偏或总结出的经验永久记住，避免下次重犯' },
      { key: 'builtin:schedule', id: 'schedule', name: '定时任务', trigger: '/schedule', description: '适合安排定时执行或周期自动处理的任务' }
    ];
  }

  function getActionableCatalogGroups(task) {
    const parentTask = resolveInheritedParentTaskClient(task);
    const snap = (task && task.aiConfig && task.aiConfig.snapshot) || (parentTask && parentTask.aiConfig && parentTask.aiConfig.snapshot) || null;
    if (!snap) return [];
    const allowedCats = new Set(['skill', 'workflow', 'command']);
    const agyGroup = {
      tool: 'antigravity',
      toolLabel: 'Antigravity',
      projectItems: [],
      globalItems: []
    };
    const seenKey = new Set();
    const pushItem = (raw, fallbackCat) => {
      if (!raw || !raw.key) return;
      if (String(raw.tool || '').toLowerCase() !== 'antigravity') return;
      const cat = String(raw.category || fallbackCat || '').toLowerCase();
      if (!allowedCats.has(cat)) return;
      const dedupe = 'antigravity::' + String(raw.key);
      if (seenKey.has(dedupe)) return;
      seenKey.add(dedupe);
      const item = { ...raw, tool: 'antigravity', toolLabel: 'Antigravity', category: cat };
      if (item.scope === 'project') agyGroup.projectItems.push(item);
      else agyGroup.globalItems.push(item);
    };
    (Array.isArray(snap.skills) ? snap.skills : []).forEach(s => pushItem(s, 'skill'));
    (Array.isArray(snap.artifacts) ? snap.artifacts : []).forEach(a => pushItem(a, ''));
    return (agyGroup.projectItems.length > 0 || agyGroup.globalItems.length > 0) ? [agyGroup] : [];
  }

  function findStudioSkillNoteClient(itemKey, filePath, studioIndexObj) {
    const idx = studioIndexObj !== undefined ? studioIndexObj : (typeof studioIndexClientCache !== 'undefined' ? studioIndexClientCache : null);
    const notesMap = idx && idx.skillUsageNotes;
    if (!notesMap || typeof notesMap !== 'object') return '';
    if (itemKey && typeof notesMap[itemKey] === 'string' && notesMap[itemKey].trim()) {
      return notesMap[itemKey].trim();
    }
    if (filePath) {
      const normPath = String(filePath).replace(/\\\\/g, '/').trim();
      for (const [k, v] of Object.entries(notesMap)) {
        if (typeof v === 'string' && v.trim() && (k === itemKey || (normPath && k.endsWith(':' + normPath)))) {
          return v.trim();
        }
      }
    }
    return '';
  }

  function resolveFriendlySkillMetaClient(item) {
    const rawName = String((item && (item.name || item.skillName)) || '').replace(/\\s*\\((内置|插件)\\)\\s*$/i, '').trim().toLowerCase();
    const rawTrigger = String((item && (item.trigger || item.slashCommand)) || '').replace(/^\\//, '').trim().toLowerCase();
    const entry = SYSTEM_META_SKILL_ZH_CLIENT[rawName] || SYSTEM_META_SKILL_ZH_CLIENT[rawTrigger] || '';
    if (!entry) return null;
    const sepIdx = entry.indexOf('：');
    if (sepIdx > 0) {
      return {
        title: entry.slice(0, sepIdx).trim(),
        desc: entry.slice(sepIdx + 1).trim()
      };
    }
    return { title: '', desc: entry.trim() };
  }

  function resolveEffectiveUsageNoteClient(task, item, globalNotesArg, studioIndexObj) {
    const itemKey = String((item && item.key) || '').trim();
    const taskNotes = (task && task.aiConfig && task.aiConfig.skillUsageNotes) || {};
    const globalNotes = globalNotesArg !== undefined
      ? (globalNotesArg || {})
      : ((typeof state !== 'undefined' && state && state.globalSkillUsageNotes) || {});
    if (itemKey && typeof taskNotes[itemKey] === 'string' && taskNotes[itemKey].trim()) {
      return {
        text: taskNotes[itemKey].trim(),
        customOnlyText: taskNotes[itemKey].trim(),
        source: 'custom',
        tagLabel: '已设场景',
        isVerified: true
      };
    }
    const fromStudio = findStudioSkillNoteClient(itemKey, item && item.filePath, studioIndexObj);
    if (fromStudio) {
      return {
        text: fromStudio,
        customOnlyText: fromStudio,
        source: 'studio',
        tagLabel: '炼金台场景',
        isVerified: true
      };
    }
    if (itemKey && typeof globalNotes[itemKey] === 'string' && globalNotes[itemKey].trim()) {
      return {
        text: globalNotes[itemKey].trim(),
        customOnlyText: globalNotes[itemKey].trim(),
        source: 'global',
        tagLabel: '通用场景',
        isVerified: true
      };
    }
    if (item && item.usageNote && String(item.usageNote).trim()) {
      const cleanU = String(item.usageNote).trim();
      return {
        text: cleanU,
        customOnlyText: cleanU,
        source: item.usageNoteSource || 'custom',
        tagLabel: '已设场景',
        isVerified: true
      };
    }
    const rawFallback = String((item && (item.description || item.skillDescription || item.summary)) || '').trim();
    const friendlyMeta = resolveFriendlySkillMetaClient(item);
    const hasChinese = /[\\u4e00-\\u9fa5]/.test(rawFallback);
    const fallback = ((!rawFallback || !hasChinese) && friendlyMeta && friendlyMeta.desc)
      ? friendlyMeta.desc
      : rawFallback;
    return {
      text: fallback,
      customOnlyText: '',
      source: itemKey.startsWith('builtin:') ? 'builtin_default' : 'scan_summary',
      tagLabel: itemKey.startsWith('builtin:') ? '内置简述' : '原摘要',
      isVerified: false
    };
  }
`;
