import {
  findStudioSkillNote,
  isSkillSuppliedByStudioIndex,
  loadStudioLibraryIndexSafe,
  StudioLibraryIndex
} from './aiConfigScanner';
import { formatContextTokensShort } from './dialogLogReader';
import {
  AiConfigScanSnapshot,
  AiConfigSkillItem,
  AiToolConfigKind,
  PlanDialog,
  PlannerTask,
  PlanNode,
  getEffectiveDialogWorkspacePaths,
  getEffectiveTaskProjectLinks,
  isSkillEnabledForTask,
  resolveGroupKind
} from './store';

/**
 * Computes the exact top-to-bottom visual node order for a dialog in the left sidebar
 * (parent-child DFS tree order + Session section grouping order).
 */
export function getDialogNodesInSidebarOrder(task: PlannerTask, dialogId: string): PlanNode[] {
  const dlg = (task.dialogs || []).find((d) => d.id === dialogId);
  const rawNodes = (task.nodes || []).filter((n) => n && n.dialogId === dialogId);
  if (rawNodes.length === 0) return [];

  const inGroupIds = new Set(rawNodes.map((n) => n.id));
  const childrenByParent = new Map<string, PlanNode[]>();
  const roots: PlanNode[] = [];
  for (const n of rawNodes) {
    const pid = n.parentId && inGroupIds.has(n.parentId) && n.parentId !== n.id ? n.parentId : '';
    if (pid) {
      const list = childrenByParent.get(pid) || [];
      list.push(n);
      childrenByParent.set(pid, list);
    } else {
      roots.push(n);
    }
  }

  const dfsOrdered: PlanNode[] = [];
  const visit = (nodes: PlanNode[]) => {
    for (const n of nodes) {
      dfsOrdered.push(n);
      const kids = childrenByParent.get(n.id);
      if (kids && kids.length > 0) visit(kids);
    }
  };
  visit(roots);

  const isTopic = dlg ? resolveGroupKind(dlg) === 'topic' : false;
  const sections = !isTopic && dlg && Array.isArray(dlg.sections) ? dlg.sections : [];
  if (sections.length === 0) return dfsOrdered;

  const secIds = new Set(sections.map((s) => s.id));
  const secIdxById = new Map(sections.map((s, idx) => [s.id, idx]));
  const secNodesById = new Map<string, PlanNode[]>();
  for (const s of sections) secNodesById.set(s.id, []);
  for (const n of dfsOrdered) {
    if (n.sectionId && secIds.has(n.sectionId)) {
      secNodesById.get(n.sectionId)!.push(n);
    }
  }

  const finalOrder: PlanNode[] = [];
  const emittedSecIds = new Set<string>();
  for (const n of dfsOrdered) {
    const secId = n.sectionId && secIds.has(n.sectionId) ? n.sectionId : '';
    if (!secId) {
      finalOrder.push(n);
      continue;
    }
    if (!emittedSecIds.has(secId)) {
      const targetIdx = secIdxById.get(secId)!;
      for (let i = 0; i <= targetIdx; i += 1) {
        const cand = sections[i];
        if (!emittedSecIds.has(cand.id)) {
          emittedSecIds.add(cand.id);
          finalOrder.push(...(secNodesById.get(cand.id) || []));
        }
      }
    }
  }
  for (const s of sections) {
    if (!emittedSecIds.has(s.id)) {
      emittedSecIds.add(s.id);
      finalOrder.push(...(secNodesById.get(s.id) || []));
    }
  }
  return finalOrder;
}

export type TargetAdvisorTool = AiToolConfigKind | 'generic';

export interface ClarityDecisionOption {
  label: string;
  insertText: string;
}

export interface InstructionClarityTip {
  /** 针对原文里的具体哪一句话（原文一字不差片段；整段通用补充则为空） */
  targetQuote?: string;
  title: string;
  whyItMatters: string;
  options: ClarityDecisionOption[];
}

export type UsageNoteSource = 'custom' | 'studio' | 'global' | 'builtin_default' | 'scan_summary';

export interface InstructionSkillSuggestion {
  key?: string;
  skillName: string;
  tool: AiToolConfigKind;
  toolLabel: string;
  scope: 'project' | 'global';
  kind?: 'skill' | 'command';
  status: 'active' | 'shelved';
  shelvedReason?: string;
  crossClient?: boolean;
  hasCustomNote?: boolean;
  /** 明文适用场景规定（用户手写 / AI 研读生成） */
  usageNote?: string;
  usageNoteSource?: UsageNoteSource;
  /** 用大白话解释这个 Skill 干啥的（不再照搬生硬英文/YAML 原始符号） */
  skillDescription: string;
  /** 为什么对本次需求产出质量有帮助 */
  reason: string;
  triggerHint: string;
  slashCommand?: string;
  insertText: string;
  filePath?: string;
  score: number;
}

export interface InstructionWorkflowCommandItem {
  id: string;
  slash: string;
  shortLabel: string;
  description: string;
  usageNote?: string;
  usageNoteSource?: UsageNoteSource;
  insertText: string;
  priority: number;
  isCore?: boolean;
}

export interface InstructionConflictWarning {
  severity: 'high' | 'medium';
  title: string;
  detail: string;
  suggestion: string;
  filePath?: string;
}

export interface InstructionExecutionTip {
  modeLabel: string;
  reason: string;
  /** 对应的标准斜杠命令（如 /plan、/grill-me） */
  slashCommand?: string;
  /** 可一键写入正文的触发文本（Antigravity 下为 [/plan](slashCommand;plan) 格式） */
  insertText?: string;
}

export interface AdvicePrepContext {
  boundFolderName?: string;
  lastStepSummary?: string;
  dialogGoal?: string;
  productLine?: string;
  hasDialogContext?: boolean;
  isContinuingSession?: boolean;
}

export interface InstructionAdviceResult {
  nodeId: string;
  analyzedAt: number;
  source: 'local' | 'cli';
  engineLabel?: string;
  targetClient: string;
  targetClientKind: TargetAdvisorTool;
  totalClientSkills: number;
  aiScanAutoRan?: boolean;
  includeDialogContext?: boolean;
  /** 草稿为空或不足 8 字：零 AI 调用 */
  isDraftEmpty?: boolean;
  prepContext?: AdvicePrepContext;
  catalogCommands?: InstructionWorkflowCommandItem[];
  catalogSkills?: InstructionSkillSuggestion[];
  extraCatalogSkills?: InstructionSkillSuggestion[];
  summary: string;
  executionTip?: InstructionExecutionTip;
  /** 用大白话帮用户补清关键决策，点击选项直接写入正文 */
  clarityTips: InstructionClarityTip[];
  recommendedSkills: InstructionSkillSuggestion[];
  /** 仅包含大白话能看懂的正文矛盾或已停用命令提示 */
  warnings: InstructionConflictWarning[];
  /** AI 根据活动模块清单推荐关联的模块 id（草稿已关联或无匹配时缺省） */
  recommendedModuleId?: string;
  /** 推荐关联该模块的大白话理由 */
  recommendedModuleReason?: string;
}

export interface AdvisorHistoryStep {
  title?: string;
  promptText: string;
}

export interface AdvisorLogTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface BuildInstructionAdviceInput {
  task: PlannerTask;
  parentTask?: PlannerTask;
  dialog?: PlanDialog | null;
  node: PlanNode;
  promptDraft?: string;
  targetAiToolOverride?: string;
  includeDialogContext?: boolean;
  attachmentNames?: string[];
  recentDialogSteps?: AdvisorHistoryStep[];
  recentLogTurns?: AdvisorLogTurn[];
  /** 续聊 Session 最近一次主模型调用的上下文 token 总量 */
  dialogContextTokens?: number;
  /** 续聊 Session 本地日志累计的后台真实步数 */
  dialogBackendStepCount?: number;
  /** 续聊 Session 距上次活跃的分钟数（用于判断 Prompt Cache 是否已过期） */
  dialogIdleMinutes?: number;
  /** 上下文负载水位（<45K 清爽 / 45K~95K 偏重 / >=95K 过重） */
  dialogContextLoadLevel?: 'light' | 'warm' | 'heavy';
  /** 最近一次主模型调用的真实缓存命中率（0~1） */
  dialogCacheHitRatio?: number;
  /** 按工具差异化冷却线计算：缓存是否已冷却（无 lastActiveAtMs 也视为已冷却） */
  dialogCacheCold?: boolean;
  globalSkillUsageNotes?: Record<string, string>;
  aiScanAutoRan?: boolean;
  now?: number;
}

const SYSTEM_META_SKILL_NAMES = new Set([
  'swarm_monitor',
  'swarm_pane',
  'run-workflow',
  'antigravity-guide',
  'agy-customizations',
  'ui-plugin-navigation',
  'conversations',
  'plugin',
  'migrate-agent-settings',
  'migrate-workflows',
  'mcp-app-development',
  'troubleshooting'
]);

