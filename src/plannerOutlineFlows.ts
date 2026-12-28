// 从 plannerCore.ts 拆出：后台 AI 任务队列、Session 整理、批量补录与批量归档
import * as crypto from 'crypto';
import {
  execFile
} from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  AiActivityJobKind,
  AiActivityJobRecord,
  AiActivityJobSummary,
  AnalysisEngineId,
  ApplySessionOutlineResult,
  BatchSyncDialogItem,
  BatchSyncPromptsModalResult,
  buildClientJumpPlan,
  buildSessionOutlineCliPrompt,
  computeRelayPromptFingerprint,
  DEFAULT_CLI_ANALYSIS_TIMEOUT_MS,
  detectDialogOrderMismatch,
  enrichOutlineNodesWithLogContext,
  ExtractedUserPromptCandidate,
  extractSyncableUserPromptsFromLog,
  findUnmatchedLocalSentNodes,
  looksLikeExternalAiReply,
  parseDialogLogFile,
  parseDialogLogFileCached,
  ParsedInlineAttachment,
  parseSessionOutlineAiOutput,
  resolveAvailableAnalysisCli,
  resolveTerminalCwdFromProjectPath,
  runCliAnalysisPrompt,
  SessionOutlineJobRecord,
  SessionOutlineJobSummary,
  SessionOutlineNodeInput,
  SessionOutlinePlan
} from './dialogLogReader';
import {
  getDialogNodesInSidebarOrder
} from './aiCommandAdvisor';
import {
  PlanAttachment,
  PlanDialog,
  PlannerState,
  PlannerStore,
  PlannerStoreLike,
  PlannerTask,
  PlanNode,
  createNode,
  findNodeById,
  getDialogDisplayLabel,
  getEffectiveTaskProjectLinks,
  getInheritedParentTask,
  getNodeDisplayTitle,
  isAntigravityToolName,
  pickPreferredDefaultNodeId,
  resolveGroupKind,
  uid
} from './store';
import {
  buildAiJobKey,
  collectPersistableAiJobs,
  getAiKindLabel as getAiKindLabelPure,
  getOutlineCompatibleSummaries as buildOutlineCompatibleSummaries,
  getSortedAiJobSummaries,
  toAiJobSummary as buildAiJobSummary
} from './plannerAiJobs';
import {
  findLocalDialogLogFile
} from './plannerSyncHelpers';
import {
  AI_ACTIVITY_JOBS_STATE_KEY,
  OUTLINE_JOBS_STATE_KEY,
  PlannerHost,
  WebviewLike,
  WebviewMessage,
  getOrganizableDialogNodes,
  isUnorganizedSessionDialog,
  wasSessionPreviouslyOrganized
} from './plannerTypes';
import {
  MIME_TO_EXT,
  getAttachmentDir,
  isImagePath,
  resolveUserFilePath
} from './plannerAttachments';


/**
 * 从 PlannerMessenger 拆出的「后台 AI 任务 / Session 整理 / 批量补录 / 批量归档」流水线。
 * 这些方法只依赖下面声明的少量成员，由 PlannerMessenger 继承并提供真实实现。
 */
export abstract class PlannerOutlineFlowsBase {
  protected abstract readonly store: PlannerStore | PlannerStoreLike;
  protected abstract readonly host: PlannerHost;
  protected abstract readonly targets: Map<string, WebviewLike>;
  protected abstract lastSourceId: string | undefined;
  protected abstract selectedNodeId: string | null;
  protected readonly aiJobs = new Map<string, AiActivityJobRecord>();
  protected readonly clipboardReadyJobKeys = new Set<string>();
  protected readonly batchSyncInFlightKeys = new Set<string>();
  protected readonly resolvedLogPathCache = new Map<string, { filePath: string; matchedTool: string; checkedAt: number }>();
  protected readonly outlineBatchStats = new Map<
    string,
    { total: number; readyCount: number; errorCount: number; archivedCount?: number; autoArchiveMode?: boolean }
  >();
  protected aiJobsLoaded = false;
  protected readonly outlineBatchConcurrency = 2;

