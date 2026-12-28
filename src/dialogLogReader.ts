import { ChildProcess, execFile, execFileSync, spawn } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import type { AntigravityProjectInfo } from './storeTypes';

export type ClientJumpMode = 'auto' | 'gui' | 'cli';

export type ClientKey =
  | 'codex'
  | 'antigravity-desktop'
  | 'antigravity-cli'
  | 'claude-code'
  | 'gemini-cli'
  | 'cursor'
  | 'unknown';

export interface ClientJumpPlan {
  strategy: 'deeplink' | 'gui-activate' | 'cli-terminal';
  clientKey: ClientKey;
  clientLabel: string;
  sessionId: string;
  deepLinkUrl?: string;
  cliCommand?: string;
  appName?: string;
  terminalName?: string;
  cwd?: string;
  toastText: string;
}

export interface ParsedToolCall {
  name: string;
  summary: string;
}

export interface ParsedInlineAttachment {
  kind: 'image' | 'file';
  mimeType?: string;
  name?: string;
  sha1: string;
  dataBase64?: string;
}

export interface ParsedDialogTurn {
  id: string;
  role: 'user' | 'assistant';
  timestamp?: string;
  text: string;
  thinking?: string;
  toolCalls: ParsedToolCall[];
  model?: string;
  attachmentPaths?: string[];
  inlineAttachments?: ParsedInlineAttachment[];
}

export interface ParseDialogLogOptions {
  includeInlineAttachmentData?: boolean;
  /** 由 parseDialogLogFile 回填的完整记录（按原始行号覆盖紧凑日志中被截断的行） */
  recordOverrides?: Map<number, Record<string, unknown>>;
}

export type ContextLoadLevel = 'light' | 'warm' | 'heavy';

/**
 * 按确定性阈值把上下文窗口 token 分为清爽 / 偏重 / 过重三档。
 * 无有效数据时返回 undefined，避免界面凭空造出水位提示。
 */
export function classifyContextLoadLevel(contextTokens?: number): ContextLoadLevel | undefined {
  if (typeof contextTokens !== 'number' || !Number.isFinite(contextTokens) || contextTokens <= 0) {
    return undefined;
  }
  if (contextTokens < 45_000) return 'light';
  if (contextTokens < 95_000) return 'warm';
  return 'heavy';
}

/** 将 token 体量压缩为左栏/提示条可读的短标签（如 68K、116K）。 */
export function formatContextTokensShort(tokens: number): string {
  const safe = typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? tokens : 0;
  return `${Math.round(safe / 1000)}K`;
}

/** 不同 AI 工具的 Prompt Cache 冷却线：Codex 更久，AGY / Claude Code 较短，其余按通用值。 */
export const CONTEXT_CACHE_COOLDOWN_CODEX_MS = 30 * 60 * 1000;
export const CONTEXT_CACHE_COOLDOWN_FAST_MS = 8 * 60 * 1000;
export const CONTEXT_CACHE_COOLDOWN_DEFAULT_MS = 10 * 60 * 1000;

/**
 * 按工具返回“缓存仍热”的冷却阈值：
 * - Codex：30 分钟
 * - Antigravity / Claude Code：8 分钟
 * - 其他 / 未知：10 分钟
 */
export function getContextCacheCooldownMs(aiTool?: string): number {
  const clientKey = detectClientKey(aiTool);
  if (clientKey === 'codex') return CONTEXT_CACHE_COOLDOWN_CODEX_MS;
  if (clientKey === 'antigravity-desktop' || clientKey === 'antigravity-cli' || clientKey === 'claude-code') {
    return CONTEXT_CACHE_COOLDOWN_FAST_MS;
  }
  return CONTEXT_CACHE_COOLDOWN_DEFAULT_MS;
}

export interface ParsedDialogLog {
  format: 'antigravity' | 'claude' | 'codex' | 'unknown';
  sessionMeta?: {
    cwd?: string;
    sessionId?: string;
  };
  turns: ParsedDialogTurn[];
  truncatedBytes: boolean;
  /** 最近一次主模型调用的真实上下文窗口 token 总量（input + cache_read 等） */
  contextTokens?: number;
  /** 本地日志累计的后台真实步数（含工具调用/模型思考等） */
  backendStepCount?: number;
  /** 最近一次主模型调用的真实缓存命中率（0~1，无数据或分母为 0 时为 undefined） */
  lastCacheHitRatio?: number;
  /** 紧凑日志存在被截断记录、但未能从 transcript_full.jsonl 完整还原时的明确告警（默认不抛异常） */
  transcriptRestoreErrors?: string[];
}

export interface LogReaderPayload {
  dialogId: string;
  dialogLabel: string;
  sessionId: string;
  aiTool: string;
  filePath: string;
  projectPath?: string;
  parsed: ParsedDialogLog;
}

export interface ExtractedUserPromptCandidate {
  turnIndex: number;
  turnId: string;
  timestamp?: string;
  rawText: string;
  promptText: string;
  titlePreview: string;
  attachmentPaths: string[];
  inlineAttachments?: ParsedInlineAttachment[];
  attachmentCount?: number;
  missingAttachmentCount?: number;
  defaultSyncAttachments?: boolean;
  alreadyExists: boolean;
  /** 若命中当前 Session 已有节点，记录对应节点 ID，用于按原对话真实顺序精准锚定插回或对照修正 */
  matchedNodeId?: string;
  /** 命中已有节点但正文与原文件实际发出的内容存在差异，可供用户对照覆写修正 */
  textDiffers?: boolean;
  /** 命中已有节点当前在软件里记录的正文预览 */
  existingPromptPreview?: string;
  isTrivialReply: boolean;
  isAwaitingReply: boolean;
  defaultSelected: boolean;
}

export interface UnmatchedLocalPromptNode {
  nodeId: string;
  orderIndex: number;
  title: string;
  promptText: string;
  promptPreview: string;
  status: string;
  attachmentCount: number;
}

export interface SyncPromptsPickerResult {
  addTurnIndices: number[];
  overwriteTurnIndices: number[];
  syncAttachmentTurnIndices?: number[];
  deleteNodeIds?: string[];
  reorderExisting: boolean;
}

export interface SyncDialogPromptsModalPayload {
  taskId: string;
  dialogId: string;
  dialogLabel: string;
  logFilePath: string;
  orderNeedsFix: boolean;
  matchedCount: number;
  diffCount: number;
  candidates: ExtractedUserPromptCandidate[];
  unmatchedLocalNodes?: UnmatchedLocalPromptNode[];
}

export interface BatchSyncDialogItem {
  dialogId: string;
  dialogLabel: string;
  logFilePath: string;
  matchedCount: number;
  missingCount: number;
  missingAttTurnsCount: number;
  missingAttFilesCount: number;
  diffCount: number;
  unmatchedLocalCount?: number;
  orderNeedsFix: boolean;
  candidates: ExtractedUserPromptCandidate[];
}

export interface BatchSyncPromptsModalPayload {
  taskId: string;
  taskTitle: string;
  scannedCount: number;
  skippedNoLogCount: number;
  alreadyAlignedCount: number;
  dialogs: BatchSyncDialogItem[];
}

export interface BatchSyncPromptsDialogSelection {
  dialogId: string;
  addTurnIndices: number[];
  syncAttachmentTurnIndices: number[];
  reorderExisting: boolean;
}

export interface BatchSyncPromptsModalResult {
  selections: BatchSyncPromptsDialogSelection[];
  inspectDialogId?: string;
}

export interface SessionOutlineNodeInput {
  id: string;
  orderIndex: number;
  currentTitle: string;
  promptText: string;
  status: string;
  isSentLocked?: boolean;
  prevAssistantHint?: string;
  nextAssistantHint?: string;
  followUpOutcomeHint?: string;
}

export interface SessionOutlineSectionPlan {
  title: string;
  nodeIds: string[];
}

export interface SessionOutlineNodePlan {
  nodeId: string;
  orderIndex: number;
  currentTitle: string;
  suggestedTitle: string;
  outcomeNote?: string;
  sectionIndex: number;
  parentNodeId?: string;
  /** AI 是否显式返回了该节点（返回但保持原标题也算已覆盖；漏返回则视为未覆盖，不得计入已整理） */
  aiCovered?: boolean;
}

export interface SessionOutlinePlan {
  summary?: string;
  /** 本场 Session 的起因背景、真实想解决什么与隐性约束（大白话，供总览回溯与下游单项目整理读取） */
  realNeed?: string;
  /** 本场 Session 的关键结论、拍板取舍、实际落地与遗留项（分条大白话，供总览回溯与下游单项目整理读取） */
  contextSummary?: string;
  sections: SessionOutlineSectionPlan[];
  nodes: SessionOutlineNodePlan[];
  usedLogContext: boolean;
  engineLabel: string;
}

export interface SessionOutlineModalPayload extends SessionOutlinePlan {
  taskId: string;
  dialogId: string;
  dialogLabel: string;
  currentDialogTitle?: string;
  hasCustomDialogTitle?: boolean;
  hasExistingSections?: boolean;
  remainingReadyCount?: number;
  promptPreview: string;
  finishedAt?: number;
}

export interface ApplySessionOutlineResult {
  action?: 'apply' | 'applyAll' | 'defer' | 'discard' | 'rerun';
  applyTitles: boolean;
  applySections: boolean;
  applyIndent: boolean;
  applyDialogTitle?: boolean;
  openNextReady?: boolean;
}

export type SessionOutlineJobStatus = 'queued' | 'running' | 'awaiting_paste' | 'ready' | 'error';

export type AiActivityJobKind = 'outline' | 'writing_advice';
export type AiActivityJobStatus = 'queued' | 'running' | 'awaiting_paste' | 'ready' | 'error';

export interface AiActivityJobRecord {
  jobKey: string;
  kind: AiActivityJobKind;
  taskId: string;
  dialogId?: string;
  nodeId?: string;
  title: string;
  kindLabel: string;
  status: AiActivityJobStatus;
  engineLabel: string;
  targetAiTool?: string;
  usedLogContext?: boolean;
  startedAt: number;
  queuedAt?: number;
  finishedAt?: number;
  runId?: string;
  batchId?: string;
  autoArchiveOnComplete?: boolean;
  errorMessage?: string;
  promptPreview?: string;
  promptHash?: string;
  outlinePlan?: SessionOutlinePlan;
  outlineInputs?: SessionOutlineNodeInput[];
  adviceResult?: unknown;
}

export interface AiActivityJobSummary {
  jobKey: string;
  kind: AiActivityJobKind;
  taskId: string;
  dialogId?: string;
  nodeId?: string;
  title: string;
  kindLabel: string;
  status: AiActivityJobStatus;
  engineLabel: string;
  targetAiTool?: string;
  usedLogContext?: boolean;
  startedAt: number;
  finishedAt?: number;
  canAbort?: boolean;
  batchId?: string;
  batchSummary?: {
    total: number;
    readyCount: number;
    errorCount: number;
    archivedCount?: number;
    autoArchiveMode?: boolean;
  };
  errorMessage?: string;
  sectionCount?: number;
  nodeCount?: number;
  summary?: string;
  hasPromptPreview?: boolean;
  clipboardReadyHint?: boolean;
  autoArchiveOnComplete?: boolean;
}

export interface PasteAiReplyModalPayload {
  jobKey: string;
  kind: AiActivityJobKind;
  kindLabel: string;
  title: string;
  initialText?: string;
  hint?: string;
}

export interface SessionOutlineJobRecord {
  jobKey: string;
  taskId: string;
  dialogId: string;
  dialogLabel: string;
  status: SessionOutlineJobStatus;
  engineLabel: string;
  usedLogContext: boolean;
  startedAt: number;
  finishedAt?: number;
  errorMessage?: string;
  promptPreview?: string;
  plan?: SessionOutlinePlan;
}

export interface SessionOutlineJobSummary {
  jobKey: string;
  taskId: string;
  dialogId: string;
  dialogLabel: string;
  status: SessionOutlineJobStatus;
  engineLabel: string;
  usedLogContext: boolean;
  startedAt: number;
  finishedAt?: number;
  errorMessage?: string;
  sectionCount?: number;
  nodeCount?: number;
  summary?: string;
  hasPromptPreview?: boolean;
  clipboardReadyHint?: boolean;
  autoArchiveOnComplete?: boolean;
}

export interface RecentLocalSessionCandidate {
  sessionId: string;
  aiTool: 'Claude Code' | 'Codex' | 'Antigravity';
  toolKey: 'claude' | 'codex' | 'antigravity';
  sessionName?: string;
  titlePreview: string;
  cwd?: string;
  updatedAtMs: number;
  logFilePath: string;
  matchesTaskDir: boolean;
  /** Antigravity 客户端会话当前是否正在运行（其它工具暂不提供） */
  clientRunState?: 'running' | 'idle';
  /** 用户指令轮数（Antigravity DB 取 step_count）或从日志头部轻量统计的对话轮数 */
  roundCount?: number;
}

export interface AntigravityImportSessionCandidate {
  sessionId: string;
  sessionName: string;
  /** Antigravity 客户端里该 Session 所属的项目名（取自本机搜索索引；老记录或无项目时为空） */
  projectName?: string;
  /** conversation_summaries.project_id：唯一可信的项目归属依据 */
  projectId?: string;
  titlePreview: string;
  workspacePaths: string[];
  matchedWorkspacePath?: string;
  /** 兼容旧字段：等价于 matchesBoundProject（不再按文件夹路径兜底） */
  matchesTaskDir: boolean;
  /** 是否属于当前主题绑定的 Antigravity 项目（严格按 project_id 判定） */
  matchesBoundProject: boolean;
  updatedAtMs: number;
  stepCount?: number;
  clientArchived: boolean;
  clientRunState?: 'running' | 'idle';
  isCliSource?: boolean;
  hasTranscript: boolean;
  logFilePath?: string;
  isSubagent?: boolean;
}

export interface AntigravityProjectPickerPayload {
  title?: string;
  projects: AntigravityProjectInfo[];
  currentIds: string[];
}

export interface AntigravityProjectPickerResult {
  /** 选中的 Antigravity 项目 ID；空数组表示「暂不绑定」 */
  projectIds: string[];
}

export interface AntigravityImportModalPayload {
  taskId: string;
  taskTitle: string;
  /** 兼容字段：当前主题的 AI 库/相关库目录（仅用于展示，不参与归属判定） */
  boundDirs: string[];
  /** 主题生效的 Antigravity 项目绑定 */
  boundProjectIds: string[];
  boundProjects: Array<{ id: string; name: string }>;
  /** 根据老主题「AI 库」推荐的一键绑定项目 */
  suggestedProjects: Array<{ id: string; name: string }>;
  existingSessionIds: string[];
  sessions: AntigravityImportSessionCandidate[];
  /** 是否处于「浏览全机记录」兜底模式；缺省视为绑定项目视角 */
  includeAllProjects?: boolean;
}

export interface AntigravityImportSelectionItem {
  sessionId: string;
  sessionName?: string;
  titlePreview?: string;
  workspacePaths?: string[];
  matchedWorkspacePath?: string;
  logFilePath?: string;
  updatedAtMs?: number;
}

export interface AntigravityImportModalResult {
  items: AntigravityImportSelectionItem[];
  /** 弹窗内触发的动作：绑定项目、一键绑定推荐项目、切换全机记录或手动新建空白对话 */
  action?: 'bindProject' | 'bindSuggestedProject' | 'loadAllProjects' | 'createManualDialog';
  /** 一键绑定推荐项目时回传的项目 ID */
  bindSuggestedProjectId?: string;
}

export interface ClientSessionLiveStatus {
  sessionId: string;
  aiTool: string;
  found: boolean;
  sessionName?: string;
  lastActiveAtMs?: number;
  clientRunState?: 'running' | 'idle';
  clientArchived?: boolean;
  unsyncedPromptCount?: number;
  logFilePath?: string;
  contextTokens?: number;
  backendStepCount?: number;
  contextLoadLevel?: ContextLoadLevel;
  /** 最近一次主模型调用的真实缓存命中率（0~1） */
  lastCacheHitRatio?: number;
}

function shellSingleQuote(raw: string): string {
  return `'${raw.replace(/'/g, `'\\''`)}'`;
}

export function sanitizeSessionIdForJump(rawSid: string): string {
  return (rawSid || '').replace(/[\r\n\0]/g, '').trim();
}

export function resolveTerminalCwdFromProjectPath(projectPath?: string): string | undefined {
  const cleaned = (projectPath || '').trim();
  if (!cleaned) return undefined;
  try {
    if (!fs.existsSync(cleaned)) return undefined;
    const st = fs.statSync(cleaned);
    if (st.isDirectory()) return cleaned;
    if (st.isFile()) return path.dirname(cleaned);
  } catch {
    return undefined;
  }
  return undefined;
}

export function detectClientKey(aiTool?: string): ClientKey {
  const clean = (aiTool || '').trim().toLowerCase();
  if (!clean) return 'unknown';
  if (clean.includes('codex') || clean.includes('openai') || clean.includes('chatgpt') || /^gpt\b/.test(clean)) {
    return 'codex';
  }
  if ((clean.includes('antigravity') && clean.includes('cli')) || clean === 'agy' || clean.includes('agy cli')) {
    return 'antigravity-cli';
  }
  if (clean.includes('antigravity')) {
    return 'antigravity-desktop';
  }
  if (clean.includes('claude')) {
    return 'claude-code';
  }
  if (clean.includes('gemini')) {
    return 'gemini-cli';
  }
  if (clean.includes('cursor')) {
    return 'cursor';
  }
  return 'unknown';
}

export function buildClientJumpPlan(
  aiTool: string | undefined,
  rawSessionId: string,
  projectPath?: string,
  mode: ClientJumpMode = 'auto',
  cwdOverride?: string
): ClientJumpPlan {
  const sid = sanitizeSessionIdForJump(rawSessionId);
  const clientKey = detectClientKey(aiTool);
  const cwd = cwdOverride ?? resolveTerminalCwdFromProjectPath(projectPath);
  const shortSid = sid ? `#${sid.slice(0, 6)}` : '';
  const quotedSid = shellSingleQuote(sid);

  if (clientKey === 'codex') {
    const cliCommand = `codex resume ${quotedSid}`;
    if (mode === 'cli') {
      return {
        strategy: 'cli-terminal',
        clientKey,
        clientLabel: 'Codex CLI',
        sessionId: sid,
        cliCommand,
        terminalName: `AI: Codex ${shortSid}`,
        cwd,
        toastText: `💻 已在终端启动 Codex 接续 ${shortSid}`
      };
    }
    return {
      strategy: 'deeplink',
      clientKey,
      clientLabel: 'Codex 桌面端',
      sessionId: sid,
      deepLinkUrl: `codex://threads/${encodeURIComponent(sid)}`,
      cliCommand,
      appName: 'ChatGPT',
      toastText: `🚀 已跳转至 Codex 桌面端线程 ${shortSid}`
    };
  }

  if (clientKey === 'antigravity-cli') {
    const cliCommand = `agy --conversation ${quotedSid}`;
    if (mode === 'gui') {
      return {
        strategy: 'gui-activate',
        clientKey: 'antigravity-desktop',
        clientLabel: 'Antigravity 桌面端',
        sessionId: sid,
        cliCommand,
        appName: 'Antigravity',
        cwd,
        toastText: `📋 已复制 Session ID (${shortSid}) 并唤起 Antigravity（按 Cmd+K 粘贴搜索或点击「📖 阅读对话」）`
      };
    }
    return {
      strategy: 'cli-terminal',
      clientKey,
      clientLabel: 'Antigravity CLI',
      sessionId: sid,
      cliCommand,
      terminalName: `AI: agy ${shortSid}`,
      cwd,
      toastText: `💻 已在终端执行 agy --conversation 接续 ${shortSid}`
    };
  }

  if (clientKey === 'antigravity-desktop') {
    const cliCommand = `agy --conversation ${quotedSid}`;
    if (mode === 'cli') {
      return {
        strategy: 'cli-terminal',
        clientKey: 'antigravity-cli',
        clientLabel: 'Antigravity CLI',
        sessionId: sid,
        cliCommand,
        terminalName: `AI: agy ${shortSid}`,
        cwd,
        toastText: `💻 已在终端执行 agy --conversation 接续 ${shortSid}`
      };
    }
    return {
      strategy: 'gui-activate',
      clientKey,
      clientLabel: 'Antigravity 桌面端',
      sessionId: sid,
      cliCommand,
      appName: 'Antigravity',
      cwd,
      toastText: `📋 已复制 Session ID (${shortSid}) 并唤起 Antigravity（按 Cmd+K 粘贴搜索或点击「📖 阅读对话」）`
    };
  }

  if (clientKey === 'claude-code') {
    const cliCommand = `claude --resume ${quotedSid}`;
    return {
      strategy: 'cli-terminal',
      clientKey,
      clientLabel: 'Claude Code',
      sessionId: sid,
      cliCommand,
      terminalName: `AI: Claude ${shortSid}`,
      cwd,
      toastText: `💻 已在终端启动 Claude Code 接续 ${shortSid}`
    };
  }

  if (clientKey === 'gemini-cli') {
    const cliCommand = `gemini --resume ${quotedSid}`;
    return {
      strategy: 'cli-terminal',
      clientKey,
      clientLabel: 'Gemini CLI',
      sessionId: sid,
      cliCommand,
      terminalName: `AI: Gemini ${shortSid}`,
      cwd,
      toastText: `💻 已在终端启动 Gemini CLI 接续 ${shortSid}`
    };
  }

  if (clientKey === 'cursor') {
    return {
      strategy: 'gui-activate',
      clientKey,
      clientLabel: 'Cursor',
      sessionId: sid,
      appName: 'Cursor',
      cwd,
      toastText: `📋 已复制 Session ID (${shortSid}) 并唤起 Cursor`
    };
  }

  return {
    strategy: 'gui-activate',
    clientKey: 'unknown',
    clientLabel: (aiTool || '').trim() || '未指定客户端',
    sessionId: sid,
    cwd,
    toastText: `📋 已复制 Session ID (${shortSid})；在左栏设置「AI 客户端」（如 Codex / Antigravity / Claude Code）后可一键直连跳转`
  };
}

function cleanAntigravityUserText(raw: string): string {
  let text = String(raw || '').trim();
  const reqMatch = text.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
  if (reqMatch) {
    text = reqMatch[1].trim();
  }
  text = text
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .trim();
  return text;
}

function summarizeArgs(args: unknown): string {
  if (!args) return '';
  if (typeof args === 'string') return args.slice(0, 140);
  if (typeof args === 'object') {
    const obj = args as Record<string, unknown>;
    const priorityKeys = ['Path', 'path', 'file_path', 'CommandLine', 'command', 'query', 'Pattern', 'url'];
    for (const k of priorityKeys) {
      if (typeof obj[k] === 'string' && obj[k]) {
        return String(obj[k]).replace(/^"(.*)"$/, '$1').slice(0, 140);
      }
    }
    try {
      return JSON.stringify(obj).slice(0, 140);
    } catch {
      return '';
    }
  }
  return '';
}

