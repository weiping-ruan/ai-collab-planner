import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import type {
  StoreContextLike,
  StoreDisposableLike,
  DialogMode,
  GroupKind,
  NodeStatus,
  GrowthKind,
  AttachmentScope,
  AttachmentKind,
  TagCategoryId,
  TagSelectMode,
  TagSchemaOption,
  TagSchemaKey,
  PlanAttachment,
  CustomMetaItem,
  TaskProjectLink,
  TopicActiveModule,
  AiToolConfigKind,
  AiConfigSkillItem,
  AiConfigArtifactItem,
  AiConfigDirDetection,
  AiConfigToolSummary,
  AiConfigProjectHighlight,
  AiConfigScanSnapshot,
  ProductBuiltinAiFeatureItem,
  TaskAiConfigProfile,
  PlanDialogSection,
  PlanDialog,
  NodeOriginContext,
  NodeReference,
  PlanNode,
  PlannerTask,
  PlannerState,
  PlannerStateSummary,
  EmbeddedAttachmentAsset,
  PlannerBackupBundle,
  BackupImportMode,
  BackupSnapshotInfo,
  ImportBackupResult,
  ExternalOverwriteEvent,
  ParsedBackupPayload,
  NodeTextPatchPayload,
  PlannerStoreLike
} from './storeTypes';
export * from './storeTypes';
import { createMarkdownExporter } from './storeMarkdown';
class TypedEventEmitter<T> implements StoreDisposableLike {
  private listeners: Array<(e: T) => unknown> = [];

  readonly event = (listener: (e: T) => unknown): StoreDisposableLike => {
    this.listeners.push(listener);
    return {
      dispose: () => {
        this.listeners = this.listeners.filter((l) => l !== listener);
      }
    };
  };

  fire(data: T): void {
    for (const listener of [...this.listeners]) {
      listener(data);
    }
  }

  dispose(): void {
    this.listeners = [];
  }
}

/**
 * 判断某个扫描到的 Skill 当前是否应供给该主题（项目内活跃 Skill 默认启用；全局 Skill 需用户主动纳入）。
 */
export function isSkillEnabledForTask(
  skill: Pick<AiConfigSkillItem, 'key' | 'scope' | 'status'> | null | undefined,
  aiConfig?: TaskAiConfigProfile | null
): boolean {
  if (!skill || skill.status !== 'active') return false;
  if (skill.scope === 'project') return true;
  const enabledSet = new Set(Array.isArray(aiConfig?.enabledGlobalSkillKeys) ? aiConfig!.enabledGlobalSkillKeys : []);
  return enabledSet.has(skill.key);
}

export function resolveGroupKind(dlg?: Partial<PlanDialog> | null): GroupKind {
  const rawKind = (dlg as { kind?: string } | null | undefined)?.kind;
  if (rawKind === 'topic') {
    return 'topic';
  }
  if (rawKind === 'dialog' || rawKind === 'clean') {
    return 'dialog';
  }
  // 兜底识别：旧版宿主写盘若意外丢失 kind，根据标题与未绑定特征自动恢复为待办分组
  if (!dlg?.isNew && !(dlg?.sessionId || '').trim() && /^(?:待办池|待办主题(?:\s+\d+)?|草稿箱(?:\s+\d+)?)$/i.test((dlg?.title || '').trim())) {
    return 'topic';
  }
  return 'dialog';
}

export function getGroupDisplayIcon(dlg?: Partial<PlanDialog> | null): string {
  const kind = resolveGroupKind(dlg);
  if (kind === 'topic') {
    const t = (dlg?.title || '').trim();
    return /^(?:inbox|待办池|收件箱|待整理|草稿箱)/i.test(t) ? '📥' : '🗂';
  }
  return '💬';
}

export function getDialogDisplayLabel(dlg?: Partial<PlanDialog> | null): string {
  const kind = resolveGroupKind(dlg);
  const customTitle = (dlg?.title || '').trim();
  if (kind === 'topic') {
    return customTitle || '草稿箱';
  }
  if (customTitle) {
    return customTitle;
  }
  const sid = (dlg?.sessionId || '').trim();
  return sid ? `对话 #${sid.slice(0, 6)}` : '对话（未绑编号）';
}

export function isAntigravityToolName(aiTool?: string): boolean {
  return /(?:antigravity|\bagy\b)/i.test(String(aiTool || '').trim());
}

export interface DuplicateSessionOwnerInfo {
  taskId: string;
  taskTitle: string;
  taskArchived: boolean;
  dialogId: string;
  dialogLabel: string;
  dialogArchived: boolean;
}

/**
 * 在全软件所有主题（含已归档）中查找是否已有其他对话绑定了同一个 Session ID（不区分大小写）。
 */
export function findDuplicateDialogSessionOwner(
  tasks: PlannerTask[] | undefined | null,
  sessionId: string,
  excludeDialogId?: string
): DuplicateSessionOwnerInfo | null {
  const key = String(sessionId || '').trim().toLowerCase();
  if (!key || !Array.isArray(tasks) || tasks.length === 0) return null;
  const excludeId = (excludeDialogId || '').trim();
  const orderedTasks = [
    ...tasks.filter((t) => t && !t.archived),
    ...tasks.filter((t) => t && Boolean(t.archived))
  ];
  for (const t of orderedTasks) {
    const dlgs = Array.isArray(t.dialogs) ? t.dialogs : [];
    const orderedDlgs = [
      ...dlgs.filter((d) => d && !d.archived),
      ...dlgs.filter((d) => d && Boolean(d.archived))
    ];
    for (const d of orderedDlgs) {
      if (excludeId && d.id === excludeId) continue;
      if (resolveGroupKind(d) === 'topic') continue;
      const dKey = String(d.sessionId || '').trim().toLowerCase();
      if (dKey && dKey === key) {
        return {
          taskId: t.id,
          taskTitle: (t.title || '').trim() || '未命名主题',
          taskArchived: Boolean(t.archived),
          dialogId: d.id,
          dialogLabel: getDialogDisplayLabel(d),
          dialogArchived: Boolean(d.archived)
        };
      }
    }
  }
  return null;
}

export function formatDuplicateSessionOwnerLabel(owner: DuplicateSessionOwnerInfo): string {
  const archSuffix = owner.taskArchived || owner.dialogArchived ? '（已归档）' : '';
  return `「${owner.taskTitle} · ${owner.dialogLabel}」${archSuffix}`;
}

/**
 * 首屏/回退默认落点选择：优先待办池最新草稿/未完成需求，其次活跃对话最新草稿/未完成，最后兜底首节点。
 */
export function pickPreferredDefaultNodeId(task?: Partial<PlannerTask> | null): string | null {
  const nodes = Array.isArray(task?.nodes) ? task.nodes : [];
  if (nodes.length === 0) return null;
  const dialogs = Array.isArray(task?.dialogs) ? task.dialogs : [];
  const archivedIds = new Set(dialogs.filter((d) => d && d.archived).map((d) => d.id));
  const topicIds = new Set(dialogs.filter((d) => d && !d.archived && resolveGroupKind(d) === 'topic').map((d) => d.id));
  const liveNodes = nodes.filter((n) => n && (!n.dialogId || !archivedIds.has(n.dialogId)));
  const pool = liveNodes.length > 0 ? liveNodes : nodes;
  const pickLatest = (list: typeof nodes): string | null => {
    if (list.length === 0) return null;
    let best = list[list.length - 1];
    let bestTs = Number(best?.updatedAt || 0);
    for (let i = list.length - 2; i >= 0; i--) {
      const cand = list[i];
      const ts = Number(cand?.updatedAt || 0);
      if (ts > bestTs) {
        best = cand;
        bestTs = ts;
      }
    }
    return best?.id || null;
  };
  const isDraft = (n: (typeof nodes)[number]): boolean => !n.status || n.status === 'draft';
  const isUndone = (n: (typeof nodes)[number]): boolean => n.status !== 'done';
  const inTopic = (n: (typeof nodes)[number]): boolean => Boolean(n.dialogId && topicIds.has(n.dialogId));
  return (
    pickLatest(pool.filter((n) => inTopic(n) && isDraft(n))) ||
    pickLatest(pool.filter((n) => inTopic(n) && isUndone(n))) ||
    pickLatest(pool.filter((n) => isDraft(n))) ||
    pickLatest(pool.filter((n) => isUndone(n))) ||
    pool[0]?.id ||
    nodes[0]?.id ||
    null
  );
}

export function normalizeDialogWorkspacePaths(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const cleaned = normalizeTaskProjectPath(item);
    if (!cleaned) continue;
    const key = cleaned.replace(/[\\/]+$/, '').toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

export function getEffectiveDialogWorkspacePaths(
  task: PlannerTask | undefined,
  dialog: PlanDialog | null | undefined,
  parentTask?: PlannerTask
): string[] {
  if (dialog && resolveGroupKind(dialog) !== 'topic' && Array.isArray(dialog.workspacePaths)) {
    return normalizeDialogWorkspacePaths(dialog.workspacePaths) ?? [];
  }
  return getEffectiveTaskProjectLinks(task, parentTask)
    .map((l) => (l.path || '').trim())
    .filter(Boolean);
}

export const DEFAULT_MAX_TOP_LEVEL_TODOS = 3;

const STORAGE_KEY_V2 = 'aiCollabPlanner.state.v2';
const STORAGE_KEY_V1 = 'aiCollabPlanner.state.v1';
const WINDOW_ACTIVE_TASK_KEY = 'aiCollabPlanner.windowActiveTaskId';

export function normalizeTaskProjectPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return cleaned || undefined;
}

