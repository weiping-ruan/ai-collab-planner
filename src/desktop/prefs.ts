import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { StoreContextLike, StoreMementoLike } from '../store';

export type DesktopThemeMode = 'system' | 'dark' | 'light';

export interface DesktopWindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
}

export interface DesktopPrefs {
  storagePath?: string;
  theme: DesktopThemeMode;
  sidebarWidth: number;
  windowBounds: DesktopWindowBounds;
  openTaskIds?: string[];
  taskWindowBounds?: Record<string, DesktopWindowBounds>;
  kv: Record<string, unknown>;
}

const DEFAULT_PREFS: DesktopPrefs = {
  storagePath: '',
  theme: 'system',
  sidebarWidth: 340,
  windowBounds: { width: 1320, height: 860 },
  openTaskIds: [],
  taskWindowBounds: {},
  kv: {}
};

function sanitizeWindowBounds(raw: unknown): DesktopWindowBounds | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const wb = raw as Partial<DesktopWindowBounds>;
  return {
    width:
      typeof wb.width === 'number' && Number.isFinite(wb.width)
        ? Math.max(840, Math.round(wb.width))
        : DEFAULT_PREFS.windowBounds.width,
    height:
      typeof wb.height === 'number' && Number.isFinite(wb.height)
        ? Math.max(580, Math.round(wb.height))
        : DEFAULT_PREFS.windowBounds.height,
    ...(typeof wb.x === 'number' && Number.isFinite(wb.x) ? { x: Math.round(wb.x) } : {}),
    ...(typeof wb.y === 'number' && Number.isFinite(wb.y) ? { y: Math.round(wb.y) } : {})
  };
}

export function getDefaultDesktopPrefsPath(): string {
  return path.join(os.homedir(), '.ai-collab-planner', 'desktop-prefs.json');
}

export class DesktopPrefsStore {
  private prefs: DesktopPrefs;
  private readonly filePath: string;

  constructor(overridePath?: string) {
    this.filePath = overridePath || getDefaultDesktopPrefsPath();
    this.prefs = this.loadFromDisk();
  }

  getFilePath(): string {
    return this.filePath;
  }