  protected abstract broadcastSelection(explicitTaskId?: string | null): void;
  protected abstract getPreferredAnalysisEngine(): AnalysisEngineId;
  protected abstract refreshDetailResourceRoots(extraPaths: string[]): void;
  abstract openDetailPanel(nodeId?: string | null, preserveFocus?: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string }): void;
  abstract handleMessage(webview: WebviewLike, msg: WebviewMessage): Promise<void>;

  protected getAiJobKey(kind: AiActivityJobKind, taskId: string, targetId: string, extra?: string): string {
    return buildAiJobKey(kind, taskId, targetId, extra);
  }

  protected getAiKindLabel(kind: AiActivityJobKind): string {
    return getAiKindLabelPure(kind);
  }

  protected ensureAiJobsLoaded(): void {
    if (this.aiJobsLoaded) return;
    this.aiJobsLoaded = true;
    const state = this.store.getState();

    const savedUnified = this.host.getGlobalPref<AiActivityJobRecord[]>(AI_ACTIVITY_JOBS_STATE_KEY);
    if (Array.isArray(savedUnified)) {
      for (const raw of savedUnified) {
        if (!raw || !raw.jobKey || !raw.kind || !raw.taskId) continue;
        if (raw.status !== 'ready' && raw.status !== 'awaiting_paste' && raw.status !== 'error') continue;
        const task = state.tasks.find((t) => t.id === raw.taskId);
        if (!task) continue;
        if (raw.dialogId && !task.dialogs?.some((d) => d.id === raw.dialogId)) continue;
        if (raw.nodeId && !findNodeById(task.nodes, raw.nodeId)) continue;
        this.aiJobs.set(raw.jobKey, { ...raw });
      }
    }

    // One-time seamless migration from IT-070 outline-only storage
    const savedLegacy = this.host.getGlobalPref<SessionOutlineJobRecord[]>(OUTLINE_JOBS_STATE_KEY);
    if (Array.isArray(savedLegacy) && savedLegacy.length > 0) {
      for (const raw of savedLegacy) {
        if (!raw || !raw.taskId || !raw.dialogId) continue;
        if (raw.status !== 'ready' && raw.status !== 'error') continue;
        if (raw.status === 'ready' && (!raw.plan || !Array.isArray(raw.plan.nodes))) continue;
        const task = state.tasks.find((t) => t.id === raw.taskId);
        const dlg = task?.dialogs?.find((d) => d.id === raw.dialogId);
        if (!task || !dlg) continue;
        const key = this.getAiJobKey('outline', raw.taskId, raw.dialogId);
        if (this.aiJobs.has(key)) continue;
        this.aiJobs.set(key, {
          jobKey: key,
          kind: 'outline',
          taskId: raw.taskId,
          dialogId: raw.dialogId,
          title: getDialogDisplayLabel(dlg),
          kindLabel: this.getAiKindLabel('outline'),
          status: raw.status,
          engineLabel: raw.engineLabel,
          usedLogContext: raw.usedLogContext,
          startedAt: raw.startedAt,
          ...(raw.finishedAt ? { finishedAt: raw.finishedAt } : {}),
          ...(raw.errorMessage ? { errorMessage: raw.errorMessage } : {}),
          ...(raw.promptPreview ? { promptPreview: raw.promptPreview } : {}),
          ...(raw.plan ? { outlinePlan: raw.plan } : {})
        });
      }
    }
  }

  protected persistAiJobs(): void {
    const persistable = collectPersistableAiJobs(this.aiJobs.values());
    void this.host.setGlobalPref(AI_ACTIVITY_JOBS_STATE_KEY, persistable);
  }

  protected toAiJobSummary(rec: AiActivityJobRecord): AiActivityJobSummary {
    return buildAiJobSummary(rec, this.clipboardReadyJobKeys);
  }

  protected getAiJobSummaries(): AiActivityJobSummary[] {
    return getSortedAiJobSummaries(this.aiJobs.values(), this.clipboardReadyJobKeys);
  }

  protected getOutlineCompatibleSummaries(): SessionOutlineJobSummary[] {
    return buildOutlineCompatibleSummaries(this.aiJobs.values(), this.clipboardReadyJobKeys);
  }

  protected broadcastAiJobs(): void {
    const summaries = this.getAiJobSummaries();
    const outlineSummaries = this.getOutlineCompatibleSummaries();
    this.host.updateAiJobs?.(summaries);
    this.host.updateOutlineJobs?.(outlineSummaries);
    for (const wv of this.targets.values()) {
      void wv.postMessage({ type: 'aiJobsUpdate', jobs: summaries });
      void wv.postMessage({ type: 'outlineJobsUpdate', jobs: outlineSummaries });
    }
  }

  async checkClipboardForAwaitingAiJobs(): Promise<boolean> {
    this.ensureAiJobsLoaded();
    const awaiting = Array.from(this.aiJobs.values()).filter((j) => j.status === 'awaiting_paste');
    if (awaiting.length === 0) {
      if (this.clipboardReadyJobKeys.size > 0) {
        this.clipboardReadyJobKeys.clear();
        this.broadcastAiJobs();
      }
      return false;
    }
    let clipText = '';
    try {
      clipText = await this.host.clipboardReadText();
    } catch {
      return false;
    }
    const nextReady = new Set<string>();
    for (const job of awaiting) {
      if (looksLikeExternalAiReply(job.kind, clipText, job.promptHash)) {
        nextReady.add(job.jobKey);
      }
    }
    const changed =
      nextReady.size !== this.clipboardReadyJobKeys.size ||
      Array.from(nextReady).some((k) => !this.clipboardReadyJobKeys.has(k));
    if (changed) {
      this.clipboardReadyJobKeys.clear();
      for (const k of nextReady) this.clipboardReadyJobKeys.add(k);
      this.broadcastAiJobs();
    }
    return nextReady.size > 0;
  }

  protected findOutlineJob(taskId?: string, dialogId?: string): AiActivityJobRecord | undefined {
    this.ensureAiJobsLoaded();
    const cleanDlg = (dialogId || '').trim();
    if (!cleanDlg) return undefined;
    const cleanTask = (taskId || '').trim();
    if (cleanTask) {
      const exact = this.aiJobs.get(this.getAiJobKey('outline', cleanTask, cleanDlg));
      if (exact) return exact;
    }
    for (const rec of this.aiJobs.values()) {
      if (rec.kind === 'outline' && rec.dialogId === cleanDlg) return rec;
    }
    return undefined;
  }

  protected async launchTargetAiClientForRelay(
    aiToolRaw?: string,
    sessionIdRaw?: string,
    projectPath?: string
  ): Promise<string> {
    const aiTool = (aiToolRaw || '').trim();
    const sid = (sessionIdRaw || '').trim();
    const lower = aiTool.toLowerCase();
    let appName = '';
    let clientLabel = aiTool || '外部 AI';
    if (lower.includes('antigravity') || lower.includes('agy')) {
      appName = 'Antigravity';
      clientLabel = 'Antigravity';
    } else if (lower.includes('codex')) {
      appName = 'Codex';
      clientLabel = 'Codex';
    } else if (lower.includes('cursor')) {
      appName = 'Cursor';
      clientLabel = 'Cursor';
    } else if (lower.includes('claude')) {
      appName = 'Claude';
      clientLabel = 'Claude';
    } else if (lower.includes('code')) {
      appName = 'Visual Studio Code';
      clientLabel = 'VS Code';
    }

    if (process.env.ACP_HEADLESS_TEST === '1' || process.env.ACP_SKIP_CLI_IN_TEST === '1') {
      return clientLabel;
    }

    if (sid) {
      const fallbackWorkspace = this.host.getWorkspaceRoots()[0];
      const plan = buildClientJumpPlan(
        aiTool,
        sid,
        projectPath,
        'gui',
        resolveTerminalCwdFromProjectPath(projectPath) ?? fallbackWorkspace
      );
      if (plan.strategy === 'deeplink' && plan.deepLinkUrl) {
        const opened = await this.host.openExternalUrl(plan.deepLinkUrl);
        if (opened) return plan.clientLabel;
      }
      if (plan.appName && process.platform === 'darwin') {
        await new Promise<void>((resolve) => {
          execFile('open', ['-a', plan.appName!], () => resolve());
        });
        return plan.clientLabel;
      }
    }

    if (appName && process.platform === 'darwin') {
      await new Promise<void>((resolve) => {
        execFile('open', ['-a', appName], () => resolve());
      });
    }
    return clientLabel;
  }

  protected async resolveAndBindDialogLogPath(
    current: PlannerState,
    targetTask: PlannerTask,
    dlg: PlanDialog,
    opts?: { filePath?: string; sessionId?: string; aiTool?: string }
  ): Promise<string> {
    const sid = (opts?.sessionId ?? dlg.sessionId ?? '').trim();
    const aiTool = (opts?.aiTool ?? dlg.aiTool ?? '').trim();
    let resolvedPath = resolveUserFilePath(opts?.filePath || dlg.logFilePath || '');

    if ((!resolvedPath || !fs.existsSync(resolvedPath)) && sid) {
      const hit = findLocalDialogLogFile(sid, aiTool, os.homedir(), true);
      if (hit) {
        resolvedPath = hit.filePath;
        dlg.logFilePath = hit.filePath;
        if (!aiTool && !(dlg.aiTool || '').trim()) {
          dlg.aiTool = hit.matchedTool;
          if (isAntigravityToolName(dlg.aiTool) && !Array.isArray(dlg.workspacePaths)) {
            const parentTask = getInheritedParentTask(targetTask, current.tasks);
            const inherited = getEffectiveTaskProjectLinks(targetTask, parentTask)
              .map((l) => l.path)
              .filter(Boolean);
            if (inherited.length > 0) dlg.workspacePaths = inherited;
          }
        }
        targetTask.updatedAt = Date.now();
        this.lastSourceId = undefined;
        await this.store.setState(current);
      }
    }

    return resolvedPath && fs.existsSync(resolvedPath) ? resolvedPath : '';
  }

  protected applyDialogPromptSyncMutations(
    freshTask: PlannerTask,
    freshDlg: PlanDialog,
    candidates: ExtractedUserPromptCandidate[],
    opts: {
      addTurnIndices: number[];
      overwriteTurnIndices?: number[];
      syncAttachmentTurnIndices?: number[];
      deleteNodeIds?: string[];
      reorderExisting: boolean;
    }
  ): {
    addedCount: number;
    overwrittenCount: number;
    syncedAttachmentNodesCount: number;
    syncedAttachmentCount: number;
    deletedCount: number;
    deletedNodeIds: string[];
    reordered: boolean;
    lastAddedId: string;
    touchedDirs: string[];
  } {
    const addSet = new Set(Array.isArray(opts.addTurnIndices) ? opts.addTurnIndices : []);
    const overwriteSet = new Set(Array.isArray(opts.overwriteTurnIndices) ? opts.overwriteTurnIndices : []);
    const syncAttSet = new Set(Array.isArray(opts.syncAttachmentTurnIndices) ? opts.syncAttachmentTurnIndices : []);
    const requestedDeleteSet = new Set(
      (Array.isArray(opts.deleteNodeIds) ? opts.deleteNodeIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    );
    const shouldReorder = Boolean(opts.reorderExisting);
    const chosenAdds = candidates.filter((c) => !c.alreadyExists && addSet.has(c.turnIndex));
    const chosenOverwrites = candidates.filter((c) => overwriteSet.has(c.turnIndex) && c.matchedNodeId);
    const chosenSyncAtts = candidates.filter(
      (c) => c.alreadyExists && syncAttSet.has(c.turnIndex) && c.matchedNodeId && !overwriteSet.has(c.turnIndex)
    );
    const matchedNodeIdSet = new Set(
      candidates.map((c) => c.matchedNodeId).filter((id): id is string => Boolean(id))
    );
    const validDeleteIdSet = new Set<string>();
    if (requestedDeleteSet.size > 0) {
      for (const n of freshTask.nodes || []) {
        if (!n || n.dialogId !== freshDlg.id) continue;
        if (!requestedDeleteSet.has(n.id)) continue;
        // 保护：绝不删除已匹配原对话的节点，也绝不删除未发草稿
        if (matchedNodeIdSet.has(n.id)) continue;
        if (!n.isSentLocked && n.status === 'draft') continue;
        validDeleteIdSet.add(n.id);
      }
    }
    if (
      chosenAdds.length === 0 &&
      chosenOverwrites.length === 0 &&
      chosenSyncAtts.length === 0 &&
      validDeleteIdSet.size === 0 &&
      !shouldReorder
    ) {
      return {
        addedCount: 0,
        overwrittenCount: 0,
        syncedAttachmentNodesCount: 0,
        syncedAttachmentCount: 0,
        deletedCount: 0,
        deletedNodeIds: [],
        reordered: false,
        lastAddedId: '',
        touchedDirs: []
      };
    }

    if (
      chosenAdds.length > 0 &&
      resolveGroupKind(freshDlg) !== 'topic' &&
      !freshDlg.outlineAppliedAt &&
      freshDlg.outlineNodeCount === undefined &&
      Array.isArray(freshDlg.sections) &&
      freshDlg.sections.length > 0
    ) {
      freshDlg.outlineNodeCount = (freshTask.nodes || []).filter((n) => n && n.dialogId === freshDlg.id).length;
    }

    const validSectionIds = new Set(
      Array.isArray(freshDlg.sections) ? freshDlg.sections.map((s) => s.id) : []
    );
    const fallbackLastSectionId =
      Array.isArray(freshDlg.sections) && freshDlg.sections.length > 0
        ? freshDlg.sections[freshDlg.sections.length - 1].id
        : undefined;
    const anchorNodeIdByTurn = new Map<number, string>();
    for (const c of candidates) {
      if (c.matchedNodeId) {
        anchorNodeIdByTurn.set(c.turnIndex, c.matchedNodeId);
      }
    }
    const maxTurnIndex = candidates.reduce((m, c) => Math.max(m, c.turnIndex), 0);
    const touchedDirSet = new Set<string>();

    const computeLocalFileSha1 = (absPath: string): string | null => {
      try {
        const st = fs.statSync(absPath);
        if (!st.isFile() || st.size <= 0 || st.size > 20 * 1024 * 1024) return null;
        return crypto.createHash('sha1').update(fs.readFileSync(absPath)).digest('hex').slice(0, 16);
      } catch {
        return null;
      }
    };

    const materializeInlineAttachment = (inl: ParsedInlineAttachment, tsBase: number): PlanAttachment | null => {
      if (!inl || !inl.dataBase64 || !inl.sha1) return null;
      const dir = getAttachmentDir();
      fs.mkdirSync(dir, { recursive: true });
      let ext = (inl.mimeType && MIME_TO_EXT[inl.mimeType.toLowerCase().trim()]) || '';
      if (!ext && inl.name) {
        const rawExt = path.extname(inl.name).toLowerCase();
        if (/^\.(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(rawExt)) ext = rawExt;
      }
      if (!ext) ext = inl.kind === 'image' ? '.png' : '.bin';
      const fileName = `sync-${inl.sha1}${ext}`;
      const fullPath = path.join(dir, fileName);
      if (!fs.existsSync(fullPath)) {
        const buf = Buffer.from(inl.dataBase64.replace(/\s+/g, ''), 'base64');
        if (buf.length === 0) return null;
        fs.writeFileSync(fullPath, buf);
      }
      touchedDirSet.add(dir);
      return {
        id: uid('att'),
        name: inl.name || fileName,
        path: fullPath,
        kind: inl.kind === 'image' ? 'image' : 'file',
        scope: 'prompt',
        createdAt: tsBase
      };
    };

    const buildAttachmentsForCandidate = (item: ExtractedUserPromptCandidate, tsBase: number): PlanAttachment[] => {
      const attachments: PlanAttachment[] = [];
      const seenResolved = new Set<string>();
      const seenSha1 = new Set<string>();
      for (const rawAttPath of item.attachmentPaths || []) {
        const absAtt = resolveUserFilePath(rawAttPath);
        if (!absAtt || !fs.existsSync(absAtt)) continue;
        try {
          if (!fs.statSync(absAtt).isFile()) continue;
        } catch {
          continue;
        }
        const resolved = path.resolve(absAtt);
        if (seenResolved.has(resolved)) continue;
        seenResolved.add(resolved);
        const sha = computeLocalFileSha1(resolved);
        if (sha) {
          if (seenSha1.has(sha)) continue;
          seenSha1.add(sha);
        }
        touchedDirSet.add(path.dirname(resolved));
        attachments.push({
          id: uid('att'),
          name: path.basename(absAtt),
          path: absAtt,
          kind: isImagePath(absAtt) ? 'image' : 'file',
          scope: 'prompt',
          createdAt: tsBase
        });
      }
      for (const inl of item.inlineAttachments || []) {
        if (inl.sha1 && seenSha1.has(inl.sha1)) continue;
        const saved = materializeInlineAttachment(inl, tsBase);
        if (!saved) continue;
        if (inl.sha1) seenSha1.add(inl.sha1);
        seenResolved.add(path.resolve(saved.path));
        attachments.push(saved);
      }
      return attachments;
    };

    const mergeAttachmentsOntoExistingNode = (
      existingNode: PlanNode,
      item: ExtractedUserPromptCandidate,
      tsBase: number
    ): number => {
      const incomingAtts = buildAttachmentsForCandidate(item, tsBase);
      if (incomingAtts.length === 0) return 0;

      const curAtts = Array.isArray(existingNode.attachments) ? existingNode.attachments : [];
      const existingResolved = new Set<string>();
      const existingSha1s = new Set<string>();
      let existingImagesCount = 0;

      for (const a of curAtts) {
        const resolved = a?.path ? path.resolve(resolveUserFilePath(a.path) || a.path) : '';
        if (resolved) existingResolved.add(resolved);
        const syncMatch = `${a?.path || ''} ${a?.name || ''}`.match(/sync-([0-9a-f]{16})\./i);
        if (syncMatch) existingSha1s.add(syncMatch[1].toLowerCase());
        const sha = resolved ? computeLocalFileSha1(resolved) : null;
        if (sha) existingSha1s.add(sha);
        if (a?.kind === 'image' || (resolved && isImagePath(resolved))) {
          existingImagesCount += 1;
        }
      }

      let matchedExistingImages = 0;
      const unmatchedImages: PlanAttachment[] = [];
      const unmatchedFiles: PlanAttachment[] = [];

      for (const att of incomingAtts) {
        const resolved = path.resolve(att.path);
        const sha = computeLocalFileSha1(resolved);
        const isMatched = existingResolved.has(resolved) || Boolean(sha && existingSha1s.has(sha));
        if (isMatched) {
          if (att.kind === 'image') matchedExistingImages += 1;
        } else if (att.kind === 'image') {
          unmatchedImages.push(att);
        } else {
          unmatchedFiles.push(att);
        }
      }

      const unmatchedExistingImages = Math.max(0, existingImagesCount - matchedExistingImages);
      const allowedImageAdditions =
        unmatchedExistingImages > 0
          ? unmatchedImages.slice(Math.max(0, unmatchedImages.length - Math.max(0, unmatchedImages.length - unmatchedExistingImages)))
          : unmatchedImages;
      const toAppend = [...unmatchedFiles, ...allowedImageAdditions];
      if (toAppend.length === 0) return 0;

      existingNode.attachments = [...curAtts, ...toAppend];
      return toAppend.length;
    };

    const now = Date.now();
    let overwrittenCount = 0;
    for (let i = 0; i < chosenOverwrites.length; i += 1) {
      const item = chosenOverwrites[i];
      const existingNode = freshTask.nodes.find((n) => n && n.id === item.matchedNodeId && n.dialogId === freshDlg.id);
      if (!existingNode) continue;
      existingNode.promptText = item.promptText;
      existingNode.isSentLocked = true;
      if (!existingNode.title || existingNode.title === '新需求指令') {
        existingNode.title = item.titlePreview;
      }
      mergeAttachmentsOntoExistingNode(existingNode, item, now + i);
      existingNode.updatedAt = now + i;
      overwrittenCount += 1;
    }

    let syncedAttachmentNodesCount = 0;
    let syncedAttachmentCount = 0;
    for (let i = 0; i < chosenSyncAtts.length; i += 1) {
      const item = chosenSyncAtts[i];
      const existingNode = freshTask.nodes.find((n) => n && n.id === item.matchedNodeId && n.dialogId === freshDlg.id);
      if (!existingNode) continue;
      const addedAtts = mergeAttachmentsOntoExistingNode(existingNode, item, now + i);
      if (addedAtts > 0) {
        existingNode.updatedAt = now + i;
        syncedAttachmentNodesCount += 1;
        syncedAttachmentCount += addedAtts;
      }
    }

    const findSubtreeEndIndex = (nodes: PlanNode[], anchorIdx: number): number => {
      const anchor = nodes[anchorIdx];
      if (!anchor) return anchorIdx;
      const descIds = new Set<string>([anchor.id]);
      let endIdx = anchorIdx;
      for (let i = anchorIdx + 1; i < nodes.length; i += 1) {
        const cur = nodes[i];
        if (cur && cur.dialogId === freshDlg.id && cur.parentId && descIds.has(cur.parentId)) {
          descIds.add(cur.id);
          endIdx = i;
        } else {
          break;
        }
      }
      return endIdx;
    };

    let lastAddedId = '';
    for (let idx = 0; idx < chosenAdds.length; idx += 1) {
      const item = chosenAdds[idx];
      const attachments = buildAttachmentsForCandidate(item, now + idx);

      // Determine true chronological insertion position via nearest preceding/following log anchor
      let insertIdx = -1;
      let resolvedSectionId: string | undefined;

      for (let t = item.turnIndex - 1; t >= 1; t -= 1) {
        const prevId = anchorNodeIdByTurn.get(t);
        if (!prevId) continue;
        const foundIdx = freshTask.nodes.findIndex((n) => n && n.id === prevId && n.dialogId === freshDlg.id);
        if (foundIdx !== -1) {
          const anchorNode = freshTask.nodes[foundIdx];
          if (anchorNode.sectionId && validSectionIds.has(anchorNode.sectionId)) {
            resolvedSectionId = anchorNode.sectionId;
          }
          insertIdx = findSubtreeEndIndex(freshTask.nodes, foundIdx) + 1;
          break;
        }
      }

      if (insertIdx === -1) {
        for (let t = item.turnIndex + 1; t <= maxTurnIndex; t += 1) {
          const nextId = anchorNodeIdByTurn.get(t);
          if (!nextId) continue;
          const foundIdx = freshTask.nodes.findIndex((n) => n && n.id === nextId && n.dialogId === freshDlg.id);
          if (foundIdx !== -1) {
            const anchorNode = freshTask.nodes[foundIdx];
            if (anchorNode.sectionId && validSectionIds.has(anchorNode.sectionId)) {
              resolvedSectionId = anchorNode.sectionId;
            }
            insertIdx = foundIdx;
            break;
          }
        }
      }

      if (insertIdx === -1) {
        const firstUnsentDraftIdx = freshTask.nodes.findIndex(
          (n) => n && n.dialogId === freshDlg.id && !n.isSentLocked && n.status === 'draft'
        );
        if (firstUnsentDraftIdx !== -1) {
          const draftNode = freshTask.nodes[firstUnsentDraftIdx];
          if (draftNode.sectionId && validSectionIds.has(draftNode.sectionId)) {
            resolvedSectionId = draftNode.sectionId;
          }
          insertIdx = firstUnsentDraftIdx;
        } else {
          let lastDlgIdx = -1;
          for (let i = freshTask.nodes.length - 1; i >= 0; i -= 1) {
            if (freshTask.nodes[i]?.dialogId === freshDlg.id) {
              lastDlgIdx = i;
              break;
            }
          }
          insertIdx = lastDlgIdx !== -1 ? lastDlgIdx + 1 : freshTask.nodes.length;
          resolvedSectionId = fallbackLastSectionId;
        }
      }

      const newNode = createNode({
        title: item.titlePreview,
        promptText: item.promptText,
        isSentLocked: true,
        sentCardCollapsed: false,
        status: item.isAwaitingReply ? 'waiting' : 'done',
        dialogId: freshDlg.id,
        ...(resolvedSectionId ? { sectionId: resolvedSectionId } : {}),
        dialogMode: 'inherit',
        sessionId: freshDlg.sessionId || '',
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(item.isAwaitingReply ? { waitingStartedAt: now } : {}),
        updatedAt: now + idx
      });
      freshTask.nodes.splice(insertIdx, 0, newNode);
      anchorNodeIdByTurn.set(item.turnIndex, newNode.id);
      lastAddedId = newNode.id;
    }

    const deletedNodeIds: string[] = [];
    if (validDeleteIdSet.size > 0) {
      const safeDeleteIds = new Set<string>();
      const activeAnchors = new Set(anchorNodeIdByTurn.values());
      for (const id of validDeleteIdSet) {
        if (!activeAnchors.has(id)) safeDeleteIds.add(id);
      }
      if (safeDeleteIds.size > 0) {
        freshTask.nodes = freshTask.nodes.filter((n) => {
          if (n && n.dialogId === freshDlg.id && safeDeleteIds.has(n.id)) {
            deletedNodeIds.push(n.id);
            return false;
          }
          return true;
        });
        if (deletedNodeIds.length > 0) {
          const removedSet = new Set(deletedNodeIds);
          for (const rem of freshTask.nodes) {
            if (rem && rem.parentId && removedSet.has(rem.parentId)) {
              rem.parentId = '';
            }
          }
        }
      }
    }

    if (shouldReorder) {
      const turnByNodeId = new Map<string, number>();
      for (const [turnIdx, nodeId] of anchorNodeIdByTurn.entries()) {
        if (!turnByNodeId.has(nodeId)) turnByNodeId.set(nodeId, turnIdx);
      }

      const dlgIndices: number[] = [];
      const dlgNodes: PlanNode[] = [];
      for (let i = 0; i < freshTask.nodes.length; i += 1) {
        if (freshTask.nodes[i]?.dialogId === freshDlg.id) {
          dlgIndices.push(i);
          dlgNodes.push(freshTask.nodes[i]);
        }
      }
      const inDlgIds = new Set(dlgNodes.map((n) => n.id));
      const childrenByParent = new Map<string, PlanNode[]>();
      const roots: PlanNode[] = [];
      for (const n of dlgNodes) {
        if (n.parentId && inDlgIds.has(n.parentId) && n.parentId !== n.id) {
          const list = childrenByParent.get(n.parentId) || [];
          list.push(n);
          childrenByParent.set(n.parentId, list);
        } else {
          roots.push(n);
        }
      }
      const flattenSubtree = (root: PlanNode): PlanNode[] => {
        const out: PlanNode[] = [root];
        const visit = (pid: string) => {
          for (const child of childrenByParent.get(pid) || []) {
            out.push(child);
            visit(child.id);
          }
        };
        visit(root.id);
        return out;
      };

      const matchedBlocks: Array<{ turn: number; origIdx: number; nodes: PlanNode[] }> = [];
      const otherSentBlocks: Array<{ origIdx: number; nodes: PlanNode[] }> = [];
      const unsentDraftBlocks: Array<{ origIdx: number; nodes: PlanNode[] }> = [];

      roots.forEach((r, origIdx) => {
        const sub = flattenSubtree(r);
        const matchedTurns = sub
          .map((x) => turnByNodeId.get(x.id))
          .filter((t): t is number => typeof t === 'number');
        if (matchedTurns.length > 0) {
          matchedBlocks.push({ turn: Math.min(...matchedTurns), origIdx, nodes: sub });
        } else if (!r.isSentLocked && r.status === 'draft') {
          unsentDraftBlocks.push({ origIdx, nodes: sub });
        } else {
          otherSentBlocks.push({ origIdx, nodes: sub });
        }
      });

      matchedBlocks.sort((a, b) => (a.turn !== b.turn ? a.turn - b.turn : a.origIdx - b.origIdx));
      const reorderedDlgNodes: PlanNode[] = [
        ...matchedBlocks.flatMap((b) => b.nodes),
        ...otherSentBlocks.flatMap((b) => b.nodes),
        ...unsentDraftBlocks.flatMap((b) => b.nodes)
      ];

      // Keep sections monotonic if sections exist on this Session
      if (Array.isArray(freshDlg.sections) && freshDlg.sections.length > 0) {
        const secOrder = new Map<string, number>();
        freshDlg.sections.forEach((s, idx) => secOrder.set(s.id, idx));
        let maxSecRank = -1;
        let lastValidSecId: string | undefined;
        for (const n of reorderedDlgNodes) {
          const rank = n.sectionId && secOrder.has(n.sectionId) ? secOrder.get(n.sectionId)! : -1;
          if (rank >= maxSecRank && rank !== -1) {
            maxSecRank = rank;
            lastValidSecId = n.sectionId;
          } else if (lastValidSecId && rank !== -1 && rank < maxSecRank) {
            n.sectionId = lastValidSecId;
          }
        }
      }

      if (reorderedDlgNodes.length === dlgIndices.length) {
        for (let i = 0; i < dlgIndices.length; i += 1) {
          freshTask.nodes[dlgIndices[i]] = reorderedDlgNodes[i];
        }
      }
    }

    return {
      addedCount: chosenAdds.length,
      overwrittenCount,
      syncedAttachmentNodesCount,
      syncedAttachmentCount,
      deletedCount: deletedNodeIds.length,
      deletedNodeIds,
      reordered: shouldReorder,
      lastAddedId,
      touchedDirs: Array.from(touchedDirSet)
    };
  }

  protected async syncMissingPromptsFromLogBeforeOutline(
    taskId: string,
    dialogId: string,
    msg: WebviewMessage
  ): Promise<{ backfilledCount: number; reordered: boolean }> {
    const current = this.store.getState();
    const targetTask = current.tasks.find((t) => t.id === taskId);
    const dlg = targetTask?.dialogs?.find((d) => d.id === dialogId);
    if (!targetTask || !dlg || resolveGroupKind(dlg) === 'topic') {
      return { backfilledCount: 0, reordered: false };
    }

    const resolvedPath = await this.resolveAndBindDialogLogPath(current, targetTask, dlg, {
      filePath: msg.filePath,
      sessionId: msg.sessionId,
      aiTool: msg.aiTool
    });
    if (!resolvedPath) {
      return { backfilledCount: 0, reordered: false };
    }

    const aiTool = (msg.aiTool ?? dlg.aiTool ?? '').trim();
    let parsed: ReturnType<typeof parseDialogLogFile>;
    try {
      parsed = parseDialogLogFile(resolvedPath, aiTool, { includeInlineAttachmentData: true });
    } catch {
      return { backfilledCount: 0, reordered: false };
    }

    const existingDialogNodes = getDialogNodesInSidebarOrder(targetTask, dlg.id).map((n) => ({
      id: n.id,
      promptText: n.promptText || '',
      attachments: Array.isArray(n.attachments) ? n.attachments : []
    }));
    const candidates = extractSyncableUserPromptsFromLog(parsed, existingDialogNodes);
    if (candidates.length === 0) {
      return { backfilledCount: 0, reordered: false };
    }

    const missingTurnIndices = candidates.filter((c) => !c.alreadyExists).map((c) => c.turnIndex);
    const missingAttTurnIndices = candidates
      .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0 && c.defaultSyncAttachments)
      .map((c) => c.turnIndex);
    const orderNeedsFix = detectDialogOrderMismatch(
      candidates,
      existingDialogNodes.map((n) => n.id)
    );
    if (missingTurnIndices.length === 0 && missingAttTurnIndices.length === 0 && !orderNeedsFix) {
      return { backfilledCount: 0, reordered: false };
    }

    const freshState = this.store.getState();
    const freshTask = freshState.tasks.find((t) => t.id === targetTask.id);
    const freshDlg = freshTask?.dialogs?.find((d) => d.id === dlg.id);
    if (!freshTask || !freshDlg) {
      return { backfilledCount: 0, reordered: false };
    }

    const res = this.applyDialogPromptSyncMutations(freshTask, freshDlg, candidates, {
      addTurnIndices: missingTurnIndices,
      syncAttachmentTurnIndices: missingAttTurnIndices,
      reorderExisting: orderNeedsFix
    });
    if (res.addedCount === 0 && res.syncedAttachmentCount === 0 && !res.reordered) {
      return { backfilledCount: 0, reordered: false };
    }

    freshTask.updatedAt = Date.now();
    this.lastSourceId = undefined;
    await this.store.setState(freshState);
    return { backfilledCount: res.addedCount, reordered: res.reordered };
  }

  protected prepareSessionOutlineContext(
    targetTask: PlannerState['tasks'][number],
    dlg: NonNullable<PlannerState['tasks'][number]['dialogs']>[number],
    msg: WebviewMessage
  ): {
    dialogLabel: string;
    aiTool: string;
    sid: string;
    enrichedInputs: SessionOutlineNodeInput[];
    usedLogContext: boolean;
    promptText: string;
  } | { errorText: string } {
    const orderedAll = getDialogNodesInSidebarOrder(targetTask, dlg.id);
    let trailingDraftCount = 0;
    for (let i = orderedAll.length - 1; i >= 0; i -= 1) {
      const n = orderedAll[i];
      if (!n.isSentLocked && n.status === 'draft') trailingDraftCount += 1;
      else break;
    }
    const organizableNodes =
      trailingDraftCount > 0 && trailingDraftCount < orderedAll.length
        ? orderedAll.slice(0, orderedAll.length - trailingDraftCount)
        : orderedAll;

    if (organizableNodes.length === 0) {
      return { errorText: '当前 Session 暂无可整理的需求指令，请先记录或从原文件同步' };
    }

    const dialogLabel = getDialogDisplayLabel(dlg);
    const sid = (msg.sessionId ?? dlg.sessionId ?? '').trim();
    const aiTool = (msg.aiTool ?? dlg.aiTool ?? '').trim();
    const explicitLogPath = resolveUserFilePath(msg.filePath || dlg.logFilePath || '');
    let resolvedLogPath = explicitLogPath;
    const explicitPathExists = Boolean(explicitLogPath) && fs.existsSync(explicitLogPath);
    if ((!resolvedLogPath || !explicitPathExists) && sid) {
      const hit = findLocalDialogLogFile(sid, aiTool, os.homedir(), true);
      if (hit) resolvedLogPath = hit.filePath;
    }
    if (explicitLogPath && !explicitPathExists && (!resolvedLogPath || !fs.existsSync(resolvedLogPath))) {
      return {
        errorText: `Session 整理失败：找不到指定的对话日志文件（${explicitLogPath}）。原因：该文件可能已被移动、改名或删除，且未能按当前对话编号找到新的日志文件。解决办法：请重新从原工具同步或导入该 Session，再试一次整理`
      };
    }
    // 仅当对话框既无 logFilePath 也无 sessionId（纯手动创建）时允许无日志整理；
    // 仅绑定 sessionId 但本地暂无日志的既有测试/手动夹具保持兼容不报错。
    let parsedLog: ReturnType<typeof parseDialogLogFile> | undefined;
    if (resolvedLogPath) {
      if (!fs.existsSync(resolvedLogPath)) {
        return {
          errorText: `Session 整理失败：对话日志文件不存在（${resolvedLogPath}）。原因：文件可能刚被移动或删除。解决办法：请重新从原工具同步或导入该 Session，再试一次整理`
        };
      }
      try {
        parsedLog = parseDialogLogFile(resolvedLogPath, aiTool);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        return {
          errorText: `Session 整理失败：读取对话日志时出错（${resolvedLogPath}）：${reason}。原因：日志文件可能已损坏、无读取权限或不是有效的对话记录。解决办法：请确认该文件完整且可读，或重新从原工具导入该 Session 后再试`
        };
      }
      if (parsedLog.transcriptRestoreErrors && parsedLog.transcriptRestoreErrors.length > 0) {
        return {
          errorText: `为避免 AI 基于残缺日志总结误导你，已停止本次整理。原因：${parsedLog.transcriptRestoreErrors.join('；')}。解决办法：请确认同一日志目录下存在完整且未损坏的对话完整版日志（transcript_full.jsonl）后重试，或重新导入该 Session 后再试`
        };
      }
    }

    const baseInputs: SessionOutlineNodeInput[] = organizableNodes.map((n, idx) => ({
      id: n.id,
      orderIndex: idx + 1,
      currentTitle: getNodeDisplayTitle(n),
      promptText: n.promptText || '',
      status: n.status,
      isSentLocked: Boolean(n.isSentLocked)
    }));
    const { nodes: enrichedInputs, usedLogContext, logDigest } = enrichOutlineNodesWithLogContext(baseInputs, parsedLog);
    const taskBackground = [targetTask.goalSummary, targetTask.description]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .join('；');
    const promptText = buildSessionOutlineCliPrompt({
      taskTitle: targetTask.title || '未命名主题',
      dialogLabel,
      aiTool,
      nodes: enrichedInputs,
      ...(logDigest ? { logDigest } : {}),
      ...(dlg.contextSummary?.trim() ? { existingContextSummary: dlg.contextSummary.trim() } : {}),
      ...(taskBackground ? { taskBackground } : {})
    });
    return { dialogLabel, aiTool, sid, enrichedInputs, usedLogContext, promptText };
  }

  protected applyOutlinePlanToDialog(
    task: PlannerTask,
    dlg: PlanDialog,
    plan: SessionOutlinePlan,
    opts: {
      applyTitles: boolean;
      applySections: boolean;
      applyIndent: boolean;
      applyDialogTitle?: boolean;
    }
  ): { applied: boolean; dialogTitleApplied: boolean; coveredNodeCount: number } {
    const allPlanNodesById = new Map(
      (plan.nodes || []).filter((p) => p && p.nodeId).map((p) => [p.nodeId, p])
    );
    const coveredPlanNodesById = new Map(
      (plan.nodes || [])
        .filter((p) => p && p.nodeId && p.aiCovered !== false)
        .map((p) => [p.nodeId, p])
    );
    const dlgNodesBefore = (task.nodes || []).filter((n) => n && n.dialogId === dlg.id);
    const coveredBefore = dlgNodesBefore.filter((n) => coveredPlanNodesById.has(n.id));
    if (coveredBefore.length === 0) {
      return { applied: false, dialogTitleApplied: false, coveredNodeCount: 0 };
    }

    const dialogTitleApplied = Boolean(opts.applyDialogTitle && plan.summary);
    if (dialogTitleApplied && plan.summary) {
      dlg.title = plan.summary;
    }
    if (typeof plan.realNeed === 'string' && plan.realNeed.trim()) {
      dlg.realNeed = plan.realNeed.trim();
    }
    if (typeof plan.contextSummary === 'string' && plan.contextSummary.trim()) {
      dlg.contextSummary = plan.contextSummary.trim();
    }

    const createdSectionIds: string[] = [];
    if (opts.applySections) {
      if (plan.sections.length > 0) {
        dlg.sections = plan.sections.map((s) => {
          const secId = uid('sec');
          createdSectionIds.push(secId);
          return { id: secId, title: s.title };
        });
      } else {
        delete dlg.sections;
      }
    }

    for (const node of task.nodes) {
      if (!node || node.dialogId !== dlg.id) continue;
      const p = allPlanNodesById.get(node.id);
      if (!p) {
        if (opts.applySections && node.sectionId && !createdSectionIds.includes(node.sectionId)) {
          delete node.sectionId;
        }
        continue;
      }
      if (p.aiCovered !== false && opts.applyTitles && p.suggestedTitle) {
        node.title = p.suggestedTitle;
        if (p.outcomeNote) {
          node.outcomeNote = p.outcomeNote;
        } else {
          delete node.outcomeNote;
        }
      }
      if (opts.applySections) {
        if (p.sectionIndex >= 0 && createdSectionIds[p.sectionIndex]) {
          node.sectionId = createdSectionIds[p.sectionIndex];
        } else {
          delete node.sectionId;
        }
      }
      if (opts.applyIndent) {
        if (p.parentNodeId) {
          node.parentId = p.parentNodeId;
          node.growthKind = 'deepen';
        } else {
          delete node.parentId;
          if (node.growthKind === 'deepen') node.growthKind = 'main';
        }
      }
      node.updatedAt = Date.now();
    }

    const coveredIdSet = new Set(coveredBefore.map((n) => n.id));
    const coveredAfter = (task.nodes || []).filter(
      (n) => n && n.dialogId === dlg.id && coveredIdSet.has(n.id)
    );
    dlg.outlineAppliedAt = Date.now();
    dlg.outlineNodeCount = coveredAfter.length;
    dlg.outlineNodeIds = coveredAfter.map((n) => n.id);
    task.updatedAt = Date.now();
    return { applied: true, dialogTitleApplied, coveredNodeCount: coveredAfter.length };
  }

  protected getDialogSectionedNodeIds(task: PlannerTask, dlg: PlanDialog, dlgNodes?: PlanNode[]): string[] {
    if (!dlg || !Array.isArray(dlg.sections) || dlg.sections.length === 0) return [];
    const secIds = new Set(dlg.sections.map((s) => s && s.id).filter(Boolean));
    if (secIds.size === 0) return [];
    const nodes = dlgNodes || (task.nodes || []).filter((n) => n && n.dialogId === dlg.id);
    return nodes
      .filter((n) => n && n.sectionId && secIds.has(n.sectionId))
      .map((n) => n.id)
      .filter(Boolean);
  }

  protected async applyAllReadyOutlinePlans(
    webview: WebviewLike,
    opts?: { applyDialogTitle?: boolean }
  ): Promise<void> {
    this.ensureAiJobsLoaded();
    const applyDialogTitleDefault = opts?.applyDialogTitle !== false;
    const readyJobs = this.getReadyOutlineJobsOrdered().filter(
      (j) => j.kind === 'outline' && j.status === 'ready' && Boolean(j.outlinePlan)
    );
    if (readyJobs.length === 0) {
      void webview.postMessage({ type: 'toastMessage', text: '当前没有可一键应用的 Session 整理方案' });
      return;
    }

    const state = this.store.getState();
    const appliedJobKeys: string[] = [];
    let appliedDialogs = 0;
    let titleUpdatedCount = 0;
    let skippedStaleCount = 0;

    for (const rec of readyJobs) {
      const plan = rec.outlinePlan;
      if (!plan || !Array.isArray(plan.nodes) || !Array.isArray(plan.sections)) continue;
      const task = state.tasks.find((t) => t.id === rec.taskId);
      const dlg = rec.dialogId ? task?.dialogs?.find((d) => d.id === rec.dialogId) : undefined;
      if (!task || !dlg) continue;
      const dlgNodes = (task.nodes || []).filter((n) => n && n.dialogId === dlg.id);
      const unsyncedPromptCount = this.getDialogUnsyncedPromptCountFast(dlg, dlgNodes);
      if (!this.isReadyOutlinePlanFresh(rec, task, dlg, unsyncedPromptCount)) {
        skippedStaleCount += 1;
        continue;
      }
      const hasExistingSections = Boolean(dlg.sections && dlg.sections.length > 0);
      const res = this.applyOutlinePlanToDialog(task, dlg, plan, {
        applyTitles: true,
        applySections: plan.sections.length > 0 || hasExistingSections,
        applyIndent: plan.nodes.length >= 2,
        applyDialogTitle: applyDialogTitleDefault && Boolean(plan.summary)
      });
      if (!res.applied) {
        skippedStaleCount += 1;
        continue;
      }
      appliedDialogs += 1;
      if (res.dialogTitleApplied) titleUpdatedCount += 1;
      appliedJobKeys.push(rec.jobKey);
    }

    if (appliedDialogs === 0 && skippedStaleCount === 0) {
      void webview.postMessage({ type: 'toastMessage', text: '当前没有可一键应用的 Session 整理方案' });
      return;
    }

    if (appliedDialogs > 0) {
      this.lastSourceId = undefined;
      await this.store.setState(state);
      for (const key of appliedJobKeys) {
        this.aiJobs.delete(key);
        this.clipboardReadyJobKeys.delete(key);
      }
      this.persistAiJobs();
      this.broadcastAiJobs();
    }

    const titleBit = titleUpdatedCount > 0 ? `（已更新 ${titleUpdatedCount} 个对话名称）` : '';
    const staleBit =
      skippedStaleCount > 0
        ? `；另有 ${skippedStaleCount} 个对话因整理后新增了需求指令已跳过，请重新进行 Session 整理`
        : '';
    const baseText =
      appliedDialogs > 0
        ? `✓ 已一键应用 ${appliedDialogs} 个对话的 Session 整理${titleBit}`
        : `已跳过 ${skippedStaleCount} 个对话的过期整理方案`;
    void webview.postMessage({
      type: 'toastMessage',
      text: `${baseText}${staleBit}`
    });
  }

  protected async openSavedSessionOutlineModal(
    webview: WebviewLike,
    taskId?: string,
    dialogId?: string
  ): Promise<void> {
    const rec = this.findOutlineJob(taskId, dialogId);
    if (!rec) {
      void webview.postMessage({
        type: 'toastMessage',
        text: '未找到该 Session 的待预览整理方案'
      });
      return;
    }
    if (rec.status === 'running') {
      void webview.postMessage({
        type: 'toastMessage',
        text: `⏳「${rec.title}」正在后台整理中（${rec.engineLabel}），完成后会在顶部与左栏提醒`
      });
      return;
    }
    if (rec.status === 'awaiting_paste') {
      await this.pasteAiJobReply(webview, rec.jobKey, { manualFallback: false });
      return;
    }
    if (rec.status === 'error' || !rec.outlinePlan) {
      void webview.postMessage({
        type: 'toastMessage',
        text: `上次整理失败：${rec.errorMessage || '未知错误'}（可重试或复制转外部 AI）`
      });
      return;
    }

    const preFreshState = this.store.getState();
    const preFreshTask = preFreshState.tasks.find((t) => t.id === rec.taskId);
    const preFreshDlg = preFreshTask?.dialogs?.find((d) => d.id === rec.dialogId);
    if (!preFreshTask || !preFreshDlg) {
      this.aiJobs.delete(rec.jobKey);
      this.clipboardReadyJobKeys.delete(rec.jobKey);
      this.persistAiJobs();
      this.broadcastAiJobs();
      return;
    }
    const preFreshNodes = (preFreshTask.nodes || []).filter((n) => n && n.dialogId === preFreshDlg.id);
    const preUnsyncedCount = this.getDialogUnsyncedPromptCountFast(preFreshDlg, preFreshNodes);
    if (!this.isReadyOutlinePlanFresh(rec, preFreshTask, preFreshDlg, preUnsyncedCount)) {
      const staleMsg = `「${rec.title}」的整理方案已过期：生成方案后对话又新增了需求指令，旧方案不能直接应用。是否现在重新整理？`;
      const staleChoice = this.host.showConfirmModal
        ? await this.host.showConfirmModal(staleMsg, ['重新整理', '暂不处理'])
        : '重新整理';
      if (staleChoice === '重新整理') {
        this.aiJobs.delete(rec.jobKey);
        this.clipboardReadyJobKeys.delete(rec.jobKey);
        this.persistAiJobs();
        this.broadcastAiJobs();
        await this.handleMessage(webview, {
          type: 'autoOrganizeSessionOutline',
          taskId: rec.taskId,
          dialogId: rec.dialogId,
          forceRerun: true
        });
      } else {
        void webview.postMessage({
          type: 'toastMessage',
          text: `「${rec.title}」的整理方案已过期，请先重新整理后再应用`
        });
      }
      return;
    }
    const currentDialogTitle = (preFreshDlg?.title || '').trim();
    const hasCustomDialogTitle = Boolean(currentDialogTitle);
    const hasExistingSections = Boolean(preFreshDlg?.sections && preFreshDlg.sections.length > 0);

    const remainingReadyJobs = this.getReadyOutlineJobsOrdered(rec.jobKey, rec.taskId);
    let applyOpts: ApplySessionOutlineResult | undefined;
    if (this.host.showSessionOutlinePreviewModal) {
      applyOpts = await this.host.showSessionOutlinePreviewModal({
        ...rec.outlinePlan,
        taskId: rec.taskId,
        dialogId: rec.dialogId || '',
        dialogLabel: rec.title,
        currentDialogTitle,
        hasCustomDialogTitle,
        hasExistingSections,
        remainingReadyCount: remainingReadyJobs.length,
        promptPreview: rec.promptPreview || '',
        finishedAt: rec.finishedAt
      });
    } else {
      applyOpts = {
        action: 'apply',
        applyTitles: true,
        applySections: rec.outlinePlan.sections.length > 0 || hasExistingSections,
        applyIndent: rec.outlinePlan.nodes.length >= 2,
        applyDialogTitle: Boolean(rec.outlinePlan.summary && !hasCustomDialogTitle)
      };
    }

    if (applyOpts && applyOpts.action === 'applyAll') {
      await this.applyAllReadyOutlinePlans(webview, { applyDialogTitle: applyOpts.applyDialogTitle });
      return;
    }

    if (!applyOpts || applyOpts.action === 'defer') {
      void webview.postMessage({
        type: 'toastMessage',
        text: `📌「${rec.title}」的整理结果已保留，随时可从顶部或左栏重新打开`
      });
      return;
    }

    if (applyOpts.action === 'discard') {
      this.aiJobs.delete(rec.jobKey);
      this.clipboardReadyJobKeys.delete(rec.jobKey);
      this.persistAiJobs();
      this.broadcastAiJobs();
      void webview.postMessage({
        type: 'toastMessage',
        text: `已丢弃「${rec.title}」的待预览整理方案`
      });
      return;
    }

    if (applyOpts.action === 'rerun') {
      this.aiJobs.delete(rec.jobKey);
      this.clipboardReadyJobKeys.delete(rec.jobKey);
      this.persistAiJobs();
      this.broadcastAiJobs();
      await this.handleMessage(webview, {
        type: 'autoOrganizeSessionOutline',
        taskId: rec.taskId,
        dialogId: rec.dialogId,
        forceRerun: true
      });
      return;
    }

    if (!applyOpts.applyTitles && !applyOpts.applySections && !applyOpts.applyIndent && !applyOpts.applyDialogTitle) {
      return;
    }

    const plan = rec.outlinePlan;
    const freshState = this.store.getState();
    const freshTask = freshState.tasks.find((t) => t.id === rec.taskId);
    const freshDlg = freshTask?.dialogs?.find((d) => d.id === rec.dialogId);
    if (!freshTask || !freshDlg) {
      this.aiJobs.delete(rec.jobKey);
      this.clipboardReadyJobKeys.delete(rec.jobKey);
      this.persistAiJobs();
      this.broadcastAiJobs();
      return;
    }

    const freshNodes = (freshTask.nodes || []).filter((n) => n && n.dialogId === freshDlg.id);
    const freshUnsyncedCount = this.getDialogUnsyncedPromptCountFast(freshDlg, freshNodes);
    if (!this.isReadyOutlinePlanFresh(rec, freshTask, freshDlg, freshUnsyncedCount)) {
      void webview.postMessage({
        type: 'toastMessage',
        text: `「${rec.title}」的整理方案已过期：对话又新增了需求指令，已取消应用，请重新整理`
      });
      return;
    }

    const applyRes = this.applyOutlinePlanToDialog(freshTask, freshDlg, plan, {
      applyTitles: applyOpts.applyTitles,
      applySections: applyOpts.applySections,
      applyIndent: applyOpts.applyIndent,
      applyDialogTitle: applyOpts.applyDialogTitle
    });
    if (!applyRes.applied) {
      void webview.postMessage({
        type: 'toastMessage',
        text: `「${rec.title}」的整理方案已失效：对话里的需求指令已变化，请重新整理`
      });
      return;
    }
    this.lastSourceId = undefined;
    await this.store.setState(freshState);

    this.aiJobs.delete(rec.jobKey);
    this.clipboardReadyJobKeys.delete(rec.jobKey);
    this.persistAiJobs();
    this.broadcastAiJobs();

    const doneBits: string[] = [];
    if (applyOpts.applyDialogTitle && plan.summary) doneBits.push('Session 主线标题');
    if (applyOpts.applySections) {
      if (plan.sections.length > 0) doneBits.push(`${plan.sections.length} 个分段`);
      else doneBits.push('清空旧分段');
    }
    if (applyOpts.applyIndent && plan.nodes.length >= 2) doneBits.push('2 层缩进');
    if (applyOpts.applyTitles) doneBits.push('结果导向短标题');
    void webview.postMessage({
      type: 'toastMessage',
      text: `✨ 已为「${rec.title}」应用${doneBits.join(' + ')}（原指令正文一字未改）`
    });

    if (applyOpts.openNextReady) {
      const nextReady = this.getReadyOutlineJobsOrdered(undefined, rec.taskId)[0];
      if (nextReady) {
        await this.openSavedSessionOutlineModal(webview, nextReady.taskId, nextReady.dialogId);
      }
    }
  }

  protected async openAiJob(webview: WebviewLike, jobKey: string): Promise<void> {
    this.ensureAiJobsLoaded();
    const rec = this.aiJobs.get(jobKey);
    if (!rec) {
      void webview.postMessage({ type: 'toastMessage', text: '该 AI 任务记录已失效或已处理' });
      return;
    }
    if (rec.status === 'awaiting_paste') {
      await this.pasteAiJobReply(webview, rec.jobKey, { manualFallback: false });
      return;
    }
    if (rec.kind === 'outline') {
      await this.openSavedSessionOutlineModal(webview, rec.taskId, rec.dialogId);
      return;
    }
    if (rec.kind === 'writing_advice') {
      if (rec.nodeId) {
        const curState = this.store.getState();
        if (curState.activeTaskId !== rec.taskId && curState.tasks.some((t) => t.id === rec.taskId)) {
          this.store.setWindowActiveTask(rec.taskId);
        }
        this.selectedNodeId = rec.nodeId;
        this.broadcastSelection();
        this.openDetailPanel(rec.nodeId, false, { taskId: rec.taskId });
        if (rec.status === 'ready' && rec.adviceResult) {
          const payload = {
            type: 'nodePromptAdviceResult',
            nodeId: rec.nodeId,
            ok: true,
            cliPending: false,
            openAdvicePanel: true,
            promptUsed: rec.promptPreview || '',
            advice: rec.adviceResult
          };
          for (const wv of this.targets.values()) {
            void wv.postMessage(payload);
          }
          this.aiJobs.delete(rec.jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
        }
      }
    }
  }

  protected async pasteAiJobReply(
    webview: WebviewLike,
    jobKey: string,
    opts?: { manualFallback?: boolean; rawText?: string }
  ): Promise<void> {
    this.ensureAiJobsLoaded();
    const rec = this.aiJobs.get(jobKey);
    if (!rec) {
      void webview.postMessage({ type: 'toastMessage', text: '未找到对应的外送 AI 接力任务' });
      return;
    }

    let rawInput = typeof opts?.rawText === 'string' ? opts.rawText.trim() : '';
    if (!rawInput && !opts?.manualFallback) {
      try {
        const clip = (await this.host.clipboardReadText()).trim();
        if (clip && (!rec.promptHash || computeRelayPromptFingerprint(clip) !== rec.promptHash)) {
          rawInput = clip;
        }
      } catch {
        // fallback to modal
      }
    }

    if (!rawInput || opts?.manualFallback) {
      if (!this.host.showPasteAiReplyModal) {
        void webview.postMessage({ type: 'toastMessage', text: '剪贴板中尚未检测到新的 AI 回复，请先在外部 AI 复制回复后再点读取' });
        return;
      }
      const pasted = await this.host.showPasteAiReplyModal({
        jobKey: rec.jobKey,
        kind: rec.kind,
        kindLabel: rec.kindLabel,
        title: rec.title,
        initialText: rawInput || '',
        hint:
          rec.kind === 'outline'
            ? '粘贴外部 AI 返回的 JSON Session 整理结果，确认后将直接进入树形预览（不改原文）'
            : '粘贴外部 AI 返回的把关建议（JSON 或结构化文本均可），确认后将解析为卡片展示'
      });
      if (!pasted || !pasted.trim()) return;
      rawInput = pasted.trim();
    }

    if (rec.kind === 'outline') {
      const current = this.store.getState();
      const targetTask = current.tasks.find((t) => t.id === rec.taskId);
      const dlg = targetTask?.dialogs?.find((d) => d.id === rec.dialogId);
      let inputs = rec.outlineInputs;
      if ((!inputs || inputs.length === 0) && targetTask && dlg) {
        const prep = this.prepareSessionOutlineContext(targetTask, dlg, { type: 'autoOrganizeSessionOutline' });
        if ('errorText' in prep) {
          void webview.postMessage({ type: 'toastMessage', text: prep.errorText });
          return;
        }
        inputs = prep.enrichedInputs;
      }
      if (!inputs || inputs.length === 0) {
        void webview.postMessage({ type: 'toastMessage', text: '未能找到该 Session 的有效条目列表' });
        return;
      }
      try {
        const plan = parseSessionOutlineAiOutput(rawInput, inputs, {
          usedLogContext: Boolean(rec.usedLogContext),
          engineLabel: rec.targetAiTool ? `${rec.targetAiTool}（外送回填）` : '外部 AI 回填'
        });
        const readyRec: AiActivityJobRecord = {
          ...rec,
          status: 'ready',
          finishedAt: Date.now(),
          outlinePlan: plan,
          errorMessage: undefined
        };
        this.aiJobs.set(rec.jobKey, readyRec);
        this.clipboardReadyJobKeys.delete(rec.jobKey);
        this.persistAiJobs();
        this.broadcastAiJobs();
        await this.openSavedSessionOutlineModal(webview, rec.taskId, rec.dialogId);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '无法解析外部 AI 返回的目录 JSON';
        void webview.postMessage({ type: 'toastMessage', text: `解析失败：${errMsg}（请确认复制了完整 JSON）` });
      }
      return;
    }

    if (rec.kind === 'writing_advice') {
      const nodeId = rec.nodeId || '';
      if (!nodeId) return;
      const curState = this.store.getState();
      if (curState.activeTaskId !== rec.taskId && curState.tasks.some((t) => t.id === rec.taskId)) {
        this.store.setWindowActiveTask(rec.taskId);
      }
      this.selectedNodeId = nodeId;
      this.broadcastSelection();
      this.openDetailPanel(nodeId, false, { taskId: rec.taskId });

      this.aiJobs.delete(rec.jobKey);
      this.clipboardReadyJobKeys.delete(rec.jobKey);
      this.persistAiJobs();
      this.broadcastAiJobs();

      await this.handleMessage(webview, {
        type: 'adviseNodePrompt',
        taskId: rec.taskId,
        nodeId,
        externalRawOutput: rawInput,
        customPrompt: rec.promptPreview
      });
    }
  }

  protected async runSessionOutlineJob(params: {
    jobKey: string;
    runId: string;
    taskId: string;
    dialogId: string;
    dialogLabel: string;
    engineLabel: string;
    usedLogContext: boolean;
    promptText: string;
    enrichedInputs: SessionOutlineNodeInput[];
    cli?: ReturnType<typeof resolveAvailableAnalysisCli>;
    cwd?: string;
    mockJson?: string;
    batchId?: string;
  }): Promise<void> {
    const {
      jobKey,
      runId,
      taskId,
      dialogId,
      dialogLabel,
      engineLabel,
      usedLogContext,
      promptText,
      enrichedInputs,
      cli,
      cwd,
      mockJson,
      batchId
    } = params;
    let rawAiOutput = '';
    try {
      if (mockJson) {
        const delayMs = Number(process.env.ACP_MOCK_OUTLINE_DELAY_MS || '0');
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        const curJob = this.aiJobs.get(jobKey);
        if (!curJob || curJob.runId !== runId) return;
        rawAiOutput = mockJson;
      } else if (cli) {
        rawAiOutput = await runCliAnalysisPrompt(cli, promptText, cwd, DEFAULT_CLI_ANALYSIS_TIMEOUT_MS, runId);
      } else {
        throw new Error('未找到可用的本地 CLI 引擎');
      }

      const curJob = this.aiJobs.get(jobKey);
      if (!curJob || curJob.runId !== runId) return;
      const plan = parseSessionOutlineAiOutput(rawAiOutput, enrichedInputs, { usedLogContext, engineLabel });
      const prev = this.aiJobs.get(jobKey);
      const shouldAutoArchive = Boolean(prev?.autoArchiveOnComplete);
      const resolvedBatchId = batchId || prev?.batchId;
      if (shouldAutoArchive) {
        const freshState = this.store.getState();
        const freshTask = freshState.tasks.find((t) => t.id === taskId);
        const freshDlg = freshTask?.dialogs?.find((d) => d.id === dialogId);
        const freshNodes = freshTask && freshDlg ? (freshTask.nodes || []).filter((n) => n && n.dialogId === freshDlg.id) : [];
        const freshUnsyncedCount = freshTask && freshDlg ? this.getDialogUnsyncedPromptCountFast(freshDlg, freshNodes) : 0;
        const cancelAutoArchiveAsReady = (label: string): void => {
          const readyRec: AiActivityJobRecord = {
            jobKey,
            kind: 'outline',
            taskId,
            dialogId,
            title: label,
            kindLabel: this.getAiKindLabel('outline'),
            status: 'ready',
            engineLabel,
            usedLogContext,
            startedAt: prev?.startedAt || Date.now(),
            finishedAt: Date.now(),
            ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
            promptPreview: promptText,
            outlinePlan: plan,
            outlineInputs: enrichedInputs
          };
          this.aiJobs.set(jobKey, readyRec);
          this.persistAiJobs();
          this.broadcastAiJobs();
          const staleToast = `「${label}」在后台整理期间对话又新增了需求指令，已取消自动归档；请先补录或重新整理后再归档`;
          for (const wv of this.targets.values()) {
            void wv.postMessage({ type: 'toastMessage', text: staleToast });
          }
          this.finalizeOutlineJobOutcome(readyRec, 'ready');
        };
        const planFresh = Boolean(
          freshTask &&
            freshDlg &&
            this.isOutlinePlanFreshForDialog(plan, Date.now(), freshTask, freshDlg, freshUnsyncedCount, true)
        );
        if (!freshTask || !freshDlg || !planFresh) {
          cancelAutoArchiveAsReady(freshDlg ? getDialogDisplayLabel(freshDlg) : dialogLabel);
          return;
        }
        const hasExistingSections = Boolean(freshDlg.sections && freshDlg.sections.length > 0);
        const applyRes = this.applyOutlinePlanToDialog(freshTask, freshDlg, plan, {
          applyTitles: true,
          applySections: plan.sections.length > 0 || hasExistingSections,
          applyIndent: plan.nodes.length >= 2,
          applyDialogTitle: Boolean(plan.summary)
        });
        if (!applyRes.applied) {
          cancelAutoArchiveAsReady(getDialogDisplayLabel(freshDlg));
          return;
        }
        freshDlg.archived = true;
        freshDlg.archivedAt = Date.now();
        freshTask.updatedAt = Date.now();
        const finalLabel = getDialogDisplayLabel(freshDlg);
        let selectionChanged = false;
        if (this.selectedNodeId) {
          const selNode = (freshTask.nodes || []).find((n) => n && n.id === this.selectedNodeId);
          if (selNode && selNode.dialogId === freshDlg.id) {
            this.selectedNodeId = pickPreferredDefaultNodeId(freshTask);
            selectionChanged = true;
          }
        }
        this.lastSourceId = undefined;
        await this.store.setState(freshState);
        if (selectionChanged) this.broadcastSelection();
        const appliedMsg = {
          type: 'archiveSessionsApplied',
          taskId: freshTask.id,
          archivedIds: [freshDlg.id]
        };
        for (const wv of this.targets.values()) {
          void wv.postMessage(appliedMsg);
        }
        this.aiJobs.delete(jobKey);
        this.clipboardReadyJobKeys.delete(jobKey);
        this.persistAiJobs();
        this.broadcastAiJobs();
        const archivedRec: AiActivityJobRecord = {
          jobKey,
          kind: 'outline',
          taskId,
          dialogId,
          title: finalLabel,
          kindLabel: prev?.kindLabel || 'Session 整理并归档',
          status: 'ready',
          engineLabel,
          usedLogContext,
          startedAt: prev?.startedAt || Date.now(),
          finishedAt: Date.now(),
          ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
          autoArchiveOnComplete: true,
          promptPreview: promptText,
          outlinePlan: plan,
          outlineInputs: enrichedInputs
        };
        this.finalizeOutlineJobOutcome(archivedRec, 'archived');
        return;
      }
      const readyRec: AiActivityJobRecord = {
        jobKey,
        kind: 'outline',
        taskId,
        dialogId,
        title: dialogLabel,
        kindLabel: this.getAiKindLabel('outline'),
        status: 'ready',
        engineLabel,
        usedLogContext,
        startedAt: prev?.startedAt || Date.now(),
        finishedAt: Date.now(),
        ...(resolvedBatchId ? { batchId: resolvedBatchId } : {}),
        promptPreview: promptText,
        outlinePlan: plan,
        outlineInputs: enrichedInputs
      };
      this.aiJobs.set(jobKey, readyRec);
      this.persistAiJobs();
      this.broadcastAiJobs();
      this.finalizeOutlineJobOutcome(readyRec, 'ready');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const curJob = this.aiJobs.get(jobKey);
      if (errMsg === 'USER_ABORTED' || !curJob || curJob.runId !== runId) {
        if (curJob && curJob.runId === runId) {
          this.aiJobs.delete(jobKey);
          this.persistAiJobs();
          this.broadcastAiJobs();
          this.finalizeOutlineJobOutcome(curJob, 'aborted');
        }
        return;
      }
      const prev = this.aiJobs.get(jobKey);
      const errRec: AiActivityJobRecord = {
        jobKey,
        kind: 'outline',
        taskId,
        dialogId,
        title: dialogLabel,
        kindLabel: prev?.kindLabel || this.getAiKindLabel('outline'),
        status: 'error',
        engineLabel,
        usedLogContext,
        startedAt: prev?.startedAt || Date.now(),
        finishedAt: Date.now(),
        ...(batchId || prev?.batchId ? { batchId: batchId || prev?.batchId } : {}),
        ...(prev?.autoArchiveOnComplete ? { autoArchiveOnComplete: true } : {}),
        errorMessage: errMsg,
        promptPreview: promptText,
        outlineInputs: enrichedInputs
      };
      this.aiJobs.set(jobKey, errRec);
      this.persistAiJobs();
      this.broadcastAiJobs();
      this.finalizeOutlineJobOutcome(errRec, 'error');
    } finally {
      this.pumpOutlineJobQueue();
    }
  }

  protected getReadyOutlineJobsOrdered(excludeJobKey?: string, preferTaskId?: string): AiActivityJobRecord[] {
    return Array.from(this.aiJobs.values())
      .filter((j) => j.kind === 'outline' && j.status === 'ready' && j.dialogId && (!excludeJobKey || j.jobKey !== excludeJobKey))
      .sort((a, b) => {
        if (preferTaskId) {
          const aSame = a.taskId === preferTaskId ? 0 : 1;
          const bSame = b.taskId === preferTaskId ? 0 : 1;
          if (aSame !== bSame) return aSame - bSame;
        }
        return (a.finishedAt || a.startedAt) - (b.finishedAt || b.startedAt);
      });
  }

  protected finalizeOutlineJobOutcome(
    rec: AiActivityJobRecord,
    outcome: 'ready' | 'archived' | 'error' | 'aborted'
  ): void {
    const batchId = rec.batchId;
    if (!batchId) {
      if (outcome !== 'aborted') {
        this.host.notifyAiJobDone?.(this.toAiJobSummary(rec));
      }
      return;
    }
    const stat = this.outlineBatchStats.get(batchId);
    if (stat) {
      if (outcome === 'ready') stat.readyCount += 1;
      else if (outcome === 'archived') stat.archivedCount = (stat.archivedCount || 0) + 1;
      else if (outcome === 'error') stat.errorCount += 1;
    }
    const hasMoreInBatch = Array.from(this.aiJobs.values()).some(
      (j) => j.batchId === batchId && (j.status === 'running' || j.status === 'queued')
    );
    if (hasMoreInBatch) {
      return;
    }
    this.outlineBatchStats.delete(batchId);
    if (outcome !== 'aborted' || (stat && (stat.readyCount > 0 || (stat.archivedCount || 0) > 0 || stat.errorCount > 0))) {
      const targetRec = stat?.autoArchiveMode
        ? rec
        : (this.getReadyOutlineJobsOrdered(undefined, rec.taskId)[0] || rec);
      const summary = this.toAiJobSummary(targetRec);
      if (stat && (stat.total > 1 || stat.autoArchiveMode)) {
        summary.batchSummary = {
          total: stat.total,
          readyCount: stat.readyCount,
          errorCount: stat.errorCount,
          ...(stat.archivedCount !== undefined ? { archivedCount: stat.archivedCount } : {}),
          ...(stat.autoArchiveMode ? { autoArchiveMode: true } : {})
        };
      }
      this.host.notifyAiJobDone?.(summary);
    }
  }

  protected pumpOutlineJobQueue(webview?: WebviewLike): void {
    const runningCount = Array.from(this.aiJobs.values()).filter(
      (j) => j.kind === 'outline' && j.status === 'running'
    ).length;
    const slotsAvailable = Math.max(0, this.outlineBatchConcurrency - runningCount);
    if (slotsAvailable <= 0) return;

    const queuedJobs = Array.from(this.aiJobs.values())
      .filter((j) => j.kind === 'outline' && j.status === 'queued')
      .sort((a, b) => (a.queuedAt || a.startedAt) - (b.queuedAt || b.startedAt));
    if (queuedJobs.length === 0) return;

    for (const rec of queuedJobs.slice(0, slotsAvailable)) {
      void this.startQueuedOutlineJob(rec, webview);
    }
  }

  protected async startQueuedOutlineJob(rec: AiActivityJobRecord, _webview?: WebviewLike): Promise<void> {
    const dialogId = (rec.dialogId || '').trim();
    if (!dialogId) {
      this.aiJobs.delete(rec.jobKey);
      this.persistAiJobs();
      this.broadcastAiJobs();
      this.pumpOutlineJobQueue();
      return;
    }

    const startedAt = Date.now();
    const runId = `outline:${rec.taskId}:${dialogId}:${startedAt}`;
    rec.status = 'running';
    rec.startedAt = startedAt;
    rec.runId = runId;
    this.clipboardReadyJobKeys.delete(rec.jobKey);
    this.broadcastAiJobs();

    const preferredEng = this.getPreferredAnalysisEngine();
    const effectiveEng: AnalysisEngineId = preferredEng === 'auto' ? 'claude' : preferredEng;
    const mockJson = process.env.ACP_MOCK_OUTLINE_JSON || '';
    const cli = mockJson ? undefined : resolveAvailableAnalysisCli(effectiveEng, os.homedir(), process.env.PATH || '');

    if (!mockJson && !cli) {
      const errRec: AiActivityJobRecord = {
        ...rec,
        status: 'error',
        finishedAt: Date.now(),
        runId: undefined,
        errorMessage: '未找到可用的本地 Claude Code CLI'
      };
      this.aiJobs.set(rec.jobKey, errRec);
      this.persistAiJobs();
      this.broadcastAiJobs();
      this.finalizeOutlineJobOutcome(errRec, 'error');
      this.pumpOutlineJobQueue();
      return;
    }

    await this.syncMissingPromptsFromLogBeforeOutline(rec.taskId, dialogId, { type: 'autoOrganizeSessionOutline' });
    const latestJob = this.aiJobs.get(rec.jobKey);
    if (!latestJob || latestJob.runId !== runId) {
      this.pumpOutlineJobQueue();
      return;
    }

    const syncedState = this.store.getState();
    const syncedTask = syncedState.tasks.find((t) => t.id === rec.taskId);
    const syncedDlg = syncedTask?.dialogs?.find((d) => d.id === dialogId);
    if (!syncedTask || !syncedDlg || resolveGroupKind(syncedDlg) === 'topic') {
      const errRec: AiActivityJobRecord = {
        ...rec,
        status: 'error',
        finishedAt: Date.now(),
        runId: undefined,
        errorMessage: '目标 Session 对话框已不存在'
      };
      this.aiJobs.set(rec.jobKey, errRec);
      this.persistAiJobs();
      this.broadcastAiJobs();
      this.finalizeOutlineJobOutcome(errRec, 'error');
      this.pumpOutlineJobQueue();
      return;
    }

    const prep = this.prepareSessionOutlineContext(syncedTask, syncedDlg, { type: 'autoOrganizeSessionOutline' });
    if ('errorText' in prep) {
      const errRec: AiActivityJobRecord = {
        ...rec,
        status: 'error',
        finishedAt: Date.now(),
        runId: undefined,
        errorMessage: prep.errorText
      };
      this.aiJobs.set(rec.jobKey, errRec);
      this.persistAiJobs();
      this.broadcastAiJobs();
      this.finalizeOutlineJobOutcome(errRec, 'error');
      this.pumpOutlineJobQueue();
      return;
    }

    const engineLabel = mockJson ? 'AI 助手' : (cli?.label || 'Claude Code');
    const cwd = resolveTerminalCwdFromProjectPath(syncedTask.projectPath);
    this.aiJobs.set(rec.jobKey, {
      ...latestJob,
      title: prep.dialogLabel,
      engineLabel,
      targetAiTool: prep.aiTool || undefined,
      usedLogContext: prep.usedLogContext,
      promptPreview: prep.promptText,
      outlineInputs: prep.enrichedInputs
    });
    this.broadcastAiJobs();

    await this.runSessionOutlineJob({
      jobKey: rec.jobKey,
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
      mockJson: mockJson || undefined,
      batchId: rec.batchId
    });
  }

  protected async runBatchSyncPromptsFlow(
    webview: WebviewLike,
    taskId: string,
    dialogIds: string[],
    options?: { directApply?: boolean }
  ): Promise<void> {
    const guardKey = `${taskId}`;
    if (this.batchSyncInFlightKeys.has(guardKey)) return;
    this.batchSyncInFlightKeys.add(guardKey);
    try {
      await this.runBatchSyncPromptsFlowInner(webview, taskId, dialogIds, options);
    } finally {
      this.batchSyncInFlightKeys.delete(guardKey);
    }
  }

  protected async runBatchSyncPromptsFlowInner(
    webview: WebviewLike,
    taskId: string,
    dialogIds: string[],
    options?: { directApply?: boolean }
  ): Promise<void> {
    const directApply = Boolean(options?.directApply);
    const current = this.store.getState();
    const targetTask = current.tasks.find((t) => t.id === taskId);
    if (!targetTask) return;

    const uniqueIds = Array.from(new Set(dialogIds.map((id) => (id || '').trim()).filter(Boolean)));
    let scannedCount = 0;
    let skippedNoLogCount = 0;
    let alreadyAlignedCount = 0;
    const batchDialogs: BatchSyncDialogItem[] = [];
    const cachedByDialogId = new Map<string, { candidates: ExtractedUserPromptCandidate[] }>();

    for (const dlgId of uniqueIds) {
      const dlg = targetTask.dialogs?.find((d) => d.id === dlgId);
      if (!dlg || resolveGroupKind(dlg) === 'topic') continue;
      scannedCount += 1;
      const resolvedPath = await this.resolveAndBindDialogLogPath(current, targetTask, dlg, {});
      if (!resolvedPath) {
        skippedNoLogCount += 1;
        continue;
      }
      let parsed: ReturnType<typeof parseDialogLogFile>;
      try {
        parsed = parseDialogLogFile(resolvedPath, dlg.aiTool || '', {
          includeInlineAttachmentData: true
        });
      } catch {
        skippedNoLogCount += 1;
        continue;
      }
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
        alreadyAlignedCount += 1;
        continue;
      }
      const unmatchedLocalNodes = findUnmatchedLocalSentNodes(parsed, existingDialogNodes, candidates);
      const unmatchedLocalCount = unmatchedLocalNodes.length;
      const missingCount = candidates.filter((c) => !c.alreadyExists).length;
      const diffCount = candidates.filter((c) => c.alreadyExists && c.textDiffers).length;
      const missingAttItems = candidates.filter(
        (c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0
      );
      const missingAttTurnsCount = missingAttItems.length;
      const missingAttFilesCount = missingAttItems.reduce((sum, c) => sum + Math.max(1, Number(c.missingAttachmentCount || 0)), 0);
      const orderNeedsFix = detectDialogOrderMismatch(
        candidates,
        existingDialogNodes.map((n) => n.id)
      );
      if (
        missingCount === 0 &&
        diffCount === 0 &&
        missingAttTurnsCount === 0 &&
        !orderNeedsFix &&
        (directApply || unmatchedLocalCount === 0)
      ) {
        alreadyAlignedCount += 1;
        continue;
      }
      cachedByDialogId.set(dlg.id, { candidates });
      const modalCandidates: ExtractedUserPromptCandidate[] = candidates.map((c) =>
        c.inlineAttachments && c.inlineAttachments.length > 0
          ? {
              ...c,
              inlineAttachments: c.inlineAttachments.map(({ dataBase64: _omit, ...meta }) => meta)
            }
          : c
      );
      batchDialogs.push({
        dialogId: dlg.id,
        dialogLabel: getDialogDisplayLabel(dlg),
        logFilePath: resolvedPath,
        matchedCount: candidates.filter((c) => c.alreadyExists).length,
        missingCount,
        missingAttTurnsCount,
        missingAttFilesCount,
        diffCount,
        ...(unmatchedLocalCount > 0 ? { unmatchedLocalCount } : {}),
        orderNeedsFix,
        candidates: modalCandidates
      });
    }

    if (batchDialogs.length === 0) {
      let text = '未扫描到需要补录的 Session';
      if (scannedCount > 0 && skippedNoLogCount === scannedCount) {
        text = `未找到所选 ${scannedCount} 个 Session 的本地对话原文件`;
      } else if (directApply) {
        text = `✓ 待补录对话均已与原记录一致${skippedNoLogCount > 0 ? `（另有 ${skippedNoLogCount} 个未找到原文件）` : ''}`;
      } else if (scannedCount > 0) {
        text = `✓ 所选 Session 中可读取的 ${alreadyAlignedCount} 个均已与原文件完全一致${skippedNoLogCount > 0 ? `（另有 ${skippedNoLogCount} 个未找到原文件）` : ''}`;
      }
      void webview.postMessage({ type: 'toastMessage', text });
      return;
    }

    let modalRes: BatchSyncPromptsModalResult | undefined;
    if (directApply) {
      modalRes = {
        selections: batchDialogs
          .map((d) => {
            const cached = cachedByDialogId.get(d.dialogId);
            const candidates = cached ? cached.candidates : [];
            return {
              dialogId: d.dialogId,
              addTurnIndices: candidates.filter((c) => !c.alreadyExists).map((c) => c.turnIndex),
              syncAttachmentTurnIndices: candidates
                .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0)
                .map((c) => c.turnIndex),
              reorderExisting: d.orderNeedsFix
            };
          })
          .filter(
            (s) =>
              s.addTurnIndices.length > 0 ||
              s.syncAttachmentTurnIndices.length > 0 ||
              s.reorderExisting
          )
      };
    } else if (this.host.showBatchSyncPromptsPicker) {
      modalRes = await this.host.showBatchSyncPromptsPicker({
        taskId: targetTask.id,
        taskTitle: targetTask.title || '未命名主题',
        scannedCount,
        skippedNoLogCount,
        alreadyAlignedCount,
        dialogs: batchDialogs
      });
    } else {
      modalRes = {
        selections: batchDialogs
          .filter((d) => d.missingCount > 0 || d.missingAttTurnsCount > 0 || d.orderNeedsFix)
          .map((d) => ({
            dialogId: d.dialogId,
            addTurnIndices: d.candidates.filter((c) => !c.alreadyExists && c.defaultSelected).map((c) => c.turnIndex),
            syncAttachmentTurnIndices: d.candidates
              .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0 && c.defaultSyncAttachments)
              .map((c) => c.turnIndex),
            reorderExisting: d.orderNeedsFix
          }))
      };
    }

    if (modalRes?.inspectDialogId) {
      await this.handleMessage(webview, {
        type: 'syncDialogPromptsFromLog',
        taskId: targetTask.id,
        dialogId: modalRes.inspectDialogId
      });
      return;
    }

    if (!modalRes || !Array.isArray(modalRes.selections) || modalRes.selections.length === 0) {
      if (directApply) {
        void webview.postMessage({
          type: 'toastMessage',
          text: '✓ 待补录对话均已与原记录一致'
        });
      }
      return;
    }

    await this.applyBatchSyncSelections(
      webview,
      targetTask.id,
      modalRes.selections,
      cachedByDialogId,
      { directApply }
    );
  }

  protected async applyBatchSyncSelections(
    webview: WebviewLike,
    taskId: string,
    selections: BatchSyncPromptsModalResult['selections'],
    cachedByDialogId: Map<string, { candidates: ExtractedUserPromptCandidate[] }>,
    opts?: { directApply?: boolean }
  ): Promise<void> {
    const directApply = Boolean(opts?.directApply);
    const freshState = this.store.getState();
    const freshTask = freshState.tasks.find((t) => t.id === taskId);
    if (!freshTask) return;

    let totalAdded = 0;
    let totalAttFiles = 0;
    let totalAttNodes = 0;
    let totalReordered = 0;
    let touchedDialogs = 0;
    let lastAddedId: string | undefined;
    const touchedDirSet = new Set<string>();

    for (const sel of selections) {
      const dlgId = (sel.dialogId || '').trim();
      const freshDlg = dlgId ? freshTask.dialogs?.find((d) => d.id === dlgId) : undefined;
      const cached = dlgId ? cachedByDialogId.get(dlgId) : undefined;
      if (!freshDlg || !cached) continue;
      const wasArchived = Boolean(freshDlg.archived);
      const syncRes = this.applyDialogPromptSyncMutations(freshTask, freshDlg, cached.candidates, {
        addTurnIndices: Array.isArray(sel.addTurnIndices) ? sel.addTurnIndices : [],
        overwriteTurnIndices: [],
        syncAttachmentTurnIndices: Array.isArray(sel.syncAttachmentTurnIndices) ? sel.syncAttachmentTurnIndices : [],
        reorderExisting: Boolean(sel.reorderExisting)
      });
      if (wasArchived) freshDlg.archived = true;
      if (syncRes.addedCount === 0 && syncRes.syncedAttachmentCount === 0 && !syncRes.reordered) continue;
      touchedDialogs += 1;
      totalAdded += syncRes.addedCount;
      totalAttFiles += syncRes.syncedAttachmentCount;
      totalAttNodes += syncRes.syncedAttachmentNodesCount;
      if (syncRes.reordered) totalReordered += 1;
      if (syncRes.lastAddedId) lastAddedId = syncRes.lastAddedId;
      for (const dir of syncRes.touchedDirs) touchedDirSet.add(dir);
    }

    if (touchedDialogs === 0) {
      if (directApply) {
        void webview.postMessage({
          type: 'toastMessage',
          text: '✓ 待补录对话均已与原记录一致'
        });
      }
      return;
    }

    this.refreshDetailResourceRoots(Array.from(touchedDirSet));
    freshTask.updatedAt = Date.now();
    this.lastSourceId = undefined;
    await this.store.setState(freshState);
    if (lastAddedId) {
      this.selectedNodeId = lastAddedId;
      this.broadcastSelection();
    }

    const parts: string[] = [];
    if (directApply) {
      if (totalAdded > 0) parts.push(`新增 ${totalAdded} 轮记录`);
      if (totalAttFiles > 0) parts.push(`${totalAttFiles} 个附件`);
      if (totalReordered > 0) parts.push(`校准 ${totalReordered} 个对话顺序`);
      const detail = parts.length > 0 ? `（${parts.join('、')}）` : '';
      void webview.postMessage({
        type: 'toastMessage',
        text: `✓ 已一键补录 ${touchedDialogs} 个对话${detail}`
      });
      return;
    }

    if (totalAdded > 0) parts.push(`补录 ${totalAdded} 条指令`);
    if (totalAttFiles > 0) parts.push(`为 ${totalAttNodes} 条指令补齐 ${totalAttFiles} 个附件`);
    if (totalReordered > 0) parts.push(`校准 ${totalReordered} 个 Session 顺序`);
    void webview.postMessage({
      type: 'toastMessage',
      text: `⬇ 已批量更新 ${touchedDialogs} 个 Session：${parts.join('、')}`
    });
  }

  protected getDialogUnsyncedPromptCountFast(dlg: PlanDialog, dlgNodes: PlanNode[]): number {
    if (!dlg || resolveGroupKind(dlg) === 'topic') return 0;
    let resolvedLogPath = resolveUserFilePath(dlg.logFilePath || '');
    let resolvedAiTool = (dlg.aiTool || '').trim();
    const sid = (dlg.sessionId || '').trim();
    const nowMs = Date.now();
    if ((!resolvedLogPath || !fs.existsSync(resolvedLogPath)) && sid) {
      const cacheKey = `${resolvedAiTool}|${sid}`;
      const cached = this.resolvedLogPathCache.get(cacheKey);
      if (cached && nowMs - cached.checkedAt < 60_000 && (!cached.filePath || fs.existsSync(cached.filePath))) {
        if (cached.filePath) {
          resolvedLogPath = cached.filePath;
          if (!resolvedAiTool) resolvedAiTool = cached.matchedTool;
        }
      } else {
        const hit = findLocalDialogLogFile(sid, resolvedAiTool, os.homedir(), true);
        this.resolvedLogPathCache.set(cacheKey, {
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
    if (!resolvedLogPath || !fs.existsSync(resolvedLogPath)) return 0;
    try {
      const parsed = parseDialogLogFileCached(resolvedLogPath, resolvedAiTool || undefined);
      const extracted = extractSyncableUserPromptsFromLog(
        parsed,
        dlgNodes.map((n) => ({ id: n.id, promptText: n.promptText || '' }))
      );
      return extracted.filter((x) => !x.alreadyExists).length;
    } catch {
      return 0;
    }
  }

  protected isOutlinePlanFreshForDialog(
    plan: SessionOutlinePlan | undefined,
    finishedAt: number | undefined,
    task: PlannerTask,
    dlg: PlanDialog,
    unsyncedPromptCount: number,
    requireFullCoverage = false
  ): boolean {
    if (!plan || unsyncedPromptCount > 0) return false;
    const orderedAll = getDialogNodesInSidebarOrder(task, dlg.id);
    const organizableNodes = getOrganizableDialogNodes(orderedAll);
    const planIds = new Set(
      (plan.nodes || [])
        .filter((n) => n && n.nodeId && (!requireFullCoverage || n.aiCovered !== false))
        .map((n) => n.nodeId)
    );
    if (organizableNodes.some((n) => !planIds.has(n.id))) return false;
    if (
      typeof finishedAt === 'number' &&
      finishedAt > 0 &&
      orderedAll.some((n) => !planIds.has(n.id) && (n.updatedAt || 0) > finishedAt)
    ) {
      return false;
    }
    return true;
  }

  protected isReadyOutlinePlanFresh(
    rec: AiActivityJobRecord | undefined,
    task: PlannerTask,
    dlg: PlanDialog,
    unsyncedPromptCount: number
  ): boolean {
    if (!rec || rec.status !== 'ready' || !rec.outlinePlan) return false;
    return this.isOutlinePlanFreshForDialog(rec.outlinePlan, rec.finishedAt, task, dlg, unsyncedPromptCount);
  }

  protected async archiveSessionDialogsWithGuard(webview: WebviewLike, msg: WebviewMessage): Promise<void> {
    this.ensureAiJobsLoaded();
    const taskId = (msg.taskId || '').trim();
    const dialogIds = Array.from(
      new Set((msg.dialogIds || []).map((id) => String(id || '').trim()).filter(Boolean))
    );
    if (!taskId || dialogIds.length === 0) return;
    const current = this.store.getState();
    const task = current.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const intent: NonNullable<WebviewMessage['archiveIntent']> =
      msg.archiveIntent || (dialogIds.length === 1 ? 'single' : 'batch-client');
    const isBatch = intent === 'batch-client';
    const targets: PlanDialog[] = [];
    for (const id of dialogIds) {
      const dlg = task.dialogs?.find((d) => d && d.id === id);
      if (dlg && !dlg.archived) targets.push(dlg);
    }
    if (targets.length === 0) return;

    const eligible: PlanDialog[] = [];
    const inProgress: Array<{ dlg: PlanDialog; rec: AiActivityJobRecord }> = [];
    const unorganized: Array<{
      dlg: PlanDialog;
      nodeCount: number;
      unsyncedPromptCount: number;
      wasPreviouslyOrganized: boolean;
      addedNodeCount: number;
    }> = [];
    for (const dlg of targets) {
      const jobKey = this.getAiJobKey('outline', task.id, dlg.id);
      const existingJob = this.aiJobs.get(jobKey);
      if (existingJob && (existingJob.status === 'running' || existingJob.status === 'queued')) {
        inProgress.push({ dlg, rec: existingJob });
        continue;
      }
      const dlgNodesAll = (task.nodes || []).filter((n) => n && n.dialogId === dlg.id);
      const dlgNodes = getOrganizableDialogNodes(dlgNodesAll);
      const nodeCount = dlgNodes.length;
      const nodeIds = dlgNodes.map((n) => n.id);
      const sectionedNodeIds = this.getDialogSectionedNodeIds(task, dlg, dlgNodes);
      const unsyncedPromptCount = this.getDialogUnsyncedPromptCountFast(dlg, dlgNodesAll);
      if (isUnorganizedSessionDialog(dlg, nodeCount, { nodeIds, sectionedNodeIds, unsyncedPromptCount })) {
        const wasPrev = wasSessionPreviouslyOrganized(dlg);
        const baseCount =
          typeof dlg.outlineNodeCount === 'number' && dlg.outlineNodeCount >= 0
            ? dlg.outlineNodeCount
            : nodeCount;
        const addedNodeCount = wasPrev ? Math.max(0, nodeCount - baseCount) : 0;
        unorganized.push({
          dlg,
          nodeCount,
          unsyncedPromptCount,
          wasPreviouslyOrganized: wasPrev,
          addedNodeCount
        });
      } else {
        eligible.push(dlg);
      }
    }

    let archivedCount = 0;
    if (eligible.length > 0) {
      const archivedIds = new Set(eligible.map((d) => d.id));
      const archivedNowMs = Date.now();
      for (const dlg of task.dialogs || []) {
        if (dlg && archivedIds.has(dlg.id)) {
          dlg.archived = true;
          dlg.archivedAt = archivedNowMs;
        }
      }
      task.updatedAt = Date.now();
      let selectionChanged = false;
      if (msg.archiveSource === 'sidebar' && this.selectedNodeId) {
        const selNode = (task.nodes || []).find((n) => n && n.id === this.selectedNodeId);
        if (selNode && selNode.dialogId && archivedIds.has(selNode.dialogId)) {
          this.selectedNodeId = pickPreferredDefaultNodeId(task);
          selectionChanged = true;
        }
      }
      this.lastSourceId = undefined;
      await this.store.setState(current);
      if (selectionChanged) this.broadcastSelection();
      archivedCount = eligible.length;
      const appliedMsg = {
        type: 'archiveSessionsApplied',
        taskId: task.id,
        archivedIds: Array.from(archivedIds)
      };
      for (const wv of this.targets.values()) {
        void wv.postMessage(appliedMsg);
      }
    }

    if (inProgress.length > 0) {
      for (const item of inProgress) {
        item.rec.autoArchiveOnComplete = true;
        item.rec.kindLabel = 'Session 整理并归档';
      }
      this.persistAiJobs();
      this.broadcastAiJobs();
      const text =
        inProgress.length === 1
          ? '⏳ 该对话正在后台 Session 整理中，完成后将自动归档'
          : `⏳ 有 ${inProgress.length} 个对话正在后台 Session 整理中，完成后将自动归档`;
      void webview.postMessage({ type: 'toastMessage', text });
    }

    const hasUnorganized = unorganized.length > 0;
    if (archivedCount > 0 && !hasUnorganized) {
      const successText =
        intent === 'batch-client'
          ? `🗂 已将 ${archivedCount} 个原 AI 已归档对话收进底部`
          : intent === 'sync-client'
            ? `📦 已同步归档「${getDialogDisplayLabel(eligible[0])}」`
            : `📦 已归档「${getDialogDisplayLabel(eligible[0])}」`;
      void webview.postMessage({ type: 'toastMessage', text: successText });
    }
    if (!hasUnorganized) return;

    if (!isBatch) {
      const item = unorganized[0];
      const label = getDialogDisplayLabel(item.dlg);
      let promptText: string;
      if (item.wasPreviouslyOrganized) {
        const totalNew = item.addedNodeCount + item.unsyncedPromptCount;
        if (item.unsyncedPromptCount > 0 && item.addedNodeCount === 0) {
          promptText = `「${label}」整理后原对话又新增了 ${item.unsyncedPromptCount} 轮需求指令，不再视为已整理，不能直接归档。\n\n是否现在自动补录并重新进行 Session 整理后归档？`;
        } else if (totalNew > 0) {
          const unsyncedSuffix = item.unsyncedPromptCount > 0 ? `（含原对话未补录 ${item.unsyncedPromptCount} 轮）` : '';
          promptText = `「${label}」整理后又新增了 ${totalNew} 轮需求指令${unsyncedSuffix}，不再视为已整理，不能直接归档。\n\n是否现在重新进行 Session 整理并自动归档？`;
        } else {
          promptText = `「${label}」整理后有新增需求指令，不再视为已整理，不能直接归档。\n\n是否现在重新进行 Session 整理并自动归档？`;
        }
      } else {
        const totalRounds = item.nodeCount + item.unsyncedPromptCount;
        promptText = `「${label}」共有 ${totalRounds} 轮记录，尚未整理，不能直接归档。\n\n是否现在进行 Session 整理并自动归档？`;
      }
      const choice = await this.host.showConfirmModal(promptText, ['立即整理并归档', '暂不归档']);
      if (choice === '立即整理并归档') {
        const jobKey = this.getAiJobKey('outline', task.id, item.dlg.id);
        const existingJob = this.aiJobs.get(jobKey);
        const hasReadyPlan = this.isReadyOutlinePlanFresh(existingJob, task, item.dlg, item.unsyncedPromptCount);
        const preferredEng = this.getPreferredAnalysisEngine();
        const effectiveEng: AnalysisEngineId = preferredEng === 'auto' ? 'claude' : preferredEng;
        const mockJson = process.env.ACP_MOCK_OUTLINE_JSON || '';
        const cli = mockJson ? undefined : resolveAvailableAnalysisCli(effectiveEng, os.homedir(), process.env.PATH || '');
        if (hasReadyPlan || mockJson || cli) {
          await this.batchArchiveSelectedSessions(webview, {
            type: 'batchArchiveSelectedSessions',
            taskId: task.id,
            dialogIds: [item.dlg.id]
          });
        } else {
          await this.handleMessage(webview, {
            type: 'autoOrganizeSessionOutline',
            taskId: task.id,
            dialogId: item.dlg.id,
            sessionId: item.dlg.sessionId || '',
            aiTool: item.dlg.aiTool || '',
            filePath: item.dlg.logFilePath || ''
          });
        }
      }
      return;
    }

    const unorganizedCount = unorganized.length;
    const promptText =
      archivedCount > 0
        ? `已归档 ${archivedCount} 个对话；另有 ${unorganizedCount} 个对话尚未整理，未能归档。\n\n是否现在为这 ${unorganizedCount} 个对话进行 Session 整理并自动归档？`
        : `这 ${unorganizedCount} 个对话尚未整理，不能直接归档。\n\n是否现在批量进行 Session 整理并自动归档？`;
    const buttons = archivedCount > 0 ? ['立即整理并归档', '暂不处理'] : ['立即整理并归档', '暂不归档'];
    const choice = await this.host.showConfirmModal(promptText, buttons);
    if (choice === '立即整理并归档') {
      await this.batchArchiveSelectedSessions(webview, {
        type: 'batchArchiveSelectedSessions',
        taskId: task.id,
        dialogIds: unorganized.map((item) => item.dlg.id)
      });
    }
  }

  protected async batchArchiveSelectedSessions(webview: WebviewLike, msg: WebviewMessage): Promise<void> {
    this.ensureAiJobsLoaded();
    const taskId = (msg.taskId || '').trim();
    const dialogIds = Array.from(
      new Set((msg.dialogIds || []).map((id) => String(id || '').trim()).filter(Boolean))
    );
    if (!taskId || dialogIds.length === 0) return;
    const current = this.store.getState();
    const task = current.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const targets: PlanDialog[] = [];
    for (const id of dialogIds) {
      const dlg = task.dialogs?.find((d) => d && d.id === id);
      if (dlg && resolveGroupKind(dlg) !== 'topic' && !dlg.archived) {
        targets.push(dlg);
      }
    }
    if (targets.length === 0) {
      void webview.postMessage({ type: 'toastMessage', text: '所选对话均已归档，无需重复操作' });
      return;
    }

    const immediateArchive: PlanDialog[] = [];
    const applyReadyAndArchive: Array<{ dlg: PlanDialog; rec: AiActivityJobRecord }> = [];
    const attachInProgress: Array<{ dlg: PlanDialog; rec: AiActivityJobRecord }> = [];
    const needAutoOutline: Array<{ dlg: PlanDialog; label: string }> = [];

    for (const dlg of targets) {
      const jobKey = this.getAiJobKey('outline', task.id, dlg.id);
      const existingJob = this.aiJobs.get(jobKey);
      if (existingJob && (existingJob.status === 'running' || existingJob.status === 'queued')) {
        attachInProgress.push({ dlg, rec: existingJob });
        continue;
      }
      const dlgNodesAll = (task.nodes || []).filter((n) => n && n.dialogId === dlg.id);
      const dlgNodes = getOrganizableDialogNodes(dlgNodesAll);
      const nodeCount = dlgNodes.length;
      const nodeIds = dlgNodes.map((n) => n.id);
      const sectionedNodeIds = this.getDialogSectionedNodeIds(task, dlg, dlgNodes);
      const unsyncedPromptCount = this.getDialogUnsyncedPromptCountFast(dlg, dlgNodesAll);
      if (!isUnorganizedSessionDialog(dlg, nodeCount, { nodeIds, sectionedNodeIds, unsyncedPromptCount })) {
        immediateArchive.push(dlg);
        continue;
      }
      if (this.isReadyOutlinePlanFresh(existingJob, task, dlg, unsyncedPromptCount)) {
        applyReadyAndArchive.push({ dlg, rec: existingJob! });
        continue;
      }
      needAutoOutline.push({ dlg, label: getDialogDisplayLabel(dlg) });
    }

    const immediateArchivedIds = new Set<string>();
    const appliedReadyJobKeys: string[] = [];

    for (const item of applyReadyAndArchive) {
      const plan = item.rec.outlinePlan!;
      const hasExistingSections = Boolean(item.dlg.sections && item.dlg.sections.length > 0);
      const applyRes = this.applyOutlinePlanToDialog(task, item.dlg, plan, {
        applyTitles: true,
        applySections: plan.sections.length > 0 || hasExistingSections,
        applyIndent: plan.nodes.length >= 2,
        applyDialogTitle: Boolean(plan.summary)
      });
      if (!applyRes.applied) continue;
      item.dlg.archived = true;
      item.dlg.archivedAt = Date.now();
      immediateArchivedIds.add(item.dlg.id);
      appliedReadyJobKeys.push(item.rec.jobKey);
    }

    for (const dlg of immediateArchive) {
      dlg.archived = true;
      dlg.archivedAt = Date.now();
      immediateArchivedIds.add(dlg.id);
    }

    if (immediateArchivedIds.size > 0) {
      task.updatedAt = Date.now();
      let selectionChanged = false;
      if (this.selectedNodeId) {
        const selNode = (task.nodes || []).find((n) => n && n.id === this.selectedNodeId);
        if (selNode && selNode.dialogId && immediateArchivedIds.has(selNode.dialogId)) {
          this.selectedNodeId = pickPreferredDefaultNodeId(task);
          selectionChanged = true;
        }
      }
      this.lastSourceId = undefined;
      await this.store.setState(current);
      if (selectionChanged) this.broadcastSelection();
      const appliedMsg = {
        type: 'archiveSessionsApplied',
        taskId: task.id,
        archivedIds: Array.from(immediateArchivedIds)
      };
      for (const wv of this.targets.values()) {
        void wv.postMessage(appliedMsg);
      }
    }

    let aiJobsMutated = false;
    for (const key of appliedReadyJobKeys) {
      this.aiJobs.delete(key);
      this.clipboardReadyJobKeys.delete(key);
      aiJobsMutated = true;
    }
    for (const item of attachInProgress) {
      item.rec.autoArchiveOnComplete = true;
      item.rec.kindLabel = 'Session 整理并归档';
      aiJobsMutated = true;
    }

    const immediateCount = immediateArchivedIds.size;
    const attachCount = attachInProgress.length;

    if (needAutoOutline.length === 0) {
      if (aiJobsMutated) {
        this.persistAiJobs();
        this.broadcastAiJobs();
      }
      const readyAppliedNote = applyReadyAndArchive.length > 0 ? `（含 ${applyReadyAndArchive.length} 个已自动应用整理）` : '';
      if (immediateCount > 0 && attachCount > 0) {
        void webview.postMessage({
          type: 'toastMessage',
          text: `📦 已归档 ${immediateCount} 个对话${readyAppliedNote}；另有 ${attachCount} 个正在后台 Session 整理，完成后将自动归档`
        });
      } else if (immediateCount > 0) {
        void webview.postMessage({
          type: 'toastMessage',
          text: `📦 已一键归档 ${immediateCount} 个对话${readyAppliedNote}`
        });
      } else if (attachCount > 0) {
        void webview.postMessage({
          type: 'toastMessage',
          text: `⏳ 所选 ${attachCount} 个对话正在后台 Session 整理，完成后将自动归档`
        });
      }
      return;
    }

    const preferredEng = this.getPreferredAnalysisEngine();
    const effectiveEng: AnalysisEngineId = preferredEng === 'auto' ? 'claude' : preferredEng;
    const mockJson = process.env.ACP_MOCK_OUTLINE_JSON || '';
    const cli = mockJson ? undefined : resolveAvailableAnalysisCli(effectiveEng, os.homedir(), process.env.PATH || '');
    if (!mockJson && !cli) {
      if (aiJobsMutated) {
        this.persistAiJobs();
        this.broadcastAiJobs();
      }
      const errText =
        immediateCount > 0
          ? `📦 已归档 ${immediateCount} 个对话；其余 ${needAutoOutline.length} 个未整理对话因未检测到本机 Claude Code CLI 暂未归档，请安装 Claude Code CLI 或完成 Session 整理后再归档`
          : `无法整理并归档：未检测到本机可用的 Claude Code CLI，请先安装 Claude Code CLI 或完成 Session 整理后再归档`;
      void webview.postMessage({ type: 'toastMessage', text: errText });
      return;
    }

    const engineLabel = mockJson ? 'AI 助手' : (cli?.label || 'Claude Code');
    const baseTime = Date.now();
    const batchId = needAutoOutline.length > 1 ? `archive-batch-${baseTime}` : undefined;
    if (batchId) {
      this.outlineBatchStats.set(batchId, {
        total: needAutoOutline.length,
        readyCount: 0,
        errorCount: 0,
        archivedCount: 0,
        autoArchiveMode: true
      });
    }

    needAutoOutline.forEach((item, idx) => {
      const jobKey = this.getAiJobKey('outline', task.id, item.dlg.id);
      this.aiJobs.set(jobKey, {
        jobKey,
        kind: 'outline',
        taskId: task.id,
        dialogId: item.dlg.id,
        title: item.label,
        kindLabel: 'Session 整理并归档',
        status: 'queued',
        engineLabel,
        targetAiTool: item.dlg.aiTool || undefined,
        startedAt: baseTime,
        queuedAt: baseTime + idx,
        autoArchiveOnComplete: true,
        ...(batchId ? { batchId } : {})
      });
      this.clipboardReadyJobKeys.delete(jobKey);
    });

    this.persistAiJobs();
    this.broadcastAiJobs();

    const totalQueued = needAutoOutline.length + attachCount;
    const readyAppliedNote = applyReadyAndArchive.length > 0 ? `（含 ${applyReadyAndArchive.length} 个已应用整理）` : '';
    const startText =
      immediateCount > 0
        ? `📦 已归档 ${immediateCount} 个对话${readyAppliedNote}；另有 ${totalQueued} 个未整理对话正在后台 Session 整理，完成后将自动归档`
        : `⏳ 已为 ${totalQueued} 个未整理对话启动后台 Session 整理，完成后将自动归档`;
    void webview.postMessage({ type: 'toastMessage', text: startText });

    this.pumpOutlineJobQueue(webview);
  }

  protected async runBatchAutoOutlineFlow(
    webview: WebviewLike,
    taskId: string,
    dialogIds: string[]
  ): Promise<void> {
    this.ensureAiJobsLoaded();
    const current = this.store.getState();
    const targetTask = current.tasks.find((t) => t.id === taskId);
    if (!targetTask) return;

    const preferredEng = this.getPreferredAnalysisEngine();
    const effectiveEng: AnalysisEngineId = preferredEng === 'auto' ? 'claude' : preferredEng;
    const mockJson = process.env.ACP_MOCK_OUTLINE_JSON || '';
    const cli = mockJson ? undefined : resolveAvailableAnalysisCli(effectiveEng, os.homedir(), process.env.PATH || '');
    if (!mockJson && !cli) {
      void webview.postMessage({
        type: 'toastMessage',
        text: '批量 Session 整理需要本机已安装可用的 Claude Code CLI'
      });
      return;
    }

    const uniqueIds = Array.from(new Set(dialogIds.map((id) => (id || '').trim()).filter(Boolean)));
    const eligible: Array<{ dlg: PlanDialog; label: string }> = [];
    let skippedActiveCount = 0;
    let skippedEmptyCount = 0;

    for (const dlgId of uniqueIds) {
      const dlg = targetTask.dialogs?.find((d) => d.id === dlgId);
      if (!dlg || resolveGroupKind(dlg) === 'topic') continue;
      const jobKey = this.getAiJobKey('outline', targetTask.id, dlg.id);
      const existingJob = this.aiJobs.get(jobKey);
      if (existingJob && (existingJob.status === 'running' || existingJob.status === 'queued')) {
        skippedActiveCount += 1;
        continue;
      }
      const nodeCount = (targetTask.nodes || []).filter((n) => n && n.dialogId === dlg.id).length;
      const rawLogPath = resolveUserFilePath(dlg.logFilePath || '');
      const hasLogFile =
        Boolean(rawLogPath && fs.existsSync(rawLogPath)) ||
        Boolean(dlg.sessionId && findLocalDialogLogFile(dlg.sessionId, dlg.aiTool, os.homedir(), true));
      if (nodeCount === 0 && !hasLogFile) {
        skippedEmptyCount += 1;
        continue;
      }
      eligible.push({ dlg, label: getDialogDisplayLabel(dlg) });
    }

    if (eligible.length === 0) {
      const reason =
        skippedActiveCount > 0
          ? `所选 Session 已在队列或整理中（共 ${skippedActiveCount} 个）`
          : '所选 Session 均无可整理的指令或原文件记录';
      void webview.postMessage({ type: 'toastMessage', text: reason });
      return;
    }

    const engineLabel = mockJson ? 'AI 助手' : (cli?.label || 'Claude Code');
    const baseTime = Date.now();
    const batchId = eligible.length > 1 ? `batch-${baseTime}` : undefined;
    if (batchId) {
      this.outlineBatchStats.set(batchId, { total: eligible.length, readyCount: 0, errorCount: 0 });
    }

    eligible.forEach((item, idx) => {
      const jobKey = this.getAiJobKey('outline', targetTask.id, item.dlg.id);
      this.aiJobs.set(jobKey, {
        jobKey,
        kind: 'outline',
        taskId: targetTask.id,
        dialogId: item.dlg.id,
        title: item.label,
        kindLabel: this.getAiKindLabel('outline'),
        status: 'queued',
        engineLabel,
        targetAiTool: item.dlg.aiTool || undefined,
        startedAt: baseTime,
        queuedAt: baseTime + idx,
        ...(batchId ? { batchId } : {})
      });
      this.clipboardReadyJobKeys.delete(jobKey);
    });

    this.persistAiJobs();
    this.broadcastAiJobs();

    const skippedBits: string[] = [];
    if (skippedActiveCount > 0) skippedBits.push(`跳过 ${skippedActiveCount} 个已在运行`);
    if (skippedEmptyCount > 0) skippedBits.push(`跳过 ${skippedEmptyCount} 个空对话`);
    const skippedNote = skippedBits.length > 0 ? `（已${skippedBits.join('、')}）` : '';

    void webview.postMessage({
      type: 'toastMessage',
      text: `⏳ 已开始后台排队整理（共 ${eligible.length} 个对话），整理期间可继续其他操作${skippedNote}`
    });

    this.pumpOutlineJobQueue(webview);
  }
}
