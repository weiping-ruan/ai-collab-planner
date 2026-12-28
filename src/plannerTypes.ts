// 从 plannerCore.ts 拆出：宿主接口、网页消息类型与 AI 任务相关常量（plannerCore 会原样重新导出，外部引用路径不变）
import {
  AiActivityJobKind,
  AiActivityJobSummary,
  AntigravityImportModalPayload,
  AntigravityImportModalResult,
  AntigravityProjectPickerPayload,
  AntigravityProjectPickerResult,
  ApplySessionOutlineResult,
  BatchSyncPromptsModalPayload,
  BatchSyncPromptsModalResult,
  LogReaderPayload,
  PasteAiReplyModalPayload,
  SessionOutlineJobSummary,
  SessionOutlineModalPayload,
  SyncDialogPromptsModalPayload,
  SyncPromptsPickerResult
} from './dialogLogReader';
import {
  AttachmentScope,
  GroupKind,
  NodeReference,
  PlanDialog,
  PlannerState,
  TaskProjectLink,
  TodoLimitModalPayload,
  TodoLimitModalResult,
  resolveGroupKind
} from './store';

export interface WebviewLike {
  cspSource: string;
  postMessage(message: unknown): PromiseLike<boolean> | boolean;
}

export interface QuickPickItemLike {
  label: string;
  description?: string;
  detail?: string;
}

export interface PlannerHost {
  getWorkspaceRoots(): string[];
  getGlobalPref<T>(key: string): T | undefined;
  setGlobalPref(key: string, value: unknown): Promise<void> | void;
  toViewUri(webview: WebviewLike, filePath: string): string;
  refreshViewResourceRoots?(viewId: string, extraPaths: string[]): void;
  ensureSidebarVisible(): Promise<void> | void;
  openDetailView(preserveFocus: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string; nodeId?: string }): void;
  updateDetailTitle(title: string): void;
  openTaskDetailView(preserveFocus: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string; subTab?: 'archive' | 'advice'; returnNodeId?: string }): void;
  updateTaskDetailTitle(title: string): void;
  /** 顶栏「主题设置」页签轻提示：仅当检测到模块路径失效或新目录时亮起 */
  updateTaskDetailAlert?(taskId: string, hasChanges: boolean): void;
  openDialogView(preserveFocus: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string; dialogId?: string }): void;
  updateDialogTitle(title: string): void;
  openLogReaderView(payload: LogReaderPayload, title: string): void;
  openMarkdownExport(taskTitle: string, markdown: string): Promise<void> | void;
  showInfo(message: string): Promise<void> | void;
  showWarning(message: string, options: { modal?: boolean }, ...buttons: string[]): Promise<string | undefined>;
  showConfirmModal(message: string, buttons: string[]): Promise<string | undefined>;
  showError(message: string): Promise<void> | void;
  showInputBox(options: {
    title?: string;
    prompt?: string;
    value?: string;
    placeHolder?: string;
  }): Promise<string | undefined>;
  showQuickPick<T extends QuickPickItemLike>(
    items: T[],
    options: {
      title?: string;
      placeHolder?: string;
      matchOnDescription?: boolean;
      matchOnDetail?: boolean;
    }
  ): Promise<T | undefined>;
  showSyncPromptsPicker?(payload: SyncDialogPromptsModalPayload): Promise<SyncPromptsPickerResult | undefined>;
  showBatchSyncPromptsPicker?(payload: BatchSyncPromptsModalPayload): Promise<BatchSyncPromptsModalResult | undefined>;
  showAntigravityImportModal?(payload: AntigravityImportModalPayload): Promise<AntigravityImportModalResult | undefined>;
  showAntigravityProjectPicker?(payload: AntigravityProjectPickerPayload): Promise<AntigravityProjectPickerResult | undefined>;
  showSessionOutlinePreviewModal?(payload: SessionOutlineModalPayload): Promise<ApplySessionOutlineResult | undefined>;
  showPasteAiReplyModal?(payload: PasteAiReplyModalPayload): Promise<string | undefined>;
  showTodoLimitModal?(payload: TodoLimitModalPayload): Promise<TodoLimitModalResult | undefined>;
  openSettings?(): void;
  updateOutlineJobs?(jobs: SessionOutlineJobSummary[]): void;
  notifyOutlineJobDone?(job: SessionOutlineJobSummary): void;
  updateAiJobs?(jobs: AiActivityJobSummary[]): void;
  notifyAiJobDone?(job: AiActivityJobSummary): void;
  showOpenDialog(options: {
    canSelectMany?: boolean;
    canSelectFiles?: boolean;
    canSelectFolders?: boolean;
    openLabel?: string;
    filters?: Record<string, string[]>;
  }): Promise<string[] | undefined>;
  showSaveDialog(options: {
    defaultPath?: string;
    filters?: Record<string, string[]>;
    saveLabel?: string;
  }): Promise<string | undefined>;
  clipboardReadText(): Promise<string>;
  clipboardWriteText(text: string): Promise<void>;
  openExternalUrl(url: string): Promise<boolean>;
  openLocalFile(filePath: string): Promise<void>;
  jumpToProjectPath(resolvedPath: string, taskTitle: string): Promise<void>;
  runCliInTerminal(command: string, terminalName: string, cwd?: string): Promise<'reused' | 'created'>;
  activateAppAndSearch?(appName: string): Promise<'opened-and-pasted' | 'no-accessibility' | 'failed'>;
  getOtherOpenWindowTaskIds?(): string[];
  tryFocusExistingTaskWindow?(
    taskId: string,
    opts?: {
      dialogId?: string;
      nodeId?: string;
      openDialogOverview?: boolean;
      openTaskDetailSubTab?: 'archive' | 'advice';
      openDetail?: boolean;
      openInSplit?: boolean;
    }
  ): boolean;
  focusTaskWindowAndCloseSelf?(taskId: string): boolean;
  openTaskWindow?(taskId: string): Promise<void> | void;
}

