import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  AiConfigArtifactItem,
  AiConfigDirDetection,
  AiConfigProjectHighlight,
  AiConfigScanSnapshot,
  AiConfigSkillItem,
  AiToolConfigKind,
  AiConfigToolSummary,
  PlannerTask,
  getEffectiveTaskProjectLinks,
  normalizeTaskProjectPath
} from './store';

export const AI_TOOL_LABELS: Record<AiToolConfigKind, string> = {
  claude: 'Claude Code',
  antigravity: 'Antigravity (agy)',
  codex: 'Codex',
  cursor: 'Cursor'
};

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'out-test',
  'release',
  'build',
  'backups',
  'brain',
  'scratch',
  'browser_sandbox',
  '.system_generated',
  'conversations',
  '.venv',
  '__pycache__',
  '.next'
]);

const MAX_READ_BYTES = 256 * 1024;
const SHELVED_SUFFIX_RE = /\.(disabled|off|bak|old|archived?)$/i;
const SHELVED_SEGMENT_RE = /(^|[\\/])(_?archive|archived|disabled|bak|停用|搁置)([\\/]|$)/i;

export interface ScanTaskAiConfigOptions {
  includeGlobal?: boolean;
  homeDir?: string;
  now?: number;
  /** 若当前为子主题，传入上级主主题以继承目录与炼金台规则配置 */
  parentTask?: PlannerTask;
}

export interface StudioLibraryIndex {
  version: number;
  updatedAt: number;
  skillUsageNotes: Record<string, string>;
  topicEnabledSkillKeys?: Record<string, string[]>;
  topicExtraDirs?: Record<string, string[]>;
  topicRuleHighlights?: Record<string, string[]>;
}

export function getStudioLibraryIndexPath(homeDir = process.env.HOME || os.homedir()): string {
  return path.join(homeDir, '.ai-library-studio', 'library-index.json');
}

const studioLibraryIndexCache = new Map<string, { sig: string; value: StudioLibraryIndex | null }>();

export function loadStudioLibraryIndexSafe(homeDir = process.env.HOME || os.homedir()): StudioLibraryIndex | null {
  try {
    const filePath = getStudioLibraryIndexPath(homeDir);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      studioLibraryIndexCache.delete(filePath);
      return null;
    }
    const sig = `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
    const hit = studioLibraryIndexCache.get(filePath);
    if (hit && hit.sig === sig) {
      return hit.value;
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<StudioLibraryIndex>;
    if (!raw || typeof raw !== 'object') {
      studioLibraryIndexCache.set(filePath, { sig, value: null });
      return null;
    }
    const parsed: StudioLibraryIndex = {
      version: typeof raw.version === 'number' ? raw.version : 1,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
      skillUsageNotes: raw.skillUsageNotes && typeof raw.skillUsageNotes === 'object' ? raw.skillUsageNotes : {},
      topicEnabledSkillKeys:
        raw.topicEnabledSkillKeys && typeof raw.topicEnabledSkillKeys === 'object' ? raw.topicEnabledSkillKeys : {},
      topicExtraDirs: raw.topicExtraDirs && typeof raw.topicExtraDirs === 'object' ? raw.topicExtraDirs : {},
      topicRuleHighlights:
        raw.topicRuleHighlights && typeof raw.topicRuleHighlights === 'object' ? raw.topicRuleHighlights : {}
    };
    studioLibraryIndexCache.set(filePath, { sig, value: parsed });
    return parsed;
  } catch {
    return null;
  }
}

export function matchesStudioSkillKey(
  candidateKey: string,
  skill: Pick<AiConfigSkillItem, 'key' | 'filePath'>
): boolean {
  if (!candidateKey) return false;
  if (candidateKey === skill.key) return true;
  if (skill.filePath) {
    const resolved = path.resolve(skill.filePath);
    if (candidateKey.endsWith(':' + resolved)) return true;
  }
  return false;
}

export function findStudioSkillNote(
  index: StudioLibraryIndex | null | undefined,
  skill: Pick<AiConfigSkillItem, 'key' | 'filePath'>
): string | undefined {
  if (!index?.skillUsageNotes) return undefined;
  const direct = index.skillUsageNotes[skill.key];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  if (skill.filePath) {
    const resolved = path.resolve(skill.filePath);
    for (const [k, v] of Object.entries(index.skillUsageNotes)) {
      if (typeof v === 'string' && v.trim() && k.endsWith(':' + resolved)) {
        return v.trim();
      }
    }
  }
  return undefined;
}

export function isSkillSuppliedByStudioIndex(
  index: StudioLibraryIndex | null | undefined,
  taskId: string,
  skill: Pick<AiConfigSkillItem, 'key' | 'filePath' | 'status'>
): boolean | undefined {
  if (skill.status !== 'active') return false;
  const keys = index?.topicEnabledSkillKeys?.[taskId];
  if (!Array.isArray(keys)) return undefined;
  return keys.some((k) => matchesStudioSkillKey(k, skill));
}

interface ScanTarget {
  rawPath: string;
  resolvedPath: string;
  title?: string;
  scope: 'project' | 'global';
  configFlavor?: AiToolConfigKind;
}

interface ParsedFrontmatter {
  fields: Record<string, string>;
  body: string;
}

function expandHomePath(rawPath: string, homeDir: string): string {
  const cleaned = (rawPath || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!cleaned) return '';
  if (cleaned === '~') return homeDir;
  if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    return path.join(homeDir, cleaned.slice(2));
  }
  return cleaned;
}

function safeStat(targetPath: string): fs.Stats | null {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

function safeReadText(filePath: string): string | null {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_READ_BYTES) return null;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function isShelvedFileOrDir(filePath: string): boolean {
  const base = path.basename(filePath);
  return SHELVED_SUFFIX_RE.test(base) || SHELVED_SEGMENT_RE.test(filePath);
}

function stripDisabledExt(name: string): string {
  return name.replace(SHELVED_SUFFIX_RE, '');
}

function walkFiles(
  rootDir: string,
  maxDepth: number,
  matcher: (fullPath: string, entryName: string) => boolean
): string[] {
  const results: string[] = [];
  const visit = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.isSymbolicLink()) continue;
      const fullPath = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIR_NAMES.has(ent.name)) continue;
        visit(fullPath, depth + 1);
      } else if (ent.isFile() && matcher(fullPath, ent.name)) {
        results.push(fullPath);
      }
    }
  };
  visit(rootDir, 0);
  return results;
}

function parseFrontmatterAndBody(raw: string): ParsedFrontmatter {
  const normalized = (raw || '').replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { fields: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---', 4);
  if (endIdx < 0) {
    return { fields: {}, body: normalized };
  }
  const fmBlock = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 4).replace(/^\n+/, '');
  const fields: Record<string, string> = {};
  let currentKey = '';
  for (const line of fmBlock.split('\n')) {
    const keyMatch = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (keyMatch) {
      currentKey = keyMatch[1].trim().toLowerCase();
      let val = keyMatch[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!/^(\||>)[+-]?$/.test(val)) {
        fields[currentKey] = val;
      } else {
        fields[currentKey] = '';
      }
    } else if (currentKey && /^\s+/.test(line)) {
      const extra = line.trim();
      if (extra) {
        fields[currentKey] = fields[currentKey] ? `${fields[currentKey]} ${extra}` : extra;
      }
    }
  }
  return { fields, body };
}

function cleanInlineMarkdown(line: string): string {
  return line
    .replace(/^#+\s*/, '')
    .replace(/^[-*+]\s*/, '')
    .replace(/^\d+\.\s*/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function truncateText(text: string, maxLen = 140): string {
  const compact = (text || '').replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1)}…`;
}

