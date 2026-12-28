import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PlannerTask } from './storeTypes';

/**
 * 外部软件（如 AI 库炼金台）请求「定位到某个 Session」的轻量交接文件。
 * 约定：对方写入 ~/.ai-collab-planner/open-request.json，本软件读到后立即删除（一次性消费）。
 */
export interface OpenRequest {
  /** 对方列表里的对话编号（可带 agy:/claude:/codex: 前缀） */
  sessionId?: string;
  /** 本地原始对话文件路径（编号对不上时的兜底匹配） */
  logFilePath?: string;
  /** 对话所属项目文件夹（对话尚未录入时，用来定位到对应主题） */
  projectDir?: string;
  /** 写入时间（毫秒），过旧的请求会被忽略，避免下次启动时误跳转 */
  requestedAt: number;
}

export type OpenTarget =
  | { kind: 'dialog'; taskId: string; dialogId: string }
  | { kind: 'project'; taskId: string }
  | { kind: 'none' };

export const OPEN_REQUEST_FILE_NAME = 'open-request.json';
export const OPEN_REQUEST_MAX_AGE_MS = 2 * 60 * 1000;

export function getOpenRequestDir(homeDir = os.homedir()): string {
  return path.join(homeDir, '.ai-collab-planner');
}

export function getOpenRequestPath(homeDir = os.homedir()): string {
  return path.join(getOpenRequestDir(homeDir), OPEN_REQUEST_FILE_NAME);
}

function normalizeSessionId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/^(?:agy|claude|codex|custom):/i, '')
    .replace(/^#/, '')
    .trim()
    .toLowerCase();
}

function normalizePath(raw: unknown): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  return path.resolve(text).replace(/[\\/]+$/, '');
}

/** 读取并消费请求文件（无论是否有效都会删除，保证只响应一次）。 */
export function consumeOpenRequest(filePath: string, nowMs = Date.now()): OpenRequest | null {
  let text = '';
  try {
    if (!fs.existsSync(filePath)) return null;
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
  try {
    fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    const requestedAt = typeof raw.requestedAt === 'number' ? raw.requestedAt : 0;
    if (!requestedAt || nowMs - requestedAt > OPEN_REQUEST_MAX_AGE_MS) return null;
    const sessionId = typeof raw.sessionId === 'string' ? raw.sessionId.trim() : '';
    const logFilePath = typeof raw.logFilePath === 'string' ? raw.logFilePath.trim() : '';
    const projectDir = typeof raw.projectDir === 'string' ? raw.projectDir.trim() : '';
    if (!sessionId && !logFilePath && !projectDir) return null;
    return {
      ...(sessionId ? { sessionId } : {}),
      ...(logFilePath ? { logFilePath } : {}),
      ...(projectDir ? { projectDir } : {}),
      requestedAt
    };
  } catch {
    return null;
  }
}

/** 在全部主题里找到请求对应的 Session；找不到时退而求其次定位到同项目主题。 */
export function resolveOpenTarget(tasks: PlannerTask[], req: OpenRequest): OpenTarget {
  const wantedSid = normalizeSessionId(req.sessionId);
  const wantedLog = normalizePath(req.logFilePath);

  type Hit = { taskId: string; dialogId: string; score: number };
  let best: Hit | null = null;
  if (wantedSid || wantedLog) {
    for (const task of tasks) {
      for (const dlg of task.dialogs || []) {
        if (dlg.kind === 'topic') continue;
        const sidHit = Boolean(wantedSid) && normalizeSessionId(dlg.sessionId) === wantedSid;
        const logHit = Boolean(wantedLog) && normalizePath(dlg.logFilePath) === wantedLog;
        if (!sidHit && !logHit) continue;
        const score = (sidHit ? 4 : 0) + (logHit ? 2 : 0) + (task.archived ? 0 : 1) + (dlg.archived ? 0 : 1);
        if (!best || score > best.score) {
          best = { taskId: task.id, dialogId: dlg.id, score };
        }
      }
    }
  }
  if (best) return { kind: 'dialog', taskId: best.taskId, dialogId: best.dialogId };

  const wantedDir = normalizePath(req.projectDir);
  if (wantedDir) {
    let bestTask: { taskId: string; score: number } | null = null;
    for (const task of tasks) {
      const dirs = [task.projectPath, ...(task.projectLinks || []).map((l) => l.path)]
        .map((p) => normalizePath(p))
        .filter(Boolean);
      const exact = dirs.some((d) => d === wantedDir);
      const nested = dirs.some((d) => wantedDir.startsWith(d + path.sep) || d.startsWith(wantedDir + path.sep));
      if (!exact && !nested) continue;
      const score = (exact ? 2 : 0) + (task.archived ? 0 : 1);
      if (!bestTask || score > bestTask.score) bestTask = { taskId: task.id, score };
    }
    if (bestTask) return { kind: 'project', taskId: bestTask.taskId };
  }
  return { kind: 'none' };
}