export interface WebviewMessage {
  type: string;
  state?: PlannerState;
  sourceId?: string;
  text?: string;
  taskId?: string;
  sourceTaskId?: string;
  targetTaskId?: string;
  parentTaskId?: string;
  featureId?: string;
  featureIndex?: number;
  source?: string;
  pastedImages?: Array<{ dataUrl: string; mimeType?: string; fileName?: string }>;
  attachmentPaths?: string[];
  name?: string;
  scenario?: string;
  promptOrConfig?: string;
  taskTitle?: string;
  archived?: boolean;
  projectPath?: string;
  projectLinks?: TaskProjectLink[];
  projectIds?: string[];
  inherit?: boolean;
  linkIndex?: number;
  linkId?: string;
  linkRole?: 'ai' | 'related';
  description?: string;
  pickMode?: 'folder' | 'workspace';
  /** 活动模块表单：选择文件或文件夹追加到路径框 */
  modulePickMode?: 'file' | 'folder';
  nodeId?: string;
  nodeIds?: string[];
  nodeTitle?: string;
  /** 活动模块相关：模块 id / 路径 / 是否仅用于详情页路径体检 */
  moduleId?: string;
  activeModuleId?: string;
  excludedModulePaths?: string[];
  recentFilesDir?: string;
  forDetail?: boolean;
  skipCli?: boolean;
  linkedNodeId?: string;
  linkedNodeTitle?: string;
  contextNote?: string;
  discardFakeNeed?: boolean;
  dialogId?: string;
  dialogIds?: string[];
  sessionId?: string;
  aiTool?: string;
  sectionId?: string;
  groupKey?: string;
  dialogTitle?: string;
  defaultTitleHint?: string;
  initialGroupKind?: GroupKind;
  openEditor?: boolean;
  openInNewTab?: boolean;
  openInSplit?: boolean;
  openDialogOverview?: boolean;
  openDetail?: boolean;
  subTab?: 'archive' | 'advice';
  returnNodeId?: string;
  includeGlobal?: boolean;
  preserveFocus?: boolean;
  preserveClipboard?: boolean;
  scope?: AttachmentScope;
  dataUrl?: string;
  mimeType?: string;
  fileName?: string;
  insertInline?: boolean;
  rawText?: string;
  filePath?: string;
  mode?: string;
  fieldKey?: string;
  field?: 'promptText' | 'waitingNotes';
  value?: string;
  refs?: NodeReference[];
  hasRefsPatch?: boolean;
  updatedAt?: number;
  engine?: string;
  promptText?: string;
  promptDraft?: string;
  targetAiTool?: string;
  includeDialogContext?: boolean;
  adviseMode?: 'local' | 'cli' | 'auto';
  forceCli?: boolean;
  silent?: boolean;
  customPrompt?: string;
  resumeSessionId?: string;
  followUpNote?: string;
  externalRawOutput?: string;
  previewPromptOnly?: boolean;
  runId?: string;
  forceRerun?: boolean;
  jobKey?: string;
  aiJobKind?: AiActivityJobKind;
  manualFallback?: boolean;
  maxTopLevelTodos?: number;
  intentLabel?: string;
  canAttachAsChild?: boolean;
  itemKey?: string;
  itemName?: string;
  triggerText?: string;
  toolLabel?: string;
  saveGlobally?: boolean;
  archiveIntent?: 'single' | 'batch-client' | 'sync-client';
  archiveSource?: 'sidebar' | 'dialog';
  directApply?: boolean;
  applyDialogTitle?: boolean;
  autoArchiveOnComplete?: boolean;
}