export const SYSTEM_META_SKILL_ZH: Record<string, string> = {
  'ui-design-rules': '极简界面设计规范：写界面前先对齐简洁布局与交互步骤，防止页面越改越乱',
  'code-hygiene': '代码与联动体检：定期清理冗余代码、核对前后端改动是否对齐',
  'generative_ui': '交互可视化画板：把流程、对比或数据做成直观可视卡片，方便一眼看懂',
  'a11y-debugging': '界面易用性体检：检查字体对比度、键盘操作与点击热区是否好点',
  'chrome-devtools': '浏览器实测排查：直接在真实网页里看界面效果、点按钮和抓报错',
  'cookie-debugging': '登录态与会话排查：专门定位老要重新登录、无权限报错的原因',
  'debug-optimize-lcp': '网页打开速度优化：排查页面首屏加载慢、卡顿的原因',
  'memory-leak-debugging': '卡顿与内存泄漏排查：定位用久了变慢或报错崩掉的原因',
  'context7-mcp': '第三方库最新用法查询：自动查主流框架的最新官方写法，减少 AI 编错代码',
  'automation': '定时自动运行配置：帮你把需要每天/每周定期跑的事情设成自动任务',
  'tabbit': '浏览器接力控制：自动读取并操作当前打开的网页内容',
  'ai-steward': '跨项目经验搬运：查看其他项目的好规则或技能并整理搬运过来',
  'topic-distill': '历史对话经验提炼：从过往聊天里总结常见踩坑并写入规范'
};

export function normalizeTargetAdvisorTool(rawTool?: string | null): {
  kind: TargetAdvisorTool;
  label: string;
} {
  const s = String(rawTool || '').trim().toLowerCase();
  if (!s || s === 'auto') {
    return { kind: 'generic', label: '自动 / 通用' };
  }
  if (s.includes('claude')) {
    return { kind: 'claude', label: 'Claude Code' };
  }
  if (s.includes('antigravity') || s === 'agy' || s.includes('agy') || s.includes('gemini')) {
    return { kind: 'antigravity', label: 'Antigravity (agy)' };
  }
  if (s.includes('codex') || s.includes('openai')) {
    return { kind: 'codex', label: 'Codex' };
  }
  if (s.includes('cursor')) {
    return { kind: 'cursor', label: 'Cursor' };
  }
  return { kind: 'generic', label: rawTool!.trim() };
}

export function resolveAdvisorTargetClient(
  _task: PlannerTask,
  _dialog?: PlanDialog | null,
  _node?: PlanNode | null,
  _explicitOverride?: string,
  _parentTask?: PlannerTask | null
): { kind: TargetAdvisorTool; label: string } {
  return { kind: 'antigravity', label: 'Antigravity' };
}

function isInternalMetaSkill(sk: AiConfigSkillItem, promptText: string): boolean {
  const cleanName = sk.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim().toLowerCase();
  if (!SYSTEM_META_SKILL_NAMES.has(cleanName) && !/\(内置\)/.test(sk.name)) {
    return false;
  }
  // Useful builtin product/UI/browser skills are allowed; internal agent/plugin/swarm plumbing skills are filtered unless asked
  if (SYSTEM_META_SKILL_ZH[cleanName]) {
    return false;
  }
  if (SYSTEM_META_SKILL_NAMES.has(cleanName)) {
    return !/(antigravity|agy|plugin|插件|swarm|workflow|并发|工作流|对话管理)/i.test(promptText);
  }
  return false;
}

function formatPlainSkillDesc(sk: AiConfigSkillItem, customUsageNote?: string): string {
  const manual = (customUsageNote || '').trim();
  if (manual) {
    return manual;
  }
  const cleanName = sk.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim().toLowerCase();
  if (SYSTEM_META_SKILL_ZH[cleanName]) {
    return SYSTEM_META_SKILL_ZH[cleanName];
  }
  const cleanedRaw = (sk.description || '')
    .replace(/^(\||>)[+-]?\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleanedRaw;
}

function isTechnicalOrNicheSkill(sk: AiConfigSkillItem, customUsageNote?: string): boolean {
  if ((customUsageNote || '').trim()) {
    return false;
  }
  const hay = `${sk.name} ${sk.description}`.toLowerCase();
  if (/(github|permissioned|context7|memory-leak|cookie-debug|lcp|chrome-devtools|automation)/i.test(hay)) {
    return true;
  }
  const plainDesc = formatPlainSkillDesc(sk, customUsageNote);
  // 缺少中文释义且纯英文长句的工具说明归为技术/冷门折叠区
  if (!/[\u4e00-\u9fa5]/.test(plainDesc) && /[a-z]{4,}/i.test(plainDesc)) {
    return true;
  }
  return false;
}

interface BuiltinClientCommandDef {
  id: string;
  slash: string;
  shortLabel: string;
  modeLabel: string;
  defaultReason: string;
  priority: number;
  isCore?: boolean;
  /** 是否属于 Antigravity 桌面/CLI 协议内置斜杠指令（[/id](slashCommand;id)） */
  antigravitySupported: boolean;
  /** 是否属于 Claude Code 等通用文本斜杠命令 */
  genericSlashSupported: boolean;
}

const BUILTIN_WORKFLOW_COMMANDS: BuiltinClientCommandDef[] = [
  {
    id: 'plan',
    slash: '/plan',
    shortLabel: '先规划方案',
    modeLabel: '建议先出分步计划再动手（/plan）',
    defaultReason: '事情比较大或要改多个地方时，先让 AI 列分步计划再动手',
    priority: 100,
    isCore: true,
    antigravitySupported: true,
    genericSlashSupported: true
  },
  {
    id: 'grill-me',
    slash: '/grill-me',
    shortLabel: '反问对齐',
    modeLabel: '建议先逐轮提问对齐再写方案（/grill-me）',
    defaultReason: '有些细节拿不准时，让 AI 先逐轮提问对齐再写方案',
    priority: 90,
    isCore: true,
    antigravitySupported: true,
    genericSlashSupported: false
  },
  {
    id: 'boost',
    slash: '/boost',
    shortLabel: '深度排查',
    modeLabel: '建议开启多角度深度排查（/boost）',
    defaultReason: '遇到复杂难题时，换多角度深挖并严格核验结果',
    priority: 85,
    antigravitySupported: true,
    genericSlashSupported: false
  },
  {
    id: 'compact',
    slash: '/compact',
    shortLabel: '精简前文对话',
    modeLabel: '建议先总结精简前文对话（/compact）',
    defaultReason: '对话太长时先总结精简，避免聊着聊着忘掉前面重点',
    priority: 80,
    antigravitySupported: true,
    genericSlashSupported: true
  },
  {
    id: 'teamwork',
    slash: '/teamwork',
    shortLabel: '多助手协作',
    modeLabel: '建议用多助手协同分工（/teamwork）',
    defaultReason: '遇到复杂大任务时，拆成多个助手并行协作处理',
    priority: 70,
    antigravitySupported: true,
    genericSlashSupported: false
  },
  {
    id: 'goal',
    slash: '/goal',
    shortLabel: '自主推进',
    modeLabel: '建议连续推进直到达标（/goal）',
    defaultReason: '目标和结果标准明确时，让 AI 连续推进直到做好',
    priority: 65,
    antigravitySupported: true,
    genericSlashSupported: false
  },
  {
    id: 'browser',
    slash: '/browser',
    shortLabel: '网页检查',
    modeLabel: '建议配合网页操作检查（/browser）',
    defaultReason: '需要打开真实网页查看效果或操作页面时使用',
    priority: 60,
    antigravitySupported: true,
    genericSlashSupported: false
  },
  {
    id: 'learn',
    slash: '/learn',
    shortLabel: '固化规则',
    modeLabel: '建议顺手固化成规则（/learn）',
    defaultReason: '把刚纠偏或总结出的经验永久记住，避免下次重犯',
    priority: 55,
    antigravitySupported: true,
    genericSlashSupported: false
  },
  {
    id: 'schedule',
    slash: '/schedule',
    shortLabel: '定时任务',
    modeLabel: '建议设为定时/延后任务（/schedule）',
    defaultReason: '适合安排定时执行或周期自动处理的任务',
    priority: 50,
    antigravitySupported: true,
    genericSlashSupported: false
  }
];

function buildCatalogWorkflowCommands(
  targetKind: TargetAdvisorTool,
  shelvedSet?: Set<string>,
  mergedNotes?: Record<string, string>,
  mergedSources?: Record<string, UsageNoteSource>
): InstructionWorkflowCommandItem[] {
  const showAllGeneric = targetKind === 'antigravity';
  return BUILTIN_WORKFLOW_COMMANDS
    .filter((cmd) => (showAllGeneric ? cmd.antigravitySupported : cmd.genericSlashSupported))
    .filter((cmd) => !shelvedSet || !shelvedSet.has(`builtin:${cmd.id}`))
    .sort((a, b) => b.priority - a.priority)
    .map((cmd) => {
      const bKey = `builtin:${cmd.id}`;
      const customNote = (mergedNotes?.[bKey] || '').trim();
      const noteSource: UsageNoteSource = customNote ? (mergedSources?.[bKey] || 'custom') : 'builtin_default';
      return {
        id: cmd.id,
        slash: cmd.slash,
        shortLabel: cmd.shortLabel,
        description: customNote || cmd.defaultReason,
        ...(customNote ? { usageNote: customNote } : {}),
        usageNoteSource: noteSource,
        insertText: `${formatSlashCommandForClient(cmd.id, targetKind)} `,
        priority: cmd.priority,
        isCore: cmd.isCore === true
      };
    });
}

export function getBuiltinCommandStudySource(itemKey: string): { name: string; trigger: string; body: string } | undefined {
  const id = String(itemKey || '').replace(/^builtin:/i, '').trim().toLowerCase();
  const hit = BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === id);
  if (!hit) return undefined;
  return {
    name: hit.shortLabel,
    trigger: hit.slash,
    body: `${hit.modeLabel}\n定位说明：${hit.defaultReason}\n支持触发：${hit.antigravitySupported ? 'Antigravity 胶囊模式' : ''}${hit.genericSlashSupported ? ' / 通用斜杠命令' : ''}`
  };
}