export function normalizeTaskProjectLinks(raw: unknown): TaskProjectLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: TaskProjectLink[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const normPath = normalizeTaskProjectPath(rec.path) || '';
    const normTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!normPath && !normTitle) continue;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `proj_${i + 1}_${uid('l')}`;
    const role = rec.role === 'ai' || rec.role === 'related' ? rec.role : undefined;
    cleaned.push({
      id,
      ...(normTitle ? { title: normTitle } : {}),
      path: normPath,
      ...(role ? { role } : {}),
      ...(rec.scanEnabled === false ? { scanEnabled: false } : {})
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeIsoTimestamp(raw: unknown, fallback: string): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return new Date(raw).toISOString();
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

export function normalizeTaskActiveModules(raw: unknown): TopicActiveModule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const nowIso = new Date().toISOString();
  const out: TopicActiveModule[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) continue;
    let id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : uid('mod');
    if (seenIds.has(id)) id = uid('mod');
    seenIds.add(id);
    const description = typeof rec.description === 'string' ? rec.description.trim() : '';
    const contextNote =
      typeof rec.contextNote === 'string'
        ? rec.contextNote.trim().slice(0, 4000)
        : '';
    const keywords = Array.isArray(rec.keywords)
      ? Array.from(
          new Set(
            rec.keywords
              .filter((k): k is string => typeof k === 'string')
              .map((k) => k.trim())
              .filter(Boolean)
          )
        )
      : [];
    const paths = Array.isArray(rec.paths)
      ? Array.from(
          new Set(
            rec.paths
              .filter((p): p is string => typeof p === 'string')
              .map((p) => p.trim().replace(/^(['"])(.*)\1$/, '$2').trim())
              .filter(Boolean)
          )
        )
      : [];
    const status: TopicActiveModule['status'] = rec.status === 'archived' ? 'archived' : 'active';
    const createdAt = normalizeIsoTimestamp(rec.createdAt, nowIso);
    const updatedAt = normalizeIsoTimestamp(rec.updatedAt, createdAt);
    const lastUsedAt = normalizeIsoTimestamp(rec.lastUsedAt, '');
    const useCount =
      typeof rec.useCount === 'number' && Number.isFinite(rec.useCount) && rec.useCount > 0
        ? Math.floor(rec.useCount)
        : undefined;
    out.push({
      id,
      name,
      description,
      ...(contextNote ? { contextNote } : {}),
      ...(keywords.length > 0 ? { keywords } : {}),
      paths,
      status,
      createdAt,
      updatedAt,
      ...(lastUsedAt ? { lastUsedAt } : {}),
      ...(useCount !== undefined ? { useCount } : {})
    });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * 读取节点关联的全部活动模块 ID（按挂入顺序去重，兼容旧单字段 activeModuleId 与新数组 activeModuleIds）。
 */
export function getNodeActiveModuleIds(
  node?: Pick<PlanNode, 'activeModuleId' | 'activeModuleIds'> | null
): string[] {
  if (!node) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: unknown) => {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  if (Array.isArray(node.activeModuleIds)) {
    for (const id of node.activeModuleIds) push(id);
  }
  push(node.activeModuleId);
  return out;
}

/**
 * 判断某节点是否排除了指定活动模块的「模块说明」（兼容旧布尔字段与新数组 excludedModuleNoteIds）。
 */
export function isModuleNoteExcludedForNode(
  node?: Pick<PlanNode, 'activeModuleId' | 'activeModuleIds' | 'excludeModuleContextNote' | 'excludedModuleNoteIds'> | null,
  moduleId?: string
): boolean {
  if (!node) return false;
  const targetId = typeof moduleId === 'string' ? moduleId.trim() : '';
  if (Array.isArray(node.excludedModuleNoteIds) && targetId && node.excludedModuleNoteIds.includes(targetId)) {
    return true;
  }
  if (node.excludeModuleContextNote === true) {
    const ids = getNodeActiveModuleIds(node);
    if (!targetId || ids.length <= 1 || ids[0] === targetId) return true;
  }
  return false;
}

function clearActiveModuleRefsFromTaskNodes(task: PlannerTask, id: string): number {
  let clearedNodeCount = 0;
  const walk = (nodes: PlanNode[] | undefined) => {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      if (!node) continue;
      const prevIds = getNodeActiveModuleIds(node);
      if (prevIds.includes(id)) {
        const nextIds = prevIds.filter((mid) => mid !== id);
        if (nextIds.length === 0) {
          delete node.activeModuleId;
          delete node.activeModuleIds;
          delete node.excludedModulePaths;
          delete node.excludeModuleContextNote;
          delete node.excludedModuleNoteIds;
        } else {
          const wasFirst = prevIds[0] === id;
          node.activeModuleId = nextIds[0];
          if (nextIds.length > 1) node.activeModuleIds = nextIds;
          else delete node.activeModuleIds;
          if (wasFirst && node.excludeModuleContextNote === true) {
            delete node.excludeModuleContextNote;
          }
          if (Array.isArray(node.excludedModuleNoteIds)) {
            const nextExcl = node.excludedModuleNoteIds.filter((mid) => mid !== id && nextIds.includes(mid));
            if (nextExcl.length > 0) {
              if (nextIds.length === 1 && nextExcl[0] === nextIds[0]) {
                node.excludeModuleContextNote = true;
                delete node.excludedModuleNoteIds;
              } else {
                node.excludedModuleNoteIds = nextExcl;
              }
            } else {
              delete node.excludedModuleNoteIds;
            }
          }
        }
        clearedNodeCount += 1;
      }
      if (Array.isArray(node.children) && node.children.length > 0) walk(node.children);
    }
  };
  walk(task.nodes);
  if (task.lastUsedModuleId === id) delete task.lastUsedModuleId;
  return clearedNodeCount;
}

/**
 * 永久删除活动模块，并同步清理本主题所有节点中指向该模块的关联字段：
 * activeModuleId、activeModuleIds、excludedModulePaths、excludeModuleContextNote、excludedModuleNoteIds，以及 lastUsedModuleId。
 * 仅移除配置与引用，不触碰磁盘真实文件。
 */
export function removeActiveModuleFromTask(
  task: PlannerTask,
  moduleId: string
): { removed: boolean; moduleName: string; clearedNodeCount: number } {
  const id = String(moduleId || '').trim();
  if (!task || !id || !Array.isArray(task.activeModules)) {
    return { removed: false, moduleName: '', clearedNodeCount: 0 };
  }
  const target = task.activeModules.find((m) => m && m.id === id);
  if (!target) return { removed: false, moduleName: '', clearedNodeCount: 0 };
  const moduleName = target.name || '未命名模块';
  const remaining = task.activeModules.filter((m) => m && m.id !== id);
  if (remaining.length > 0) task.activeModules = remaining;
  else delete task.activeModules;
  const clearedNodeCount = clearActiveModuleRefsFromTaskNodes(task, id);
  task.updatedAt = Date.now();
  return { removed: true, moduleName, clearedNodeCount };
}

/**
 * 将活动模块从一个主题自由移动到另一个主题：
 * - 完整保留模块说明、关联路径、关键词、状态（活跃/已归档）、使用次数与时间记录
 * - 同步清理原主题中指向该模块的草稿关联（多模块草稿保留其余模块）与 lastUsedModuleId
 * - 目标主题若存在同名模块，自动追加序号避免混淆；若 ID 碰撞则生成新 ID
 */
export function moveActiveModuleToTask(
  sourceTask: PlannerTask,
  targetTask: PlannerTask,
  moduleId: string
): {
  moved: boolean;
  moduleId: string;
  moduleName: string;
  finalName: string;
  renamedOnConflict: boolean;
  clearedNodeCount: number;
} {
  const id = String(moduleId || '').trim();
  if (!sourceTask || !targetTask || sourceTask.id === targetTask.id || !id || !Array.isArray(sourceTask.activeModules)) {
    return { moved: false, moduleId: '', moduleName: '', finalName: '', renamedOnConflict: false, clearedNodeCount: 0 };
  }
  const sourceMod = sourceTask.activeModules.find((m) => m && m.id === id);
  if (!sourceMod) {
    return { moved: false, moduleId: '', moduleName: '', finalName: '', renamedOnConflict: false, clearedNodeCount: 0 };
  }
  const originalName = (sourceMod.name || '').trim() || '未命名活动模块';
  const remaining = sourceTask.activeModules.filter((m) => m && m.id !== id);
  if (remaining.length > 0) sourceTask.activeModules = remaining;
  else delete sourceTask.activeModules;
  const clearedNodeCount = clearActiveModuleRefsFromTaskNodes(sourceTask, id);

  if (!Array.isArray(targetTask.activeModules)) targetTask.activeModules = [];
  const existingIds = new Set(targetTask.activeModules.filter(Boolean).map((m) => m.id));
  const nextId = existingIds.has(sourceMod.id) ? uid('mod') : sourceMod.id;

  const existingNames = new Set(
    targetTask.activeModules
      .filter((m) => m && typeof m.name === 'string')
      .map((m) => m.name.trim().toLowerCase())
  );
  let finalName = originalName;
  let renamedOnConflict = false;
  if (existingNames.has(finalName.toLowerCase())) {
    renamedOnConflict = true;
    let seq = 2;
    while (seq < 100) {
      const suffix = `（${seq}）`;
      const stem = originalName.slice(0, Math.max(1, 24 - suffix.length));
      const candidate = `${stem}${suffix}`;
      if (!existingNames.has(candidate.toLowerCase())) {
        finalName = candidate;
        break;
      }
      seq += 1;
    }
  }

  const nowIso = new Date().toISOString();
  const cloned: TopicActiveModule = {
    id: nextId,
    name: finalName,
    description: sourceMod.description || '',
    ...(sourceMod.contextNote ? { contextNote: sourceMod.contextNote } : {}),
    ...(Array.isArray(sourceMod.keywords) && sourceMod.keywords.length > 0 ? { keywords: [...sourceMod.keywords] } : {}),
    paths: Array.isArray(sourceMod.paths) ? [...sourceMod.paths] : [],
    status: sourceMod.status === 'archived' ? 'archived' : 'active',
    createdAt: sourceMod.createdAt || nowIso,
    updatedAt: nowIso,
    ...(sourceMod.lastUsedAt ? { lastUsedAt: sourceMod.lastUsedAt } : {}),
    ...(typeof sourceMod.useCount === 'number' && sourceMod.useCount > 0 ? { useCount: Math.floor(sourceMod.useCount) } : {})
  };
  targetTask.activeModules.unshift(cloned);

  const nowMs = Date.now();
  sourceTask.updatedAt = nowMs;
  targetTask.updatedAt = nowMs;
  return {
    moved: true,
    moduleId: cloned.id,
    moduleName: originalName,
    finalName,
    renamedOnConflict,
    clearedNodeCount
  };
}

export interface TaskProjectLinkSplit {
  /** 「AI 库」主槽位；老数据按备注 `ai库` / 首个有效目录 / projectPath 推导 */
  aiLink?: TaskProjectLink;
  /** 「相关库」列表，保持原有顺序 */
  relatedLinks: TaskProjectLink[];
}

/**
 * 纯函数：把主题的 projectLinks 拆成「AI 库」与「相关库」两层。
 * 规则：
 * 1. 存在 role === 'ai' 时，第 1 条为 AI 库，其余全部为相关库；
 * 2. 仅存在 role === 'related' 且无 role === 'ai' 时，说明用户主动清空了 AI 库；
 * 3. 全无 role 的老数据：备注含 `ai库` 的首个有效目录 → 首个有效目录 → task.projectPath。
 */
export function splitTaskProjectLinksByRole(
  task?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null
): TaskProjectLinkSplit {
  const rawLinks = Array.isArray(task?.projectLinks) ? task!.projectLinks! : [];
  const links: TaskProjectLink[] = rawLinks.map((l, idx) => ({
    id: (l && l.id) || `proj_${idx + 1}`,
    ...(l && typeof l.title === 'string' && l.title.trim() ? { title: l.title.trim() } : {}),
    path: normalizeTaskProjectPath(l && l.path) || '',
    ...(l && (l.role === 'ai' || l.role === 'related') ? { role: l.role } : {}),
    ...(l && l.scanEnabled === false ? { scanEnabled: false } : {})
  }));

  const explicitAiIdx = links.findIndex((l) => l.role === 'ai');
  if (explicitAiIdx >= 0) {
    return {
      aiLink: links[explicitAiIdx],
      relatedLinks: links.filter((_, idx) => idx !== explicitAiIdx)
    };
  }

  if (links.some((l) => l.role === 'related')) {
    return { relatedLinks: links };
  }

  const withPath = links.filter((l) => Boolean(l.path));
  if (withPath.length > 0) {
    const namedAi = withPath.find((l) => /ai\s*库/i.test(l.title || ''));
    const aiLink = namedAi || withPath[0];
    return {
      aiLink,
      relatedLinks: links.filter((l) => l !== aiLink)
    };
  }

  const fallbackPath = normalizeTaskProjectPath(task?.projectPath);
  if (fallbackPath) {
    return {
      aiLink: { id: links[0]?.id || 'primary', path: fallbackPath },
      relatedLinks: links
    };
  }

  return { relatedLinks: links };
}

/** 取主题自己的「AI 库」路径（不做父主题继承） */
export function getTaskAiProjectPath(
  task?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null
): string | undefined {
  return normalizeTaskProjectPath(splitTaskProjectLinksByRole(task).aiLink?.path);
}

/** 取生效的「AI 库」路径：自身未设置时继承主主题的 AI 库 */
export function getEffectiveTaskAiProjectPath(
  task?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null,
  inheritedParent?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null
): string | undefined {
  return getTaskAiProjectPath(task) ?? getTaskAiProjectPath(inheritedParent);
}

export function normalizeTaskParentId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim();
  return cleaned || undefined;
}

export function getInheritedParentTask(
  task?: PlannerTask | null,
  allTasks?: PlannerTask[] | null
): PlannerTask | undefined {
  if (!task || !task.parentTaskId || !Array.isArray(allTasks)) return undefined;
  const pid = task.parentTaskId.trim();
  if (!pid || pid === task.id) return undefined;
  const directParent = allTasks.find((t) => t && t.id === pid);
  if (!directParent) return undefined;
  if (directParent.parentTaskId && directParent.parentTaskId !== directParent.id && directParent.parentTaskId !== task.id) {
    const root = allTasks.find((t) => t && t.id === directParent.parentTaskId);
    if (root && root.id !== task.id && !root.parentTaskId) return root;
  }
  return directParent;
}

export function getEffectiveTaskProjectLinks(
  task?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null,
  inheritedParent?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null
): TaskProjectLink[] {
  const collect = (target?: Pick<PlannerTask, 'projectPath' | 'projectLinks'> | null): TaskProjectLink[] => {
    if (!target) return [];
    if (Array.isArray(target.projectLinks) && target.projectLinks.length > 0) {
      return target.projectLinks
        .map((l, idx) => ({
          id: l.id || `proj_${idx + 1}`,
          ...(l.title && l.title.trim() ? { title: l.title.trim() } : {}),
          path: normalizeTaskProjectPath(l.path) || '',
          ...(l.role === 'ai' || l.role === 'related' ? { role: l.role } : {}),
          ...(l.scanEnabled === false ? { scanEnabled: false } : {})
        }))
        .filter((l) => Boolean(l.path));
    }
    const single = normalizeTaskProjectPath(target.projectPath);
    return single ? [{ id: 'primary', path: single }] : [];
  };
  const own = collect(task);
  if (own.length > 0) return own;
  return collect(inheritedParent);
}

/**
 * 清洗 Antigravity 项目 ID 列表。
 * - 非数组返回 undefined（表示「未显式设置」，走父主题继承）
 * - 数组（含空数组）返回去重后的字符串数组，表示主题自身的显式设置
 */
export function normalizeAgyProjectIds(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * 取主题生效的 Antigravity 项目绑定：
 * 仅当 task.agyProjectIds === undefined 时继承父主题；显式数组（含 []）优先。
 */
export function getEffectiveTaskAgyProjectIds(
  task?: Pick<PlannerTask, 'agyProjectIds'> | null,
  inheritedParent?: Pick<PlannerTask, 'agyProjectIds'> | null
): string[] {
  const own = normalizeAgyProjectIds(task?.agyProjectIds);
  if (own !== undefined) return own;
  return normalizeAgyProjectIds(inheritedParent?.agyProjectIds) ?? [];
}

const VALID_AI_TOOLS = new Set<AiToolConfigKind>(['claude', 'antigravity', 'codex', 'cursor']);
const VALID_AI_ARTIFACT_CATEGORIES = new Set<AiConfigArtifactItem['category']>(['rule', 'settings', 'hook', 'mcp', 'plugin']);
const VALID_AI_SKILL_KINDS = new Set<AiConfigSkillItem['kind']>(['skill', 'command', 'agent']);

function normalizeAiToolKindValue(raw: unknown): AiToolConfigKind | undefined {
  return typeof raw === 'string' && VALID_AI_TOOLS.has(raw as AiToolConfigKind) ? (raw as AiToolConfigKind) : undefined;
}

function normalizeAiScopeValue(raw: unknown): 'project' | 'global' {
  return raw === 'global' ? 'global' : 'project';
}

export function normalizeSkillUsageNotesMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    const k = typeof rawKey === 'string' ? rawKey.trim() : '';
    const v = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (k && v) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function normalizeTaskAiConfig(raw: unknown): TaskAiConfigProfile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const includeGlobalFalse = rec.includeGlobal === false;
  const manualNotes = normalizeTaskDescription(rec.manualNotes);
  const shelvedKeys = Array.isArray(rec.shelvedKeys)
    ? Array.from(new Set(rec.shelvedKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).map((k) => k.trim())))
    : [];
  const quickKeys = Array.isArray(rec.quickKeys)
    ? Array.from(new Set(rec.quickKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).map((k) => k.trim())))
    : [];
  const collapsedBrowseKeys = Array.isArray(rec.collapsedBrowseKeys)
    ? Array.from(new Set(rec.collapsedBrowseKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).map((k) => k.trim())))
    : [];
  const quickCustomized = rec.quickCustomized === true;
  const enabledGlobalSkillKeys = Array.isArray(rec.enabledGlobalSkillKeys)
    ? Array.from(new Set(rec.enabledGlobalSkillKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).map((k) => k.trim())))
    : [];
  const skillUsageNotes = normalizeSkillUsageNotesMap(rec.skillUsageNotes) || {};

  let snapshot: AiConfigScanSnapshot | undefined;
  if (rec.snapshot && typeof rec.snapshot === 'object') {
    const snap = rec.snapshot as Record<string, unknown>;
    const scannedAt = typeof snap.scannedAt === 'number' && Number.isFinite(snap.scannedAt) && snap.scannedAt > 0
      ? snap.scannedAt
      : 0;
    if (scannedAt > 0) {
      const scannedPaths = Array.isArray(snap.scannedPaths)
        ? snap.scannedPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];
      const dirDetections: AiConfigDirDetection[] = Array.isArray(snap.dirDetections)
        ? snap.dirDetections
            .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && typeof (d as Record<string, unknown>).path === 'string'))
            .map((d) => ({
              path: String(d.path),
              ...(typeof d.title === 'string' && d.title.trim() ? { title: d.title.trim() } : {}),
              scope: normalizeAiScopeValue(d.scope),
              exists: Boolean(d.exists),
              detectedTools: Array.isArray(d.detectedTools)
                ? d.detectedTools.map(normalizeAiToolKindValue).filter((t): t is AiToolConfigKind => Boolean(t))
                : [],
              skillCount: typeof d.skillCount === 'number' && Number.isFinite(d.skillCount) ? d.skillCount : 0,
              ruleCount: typeof d.ruleCount === 'number' && Number.isFinite(d.ruleCount) ? d.ruleCount : 0,
              shelvedCount: typeof d.shelvedCount === 'number' && Number.isFinite(d.shelvedCount) ? d.shelvedCount : 0,
              mcpCount: typeof d.mcpCount === 'number' && Number.isFinite(d.mcpCount) ? d.mcpCount : 0,
              hookCount: typeof d.hookCount === 'number' && Number.isFinite(d.hookCount) ? d.hookCount : 0
            }))
        : [];
      const tools: AiConfigToolSummary[] = Array.isArray(snap.tools)
        ? snap.tools
            .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
            .map((t) => {
              const tool = normalizeAiToolKindValue(t.tool);
              if (!tool) return null;
              return {
                tool,
                label: typeof t.label === 'string' && t.label.trim() ? t.label.trim() : tool,
                configured: Boolean(t.configured),
                scopes: Array.isArray(t.scopes)
                  ? Array.from(new Set(t.scopes.map(normalizeAiScopeValue)))
                  : [],
                activeRuleCount: typeof t.activeRuleCount === 'number' && Number.isFinite(t.activeRuleCount) ? t.activeRuleCount : 0,
                activeSkillCount: typeof t.activeSkillCount === 'number' && Number.isFinite(t.activeSkillCount) ? t.activeSkillCount : 0,
                activeHookCount: typeof t.activeHookCount === 'number' && Number.isFinite(t.activeHookCount) ? t.activeHookCount : 0,
                activeMcpCount: typeof t.activeMcpCount === 'number' && Number.isFinite(t.activeMcpCount) ? t.activeMcpCount : 0,
                shelvedCount: typeof t.shelvedCount === 'number' && Number.isFinite(t.shelvedCount) ? t.shelvedCount : 0
              };
            })
            .filter((t): t is AiConfigToolSummary => Boolean(t))
        : [];
      const skills: AiConfigSkillItem[] = Array.isArray(snap.skills)
        ? snap.skills
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s) => {
              const tool = normalizeAiToolKindValue(s.tool);
              if (!tool || typeof s.key !== 'string' || !s.key.trim()) return null;
              return {
                key: s.key.trim(),
                tool,
                toolLabel: typeof s.toolLabel === 'string' ? s.toolLabel : tool,
                scope: normalizeAiScopeValue(s.scope),
                name: typeof s.name === 'string' ? s.name : '',
                description: typeof s.description === 'string' ? s.description : '',
                triggerHint: typeof s.triggerHint === 'string' ? s.triggerHint : '',
                ...(typeof s.slashCommand === 'string' && s.slashCommand.trim() ? { slashCommand: s.slashCommand.trim() } : {}),
                filePath: typeof s.filePath === 'string' ? s.filePath : '',
                sourcePath: typeof s.sourcePath === 'string' ? s.sourcePath : '',
                ...(typeof s.sourceTitle === 'string' && s.sourceTitle.trim() ? { sourceTitle: s.sourceTitle.trim() } : {}),
                kind: VALID_AI_SKILL_KINDS.has(s.kind as AiConfigSkillItem['kind']) ? (s.kind as AiConfigSkillItem['kind']) : 'skill',
                status: s.status === 'shelved' ? 'shelved' : 'active',
                ...(typeof s.shelvedReason === 'string' && s.shelvedReason.trim() ? { shelvedReason: s.shelvedReason.trim() } : {})
              };
            })
            .filter((s): s is AiConfigSkillItem => Boolean(s))
        : [];
      const artifacts: AiConfigArtifactItem[] = Array.isArray(snap.artifacts)
        ? snap.artifacts
            .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
            .map((a) => {
              const tool = normalizeAiToolKindValue(a.tool);
              if (!tool || typeof a.key !== 'string' || !a.key.trim()) return null;
              return {
                key: a.key.trim(),
                tool,
                toolLabel: typeof a.toolLabel === 'string' ? a.toolLabel : tool,
                scope: normalizeAiScopeValue(a.scope),
                category: VALID_AI_ARTIFACT_CATEGORIES.has(a.category as AiConfigArtifactItem['category'])
                  ? (a.category as AiConfigArtifactItem['category'])
                  : 'rule',
                name: typeof a.name === 'string' ? a.name : '',
                summary: typeof a.summary === 'string' ? a.summary : '',
                filePath: typeof a.filePath === 'string' ? a.filePath : '',
                sourcePath: typeof a.sourcePath === 'string' ? a.sourcePath : '',
                ...(typeof a.sourceTitle === 'string' && a.sourceTitle.trim() ? { sourceTitle: a.sourceTitle.trim() } : {}),
                status: a.status === 'shelved' ? 'shelved' : 'active',
                ...(typeof a.shelvedReason === 'string' && a.shelvedReason.trim() ? { shelvedReason: a.shelvedReason.trim() } : {})
              };
            })
            .filter((a): a is AiConfigArtifactItem => Boolean(a))
        : [];
      const projectHighlights: AiConfigProjectHighlight[] = Array.isArray(snap.projectHighlights)
        ? snap.projectHighlights
            .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
            .map((h) => {
              const tool = normalizeAiToolKindValue(h.tool);
              if (!tool) return null;
              return {
                title: typeof h.title === 'string' ? h.title : '',
                detail: typeof h.detail === 'string' ? h.detail : '',
                tool,
                toolLabel: typeof h.toolLabel === 'string' ? h.toolLabel : tool,
                ...(typeof h.filePath === 'string' && h.filePath.trim() ? { filePath: h.filePath.trim() } : {})
              };
            })
            .filter((h): h is AiConfigProjectHighlight => Boolean(h))
        : [];

      const projectOverview = typeof snap.projectOverview === 'string' && snap.projectOverview.trim()
        ? snap.projectOverview.trim()
        : undefined;

      snapshot = {
        scannedAt,
        includeGlobal: snap.includeGlobal !== false,
        scannedPaths,
        ...(projectOverview ? { projectOverview } : {}),
        dirDetections,
        tools,
        skills,
        artifacts,
        projectHighlights
      };
    }
  }

  const productBuiltinAiFeatures: ProductBuiltinAiFeatureItem[] = [];
  if (Array.isArray(rec.productBuiltinAiFeatures)) {
    const seenIds = new Set<string>();
    for (let i = 0; i < rec.productBuiltinAiFeatures.length; i += 1) {
      const item = rec.productBuiltinAiFeatures[i];
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name.trim() : '';
      const scenario = typeof r.scenario === 'string' ? r.scenario.trim() : '';
      const promptOrConfig = typeof r.promptOrConfig === 'string' ? r.promptOrConfig.trim() : '';
      const filePath = typeof r.filePath === 'string' ? r.filePath.trim() : '';
      const linkedTaskId = typeof r.linkedTaskId === 'string' ? r.linkedTaskId.trim() : '';
      if (!name && !scenario && !promptOrConfig) continue;
      const rawId = typeof r.id === 'string' ? r.id.trim() : '';
      const id = rawId && !seenIds.has(rawId) ? rawId : `pbf_${i + 1}`;
      seenIds.add(id);
      productBuiltinAiFeatures.push({
        id,
        name,
        scenario,
        promptOrConfig,
        ...(filePath ? { filePath } : {}),
        ...(linkedTaskId ? { linkedTaskId } : {})
      });
    }
  }
  const hasProductBuiltinAi = rec.hasProductBuiltinAi === true || productBuiltinAiFeatures.length > 0;
  const productBuiltinAiUpdatedAt =
    hasProductBuiltinAi &&
    typeof rec.productBuiltinAiUpdatedAt === 'number' &&
    Number.isFinite(rec.productBuiltinAiUpdatedAt) &&
    rec.productBuiltinAiUpdatedAt > 0
      ? rec.productBuiltinAiUpdatedAt
      : undefined;

  const hasSkillNotes = Object.keys(skillUsageNotes).length > 0;
  if (
    !includeGlobalFalse &&
    !manualNotes &&
    shelvedKeys.length === 0 &&
    quickKeys.length === 0 &&
    collapsedBrowseKeys.length === 0 &&
    !quickCustomized &&
    enabledGlobalSkillKeys.length === 0 &&
    !hasSkillNotes &&
    !hasProductBuiltinAi &&
    !snapshot
  ) {
    return undefined;
  }
  return {
    ...(includeGlobalFalse ? { includeGlobal: false } : {}),
    ...(manualNotes ? { manualNotes } : {}),
    ...(shelvedKeys.length > 0 ? { shelvedKeys } : {}),
    ...(quickKeys.length > 0 ? { quickKeys } : {}),
    ...(collapsedBrowseKeys.length > 0 ? { collapsedBrowseKeys } : {}),
    ...(quickCustomized ? { quickCustomized: true } : {}),
    ...(enabledGlobalSkillKeys.length > 0 ? { enabledGlobalSkillKeys } : {}),
    ...(hasSkillNotes ? { skillUsageNotes } : {}),
    ...(hasProductBuiltinAi ? { hasProductBuiltinAi: true } : {}),
    ...(productBuiltinAiFeatures.length > 0 ? { productBuiltinAiFeatures } : {}),
    ...(productBuiltinAiUpdatedAt ? { productBuiltinAiUpdatedAt } : {}),
    ...(snapshot ? { snapshot } : {})
  };
}

export function normalizeTaskDescription(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim();
  return cleaned || undefined;
}

export function normalizeCustomMetaItems(raw: unknown): CustomMetaItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m) => ({
      key: typeof m.key === 'string' ? m.key.trim() : '',
      value: typeof m.value === 'string' ? m.value.trim() : ''
    }))
    .filter((m) => Boolean(m.key || m.value));
  return cleaned.length > 0 ? cleaned : undefined;
}

