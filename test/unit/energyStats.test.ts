import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EnergyProfileStore } from '../../src/energyProfileStore';
import { buildEnergyConnectedProjectsFromTasks } from '../../src/energyPlannerLink';
import { computeEnergyAlertSummary, computeEnergyStats, energyDirCanonicalKey } from '../../src/energyStatsMiner';
import type { EnergyProfile } from '../../src/energyTypes';

const tempDirs: string[] = [];

function mk(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** 本地时区时间 → ISO 字符串（测试跨天必须用本地时间构造，避免依赖 UTC） */
function localIso(y: number, mo: number, d: number, h: number, mi: number, s = 0): string {
  return new Date(y, mo - 1, d, h, mi, s).toISOString();
}

function localNowMs(y: number, mo: number, d: number, h = 12, mi = 0): number {
  return new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
}

function writeTranscript(homeDir: string, convId: string, records: unknown[]): string {
  const dir = path.join(homeDir, '.gemini', 'antigravity', 'brain', convId, '.system_generated', 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, 'transcript.jsonl');
  fs.writeFileSync(filePath, records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
  return filePath;
}

interface SummaryFixtureRow {
  id: string;
  title: string;
  projectId: string;
  workspaceUris?: string;
  parentId?: string;
  appDataDir?: string;
  preview?: string;
}

function createSummaryDb(homeDir: string, rows: SummaryFixtureRow[]): void {
  const dbPath = path.join(homeDir, '.gemini', 'antigravity', 'conversation_summaries.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sql: string[] = [
    'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", workspace_uris text NOT NULL DEFAULT "[]", parent_conversation_id text NOT NULL DEFAULT "", last_modified_time datetime NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL DEFAULT "", project_id text NOT NULL DEFAULT "", app_data_dir text NOT NULL DEFAULT "");'
  ];
  const esc = (v: string) => String(v || '').replace(/'/g, "''");
  for (const row of rows) {
    sql.push(
      `INSERT INTO conversation_summaries (conversation_id, title, preview, workspace_uris, parent_conversation_id, project_id, app_data_dir, last_modified_time, last_user_input_time) VALUES ('${esc(row.id)}', '${esc(row.title)}', '${esc(row.preview || '')}', '${esc(row.workspaceUris || '')}', '${esc(row.parentId || '')}', '${esc(row.projectId)}', '${esc(row.appDataDir || '')}', '2026-12-20T09:30:00Z', '2026-12-20T09:30:00Z');`
    );
  }
  execFileSync('sqlite3', [dbPath, sql.join(' ')]);
}

function makeProfile(overrides: Partial<EnergyProfile> = {}): EnergyProfile {
  const store = new EnergyProfileStore({ baseDir: mk('acp-energy-profile-seed-') });
  return { ...store.loadEnergyProfile(), ...overrides };
}

function userRec(iso: string, text = '开始处理这件事'): Record<string, unknown> {
  return {
    type: 'USER_INPUT',
    source: 'USER_EXPLICIT',
    created_at: iso,
    content: `<USER_REQUEST>${text}</USER_REQUEST>`
  };
}

function plannerRec(iso: string, content = '好的，已处理', extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: 'PLANNER_RESPONSE', created_at: iso, content, ...extra };
}

function simpleSession(homeDir: string, convId: string, startIso: string, endIso: string): void {
  writeTranscript(homeDir, convId, [userRec(startIso), plannerRec(endIso)]);
}

/** 构造一段连续活跃对话（每 5 分钟一条回复，避免被挂机阈值截断） */
function activeSession(
  homeDir: string,
  convId: string,
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  durationMinutes: number
): void {
  const startMs = new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
  const records: unknown[] = [userRec(new Date(startMs).toISOString())];
  for (let m = 5; m <= durationMinutes; m += 5) {
    records.push(plannerRec(new Date(startMs + m * 60000).toISOString()));
  }
  if (durationMinutes % 5 !== 0) {
    records.push(plannerRec(new Date(startMs + durationMinutes * 60000).toISOString()));
  }
  writeTranscript(homeDir, convId, records);
}

function workspaceFor(dir: string): string {
  return JSON.stringify([`file://${encodeURI(dir)}`]);
}

function writeAgyAnnotation(homeDir: string, convId: string, content: string): void {
  const dir = path.join(homeDir, '.gemini', 'antigravity', 'annotations');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${convId}.pbtxt`), content, 'utf8');
}

function writeAgyProjectConfig(homeDir: string, id: string, payload: Record<string, unknown>): void {
  const dir = path.join(homeDir, '.gemini', 'config', 'projects');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(payload), 'utf8');
}

describe('精力统计：项目归属与过滤', () => {
  it('同一文件夹下两个不同 Antigravity 项目各自独立统计、不混淆，且各自保留 Antigravity 项目名', async () => {
    const home = mk('acp-energy-same-dir-');
    const sharedDir = path.join(home, '项目', '示例工作区');
    const nfcDir = sharedDir.normalize('NFC');
    const nfdDir = sharedDir.normalize('NFD');
    const wsNfc = JSON.stringify([`file://${encodeURI(nfcDir)}`]);
    const wsNfd = JSON.stringify([`file://${encodeURI(nfdDir)}`]);
    createSummaryDb(home, [
      { id: 'conv-1', title: '业务需求梳理', projectId: 'p-biz', workspaceUris: wsNfc },
      { id: 'conv-2', title: '体系优化方案', projectId: 'p-dev', workspaceUris: wsNfd },
      { id: 'conv-3', title: '业务排期讨论', projectId: 'p-biz', workspaceUris: wsNfc }
    ]);
    simpleSession(home, 'conv-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'conv-2', localIso(2026, 12, 20, 10, 20), localIso(2026, 12, 20, 10, 30));
    simpleSession(home, 'conv-3', localIso(2026, 12, 20, 11, 0), localIso(2026, 12, 20, 11, 10));
    writeAgyProjectConfig(home, 'p-biz', {
      id: 'p-biz',
      name: '示例工作区-业务',
      projectResources: { resources: [{ folderUri: `file://${encodeURI(nfcDir)}` }] }
    });
    writeAgyProjectConfig(home, 'p-dev', {
      id: 'p-dev',
      name: '示例工作区-体系优化',
      projectResources: { resources: [{ folderUri: `file://${encodeURI(nfcDir)}` }] }
    });
    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalProjects, 2);
    assert.equal(payload.totalSessions, 3);
    assert.equal(payload.projects.some((p) => p.canonicalKey.startsWith('dir:')), false);
    const biz = payload.projects.find((p) => p.canonicalKey === 'agy:p-biz')!;
    const dev = payload.projects.find((p) => p.canonicalKey === 'agy:p-dev')!;
    assert.ok(biz && dev);
    assert.equal(biz.displayName, '示例工作区-业务');
    assert.equal(biz.rawName, '示例工作区-业务');
    assert.equal(biz.activeSeconds, 1200);
    assert.equal(biz.sessionCount, 2);
    assert.equal(dev.displayName, '示例工作区-体系优化');
    assert.equal(dev.rawName, '示例工作区-体系优化');
    assert.equal(dev.activeSeconds, 600);
    assert.equal(dev.sessionCount, 1);
  });

  it('default-cli-project 有配置名称时按项目聚合，无名称时按目录拆分', async () => {
    const home = mk('acp-energy-mixed-dir-');
    const dirA = path.join(home, 'alpha');
    const dirB = path.join(home, 'beta');
    createSummaryDb(home, [
      { id: 'c-a', title: 'Alpha 对话', projectId: 'default-cli-project', workspaceUris: workspaceFor(dirA) },
      { id: 'c-b', title: 'Beta 对话', projectId: 'default-cli-project', workspaceUris: workspaceFor(dirB) },
      { id: 'c-u', title: '零散对话', projectId: 'outside-of-project' }
    ]);
    simpleSession(home, 'c-a', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'c-b', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'c-u', localIso(2026, 12, 20, 11, 0), localIso(2026, 12, 20, 11, 10));

    // 无 default-cli-project.json 名称时：退回第 2 级按目录路径拆分
    const split = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(split.totalProjects, 3);
    const splitKeys = split.projects.map((p) => p.canonicalKey);
    assert.ok(splitKeys.includes(energyDirCanonicalKey(dirA)));
    assert.ok(splitKeys.includes(energyDirCanonicalKey(dirB)));
    assert.ok(splitKeys.includes('unassigned'));
    const alpha = split.projects.find((p) => p.canonicalKey === energyDirCanonicalKey(dirA))!;
    const beta = split.projects.find((p) => p.canonicalKey === energyDirCanonicalKey(dirB))!;
    const unassigned = split.projects.find((p) => p.canonicalKey === 'unassigned')!;
    assert.equal(alpha.displayName, 'alpha');
    assert.equal(beta.displayName, 'beta');
    assert.equal(unassigned.displayName, '临时对话 / 未归属');
    assert.equal(alpha.activeSeconds, 600);
    assert.equal(beta.activeSeconds, 600);

    // 存在 default-cli-project.json 且有名称时：按 agy:default-cli-project 独立聚合
    writeAgyProjectConfig(home, 'default-cli-project', {
      id: 'default-cli-project',
      name: 'ai collab planner',
      projectResources: { resources: [{ folderUri: `file://${encodeURI(dirA)}` }] }
    });
    const merged = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(merged.totalProjects, 2);
    const defaultCli = merged.projects.find((p) => p.canonicalKey === 'agy:default-cli-project')!;
    assert.ok(defaultCli);
    assert.equal(defaultCli.displayName, 'ai collab planner');
    assert.equal(defaultCli.activeSeconds, 1200);
    assert.equal(defaultCli.sessionCount, 2);
    assert.equal(merged.projects.some((p) => p.canonicalKey === energyDirCanonicalKey(dirA)), false);
    assert.equal(merged.projects.some((p) => p.canonicalKey === energyDirCanonicalKey(dirB)), false);
    assert.equal(merged.projects.find((p) => p.canonicalKey === 'unassigned')!.activeSeconds, 600);
  });

  it('outside-of-project 有目录时按目录（含中文 NFC 归一化）归类，无目录时回落临时未归属', async () => {
    const home = mk('acp-energy-outside-dir-');
    const dir = path.join(home, '项目', '炼金台');
    const nfcDir = dir.normalize('NFC');
    const nfdDir = dir.normalize('NFD');
    createSummaryDb(home, [
      { id: 'out-1', title: '外部对话 NFC', projectId: 'outside-of-project', workspaceUris: JSON.stringify([`file://${encodeURI(nfcDir)}`]) },
      { id: 'out-2', title: '外部对话 NFD', projectId: 'outside-of-project', workspaceUris: JSON.stringify([`file://${encodeURI(nfdDir)}`]) },
      { id: 'out-none', title: '无目录外部对话', projectId: 'outside-of-project' }
    ]);
    simpleSession(home, 'out-1', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'out-2', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'out-none', localIso(2026, 12, 20, 11, 0), localIso(2026, 12, 20, 11, 10));
    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalProjects, 2);
    const dirRow = payload.projects.find((p) => p.canonicalKey === energyDirCanonicalKey(dir))!;
    assert.ok(dirRow);
    assert.equal(dirRow.displayName, '炼金台');
    assert.equal(dirRow.activeSeconds, 1200);
    assert.equal(dirRow.sessionCount, 2);
    const unassigned = payload.projects.find((p) => p.canonicalKey === 'unassigned')!;
    assert.ok(unassigned);
    assert.equal(unassigned.displayName, '临时对话 / 未归属');
    assert.equal(unassigned.activeSeconds, 600);
  });

  it('子智能体、antigravity-cli、Analyze batch # 全部排除并计入 diagnostics；无日志记 skipped 不报错', async () => {
    const home = mk('acp-energy-exclude-');
    const dir = path.join(home, 'real-project');
    const ws = workspaceFor(dir);
    createSummaryDb(home, [
      { id: 'valid-1', title: '真实对话', projectId: 'p1', workspaceUris: ws },
      { id: 'valid-empty', title: '没有日志', projectId: 'p1', workspaceUris: ws },
      { id: 'sub-1', title: '子智能体对话', projectId: 'p1', workspaceUris: ws, parentId: 'valid-1' },
      { id: 'cli-1', title: 'CLI 历史', projectId: 'p1', workspaceUris: ws, appDataDir: 'antigravity-cli' },
      { id: 'batch-1', title: 'Analyze batch #7', projectId: 'p-batch', workspaceUris: ws }
    ]);
    simpleSession(home, 'valid-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'sub-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'cli-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'batch-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.diagnostics.scannedTotal, 5);
    assert.equal(payload.diagnostics.excludedSubagents, 1);
    assert.equal(payload.diagnostics.excludedCli, 1);
    assert.equal(payload.diagnostics.skippedEmptyLogs, 1);
    assert.equal(payload.totalProjects, 1);
    assert.equal(payload.totalSessions, 1);
    assert.equal(payload.projects[0].activeSeconds, 600);
    const sessionIds = payload.projects[0].sessions.map((s) => s.conversationId);
    assert.deepEqual(sessionIds, ['valid-1']);
  });

  it('SQLite 不存在时安全返回空统计结构不报错', async () => {
    const home = mk('acp-energy-empty-');
    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalActiveSeconds, 0);
    assert.equal(payload.totalProjects, 0);
    assert.equal(payload.projects.length, 0);
    assert.equal(payload.trendBuckets.length, 24);
    assert.ok(payload.breakdown.some((b) => b.categoryId === 'uncategorized'));
    assert.equal(payload.alertStatus.level, 'empty');
    assert.equal(payload.alertStatus.dismissible, false);
  });
});

