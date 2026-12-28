import {
  execFile
} from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  abortActiveCliRun,
  AiActivityJobKind,
  AiActivityJobRecord,
  AnalysisEngineId,
  AntigravityImportModalResult,
  buildClientJumpPlan,
  classifyContextLoadLevel,
  ClientJumpMode,
  ClientSessionLiveStatus,
  computeRelayPromptFingerprint,
  countUnimportedAntigravitySessionsAsync,
  detectDialogOrderMismatch,
  ExtractedUserPromptCandidate,
  extractSyncableUserPromptsFromLog,
  findUnmatchedLocalSentNodes,
  getContextCacheCooldownMs,
  listAntigravityProjects,
  listAntigravitySessionsForImport,
  listAvailableAnalysisEngines,
  listRecentAntigravitySessionsForProjects,
  suggestAntigravityProjectsForDirs,
  LogReaderPayload,
  parseDialogLogFile,
  readClientSessionLiveStatusAsync,
  readSidebarDialogsLiveMetaAsync,
  SidebarDialogLiveMeta,
  resolveAvailableAnalysisCli,
  resolveTerminalCwdFromProjectPath,
  runInteractiveCliAnalysisPrompt,
  SyncPromptsPickerResult
} from './dialogLogReader';
import {
  buildInstructionAdviceCliPrompt,
  buildLocalInstructionAdvice,
  buildSkillDeepStudyPrompt,
  getBuiltinCommandStudySource,
  getDialogNodesInSidebarOrder,
  parseCliInstructionAdviceOutput,
  parseSkillDeepStudyOutput
} from './aiCommandAdvisor';
import {
  loadStudioLibraryIndexSafe,
  scanTaskAiConfig
} from './aiConfigScanner';
import {
  AttachmentKind,
  AttachmentScope,
  BackupImportMode,
  BackupSnapshotInfo,
  ExternalOverwriteEvent,
  GroupKind,
  PlanAttachment,
  PlanDialog,
  PlannerState,
  PlannerStore,
  PlannerStoreLike,
  PlannerTask,
  PlanNode,
  TodoLimitModalItem,
  TodoLimitModalPayload,
  createEmptyTask,
  createNode,
  ensureTaskDialogs,
  findDuplicateDialogSessionOwner,
  findNodeById,
  findOrCreateTopicInbox,
  formatDuplicateSessionOwnerLabel,
  getDialogDisplayLabel,
  getEffectiveTaskAgyProjectIds,
  getEffectiveTaskAiProjectPath,
  getEffectiveTaskProjectLinks,
  getGroupDisplayIcon,
  getInheritedParentTask,
  getNodeDisplayTitle,
  getTopLevelTodoLimitStatus,
  isAntigravityToolName,
  moveActiveModuleToTask,
  moveGroupToTask,
  moveNodesToTask,
  normalizeAgyProjectIds,
  normalizeDialogWorkspacePaths,
  normalizeMaxTopLevelTodos,
  normalizeTaskProjectPath,
  getNodeActiveModuleIds,
  pickPreferredDefaultNodeId,
  reconcileState,
  removeActiveModuleFromTask,
  resolveGroupKind,
  resolveMaxTopLevelTodos,
  splitTaskProjectLinksByRole,
  taskToMarkdown,
  uid
} from './store';
import {
  findLocalDialogLogFile
} from './plannerSyncHelpers';
import { PlannerOutlineFlowsBase } from './plannerOutlineFlows';
import {
  checkTaskModulesHealthAsync,
  clearModuleHealthCache,
  collectModuleSyncProposalsAsync,
  formatModuleContextNotesBlock,
  getGitHeadShortAsync,
  getPrimaryModuleRootPath,
  mergeCopyAttachmentPaths,
  resolveModuleContextNotesForCopy,
  scanRecentModuleFilesAsync
} from './plannerModules';
import {
  WebviewLike,
  PlannerHost,
  WebviewMessage
} from './plannerTypes';
import {
  getAttachmentDir,
  isImagePath,
  createAttachmentId,
  saveBase64ImageAttachment,
  parseAttachmentCandidates,
  resolveUserFilePath
} from './plannerAttachments';

export { findLocalDialogLogFile };
export * from './plannerTypes';
export * from './plannerAttachments';

function formatPathForTerminalHost(filePath: string): string {
  const raw = String(filePath || '').trim();
  if (!raw) return '';
  if (/[\s"'()$&!*?;<>|]/.test(raw) || raw.indexOf('`') !== -1) {
    return '"' + raw.replace(/"/g, '\\"') + '"';
  }
  return raw;
}

function getNodeAttachmentsByScopeHost(node: PlanNode, scope: AttachmentScope): PlanAttachment[] {
  const list: PlanAttachment[] = node && Array.isArray(node.attachments) ? node.attachments : [];
  const targetScope = scope || 'prompt';
  return list.filter((att) => att && att.path && ((att.scope || 'prompt') === targetScope));
}

function appendAttachmentsForTerminalHost(
  bodyText: string,
  node: PlanNode,
  scope: AttachmentScope,
  extraPaths: string[] = [],
  task?: PlannerTask | null
): string {
  let text = String(bodyText || '');
  if (task && node) {
    const notes = resolveModuleContextNotesForCopy({ task, node, scope, bodyText: text });
    if (notes.length > 0) {
      const noteBlock = formatModuleContextNotesBlock(notes);
      text = text.trim() ? (text.replace(/\s+$/, '') + '\n\n' + noteBlock) : noteBlock;
    }
  }
  const atts = getNodeAttachmentsByScopeHost(node, scope || 'prompt');
  const rawPaths: string[] = [];
  const seen = new Set<string>();
  for (const p of [...extraPaths, ...atts.map((a) => a.path)]) {
    const raw = String(p || '').trim();
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    rawPaths.push(raw);
  }
  if (rawPaths.length === 0) return text;
  const unmentioned = rawPaths.filter((raw) => {
    const formatted = formatPathForTerminalHost(raw);
    return raw && !text.includes(raw) && (!formatted || !text.includes(formatted));
  });
  if (unmentioned.length === 0) return text;
  const block =
    '[附件路径（可直接供终端 AI 读取）]\n' +
    unmentioned.map((p) => formatPathForTerminalHost(p)).join('\n');
  return text.trim() ? (text.replace(/\s+$/, '') + '\n\n' + block) : block;
}

function extractPromptFirstLineHost(promptText: string): string {
  const lines = String(promptText || '').split(/\r?\n/);
  for (const raw of lines) {
    const cleaned = raw
      .trim()
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*•]\s*(?:\[(?: |x|X)\]\s*)?/, '')
      .replace(/^\d+(?:\.\d+)*[、.)]\s*/, '')
      .replace(/^[⏳✅✓○◉◷↻⏸✕🔒]+\s*/g, '')
      .replace(/^\[弃\]\s*/, '')
      .replace(/^(?:需求|目标|任务)[:：]\s*/, '')
      .trim();
    if (cleaned) return cleaned.length > 42 ? cleaned.slice(0, 42) + '…' : cleaned;
  }
  return '';
}

function getNodeRefLabelHost(node: PlanNode): string {
  if (!node) return '未命名需求';
  const title = String(node.title || '').trim();
  if (title) return title;
  const first = extractPromptFirstLineHost(node.promptText);
  if (first) return first;
  const waitFirst = extractPromptFirstLineHost(node.waitingNotes || '');
  return waitFirst || '未命名需求';
}

function findNodeAcrossTasksHost(
  tasks: PlannerTask[],
  targetNodeId: string
): { task: PlannerTask; node: PlanNode } | null {
  const id = String(targetNodeId || '').trim();
  if (!id || !Array.isArray(tasks)) return null;
  for (const t of tasks) {
    if (!t || !Array.isArray(t.nodes)) continue;
    const hit = findNodeById(t.nodes, id);
    if (hit) return { task: t, node: hit };
  }
  return null;
}