function extractBareCommandName(rawCmd: string): string {
  const cleaned = String(rawCmd || '').trim();
  if (!cleaned) return '';
  const chipMatch = /^\[\/?([a-zA-Z][a-zA-Z0-9_-]{0,40})\]\(slashCommand;([a-zA-Z0-9_-]+)\)$/i.exec(cleaned);
  if (chipMatch) {
    return chipMatch[1].trim();
  }
  return cleaned.replace(/^\/+/, '').replace(/\s*\((内置|插件)\)\s*$/i, '').trim();
}

export function formatSlashCommandForClient(
  rawCmd: string,
  targetKind: TargetAdvisorTool,
  isSkill = false
): string {
  const bare = extractBareCommandName(rawCmd);
  if (!bare) return '';
  if (targetKind === 'antigravity') {
    return isSkill
      ? `[${bare}](slashCommand;${bare})`
      : `[/${bare}](slashCommand;${bare})`;
  }
  return `/${bare}`;
}

function promptContainsCommandToken(rawPrompt: string, cmdName: string): { hasChip: boolean; hasPlain: boolean } {
  const bare = extractBareCommandName(cmdName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!bare) return { hasChip: false, hasPlain: false };
  const chipRe = new RegExp(`\\[\\/?${bare}\\]\\(slashCommand;${bare}\\)`, 'i');
  const plainRe = new RegExp(`(?:^|[\\s(])\\/${bare}(?:\\b|$)`, 'im');
  const hasChip = chipRe.test(rawPrompt);
  // Exclude occurrences inside the markdown chip [/bare](slashCommand;bare) or [bare](slashCommand;bare)
  const withoutChips = rawPrompt.replace(/\[\/?[a-zA-Z][a-zA-Z0-9_-]{0,40}\]\(slashCommand;[^)]+\)/g, ' ');
  const hasPlain = plainRe.test(withoutChips);
  return { hasChip, hasPlain };
}

function extractPromptSlashCommands(rawPrompt: string): string[] {
  const found = new Set<string>();
  const chipRe = /\[\/?([a-zA-Z][a-zA-Z0-9_-]{1,32})\]\(slashCommand;[^)]+\)/g;
  let m: RegExpExecArray | null;
  while ((m = chipRe.exec(rawPrompt)) !== null) {
    if (m[1]) found.add(`/${m[1]}`);
  }
  const withoutChips = rawPrompt.replace(chipRe, ' ');
  const plainRe = /(?:^|[\s(])(\/[a-zA-Z][a-zA-Z0-9_-]{1,32})\b/g;
  while ((m = plainRe.exec(withoutChips)) !== null) {
    if (m[1]) found.add(m[1]);
  }
  return Array.from(found);
}

function getSkillSlashCommand(sk: AiConfigSkillItem): string {
  if (sk.slashCommand && sk.slashCommand.trim()) {
    const bare = extractBareCommandName(sk.slashCommand);
    return bare ? `/${bare}` : '';
  }
  const cleanName = sk.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim();
  return cleanName ? `/${cleanName}` : '';
}

function buildSkillInsertSnippet(sk: AiConfigSkillItem, targetKind: TargetAdvisorTool = 'generic'): string {
  const cmd = getSkillSlashCommand(sk);
  if (!cmd) return '';
  const isSkill = sk.kind !== 'command';
  return `${formatSlashCommandForClient(cmd, targetKind, isSkill)} `;
}

function resolveBuiltinCommandFromHint(hintText: string): BuiltinClientCommandDef | undefined {
  const raw = String(hintText || '').trim();
  if (!raw) return undefined;
  const bare = extractBareCommandName(raw).toLowerCase();
  const byId = BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === bare);
  if (byId) return byId;
  const low = raw.toLowerCase();
  if (/(?:^|[\s/])plan\b|plan\s*模式|先规划|先出方案/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'plan');
  if (/grill-me|反问|设计对齐/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'grill-me');
  if (/\bboost\b|深度推理/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'boost');
  if (/teamwork|多\s*agent/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'teamwork');
  if (/\bgoal\b|长程自主/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'goal');
  if (/\bbrowser\b|浏览器实测/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'browser');
  if (/\blearn\b|沉淀.*规则/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'learn');
  if (/\bcompact\b|压缩上下文/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'compact');
  if (/\bschedule\b|定时任务/i.test(low)) return BUILTIN_WORKFLOW_COMMANDS.find((c) => c.id === 'schedule');
  return undefined;
}

function buildExecutionTipFromCommand(
  cmdDef: BuiltinClientCommandDef,
  targetKind: TargetAdvisorTool,
  customLabel?: string,
  customReason?: string
): InstructionExecutionTip | undefined {
  if (targetKind === 'antigravity') {
    if (!cmdDef.antigravitySupported) return undefined;
    return {
      modeLabel: customLabel || cmdDef.modeLabel,
      reason: customReason || cmdDef.defaultReason,
      slashCommand: cmdDef.slash,
      insertText: `${formatSlashCommandForClient(cmdDef.id, 'antigravity')} `
    };
  }
  if (!cmdDef.genericSlashSupported) {
    if (!customLabel) return undefined;
    return { modeLabel: customLabel, reason: customReason || '' };
  }
  return {
    modeLabel: customLabel || cmdDef.modeLabel,
    reason: customReason || cmdDef.defaultReason,
    slashCommand: cmdDef.slash,
    insertText: `${cmdDef.slash} `
  };
}

function getBoundFolderName(task: PlannerTask, parentTask?: PlannerTask, dialog?: PlanDialog | null): string | undefined {
  const dirs = getEffectiveDialogWorkspacePaths(task, dialog, parentTask);
  if (dirs.length === 0) return undefined;
  const names = dirs
    .map((p) => {
      const cleaned = p.replace(/[\\/]+$/, '');
      const parts = cleaned.split(/[\\/]/).filter(Boolean);
      return parts[parts.length - 1] || cleaned;
    })
    .filter(Boolean);
  if (names.length === 0) return undefined;
  return names.length === 1 ? names[0] : names.join(' · ');
}

function sanitizeGuardrailText(raw: string): string {
  return String(raw || '')
    .replace(/`[^`]*\.(?:ts|tsx|js|jsx|json|md|css|html)[^`]*`/gi, '')
    .replace(/(?:src|test)\/[^\s，。；]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractActiveFolderGuardrails(task: PlannerTask, parentTask?: PlannerTask): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const pushLine = (line: string) => {
    const cleaned = sanitizeGuardrailText(line).slice(0, 110);
    if (!cleaned || cleaned.length < 4 || seen.has(cleaned)) return;
    seen.add(cleaned);
    out.push(cleaned);
  };

  const studioIndex = loadStudioLibraryIndexSafe();
  for (const line of studioIndex?.topicRuleHighlights?.[task.id] || []) {
    pushLine(String(line || '').replace(/^[-*•\d.)\s]+/, '').trim());
    if (out.length >= 8) return out.slice(0, 8);
  }
  if (parentTask) {
    for (const line of studioIndex?.topicRuleHighlights?.[parentTask.id] || []) {
      pushLine(String(line || '').replace(/^[-*•\d.)\s]+/, '').trim());
      if (out.length >= 8) return out.slice(0, 8);
    }
  }

  for (const srcTask of parentTask ? [task, parentTask] : [task]) {
    const manualNotes = String(srcTask.aiConfig?.manualNotes || '').trim();
    if (manualNotes) {
      for (const ln of manualNotes.split(/\r?\n/)) {
        const t = ln.replace(/^[-*•\d.)\s]+/, '').trim();
        if (t) pushLine(t);
      }
    }

    const manualShelvedSet = new Set(Array.isArray(srcTask.aiConfig?.shelvedKeys) ? srcTask.aiConfig!.shelvedKeys : []);
    const artifacts = srcTask.aiConfig?.snapshot?.artifacts || [];
    const ignoredRulePaths = new Set(
      artifacts
        .filter((a) => a.category === 'rule' && a.filePath && (a.status === 'shelved' || manualShelvedSet.has(a.key)))
        .map((a) => a.filePath!)
    );

    for (const h of srcTask.aiConfig?.snapshot?.projectHighlights || []) {
      if (h.filePath && ignoredRulePaths.has(h.filePath)) continue;
      const rawDetail = `${h.title ? `${h.title}：` : ''}${h.detail || ''}`;
      for (const part of rawDetail.split(/\r?\n/)) {
        const t = part.replace(/^[-*•\s]+/, '').trim();
        if (t) pushLine(t);
      }
      if (out.length >= 8) break;
    }
    if (out.length >= 8) break;
  }

  return out.slice(0, 8);
}