function normalizeLogAttachmentPath(raw: string): string {
  let cleaned = String(raw || '').trim().replace(/^(['"`])(.*)\1$/, '$2').trim();
  if (!cleaned) return '';
  if (/^file:\/\//i.test(cleaned)) {
    try {
      const stripped = cleaned.replace(/^file:\/\//i, '');
      cleaned = decodeURIComponent(stripped);
      if (/^\/[A-Za-z]:[\\/]/.test(cleaned)) {
        cleaned = cleaned.slice(1);
      }
    } catch {
      cleaned = cleaned.replace(/^file:\/\//i, '');
    }
  }
  if (!cleaned.startsWith('/') && !cleaned.startsWith('~/') && !/^[A-Za-z]:[\\/]/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function parseInlineDataUrl(rawUrl: string): { mimeType?: string; cleanBase64: string } | null {
  const m = String(rawUrl || '').trim().match(/^data:([^;,]+);base64,([\s\S]+)$/i);
  if (!m) return null;
  const cleanBase64 = m[2].replace(/\s+/g, '');
  if (!cleanBase64) return null;
  return {
    mimeType: m[1].toLowerCase().trim(),
    cleanBase64
  };
}

function computeBase64Sha1(cleanBase64: string): string {
  try {
    const buf = Buffer.from(cleanBase64, 'base64');
    if (buf.length > 0) {
      return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
    }
  } catch {
    // ignore decode failure
  }
  return crypto.createHash('sha1').update(cleanBase64).digest('hex').slice(0, 16);
}

function buildInlineAttachment(
  opts: {
    kind: 'image' | 'file';
    mimeType?: string;
    name?: string;
    rawBase64: string;
  },
  includeData: boolean
): ParsedInlineAttachment | null {
  const cleanBase64 = String(opts.rawBase64 || '').replace(/\s+/g, '');
  if (!cleanBase64) return null;
  const sha1 = computeBase64Sha1(cleanBase64);
  return {
    kind: opts.kind,
    ...(opts.mimeType ? { mimeType: opts.mimeType.toLowerCase().trim() } : {}),
    ...(opts.name ? { name: opts.name.trim() } : {}),
    sha1,
    ...(includeData ? { dataBase64: cleanBase64 } : {})
  };
}

function pushUniqueAttachmentPath(target: string[], seen: Set<string>, rawPath: string): void {
  const cleaned = normalizeLogAttachmentPath(rawPath);
  if (!cleaned || seen.has(cleaned)) return;
  seen.add(cleaned);
  target.push(cleaned);
}

function pushUniqueInlineAttachment(
  target: ParsedInlineAttachment[],
  seenSha1: Set<string>,
  att: ParsedInlineAttachment | null
): void {
  if (!att || !att.sha1 || seenSha1.has(att.sha1)) return;
  seenSha1.add(att.sha1);
  target.push(att);
}

function extractTextFromContentArray(
  items: unknown[],
  includeInlineData = false
): {
  text: string;
  thinking: string;
  tools: ParsedToolCall[];
  attachmentPaths: string[];
  inlineAttachments: ParsedInlineAttachment[];
} {
  const texts: string[] = [];
  const thinkings: string[] = [];
  const tools: ParsedToolCall[] = [];
  const attachmentPaths: string[] = [];
  const inlineAttachments: ParsedInlineAttachment[] = [];
  const seenPaths = new Set<string>();
  const seenSha1 = new Set<string>();

  const collectMediaRef = (rawRef: unknown, kind: 'image' | 'file', mimeType?: string, name?: string) => {
    if (typeof rawRef !== 'string' || !rawRef.trim()) return;
    const dataUrl = parseInlineDataUrl(rawRef);
    if (dataUrl) {
      pushUniqueInlineAttachment(
        inlineAttachments,
        seenSha1,
        buildInlineAttachment(
          { kind, mimeType: dataUrl.mimeType || mimeType, name, rawBase64: dataUrl.cleanBase64 },
          includeInlineData
        )
      );
      return;
    }
    pushUniqueAttachmentPath(attachmentPaths, seenPaths, rawRef);
  };

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const blk = item as Record<string, unknown>;
    const bType = typeof blk.type === 'string' ? blk.type : '';
    if ((bType === 'text' || bType === 'input_text' || bType === 'output_text') && typeof blk.text === 'string') {
      if (blk.text.trim()) texts.push(blk.text.trim());
    } else if (bType === 'thinking' && typeof blk.thinking === 'string') {
      if (blk.thinking.trim()) thinkings.push(blk.thinking.trim());
    } else if (bType === 'tool_use') {
      const name = typeof blk.name === 'string' ? blk.name : 'tool';
      tools.push({ name, summary: summarizeArgs(blk.input) });
    } else if (bType === 'image') {
      const src = blk.source && typeof blk.source === 'object' ? (blk.source as Record<string, unknown>) : null;
      const mimeType =
        (src && typeof src.media_type === 'string' ? src.media_type : undefined) ||
        (typeof blk.mime_type === 'string' ? blk.mime_type : undefined);
      const name = typeof blk.name === 'string' ? blk.name : undefined;
      if (src && src.type === 'base64' && typeof src.data === 'string') {
        pushUniqueInlineAttachment(
          inlineAttachments,
          seenSha1,
          buildInlineAttachment({ kind: 'image', mimeType, name, rawBase64: src.data }, includeInlineData)
        );
      } else if (src) {
        collectMediaRef(src.url ?? src.path ?? src.file_path ?? src.uri, 'image', mimeType, name);
      } else if (typeof blk.data === 'string') {
        pushUniqueInlineAttachment(
          inlineAttachments,
          seenSha1,
          buildInlineAttachment({ kind: 'image', mimeType, name, rawBase64: blk.data }, includeInlineData)
        );
      } else {
        collectMediaRef(blk.url ?? blk.path ?? blk.file_path ?? blk.uri, 'image', mimeType, name);
      }
    } else if (bType === 'input_image' || bType === 'image_url') {
      const imgObj = blk.image_url && typeof blk.image_url === 'object' ? (blk.image_url as Record<string, unknown>) : null;
      const rawUrl =
        (typeof blk.image_url === 'string' ? blk.image_url : undefined) ??
        (imgObj && typeof imgObj.url === 'string' ? imgObj.url : undefined) ??
        (typeof blk.url === 'string' ? blk.url : undefined) ??
        (typeof blk.path === 'string' ? blk.path : undefined);
      collectMediaRef(rawUrl, 'image');
    } else if (bType === 'document' || bType === 'input_file' || bType === 'file') {
      const src = blk.source && typeof blk.source === 'object' ? (blk.source as Record<string, unknown>) : null;
      const rawPath =
        (typeof blk.file_path === 'string' ? blk.file_path : undefined) ??
        (typeof blk.path === 'string' ? blk.path : undefined) ??
        (src && typeof src.path === 'string' ? src.path : undefined) ??
        (src && typeof src.file_path === 'string' ? src.file_path : undefined);
      if (rawPath) {
        pushUniqueAttachmentPath(attachmentPaths, seenPaths, rawPath);
      }
    }
  }

  return {
    text: texts.join('\n\n'),
    thinking: thinkings.join('\n\n'),
    tools,
    attachmentPaths,
    inlineAttachments
  };
}

export function parseDialogLogLines(
  rawText: string,
  hintTool?: string,
  opts?: ParseDialogLogOptions
): ParsedDialogLog {
  const includeInlineData = Boolean(opts?.includeInlineAttachmentData);
  const lines = rawText.split(/\r?\n/);
  const records: Array<Record<string, unknown>> = [];
  const claudeParentByUuid = new Map<string, string | null>();
  let lastClaudeUuid: string | undefined;
  let hasClaudeParentLinks = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    let rec: Record<string, unknown>;
    const override = opts?.recordOverrides?.get(i);
    if (override) {
      rec = override;
    } else {
      try {
        rec = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
    }
    if (!rec || typeof rec !== 'object') continue;
    records.push(rec);
    if (typeof rec.uuid === 'string' && rec.uuid) {
      const pu = typeof rec.parentUuid === 'string' && rec.parentUuid ? rec.parentUuid : null;
      claudeParentByUuid.set(rec.uuid, pu);
      if (pu) hasClaudeParentLinks = true;
      lastClaudeUuid = rec.uuid;
    }
  }

  let activeClaudeUuids: Set<string> | null = null;
  if (hasClaudeParentLinks && lastClaudeUuid && claudeParentByUuid.size > 0) {
    const chain = new Set<string>();
    let cur: string | null | undefined = lastClaudeUuid;
    while (cur && claudeParentByUuid.has(cur) && !chain.has(cur)) {
      chain.add(cur);
      cur = claudeParentByUuid.get(cur) ?? null;
    }
    if (chain.size > 0) activeClaudeUuids = chain;
  }

  const turns: ParsedDialogTurn[] = [];
  const turnStepIndices: Array<number | undefined> = [];
  let detectedFormat: ParsedDialogLog['format'] = 'unknown';
  let sessionMeta: ParsedDialogLog['sessionMeta'];
  let pendingAssistant: ParsedDialogTurn | null = null;
  let pendingAssistantStepIndex: number | undefined;
  let lastAgyUserStepIndex: number | undefined;
  let pendingCodexAttachments: { attachmentPaths: string[]; inlineAttachments: ParsedInlineAttachment[] } | null = null;
  let latestContextTokens: number | undefined;
  let latestCacheHitRatio: number | undefined;
  let agyMaxStepIndex: number | undefined;
  let claudeStepCount = 0;
  let codexStepCount = 0;

  const readFiniteNumber = (raw: unknown): number | undefined => {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) return n;
    }
    return undefined;
  };
  const recordContextTokens = (parts: Array<number | undefined>) => {
    let total = 0;
    let hasValue = false;
    for (const p of parts) {
      if (p !== undefined) {
        total += p;
        hasValue = true;
      }
    }
    if (hasValue && total > 0) latestContextTokens = total;
  };

  const mergeUniqueTurnAttachments = (
    turn: ParsedDialogTurn,
    extraPaths: string[],
    extraInlines: ParsedInlineAttachment[]
  ) => {
    if (extraPaths.length > 0) {
      const merged = [...(turn.attachmentPaths || [])];
      const seen = new Set(merged);
      for (const p of extraPaths) {
        pushUniqueAttachmentPath(merged, seen, p);
      }
      if (merged.length > 0) turn.attachmentPaths = merged;
    }
    if (extraInlines.length > 0) {
      const merged = [...(turn.inlineAttachments || [])];
      const seen = new Set(merged.map((a) => a.sha1));
      for (const a of extraInlines) {
        pushUniqueInlineAttachment(merged, seen, a);
      }
      if (merged.length > 0) turn.inlineAttachments = merged;
    }
  };

  const extractMediaArrayAttachments = (rawList: unknown[]): {
    attachmentPaths: string[];
    inlineAttachments: ParsedInlineAttachment[];
  } => {
    const attachmentPaths: string[] = [];
    const inlineAttachments: ParsedInlineAttachment[] = [];
    const seenPaths = new Set<string>();
    const seenSha1 = new Set<string>();
    for (const item of rawList) {
      if (typeof item === 'string') {
        const dUrl = parseInlineDataUrl(item);
        if (dUrl) {
          pushUniqueInlineAttachment(
            inlineAttachments,
            seenSha1,
            buildInlineAttachment({ kind: 'image', mimeType: dUrl.mimeType, rawBase64: dUrl.cleanBase64 }, includeInlineData)
          );
        } else {
          pushUniqueAttachmentPath(attachmentPaths, seenPaths, item);
        }
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const mimeType =
        (typeof obj.mime_type === 'string' ? obj.mime_type : undefined) ||
        (typeof obj.mimeType === 'string' ? obj.mimeType : undefined);
      const name = typeof obj.name === 'string' ? obj.name : undefined;
      const kind: 'image' | 'file' = !mimeType || /^image\//i.test(mimeType) ? 'image' : 'file';
      const refCandidate = obj.uri ?? obj.path ?? obj.file_path ?? obj.url;
      if (typeof refCandidate === 'string' && refCandidate.trim()) {
        const dUrl = parseInlineDataUrl(refCandidate);
        if (dUrl) {
          pushUniqueInlineAttachment(
            inlineAttachments,
            seenSha1,
            buildInlineAttachment(
              { kind, mimeType: dUrl.mimeType || mimeType, name, rawBase64: dUrl.cleanBase64 },
              includeInlineData
            )
          );
        } else {
          pushUniqueAttachmentPath(attachmentPaths, seenPaths, refCandidate);
        }
      }
      const inlineObj = obj.inline_data && typeof obj.inline_data === 'object' ? (obj.inline_data as Record<string, unknown>) : null;
      const rawB64 =
        (inlineObj && typeof inlineObj.data === 'string' ? inlineObj.data : undefined) ??
        (typeof obj.data === 'string' ? obj.data : undefined);
      if (rawB64) {
        const inMime = (inlineObj && typeof inlineObj.mime_type === 'string' ? inlineObj.mime_type : undefined) || mimeType;
        pushUniqueInlineAttachment(
          inlineAttachments,
          seenSha1,
          buildInlineAttachment({ kind, mimeType: inMime, name, rawBase64: rawB64 }, includeInlineData)
        );
      }
    }
    return { attachmentPaths, inlineAttachments };
  };

  const flushPendingAssistant = () => {
    if (pendingAssistant && (pendingAssistant.text || pendingAssistant.thinking || pendingAssistant.toolCalls.length > 0)) {
      turns.push(pendingAssistant);
      turnStepIndices.push(pendingAssistantStepIndex);
    }
    pendingAssistant = null;
    pendingAssistantStepIndex = undefined;
  };

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];

    // 1. Antigravity transcript.jsonl
    if (typeof rec.step_index === 'number' || rec.type === 'USER_INPUT' || rec.type === 'PLANNER_RESPONSE') {
      detectedFormat = 'antigravity';
      const rType = typeof rec.type === 'string' ? rec.type : '';
      const ts = typeof rec.created_at === 'string' ? rec.created_at : undefined;
      const stepIdx = typeof rec.step_index === 'number' ? rec.step_index : undefined;
      if (stepIdx !== undefined) {
        agyMaxStepIndex = agyMaxStepIndex === undefined ? stepIdx : Math.max(agyMaxStepIndex, stepIdx);
      }

      if (rType === 'USER_INPUT') {
        // Antigravity rewind/undo/edit-and-resend appends a USER_INPUT at stepIdx <= lastAgyUserStepIndex
        // (unlike non-monotonic SYSTEM_MESSAGE steps): discard any pending or flushed turns >= stepIdx.
        const isRollback = stepIdx !== undefined && lastAgyUserStepIndex !== undefined && stepIdx <= lastAgyUserStepIndex;
        if (isRollback && stepIdx !== undefined) {
          if (pendingAssistant && (pendingAssistantStepIndex === undefined || pendingAssistantStepIndex >= stepIdx)) {
            pendingAssistant = null;
            pendingAssistantStepIndex = undefined;
          } else {
            flushPendingAssistant();
          }
          while (
            turnStepIndices.length > 0 &&
            turnStepIndices[turnStepIndices.length - 1] !== undefined &&
            turnStepIndices[turnStepIndices.length - 1]! >= stepIdx
          ) {
            turns.pop();
            turnStepIndices.pop();
          }
        } else {
          flushPendingAssistant();
        }

        const cleaned = cleanAntigravityUserText(typeof rec.content === 'string' ? rec.content : '');
        const mediaList = [
          ...(Array.isArray(rec.media) ? rec.media : []),
          ...(Array.isArray(rec.attachments) ? rec.attachments : [])
        ];
        const mediaAtts = extractMediaArrayAttachments(mediaList);
        if (cleaned || mediaAtts.attachmentPaths.length > 0 || mediaAtts.inlineAttachments.length > 0) {
          turns.push({
            id: `turn-${turns.length + 1}`,
            role: 'user',
            timestamp: ts,
            text: cleaned,
            toolCalls: [],
            ...(mediaAtts.attachmentPaths.length > 0 ? { attachmentPaths: mediaAtts.attachmentPaths } : {}),
            ...(mediaAtts.inlineAttachments.length > 0 ? { inlineAttachments: mediaAtts.inlineAttachments } : {})
          });
          turnStepIndices.push(stepIdx);
        }
        if (stepIdx !== undefined) {
          lastAgyUserStepIndex = stepIdx;
        }
      } else if (rType === 'PLANNER_RESPONSE') {
        const inputTokens = readFiniteNumber(rec.input_tokens);
        const cacheReadTokens = readFiniteNumber(rec.cache_read_tokens);
        recordContextTokens([inputTokens, cacheReadTokens]);
        if (cacheReadTokens !== undefined) {
          const ratioDenom = (inputTokens || 0) + cacheReadTokens;
          if (ratioDenom > 0) latestCacheHitRatio = cacheReadTokens / ratioDenom;
        }
        const text = typeof rec.content === 'string' ? rec.content.trim() : '';
        const thinking = typeof rec.thinking === 'string' ? rec.thinking.trim() : '';
        const model = typeof rec.model === 'string' ? rec.model : undefined;
        const rawTools = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
        const tools: ParsedToolCall[] = rawTools
          .filter((tc): tc is Record<string, unknown> => Boolean(tc && typeof tc === 'object'))
          .map((tc) => ({
            name: typeof tc.name === 'string' ? tc.name : 'tool',
            summary: summarizeArgs(tc.args)
          }));

        if (!pendingAssistant) {
          pendingAssistant = {
            id: `turn-${turns.length + 1}`,
            role: 'assistant',
            timestamp: ts,
            text,
            ...(thinking ? { thinking } : {}),
            toolCalls: tools,
            ...(model ? { model } : {})
          };
          pendingAssistantStepIndex = stepIdx;
        } else {
          if (text) {
            pendingAssistant.text = pendingAssistant.text ? `${pendingAssistant.text}\n\n${text}` : text;
          }
          if (thinking) {
            pendingAssistant.thinking = pendingAssistant.thinking
              ? `${pendingAssistant.thinking}\n\n${thinking}`
              : thinking;
          }
          pendingAssistant.toolCalls.push(...tools);
          if (!pendingAssistant.model && model) pendingAssistant.model = model;
          if (stepIdx !== undefined) pendingAssistantStepIndex = stepIdx;
        }
      }
      continue;
    }

    // 2. Codex rollout-*.jsonl
    if (rec.type === 'session_meta' || rec.type === 'response_item' || rec.type === 'event_msg') {
      detectedFormat = 'codex';
      const ts = typeof rec.timestamp === 'string' ? rec.timestamp : undefined;
      const payload = rec.payload && typeof rec.payload === 'object' ? (rec.payload as Record<string, unknown>) : null;
      if (rec.type === 'session_meta' && payload) {
        sessionMeta = {
          cwd: typeof payload.cwd === 'string' ? payload.cwd : undefined,
          sessionId: typeof payload.session_id === 'string' ? payload.session_id : (typeof payload.id === 'string' ? payload.id : undefined)
        };
        continue;
      }
      if (rec.type === 'event_msg' && payload && payload.type === 'token_count') {
        const info = payload.info && typeof payload.info === 'object' ? (payload.info as Record<string, unknown>) : null;
        const totalUsage = info && info.total_token_usage && typeof info.total_token_usage === 'object'
          ? (info.total_token_usage as Record<string, unknown>)
          : null;
        const lastUsage = info && info.last_token_usage && typeof info.last_token_usage === 'object'
          ? (info.last_token_usage as Record<string, unknown>)
          : null;
        const tokenTotal =
          readFiniteNumber(totalUsage?.total_tokens) ??
          readFiniteNumber(payload.total_tokens) ??
          readFiniteNumber(info?.total_tokens) ??
          readFiniteNumber(info?.input_tokens) ??
          readFiniteNumber(lastUsage?.input_tokens);
        recordContextTokens([tokenTotal]);
        continue;
      }
      if (rec.type === 'event_msg' && payload && payload.type === 'user_message') {
        const eventMedia = [
          ...(Array.isArray(payload.local_images) ? payload.local_images : []),
          ...(Array.isArray(payload.images) ? payload.images : [])
        ];
        if (eventMedia.length > 0) {
          const parsedEv = extractMediaArrayAttachments(eventMedia);
          if (parsedEv.attachmentPaths.length > 0 || parsedEv.inlineAttachments.length > 0) {
            const lastTurn = turns[turns.length - 1];
            if (lastTurn && lastTurn.role === 'user' && !pendingAssistant) {
              mergeUniqueTurnAttachments(lastTurn, parsedEv.attachmentPaths, parsedEv.inlineAttachments);
            } else {
              pendingCodexAttachments = parsedEv;
            }
          }
        }
        continue;
      }
      if (rec.type === 'response_item' && payload) {
        codexStepCount += 1;
        const pType = typeof payload.type === 'string' ? payload.type : '';
        if (pType === 'message') {
          const role = payload.role;
          if (role === 'developer' || role === 'system') continue;
          const contentArr = Array.isArray(payload.content) ? payload.content : [];
          const { text, thinking, tools, attachmentPaths, inlineAttachments } = extractTextFromContentArray(
            contentArr,
            includeInlineData
          );
          if (role === 'user') {
            flushPendingAssistant();
            const mergedTurn: ParsedDialogTurn = {
              id: `turn-${turns.length + 1}`,
              role: 'user',
              timestamp: ts,
              text,
              toolCalls: [],
              ...(attachmentPaths.length > 0 ? { attachmentPaths } : {}),
              ...(inlineAttachments.length > 0 ? { inlineAttachments } : {})
            };
            if (pendingCodexAttachments) {
              mergeUniqueTurnAttachments(
                mergedTurn,
                pendingCodexAttachments.attachmentPaths,
                pendingCodexAttachments.inlineAttachments
              );
              pendingCodexAttachments = null;
            }
            if (
              mergedTurn.text ||
              (mergedTurn.attachmentPaths && mergedTurn.attachmentPaths.length > 0) ||
              (mergedTurn.inlineAttachments && mergedTurn.inlineAttachments.length > 0)
            ) {
              turns.push(mergedTurn);
            }
          } else if (role === 'assistant') {
            if (!pendingAssistant) {
              pendingAssistant = {
                id: `turn-${turns.length + 1}`,
                role: 'assistant',
                timestamp: ts,
                text,
                ...(thinking ? { thinking } : {}),
                toolCalls: tools
              };
            } else {
              if (text) pendingAssistant.text = pendingAssistant.text ? `${pendingAssistant.text}\n\n${text}` : text;
              if (thinking) pendingAssistant.thinking = pendingAssistant.thinking ? `${pendingAssistant.thinking}\n\n${thinking}` : thinking;
              pendingAssistant.toolCalls.push(...tools);
            }
          }
        } else if (pType === 'function_call' || pType === 'custom_tool_call') {
          const name = typeof payload.name === 'string' ? payload.name : pType;
          const summary = summarizeArgs(payload.arguments ?? payload.input);
          if (!pendingAssistant) {
            pendingAssistant = {
              id: `turn-${turns.length + 1}`,
              role: 'assistant',
              timestamp: ts,
              text: '',
              toolCalls: [{ name, summary }]
            };
          } else {
            pendingAssistant.toolCalls.push({ name, summary });
          }
        } else if (pType === 'reasoning' || pType === 'magpie_reasoning') {
          const summaryArr = Array.isArray(payload.summary) ? payload.summary : [];
          const summaryTexts = summaryArr
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && typeof s.text === 'string'))
            .map((s) => String(s.text).trim())
            .filter(Boolean);
          if (summaryTexts.length > 0) {
            const joined = summaryTexts.join('\n');
            if (!pendingAssistant) {
              pendingAssistant = {
                id: `turn-${turns.length + 1}`,
                role: 'assistant',
                timestamp: ts,
                text: '',
                thinking: joined,
                toolCalls: []
              };
            } else {
              pendingAssistant.thinking = pendingAssistant.thinking ? `${pendingAssistant.thinking}\n\n${joined}` : joined;
            }
          }
        }
      }
      continue;
    }

    // 3. Claude Code <sid>.jsonl
    if (rec.type === 'user' || rec.type === 'assistant') {
      detectedFormat = 'claude';
      if (activeClaudeUuids && typeof rec.uuid === 'string' && rec.uuid && !activeClaudeUuids.has(rec.uuid)) {
        continue;
      }
      const ts = typeof rec.timestamp === 'string' ? rec.timestamp : undefined;
      const msg = rec.message && typeof rec.message === 'object' ? (rec.message as Record<string, unknown>) : null;
      if (!msg) continue;
      if (rec.isMeta === true) continue;
      claudeStepCount += 1;
      const usage = msg.usage && typeof msg.usage === 'object' ? (msg.usage as Record<string, unknown>) : null;
      if (usage) {
        const inputTokens = readFiniteNumber(usage.input_tokens);
        const cacheCreationTokens = readFiniteNumber(usage.cache_creation_input_tokens);
        const cacheReadTokens = readFiniteNumber(usage.cache_read_input_tokens);
        recordContextTokens([inputTokens, cacheCreationTokens, cacheReadTokens]);
        if (cacheReadTokens !== undefined) {
          const ratioDenom = (inputTokens || 0) + (cacheCreationTokens || 0) + cacheReadTokens;
          if (ratioDenom > 0) latestCacheHitRatio = cacheReadTokens / ratioDenom;
        }
      }

      if (rec.type === 'user') {
        if (rec.isMeta === true) continue;
        let text = '';
        let attachmentPaths: string[] = [];
        let inlineAttachments: ParsedInlineAttachment[] = [];
        if (typeof msg.content === 'string') {
          text = msg.content.trim();
        } else if (Array.isArray(msg.content)) {
          const res = extractTextFromContentArray(msg.content, includeInlineData);
          text = res.text;
          attachmentPaths = res.attachmentPaths;
          inlineAttachments = res.inlineAttachments;
        }
        text = text.replace(/^\[Request interrupted by user[^\]]*\]\s*$/gim, '').trim();
        if (text || attachmentPaths.length > 0 || inlineAttachments.length > 0) {
          flushPendingAssistant();
          turns.push({
            id: `turn-${turns.length + 1}`,
            role: 'user',
            timestamp: ts,
            text,
            toolCalls: [],
            ...(attachmentPaths.length > 0 ? { attachmentPaths } : {}),
            ...(inlineAttachments.length > 0 ? { inlineAttachments } : {})
          });
        }
      } else if (rec.type === 'assistant') {
        const model = typeof msg.model === 'string' ? msg.model : undefined;
        let text = '';
        let thinking = '';
        let tools: ParsedToolCall[] = [];
        if (typeof msg.content === 'string') {
          text = msg.content.trim();
        } else if (Array.isArray(msg.content)) {
          const res = extractTextFromContentArray(msg.content);
          text = res.text;
          thinking = res.thinking;
          tools = res.tools;
          claudeStepCount += tools.length;
        }
        if (text || thinking || tools.length > 0) {
          if (!pendingAssistant) {
            pendingAssistant = {
              id: `turn-${turns.length + 1}`,
              role: 'assistant',
              timestamp: ts,
              text,
              ...(thinking ? { thinking } : {}),
              toolCalls: tools,
              ...(model ? { model } : {})
            };
          } else {
            if (text) pendingAssistant.text = pendingAssistant.text ? `${pendingAssistant.text}\n\n${text}` : text;
            if (thinking) pendingAssistant.thinking = pendingAssistant.thinking ? `${pendingAssistant.thinking}\n\n${thinking}` : thinking;
            pendingAssistant.toolCalls.push(...tools);
            if (!pendingAssistant.model && model) pendingAssistant.model = model;
          }
        }
      }
      continue;
    }
  }

  flushPendingAssistant();

  for (let i = 0; i < turns.length; i += 1) {
    turns[i].id = `turn-${i + 1}`;
  }

  if (detectedFormat === 'unknown' && hintTool) {
    const ck = detectClientKey(hintTool);
    if (ck.startsWith('antigravity')) detectedFormat = 'antigravity';
    else if (ck === 'claude-code') detectedFormat = 'claude';
    else if (ck === 'codex') detectedFormat = 'codex';
  }

  const backendStepCount =
    detectedFormat === 'antigravity'
      ? (agyMaxStepIndex !== undefined ? agyMaxStepIndex : records.length)
      : detectedFormat === 'claude'
        ? claudeStepCount
        : detectedFormat === 'codex'
          ? codexStepCount
          : undefined;

  return {
    format: detectedFormat,
    ...(sessionMeta ? { sessionMeta } : {}),
    turns,
    truncatedBytes: false,
    ...(latestContextTokens !== undefined ? { contextTokens: latestContextTokens } : {}),
    ...(backendStepCount !== undefined && backendStepCount > 0 ? { backendStepCount } : {}),
    ...(latestCacheHitRatio !== undefined ? { lastCacheHitRatio: latestCacheHitRatio } : {})
  };
}

const MAX_READ_BYTES = 10 * 1024 * 1024; // 10 MB cap to keep large transcripts fast

const AGY_COMPACT_LOG_NAME = 'transcript.jsonl';
const AGY_FULL_LOG_NAME = 'transcript_full.jsonl';
const AGY_TRUNCATION_MARKER_RE = /<truncated\s+\d+\s+bytes?>/i;
const AGY_FULL_SCAN_CHUNK_BYTES = 1024 * 1024;

/** 优先选紧凑日志，缺失或为空时兜底使用完整日志（同一目录下 Antigravity 会同时生成两者）。 */
function pickExistingAgyTranscriptFile(logsDir: string): string {
  for (const name of [AGY_COMPACT_LOG_NAME, AGY_FULL_LOG_NAME]) {
    const candidate = path.join(logsDir, name);
    try {
      const st = fs.statSync(candidate);
      if (st.isFile() && st.size > 0) return candidate;
    } catch {
      // try next candidate
    }
  }
  return '';
}

function isAntigravityTranscriptFileName(filePath: string): boolean {
  const base = path.basename(filePath);
  return base === AGY_COMPACT_LOG_NAME || base === AGY_FULL_LOG_NAME;
}

/** 按行流式读取大文件，避免把几十上百 MB 的 transcript_full.jsonl 整体读入内存。 */
function streamFileLines(filePath: string, onLine: (line: string, lineIndex: number) => void): void {
  const fd = fs.openSync(filePath, 'r');
  const decoder = new StringDecoder('utf8');
  const buf = Buffer.alloc(AGY_FULL_SCAN_CHUNK_BYTES);
  let carry = '';
  let lineIndex = 0;
  try {
    while (true) {
      const bytesRead = fs.readSync(fd, buf, 0, AGY_FULL_SCAN_CHUNK_BYTES, null);
      if (bytesRead <= 0) break;
      const chunk = carry + decoder.write(buf.subarray(0, bytesRead));
      let start = 0;
      let nl = chunk.indexOf('\n', start);
      while (nl !== -1) {
        onLine(chunk.slice(start, nl), lineIndex);
        lineIndex += 1;
        start = nl + 1;
        nl = chunk.indexOf('\n', start);
      }
      carry = chunk.slice(start);
    }
    carry += decoder.end();
    if (carry.length > 0) {
      onLine(carry, lineIndex);
    }
  } finally {
    fs.closeSync(fd);
  }
}

