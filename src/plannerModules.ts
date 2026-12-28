import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import {
  PlanNode,
  PlannerTask,
  TopicActiveModule,
  getEffectiveTaskProjectLinks,
  getNodeActiveModuleIds,
  isModuleNoteExcludedForNode,
  splitTaskProjectLinksByRole
} from './store';
import {
  DEFAULT_CLI_ANALYSIS_TIMEOUT_MS,
  resolveAvailableAnalysisCli,
  runCliAnalysisPrompt
} from './dialogLogReader';

export const MODULE_STALE_DAYS = 30;
export const MODULE_STALE_MS = MODULE_STALE_DAYS * 24 * 60 * 60 * 1000;
export const RECENT_FILES_WINDOW_MS = 15 * 60 * 1000;
export const RECENT_FILES_LIMIT = 3;
export const RECENT_FILES_CACHE_TTL_MS = 5000;
export const MODULE_HEALTH_CACHE_TTL_MS = 5000;
export const MODULE_CONTEXT_NOTE_MAX_CHARS = 4000;
export const MODULE_SYNC_TREE_MAX_ENTRIES = 120;
export const MODULE_SYNC_DOCS_MAX_CHARS = 2400;
export const MODULE_SYNC_DIALOG_LIMIT = 12;
export const MODULE_SYNC_COMMITS_REMIND_THRESHOLD = 5;
export const MODULE_SYNC_ARCHIVED_DIALOGS_REMIND_THRESHOLD = 3;
const GIT_LOG_TIMEOUT_MS = 2000;
const GIT_QUERY_TIMEOUT_MS = 1500;
const GIT_LOG_MAX_CHARS = 1600;

const NOISE_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  'out-test',
  'coverage',
  'release',
  'tmp',
  'temp',
  'logs',
  '__pycache__',
  'target',
  'vendor'
]);

export interface ModuleHealthItem {
  total: number;
  missingPaths: string[];
  allMissing: boolean;
}

export interface TaskModulesHealth {
  checkedAt: number;
  moduleHealth: Record<string, ModuleHealthItem>;
  missingPaths: Array<{ moduleId: string; moduleName: string; path: string }>;
  newDirs: Array<{ path: string; name: string; kind: 'dir' | 'skill' }>;
  /** 距上次模块同步以来的新增提交数（仅 git 仓库且记录过同步提交时有值） */
  commitsSinceSync?: number;
  /** 上次模块同步之后归档的对话数（按对话最近活跃时间估算） */
  archivedDialogsSinceSync?: number;
  /** 主工作文件夹当前 git HEAD 短哈希（非 git 仓库或失败时缺省） */
  currentHead?: string;
  /** 仅当已有活动模块包含失效文件/文件夹路径时为 true，才触发界面红点与横幅提醒 */
  hasChanges: boolean;
}

export interface RecentModuleFile {
  path: string;
  name: string;
  mtimeMs: number;
}

export interface RecentFilesScanResult {
  dir: string;
  resolvedDir: string;
  files: RecentModuleFile[];
  scannedAt: number;
}

export interface ShallowDirEntry {
  path: string;
  name: string;
  relPath: string;
  rootPath: string;
  rootRole: 'ai' | 'related';
  depth: number;
  kind: 'dir' | 'skill' | 'file';
}

export interface ModuleSyncRoot {
  path: string;
  role: 'ai' | 'related';
  title?: string;
}

export interface ModuleSyncDialogDigest {
  title: string;
  summary: string;
  archived: boolean;
}

export interface ModuleSyncDocSummary {
  name: string;
  text: string;
}

export interface ModuleSyncExtraContext {
  docSummaries: ModuleSyncDocSummary[];
  gitLog: string;
  recentDialogs: ModuleSyncDialogDigest[];
}

export interface ModuleSyncInput {
  taskTitle: string;
  taskDescription?: string;
  roots: ModuleSyncRoot[];
  dirs: ShallowDirEntry[];
  modules: TopicActiveModule[];
  health: TaskModulesHealth;
  now: number;
  docSummaries?: ModuleSyncDocSummary[];
  gitLog?: string;
  recentDialogs?: ModuleSyncDialogDigest[];
}

export interface ModuleSyncProposal {
  key: string;
  kind: 'add' | 'update' | 'archive';
  moduleId?: string;
  name?: string;
  description?: string;
  contextNote?: string;
  keywords?: string[];
  paths?: string[];
  reason: string;
}

export interface ModuleSyncResult {
  source: 'cli' | 'local';
  engineLabel?: string;
  summary?: string;
  proposals: ModuleSyncProposal[];
  fallbackNotice?: string;
}

export function expandHomeDir(raw: string, homeDir = os.homedir()): string {
  const cleaned = String(raw || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!cleaned) return '';
  if (cleaned === '~') return homeDir;
  if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    return path.join(homeDir, cleaned.slice(2));
  }
  return cleaned;
}

function normalizePathForCompare(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/[\\/]+$/, '');
  if (!cleaned) return '';
  return process.platform === 'win32' ? cleaned.toLowerCase() : cleaned;
}

