import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  EnergyCategory,
  EnergyCategoryInput,
  EnergyColorToken,
  EnergyProfile,
  EnergySettingsInput
} from './energyTypes';

export const ENERGY_COLOR_TOKENS: EnergyColorToken[] = ['ok', 'warn', 'primary', 'purple', 'teal', 'rose'];

export const DEFAULT_ENERGY_CATEGORIES: EnergyCategory[] = [
  { id: 'business', name: '业务推进', colorToken: 'ok', builtIn: true },
  { id: 'tooling', name: '工具开发', colorToken: 'warn', builtIn: true },
  { id: 'learning', name: '学习探索', colorToken: 'primary', builtIn: true }
];

export const DEFAULT_ENERGY_ALERT_SETTINGS = {
  alertWindowDays: 7,
  alertMinActiveMinutes: 30,
  alertToolMaxRatio: 0.55,
  alertLeadGapRatio: 0.15
} as const;

const BUILTIN_CATEGORY_IDS = new Set(DEFAULT_ENERGY_CATEGORIES.map((c) => c.id));

export function createDefaultEnergyProfile(): EnergyProfile {
  return {
    version: 1,
    idleThresholdMinutes: 15,
    categories: DEFAULT_ENERGY_CATEGORIES.map((c) => ({ ...c })),
    projectCategories: {},
    projectAliases: {},
    mergedInto: {},
    hiddenProjects: [],
    ...DEFAULT_ENERGY_ALERT_SETTINGS
  };
}

export function getEnergyDataDir(homeDir = os.homedir(), baseDir?: string): string {
  return baseDir || path.join(homeDir, '.ai-collab-planner');
}

function isColorToken(raw: unknown): raw is EnergyColorToken {
  return typeof raw === 'string' && (ENERGY_COLOR_TOKENS as string[]).includes(raw);
}

function normalizeColorToken(raw: unknown): EnergyColorToken {
  return isColorToken(raw) ? raw : 'primary';
}

function normalizeThreshold(raw: unknown): 10 | 15 | 30 {
  return raw === 10 || raw === 30 ? raw : 15;
}

function normalizeWindowDays(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_ENERGY_ALERT_SETTINGS.alertWindowDays;
  return Math.min(90, Math.max(1, Math.round(n)));
}

function normalizeMinActiveMinutes(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_ENERGY_ALERT_SETTINGS.alertMinActiveMinutes;
  return Math.min(100000, Math.max(0, Math.round(n)));
}

function normalizeRatio(raw: unknown, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
}

function normalizeStringRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = String(k || '').trim();
    if (!key || typeof v !== 'string') continue;
    const value = v.trim();
    if (value) out[key] = value;
  }
  return out;
}

/** 合并映射扁平化：消除自合并与环，把多级链直接指向最终目标。 */
export function flattenMergedInto(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(raw)) {
    if (!key || !raw[key] || raw[key] === key) continue;
    const seen = new Set<string>([key]);
    let cur = raw[key];
    while (cur && raw[cur] && raw[cur] !== cur && !seen.has(cur)) {
      seen.add(cur);
      cur = raw[cur];
    }
    if (cur && cur !== key && !seen.has(cur)) {
      out[key] = cur;
    }
  }
  return out;
}

/** 校验并补全配置，确保内置分类、合法阈值、无悬空引用、无循环合并。 */
export function normalizeEnergyProfile(raw: unknown): EnergyProfile {
  const base = createDefaultEnergyProfile();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const rec = raw as Record<string, unknown>;

  const rawCats = Array.isArray(rec.categories) ? rec.categories : [];
  const cats: EnergyCategory[] = [];
  const seenIds = new Set<string>();
  for (const item of rawCats) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const id = typeof c.id === 'string' ? c.id.trim() : '';
    if (!id || seenIds.has(id)) continue;
    const name = typeof c.name === 'string' ? c.name.trim() : '';
    if (!name) continue;
    seenIds.add(id);
    cats.push({
      id,
      name,
      colorToken: normalizeColorToken(c.colorToken),
      ...(c.builtIn === true ? { builtIn: true } : {})
    });
  }
  for (const def of DEFAULT_ENERGY_CATEGORIES) {
    if (!seenIds.has(def.id)) {
      cats.unshift({ ...def });
      seenIds.add(def.id);
    }
  }
  // 内置分类标记以固定清单为准，防止外部文件丢失 builtIn 后被误删。
  for (const cat of cats) {
    if (BUILTIN_CATEGORY_IDS.has(cat.id)) cat.builtIn = true;
  }

  const validCategoryIds = new Set(cats.map((c) => c.id));
  const rawProjectCategories = normalizeStringRecord(rec.projectCategories);
  const projectCategories: Record<string, string> = {};
  for (const [key, categoryId] of Object.entries(rawProjectCategories)) {
    if (categoryId === 'uncategorized') continue;
    if (!validCategoryIds.has(categoryId)) continue;
    projectCategories[key] = categoryId;
  }

  const hiddenProjects: string[] = [];
  const seenHidden = new Set<string>();
  if (Array.isArray(rec.hiddenProjects)) {
    for (const item of rec.hiddenProjects) {
      if (typeof item !== 'string') continue;
      const key = item.trim();
      if (key && !seenHidden.has(key)) {
        seenHidden.add(key);
        hiddenProjects.push(key);
      }
    }
  }

  return {
    version: 1,
    idleThresholdMinutes: normalizeThreshold(rec.idleThresholdMinutes),
    categories: cats,
    projectCategories,
    projectAliases: normalizeStringRecord(rec.projectAliases),
    mergedInto: flattenMergedInto(normalizeStringRecord(rec.mergedInto)),
    hiddenProjects,
    alertWindowDays: normalizeWindowDays(rec.alertWindowDays),
    alertMinActiveMinutes: normalizeMinActiveMinutes(rec.alertMinActiveMinutes),
    alertToolMaxRatio: normalizeRatio(rec.alertToolMaxRatio, DEFAULT_ENERGY_ALERT_SETTINGS.alertToolMaxRatio),
    alertLeadGapRatio: normalizeRatio(rec.alertLeadGapRatio, DEFAULT_ENERGY_ALERT_SETTINGS.alertLeadGapRatio)
  };
}

