import {
  AiActivityJobKind,
  AiActivityJobRecord,
  AiActivityJobSummary,
  SessionOutlineJobSummary
} from './dialogLogReader';

export function buildAiJobKey(
  kind: AiActivityJobKind,
  taskId: string,
  targetId: string,
  extra?: string
): string {
  return extra ? `${kind}::${taskId}::${targetId}::${extra}` : `${kind}::${taskId}::${targetId}`;
}

export function getAiKindLabel(kind: AiActivityJobKind): string {
  if (kind === 'outline') return 'Session 整理';
  return '写作把关分析';
}

export function toAiJobSummary(
  rec: AiActivityJobRecord,
  clipboardReadyJobKeys: ReadonlySet<string>
): AiActivityJobSummary {
  return {
    jobKey: rec.jobKey,
    kind: rec.kind,
    taskId: rec.taskId,
    ...(rec.dialogId ? { dialogId: rec.dialogId } : {}),
    ...(rec.nodeId ? { nodeId: rec.nodeId } : {}),
    title: rec.title,
    kindLabel: rec.kindLabel,
    status: rec.status,
    engineLabel: rec.engineLabel,
    ...(rec.targetAiTool ? { targetAiTool: rec.targetAiTool } : {}),
    ...(rec.usedLogContext !== undefined ? { usedLogContext: rec.usedLogContext } : {}),
    startedAt: rec.startedAt,
    ...(rec.finishedAt ? { finishedAt: rec.finishedAt } : {}),
    canAbort: Boolean((rec.status === 'running' && rec.runId) || rec.status === 'queued'),
    ...(rec.batchId ? { batchId: rec.batchId } : {}),
    ...(rec.errorMessage ? { errorMessage: rec.errorMessage } : {}),
    ...(rec.outlinePlan
      ? {
          sectionCount: rec.outlinePlan.sections.length,
          nodeCount: rec.outlinePlan.nodes.length,
          summary: rec.outlinePlan.summary
        }
      : {}),
    hasPromptPreview: Boolean(rec.promptPreview),
    clipboardReadyHint: rec.status === 'awaiting_paste' && clipboardReadyJobKeys.has(rec.jobKey),
    ...(rec.autoArchiveOnComplete ? { autoArchiveOnComplete: true } : {})
  };
}

export function collectPersistableAiJobs(jobs: Iterable<AiActivityJobRecord>): AiActivityJobRecord[] {
  return Array.from(jobs)
    .filter((j) => j.status === 'ready' || j.status === 'awaiting_paste' || j.status === 'error')
    .sort((a, b) => (b.finishedAt || b.startedAt) - (a.finishedAt || a.startedAt))
    .slice(0, 40);
}

export function getSortedAiJobSummaries(
  jobs: Iterable<AiActivityJobRecord>,
  clipboardReadyJobKeys: ReadonlySet<string>
): AiActivityJobSummary[] {
  const orderRank: Record<string, number> = { awaiting_paste: 0, running: 1, queued: 2, ready: 3, error: 4 };
  return Array.from(jobs)
    .sort((a, b) => {
      const aClip = a.status === 'awaiting_paste' && clipboardReadyJobKeys.has(a.jobKey) ? -1 : 0;
      const bClip = b.status === 'awaiting_paste' && clipboardReadyJobKeys.has(b.jobKey) ? -1 : 0;
      if (aClip !== bClip) return aClip - bClip;
      const dr = (orderRank[a.status] ?? 9) - (orderRank[b.status] ?? 9);
      if (dr !== 0) return dr;
      if (a.status === 'queued' && b.status === 'queued') {
        return (a.queuedAt || a.startedAt) - (b.queuedAt || b.startedAt);
      }
      return (b.finishedAt || b.startedAt) - (a.finishedAt || a.startedAt);
    })
    .map((rec) => toAiJobSummary(rec, clipboardReadyJobKeys));
}

export function toLegacyOutlineSummary(
  rec: AiActivityJobRecord,
  clipboardReadyJobKeys: ReadonlySet<string>
): SessionOutlineJobSummary {
  return {
    jobKey: rec.jobKey,
    taskId: rec.taskId,
    dialogId: rec.dialogId || '',
    dialogLabel: rec.title,
    status: rec.status,
    engineLabel: rec.engineLabel,
    usedLogContext: Boolean(rec.usedLogContext),
    startedAt: rec.startedAt,
    ...(rec.finishedAt ? { finishedAt: rec.finishedAt } : {}),
    ...(rec.errorMessage ? { errorMessage: rec.errorMessage } : {}),
    ...(rec.outlinePlan
      ? {
          sectionCount: rec.outlinePlan.sections.length,
          nodeCount: rec.outlinePlan.nodes.length,
          summary: rec.outlinePlan.summary
        }
      : {}),
    hasPromptPreview: Boolean(rec.promptPreview),
    clipboardReadyHint: rec.status === 'awaiting_paste' && clipboardReadyJobKeys.has(rec.jobKey),
    ...(rec.autoArchiveOnComplete ? { autoArchiveOnComplete: true } : {})
  };
}

export function getOutlineCompatibleSummaries(
  jobs: Iterable<AiActivityJobRecord>,
  clipboardReadyJobKeys: ReadonlySet<string>
): SessionOutlineJobSummary[] {
  return Array.from(jobs)
    .filter((r) => r.kind === 'outline' && r.dialogId)
    .map((r) => toLegacyOutlineSummary(r, clipboardReadyJobKeys));
}
