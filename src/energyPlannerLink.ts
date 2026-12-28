import { getEffectiveTaskAgyProjectIds, getEffectiveTaskProjectLinks } from './store';
import type { PlannerTask } from './storeTypes';
import type { EnergyConnectedProject } from './energyTypes';

function findParentTask(task: PlannerTask, byId: Map<string, PlannerTask>): PlannerTask | undefined {
  const pid = typeof task.parentTaskId === 'string' ? task.parentTaskId.trim() : '';
  if (!pid || pid === task.id) return undefined;
  const direct = byId.get(pid);
  if (!direct) return undefined;
  if (direct.parentTaskId && direct.parentTaskId !== direct.id && direct.parentTaskId !== task.id) {
    const root = byId.get(direct.parentTaskId);
    if (root && root.id !== task.id && !root.parentTaskId) return root;
  }
  return direct;
}

/**
 * 把 Planner 主题（含主主题与子主题）转换为精力统计的项目名映射：
 * - 主题关联的项目文件夹路径 → 优先用主题名称显示
 * - 主题绑定的 Antigravity project_id → 同样映射主题名称
 * 同级排序：主主题优先于子主题、未归档优先于已归档，保证更贴近用户的主题名先占位。
 */
export function buildEnergyConnectedProjectsFromTasks(tasks: PlannerTask[]): EnergyConnectedProject[] {
  const list = Array.isArray(tasks) ? tasks.filter((t): t is PlannerTask => Boolean(t && t.id)) : [];
  const byId = new Map(list.map((t) => [t.id, t]));
  const ordered = list.slice().sort((a, b) => {
    const aChild = a.parentTaskId && byId.has(a.parentTaskId) ? 1 : 0;
    const bChild = b.parentTaskId && byId.has(b.parentTaskId) ? 1 : 0;
    if (aChild !== bChild) return aChild - bChild;
    const aArch = a.archived ? 1 : 0;
    const bArch = b.archived ? 1 : 0;
    return aArch - bArch;
  });
  const out: EnergyConnectedProject[] = [];
  for (const task of ordered) {
    const name = String(task.title || '').trim();
    if (!name) continue;
    const parent = findParentTask(task, byId);
    const links = getEffectiveTaskProjectLinks(task, parent);
    const dirs: string[] = [];
    for (const link of links) {
      const p = String(link.path || '').trim();
      if (p && !dirs.includes(p)) dirs.push(p);
    }
    const agyProjectIds = getEffectiveTaskAgyProjectIds(task, parent);
    if (dirs.length === 0 && agyProjectIds.length === 0) continue;
    out.push({
      name,
      dirs,
      ...(agyProjectIds.length > 0 ? { agyProjectIds } : {})
    });
  }
  return out;
}