function resolveMergedSkillUsageNotesWithSources(
  skills: AiConfigSkillItem[],
  task: PlannerTask,
  studioIndex: StudioLibraryIndex | null,
  parentTask?: PlannerTask,
  globalSkillUsageNotes?: Record<string, string>
): { notes: Record<string, string>; sources: Record<string, UsageNoteSource> } {
  const notes: Record<string, string> = {};
  const sources: Record<string, UsageNoteSource> = {};

  const applyMap = (srcMap: Record<string, string> | undefined, srcType: UsageNoteSource) => {
    if (!srcMap) return;
    for (const [k, v] of Object.entries(srcMap)) {
      const cleanK = String(k || '').trim();
      const cleanV = String(v || '').trim();
      if (cleanK && cleanV) {
        notes[cleanK] = cleanV;
        sources[cleanK] = srcType;
      }
    }
  };

  applyMap(globalSkillUsageNotes, 'global');
  applyMap(parentTask?.aiConfig?.skillUsageNotes, 'custom');
  for (const sk of skills) {
    const fromStudio = findStudioSkillNote(studioIndex, sk);
    if (fromStudio) {
      notes[sk.key] = fromStudio;
      sources[sk.key] = 'studio';
    }
  }
  applyMap(task.aiConfig?.skillUsageNotes, 'custom');
  return { notes, sources };
}

function resolveMergedSkillUsageNotes(
  skills: AiConfigSkillItem[],
  task: PlannerTask,
  studioIndex: StudioLibraryIndex | null,
  parentTask?: PlannerTask,
  globalSkillUsageNotes?: Record<string, string>
): Record<string, string> {
  return resolveMergedSkillUsageNotesWithSources(skills, task, studioIndex, parentTask, globalSkillUsageNotes).notes;
}

function resolveLiveSkillStatus(
  sk: Pick<AiConfigSkillItem, 'key' | 'status' | 'shelvedReason'>,
  manualShelvedSet: Set<string>
): 'active' | 'shelved' {
  if (manualShelvedSet.has(sk.key)) return 'shelved';
  if (sk.status === 'shelved' && sk.shelvedReason === '仅本主题已忽略（原工具照常生效）') {
    return 'active';
  }
  return sk.status;
}

function isSkillEnabledWithStudioIndex(
  sk: AiConfigSkillItem,
  task: PlannerTask,
  studioIndex: StudioLibraryIndex | null,
  parentTask?: PlannerTask
): boolean {
  const manualShelvedSet = new Set(Array.isArray(task.aiConfig?.shelvedKeys) ? task.aiConfig!.shelvedKeys : []);
  const liveStatus = resolveLiveSkillStatus(sk, manualShelvedSet);
  if (liveStatus !== 'active') return false;
  const effectiveSkill = liveStatus === sk.status ? sk : { ...sk, status: liveStatus };

  const override = isSkillSuppliedByStudioIndex(studioIndex, task.id, effectiveSkill);
  if (override !== undefined) return override;
  if (parentTask) {
    const parentOverride = isSkillSuppliedByStudioIndex(studioIndex, parentTask.id, effectiveSkill);
    if (parentOverride !== undefined) return parentOverride;
  }
  const quickSet = new Set(Array.isArray(task.aiConfig?.quickKeys) ? task.aiConfig!.quickKeys : []);
  if (quickSet.has(effectiveSkill.key)) return true;

  const effectiveCfg =
    task.aiConfig?.enabledGlobalSkillKeys !== undefined || !parentTask?.aiConfig?.enabledGlobalSkillKeys
      ? task.aiConfig
      : { ...(task.aiConfig || {}), enabledGlobalSkillKeys: parentTask.aiConfig.enabledGlobalSkillKeys };
  return isSkillEnabledForTask(effectiveSkill, effectiveCfg);
}

function matchesTypedSlashCommand(sk: AiConfigSkillItem, typedCmd: string): boolean {
  const cmdLower = String(typedCmd || '').trim().toLowerCase();
  if (!cmdLower) return false;
  if (sk.slashCommand && sk.slashCommand.toLowerCase() === cmdLower) return true;
  const cleanName = sk.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim().toLowerCase();
  return Boolean(cleanName && `/${cleanName}` === cmdLower);
}

