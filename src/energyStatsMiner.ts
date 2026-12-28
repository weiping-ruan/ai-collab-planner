import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as readline from 'readline';
import { getEnergyDataDir, normalizeEnergyProfile, resolveMergedKey } from './energyProfileStore';
import {
  EnergyAlertLevel,
  EnergyAlertStatus,
  EnergyCategoryBreakdown,
  EnergyConnectedProject,
  EnergyDiagnostics,
  EnergyGranularity,
  EnergyProfile,
  EnergyProjectRow,
  EnergySessionDetail,
  EnergyStatsPayload,
  EnergyTrendBucket
} from './energyTypes';

export interface ComputeEnergyStatsOptions {
  homeDir: string;
  /** 配置与缓存目录，默认为 <homeDir>/.ai-collab-planner */
  baseDir?: string;
  profile: EnergyProfile;
  granularity: EnergyGranularity;
  /** 本地 YYYY-MM-DD，省略默认今天 */
  anchorDate?: string;
  forceRefresh?: boolean;
  connectedProjects?: EnergyConnectedProject[];
  /** 测试注入当前时间戳（毫秒），默认 Date.now() */
  now?: number;
}

const UNCATEGORIZED_CATEGORY = { id: 'uncategorized', name: '未分类', colorToken: 'purple' };
const BG_TOOL_MARKERS = ['delegate_claude', 'run_command'];
const NORMAL_EVENT_GAP_MS = 30_000;
const MAX_BG_GAP_MS = 3600_000;
const SHORT_SESSION_FLOOR_MS = 60_000;
const RATIO_EPSILON = 1e-9;

interface TranscriptLogData {
  segments: Array<[number, number, 1?]>;
  turnCount: number;
  includesBackgroundWork: boolean;
  userTimesSec: number[];
}

interface CacheEntry extends TranscriptLogData {
  mtimeMs: number;
  size: number;
}

interface CacheFile {
  version: 1;
  conversations: Record<string, CacheEntry>;
}

interface SummaryRow {
  conversation_id: string;
  title: string;
  preview: string;
  workspace_uris: string;
  parent_conversation_id: string;
  project_id: string;
  app_data_dir: string;
}

interface ProjectConfigInfo {
  id: string;
  name: string;
  folderPaths: string[];
  archived?: boolean;
}

interface DayPiece {
  dateKey: string;
  startMs: number;
  endMs: number;
}

interface SessionCalc {
  conversationId: string;
  title: string;
  rawKey: string;
  canonicalKey: string;
  connectedLibraryId?: string;
  turnCount: number;
  includesBackgroundWork: boolean;
  firstStartMs: number;
  lastEndMs: number;
  pieces: DayPiece[];
}

interface TrendBucketDef {
  key: string;
  label: string;
  subLabel?: string;
  anchorDate: string;
  drillGranularity?: 'day' | 'week';
  startMs: number;
  endMs: number;
}

interface PeriodDef {
  granularity: EnergyGranularity;
  anchorDate: string;
  periodStartMs: number;
  periodEndMs: number;
  prevAnchorDate: string;
  nextAnchorDate: string;
  canGoNext: boolean;
  periodLabel: string;
  trendBuckets: TrendBucketDef[];
}

// ---------------------------------------------------------------------------
// 日期与时间（严格按本机本地时区处理）
// ---------------------------------------------------------------------------

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseLocalDateMs(dateKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d, 0, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt.getTime();
}

function isValidDateKey(dateKey: string): boolean {
  return parseLocalDateMs(dateKey) !== null;
}

function addDaysKey(dateKey: string, days: number): string {
  const ms = parseLocalDateMs(dateKey);
  if (ms === null) return dateKey;
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return localDateKey(d);
}

/** 自然周（周一至周日）的周一日期 */
function startOfWeekKey(dateKey: string): string {
  const ms = parseLocalDateMs(dateKey);
  if (ms === null) return dateKey;
  const d = new Date(ms);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return localDateKey(d);
}

function formatDateLabel(dateKey: string): string {
  const ms = parseLocalDateMs(dateKey);
  if (ms === null) return dateKey;
  const d = new Date(ms);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function formatWeekday(dateKey: string): string {
  const ms = parseLocalDateMs(dateKey);
  if (ms === null) return '';
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(ms).getDay()];
}