interface AgyTruncatedRecordTarget {
  lineIndex: number;
  key: string;
  occurrence: number;
  recordType: 'USER_INPUT' | 'PLANNER_RESPONSE';
  truncatedFields: string[];
  compactRec: Record<string, unknown>;
  resolved: boolean;
}

function agyRecordKey(rec: Record<string, unknown>): string {
  return `${typeof rec.type === 'string' ? rec.type : ''}|${typeof rec.step_index === 'number' ? rec.step_index : ''}`;
}

function describeAgyTargetBreakdown(targets: AgyTruncatedRecordTarget[]): string {
  const userCount = targets.filter((t) => t.recordType === 'USER_INPUT').length;
  const assistantCount = targets.filter((t) => t.recordType === 'PLANNER_RESPONSE').length;
  const parts: string[] = [];
  if (userCount > 0) parts.push(`用户指令 ${userCount} 条`);
  if (assistantCount > 0) parts.push(`AI 回复正文 ${assistantCount} 条`);
  return parts.join('、');
}

/**
 * 从紧凑 transcript 中找出被 Antigravity 截断、需要回填的记录：
 * - USER_INPUT：带 truncated_fields 或截断标记时，按截断字段回填整条记录；
 * - PLANNER_RESPONSE：仅当 content 被截断时才回填 content，避免把 thinking/tool_calls 等大字段读入内存。
 */
function collectAgyTruncatedUserInputTargets(raw: string): AgyTruncatedRecordTarget[] {
  if (!raw.includes('"USER_INPUT"') && !raw.includes('"PLANNER_RESPONSE"')) return [];
  if (!raw.includes('"truncated_fields"') && !raw.includes('<truncated')) return [];
  const lines = raw.split(/\r?\n/);
  const targets: AgyTruncatedRecordTarget[] = [];
  const occByKey = new Map<string, number>();
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || (!line.includes('"USER_INPUT"') && !line.includes('"PLANNER_RESPONSE"'))) continue;
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(line.trim()) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!rec || typeof rec !== 'object') continue;
    if (rec.type !== 'USER_INPUT' && rec.type !== 'PLANNER_RESPONSE') continue;
    const recordType = rec.type;
    const key = agyRecordKey(rec);
    const occurrence = occByKey.get(key) ?? 0;
    occByKey.set(key, occurrence + 1);
    const truncatedFields = Array.isArray(rec.truncated_fields)
      ? rec.truncated_fields.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
      : [];
    const contentHasMarker =
      typeof rec.content === 'string' && AGY_TRUNCATION_MARKER_RE.test(rec.content);
    if (recordType === 'USER_INPUT') {
      if (truncatedFields.length === 0 && !contentHasMarker) continue;
      targets.push({
        lineIndex: i,
        key,
        occurrence,
        recordType,
        truncatedFields,
        compactRec: rec,
        resolved: false
      });
      continue;
    }
    const contentTruncated = truncatedFields.includes('content') || contentHasMarker;
    if (!contentTruncated) continue;
    targets.push({
      lineIndex: i,
      key,
      occurrence,
      recordType,
      truncatedFields: ['content'],
      compactRec: rec,
      resolved: false
    });
  }
  return targets;
}

function buildRestoredAgyRecord(
  compactRec: Record<string, unknown>,
  fullRec: Record<string, unknown>,
  target: AgyTruncatedRecordTarget
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...compactRec };
  const fields =
    target.recordType === 'PLANNER_RESPONSE'
      ? ['content']
      : target.truncatedFields.length > 0
        ? target.truncatedFields
        : ['content', 'media', 'attachments', 'tool_calls', 'thinking'];
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(fullRec, field)) {
      merged[field] = fullRec[field];
    }
  }
  delete merged.truncated_fields;
  return merged;
}

/**
 * 流式扫描 transcript_full.jsonl，按行号（及异常时按 step_index+type+出现序号兜底）精准回填被截断的记录。
 * 只解析命中的目标行，超大文件不会整体载入内存；无法回填时返回明确错误信息而不抛异常。
 */
function restoreAgyTruncatedRecords(
  raw: string,
  fullPath: string
): { overrides: Map<number, Record<string, unknown>> | null; errors: string[] } {
  const targets = collectAgyTruncatedUserInputTargets(raw);
  if (targets.length === 0) return { overrides: null, errors: [] };
  const breakdown = describeAgyTargetBreakdown(targets);
  let fullStat: fs.Stats;
  try {
    fullStat = fs.statSync(fullPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') {
      return {
        overrides: null,
        errors: [
          `紧凑日志检测到 ${targets.length} 条被截断记录（${breakdown}），但同目录缺少完整日志 ${AGY_FULL_LOG_NAME}，无法补全完整内容`
        ]
      };
    }
    const reason = err instanceof Error ? err.message : String(err);
    return {
      overrides: null,
      errors: [
        `读取完整日志 ${AGY_FULL_LOG_NAME} 失败（${reason}），无法补全 ${targets.length} 条被截断记录（${breakdown}）`
      ]
    };
  }
  if (!fullStat.isFile() || fullStat.size <= 0) {
    return {
      overrides: null,
      errors: [
        `同目录的完整日志 ${AGY_FULL_LOG_NAME} 为空或不是有效文件，无法补全 ${targets.length} 条被截断记录（${breakdown}）`
      ]
    };
  }

  const overrides = new Map<number, Record<string, unknown>>();
  const targetByLine = new Map<number, AgyTruncatedRecordTarget>();
  for (const t of targets) targetByLine.set(t.lineIndex, t);

  try {
    streamFileLines(fullPath, (line, lineIndex) => {
      const target = targetByLine.get(lineIndex);
      if (!target) return;
      const trimmed = line.trim();
      if (!trimmed) return;
      let rec: unknown;
      try {
        rec = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (!rec || typeof rec !== 'object') return;
      const fullRec = rec as Record<string, unknown>;
      if (agyRecordKey(fullRec) !== target.key) return;
      overrides.set(target.lineIndex, buildRestoredAgyRecord(target.compactRec, fullRec, target));
      target.resolved = true;
    });

    const unresolved = targets.filter((t) => !t.resolved);
    if (unresolved.length > 0) {
      // 兜底：极少数文件行号错位时，按 step_index+type 的第 N 次出现一一匹配（兼容 rewind 重复 step_index）。
      const wanted = new Map<string, AgyTruncatedRecordTarget>();
      for (const t of unresolved) wanted.set(`${t.key}#${t.occurrence}`, t);
      const seenOcc = new Map<string, number>();
      streamFileLines(fullPath, (line) => {
        if (!line.includes('"USER_INPUT"') && !line.includes('"PLANNER_RESPONSE"')) return;
        let rec: unknown;
        try {
          rec = JSON.parse(line.trim());
        } catch {
          return;
        }
        if (!rec || typeof rec !== 'object') return;
        const fullRec = rec as Record<string, unknown>;
        if (fullRec.type !== 'USER_INPUT' && fullRec.type !== 'PLANNER_RESPONSE') return;
        const key = agyRecordKey(fullRec);
        const occ = seenOcc.get(key) ?? 0;
        seenOcc.set(key, occ + 1);
        const target = wanted.get(`${key}#${occ}`);
        if (!target || target.resolved) return;
        overrides.set(target.lineIndex, buildRestoredAgyRecord(target.compactRec, fullRec, target));
        target.resolved = true;
      });
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return {
      overrides: overrides.size > 0 ? overrides : null,
      errors: [
        `读取或扫描完整日志 ${AGY_FULL_LOG_NAME} 失败（${reason}），${targets.length} 条被截断记录未能完整补全（${breakdown}）`
      ]
    };
  }

  const stillUnresolved = targets.filter((t) => !t.resolved);
  const errors: string[] = [];
  if (stillUnresolved.length > 0) {
    errors.push(
      `紧凑日志有 ${stillUnresolved.length} 条被截断记录未能在完整日志 ${AGY_FULL_LOG_NAME} 中匹配还原（${describeAgyTargetBreakdown(stillUnresolved)}），请确认两份日志是否来自同一场对话`
    );
  }
  return { overrides: overrides.size > 0 ? overrides : null, errors };
}

export function parseDialogLogFile(
  filePath: string,
  hintTool?: string,
  opts?: ParseDialogLogOptions
): ParsedDialogLog {
  const stat = fs.statSync(filePath);
  const isAgyTranscript = isAntigravityTranscriptFileName(filePath);
  let raw = '';
  let truncatedBytes = false;
  if (stat.size <= MAX_READ_BYTES || isAgyTranscript) {
    // Antigravity 对话日志即使超过 10MB 也完整读取，避免头部截断丢掉早期用户指令。
    raw = fs.readFileSync(filePath, 'utf8');
  } else {
    truncatedBytes = true;
    const fd = fs.openSync(filePath, 'r');
    try {
      const start = stat.size - MAX_READ_BYTES;
      const buf = Buffer.alloc(MAX_READ_BYTES);
      fs.readSync(fd, buf, 0, MAX_READ_BYTES, start);
      const chunk = buf.toString('utf8');
      const firstNl = chunk.indexOf('\n');
      raw = firstNl !== -1 ? chunk.slice(firstNl + 1) : chunk;
    } finally {
      fs.closeSync(fd);
    }
  }

  let recordOverrides: Map<number, Record<string, unknown>> | null = null;
  let transcriptRestoreErrors: string[] = [];
  if (path.basename(filePath) === AGY_COMPACT_LOG_NAME) {
    const fullPath = path.join(path.dirname(filePath), AGY_FULL_LOG_NAME);
    try {
      const restored = restoreAgyTruncatedRecords(raw, fullPath);
      recordOverrides = restored.overrides;
      transcriptRestoreErrors = restored.errors;
    } catch (err) {
      // 防御性兜底：仍使用紧凑日志解析，但把失败原因明确记录在 ParsedDialogLog 上
      const targets = collectAgyTruncatedUserInputTargets(raw);
      if (targets.length > 0) {
        const reason = err instanceof Error ? err.message : String(err);
        transcriptRestoreErrors = [
          `读取或扫描完整日志 ${AGY_FULL_LOG_NAME} 失败（${reason}），${targets.length} 条被截断记录未能补全（${describeAgyTargetBreakdown(targets)}）`
        ];
      }
      recordOverrides = null;
    }
  }

  const parsed = parseDialogLogLines(
    raw,
    hintTool,
    recordOverrides ? { ...(opts || {}), recordOverrides } : opts
  );
  parsed.truncatedBytes = truncatedBytes;
  if (transcriptRestoreErrors.length > 0) {
    parsed.transcriptRestoreErrors = transcriptRestoreErrors;
  }
  return parsed;
}

const ATTACHMENT_FOOTER_RE = /\n*\[附件路径(?:（[^）]*）|\([^)]*\))?\][\s\S]*$/i;
const TRIVIAL_REPLY_RE = /^(?:可以|好|好的|行|行吧|嗯|嗯嗯|ok|okay|yes|yep|yeah|y|no|n|继续|做吧|开始|开工|确认|同意|按默认|按你的建议来|按默认开工|按默认来|收到|明白|了解|知道了|谢谢|感谢|没问题|可以的|挺好|很好|不错|\d+)$/i;

function stripSystemNoiseFromUserTurn(raw: string): string {
  return String(raw || '')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '')
    .replace(/<local-command-[^>]+>[\s\S]*?<\/local-command-[^>]+>/gi, '')
    .replace(/<command-(?:name|message|args)>[\s\S]*?<\/command-(?:name|message|args)>/gi, '')
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .replace(/^Comments on artifact URI:[^\n]*\n*(?:The user has approved this document\.?\s*)?/i, '')
    .replace(/^\[Request interrupted by user[^\]]*\]\s*$/gim, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function expandTildePath(rawPath: string): string {
  const s = String(rawPath || '').trim();
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) {
    return path.join(os.homedir(), s.slice(2));
  }
  return s;
}

function isExistingRegularFile(rawPath: string): boolean {
  const expanded = expandTildePath(rawPath);
  if (!expanded) return false;
  try {
    return fs.existsSync(expanded) && fs.statSync(expanded).isFile();
  } catch {
    return false;
  }
}

function isLikelyImageFilePath(rawPath: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|tiff?)$/i.test(String(rawPath || '').trim());
}