export function buildLocalInstructionAdvice(input: BuildInstructionAdviceInput): InstructionAdviceResult {
  const now = input.now ?? Date.now();
  const { task, parentTask, dialog, node } = input;
  const rawPrompt = String(input.promptDraft !== undefined ? input.promptDraft : (node.promptText || '')).trim();
  const includeDialogContext = input.includeDialogContext !== false;
  const isContinuingSession = Boolean(
    dialog &&
    resolveGroupKind(dialog) !== 'topic' &&
    ((input.recentLogTurns?.length || 0) > 0 || (input.recentDialogSteps?.length || 0) > 0)
  );
  const studioIndex = loadStudioLibraryIndexSafe();

  const targetClient = resolveAdvisorTargetClient(task, dialog, node, input.targetAiToolOverride, parentTask);
  const snap: AiConfigScanSnapshot | undefined = task.aiConfig?.snapshot || parentTask?.aiConfig?.snapshot;
  const allSkills = snap?.skills || [];
  const { notes: skillUsageNotes, sources: skillUsageSources } = resolveMergedSkillUsageNotesWithSources(
    allSkills,
    task,
    studioIndex,
    parentTask,
    input.globalSkillUsageNotes
  );
  const usableSkills = allSkills.filter(
    (sk) => isSkillEnabledWithStudioIndex(sk, task, studioIndex, parentTask) && !isInternalMetaSkill(sk, rawPrompt)
  );

  const manualShelvedSet = new Set(Array.isArray(task.aiConfig?.shelvedKeys) ? task.aiConfig!.shelvedKeys : []);
  const clientSkillsCount = targetClient.kind === 'generic'
    ? usableSkills.filter((s) => resolveLiveSkillStatus(s, manualShelvedSet) === 'active').length
    : usableSkills.filter((s) => resolveLiveSkillStatus(s, manualShelvedSet) === 'active' && s.tool === targetClient.kind).length;

  const promptSlashCmds = extractPromptSlashCommands(rawPrompt);

  const warnings: InstructionConflictWarning[] = [];

  if (targetClient.kind === 'antigravity' && rawPrompt) {
    for (const def of BUILTIN_WORKFLOW_COMMANDS) {
      if (!def.antigravitySupported) continue;
      const status = promptContainsCommandToken(rawPrompt, def.id);
      if (status.hasPlain && !status.hasChip) {
        warnings.push({
          severity: 'medium',
          title: `Antigravity 里直接写纯文本 ${def.slash} 不会自动触发对应模式`,
          detail: `Antigravity 富文本输入框依靠内联命令标记 [${def.slash}](slashCommand;${def.id}) 激活内置指令；仅贴纯文本 ${def.slash} 通常只被当成普通文字。`,
          suggestion: `可改用「[${def.slash}](slashCommand;${def.id}) 」格式，或在 Antigravity 输入框手动键入 / 后从菜单点选。`
        });
        break;
      }
    }
  }

  const targetClientScanned = Boolean(
    targetClient.kind === 'generic' ||
    snap?.tools?.some((t) => t.tool === targetClient.kind && t.configured)
  );
  for (const typedCmd of promptSlashCmds) {
    const matchingSkills = allSkills.filter((s) => matchesTypedSlashCommand(s, typedCmd));
    if (matchingSkills.length === 0) continue;
    const targetClientMatches = targetClient.kind === 'generic'
      ? matchingSkills
      : matchingSkills.filter((s) => s.tool === targetClient.kind);
    const scopedPool = targetClientMatches.length > 0 ? targetClientMatches : matchingSkills;
    const shelvedOne = scopedPool.find((s) => resolveLiveSkillStatus(s, manualShelvedSet) === 'shelved');
    const activeMatchingTool = matchingSkills.find(
      (s) => resolveLiveSkillStatus(s, manualShelvedSet) === 'active' && (targetClient.kind === 'generic' || s.tool === targetClient.kind)
    );
    if (shelvedOne && !activeMatchingTool && (targetClientMatches.length > 0 || targetClient.kind === 'generic')) {
      const isManualThemeIgnored = manualShelvedSet.has(shelvedOne.key);
      if (isManualThemeIgnored) {
        warnings.push({
          severity: 'medium',
          title: `正文中写的 ${typedCmd} 当前在本主题被标为「已忽略 / 移出」`,
          detail: `原 AI 工具里可能仍能识别 ${typedCmd}，但你之前在本主题将其移出了列表，写作助手已按忽略处理。`,
          suggestion: '如果本主题需要用到它，点顶部「⚙️ AI 配置」恢复纳入本主题即可。',
          filePath: shelvedOne.filePath
        });
      } else {
        warnings.push({
          severity: 'high',
          title: `正文中写的 ${typedCmd} 在原 AI 工具配置中当前未启用`,
          detail: `本地配置文件显示 ${typedCmd} 当前为空或被禁用（${shelvedOne.shelvedReason || '未启用'}），发出去 AI 可能不识别。`,
          suggestion: '如需使用请打开原配置文件检查启用状态；不用就从正文删掉改写大白话。',
          filePath: shelvedOne.filePath
        });
      }
    } else if (
      targetClient.kind !== 'generic' &&
      snap?.includeGlobal !== false &&
      targetClientScanned &&
      targetClientMatches.length === 0
    ) {
      const owner = matchingSkills[0];
      warnings.push({
        severity: 'medium',
        title: `${typedCmd} 只能在 ${owner.toolLabel} 里使用`,
        detail: `当前对话使用的是 ${targetClient.label}，对方不认识这个专属命令。`,
        suggestion: '改成大白话描述你的要求，或者上方切换成对应客户端。',
        filePath: owner.filePath
      });
    }
  }

  if (/(不要改样式|不改样式|不要改布局|只改文案|不动界面)/i.test(rawPrompt) && /(\/ui-design-rules|ui-design-rules|ui-helper)/i.test(rawPrompt)) {
    warnings.push({
      severity: 'medium',
      title: '前后说法有点打架（只改微调 vs 套用整套界面规范）',
      detail: '前面写了不改样式/只微调，同时又带上了整套 UI 设计命令，AI 容易搞不清以哪句为准。',
      suggestion: '明确写清楚“只局部微调，不要大改布局”，或者把冲突的那句删掉。'
    });
  }

  const folderName = getBoundFolderName(task, parentTask, dialog);
  const activeGuardrails = extractActiveFolderGuardrails(task, parentTask);
  if (rawPrompt && activeGuardrails.length > 0) {
    const noPackRule = activeGuardrails.find((g) => /(不要|不跑|禁止|未得到.*不).*打包|build:mac/i.test(g));
    if (noPackRule && /(顺手|顺便|直接|帮我).*打包/i.test(rawPrompt) && !/(不要|别|不用).*打包/i.test(rawPrompt)) {
      warnings.push({
        severity: 'medium',
        title: `小心撞上「${folderName || '当前文件夹'}」里 AI 的红线`,
        detail: `这个文件夹的 AI 有一条约定：「${noPackRule}」，你正文里写到了让它直接打包，可能触发禁止项或耗时操作。`,
        suggestion: '如果这次只是想试用验证，可以删掉“打包”，或者明确说明确认后再打包。'
      });
    }
  }

  // 1) 构建 100% 确定性的背景备料上下文（零猜测）
  const isDraftEmpty = rawPrompt.length < 8;
  const lastStep = (input.recentDialogSteps || []).slice(-1)[0];
  const lastLogTurn = (input.recentLogTurns || []).slice(-1)[0];
  const rawLastStepText = lastStep
    ? `${lastStep.title ? `[${lastStep.title}] ` : ''}${lastStep.promptText}`
    : (lastLogTurn ? `${lastLogTurn.role === 'user' ? '刚才你说：' : 'AI刚回复：'}${lastLogTurn.text}` : '');
  const lastStepSummary = rawLastStepText.replace(/\s+/g, ' ').trim().slice(0, 56) || undefined;
  const rawDlgTitle = String(dialog?.title || '').trim();
  const dialogGoal = String(dialog?.realNeed || '').trim()
    || (rawDlgTitle && !/^(?:inbox|默认待办|待办池|收件箱|待整理)$/i.test(rawDlgTitle) ? rawDlgTitle : '')
    || undefined;
  const productLine = String(task.goalSummary || task.description || '').replace(/\s+/g, ' ').trim().slice(0, 60) || undefined;
  const prepContext: AdvicePrepContext | undefined = (folderName || lastStepSummary || dialogGoal || productLine || isContinuingSession)
    ? {
        ...(folderName ? { boundFolderName: folderName } : {}),
        ...(lastStepSummary ? { lastStepSummary } : {}),
        ...(dialogGoal ? { dialogGoal } : {}),
        ...(productLine ? { productLine } : {}),
        hasDialogContext: Boolean(lastStepSummary),
        isContinuingSession
      }
    : undefined;

  const clientUsableActiveSkills = usableSkills.filter(
    (sk) => resolveLiveSkillStatus(sk, manualShelvedSet) === 'active' && (targetClient.kind === 'generic' || sk.tool === targetClient.kind)
  );
  const sortCatalogSkills = (items: InstructionSkillSuggestion[]) =>
    [...items].sort((a, b) => {
      if (Boolean(a.hasCustomNote) !== Boolean(b.hasCustomNote)) return a.hasCustomNote ? -1 : 1;
      if ((a.scope === 'project') !== (b.scope === 'project')) return a.scope === 'project' ? -1 : 1;
      if ((a.kind === 'command') !== (b.kind === 'command')) return a.kind === 'command' ? -1 : 1;
      const aOwnTool = targetClient.kind === 'generic' || a.tool === targetClient.kind;
      const bOwnTool = targetClient.kind === 'generic' || b.tool === targetClient.kind;
      if (aOwnTool !== bOwnTool) return aOwnTool ? -1 : 1;
      return a.skillName.localeCompare(b.skillName, 'zh-Hans-CN');
    });

  const toCatalogSkillItem = (sk: AiConfigSkillItem): InstructionSkillSuggestion => {
    const customNote = (skillUsageNotes[sk.key] || '').trim();
    const noteSource: UsageNoteSource = customNote ? (skillUsageSources[sk.key] || 'custom') : 'scan_summary';
    return {
      key: sk.key,
      skillName: sk.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim(),
      tool: sk.tool,
      toolLabel: sk.toolLabel,
      scope: sk.scope,
      kind: sk.kind === 'command' ? 'command' : 'skill',
      status: sk.status,
      ...(sk.shelvedReason ? { shelvedReason: sk.shelvedReason } : {}),
      ...(customNote ? { hasCustomNote: true, usageNote: customNote } : {}),
      usageNoteSource: noteSource,
      skillDescription: formatPlainSkillDesc(sk, customNote),
      reason: '',
      triggerHint: sk.triggerHint,
      ...(getSkillSlashCommand(sk) ? { slashCommand: getSkillSlashCommand(sk) } : {}),
      insertText: buildSkillInsertSnippet(sk, targetClient.kind),
      filePath: sk.filePath,
      score: 0
    };
  };
  const primaryCatalogSkillsRaw: InstructionSkillSuggestion[] = [];
  const nicheCatalogSkillsRaw: InstructionSkillSuggestion[] = [];
  for (const sk of clientUsableActiveSkills) {
    const customNote = (skillUsageNotes[sk.key] || '').trim();
    const mapped = toCatalogSkillItem(sk);
    if (isTechnicalOrNicheSkill(sk, customNote)) {
      nicheCatalogSkillsRaw.push(mapped);
    } else {
      primaryCatalogSkillsRaw.push(mapped);
    }
  }
  const catalogSkills = sortCatalogSkills(primaryCatalogSkillsRaw);
  const extraCatalogSkills = sortCatalogSkills(nicheCatalogSkillsRaw);
  const catalogCommands = buildCatalogWorkflowCommands(
    targetClient.kind,
    manualShelvedSet,
    skillUsageNotes,
    skillUsageSources
  );

  // 仅保留确定性格式与红线拦截（不再做易误判的本地关键词评分猜词）
  let localExecutionTip: InstructionExecutionTip | undefined;
  if (!isDraftEmpty) {
    const planState = promptContainsCommandToken(rawPrompt, 'plan');
    if (targetClient.kind === 'antigravity' && planState.hasPlain && !planState.hasChip) {
      localExecutionTip = buildExecutionTipFromCommand(
        BUILTIN_WORKFLOW_COMMANDS[0],
        'antigravity',
        '建议改为 Antigravity 自动触发 Plan 格式',
        '纯文本 /plan 不会激活 Plan 胶囊，替换成 [/plan](slashCommand;plan) 即可自动进入规划模式'
      );
    }
  }

  const summary = warnings.length > 0
    ? `发现 ${warnings.length} 处硬伤或格式提醒；下方已按分类排列 AI 模式与 Skill，点一下即可选用。`
    : `已分类整理好常用 AI 模式与 Skill，直接点选即可加入正文；需要深度语义把关请切到「🤖 AI 分析」。`;

  return {
    nodeId: node.id,
    analyzedAt: now,
    source: 'local',
    targetClient: targetClient.label,
    targetClientKind: targetClient.kind,
    totalClientSkills: clientSkillsCount,
    ...(input.aiScanAutoRan ? { aiScanAutoRan: true } : {}),
    includeDialogContext,
    isDraftEmpty,
    ...(prepContext ? { prepContext } : {}),
    catalogCommands,
    catalogSkills,
    extraCatalogSkills,
    summary,
    ...(localExecutionTip ? { executionTip: localExecutionTip } : {}),
    clarityTips: [],
    recommendedSkills: [],
    warnings
  };
}