function formatMonthDay(dateKey: string): string {
  const ms = parseLocalDateMs(dateKey);
  if (ms === null) return dateKey;
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function buildPeriodDef(granularity: EnergyGranularity, anchorDate: string, todayKey: string): PeriodDef {
  if (granularity === 'week') {
    const weekStart = startOfWeekKey(anchorDate);
    const weekStartMs = parseLocalDateMs(weekStart) ?? Date.now();
    const weekEndKey = addDaysKey(weekStart, 7);
    const weekEndMs = parseLocalDateMs(weekEndKey) ?? weekStartMs;
    const weekStartDate = new Date(weekStartMs);
    const weekEndDate = new Date(parseLocalDateMs(addDaysKey(weekStart, 6)) ?? weekStartMs);
    const sameYear = weekStartDate.getFullYear() === weekEndDate.getFullYear();
    const periodLabel = sameYear
      ? `${weekStartDate.getFullYear()}年${weekStartDate.getMonth() + 1}月${weekStartDate.getDate()}日 - ${weekEndDate.getMonth() + 1}月${weekEndDate.getDate()}日`
      : `${weekStartDate.getFullYear()}年${weekStartDate.getMonth() + 1}月${weekStartDate.getDate()}日 - ${weekEndDate.getFullYear()}年${weekEndDate.getMonth() + 1}月${weekEndDate.getDate()}日`;
    const trendBuckets: TrendBucketDef[] = [];
    for (let i = 0; i < 7; i += 1) {
      const dayKey = addDaysKey(weekStart, i);
      const startMs = parseLocalDateMs(dayKey);
      const endMs = parseLocalDateMs(addDaysKey(dayKey, 1));
      if (startMs === null || endMs === null) continue;
      trendBuckets.push({
        key: `day:${dayKey}`,
        label: formatWeekday(dayKey),
        subLabel: formatMonthDay(dayKey),
        anchorDate: dayKey,
        drillGranularity: 'day',
        startMs,
        endMs
      });
    }
    return {
      granularity,
      anchorDate: weekStart,
      periodStartMs: weekStartMs,
      periodEndMs: weekEndMs,
      prevAnchorDate: addDaysKey(weekStart, -7),
      nextAnchorDate: addDaysKey(weekStart, 7),
      canGoNext: weekStart < startOfWeekKey(todayKey),
      periodLabel,
      trendBuckets
    };
  }

  if (granularity === 'total') {
    const currentWeekStart = startOfWeekKey(anchorDate);
    const trendBuckets: TrendBucketDef[] = [];
    for (let i = 11; i >= 0; i -= 1) {
      const ws = addDaysKey(currentWeekStart, -7 * i);
      const we = addDaysKey(ws, 7);
      const startMs = parseLocalDateMs(ws);
      const endMs = parseLocalDateMs(we);
      if (startMs === null || endMs === null) continue;
      const sundayKey = addDaysKey(ws, 6);
      trendBuckets.push({
        key: `week:${ws}`,
        label: `${formatMonthDay(ws)} 周`,
        subLabel: `${formatMonthDay(ws)} ~ ${formatMonthDay(sundayKey)}`,
        anchorDate: ws,
        drillGranularity: 'week',
        startMs,
        endMs
      });
    }
    return {
      granularity,
      anchorDate,
      periodStartMs: -Infinity,
      periodEndMs: Infinity,
      prevAnchorDate: anchorDate,
      nextAnchorDate: anchorDate,
      canGoNext: false,
      periodLabel: `全部历史（截至 ${formatDateLabel(anchorDate)}）`,
      trendBuckets
    };
  }

  const dayStartMs = parseLocalDateMs(anchorDate) ?? Date.now();
  const dayEndMs = parseLocalDateMs(addDaysKey(anchorDate, 1)) ?? dayStartMs + 24 * 3600 * 1000;
  const d = new Date(dayStartMs);
  const trendBuckets: TrendBucketDef[] = [];
  for (let h = 0; h < 24; h += 1) {
    const startMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0, 0).getTime();
    const endMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1, 0, 0, 0).getTime();
    trendBuckets.push({
      key: `hour:${anchorDate}:${h}`,
      label: `${pad2(h)}:00`,
      anchorDate,
      startMs,
      endMs
    });
  }
  return {
    granularity,
    anchorDate,
    periodStartMs: dayStartMs,
    periodEndMs: dayEndMs,
    prevAnchorDate: addDaysKey(anchorDate, -1),
    nextAnchorDate: addDaysKey(anchorDate, 1),
    canGoNext: anchorDate < todayKey,
    periodLabel: formatDateLabel(anchorDate),
    trendBuckets
  };
}

function overlapMs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const s = Math.max(aStart, bStart);
  const e = Math.min(aEnd, bEnd);
  return e > s ? e - s : 0;
}

// ---------------------------------------------------------------------------
// 本地只读 SQLite 查询与 workspace URI 解码（不跨目录依赖）
// ---------------------------------------------------------------------------

export function decodeWorkspaceUri(uri: string): string | null {
  const raw = String(uri || '').trim();
  if (!raw) return null;
  try {
    const withoutScheme = raw.startsWith('file://') ? raw.slice('file://'.length) : raw;
    return path.resolve(decodeURIComponent(withoutScheme));
  } catch {
    return null;
  }
}