function extractRuleSummaryAndHighlights(
  raw: string,
  fm: ParsedFrontmatter
): { summary: string; highlights: Array<{ title: string; detail: string }> } {
  const highlights: Array<{ title: string; detail: string }> = [];
  const seenDetails = new Set<string>();
  const lines = fm.body.split('\n');
  let currentHeading = '';
  let fallbackDesc = fm.fields.description || '';

  const redlineRe = /(禁止|严禁|红线|必须|务必|注意|规范|约定|绝对|切勿|不要|验收|保护|never|must|critical|important|do not)/i;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('<!--') || trimmed.startsWith('```')) continue;
    const hMatch = /^#{1,3}\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      currentHeading = cleanInlineMarkdown(hMatch[1]);
      continue;
    }
    const clean = cleanInlineMarkdown(trimmed);
    if (!clean || clean.length < 6) continue;
    if (!fallbackDesc) fallbackDesc = clean;
    if (redlineRe.test(clean) && !seenDetails.has(clean)) {
      seenDetails.add(clean);
      highlights.push({
        title: currentHeading || '规则要点',
        detail: truncateText(clean, 160)
      });
      if (highlights.length >= 4) break;
    }
  }

  if (highlights.length === 0 && fallbackDesc) {
    highlights.push({
      title: currentHeading || '规则说明',
      detail: truncateText(fallbackDesc, 160)
    });
  }

  const summaryParts: string[] = [];
  if (fm.fields.trigger) {
    summaryParts.push(`触发: ${fm.fields.trigger}`);
  }
  if (fm.fields.alwaysapply === 'true') {
    summaryParts.push('常驻生效');
  } else if (fm.fields.globs) {
    summaryParts.push(`路径匹配: ${fm.fields.globs}`);
  }
  if (fallbackDesc) {
    summaryParts.push(truncateText(fallbackDesc, 110));
  }

  return {
    summary: summaryParts.join(' · ') || '规则配置文件',
    highlights
  };
}