export function buildInstructionAdviceCliPrompt(
  input: BuildInstructionAdviceInput,
  localBaseline: InstructionAdviceResult
): string {
  const { task, parentTask, dialog, node } = input;
  const rawPrompt = String(input.promptDraft !== undefined ? input.promptDraft : (node.promptText || '')).trim();
  const studioIndex = loadStudioLibraryIndexSafe();
  const snap = task.aiConfig?.snapshot || parentTask?.aiConfig?.snapshot;
  const rawSkills = snap?.skills || [];
  const skillUsageNotes = resolveMergedSkillUsageNotes(
    rawSkills,
    task,
    studioIndex,
    parentTask,
    input.globalSkillUsageNotes
  );
  const allSkills = rawSkills.filter(
    (sk) => isSkillEnabledWithStudioIndex(sk, task, studioIndex, parentTask) && !isInternalMetaSkill(sk, rawPrompt)
  );
  const candidateSkills = allSkills.filter((s) =>
    localBaseline.targetClientKind === 'generic' || s.tool === localBaseline.targetClientKind
  );

  const includeDialogContext = input.includeDialogContext !== false;
  const isContinuingSession = Boolean(
    dialog &&
    resolveGroupKind(dialog) !== 'topic' &&
    ((input.recentLogTurns?.length || 0) > 0 || (input.recentDialogSteps?.length || 0) > 0)
  );
  const recentStepsText = includeDialogContext
    ? (input.recentDialogSteps || [])
        .slice(-4)
        .map((s, idx) => `${idx + 1}. ${s.title ? `[${s.title}] ` : ''}${s.promptText.replace(/\s+/g, ' ').slice(0, 140)}`)
        .join('\n')
    : '';
  const recentLogText = includeDialogContext
    ? (input.recentLogTurns || [])
        .slice(-4)
        .map((t) => `- ${t.role === 'user' ? '用户刚说' : 'AI刚做完/回复'}：${t.text.replace(/\s+/g, ' ').slice(0, 220)}`)
        .join('\n')
    : '';

  const ctxLevel = input.dialogContextLoadLevel;
  const hasWarmContext = ctxLevel === 'warm';
  const hasHeavyContext = ctxLevel === 'heavy';
  const needsContextIntervention = isContinuingSession && (hasWarmContext || hasHeavyContext);
  const contextHealthText = needsContextIntervention
    ? [
        '- 续聊防滑坡护栏（仅供你内部判断；严禁把其中术语或数字原样写进给用户的文案）：' +
          `当前已有对话负载=${hasHeavyContext ? '过重' : '偏重'}` +
          `${typeof input.dialogContextTokens === 'number' && input.dialogContextTokens > 0 ? `；估算记忆量≈${formatContextTokensShort(input.dialogContextTokens)}` : ''}` +
          `${typeof input.dialogBackendStepCount === 'number' && input.dialogBackendStepCount > 0 ? `；后台已执行≈${input.dialogBackendStepCount} 步` : ''}。`,
        '- 护栏纪律（用户已形成“一需求一新对话”习惯）：',
        '  a) 只有当这条指令明显是顺手微调刚才同一处功能时，才继续在当前对话里提；只要涉及新需求或切换话题，明确建议改用新对话，不要劝用户凑合续聊，也不要建议压缩前文或 /compact。',
        '  b) 绝对不要把「旧对话轮数还少」当作劝用户继续往旧 Session 塞新需求的理由；表面轮数会严重低估真实上下文体量。',
        '- 大白话红线：给用户看的任何文案（summary / clarityTips / warnings / executionTip 等）严禁出现 token、K、Prompt Cache、TTL、步数、/compact 等术语，一律说人话（如“记忆量偏重，新需求建议改用新对话”）。'
      ].join('\n')
    : '';

  const skillCatalogLines = candidateSkills.slice(0, 35).map((sk) => {
    const customNote = (skillUsageNotes[sk.key] || '').trim();
    return `- name="${sk.name}" | tool="${sk.toolLabel}"${sk.slashCommand ? ` | cmd="${sk.slashCommand}"` : ''} | desc="${formatPlainSkillDesc(sk, customNote)}"${customNote ? ` | userScene="${customNote}"` : ''} | trigger="${sk.triggerHint}"`;
  });
  const boundFolderName = getBoundFolderName(task, parentTask, dialog);
  const hasCustomAgyWorkspace = Boolean(
    dialog &&
    resolveGroupKind(dialog) !== 'topic' &&
    Array.isArray(dialog.workspacePaths)
  );
  const dialogWsPaths = hasCustomAgyWorkspace ? getEffectiveDialogWorkspacePaths(task, dialog, parentTask) : [];
  const taskDirPaths = getEffectiveTaskProjectLinks(task, parentTask).map((l) => l.path).filter(Boolean);
  const isAgyWorkspaceDrifted =
    hasCustomAgyWorkspace &&
    dialogWsPaths.map((p) => p.replace(/[\\/]+$/, '').toLowerCase()).sort().join('|') !==
      taskDirPaths.map((p) => p.replace(/[\\/]+$/, '').toLowerCase()).sort().join('|');
  const folderGuardrails = extractActiveFolderGuardrails(task, parentTask);
  const attachmentNames = (input.attachmentNames || []).map((n) => String(n || '').trim()).filter(Boolean);
  const activeModuleOptions = (Array.isArray(task.activeModules) ? task.activeModules : [])
    .filter((m) => m && m.id && m.name && m.status !== 'archived')
    .slice(0, 20);
  const moduleCatalogLines = activeModuleOptions.map((m) => {
    const rawNote = String(m.contextNote || '').replace(/\s+/g, ' ').trim();
    const shortNote = rawNote.length > 120 ? rawNote.slice(0, 120) + '…' : rawNote;
    return `- id="${m.id}" | 名称="${m.name}"${m.description ? ` | 说明="${m.description}"` : ''}${shortNote ? ` | 模块说明="${shortNote}"` : ''}`;
  });

  const manualShelvedSet = new Set(Array.isArray(task.aiConfig?.shelvedKeys) ? task.aiConfig!.shelvedKeys : []);
  const allowedBuiltinCmds = BUILTIN_WORKFLOW_COMMANDS.filter((c) => !manualShelvedSet.has(`builtin:${c.id}`));
  const agyAllowedList = allowedBuiltinCmds
    .filter((c) => c.antigravitySupported)
    .map((c) => `[${c.slash}](slashCommand;${c.id})（${c.shortLabel}）`)
    .join('、');
  const isAgyTarget = localBaseline.targetClientKind === 'antigravity';
  const agyCommandsGuide = isAgyTarget
    ? [
        '- Antigravity 触发协议区分：内置命令方括号带斜杠（如 [/plan](slashCommand;plan)），而 Skill 方括号不带斜杠（如 [ui-design-rules](slashCommand;ui-design-rules)）；仅贴纯文本 /plan 不会激活胶囊！',
        ...(agyAllowedList ? [`- Antigravity 常用内置指令：${agyAllowedList}。`] : [])
      ]
    : [];

  return [
    '你是一位站在「最终要执行这条指令的目标 AI」视角的「表达盲区与工具搭配检查员」。用户不会写代码，也不懂工程术语。',
    '你的任务不是替用户做产品决策，也不是把开放式讨论拆成选择题，而是帮用户排查两类真正影响目标 AI 理解与产出质量的问题：',
    '1. 【上下文补充与防误解】：模拟目标 AI 第一次收到它实际能读到的全部内容时，有没有「看不懂在说啥、无着落的指代（如“这块/这里/刚才那个”）、默认 AI 知道某背景但实际发送内容里没写、或前后说法打架」的地方？如果目标 AI 已经完全能看懂，clarityTips 必须返回 []！',
    '2. 【Skill / 执行方式推荐】：挑出真正帮得上的可用 Skill，或是否建议先开 Plan 模式 / 新开对话。',
    '',
    '⚠️ 严格禁止（违反任何一条都是不合格回答）：',
    '1. 绝对不要谈论代码文件、函数、字段名或内部实现（禁止出现 .ts/.js、store、参数、状态枚举、数据结构等工程术语）！',
    '2. 绝对不要把用户在向目标 AI 请教/讨论/规划的开放性问题（如“怎么规划设计”“合理吗”）拆成选择题反问用户！',
    '3. 绝对不要拿着项目文件夹的开发规矩对用户联想说教或制造假警报——目标 AI 自己在文件夹里看得到这些规矩！',
    '4. 宁缺毋滥：目标 AI 能看懂就不硬凑 clarityTips，没有硬伤就不硬凑 warnings。',
    '',
    '【最终执行指令的「目标 AI」实际能看到什么（分析前提）】',
    localBaseline.targetClientKind === 'generic'
      ? '- 目标客户端：待办阶段（尚未指定具体 AI 客户端，请给出跨工具通用建议，不要假定某一家私有斜杠协议）'
      : `- 目标客户端：${localBaseline.targetClient}`,
    ...agyCommandsGuide,
    `- 本次发送给目标 AI 的实际内容：需求指令正文${attachmentNames.length > 0 ? ` + 【${attachmentNames.length} 个附带文件/截图（如界面截图，目标 AI 看得到图）：${attachmentNames.join('、')}】` : ''}`,
    folderGuardrails.length > 0
      ? '- 目标 AI 所在文件夹自带常驻规矩（目标 AI 自己本来就能看到，无需用户写进指令）'
      : '',
    isContinuingSession
      ? (includeDialogContext
          ? '- 对话形态：这是一条「续聊 Session」里的后续指令，目标 AI 本身看得到刚才的前文进展——不要让用户重复解释前文，仅排查当前指令自身是否仍有歧义或漏提新前提。'
          : '- 对话形态：虽然属于续聊 Session，但用户本次选择【暂不参考刚才上文】，请仅依据当前指令与附件判断是否能独立看懂。')
      : `- 对话形态：这是一条「全新独立对话 / 待办」，目标 AI 看不到其他地方的历史上下文${attachmentNames.length > 0 ? '（但能看到已附带的截图/文件）' : ''}。如果正文出现无着落的指代或缺少关键背景，请提醒补充。`,
    contextHealthText,
    '',
    '请站在目标 AI 视角审查后，严格只输出一个 JSON 对象：',
    '```json',
    '{',
    '  "summary": "一句大白话结论（不超过32字）：目标 AI 是否能看懂、或最值得注意的搭配建议",',
    '  "executionTip": {',
    `    "modeLabel": "${isAgyTarget ? '仅当特别适合用 Antigravity 内置模式时填写（如：建议先开 Plan 模式 / 建议先做设计对齐 / 建议用深度推理 / 建议开多 Agent 协同）；普通需求直接填 null' : '仅当这条需求特别适合调整执行方式时填写（如：建议先开 Plan 模式 / 建议切高思考深度 / 建议新开一个干净对话）；普通需求直接填 null'}",`,
    `    "command": "${isAgyTarget ? '对应斜杠命令名（仅可选 /plan、/grill-me、/boost、/teamwork、/goal、/browser、/learn、/compact，不需要时填 null）' : '若对应 /plan 或 /compact 可填命令名，否则填 null'}",`,
    '    "reason": "不超过20字的大白话理由"',
    '  },',
    '  "clarityTips": [',
    '    {',
    '      "targetQuote": "必须原封不动摘抄触发这条提醒的连续原话片段（4~28字，能在原文里一字不差搜到）；如果是整段缺少前提则留空 \"\"",',
    '      "title": "18字以内大白话直说盲区：例如「目标 AI 不知道「这块」具体指哪」或「默认 AI 知道旧方案，但这是新对话」；如果目标 AI 已经能看懂，整个数组必须返回 []！",',
    '      "whyItMatters": "1句短话（不超过28字）：目标 AI 实际读到的内容里缺了啥、为什么可能理解歪",',
    '      "options": [',
    '        { "label": "4~14字简短补全方向", "insertText": "紧跟上面原句补充的大白话前提说明（如：注：这里指……）" }',
    '      ]',
    '    }',
    '  ],',
    '  "recommendedSkills": [',
    '    {',
    '      "skillName": "严格填清单里的 name（只选 0~2 个真对做出好效果有帮助的；没有实用匹配就返回 []，绝不硬凑系统内部配置类 skill！）",',
    '      "plainDesc": "严格不超过24字的中文大白话，直接说它能干啥（禁止贴英文或 >- 符号）",',
    '      "reason": "严格不超过22字的大白话，说清对这轮产出的直接帮助",',
    `      "insertText": "${isAgyTarget ? '必须使用 Antigravity 可直接粘贴触发的 Skill 格式（方括号内不带斜杠）：[skill名称](slashCommand;skill名称)（如 [ui-design-rules](slashCommand;ui-design-rules)）；严禁写成大段中文客套话！' : '必须严格遵守目标 AI 指令触发格式：优先用清单里的 cmd（如 /ui-design-rules），若清单无 cmd 则填 /skill名称（如 /ui-helper）；严禁写成大段中文客套话！'}"`,
    '    }',
    '  ],',
    '  "warnings": [',
    '    { "severity": "medium", "title": "仅当正文前后明显自相矛盾、引用了未启用/跨客户端 /命令，或明确要求执行文件夹规矩明令禁止的具体动作时才填；绝不做联想说教，没有硬伤必须返回 []", "detail": "用大白话说明哪里冲突或哪个命令失效（绝不提文件名）", "suggestion": "大白话建议怎么改" }',
    '  ],',
    '  "recommendedModuleId": "仅当这条草稿明显属于下面「当前主题的活动模块」里的某一个时，填该模块的 id；没有明显匹配或列表为空时填 null",',
    '  "recommendedModuleReason": "不超过 20 字的大白话理由（没有推荐时留空）"',
    '}',
    '```',
    '',
    '【这个产品与当前主题在做什么】',
    `- 主题：${task.title || '未命名主题'}`,
    hasCustomAgyWorkspace
      ? `- 本 Antigravity 对话创建时固化的权限目录：${dialogWsPaths.length > 0 ? dialogWsPaths.join('、') : '（无）'}${isAgyWorkspaceDrifted ? '（注意：与当前主题目录不同，此对话仅能访问上述固化目录，不会自动同步主题新增目录）' : ''}`
      : (boundFolderName ? `- 本主题对应的 AI 文件夹：${boundFolderName}（复制指令后将由该文件夹内的 AI 执行）` : ''),
    task.description ? `- 产品定位：${task.description}` : (snap?.projectOverview ? `- 产品概况：${snap.projectOverview}` : ''),
    task.goalSummary ? `- 本阶段目标：${task.goalSummary}` : '',
    ...(folderGuardrails.length > 0
      ? [
          '',
          `【这个文件夹里 AI 的必看规矩与禁忌（目标 AI 自己看得见，除非用户明确要求违规动作，否则绝不要在 warnings 里说教或联想提醒）】`,
          ...folderGuardrails.map((g) => `- ${g}`)
        ]
      : []),
    dialog?.title ? `- 当前对话主题：${dialog.title}` : '',
    dialog?.realNeed ? `- 这一串对话想解决的真实问题：${dialog.realNeed}` : '',
    recentLogText ? `\n【这个对话刚才外部真实发生的最新进展】\n${recentLogText}` : '',
    recentStepsText ? `\n【这个对话前面刚刚写过的规划需求（承接语境）】\n${recentStepsText}` : '',
    '',
    '【用户刚才写下的这一条需求指令】',
    rawPrompt || '（暂未填写）',
    '',
    '【该客户端下可用的实用 Skill（无合适请留空，严禁凑数）】',
    ...(skillCatalogLines.length > 0 ? skillCatalogLines : ['（暂无）']),
    '',
    '【当前主题的活动模块（只用于判断这条草稿是否明显属于某个模块，不是必须挂）】',
    ...(moduleCatalogLines.length > 0 ? moduleCatalogLines : ['（暂无活动模块，recommendedModuleId 填 null）'])
  ].filter(Boolean).join('\n');
}

