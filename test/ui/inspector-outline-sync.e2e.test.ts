import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  cleanupE2eResources,
  closeInspector,
  firstPlannerWindow,
  launchPlannerApp,
  openNodeDetail,
  openSessionOverview,
  setSessionCardExpanded,
  tempDirs,
  waitForPlannerReady,
  waitForTabViewActive,
} from './e2eHelpers';

afterEach(cleanupE2eResources);

describe('Electron 桌面端右侧抽屉、详情编辑与大纲同步 E2E 测试', () => {
  it('IT-066: reverse-syncs missed user prompts from local dialog log via sidebar menu and Session overview with dedup and attachments', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-sync-log-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const shotImg = path.join(tmpHome, 'sync-shot.png');
    fs.writeFileSync(shotImg, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', 'base64'));
    const logPath = path.join(tmpHome, 'session-sync.jsonl');
    fs.writeFileSync(
      logPath,
      [
        JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n最开始忘记录的起手需求指令\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '已收到起手需求。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 3, content: '<USER_REQUEST>\n已手动记过的第二条需求指令\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '已收到第二条。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 5, content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 6, content: '好的。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 7, content: `<USER_REQUEST>\n请把侧边栏滚动条调细一点并保留悬停高亮\n\n[附件路径（可直接供终端 AI 读取）]\n${shotImg}\n</USER_REQUEST>` }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 8, content: '已调细滚动条。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 9, content: '<USER_REQUEST>\n已手动记过的第五条需求指令\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 10, content: '已收到第五条。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 11, content: '<USER_REQUEST>\n再把右键菜单圆角改成统一规范\n</USER_REQUEST>' })
      ].join('\n'),
      'utf8'
    );

    const seed = {
      version: 2,
      activeTaskId: 't_sync',
      tasks: [
        {
          id: 't_sync',
          title: '反向补录测试主题',
          rootSessionId: 'agy-sync-01',
          firstPrompt: '',
          dialogs: [
            {
              id: 'dlg_sync_1',
              sessionId: 'agy-sync-01',
              kind: 'dialog',
              aiTool: 'Antigravity',
              logFilePath: logPath
            }
          ],
          nodes: [
            {
              id: 'n_orig_2',
              title: '第二条需求',
              growthKind: 'main',
              status: 'done',
              promptText: '已手动记过的第二条需求指令',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_sync_1',
              dialogMode: 'inherit',
              sessionId: 'agy-sync-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 6000
            },
            {
              id: 'n_orig_5',
              title: '第五条需求',
              growthKind: 'main',
              status: 'done',
              promptText: '已手动记过的第五条需求指令',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_sync_1',
              dialogMode: 'inherit',
              sessionId: 'agy-sync-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 4000
            },
            {
              id: 'n_draft_tail',
              title: '尚未发出的草稿',
              growthKind: 'main',
              status: 'draft',
              promptText: '等会儿再发的新草稿想法',
              isSentLocked: false,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_sync_1',
              dialogMode: 'inherit',
              sessionId: 'agy-sync-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 1000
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

    // 1. Trigger reverse-sync from sidebar Session right-click menu (inside ✨ 对话同步与整理 submenu)
    await sidebar.locator('.session-head[data-group-key="dlg_sync_1"]').click({ button: 'right' });
    const mainRowCount = await sidebar.locator('#row-context-menu > .ctx-item, #row-context-menu > .ctx-split-row, #row-context-menu > .ctx-quick-bar').count();
    assert.ok(mainRowCount <= 10, `Session main context menu should stay compact (<= 10 rows), got ${mainRowCount}`);
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();

    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#sync-reorder-banner').isVisible(), false, 'aligned order must keep reorder banner hidden');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row').count(), 6, 'short session should render all 6 turns in chronological order');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"]').count(), 4, '4 missing user turns');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"]').count(), 2, '2 existing turns in timeline');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"] input[type="checkbox"]').count(), 0, 'existing identical rows must never have checkboxes to prevent duplicate sync');
    const renderedTurnOrder = await win.locator('#sync-prompts-list .sync-prompt-row').evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute('data-turn-index')))
    );
    assert.deepEqual(renderedTurnOrder, [1, 2, 3, 4, 5, 6], 'timeline must display turns in true chronological order 1..6');
    const defaultOkText = await win.locator('#sync-prompts-ok').innerText();
    assert.ok(defaultOkText.includes('4 条'), `expected all 4 missing prompts (including short reply) default-selected, got: ${defaultOkText}`);

    // Verify optional "仅选较长指令" filter unchecks short reply while keeping 3 substantive items
    await win.locator('#sync-pick-default-btn').click();
    const okBtnText = await win.locator('#sync-prompts-ok').innerText();
    assert.ok(okBtnText.includes('3 条'), `expected 3 substantive prompts after filtering short replies, got: ${okBtnText}`);

    await win.locator('#sync-prompts-ok').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    // 2. Verify TRUE chronological order on disk: missed#1 -> orig#2 -> missed#4(with img) -> orig#5 -> missed#6(waiting) -> unsent draft
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const nodes = disk.tasks[0].nodes;
    assert.equal(nodes.length, 6);
    assert.deepEqual(
      nodes.map((n: { promptText: string }) => n.promptText),
      [
        '最开始忘记录的起手需求指令',
        '已手动记过的第二条需求指令',
        '请把侧边栏滚动条调细一点并保留悬停高亮',
        '已手动记过的第五条需求指令',
        '再把右键菜单圆角改成统一规范',
        '等会儿再发的新草稿想法'
      ],
      'reverse-synced nodes must be inserted at their true chronological positions between existing turns and above unsent drafts'
    );
    assert.equal(nodes[0].status, 'done');
    assert.equal(nodes[0].isSentLocked, true);
    assert.equal(nodes[1].id, 'n_orig_2');
    assert.equal(nodes[2].attachments?.length, 1);
    assert.equal(nodes[2].attachments?.[0].path, shotImg);
    assert.equal(nodes[3].id, 'n_orig_5');
    assert.equal(nodes[4].status, 'waiting');
    assert.equal(nodes[5].id, 'n_draft_tail');

    // 3. Re-trigger from Session Detail overview button -> the 1 remaining short prompt starts default-checked between #2 and #4
    await openSessionOverview(win, sidebar, 'dlg_sync_1');
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(250);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    await dlgFrame.locator('[data-action="sync-dlg-prompts"]').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"]').count(), 1, 'only the 1 short reply should remain missing');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"] .sync-prompt-cb').isChecked(), true, 'remaining short prompt must be checked by default');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"]').count(), 5, 'all 5 synced/existing prompts must show as read-only timeline rows');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"] input[type="checkbox"]').count(), 0, 'existing rows must stay non-checkable');
    await win.locator('#sync-prompts-ok').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(250);
    const diskAfterShort = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(diskAfterShort.tasks[0].nodes.length, 7, 'applying remaining short prompt should splice it cleanly without duplicating existing items');
    assert.equal(diskAfterShort.tasks[0].nodes[2].promptText, '可以', 'short prompt #3 must land cleanly between #2 and #4');

    assert.deepEqual(errors, []);
  });

  it('IT-068: detects out-of-order existing Session nodes & prompt text drift, reorders to true timeline and overwrites opted-in content while preserving metadata', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-sync-fix-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const logPath = path.join(tmpHome, 'session-order-fix.jsonl');
    fs.writeFileSync(
      logPath,
      [
        JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n请把页面顶部栏背景颜色改浅一点，并且去掉多余的边框线\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '已调浅顶栏背景并去边框。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 3, content: '<USER_REQUEST>\n把左侧任务树的折叠动画时间缩短到一百毫秒\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '已缩短折叠动画时间。' })
      ].join('\n'),
      'utf8'
    );

    // Seed Session where Turn 2 is wrongly BEFORE Turn 1, and Turn 1 has outdated draft wording + module metadata
    const seed = {
      version: 2,
      activeTaskId: 't_fix',
      tasks: [
        {
          id: 't_fix',
          title: '对照校准测试主题',
          rootSessionId: 'agy-fix-01',
          firstPrompt: '',
          dialogs: [
            {
              id: 'dlg_fix_1',
              sessionId: 'agy-fix-01',
              kind: 'dialog',
              aiTool: 'Antigravity',
              logFilePath: logPath
            }
          ],
          nodes: [
            {
              id: 'n_turn2',
              title: '左栏折叠动画',
              growthKind: 'main',
              status: 'done',
              promptText: '把左侧任务树的折叠动画时间缩短到一百毫秒',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_fix_1',
              dialogMode: 'inherit',
              sessionId: 'agy-fix-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 4000
            },
            {
              id: 'n_turn1',
              title: '顶栏配色调整',
              tags: ['视觉优化'],
              growthKind: 'main',
              status: 'done',
              promptText: '请把页面顶部栏背景颜色改浅一点',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_fix_1',
              dialogMode: 'inherit',
              sessionId: 'agy-fix-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 5000
            },
            {
              id: 'n_draft',
              title: '下一步草稿',
              growthKind: 'main',
              status: 'draft',
              promptText: '还没发出的新想法草稿',
              isSentLocked: false,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_fix_1',
              dialogMode: 'inherit',
              sessionId: 'agy-fix-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 1000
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

    await sidebar.locator('.session-head[data-group-key="dlg_fix_1"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();

    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#sync-reorder-banner').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#sync-reorder-cb').isChecked(), true, 'order calibration checkbox must be pre-checked when mismatch detected');

    const owRow = win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="overwrite"]');
    assert.equal(await owRow.count(), 1, 'should surface the 1 content-drift prompt for optional overwrite');
    await owRow.locator('.sync-prompt-cb').check();

    await win.locator('#sync-prompts-ok').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const nodes = disk.tasks[0].nodes;
    assert.deepEqual(
      nodes.map((n: { id: string }) => n.id),
      ['n_turn1', 'n_turn2', 'n_draft'],
      'existing nodes must be reordered to true chronological log order with unsent draft kept at tail'
    );
    assert.equal(
      nodes[0].promptText,
      '请把页面顶部栏背景颜色改浅一点，并且去掉多余的边框线',
      'opted-in overwrite must update promptText to exact log content'
    );
    assert.deepEqual(nodes[0].tags, ['视觉优化'], 'overwrite must preserve existing node metadata such as tags');

    assert.deepEqual(errors, []);
  });

  it('IT-069/IT-070: AI auto-section & 2-level indent shows live running status, completes non-intrusively without losing draft on Escape/defer, and applies without mutating promptText', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-outline-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const logPath = path.join(tmpHome, 'session-outline.jsonl');
    fs.writeFileSync(
      logPath,
      [
        JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n内置AI功能清单体验不好，重新定位一下\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '明白，先把内置AI清单放到中间栏常驻。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 3, content: '<USER_REQUEST>\n[/plan](slashCommand;plan) 先按这个出方案\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '方案已写好。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 5, content: '<USER_REQUEST>\n这个也不用常驻吧，收起来\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 6, content: '已收起中间栏常驻展示。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 7, content: '<USER_REQUEST>\n顺手把顶栏搜索框改成图标展开\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 8, content: '已改为放大镜图标展开。' })
      ].join('\n'),
      'utf8'
    );

    const seed = {
      version: 2,
      activeTaskId: 't_out',
      tasks: [
        {
          id: 't_out',
          title: '左栏自动整理测试',
          rootSessionId: 'agy-out-01',
          firstPrompt: '',
          dialogs: [
            {
              id: 'dlg_out_1',
              sessionId: 'agy-out-01',
              kind: 'dialog',
              aiTool: 'Antigravity',
              logFilePath: logPath
            }
          ],
          nodes: [
            {
              id: 'n_1',
              title: '内置AI功能清单体验不好…',
              growthKind: 'main',
              status: 'done',
              promptText: '内置AI功能清单体验不好，重新定位一下',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_out_1',
              dialogMode: 'inherit',
              sessionId: 'agy-out-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 8000
            },
            {
              id: 'n_2',
              title: '[/plan](slashCommand;plan)…',
              growthKind: 'main',
              status: 'done',
              promptText: '[/plan](slashCommand;plan) 先按这个出方案',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_out_1',
              dialogMode: 'inherit',
              sessionId: 'agy-out-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 6000
            },
            {
              id: 'n_3',
              title: '这个也不用常驻吧…',
              growthKind: 'main',
              status: 'done',
              promptText: '这个也不用常驻吧，收起来',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_out_1',
              dialogMode: 'inherit',
              sessionId: 'agy-out-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 4000
            },
            {
              id: 'n_4',
              title: '顺手把顶栏搜索框改成…',
              growthKind: 'main',
              status: 'done',
              promptText: '顺手把顶栏搜索框改成图标展开',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_out_1',
              dialogMode: 'inherit',
              sessionId: 'agy-out-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 2000
            },
            {
              id: 'n_draft',
              title: '还没发的草稿',
              growthKind: 'main',
              status: 'draft',
              promptText: '下一轮准备发的新草稿',
              isSentLocked: false,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_out_1',
              dialogMode: 'inherit',
              sessionId: 'agy-out-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 500
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '内置AI清单降噪与顶栏搜索精简',
      sections: [
        { title: '内置AI清单改版', nodeIds: ['n_1', 'n_2', 'n_3'] },
        { title: '顶栏搜索精简', nodeIds: ['n_4'] }
      ],
      items: [
        { id: 'n_1', title: '重定内置AI清单定位', parentId: '' },
        { id: 'n_2', title: '制定改造方案(/plan)', parentId: 'n_1' },
        { id: 'n_3', title: '取消中间栏常驻展示', outcomeNote: '已取消中间栏常驻面板，只保留在配置页', parentId: 'n_1' },
        { id: 'n_4', title: '顶栏搜索改为图标展开', parentId: '' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '450'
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

    // 1. Trigger AI auto-outline from Session right-click menu (inside ✨ 对话同步与整理 submenu)
    await sidebar.locator('.session-head[data-group-key="dlg_out_1"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();

    // 2. While running in background: topbar pill + sidebar pill both show visible running state
    await win.locator('#btn-outline-jobs-pill.is-running').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('.session-head[data-group-key="dlg_out_1"] .session-outline-pill.is-running').waitFor({ state: 'visible', timeout: 3000 });

    // 3. When finished: switches to ready badges WITHOUT abruptly popping up blocking modal
    await win.locator('#btn-outline-jobs-pill.is-ready').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.session-head[data-group-key="dlg_out_1"] .session-outline-pill.is-ready').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await win.locator('#modal-session-outline').isVisible(), false, 'completion must NOT abruptly hijack screen with a blocking modal');

    // 4. Open preview via topbar ready pill, then accidentally dismiss via Escape -> result MUST NOT be lost!
    await win.locator('#btn-outline-jobs-pill.is-ready').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    await win.keyboard.press('Escape');
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(200);
    assert.equal(await win.locator('#btn-outline-jobs-pill.is-ready').isVisible(), true, 'topbar ready pill must remain intact after accidental Escape');
    assert.equal(await sidebar.locator('.session-head[data-group-key="dlg_out_1"] .session-outline-pill.is-ready').isVisible(), true, 'sidebar ready pill must remain intact after Escape');

    // 5. Reopen preview via sidebar ready pill -> inspect live toggles & apply
    await sidebar.locator('.session-head[data-group-key="dlg_out_1"] .session-outline-pill.is-ready').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#outline-preview-tree .outline-sec-head').count(), 2, 'preview should show 2 sections');
    assert.equal(await win.locator('#outline-preview-tree .outline-row.is-child').count(), 2, 'preview should show 2 level-2 indented children');
    assert.ok((await win.locator('#outline-preview-tree').innerText()).includes('取消中间栏常驻展示'));
    assert.equal(await win.locator('#outline-opt-dialog-title').isChecked(), true, 'unnamed session should auto-check main title backfill');

    // Live toggle titles off & back on
    await win.locator('#outline-opt-titles').uncheck();
    assert.ok((await win.locator('#outline-preview-tree').innerText()).includes('这个也不用常驻吧'));
    await win.locator('#outline-opt-titles').check();

    // Apply to left sidebar -> clears pending pills
    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);
    assert.equal(await win.locator('#btn-outline-jobs-pill').isVisible(), false, 'topbar outline pill should hide once applied');
    assert.equal(await sidebar.locator('.session-head[data-group-key="dlg_out_1"] .session-outline-pill').count(), 0, 'sidebar outline pill should clear once applied');

    // Verify unnamed Session received readable summary title, done node has no strikethrough, and tooltip exposes outcomeNote
    const headText = await sidebar.locator('.session-head[data-group-key="dlg_out_1"]').innerText();
    assert.ok(headText.includes('内置AI清单降噪与顶栏搜索精简'), 'sidebar Session head should display readable summary title');
    await setSessionCardExpanded(sidebar, 'dlg_out_1', true);
    // 更早分段默认整体收起；若有汇总入口，点开一次即可看到更早分段里的 n_3
    const olderSummaryBtn = sidebar.locator('.session-group[data-group-key="dlg_out_1"] .session-older-summary');
    if ((await olderSummaryBtn.count()) > 0) {
      await olderSummaryBtn.click();
    }
    const n3TitleEl = sidebar.locator('.step-row[data-node-id="n_3"] .row-title');
    await n3TitleEl.waitFor({ state: 'visible', timeout: 5000 });
    const n3TextDeco = await n3TitleEl.evaluate((el) => getComputedStyle(el).textDecorationLine);
    assert.ok(!n3TextDeco.includes('line-through'), 'completed row title should not be crossed out with line-through');
    const n3Tooltip = await n3TitleEl.getAttribute('data-hover-tip');
    assert.ok(n3Tooltip && /^最近互动：/.test(n3Tooltip), 'hover tooltip should only show recent interaction time');
    assert.equal(await n3TitleEl.getAttribute('title'), null, 'row-title should not use slow native title tooltip');

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const dlg = disk.tasks[0].dialogs[0];
    assert.equal(dlg.title, '内置AI清单降噪与顶栏搜索精简');
    assert.deepEqual(
      dlg.sections.map((s: { title: string }) => s.title),
      ['内置AI清单改版', '顶栏搜索精简']
    );
    const byId = new Map<string, { title: string; outcomeNote?: string; promptText: string; parentId?: string; sectionId?: string }>(
      disk.tasks[0].nodes.map((n: { id: string; title: string; outcomeNote?: string; promptText: string; parentId?: string; sectionId?: string }) => [n.id, n])
    );
    assert.equal(byId.get('n_1')?.title, '重定内置AI清单定位');
    assert.equal(byId.get('n_2')?.parentId, 'n_1');
    assert.equal(byId.get('n_3')?.parentId, 'n_1');
    assert.equal(byId.get('n_3')?.title, '取消中间栏常驻展示');
    assert.equal(byId.get('n_3')?.outcomeNote, '已取消中间栏常驻面板，只保留在配置页');
    assert.equal(byId.get('n_3')?.promptText, '这个也不用常驻吧，收起来', 'original promptText must NEVER be altered');

    // 6. Archive this Session and verify "✨ Session 整理" remains fully available in 已归档 tab
    await sidebar.locator('.session-head[data-group-key="dlg_out_1"]').click({ button: 'right' });
    await sidebar.locator('#row-ctx-root [data-ctx-action="group-archive"]').click();
    await sidebar.locator('.board-filter-tab[data-action="set-session-filter"][data-filter="archived"]').click();
    const archivedHead = sidebar.locator('.archived-list .session-head[data-group-key="dlg_out_1"]');
    await archivedHead.waitFor({ state: 'visible', timeout: 5000 });

    await archivedHead.click({ button: 'right' });
    const archSyncBtn = sidebar.locator('#row-ctx-root [data-ctx-action="sub-group-sync"]');
    await archSyncBtn.waitFor({ state: 'visible', timeout: 5000 });
    await archSyncBtn.click();
    const archOutlineBtn = sidebar.locator('#row-ctx-root [data-ctx-action="group-auto-outline"]');
    await archOutlineBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await archOutlineBtn.isDisabled(), false, 'archived Session with >=2 steps must enable AI auto-outline');
    assert.equal(await sidebar.locator('#row-ctx-root [data-ctx-action="group-relay-outline"]').isVisible(), true, 'archived Session must also allow external AI relay');
    await archOutlineBtn.click();

    await sidebar.locator('.archived-list .session-head[data-group-key="dlg_out_1"] .session-outline-pill.is-ready').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.archived-list .session-head[data-group-key="dlg_out_1"] .session-outline-pill.is-ready').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await archivedHead.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(byId.get('n_4')?.sectionId, dlg.sections[1].id);
    assert.equal(byId.get('n_draft')?.title, '还没发的草稿', 'trailing unsent draft must stay untouched');
    assert.equal(byId.get('n_draft')?.sectionId, undefined);

    assert.deepEqual(errors, []);
  });

  it('IT-089: Writing Advisor opens task AI config page with per-client separation, full project items, and global filter/shelve toggle', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it089-'));
    tempDirs.push(tmpHome);
    const repoDir = path.join(tmpHome, 'demo-ai-repo-089');
    fs.mkdirSync(path.join(repoDir, '.claude', 'skills', 'proj-lint'), { recursive: true });
    fs.mkdirSync(path.join(repoDir, '.agents', 'skills', 'agy-proj-skill'), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, '.claude', 'skills', 'global-ops'), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'agy-global-skill'), { recursive: true });

    fs.writeFileSync(path.join(repoDir, 'CLAUDE.md'), '# Claude 本库规范\n- 必跑 check\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, 'GEMINI.md'), '# Antigravity 本库规范\n- 保持极简\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, '.claude', 'skills', 'proj-lint', 'SKILL.md'), '---\nname: proj-lint\ndescription: 本库代码检查\n---\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, '.agents', 'skills', 'agy-proj-skill', 'SKILL.md'), '---\nname: agy-proj-skill\ndescription: 本库 Antigravity 专属技能\n---\n', 'utf8');
    fs.writeFileSync(path.join(tmpHome, '.claude', 'skills', 'global-ops', 'SKILL.md'), '---\nname: global-ops\ndescription: 全局运维发布技能\n---\n', 'utf8');
    fs.writeFileSync(path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'agy-global-skill', 'SKILL.md'), '---\nname: agy-global-skill\ndescription: 全局 Antigravity 通用技能\n---\n', 'utf8');

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it089',
      tasks: [
        {
          id: 'task_it089',
          title: '主题AI工具页验收',
          firstPrompt: '验收主题AI工具页',
          projectPath: repoDir,
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_it089_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true }
          ],
          nodes: [
            {
              id: 'n_it089_1',
              title: '写一条新指令',
              promptText: '帮我优化界面',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_it089_pool',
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

    const sidebar089 = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar089 && detail, 'sidebar and detail frames should exist');
    await win.locator('#btn-mode-drafts').click();
    await sidebar089.locator('.step-row[data-node-id="n_it089_1"]').click();

    // 1. Writing Advisor opens by default in 3rd column: verify single ⚙️ 设置 button (no duplicate bottom gear) and jump to full-pane taskDetail settings
    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-advice-panel [data-action="toggle-advice-settings"]').count(), 0, 'duplicate second gear must be removed');
    const settingsBtn = detail.locator('#doc-advice-panel [data-action="open-advice-theme-settings"]');
    assert.equal(await settingsBtn.count(), 1, 'only one gear settings button should exist');
    await settingsBtn.waitFor({ state: 'visible', timeout: 5000 });
    await settingsBtn.click();
    await win.waitForTimeout(300);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'task-detail frame should open when clicking ⚙️ 设置');
    await taskDetail.locator('#td-advice-panel[data-advice-catalog-settings="1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await taskDetail.locator('[data-action="return-to-node"]').isVisible(), true, '← 回到刚才需求 must show when opened from a requirement');

    // 2. Rescan AI commands inside full-pane Theme Writing Assistant Settings
    await taskDetail.locator('#td-advice-panel [data-action="rescan-task-ai-config"]').click();
    await taskDetail.locator('#td-advice-panel .advice-cat-item', { hasText: 'agy-proj-skill' }).waitFor({ state: 'visible', timeout: 5000 });

    // 3. Verify Antigravity-only template view: no multi-tool tabs, Claude skills & raw rule files are excluded
    assert.equal(await taskDetail.locator('#td-advice-panel .advice-tool-tab').count(), 0, '不再显示多客户端工具切换标签');
    assert.equal(await taskDetail.locator('#td-advice-engine-select').count(), 0, '内置 AI 锁定 Claude Code，不再提供分析把关助手切换');

    const panelText = await taskDetail.locator('#td-advice-panel').innerText();
    assert.ok(panelText.includes('agy-proj-skill'), 'project-scoped Antigravity skill must be displayed in full');
    assert.ok(!panelText.includes('proj-lint'), 'Claude Code project skill must not pollute Antigravity template list');
    assert.ok(!panelText.includes('GEMINI.md') && !panelText.includes('CLAUDE.md'), 'raw rule files must not clutter action command settings');

    // 3a. Star agy-proj-skill as ★ 常用 and filter global items to exclude agy-global-skill in the unified page
    const projRow = taskDetail.locator('#td-advice-panel .advice-cat-item', { hasText: 'agy-proj-skill' });
    await projRow.locator('[data-action="toggle-advice-item-quick"]').click();
    await win.waitForTimeout(200);

    const globalFilter = taskDetail.locator('#advice-catalog-global-filter');
    await globalFilter.click();
    await globalFilter.fill('agy-global-skill');
    await taskDetail.locator('#advice-catalog-global-list .advice-cat-item', { hasText: 'agy-global-skill' }).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await globalFilter.evaluate((el) => document.activeElement === el), true, 'global filter input must keep focus');

    await taskDetail.locator('#advice-catalog-global-list [data-action="toggle-advice-item-shelve"]').first().click();
    await win.waitForTimeout(300);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const shelvedKeys = disk.tasks[0]?.aiConfig?.shelvedKeys || [];
    const quickKeys = disk.tasks[0]?.aiConfig?.quickKeys || [];
    assert.ok(shelvedKeys.some((k: string) => k.includes('agy-global-skill')), 'toggling exclude must persist key in task.aiConfig.shelvedKeys');
    assert.ok(quickKeys.some((k: string) => k.includes('agy-proj-skill')), 'toggling quick star must persist key in task.aiConfig.quickKeys');

    // 5. Return via ← 回到刚才需求: agy-proj-skill now appears as a clean quick pill in 未用 AI
    await taskDetail.locator('[data-action="return-to-node"]').click();
    await detail.locator('#doc-advice-panel[data-advice-mode]').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#advice-local-mod-tools .advice-mode-pill', { hasText: 'agy-proj-skill' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.deepEqual(errors, []);
  });

  it('IT-092: Writing Advisor shows minimal default pills, allows removing built-ins, and instantly reflects starred global skills', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it092-'));
    tempDirs.push(tmpHome);
    const repoDir = path.join(tmpHome, 'demo-ai-repo-092');
    fs.mkdirSync(path.join(repoDir, '.agents', 'workflows'), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'agy-global-ops'), { recursive: true });
    fs.writeFileSync(path.join(repoDir, '.agents', 'workflows', 'check-ui.md'), '---\ndescription: 检查界面\n---\n', 'utf8');
    fs.writeFileSync(path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'agy-global-ops', 'SKILL.md'), '---\nname: agy-global-ops\ndescription: 全局巡检技能\n---\n', 'utf8');

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it092',
      tasks: [
        {
          id: 'task_it092',
          title: '常用指令即时生效验收',
          firstPrompt: '验收快捷指令管理',
          projectPath: repoDir,
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_it092_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true, aiTool: 'Antigravity' }
          ],
          nodes: [
            {
              id: 'n_it092_1',
              title: '准备下一步指令',
              promptText: '帮我梳理页面交互',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_it092_pool',
              aiTool: 'Antigravity',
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

    const sidebar092 = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar092 && detail, 'sidebar and detail frames should exist');
    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#btn-prompt-advice').waitFor({ state: 'visible', timeout: 5000 });

    // 1. Default view (3rd column already open): only core /plan and /grill-me pills, no /schedule or /teamwork occupying 5 rows
    await detail.locator('#advice-local-mod-tools').waitFor({ state: 'visible', timeout: 5000 });
    const defaultQuickText = await detail.locator('#advice-local-mod-tools').innerText();
    assert.ok(defaultQuickText.includes('/plan'), 'default view should show /plan');
    assert.ok(defaultQuickText.includes('/grill-me'), 'default view should show /grill-me');
    assert.ok(!defaultQuickText.includes('/schedule'), 'default view must not force-show /schedule');
    assert.ok(!defaultQuickText.includes('/teamwork'), 'default view must not force-show /teamwork');

    // 2. Open full-pane theme settings, rescan, unstar built-in /grill-me, star global skill & workflow
    await detail.locator('#doc-advice-panel [data-action="open-advice-theme-settings"]').click();
    await win.waitForTimeout(300);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'task-detail frame should open');
    await taskDetail.locator('#td-advice-panel[data-advice-catalog-settings="1"]').waitFor({ state: 'visible', timeout: 5000 });
    await taskDetail.locator('#td-advice-panel [data-action="rescan-task-ai-config"]').click();
    await taskDetail.locator('#td-advice-panel [data-action="toggle-advice-more-commands"]').click();
    await taskDetail.locator('#advice-catalog-global-list .advice-cat-item', { hasText: 'agy-global-ops' }).waitFor({ state: 'visible', timeout: 5000 });

    const grillRow = taskDetail.locator('#td-advice-panel .advice-cat-item', { hasText: '/grill-me' });
    await grillRow.locator('[data-action="toggle-advice-item-quick"]').click();
    await win.waitForTimeout(150);

    const globalSkillRow = taskDetail.locator('#advice-catalog-global-list .advice-cat-item', { hasText: 'agy-global-ops' });
    await globalSkillRow.locator('[data-action="toggle-advice-item-quick"]').click();
    await win.waitForTimeout(150);

    const wfRow = taskDetail.locator('#td-advice-panel .advice-cat-item', { hasText: 'check-ui' });
    await wfRow.locator('[data-action="toggle-advice-item-quick"]').click();
    await win.waitForTimeout(250);

    // 3. Verify immediate persistence on disk
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(disk.tasks[0]?.aiConfig?.quickCustomized, true, 'quickCustomized must persist');
    const savedQuickKeys: string[] = disk.tasks[0]?.aiConfig?.quickKeys || [];
    assert.ok(savedQuickKeys.includes('builtin:plan'), '/plan should stay in quickKeys');
    assert.ok(!savedQuickKeys.includes('builtin:grill-me'), 'unstarred /grill-me should be removed from quickKeys');
    assert.ok(savedQuickKeys.some((k) => k.includes('agy-global-ops')), 'starred global skill should persist');
    assert.ok(savedQuickKeys.some((k) => k.includes('check-ui')), 'starred workflow artifact should persist');

    // 4. Return to advisor: instant update reflects removal of /grill-me and addition of starred global skill & workflow
    await taskDetail.locator('[data-action="return-to-node"]').click();
    await detail.locator('#advice-local-mod-tools').waitFor({ state: 'visible', timeout: 5000 });
    const updatedQuickText = await detail.locator('#advice-local-mod-tools').innerText();
    assert.ok(updatedQuickText.includes('/plan'), 'kept built-in /plan still visible');
    assert.ok(!updatedQuickText.includes('/grill-me'), 'unstarred built-in /grill-me must vanish immediately');
    assert.ok(updatedQuickText.includes('agy-global-ops'), 'starred global skill must appear immediately');
    assert.ok(updatedQuickText.includes('check-ui'), 'starred workflow artifact must appear immediately');
    assert.deepEqual(errors, []);
  });

  it('IT-093: Writing Advisor settings split into Quick/AI tabs and allow writing & inheriting concrete usage rules shown in Quick view', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it093-'));
    tempDirs.push(tmpHome);
    const repoDir = path.join(tmpHome, 'demo-ai-repo-093');
    fs.mkdirSync(path.join(repoDir, '.agents', 'skills', 'ux-polish'), { recursive: true });
    fs.writeFileSync(path.join(repoDir, '.agents', 'skills', 'ux-polish', 'SKILL.md'), '---\nname: ux-polish\ndescription: 界面细节润色\n---\n', 'utf8');

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it093_a',
      tasks: [
        {
          id: 'task_it093_a',
          title: '主题 A：规则编辑测试',
          firstPrompt: '验收写作助手设置两页拆分',
          projectPath: repoDir,
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_093_a', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true, aiTool: 'Antigravity' }
          ],
          nodes: [
            {
              id: 'n_093_a',
              title: '设计新功能弹窗',
              promptText: '帮我规划一个新弹窗',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_093_a',
              aiTool: 'Antigravity',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 5000,
              updatedAt: Date.now() - 5000
            }
          ]
        },
        {
          id: 'task_it093_b',
          title: '主题 B：全局规则沿用测试',
          firstPrompt: '验收内置模式规则跨主题沿用',
          createdAt: Date.now() - 8000,
          updatedAt: Date.now() - 500,
          dialogs: [
            { id: 'dlg_093_b', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true, aiTool: 'Antigravity' }
          ],
          nodes: [
            {
              id: 'n_093_b',
              title: '另一个主题指令',
              promptText: '帮我加功能',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_093_b',
              aiTool: 'Antigravity',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 3000,
              updatedAt: Date.now() - 3000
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

    const detail = win.frame({ url: /\/view\/detail/ });
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(detail && sidebar, 'detail and sidebar frames should exist');
    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#btn-prompt-advice').waitFor({ state: 'visible', timeout: 5000 });

    // 1. Open full-pane theme settings from default-open 3rd column advisor: unified view (no duplicate subtabs), shows quick, shelve, engine & rule actions together
    await detail.locator('#doc-advice-panel [data-action="open-advice-theme-settings"]').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-advice-panel [data-action="open-advice-theme-settings"]').click();
    await win.waitForTimeout(300);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'task-detail frame should open');
    await taskDetail.locator('#td-advice-panel[data-advice-catalog-settings="1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await taskDetail.locator('.td-advice-subtab').count(), 0, 'IT-108: duplicate subtabs must be merged into one unified view');
    assert.ok(await taskDetail.locator('#td-advice-panel [data-action="toggle-advice-item-quick"]').count() > 0, 'unified view must show quick-star toggles');
    assert.ok(await taskDetail.locator('#td-advice-panel [data-action="toggle-advice-item-shelve"]').count() > 0, 'unified view must show AI recommend/shelve toggles');
    assert.equal(await taskDetail.locator('#td-advice-engine-select').count(), 0, '内置 AI 锁定 Claude Code，不再展示引擎选择下拉框');

    // 2. Edit usage rule for /plan cleanly (IME composition safe), and save
    const planRow = taskDetail.locator('#td-advice-panel .advice-cat-item', { hasText: '/plan' });
    await planRow.locator('[data-action="edit-advice-usage-rule"]').click();
    assert.ok(await taskDetail.locator('#td-advice-panel [data-action="study-advice-usage-rule"]').count() > 0, 'inline scene editor must offer AI rule drafting action');
    const ruleInp = taskDetail.locator('#advice-usage-rule-input');
    await ruleInp.waitFor({ state: 'visible', timeout: 3000 });
    await ruleInp.fill('跨页面改造或大调整前先出方案再用；改单个错别字别点');
    assert.equal(await ruleInp.evaluate((el) => document.activeElement === el), true, 'rule input must stay focused while typing');
    await taskDetail.locator('[data-action="save-advice-usage-rule"]').click();
    await win.waitForTimeout(250);

    // Verify persistence on disk (both task and globalSkillUsageNotes for builtin:plan)
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(
      disk.tasks[0]?.aiConfig?.skillUsageNotes?.['builtin:plan'],
      '跨页面改造或大调整前先出方案再用；改单个错别字别点'
    );
    assert.equal(
      disk.globalSkillUsageNotes?.['builtin:plan'],
      '跨页面改造或大调整前先出方案再用；改单个错别字别点'
    );

    // 4. Return to requirement and verify Quick view directly renders the concrete rule inside .advice-quick-row (strictly clamped to 1 line)
    await taskDetail.locator('[data-action="return-to-node"]').click();
    await detail.locator('#advice-local-mod-tools .advice-quick-row', { hasText: '/plan' }).waitFor({ state: 'visible', timeout: 5000 });
    const planQuickRowText = await detail.locator('#advice-local-mod-tools .advice-quick-row', { hasText: '/plan' }).innerText();
    assert.ok(planQuickRowText.includes('跨页面改造或大调整前先出方案再用'), 'Quick view must display concrete usage rule directly');
    const quickRuleMetrics = await detail.locator('#advice-local-mod-tools .advice-quick-row', { hasText: '/plan' }).evaluate((row) => {
      const pill = row.querySelector('.advice-mode-pill');
      const rule = row.querySelector('.advice-quick-rule');
      const pillCs = pill ? getComputedStyle(pill) : null;
      const ruleCs = rule ? getComputedStyle(rule) : null;
      return {
        whiteSpace: ruleCs?.whiteSpace,
        textOverflow: ruleCs?.textOverflow,
        height: rule ? rule.getBoundingClientRect().height : 999,
        pillFontSize: pillCs ? parseFloat(pillCs.fontSize) : 0,
        ruleFontSize: ruleCs ? parseFloat(ruleCs.fontSize) : 999,
        pillFontWeight: pillCs ? Number(pillCs.fontWeight) : 0
      };
    });
    assert.equal(quickRuleMetrics.whiteSpace, 'nowrap', 'IT-104: quick rule description must stay strictly on 1 line');
    assert.equal(quickRuleMetrics.textOverflow, 'ellipsis', 'IT-104: quick rule description must truncate overflow with ellipsis');
    assert.ok(quickRuleMetrics.height <= 24, `IT-104: expected single-line height <= 24px, got ${quickRuleMetrics.height}`);
    assert.ok(quickRuleMetrics.pillFontSize > quickRuleMetrics.ruleFontSize, 'IT-105: action pill font must be larger than summary footnote');
    assert.ok(quickRuleMetrics.pillFontWeight >= 600, 'IT-105: action pill must have stronger visual weight than summary');

    // 5. Switch to Task B via topbar task switcher (#btn-task-context) and verify builtin /plan inherits global usage rule
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#task-ctx-list .task-ctx-item', { hasText: '主题 B：全局规则沿用测试' }).click();
    await win.waitForTimeout(450);
    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#advice-local-mod-tools .advice-quick-row', { hasText: '/plan' }).waitFor({ state: 'visible', timeout: 5000 });
    const taskBPlanText = await detail.locator('#advice-local-mod-tools .advice-quick-row', { hasText: '/plan' }).innerText();
    assert.ok(taskBPlanText.includes('跨页面改造或大调整前先出方案再用'), 'Task B must inherit builtin global usage rule automatically');

    // 6. Open 本主题 directly from topbar #btn-topbar-task-detail -> must show both tabs and MUST NOT show ← 回到刚才需求
    await win.locator('#btn-topbar-task-detail').click();
    await win.waitForTimeout(350);
    const tdFrameB = win.frame({ url: /\/view\/task-detail.*task_it093_b/ }) || taskDetail;
    await tdFrameB.locator('.td-left .td-left-nav').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await tdFrameB.locator('[data-action="return-to-node"]').count(), 0, 'opening 本主题 directly from topbar must hide ← 回到刚才需求');
    assert.equal(await tdFrameB.locator('.td-left .td-nav-item').count(), 2, '本主题左栏应提供 2 项固定导航（基本信息与文件夹、快捷指令与最近文件）');
    assert.deepEqual(errors, []);
  });

  it('IT-094: sync modal counts repeated short replies 1-to-1 without false reorder warning, and AI auto-outline backfills missed turns before organizing', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it094-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const logPath = path.join(tmpHome, 'agy-it094.jsonl');
    fs.writeFileSync(
      logPath,
      [
        JSON.stringify({ type: 'USER_INPUT', step_index: 1, created_at: '2026-12-03T07:10:00Z', content: '<USER_REQUEST>\n梳理事实库提纯方案\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '建议拆成手稿区与事实库两层。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 3, created_at: '2026-12-03T07:12:00Z', content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '已落地事实库两层目录。' }),
        // AGY retry with identical step_index=5 after error
        JSON.stringify({ type: 'USER_INPUT', step_index: 5, created_at: '2026-12-03T07:15:00Z', content: '<USER_REQUEST>\n取消冗余审阅角色改为直读批注\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'ERROR_MESSAGE', step_index: 6, content: 'retryable error' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 5, created_at: '2026-12-03T07:15:30Z', content: '<USER_REQUEST>\n取消冗余审阅角色改为直读批注\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 7, content: '好的，建议直接让 AI 读取批注文档。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 8, created_at: '2026-12-03T07:18:00Z', content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 9, content: '已改为 AI 直读批注模式。' })
      ].join('\n'),
      'utf8'
    );

    const seed = {
      version: 2,
      activeTaskId: 't_094',
      tasks: [
        {
          id: 't_094',
          title: '短确认补录与自动分段联动',
          rootSessionId: 'agy-094-sid',
          firstPrompt: '',
          dialogs: [
            {
              id: 'dlg_094',
              sessionId: 'agy-094-sid',
              kind: 'dialog',
              aiTool: 'Antigravity',
              logFilePath: logPath
            }
          ],
          nodes: [
            {
              id: 'n_1',
              title: '梳理事实库提纯方案',
              growthKind: 'main',
              status: 'done',
              promptText: '梳理事实库提纯方案',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_094',
              dialogMode: 'inherit',
              sessionId: 'agy-094-sid',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 6000
            },
            {
              id: 'n_2',
              title: '可以',
              growthKind: 'main',
              status: 'done',
              promptText: '可以',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_094',
              dialogMode: 'inherit',
              sessionId: 'agy-094-sid',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 4000
            },
            {
              id: 'n_3',
              title: '取消冗余审阅角色',
              growthKind: 'main',
              status: 'done',
              promptText: '取消冗余审阅角色改为直读批注',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_094',
              dialogMode: 'inherit',
              sessionId: 'agy-094-sid',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 2000
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '事实库分层提纯与直读批注改造',
      sections: [
        { title: '事实库分层提纯', nodeIds: ['n_1', 'n_2'] },
        { title: '直读批注审阅改造', nodeIds: ['n_3'] }
      ],
      items: [
        { id: 'n_1', title: '提出手稿与事实库分层', parentId: '' },
        { id: 'n_2', title: '拍板落地事实库两层目录', parentId: 'n_1' },
        { id: 'n_3', title: '改用AI直读批注替代冗余角色', parentId: '' }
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

    // 1. Open manual sync modal: must show 4 real turns (collapsed retry), 3 existing, 1 missing ("可以"), NO false reorder banner
    await sidebar.locator('.session-head[data-group-key="dlg_094"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#sync-reorder-banner').isVisible(), false, 'must NOT falsely report order mismatch on repeated short replies');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row').count(), 4, 'AGY retry step_index must collapse to 4 turns');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"]').count(), 1, 'second "可以" must be detected as missing');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"]').count(), 3, 'exactly 3 existing rows');
    await win.locator('#sync-prompts-cancel').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });

    // 2. Trigger AI auto-outline WITHOUT manually applying backfill first:
    //    must automatically backfill the missing 4th turn ("可以") before organizing, then apply sections cleanly
    await sidebar.locator('.session-head[data-group-key="dlg_094"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();
    await win.locator('#btn-outline-jobs-pill.is-ready').waitFor({ state: 'visible', timeout: 5000 });

    await win.locator('#btn-outline-jobs-pill.is-ready').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#outline-preview-tree .outline-row').count(), 4, 'preview must include the auto-backfilled 4th turn');
    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const savedNodes = disk.tasks[0].nodes;
    assert.equal(savedNodes.length, 4, 'all 4 turns including repeated "可以" must be persisted after auto-outline');
    assert.deepEqual(
      savedNodes.map((n: { promptText: string }) => n.promptText),
      ['梳理事实库提纯方案', '可以', '取消冗余审阅角色改为直读批注', '可以']
    );
    assert.equal(disk.tasks[0].dialogs[0].sections?.length, 2);
    assert.equal(savedNodes[3].sectionId, disk.tasks[0].dialogs[0].sections[1].id, 'backfilled 4th turn must belong to section 2');

    assert.deepEqual(errors, []);
  });

  it('IT-112: clears stale sections when AI outline returns empty sections, wraps sidebar titles up to 2 lines, and keeps hover free of action bar', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it112-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const seed = {
      activeTaskId: 'task_112',
      tasks: [
        {
          id: 'task_112',
          title: '左栏两行与清空旧分段验证',
          dialogs: [
            {
              id: 'dlg_112',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: 'agy-112-sid',
              sections: [{ id: 'sec_old_112', title: '旧残留分段' }]
            }
          ],
          nodes: [
            {
              id: 'n112_1',
              title: '旧标题1',
              promptText: 'ui-design-rules 这个 skill 到底有没有用？',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_112',
              sectionId: 'sec_old_112',
              sessionId: 'agy-112-sid',
              updatedAt: Date.now() - 2000
            },
            {
              id: 'n112_2',
              title: '按你的建议来',
              promptText: '按你的建议来',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_112',
              sectionId: 'sec_old_112',
              sessionId: 'agy-112-sid',
              updatedAt: Date.now() - 1000
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: '排查 ui-design-rules 并补全项目规范',
      sections: [],
      items: [
        { id: 'n112_1', title: 'ui-design-rules 仅点名做减法才管用', parentId: '' },
        { id: 'n112_2', title: '补项目 GEMINI.md：加查重与改前对齐', parentId: 'n112_1' }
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
    await setSessionCardExpanded(sidebar, 'dlg_112', true);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_112"] .session-section').count(), 1, 'should start with stale section');

    // Run auto-outline -> returns sections: [] while Session has stale section
    await sidebar.locator('.session-head[data-group-key="dlg_112"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();
    await win.locator('#btn-outline-jobs-pill.is-ready').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-outline-jobs-pill.is-ready').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });

    // Checkbox must be enabled & checked with clear-stale-sections label
    assert.equal(await win.locator('#outline-opt-sections').isDisabled(), false, 'must stay enabled when clearing stale sections');
    assert.equal(await win.locator('#outline-opt-sections').isChecked(), true, 'must auto-check clearing stale sections');
    assert.ok((await win.locator('#outline-opt-sections-label').innerText()).includes('清空旧分段'));

    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    // Old section must be gone from both DOM and disk
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_112"] .session-section').count(), 0, 'stale section must be cleared');
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(disk.tasks[0].dialogs[0].sections, undefined, 'dialog.sections should be removed on disk');

    // Verify 2-line wrap CSS, removed hover action bar, and always-visible badges on Session header
    const layoutMetrics = await sidebar.evaluate(() => {
      const head = document.querySelector('.session-head[data-group-key="dlg_112"]');
      const headLabel = head?.querySelector('.session-id-label');
      const actions = head?.querySelector('.session-actions');
      const badge = head?.querySelector('.session-rounds-badge');
      const rowTitle = document.querySelector('.step-row[data-node-id="n112_1"] .row-title');
      const headLabelCs = headLabel ? getComputedStyle(headLabel) : null;
      const rowTitleCs = rowTitle ? getComputedStyle(rowTitle) : null;
      const badgeCs = badge ? getComputedStyle(badge) : null;
      return {
        headLineClamp: headLabelCs?.webkitLineClamp,
        rowLineClamp: rowTitleCs?.webkitLineClamp,
        rowWhiteSpace: rowTitleCs?.whiteSpace,
        hasActions: Boolean(actions),
        badgeOpacity: badgeCs ? Number(badgeCs.opacity) : 0
      };
    });
    assert.equal(layoutMetrics.headLineClamp, '2');
    assert.equal(layoutMetrics.rowLineClamp, '2');
    assert.equal(layoutMetrics.rowWhiteSpace, 'normal');
    assert.equal(layoutMetrics.hasActions, false);
    assert.ok(layoutMetrics.badgeOpacity > 0);

    assert.deepEqual(errors, []);
  });

  it('IT-114: allows AI auto-outline & renaming on a 1-node Session without log file and disables 2-level indent option cleanly', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it114-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const seed = {
      version: 2,
      activeTaskId: 'task_114',
      tasks: [
        {
          id: 'task_114',
          title: '单条指令自动重命名验证',
          firstPrompt: '测试',
          dialogs: [
            {
              id: 'dlg_114',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: 'agy-114-sid'
            }
          ],
          nodes: [
            {
              id: 'n114_1',
              title: '',
              promptText: '/topic-distill 请结合下面整理好的主题原料包排查规范问题',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_114',
              sessionId: 'agy-114-sid',
              parentId: '',
              growthKind: 'main',
              updatedAt: Date.now() - 1000
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    const mockOutlineJson = JSON.stringify({
      summary: 'topic-distill 规范定向排查',
      sections: [],
      items: [
        {
          id: 'n114_1',
          title: '8 份对话核对后排查 topic-distill 规范',
          outcomeNote: '梳理原料包里的历史记录并定位规范改进项',
          parentId: ''
        }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: mockOutlineJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '150'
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

    await sidebar.locator('.session-head[data-group-key="dlg_114"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    const autoBtn = sidebar.locator('[data-ctx-action="group-auto-outline"]');
    assert.equal(await autoBtn.isDisabled(), false, '1-node Session must allow auto-outline renaming');
    await autoBtn.click();

    await win.locator('#btn-outline-jobs-pill.is-ready').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-outline-jobs-pill.is-ready').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });

    assert.equal(await win.locator('#outline-opt-indent').isDisabled(), true, '1-node Session should disable 2-level indent option');
    assert.equal(await win.locator('#outline-opt-indent').isChecked(), false);
    assert.equal(await win.locator('#outline-opt-titles').isChecked(), true);
    assert.equal(await win.locator('#outline-opt-dialog-title').isChecked(), true);

    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(disk.tasks[0].dialogs[0].title, 'topic-distill 规范定向排查');
    assert.equal(disk.tasks[0].nodes[0].title, '8 份对话核对后排查 topic-distill 规范');
    await setSessionCardExpanded(sidebar, 'dlg_114', true);
    assert.ok((await sidebar.locator('.step-row[data-node-id="n114_1"] .row-title').innerText()).includes('8 份对话核对后'));
    assert.equal(disk.tasks[0].nodes[0].promptText, '/topic-distill 请结合下面整理好的主题原料包排查规范问题');

    assert.deepEqual(errors, []);
  });

  it('IT-120: Writing Advisor settings allows folding less-used items into collapsible drawers without affecting AI behavior', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it120-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const projDir = path.join(tmpHome, 'proj-120');
    const agyGlobalSkills = path.join(tmpHome, '.gemini', 'antigravity', 'skills');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(projDir, { recursive: true });
    fs.mkdirSync(path.join(agyGlobalSkills, 'alpha-audit'), { recursive: true });
    fs.mkdirSync(path.join(agyGlobalSkills, 'beta-clean'), { recursive: true });
    fs.writeFileSync(path.join(agyGlobalSkills, 'alpha-audit', 'SKILL.md'), '---\nname: alpha-audit\ndescription: 重点安全审计技能\n---\n', 'utf8');
    fs.writeFileSync(path.join(agyGlobalSkills, 'beta-clean', 'SKILL.md'), '---\nname: beta-clean\ndescription: 平时不常用整理技能\n---\n', 'utf8');

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_120',
      tasks: [
        {
          id: 'task_120',
          title: '写作助手折叠不常用验证',
          firstPrompt: '测试',
          projectPath: projDir,
          projectLinks: [{ id: 'p1', title: '主工程', path: projDir }],
          aiConfig: {
            quickKeys: ['builtin:plan', 'antigravity:skill:global:alpha-audit'],
            quickCustomized: true,
            snapshot: {
              scannedAt: now,
              scannedPaths: [projDir],
              dirDetections: [],
              tools: [{ tool: 'antigravity', label: 'Antigravity (agy)', detected: true, ruleCount: 0, skillCount: 2, shelvedCount: 0 }],
              rules: [],
              skills: [
                {
                  key: 'antigravity:skill:global:alpha-audit',
                  tool: 'antigravity',
                  toolLabel: 'Antigravity (agy)',
                  scope: 'global',
                  name: 'alpha-audit',
                  description: '重点安全审计技能',
                  triggerHint: '/alpha-audit',
                  slashCommand: '/alpha-audit',
                  filePath: path.join(agyGlobalSkills, 'alpha-audit', 'SKILL.md'),
                  sourcePath: agyGlobalSkills,
                  kind: 'skill',
                  status: 'active'
                },
                {
                  key: 'antigravity:skill:global:beta-clean',
                  tool: 'antigravity',
                  toolLabel: 'Antigravity (agy)',
                  scope: 'global',
                  name: 'beta-clean',
                  description: '平时不常用整理技能',
                  triggerHint: '/beta-clean',
                  slashCommand: '/beta-clean',
                  filePath: path.join(agyGlobalSkills, 'beta-clean', 'SKILL.md'),
                  sourcePath: agyGlobalSkills,
                  kind: 'skill',
                  status: 'active'
                }
              ],
              artifacts: [],
              projectHighlights: []
            }
          },
          dialogs: [{ id: 'dlg_120', title: '主对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: 'sid-120' }],
          nodes: [
            {
              id: 'n120_1',
              title: '写需求测试',
              promptText: '测试写作助手推荐不受折叠影响',
              status: 'todo',
              dialogId: 'dlg_120',
              sessionId: 'sid-120',
              parentId: '',
              growthKind: 'main',
              updatedAt: now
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

    // 1. Open Writing Assistant settings tab: quick items (/plan, /grill-me) surface upfront, remaining commands stay neatly folded
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'taskDetail frame should exist');
    await taskDetail.locator('[data-action="select-td-view"][data-td-target="commands"]').click();
    await taskDetail.locator('#td-advice-panel[data-advice-catalog-settings="1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await taskDetail.locator('[data-advice-section="quick"] .advice-cat-item[data-advice-item-key="builtin:plan"]').count(), 1);
    assert.equal(await taskDetail.locator('.advice-cat-item[data-advice-item-key="builtin:compact"]').count(), 0, '非核心自带指令默认收在其余可用指令中');
    assert.equal(await taskDetail.locator('.advice-cat-item[data-advice-item-key="antigravity:skill:global:beta-clean"]').count(), 0, '通用未常用指令默认收在其余可用指令中');

    // 2. Searching directly finds items across collapsed groups without manually expanding
    await taskDetail.locator('#advice-catalog-global-filter').fill('beta');
    const searchedBeta = taskDetail.locator('#advice-catalog-global-list .advice-cat-item[data-advice-item-key="antigravity:skill:global:beta-clean"]');
    await searchedBeta.waitFor({ state: 'visible', timeout: 3000 });
    await taskDetail.locator('#advice-catalog-global-filter').fill('');

    // 3. Expanding remaining commands surfaces builtin + global items; pausing moves item cleanly to 「已暂停推荐」 and persists shelvedKeys
    await taskDetail.locator('[data-action="toggle-advice-more-commands"]').click();
    const betaCard = taskDetail.locator('[data-advice-section="global"] .advice-cat-item[data-advice-item-key="antigravity:skill:global:beta-clean"]');
    await betaCard.waitFor({ state: 'visible', timeout: 3000 });
    await betaCard.locator('[data-action="toggle-advice-item-shelve"]').click();

    const pausedSec = taskDetail.locator('[data-advice-section="paused-commands"]');
    await pausedSec.waitFor({ state: 'visible', timeout: 3000 });
    await pausedSec.locator('.advice-cat-item[data-advice-item-key="antigravity:skill:global:beta-clean"]').waitFor({ state: 'visible', timeout: 3000 });

    await win.waitForTimeout(300);
    const savedState = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const savedCfg = savedState.tasks[0].aiConfig;
    assert.ok(Array.isArray(savedCfg.shelvedKeys) && savedCfg.shelvedKeys.includes('antigravity:skill:global:beta-clean'));

    // 4. Restoring brings beta-clean back and clears shelvedKeys
    await pausedSec.locator('.advice-cat-item[data-advice-item-key="antigravity:skill:global:beta-clean"] [data-action="toggle-advice-item-shelve"]').click();
    await pausedSec.waitFor({ state: 'hidden', timeout: 3000 });

    assert.deepEqual(errors, []);
  });

  it('IT-122: Writing Advisor settings isolates global bar above tool tabs, surfaces key actions, and localizes global skill copy', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it122-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const projDir = path.join(tmpHome, 'proj-122');
    const agyGlobalSkills = path.join(tmpHome, '.gemini', 'antigravity', 'skills');
    const claudeGlobalCmds = path.join(tmpHome, '.claude', 'commands');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(projDir, { recursive: true });
    fs.mkdirSync(agyGlobalSkills, { recursive: true });
    fs.mkdirSync(claudeGlobalCmds, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_122',
      tasks: [
        {
          id: 'task_122',
          title: '写作助手层级与大白话验证',
          firstPrompt: '测试',
          projectPath: projDir,
          projectLinks: [{ id: 'p1', title: '主工程', path: projDir }],
          aiConfig: {
            shelvedKeys: ['antigravity:skill:global:cookie-debugging'],
            snapshot: {
              scannedAt: now,
              scannedPaths: [projDir],
              dirDetections: [],
              tools: [
                { tool: 'antigravity', label: 'Antigravity (agy)', detected: true, ruleCount: 0, skillCount: 3, shelvedCount: 0 },
                { tool: 'claude', label: 'Claude Code', detected: true, ruleCount: 0, skillCount: 1, shelvedCount: 0 }
              ],
              rules: [],
              skills: [
                {
                  key: 'antigravity:skill:global:chrome-devtools',
                  tool: 'antigravity',
                  toolLabel: 'Antigravity (agy)',
                  scope: 'global',
                  name: 'chrome-devtools',
                  description: 'Uses Chrome DevTools via MCP for browser automation.',
                  triggerHint: '/chrome-devtools',
                  slashCommand: '/chrome-devtools',
                  filePath: path.join(agyGlobalSkills, 'chrome-devtools', 'SKILL.md'),
                  sourcePath: agyGlobalSkills,
                  kind: 'skill',
                  status: 'active'
                },
                {
                  key: 'antigravity:skill:global:a11y-debugging',
                  tool: 'antigravity',
                  toolLabel: 'Antigravity (agy)',
                  scope: 'global',
                  name: 'a11y-debugging',
                  description: '',
                  triggerHint: '/a11y-debugging',
                  slashCommand: '/a11y-debugging',
                  filePath: path.join(agyGlobalSkills, 'a11y-debugging', 'SKILL.md'),
                  sourcePath: agyGlobalSkills,
                  kind: 'skill',
                  status: 'active'
                },
                {
                  key: 'antigravity:skill:global:cookie-debugging',
                  tool: 'antigravity',
                  toolLabel: 'Antigravity (agy)',
                  scope: 'global',
                  name: 'cookie-debugging',
                  description: 'Inspecting cookies and session state.',
                  triggerHint: '/cookie-debugging',
                  slashCommand: '/cookie-debugging',
                  filePath: path.join(agyGlobalSkills, 'cookie-debugging', 'SKILL.md'),
                  sourcePath: agyGlobalSkills,
                  kind: 'skill',
                  status: 'active'
                },
                {
                  key: 'claude:cmd:global:review-pr',
                  tool: 'claude',
                  toolLabel: 'Claude Code',
                  scope: 'global',
                  name: 'review-pr',
                  description: '代码审查指令',
                  triggerHint: '/review-pr',
                  slashCommand: '/review-pr',
                  filePath: path.join(claudeGlobalCmds, 'review-pr.md'),
                  sourcePath: claudeGlobalCmds,
                  kind: 'command',
                  status: 'active'
                }
              ],
              artifacts: [],
              projectHighlights: []
            }
          },
          dialogs: [{ id: 'dlg_122', title: '主对话', kind: 'dialog', aiTool: 'Antigravity', sessionId: 'sid-122' }],
          nodes: [
            {
              id: 'n122_1',
              title: '检查设置页',
              promptText: '测试设置页排版',
              status: 'todo',
              dialogId: 'dlg_122',
              sessionId: 'sid-122',
              parentId: '',
              growthKind: 'main',
              updatedAt: now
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
    await win.setViewportSize({ width: 820, height: 780 });
    await waitForPlannerReady(win);

    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'taskDetail frame should exist');
    await taskDetail.locator('[data-action="select-td-view"][data-td-target="commands"]').click();
    await taskDetail.locator('#td-advice-panel[data-advice-catalog-settings="1"]').waitFor({ state: 'visible', timeout: 5000 });

    // 1. Clean single-row toolbar (no hidden 「更多选项」 drawer), expands remaining commands cleanly
    assert.equal(await taskDetail.locator('.advice-more-options').count(), 0, '不再展示多余的「更多选项」抽屉');
    await taskDetail.locator('[data-action="rescan-task-ai-config"]').waitFor({ state: 'visible', timeout: 3000 });
    await taskDetail.locator('[data-action="toggle-advice-more-commands"]').click();
    await taskDetail.locator('#advice-catalog-global-list .advice-cat-item[data-advice-item-key="antigravity:skill:global:chrome-devtools"]').waitFor({ state: 'visible', timeout: 3000 });
    const layoutMetrics = await taskDetail.evaluate(() => {
      const shelveBtn = document.querySelector('.advice-cat-item [data-action="toggle-advice-item-shelve"]');
      const quickBtn = document.querySelector('.advice-cat-item .advice-quick-btn:not(.active)');
      const sceneBtn = document.querySelector('.advice-cat-item [data-action="edit-advice-usage-rule"]');
      return {
        toolTabCount: document.querySelectorAll('.advice-tool-tab').length,
        engineSelectCount: document.querySelectorAll('#td-advice-engine-select').length,
        shelveOpacity: shelveBtn ? parseFloat(getComputedStyle(shelveBtn).opacity) : 0,
        quickOpacity: quickBtn ? parseFloat(getComputedStyle(quickBtn).opacity) : 0,
        sceneOpacity: sceneBtn ? parseFloat(getComputedStyle(sceneBtn).opacity) : 0
      };
    });
    const adviceHeaderText = await taskDetail.locator('#td-advice-panel').innerText();
    assert.ok(!adviceHeaderText.includes('分析把关助手') && adviceHeaderText.includes('刷新指令列表') && !adviceHeaderText.includes('常用模板'), `写作助手快捷指令区文案应统一清晰，实得：${adviceHeaderText}`);
    assert.equal(layoutMetrics.toolTabCount, 0, '不再展示多客户端工具切换标签');
    assert.equal(layoutMetrics.engineSelectCount, 0, '不再展示内置 AI 引擎切换下拉框');
    assert.ok(layoutMetrics.shelveOpacity >= 0.65, 'pause recommendation action must remain visibly clickable without hover');
    assert.ok(layoutMetrics.quickOpacity >= 0.65, 'set quick button must not look washed-out/disabled');
    assert.ok(layoutMetrics.sceneOpacity >= 0.7, 'edit usage scene button must remain visible without hover');

    // 2. Friendly Chinese titles & descriptions appear without MCP/English jargon
    const chromeRowText = await taskDetail.locator('.advice-cat-item[data-advice-item-key="antigravity:skill:global:chrome-devtools"]').innerText();
    assert.ok(chromeRowText.includes('浏览器实测排查'), 'chrome-devtools should show friendly Chinese title');
    assert.ok(!chromeRowText.includes('MCP'), 'chrome-devtools description should avoid MCP jargon');

    const a11yRowText = await taskDetail.locator('.advice-cat-item[data-advice-item-key="antigravity:skill:global:a11y-debugging"]').innerText();
    assert.ok(a11yRowText.includes('界面易用性体检'), 'a11y-debugging should show friendly Chinese title and fallback desc');

    // 3. Scene editor uses unified "保存条件" primary button & exposes AI 帮写条件 inline
    await taskDetail.locator('.advice-cat-item[data-advice-item-key="antigravity:skill:global:chrome-devtools"] [data-action="edit-advice-usage-rule"]').click();
    const saveBtnText = await taskDetail.locator('[data-action="save-advice-usage-rule"]').innerText();
    assert.ok(saveBtnText.includes('保存条件'), 'save button should use unified 条件 wording');
    await taskDetail.locator('.advice-rule-actions [data-action="study-advice-usage-rule"]').waitFor({ state: 'visible', timeout: 3000 });
    const descLineClamp = await taskDetail.locator('.advice-item-desc').first().evaluate((el) => getComputedStyle(el).webkitLineClamp);
    assert.equal(descLineClamp, '2', 'item descriptions must clamp to max 2 lines');

    assert.deepEqual(errors, []);
  });

  it('IT-123: syncs native log attachments (inline base64 & media paths) for both missing turns and existing turns missing attachments', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-sync-att-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const shot1 = path.join(tmpHome, 'existing-local-shot.png');
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    fs.writeFileSync(shot1, tinyPng);
    const inlineB64 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjAwAAQcBAQAB/0cAAAAASUVORK5CYII=',
      'base64'
    ).toString('base64');

    const logPath = path.join(tmpHome, 'claude-att-sync.jsonl');
    const logLines = [
      // Turn 1: already in planner without attachment, log has standalone file path + [Image #1] base64
      JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [
            { type: 'text', text: '排查左栏点击没反应的问题[Image #1]' },
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: inlineB64 } }
          ]
        }
      }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '已定位事件绑定问题。' }] } }),
      // Turn 2: already in planner AND already has matching image on disk -> must stay read-only existing
      JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [
            { type: 'text', text: '确认修好之后把样式间距再调一下' },
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: tinyPng.toString('base64') } }
          ]
        }
      }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '间距已调整。' }] } }),
      // Turn 3: missing image-only turn with base64 image
      JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [
            { type: 'text', text: '[Image #1]' },
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: inlineB64 } }
          ]
        }
      })
    ].join('\n');
    fs.writeFileSync(logPath, logLines, 'utf8');

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_sync_att',
      tasks: [
        {
          id: 'task_sync_att',
          title: '附件补录验证主题',
          rootSessionId: 'root_att',
          firstPrompt: '排查左栏点击没反应的问题',
          dialogs: [
            {
              id: 'dlg_sync_att',
              title: 'Claude 实操',
              kind: 'dialog',
              sessionId: 'claude-att-001',
              aiTool: 'Claude Code',
              logFilePath: logPath
            }
          ],
          nodes: [
            {
              id: 'n_att_1',
              title: '排查左栏点击没反应的问题',
              growthKind: 'main',
              status: 'done',
              promptText: '排查左栏点击没反应的问题',
              isSentLocked: true,
              attachments: [],
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_sync_att',
              dialogMode: 'inherit',
              sessionId: 'claude-att-001',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: now - 2000
            },
            {
              id: 'n_att_2',
              title: '确认修好之后把样式间距再调一下',
              growthKind: 'bundle',
              status: 'done',
              promptText: '确认修好之后把样式间距再调一下',
              isSentLocked: true,
              attachments: [
                { id: 'att_existing_1', name: 'existing-local-shot.png', path: shot1, kind: 'image', scope: 'prompt', createdAt: now - 1500 }
              ],
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_sync_att',
              dialogMode: 'inherit',
              sessionId: 'claude-att-001',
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

    await sidebar.locator('.session-head[data-group-key="dlg_sync_att"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();

    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row').count(), 3);
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="sync-att"]').count(), 1, 'turn 1 must appear as checkable attachment-backfill row');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="sync-att"] .sync-prompt-cb').isChecked(), true);
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"]').count(), 1, 'turn 2 already has matching image and must stay read-only');
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="existing"] input[type="checkbox"]').count(), 0);
    assert.equal(await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"]').count(), 1, 'image-only turn 3 must be detected as missing');
    const addRowText = await win.locator('#sync-prompts-list .sync-prompt-row[data-row-kind="add"]').innerText();
    assert.ok(addRowText.includes('📎 1 个附件'), `expected attachment badge on missing row, got: ${addRowText}`);

    await win.locator('#sync-prompts-ok').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const nodes = disk.tasks[0].nodes;
    assert.equal(nodes.length, 3);
    assert.equal(nodes[0].id, 'n_att_1');
    assert.equal(nodes[0].attachments?.length, 1, 'turn 1 must receive backfilled inline attachment');
    assert.equal(nodes[0].attachments?.[0].kind, 'image');
    assert.ok(fs.existsSync(nodes[0].attachments?.[0].path), 'materialized inline image must exist on disk');
    assert.ok(nodes[0].attachments?.[0].path.startsWith(path.join(plannerDir, 'attachments')), 'inline image must be saved under isolated attachments dir');
    assert.equal(nodes[1].id, 'n_att_2');
    assert.equal(nodes[1].attachments?.length, 1, 'turn 2 must keep its single original attachment');
    assert.equal(nodes[2].promptText, '（附带参考附件）');
    assert.equal(nodes[2].attachments?.length, 1);
    assert.equal(nodes[2].attachments?.[0].path, nodes[0].attachments?.[0].path, 'identical inline image sha1 must deduplicate on disk');

    // Re-run sync immediately -> everything aligns (no modal opens, idempotent toast)
    await sidebar.locator('.session-head[data-group-key="dlg_sync_att"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').click();
    await win.waitForTimeout(300);
    assert.equal(await win.locator('#modal-sync-prompts').isVisible(), false, 'fully aligned prompt + attachment state must not reopen modal');

    assert.deepEqual(errors, []);
  });

  it('IT-136: left sidebar displays 未分段 and 待补录 indicators with 1-click batch selection and post-outline clearing', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it136-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const claudeProjDir = path.join(tmpHome, '.claude', 'projects', '-tmp-demo-it136');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(claudeProjDir, { recursive: true });

    const sidUnsec = '13600001-1111-4111-8111-111111111111';
    const sidUnsync = '13600002-2222-4222-8222-222222222222';
    const sidSingleOrg = '13600003-3333-4333-8333-333333333333';
    const sidOneStep = '13600004-4444-4444-8444-444444444444';
    const sidArchived = '13600005-5555-4555-8555-555555555555';

    const logUnsec = path.join(claudeProjDir, `${sidUnsec}.jsonl`);
    const logUnsync = path.join(claudeProjDir, `${sidUnsync}.jsonl`);
    const logArchived = path.join(claudeProjDir, `${sidArchived}.jsonl`);

    fs.writeFileSync(
      logUnsec,
      [
        JSON.stringify({ type: 'user', sessionId: sidUnsec, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:00:00Z', message: { role: 'user', content: '步骤一：搭建基础结构' } }),
        JSON.stringify({ type: 'assistant', sessionId: sidUnsec, timestamp: '2026-12-12T08:00:05Z', message: { role: 'assistant', content: '已搭建。' } }),
        JSON.stringify({ type: 'user', sessionId: sidUnsec, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:01:00Z', message: { role: 'user', content: '步骤二：完善样式细节' } }),
        JSON.stringify({ type: 'assistant', sessionId: sidUnsec, timestamp: '2026-12-12T08:01:05Z', message: { role: 'assistant', content: '已完善。' } }),
        JSON.stringify({ type: 'user', sessionId: sidUnsec, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:02:00Z', message: { role: 'user', content: '步骤三：补齐边界校验' } }),
        JSON.stringify({ type: 'assistant', sessionId: sidUnsec, timestamp: '2026-12-12T08:02:05Z', message: { role: 'assistant', content: '已补齐。' } }),
        JSON.stringify({ type: 'user', sessionId: sidUnsec, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:03:00Z', message: { role: 'user', content: '步骤四：验证状态同步' } }),
        JSON.stringify({ type: 'assistant', sessionId: sidUnsec, timestamp: '2026-12-12T08:03:05Z', message: { role: 'assistant', content: '已验证。' } })
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      logUnsync,
      [
        JSON.stringify({ type: 'user', sessionId: sidUnsync, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:05:00Z', message: { role: 'user', content: '补录会话首轮需求' } }),
        JSON.stringify({ type: 'assistant', sessionId: sidUnsync, timestamp: '2026-12-12T08:05:05Z', message: { role: 'assistant', content: '已完成首轮。' } }),
        JSON.stringify({ type: 'user', sessionId: sidUnsync, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:05:30Z', message: { role: 'user', content: '补录会话第二轮需求' } }),
        JSON.stringify({ type: 'user', sessionId: sidUnsync, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T08:06:00Z', message: { role: 'user', content: '补录会话遗漏的第三轮需求' } }),
        JSON.stringify({ type: 'assistant', sessionId: sidUnsync, timestamp: '2026-12-12T08:06:05Z', message: { role: 'assistant', content: '已完成三轮。' } })
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      logArchived,
      [
        JSON.stringify({ type: 'user', sessionId: sidArchived, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T07:00:00Z', message: { role: 'user', content: '归档会话轮次一' } }),
        JSON.stringify({ type: 'user', sessionId: sidArchived, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T07:01:00Z', message: { role: 'user', content: '归档会话轮次二' } }),
        JSON.stringify({ type: 'user', sessionId: sidArchived, cwd: '/tmp/demo-it136', timestamp: '2026-12-12T07:02:00Z', message: { role: 'user', content: '归档会话漏掉的第三轮' } })
      ].join('\n'),
      'utf8'
    );

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_136',
      tasks: [
        {
          id: 'task_136',
          title: '未分段与待补录测试主题',
          projectPath: '/tmp/demo-it136',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_unsec', title: '四步待整理会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidUnsec, logFilePath: logUnsec },
            { id: 'dlg_unsync', title: '待补录会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidUnsync, logFilePath: logUnsync },
            {
              id: 'dlg_single_org',
              title: '已整理单主题会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: sidSingleOrg,
              outlineAppliedAt: now - 5000,
              outlineNodeCount: 4
            },
            { id: 'dlg_1step', title: '两轮小对话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidOneStep },
            { id: 'dlg_archived', title: '已归档历史会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: sidArchived, logFilePath: logArchived, archived: true }
          ],
          nodes: [
            { id: 'u_1', title: '搭建基础结构', promptText: '步骤一：搭建基础结构', status: 'done', dialogId: 'dlg_unsec', sessionId: sidUnsec, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'u_2', title: '完善样式细节', promptText: '步骤二：完善样式细节', status: 'todo', dialogId: 'dlg_unsec', sessionId: sidUnsec, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'u_3', title: '补齐边界校验', promptText: '步骤三：补齐边界校验', status: 'todo', dialogId: 'dlg_unsec', sessionId: sidUnsec, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'u_4', title: '验证状态同步', promptText: '步骤四：验证状态同步', status: 'todo', dialogId: 'dlg_unsec', sessionId: sidUnsec, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'y_1', title: '补录会话首轮需求', promptText: '补录会话首轮需求', status: 'done', dialogId: 'dlg_unsync', sessionId: sidUnsync, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'y_2', title: '补录会话第二轮需求', promptText: '补录会话第二轮需求', status: 'done', dialogId: 'dlg_unsync', sessionId: sidUnsync, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 's_1', title: '已整理第一步', promptText: 'p1', status: 'done', dialogId: 'dlg_single_org', sessionId: sidSingleOrg, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 's_2', title: '已整理第二步', promptText: 'p2', status: 'todo', dialogId: 'dlg_single_org', sessionId: sidSingleOrg, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 's_3', title: '已整理第三步', promptText: 'p3', status: 'todo', dialogId: 'dlg_single_org', sessionId: sidSingleOrg, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 's_4', title: '已整理第四步', promptText: 'p4', status: 'todo', dialogId: 'dlg_single_org', sessionId: sidSingleOrg, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'o_1', title: '第一轮小需求', promptText: '单句内容1', status: 'done', dialogId: 'dlg_1step', sessionId: sidOneStep, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'o_2', title: '第二轮小需求', promptText: '单句内容2', status: 'done', dialogId: 'dlg_1step', sessionId: sidOneStep, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'a_1', title: '归档轮次一', promptText: '归档会话轮次一', status: 'done', dialogId: 'dlg_archived', sessionId: sidArchived, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'a_2', title: '归档轮次二', promptText: '归档会话轮次二', status: 'done', dialogId: 'dlg_archived', sessionId: sidArchived, parentId: '', growthKind: 'main', updatedAt: now }
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seed, null, 2), 'utf8');

    // Mock AI outline intentionally returns sections: [] (single-topic) to verify post-apply clears 未分段 via outlineAppliedAt
    const mockOutlineJson = JSON.stringify({
      summary: '四步待整理会话（单主题精简版）',
      sections: [],
      items: [
        { id: 'u_1', title: '搭好基础骨架', outcomeNote: '完成基础结构', parentId: '' },
        { id: 'u_2', title: '打磨样式细节', outcomeNote: '优化样式细节', parentId: '' },
        { id: 'u_3', title: '补齐边界校验', outcomeNote: '补齐校验', parentId: '' },
        { id: 'u_4', title: '验证状态同步', outcomeNote: '验证同步', parentId: '' }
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

    // 1. Verify collapsed preview status: unorganized dialogs of any round count (>=1) show 未整理; dlg_single_org does NOT; dlg_unsync prioritizes 补录 1 over 未整理
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_unsec"] .session-collapsed-preview-status .session-unsectioned-pill').count(), 1);
    assert.equal(await sidebar.locator('.session-head[data-group-key="dlg_unsec"] .session-unsectioned-pill').count(), 0);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_single_org"] .session-unsectioned-pill').count(), 0);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_1step"] .session-collapsed-preview-status .session-unsectioned-pill').count(), 1);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_1step"] .session-collapsed-preview-status .session-unsectioned-pill').innerText(), '未整理');

    // Wait for async liveMeta to illuminate 补录 1 on dlg_unsync (single highest-priority status in collapsed preview) & section header shortcuts
    const unsyncPill = sidebar.locator('.session-group[data-group-key="dlg_unsync"] .session-collapsed-preview-status .session-unsynced-pill');
    await unsyncPill.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await unsyncPill.innerText()).trim(), '待补录 1 轮');
    assert.equal(await sidebar.locator('.session-head[data-group-key="dlg_unsync"] .session-unsynced-pill').count(), 0);

    const headerQuickSyncChip = sidebar.locator('[data-action="one-click-sync-unsynced"]').first();
    const headerUnsecChip = sidebar.locator('[data-action="one-click-organize-unsectioned"], [data-action="quick-batch-unsectioned"]').first();
    await headerQuickSyncChip.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await headerQuickSyncChip.innerText()).includes('1') && (await headerQuickSyncChip.innerText()).includes('一键补录'));
    assert.ok((await headerUnsecChip.innerText()).includes('3') && (await headerUnsecChip.innerText()).includes('整理'));

    // 1b. Clicking 补录 1 directly opens sync modal for that session without expanding the collapsed group
    await unsyncPill.click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#sync-prompts-cancel').click();
    await win.locator('#modal-sync-prompts').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_unsync"].is-collapsed').count(), 1, 'clicking 补录 1 must not expand the group');

    // 2. Verify hovering head never reveals a hover action bar and never hides title width / badges
    const unsecHead = sidebar.locator('.session-head[data-group-key="dlg_unsec"]');
    const headTitleWidthBefore = await unsecHead.evaluate((el) => {
      const t = el.querySelector('.session-id-label, .session-head-sid');
      return t ? t.getBoundingClientRect().width : 0;
    });
    await unsecHead.hover();
    await win.waitForTimeout(180);
    assert.equal(await sidebar.locator('.session-actions').count(), 0, 'Session 卡片不得再出现悬停操作条');
    const headTitleWidthAfter = await unsecHead.evaluate((el) => {
      const t = el.querySelector('.session-id-label, .session-head-sid');
      return t ? t.getBoundingClientRect().width : 0;
    });
    assert.ok(headTitleWidthBefore > 0, '悬停前标题宽度应大于 0');
    assert.ok(Math.abs(headTitleWidthAfter - headTitleWidthBefore) < 0.5, '悬停不得引起标题宽度跳动');
    const hoveredBadgeOpacity = await sidebar
      .locator('.session-group[data-group-key="dlg_unsec"] .session-head .session-rounds-badge')
      .evaluate((el) => Number(getComputedStyle(el).opacity));
    assert.ok(hoveredBadgeOpacity > 0, '悬停时右侧角标必须保持可见');
    const hoveredUnsecOpacity = await sidebar
      .locator('.session-group[data-group-key="dlg_unsec"] .session-collapsed-preview-status .session-unsectioned-pill')
      .evaluate((el) => Number(getComputedStyle(el).opacity));
    assert.ok(hoveredUnsecOpacity > 0, 'secondary-row 未整理 status must remain visible when head is hovered');

    // 3. Enter batch mode via 多选 -> use 选补录 1 filter -> manual confirmation modal -> clears 补录 1
    await sidebar.locator('[data-action="enter-batch-select"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('#batch-filter-unsynced-btn').click();
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_unsync"]').isChecked(), true);
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_unsec"]').isChecked(), false);
    assert.ok((await sidebar.locator('#batch-filter-unsynced-btn').innerText()).includes('选补录 1'));

    await sidebar.locator('[data-action="run-batch-sync"]').click();
    await win.locator('#modal-batch-sync-prompts').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#batch-sync-ok').click();
    await win.locator('#modal-batch-sync-prompts').waitFor({ state: 'hidden', timeout: 5000 });

    // After syncing its 3rd turn, dlg_unsync now has 0 unsynced and 3 nodes -> 补录 clears, expanded 未整理 tip appears
    await sidebar.locator('.session-group[data-group-key="dlg_unsync"] .session-unsynced-pill').waitFor({ state: 'hidden', timeout: 5000 });
    await setSessionCardExpanded(sidebar, 'dlg_unsync', true);
    const unsecTipAfterSync = sidebar.locator('.session-group[data-group-key="dlg_unsync"] .session-expanded-tip.is-unsectioned');
    await unsecTipAfterSync.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await unsecTipAfterSync.innerText()).trim(), '共 3 轮未整理 · Session 整理');
    await headerUnsecChip.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await headerUnsecChip.innerText()).includes('3') && (await headerUnsecChip.innerText()).includes('整理'));

    // 4. Enter batch mode -> 选未整理 3, narrow to dlg_unsec, run Session 整理 (sections: []) and apply -> 未整理 clears via outlineAppliedAt
    await sidebar.locator('[data-action="enter-batch-select"]').click();
    await sidebar.locator('.batch-topbar').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('#batch-filter-unsectioned-btn').click();
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_unsec"]').isChecked(), true);
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_unsync"]').isChecked(), true);
    assert.equal(await sidebar.locator('.session-batch-cb[data-group-key="dlg_1step"]').isChecked(), true);
    await sidebar.locator('.session-batch-cb[data-group-key="dlg_unsync"]').uncheck();
    await sidebar.locator('.session-batch-cb[data-group-key="dlg_1step"]').uncheck();
    await sidebar.locator('[data-action="run-batch-outline"]').click();

    const readyPill = sidebar.locator('.session-head[data-group-key="dlg_unsec"] .session-outline-pill.is-ready');
    await readyPill.waitFor({ state: 'visible', timeout: 5000 });
    await readyPill.click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await readyPill.waitFor({ state: 'hidden', timeout: 5000 });

    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_unsec"] .session-unsectioned-pill').count(), 0, 'applying single-topic outline must clear 未整理');
    assert.ok((await headerUnsecChip.innerText()).includes('2') && (await headerUnsecChip.innerText()).includes('整理'));

    // 5. Switch to 已归档 tab: shows archived unsynced/unorganized and supports one-click sync keeping archived
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    const archUnsyncPill = sidebar.locator('.session-group[data-group-key="dlg_archived"] .session-collapsed-preview-status .session-unsynced-pill');
    await archUnsyncPill.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal((await archUnsyncPill.innerText()).trim(), '待补录 1 轮');

    const archQuickSync = sidebar.locator('#archived-meta-actions [data-action="one-click-sync-archived-unsynced"]');
    await archQuickSync.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal((await archQuickSync.innerText()).trim(), '一键补录 1');
    await archQuickSync.click();
    assert.equal(await sidebar.locator('.batch-topbar').count(), 0, '一键补录不应进入多选模式');
    assert.equal(await win.locator('#modal-batch-sync-prompts').isVisible(), false, '一键补录不应弹出批量确认清单');
    await archUnsyncPill.waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await sidebar.locator('.archived-list .session-group[data-group-key="dlg_archived"].is-archived').count(), 1, '一键补录后已归档对话必须保持归档');
    if (await sidebar.locator('.session-group[data-group-key="dlg_archived"].is-collapsed').count()) {
      await sidebar.locator('.session-group[data-group-key="dlg_archived"] .session-collapsed-preview-status .session-unsectioned-pill').waitFor({ state: 'visible', timeout: 3000 });
    } else {
      await sidebar.locator('.session-group[data-group-key="dlg_archived"] .session-expanded-tip.is-unsectioned').waitFor({ state: 'visible', timeout: 3000 });
    }

    assert.deepEqual(errors, []);
  });

  it('IT-152: 上下文健康度水位驱动左栏徽章、右栏轻引导条与一键改新开', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it152-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const sidLight = 'ctxlight-0000-4000-8000-000000000001';
    const sidHeavy = 'ctxheavy-0000-4000-8000-000000000002';
    const sidWarmCooled = 'ctxwarmc-0000-4000-8000-000000000003';
    const sidWarmFresh = 'ctxwarmf-0000-4000-8000-000000000004';

    const writeTranscript = (
      sid: string,
      records: Array<Record<string, unknown>>,
      mtimeMs?: number
    ): string => {
      const logDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs');
      fs.mkdirSync(logDir, { recursive: true });
      const filePath = path.join(logDir, 'transcript.jsonl');
      fs.writeFileSync(filePath, records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
      if (mtimeMs !== undefined) {
        const sec = mtimeMs / 1000;
        fs.utimesSync(filePath, sec, sec);
      }
      return filePath;
    };

    const lightLog = writeTranscript(sidLight, [
      { step_index: 1, type: 'USER_INPUT', content: '轻量对话第一轮' },
      { step_index: 4, type: 'PLANNER_RESPONSE', content: '轻量回复', input_tokens: 12000, cache_read_tokens: 8000 }
    ]);
    const heavyLog = writeTranscript(sidHeavy, [
      { step_index: 1, type: 'USER_INPUT', content: '重负荷对话第一轮' },
      { step_index: 265, type: 'PLANNER_RESPONSE', content: '已经跑了很多步', input_tokens: 50000, cache_read_tokens: 66000 }
    ]);
    const warmCooledLog = writeTranscript(
      sidWarmCooled,
      [
        { step_index: 1, type: 'USER_INPUT', content: '偏重且已静置的对话' },
        { step_index: 40, type: 'PLANNER_RESPONSE', content: '偏重回复', input_tokens: 30000, cache_read_tokens: 38000 }
      ],
      Date.now() - 20 * 60 * 1000
    );
    const warmFreshLog = writeTranscript(sidWarmFresh, [
      { step_index: 1, type: 'USER_INPUT', content: '偏重但刚聊完的对话' },
      { step_index: 40, type: 'PLANNER_RESPONSE', content: '偏重回复', input_tokens: 30000, cache_read_tokens: 38000 }
    ]);

    const refImgPath = path.join(tmpHome, 'it152-ref.png');
    fs.writeFileSync(
      refImgPath,
      Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', 'base64')
    );

    const makeNode = (id: string, dialogId: string, text: string, extra: Record<string, unknown> = {}) => ({
      id,
      title: text,
      promptText: text,
      status: 'draft',
      dialogMode: 'inherit',
      sessionId: '',
      dialogId,
      parentId: '',
      growthKind: 'main',
      updatedAt: Date.now() - 5000,
      ...extra
    });

    const seeded = {
      version: 2,
      activeTaskId: 'task_it152',
      tasks: [
        {
          id: 'task_it152',
          title: '上下文健康度验收主题',
          firstPrompt: '验收上下文水位',
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_ctx_light', title: '', sessionId: sidLight, aiTool: 'Antigravity', logFilePath: lightLog, isNew: false, kind: 'dialog' },
            { id: 'dlg_ctx_heavy', title: '', sessionId: sidHeavy, aiTool: 'Antigravity', logFilePath: heavyLog, isNew: false, kind: 'dialog' },
            { id: 'dlg_ctx_warmc', title: '', sessionId: sidWarmCooled, aiTool: 'Antigravity', logFilePath: warmCooledLog, isNew: false, kind: 'dialog' },
            { id: 'dlg_ctx_warmf', title: '', sessionId: sidWarmFresh, aiTool: 'Antigravity', logFilePath: warmFreshLog, isNew: false, kind: 'dialog' },
            { id: 'dlg_ctx_nolog', title: '', sessionId: 'ctxnolog-0000-4000-8000-000000000005', aiTool: 'Antigravity', isNew: false, kind: 'dialog' }
          ],
          nodes: [
            makeNode('n_ctx_light', 'dlg_ctx_light', '清爽对话里的草稿需求'),
            makeNode('n_ctx_heavy', 'dlg_ctx_heavy', '重负荷对话里的待发草稿'),
            makeNode('n_ctx_heavy_split', 'dlg_ctx_heavy', '要搬去新 Session 的草稿', {
              attachments: [{ id: 'att_it152', name: '参考图.png', path: refImgPath, kind: 'image', scope: 'prompt', createdAt: 1 }]
            }),
            makeNode('n_ctx_warmc', 'dlg_ctx_warmc', '偏重冷却对话里的草稿'),
            makeNode('n_ctx_warmf', 'dlg_ctx_warmf', '偏重刚活跃对话里的草稿'),
            makeNode('n_ctx_nolog', 'dlg_ctx_nolog', '没有本地日志的草稿需求')
          ]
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
    let detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar, 'sidebar iframe should be mounted');
    assert.ok(detail, 'detail iframe should be mounted');

    const badge = (groupKey: string) =>
      sidebar.locator('.session-head[data-group-key="' + groupKey + '"] .session-rounds-badge');

    // 1. 左栏：有日志 token 时直接展示体量（light 安静灰、warm/heavy 带行动标签），无日志才退回 X 轮
    await sidebar.waitForFunction(() => {
      const el = document.querySelector('.session-head[data-group-key="dlg_ctx_heavy"] .session-rounds-badge');
      return Boolean(el && (el.textContent || '').includes('116K'));
    }, undefined, { timeout: 10000 });
    assert.equal((await badge('dlg_ctx_light').innerText()).trim(), '20K');
    assert.ok((await badge('dlg_ctx_light').getAttribute('class') || '').includes('is-load-light'));
    assert.equal((await badge('dlg_ctx_heavy').innerText()).trim(), '116K');
    assert.ok((await badge('dlg_ctx_heavy').getAttribute('class') || '').includes('is-load-heavy'));
    const heavyTip = await badge('dlg_ctx_heavy').getAttribute('title') || '';
    assert.ok(heavyTip.includes('共 2 轮对话'), `heavy tooltip should keep recorded turns, got: ${heavyTip}`);
    assert.ok(heavyTip.includes('当前约 116K'), `heavy tooltip should expose body size, got: ${heavyTip}`);
    assert.ok(heavyTip.includes('累计 265 步'), `heavy tooltip should expose steps, got: ${heavyTip}`);
    assert.ok(heavyTip.includes('已经很重'));
    assert.ok(heavyTip.includes('改用新对话'));
    assert.ok(!heavyTip.includes('/compact') && !heavyTip.includes('缓存') && !heavyTip.includes('TTL'), `heavy tooltip must avoid jargon, got: ${heavyTip}`);
    assert.equal((await badge('dlg_ctx_warmc').innerText()).trim(), '68K');
    assert.ok((await badge('dlg_ctx_warmc').getAttribute('class') || '').includes('is-load-warm'));
    const warmTip = await badge('dlg_ctx_warmc').getAttribute('title') || '';
    assert.ok(warmTip.includes('当前约 68K'));
    assert.ok(warmTip.includes('累计 40 步'));
    assert.ok(warmTip.includes('已偏重'));
    assert.ok(warmTip.includes('新对话'));
    assert.ok(!warmTip.includes('/compact') && !warmTip.includes('缓存') && !warmTip.includes('TTL'), `warm tooltip must avoid jargon, got: ${warmTip}`);
    assert.equal((await badge('dlg_ctx_nolog').innerText()).trim(), '1 轮', 'session without local log must fall back to rounds');

    // 2. 点击重负荷对话的一轮记录：展示干净的只读原话 + 备注抽屉（无草稿写作引导条）
    await setSessionCardExpanded(sidebar, 'dlg_ctx_heavy', true);
    await openNodeDetail(win, sidebar, 'n_ctx_heavy');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#context-health-guide').count(), 0, 'Session turn archive should stay clean without draft split banner');

    // 3. Session 总览页：主文案直接明示体量与累计步数，tooltip 保留完整大白话说明
    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await closeInspector(win, sidebar);
    }
    await openSessionOverview(win, sidebar, 'dlg_ctx_heavy');
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(350);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    await dlgFrame.waitForFunction(() => {
      const el = document.querySelector('#dlg-client-live-strip .dlg-live-pill.is-context-heavy');
      return Boolean(el && (el.textContent || '').includes('116K'));
    }, undefined, { timeout: 8000 });
    const overviewPill = dlgFrame.locator('#dlg-client-live-strip .dlg-live-pill.is-context-heavy');
    assert.equal((await overviewPill.innerText()).trim(), '约 116K · 累计 265 步 · 已过重（建议换新）');
    const overviewTip = (await overviewPill.getAttribute('title')) || '';
    assert.ok(overviewTip.includes('当前对话约 116K'), `overview title should keep precise memory size, got: ${overviewTip}`);
    assert.ok(overviewTip.includes('累计执行 265 步'), `overview title should keep backend steps, got: ${overviewTip}`);
    assert.ok(overviewTip.includes('已经过重'));
    assert.ok(!overviewTip.includes('缓存') && !overviewTip.includes('TTL') && !overviewTip.includes('/compact'), `overview title must avoid jargon, got: ${overviewTip}`);

    assert.deepEqual(errors, []);
  });
});