export interface UnorganizedDialogCheckOptions {
  /** 当前该 Session 内所有节点 ID（可选，用于识别删旧增新等新增需求指令场景） */
  nodeIds?: string[];
  /** 已归属到现有分段的节点 ID（可选，用于旧版已分段 Session 识别混入的未分段新节点） */
  sectionedNodeIds?: string[];
  /** 本地原对话中尚未补录到本软件的新指令轮数（可选，≥1 即视为有新对话、不算已整理） */
  unsyncedPromptCount?: number;
}

/** 排除末尾尚未发出的草稿节点：草稿不属于已发送的需求指令，不参与未整理计数与整理覆盖判定。 */
export function getOrganizableDialogNodes<T extends { isSentLocked?: boolean; status?: string }>(
  nodes: T[] | null | undefined
): T[] {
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

export function wasSessionPreviouslyOrganized(
  dlg: Partial<PlanDialog> | null | undefined
): boolean {
  if (!dlg || resolveGroupKind(dlg) === 'topic') return false;
  if (typeof dlg.outlineAppliedAt === 'number' && dlg.outlineAppliedAt > 0) return true;
  if (Array.isArray(dlg.sections) && dlg.sections.length > 0) return true;
  return false;
}

export function isUnorganizedSessionDialog(
  dlg: Partial<PlanDialog> | null | undefined,
  nodeCount: number,
  opts?: UnorganizedDialogCheckOptions
): boolean {
  if (!dlg || resolveGroupKind(dlg) === 'topic') return false;
  const safeCount = Number.isFinite(nodeCount) && nodeCount > 0 ? Math.floor(nodeCount) : 0;
  const unsynced =
    opts &&
    typeof opts.unsyncedPromptCount === 'number' &&
    Number.isFinite(opts.unsyncedPromptCount) &&
    opts.unsyncedPromptCount > 0
      ? Math.floor(opts.unsyncedPromptCount)
      : 0;
  if (safeCount + unsynced < 1) return false;
  if (unsynced > 0) return true;
  if (typeof dlg.outlineAppliedAt === 'number' && dlg.outlineAppliedAt > 0) {
    const baseCount =
      typeof dlg.outlineNodeCount === 'number' && dlg.outlineNodeCount >= 0 ? dlg.outlineNodeCount : 0;
    if (safeCount > baseCount) return true;
    if (
      Array.isArray(dlg.outlineNodeIds) &&
      dlg.outlineNodeIds.length > 0 &&
      opts &&
      Array.isArray(opts.nodeIds)
    ) {
      const covered = new Set(dlg.outlineNodeIds);
      if (opts.nodeIds.some((id) => Boolean(id) && !covered.has(id))) return true;
    }
    return false;
  }
  if (
    typeof dlg.outlineNodeCount === 'number' &&
    dlg.outlineNodeCount >= 0 &&
    safeCount > dlg.outlineNodeCount
  ) {
    return true;
  }
  if (Array.isArray(dlg.sections) && dlg.sections.length > 0) {
    if (opts && Array.isArray(opts.sectionedNodeIds)) {
      if (Array.isArray(opts.nodeIds) && opts.nodeIds.length > 0) {
        const sectioned = new Set(opts.sectionedNodeIds);
        return opts.nodeIds.some((id) => Boolean(id) && !sectioned.has(id));
      }
      return safeCount > opts.sectionedNodeIds.length;
    }
    return false;
  }
  return true;
}

export const ANALYSIS_ENGINE_STATE_KEY = 'aiCollabPlanner.analysisEngine';
export const OUTLINE_JOBS_STATE_KEY = 'aiCollabPlanner.savedOutlineJobs.v1';
export const AI_ACTIVITY_JOBS_STATE_KEY = 'aiCollabPlanner.aiActivityJobs.v1';