function groundQuoteInPrompt(rawQuote: unknown, rawPrompt?: string): string | undefined {
  const cleaned = String(rawQuote || '')
    .trim()
    .replace(/^[「『"“'【]+/, '')
    .replace(/[」』"”'】]+$/, '')
    .trim();
  if (!cleaned) return undefined;
  if (!rawPrompt) return cleaned;
  if (rawPrompt.includes(cleaned)) return cleaned;
  const inner = cleaned.replace(/[。！？…]+$/g, '').trim();
  if (inner.length >= 4 && rawPrompt.includes(inner)) return inner;
  return undefined;
}

export function parseCliInstructionAdviceOutput(
  rawText: string,
  cliLabel: string,
  localBaseline: InstructionAdviceResult,
  allScannedSkills: AiConfigSkillItem[] = [],
  rawPrompt?: string,
  activeModules: Array<{ id: string; name: string; contextNote?: string }> = []
): InstructionAdviceResult {
  const cleaned = String(rawText || '').trim();
  let jsonCandidate = cleaned;
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(cleaned);
  if (fencedMatch && fencedMatch[1]) {
    jsonCandidate = fencedMatch[1].trim();
  } else {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      jsonCandidate = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }

  try {
    const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') throw new Error('not object');

    const clarityTips: InstructionClarityTip[] = [];
    if (Array.isArray(parsed.clarityTips)) {
      for (const item of parsed.clarityTips) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const title = String(rec.title || '').trim();
        if (!title) continue;
        const options: ClarityDecisionOption[] = Array.isArray(rec.options)
          ? rec.options
              .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object' && (o as Record<string, unknown>).label && (o as Record<string, unknown>).insertText))
              .map((o) => ({
                label: String(o.label).trim(),
                insertText: String(o.insertText).trim()
              }))
          : [];
        const targetQuote = groundQuoteInPrompt(rec.targetQuote, rawPrompt);
        clarityTips.push({
          ...(targetQuote ? { targetQuote } : {}),
          title,
          whyItMatters: typeof rec.whyItMatters === 'string' ? rec.whyItMatters.trim() : '',
          options
        });
      }
    }

    const mappedSkills: InstructionSkillSuggestion[] = [];
    if (Array.isArray(parsed.recommendedSkills)) {
      for (const item of parsed.recommendedSkills) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const sName = String(rec.skillName || '').trim();
        if (!sName) continue;
        const catalogHit = allScannedSkills.find(
          (sk) => sk.name.toLowerCase() === sName.toLowerCase() || sk.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim().toLowerCase() === sName.toLowerCase()
        );
        const plainDesc = typeof rec.plainDesc === 'string' && rec.plainDesc.trim()
          ? rec.plainDesc.trim()
          : (catalogHit ? formatPlainSkillDesc(catalogHit) : '');
        const isCross = Boolean(
          catalogHit &&
          localBaseline.targetClientKind !== 'generic' &&
          catalogHit.tool !== localBaseline.targetClientKind
        );
        const cleanDisplaySkillName = catalogHit
          ? catalogHit.name.replace(/\s*\((内置|插件)\)\s*$/i, '').trim()
          : sName.replace(/^\/+/, '');
        const resolvedSlash = catalogHit ? getSkillSlashCommand(catalogHit) : `/${extractBareCommandName(cleanDisplaySkillName)}`;
        const rawInsert = typeof rec.insertText === 'string' ? rec.insertText.trim() : '';
        const isValidSlashOrChip = rawInsert.startsWith('/') || /^\[\/?[a-zA-Z0-9_-]+\]\(slashCommand;[^)]+\)/.test(rawInsert);
        const rawCommandCandidate = isValidSlashOrChip ? rawInsert : resolvedSlash;
        const isSkillItem = catalogHit ? catalogHit.kind !== 'command' : true;
        const formattedCmd = formatSlashCommandForClient(rawCommandCandidate, localBaseline.targetClientKind, isSkillItem);
        const finalInsert = formattedCmd
          ? `${formattedCmd} `
          : (catalogHit ? buildSkillInsertSnippet(catalogHit, localBaseline.targetClientKind) : `${resolvedSlash} `);
        mappedSkills.push({
          skillName: cleanDisplaySkillName,
          tool: catalogHit ? catalogHit.tool : (localBaseline.targetClientKind === 'generic' ? 'claude' : localBaseline.targetClientKind),
          toolLabel: catalogHit ? catalogHit.toolLabel : localBaseline.targetClient,
          scope: catalogHit ? catalogHit.scope : 'project',
          status: catalogHit ? catalogHit.status : 'active',
          ...(catalogHit?.shelvedReason ? { shelvedReason: catalogHit.shelvedReason } : {}),
          ...(isCross ? { crossClient: true } : {}),
          skillDescription: plainDesc,
          reason: typeof rec.reason === 'string' && rec.reason.trim() ? rec.reason.trim() : '有助于直接提升这项需求做出后的实用效果',
          triggerHint: catalogHit ? catalogHit.triggerHint : '放进正文一起发给 AI 即可',
          ...(resolvedSlash ? { slashCommand: resolvedSlash } : {}),
          insertText: finalInsert,
          filePath: catalogHit?.filePath,
          score: 100
        });
      }
    }

    const mappedWarnings: InstructionConflictWarning[] = [];
    if (Array.isArray(parsed.warnings)) {
      for (const item of parsed.warnings) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const cTitle = String(rec.title || '').trim();
        if (!cTitle) continue;
        mappedWarnings.push({
          severity: rec.severity === 'high' ? 'high' : 'medium',
          title: cTitle,
          detail: typeof rec.detail === 'string' ? rec.detail : '',
          suggestion: typeof rec.suggestion === 'string' ? rec.suggestion : ''
        });
      }
    }
    const seenWarn = new Set(mappedWarnings.map((w) => w.title));
    for (const bw of localBaseline.warnings) {
      if (!seenWarn.has(bw.title)) mappedWarnings.unshift(bw);
    }

    let executionTip: InstructionExecutionTip | undefined;
    if (parsed.executionTip && typeof parsed.executionTip === 'object') {
      const et = parsed.executionTip as Record<string, unknown>;
      const modeLabel = typeof et.modeLabel === 'string' ? et.modeLabel.trim() : '';
      const rawCmd = typeof et.command === 'string' ? et.command.trim() : '';
      const rawReason = typeof et.reason === 'string' ? et.reason.trim() : '';
      if (modeLabel && modeLabel.toLowerCase() !== 'null' && modeLabel !== '无') {
        const matchedDef =
          resolveBuiltinCommandFromHint(rawCmd) ||
          resolveBuiltinCommandFromHint(modeLabel) ||
          resolveBuiltinCommandFromHint(rawReason);
        if (matchedDef) {
          executionTip = buildExecutionTipFromCommand(matchedDef, localBaseline.targetClientKind, modeLabel, rawReason);
        } else {
          executionTip = { modeLabel, reason: rawReason };
        }
      }
    }

    let recommendedModuleId: string | undefined;
    let recommendedModuleReason: string | undefined;
    const rawModuleRef = typeof parsed.recommendedModuleId === 'string' ? parsed.recommendedModuleId.trim() : '';
    if (rawModuleRef && rawModuleRef.toLowerCase() !== 'null') {
      const hit = activeModules.find(
        (m) => m && (m.id === rawModuleRef || m.name === rawModuleRef)
      );
      if (hit) {
        recommendedModuleId = hit.id;
        const rawReason = typeof parsed.recommendedModuleReason === 'string' ? parsed.recommendedModuleReason.trim() : '';
        if (rawReason) recommendedModuleReason = rawReason.slice(0, 60);
      }
    }

    return {
      ...localBaseline,
      analyzedAt: Date.now(),
      source: 'cli',
      engineLabel: cliLabel,
      summary: typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : (clarityTips.length + mappedSkills.length > 0
            ? '已结合产品场景与上下文为你整理好改进建议'
            : '需求表达清晰实用，可直接发给 AI'),
      ...(executionTip ? { executionTip } : {}),
      clarityTips,
      recommendedSkills: mappedSkills,
      warnings: mappedWarnings,
      ...(recommendedModuleId ? { recommendedModuleId } : {}),
      ...(recommendedModuleReason ? { recommendedModuleReason } : {})
    };
  } catch {
    return {
      ...localBaseline,
      analyzedAt: Date.now(),
      source: 'cli',
      engineLabel: cliLabel,
      summary: cleaned.slice(0, 220) || localBaseline.summary
    };
  }
}