function extractAttachmentPathsFromText(raw: string): { promptText: string; attachmentPaths: string[] } {
  const paths: string[] = [];
  const seen = new Set<string>();
  const pushPath = (cand: string) => {
    const cleaned = cand.trim().replace(/^(['"`])(.*)\1$/, '$2').trim();
    if (!cleaned || (!cleaned.startsWith('/') && !cleaned.startsWith('~/') && !/^[A-Za-z]:[\\/]/.test(cleaned))) {
      return;
    }
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      paths.push(cleaned);
    }
  };

  let promptText = raw;
  const footerMatch = raw.match(ATTACHMENT_FOOTER_RE);
  if (footerMatch) {
    const footerBlock = footerMatch[0];
    for (const line of footerBlock.split('\n')) {
      const trimmed = line.trim().replace(/^[-*•]\s*/, '').trim();
      if (!trimmed || trimmed.startsWith('[')) continue;
      pushPath(trimmed);
    }
    promptText = raw.slice(0, footerMatch.index).trim();
  }

  // Also capture standalone dragged/pasted local file path lines (verified against disk so prose isn't misread)
  let inFence = false;
  const keptLines: string[] = [];
  for (const line of promptText.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      keptLines.push(line);
      continue;
    }
    if (!inFence && trimmed) {
      const unquoted = trimmed.replace(/^(['"`])(.*)\1$/, '$2').trim();
      const unescaped = unquoted.replace(/\\ /g, ' ');
      if (
        (unescaped.startsWith('/') || unescaped.startsWith('~/') || /^[A-Za-z]:[\\/]/.test(unescaped)) &&
        /\.[A-Za-z0-9]{1,10}$/.test(unescaped) &&
        isExistingRegularFile(unescaped)
      ) {
        pushPath(unescaped);
        continue;
      }
    }
    keptLines.push(line);
  }
  promptText = keptLines.join('\n').trim();

  return { promptText, attachmentPaths: paths };
}

export function normalizePromptTextForSyncMatch(raw: string): string {
  const cleaned = stripSystemNoiseFromUserTurn(raw)
    .replace(ATTACHMENT_FOOTER_RE, '')
    .replace(/\[Image\s+#\d+\]/gi, ' ');
  return cleaned
    .replace(/\[[^\]]+\]\(slashCommand;[^)]+\)/gi, ' ')
    .replace(/[`*_~>#]/g, ' ')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function deriveShortTitleFromPrompt(promptText: string): string {
  const firstLine = promptText
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^#{1,6}\s*/, '')
        .replace(/^(?:[-*•]+\s+|\d+(?:\.\d+)*[、.)]\s*)/, '')
        .trim()
    )
    .find(Boolean) || '';
  if (!firstLine) return '同步的指令';
  return firstLine.length > 26 ? `${firstLine.slice(0, 26).trim()}…` : firstLine;
}

function isTrivialShortUserReply(promptText: string, hasAttachments: boolean): boolean {
  if (hasAttachments) return false;
  const stripped = promptText
    .replace(/[\s，。！？、,.!?:;；：~～…"'“”‘’()（）[\]【】]/g, '')
    .trim();
  if (!stripped) return true;
  if (stripped.length <= 2) return true;
  return TRIVIAL_REPLY_RE.test(stripped);
}

function computeBigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 4 || b.length < 4) return 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const c = counts.get(bg) || 0;
    if (c > 0) {
      overlap += 1;
      counts.set(bg, c - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

/**
 * 检测软件中当前已有节点的先后顺序是否与原文件里的真实对话顺序不一致。
 */
export function detectDialogOrderMismatch(
  candidates: ExtractedUserPromptCandidate[],
  orderedExistingNodeIds: string[]
): boolean {
  const posById = new Map<string, number>();
  (orderedExistingNodeIds || []).forEach((id, idx) => {
    if (id && !posById.has(id)) posById.set(id, idx);
  });
  let lastPos = -1;
  for (const c of candidates || []) {
    if (!c.matchedNodeId) continue;
    const pos = posById.get(c.matchedNodeId);
    if (pos === undefined) continue;
    if (pos < lastPos) return true;
    lastPos = pos;
  }
  return false;
}

export interface SyncExistingNodeInput {
  id?: string;
  promptText: string;
  attachments?: Array<{ name?: string; path?: string; kind?: string }>;
}

/**
 * 从已解析的本地对话日志中提取所有用户发言，并与该 Session 已有需求指令做智能去重、正文差异识别、缺失附件比对和碎话标注。
 */
export function extractSyncableUserPromptsFromLog(
  parsed: ParsedDialogLog,
  existingItems: Array<string | SyncExistingNodeInput>
): ExtractedUserPromptCandidate[] {
  const turns = Array.isArray(parsed?.turns) ? parsed.turns : [];
  if (turns.length === 0) return [];

  const fileSha1Cache = new Map<string, string | null>();
  const getFileSha1 = (rawPath: string): string | null => {
    const expanded = expandTildePath(rawPath);
    if (!expanded) return null;
    const resolved = path.resolve(expanded);
    if (fileSha1Cache.has(resolved)) return fileSha1Cache.get(resolved) ?? null;
    let out: string | null = null;
    try {
      const st = fs.statSync(resolved);
      if (st.isFile() && st.size > 0 && st.size <= 20 * 1024 * 1024) {
        const buf = fs.readFileSync(resolved);
        out = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
      }
    } catch {
      out = null;
    }
    fileSha1Cache.set(resolved, out);
    return out;
  };

  const countMissingAttachmentsForExisting = (
    existingAtts: Array<{ name?: string; path?: string; kind?: string }> | undefined,
    candPaths: string[],
    candInlines: ParsedInlineAttachment[]
  ): number => {
    if (existingAtts === undefined) return 0;
    const diskPaths = candPaths.filter((p) => isExistingRegularFile(p));
    if (diskPaths.length === 0 && candInlines.length === 0) return 0;

    const existingList = Array.isArray(existingAtts) ? existingAtts : [];
    const existingResolvedPaths = new Set<string>();
    const existingSha1s = new Set<string>();
    const unmatchedExistingImageCountList: number[] = [];

    for (const a of existingList) {
      const rawP = String(a?.path || '').trim();
      const resolved = rawP ? path.resolve(expandTildePath(rawP)) : '';
      if (resolved) existingResolvedPaths.add(resolved);
      const syncMatch = `${rawP} ${String(a?.name || '')}`.match(/sync-([0-9a-f]{16})\./i);
      if (syncMatch) existingSha1s.add(syncMatch[1].toLowerCase());
      const sha = rawP ? getFileSha1(rawP) : null;
      if (sha) existingSha1s.add(sha);
      if ((a?.kind || '').toLowerCase() === 'image' || isLikelyImageFilePath(rawP)) {
        unmatchedExistingImageCountList.push(1);
      }
    }

    let matchedExistingImages = 0;
    let unmatchedLogFiles = 0;
    let unmatchedLogImages = 0;

    for (const p of diskPaths) {
      const resolved = path.resolve(expandTildePath(p));
      const sha = getFileSha1(p);
      const isMatched = existingResolvedPaths.has(resolved) || Boolean(sha && existingSha1s.has(sha));
      const isImg = isLikelyImageFilePath(p);
      if (isMatched) {
        if (isImg) matchedExistingImages += 1;
      } else if (isImg) {
        unmatchedLogImages += 1;
      } else {
        unmatchedLogFiles += 1;
      }
    }

    for (const inl of candInlines) {
      if (inl.sha1 && existingSha1s.has(inl.sha1)) {
        if (inl.kind === 'image') matchedExistingImages += 1;
      } else if (inl.kind === 'image') {
        unmatchedLogImages += 1;
      } else {
        unmatchedLogFiles += 1;
      }
    }

    const unmatchedExistingImages = Math.max(0, unmatchedExistingImageCountList.length - matchedExistingImages);
    const missingImages = Math.max(0, unmatchedLogImages - unmatchedExistingImages);
    return missingImages + unmatchedLogFiles;
  };

  const existingEntries = (existingItems || [])
    .map((item) => {
      if (typeof item === 'string') {
        return {
          id: undefined as string | undefined,
          rawText: item.trim(),
          norm: normalizePromptTextForSyncMatch(item),
          attachments: undefined as Array<{ name?: string; path?: string; kind?: string }> | undefined
        };
      }
      return {
        id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : undefined,
        rawText: String(item?.promptText || '').trim(),
        norm: normalizePromptTextForSyncMatch(item?.promptText || ''),
        attachments: Array.isArray(item?.attachments) ? item.attachments : undefined
      };
    })
    .filter((e) => e.norm.length > 0);

  const usedEntryIndices = new Set<number>();
  const findMatchingExisting = (
    norm: string
  ): {
    matched: boolean;
    nodeId?: string;
    textDiffers?: boolean;
    existingPromptPreview?: string;
    existingAttachments?: Array<{ name?: string; path?: string; kind?: string }>;
  } => {
    if (!norm) return { matched: false };

    const makeResult = (idx: number, differs: boolean) => {
      const entry = existingEntries[idx];
      const preview = entry.rawText.replace(/\s+/g, ' ').trim();
      return {
        matched: true,
        nodeId: entry.id,
        textDiffers: differs,
        existingPromptPreview: preview.length > 90 ? `${preview.slice(0, 90)}…` : preview,
        existingAttachments: entry.attachments
      };
    };

    // Pass 1: exact normalized match (prefer unused)
    for (let idx = 0; idx < existingEntries.length; idx += 1) {
      if (usedEntryIndices.has(idx)) continue;
      if (existingEntries[idx].norm === norm) {
        usedEntryIndices.add(idx);
        return makeResult(idx, false);
      }
    }
    // Pass 2: containment match (e.g. edited or appended extra clause before sending)
    for (let idx = 0; idx < existingEntries.length; idx += 1) {
      if (usedEntryIndices.has(idx)) continue;
      const exNorm = existingEntries[idx].norm;
      if (exNorm.length >= 10 && norm.length >= 10 && (exNorm.includes(norm) || norm.includes(exNorm))) {
        usedEntryIndices.add(idx);
        return makeResult(idx, exNorm !== norm);
      }
    }
    // Pass 3: high bigram similarity (>= 0.65) for slightly rewritten prompts
    let bestIdx = -1;
    let bestSim = 0;
    for (let idx = 0; idx < existingEntries.length; idx += 1) {
      if (usedEntryIndices.has(idx)) continue;
      const exNorm = existingEntries[idx].norm;
      if (exNorm.length < 8 || norm.length < 8) continue;
      const sim = computeBigramSimilarity(exNorm, norm);
      if (sim >= 0.65 && sim > bestSim) {
        bestSim = sim;
        bestIdx = idx;
      }
    }
    if (bestIdx !== -1) {
      usedEntryIndices.add(bestIdx);
      return makeResult(bestIdx, true);
    }

    return { matched: false };
  };

  const candidates: ExtractedUserPromptCandidate[] = [];
  let userSeq = 0;
  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    if (!turn || turn.role !== 'user') continue;
    const cleanedRaw = stripSystemNoiseFromUserTurn(turn.text || '');
    const turnPaths = Array.isArray(turn.attachmentPaths) ? turn.attachmentPaths : [];
    const turnInlines = Array.isArray(turn.inlineAttachments) ? turn.inlineAttachments : [];
    if (!cleanedRaw && turnPaths.length === 0 && turnInlines.length === 0) continue;

    const { promptText: textPrompt, attachmentPaths: textAttPaths } = extractAttachmentPathsFromText(cleanedRaw);
    const mergedPaths: string[] = [];
    const seenPath = new Set<string>();
    for (const p of [...turnPaths, ...textAttPaths]) {
      pushUniqueAttachmentPath(mergedPaths, seenPath, p);
    }
    const totalAttCount = mergedPaths.length + turnInlines.length;
    const cleanedDisplayPrompt = turnInlines.length > 0
      ? textPrompt.replace(/\s*\[Image\s+#\d+\]/gi, '').trim()
      : textPrompt;
    const nonPlaceholderText = cleanedDisplayPrompt.replace(/\[Image\s+#\d+\]/gi, '').trim();
    const effectivePrompt = nonPlaceholderText ? cleanedDisplayPrompt : (totalAttCount > 0 ? '（附带参考附件）' : '');
    if (!effectivePrompt) continue;

    userSeq += 1;
    const norm = normalizePromptTextForSyncMatch(effectivePrompt);
    const matchInfo = findMatchingExisting(norm);
    const alreadyExists = matchInfo.matched;
    const missingAttachmentCount = alreadyExists
      ? countMissingAttachmentsForExisting(matchInfo.existingAttachments, mergedPaths, turnInlines)
      : 0;
    const defaultSyncAttachments = alreadyExists && missingAttachmentCount > 0;
    const isTrivialReply = isTrivialShortUserReply(effectivePrompt, totalAttCount > 0);
    const isAwaitingReply = i === turns.length - 1;
    candidates.push({
      turnIndex: userSeq,
      turnId: turn.id || `turn-${i + 1}`,
      ...(turn.timestamp ? { timestamp: turn.timestamp } : {}),
      rawText: cleanedRaw,
      promptText: effectivePrompt,
      titlePreview: deriveShortTitleFromPrompt(effectivePrompt),
      attachmentPaths: mergedPaths,
      ...(turnInlines.length > 0 ? { inlineAttachments: turnInlines } : {}),
      attachmentCount: totalAttCount,
      ...(missingAttachmentCount > 0 ? { missingAttachmentCount } : {}),
      ...(defaultSyncAttachments ? { defaultSyncAttachments } : {}),
      alreadyExists,
      ...(matchInfo.nodeId ? { matchedNodeId: matchInfo.nodeId } : {}),
      ...(matchInfo.textDiffers ? { textDiffers: true } : {}),
      ...(matchInfo.existingPromptPreview ? { existingPromptPreview: matchInfo.existingPromptPreview } : {}),
      isTrivialReply,
      isAwaitingReply,
      defaultSelected: !alreadyExists
    });
  }

  return candidates;
}

export interface SyncLocalNodeInspectInput {
  id: string;
  title?: string;
  promptText?: string;
  isSentLocked?: boolean;
  status?: string;
  attachments?: Array<unknown>;
}

/**
 * 找出「软件中已标记发送/已完成、但在当前原对话日志里完全找不到对应轮次」的孤立本地记录。
 * 典型场景：
 * - 起草并点「复制并去对话」锁成已发后，实际去原工具新开了另一个会话发送；
 * - 原工具中撤回/原地改发覆盖掉了早期轮次（日志回滚后原对话里已不存在）。
 * 安全保护：
 * - 未发草稿（!isSentLocked && status === 'draft'）绝不计入；
 * - 若日志因超过单文件读取上限被截断（truncatedBytes），跳过检测避免误报早期轮次。
 */
export function findUnmatchedLocalSentNodes(
  parsed: ParsedDialogLog,
  existingNodes: SyncLocalNodeInspectInput[],
  candidates: ExtractedUserPromptCandidate[]
): UnmatchedLocalPromptNode[] {
  if (!parsed || parsed.truncatedBytes) return [];
  if (!Array.isArray(existingNodes) || existingNodes.length === 0) return [];
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  const matchedIds = new Set<string>();
  for (const c of candidates) {
    if (c && c.matchedNodeId) matchedIds.add(c.matchedNodeId);
  }

  const unmatched: UnmatchedLocalPromptNode[] = [];
  for (let i = 0; i < existingNodes.length; i += 1) {
    const node = existingNodes[i];
    if (!node || !node.id) continue;
    if (matchedIds.has(node.id)) continue;
    // 保留未发草稿，不视为多余孤立记录
    if (!node.isSentLocked && node.status === 'draft') continue;

    const rawPrompt = String(node.promptText || '').trim();
    const rawTitle = String(node.title || '').trim();
    const compactPreview = rawPrompt.replace(/\s+/g, ' ').trim();
    const promptPreview =
      compactPreview.length > 140 ? `${compactPreview.slice(0, 140)}…` : compactPreview;
    const title = rawTitle || deriveShortTitleFromPrompt(rawPrompt) || '未命名指令';
    unmatched.push({
      nodeId: node.id,
      orderIndex: i + 1,
      title,
      promptText: rawPrompt,
      promptPreview: promptPreview || title,
      status: String(node.status || 'done'),
      attachmentCount: Array.isArray(node.attachments) ? node.attachments.length : 0
    });
  }
  return unmatched;
}

function cleanHintDisplayText(raw: string): string {
  return stripSystemNoiseFromUserTurn(raw)
    .replace(/\[([^\]]+)\]\((?:file|conversation):\/\/[^)]+\)/gi, '$1')
    .replace(/```[\s\S]*?```/g, ' [代码片段] ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function clipOneLineHint(raw: string, maxChars: number, fromTail = false): string {
  const cleaned = cleanHintDisplayText(raw);
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  return fromTail ? `…${cleaned.slice(-maxChars)}` : `${cleaned.slice(0, maxChars)}…`;
}

function clipHeadAndTailHint(raw: string, headChars: number, tailChars: number): string {
  const cleaned = cleanHintDisplayText(raw);
  if (!cleaned) return '';
  if (cleaned.length <= headChars + tailChars + 16) return cleaned;
  return `${cleaned.slice(0, headChars)} … ${cleaned.slice(-tailChars)}`;
}

function matchNodeTurnPositions(
  turns: ParsedDialogTurn[],
  items: Array<{ promptText?: string; currentTitle?: string }>
): number[] {
  const userTurnIndices: Array<{ turnPos: number; norm: string }> = [];
  for (let i = 0; i < turns.length; i += 1) {
    const t = turns[i];
    if (!t || t.role !== 'user') continue;
    const norm = normalizePromptTextForSyncMatch(t.text || '');
    if (norm) userTurnIndices.push({ turnPos: i, norm });
  }
  if (userTurnIndices.length === 0) return items.map(() => -1);

  const usedTurns = new Set<number>();
  const findTurnPos = (promptText: string): number => {
    const norm = normalizePromptTextForSyncMatch(promptText);
    if (!norm) return -1;
    for (const u of userTurnIndices) {
      if (usedTurns.has(u.turnPos)) continue;
      if (u.norm === norm) {
        usedTurns.add(u.turnPos);
        return u.turnPos;
      }
    }
    for (const u of userTurnIndices) {
      if (usedTurns.has(u.turnPos)) continue;
      if (u.norm.length >= 10 && norm.length >= 10 && (u.norm.includes(norm) || norm.includes(u.norm))) {
        usedTurns.add(u.turnPos);
        return u.turnPos;
      }
    }
    let bestPos = -1;
    let bestSim = 0;
    for (const u of userTurnIndices) {
      if (usedTurns.has(u.turnPos)) continue;
      const sim = computeBigramSimilarity(u.norm, norm);
      if (sim >= 0.6 && sim > bestSim) {
        bestSim = sim;
        bestPos = u.turnPos;
      }
    }
    if (bestPos !== -1) {
      usedTurns.add(bestPos);
      return bestPos;
    }
    return -1;
  };

  return items.map((item) => findTurnPos(item.promptText || item.currentTitle || ''));
}

/**
 * 将 Session 内的节点列表与本地 .jsonl 对话日志对齐，为每条节点补充前/后轮 AI 回复摘要与确认轮后续落地结果，
 * 并附带压缩后的完整对话实录，以便 AI 提炼出“几个月后不点开也能看懂定论”的目录与主线标题。
 */
export function enrichOutlineNodesWithLogContext(
  nodes: SessionOutlineNodeInput[],
  parsedLog?: ParsedDialogLog | null
): { nodes: SessionOutlineNodeInput[]; usedLogContext: boolean; logDigest?: string } {
  if (!parsedLog || !Array.isArray(parsedLog.turns) || parsedLog.turns.length === 0 || nodes.length === 0) {
    return { nodes, usedLogContext: false };
  }

  const turns = parsedLog.turns;
  const matchedTurnPositions = matchNodeTurnPositions(turns, nodes);
  const matchedTurnSet = new Set(matchedTurnPositions.filter((p) => p >= 0));
  if (matchedTurnSet.size === 0 && !turns.some((t) => t?.role === 'user')) {
    return { nodes, usedLogContext: false };
  }

  let matchedAny = false;

  const enriched = nodes.map((node, nodeIdx) => {
    const pos = matchedTurnPositions[nodeIdx];
    if (pos === -1) return { ...node };
    matchedAny = true;
    let prevAssistantHint = '';
    for (let j = pos - 1; j >= 0; j -= 1) {
      if (turns[j]?.role === 'assistant' && turns[j].text?.trim()) {
        prevAssistantHint = clipOneLineHint(turns[j].text, 280, true);
        break;
      }
    }
    let nextAssistantHint = '';
    let nextUserPos = turns.length;
    for (let j = pos + 1; j < turns.length; j += 1) {
      if (turns[j]?.role === 'assistant' && turns[j].text?.trim()) {
        nextAssistantHint = clipHeadAndTailHint(turns[j].text, 220, 260);
      } else if (turns[j]?.role === 'user') {
        nextUserPos = j;
        break;
      }
    }

    // If user followed up immediately with trivial confirmations (e.g. "按你的建议来" / "可以") that are NOT separate outline nodes,
    // capture the resulting assistant deliverable/conclusion so outcomes aren't blind-spotted.
    let followUpOutcomeHint = '';
    let cursor = nextUserPos;
    while (cursor < turns.length && !matchedTurnSet.has(cursor)) {
      const uTurn = turns[cursor];
      if (!uTurn || uTurn.role !== 'user') break;
      const { promptText: uPrompt, attachmentPaths: uAtts } = extractAttachmentPathsFromText(
        stripSystemNoiseFromUserTurn(uTurn.text || '')
      );
      if (!isTrivialShortUserReply(uPrompt, uAtts.length > 0)) break;
      let nextU = turns.length;
      for (let k = cursor + 1; k < turns.length; k += 1) {
        if (turns[k]?.role === 'assistant' && turns[k].text?.trim()) {
          followUpOutcomeHint = clipHeadAndTailHint(turns[k].text, 220, 260);
        } else if (turns[k]?.role === 'user') {
          nextU = k;
          break;
        }
      }
      cursor = nextU;
    }

    return {
      ...node,
      ...(prevAssistantHint ? { prevAssistantHint } : {}),
      ...(nextAssistantHint ? { nextAssistantHint } : {}),
      ...(followUpOutcomeHint ? { followUpOutcomeHint } : {})
    };
  });

  const logDigest = formatParsedLogDigest(parsedLog, 80000);
  return { nodes: enriched, usedLogContext: matchedAny, ...(logDigest ? { logDigest } : {}) };
}

/**
 * 构造面向长期可读性与窄左栏的「Session 整理（主线标题 + 结论短标题 + 按需分段与 2 层缩进）」Prompt。
 */
export function buildSessionOutlineCliPrompt(opts: {
  taskTitle: string;
  dialogLabel: string;
  aiTool?: string;
  nodes: SessionOutlineNodeInput[];
  logDigest?: string;
  existingContextSummary?: string;
  taskBackground?: string;
}): string {
  const nodes = opts.nodes || [];
  const maxSections = nodes.length <= 3 ? 2 : Math.min(5, Math.max(2, Math.ceil(nodes.length / 2.5)));

  const nodeLines = nodes.map((n) => {
    const promptClip = clipOneLineHint(n.promptText || n.currentTitle, 320, false);
    const isShortConfirmation = isTrivialShortUserReply(n.promptText || '', false);
    const statusLabel = n.status === 'done' ? '已完结' : (n.status === 'waiting' ? '等待中' : (n.status === 'reviewing' ? '排队中' : '草稿/待办'));
    const parts = [
      `${n.orderIndex}. id="${n.id}" | 状态=${statusLabel} | 现标题="${n.currentTitle}"`
    ];
    if (n.prevAssistantHint) parts.push(`   [前文AI刚说完（解指代背景）]：${n.prevAssistantHint}`);
    if (n.nextAssistantHint) parts.push(`   [引出的AI回复与资料结论]：${n.nextAssistantHint}`);
    if (n.followUpOutcomeHint) parts.push(`   [确认后最终落地结果（优先命名依据）]：${n.followUpOutcomeHint}`);
    parts.push(
      isShortConfirmation
        ? `   [触发提问（短确认/衔接轮：请勿只写“确认/可以”，务必结合[前文AI刚说完]与[引出的AI回复与资料结论]概括本轮拍板并落地的具体事项）]：${promptClip || '（空）'}`
        : `   [触发提问（已完结时勿照抄问句，草稿时概括此诉求）]：${promptClip || '（空）'}`
    );
    return parts.join('\n');
  });

  const contextBlocks: string[] = [];
  if (opts.taskBackground?.trim()) {
    contextBlocks.push(`- 主题产品背景：${clipOneLineHint(opts.taskBackground, 240, false)}`);
  }
  if (opts.existingContextSummary?.trim()) {
    contextBlocks.push(`- 已有对话雷达总结：\n${opts.existingContextSummary.trim().slice(0, 1200)}`);
  }

  const sectionRuleLine =
    nodes.length <= 1
      ? '2. **当前只有 1 条指令，无需分段与缩进**：`sections` 请直接输出空数组 `[]`，且 `items[0].parentId` 填空字符串 `""`；本次重点是提炼顺口大白话的 **Session 主线标题（`summary`）**、**起因与核心诉求（`realNeed`）**、**关键结论与落地（`contextSummary`）**、**条目标题（`items[0].title`）** 与 **结论注记（`outcomeNote`）**。'
      : nodes.length <= 3
        ? `2. **克制分段（sections），小对话默认不分段**：当前共 ${nodes.length} 条指令，只要围绕同一件事推进，**\`sections\` 请直接输出空数组 \`[]\`**（严禁硬包一层只有 1 个分段的空壳，避免和 Session 标题复读）；只有里面确实跨了 2 个完全无关的大话题时才拆成 2 段，同一分段内节点须连续不交叉。`
        : `2. **克制分段（sections），只在大话题明显转折时分段**：只在业务目标或话题明显切换时拆出 **2~${maxSections} 个**分段，同一分段内节点必须连续不交叉；**若整场对话始终围绕同一件事推进，\`sections\` 直接输出空数组 \`[]\`（严禁硬建只有 1 个分段的空壳）**。`;

  const lines: string[] = [
    '你是我的「Session 整理助手」。我要把用户与 AI 即时对谈的现场对话，**转换视角整理成写给不在现场的第三者（半年后的自己，以及后期做深度复盘的 AI）看的双份保真成果**：① **左栏脉络目录**（Session 主线名 + 必要分段 + 2层缩进 + 顺口标题 + 每轮结论注记）；② **现场语境摘要**（起因约束 `realNeed` + 拍板与落地 `contextSummary`），让人和后续分析不用重读原始流水账，也能一眼还原前因后果、绝不断章取义。',
    '',
    '【基本信息】',
    `- 所属主题：${opts.taskTitle || '未命名主题'}`,
    `- 对话框：${opts.dialogLabel}${opts.aiTool ? `（${opts.aiTool}）` : ''}`,
    `- 共 ${nodes.length} 条指令（已按真实先后时间排好）`,
    ...contextBlocks,
    '',
    '【左栏目录核心规矩（必须严格遵守，违反即不合格）】',
    '1. **严格保留原有时间顺序**：所有节点必须按输入顺序 1..N 完整出现，绝不遗漏、不合并、不调换先后顺序。',
    sectionRuleLine,
    '   - 确实需要分段时，分段标题 **4~10 个中文字**，用具体事情命名（如「排查日志匹配」「精简右栏布局」），**严禁**「阶段1 / 初期探索 / 功能优化 / 细节调整」这种空泛词！',
    '3. **严格最多 2 层缩进（parentId）**：',
    '   - 顶层主条 `parentId` 填空字符串 `""`；',
    '   - 只有连续围绕上一条主需求进行的追问、出方案（如 /plan）、拍板确认执行（如“可以/按建议来”落地前一条的方案）、细化纠偏或同处微调，才缩进为子条（`parentId` 指向**同分段内排在它前面的一条顶层主条 ID**）；',
    '   - **严禁 3 层嵌套**（子条不能再当父条），切到独立新问题时立刻回到顶层 `""`。',
    '4. **核心本质：标题是「由指令从 AI 与资料中引出的信息/定论概括」，且必须说自然大白话（最关键）**：',
    '   - **像跟同事口头复盘一样说完整人话，严禁公文电报体与空洞占位词**：',
    '     * **禁用词汇**：绝不要为了凑短而拼出「查清 / 查实 / 实效 / 收口 / 几类规则 / 几处坑 / 三大要点」这类生硬缩略词或空洞数字占位词！',
    '     * **原样保留用户真实叫法**：用户提到的 Skill 名（如 `ui-design-rules`）、文件名（如 `GEMINI.md`、`AGENTS.md`）、界面模块名（如「写作助手」「右栏」「左栏」）必须**原样保留**，**严禁**擅自意译成陌生中文词（如绝不能把 `ui-design-rules` 译成「设计规则技能」，也不能把 `SKILL.md` 译成「全局技能文件」）。仅禁止变量名、函数名或 CSS 属性等代码底层细节。',
    '   - **summary（10~18 字）**：用一句**结论前置**的大白话写清整个对话框**解决了什么或改了哪里**（如「排查 ui-design-rules 并补全规范」），不要写长篇铺垫。',
    '   - **realNeed（20~65 字，自然大白话）**：写清这场对话**在什么背景下开始、真正想解决什么问题、有哪些硬约束或底线**，让不了解现场的人或后续 AI 分析一眼还原起因与前提。',
    '   - **contextSummary（2~4 条短要点，每条用「• 」开头、换行分隔，总长 45~220 字）**：面向后期回溯与下游 AI 深度分析，提炼最防断章取义的现场脉络：① **拍板与取舍**（最终选了什么、否决了什么思路及理由；**若对话中途推翻或修正了早期想法/方案，必须显式写清「最终以哪条为准、哪条早期方案已作废」**，防止后期误把废弃思路当结论）；② **实际落地**（实际改了哪些功能/规则或产出了什么结果）；③ **遗留/注意**（尚待处理或后续需留意之处，没有则省略不硬凑）。同样严禁代码变量名与空话套话，保留用户真实术语。',
    '   - **items[].title（10~18 个中文字，结论前置 + 自然大白话）**：',
    '     * **结论前置，砍掉开头过门废话**：左栏宽度有限，必须把**对象 + 核心结果或动作**放在前 12 个字里，删掉「分析……效果：」「按建议先只改本项目的」「针对……进行」等铺垫前缀；具体改了哪几条细则或文件路径，放进 `outcomeNote` 悬停展开，不要全塞进 `title`。',
    '     * **「可以 / 按你的建议来 / 全局也一起改」等短确认/衔接轮（极其关键）**：**严禁**起名为「确认可以 / 同意执行 / 继续推进」，必须结合 `[前文AI刚说完]` 与 `[引出的AI回复与资料结论]`，直接写出**采纳并落地了什么**（如「补项目 GEMINI.md：加查重与改前对齐」）。',
    '     * **排查/分析/讨论类主指令**：直接写出「**对象 + 关键结论**」，不要先铺垫半天再写结论。',
    '     * 正反对比：',
    '       - ❌「分析 ui-design-rules 效果：只有点名让它做减法才管用」→ ✅「ui-design-rules 仅点名做减法才管用」',
    '       - ❌「按建议先只改本项目的 GEMINI.md 规范文件」→ ✅「补项目 GEMINI.md：加查重与改前对齐」',
    '       - ❌「全局 SKILL.md 也一起改，分清三类规则」→ ✅「补全局 ui-design-rules：分清改版与新建」',
    '       - ❌「询问附件双Agent方案是否合适」→ ✅「改用双Agent软边界，避免机械卡死」',
    '       - ❌「可以（第13轮确认）」→ ✅「取消中间栏常驻面板，改用悬停浮层」',
    '     * 只有「草稿/待办/等待中」尚未产生定论的条目，才概括「具体对象 + 核心诉求或要验证的问题」。',
    '   - **items[].outcomeNote（15~45 字，鼠标悬停可见）**：用一句大白话写清具体改了哪几条规则、新增了什么能力或避开了什么坑（如「补充新建与改版区分、加入口前先查重、汇报不带代码细节」），不要照抄标题原话，也不要写「三类规则」这种空话。',
    '   - 必须结合 [前文AI刚说完]、[引出的AI回复与资料结论]、[确认后最终落地结果] 与下方完整对话实录，把「这个 / 这里 / 上面」还原成具体功能名，**严禁**照抄 `[/plan](slashCommand;plan)` 原码。',
    '5. **只写有据可查的事实，严禁脑补或编造**：只能依据上方条目与下方对话实录中**明确出现**的事实来写 `summary`、`realNeed`、`contextSummary`、`title` 与 `outcomeNote`；遇到未展示的工具输出、被略去的中间段落、或 AI 原回复未写明细节之处，**严禁猜测、补全或编造具体改动、文件名或原因**，宁可如实概括已确认的高层动作（或注明原回复未写明细节）。',
    '',
    '【本对话框待整理条目（按真实先后顺序）】',
    ...nodeLines
  ];

  if (opts.logDigest?.trim()) {
    lines.push(
      '',
      '【完整对话压缩实录（只读参考，用于还原二人现场逻辑与因果，严禁增删节点，须严格对应上方节点 ID 输出）】',
      opts.logDigest.trim()
    );
  }

  lines.push(
    '',
    '【输出格式：只输出合法 JSON，不要任何解释、寒暄或额外文字】',
    '- 若整场围绕同一件事推进（尤其 3 条以内），`"sections"` 直接填 `[]`；确有多个大话题再拆 2 段以上。',
    '```json',
    '{',
    '  "summary": "10~18字结论前置大白话概括此对话解决了什么/改了哪",',
    '  "realNeed": "20~65字大白话写清起因背景、真正要解决的问题与核心约束",',
    '  "contextSummary": "• 拍板与取舍：最终定了什么方案、否决了什么思路及原因（有中途反转时须写明哪条已作废、最终以哪条为准）\\n• 实际落地：改了哪些模块/规则或产出了什么\\n• 遗留/注意：尚未处理或后续需留意之处（无则省略此条）",',
    '  "sections": [',
    '    { "title": "4~10字大白话分段名", "nodeIds": ["节点ID1", "节点ID2"] }',
    '  ],',
    '  "items": [',
    '    { "id": "节点ID1", "title": "10~18字结论前置自然标题", "outcomeNote": "15~45字补充改了哪几项/定了什么具体规矩", "parentId": "" },',
    '    { "id": "节点ID2", "title": "10~18字结论前置自然标题", "outcomeNote": "15~45字补充具体落地结果", "parentId": "节点ID1" }',
    '  ]',
    '}',
    '```'
  );

  return lines.join('\n');
}

function sanitizeCompactLabel(raw: string, maxCjkWidth: number, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/\[([^\]]+)\]\(slashCommand;[^)]+\)/gi, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[`*_~#]/g, '')
    .replace(/^(?:[-•]+\s+|\d+(?:\.\d+)*[、.)]\s*|\d+\.\d+\s+)/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || fallback;
  const maxUnits = maxCjkWidth * 2;
  let units = 0;
  let cutIdx = base.length;
  for (let i = 0; i < base.length; i += 1) {
    const code = base.charCodeAt(i);
    const step = code <= 0x7f ? 1 : 2;
    if (units + step > maxUnits) {
      cutIdx = i;
      break;
    }
    units += step;
  }
  return cutIdx < base.length ? `${base.slice(0, cutIdx).trim()}…` : base;
}

/**
 * 严格校验并修复 AI 返回的分段、缩进、结果导向短标题与悬停注记 JSON：
 * 保证全量节点按原顺序保留、分段连续无空段、严格最多 2 层缩进、标题与段名均符合左栏可读上限。
 */
export function parseSessionOutlineAiOutput(
  rawText: string,
  inputNodes: SessionOutlineNodeInput[],
  meta: { usedLogContext: boolean; engineLabel: string }
): SessionOutlinePlan {
  const trimmed = String(rawText || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('AI 未返回预期的 JSON 目录结构，请重试。');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('AI 返回的 JSON 解析失败，请重试。');
  }

  const inputOrderById = new Map<string, number>();
  inputNodes.forEach((n, idx) => inputOrderById.set(n.id, idx));

  const itemMetaById = new Map<string, { title?: string; outcomeNote?: string; parentId?: string }>();
  if (Array.isArray(parsed.items)) {
    for (const rawItem of parsed.items) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim() : '';
      if (!id || !inputOrderById.has(id)) continue;
      itemMetaById.set(id, {
        title: typeof rec.title === 'string' ? rec.title.trim() : undefined,
        outcomeNote: typeof rec.outcomeNote === 'string' ? rec.outcomeNote.trim() : undefined,
        parentId: typeof rec.parentId === 'string' ? rec.parentId.trim() : ''
      });
    }
  }

  // Assign contiguous section index to each node in strict chronological order
  const rawSecIndexById = new Map<string, number>();
  const rawSectionTitles: string[] = [];
  if (Array.isArray(parsed.sections)) {
    for (const rawSec of parsed.sections) {
      if (!rawSec || typeof rawSec !== 'object') continue;
      const rec = rawSec as Record<string, unknown>;
      const secIdx = rawSectionTitles.length;
      const title = sanitizeCompactLabel(typeof rec.title === 'string' ? rec.title : '', 12, `主线 ${secIdx + 1}`);
      rawSectionTitles.push(title);
      if (Array.isArray(rec.nodeIds)) {
        for (const nid of rec.nodeIds) {
          if (typeof nid === 'string' && inputOrderById.has(nid) && !rawSecIndexById.has(nid)) {
            rawSecIndexById.set(nid, secIdx);
          }
        }
      }
    }
  }

  // Enforce monotonic non-decreasing section assignment across chronological order
  const assignedRawSec: number[] = [];
  let highestSec = 0;
  for (let i = 0; i < inputNodes.length; i += 1) {
    const nid = inputNodes[i].id;
    const rawIdx = rawSecIndexById.get(nid);
    if (rawIdx !== undefined && rawIdx >= highestSec) {
      highestSec = rawIdx;
      assignedRawSec.push(rawIdx);
    } else if (rawIdx !== undefined && rawIdx < highestSec) {
      // Keep chronological contiguity: snap forward to current section rather than breaking order
      assignedRawSec.push(highestSec);
    } else {
      assignedRawSec.push(rawSectionTitles.length > 0 ? highestSec : -1);
    }
  }

  // Compact non-empty sections
  const sections: SessionOutlineSectionPlan[] = [];
  const rawToCompactSec = new Map<number, number>();
  if (rawSectionTitles.length > 0) {
    for (let i = 0; i < inputNodes.length; i += 1) {
      const rSec = assignedRawSec[i];
      if (rSec < 0) continue;
      let cSec = rawToCompactSec.get(rSec);
      if (cSec === undefined) {
        cSec = sections.length;
        rawToCompactSec.set(rSec, cSec);
        sections.push({
          title: rawSectionTitles[rSec] || `主线 ${cSec + 1}`,
          nodeIds: []
        });
      }
      sections[cSec].nodeIds.push(inputNodes[i].id);
    }
  }

  // Build final node plans with strict max-depth-2 parent enforcement
  const resolvedParentById = new Map<string, string>();
  const compactSecById = new Map<string, number>();
  const finalNodes: SessionOutlineNodePlan[] = [];

  for (let i = 0; i < inputNodes.length; i += 1) {
    const inp = inputNodes[i];
    const rSec = assignedRawSec[i];
    const cSec = rSec >= 0 ? (rawToCompactSec.get(rSec) ?? -1) : -1;
    compactSecById.set(inp.id, cSec);

    const aiMeta = itemMetaById.get(inp.id);
    const suggestedTitle = sanitizeCompactLabel(
      aiMeta?.title || inp.currentTitle,
      24,
      sanitizeCompactLabel(inp.currentTitle, 24, '需求指令')
    );
    const rawOutcomeNote = aiMeta?.outcomeNote ? sanitizeCompactLabel(aiMeta.outcomeNote, 54, '') : '';
    const outcomeNote = rawOutcomeNote && rawOutcomeNote !== suggestedTitle ? rawOutcomeNote : undefined;

    let parentNodeId: string | undefined;
    const rawParent = aiMeta?.parentId || '';
    if (rawParent && rawParent !== inp.id && inputOrderById.has(rawParent)) {
      const parentPos = inputOrderById.get(rawParent)!;
      if (parentPos < i && compactSecById.get(rawParent) === cSec) {
        // Strict max depth 2: if proposed parent is itself a child, attach to its level-1 root instead!
        const grandParent = resolvedParentById.get(rawParent);
        parentNodeId = grandParent || rawParent;
      }
    }
    if (parentNodeId) {
      resolvedParentById.set(inp.id, parentNodeId);
    }

    finalNodes.push({
      nodeId: inp.id,
      orderIndex: inp.orderIndex,
      currentTitle: inp.currentTitle,
      suggestedTitle,
      ...(outcomeNote ? { outcomeNote } : {}),
      sectionIndex: cSec,
      ...(parentNodeId ? { parentNodeId } : {}),
      aiCovered: Boolean(aiMeta)
    });
  }

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? sanitizeCompactLabel(parsed.summary, 24, '')
      : undefined;

  const sanitizeContextBrief = (raw: unknown, maxChars: number, multiline: boolean): string | undefined => {
    if (typeof raw !== 'string') return undefined;
    const base = raw
      .replace(/\[([^\]]+)\]\(slashCommand;[^)]+\)/gi, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!base) return undefined;
    const normalized = multiline
      ? base
          .split('\n')
          .map((line) => line.replace(/^\s*[-*•·]+\s*/, '• ').trim())
          .filter(Boolean)
          .join('\n')
      : base.replace(/\s+/g, ' ').trim();
    if (!normalized) return undefined;
    return normalized.length > maxChars ? `${normalized.slice(0, maxChars).trim()}…` : normalized;
  };

  const realNeed = sanitizeContextBrief(parsed.realNeed, 140, false);
  const contextSummary = sanitizeContextBrief(parsed.contextSummary, 420, true);

  return {
    ...(summary ? { summary } : {}),
    ...(realNeed ? { realNeed } : {}),
    ...(contextSummary ? { contextSummary } : {}),
    sections,
    nodes: finalNodes,
    usedLogContext: meta.usedLogContext,
    engineLabel: meta.engineLabel
  };
}

function expandSessionScanDir(rawPath: string, homeDir: string): string {
  const cleaned = (rawPath || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!cleaned) return '';
  if (cleaned === '~') return path.resolve(homeDir);
  if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    return path.resolve(path.join(homeDir, cleaned.slice(2)));
  }
  return path.resolve(cleaned);
}

function readHeadChunkSafe(filePath: string, maxBytes = 32 * 1024): string {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) return '';
    const bytesToRead = Math.min(stat.size, maxBytes);
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(bytesToRead);
      const read = fs.readSync(fd, buf, 0, bytesToRead, 0);
      return buf.toString('utf8', 0, read);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

function cleanPreviewSnippet(raw: string): string {
  const oneLine = String(raw || '')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, ' ')
    .replace(/<command-[^>]+>[\s\S]*?<\/command-[^>]+>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (oneLine.length <= 72) return oneLine;
  return `${oneLine.slice(0, 72)}…`;
}

function unescapePbtxtString(raw: string): string {
  return raw
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
    .replace(/\\n/g, ' ')
    .trim();
}

interface AntigravityAnnotationEntry {
  title?: string;
  archived: boolean;
}

interface AntigravityAnnotationsIndex {
  bySid: Map<string, AntigravityAnnotationEntry>;
  parentByChildSid: Map<string, string>;
  sideQuestionTitleBySid: Map<string, string>;
}

function readAntigravityAnnotationsIndex(homeDir: string): AntigravityAnnotationsIndex {
  const bySid = new Map<string, AntigravityAnnotationEntry>();
  const parentByChildSid = new Map<string, string>();
  const sideQuestionTitleBySid = new Map<string, string>();
  const annDir = path.join(homeDir, '.gemini', 'antigravity', 'annotations');
  if (!fs.existsSync(annDir)) {
    return { bySid, parentByChildSid, sideQuestionTitleBySid };
  }
  let files: string[] = [];
  try {
    files = fs.readdirSync(annDir);
  } catch {
    return { bySid, parentByChildSid, sideQuestionTitleBySid };
  }
  for (const file of files) {
    if (!file.endsWith('.pbtxt')) continue;
    const sid = file.slice(0, -6).trim();
    if (!sid) continue;
    let raw = '';
    try {
      raw = fs.readFileSync(path.join(annDir, file), 'utf8');
    } catch {
      continue;
    }
    const titleMatch = /(?:^|\s)title\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
    const title = titleMatch && titleMatch[1] ? unescapePbtxtString(titleMatch[1]) : undefined;
    const archived = /\barchived\s*:\s*true\b/.test(raw);
    bySid.set(sid, { ...(title ? { title } : {}), archived });

    const sqIdRe = /\bside_question_cascade_ids\s*:\s*"([a-zA-Z0-9_-]{4,80})"/g;
    let idMatch: RegExpExecArray | null;
    while ((idMatch = sqIdRe.exec(raw)) !== null) {
      const childSid = idMatch[1].trim();
      if (childSid && childSid !== sid && !parentByChildSid.has(childSid)) {
        parentByChildSid.set(childSid, sid);
      }
    }

    const sqTitleRe = /\bside_question_titles\s*:\s*\{\s*key\s*:\s*"([a-zA-Z0-9_-]{4,80})"\s+value\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
    let sqTitleMatch: RegExpExecArray | null;
    while ((sqTitleMatch = sqTitleRe.exec(raw)) !== null) {
      const childSid = sqTitleMatch[1].trim();
      const childTitle = unescapePbtxtString(sqTitleMatch[2]);
      if (childSid && childTitle && !sideQuestionTitleBySid.has(childSid)) {
        sideQuestionTitleBySid.set(childSid, childTitle);
      }
    }
  }
  return { bySid, parentByChildSid, sideQuestionTitleBySid };
}

function resolveAntigravityEffectiveArchived(
  sid: string,
  annIndex: AntigravityAnnotationsIndex,
  parentByChild: Map<string, string>,
  dbArchivedBySid: Map<string, boolean>
): boolean {
  const isSelfArchived = (targetSid: string): boolean => {
    const ann = annIndex.bySid.get(targetSid);
    if (ann) return ann.archived;
    return dbArchivedBySid.get(targetSid) === true;
  };
  if (isSelfArchived(sid)) return true;
  const visited = new Set<string>([sid]);
  let cur = parentByChild.get(sid) || '';
  for (let hop = 0; hop < 4 && cur && !visited.has(cur); hop += 1) {
    visited.add(cur);
    if (isSelfArchived(cur)) return true;
    cur = parentByChild.get(cur) || '';
  }
  return false;
}

function readAntigravitySessionName(homeDir: string, sid: string): string {
  const cleanSid = (sid || '').trim();
  if (!cleanSid) return '';
  const pbtxtPath = path.join(homeDir, '.gemini', 'antigravity', 'annotations', `${cleanSid}.pbtxt`);
  try {
    if (!fs.existsSync(pbtxtPath)) return '';
    const raw = fs.readFileSync(pbtxtPath, 'utf8');
    const m = /(?:^|\s)title\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
    if (!m || !m[1]) return '';
    return unescapePbtxtString(m[1]);
  } catch {
    return '';
  }
}

function queryAntigravityDbRows(dbPath: string, sql: string): Array<Record<string, unknown>> {
  if (!fs.existsSync(dbPath)) return [];
  const runSqlite = (target: string, extraArgs: string[]): Array<Record<string, unknown>> | null => {
    try {
      const out = execFileSync('sqlite3', [...extraArgs, '-json', target, sql], {
        encoding: 'utf8',
        timeout: 3000,
        maxBuffer: 8 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim();
      if (!out) return [];
      const rows = JSON.parse(out) as unknown;
      return Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [];
    } catch {
      return null;
    }
  };
  const primary = runSqlite(dbPath, ['-readonly']);
  if (primary !== null) return primary;
  const encodedPath = encodeURI(dbPath.replace(/\\/g, '/'));
  const immutableUri = `file://${encodedPath.startsWith('/') ? '' : '/'}${encodedPath}?immutable=1`;
  return runSqlite(immutableUri, []) || [];
}

function decodeWorkspaceUriOrPath(raw: string, homeDir: string): string {
  const trimmed = String(raw || '').trim().replace(/^['"]|['"]$/g, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('file://')) {
    try {
      const u = new URL(trimmed);
      let p = decodeURIComponent(u.pathname || '');
      if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(p)) {
        p = p.slice(1);
      }
      return expandSessionScanDir(p, homeDir);
    } catch {
      const stripped = trimmed.replace(/^file:\/\//i, '');
      try {
        return expandSessionScanDir(decodeURIComponent(stripped), homeDir);
      } catch {
        return expandSessionScanDir(stripped, homeDir);
      }
    }
  }
  return expandSessionScanDir(trimmed, homeDir);
}

function parseAntigravityWorkspaceUris(raw: unknown, homeDir: string): string[] {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return [];
  const candidates: string[] = [];
  let parsedAsArray = false;
  if (text.startsWith('[')) {
    try {
      const arr = JSON.parse(text) as unknown;
      if (Array.isArray(arr)) {
        parsedAsArray = true;
        for (const item of arr) {
          if (typeof item === 'string' && item.trim()) candidates.push(item.trim());
        }
      }
    } catch {
      // fallback below
    }
  }
  // 合法的空数组（如 '[]'）不能被回退逻辑误当成一个名为 "[]" 的路径。
  if (!parsedAsArray && candidates.length === 0) {
    for (const part of text.split(/[\r\n,]+/)) {
      const s = part.trim();
      if (s) candidates.push(s);
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of candidates) {
    const resolved = decodeWorkspaceUriOrPath(c, homeDir);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  }
  return out;
}

function extractAntigravityTranscriptWorkspaces(head: string, homeDir: string): string[] {
  if (!head) return [];
  const wsBlockMatch = /Active Workspaces:\s*([\s\S]*?)(?:\n[A-Z][a-zA-Z ]+:|<\/user_information>)/i.exec(head);
  const wsText = wsBlockMatch ? wsBlockMatch[1] : '';
  if (!wsText) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of wsText.split(/\r?\n/)) {
    const cleaned = line.replace(/^\s*[-*]\s*/, '').trim();
    if (!cleaned || (!cleaned.startsWith('/') && !cleaned.startsWith('file://') && !cleaned.startsWith('~') && !/^[a-zA-Z]:[\\/]/.test(cleaned))) {
      continue;
    }
    const resolved = decodeWorkspaceUriOrPath(cleaned, homeDir);
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  }
  return out;
}

interface AntigravityDbMetaEntry {
  title?: string;
  lastActiveAtMs?: number;
  clientRunState?: 'running' | 'idle';
  clientArchived?: boolean;
  /** 主对话里的「侧边提问」：不是独立对话，不应作为管理对象导入 */
  isSideChat?: boolean;
}

function normalizeAgyMetaSids(sids: string[]): string[] {
  return Array.from(
    new Set(
      (sids || [])
        .map((s) => (s || '').trim())
        .filter((s) => /^[a-zA-Z0-9_-]{4,80}$/.test(s))
    )
  );
}

function buildAntigravityDbMetaEntries(args: {
  cleanSids: string[];
  annIndex: AntigravityAnnotationsIndex;
  parentByChild: Map<string, string>;
  sideChatSids: Set<string>;
  dbRowBySid: Map<string, Record<string, unknown>>;
  dbArchivedBySid: Map<string, boolean>;
}): Map<string, AntigravityDbMetaEntry> {
  const { cleanSids, annIndex, parentByChild, sideChatSids, dbRowBySid, dbArchivedBySid } = args;
  const result = new Map<string, AntigravityDbMetaEntry>();
  for (const cid of cleanSids) {
    const row = dbRowBySid.get(cid);
    const ann = annIndex.bySid.get(cid);
    const sqTitle = annIndex.sideQuestionTitleBySid.get(cid);
    const hasParent = parentByChild.has(cid);
    const hasFtsArchived = dbArchivedBySid.get(cid) === true;
    if (!row && !ann && !sqTitle && !hasParent && !hasFtsArchived) continue;

    const dbTitle = row && typeof row.title === 'string' && row.title.trim() ? row.title.trim() : undefined;
    const title = ann?.title || sqTitle || dbTitle;
    const parsedTime = row && typeof row.last_modified_time === 'string' ? Date.parse(row.last_modified_time) : NaN;
    const lastActiveAtMs = Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : undefined;
    const rawStatus = row && typeof row.status === 'string' ? row.status : '';
    const clientRunState: 'running' | 'idle' | undefined =
      rawStatus.includes('RUNNING') ? 'running' : (rawStatus.includes('IDLE') ? 'idle' : undefined);
    const clientArchived = resolveAntigravityEffectiveArchived(cid, annIndex, parentByChild, dbArchivedBySid);

    result.set(cid, {
      ...(title ? { title } : {}),
      ...(lastActiveAtMs ? { lastActiveAtMs } : {}),
      ...(clientRunState ? { clientRunState } : {}),
      clientArchived,
      ...(sideChatSids.has(cid) ? { isSideChat: true } : {})
    });
  }
  return result;
}

function readAntigravityDbMetaBatch(homeDir: string, sids: string[]): Map<string, AntigravityDbMetaEntry> {
  const cleanSids = normalizeAgyMetaSids(sids);
  if (cleanSids.length === 0) return new Map<string, AntigravityDbMetaEntry>();
  const annIndex = readAntigravityAnnotationsIndex(homeDir);
  const parentByChild = new Map<string, string>(annIndex.parentByChildSid);
  const sideChatSids = new Set<string>(annIndex.parentByChildSid.keys());
  const dbPath = path.join(homeDir, '.gemini', 'antigravity', 'conversation_summaries.db');

  // Collect parent links from conversation_parents (if table exists) and expand query set with ancestors
  if (fs.existsSync(dbPath)) {
    const childInClause = cleanSids.map((s) => `'${s}'`).join(', ');
    const parentRows = queryAntigravityDbRows(
      dbPath,
      `SELECT conversation_id, parent_id FROM conversation_parents WHERE conversation_id IN (${childInClause});`
    );
    for (const pr of parentRows) {
      const cid = typeof pr.conversation_id === 'string' ? pr.conversation_id.trim() : '';
      const pid = typeof pr.parent_id === 'string' ? pr.parent_id.trim() : '';
      if (cid) sideChatSids.add(cid);
      if (cid && pid && /^[a-zA-Z0-9_-]{4,80}$/.test(pid) && !parentByChild.has(cid)) {
        parentByChild.set(cid, pid);
      }
    }
  }

  const allQuerySids = new Set<string>(cleanSids);
  for (const sid of cleanSids) {
    let cur = parentByChild.get(sid) || '';
    for (let hop = 0; hop < 4 && cur && !allQuerySids.has(cur); hop += 1) {
      if (/^[a-zA-Z0-9_-]{4,80}$/.test(cur)) allQuerySids.add(cur);
      cur = parentByChild.get(cur) || '';
    }
  }

  const dbRowBySid = new Map<string, Record<string, unknown>>();
  const dbArchivedBySid = new Map<string, boolean>();
  if (fs.existsSync(dbPath)) {
    const allInClause = Array.from(allQuerySids).map((s) => `'${s}'`).join(', ');
    const summarySql =
      `SELECT s.conversation_id, s.title, s.last_modified_time, s.status, s.parent_conversation_id, ` +
      `COALESCE((SELECT MAX(f.archived) FROM conversations_fts f WHERE f.conversation_id = s.conversation_id), 0) AS archived ` +
      `FROM conversation_summaries s WHERE s.conversation_id IN (${allInClause});`;
    for (const row of queryAntigravityDbRows(dbPath, summarySql)) {
      const cid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!cid) continue;
      dbRowBySid.set(cid, row);
      const pid = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      if (pid && !parentByChild.has(cid)) {
        parentByChild.set(cid, pid);
      }
      if (row.archived === 1 || row.archived === '1' || row.archived === true) {
        dbArchivedBySid.set(cid, true);
      }
    }
    const ftsSql =
      `SELECT conversation_id, MAX(archived) AS archived FROM conversations_fts ` +
      `WHERE conversation_id IN (${allInClause}) GROUP BY conversation_id;`;
    for (const fRow of queryAntigravityDbRows(dbPath, ftsSql)) {
      const cid = typeof fRow.conversation_id === 'string' ? fRow.conversation_id.trim() : '';
      if (!cid) continue;
      if (fRow.archived === 1 || fRow.archived === '1' || fRow.archived === true) {
        dbArchivedBySid.set(cid, true);
      }
    }
  }

  return buildAntigravityDbMetaEntries({ cleanSids, annIndex, parentByChild, sideChatSids, dbRowBySid, dbArchivedBySid });
}

function runSqliteAsync(target: string, extraArgs: string[], sql: string): Promise<Array<Record<string, unknown>> | null> {
  return new Promise((resolve) => {
    try {
      execFile(
        'sqlite3',
        [...extraArgs, '-json', target, sql],
        { encoding: 'utf8', timeout: 3000, maxBuffer: 8 * 1024 * 1024 },
        (err, stdout) => {
          if (err) {
            resolve(null);
            return;
          }
          const out = String(stdout || '').trim();
          if (!out) {
            resolve([]);
            return;
          }
          try {
            const rows = JSON.parse(out) as unknown;
            resolve(Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : []);
          } catch {
            resolve([]);
          }
        }
      );
    } catch {
      resolve(null);
    }
  });
}

async function queryAntigravityDbRowsAsync(dbPath: string, sql: string): Promise<Array<Record<string, unknown>>> {
  if (!fs.existsSync(dbPath)) return [];
  const primary = await runSqliteAsync(dbPath, ['-readonly'], sql);
  if (primary !== null) return primary;
  const encodedPath = encodeURI(dbPath.replace(/\\/g, '/'));
  const immutableUri = `file://${encodedPath.startsWith('/') ? '' : '/'}${encodedPath}?immutable=1`;
  return (await runSqliteAsync(immutableUri, [], sql)) || [];
}

const AGY_META_CACHE_TTL_MS = 3000;
const agyAnnotationsIndexCache = new Map<string, { at: number; dirSig: string; value: AntigravityAnnotationsIndex }>();
const agyDbMetaBatchCache = new Map<string, { at: number; value: Map<string, AntigravityDbMetaEntry> }>();

function readAntigravityAnnotationsIndexCached(homeDir: string): AntigravityAnnotationsIndex {
  const annDir = path.join(homeDir, '.gemini', 'antigravity', 'annotations');
  let dirSig = 'missing';
  try {
    const st = fs.statSync(annDir);
    dirSig = `${st.mtimeMs}:${st.size}`;
  } catch {
    agyAnnotationsIndexCache.delete(annDir);
    return readAntigravityAnnotationsIndex(homeDir);
  }
  const cached = agyAnnotationsIndexCache.get(annDir);
  if (cached && cached.dirSig === dirSig && Date.now() - cached.at < AGY_META_CACHE_TTL_MS) {
    return cached.value;
  }
  const value = readAntigravityAnnotationsIndex(homeDir);
  agyAnnotationsIndexCache.set(annDir, { at: Date.now(), dirSig, value });
  return value;
}

async function readAntigravityDbMetaBatchAsync(homeDir: string, sids: string[]): Promise<Map<string, AntigravityDbMetaEntry>> {
  const cleanSids = normalizeAgyMetaSids(sids);
  if (cleanSids.length === 0) return new Map<string, AntigravityDbMetaEntry>();
  const dbPath = path.join(homeDir, '.gemini', 'antigravity', 'conversation_summaries.db');
  let dbSig = 'missing';
  try {
    const st = fs.statSync(dbPath);
    dbSig = `${st.mtimeMs}:${st.size}:${st.ino}`;
  } catch {
    // missing db
  }
  const cacheKey = homeDir + '|' + dbSig + '|' + cleanSids.slice().sort().join(',');
  const cached = agyDbMetaBatchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < AGY_META_CACHE_TTL_MS) {
    return new Map(cached.value);
  }
  const annIndex = readAntigravityAnnotationsIndexCached(homeDir);
  const parentByChild = new Map<string, string>(annIndex.parentByChildSid);
  const sideChatSids = new Set<string>(annIndex.parentByChildSid.keys());
  const dbExists = fs.existsSync(dbPath);

  if (dbExists) {
    const childInClause = cleanSids.map((s) => `'${s}'`).join(', ');
    const parentRows = await queryAntigravityDbRowsAsync(
      dbPath,
      `SELECT conversation_id, parent_id FROM conversation_parents WHERE conversation_id IN (${childInClause});`
    );
    for (const pr of parentRows) {
      const cid = typeof pr.conversation_id === 'string' ? pr.conversation_id.trim() : '';
      const pid = typeof pr.parent_id === 'string' ? pr.parent_id.trim() : '';
      if (cid) sideChatSids.add(cid);
      if (cid && pid && /^[a-zA-Z0-9_-]{4,80}$/.test(pid) && !parentByChild.has(cid)) {
        parentByChild.set(cid, pid);
      }
    }
  }

  const allQuerySids = new Set<string>(cleanSids);
  for (const sid of cleanSids) {
    let cur = parentByChild.get(sid) || '';
    for (let hop = 0; hop < 4 && cur && !allQuerySids.has(cur); hop += 1) {
      if (/^[a-zA-Z0-9_-]{4,80}$/.test(cur)) allQuerySids.add(cur);
      cur = parentByChild.get(cur) || '';
    }
  }

  const dbRowBySid = new Map<string, Record<string, unknown>>();
  const dbArchivedBySid = new Map<string, boolean>();
  if (dbExists) {
    const allInClause = Array.from(allQuerySids).map((s) => `'${s}'`).join(', ');
    const summarySql =
      `SELECT s.conversation_id, s.title, s.last_modified_time, s.status, s.parent_conversation_id, ` +
      `COALESCE((SELECT MAX(f.archived) FROM conversations_fts f WHERE f.conversation_id = s.conversation_id), 0) AS archived ` +
      `FROM conversation_summaries s WHERE s.conversation_id IN (${allInClause});`;
    const summaryRows = await queryAntigravityDbRowsAsync(dbPath, summarySql);
    for (const row of summaryRows) {
      const cid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!cid) continue;
      dbRowBySid.set(cid, row);
      const pid = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      if (pid && !parentByChild.has(cid)) {
        parentByChild.set(cid, pid);
      }
      if (row.archived === 1 || row.archived === '1' || row.archived === true) {
        dbArchivedBySid.set(cid, true);
      }
    }
    const ftsSql =
      `SELECT conversation_id, MAX(archived) AS archived FROM conversations_fts ` +
      `WHERE conversation_id IN (${allInClause}) GROUP BY conversation_id;`;
    const ftsRows = await queryAntigravityDbRowsAsync(dbPath, ftsSql);
    for (const fRow of ftsRows) {
      const cid = typeof fRow.conversation_id === 'string' ? fRow.conversation_id.trim() : '';
      if (!cid) continue;
      if (fRow.archived === 1 || fRow.archived === '1' || fRow.archived === true) {
        dbArchivedBySid.set(cid, true);
      }
    }
  }

  const result = buildAntigravityDbMetaEntries({ cleanSids, annIndex, parentByChild, sideChatSids, dbRowBySid, dbArchivedBySid });
  agyDbMetaBatchCache.set(cacheKey, { at: Date.now(), value: new Map(result) });
  if (agyDbMetaBatchCache.size > 64) {
    const firstKey = agyDbMetaBatchCache.keys().next().value;
    if (firstKey) agyDbMetaBatchCache.delete(firstKey);
  }
  return result;
}

function readAntigravityDbMeta(homeDir: string, sid: string): AntigravityDbMetaEntry | null {
  const cleanSid = (sid || '').trim();
  if (!cleanSid) return null;
  const batch = readAntigravityDbMetaBatch(homeDir, [cleanSid]);
  return batch.get(cleanSid) || null;
}

const parsedLogFileCache = new Map<string, { mtimeMs: number; size: number; parsed: ParsedDialogLog }>();

export function parseDialogLogFileCached(filePath: string, hintTool?: string): ParsedDialogLog {
  const stat = fs.statSync(filePath);
  const cacheKey = `${filePath}|${hintTool || ''}`;
  const cached = parsedLogFileCache.get(cacheKey);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.parsed;
  }
  const parsed = parseDialogLogFile(filePath, hintTool);
  if (parsedLogFileCache.size >= 64) {
    const firstKey = parsedLogFileCache.keys().next().value;
    if (firstKey) parsedLogFileCache.delete(firstKey);
  }
  parsedLogFileCache.set(cacheKey, { mtimeMs: stat.mtimeMs, size: stat.size, parsed });
  return parsed;
}

export interface SidebarDialogLiveMeta {
  dialogId: string;
  found: boolean;
  sessionName?: string;
  lastActiveAtMs?: number;
  clientRunState?: 'running' | 'idle';
  clientArchived?: boolean;
  /** 该 Session 其实是 Antigravity 主对话里的「侧边提问」（不是独立对话） */
  isSideChat?: boolean;
  unsyncedPromptCount?: number;
  /** 原对话日志中最近一条用户指令（单行摘要，供左栏 Session 收起态快速对应） */
  lastUserPrompt?: string;
  nodeReplyTimes?: Record<string, number>;
  /** 最近一次主模型调用的真实上下文窗口 token 总量（input + cache_read） */
  contextTokens?: number;
  /** 本地日志累计的后台真实步数（含工具调用/模型思考等） */
  backendStepCount?: number;
  /** 按确定性阈值分级的上下文负载水位 */
  contextLoadLevel?: ContextLoadLevel;
  /** 最近一次主模型调用的真实缓存命中率（0~1） */
  lastCacheHitRatio?: number;
}

/**
 * 批量读取左栏各个 Session 的客户端活跃状态、未补录指令数，以及每条需求节点在原对话中对应的最近 AI 回复时间。
 * 对 Antigravity 数据库采用单次批量查询，并对未变更的 .jsonl 日志文件按 mtime/size 缓存，保证左栏刷新零卡顿。
 */
interface SidebarLiveMetaDialogInput {
  dialogId: string;
  sessionId?: string;
  aiTool?: string;
  logFilePath?: string;
  nodes: Array<{ id: string; promptText: string; title?: string }>;
}

interface SidebarLiveMetaOptions {
  dialogs: SidebarLiveMetaDialogInput[];
  homeDir?: string;
}

interface ResolvedSidebarLiveMetaDialog extends SidebarLiveMetaDialogInput {
  sid: string;
  matchedTool: string;
  resolvedPath: string;
  normPath: string;
  isAgy: boolean;
  isCodex: boolean;
  isOtherExplicitTool: boolean;
}

function prepareSidebarLiveMetaInputs(opts: SidebarLiveMetaOptions): {
  homeDir: string;
  resolvedList: ResolvedSidebarLiveMetaDialog[];
  agySids: string[];
} | null {
  const homeDir = opts.homeDir || os.homedir();
  const list = Array.isArray(opts.dialogs) ? opts.dialogs : [];
  if (list.length === 0) return null;

  const resolvedList: ResolvedSidebarLiveMetaDialog[] = list.map((d) => {
    const sid = (d.sessionId || '').trim();
    const rawAiTool = (d.aiTool || '').trim();
    let resolvedPath = (d.logFilePath || '').trim();
    let matchedTool = rawAiTool;
    if ((!resolvedPath || !fs.existsSync(resolvedPath)) && sid) {
      const agyCandidate = pickExistingAgyTranscriptFile(
        path.join(homeDir, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs')
      );
      if (agyCandidate) {
        resolvedPath = agyCandidate;
        if (!matchedTool) matchedTool = 'Antigravity';
      }
    }
    const lowerTool = (matchedTool || '').toLowerCase();
    const normPath = resolvedPath ? path.normalize(resolvedPath) : '';
    const isAgy =
      lowerTool.includes('antigravity') ||
      lowerTool.includes('agy') ||
      normPath.includes(`${path.sep}.gemini${path.sep}antigravity${path.sep}`);
    const isCodex =
      lowerTool.includes('codex') ||
      normPath.includes(`${path.sep}.codex${path.sep}`);
    const isOtherExplicitTool =
      isCodex ||
      lowerTool.includes('claude') ||
      lowerTool.includes('gemini') ||
      lowerTool.includes('cursor');
    return { ...d, sid, matchedTool, resolvedPath, normPath, isAgy, isCodex, isOtherExplicitTool };
  });

  const agySids = resolvedList
    .filter((d) => d.sid && (d.isAgy || (!d.isOtherExplicitTool && !d.normPath)))
    .map((d) => d.sid);
  return { homeDir, resolvedList, agySids };
}

function finalizeSidebarLiveMeta(
  resolvedList: ResolvedSidebarLiveMetaDialog[],
  agyDbMap: Map<string, AntigravityDbMetaEntry>
): Record<string, SidebarDialogLiveMeta> {
  const out: Record<string, SidebarDialogLiveMeta> = {};

  const parseTimestampMs = (raw?: string): number | undefined => {
    if (!raw) return undefined;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) && ms > 0 ? ms : undefined;
  };

  for (const d of resolvedList) {
    let found = Boolean(d.resolvedPath && fs.existsSync(d.resolvedPath));
    let sessionName: string | undefined;
    let lastActiveAtMs: number | undefined;
    let clientRunState: 'running' | 'idle' | undefined;
    let clientArchived: boolean | undefined;
    let isSideChat = false;

    if (found && d.resolvedPath) {
      try {
        const st = fs.statSync(d.resolvedPath);
        if (st.mtimeMs > 0) lastActiveAtMs = st.mtimeMs;
      } catch {
        // ignore stat failure
      }
    }

    if ((d.isAgy || !d.isOtherExplicitTool) && d.sid) {
      const dbMeta = agyDbMap.get(d.sid);
      if (dbMeta) {
        found = true;
        if (dbMeta.title) sessionName = dbMeta.title;
        if (dbMeta.lastActiveAtMs) lastActiveAtMs = dbMeta.lastActiveAtMs;
        if (dbMeta.clientRunState) clientRunState = dbMeta.clientRunState;
        if (dbMeta.clientArchived !== undefined) clientArchived = dbMeta.clientArchived;
        if (dbMeta.isSideChat) isSideChat = true;
      }
    } else if (d.isCodex && d.normPath) {
      clientArchived = d.normPath.includes(`${path.sep}archived_sessions${path.sep}`);
    }

    let unsyncedPromptCount: number | undefined;
    let lastUserPrompt: string | undefined;
    let contextTokens: number | undefined;
    let backendStepCount: number | undefined;
    let lastCacheHitRatio: number | undefined;
    const nodeReplyTimes: Record<string, number> = {};

    if (found && d.resolvedPath && fs.existsSync(d.resolvedPath)) {
      try {
        const parsed = parseDialogLogFileCached(d.resolvedPath, d.matchedTool || undefined);
        contextTokens = parsed.contextTokens;
        backendStepCount = parsed.backendStepCount;
        lastCacheHitRatio = parsed.lastCacheHitRatio;
        const extracted = extractSyncableUserPromptsFromLog(
          parsed,
          d.nodes.map((n) => ({ id: n.id, promptText: n.promptText || '' }))
        );
        unsyncedPromptCount = extracted.filter((x) => !x.alreadyExists).length;
        if (extracted.length > 0) {
          const rawLatest = String(extracted[extracted.length - 1]?.promptText || '').trim();
          if (rawLatest) {
            const singleLine = rawLatest
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean)
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim();
            if (singleLine) {
              lastUserPrompt = singleLine.length > 120 ? `${singleLine.slice(0, 120)}…` : singleLine;
            }
          }
        }

        const turns = parsed.turns || [];
        if (turns.length > 0 && d.nodes.length > 0) {
          const matchedPositions = matchNodeTurnPositions(
            turns,
            d.nodes.map((n) => ({ promptText: n.promptText || '', currentTitle: n.title || '' }))
          );
          const matchedSet = new Set(matchedPositions.filter((p) => p >= 0));
          d.nodes.forEach((node, idx) => {
            const pos = matchedPositions[idx];
            if (pos < 0) return;
            let replyTs = parseTimestampMs(turns[pos]?.timestamp);
            let nextUserPos = turns.length;
            for (let j = pos + 1; j < turns.length; j += 1) {
              if (turns[j]?.role === 'assistant') {
                const aTs = parseTimestampMs(turns[j].timestamp);
                if (aTs) replyTs = aTs;
              } else if (turns[j]?.role === 'user') {
                nextUserPos = j;
                break;
              }
            }
            // Include follow-up trivial confirmation rounds not represented as separate nodes
            let cursor = nextUserPos;
            while (cursor < turns.length && !matchedSet.has(cursor)) {
              const uTurn = turns[cursor];
              if (!uTurn || uTurn.role !== 'user') break;
              const { promptText: uPrompt, attachmentPaths: uAtts } = extractAttachmentPathsFromText(
                stripSystemNoiseFromUserTurn(uTurn.text || '')
              );
              const uHasAtts =
                uAtts.length > 0 ||
                Boolean(uTurn.attachmentPaths?.length) ||
                Boolean(uTurn.inlineAttachments?.length);
              if (!isTrivialShortUserReply(uPrompt, uHasAtts)) break;
              let nextU = turns.length;
              for (let k = cursor + 1; k < turns.length; k += 1) {
                if (turns[k]?.role === 'assistant') {
                  const aTs = parseTimestampMs(turns[k].timestamp);
                  if (aTs) replyTs = aTs;
                } else if (turns[k]?.role === 'user') {
                  nextU = k;
                  break;
                }
              }
              cursor = nextU;
            }
            if (replyTs) {
              nodeReplyTimes[node.id] = replyTs;
            }
          });
        }
      } catch {
        // ignore parse failure
      }
    }

    out[d.dialogId] = {
      dialogId: d.dialogId,
      found,
      ...(sessionName ? { sessionName } : {}),
      ...(lastActiveAtMs ? { lastActiveAtMs } : {}),
      ...(clientRunState ? { clientRunState } : {}),
      ...(clientArchived !== undefined ? { clientArchived } : {}),
      ...(isSideChat ? { isSideChat: true } : {}),
      ...(unsyncedPromptCount !== undefined ? { unsyncedPromptCount } : {}),
      ...(lastUserPrompt ? { lastUserPrompt } : {}),
      ...(Object.keys(nodeReplyTimes).length > 0 ? { nodeReplyTimes } : {}),
      ...(contextTokens ? { contextTokens } : {}),
      ...(backendStepCount ? { backendStepCount } : {}),
      ...(classifyContextLoadLevel(contextTokens) ? { contextLoadLevel: classifyContextLoadLevel(contextTokens) } : {}),
      ...(lastCacheHitRatio !== undefined ? { lastCacheHitRatio } : {})
    };
  }

  return out;
}

export function readSidebarDialogsLiveMeta(opts: SidebarLiveMetaOptions): Record<string, SidebarDialogLiveMeta> {
  const prep = prepareSidebarLiveMetaInputs(opts);
  if (!prep) return {};
  const agyDbMap = readAntigravityDbMetaBatch(prep.homeDir, prep.agySids);
  return finalizeSidebarLiveMeta(prep.resolvedList, agyDbMap);
}

export async function readSidebarDialogsLiveMetaAsync(opts: SidebarLiveMetaOptions): Promise<Record<string, SidebarDialogLiveMeta>> {
  const prep = prepareSidebarLiveMetaInputs(opts);
  if (!prep) return {};
  const agyDbMap = await readAntigravityDbMetaBatchAsync(prep.homeDir, prep.agySids);
  return finalizeSidebarLiveMeta(prep.resolvedList, agyDbMap);
}

export function readClientSessionLiveStatus(opts: {
  sessionId?: string;
  aiTool?: string;
  logFilePath?: string;
  existingPromptTexts?: string[];
  homeDir?: string;
}): ClientSessionLiveStatus {
  const homeDir = opts.homeDir || os.homedir();
  const sid = (opts.sessionId || '').trim();
  const rawAiTool = (opts.aiTool || '').trim();
  let resolvedPath = (opts.logFilePath || '').trim();
  let matchedTool = rawAiTool;

  if ((!resolvedPath || !fs.existsSync(resolvedPath)) && sid) {
    const agyCandidate = pickExistingAgyTranscriptFile(
      path.join(homeDir, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs')
    );
    if (agyCandidate) {
      resolvedPath = agyCandidate;
      if (!matchedTool) matchedTool = 'Antigravity';
    }
  }

  const lowerTool = (matchedTool || '').toLowerCase();
  const normPath = resolvedPath ? path.normalize(resolvedPath) : '';
  const isAgy =
    lowerTool.includes('antigravity') ||
    lowerTool.includes('agy') ||
    normPath.includes(`${path.sep}.gemini${path.sep}antigravity${path.sep}`);
  const isCodex =
    lowerTool.includes('codex') ||
    normPath.includes(`${path.sep}.codex${path.sep}`);

  let sessionName: string | undefined;
  let lastActiveAtMs: number | undefined;
  let clientRunState: 'running' | 'idle' | undefined;
  let clientArchived: boolean | undefined;
  let found = Boolean(resolvedPath && fs.existsSync(resolvedPath));

  if (found && resolvedPath) {
    try {
      const st = fs.statSync(resolvedPath);
      if (st.mtimeMs > 0) lastActiveAtMs = st.mtimeMs;
    } catch {
      // ignore stat failure
    }
  }

  if (isAgy && sid) {
    const pbTitle = readAntigravitySessionName(homeDir, sid);
    if (pbTitle) sessionName = pbTitle;
    const dbMeta = readAntigravityDbMeta(homeDir, sid);
    if (dbMeta) {
      found = true;
      if (!sessionName && dbMeta.title) sessionName = dbMeta.title;
      if (dbMeta.lastActiveAtMs) lastActiveAtMs = dbMeta.lastActiveAtMs;
      if (dbMeta.clientRunState) clientRunState = dbMeta.clientRunState;
      if (dbMeta.clientArchived !== undefined) clientArchived = dbMeta.clientArchived;
    }
  } else if (isCodex && normPath) {
    clientArchived = normPath.includes(`${path.sep}archived_sessions${path.sep}`);
  }

  let unsyncedPromptCount: number | undefined;
  let contextTokens: number | undefined;
  let backendStepCount: number | undefined;
  let lastCacheHitRatio: number | undefined;
  if (found && resolvedPath && fs.existsSync(resolvedPath)) {
    try {
      const parsed = parseDialogLogFileCached(resolvedPath, matchedTool || undefined);
      contextTokens = parsed.contextTokens;
      backendStepCount = parsed.backendStepCount;
      lastCacheHitRatio = parsed.lastCacheHitRatio;
      const extracted = extractSyncableUserPromptsFromLog(parsed, opts.existingPromptTexts || []);
      unsyncedPromptCount = extracted.filter((x) => !x.alreadyExists).length;
    } catch {
      // ignore parse failure
    }
  }

  const contextLoadLevel = classifyContextLoadLevel(contextTokens);
  return {
    sessionId: sid,
    aiTool: matchedTool || (isAgy ? 'Antigravity' : isCodex ? 'Codex' : ''),
    found,
    ...(sessionName ? { sessionName } : {}),
    ...(lastActiveAtMs ? { lastActiveAtMs } : {}),
    ...(clientRunState ? { clientRunState } : {}),
    ...(clientArchived !== undefined ? { clientArchived } : {}),
    ...(unsyncedPromptCount !== undefined ? { unsyncedPromptCount } : {}),
    ...(resolvedPath && fs.existsSync(resolvedPath) ? { logFilePath: resolvedPath } : {}),
    ...(contextTokens ? { contextTokens } : {}),
    ...(backendStepCount ? { backendStepCount } : {}),
    ...(contextLoadLevel ? { contextLoadLevel } : {}),
    ...(lastCacheHitRatio !== undefined ? { lastCacheHitRatio } : {})
  };
}

export async function readClientSessionLiveStatusAsync(opts: {
  sessionId?: string;
  aiTool?: string;
  logFilePath?: string;
  existingPromptTexts?: string[];
  homeDir?: string;
}): Promise<ClientSessionLiveStatus> {
  const homeDir = opts.homeDir || os.homedir();
  const sid = (opts.sessionId || '').trim();
  const rawAiTool = (opts.aiTool || '').trim();
  let resolvedPath = (opts.logFilePath || '').trim();
  let matchedTool = rawAiTool;

  if ((!resolvedPath || !fs.existsSync(resolvedPath)) && sid) {
    const agyCandidate = pickExistingAgyTranscriptFile(
      path.join(homeDir, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs')
    );
    if (agyCandidate) {
      resolvedPath = agyCandidate;
      if (!matchedTool) matchedTool = 'Antigravity';
    }
  }

  const lowerTool = (matchedTool || '').toLowerCase();
  const normPath = resolvedPath ? path.normalize(resolvedPath) : '';
  const isAgy =
    lowerTool.includes('antigravity') ||
    lowerTool.includes('agy') ||
    normPath.includes(`${path.sep}.gemini${path.sep}antigravity${path.sep}`);
  const isCodex =
    lowerTool.includes('codex') ||
    normPath.includes(`${path.sep}.codex${path.sep}`);

  let sessionName: string | undefined;
  let lastActiveAtMs: number | undefined;
  let clientRunState: 'running' | 'idle' | undefined;
  let clientArchived: boolean | undefined;
  let found = Boolean(resolvedPath && fs.existsSync(resolvedPath));

  if (found && resolvedPath) {
    try {
      const st = fs.statSync(resolvedPath);
      if (st.mtimeMs > 0) lastActiveAtMs = st.mtimeMs;
    } catch {
      // ignore stat failure
    }
  }

  if (isAgy && sid) {
    const pbTitle = readAntigravitySessionName(homeDir, sid);
    if (pbTitle) sessionName = pbTitle;
    const dbMap = await readAntigravityDbMetaBatchAsync(homeDir, [sid]);
    const dbMeta = dbMap.get(sid) || null;
    if (dbMeta) {
      found = true;
      if (!sessionName && dbMeta.title) sessionName = dbMeta.title;
      if (dbMeta.lastActiveAtMs) lastActiveAtMs = dbMeta.lastActiveAtMs;
      if (dbMeta.clientRunState) clientRunState = dbMeta.clientRunState;
      if (dbMeta.clientArchived !== undefined) clientArchived = dbMeta.clientArchived;
    }
  } else if (isCodex && normPath) {
    clientArchived = normPath.includes(`${path.sep}archived_sessions${path.sep}`);
  }

  let unsyncedPromptCount: number | undefined;
  let contextTokens: number | undefined;
  let backendStepCount: number | undefined;
  let lastCacheHitRatio: number | undefined;
  if (found && resolvedPath && fs.existsSync(resolvedPath)) {
    try {
      const parsed = parseDialogLogFileCached(resolvedPath, matchedTool || undefined);
      contextTokens = parsed.contextTokens;
      backendStepCount = parsed.backendStepCount;
      lastCacheHitRatio = parsed.lastCacheHitRatio;
      const extracted = extractSyncableUserPromptsFromLog(parsed, opts.existingPromptTexts || []);
      unsyncedPromptCount = extracted.filter((x) => !x.alreadyExists).length;
    } catch {
      // ignore parse failure
    }
  }

  const contextLoadLevel = classifyContextLoadLevel(contextTokens);
  return {
    sessionId: sid,
    aiTool: matchedTool || (isAgy ? 'Antigravity' : isCodex ? 'Codex' : ''),
    found,
    ...(sessionName ? { sessionName } : {}),
    ...(lastActiveAtMs ? { lastActiveAtMs } : {}),
    ...(clientRunState ? { clientRunState } : {}),
    ...(clientArchived !== undefined ? { clientArchived } : {}),
    ...(unsyncedPromptCount !== undefined ? { unsyncedPromptCount } : {}),
    ...(resolvedPath && fs.existsSync(resolvedPath) ? { logFilePath: resolvedPath } : {}),
    ...(contextTokens ? { contextTokens } : {}),
    ...(backendStepCount ? { backendStepCount } : {}),
    ...(contextLoadLevel ? { contextLoadLevel } : {}),
    ...(lastCacheHitRatio !== undefined ? { lastCacheHitRatio } : {})
  };
}

/** Antigravity 可能同时存在主程序、CLI、旧版 IDE 与备份等多个数据根，全部只读兼容。 */
export const AGY_DATA_ROOT_NAMES = ['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-backup'] as const;

interface AgyDataRoot {
  rootName: string;
  rootDir: string;
  dbPath: string;
  brainDir: string;
}

function listAgyDataRoots(homeDir: string): AgyDataRoot[] {
  return AGY_DATA_ROOT_NAMES.map((rootName) => {
    const rootDir = path.join(homeDir, '.gemini', rootName);
    return {
      rootName,
      rootDir,
      dbPath: path.join(rootDir, 'conversation_summaries.db'),
      brainDir: path.join(rootDir, 'brain')
    };
  });
}

/** 严格按 project_id 查询时用于拼接 SQL IN 子句，避免本地异常字符破坏查询。 */
function quoteAgySqlLiteral(value: string): string {
  return `'${String(value).replace(/'/g, "''")}'`;
}

const AGY_PROJECT_PLACEHOLDER_IDS = new Set(['outside-of-project', 'default-cli-project']);

/** 只有系统占位名且无项目资源、无真实对话时才隐藏，避免误杀真实项目。 */
const AGY_GENERIC_PLACEHOLDER_NAMES: Record<string, string[]> = {
  'outside-of-project': ['outside of project', 'outside-of-project', '项目外', '项目外对话'],
  'default-cli-project': ['default cli project', 'default-cli-project', '默认 cli 项目', '默认项目', '默认']
};

interface AgyProjectCandidate extends AntigravityProjectInfo {
  configFolderCount: number;
  conversationCount: number;
}

interface AgyDiscoveredProject {
  workspacePaths: string[];
  conversationCount: number;
}

function isMeaningfulAgyProject(candidate: AgyProjectCandidate): boolean {
  if (!AGY_PROJECT_PLACEHOLDER_IDS.has(candidate.id)) return true;
  if (candidate.configFolderCount > 0) return true;
  if (candidate.conversationCount > 0) return true;
  const normalized = String(candidate.name || '').trim().toLowerCase();
  const genericNames = AGY_GENERIC_PLACEHOLDER_NAMES[candidate.id] || [];
  return Boolean(normalized) && !genericNames.includes(normalized);
}

/**
 * 从各 Antigravity 数据根的对话库补充项目归属。
 * CLI 历史项目、配置被清理但对话仍在的项目，只能从 conversation_summaries.project_id 发现。
 */
function discoverAgyProjectsFromDbs(homeDir: string): Map<string, AgyDiscoveredProject> {
  const found = new Map<string, AgyDiscoveredProject>();
  for (const root of listAgyDataRoots(homeDir)) {
    if (!fs.existsSync(root.dbPath)) continue;
    const cols = queryAntigravityDbRows(root.dbPath, `PRAGMA table_info(conversation_summaries);`);
    const hasProjectIdCol = cols.some((c) => String(c.name || '').toLowerCase() === 'project_id');
    if (!hasProjectIdCol) continue;
    const rows = queryAntigravityDbRows(
      root.dbPath,
      `SELECT project_id, workspace_uris, COUNT(*) AS n FROM conversation_summaries WHERE project_id <> '' GROUP BY project_id, workspace_uris;`
    );
    for (const row of rows) {
      const id = typeof row.project_id === 'string' ? row.project_id.trim() : '';
      if (!id) continue;
      let entry = found.get(id);
      if (!entry) {
        entry = { workspacePaths: [], conversationCount: 0 };
        found.set(id, entry);
      }
      entry.conversationCount += Number(row.n) || 0;
      for (const wsPath of parseAntigravityWorkspaceUris(row.workspace_uris, homeDir)) {
        if (!entry.workspacePaths.includes(wsPath)) entry.workspacePaths.push(wsPath);
      }
    }
  }
  return found;
}

/** 没有配置文件可读时，用工作区路径或项目 id 派生一个可读名称。 */
function deriveAgyProjectName(id: string, folderPaths: string[]): string {
  const first = folderPaths.find((p) => Boolean(p));
  if (first) {
    const segs = first.split(/[\\/]/).filter(Boolean);
    const base = (segs[segs.length - 1] || '').trim();
    const parent = (segs[segs.length - 2] || '').trim();
    if (base && !/^\d+$/.test(base)) return base;
    if (parent && base) return `${parent}/${base}`;
    if (base) return base;
  }
  return `Antigravity 项目 ${id.slice(0, 8)}`;
}

function extractAgyResourceFolderUris(resource: unknown): string[] {
  if (!resource || typeof resource !== 'object') return [];
  const rec = resource as Record<string, unknown>;
  const uris: unknown[] = [rec.folderUri];
  const gitFolder = rec.gitFolder;
  if (gitFolder && typeof gitFolder === 'object') {
    uris.push((gitFolder as Record<string, unknown>).folderUri);
  }
  return uris.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
}

/**
 * 只读扫描 Antigravity 项目清单：
 * 1. ~/.gemini/config/projects/*.json（标准项目配置，含名称与挂载文件夹）
 * 2. 各数据根 conversation_summaries.db 的 project_id（补充 CLI 历史项目、配置缺失但对话仍在的项目）
 * 保留纯对话项目（folderPaths 为空、但有真实对话的项目）。
 */
export function listAntigravityProjects(homeDir = os.homedir()): AntigravityProjectInfo[] {
  const projectsDir = path.join(homeDir, '.gemini', 'config', 'projects');
  const merged = new Map<string, AgyProjectCandidate>();

  if (fs.existsSync(projectsDir)) {
    let files: string[] = [];
    try {
      files = fs.readdirSync(projectsDir).filter((f) => f.toLowerCase().endsWith('.json'));
    } catch {
      files = [];
    }
    for (const file of files) {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(projectsDir, file), 'utf8')) as Record<string, unknown>;
        const id =
          (typeof parsed.id === 'string' ? parsed.id.trim() : '') ||
          path.basename(file, path.extname(file));
        if (!id) continue;
        const resources = (parsed.projectResources as Record<string, unknown> | undefined)?.resources;
        const folderPaths: string[] = [];
        if (Array.isArray(resources)) {
          for (const resource of resources) {
            for (const uri of extractAgyResourceFolderUris(resource)) {
              const decoded = decodeWorkspaceUriOrPath(uri, homeDir);
              if (decoded && !folderPaths.includes(decoded)) folderPaths.push(decoded);
            }
          }
        }
        const name =
          (typeof parsed.name === 'string' ? parsed.name.trim() : '') || deriveAgyProjectName(id, folderPaths);
        merged.set(id, {
          id,
          name,
          folderPaths,
          configFolderCount: folderPaths.length,
          conversationCount: 0
        });
      } catch {
        // 单个项目文件损坏时跳过，不影响其它项目
      }
    }
  }

  for (const [id, discovered] of discoverAgyProjectsFromDbs(homeDir)) {
    const existing = merged.get(id);
    if (existing) {
      for (const folderPath of discovered.workspacePaths) {
        if (!existing.folderPaths.includes(folderPath)) existing.folderPaths.push(folderPath);
      }
      existing.conversationCount += discovered.conversationCount;
      continue;
    }
    const folderPaths = discovered.workspacePaths.slice();
    merged.set(id, {
      id,
      name: deriveAgyProjectName(id, folderPaths),
      folderPaths,
      configFolderCount: 0,
      conversationCount: discovered.conversationCount,
      discoveredOnly: true
    });
  }

  const out: AntigravityProjectInfo[] = [];
  for (const candidate of merged.values()) {
    if (!isMeaningfulAgyProject(candidate)) continue;
    out.push({
      id: candidate.id,
      name: candidate.name,
      folderPaths: candidate.folderPaths,
      ...(candidate.discoveredOnly ? { discoveredOnly: true } : {}),
      ...(candidate.conversationCount > 0 ? { conversationCount: candidate.conversationCount } : {})
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  return out;
}

function normalizeAgyDirForCompare(raw: string): string {
  const resolved = path.resolve(String(raw || '').trim());
  const normalized = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  return normalized.replace(/[\\/]+$/, '');
}

/**
 * 仅用于老主题「AI 库」旁的一键绑定建议：
 * 把 AI 库目录与本机 Antigravity 项目的挂载目录做精确/包含匹配，绝不静默抓取对话。
 */
export function suggestAntigravityProjectsForDirs(
  dirs: string[],
  projects: AntigravityProjectInfo[]
): AntigravityProjectInfo[] {
  const normalizedDirs = Array.from(
    new Set((dirs || []).map(normalizeAgyDirForCompare).filter((d) => Boolean(d)))
  );
  if (normalizedDirs.length === 0) return [];
  const matched: AntigravityProjectInfo[] = [];
  for (const project of projects || []) {
    const hit = (project.folderPaths || []).some((folderPath) => {
      const folder = normalizeAgyDirForCompare(folderPath);
      if (!folder) return false;
      return normalizedDirs.some(
        (dir) => dir === folder || dir.startsWith(folder + path.sep) || folder.startsWith(dir + path.sep)
      );
    });
    if (hit) matched.push(project);
  }
  return matched;
}

/** 合并多数据根后解析某个 session 的 transcript.jsonl 实际路径（缺失紧凑日志时兜底完整日志）。 */
function resolveAgyTranscriptPath(homeDir: string, sid: string): string {
  if (!sid) return '';
  for (const root of listAgyDataRoots(homeDir)) {
    const candidate = pickExistingAgyTranscriptFile(
      path.join(root.brainDir, sid, '.system_generated', 'logs')
    );
    if (candidate) return candidate;
  }
  return '';
}

/**
 * 仅按「当前主题绑定的 Antigravity 项目」返回未收录主线对话。
 * 严格以 conversation_summaries.project_id 为准，不扫描 Claude Code / Codex，也不按工作区路径兜底。
 */
export function listRecentAntigravitySessionsForProjects(
  boundProjectIds: string[],
  options: { homeDir?: string; limit?: number } = {}
): RecentLocalSessionCandidate[] {
  const homeDir = options.homeDir || os.homedir();
  const limit = options.limit ?? 12;
  const boundSet = new Set(
    (boundProjectIds || []).map((s) => String(s || '').trim()).filter(Boolean)
  );
  if (boundSet.size === 0) return [];

  const annIndex = readAntigravityAnnotationsIndex(homeDir);
  const parentByChild = new Map<string, string>(annIndex.parentByChildSid);
  const sideChatKeys = new Set<string>(
    Array.from(annIndex.parentByChildSid.keys()).map((k) => k.trim().toLowerCase())
  );
  const dbArchivedBySid = new Map<string, boolean>();
  const candidates: RecentLocalSessionCandidate[] = [];
  const seenSid = new Set<string>();

  for (const root of listAgyDataRoots(homeDir)) {
    if (!fs.existsSync(root.dbPath)) continue;
    const summaryCols = queryAntigravityDbRows(root.dbPath, `PRAGMA table_info(conversation_summaries);`);
    const hasProjectIdCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'project_id');
    // 没有 project_id 列就无法做严格归属判定，直接跳过该数据根。
    if (!hasProjectIdCol) continue;
    const hasSourceCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'source');
    const hasAppDataDirCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'app_data_dir');
    const sourceSelect = hasSourceCol ? 's.source' : `'' AS source`;
    const appDataDirSelect = hasAppDataDirCol ? 's.app_data_dir' : `'' AS app_data_dir`;
    const isCliRoot = root.rootName === 'antigravity-cli';
    const ftsCols = queryAntigravityDbRows(root.dbPath, `PRAGMA table_info(conversations_fts);`);
    const archivedSelect = ftsCols.length > 0
      ? `COALESCE((SELECT MAX(f.archived) FROM conversations_fts f WHERE f.conversation_id = s.conversation_id), 0) AS archived`
      : `0 AS archived`;

    for (const pr of queryAntigravityDbRows(root.dbPath, `SELECT conversation_id, parent_id FROM conversation_parents;`)) {
      const cid = typeof pr.conversation_id === 'string' ? pr.conversation_id.trim() : '';
      const pid = typeof pr.parent_id === 'string' ? pr.parent_id.trim() : '';
      if (cid) sideChatKeys.add(cid.toLowerCase());
      if (cid && pid && !parentByChild.has(cid)) parentByChild.set(cid, pid);
    }

    const inClause = Array.from(boundSet).map(quoteAgySqlLiteral).join(', ');
    const dbRows = queryAntigravityDbRows(
      root.dbPath,
      `SELECT s.conversation_id, s.title, s.preview, s.step_count, s.last_modified_time, s.workspace_uris, ` +
      `s.status, ${sourceSelect}, ${appDataDirSelect}, s.parent_conversation_id, s.project_id, ${archivedSelect} ` +
      `FROM conversation_summaries s WHERE s.project_id IN (${inClause}) ` +
      `ORDER BY s.last_modified_time DESC LIMIT 600;`
    );

    for (const row of dbRows) {
      const sid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!sid) continue;
      const pid = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      if (pid && !parentByChild.has(sid)) parentByChild.set(sid, pid);
      if (row.archived === 1 || row.archived === '1' || row.archived === true) {
        dbArchivedBySid.set(sid, true);
      }
    }

    for (const row of dbRows) {
      const sid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!sid) continue;
      const sidKey = sid.toLowerCase();
      if (seenSid.has(sidKey)) continue;
      const projectId = typeof row.project_id === 'string' ? row.project_id.trim() : '';
      if (!boundSet.has(projectId)) continue;
      const pid = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      // 侧边提问 / 子对话不进入推荐
      if (sideChatKeys.has(sidKey) || pid || parentByChild.has(sid)) {
        seenSid.add(sidKey);
        continue;
      }
      const annEntry = annIndex.bySid.get(sid);
      const dbTitle = typeof row.title === 'string' ? row.title.trim() : '';
      const rawSource = typeof row.source === 'string' ? row.source.trim() : '';
      const appDataDir = typeof row.app_data_dir === 'string' ? row.app_data_dir.trim() : '';
      const isAutoBackground = !dbTitle && !annEntry && !annIndex.sideQuestionTitleBySid.has(sid);
      const isCliSource =
        rawSource.toUpperCase().includes('CLI') ||
        isAutoBackground ||
        isCliRoot ||
        appDataDir.toLowerCase() === 'antigravity-cli';
      const clientArchived = resolveAntigravityEffectiveArchived(sid, annIndex, parentByChild, dbArchivedBySid);
      if (isCliSource || clientArchived) {
        seenSid.add(sidKey);
        continue;
      }
      const wsPaths = parseAntigravityWorkspaceUris(row.workspace_uris, homeDir);
      const sessionName = annEntry?.title || dbTitle;
      const preview = typeof row.preview === 'string' ? cleanPreviewSnippet(row.preview) : '';
      const logPath = resolveAgyTranscriptPath(homeDir, sid);
      if (!sessionName && !preview && !logPath) continue;
      const parsedTime = typeof row.last_modified_time === 'string' ? Date.parse(row.last_modified_time) : NaN;
      const mtimeMs = Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : 0;
      const rawStatus = typeof row.status === 'string' ? row.status : '';
      const clientRunState: 'running' | 'idle' | undefined =
        rawStatus.includes('RUNNING') ? 'running' : (rawStatus.includes('IDLE') ? 'idle' : undefined);
      const roundCount = typeof row.step_count === 'number' && Number.isFinite(row.step_count) && row.step_count > 0
        ? row.step_count
        : undefined;
      seenSid.add(sidKey);
      candidates.push({
        sessionId: sid,
        aiTool: 'Antigravity',
        toolKey: 'antigravity',
        ...(sessionName ? { sessionName } : {}),
        titlePreview: preview || sessionName || `#${sid.slice(0, 8)}`,
        ...(wsPaths[0] ? { cwd: wsPaths[0] } : {}),
        updatedAtMs: mtimeMs,
        logFilePath: logPath,
        matchesTaskDir: true,
        ...(clientRunState ? { clientRunState } : {}),
        ...(roundCount !== undefined ? { roundCount } : {})
      });
    }
  }

  candidates.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return candidates.slice(0, limit);
}