describe('精力统计：已归档项目过滤', () => {
  it('全部对话在 annotations/*.pbtxt 标为 archived: true 的项目整组排除', async () => {
    const home = mk('acp-energy-archived-ann-');
    const dirArch = path.join(home, 'archived-proj');
    const dirActive = path.join(home, 'active-proj');
    createSummaryDb(home, [
      { id: 'arch-1', title: '已归档项目对话', projectId: 'p-arch', workspaceUris: workspaceFor(dirArch) },
      { id: 'active-1', title: '正在用项目对话', projectId: 'p-active', workspaceUris: workspaceFor(dirActive) }
    ]);
    simpleSession(home, 'arch-1', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'active-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    writeAgyAnnotation(home, 'arch-1', 'title: "已归档项目对话"\narchived: true\n');

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalProjects, 1);
    assert.equal(payload.projects[0].canonicalKey, 'agy:p-active');
    assert.equal(payload.totalActiveSeconds, 600);
    assert.equal(payload.diagnostics.excludedArchivedProjects, 1);
    assert.equal(payload.diagnostics.excludedArchivedConversations, 1);
  });

  it('projects/<pid>.json 显式标 archived: true 或 archivedAt 的项目整组排除', async () => {
    const home = mk('acp-energy-archived-config-');
    const dirA = path.join(home, 'cfg-archived');
    const dirB = path.join(home, 'cfg-archived-at');
    createSummaryDb(home, [
      { id: 'cfg-1', title: '配置归档项目对话', projectId: 'p-cfg-archived', workspaceUris: workspaceFor(dirA) },
      { id: 'cfg-2', title: '带归档时间项目对话', projectId: 'p-cfg-archived-at', workspaceUris: workspaceFor(dirB) }
    ]);
    simpleSession(home, 'cfg-1', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'cfg-2', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    writeAgyProjectConfig(home, 'p-cfg-archived', {
      id: 'p-cfg-archived',
      name: '显式归档项目',
      archived: true,
      projectResources: { resources: [{ folderUri: `file://${encodeURI(dirA)}` }] }
    });
    writeAgyProjectConfig(home, 'p-cfg-archived-at', {
      id: 'p-cfg-archived-at',
      name: '带归档时间项目',
      archivedAt: '2026-12-01T00:00:00Z',
      projectResources: { resources: [{ folderUri: `file://${encodeURI(dirB)}` }] }
    });

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalProjects, 0);
    assert.equal(payload.totalActiveSeconds, 0);
    assert.equal(payload.diagnostics.excludedArchivedProjects, 2);
    assert.equal(payload.diagnostics.excludedArchivedConversations, 2);
  });

  it('活跃项目同时含未归档新对话与已归档旧对话时整项目保留，旧对话用时完整计入', async () => {
    const home = mk('acp-energy-archived-keep-history-');
    const dir = path.join(home, 'active-with-history');
    createSummaryDb(home, [
      { id: 'live-old', title: '已归档的历史旧对话', projectId: 'p-live', workspaceUris: workspaceFor(dir) },
      { id: 'live-new', title: '未归档的当前对话', projectId: 'p-live', workspaceUris: workspaceFor(dir) }
    ]);
    simpleSession(home, 'live-old', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'live-new', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    writeAgyAnnotation(home, 'live-old', 'title: "已归档的历史旧对话"\narchived: true\n');

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalProjects, 1);
    assert.equal(payload.totalActiveSeconds, 1200);
    assert.equal(payload.projects[0].sessionCount, 2);
    assert.deepEqual(
      payload.projects[0].sessions.map((s) => s.conversationId).sort(),
      ['live-new', 'live-old']
    );
    assert.equal(payload.diagnostics.excludedArchivedProjects, 0);
    assert.equal(payload.diagnostics.excludedArchivedConversations, 0);
  });

  it('pbtxt 标题字符串里含 "archived: true" 不会被误判为归档', async () => {
    const home = mk('acp-energy-archived-title-string-');
    const dir = path.join(home, 'safe-proj');
    createSummaryDb(home, [
      { id: 'safe-1', title: '如何修复 archived: true 的问题', projectId: 'p-safe', workspaceUris: workspaceFor(dir) }
    ]);
    simpleSession(home, 'safe-1', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    writeAgyAnnotation(home, 'safe-1', 'title: "如何修复 archived: true 的问题"\nnote: "archived:true"\n');

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalProjects, 1);
    assert.equal(payload.totalActiveSeconds, 600);
    assert.equal(payload.diagnostics.excludedArchivedProjects, 0);
    assert.equal(payload.diagnostics.excludedArchivedConversations, 0);
  });
});

