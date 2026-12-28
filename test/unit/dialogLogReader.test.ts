import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as childProcess from 'node:child_process';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const tempDirs: string[] = [];

function makeTempHome(prefix = 'acp-agy-reader-'): string {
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

function createSummaryDb(dbPath: string, rows: string[], options: { withFtsProject?: boolean } = {}): void {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sql = [
    'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
    options.withFtsProject
      ? 'CREATE TABLE conversations_fts (conversation_id text, archived integer, project text);'
      : 'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
    ...rows
  ].join('\n');
  execFileSync('sqlite3', [dbPath], { input: sql, encoding: 'utf8' });
}

function summaryRow(opts: {
  sid: string;
  title?: string;
  preview?: string;
  ts?: string;
  workspaceUris?: string;
  projectId?: string;
  source?: string;
  parentId?: string;
}): string {
  const ts = opts.ts || new Date().toISOString();
  const project = opts.projectId || '';
  return `INSERT INTO conversation_summaries VALUES ('${opts.sid}', '${opts.title || ''}', '${opts.preview || ''}', 2, '${ts}', '${opts.workspaceUris || '[]'}', 'CASCADE_RUN_STATUS_IDLE', '${opts.source || ''}', '${opts.parentId || ''}', '${ts}', '${project}');`;
}

describe('Antigravity 项目探测与严格 project_id 隔离', () => {
  it('IT-157: listAntigravityProjects 合并项目配置与多数据根对话库，并保留真实项目/纯对话项目', () => {
    const home = makeTempHome();
    const folderA = path.join(home, 'work', 'alpha');
    const cliWorkspace = path.join(home, 'work', 'cli-workspace');
    const projectsDir = path.join(home, '.gemini', 'config', 'projects');
    fs.mkdirSync(projectsDir, { recursive: true });
    fs.writeFileSync(
      path.join(projectsDir, 'cfg-a.json'),
      JSON.stringify({
        id: 'cfg-a',
        name: '配置项目 A',
        projectResources: { resources: [{ folderUri: `file://${folderA}` }] }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(projectsDir, 'default-cli-project.json'),
      JSON.stringify({
        id: 'default-cli-project',
        name: '真实 CLI 默认项目',
        projectResources: { resources: [{ folderUri: 'file:///tmp/cli-default-folder' }] }
      }),
      'utf8'
    );

    const nowIso = new Date().toISOString();
    createSummaryDb(path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db'), [
      summaryRow({ sid: 'sid-cfg-a', title: '配置项目对话', ts: nowIso, projectId: 'cfg-a' }),
      summaryRow({ sid: 'sid-outside-1', title: '项目外对话 1', ts: nowIso, projectId: 'outside-of-project' }),
      summaryRow({ sid: 'sid-outside-2', title: '项目外对话 2', ts: nowIso, projectId: 'outside-of-project' }),
      summaryRow({ sid: 'sid-pure-1', title: '纯对话项目 1', ts: nowIso, projectId: 'pure-only' })
    ], { withFtsProject: true });
    createSummaryDb(path.join(home, '.gemini', 'antigravity-cli', 'conversation_summaries.db'), [
      summaryRow({
        sid: 'sid-cli-hist',
        title: 'CLI 历史项目对话',
        ts: nowIso,
        workspaceUris: JSON.stringify([`file://${cliWorkspace}`]),
        projectId: 'cli-hist'
      }),
      summaryRow({ sid: 'sid-default-cli', title: '默认 CLI 项目对话', ts: nowIso, projectId: 'default-cli-project' })
    ]);

    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const projects = reader.listAntigravityProjects(home);
    const byId = new Map(projects.map((p) => [p.id, p]));

    assert.ok(byId.has('cfg-a'), '项目配置文件里的项目必须被发现');
    assert.equal(byId.get('cfg-a')?.name, '配置项目 A');
    assert.deepEqual(byId.get('cfg-a')?.folderPaths, [folderA]);

    assert.ok(byId.has('default-cli-project'), '有真实名称/资源的 default-cli-project 不能被误杀');
    assert.equal(byId.get('default-cli-project')?.name, '真实 CLI 默认项目');

    assert.ok(byId.has('cli-hist'), '只存在于 CLI 数据根对话库的历史项目必须被发现');
    assert.equal(byId.get('cli-hist')?.discoveredOnly, true);
    assert.deepEqual(byId.get('cli-hist')?.folderPaths, [cliWorkspace]);

    assert.ok(byId.has('outside-of-project'), '有真实对话的纯对话项目必须保留');
    assert.deepEqual(byId.get('outside-of-project')?.folderPaths, []);

    assert.ok(byId.has('pure-only'), '没有配置文件、只有对话的纯对话项目必须保留');
    assert.equal(byId.get('pure-only')?.discoveredOnly, true);
    assert.deepEqual(byId.get('pure-only')?.folderPaths, []);
  });

  it('IT-157: 两个项目共用同一文件夹时，导入与左栏推荐仍严格按 project_id 1:1 隔离，绝不串库', () => {
    const home = makeTempHome();
    const sharedFolder = path.join(home, 'work', 'shared-project');
    fs.mkdirSync(sharedFolder, { recursive: true });
    const sharedUri = JSON.stringify([`file://${sharedFolder}`]);
    const nowIso = new Date().toISOString();

    createSummaryDb(path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db'), [
      summaryRow({ sid: 'sid-a-new', title: '项目 A 新对话', ts: nowIso, workspaceUris: sharedUri, projectId: 'proj-A' }),
      summaryRow({ sid: 'sid-b-new', title: '项目 B 新对话', ts: nowIso, workspaceUris: sharedUri, projectId: 'proj-B' }),
      summaryRow({
        sid: 'sid-a-old',
        title: '项目 A 老对话',
        ts: new Date(Date.now() - 86400_000).toISOString(),
        workspaceUris: sharedUri,
        projectId: 'proj-A'
      })
    ]);

    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');

    const importA = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 100,
      boundProjectIds: ['proj-A']
    });
    assert.deepEqual(
      importA.map((c) => c.sessionId).sort(),
      ['sid-a-new', 'sid-a-old'],
      '绑定项目 A 时只返回项目 A 的主线对话，不再带回项目 B'
    );
    assert.equal(importA.every((c) => c.matchesBoundProject), true);
    assert.equal(importA.some((c) => c.sessionId === 'sid-b-new'), false, '共用同一文件夹的项目 B 不得混入');

    const importAll = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 100,
      boundProjectIds: ['proj-A'],
      includeAllProjects: true
    });
    const importB = importAll.find((c) => c.sessionId === 'sid-b-new');
    assert.equal(importB?.projectId, 'proj-B');
    assert.equal(importB?.matchesBoundProject, false, '全机兜底浏览时项目 B 仍严格标记为不属于项目 A');

    const recentA = reader.listRecentAntigravitySessionsForProjects(['proj-A'], {
      homeDir: home,
      limit: 50
    });
    assert.deepEqual(recentA.map((s) => s.sessionId).sort(), ['sid-a-new', 'sid-a-old']);
    assert.equal(recentA.every((s) => s.toolKey === 'antigravity'), true);
    assert.equal(recentA.some((s) => s.sessionId === 'sid-b-new'), false, '左栏推荐绝不混入项目 B');

    const recentB = reader.listRecentAntigravitySessionsForProjects(['proj-B'], {
      homeDir: home,
      limit: 50
    });
    assert.deepEqual(recentB.map((s) => s.sessionId), ['sid-b-new']);
  });

  it('IT-157: 跨项目超过 600 条近期对话时，绑定项目的较早对话仍完整召回，不被 LIMIT 600 挤掉', () => {
    const home = makeTempHome();
    const folder = path.join(home, 'work', 'limit-600');
    fs.mkdirSync(folder, { recursive: true });
    const uri = JSON.stringify([`file://${folder}`]);
    const base = Date.now();
    const rows: string[] = [];

    // 项目 B 的 700 条较新对话会占满近期 LIMIT 600
    for (let i = 0; i < 700; i += 1) {
      rows.push(
        summaryRow({
          sid: `sid-b-${i}`,
          title: `B 对话 ${i}`,
          ts: new Date(base - i * 1000).toISOString(),
          workspaceUris: uri,
          projectId: 'proj-B'
        })
      );
    }
    // 项目 A 的 5 条很早对话，必须靠绑定项目定向 SQL 召回
    const earlySids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const sid = `sid-a-early-${i}`;
      earlySids.push(sid);
      rows.push(
        summaryRow({
          sid,
          title: `A 早期对话 ${i}`,
          ts: new Date(Date.parse('2019-01-01T00:00:00.000Z') + i * 1000).toISOString(),
          workspaceUris: uri,
          projectId: 'proj-A'
        })
      );
    }
    createSummaryDb(path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db'), rows);

    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const imported = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 2000,
      boundProjectIds: ['proj-A']
    });
    const importedAIds = imported.filter((c) => c.matchesBoundProject).map((c) => c.sessionId);
    for (const sid of earlySids) {
      assert.ok(importedAIds.includes(sid), `早于 600 条近期窗口的绑定项目对话 ${sid} 必须被召回`);
    }
    assert.equal(importedAIds.length, 5, '绑定项目 A 的对话框不应混入项目 B');
    assert.equal(imported.length, 5, '精准模式不返回任何其它项目的对话');

    const recentA = reader.listRecentAntigravitySessionsForProjects(['proj-A'], {
      homeDir: home,
      limit: 50
    });
    assert.deepEqual(recentA.map((s) => s.sessionId).sort(), [...earlySids].sort());
  });

  it('IT-158: 绑定项目精准模式只返回主线对话并过滤 CLI/子对话与 brain 裸文件，includeAllProjects 仍可兜底查全机', () => {
    const home = makeTempHome();
    const nowIso = new Date().toISOString();
    createSummaryDb(path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db'), [
      summaryRow({ sid: 'sid-main', title: '项目 A 主线对话', ts: nowIso, projectId: 'proj-A' }),
      summaryRow({ sid: 'sid-other', title: '项目 B 其它对话', ts: nowIso, projectId: 'proj-B' }),
      summaryRow({
        sid: 'sid-cli',
        title: 'CLI 后台批跑',
        ts: nowIso,
        projectId: 'proj-A',
        source: 'CORTEX_TRAJECTORY_SOURCE_CLI'
      }),
      summaryRow({
        sid: 'sid-sub',
        title: '子对话',
        ts: nowIso,
        projectId: 'proj-A',
        parentId: 'sid-main'
      })
    ]);

    // 仅存在于 brain/transcript.jsonl、DB 无记录的裸文件无法确认 project_id
    const bareSid = 'sid-bare';
    const bareLogDir = path.join(home, '.gemini', 'antigravity', 'brain', bareSid, '.system_generated', 'logs');
    fs.mkdirSync(bareLogDir, { recursive: true });
    fs.writeFileSync(
      path.join(bareLogDir, 'transcript.jsonl'),
      JSON.stringify({ type: 'USER_INPUT', step_index: 0, content: '<USER_REQUEST>\n裸文件对话\n</USER_REQUEST>' }) + '\n',
      'utf8'
    );

    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const strict = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 100,
      boundProjectIds: ['proj-A']
    });
    assert.deepEqual(strict.map((c) => c.sessionId), ['sid-main'], '精准模式只返回绑定项目主线对话');

    const all = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 100,
      boundProjectIds: ['proj-A'],
      includeAllProjects: true
    });
    const allIds = new Set(all.map((c) => c.sessionId));
    assert.ok(allIds.has('sid-main'));
    assert.ok(allIds.has('sid-other'), 'includeAllProjects 应可浏览其它项目的对话');
    assert.ok(allIds.has('sid-bare'), 'includeAllProjects 仍可兜底扫描 brain 裸文件');
    assert.equal(all.find((c) => c.sessionId === 'sid-cli')?.isCliSource, true);
    assert.equal(all.find((c) => c.sessionId === 'sid-sub')?.isSubagent, true);
  });
  it('IT-159: antigravity-cli 数据根与 app_data_dir 判定为 CLI 记录，跨根同 ID 不会绕过过滤或错标', () => {
    const home = makeTempHome();
    const nowIso = new Date().toISOString();
    const ddl =
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", app_data_dir text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");';
    const insert = (opts: {
      sid: string;
      title: string;
      preview?: string;
      source?: string;
      appDataDir?: string;
      projectId?: string;
    }) =>
      `INSERT INTO conversation_summaries VALUES ('${opts.sid}', '${opts.title}', '${opts.preview || ''}', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '${opts.source || ''}', '${opts.appDataDir || ''}', '', '${nowIso}', '${opts.projectId || 'proj-A'}');`;

    const mainDb = path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db');
    fs.mkdirSync(path.dirname(mainDb), { recursive: true });
    execFileSync('sqlite3', [mainDb], {
      input: [
        ddl,
        insert({
          sid: 'sid-desktop',
          title: '桌面主线对话',
          preview: '桌面首句',
          source: '',
          appDataDir: 'antigravity'
        }),
        insert({
          sid: 'sid-cli-both',
          title: 'CLI 同 ID 对话',
          preview: 'CLI 首句',
          source: 'CORTEX_TRAJECTORY_SOURCE_CLI',
          appDataDir: 'antigravity-cli'
        }),
        insert({
          sid: 'sid-empty-title',
          title: '',
          preview: '无标题后台记录',
          source: '',
          appDataDir: 'antigravity'
        })
      ].join('\n'),
      encoding: 'utf8'
    });

    const cliDb = path.join(home, '.gemini', 'antigravity-cli', 'conversation_summaries.db');
    fs.mkdirSync(path.dirname(cliDb), { recursive: true });
    execFileSync('sqlite3', [cliDb], {
      input: [
        ddl,
        // 与主根同 ID，但该根把 source 留空，只能靠 app_data_dir / rootName 识别
        insert({
          sid: 'sid-cli-both',
          title: 'CLI 同 ID 对话',
          preview: 'CLI 首句',
          source: '',
          appDataDir: 'antigravity-cli'
        }),
        // 仅存在于 antigravity-cli 根且 source 为空
        insert({
          sid: 'sid-cli-only',
          title: '仅 CLI 根对话',
          preview: '仅 CLI 根首句',
          source: '',
          appDataDir: 'antigravity-cli'
        }),
        // 连 app_data_dir 也为空时，rootName === 'antigravity-cli' 仍应判定为 CLI
        insert({
          sid: 'sid-cli-root-only',
          title: 'CLI 根空目录字段',
          preview: 'CLI 根空目录首句',
          source: '',
          appDataDir: ''
        })
      ].join('\n'),
      encoding: 'utf8'
    });

    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const strict = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 100,
      boundProjectIds: ['proj-A']
    });
    assert.deepEqual(strict.map((c) => c.sessionId), ['sid-desktop'], '精准模式不得混入任何 CLI 根/CLI 来源/自动背景记录');

    const recent = reader.listRecentAntigravitySessionsForProjects(['proj-A'], {
      homeDir: home,
      limit: 50
    });
    assert.deepEqual(recent.map((s) => s.sessionId), ['sid-desktop'], '左栏推荐同样不得混入 CLI 记录');

    const recentDirect = reader.listRecentAntigravitySessionsForProjects(['proj-A'], {
      homeDir: home,
      limit: 50
    });
    assert.deepEqual(recentDirect.map((s) => s.sessionId), ['sid-desktop']);

    const all = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 100,
      boundProjectIds: ['proj-A'],
      includeAllProjects: true
    });
    const bySid = new Map(all.map((c) => [c.sessionId, c]));
    assert.equal(bySid.get('sid-cli-both')?.isCliSource, true, '跨根同 ID 即使 includeAllProjects 也不得错标为非 CLI');
    assert.equal(bySid.get('sid-cli-only')?.isCliSource, true);
    assert.equal(bySid.get('sid-cli-root-only')?.isCliSource, true);
    assert.equal(bySid.get('sid-empty-title')?.isCliSource, true);
    assert.notEqual(bySid.get('sid-desktop')?.isCliSource, true, '真实桌面对话不应被误判为 CLI');
  });

  it('IT-176: countUnimportedAntigravitySessions 仅统计绑定项目未导入的新活跃主线对话（排除已导入/归档/CLI）', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-agy-unimported-cnt-'));
    const agyDir = path.join(home, '.gemini', 'antigravity');
    fs.mkdirSync(agyDir, { recursive: true });
    const nowIso = new Date().toISOString();
    const ddl = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", app_data_dir text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);'
    ].join('\n');
    const sql = [
      ddl,
      `INSERT INTO conversation_summaries VALUES ('sid-new-1', '新活跃对话1', '首句1', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-A');`,
      `INSERT INTO conversation_summaries VALUES ('sid-new-2', '新活跃对话2', '首句2', 3, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-A');`,
      `INSERT INTO conversation_summaries VALUES ('sid-already', '已导入对话', '首句3', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-A');`,
      `INSERT INTO conversation_summaries VALUES ('sid-arch', '原工具已归档', '首句4', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-A');`,
      `INSERT INTO conversation_summaries VALUES ('sid-cli', 'CLI 记录', '首句5', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', 'CORTEX_TRAJECTORY_SOURCE_CLI', 'antigravity', '', '${nowIso}', 'proj-A');`,
      `INSERT INTO conversation_summaries VALUES ('sid-other-proj', '别的项目对话', '首句6', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-B');`,
      `INSERT INTO conversations_fts VALUES ('sid-new-1', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-new-2', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-already', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-arch', 1);`,
      `INSERT INTO conversations_fts VALUES ('sid-cli', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-other-proj', 0);`
    ].join('\n');
    execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], { input: sql, encoding: 'utf8' });

    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    assert.equal(
      reader.countUnimportedAntigravitySessions({ boundProjectIds: [], existingSessionIds: [], homeDir: home }),
      0,
      '未绑定项目时应返回 0，不得扫全机误报'
    );
    assert.equal(
      reader.countUnimportedAntigravitySessions({
        boundProjectIds: ['proj-A'],
        existingSessionIds: ['agy:sid-already'],
        homeDir: home
      }),
      2,
      '应精确统计 proj-A 下未导入的 2 条新活跃主线对话（排除已导入/归档/CLI/其他项目）'
    );
  });

  it('IT-185: 异步 Antigravity 查询复用 TTL 缓存，liveMeta 并发请求合并 sqlite3 调用', async () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const home = makeTempHome('acp-it185-cache-');
    const nowIso = new Date().toISOString();
    const annDir = path.join(home, '.gemini', 'antigravity', 'annotations');
    fs.mkdirSync(annDir, { recursive: true });
    fs.writeFileSync(path.join(annDir, 'sid-185-cache.pbtxt'), 'title:"缓存验证对话"\n', 'utf8');
    createSummaryDb(path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db'), [
      'CREATE TABLE conversation_parents (conversation_id text, parent_id text);',
      summaryRow({ sid: 'sid-185-cache', title: 'DB旧标题', ts: nowIso, projectId: 'proj-185' }),
      `INSERT INTO conversations_fts VALUES ('sid-185-cache', 0);`
    ]);
    const liveReq = {
      homeDir: home,
      dialogs: [{ dialogId: 'd185_a', sessionId: 'sid-185-cache', aiTool: 'Antigravity', nodes: [] }]
    };
    const syncLive = reader.readSidebarDialogsLiveMeta(liveReq);
    assert.equal(syncLive['d185_a']?.sessionName, '缓存验证对话');
    assert.equal(syncLive['d185_a']?.found, true);

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cpMutable = require('node:child_process') as { execFile: typeof childProcess.execFile };
    const originalExecFile = cpMutable.execFile;
    let execFileCalls = 0;
    cpMutable.execFile = function (...args: unknown[]) {
      execFileCalls += 1;
      return (originalExecFile as unknown as (...a: unknown[]) => unknown).apply(cpMutable, args);
    } as typeof originalExecFile;
    const prevHome = process.env.HOME;
    try {
      const firstAsync = await reader.readSidebarDialogsLiveMetaAsync(liveReq);
      assert.equal(firstAsync['d185_a']?.sessionName, '缓存验证对话');
      assert.equal(firstAsync['d185_a']?.found, true);
      const firstCalls = execFileCalls;
      assert.ok(firstCalls > 0, '首次异步查询应实际拉起异步 sqlite3');
      const secondAsync = await reader.readSidebarDialogsLiveMetaAsync(liveReq);
      assert.deepEqual(secondAsync['d185_a'], firstAsync['d185_a']);
      assert.equal(execFileCalls, firstCalls, 'TTL 缓存命中时不得重复拉起 sqlite3');
      assert.equal(
        await reader.countUnimportedAntigravitySessionsAsync({
          boundProjectIds: ['proj-185'],
          existingSessionIds: ['sid-185-cache'],
          homeDir: home
        }),
        0,
        '异步未导入计数应排除已导入对话'
      );

      // 另一套临时 HOME + 新库：验证 PlannerMessenger 层对同一任务的并发 liveMeta 请求只执行一次查库
      const home2 = makeTempHome('acp-it185-coalesce-');
      createSummaryDb(path.join(home2, '.gemini', 'antigravity', 'conversation_summaries.db'), [
        'CREATE TABLE conversation_parents (conversation_id text, parent_id text);',
        summaryRow({ sid: 'sid-185-live', title: '并发合并验证对话', ts: nowIso, projectId: 'proj-185-coal' }),
        `INSERT INTO conversations_fts VALUES ('sid-185-live', 0);`
      ]);
      const stateFile = path.join(home2, 'state-185.json');
      const task185 = {
        id: 't185',
        title: 'IT-185 并发合并',
        createdAt: Date.now() - 1000,
        updatedAt: Date.now() - 1000,
        dialogs: [{ id: 'd185_live', title: '并发验证对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: 'sid-185-live' }],
        nodes: [],
        unexpectedItems: []
      };
      fs.writeFileSync(stateFile, JSON.stringify({ version: 2, activeTaskId: 't185', tasks: [task185] }, null, 2), 'utf8');
      process.env.HOME = home2;
      const { PlannerStore } = require('../../src/store') as typeof import('../../src/store');
      const { PlannerMessenger } = require('../../src/plannerCore') as typeof import('../../src/plannerCore');
      const store = new PlannerStore(undefined, stateFile);
      const posted: Array<Record<string, unknown>> = [];
      const fakeWv = {
        cspSource: "'self' acp:",
        postMessage(msg: Record<string, unknown>) {
          posted.push(msg);
          return true;
        }
      };
      const host = {
        getGlobalPref() {
          return undefined;
        },
        setGlobalPref() {},
        updateAiJobs() {},
        updateOutlineJobs() {},
        notifyAiJobDone() {},
        showConfirmModal() {
          return undefined;
        },
        clipboardReadText() {
          return '';
        },
        clipboardWriteText() {}
      } as unknown as import('../../src/plannerCore').PlannerHost;
      const messenger = new PlannerMessenger(store, host);
      const beforeConcurrent = execFileCalls;
      await Promise.all([
        messenger.handleMessage(fakeWv, { type: 'requestSidebarLiveMeta', taskId: 't185' } as never),
        messenger.handleMessage(fakeWv, { type: 'requestSidebarLiveMeta', taskId: 't185' } as never)
      ]);
      const concurrentDelta = execFileCalls - beforeConcurrent;
      assert.equal(concurrentDelta, 3, `同一任务的并发 liveMeta 请求应合并为单次查库（父链/摘要/FTS 共 3 次），实得 ${concurrentDelta} 次`);
      const liveMsgs = posted.filter((m) => m.type === 'sidebarLiveMeta');
      assert.equal(liveMsgs.length, 2, '合并后的两个请求都应各自收到结果回包');
      const meta0 = (liveMsgs[0] as { byDialogId?: Record<string, { sessionName?: string }> }).byDialogId;
      const meta1 = (liveMsgs[1] as { byDialogId?: Record<string, { sessionName?: string }> }).byDialogId;
      assert.equal(meta0?.['d185_live']?.sessionName, '并发合并验证对话');
      assert.deepEqual(meta1?.['d185_live'], meta0?.['d185_live']);
      const beforeCached = execFileCalls;
      await messenger.handleMessage(fakeWv, { type: 'requestSidebarLiveMeta', taskId: 't185' } as never);
      assert.equal(execFileCalls, beforeCached, '短时缓存命中后再次刷新不应重复查库');
      store.dispose();
    } finally {
      cpMutable.execFile = originalExecFile;
      if (prevHome === undefined) delete process.env.HOME;
      else process.env.HOME = prevHome;
    }
  });

});
