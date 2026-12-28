import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  E2eDiskState,
  cleanupE2eResources,
  clickSessionContextAction,
  closeInspector,
  firstPlannerWindow,
  launchPlannerApp,
  makeE2eNode,
  openNodeDetail,
  openSessionContextMenu,
  openSessionOverview,
  setSessionCardExpanded,
  tempDirs,
  waitForCondition,
  waitForInspectorState,
  waitForPlannerReady,
  waitForTabViewActive,
  writeClaudeSessionLog,
} from './e2eHelpers';

afterEach(cleanupE2eResources);

describe('Electron 桌面端 Session 整理、归档、工作台与性能守门 E2E 测试', () => {
  it('IT-160: Session 归档前强制校验是否已自动分段，未分段拦截并弹窗引导一键自动分段（单条/批量/右栏）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it160-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const codexArchDir = path.join(tmpHome, '.codex', 'archived_sessions');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });
    fs.mkdirSync(codexArchDir, { recursive: true });

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const sidUnsec = '16000001-1111-4111-8111-111111111111';
    const sidOv = 'codex-live-unsec-160';
    const sidShort = '16000003-3333-4333-8333-333333333333';
    const sidSec = '16000004-4444-4444-8444-444444444444';
    const sidAgyDone = '16000005-5555-4555-8555-555555555555';
    const sidAgyUnsec = '16000006-6666-4666-8666-666666666666';
    const sidAgyLive = '16000007-7777-4777-8777-777777777777';

    const codexLog = path.join(codexArchDir, `rollout-2026-12-15-${sidOv}.jsonl`);
    fs.writeFileSync(
      codexLog,
      [
        JSON.stringify({ type: 'session_meta', payload: { id: sidOv, cwd: tmpHome } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '右栏会话第一轮' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '右栏会话第二轮' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '右栏会话第三轮' }] } })
      ].join('\n'),
      'utf8'
    );

    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidAgyDone}', '批量已分段会话', '', 3, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidAgyUnsec}', '批量未分段会话', '', 3, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidAgyLive}', '客户端活跃会话', '', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversations_fts VALUES ('${sidAgyDone}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidAgyUnsec}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidAgyLive}', 0);`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const mkNode = (
      id: string,
      dialogId: string,
      sessionId: string,
      title: string,
      extra: Record<string, unknown> = {}
    ) => ({
      id,
      title,
      promptText: title,
      status: 'todo',
      dialogId,
      sessionId,
      parentId: '',
      growthKind: 'main',
      updatedAt: now,
      ...extra
    });

    const seed = {
      version: 2,
      activeTaskId: 'task_160',
      tasks: [
        {
          id: 'task_160',
          title: '归档前校验是否已自动分段',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_160_unsec', title: '四轮未整理会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidUnsec },
            { id: 'dlg_160_ov', title: '右栏未整理会话', kind: 'dialog', aiTool: 'Codex', sessionId: sidOv, logFilePath: codexLog },
            { id: 'dlg_160_topic', title: '三轮待办分组', kind: 'topic' },
            { id: 'dlg_160_short', title: 'Chat History Search UI Analysis', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidShort },
            { id: 'dlg_160_empty', title: '空对话', kind: 'dialog', aiTool: 'Claude Code', sessionId: '16000099-0099-4099-8099-000000000099' },
            {
              id: 'dlg_160_sectioned',
              title: '已有分段会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: sidSec,
              sections: [{ id: 'sec_160_a', title: '阶段一' }]
            },
            {
              id: 'dlg_160_batch_ok',
              title: '批量已整理会话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: sidAgyDone,
              sections: [{ id: 'sec_160_b', title: '阶段一' }]
            },
            { id: 'dlg_160_batch_unsec', title: '批量未整理会话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidAgyUnsec },
            { id: 'dlg_160_live', title: '客户端活跃会话', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidAgyLive }
          ],
          nodes: [
            mkNode('u160_1', 'dlg_160_unsec', sidUnsec, '四轮会话第一轮'),
            mkNode('u160_2', 'dlg_160_unsec', sidUnsec, '四轮会话第二轮'),
            mkNode('u160_3', 'dlg_160_unsec', sidUnsec, '四轮会话第三轮'),
            mkNode('u160_4', 'dlg_160_unsec', sidUnsec, '四轮会话第四轮'),
            mkNode('o160_1', 'dlg_160_ov', sidOv, '右栏会话第一轮'),
            mkNode('o160_2', 'dlg_160_ov', sidOv, '右栏会话第二轮'),
            mkNode('o160_3', 'dlg_160_ov', sidOv, '右栏会话第三轮'),
            mkNode('t160_1', 'dlg_160_topic', '', '待办一'),
            mkNode('t160_2', 'dlg_160_topic', '', '待办二'),
            mkNode('t160_3', 'dlg_160_topic', '', '待办三'),
            mkNode('s160_1', 'dlg_160_short', sidShort, '逻辑要再梳理一下，比如这里我搜索的是浏览器'),
            mkNode('f160_1', 'dlg_160_sectioned', sidSec, '分段会话第一轮', { sectionId: 'sec_160_a' }),
            mkNode('f160_2', 'dlg_160_sectioned', sidSec, '分段会话第二轮', { sectionId: 'sec_160_a' }),
            mkNode('f160_3', 'dlg_160_sectioned', sidSec, '分段会话第三轮', { sectionId: 'sec_160_a' }),
            mkNode('bo160_1', 'dlg_160_batch_ok', sidAgyDone, '批量已整理一', { sectionId: 'sec_160_b' }),
            mkNode('bo160_2', 'dlg_160_batch_ok', sidAgyDone, '批量已整理二', { sectionId: 'sec_160_b' }),
            mkNode('bo160_3', 'dlg_160_batch_ok', sidAgyDone, '批量已整理三', { sectionId: 'sec_160_b' }),
            mkNode('bu160_1', 'dlg_160_batch_unsec', sidAgyUnsec, '批量未整理一'),
            mkNode('bu160_2', 'dlg_160_batch_unsec', sidAgyUnsec, '批量未整理二'),
            mkNode('bu160_3', 'dlg_160_batch_unsec', sidAgyUnsec, '批量未整理三'),
            mkNode('l160_1', 'dlg_160_live', sidAgyLive, '活跃会话一')
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: 'Session 整理后主线名',
      sections: [],
      items: [
        { id: 'u160_1', title: '整理第一步', outcomeNote: '已完成', parentId: '' },
        { id: 'u160_2', title: '整理第二步', outcomeNote: '已完成', parentId: '' },
        { id: 'u160_3', title: '整理第三步', outcomeNote: '已完成', parentId: '' },
        { id: 'u160_4', title: '整理第四步', outcomeNote: '已完成', parentId: '' },
        { id: 's160_1', title: '梳理历史搜索匹配逻辑', outcomeNote: '明确浏览器关键词检索口径', parentId: '' },
        { id: 'o160_1', title: '右栏整理第一步', outcomeNote: '已完成', parentId: '' },
        { id: 'o160_2', title: '右栏整理第二步', outcomeNote: '已完成', parentId: '' },
        { id: 'o160_3', title: '右栏整理第三步', outcomeNote: '已完成', parentId: '' },
        { id: 'bu160_1', title: '批量整理第一步', outcomeNote: '已完成', parentId: '' },
        { id: 'bu160_2', title: '批量整理第二步', outcomeNote: '已完成', parentId: '' },
        { id: 'bu160_3', title: '批量整理第三步', outcomeNote: '已完成', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '250'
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

    const readDisk = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const findDlg = (id: string) =>
      readDisk()
        .tasks.flatMap((t: { dialogs?: Array<{ id: string }> }) => t.dialogs || [])
        .find((d: { id: string }) => d.id === id);
    const waitForDlg = async (
      id: string,
      pred: (dlg: { id: string; archived?: boolean; outlineAppliedAt?: number; sections?: unknown[] }) => boolean,
      timeout = 6000
    ) => {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        try {
          const d = findDlg(id);
          if (d && pred(d)) return d;
        } catch {
          // state file may be mid-write
        }
        await win.waitForTimeout(80);
      }
      throw new Error('timeout waiting for dialog ' + id);
    };
    const readConfirmButtons = async () =>
      win.locator('#confirm-actions button').evaluateAll((btns) =>
        btns.map((b) => ({ text: (b.textContent || '').trim(), cls: b.className }))
      );

    // 1) 左栏右键归档 4 轮未整理 Session：Esc / 暂不归档 都安全取消且不归档
    await sidebar.locator('.session-head[data-group-key="dlg_160_unsec"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const singleMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(singleMsg.includes('「四轮未整理会话」共有 4 轮记录，尚未整理，不能直接归档。'), `单条拦截提示不符：${singleMsg}`);
    assert.ok(singleMsg.includes('是否现在进行 Session 整理并自动归档？'));
    const singleBtns = await readConfirmButtons();
    assert.deepEqual(singleBtns.map((b) => b.text), ['立即整理并归档', '暂不归档']);
    assert.ok(singleBtns[0].cls.includes('btn-primary'), '确认行动按钮必须是主按钮');
    assert.ok(singleBtns[1].cls.includes('btn-secondary'), '取消按钮必须是次按钮');
    await win.keyboard.press('Escape');
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(findDlg('dlg_160_unsec')?.archived, undefined, 'Esc 取消后不得归档');
    assert.equal(await sidebar.locator('.session-group:not(.is-archived)[data-group-key="dlg_160_unsec"]').count(), 1);

    await sidebar.locator('.session-head[data-group-key="dlg_160_unsec"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-secondary', { hasText: '暂不归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(findDlg('dlg_160_unsec')?.archived, undefined, '点暂不归档后不得归档');

    // 点「立即整理并归档」触发后台 Session 整理并在完成后自动应用（写 outlineAppliedAt + 改标题）且自动归档
    await sidebar.locator('.session-head[data-group-key="dlg_160_unsec"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-primary', { hasText: '立即整理并归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    const appliedDlg = await waitForDlg(
      'dlg_160_unsec',
      (d) => typeof d.outlineAppliedAt === 'number' && d.outlineAppliedAt > 0 && d.archived === true,
      10000
    );
    assert.ok(!Array.isArray(appliedDlg.sections) || appliedDlg.sections.length === 0, '单主题整理结果不应写入分段');
    await sidebar
      .locator('.session-group:not(.is-archived)[data-group-key="dlg_160_unsec"]')
      .waitFor({ state: 'detached', timeout: 5000 });

    // 取消归档恢复操作不受拦截；恢复后因已整理，再次归档也不再弹窗
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    const archivedUnsecHead = sidebar.locator('.archived-list .session-head[data-group-key="dlg_160_unsec"]');
    await archivedUnsecHead.waitFor({ state: 'visible', timeout: 5000 });
    await archivedUnsecHead.click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-unarchive"]').click();
    await waitForDlg('dlg_160_unsec', (d) => !d.archived);
    await win.waitForTimeout(120);
    assert.equal(await win.locator('#modal-confirm').isVisible(), false, '取消归档不得弹出确认');
    await sidebar.locator('.board-filter-tab[data-action="set-session-filter"][data-filter="active"]').click();

    await sidebar.locator('.session-head[data-group-key="dlg_160_unsec"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await waitForDlg('dlg_160_unsec', (d) => d.archived === true);
    await win.waitForTimeout(150);
    assert.equal(await win.locator('#modal-confirm').isVisible(), false, '已完成 Session 整理后再次归档不应再弹窗');

    // 1b) 1 轮短对话（去掉 ≥3 轮限制后）同样拦截并自动完成重命名整理后归档
    await sidebar.locator('.session-head[data-group-key="dlg_160_short"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const shortMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(shortMsg.includes('共有 1 轮记录，尚未整理，不能直接归档。'), `1 轮对话拦截提示不符：${shortMsg}`);
    await win.locator('#confirm-actions .btn-primary', { hasText: '立即整理并归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    const shortApplied = await waitForDlg(
      'dlg_160_short',
      (d) => typeof d.outlineAppliedAt === 'number' && d.outlineAppliedAt > 0 && d.archived === true,
      10000
    );
    assert.equal((shortApplied as { title?: string }).title, 'Session 整理后主线名', '1 轮短对话归档前必须完成 Session 重命名');
    const shortNode = readDisk().tasks[0].nodes.find((n: { id: string }) => n.id === 's160_1');
    assert.equal(shortNode?.title, '梳理历史搜索匹配逻辑', '1 轮短对话归档前必须完成需求指令重命名');

    // 2) 右栏 Session 总览页「归档此 Session」与「同步归档此处」同样拦截并弹窗
    await openSessionOverview(win, sidebar, 'dlg_160_ov');
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(450);
    const dialogFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dialogFrame, 'dialog overview frame should exist');
    const syncArchiveBtn = dialogFrame.locator('#dlg-client-live-strip [data-action="sync-archive-from-client"]');
    await syncArchiveBtn.waitFor({ state: 'visible', timeout: 5000 });

    const toggleArchiveBtn = dialogFrame.locator('[data-action="toggle-archive-dlg"]');
    assert.ok((await toggleArchiveBtn.innerText()).includes('归档'));
    await toggleArchiveBtn.click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const ovMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(ovMsg.includes('「右栏未整理会话」共有 3 轮记录，尚未整理，不能直接归档。'), `右栏拦截提示不符：${ovMsg}`);
    await win.locator('#confirm-actions .btn-secondary', { hasText: '暂不归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.ok((await toggleArchiveBtn.innerText()).includes('归档'), '右栏取消后 Session 应保持活跃');
    assert.equal(findDlg('dlg_160_ov')?.archived, undefined);

    await syncArchiveBtn.click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await win.locator('#confirm-msg').innerText()).includes('尚未整理'));
    await win.locator('#modal-confirm').click({ position: { x: 4, y: 4 } });
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(findDlg('dlg_160_ov')?.archived, undefined, '点击遮罩取消后不得归档');

    // 3) 待办分组（topic ≥3 条）、0 轮空对话、已有分段 Session 均直接归档不弹窗
    await win.locator('#btn-mode-drafts').click();
    await sidebar.waitForFunction(() => document.body.classList.contains('is-drafts-mode'), undefined, { timeout: 5000 });
    await sidebar.locator('.drafts-sidebar-head').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(160);
    const topicHead = sidebar.locator('.session-head[data-group-key="dlg_160_topic"]');
    await topicHead.waitFor({ state: 'visible', timeout: 5000 });
    await topicHead.click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await waitForDlg('dlg_160_topic', (d) => d.archived === true);
    await win.waitForTimeout(120);
    assert.equal(await win.locator('#modal-confirm').isVisible(), false, 'dlg_160_topic 应直接归档且不弹窗');

    await win.locator('#btn-mode-sessions').click();
    await sidebar.waitForFunction(() => !document.body.classList.contains('is-drafts-mode'), undefined, { timeout: 5000 });
    await sidebar.locator('.board-filter-bar').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(160);
    for (const dlgId of ['dlg_160_empty', 'dlg_160_sectioned']) {
      const head = sidebar.locator(`.session-head[data-group-key="${dlgId}"]`);
      await head.waitFor({ state: 'visible', timeout: 5000 });
      await head.click({ button: 'right' });
      await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
      await waitForDlg(dlgId, (d) => d.archived === true);
      await win.waitForTimeout(120);
      assert.equal(await win.locator('#modal-confirm').isVisible(), false, `${dlgId} 应直接归档且不弹窗`);
    }

    // 4) 批量归档原工具已归档（已整理 + 未整理混合）：先归档已整理、未整理保留并弹窗，确认后自动整理并归档
    const batchClientBtn = sidebar.locator('button[data-action="archive-client-archived"]');
    await batchClientBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await batchClientBtn.innerText()).includes('原工具已归档') && (await batchClientBtn.innerText()).includes('3'));
    await sidebar.locator('.session-head[data-group-key="dlg_160_live"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive-client-archived"]').waitFor({
      state: 'visible',
      timeout: 3000
    });
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await win.waitForTimeout(100);

    await batchClientBtn.click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const batchMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(batchMsg.includes('已归档 1 个对话；另有 2 个对话尚未整理，未能归档。'), `批量混合提示不符：${batchMsg}`);
    assert.ok(batchMsg.includes('是否现在为这 2 个对话进行 Session 整理并自动归档？'));
    const batchBtns = await readConfirmButtons();
    assert.deepEqual(batchBtns.map((b) => b.text), ['立即整理并归档', '暂不处理']);
    assert.ok(batchBtns[0].cls.includes('btn-primary'));
    assert.ok(batchBtns[1].cls.includes('btn-secondary'));
    await waitForDlg('dlg_160_batch_ok', (d) => d.archived === true);
    assert.equal(findDlg('dlg_160_batch_unsec')?.archived, undefined, '混合批量中未整理 Session 不得归档');
    assert.equal(findDlg('dlg_160_ov')?.archived, undefined, '混合批量中未整理 Session 不得归档');
    await sidebar
      .locator('.session-group:not(.is-archived)[data-group-key="dlg_160_batch_ok"]')
      .waitFor({ state: 'detached', timeout: 5000 });
    assert.equal(await sidebar.locator('.session-group:not(.is-archived)[data-group-key="dlg_160_batch_unsec"]').count(), 1);

    await win.locator('#confirm-actions .btn-primary', { hasText: '立即整理并归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForDlg(
      'dlg_160_batch_unsec',
      (d) => typeof d.outlineAppliedAt === 'number' && d.outlineAppliedAt > 0 && d.archived === true,
      10000
    );
    await waitForDlg(
      'dlg_160_ov',
      (d) => typeof d.outlineAppliedAt === 'number' && d.outlineAppliedAt > 0 && d.archived === true,
      10000
    );

    assert.deepEqual(errors, []);
  });

  it('IT-161: 左栏活跃区与已归档收起态一键补录，直写不弹清单并保持归档', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it161-sync-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const claudeProjDir = path.join(tmpHome, '.claude', 'projects', '-tmp-demo-it161');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(claudeProjDir, { recursive: true });
    const cwd = '/tmp/demo-it161';

    const sidA1 = '16100001-1111-4111-8111-111111111111';
    const sidA2 = '16100002-2222-4222-8222-222222222222';
    const sidAr1 = '16100003-3333-4333-8333-333333333333';
    const sidAr2 = '16100004-4444-4444-8444-444444444444';
    const logA1 = writeClaudeSessionLog(claudeProjDir, sidA1, cwd, ['活跃甲第一轮', '活跃甲第二轮', '活跃甲第三轮']);
    const logA2 = writeClaudeSessionLog(claudeProjDir, sidA2, cwd, ['活跃乙第一轮', '活跃乙第二轮', '活跃乙第三轮']);
    const logAr1 = writeClaudeSessionLog(claudeProjDir, sidAr1, cwd, ['归档丙第一轮', '归档丙第二轮', '归档丙第三轮']);
    const logAr2 = writeClaudeSessionLog(claudeProjDir, sidAr2, cwd, ['归档丁第一轮', '归档丁第二轮', '归档丁第三轮']);

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_161_sync',
      tasks: [
        {
          id: 'task_161_sync',
          title: '一键补录回归主题',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_161_a1', title: '活跃甲会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidA1, logFilePath: logA1 },
            { id: 'dlg_161_a2', title: '活跃乙会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidA2, logFilePath: logA2 },
            { id: 'dlg_161_ar1', title: '归档丙会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidAr1, logFilePath: logAr1, archived: true },
            { id: 'dlg_161_ar2', title: '归档丁会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidAr2, logFilePath: logAr2, archived: true }
          ],
          nodes: [
            makeE2eNode(now, 'a161_1', 'dlg_161_a1', sidA1, '活跃甲第一轮', { status: 'done' }),
            makeE2eNode(now + 1, 'a161_2', 'dlg_161_a1', sidA1, '活跃甲第二轮', { status: 'todo' }),
            makeE2eNode(now + 2, 'a161_3', 'dlg_161_a2', sidA2, '活跃乙第一轮', { status: 'done' }),
            makeE2eNode(now + 3, 'a161_4', 'dlg_161_a2', sidA2, '活跃乙第二轮', { status: 'todo' }),
            makeE2eNode(now + 4, 'ar161_1', 'dlg_161_ar1', sidAr1, '归档丙第一轮', { status: 'done' }),
            makeE2eNode(now + 5, 'ar161_2', 'dlg_161_ar1', sidAr1, '归档丙第二轮', { status: 'todo' }),
            makeE2eNode(now + 6, 'ar161_3', 'dlg_161_ar2', sidAr2, '归档丁第一轮', { status: 'done' }),
            makeE2eNode(now + 7, 'ar161_4', 'dlg_161_ar2', sidAr2, '归档丁第二轮', { status: 'todo' })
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
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    const readState = (): E2eDiskState => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const countNodes = (dlgId: string) => (readState().tasks[0].nodes || []).filter((n) => n.dialogId === dlgId).length;
    const readSidebarToast = async () => (await sidebar.locator('#toast').innerText().catch(() => '')).trim();

    // 1) 活跃区行动带出现「待补录 2 · 一键补录」；点击后不进入多选、不弹确认清单、直接补录全部并清空标签与行动带按钮
    const headerChip = sidebar.locator('[data-action="one-click-sync-unsynced"]').first();
    await headerChip.waitFor({ state: 'visible', timeout: 8000 });
    assert.ok((await headerChip.innerText()).includes('2') && (await headerChip.innerText()).includes('一键补录'));
    await waitForCondition(
      win,
      async () =>
        (await sidebar.locator('.session-group[data-group-key="dlg_161_a1"] .session-unsynced-pill, .session-group[data-group-key="dlg_161_a1"] .session-expanded-tip.is-unsynced').count()) >= 1 &&
        (await sidebar.locator('.session-group[data-group-key="dlg_161_a2"] .session-unsynced-pill, .session-group[data-group-key="dlg_161_a2"] .session-expanded-tip.is-unsynced').count()) >= 1,
      6000,
      'active groups show 补录 indicators'
    );

    await headerChip.click();
    await waitForCondition(
      win,
      () => countNodes('dlg_161_a1') === 3 && countNodes('dlg_161_a2') === 3,
      8000,
      'active one-click sync writes both dialogs'
    );
    assert.equal(await sidebar.locator('.batch-topbar').count(), 0, '活跃区一键补录不应进入多选模式');
    assert.equal(await win.locator('#modal-batch-sync-prompts').isVisible(), false, '活跃区一键补录不应弹出批量确认清单');
    await waitForCondition(
      win,
      async () => (await readSidebarToast()).includes('✓ 已一键补录 2 个对话'),
      4000,
      'active one-click sync toast'
    );
    const activeToast = await readSidebarToast();
    assert.ok(activeToast.includes('新增 2 轮记录'), `活跃区一键补录 Toast 汇总不符：${activeToast}`);
    await headerChip.waitFor({ state: 'detached', timeout: 8000 });
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_161_a1"] .session-unsynced-pill, .session-group[data-group-key="dlg_161_a1"] .session-expanded-tip.is-unsynced').count(), 0);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_161_a2"] .session-unsynced-pill, .session-group[data-group-key="dlg_161_a2"] .session-expanded-tip.is-unsynced').count(), 0);
    const activeNodes = readState().tasks[0].nodes || [];
    assert.ok(activeNodes.some((n) => n.dialogId === 'dlg_161_a1' && n.promptText === '活跃甲第三轮'));
    assert.ok(activeNodes.some((n) => n.dialogId === 'dlg_161_a2' && n.promptText === '活跃乙第三轮'));

    // 2) 切到已归档页签：工具栏「一键补录 2」直点不进多选不弹清单且保持归档
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    const archQuickBtn = sidebar.locator('#archived-meta-actions [data-action="one-click-sync-archived-unsynced"]');
    await archQuickBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await archQuickBtn.innerText()).trim(), '一键补录 2');
    await archQuickBtn.click();
    await waitForCondition(
      win,
      () => {
        const st = readState();
        const dialogs = st.tasks[0].dialogs || [];
        const ar1 = dialogs.find((d) => d.id === 'dlg_161_ar1');
        const ar2 = dialogs.find((d) => d.id === 'dlg_161_ar2');
        return (
          ar1?.archived === true &&
          ar2?.archived === true &&
          countNodes('dlg_161_ar1') === 3 &&
          countNodes('dlg_161_ar2') === 3
        );
      },
      8000,
      'archived tab one-click sync keeps archived'
    );
    assert.equal(await sidebar.locator('.batch-topbar').count(), 0, '已归档一键补录不应进入多选模式');
    assert.equal(await win.locator('#modal-batch-sync-prompts').isVisible(), false, '已归档一键补录不应弹出批量确认清单');
    await waitForCondition(
      win,
      async () => (await sidebar.locator('#archived-meta-actions [data-action="one-click-sync-archived-unsynced"]').count()) === 0,
      8000,
      'archived quick sync button clears'
    );
    const diskAfter = readState();
    assert.ok((diskAfter.tasks[0].nodes || []).some((n) => n.dialogId === 'dlg_161_ar1' && n.promptText === '归档丙第三轮'));
    assert.ok((diskAfter.tasks[0].nodes || []).some((n) => n.dialogId === 'dlg_161_ar2' && n.promptText === '归档丁第三轮'));

    assert.deepEqual(errors, []);
  });

  it('IT-161: 左栏已归档抽屉展开态一键补录，直写不弹清单并保持归档', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it161-arch-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const claudeProjDir = path.join(tmpHome, '.claude', 'projects', '-tmp-demo-it161-arch');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(claudeProjDir, { recursive: true });
    const cwd = '/tmp/demo-it161-arch';

    const sidActive = '16110001-1111-4111-8111-111111111111';
    const sidE1 = '16110002-2222-4222-8222-222222222222';
    const sidE2 = '16110003-3333-4333-8333-333333333333';
    const logE1 = writeClaudeSessionLog(claudeProjDir, sidE1, cwd, ['展开归档甲一轮', '展开归档甲二轮', '展开归档甲漏三轮']);
    const logE2 = writeClaudeSessionLog(claudeProjDir, sidE2, cwd, ['展开归档乙一轮', '展开归档乙二轮', '展开归档乙漏三轮']);

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_161_arch',
      tasks: [
        {
          id: 'task_161_arch',
          title: '已归档展开态一键补录',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_161_act', title: '活跃普通会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidActive },
            { id: 'dlg_161_e1', title: '展开归档甲', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidE1, logFilePath: logE1, archived: true },
            { id: 'dlg_161_e2', title: '展开归档乙', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidE2, logFilePath: logE2, archived: true }
          ],
          nodes: [
            makeE2eNode(now, 'act161_1', 'dlg_161_act', sidActive, '活跃普通第一轮'),
            makeE2eNode(now + 1, 'e161_1', 'dlg_161_e1', sidE1, '展开归档甲一轮'),
            makeE2eNode(now + 2, 'e161_2', 'dlg_161_e1', sidE1, '展开归档甲二轮'),
            makeE2eNode(now + 3, 'e161_3', 'dlg_161_e2', sidE2, '展开归档乙一轮'),
            makeE2eNode(now + 4, 'e161_4', 'dlg_161_e2', sidE2, '展开归档乙二轮')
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
    win.on('pageerror', (err) => errors.push(err.message));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await waitForPlannerReady(win);
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');

    const readState = (): E2eDiskState => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const countNodes = (dlgId: string) => (readState().tasks[0].nodes || []).filter((n) => n.dialogId === dlgId).length;

    // 切到已归档页签并直接点工具栏「一键补录 2」
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    const archToolbarBtn = sidebar.locator('#archived-meta-actions [data-action="one-click-sync-archived-unsynced"]');
    await archToolbarBtn.waitFor({ state: 'visible', timeout: 8000 });
    assert.equal((await archToolbarBtn.innerText()).trim(), '一键补录 2');
    await archToolbarBtn.click();

    await waitForCondition(
      win,
      () => {
        const st = readState();
        const dialogs = st.tasks[0].dialogs || [];
        const e1 = dialogs.find((d) => d.id === 'dlg_161_e1');
        const e2 = dialogs.find((d) => d.id === 'dlg_161_e2');
        return (
          e1?.archived === true &&
          e2?.archived === true &&
          countNodes('dlg_161_e1') === 3 &&
          countNodes('dlg_161_e2') === 3
        );
      },
      8000,
      'archived expanded one-click sync writes and keeps archived'
    );
    assert.equal(await sidebar.locator('.batch-topbar').count(), 0, '展开态一键补录不应进入多选模式');
    assert.equal(await win.locator('#modal-batch-sync-prompts').isVisible(), false, '展开态一键补录不应弹出批量确认清单');
    assert.equal(await sidebar.locator('.archived-list .session-group[data-group-key="dlg_161_e1"].is-archived').count(), 1);
    assert.equal(await sidebar.locator('.archived-list .session-group[data-group-key="dlg_161_e2"].is-archived').count(), 1);
    await waitForCondition(
      win,
      async () => (await sidebar.locator('#archived-meta-actions [data-action="one-click-sync-archived-unsynced"]').count()) === 0,
      8000,
      'archived expanded one-click button clears'
    );
    const nodesAfter = readState().tasks[0].nodes || [];
    assert.ok(nodesAfter.some((n) => n.dialogId === 'dlg_161_e1' && n.promptText === '展开归档甲漏三轮'));
    assert.ok(nodesAfter.some((n) => n.dialogId === 'dlg_161_e2' && n.promptText === '展开归档乙漏三轮'));

    assert.deepEqual(errors, []);
  });

  it('IT-161: 多任务自动分段批量一键应用默认更新 Session 名，并支持取消勾选保留原名', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it161-outline-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const makeDlgSeed = (suffix: string, oldTitle: string, nodePrefix: string) => ({
      dialog: {
        id: `dlg_161_o${suffix}`,
        title: oldTitle,
        kind: 'dialog',
        aiTool: 'Claude Code',
        sessionId: `16120${suffix.charCodeAt(0)}-1111-4111-8111-11111111111${suffix.charCodeAt(0) % 9}`
      },
      nodes: [
        makeE2eNode(now, `${nodePrefix}_1`, `dlg_161_o${suffix}`, '', `${oldTitle}需求一`),
        makeE2eNode(now + 1, `${nodePrefix}_2`, `dlg_161_o${suffix}`, '', `${oldTitle}需求二`),
        makeE2eNode(now + 2, `${nodePrefix}_3`, `dlg_161_o${suffix}`, '', `${oldTitle}需求三`)
      ]
    });
    const a = makeDlgSeed('a', '旧标题甲', 'oa');
    const b = makeDlgSeed('b', '旧标题乙', 'ob');
    const c = makeDlgSeed('c', '旧标题丙', 'oc');
    const d = makeDlgSeed('d', '旧标题丁', 'od');
    const seed = {
      version: 2,
      activeTaskId: 'task_161_outline',
      tasks: [
        {
          id: 'task_161_outline',
          title: '批量一键应用自动分段',
          firstPrompt: '测试',
          dialogs: [a.dialog, b.dialog, c.dialog, d.dialog],
          nodes: [...a.nodes, ...b.nodes, ...c.nodes, ...d.nodes],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '统一整理标题',
      sections: [
        { title: '阶段一', nodeIds: ['oa_1', 'oa_2', 'ob_1', 'ob_2', 'oc_1', 'oc_2', 'od_1', 'od_2'] },
        { title: '阶段二', nodeIds: ['oa_3', 'ob_3', 'oc_3', 'od_3'] }
      ],
      items: [
        { id: 'oa_1', title: '甲一完成', outcomeNote: '甲一收尾', parentId: '' },
        { id: 'oa_2', title: '甲二完成', outcomeNote: '甲二收尾', parentId: 'oa_1' },
        { id: 'oa_3', title: '甲三完成', outcomeNote: '甲三收尾', parentId: '' },
        { id: 'ob_1', title: '乙一完成', outcomeNote: '乙一收尾', parentId: '' },
        { id: 'ob_2', title: '乙二完成', outcomeNote: '乙二收尾', parentId: 'ob_1' },
        { id: 'ob_3', title: '乙三完成', outcomeNote: '乙三收尾', parentId: '' },
        { id: 'oc_1', title: '丙一完成', outcomeNote: '丙一收尾', parentId: '' },
        { id: 'oc_2', title: '丙二完成', outcomeNote: '丙二收尾', parentId: 'oc_1' },
        { id: 'oc_3', title: '丙三完成', outcomeNote: '丙三收尾', parentId: '' },
        { id: 'od_1', title: '丁一完成', outcomeNote: '丁一收尾', parentId: '' },
        { id: 'od_2', title: '丁二完成', outcomeNote: '丁二收尾', parentId: 'od_1' },
        { id: 'od_3', title: '丁三完成', outcomeNote: '丁三收尾', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '200'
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

    const readState = (): E2eDiskState => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const findDlg = (id: string) => (readState().tasks[0].dialogs || []).find((d) => d.id === id);
    const findNode = (id: string) => (readState().tasks[0].nodes || []).find((n) => n.id === id);
    const triggerOutline = async (dialogId: string) => {
      await sidebar.locator(`.session-head[data-group-key="${dialogId}"]`).click({ button: 'right' });
      await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
      await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();
    };
    const waitTopReadyCount = async (count: number) => {
      await waitForCondition(
        win,
        async () => {
          const pill = win.locator('#btn-outline-jobs-pill');
          const cls = (await pill.getAttribute('class')) || '';
          if (!cls.includes('is-ready')) return false;
          const txt = await pill.innerText();
          return txt.includes(`(${count})`);
        },
        8000,
        `top outline ready pill (${count})`
      );
    };

    // 场景 1：默认勾选「同时更新 Session 名称」
    await triggerOutline('dlg_161_oa');
    await triggerOutline('dlg_161_ob');
    await waitTopReadyCount(2);
    await win.locator('#btn-outline-jobs-pill').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'visible', timeout: 3000 });

    const applyAllBtn = win.locator('#outline-popover-apply-all');
    assert.equal((await applyAllBtn.innerText()).trim(), '✓ 一键全部应用 (2)');
    assert.ok((await applyAllBtn.getAttribute('class') || '').includes('primary'), '一键全部应用必须是浮层唯一主按钮');
    const reviewBtn = win.locator('#outline-popover-review-next');
    assert.equal((await reviewBtn.innerText()).trim(), '👀 依次预览 (2)');
    assert.ok(!(await reviewBtn.getAttribute('class') || '').split(/\s+/).includes('primary'), '依次预览应降为次按钮');
    const titleCheckbox = win.locator('#outline-popover-apply-title');
    await titleCheckbox.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await titleCheckbox.isChecked(), true, '同时更新 Session 名称默认必须勾选');
    assert.ok((await win.locator('#outline-jobs-popover').innerText()).includes('同时更新 Session 名称'));

    await applyAllBtn.click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'hidden', timeout: 3000 });
    await waitForCondition(
      win,
      () => {
        const da = findDlg('dlg_161_oa');
        const db = findDlg('dlg_161_ob');
        return Boolean(
          da?.sections?.length === 2 &&
          db?.sections?.length === 2 &&
          da.title === '统一整理标题' &&
          db.title === '统一整理标题' &&
          typeof da.outlineAppliedAt === 'number' &&
          typeof db.outlineAppliedAt === 'number'
        );
      },
      8000,
      'default batch apply with session titles updated'
    );
    const daAfter = findDlg('dlg_161_oa');
    const dbAfter = findDlg('dlg_161_ob');
    assert.deepEqual((daAfter?.sections || []).map((s) => s.title), ['阶段一', '阶段二']);
    assert.deepEqual((dbAfter?.sections || []).map((s) => s.title), ['阶段一', '阶段二']);
    assert.equal(daAfter?.outlineNodeCount, 3);
    assert.equal(dbAfter?.outlineNodeCount, 3);
    assert.equal(findNode('oa_1')?.title, '甲一完成');
    assert.equal(findNode('oa_2')?.title, '甲二完成');
    assert.equal(findNode('oa_2')?.parentId, 'oa_1');
    assert.equal(findNode('oa_3')?.title, '甲三完成');
    assert.equal(findNode('ob_1')?.title, '乙一完成');
    assert.equal(findNode('ob_2')?.parentId, 'ob_1');
    await waitForCondition(
      win,
      async () =>
        (await sidebar.locator('.session-group[data-group-key="dlg_161_oa"] .session-id-label').innerText()).trim() === '统一整理标题' &&
        (await sidebar.locator('.session-group[data-group-key="dlg_161_ob"] .session-id-label').innerText()).trim() === '统一整理标题',
      6000,
      'sidebar shows updated session titles'
    );
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_161_oa"] .session-unsectioned-pill').count(), 0);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_161_ob"] .session-unsectioned-pill').count(), 0);
    await win.locator('#btn-outline-jobs-pill').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForCondition(
      win,
      async () => {
        const toast = await sidebar.locator('#toast').innerText().catch(() => '');
        return toast.includes('✓ 已一键应用 2 个对话的 Session 整理');
      },
      4000,
      'batch apply default toast'
    );

    // 场景 2：手动取消勾选「同时更新 Session 名称」并重绘浮层保留勾选态 -> 分段生效但保留原名称
    await triggerOutline('dlg_161_oc');
    await triggerOutline('dlg_161_od');
    await waitTopReadyCount(2);
    await win.locator('#btn-outline-jobs-pill').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'visible', timeout: 3000 });
    const titleCheckbox2 = win.locator('#outline-popover-apply-title');
    await titleCheckbox2.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await titleCheckbox2.isChecked(), true);
    await titleCheckbox2.uncheck();
    // 收起并重新打开浮层，触发重绘后保持未勾选态
    await win.locator('#btn-outline-jobs-pill').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'hidden', timeout: 3000 });
    await win.locator('#btn-outline-jobs-pill').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await win.locator('#outline-popover-apply-title').isChecked(), false, '浮层重绘后应保留取消勾选态');
    await win.locator('#outline-popover-apply-all').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'hidden', timeout: 3000 });
    await waitForCondition(
      win,
      () => {
        const dc = findDlg('dlg_161_oc');
        const dd = findDlg('dlg_161_od');
        return Boolean(
          dc?.sections?.length === 2 &&
          dd?.sections?.length === 2 &&
          typeof dc.outlineAppliedAt === 'number' &&
          typeof dd.outlineAppliedAt === 'number'
        );
      },
      8000,
      'unchecked batch apply writes sections for c and d'
    );
    assert.equal(findDlg('dlg_161_oc')?.title, '旧标题丙', '取消勾选后必须保留原 Session 名称');
    assert.equal(findDlg('dlg_161_od')?.title, '旧标题丁', '取消勾选后必须保留原 Session 名称');
    assert.equal(findNode('oc_1')?.title, '丙一完成');
    assert.equal(findNode('oc_2')?.parentId, 'oc_1');
    assert.equal(findNode('od_2')?.parentId, 'od_1');
    assert.equal(findNode('od_3')?.title, '丁三完成');
    await waitForCondition(
      win,
      async () =>
        (await sidebar.locator('.session-group[data-group-key="dlg_161_oc"] .session-id-label').innerText()).trim() === '旧标题丙' &&
        (await sidebar.locator('.session-group[data-group-key="dlg_161_od"] .session-id-label').innerText()).trim() === '旧标题丁',
      6000,
      'sidebar keeps old session titles'
    );
    await win.locator('#btn-outline-jobs-pill').waitFor({ state: 'hidden', timeout: 5000 });

    assert.deepEqual(errors, []);
  });

  it('IT-161: 单条预览弹窗一键应用全部联动，一次应用当前与其余全部就绪方案', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it161-modal-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_161_modal',
      tasks: [
        {
          id: 'task_161_modal',
          title: '预览弹窗一键应用全部',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_161_ma', title: '旧标题预览甲', kind: 'dialog', aiTool: 'Claude Code', sessionId: '16130001-1111-4111-8111-111111111111' },
            { id: 'dlg_161_mb', title: '旧标题预览乙', kind: 'dialog', aiTool: 'Claude Code', sessionId: '16130002-2222-4222-8222-222222222222' }
          ],
          nodes: [
            makeE2eNode(now, 'ma_1', 'dlg_161_ma', '', '预览甲需求一'),
            makeE2eNode(now + 1, 'ma_2', 'dlg_161_ma', '', '预览甲需求二'),
            makeE2eNode(now + 2, 'ma_3', 'dlg_161_ma', '', '预览甲需求三'),
            makeE2eNode(now + 3, 'mb_1', 'dlg_161_mb', '', '预览乙需求一'),
            makeE2eNode(now + 4, 'mb_2', 'dlg_161_mb', '', '预览乙需求二'),
            makeE2eNode(now + 5, 'mb_3', 'dlg_161_mb', '', '预览乙需求三')
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '预览统一整理名',
      sections: [
        { title: '前段', nodeIds: ['ma_1', 'ma_2', 'mb_1', 'mb_2'] },
        { title: '后段', nodeIds: ['ma_3', 'mb_3'] }
      ],
      items: [
        { id: 'ma_1', title: '预览甲一', outcomeNote: '甲一完成', parentId: '' },
        { id: 'ma_2', title: '预览甲二', outcomeNote: '甲二完成', parentId: 'ma_1' },
        { id: 'ma_3', title: '预览甲三', outcomeNote: '甲三完成', parentId: '' },
        { id: 'mb_1', title: '预览乙一', outcomeNote: '乙一完成', parentId: '' },
        { id: 'mb_2', title: '预览乙二', outcomeNote: '乙二完成', parentId: 'mb_1' },
        { id: 'mb_3', title: '预览乙三', outcomeNote: '乙三完成', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '200'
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

    const readState = (): E2eDiskState => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const findDlg = (id: string) => (readState().tasks[0].dialogs || []).find((d) => d.id === id);
    const triggerOutline = async (dialogId: string) => {
      await sidebar.locator(`.session-head[data-group-key="${dialogId}"]`).click({ button: 'right' });
      await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
      await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();
    };

    await triggerOutline('dlg_161_ma');
    await triggerOutline('dlg_161_mb');
    await waitForCondition(
      win,
      async () => {
        const pill = win.locator('#btn-outline-jobs-pill');
        const cls = (await pill.getAttribute('class')) || '';
        return cls.includes('is-ready') && (await pill.innerText()).includes('(2)');
      },
      8000,
      'both outlines ready'
    );
    await win.locator('#btn-outline-jobs-pill').click();
    await win.locator('#outline-jobs-popover').waitFor({ state: 'visible', timeout: 3000 });
    await win.locator('#outline-popover-review-next').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });

    // 当前预览来自已有旧标题的 Session：单条复选框默认未勾选，但弹窗一键应用全部仍按批量默认更新名称
    assert.equal(await win.locator('#outline-opt-dialog-title').isChecked(), false);
    const modalApplyAll = win.locator('#outline-modal-apply-all');
    await modalApplyAll.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal((await modalApplyAll.innerText()).trim(), '一键应用全部 (2)');
    await modalApplyAll.click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });

    await waitForCondition(
      win,
      () => {
        const da = findDlg('dlg_161_ma');
        const db = findDlg('dlg_161_mb');
        return Boolean(
          da?.sections?.length === 2 &&
          db?.sections?.length === 2 &&
          typeof da.outlineAppliedAt === 'number' &&
          typeof db.outlineAppliedAt === 'number'
        );
      },
      8000,
      'modal apply-all applies current and remaining outlines'
    );
    assert.equal(findDlg('dlg_161_ma')?.title, '预览统一整理名');
    assert.equal(findDlg('dlg_161_mb')?.title, '预览统一整理名');
    assert.equal((readState().tasks[0].nodes || []).find((n) => n.id === 'ma_2')?.parentId, 'ma_1');
    assert.equal((readState().tasks[0].nodes || []).find((n) => n.id === 'mb_2')?.parentId, 'mb_1');
    assert.equal((readState().tasks[0].nodes || []).find((n) => n.id === 'ma_3')?.title, '预览甲三');
    assert.equal((readState().tasks[0].nodes || []).find((n) => n.id === 'mb_1')?.title, '预览乙一');
    await win.locator('#btn-outline-jobs-pill').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_161_ma"] .session-unsectioned-pill').count(), 0);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_161_mb"] .session-unsectioned-pill').count(), 0);

    assert.deepEqual(errors, []);
  });

  it('IT-164: 多选一键归档选中 Session（已分段/短对话立即归档，未分段自动分段默认更新名称并归档，不重跑已就绪方案）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it164-'));
    tempDirs.push(tmpHome);
    const stateDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(stateDir, { recursive: true });
    const stateFile = path.join(stateDir, 'planner-state.json');
    const now = Date.now();

    const makeNode = (id: string, dialogId: string, title: string, sectionId?: string) => ({
      id,
      dialogId,
      ...(sectionId ? { sectionId } : {}),
      title,
      prompt: `需求内容：${title}`,
      status: 'done',
      createdAt: now,
      updatedAt: now
    });

    fs.writeFileSync(
      stateFile,
      JSON.stringify(
        {
          version: 1,
          activeTaskId: 'task_164',
          tasks: [
            {
              id: 'task_164',
              title: 'IT-164 一键归档选中验证',
              createdAt: now,
              updatedAt: now,
              dialogs: [
                {
                  id: 'dlg_164_done',
                  title: '已有分段对话',
                  aiTool: 'Claude Code',
                  sessionId: 'sid-164-done',
                  sections: [{ id: 'sec_existing', title: '已有阶段' }]
                },
                {
                  id: 'dlg_164_org_short',
                  title: '已整理单轮对话',
                  aiTool: 'Codex',
                  sessionId: 'sid-164-org-short',
                  outlineAppliedAt: now - 5000,
                  outlineNodeCount: 1
                },
                {
                  id: 'dlg_164_short',
                  title: 'Chat History Search UI Analysis',
                  aiTool: 'Antigravity',
                  sessionId: 'sid-164-short'
                },
                {
                  id: 'dlg_164_unsec_named',
                  title: '保留我的自定义名',
                  aiTool: 'Antigravity',
                  sessionId: 'sid-164-named'
                },
                {
                  id: 'dlg_164_unsec_unnamed',
                  title: '',
                  aiTool: 'Claude Code',
                  sessionId: 'sid-164-unnamed'
                },
                {
                  id: 'dlg_164_ready',
                  title: '',
                  aiTool: 'Codex',
                  sessionId: 'sid-164-ready'
                },
                {
                  id: 'dlg_164_archived',
                  title: '原本已归档',
                  aiTool: 'Claude Code',
                  sessionId: 'sid-164-arch',
                  archived: true,
                  sections: [{ id: 'sec_arch', title: '已归档段' }]
                }
              ],
              nodes: [
                makeNode('d164_1', 'dlg_164_done', '已有分段第一轮', 'sec_existing'),
                makeNode('d164_2', 'dlg_164_done', '已有分段第二轮', 'sec_existing'),
                makeNode('d164_3', 'dlg_164_done', '已有分段第三轮', 'sec_existing'),
                makeNode('os164_1', 'dlg_164_org_short', '已整理单轮需求'),
                makeNode('s164_1', 'dlg_164_short', '逻辑要再梳理一下，比如这里我搜索的是浏览器'),
                makeNode('n164_1', 'dlg_164_unsec_named', '命名未整理一'),
                makeNode('n164_2', 'dlg_164_unsec_named', '命名未整理二'),
                makeNode('n164_3', 'dlg_164_unsec_named', '命名未整理三'),
                makeNode('u164_1', 'dlg_164_unsec_unnamed', '未命名未整理一'),
                makeNode('u164_2', 'dlg_164_unsec_unnamed', '未命名未整理二'),
                makeNode('u164_3', 'dlg_164_unsec_unnamed', '未命名未整理三'),
                makeNode('r164_1', 'dlg_164_ready', '已就绪一'),
                makeNode('r164_2', 'dlg_164_ready', '已就绪二'),
                makeNode('r164_3', 'dlg_164_ready', '已就绪三'),
                makeNode('a164_1', 'dlg_164_archived', '已归档条目', 'sec_arch')
              ]
            }
          ]
        },
        null,
        2
      )
    );

    const mockOutlineJson = JSON.stringify({
      summary: 'AI 自动整理主线名',
      sections: [
        { title: '第一阶段', nodeIds: ['n164_1', 'n164_2', 'u164_1', 'u164_2', 'r164_1', 'r164_2'] },
        { title: '第二阶段', nodeIds: ['n164_3', 'u164_3', 'r164_3'] }
      ],
      items: [
        { id: 's164_1', title: '梳理历史搜索匹配逻辑', outcomeNote: '完成一轮重命名', parentId: '' },
        { id: 'n164_1', title: '命名主线一', outcomeNote: '完成一', parentId: '' },
        { id: 'n164_2', title: '命名追问二', outcomeNote: '完成二', parentId: 'n164_1' },
        { id: 'n164_3', title: '命名收口三', outcomeNote: '完成三', parentId: '' },
        { id: 'u164_1', title: '无名主线一', outcomeNote: '无名一', parentId: '' },
        { id: 'u164_2', title: '无名追问二', outcomeNote: '无名二', parentId: 'u164_1' },
        { id: 'u164_3', title: '无名收口三', outcomeNote: '无名三', parentId: '' },
        { id: 'r164_1', title: '就绪主线一', outcomeNote: '就绪一', parentId: '' },
        { id: 'r164_2', title: '就绪追问二', outcomeNote: '就绪二', parentId: 'r164_1' },
        { id: 'r164_3', title: '就绪收口三', outcomeNote: '就绪三', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '280'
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

    const readState = (): E2eDiskState => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const findDlg = (id: string) => (readState().tasks[0].dialogs || []).find((d) => d.id === id);

    // 1. 先让 dlg_164_ready 生成一条已就绪（待预览）的方案，验证一键归档时直接应用不重跑
    await sidebar.locator('.session-head[data-group-key="dlg_164_ready"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();
    await waitForCondition(
      win,
      async () => {
        const pill = win.locator('#btn-outline-jobs-pill');
        const cls = (await pill.getAttribute('class')) || '';
        return cls.includes('is-ready');
      },
      8000,
      'dlg_164_ready outline should become ready'
    );

    // 2. 进入左栏多选模式，核验按钮禁用与动态文案切换
    await sidebar.locator('[data-action="enter-batch-select"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 3000 });
    const archBtn = sidebar.locator('[data-action="run-batch-archive"]');
    assert.equal(await archBtn.isDisabled(), true, '未勾选对话时归档按钮应禁用');
    assert.equal((await archBtn.innerText()).trim(), '📦 归档选中');

    // 先只勾选已有分段 + 已整理单轮 -> 显示「📦 归档选中 (2)」
    await sidebar.locator('.session-head[data-group-key="dlg_164_done"]').click();
    await sidebar.locator('.session-head[data-group-key="dlg_164_org_short"]').click();
    assert.equal(await archBtn.isDisabled(), false);
    assert.equal((await archBtn.innerText()).trim(), '📦 归档选中 (2)');

    // 再勾上 1 轮未整理 + 2 个 3 轮未整理 + 1 个已就绪未整理 -> 动态切换为「📦 整理并归档 (6)」
    await sidebar.locator('.session-head[data-group-key="dlg_164_short"]').click();
    await sidebar.locator('.session-head[data-group-key="dlg_164_unsec_named"]').click();
    await sidebar.locator('.session-head[data-group-key="dlg_164_unsec_unnamed"]').click();
    await sidebar.locator('.session-head[data-group-key="dlg_164_ready"]').click();
    assert.equal((await archBtn.innerText()).trim(), '📦 整理并归档 (6)');

    // 3. 点击一键归档：直接退出多选，不弹确认框拦截
    await archBtn.click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(await win.locator('#modal-confirm.open').count(), 0, '一键归档选中不应弹确认框拦截');

    // 已有分段、已整理单轮、已有 ready 方案的 3 个对话应立即归档（且 ready 方案已直接应用）
    await waitForCondition(
      win,
      () => {
        const dDone = findDlg('dlg_164_done');
        const dOrgShort = findDlg('dlg_164_org_short');
        const dReady = findDlg('dlg_164_ready');
        return Boolean(
          dDone?.archived &&
          dOrgShort?.archived &&
          dReady?.archived &&
          dReady?.sections?.length === 2 &&
          dReady?.title === 'AI 自动整理主线名'
        );
      },
      5000,
      'eligible and ready dialogs should archive immediately'
    );

    // 4. 等待其余 3 个未整理对话（含 1 轮短对话）后台 Session 整理并自动归档完成
    await waitForCondition(
      win,
      () => {
        const dShort = findDlg('dlg_164_short');
        const dNamed = findDlg('dlg_164_unsec_named');
        const dUnnamed = findDlg('dlg_164_unsec_unnamed');
        return Boolean(
          dShort?.archived &&
          dNamed?.archived &&
          dUnnamed?.archived &&
          dNamed?.sections?.length === 2 &&
          dUnnamed?.sections?.length === 2 &&
          typeof dShort?.outlineAppliedAt === 'number' &&
          typeof dNamed?.outlineAppliedAt === 'number' &&
          typeof dUnnamed?.outlineAppliedAt === 'number'
        );
      },
      12000,
      'unorganized dialogs (including 1-round) should auto-organize and auto-archive'
    );

    // 校验命名策略：Session 整理并归档默认统一更新为 AI 提炼的 Session 名称，且 1 轮短对话标题、缩进与短标题均已生效
    assert.equal(findDlg('dlg_164_short')?.title, 'AI 自动整理主线名');
    assert.equal(findDlg('dlg_164_unsec_named')?.title, 'AI 自动整理主线名');
    assert.equal(findDlg('dlg_164_unsec_unnamed')?.title, 'AI 自动整理主线名');
    const nodesAfter = readState().tasks[0].nodes || [];
    assert.equal(nodesAfter.find((n) => n.id === 's164_1')?.title, '梳理历史搜索匹配逻辑');
    assert.equal(nodesAfter.find((n) => n.id === 'n164_2')?.parentId, 'n164_1');
    assert.equal(nodesAfter.find((n) => n.id === 'u164_2')?.parentId, 'u164_1');
    assert.equal(nodesAfter.find((n) => n.id === 'r164_2')?.parentId, 'r164_1');

    // 顶部 AI 任务队列应已清空（自动应用归档后不再残留在待预览队列中）
    await win.locator('#btn-outline-jobs-pill').waitFor({ state: 'hidden', timeout: 5000 });
    // 顶部通知卡片应显示一键归档完成文案，且不出现误导性的「依次预览」按钮
    const doneCard = win.locator('#alert-stack .alert-card').last();
    const doneCardText = await doneCard.innerText();
    assert.ok(
      doneCardText.includes('一键归档完成') && doneCardText.includes('已整理并归档 3 个对话'),
      `expected batch auto-archive completion card, got: ${doneCardText}`
    );
    assert.equal(await doneCard.locator('button', { hasText: '预览' }).count(), 0);

    // 已归档筛选页签应包含全部 7 个已归档对话
    assert.equal((await sidebar.locator('#filter-cnt-archived').innerText()).trim(), '7', 'expected 7 archived dialogs in archived tab');

    assert.deepEqual(errors, []);
  });

  it('IT-171: 已整理 Session 后续只要新增 ≥1 轮需求指令（已同步或原对话未补录），即重新标为未整理并拦截归档，重新整理后才归档', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it171-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const claudeProjDir = path.join(tmpHome, '.claude', 'projects', '-tmp-demo-it171');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(claudeProjDir, { recursive: true });

    const sidAdded = '17100001-1111-4111-8111-111111111111';
    const sidUnsynced = '17100002-2222-4222-8222-222222222222';
    const sidBatch = '17100003-3333-4333-8333-333333333333';
    const cwd = '/tmp/demo-it171';

    const logAdded = writeClaudeSessionLog(claudeProjDir, sidAdded, cwd, [
      '第一轮：实现基础导出',
      '第二轮：补充导出测试',
      '第三轮：新增导出后校验逻辑'
    ]);
    const logUnsynced = writeClaudeSessionLog(claudeProjDir, sidUnsynced, cwd, [
      '第一轮：梳理登录拦截',
      '第二轮：修复跳转回跳',
      '第三轮：原对话续聊的新需求指令'
    ]);
    const logBatch = writeClaudeSessionLog(claudeProjDir, sidBatch, cwd, [
      '多选会话第一轮',
      '多选会话第二轮新增指令'
    ]);

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_171',
      tasks: [
        {
          id: 'task_171',
          title: 'IT-171 整理后新增指令拦截归档',
          projectPath: cwd,
          firstPrompt: '测试',
          dialogs: [
            {
              id: 'dlg_171_added',
              title: '已整理又新增1轮的会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: sidAdded,
              logFilePath: logAdded,
              sections: [{ id: 'sec_171_1', title: '初始阶段' }],
              outlineAppliedAt: now - 60_000,
              outlineNodeCount: 2,
              outlineNodeIds: ['n171_a1', 'n171_a2']
            },
            {
              id: 'dlg_171_unsynced',
              title: '已整理但原日志续聊1轮',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: sidUnsynced,
              logFilePath: logUnsynced,
              outlineAppliedAt: now - 60_000,
              outlineNodeCount: 2,
              outlineNodeIds: ['n171_u1', 'n171_u2']
            },
            {
              id: 'dlg_171_batch',
              title: '多选已整理加1轮会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: sidBatch,
              logFilePath: logBatch,
              outlineAppliedAt: now - 60_000,
              outlineNodeCount: 1,
              outlineNodeIds: ['n171_b1']
            }
          ],
          nodes: [
            makeE2eNode(now - 5000, 'n171_a1', 'dlg_171_added', sidAdded, '第一轮：实现基础导出', { sectionId: 'sec_171_1' }),
            makeE2eNode(now - 4000, 'n171_a2', 'dlg_171_added', sidAdded, '第二轮：补充导出测试', { sectionId: 'sec_171_1' }),
            makeE2eNode(now - 1000, 'n171_a3', 'dlg_171_added', sidAdded, '第三轮：新增导出后校验逻辑'),
            makeE2eNode(now - 5000, 'n171_u1', 'dlg_171_unsynced', sidUnsynced, '第一轮：梳理登录拦截'),
            makeE2eNode(now - 4000, 'n171_u2', 'dlg_171_unsynced', sidUnsynced, '第二轮：修复跳转回跳'),
            makeE2eNode(now - 5000, 'n171_b1', 'dlg_171_batch', sidBatch, '多选会话第一轮'),
            makeE2eNode(now - 1000, 'n171_b2', 'dlg_171_batch', sidBatch, '多选会话第二轮新增指令')
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '重新整理后的 Session 主线名',
      realNeed: '补齐续聊新增指令后的完整上下文',
      contextSummary: '• 最终结论：已把续聊新增轮次纳入整理并归档',
      sections: [],
      items: [
        { id: 'n171_a1', title: '实现基础导出', outcomeNote: '完成基础导出', parentId: '' },
        { id: 'n171_a2', title: '补充导出测试', outcomeNote: '覆盖单测', parentId: '' },
        { id: 'n171_a3', title: '新增导出后校验逻辑', outcomeNote: '新增续聊校验', parentId: '' },
        { id: 'n171_u1', title: '梳理登录拦截', outcomeNote: '定位问题', parentId: '' },
        { id: 'n171_u2', title: '修复跳转回跳', outcomeNote: '完成修复', parentId: '' },
        { id: 'n171_b1', title: '多选第一轮整理', outcomeNote: '已完成', parentId: '' },
        { id: 'n171_b2', title: '多选第二轮新增整理', outcomeNote: '纳入新指令', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '180'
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
    const readDisk = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const findDlg = (id: string) => readDisk().tasks[0].dialogs.find((d: { id: string }) => d.id === id);

    // 1) 左栏：已整理又新增 1 轮的会话（即便已有 sections）必须显示「未整理」，展开提示显示「整理后新增 1 轮 · 重新 Session 整理」
    const addedExpandedTip = sidebar.locator('.session-group[data-group-key="dlg_171_added"] .session-expanded-tip.is-unsectioned');
    const addedCollapsedPill = sidebar.locator('.session-group[data-group-key="dlg_171_added"] .session-unsectioned-pill');
    const isAddedExpanded = (await addedExpandedTip.count()) > 0;
    if (isAddedExpanded) {
      assert.equal((await addedExpandedTip.innerText()).trim(), '整理后新增 1 轮 · 重新 Session 整理');
    } else {
      assert.equal((await addedCollapsedPill.innerText()).trim(), '未整理');
    }

    // 2) 打开总览页：状态徽章不得再误报「已整理」，应准确显示「未整理 · 整理后新增 1 轮」
    await openSessionOverview(win, sidebar, 'dlg_171_added');
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(300);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    const badgeText = (await dlgFrame.locator('#dlg-subline-status').innerText()).trim();
    assert.equal(badgeText, '未整理 · 整理后新增 1 轮', `总览页徽章应准确标出整理后新增，实际为：${badgeText}`);
    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await closeInspector(win, sidebar);
    }

    // 3) 右键归档已整理又新增 1 轮的会话 -> 拦截弹窗提示整理后新增 1 轮 -> 确认后重新整理并归档
    await sidebar.locator('.session-head[data-group-key="dlg_171_added"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const addedConfirmMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(
      addedConfirmMsg.includes('整理后又新增了 1 轮需求指令，不再视为已整理，不能直接归档'),
      `新增 1 轮拦截文案不符：${addedConfirmMsg}`
    );
    await win.locator('#confirm-actions .btn-primary', { hasText: '立即整理并归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForCondition(
      win,
      () => {
        const d = findDlg('dlg_171_added');
        return Boolean(d?.archived === true && d?.outlineNodeCount === 3 && Array.isArray(d?.outlineNodeIds) && d.outlineNodeIds.includes('n171_a3'));
      },
      10000,
      'dlg_171_added should re-organize (count=3, includes n171_a3) and archive'
    );

    // 4) 已整理但原对话续聊了 1 轮尚未补录 -> 右键直接归档也必须拦截 -> 点确认后自动补录第 3 轮；
    //    若 AI 返回的方案漏掉新补录节点，不得把它悄悄计入已整理，也不能自动归档
    await sidebar.locator('.session-head[data-group-key="dlg_171_unsynced"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const unsyncConfirmMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(
      unsyncConfirmMsg.includes('整理后原对话又新增了 1 轮需求指令，不再视为已整理，不能直接归档'),
      `原对话未补录新指令拦截文案不符：${unsyncConfirmMsg}`
    );
    await win.locator('#confirm-actions .btn-primary', { hasText: '立即整理并归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForCondition(
      win,
      () => {
        const disk = readDisk();
        const d = disk.tasks[0].dialogs.find((x: { id: string }) => x.id === 'dlg_171_unsynced');
        const nodes = (disk.tasks[0].nodes || []).filter((n: { dialogId: string }) => n.dialogId === 'dlg_171_unsynced');
        return Boolean(
          d?.archived === undefined &&
          typeof d?.outlineAppliedAt === 'number' &&
          d?.outlineNodeCount === 2 &&
          Array.isArray(d?.outlineNodeIds) &&
          d.outlineNodeIds.length === 2 &&
          nodes.length === 3 &&
          nodes.some((n: { promptText?: string }) => n.promptText === '第三轮：原对话续聊的新需求指令')
        );
      },
      10000,
      'dlg_171_unsynced should backfill 3rd turn, cover only AI-returned nodes, and cancel auto-archive'
    );

    // 5) 多选模式勾选「已整理又加 1 轮」会话 -> 按钮必须显示「📦 整理并归档 (1)」，点击后重新整理再归档
    await sidebar.locator('[data-action="enter-batch-select"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('.session-batch-cb[data-group-key="dlg_171_batch"]').check();
    const batchArchiveBtn = sidebar.locator('[data-action="run-batch-archive"]');
    assert.equal((await batchArchiveBtn.innerText()).trim(), '📦 整理并归档 (1)');
    await batchArchiveBtn.click();
    await waitForCondition(
      win,
      () => {
        const d = findDlg('dlg_171_batch');
        return Boolean(d?.archived === true && d?.outlineNodeCount === 2 && Array.isArray(d?.outlineNodeIds) && d.outlineNodeIds.includes('n171_b2'));
      },
      10000,
      'batch archive should re-organize dlg_171_batch before archiving'
    );

    assert.deepEqual(errors, []);
  });

  it('IT-173: sync modal highlights unmatched local sent records (default unchecked) for optional cleanup, catches orphan-only drift, preserves unsent drafts, and warns in batch sync', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it173-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const sidMixed = 'f3d8bab3-9df2-4ae8-bed8-d6fc4545931d';
    const sidOrphanOnly = 'a1b2c3d4-1111-4222-8333-444444444444';
    const mixedLogDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sidMixed, '.system_generated', 'logs');
    const orphanLogDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sidOrphanOnly, '.system_generated', 'logs');
    fs.mkdirSync(mixedLogDir, { recursive: true });
    fs.mkdirSync(orphanLogDir, { recursive: true });

    const mixedLogPath = path.join(mixedLogDir, 'transcript.jsonl');
    fs.writeFileSync(
      mixedLogPath,
      [
        // Old rolled-back step 0 (discarded by Antigravity rollback)
        JSON.stringify({
          step_index: 0,
          type: 'USER_INPUT',
          created_at: '2026-12-14T09:25:06Z',
          content: '<USER_REQUEST>\n我的antigravity任务做完，经常不弹窗了，是吗\n</USER_REQUEST>'
        }),
        JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '通知策略已调整' }),
        // Actual session timeline after rewind/edit at step 0
        JSON.stringify({
          step_index: 0,
          type: 'USER_INPUT',
          created_at: '2026-12-15T03:34:56Z',
          content: '<USER_REQUEST>\n软件里的session对话，应该展示session id，点一下自动复制\n</USER_REQUEST>'
        }),
        JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '已增加 session id 点击复制' }),
        JSON.stringify({
          step_index: 2,
          type: 'USER_INPUT',
          created_at: '2026-12-19T02:43:05Z',
          content: '<USER_REQUEST>\n有新对话是啥意思，我都忘了这个功能\n</USER_REQUEST>'
        }),
        JSON.stringify({ step_index: 3, type: 'PLANNER_RESPONSE', content: '用来提示上次分析后又有新增轮次' }),
        JSON.stringify({
          step_index: 4,
          type: 'USER_INPUT',
          created_at: '2026-12-19T02:43:51Z',
          content: '<USER_REQUEST>\n去掉吧\n</USER_REQUEST>'
        }),
        JSON.stringify({ step_index: 5, type: 'PLANNER_RESPONSE', content: '已全部去掉' })
      ].join('\n'),
      'utf8'
    );

    const orphanOnlyLogPath = path.join(orphanLogDir, 'transcript.jsonl');
    fs.writeFileSync(
      orphanOnlyLogPath,
      [
        JSON.stringify({
          step_index: 0,
          type: 'USER_INPUT',
          created_at: '2026-12-19T03:00:00Z',
          content: '<USER_REQUEST>\n帮我整理一下导出脚本的参数校验\n</USER_REQUEST>'
        }),
        JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '已整理完成' })
      ].join('\n'),
      'utf8'
    );

    const now = Date.now();
    const seededState = {
      version: 2,
      activeTaskId: 't_173',
      tasks: [
        {
          id: 't_173',
          title: 'IT-173 同步多余记录排查',
          description: '',
          tags: [],
          projectPaths: [tmpHome],
          dialogs: [
            {
              id: 'dlg_173_mixed',
              title: '混合补录与残留会话',
              kind: 'dialog',
              sessionId: sidMixed,
              aiTool: 'Antigravity',
              logFilePath: mixedLogPath,
              sections: []
            },
            {
              id: 'dlg_173_orphan_only',
              title: '仅有残留记录会话',
              kind: 'dialog',
              sessionId: sidOrphanOnly,
              aiTool: 'Antigravity',
              logFilePath: orphanOnlyLogPath,
              sections: []
            }
          ],
          nodes: [
            {
              id: 'n173_rolled',
              title: 'Antigravity 不弹窗：通知策略叠加系统横幅',
              promptText: '我的antigravity任务做完，经常不弹窗了，是吗',
              isSentLocked: true,
              status: 'done',
              dialogId: 'dlg_173_mixed',
              sessionId: sidMixed,
              attachments: [],
              updatedAt: now - 5000
            },
            {
              id: 'n173_keep',
              title: '会话加 session id 标签，点一下自动复制',
              promptText: '软件里的session对话，应该展示session id，点一下自动复制',
              isSentLocked: true,
              status: 'done',
              dialogId: 'dlg_173_mixed',
              sessionId: sidMixed,
              attachments: [],
              updatedAt: now - 4000
            },
            {
              id: 'n173_elsewhere',
              title: '「单项目整理」两功能讲清用途与机制',
              promptText: '[/compact](slashCommand;compact) 「单项目整理」里界面上这2个功能有啥用，背后机制也不清楚',
              isSentLocked: true,
              status: 'done',
              dialogId: 'dlg_173_mixed',
              sessionId: sidMixed,
              attachments: [],
              updatedAt: now - 3000
            },
            {
              id: 'n173_draft',
              title: '还没发出的新草稿',
              promptText: '一会儿准备发出的草稿内容',
              isSentLocked: false,
              status: 'draft',
              dialogId: 'dlg_173_mixed',
              sessionId: sidMixed,
              attachments: [],
              updatedAt: now - 2000
            },
            {
              id: 'n173_orphan_parent',
              title: '改发去别处的残留记录',
              promptText: '这条写完后改发去了别的会话，原对话里根本没有',
              isSentLocked: true,
              status: 'done',
              dialogId: 'dlg_173_orphan_only',
              sessionId: sidOrphanOnly,
              attachments: [],
              updatedAt: now - 1500
            },
            {
              id: 'n173_orphan_real',
              title: '整理导出脚本参数校验',
              promptText: '帮我整理一下导出脚本的参数校验',
              isSentLocked: true,
              status: 'done',
              dialogId: 'dlg_173_orphan_only',
              parentId: 'n173_orphan_parent',
              sessionId: sidOrphanOnly,
              attachments: [],
              updatedAt: now - 1000
            }
          ],
          createdAt: now - 10000,
          updatedAt: now - 1000
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seededState, null, 2), 'utf8');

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

    // 1) Batch sync should surface warning pill for unmatched local records without auto-deleting them, and allow clicking "去核对" directly
    await sidebar.locator('[data-action="enter-batch-select"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('[data-action="batch-select-all"]').click();
    await sidebar.locator('[data-action="run-batch-sync"]').click();
    await win.locator('#modal-batch-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    const batchSubtitle = await win.locator('#batch-sync-subtitle').innerText();
    assert.ok(batchSubtitle.includes('1 个可补录') && batchSubtitle.includes('1 个需单独核对'), `batch subtitle must split actionable vs review-only: ${batchSubtitle}`);
    const mixedBatchText = await win.locator('.batch-sync-group[data-batch-sync-dlg="dlg_173_mixed"]').innerText();
    const orphanOnlyBatchText = await win.locator('.batch-sync-group[data-batch-sync-dlg="dlg_173_orphan_only"]').innerText();
    assert.ok(mixedBatchText.includes('左栏多出 2 条'), `batch sync must warn about 2 unmatched nodes: ${mixedBatchText}`);
    assert.ok(orphanOnlyBatchText.includes('左栏多出 1 条'), `orphan-only dialog must appear in batch sync with warning: ${orphanOnlyBatchText}`);
    assert.equal(await win.locator('.batch-sync-group[data-batch-sync-dlg="dlg_173_orphan_only"] input[type="checkbox"]').count(), 0, 'review-only dialog must not render a confusing checkbox');
    // Click "去核对 ›" on mixed dialog -> jumps directly into single-dialog sync modal!
    await win.locator('.batch-sync-group[data-batch-sync-dlg="dlg_173_mixed"] [data-action="batch-sync-inspect"]').click();
    await win.locator('#modal-batch-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });

    // 2) Single-dialog sync on mixed dialog: shows 2 missing + 1 existing + 2 unmatched (default unchecked, draft excluded)
    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });

    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"]').count(), 2);
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"]').count(), 1);
    assert.equal(await win.locator('#sync-unmatched-section').isVisible(), true);
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-row').count(), 2, 'only the 2 unmatched sent nodes (not draft) should appear');
    const unmatchedTexts = await win.locator('#sync-unmatched-list .sync-unmatched-row').allInnerTexts();
    assert.ok(unmatchedTexts.every((t) => !t.includes('还没发出的新草稿')), 'unsent draft must never appear in unmatched cleanup section');
    assert.ok(unmatchedTexts.every((t) => t.includes('默认保留')), 'unchecked unmatched rows must show neutral keep tag');
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-cb:checked').count(), 0, 'unmatched rows must be unchecked by default');

    // Quick button "全选漏录" must never check delete boxes
    await win.locator('#sync-pick-all-btn').click();
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-cb:checked').count(), 0, 'pick-all must not auto-check delete checkboxes');

    // Click toggle-all in unmatched section -> checks both orphan records & switches status tag to "将随本次删除"
    await win.locator('#sync-unmatched-toggle-all').click();
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-cb:checked').count(), 2);
    assert.ok((await win.locator('#sync-unmatched-list .sync-unmatched-row').first().innerText()).includes('将随本次删除'));
    // "全不选漏录" only clears upper missing list without clearing lower delete selection
    await win.locator('#sync-pick-none-btn').click();
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"] .sync-prompt-cb:checked').count(), 0);
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-cb:checked').count(), 2);
    // "全不删" clears lower delete selection cleanly, then re-select both missing & delete
    await win.locator('#sync-unmatched-clear-btn').click();
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-cb:checked').count(), 0);
    await win.locator('#sync-pick-all-btn').click();
    await win.locator('#sync-unmatched-toggle-all').click();
    const okLabel = await win.locator('#sync-prompts-ok').innerText();
    assert.ok(okLabel.includes('补录 2 条') && okLabel.includes('删除 2 条'), `unexpected OK button label: ${okLabel}`);

    await win.locator('#sync-prompts-ok').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const diskAfterMixed = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const mixedNodes = (diskAfterMixed.tasks[0].nodes || []).filter((n: { dialogId: string }) => n.dialogId === 'dlg_173_mixed');
    assert.deepEqual(
      mixedNodes.map((n: { promptText: string }) => n.promptText),
      [
        '软件里的session对话，应该展示session id，点一下自动复制',
        '有新对话是啥意思，我都忘了这个功能',
        '去掉吧',
        '一会儿准备发出的草稿内容'
      ],
      'mixed sync should add 2 missing turns, delete 2 checked orphan records, and preserve matched turn + unsent draft'
    );

    // Re-running sync on mixed dialog -> completely aligned now, modal must not reopen
    await sidebar.locator('.session-head[data-group-key="dlg_173_mixed"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();
    await win.waitForTimeout(300);
    assert.equal(await win.locator('#modal-sync-prompts').isVisible(), false, 'aligned dialog after cleanup must not reopen modal');

    // 3) Single-dialog sync on orphan-only dialog: must open modal instead of falsely saying aligned, then clean orphan & clear child parentId
    await sidebar.locator('.session-head[data-group-key="dlg_173_orphan_only"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });

    assert.equal(await win.locator('#sync-unmatched-section').isVisible(), true);
    assert.equal(await win.locator('#sync-unmatched-list .sync-unmatched-row').count(), 1);
    assert.equal(await win.locator('#sync-prompts-ok').isDisabled(), true, 'submit button must stay disabled until user opts into deleting orphan');
    await win.locator('#sync-unmatched-list .sync-unmatched-cb').first().check();
    assert.equal(await win.locator('#sync-prompts-ok').isDisabled(), false);
    assert.ok((await win.locator('#sync-prompts-ok').innerText()).includes('删除 1 条'));

    await win.locator('#sync-prompts-ok').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const diskAfterOrphanOnly = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const orphanDlgNodes = (diskAfterOrphanOnly.tasks[0].nodes || []).filter((n: { dialogId: string }) => n.dialogId === 'dlg_173_orphan_only');
    assert.equal(orphanDlgNodes.length, 1);
    assert.equal(orphanDlgNodes[0].id, 'n173_orphan_real');
    assert.equal(orphanDlgNodes[0].parentId || '', '', 'dangling parentId referencing deleted orphan node must be cleared');

    assert.deepEqual(errors, []);
  });

  it('IT-175: 详情页连续打字走轻量增量通道（零全量广播/零左栏整树重绘/零扫日志/增量高亮与防抖写作助手）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it175-'));
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyLogsDir = path.join(tmpHome, 'agy-logs');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyLogsDir, { recursive: true });

    const logFile = path.join(agyLogsDir, 'sess-perf.jsonl');
    fs.writeFileSync(
      logFile,
      `${JSON.stringify({ step_index: 1, type: 'USER_INPUT', content: '基线会话首轮指令' })}\n` +
        `${JSON.stringify({ step_index: 2, type: 'PLANNER_RESPONSE', content: '已完成处理' })}\n`,
      'utf8'
    );

    const now = Date.now();
    const longPromptBody = Array.from({ length: 80 }, (_, idx) => `- 第 ${idx + 1} 行长正文测试内容，用于验证增量高亮与防回流`).join('\n');
    const seed = {
      version: 2,
      activeTaskId: 'task_perf',
      tasks: [
        {
          id: 'task_perf',
          title: '打字性能守门主题',
          description: '',
          createdAt: now - 50000,
          updatedAt: now,
          dialogs: [
            { id: 'dlg_topic', title: '待办（未确定对话框）', kind: 'topic', sessionId: '', aiTool: '', createdAt: now - 50000 },
            {
              id: 'dlg_sess',
              title: '已有活跃 Session',
              kind: 'dialog',
              sessionId: 'sess-perf-175',
              aiTool: 'Antigravity',
              logFilePath: logFile,
              lastActiveAt: now - 2000,
              createdAt: now - 40000
            }
          ],
          nodes: [
            {
              id: 'node_perf_draft',
              parentId: '',
              dialogId: 'dlg_topic',
              title: '',
              promptText: `初始首行标题\n${longPromptBody}`,
              waitingNotes: '',
              status: 'draft',
              isSentLocked: false,
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              attachments: [],
              createdAt: now - 10000,
              updatedAt: now - 10000
            },
            {
              id: 'node_sess_1',
              parentId: '',
              dialogId: 'dlg_sess',
              title: '基线会话',
              promptText: '基线会话首轮指令',
              waitingNotes: '',
              status: 'done',
              isSentLocked: true,
              dialogMode: 'inherit',
              sessionId: 'sess-perf-175',
              dependsOnId: '',
              attachments: [],
              createdAt: now - 20000,
              updatedAt: now - 20000
            }
          ]
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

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
    // IT-176: 启动默认进入宽屏 Session 台，切到「✎ 写需求」即可聚焦待办草稿并测试打字热路径
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="node_perf_draft"]').waitFor({ state: 'visible', timeout: 8000 });
    await sidebar.locator('.step-row[data-node-id="node_perf_draft"]').click();

    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail frame should exist');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 8000 });
    await win.waitForTimeout(500);

    // 清零基线性能计数器，开始观测纯打字热路径
    await sidebar.evaluate(() => {
      const c = (window as unknown as { __acpPerfCounters?: Record<string, number> }).__acpPerfCounters;
      if (c) {
        c.stateUpdateCount = 0;
        c.fullRenderCount = 0;
        c.liveMetaReqCount = 0;
        c.nodeTextPatchCount = 0;
      }
    });
    await detail.evaluate(() => {
      const c = (window as unknown as { __acpPerfCounters?: Record<string, number> }).__acpPerfCounters;
      if (c) {
        c.saveStateCount = 0;
        c.patchNodeTextCount = 0;
        c.fullBackdropRenderCount = 0;
        c.incrementalBackdropPatchCount = 0;
        c.advicePanelRebuildCount = 0;
      }
    });

    // 1. 聚焦到第一行开头并连续打字（模拟真实输入，改变首行标题，同时保持后 80 行不变）
    await detail.evaluate(() => {
      const ta = document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null;
      if (!ta) throw new Error('missing #doc-prompt-textarea');
      ta.focus();
      ta.setSelectionRange(0, 0);
    });
    await win.keyboard.type('极速热路径-', { delay: 18 });
    await win.waitForTimeout(520);

    const detailStats1 = await detail.evaluate(() => (window as unknown as { __acpPerfCounters: Record<string, number> }).__acpPerfCounters);
    const sidebarStats1 = await sidebar.evaluate(() => (window as unknown as { __acpPerfCounters: Record<string, number> }).__acpPerfCounters);

    assert.equal(detailStats1.saveStateCount, 0, 'continuous typing must not send full saveState');
    assert.ok(detailStats1.patchNodeTextCount >= 1, 'continuous typing must persist via patchNodeText');
    assert.equal(detailStats1.fullBackdropRenderCount, 0, 'single-line typing on long doc must not trigger full backdrop rebuild');
    assert.ok(detailStats1.incrementalBackdropPatchCount >= 1, 'single-line typing must use incremental backdrop line patching');

    assert.equal(sidebarStats1.stateUpdateCount, 0, 'typing in detail must not broadcast full stateUpdate to sidebar');
    assert.equal(sidebarStats1.fullRenderCount, 0, 'typing in detail must not trigger full sidebar DOM re-render');
    assert.equal(sidebarStats1.liveMetaReqCount, 0, 'typing in detail must not trigger sidebar log liveMeta scan');
    assert.ok(sidebarStats1.nodeTextPatchCount >= 1, 'sidebar should receive lightweight nodeTextPatched update');

    // 左栏无自定义标题的节点应通过轻量 patch 就地同步最新首行标题
    const updatedSidebarTitle = await sidebar.locator('.step-row[data-node-id="node_perf_draft"] .row-title').innerText();
    assert.ok(
      updatedSidebarTitle.includes('极速热路径-初始首行标题'),
      `sidebar row title should update in-place via nodeTextPatched, got: ${updatedSidebarTitle}`
    );

    // 2. 在右侧「✨ 写作助手」默认展开态下继续快速打字 12 个字符：验证写作助手走防抖而非每键重建 outerHTML
    if (!(await detail.locator('#doc-advice-panel').isVisible().catch(() => false))) {
      await detail.locator('#btn-prompt-advice').click();
    }
    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(300);

    await detail.evaluate(() => {
      const c = (window as unknown as { __acpPerfCounters: Record<string, number> }).__acpPerfCounters;
      c.advicePanelRebuildCount = 0;
      c.saveStateCount = 0;
      const ta = document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(0, 0);
      }
    });
    await sidebar.evaluate(() => {
      const c = (window as unknown as { __acpPerfCounters: Record<string, number> }).__acpPerfCounters;
      c.fullRenderCount = 0;
      c.liveMetaReqCount = 0;
    });

    await win.keyboard.type('ABCDEFGHIJKL', { delay: 12 });
    await win.waitForTimeout(550);

    const detailStats2 = await detail.evaluate(() => (window as unknown as { __acpPerfCounters: Record<string, number> }).__acpPerfCounters);
    const sidebarStats2 = await sidebar.evaluate(() => (window as unknown as { __acpPerfCounters: Record<string, number> }).__acpPerfCounters);

    assert.equal(detailStats2.saveStateCount, 0, 'typing with advice panel open must still avoid full saveState');
    assert.ok(
      detailStats2.advicePanelRebuildCount <= 3,
      `advice panel must debounce rebuilds instead of rebuilding on every keystroke, got ${detailStats2.advicePanelRebuildCount}`
    );
    assert.equal(sidebarStats2.fullRenderCount, 0, 'sidebar must still have 0 full renders while advice panel is open');
    assert.equal(sidebarStats2.liveMetaReqCount, 0, 'sidebar must still have 0 liveMeta scans while typing');

    // 3. 验证最终磁盘数据一字不漏落盘
    const persisted = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const persistedNode = persisted.tasks[0].nodes.find((n: { id: string }) => n.id === 'node_perf_draft');
    assert.ok(
      typeof persistedNode?.promptText === 'string' && persistedNode.promptText.startsWith('ABCDEFGHIJKL极速热路径-初始首行标题'),
      `expected persisted promptText to start with typed text, got: ${String(persistedNode?.promptText || '').slice(0, 60)}`
    );

    assert.deepEqual(errors, []);
  });

  it('IT-176: 双场景自适应工作台（默认宽屏 Session 台、收尾行动带、筛选与一键归档、按需右侧检视及专注写需求分流）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it176-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const projCfgDir = path.join(tmpHome, '.gemini', 'config', 'projects');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(agyDir, { recursive: true });
    fs.mkdirSync(projCfgDir, { recursive: true });

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    fs.writeFileSync(
      path.join(projCfgDir, 'proj-wb.json'),
      JSON.stringify({ id: 'proj-wb', name: '工作台验证项目', projectResources: { resources: [] } }),
      'utf8'
    );
    const sql = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", app_data_dir text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('sid-wb-new-1', '刚聊完的新对话A', '帮我修个布局', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-wb');`,
      `INSERT INTO conversation_summaries VALUES ('sid-wb-new-2', '刚聊完的新对话B', '补一条测试', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-wb');`,
      `INSERT INTO conversation_summaries VALUES ('sid-wb-org', '已整理活跃对话', '已完成首轮', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-wb');`,
      `INSERT INTO conversation_summaries VALUES ('sid-wb-unorg', '未整理活跃对话', '待整理提问', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', 'antigravity', '', '${nowIso}', 'proj-wb');`,
      `INSERT INTO conversations_fts VALUES ('sid-wb-new-1', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-wb-new-2', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-wb-org', 0);`,
      `INSERT INTO conversations_fts VALUES ('sid-wb-unorg', 0);`
    ].join('\n');
    execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], { input: sql, encoding: 'utf8' });

    const seed = {
      version: 2,
      activeTaskId: 'task_wb',
      tasks: [
        {
          id: 'task_wb',
          title: '工作台重构验收主题',
          description: '',
          agyProjectIds: ['proj-wb'],
          createdAt: now - 60000,
          updatedAt: now,
          dialogs: [
            { id: 'dlg_topic_wb', title: '待办（未确定对话框）', kind: 'topic', sessionId: '', aiTool: '', createdAt: now - 60000 },
            {
              id: 'dlg_org_wb',
              title: '已整理活跃对话',
              kind: 'dialog',
              sessionId: 'sid-wb-org',
              aiTool: 'Antigravity',
              outlineAppliedAt: now - 5000,
              outlineNodeCount: 1,
              outlineNodeIds: ['n_org_1'],
              realNeed: '验证宽屏检视总览',
              contextSummary: '• 保持原有摘要结构不变',
              lastActiveAt: now - 2000,
              createdAt: now - 50000
            },
            {
              id: 'dlg_unorg_wb',
              title: '未整理活跃对话',
              kind: 'dialog',
              sessionId: 'sid-wb-unorg',
              aiTool: 'Antigravity',
              lastActiveAt: now - 3000,
              createdAt: now - 40000
            },
            {
              id: 'dlg_arch_wb',
              title: '历史已归档对话',
              kind: 'dialog',
              sessionId: 'sid-wb-arch',
              aiTool: 'Antigravity',
              archived: true,
              outlineAppliedAt: now - 10000,
              outlineNodeCount: 1,
              outlineNodeIds: ['n_arch_1'],
              lastActiveAt: now - 8000,
              createdAt: now - 55000
            }
          ],
          nodes: [
            makeE2eNode(now - 9000, 'n_draft_1', 'dlg_topic_wb', '待打磨模糊需求', '还没想清楚方案，先来起草室写清楚', { status: 'draft', isSentLocked: false }),
            makeE2eNode(now - 5000, 'n_org_1', 'dlg_org_wb', '首轮已完成指令', '确认宽屏卡片仍继承最近用户指令', { status: 'done', isSentLocked: true }),
            makeE2eNode(now - 4000, 'n_unorg_1', 'dlg_unorg_wb', '待整理提问', '这条对话还没做 Session 整理', { status: 'done', isSentLocked: true }),
            makeE2eNode(now - 10000, 'n_arch_1', 'dlg_arch_wb', '旧记录', '已归档的历史指令', { status: 'done', isSentLocked: true })
          ]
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

    // 1. 启动默认进入宽屏 Session 台：右侧 main-pane 隐藏、不混入待办池、显示顶栏待办计数徽标
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true, '启动应默认进入宽屏 Session 台');
    assert.equal(await win.locator('.main-pane').isVisible(), false, '默认宽屏 Session 台不应摊开右侧编辑器');
    assert.equal(await win.locator('#topbar-draft-count').innerText(), '1', '顶栏「✎ 写需求」应准确显示待办草稿计数 1');
    assert.equal(await sidebar.locator('.session-group.is-topic').count(), 0, 'Session 台不应混入待办池卡片');

    // 2. 顶部智能收尾条应自动探测到 2 个未导入新对话 + 1 个未整理，并提供单行汇总 + 分项操作
    await sidebar.locator('.triage-cta-primary', { hasText: '去导入新对话' }).waitFor({ state: 'visible', timeout: 8000 });
    const importCtaText = await sidebar.locator('.triage-cta-primary').innerText();
    assert.ok(importCtaText.includes('去导入新对话'), `智能收尾主按钮应为「去导入新对话」，实得：${importCtaText}`);
    const triageText = await sidebar.locator('#session-triage-band-slot').innerText();
    assert.ok(triageText.includes('2 个新对话') && triageText.includes('未整理') && triageText.includes('1'), `智能收尾条应汇总新对话与未整理，实得：${triageText}`);

    // 3. Session 卡片严格继承既有设定（第 2 行显示 ↳ 最近用户指令，不擅自替换为结论摘要）
    const orgCardPreview = await sidebar.locator('.session-group[data-group-key="dlg_org_wb"] .session-collapsed-preview').innerText();
    assert.ok(orgCardPreview.includes('确认宽屏卡片仍继承最近用户指令'), `已整理卡片应继续继承最近用户指令，实得：${orgCardPreview}`);
    assert.ok(!orgCardPreview.includes('保持原有摘要结构不变'), '不得擅自将卡片第 2 行替换为 AI 结论摘要');

    // 4. 筛选切换：待处理只显示未整理，已归档显示历史已归档
    await sidebar.locator('[data-action="set-session-filter"][data-filter="pending"]').click();
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_unorg_wb"]').count(), 1);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_org_wb"]').count(), 0);
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_arch_wb"]').count(), 1);
    await sidebar.locator('[data-action="set-session-filter"][data-filter="active"]').click();

    // 5. 右键归档：已整理对话直接归档；未整理对话触发归档前必整理护栏弹窗
    await clickSessionContextAction(sidebar, '.session-group[data-group-key="dlg_org_wb"]', 'group-archive');
    await waitForCondition(win, async () => (await sidebar.locator('.session-group[data-group-key="dlg_org_wb"]').count()) === 0, 5000, '已整理对话一键归档');
    assert.equal(await sidebar.locator('#filter-cnt-archived').innerText(), '2', '归档后已归档计数应增至 2');

    await clickSessionContextAction(sidebar, '.session-group[data-group-key="dlg_unorg_wb"]', 'group-archive');
    await win.locator('#modal-confirm:not(.hidden)').waitFor({ state: 'visible', timeout: 5000 });
    await win.keyboard.press('Escape');
    await win.locator('#modal-confirm.hidden').waitFor({ state: 'attached', timeout: 5000 });

    // 6. 点卡片主体只原地展开；显式点悬停「总览」才打开浮层检视抽屉（隐藏常驻多标签栏，显示极简顶条），按收起回居中列表
    await sidebar.locator('.session-group[data-group-key="dlg_unorg_wb"] .session-card-main').click();
    await sidebar.locator('.session-group[data-group-key="dlg_unorg_wb"] .step-row').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true, '点卡片主体仅在原地展开，不弹右侧抽屉');
    await openSessionOverview(win, sidebar, 'dlg_unorg_wb');
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-sessions-inspect') && !el.classList.contains('is-inspect-pinned')), true, '点总览应进入浮层抽屉态');
    assert.equal(await win.locator('#pane-headers-row').isVisible(), false, '单页检视时应隐藏常驻多标签栏');
    await closeInspector(win, sidebar);
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true, '点收起后应回到居中对话列表');

    // 7. 切入「写需求」专注起草间：左栏仅展示待办草稿（零历史 Session），右侧展开编辑器
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n_draft_1"]').waitFor({ state: 'visible', timeout: 6000 });
    assert.equal(await sidebar.locator('.session-group:not(.is-topic)').count(), 0, '写需求模式左栏不应混入历史 Session');
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail frame should exist in drafts mode');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 6000 });

    // 8. 切入「主题设置」：全宽显示配置页，不挤占左栏
    await win.locator('#btn-topbar-task-detail').click();
    await win.waitForFunction(() => document.getElementById('workbench')?.classList.contains('is-full-main'), undefined, { timeout: 6000 });
    assert.equal(await win.locator('#sidebar-pane').isVisible(), false, '主题设置页应全宽隐藏左栏');

    // 9. 点左上「← 返回对话」一键回到居中对话列表
    await win.locator('#btn-mode-sessions').click();
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true);

    assert.deepEqual(errors, []);
  });

  it('IT-177: 顶栏去模式化、对话列表统一视觉与零歧义点击（▸ 原地展开 / 点卡片滑出详情 / 点空白收起）及无草稿直写体验', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it177-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seedState = {
      version: 2,
      activeTaskId: 't_177',
      tasks: [
        {
          id: 't_177',
          title: '沉浸工作流验证',
          createdAt: now - 3600_000,
          updatedAt: now - 10_000,
          dialogs: [
            {
              id: 'dlg_177_a',
              kind: 'dialog',
              title: '对话 A：热路径缓存收口',
              aiTool: 'Antigravity',
              sessionId: '17700001-1111-4111-8111-111111111111',
              outlineAppliedAt: now - 60_000,
              outlineNodeIds: ['n_177_1', 'n_177_2'],
              realNeed: '排查并消除输入卡顿',
              contextSummary: '已拆出轻量增量文本通道并加性能守门。',
              lastActiveAt: now - 60_000,
              createdAt: now - 3600_000,
              updatedAt: now - 60_000
            },
            {
              id: 'dlg_177_b',
              kind: 'dialog',
              title: '对话 B：同步补录孤立记录',
              aiTool: 'Antigravity',
              sessionId: '17700002-2222-4222-8222-222222222222',
              lastActiveAt: now - 120_000,
              createdAt: now - 3600_000,
              updatedAt: now - 120_000
            }
          ],
          nodes: [
            {
              id: 'n_177_1',
              title: '定位打字卡顿原因',
              promptText: '帮我定位详情页连续打字卡顿的原因',
              status: 'done',
              dialogId: 'dlg_177_a',
              createdAt: now - 120_000,
              updatedAt: now - 120_000
            },
            {
              id: 'n_177_2',
              title: '补齐性能守门测试',
              promptText: '再跑一遍性能守门断言确认无退化',
              status: 'done',
              dialogId: 'dlg_177_a',
              createdAt: now - 60_000,
              updatedAt: now - 60_000
            },
            {
              id: 'n_177_3',
              title: '识别左栏多出记录',
              promptText: '把原对话找不到的左栏记录放到校准弹窗里默认不勾选',
              status: 'done',
              dialogId: 'dlg_177_b',
              createdAt: now - 120_000,
              updatedAt: now - 120_000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seedState, null, 2), 'utf8');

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

    // 1. 界面彻底专注当前主题（绝不常驻跨主题列表），顶栏居中提供本主题「对话 / 草稿箱 / 主题设置」分段切换
    assert.equal(await win.locator('#topic-rail').count(), 0, '界面左侧不得常驻跨主题列表打断专注');
    assert.ok(!(await win.locator('.topbar').innerText()).includes('Session 台'), '顶栏不应再出现生硬的「Session 台」招牌');
    assert.equal(await win.locator('#btn-mode-sessions').evaluate((el) => el.classList.contains('is-active')), true, '主对话流中「对话」分段应为高亮态');
    assert.equal(await win.locator('#btn-mode-drafts').isVisible(), true, '顶栏「草稿箱」应清晰可见');
    assert.equal(await win.locator('#btn-topbar-task-detail').isVisible(), true, '顶栏「主题设置」应清晰可见');
    assert.equal(await win.locator('#btn-inspect-split').count(), 0, '检视顶条不应再出现令人迷惑的「双栏对照」按钮');
    assert.equal(await sidebar.locator('.session-actions').count(), 0, 'Session 卡片悬停操作条应彻底移除，所有操作统一收口到固定 ··· / 右键菜单 / 展开条');
    await openSessionContextMenu(sidebar, 'dlg_177_a');
    const overviewItem177 = sidebar.locator('#row-ctx-root [data-ctx-action="group-open-overview"]');
    assert.equal(await overviewItem177.count(), 1, '右键菜单应保留「查看总览」入口');
    assert.ok((await overviewItem177.innerText()).includes('查看总览'), '右键菜单总览文案应为「查看总览」');
    await sidebar.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'detached', timeout: 3000 });

    // 2. 点击左侧 ▸ 箭头：仅原地展开/收起轮次，绝不切出右侧详情抽屉
    await setSessionCardExpanded(sidebar, 'dlg_177_a', true);
    await sidebar.locator('.step-row[data-node-id="n_177_1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true, '点左侧 ▸ 只原地展开，不得强制切双栏');
    await setSessionCardExpanded(sidebar, 'dlg_177_a', false);
    await sidebar.locator('.step-row[data-node-id="n_177_1"]').waitFor({ state: 'hidden', timeout: 5000 });

    // 3. 直接点卡片主体或第 2 行预览：只原地展开/收起，绝不弹右侧抽屉
    await sidebar.locator('.session-head[data-group-key="dlg_177_a"] .session-card-main').click();
    await sidebar.locator('.step-row[data-node-id="n_177_1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true, '点卡片主体只原地展开，不弹出右侧抽屉');
    await win.waitForTimeout(520);
    await sidebar.locator('.session-head[data-group-key="dlg_177_a"] .session-card-main').click();
    await sidebar.locator('.step-row[data-node-id="n_177_1"]').waitFor({ state: 'hidden', timeout: 5000 });
    await sidebar.locator('.session-group[data-group-key="dlg_177_a"] .session-collapsed-preview').click();
    await sidebar.locator('.step-row[data-node-id="n_177_1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-wide-sessions')), true, '点第 2 行预览只原地展开，不弹出右侧抽屉');

    // 3.5 显式点卡片悬停「总览」按钮才滑出浮层抽屉，且左侧保持同一套搜索/筛选语言（不换紧凑图标皮肤）
    await openSessionOverview(win, sidebar, 'dlg_177_a');
    assert.equal(await win.locator('#workbench').evaluate((el) => el.classList.contains('is-sessions-inspect') && !el.classList.contains('is-inspect-pinned')), true, '点总览按钮应进入浮层抽屉态');
    assert.equal(await sidebar.locator('body').evaluate((el) => el.classList.contains('is-wide-board') && !el.classList.contains('is-inspect-board')), true, '浮层抽屉态左栏应保持宽屏布局，不重排');
    assert.equal(await sidebar.locator('.compact-triage-strip').count(), 0, '抽屉展开时左侧不得变脸切换成紧凑下拉皮肤');
    assert.equal(await sidebar.locator('#task-search-trigger').isVisible(), true, '抽屉展开时左侧快捷搜索入口应保持同一套语言可见');
    assert.ok((await sidebar.locator('#task-search-trigger').innerText()).includes('搜索对话内容或备注'), '快捷搜索入口应保持统一文案');
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_177_a"].is-focused-dialog').count(), 1, '当前查看的 Session 卡片应带清晰选中高亮');

    // 4. 在抽屉开启期间右键另一张 Session 的可见标题区域 -> 右键「查看总览」直接切换为对话 B 总览
    await sidebar.locator('.session-head[data-group-key="dlg_177_b"]').click({ button: 'right', position: { x: 44, y: 12 } });
    await sidebar.locator('#row-context-menu [data-ctx-action="group-open-overview"]').click();
    await sidebar.locator('.session-group[data-group-key="dlg_177_b"].is-focused-dialog').waitFor({ state: 'visible', timeout: 5000 });
    const dlgFrame177 = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame177, 'dialog overview frame should be mounted');
    await dlgFrame177.waitForFunction(() => (document.body.innerText || '').includes('对话 B'), undefined, { timeout: 5000 });

    // 5. 按 Esc 或点「收起」轻柔滑回居中单栏
    await win.keyboard.press('Escape');
    await win.waitForFunction(() => document.getElementById('workbench')?.classList.contains('is-wide-sessions'), undefined, { timeout: 5000 });

    // 6. 当前主题有 0 条草稿时点「草稿箱」：展示空态引导页，点「＋ 新建草稿」后进入空白起草页
    await win.locator('#btn-mode-drafts').click();
    await win.waitForFunction(() => document.getElementById('btn-mode-drafts')?.classList.contains('is-active'), undefined, { timeout: 5000 });
    await win.locator('#drafts-empty-stage').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-drafts-empty-create').click();
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail frame should exist');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 6000 });
    assert.equal(await win.locator('#drafts-empty-stage').isVisible(), false, '点新建草稿后应进入起草编辑页');

    // 7. 点左侧栏「对话」丝滑回到居中对话列表
    await win.locator('#btn-mode-sessions').click();
    await win.waitForFunction(() => document.getElementById('workbench')?.classList.contains('is-wide-sessions'), undefined, { timeout: 5000 });
    assert.equal(await win.locator('#btn-mode-sessions').evaluate((el) => el.classList.contains('is-active')), true);
    assert.equal(await win.locator('#btn-mode-drafts').evaluate((el) => el.classList.contains('is-active')), false);

    assert.deepEqual(errors, []);
  });

  it('IT-178: Session 主界面热区归位与右侧轻量浮层抽屉（可选固定分栏）全链路回归', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it178-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seedState = {
      version: 2,
      activeTaskId: 't_178',
      tasks: [
        {
          id: 't_178',
          title: '热区归位与浮层抽屉验证',
          createdAt: now - 3600_000,
          updatedAt: now - 10_000,
          dialogs: [
            {
              id: 'dlg_178_a',
              kind: 'dialog',
              title: '对话 A：主界面热区归位',
              aiTool: 'Antigravity',
              sessionId: '17800001-1111-4111-8111-111111111111',
              outlineAppliedAt: now - 60_000,
              outlineNodeIds: ['n_178_1', 'n_178_2'],
              realNeed: '单击卡片只原地展开，显式点总览才开右侧抽屉',
              contextSummary: '热区归位与浮层抽屉改造。',
              lastActiveAt: now - 30_000,
              createdAt: now - 3600_000,
              updatedAt: now - 30_000
            },
            {
              id: 'dlg_178_b',
              kind: 'dialog',
              title: '对话 B：浮层抽屉对照',
              aiTool: 'Antigravity',
              sessionId: '17800002-2222-4222-8222-222222222222',
              lastActiveAt: now - 90_000,
              createdAt: now - 3600_000,
              updatedAt: now - 90_000
            }
          ],
          nodes: [
            {
              id: 'n_178_1',
              title: '第一轮：热区归位唯一指令',
              promptText: '热区归位第一轮唯一指令正文',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_178_a',
              createdAt: now - 120_000,
              updatedAt: now - 120_000
            },
            {
              id: 'n_178_2',
              title: '第二轮：抽屉切换唯一指令',
              promptText: '抽屉切换第二轮唯一指令正文',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_178_a',
              createdAt: now - 60_000,
              updatedAt: now - 60_000
            },
            {
              id: 'n_178_3',
              title: '另一对话的唯一指令',
              promptText: '另一对话唯一指令正文',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_178_b',
              createdAt: now - 90_000,
              updatedAt: now - 90_000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seedState, null, 2), 'utf8');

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
    const cardA = sidebar.locator('.session-group[data-group-key="dlg_178_a"]');
    await cardA.waitFor({ state: 'visible', timeout: 6000 });
    const row1 = sidebar.locator('.step-row[data-node-id="n_178_1"]');
    const row2 = sidebar.locator('.step-row[data-node-id="n_178_2"]');

    const isWide = () =>
      win.locator('#workbench').evaluate((el) => ({
        wide: el.classList.contains('is-wide-sessions'),
        inspect: el.classList.contains('is-sessions-inspect'),
        pinned: el.classList.contains('is-inspect-pinned')
      }));
    const openOverviewByButton = async (groupKey: string) => {
      await openSessionOverview(win, sidebar, groupKey, { timeout: 6000 });
    };
    const waitDetailShows = async (text: string) => {
      const detailFrame = win.frame({ url: /\/view\/detail/ });
      assert.ok(detailFrame, 'detail frame should exist');
      await detailFrame.waitForFunction(
        (needle: string) => {
          const body = document.body.innerText || '';
          if (body.includes(needle)) return true;
          return Array.from(document.querySelectorAll('textarea, input')).some((el) => {
            const val = (el as HTMLTextAreaElement | HTMLInputElement).value || '';
            return val.includes(needle);
          });
        },
        text,
        { timeout: 6000 }
      );
    };

    const initialPaneBox = await win.locator('#sidebar-pane').boundingBox();
    assert.ok(initialPaneBox && initialPaneBox.width > 600, '初始左栏应全宽展示');

    // ① 单击卡片主体与第 2 行预览只原地展开/收起，绝不弹出右侧抽屉
    await cardA.locator('.session-head .session-card-main').click();
    await row1.waitFor({ state: 'visible', timeout: 5000 });
    let layout = await isWide();
    assert.equal(layout.wide, true, '点卡片主体只在原地展开，不应进入检视态');
    assert.equal(layout.inspect, false, '点卡片主体不得弹出右侧抽屉');
    assert.equal(await win.locator('.main-pane').isVisible(), false, '点卡片主体后右侧编辑器仍应隐藏');
    await win.waitForTimeout(520);
    await cardA.locator('.session-head .session-card-main').click();
    await cardA.locator('.session-collapsed-preview').waitFor({ state: 'visible', timeout: 5000 });
    layout = await isWide();
    assert.equal(layout.inspect, false, '再次点卡片主体只原地收起');
    await cardA.locator('.session-collapsed-preview').click();
    await row1.waitFor({ state: 'visible', timeout: 5000 });
    layout = await isWide();
    assert.equal(layout.wide, true, '点第 2 行预览只原地展开，不弹右侧抽屉');
    assert.equal(layout.inspect, false, '点第 2 行预览不得进入检视态');

    // ② 显式点击悬停「总览」按钮才弹出浮层抽屉，左栏保持全宽不缩窄位移
    await openOverviewByButton('dlg_178_a');
    layout = await isWide();
    assert.equal(layout.inspect, true, '点总览按钮应进入检视态');
    assert.equal(layout.pinned, false, '默认应为浮层抽屉态而非固定分栏');
    assert.equal(await win.locator('#inspect-overlay-backdrop:not(.hidden)').isVisible(), true, '浮层抽屉展开时应显示极浅背景遮罩');
    assert.equal(await win.locator('#btn-pin-inspector').count(), 0, '并排固定分栏按钮应已下线');
    const floatingPaneBox = await win.locator('#sidebar-pane').boundingBox();
    assert.ok(floatingPaneBox, '浮层抽屉态左栏应有布局框');
    assert.ok(Math.abs(floatingPaneBox.x - initialPaneBox.x) <= 1, '浮层抽屉态左栏 x 不应位移 ' + JSON.stringify({ initialPaneBox, floatingPaneBox }));
    assert.ok(Math.abs(floatingPaneBox.width - initialPaneBox.width) <= 1, '浮层抽屉态左栏应保持全宽不缩窄 ' + JSON.stringify({ initialPaneBox, floatingPaneBox }));
    assert.equal(
      await sidebar.locator('body').evaluate((el) => el.classList.contains('is-wide-board') && !el.classList.contains('is-inspect-board')),
      true,
      '浮层态左栏应维持宽屏排版，不触发紧凑重排'
    );
    assert.equal(await win.locator('#split-resizer').isVisible(), false, '浮层态不应显示调宽分隔条');
    await closeInspector(win, sidebar);
    await win.locator('.main-pane').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await win.locator('#inspect-overlay-backdrop').isVisible(), false, '收起后遮罩必须消失');

    // ③ 展开轮次后单击轮次行直接打开右侧浮层抽屉，无需再找隐藏悬停按钮；点「查看」按钮与双击同样可用
    await row1.click({ position: { x: 60, y: 10 } });
    await waitForInspectorState(win, sidebar, true, 6000);
    layout = await isWide();
    assert.equal(layout.inspect, true, '单击轮次行应直接滑出右侧详情抽屉');
    assert.equal(layout.pinned, false, '详情默认以浮层抽屉打开');
    await waitDetailShows('热区归位第一轮唯一指令正文');
    await closeInspector(win, sidebar);
    await win.locator('.main-pane').waitFor({ state: 'hidden', timeout: 5000 });

    await openNodeDetail(win, sidebar, 'n_178_1', { timeout: 6000 });
    layout = await isWide();
    assert.equal(layout.inspect, true, '点击轮次右侧「详情」按钮应打开抽屉');
    await waitDetailShows('热区归位第一轮唯一指令正文');
    await closeInspector(win, sidebar);
    await win.locator('.main-pane').waitFor({ state: 'hidden', timeout: 5000 });

    await openNodeDetail(win, sidebar, 'n_178_2', { mode: 'dblclick', timeout: 6000 });
    layout = await isWide();
    assert.equal(layout.inspect, true, '双击轮次行应打开右侧抽屉');
    await waitDetailShows('抽屉切换第二轮唯一指令正文');

    // ④ 抽屉已打开时单击另一轮次行直接切换抽屉内容（保持抽屉打开）
    await row1.click({ position: { x: 60, y: 10 } });
    await waitDetailShows('热区归位第一轮唯一指令正文');
    layout = await isWide();
    assert.equal(layout.inspect, true, '抽屉打开时单击其他轮次行应保持抽屉打开并切换内容');
    assert.equal(layout.pinned, false, '切换轮次不应改变浮层/固定状态');

    // ⑤ 收起 / Esc / 点击列表空白区均可安全收起浮层抽屉，且无固定分栏残留
    assert.equal(await win.locator('#btn-pin-inspector').count(), 0, '固定分栏入口应已下线');
    assert.equal(await win.locator('#tab-panels').evaluate((el) => el.classList.contains('is-split')), false, '不应残留分屏态');
    assert.equal(layout.pinned, false, '抽屉始终为浮层态');

    await closeInspector(win, sidebar);
    layout = await isWide();
    assert.equal(layout.inspect, false, '点收起后应回到宽屏列表');
    await openOverviewByButton('dlg_178_a');
    layout = await isWide();
    assert.equal(layout.inspect, true, '再次打开可正常进入浮层检视态');

    await closeInspector(win, sidebar, 'escape');
    layout = await isWide();
    assert.equal(layout.inspect, false, '按 Esc 收起后应回到宽屏列表');
    await openOverviewByButton('dlg_178_a');
    layout = await isWide();
    assert.equal(layout.inspect, true, 'Esc 收起后可正常再次打开抽屉');

    // 浮层态下点列表空白区：安全收起且不锁死页面
    await sidebar.locator('.tree-scroll').click({ position: { x: 6, y: 6 } });
    await waitForInspectorState(win, sidebar, false);
    layout = await isWide();
    assert.equal(layout.inspect, false, '点列表空白区应收起抽屉');
    assert.equal(await win.locator('#inspect-overlay-backdrop').isVisible(), false, '点空白区收起后遮罩不得残留');
    await openOverviewByButton('dlg_178_a');
    layout = await isWide();
    assert.equal(layout.inspect, true, '空白区收起后再次打开仍为浮层态');

    assert.deepEqual(errors, []);
  });

  it('IT-183: 应用旧整理方案只标记真实覆盖节点，新增节点不得被盖章且仍显示未整理并拦截归档', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it183-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_183',
      tasks: [
        {
          id: 'task_183',
          title: 'IT-183 部分覆盖防复发',
          firstPrompt: '测试',
          dialogs: [{ id: 'dlg_183', title: '两轮待整理会话', kind: 'dialog', sessionId: '' }],
          nodes: [
            makeE2eNode(now - 5000, 'n183_1', 'dlg_183', '', '第一轮：整理基础导出'),
            makeE2eNode(now - 4000, 'n183_2', 'dlg_183', '', '第二轮：补充导出测试')
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '只覆盖前两轮的标题',
      sections: [],
      items: [
        { id: 'n183_1', title: '整理后第一轮', outcomeNote: '已完成', parentId: '' },
        { id: 'n183_2', title: '整理后第二轮', outcomeNote: '已完成', parentId: '' }
      ]
    });
    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '0'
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
    const readDisk = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const findDlg = () => readDisk().tasks[0].dialogs.find((d: { id: string }) => d.id === 'dlg_183');

    // 1) 对两轮会话发起 Session 整理，等待方案就绪
    await sidebar.locator('.session-head[data-group-key="dlg_183"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-auto-outline"]').click();
    const readyPill = sidebar.locator('.session-group[data-group-key="dlg_183"] .session-outline-pill.is-ready');
    await readyPill.waitFor({ state: 'visible', timeout: 8000 });

    // 2) 方案就绪后对话新增 1 轮节点（模拟补录新轮次写盘触发同步）
    const updatedDisk = readDisk();
    const addedNodeId = 'n183_3_added';
    updatedDisk.tasks[0].nodes.push({
      id: addedNodeId,
      title: '补录的新一轮指令',
      promptText: '补录的新一轮指令内容',
      status: 'done',
      isSentLocked: true,
      dialogId: 'dlg_183',
      dialogMode: 'inherit',
      sessionId: 'sid-183',
      growthKind: 'main',
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    updatedDisk.tasks[0].updatedAt = Date.now();
    fs.writeFileSync(stateFile, JSON.stringify(updatedDisk, null, 2), 'utf8');
    await waitForCondition(
      win,
      async () => {
        const txt = await sidebar.locator('.session-group[data-group-key="dlg_183"] .session-rounds-badge').innerText().catch(() => '');
        return txt.includes('3');
      },
      6000,
      'sidebar should reflect newly synced 3rd node in dlg_183'
    );
    const addedNode = readDisk().tasks[0].nodes.find((n: { id: string }) => n.id === addedNodeId);
    assert.ok(addedNode, 'newly added node should exist');
    await win.waitForTimeout(200);

    // 3) 再次打开旧方案：必须识别方案已过期并拦截，不得直接预览应用或静默盖章
    await readyPill.click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const staleMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(staleMsg.includes('整理方案已过期') && staleMsg.includes('重新整理'), `过期方案提示不符：${staleMsg}`);
    await win.locator('#confirm-actions .btn-secondary', { hasText: '暂不处理' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    const afterStale = findDlg();
    assert.equal(afterStale?.outlineAppliedAt, undefined, '过期方案不得写入已整理标记');
    assert.equal(afterStale?.outlineNodeIds, undefined, '过期方案不得写入已整理覆盖名单');

    // 4) 旧方案仍保留为待预览（未盖章），右键归档仍必须拦截
    assert.equal(await readyPill.isVisible(), true, '过期方案应保留为待预览，不得被误应用');
    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await closeInspector(win, sidebar).catch(() => {});
    }
    await win.waitForTimeout(200);
    await sidebar.locator('.session-head[data-group-key="dlg_183"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const confirmMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(confirmMsg.includes('不能直接归档'), `未覆盖新节点的会话归档必须被拦截：${confirmMsg}`);
    await win.locator('#confirm-actions .btn-secondary', { hasText: '暂不归档' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(findDlg()?.archived, undefined, '取消后不得归档');

    assert.deepEqual(errors, []);
  });

  it('IT-184: Session 卡片悬停零重排、零闪烁，角标常驻可见，所有操作走右键菜单归档', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it184-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_184',
      tasks: [
        {
          id: 'task_184',
          title: '卡片悬停稳定与右键归档回归',
          createdAt: now - 60000,
          updatedAt: now,
          dialogs: [
            {
              id: 'dlg_184_a',
              title: '悬停稳定验证对话',
              kind: 'dialog',
              sessionId: 'sid-184-a',
              aiTool: 'Antigravity',
              outlineAppliedAt: now - 5000,
              outlineNodeCount: 2,
              outlineNodeIds: ['n_184_1', 'n_184_2'],
              realNeed: '验证卡片悬停不闪烁',
              contextSummary: '悬停零重排与右键归档验证。',
              lastActiveAt: now - 2000,
              createdAt: now - 50000
            },
            {
              id: 'dlg_184_b',
              title: '另一条保留对话',
              kind: 'dialog',
              sessionId: 'sid-184-b',
              aiTool: 'Antigravity',
              outlineAppliedAt: now - 4000,
              outlineNodeCount: 1,
              outlineNodeIds: ['n_184_3'],
              lastActiveAt: now - 3000,
              createdAt: now - 40000
            }
          ],
          nodes: [
            makeE2eNode(now - 5000, 'n_184_1', 'dlg_184_a', '第一轮指令', '验证悬停不闪烁第一轮', { status: 'done', isSentLocked: true }),
            makeE2eNode(now - 4500, 'n_184_2', 'dlg_184_a', '第二轮指令', '验证悬停不闪烁第二轮', { status: 'done', isSentLocked: true }),
            makeE2eNode(now - 3000, 'n_184_3', 'dlg_184_b', '保留对话指令', '另一条保留对话指令', { status: 'done', isSentLocked: true })
          ]
        }
      ]
    };
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(stateFile, JSON.stringify(seed, null, 2), 'utf8');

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

    const card = sidebar.locator('.session-group[data-group-key="dlg_184_a"]');
    const head = card.locator('.session-head');
    await card.waitFor({ state: 'visible', timeout: 6000 });
    await win.mouse.move(4, 4);
    await win.waitForTimeout(160);

    const readMetrics = () => card.evaluate((el) => {
      const label = el.querySelector('.session-id-label') as HTMLElement | null;
      const badge = el.querySelector('.session-rounds-badge') as HTMLElement | null;
      const headEl = el.querySelector('.session-head') as HTMLElement | null;
      const labelRect = label ? label.getBoundingClientRect() : null;
      const badgeRect = badge ? badge.getBoundingClientRect() : null;
      return {
        hasActions: Boolean(el.querySelector('.session-actions')),
        labelWidth: labelRect ? labelRect.width : 0,
        headHeight: headEl ? headEl.getBoundingClientRect().height : 0,
        badgeOpacity: badge ? Number(getComputedStyle(badge).opacity) : 0,
        badgeLeft: badgeRect ? badgeRect.left : -1,
        buttonCount: el.querySelectorAll('.session-head button').length
      };
    });

    const before = await readMetrics();
    assert.equal(before.hasActions, false, 'Session 卡片不得再渲染悬停操作条');
    assert.equal(await sidebar.locator('.session-actions').count(), 0, '页面上不应存在任何 .session-actions 悬停条');
    assert.ok(before.labelWidth > 0, '悬停前标题宽度应大于 0');
    assert.ok(before.badgeOpacity > 0, '悬停前右侧角标应可见');

    await head.hover();
    await win.waitForTimeout(220);
    const after = await readMetrics();
    assert.equal(after.hasActions, false, '悬停后仍不得出现 .session-actions 悬停条');
    assert.equal(await sidebar.locator('.session-actions').count(), 0, '悬停后页面上不应出现 .session-actions');
    assert.ok(Math.abs(after.labelWidth - before.labelWidth) < 0.5, `悬停后标题宽度不得跳动：before=${before.labelWidth}, after=${after.labelWidth}`);
    assert.ok(Math.abs(after.headHeight - before.headHeight) < 0.5, `悬停后卡片头部高度不得跳变：before=${before.headHeight}, after=${after.headHeight}`);
    assert.ok(after.badgeOpacity > 0, `悬停后右侧角标必须保持可见：opacity=${after.badgeOpacity}`);
    assert.ok(Math.abs(after.badgeLeft - before.badgeLeft) < 0.5, `悬停后右侧角标位置不得跳动：before=${before.badgeLeft}, after=${after.badgeLeft}`);
    assert.equal(after.buttonCount, before.buttonCount, '悬停不得弹出任何按钮');

    await clickSessionContextAction(sidebar, 'dlg_184_a', 'group-archive');
    await waitForCondition(
      win,
      async () => (await sidebar.locator('.session-group[data-group-key="dlg_184_a"]').count()) === 0,
      5000,
      '右键菜单归档对话'
    );
    const disk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const archivedDlg = disk.tasks[0].dialogs.find((d: { id: string }) => d.id === 'dlg_184_a');
    assert.equal(archivedDlg?.archived, true, '右键菜单归档后对话应进入已归档状态');

    assert.deepEqual(errors, []);
  });

  it('IT-185: 连续切换侧栏选中项保持 DOM 复用，抽屉隐藏不白跑重绘且打开即呈现最新节点，快捷搜索预览稳定', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it185-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_185',
      tasks: [
        {
          id: 'task_185',
          title: '切换流畅度专项验证',
          createdAt: now - 60000,
          updatedAt: now,
          dialogs: [
            {
              id: 'dlg_185_a',
              title: '切换流畅度验证对话',
              kind: 'dialog',
              sessionId: 'sid-185-a',
              aiTool: 'Antigravity',
              outlineAppliedAt: now - 5000,
              outlineNodeCount: 2,
              outlineNodeIds: ['n_185_1', 'n_185_2'],
              realNeed: '验证连续切换与按需抽屉',
              contextSummary: '局部选中更新与隐藏页延迟渲染验证。',
              lastActiveAt: now - 2000,
              createdAt: now - 50000
            }
          ],
          nodes: [
            makeE2eNode(now - 5000, 'n_185_1', 'dlg_185_a', 'sid-185-a', '星尘链路第一轮', { status: 'done', isSentLocked: true, promptText: '星尘链路：连续切换侧栏第一轮正文' }),
            makeE2eNode(now - 4500, 'n_185_2', 'dlg_185_a', 'sid-185-a', '回响断言第二轮', { status: 'done', isSentLocked: true, promptText: '回响断言：连续切换侧栏第二轮正文' })
          ]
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
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    assert.ok(detail, 'detail frame should exist');

    const card = sidebar.locator('.session-group[data-group-key="dlg_185_a"]');
    await card.waitFor({ state: 'visible', timeout: 6000 });
    await setSessionCardExpanded(sidebar, 'dlg_185_a', true);
    const row1 = sidebar.locator('.step-row[data-node-id="n_185_1"]');
    const row2 = sidebar.locator('.step-row[data-node-id="n_185_2"]');
    await row1.waitFor({ state: 'visible', timeout: 5000 });
    await row2.waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(180);

    await sidebar.evaluate(() => {
      const sc = document.querySelector('.tree-scroll');
      const cardEl = document.querySelector('.session-group[data-group-key="dlg_185_a"]');
      (window as unknown as { __acpIt185?: unknown }).__acpIt185 = {
        sc,
        card: cardEl,
        head: cardEl ? cardEl.querySelector('.session-head') : null
      };
    });
    const hiddenMarkerReady = await detail.evaluate(() => {
      const marker = document.getElementById('doc-prompt-textarea') || document.getElementById('doc-sent-edit-textarea') || document.getElementById('doc-waiting-textarea');
      (window as unknown as { __acpIt185Marker?: Element | null }).__acpIt185Marker = marker;
      return Boolean(marker);
    });
    assert.equal(hiddenMarkerReady, true, '详情页初始应已渲染一次（抽屉隐藏时不再反复重建）');
    const baselineFullRenders = await sidebar.evaluate(() => (window as unknown as { __acpPerfCounters?: { fullRenderCount: number } }).__acpPerfCounters?.fullRenderCount ?? -1);

    // ① 连续切换选中项：列表容器/卡片节点复用，仅 .selected 精准切换，无整页 render
    await row1.click({ position: { x: 60, y: 10 } });
    await sidebar.locator('.step-row[data-node-id="n_185_1"].selected').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.step-row[data-node-id="n_185_2"].selected').count(), 0);
    await row2.click({ position: { x: 60, y: 10 } });
    await sidebar.locator('.step-row[data-node-id="n_185_2"].selected').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.step-row[data-node-id="n_185_1"].selected').count(), 0);
    const reuseState = await sidebar.evaluate(() => {
      const refs = (window as unknown as { __acpIt185?: { sc: Element | null; card: Element | null; head: Element | null } }).__acpIt185;
      return {
        sameSc: Boolean(refs && refs.sc === document.querySelector('.tree-scroll')),
        sameCard: Boolean(refs && refs.card === document.querySelector('.session-group[data-group-key="dlg_185_a"]')),
        sameHead: Boolean(refs && refs.head === document.querySelector('.session-group[data-group-key="dlg_185_a"] .session-head'))
      };
    });
    assert.equal(reuseState.sameSc, true, '切换选中项不得重建列表容器 .tree-scroll');
    assert.equal(reuseState.sameCard, true, '切换选中项不得重建 Session 卡片 DOM');
    assert.equal(reuseState.sameHead, true, '切换选中项不得重建 Session 卡片头部 DOM');
    const fullRendersAfterSelect = await sidebar.evaluate(() => (window as unknown as { __acpPerfCounters?: { fullRenderCount: number } }).__acpPerfCounters?.fullRenderCount ?? -1);
    assert.equal(fullRendersAfterSelect, baselineFullRenders, '连续切换选中项不得触发侧栏整页 render()');

    // ② 收起抽屉后验证隐藏期间不白跑详情重绘，再次单击轮次即呈现最新节点
    await detail.waitForFunction(
      () => {
        const bodyText = document.body.innerText || '';
        if (bodyText.includes('回响断言：连续切换侧栏第二轮正文')) return true;
        return Array.from(document.querySelectorAll('textarea')).some((el) => ((el as HTMLTextAreaElement).value || '').includes('回响断言：连续切换侧栏第二轮正文'));
      },
      undefined,
      { timeout: 5000 }
    );
    await closeInspector(win, sidebar);
    await detail.evaluate(() => {
      const marker = document.getElementById('doc-prompt-textarea') || document.getElementById('doc-sent-edit-textarea') || document.getElementById('doc-waiting-textarea');
      (window as unknown as { __acpIt185Marker?: Element | null }).__acpIt185Marker = marker;
    });
    await win.waitForTimeout(120);
    const hiddenMarkerSame = await detail.evaluate(() => {
      const marker = document.getElementById('doc-prompt-textarea') || document.getElementById('doc-sent-edit-textarea') || document.getElementById('doc-waiting-textarea');
      return Boolean(marker) && marker === (window as unknown as { __acpIt185Marker?: Element | null }).__acpIt185Marker;
    });
    assert.equal(hiddenMarkerSame, true, '抽屉隐藏期间不应白跑详情页整页 innerHTML 重建');

    await row2.click({ position: { x: 60, y: 10 } });
    await detail.waitForFunction(
      () => {
        const bodyText = document.body.innerText || '';
        if (bodyText.includes('回响断言：连续切换侧栏第二轮正文')) return true;
        return Array.from(document.querySelectorAll('textarea')).some((el) => ((el as HTMLTextAreaElement).value || '').includes('回响断言：连续切换侧栏第二轮正文'));
      },
      undefined,
      { timeout: 5000 }
    );

    // ③ 快捷搜索：切词更新预览、重复点击同一项不重写预览、底层侧栏不被重建
    await sidebar.evaluate(() => {
      const sc = document.querySelector('.tree-scroll');
      const cardEl = document.querySelector('.session-group[data-group-key="dlg_185_a"]');
      (window as unknown as { __acpIt185?: unknown }).__acpIt185 = {
        sc,
        card: cardEl,
        head: cardEl ? cardEl.querySelector('.session-head') : null
      };
    });
    await sidebar.locator('#task-search-trigger').click();
    await win.locator('#modal-quick-search').waitFor({ state: 'visible', timeout: 5000 });
    const qsInput = win.locator('#qs-search-input');
    await qsInput.fill('星尘链路');
    await win.locator('#qs-list .qs-item-node').first().waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#qs-list .qs-item-node').first().click();
    await win.waitForFunction(() => (document.getElementById('qs-preview')?.innerText || '').includes('星尘链路：连续切换侧栏第一轮正文'), undefined, { timeout: 5000 });
    await win.evaluate(() => {
      const inp = document.getElementById('qs-search-input');
      const body = document.querySelector('#qs-preview .qs-preview-body');
      (window as unknown as { __acpIt185Qs?: unknown }).__acpIt185Qs = { inp, body };
    });
    await win.locator('#qs-list .qs-item-node').first().click();
    const qsStable = await win.evaluate(() => {
      const refs = (window as unknown as { __acpIt185Qs?: { inp: Element | null; body: Element | null } }).__acpIt185Qs;
      return {
        sameInput: Boolean(refs && refs.inp === document.getElementById('qs-search-input')),
        sameBody: Boolean(refs && refs.body === document.querySelector('#qs-preview .qs-preview-body'))
      };
    });
    assert.equal(qsStable.sameInput, true, '快捷搜索切换预览不得重建搜索输入框');
    assert.equal(qsStable.sameBody, true, '重复选中同一命中项不应重写预览正文 DOM');

    await qsInput.fill('回响断言');
    await win.waitForFunction(() => (document.getElementById('qs-list')?.innerText || '').includes('回响断言第二轮'), undefined, { timeout: 5000 });
    await win.locator('#qs-list .qs-item-node').first().click();
    await win.waitForFunction(() => (document.getElementById('qs-preview')?.innerText || '').includes('回响断言：连续切换侧栏第二轮正文'), undefined, { timeout: 5000 });
    const underlyingSame = await sidebar.evaluate(() => {
      const refs = (window as unknown as { __acpIt185?: { sc: Element | null; card: Element | null; head: Element | null } }).__acpIt185;
      return Boolean(refs && refs.sc === document.querySelector('.tree-scroll') && refs.card === document.querySelector('.session-group[data-group-key="dlg_185_a"]'));
    });
    assert.equal(underlyingSame, true, '快捷搜索期间底层侧栏列表 DOM 不得被替换');
    await win.keyboard.press('Escape');
    await win.locator('#modal-quick-search').waitFor({ state: 'hidden', timeout: 5000 });

    assert.deepEqual(errors, []);
  });

  it('IT-186: 本主题左栏导航、智能收尾条、固定···与展开操作条、备注说明非指令化及总览脉络全链路', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it186-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seedState = {
      version: 2,
      activeTaskId: 't_186_dev',
      tasks: [
        {
          id: 't_186_dev',
          title: '开发工具主题',
          createdAt: now - 3600_000,
          updatedAt: now - 10_000,
          dialogs: [
            {
              id: 'dlg_186_a',
              kind: 'dialog',
              title: '对话 A：重构卡片交互',
              aiTool: 'Antigravity',
              sessionId: '18600001-1111-4111-8111-111111111111',
              outlineAppliedAt: now - 60_000,
              outlineNodeIds: ['n_186_1', 'n_186_2'],
              realNeed: '让卡片功能一眼可见且保持悬停安静',
              contextSummary: '固定右侧···按钮并新增展开态轻操作条。',
              sections: [{ id: 'sec_186_1', title: '交互落地', order: 0 }],
              lastActiveAt: now - 30_000,
              createdAt: now - 3600_000,
              updatedAt: now - 30_000
            },
            {
              id: 'dlg_186_pool',
              kind: 'topic',
              title: '待办池',
              sessionId: '',
              isInbox: true
            }
          ],
          nodes: [
            {
              id: 'n_186_1',
              title: '固定卡片更多按钮',
              promptText: '给卡片最右侧放固定占位的更多按钮',
              waitingNotes: '经验沉淀：固定占位可彻底避免悬停跳动',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_186_a',
              sectionId: 'sec_186_1',
              createdAt: now - 120_000,
              updatedAt: now - 120_000
            },
            {
              id: 'n_186_2',
              title: '总览页直列对话脉络',
              promptText: '在右侧总览抽屉直接展示可点击的对话脉络',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_186_a',
              sectionId: 'sec_186_1',
              createdAt: now - 60_000,
              updatedAt: now - 60_000
            },
            {
              id: 'n_186_draft',
              title: '草稿测试备注不锁定',
              promptText: '这是一条未发送草稿的正文内容',
              status: 'draft',
              dialogId: 'dlg_186_pool',
              createdAt: now - 50_000,
              updatedAt: now - 50_000
            }
          ]
        },
        {
          id: 't_186_biz',
          title: '业务运营主题',
          createdAt: now - 3600_000,
          updatedAt: now - 20_000,
          dialogs: [
            {
              id: 'dlg_186_biz',
              kind: 'dialog',
              title: '业务活动复盘',
              aiTool: 'Claude',
              sessionId: '18600002-1111-4111-8111-111111111111',
              lastActiveAt: now - 40_000,
              createdAt: now - 3600_000,
              updatedAt: now - 40_000
            }
          ],
          nodes: [
            {
              id: 'n_186_biz_1',
              title: '复盘活动转化漏斗',
              promptText: '梳理上周活动转化漏斗的核心流失点',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_186_biz',
              createdAt: now - 40_000,
              updatedAt: now - 40_000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seedState, null, 2), 'utf8');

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

    // 1. 严格专注当前主题：无左侧常驻跨主题列表（其他主题只在主动点左上主题胶囊时才出现）
    assert.equal(await win.locator('#topic-rail').count(), 0, '界面不得常驻跨主题列表打断专注');
    assert.ok(!(await win.locator('body').innerText()).includes('业务运营主题'), '默认工作画面不应出现其他无关主题名称');
    assert.equal(await win.locator('.topbar-topic-tabs').isVisible(), true, '顶栏应展示当前主题的「对话 / 草稿箱 / 主题设置」切换');

    // 2. 卡片固定 ··· 按钮打开菜单 + 展开后露出底部轻操作条，点「查看总览」直接打开含脉络的总览抽屉
    const moreBtn = sidebar.locator('.session-group[data-group-key="dlg_186_a"] .session-more-btn');
    await moreBtn.waitFor({ state: 'visible', timeout: 5000 });
    await moreBtn.click();
    await sidebar.locator('#row-context-menu [data-ctx-action="group-open-overview"]').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await sidebar.locator('#row-context-menu').waitFor({ state: 'detached', timeout: 3000 });

    await setSessionCardExpanded(sidebar, 'dlg_186_a', true);
    const expOverviewBtn = sidebar.locator('.session-group[data-group-key="dlg_186_a"] .session-expanded-actions [data-action="card-open-overview"]');
    await expOverviewBtn.waitFor({ state: 'visible', timeout: 5000 });
    await expOverviewBtn.click();
    await waitForInspectorState(win, sidebar, true, 6000);

    // 3. 右侧总览抽屉聚焦摘要与完整对话，不再重复展示左栏已有的轮次列表；在左侧展开卡片点某轮直达极简只读+备注抽屉
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    await dlgFrame.locator('#dlg-brief-section').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await dlgFrame.locator('#dlg-turns-section').count(), 0, '右侧总览抽屉不应重复列出左侧已有的轮次列表');
    await closeInspector(win, sidebar);
    await openNodeDetail(win, sidebar, 'n_186_1');
    const detailFrame = win.frame({ url: /\/view\/detail/ });
    assert.ok(detailFrame, 'detail frame should open from sidebar turn click');
    await detailFrame.waitForFunction(() => {
      const ta = document.getElementById('doc-waiting-textarea') as HTMLTextAreaElement | null;
      return Boolean(ta && ta.value.includes('经验沉淀：固定占位可彻底避免悬停跳动'));
    }, undefined, { timeout: 6000 });
    assert.equal(await detailFrame.locator('[data-action="copy-waiting-notes"]').count(), 0, '备注说明不得包含正式指令发送按钮');

    // 4. 切入草稿箱：草稿区不再显示「添加备注」按钮与备注框，正文保持自由可编辑态
    await win.locator('#btn-mode-drafts').click();
    await detailFrame.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 6000 });
    assert.equal(await detailFrame.locator('[data-action="expand-node-note"]').count(), 0, '草稿箱不应再展示「添加备注」按钮');
    assert.equal(await detailFrame.locator('#doc-waiting-textarea').count(), 0, '普通草稿不应渲染备注输入框');
    assert.equal(await detailFrame.locator('#doc-prompt-textarea').isVisible(), true, '草稿正文应保持自由可编辑');
    assert.equal(await detailFrame.locator('.sent-card').count(), 0, '草稿不得触发已发锁定卡片');

    // 5. 主动点左上主题切换胶囊切换到另一主题（业务运营主题）：完全隔离，不混入开发工具主题对话
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#task-ctx-list .task-ctx-item', { hasText: '业务运营主题' }).click();
    await sidebar.locator('.session-group[data-group-key="dlg_186_biz"]').waitFor({ state: 'visible', timeout: 6000 });
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_186_a"]').count(), 0, '切主题后严格隔离，不混入其他主题对话');

    assert.deepEqual(errors, []);
  });

  it('IT-188: 全站视觉层级与大白话体检收口（窄屏保主题名、总览已整理不抢蓝、草稿箱对齐与去限额焦虑、主题设置去黑话）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it188-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const seeded = {
      version: 2,
      activeTaskId: 't_188',
      tasks: [
        {
          id: 't_188',
          title: 'AI 协作规划器 · 体验打磨',
          dialogs: [
            {
              id: 'dlg_188_org',
              title: '已整理对话权重校验',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: 'it188-org-001',
              realNeed: '核对已整理状态下总览按钮权重与无记录提示。',
              outlineAppliedAt: now - 60000,
              outlineNodeCount: 1,
              sections: [{ id: 'sec_188_1', title: '收口校验', order: 0 }]
            },
            { id: 'dlg_188_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true }
          ],
          nodes: [
            {
              id: 'n_188_1',
              title: '已整理轮次一',
              promptText: '校验已整理总览抽屉按钮层级',
              waitingNotes: '经验沉淀：保持按钮轻重有序',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_188_org',
              sectionId: 'sec_188_1',
              sessionId: 'it188-org-001',
              growthKind: 'main',
              createdAt: now - 120000,
              updatedAt: now - 60000
            },
            {
              id: 'n_188_draft',
              title: '草稿排版对齐检查',
              promptText: '检查草稿箱写作助手标题左对齐与大白话文案',
              status: 'draft',
              dialogId: 'dlg_188_pool',
              sessionId: '',
              growthKind: 'main',
              createdAt: now - 30000,
              updatedAt: now - 30000
            }
          ],
          unexpectedItems: [],
          updatedAt: now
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

    // 1. 宽屏明确显示「软件设置」，920px 窄窗口下保住主题名可读且设置仍保留中文「设置」非孤立图标
    await win.setViewportSize({ width: 1280, height: 800 });
    await win.waitForTimeout(150);
    assert.ok((await win.locator('#btn-settings').innerText()).includes('软件设置'), '宽屏顶栏右上角应明确标识「软件设置」');
    await win.setViewportSize({ width: 920, height: 700 });
    await win.waitForTimeout(200);
    assert.ok((await win.locator('#btn-settings').innerText()).includes('设置'), '920px 窄窗下设置按钮应保留中文标签防误认');
    const pillWidth = await win.locator('#btn-task-context').evaluate((el) => el.getBoundingClientRect().width);
    assert.ok(pillWidth >= 130, `920px 窄窗下主题切换器应保留足够可读宽度，实得：${pillWidth}`);
    await win.setViewportSize({ width: 1280, height: 800 });

    // 2. 已整理对话总览：重新整理降级为次级 ghost-btn，且底部来源栏文案大白话化
    await setSessionCardExpanded(sidebar, 'dlg_188_org', true);
    await sidebar.locator('.session-group[data-group-key="dlg_188_org"] [data-action="card-open-overview"]').click();
    await waitForInspectorState(win, sidebar, true, 6000);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    const orgBtn = dlgFrame.locator('#dlg-brief-section [data-action="auto-outline-dlg"]');
    await orgBtn.waitFor({ state: 'visible', timeout: 5000 });
    const orgBtnCls = (await orgBtn.getAttribute('class')) || '';
    assert.ok(orgBtnCls.includes('ghost-btn') && !orgBtnCls.includes('primary-btn'), `已整理状态下重跑整理按钮应降级为次级按钮，实得 class=${orgBtnCls}`);
    const cfgSummaryText = await dlgFrame.locator('#dlg-config-details .overview-config-summary').innerText();
    assert.ok(cfgSummaryText.includes('对话编号与记录位置'), `底部来源栏应为大白话，实得：${cfgSummaryText}`);

    // 3. 草稿箱：少于 3 条草稿不显示「上限」焦虑；主按钮为「复制草稿」；写作助手标题严格左对齐
    await win.locator('#btn-mode-drafts').click();
    const detailFrame = win.frame({ url: /\/view\/detail/ });
    assert.ok(detailFrame, 'detail frame should exist');
    await detailFrame.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 6000 });
    const topicBadgeText = await sidebar.locator('.session-group[data-group-key="dlg_188_pool"] .session-kind-badge.is-topic').innerText();
    assert.ok(!topicBadgeText.includes('上限'), `少于 3 条草稿时不应显示限额焦虑，实得：${topicBadgeText}`);
    assert.ok((await detailFrame.locator('[data-action="copy-prompt"]').innerText()).includes('复制草稿'), '草稿箱主按钮应为「复制草稿」');
    const advBtn = detailFrame.locator('#btn-prompt-advice');
    if (!(await detailFrame.locator('#doc-advice-panel').isVisible().catch(() => false))) {
      await advBtn.click();
      await detailFrame.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    }
    const alignDelta = await detailFrame.evaluate(() => {
      const title = document.querySelector('#doc-advice-panel .advice-title');
      const ready = document.querySelector('#doc-advice-panel .ctx-ready-title') || document.querySelector('#doc-advice-panel .advice-tabs-bar');
      if (!title || !ready) return 999;
      return Math.abs(title.getBoundingClientRect().left - ready.getBoundingClientRect().left);
    });
    assert.ok(alignDelta <= 8, `写作助手标题应与下方内容区左对齐，实得偏差=${alignDelta}px`);

    // 4. 主题设置：大白话目录命名、写作助手页签与「全部对话与草稿」删除提示
    await win.locator('#btn-topbar-task-detail').click();
    const tdFrame = win.frameLocator('iframe[src*="/view/task-detail"]').first();
    await tdFrame.locator('.td-card').waitFor({ state: 'visible', timeout: 6000 });
    const tdText = await tdFrame.locator('body').innerText();
    assert.ok(tdText.includes('主工作文件夹') && tdText.includes('参考文件夹') && tdText.includes('快捷指令与最近文件') && tdText.includes('活动模块') && !tdText.includes('常用模板') && tdText.includes('全部对话与草稿'), `主题设置页应全部统一为大白话，实得：${tdText}`);
    assert.equal(await tdFrame.locator('.td-mode-tab').count(), 0, '顶部旧 Tab 栏应已升级为左右栏导航');
    assert.ok(!tdText.includes('在旗下新建子主题'), '不应再出现生硬的「在旗下新建子主题」');
    assert.ok(!tdText.includes('子主题') && !tdText.includes('归属上级') && !tdText.includes('主题层级'), '主题设置不应再出现父子层级配置块');

    assert.deepEqual(errors, []);
  });

  it('IT-191: 草稿箱空态不劈屏、左栏模式严格同步，复制草稿不锁死且上限 3 条使用大白话', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it191-drafts-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const sid = '19101911-aaaa-4111-8111-191191191191';
    fs.writeFileSync(
      path.join(plannerDir, 'planner-state.json'),
      JSON.stringify(
        {
          version: 2,
          activeTaskId: 't_191',
          tasks: [
            {
              id: 't_191',
              title: '草稿箱空态与复制防复发回归',
              createdAt: now - 10_000,
              updatedAt: now - 1000,
              dialogs: [
                {
                  id: 'dlg_191_sess',
                  title: '客户反馈对话',
                  kind: 'dialog',
                  aiTool: 'Claude Code',
                  sessionId: sid,
                  lastActiveAt: now - 2000,
                  createdAt: now - 9000,
                  updatedAt: now - 2000
                }
              ],
              nodes: [
                {
                  id: 'n_191_turn',
                  title: '第一轮：整理客户反馈',
                  promptText: '帮我汇总客户反馈里的高频问题',
                  status: 'done',
                  isSentLocked: true,
                  dialogId: 'dlg_191_sess',
                  sessionId: sid,
                  growthKind: 'main',
                  createdAt: now - 3000,
                  updatedAt: now - 2000
                }
              ],
              unexpectedItems: []
            }
          ]
        },
        null,
        2
      ),
      'utf8'
    );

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

    // 从对话页打开单轮详情并进入备注编辑状态
    await setSessionCardExpanded(sidebar, 'dlg_191_sess', true);
    await openNodeDetail(win, sidebar, 'n_191_turn');
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail frame should exist');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-waiting-textarea').click();
    await detail.locator('#doc-waiting-textarea').fill('切去草稿箱前的正在编辑备注');

    // 1. 切到空草稿箱：空态舞台可见、真正隐藏编辑器面板，不上下劈屏；左栏彻底同步为草稿箱模式
    await win.locator('#btn-mode-drafts').click();
    await win.locator('#drafts-empty-stage').waitFor({ state: 'visible', timeout: 6000 });
    await win.waitForFunction(() => {
      const panels = document.getElementById('tab-panels');
      if (!panels) return false;
      const cs = getComputedStyle(panels);
      return panels.classList.contains('hidden') && (cs.display === 'none' || panels.getBoundingClientRect().height === 0);
    }, undefined, { timeout: 5000 });
    assert.equal(await win.locator('#drafts-empty-stage').isVisible(), true, '空态引导舞台应可见');
    assert.equal(await win.locator('#tab-panels').isVisible(), false, '空态下编辑器面板必须真实不可见，防止上下劈屏');
    assert.equal(await detail.locator('#doc-waiting-textarea').isVisible().catch(() => false), false, '不应露出旧会话编辑器');
    await sidebar.locator('.drafts-sidebar-head').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.drafts-empty-quiet', { hasText: '暂无草稿' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.board-empty-state').count(), 0, '草稿箱空态左栏不应重复铺整套空态卡片');
    assert.equal(await sidebar.locator('.tree-scroll .triage-cta-primary').count(), 0, '左栏空态不应重复蓝色主按钮');
    assert.equal(await sidebar.locator('.drafts-sidebar-head [data-action="quick-record-todo"]').count(), 1, '左栏顶部应保留轻量「＋ 新建草稿」入口');
    assert.equal(await sidebar.locator('.board-filter-bar').count(), 0, '草稿箱模式不应残留对话筛选条');
    assert.equal(await sidebar.locator('.step-row').count(), 0, '草稿箱模式不应残留对话列表条目');
    const emptySidebarText = await sidebar.locator('body').innerText();
    assert.ok(!emptySidebarText.includes('去导入新对话') && !emptySidebarText.includes('活跃') && !emptySidebarText.includes('多选'), `草稿箱左栏不应残留对话页元素，实得：${emptySidebarText}`);

    // 2. 点空态「＋ 新建草稿」正常起草，面板重新可见
    await win.locator('#btn-drafts-empty-create').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 6000 });
    await win.locator('#drafts-empty-stage').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await win.locator('#tab-panels').isVisible(), true, '有草稿后编辑器面板应恢复可见');
    await detail.locator('#doc-prompt-textarea').fill('第一条草稿：先写清楚要做什么');
    await detail.locator('#doc-prompt-textarea').blur();
    await win.waitForTimeout(200);
    const draftNavBtns = detail.locator('.crumb-right [data-action="nav-step"]');
    assert.equal(await draftNavBtns.count(), 2, '草稿编辑页应保留上一条/下一条按钮');
    assert.equal(await draftNavBtns.evaluateAll((btns) => btns.every((b) => (b as HTMLButtonElement).disabled)), true, '仅 1 条草稿时上一条与下一条均应保持禁用态');

    // 3. 建满 3 条后再次新建触发大白话上限弹窗
    for (const text of ['第二条草稿：补充约束', '第三条草稿：验收标准']) {
      await sidebar.locator('.drafts-sidebar-head [data-action="quick-record-todo"]').click();
      await detail.waitForFunction(() => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '', undefined, { timeout: 5000 });
      await detail.locator('#doc-prompt-textarea').fill(text);
      await detail.locator('#doc-prompt-textarea').blur();
      await win.waitForTimeout(200);
    }
    await sidebar.locator('.drafts-sidebar-head [data-action="quick-record-todo"]').click();
    await win.locator('#modal-todo-limit').waitFor({ state: 'visible', timeout: 5000 });
    const limitText = await win.locator('#modal-todo-limit').innerText();
    assert.ok(limitText.includes('草稿箱已有 3 条草稿'), `上限弹窗应使用草稿大白话，实得：${limitText}`);
    assert.ok(!limitText.includes('一级待办') && !limitText.includes('待办池'), `上限弹窗不得含旧词，实得：${limitText}`);
    await win.locator('#todo-limit-cancel-btn').click();
    await win.locator('#modal-todo-limit').waitFor({ state: 'hidden', timeout: 5000 });

    // 4. 编辑草稿后点「复制草稿」：复制成功且正文保持可编辑，不出现旧锁定卡片
    const promptBox = detail.locator('#doc-prompt-textarea');
    await promptBox.fill('编辑后的草稿：复制后仍可直接修改');
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copied.includes('编辑后的草稿：复制后仍可直接修改'), `复制草稿应写入剪贴板，实得：${copied}`);
    assert.equal(await detail.locator('.sent-card').count(), 0, '复制草稿不得生成已发锁定卡片');
    const detailText = await detail.locator('body').innerText();
    for (const oldCopy of ['本轮已发需求指令', '修改原文', '标记完成']) {
      assert.ok(!detailText.includes(oldCopy), `复制草稿后不应出现旧卡片文案「${oldCopy}」`);
    }
    assert.equal(await promptBox.isVisible(), true, '复制后草稿正文仍应可见可编辑');
    await promptBox.fill('编辑后的草稿：复制后仍可直接修改（继续编辑）');
    assert.ok((await promptBox.inputValue()).includes('继续编辑'), '复制后正文仍可直接输入修改');

    assert.deepEqual(errors, []);
  });

  it('IT-191: 单视图完整聊天记录 / 导出 Markdown 可返回，且无多标签分屏与父子主题残留', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it191-single-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const sid = '19101912-bbbb-4111-8111-191191191192';
    const logPath = path.join(tmpHome, 'it191-session.jsonl');
    fs.writeFileSync(
      logPath,
      [
        JSON.stringify({ type: 'session_meta', payload: { id: sid, cwd: tmpHome } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '把多标签栏和分屏对照彻底收起，只保留单视图返回链路' }] } }),
        JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '已收口单视图返回链路。' }] } })
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(plannerDir, 'planner-state.json'),
      JSON.stringify(
        {
          version: 2,
          activeTaskId: 't_191b',
          tasks: [
            {
              id: 't_191b',
              title: '单视图返回链路回归主题',
              createdAt: now - 10_000,
              updatedAt: now - 1000,
              dialogs: [
                {
                  id: 'dlg_191b_sess',
                  title: '返回链路验证对话',
                  kind: 'dialog',
                  aiTool: 'Codex',
                  sessionId: sid,
                  logFilePath: logPath,
                  realNeed: '验证完整聊天记录与导出 Markdown 都能安全返回',
                  contextSummary: '单视图收口后的返回链路。',
                  outlineAppliedAt: now - 5000,
                  outlineNodeIds: ['n_191b_1'],
                  lastActiveAt: now - 2000,
                  createdAt: now - 9000,
                  updatedAt: now - 2000
                }
              ],
              nodes: [
                {
                  id: 'n_191b_1',
                  title: '第一轮：收口单视图',
                  promptText: '把多标签栏和分屏对照彻底收起，只保留单视图返回链路',
                  status: 'done',
                  isSentLocked: true,
                  dialogId: 'dlg_191b_sess',
                  sessionId: sid,
                  growthKind: 'main',
                  createdAt: now - 3000,
                  updatedAt: now - 2000
                }
              ],
              unexpectedItems: []
            }
          ]
        },
        null,
        2
      ),
      'utf8'
    );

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

    // 1. 打开对话总览，无多标签栏与分屏按钮
    await openSessionOverview(win, sidebar, 'dlg_191b_sess');
    await waitForTabViewActive(win, 'dialog', 5000);
    assert.equal(await win.locator('.tab-bar, .pane-header-col, #btn-new-tab, #btn-split-pane, #btn-pin-inspector').count(), 0, '单视图下不应出现多标签栏与分屏按钮');

    // 2. 查看完整聊天记录 -> 打开阅读器 -> 点「← 返回」回到对话总览
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    const logBtn = dlgFrame.locator('[data-action="read-dlg-log"]');
    await logBtn.waitFor({ state: 'visible', timeout: 5000 });
    await logBtn.click();
    await waitForTabViewActive(win, 'logReader', 6000);
    await win.locator('#btn-inspect-back').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#btn-inspect-back').isVisible(), true, '完整聊天记录页应提供「← 返回」');
    await win.locator('#btn-inspect-back').click();
    await waitForTabViewActive(win, 'dialog', 6000);

    // 3. 导出 Markdown -> 打开导出面板 -> 点「← 返回」回到对话总览
    await win.locator('#btn-more-menu').click();
    await win.locator('#more-menu button[data-cmd="exportMarkdown"]').click();
    await win.locator('#panel-markdown').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-inspect-back').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await win.locator('#md-textarea').inputValue()).includes('单视图返回链路回归主题'), '导出 Markdown 应包含当前主题内容');
    await win.locator('#btn-inspect-back').click();
    await waitForTabViewActive(win, 'dialog', 6000);
    assert.equal(await win.locator('#panel-markdown').isVisible(), false, '返回后不应继续遮挡对话总览');

    // 4. 主题切换器无「＋ 子主题」，主题设置无父子层级配置块
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    const ctxText = await win.locator('#task-ctx-popover').innerText();
    assert.ok(!ctxText.includes('子主题') && !ctxText.includes('归属上级'), `主题切换器不应残留子主题入口，实得：${ctxText}`);
    assert.equal(await win.locator('#task-ctx-popover .task-ctx-item.is-child-task').count(), 0, '主题切换器不应渲染子主题层级');
    await win.keyboard.press('Escape');
    await win.locator('#task-ctx-popover').waitFor({ state: 'hidden', timeout: 5000 });

    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    const tdFrame = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(tdFrame, 'taskDetail frame should exist');
    await tdFrame.locator('.td-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await tdFrame.locator('[data-action="create-child-task"], #td-parent-select, #td-parent-banner').count(), 0, '主题设置不应再提供父子层级配置块');
    const tdBodyText = await tdFrame.locator('body').innerText();
    for (const oldTxt of ['子主题', '归属上级', '主题层级', '双窗对照', '调教']) {
      assert.ok(!tdBodyText.includes(oldTxt), `主题设置不应残留父子主题文案「${oldTxt}」`);
    }
    assert.ok(tdBodyText.includes('日常协作与存放说明'), `主工作文件夹副标题应更直白，实得：${tdBodyText}`);

    // 5. 软件设置弹窗：路径输入独占一行，三个按钮横向单行齐平不折行，说明文案不暴露隐藏目录路径
    await win.locator('#btn-settings').click();
    await win.locator('#modal-settings').waitFor({ state: 'visible', timeout: 5000 });
    const storageLayout = await win.locator('#modal-settings').evaluate(() => {
      const input = document.getElementById('set-storage-path') as HTMLInputElement | null;
      const ids = ['set-pick-storage', 'set-reset-storage', 'set-reveal-storage'];
      const btns = ids.map((id) => document.getElementById(id) as HTMLButtonElement | null);
      const hint = document.querySelector('#modal-settings .setting-row .setting-hint') as HTMLElement | null;
      const ib = input ? input.getBoundingClientRect() : null;
      const brs = btns.map((b) => (b ? b.getBoundingClientRect() : null));
      return {
        hasAll: Boolean(input && btns.every(Boolean)),
        inputFullWidth: Boolean(ib && input && ib.width >= (input.parentElement?.clientWidth || 0) - 2),
        inputBottom: ib ? ib.bottom : 0,
        btnTopMin: Math.min(...brs.map((r) => (r ? r.top : 9999))),
        btnTopMax: Math.max(...brs.map((r) => (r ? r.top : 0))),
        btnHeights: brs.map((r) => (r ? Math.round(r.height) : 0)),
        hintText: hint ? hint.innerText : ''
      };
    });
    assert.equal(storageLayout.hasAll, true, '数据保存位置输入框与三个按钮应齐全');
    assert.equal(storageLayout.inputFullWidth, true, '路径输入框应独占整行');
    assert.ok(storageLayout.inputBottom <= storageLayout.btnTopMin + 1, '三个按钮应排在输入框下方');
    assert.ok(storageLayout.btnTopMax - storageLayout.btnTopMin <= 1, `三个按钮应横向单行齐平，实得：${JSON.stringify(storageLayout)}`);
    assert.ok(storageLayout.btnHeights.every((h) => h > 0 && h <= 36), `按钮不应折行撑高，实得高度：${storageLayout.btnHeights.join(',')}`);
    assert.ok(storageLayout.hintText.includes('用户主目录的软件数据文件夹') && !storageLayout.hintText.includes('~/.ai-collab-planner'), `说明文案应通俗且不暴露隐藏目录，实得：${storageLayout.hintText}`);
    await win.locator('#set-close').click();
    await win.locator('#modal-settings').waitFor({ state: 'hidden', timeout: 3000 });

    assert.deepEqual(errors, []);
  });

  it('IT-192: 草稿箱保持白纸纯净、写作助手上下文配齐与单次排除复制，以及主题设置活动模块管理/健康体检/AI 增量同步/近期现场素材联动', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it192-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const workspace = path.join(tmpHome, 'work', 'active-module-demo');
    const payDir = path.join(workspace, 'pay');
    const extraDir = path.join(workspace, 'extra');
    const writerDir = path.join(workspace, 'skills', 'writer');
    const missingPayPath = path.join(workspace, 'gone-pay');
    const downloadsDir = path.join(tmpHome, 'Downloads');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(payDir, { recursive: true });
    fs.mkdirSync(extraDir, { recursive: true });
    fs.mkdirSync(writerDir, { recursive: true });
    fs.mkdirSync(downloadsDir, { recursive: true });

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const writeRecentFile = (name: string, ageMs: number) => {
      const p = path.join(downloadsDir, name);
      fs.writeFileSync(p, 'fresh file', 'utf8');
      const t = new Date(now - ageMs);
      fs.utimesSync(p, t, t);
    };
    writeRecentFile('fresh-brief.pdf', 60 * 1000);
    writeRecentFile('fresh-notes.md', 2 * 60 * 1000);
    writeRecentFile('.hidden.pdf', 1000);
    writeRecentFile('old-file.pdf', 20 * 60 * 1000);

    const makeSeedNode = (id: string, title: string, promptText: string) => ({
      id,
      title,
      promptText,
      status: 'draft',
      dialogMode: 'inherit',
      sessionId: '',
      dialogId: 'dlg_192_pool',
      parentId: '',
      growthKind: 'main',
      criteria: [],
      extraNotes: '',
      dependsOnId: '',
      collapsed: false,
      children: [],
      createdAt: now - 5000,
      updatedAt: now - 5000
    });

    const seed = {
      version: 2,
      activeTaskId: 'task_192',
      maxTopLevelTodos: 0,
      tasks: [
        {
          id: 'task_192',
          title: '活动模块全链路验收',
          rootSessionId: '',
          firstPrompt: '',
          projectPath: workspace,
          projectLinks: [{ id: 'ai_link_192', role: 'ai', path: workspace }],
          activeModules: [
            {
              id: 'mod_pay',
              name: '支付回调',
              description: '支付回调与幂等校验相关文件',
              contextNote: '支付回调必须做幂等校验，重复通知只处理一次。',
              keywords: ['支付', '回调', '幂等'],
              paths: [payDir, missingPayPath],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso
            },
            {
              id: 'mod_mech',
              name: '轻路标机制',
              description: '纯流程约定，不绑定具体文件',
              contextNote: '先确认变更清单，再统一执行，不自动改动文件。',
              keywords: ['机制', '约定'],
              paths: [],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso
            },
            {
              id: 'mod_arch',
              name: '旧版活动模块',
              description: '已经归档的旧模块',
              keywords: ['旧版'],
              paths: [extraDir],
              status: 'archived',
              createdAt: nowIso,
              updatedAt: nowIso
            },
            {
              id: 'mod_stale',
              name: '超过三十天未用模块',
              description: '很久没有用到的模块',
              keywords: ['旧项目'],
              paths: [payDir],
              status: 'active',
              createdAt: new Date(now - 60 * 24 * 60 * 60 * 1000).toISOString(),
              updatedAt: new Date(now - 60 * 24 * 60 * 60 * 1000).toISOString(),
              lastUsedAt: new Date(now - 40 * 24 * 60 * 60 * 1000).toISOString()
            }
          ],
          recentFilesEnabled: false,
          recentFilesDir: downloadsDir,
          lastUsedModuleId: 'mod_pay',
          dialogs: [{ id: 'dlg_192_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true }],
          nodes: [
            makeSeedNode('n192_plain', '日常采购清单', '帮我列一份周末采购清单'),
            makeSeedNode('n192_blank', '', ''),
            makeSeedNode('n192_kw', '', ''),
            makeSeedNode('n192_mech', '轻路标纯机制草稿', '请按约定整理这条需求'),
            makeSeedNode('n192_link', '支付幂等检查', '请检查支付回调幂等逻辑')
          ],
          unexpectedItems: [],
          createdAt: now - 10000,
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

    let sidebar = win.frame({ url: /\/view\/sidebar/ });
    let detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');
    const selectDraftNode = async (id: string) => {
      await sidebar!.locator('.step-row[data-node-id="' + id + '"]').click();
      await waitForCondition(
        win,
        async () => (await detail!.locator('.doc-workspace').getAttribute('data-node-id')) === id,
        4000,
        '切换草稿 ' + id
      );
    };

    // 1. 日常简单任务：中栏保持纯净白纸（无顶部模块下拉/工具条、无底部近期下载候选条）
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n192_plain"]').waitFor({ state: 'visible', timeout: 5000 });
    await selectDraftNode('n192_plain');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await detail.locator('.doc-editor .ctx-module-select, .doc-workspace-main .ctx-module-select, .doc-editor .mod-toolbar, .doc-workspace-main .mod-list').count(),
      0,
      '中栏顶部与内部不得新增活动模块下拉框或管理工具条'
    );
    assert.equal(
      await detail.locator('.doc-workspace-main [data-action="toggle-recent-files"], .doc-editor .ctx-recent').count(),
      0,
      '中栏底部不得常驻近期下载文件候选条'
    );
    assert.equal(await detail.locator('.doc-editor .attach-strip').count(), 0, '无附件草稿中栏应保持纯净白纸');

    // 2. 新建空白草稿默认三栏展开写作助手，可沿用上次模块，写作助手收起后按钮带轻圆点提示
    await selectDraftNode('n192_blank');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#advice-context-ready').waitFor({ state: 'visible', timeout: 5000 });
    const ctxText = await detail.locator('#advice-context-ready').innerText();
    assert.ok(ctxText.includes('背景与文件') && ctxText.includes('活动模块'), '写作助手顶部应呈现背景与文件及活动模块区块');
    const moduleOptionsText = await detail.locator('#advice-module-select').innerText();
    assert.ok(moduleOptionsText.includes('不关联') && moduleOptionsText.includes('＋ 新建模块') && moduleOptionsText.includes('编辑模块 ›'));
    assert.ok(
      moduleOptionsText.includes('超过三十天未用模块（少用）'),
      '超过 30 天未用但未归档的模块仍应出现在下拉并标注（少用）'
    );
    assert.ok(!moduleOptionsText.includes('旧版活动模块'), '已归档模块不应出现在活跃下拉');
    const optionTexts = await detail.locator('#advice-module-select option').allInnerTexts();
    const staleOptIdx = optionTexts.findIndex((t) => t.includes('超过三十天未用模块'));
    const recentOptIdx = optionTexts.findIndex((t) => t.includes('支付回调'));
    assert.ok(staleOptIdx > recentOptIdx && recentOptIdx >= 0, '近期常用模块应排在少用模块之前');
    await detail.locator('#advice-module-suggest-slot .ctx-suggest-row', { hasText: '继续用『支付回调』' }).waitFor({ state: 'visible', timeout: 3000 });
    await detail.locator('#advice-module-suggest-slot [data-action="advice-attach-module"]').click();
    await detail.locator('#advice-attached-modules .ctx-mod-pill[data-attached-module-id="mod_pay"]').waitFor({ state: 'visible', timeout: 3000 });
    await detail.locator('.attach-strip .attach-module-chip').first().waitFor({ state: 'visible', timeout: 3000 });
    await detail.locator('[data-action="close-prompt-advice"]').click();
    await detail.locator('#btn-prompt-advice .advice-entry-dot').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(
      await detail.locator('#btn-prompt-advice').getAttribute('data-linked-module-name'),
      '支付回调',
      '写作助手收起态按钮应带模块提示'
    );

    // 3. 正文关键词命中后右栏柔和浮现联想，一键挂上并带入中栏路径芯片
    await selectDraftNode('n192_kw');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#btn-prompt-advice').click();
    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('请帮我优化支付回调的失败重试');
    await detail.locator('#advice-module-suggest-slot .ctx-suggest-row', { hasText: '疑似『支付回调』' }).waitFor({ state: 'visible', timeout: 4000 });
    await detail.locator('#advice-module-suggest-slot [data-action="advice-attach-module"]').click();
    await detail.locator('#advice-attached-modules .ctx-mod-pill[data-attached-module-id="mod_pay"]').waitFor({ state: 'visible', timeout: 3000 });
    await detail.locator('.attach-strip .attach-module-chip').first().waitFor({ state: 'visible', timeout: 3000 });

    // 4. 写作助手选择活动模块 -> 中栏实时带入路径芯片（含失效琥珀提示）-> 单次排除/恢复 -> 复制草稿拼出正确附件路径
    await selectDraftNode('n192_link');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    if (!(await detail.locator('#doc-advice-panel').isVisible().catch(() => false))) {
      await detail.locator('#btn-prompt-advice').click();
      await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    }
    await detail.locator('#advice-module-select').selectOption('mod_pay');
    await waitForCondition(
      win,
      async () => (await detail!.locator('.attach-strip .attach-module-chip[data-module-path]').count()) === 2,
      4000,
      '选择活动模块后中栏带入全部模块路径芯片'
    );
    await detail.locator('.attach-strip .attach-module-note-chip').waitFor({ state: 'visible', timeout: 3000 });
    const payNotePreview = detail.locator('.ctx-module-note-preview');
    await payNotePreview.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await payNotePreview.innerText()).includes('模块说明：'), '右栏约定预览应带模块说明前缀');
    assert.ok((await payNotePreview.innerText()).includes('支付回调必须做幂等校验'), '右栏应展示所选模块的模块说明预览');
    await waitForCondition(
      win,
      async () => (await detail!.locator('#doc-att-count-badge').innerText()) === '附件 1',
      4000,
      '中栏顶部附件数只计有效未排除文件附件（不含失效路径与模块说明）'
    );
    const stripLabelText = await detail.locator('.attach-strip[data-scope="prompt"] .att-strip-label').innerText();
    assert.equal(stripLabelText.trim(), '📎 附件(1)', '中栏底部文件附件数应与顶部一致');
    await waitForCondition(
      win,
      async () => {
        const badge = sidebar!.locator('.step-row[data-node-id="n192_link"] .badge-attach');
        return (await badge.count()) === 1 && (await badge.innerText()).trim() === '📎1';
      },
      5000,
      '左栏草稿附件数应与中栏顶部/底部文件附件数严格一致'
    );
    const payChip = detail.locator('.attach-module-chip[data-module-path="' + payDir + '"]');
    const missingChip = detail.locator('.attach-module-chip[data-module-path="' + missingPayPath + '"]');
    assert.ok((await payChip.innerText()).includes('支付回调'), '模块路径芯片应带模块名标识');
    await missingChip.locator('.attach-invalid-badge', { hasText: '失效' }).waitFor({ state: 'visible', timeout: 4000 });

    await payChip.locator('[data-action="exclude-module-path"]').click();
    await waitForCondition(
      win,
      async () => await detail!.locator('.attach-module-chip[data-module-path="' + payDir + '"]').evaluate((el) => el.classList.contains('is-excluded')),
      3000,
      '单次排除后模块路径芯片应变为虚线排除态'
    );
    await detail.locator('.attach-module-chip[data-module-path="' + payDir + '"] [data-action="restore-module-path"]', { hasText: '恢复' }).waitFor({ state: 'visible', timeout: 3000 });
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const n = disk.tasks[0].nodes.find((x: { id: string }) => x.id === 'n192_link');
          return Array.isArray(n?.excludedModulePaths) && n.excludedModulePaths.includes(payDir);
        } catch {
          return false;
        }
      },
      4000,
      '单次排除状态应落盘到当前草稿'
    );
    const diskAfterExclude = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const payModOnDisk = diskAfterExclude.tasks[0].activeModules.find((m: { id: string }) => m.id === 'mod_pay');
    assert.ok(payModOnDisk.paths.includes(payDir), '单次排除不得修改活动模块定义本身');
    await detail.locator('.attach-module-chip[data-module-path="' + payDir + '"] [data-action="restore-module-path"]').click();
    await waitForCondition(
      win,
      async () => !(await detail!.locator('.attach-module-chip[data-module-path="' + payDir + '"]').evaluate((el) => el.classList.contains('is-excluded'))),
      3000,
      '点击恢复后路径芯片恢复可复制状态'
    );
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    const copiedText = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copiedText.includes('请检查支付回调幂等逻辑'), '复制草稿应包含正文');
    assert.ok(
      copiedText.includes('[补充背景参考（来自活动模块「支付回调」；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]\n支付回调必须做幂等校验，重复通知只处理一次。'),
      '复制草稿应拼入带冲突确认护栏的关联模块说明'
    );
    assert.ok(copiedText.includes('[附件路径（可直接供终端 AI 读取）]'), '复制草稿应沿用既有附件路径块格式');
    assert.ok(
      copiedText.indexOf('[补充背景参考（来自活动模块「支付回调」') < copiedText.indexOf('[附件路径（可直接供终端 AI 读取）]'),
      '模块说明应排在附件路径块之前'
    );
    assert.ok(copiedText.includes(payDir), '复制草稿应拼入有效且未排除的模块路径');
    assert.ok(!copiedText.includes(missingPayPath), '失效路径不应拼入复制内容');

    // 4a-multi. 同草稿叠加第二个活动模块（多选胶囊 + 双模块说明拼接 + 独立取消关联）
    await detail.locator('#advice-module-select').selectOption('mod_mech');
    await detail.locator('#advice-attached-modules .ctx-mod-pill[data-attached-module-id="mod_mech"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await detail.locator('#advice-attached-modules .ctx-mod-pill').count(), 2, '同一草稿应支持同时挂多个活动模块');
    assert.equal(await detail.locator('.attach-strip .attach-module-note-chip').count(), 2, '中栏应展示两个关联模块的说明芯片');
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    const multiCopiedText = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(
      multiCopiedText.includes('[补充背景参考（来自活动模块「支付回调」「轻路标机制」；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]'),
      '多模块复制应拼出统一冲突确认头'
    );
    assert.ok(multiCopiedText.includes('【支付回调】\n支付回调必须做幂等校验，重复通知只处理一次。'));
    assert.ok(multiCopiedText.includes('【轻路标机制】\n先确认变更清单，再统一执行，不自动改动文件。'));
    await detail.locator('#advice-attached-modules .ctx-mod-pill[data-attached-module-id="mod_mech"] [data-action="advice-detach-module"]').click();
    await waitForCondition(
      win,
      async () => (await detail!.locator('#advice-attached-modules .ctx-mod-pill').count()) === 1,
      3000,
      '点击 × 应仅取消单个模块关联并保留其余模块'
    );

    // 4b. 0 路径纯抽象机制模块：右栏约定预览 + 中栏模块说明芯片 + 单次排除/恢复 + 复制带模块背景
    await selectDraftNode('n192_mech');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    if (!(await detail.locator('#doc-advice-panel').isVisible().catch(() => false))) {
      await detail.locator('#btn-prompt-advice').click();
      await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    }
    await detail.locator('#advice-module-select').selectOption('mod_mech');
    const mechPreview = detail.locator('.ctx-module-note-preview');
    await mechPreview.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await mechPreview.innerText()).includes('模块说明：'), '纯机制模块右栏预览应带模块说明前缀');
    assert.ok((await mechPreview.innerText()).includes('先确认变更清单，再统一执行'), '纯机制模块应在右栏展示模块说明预览');
    const mechNoteChip = detail.locator('.attach-module-note-chip');
    await mechNoteChip.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await mechNoteChip.innerText()).includes('轻路标机制') && (await mechNoteChip.innerText()).includes('模块说明'));
    assert.equal(
      (await detail.locator('.attach-strip[data-scope="prompt"] .att-strip-label').innerText()).trim(),
      '模块说明',
      '0 路径纯机制模块底部标签应显示模块说明，不显示 📎 附件(0)'
    );
    assert.equal(
      (await detail.locator('#doc-att-count-badge').innerText()).trim(),
      '模块说明',
      '0 路径纯机制模块顶部不应显示误导性的附件数字'
    );
    assert.equal(
      await sidebar!.locator('.step-row[data-node-id="n192_mech"] .badge-attach').count(),
      0,
      '模块说明不计入左栏文件附件数'
    );
    assert.equal(
      await detail.locator('.attach-strip .attach-module-chip[data-module-path]').count(),
      0,
      '0 路径纯机制模块不应生成路径芯片'
    );
    await mechNoteChip.locator('[data-action="exclude-module-context-note"]').click();
    await waitForCondition(
      win,
      async () => await detail!.locator('.attach-module-note-chip').evaluate((el) => el.classList.contains('is-excluded')),
      3000,
      '点 × 后模块说明芯片应变为已排除态'
    );
    await detail.locator('.attach-module-note-chip [data-action="restore-module-context-note"]', { hasText: '恢复' }).waitFor({ state: 'visible', timeout: 3000 });
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const n = disk.tasks[0].nodes.find((x: { id: string }) => x.id === 'n192_mech');
          return n?.excludeModuleContextNote === true;
        } catch {
          return false;
        }
      },
      4000,
      '单次排除模块说明应落盘到当前草稿'
    );
    await detail.locator('.attach-module-note-chip [data-action="restore-module-context-note"]').click();
    await waitForCondition(
      win,
      async () => !(await detail!.locator('.attach-module-note-chip').evaluate((el) => el.classList.contains('is-excluded'))),
      3000,
      '点击恢复后模块说明芯片恢复可复制状态'
    );
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    const mechCopiedText = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(mechCopiedText.includes('请按约定整理这条需求'), '复制草稿应包含正文');
    assert.ok(
      mechCopiedText.includes('[补充背景参考（来自活动模块「轻路标机制」；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]\n先确认变更清单，再统一执行，不自动改动文件。'),
      '0 路径纯机制模块复制草稿应带上带冲突确认护栏的模块说明'
    );
    assert.ok(!mechCopiedText.includes('[附件路径（可直接供终端 AI 读取）]'), '0 路径模块不应拼出附件路径块');

    // 5. 主题设置页：左右栏布局、累计使用次数展示、活动模块健康体检提示条 + 顶栏与左栏轻圆点
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(400);
    const td = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(td, 'taskDetail frame should mount');
    await td.locator('.td-left-sec-head .td-tab-alert-dot').waitFor({ state: 'visible', timeout: 5000 });
    const payNav = td.locator('.td-mod-nav-item[data-module-id="mod_pay"]');
    await payNav.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await payNav.innerText()).includes('已用 3 次'), '左栏活动模块副标应展示累计使用次数');
    await payNav.click();
    await td.locator('.mod-doc[data-active-module-doc="mod_pay"] .mod-use-count', { hasText: '已用 3 次' }).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await payNav.locator('.td-mod-alert-dot').count(), 1, '存在失效路径的模块左栏项应亮橙点');
    await payNav.click();
    await td.locator('[data-active-module-doc="mod_pay"]').waitFor({ state: 'visible', timeout: 5000 });
    await td.locator('#mod-health-banner').waitFor({ state: 'visible', timeout: 5000 });
    const healthBannerText = await td.locator('#mod-health-banner').innerText();
    assert.ok(healthBannerText.includes('关联文件失效'), `失效提醒应使用大白话并聚焦失效文件，实得：${healthBannerText}`);
    assert.ok(!healthBannerText.includes('未纳入文件夹'), `IT-201：提示条不应再因未纳入文件夹打扰用户，实得：${healthBannerText}`);
    await win.waitForFunction(
      () => document.getElementById('btn-topbar-task-detail')?.classList.contains('has-alert-dot'),
      undefined,
      { timeout: 5000 }
    );
    assert.ok((await td.locator('.mod-doc-meta').innerText()).includes('1 处失效'), '右侧模块头部应展示健康态 N 处失效');
    assert.ok((await td.locator('#mod-note-textarea').inputValue()).includes('支付回调必须做幂等校验'), '右侧编辑框应直接展示模块说明');
    const modToggles = td.locator('.td-left-drawer-toggle');
    assert.equal(await modToggles.count(), 2, '左栏应分别提供「近期少用」与「已归档」两个折叠区');
    assert.ok((await modToggles.nth(0).innerText()).includes('近期少用（1）'), '超过 30 天未用模块应归入近期少用折叠区');
    assert.ok((await modToggles.nth(1).innerText()).includes('已归档（1）'), '真正归档的模块应归入已归档折叠区');
    assert.equal(await td.locator('.td-mod-nav-item[data-module-id="mod_arch"]').count(), 0, '已归档区域默认折叠');
    assert.equal(await td.locator('.td-mod-nav-item[data-module-id="mod_stale"]').count(), 0, '近期少用区域默认折叠');
    await modToggles.nth(0).click();
    const staleNav = td.locator('.td-mod-nav-item[data-module-id="mod_stale"]');
    await staleNav.waitFor({ state: 'visible', timeout: 3000 });
    await staleNav.click();
    await td.locator('[data-active-module-doc="mod_stale"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await td.locator('.mod-doc-meta').innerText()).includes('近期少用'), '近期少用模块详情页应标注近期少用');
    assert.equal(await td.locator('.mod-doc-actions [data-action="module-write-draft"]').count(), 1, '近期少用模块可去写草稿');
    assert.equal(await td.locator('.mod-doc-actions [data-action="archive-active-module"]').count(), 1, '近期少用模块可归档');
    await modToggles.nth(1).click();
    const archNav = td.locator('.td-mod-nav-item[data-module-id="mod_arch"]');
    await archNav.waitFor({ state: 'visible', timeout: 3000 });
    await archNav.click();
    await td.locator('[data-active-module-doc="mod_arch"] [data-action="restore-active-module"]').click();
    await td.locator('.td-mod-nav-item[data-module-id="mod_arch"]:not(.is-archived)').waitFor({ state: 'visible', timeout: 4000 });
    assert.equal(await td.locator('[data-action="toggle-archived-modules"]').count(), 0, '恢复最后一个归档模块后空折叠区应隐藏');

    // 6. 手动新建 / 实时 Markdown 编辑与自动保存 / 归档 / 恢复活动模块
    await td.locator('.td-left-sec-head [data-action="add-active-module"]').click();
    await td.locator('#mod-title-input').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await td.locator('.mod-inline-form').count(), 0, '升级左右栏后不再出现旧的内联折叠表单');
    assert.equal(await td.locator('[data-action="pick-module-files"]').count(), 1, '右侧底部应提供＋选文件按钮');
    assert.equal(await td.locator('[data-action="pick-module-folders"]').count(), 1, '右侧底部应提供＋选文件夹按钮');
    assert.equal(await td.locator('[data-action="toggle-module-paste-paths"]').count(), 1, '右侧底部应提供手动粘贴路径入口');
    await td.locator('#mod-title-input').fill('订单通知');
    await td.locator('#mod-note-textarea').fill('## 订单通知约定\n- **幂等**：订单通知只发一次，失败时先记录再重试。');
    await td.locator('#mod-note-textarea').blur();
    await td.locator('.td-mod-nav-item', { hasText: '订单通知' }).waitFor({ state: 'visible', timeout: 3000 });
    assert.ok(
      (await td.locator('#mod-note-backdrop .hl-h2').count()) >= 1 &&
        (await td.locator('#mod-note-backdrop .hl-bold').count()) >= 1,
      '模块说明编辑框应具备实时 Markdown 语法高亮层'
    );
    await td.locator('[data-action="toggle-module-paste-paths"]').click();
    await td.locator('#mod-paste-paths').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#mod-paste-paths').fill(extraDir);
    await td.locator('[data-action="confirm-paste-module-paths"]').click();
    await td.locator('.mod-doc-path-row').first().waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await td.locator('.mod-doc-path-row').count(), 1, '手动粘贴路径确认后应直接加入路径列表');
    await td.locator('#mod-title-input').fill('订单通知提醒');
    await td.locator('#mod-note-textarea').fill('订单通知只发一次，失败时先记录再重试，避免重复打扰。');
    await td.locator('#mod-note-textarea').blur();
    const editedOrderNav = td.locator('.td-mod-nav-item', { hasText: '订单通知提醒' });
    await editedOrderNav.waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('.mod-doc-actions [data-action="archive-active-module"]').click();
    await waitForCondition(
      win,
      async () => (await td.locator('.td-mod-nav-item:not(.is-archived)', { hasText: '订单通知提醒' }).count()) === 0,
      3000,
      '归档后模块移出活跃列表'
    );
    assert.ok((await td.locator('[data-action="toggle-archived-modules"]').innerText()).includes('已归档（1）'), '归档后左栏已归档数量应更新');
    await td.locator('.mod-doc-actions [data-action="restore-active-module"]').click();
    await td.locator('.td-mod-nav-item:not(.is-archived)', { hasText: '订单通知提醒' }).waitFor({ state: 'visible', timeout: 3000 });

    // 7. AI 扫描 / 同步模块：本地启发式兜底出可勾选提案（带约定），确认应用后写入 modulesLastSyncedAt
    const beforeSyncDisk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    await td.locator('.td-left-sec-head [data-action="ai-sync-modules"]').click();
    await td.locator('.mod-sync-card .mod-proposal-row input[type="checkbox"]').first().waitFor({ state: 'visible', timeout: 10000 });
    const syncPageText = await td.locator('.td-right-inner').innerText();
    assert.ok(syncPageText.includes('本地规则整理（未用 AI）'), `无 CLI 时应诚实标注本地规则整理，实得：${syncPageText}`);
    assert.ok(syncPageText.includes('模块说明：支付回调必须做幂等校验'), `同步提案卡应展示模块说明，实得：${syncPageText}`);
    const proposalBoxes = td.locator('.mod-proposal-row input[type="checkbox"]');
    const proposalCount = await proposalBoxes.count();
    assert.ok(proposalCount >= 1, '本地启发式应至少给出 1 条提案');
    for (let i = 0; i < proposalCount; i += 1) {
      assert.equal(await proposalBoxes.nth(i).isChecked(), true, '同步提案默认全部勾选');
    }
    const applyProposalsBtn = td.locator('[data-action="apply-module-sync-proposals"]');
    assert.ok((await applyProposalsBtn.innerText()).includes(String(proposalCount)));
    await proposalBoxes.first().uncheck();
    assert.ok((await applyProposalsBtn.innerText()).includes(String(proposalCount - 1)), '取消勾选后确认按钮计数应同步减少');
    await applyProposalsBtn.click();
    await waitForCondition(win, async () => (await td.locator('.mod-sync-card').count()) === 0, 4000, '确认应用后退出同步提案视图');
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const at = disk.tasks[0]?.modulesLastSyncedAt;
          return typeof at === 'string' && at.length > 0 && Number.isFinite(Date.parse(at));
        } catch {
          return false;
        }
      },
      4000,
      '确认应用同步提案后应记录 modulesLastSyncedAt'
    );
    await win.waitForTimeout(300);
    const afterSyncDisk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.notEqual(
      JSON.stringify(afterSyncDisk.tasks[0].activeModules),
      JSON.stringify(beforeSyncDisk.tasks[0].activeModules),
      '确认应用勾选后才真正写入模块变化'
    );
    assert.ok(
      typeof afterSyncDisk.tasks[0].modulesLastSyncedAt === 'string' &&
        Number.isFinite(Date.parse(afterSyncDisk.tasks[0].modulesLastSyncedAt)),
      '同步记录应包含合法的上次同步时间'
    );

    // 7.5 IT-201 防复发：仍有未纳入文件夹存在时，仅修复模块失效路径后，横幅与双橙点应彻底消失
    fs.mkdirSync(path.join(workspace, 'untracked-misc-dir'), { recursive: true });
    await td.locator('.td-mod-nav-item[data-module-id="mod_pay"]').click();
    await td.locator('[data-active-module-doc="mod_pay"]').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('.mod-doc-path-row', { hasText: 'gone-pay' }).locator('[data-action="remove-module-path"]').click();
    await waitForCondition(
      win,
      async () => (await td.locator('#mod-health-banner').count()) === 0,
      5000,
      '修复全部失效路径后即使仍有未纳入文件夹，橙色提示条也应消失'
    );
    assert.equal(
      await td.locator('.td-left-sec-head .td-tab-alert-dot').count(),
      0,
      '修复全部失效路径后左栏活动模块橙点应消失'
    );
    await win.waitForFunction(
      () => !document.getElementById('btn-topbar-task-detail')?.classList.contains('has-alert-dot'),
      undefined,
      { timeout: 5000 }
    );

    // 8. 近期现场素材目录：切左栏「快捷指令与最近文件」勾选开启 -> 展示目录行 -> 写作助手展开列出最近文件 -> 点选同步到中栏附件区
    await td.locator('[data-action="select-td-view"][data-td-target="commands"]').click();
    const recentToggle = td.locator('[data-module-setting="recent-files-enabled"]');
    await recentToggle.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await recentToggle.isChecked(), false, '近期现场素材默认关闭');
    assert.equal(await td.locator('.recent-files-path').count(), 0, '关闭时不额外展开目录路径行');
    await recentToggle.check();
    await td.locator('.recent-files-path').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await td.locator('.recent-files-path').innerText()).includes(downloadsDir), '开启后应展示当前近期现场素材目录');
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          return disk.tasks[0].recentFilesEnabled === true;
        } catch {
          return false;
        }
      },
      4000,
      '勾选近期现场素材后应落盘开启状态'
    );

    await win.locator('#btn-mode-drafts').click();
    await win.waitForTimeout(300);
    sidebar = win.frame({ url: /\/view\/sidebar/ });
    detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist after switching back');
    await selectDraftNode('n192_plain');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    if (!(await detail.locator('#doc-advice-panel').isVisible().catch(() => false))) {
      await detail.locator('#btn-prompt-advice').click();
      await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    }
    const recentFilesToggle = detail.locator('[data-action="toggle-recent-files"]');
    await recentFilesToggle.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await recentFilesToggle.innerText()).includes('最近本地文件'));
    await recentFilesToggle.click();
    await detail.locator('.ctx-recent-item').first().waitFor({ state: 'visible', timeout: 5000 });
    const recentItems = detail.locator('.ctx-recent-item');
    assert.equal(await recentItems.count(), 2, '应只列出最近 15 分钟内的非隐藏文件');
    const recentListText = await detail.locator('.ctx-recent-list').innerText();
    assert.ok(recentListText.includes('fresh-brief.pdf') && recentListText.includes('fresh-notes.md'));
    assert.ok(!recentListText.includes('.hidden.pdf') && !recentListText.includes('old-file.pdf'), '隐藏文件与超时文件不应出现');
    await recentItems.first().click();
    await detail.locator('.ctx-recent-item.is-checked').first().waitFor({ state: 'visible', timeout: 3000 });
    await detail.locator('.doc-editor .attach-chip', { hasText: 'fresh-brief.pdf' }).waitFor({ state: 'visible', timeout: 3000 });

    assert.deepEqual(errors, []);
  });

  it('IT-194: 轻路标卡片与纯抽象机制模块复制背景、少用与已归档分离、模块说明表单与同步记录', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it194-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const workspace = path.join(tmpHome, 'work', 'module-it194');
    const payDir = path.join(workspace, 'pay');
    const srcDir = path.join(workspace, 'src');
    const missingPath = path.join(workspace, 'gone');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(payDir, { recursive: true });
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'entry.ts'), 'export const entry = 1;', 'utf8');

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const staleIso = new Date(now - 40 * 24 * 60 * 60 * 1000).toISOString();
    const makeNode = (id: string, title: string, promptText: string) => ({
      id,
      title,
      promptText,
      status: 'draft',
      dialogMode: 'inherit',
      sessionId: '',
      dialogId: 'dlg_194_pool',
      parentId: '',
      growthKind: 'main',
      criteria: [],
      extraNotes: '',
      dependsOnId: '',
      collapsed: false,
      children: [],
      createdAt: now - 5000,
      updatedAt: now - 5000
    });
    const seed = {
      version: 2,
      activeTaskId: 'task_194',
      maxTopLevelTodos: 0,
      tasks: [
        {
          id: 'task_194',
          title: '轻路标卡片验收',
          rootSessionId: '',
          firstPrompt: '',
          projectPath: workspace,
          projectLinks: [{ id: 'ai_link_194', role: 'ai', path: workspace }],
          activeModules: [
            {
              id: 'mod_pay',
              name: '支付回调',
              description: '支付回调相关文件',
              contextNote: '支付回调必须幂等，重复通知只处理一次。',
              keywords: ['支付'],
              paths: [payDir, missingPath],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso
            },
            {
              id: 'mod_mech',
              name: '轻路标机制',
              description: '纯流程约定',
              contextNote: '先确认再执行，不自动改文件。',
              keywords: ['机制'],
              paths: [],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso
            },
            {
              id: 'mod_stale',
              name: '超过三十天未用模块',
              description: '很久没有用到的模块',
              contextNote: '旧约定仍可参考。',
              keywords: ['旧项目'],
              paths: [payDir],
              status: 'active',
              createdAt: staleIso,
              updatedAt: staleIso,
              lastUsedAt: staleIso
            },
            {
              id: 'mod_arch',
              name: '旧版归档模块',
              description: '真正归档的模块',
              keywords: ['旧模块'],
              paths: [payDir],
              status: 'archived',
              createdAt: nowIso,
              updatedAt: nowIso
            }
          ],
          recentFilesEnabled: false,
          lastUsedModuleId: 'mod_pay',
          dialogs: [{ id: 'dlg_194_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true }],
          nodes: [
            makeNode('n194_blank', '', ''),
            makeNode('n194_mech', '纯机制草稿', '请按约定执行')
          ],
          unexpectedItems: [],
          createdAt: now - 10000,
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
    let sidebar = win.frame({ url: /\/view\/sidebar/ });
    let detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');
    const selectDraftNode = async (id: string) => {
      await sidebar!.locator('.step-row[data-node-id="' + id + '"]').click();
      await waitForCondition(
        win,
        async () => (await detail!.locator('.doc-workspace').getAttribute('data-node-id')) === id,
        4000,
        '切换草稿 ' + id
      );
    };

    // ① 简单空草稿保持纯净白纸；纯机制模块关联后右栏预览 + 中栏背景芯片 + 单次排除/恢复 + 复制背景
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n194_blank"]').waitFor({ state: 'visible', timeout: 5000 });
    await selectDraftNode('n194_blank');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('.doc-editor .attach-strip, .doc-editor .ctx-module-select').count(), 0, '简单空草稿中栏应保持纯净白纸');
    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#advice-context-ready').waitFor({ state: 'visible', timeout: 5000 });
    const optionTexts = await detail.locator('#advice-module-select option').allInnerTexts();
    assert.ok(optionTexts.some((t) => t.includes('轻路标机制')), '未归档纯机制模块应在下拉可见');
    assert.ok(optionTexts.some((t) => t.includes('超过三十天未用模块（少用）')), '超过 30 天未用模块应标注（少用）并仍可见');
    assert.ok(!optionTexts.some((t) => t.includes('旧版归档模块')), '已归档模块不应出现在活跃下拉');
    const recentIdx = optionTexts.findIndex((t) => t.includes('支付回调'));
    const staleIdx = optionTexts.findIndex((t) => t.includes('超过三十天未用模块'));
    assert.ok(recentIdx >= 0 && staleIdx > recentIdx, '近期常用模块应排在少用模块之前');

    await selectDraftNode('n194_mech');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    if (!(await detail.locator('#doc-advice-panel').isVisible().catch(() => false))) {
      await detail.locator('#btn-prompt-advice').click();
      await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    }
    await detail.locator('#advice-module-select').selectOption('mod_mech');
    const notePreview = detail.locator('.ctx-module-note-preview');
    await notePreview.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await notePreview.innerText()).includes('模块说明：'), '右栏模块说明预览应带统一前缀');
    assert.ok((await notePreview.innerText()).includes('先确认再执行，不自动改文件。'), '右栏应展示模块说明预览');
    const noteChip = detail.locator('.attach-module-note-chip');
    await noteChip.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await noteChip.innerText()).includes('轻路标机制 · 模块说明'));
    assert.equal(
      (await detail.locator('.attach-strip[data-scope="prompt"] .att-strip-label').innerText()).trim(),
      '模块说明',
      '纯机制模块底部标签应显示模块说明而非 📎 附件(0)'
    );
    assert.equal(
      (await detail.locator('#doc-att-count-badge').innerText()).trim(),
      '模块说明',
      '纯机制模块顶部不应显示附件数字'
    );
    assert.equal(await detail.locator('.attach-strip .attach-module-chip[data-module-path]').count(), 0, '0 路径纯机制模块不生成路径芯片');
    await noteChip.locator('[data-action="exclude-module-context-note"]').click();
    await waitForCondition(
      win,
      async () => await detail!.locator('.attach-module-note-chip').evaluate((el) => el.classList.contains('is-excluded')),
      3000,
      '点 × 单次排除模块说明'
    );
    await detail.locator('.attach-module-note-chip [data-action="restore-module-context-note"]').click();
    await waitForCondition(
      win,
      async () => !(await detail!.locator('.attach-module-note-chip').evaluate((el) => el.classList.contains('is-excluded'))),
      3000,
      '点恢复重新启用模块说明'
    );
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(
      copied.includes('[补充背景参考（来自活动模块「轻路标机制」；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]\n先确认再执行，不自动改文件。'),
      '复制草稿应拼出带冲突确认护栏的模块说明'
    );
    assert.ok(!copied.includes('[附件路径（可直接供终端 AI 读取）]'), '0 路径模块不应拼出附件路径块');
    // 再点一次单次排除，供后续删除模块时校验 excludeModuleContextNote 一并清理
    await detail.locator('.attach-module-note-chip [data-action="exclude-module-context-note"]').click();
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const n = disk.tasks[0].nodes.find((x: { id: string }) => x.id === 'n194_mech');
          return n?.activeModuleId === 'mod_mech' && n?.excludeModuleContextNote === true;
        } catch {
          return false;
        }
      },
      4000,
      '删除模块前草稿应关联该模块并带单次排除标记'
    );

    // ② 主题设置：左栏近期少用与已归档分离折叠区 + 右栏直接新建/编辑模块说明 + 同步提案带约定并记录同步时间
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(400);
    const td = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(td, 'taskDetail frame should mount');
    const toggles = td.locator('.td-left-drawer-toggle');
    await toggles.first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await toggles.count(), 2, '左栏应存在近期少用与已归档两个折叠区');
    assert.ok((await toggles.nth(0).innerText()).includes('近期少用（1）'));
    assert.ok((await toggles.nth(1).innerText()).includes('已归档（1）'));
    await toggles.nth(0).click();
    const staleNav = td.locator('.td-mod-nav-item[data-module-id="mod_stale"]');
    await staleNav.waitFor({ state: 'visible', timeout: 3000 });
    await staleNav.click();
    await td.locator('[data-active-module-doc="mod_stale"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await td.locator('.mod-doc-meta').innerText()).includes('近期少用'), '近期少用模块详情应有近期少用标识');
    assert.equal(await td.locator('.td-mod-nav-item[data-module-id="mod_arch"]').count(), 0, '已归档默认折叠');
    await toggles.nth(1).click();
    await td.locator('.td-mod-nav-item[data-module-id="mod_arch"]').waitFor({ state: 'visible', timeout: 3000 });

    await td.locator('.td-left-sec-head [data-action="add-active-module"]').click();
    await td.locator('#mod-title-input').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await td.locator('[data-action="pick-module-files"]').count(), 1);
    assert.equal(await td.locator('[data-action="pick-module-folders"]').count(), 1);
    await td.locator('#mod-title-input').fill('纯机制新模块');
    await td.locator('#mod-note-textarea').fill('先核对再执行，不直接改动文件。');
    await td.locator('#mod-note-textarea').blur();
    const createdNav = td.locator('.td-mod-nav-item', { hasText: '纯机制新模块' });
    await createdNav.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await createdNav.innerText()).includes('纯概念说明'), '0 路径纯机制模块左栏应标注纯概念说明');
    await td.locator('#mod-note-textarea').fill('先核对再执行，不直接改动文件，结束后留记录。');
    await td.locator('#mod-note-textarea').blur();

    await td.locator('.td-left-sec-head [data-action="ai-sync-modules"]').click();
    await td.locator('.mod-proposal-row input[type="checkbox"]').first().waitFor({ state: 'visible', timeout: 10000 });
    const syncText = await td.locator('.mod-sync-card').innerText();
    assert.ok(syncText.includes('模块说明：支付回调必须幂等'), `同步建议卡片应展示提案模块说明，实得：${syncText}`);
    await td.locator('[data-action="apply-module-sync-proposals"]').click();
    await waitForCondition(win, async () => (await td.locator('.mod-sync-card').count()) === 0, 4000, '确认应用后收起同步视图');
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const at = disk.tasks[0]?.modulesLastSyncedAt;
          const created = disk.tasks[0]?.activeModules?.find((m: { name: string }) => m.name === '纯机制新模块');
          return (
            typeof at === 'string' &&
            Number.isFinite(Date.parse(at)) &&
            created?.contextNote === '先核对再执行，不直接改动文件，结束后留记录。' &&
            Array.isArray(created?.paths) &&
            created.paths.length === 0
          );
        } catch {
          return false;
        }
      },
      5000,
      '确认应用后应写入 modulesLastSyncedAt，且纯机制模块约定与 0 路径一并落盘'
    );

    // ③ 永久删除活动模块：活跃模块与已归档模块均弹确认框，取消不删，确认后移除配置并清理草稿关联
    const readDiskTask = () => {
      const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
      return disk.tasks[0];
    };
    const mechNav = td.locator('.td-mod-nav-item[data-module-id="mod_mech"]');
    await mechNav.waitFor({ state: 'visible', timeout: 3000 });
    await mechNav.click();
    await td.locator('[data-active-module-doc="mod_mech"] [data-action="open-module-ctx-menu"]').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('[data-active-module-doc="mod_mech"] [data-action="open-module-ctx-menu"]').click();
    await td.locator('#td-mod-ctx-menu [data-action="delete-active-module"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const mechConfirmMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(
      mechConfirmMsg.includes('确定永久删除活动模块「轻路标机制」吗？不会删除电脑里的真实文件，仅移除该模块配置与草稿关联。'),
      `活跃模块删除确认提示不符：${mechConfirmMsg}`
    );
    await win.locator('#confirm-actions .btn-secondary', { hasText: '取消' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.ok(
      (readDiskTask().activeModules || []).some((m: { id: string }) => m.id === 'mod_mech'),
      '取消删除后活跃模块应保留'
    );
    await td.locator('[data-active-module-doc="mod_mech"] [data-action="open-module-ctx-menu"]').click();
    await td.locator('#td-mod-ctx-menu [data-action="delete-active-module"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-danger', { hasText: '删除' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForCondition(
      win,
      async () => (await td!.locator('#toast').innerText()).includes('已删除活动模块「轻路标机制」'),
      3000,
      '确认删除后应弹出已删除轻提示'
    );
    await waitForCondition(
      win,
      () => {
        try {
          const task = readDiskTask();
          const mods = task.activeModules || [];
          const node = (task.nodes || []).find((n: { id: string }) => n.id === 'n194_mech');
          return (
            !mods.some((m: { id: string }) => m.id === 'mod_mech') &&
            Boolean(node) &&
            !node.activeModuleId &&
            !node.excludedModulePaths &&
            !node.excludeModuleContextNote
          );
        } catch {
          return false;
        }
      },
      5000,
      '确认删除后应移除模块并清理草稿上的 activeModuleId / 排除标记'
    );
    await waitForCondition(
      win,
      async () => (await td!.locator('.td-mod-nav-item[data-module-id="mod_mech"]').count()) === 0,
      3000,
      '删除后左栏模块列表应移除该模块'
    );

    // 已归档模块通过右键菜单触发删除：取消不删，确认后彻底移除
    if ((await td.locator('.td-mod-nav-item[data-module-id="mod_arch"]').count()) === 0) {
      await td.locator('[data-action="toggle-archived-modules"]').click();
    }
    const archNav = td.locator('.td-mod-nav-item[data-module-id="mod_arch"]');
    await archNav.waitFor({ state: 'visible', timeout: 3000 });
    await archNav.click({ button: 'right' });
    await td.locator('#td-mod-ctx-menu [data-action="delete-active-module"]').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#td-mod-ctx-menu [data-action="delete-active-module"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const archConfirmMsg = await win.locator('#confirm-msg').innerText();
    assert.ok(
      archConfirmMsg.includes('确定永久删除活动模块「旧版归档模块」吗？不会删除电脑里的真实文件，仅移除该模块配置与草稿关联。'),
      `已归档模块删除确认提示不符：${archConfirmMsg}`
    );
    await win.locator('#confirm-actions .btn-secondary', { hasText: '取消' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 3000 });
    assert.ok(
      (readDiskTask().activeModules || []).some((m: { id: string }) => m.id === 'mod_arch'),
      '取消删除后已归档模块应保留'
    );
    await archNav.click({ button: 'right' });
    await td.locator('#td-mod-ctx-menu [data-action="delete-active-module"]').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-danger', { hasText: '删除' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await waitForCondition(
      win,
      async () => (await td!.locator('.td-mod-nav-item[data-module-id="mod_arch"]').count()) === 0,
      4000,
      '确认删除后左栏已归档列表应移除该模块'
    );
    await waitForCondition(
      win,
      () => {
        try {
          return !(readDiskTask().activeModules || []).some((m: { id: string }) => m.id === 'mod_arch');
        } catch {
          return false;
        }
      },
      4000,
      '确认删除后磁盘中不应再保留已归档模块'
    );

    assert.deepEqual(errors, []);
  });

  it('IT-195: 活动模块极简表单只填名称即可创建，模块说明与手动粘贴路径可展开并双向同步芯片', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it195-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const workspace = path.join(tmpHome, 'work', 'module-it195');
    const payDir = path.join(workspace, 'pay');
    const extraDir = path.join(workspace, 'extra');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(payDir, { recursive: true });
    fs.mkdirSync(extraDir, { recursive: true });
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const seed = {
      version: 2,
      activeTaskId: 'task_195',
      maxTopLevelTodos: 0,
      tasks: [
        {
          id: 'task_195',
          title: '极简模块表单验收',
          rootSessionId: '',
          firstPrompt: '',
          projectPath: workspace,
          projectLinks: [{ id: 'ai_link_195', role: 'ai', path: workspace }],
          activeModules: [
            {
              id: 'mod_exist',
              name: '已有模块',
              description: '旧版说明保留',
              contextNote: '已有模块说明内容',
              keywords: ['旧关键词'],
              paths: [payDir],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso
            }
          ],
          recentFilesEnabled: false,
          lastUsedModuleId: 'mod_exist',
          dialogs: [{ id: 'dlg_195_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true }],
          nodes: [],
          unexpectedItems: [],
          createdAt: now - 10000,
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
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(400);
    const td = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(td, 'taskDetail frame should mount');
    assert.equal(await td.locator('.td-mode-tab').count(), 0, '升级后不再展示顶部 Tab 栏');
    assert.equal(await td.locator('.td-left .td-nav-item').count(), 2, '左栏固定保留 2 项通用设置入口');

    // 1) 点击「＋ 新建」立即在右侧打开整页活动模块文档编辑区（无折叠表单、无需点保存）
    await td.locator('.td-left-sec-head [data-action="add-active-module"]').click();
    await td.locator('#mod-title-input').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#mod-note-textarea').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await td.locator('.mod-inline-form').count(), 0, '不再使用旧的内联折叠表单');
    assert.equal(await td.locator('.mod-form-paths-empty').count(), 1, '0 路径时显示极短淡字提示');
    assert.equal(await td.locator('[data-action="pick-module-files"]').count(), 1, '保留＋选文件');
    assert.equal(await td.locator('[data-action="pick-module-folders"]').count(), 1, '保留＋选文件夹');
    assert.ok((await td.locator('[data-action="toggle-module-paste-paths"]').innerText()).includes('粘贴文件位置'));

    // IT-207: 宽屏下模块编辑区采用双栏协调布局（左：紧凑模块说明编辑框，右：关联文件伴随栏），空框不压迫、窄窗平滑堆叠
    const wideLayout = await td.evaluate(() => {
      const editorBox = document.querySelector('.mod-md-surface')?.getBoundingClientRect();
      const editorSec = document.querySelector('.mod-doc-editor-sec')?.getBoundingClientRect();
      const pathsSec = document.querySelector('.mod-doc-paths-sec')?.getBoundingClientRect();
      const bar = document.querySelector('.mod-doc-editor-bar')?.getBoundingClientRect();
      return {
        winW: window.innerWidth,
        editorW: editorBox ? Math.round(editorBox.width) : 0,
        editorH: editorBox ? Math.round(editorBox.height) : 0,
        editorRight: editorSec ? Math.round(editorSec.right) : 0,
        pathsLeft: pathsSec ? Math.round(pathsSec.left) : 0,
        pathsTop: pathsSec ? Math.round(pathsSec.top) : 0,
        editorTop: editorSec ? Math.round(editorSec.top) : 0,
        barH: bar ? Math.round(bar.height) : 0
      };
    });
    if (wideLayout.winW > 940) {
      assert.ok(
        wideLayout.editorW > 320 && wideLayout.editorW <= 460,
        `IT-207: 宽屏下模块说明编辑框应保持紧凑舒适宽度（320~460px），实得：${wideLayout.editorW}px`
      );
      assert.ok(
        wideLayout.editorH >= 150 && wideLayout.editorH <= 200,
        `IT-207: 空模块说明初始高度应缩减至紧凑区间（150~200px），实得：${wideLayout.editorH}px`
      );
      assert.ok(
        wideLayout.pathsLeft >= wideLayout.editorRight + 10 && Math.abs(wideLayout.pathsTop - wideLayout.editorTop) <= 8,
        `IT-207: 关联文件区应与编辑框在右侧齐平并排，实得：${JSON.stringify(wideLayout)}`
      );
      assert.ok(wideLayout.barH <= 36, `IT-207: 编辑框顶部工具行不应被挤换行，实得高度：${wideLayout.barH}px`);
    }

    // 2) 只填名称即自动落盘为 0 路径纯概念模块
    await td.locator('#mod-title-input').fill('秒建模块');
    await td.locator('#mod-title-input').blur();
    await td.locator('.td-mod-nav-item', { hasText: '秒建模块' }).waitFor({ state: 'visible', timeout: 3000 });
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const mod = disk.tasks[0].activeModules.find((m: { name: string }) => m.name === '秒建模块');
          return Boolean(mod && mod.paths.length === 0 && !mod.contextNote && !mod.keywords);
        } catch {
          return false;
        }
      },
      4000,
      '只填名称即自动保存 0 路径模块'
    );

    // 3) 实时 Markdown 编辑（含标题/加粗/待办/列表回车续行/Tab 缩进/超 600 字长文）+ 手动粘贴去重路径 + 自动保存
    await td.locator('.td-left-sec-head [data-action="add-active-module"]').click();
    await td.locator('#mod-title-input').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#mod-title-input').fill('带芯片模块');
    const noteTa = td.locator('#mod-note-textarea');
    const longMd = [
      '## 核心概念与边界',
      '- **先看约定**，再执行改动，避免破坏既有流程',
      '- [ ] 每次调整后核对关联文件',
      '',
      '补充细节：' + '保留清晰边界与上下文说明。'.repeat(60)
    ].join('\n');
    assert.ok(longMd.length > 700, '测试用例应覆盖超过旧 600 字限制的长 Markdown 模块说明');
    await noteTa.fill(longMd);
    await noteTa.press('Enter');
    await noteTa.type('- 列表项一');
    await noteTa.press('Enter');
    await noteTa.type('列表项二');
    await noteTa.press('Tab');
    await noteTa.blur();
    assert.ok((await noteTa.inputValue()).includes('- 列表项一\n  - 列表项二'), '回车应自动续写列表且 Tab 应正确缩进当前行');
    assert.ok(
      (await td.locator('#mod-note-backdrop .hl-h2').count()) >= 1 &&
        (await td.locator('#mod-note-backdrop .hl-bold').count()) >= 1 &&
        (await td.locator('#mod-note-backdrop .hl-check-todo').count()) >= 1,
      'Markdown 实时高亮层应同步渲染标题、加粗与待办'
    );
    await td.locator('[data-action="toggle-module-paste-paths"]').click();
    await td.locator('#mod-paste-paths').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#mod-paste-paths').fill([payDir, extraDir, payDir].join('\n'));
    await td.locator('[data-action="confirm-paste-module-paths"]').click();
    await waitForCondition(
      win,
      async () => (await td!.locator('.mod-doc-path-row').count()) === 2,
      3000,
      '手动粘贴路径应自动去重合并为 2 条路径行'
    );
    assert.ok((await td.locator('.mod-doc-path-row').first().innerText()).includes('pay'), '路径行应展示简短相对路径');
    await td.locator('.mod-doc-path-row').nth(1).locator('[data-action="remove-module-path"]').click();
    await waitForCondition(
      win,
      async () => (await td!.locator('.mod-doc-path-row').count()) === 1,
      3000,
      '移除路径后路径数量应减少'
    );
    await td.locator('[data-action="toggle-module-paste-paths"]').click();
    await td.locator('#mod-paste-paths').fill(extraDir);
    await td.locator('[data-action="confirm-paste-module-paths"]').click();
    await waitForCondition(
      win,
      async () => (await td!.locator('.mod-doc-path-row').count()) === 2,
      3000,
      '再次粘贴新路径后应追加并刷新路径列表'
    );
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const mod = disk.tasks[0].activeModules.find((m: { name: string }) => m.name === '带芯片模块');
          return Boolean(
            mod &&
            typeof mod.contextNote === 'string' &&
            mod.contextNote.length > 700 &&
            mod.contextNote.includes('- 列表项一\n  - 列表项二') &&
            Array.isArray(mod.paths) &&
            mod.paths.length === 2 &&
            mod.paths.includes(payDir) &&
            mod.paths.includes(extraDir)
          );
        } catch {
          return false;
        }
      },
      4000,
      '超 600 字的 Markdown 模块说明与去重路径应自动落盘'
    );

    // 4) 切换左栏模块再切回，直接带出原文并可随时继续编辑自动保存
    await td.locator('.td-mod-nav-item', { hasText: '秒建模块' }).click();
    await td.locator('#mod-title-input').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await td.locator('#mod-title-input').inputValue(), '秒建模块');
    await td.locator('.td-mod-nav-item', { hasText: '带芯片模块' }).click();
    await td.locator('#mod-note-textarea').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await td.locator('.mod-doc-path-row').count(), 2, '切回模块应直接展示已有路径');
    await td.locator('#mod-note-textarea').fill('先看约定，再执行，最后留记录。');
    await td.locator('#mod-note-textarea').blur();
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const mod = disk.tasks[0].activeModules.find((m: { name: string }) => m.name === '带芯片模块');
          return Boolean(mod && mod.contextNote === '先看约定，再执行，最后留记录。');
        } catch {
          return false;
        }
      },
      4000,
      '编辑保存应更新模块说明'
    );

    assert.deepEqual(errors, []);
  });

  it('IT-200: 删除最后一条草稿时左栏保持草稿箱空态，绝不串回已归档对话列表', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it200-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const seeded = {
      version: 2,
      activeTaskId: 't_200',
      tasks: [
        {
          id: 't_200',
          title: '删除末条草稿防串页测试',
          dialogs: [
            {
              id: 'dlg_200_pool',
              title: '草稿箱',
              kind: 'topic',
              aiTool: 'Antigravity',
              sessionId: '',
              createdAt: now - 40000
            },
            {
              id: 'dlg_200_arch',
              title: '已归档历史排查对话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: 'sess-200-arch',
              archived: true,
              createdAt: now - 30000
            }
          ],
          nodes: [
            {
              id: 'n_200_arch_turn',
              title: '归档对话里的第一轮',
              dialogId: 'dlg_200_arch',
              status: 'done',
              isSentLocked: true,
              promptText: '这是归档对话里的历史指令。',
              waitingNotes: '',
              children: [],
              createdAt: now - 25000,
              updatedAt: now - 25000
            },
            {
              id: 'n_200_draft_1',
              title: '第一条草稿',
              dialogId: 'dlg_200_pool',
              status: 'draft',
              promptText: '第一条草稿正文',
              waitingNotes: '',
              children: [],
              createdAt: now - 15000,
              updatedAt: now - 15000
            },
            {
              id: 'n_200_draft_2',
              title: '最后一条草稿',
              dialogId: 'dlg_200_pool',
              status: 'draft',
              promptText: '最后一条草稿正文',
              waitingNotes: '',
              children: [],
              createdAt: now - 10000,
              updatedAt: now - 10000
            }
          ],
          createdAt: now - 50000,
          updatedAt: now
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seeded, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);
    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');

    // 进入草稿箱，选中第一条草稿后右键删除：应切到剩余第二条草稿
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n_200_draft_1"]').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.step-row[data-node-id="n_200_draft_1"]').click();
    await detail.waitForFunction(
      () => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '第一条草稿正文',
      undefined,
      { timeout: 5000 }
    );
    await sidebar.locator('.step-row[data-node-id="n_200_draft_1"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu [data-ctx-action="delete-node"]').click();
    await sidebar.locator('.step-row[data-node-id="n_200_draft_1"]').waitFor({ state: 'detached', timeout: 5000 });
    await detail.waitForFunction(
      () => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '最后一条草稿正文',
      undefined,
      { timeout: 5000 }
    );

    // 再右键删除最后一条草稿：右侧展示空草稿舞台，左侧必须严格留在草稿箱空态（绝不串回已归档对话列表）
    await sidebar.locator('.step-row[data-node-id="n_200_draft_2"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu [data-ctx-action="delete-node"]').click();
    await win.locator('#drafts-empty-stage').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(350);

    assert.equal(await win.locator('#drafts-empty-stage').isVisible(), true, '删除最后草稿后右栏应展示空草稿引导');
    assert.equal(await win.locator('#tab-panels').isVisible(), false, '空草稿态下编辑器面板应隐藏');
    await sidebar.locator('.drafts-sidebar-head').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.drafts-empty-quiet', { hasText: '暂无草稿' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.board-filter-bar').count(), 0, '删除最后草稿后左栏不得串出对话筛选条');
    assert.equal(await sidebar.locator('.step-row').count(), 0, '删除最后草稿后左栏不得串出归档对话轮次');
    const sidebarText = await sidebar.locator('body').innerText();
    assert.ok(
      !sidebarText.includes('已归档历史排查对话') && !sidebarText.includes('去导入新对话') && !sidebarText.includes('已归档'),
      `删除最后草稿后左栏不得串回对话页，实得：${sidebarText}`
    );

    // 点空态「＋ 新建草稿」恢复正常起草
    await win.locator('#btn-drafts-empty-create').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#drafts-empty-stage').waitFor({ state: 'hidden', timeout: 5000 });

    assert.deepEqual(errors, []);
  });

  it('IT-209: 活动模块可通过右键或···菜单自由移动到对应主题，支持多主题搜索、原草稿解绑保余与目标主题即刻可用', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it209-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const repoDir = path.join(tmpHome, 'workspace-it209');
    const modFile = path.join(repoDir, 'src', 'billing.ts');
    fs.mkdirSync(path.dirname(modFile), { recursive: true });
    fs.writeFileSync(modFile, 'export const billing = true;\n', 'utf8');

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const makeSimpleTask = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
      id,
      title,
      dialogs: [
        {
          id: `dlg_${id}`,
          title: '草稿箱',
          kind: 'topic',
          aiTool: 'Antigravity',
          sessionId: '',
          createdAt: now - 30000
        }
      ],
      nodes: [
        {
          id: `n_${id}_draft`,
          title: `${title}默认草稿`,
          dialogId: `dlg_${id}`,
          status: 'draft',
          promptText: `在${title}里起草需求`,
          waitingNotes: '',
          children: [],
          createdAt: now - 20000,
          updatedAt: now - 20000
        }
      ],
      createdAt: now - 50000,
      updatedAt: now,
      ...extra
    });

    const seeded = {
      version: 2,
      activeTaskId: 't_src',
      tasks: [
        makeSimpleTask('t_src', '主项目', {
          projectPath: repoDir,
          lastUsedModuleId: 'mod_move',
          activeModules: [
            {
              id: 'mod_move',
              name: '计费结算',
              description: '结算口径与对账规则',
              contextNote: '## 结算口径\n所有金额以分为单位，禁止直接用浮点相加。',
              paths: [modFile],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso,
              useCount: 4
            },
            {
              id: 'mod_stay',
              name: '主站导航',
              description: '主站顶栏',
              contextNote: '留在主项目内',
              paths: [],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso,
              lastUsedAt: nowIso
            }
          ],
          nodes: [
            {
              id: 'n_src_draft',
              title: '同时挂了两个模块的草稿',
              dialogId: 'dlg_t_src',
              status: 'draft',
              promptText: '准备调整结算页和主站导航',
              waitingNotes: '',
              activeModuleId: 'mod_move',
              activeModuleIds: ['mod_move', 'mod_stay'],
              children: [],
              createdAt: now - 20000,
              updatedAt: now - 20000
            }
          ]
        }),
        makeSimpleTask('t_child', '支付子主题', { parentTaskId: 't_src' }),
        makeSimpleTask('t_other_1', '运营后台'),
        makeSimpleTask('t_other_2', '数据看板'),
        makeSimpleTask('t_other_3', '设计系统'),
        makeSimpleTask('t_other_4', '客服工单'),
        makeSimpleTask('t_other_5', '移动端应用'),
        makeSimpleTask('t_arch', '已归档旧主题', { archived: true })
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seeded, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);
    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    // 1) 打开当前主题设置 -> 活动模块，通过右侧···打开「移到其他主题」子菜单并验证返回、排序与过滤
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(300);
    const td = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(td, 'taskDetail frame should exist');
    await td.locator('.td-mod-nav-item[data-module-id="mod_move"]').click();
    await td.locator('[data-active-module-doc="mod_move"] [data-action="open-module-ctx-menu"]').click();
    await td.locator('#td-mod-ctx-menu [data-action="open-move-module-submenu"]').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#td-mod-ctx-menu [data-action="open-move-module-submenu"]').click();
    await td.locator('#td-mod-ctx-sublist').waitFor({ state: 'visible', timeout: 3000 });

    const menuText = await td.locator('#td-mod-ctx-sublist').innerText();
    assert.ok(!menuText.includes('已归档旧主题'), '已归档主题不应出现在可移入列表中');
    assert.ok(!menuText.includes('主项目'), '当前源主题不应出现在目标列表中');
    const firstTargetText = await td.locator('#td-mod-ctx-sublist [data-action="move-active-module-to-task"]').first().innerText();
    assert.ok(firstTargetText.includes('支付子主题') && firstTargetText.includes('子主题'), `直接子主题应排在最前并标注「子主题」，实得：${firstTargetText}`);

    // 返回主菜单再关闭
    await td.locator('#td-mod-ctx-menu [data-action="back-module-ctx-menu"]').click();
    await td.locator('#td-mod-ctx-menu [data-action="delete-active-module"]').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('body').press('Escape');
    await td.locator('#td-mod-ctx-menu').waitFor({ state: 'hidden', timeout: 3000 });

    // 2) 通过左栏右键菜单 + 6 个以上主题时自动出现的搜索框，把「计费结算」移到「支付子主题」
    await td.locator('.td-mod-nav-item[data-module-id="mod_move"]').click({ button: 'right' });
    await td.locator('#td-mod-ctx-menu [data-action="open-move-module-submenu"]').click();
    await td.locator('#td-mod-ctx-search').waitFor({ state: 'visible', timeout: 3000 });
    await td.locator('#td-mod-ctx-search').fill('支付');
    await waitForCondition(
      win,
      async () => (await td!.locator('#td-mod-ctx-sublist [data-action="move-active-module-to-task"]').count()) === 1,
      3000,
      '输入关键词应只筛出「支付子主题」'
    );
    await td.locator('#td-mod-ctx-sublist [data-action="move-active-module-to-task"][data-target-task-id="t_child"]').click();

    // 3) 校验源主题模块移除、原多模块草稿解绑保余、目标主题完整落盘
    await td.locator('.td-mod-nav-item[data-module-id="mod_move"]').waitFor({ state: 'detached', timeout: 5000 });
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
          const src = disk.tasks.find((t: { id: string }) => t.id === 't_src');
          const dst = disk.tasks.find((t: { id: string }) => t.id === 't_child');
          const srcNode = src?.nodes?.find((n: { id: string }) => n.id === 'n_src_draft');
          const dstMod = dst?.activeModules?.find((m: { id: string }) => m.id === 'mod_move');
          return Boolean(
            src &&
            dst &&
            !src.activeModules.some((m: { id: string }) => m.id === 'mod_move') &&
            !src.lastUsedModuleId &&
            srcNode &&
            srcNode.activeModuleId === 'mod_stay' &&
            !srcNode.activeModuleIds &&
            dstMod &&
            dstMod.name === '计费结算' &&
            dstMod.useCount === 4 &&
            typeof dstMod.contextNote === 'string' &&
            dstMod.contextNote.includes('以分为单位') &&
            Array.isArray(dstMod.paths) &&
            dstMod.paths[0] === modFile
          );
        } catch {
          return false;
        }
      },
      5000,
      '移动结果应完整落盘并清理原主题关联'
    );

    // 4) 切换到目标主题「支付子主题」，确认主题设置与草稿写作助手都能立即可见并使用该模块
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#task-ctx-list [data-switch-task-id="t_child"]').click();
    await win.waitForTimeout(250);
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(250);
    const tdChild = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(tdChild, 'target theme taskDetail frame should exist');
    await tdChild.locator('.td-mod-nav-item[data-module-id="mod_move"]').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-mode-drafts').click();
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail frame should exist');
    await detail.locator('#advice-module-select').waitFor({ state: 'visible', timeout: 5000 });
    const hasMovedOption = await detail.evaluate(() => {
      const sel = document.getElementById('advice-module-select') as HTMLSelectElement | null;
      return Boolean(sel && Array.from(sel.options).some((o) => o.value === 'mod_move' && o.text.includes('计费结算')));
    });
    assert.equal(hasMovedOption, true, '目标主题的草稿写作助手下拉应立即可选刚移入的活动模块');

    assert.deepEqual(errors, []);
  });
});