describe('精力统计：活跃时长、跨天与缓存', () => {
  it('本地午夜跨天精确拆到两天（23:45 → 次日 00:20），并支持周/总计视图', async () => {
    const home = mk('acp-energy-midnight-');
    const dir = path.join(home, 'midnight-proj');
    createSummaryDb(home, [
      {
        id: 'mid-1',
        title: '跨夜攻坚',
        projectId: 'p1',
        workspaceUris: workspaceFor(dir)
      }
    ]);
    writeTranscript(home, 'mid-1', [
      userRec(localIso(2026, 12, 20, 23, 45)),
      plannerRec(localIso(2026, 12, 20, 23, 50)),
      plannerRec(localIso(2026, 12, 20, 23, 55)),
      plannerRec(localIso(2026, 12, 21, 0, 0)),
      plannerRec(localIso(2026, 12, 21, 0, 5)),
      plannerRec(localIso(2026, 12, 21, 0, 10)),
      plannerRec(localIso(2026, 12, 21, 0, 15)),
      plannerRec(localIso(2026, 12, 21, 0, 20))
    ]);

    const day1 = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(day1.totalActiveSeconds, 15 * 60);
    assert.equal(day1.projects[0].sessions[0].activeSeconds, 15 * 60);
    assert.equal(day1.prevAnchorDate, '2026-12-19');
    assert.equal(day1.nextAnchorDate, '2026-12-21');
    assert.equal(day1.trendBuckets.length, 24);
    assert.equal(day1.trendBuckets[23].totalSeconds, 15 * 60);

    const day2 = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-21'
    });
    assert.equal(day2.totalActiveSeconds, 20 * 60);
    assert.equal(day2.trendBuckets[0].totalSeconds, 20 * 60);

    // 周视图：自然周周一至周日，7 个日桶可下钻
    const anchor = new Date(2026, 11, 21);
    const dow = (anchor.getDay() + 6) % 7;
    const monday = new Date(2026, 11, 21 - dow);
    const pad = (n: number) => String(n).padStart(2, '0');
    const mondayKey = `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
    const week = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'week',
      anchorDate: '2026-12-21'
    });
    assert.equal(week.anchorDate, mondayKey);
    assert.equal(week.trendBuckets.length, 7);
    assert.equal(week.trendBuckets[0].anchorDate, mondayKey);
    assert.equal(week.trendBuckets[0].drillGranularity, 'day');
    assert.equal(week.trendBuckets.reduce((s, b) => s + b.totalSeconds, 0), 20 * 60);
    const prevWeek = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'week',
      anchorDate: '2026-12-20'
    });
    assert.equal(prevWeek.trendBuckets.reduce((s, b) => s + b.totalSeconds, 0), 15 * 60);

    // 总计视图：最近 12 个自然周趋势桶
    const total = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'total',
      anchorDate: '2026-12-27'
    });
    assert.equal(total.totalActiveSeconds, 35 * 60);
    assert.equal(total.trendBuckets.length, 12);
    assert.equal(total.trendBuckets[11].drillGranularity, 'week');
    assert.equal(total.trendBuckets.reduce((s, b) => s + b.totalSeconds, 0), 35 * 60);
  });

  it('挂机阈值 15 分钟截断 25 分钟空档，切到 30 分钟后立即计入且命中缓存不重读磁盘', async () => {
    const home = mk('acp-energy-idle-');
    const dir = path.join(home, 'idle-proj');
    createSummaryDb(home, [
      { id: 'idle-1', title: '中途去喝咖啡', projectId: 'p1', workspaceUris: workspaceFor(dir) }
    ]);
    writeTranscript(home, 'idle-1', [
      userRec(localIso(2026, 12, 20, 10, 0)),
      plannerRec(localIso(2026, 12, 20, 10, 5)),
      plannerRec(localIso(2026, 12, 20, 10, 10)),
      userRec(localIso(2026, 12, 20, 10, 35)),
      plannerRec(localIso(2026, 12, 20, 10, 40))
    ]);

    const first = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile({ idleThresholdMinutes: 15 }),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(first.diagnostics.cacheHits, 0);
    assert.equal(first.totalActiveSeconds, 600 + 300);

    const second = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile({ idleThresholdMinutes: 30 }),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(second.diagnostics.cacheHits, 1);
    assert.equal(second.totalActiveSeconds, 40 * 60);

    const cachePath = path.join(home, '.ai-collab-planner', 'energy-stats-cache.json');
    assert.equal(fs.existsSync(cachePath), true);
  });

  it('后台派单与 SYSTEM_MESSAGE 唤醒间隔 25 分钟在 15 分钟阈值下受保护，完整计入活跃时长', async () => {
    const home = mk('acp-energy-bg-');
    const dir = path.join(home, 'bg-proj');
    createSummaryDb(home, [
      { id: 'bg-tool', title: '后台派单', projectId: 'p1', workspaceUris: workspaceFor(dir) },
      { id: 'bg-generic', title: '通用后台唤醒', projectId: 'p1', workspaceUris: workspaceFor(dir) }
    ]);
    writeTranscript(home, 'bg-tool', [
      userRec(localIso(2026, 12, 20, 10, 0, 0)),
      plannerRec(localIso(2026, 12, 20, 10, 0, 5), '我先派发后台任务', {
        tool_calls: [
          {
            name: 'run_command',
            args: { CommandLine: 'python3 scripts/delegate_claude.py --project-dir /tmp/demo' }
          }
        ]
      }),
      { type: 'SYSTEM_MESSAGE', created_at: localIso(2026, 12, 20, 10, 15, 0), content: 'subagent finished' },
      plannerRec(localIso(2026, 12, 20, 10, 25, 0), '后台任务完成，继续整理'),
      plannerRec(localIso(2026, 12, 20, 10, 25, 10), '好了')
    ]);
    writeTranscript(home, 'bg-generic', [
      userRec(localIso(2026, 12, 20, 11, 0, 0)),
      plannerRec(localIso(2026, 12, 20, 11, 0, 5), '先跑一段'),
      { type: 'GENERIC', created_at: localIso(2026, 12, 20, 11, 0, 10), content: '等待后台' },
      { type: 'SYSTEM_MESSAGE', created_at: localIso(2026, 12, 20, 11, 15, 0), content: 'wake up' },
      plannerRec(localIso(2026, 12, 20, 11, 25, 0), '继续处理'),
      plannerRec(localIso(2026, 12, 20, 11, 25, 5), '完成')
    ]);

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile({ idleThresholdMinutes: 15 }),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalActiveSeconds, 1510 + 1505);
    const sessions = payload.projects[0].sessions;
    const toolSession = sessions.find((s) => s.conversationId === 'bg-tool')!;
    const genericSession = sessions.find((s) => s.conversationId === 'bg-generic')!;
    assert.equal(toolSession.activeSeconds, 1510);
    assert.equal(genericSession.activeSeconds, 1505);
    assert.equal(toolSession.includesBackgroundWork, true);
    assert.equal(genericSession.includesBackgroundWork, true);

    const cachePath = path.join(home, '.ai-collab-planner', 'energy-stats-cache.json');
    const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as {
      conversations: Record<string, { segments: Array<[number, number, 1?]> }>;
    };
    const hasProtected = Object.values(cache.conversations).some((entry) =>
      entry.segments.some((seg) => seg.length === 3 && seg[2] === 1)
    );
    assert.equal(hasProtected, true);
  });

  it('短对话 25 秒保底按 60 秒计', async () => {
    const home = mk('acp-energy-short-');
    const dir = path.join(home, 'short-proj');
    createSummaryDb(home, [
      { id: 'short-1', title: '随口一问', projectId: 'p1', workspaceUris: workspaceFor(dir) }
    ]);
    writeTranscript(home, 'short-1', [
      userRec(localIso(2026, 12, 20, 10, 0, 0)),
      plannerRec(localIso(2026, 12, 20, 10, 0, 25))
    ]);
    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalActiveSeconds, 60);
    assert.equal(payload.projects[0].sessions[0].activeSeconds, 60);
  });

  it('多窗口并行同时计算独立时长之和与去重实际在线时长', async () => {
    const home = mk('acp-energy-parallel-');
    const dirA = path.join(home, 'parallel-a');
    const dirB = path.join(home, 'parallel-b');
    createSummaryDb(home, [
      { id: 'par-a', title: '窗口 A', projectId: 'pa', workspaceUris: workspaceFor(dirA) },
      { id: 'par-b', title: '窗口 B', projectId: 'pb', workspaceUris: workspaceFor(dirB) }
    ]);
    simpleSession(home, 'par-a', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'par-b', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(payload.totalActiveSeconds, 1200);
    assert.equal(payload.dedupedOnlineSeconds, 600);
    assert.equal(payload.showParallelHint, true);
  });
});

describe('精力统计：配置持久化、分类、合并、隐藏与 Planner 主题联动', () => {
  it('手动合并/拆回、重命名、打标、自定义分类增删（回落未分类）、隐藏与恢复、预警阈值均持久化无损', async () => {
    const home = mk('acp-energy-profile-');
    const store = new EnergyProfileStore({ homeDir: home });
    assert.equal(store.getFilePath(), path.join(home, '.ai-collab-planner', 'energy-profile.json'));
    let profile = store.loadEnergyProfile();
    assert.equal(profile.idleThresholdMinutes, 15);
    assert.deepEqual(
      profile.categories.map((c) => c.id),
      ['business', 'tooling', 'learning']
    );
    assert.equal(profile.categories.every((c) => c.builtIn === true), true);
    assert.equal(profile.alertWindowDays, 7);
    assert.equal(profile.alertMinActiveMinutes, 30);
    assert.equal(profile.alertToolMaxRatio, 0.55);
    assert.equal(profile.alertLeadGapRatio, 0.15);

    // 打标与清除
    store.setProjectCategory('dir:/a', 'business');
    assert.equal(store.loadEnergyProfile().projectCategories['dir:/a'], 'business');
    store.setProjectCategory('dir:/a', 'uncategorized');
    assert.equal(store.loadEnergyProfile().projectCategories['dir:/a'], undefined);
    store.setProjectCategory('dir:/a', 'business');

    // 重命名与恢复自动名
    store.renameProject('dir:/a', '核心业务');
    assert.equal(store.loadEnergyProfile().projectAliases['dir:/a'], '核心业务');
    store.renameProject('dir:/a', '');
    assert.equal(store.loadEnergyProfile().projectAliases['dir:/a'], undefined);

    // 链式合并扁平化 + 防循环 + 拆回
    store.mergeProjects('dir:/b', 'dir:/a');
    store.mergeProjects('dir:/c', 'dir:/b');
    profile = store.loadEnergyProfile();
    assert.equal(profile.mergedInto['dir:/b'], 'dir:/a');
    assert.equal(profile.mergedInto['dir:/c'], 'dir:/a');
    assert.throws(() => store.mergeProjects('dir:/a', 'dir:/c'));
    store.unmergeProject('dir:/c');
    profile = store.loadEnergyProfile();
    assert.equal(profile.mergedInto['dir:/c'], undefined);
    assert.equal(profile.mergedInto['dir:/b'], 'dir:/a');

    // 隐藏与恢复
    store.setProjectHidden('dir:/b', true);
    assert.deepEqual(store.loadEnergyProfile().hiddenProjects, ['dir:/b']);
    store.setProjectHidden('dir:/b', false);
    assert.deepEqual(store.loadEnergyProfile().hiddenProjects, []);

    // 自定义分类：新增、改色改名、删除后项目回落未分类
    store.saveCategory({ name: '生活事务', colorToken: 'teal' });
    profile = store.loadEnergyProfile();
    const custom = profile.categories.find((c) => c.name === '生活事务');
    assert.ok(custom);
    assert.equal(custom!.builtIn, undefined);
    store.setProjectCategory('dir:/x', custom!.id);
    store.saveCategory({ id: custom!.id, name: '生活杂事', colorToken: 'rose' });
    profile = store.loadEnergyProfile();
    const renamed = profile.categories.find((c) => c.id === custom!.id)!;
    assert.equal(renamed.name, '生活杂事');
    assert.equal(renamed.colorToken, 'rose');
    assert.equal(profile.projectCategories['dir:/x'], custom!.id);
    store.deleteCategory(custom!.id);
    profile = store.loadEnergyProfile();
    assert.equal(profile.categories.some((c) => c.id === custom!.id), false);
    assert.equal(profile.projectCategories['dir:/x'], undefined);
    assert.throws(() => store.deleteCategory('business'));
    // 内置分类允许改名改色
    store.saveCategory({ id: 'business', name: '业务主航道', colorToken: 'ok' });
    assert.equal(store.loadEnergyProfile().categories.find((c) => c.id === 'business')!.name, '业务主航道');

    // 阈值设置与重新实例化持久化校验
    store.updateSettings({
      idleThresholdMinutes: 30,
      alertWindowDays: 14,
      alertMinActiveMinutes: 45,
      alertToolMaxRatio: 0.6,
      alertLeadGapRatio: 0.2
    });
    const reloaded = new EnergyProfileStore({ homeDir: home }).loadEnergyProfile();
    assert.equal(reloaded.idleThresholdMinutes, 30);
    assert.equal(reloaded.alertWindowDays, 14);
    assert.equal(reloaded.alertMinActiveMinutes, 45);
    assert.equal(reloaded.alertToolMaxRatio, 0.6);
    assert.equal(reloaded.alertLeadGapRatio, 0.2);
    assert.equal(reloaded.projectCategories['dir:/a'], 'business');
    assert.equal(reloaded.mergedInto['dir:/b'], 'dir:/a');
    assert.equal(reloaded.categories.find((c) => c.id === 'business')!.name, '业务主航道');
    assert.throws(() => store.updateSettings({ alertWindowDays: 0 }));
    assert.throws(() => store.updateSettings({ alertToolMaxRatio: 1.5 }));
  });

  it('配置变更在统计结果中生效：合并/拆回、重命名、打标、自定义分类删除回落、隐藏恢复', async () => {
    const home = mk('acp-energy-apply-');
    const dirA = path.join(home, 'project-a');
    const dirB = path.join(home, 'project-b');
    createSummaryDb(home, [
      { id: 'app-a', title: '业务讨论', projectId: 'pa', workspaceUris: workspaceFor(dirA) },
      { id: 'app-b', title: '工具脚本', projectId: 'pb', workspaceUris: workspaceFor(dirB) }
    ]);
    simpleSession(home, 'app-a', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'app-b', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    const keyA = 'agy:pa';
    const keyB = 'agy:pb';
    const store = new EnergyProfileStore({ homeDir: home });
    store.setProjectCategory(keyA, 'business');
    store.setProjectCategory(keyB, 'tooling');
    store.saveCategory({ id: 'life', name: '生活事务', colorToken: 'teal' });
    store.setProjectCategory(keyB, 'life');
    store.renameProject(keyA, '核心业务');

    const base = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(base.totalProjects, 2);
    const rowA = base.projects.find((p) => p.canonicalKey === keyA)!;
    assert.equal(rowA.displayName, '核心业务');
    assert.equal(rowA.categoryId, 'business');
    const rowB = base.projects.find((p) => p.canonicalKey === keyB)!;
    assert.equal(rowB.categoryId, 'life');

    // 合并 B 到 A：1 行、时长合并、附带 mergedSources
    store.mergeProjects(keyB, keyA);
    const merged = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(merged.totalProjects, 1);
    assert.equal(merged.projects[0].canonicalKey, keyA);
    assert.equal(merged.projects[0].activeSeconds, 1200);
    assert.equal(merged.projects[0].sessionCount, 2);
    assert.deepEqual(
      merged.projects[0].mergedSources.map((s) => s.canonicalKey),
      [keyB]
    );
    assert.equal(merged.projects[0].mergedSources[0].displayName, 'project-b');

    // 拆回恢复两行
    store.unmergeProject(keyB);
    const unmerged = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(unmerged.totalProjects, 2);

    // 删除自定义分类：项目回落未分类
    store.deleteCategory('life');
    const afterDelete = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    const fallback = afterDelete.projects.find((p) => p.canonicalKey === keyB)!;
    assert.equal(fallback.categoryId, 'uncategorized');
    assert.equal(fallback.categoryName, '未分类');
    assert.ok(afterDelete.breakdown.some((b) => b.categoryId === 'uncategorized' && b.activeSeconds === 600));

    // 隐藏 A：只统计 B，隐藏列表可恢复
    store.setProjectHidden(keyA, true);
    const hidden = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(hidden.totalProjects, 1);
    assert.equal(hidden.totalActiveSeconds, 600);
    assert.equal(hidden.projects[0].canonicalKey, keyB);
    assert.deepEqual(
      hidden.hiddenProjectList.map((h) => h.canonicalKey),
      [keyA]
    );
    assert.equal(hidden.hiddenProjectList[0].displayName, '核心业务');

    store.setProjectHidden(keyA, false);
    const restored = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20'
    });
    assert.equal(restored.totalProjects, 2);
    assert.equal(restored.totalActiveSeconds, 1200);
    assert.equal(restored.hiddenProjectList.length, 0);
  });

  it('Planner 主题名称优先映射项目文件夹与 Antigravity 项目 ID，Antigravity 配置名优先级最高', async () => {
    const home = mk('acp-energy-theme-map-');
    const dir = path.join(home, 'work', 'real-dir');
    createSummaryDb(home, [
      { id: 'conv-dir', title: '目录对话', projectId: 'outside-of-project', workspaceUris: workspaceFor(dir) },
      { id: 'conv-agy', title: '项目对话', projectId: 'p-9' },
      { id: 'conv-pid', title: '配置名项目对话', projectId: 'p-1', workspaceUris: workspaceFor(dir) }
    ]);
    simpleSession(home, 'conv-dir', localIso(2026, 12, 20, 9, 0), localIso(2026, 12, 20, 9, 10));
    simpleSession(home, 'conv-agy', localIso(2026, 12, 20, 10, 0), localIso(2026, 12, 20, 10, 10));
    simpleSession(home, 'conv-pid', localIso(2026, 12, 20, 11, 0), localIso(2026, 12, 20, 11, 10));
    writeAgyProjectConfig(home, 'p-1', {
      id: 'p-1',
      name: '配置项目名',
      projectResources: { resources: [{ folderUri: `file://${encodeURI(dir)}` }] }
    });

    const tasks: any[] = [
      {
        id: 't1',
        title: '业务主航道',
        projectPath: dir,
        rootSessionId: '',
        firstPrompt: '',
        nodes: [],
        unexpectedItems: [],
        updatedAt: 1
      },
      {
        id: 't2',
        title: '子主题',
        parentTaskId: 't1',
        agyProjectIds: ['p-9'],
        rootSessionId: '',
        firstPrompt: '',
        nodes: [],
        unexpectedItems: [],
        updatedAt: 2
      }
    ];
    const connectedProjects = buildEnergyConnectedProjectsFromTasks(tasks);
    assert.equal(connectedProjects.length, 2);
    assert.equal(connectedProjects[0].name, '业务主航道');
    assert.deepEqual(connectedProjects[0].dirs, [dir]);
    assert.equal(connectedProjects[1].name, '子主题');
    assert.deepEqual(connectedProjects[1].agyProjectIds, ['p-9']);

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: makeProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      connectedProjects
    });
    const dirRow = payload.projects.find((p) => p.canonicalKey === energyDirCanonicalKey(dir))!;
    const agyRow = payload.projects.find((p) => p.canonicalKey === 'agy:p-9')!;
    const cfgRow = payload.projects.find((p) => p.canonicalKey === 'agy:p-1')!;
    assert.equal(dirRow.rawName, '业务主航道');
    assert.equal(dirRow.displayName, '业务主航道');
    assert.equal(agyRow.rawName, '子主题');
    assert.equal(agyRow.displayName, '子主题');
    assert.equal(cfgRow.rawName, '配置项目名');
    assert.equal(cfgRow.displayName, '配置项目名');
  });
});