export function normalizeNodeRefs(
  raw: unknown,
  selfNodeId?: string,
  globalNodeTaskMap?: Map<string, string>
): NodeReference[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: NodeReference[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const nodeId = typeof rec.nodeId === 'string' ? rec.nodeId.trim() : '';
    if (!nodeId || (selfNodeId && nodeId === selfNodeId)) continue;
    if (globalNodeTaskMap && !globalNodeTaskMap.has(nodeId)) continue;
    const scope: AttachmentScope = rec.scope === 'waiting' ? 'waiting' : 'prompt';
    const key = `${nodeId}::${scope}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const resolvedTaskId =
      globalNodeTaskMap?.get(nodeId) ||
      (typeof rec.taskId === 'string' && rec.taskId.trim() ? rec.taskId.trim() : undefined);
    const token = typeof rec.token === 'string' && rec.token.trim() ? rec.token.trim() : undefined;
    cleaned.push({
      nodeId,
      ...(resolvedTaskId ? { taskId: resolvedTaskId } : {}),
      scope,
      ...(token ? { token } : {})
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Returns user-defined short title if present, otherwise extracts the first
 * meaningful line of promptText so users are never forced to write titles.
 */
export function getNodeDisplayTitle(node: Partial<PlanNode>): string {
  const custom = (node?.title || '').trim();
  if (custom) return custom;
  const lines = (node?.promptText || '').split(/\r?\n/);
  for (const raw of lines) {
    let cleaned = raw
      .trim()
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*•]\s*(?:\[(?: |x|X)\]\s*)?/, '')
      .replace(/^\d+(?:\.\d+)*[、.)]\s*/, '')
      .replace(/^[⏳✅✓○◉◷↻⏸✕🔒]+\s*/g, '')
      .replace(/^\[弃\]\s*/, '')
      .trim();
    if (cleaned) {
      return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
    }
  }
  const atts = Array.isArray(node?.attachments) ? node.attachments : [];
  if (atts.length > 0) {
    const first = atts[0]?.name || '附件';
    return atts.length > 1 ? `📎 ${first} 等${atts.length}个` : `📎 ${first}`;
  }
  return '（未写指令内容）';
}

export function normalizeFreeTags(rawTags: unknown): string[] | undefined {
  if (!Array.isArray(rawTags)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/^#+/, '').trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out.length > 0 ? out : undefined;
}

function normalizeOriginContext(raw: unknown): { value?: NodeOriginContext; changed: boolean } {
  if (!raw || typeof raw !== 'object') {
    return { value: undefined, changed: raw !== undefined };
  }
  const src = raw as Record<string, unknown>;
  const taskId = typeof src.taskId === 'string' && src.taskId.trim() ? src.taskId.trim() : undefined;
  const taskTitle = typeof src.taskTitle === 'string' ? src.taskTitle.trim() : '';
  const dialogId = typeof src.dialogId === 'string' && src.dialogId.trim() ? src.dialogId.trim() : undefined;
  const dialogTitle = typeof src.dialogTitle === 'string' && src.dialogTitle.trim() ? src.dialogTitle.trim() : undefined;
  const linkedNodeId =
    typeof src.linkedNodeId === 'string' && src.linkedNodeId.trim() ? src.linkedNodeId.trim() : undefined;
  const linkedNodeTitle =
    typeof src.linkedNodeTitle === 'string' && src.linkedNodeTitle.trim() ? src.linkedNodeTitle.trim() : undefined;
  const contextNote = typeof src.contextNote === 'string' && src.contextNote.trim() ? src.contextNote.trim() : undefined;
  const capturedAt = typeof src.capturedAt === 'number' && Number.isFinite(src.capturedAt) ? src.capturedAt : Date.now();

  if (!taskTitle && !dialogTitle && !linkedNodeTitle && !contextNote) {
    return { value: undefined, changed: true };
  }

  const next: NodeOriginContext = {
    ...(taskId ? { taskId } : {}),
    taskTitle: taskTitle || '原项目任务',
    ...(dialogId ? { dialogId } : {}),
    ...(dialogTitle ? { dialogTitle } : {}),
    ...(linkedNodeId ? { linkedNodeId } : {}),
    ...(linkedNodeTitle ? { linkedNodeTitle } : {}),
    ...(contextNote ? { contextNote } : {}),
    capturedAt
  };

  const changed =
    src.taskId !== next.taskId ||
    src.taskTitle !== next.taskTitle ||
    src.dialogId !== next.dialogId ||
    src.dialogTitle !== next.dialogTitle ||
    src.linkedNodeId !== next.linkedNodeId ||
    src.linkedNodeTitle !== next.linkedNodeTitle ||
    src.contextNote !== next.contextNote ||
    src.capturedAt !== next.capturedAt;

  return { value: next, changed };
}

export function getDefaultTagSchema(): TagSchemaKey[] {
  return [
    {
      id: 'nature_other',
      category: 'nature',
      label: '其他标签',
      mode: 'multi',
      options: [
        { id: 'high_yield', label: '💎 高收益' },
        { id: 'how_to_implement', label: '💭 怎么实现' }
      ]
    },
    {
      id: 'context_pref',
      category: 'followup',
      label: '上下文偏好',
      mode: 'single',
      options: [
        { id: 'with_context', label: '💬 有', summaryLabel: '💬 有上下文' },
        { id: 'no_context', label: '🧹 无', summaryLabel: '🧹 无上下文' }
      ]
    },
    {
      id: 'followup_other',
      category: 'followup',
      label: '其他标签',
      mode: 'multi',
      options: [
        { id: 'use_worktree', label: '🌿 开worktree处理' }
      ]
    }
  ];
}

export function normalizeTagSchema(raw: unknown): TagSchemaKey[] {
  if (!Array.isArray(raw)) {
    return getDefaultTagSchema();
  }
  const seenKeys = new Set<string>();
  const out: TagSchemaKey[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<TagSchemaKey>;
    const label = typeof rec.label === 'string' ? rec.label.trim() : '';
    if (!label) continue;
    const category: TagCategoryId = rec.category === 'followup' ? 'followup' : 'nature';
    const mode: TagSelectMode = rec.mode === 'single' ? 'single' : 'multi';
    let id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : uid('tk');
    while (seenKeys.has(id)) {
      id = uid('tk');
    }
    seenKeys.add(id);
    const seenOpts = new Set<string>();
    const options: TagSchemaOption[] = [];
    for (const rawOpt of Array.isArray(rec.options) ? rec.options : []) {
      if (!rawOpt || typeof rawOpt !== 'object') continue;
      const oRec = rawOpt as Partial<TagSchemaOption>;
      const optLabel = typeof oRec.label === 'string' ? oRec.label.trim() : '';
      if (!optLabel) continue;
      let optId = typeof oRec.id === 'string' && oRec.id.trim() ? oRec.id.trim() : uid('tv');
      while (seenOpts.has(optId)) {
        optId = uid('tv');
      }
      seenOpts.add(optId);
      const summaryLabel = typeof oRec.summaryLabel === 'string' && oRec.summaryLabel.trim()
        ? oRec.summaryLabel.trim()
        : undefined;
      options.push({
        id: optId,
        label: optLabel,
        ...(summaryLabel ? { summaryLabel } : {})
      });
    }
    out.push({ id, category, label, mode, options });
  }
  return out;
}

export function normalizeNodeTagValues(
  rawTagValues: unknown,
  schema?: TagSchemaKey[]
): Record<string, string[]> | undefined {
  if (!rawTagValues || typeof rawTagValues !== 'object' || Array.isArray(rawTagValues)) {
    return undefined;
  }
  const keyMap = schema ? new Map(schema.map((k) => [k.id, k])) : null;
  const out: Record<string, string[]> = {};
  for (const [keyId, rawList] of Object.entries(rawTagValues as Record<string, unknown>)) {
    const cleanKey = keyId.trim();
    if (!cleanKey || !Array.isArray(rawList)) continue;
    const schemaKey = keyMap ? keyMap.get(cleanKey) : undefined;
    if (keyMap && !schemaKey) continue;
    const validOptSet = schemaKey ? new Set(schemaKey.options.map((o) => o.id)) : null;
    const seen = new Set<string>();
    const vals: string[] = [];
    for (const item of rawList) {
      if (typeof item !== 'string') continue;
      const v = item.trim();
      if (!v || seen.has(v)) continue;
      if (validOptSet && !validOptSet.has(v)) continue;
      seen.add(v);
      vals.push(v);
      if (schemaKey?.mode === 'single') break;
    }
    if (vals.length > 0) {
      out[cleanKey] = vals;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mergeLegacyTagsIntoTagValues(
  raw: {
    tagValues?: unknown;
    highYield?: unknown;
    howToImplement?: unknown;
    readinessTag?: unknown;
    contextPreference?: unknown;
    useWorktree?: unknown;
  } | null | undefined,
  schema?: TagSchemaKey[]
): Record<string, string[]> | undefined {
  const base = normalizeNodeTagValues(raw?.tagValues, undefined) || {};
  const addVal = (keyId: string, optId: string, single = false) => {
    const cur = Array.isArray(base[keyId]) ? base[keyId] : [];
    if (single) {
      if (cur.length === 0) base[keyId] = [optId];
    } else if (!cur.includes(optId)) {
      base[keyId] = [...cur, optId];
    }
  };
  if (raw?.highYield === true) addVal('nature_other', 'high_yield');
  if (raw?.howToImplement === true || raw?.readinessTag === 'how_to_implement') {
    addVal('nature_other', 'how_to_implement');
  }
  if (raw?.contextPreference === 'with_context' || raw?.contextPreference === 'no_context') {
    addVal('context_pref', raw.contextPreference, true);
  }
  if (raw?.useWorktree === true) addVal('followup_other', 'use_worktree');
  return normalizeNodeTagValues(base, schema);
}

export function createNode(partial?: Partial<PlanNode>): PlanNode {
  const legacyReadiness = (partial as { readinessTag?: unknown } | undefined)?.readinessTag;
  const tagValues = mergeLegacyTagsIntoTagValues(
    {
      tagValues: partial?.tagValues,
      highYield: partial?.highYield,
      howToImplement: partial?.howToImplement,
      readinessTag: legacyReadiness,
      contextPreference: partial?.contextPreference,
      useWorktree: partial?.useWorktree
    },
    undefined
  );
  const tags = normalizeFreeTags(partial?.tags);
  const originContext = normalizeOriginContext(partial?.originContext).value;
  const sectionId = typeof partial?.sectionId === 'string' && partial.sectionId.trim() ? partial.sectionId.trim() : undefined;
  return {
    id: partial?.id ?? uid('node'),
    title: partial?.title ?? '',
    growthKind: partial?.growthKind ?? 'main',
    status: partial?.status ?? 'draft',
    promptText: partial?.promptText ?? '',
    isSentLocked: partial?.isSentLocked ?? false,
    sentCardCollapsed: partial?.sentCardCollapsed ?? false,
    waitingNotes: partial?.waitingNotes ?? '',
    attachments: Array.isArray(partial?.attachments) ? partial.attachments : [],
    criteria: partial?.criteria ?? [],
    extraNotes: partial?.extraNotes ?? '',
    parentId: partial?.parentId ?? '',
    dialogId: partial?.dialogId ?? '',
    ...(sectionId ? { sectionId } : {}),
    dialogMode: partial?.dialogMode ?? 'inherit',
    sessionId: partial?.sessionId ?? '',
    dependsOnId: partial?.dependsOnId ?? '',
    collapsed: partial?.collapsed ?? false,
    children: partial?.children ?? [],
    ...(partial?.aiTool ? { aiTool: partial.aiTool } : {}),
    ...(Array.isArray(partial?.customMeta) && partial.customMeta.length > 0
      ? { customMeta: partial.customMeta }
      : {}),
    ...(tagValues ? { tagValues } : {}),
    ...(tags ? { tags } : {}),
    ...(originContext ? { originContext } : {}),
    ...(() => {
      const ids = getNodeActiveModuleIds(partial);
      if (ids.length === 0) return {};
      return ids.length > 1
        ? { activeModuleId: ids[0], activeModuleIds: ids }
        : { activeModuleId: ids[0] };
    })(),
    ...(Array.isArray(partial?.excludedModulePaths) && partial.excludedModulePaths.length > 0
      ? {
          excludedModulePaths: Array.from(
            new Set(partial.excludedModulePaths.map((p) => String(p || '').trim()).filter(Boolean))
          )
        }
      : {}),
    ...(partial?.excludeModuleContextNote === true ? { excludeModuleContextNote: true } : {}),
    ...(Array.isArray(partial?.excludedModuleNoteIds) && partial.excludedModuleNoteIds.length > 0
      ? {
          excludedModuleNoteIds: Array.from(
            new Set(partial.excludedModuleNoteIds.map((id) => String(id || '').trim()).filter(Boolean))
          )
        }
      : {}),
    updatedAt: Date.now()
  };
}

export function createEmptyTask(
  title = '新 AI 对话规划',
  initialGroupKind: GroupKind = 'dialog'
): PlannerTask {
  const mainDlgId = uid('dlg');
  const isTopic = initialGroupKind === 'topic';
  return {
    id: uid('task'),
    title,
    rootSessionId: '',
    firstPrompt: '',
    dialogs: [
      {
        id: mainDlgId,
        ...(isTopic ? { title: '草稿箱' } : {}),
        sessionId: '',
        isNew: false,
        kind: isTopic ? 'topic' : 'dialog'
      }
    ],
    nodes: [
      createNode({
        title: '',
        growthKind: 'main',
        status: 'draft',
        dialogId: mainDlgId,
        dialogMode: 'inherit',
        criteria: []
      })
    ],
    unexpectedItems: [],
    updatedAt: Date.now()
  };
}

export function createStarterState(): PlannerState {
  const sampleTaskId = uid('task');
  const mainDlgId = uid('dlg');
  const testDlgId = uid('dlg');
  const step1Id = uid('node');
  const step1RetryId = uid('node');
  const step2SeqId = uid('node');
  const step3CleanId = uid('node');

  const step1 = createNode({
    id: step1Id,
    title: '提炼本季度 3 项核心成果',
    growthKind: 'main',
    status: 'done',
    isSentLocked: true,
    sentCardCollapsed: false,
    dialogId: mainDlgId,
    dialogMode: 'inherit',
    aiTool: 'Antigravity',
    sessionId: 'sess-demo-01',
    dependsOnId: '',
    promptText: '帮我把这季度的工作零散记录整理成 3 条核心成果，每条按「背景 → 做法 → 结果」写清楚，方便月底复盘。',
    waitingNotes: '复盘提醒：重点突出跨团队协作提效和用户满意度变化，少堆流水账。',
    criteria: [],
    extraNotes: '',
    children: []
  });

  const step1Retry = createNode({
    id: step1RetryId,
    title: '补充关键数据对比与改进点',
    growthKind: 'deepen',
    status: 'done',
    parentId: step1Id,
    dialogId: mainDlgId,
    dialogMode: 'inherit',
    aiTool: 'Antigravity',
    sessionId: 'sess-demo-01',
    dependsOnId: '',
    promptText: '刚才那版总结偏笼统，请把每条成果对应的前后数据对比补上，再加一条下季度最值得先改的短板。',
    waitingNotes: '',
    criteria: [],
    extraNotes: '',
    children: []
  });

  const step2Seq = createNode({
    id: step2SeqId,
    title: '整理成一页纸复盘清单',
    growthKind: 'bundle',
    status: 'done',
    parentId: '',
    dialogId: mainDlgId,
    dialogMode: 'inherit',
    aiTool: 'Antigravity',
    sessionId: 'sess-demo-01',
    dependsOnId: '',
    promptText: '把上面确认好的 3 条成果和下季度计划浓缩成一页纸要点，控制在 300 字以内，方便发团队群同步。',
    waitingNotes: '',
    criteria: [],
    extraNotes: '',
    children: []
  });

  const step3Clean = createNode({
    id: step3CleanId,
    title: '改写成 5 分钟口头汇报提纲',
    growthKind: 'main',
    status: 'done',
    parentId: '',
    dialogId: testDlgId,
    dialogMode: 'inherit',
    aiTool: 'Antigravity',
    sessionId: 'sess-demo-02',
    dependsOnId: '',
    promptText: '基于刚刚定稿的季度复盘要点，帮我改写成一份 5 分钟口头汇报提纲，语气自然口语化，开头先抛核心结论。',
    waitingNotes: '',
    criteria: [],
    extraNotes: '',
    children: []
  });

  const sampleTask: PlannerTask = {
    id: sampleTaskId,
    title: '示例：整理季度工作复盘（可编辑/删除）',
    rootSessionId: 'sess-demo-01',
    firstPrompt: '',
    dialogs: [
      {
        id: mainDlgId,
        title: '梳理本季度核心成果与数据亮点',
        aiTool: 'Antigravity',
        sessionId: 'sess-demo-01',
        isNew: false,
        kind: 'dialog'
      },
      {
        id: testDlgId,
        title: '把复盘要点改写成 5 分钟汇报提纲',
        aiTool: 'Antigravity',
        sessionId: 'sess-demo-02',
        isNew: false,
        kind: 'dialog'
      }
    ],
    nodes: [step1, step1Retry, step2Seq, step3Clean],
    unexpectedItems: [],
    updatedAt: Date.now()
  };

  return {
    version: 2,
    activeTaskId: sampleTaskId,
    tasks: [sampleTask]
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function migrateLegacyNode(raw: any): PlanNode {
  const statusMap: Record<string, NodeStatus> = {
    draft: 'draft',
    idea: 'draft',
    paused: 'draft',
    waiting: 'waiting',
    reviewing: 'reviewing',
    retry: 'reviewing',
    misaligned: 'reviewing',
    done: 'done',
    abandoned: 'done'
  };
  const dialogMode: DialogMode =
    raw?.dialogMode === 'new' || raw?.contextMode === 'fork' ? 'new' : 'inherit';
  const growthKind: GrowthKind =
    raw?.growthKind === 'deepen' || raw?.growthKind === 'bundle' || raw?.growthKind === 'unexpected'
      ? raw.growthKind
      : 'main';
  const aiTool = typeof raw?.aiTool === 'string' && raw.aiTool.trim() ? raw.aiTool.trim() : undefined;
  const customMeta: CustomMetaItem[] | undefined = Array.isArray(raw?.customMeta)
    ? raw.customMeta
        .filter((m: any) => m && typeof m === 'object')
        .map((m: any) => ({
          key: typeof m.key === 'string' ? m.key.trim() : '',
          value: typeof m.value === 'string' ? m.value.trim() : ''
        }))
        .filter((m: CustomMetaItem) => Boolean(m.key || m.value))
    : undefined;
  const tagValues = mergeLegacyTagsIntoTagValues(raw, undefined);
  const tags = normalizeFreeTags(raw?.tags);
  const originContext = normalizeOriginContext(raw?.originContext).value;
  const sectionId = typeof raw?.sectionId === 'string' && raw.sectionId.trim() ? raw.sectionId.trim() : undefined;
  const rawNodeId = typeof raw?.id === 'string' ? raw.id : uid('node');
  const refs = normalizeNodeRefs(raw?.refs, rawNodeId);
  const outcomeNote = typeof raw?.outcomeNote === 'string' && raw.outcomeNote.trim() ? raw.outcomeNote.trim() : undefined;

  return {
    id: rawNodeId,
    title: typeof raw?.title === 'string' ? raw.title : '迁移步骤',
    growthKind,
    status: statusMap[raw?.status] ?? 'draft',
    promptText: typeof raw?.promptText === 'string' ? raw.promptText : (typeof raw?.nextPrompt === 'string' ? raw.nextPrompt : ''),
    isSentLocked: Boolean(raw?.isSentLocked),
    sentCardCollapsed: Boolean(raw?.sentCardCollapsed),
    waitingNotes: typeof raw?.waitingNotes === 'string' ? raw.waitingNotes : '',
    attachments: Array.isArray(raw?.attachments) ? raw.attachments : [],
    ...(refs ? { refs } : {}),
    criteria: Array.isArray(raw?.criteria) ? raw.criteria : [],
    extraNotes: typeof raw?.extraNotes === 'string' ? raw.extraNotes : (typeof raw?.insights === 'string' ? raw.insights : ''),
    parentId: typeof raw?.parentId === 'string' ? raw.parentId : undefined,
    dialogId: typeof raw?.dialogId === 'string' ? raw.dialogId : '',
    ...(sectionId ? { sectionId } : {}),
    dialogMode,
    sessionId: typeof raw?.sessionId === 'string' ? raw.sessionId : '',
    dependsOnId: typeof raw?.dependsOnId === 'string' ? raw.dependsOnId : '',
    collapsed: Boolean(raw?.collapsed),
    children: Array.isArray(raw?.children) ? raw.children.map(migrateLegacyNode) : [],
    waitingStartedAt: typeof raw?.waitingStartedAt === 'number' ? raw.waitingStartedAt : undefined,
    ...(aiTool ? { aiTool } : {}),
    ...(customMeta && customMeta.length > 0 ? { customMeta } : {}),
    ...(tagValues ? { tagValues } : {}),
    ...(tags ? { tags } : {}),
    ...(originContext ? { originContext } : {}),
    ...(outcomeNote ? { outcomeNote } : {}),
    ...(() => {
      const ids = getNodeActiveModuleIds(raw);
      if (ids.length === 0) return {};
      return ids.length > 1
        ? { activeModuleId: ids[0], activeModuleIds: ids }
        : { activeModuleId: ids[0] };
    })(),
    ...(Array.isArray(raw?.excludedModulePaths) && raw.excludedModulePaths.length > 0
      ? {
          excludedModulePaths: Array.from(
            new Set(raw.excludedModulePaths.map((p: unknown) => String(p || '').trim()).filter(Boolean))
          )
        }
      : {}),
    ...(raw?.excludeModuleContextNote === true ? { excludeModuleContextNote: true } : {}),
    ...(Array.isArray(raw?.excludedModuleNoteIds) && raw.excludedModuleNoteIds.length > 0
      ? {
          excludedModuleNoteIds: Array.from(
            new Set(raw.excludedModuleNoteIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))
          )
        }
      : {}),
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now()
  };
}

export function findNodeById(nodes: PlanNode[], targetId: string): PlanNode | undefined {
  for (const n of nodes) {
    if (n.id === targetId) return n;
    if (n.children?.length) {
      const hit = findNodeById(n.children, targetId);
      if (hit) return hit;
    }
  }
  return undefined;
}

/**
 * Flattens legacy nested child nodes into task.nodes in pre-order while
 * preserving each node's effective Session ID so steps inside the same dialog
 * can be ordered freely as a linear sequence.
 */
export function flattenTaskNodes(task: PlannerTask): boolean {
  let mutated = false;
  const flat: PlanNode[] = [];
  const rootSid = (task.rootSessionId || '').trim();

  const walk = (nodes: PlanNode[], parentEffSid: string, parentId: string) => {
    for (const n of nodes) {
      const ownSid = (n.sessionId || '').trim();
      const effSid = ownSid || (n.dialogMode === 'new' ? '' : parentEffSid);
      const children = Array.isArray(n.children) ? n.children : [];
      if (children.length > 0) {
        mutated = true;
      }
      if (!n.parentId && parentId) {
        n.parentId = parentId;
        mutated = true;
      }
      // 仅对尚未归属任何对话组的遗留节点回填有效 sessionId；已绑定 dialogId 的组内节点交由 ensureTaskDialogs 与所属组对齐
      if (!n.dialogId && !ownSid && effSid && n.dialogMode !== 'new') {
        n.sessionId = effSid;
      }
      n.children = [];
      flat.push(n);
      if (children.length > 0) {
        walk(children, effSid, n.id);
      }
    }
  };

  walk(task.nodes || [], rootSid, '');
  if (mutated) {
    task.nodes = flat;
  }
  if (
    task.firstPrompt &&
    task.nodes[0]?.promptText &&
    task.firstPrompt.trim() === task.nodes[0].promptText.trim()
  ) {
    task.firstPrompt = '';
    mutated = true;
  }
  return mutated;
}

function nextDialogTitle(dialogs: PlanDialog[], kindOrIsNew: GroupKind | boolean): string {
  const kind: GroupKind =
    typeof kindOrIsNew === 'string' ? (kindOrIsNew === 'topic' ? 'topic' : 'dialog') : 'dialog';
  if (kind !== 'topic') return '';
  const used = new Set(dialogs.filter((d) => resolveGroupKind(d) === 'topic').map((d) => d.title));
  if (!used.has('待办池') && !used.has('草稿箱')) return '草稿箱';
  let idx = Math.max(2, dialogs.filter((d) => resolveGroupKind(d) === 'topic').length + 1);
  let candidate = `草稿箱 ${idx}`;
  while (used.has(candidate)) {
    idx += 1;
    candidate = `草稿箱 ${idx}`;
  }
  return candidate;
}

function normalizeDialogSectionsArray(
  rawSections: unknown
): { sections: PlanDialogSection[] | undefined; changed: boolean } {
  if (rawSections === undefined) {
    return { sections: undefined, changed: false };
  }
  if (!Array.isArray(rawSections)) {
    return { sections: undefined, changed: true };
  }
  const seen = new Set<string>();
  const out: PlanDialogSection[] = [];
  let changed = false;
  for (const item of rawSections) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const rec = item as Partial<PlanDialogSection>;
    const trimmedId = typeof rec.id === 'string' ? rec.id.trim() : '';
    const rawTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!trimmedId && !rawTitle) {
      changed = true;
      continue;
    }
    const id = trimmedId || uid('sec');
    if (seen.has(id)) {
      changed = true;
      continue;
    }
    seen.add(id);
    const title = rawTitle || `阶段 ${out.length + 1}`;
    const collapsed = Boolean(rec.collapsed);
    if (
      id !== rec.id ||
      title !== rec.title ||
      (rec.collapsed !== undefined && rec.collapsed !== true)
    ) {
      changed = true;
    }
    out.push({
      id,
      title,
      ...(collapsed ? { collapsed: true } : {})
    });
  }
  if (out.length === 0) {
    return { sections: undefined, changed: rawSections.length > 0 || true };
  }
  return { sections: out, changed };
}

function normalizeDialogSectionsForNodes(
  task: PlannerTask,
  byId: Map<string, PlanDialog>
): boolean {
  let mutated = false;
  const nodes = task.nodes || [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const secIndexByDlg = new Map<string, { order: Map<string, number>; firstId: string }>();

  for (const dlg of byId.values()) {
    const kind = resolveGroupKind(dlg);
    if (kind !== 'topic' && Array.isArray(dlg.sections) && dlg.sections.length > 0) {
      const order = new Map<string, number>();
      dlg.sections.forEach((s, idx) => order.set(s.id, idx));
      secIndexByDlg.set(dlg.id, { order, firstId: dlg.sections[0].id });
    }
  }

  // First pass: resolve root sectionId for nodes in sectioned dialogs.
  // Nodes with an existing valid root.sectionId stay in that section (and children follow root);
  // nodes without a valid sectionId remain unsectioned (undefined) in the trailing continuation zone.
  for (const node of nodes) {
    const dlg = node.dialogId ? byId.get(node.dialogId) : undefined;
    const secInfo = dlg ? secIndexByDlg.get(dlg.id) : undefined;
    if (!dlg || !secInfo) {
      if (node.sectionId !== undefined) {
        delete node.sectionId;
        mutated = true;
      }
      continue;
    }
    let root = node;
    const seen = new Set<string>([node.id]);
    while (root.parentId && nodeById.has(root.parentId)) {
      const parent = nodeById.get(root.parentId)!;
      if (parent.dialogId !== dlg.id || seen.has(parent.id)) break;
      seen.add(parent.id);
      root = parent;
    }
    const targetSecId =
      root.sectionId && secInfo.order.has(root.sectionId) ? root.sectionId : undefined;
    if (targetSecId !== undefined) {
      if (node.sectionId !== targetSecId) {
        node.sectionId = targetSecId;
        mutated = true;
      }
    } else if (node.sectionId !== undefined) {
      delete node.sectionId;
      mutated = true;
    }
  }

  // Second pass: allow unsectioned standalone nodes and named sections to interleave freely
  // in exact chronological order, while keeping nodes of the same section contiguous
  // and honoring dlg.sections order across section slots.
  for (const [dlgId, secInfo] of secIndexByDlg.entries()) {
    const dlg = byId.get(dlgId)!;
    const dlgSections = Array.isArray(dlg.sections) ? dlg.sections : [];
    const positions: number[] = [];
    const dlgNodes: PlanNode[] = [];
    nodes.forEach((n, idx) => {
      if (n.dialogId === dlgId) {
        positions.push(idx);
        dlgNodes.push(n);
      }
    });
    if (dlgNodes.length <= 1) continue;

    const seenSecs = new Set<string>();
    let prevSecId: string | undefined = undefined;
    let lastSecOrd = -1;
    let needsReorder = false;
    for (const n of dlgNodes) {
      const s = n.sectionId;
      if (s !== prevSecId) {
        if (s !== undefined) {
          if (seenSecs.has(s)) {
            needsReorder = true;
            break;
          }
          seenSecs.add(s);
          const ord = secInfo.order.get(s) ?? 0;
          if (ord < lastSecOrd) {
            needsReorder = true;
            break;
          }
          lastSecOrd = ord;
        }
        prevSecId = s;
      }
    }

    if (needsReorder) {
      const nodesBySec = new Map<string, PlanNode[]>();
      const slotted = new Set<string>();
      const template: Array<{ kind: 'plain'; node: PlanNode } | { kind: 'secSlot' }> = [];
      for (const n of dlgNodes) {
        if (!n.sectionId) {
          template.push({ kind: 'plain', node: n });
        } else {
          let list = nodesBySec.get(n.sectionId);
          if (!list) {
            list = [];
            nodesBySec.set(n.sectionId, list);
          }
          list.push(n);
          if (!slotted.has(n.sectionId)) {
            slotted.add(n.sectionId);
            template.push({ kind: 'secSlot' });
          }
        }
      }
      const orderedSecIds = dlgSections.map((s) => s.id).filter((id) => nodesBySec.has(id));
      const rebuilt: PlanNode[] = [];
      let secCursor = 0;
      for (const item of template) {
        if (item.kind === 'plain') {
          rebuilt.push(item.node);
        } else {
          const secId = orderedSecIds[secCursor++];
          if (secId) {
            rebuilt.push(...(nodesBySec.get(secId) ?? []));
          }
        }
      }
      positions.forEach((pos, idx) => {
        if (rebuilt[idx]) nodes[pos] = rebuilt[idx];
      });
      mutated = true;
    }
  }

  return mutated;
}

/**
 * Ensures task.dialogs and every node's dialogId/sessionId/dialogMode stay normalized.
 * Legacy tasks (without dialogs/dialogId) are seamlessly grouped into first-class dialogs
 * without collapsing separately planned unstarted dialogs once dialogId exists.
 */
export function ensureTaskDialogs(task: PlannerTask): boolean {
  let mutated = false;
  const rootSid = (task.rootSessionId || '').trim();
  const dialogs: PlanDialog[] = [];
  const byId = new Map<string, PlanDialog>();
  const bySid = new Map<string, PlanDialog>();

  if (Array.isArray(task.dialogs)) {
    for (const raw of task.dialogs) {
      if (!raw || typeof raw !== 'object') {
        mutated = true;
        continue;
      }
      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : uid('dlg');
      if (byId.has(id)) {
        mutated = true;
        continue;
      }
      const kind = resolveGroupKind(raw);
      const sessionId = kind === 'topic' ? '' : (typeof raw.sessionId === 'string' ? raw.sessionId.trim() : '');
      const isNew = false;
      const archived = Boolean(raw.archived);
      const aiTool = typeof raw.aiTool === 'string' ? raw.aiTool.trim() : '';
      if (kind === 'topic') {
        const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
        const title = rawTitle || nextDialogTitle(dialogs, 'topic');
        if (title !== raw.title) mutated = true;
        raw.title = title;
        if (raw.sections !== undefined) {
          delete raw.sections;
          mutated = true;
        }
      } else {
        const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
        if (rawTitle) {
          if (raw.title !== rawTitle) {
            raw.title = rawTitle;
            mutated = true;
          }
        } else if (raw.title !== undefined) {
          delete raw.title;
          mutated = true;
        }
        const { sections, changed } = normalizeDialogSectionsArray(raw.sections);
        if (changed) mutated = true;
        if (sections) raw.sections = sections;
        else delete raw.sections;
      }
      if (raw.outlineAppliedAt !== undefined) {
        if (kind === 'topic' || typeof raw.outlineAppliedAt !== 'number' || !Number.isFinite(raw.outlineAppliedAt) || raw.outlineAppliedAt <= 0) {
          delete raw.outlineAppliedAt;
          mutated = true;
        }
      }
      if (raw.outlineNodeCount !== undefined) {
        if (kind === 'topic' || typeof raw.outlineNodeCount !== 'number' || !Number.isFinite(raw.outlineNodeCount) || raw.outlineNodeCount < 0) {
          delete raw.outlineNodeCount;
          mutated = true;
        } else {
          const floored = Math.floor(raw.outlineNodeCount);
          if (floored !== raw.outlineNodeCount) {
            raw.outlineNodeCount = floored;
            mutated = true;
          }
        }
      }
      if (raw.outlineNodeIds !== undefined) {
        if (kind === 'topic' || !Array.isArray(raw.outlineNodeIds)) {
          delete raw.outlineNodeIds;
          mutated = true;
        } else {
          const cleaned = Array.from(
            new Set(raw.outlineNodeIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))
          );
          if (cleaned.length === 0) {
            delete raw.outlineNodeIds;
            mutated = true;
          } else if (
            cleaned.length !== raw.outlineNodeIds.length ||
            cleaned.some((id, idx) => id !== raw.outlineNodeIds![idx])
          ) {
            raw.outlineNodeIds = cleaned;
            mutated = true;
          }
        }
      }
      if (raw.lastActiveAt !== undefined) {
        if (kind === 'topic' || typeof raw.lastActiveAt !== 'number' || !Number.isFinite(raw.lastActiveAt) || raw.lastActiveAt <= 0) {
          delete raw.lastActiveAt;
          mutated = true;
        }
      }
      if (
        sessionId !== raw.sessionId ||
        id !== raw.id ||
        isNew !== Boolean(raw.isNew) ||
        raw.kind !== kind ||
        (raw.archived !== undefined && raw.archived !== true) ||
        (aiTool ? raw.aiTool !== aiTool : raw.aiTool !== undefined)
      ) {
        mutated = true;
      }
      raw.id = id;
      raw.sessionId = sessionId;
      raw.isNew = isNew;
      raw.kind = kind;
      if (archived) {
        raw.archived = true;
      } else {
        delete raw.archived;
      }
      if (aiTool) {
        raw.aiTool = aiTool;
      } else {
        delete raw.aiTool;
      }
      for (const insightKey of ['contextSummary', 'realNeed', 'assetValue'] as const) {
        const insightVal = raw[insightKey];
        if (typeof insightVal === 'string') {
          if (!insightVal.trim()) {
            delete raw[insightKey];
            mutated = true;
          }
        } else if (insightVal !== undefined) {
          delete raw[insightKey];
          mutated = true;
        }
      }
      if (typeof raw.logFilePath === 'string') {
        const cleanedLog = raw.logFilePath.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
        if (!cleanedLog) {
          delete raw.logFilePath;
          mutated = true;
        } else if (cleanedLog !== raw.logFilePath) {
          raw.logFilePath = cleanedLog;
          mutated = true;
        }
      } else if (raw.logFilePath !== undefined) {
        delete raw.logFilePath;
        mutated = true;
      }
      if (kind === 'topic') {
        if (raw.workspacePaths !== undefined) {
          delete raw.workspacePaths;
          mutated = true;
        }
      } else if (raw.workspacePaths !== undefined) {
        const normWs = normalizeDialogWorkspacePaths(raw.workspacePaths);
        if (!normWs) {
          delete raw.workspacePaths;
          mutated = true;
        } else if (JSON.stringify(normWs) !== JSON.stringify(raw.workspacePaths)) {
          raw.workspacePaths = normWs;
          mutated = true;
        }
      }
      if (raw.kind !== undefined || kind === 'topic') {
        raw.kind = kind;
      }
      dialogs.push(raw);
      byId.set(raw.id, raw);
      if (kind !== 'topic' && raw.sessionId && !bySid.has(raw.sessionId)) {
        bySid.set(raw.sessionId, raw);
      }
    }
  } else {
    mutated = true;
  }

  for (const node of task.nodes || []) {
    const existingDlg = node.dialogId ? byId.get(node.dialogId) : undefined;
    if (existingDlg) {
      const dlgKind = resolveGroupKind(existingDlg);
      const targetSid = dlgKind === 'topic' ? '' : existingDlg.sessionId;
      // 已归属空 Session 的节点允许保留显式 'new'（一键改新开后的干净会话），其余按归属自动对齐
      const targetMode: DialogMode = dlgKind !== 'topic' && !targetSid && node.dialogMode === 'new' ? 'new' : 'inherit';
      if (node.sessionId !== targetSid) {
        node.sessionId = targetSid;
        mutated = true;
      }
      if (node.dialogMode !== targetMode) {
        node.dialogMode = targetMode;
        mutated = true;
      }
      continue;
    }

    const rawSid = (node.sessionId || '').trim();
    let targetDlg: PlanDialog | undefined;

    if (rawSid) {
      targetDlg = bySid.get(rawSid);
      if (!targetDlg) {
        targetDlg = {
          id: uid('dlg'),
          sessionId: rawSid,
          isNew: false,
          kind: 'dialog'
        };
        dialogs.push(targetDlg);
        byId.set(targetDlg.id, targetDlg);
        bySid.set(rawSid, targetDlg);
      }
    } else if (node.dialogMode === 'new') {
      targetDlg =
        dialogs.find((d) => !d.archived && resolveGroupKind(d) === 'dialog' && !d.sessionId) ||
        dialogs.find((d) => resolveGroupKind(d) === 'dialog' && !d.sessionId);
      if (!targetDlg) {
        targetDlg = {
          id: uid('dlg'),
          sessionId: '',
          isNew: false,
          kind: 'dialog'
        };
        dialogs.push(targetDlg);
        byId.set(targetDlg.id, targetDlg);
      }
    } else {
      if (rootSid) {
        const byRoot = bySid.get(rootSid);
        if (byRoot && !byRoot.archived) {
          targetDlg = byRoot;
        }
      }
      if (!targetDlg) {
        targetDlg =
          dialogs.find((d) => !d.archived && resolveGroupKind(d) === 'dialog') ||
          dialogs.find((d) => !d.archived && resolveGroupKind(d) !== 'topic') ||
          dialogs.find((d) => !d.archived) ||
          dialogs.find((d) => resolveGroupKind(d) === 'dialog') ||
          dialogs[0];
      }
      if (!targetDlg) {
        targetDlg = {
          id: uid('dlg'),
          sessionId: rootSid,
          isNew: false,
          kind: 'dialog'
        };
        dialogs.push(targetDlg);
        byId.set(targetDlg.id, targetDlg);
        if (rootSid) {
          bySid.set(rootSid, targetDlg);
        }
      }
    }

    const targetKind = resolveGroupKind(targetDlg);
    node.dialogId = targetDlg.id;
    node.sessionId = targetKind === 'topic' ? '' : targetDlg.sessionId;
    node.dialogMode = 'inherit';
    mutated = true;
  }

  if (dialogs.length === 0) {
    const primary: PlanDialog = {
      id: uid('dlg'),
      sessionId: rootSid,
      isNew: false,
      kind: 'dialog'
    };
    dialogs.push(primary);
    byId.set(primary.id, primary);
    mutated = true;
  }

  const primaryDlg =
    dialogs.find((d) => !d.archived && resolveGroupKind(d) === 'dialog') ||
    dialogs.find((d) => !d.archived && resolveGroupKind(d) !== 'topic') ||
    dialogs.find((d) => resolveGroupKind(d) === 'dialog') ||
    dialogs.find((d) => resolveGroupKind(d) !== 'topic') ||
    dialogs[0];
  const nextRootSid = primaryDlg && resolveGroupKind(primaryDlg) !== 'topic' ? primaryDlg.sessionId : '';
  if (task.rootSessionId !== nextRootSid) {
    task.rootSessionId = nextRootSid;
    mutated = true;
  }

  task.dialogs = dialogs;
  if (normalizeDialogSectionsForNodes(task, byId)) {
    mutated = true;
  }
  return mutated;
}

export function normalizeMaxTopLevelTodos(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return undefined;
  if (num <= 0) return 0;
  return Math.max(1, Math.min(20, Math.round(num)));
}

export function resolveMaxTopLevelTodos(state?: Pick<PlannerState, 'maxTopLevelTodos'> | null): number {
  const norm = normalizeMaxTopLevelTodos(state?.maxTopLevelTodos);
  return norm === undefined ? DEFAULT_MAX_TOP_LEVEL_TODOS : norm;
}

/**
 * 统计单个主题内所有未归档「待办池 / 待办分组」下未完成的一级（顶层无父级）待办节点。
 * 已归属某个上级待办的子项（1.1）以及已移入 Session 的需求不计入上限。
 */
export function getActiveTopLevelTodos(task: PlannerTask | null | undefined): PlanNode[] {
  if (!task || !Array.isArray(task.nodes) || task.nodes.length === 0) return [];
  const dialogs = Array.isArray(task.dialogs) ? task.dialogs : [];
  const fallbackDlgId = dialogs[0]?.id || '';
  const activeTopicIds = new Set(
    dialogs.filter((d) => d && !d.archived && resolveGroupKind(d) === 'topic').map((d) => d.id)
  );
  if (activeTopicIds.size === 0) return [];

  const nodeById = new Map<string, PlanNode>();
  for (const n of task.nodes) {
    if (n && n.id) nodeById.set(n.id, n);
  }

  const out: PlanNode[] = [];
  for (const n of task.nodes) {
    if (!n || n.status === 'done') continue;
    const effDlgId = n.dialogId || fallbackDlgId;
    if (!effDlgId || !activeTopicIds.has(effDlgId)) continue;
    const parent = n.parentId ? nodeById.get(n.parentId) : undefined;
    const parentSameDialog = Boolean(parent && (parent.dialogId || fallbackDlgId) === effDlgId);
    if (parentSameDialog) continue;
    out.push(n);
  }
  return out;
}

export function getTopLevelTodoLimitStatus(
  task: PlannerTask | null | undefined,
  state?: Pick<PlannerState, 'maxTopLevelTodos'> | null,
  incomingDelta = 1
): {
  limit: number;
  count: number;
  remaining: number;
  isAtLimit: boolean;
  wouldExceed: boolean;
  activeTopLevelNodes: PlanNode[];
} {
  const limit = resolveMaxTopLevelTodos(state);
  const activeTopLevelNodes = getActiveTopLevelTodos(task);
  const count = activeTopLevelNodes.length;
  if (limit <= 0) {
    return {
      limit: 0,
      count,
      remaining: Infinity,
      isAtLimit: false,
      wouldExceed: false,
      activeTopLevelNodes
    };
  }
  const delta = Math.max(0, Math.floor(incomingDelta));
  return {
    limit,
    count,
    remaining: Math.max(0, limit - count),
    isAtLimit: count >= limit,
    wouldExceed: delta > 0 && count + delta > limit,
    activeTopLevelNodes
  };
}

export function findOrCreateTopicInbox(task: PlannerTask): PlanDialog {
  ensureTaskDialogs(task);
  const dialogs = task.dialogs || [];
  let inbox =
    dialogs.find((d) => !d.archived && resolveGroupKind(d) === 'topic' && /^(?:inbox|待办池|收件箱|待整理|草稿箱)/i.test((d.title || '').trim())) ||
    dialogs.find((d) => !d.archived && resolveGroupKind(d) === 'topic');
  if (!inbox) {
    inbox = {
      id: uid('dlg'),
      title: nextDialogTitle(dialogs, 'topic'),
      sessionId: '',
      isNew: false,
      kind: 'topic'
    };
    dialogs.push(inbox);
    task.dialogs = dialogs;
  }
  return inbox;
}

/**
 * Moves a list of nodes (typically a root node + its descendant subtree) from sourceTask to targetTask.
 * Preserves internal parent-child relationships within nodeIds and clears dangling cross-task links.
 */
export function moveNodesToTask(
  sourceTask: PlannerTask,
  targetTask: PlannerTask,
  nodeIds: string[],
  explicitTargetDialogId?: string
): { movedCount: number; targetDialog: PlanDialog | undefined } {
  if (!sourceTask || !targetTask || sourceTask.id === targetTask.id || !nodeIds.length) {
    return { movedCount: 0, targetDialog: undefined };
  }
  flattenTaskNodes(sourceTask);
  flattenTaskNodes(targetTask);
  ensureTaskDialogs(sourceTask);
  ensureTaskDialogs(targetTask);

  const moveSet = new Set(nodeIds);
  const movingNodes = (sourceTask.nodes || []).filter((n) => moveSet.has(n.id));
  if (movingNodes.length === 0) {
    return { movedCount: 0, targetDialog: undefined };
  }

  let targetDlg = explicitTargetDialogId
    ? (targetTask.dialogs || []).find((d) => d.id === explicitTargetDialogId)
    : undefined;
  if (!targetDlg) {
    targetDlg = findOrCreateTopicInbox(targetTask);
  }
  const targetKind = resolveGroupKind(targetDlg);

  sourceTask.nodes = (sourceTask.nodes || []).filter((n) => !moveSet.has(n.id));
  for (const rem of sourceTask.nodes) {
    if (rem.parentId && moveSet.has(rem.parentId)) {
      rem.parentId = '';
    }
    if (rem.dependsOnId && moveSet.has(rem.dependsOnId)) {
      rem.dependsOnId = '';
    }
  }

  if (
    targetKind !== 'topic' &&
    movingNodes.length > 0 &&
    !targetDlg.outlineAppliedAt &&
    targetDlg.outlineNodeCount === undefined &&
    Array.isArray(targetDlg.sections) &&
    targetDlg.sections.length > 0
  ) {
    const secIds = new Set(targetDlg.sections.map((s) => s && s.id).filter(Boolean));
    targetDlg.outlineNodeCount = targetTask.nodes.filter(
      (n) => n && n.dialogId === targetDlg.id && n.sectionId && secIds.has(n.sectionId)
    ).length;
  }

  const now = Date.now();
  for (const n of movingNodes) {
    if (n.parentId && !moveSet.has(n.parentId)) {
      n.parentId = '';
    }
    if (n.dependsOnId && !moveSet.has(n.dependsOnId)) {
      n.dependsOnId = '';
    }
    n.dialogId = targetDlg.id;
    delete n.sectionId;
    n.sessionId = targetKind === 'topic' ? '' : targetDlg.sessionId;
    n.dialogMode = 'inherit';
    n.updatedAt = now;
    targetTask.nodes.push(n);
  }

  sourceTask.updatedAt = now;
  targetTask.updatedAt = now;
  return { movedCount: movingNodes.length, targetDialog: targetDlg };
}

/**
 * Moves an entire group (dialog or topic) and all its nodes from sourceTask to targetTask.
 */
export function moveGroupToTask(
  sourceTask: PlannerTask,
  targetTask: PlannerTask,
  groupId: string
): { movedCount: number; movedGroup: PlanDialog | undefined } {
  if (!sourceTask || !targetTask || sourceTask.id === targetTask.id) {
    return { movedCount: 0, movedGroup: undefined };
  }
  flattenTaskNodes(sourceTask);
  flattenTaskNodes(targetTask);
  ensureTaskDialogs(sourceTask);
  ensureTaskDialogs(targetTask);

  const srcDialogs = sourceTask.dialogs || [];
  if (srcDialogs.length <= 1) {
    return { movedCount: 0, movedGroup: undefined };
  }
  const dlgIdx = srcDialogs.findIndex((d) => d.id === groupId);
  if (dlgIdx === -1) {
    return { movedCount: 0, movedGroup: undefined };
  }
  const [dlg] = srcDialogs.splice(dlgIdx, 1);
  const movingNodes = (sourceTask.nodes || []).filter((n) => n.dialogId === dlg.id);
  const moveSet = new Set(movingNodes.map((n) => n.id));

  sourceTask.nodes = (sourceTask.nodes || []).filter((n) => n.dialogId !== dlg.id);
  for (const rem of sourceTask.nodes) {
    if (rem.parentId && moveSet.has(rem.parentId)) {
      rem.parentId = '';
    }
    if (rem.dependsOnId && moveSet.has(rem.dependsOnId)) {
      rem.dependsOnId = '';
    }
  }

  if (resolveGroupKind(dlg) === 'topic') {
    const baseTitle = (dlg.title || '').trim() || '草稿箱';
    const usedTitles = new Set((targetTask.dialogs || []).filter((d) => resolveGroupKind(d) === 'topic').map((d) => d.title));
    if (usedTitles.has(baseTitle)) {
      let suffix = 2;
      let candidate = `${baseTitle} ${suffix}`;
      while (usedTitles.has(candidate)) {
        suffix += 1;
        candidate = `${baseTitle} ${suffix}`;
      }
      dlg.title = candidate;
    } else {
      dlg.title = baseTitle;
    }
  } else {
    const cleanTitle = (dlg.title || '').trim();
    if (cleanTitle) dlg.title = cleanTitle;
    else delete dlg.title;
  }

  targetTask.dialogs = targetTask.dialogs || [];
  targetTask.dialogs.push(dlg);

  const now = Date.now();
  for (const n of movingNodes) {
    if (n.parentId && !moveSet.has(n.parentId)) {
      n.parentId = '';
    }
    if (n.dependsOnId && !moveSet.has(n.dependsOnId)) {
      n.dependsOnId = '';
    }
    n.updatedAt = now;
    targetTask.nodes.push(n);
  }

  sourceTask.updatedAt = now;
  targetTask.updatedAt = now;
  ensureTaskDialogs(sourceTask);
  ensureTaskDialogs(targetTask);
  return { movedCount: movingNodes.length, movedGroup: dlg };
}

/**
 * Keeps flat session-ordered nodes, first-class dialog metadata,
 * paused-node auto-wakeup, and linked unexpected item resolution consistent whenever state changes.
 * Returns true if any automatic side-effect mutation occurred.
 */
export function reconcileState(state: PlannerState): boolean {
  let autoMutated = false;
  if (!Array.isArray(state.tagSchema)) {
    state.tagSchema = getDefaultTagSchema();
    autoMutated = true;
  } else {
    const normalizedSchema = normalizeTagSchema(state.tagSchema);
    if (JSON.stringify(normalizedSchema) !== JSON.stringify(state.tagSchema)) {
      state.tagSchema = normalizedSchema;
      autoMutated = true;
    }
  }
  const activeSchema = state.tagSchema;
  const legacyStateRec = state as unknown as Record<string, unknown>;
  if (legacyStateRec.dailyVoteRecord !== undefined) {
    delete legacyStateRec.dailyVoteRecord;
    autoMutated = true;
  }
  if (state.maxTopLevelTodos !== undefined) {
    const normLimit = normalizeMaxTopLevelTodos(state.maxTopLevelTodos);
    if (normLimit === undefined) {
      delete state.maxTopLevelTodos;
      autoMutated = true;
    } else if (normLimit !== state.maxTopLevelTodos) {
      state.maxTopLevelTodos = normLimit;
      autoMutated = true;
    }
  }
  if (state.globalSkillUsageNotes !== undefined) {
    const normNotes = normalizeSkillUsageNotesMap(state.globalSkillUsageNotes);
    if (!normNotes) {
      delete state.globalSkillUsageNotes;
      autoMutated = true;
    } else if (JSON.stringify(normNotes) !== JSON.stringify(state.globalSkillUsageNotes)) {
      state.globalSkillUsageNotes = normNotes;
      autoMutated = true;
    }
  }
  if (legacyStateRec.sharedSnippets !== undefined) {
    delete legacyStateRec.sharedSnippets;
    autoMutated = true;
  }
  if (legacyStateRec.userPreferences !== undefined) {
    delete legacyStateRec.userPreferences;
    autoMutated = true;
  }

  for (const task of state.tasks) {
    const legacyTaskRec = task as unknown as Record<string, unknown>;
    if (legacyTaskRec.taskKind !== undefined) {
      delete legacyTaskRec.taskKind;
      autoMutated = true;
    }
    if (legacyTaskRec.isTechPool !== undefined) {
      delete legacyTaskRec.isTechPool;
      autoMutated = true;
    }
    if (task.archived !== undefined && task.archived !== true) {
      delete task.archived;
      autoMutated = true;
    }
    if (task.parentTaskId !== undefined) {
      const normPid = normalizeTaskParentId(task.parentTaskId);
      if (!normPid) {
        delete task.parentTaskId;
        autoMutated = true;
      } else if (normPid !== task.parentTaskId) {
        task.parentTaskId = normPid;
        autoMutated = true;
      }
    }
    if (task.projectLinks !== undefined) {
      if (!Array.isArray(task.projectLinks)) {
        delete task.projectLinks;
        autoMutated = true;
      } else {
        const prevSerialized = JSON.stringify(task.projectLinks);
        const normLinks = normalizeTaskProjectLinks(task.projectLinks);
        if (!normLinks) {
          delete task.projectLinks;
          if (task.projectPath !== undefined) {
            delete task.projectPath;
          }
          autoMutated = true;
        } else {
          if (JSON.stringify(normLinks) !== prevSerialized) {
            task.projectLinks = normLinks;
            autoMutated = true;
          }
          const primaryPath = getTaskAiProjectPath({ projectLinks: normLinks, projectPath: task.projectPath });
          if (primaryPath) {
            if (task.projectPath !== primaryPath) {
              task.projectPath = primaryPath;
              autoMutated = true;
            }
          } else if (task.projectPath !== undefined) {
            delete task.projectPath;
            autoMutated = true;
          }
        }
      }
    }
    if (task.projectPath !== undefined) {
      const normPath = normalizeTaskProjectPath(task.projectPath);
      if (!normPath) {
        delete task.projectPath;
        autoMutated = true;
      } else if (normPath !== task.projectPath) {
        task.projectPath = normPath;
        autoMutated = true;
      }
    }
    if (task.agyProjectIds !== undefined) {
      const prevAgyIds = JSON.stringify(task.agyProjectIds);
      const normAgyIds = normalizeAgyProjectIds(task.agyProjectIds);
      if (normAgyIds === undefined) {
        delete task.agyProjectIds;
        autoMutated = true;
      } else if (JSON.stringify(normAgyIds) !== prevAgyIds) {
        task.agyProjectIds = normAgyIds;
        autoMutated = true;
      }
    }
    if (task.activeModules !== undefined) {
      const prevModsSerialized = JSON.stringify(task.activeModules);
      const normMods = normalizeTaskActiveModules(task.activeModules);
      if (!normMods) {
        delete task.activeModules;
        autoMutated = true;
      } else if (JSON.stringify(normMods) !== prevModsSerialized) {
        task.activeModules = normMods;
        autoMutated = true;
      }
    }
    if (task.recentFilesEnabled !== undefined && typeof task.recentFilesEnabled !== 'boolean') {
      delete task.recentFilesEnabled;
      autoMutated = true;
    }
    if (task.recentFilesDir !== undefined) {
      const normRecentDir = normalizeTaskProjectPath(task.recentFilesDir);
      if (!normRecentDir) {
        delete task.recentFilesDir;
        autoMutated = true;
      } else if (normRecentDir !== task.recentFilesDir) {
        task.recentFilesDir = normRecentDir;
        autoMutated = true;
      }
    }
    if (task.lastUsedModuleId !== undefined) {
      const normLastUsed = typeof task.lastUsedModuleId === 'string' ? task.lastUsedModuleId.trim() : '';
      if (!normLastUsed) {
        delete task.lastUsedModuleId;
        autoMutated = true;
      } else if (normLastUsed !== task.lastUsedModuleId) {
        task.lastUsedModuleId = normLastUsed;
        autoMutated = true;
      }
    }
    if (task.modulesLastSyncedAt !== undefined) {
      const rawSyncedAt = typeof task.modulesLastSyncedAt === 'string' ? task.modulesLastSyncedAt.trim() : '';
      const parsedSyncedAt = rawSyncedAt ? Date.parse(rawSyncedAt) : NaN;
      if (!rawSyncedAt || !Number.isFinite(parsedSyncedAt)) {
        delete task.modulesLastSyncedAt;
        autoMutated = true;
      } else {
        const normSyncedAt = new Date(parsedSyncedAt).toISOString();
        if (normSyncedAt !== task.modulesLastSyncedAt) {
          task.modulesLastSyncedAt = normSyncedAt;
          autoMutated = true;
        }
      }
    }
    if (task.modulesLastSyncedCommit !== undefined) {
      const normSyncedCommit =
        typeof task.modulesLastSyncedCommit === 'string'
          ? task.modulesLastSyncedCommit.trim().slice(0, 64)
          : '';
      if (!normSyncedCommit) {
        delete task.modulesLastSyncedCommit;
        autoMutated = true;
      } else if (normSyncedCommit !== task.modulesLastSyncedCommit) {
        task.modulesLastSyncedCommit = normSyncedCommit;
        autoMutated = true;
      }
    }
    if (task.description !== undefined) {
      const normDesc = normalizeTaskDescription(task.description);
      if (!normDesc) {
        delete task.description;
        autoMutated = true;
      } else if (normDesc !== task.description) {
        task.description = normDesc;
        autoMutated = true;
      }
    }
    if (task.goalSummary !== undefined) {
      const normGoal = normalizeTaskDescription(task.goalSummary);
      if (!normGoal) {
        delete task.goalSummary;
        autoMutated = true;
      } else if (normGoal !== task.goalSummary) {
        task.goalSummary = normGoal;
        autoMutated = true;
      }
    }
    if (task.constraintsNotes !== undefined) {
      const normConstraints = normalizeTaskDescription(task.constraintsNotes);
      if (!normConstraints) {
        delete task.constraintsNotes;
        autoMutated = true;
      } else if (normConstraints !== task.constraintsNotes) {
        task.constraintsNotes = normConstraints;
        autoMutated = true;
      }
    }
    if (legacyTaskRec.productMap !== undefined) {
      delete legacyTaskRec.productMap;
      autoMutated = true;
    }
    if (legacyTaskRec.rules !== undefined) {
      delete legacyTaskRec.rules;
      autoMutated = true;
    }
    if (legacyTaskRec.snippets !== undefined) {
      delete legacyTaskRec.snippets;
      autoMutated = true;
    }
    if (legacyTaskRec.insightInbox !== undefined) {
      delete legacyTaskRec.insightInbox;
      autoMutated = true;
    }
    if (legacyTaskRec.modules !== undefined) {
      delete legacyTaskRec.modules;
      autoMutated = true;
    }
    if (task.customMeta !== undefined) {
      if (!Array.isArray(task.customMeta)) {
        delete task.customMeta;
        autoMutated = true;
      } else {
        const validMeta = task.customMeta.filter((m): m is CustomMetaItem =>
          Boolean(m && typeof m === 'object' && typeof m.key === 'string' && typeof m.value === 'string')
        );
        if (validMeta.length !== task.customMeta.length) {
          task.customMeta = validMeta;
          autoMutated = true;
        }
        if (task.customMeta.length === 0) {
          delete task.customMeta;
          autoMutated = true;
        }
      }
    }
    if (task.aiConfig !== undefined) {
      const prevAiSerialized = JSON.stringify(task.aiConfig);
      const normAi = normalizeTaskAiConfig(task.aiConfig);
      if (!normAi) {
        delete task.aiConfig;
        autoMutated = true;
      } else if (JSON.stringify(normAi) !== prevAiSerialized) {
        task.aiConfig = normAi;
        autoMutated = true;
      }
    }
    if (flattenTaskNodes(task)) {
      autoMutated = true;
    }
    if (ensureTaskDialogs(task)) {
      autoMutated = true;
    }

    const nodeMap = new Map<string, PlanNode>();
    for (const n of task.nodes || []) {
      nodeMap.set(n.id, n);
    }

    // Normalize missing node fields and restore parent-child hierarchy for legacy v0.6/v0.7 flat deepen steps
    // whose parentId was never recorded, and sanitize dangling/cyclic parentId references.
    for (const node of nodeMap.values()) {
      if (typeof node.title !== 'string') { node.title = ''; autoMutated = true; }
      if (typeof node.promptText !== 'string') { node.promptText = ''; autoMutated = true; }
      if (typeof node.waitingNotes !== 'string') { node.waitingNotes = ''; autoMutated = true; }
      if (typeof node.isSentLocked !== 'boolean') { node.isSentLocked = false; autoMutated = true; }
      if (typeof node.sentCardCollapsed !== 'boolean') { node.sentCardCollapsed = false; autoMutated = true; }
      if (!Array.isArray(node.attachments)) {
        node.attachments = [];
        autoMutated = true;
      } else {
        const cleaned = node.attachments
          .filter((a): a is PlanAttachment => Boolean(a && typeof a.path === 'string' && a.path.trim()))
          .map((a) => ({
            id: typeof a.id === 'string' && a.id ? a.id : uid('att'),
            name: typeof a.name === 'string' && a.name ? a.name : a.path.split(/[\\/]/).pop() || 'attachment',
            path: a.path.trim(),
            kind: (a.kind === 'image' ? 'image' : 'file') as AttachmentKind,
            scope: (a.scope === 'waiting' ? 'waiting' : 'prompt') as AttachmentScope,
            createdAt: typeof a.createdAt === 'number' ? a.createdAt : Date.now()
          }));
        if (cleaned.length !== node.attachments.length) autoMutated = true;
        node.attachments = cleaned;
      }
      if (node.activeModuleId !== undefined || node.activeModuleIds !== undefined) {
        const normIds = getNodeActiveModuleIds(node);
        if (normIds.length === 0) {
          if (node.activeModuleId !== undefined) {
            delete node.activeModuleId;
            autoMutated = true;
          }
          if (node.activeModuleIds !== undefined) {
            delete node.activeModuleIds;
            autoMutated = true;
          }
        } else {
          if (node.activeModuleId !== normIds[0]) {
            node.activeModuleId = normIds[0];
            autoMutated = true;
          }
          if (normIds.length > 1) {
            const curArr = Array.isArray(node.activeModuleIds) ? node.activeModuleIds : [];
            if (curArr.length !== normIds.length || curArr.some((id, i) => id !== normIds[i])) {
              node.activeModuleIds = normIds;
              autoMutated = true;
            }
          } else if (node.activeModuleIds !== undefined) {
            delete node.activeModuleIds;
            autoMutated = true;
          }
        }
      }
      if (node.excludedModulePaths !== undefined) {
        if (!Array.isArray(node.excludedModulePaths)) {
          delete node.excludedModulePaths;
          autoMutated = true;
        } else {
          const cleanedExcluded = Array.from(
            new Set(
              node.excludedModulePaths
                .filter((p): p is string => typeof p === 'string')
                .map((p) => p.trim())
                .filter(Boolean)
            )
          );
          if (cleanedExcluded.length === 0) {
            delete node.excludedModulePaths;
            autoMutated = true;
          } else if (
            cleanedExcluded.length !== node.excludedModulePaths.length ||
            cleanedExcluded.some((p, i) => p !== node.excludedModulePaths![i])
          ) {
            node.excludedModulePaths = cleanedExcluded;
            autoMutated = true;
          }
        }
      }
      if (node.excludeModuleContextNote !== undefined) {
        if (node.excludeModuleContextNote === true) {
          // keep explicit opt-out
        } else {
          delete node.excludeModuleContextNote;
          autoMutated = true;
        }
      }
      if (node.excludedModuleNoteIds !== undefined) {
        if (!Array.isArray(node.excludedModuleNoteIds)) {
          delete node.excludedModuleNoteIds;
          autoMutated = true;
        } else {
          const activeSet = new Set(getNodeActiveModuleIds(node));
          const cleanedNoteIds = Array.from(
            new Set(
              node.excludedModuleNoteIds
                .filter((id): id is string => typeof id === 'string')
                .map((id) => id.trim())
                .filter((id) => Boolean(id) && (activeSet.size === 0 || activeSet.has(id)))
            )
          );
          if (cleanedNoteIds.length === 0) {
            delete node.excludedModuleNoteIds;
            autoMutated = true;
          } else if (
            cleanedNoteIds.length !== node.excludedModuleNoteIds.length ||
            cleanedNoteIds.some((id, i) => id !== node.excludedModuleNoteIds![i])
          ) {
            node.excludedModuleNoteIds = cleanedNoteIds;
            autoMutated = true;
          }
        }
      }
      if (!Array.isArray(node.criteria)) { node.criteria = []; autoMutated = true; }
      if (typeof node.extraNotes !== 'string') { node.extraNotes = ''; autoMutated = true; }
      if (!node.growthKind) { node.growthKind = 'main'; autoMutated = true; }
      const rawStatus = String(node.status || '');
      if (rawStatus === 'retry') {
        node.status = 'reviewing';
        autoMutated = true;
      } else if (rawStatus === 'paused') {
        node.status = 'draft';
        autoMutated = true;
      } else if (rawStatus === 'abandoned') {
        node.status = 'done';
        autoMutated = true;
      } else if (!['draft', 'waiting', 'reviewing', 'done'].includes(rawStatus)) {
        node.status = 'draft';
        autoMutated = true;
      }
      if (typeof node.aiTool === 'string') {
        const trimmedTool = node.aiTool.trim();
        if (!trimmedTool) {
          delete node.aiTool;
          autoMutated = true;
        } else if (trimmedTool !== node.aiTool) {
          node.aiTool = trimmedTool;
          autoMutated = true;
        }
      } else if (node.aiTool !== undefined) {
        delete node.aiTool;
        autoMutated = true;
      }
      if (typeof node.outcomeNote === 'string') {
        const trimmedOutcome = node.outcomeNote.trim();
        if (!trimmedOutcome) {
          delete node.outcomeNote;
          autoMutated = true;
        } else if (trimmedOutcome !== node.outcomeNote) {
          node.outcomeNote = trimmedOutcome;
          autoMutated = true;
        }
      } else if (node.outcomeNote !== undefined) {
        delete node.outcomeNote;
        autoMutated = true;
      }
      if (node.customMeta !== undefined) {
        if (!Array.isArray(node.customMeta)) {
          delete node.customMeta;
          autoMutated = true;
        } else {
          const validMeta = node.customMeta.filter((m): m is CustomMetaItem =>
            Boolean(m && typeof m === 'object' && typeof m.key === 'string' && typeof m.value === 'string')
          );
          if (validMeta.length !== node.customMeta.length) {
            node.customMeta = validMeta;
            autoMutated = true;
          }
          if (node.customMeta.length === 0) {
            delete node.customMeta;
            autoMutated = true;
          }
        }
      }
      const nodeRec = node as PlanNode & { readinessTag?: unknown };
      const hasLegacyFields =
        nodeRec.readinessTag !== undefined ||
        node.highYield !== undefined ||
        node.howToImplement !== undefined ||
        node.contextPreference !== undefined ||
        node.useWorktree !== undefined;
      if (hasLegacyFields) {
        const migratedTagValues = mergeLegacyTagsIntoTagValues(
          {
            tagValues: node.tagValues,
            highYield: node.highYield,
            howToImplement: node.howToImplement,
            readinessTag: nodeRec.readinessTag,
            contextPreference: node.contextPreference,
            useWorktree: node.useWorktree
          },
          activeSchema
        );
        if (migratedTagValues) {
          node.tagValues = migratedTagValues;
        } else {
          delete node.tagValues;
        }
        delete nodeRec.readinessTag;
        delete node.highYield;
        delete node.howToImplement;
        delete node.contextPreference;
        delete node.useWorktree;
        autoMutated = true;
      } else if (node.tagValues !== undefined) {
        const normTagValues = normalizeNodeTagValues(node.tagValues, activeSchema);
        if (!normTagValues) {
          delete node.tagValues;
          autoMutated = true;
        } else if (JSON.stringify(normTagValues) !== JSON.stringify(node.tagValues)) {
          node.tagValues = normTagValues;
          autoMutated = true;
        }
      }
      const legacyNodeRec = node as unknown as Record<string, unknown>;
      if (legacyNodeRec.perspectiveTag !== undefined) {
        delete legacyNodeRec.perspectiveTag;
        autoMutated = true;
      }
      if (legacyNodeRec.votes !== undefined) {
        delete legacyNodeRec.votes;
        autoMutated = true;
      }
      if (legacyNodeRec.benefitScore !== undefined) {
        delete legacyNodeRec.benefitScore;
        autoMutated = true;
      }
      if (node.tags !== undefined) {
        const normalizedTags = normalizeFreeTags(node.tags);
        if (!normalizedTags) {
          delete node.tags;
          autoMutated = true;
        } else if (
          !Array.isArray(node.tags) ||
          normalizedTags.length !== node.tags.length ||
          normalizedTags.some((t, i) => t !== node.tags![i])
        ) {
          node.tags = normalizedTags;
          autoMutated = true;
        }
      }
      if (node.originContext !== undefined) {
        const { value: normOrig, changed: origChanged } = normalizeOriginContext(node.originContext);
        if (!normOrig) {
          delete node.originContext;
          if (origChanged) autoMutated = true;
        } else if (origChanged) {
          node.originContext = normOrig;
          autoMutated = true;
        }
      }
      if (node.parentId === undefined) {
        if (node.growthKind === 'deepen' && node.dependsOnId) {
          const dep = nodeMap.get(node.dependsOnId);
          const sameGroup = Boolean(dep && (!node.dialogId || !dep.dialogId || dep.dialogId === node.dialogId));
          node.parentId = dep && dep.id !== node.id && sameGroup ? dep.id : '';
        } else {
          node.parentId = '';
        }
        autoMutated = true;
      } else if (node.parentId) {
        const parentNode = nodeMap.get(node.parentId);
        const isCrossGroupParent = Boolean(
          parentNode && node.dialogId && parentNode.dialogId && parentNode.dialogId !== node.dialogId
        );
        if (!parentNode || node.parentId === node.id || isCrossGroupParent) {
          node.parentId = '';
          autoMutated = true;
        }
      }
    }

    // Guard against parentId cycles
    for (const node of nodeMap.values()) {
      if (!node.parentId) continue;
      const seen = new Set<string>([node.id]);
      let cur = nodeMap.get(node.parentId);
      while (cur && cur.parentId) {
        if (seen.has(cur.id)) {
          node.parentId = '';
          autoMutated = true;
          break;
        }
        seen.add(cur.id);
        cur = nodeMap.get(cur.parentId);
      }
    }

    // Guard against dependsOnId cycles: a step may never wait on itself or on a chain that loops back.
    // Break the loop deterministically by clearing the dependency of the node that closes it.
    for (const node of nodeMap.values()) {
      if (!node.dependsOnId) continue;
      if (node.dependsOnId === node.id) {
        node.dependsOnId = '';
        autoMutated = true;
        continue;
      }
      const seen = new Set<string>([node.id]);
      let cur = nodeMap.get(node.dependsOnId);
      while (cur) {
        if (seen.has(cur.id)) {
          node.dependsOnId = '';
          autoMutated = true;
          break;
        }
        seen.add(cur.id);
        cur = cur.dependsOnId ? nodeMap.get(cur.dependsOnId) : undefined;
      }
    }

    for (const node of nodeMap.values()) {
      const legacyNodeRec = node as unknown as Record<string, unknown>;
      if (legacyNodeRec.snippetIds !== undefined) {
        delete legacyNodeRec.snippetIds;
        autoMutated = true;
      }
      if (legacyNodeRec.feedbackSource !== undefined) {
        delete legacyNodeRec.feedbackSource;
        autoMutated = true;
      }
      if (legacyNodeRec.module !== undefined) {
        delete legacyNodeRec.module;
        autoMutated = true;
      }
      if (node.waitingStartedAt !== undefined) {
        delete node.waitingStartedAt;
        autoMutated = true;
      }
    }

    for (const item of task.unexpectedItems || []) {
      if (!item.resolved && item.linkedNodeId) {
        const linked = nodeMap.get(item.linkedNodeId);
        if (linked && linked.status === 'done') {
          item.resolved = true;
          autoMutated = true;
        }
      }
    }
  }

  // Enforce global uniqueness of non-empty dialog sessionIds across the entire software.
  const seenGlobalSids = new Set<string>();
  const orderedTasksForSidDedup = [
    ...state.tasks.filter((t) => !t.archived),
    ...state.tasks.filter((t) => Boolean(t.archived))
  ];
  for (const t of orderedTasksForSidDedup) {
    const dlgs = Array.isArray(t.dialogs) ? t.dialogs : [];
    const orderedDlgs = [
      ...dlgs.filter((d) => d && !d.archived && resolveGroupKind(d) !== 'topic'),
      ...dlgs.filter((d) => d && Boolean(d.archived) && resolveGroupKind(d) !== 'topic')
    ];
    for (const d of orderedDlgs) {
      const sidKey = (d.sessionId || '').trim().toLowerCase();
      if (!sidKey) continue;
      if (seenGlobalSids.has(sidKey)) {
        d.sessionId = '';
        for (const n of t.nodes || []) {
          if (n && n.dialogId === d.id && n.sessionId) {
            n.sessionId = '';
          }
        }
        ensureTaskDialogs(t);
        autoMutated = true;
        continue;
      }
      seenGlobalSids.add(sidKey);
    }
  }

  // Enforce strict 2-level task hierarchy (parentTask -> childTask) and clean dangling linkedTaskId refs.
  const taskById = new Map<string, PlannerTask>();
  for (const t of state.tasks) {
    if (t.id) taskById.set(t.id, t);
  }
  for (const t of state.tasks) {
    if (!t.parentTaskId) continue;
    const directParent = taskById.get(t.parentTaskId);
    if (!directParent || directParent.id === t.id) {
      delete t.parentTaskId;
      autoMutated = true;
      continue;
    }
    if (directParent.parentTaskId) {
      const rootCandidate = taskById.get(directParent.parentTaskId);
      if (rootCandidate && rootCandidate.id !== t.id && !rootCandidate.parentTaskId) {
        if (t.parentTaskId !== rootCandidate.id) {
          t.parentTaskId = rootCandidate.id;
          autoMutated = true;
        }
      } else {
        delete t.parentTaskId;
        autoMutated = true;
      }
    }
  }
  for (const t of state.tasks) {
    const pItems = t.aiConfig?.productBuiltinAiFeatures;
    if (!Array.isArray(pItems)) continue;
    for (const item of pItems) {
      if (item.linkedTaskId && (!taskById.has(item.linkedTaskId) || item.linkedTaskId === t.id)) {
        delete item.linkedTaskId;
        autoMutated = true;
      }
    }
  }

  // Normalize cross-node references across all tasks so cross-task links survive and dangling refs are pruned.
  const globalNodeTaskMap = new Map<string, string>();
  for (const t of state.tasks) {
    for (const n of t.nodes || []) {
      if (n.id) globalNodeTaskMap.set(n.id, t.id);
    }
  }
  for (const t of state.tasks) {
    for (const n of t.nodes || []) {
      if (n.refs === undefined) continue;
      if (!Array.isArray(n.refs)) {
        delete n.refs;
        autoMutated = true;
        continue;
      }
      const prevSerialized = JSON.stringify(n.refs);
      const normRefs = normalizeNodeRefs(n.refs, n.id, globalNodeTaskMap);
      if (!normRefs) {
        delete n.refs;
        autoMutated = true;
      } else if (JSON.stringify(normRefs) !== prevSerialized) {
        n.refs = normRefs;
        autoMutated = true;
      }
    }
  }

  return autoMutated;
}

function isLegacyV1StarterTask(state: PlannerState): boolean {
  if (state.tasks.length !== 1) return false;
  const t = state.tasks[0];
  return (
    t.title === '示例：重构鉴权中间件（可编辑/删除）' &&
    t.nodes[0]?.title === '第 1 轮：对照首指令审查改造方案' &&
    (t.unexpectedItems || []).length === 0
  );
}

function migrateLegacyState(raw: any): PlannerState | undefined {
  if (!raw || !Array.isArray(raw.tasks) || raw.tasks.length === 0) {
    return undefined;
  }
  const tasks: PlannerTask[] = raw.tasks.map((t: any) => {
    const archived = Boolean(t?.archived);
    const parentTaskId = normalizeTaskParentId(t?.parentTaskId);
    const projectLinks = normalizeTaskProjectLinks(t?.projectLinks);
    const projectPath = getTaskAiProjectPath({
      projectLinks,
      projectPath: normalizeTaskProjectPath(t?.projectPath)
    });
    const description = normalizeTaskDescription(t?.description);
    const goalSummary = normalizeTaskDescription(t?.goalSummary);
    const constraintsNotes = normalizeTaskDescription(t?.constraintsNotes);
    const customMeta = normalizeCustomMetaItems(t?.customMeta);
    const aiConfig = normalizeTaskAiConfig(t?.aiConfig);
    const agyProjectIds = normalizeAgyProjectIds(t?.agyProjectIds);
    const activeModules = normalizeTaskActiveModules(t?.activeModules);
    const recentFilesEnabled = typeof t?.recentFilesEnabled === 'boolean' ? t.recentFilesEnabled : undefined;
    const recentFilesDir = normalizeTaskProjectPath(t?.recentFilesDir);
    const lastUsedModuleId =
      typeof t?.lastUsedModuleId === 'string' && t.lastUsedModuleId.trim() ? t.lastUsedModuleId.trim() : undefined;
    const modulesLastSyncedAtRaw = typeof t?.modulesLastSyncedAt === 'string' ? t.modulesLastSyncedAt.trim() : '';
    const modulesLastSyncedAtParsed = modulesLastSyncedAtRaw ? Date.parse(modulesLastSyncedAtRaw) : NaN;
    const modulesLastSyncedAt = Number.isFinite(modulesLastSyncedAtParsed)
      ? new Date(modulesLastSyncedAtParsed).toISOString()
      : undefined;
    const modulesLastSyncedCommit =
      typeof t?.modulesLastSyncedCommit === 'string' && t.modulesLastSyncedCommit.trim()
        ? t.modulesLastSyncedCommit.trim().slice(0, 64)
        : undefined;
    const task: PlannerTask = {
      id: typeof t?.id === 'string' ? t.id : uid('task'),
      title: typeof t?.title === 'string' ? t.title : '未命名任务',
      ...(archived ? { archived: true } : {}),
      ...(parentTaskId ? { parentTaskId } : {}),
      ...(projectPath ? { projectPath } : {}),
      ...(projectLinks ? { projectLinks } : {}),
      ...(description ? { description } : {}),
      ...(goalSummary ? { goalSummary } : {}),
      ...(constraintsNotes ? { constraintsNotes } : {}),
      ...(customMeta ? { customMeta } : {}),
      ...(aiConfig ? { aiConfig } : {}),
      ...(agyProjectIds !== undefined ? { agyProjectIds } : {}),
      ...(activeModules ? { activeModules } : {}),
      ...(recentFilesEnabled !== undefined ? { recentFilesEnabled } : {}),
      ...(recentFilesDir ? { recentFilesDir } : {}),
      ...(lastUsedModuleId ? { lastUsedModuleId } : {}),
      ...(modulesLastSyncedAt ? { modulesLastSyncedAt } : {}),
      ...(modulesLastSyncedCommit ? { modulesLastSyncedCommit } : {}),
      rootSessionId: typeof t?.rootSessionId === 'string' ? t.rootSessionId : '',
      firstPrompt: typeof t?.firstPrompt === 'string' ? t.firstPrompt : '',
      dialogs: Array.isArray(t?.dialogs)
        ? t.dialogs.map((d: any) => {
            const kind: GroupKind | undefined =
              d?.kind === 'topic'
                ? 'topic'
                : (d?.kind === 'dialog' || d?.kind === 'clean' ? 'dialog' : undefined);
            const archived = Boolean(d?.archived);
            const aiTool = typeof d?.aiTool === 'string' && d.aiTool.trim() ? d.aiTool.trim() : undefined;
            const logFilePath =
              typeof d?.logFilePath === 'string' && d.logFilePath.trim()
                ? d.logFilePath.trim().replace(/^(['"])(.*)\1$/, '$2').trim()
                : undefined;
            const resolvedKind = resolveGroupKind(d);
            const workspacePaths =
              resolvedKind !== 'topic' ? normalizeDialogWorkspacePaths(d?.workspacePaths) : undefined;
            const contextSummary = typeof d?.contextSummary === 'string' && d.contextSummary.trim() ? d.contextSummary : undefined;
            const realNeed = typeof d?.realNeed === 'string' && d.realNeed.trim() ? d.realNeed : undefined;
            const assetValue = typeof d?.assetValue === 'string' && d.assetValue.trim() ? d.assetValue : undefined;
            const { sections } = normalizeDialogSectionsArray(d?.sections);
            const outlineAppliedAt =
              resolvedKind !== 'topic' && typeof d?.outlineAppliedAt === 'number' && Number.isFinite(d.outlineAppliedAt) && d.outlineAppliedAt > 0
                ? d.outlineAppliedAt
                : undefined;
            const outlineNodeCount =
              resolvedKind !== 'topic' && typeof d?.outlineNodeCount === 'number' && Number.isFinite(d.outlineNodeCount) && d.outlineNodeCount >= 0
                ? Math.floor(d.outlineNodeCount)
                : undefined;
            const outlineNodeIds =
              resolvedKind !== 'topic' && Array.isArray(d?.outlineNodeIds)
                ? (() => {
                    const cleaned = Array.from(
                      new Set(d.outlineNodeIds.map((id: unknown) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))
                    );
                    return cleaned.length > 0 ? cleaned : undefined;
                  })()
                : undefined;
            const lastActiveAt =
              resolvedKind !== 'topic' && typeof d?.lastActiveAt === 'number' && Number.isFinite(d.lastActiveAt) && d.lastActiveAt > 0
                ? d.lastActiveAt
                : undefined;
            const archivedAt =
              archived && typeof d?.archivedAt === 'number' && Number.isFinite(d.archivedAt) && d.archivedAt > 0
                ? d.archivedAt
                : undefined;
            const rawTitle = typeof d?.title === 'string' ? d.title.trim() : '';
            return {
              id: typeof d?.id === 'string' ? d.id : uid('dlg'),
              ...(rawTitle ? { title: rawTitle } : {}),
              sessionId: typeof d?.sessionId === 'string' ? d.sessionId : '',
              isNew: false,
              kind: kind ?? resolvedKind,
              ...(sections && resolvedKind !== 'topic' ? { sections } : {}),
              ...(archived ? { archived: true } : {}),
              ...(archivedAt !== undefined ? { archivedAt } : {}),
              ...(aiTool ? { aiTool } : {}),
              ...(workspacePaths !== undefined ? { workspacePaths } : {}),
              ...(logFilePath ? { logFilePath } : {}),
              ...(contextSummary ? { contextSummary } : {}),
              ...(realNeed ? { realNeed } : {}),
              ...(assetValue ? { assetValue } : {}),
              ...(outlineAppliedAt !== undefined ? { outlineAppliedAt } : {}),
              ...(outlineNodeCount !== undefined ? { outlineNodeCount } : {}),
              ...(outlineNodeIds ? { outlineNodeIds } : {}),
              ...(lastActiveAt !== undefined ? { lastActiveAt } : {})
            };
          })
        : undefined,
      nodes: Array.isArray(t?.nodes) ? t.nodes.map(migrateLegacyNode) : [],
      unexpectedItems: Array.isArray(t?.unexpectedItems) ? t.unexpectedItems : [],
      updatedAt: typeof t?.updatedAt === 'number' ? t.updatedAt : Date.now()
    };
    return task;
  });
  const hasActive = tasks.some((t) => t.id === raw.activeTaskId);
  const maxTopLevelTodos = normalizeMaxTopLevelTodos(raw?.maxTopLevelTodos);
  const globalSkillUsageNotes = normalizeSkillUsageNotesMap(raw?.globalSkillUsageNotes);
  return {
    version: 2,
    activeTaskId: hasActive ? raw.activeTaskId : tasks[0].id,
    tasks,
    ...(Array.isArray(raw?.tagSchema) ? { tagSchema: normalizeTagSchema(raw.tagSchema) } : {}),
    ...(maxTopLevelTodos !== undefined ? { maxTopLevelTodos } : {}),
    ...(globalSkillUsageNotes ? { globalSkillUsageNotes } : {})
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function getDefaultStorageFilePath(): string {
  return path.join(os.homedir(), '.ai-collab-planner', 'planner-state.json');
}

export function resolveConfiguredStoragePath(explicitPath?: string): string {
  const configured = typeof explicitPath === 'string' ? explicitPath.trim() : '';
  if (!configured) {
    return getDefaultStorageFilePath();
  }
  const expanded =
    configured === '~'
      ? os.homedir()
      : configured.startsWith('~/')
        ? path.join(os.homedir(), configured.slice(2))
        : configured;
  const resolved = path.isAbsolute(expanded) ? expanded : path.join(os.homedir(), expanded);
  return /\.json$/i.test(resolved) ? resolved : path.join(resolved, 'planner-state.json');
}

function isDefaultStarterState(state: PlannerState | null): boolean {
  if (!state || !Array.isArray(state.tasks) || state.tasks.length !== 1) return false;
  const title = state.tasks[0]?.title || '';
  return title.startsWith('示例：整理季度工作复盘') || title.startsWith('示例：重构鉴权中间件');
}

const DEFAULT_MAX_BACKUP_ATTACHMENT_BYTES = 20 * 1024 * 1024;

function cloneJsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function walkStateNodes(tasks: PlannerTask[] | undefined, visitor: (node: PlanNode) => void): void {
  const walkList = (nodes: PlanNode[] | undefined) => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      visitor(node);
      if (Array.isArray(node.children) && node.children.length > 0) {
        walkList(node.children);
      }
    }
  };
  for (const task of tasks || []) {
    walkList(task?.nodes);
  }
}

export function inspectStateSummary(state: PlannerState | null | undefined): PlannerStateSummary {
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  let dialogCount = 0;
  let archivedDialogCount = 0;
  for (const task of tasks) {
    const dialogs = Array.isArray(task?.dialogs) ? task.dialogs : [];
    dialogCount += dialogs.length;
    archivedDialogCount += dialogs.filter((d) => Boolean(d?.archived)).length;
  }
  let nodeCount = 0;
  let attachmentCount = 0;
  walkStateNodes(tasks, (node) => {
    nodeCount += 1;
    attachmentCount += Array.isArray(node.attachments) ? node.attachments.length : 0;
  });
  return {
    taskCount: tasks.length,
    dialogCount,
    archivedDialogCount,
    nodeCount,
    attachmentCount
  };
}

function guessMimeTypeFromPath(filePath: string): string | undefined {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp',
    '.heic': 'image/heic',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.json': 'application/json'
  };
  return map[ext];
}

function sanitizeFilenameForRestore(nameHint: string, fallback = 'attachment'): string {
  const base = path.basename((nameHint || '').trim()) || fallback;
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return cleaned === '.' || cleaned === '..' ? fallback : cleaned;
}

export function createPortableBackupBundle(
  state: PlannerState,
  options?: { maxAttachmentBytes?: number }
): PlannerBackupBundle {
  const maxBytes = options?.maxAttachmentBytes ?? DEFAULT_MAX_BACKUP_ATTACHMENT_BYTES;
  const clonedState = cloneJsonSafe(state);
  const embeddedAttachments: Record<string, EmbeddedAttachmentAsset> = {};
  const keyByResolvedPath = new Map<string, string>();
  const skippedAttachments: string[] = [];

  const collectAttachment = (att?: PlanAttachment) => {
    const rawPath = (att?.path || '').trim();
    if (!rawPath) return;
    const resolved = path.resolve(rawPath);
    if (keyByResolvedPath.has(resolved)) return;
    try {
      if (!fs.existsSync(resolved)) return;
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) return;
      if (stat.size > maxBytes) {
        skippedAttachments.push(rawPath);
        return;
      }
      const buf = fs.readFileSync(resolved);
      const hash8 = crypto.createHash('sha1').update(resolved).digest('hex').slice(0, 8);
      const safeBase = sanitizeFilenameForRestore(att?.name || path.basename(resolved));
      const key = `${hash8}-${safeBase}`;
      keyByResolvedPath.set(resolved, key);
      embeddedAttachments[key] = {
        name: att?.name || path.basename(resolved),
        mimeType: guessMimeTypeFromPath(resolved),
        kind: att?.kind,
        originalPath: rawPath,
        base64: buf.toString('base64')
      };
    } catch {
      skippedAttachments.push(rawPath);
    }
  };

  walkStateNodes(clonedState.tasks, (node) => {
    for (const att of node.attachments || []) {
      collectAttachment(att);
    }
  });

  const bundle: PlannerBackupBundle = {
    bundleFormat: 'ai-collab-planner-backup',
    bundleVersion: 1,
    exportedAt: new Date().toISOString(),
    summary: inspectStateSummary(clonedState),
    state: clonedState,
    embeddedAttachments
  };
  if (skippedAttachments.length > 0) {
    bundle.skippedAttachments = Array.from(new Set(skippedAttachments));
  }
  return bundle;
}

export function parsePortableBackupPayload(rawText: string): ParsedBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('备份文件不是有效的 JSON 格式');
  }
  if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    if (rec.bundleFormat === 'ai-collab-planner-backup' && rec.state) {
      const state = migrateLegacyState(cloneJsonSafe(rec.state));
      if (!state) {
        throw new Error('备份包中的状态数据无效或已损坏');
      }
      reconcileState(state);
      const rawAssets =
        rec.embeddedAttachments && typeof rec.embeddedAttachments === 'object'
          ? (rec.embeddedAttachments as Record<string, EmbeddedAttachmentAsset>)
          : {};
      return {
        isBundle: true,
        exportedAt: typeof rec.exportedAt === 'string' ? rec.exportedAt : undefined,
        state,
        embeddedAttachments: cloneJsonSafe(rawAssets)
      };
    }
  }

  const migrated = migrateLegacyState(cloneJsonSafe(parsed));
  if (!migrated) {
    throw new Error('备份文件缺少有效的规划任务数据');
  }
  reconcileState(migrated);
  return {
    isBundle: false,
    exportedAt: undefined,
    state: migrated,
    embeddedAttachments: {}
  };
}

function writeUniqueAttachmentFile(
  targetDir: string,
  preferredName: string,
  content: Buffer
): string {
  fs.mkdirSync(targetDir, { recursive: true });
  const safeName = sanitizeFilenameForRestore(preferredName);
  const directPath = path.join(targetDir, safeName);
  const targetSha = crypto.createHash('sha1').update(content).digest('hex');

  if (fs.existsSync(directPath)) {
    try {
      const existingSha = crypto.createHash('sha1').update(fs.readFileSync(directPath)).digest('hex');
      if (existingSha === targetSha) {
        return directPath;
      }
    } catch {
      // fall through to unique hashed filename
    }
    const parsed = path.parse(safeName);
    const dedupName = `${parsed.name}-${targetSha.slice(0, 8)}${parsed.ext}`;
    const dedupPath = path.join(targetDir, dedupName);
    if (!fs.existsSync(dedupPath)) {
      fs.writeFileSync(dedupPath, content);
    }
    return dedupPath;
  }

  fs.writeFileSync(directPath, content);
  return directPath;
}

export function materializeImportedAttachments(
  state: PlannerState,
  embeddedAttachments: Record<string, EmbeddedAttachmentAsset>,
  attachmentTargetDir: string
): number {
  const assets = Object.values(embeddedAttachments || {}).filter(
    (a): a is EmbeddedAttachmentAsset =>
      Boolean(a && typeof a.base64 === 'string' && a.base64.length > 0)
  );
  if (assets.length === 0) return 0;

  const byOrigPath = new Map<string, EmbeddedAttachmentAsset>();
  const byResolvedPath = new Map<string, EmbeddedAttachmentAsset>();
  const byBasenameUnique = new Map<string, EmbeddedAttachmentAsset | null>();
  for (const asset of assets) {
    if (asset.originalPath) {
      byOrigPath.set(asset.originalPath, asset);
      byResolvedPath.set(path.resolve(asset.originalPath), asset);
    }
    const base = path.basename(asset.originalPath || asset.name || '');
    if (base) {
      byBasenameUnique.set(base, byBasenameUnique.has(base) ? null : asset);
    }
  }

  const materializedByOrigKey = new Map<EmbeddedAttachmentAsset, string>();
  let restoredCount = 0;

  const restoreAttachment = (att?: PlanAttachment) => {
    const origPath = (att?.path || '').trim();
    if (!origPath || !att) return;
    if (fs.existsSync(origPath)) return;

    const asset =
      byOrigPath.get(origPath) ??
      byResolvedPath.get(path.resolve(origPath)) ??
      byBasenameUnique.get(path.basename(origPath)) ??
      null;
    if (!asset) return;

    let destPath = materializedByOrigKey.get(asset);
    if (!destPath) {
      const buffer = Buffer.from(asset.base64, 'base64');
      if (buffer.length === 0) return;
      destPath = writeUniqueAttachmentFile(
        attachmentTargetDir,
        asset.name || path.basename(origPath),
        buffer
      );
      materializedByOrigKey.set(asset, destPath);
      restoredCount += 1;
    }
    att.path = destPath;
  };

  walkStateNodes(state.tasks, (node) => {
    for (const att of node.attachments || []) {
      restoreAttachment(att);
    }
  });

  return restoredCount;
}

export function applyImportedState(
  currentState: PlannerState,
  incomingState: PlannerState,
  mode: BackupImportMode
): PlannerState {
  if (mode === 'replace') {
    const replaced = cloneJsonSafe(incomingState);
    if (!Array.isArray(replaced.tasks) || replaced.tasks.length === 0) {
      const fallback = createEmptyTask();
      replaced.tasks = [fallback];
      replaced.activeTaskId = fallback.id;
    } else if (!replaced.tasks.some((t) => t.id === replaced.activeTaskId)) {
      replaced.activeTaskId = replaced.tasks[0].id;
    }
    replaced.version = 2;
    reconcileState(replaced);
    return replaced;
  }

  const merged = cloneJsonSafe(currentState);
  const existingTaskMap = new Map<string, PlannerTask>();
  for (const task of merged.tasks || []) {
    existingTaskMap.set(task.id, task);
  }

  for (const incomingTaskRaw of incomingState.tasks || []) {
    const incomingTask = cloneJsonSafe(incomingTaskRaw);
    const existingTask = existingTaskMap.get(incomingTask.id);
    if (!existingTask) {
      merged.tasks.push(incomingTask);
      existingTaskMap.set(incomingTask.id, incomingTask);
      continue;
    }
    if (!existingTask.projectPath && incomingTask.projectPath) {
      existingTask.projectPath = incomingTask.projectPath;
    }
    if (!existingTask.description && incomingTask.description) {
      existingTask.description = incomingTask.description;
    }
    if (!existingTask.aiConfig && incomingTask.aiConfig) {
      existingTask.aiConfig = incomingTask.aiConfig;
    }
    if (existingTask.agyProjectIds === undefined && incomingTask.agyProjectIds !== undefined) {
      const normAgyIds = normalizeAgyProjectIds(incomingTask.agyProjectIds);
      if (normAgyIds !== undefined) existingTask.agyProjectIds = normAgyIds;
    }

    if (!Array.isArray(existingTask.dialogs)) {
      existingTask.dialogs = [];
    }
    const existingDialogIds = new Set(existingTask.dialogs.map((d) => d.id));
    for (const dlg of incomingTask.dialogs || []) {
      if (!existingDialogIds.has(dlg.id)) {
        existingTask.dialogs.push(dlg);
        existingDialogIds.add(dlg.id);
      }
    }

    if (!Array.isArray(existingTask.nodes)) {
      existingTask.nodes = [];
    }
    const existingNodeIds = new Set(existingTask.nodes.map((n) => n.id));
    for (const node of incomingTask.nodes || []) {
      if (!existingNodeIds.has(node.id)) {
        existingTask.nodes.push(node);
        existingNodeIds.add(node.id);
      }
    }

    if (!Array.isArray(existingTask.unexpectedItems)) {
      existingTask.unexpectedItems = [];
    }
    const existingUnexpectedIds = new Set(existingTask.unexpectedItems.map((u) => u.id));
    for (const unexp of incomingTask.unexpectedItems || []) {
      if (!existingUnexpectedIds.has(unexp.id)) {
        existingTask.unexpectedItems.push(unexp);
        existingUnexpectedIds.add(unexp.id);
      }
    }
  }

  if (merged.maxTopLevelTodos === undefined && incomingState.maxTopLevelTodos !== undefined) {
    const normLimit = normalizeMaxTopLevelTodos(incomingState.maxTopLevelTodos);
    if (normLimit !== undefined) merged.maxTopLevelTodos = normLimit;
  }
  const incGlobalNotes = normalizeSkillUsageNotesMap(incomingState.globalSkillUsageNotes);
  if (incGlobalNotes) {
    merged.globalSkillUsageNotes = {
      ...incGlobalNotes,
      ...(normalizeSkillUsageNotesMap(merged.globalSkillUsageNotes) || {})
    };
  }

  merged.version = 2;
  if (!merged.tasks.some((t) => t.id === merged.activeTaskId) && merged.tasks[0]) {
    merged.activeTaskId = merged.tasks[0].id;
  }
  reconcileState(merged);
  return merged;
}

function resolveWindowScopedTaskSelection(
  state: PlannerState,
  currentWindowTaskId: string,
  currentViewingArchivedTaskId: string
): { windowActiveTaskId: string; viewingArchivedTaskId: string } {
  const tasks = state.tasks || [];
  if (!tasks.length) {
    state.activeTaskId = '';
    return { windowActiveTaskId: '', viewingArchivedTaskId: '' };
  }
  const activeTasks = tasks.filter((t) => !t.archived);
  if (
    currentViewingArchivedTaskId &&
    tasks.some((t) => t.id === currentViewingArchivedTaskId && t.archived)
  ) {
    state.activeTaskId = currentViewingArchivedTaskId;
    return {
      windowActiveTaskId: currentWindowTaskId,
      viewingArchivedTaskId: currentViewingArchivedTaskId
    };
  }
  if (activeTasks.length > 0) {
    const resolved =
      (currentWindowTaskId && activeTasks.some((t) => t.id === currentWindowTaskId)
        ? currentWindowTaskId
        : '') ||
      (state.activeTaskId && activeTasks.some((t) => t.id === state.activeTaskId)
        ? state.activeTaskId
        : '') ||
      activeTasks[0].id;
    state.activeTaskId = resolved;
    return { windowActiveTaskId: resolved, viewingArchivedTaskId: '' };
  }
  state.activeTaskId = '';
  return { windowActiveTaskId: currentWindowTaskId, viewingArchivedTaskId: '' };
}

export class PlannerStore implements PlannerStoreLike {
  private readonly onDidChangeEmitter = new TypedEventEmitter<PlannerState>();
  readonly onDidChange = this.onDidChangeEmitter.event;
  private readonly onDidPatchNodeTextEmitter = new TypedEventEmitter<NodeTextPatchPayload>();
  readonly onDidPatchNodeText = this.onDidPatchNodeTextEmitter.event;
  private readonly onDidDetectExternalOverwriteEmitter =
    new TypedEventEmitter<ExternalOverwriteEvent>();
  readonly onDidDetectExternalOverwrite = this.onDidDetectExternalOverwriteEmitter.event;

  private storagePath: string;
  private windowActiveTaskId = '';
  private viewingArchivedTaskId = '';
  private lastWrittenJson = '';
  private lastKnownGoodJson = '';
  private lastKnownGoodSummary: PlannerStateSummary | null = null;
  private lastKnownGoodIsStarter = true;
  private lastEmergencyBackedUpRaw = '';
  private lastEmergencyBackupPath = '';
  private cachedRawState: PlannerState | null = null;
  private cachedFileStatSig = '';
  private pendingAsyncState: PlannerState | null = null;
  private writeSeq = 0;
  private diskWriteChain: Promise<void> = Promise.resolve();
  private lastBakWrittenAt = 0;
  private diskReadCount = 0;
  private watcher: fs.FSWatcher | undefined;
  private watchedDir = '';
  private watchDebounce: NodeJS.Timeout | undefined;

  constructor(
    private readonly context?: StoreContextLike,
    overrideFilePath?: string
  ) {
    if (typeof (context as unknown) === 'string') {
      throw new Error(
        'PlannerStore constructor expects (context, overrideFilePath); received string as first argument.'
      );
    }
    this.storagePath = overrideFilePath
      ? resolveConfiguredStoragePath(overrideFilePath)
      : resolveConfiguredStoragePath();

  }

  setStorageFilePath(explicitPath?: string): string {
    const nextPath = resolveConfiguredStoragePath(explicitPath ?? '');
    this.applyNewStoragePath(nextPath);
    return this.storagePath;
  }

  private applyNewStoragePath(nextPath: string): void {
    if (nextPath === this.storagePath) return;
    const previousState = this.readStateFromFileIfValid();
    this.stopWatcher();
    this.lastWrittenJson = '';
    this.lastKnownGoodJson = '';
    this.lastKnownGoodSummary = null;
    this.lastKnownGoodIsStarter = true;
    this.lastEmergencyBackedUpRaw = '';
    this.lastEmergencyBackupPath = '';
    this.cachedRawState = null;
    this.cachedFileStatSig = '';
    this.pendingAsyncState = null;
    this.writeSeq += 1;
    this.storagePath = nextPath;
    if (!fs.existsSync(this.storagePath) && previousState && !isDefaultStarterState(previousState)) {
      this.writeStateToDisk(previousState);
    }
    const reloaded = this.getState();
    this.onDidChangeEmitter.fire(reloaded);
  }

  getStorageFilePath(): string {
    return this.storagePath;
  }

  private getStoredWindowActiveTaskId(): string {
    if (this.windowActiveTaskId) return this.windowActiveTaskId;
    const raw = this.context?.workspaceState?.get<unknown>(WINDOW_ACTIVE_TASK_KEY);
    if (typeof raw === 'string' && raw.trim()) {
      this.windowActiveTaskId = raw.trim();
      return this.windowActiveTaskId;
    }
    return '';
  }

  private persistWindowActiveTaskId(taskId: string): void {
    const next = (taskId || '').trim();
    if (next === this.windowActiveTaskId) return;
    this.windowActiveTaskId = next;
    try {
      void this.context?.workspaceState?.update(WINDOW_ACTIVE_TASK_KEY, next);
    } catch {
      // ignore workspaceState write failures
    }
  }

  clearWindowActiveTask(): void {
    this.viewingArchivedTaskId = '';
    this.persistWindowActiveTaskId('');
  }

  private applyWindowActiveTaskId(state: PlannerState): PlannerState {
    const tasks = state.tasks || [];
    if (!tasks.length) return state;
    const activeTasks = tasks.filter((t) => !t.archived);
    if (this.viewingArchivedTaskId && tasks.some((t) => t.id === this.viewingArchivedTaskId && t.archived)) {
      state.activeTaskId = this.viewingArchivedTaskId;
      return state;
    }
    if (activeTasks.length > 0) {
      const preferred = this.getStoredWindowActiveTaskId();
      const resolved =
        (preferred && activeTasks.some((t) => t.id === preferred) ? preferred : '') ||
        (state.activeTaskId && activeTasks.some((t) => t.id === state.activeTaskId) ? state.activeTaskId : '') ||
        activeTasks[0].id;
      this.persistWindowActiveTaskId(resolved);
      state.activeTaskId = resolved;
      return state;
    }
    state.activeTaskId = '';
    return state;
  }

  setWindowActiveTask(taskId: string): PlannerState {
    const state = this.getState();
    const target = state.tasks.find((t) => t.id === taskId);
    if (target) {
      this.viewingArchivedTaskId = target.archived ? target.id : '';
      this.persistWindowActiveTaskId(target.id);
      state.activeTaskId = target.id;
    }
    this.onDidChangeEmitter.fire(state);
    return state;
  }

  dispose(): void {
    if (this.pendingAsyncState) {
      try {
        this.writeStateToDisk(this.pendingAsyncState, { throttleBakMs: 30_000 });
      } catch {
        // ignore flush error on dispose
      }
    }
    this.stopWatcher();
    this.onDidChangeEmitter.dispose();
    this.onDidPatchNodeTextEmitter.dispose();
    this.onDidDetectExternalOverwriteEmitter.dispose();
  }

  getDiskReadCount(): number {
    return this.diskReadCount;
  }

  private computeFileStatSig(): string {
    try {
      const stat = fs.statSync(this.storagePath);
      return `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
    } catch {
      return '';
    }
  }

  private cloneState(state: PlannerState): PlannerState {
    if (typeof structuredClone === 'function') {
      return structuredClone(state);
    }
    return JSON.parse(JSON.stringify(state)) as PlannerState;
  }

  private stopWatcher(): void {
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce);
      this.watchDebounce = undefined;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore close errors
      }
      this.watcher = undefined;
      this.watchedDir = '';
    }
  }

  private ensureWatcher(): void {
    const dir = path.dirname(this.storagePath);
    if (this.watcher && this.watchedDir === dir) return;
    this.stopWatcher();
    try {
      fs.mkdirSync(dir, { recursive: true });
      const targetName = path.basename(this.storagePath);
      this.watcher = fs.watch(dir, (_eventType, filename) => {
        if (filename && filename.toString() !== targetName) return;
        if (this.watchDebounce) clearTimeout(this.watchDebounce);
        this.watchDebounce = setTimeout(() => {
          this.handleExternalFileChange();
        }, 120);
      });
      if (typeof (this.watcher as unknown as { unref?: () => void }).unref === 'function') {
        (this.watcher as unknown as { unref: () => void }).unref();
      }
      this.watchedDir = dir;
    } catch {
      // Ignore watch setup failures in restricted environments
    }
  }

  private formatHourlyStamp(now = new Date()): string {
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
      '-',
      String(now.getHours()).padStart(2, '0')
    ].join('');
  }

  private pruneBackupDir(backupDir: string): void {
    try {
      const names = fs.readdirSync(backupDir);
      const hourly = names
        .filter((name) => /^planner-state-\d{8}-\d{2}\.json$/.test(name))
        .sort();
      const hourlyOverflow = hourly.length - 48;
      for (let i = 0; i < hourlyOverflow; i += 1) {
        try {
          fs.unlinkSync(path.join(backupDir, hourly[i]));
        } catch {
          // ignore prune error
        }
      }

      const emergency = names
        .filter((name) => /^planner-state-pre-(?:shrink|external|restore)-\d+\.json$/.test(name))
        .sort();
      const emergencyOverflow = emergency.length - 20;
      for (let i = 0; i < emergencyOverflow; i += 1) {
        try {
          fs.unlinkSync(path.join(backupDir, emergency[i]));
        } catch {
          // ignore prune error
        }
      }
    } catch {
      // ignore backup prune errors
    }
  }

  private writeNamedBackupSnapshot(
    prefix: 'pre-shrink' | 'pre-external' | 'pre-restore',
    rawContent: string
  ): string | undefined {
    const dir = path.dirname(this.storagePath);
    if (!rawContent.trim() || path.resolve(dir) === path.resolve(os.tmpdir())) {
      return undefined;
    }
    try {
      const backupDir = path.join(dir, 'backups');
      fs.mkdirSync(backupDir, { recursive: true });
      const filePath = path.join(backupDir, `planner-state-${prefix}-${Date.now()}.json`);
      fs.writeFileSync(filePath, rawContent, 'utf8');
      this.pruneBackupDir(backupDir);
      return filePath;
    } catch {
      return undefined;
    }
  }

  private ensureHourlySnapshotForRaw(dir: string, rawContent: string, isStarter: boolean): void {
    if (isStarter || !rawContent.trim()) return;
    if (path.resolve(dir) === path.resolve(os.tmpdir())) return;
    try {
      const backupDir = path.join(dir, 'backups');
      fs.mkdirSync(backupDir, { recursive: true });
      const rollingPath = path.join(backupDir, `planner-state-${this.formatHourlyStamp()}.json`);
      if (!fs.existsSync(rollingPath)) {
        fs.writeFileSync(rollingPath, rawContent, 'utf8');
        this.pruneBackupDir(backupDir);
      }
    } catch {
      // ignore hourly snapshot errors
    }
  }

  inspectExternalFileChange(): void {
    this.handleExternalFileChange();
  }

  private saveExternalOverwriteSnapshot(): string | undefined {
    if (!this.lastKnownGoodJson.trim() || this.lastKnownGoodIsStarter) return undefined;
    if (
      this.lastEmergencyBackedUpRaw === this.lastKnownGoodJson &&
      this.lastEmergencyBackupPath &&
      fs.existsSync(this.lastEmergencyBackupPath)
    ) {
      return this.lastEmergencyBackupPath;
    }
    this.lastEmergencyBackedUpRaw = this.lastKnownGoodJson;
    try {
      fs.writeFileSync(`${this.storagePath}.bak`, this.lastKnownGoodJson, 'utf8');
    } catch {
      // ignore .bak write error
    }
    const created = this.writeNamedBackupSnapshot('pre-external', this.lastKnownGoodJson);
    this.lastEmergencyBackupPath = created || '';
    return created;
  }

  private handleExternalFileChange(): void {
    try {
      if (!fs.existsSync(this.storagePath)) return;
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      if (raw === this.lastWrittenJson) return;

      const prevSummary = this.lastKnownGoodSummary;
      let parsed: unknown;
      let normalized: PlannerState | undefined;
      let parseOk = false;

      if (raw.trim()) {
        try {
          parsed = JSON.parse(raw) as unknown;
          normalized = migrateLegacyState(parsed) ?? undefined;
          parseOk = Boolean(normalized);
        } catch {
          parseOk = false;
        }
      }

      if (!parseOk || !normalized) {
        if (prevSummary && prevSummary.nodeCount >= 1 && !this.lastKnownGoodIsStarter) {
          const backupPath = this.saveExternalOverwriteSnapshot();
          this.lastWrittenJson = raw;
          if (backupPath) {
            this.onDidDetectExternalOverwriteEmitter.fire({
              backupPath,
              prevSummary,
              reason: 'corrupt'
            });
          }
        }
        return;
      }

      const isStarter = isLegacyV1StarterTask(normalized) || isDefaultStarterState(normalized);
      reconcileState(normalized);
      const nextSummary = inspectStateSummary(normalized);

      if (isStarter) {
        if (prevSummary && prevSummary.nodeCount >= 1 && !this.lastKnownGoodIsStarter) {
          const backupPath = this.saveExternalOverwriteSnapshot();
          this.lastWrittenJson = raw;
          if (backupPath) {
            this.onDidDetectExternalOverwriteEmitter.fire({
              backupPath,
              prevSummary,
              nextSummary,
              reason: 'starter'
            });
          }
        }
        return;
      }

      const shrunkHard =
        Boolean(prevSummary) &&
        prevSummary!.nodeCount >= 3 &&
        nextSummary.nodeCount <= Math.floor(prevSummary!.nodeCount / 2);

      let backupPath: string | undefined;
      if (shrunkHard && !this.lastKnownGoodIsStarter) {
        backupPath = this.saveExternalOverwriteSnapshot();
      }

      this.lastWrittenJson = raw;
      this.lastKnownGoodJson = raw;
      this.lastKnownGoodSummary = nextSummary;
      this.lastKnownGoodIsStarter = false;
      this.lastEmergencyBackedUpRaw = '';
      this.lastEmergencyBackupPath = '';
      this.cachedRawState = this.cloneState(normalized);
      this.cachedFileStatSig = this.computeFileStatSig();
      this.pendingAsyncState = null;

      this.applyWindowActiveTaskId(normalized);
      this.onDidChangeEmitter.fire(normalized);
      if (shrunkHard && prevSummary && backupPath) {
        this.onDidDetectExternalOverwriteEmitter.fire({
          backupPath,
          prevSummary,
          nextSummary,
          reason: 'shrink'
        });
      }
    } catch {
      // Ignore transient read errors
    }
  }

  private readStateFromFileIfValid(): PlannerState | null {
    if (this.pendingAsyncState) {
      return this.cloneState(this.pendingAsyncState);
    }
    const statSig = this.computeFileStatSig();
    if (!statSig) {
      this.cachedRawState = null;
      this.cachedFileStatSig = '';
      return null;
    }
    if (this.cachedRawState && this.cachedFileStatSig === statSig) {
      return this.cloneState(this.cachedRawState);
    }
    try {
      this.diskReadCount += 1;
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      if (!raw.trim()) return null;
      this.lastWrittenJson = raw;
      const parsed = JSON.parse(raw) as unknown;
      const normalized = migrateLegacyState(parsed);
      if (!normalized) return null;
      if (isLegacyV1StarterTask(normalized)) {
        const starter = createStarterState();
        this.writeStateToDisk(starter);
        return this.cloneState(starter);
      }
      const changed = reconcileState(normalized);
      if (changed) {
        this.writeStateToDisk(normalized);
      } else {
        const starter = isDefaultStarterState(normalized);
        this.lastKnownGoodJson = raw;
        this.lastKnownGoodSummary = inspectStateSummary(normalized);
        this.lastKnownGoodIsStarter = starter;
        this.cachedRawState = this.cloneState(normalized);
        this.cachedFileStatSig = statSig;
        this.ensureHourlySnapshotForRaw(path.dirname(this.storagePath), raw, starter);
      }
      return this.cloneState(normalized);
    } catch {
      return null;
    }
  }

  private countTaskNodes(state: PlannerState): number {
    return inspectStateSummary(state).nodeCount;
  }

  private backupExistingStateBeforeWrite(
    dir: string,
    nextState: PlannerState,
    nextJson: string,
    opts?: { throttleBakMs?: number }
  ): void {
    const statSig = this.computeFileStatSig();
    if (!statSig) return;

    let prevRaw = '';
    let prevIsStarter = false;
    let prevNodeCount = 0;

    if (
      this.lastKnownGoodJson &&
      this.cachedFileStatSig &&
      this.cachedFileStatSig === statSig &&
      this.lastKnownGoodSummary
    ) {
      prevRaw = this.lastKnownGoodJson;
      if (!prevRaw.trim() || prevRaw === nextJson) return;
      prevIsStarter = this.lastKnownGoodIsStarter;
      prevNodeCount = this.lastKnownGoodSummary.nodeCount;
    } else {
      try {
        prevRaw = fs.readFileSync(this.storagePath, 'utf8');
      } catch {
        return;
      }
      if (!prevRaw.trim() || prevRaw === nextJson) return;
      try {
        const parsed = migrateLegacyState(JSON.parse(prevRaw) as unknown);
        if (parsed) {
          reconcileState(parsed);
          prevIsStarter = isDefaultStarterState(parsed);
          prevNodeCount = this.countTaskNodes(parsed);
        }
      } catch {
        // Preserve unreadable/corrupt content rather than skipping backup
      }
    }
    if (prevIsStarter) return;

    const nowMs = Date.now();
    const skipBakByThrottle = Boolean(
      opts?.throttleBakMs &&
      opts.throttleBakMs > 0 &&
      this.lastBakWrittenAt > 0 &&
      nowMs - this.lastBakWrittenAt < opts.throttleBakMs
    );
    if (!skipBakByThrottle) {
      try {
        fs.writeFileSync(`${this.storagePath}.bak`, prevRaw, 'utf8');
        this.lastBakWrittenAt = nowMs;
      } catch {
        // ignore backup write errors
      }
    }

    this.ensureHourlySnapshotForRaw(dir, prevRaw, prevIsStarter);
    const nextNodeCount = this.countTaskNodes(nextState);
    if (prevNodeCount >= 5 && nextNodeCount <= Math.floor(prevNodeCount / 2)) {
      this.writeNamedBackupSnapshot('pre-shrink', prevRaw);
    }
  }

  private writeStateToDisk(state: PlannerState, opts?: { throttleBakMs?: number }): void {
    const dir = path.dirname(this.storagePath);
    fs.mkdirSync(dir, { recursive: true });
    const json = `${JSON.stringify(state, null, 2)}\n`;
    const backupOpts = opts && typeof opts.throttleBakMs === 'number'
      ? opts
      : { throttleBakMs: 30_000 };
    this.backupExistingStateBeforeWrite(dir, state, json, backupOpts);
    this.writeSeq += 1;
    this.pendingAsyncState = null;
    this.lastWrittenJson = json;
    this.lastKnownGoodJson = json;
    this.lastKnownGoodSummary = inspectStateSummary(state);
    this.lastKnownGoodIsStarter = isDefaultStarterState(state);
    this.lastEmergencyBackedUpRaw = '';
    this.lastEmergencyBackupPath = '';
    const tmpFile = path.join(dir, `.tmp-planner-state-${process.pid}-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, json, 'utf8');
    fs.renameSync(tmpFile, this.storagePath);
    this.cachedRawState = this.cloneState(state);
    this.cachedFileStatSig = this.computeFileStatSig();
  }

  private writeStateToDiskAsync(state: PlannerState, opts?: { throttleBakMs?: number }): Promise<void> {
    const seq = ++this.writeSeq;
    const snapshot = this.cloneState(state);
    this.pendingAsyncState = snapshot;
    this.cachedRawState = this.cloneState(snapshot);

    const task = this.diskWriteChain.then(async () => {
      if (seq !== this.writeSeq) return;
      const dir = path.dirname(this.storagePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const json = `${JSON.stringify(snapshot, null, 2)}\n`;
      if (seq !== this.writeSeq) return;

      const prevRaw = this.lastKnownGoodJson;
      const prevIsStarter = this.lastKnownGoodIsStarter;
      const nowMs = Date.now();
      const skipBakByThrottle = Boolean(
        opts?.throttleBakMs &&
        opts.throttleBakMs > 0 &&
        this.lastBakWrittenAt > 0 &&
        nowMs - this.lastBakWrittenAt < opts.throttleBakMs
      );
      if (prevRaw && prevRaw.trim() && prevRaw !== json && !prevIsStarter) {
        if (!skipBakByThrottle) {
          try {
            await fs.promises.writeFile(`${this.storagePath}.bak`, prevRaw, 'utf8');
            this.lastBakWrittenAt = nowMs;
          } catch {
            // ignore async backup write errors
          }
        }
        this.ensureHourlySnapshotForRaw(dir, prevRaw, prevIsStarter);
      }

      if (seq !== this.writeSeq) return;
      this.lastWrittenJson = json;
      this.lastKnownGoodJson = json;
      this.lastKnownGoodSummary = inspectStateSummary(snapshot);
      this.lastKnownGoodIsStarter = isDefaultStarterState(snapshot);
      this.lastEmergencyBackedUpRaw = '';
      this.lastEmergencyBackupPath = '';
      const tmpFile = path.join(dir, `.tmp-planner-state-${process.pid}-${Date.now()}-${seq}.json`);
      await fs.promises.writeFile(tmpFile, json, 'utf8');
      if (seq !== this.writeSeq) {
        try {
          await fs.promises.unlink(tmpFile);
        } catch {
          // ignore stale tmp cleanup
        }
        return;
      }
      await fs.promises.rename(tmpFile, this.storagePath);
      if (seq === this.writeSeq) {
        this.pendingAsyncState = null;
        this.cachedRawState = this.cloneState(snapshot);
        this.cachedFileStatSig = this.computeFileStatSig();
      }
    });

    this.diskWriteChain = task.catch(() => undefined);
    return task;
  }

  private readLegacyMementoState(): PlannerState | null {
    const mementos = [this.context?.workspaceState, this.context?.globalState].filter(
      (m): m is NonNullable<typeof m> => Boolean(m)
    );
    let fallbackStarter: PlannerState | null = null;
    for (const mem of mementos) {
      for (const key of [STORAGE_KEY_V2, STORAGE_KEY_V1]) {
        const raw = mem.get<unknown>(key);
        if (!raw) continue;
        const migrated = migrateLegacyState(raw);
        if (!migrated) continue;
        const candidate = isLegacyV1StarterTask(migrated) ? createStarterState() : migrated;
        reconcileState(candidate);
        if (!isDefaultStarterState(candidate)) {
          return candidate;
        }
        if (!fallbackStarter) fallbackStarter = candidate;
      }
    }
    return fallbackStarter;
  }

  readSharedRawState(): PlannerState {
    const fileState = this.readStateFromFileIfValid();
    if (fileState) {
      this.ensureWatcher();
      return fileState;
    }

    // Only write initial state when target file does not yet exist; preserve corrupt file on disk
    if (!fs.existsSync(this.storagePath)) {
      const migrated = this.readLegacyMementoState();
      const initial = migrated ?? createStarterState();
      this.writeStateToDisk(initial);
      this.ensureWatcher();
      return initial;
    }

    this.ensureWatcher();
    return createStarterState();
  }

  getState(): PlannerState {
    return this.applyWindowActiveTaskId(this.readSharedRawState());
  }

  listAvailableBackups(): BackupSnapshotInfo[] {
    const results: BackupSnapshotInfo[] = [];
    const seenPaths = new Set<string>();
    const inspectCandidate = (
      filePath: string,
      sourceKind: BackupSnapshotInfo['sourceKind']
    ) => {
      const resolved = path.resolve(filePath);
      if (seenPaths.has(resolved) || !fs.existsSync(resolved)) return;
      seenPaths.add(resolved);
      try {
        const stat = fs.statSync(resolved);
        if (!stat.isFile()) return;
        const rawText = fs.readFileSync(resolved, 'utf8');
        const payload = parsePortableBackupPayload(rawText);
        results.push({
          filePath: resolved,
          fileName: path.basename(resolved),
          sourceKind,
          mtimeMs: stat.mtimeMs,
          summary: inspectStateSummary(payload.state)
        });
      } catch {
        // skip unreadable/corrupt backup candidate
      }
    };

    inspectCandidate(`${this.storagePath}.bak`, 'bak');
    const backupDir = path.join(path.dirname(this.storagePath), 'backups');
    if (fs.existsSync(backupDir)) {
      try {
        for (const name of fs.readdirSync(backupDir)) {
          if (!/\.json$/i.test(name)) continue;
          let kind: BackupSnapshotInfo['sourceKind'] = 'other';
          if (/^planner-state-\d{8}-\d{2}\.json$/.test(name)) kind = 'hourly';
          else if (/^planner-state-pre-shrink-/.test(name)) kind = 'pre-shrink';
          else if (/^planner-state-pre-external-/.test(name)) kind = 'pre-external';
          else if (/^planner-state-pre-restore-/.test(name)) kind = 'pre-restore';
          inspectCandidate(path.join(backupDir, name), kind);
        }
      } catch {
        // ignore backup dir read error
      }
    }

    results.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return results;
  }

  exportBackupBundle(options?: { maxAttachmentBytes?: number }): PlannerBackupBundle {
    return createPortableBackupBundle(this.getState(), options);
  }

  async restoreFromBackupFile(
    filePath: string,
    mode: BackupImportMode,
    attachmentTargetDir?: string
  ): Promise<ImportBackupResult> {
    const rawText = fs.readFileSync(filePath, 'utf8');
    return this.importBackupText(rawText, mode, attachmentTargetDir);
  }

  async importBackupText(
    rawText: string,
    mode: BackupImportMode,
    attachmentTargetDir = path.join(os.homedir(), '.ai-collab-planner', 'attachments')
  ): Promise<ImportBackupResult> {
    const payload = parsePortableBackupPayload(rawText);
    const currentState = this.getState();

    let preRestoreBackupPath: string | undefined;
    if (fs.existsSync(this.storagePath) && !isDefaultStarterState(currentState)) {
      try {
        const prevRaw = fs.readFileSync(this.storagePath, 'utf8');
        preRestoreBackupPath = this.writeNamedBackupSnapshot('pre-restore', prevRaw);
      } catch {
        // ignore pre-restore snapshot failure
      }
    }

    const restoredAttachments = materializeImportedAttachments(
      payload.state,
      payload.embeddedAttachments,
      attachmentTargetDir
    );
    const finalState = applyImportedState(currentState, payload.state, mode);
    await this.setState(finalState);

    return {
      mode,
      restoredAttachments,
      preRestoreBackupPath,
      summary: inspectStateSummary(finalState)
    };
  }

  async commitSharedStateFromWindow(nextState: PlannerState): Promise<{ cleanState: PlannerState; autoMutated: boolean }> {
    let tasks = Array.isArray(nextState.tasks) ? nextState.tasks : [];
    if (!tasks.length) {
      const fallback = createEmptyTask();
      tasks = [fallback];
    }
    const explicitId = typeof nextState.activeTaskId === 'string' ? nextState.activeTaskId.trim() : '';
    const activeTaskId = explicitId && tasks.some((t) => t.id === explicitId)
      ? explicitId
      : (tasks.find((t) => !t.archived)?.id ?? tasks[0].id);

    const maxTopLevelTodos = normalizeMaxTopLevelTodos(nextState.maxTopLevelTodos);
    const globalSkillUsageNotes = normalizeSkillUsageNotesMap(nextState.globalSkillUsageNotes);
    const cleanState: PlannerState = {
      version: 2,
      activeTaskId,
      tasks,
      ...(Array.isArray(nextState.tagSchema) ? { tagSchema: normalizeTagSchema(nextState.tagSchema) } : {}),
      ...(maxTopLevelTodos !== undefined ? { maxTopLevelTodos } : {}),
      ...(globalSkillUsageNotes ? { globalSkillUsageNotes } : {})
    };
    const autoMutated = reconcileState(cleanState);
    this.writeStateToDisk(cleanState);
    this.ensureWatcher();
    const broadcastCopy: PlannerState = {
      ...cleanState,
      tasks: cleanState.tasks.map((t) => t)
    };
    this.applyWindowActiveTaskId(broadcastCopy);
    this.onDidChangeEmitter.fire(broadcastCopy);
    return { cleanState, autoMutated };
  }

  async setState(nextState: PlannerState): Promise<boolean> {
    const tasks = Array.isArray(nextState.tasks) ? nextState.tasks : [];
    const explicitId = typeof nextState.activeTaskId === 'string' ? nextState.activeTaskId.trim() : '';
    const activeTarget = explicitId ? tasks.find((t) => t.id === explicitId) : undefined;
    if (activeTarget) {
      if (!activeTarget.archived) {
        this.viewingArchivedTaskId = '';
        this.persistWindowActiveTaskId(activeTarget.id);
      } else if (this.viewingArchivedTaskId === activeTarget.id) {
        this.persistWindowActiveTaskId(activeTarget.id);
      }
    } else if (!explicitId) {
      this.viewingArchivedTaskId = '';
      this.persistWindowActiveTaskId('');
    }
    const { autoMutated } = await this.commitSharedStateFromWindow(nextState);
    return autoMutated;
  }

  async patchNodeText(patch: NodeTextPatchPayload): Promise<boolean> {
    if (!patch || !patch.nodeId || (patch.field !== 'promptText' && patch.field !== 'waitingNotes')) {
      return false;
    }
    const current = this.readSharedRawState();
    const tasks = Array.isArray(current.tasks) ? current.tasks : [];
    const targetTask = (patch.taskId ? tasks.find((t) => t && t.id === patch.taskId) : undefined)
      ?? tasks.find((t) => Boolean(findNodeById(t.nodes || [], patch.nodeId)));
    if (!targetTask) return false;
    const targetNode = findNodeById(targetTask.nodes || [], patch.nodeId);
    if (!targetNode) return false;

    const nextValue = typeof patch.value === 'string' ? patch.value : '';
    const prevValue = typeof targetNode[patch.field] === 'string' ? targetNode[patch.field] : '';
    const prevRefsJson = patch.hasRefsPatch ? JSON.stringify(targetNode.refs || []) : '';
    const nextRefs = patch.hasRefsPatch
      ? (Array.isArray(patch.refs) ? patch.refs.filter((r) => Boolean(r && r.nodeId)) : [])
      : undefined;
    const nextRefsJson = patch.hasRefsPatch ? JSON.stringify(nextRefs || []) : '';

    if (prevValue === nextValue && (!patch.hasRefsPatch || prevRefsJson === nextRefsJson)) {
      return true;
    }

    targetNode[patch.field] = nextValue;
    if (patch.hasRefsPatch) {
      if (nextRefs && nextRefs.length > 0) targetNode.refs = nextRefs;
      else delete targetNode.refs;
    }
    const updatedAt = typeof patch.updatedAt === 'number' && Number.isFinite(patch.updatedAt)
      ? patch.updatedAt
      : Date.now();
    targetNode.updatedAt = updatedAt;

    const normalizedPatch: NodeTextPatchPayload = {
      taskId: targetTask.id,
      nodeId: targetNode.id,
      field: patch.field,
      value: nextValue,
      ...(patch.hasRefsPatch ? { hasRefsPatch: true, refs: nextRefs } : {}),
      updatedAt
    };

    this.ensureWatcher();
    const writePromise = this.writeStateToDiskAsync(current, { throttleBakMs: 30_000 });
    this.onDidPatchNodeTextEmitter.fire(normalizedPatch);
    await writePromise;
    return true;
  }

  createWindowView(initialTaskId?: string): WindowPlannerStore {
    return new WindowPlannerStore(this, initialTaskId);
  }

  getActiveTask(): PlannerTask {
    const state = this.getState();
    return state.tasks.find((t) => t.id === state.activeTaskId) ?? state.tasks[0];
  }
}

export class WindowPlannerStore implements PlannerStoreLike {
  private readonly onDidChangeEmitter = new TypedEventEmitter<PlannerState>();
  readonly onDidChange = this.onDidChangeEmitter.event;
  private readonly onDidPatchNodeTextEmitter = new TypedEventEmitter<NodeTextPatchPayload>();
  readonly onDidPatchNodeText = this.onDidPatchNodeTextEmitter.event;
  readonly onDidDetectExternalOverwrite: PlannerStoreLike['onDidDetectExternalOverwrite'];

  private windowActiveTaskId = '';
  private viewingArchivedTaskId = '';
  private suppressingRootChange = false;
  private rootChangeSub: StoreDisposableLike | undefined;
  private rootPatchSub: StoreDisposableLike | undefined;

  constructor(
    private readonly root: PlannerStore,
    initialTaskId?: string
  ) {
    this.onDidDetectExternalOverwrite = root.onDidDetectExternalOverwrite;
    const raw = this.root.readSharedRawState();
    const wanted = (initialTaskId || '').trim();
    const target = wanted ? raw.tasks.find((t) => t.id === wanted) : undefined;
    if (target) {
      this.windowActiveTaskId = target.id;
      this.viewingArchivedTaskId = target.archived ? target.id : '';
    } else {
      const resolved = resolveWindowScopedTaskSelection(raw, '', '');
      this.windowActiveTaskId = resolved.windowActiveTaskId;
      this.viewingArchivedTaskId = resolved.viewingArchivedTaskId;
    }

    this.rootChangeSub = this.root.onDidChange(() => {
      if (this.suppressingRootChange) return;
      this.onDidChangeEmitter.fire(this.getState());
    });
    this.rootPatchSub = this.root.onDidPatchNodeText((patch) => {
      this.onDidPatchNodeTextEmitter.fire(patch);
    });
  }

  private applyScope(state: PlannerState): PlannerState {
    const res = resolveWindowScopedTaskSelection(
      state,
      this.windowActiveTaskId,
      this.viewingArchivedTaskId
    );
    this.windowActiveTaskId = res.windowActiveTaskId;
    this.viewingArchivedTaskId = res.viewingArchivedTaskId;
    return state;
  }

  setStorageFilePath(explicitPath?: string): string {
    return this.root.setStorageFilePath(explicitPath);
  }

  getStorageFilePath(): string {
    return this.root.getStorageFilePath();
  }

  clearWindowActiveTask(): void {
    this.viewingArchivedTaskId = '';
    this.windowActiveTaskId = '';
  }

  setWindowActiveTask(taskId: string): PlannerState {
    const raw = this.root.readSharedRawState();
    const target = raw.tasks.find((t) => t.id === taskId);
    if (target) {
      this.viewingArchivedTaskId = target.archived ? target.id : '';
      this.windowActiveTaskId = target.id;
      raw.activeTaskId = target.id;
    } else {
      this.applyScope(raw);
    }
    this.onDidChangeEmitter.fire(raw);
    return raw;
  }

  getState(): PlannerState {
    return this.applyScope(this.root.readSharedRawState());
  }

  getActiveTask(): PlannerTask {
    const state = this.getState();
    return state.tasks.find((t) => t.id === state.activeTaskId) ?? state.tasks[0];
  }

  async setState(nextState: PlannerState): Promise<boolean> {
    const tasks = Array.isArray(nextState.tasks) ? nextState.tasks : [];
    const explicitId = typeof nextState.activeTaskId === 'string' ? nextState.activeTaskId.trim() : '';
    const activeTarget = explicitId ? tasks.find((t) => t.id === explicitId) : undefined;
    if (activeTarget) {
      if (!activeTarget.archived) {
        this.viewingArchivedTaskId = '';
        this.windowActiveTaskId = activeTarget.id;
      } else if (this.viewingArchivedTaskId === activeTarget.id) {
        this.windowActiveTaskId = activeTarget.id;
      }
    } else if (!explicitId) {
      this.viewingArchivedTaskId = '';
      this.windowActiveTaskId = '';
    }

    this.suppressingRootChange = true;
    try {
      const { cleanState, autoMutated } = await this.root.commitSharedStateFromWindow(nextState);
      const scoped = this.applyScope({ ...cleanState });
      this.onDidChangeEmitter.fire(scoped);
      return autoMutated;
    } finally {
      this.suppressingRootChange = false;
    }
  }

  async patchNodeText(patch: NodeTextPatchPayload): Promise<boolean> {
    return this.root.patchNodeText(patch);
  }

  listAvailableBackups(): BackupSnapshotInfo[] {
    return this.root.listAvailableBackups();
  }

  exportBackupBundle(options?: { maxAttachmentBytes?: number }): PlannerBackupBundle {
    return this.root.exportBackupBundle(options);
  }

  async restoreFromBackupFile(
    filePath: string,
    mode: BackupImportMode,
    attachmentTargetDir?: string
  ): Promise<ImportBackupResult> {
    return this.root.restoreFromBackupFile(filePath, mode, attachmentTargetDir);
  }

  async importBackupText(
    rawText: string,
    mode: BackupImportMode,
    attachmentTargetDir?: string
  ): Promise<ImportBackupResult> {
    return this.root.importBackupText(rawText, mode, attachmentTargetDir);
  }

  dispose(): void {
    this.rootChangeSub?.dispose();
    this.rootChangeSub = undefined;
    this.rootPatchSub?.dispose();
    this.rootPatchSub = undefined;
    this.onDidChangeEmitter.dispose();
    this.onDidPatchNodeTextEmitter.dispose();
  }
}

export function formatSchemaTagSummaryLabel(key: TagSchemaKey, opt: TagSchemaOption): string {
  if (opt.summaryLabel && opt.summaryLabel.trim()) {
    return opt.summaryLabel.trim();
  }
  if (key.mode === 'single' || (key.label && key.label !== '其他标签')) {
    return `${key.label}: ${opt.label}`;
  }
  return opt.label;
}

const markdownExporter = createMarkdownExporter({
  ensureTaskDialogs,
  resolveGroupKind,
  getGroupDisplayIcon,
  getDialogDisplayLabel,
  getNodeDisplayTitle,
  getInheritedParentTask,
  getEffectiveTaskProjectLinks,
  normalizeTaskDescription,
  getDefaultTagSchema,
  formatSchemaTagSummaryLabel
});
export const taskToMarkdown = markdownExporter.taskToMarkdown;