function deriveSkillMeta(
  filePath: string,
  raw: string,
  tool: AiToolConfigKind,
  kind: 'skill' | 'command' | 'agent'
): {
  name: string;
  description: string;
  triggerHint: string;
  slashCommand?: string;
} {
  const parsed = parseFrontmatterAndBody(raw);
  const fm = parsed.fields;
  const baseNoExt = stripDisabledExt(path.basename(filePath)).replace(/\.md$/i, '');
  const fallbackName =
    baseNoExt.toLowerCase() === 'skill'
      ? path.basename(path.dirname(filePath)).replace(SHELVED_SUFFIX_RE, '')
      : baseNoExt;
  const name = (fm.name || fallbackName || '未命名').trim();

  let desc = (fm.description || '').replace(/^(\||>)[+-]?\s*/, '').trim();
  if (!desc) {
    for (const line of parsed.body.split('\n')) {
      const cleaned = cleanInlineMarkdown(line);
      if (cleaned && cleaned.length >= 4 && !line.trim().startsWith('#')) {
        desc = cleaned;
        break;
      }
    }
  }
  desc = truncateText(desc || `${AI_TOOL_LABELS[tool]} ${kind} 说明文件`, 160);

  let slashCommand: string | undefined;
  const slashMatch = /(?:^|[\s`('"(\[])(\/[a-zA-Z][a-zA-Z0-9_-]{1,32})\b/.exec(`${fm.description || ''}\n${parsed.body.slice(0, 800)}`);
  if (kind === 'command') {
    slashCommand = `/${fallbackName}`;
  } else if (slashMatch) {
    slashCommand = slashMatch[1];
  }

  const triggerParts: string[] = [];
  if (kind === 'command') {
    triggerParts.push(`手动输入命令 ${slashCommand} 触发`);
  } else if (kind === 'agent') {
    triggerParts.push('作为子 Agent 委派或按职责自动调用');
  } else {
    const manualOnly =
      fm['disable-model-invocation'] === 'true' ||
      /仅在用户手动|手动点名|显式要求|manual only/i.test(`${fm.description || ''}\n${parsed.body.slice(0, 600)}`);
    if (manualOnly) {
      triggerParts.push(slashCommand ? `仅手动显式触发（${slashCommand} 或直接点名）` : '仅在手动显式点名要求时触发');
    } else {
      const useWhenMatch = /(?:Use when|Activate when|Trigger(?:ed)? when|当用户|在以下场景使用)[:：\s]*([^\n.。;；]+)/i.exec(
        `${fm.description || ''}\n${parsed.body.slice(0, 600)}`
      );
      if (useWhenMatch && useWhenMatch[1]) {
        triggerParts.push(`满足场景时自动匹配：${truncateText(useWhenMatch[1], 72)}`);
      } else {
        triggerParts.push('对话匹配其描述时由 AI 自动加载');
      }
      if (slashCommand) {
        triggerParts.push(`或输入 ${slashCommand}`);
      }
    }
  }
  if (fm['argument-hint']) {
    triggerParts.push(`参数: ${fm['argument-hint']}`);
  }

  return {
    name,
    description: desc,
    triggerHint: triggerParts.join(' · '),
    ...(slashCommand ? { slashCommand } : {})
  };
}

function detectDirectConfigFlavor(resolvedDir: string): { isGlobalDir: boolean; flavor?: AiToolConfigKind } {
  const norm = resolvedDir.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(resolvedDir).toLowerCase();
  if (norm.includes('/.gemini/antigravity') || norm.includes('/.gemini/config') || base === '.gemini' || base.includes('agy')) {
    return { isGlobalDir: true, flavor: 'antigravity' };
  }
  if (norm.endsWith('/.agents') || base === '.agents') {
    return { isGlobalDir: norm.includes('/.agents') && path.dirname(norm).split('/').length <= 4, flavor: 'antigravity' };
  }
  return { isGlobalDir: false };
}

export function scanTaskAiConfig(task: PlannerTask, options: ScanTaskAiConfigOptions = {}): AiConfigScanSnapshot {
  const homeDir = options.homeDir || process.env.HOME || os.homedir();
  const now = options.now ?? Date.now();
  const includeGlobal = options.includeGlobal !== undefined
    ? options.includeGlobal
    : task.aiConfig?.includeGlobal !== false;
  const manualShelved = new Set(task.aiConfig?.shelvedKeys || []);
  const plannerStateDir = path.resolve(path.join(homeDir, '.ai-collab-planner'));
  const studioIndex = loadStudioLibraryIndexSafe(homeDir);

  const targets: ScanTarget[] = [];
  const extraFilePaths: string[] = [];
  const seenResolved = new Set<string>();

  const rawLinks = getEffectiveTaskProjectLinks(task, options.parentTask);

  for (const lnk of rawLinks) {
    if (lnk.scanEnabled === false) continue;
    const cleaned = normalizeTaskProjectPath(lnk.path);
    if (!cleaned) continue;
    const expanded = path.resolve(expandHomePath(cleaned, homeDir));
    if (expanded === plannerStateDir || expanded.startsWith(plannerStateDir + path.sep)) continue;
    if (seenResolved.has(expanded)) continue;
    seenResolved.add(expanded);
    const info = detectDirectConfigFlavor(expanded);
    targets.push({
      rawPath: cleaned,
      resolvedPath: expanded,
      ...(lnk.title && lnk.title.trim() ? { title: lnk.title.trim() } : {}),
      scope: info.isGlobalDir ? 'global' : 'project',
      ...(info.flavor ? { configFlavor: info.flavor } : {})
    });
  }

  const extraDirCandidates = [
    ...(studioIndex?.topicExtraDirs?.[task.id] || []),
    ...(options.parentTask ? (studioIndex?.topicExtraDirs?.[options.parentTask.id] || []) : [])
  ];
  for (const rawExtra of extraDirCandidates) {
    const cleaned = normalizeTaskProjectPath(rawExtra);
    if (!cleaned) continue;
    const expanded = path.resolve(expandHomePath(cleaned, homeDir));
    if (expanded === plannerStateDir || expanded.startsWith(plannerStateDir + path.sep)) continue;
    if (seenResolved.has(expanded)) continue;
    const st = safeStat(expanded);
    if (!st) continue;
    seenResolved.add(expanded);
    if (st.isFile()) {
      extraFilePaths.push(expanded);
    } else if (st.isDirectory()) {
      targets.push({
        rawPath: cleaned,
        resolvedPath: expanded,
        title: `炼金台关联 · ${path.basename(expanded)}`,
        scope: 'project'
      });
    }
  }

  if (includeGlobal) {
    const globalCandidates: Array<{ dir: string; title: string; flavor: AiToolConfigKind }> = [
      { dir: path.join(homeDir, '.gemini', 'antigravity'), title: '本机 Antigravity 全局 (~/.gemini/antigravity)', flavor: 'antigravity' },
      { dir: path.join(homeDir, '.gemini', 'config'), title: '本机 Antigravity 插件配置 (~/.gemini/config)', flavor: 'antigravity' }
    ];
    for (const gc of globalCandidates) {
      const resolved = path.resolve(gc.dir);
      if (seenResolved.has(resolved)) continue;
      if (!safeStat(resolved)?.isDirectory()) continue;
      seenResolved.add(resolved);
      targets.push({
        rawPath: gc.dir,
        resolvedPath: resolved,
        title: gc.title,
        scope: 'global',
        configFlavor: gc.flavor
      });
    }
  }

  const skillMap = new Map<string, AiConfigSkillItem>();
  const artifactMap = new Map<string, AiConfigArtifactItem>();
  const projectHighlights: AiConfigProjectHighlight[] = [];
  const seenHighlightKeys = new Set<string>();
  const dirDetections: AiConfigDirDetection[] = [];
  const overviewSnippets: string[] = [];

  const extractProjectOverviewFromDir = (dirPath: string): string => {
    const pieces: string[] = [];
    const pkgPath = path.join(dirPath, 'package.json');
    const pkgRaw = safeReadText(pkgPath);
    if (pkgRaw) {
      try {
        const pkg = JSON.parse(pkgRaw) as Record<string, unknown>;
        const pName = typeof pkg.productName === 'string' ? pkg.productName.trim() : (typeof pkg.name === 'string' ? pkg.name.trim() : '');
        const pDesc = typeof pkg.description === 'string' ? pkg.description.trim() : '';
        if (pName && pDesc) pieces.push(`${pName}：${pDesc}`);
        else if (pDesc) pieces.push(pDesc);
      } catch {
        // ignore invalid package.json
      }
    }
    for (const docName of ['DESKTOP_APP_GUIDE.md', 'README.md']) {
      if (pieces.length >= 2) break;
      const docRaw = safeReadText(path.join(dirPath, docName));
      if (!docRaw) continue;
      for (const rawLine of docRaw.replace(/\r\n?/g, '\n').split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith('>') || line.startsWith('---') || line.startsWith('```') || line.startsWith('![')) continue;
        const cleaned = cleanInlineMarkdown(line);
        if (cleaned.length >= 12) {
          pieces.push(truncateText(cleaned, 140));
          break;
        }
      }
    }
    return truncateText(pieces.join('；'), 240);
  };

  const highlightIndexByKey = new Map<string, number>();
  const addHighlight = (item: AiConfigProjectHighlight) => {
    const fileKey = item.filePath ? path.resolve(item.filePath) : item.title;
    const hKey = `${item.tool}:${fileKey}`;
    const existingIdx = highlightIndexByKey.get(hKey);
    if (existingIdx !== undefined) {
      const existing = projectHighlights[existingIdx];
      if (existing && item.detail && !existing.detail.includes(item.detail)) {
        existing.detail = truncateText(`${existing.detail}；${item.detail}`, 220);
      }
      return;
    }
    const detailKey = `${item.tool}:${item.detail}`;
    if (seenHighlightKeys.has(detailKey)) return;
    seenHighlightKeys.add(detailKey);
    highlightIndexByKey.set(hKey, projectHighlights.length);
    projectHighlights.push(item);
  };

  for (const target of targets) {
    const st = safeStat(target.resolvedPath);
    const exists = Boolean(st && st.isDirectory());
    const det: AiConfigDirDetection = {
      path: target.rawPath,
      ...(target.title ? { title: target.title } : {}),
      scope: target.scope,
      exists,
      detectedTools: [],
      skillCount: 0,
      ruleCount: 0,
      shelvedCount: 0,
      mcpCount: 0,
      hookCount: 0
    };
    if (!exists) {
      dirDetections.push(det);
      continue;
    }

    const dirTools = new Set<AiToolConfigKind>();
    if (target.scope === 'project' && overviewSnippets.length < 2) {
      const ov = extractProjectOverviewFromDir(target.resolvedPath);
      if (ov) overviewSnippets.push(ov);
    }

    const recordSkill = (item: Omit<AiConfigSkillItem, 'sourcePath' | 'sourceTitle' | 'scope'> & { scope?: 'project' | 'global' }) => {
      const finalScope = item.scope || target.scope;
      const isManualShelved = manualShelved.has(item.key);
      const status: 'active' | 'shelved' = isManualShelved ? 'shelved' : item.status;
      const shelvedReason = isManualShelved ? (item.shelvedReason || '仅本主题已忽略（原工具照常生效）') : item.shelvedReason;
      const full: AiConfigSkillItem = {
        ...item,
        scope: finalScope,
        sourcePath: target.rawPath,
        ...(target.title ? { sourceTitle: target.title } : {}),
        status,
        ...(shelvedReason ? { shelvedReason } : {})
      };
      if (!skillMap.has(full.key)) {
        skillMap.set(full.key, full);
        dirTools.add(full.tool);
        if (full.status === 'shelved') det.shelvedCount += 1;
        else det.skillCount += 1;
      }
    };

    const recordArtifact = (item: Omit<AiConfigArtifactItem, 'sourcePath' | 'sourceTitle' | 'scope'> & { scope?: 'project' | 'global' }) => {
      const finalScope = item.scope || target.scope;
      const isManualShelved = manualShelved.has(item.key);
      const status: 'active' | 'shelved' = isManualShelved ? 'shelved' : item.status;
      const shelvedReason = isManualShelved ? (item.shelvedReason || '仅本主题已忽略（原工具照常生效）') : item.shelvedReason;
      const full: AiConfigArtifactItem = {
        ...item,
        scope: finalScope,
        sourcePath: target.rawPath,
        ...(target.title ? { sourceTitle: target.title } : {}),
        status,
        ...(shelvedReason ? { shelvedReason } : {})
      };
      if (!artifactMap.has(full.key)) {
        artifactMap.set(full.key, full);
        dirTools.add(full.tool);
        if (full.status === 'shelved') {
          det.shelvedCount += 1;
        } else {
          if (full.category === 'rule') det.ruleCount += 1;
          if (full.category === 'mcp') det.mcpCount += 1;
          if (full.category === 'hook') det.hookCount += 1;
        }
      }
    };

    const inspectRuleFile = (filePath: string, tool: AiToolConfigKind, forceGlobal?: boolean) => {
      const text = safeReadText(filePath);
      const shelvedByPath = isShelvedFileOrDir(filePath);
      const key = `${tool}:rule:${path.resolve(filePath)}`;
      if (text === null) return;
      const parsed = parseFrontmatterAndBody(text);
      const emptyContent = !text.trim();
      const status: 'active' | 'shelved' = shelvedByPath || emptyContent ? 'shelved' : 'active';
      const shelvedReason = shelvedByPath
        ? '文件名或目录标记为停用/归档'
        : emptyContent
          ? '规则文件内容为空'
          : undefined;
      const extracted = extractRuleSummaryAndHighlights(text, parsed);
      const scopeOverride = forceGlobal ? 'global' : target.scope;
      recordArtifact({
        key,
        tool,
        toolLabel: AI_TOOL_LABELS[tool],
        scope: scopeOverride,
        category: 'rule',
        name: path.basename(filePath),
        summary: extracted.summary,
        filePath,
        status,
        ...(shelvedReason ? { shelvedReason } : {})
      });
      if (status === 'active' && scopeOverride === 'project' && extracted.highlights.length > 0) {
        const picked = extracted.highlights.slice(0, 2);
        const firstHeading = picked[0].title;
        const mergedDetail = truncateText(picked.map((h) => h.detail).filter(Boolean).join('；'), 220);
        addHighlight({
          title: `${path.basename(filePath)}${firstHeading ? ` · ${firstHeading}` : ''}`,
          detail: mergedDetail,
          tool,
          toolLabel: AI_TOOL_LABELS[tool],
          filePath
        });
      }
    };

    const inspectSkillFile = (
      filePath: string,
      tool: AiToolConfigKind,
      kind: 'skill' | 'command' | 'agent',
      prefixTag?: string
    ) => {
      const text = safeReadText(filePath);
      if (text === null) return;
      const shelvedByPath = isShelvedFileOrDir(filePath);
      const emptyContent = !text.trim();
      const status: 'active' | 'shelved' = shelvedByPath || emptyContent ? 'shelved' : 'active';
      const shelvedReason = shelvedByPath
        ? '文件/目录标记停用或归档'
        : emptyContent
          ? '文件为空'
          : undefined;
      const meta = deriveSkillMeta(filePath, text, tool, kind);
      const key = `${tool}:${kind}:${path.resolve(filePath)}`;
      recordSkill({
        key,
        tool,
        toolLabel: AI_TOOL_LABELS[tool],
        name: prefixTag ? `${meta.name} (${prefixTag})` : meta.name,
        description: meta.description,
        triggerHint: meta.triggerHint,
        ...(meta.slashCommand ? { slashCommand: meta.slashCommand } : {}),
        filePath,
        kind,
        status,
        ...(shelvedReason ? { shelvedReason } : {})
      });
    };

    const inspectJsonConfig = (
      filePath: string,
      tool: AiToolConfigKind,
      kindHint: 'settings' | 'mcp' | 'hooks'
    ) => {
      const text = safeReadText(filePath);
      if (text === null) return;
      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        recordArtifact({
          key: `${tool}:settings:${path.resolve(filePath)}`,
          tool,
          toolLabel: AI_TOOL_LABELS[tool],
          category: 'settings',
          name: path.basename(filePath),
          summary: 'JSON 格式解析失败，当前配置可能未生效',
          filePath,
          status: 'shelved',
          shelvedReason: 'JSON 解析失败'
        });
        return;
      }
      if (!parsed || typeof parsed !== 'object') return;
      const shelvedFile = isShelvedFileOrDir(filePath);

      if (parsed.hooks && typeof parsed.hooks === 'object') {
        const hooksObj = parsed.hooks as Record<string, unknown>;
        const activeHookNames: string[] = [];
        for (const [evName, evVal] of Object.entries(hooksObj)) {
          const disabledFlag =
            shelvedFile ||
            Boolean(evVal && typeof evVal === 'object' && !Array.isArray(evVal) && (evVal as Record<string, unknown>).disabled === true) ||
            (Array.isArray(evVal) && evVal.length === 0);
          const countDesc = Array.isArray(evVal) ? `${evVal.length} 条规则` : '已配置';
          recordArtifact({
            key: `${tool}:hook:${path.resolve(filePath)}:${evName}`,
            tool,
            toolLabel: AI_TOOL_LABELS[tool],
            category: 'hook',
            name: `${path.basename(filePath)} · Hook: ${evName}`,
            summary: `生命周期事件 ${evName}（${countDesc}）`,
            filePath,
            status: disabledFlag ? 'shelved' : 'active',
            ...(disabledFlag ? { shelvedReason: shelvedFile ? '配置文件被停用' : 'Hook 规则为空或已禁用' } : {})
          });
          if (!disabledFlag) {
            activeHookNames.push(evName);
          }
        }
        if (activeHookNames.length > 0) {
          addHighlight({
            title: `${AI_TOOL_LABELS[tool]} Hook · ${path.basename(filePath)}`,
            detail: `配置了 ${activeHookNames.join('、')} 自动守卫`,
            tool,
            toolLabel: AI_TOOL_LABELS[tool],
            filePath
          });
        }
      }

      const disabledMcpSet = new Set<string>(
        Array.isArray(parsed.disabledMcpjsonServers)
          ? parsed.disabledMcpjsonServers.filter((x: unknown): x is string => typeof x === 'string')
          : []
      );
      if (parsed.mcpServers && typeof parsed.mcpServers === 'object') {
        for (const [srvName, srvVal] of Object.entries(parsed.mcpServers as Record<string, any>)) {
          const disabled = shelvedFile || Boolean(srvVal?.disabled === true) || disabledMcpSet.has(srvName);
          const cmd = typeof srvVal?.command === 'string'
            ? srvVal.command
            : (typeof srvVal?.url === 'string' ? srvVal.url : 'MCP 服务');
          recordArtifact({
            key: `${tool}:mcp:${path.resolve(filePath)}:${srvName}`,
            tool,
            toolLabel: AI_TOOL_LABELS[tool],
            category: 'mcp',
            name: `MCP: ${srvName}`,
            summary: truncateText(cmd, 110),
            filePath,
            status: disabled ? 'shelved' : 'active',
            ...(disabled ? { shelvedReason: srvVal?.disabled ? '配置中 disabled: true' : '列入 disabledMcpjsonServers' } : {})
          });
        }
      }

      if (parsed.enabledPlugins && typeof parsed.enabledPlugins === 'object') {
        for (const [plgName, enabledVal] of Object.entries(parsed.enabledPlugins as Record<string, unknown>)) {
          const disabled = shelvedFile || enabledVal === false;
          recordArtifact({
            key: `${tool}:plugin:${path.resolve(filePath)}:${plgName}`,
            tool,
            toolLabel: AI_TOOL_LABELS[tool],
            category: 'plugin',
            name: `Plugin: ${plgName}`,
            summary: disabled ? '插件已在配置中关闭' : '插件处于启用状态',
            filePath,
            status: disabled ? 'shelved' : 'active',
            ...(disabled ? { shelvedReason: 'enabledPlugins 设为 false' } : {})
          });
        }
      }

      if (kindHint === 'settings' && !parsed.hooks && !parsed.mcpServers && !parsed.enabledPlugins) {
        const keyCount = Object.keys(parsed).length;
        recordArtifact({
          key: `${tool}:settings:${path.resolve(filePath)}`,
          tool,
          toolLabel: AI_TOOL_LABELS[tool],
          category: 'settings',
          name: path.basename(filePath),
          summary: keyCount > 0 ? `含 ${keyCount} 项工具配置` : '空配置对象 {}',
          filePath,
          status: shelvedFile || keyCount === 0 ? 'shelved' : 'active',
          ...(shelvedFile || keyCount === 0 ? { shelvedReason: keyCount === 0 ? '空配置对象' : '文件标记停用' } : {})
        });
      }
    };

    // --- Antigravity (agy / Gemini) detection only ---
    const isDirectAgyRoot = target.configFlavor === 'antigravity';
    const agyDirsToCheck = isDirectAgyRoot
      ? [target.resolvedPath]
      : [
          path.join(target.resolvedPath, '.agents'),
          path.join(target.resolvedPath, '.agent'),
          path.join(target.resolvedPath, '.gemini')
        ];
    for (const gemMd of isDirectAgyRoot
      ? [path.join(target.resolvedPath, 'GEMINI.md'), path.join(path.dirname(target.resolvedPath), 'GEMINI.md')]
      : [path.join(target.resolvedPath, 'GEMINI.md'), path.join(target.resolvedPath, '.gemini', 'GEMINI.md')]) {
      if (safeStat(gemMd)?.isFile()) {
        inspectRuleFile(gemMd, 'antigravity');
      }
    }
    for (const aDir of agyDirsToCheck) {
      if (!safeStat(aDir)?.isDirectory()) continue;
      const rulesDir = path.join(aDir, 'rules');
      if (safeStat(rulesDir)?.isDirectory()) {
        for (const f of walkFiles(rulesDir, 2, (_p, n) => /\.(md|disabled|off|bak)$/i.test(n))) {
          inspectRuleFile(f, 'antigravity');
        }
      }
      const skillsDir = path.join(aDir, 'skills');
      if (safeStat(skillsDir)?.isDirectory()) {
        for (const f of walkFiles(skillsDir, 3, (_p, n) => /^SKILL\.md(\.(disabled|off|bak))?$/i.test(n))) {
          inspectSkillFile(f, 'antigravity', 'skill');
        }
      }
      const pluginsDir = path.join(aDir, 'plugins');
      if (safeStat(pluginsDir)?.isDirectory()) {
        for (const f of walkFiles(pluginsDir, 4, (_p, n) => /^SKILL\.md(\.(disabled|off|bak))?$/i.test(n))) {
          inspectSkillFile(f, 'antigravity', 'skill', '插件');
        }
      }
      const builtinSkillsDir = path.join(aDir, 'builtin', 'skills');
      if (safeStat(builtinSkillsDir)?.isDirectory()) {
        for (const f of walkFiles(builtinSkillsDir, 3, (_p, n) => /^SKILL\.md$/i.test(n))) {
          inspectSkillFile(f, 'antigravity', 'skill', '内置');
        }
      }
      const wfDir = path.join(aDir, 'workflows');
      if (safeStat(wfDir)?.isDirectory()) {
        for (const f of walkFiles(wfDir, 2, (_p, n) => /\.md(\.(disabled|off|bak))?$/i.test(n))) {
          inspectSkillFile(f, 'antigravity', 'command');
        }
      }
      for (const cfg of ['hooks.json', 'mcp_config.json', 'settings.json']) {
        const cPath = path.join(aDir, cfg);
        if (safeStat(cPath)?.isFile()) {
          inspectJsonConfig(
            cPath,
            'antigravity',
            cfg === 'hooks.json' ? 'hooks' : cfg === 'mcp_config.json' ? 'mcp' : 'settings'
          );
        }
      }
    }

    det.detectedTools = Array.from(dirTools);
    dirDetections.push(det);
  }

  for (const extraFile of extraFilePaths) {
    const norm = extraFile.replace(/\\/g, '/').toLowerCase();
    const base = path.basename(extraFile).toLowerCase();
    if (
      norm.includes('/.claude/') ||
      norm.includes('/.codex/') ||
      norm.includes('/.cursor/') ||
      base === 'claude.md' ||
      base === 'claude.local.md' ||
      base === 'agents.md' ||
      base === 'agents.override.md' ||
      base === '.cursorrules'
    ) {
      continue;
    }
    const text = safeReadText(extraFile);
    if (text === null) continue;
    const inferredTool: AiToolConfigKind = 'antigravity';
    const isSkillLike =
      base.startsWith('skill.md') ||
      norm.includes('/skills/') ||
      norm.includes('/workflows/') ||
      norm.includes('/commands/') ||
      norm.includes('/prompts/');
    if (isSkillLike) {
      const meta = deriveSkillMeta(extraFile, text, inferredTool, base.startsWith('skill.md') ? 'skill' : 'command');
      const key = `${inferredTool}:${base.startsWith('skill.md') ? 'skill' : 'command'}:${extraFile}`;
      if (!skillMap.has(key)) {
        skillMap.set(key, {
          key,
          tool: inferredTool,
          toolLabel: AI_TOOL_LABELS[inferredTool],
          scope: 'project',
          sourcePath: extraFile,
          sourceTitle: `炼金台关联 · ${path.basename(extraFile)}`,
          name: meta.name,
          description: meta.description,
          triggerHint: meta.triggerHint,
          ...(meta.slashCommand ? { slashCommand: meta.slashCommand } : {}),
          filePath: extraFile,
          kind: base.startsWith('skill.md') ? 'skill' : 'command',
          status: text.trim() ? 'active' : 'shelved'
        });
      }
    } else {
      const fm = parseFrontmatterAndBody(text);
      const extracted = extractRuleSummaryAndHighlights(text, fm);
      const key = `${inferredTool}:rule:${extraFile}`;
      if (!artifactMap.has(key)) {
        artifactMap.set(key, {
          key,
          tool: inferredTool,
          toolLabel: AI_TOOL_LABELS[inferredTool],
          scope: 'project',
          sourcePath: extraFile,
          sourceTitle: `炼金台关联 · ${path.basename(extraFile)}`,
          category: 'rule',
          name: path.basename(extraFile),
          summary: extracted.summary,
          filePath: extraFile,
          status: text.trim() ? 'active' : 'shelved'
        });
        for (const h of extracted.highlights.slice(0, 2)) {
          addHighlight({
            title: `${path.basename(extraFile)}${h.title ? ` · ${h.title}` : ''}`,
            detail: h.detail,
            tool: inferredTool,
            toolLabel: AI_TOOL_LABELS[inferredTool],
            filePath: extraFile
          });
        }
      }
    }
  }

  const studioRuleCandidates = [
    ...(studioIndex?.topicRuleHighlights?.[task.id] || []),
    ...(options.parentTask ? (studioIndex?.topicRuleHighlights?.[options.parentTask.id] || []) : [])
  ];
  for (const studioRuleLine of studioRuleCandidates) {
    const cleaned = String(studioRuleLine || '').trim();
    if (!cleaned) continue;
    addHighlight({
      title: '炼金台要点',
      detail: truncateText(cleaned, 220),
      tool: 'antigravity',
      toolLabel: 'AI 库炼金台'
    });
  }

  const allSkills = Array.from(skillMap.values());
  const allArtifacts = Array.from(artifactMap.values());

  const toolOrder: AiToolConfigKind[] = ['antigravity'];
  const tools: AiConfigToolSummary[] = toolOrder.map((toolKind) => {
    const tSkills = allSkills.filter((s) => s.tool === toolKind);
    const tArtifacts = allArtifacts.filter((a) => a.tool === toolKind);
    const scopes = Array.from(
      new Set<('project' | 'global')>([
        ...tSkills.map((s) => s.scope),
        ...tArtifacts.map((a) => a.scope)
      ])
    );
    const activeSkills = tSkills.filter((s) => s.status === 'active');
    const activeRules = tArtifacts.filter((a) => a.status === 'active' && a.category === 'rule');
    const activeHooks = tArtifacts.filter((a) => a.status === 'active' && a.category === 'hook');
    const activeMcps = tArtifacts.filter((a) => a.status === 'active' && a.category === 'mcp');
    const shelvedCount =
      tSkills.filter((s) => s.status === 'shelved').length +
      tArtifacts.filter((a) => a.status === 'shelved').length;
    return {
      tool: toolKind,
      label: AI_TOOL_LABELS[toolKind],
      configured: tSkills.length > 0 || tArtifacts.length > 0,
      scopes,
      activeRuleCount: activeRules.length,
      activeSkillCount: activeSkills.length,
      activeHookCount: activeHooks.length,
      activeMcpCount: activeMcps.length,
      shelvedCount
    };
  });

  const projectOverview = truncateText(Array.from(new Set(overviewSnippets)).join(' | '), 260);

  return {
    scannedAt: now,
    includeGlobal,
    scannedPaths: targets.map((t) => t.rawPath),
    ...(projectOverview ? { projectOverview } : {}),
    dirDetections,
    tools,
    skills: allSkills,
    artifacts: allArtifacts,
    projectHighlights: projectHighlights.slice(0, 12)
  };
}