function getModuleLastUsedMs(mod: TopicActiveModule): number {
  const raw = mod.lastUsedAt || mod.updatedAt || mod.createdAt || '';
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isModuleStale(mod: TopicActiveModule | null | undefined, now = Date.now()): boolean {
  if (!mod || mod.status === 'archived') return false;
  const last = getModuleLastUsedMs(mod);
  if (!last) return false;
  return now - last > MODULE_STALE_MS;
}

export function splitActiveAndStaleModules(
  modules: TopicActiveModule[] | undefined,
  now = Date.now()
): { active: TopicActiveModule[]; archivedOrStale: TopicActiveModule[] } {
  const active: TopicActiveModule[] = [];
  const archivedOrStale: TopicActiveModule[] = [];
  for (const mod of Array.isArray(modules) ? modules : []) {
    if (!mod || !mod.id || !mod.name) continue;
    if (mod.status === 'archived' || isModuleStale(mod, now)) archivedOrStale.push(mod);
    else active.push(mod);
  }
  return { active, archivedOrStale };
}

/**
 * 界面展示三态拆分：
 * - recent：活跃且 30 天内用过（主列表）
 * - stale：活跃但超过 30 天未用（「近期少用」折叠区，仍可去写草稿/编辑/归档）
 * - archived：真正已归档（底部「已归档」折叠区，仅可恢复启用）
 */
export function splitRecentStaleAndArchivedModules(
  modules: TopicActiveModule[] | undefined,
  now = Date.now()
): { recent: TopicActiveModule[]; stale: TopicActiveModule[]; archived: TopicActiveModule[] } {
  const recent: TopicActiveModule[] = [];
  const stale: TopicActiveModule[] = [];
  const archived: TopicActiveModule[] = [];
  for (const mod of Array.isArray(modules) ? modules : []) {
    if (!mod || !mod.id || !mod.name) continue;
    if (mod.status === 'archived') archived.push(mod);
    else if (isModuleStale(mod, now)) stale.push(mod);
    else recent.push(mod);
  }
  return { recent, stale, archived };
}

export function scoreModuleRelevance(mod: TopicActiveModule | null | undefined, text: string): number {
  if (!mod) return 0;
  const raw = String(text || '').trim().toLowerCase();
  if (!raw) return 0;
  let score = 0;
  const name = String(mod.name || '').trim().toLowerCase();
  if (name && raw.includes(name)) score += 6;
  const keywords = Array.isArray(mod.keywords) ? mod.keywords : [];
  for (const kwRaw of keywords) {
    const kw = String(kwRaw || '').trim().toLowerCase();
    if (kw && raw.includes(kw)) score += 3;
  }
  if (score === 0 && name) {
    const parts = name
      .split(/[\s,，、;；/\\|_-]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);
    for (const part of parts) {
      if (raw.includes(part)) {
        score += 2;
        break;
      }
    }
  }
  // 不依赖手动关键词：路径基名 / 说明 / 模块说明同样参与本地联想
  const pathNames: string[] = [];
  for (const p of Array.isArray(mod.paths) ? mod.paths : []) {
    const base = String(p || '').trim().split(/[\\/]+/).filter(Boolean).pop() || '';
    if (!base) continue;
    const lowerBase = base.toLowerCase();
    pathNames.push(lowerBase);
    const stem = lowerBase.replace(/\.[a-z0-9]{1,8}$/, '');
    if (stem && stem !== lowerBase) pathNames.push(stem);
  }
  if (pathNames.some((n) => n.length >= 2 && raw.includes(n))) score += 3;
  for (const text of [mod.description, mod.contextNote]) {
    const parts = String(text || '')
      .toLowerCase()
      .split(/[\s,，、;；/\\|_\-()（）:：.。!！?？]+|处理|避免|进行|用于|负责|需要|必须|可以|不要|不能|自动|相关|统一|以及|或者|然后|并且|同时|如果|因为|所以|的|了|与|和|及|或|把|将|按|先|再|时|后|前/)
      .filter((p) => p.length >= 2);
    if (parts.some((p) => raw.includes(p))) {
      score += 2;
      break;
    }
  }
  return score;
}

export function sortActiveModulesForText(
  modules: TopicActiveModule[] | undefined,
  text: string,
  now = Date.now()
): TopicActiveModule[] {
  const list = (Array.isArray(modules) ? modules : []).filter(
    (m) => m && m.id && m.name && m.status !== 'archived' && !isModuleStale(m, now)
  );
  return list.slice().sort((a, b) => {
    const sa = scoreModuleRelevance(a, text);
    const sb = scoreModuleRelevance(b, text);
    if (sb !== sa) return sb - sa;
    return getModuleLastUsedMs(b) - getModuleLastUsedMs(a);
  });
}

export function pickSuggestedModule(
  modules: TopicActiveModule[] | undefined,
  text: string,
  now = Date.now()
): { module: TopicActiveModule; score: number } | null {
  const raw = String(text || '').trim();
  if (!raw) return null;
  let best: TopicActiveModule | null = null;
  let bestScore = 0;
  for (const mod of Array.isArray(modules) ? modules : []) {
    if (!mod || !mod.id || mod.status === 'archived' || isModuleStale(mod, now)) continue;
    const score = scoreModuleRelevance(mod, raw);
    if (score > bestScore) {
      best = mod;
      bestScore = score;
    }
  }
  return best ? { module: best, score: bestScore } : null;
}

/**
 * 复制草稿时的路径合并（纯函数，去重）：
 * 关联模块中「未被本次排除且有效」的路径 + 手动附件路径。
 */
export function mergeCopyAttachmentPaths(opts: {
  task?: Pick<PlannerTask, 'activeModules'> | null;
  node?: Pick<PlanNode, 'activeModuleId' | 'activeModuleIds' | 'excludedModulePaths' | 'attachments'> | null;
  scope?: 'prompt' | 'waiting';
  missingPaths?: Iterable<string>;
}): string[] {
  const { task, node } = opts;
  const scope = opts.scope === 'waiting' ? 'waiting' : 'prompt';
  const missingSet = new Set<string>();
  for (const p of opts.missingPaths || []) {
    const key = normalizePathForCompare(String(p || ''));
    if (key) missingSet.add(key);
  }
  const excludedSet = new Set<string>();
  for (const p of (node && Array.isArray(node.excludedModulePaths) ? node.excludedModulePaths : [])) {
    const key = normalizePathForCompare(String(p || ''));
    if (key) excludedSet.add(key);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const cleaned = String(raw || '').trim();
    const key = normalizePathForCompare(cleaned);
    if (!cleaned || !key || seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  };
  if (scope === 'prompt' && task && node) {
    const linkedIds = getNodeActiveModuleIds(node);
    const modList = Array.isArray(task.activeModules) ? task.activeModules : [];
    for (const mid of linkedIds) {
      const mod = modList.find((m) => m && m.id === mid);
      if (!mod) continue;
      for (const p of Array.isArray(mod.paths) ? mod.paths : []) {
        const cleaned = String(p || '').trim();
        const key = normalizePathForCompare(cleaned);
        if (!cleaned || !key) continue;
        if (excludedSet.has(key)) continue;
        if (missingSet.has(key)) continue;
        push(cleaned);
      }
    }
  }
  for (const att of node && Array.isArray(node.attachments) ? node.attachments : []) {
    if (!att || !att.path) continue;
    if ((att.scope || 'prompt') !== scope) continue;
    push(att.path);
  }
  return out;
}

export function normalizeModuleContextNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n?/g, '\n').trim().slice(0, MODULE_CONTEXT_NOTE_MAX_CHARS);
}

export interface ModuleContextNoteForCopy {
  moduleId: string;
  moduleName: string;
  note: string;
}

/**
 * 复制草稿时要自动附带的全部「活动模块说明」（支持多挂模块）：
 * 仅草稿范围、模块存在、有非空模块说明、未单次排除且正文尚未包含该说明时返回。
 */
export function resolveModuleContextNotesForCopy(opts: {
  task?: Pick<PlannerTask, 'activeModules'> | null;
  node?: Pick<PlanNode, 'activeModuleId' | 'activeModuleIds' | 'excludeModuleContextNote' | 'excludedModuleNoteIds'> | null;
  scope?: 'prompt' | 'waiting';
  bodyText?: string;
}): ModuleContextNoteForCopy[] {
  if ((opts.scope || 'prompt') !== 'prompt') return [];
  const { task, node } = opts;
  if (!task || !node) return [];
  const linkedIds = getNodeActiveModuleIds(node);
  if (linkedIds.length === 0) return [];
  const modList = Array.isArray(task.activeModules) ? task.activeModules : [];
  const body = String(opts.bodyText || '');
  const out: ModuleContextNoteForCopy[] = [];
  for (const mid of linkedIds) {
    if (isModuleNoteExcludedForNode(node, mid)) continue;
    const mod = modList.find((m) => m && m.id === mid);
    if (!mod) continue;
    const note = normalizeModuleContextNote(mod.contextNote);
    if (!note) continue;
    if (body && body.includes(note)) continue;
    out.push({ moduleId: mod.id, moduleName: String(mod.name || '活动模块'), note });
  }
  return out;
}

/**
 * 兼容旧单模块签名：返回首条要附带的模块说明。
 */
export function resolveModuleContextNoteForCopy(opts: {
  task?: Pick<PlannerTask, 'activeModules'> | null;
  node?: Pick<PlanNode, 'activeModuleId' | 'activeModuleIds' | 'excludeModuleContextNote' | 'excludedModuleNoteIds'> | null;
  scope?: 'prompt' | 'waiting';
  bodyText?: string;
}): ModuleContextNoteForCopy | null {
  const list = resolveModuleContextNotesForCopy(opts);
  return list.length > 0 ? list[0] : null;
}