function queryAgyWorkspaceSqlite(dbPath: string, sql: string): string | null {
  try {
    return execFileSync('sqlite3', ['-readonly', '-json', dbPath, sql], {
      encoding: 'utf8',
      timeout: 3000,
      maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch {
    // 另一个进程（如 Antigravity IDE）锁库或 journal 受限时，-readonly 可能失败，改用 immutable 只读 URI 重试
    try {
      const encoded = encodeURI(path.resolve(dbPath)).replace(/\?/g, '%3F').replace(/#/g, '%23');
      return execFileSync('sqlite3', ['-json', `file:${encoded}?mode=ro&immutable=1`, sql], {
        encoding: 'utf8',
        timeout: 3000,
        maxBuffer: 8 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch {
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// SQLite 摘要库读取与过滤
// ---------------------------------------------------------------------------

function loadSummaryRows(homeDir: string): SummaryRow[] {
  const dbPath = path.join(homeDir, '.gemini', 'antigravity', 'conversation_summaries.db');
  if (!fs.existsSync(dbPath)) return [];
  const pragma = queryAgyWorkspaceSqlite(dbPath, 'PRAGMA table_info(conversation_summaries)');
  if (!pragma) return [];
  let cols = new Set<string>();
  try {
    const parsed = JSON.parse(pragma || '[]') as Array<{ name?: string }>;
    cols = new Set(parsed.map((c) => String(c?.name || '')));
  } catch {
    return [];
  }
  if (!cols.has('conversation_id')) return [];
  const select = (col: string): string => (cols.has(col) ? col : `'' AS ${col}`);
  const sql = `SELECT conversation_id, ${select('title')}, ${select('preview')}, ${select('workspace_uris')}, ${select('parent_conversation_id')}, ${select('project_id')}, ${select('app_data_dir')} FROM conversation_summaries`;
  const out = queryAgyWorkspaceSqlite(dbPath, sql);
  if (!out) return [];
  try {
    const raw = JSON.parse(out || '[]') as Array<Record<string, unknown>>;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((r) => r && typeof r === 'object')
      .map((r) => ({
        conversation_id: typeof r.conversation_id === 'string' ? r.conversation_id : String(r.conversation_id ?? ''),
        title: typeof r.title === 'string' ? r.title : String(r.title ?? ''),
        preview: typeof r.preview === 'string' ? r.preview : String(r.preview ?? ''),
        workspace_uris: typeof r.workspace_uris === 'string' ? r.workspace_uris : String(r.workspace_uris ?? ''),
        parent_conversation_id:
          typeof r.parent_conversation_id === 'string'
            ? r.parent_conversation_id
            : String(r.parent_conversation_id ?? ''),
        project_id: typeof r.project_id === 'string' ? r.project_id : String(r.project_id ?? ''),
        app_data_dir: typeof r.app_data_dir === 'string' ? r.app_data_dir : String(r.app_data_dir ?? '')
      }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// 增量缓存
// ---------------------------------------------------------------------------

export function getEnergyStatsCachePath(homeDir: string, baseDir?: string): string {
  return path.join(getEnergyDataDir(homeDir, baseDir), 'energy-stats-cache.json');
}

function loadEnergyStatsCache(cachePath: string): CacheFile {
  try {
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as Partial<CacheFile>;
      if (parsed && typeof parsed === 'object' && parsed.conversations && typeof parsed.conversations === 'object') {
        return { version: 1, conversations: parsed.conversations as Record<string, CacheEntry> };
      }
    }
  } catch {
    // 缓存损坏时静默重扫
  }
  return { version: 1, conversations: {} };
}

function saveEnergyStatsCache(cachePath: string, cache: CacheFile): void {
  try {
    const dir = path.dirname(cachePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${cachePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(cache), 'utf8');
    fs.renameSync(tmp, cachePath);
  } catch {
    // 缓存写入失败不影响统计结果
  }
}

function isValidCacheEntry(entry: unknown): entry is CacheEntry {
  if (!entry || typeof entry !== 'object') return false;
  const e = entry as Partial<CacheEntry>;
  if (typeof e.mtimeMs !== 'number' || typeof e.size !== 'number') return false;
  if (!Array.isArray(e.segments)) return false;
  for (const seg of e.segments) {
    if (!Array.isArray(seg) || seg.length < 2) return false;
    if (typeof seg[0] !== 'number' || typeof seg[1] !== 'number') return false;
  }
  return typeof e.turnCount === 'number' && typeof e.includesBackgroundWork === 'boolean';
}

// ---------------------------------------------------------------------------
// 日志流式解析
// ---------------------------------------------------------------------------

function parseCreatedAtMs(raw: unknown): number | undefined {
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : undefined;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  return undefined;
}

function recordHasToolOrCommand(rec: Record<string, unknown>): boolean {
  if (Array.isArray(rec.tool_calls) && rec.tool_calls.length > 0) return true;
  const content = typeof rec.content === 'string' ? rec.content : '';
  if (BG_TOOL_MARKERS.some((m) => content.includes(m))) return true;
  if (Array.isArray(rec.tool_calls)) {
    try {
      const s = JSON.stringify(rec.tool_calls);
      if (BG_TOOL_MARKERS.some((m) => s.includes(m))) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

async function parseTranscriptLog(filePath: string): Promise<TranscriptLogData | null> {
  const segments: Array<[number, number, 1?]> = [];
  const userTimesSec: number[] = [];
  let turnCount = 0;
  let includesBackgroundWork = false;

  let started = false;
  let curStartMs: number | null = null;
  let curEndMs: number | null = null;
  let prevType = '';
  let prevHadTool = false;
  let sawSystemMessage = false;

  const flushNormalSegment = () => {
    if (curStartMs !== null && curEndMs !== null) {
      segments.push([curStartMs / 1000, curEndMs / 1000]);
    }
  };

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let rec: Record<string, unknown>;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      rec = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    const type = typeof rec.type === 'string' ? rec.type : '';
    if (type === 'SYSTEM_MESSAGE') {
      sawSystemMessage = true;
      return;
    }
    if (type !== 'USER_INPUT' && type !== 'PLANNER_RESPONSE' && type !== 'GENERIC') return;
    const tsMs = parseCreatedAtMs(rec.created_at);
    if (tsMs === undefined) return;
    const source = typeof rec.source === 'string' ? rec.source : '';
    const isExplicitUser =
      type === 'USER_INPUT' && (source === '' || source === 'USER_EXPLICIT');
    if (!started) {
      if (!isExplicitUser) return;
      started = true;
    }

    const hadTool = (type === 'PLANNER_RESPONSE' || type === 'GENERIC') && recordHasToolOrCommand(rec);
    const isSystemResume = prevType === 'GENERIC' && type === 'PLANNER_RESPONSE' && sawSystemMessage;

    if (curStartMs === null || curEndMs === null) {
      curStartMs = tsMs;
      curEndMs = tsMs;
    } else if (tsMs < curEndMs) {
      // 乱序时间戳：保持区间连续覆盖
      if (tsMs < curStartMs) curStartMs = tsMs;
    } else {
      const gapMs = tsMs - curEndMs;
      if (gapMs <= NORMAL_EVENT_GAP_MS) {
        curEndMs = tsMs;
      } else {
        const protectedBg = (prevHadTool || isSystemResume) && gapMs <= MAX_BG_GAP_MS;
        flushNormalSegment();
        if (protectedBg) {
          segments.push([curEndMs / 1000, tsMs / 1000, 1]);
          includesBackgroundWork = true;
        }
        curStartMs = tsMs;
        curEndMs = tsMs;
      }
    }

    if (isExplicitUser) {
      turnCount += 1;
      userTimesSec.push(tsMs / 1000);
    }
    prevType = type;
    prevHadTool = hadTool;
    sawSystemMessage = false;
  };

  let stream: fs.ReadStream;
  try {
    stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  } catch {
    return null;
  }
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      processLine(String(line));
    }
  } catch {
    // 容错：保留已经解析出的部分
  } finally {
    rl.close();
    stream.destroy();
  }
  flushNormalSegment();

  return {
    segments,
    turnCount,
    includesBackgroundWork,
    userTimesSec
  };
}

// ---------------------------------------------------------------------------
// 活跃区间合并、保底与跨天拆分
// ---------------------------------------------------------------------------

function buildSessionIntervals(logData: TranscriptLogData, thresholdSec: number): Array<[number, number]> {
  if (logData.segments.length === 0) return [];
  const thresholdMs = thresholdSec * 1000;
  const segs = logData.segments
    .map((seg) => [Math.round(seg[0] * 1000), Math.round(seg[1] * 1000)] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  let curS = segs[0][0];
  let curE = segs[0][1];
  for (let i = 1; i < segs.length; i += 1) {
    const [ns, ne] = segs[i];
    if (ns - curE <= thresholdMs) {
      if (ne > curE) curE = ne;
    } else {
      merged.push([curS, curE]);
      curS = ns;
      curE = ne;
    }
  }
  merged.push([curS, curE]);
  const userTimesMs = (logData.userTimesSec || []).map((t) => Math.round(t * 1000));
  return merged.map(([s, e]) => {
    const containsUser = userTimesMs.some((t) => t >= s - 500 && t <= e + 500);
    if (containsUser && e - s < SHORT_SESSION_FLOOR_MS) {
      return [s, Math.max(e, s + SHORT_SESSION_FLOOR_MS)];
    }
    return [s, e];
  });
}

function splitByLocalDay(startMs: number, endMs: number): DayPiece[] {
  if (endMs <= startMs) {
    return [{ dateKey: localDateKey(new Date(startMs)), startMs, endMs }];
  }
  const pieces: DayPiece[] = [];
  let cur = startMs;
  while (cur < endMs) {
    const d = new Date(cur);
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
    const segEnd = Math.min(endMs, nextMidnight);
    pieces.push({ dateKey: localDateKey(new Date(cur)), startMs: cur, endMs: segEnd });
    if (segEnd <= cur) break;
    cur = segEnd;
  }
  return pieces;
}

// ---------------------------------------------------------------------------
// 项目归属
// ---------------------------------------------------------------------------

export function normalizeEnergyDir(dir: string): string {
  let normalized = path.resolve(String(dir || '').trim());
  normalized = normalized.normalize('NFC');
  if (process.platform === 'darwin') normalized = normalized.toLowerCase();
  return normalized;
}

export function energyDirCanonicalKey(dir: string): string {
  return `dir:${normalizeEnergyDir(dir)}`;
}

function parseWorkspaceUris(raw: string): string[] {
  const text = String(raw || '').trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    }
    if (typeof parsed === 'string' && parsed.trim()) return [parsed];
  } catch {
    if (text.startsWith('file://')) return [text];
  }
  return [];
}

function extractFolderUris(resource: unknown): string[] {
  if (!resource || typeof resource !== 'object') return [];
  const rec = resource as Record<string, any>;
  const uris: unknown[] = [rec.folderUri];
  if (rec.gitFolder && typeof rec.gitFolder === 'object') {
    uris.push((rec.gitFolder as Record<string, unknown>).folderUri);
  }
  return uris.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
}

/** 去掉双引号字符串字面量，防止对话标题里恰好含 archived:true 导致误判 */
function isAgyAnnotationArchived(content: string): boolean {
  const withoutStrings = content.replace(/"(?:\\.|[^"\\])*"/g, '""');
  return /(?:^|[\s{,])archived\s*:\s*true\b/.test(withoutStrings);
}

function loadArchivedAgyConversationIds(homeDir: string): Set<string> {
  const archived = new Set<string>();
  const annDir = path.join(homeDir, '.gemini', 'antigravity', 'annotations');
  if (!fs.existsSync(annDir)) return archived;
  let files: string[] = [];
  try {
    files = fs.readdirSync(annDir).filter((f) => f.toLowerCase().endsWith('.pbtxt'));
  } catch {
    return archived;
  }
  for (const file of files) {
    try {
      const content = fs.readFileSync(path.join(annDir, file), 'utf8');
      if (isAgyAnnotationArchived(content)) {
        archived.add(file.slice(0, -'.pbtxt'.length));
      }
    } catch {
      // 单个标注文件读取失败时跳过
    }
  }
  return archived;
}

function loadAgyProjectConfigs(homeDir: string): { byId: Map<string, ProjectConfigInfo> } {
  const byId = new Map<string, ProjectConfigInfo>();
  const projectsDir = path.join(homeDir, '.gemini', 'config', 'projects');
  if (!fs.existsSync(projectsDir)) return { byId };
  let files: string[] = [];
  try {
    files = fs.readdirSync(projectsDir).filter((f) => f.toLowerCase().endsWith('.json'));
  } catch {
    return { byId };
  }
  for (const file of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(projectsDir, file), 'utf8')) as Record<string, any>;
      const id = (typeof parsed.id === 'string' ? parsed.id.trim() : '') || path.basename(file, path.extname(file));
      if (!id) continue;
      const resources = parsed.projectResources?.resources;
      const folderPaths: string[] = [];
      if (Array.isArray(resources)) {
        for (const resource of resources) {
          for (const uri of extractFolderUris(resource)) {
            const decoded = decodeWorkspaceUri(uri);
            if (decoded && !folderPaths.includes(decoded)) folderPaths.push(decoded);
          }
        }
      }
      const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
      const configArchived =
        parsed.archived === true ||
        (typeof parsed.archivedAt === 'string' && parsed.archivedAt.trim().length > 0);
      const info: ProjectConfigInfo = { id, name, folderPaths, ...(configArchived ? { archived: true } : {}) };
      byId.set(id, info);
    } catch {
      // 单个项目文件损坏时跳过
    }
  }
  return { byId };
}

function deriveDirDisplayName(dir: string): string {
  const resolved = path.resolve(dir);
  const segs = resolved.split(path.sep).filter(Boolean);
  const base = (segs[segs.length - 1] || '').trim();
  const parent = (segs[segs.length - 2] || '').trim();
  if (base && !/^\d+$/.test(base)) return base;
  if (parent && base) return `${parent}/${base}`;
  if (base) return base;
  return resolved;
}

function deriveNameFromKey(key: string): string {
  if (key.startsWith('dir:')) return deriveDirDisplayName(key.slice('dir:'.length));
  if (key.startsWith('agy:')) return `Antigravity 项目 ${key.slice('agy:'.length).slice(0, 8)}`;
  if (key === 'unassigned') return '临时对话 / 未归属';
  return key;
}

interface AttributionContext {
  configById: Map<string, ProjectConfigInfo>;
  connectedDirMap: Map<string, { name: string; libraryId?: string }>;
  connectedAgyMap: Map<string, string>;
}

function resolveAttribution(
  row: SummaryRow,
  ctx: AttributionContext
): { rawKey: string; autoName: string; connectedLibraryId?: string } {
  const pid = String(row.project_id || '').trim();
  const uris = parseWorkspaceUris(row.workspace_uris);
  const dirs: string[] = [];
  for (const uri of uris) {
    const decoded = decodeWorkspaceUri(uri);
    if (!decoded) continue;
    const normalized = normalizeEnergyDir(decoded);
    if (!dirs.includes(normalized)) dirs.push(normalized);
  }
  const cfg = pid ? ctx.configById.get(pid) : undefined;
  const isOutside = pid === 'outside-of-project';
  const isDefaultCli = pid === 'default-cli-project';
  // 第 1 级（主策略）：按 Antigravity 项目 project_id 独立聚合；default-cli-project 仅在有配置名称时走项目主键
  const useProjectKey = Boolean(pid) && !isOutside && (!isDefaultCli || Boolean(cfg?.name));
  if (useProjectKey) {
    const key = `agy:${pid}`;
    const configName = cfg?.name || '';
    const connectedName = ctx.connectedAgyMap.get(pid) || '';
    let workspaceName = '';
    if (dirs.length > 0) workspaceName = deriveDirDisplayName(dirs[0]);
    else if (cfg && cfg.folderPaths.length > 0) workspaceName = deriveDirDisplayName(cfg.folderPaths[0]);
    const autoName = configName || connectedName || workspaceName || `项目 (${pid.slice(0, 8)})`;
    return { rawKey: key, autoName };
  }
  // 第 2 级：outside-of-project 或无有效项目主键时，按目录聚合
  if (dirs.length > 0) {
    for (const dir of dirs) {
      const key = `dir:${dir}`;
      const conn = ctx.connectedDirMap.get(key);
      if (conn) {
        return {
          rawKey: key,
          autoName: conn.name || deriveDirDisplayName(dir),
          ...(conn.libraryId ? { connectedLibraryId: conn.libraryId } : {})
        };
      }
    }
    const firstDir = dirs[0];
    const key = `dir:${firstDir}`;
    return { rawKey: key, autoName: deriveDirDisplayName(firstDir) };
  }
  return { rawKey: 'unassigned', autoName: '临时对话 / 未归属' };
}

function buildConnectedDirMap(
  connected?: EnergyConnectedProject[]
): { dirMap: Map<string, { name: string; libraryId?: string }>; agyMap: Map<string, string> } {
  const dirMap = new Map<string, { name: string; libraryId?: string }>();
  const agyMap = new Map<string, string>();
  for (const item of connected || []) {
    if (!item || !item.name) continue;
    for (const dir of item.dirs || []) {
      if (!dir || !String(dir).trim()) continue;
      const key = energyDirCanonicalKey(dir);
      if (!dirMap.has(key)) {
        dirMap.set(key, { name: item.name, ...(item.libraryId ? { libraryId: item.libraryId } : {}) });
      }
    }
    for (const pid of item.agyProjectIds || []) {
      const id = String(pid || '').trim();
      if (id && !agyMap.has(id)) agyMap.set(id, item.name);
    }
  }
  return { dirMap, agyMap };
}

// ---------------------------------------------------------------------------
// 提示文案与格式化
// ---------------------------------------------------------------------------

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function formatDurationZh(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const totalMinutes = Math.round(sec / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h > 0 && m > 0) return `${h} 小时 ${m} 分`;
  if (h > 0) return `${h} 小时`;
  return `${m} 分钟`;
}

function buildBalanceHint(breakdown: EnergyCategoryBreakdown[], totalActiveSeconds: number): string {
  if (totalActiveSeconds <= 0) {
    return '这段时间还没有活跃对话记录，先用 Antigravity 聊几轮再回来看看。';
  }
  const ratioOf = (id: string) => breakdown.find((b) => b.categoryId === id)?.ratio || 0;
  const business = ratioOf('business');
  const tooling = ratioOf('tooling');
  const uncategorized = ratioOf('uncategorized');
  const pct = (r: number) => Math.round(r * 100);
  if (uncategorized > 0.3) {
    return `还有 ${pct(uncategorized)}% 的用时未分类，先给项目快速归类，精力去向会更清楚。`;
  }
  if (tooling > business && tooling - business >= 0.1) {
    return `工具开发投入偏高：工具 ${pct(tooling)}% vs 业务 ${pct(business)}%。`;
  }
  if (business > tooling) {
    return `业务推进是主力：业务 ${pct(business)}% vs 工具 ${pct(tooling)}%，节奏不错。`;
  }
  if (business === 0 && tooling === 0) {
    return '还没有给项目打上业务或工具分类，先快速归类看看精力去向。';
  }
  return `业务与工具投入较均衡：业务 ${pct(business)}% vs 工具 ${pct(tooling)}%。`;
}

function formatTimeRangeLabel(startMs: number, endMs: number): string {
  const s = new Date(startMs);
  const e = new Date(endMs);
  const hm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (localDateKey(s) === localDateKey(e)) return `${hm(s)} - ${hm(e)}`;
  const md = (d: Date) => `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm(d)}`;
  return `${md(s)} - ${md(e)}`;
}

// ---------------------------------------------------------------------------
// 防上头常驻预警判定
// ---------------------------------------------------------------------------

interface AlertWindowSums {
  totalSeconds: number;
  businessSeconds: number;
  toolingSeconds: number;
  uncategorizedSeconds: number;
}

function buildEnergyAlertStatus(
  profile: EnergyProfile,
  sums: AlertWindowSums,
  nowMs: number
): EnergyAlertStatus {
  const windowDays = profile.alertWindowDays;
  const totalSeconds = Math.max(0, sums.totalSeconds);
  const businessSeconds = Math.max(0, sums.businessSeconds);
  const toolingSeconds = Math.max(0, sums.toolingSeconds);
  const uncategorizedSeconds = Math.max(0, sums.uncategorizedSeconds);
  const businessRatio = totalSeconds > 0 ? round4(businessSeconds / totalSeconds) : 0;
  const toolingRatio = totalSeconds > 0 ? round4(toolingSeconds / totalSeconds) : 0;
  const uncategorizedRatio = totalSeconds > 0 ? round4(uncategorizedSeconds / totalSeconds) : 0;
  const pct = (r: number) => Math.round(r * 100);

  let level: EnergyAlertLevel;
  if (totalSeconds < profile.alertMinActiveMinutes * 60) {
    level = 'empty';
  } else if (
    toolingSeconds > 0 &&
    (toolingRatio >= profile.alertToolMaxRatio - RATIO_EPSILON ||
      round4(toolingRatio - businessRatio) >= profile.alertLeadGapRatio - RATIO_EPSILON)
  ) {
    level = 'warning';
  } else if (
    uncategorizedRatio >= 0.5 - RATIO_EPSILON &&
    businessRatio + toolingRatio < 0.5 - RATIO_EPSILON
  ) {
    level = 'unclassified';
  } else {
    level = 'normal';
  }

  let headline: string;
  let detailHint: string;
  if (level === 'warning') {
    headline = `工具占比 ${pct(toolingRatio)}% · 该推业务了`;
    detailHint = `近 ${windowDays} 天工具开发 ${formatDurationZh(toolingSeconds)}（${pct(toolingRatio)}%），业务推进仅 ${formatDurationZh(businessSeconds)}（${pct(businessRatio)}%）。只有把业务投入拉上来让比例恢复正常（或修正下方错分项目），顶部预警才会自动消除。`;
  } else if (level === 'unclassified') {
    headline = `近${windowDays}天 待归类项目较多`;
    detailHint = `近 ${windowDays} 天有 ${pct(uncategorizedRatio)}% 的用时（${formatDurationZh(uncategorizedSeconds)}）落在待归类项目上。点开精力统计给这些项目打上分类后，就能自动守护。`;
  } else if (level === 'empty') {
    headline = `近${windowDays}天 记录还不多`;
    detailHint = `近 ${windowDays} 天有效活跃时长还不到 ${profile.alertMinActiveMinutes} 分钟，样本太少，暂时不做提醒。`;
  } else {
    headline = `近${windowDays}天 业务 ${pct(businessRatio)}% · 工具 ${pct(toolingRatio)}%`;
    detailHint =
      businessSeconds === 0 && toolingSeconds === 0
        ? `近 ${windowDays} 天还没有业务或工具分类的活跃记录，给项目打标后就能更清楚地守护精力分配。`
        : `近 ${windowDays} 天业务推进 ${formatDurationZh(businessSeconds)}（${pct(businessRatio)}%），工具开发 ${formatDurationZh(toolingSeconds)}（${pct(toolingRatio)}%），节奏保持得不错。`;
  }

  return {
    level,
    windowDays,
    totalSeconds,
    businessSeconds,
    businessRatio,
    toolingSeconds,
    toolingRatio,
    uncategorizedSeconds,
    uncategorizedRatio,
    headline,
    detailHint,
    dismissible: false,
    lastUpdatedIso: new Date(nowMs).toISOString()
  };
}

// ---------------------------------------------------------------------------
// 主入口
// ---------------------------------------------------------------------------

export async function computeEnergyStats(options: ComputeEnergyStatsOptions): Promise<EnergyStatsPayload> {
  const homeDir = options.homeDir || os.homedir();
  const profile = normalizeEnergyProfile(options.profile);
  const nowMs = options.now ?? Date.now();
  const todayKey = localDateKey(new Date(nowMs));
  const granularity: EnergyGranularity =
    options.granularity === 'week' || options.granularity === 'total' ? options.granularity : 'day';
  const rawAnchor =
    options.anchorDate && isValidDateKey(options.anchorDate) ? options.anchorDate : todayKey;
  const period = buildPeriodDef(granularity, rawAnchor, todayKey);
  const thresholdSec = profile.idleThresholdMinutes * 60;

  const rows = loadSummaryRows(homeDir);
  const scannedTotal = rows.length;
  let excludedSubagents = 0;
  let excludedCli = 0;
  let skippedEmptyLogs = 0;
  let cacheHits = 0;

  const included: SummaryRow[] = [];
  for (const row of rows) {
    if (String(row.parent_conversation_id || '').trim() !== '') {
      excludedSubagents += 1;
      continue;
    }
    if (String(row.app_data_dir || '').trim() === 'antigravity-cli') {
      excludedCli += 1;
      continue;
    }
    if (String(row.title || '').trim().startsWith('Analyze batch #')) continue;
    included.push(row);
  }

  // 项目级活跃/归档判定：配置显式归档或该项目下已无任何未归档对话 → 整组排除；
  // 仍在用的活跃项目保留其全部对话（含日常归档的历史旧对话），避免历史投入缩水。
  const archivedConvIds = loadArchivedAgyConversationIds(homeDir);
  const configs = loadAgyProjectConfigs(homeDir);
  const projectGroups = new Map<string, { total: number; active: number }>();
  for (const row of included) {
    const pid = String(row.project_id || '').trim();
    const convId = String(row.conversation_id || '').trim();
    let group = projectGroups.get(pid);
    if (!group) {
      group = { total: 0, active: 0 };
      projectGroups.set(pid, group);
    }
    group.total += 1;
    if (!convId || !archivedConvIds.has(convId)) group.active += 1;
  }
  const archivedProjectIds = new Set<string>();
  for (const [pid, group] of projectGroups.entries()) {
    const configArchived = configs.byId.get(pid)?.archived === true;
    if (configArchived || group.active === 0) archivedProjectIds.add(pid);
  }
  const activeRows: SummaryRow[] = [];
  let excludedArchivedConversations = 0;
  for (const row of included) {
    const pid = String(row.project_id || '').trim();
    if (archivedProjectIds.has(pid)) {
      excludedArchivedConversations += 1;
      continue;
    }
    activeRows.push(row);
  }
  const excludedArchivedProjects = archivedProjectIds.size;

  const connectedMaps = buildConnectedDirMap(options.connectedProjects);
  const attributionCtx: AttributionContext = {
    configById: configs.byId,
    connectedDirMap: connectedMaps.dirMap,
    connectedAgyMap: connectedMaps.agyMap
  };

  const cachePath = getEnergyStatsCachePath(homeDir, options.baseDir);
  const prevCache = loadEnergyStatsCache(cachePath);
  const nextCache: Record<string, CacheEntry> = {};
  let cacheDirty = false;

  const autoNames = new Map<string, string>();
  const sessionsCalc: SessionCalc[] = [];

  for (const row of activeRows) {
    const convId = String(row.conversation_id || '').trim();
    if (!convId) continue;
    const logPath = path.join(
      homeDir,
      '.gemini',
      'antigravity',
      'brain',
      convId,
      '.system_generated',
      'logs',
      'transcript.jsonl'
    );
    let stat: fs.Stats | null = null;
    try {
      const s = fs.statSync(logPath);
      if (s.isFile()) stat = s;
    } catch {
      stat = null;
    }
    if (!stat) {
      skippedEmptyLogs += 1;
      continue;
    }

    const cached = prevCache.conversations[convId];
    let logData: TranscriptLogData | null = null;
    if (
      !options.forceRefresh &&
      isValidCacheEntry(cached) &&
      cached.mtimeMs === stat.mtimeMs &&
      cached.size === stat.size
    ) {
      logData = cached;
      cacheHits += 1;
      nextCache[convId] = cached;
    } else {
      const parsed = await parseTranscriptLog(logPath);
      if (parsed) {
        logData = parsed;
        nextCache[convId] = {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          segments: parsed.segments,
          turnCount: parsed.turnCount,
          includesBackgroundWork: parsed.includesBackgroundWork,
          userTimesSec: parsed.userTimesSec
        };
        cacheDirty = true;
      }
    }
    if (!logData || logData.segments.length === 0) {
      skippedEmptyLogs += 1;
      continue;
    }

    const attribution = resolveAttribution(row, attributionCtx);
    if (!autoNames.has(attribution.rawKey)) autoNames.set(attribution.rawKey, attribution.autoName);
    const canonicalKey = resolveMergedKey(profile.mergedInto, attribution.rawKey);
    if (!autoNames.has(canonicalKey)) autoNames.set(canonicalKey, attribution.autoName);

    const intervals = buildSessionIntervals(logData, thresholdSec);
    if (intervals.length === 0) {
      skippedEmptyLogs += 1;
      continue;
    }
    const pieces: DayPiece[] = [];
    for (const [s, e] of intervals) {
      for (const piece of splitByLocalDay(s, e)) pieces.push(piece);
    }
    const firstStartMs = intervals[0][0];
    const lastEndMs = intervals[intervals.length - 1][1];
    sessionsCalc.push({
      conversationId: convId,
      title: String(row.title || '').trim() || String(row.preview || '').trim() || '未命名对话',
      rawKey: attribution.rawKey,
      canonicalKey,
      ...(attribution.connectedLibraryId ? { connectedLibraryId: attribution.connectedLibraryId } : {}),
      turnCount: logData.turnCount,
      includesBackgroundWork: Boolean(logData.includesBackgroundWork),
      firstStartMs,
      lastEndMs,
      pieces
    });
  }

  // 缓存只保留本次扫描到的会话，避免长期膨胀
  const prevKeys = Object.keys(prevCache.conversations);
  const nextKeys = Object.keys(nextCache);
  if (
    cacheDirty ||
    prevKeys.length !== nextKeys.length ||
    prevKeys.some((k) => !(k in nextCache))
  ) {
    saveEnergyStatsCache(cachePath, { version: 1, conversations: nextCache });
  }

  const hiddenSet = new Set(profile.hiddenProjects);
  const hiddenProjectList = Array.from(hiddenSet).map((key) => ({
    canonicalKey: key,
    displayName: profile.projectAliases[key] || autoNames.get(key) || deriveNameFromKey(key)
  }));

  const categoryMap = new Map(profile.categories.map((c) => [c.id, c] as const));
  const resolveCategory = (
    key: string
  ): { id: string; name: string; colorToken: string } => {
    const cid = profile.projectCategories[key];
    const cat = cid ? categoryMap.get(cid) : undefined;
    return cat
      ? { id: cat.id, name: cat.name, colorToken: cat.colorToken }
      : { ...UNCATEGORIZED_CATEGORY };
  };

  const visibleSessions = sessionsCalc.filter((s) => !hiddenSet.has(s.canonicalKey));

  // 防上头常驻预警：滚动近 N 天（含今天），按本地时区自然日窗口统计
  const alertWindowDays = profile.alertWindowDays;
  const windowStartMs =
    parseLocalDateMs(addDaysKey(todayKey, -(alertWindowDays - 1))) ??
    (parseLocalDateMs(todayKey) ?? nowMs) - (alertWindowDays - 1) * 24 * 3600 * 1000;
  const windowEndMs =
    parseLocalDateMs(addDaysKey(todayKey, 1)) ?? (parseLocalDateMs(todayKey) ?? nowMs) + 24 * 3600 * 1000;
  let alertTotalMs = 0;
  let alertBusinessMs = 0;
  let alertToolingMs = 0;
  let alertUncategorizedMs = 0;
  for (const session of visibleSessions) {
    const catId = resolveCategory(session.canonicalKey).id;
    for (const piece of session.pieces) {
      const ov = overlapMs(piece.startMs, piece.endMs, windowStartMs, windowEndMs);
      if (ov <= 0) continue;
      alertTotalMs += ov;
      if (catId === 'business') alertBusinessMs += ov;
      else if (catId === 'tooling') alertToolingMs += ov;
      else if (catId === 'uncategorized') alertUncategorizedMs += ov;
    }
  }
  const alertStatus = buildEnergyAlertStatus(
    profile,
    {
      totalSeconds: Math.round(alertTotalMs / 1000),
      businessSeconds: Math.round(alertBusinessMs / 1000),
      toolingSeconds: Math.round(alertToolingMs / 1000),
      uncategorizedSeconds: Math.round(alertUncategorizedMs / 1000)
    },
    nowMs
  );

  // 趋势桶（按毫秒累加，最后统一换算成秒）
  const bucketTotalMs = period.trendBuckets.map(() => 0);
  const bucketByCatMs = period.trendBuckets.map(() => new Map<string, number>());

  // 项目聚合
  const projectAgg = new Map<
    string,
    {
      activeSeconds: number;
      connectedLibraryId?: string;
      sessions: EnergySessionDetail[];
    }
  >();
  const unionIntervals: Array<[number, number]> = [];

  for (const session of visibleSessions) {
    const cat = resolveCategory(session.canonicalKey);
    let sessionActiveMs = 0;
    for (const piece of session.pieces) {
      const ov = overlapMs(piece.startMs, piece.endMs, period.periodStartMs, period.periodEndMs);
      if (ov > 0) sessionActiveMs += ov;
      for (let i = 0; i < period.trendBuckets.length; i += 1) {
        const b = period.trendBuckets[i];
        const bov = overlapMs(piece.startMs, piece.endMs, b.startMs, b.endMs);
        if (bov > 0) {
          bucketTotalMs[i] += bov;
          const prev = bucketByCatMs[i].get(cat.id) || 0;
          bucketByCatMs[i].set(cat.id, prev + bov);
        }
      }
      const clipS = Math.max(piece.startMs, period.periodStartMs);
      const clipE = Math.min(piece.endMs, period.periodEndMs);
      if (clipE > clipS) unionIntervals.push([clipS, clipE]);
    }
    const sessionSeconds = Math.round(sessionActiveMs / 1000);
    if (sessionSeconds <= 0) continue;
    let agg = projectAgg.get(session.canonicalKey);
    if (!agg) {
      agg = { activeSeconds: 0, sessions: [] };
      projectAgg.set(session.canonicalKey, agg);
    }
    agg.activeSeconds += sessionSeconds;
    if (!agg.connectedLibraryId && session.connectedLibraryId) {
      agg.connectedLibraryId = session.connectedLibraryId;
    }
    agg.sessions.push({
      conversationId: session.conversationId,
      title: session.title,
      startIso: new Date(session.firstStartMs).toISOString(),
      endIso: new Date(session.lastEndMs).toISOString(),
      timeRangeLabel: formatTimeRangeLabel(session.firstStartMs, session.lastEndMs),
      activeSeconds: sessionSeconds,
      turnCount: session.turnCount,
      ...(session.includesBackgroundWork ? { includesBackgroundWork: true } : {})
    });
  }

  let totalActiveSeconds = 0;
  for (const agg of projectAgg.values()) totalActiveSeconds += agg.activeSeconds;

  const projects: EnergyProjectRow[] = Array.from(projectAgg.entries())
    .map(([key, agg]) => {
      const rawName = autoNames.get(key) || deriveNameFromKey(key);
      const displayName = profile.projectAliases[key] || rawName;
      const cat = resolveCategory(key);
      const mergedSources = Object.keys(profile.mergedInto)
        .filter((src) => resolveMergedKey(profile.mergedInto, src) === key)
        .map((src) => ({
          canonicalKey: src,
          displayName: profile.projectAliases[src] || autoNames.get(src) || deriveNameFromKey(src)
        }))
        .sort((a, b) => a.canonicalKey.localeCompare(b.canonicalKey));
      const sessions = agg.sessions
        .slice()
        .sort((a, b) => b.activeSeconds - a.activeSeconds || a.startIso.localeCompare(b.startIso));
      return {
        canonicalKey: key,
        displayName,
        rawName,
        categoryId: cat.id,
        categoryName: cat.name,
        colorToken: cat.colorToken,
        activeSeconds: agg.activeSeconds,
        ratio: totalActiveSeconds > 0 ? round4(agg.activeSeconds / totalActiveSeconds) : 0,
        sessionCount: sessions.length,
        mergedSources,
        ...(agg.connectedLibraryId ? { connectedLibraryId: agg.connectedLibraryId } : {}),
        sessions
      };
    })
    .sort((a, b) => b.activeSeconds - a.activeSeconds || a.displayName.localeCompare(b.displayName, 'zh-Hans-CN'));

  const totalSessions = projects.reduce((sum, p) => sum + p.sessionCount, 0);

  // 分类占比（含未分类）
  const breakdownSource = [
    ...profile.categories.map((c) => ({ id: c.id, name: c.name, colorToken: c.colorToken as string })),
    { ...UNCATEGORIZED_CATEGORY }
  ];
  const breakdown: EnergyCategoryBreakdown[] = breakdownSource.map((cat) => {
    let activeSeconds = 0;
    let projectCount = 0;
    for (const p of projects) {
      if (p.categoryId === cat.id && p.activeSeconds > 0) {
        activeSeconds += p.activeSeconds;
        projectCount += 1;
      }
    }
    return {
      categoryId: cat.id,
      name: cat.name,
      colorToken: cat.colorToken,
      activeSeconds,
      ratio: totalActiveSeconds > 0 ? round4(activeSeconds / totalActiveSeconds) : 0,
      projectCount
    };
  });

  const trendBuckets: EnergyTrendBucket[] = period.trendBuckets.map((b, i) => {
    const byCategory: Record<string, number> = {};
    for (const [cid, ms] of bucketByCatMs[i].entries()) {
      const sec = Math.round(ms / 1000);
      if (sec > 0) byCategory[cid] = sec;
    }
    return {
      key: b.key,
      label: b.label,
      ...(b.subLabel ? { subLabel: b.subLabel } : {}),
      anchorDate: b.anchorDate,
      ...(b.drillGranularity ? { drillGranularity: b.drillGranularity } : {}),
      totalSeconds: Math.round(bucketTotalMs[i] / 1000),
      byCategory
    };
  });

  // 去重后的真实在线时长（合并所有非隐藏项目重叠区间）
  unionIntervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let unionMs = 0;
  let curUnionS: number | null = null;
  let curUnionE: number | null = null;
  for (const [s, e] of unionIntervals) {
    if (curUnionS === null || curUnionE === null) {
      curUnionS = s;
      curUnionE = e;
    } else if (s <= curUnionE) {
      if (e > curUnionE) curUnionE = e;
    } else {
      unionMs += curUnionE - curUnionS;
      curUnionS = s;
      curUnionE = e;
    }
  }
  if (curUnionS !== null && curUnionE !== null) unionMs += curUnionE - curUnionS;
  const dedupedOnlineSeconds = Math.round(unionMs / 1000);
  const showParallelHint =
    totalActiveSeconds > 0 && (totalActiveSeconds - dedupedOnlineSeconds) / totalActiveSeconds > 0.1;

  const diagnostics: EnergyDiagnostics = {
    excludedArchivedProjects,
    excludedArchivedConversations,
    excludedSubagents,
    excludedCli,
    skippedEmptyLogs,
    scannedTotal,
    cacheHits,
    lastUpdatedIso: new Date(nowMs).toISOString()
  };

  return {
    granularity,
    anchorDate: period.anchorDate,
    periodLabel: period.periodLabel,
    prevAnchorDate: period.prevAnchorDate,
    nextAnchorDate: period.nextAnchorDate,
    canGoNext: period.canGoNext,
    totalActiveSeconds,
    dedupedOnlineSeconds,
    showParallelHint,
    totalProjects: projects.length,
    totalSessions,
    idleThresholdMinutes: profile.idleThresholdMinutes,
    categories: profile.categories.map((c) => ({ ...c })),
    breakdown,
    balanceHint: buildBalanceHint(breakdown, totalActiveSeconds),
    trendBuckets,
    projects,
    hiddenProjectList,
    diagnostics,
    alertStatus,
    alertSettings: {
      alertWindowDays: profile.alertWindowDays,
      alertMinActiveMinutes: profile.alertMinActiveMinutes,
      alertToolMaxRatio: profile.alertToolMaxRatio,
      alertLeadGapRatio: profile.alertLeadGapRatio
    }
  };
}

/** 轻量预警摘要：复用同一套增量缓存扫描，只返回状态栏需要的 EnergyAlertStatus */
export async function computeEnergyAlertSummary(
  options: Omit<ComputeEnergyStatsOptions, 'granularity' | 'anchorDate'>
): Promise<EnergyAlertStatus> {
  const payload = await computeEnergyStats({ ...options, granularity: 'day' });
  return payload.alertStatus;
}