/**
 * 列出本机 Antigravity 的历史 Session（合并多数据根 conversation_summaries.db 与 brain/transcript.jsonl），
 * 供「导入 Antigravity Session」弹窗做搜索、项目筛选与批量导入。
 *
 * 归属判定严格按 conversation_summaries.project_id（boundProjectIds），
 * 绝不按 workspace_uris 或正文 Active Workspaces 兜底。
 */
export function listAntigravitySessionsForImport(
  _projectPaths: string[],
  options: { homeDir?: string; limit?: number; boundProjectIds?: string[]; includeAllProjects?: boolean } = {}
): AntigravityImportSessionCandidate[] {
  const homeDir = options.homeDir || os.homedir();
  const limit = options.limit ?? 600;
  const includeAllProjects = options.includeAllProjects === true;
  const boundProjectIds = Array.from(
    new Set((options.boundProjectIds || []).map((s) => String(s || '').trim()).filter(Boolean))
  );
  const boundSet = new Set(boundProjectIds);
  // 已绑定项目且未显式要求全机浏览时，只做绑定项目精准查询，彻底过滤无关项目。
  const strictBoundScope = boundProjectIds.length > 0 && !includeAllProjects;
  const projectInfoById = new Map(listAntigravityProjects(homeDir).map((p) => [p.id, p]));

  const annIndex = readAntigravityAnnotationsIndex(homeDir);
  const parentByChild = new Map<string, string>(annIndex.parentByChildSid);
  const dbArchivedBySid = new Map<string, boolean>();
  const parentWsBySid = new Map<string, string[]>();
  const projectNameBySid = new Map<string, string>();
  // 主对话里的「侧边提问」不是独立对话、不是管理对象：整体不进入导入列表
  const sideChatSidKeys = new Set<string>(Array.from(annIndex.parentByChildSid.keys()).map((k) => k.trim().toLowerCase()));

  const results: AntigravityImportSessionCandidate[] = [];
  const seen = new Set<string>();
  // 跨数据根共享的 CLI/子对话判定：前一根按 source 判定跳过后，后一根同 ID 不得用空 source 重新捞回。
  const cliSidKeys = new Set<string>();
  const skippedSidKeys = new Set<string>();

  const pushResult = (item: AntigravityImportSessionCandidate) => {
    const sidKey = item.sessionId.trim().toLowerCase();
    if (!sidKey || seen.has(sidKey) || sideChatSidKeys.has(sidKey)) return;
    if (!item.sessionName && !item.titlePreview && !item.hasTranscript) return;
    seen.add(sidKey);
    results.push(item);
  };

  const roots = listAgyDataRoots(homeDir);

  for (const root of roots) {
    if (!fs.existsSync(root.dbPath)) continue;

    for (const pr of queryAntigravityDbRows(root.dbPath, `SELECT conversation_id, parent_id FROM conversation_parents;`)) {
      const cid = typeof pr.conversation_id === 'string' ? pr.conversation_id.trim() : '';
      const pid = typeof pr.parent_id === 'string' ? pr.parent_id.trim() : '';
      if (cid) sideChatSidKeys.add(cid.toLowerCase());
      if (cid && pid && !parentByChild.has(cid)) {
        parentByChild.set(cid, pid);
      }
    }

    const summaryCols = queryAntigravityDbRows(root.dbPath, `PRAGMA table_info(conversation_summaries);`);
    const hasProjectIdCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'project_id');
    const hasSourceCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'source');
    const hasAppDataDirCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'app_data_dir');
    const sourceSelect = hasSourceCol ? 's.source' : `'' AS source`;
    const appDataDirSelect = hasAppDataDirCol ? 's.app_data_dir' : `'' AS app_data_dir`;
    const isCliRoot = root.rootName === 'antigravity-cli';
    const projectIdSelect = hasProjectIdCol ? 's.project_id' : `'' AS project_id`;
    // 项目名只存在于较新版本的搜索索引（conversations_fts.project）
    const ftsCols = queryAntigravityDbRows(root.dbPath, `PRAGMA table_info(conversations_fts);`);
    const hasFtsProjectCol = ftsCols.some((c) => String(c.name || '').toLowerCase() === 'project');
    const projectSelect = hasFtsProjectCol
      ? `COALESCE((SELECT MAX(f2.project) FROM conversations_fts f2 WHERE f2.conversation_id = s.conversation_id), '') AS project_name, `
      : `'' AS project_name, `;
    const archivedSelect = ftsCols.length > 0
      ? `COALESCE((SELECT MAX(f.archived) FROM conversations_fts f WHERE f.conversation_id = s.conversation_id), 0) AS archived`
      : `0 AS archived`;
    const selectSql =
      `SELECT s.conversation_id, s.title, s.preview, s.step_count, s.last_modified_time, ` +
      `s.last_user_input_time, s.workspace_uris, s.status, ${sourceSelect}, ${appDataDirSelect}, s.parent_conversation_id, ` +
      `${projectIdSelect}, ${projectSelect}${archivedSelect} ` +
      `FROM conversation_summaries s`;

    const rows: Array<Record<string, unknown>> = [];
    if (boundProjectIds.length > 0 && hasProjectIdCol) {
      // 按绑定项目全量拉取，避免近期 LIMIT 600 把本项目的老对话挤掉。
      const inClause = boundProjectIds.map(quoteAgySqlLiteral).join(', ');
      rows.push(
        ...queryAntigravityDbRows(
          root.dbPath,
          `${selectSql} WHERE s.project_id IN (${inClause}) ORDER BY s.last_modified_time DESC LIMIT 5000;`
        )
      );
    }
    if (!strictBoundScope) {
      // 仅在未绑定或显式浏览全机记录时，才补近期全量兜底。
      rows.push(...queryAntigravityDbRows(root.dbPath, `${selectSql} ORDER BY s.last_modified_time DESC LIMIT 600;`));
    }

    for (const row of rows) {
      const sid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!sid) continue;
      const wsPaths = parseAntigravityWorkspaceUris(row.workspace_uris, homeDir);
      if (wsPaths.length > 0) parentWsBySid.set(sid, wsPaths);
      const rowProject = typeof row.project_name === 'string' ? row.project_name.trim() : '';
      if (rowProject) projectNameBySid.set(sid, rowProject);
      const pid = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      if (pid && !parentByChild.has(sid)) parentByChild.set(sid, pid);
      if (row.archived === 1 || row.archived === '1' || row.archived === true) {
        dbArchivedBySid.set(sid, true);
      }
    }

    for (const row of rows) {
      const sid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!sid) continue;
      const sidKey = sid.toLowerCase();
      if (skippedSidKeys.has(sidKey)) continue;
      const wsPaths = parseAntigravityWorkspaceUris(row.workspace_uris, homeDir);
      const projectId = typeof row.project_id === 'string' ? row.project_id.trim() : '';
      const matchesBoundProject = Boolean(projectId) && boundSet.has(projectId);
      const annEntry = annIndex.bySid.get(sid);
      const pbTitle = annEntry?.title || annIndex.sideQuestionTitleBySid.get(sid) || '';
      const dbTitle = typeof row.title === 'string' ? row.title.trim() : '';
      const sessionName = pbTitle || dbTitle;
      const preview = typeof row.preview === 'string' ? cleanPreviewSnippet(row.preview) : '';
      const logPath = resolveAgyTranscriptPath(homeDir, sid);
      const hasTranscript = Boolean(logPath);
      let logMtimeMs = 0;
      if (hasTranscript) {
        try {
          logMtimeMs = fs.statSync(logPath).mtimeMs;
        } catch {
          logMtimeMs = 0;
        }
      }
      const parsedTime =
        typeof row.last_modified_time === 'string'
          ? Date.parse(row.last_modified_time)
          : (typeof row.last_user_input_time === 'string' ? Date.parse(row.last_user_input_time) : NaN);
      const updatedAtMs = Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : logMtimeMs;
      const rawStatus = typeof row.status === 'string' ? row.status : '';
      const clientRunState: 'running' | 'idle' | undefined =
        rawStatus.includes('RUNNING') ? 'running' : (rawStatus.includes('IDLE') ? 'idle' : undefined);
      const rawSource = typeof row.source === 'string' ? row.source.trim() : '';
      const appDataDir = typeof row.app_data_dir === 'string' ? row.app_data_dir.trim() : '';
      const isAutoBackground = !dbTitle && !annEntry && !annIndex.sideQuestionTitleBySid.has(sid) && !parentByChild.has(sid);
      const isCliSource =
        rawSource.toUpperCase().includes('CLI') ||
        isAutoBackground ||
        isCliRoot ||
        appDataDir.toLowerCase() === 'antigravity-cli' ||
        cliSidKeys.has(sidKey);
      if (isCliSource) cliSidKeys.add(sidKey);
      const clientArchived = resolveAntigravityEffectiveArchived(sid, annIndex, parentByChild, dbArchivedBySid);
      const stepCount = typeof row.step_count === 'number' && Number.isFinite(row.step_count) ? row.step_count : undefined;
      const parentId = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      const isSubagent = Boolean(parentId) || parentByChild.has(sid);
      if (strictBoundScope) {
        // 绑定项目精准模式只返回真实主线对话：过滤无关项目、CLI/后台记录与子对话/侧边提问。
        if (isCliSource || isSubagent) {
          skippedSidKeys.add(sidKey);
          continue;
        }
        if (!matchesBoundProject) continue;
      }
      const parentProjectName = parentByChild.has(sid)
        ? projectNameBySid.get(parentByChild.get(sid) as string) || ''
        : '';
      const projectName =
        projectNameBySid.get(sid) ||
        parentProjectName ||
        (projectId ? projectInfoById.get(projectId)?.name || '' : '');

      pushResult({
        sessionId: sid,
        sessionName,
        ...(projectName ? { projectName } : {}),
        ...(projectId ? { projectId } : {}),
        titlePreview: preview || sessionName || '',
        workspacePaths: wsPaths,
        ...(wsPaths[0] ? { matchedWorkspacePath: wsPaths[0] } : {}),
        matchesTaskDir: matchesBoundProject,
        matchesBoundProject,
        updatedAtMs,
        ...(stepCount !== undefined ? { stepCount } : {}),
        clientArchived,
        ...(clientRunState ? { clientRunState } : {}),
        ...(isCliSource ? { isCliSource: true } : {}),
        hasTranscript,
        ...(hasTranscript ? { logFilePath: logPath } : {}),
        ...(isSubagent ? { isSubagent: true } : {})
      });
    }
  }

  // 只存在于 brain/transcript.jsonl、DB 里没有记录的会话：无法确认 project_id，标记为不匹配。
  // 绑定项目精准模式下不扫描这些裸文件，避免混入其它项目的无关对话。
  if (!strictBoundScope) {
    const brainEntries: Array<{ filePath: string; sid: string; mtimeMs: number; isCliRoot: boolean }> = [];
    for (const root of roots) {
      if (!fs.existsSync(root.brainDir)) continue;
      const isCliRoot = root.rootName === 'antigravity-cli';
      try {
        for (const ent of fs.readdirSync(root.brainDir, { withFileTypes: true })) {
          if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
          const entSidKey = ent.name.toLowerCase();
          if (seen.has(entSidKey) || skippedSidKeys.has(entSidKey)) continue;
          const cand = pickExistingAgyTranscriptFile(
            path.join(root.brainDir, ent.name, '.system_generated', 'logs')
          );
          if (!cand) continue;
          try {
            const st = fs.statSync(cand);
            if (st.isFile() && st.size > 0) {
              brainEntries.push({ filePath: cand, sid: ent.name, mtimeMs: st.mtimeMs, isCliRoot });
            }
          } catch {
            // ignore missing transcript
          }
        }
      } catch {
        // ignore brain read errors
      }
    }
    brainEntries.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const f of brainEntries.slice(0, 150)) {
      const head = readHeadChunkSafe(f.filePath, 48 * 1024);
      if (!head) continue;
      let wsPaths = extractAntigravityTranscriptWorkspaces(head, homeDir);
      if (wsPaths.length === 0) {
        const parentSid = parentByChild.get(f.sid);
        const parentWs = parentSid ? parentWsBySid.get(parentSid) : undefined;
        if (parentWs && parentWs.length > 0) wsPaths = [...parentWs];
      }
      const parsed = parseDialogLogLines(head, 'Antigravity');
      const userTurns = parsed.turns.filter((t) => t.role === 'user' && t.text.trim());
      const firstUser = userTurns[0] ? cleanPreviewSnippet(userTurns[0].text) : '';
      const annEntry = annIndex.bySid.get(f.sid);
      const sessionName = annEntry?.title || annIndex.sideQuestionTitleBySid.get(f.sid) || '';
      const clientArchived = resolveAntigravityEffectiveArchived(f.sid, annIndex, parentByChild, dbArchivedBySid);
      const brainParentSid = parentByChild.get(f.sid);
      const brainProjectName = projectNameBySid.get(f.sid) || (brainParentSid ? projectNameBySid.get(brainParentSid) : '') || '';
      const brainIsCli = f.isCliRoot || cliSidKeys.has(f.sid.toLowerCase());
      pushResult({
        sessionId: f.sid,
        sessionName,
        ...(brainProjectName ? { projectName: brainProjectName } : {}),
        titlePreview: firstUser || sessionName,
        workspacePaths: wsPaths,
        ...(wsPaths[0] ? { matchedWorkspacePath: wsPaths[0] } : {}),
        matchesTaskDir: false,
        matchesBoundProject: false,
        updatedAtMs: f.mtimeMs,
        ...(userTurns.length > 0 ? { stepCount: userTurns.length } : {}),
        clientArchived,
        ...(brainIsCli ? { isCliSource: true } : {}),
        hasTranscript: true,
        logFilePath: f.filePath
      });
    }
  }

  results.sort((a, b) => {
    if (a.matchesBoundProject !== b.matchesBoundProject) return a.matchesBoundProject ? -1 : 1;
    return b.updatedAtMs - a.updatedAtMs;
  });

  return results.slice(0, limit);
}