export function formatModuleContextNotesBlock(notes: ModuleContextNoteForCopy[]): string {
  const list = Array.isArray(notes) ? notes.filter((n) => n && n.note) : [];
  if (list.length === 0) return '';
  const namesText = list.map((n) => `「${n.moduleName || '活动模块'}」`).join('');
  const header = `[补充背景参考（来自活动模块${namesText}；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]`;
  if (list.length === 1) {
    return `${header}\n${list[0].note}`;
  }
  const body = list.map((n) => `【${n.moduleName || '活动模块'}】\n${n.note}`).join('\n\n');
  return `${header}\n${body}`;
}

export function formatModuleContextNoteBlock(info: ModuleContextNoteForCopy): string {
  return formatModuleContextNotesBlock(info ? [info] : []);
}

const pathExistsCache = new Map<string, { exists: boolean; at: number }>();

export async function checkPathExistsAsync(
  filePath: string,
  ttlMs = MODULE_HEALTH_CACHE_TTL_MS
): Promise<boolean> {
  const raw = String(filePath || '').trim();
  if (!raw) return false;
  const resolved = expandHomeDir(raw);
  if (!resolved) return false;
  const now = Date.now();
  const hit = pathExistsCache.get(resolved);
  if (hit && now - hit.at < ttlMs) return hit.exists;
  let exists = false;
  try {
    const st = await fs.promises.stat(resolved);
    exists = st.isDirectory() || st.isFile();
  } catch {
    exists = false;
  }
  pathExistsCache.set(resolved, { exists, at: now });
  if (pathExistsCache.size > 500) {
    for (const [k, v] of pathExistsCache.entries()) {
      if (now - v.at > ttlMs * 4) pathExistsCache.delete(k);
    }
  }
  return exists;
}

async function readDirSafe(dirPath: string): Promise<fs.Dirent[]> {
  try {
    return await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

function isNoiseDirName(name: string): boolean {
  const lower = name.toLowerCase();
  return name.startsWith('.') || NOISE_DIR_NAMES.has(lower);
}

function isPathCoveredByModules(dirPath: string, modulePaths: string[]): boolean {
  const target = normalizePathForCompare(path.resolve(expandHomeDir(dirPath)));
  if (!target) return false;
  for (const modPathRaw of modulePaths) {
    const modPath = normalizePathForCompare(path.resolve(expandHomeDir(modPathRaw)));
    if (!modPath) continue;
    if (target === modPath) return true;
    if (target.startsWith(modPath + path.sep)) return true;
    if (modPath.startsWith(target + path.sep)) return true;
  }
  return false;
}

const healthCache = new Map<string, { at: number; result: TaskModulesHealth }>();

export function clearModuleHealthCache(): void {
  healthCache.clear();
}

function runGitAsync(cwd: string, args: string[], timeoutMs: number): Promise<string | undefined> {
  const dir = String(cwd || '').trim();
  if (!dir) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    try {
      execFile(
        'git',
        ['-C', dir, ...args],
        { timeout: timeoutMs, maxBuffer: 256 * 1024, windowsHide: true },
        (err, stdout) => {
          if (err) {
            resolve(undefined);
            return;
          }
          const out = String(stdout || '').trim();
          resolve(out || undefined);
        }
      );
    } catch {
      resolve(undefined);
    }
  });
}

export async function getGitHeadShortAsync(rootPathRaw: string): Promise<string> {
  const root = expandHomeDir(String(rootPathRaw || '').trim());
  if (!root) return '';
  const out = await runGitAsync(root, ['rev-parse', '--short', 'HEAD'], GIT_QUERY_TIMEOUT_MS);
  return out ? out.split(/\s+/)[0].slice(0, 64) : '';
}

