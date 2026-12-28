import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export type LocalDialogLogTool = 'Antigravity' | 'Claude Code' | 'Codex';

export interface LocalDialogLogMatch {
  filePath: string;
  matchedTool: LocalDialogLogTool;
}

function isReadableFileSafe(filePath: string): boolean {
  try {
    return Boolean(filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile());
  } catch {
    return false;
  }
}

function probeAntigravityLog(sid: string, homeDir: string): string | undefined {
  const brainRoot = path.join(homeDir, '.gemini', 'antigravity', 'brain');
  const tryFolder = (folderName: string): string | undefined => {
    const logsDir = path.join(brainRoot, folderName, '.system_generated', 'logs');
    for (const name of ['transcript.jsonl', 'transcript_full.jsonl']) {
      const candidate = path.join(logsDir, name);
      if (isReadableFileSafe(candidate)) return candidate;
    }
    return undefined;
  };
  const exact = tryFolder(sid);
  if (exact) return exact;
  const cleanSid = sid.replace(/^#/, '').trim().toLowerCase();
  if (cleanSid.length >= 6 && fs.existsSync(brainRoot)) {
    try {
      const entries = fs.readdirSync(brainRoot, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        if (ent.name.toLowerCase().startsWith(cleanSid)) {
          const hit = tryFolder(ent.name);
          if (hit) return hit;
        }
      }
    } catch {
      // ignore scan failures
    }
  }
  return undefined;
}

function probeClaudeCodeLog(sid: string, homeDir: string): string | undefined {
  const root = path.join(homeDir, '.claude', 'projects');
  if (!fs.existsSync(root)) return undefined;
  const targetName = `${sid}.jsonl`;
  const direct = path.join(root, targetName);
  if (isReadableFileSafe(direct)) return direct;
  try {
    const entries = fs.readdirSync(root, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
      const candidate = path.join(root, ent.name, targetName);
      if (isReadableFileSafe(candidate)) return candidate;
    }
  } catch {
    // ignore read failures
  }
  return undefined;
}

function findCodexMatchInTree(dirPath: string, sid: string, maxDepth: number): { exact?: string; fuzzy?: string } {
  if (maxDepth < 0 || !fs.existsSync(dirPath)) return {};
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return {};
  }
  entries.sort((a, b) => b.name.localeCompare(a.name));
  let fuzzyHit: string | undefined;
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    if (ent.isDirectory()) {
      const sub = findCodexMatchInTree(full, sid, maxDepth - 1);
      if (sub.exact) return sub;
      if (!fuzzyHit && sub.fuzzy) fuzzyHit = sub.fuzzy;
      continue;
    }
    if (!ent.isFile() || !ent.name.endsWith('.jsonl')) continue;
    if (ent.name === `${sid}.jsonl` || ent.name.endsWith(`-${sid}.jsonl`) || ent.name.endsWith(`_${sid}.jsonl`)) {
      return { exact: full };
    }
    if (!fuzzyHit && ent.name.includes(sid)) {
      fuzzyHit = full;
    }
  }
  return { fuzzy: fuzzyHit };
}

function probeCodexLog(sid: string, homeDir: string): string | undefined {
  const codexRoot = path.join(homeDir, '.codex');
  for (const sub of ['sessions', 'archived_sessions']) {
    const dir = path.join(codexRoot, sub);
    const res = findCodexMatchInTree(dir, sid, 4);
    const hit = res.exact || res.fuzzy;
    if (hit && isReadableFileSafe(hit)) return hit;
  }
  return undefined;
}

export function findLocalDialogLogFile(
  sessionId: string,
  aiTool?: string,
  homeDir = os.homedir(),
  allowFallback = true
): LocalDialogLogMatch | undefined {
  const sid = (sessionId || '').trim();
  if (!sid || sid.length < 6 || sid.includes('/') || sid.includes('\\') || sid.includes('..')) {
    return undefined;
  }

  const toolLower = (aiTool || '').trim().toLowerCase();
  const allOrder: LocalDialogLogTool[] = ['Antigravity', 'Claude Code', 'Codex'];
  let primary: LocalDialogLogTool | undefined;
  if (toolLower.includes('antigravity')) primary = 'Antigravity';
  else if (toolLower.includes('claude')) primary = 'Claude Code';
  else if (toolLower.includes('codex')) primary = 'Codex';

  const order: LocalDialogLogTool[] = primary
    ? (allowFallback ? [primary, ...allOrder.filter((t) => t !== primary)] : [primary])
    : (!toolLower || allowFallback ? allOrder : []);

  for (const candidateTool of order) {
    const hit =
      candidateTool === 'Antigravity'
        ? probeAntigravityLog(sid, homeDir)
        : candidateTool === 'Claude Code'
          ? probeClaudeCodeLog(sid, homeDir)
          : probeCodexLog(sid, homeDir);
    if (hit) {
      return { filePath: hit, matchedTool: candidateTool };
    }
  }
  return undefined;
}