  private loadFromDisk(): DesktopPrefs {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { ...DEFAULT_PREFS, windowBounds: { ...DEFAULT_PREFS.windowBounds }, kv: {} };
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<DesktopPrefs>;
      const theme: DesktopThemeMode =
        raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'system' ? raw.theme : 'system';
      const sidebarWidth =
        typeof raw.sidebarWidth === 'number' && Number.isFinite(raw.sidebarWidth)
          ? Math.max(240, Math.min(620, Math.round(raw.sidebarWidth)))
          : DEFAULT_PREFS.sidebarWidth;
      const windowBounds = sanitizeWindowBounds(raw.windowBounds) || { ...DEFAULT_PREFS.windowBounds };
      const openTaskIds = Array.isArray(raw.openTaskIds)
        ? Array.from(
            new Set(raw.openTaskIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim()))
          )
        : [];
      const taskWindowBounds: Record<string, DesktopWindowBounds> = {};
      if (raw.taskWindowBounds && typeof raw.taskWindowBounds === 'object' && !Array.isArray(raw.taskWindowBounds)) {
        for (const [rawId, rawBounds] of Object.entries(raw.taskWindowBounds)) {
          const tid = rawId.trim();
          const cleanBounds = tid ? sanitizeWindowBounds(rawBounds) : undefined;
          if (tid && cleanBounds) {
            taskWindowBounds[tid] = cleanBounds;
          }
        }
      }
      const kv = raw.kv && typeof raw.kv === 'object' && !Array.isArray(raw.kv) ? { ...raw.kv } : {};
      return {
        storagePath: typeof raw.storagePath === 'string' ? raw.storagePath.trim() : '',
        theme,
        sidebarWidth,
        windowBounds,
        openTaskIds,
        taskWindowBounds,
        kv
      };
    } catch {
      return { ...DEFAULT_PREFS, windowBounds: { ...DEFAULT_PREFS.windowBounds }, kv: {} };
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = path.join(dir, `.tmp-desktop-prefs-${process.pid}-${Date.now()}.json`);
      fs.writeFileSync(tmp, JSON.stringify(this.prefs, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // ignore non-critical pref persistence failures
    }
  }

  getAll(): DesktopPrefs {
    return {
      ...this.prefs,
      windowBounds: { ...this.prefs.windowBounds },
      openTaskIds: [...(this.prefs.openTaskIds || [])],
      taskWindowBounds: { ...(this.prefs.taskWindowBounds || {}) },
      kv: { ...this.prefs.kv }
    };
  }

  getOpenTaskIds(): string[] {
    return [...(this.prefs.openTaskIds || [])];
  }

  setOpenTaskIds(taskIds: string[]): void {
    const clean = Array.from(
      new Set((Array.isArray(taskIds) ? taskIds : []).map((v) => String(v || '').trim()).filter(Boolean))
    );
    const prev = this.prefs.openTaskIds || [];
    if (clean.length === prev.length && clean.every((v, idx) => v === prev[idx])) {
      return;
    }
    this.prefs.openTaskIds = clean;
    this.saveToDisk();
  }

  getTaskWindowBounds(taskId: string): DesktopWindowBounds | undefined {
    const tid = (taskId || '').trim();
    if (!tid) return undefined;
    const hit = this.prefs.taskWindowBounds?.[tid];
    return hit ? { ...hit } : undefined;
  }

  setTaskWindowBounds(taskId: string, bounds: DesktopWindowBounds): void {
    const tid = (taskId || '').trim();
    if (!tid) return;
    const clean = sanitizeWindowBounds(bounds);
    if (!clean) return;
    if (!this.prefs.taskWindowBounds) this.prefs.taskWindowBounds = {};
    this.prefs.taskWindowBounds[tid] = clean;
    this.saveToDisk();
  }

  getStoragePath(): string {
    return (this.prefs.storagePath || '').trim();
  }

  setStoragePath(nextPath: string): void {
    this.prefs.storagePath = (nextPath || '').trim();
    this.saveToDisk();
  }

  getTheme(): DesktopThemeMode {
    return this.prefs.theme;
  }

  setTheme(theme: DesktopThemeMode): void {
    this.prefs.theme = theme;
    this.saveToDisk();
  }

  getSidebarWidth(): number {
    return this.prefs.sidebarWidth;
  }

  setSidebarWidth(width: number): void {
    if (!Number.isFinite(width)) return;
    this.prefs.sidebarWidth = Math.max(240, Math.min(620, Math.round(width)));
    this.saveToDisk();
  }

  getWindowBounds(): DesktopWindowBounds {
    return { ...this.prefs.windowBounds };
  }

  setWindowBounds(bounds: DesktopWindowBounds): void {
    this.prefs.windowBounds = {
      width: Math.max(840, Math.round(bounds.width)),
      height: Math.max(580, Math.round(bounds.height)),
      ...(typeof bounds.x === 'number' ? { x: Math.round(bounds.x) } : {}),
      ...(typeof bounds.y === 'number' ? { y: Math.round(bounds.y) } : {})
    };
    this.saveToDisk();
  }

  getKv<T>(key: string, defaultValue?: T): T | undefined {
    if (Object.prototype.hasOwnProperty.call(this.prefs.kv, key)) {
      return this.prefs.kv[key] as T;
    }
    return defaultValue;
  }

  setKv(key: string, value: unknown): void {
    if (value === undefined) {
      delete this.prefs.kv[key];
    } else {
      this.prefs.kv[key] = value;
    }
    this.saveToDisk();
  }

  createStoreContext(): StoreContextLike {
    const memento: StoreMementoLike = {
      get: <T>(key: string, defaultValue?: T) => this.getKv<T>(key, defaultValue),
      update: (key: string, value: unknown) => {
        this.setKv(key, value);
      }
    };
    return {
      workspaceState: memento,
      globalState: memento
    };
  }
}