async function countGitCommitsSinceAsync(rootPathRaw: string, lastCommit: string): Promise<number | undefined> {
  const root = expandHomeDir(String(rootPathRaw || '').trim());
  const commit = String(lastCommit || '').trim();
  if (!root || !/^[0-9a-fA-F]{4,64}$/.test(commit)) return undefined;
  const out = await runGitAsync(root, ['rev-list', '--count', `${commit}..HEAD`], GIT_QUERY_TIMEOUT_MS);
  if (!out) return undefined;
  const parsed = parseInt(out.split(/\s+/)[0], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

async function collectGitLogAsync(rootPathRaw: string): Promise<string> {
  const root = expandHomeDir(String(rootPathRaw || '').trim());
  if (!root) return '';
  const out = await runGitAsync(
    root,
    ['log', '-n', '12', '--stat', '--oneline', '--no-color'],
    GIT_LOG_TIMEOUT_MS
  );
  if (!out) return '';
  return out.slice(0, GIT_LOG_MAX_CHARS).trim();
}

async function readFileHeadAsync(filePath: string, maxChars: number): Promise<string> {
  if (maxChars <= 0) return '';
  try {
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const byteCap = Math.min(64 * 1024, Math.max(1024, maxChars * 4));
      const buf = Buffer.alloc(byteCap);
      const { bytesRead } = await handle.read(buf, 0, byteCap, 0);
      return buf.toString('utf8', 0, bytesRead).slice(0, maxChars);
    } finally {
      await handle.close();
    }
  } catch {
    return '';
  }
}

async function readFileTailAsync(filePath: string, maxChars: number): Promise<string> {
  if (maxChars <= 0) return '';
  try {
    const st = await fs.promises.stat(filePath);
    if (!st.isFile() || st.size <= 0) return '';
    const byteCap = Math.min(64 * 1024, Math.max(2048, maxChars * 4));
    const start = Math.max(0, st.size - byteCap);
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const buf = Buffer.alloc(Math.min(byteCap, st.size - start));
      const { bytesRead } = await handle.read(buf, 0, buf.length, start);
      return buf.toString('utf8', 0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch {
    return '';
  }
}

const MODULE_SYNC_DOC_FILES = ['README.md', 'DESKTOP_APP_GUIDE.md', 'GEMINI.md', 'CLAUDE.md'];
const MODULE_SYNC_ITERATION_LOG = 'ITERATION_LOG.md';

function compactDocText(raw: string, maxChars: number): string {
  const cleaned = String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars).trim() + '…' : cleaned;
}

function extractIterationLogTail(raw: string, maxChars: number): string {
  const text = String(raw || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return '';
  const matches: number[] = [];
  const re = /^###\s+IT-/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    matches.push(m.index);
  }
  if (matches.length === 0) return compactDocText(text, maxChars);
  const recentBlocks = matches.slice(-3).map((start, i) => {
    const end = i + 1 < matches.length ? matches[i + 1] : text.length;
    return text.slice(start, end).trim();
  });
  const joined = recentBlocks.join('\n\n');
  return compactDocText(joined, maxChars);
}

export async function collectDocSummariesAsync(
  rootPathRaw: string,
  maxTotalChars = MODULE_SYNC_DOCS_MAX_CHARS
): Promise<ModuleSyncDocSummary[]> {
  const root = expandHomeDir(String(rootPathRaw || '').trim());
  if (!root) return [];
  const out: ModuleSyncDocSummary[] = [];
  let remaining = Math.max(0, maxTotalChars);
  const perDocBudget = Math.min(520, Math.floor(maxTotalChars / Math.max(1, MODULE_SYNC_DOC_FILES.length)));
  for (const name of MODULE_SYNC_DOC_FILES) {
    if (remaining <= 40) break;
    const raw = await readFileHeadAsync(path.join(root, name), Math.min(perDocBudget, remaining));
    const text = compactDocText(raw, Math.min(perDocBudget, remaining));
    if (!text) continue;
    out.push({ name, text });
    remaining -= text.length;
  }
  if (remaining > 60) {
    const tailBudget = Math.min(720, remaining);
    const rawTail = await readFileTailAsync(path.join(root, MODULE_SYNC_ITERATION_LOG), tailBudget * 2);
    const text = extractIterationLogTail(rawTail, tailBudget);
    if (text) {
      out.push({ name: `${MODULE_SYNC_ITERATION_LOG}（末尾最近几条）`, text });
      remaining -= text.length;
    }
  }
  return out;
}

export function buildRecentDialogDigests(
  dialogs: PlannerTask['dialogs'] | undefined,
  limit = MODULE_SYNC_DIALOG_LIMIT
): ModuleSyncDialogDigest[] {
  const list = Array.isArray(dialogs) ? dialogs : [];
  return list
    .filter((d) => d && (d.title || d.contextSummary || d.realNeed || d.archived))
    .slice()
    .sort((a, b) => {
      const ta = typeof a.lastActiveAt === 'number' && Number.isFinite(a.lastActiveAt) ? a.lastActiveAt : 0;
      const tb = typeof b.lastActiveAt === 'number' && Number.isFinite(b.lastActiveAt) ? b.lastActiveAt : 0;
      return tb - ta;
    })
    .slice(0, Math.max(0, limit))
    .map((d) => {
      const kindFallback = d.kind === 'topic' ? '待办分组' : '未命名对话';
      const title = String(d.title || '').trim() || kindFallback;
      const summaryRaw = String(d.contextSummary || d.realNeed || '').replace(/\s+/g, ' ').trim();
      const summary = summaryRaw.length > 120 ? summaryRaw.slice(0, 120) + '…' : summaryRaw;
      return { title: title.slice(0, 60), summary, archived: Boolean(d.archived) };
    });
}

export async function collectModuleSyncContextAsync(
  roots: ModuleSyncRoot[],
  task: Pick<PlannerTask, 'dialogs'> | null | undefined
): Promise<ModuleSyncExtraContext> {
  const primaryRoot = roots.find((r) => r.role === 'ai') || roots[0];
  const rootResolved = primaryRoot ? expandHomeDir(primaryRoot.path) : '';
  const [docSummaries, gitLog] = await Promise.all([
    rootResolved ? collectDocSummariesAsync(rootResolved) : Promise.resolve([]),
    rootResolved ? collectGitLogAsync(rootResolved) : Promise.resolve('')
  ]);
  const recentDialogs = buildRecentDialogDigests(task?.dialogs);
  return { docSummaries, gitLog, recentDialogs };
}

function getEffectiveRootLinks(task: PlannerTask, parentTask?: PlannerTask): ModuleSyncRoot[] {
  const links = getEffectiveTaskProjectLinks(task, parentTask).filter((l) => Boolean(l.path));
  if (links.length === 0) return [];
  const split = splitTaskProjectLinksByRole({ projectLinks: links });
  const out: ModuleSyncRoot[] = [];
  if (split.aiLink?.path) {
    out.push({ path: split.aiLink.path, role: 'ai', ...(split.aiLink.title ? { title: split.aiLink.title } : {}) });
  }
  for (const rel of split.relatedLinks) {
    if (rel.path) out.push({ path: rel.path, role: 'related', ...(rel.title ? { title: rel.title } : {}) });
  }
  return out;
}

export function getPrimaryModuleRootPath(task: PlannerTask, parentTask?: PlannerTask): string {
  const roots = getEffectiveRootLinks(task, parentTask);
  const primary = roots.find((r) => r.role === 'ai') || roots[0];
  return primary ? expandHomeDir(primary.path) : '';
}

export async function checkTaskModulesHealthAsync(
  task: PlannerTask,
  parentTask?: PlannerTask,
  now = Date.now(),
  ttlMs = MODULE_HEALTH_CACHE_TTL_MS
): Promise<TaskModulesHealth> {
  const modules = Array.isArray(task.activeModules) ? task.activeModules : [];
  const activeModules = modules.filter((m) => m && m.id && m.status !== 'archived');
  const roots = getEffectiveRootLinks(task, parentTask);
  const archivedDialogs = (Array.isArray(task.dialogs) ? task.dialogs : []).filter((d) => d && d.archived);
  const sig = JSON.stringify({
    t: task.id,
    r: roots.map((x) => x.path),
    m: modules.map((m) => ({ id: m.id, s: m.status, p: m.paths })),
    sa: task.modulesLastSyncedAt || '',
    sc: task.modulesLastSyncedCommit || '',
    d: archivedDialogs.map((d) => `${d.id}:${d.archivedAt || d.lastActiveAt || 0}`).join(',')
  });
  const cached = healthCache.get(sig);
  if (cached && now - cached.at < ttlMs) {
    return { ...cached.result, checkedAt: cached.result.checkedAt };
  }

  const moduleHealth: Record<string, ModuleHealthItem> = {};
  const missingPaths: Array<{ moduleId: string; moduleName: string; path: string }> = [];
  await Promise.all(
    activeModules.map(async (mod) => {
      const paths = Array.isArray(mod.paths) ? mod.paths.map((p) => String(p || '').trim()).filter(Boolean) : [];
      const flags = await Promise.all(paths.map((p) => checkPathExistsAsync(p, ttlMs)));
      const missing = paths.filter((_, i) => !flags[i]);
      moduleHealth[mod.id] = {
        total: paths.length,
        missingPaths: missing,
        allMissing: paths.length > 0 && missing.length === paths.length
      };
      for (const p of missing) {
        missingPaths.push({ moduleId: mod.id, moduleName: mod.name, path: p });
      }
    })
  );

  const newDirs: Array<{ path: string; name: string; kind: 'dir' | 'skill' }> = [];
  const primaryRoot = roots.find((r) => r.role === 'ai') || roots[0];
  if (primaryRoot && activeModules.length > 0) {
    const allModulePaths = modules.flatMap((m) => (Array.isArray(m.paths) ? m.paths : []));
    const rootResolved = expandHomeDir(primaryRoot.path);
    const entries = await readDirSafe(rootResolved);
    const skillDirsToScan: string[] = [];
    for (const ent of entries) {
      if (!ent.isDirectory() || isNoiseDirName(ent.name)) continue;
      const full = path.join(rootResolved, ent.name);
      if (ent.name.toLowerCase() === 'skills') {
        skillDirsToScan.push(full);
        continue;
      }
      if (!isPathCoveredByModules(full, allModulePaths)) {
        newDirs.push({ path: full, name: ent.name, kind: 'dir' });
      }
      const nestedSkills = path.join(full, 'skills');
      try {
        const st = await fs.promises.stat(nestedSkills);
        if (st.isDirectory()) skillDirsToScan.push(nestedSkills);
      } catch {
        // ignore
      }
    }
    for (const skillRoot of skillDirsToScan) {
      const skillEntries = await readDirSafe(skillRoot);
      for (const ent of skillEntries) {
        if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
        const full = path.join(skillRoot, ent.name);
        if (!isPathCoveredByModules(full, allModulePaths)) {
          newDirs.push({ path: full, name: ent.name, kind: 'skill' });
        }
      }
    }
  }

  let commitsSinceSync: number | undefined;
  let archivedDialogsSinceSync: number | undefined;
  let currentHead: string | undefined;
  if (primaryRoot) {
    const rootResolved = expandHomeDir(primaryRoot.path);
    const head = await getGitHeadShortAsync(rootResolved);
    if (head) currentHead = head;
    if (task.modulesLastSyncedCommit) {
      const count = await countGitCommitsSinceAsync(rootResolved, task.modulesLastSyncedCommit);
      if (count !== undefined) commitsSinceSync = count;
    }
  }
  if (task.modulesLastSyncedAt) {
    const syncedMs = Date.parse(task.modulesLastSyncedAt);
    if (Number.isFinite(syncedMs)) {
      let archivedAfterSync = 0;
      for (const dlg of archivedDialogs) {
        const at =
          typeof dlg.archivedAt === 'number' && Number.isFinite(dlg.archivedAt) && dlg.archivedAt > 0
            ? dlg.archivedAt
            : (typeof dlg.lastActiveAt === 'number' && Number.isFinite(dlg.lastActiveAt) ? dlg.lastActiveAt : 0);
        if (at > syncedMs) archivedAfterSync += 1;
      }
      archivedDialogsSinceSync = archivedAfterSync;
    }
  }
  // IT-201：仅已有活动模块存在失效路径时主动提醒，未纳入文件夹/提交数/归档数仅作参考不主动亮灯
  const result: TaskModulesHealth = {
    checkedAt: now,
    moduleHealth,
    missingPaths,
    newDirs,
    ...(commitsSinceSync !== undefined ? { commitsSinceSync } : {}),
    ...(archivedDialogsSinceSync !== undefined ? { archivedDialogsSinceSync } : {}),
    ...(currentHead ? { currentHead } : {}),
    hasChanges: missingPaths.length > 0
  };
  healthCache.set(sig, { at: now, result });
  if (healthCache.size > 80) {
    for (const [k, v] of healthCache.entries()) {
      if (now - v.at > ttlMs * 4) healthCache.delete(k);
    }
  }
  return result;
}

const recentFilesCache = new Map<string, { at: number; result: RecentFilesScanResult }>();

export async function scanRecentModuleFilesAsync(
  dirRaw: string,
  now = Date.now(),
  ttlMs = RECENT_FILES_CACHE_TTL_MS
): Promise<RecentFilesScanResult> {
  const cleaned = String(dirRaw || '').trim() || '~/Downloads';
  const resolvedDir = expandHomeDir(cleaned);
  const cached = recentFilesCache.get(resolvedDir);
  if (cached && now - cached.at < ttlMs) return cached.result;
  let st: fs.Stats;
  try {
    st = await fs.promises.stat(resolvedDir);
  } catch {
    throw new Error('文件夹不存在或无法访问');
  }
  if (!st.isDirectory()) throw new Error('路径不是文件夹');
  const entries = await readDirSafe(resolvedDir);
  const files: RecentModuleFile[] = [];
  await Promise.all(
    entries.map(async (ent) => {
      if (ent.name.startsWith('.')) return;
      if (!ent.isFile()) return;
      const full = path.join(resolvedDir, ent.name);
      try {
        const fst = await fs.promises.stat(full);
        if (!fst.isFile()) return;
        if (now - fst.mtimeMs > RECENT_FILES_WINDOW_MS || fst.mtimeMs > now + 60_000) return;
        files.push({ path: full, name: ent.name, mtimeMs: fst.mtimeMs });
      } catch {
        // ignore unreadable entry
      }
    })
  );
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const result: RecentFilesScanResult = {
    dir: cleaned,
    resolvedDir,
    files: files.slice(0, RECENT_FILES_LIMIT),
    scannedAt: now
  };
  recentFilesCache.set(resolvedDir, { at: now, result });
  if (recentFilesCache.size > 40) {
    for (const [k, v] of recentFilesCache.entries()) {
      if (now - v.at > ttlMs * 4) recentFilesCache.delete(k);
    }
  }
  return result;
}

const NOISE_FILE_NAMES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'cargo.lock',
  'gemfile.lock',
  'poetry.lock',
  'composer.lock'
]);