export interface BuildSkillDeepStudyInput {
  itemKey: string;
  itemName: string;
  trigger?: string;
  toolLabel?: string;
  rawContent: string;
  taskTitle?: string;
  existingNote?: string;
}

/**
 * 构造「深度研读指令原文并提炼大白话适用规定」的 CLI Prompt。
 */
export function buildSkillDeepStudyPrompt(input: BuildSkillDeepStudyInput): string {
  const cleanName = String(input.itemName || input.itemKey || '').trim();
  const triggerText = String(input.trigger || '').trim();
  const toolText = String(input.toolLabel || '').trim();
  const bodySnippet = String(input.rawContent || '').trim().slice(0, 6000);
  const taskLine = input.taskTitle ? `- 当前项目主题：${input.taskTitle}` : '';
  const prevLine = input.existingNote ? `- 目前已写过的规定：${input.existingNote}` : '';

  return [
    '你正在帮一位不懂代码的产品负责人，把下面这个 AI 指令/Skill 的底层原文，提炼成一条写需求时「一眼能决定要不要点它」的大白话适用规定。',
    '',
    '⚠️ 严格禁止（违反任何一条不合格）：',
    '1. 绝对不要写代码文件名、函数名、变量名、YAML 字段名或工程黑话（如 frontmatter、DOM、Store、Hook 内部机制）。',
    '2. 不要空泛复述“这是一个提升效率的助手”，要写清具体触发情境与边界！',
    '3. 全文必须是一句话（总长 25~72 个汉字），严格包含「何时用」与（如有必要）「别在啥时用 / 用前须写清啥」。',
    '',
    '【待研读对象】',
    `- 名称：${cleanName}${triggerText ? ` (${triggerText})` : ''}`,
    toolText ? `- 所属客户端：${toolText}` : '',
    taskLine,
    prevLine,
    '',
    '【原文完整说明】',
    bodySnippet || '（无完整文本，仅依据已知名称与内置能力提炼）',
    '',
    '请只输出一个 JSON 对象：',
    '```json',
    '{',
    '  "usageNote": "一句 25~72 字的大白话适用规定，例如：新功能拿不准范围或涉及多页联动时点它；只改文案/颜色别用；用前写清想要啥页面效果。"',
    '}',
    '```'
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 解析「AI 深度研读指令原文」返回的单行适用规定。
 */
export function parseSkillDeepStudyOutput(rawText: string): { usageNote: string } {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return { usageNote: '' };
  let jsonCandidate = cleaned;
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(cleaned);
  if (fenced && fenced[1]) {
    jsonCandidate = fenced[1].trim();
  } else {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      jsonCandidate = cleaned.slice(first, last + 1);
    }
  }
  try {
    const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
    const rawNote = typeof parsed.usageNote === 'string' ? parsed.usageNote : '';
    const norm = rawNote.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (norm) return { usageNote: norm };
  } catch {
    // fallback below
  }
  const plain = cleaned
    .replace(/^```[\s\S]*?```/g, '')
    .replace(/^["'「『]+|["'」』]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return { usageNote: plain };
}