describe('防上头常驻预警', () => {
  it('近 7 天时长不足 30 分钟 → level 为 empty，不误报且不可手动关闭', async () => {
    const home = mk('acp-energy-alert-empty-');
    const dir = path.join(home, 'tool-proj');
    createSummaryDb(home, [
      { id: 'e-1', title: '短工具对话', projectId: 'p1', workspaceUris: workspaceFor(dir) }
    ]);
    activeSession(home, 'e-1', 2026, 12, 20, 10, 0, 20);
    const store = new EnergyProfileStore({ homeDir: home });
    store.setProjectCategory('agy:p1', 'tooling');

    const payload = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(payload.alertStatus.level, 'empty');
    assert.equal(payload.alertStatus.dismissible, false);
    assert.equal(payload.alertStatus.windowDays, 7);
    assert.equal(payload.alertStatus.totalSeconds, 1200);
    assert.ok(payload.alertStatus.headline.includes('近7天'));
    assert.ok(payload.alertStatus.detailHint.includes('30 分钟'));

    const summary = await computeEnergyAlertSummary({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(summary.level, 'empty');
  });

  it('近 7 天工具占比 ≥ 55% 或比业务高 ≥ 15 个百分点 → level 为 warning 且 dismissible 恒为 false', async () => {
    const home = mk('acp-energy-alert-warning-');
    const dirTool = path.join(home, 'tool-proj');
    const dirBiz = path.join(home, 'biz-proj');
    const dirLearn = path.join(home, 'learn-proj');
    createSummaryDb(home, [
      { id: 'w-tool', title: '写工具', projectId: 'pt', workspaceUris: workspaceFor(dirTool) },
      { id: 'w-biz', title: '推进业务', projectId: 'pb', workspaceUris: workspaceFor(dirBiz) },
      { id: 'w-learn', title: '学习', projectId: 'pl', workspaceUris: workspaceFor(dirLearn) }
    ]);
    activeSession(home, 'w-tool', 2026, 12, 20, 9, 0, 40);
    activeSession(home, 'w-biz', 2026, 12, 20, 10, 0, 20);
    activeSession(home, 'w-learn', 2026, 12, 20, 11, 0, 40);
    const store = new EnergyProfileStore({ homeDir: home });
    store.setProjectCategory('agy:pt', 'tooling');
    store.setProjectCategory('agy:pb', 'business');
    store.setProjectCategory('agy:pl', 'learning');

    // 工具 40 分钟 + 业务 20 分钟 + 学习 40 分钟 = 100 分钟；工具占比 40%（<55%），但比业务高 20 个百分点（≥15%）
    const gapPayload = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(gapPayload.alertStatus.level, 'warning');
    assert.equal(gapPayload.alertStatus.dismissible, false);
    assert.equal(gapPayload.alertStatus.totalSeconds, 6000);
    assert.equal(gapPayload.alertStatus.toolingSeconds, 2400);
    assert.equal(gapPayload.alertStatus.businessSeconds, 1200);
    assert.equal(gapPayload.alertStatus.toolingRatio, 0.4);
    assert.equal(gapPayload.alertStatus.businessRatio, 0.2);
    assert.equal(gapPayload.alertStatus.headline, '工具占比 40% · 该推业务了');
    assert.ok(gapPayload.alertStatus.detailHint.includes('只有把业务投入拉上来让比例恢复正常（或修正下方错分项目），顶部预警才会自动消除。'));

    // 提高阈值后同一数据恢复 normal，验证阈值可配置
    const relaxed = await computeEnergyStats({
      homeDir: home,
      profile: { ...store.loadEnergyProfile(), alertToolMaxRatio: 0.8, alertLeadGapRatio: 0.5 },
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(relaxed.alertStatus.level, 'normal');
  });

  it('工具占比单独 ≥ 55% 即预警；追加业务推进对话拉高业务占比后预警自动消除恢复 normal', async () => {
    const home = mk('acp-energy-alert-clear-');
    const dirTool = path.join(home, 'tool-proj');
    const dirBiz = path.join(home, 'biz-proj');
    createSummaryDb(home, [
      { id: 'c-tool', title: '写工具', projectId: 'pt', workspaceUris: workspaceFor(dirTool) },
      { id: 'c-biz', title: '推进业务', projectId: 'pb', workspaceUris: workspaceFor(dirBiz) }
    ]);
    activeSession(home, 'c-tool', 2026, 12, 20, 8, 0, 60);
    const store = new EnergyProfileStore({ homeDir: home });
    store.setProjectCategory('agy:pt', 'tooling');
    store.setProjectCategory('agy:pb', 'business');

    const first = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(first.alertStatus.level, 'warning');
    assert.equal(first.alertStatus.toolingRatio, 1);
    assert.equal(first.alertStatus.headline, '工具占比 100% · 该推业务了');

    // 追加 90 分钟业务推进对话：工具 60 分钟（40%）+ 业务 90 分钟（60%）
    activeSession(home, 'c-biz', 2026, 12, 20, 10, 0, 90);
    const second = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(second.diagnostics.cacheHits, 1);
    assert.equal(second.alertStatus.level, 'normal');
    assert.equal(second.alertStatus.dismissible, false);
    assert.equal(second.alertStatus.totalSeconds, 9000);
    assert.equal(second.alertStatus.toolingRatio, 0.4);
    assert.equal(second.alertStatus.businessRatio, 0.6);
    assert.equal(second.alertStatus.headline, '近7天 业务 60% · 工具 40%');
  });

  it('超过 7 天前的旧工具记录不干扰近 7 天预警判定，扩大窗口天数后才计入', async () => {
    const home = mk('acp-energy-alert-window-');
    const dirOld = path.join(home, 'old-tool-proj');
    const dirTool = path.join(home, 'today-tool-proj');
    const dirBiz = path.join(home, 'today-biz-proj');
    createSummaryDb(home, [
      { id: 'o-old', title: '十天前写工具', projectId: 'p0', workspaceUris: workspaceFor(dirOld) },
      { id: 'o-tool', title: '今天写工具', projectId: 'pt', workspaceUris: workspaceFor(dirTool) },
      { id: 'o-biz', title: '今天推业务', projectId: 'pb', workspaceUris: workspaceFor(dirBiz) }
    ]);
    activeSession(home, 'o-old', 2026, 12, 10, 9, 0, 200);
    activeSession(home, 'o-tool', 2026, 12, 20, 10, 0, 20);
    activeSession(home, 'o-biz', 2026, 12, 20, 9, 0, 40);
    const store = new EnergyProfileStore({ homeDir: home });
    store.setProjectCategory('agy:p0', 'tooling');
    store.setProjectCategory('agy:pt', 'tooling');
    store.setProjectCategory('agy:pb', 'business');

    const recent = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(recent.alertStatus.windowDays, 7);
    assert.equal(recent.alertStatus.totalSeconds, 3600);
    assert.equal(recent.alertStatus.toolingSeconds, 1200);
    assert.equal(recent.alertStatus.businessSeconds, 2400);
    assert.equal(recent.alertStatus.level, 'normal');

    // 把预警窗口调成 14 天后，12 月 10 日的旧工具记录落入窗口，触发预警
    const expanded = await computeEnergyStats({
      homeDir: home,
      profile: { ...store.loadEnergyProfile(), alertWindowDays: 14 },
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(expanded.alertStatus.windowDays, 14);
    assert.equal(expanded.alertStatus.totalSeconds, 15600);
    assert.equal(expanded.alertStatus.level, 'warning');
  });

  it('未分类项目占比高 → 温和提醒 unclassified；打标后自动恢复 normal', async () => {
    const home = mk('acp-energy-alert-unclassified-');
    const dirBiz = path.join(home, 'biz-proj');
    createSummaryDb(home, [
      { id: 'u-unassigned', title: '没挂目录的对话', projectId: 'outside-of-project' },
      { id: 'u-biz', title: '业务对话', projectId: 'pb', workspaceUris: workspaceFor(dirBiz) }
    ]);
    activeSession(home, 'u-unassigned', 2026, 12, 20, 9, 0, 40);
    activeSession(home, 'u-biz', 2026, 12, 20, 10, 0, 10);
    const store = new EnergyProfileStore({ homeDir: home });
    store.setProjectCategory('agy:pb', 'business');

    const before = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(before.alertStatus.level, 'unclassified');
    assert.equal(before.alertStatus.dismissible, false);
    assert.equal(before.alertStatus.uncategorizedSeconds, 2400);
    assert.equal(before.alertStatus.uncategorizedRatio, 0.8);
    assert.equal(before.alertStatus.headline, '近7天 待归类项目较多');

    store.setProjectCategory('unassigned', 'business');
    const after = await computeEnergyStats({
      homeDir: home,
      profile: store.loadEnergyProfile(),
      granularity: 'day',
      anchorDate: '2026-12-20',
      now: localNowMs(2026, 12, 20, 12, 0)
    });
    assert.equal(after.alertStatus.level, 'normal');
    assert.equal(after.alertStatus.uncategorizedSeconds, 0);
    assert.equal(after.alertStatus.businessRatio, 1);
  });
});