/**
 * 统计当前主题已绑定的 Antigravity 项目下，尚未导入本软件的新活跃对话数。
 * 口径与「导入 Antigravity Session」默认视图完全一致：
 * - 未绑定项目直接返回 0（不扫描全机）
 * - 排除已导入任意主题的 Session、排除原工具已归档、排除 CLI/后台/侧边对话
 */
export function countUnimportedAntigravitySessions(opts: {
  boundProjectIds: string[];
  existingSessionIds: string[];
  homeDir?: string;
}): number {
  const boundProjectIds = Array.from(
    new Set((opts.boundProjectIds || []).map((s) => String(s || '').trim()).filter(Boolean))
  );
  if (boundProjectIds.length === 0) return 0;

  const existingKeys = new Set<string>();
  for (const raw of opts.existingSessionIds || []) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean) continue;
    existingKeys.add(clean);
    const stripped = clean.replace(/^(?:agy|claude|codex):/, '');
    if (stripped) existingKeys.add(stripped);
  }

  const candidates = listAntigravitySessionsForImport([], {
    homeDir: opts.homeDir || os.homedir(),
    limit: 600,
    boundProjectIds,
    includeAllProjects: false
  });
  let count = 0;
  for (const item of candidates) {
    if (item.clientArchived || item.isCliSource) continue;
    const sidKey = String(item.sessionId || '').trim().toLowerCase();
    if (!sidKey || existingKeys.has(sidKey)) continue;
    count += 1;
  }
  return count;
}