function resolvePromptWithRefsHost(
  bodyText: string,
  ownerNode: PlanNode,
  tasks: PlannerTask[],
  scope: AttachmentScope = 'prompt'
): string {
  let out = String(bodyText || '');
  const allTasks = Array.isArray(tasks) ? tasks : [];
  const targetScope: AttachmentScope = scope === 'waiting' ? 'waiting' : 'prompt';
  const refs = (ownerNode && Array.isArray(ownerNode.refs) ? ownerNode.refs : []).filter(
    (r) => Boolean(r && r.nodeId && ((r.scope || 'prompt') === targetScope))
  );
  if (refs.length === 0 && !out.includes('[[node:') && !/\bnode_[a-zA-Z0-9_]{6,}\b/.test(out)) {
    return out;
  }

  const orderedTargets: Array<{
    idx: number;
    node: PlanNode;
    task: PlannerTask;
    fullLabel: string;
    taskTitle: string;
    stepTag: string;
  }> = [];
  const targetIndexByNodeId = new Map<string, (typeof orderedTargets)[number]>();
  const ensureTargetEntry = (targetNodeId: string) => {
    if (targetIndexByNodeId.has(targetNodeId)) return targetIndexByNodeId.get(targetNodeId)!;
    const hit = findNodeAcrossTasksHost(allTasks, targetNodeId);
    if (!hit || !hit.node || (ownerNode && hit.node.id === ownerNode.id)) return null;
    const idx = orderedTargets.length + 1;
    const fullLabel = getNodeRefLabelHost(hit.node);
    const taskTitle = String((hit.task && hit.task.title) || '当前任务').trim();
    let stepNum = 0;
    const dlgId = hit.node.dialogId || '';
    if (dlgId) {
      const ordered = getDialogNodesInSidebarOrder(hit.task, dlgId);
      const pos = ordered.findIndex((n) => n.id === hit.node.id);
      if (pos >= 0) stepNum = pos + 1;
    }
    if (stepNum <= 0) {
      const pos = (hit.task.nodes || []).findIndex((n) => n.id === hit.node.id);
      if (pos >= 0) stepNum = pos + 1;
    }
    const stepTag = stepNum > 0 ? '#' + stepNum : '';
    const item = { idx, node: hit.node, task: hit.task, fullLabel, taskTitle, stepTag };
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

  out = out.replace(
    /\[\[node:([a-zA-Z0-9_-]+)\]\]|\b(node_[a-zA-Z0-9_]{6,})\b/g,
    (full, wrappedId: string | undefined, bareId: string | undefined) => {
      const id = wrappedId || bareId || '';
      const entry = ensureTargetEntry(id);
      if (!entry) return full;
      return '「关联需求：' + entry.fullLabel + '（见下方引用 #' + entry.idx + '）」';
    }
  );

  if (orderedTargets.length === 0) return out;

  const refBlocks = orderedTargets.map((item) => {
    const pText = String(item.node.promptText || '').trim();
    const wText = String(item.node.waitingNotes || '').trim();
    const head =
      item.idx +
      '. [' +
      (item.stepTag ? item.stepTag + ' ' : '') +
      item.fullLabel +
      ']（所属任务：' +
      item.taskTitle +
      '）：';
    const bodyParts: string[] = [];
    if (pText) bodyParts.push(pText);
    if (wText) bodyParts.push('（备注说明：' + wText + '）');
    if (bodyParts.length === 0) bodyParts.push('（该关联需求暂未填写正文内容）');
    return head + '\n' + bodyParts.join('\n');
  });

  const section = '[关联需求引用内容]\n' + refBlocks.join('\n\n');
  return out.trim() ? (out.replace(/\s+$/, '') + '\n\n' + section) : section;
}

export interface SplitDraftNodeToNewDialogResult {
  taskId: string;
  dialogId: string;
  nodeId: string;
}

/**
 * 把一条尚未发出、且仍挂在已有 Session 下的草稿节点，无损迁移到同主题下新开的干净 Session。
 * - 正文、标题、附件、关联、标签等节点字段原样保留，只切换归属与 Session ID；
 * - 新 Session 的 sessionId 为空、dialogMode = 'new'，等待用户之后绑定真实 Session；
 * - 若原父节点也在旧 Session 内，迁移后自动提升为顶层，避免跨 Session 形成悬空父子关系。
 */
export function splitDraftNodeToNewDialog(
  state: PlannerState,
  nodeId: string
): SplitDraftNodeToNewDialogResult | null {
  if (!state || !Array.isArray(state.tasks) || !nodeId) return null;
  for (const task of state.tasks) {
    if (!task || !Array.isArray(task.nodes)) continue;
    const node = findNodeById(task.nodes, nodeId);
    if (!node) continue;
    const oldDialog = (task.dialogs || []).find((d) => d.id === node.dialogId);
    if (!oldDialog || resolveGroupKind(oldDialog) === 'topic') return null;
    if (!(oldDialog.sessionId || '').trim()) return null;
    if (node.status === 'done' || node.isSentLocked) return null;

    const inheritedTool = (oldDialog.aiTool || node.aiTool || '').trim();
    const inheritedWorkspacePaths = isAntigravityToolName(inheritedTool)
      ? normalizeDialogWorkspacePaths(oldDialog.workspacePaths)
      : undefined;
    const newDialog: PlanDialog = {
      id: uid('dlg'),
      sessionId: '',
      isNew: false,
      kind: 'dialog',
      lastActiveAt: Date.now(),
      ...(inheritedTool ? { aiTool: inheritedTool } : {}),
      ...(inheritedWorkspacePaths ? { workspacePaths: inheritedWorkspacePaths } : {})
    };
    if (!Array.isArray(task.dialogs)) task.dialogs = [];
    task.dialogs.push(newDialog);

    node.dialogId = newDialog.id;
    node.sessionId = '';
    node.dialogMode = 'new';
    if (inheritedTool && node.aiTool === inheritedTool) {
      delete node.aiTool;
    }
    if (node.parentId) {
      const parent = findNodeById(task.nodes, node.parentId);
      if (parent && parent.dialogId === oldDialog.id) {
        node.parentId = '';
        if (node.growthKind === 'deepen') node.growthKind = 'main';
      }
    }
    const now = Date.now();
    node.updatedAt = now;
    task.updatedAt = now;
    return { taskId: task.id, dialogId: newDialog.id, nodeId: node.id };
  }
  return null;
}

export class PlannerMessenger extends PlannerOutlineFlowsBase {
  protected readonly targets = new Map<string, WebviewLike>();
  protected lastSourceId: string | undefined;
  protected selectedNodeId: string | null = null;
  private selectedDialogId: string | null = null;
  private selectedTaskDetailId: string | null = null;
  private detailOpen = false;
  private taskDetailOpen = false;
  private dialogOpen = false;
  private lastPatchSourceId: string | undefined;
  private recentTextPatches = new Map<
    string,
    {
      sourceId: string;
      field: 'promptText' | 'waitingNotes';
      prevValue: string;
      value: string;
      updatedAt: number;
      atMs: number;
    }
  >();
  private pendingSidebarMessages: Array<Record<string, unknown>> = [];
  private sidebarLiveMetaCache = new Map<string, {
    at: number;
    value: { byDialogId: Record<string, SidebarDialogLiveMeta>; unimportedNewSessionCount: number; hasBoundAgyProject: boolean };
  }>();
  private sidebarLiveMetaInFlight = new Map<string, Promise<{
    byDialogId: Record<string, SidebarDialogLiveMeta>;
    unimportedNewSessionCount: number;
    hasBoundAgyProject: boolean;
  }>>();
  private dialogClientStatusCache = new Map<string, { at: number; value: ClientSessionLiveStatus }>();
  private dialogClientStatusInFlight = new Map<string, Promise<ClientSessionLiveStatus>>();

  constructor(
    protected readonly store: PlannerStore | PlannerStoreLike,
    protected readonly host: PlannerHost
  ) {
    super();
    store.onDidChange((state) => {
      this.sidebarLiveMetaCache.clear();
      this.dialogClientStatusCache.clear();
      this.broadcastState(state, this.lastSourceId);
      this.lastSourceId = undefined;
      this.syncDetailTitle(state);
      this.syncTaskDetailTitle(state);
      this.syncDialogTitle(state);
    });
    store.onDidPatchNodeText?.((patch) => {
      this.sidebarLiveMetaCache.clear();
      this.dialogClientStatusCache.clear();
      const sourceId = this.lastPatchSourceId;
      this.lastPatchSourceId = undefined;
      for (const [viewId, webview] of this.targets.entries()) {
        if (sourceId && viewId === sourceId) continue;
        void webview.postMessage({
          type: 'nodeTextPatched',
          taskId: patch.taskId,
          nodeId: patch.nodeId,
          field: patch.field,
          value: patch.value,
          ...(patch.hasRefsPatch ? { hasRefsPatch: true, refs: patch.refs } : {}),
          updatedAt: patch.updatedAt,
          sourceId
        });
      }
      if (patch.field === 'promptText' && this.selectedNodeId === patch.nodeId) {
        this.syncDetailTitle();
      }
    });
    store.onDidDetectExternalOverwrite((evt) => {
      void this.notifyExternalOverwrite(evt);
    });
  }

  setDetailOpenState(open: boolean): void {
    this.detailOpen = open;
    if (open) {
      this.syncDetailTitle();
    }
  }

  setTaskDetailOpenState(open: boolean): void {
    this.taskDetailOpen = open;
    if (open) {
      this.syncTaskDetailTitle();
    }
  }

  setDialogOpenState(open: boolean): void {
    this.dialogOpen = open;
    if (open) {
      this.syncDialogTitle();
    }
  }

  getSelectedNodeId(): string | null {
    return this.selectedNodeId;
  }

  getSelectedDialogId(): string | null {
    return this.selectedDialogId;
  }

  focusTargetInActiveTask(opts?: {
    dialogId?: string;
    nodeId?: string;
    openDialogOverview?: boolean;
    openTaskDetailSubTab?: 'archive' | 'advice';
    openDetail?: boolean;
    openInSplit?: boolean;
  }): void {
    const state = this.store.getState();
    const targetTask = state.tasks.find((t) => t.id === state.activeTaskId) ?? state.tasks[0];
    if (!targetTask) return;
    const requestedDlgId = (opts?.dialogId || '').trim();
    const hasRequestedDlg = Boolean(requestedDlgId && targetTask.dialogs?.some((d) => d.id === requestedDlgId));
    const resolvedDlgId = hasRequestedDlg ? requestedDlgId : (targetTask.dialogs?.[0]?.id ?? null);
    const requestedNodeId = (opts?.nodeId || '').trim();
    const hasRequestedNode = Boolean(requestedNodeId && targetTask.nodes?.some((n) => n.id === requestedNodeId));
    const dlgNode = hasRequestedDlg ? targetTask.nodes?.find((n) => n.dialogId === requestedDlgId) : undefined;
    this.selectedNodeId = hasRequestedNode ? requestedNodeId : (dlgNode?.id ?? pickPreferredDefaultNodeId(targetTask) ?? null);
    this.selectedDialogId = resolvedDlgId;
    this.selectedTaskDetailId = targetTask.id;
    this.broadcastSelection();
    this.broadcastDialogSelection();
    this.broadcastTaskDetailSelection();
    this.syncTaskDetailTitle(state);
    if (opts?.openDialogOverview && resolvedDlgId) {
      this.openDialogPanel(resolvedDlgId, false, {
        taskId: targetTask.id,
        ...(opts?.openInSplit ? { openInSplit: true } : {})
      });
    } else if (opts?.openInSplit && !hasRequestedNode && resolvedDlgId) {
      this.openDialogPanel(resolvedDlgId, false, {
        taskId: targetTask.id,
        openInSplit: true
      });
    }
    if (opts?.openTaskDetailSubTab) {
      this.openTaskDetailPanel(targetTask.id, false, { subTab: opts.openTaskDetailSubTab });
    }
    if (opts?.openDetail && this.selectedNodeId) {
      this.openDetailPanel(this.selectedNodeId, false, {
        taskId: targetTask.id,
        ...(opts?.openInSplit ? { openInSplit: true } : {})
      });
    }
  }

  private tryRedirectToOpenTaskWindow(
    webview: WebviewLike | undefined,
    targetTaskId: string,
    opts?: {
      dialogId?: string;
      nodeId?: string;
      openDialogOverview?: boolean;
      openTaskDetailSubTab?: 'archive' | 'advice';
      openDetail?: boolean;
      openInSplit?: boolean;
    }
  ): boolean {
    if (!targetTaskId || !this.host.tryFocusExistingTaskWindow) return false;
    const focused = this.host.tryFocusExistingTaskWindow(targetTaskId, opts);
    if (!focused) return false;
    const task = this.store.getState().tasks.find((t) => t.id === targetTaskId);
    const label = task?.title || '该主题';
    if (webview) {
      void webview.postMessage({
        type: 'toastMessage',
        text: `🪟 「${label}」已在另一个独立窗口打开，已为你切过去（同一主题只保留 1 个窗口）`
      });
    }
    return true;
  }

  private async postOrQueueSidebar(message: Record<string, unknown>): Promise<void> {
    if (!this.targets.has('sidebar')) {
      this.pendingSidebarMessages.push(message);
      await this.host.ensureSidebarVisible();
    } else {
      await this.host.ensureSidebarVisible();
    }
    const sidebarWebview = this.targets.get('sidebar');
    if (sidebarWebview) {
      this.pendingSidebarMessages = this.pendingSidebarMessages.filter((m) => m !== message);
      await sidebarWebview.postMessage(message);
    }
  }

  async toggleSidebarSearch(): Promise<void> {
    await this.postOrQueueSidebar({ type: 'toggleSearch' });
  }

  async openTaskInfoEditor(taskId?: string): Promise<void> {
    const targetId = taskId ?? this.store.getActiveTask()?.id ?? null;
    this.openTaskDetailPanel(targetId, false, { subTab: 'archive' });
  }

  registerWebview(viewId: string, webview: WebviewLike): () => void {
    this.targets.set(viewId, webview);
    if (viewId === 'detail') this.setDetailOpenState(true);
    if (viewId === 'taskDetail') this.setTaskDetailOpenState(true);
    if (viewId === 'dialog') this.setDialogOpenState(true);
    return () => {
      this.targets.delete(viewId);
      if (viewId === 'detail') this.detailOpen = false;
      if (viewId === 'taskDetail') this.taskDetailOpen = false;
      if (viewId === 'dialog') this.dialogOpen = false;
    };
  }

  openDetailPanel(nodeId?: string | null, preserveFocus = true, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string }): void {
    const resolvedTaskId = target?.taskId || this.store.getActiveTask()?.id || undefined;
    if (target?.openInNewTab || target?.openInSplit) {
      this.detailOpen = true;
      this.host.openDetailView(preserveFocus, {
        openInNewTab: Boolean(target?.openInNewTab),
        openInSplit: Boolean(target?.openInSplit),
        taskId: resolvedTaskId,
        nodeId: (nodeId ?? this.selectedNodeId) || undefined
      });
      return;
    }
    if (nodeId !== undefined) {
      this.selectedNodeId = nodeId;
    }
    const wasOpen = this.detailOpen;
    this.detailOpen = true;
    this.host.openDetailView(preserveFocus, {
      taskId: resolvedTaskId,
      nodeId: this.selectedNodeId || undefined
    });
    if (wasOpen) {
      this.broadcastSelection(resolvedTaskId);
    }
    this.syncDetailTitle();
  }

  syncDetailTitle(stateOverride?: PlannerState): void {
    if (!this.detailOpen) return;
    const task =
      stateOverride && stateOverride.tasks.length > 0
        ? (stateOverride.tasks.find((t) => t.id === stateOverride.activeTaskId) ?? stateOverride.tasks[0])
        : this.store.getActiveTask();
    const targetNode = this.selectedNodeId ? findNodeById(task.nodes, this.selectedNodeId) : undefined;
    const title = targetNode ? getNodeDisplayTitle(targetNode) : undefined;
    const taskLabel = (task.title || '').trim();
    const computed = title
      ? (taskLabel ? `详情 · ${title} (${taskLabel})` : `详情 · ${title}`)
      : (taskLabel ? `AI 协作详情 · ${taskLabel}` : 'AI 协作详情');
    this.host.updateDetailTitle(computed);
  }

  openTaskDetailPanel(
    taskId?: string | null,
    preserveFocus = false,
    opts?: { openInNewTab?: boolean; openInSplit?: boolean; subTab?: 'archive' | 'advice'; returnNodeId?: string }
  ): void {
    const resolvedTaskId = taskId ?? this.selectedTaskDetailId ?? this.store.getActiveTask()?.id ?? null;
    if (opts?.openInNewTab || opts?.openInSplit) {
      this.taskDetailOpen = true;
      this.host.openTaskDetailView(preserveFocus, {
        openInNewTab: Boolean(opts?.openInNewTab),
        openInSplit: Boolean(opts?.openInSplit),
        taskId: resolvedTaskId || undefined,
        subTab: opts?.subTab,
        returnNodeId: opts?.returnNodeId
      });
      return;
    }
    if (taskId !== undefined) {
      this.selectedTaskDetailId = taskId;
    } else if (!this.selectedTaskDetailId) {
      this.selectedTaskDetailId = this.store.getActiveTask()?.id ?? null;
    }
    const wasOpen = this.taskDetailOpen;
    this.taskDetailOpen = true;
    this.host.openTaskDetailView(preserveFocus, {
      taskId: this.selectedTaskDetailId || undefined,
      subTab: opts?.subTab,
      returnNodeId: opts?.returnNodeId
    });
    if (wasOpen) {
      this.broadcastTaskDetailSelection(opts?.subTab, opts?.returnNodeId ?? '');
    }
    this.syncTaskDetailTitle();
  }

  syncTaskDetailTitle(stateOverride?: PlannerState): void {
    if (!this.taskDetailOpen) return;
    const allTasks = stateOverride?.tasks?.length ? stateOverride.tasks : this.store.getState().tasks;
    const target =
      (this.selectedTaskDetailId ? allTasks.find((t) => t.id === this.selectedTaskDetailId) : undefined) ||
      (stateOverride?.activeTaskId ? allTasks.find((t) => t.id === stateOverride.activeTaskId) : undefined) ||
      allTasks[0];
    const taskLabel = (target?.title || '').trim();
    const computed = taskLabel ? `🗂 ${taskLabel}` : '🗂 本主题';
    this.host.updateTaskDetailTitle(computed);
  }

  openDialogPanel(dialogId?: string | null, preserveFocus = false, opts?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string }): void {
    const resolvedTaskId = opts?.taskId || this.store.getActiveTask()?.id || undefined;
    const resolvedDialogId = dialogId ?? this.selectedDialogId ?? undefined;
    if (opts?.openInNewTab || opts?.openInSplit) {
      this.dialogOpen = true;
      this.host.openDialogView(preserveFocus, {
        openInNewTab: Boolean(opts?.openInNewTab),
        openInSplit: Boolean(opts?.openInSplit),
        taskId: resolvedTaskId,
        dialogId: resolvedDialogId
      });
      return;
    }
    if (dialogId !== undefined) {
      this.selectedDialogId = dialogId;
    }
    const wasOpen = this.dialogOpen;
    this.dialogOpen = true;
    this.host.openDialogView(preserveFocus, {
      taskId: resolvedTaskId,
      dialogId: this.selectedDialogId || undefined
    });
    if (wasOpen) {
      this.broadcastDialogSelection();
    }
    this.syncDialogTitle();
  }

  syncDialogTitle(stateOverride?: PlannerState): void {
    if (!this.dialogOpen) return;
    const task =
      stateOverride && stateOverride.tasks.length > 0
        ? (stateOverride.tasks.find((t) => t.id === stateOverride.activeTaskId) ?? stateOverride.tasks[0])
        : this.store.getActiveTask();
    const dialogs = Array.isArray(task.dialogs) ? task.dialogs : [];
    const targetDlg =
      (this.selectedDialogId ? dialogs.find((d) => d.id === this.selectedDialogId) : undefined) || dialogs[0];
    let computed: string;
    if (targetDlg) {
      const icon = getGroupDisplayIcon(targetDlg);
      const rawTitle = getDialogDisplayLabel(targetDlg);
      const shortTitle = rawTitle.length > 22 ? rawTitle.slice(0, 22) + '…' : rawTitle;
      const taskLabel = (task.title || '').trim();
      computed = taskLabel ? `📑 ${icon} ${shortTitle} (${taskLabel})` : `📑 ${icon} ${shortTitle}`;
    } else {
      const taskLabel = (task.title || '').trim();
      computed = taskLabel ? `Session 上下文总览 · ${taskLabel}` : 'Session 上下文总览';
    }
    this.host.updateDialogTitle(computed);
  }

  private buildPreviewMapForState(webview: WebviewLike, state: PlannerState): Record<string, string> {
    const uris: Record<string, string> = {};
    const visit = (nodes?: PlanNode[]) => {
      for (const n of nodes || []) {
        for (const a of n.attachments || []) {
          if (a?.kind === 'image' && a.path && !uris[a.path]) {
            uris[a.path] = this.host.toViewUri(webview, a.path);
          }
        }
        if (n.children?.length) visit(n.children);
      }
    };
    for (const t of state.tasks || []) {
      visit(t.nodes);
    }
    return uris;
  }

  private buildPreviewMapForItems(
    webview: WebviewLike,
    items: { path: string; kind: AttachmentKind }[]
  ): Record<string, string> {
    const uris: Record<string, string> = {};
    for (const item of items) {
      if (item.kind === 'image' && item.path) {
        uris[item.path] = this.host.toViewUri(webview, item.path);
      }
    }
    return uris;
  }

  protected refreshDetailResourceRoots(extraPaths: string[]): void {
    if (extraPaths.length === 0) return;
    this.host.refreshViewResourceRoots?.('detail', extraPaths);
  }

  private broadcastState(state: PlannerState, sourceId?: string): void {
    const studioIndex = loadStudioLibraryIndexSafe();
    for (const webview of this.targets.values()) {
      void webview.postMessage({ type: 'stateUpdate', state, sourceId, studioIndex });
      const uris = this.buildPreviewMapForState(webview, state);
      if (Object.keys(uris).length > 0) {
        void webview.postMessage({ type: 'attachmentPreviews', uris, sourceId });
      }
    }
  }

  async syncFromStudioIndexIfNeeded(indexMtimeMs?: number): Promise<void> {
    const current = this.store.getState();
    const target =
      current.tasks.find((t) => t.id === current.activeTaskId) ||
      current.tasks[0];
    if (!target) {
      this.broadcastState(current);
      return;
    }
    const lastScan = target.aiConfig?.snapshot?.scannedAt || 0;
    const shouldRescan = !lastScan || (typeof indexMtimeMs === 'number' && indexMtimeMs > lastScan);
    if (shouldRescan) {
      try {
        const includeGlobal = target.aiConfig?.includeGlobal !== false;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const snapshot = scanTaskAiConfig(target, { includeGlobal, parentTask });
        const nextAi = target.aiConfig ? { ...target.aiConfig } : {};
        nextAi.snapshot = snapshot;
        target.aiConfig = nextAi;
        target.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(current);
        return;
      } catch {
        // fallback to lightweight state broadcast
      }
    }
    this.broadcastState(current);
  }

  protected broadcastSelection(explicitTaskId?: string | null): void {
    const activeTaskId = explicitTaskId ?? this.store.getActiveTask()?.id ?? null;
    for (const webview of this.targets.values()) {
      void webview.postMessage({ type: 'selectionUpdate', nodeId: this.selectedNodeId, taskId: activeTaskId });
    }
  }

  private broadcastDialogSelection(): void {
    const activeTaskId = this.store.getActiveTask()?.id ?? null;
    for (const webview of this.targets.values()) {
      void webview.postMessage({ type: 'dialogSelectionUpdate', dialogId: this.selectedDialogId, taskId: activeTaskId });
    }
  }

  private broadcastTaskDetailSelection(subTab?: 'archive' | 'advice', returnNodeId?: string): void {
    for (const webview of this.targets.values()) {
      void webview.postMessage({
        type: 'taskSelectionUpdate',
        taskId: this.selectedTaskDetailId,
        ...(subTab ? { subTab } : {}),
        ...(typeof returnNodeId === 'string' ? { returnNodeId } : {})
      });
    }
  }

  async createNewTask(initialGroupKind: GroupKind = 'dialog'): Promise<void> {
    const title = await this.host.showInputBox({
      title: '新建任务主题',
      prompt: '输入任务主题名称（留空则使用默认名称）',
      placeHolder: '例如：重构支付回调与幂等校验'
    });
    if (title === undefined) return;
    const current = this.store.getState();
    const task = createEmptyTask(
      title.trim() || '新任务主题',
      initialGroupKind
    );
    const nextState: PlannerState = {
      ...current,
      version: 2,
      activeTaskId: task.id,
      tasks: [task, ...current.tasks]
    };
    this.lastSourceId = undefined;
    this.selectedNodeId = pickPreferredDefaultNodeId(task) ?? null;
    this.selectedDialogId = task.dialogs?.[0]?.id ?? null;
    await this.store.setState(nextState);
    this.broadcastSelection();
    this.broadcastDialogSelection();
  }

  protected getPreferredAnalysisEngine(): AnalysisEngineId {
    return 'claude';
  }

  private async handleTopLevelTodoLimitReached(
    webview: WebviewLike,
    targetTask: PlannerState['tasks'][number],
    pendingIntent: {
      kind: 'addTodo' | 'infoOnly';
      intentLabel: string;
      dialogId?: string;
      promptText?: string;
      attachments?: PlanAttachment[];
      openEditor?: boolean;
    }
  ): Promise<boolean> {
    const curState = this.store.getState();
    const freshTask = curState.tasks.find((t) => t.id === targetTask.id) || targetTask;
    const status = getTopLevelTodoLimitStatus(freshTask, curState, 1);
    if (!status.wouldExceed) {
      return false;
    }

    if (!this.host.showTodoLimitModal) {
      void webview.postMessage({
        type: 'toastMessage',
        text: `⛔ 草稿箱已有 ${status.count} 条草稿（上限 ${status.limit}）：建议先清理或归档再新建（也可在软件设置中调整上限或关闭提醒）`
      });
      return false;
    }

    const collectSubtreeIds = (nodes: PlanNode[], rootId: string): Set<string> => {
      const set = new Set<string>([rootId]);
      let added = true;
      while (added) {
        added = false;
        for (const n of nodes) {
          if (n && n.parentId && set.has(n.parentId) && !set.has(n.id)) {
            set.add(n.id);
            added = true;
          }
        }
      }
      return set;
    };

    const dlgById = new Map((freshTask.dialogs || []).map((d) => [d.id, d]));
    const rawItems: TodoLimitModalItem[] = status.activeTopLevelNodes.map((n) => {
      const dlg = n.dialogId ? dlgById.get(n.dialogId) : undefined;
      const subCount = Math.max(0, collectSubtreeIds(freshTask.nodes || [], n.id).size - 1);
      return {
        nodeId: n.id,
        title: getNodeDisplayTitle(n),
        groupLabel: dlg ? getDialogDisplayLabel(dlg) : '草稿箱',
        status: n.status,
        childCount: subCount
      };
    });

    const payload: TodoLimitModalPayload = {
      taskId: freshTask.id,
      taskTitle: freshTask.title || '当前主题',
      limit: status.limit,
      currentCount: status.count,
      intentLabel: pendingIntent.intentLabel,
      canAttachAsChild: pendingIntent.kind === 'addTodo',
      items: rawItems
    };

    const res = await this.host.showTodoLimitModal(payload);
    if (!res || res.action === 'cancel') {
      return false;
    }
    if (res.action === 'openSettings') {
      this.host.openSettings?.();
      return false;
    }

    const latestState = this.store.getState();
    const latestTask = latestState.tasks.find((t) => t.id === freshTask.id);
    if (!latestTask) return false;
    ensureTaskDialogs(latestTask);

    const resolveTargetDialog = () => {
      const explicit = pendingIntent.dialogId
        ? (latestTask.dialogs || []).find((d) => d.id === pendingIntent.dialogId && !d.archived && resolveGroupKind(d) === 'topic')
        : undefined;
      return explicit || findOrCreateTopicInbox(latestTask);
    };

    const createTodoInTask = (opts: { parentNode?: PlanNode }) => {
      const parent = opts.parentNode;
      const targetDlg = parent
        ? ((latestTask.dialogs || []).find((d) => d.id === parent.dialogId) || resolveTargetDialog())
        : resolveTargetDialog();
      const newNode = createNode({
        title: '',
        growthKind: parent ? 'deepen' : 'main',
        status: 'draft',
        ...(parent ? { parentId: parent.id } : {}),
        dialogId: targetDlg.id,
        dialogMode: 'inherit',
        sessionId: '',
        ...(pendingIntent.promptText ? { promptText: pendingIntent.promptText } : {}),
        ...(pendingIntent.attachments && pendingIntent.attachments.length > 0 ? { attachments: pendingIntent.attachments } : {})
      });
      if (parent) {
        parent.collapsed = false;
        parent.updatedAt = Date.now();
        const subIds = collectSubtreeIds(latestTask.nodes || [], parent.id);
        let lastSubIdx = -1;
        for (let i = 0; i < latestTask.nodes.length; i += 1) {
          if (subIds.has(latestTask.nodes[i].id)) lastSubIdx = i;
        }
        if (lastSubIdx !== -1) latestTask.nodes.splice(lastSubIdx + 1, 0, newNode);
        else latestTask.nodes.push(newNode);
      } else {
        const allDlgNodes = (latestTask.nodes || []).filter((n) => n.dialogId === targetDlg.id);
        const anchor = allDlgNodes[allDlgNodes.length - 1];
        const idx = anchor ? latestTask.nodes.findIndex((n) => n.id === anchor.id) : -1;
        if (idx !== -1) latestTask.nodes.splice(idx + 1, 0, newNode);
        else latestTask.nodes.push(newNode);
      }
      return newNode;
    };

    if (res.action === 'markDone' && res.targetNodeId) {
      const hit = (latestTask.nodes || []).find((n) => n.id === res.targetNodeId);
      if (!hit) return false;
      hit.status = 'done';
      hit.updatedAt = Date.now();
      let createdNode: PlanNode | undefined;
      if (pendingIntent.kind === 'addTodo') {
        createdNode = createTodoInTask({});
      }
      latestTask.updatedAt = Date.now();
      reconcileState(latestState);
      this.lastSourceId = undefined;
      await this.store.setState(latestState);
      this.broadcastState(latestState);
      if (createdNode) {
        this.selectedNodeId = createdNode.id;
        this.broadcastSelection();
        await this.postOrQueueSidebar({ type: 'selectNodeFromHost', nodeId: createdNode.id });
        if (pendingIntent.openEditor !== false) {
          this.openDetailPanel(createdNode.id, false, { taskId: latestTask.id });
        }
      }
      void webview.postMessage({
        type: 'toastMessage',
        text: createdNode
          ? `✓ 已标为已处理「${getNodeDisplayTitle(hit)}」并新建草稿`
          : `✓ 已标为已处理，腾出 1 个草稿位`
      });
      return true;
    }

    if (res.action === 'deleteTodo' && res.targetNodeId) {
      const hit = (latestTask.nodes || []).find((n) => n.id === res.targetNodeId);
      if (!hit) return false;
      const hitTitle = getNodeDisplayTitle(hit);
      const removeSet = collectSubtreeIds(latestTask.nodes || [], hit.id);
      latestTask.nodes = (latestTask.nodes || []).filter((n) => !removeSet.has(n.id));
      let createdNode: PlanNode | undefined;
      if (pendingIntent.kind === 'addTodo') {
        createdNode = createTodoInTask({});
      }
      latestTask.updatedAt = Date.now();
      reconcileState(latestState);
      this.lastSourceId = undefined;
      await this.store.setState(latestState);
      this.broadcastState(latestState);
      if (createdNode) {
        this.selectedNodeId = createdNode.id;
        this.broadcastSelection();
        await this.postOrQueueSidebar({ type: 'selectNodeFromHost', nodeId: createdNode.id });
        if (pendingIntent.openEditor !== false) {
          this.openDetailPanel(createdNode.id, false, { taskId: latestTask.id });
        }
      }
      void webview.postMessage({
        type: 'toastMessage',
        text: createdNode
          ? `🗑 已删除「${hitTitle}」并新建草稿`
          : `🗑 已删除「${hitTitle}」，腾出 1 个草稿位`
      });
      return true;
    }

    if (res.action === 'attachAsChild' && res.targetNodeId && pendingIntent.kind === 'addTodo') {
      const parentNode = (latestTask.nodes || []).find((n) => n.id === res.targetNodeId);
      if (!parentNode) return false;
      const createdNode = createTodoInTask({ parentNode });
      latestTask.updatedAt = Date.now();
      reconcileState(latestState);
      this.lastSourceId = undefined;
      await this.store.setState(latestState);
      this.broadcastState(latestState);
      this.selectedNodeId = createdNode.id;
      this.broadcastSelection();
      await this.postOrQueueSidebar({ type: 'selectNodeFromHost', nodeId: createdNode.id });
      if (pendingIntent.openEditor !== false) {
        this.openDetailPanel(createdNode.id, false, { taskId: latestTask.id });
      }
      void webview.postMessage({
        type: 'toastMessage',
        text: `↳ 已作为子项加入「${getNodeDisplayTitle(parentNode)}」`
      });
      return true;
    }

    return false;
  }

  /**
   * 子主题未配置自己的 AI 库时，启动 AI / 终端默认继承主主题的 AI 库路径；
   * 已显式清空 AI 库（仅剩相关库）时 projectPath 为空，也会回退到主主题。
   */
  private resolveEffectiveAiProjectPath(
    task?: PlannerTask | null,
    allTasks?: PlannerTask[]
  ): string | undefined {
    if (!task) return undefined;
    const list = Array.isArray(allTasks) ? allTasks : this.store.getState().tasks;
    return getEffectiveTaskAiProjectPath(task, getInheritedParentTask(task, list));
  }

  async jumpToTaskProject(rawPath?: string, taskId?: string): Promise<void> {
    const current = this.store.getState();
    const targetTask =
      (taskId ? current.tasks.find((t) => t.id === taskId) : undefined) ||
      current.tasks.find((t) => t.id === current.activeTaskId) ||
      current.tasks[0];
    let candidate = normalizeTaskProjectPath(rawPath ?? '');
    if (!candidate) {
      const parentTask = getInheritedParentTask(targetTask, current.tasks);
      const links = getEffectiveTaskProjectLinks(targetTask, parentTask);
      const aiPath = this.resolveEffectiveAiProjectPath(targetTask, current.tasks);
      // 子主题只有相关库时，把继承来的主主题 AI 库补进候选并置顶
      const candidates = links.slice();
      if (aiPath && !candidates.some((lnk) => normalizeTaskProjectPath(lnk.path) === aiPath)) {
        candidates.unshift({ id: 'ai-inherited', path: aiPath });
      }
      if (candidates.length === 1) {
        candidate = candidates[0].path;
      } else if (candidates.length > 1) {
        const ordered = candidates.slice();
        const aiIdx = aiPath
          ? ordered.findIndex((lnk) => normalizeTaskProjectPath(lnk.path) === aiPath)
          : -1;
        if (aiIdx > 0) {
          const [aiLink] = ordered.splice(aiIdx, 1);
          ordered.unshift(aiLink);
        }
        const picked = await this.host.showQuickPick(
          ordered.map((lnk) => {
            const isAi = Boolean(aiPath) && normalizeTaskProjectPath(lnk.path) === aiPath;
            return {
              label: `📂 ${isAi ? 'AI 库' : (lnk.title || path.basename(lnk.path))}`,
              description: isAi
                ? `${lnk.title || path.basename(lnk.path)} · AI 启动与配置目录`
                : (lnk.title ? path.basename(lnk.path) : undefined),
              detail: lnk.path,
              linkPath: lnk.path
            };
          }),
          {
            title: `选择要打开的关联目录（${targetTask?.title || '当前任务'}）`,
            placeHolder: 'AI 库优先；其余为相关库'
          }
        );
        if (!picked) return;
        candidate = picked.linkPath;
      } else {
        candidate = aiPath ?? normalizeTaskProjectPath(targetTask?.projectPath ?? parentTask?.projectPath ?? '');
      }
    }
    if (!candidate) {
      void this.host.showInfo('当前主题尚未设置关联文件夹，请先在「主题设置」中添加文件夹路径。');
      return;
    }
    const resolvedPath = resolveUserFilePath(candidate);
    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      void this.host.showWarning(`关联项目路径不存在或已被移动：${resolvedPath || candidate}`, { modal: false });
      return;
    }
    await this.host.jumpToProjectPath(resolvedPath, targetTask?.title || path.basename(resolvedPath));
  }

  /**
   * 保存主题的 Antigravity 项目绑定。
   * projectIds === undefined 表示改回「继承主主题」；显式数组（含 []）表示自身设置。
   * 若选中项目带本地目录、且当前主题生效的「AI 库」为空，则自动回填 AI 库 + projectPath。
   */
  private applyTaskAgyProjectSelection(
    current: PlannerState,
    target: PlannerTask,
    projectIds: string[] | undefined
  ): { changed: boolean; autoFilledPath: string } {
    if (projectIds === undefined) {
      if (target.agyProjectIds === undefined) return { changed: false, autoFilledPath: '' };
      delete target.agyProjectIds;
      return { changed: true, autoFilledPath: '' };
    }

    const normIds = normalizeAgyProjectIds(projectIds) ?? [];
    const prevSerialized = JSON.stringify(normalizeAgyProjectIds(target.agyProjectIds));
    const nextSerialized = JSON.stringify(normIds);
    let changed = prevSerialized !== nextSerialized;
    if (changed) target.agyProjectIds = normIds;

    let autoFilledPath = '';
    if (normIds.length > 0) {
      const parentTask = getInheritedParentTask(target, current.tasks);
      const effectiveAiPath = getEffectiveTaskAiProjectPath(target, parentTask);
      if (!effectiveAiPath) {
        const projects = listAntigravityProjects(os.homedir());
        const chosen = projects.find((p) => p.id === normIds[0]);
        const dir = chosen?.folderPaths.find((p) => Boolean(p)) || '';
        if (dir) {
          const split = splitTaskProjectLinksByRole(target);
          const relatedLinks = split.relatedLinks.filter((l) => Boolean((l.path || '').trim()));
          target.projectLinks = [
            { id: split.aiLink?.id || 'ai', path: dir, role: 'ai' },
            ...relatedLinks.filter((l) => l.path !== dir)
          ];
          target.projectPath = dir;
          autoFilledPath = dir;
          changed = true;
        }
      }
    }
    return { changed, autoFilledPath };
  }

  private broadcastAntigravityProjects(webview: WebviewLike, target?: PlannerTask): void {
    const current = this.store.getState();
    const stillExists = target ? current.tasks.find((t) => t.id === target.id) : undefined;
    const effectiveTarget = stillExists || target || current.tasks.find((t) => t.id === current.activeTaskId) || current.tasks[0];
    const projects = listAntigravityProjects(os.homedir());
    const parentTask = effectiveTarget ? getInheritedParentTask(effectiveTarget, current.tasks) : undefined;
    const effectiveProjectIds = effectiveTarget ? getEffectiveTaskAgyProjectIds(effectiveTarget, parentTask) : [];
    const inherited = effectiveTarget ? effectiveTarget.agyProjectIds === undefined && effectiveProjectIds.length > 0 : false;
    const boundDirs = effectiveTarget
      ? Array.from(
          new Set(
            getEffectiveTaskProjectLinks(effectiveTarget, parentTask)
              .filter((l) => l.scanEnabled !== false && Boolean((l.path || '').trim()))
              .map((l) => l.path.trim())
          )
        )
      : [];
    const suggestedProjectIds = suggestAntigravityProjectsForDirs(boundDirs, projects).map((p) => p.id);
    void webview.postMessage({
      type: 'antigravityProjectsResult',
      taskId: effectiveTarget?.id || '',
      projects,
      effectiveProjectIds,
      inherited,
      suggestedProjectIds
    });
  }

  async setTaskArchived(taskId: string | undefined, archived: boolean): Promise<void> {
    const current = this.store.getState();
    const target =
      (taskId ? current.tasks.find((t) => t.id === taskId) : undefined) ||
      (current.activeTaskId ? current.tasks.find((t) => t.id === current.activeTaskId) : undefined);
    if (!target) {
      if (archived) {
        await this.manageArchivedTasks();
      }
      return;
    }

    if (archived) {
      target.archived = true;
    } else {
      delete target.archived;
    }
    target.updatedAt = Date.now();

    const otherOpenSet = new Set(this.host.getOtherOpenWindowTaskIds?.() ?? []);
    let nextActiveTask: PlannerState['tasks'][number] | undefined;
    let shouldCloseDuplicateAfterSave = false;
    if (archived) {
      const remainingActive = current.tasks.filter((t) => t.id !== target.id && !t.archived);
      const distinctActive = remainingActive.find((t) => !otherOpenSet.has(t.id));
      nextActiveTask = distinctActive ?? remainingActive[0];
      if (!distinctActive && remainingActive.length > 0 && otherOpenSet.has(remainingActive[0].id)) {
        shouldCloseDuplicateAfterSave = true;
      }
      if (!nextActiveTask) {
        this.store.clearWindowActiveTask();
      }
    } else {
      if (otherOpenSet.has(target.id)) {
        delete target.archived;
        target.updatedAt = Date.now();
        await this.store.setState(current);
        this.host.tryFocusExistingTaskWindow?.(target.id);
        return;
      }
      nextActiveTask = target;
    }

    this.lastSourceId = undefined;
    this.selectedNodeId = pickPreferredDefaultNodeId(nextActiveTask) ?? null;
    this.selectedDialogId = nextActiveTask?.dialogs?.[0]?.id ?? null;
    this.selectedTaskDetailId = nextActiveTask?.id ?? null;
    await this.store.setState({
      ...current,
      activeTaskId: nextActiveTask?.id ?? ''
    });
    if (shouldCloseDuplicateAfterSave && nextActiveTask) {
      this.host.focusTaskWindowAndCloseSelf?.(nextActiveTask.id);
      return;
    }
    this.broadcastSelection();
    this.broadcastDialogSelection();
    this.broadcastTaskDetailSelection();
    void this.host.showInfo(
      archived
        ? `📦 已归档任务「${target.title || '未命名任务'}」（可在「已归档任务」恢复）`
        : `📤 已恢复任务「${target.title || '未命名任务'}」到活跃列表`
    );
  }

  async toggleActiveTaskArchive(): Promise<void> {
    const current = this.store.getState();
    const target = current.activeTaskId
      ? current.tasks.find((t) => t.id === current.activeTaskId)
      : undefined;
    if (!target) {
      await this.manageArchivedTasks();
      return;
    }
    await this.setTaskArchived(target.id, !Boolean(target.archived));
  }

  async manageArchivedTasks(): Promise<void> {
    const current = this.store.getState();
    const archivedTasks = (current.tasks || []).filter((t) => Boolean(t.archived));
    if (archivedTasks.length === 0) {
      void this.host.showInfo('暂无已归档的任务');
      return;
    }
    const items = archivedTasks.map((t) => {
      const totalNodes = (t.nodes || []).length;
      const doneNodes = (t.nodes || []).filter((n) => n.status === 'done').length;
      return {
        task: t,
        label: `📦 ${t.title || '未命名任务'}`,
        description: `${doneNodes}/${totalNodes} 条${t.projectPath ? ' · 📂 ' + path.basename(t.projectPath) : ''} · 点击恢复`,
        detail: (t.description || '').trim() || t.projectPath || undefined
      };
    });
    const picked = await this.host.showQuickPick(items, {
      title: `已归档任务（${archivedTasks.length} 个）`,
      placeHolder: '选择一个已归档任务，将其恢复到任务列表并打开'
    });
    if (!picked) return;

    await this.setTaskArchived(picked.task.id, false);
  }

  async confirmAndDeleteTask(taskId?: string, taskTitle?: string): Promise<void> {
    const current = this.store.getState();
    const target =
      (taskId ? current.tasks.find((t) => t.id === taskId) : undefined) ||
      current.tasks.find((t) => t.id === current.activeTaskId) ||
      current.tasks[0];
    if (!target) return;
    const displayTitle = taskTitle || target.title || '未命名任务';
    const childTasks = current.tasks.filter((t) => t.id !== target.id && t.parentTaskId === target.id);
    const childHint = childTasks.length > 0
      ? `\n\n注：与它关联的 ${childTasks.length} 个主题不会被删除，将转为独立主题继续保留。`
      : '';
    const choice = await this.host.showWarning(
      `确定要删除主题「${displayTitle}」及其全部对话与草稿吗？此操作不可撤销。${childHint}`,
      { modal: true },
      '删除'
    );
    if (choice !== '删除') return;
    const remaining = current.tasks.filter((t) => t.id !== target.id);
    for (const rem of remaining) {
      if (rem.parentTaskId === target.id) {
        delete rem.parentTaskId;
      }
      const pItems = rem.aiConfig?.productBuiltinAiFeatures;
      if (Array.isArray(pItems)) {
        for (const pItem of pItems) {
          if (pItem.linkedTaskId === target.id) {
            delete pItem.linkedTaskId;
          }
        }
      }
    }
    const otherOpenSet = new Set(this.host.getOtherOpenWindowTaskIds?.() ?? []);
    const keepCurrentActive =
      target.id !== current.activeTaskId && current.activeTaskId
        ? remaining.find((t) => t.id === current.activeTaskId)
        : undefined;
    const distinctFallback =
      remaining.find((t) => !t.archived && !otherOpenSet.has(t.id)) ??
      remaining.find((t) => !otherOpenSet.has(t.id));
    const anyFallback = remaining.find((t) => !t.archived) ?? remaining[0];
    const nextFallback = keepCurrentActive ?? distinctFallback ?? anyFallback;
    const shouldCloseDuplicateAfterDelete =
      !keepCurrentActive && !distinctFallback && Boolean(anyFallback && otherOpenSet.has(anyFallback.id));
    this.lastSourceId = undefined;
    await this.store.setState({
      ...current,
      version: 2,
      activeTaskId: nextFallback?.id ?? '',
      tasks: remaining
    });
    if (shouldCloseDuplicateAfterDelete && nextFallback) {
      this.host.focusTaskWindowAndCloseSelf?.(nextFallback.id);
      return;
    }
    const afterState = this.store.getState();
    const activeAfter = afterState.tasks.find((t) => t.id === afterState.activeTaskId) ?? afterState.tasks[0];
    if (target.id === current.activeTaskId || !keepCurrentActive) {
      this.selectedNodeId = pickPreferredDefaultNodeId(activeAfter) ?? null;
      this.selectedDialogId = activeAfter?.dialogs?.[0]?.id ?? null;
      this.selectedTaskDetailId = activeAfter?.id ?? null;
      this.broadcastSelection();
      this.broadcastDialogSelection();
      this.broadcastTaskDetailSelection();
    }
    void this.host.showInfo(`🗑 已删除主题任务「${displayTitle}」`);
  }

  private async commitCrossTaskCreation(
    webview: WebviewLike,
    sourceTaskId: string | undefined,
    boxOpts: { title: string; prompt: string; value: string; placeHolder: string },
    applyMove: (
      sourceTask: PlannerState['tasks'][number],
      newTask: PlannerState['tasks'][number]
    ) => { movedCount: number; movedIds: Set<string>; summary: string }
  ): Promise<void> {
    if (!sourceTaskId) return;
    const input = await this.host.showInputBox(boxOpts);
    if (input === undefined) return;
    const cleanTitle = input.trim() || boxOpts.value.trim() || '新任务主题';
    const current = this.store.getState();
    const srcIdx = current.tasks.findIndex((t) => t.id === sourceTaskId);
    if (srcIdx === -1) return;
    const sourceTask = current.tasks[srcIdx];
    const newTask = createEmptyTask(cleanTitle, 'topic');
    newTask.nodes = [];
    const result = applyMove(sourceTask, newTask);
    if (result.movedCount <= 0) return;

    current.tasks.splice(srcIdx + 1, 0, newTask);
    if (this.selectedNodeId && result.movedIds.has(this.selectedNodeId)) {
      this.selectedNodeId = pickPreferredDefaultNodeId(sourceTask) ?? null;
    }
    this.lastSourceId = undefined;
    await this.store.setState(current);
    this.broadcastSelection();
    void webview.postMessage({ type: 'toastMessage', text: result.summary });
  }

  async exportActiveTaskMarkdown(taskId?: string): Promise<void> {
    const state = this.store.getState();
    const task = taskId
      ? state.tasks.find((t) => t.id === taskId)
      : this.store.getActiveTask();
    if (!task) return;
    const content = taskToMarkdown(task, state.tagSchema, state.tasks);
    await this.host.openMarkdownExport(task.title || '未命名任务', content);
  }

  private async notifyExternalOverwrite(evt: ExternalOverwriteEvent): Promise<void> {
    const reasonText =
      evt.reason === 'corrupt'
        ? '检测到 planner-state.json 被外部写入损坏/清空'
        : evt.reason === 'starter'
          ? '检测到 planner-state.json 被外部覆盖为示例初始状态'
          : `检测到 planner-state.json 条目数量骤降（${evt.prevSummary.nodeCount} → ${evt.nextSummary?.nodeCount ?? 0}）`;
    const backupHint = evt.backupPath
      ? `，已自动保存原状态快照（${evt.prevSummary.taskCount} 主题 / ${evt.prevSummary.dialogCount} 对话框 / ${evt.prevSummary.nodeCount} 条）`
      : '';
    const action = await this.host.showWarning(
      `⚠️ ${reasonText}${backupHint}`,
      { modal: false },
      '一键撤回还原',
      '忽略'
    );
    if (action === '一键撤回还原' && evt.backupPath && fs.existsSync(evt.backupPath)) {
      const res = await this.store.restoreFromBackupFile(evt.backupPath, 'replace', getAttachmentDir());
      void this.host.showInfo(
        `✅ 已从紧急快照恢复：${res.summary.taskCount} 个主题 / ${res.summary.dialogCount} 个对话框 / ${res.summary.nodeCount} 条需求。`
      );
    }
  }

  private formatBackupSnapshotLabel(info: BackupSnapshotInfo): string {
    const kindLabels: Record<BackupSnapshotInfo['sourceKind'], string> = {
      bak: '最近一次前态 (.bak)',
      'pre-external': '外部覆盖前紧急快照',
      'pre-shrink': '条目骤降前紧急快照',
      'pre-restore': '恢复前自动保护快照',
      hourly: '自动小时滚动快照',
      other: '本地备份快照'
    };
    const d = new Date(info.mtimeMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return `${timeStr} ｜ ${kindLabels[info.sourceKind]}`;
  }

  async exportFullBackup(): Promise<void> {
    const bundle = this.store.exportBackupBundle();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = [
      now.getFullYear(),
      pad(now.getMonth() + 1),
      pad(now.getDate()),
      '-',
      pad(now.getHours()),
      pad(now.getMinutes()),
      pad(now.getSeconds())
    ].join('');
    const defaultDir = path.dirname(this.store.getStorageFilePath());
    const defaultPath = path.join(defaultDir, `ai-collab-planner-backup-${stamp}.json`);

    const targetPath = await this.host.showSaveDialog({
      defaultPath,
      filters: { 'AI Collab Planner 备份包 (*.json)': ['json'] },
      saveLabel: '导出完整备份包'
    });
    if (!targetPath) return;

    const json = `${JSON.stringify(bundle, null, 2)}\n`;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, json, 'utf8');

    const attCount = Object.keys(bundle.embeddedAttachments).length;
    const skipHint =
      bundle.skippedAttachments && bundle.skippedAttachments.length > 0
        ? `（另有 ${bundle.skippedAttachments.length} 个超大/缺失附件未内嵌）`
        : '';
    void this.host.showInfo(
      `✅ 已导出完整备份包：${bundle.summary.taskCount} 主题 / ${bundle.summary.dialogCount} 对话框 / ${bundle.summary.nodeCount} 条需求 / 内嵌 ${attCount} 个附件${skipHint}`
    );
  }

  async restoreFromBackupOrSnapshot(): Promise<void> {
    const snapshots = this.store.listAvailableBackups();
    const sourcePick = await this.host.showQuickPick(
      [
        {
          id: 'file' as const,
          label: '📄 从外部备份文件 (.json) 导入...',
          description: '支持完整备份包（含内嵌附件）或原生 planner-state.json'
        },
        ...(snapshots.length > 0
          ? [
              {
                id: 'snapshot' as const,
                label: `🕘 从本机自动保护快照恢复 (${snapshots.length} 份可用)`,
                description: '含 .bak、每小时滚动快照、覆盖/恢复前紧急快照'
              }
            ]
          : [])
      ],
      {
        title: 'AI 协作规划：选择数据恢复来源',
        placeHolder: '选择导入文件或本机历史快照'
      }
    );
    if (!sourcePick) return;

    let selectedFilePath: string | undefined;
    if (sourcePick.id === 'snapshot') {
      const snapshotItems = snapshots.map((snap) => ({
        snap,
        label: this.formatBackupSnapshotLabel(snap),
        description: `${snap.summary.taskCount} 主题 · ${snap.summary.dialogCount} 对话框 · ${snap.summary.nodeCount} 条需求`,
        detail: snap.filePath
      }));
      const pickedSnap = await this.host.showQuickPick(snapshotItems, {
        title: '选择要恢复的本机快照',
        placeHolder: '按时间倒序排列（最新在最前）',
        matchOnDescription: true,
        matchOnDetail: true
      });
      if (!pickedSnap) return;
      selectedFilePath = pickedSnap.snap.filePath;
    } else {
      const pickedFiles = await this.host.showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        openLabel: '选择备份 JSON 文件',
        filters: { 'JSON 备份文件 (*.json;*.bak)': ['json', 'bak'] }
      });
      if (!pickedFiles || pickedFiles.length === 0) return;
      selectedFilePath = pickedFiles[0];
    }

    const modePick = await this.host.showQuickPick(
      [
        {
          mode: 'replace' as BackupImportMode,
          label: '⏮ 整库完全还原（100% 回到备份原样）',
          description:
            '完全恢复所有主题、顺序、对话框洞察、归档状态、条目与附件；还原前会自动保留当前数据快照'
        },
        {
          mode: 'merge' as BackupImportMode,
          label: '🔀 合并追加缺失项（保留当前新增内容）',
          description: '仅补回当前库中不存在的主题、对话框和需求条，不覆盖已有修改'
        }
      ],
      {
        title: '选择恢复模式',
        placeHolder: '日常误删/迁移推荐选“整库完全还原”；只想补回部分条目可选“合并追加”'
      }
    );
    if (!modePick) return;

    if (modePick.mode === 'replace') {
      const confirm = await this.host.showWarning(
        `确认用「${path.basename(selectedFilePath)}」整库完全还原？当前状态会先自动备份至 backups/ 目录。`,
        { modal: true },
        '确认整库还原'
      );
      if (confirm !== '确认整库还原') return;
    }

    try {
      const result = await this.store.restoreFromBackupFile(
        selectedFilePath,
        modePick.mode,
        getAttachmentDir()
      );
      const attHint =
        result.restoredAttachments > 0 ? `，解包恢复 ${result.restoredAttachments} 个缺失附件` : '';
      const modeText = result.mode === 'replace' ? '整库完全还原完成' : '增量合并导入完成';
      void this.host.showInfo(
        `✅ ${modeText}：当前共 ${result.summary.taskCount} 主题 / ${result.summary.dialogCount} 对话框 / ${result.summary.nodeCount} 条需求${attHint}`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      void this.host.showError(`❌ 备份恢复失败：${message}`);
    }
  }

  async handleMessage(webview: WebviewLike, msg: WebviewMessage): Promise<void> {
    switch (msg.type) {
      case 'ready': {
        const curState = this.store.getState();
        const readyTask = curState.tasks.find((t) => t.id === curState.activeTaskId) ?? curState.tasks[0];
        if (readyTask && (!this.selectedNodeId || !(readyTask.nodes || []).some((n) => n.id === this.selectedNodeId))) {
          this.selectedNodeId = pickPreferredDefaultNodeId(readyTask);
        }
        const studioIndex = loadStudioLibraryIndexSafe();
        void webview.postMessage({ type: 'stateUpdate', state: curState, studioIndex });
        const uris = this.buildPreviewMapForState(webview, curState);
        if (Object.keys(uris).length > 0) {
          void webview.postMessage({ type: 'attachmentPreviews', uris });
        }
        void webview.postMessage({
          type: 'analysisConfigUpdate',
          engine: this.getPreferredAnalysisEngine(),
          availableEngines: listAvailableAnalysisEngines(os.homedir(), process.env.PATH || '')
        });
        void webview.postMessage({
          type: 'selectionUpdate',
          nodeId: this.selectedNodeId,
          taskId: curState.activeTaskId ?? null,
          isInitialReady: true
        });
        void webview.postMessage({
          type: 'dialogSelectionUpdate',
          dialogId: this.selectedDialogId,
          taskId: curState.activeTaskId ?? null,
          isInitialReady: true
        });
        void webview.postMessage({
          type: 'taskSelectionUpdate',
          taskId: this.selectedTaskDetailId ?? curState.activeTaskId ?? null,
          isInitialReady: true
        });
        this.ensureAiJobsLoaded();
        const aiSummaries = this.getAiJobSummaries();
        const outlineSummaries = this.getOutlineCompatibleSummaries();
        void webview.postMessage({
          type: 'aiJobsUpdate',
          jobs: aiSummaries
        });
        void webview.postMessage({
          type: 'outlineJobsUpdate',
          jobs: outlineSummaries
        });
        this.host.updateAiJobs?.(aiSummaries);
        this.host.updateOutlineJobs?.(outlineSummaries);
        if (this.pendingSidebarMessages.length > 0 && webview === this.targets.get('sidebar')) {
          const queued = this.pendingSidebarMessages.splice(0);
          for (const item of queued) {
            void webview.postMessage(item);
          }
        }
        break;
      }
      case 'patchNodeText': {
        if (!msg.nodeId || (msg.field !== 'promptText' && msg.field !== 'waitingNotes')) return;
        if (typeof this.store.patchNodeText !== 'function') return;
        const curBefore = this.store.getState();
        const beforeTask = (msg.taskId ? curBefore.tasks.find((t) => t.id === msg.taskId) : undefined)
          ?? curBefore.tasks.find((t) => Boolean(findNodeById(t.nodes || [], msg.nodeId || '')));
        const beforeNode = beforeTask ? findNodeById(beforeTask.nodes || [], msg.nodeId) : undefined;
        const prevVal = (beforeNode && typeof beforeNode[msg.field] === 'string' ? beforeNode[msg.field] : '') || '';
        const nextVal = typeof msg.value === 'string' ? msg.value : '';
        const nextUpdatedAt = typeof msg.updatedAt === 'number' ? msg.updatedAt : Date.now();
        const patchKey = `${msg.nodeId}::${msg.field}`;
        const existingRec = this.recentTextPatches.get(patchKey);
        const nowMs = Date.now();
        this.recentTextPatches.set(patchKey, {
          sourceId: msg.sourceId || '',
          field: msg.field,
          prevValue: existingRec && nowMs - existingRec.atMs < 5000 ? existingRec.prevValue : prevVal,
          value: nextVal,
          updatedAt: nextUpdatedAt,
          atMs: nowMs
        });
        if (this.recentTextPatches.size > 64) {
          for (const [k, v] of this.recentTextPatches.entries()) {
            if (nowMs - v.atMs > 10_000) this.recentTextPatches.delete(k);
          }
        }
        this.lastPatchSourceId = msg.sourceId;
        await this.store.patchNodeText({
          taskId: msg.taskId || '',
          nodeId: msg.nodeId,
          field: msg.field,
          value: nextVal,
          ...(msg.hasRefsPatch ? { hasRefsPatch: true, refs: Array.isArray(msg.refs) ? msg.refs : [] } : {}),
          updatedAt: nextUpdatedAt
        });
        break;
      }
      case 'saveState': {
        const nextState = msg.state;
        if (!nextState) return;
        const prevState = this.store.getState();
        if (msg.sourceId && msg.sourceId !== 'sidebar' && prevState.activeTaskId && (nextState.tasks || []).some((t) => t.id === prevState.activeTaskId)) {
          nextState.activeTaskId = prevState.activeTaskId;
        }
        let autoMutated = false;
        // 防止其他视图（如左栏）在刚收到 nodeTextPatched 之前发出整库 saveState 覆盖刚在详情页打的字
        if (this.recentTextPatches.size > 0) {
          const nowMs = Date.now();
          for (const [k, rec] of this.recentTextPatches.entries()) {
            if (nowMs - rec.atMs > 10_000) {
              this.recentTextPatches.delete(k);
              continue;
            }
            if (msg.sourceId && rec.sourceId && msg.sourceId === rec.sourceId) continue;
            const [patchNodeId] = k.split('::');
            if (!patchNodeId) continue;
            for (const t of nextState.tasks || []) {
              const targetNode = findNodeById(t.nodes || [], patchNodeId);
              if (!targetNode) continue;
              const incomingVal = typeof targetNode[rec.field] === 'string' ? targetNode[rec.field] : '';
              const incomingUpdatedAt = typeof targetNode.updatedAt === 'number' ? targetNode.updatedAt : 0;
              if (incomingVal === rec.prevValue && rec.value !== rec.prevValue && incomingUpdatedAt <= rec.updatedAt) {
                targetNode[rec.field] = rec.value;
                targetNode.updatedAt = rec.updatedAt;
                autoMutated = true;
              }
              break;
            }
          }
        }
        const prevDlgById = new Map<string, { sessionId: string; aiTool: string }>();
        for (const t of prevState.tasks || []) {
          for (const d of t.dialogs || []) {
            prevDlgById.set(d.id, {
              sessionId: (d.sessionId || '').trim(),
              aiTool: (d.aiTool || '').trim()
            });
          }
        }
        const dupWarnMsgs: string[] = [];
        for (const t of nextState.tasks || []) {
          for (const d of t.dialogs || []) {
            if (resolveGroupKind(d) === 'topic') continue;
            const curSid = (d.sessionId || '').trim();
            if (!curSid) continue;
            const prevSid = prevDlgById.get(d.id)?.sessionId || '';
            if (curSid.toLowerCase() === prevSid.toLowerCase()) continue;
            const dupOwner = findDuplicateDialogSessionOwner(nextState.tasks, curSid, d.id);
            if (dupOwner) {
              d.sessionId = prevSid;
              for (const n of t.nodes || []) {
                if (n && n.dialogId === d.id) {
                  n.sessionId = prevSid;
                }
              }
              autoMutated = true;
              dupWarnMsgs.push(
                `⛔ 该 Session 已存在于${formatDuplicateSessionOwnerLabel(dupOwner)}，软件内同一 Session 不能重复绑定`
              );
            }
          }
        }
        if (reconcileState(nextState)) {
          autoMutated = true;
        }
        // 草稿新关联活动模块时，自动刷新该模块最近使用时间、累计使用次数与主题上次使用模块
        {
          const prevTaskById = new Map(prevState.tasks.map((t) => [t.id, t]));
          const nowIso = new Date().toISOString();
          for (const t of nextState.tasks || []) {
            const mods = Array.isArray(t.activeModules) ? t.activeModules : [];
            if (mods.length === 0) continue;
            const prevTask = prevTaskById.get(t.id);
            const prevLinked = new Map<string, Set<string>>();
            for (const pn of prevTask?.nodes || []) {
              const prevIds = getNodeActiveModuleIds(pn);
              if (pn && pn.id && prevIds.length > 0) prevLinked.set(pn.id, new Set(prevIds));
            }
            const prevModById = new Map(
              (Array.isArray(prevTask?.activeModules) ? prevTask!.activeModules : [])
                .filter((m) => m && m.id)
                .map((m) => [m.id, m])
            );
            const newlyUsedIds: string[] = [];
            for (const n of t.nodes || []) {
              const curIds = getNodeActiveModuleIds(n);
              if (curIds.length === 0) continue;
              const prevSet = prevLinked.get(n.id);
              for (const mid of curIds) {
                if (!prevSet || !prevSet.has(mid)) {
                  newlyUsedIds.push(mid);
                }
              }
            }
            if (newlyUsedIds.length === 0) continue;
            let lastModId = '';
            for (const mid of Array.from(new Set(newlyUsedIds))) {
              const mod = mods.find((m) => m && m.id === mid);
              if (!mod) continue;
              const prevMod = prevModById.get(mid);
              const prevCount = typeof prevMod?.useCount === 'number' && prevMod.useCount > 0 ? Math.floor(prevMod.useCount) : 0;
              const curCount = typeof mod.useCount === 'number' && mod.useCount > 0 ? Math.floor(mod.useCount) : 0;
              if (curCount <= prevCount) {
                mod.useCount = prevCount + 1;
              }
              mod.lastUsedAt = nowIso;
              mod.updatedAt = nowIso;
              lastModId = mod.id;
              autoMutated = true;
            }
            if (lastModId) {
              t.lastUsedModuleId = lastModId;
              autoMutated = true;
            }
          }
        }
        const autoMatchedMsgs: string[] = [];
        for (const t of nextState.tasks || []) {
          for (const d of t.dialogs || []) {
            if (resolveGroupKind(d) === 'topic') continue;
            const curSid = (d.sessionId || '').trim();
            const curLog = (d.logFilePath || '').trim();
            const curTool = (d.aiTool || '').trim();
            if (!curSid || curLog) continue;
            const prevDlg = prevDlgById.get(d.id);
            const sidChanged = !prevDlg || prevDlg.sessionId !== curSid;
            const toolChanged = Boolean(prevDlg && prevDlg.aiTool !== curTool);
            if (!sidChanged && !toolChanged) continue;
            const hit = findLocalDialogLogFile(curSid, curTool, os.homedir(), !curTool);
            if (hit) {
              d.logFilePath = hit.filePath;
              if (!curTool) d.aiTool = hit.matchedTool;
              autoMutated = true;
              autoMatchedMsgs.push(`🔍 已自动关联 ${hit.matchedTool} 对话文件：${path.basename(hit.filePath)}`);
            }
          }
        }
        const activeTask = nextState.tasks?.find((t) => t.id === nextState.activeTaskId) ?? nextState.tasks?.[0];
        if (activeTask && Array.isArray(activeTask.dialogs) && activeTask.dialogs.length > 0) {
          const stillExists = this.selectedDialogId
            ? activeTask.dialogs.some((d) => d.id === this.selectedDialogId)
            : false;
          if (!stillExists) {
            this.selectedDialogId = activeTask.dialogs[0].id;
            this.broadcastDialogSelection();
          }
        }
        this.lastSourceId = autoMutated ? undefined : msg.sourceId;
        await this.store.setState(nextState);
        if (dupWarnMsgs.length > 0) {
          void webview.postMessage({ type: 'toastMessage', text: dupWarnMsgs[0] });
        } else if (autoMatchedMsgs.length > 0) {
          void webview.postMessage({ type: 'toastMessage', text: autoMatchedMsgs[0] });
        }
        break;
      }
      case 'switchTask': {
        if (!msg.taskId) return;
        const switchOpts = {
          dialogId: (msg.dialogId || '').trim() || undefined,
          nodeId: (msg.nodeId || '').trim() || undefined,
          openDialogOverview: Boolean(msg.openDialogOverview),
          ...(msg.openDetail ? { openDetail: true } : {}),
          ...(msg.openInSplit ? { openInSplit: true } : {})
        };
        if (this.tryRedirectToOpenTaskWindow(webview, msg.taskId, switchOpts)) {
          return;
        }
        this.lastSourceId = msg.sourceId;
        this.store.setWindowActiveTask(msg.taskId);
        this.focusTargetInActiveTask(switchOpts);
        break;
      }
      case 'selectNode': {
        if (msg.openInNewTab || msg.openInSplit) {
          this.openDetailPanel(msg.nodeId ?? null, Boolean(msg.preserveFocus), {
            openInNewTab: Boolean(msg.openInNewTab),
            openInSplit: Boolean(msg.openInSplit),
            taskId: msg.taskId
          });
          break;
        }
        this.selectedNodeId = msg.nodeId ?? null;
        if (msg.openEditor) {
          this.openDetailPanel(this.selectedNodeId, true, { taskId: msg.taskId });
        } else {
          this.broadcastSelection();
          this.syncDetailTitle();
        }
        break;
      }
      case 'splitDraftNodeToNewDialog': {
        const nextState = msg.state;
        if (!nextState || !msg.nodeId) return;
        const result = splitDraftNodeToNewDialog(nextState, String(msg.nodeId));
        if (!result) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '这条草稿不在可迁移的旧 Session 内（可能已完成或尚未绑定 Session）'
          });
          return;
        }
        reconcileState(nextState);
        await this.store.setState(nextState);
        this.selectedNodeId = result.nodeId;
        this.selectedDialogId = result.dialogId;
        this.lastSourceId = undefined;
        this.broadcastState(nextState);
        this.broadcastDialogSelection();
        void webview.postMessage({
          type: 'toastMessage',
          text: '🆕 已把这条草稿无损迁入新的干净 Session，可继续编辑或发送'
        });
        break;
      }
      case 'openInEditor': {
        if (msg.nodeId !== undefined && !msg.openInNewTab && !msg.openInSplit) {
          this.selectedNodeId = msg.nodeId ?? null;
        }
        this.openDetailPanel(msg.nodeId ?? this.selectedNodeId, Boolean(msg.preserveFocus), {
          openInNewTab: Boolean(msg.openInNewTab),
          openInSplit: Boolean(msg.openInSplit),
          taskId: msg.taskId
        });
        break;
      }
      case 'openTaskDetail': {
        const targetTaskId = msg.taskId ?? this.store.getActiveTask()?.id ?? null;
        const subTab = msg.subTab === 'advice' ? 'advice' : (msg.subTab === 'archive' ? 'archive' : undefined);
        const returnNodeId = typeof msg.returnNodeId === 'string' ? msg.returnNodeId.trim() : undefined;
        this.openTaskDetailPanel(targetTaskId, Boolean(msg.preserveFocus), {
          openInNewTab: Boolean(msg.openInNewTab),
          openInSplit: Boolean(msg.openInSplit),
          subTab,
          returnNodeId
        });
        break;
      }
      case 'openDialogOverview': {
        const targetDlgId = msg.groupKey ?? msg.dialogId ?? this.selectedDialogId;
        this.openDialogPanel(targetDlgId, Boolean(msg.preserveFocus), {
          openInNewTab: Boolean(msg.openInNewTab),
          openInSplit: Boolean(msg.openInSplit),
          taskId: msg.taskId
        });
        break;
      }
      case 'copyText': {
        if (typeof msg.text === 'string') {
          await this.host.clipboardWriteText(msg.text);
        }
        break;
      }
      case 'copyNodePromptReadOnly': {
        const current = this.store.getState();
        const requestedTaskId = typeof msg.taskId === 'string' ? msg.taskId.trim() : '';
        const targetTask =
          (requestedTaskId ? current.tasks.find((t) => t.id === requestedTaskId) : undefined) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const nodeId = typeof msg.nodeId === 'string' ? msg.nodeId.trim() : '';
        const targetNode =
          (targetTask && nodeId ? findNodeById(targetTask.nodes, nodeId) : undefined) ??
          (nodeId ? findNodeAcrossTasksHost(current.tasks, nodeId)?.node : undefined);
        if (!targetNode) {
          void webview.postMessage({ type: 'toastMessage', text: '未找到这条内容，可能已被删除' });
          return;
        }
        const promptSource = String(targetNode.promptText || '');
        const scopedAtts = getNodeAttachmentsByScopeHost(targetNode, 'prompt');
        let missingModulePaths: string[] = [];
        const targetLinkedModIds = getNodeActiveModuleIds(targetNode);
        if (targetTask && targetLinkedModIds.length > 0) {
          try {
            const health = await checkTaskModulesHealthAsync(targetTask);
            const missSet = new Set<string>();
            for (const mid of targetLinkedModIds) {
              for (const mp of health.moduleHealth[mid]?.missingPaths || []) {
                if (mp) missSet.add(mp);
              }
            }
            missingModulePaths = Array.from(missSet);
          } catch {
            missingModulePaths = [];
          }
        }
        const mergedPaths = mergeCopyAttachmentPaths({
          task: targetTask,
          node: targetNode,
          scope: 'prompt',
          missingPaths: missingModulePaths
        });
        const notesForCheck = resolveModuleContextNotesForCopy({
          task: targetTask,
          node: targetNode,
          scope: 'prompt',
          bodyText: promptSource
        });
        if (!promptSource.trim() && scopedAtts.length === 0 && mergedPaths.length === 0 && notesForCheck.length === 0) {
          void webview.postMessage({ type: 'toastMessage', text: '此步指令与附件皆为空' });
          return;
        }
        const expandedRefs = resolvePromptWithRefsHost(promptSource, targetNode, current.tasks, 'prompt');
        const hasRefsExpanded = expandedRefs !== promptSource;
        const notesForFinal = resolveModuleContextNotesForCopy({
          task: targetTask,
          node: targetNode,
          scope: 'prompt',
          bodyText: expandedRefs
        });
        const finalText = appendAttachmentsForTerminalHost(expandedRefs, targetNode, 'prompt', mergedPaths, targetTask);
        await this.host.clipboardWriteText(finalText);
        const hintParts: string[] = [];
        if (hasRefsExpanded) hintParts.push('含关联需求正文');
        if (notesForFinal.length > 0) hintParts.push('含模块说明');
        if (scopedAtts.length > 0 || mergedPaths.length > 0) hintParts.push('含终端附件路径');
        void webview.postMessage({
          type: 'toastMessage',
          text: `📋 已复制指令${hintParts.length > 0 ? '（' + hintParts.join('、') + '）' : ''}，未改动当前状态`
        });
        break;
      }
      case 'createNewTask': {
        await this.createNewTask(msg.initialGroupKind);
        break;
      }
      case 'createTaskAndMoveNodes': {
        const nodeIds = Array.isArray(msg.nodeIds) ? msg.nodeIds.filter(Boolean) : [];
        if (nodeIds.length === 0) return;
        await this.commitCrossTaskCreation(
          webview,
          msg.sourceTaskId,
          {
            title: '新建任务主题并移入',
            prompt: '输入新的任务主题名称（移入后将保持当前页面，便于继续整理）',
            value: (msg.defaultTitleHint || '').trim(),
            placeHolder: '例如：审阅批注台规划'
          },
          (sourceTask, newTask) => {
            const { movedCount } = moveNodesToTask(sourceTask, newTask, nodeIds, newTask.dialogs?.[0]?.id);
            return {
              movedCount,
              movedIds: new Set(nodeIds),
              summary: `🗂 已新建任务「${newTask.title}」并移入 ${movedCount} 条`
            };
          }
        );
        break;
      }
      case 'createTaskAndMoveGroup': {
        const groupKey = (msg.groupKey || '').trim();
        if (!groupKey) return;
        await this.commitCrossTaskCreation(
          webview,
          msg.sourceTaskId,
          {
            title: '拆分为独立新任务主题',
            prompt: '输入新任务主题名称（该分组及内部全部条目将移入新任务）',
            value: (msg.defaultTitleHint || '').trim(),
            placeHolder: '例如：工具维护-审阅批注台'
          },
          (sourceTask, newTask) => {
            const placeholderId = newTask.dialogs?.[0]?.id;
            const movedIds = new Set(
              (sourceTask.nodes || []).filter((n) => n.dialogId === groupKey).map((n) => n.id)
            );
            const { movedCount, movedGroup } = moveGroupToTask(sourceTask, newTask, groupKey);
            if (!movedGroup) {
              return { movedCount: 0, movedIds: new Set<string>(), summary: '' };
            }
            if (placeholderId && (newTask.dialogs || []).length > 1) {
              newTask.dialogs = (newTask.dialogs || []).filter((d) => d.id !== placeholderId);
            }
            return {
              movedCount: Math.max(1, movedCount),
              movedIds,
              summary: `🗂 已拆为独立任务「${newTask.title}」（含 ${movedCount} 条）`
            };
          }
        );
        break;
      }
      case 'confirmDeleteTask': {
        if (!msg.taskId) return;
        await this.confirmAndDeleteTask(msg.taskId, msg.taskTitle);
        break;
      }
      case 'confirmDeleteActiveModule': {
        const taskId = typeof msg.taskId === 'string' ? msg.taskId.trim() : '';
        const moduleId = typeof msg.moduleId === 'string' ? msg.moduleId.trim() : '';
        if (!taskId || !moduleId) return;
        const current = this.store.getState();
        const target = (current.tasks || []).find((t) => t && t.id === taskId);
        const targetModule = target && Array.isArray(target.activeModules)
          ? target.activeModules.find((m) => m && m.id === moduleId)
          : null;
        if (!target || !targetModule) return;
        const moduleName = targetModule.name || '未命名模块';
        const choice = await this.host.showWarning(
          `确定永久删除活动模块「${moduleName}」吗？不会删除电脑里的真实文件，仅移除该模块配置与草稿关联。`,
          { modal: true },
          '删除'
        );
        if (choice !== '删除') return;
        const latest = this.store.getState();
        const freshTask = (latest.tasks || []).find((t) => t && t.id === taskId);
        if (!freshTask) return;
        const removed = removeActiveModuleFromTask(freshTask, moduleId);
        if (!removed.removed) return;
        reconcileState(latest);
        this.lastSourceId = undefined;
        clearModuleHealthCache();
        await this.store.setState(latest);
        this.broadcastState(latest);
        try {
          const parentTask = getInheritedParentTask(freshTask, latest.tasks);
          const health = await checkTaskModulesHealthAsync(freshTask, parentTask);
          this.host.updateTaskDetailAlert?.(freshTask.id, health.hasChanges);
          const payload = {
            type: 'taskModulesHealthResult',
            taskId: freshTask.id,
            health,
            forDetail: false
          };
          for (const wv of this.targets.values()) void wv.postMessage(payload);
        } catch {
          // 删除后的体检刷新失败不影响删除结果
        }
        void webview.postMessage({ type: 'toastMessage', text: `已删除活动模块「${moduleName}」` });
        break;
      }
      case 'moveActiveModuleToTask': {
        const sourceTaskId = typeof msg.sourceTaskId === 'string' && msg.sourceTaskId.trim()
          ? msg.sourceTaskId.trim()
          : (typeof msg.taskId === 'string' ? msg.taskId.trim() : '');
        const targetTaskId = typeof msg.targetTaskId === 'string' ? msg.targetTaskId.trim() : '';
        const moduleId = typeof msg.moduleId === 'string' ? msg.moduleId.trim() : '';
        if (!sourceTaskId || !targetTaskId || !moduleId || sourceTaskId === targetTaskId) return;
        const latest = this.store.getState();
        const sourceTask = (latest.tasks || []).find((t) => t && t.id === sourceTaskId);
        const targetTask = (latest.tasks || []).find((t) => t && t.id === targetTaskId);
        if (!sourceTask || !targetTask) {
          void webview.postMessage({ type: 'toastMessage', text: '未找到源主题或目标主题，移动未生效' });
          return;
        }
        if (targetTask.archived) {
          void webview.postMessage({ type: 'toastMessage', text: '目标主题已归档，请先恢复后再移入模块' });
          return;
        }
        const moved = moveActiveModuleToTask(sourceTask, targetTask, moduleId);
        if (!moved.moved) {
          void webview.postMessage({ type: 'toastMessage', text: '未找到这个活动模块，可能已被移动或删除' });
          return;
        }
        reconcileState(latest);
        this.lastSourceId = undefined;
        clearModuleHealthCache();
        await this.store.setState(latest);
        this.broadcastState(latest);
        const refreshTaskHealth = async (taskRef: PlannerTask) => {
          try {
            const parentTask = getInheritedParentTask(taskRef, latest.tasks);
            const health = await checkTaskModulesHealthAsync(taskRef, parentTask);
            this.host.updateTaskDetailAlert?.(taskRef.id, health.hasChanges);
            const payload = {
              type: 'taskModulesHealthResult',
              taskId: taskRef.id,
              health,
              forDetail: false
            };
            for (const wv of this.targets.values()) void wv.postMessage(payload);
          } catch {
            // 移动后的体检刷新失败不影响移动结果
          }
        };
        void Promise.all([refreshTaskHealth(sourceTask), refreshTaskHealth(targetTask)]);
        const targetTitle = targetTask.title || '目标主题';
        const extras: string[] = [];
        if (moved.renamedOnConflict) extras.push(`已改名为「${moved.finalName}」`);
        if (moved.clearedNodeCount > 0) extras.push(`已解除原主题 ${moved.clearedNodeCount} 条草稿的关联`);
        const suffix = extras.length > 0 ? `（${extras.join('，')}）` : '';
        void webview.postMessage({
          type: 'toastMessage',
          text: `已将「${moved.moduleName}」移到「${targetTitle}」${suffix}`
        });
        break;
      }
      case 'confirmDeleteDialog': {
        if (!msg.taskId || !msg.dialogId) return;
        const current = this.store.getState();
        const task = current.tasks.find((t) => t.id === msg.taskId);
        if (!task || !Array.isArray(task.dialogs) || task.dialogs.length <= 1) return;
        const dlg = task.dialogs.find((d) => d.id === msg.dialogId);
        if (!dlg) return;

        const dlgKind = resolveGroupKind(dlg);
        const kindLabel = dlgKind === 'topic' ? '草稿箱' : '对话';
        const dlgDisplayLabel = getDialogDisplayLabel(dlg);
        const inDlgNodes = (task.nodes || []).filter((n) => n.dialogId === dlg.id);
        if (inDlgNodes.length === 0) {
          task.dialogs = task.dialogs.filter((d) => d.id !== dlg.id);
          task.updatedAt = Date.now();
          this.lastSourceId = undefined;
          if (this.selectedDialogId === dlg.id) {
            this.selectedDialogId = task.dialogs[0]?.id ?? null;
          }
          await this.store.setState(current);
          this.broadcastSelection();
          this.broadcastDialogSelection();
          break;
        }

        const fallbackDlg =
          task.dialogs.find((d) => d.id !== dlg.id && !d.archived && resolveGroupKind(d) === dlgKind) ||
          task.dialogs.find((d) => d.id !== dlg.id && !d.archived && resolveGroupKind(d) === 'dialog') ||
          task.dialogs.find((d) => d.id !== dlg.id && !d.archived) ||
          task.dialogs.find((d) => d.id !== dlg.id && resolveGroupKind(d) === dlgKind) ||
          task.dialogs.find((d) => d.id !== dlg.id && resolveGroupKind(d) === 'dialog') ||
          task.dialogs.find((d) => d.id !== dlg.id);
        if (!fallbackDlg) return;

        const fallbackKind = resolveGroupKind(fallbackDlg);
        const fallbackTitle = getDialogDisplayLabel(fallbackDlg);
        const rawDlgName = dlgDisplayLabel || msg.dialogTitle || '未命名分组';
        const subjectLabel =
          dlgKind === 'dialog' && /^Session\b/i.test(rawDlgName)
            ? rawDlgName
            : `${kindLabel}「${rawDlgName}」`;
        const mergeLabel = '仅删分组（保留内容）';
        const deleteAllLabel = `连同 ${inDlgNodes.length} 条内容一并删除`;
        const choice = await this.host.showWarning(
          `${subjectLabel}包含 ${inDlgNodes.length} 条内容，请选择删除方式：\n若保留内容，将自动并入「${fallbackTitle}」。`,
          { modal: true },
          mergeLabel,
          deleteAllLabel
        );

        if (choice === mergeLabel) {
          for (const n of inDlgNodes) {
            n.dialogId = fallbackDlg.id;
            delete n.sectionId;
            n.sessionId = fallbackKind === 'topic' ? '' : (fallbackDlg.sessionId || '');
            n.dialogMode = 'inherit';
          }
          task.dialogs = task.dialogs.filter((d) => d.id !== dlg.id);
        } else if (choice === deleteAllLabel) {
          const removedIds = new Set(inDlgNodes.map((n) => n.id));
          task.nodes = (task.nodes || []).filter((n) => !removedIds.has(n.id));
          for (const rem of task.nodes) {
            if (rem.parentId && removedIds.has(rem.parentId)) {
              rem.parentId = '';
            }
          }
          task.dialogs = task.dialogs.filter((d) => d.id !== dlg.id);
          if (this.selectedNodeId && removedIds.has(this.selectedNodeId)) {
            this.selectedNodeId = pickPreferredDefaultNodeId(task) ?? null;
          }
        } else {
          return;
        }

        task.updatedAt = Date.now();
        if (this.selectedDialogId === dlg.id) {
          this.selectedDialogId = task.dialogs[0]?.id ?? null;
        }
        this.lastSourceId = undefined;
        await this.store.setState(current);
        this.broadcastSelection();
        this.broadcastDialogSelection();
        break;
      }
      case 'confirmDeleteSection': {
        if (!msg.taskId || !msg.dialogId || !msg.sectionId) return;
        const current = this.store.getState();
        const task = current.tasks.find((t) => t.id === msg.taskId);
        const dlg = task?.dialogs?.find((d) => d.id === msg.dialogId);
        if (!task || !dlg || !Array.isArray(dlg.sections)) return;
        const secIdx = dlg.sections.findIndex((s) => s.id === msg.sectionId);
        if (secIdx === -1) return;
        const sec = dlg.sections[secIdx];
        const inSecNodes = (task.nodes || []).filter((n) => n.dialogId === dlg.id && n.sectionId === sec.id);
        if (inSecNodes.length === 0) {
          dlg.sections.splice(secIdx, 1);
          if (dlg.sections.length === 0) delete dlg.sections;
          task.updatedAt = Date.now();
          this.lastSourceId = undefined;
          await this.store.setState(current);
          break;
        }
        const mergeLabel = '仅拆开分段（保留需求）';
        const deleteAllLabel = `连同 ${inSecNodes.length} 条需求一并删除`;
        const choice = await this.host.showWarning(
          `需求分段「${sec.title}」包含 ${inSecNodes.length} 条需求，请选择删除方式：`,
          { modal: true },
          mergeLabel,
          deleteAllLabel
        );
        if (choice === mergeLabel) {
          dlg.sections.splice(secIdx, 1);
          if (dlg.sections.length === 0) {
            delete dlg.sections;
          }
          for (const n of inSecNodes) {
            delete n.sectionId;
          }
        } else if (choice === deleteAllLabel) {
          const removedIds = new Set(inSecNodes.map((n) => n.id));
          task.nodes = (task.nodes || []).filter((n) => !removedIds.has(n.id));
          for (const rem of task.nodes) {
            if (rem.parentId && removedIds.has(rem.parentId)) {
              rem.parentId = '';
            }
          }
          dlg.sections.splice(secIdx, 1);
          if (dlg.sections.length === 0) {
            delete dlg.sections;
          }
          if (this.selectedNodeId && removedIds.has(this.selectedNodeId)) {
            this.selectedNodeId = pickPreferredDefaultNodeId(task) ?? null;
          }
        } else {
          return;
        }
        task.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(current);
        this.broadcastSelection();
        break;
      }
      case 'exportMarkdown': {
        await this.exportActiveTaskMarkdown(msg.taskId);
        break;
      }
      case 'saveClipboardImage': {
        if (!msg.nodeId || !msg.dataUrl) return;
        const scope: AttachmentScope = msg.scope === 'waiting' ? 'waiting' : 'prompt';
        try {
          const saved = saveBase64ImageAttachment(msg.dataUrl, msg.mimeType, msg.fileName);
          const item: PlanAttachment = {
            id: createAttachmentId(),
            name: saved.name,
            path: saved.path,
            kind: saved.kind,
            scope,
            createdAt: Date.now()
          };
          this.refreshDetailResourceRoots([saved.path]);
          const previews = this.buildPreviewMapForItems(webview, [item]);
          void webview.postMessage({
            type: 'attachmentsAdded',
            nodeId: msg.nodeId,
            scope,
            items: [item],
            previews,
            source: 'paste',
            insertInline: Boolean(msg.insertInline)
          });
        } catch (err) {
          void webview.postMessage({
            type: 'toastMessage',
            text: `保存截图失败：${err instanceof Error ? err.message : String(err)}`
          });
        }
        break;
      }
      case 'pickAttachments': {
        if (!msg.nodeId) return;
        const scope: AttachmentScope = msg.scope === 'waiting' ? 'waiting' : 'prompt';
        const picked = await this.host.showOpenDialog({
          canSelectMany: true,
          canSelectFiles: true,
          canSelectFolders: false,
          openLabel: '添加为本步附件',
          filters: {
            '图片与常见文档': ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic', 'pdf', 'md', 'txt', 'json', 'csv', 'ts', 'tsx', 'js', 'jsx', 'py', 'go', 'rs'],
            '所有文件': ['*']
          }
        });
        if (!picked || picked.length === 0) return;
        const items: PlanAttachment[] = picked.map((fsPath) => ({
          id: createAttachmentId(),
          name: path.basename(fsPath),
          path: fsPath,
          kind: isImagePath(fsPath) ? 'image' : 'file',
          scope,
          createdAt: Date.now()
        }));
        this.refreshDetailResourceRoots(items.map((i) => i.path));
        const previews = this.buildPreviewMapForItems(webview, items);
        void webview.postMessage({
          type: 'attachmentsAdded',
          nodeId: msg.nodeId,
          scope,
          items,
          previews,
          source: 'pick'
        });
        break;
      }
      case 'addAttachmentsFromClipboardText': {
        if (!msg.nodeId) return;
        const scope: AttachmentScope = msg.scope === 'waiting' ? 'waiting' : 'prompt';
        const rawText = typeof msg.text === 'string' && msg.text.trim()
          ? msg.text
          : await this.host.clipboardReadText();
        const workspaceRoots = this.host.getWorkspaceRoots();
        const matched = parseAttachmentCandidates(rawText, workspaceRoots);
        if (matched.length === 0) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '剪贴板里未检测到存在的本地图片/文件路径（截图请直接在编辑区按 Cmd/Ctrl+V 粘贴）'
          });
          return;
        }
        const now = Date.now();
        const items: PlanAttachment[] = matched.map((m) => ({
          id: createAttachmentId(),
          name: m.name,
          path: m.path,
          kind: m.kind,
          scope,
          createdAt: now
        }));
        this.refreshDetailResourceRoots(items.map((i) => i.path));
        const previews = this.buildPreviewMapForItems(webview, items);
        void webview.postMessage({
          type: 'attachmentsAdded',
          nodeId: msg.nodeId,
          scope,
          items,
          previews,
          source: 'clipboard-path'
        });
        break;
      }
      case 'resolveDroppedPaths': {
        if (!msg.nodeId) return;
        const scope: AttachmentScope = msg.scope === 'waiting' ? 'waiting' : 'prompt';
        const workspaceRoots = this.host.getWorkspaceRoots();
        const matched = parseAttachmentCandidates(msg.rawText || '', workspaceRoots);
        if (matched.length === 0) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '未识别到有效的本地文件路径（可点「🖼 附件」选择或直接在编辑区 Cmd/Ctrl+V 贴截图）'
          });
          return;
        }
        const now = Date.now();
        const items: PlanAttachment[] = matched.map((m) => ({
          id: createAttachmentId(),
          name: m.name,
          path: m.path,
          kind: m.kind,
          scope,
          createdAt: now
        }));
        this.refreshDetailResourceRoots(items.map((i) => i.path));
        const previews = this.buildPreviewMapForItems(webview, items);
        void webview.postMessage({
          type: 'attachmentsAdded',
          nodeId: msg.nodeId,
          scope,
          items,
          previews,
          source: 'drop'
        });
        break;
      }
      case 'pickDialogLogFile': {
        const dialogId = (msg.dialogId || '').trim();
        if (!dialogId) return;
        const picked = await this.host.showOpenDialog({
          canSelectMany: false,
          canSelectFiles: true,
          canSelectFolders: false,
          openLabel: '选定为本地对话文件',
          filters: {
            '对话记录与文本 (*.jsonl;*.json;*.md;*.txt;*.log)': ['jsonl', 'json', 'md', 'txt', 'log'],
            '所有文件': ['*']
          }
        });
        if (!picked || picked.length === 0) return;
        const chosenPath = picked[0];
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = targetTask?.dialogs?.find((d) => d.id === dialogId);
        if (!targetTask || !dlg) return;
        dlg.logFilePath = chosenPath;
        targetTask.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(current);
        void webview.postMessage({
          type: 'toastMessage',
          text: `📂 已绑定本地对话文件：${path.basename(chosenPath)}`
        });
        break;
      }
      case 'pickDialogWorkspaceFolder': {
        const dialogId = (msg.dialogId || '').trim();
        if (!dialogId) return;
        const picked = await this.host.showOpenDialog({
          canSelectMany: true,
          canSelectFiles: false,
          canSelectFolders: true,
          openLabel: '加入此 Session 权限目录'
        });
        if (!picked || picked.length === 0) return;
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = targetTask?.dialogs?.find((d) => d.id === dialogId);
        if (!targetTask || !dlg) return;
        const parentTask = getInheritedParentTask(targetTask, current.tasks);
        const baseList = Array.isArray(dlg.workspacePaths)
          ? [...dlg.workspacePaths]
          : getEffectiveTaskProjectLinks(targetTask, parentTask).map((l) => l.path);
        const merged = normalizeDialogWorkspacePaths([...baseList, ...picked]) ?? [];
        dlg.workspacePaths = merged;
        targetTask.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(current);
        void webview.postMessage({
          type: 'toastMessage',
          text: `📁 已添加权限目录：${picked.map((p) => path.basename(p)).join('、')}`
        });
        break;
      }
      case 'autoResolveDialogLogFile': {
        const dialogId = (msg.dialogId || '').trim();
        if (!dialogId) return;
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = targetTask?.dialogs?.find((d) => d.id === dialogId);
        if (!targetTask || !dlg) return;

        const sid = (msg.sessionId ?? dlg.sessionId ?? '').trim();
        const aiTool = (msg.aiTool ?? dlg.aiTool ?? '').trim();
        if (!sid) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '请先填写对话编号再自动匹配本地对话文件'
          });
          return;
        }
        const dupOwner = findDuplicateDialogSessionOwner(current.tasks, sid, dlg.id);
        if (dupOwner) {
          void webview.postMessage({
            type: 'toastMessage',
            text: `⛔ 该 Session 已存在于${formatDuplicateSessionOwnerLabel(dupOwner)}，软件内同一 Session 不能重复绑定`
          });
          return;
        }
        const hit = findLocalDialogLogFile(sid, aiTool, os.homedir(), true);
        if (!hit) {
          void webview.postMessage({
            type: 'toastMessage',
            text: `未在 Antigravity 本地目录中找到 ID 为 ${sid.slice(0, 12)}… 的对话文件`
          });
          return;
        }
        dlg.sessionId = sid;
        dlg.logFilePath = hit.filePath;
        if (!aiTool && !(dlg.aiTool || '').trim()) {
          dlg.aiTool = hit.matchedTool;
          if (resolveGroupKind(dlg) !== 'topic' && isAntigravityToolName(dlg.aiTool) && !Array.isArray(dlg.workspacePaths)) {
            const parentTask = getInheritedParentTask(targetTask, current.tasks);
            const inherited = getEffectiveTaskProjectLinks(targetTask, parentTask).map((l) => l.path).filter(Boolean);
            if (inherited.length > 0) dlg.workspacePaths = inherited;
          }
        }
        targetTask.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(current);
        void webview.postMessage({
          type: 'toastMessage',
          text: `🔍 已匹配 ${hit.matchedTool} 对话文件：${path.basename(hit.filePath)}`
        });
        break;
      }
      case 'openAttachment':
      case 'openLocalFile': {
        const targetPath = resolveUserFilePath(msg.filePath || '');
        if (!targetPath || !fs.existsSync(targetPath)) {
          void webview.postMessage({
            type: 'toastMessage',
            text: `文件不存在或已被移动：${targetPath || '(空路径)'}`
          });
          return;
        }
        await this.host.openLocalFile(targetPath);
        break;
      }
      case 'jumpClientSession': {
        const dialogId = (msg.dialogId || msg.groupKey || '').trim();
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          (dialogId ? current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) : undefined) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = dialogId ? targetTask?.dialogs?.find((d) => d.id === dialogId) : undefined;
        const sid = (msg.sessionId ?? dlg?.sessionId ?? '').trim();
        const aiTool = (msg.aiTool ?? dlg?.aiTool ?? '').trim() || 'Antigravity';
        if (!sid) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '请先绑定对话编号后再跳转到对应客户端'
          });
          return;
        }
        const jumpMode: ClientJumpMode =
          msg.mode === 'cli' ? 'cli' : (msg.mode === 'gui' ? 'gui' : 'auto');
        const fallbackWorkspace = this.host.getWorkspaceRoots()[0];
        const effectiveProjectPath = this.resolveEffectiveAiProjectPath(targetTask, current.tasks);
        const plan = buildClientJumpPlan(
          aiTool,
          sid,
          effectiveProjectPath,
          jumpMode,
          resolveTerminalCwdFromProjectPath(effectiveProjectPath) ?? fallbackWorkspace
        );

        const preserveClipboard = Boolean(msg.preserveClipboard);
        if (plan.strategy === 'deeplink' && plan.deepLinkUrl) {
          const opened = await this.host.openExternalUrl(plan.deepLinkUrl);
          if (!opened) {
            if (!preserveClipboard) {
              await this.host.clipboardWriteText(plan.sessionId);
            }
            void webview.postMessage({
              type: 'toastMessage',
              text: preserveClipboard
                ? `未能唤起 ${plan.clientLabel} 深链（已保留剪贴板指令，Session #${plan.sessionId.slice(0, 6)}）`
                : `未能唤起 ${plan.clientLabel} 深链，已复制对话编号 (#${plan.sessionId.slice(0, 6)})`
            });
            return;
          }
          void webview.postMessage({ type: 'toastMessage', text: plan.toastText });
          break;
        }

        if (plan.strategy === 'cli-terminal' && plan.cliCommand) {
          const termName = plan.terminalName || `AI: ${plan.sessionId.slice(0, 6)}`;
          const termResult = await this.host.runCliInTerminal(plan.cliCommand, termName, plan.cwd);
          void webview.postMessage({
            type: 'toastMessage',
            text: termResult === 'reused' ? `💻 已切回终端「${termName}」` : plan.toastText
          });
          break;
        }

        if (!preserveClipboard) {
          await this.host.clipboardWriteText(plan.sessionId);
        }
        const shortSid = plan.sessionId.slice(0, 6);
        if (!preserveClipboard && plan.clientKey === 'antigravity-desktop' && plan.appName && this.host.activateAppAndSearch) {
          const searchResult = await this.host.activateAppAndSearch(plan.appName);
          const toastText =
            searchResult === 'opened-and-pasted'
              ? `📋 已切到 Antigravity 并自动搜索 #${shortSid}（确认结果后按回车即可跳转）`
              : searchResult === 'no-accessibility'
                ? `📋 已复制对话编号 (#${shortSid}) 并唤起 Antigravity（按 Cmd+K 粘贴搜索；如需自动搜索，请在「系统设置 → 隐私与安全性 → 辅助功能」勾选允许本应用）`
                : plan.toastText;
          void webview.postMessage({ type: 'toastMessage', text: toastText });
          break;
        }
        if (plan.appName && process.platform === 'darwin') {
          await new Promise<void>((resolve) => {
            execFile('open', ['-a', plan.appName!], () => resolve());
          });
        }
        void webview.postMessage({
          type: 'toastMessage',
          text: preserveClipboard && plan.appName
            ? `🚀 已复制指令并唤起 ${plan.clientLabel}（# ${shortSid}）`
            : plan.toastText
        });
        break;
      }
      case 'openDialogLogReader': {
        const dialogId = (msg.dialogId || msg.groupKey || '').trim();
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          (dialogId ? current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) : undefined) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = dialogId ? targetTask?.dialogs?.find((d) => d.id === dialogId) : undefined;
        const sid = (msg.sessionId ?? dlg?.sessionId ?? '').trim();
        const aiTool = (msg.aiTool ?? dlg?.aiTool ?? '').trim() || 'Antigravity';
        let resolvedPath = resolveUserFilePath(msg.filePath || dlg?.logFilePath || '');

        if ((!resolvedPath || !fs.existsSync(resolvedPath)) && sid) {
          const hit = findLocalDialogLogFile(sid, aiTool, os.homedir(), true);
          if (hit) {
            resolvedPath = hit.filePath;
            if (dlg && targetTask) {
              dlg.logFilePath = hit.filePath;
              if (!aiTool && !(dlg.aiTool || '').trim()) {
                dlg.aiTool = hit.matchedTool;
              }
              targetTask.updatedAt = Date.now();
              this.lastSourceId = undefined;
              await this.store.setState(current);
            }
          }
        }

        if (!resolvedPath || !fs.existsSync(resolvedPath)) {
          void webview.postMessage({
            type: 'toastMessage',
            text: sid
              ? `未找到 #${sid.slice(0, 8)} 的本地对话文件，可先在对话总览手动选择`
              : '请先绑定对话编号或选择本地对话文件'
          });
          return;
        }

        const parsed = parseDialogLogFile(resolvedPath, aiTool || dlg?.aiTool);
        const dialogLabel = dlg ? getDialogDisplayLabel(dlg) : path.basename(resolvedPath);
        const payload: LogReaderPayload = {
          dialogId: dlg?.id || dialogId,
          dialogLabel,
          sessionId: sid,
          aiTool: aiTool || dlg?.aiTool || '',
          filePath: resolvedPath,
          projectPath: targetTask?.projectPath,
          parsed
        };
        const title = `📖 ${dialogLabel}`;
        this.host.openLogReaderView(payload, title);
        break;
      }
      case 'syncDialogPromptsFromLog': {
        const dialogId = (msg.dialogId || msg.groupKey || '').trim();
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          (dialogId ? current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) : undefined) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = dialogId ? targetTask?.dialogs?.find((d) => d.id === dialogId) : undefined;
        if (!targetTask || !dlg || resolveGroupKind(dlg) === 'topic') {
          void webview.postMessage({
            type: 'toastMessage',
            text: '仅支持从已绑定对话的本地对话原文件反向补录内容'
          });
          return;
        }
        const sid = (msg.sessionId ?? dlg.sessionId ?? '').trim();
        const aiTool = (msg.aiTool ?? dlg.aiTool ?? '').trim();
        const resolvedPath = await this.resolveAndBindDialogLogPath(current, targetTask, dlg, {
          filePath: msg.filePath,
          sessionId: msg.sessionId,
          aiTool: msg.aiTool
        });

        if (!resolvedPath) {
          void webview.postMessage({
            type: 'toastMessage',
            text: sid
              ? `未找到 #${sid.slice(0, 8)} 的本地对话原文件，可先在对话总览手动选择`
              : '请先绑定对话编号或选择本地对话原文件'
          });
          return;
        }

        const parsed = parseDialogLogFile(resolvedPath, aiTool || dlg.aiTool, {
          includeInlineAttachmentData: true
        });
        const existingDialogNodes = getDialogNodesInSidebarOrder(targetTask, dlg.id).map((n) => ({
          id: n.id,
          title: n.title || '',
          promptText: n.promptText || '',
          isSentLocked: Boolean(n.isSentLocked),
          status: n.status || 'done',
          attachments: Array.isArray(n.attachments) ? n.attachments : []
        }));
        const candidates = extractSyncableUserPromptsFromLog(parsed, existingDialogNodes);
        if (candidates.length === 0) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '对话原文件中未解析到你发出的指令记录'
          });
          return;
        }
        const unmatchedLocalNodes = findUnmatchedLocalSentNodes(parsed, existingDialogNodes, candidates);
        const missingCandidates = candidates.filter((c) => !c.alreadyExists);
        const diffCandidates = candidates.filter((c) => c.alreadyExists && c.textDiffers);
        const missingAttCandidates = candidates.filter(
          (c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0
        );
        const matchedCount = candidates.filter((c) => c.alreadyExists).length;
        const orderNeedsFix = detectDialogOrderMismatch(
          candidates,
          existingDialogNodes.map((n) => n.id)
        );
        if (
          missingCandidates.length === 0 &&
          diffCandidates.length === 0 &&
          missingAttCandidates.length === 0 &&
          unmatchedLocalNodes.length === 0 &&
          !orderNeedsFix
        ) {
          void webview.postMessage({
            type: 'toastMessage',
            text: `✓ 该 Session 的 ${candidates.length} 条指令与原文件完全一致（顺序、正文与附件均已对齐）`
          });
          return;
        }

        const dialogLabel = getDialogDisplayLabel(dlg);
        let pickerResult: SyncPromptsPickerResult | undefined;
        if (this.host.showSyncPromptsPicker) {
          const modalCandidates: ExtractedUserPromptCandidate[] = candidates.map((c) =>
            c.inlineAttachments && c.inlineAttachments.length > 0
              ? {
                  ...c,
                  inlineAttachments: c.inlineAttachments.map(({ dataBase64: _omit, ...meta }) => meta)
                }
              : c
          );
          pickerResult = await this.host.showSyncPromptsPicker({
            taskId: targetTask.id,
            dialogId: dlg.id,
            dialogLabel,
            logFilePath: resolvedPath,
            orderNeedsFix,
            matchedCount,
            diffCount: diffCandidates.length,
            candidates: modalCandidates,
            ...(unmatchedLocalNodes.length > 0 ? { unmatchedLocalNodes } : {})
          });
        } else {
          pickerResult = {
            addTurnIndices: candidates.filter((c) => c.defaultSelected).map((c) => c.turnIndex),
            overwriteTurnIndices: [],
            syncAttachmentTurnIndices: missingAttCandidates
              .filter((c) => c.defaultSyncAttachments)
              .map((c) => c.turnIndex),
            deleteNodeIds: [],
            reorderExisting: orderNeedsFix
          };
        }
        if (!pickerResult) return;

        const freshState = this.store.getState();
        const freshTask = freshState.tasks.find((t) => t.id === targetTask.id);
        const freshDlg = freshTask?.dialogs?.find((d) => d.id === dlg.id);
        if (!freshTask || !freshDlg) return;

        const syncRes = this.applyDialogPromptSyncMutations(freshTask, freshDlg, candidates, {
          addTurnIndices: Array.isArray(pickerResult.addTurnIndices) ? pickerResult.addTurnIndices : [],
          overwriteTurnIndices: Array.isArray(pickerResult.overwriteTurnIndices) ? pickerResult.overwriteTurnIndices : [],
          syncAttachmentTurnIndices: Array.isArray(pickerResult.syncAttachmentTurnIndices)
            ? pickerResult.syncAttachmentTurnIndices
            : [],
          deleteNodeIds: Array.isArray(pickerResult.deleteNodeIds) ? pickerResult.deleteNodeIds : [],
          reorderExisting: Boolean(pickerResult.reorderExisting)
        });
        if (
          syncRes.addedCount === 0 &&
          syncRes.overwrittenCount === 0 &&
          syncRes.syncedAttachmentCount === 0 &&
          syncRes.deletedCount === 0 &&
          !syncRes.reordered
        ) {
          return;
        }

        this.refreshDetailResourceRoots(syncRes.touchedDirs);
        freshTask.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(freshState);
        if (syncRes.lastAddedId) {
          this.selectedNodeId = syncRes.lastAddedId;
          this.broadcastSelection();
        } else if (
          syncRes.deletedNodeIds.length > 0 &&
          this.selectedNodeId &&
          syncRes.deletedNodeIds.includes(this.selectedNodeId)
        ) {
          const fallbackNode = getDialogNodesInSidebarOrder(freshTask, freshDlg.id)[0];
          this.selectedNodeId = fallbackNode?.id;
          this.broadcastSelection();
        }
        const summaryParts: string[] = [];
        if (syncRes.addedCount > 0) summaryParts.push(`补录 ${syncRes.addedCount} 条`);
        if (syncRes.overwrittenCount > 0) summaryParts.push(`修正 ${syncRes.overwrittenCount} 条正文`);
        if (syncRes.syncedAttachmentCount > 0) {
          summaryParts.push(`为 ${syncRes.syncedAttachmentNodesCount} 条指令补齐 ${syncRes.syncedAttachmentCount} 个附件`);
        }
        if (syncRes.deletedCount > 0) {
          summaryParts.push(`删除 ${syncRes.deletedCount} 条原对话未找到的记录`);
        }
        if (syncRes.reordered) summaryParts.push('按原文件校准顺序');
        void webview.postMessage({
          type: 'toastMessage',
          text: `⬇ 已${summaryParts.join('、')}（「${dialogLabel}」）`
        });
        break;
      }
      case 'autoOrganizeSessionOutline': {
        this.ensureAiJobsLoaded();
        const dialogId = (msg.dialogId || msg.groupKey || '').trim();
        const current = this.store.getState();
        const targetTask =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
          (dialogId ? current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) : undefined) ??
          current.tasks.find((t) => t.id === current.activeTaskId) ??
          current.tasks[0];
        const dlg = dialogId ? targetTask?.dialogs?.find((d) => d.id === dialogId) : undefined;
        if (!targetTask || !dlg || resolveGroupKind(dlg) === 'topic') {
          void webview.postMessage({
            type: 'toastMessage',
            text: '仅支持对对话进行 Session 整理'
          });
          return;
        }

        const dialogLabel = getDialogDisplayLabel(dlg);
        const jobKey = this.getAiJobKey('outline', targetTask.id, dlg.id);
        const existingJob = this.aiJobs.get(jobKey);
        if (existingJob?.status === 'running' || existingJob?.status === 'queued') {
          void webview.postMessage({
            type: 'toastMessage',
            text:
              existingJob.status === 'queued'
                ? `⏳「${dialogLabel}」已在后台排队整理中（${existingJob.engineLabel}），可在顶部或左栏查看进度`
                : `⏳「${dialogLabel}」正在后台整理中（${existingJob.engineLabel}），可在顶部或左栏查看进度`
          });
          return;
        }
        if (existingJob?.status === 'ready' && !msg.forceRerun) {
          await this.openSavedSessionOutlineModal(webview, targetTask.id, dlg.id);
          return;
        }
        const inheritAutoArchive = Boolean(
          msg.autoArchiveOnComplete || (existingJob?.status === 'error' && existingJob.autoArchiveOnComplete)
        );
        const outlineKindLabel = inheritAutoArchive ? 'Session 整理并归档' : this.getAiKindLabel('outline');

        const preferredEng = this.getPreferredAnalysisEngine();
        const effectiveEng: AnalysisEngineId = preferredEng === 'auto' ? 'claude' : preferredEng;
        const mockJson = process.env.ACP_MOCK_OUTLINE_JSON || '';
        const cli = mockJson ? undefined : resolveAvailableAnalysisCli(effectiveEng, os.homedir(), process.env.PATH || '');

        const activeOutlineRunningCount = Array.from(this.aiJobs.values()).filter(
          (j) => j.kind === 'outline' && j.status === 'running'
        ).length;
        if ((mockJson || cli) && activeOutlineRunningCount >= this.outlineBatchConcurrency) {
          const engineLabel = mockJson ? 'AI 助手' : (cli?.label || 'Claude Code');
          const queuedAt = Date.now();
          this.aiJobs.set(jobKey, {
            jobKey,
            kind: 'outline',
            taskId: targetTask.id,
            dialogId: dlg.id,
            title: dialogLabel,
            kindLabel: outlineKindLabel,
            status: 'queued',
            engineLabel,
            targetAiTool: dlg.aiTool || undefined,
            startedAt: queuedAt,
            queuedAt,
            ...(inheritAutoArchive ? { autoArchiveOnComplete: true } : {})
          });
          this.clipboardReadyJobKeys.delete(jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
          void webview.postMessage({
            type: 'toastMessage',
            text: `⏳ 当前已有 ${activeOutlineRunningCount} 个对话正在精算，已将「${dialogLabel}」加入队列依次执行`
          });
          this.pumpOutlineJobQueue(webview);
          break;
        }

        const autoSyncRes = await this.syncMissingPromptsFromLogBeforeOutline(targetTask.id, dlg.id, msg);
        const syncedState = this.store.getState();
        const syncedTask = syncedState.tasks.find((t) => t.id === targetTask.id) ?? targetTask;
        const syncedDlg = syncedTask.dialogs?.find((d) => d.id === dlg.id) ?? dlg;
        const autoSyncNote =
          autoSyncRes.backfilledCount > 0 || autoSyncRes.reordered
            ? `（已先从原文件${autoSyncRes.backfilledCount > 0 ? `补齐 ${autoSyncRes.backfilledCount} 条漏录指令` : ''}${autoSyncRes.backfilledCount > 0 && autoSyncRes.reordered ? '并' : ''}${autoSyncRes.reordered ? '校准顺序' : ''}）`
            : '';

        const prep = this.prepareSessionOutlineContext(syncedTask, syncedDlg, msg);
        if ('errorText' in prep) {
          void webview.postMessage({ type: 'toastMessage', text: prep.errorText });
          return;
        }

        if (!mockJson && !cli) {
          // Graceful upgrade: no CLI installed -> automatically start external AI relay!
          await this.host.clipboardWriteText(prep.promptText);
          const relayRec: AiActivityJobRecord = {
            jobKey,
            kind: 'outline',
            taskId: syncedTask.id,
            dialogId: syncedDlg.id,
            title: prep.dialogLabel,
            kindLabel: this.getAiKindLabel('outline'),
            status: 'awaiting_paste',
            engineLabel: '外部 AI 接力',
            targetAiTool: prep.aiTool || undefined,
            usedLogContext: prep.usedLogContext,
            startedAt: Date.now(),
            promptPreview: prep.promptText,
            promptHash: computeRelayPromptFingerprint(prep.promptText),
            outlineInputs: prep.enrichedInputs
          };
          this.aiJobs.set(jobKey, relayRec);
          this.clipboardReadyJobKeys.delete(jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
          void webview.postMessage({
            type: 'toastMessage',
            text: `未检测到本地 CLI，已复制整理 Prompt${autoSyncNote}并挂起外送接力：在外部 AI 复制回复后切回点顶部「📥 读取剪贴板」即可预览`
          });
          return;
        }

        const engineLabel = mockJson ? 'AI 助手' : (cli?.label || 'Claude Code');
        const cwd = resolveTerminalCwdFromProjectPath(syncedTask.projectPath);
        const startedAt = Date.now();
        const runId = `outline:${syncedTask.id}:${syncedDlg.id}:${startedAt}`;
        this.aiJobs.set(jobKey, {
          jobKey,
          kind: 'outline',
          taskId: syncedTask.id,
          dialogId: syncedDlg.id,
          title: prep.dialogLabel,
          kindLabel: outlineKindLabel,
          status: 'running',
          engineLabel,
          targetAiTool: prep.aiTool || undefined,
          usedLogContext: prep.usedLogContext,
          startedAt,
          runId,
          ...(inheritAutoArchive ? { autoArchiveOnComplete: true } : {}),
          promptPreview: prep.promptText,
          outlineInputs: prep.enrichedInputs
        });
        this.clipboardReadyJobKeys.delete(jobKey);
        this.broadcastAiJobs();

        void webview.postMessage({
          type: 'toastMessage',
          text: inheritAutoArchive
            ? `⏳ 已在后台启动「${prep.dialogLabel}」Session 整理（${engineLabel}）${autoSyncNote}，完成后将自动归档`
            : `⏳ 已在后台启动「${prep.dialogLabel}」Session 整理（${engineLabel}）${autoSyncNote}，完成后不会打断当前操作，结果会保留在顶部和左栏`
        });

        void this.runSessionOutlineJob({
          jobKey,
          runId,
          taskId: syncedTask.id,
          dialogId: syncedDlg.id,
          dialogLabel: prep.dialogLabel,
          engineLabel,
          usedLogContext: prep.usedLogContext,
          promptText: prep.promptText,
          enrichedInputs: prep.enrichedInputs,
          cli,
          cwd,
          mockJson: mockJson || undefined
        });
        break;
      }
      case 'startAiExternalRelay': {
        this.ensureAiJobsLoaded();
        const kind: AiActivityJobKind = msg.aiJobKind === 'writing_advice' ? 'writing_advice' : 'outline';
        const current = this.store.getState();

        if (kind === 'outline') {
          const dialogId = (msg.dialogId || msg.groupKey || '').trim();
          const targetTask =
            (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
            (dialogId ? current.tasks.find((t) => t.dialogs?.some((d) => d.id === dialogId)) : undefined) ??
            current.tasks.find((t) => t.id === current.activeTaskId) ??
            current.tasks[0];
          const dlg = dialogId ? targetTask?.dialogs?.find((d) => d.id === dialogId) : undefined;
          if (!targetTask || !dlg || resolveGroupKind(dlg) === 'topic') {
            void webview.postMessage({ type: 'toastMessage', text: '仅支持对对话外送 AI 进行 Session 整理' });
            return;
          }
          const autoSyncRes = await this.syncMissingPromptsFromLogBeforeOutline(targetTask.id, dlg.id, msg);
          const syncedState = this.store.getState();
          const syncedTask = syncedState.tasks.find((t) => t.id === targetTask.id) ?? targetTask;
          const syncedDlg = syncedTask.dialogs?.find((d) => d.id === dlg.id) ?? dlg;
          const autoSyncNote =
            autoSyncRes.backfilledCount > 0 || autoSyncRes.reordered
              ? `（已先从原文件${autoSyncRes.backfilledCount > 0 ? `补齐 ${autoSyncRes.backfilledCount} 条漏录指令` : ''}${autoSyncRes.backfilledCount > 0 && autoSyncRes.reordered ? '并' : ''}${autoSyncRes.reordered ? '校准顺序' : ''}）`
              : '';
          const prep = this.prepareSessionOutlineContext(syncedTask, syncedDlg, msg);
          if ('errorText' in prep) {
            void webview.postMessage({ type: 'toastMessage', text: prep.errorText });
            return;
          }
          await this.host.clipboardWriteText(prep.promptText);
          const jobKey = this.getAiJobKey('outline', syncedTask.id, syncedDlg.id);
          const existing = this.aiJobs.get(jobKey);
          if (existing?.status === 'running' && existing.runId) {
            abortActiveCliRun(existing.runId);
          }
          const targetLabel = await this.launchTargetAiClientForRelay(
            prep.aiTool,
            prep.sid,
            this.resolveEffectiveAiProjectPath(syncedTask, syncedState.tasks)
          );
          this.aiJobs.set(jobKey, {
            jobKey,
            kind: 'outline',
            taskId: syncedTask.id,
            dialogId: syncedDlg.id,
            title: prep.dialogLabel,
            kindLabel: this.getAiKindLabel('outline'),
            status: 'awaiting_paste',
            engineLabel: `${targetLabel} 接力`,
            targetAiTool: prep.aiTool || targetLabel,
            usedLogContext: prep.usedLogContext,
            startedAt: Date.now(),
            promptPreview: prep.promptText,
            promptHash: computeRelayPromptFingerprint(prep.promptText),
            outlineInputs: prep.enrichedInputs
          });
          this.clipboardReadyJobKeys.delete(jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
          void webview.postMessage({
            type: 'toastMessage',
            text: `📋↗ 已复制 Session 整理指令${autoSyncNote}并切去 ${targetLabel}：复制回复切回软件，点顶部「📥 读取剪贴板」直接进树形预览`
          });
          return;
        }

        if (kind === 'writing_advice') {
          const targetTask =
            (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ??
            current.tasks.find((t) => t.id === current.activeTaskId) ??
            current.tasks[0];
          const nodeId = (msg.nodeId || '').trim();
          const targetNode = targetTask && nodeId ? findNodeById(targetTask.nodes, nodeId) : undefined;
          if (!targetTask || !targetNode) return;
          const dlg = targetNode.dialogId ? targetTask.dialogs?.find((d) => d.id === targetNode.dialogId) : undefined;
          const promptText = (msg.promptText || '').trim();
          if (!promptText) {
            void webview.postMessage({ type: 'toastMessage', text: '请先生成写作把关指令后再外送' });
            return;
          }
          await this.host.clipboardWriteText(promptText);
          const targetAi = (msg.targetAiTool || dlg?.aiTool || '').trim();
          const targetLabel = await this.launchTargetAiClientForRelay(
            targetAi,
            dlg?.sessionId,
            this.resolveEffectiveAiProjectPath(targetTask, current.tasks)
          );
          const jobKey = this.getAiJobKey('writing_advice', targetTask.id, targetNode.id);
          const existing = this.aiJobs.get(jobKey);
          if (existing?.status === 'running' && existing.runId) {
            abortActiveCliRun(existing.runId);
          }
          this.aiJobs.set(jobKey, {
            jobKey,
            kind: 'writing_advice',
            taskId: targetTask.id,
            dialogId: dlg?.id,
            nodeId: targetNode.id,
            title: getNodeDisplayTitle(targetNode),
            kindLabel: this.getAiKindLabel('writing_advice'),
            status: 'awaiting_paste',
            engineLabel: `${targetLabel} 接力`,
            targetAiTool: targetAi || targetLabel,
            startedAt: Date.now(),
            promptPreview: promptText,
            promptHash: computeRelayPromptFingerprint(promptText)
          });
          this.clipboardReadyJobKeys.delete(jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
          void webview.postMessage({
            type: 'toastMessage',
            text: `📋↗ 已复制写作把关指令并切去 ${targetLabel}：复制回复切回软件，点顶部「📥 读取剪贴板」即可解析为建议卡片`
          });
          return;
        }
        break;
      }
      case 'openAiJob': {
        const key = (msg.jobKey || '').trim();
        if (key) await this.openAiJob(webview, key);
        break;
      }
      case 'pasteAiJobFromClipboard': {
        const key = (msg.jobKey || '').trim();
        if (key) {
          await this.pasteAiJobReply(webview, key, {
            manualFallback: Boolean(msg.manualFallback),
            rawText: typeof msg.rawText === 'string' ? msg.rawText : undefined
          });
        }
        break;
      }
      case 'abortAiJob': {
        this.ensureAiJobsLoaded();
        const key = (msg.jobKey || '').trim();
        const rec = key ? this.aiJobs.get(key) : undefined;
        if (rec) {
          const wasRunning = rec.status === 'running';
          if (rec.runId) abortActiveCliRun(rec.runId);
          this.aiJobs.delete(key);
          this.clipboardReadyJobKeys.delete(key);
          this.persistAiJobs();
          this.broadcastAiJobs();
          if (rec.kind === 'outline') {
            this.finalizeOutlineJobOutcome(rec, 'aborted');
            if (wasRunning) this.pumpOutlineJobQueue(webview);
          }
          void webview.postMessage({
            type: 'toastMessage',
            text: `⏹ 已停止「${rec.title}」的 ${rec.kindLabel}`
          });
        }
        break;
      }
      case 'abortAllOutlineJobs': {
        this.ensureAiJobsLoaded();
        const activeJobs = Array.from(this.aiJobs.values()).filter(
          (j) => j.kind === 'outline' && (j.status === 'running' || j.status === 'queued')
        );
        if (activeJobs.length > 0) {
          for (const rec of activeJobs) {
            if (rec.runId) abortActiveCliRun(rec.runId);
            this.aiJobs.delete(rec.jobKey);
            this.clipboardReadyJobKeys.delete(rec.jobKey);
          }
          this.outlineBatchStats.clear();
          this.persistAiJobs();
          this.broadcastAiJobs();
          void webview.postMessage({
            type: 'toastMessage',
            text: `⏹ 已停止并清空 ${activeJobs.length} 个进行中/排队的 Session 整理任务`
          });
        }
        break;
      }
      case 'discardAiJob': {
        this.ensureAiJobsLoaded();
        const key = (msg.jobKey || '').trim();
        const rec = key ? this.aiJobs.get(key) : undefined;
        if (rec) {
          const wasRunning = rec.status === 'running';
          if (wasRunning && rec.runId) abortActiveCliRun(rec.runId);
          this.aiJobs.delete(key);
          this.clipboardReadyJobKeys.delete(key);
          this.persistAiJobs();
          this.broadcastAiJobs();
          if (rec.kind === 'outline') {
            this.finalizeOutlineJobOutcome(rec, 'aborted');
            if (wasRunning) this.pumpOutlineJobQueue(webview);
          }
          void webview.postMessage({
            type: 'toastMessage',
            text: `已清除「${rec.title}」的 ${rec.kindLabel}记录`
          });
        }
        break;
      }
      case 'openNextReadyOutline': {
        this.ensureAiJobsLoaded();
        const nextReady = this.getReadyOutlineJobsOrdered(undefined, msg.taskId)[0];
        if (!nextReady) {
          void webview.postMessage({ type: 'toastMessage', text: '当前没有待预览的整理方案' });
          break;
        }
        await this.openSavedSessionOutlineModal(webview, nextReady.taskId, nextReady.dialogId);
        break;
      }
      case 'batchSyncDialogPrompts': {
        if (msg.taskId && Array.isArray(msg.dialogIds) && msg.dialogIds.length > 0) {
          await this.runBatchSyncPromptsFlow(webview, msg.taskId, msg.dialogIds, {
            directApply: Boolean(msg.directApply)
          });
        }
        break;
      }
      case 'applyAllReadyOutlines': {
        await this.applyAllReadyOutlinePlans(webview, {
          applyDialogTitle: msg.applyDialogTitle
        });
        break;
      }
      case 'archiveSessionDialogsWithGuard': {
        await this.archiveSessionDialogsWithGuard(webview, msg);
        break;
      }
      case 'batchArchiveSelectedSessions': {
        await this.batchArchiveSelectedSessions(webview, msg);
        break;
      }
      case 'batchAutoOrganizeSessions': {
        if (msg.taskId && Array.isArray(msg.dialogIds) && msg.dialogIds.length > 0) {
          await this.runBatchAutoOutlineFlow(webview, msg.taskId, msg.dialogIds);
        }
        break;
      }
      case 'setMaxTopLevelTodos': {
        const current = this.store.getState();
        const norm = normalizeMaxTopLevelTodos(msg.maxTopLevelTodos);
        if (norm === undefined) {
          delete current.maxTopLevelTodos;
        } else {
          current.maxTopLevelTodos = norm;
        }
        reconcileState(current);
        await this.store.setState(current);
        this.broadcastState(current);
        const eff = resolveMaxTopLevelTodos(current);
        void webview.postMessage({
          type: 'toastMessage',
          text: eff === 0
            ? '⚙️ 已关闭草稿箱上限提醒'
            : `⚙️ 已设置草稿箱上限为 ${eff} 条`
        });
        break;
      }
      case 'promptTopLevelTodoLimit': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        await this.handleTopLevelTodoLimitReached(webview, target, {
          kind: msg.canAttachAsChild === false ? 'infoOnly' : 'addTodo',
          intentLabel: (msg.intentLabel || '').trim() || '准备新建草稿',
          dialogId: msg.dialogId,
          promptText: (msg.promptText || '').trim(),
          openEditor: msg.openEditor !== false
        });
        break;
      }
      case 'copyAiJobPrompt': {
        this.ensureAiJobsLoaded();
        const key = (msg.jobKey || '').trim();
        const rec = key ? this.aiJobs.get(key) : undefined;
        if (rec?.promptPreview) {
          await this.host.clipboardWriteText(rec.promptPreview);
          void webview.postMessage({
            type: 'toastMessage',
            text: `📋 已复制「${rec.title}」的分析 Prompt`
          });
        }
        break;
      }
      case 'checkRelayClipboard': {
        await this.checkClipboardForAwaitingAiJobs();
        break;
      }
      case 'openSavedSessionOutline': {
        await this.openSavedSessionOutlineModal(webview, msg.taskId, msg.dialogId || msg.groupKey);
        break;
      }
      case 'discardSavedSessionOutline': {
        this.ensureAiJobsLoaded();
        const rec = this.findOutlineJob(msg.taskId, msg.dialogId || msg.groupKey);
        if (rec) {
          const wasRunning = rec.status === 'running';
          if (wasRunning && rec.runId) abortActiveCliRun(rec.runId);
          this.aiJobs.delete(rec.jobKey);
          this.clipboardReadyJobKeys.delete(rec.jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
          this.finalizeOutlineJobOutcome(rec, 'aborted');
          if (wasRunning) this.pumpOutlineJobQueue(webview);
          void webview.postMessage({
            type: 'toastMessage',
            text: `已清除「${rec.title}」的 Session 整理记录`
          });
        }
        break;
      }
      case 'setAnalysisEngine': {
        const nextEngine: AnalysisEngineId = 'claude';
        const availableEngines = listAvailableAnalysisEngines(os.homedir(), process.env.PATH || '');
        for (const wv of this.targets.values()) {
          void wv.postMessage({ type: 'analysisConfigUpdate', engine: nextEngine, availableEngines });
        }
        break;
      }
      case 'pickTaskProjectPath': {
        const picked = await this.host.showOpenDialog({
          canSelectMany: false,
          canSelectFiles: false,
          canSelectFolders: true,
          openLabel: '选择关联项目文件夹'
        });
        if (!picked || picked.length === 0) return;
        void webview.postMessage({
          type: 'pickedTaskProjectPath',
          taskId: msg.taskId,
          ...(typeof msg.linkIndex === 'number' ? { linkIndex: msg.linkIndex } : {}),
          ...(msg.linkId ? { linkId: msg.linkId } : {}),
          ...(msg.linkRole === 'ai' || msg.linkRole === 'related' ? { linkRole: msg.linkRole } : {}),
          path: picked[0]
        });
        break;
      }
      case 'jumpTaskProject': {
        await this.jumpToTaskProject(msg.projectPath, msg.taskId);
        break;
      }
      case 'setTaskArchive': {
        await this.setTaskArchived(msg.taskId, Boolean(msg.archived));
        break;
      }
      case 'manageArchivedTasks': {
        await this.manageArchivedTasks();
        break;
      }
      case 'scanTaskAiConfig': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const includeGlobal =
          typeof msg.includeGlobal === 'boolean'
            ? msg.includeGlobal
            : target.aiConfig?.includeGlobal !== false;
        try {
          const parentTask = getInheritedParentTask(target, current.tasks);
          const snapshot = scanTaskAiConfig(target, { includeGlobal, parentTask });
          const nextAi = target.aiConfig ? { ...target.aiConfig } : {};
          if (includeGlobal) {
            delete nextAi.includeGlobal;
          } else {
            nextAi.includeGlobal = false;
          }
          nextAi.snapshot = snapshot;
          target.aiConfig = nextAi;
          target.updatedAt = Date.now();
          this.lastSourceId = undefined;
          await this.store.setState(current);
          const activeToolCount = snapshot.tools.filter((t) => t.configured).length;
          const activeSkillCount = snapshot.skills.filter((s) => s.status === 'active').length;
          const shelvedTotal =
            snapshot.skills.filter((s) => s.status === 'shelved').length +
            snapshot.artifacts.filter((a) => a.status === 'shelved').length;
          void webview.postMessage({
            type: 'aiConfigScanResult',
            taskId: target.id,
            ok: true
          });
          if (!msg.silent) {
            void webview.postMessage({
              type: 'toastMessage',
              text: `🔍 扫描完成：识别 ${activeToolCount} 个 AI 工具 · ${activeSkillCount} 个可用 Skill/命令${shelvedTotal > 0 ? ` · ${shelvedTotal} 项已忽略或未启用` : ''}`
            });
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          void webview.postMessage({
            type: 'aiConfigScanResult',
            taskId: target.id,
            ok: false,
            error: errMsg
          });
          if (!msg.silent) {
            void webview.postMessage({
              type: 'toastMessage',
              text: `扫描 AI 配置失败：${errMsg}`
            });
          }
        }
        break;
      }
      case 'checkTaskModulesHealth': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        try {
          const parentTask = getInheritedParentTask(target, current.tasks);
          const health = await checkTaskModulesHealthAsync(target, parentTask);
          this.host.updateTaskDetailAlert?.(target.id, health.hasChanges);
          const payload = {
            type: 'taskModulesHealthResult',
            taskId: target.id,
            health,
            forDetail: Boolean(msg.forDetail)
          };
          void webview.postMessage(payload);
          for (const wv of this.targets.values()) {
            if (wv !== webview) void wv.postMessage(payload);
          }
        } catch {
          // 路径体检失败不打断界面，保持上次结果
        }
        break;
      }
      case 'scanRecentFiles': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        const requestedDir = typeof msg.recentFilesDir === 'string' && msg.recentFilesDir.trim()
          ? msg.recentFilesDir.trim()
          : (target?.recentFilesDir || '~/Downloads');
        try {
          const result = await scanRecentModuleFilesAsync(requestedDir);
          void webview.postMessage({
            type: 'recentModuleFilesResult',
            taskId: msg.taskId || target?.id || '',
            ...result,
            error: ''
          });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          void webview.postMessage({
            type: 'recentModuleFilesResult',
            taskId: msg.taskId || target?.id || '',
            dir: requestedDir,
            resolvedDir: '',
            files: [],
            scannedAt: Date.now(),
            error: errMsg
          });
        }
        break;
      }
      case 'pickRecentFilesDir': {
        const picked = await this.host.showOpenDialog({
          canSelectMany: false,
          canSelectFiles: false,
          canSelectFolders: true,
          openLabel: '选择近期现场素材文件夹'
        });
        if (!picked || picked.length === 0) return;
        void webview.postMessage({
          type: 'pickedRecentFilesDir',
          taskId: msg.taskId,
          path: picked[0]
        });
        break;
      }
      case 'pickModulePaths': {
        const mode: 'file' | 'folder' = msg.modulePickMode === 'folder' ? 'folder' : 'file';
        const picked = await this.host.showOpenDialog({
          canSelectMany: true,
          canSelectFiles: mode === 'file',
          canSelectFolders: mode === 'folder',
          openLabel: mode === 'folder' ? '加入模块文件夹' : '加入模块文件'
        });
        if (!picked || picked.length === 0) return;
        void webview.postMessage({
          type: 'pickedModulePaths',
          taskId: typeof msg.taskId === 'string' ? msg.taskId : '',
          mode,
          paths: picked
        });
        break;
      }
      case 'markModulesSynced': {
        const taskId = typeof msg.taskId === 'string' ? msg.taskId.trim() : '';
        if (!taskId) return;
        const initial = this.store.getState();
        const initialTask = (initial.tasks || []).find((t) => t && t.id === taskId);
        if (!initialTask) return;
        const parentTask = getInheritedParentTask(initialTask, initial.tasks);
        const primaryRoot = getPrimaryModuleRootPath(initialTask, parentTask);
        const head = primaryRoot ? await getGitHeadShortAsync(primaryRoot) : '';
        // 等异步获取 git HEAD 后再取最新状态，避免覆盖同时到达的其他保存
        const latest = this.store.getState();
        const freshTask = (latest.tasks || []).find((t) => t && t.id === taskId);
        if (!freshTask) return;
        freshTask.modulesLastSyncedAt = new Date().toISOString();
        if (head) freshTask.modulesLastSyncedCommit = head;
        else delete freshTask.modulesLastSyncedCommit;
        freshTask.updatedAt = Date.now();
        reconcileState(latest);
        this.lastSourceId = undefined;
        await this.store.setState(latest);
        this.broadcastState(latest);
        try {
          const freshParent = getInheritedParentTask(freshTask, latest.tasks);
          const health = await checkTaskModulesHealthAsync(freshTask, freshParent);
          this.host.updateTaskDetailAlert?.(freshTask.id, health.hasChanges);
          void webview.postMessage({
            type: 'taskModulesHealthResult',
            taskId: freshTask.id,
            health,
            forDetail: false
          });
        } catch {
          // 体检失败不影响同步记录
        }
        break;
      }
      case 'aiSyncActiveModules': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const preferredEngine: AnalysisEngineId = 'claude';
        const skipCli = process.env.ACP_SKIP_CLI_IN_TEST === '1' || msg.skipCli === true;
        try {
          const result = await collectModuleSyncProposalsAsync({
            task: target,
            parentTask,
            engine: preferredEngine,
            homeDir: os.homedir(),
            pathEnv: process.env.PATH || '',
            skipCli
          });
          void webview.postMessage({
            type: 'activeModulesSyncResult',
            taskId: target.id,
            ok: true,
            result
          });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          void webview.postMessage({
            type: 'activeModulesSyncResult',
            taskId: target.id,
            ok: false,
            error: errMsg
          });
        }
        break;
      }
      case 'createDraftWithModule': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const moduleId = (msg.moduleId || '').trim();
        const module = (Array.isArray(target.activeModules) ? target.activeModules : []).find(
          (m) => m && m.id === moduleId && m.status !== 'archived'
        );
        if (!module) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '未找到这个活动模块，可能已被归档或删除'
          });
          return;
        }
        ensureTaskDialogs(target);
        const topicDlg = findOrCreateTopicInbox(target);
        const newNode = createNode({
          title: '',
          growthKind: 'main',
          status: 'draft',
          dialogId: topicDlg.id,
          dialogMode: 'inherit',
          sessionId: '',
          activeModuleId: module.id
        });
        if (!Array.isArray(target.nodes)) target.nodes = [];
        target.nodes.push(newNode);
        const nowIso = new Date().toISOString();
        module.useCount = (typeof module.useCount === 'number' && module.useCount > 0 ? Math.floor(module.useCount) : 0) + 1;
        module.lastUsedAt = nowIso;
        module.updatedAt = nowIso;
        target.lastUsedModuleId = module.id;
        target.updatedAt = Date.now();
        reconcileState(current);
        this.lastSourceId = undefined;
        await this.store.setState(current);
        this.broadcastState(current);
        this.selectedNodeId = newNode.id;
        this.broadcastSelection();
        await this.postOrQueueSidebar({ type: 'selectNodeFromHost', nodeId: newNode.id });
        this.openDetailPanel(newNode.id, false, { taskId: target.id });
        void webview.postMessage({
          type: 'toastMessage',
          text: `已新建草稿并关联「${module.name}」`
        });
        break;
      }
      case 'switchAndOpenTaskDetail': {
        const targetId = typeof msg.taskId === 'string' ? msg.taskId.trim() : '';
        if (!targetId) return;
        const detailSubTab = 'archive';
        if (this.tryRedirectToOpenTaskWindow(webview, targetId, { openTaskDetailSubTab: detailSubTab })) {
          return;
        }
        this.lastSourceId = typeof msg.sourceId === 'string' ? msg.sourceId : undefined;
        const switched = this.store.setWindowActiveTask(targetId);
        const targetTask = switched.tasks.find((t) => t.id === switched.activeTaskId);
        if (!targetTask) return;
        this.focusTargetInActiveTask({ openTaskDetailSubTab: detailSubTab });
        void switched;
        break;
      }
      case 'openTaskWindow': {
        const targetId = typeof msg.taskId === 'string' ? msg.taskId.trim() : '';
        if (!targetId) return;
        const activeId = this.store.getActiveTask()?.id;
        if (targetId === activeId) {
          const targetTask = this.store.getState().tasks.find((t) => t.id === targetId);
          void webview.postMessage({
            type: 'toastMessage',
            text: `🪟 「${targetTask?.title || '该主题'}」已在当前窗口打开，同一主题只保留 1 个窗口`
          });
          return;
        }
        if (
          this.tryRedirectToOpenTaskWindow(webview, targetId, {
            ...(msg.subTab ? { openTaskDetailSubTab: msg.subTab } : {})
          })
        ) {
          return;
        }
        await this.host.openTaskWindow?.(targetId);
        break;
      }
      case 'listRecentLocalSessions': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const boundProjectIds = getEffectiveTaskAgyProjectIds(target, parentTask);
        const sessions = listRecentAntigravitySessionsForProjects(boundProjectIds, {
          homeDir: os.homedir(),
          limit: 30
        });
        const nameById = new Map(listAntigravityProjects(os.homedir()).map((p) => [p.id, p.name]));
        const boundProjectNames = boundProjectIds.map((id) => nameById.get(id) || id);
        void webview.postMessage({
          type: 'recentLocalSessionsResult',
          taskId: target.id,
          groupKey: typeof msg.groupKey === 'string' ? msg.groupKey : '',
          hasBoundDirs: boundProjectIds.length > 0,
          hasBoundProject: boundProjectIds.length > 0,
          boundProjectNames,
          sessions
        });
        break;
      }
      case 'listAntigravityProjects': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        this.broadcastAntigravityProjects(webview, target);
        break;
      }
      case 'setTaskAgyProjects': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const nextIds = msg.inherit === true ? undefined : (normalizeAgyProjectIds(msg.projectIds) ?? []);
        const applied = this.applyTaskAgyProjectSelection(current, target, nextIds);
        if (applied.changed) {
          target.updatedAt = Date.now();
          this.lastSourceId = undefined;
          await this.store.setState(current);
        }
        this.broadcastAntigravityProjects(webview, target);
        void webview.postMessage({
          type: 'toastMessage',
          text: msg.inherit === true
            ? '↩ 已改回继承主主题的 Antigravity 项目绑定'
            : (applied.autoFilledPath
                ? `🔗 已绑定 Antigravity 项目，并回填 AI 库：${applied.autoFilledPath}`
                : '🔗 已更新 Antigravity 项目绑定')
        });
        break;
      }
      case 'pickAntigravityProjects': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const projects = listAntigravityProjects(os.homedir());
        const currentIds = getEffectiveTaskAgyProjectIds(target, parentTask);
        const picked = await this.host.showAntigravityProjectPicker?.({
          projects,
          currentIds,
          title: `选择 Antigravity 项目 · ${target.title || '未命名主题'}`
        });
        if (!picked || !Array.isArray(picked.projectIds)) return;
        const applied = this.applyTaskAgyProjectSelection(current, target, picked.projectIds);
        if (applied.changed) {
          target.updatedAt = Date.now();
          this.lastSourceId = undefined;
          await this.store.setState(current);
        }
        this.broadcastAntigravityProjects(webview, target);
        void webview.postMessage({
          type: 'toastMessage',
          text: applied.autoFilledPath
            ? `🔗 已绑定 Antigravity 项目，并回填 AI 库：${applied.autoFilledPath}`
            : (picked.projectIds.length > 0 ? '🔗 已更新 Antigravity 项目绑定' : '🔗 已取消 Antigravity 项目绑定')
        });
        break;
      }
      case 'openAntigravityImportModal': {
        const current = this.store.getState();
        let target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const existingSessionIds: string[] = [];
        const seenExistingSidSet = new Set<string>();
        for (const t of current.tasks) {
          for (const d of t.dialogs || []) {
            if (resolveGroupKind(d) === 'topic') continue;
            const cleanSid = String(d.sessionId || '').trim();
            if (!cleanSid) continue;
            const sidKey = cleanSid.toLowerCase();
            if (seenExistingSidSet.has(sidKey)) continue;
            seenExistingSidSet.add(sidKey);
            existingSessionIds.push(cleanSid);
          }
        }

        let modalRes: AntigravityImportModalResult | undefined;
        let includeAllProjects = false;
        for (let attempt = 0; attempt < 6; attempt += 1) {
          // 每次重新读取最新状态，确保弹窗内刚绑定/回填 AI 库后能立即反映到重新打开的弹窗。
          const loopState = this.store.getState();
          const loopTarget = loopState.tasks.find((t) => t.id === target.id) || target;
          const loopParent = getInheritedParentTask(loopTarget, loopState.tasks);
          const boundDirs = Array.from(
            new Set(
              getEffectiveTaskProjectLinks(loopTarget, loopParent)
                .map((l) => (l.path || '').trim())
                .filter(Boolean)
            )
          );
          const projects = listAntigravityProjects(os.homedir());
          const nameById = new Map(projects.map((p) => [p.id, p.name]));
          const effectiveProjectIds = getEffectiveTaskAgyProjectIds(loopTarget, loopParent);
          const boundProjects = effectiveProjectIds.map((id) => ({ id, name: nameById.get(id) || id }));
          const suggestedProjects = suggestAntigravityProjectsForDirs(boundDirs, projects)
            .filter((p) => !effectiveProjectIds.includes(p.id))
            .map((p) => ({ id: p.id, name: p.name }));
          // 未绑定项目时默认不把全机记录倒给前端，仅在弹窗内显式切换「全机记录」时才加载。
          const sessions = effectiveProjectIds.length === 0 && !includeAllProjects
            ? []
            : listAntigravitySessionsForImport([], {
                homeDir: os.homedir(),
                limit: 600,
                boundProjectIds: effectiveProjectIds,
                includeAllProjects
              });
          modalRes = await this.host.showAntigravityImportModal?.({
            taskId: loopTarget.id,
            taskTitle: loopTarget.title || '未命名主题',
            boundDirs,
            boundProjectIds: effectiveProjectIds,
            boundProjects,
            suggestedProjects,
            existingSessionIds,
            sessions,
            includeAllProjects
          });
          if (!modalRes) break;
          if (modalRes.action === 'loadAllProjects') {
            includeAllProjects = true;
            continue;
          }
          if (modalRes.action === 'bindSuggestedProject' || modalRes.bindSuggestedProjectId) {
            const bindId = String(
              modalRes.bindSuggestedProjectId || suggestedProjects[0]?.id || ''
            ).trim();
            if (!bindId) break;
            const fresh = this.store.getState();
            const freshTarget = fresh.tasks.find((t) => t.id === target.id);
            if (freshTarget) {
              const applied = this.applyTaskAgyProjectSelection(fresh, freshTarget, [bindId]);
              if (applied.changed) {
                freshTarget.updatedAt = Date.now();
                this.lastSourceId = undefined;
                await this.store.setState(fresh);
              }
              target = freshTarget;
              this.broadcastAntigravityProjects(webview, freshTarget);
              void webview.postMessage({
                type: 'toastMessage',
                text: applied.autoFilledPath
                  ? `🔗 已绑定 Antigravity 项目，并回填 AI 库：${applied.autoFilledPath}`
                  : '🔗 已绑定 Antigravity 项目'
              });
            }
            includeAllProjects = false;
            continue;
          }
          if (modalRes.action === 'bindProject') {
            const picked = await this.host.showAntigravityProjectPicker?.({
              projects,
              currentIds: effectiveProjectIds,
              title: `选择 Antigravity 项目 · ${loopTarget.title || '未命名主题'}`
            });
            if (picked && Array.isArray(picked.projectIds)) {
              const fresh = this.store.getState();
              const freshTarget = fresh.tasks.find((t) => t.id === target.id);
              if (freshTarget) {
                const applied = this.applyTaskAgyProjectSelection(fresh, freshTarget, picked.projectIds);
                if (applied.changed) {
                  freshTarget.updatedAt = Date.now();
                  this.lastSourceId = undefined;
                  await this.store.setState(fresh);
                }
                target = freshTarget;
                this.broadcastAntigravityProjects(webview, freshTarget);
              }
            }
            includeAllProjects = false;
            continue;
          }
          if (modalRes.action === 'createManualDialog') {
            const fresh = this.store.getState();
            const freshTarget = fresh.tasks.find((t) => t.id === target.id);
            if (freshTarget) {
              ensureTaskDialogs(freshTarget);
              const newDlg: PlanDialog = {
                id: uid('dlg'),
                title: '',
                sessionId: '',
                kind: 'dialog',
                isNew: false
              };
              freshTarget.dialogs = [...(freshTarget.dialogs || []), newDlg];
              freshTarget.updatedAt = Date.now();
              this.lastSourceId = undefined;
              await this.store.setState(fresh);
              this.openDialogPanel(newDlg.id, false, { taskId: freshTarget.id });
            }
            return;
          }
          break;
        }
        if (!modalRes || !Array.isArray(modalRes.items) || modalRes.items.length === 0) {
          return;
        }

        const freshState = this.store.getState();
        const freshTask = freshState.tasks.find((t) => t.id === target.id);
        if (!freshTask) return;
        ensureTaskDialogs(freshTask);
        if (!Array.isArray(freshTask.dialogs)) freshTask.dialogs = [];
        if (!Array.isArray(freshTask.nodes)) freshTask.nodes = [];

        const existingSidSet = new Set<string>();
        for (const t of freshState.tasks || []) {
          for (const d of t.dialogs || []) {
            if (resolveGroupKind(d) === 'topic') continue;
            const cleanSid = String(d.sessionId || '').trim().toLowerCase();
            if (cleanSid) existingSidSet.add(cleanSid);
          }
        }

        let importedCount = 0;
        let importedPromptTotal = 0;
        let firstImportedDlgId = '';
        let firstImportedNodeId = '';
        const now = Date.now();

        for (let idx = 0; idx < modalRes.items.length; idx += 1) {
          const item = modalRes.items[idx];
          const cleanSid = String(item?.sessionId || '').trim();
          if (!cleanSid) continue;
          const sidKey = cleanSid.toLowerCase();
          if (existingSidSet.has(sidKey)) continue;
          existingSidSet.add(sidKey);

          const rawName = String(item.sessionName || '').trim();
          const rawPreview = String(item.titlePreview || '').trim();
          const cleanTitle = rawName || (rawPreview ? (rawPreview.length > 34 ? `${rawPreview.slice(0, 34)}…` : rawPreview) : '');
          const wsCandidates = Array.isArray(item.workspacePaths) && item.workspacePaths.length > 0
            ? item.workspacePaths
            : (item.matchedWorkspacePath ? [item.matchedWorkspacePath] : undefined);
          const normWs = normalizeDialogWorkspacePaths(wsCandidates);

          let resolvedLogPath = item.logFilePath ? resolveUserFilePath(item.logFilePath) : '';
          if (!resolvedLogPath || !fs.existsSync(resolvedLogPath)) {
            const found = findLocalDialogLogFile(cleanSid, 'Antigravity', os.homedir(), true);
            if (found?.filePath) resolvedLogPath = found.filePath;
          }
          const hasExistingLog = Boolean(resolvedLogPath && fs.existsSync(resolvedLogPath));

          const importedActiveAt =
            typeof item.updatedAtMs === 'number' && Number.isFinite(item.updatedAtMs) && item.updatedAtMs > 0
              ? item.updatedAtMs
              : undefined;
          const newDlg: PlanDialog = {
            id: uid('dlg'),
            kind: 'dialog',
            aiTool: 'Antigravity',
            sessionId: cleanSid,
            ...(cleanTitle ? { title: cleanTitle } : {}),
            ...(normWs && normWs.length > 0 ? { workspacePaths: normWs } : {}),
            ...(hasExistingLog ? { logFilePath: resolvedLogPath } : {}),
            ...(importedActiveAt ? { lastActiveAt: importedActiveAt } : {})
          };

          const firstArchivedIdx = freshTask.dialogs.findIndex((d) => Boolean(d.archived));
          if (firstArchivedIdx >= 0) {
            freshTask.dialogs.splice(firstArchivedIdx, 0, newDlg);
          } else {
            freshTask.dialogs.push(newDlg);
          }

          let firstNodeIdForDlg = '';
          if (hasExistingLog) {
            try {
              const parsed = parseDialogLogFile(resolvedLogPath, 'Antigravity');
              const candidates = extractSyncableUserPromptsFromLog(parsed, []);
              if (candidates.length > 0) {
                const syncRes = this.applyDialogPromptSyncMutations(freshTask, newDlg, candidates, {
                  addTurnIndices: candidates.map((c) => c.turnIndex),
                  reorderExisting: false
                });
                importedPromptTotal += syncRes.addedCount;
                const createdForDlg = freshTask.nodes.find((n) => n.dialogId === newDlg.id);
                if (createdForDlg) firstNodeIdForDlg = createdForDlg.id;
              }
            } catch {
              // fallback below
            }
          }

          if (!firstNodeIdForDlg) {
            const draftNode = createNode({
              title: '',
              growthKind: 'bundle',
              status: 'draft',
              dialogId: newDlg.id,
              dialogMode: 'inherit',
              sessionId: cleanSid,
              aiTool: 'Antigravity',
              updatedAt: now + idx
            });
            freshTask.nodes.push(draftNode);
            firstNodeIdForDlg = draftNode.id;
          }

          if (!firstImportedDlgId) {
            firstImportedDlgId = newDlg.id;
            firstImportedNodeId = firstNodeIdForDlg;
          }
          importedCount += 1;
        }

        if (importedCount === 0) {
          void webview.postMessage({
            type: 'toastMessage',
            text: '选中的 Antigravity Session 均已存在于软件中（同一 Session 不能重复导入）'
          });
          return;
        }

        freshTask.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(freshState);

        this.selectedDialogId = firstImportedDlgId;
        if (firstImportedNodeId) {
          this.selectedNodeId = firstImportedNodeId;
        }
        this.broadcastSelection();
        this.broadcastDialogSelection();
        void webview.postMessage({
          type: 'focusImportedDialog',
          dialogId: firstImportedDlgId,
          nodeId: firstImportedNodeId
        });
        void webview.postMessage({
          type: 'toastMessage',
          text: `✓ 已导入 ${importedCount} 个 Session${importedPromptTotal > 0 ? `（带入 ${importedPromptTotal} 条提问）` : ''}`
        });
        break;
      }
      case 'getDialogClientLiveStatus': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const dlgId = typeof msg.dialogId === 'string' ? msg.dialogId.trim() : '';
        const dlg = dlgId ? (target.dialogs || []).find((d) => d.id === dlgId) : undefined;
        if (!dlg || resolveGroupKind(dlg) === 'topic') return;
        const existingPrompts = (target.nodes || [])
          .filter((n) => n.dialogId === dlg.id)
          .map((n) => n.promptText || '');
        const cacheKey = `${target.id}|${dlg.id}`;
        const cached = this.dialogClientStatusCache.get(cacheKey);
        let status: ClientSessionLiveStatus;
        if (cached && Date.now() - cached.at < 3000) {
          status = cached.value;
        } else {
          let flight = this.dialogClientStatusInFlight.get(cacheKey);
          if (!flight) {
            const run = (async (): Promise<ClientSessionLiveStatus> => {
              await new Promise<void>((resolve) => setImmediate(resolve));
              let resolvedLogPath = resolveUserFilePath(dlg.logFilePath || '');
              let resolvedAiTool = (dlg.aiTool || '').trim();
              if ((!resolvedLogPath || !fs.existsSync(resolvedLogPath)) && dlg.sessionId) {
                const hit = findLocalDialogLogFile(dlg.sessionId, resolvedAiTool, os.homedir(), true);
                if (hit) {
                  resolvedLogPath = hit.filePath;
                  if (!resolvedAiTool) resolvedAiTool = hit.matchedTool;
                }
              }
              const nextStatus = await readClientSessionLiveStatusAsync({
                sessionId: dlg.sessionId,
                aiTool: resolvedAiTool,
                logFilePath: resolvedLogPath,
                existingPromptTexts: existingPrompts,
                homeDir: os.homedir()
              });
              this.dialogClientStatusCache.set(cacheKey, { at: Date.now(), value: nextStatus });
              return nextStatus;
            })();
            run.then(
              () => { if (this.dialogClientStatusInFlight.get(cacheKey) === run) this.dialogClientStatusInFlight.delete(cacheKey); },
              () => { if (this.dialogClientStatusInFlight.get(cacheKey) === run) this.dialogClientStatusInFlight.delete(cacheKey); }
            );
            this.dialogClientStatusInFlight.set(cacheKey, run);
            flight = run;
          }
          try {
            status = await flight;
          } catch {
            return;
          }
        }
        void webview.postMessage({
          type: 'dialogClientLiveStatus',
          taskId: target.id,
          dialogId: dlg.id,
          status
        });
        break;
      }
      case 'requestSidebarLiveMeta': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target) return;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const effectiveProjectIds = getEffectiveTaskAgyProjectIds(target, parentTask);
        const hasBoundAgyProject = effectiveProjectIds.length > 0;
        const existingSessionIds: string[] = [];
        for (const t of current.tasks) {
          for (const d of t.dialogs || []) {
            if (resolveGroupKind(d) === 'topic') continue;
            const cleanSid = String(d.sessionId || '').trim();
            if (cleanSid) existingSessionIds.push(cleanSid);
          }
        }
        const dialogs = (target.dialogs || []).filter((d) => d && resolveGroupKind(d) !== 'topic' && (d.sessionId || d.logFilePath));
        const cacheKey = `${target.id}|${effectiveProjectIds.join(',')}|${existingSessionIds.length}|${dialogs.map((d) => d.id).join(',')}`;
        const cached = this.sidebarLiveMetaCache.get(cacheKey);
        let result: {
          byDialogId: Record<string, SidebarDialogLiveMeta>;
          unimportedNewSessionCount: number;
          hasBoundAgyProject: boolean;
        };
        if (cached && Date.now() - cached.at < 3000) {
          result = cached.value;
        } else {
          let flight = this.sidebarLiveMetaInFlight.get(cacheKey);
          if (!flight) {
            const run = (async () => {
              await new Promise<void>((resolve) => setImmediate(resolve));
              const nowMs = Date.now();
              let unimportedNewSessionCount = 0;
              if (hasBoundAgyProject) {
                try {
                  unimportedNewSessionCount = await countUnimportedAntigravitySessionsAsync({
                    boundProjectIds: effectiveProjectIds,
                    existingSessionIds,
                    homeDir: os.homedir()
                  });
                } catch {
                  unimportedNewSessionCount = 0;
                }
              }
              let byDialogId: Record<string, SidebarDialogLiveMeta> = {};
              if (dialogs.length > 0) {
                const batchInput = dialogs.map((dlg) => {
                  let resolvedLogPath = resolveUserFilePath(dlg.logFilePath || '');
                  let resolvedAiTool = (dlg.aiTool || '').trim();
                  const sid = (dlg.sessionId || '').trim();
                  if ((!resolvedLogPath || !fs.existsSync(resolvedLogPath)) && sid) {
                    const pathCacheKey = `${resolvedAiTool}|${sid}`;
                    const cachedPath = this.resolvedLogPathCache.get(pathCacheKey);
                    if (cachedPath && nowMs - cachedPath.checkedAt < 60_000 && (!cachedPath.filePath || fs.existsSync(cachedPath.filePath))) {
                      if (cachedPath.filePath) {
                        resolvedLogPath = cachedPath.filePath;
                        if (!resolvedAiTool) resolvedAiTool = cachedPath.matchedTool;
                      }
                    } else {
                      const hit = findLocalDialogLogFile(sid, resolvedAiTool, os.homedir(), true);
                      this.resolvedLogPathCache.set(pathCacheKey, {
                        filePath: hit?.filePath || '',
                        matchedTool: hit?.matchedTool || '',
                        checkedAt: nowMs
                      });
                      if (hit) {
                        resolvedLogPath = hit.filePath;
                        if (!resolvedAiTool) resolvedAiTool = hit.matchedTool;
                      }
                    }
                  }
                  const dlgNodes = (target.nodes || [])
                    .filter((n) => n && n.dialogId === dlg.id)
                    .map((n) => ({ id: n.id, promptText: n.promptText || '', title: n.title || '' }));
                  return {
                    dialogId: dlg.id,
                    sessionId: sid,
                    aiTool: resolvedAiTool,
                    logFilePath: resolvedLogPath,
                    nodes: dlgNodes
                  };
                });
                byDialogId = await readSidebarDialogsLiveMetaAsync({
                  dialogs: batchInput,
                  homeDir: os.homedir()
                });
              }
              const nextResult = { byDialogId, unimportedNewSessionCount, hasBoundAgyProject };
              this.sidebarLiveMetaCache.set(cacheKey, { at: Date.now(), value: nextResult });
              return nextResult;
            })();
            run.then(
              () => { if (this.sidebarLiveMetaInFlight.get(cacheKey) === run) this.sidebarLiveMetaInFlight.delete(cacheKey); },
              () => { if (this.sidebarLiveMetaInFlight.get(cacheKey) === run) this.sidebarLiveMetaInFlight.delete(cacheKey); }
            );
            this.sidebarLiveMetaInFlight.set(cacheKey, run);
            flight = run;
          }
          try {
            result = await flight;
          } catch {
            result = { byDialogId: {}, unimportedNewSessionCount: 0, hasBoundAgyProject };
          }
        }
        void webview.postMessage({
          type: 'sidebarLiveMeta',
          taskId: target.id,
          byDialogId: result.byDialogId,
          unimportedNewSessionCount: result.unimportedNewSessionCount,
          hasBoundAgyProject: result.hasBoundAgyProject
        });
        break;
      }
      case 'analyzeNodePromptAdvice': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        if (!target || !msg.nodeId) return;
        const targetNode = findNodeById(target.nodes, msg.nodeId);
        if (!targetNode) return;
        const dlg = (target.dialogs || []).find((d) => d.id === targetNode.dialogId);

        let aiScanAutoRan = false;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const scanLinks = getEffectiveTaskProjectLinks(target, parentTask).filter((l) => l.scanEnabled !== false && Boolean(l.path.trim()));
        const existingSnap = target.aiConfig?.snapshot;
        const scannedPathsSet = new Set((existingSnap?.dirDetections || []).map((d) => d.path));
        const hasUncoveredRealDir = Boolean(
          existingSnap &&
          scanLinks.some((l) => !scannedPathsSet.has(l.path) && fs.existsSync(resolveUserFilePath(l.path)))
        );
        if (!existingSnap || hasUncoveredRealDir) {
          try {
            const snapshot = scanTaskAiConfig(target, {
              includeGlobal: target.aiConfig?.includeGlobal !== false,
              parentTask
            });
            target.aiConfig = {
              ...(target.aiConfig || {}),
              snapshot
            };
            target.updatedAt = Date.now();
            this.lastSourceId = undefined;
            await this.store.setState(current);
            aiScanAutoRan = true;
          } catch {
            // ignore auto-scan errors and continue advice
          }
        }

        // 「接上刚才」严格按左栏 Session 对话框当前实时排序（含父子树序与分段），只取当前条目之前的前序需求条
        const recentDialogSteps: Array<{ title?: string; promptText: string }> = [];
        if (dlg && resolveGroupKind(dlg) !== 'topic') {
          const orderedDlgNodes = getDialogNodesInSidebarOrder(target, dlg.id);
          const curIdx = orderedDlgNodes.findIndex((n) => n.id === targetNode.id);
          const precedingNodes = (curIdx >= 0 ? orderedDlgNodes.slice(0, curIdx) : orderedDlgNodes).filter(
            (n) => n.id !== targetNode.id && Boolean((n.promptText || n.title || '').trim())
          );
          for (const n of precedingNodes.slice(-4)) {
            recentDialogSteps.push({
              title: n.title,
              promptText: String(n.promptText || '').trim()
            });
          }
        }

        // 从对话关联的本地日志自动截取最近 1~2 轮真实交互现场（哪怕是在外部客户端刚聊完）
        const recentLogTurns: Array<{ role: 'user' | 'assistant'; text: string }> = [];
        let dialogContextTokens: number | undefined;
        let dialogBackendStepCount: number | undefined;
        let dialogIdleMinutes: number | undefined;
        let dialogCacheHitRatio: number | undefined;
        let dialogCacheCold: boolean | undefined;
        if (dlg && resolveGroupKind(dlg) !== 'topic') {
          let logPath = resolveUserFilePath(dlg.logFilePath || '');
          const sid = (dlg.sessionId || '').trim();
          const aiTool = (dlg.aiTool || '').trim();
          if ((!logPath || !fs.existsSync(logPath)) && sid) {
            const hit = findLocalDialogLogFile(sid, aiTool, os.homedir(), false);
            if (hit && fs.existsSync(hit.filePath)) {
              logPath = hit.filePath;
            }
          }
          if (logPath && fs.existsSync(logPath)) {
            try {
              const parsedLog = parseDialogLogFile(logPath, aiTool);
              dialogContextTokens = parsedLog.contextTokens;
              dialogBackendStepCount = parsedLog.backendStepCount;
              dialogCacheHitRatio = parsedLog.lastCacheHitRatio;
              try {
                const st = fs.statSync(logPath);
                if (st.mtimeMs > 0) dialogIdleMinutes = Math.max(0, (Date.now() - st.mtimeMs) / 60_000);
              } catch {
                // ignore stat failure
              }
              const cooldownMs = getContextCacheCooldownMs(aiTool || dlg.aiTool);
              dialogCacheCold = dialogIdleMinutes === undefined || dialogIdleMinutes * 60_000 >= cooldownMs;
              for (const t of (parsedLog.turns || []).slice(-4)) {
                const txt = String(t.text || '').replace(/\s+/g, ' ').trim();
                if (!txt) continue;
                recentLogTurns.push({
                  role: t.role === 'user' ? 'user' : 'assistant',
                  text: txt.slice(0, 260)
                });
              }
            } catch {
              // ignore log read failure gracefully
            }
          }
        }

        const includeDialogContext = msg.includeDialogContext !== false;
        const attachmentNames = (targetNode.attachments || [])
          .filter((a) => a && (a.scope || 'prompt') === 'prompt')
          .map((a) => String(a.name || a.path || '附件').trim())
          .filter(Boolean);
        const adviseInput = {
          task: target,
          ...(parentTask ? { parentTask } : {}),
          dialog: dlg,
          node: targetNode,
          promptDraft: typeof msg.promptDraft === 'string' ? msg.promptDraft : targetNode.promptText,
          targetAiToolOverride: msg.targetAiTool,
          includeDialogContext,
          attachmentNames,
          recentDialogSteps,
          recentLogTurns,
          ...(dialogContextTokens ? { dialogContextTokens } : {}),
          ...(dialogBackendStepCount ? { dialogBackendStepCount } : {}),
          ...(dialogIdleMinutes !== undefined ? { dialogIdleMinutes } : {}),
          ...(dialogCacheHitRatio !== undefined ? { dialogCacheHitRatio } : {}),
          ...(dialogCacheCold !== undefined ? { dialogCacheCold } : {}),
          ...(classifyContextLoadLevel(dialogContextTokens)
            ? { dialogContextLoadLevel: classifyContextLoadLevel(dialogContextTokens) }
            : {}),
          globalSkillUsageNotes: current.globalSkillUsageNotes,
          aiScanAutoRan
        };

        const localAdvice = buildLocalInstructionAdvice(adviseInput);
        const basePrompt = buildInstructionAdviceCliPrompt(adviseInput, localAdvice);

        if (msg.previewPromptOnly) {
          void webview.postMessage({
            type: 'nodePromptAdvicePromptPreview',
            nodeId: targetNode.id,
            promptUsed: basePrompt
          });
          return;
        }

        if (typeof msg.externalRawOutput === 'string' && msg.externalRawOutput.trim()) {
          const extRaw = msg.externalRawOutput.trim();
          const promptUsed =
            typeof msg.customPrompt === 'string' && msg.customPrompt.trim()
              ? msg.customPrompt.trim()
              : basePrompt;
          const extAdvice = parseCliInstructionAdviceOutput(
            extRaw,
            '外部 AI 回填',
            localAdvice,
            target.aiConfig?.snapshot?.skills || [],
            adviseInput.promptDraft || '',
            (target.activeModules || []).filter((m) => m && m.status !== 'archived')
          );
          void webview.postMessage({
            type: 'nodePromptAdviceResult',
            nodeId: targetNode.id,
            ok: true,
            cliPending: false,
            promptUsed,
            cliRawOutput: extRaw,
            advice: extAdvice
          });
          void webview.postMessage({
            type: 'toastMessage',
            text: '✓ 已按外部 AI 回复更新写作建议'
          });
          return;
        }

        const wantCliReview = msg.adviseMode === 'cli' || msg.adviseMode === 'auto';

        if (!wantCliReview) {
          void webview.postMessage({
            type: 'nodePromptAdviceResult',
            nodeId: targetNode.id,
            ok: true,
            cliPending: false,
            advice: localAdvice
          });
          return;
        }

        const skipCliInTest = process.env.ACP_SKIP_CLI_IN_TEST === '1';
        const preferredEngine: AnalysisEngineId = 'claude';
        const cli = skipCliInTest
          ? undefined
          : resolveAvailableAnalysisCli(preferredEngine, os.homedir(), process.env.PATH || '');

        if (!cli) {
          void webview.postMessage({
            type: 'nodePromptAdviceResult',
            nodeId: targetNode.id,
            ok: true,
            cliPending: false,
            promptUsed: basePrompt,
            advice: localAdvice,
            ...(msg.forceCli ? { fallbackNotice: '未在本机检测到可用的 Claude Code CLI，已展示本地规则即时分析结果（可展开查看指令复制给外部 AI）' } : {})
          });
          if (msg.forceCli) {
            void webview.postMessage({
              type: 'toastMessage',
              text: '未检测到本机可用的 Claude Code CLI，可复制指令发给外部 AI'
            });
          }
          return;
        }

        const followUpNote = typeof msg.followUpNote === 'string' ? msg.followUpNote.trim() : '';
        const resumeSid = cli.engine === 'claude' && typeof msg.resumeSessionId === 'string' ? msg.resumeSessionId.trim() : '';
        const explicitCustomPrompt = typeof msg.customPrompt === 'string' ? msg.customPrompt.trim() : '';
        let promptToRun = explicitCustomPrompt || basePrompt;
        if (followUpNote) {
          promptToRun = resumeSid
            ? [
                `我补充纠正刚才的分析要求：${followUpNote}`,
                '请基于我们刚才这轮对话上下文重新调整结论，仍然严格只输出同一份 JSON（含 summary / executionTip / clarityTips / recommendedSkills / warnings / recommendedModuleId / recommendedModuleReason）。'
              ].join('\n\n')
            : [
                explicitCustomPrompt || basePrompt,
                '',
                `【用户本轮补充纠正/追问】\n${followUpNote}\n请务必严格结合以上纠正重新输出完整 JSON。`
              ].join('\n');
        }
        const runKey = (msg.runId || `advice:${targetNode.id}`).trim();
        const adviceJobKey = this.getAiJobKey('writing_advice', target.id, targetNode.id);
        const nodeLabel = getNodeDisplayTitle(targetNode);
        this.aiJobs.set(adviceJobKey, {
          jobKey: adviceJobKey,
          kind: 'writing_advice',
          taskId: target.id,
          dialogId: targetNode.dialogId || undefined,
          nodeId: targetNode.id,
          title: nodeLabel,
          kindLabel: this.getAiKindLabel('writing_advice'),
          status: 'running',
          engineLabel: cli.label,
          targetAiTool: adviseInput.targetAiToolOverride || adviseInput.dialog?.aiTool || undefined,
          startedAt: Date.now(),
          runId: runKey,
          promptPreview: explicitCustomPrompt || basePrompt
        });
        this.broadcastAiJobs();

        // 先毫秒级推送本地初筛并标记 cliPending=true，随后后台流式用 CLI 复核刷新
        void webview.postMessage({
          type: 'nodePromptAdviceResult',
          nodeId: targetNode.id,
          ok: true,
          cliPending: true,
          runId: runKey,
          promptUsed: explicitCustomPrompt || basePrompt,
          advice: localAdvice
        });

        // 在临时目录执行，避免 Claude Code 隐式读取仓库 CLAUDE.md/git 状态并输出底层源码黑话
        const cwd = os.tmpdir();
        let lastStreamAt = 0;
        try {
          const runResult = await runInteractiveCliAnalysisPrompt(cli, promptToRun, {
            cwd,
            runId: runKey,
            ...(resumeSid ? { resumeSessionId: resumeSid } : {}),
            onProgress: (partial) => {
              const nowTs = Date.now();
              if (nowTs - lastStreamAt < 120) return;
              lastStreamAt = nowTs;
              void webview.postMessage({
                type: 'nodePromptAdviceStream',
                nodeId: targetNode.id,
                runId: runKey,
                partialText: partial
              });
            }
          });

          const generated = runResult.text.trim();
          const cliAdvice = parseCliInstructionAdviceOutput(
            generated,
            cli.label,
            localAdvice,
            target.aiConfig?.snapshot?.skills || [],
            adviseInput.promptDraft || '',
            (target.activeModules || []).filter((m) => m && m.status !== 'archived')
          );
          const prevAdv = this.aiJobs.get(adviceJobKey);
          const readyAdvRec: AiActivityJobRecord = {
            jobKey: adviceJobKey,
            kind: 'writing_advice',
            taskId: target.id,
            dialogId: targetNode.dialogId || undefined,
            nodeId: targetNode.id,
            title: nodeLabel,
            kindLabel: this.getAiKindLabel('writing_advice'),
            status: 'ready',
            engineLabel: cli.label,
            targetAiTool: adviseInput.targetAiToolOverride || adviseInput.dialog?.aiTool || undefined,
            startedAt: prevAdv?.startedAt || Date.now(),
            finishedAt: Date.now(),
            promptPreview: explicitCustomPrompt || basePrompt,
            adviceResult: cliAdvice
          };
          this.aiJobs.set(adviceJobKey, readyAdvRec);
          this.persistAiJobs();
          this.broadcastAiJobs();
          if (this.selectedNodeId !== targetNode.id) {
            this.host.notifyAiJobDone?.(this.toAiJobSummary(readyAdvRec));
          }

          void webview.postMessage({
            type: 'nodePromptAdviceResult',
            nodeId: targetNode.id,
            ok: true,
            cliPending: false,
            runId: runKey,
            promptUsed: explicitCustomPrompt || basePrompt,
            cliRawOutput: generated,
            ...(runResult.sessionId ? { cliSessionId: runResult.sessionId } : {}),
            advice: cliAdvice
          });
          if (msg.forceCli) {
            void webview.postMessage({
              type: 'toastMessage',
              text: followUpNote
                ? `🧭 已按你的追问刷新 ${cli.label} 分析结论`
                : `🧭 已完成 ${cli.label} 语义复核`
            });
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          const isAborted = errMsg === 'USER_ABORTED';
          if (isAborted) {
            this.aiJobs.delete(adviceJobKey);
            this.persistAiJobs();
            this.broadcastAiJobs();
          } else {
            const prevAdv = this.aiJobs.get(adviceJobKey);
            const errAdvRec: AiActivityJobRecord = {
              jobKey: adviceJobKey,
              kind: 'writing_advice',
              taskId: target.id,
              dialogId: targetNode.dialogId || undefined,
              nodeId: targetNode.id,
              title: nodeLabel,
              kindLabel: this.getAiKindLabel('writing_advice'),
              status: 'error',
              engineLabel: cli.label,
              targetAiTool: adviseInput.targetAiToolOverride || adviseInput.dialog?.aiTool || undefined,
              startedAt: prevAdv?.startedAt || Date.now(),
              finishedAt: Date.now(),
              errorMessage: errMsg,
              promptPreview: explicitCustomPrompt || basePrompt
            };
            this.aiJobs.set(adviceJobKey, errAdvRec);
            this.persistAiJobs();
            this.broadcastAiJobs();
          }
          void webview.postMessage({
            type: 'nodePromptAdviceResult',
            nodeId: targetNode.id,
            ok: true,
            cliPending: false,
            runId: runKey,
            promptUsed: explicitCustomPrompt || basePrompt,
            advice: localAdvice,
            ...(isAborted
              ? { cancelled: true }
              : (msg.forceCli ? { fallbackNotice: `CLI 复核失败（${errMsg}），已保留本地即时结果（可展开查看指令复制给外部 AI）` } : {}))
          });
          if (isAborted) {
            void webview.postMessage({
              type: 'toastMessage',
              text: '⏹ 已停止本次 AI 分析'
            });
          } else if (msg.forceCli) {
            void webview.postMessage({
              type: 'toastMessage',
              text: `AI 复核失败：${errMsg}`
            });
          }
        }
        break;
      }
      case 'cancelPromptAdviceCli': {
        const key = (msg.runId || (msg.nodeId ? `advice:${msg.nodeId}` : '')).trim();
        if (key) {
          abortActiveCliRun(key);
        }
        break;
      }
      case 'studySkillUsageRule': {
        const current = this.store.getState();
        const target =
          (msg.taskId ? current.tasks.find((t) => t.id === msg.taskId) : undefined) ||
          current.tasks.find((t) => t.id === current.activeTaskId) ||
          current.tasks[0];
        const itemKey = String(msg.itemKey || '').trim();
        if (!target || !itemKey) return;
        const parentTask = getInheritedParentTask(target, current.tasks);
        const snap = target.aiConfig?.snapshot || parentTask?.aiConfig?.snapshot;
        const matchedSkill = (snap?.skills || []).find((s) => s.key === itemKey);
        const matchedArtifact = (snap?.artifacts || []).find((a) => a.key === itemKey);
        const builtinSrc = itemKey.startsWith('builtin:') ? getBuiltinCommandStudySource(itemKey) : undefined;

        const rawFilePath = String(msg.filePath || matchedSkill?.filePath || matchedArtifact?.filePath || '').trim();
        let rawContent = '';
        if (rawFilePath) {
          const resolvedPath = resolveUserFilePath(rawFilePath);
          if (resolvedPath && fs.existsSync(resolvedPath)) {
            try {
              rawContent = fs.readFileSync(resolvedPath, 'utf-8').slice(0, 16000);
            } catch {
              rawContent = '';
            }
          }
        }
        if (!rawContent) {
          rawContent = builtinSrc?.body || matchedSkill?.description || matchedArtifact?.summary || '';
        }

        const itemName = String(
          msg.itemName || builtinSrc?.name || matchedSkill?.name || matchedArtifact?.name || itemKey
        ).trim();
        const trigger = String(
          msg.triggerText || builtinSrc?.trigger || matchedSkill?.slashCommand || ''
        ).trim();
        const toolLabel = String(
          msg.toolLabel || matchedSkill?.toolLabel || matchedArtifact?.toolLabel || ''
        ).trim();
        const existingNote = String(
          target.aiConfig?.skillUsageNotes?.[itemKey] || current.globalSkillUsageNotes?.[itemKey] || ''
        ).trim();

        const studyPrompt = buildSkillDeepStudyPrompt({
          itemKey,
          itemName,
          trigger,
          toolLabel,
          rawContent,
          taskTitle: target.title,
          existingNote
        });

        const skipCliInTest = process.env.ACP_SKIP_CLI_IN_TEST === '1';
        const cli = skipCliInTest
          ? undefined
          : resolveAvailableAnalysisCli('claude', os.homedir(), process.env.PATH || '');

        if (!cli) {
          void webview.postMessage({
            type: 'studySkillUsageRuleResult',
            taskId: target.id,
            itemKey,
            ok: false,
            noCli: true,
            promptPreview: studyPrompt
          });
          void webview.postMessage({
            type: 'toastMessage',
            text: '未检测到本机可用的 Claude Code CLI，可直接点「改适用场景」手写一条场景说明'
          });
          return;
        }

        const runKey = `study:${itemKey}`;
        void webview.postMessage({
          type: 'studySkillUsageRuleStatus',
          taskId: target.id,
          itemKey,
          studying: true,
          engineLabel: cli.label
        });

        try {
          const runResult = await runInteractiveCliAnalysisPrompt(cli, studyPrompt, {
            cwd: os.tmpdir(),
            runId: runKey
          });
          const parsed = parseSkillDeepStudyOutput(runResult.text);
          if (!parsed.usageNote) {
            throw new Error('AI 未返回有效适用规定');
          }

          const latest = this.store.getState();
          const latestTask = latest.tasks.find((t) => t.id === target.id);
          if (latestTask) {
            if (!latestTask.aiConfig) latestTask.aiConfig = {};
            latestTask.aiConfig.skillUsageNotes = {
              ...(latestTask.aiConfig.skillUsageNotes || {}),
              [itemKey]: parsed.usageNote
            };
            latestTask.updatedAt = Date.now();
          }
          const isGlobalScope =
            itemKey.startsWith('builtin:') ||
            matchedSkill?.scope === 'global' ||
            matchedArtifact?.scope === 'global' ||
            msg.saveGlobally === true;
          if (isGlobalScope) {
            latest.globalSkillUsageNotes = {
              ...(latest.globalSkillUsageNotes || {}),
              [itemKey]: parsed.usageNote
            };
          }
          this.lastSourceId = undefined;
          await this.store.setState(latest);

          void webview.postMessage({
            type: 'studySkillUsageRuleResult',
            taskId: target.id,
            itemKey,
            ok: true,
            usageNote: parsed.usageNote,
            savedGlobally: isGlobalScope
          });
          void webview.postMessage({
            type: 'toastMessage',
            text: `✓ 已由 ${cli.label} 研读原文并写入「${itemName}」适用规定`
          });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          void webview.postMessage({
            type: 'studySkillUsageRuleResult',
            taskId: target.id,
            itemKey,
            ok: false,
            error: errMsg
          });
          void webview.postMessage({
            type: 'toastMessage',
            text: `AI 研读原文失败：${errMsg}`
          });
        }
        break;
      }
    }
  }
}
