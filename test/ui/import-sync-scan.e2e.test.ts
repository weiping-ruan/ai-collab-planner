import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  cleanupE2eResources,
  closeInspector,
  firstPlannerWindow,
  launchPlannerApp,
  openSessionOverview,
  setSessionCardExpanded,
  tempDirs,
  waitForCondition,
  waitForPlannerReady,
  waitForTabViewActive,
} from './e2eHelpers';

afterEach(cleanupE2eResources);

describe('Electron 桌面端 Antigravity 导入、扫描绑定与同步 E2E 测试', () => {
  it('IT-085: local session picker shows only bound Antigravity project sessions with sessionName + short ID', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it085-'));
    tempDirs.push(tmpHome);
    const repoBound = path.join(tmpHome, 'workspace', 'bound-repo');
    const repoOther = path.join(tmpHome, 'workspace', 'other-repo');
    fs.mkdirSync(repoBound, { recursive: true });
    fs.mkdirSync(repoOther, { recursive: true });

    const sid1 = 'aa11bb22-0000-4000-8000-000000000001';
    const sid2 = 'cc33dd44-0000-4000-8000-000000000002';
    const sid3 = 'ee55ff66-0000-4000-8000-000000000003';
    const annDir = path.join(tmpHome, '.gemini', 'antigravity', 'annotations');
    fs.mkdirSync(annDir, { recursive: true });
    for (const [sid, repo, sName, firstPrompt] of [
      [sid1, repoBound, '优化搜索栏布局与快捷键', '随便写的第一句指令甲'],
      [sid2, repoOther, '数据库索引迁移脚本', '随便写的第一句指令乙'],
      [sid3, repoBound, '已收录的旧会话标题', '随便写的第一句指令丙']
    ] as const) {
      const logDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs');
      fs.mkdirSync(logDir, { recursive: true });
      fs.writeFileSync(
        path.join(logDir, 'transcript.jsonl'),
        JSON.stringify({ type: 'user', content: `Active Workspaces:\n- ${repo}\n\n${firstPrompt}` }) + '\n',
        'utf8'
      );
      fs.writeFileSync(path.join(annDir, `${sid}.pbtxt`), `title:"${sName}"\n`, 'utf8');
    }
    // Antigravity DB: 运行中 + 轮数用于验证推荐卡片元信息，且不依赖 brain 文件时间
    const nowIso = new Date().toISOString();
    execFileSync('sqlite3', [path.join(tmpHome, '.gemini', 'antigravity', 'conversation_summaries.db')], {
      input: [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
        `INSERT INTO conversation_summaries VALUES ('${sid1}', '优化搜索栏布局与快捷键', '随便写的第一句指令甲', 3, '${nowIso}', '${JSON.stringify([`file://${repoBound}`])}', 'CASCADE_RUN_STATUS_RUNNING', '', '${nowIso}', 'proj-it085');`,
        `INSERT INTO conversation_summaries VALUES ('${sid2}', '数据库索引迁移脚本', '随便写的第一句指令乙', 1, '${nowIso}', '${JSON.stringify([`file://${repoOther}`])}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}', 'proj-other');`,
        `INSERT INTO conversation_summaries VALUES ('${sid3}', '已收录的旧会话标题', '随便写的第一句指令丙', 5, '${nowIso}', '${JSON.stringify([`file://${repoBound}`])}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}', 'proj-it085');`
      ].join('\n'),
      encoding: 'utf8'
    });

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it085',
      tasks: [
        {
          id: 'task_it085',
          title: 'Antigravity 会话名匹配验收',
          firstPrompt: '验收会话名与搜索',
          projectPath: repoBound,
          agyProjectIds: ['proj-it085'],
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_it085_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true },
            { id: 'dlg_it085_existing', title: '', sessionId: sid3, aiTool: 'Antigravity', isNew: false, kind: 'dialog' },
            { id: 'dlg_it085_sess', title: '', sessionId: '', aiTool: '', isNew: false, kind: 'dialog' }
          ],
          nodes: [
            {
              id: 'n_it085_1',
              title: '待绑定需求',
              promptText: '待绑定需求',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_it085_sess',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 5000,
              updatedAt: Date.now() - 5000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seeded, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    await sidebar.locator('.session-group[data-group-key="dlg_it085_sess"] [data-action="setup-group-meta"]').click();
    await sidebar.locator('.session-local-picker [data-action="pick-local-session"]').first().waitFor({ state: 'visible', timeout: 5000 });

    const pickerText = await sidebar.locator('.session-local-picker').innerText();
    assert.ok(pickerText.includes('优化搜索栏布局与快捷键'), 'picker must display Antigravity sessionName');
    assert.ok(pickerText.includes('#aa11bb'), 'picker must display short session ID');
    assert.ok(pickerText.includes('● 运行中'), 'picker must mark a running client session');
    assert.ok(pickerText.includes('3 轮'), 'picker must show user round count');
    assert.ok(pickerText.includes('刚刚'), 'fresh session must render as 刚刚');
    assert.ok(!pickerText.includes('已收录的旧会话标题'), 'already-bound session in current task must be hidden from default list');
    assert.ok(!pickerText.includes('查看其他文件夹'), 'other-folder toggle must never appear');
    assert.ok(!pickerText.includes('数据库索引迁移脚本'), 'other-folder sessions must not appear in bound-dir task');
    assert.equal(await sidebar.locator('#local-session-filter-input').count(), 0, 'local session search box must be removed');

    // 精简设置后：左栏绑定面板不再显示多客户端工具切换标签或输入框
    assert.equal(await sidebar.locator('.session-ai-chip').count(), 0, '不再展示 AI 客户端预设芯片');
    assert.equal(await sidebar.locator('#group-ai-input').count(), 0, '不再展示所属 AI 工具输入框');
    assert.equal(await sidebar.locator('#local-session-list [data-action="pick-local-session"]').count(), 1);

    // Click matched item to bind
    await sidebar.locator('#local-session-list [data-action="pick-local-session"]').first().click();
    await win.waitForTimeout(350);
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const dlg = disk.tasks[0].dialogs.find((d: { id: string }) => d.id === 'dlg_it085_sess');
    assert.equal(dlg?.sessionId, sid1);
    assert.equal(dlg?.aiTool, 'Antigravity');
    assert.deepEqual(errors, []);
  });

  it('IT-088: Session detail renders client live status strip (archive state, last active, unsynced count) and 1-click sync archive', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it088-'));
    tempDirs.push(tmpHome);
    const codexSid = 'codex-live-arch-088';
    const codexArchDir = path.join(tmpHome, '.codex', 'archived_sessions');
    fs.mkdirSync(codexArchDir, { recursive: true });
    const codexLog = path.join(codexArchDir, `rollout-2026-12-04-${codexSid}.jsonl`);
    fs.writeFileSync(
      codexLog,
      [
        JSON.stringify({ type: 'session_meta', payload: { id: codexSid, cwd: tmpHome } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '已收录的旧指令' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '客户端里刚发的新指令' }] } })
      ].join('\n'),
      'utf8'
    );

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it088',
      tasks: [
        {
          id: 'task_it088',
          title: '客户端实时状态验收',
          firstPrompt: '验收实时状态条',
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_it088_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true },
            { id: 'dlg_it088_sess', title: '', sessionId: codexSid, aiTool: 'Codex', logFilePath: codexLog, isNew: false, kind: 'dialog', outlineAppliedAt: Date.now() - 5000, outlineNodeCount: 1 }
          ],
          nodes: [
            {
              id: 'n_it088_1',
              title: '已收录的旧指令',
              promptText: '已收录的旧指令',
              status: 'done',
              dialogMode: 'inherit',
              sessionId: codexSid,
              dialogId: 'dlg_it088_sess',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 5000,
              updatedAt: Date.now() - 5000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seeded, null, 2), 'utf8');

    const mockOutline088 = JSON.stringify({
      summary: '同步归档前重新整理',
      sections: [],
      items: [
        { id: 'n_it088_1', title: '已收录的旧指令', outcomeNote: '已完成', parentId: '' }
      ]
    });
    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutline088,
      ACP_MOCK_OUTLINE_DELAY_MS: '120'
    });

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    await openSessionOverview(win, sidebar, 'dlg_it088_sess');
    await waitForTabViewActive(win, 'dialog', 5000);
    await waitForPlannerReady(win);

    const dialogFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dialogFrame, 'dialog overview frame should exist');

    const liveStrip = dialogFrame.locator('#dlg-client-live-strip');
    await liveStrip.locator('.dlg-live-pill.is-archived').waitFor({ state: 'visible', timeout: 5000 });
    const stripText = await liveStrip.innerText();
    assert.ok(stripText.includes('活跃'), 'live strip must show relative active time');
    assert.ok(stripText.includes('客户端已归档'), 'live strip must show client archive badge');
    assert.ok(stripText.includes('有 1 轮新指令未补录'), 'live strip must show unsynced prompt count');
    const ovBadge = (await dialogFrame.locator('#dlg-subline-status').innerText()).trim();
    assert.equal(ovBadge, '未整理 · 整理后新增 1 轮', 'unsynced new turn must mark overview badge as unorganized');

    // IT-171: 因为原对话存在 1 轮未补录新指令，点「同步归档此处」必须先拦截提示重新整理，确认后自动补录、重新整理并归档
    await liveStrip.locator('[data-action="sync-archive-from-client"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await win.locator('#confirm-msg').innerText()).includes('整理后原对话又新增了 1 轮需求指令'));
    await win.locator('#confirm-actions .btn-primary', { hasText: '立即整理并归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForCondition(
      win,
      () => {
        const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
        const dlg = disk.tasks[0].dialogs.find((d: { id: string }) => d.id === 'dlg_it088_sess');
        const nodes = (disk.tasks[0].nodes || []).filter((n: { dialogId: string }) => n.dialogId === 'dlg_it088_sess');
        return Boolean(
          nodes.length === 2 &&
          nodes.some((n: { promptText?: string }) => n.promptText === '客户端里刚发的新指令') &&
          dlg?.archived === undefined &&
          dlg?.outlineNodeCount === 1
        );
      },
      10000,
      '1-click sync archive should backfill the missing turn and cancel auto-archive when AI omits the new node'
    );
    assert.deepEqual(errors, []);
  });

  it('IT-110: searches, filters, multi-selects and imports local Antigravity sessions with auto-filled metadata & prompts', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it110-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const projAlpha = path.join(tmpHome, 'work', 'proj-alpha');
    const projOther = path.join(tmpHome, 'work', 'proj-other');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const agyAnnDir = path.join(agyDir, 'annotations');
    const agyBrainDir = path.join(agyDir, 'brain');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(projAlpha, { recursive: true });
    fs.mkdirSync(projOther, { recursive: true });
    fs.mkdirSync(agyAnnDir, { recursive: true });
    fs.mkdirSync(agyBrainDir, { recursive: true });

    const sidAlphaA = 'aaaa1111-1111-4111-8111-111111111111';
    const sidAlphaB = 'bbbb2222-2222-4222-8222-222222222222';
    const sidExisting = 'cccc3333-3333-4333-8333-333333333333';
    const sidOther = 'dddd4444-4444-4444-8444-444444444444';
    const sidArchived = 'eeee5555-5555-4555-8555-555555555555';
    const sidSubagent = 'ffff6666-6666-4666-8666-666666666666';

    // Transcript for sidAlphaA (2 user prompts)
    const logDirA = path.join(agyBrainDir, sidAlphaA, '.system_generated', 'logs');
    fs.mkdirSync(logDirA, { recursive: true });
    fs.writeFileSync(
      path.join(logDirA, 'transcript.jsonl'),
      [
        JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: '帮我排查登录 token 过期问题', created_at: '2026-12-05T08:00:00Z' }),
        JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '我来检查登录刷新逻辑。' }),
        JSON.stringify({ step_index: 2, type: 'USER_INPUT', content: '顺便加一下自动刷新兜底', created_at: '2026-12-05T08:05:00Z' })
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(path.join(agyAnnDir, `${sidAlphaA}.pbtxt`), 'title: "登录鉴权优化"\n', 'utf8');

    // SQLite conversation_summaries.db fixture
    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const alphaUri = JSON.stringify([`file://${projAlpha}`]);
    const otherUri = JSON.stringify([`file://${projOther}`]);
    const nowIso = new Date().toISOString();
    const olderIso = new Date(Date.now() - 3600_000).toISOString();
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer, project text);',
      `INSERT INTO conversation_summaries VALUES ('${sidAlphaA}', 'DB旧名应被pbtxt覆盖', '帮我排查登录 token 过期问题', 4, '${nowIso}', '${alphaUri}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}', 'proj-alpha');`,
      `INSERT INTO conversation_summaries VALUES ('${sidAlphaB}', '接口限流排查', '限流阈值调整', 6, '${olderIso}', '${alphaUri}', 'CASCADE_RUN_STATUS_IDLE', '', '${olderIso}', 'proj-alpha');`,
      `INSERT INTO conversation_summaries VALUES ('${sidExisting}', '已在主题里的对话', '已有内容', 3, '${olderIso}', '${alphaUri}', 'CASCADE_RUN_STATUS_IDLE', '', '${olderIso}', 'proj-alpha');`,
      `INSERT INTO conversation_summaries VALUES ('${sidOther}', '其他仓库重构', 'unrelated repo work', 5, '${nowIso}', '${otherUri}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}', 'proj-other');`,
      `INSERT INTO conversation_summaries VALUES ('${sidArchived}', '旧版已归档会话', 'old archived item', 2, '${olderIso}', '${alphaUri}', 'CASCADE_RUN_STATUS_IDLE', '', '${olderIso}', 'proj-alpha');`,
      `INSERT INTO conversation_summaries VALUES ('${sidSubagent}', '后台子任务', 'subagent', 1, '${nowIso}', '${alphaUri}', 'CASCADE_RUN_STATUS_IDLE', '${sidAlphaA}', '${nowIso}', 'proj-alpha');`,
      `INSERT INTO conversations_fts VALUES ('${sidArchived}', 1, '');`,
      `INSERT INTO conversations_fts VALUES ('${sidAlphaB}', 0, '');`,
      `INSERT INTO conversations_fts VALUES ('${sidAlphaB}', 0, 'Alpha稳定性项目');`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const seeded = {
      version: 2,
      activeTaskId: 'task_it110',
      tasks: [
        {
          id: 'task_it110',
          title: 'Alpha 服务稳定性',
          firstPrompt: '导入 Antigravity Session',
          projectPath: projAlpha,
          projectLinks: [{ id: 'proj_1', title: 'Alpha 主库', path: projAlpha }],
          agyProjectIds: ['proj-alpha'],
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_110_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true },
            { id: 'dlg_110_existing', title: '已在主题里的对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidExisting }
          ],
          nodes: [
            {
              id: 'n_110_existing',
              title: '已有记录条目',
              promptText: '已有内容',
              status: 'done',
              dialogMode: 'inherit',
              sessionId: sidExisting,
              dialogId: 'dlg_110_existing',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 5000,
              updatedAt: Date.now() - 5000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seeded, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`win: ${err.message}`));

    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    const importBtn = sidebar.locator('[data-action="import-agy-sessions"]');
    await importBtn.waitFor({ state: 'visible', timeout: 5000 });
    await importBtn.click();

    const modal = win.locator('#modal-agy-import');
    await modal.waitFor({ state: 'visible', timeout: 5000 });

    // Default scope: strict bound project, includeArchived OFF -> shows sidAlphaA, sidAlphaB (2 visible rows), omits sidExisting, sidOther, sidArchived, sidSubagent
    const rows = win.locator('#agy-import-list .agy-import-row');
    await rows.first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await rows.count(), 2, 'default scope should show only unimported active top-level sessions for bound Antigravity project');
    assert.equal(await win.locator('#agy-import-counter').innerText(), '已选 0/2');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidExisting}"]`).count(), 0, 'already imported session should not be displayed in import modal');
    assert.ok((await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidAlphaA}"]`).innerText()).includes('登录鉴权优化'), 'pbtxt session title should take priority');
    assert.equal(await win.locator('#agy-import-bound-cb').count(), 0, '旧「只看已绑定项目」复选框应已移除');
    assert.equal(await win.locator('#agy-import-hide-cli-cb').count(), 0, '旧「隐藏 CLI/后台批跑」复选框应已移除');
    assert.equal(await win.locator('#agy-import-toolbar input[type="checkbox"]').count(), 1, '工具栏仅保留「包含已归档」一个勾选项');
    assert.ok((await win.locator('#agy-import-scope-text').innerText()).includes('已绑定项目：'), '应显示当前绑定项目作用域');
    assert.equal(await win.locator('#agy-import-scope-switch').innerText(), '切换项目');

    // 「包含已归档」ON -> sidArchived appears
    await win.locator('#agy-import-archived-cb').check();
    await win.waitForTimeout(100);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidArchived}"]`).count(), 1, 'checking archived should reveal client-archived session');
    await win.locator('#agy-import-archived-cb').uncheck();
    await win.waitForTimeout(100);

    // Search by Session ID (supports partial UUID)
    const searchInput = win.locator('#agy-import-search');
    await searchInput.fill('bbbb2222');
    await win.waitForTimeout(100);
    assert.equal(await rows.count(), 1, 'search by Session ID should filter to sidAlphaB');
    assert.ok((await rows.first().innerText()).includes('接口限流排查'));

    // Search by Session Name (IME composition guarded)
    await searchInput.fill('登录鉴权');
    await win.waitForTimeout(100);
    assert.equal(await rows.count(), 1, 'search by Session name should filter to sidAlphaA');

    // 单项目绑定视图下，列表行副行不再重复显示每条都一样的项目名，但 tooltip 保留项目信息并支持按项目名搜索
    await searchInput.fill('');
    await win.waitForTimeout(100);
    const rowB = win.locator(`#agy-import-list .agy-import-row[data-sid="${sidAlphaB}"]`);
    const rowBText = await rowB.innerText();
    assert.ok(!rowBText.includes('Alpha稳定性项目'), 'single-bound-project rows should not repeat project name in meta line');
    assert.ok(!rowBText.includes('proj-alpha'), 'meta line should no longer show the workspace folder name');
    const rowBMetaText = await rowB.locator('.agy-import-meta-line').allInnerTexts();
    assert.equal(rowBMetaText.join(' ').includes('Alpha稳定性项目'), false, 'meta line should omit duplicate project name');
    assert.ok(((await rowB.getAttribute('title')) || '').includes('项目：Alpha稳定性项目'), 'tooltip should include project name');
    await searchInput.fill('稳定性项目');
    await win.waitForTimeout(100);
    assert.equal(await rows.count(), 1, 'search by project name should filter to sidAlphaB');
    assert.ok((await rows.first().innerText()).includes('接口限流排查'));

    // Clear search and select all selectable rows (sidAlphaA & sidAlphaB) -> 2 selected
    await win.locator('#agy-import-search-clear').click();
    await win.waitForTimeout(100);
    await win.locator('#agy-import-select-all').click();
    await win.waitForTimeout(100);
    assert.equal(await win.locator('#agy-import-ok').innerText(), '✓ 导入选中 (2)');

    // Confirm import -> creates 2 Sessions in sidebar with auto-filled title, aiTool, sessionId, logFilePath & prompts
    await win.locator('#agy-import-ok').click();
    await modal.waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(350);

    const importedHeadsText = await sidebar.locator('.session-head').allInnerTexts();
    assert.ok(importedHeadsText.some((t) => t.includes('登录鉴权优化')), 'sidebar should display imported Session A title');
    assert.ok(importedHeadsText.some((t) => t.includes('接口限流排查')), 'sidebar should display imported Session B title');

    // Expand "登录鉴权优化" if needed and verify auto-imported prompts from transcript.jsonl
    const grpA = sidebar.locator('.session-group', { hasText: '登录鉴权优化' }).first();
    await setSessionCardExpanded(sidebar, grpA, true);
    const stepTexts = await sidebar.locator('.step-row').allInnerTexts();
    assert.ok(stepTexts.some((t) => t.includes('排查登录') || t.includes('token')), 'imported Session A should include prompt 1 from transcript');
    assert.ok(stepTexts.some((t) => t.includes('自动刷新')), 'imported Session A should include prompt 2 from transcript');

    // Open Dialog Overview for "登录鉴权优化" and verify auto-filled Antigravity tool, Session ID & logFilePath
    const headA = sidebar.locator('.session-head', { hasText: '登录鉴权优化' }).first();
    await openSessionOverview(win, sidebar, headA, { force: true });
    await win.waitForTimeout(300);
    const dialogFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dialogFrame, 'dialog overview frame should open');
    assert.equal(await dialogFrame.locator('#dlg-ai-input').count(), 0, '对话总览不再显示所属 AI 工具配置行');
    assert.equal(await dialogFrame.locator('#dlg-sid-input').inputValue(), sidAlphaA);
    assert.ok((await dialogFrame.locator('#dlg-logpath-input').inputValue()).includes(sidAlphaA), 'logFilePath should be auto-filled');
    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await closeInspector(win, sidebar);
    }

    // Re-open import modal -> sidAlphaA & sidAlphaB are now imported and no longer displayed
    await importBtn.click();
    await modal.waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-import-list .agy-import-empty').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidAlphaA}"]`).count(), 0);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidAlphaB}"]`).count(), 0);
    assert.equal(await win.locator('#agy-import-select-all').isDisabled(), true);
    assert.equal(await win.locator('#agy-import-counter').innerText(), '已选 0/0');
    await win.locator('#agy-import-cancel').click();
    await modal.waitFor({ state: 'hidden', timeout: 5000 });

    // 回归：窗口很矮时，弹窗不能超出窗口，底部按钮必须始终看得到，列表自己滚动
    await importBtn.click();
    await modal.waitFor({ state: 'visible', timeout: 5000 });
    await win.evaluate(() => {
      // 塞入大量假行，保证列表一定比可用高度更长
      const list = document.getElementById('agy-import-list');
      if (list) {
        for (let i = 0; i < 40; i++) {
          const row = document.createElement('div');
          row.className = 'agy-import-row';
          row.textContent = `压测行 ${i}`;
          list.appendChild(row);
        }
      }
    });
    await win.setViewportSize({ width: 900, height: 440 });
    await win.waitForTimeout(200);
    const fit = await win.evaluate(() => {
      const vh = window.innerHeight;
      const ok = document.getElementById('agy-import-ok')!.getBoundingClientRect();
      const cancel = document.getElementById('agy-import-cancel')!.getBoundingClientRect();
      const list = document.getElementById('agy-import-list')!;
      const card = document.querySelector('#modal-agy-import .modal-card')!.getBoundingClientRect();
      return {
        vh,
        okBottom: ok.bottom,
        cancelBottom: cancel.bottom,
        cardBottom: card.bottom,
        listScrollable: list.scrollHeight > list.clientHeight,
      };
    });
    assert.ok(fit.okBottom <= fit.vh + 0.5, `import ok button should stay inside short window (bottom=${fit.okBottom}, vh=${fit.vh})`);
    assert.ok(fit.cancelBottom <= fit.vh + 0.5, 'cancel button should stay inside short window');
    assert.ok(fit.cardBottom <= fit.vh + 0.5, 'modal card should not exceed window height');
    assert.ok(fit.listScrollable, 'session list should scroll inside the modal when window is short');
    await win.setViewportSize({ width: 1200, height: 800 });
    await win.locator('#agy-import-cancel').click();
    await modal.waitFor({ state: 'hidden', timeout: 5000 });

    assert.deepEqual(errors, []);
  });

  it('IT-119: 1-click batch-archives active sidebar Sessions already archived in Antigravity client', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it119-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });

    const sidArch1 = 'aaaa1111-1111-4111-8111-111111111111';
    const sidArch2 = 'bbbb2222-2222-4222-8222-222222222222';
    const sidLive = 'cccc3333-3333-4333-8333-333333333333';
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidArch1}', '客户端已归档对话1', '', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidArch2}', '客户端已归档对话2', '', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidLive}', '仍在进行的活跃对话', '', 3, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversations_fts VALUES ('${sidArch1}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidArch2}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidLive}', 0);`,
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const seed = {
      version: 2,
      activeTaskId: 'task_119',
      tasks: [
        {
          id: 'task_119',
          title: '客户端已归档批量收起测试',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_arch_1', title: '客户端已归档一（未全点完）', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidArch1, outlineAppliedAt: now - 5000, outlineNodeCount: 1 },
            { id: 'dlg_arch_2', title: '客户端已归档二', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidArch2, outlineAppliedAt: now - 5000, outlineNodeCount: 1 },
            { id: 'dlg_live_3', title: '仍在客户端活跃的对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidLive },
          ],
          nodes: [
            {
              id: 'n119_1',
              title: '未标记完成的遗留项',
              promptText: '测试项一',
              status: 'todo',
              dialogId: 'dlg_arch_1',
              sessionId: sidArch1,
              parentId: '',
              growthKind: 'main',
              updatedAt: now - 3600_000,
            },
            {
              id: 'n119_2',
              title: '已完成归档项',
              promptText: '测试项二',
              status: 'done',
              dialogId: 'dlg_arch_2',
              sessionId: sidArch2,
              parentId: '',
              growthKind: 'main',
              updatedAt: now - 7200_000,
            },
            {
              id: 'n119_3',
              title: '仍在进行中的主线需求',
              promptText: '测试项三',
              status: 'todo',
              dialogId: 'dlg_live_3',
              sessionId: sidLive,
              parentId: '',
              growthKind: 'main',
              updatedAt: now,
            },
          ],
          unexpectedItems: [],
          updatedAt: now,
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    // 1. Wait for async sidebarLiveMeta to reveal the 1-click client-archived button (count = 2)
    const batchClientBtn = sidebar.locator('button[data-action="archive-client-archived"]');
    await batchClientBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await batchClientBtn.innerText()).includes('原工具已归档') && (await batchClientBtn.innerText()).includes('2'));

    // 2. Right-click context menu also offers the shortcut item
    await sidebar.locator('.session-head[data-group-key="dlg_live_3"]').click({ button: 'right' });
    const ctxItem = sidebar.locator('button[data-ctx-action="group-archive-client-archived"]');
    await ctxItem.waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));

    // 3. Click the 1-click button -> both client-archived sessions archive into the 已归档 tab; live session remains active
    await batchClientBtn.click();
    await batchClientBtn.waitFor({ state: 'hidden', timeout: 3000 });

    assert.equal(await sidebar.locator('.session-group:not(.is-archived)[data-group-key="dlg_arch_1"]').count(), 0);
    assert.equal(await sidebar.locator('.session-group:not(.is-archived)[data-group-key="dlg_arch_2"]').count(), 0);
    assert.equal(await sidebar.locator('.session-group:not(.is-archived)[data-group-key="dlg_live_3"]').count(), 1);
    assert.equal((await sidebar.locator('#filter-cnt-archived').innerText()).trim(), '2');

    assert.deepEqual(errors, []);
  });

  it('IT-124: blocks duplicate Session ID across tasks in Antigravity import, sidebar inline/picker, and Session overview', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-uniq-sid-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const repoDir = path.join(tmpHome, 'repo-uniq');
    fs.mkdirSync(repoDir, { recursive: true });

    const sidOwnedInTaskA = '11111111-1111-4111-8111-111111111111';
    const sidFresh = '22222222-2222-4222-8222-222222222222';
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const agyBase = path.join(agyDir, 'brain');
    for (const [sid, title, prompt] of [
      [sidOwnedInTaskA, '已在主题A的会话', '主题A正在用的对话指令'],
      [sidFresh, '未被占用的新会话', '尚未导入的新对话指令']
    ]) {
      const logDir = path.join(agyBase, sid, '.system_generated', 'logs');
      fs.mkdirSync(logDir, { recursive: true });
      fs.writeFileSync(
        path.join(logDir, 'transcript.jsonl'),
        [
          JSON.stringify({ type: 'USER_INPUT', step_index: 1, created_at: '2026-12-07T08:00:00Z', content: `<USER_REQUEST>\n${prompt}\n</USER_REQUEST>` }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: `已处理：${prompt}` })
        ].join('\n'),
        'utf8'
      );
      const annDir = path.join(agyDir, 'annotations');
      fs.mkdirSync(annDir, { recursive: true });
      fs.writeFileSync(path.join(annDir, `${sid}.pbtxt`), `title: "${title}"\n`, 'utf8');
    }
    const nowIso = new Date().toISOString();
    const repoUriJson = JSON.stringify([`file://${repoDir}`]);
    execFileSync(
      'sqlite3',
      [path.join(agyDir, 'conversation_summaries.db')],
      {
        input: [
          'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
          'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
          `INSERT INTO conversation_summaries VALUES ('${sidOwnedInTaskA}', '已在主题A的会话', '主题A正在用的对话指令', 2, '${nowIso}', '${repoUriJson}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}', 'proj-uniq');`,
          `INSERT INTO conversation_summaries VALUES ('${sidFresh}', '未被占用的新会话', '尚未导入的新对话指令', 2, '${nowIso}', '${repoUriJson}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}', 'proj-uniq');`
        ].join('\n'),
        encoding: 'utf8'
      }
    );

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_b',
      tasks: [
        {
          id: 'task_a',
          title: '已有归属主题A',
          projectPath: repoDir,
          rootSessionId: sidOwnedInTaskA,
          firstPrompt: '主题A指令',
          dialogs: [
            { id: 'dlg_a_1', title: '主题A主对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidOwnedInTaskA }
          ],
          nodes: [
            {
              id: 'n_a_1',
              title: '主题A指令',
              growthKind: 'main',
              status: 'done',
              promptText: '主题A指令',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_a_1',
              dialogMode: 'inherit',
              sessionId: sidOwnedInTaskA,
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: now - 5000
            }
          ],
          unexpectedItems: [],
          updatedAt: now - 5000
        },
        {
          id: 'task_b',
          title: '目标测试主题B',
          projectPath: repoDir,
          agyProjectIds: ['proj-uniq'],
          rootSessionId: '',
          firstPrompt: '待绑定的会话指令',
          dialogs: [
            { id: 'dlg_b_pool', title: '待办池', kind: 'topic', sessionId: '' },
            { id: 'dlg_b_unbound', title: '空会话格子', kind: 'dialog', aiTool: 'Antigravity', sessionId: '' }
          ],
          nodes: [
            {
              id: 'n_b_1',
              title: '待绑定的会话指令',
              growthKind: 'main',
              status: 'draft',
              promptText: '待绑定的会话指令',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_b_unbound',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: now - 1000
            }
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    // 1. Antigravity import modal in Task B omits Task A's already-managed session from selectable list
    await sidebar.locator('[data-action="import-agy-sessions"]').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'visible', timeout: 5000 });
    const freshImportRow = win.locator(`#agy-import-list .agy-import-row[data-sid="${sidFresh}"]`);
    await freshImportRow.waitFor({ state: 'visible', timeout: 3000 });
    const dupImportRow = win.locator(`#agy-import-list .agy-import-row[data-sid="${sidOwnedInTaskA}"]`);
    assert.equal(await dupImportRow.count(), 0, 'session already owned by Task A must not be displayed in Task B import modal');
    assert.equal(await freshImportRow.locator('input[type="checkbox"]').count(), 1);
    assert.equal(await win.locator('#agy-import-counter').innerText(), '已选 0/1');
    await win.locator('#agy-import-cancel').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'hidden', timeout: 3000 });

    // 2. Sidebar inline Session ID edit blocks binding sidOwnedInTaskA onto dlg_b_unbound
    await sidebar.locator('.session-head[data-group-key="dlg_b_unbound"] [data-action="setup-group-meta"]').click();
    const groupSidInput = sidebar.locator('#group-sid-input');
    await groupSidInput.waitFor({ state: 'visible', timeout: 3000 });
    await groupSidInput.fill(sidOwnedInTaskA);
    await groupSidInput.press('Enter');
    await win.waitForTimeout(300);

    let disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    let dlgB = disk.tasks.find((t: { id: string }) => t.id === 'task_b')?.dialogs.find((d: { id: string }) => d.id === 'dlg_b_unbound');
    assert.equal(dlgB?.sessionId, '', 'sidebar manual edit must reject duplicate Session ID from Task A');

    // 3. Sidebar local session picker hides the session already owned by Task A from recommendations
    await sidebar.locator('.session-head[data-group-key="dlg_b_unbound"] [data-action="setup-group-meta"]').click();
    await sidebar.locator('#local-session-picker').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(
      await sidebar.locator(`#local-session-list .session-local-item[data-sid="${sidOwnedInTaskA}"]`).count(),
      0,
      'session already bound to another task must be hidden from recommendations'
    );
    await sidebar.locator(`#local-session-list .session-local-item[data-sid="${sidFresh}"]`).waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('#group-sid-input').press('Escape');

    // 4. Session detail overview (#dlg-sid-input) warns inline & reverts duplicate Session ID on blur
    await openSessionOverview(win, sidebar, 'dlg_b_unbound');
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(250);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    const dlgSidInput = dlgFrame.locator('#dlg-sid-input');
    await dlgSidInput.fill(sidOwnedInTaskA);
    await dlgFrame.locator('#dlg-sid-dup-hint').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await dlgFrame.locator('#dlg-sid-dup-hint').innerText()).includes('已有归属主题A'));
    await dlgSidInput.blur();
    await win.waitForTimeout(250);
    assert.equal(await dlgSidInput.inputValue(), '', 'blurring duplicate Session ID in overview must revert input');

    disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    dlgB = disk.tasks.find((t: { id: string }) => t.id === 'task_b')?.dialogs.find((d: { id: string }) => d.id === 'dlg_b_unbound');
    assert.equal(dlgB?.sessionId, '', 'disk state must remain free of duplicate Session ID');

    assert.deepEqual(errors, []);
  });

  it('IT-127: import modal never lists Antigravity side-question (sidechat) sessions, while an already imported one keeps archive inheritance and gets a 侧边对话 tag', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it123-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const annDir = path.join(agyDir, 'annotations');
    const brainDir = path.join(agyDir, 'brain');
    const projDir = path.join(tmpHome, 'proj-123');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(annDir, { recursive: true });
    fs.mkdirSync(projDir, { recursive: true });

    const sidParent = 'aaaa1230-1111-4111-8111-111111111111';
    const sidChildSq = 'bbbb1230-2222-4222-8222-222222222222';
    const childLogDir = path.join(brainDir, sidChildSq, '.system_generated', 'logs');
    fs.mkdirSync(childLogDir, { recursive: true });
    fs.writeFileSync(
      path.join(childLogDir, 'transcript.jsonl'),
      JSON.stringify({ type: 'USER_INPUT', step_index: 0, timestamp: '2026-12-01T10:00:00Z', content: '对了，分了2个角色能配合吗' }) + '\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(annDir, `${sidParent}.pbtxt`),
      `title:"主对话已归档" archived:true side_question_cascade_ids:"${sidChildSq}" side_question_titles:{key:"${sidChildSq}" value:"AI的角色协作与限制"}\n`,
      'utf8'
    );

    const nowIso = new Date().toISOString();
    const wsJson = JSON.stringify([`file://${projDir}`]).replace(/'/g, "''");
    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      'CREATE TABLE conversation_parents (conversation_id text PRIMARY KEY, parent_id text NOT NULL);',
      `INSERT INTO conversation_summaries VALUES ('${sidParent}', '主对话已归档', 'parent', 2, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-123');`,
      `INSERT INTO conversations_fts VALUES ('${sidParent}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidChildSq}', 0);`,
      `INSERT INTO conversation_parents VALUES ('${sidChildSq}', '${sidParent}');`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const seed = {
      version: 2,
      activeTaskId: 'task_123',
      tasks: [
        {
          id: 'task_123',
          title: '子提问归档识别验证',
          firstPrompt: '测试',
          projectPath: projDir,
          projectLinks: [{ id: 'p1', title: '主工程', path: projDir }],
          agyProjectIds: ['proj-123'],
          dialogs: [
            { id: 'dlg_sq_123', title: 'AI的角色协作与限制', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidChildSq, outlineAppliedAt: Date.now() - 5000, outlineNodeCount: 1 }
          ],
          nodes: [
            {
              id: 'n_sq_123',
              title: '侧边提问条目',
              promptText: '对了，分了2个角色能配合吗',
              status: 'done',
              dialogMode: 'inherit',
              sessionId: sidChildSq,
              dialogId: 'dlg_sq_123',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 5000,
              updatedAt: Date.now() - 5000
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    // 1. 导入弹窗：侧边对话不是管理对象，默认、勾选已归档、按 ID 搜索三种情况下都不出现；主对话正常出现
    await sidebar.locator('[data-action="import-agy-sessions"]').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'visible', timeout: 5000 });
    const sideRowSel = `#agy-import-list .agy-import-row[data-sid="${sidChildSq}"]`;
    await win.locator('#agy-import-archived-cb').check();
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidParent}"]`).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator(sideRowSel).count(), 0, 'side-question must not be listed even with 包含已归档');
    await win.locator('#agy-import-search').fill(sidChildSq.slice(0, 8));
    await win.waitForTimeout(150);
    assert.equal(await win.locator(sideRowSel).count(), 0, 'side-question must not be searchable by Session ID');
    await win.locator('#agy-import-search-clear').click();
    await win.waitForTimeout(150);
    await win.locator('#agy-import-select-all').click();
    assert.equal(await win.locator('#agy-import-ok').innerText(), '✓ 导入选中 (1)');
    await win.locator('#agy-import-cancel').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'hidden', timeout: 5000 });

    // 2. 已导入过的侧边对话：左栏仍能识别「客户端已归档」（收起态副行右侧显示最高优状态），悬停浮层同时说明「客户端已归档」与「侧边对话」
    const batchClientBtn = sidebar.locator('button[data-action="archive-client-archived"]');
    await batchClientBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await batchClientBtn.innerText()).includes('原工具已归档') && (await batchClientBtn.innerText()).includes('1'));
    const importedHeadToggle = sidebar.locator('.session-group:not(.is-topic)', { hasText: 'AI的角色协作与限制' }).locator('.session-toggle');
    await importedHeadToggle.waitFor({ state: 'visible', timeout: 5000 });
    if (await sidebar.locator('.session-group:not(.is-topic).is-collapsed').count() === 0) {
      await importedHeadToggle.click();
    }
    const archTag = sidebar.locator('.session-group:not(.is-topic) .session-collapsed-preview-status .session-client-arch-pill');
    await archTag.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await archTag.innerText()).trim(), '原工具已归档');

    const hoverTip = await importedHeadToggle.getAttribute('data-hover-tip');
    assert.ok(hoverTip && hoverTip.includes('客户端已归档'), 'sidebar session hover tip must show 客户端已归档');
    assert.ok(hoverTip && hoverTip.includes('侧边对话'), 'sidebar session hover tip must mention 侧边对话');

    assert.deepEqual(errors, []);
  });

  it('IT-128: Antigravity import modal permanently hides agy CLI and headless workflow worker records without legacy toggle', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it128-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const projDir = path.join(tmpHome, 'proj-128');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });
    fs.mkdirSync(projDir, { recursive: true });

    const sidDesktop = 'aaaa1280-1111-4111-8111-111111111111';
    const sidCli = 'bbbb1280-2222-4222-8222-222222222222';
    const sidWorkflowWorker = 'cccc1280-3333-4333-8333-333333333333';
    const nowIso = new Date().toISOString();
    const wsJson = JSON.stringify([`file://${projDir}`]).replace(/'/g, "''");
    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidDesktop}', '桌面端常规对话', '正常讨论界面改版', 4, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-128');`,
      `INSERT INTO conversation_summaries VALUES ('${sidCli}', '', '你是一个「对话体检快筛员」批跑任务', 2, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', 'CORTEX_TRAJECTORY_SOURCE_CLI', '', '${nowIso}', 'proj-128');`,
      `INSERT INTO conversation_summaries VALUES ('${sidWorkflowWorker}', '', 'Analyze batch #3 of user-AI interaction digests', 3, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-128');`,
      `INSERT INTO conversations_fts VALUES ('${sidDesktop}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidCli}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidWorkflowWorker}', 0);`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const seed = {
      version: 2,
      activeTaskId: 'task_128',
      tasks: [
        {
          id: 'task_128',
          title: 'CLI 过滤验证',
          firstPrompt: '测试',
          projectPath: projDir,
          projectLinks: [{ id: 'p1', title: '主工程', path: projDir }],
          agyProjectIds: ['proj-128'],
          dialogs: [],
          nodes: [],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    await sidebar.locator('[data-action="import-agy-sessions"]').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'visible', timeout: 5000 });

    assert.equal(await win.locator('#agy-import-hide-cli-cb').count(), 0, '旧「隐藏 CLI/后台批跑」复选框应已移除');
    assert.equal(await win.locator('#agy-import-toolbar input[type="checkbox"]').count(), 1, '工具栏仅保留「包含已归档」一个勾选项');

    const cliRow = win.locator(`#agy-import-list .agy-import-row[data-sid="${sidCli}"]`);
    const workerRow = win.locator(`#agy-import-list .agy-import-row[data-sid="${sidWorkflowWorker}"]`);
    const desktopRow = win.locator(`#agy-import-list .agy-import-row[data-sid="${sidDesktop}"]`);
    await desktopRow.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await cliRow.count(), 0, 'CLI/background records must stay hidden by default');
    assert.equal(await workerRow.count(), 0, 'headless workflow worker records must stay hidden by default');

    // 勾选「包含已归档」也不能把 CLI/后台记录放出来
    await win.locator('#agy-import-archived-cb').check();
    await win.waitForTimeout(120);
    assert.equal(await cliRow.count(), 0);
    assert.equal(await workerRow.count(), 0);

    // Reopening the modal keeps the default filtering behavior
    await win.locator('#agy-import-close').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'hidden', timeout: 3000 });
    await sidebar.locator('[data-action="import-agy-sessions"]').click();
    await win.locator('#modal-agy-import').waitFor({ state: 'visible', timeout: 5000 });
    await desktopRow.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await cliRow.count(), 0);
    assert.equal(await workerRow.count(), 0);

    assert.deepEqual(errors, []);
  });

  it('IT-130 supports batch prompt sync from logs and 2-slot queued AI auto-outline with sequential preview chaining', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it130-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const claudeProjDir = path.join(tmpHome, '.claude', 'projects', '-tmp-demo-batch');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(claudeProjDir, { recursive: true });

    const sids = ['13000001-0000-4000-8000-000000000001', '13000002-0000-4000-8000-000000000002', '13000003-0000-4000-8000-000000000003'];
    const makeClaudeLog = (sid: string, prompts: string[]) => {
      const lines: string[] = [];
      let prevUuid = '';
      prompts.forEach((p, idx) => {
        const uId = `u-${sid}-${idx}`;
        const aId = `a-${sid}-${idx}`;
        lines.push(
          JSON.stringify({
            type: 'user',
            uuid: uId,
            parentUuid: prevUuid || null,
            sessionId: sid,
            cwd: '/tmp/demo-batch',
            timestamp: `2026-12-11T02:0${idx}:00.000Z`,
            message: { role: 'user', content: p }
          })
        );
        lines.push(
          JSON.stringify({
            type: 'assistant',
            uuid: aId,
            parentUuid: uId,
            sessionId: sid,
            cwd: '/tmp/demo-batch',
            timestamp: `2026-12-11T02:0${idx}:10.000Z`,
            message: { role: 'assistant', content: [{ type: 'text', text: `已完成：${p.slice(0, 18)}` }] }
          })
        );
        prevUuid = aId;
      });
      const logPath = path.join(claudeProjDir, `${sid}.jsonl`);
      fs.writeFileSync(logPath, `${lines.join('\n')}\n`, 'utf8');
      return logPath;
    };

    const log1 = makeClaudeLog(sids[0], ['先梳理顶部导航栏的层级样式并修复折行', '补充窄栏响应式的字体换行规则避免按钮裁切']);
    const log2 = makeClaudeLog(sids[1], ['排查左侧目录树搜索过滤不生效的问题', '顺便优化清空搜索框后的焦点恢复体验']);
    const log3 = makeClaudeLog(sids[2], ['实现历史对话批量补录指令的差异对比确认弹窗', '验证补录完成后自动选中最后一条新记录']);

    const seed = {
      schemaVersion: 1,
      activeTaskId: 'task_130',
      tasks: [
        {
          id: 'task_130',
          title: '批量整理回归验证',
          projectPath: '/tmp/demo-batch',
          dialogs: [
            { id: 'dlg_b1', kind: 'dialog', title: '对话一 · 顶栏对齐', sessionId: sids[0], aiTool: 'Claude Code', logFilePath: log1 },
            { id: 'dlg_b2', kind: 'dialog', title: '对话二 · 搜索体验', sessionId: sids[1], aiTool: 'Claude Code', logFilePath: log2 },
            { id: 'dlg_b3', kind: 'dialog', title: '对话三 · 批量补录', sessionId: sids[2], aiTool: 'Claude Code', logFilePath: log3 }
          ],
          nodes: [
            {
              id: 'b1_n1',
              title: '梳理顶部导航栏层级',
              promptText: '先梳理顶部导航栏的层级样式并修复折行',
              status: 'reviewing',
              growthKind: 'main',
              dialogId: 'dlg_b1',
              dialogMode: 'inherit',
              sessionId: sids[0],
              isSentLocked: true,
              updatedAt: 100
            },
            {
              id: 'b2_n1',
              title: '排查搜索过滤问题',
              promptText: '排查左侧目录树搜索过滤不生效的问题',
              status: 'reviewing',
              growthKind: 'main',
              dialogId: 'dlg_b2',
              dialogMode: 'inherit',
              sessionId: sids[1],
              isSentLocked: true,
              updatedAt: 100
            },
            {
              id: 'b3_n1',
              title: '实现批量补录确认框',
              promptText: '实现历史对话批量补录指令的差异对比确认弹窗',
              status: 'reviewing',
              growthKind: 'main',
              dialogId: 'dlg_b3',
              dialogMode: 'inherit',
              sessionId: sids[2],
              isSentLocked: true,
              updatedAt: 100
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '优化批量交互与分段',
      sections: [
        { title: '问题定位', nodeIds: ['b1_n1', 'b2_n1', 'b3_n1'] },
        { title: '补齐收尾', nodeIds: [] }
      ],
      items: [
        { id: 'b1_n1', title: '梳理顶栏层级与防折行', outcomeNote: '消除多层导航撞脸', parentId: '' },
        { id: 'b2_n1', title: '修复目录搜索过滤失灵', outcomeNote: '恢复按词筛选匹配', parentId: '' },
        { id: 'b3_n1', title: '实现批量差异确认清单', outcomeNote: '支持安全勾选补录', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '650'
    });

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    // 1. Enter inline sidebar multi-select mode directly via right-click -> sync submenu (zero sudden picker popup!)
    await sidebar.locator('.session-head[data-group-key="dlg_b1"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    const batchMenuBtn = sidebar.locator('[data-ctx-action="group-batch-organize"]');
    await batchMenuBtn.waitFor({ state: 'visible', timeout: 3000 });
    await batchMenuBtn.click();

    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#modal-batch-session-ops').count(), 0, 'picker modal must not exist');
    assert.equal(await sidebar.locator('.session-batch-cb').count(), 3);
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_b1"]').isChecked(), true, 'right-clicked dialog should start pre-checked');
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_b2"]').isChecked(), false);

    // Click directly on left sidebar row header & select-all
    await sidebar.locator('.session-head[data-group-key="dlg_b2"]').click();
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_b2"]').isChecked(), true);
    await sidebar.locator('[data-action="batch-select-all"]').click();
    assert.ok((await sidebar.locator('.batch-topbar-count').innerText()).includes('已选 3 个对话'));

    // Trigger batch sync prompts directly from left sidebar bar
    await sidebar.locator('[data-action="run-batch-sync"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'hidden', timeout: 3000 });
    await win.locator('#modal-batch-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#batch-sync-list .batch-sync-group').count(), 3);

    // Uncheck dialog 3 in batch sync confirm so we can verify partial selection AND leave 1 prompt for auto-sync in outline
    await win.locator('.batch-sync-group[data-batch-sync-dlg="dlg_b3"] .batch-sync-group-head input[type="checkbox"]').uncheck();
    await win.locator('#batch-sync-ok').click();
    await win.locator('#modal-batch-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });

    // Dialog 1 & 2 now each have 2 rounds (1 done + 1 reviewing); Dialog 3 still has 1 round until outline auto-syncs it
    await win.waitForTimeout(300);
    assert.equal((await sidebar.locator('.session-head[data-group-key="dlg_b1"] .session-rounds-badge').innerText()).trim(), '2 轮');
    assert.equal((await sidebar.locator('.session-head[data-group-key="dlg_b2"] .session-rounds-badge').innerText()).trim(), '2 轮');
    assert.equal((await sidebar.locator('.session-head[data-group-key="dlg_b3"] .session-rounds-badge').innerText()).trim(), '1 轮');
    assert.ok((await sidebar.locator('.session-head[data-group-key="dlg_b1"] .session-rounds-badge').getAttribute('title'))?.includes('已完成 1 轮'));

    // 2. Re-enter inline sidebar batch mode via top-level menu entry and run batch AI auto-outline directly from sidebar
    await sidebar.locator('.session-head[data-group-key="dlg_b1"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="group-batch-organize"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('[data-action="batch-select-all"]').click();
    await sidebar.locator('[data-action="run-batch-outline"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'hidden', timeout: 3000 });

    // Verify 2-slot concurrency pill & queued badge
    await win.locator('#btn-outline-jobs-pill.is-running').waitFor({ state: 'visible', timeout: 3000 });
    const runningPillText = await win.locator('#btn-outline-jobs-pill').innerText();
    assert.ok(runningPillText.includes('进行中 2') && runningPillText.includes('排队 1'), `expected 2-slot queue pill, got: ${runningPillText}`);
    assert.ok(
      await sidebar.locator('.session-head[data-group-key="dlg_b3"] .session-outline-pill').innerText().then((t) => t.includes('排队中')),
      '3rd dialog should show queued pill while first 2 are running'
    );

    // Wait for all 3 outlines to finish and become ready
    await win.locator('#btn-outline-jobs-pill.is-ready').waitFor({ state: 'visible', timeout: 8000 });
    await win.locator('#btn-outline-jobs-pill.is-ready').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'visible', timeout: 3000 });
    const popoverBg = await win.locator('#outline-jobs-popover').evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.ok(popoverBg && !popoverBg.startsWith('rgba(') && popoverBg !== 'transparent', `popover background must be opaque, got: ${popoverBg}`);
    await win.locator('#outline-popover-review-next').click();

    // 3. Sequential preview chaining across all 3 ready results
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#outline-opt-next-wrap').isVisible(), true);
    assert.ok((await win.locator('#outline-opt-next-label').innerText()).includes('还剩 2 个'));
    await win.locator('#outline-modal-ok').click();

    // Automatically opens 2nd ready preview
    await win.waitForTimeout(200);
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await win.locator('#outline-opt-next-label').innerText()).includes('还剩 1 个'));
    await win.locator('#outline-modal-ok').click();

    // Automatically opens 3rd ready preview (last one -> next-ready toggle hidden)
    await win.waitForTimeout(200);
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#outline-opt-next-wrap').isVisible(), false);
    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });

    // Pill should vanish & dialog 3 also auto-backfilled its 2nd prompt + applied section!
    await win.locator('#btn-outline-jobs-pill').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal((await sidebar.locator('.session-head[data-group-key="dlg_b3"] .session-rounds-badge').innerText()).trim(), '2 轮');
    await setSessionCardExpanded(sidebar, 'dlg_b1', true);
    assert.ok(await sidebar.locator('.session-group[data-group-key="dlg_b1"] .session-section-head').count() >= 1);

    assert.deepEqual(errors, []);
  });

  it('IT-143: 外部软件写入 open-request.json 后，自动打开对应主题窗口并定位到该 Session 的对话总览', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it143-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const sidTarget = '14300001-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_143_a',
      tasks: [
        {
          id: 'task_143_a',
          title: '主题甲（默认打开）',
          firstPrompt: '测试',
          dialogs: [{ id: 'dlg_143_a', title: '甲的对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: '14300000-0000-4000-8000-000000000000' }],
          nodes: [
            { id: 'n143a', title: '甲需求', promptText: 'pa', status: 'todo', dialogId: 'dlg_143_a', sessionId: '14300000-0000-4000-8000-000000000000', parentId: '', growthKind: 'main', updatedAt: now }
          ],
          unexpectedItems: [],
          updatedAt: now
        },
        {
          id: 'task_143_b',
          title: '主题乙（外部要跳到这里）',
          firstPrompt: '测试',
          dialogs: [{ id: 'dlg_143_b', title: '乙的对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidTarget }],
          nodes: [
            { id: 'n143b', title: '乙需求', promptText: 'pb', status: 'todo', dialogId: 'dlg_143_b', sessionId: sidTarget, parentId: '', growthKind: 'main', updatedAt: now - 1000 }
          ],
          unexpectedItems: [],
          updatedAt: now - 1000
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    await win.waitForTimeout(600);
    const initialWindows = app.windows().length;

    // 外部软件（AI 库炼金台）只做一件事：写一个一次性请求文件
    const requestPath = path.join(plannerDir, 'open-request.json');
    fs.writeFileSync(
      requestPath,
      JSON.stringify({ sessionId: `agy:${sidTarget}`, projectDir: '/tmp/not-used', requestedAt: Date.now() }),
      'utf8'
    );

    const deadline = Date.now() + 8000;
    while (fs.existsSync(requestPath) && Date.now() < deadline) {
      await win.waitForTimeout(150);
    }
    assert.equal(fs.existsSync(requestPath), false, '请求文件应被软件读取后立即删除（只响应一次）');

    // 目标主题乙应在新窗口里打开，并展示该 Session 的对话总览页
    let targetWin = app.windows().find((w) => w !== win);
    const waitDeadline = Date.now() + 8000;
    while (!targetWin && Date.now() < waitDeadline) {
      await win.waitForTimeout(150);
      targetWin = app.windows().find((w) => w !== win);
    }
    assert.ok(targetWin, `应新开目标主题窗口（原有 ${initialWindows} 个窗口）`);
    await targetWin!.locator('#topbar-task-title').waitFor({ state: 'visible', timeout: 5000 });
    await targetWin!.waitForFunction(
      () => (document.getElementById('topbar-task-title')?.textContent || '').includes('主题乙'),
      undefined,
      { timeout: 8000 }
    );
    assert.ok((await targetWin!.locator('#topbar-task-title').innerText()).includes('主题乙'));
    await waitForTabViewActive(targetWin!, 'dialog', 8000);

    assert.deepEqual(errors, []);
  });

  it('IT-151: 全部完成的对话不再出现批量归档入口，已归档抽屉与原工具已归档功能保持正常', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it151-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });

    const sidDone1 = 'dddd1111-1111-4111-8111-111111111111';
    const sidDone2 = 'dddd2222-2222-4222-8222-222222222222';
    const sidLive = 'eeee3333-3333-4333-8333-333333333333';
    const sidClient = 'eeee4444-4444-4444-8444-444444444444';
    const sidArchivedLocal = 'eeee5555-5555-4555-8555-555555555555';
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidLive}', '客户端活跃对话', '', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidClient}', '客户端已归档对话', '', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversations_fts VALUES ('${sidLive}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidClient}', 1);`,
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const mkDoneNode = (id: string, dialogId: string, sessionId: string, title: string, ts: number) => ({
      id,
      title,
      promptText: '测试项',
      status: 'done',
      dialogId,
      sessionId,
      parentId: '',
      growthKind: 'main',
      updatedAt: ts,
    });

    const seed = {
      version: 2,
      activeTaskId: 'task_151_done',
      tasks: [
        {
          id: 'task_151_done',
          title: '全完成对话无归档主题',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_151_a1', title: '全部完成对话一', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidDone1 },
            { id: 'dlg_151_a2', title: '全部完成对话二', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidDone2 },
          ],
          nodes: [
            mkDoneNode('n151_a1', 'dlg_151_a1', sidDone1, '已完成需求一', now - 3600_000),
            mkDoneNode('n151_a2', 'dlg_151_a1', sidDone1, '已完成需求二', now - 3500_000),
            mkDoneNode('n151_a3', 'dlg_151_a2', sidDone2, '已完成需求三', now - 3400_000),
          ],
          unexpectedItems: [],
          updatedAt: now,
        },
        {
          id: 'task_151_arch',
          title: '含归档抽屉主题',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_151_live', title: '客户端仍在活跃的对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidLive },
            { id: 'dlg_151_client', title: '原工具已归档的对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidClient },
            { id: 'dlg_151_all_done', title: '本主题也已全部完成', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidDone2 },
            { id: 'dlg_151_arch', title: '本软件已归档对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidArchivedLocal, archived: true },
          ],
          nodes: [
            { id: 'n151_b1', title: '活跃中的需求', promptText: '测试项', status: 'todo', dialogId: 'dlg_151_live', sessionId: sidLive, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'n151_b2', title: '原工具已归档里的需求', promptText: '测试项', status: 'todo', dialogId: 'dlg_151_client', sessionId: sidClient, parentId: '', growthKind: 'main', updatedAt: now - 1000 },
            mkDoneNode('n151_b3', 'dlg_151_all_done', sidDone2, '本主题已完成需求', now - 2000),
            mkDoneNode('n151_b4', 'dlg_151_arch', sidArchivedLocal, '已归档里的完成需求', now - 3000),
          ],
          unexpectedItems: [],
          updatedAt: now,
        },
      ],
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    await sidebar.locator('.session-head[data-group-key="dlg_151_a1"]').waitFor({ state: 'visible', timeout: 5000 });

    // 1. 多个全部完成的对话、且没有已归档/原工具已归档时：底部不出现「归档已完成对话」，抽屉也不冒出来
    assert.equal(await sidebar.locator('button[data-action="archive-all-done"]').count(), 0, 'all-done sessions must not offer the removed batch archive button');
    assert.equal(await sidebar.locator('.archived-section').count(), 0, 'archived drawer must stay hidden when nothing is archived');
    assert.equal(await sidebar.locator('.archived-tray-bar').count(), 0, 'archived tray must not appear for all-done-only sessions');

    // 2. 右键该 Session：菜单正常打开，但没有「批量归档已完成对话」入口
    await sidebar.locator('.session-head[data-group-key="dlg_151_a1"]').click({ button: 'right' });
    const ctxRoot = sidebar.locator('#row-ctx-root');
    await ctxRoot.locator('[data-ctx-action="group-archive"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await ctxRoot.locator('[data-ctx-action="group-archive-all-done"]').count(), 0, 'context menu must not offer removed batch archive entry');
    assert.equal(await ctxRoot.locator('[data-ctx-action="group-archive-client-archived"]').count(), 0, 'no client-archived entry without client archive status');
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await sidebar.locator('#row-ctx-root [data-ctx-action]').first().waitFor({ state: 'hidden', timeout: 2000 });

    // 3. 切到含已归档对话的主题：底部已归档抽屉正常，原工具已归档入口保留，批量归档已完成入口仍不出现
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#task-ctx-list .task-ctx-item', { hasText: '含归档抽屉主题' }).click();
    await win.waitForFunction(() => {
      const el = document.getElementById('topbar-task-title');
      return Boolean(el && el.textContent && el.textContent.includes('含归档抽屉主题'));
    }, undefined, { timeout: 5000 });

    const clientArchivedBtn = sidebar.locator('button[data-action="archive-client-archived"]');
    await clientArchivedBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await clientArchivedBtn.innerText()).includes('原工具已归档') && (await clientArchivedBtn.innerText()).includes('1'), 'client-archived shortcut must keep working');
    assert.equal(await sidebar.locator('button[data-action="archive-all-done"]').count(), 0, 'all-done groups must not resurrect the removed button even with archived sessions present');

    assert.equal((await sidebar.locator('#filter-cnt-archived').innerText()).trim(), '1', 'archived tab count must reflect 1 archived group');
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    await sidebar.locator('.archived-list .session-group.is-archived[data-group-key="dlg_151_arch"]').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('[data-action="set-session-filter"][data-filter="active"]').click();

    // 4. 右键活跃 Session：原工具已归档入口保留，批量归档已完成入口不存在
    await sidebar.locator('.session-head[data-group-key="dlg_151_live"]').click({ button: 'right' });
    await ctxRoot.locator('[data-ctx-action="group-archive-client-archived"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await ctxRoot.locator('[data-ctx-action="group-archive-all-done"]').count(), 0, 'context menu must not offer removed batch archive entry with archived sessions present');
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));

    assert.deepEqual(errors, []);
  });

  it('IT-156: AI 库与相关库分层、设为/清空 AI 库及侧栏与顶栏同步', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-electron-e2e-'));
    tempDirs.push(tmpHome);

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    const taskTitle = 'AI 库打磨验证';
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill(taskTitle);
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction((t: string) => Boolean(document.getElementById('topbar-task-title')?.textContent?.includes(t)), taskTitle, { timeout: 5000 });

    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(400);
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const td = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(sidebar && td, 'sidebar & taskDetail frames must exist');
    await td.locator('[data-ai-slot]').waitFor({ state: 'visible', timeout: 5000 });

    // 1. AI 库槽位没有备注框，路径输入框独占整行
    assert.equal(await td.locator('[data-ai-slot] [data-link-part="title"]').count(), 0, 'AI 库槽位不应有备注名称输入框');
    const aiMetrics = await td.locator('[data-ai-slot]').evaluate((slot) => {
      const wrap = slot.querySelector('.proj-link-path-wrap');
      return {
        slotW: slot.clientWidth,
        wrapW: wrap ? wrap.clientWidth : 0
      };
    });
    assert.ok(aiMetrics.slotW > 0, 'AI 库槽位应有可见宽度');
    assert.ok(aiMetrics.wrapW >= aiMetrics.slotW - 4, `AI 库路径应占满整行，slot=${aiMetrics.slotW}, wrap=${aiMetrics.wrapW}`);
    const groupSubtitles = await td.locator('.td-link-group-sub').evaluateAll((els) => els.map((el) => (el.textContent || '').trim()));
    assert.deepEqual(
      groupSubtitles,
      ['按项目精准同步对话', '日常协作与存放说明'],
      'Antigravity 项目/主工作文件夹左侧副标应大白话清晰'
    );

    // 2. 通过「📁 选文件夹」回调填入 AI 库 + 两个相关库；新增相关库默认不勾选扫描且不显示「已关闭 AI 扫描」噪音
    const pickPath = async (linkIndex: number, linkRole: 'ai' | 'related', pickedPath: string) => {
      await td.evaluate(({ idx, role, path: p }) => {
        window.dispatchEvent(new MessageEvent('message', {
          data: { type: 'pickedTaskProjectPath', linkIndex: idx, linkRole: role, path: p }
        }));
      }, { idx: linkIndex, role: linkRole, path: pickedPath });
      await win.waitForTimeout(400);
    };

    await pickPath(0, 'ai', '/tmp/it156-ai-main');
    assert.equal(await td.locator('[data-ai-slot] [data-link-scan-idx]').isChecked(), true, 'AI 库默认开启扫描');
    assert.equal((await td.locator('[data-action="clear-ai-project-link"]').innerText()).trim(), '✕ 取消关联', 'AI 库清空按钮应改为「取消关联」防误删');

    await td.locator('[data-action="add-project-link"]').click();
    await pickPath(1, 'related', '/tmp/it156-related-a');
    assert.equal((await td.locator('[data-link-row="1"] [data-action="promote-project-link-to-ai"]').innerText()).trim(), '换作主文件夹', '主工作文件夹已有路径时参考文件夹按钮应显示「换作主文件夹」');
    assert.equal((await td.locator('[data-link-row="1"] [data-action="remove-project-link"]').innerText()).trim(), '✕ 移出', '相关库移除按钮应改为「移出」');
    await td.locator('[data-link-row="1"] [data-link-part="title"]').fill('参考代码');
    await td.locator('[data-link-row="1"] [data-link-part="title"]').blur();
    await win.waitForTimeout(350);
    assert.equal(await td.locator('[data-link-row="1"] [data-link-scan-idx]').isChecked(), false, '新增相关库默认不勾选扫描');
    assert.equal((await td.locator('[data-link-row="1"] .proj-scan-badges').innerText()).trim(), '', '未开启扫描的相关库不应显示已关闭扫描噪音');

    await td.locator('[data-action="add-project-link"]').click();
    await pickPath(2, 'related', '/tmp/it156-related-b');
    await td.locator('[data-link-row="2"] [data-link-part="title"]').fill('文档');
    await td.locator('[data-link-row="2"] [data-link-part="title"]').blur();
    await win.waitForTimeout(350);

    // 3. 将「文档」设为 AI 库：升入主位、默认开启扫描，原 AI 库降级保留
    await td.locator('[data-link-row="2"] [data-action="promote-project-link-to-ai"]').click();
    await win.waitForTimeout(450);
    assert.equal(
      await td.locator('[data-ai-slot] [data-link-role="ai"][data-link-part="path"]').inputValue(),
      '/tmp/it156-related-b',
      '被设为 AI 库的条目应升入主位'
    );
    assert.equal(await td.locator('[data-ai-slot] [data-link-scan-idx]').isChecked(), true, '设为 AI 库后默认开启扫描');
    assert.equal(await td.locator('.proj-link-row').count(), 2, '原 AI 库应降级到相关库且不丢失');
    const relatedPathsAfterPromote = await td.locator('.proj-link-row [data-link-part="path"]').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value).sort());
    assert.deepEqual(relatedPathsAfterPromote, ['/tmp/it156-ai-main', '/tmp/it156-related-a'].sort());

    // 4. 清空 AI 库：只清空主位与 projectPath，相关库完整保留
    await td.locator('[data-action="clear-ai-project-link"]').click();
    await win.waitForTimeout(500);
    assert.equal(await td.locator('[data-ai-slot] [data-link-role="ai"][data-link-part="path"]').inputValue(), '', '清空后 AI 库主位应为空');
    assert.equal(await td.locator('.proj-link-row').count(), 2, '清空 AI 库不得删除相关库');
    assert.equal((await td.locator('.proj-link-row [data-action="promote-project-link-to-ai"]').first().innerText()).trim(), '设为主文件夹', '主工作文件夹为空时参考文件夹按钮应显示「设为主文件夹」');
    const stateFile = path.join(tmpHome, '.ai-collab-planner', 'planner-state.json');
    let savedTask = null as null | { title: string; projectPath?: string; projectLinks?: Array<{ path: string; role?: string }> };
    for (let i = 0; i < 20; i += 1) {
      const diskJson = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      savedTask = diskJson.tasks.find((t: { title: string }) => t.title === taskTitle) || null;
      if (savedTask && !savedTask.projectPath) break;
      await win.waitForTimeout(100);
    }
    assert.ok(savedTask, 'saved task should exist on disk');
    assert.equal(savedTask.projectPath, undefined, '清空 AI 库后 task.projectPath 必须同步清空');
    assert.equal(savedTask.projectLinks?.length, 2);
    assert.ok((savedTask.projectLinks || []).every((l) => l.role === 'related'), '剩余条目应全部固化为相关库');

    // 5. 主题设置页再次填写主工作文件夹：同步 AI 库且不丢相关库（旧侧栏任务信息弹窗已下线）
    const aiLabelText = await td.locator('body').innerText();
    assert.ok(aiLabelText.includes('主工作文件夹'), `主工作文件夹标签应保留大白话，实际：${aiLabelText}`);
    await td.locator('[data-ai-slot] [data-link-role="ai"][data-link-part="path"]').fill('/tmp/it156-ai-sidebar');
    await td.locator('[data-ai-slot] [data-link-role="ai"][data-link-part="path"]').blur();
    await win.waitForTimeout(500);
    let savedAfterEdit = null as null | { projectPath?: string; projectLinks?: Array<{ path: string; role?: string }> };
    for (let i = 0; i < 20; i += 1) {
      const diskJson = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      const hit = diskJson.tasks.find((t: { title: string }) => t.title === taskTitle);
      savedAfterEdit = hit || null;
      if (hit && hit.projectPath === '/tmp/it156-ai-sidebar') break;
      await win.waitForTimeout(100);
    }
    assert.equal(savedAfterEdit?.projectPath, '/tmp/it156-ai-sidebar');
    assert.equal(savedAfterEdit?.projectLinks?.length, 3, `主题设置保存 AI 库后相关库不得丢失：${JSON.stringify(savedAfterEdit?.projectLinks)}`);
    const aiLink = (savedAfterEdit?.projectLinks || []).find((l) => l.role === 'ai');
    assert.equal(aiLink?.path, '/tmp/it156-ai-sidebar');
    assert.ok((savedAfterEdit?.projectLinks || []).filter((l) => l.role === 'related').length === 2);

    // 6. 顶栏文件夹弹窗：AI 库置顶并带标识
    await win.waitForFunction(() => document.getElementById('btn-task-projects')?.textContent?.trim() === '文件夹 3', undefined, { timeout: 5000 });
    await win.locator('#btn-task-projects').click();
    await win.locator('#project-links-popover').waitFor({ state: 'visible', timeout: 5000 });
    const firstPopoverItem = win.locator('#project-links-popover .dd-item').first();
    const firstItemText = await firstPopoverItem.innerText();
    assert.ok(firstItemText.includes('主工作文件夹'), `弹窗首项应标识主工作文件夹，实际：${firstItemText}`);
    assert.ok(firstItemText.includes('it156-ai-sidebar'), `弹窗首项应为最新 AI 库目录，实际：${firstItemText}`);
    assert.equal(await win.locator('#project-links-popover .dd-item[title]').count(), 3);
    await win.locator('body').click({ position: { x: 4, y: 4 } });

    assert.deepEqual(errors, []);
  });

  it('IT-157: 绑定 Antigravity 项目 A 后自动回填 AI 库，导入与左栏未收录对话严格只出现项目 A（即使 A/B 共用同一文件夹）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it157-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const sharedFolder = path.join(tmpHome, 'work', 'shared-a-b');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const projectsDir = path.join(tmpHome, '.gemini', 'config', 'projects');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(sharedFolder, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });
    fs.mkdirSync(projectsDir, { recursive: true });

    fs.writeFileSync(
      path.join(projectsDir, 'proj-a.json'),
      JSON.stringify({
        id: 'proj-A',
        name: '项目 A 共享',
        projectResources: { resources: [{ folderUri: `file://${sharedFolder}` }] }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(projectsDir, 'proj-b.json'),
      JSON.stringify({
        id: 'proj-B',
        name: '项目 B 共享',
        projectResources: { resources: [{ folderUri: `file://${sharedFolder}` }] }
      }),
      'utf8'
    );

    const sidA1 = 'a1111111-1111-4111-8111-111111111111';
    const sidA2 = 'a2222222-2222-4222-8222-222222222222';
    const sidB1 = 'b1111111-1111-4111-8111-111111111111';
    const sidC1 = 'c1111111-1111-4111-8111-111111111111';
    const nowIso = new Date().toISOString();
    const sharedUri = JSON.stringify([`file://${sharedFolder}`]);
    execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], {
      input: [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
        'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
        `INSERT INTO conversation_summaries VALUES ('${sidA1}', '项目A共享文件夹对话一', 'A1 首句', 2, '${nowIso}', '${sharedUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-A');`,
        `INSERT INTO conversation_summaries VALUES ('${sidA2}', '项目A共享文件夹对话二', 'A2 首句', 3, '${nowIso}', '${sharedUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-A');`,
        `INSERT INTO conversation_summaries VALUES ('${sidB1}', '项目B共享文件夹对话', 'B1 首句', 4, '${nowIso}', '${sharedUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-B');`,
        `INSERT INTO conversation_summaries VALUES ('${sidC1}', '纯对话项目C会话', 'C1 首句', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-C');`,
        `INSERT INTO conversations_fts VALUES ('${sidA1}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidA2}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidB1}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidC1}', 0);`
      ].join('\n'),
      encoding: 'utf8'
    });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_it157',
      tasks: [
        {
          id: 'task_it157',
          title: '项目绑定精准同步验收',
          rootSessionId: '',
          firstPrompt: '',
          dialogs: [
            { id: 'dlg_it157_pool', title: '待办池', kind: 'topic', sessionId: '' },
            { id: 'dlg_it157_pick', title: '未命名会话', kind: 'dialog', sessionId: '', aiTool: '' }
          ],
          nodes: [
            {
              id: 'n_it157_1',
              title: '待绑定需求',
              growthKind: 'main',
              status: 'draft',
              promptText: '待绑定需求',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_it157_pick',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: now - 1000
            }
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`win: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    // 1. 打开主题详情，在「Antigravity 项目」行点选择项目
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(300);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'taskDetail frame should exist');
    await taskDetail.locator('[data-action="pick-agy-projects"]').waitFor({ state: 'visible', timeout: 5000 });
    await taskDetail.locator('[data-action="pick-agy-projects"]').click();

    // 2. 项目选择弹窗：筛选标签去黑话、未绑定时隐藏「解除绑定」，单选项目 A 并保存
    const picker = win.locator('#modal-agy-project');
    await picker.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#agy-project-none').isVisible(), false, '未绑定时不应显示「解除绑定」，避免与取消混淆');
    assert.equal(await win.locator('#agy-project-list .agy-project-row .agy-project-radio:checked').count(), 0, '未绑定时不应预选任何项目');
    const filterTexts = await win.locator('#agy-project-filters .agy-project-filter').allInnerTexts();
    assert.deepEqual(filterTexts, ['全部', '有本地文件夹', '无本地文件夹'], '筛选标签必须使用去黑话文案');
    await win.locator('#agy-project-filters [data-filter="local"]').click();
    assert.equal(await win.locator('#agy-project-list .agy-project-row[data-pid="proj-C"]').count(), 0, '无本地文件夹的项目 C 不应出现在「有本地文件夹」筛选下');
    await win.locator('#agy-project-search').fill('项目 A');
    await win.waitForTimeout(150);
    assert.equal(await win.locator('#agy-project-list .agy-project-row[data-pid="proj-B"]').count(), 0, '搜索项目 A 时不得混入共文件夹的项目 B');
    const rowA = win.locator('#agy-project-list .agy-project-row[data-pid="proj-A"]');
    await rowA.waitFor({ state: 'visible', timeout: 3000 });
    await rowA.locator('.agy-project-radio').check();
    assert.equal(await win.locator('#agy-project-list .agy-project-row .agy-project-radio:checked').count(), 1, '项目选择必须保持单选');
    await win.locator('#agy-project-ok').click();
    await picker.waitFor({ state: 'hidden', timeout: 5000 });

    // 3. 主题详情显示项目 A 标签，且 AI 库自动回填为共享文件夹
    await taskDetail.locator('.td-agy-chip', { hasText: '项目 A 共享' }).waitFor({ state: 'visible', timeout: 5000 });
    await taskDetail.waitForFunction(
      (expected) => {
        const el = document.querySelector('[data-ai-slot] [data-link-role="ai"][data-link-part="path"]') as HTMLInputElement | null;
        return Boolean(el && el.value === expected);
      },
      sharedFolder,
      { timeout: 5000 }
    );

    // 3b. 已绑定时重新打开：自动预选项目 A，且出现「解除绑定」
    await taskDetail.locator('[data-action="pick-agy-projects"]').click();
    await picker.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#agy-project-none').isVisible(), true, '已绑定时应显示「解除绑定」');
    assert.equal((await win.locator('#agy-project-none').innerText()).trim(), '解除绑定');
    assert.equal((await taskDetail.locator('[data-action="clear-agy-projects"]').innerText()).trim(), '✕ 解除绑定');
    assert.equal(
      await win.locator('#agy-project-list .agy-project-row[data-pid="proj-A"] .agy-project-radio').isChecked(),
      true,
      '已绑定时打开弹窗应自动预选当前项目'
    );
    await win.locator('#agy-project-cancel').click();
    await picker.waitFor({ state: 'hidden', timeout: 5000 });

    // 4. 导入 Session 弹窗：切回 Session 台打开，严格只显示绑定项目 A，不再有冗余旧复选框
    await win.locator('#btn-mode-sessions').click();
    await sidebar.locator('[data-action="import-agy-sessions"]').first().click();
    const importModal = win.locator('#modal-agy-import');
    await importModal.waitFor({ state: 'visible', timeout: 5000 });
    const scopeText = await win.locator('#agy-import-scope-text').innerText();
    assert.ok(scopeText.includes('已绑定项目：项目 A 共享'), `导入弹窗应显示已绑定项目「项目 A 共享」，实际：${scopeText}`);
    assert.equal(await win.locator('#agy-import-bound-cb').count(), 0, '旧「只看已绑定项目」复选框应已移除');
    assert.equal(await win.locator('#agy-import-hide-cli-cb').count(), 0, '旧「隐藏 CLI/后台批跑」复选框应已移除');
    assert.equal(await win.locator('#agy-import-toolbar input[type="checkbox"]').count(), 1, '工具栏仅保留「包含已归档」一个勾选项');
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidA1}"]`).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidA2}"]`).count(), 1);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidB1}"]`).count(), 0, '导入弹窗绝不能混入共用文件夹的项目 B');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidC1}"]`).count(), 0, '导入弹窗绝不能混入未绑定的纯对话项目 C');
    assert.equal(await win.locator('#agy-import-counter').innerText(), '已选 0/2');
    // 单项目绑定态下，行副行不再重复展示相同的项目名
    for (const sid of [sidA1, sidA2]) {
      const metaText = (await win.locator(`#agy-import-list .agy-import-row[data-sid="${sid}"] .agy-import-meta-line`).allInnerTexts()).join(' ');
      assert.equal(metaText.includes('项目 A 共享'), false, `单项目视图行 ${sid} 不应重复展示项目名`);
    }
    // 搜索与「包含已归档」切换保持可用
    await win.locator('#agy-import-search').fill('对话二');
    await win.waitForTimeout(120);
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 1);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidA2}"]`).count(), 1);
    await win.locator('#agy-import-search-clear').click();
    await win.waitForTimeout(120);
    await win.locator('#agy-import-archived-cb').check();
    await win.waitForTimeout(120);
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 2, '无归档记录时勾选「包含已归档」仍稳定显示 2 条');
    await win.locator('#agy-import-archived-cb').uncheck();
    await win.waitForTimeout(120);
    // 「切换项目」会打开项目选择弹窗，取消后回到导入弹窗
    await win.locator('#agy-import-scope-switch').click();
    await picker.waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-project-cancel').click();
    await picker.waitFor({ state: 'hidden', timeout: 5000 });
    await importModal.waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-import-cancel').click();
    await importModal.waitFor({ state: 'hidden', timeout: 3000 });

    // 5. 左栏未收录对话：只显示项目 A 的对话
    await sidebar.locator('.session-head[data-group-key="dlg_it157_pick"] [data-action="setup-group-meta"]').click();
    await sidebar.locator('#local-session-list .session-local-item').first().waitFor({ state: 'visible', timeout: 5000 });
    const pickerText = await sidebar.locator('#local-session-picker').innerText();
    assert.ok(pickerText.includes('项目 A 共享'), '左栏未收录对话应注明绑定项目 A');
    assert.equal(await sidebar.locator(`#local-session-list .session-local-item[data-sid="${sidA1}"]`).count(), 1);
    assert.equal(await sidebar.locator(`#local-session-list .session-local-item[data-sid="${sidA2}"]`).count(), 1);
    assert.equal(await sidebar.locator(`#local-session-list .session-local-item[data-sid="${sidB1}"]`).count(), 0, '左栏绝不能串入项目 B');
    assert.equal(await sidebar.locator(`#local-session-list .session-local-item[data-sid="${sidC1}"]`).count(), 0, '左栏绝不能串入未绑定的项目 C');

    // 6. 落盘校验：绑定与自动回填的 AI 库已持久化
    const disk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const savedTask = disk.tasks.find((t: { id: string }) => t.id === 'task_it157');
    assert.deepEqual(savedTask?.agyProjectIds, ['proj-A']);
    const aiLink = (savedTask?.projectLinks || []).find((l: { role?: string }) => l.role === 'ai');
    assert.equal(aiLink?.path, sharedFolder);
    assert.equal(savedTask?.projectPath, sharedFolder);

    assert.deepEqual(errors, []);
  });

  it('IT-158: 未绑定主题导入弹窗先展示引导态，一键绑定推荐项目后就地刷新，兜底入口才加载全机记录', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it158-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const projectsDir = path.join(tmpHome, '.gemini', 'config', 'projects');
    const folderX = path.join(tmpHome, 'work', 'proj-x');
    const folderY = path.join(tmpHome, 'work', 'proj-y');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });
    fs.mkdirSync(projectsDir, { recursive: true });
    fs.mkdirSync(folderX, { recursive: true });
    fs.mkdirSync(folderY, { recursive: true });

    fs.writeFileSync(
      path.join(projectsDir, 'proj-x.json'),
      JSON.stringify({
        id: 'proj-X',
        name: '项目 X 导图',
        projectResources: { resources: [{ folderUri: `file://${folderX}` }] }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(projectsDir, 'proj-y.json'),
      JSON.stringify({
        id: 'proj-Y',
        name: '项目 Y 音频',
        projectResources: { resources: [{ folderUri: `file://${folderY}` }] }
      }),
      'utf8'
    );

    const sidX1 = '1111aaaa-1111-4111-8111-111111111111';
    const sidX2 = '2222aaaa-2222-4222-8222-222222222222';
    const sidXArchived = '3333aaaa-3333-4333-8333-333333333333';
    const sidY1 = '4444bbbb-4444-4444-8444-444444444444';
    const sidCli = '5555cccc-5555-4555-8555-555555555555';
    const sidSub = '6666dddd-6666-4666-8666-666666666666';
    const nowIso = new Date().toISOString();
    const xUri = JSON.stringify([`file://${folderX}`]);
    const yUri = JSON.stringify([`file://${folderY}`]);
    execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], {
      input: [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
        'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
        `INSERT INTO conversation_summaries VALUES ('${sidX1}', '项目X主线对话一', 'X1 首句', 2, '${nowIso}', '${xUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-X');`,
        `INSERT INTO conversation_summaries VALUES ('${sidX2}', '项目X主线对话二', 'X2 首句', 3, '${nowIso}', '${xUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-X');`,
        `INSERT INTO conversation_summaries VALUES ('${sidXArchived}', '项目X已归档对话', 'X3 归档首句', 1, '${nowIso}', '${xUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-X');`,
        `INSERT INTO conversation_summaries VALUES ('${sidY1}', '项目Y主线对话', 'Y1 首句', 4, '${nowIso}', '${yUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-Y');`,
        `INSERT INTO conversation_summaries VALUES ('${sidCli}', '', 'CLI 批跑任务', 1, '${nowIso}', '${xUri}', 'CASCADE_RUN_STATUS_IDLE', 'CORTEX_TRAJECTORY_SOURCE_CLI', '', '${nowIso}', 'proj-X');`,
        `INSERT INTO conversation_summaries VALUES ('${sidSub}', '项目X子对话', 'subagent', 1, '${nowIso}', '${xUri}', 'CASCADE_RUN_STATUS_IDLE', '', '${sidX1}', '${nowIso}', 'proj-X');`,
        `INSERT INTO conversations_fts VALUES ('${sidX1}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidX2}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidXArchived}', 1);`,
        `INSERT INTO conversations_fts VALUES ('${sidY1}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidCli}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${sidSub}', 0);`
      ].join('\n'),
      encoding: 'utf8'
    });

    const stateFile = path.join(plannerDir, 'planner-state.json');
    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_it158',
      tasks: [
        {
          id: 'task_it158',
          title: '未绑定引导弹窗验收',
          projectPath: folderX,
          projectLinks: [{ id: 'ai_x', title: 'AI 库', path: folderX, role: 'ai' }],
          firstPrompt: '',
          dialogs: [],
          nodes: [],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`win: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    const importBtn = sidebar.locator('[data-action="import-agy-sessions"]');
    await importBtn.waitFor({ state: 'visible', timeout: 5000 });
    const modal = win.locator('#modal-agy-import');

    // 1. 未绑定打开：显示干净引导态，不直接倒出全机对话
    await importBtn.click();
    await modal.waitFor({ state: 'visible', timeout: 5000 });
    const guide = win.locator('#agy-import-list .agy-import-empty.agy-import-guide');
    await guide.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await guide.innerText()).includes('先绑定 Antigravity 项目'), '未绑定时应展示引导态');
    assert.equal(await win.locator('#agy-import-search-wrap').isVisible(), false, '引导态隐藏搜索框');
    assert.equal(await win.locator('#agy-import-toolbar').isVisible(), false, '引导态隐藏工具栏');
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 0, '未绑定时不得直接展示全机对话');
    assert.equal(await win.locator('#agy-import-scope').isVisible(), false, '未绑定时不显示已绑定项目作用域');
    await win.locator('#agy-import-list button', { hasText: '一键绑定「项目 X 导图」' }).waitFor({ state: 'visible', timeout: 3000 });
    await win.locator('#agy-import-list button', { hasText: '选择其他项目' }).waitFor({ state: 'visible', timeout: 3000 });
    const fallbackLink = win.locator('#agy-import-list button', { hasText: '仍要浏览全机全部对话' });
    await fallbackLink.waitFor({ state: 'visible', timeout: 3000 });

    // 2. 点击兜底入口后才加载全机记录（行副行显示项目名，仍过滤 CLI/子对话，默认隐藏归档）
    await fallbackLink.click();
    await win.waitForFunction(
      () => {
        const el = document.getElementById('agy-import-scope-text');
        return Boolean(el && (el.textContent || '').includes('全机记录'));
      },
      null,
      { timeout: 5000 }
    );
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidY1}"]`).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 3, '全机记录默认只展示 3 条活跃主线对话');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidX1}"]`).count(), 1);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidX2}"]`).count(), 1);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidXArchived}"]`).count(), 0, '全机记录默认隐藏已归档');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidCli}"]`).count(), 0, '全机记录仍过滤 CLI/后台记录');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidSub}"]`).count(), 0, '全机记录仍过滤子对话');
    const yMetaText = (await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidY1}"] .agy-import-meta-line`).innerText()).trim();
    assert.ok(yMetaText.includes('项目 Y 音频'), `全机多项目视图应在副行显示项目名，实际：${yMetaText}`);
    await win.locator('#agy-import-archived-cb').check();
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidXArchived}"]`).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 4);
    await win.locator('#agy-import-archived-cb').uncheck();
    await win.locator('#agy-import-cancel').click();
    await modal.waitFor({ state: 'hidden', timeout: 3000 });

    // 3. 重新打开未绑定弹窗 -> 一键绑定推荐项目后就地刷新出该项目对话
    await importBtn.click();
    await modal.waitFor({ state: 'visible', timeout: 5000 });
    await guide.waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-import-list button', { hasText: '一键绑定「项目 X 导图」' }).click();
    await win.waitForFunction(
      () => {
        const el = document.getElementById('agy-import-scope-text');
        return Boolean(el && (el.textContent || '').includes('已绑定项目：项目 X 导图'));
      },
      null,
      { timeout: 5000 }
    );
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidX1}"]`).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 2, '绑定后只显示项目 X 的 2 条活跃主线对话');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidX2}"]`).count(), 1);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidY1}"]`).count(), 0, '绑定后不得混入项目 Y');
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidXArchived}"]`).count(), 0);
    const xMetaText = (await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidX1}"] .agy-import-meta-line`).allInnerTexts()).join(' ');
    assert.equal(xMetaText.includes('项目 X 导图'), false, '单项目绑定视图行副行不重复展示项目名');

    await win.locator('#agy-import-archived-cb').check();
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidXArchived}"]`).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 3);
    await win.locator('#agy-import-archived-cb').uncheck();
    await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidXArchived}"]`).waitFor({ state: 'hidden', timeout: 3000 });

    await win.locator('#agy-import-search').fill('对话二');
    await win.waitForTimeout(120);
    assert.equal(await win.locator('#agy-import-list .agy-import-row').count(), 1);
    assert.equal(await win.locator(`#agy-import-list .agy-import-row[data-sid="${sidX2}"]`).count(), 1);
    await win.locator('#agy-import-search-clear').click();
    await win.waitForTimeout(120);
    await win.locator('#agy-import-cancel').click();
    await modal.waitFor({ state: 'hidden', timeout: 3000 });

    const disk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const savedTask = disk.tasks.find((t: { id: string }) => t.id === 'task_it158');
    assert.deepEqual(savedTask?.agyProjectIds, ['proj-X']);

    assert.deepEqual(errors, []);
  });
});