export async function countUnimportedAntigravitySessionsAsync(opts: {
  boundProjectIds: string[];
  existingSessionIds: string[];
  homeDir?: string;
}): Promise<number> {
  const boundProjectIds = Array.from(
    new Set((opts.boundProjectIds || []).map((s) => String(s || '').trim()).filter(Boolean))
  );
  if (boundProjectIds.length === 0) return 0;
  const homeDir = opts.homeDir || os.homedir();
  const boundSet = new Set(boundProjectIds);
  const existingKeys = new Set<string>();
  for (const raw of opts.existingSessionIds || []) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean) continue;
    existingKeys.add(clean);
    const stripped = clean.replace(/^(?:agy|claude|codex):/, '');
    if (stripped) existingKeys.add(stripped);
  }

  const annIndex = readAntigravityAnnotationsIndexCached(homeDir);
  const parentByChild = new Map<string, string>(annIndex.parentByChildSid);
  const dbArchivedBySid = new Map<string, boolean>();
  const sideChatSidKeys = new Set<string>(Array.from(annIndex.parentByChildSid.keys()).map((k) => k.trim().toLowerCase()));
  const seen = new Set<string>();
  const cliSidKeys = new Set<string>();
  const skippedSidKeys = new Set<string>();
  const roots = listAgyDataRoots(homeDir);
  let count = 0;

  for (const root of roots) {
    if (!fs.existsSync(root.dbPath)) continue;
    const parentRows = await queryAntigravityDbRowsAsync(root.dbPath, `SELECT conversation_id, parent_id FROM conversation_parents;`);
    for (const pr of parentRows) {
      const cid = typeof pr.conversation_id === 'string' ? pr.conversation_id.trim() : '';
      const pid = typeof pr.parent_id === 'string' ? pr.parent_id.trim() : '';
      if (cid) sideChatSidKeys.add(cid.toLowerCase());
      if (cid && pid && !parentByChild.has(cid)) parentByChild.set(cid, pid);
    }
    const summaryCols = await queryAntigravityDbRowsAsync(root.dbPath, `PRAGMA table_info(conversation_summaries);`);
    const hasProjectIdCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'project_id');
    const hasSourceCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'source');
    const hasAppDataDirCol = summaryCols.some((c) => String(c.name || '').toLowerCase() === 'app_data_dir');
    const sourceSelect = hasSourceCol ? 's.source' : `'' AS source`;
    const appDataDirSelect = hasAppDataDirCol ? 's.app_data_dir' : `'' AS app_data_dir`;
    const isCliRoot = root.rootName === 'antigravity-cli';
    const projectIdSelect = hasProjectIdCol ? 's.project_id' : `'' AS project_id`;
    const ftsCols = await queryAntigravityDbRowsAsync(root.dbPath, `PRAGMA table_info(conversations_fts);`);
    const archivedSelect = ftsCols.length > 0
      ? `COALESCE((SELECT MAX(f.archived) FROM conversations_fts f WHERE f.conversation_id = s.conversation_id), 0) AS archived`
      : `0 AS archived`;
    if (!hasProjectIdCol) continue;
    const selectSql =
      `SELECT s.conversation_id, s.title, s.preview, ${sourceSelect}, ${appDataDirSelect}, s.parent_conversation_id, ` +
      `${projectIdSelect}, ${archivedSelect} ` +
      `FROM conversation_summaries s`;
    const inClause = boundProjectIds.map(quoteAgySqlLiteral).join(', ');
    const rows = await queryAntigravityDbRowsAsync(
      root.dbPath,
      `${selectSql} WHERE s.project_id IN (${inClause}) ORDER BY s.last_modified_time DESC LIMIT 5000;`
    );
    for (const row of rows) {
      const sid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!sid) continue;
      const pid = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      if (pid && !parentByChild.has(sid)) parentByChild.set(sid, pid);
      if (row.archived === 1 || row.archived === '1' || row.archived === true) dbArchivedBySid.set(sid, true);
    }
    for (const row of rows) {
      const sid = typeof row.conversation_id === 'string' ? row.conversation_id.trim() : '';
      if (!sid) continue;
      const sidKey = sid.toLowerCase();
      if (skippedSidKeys.has(sidKey)) continue;
      const projectId = typeof row.project_id === 'string' ? row.project_id.trim() : '';
      if (!projectId || !boundSet.has(projectId)) continue;
      const annEntry = annIndex.bySid.get(sid);
      const dbTitle = typeof row.title === 'string' ? row.title.trim() : '';
      const rawSource = typeof row.source === 'string' ? row.source.trim() : '';
      const appDataDir = typeof row.app_data_dir === 'string' ? row.app_data_dir.trim() : '';
      const isAutoBackground = !dbTitle && !annEntry && !annIndex.sideQuestionTitleBySid.has(sid) && !parentByChild.has(sid);
      const isCliSource =
        rawSource.toUpperCase().includes('CLI') ||
        isAutoBackground ||
        isCliRoot ||
        appDataDir.toLowerCase() === 'antigravity-cli' ||
        cliSidKeys.has(sidKey);
      if (isCliSource) cliSidKeys.add(sidKey);
      const parentId = typeof row.parent_conversation_id === 'string' ? row.parent_conversation_id.trim() : '';
      const isSubagent = Boolean(parentId) || parentByChild.has(sid);
      if (isCliSource || isSubagent) {
        skippedSidKeys.add(sidKey);
        continue;
      }
      if (sideChatSidKeys.has(sidKey)) continue;
      const clientArchived = resolveAntigravityEffectiveArchived(sid, annIndex, parentByChild, dbArchivedBySid);
      if (clientArchived) continue;
      const sessionName = (annEntry && annEntry.title) || annIndex.sideQuestionTitleBySid.get(sid) || dbTitle;
      const preview = typeof row.preview === 'string' ? cleanPreviewSnippet(row.preview) : '';
      const hasTranscript = Boolean(resolveAgyTranscriptPath(homeDir, sid));
      if (!sessionName && !preview && !hasTranscript) continue;
      if (seen.has(sidKey)) continue;
      seen.add(sidKey);
      if (existingKeys.has(sidKey)) continue;
      count += 1;
    }
  }
  return count;
}

export type AnalysisEngineId = 'auto' | 'agy' | 'claude' | 'codex';
export type ConcreteAnalysisEngine = 'agy' | 'claude' | 'codex';

export interface ResolvedAnalysisCli {
  engine: ConcreteAnalysisEngine;
  label: string;
  binPath: string;
  args: string[];
}