const BINARY_FILE_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.icns', '.bmp', '.tiff', '.pdf',
  '.zip', '.tar', '.gz', '.tgz', '.7z', '.rar', '.dmg', '.pkg', '.exe', '.dll', '.so', '.dylib',
  '.node', '.wasm', '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp3', '.mp4', '.mov', '.avi',
  '.mkv', '.wav', '.sqlite', '.db', '.jar', '.class', '.pyc', '.o', '.a', '.map'
]);

function isNoiseFileName(name: string): boolean {
  const raw = String(name || '').trim();
  if (!raw || raw.startsWith('.')) return true;
  const lower = raw.toLowerCase();
  if (NOISE_FILE_NAMES.has(lower)) return true;
  const ext = path.extname(lower);
  return Boolean(ext && BINARY_FILE_EXTS.has(ext));
}

export async function collectShallowDirectoryTreeAsync(
  roots: ModuleSyncRoot[],
  maxEntries = MODULE_SYNC_TREE_MAX_ENTRIES
): Promise<ShallowDirEntry[]> {
  const dirEntries: ShallowDirEntry[] = [];
  const fileEntries: ShallowDirEntry[] = [];
  const dirBudget = Math.max(1, Math.min(maxEntries, Math.floor(maxEntries * 0.7)));
  const pushDir = (entry: ShallowDirEntry) => {
    if (dirEntries.length >= dirBudget) return;
    dirEntries.push(entry);
  };
  for (const root of roots) {
    if (dirEntries.length >= dirBudget) break;
    const rootResolved = expandHomeDir(root.path);
    const rootBaseName = path.basename(rootResolved) || '项目';
    const level1 = (await readDirSafe(rootResolved)).filter((e) => e.isDirectory() && !isNoiseDirName(e.name));
    for (const child of level1.slice(0, 40)) {
      if (dirEntries.length >= dirBudget) break;
      const childFull = path.join(rootResolved, child.name);
      const childRel = path.join(rootBaseName, child.name);
      if (child.name.toLowerCase() === 'skills') {
        const skillChildren = (await readDirSafe(childFull)).filter((e) => e.isDirectory() && !e.name.startsWith('.'));
        for (const sk of skillChildren.slice(0, 30)) {
          pushDir({
            path: path.join(childFull, sk.name),
            name: sk.name,
            relPath: path.join(childRel, sk.name),
            rootPath: rootResolved,
            rootRole: root.role,
            depth: 2,
            kind: 'skill'
          });
        }
        continue;
      }
      pushDir({
        path: childFull,
        name: child.name,
        relPath: childRel,
        rootPath: rootResolved,
        rootRole: root.role,
        depth: 1,
        kind: 'dir'
      });
      const level2 = (await readDirSafe(childFull)).filter((e) => e.isDirectory() && !isNoiseDirName(e.name));
      for (const grand of level2.slice(0, 20)) {
        if (dirEntries.length >= dirBudget) break;
        const grandFull = path.join(childFull, grand.name);
        const grandRel = path.join(childRel, grand.name);
        if (grand.name.toLowerCase() === 'skills') {
          const skillChildren = (await readDirSafe(grandFull)).filter(
            (e) => e.isDirectory() && !e.name.startsWith('.')
          );
          for (const sk of skillChildren.slice(0, 30)) {
            pushDir({
              path: path.join(grandFull, sk.name),
              name: sk.name,
              relPath: path.join(grandRel, sk.name),
              rootPath: rootResolved,
              rootRole: root.role,
              depth: 3,
              kind: 'skill'
            });
          }
          continue;
        }
        pushDir({
          path: grandFull,
          name: grand.name,
          relPath: grandRel,
          rootPath: rootResolved,
          rootRole: root.role,
          depth: 2,
          kind: 'dir'
        });
      }
    }
  }

  const seenFiles = new Set<string>();
  const pushFile = (rootResolved: string, rootRole: 'ai' | 'related', relFromRoot: string, fullPath: string) => {
    if (dirEntries.length + fileEntries.length >= maxEntries) return;
    const key = process.platform === 'win32' ? fullPath.toLowerCase() : fullPath;
    if (seenFiles.has(key)) return;
    seenFiles.add(key);
    const rootBaseName = path.basename(rootResolved) || '项目';
    const relPath = path.join(rootBaseName, relFromRoot);
    const depth = relFromRoot.split(/[\\/]+/).filter(Boolean).length;
    fileEntries.push({
      path: fullPath,
      name: path.basename(fullPath),
      relPath,
      rootPath: rootResolved,
      rootRole,
      depth,
      kind: 'file'
    });
  };
  for (const root of roots) {
    if (dirEntries.length + fileEntries.length >= maxEntries) break;
    const rootResolved = expandHomeDir(root.path);
    const rootEntries = await readDirSafe(rootResolved);
    const rootFiles = rootEntries
      .filter((e) => e.isFile() && !isNoiseFileName(e.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 24);
    for (const f of rootFiles) {
      pushFile(rootResolved, root.role, f.name, path.join(rootResolved, f.name));
    }
    const srcEntry = rootEntries.find((e) => e.isDirectory() && e.name === 'src');
    if (srcEntry) {
      const srcPath = path.join(rootResolved, 'src');
      const srcEntries = await readDirSafe(srcPath);
      const srcFiles = srcEntries
        .filter((e) => e.isFile() && !isNoiseFileName(e.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 30);
      for (const f of srcFiles) {
        pushFile(rootResolved, root.role, path.join('src', f.name), path.join(srcPath, f.name));
      }
      const srcSubdirs = srcEntries
        .filter((e) => e.isDirectory() && !isNoiseDirName(e.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 16);
      for (const sub of srcSubdirs) {
        if (dirEntries.length + fileEntries.length >= maxEntries) break;
        const subPath = path.join(srcPath, sub.name);
        const subEntries = await readDirSafe(subPath);
        const subFiles = subEntries
          .filter((e) => e.isFile() && !isNoiseFileName(e.name))
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, 16);
        for (const f of subFiles) {
          pushFile(rootResolved, root.role, path.join('src', sub.name, f.name), path.join(subPath, f.name));
        }
      }
    }
    for (const extraName of ['scripts', 'test']) {
      if (dirEntries.length + fileEntries.length >= maxEntries) break;
      const extraEntry = rootEntries.find((e) => e.isDirectory() && e.name === extraName);
      if (!extraEntry) continue;
      const extraPath = path.join(rootResolved, extraName);
      const extraFiles = (await readDirSafe(extraPath))
        .filter((e) => e.isFile() && !isNoiseFileName(e.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 10);
      for (const f of extraFiles) {
        pushFile(rootResolved, root.role, path.join(extraName, f.name), path.join(extraPath, f.name));
      }
    }
  }
  return [...dirEntries, ...fileEntries];
}

function formatRelativeDateLabel(iso: string | undefined): string {
  if (!iso) return '从未使用';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '从未使用';
  const days = Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000));
  if (days <= 0) return '今天用过';
  return `${days} 天前用过`;
}

export function buildModuleSyncPrompt(input: ModuleSyncInput): string {
  const dirLines = input.dirs.slice(0, 120).map((d) => {
    const tag = d.kind === 'skill' ? '技能目录' : (d.kind === 'file' ? '文件' : '文件夹');
    return `- [${tag}] rel="${d.relPath}" | abs="${d.path}"`;
  });
  const moduleLines = input.modules.map((m) => {
    const h = input.health.moduleHealth[m.id];
    const missing = h && h.missingPaths.length > 0 ? h.missingPaths.join('、') : '无';
    const statusLabel = m.status === 'archived' ? '已归档' : '使用中';
    const rawNoteForPrompt = String(m.contextNote || '').replace(/\s+/g, ' ').trim();
    const shortNoteForPrompt =
      rawNoteForPrompt.length > 300 ? `${rawNoteForPrompt.slice(0, 300)}…` : rawNoteForPrompt;
    return [
      `- id="${m.id}"`,
      `名称="${m.name}"`,
      `状态="${statusLabel}"`,
      `说明="${m.description || '（无）'}"`,
      `模块说明="${shortNoteForPrompt || '（无）'}"`,
      `关键词="${(m.keywords || []).join('、') || '（无）'}"`,
      `路径="${(m.paths || []).join('、') || '（无）'}"`,
      `失效路径="${missing}"`,
      `最近使用="${formatRelativeDateLabel(m.lastUsedAt)}"`
    ].join(' | ');
  });
  const rootLines = input.roots.map(
    (r) => `- ${r.role === 'ai' ? '主工作文件夹' : '参考文件夹'}${r.title ? `（${r.title}）` : ''}：${r.path}`
  );
  const docLines = (input.docSummaries || []).map((d) => `- ${d.name}：${d.text}`);
  const gitLines = input.gitLog
    ? input.gitLog.split(/\r?\n/).slice(0, 80).map((line) => `  ${line}`)
    : [];
  const dialogLines = (input.recentDialogs || []).map((d) => {
    const stateTag = d.archived ? '已归档' : '进行中';
    return `- [${stateTag}] ${d.title}${d.summary ? `：${d.summary}` : ''}`;
  });

  return [
    '你是一位帮普通用户整理「活动模块」的整理助手。用户不懂工程术语，也不会自己维护文件夹。',
    '任务：结合下面收集到的浅层目录与关键文件、项目说明文档摘要、近期提交与文件增删、近期对话，以及现有活动模块，给出「只增不改」的整理建议（用户会逐条勾选后才应用，绝不静默覆盖）。',
    '',
    '规则：',
    '1. 按用户直观认知的「界面、功能或抽象机制 / 流程」来梳理模块，不要机械按源码目录拆；一个模块可以只对应几个具体文件，也可以是 0 路径的纯抽象机制。',
    '2. 只输出增量建议，分三种 kind：',
    '   - "add"：把尚未纳入任何模块的新功能/界面/机制收成一个新模块；',
    '   - "update"：修复失效路径，或补充/更新已有模块的路径、名称、说明、模块说明、关键词；',
    '   - "archive"：结合近期提交里的删除改动与近期对话，识别已下线/砍掉的功能，或已失效、很久没用的模块，建议归档。',
    '3. 每条建议可选带 contextNote（1~3 句大白话，写清边界、约定或机制说明，总长不超过 120 字）；带 contextNote 的纯抽象机制允许 paths 为空数组 []。',
    '4. 每条建议的 paths 为 0~5 条，必须从下面「浅层目录结构」里原样挑选（填 abs 绝对路径，可以是文件或文件夹），不要编造不存在的路径。',
    '5. 不要重复已有模块；已有模块已经覆盖的路径不要再提 add。',
    '6. 名称、说明与模块说明必须用日常大白话，不出现代码、字段、协议等术语；description 不超过 24 个字。',
    '7. 最多给 8 条建议；没有合适建议时 proposals 返回空数组 []。',
    '',
    '请严格只输出一个 JSON 对象（不要输出多余解释）：',
    '```json',
    '{',
    '  "summary": "一句大白话总结（不超过 28 字）",',
    '  "proposals": [',
    '    { "kind": "add", "name": "模块名", "description": "一句话说明", "contextNote": "1~3 句模块说明（可省略）", "keywords": ["关键词1", "关键词2"], "paths": ["绝对路径"], "reason": "为什么建议新增" },',
    '    { "kind": "update", "moduleId": "已有模块 id", "name": "模块名（可省略）", "description": "说明（可省略）", "contextNote": "模块说明（可省略）", "keywords": ["关键词"], "paths": ["修复后的绝对路径"], "reason": "为什么建议更新" },',
    '    { "kind": "archive", "moduleId": "已有模块 id", "reason": "为什么建议归档" }',
    '  ]',
    '}',
    '```',
    '',
    '【当前主题】',
    `- 主题名称：${input.taskTitle || '未命名主题'}`,
    input.taskDescription ? `- 主题说明：${input.taskDescription}` : '',
    '',
    '【主题文件夹】',
    ...(rootLines.length > 0 ? rootLines : ['（暂未关联文件夹）']),
    '',
    '【浅层目录与关键文件（最多 1~2 层 + skills/ 子目录）】',
    ...(dirLines.length > 0 ? dirLines : ['（暂未发现可整理的子目录或文件）']),
    '',
    '【项目说明文档摘要（已精简）】',
    ...(docLines.length > 0 ? docLines : ['（暂未读取到说明文档）']),
    '',
    '【近期提交与文件增删（最多 12 条）】',
    ...(gitLines.length > 0 ? gitLines : ['（未检测到 git 记录或暂无提交）']),
    '',
    '【当前主题近期对话】',
    ...(dialogLines.length > 0 ? dialogLines : ['（暂无对话记录）']),
    '',
    '【现有活动模块】',
    ...(moduleLines.length > 0 ? moduleLines : ['（还没有活动模块）'])
  ]
    .filter(Boolean)
    .join('\n');
}

function buildAllowedPathMap(input: ModuleSyncInput): Map<string, string> {
  const map = new Map<string, string>();
  for (const d of input.dirs) {
    const absKey = normalizePathForCompare(path.resolve(d.path));
    if (!map.has(absKey)) map.set(absKey, d.path);
    const relKey = String(d.relPath || '').trim().toLowerCase();
    if (relKey && !map.has(relKey)) map.set(relKey, d.path);
    const nameKey = String(d.name || '').trim().toLowerCase();
    if (nameKey && !map.has(nameKey)) map.set(nameKey, d.path);
  }
  for (const r of input.roots) {
    const resolved = path.resolve(expandHomeDir(r.path));
    map.set(normalizePathForCompare(resolved), r.path);
  }
  for (const m of input.modules) {
    for (const p of m.paths || []) {
      const resolved = path.resolve(expandHomeDir(p));
      if (!map.has(normalizePathForCompare(resolved))) map.set(normalizePathForCompare(resolved), p);
    }
  }
  return map;
}

function resolveAllowedPaths(rawPaths: unknown, allowed: Map<string, string>): string[] {
  if (!Array.isArray(rawPaths)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawPaths) {
    const s = String(raw || '').trim();
    if (!s) continue;
    const resolved = normalizePathForCompare(path.resolve(expandHomeDir(s)));
    const hit = allowed.get(resolved) || allowed.get(s.toLowerCase());
    if (!hit) continue;
    const key = normalizePathForCompare(hit);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
  }
  return out;
}

function extractJsonCandidate(rawText: string): string {
  const cleaned = String(rawText || '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(cleaned);
  if (fenced && fenced[1]) return fenced[1].trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first >= 0 && last > first) return cleaned.slice(first, last + 1);
  return cleaned;
}

export function parseModuleSyncProposals(
  rawText: string,
  input: ModuleSyncInput,
  engineLabel: string
): ModuleSyncResult | null {
  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(extractJsonCandidate(rawText)) as unknown;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    parsed = obj as Record<string, unknown>;
  } catch {
    return null;
  }
  const rawList = Array.isArray(parsed.proposals)
    ? parsed.proposals
    : (Array.isArray(parsed.items) ? parsed.items : []);
  const allowed = buildAllowedPathMap(input);
  const existingById = new Map(input.modules.map((m) => [m.id, m]));
  const existingNames = new Set(input.modules.map((m) => m.name.trim().toLowerCase()));
  const proposals: ModuleSyncProposal[] = [];
  let seq = 0;
  const nextKey = (kind: string) => `sync_${kind}_${++seq}`;

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const kindRaw = String(rec.kind || rec.type || '').trim().toLowerCase();
    const reason = String(rec.reason || '').trim() || '根据目录结构自动整理';
    if (kindRaw === 'add' || kindRaw === 'new') {
      const name = String(rec.name || '').trim().slice(0, 24);
      if (!name || existingNames.has(name.toLowerCase())) continue;
      const contextNote = normalizeModuleContextNote(rec.contextNote);
      const paths = resolveAllowedPaths(rec.paths, allowed).slice(0, 5);
      if (paths.length === 0 && !contextNote) continue;
      const description = String(rec.description || '').trim().slice(0, 60);
      const keywords = Array.isArray(rec.keywords)
        ? Array.from(
            new Set(
              rec.keywords
                .filter((k): k is string => typeof k === 'string')
                .map((k) => k.trim())
                .filter(Boolean)
            )
          ).slice(0, 8)
        : [];
      existingNames.add(name.toLowerCase());
      proposals.push({
        key: nextKey('add'),
        kind: 'add',
        name,
        description,
        ...(contextNote ? { contextNote } : {}),
        ...(keywords.length > 0 ? { keywords } : {}),
        paths,
        reason
      });
    } else if (kindRaw === 'update') {
      const moduleId = String(rec.moduleId || rec.id || '').trim();
      const target = existingById.get(moduleId);
      if (!target) continue;
      const nameRaw = String(rec.name || '').trim().slice(0, 24);
      const descriptionRaw = typeof rec.description === 'string' ? rec.description.trim().slice(0, 60) : '';
      const contextNoteRaw =
        typeof rec.contextNote === 'string' ? normalizeModuleContextNote(rec.contextNote) : undefined;
      const keywords = Array.isArray(rec.keywords)
        ? Array.from(
            new Set(
              rec.keywords
                .filter((k): k is string => typeof k === 'string')
                .map((k) => k.trim())
                .filter(Boolean)
            )
          ).slice(0, 8)
        : undefined;
      const paths = rec.paths !== undefined ? resolveAllowedPaths(rec.paths, allowed).slice(0, 5) : undefined;
      if (paths && paths.length === 0 && !contextNoteRaw) continue;
      if (
        !nameRaw &&
        !descriptionRaw &&
        !contextNoteRaw &&
        (!keywords || keywords.length === 0) &&
        paths === undefined
      ) {
        continue;
      }
      proposals.push({
        key: nextKey('update'),
        kind: 'update',
        moduleId: target.id,
        ...(nameRaw ? { name: nameRaw } : {}),
        ...(descriptionRaw ? { description: descriptionRaw } : {}),
        ...(contextNoteRaw !== undefined ? { contextNote: contextNoteRaw } : {}),
        ...(keywords && keywords.length > 0 ? { keywords } : {}),
        ...(paths ? { paths } : {}),
        reason
      });
    } else if (kindRaw === 'archive') {
      const moduleId = String(rec.moduleId || rec.id || '').trim();
      const target = existingById.get(moduleId);
      if (!target || target.status === 'archived') continue;
      proposals.push({
        key: nextKey('archive'),
        kind: 'archive',
        moduleId: target.id,
        name: target.name,
        reason
      });
    }
    if (proposals.length >= 12) break;
  }

  return {
    source: 'cli',
    engineLabel,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 80) : '',
    proposals
  };
}