export interface EnergyProfileStoreOptions {
  homeDir?: string;
  /** 直接指定数据目录（默认为 <homeDir>/.ai-collab-planner） */
  baseDir?: string;
}

export class EnergyProfileStore {
  private readonly homeDir: string;
  private readonly filePath: string;

  constructor(options: EnergyProfileStoreOptions = {}) {
    this.homeDir = options.homeDir || os.homedir();
    const baseDir = getEnergyDataDir(this.homeDir, options.baseDir);
    this.filePath = path.join(baseDir, 'energy-profile.json');
  }

  getFilePath(): string {
    return this.filePath;
  }

  loadEnergyProfile(): EnergyProfile {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
        return normalizeEnergyProfile(parsed);
      }
    } catch {
      // 文件损坏时回退默认配置，避免阻断统计页
    }
    return createDefaultEnergyProfile();
  }

  saveEnergyProfile(profile: EnergyProfile): EnergyProfile {
    const normalized = normalizeEnergyProfile(profile);
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
    return normalized;
  }

  private mutate(fn: (profile: EnergyProfile) => void): EnergyProfile {
    const profile = this.loadEnergyProfile();
    fn(profile);
    return this.saveEnergyProfile(profile);
  }

  setProjectCategory(canonicalKey: string, categoryId: string): EnergyProfile {
    const key = String(canonicalKey || '').trim();
    if (!key) return this.loadEnergyProfile();
    const target = String(categoryId || '').trim();
    return this.mutate((profile) => {
      if (!target || target === 'uncategorized') {
        delete profile.projectCategories[key];
        return;
      }
      if (!profile.categories.some((c) => c.id === target)) {
        throw new Error(`分类不存在：${target}`);
      }
      profile.projectCategories[key] = target;
    });
  }

  renameProject(canonicalKey: string, alias: string): EnergyProfile {
    const key = String(canonicalKey || '').trim();
    if (!key) return this.loadEnergyProfile();
    const cleaned = String(alias || '').trim();
    return this.mutate((profile) => {
      if (!cleaned) {
        delete profile.projectAliases[key];
        return;
      }
      profile.projectAliases[key] = cleaned;
    });
  }

  mergeProjects(sourceKey: string, targetKey: string): EnergyProfile {
    const source = String(sourceKey || '').trim();
    const target = String(targetKey || '').trim();
    if (!source || !target || source === target) return this.loadEnergyProfile();
    return this.mutate((profile) => {
      const resolvedTarget = resolveMergedKey(profile.mergedInto, target);
      if (resolvedTarget === source) {
        throw new Error('不能循环合并项目');
      }
      // 防止 source 已经是 target 的下游（链式合并时同样禁止成环）
      let cursor: string | undefined = target;
      const guard = new Set<string>();
      while (cursor && !guard.has(cursor)) {
        if (cursor === source) throw new Error('不能循环合并项目');
        guard.add(cursor);
        cursor = profile.mergedInto[cursor];
      }
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(profile.mergedInto)) {
        if (key === source) continue;
        // 原本指向 source 的链式合并自动扁平化指向最终目标
        const flattened = value === source ? resolvedTarget : value;
        if (flattened && flattened !== key) next[key] = flattened;
      }
      next[source] = resolvedTarget;
      profile.mergedInto = flattenMergedInto(next);
    });
  }

  unmergeProject(sourceKey: string): EnergyProfile {
    const source = String(sourceKey || '').trim();
    if (!source) return this.loadEnergyProfile();
    return this.mutate((profile) => {
      delete profile.mergedInto[source];
    });
  }

  setProjectHidden(canonicalKey: string, hidden: boolean): EnergyProfile {
    const key = String(canonicalKey || '').trim();
    if (!key) return this.loadEnergyProfile();
    return this.mutate((profile) => {
      const set = new Set(profile.hiddenProjects);
      if (hidden) set.add(key);
      else set.delete(key);
      profile.hiddenProjects = Array.from(set);
    });
  }

  saveCategory(input: EnergyCategoryInput): EnergyProfile {
    const name = String(input?.name || '').trim();
    if (!name) throw new Error('分类名称不能为空');
    const colorToken = normalizeColorToken(input?.colorToken);
    return this.mutate((profile) => {
      const id = String(input?.id || '').trim();
      if (id) {
        const existing = profile.categories.find((c) => c.id === id);
        if (existing) {
          existing.name = name;
          existing.colorToken = colorToken;
          return;
        }
        profile.categories.push({ id, name, colorToken });
        return;
      }
      const generated = this.makeUniqueCategoryId(profile);
      profile.categories.push({ id: generated, name, colorToken });
    });
  }

  deleteCategory(categoryId: string): EnergyProfile {
    const id = String(categoryId || '').trim();
    if (!id) return this.loadEnergyProfile();
    if (BUILTIN_CATEGORY_IDS.has(id)) {
      throw new Error('内置分类不可删除，可改名或改颜色');
    }
    return this.mutate((profile) => {
      const exists = profile.categories.some((c) => c.id === id);
      if (!exists) return;
      if (profile.categories.length <= 1) {
        throw new Error('至少需要保留一个分类');
      }
      profile.categories = profile.categories.filter((c) => c.id !== id);
      for (const [key, value] of Object.entries(profile.projectCategories)) {
        if (value === id) delete profile.projectCategories[key];
      }
    });
  }

  updateSettings(input: EnergySettingsInput): EnergyProfile {
    const rec = (input || {}) as EnergySettingsInput;
    const nextIdle = rec.idleThresholdMinutes;
    if (nextIdle !== undefined && nextIdle !== 10 && nextIdle !== 15 && nextIdle !== 30) {
      throw new Error('挂机阈值仅支持 10 / 15 / 30 分钟');
    }
    let nextWindowDays: number | undefined;
    if (rec.alertWindowDays !== undefined) {
      const n = Number(rec.alertWindowDays);
      if (!Number.isFinite(n) || n < 1 || n > 90) {
        throw new Error('预警统计天数需在 1 到 90 天之间');
      }
      nextWindowDays = Math.round(n);
    }
    let nextMinActive: number | undefined;
    if (rec.alertMinActiveMinutes !== undefined) {
      const n = Number(rec.alertMinActiveMinutes);
      if (!Number.isFinite(n) || n < 0 || n > 100000) {
        throw new Error('预警最小活跃分钟数需在 0 到 100000 之间');
      }
      nextMinActive = Math.round(n);
    }
    const parseRatioField = (value: unknown, label: string): number | undefined => {
      if (value === undefined) return undefined;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0 || n > 1) {
        throw new Error(`${label}需在 0 到 1 之间`);
      }
      return Math.round(n * 10000) / 10000;
    };
    const nextToolMax = parseRatioField(rec.alertToolMaxRatio, '工具占比预警阈值');
    const nextLeadGap = parseRatioField(rec.alertLeadGapRatio, '领先差值预警阈值');
    return this.mutate((profile) => {
      if (nextIdle !== undefined) profile.idleThresholdMinutes = nextIdle;
      if (nextWindowDays !== undefined) profile.alertWindowDays = nextWindowDays;
      if (nextMinActive !== undefined) profile.alertMinActiveMinutes = nextMinActive;
      if (nextToolMax !== undefined) profile.alertToolMaxRatio = nextToolMax;
      if (nextLeadGap !== undefined) profile.alertLeadGapRatio = nextLeadGap;
    });
  }

  private makeUniqueCategoryId(profile: EnergyProfile): string {
    const base = `custom-${Date.now().toString(36)}`;
    const existing = new Set(profile.categories.map((c) => c.id));
    if (!existing.has(base)) return base;
    let i = 1;
    while (existing.has(`${base}-${i}`)) i += 1;
    return `${base}-${i}`;
  }
}

export function resolveMergedKey(mergedInto: Record<string, string>, key: string): string {
  let cur = key;
  const seen = new Set<string>([cur]);
  while (mergedInto[cur] && mergedInto[cur] !== cur && !seen.has(mergedInto[cur])) {
    cur = mergedInto[cur];
    seen.add(cur);
  }
  return cur;
}