function findExecutableInDirs(binName: string, dirs: string[]): string | undefined {
  for (const dir of dirs) {
    if (!dir) continue;
    const candidate = path.join(dir, binName);
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      }
    } catch {
      // continue checking next directory
    }
  }
  return undefined;
}

function getCliCandidateDirs(homeDir = os.homedir(), pathEnv = process.env.PATH || ''): string[] {
  const pathDirs = pathEnv
    .split(path.delimiter)
    .map((s) => s.trim())
    .filter(Boolean);
  const extraDirs = [
    path.join(homeDir, '.local', 'bin'),
    path.join(homeDir, '.npm-global', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin'
  ];
  return Array.from(new Set([...pathDirs, ...extraDirs]));
}

export function listAvailableAnalysisEngines(
  homeDir = os.homedir(),
  pathEnv = process.env.PATH || ''
): ConcreteAnalysisEngine[] {
  const dirs = getCliCandidateDirs(homeDir, pathEnv);
  const found: ConcreteAnalysisEngine[] = [];
  if (findExecutableInDirs('claude', dirs)) found.push('claude');
  return found;
}

export function resolveAvailableAnalysisCli(
  _preferred: AnalysisEngineId = 'claude',
  homeDir = os.homedir(),
  pathEnv = process.env.PATH || ''
): ResolvedAnalysisCli | undefined {
  const dirs = getCliCandidateDirs(homeDir, pathEnv);
  const binPath = findExecutableInDirs('claude', dirs);
  if (!binPath) return undefined;
  return {
    engine: 'claude',
    label: 'Claude Code CLI',
    binPath,
    args: ['-p', '--output-format', 'text', '--no-session-persistence', '--tools', '']
  };
}

export function formatParsedLogDigest(parsed: ParsedDialogLog, maxChars = 26000): string {
  const turns = parsed?.turns || [];
  if (turns.length === 0) return '';

  const formattedTurns = turns.map((turn, idx) => {
    const roleTag = turn.role === 'user' ? '我' : 'AI';
    const rawText = (turn.text || '')
      .replace(/\[([^\]]+)\]\((?:file|conversation):\/\/[^)]+\)/gi, '$1')
      .replace(/\r\n?/g, '\n')
      .trim();
    const maxPerTurn = turn.role === 'user' ? 2500 : 4000;
    let clipped = rawText;
    if (rawText.length > maxPerTurn) {
      // 留头 + 留尾：AI 通常把最终结论与改动汇总写在末尾，用户需求开头往往最关键。
      const headRatio = turn.role === 'user' ? 0.6 : 0.4;
      const headLen = Math.floor(maxPerTurn * headRatio);
      const tailLen = maxPerTurn - headLen;
      const omitted = rawText.length - headLen - tailLen;
      clipped =
        `${rawText.slice(0, headLen)}…（本条中间已略去 ${omitted} 字，原长 ${rawText.length} 字，请勿脑补省略部分）…` +
        rawText.slice(rawText.length - tailLen);
    }
    const toolNote =
      turn.toolCalls && turn.toolCalls.length > 0
        ? `\n[工具操作: ${turn.toolCalls
            .slice(0, 6)
            .map((t) => t.name)
            .join(', ')}${turn.toolCalls.length > 6 ? ` 等 ${turn.toolCalls.length} 项` : ''}]`
        : '';
    return `--- 第 ${idx + 1} 轮｜${roleTag} ---\n${clipped || '（仅含工具操作）'}${toolNote}`;
  });

  const full = formattedTurns.join('\n\n');
  if (full.length <= maxChars) return full;

  // Keep early context + full recent tail turns so the latest state is never lost.
  const headBudget = Math.floor(maxChars * 0.25);
  const tailBudget = maxChars - headBudget - 120;
  const headParts: string[] = [];
  let headLen = 0;
  let headEndIdx = 0;
  for (let i = 0; i < formattedTurns.length; i += 1) {
    if (headLen + formattedTurns[i].length + 2 > headBudget) break;
    headParts.push(formattedTurns[i]);
    headLen += formattedTurns[i].length + 2;
    headEndIdx = i + 1;
  }

  const tailParts: string[] = [];
  let tailLen = 0;
  let tailStartIdx = formattedTurns.length;
  for (let i = formattedTurns.length - 1; i >= headEndIdx; i -= 1) {
    if (tailLen + formattedTurns[i].length + 2 > tailBudget) break;
    tailParts.unshift(formattedTurns[i]);
    tailLen += formattedTurns[i].length + 2;
    tailStartIdx = i;
  }

  const omittedCount = Math.max(0, tailStartIdx - headEndIdx);
  if (omittedCount === 0) {
    return [...headParts, ...tailParts].join('\n\n');
  }
  return [
    ...headParts,
    `\n...（中间共省略 ${omittedCount} 轮较早交互，已完整保留开头与末端最近对话，请勿脑补省略部分）...\n`,
    ...tailParts
  ].join('\n\n');
}

export interface InteractiveCliOptions {
  cwd?: string;
  timeoutMs?: number;
  resumeSessionId?: string;
  runId?: string;
  streamSession?: boolean;
  onProgress?: (partialText: string) => void;
}

export interface InteractiveCliResult {
  text: string;
  sessionId?: string;
}

const activeCliChildren = new Map<string, ChildProcess>();

export function abortActiveCliRun(runId: string): boolean {
  const key = (runId || '').trim();
  if (!key) return false;
  const child = activeCliChildren.get(key);
  if (!child) return false;
  activeCliChildren.delete(key);
  try {
    child.kill('SIGTERM');
    return true;
  } catch {
    return false;
  }
}

export function parseClaudeStreamJsonLine(rawLine: string): {
  sessionId?: string;
  deltaText?: string;
  fullText?: string;
  resultText?: string;
  statusNote?: string;
} {
  const trimmed = (rawLine || '').trim();
  if (!trimmed.startsWith('{')) return {};
  try {
    const obj = JSON.parse(trimmed) as Record<string, any>;
    const sessionId = typeof obj.session_id === 'string' && obj.session_id.trim() ? obj.session_id.trim() : undefined;
    const evType = typeof obj.type === 'string' ? obj.type : '';
    if (evType === 'content_block_delta' && obj.delta && typeof obj.delta.text === 'string') {
      return { sessionId, deltaText: obj.delta.text };
    }
    if (evType === 'assistant' && obj.message && Array.isArray(obj.message.content)) {
      const texts: string[] = [];
      const tools: string[] = [];
      for (const blk of obj.message.content) {
        if (!blk || typeof blk !== 'object') continue;
        if (blk.type === 'text' && typeof blk.text === 'string' && blk.text) {
          texts.push(blk.text);
        } else if (blk.type === 'tool_use' && typeof blk.name === 'string') {
          tools.push(blk.name);
        }
      }
      return {
        sessionId,
        ...(texts.length > 0 ? { fullText: texts.join('') } : {}),
        ...(tools.length > 0 ? { statusNote: `[工具: ${tools.join(', ')}]` } : {})
      };
    }
    if (evType === 'result' && typeof obj.result === 'string') {
      return { sessionId, resultText: obj.result };
    }
    return sessionId ? { sessionId } : {};
  } catch {
    return {};
  }
}

export const DEFAULT_CLI_ANALYSIS_TIMEOUT_MS = 180_000;

export async function runInteractiveCliAnalysisPrompt(
  cli: ResolvedAnalysisCli,
  promptText: string,
  opts: InteractiveCliOptions = {}
): Promise<InteractiveCliResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_CLI_ANALYSIS_TIMEOUT_MS;
  const runId = (opts.runId || '').trim();
  const useClaudeStream =
    cli.engine === 'claude' &&
    (opts.streamSession !== false || Boolean(opts.resumeSessionId) || Boolean(opts.onProgress));

  const effectiveArgs = useClaudeStream
    ? [
        '-p',
        ...(opts.resumeSessionId ? ['--resume', opts.resumeSessionId] : []),
        '--output-format',
        'stream-json',
        '--verbose',
        '--tools',
        ''
      ]
    : cli.args;

  return await new Promise<InteractiveCliResult>((resolve, reject) => {
    const child = spawn(cli.binPath, effectiveArgs, {
      ...(opts.cwd ? { cwd: opts.cwd } : {}),
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    if (runId) {
      const prev = activeCliChildren.get(runId);
      if (prev && prev !== child) {
        try {
          prev.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
      activeCliChildren.set(runId, child);
    }

    let stdout = '';
    let stderr = '';
    let lineBuf = '';
    let streamSessionId: string | undefined = opts.resumeSessionId || undefined;
    let streamText = '';
    let finalResultText = '';
    let sawJsonStream = false;
    let finished = false;
    let aborted = false;

    const originalKill = child.kill.bind(child);
    (child as any).kill = (...killArgs: any[]) => {
      aborted = true;
      return originalKill(...(killArgs as [any]));
    };

    const emitProgress = (val: string) => {
      if (opts.onProgress && val.trim()) {
        opts.onProgress(val);
      }
    };

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      if (runId && activeCliChildren.get(runId) === child) activeCliChildren.delete(runId);
      try {
        originalKill('SIGTERM');
      } catch {
        // ignore kill error
      }
      reject(new Error(`${cli.label} 分析超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`));
    }, timeoutMs);

    const handleStreamLine = (line: string) => {
      const parsed = parseClaudeStreamJsonLine(line);
      if (parsed.sessionId || parsed.deltaText || parsed.fullText || parsed.resultText || parsed.statusNote) {
        sawJsonStream = true;
      }
      if (parsed.sessionId) streamSessionId = parsed.sessionId;
      if (parsed.deltaText) {
        streamText += parsed.deltaText;
        emitProgress(streamText);
      } else if (parsed.fullText) {
        streamText = parsed.fullText;
        emitProgress(streamText);
      } else if (parsed.statusNote && !streamText) {
        emitProgress(parsed.statusNote);
      }
      if (parsed.resultText) {
        finalResultText = parsed.resultText;
        emitProgress(finalResultText);
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
      if (useClaudeStream) {
        lineBuf += chunk;
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() ?? '';
        for (const l of lines) {
          handleStreamLine(l);
        }
        if (!sawJsonStream && stdout.trim()) {
          emitProgress(stdout);
        }
      } else if (stdout.trim()) {
        emitProgress(stdout);
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (runId && activeCliChildren.get(runId) === child) activeCliChildren.delete(runId);
      reject(err);
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (runId && activeCliChildren.get(runId) === child) activeCliChildren.delete(runId);
      if (useClaudeStream && lineBuf.trim()) {
        handleStreamLine(lineBuf);
      }
      if (aborted) {
        reject(new Error('USER_ABORTED'));
        return;
      }
      const out = (finalResultText || streamText || stdout).trim();
      if (code === 0 && out) {
        resolve({ text: out, ...(streamSessionId ? { sessionId: streamSessionId } : {}) });
        return;
      }
      const errDetail = stderr.trim() || out || `退出码 ${code}`;
      reject(new Error(`${cli.label} 执行失败：${errDetail.slice(0, 240)}`));
    });

    child.stdin.write(promptText, 'utf8');
    child.stdin.end();
  });
}

export function computeRelayPromptFingerprint(raw: string): string {
  const norm = String(raw || '').trim().replace(/\r\n/g, '\n');
  if (!norm) return '';
  return crypto.createHash('sha1').update(norm).digest('hex').slice(0, 16);
}

export function looksLikeExternalAiReply(
  kind: AiActivityJobKind,
  clipboardText: string,
  promptHash?: string
): boolean {
  const trimmed = String(clipboardText || '').trim();
  if (trimmed.length < 8) return false;
  if (promptHash && computeRelayPromptFingerprint(trimmed) === promptHash) return false;
  // Reject obvious self-copied prompt templates
  if (
    trimmed.includes('【输出格式（严格只输出 1 个 JSON 对象') ||
    trimmed.includes('严格只输出同一份 JSON')
  ) {
    return false;
  }
  if (kind === 'outline') {
    return trimmed.includes('{') && (/["']items["']\s*:/.test(trimmed) || /["']sections["']\s*:/.test(trimmed));
  }
  return trimmed.includes('{') || trimmed.length >= 20;
}

export async function runCliAnalysisPrompt(
  cli: ResolvedAnalysisCli,
  promptText: string,
  cwd?: string,
  timeoutMs = DEFAULT_CLI_ANALYSIS_TIMEOUT_MS,
  runId?: string
): Promise<string> {
  const res = await runInteractiveCliAnalysisPrompt(cli, promptText, {
    cwd,
    timeoutMs,
    ...(runId ? { runId } : {}),
    streamSession: false
  });
  return res.text;
}

function serializePayloadForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function getLogReaderHtml(webview: { cspSource: string }, payload: LogReaderPayload): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const encodedPayload = serializePayloadForScript(payload);

  return /* html */ `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>对话实录阅读器</title>
  <style>
    :root {
      --acp-bg: #1e1e1e;
      --acp-fg: #cccccc;
      --acp-muted: #9ca3af;
      --acp-border: rgba(128, 128, 128, 0.24);
      --acp-hover: rgba(128, 128, 128, 0.12);
      --acp-surface: #252526;
      --acp-input-bg: #3c3c3c;
      --acp-input-fg: #cccccc;
      --acp-accent: #3794ff;
      --bg: var(--vscode-editor-background, var(--acp-bg));
      --fg: var(--vscode-foreground, var(--acp-fg));
      --muted: var(--vscode-descriptionForeground, var(--acp-muted));
      --border: var(--vscode-panel-border, var(--acp-border));
      --hover: var(--vscode-list-hoverBackground, var(--acp-hover));
      --surface: var(--vscode-sideBar-background, var(--acp-surface));
      --input-bg: var(--vscode-input-background, var(--acp-input-bg));
      --input-fg: var(--vscode-input-foreground, var(--acp-input-fg));
      --accent: var(--vscode-textLink-foreground, var(--acp-accent));
      --blue: #3b82f6;
      --amber: #d97706;
      --green: #2ea043;
    }
    html[data-theme="light"] {
      --acp-bg: #ffffff;
      --acp-fg: #1f2937;
      --acp-muted: #6b7280;
      --acp-border: rgba(0, 0, 0, 0.12);
      --acp-hover: rgba(0, 0, 0, 0.05);
      --acp-surface: #f5f5f7;
      --acp-input-bg: #ffffff;
      --acp-input-fg: #1f2937;
      --acp-accent: #0066cc;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif);
      font-size: 13.5px;
      line-height: 1.6;
    }
    .shell {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
      flex-shrink: 0;
    }
    .title-area {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .title-main {
      font-weight: 600;
      font-size: 14px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      font-size: 11.5px;
      color: var(--muted);
      background: var(--bg);
    }
    .chip.mono {
      font-family: var(--vscode-editor-font-family, monospace);
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .btn {
      border: 1px solid var(--border);
      border-radius: 5px;
      background: var(--bg);
      color: var(--fg);
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .btn:hover:not(:disabled) {
      border-color: var(--accent);
      background: var(--hover);
    }
    .btn.primary {
      border-color: rgba(59, 130, 246, 0.55);
      background: rgba(59, 130, 246, 0.14);
      font-weight: 500;
    }
    .btn.active {
      border-color: var(--amber);
      background: rgba(217, 119, 6, 0.14);
    }
    .btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .filterbar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--bg);
      flex-shrink: 0;
      flex-wrap: wrap;
    }
    .search-input {
      flex: 1;
      min-width: 180px;
      max-width: 380px;
      background: var(--input-bg);
      color: var(--input-fg);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 4px 9px;
      font-size: 12px;
      outline: none;
    }
    .search-input:focus {
      border-color: var(--accent);
    }
    .stats {
      font-size: 11.5px;
      color: var(--muted);
    }
    .scroll-area {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 18px 20px 36px;
    }
    .thread {
      max-width: 900px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .turn {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px 15px;
      background: var(--bg);
    }
    .turn.is-user {
      border-left: 3.5px solid var(--blue);
      background: rgba(59, 130, 246, 0.045);
    }
    .turn.is-assistant {
      border-left: 3.5px solid var(--green);
      background: var(--surface);
    }
    .turn-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
      font-size: 11.5px;
      color: var(--muted);
    }
    .role-tag {
      font-weight: 600;
      color: var(--fg);
    }
    .turn.is-user .role-tag { color: var(--blue); }
    .turn.is-assistant .role-tag { color: var(--green); }
    .turn-body {
      word-break: break-word;
    }
    .turn-body p {
      margin: 0 0 8px;
    }
    .turn-body p:last-child {
      margin-bottom: 0;
    }
    .turn-body h1, .turn-body h2, .turn-body h3, .turn-body h4 {
      margin: 10px 0 6px;
      font-size: 1.04em;
      line-height: 1.35;
    }
    .turn-body ul, .turn-body ol {
      margin: 4px 0 8px;
      padding-left: 20px;
    }
    .turn-body code.inline {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 0.9em;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(128, 128, 128, 0.16);
    }
    .code-wrap {
      position: relative;
      margin: 8px 0;
      border: 1px solid var(--border);
      border-radius: 6px;
      overflow: hidden;
      background: var(--bg);
    }
    .code-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 3px 10px;
      font-size: 11px;
      color: var(--muted);
      border-bottom: 1px solid var(--border);
      background: var(--hover);
    }
    .code-wrap pre {
      margin: 0;
      padding: 10px 12px;
      overflow-x: auto;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 12px;
      line-height: 1.45;
    }
    .extras {
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    details.fold-box {
      border: 1px dashed var(--border);
      border-radius: 6px;
      padding: 5px 9px;
      font-size: 12px;
      color: var(--muted);
      background: var(--bg);
    }
    details.fold-box summary {
      cursor: pointer;
      user-select: none;
      font-weight: 500;
    }
    .tool-list {
      margin: 6px 0 0;
      padding-left: 16px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .tool-item code {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
    }
    .thinking-pre {
      margin: 6px 0 0;
      white-space: pre-wrap;
      font-size: 12px;
      line-height: 1.45;
    }
    .empty {
      text-align: center;
      color: var(--muted);
      padding: 40px 16px;
      border: 1px dashed var(--border);
      border-radius: 8px;
    }
    .notice-banner {
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid rgba(217, 119, 6, 0.4);
      background: rgba(217, 119, 6, 0.1);
      color: var(--amber);
      font-size: 12px;
    }
  </style>
</head>
<body>
  <div class="shell">
    <div class="topbar">
      <div class="title-area">
        <span class="title-main" id="lr-title">📖 对话实录</span>
        <span class="chip" id="lr-tool"></span>
        <span class="chip mono" id="lr-sid"></span>
      </div>
      <div class="actions">
        <button class="btn primary" id="btn-jump-client">↗ 跳转客户端</button>
        <button class="btn" id="btn-resume-cli">💻 CLI 接续</button>
        <button class="btn" id="btn-open-raw">📄 打开原始文件</button>
      </div>
    </div>
    <div class="filterbar">
      <input id="lr-search" class="search-input" type="text" placeholder="🔍 在本对话实录中搜索关键词…" />
      <button class="btn" id="btn-toggle-tools">🔧 工具调用</button>
      <button class="btn" id="btn-toggle-thinking">💭 思考过程</button>
      <span class="stats" id="lr-stats"></span>
    </div>
    <div class="scroll-area">
      <div class="thread" id="lr-thread"></div>
    </div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let payload = ${encodedPayload};
    let searchQuery = '';
    let showTools = true;
    let showThinking = false;

    function esc(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function formatInline(raw) {
      let s = esc(raw);
      s = s.replace(/\`([^\`]+)\`/g, '<code class="inline">$1</code>');
      s = s.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
      return s;
    }

    function renderMarkdownLite(mdText) {
      const src = String(mdText || '');
      const parts = src.split(/(\`\`\`[^\\n]*\\n[\\s\\S]*?\`\`\`)/g);
      return parts.map(part => {
        if (part.startsWith('\`\`\`')) {
          const m = part.match(/^\`\`\`([^\\n]*)\\n([\\s\\S]*?)\`\`\`$/);
          const lang = m ? m[1].trim() : '';
          const code = m ? m[2] : part;
          return '<div class="code-wrap"><div class="code-head"><span>' + esc(lang || 'code') + '</span><button class="btn" style="padding:1px 6px;font-size:11px;" data-copy-code="true">复制</button></div><pre><code>' + esc(code) + '</code></pre></div>';
        }
        const lines = part.split(/\\r?\\n/);
        const html = [];
        let inList = false;
        const closeList = () => { if (inList) { html.push('</ul>'); inList = false; } };
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line.trim()) {
            closeList();
            continue;
          }
          const hMatch = line.match(/^(#{1,4})\\s+(.*)$/);
          if (hMatch) {
            closeList();
            const lvl = hMatch[1].length;
            html.push('<h' + lvl + '>' + formatInline(hMatch[2]) + '</h' + lvl + '>');
            continue;
          }
          const liMatch = line.match(/^\\s*[-*•]\\s+(.*)$/);
          if (liMatch) {
            if (!inList) { html.push('<ul>'); inList = true; }
            html.push('<li>' + formatInline(liMatch[1]) + '</li>');
            continue;
          }
          closeList();
          html.push('<p>' + formatInline(line) + '</p>');
        }
        closeList();
        return html.join('');
      }).join('');
    }

    function formatTime(iso) {
      if (!iso) return '';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleString();
    }

    function render() {
      const titleEl = document.getElementById('lr-title');
      const toolEl = document.getElementById('lr-tool');
      const sidEl = document.getElementById('lr-sid');
      const statsEl = document.getElementById('lr-stats');
      const threadEl = document.getElementById('lr-thread');
      const toolsBtn = document.getElementById('btn-toggle-tools');
      const thinkBtn = document.getElementById('btn-toggle-thinking');

      if (titleEl) titleEl.textContent = '📖 ' + (payload.dialogLabel || '对话实录');
      if (toolEl) toolEl.textContent = payload.aiTool || payload.parsed.format || 'AI';
      if (sidEl) sidEl.textContent = payload.sessionId ? ('#' + payload.sessionId.slice(0, 8)) : '未绑 ID';

      const hasSid = Boolean(payload.sessionId);
      const jumpBtn = document.getElementById('btn-jump-client');
      const cliBtn = document.getElementById('btn-resume-cli');
      if (jumpBtn) jumpBtn.disabled = !hasSid;
      if (cliBtn) cliBtn.disabled = !hasSid;
      if (toolsBtn) toolsBtn.classList.toggle('active', showTools);
      if (thinkBtn) thinkBtn.classList.toggle('active', showThinking);

      const turns = Array.isArray(payload.parsed && payload.parsed.turns) ? payload.parsed.turns : [];
      const q = searchQuery.trim().toLowerCase();
      const filtered = q
        ? turns.filter(t =>
            (t.text || '').toLowerCase().includes(q) ||
            (t.thinking || '').toLowerCase().includes(q) ||
            (t.toolCalls || []).some(tc => (tc.name + ' ' + tc.summary).toLowerCase().includes(q))
          )
        : turns;

      if (statsEl) {
        statsEl.textContent = q
          ? ('匹配 ' + filtered.length + ' / 共 ' + turns.length + ' 条')
          : ('共 ' + turns.length + ' 条发言 · 格式：' + (payload.parsed.format || 'unknown'));
      }

      if (!threadEl) return;
      const chunks = [];
      if (payload.parsed && payload.parsed.truncatedBytes) {
        chunks.push('<div class="notice-banner">文件超过 10MB，已自动截取最近部分进行快速阅读；如需查看完整头部请点右上角「📄 打开原始文件」。</div>');
      }
      if (filtered.length === 0) {
        chunks.push('<div class="empty">' + (turns.length === 0 ? '未能从该日志文件解析出文本对话轮次（可点右上角打开原始文件查看）。' : '未找到匹配的对话内容') + '</div>');
      } else {
        filtered.forEach((t, idx) => {
          const isUser = t.role === 'user';
          const roleLabel = isUser ? '👤 我' : ('🤖 AI' + (t.model ? (' · ' + t.model) : ''));
          const bodyHtml = t.text ? renderMarkdownLite(t.text) : '<p style="color:var(--muted);">（本轮仅包含思考或工具调用）</p>';
          const toolHtml = (showTools && t.toolCalls && t.toolCalls.length > 0)
            ? '<details class="fold-box"><summary>🔧 调用工具 (' + t.toolCalls.length + ')</summary><ul class="tool-list">' +
              t.toolCalls.map(tc => '<li class="tool-item"><code>' + esc(tc.name) + '</code>' + (tc.summary ? (' · ' + esc(tc.summary)) : '') + '</li>').join('') +
              '</ul></details>'
            : '';
          const thinkHtml = (showThinking && t.thinking)
            ? '<details class="fold-box"><summary>💭 思考过程</summary><pre class="thinking-pre">' + esc(t.thinking) + '</pre></details>'
            : '';
          const extras = (toolHtml || thinkHtml) ? '<div class="extras">' + thinkHtml + toolHtml + '</div>' : '';
          chunks.push(
            '<div class="turn ' + (isUser ? 'is-user' : 'is-assistant') + '">' +
              '<div class="turn-head">' +
                '<span class="role-tag">#' + (idx + 1) + ' ' + esc(roleLabel) + '</span>' +
                '<span>' + esc(formatTime(t.timestamp)) + '</span>' +
              '</div>' +
              '<div class="turn-body">' + bodyHtml + '</div>' +
              extras +
            '</div>'
          );
        });
      }
      threadEl.innerHTML = chunks.join('');
    }

    document.getElementById('lr-search')?.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      render();
    });
    document.getElementById('btn-toggle-tools')?.addEventListener('click', () => {
      showTools = !showTools;
      render();
    });
    document.getElementById('btn-toggle-thinking')?.addEventListener('click', () => {
      showThinking = !showThinking;
      render();
    });
    document.getElementById('btn-jump-client')?.addEventListener('click', () => {
      vscode.postMessage({ type: 'jumpClientSession', dialogId: payload.dialogId, sessionId: payload.sessionId, aiTool: payload.aiTool, mode: 'auto' });
    });
    document.getElementById('btn-resume-cli')?.addEventListener('click', () => {
      vscode.postMessage({ type: 'jumpClientSession', dialogId: payload.dialogId, sessionId: payload.sessionId, aiTool: payload.aiTool, mode: 'cli' });
    });
    document.getElementById('btn-open-raw')?.addEventListener('click', () => {
      vscode.postMessage({ type: 'openLocalFile', filePath: payload.filePath });
    });
    document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('[data-copy-code="true"]');
      if (!btn) return;
      const pre = btn.closest('.code-wrap')?.querySelector('pre code');
      if (pre && navigator.clipboard) {
        navigator.clipboard.writeText(pre.textContent || '');
        btn.textContent = '已复制 ✓';
        setTimeout(() => { btn.textContent = '复制'; }, 1200);
      }
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg && msg.type === 'updateLogPayload' && msg.payload) {
        payload = msg.payload;
        render();
      }
    });

    render();
  </script>
</body>
</html>`;
}