function splitNameParts(name: string): string[] {
  return String(name || '')
    .split(/[\s,，、;；/\\|_\-()（）]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
}

export function buildLocalModuleSyncProposals(input: ModuleSyncInput): ModuleSyncResult {
  const proposals: ModuleSyncProposal[] = [];
  const now = input.now;
  let seq = 0;
  const nextKey = (kind: string) => `local_${kind}_${++seq}`;
  const activeModules = input.modules.filter((m) => m && m.status !== 'archived');
  const allModulePaths = input.modules.flatMap((m) => (Array.isArray(m.paths) ? m.paths : []));
  const claimedPaths: string[] = [];

  // 1) 已有模块：修复失效路径 / 移除失效路径 / 建议归档
  for (const mod of activeModules) {
    const paths = Array.isArray(mod.paths) ? mod.paths.filter(Boolean) : [];
    const missing = (input.health.moduleHealth[mod.id]?.missingPaths || []).slice();
    if (missing.length === 0) {
      if (isModuleStale(mod, now)) {
        proposals.push({
          key: nextKey('archive'),
          kind: 'archive',
          moduleId: mod.id,
          name: mod.name,
          reason: `超过 ${MODULE_STALE_DAYS} 天没用到，建议先收进已归档`
        });
      }
      continue;
    }
    const repaired: string[] = [];
    const stillMissing: string[] = [];
    for (const mp of missing) {
      const base = path.basename(mp).toLowerCase();
      const hit = input.dirs.find(
        (d) => d.name.toLowerCase() === base && !repaired.some((r) => normalizePathForCompare(r) === normalizePathForCompare(d.path))
      );
      if (hit) repaired.push(hit.path);
      else stillMissing.push(mp);
    }
    const validPaths = paths.filter((p) => !missing.includes(p));
    const nextPaths = Array.from(new Set([...validPaths, ...repaired]));
    if (nextPaths.length === 0) {
      proposals.push({
        key: nextKey('archive'),
        kind: 'archive',
        moduleId: mod.id,
        name: mod.name,
        reason: '绑定的路径都失效了，建议先归档，之后可随时恢复'
      });
      continue;
    }
    const existingNote = normalizeModuleContextNote(mod.contextNote);
    if (repaired.length > 0) {
      claimedPaths.push(...repaired);
      proposals.push({
        key: nextKey('update'),
        kind: 'update',
        moduleId: mod.id,
        name: mod.name,
        ...(existingNote ? { contextNote: existingNote } : {}),
        paths: nextPaths,
        reason: `建议按同名文件夹找回 ${repaired.length} 条失效文件`
      });
    } else if (stillMissing.length > 0) {
      proposals.push({
        key: nextKey('update'),
        kind: 'update',
        moduleId: mod.id,
        name: mod.name,
        ...(existingNote ? { contextNote: existingNote } : {}),
        paths: nextPaths,
        reason: `建议移除 ${stillMissing.length} 条失效文件`
      });
    }
  }

  // 2) 尚未纳入模块的新目录 / 技能目录
  const existingNames = new Set(input.modules.map((m) => m.name.trim().toLowerCase()));
  const childNamesByParent = new Map<string, string[]>();
  for (const d of input.dirs) {
    const parent = normalizePathForCompare(path.dirname(d.path));
    const arr = childNamesByParent.get(parent) || [];
    arr.push(d.name);
    childNamesByParent.set(parent, arr);
  }
  const candidates = input.dirs
    .filter((d) => d.kind !== 'file')
    .filter((d) => d.kind === 'skill' || d.depth === 1)
    .filter((d) => !isPathCoveredByModules(d.path, allModulePaths.concat(claimedPaths)))
    .filter((d) => !existingNames.has(d.name.trim().toLowerCase()))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'skill' ? -1 : 1;
      if (a.depth !== b.depth) return a.depth - b.depth;
      return a.relPath.localeCompare(b.relPath);
    })
    .slice(0, 6);
  for (const dir of candidates) {
    const childNames = childNamesByParent.get(normalizePathForCompare(dir.path)) || [];
    const keywords = Array.from(
      new Set([dir.name, ...splitNameParts(dir.name), ...childNames.slice(0, 4)].map((x) => x.trim()).filter(Boolean))
    ).slice(0, 8);
    proposals.push({
      key: nextKey('add'),
      kind: 'add',
      name: dir.name.slice(0, 24),
      ...(keywords.length > 0 ? { keywords } : {}),
      paths: [dir.path],
      reason: dir.kind === 'skill'
        ? `发现还没纳入模块的新子文件夹「${dir.name}」`
        : `主工作文件夹里发现新文件夹「${dir.name}」`
    });
    existingNames.add(dir.name.trim().toLowerCase());
  }

  return {
    source: 'local',
    summary: proposals.length > 0 ? `当前未连接 AI，已先按本地规则整理出 ${proposals.length} 条建议` : '当前模块与文件夹一致，暂无新建议',
    proposals
  };
}

export interface CollectModuleSyncOptions {
  task: PlannerTask;
  parentTask?: PlannerTask;
  engine?: 'claude' | 'agy' | 'codex' | 'auto';
  homeDir?: string;
  pathEnv?: string;
  skipCli?: boolean;
  now?: number;
}

export async function collectModuleSyncProposalsAsync(
  opts: CollectModuleSyncOptions
): Promise<ModuleSyncResult> {
  const now = opts.now ?? Date.now();
  const roots = getEffectiveRootLinks(opts.task, opts.parentTask);
  const modules = Array.isArray(opts.task.activeModules) ? opts.task.activeModules : [];
  const [dirs, health, extra] = await Promise.all([
    collectShallowDirectoryTreeAsync(roots),
    checkTaskModulesHealthAsync(opts.task, opts.parentTask, now),
    collectModuleSyncContextAsync(roots, opts.task)
  ]);
  const input: ModuleSyncInput = {
    taskTitle: opts.task.title || '',
    ...(opts.task.description ? { taskDescription: opts.task.description } : {}),
    roots,
    dirs,
    modules,
    health,
    now,
    docSummaries: extra.docSummaries,
    gitLog: extra.gitLog,
    recentDialogs: extra.recentDialogs
  };
  const localResult = buildLocalModuleSyncProposals(input);
  if (opts.skipCli) return localResult;
  const cli = resolveAvailableAnalysisCli(
    'claude',
    opts.homeDir ?? os.homedir(),
    opts.pathEnv ?? process.env.PATH ?? ''
  );
  if (!cli) {
    return {
      ...localResult,
      fallbackNotice: '未检测到本机可用的 Claude Code CLI，已改用本地规则整理建议（未使用 AI）'
    };
  }
  try {
    const prompt = buildModuleSyncPrompt(input);
    const raw = await runCliAnalysisPrompt(
      cli,
      prompt,
      os.tmpdir(),
      Math.min(DEFAULT_CLI_ANALYSIS_TIMEOUT_MS, 120_000),
      `modsync:${opts.task.id}:${now}`
    );
    const parsed = parseModuleSyncProposals(raw, input, cli.label);
    if (parsed) return parsed;
    return {
      ...localResult,
      fallbackNotice: `${cli.label} 返回的内容没能解析，已改用本地规则整理建议（未使用 AI）`
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ...localResult,
      fallbackNotice: `AI 扫描没成功（${message}），已改用本地规则整理建议（未使用 AI）`
    };
  }
}
