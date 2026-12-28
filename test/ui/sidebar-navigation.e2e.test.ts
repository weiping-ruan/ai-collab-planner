import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  cleanupE2eResources,
  clickSessionContextAction,
  closeInspector,
  firstPlannerWindow,
  launchPlannerApp,
  openNodeDetail,
  openSessionOverview,
  setSessionCardExpanded,
  tempDirs,
  waitForPlannerReady,
  waitForSidebarLayoutSettled,
  waitForTabViewActive,
} from './e2eHelpers';

afterEach(cleanupE2eResources);

describe('Electron 桌面端左栏导航、主题任务与会话列表 E2E 测试', () => {
  it('支持浏览器式前进后退导航、点击当前标签在左栏定位及移除顶端转回项目按钮', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-nav-'));
    tempDirs.push(tmpHome);

    const app = await launchPlannerApp(tmpHome);
    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);
      if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
        await win.locator('#btn-close-inspector').click();
        await win.waitForFunction(() => Boolean(document.getElementById('workbench')?.classList.contains('is-wide-sessions')), undefined, { timeout: 5000 });
      }
    const isWindowVisibleInSilentTest = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((w) => w.isVisible())
    );
    assert.equal(isWindowVisibleInSilentTest, false, 'E2E test BrowserWindow must stay hidden (show: false)');
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar iframe should exist');
    await sidebar.locator('.board-filter-bar').waitFor({ state: 'visible', timeout: 10000 });
    const closeInspectorIfOpen = async () => {
      const opened = await win.locator('#btn-close-inspector').waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false);
      if (!opened) return;
      await closeInspector(win, sidebar);
    };

    // Create a clean task
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('导航与定位验证');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('导航与定位验证'), undefined, { timeout: 5000 });

    // Create 2 draft nodes in Drafts mode: 导航项 A & 导航项 B
    await win.locator('#btn-mode-drafts').click();
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail iframe should exist');
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 8000 });
    await detail.locator('#doc-prompt-textarea').fill('导航项 A');
    await win.waitForTimeout(260);

    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await detail.waitForFunction(() => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '', undefined, { timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('导航项 B');
    await win.waitForTimeout(260);

    // 1. Verify Back / Forward navigation across detail nodes and taskDetail tab
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);

    await win.waitForFunction(() => !(document.getElementById('btn-nav-back') as HTMLButtonElement)?.disabled, undefined, { timeout: 5000 });
    await win.locator('#btn-nav-back').click();
    await waitForTabViewActive(win, 'detail', 5000);
    await win.waitForFunction(
      () => {
        const fr = document.querySelector('#frame-detail') as HTMLIFrameElement | null;
        return (fr?.contentDocument?.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '导航项 B';
      },
      undefined,
      { timeout: 5000 }
    );

    await win.locator('#btn-nav-back').click();
    await win.waitForFunction(
      () => {
        const fr = document.querySelector('#frame-detail') as HTMLIFrameElement | null;
        return (fr?.contentDocument?.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '导航项 A';
      },
      undefined,
      { timeout: 5000 }
    );

    await win.waitForFunction(() => !(document.getElementById('btn-nav-forward') as HTMLButtonElement)?.disabled, undefined, { timeout: 5000 });
    await win.locator('#btn-nav-forward').click();
    await win.waitForFunction(
      () => {
        const fr = document.querySelector('#frame-detail') as HTMLIFrameElement | null;
        return (fr?.contentDocument?.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '导航项 B';
      },
      undefined,
      { timeout: 5000 }
    );

    // 2. 单视图收口：不再展示多标签栏、新建空白标签页、固定标签或分屏对照入口
    assert.equal(await win.locator('.tab-bar, .pane-header-col').count(), 0, '多标签栏与分栏头应已下线');
    assert.equal(await win.locator('#btn-new-tab, #btn-split-pane').count(), 0, '新建空白标签页与分屏按钮应已下线');
    await sidebar.locator('.step-row', { hasText: '导航项 B' }).click();
    await sidebar.locator('.step-row.selected', { hasText: '导航项 B' }).waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-prompt-textarea').inputValue(), '导航项 B', '单视图下点左栏条目应直接切换当前编辑内容');

    // 3. Confirm dual-mode isolation toggle & move-tech-to-project button are completely removed
    assert.equal(await win.locator('#btn-focus-mode').count(), 0, 'dual-mode toggle pill should be removed');
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('统一工作区验证');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('统一工作区验证'), undefined, { timeout: 5000 });
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('.doc-top-quiet .crumb-right [data-action="move-tech-to-project"]').count(), 0, 'top header should not render move-tech-to-project button');

    assert.deepEqual(errors, []);
  });

  it('支持 Session 标题行精简补全入口与统一待办池，并确认已下线入口彻底清除', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-electron-e2e-feedback-'));
    tempDirs.push(tmpHome);

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await waitForPlannerReady(win);
    const isWindowVisibleInSilentTest = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((w) => w.isVisible())
    );
    assert.equal(isWindowVisibleInSilentTest, false, 'E2E test BrowserWindow must stay hidden (show: false)');
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar iframe should exist');
    await sidebar.locator('.board-filter-bar').waitFor({ state: 'visible', timeout: 10000 });

    // Create a clean task with a brand-new Session whose AI & SID are unset
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('Session精简闭环验证');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('Session精简闭环验证'), undefined, { timeout: 5000 });

    // New task already creates a blank unconfigured Session card (or can be created via import modal)
    await sidebar.locator('.session-group.is-main').first().waitFor({ state: 'visible', timeout: 5000 });
    const sessionGroup = sidebar.locator('.session-group.is-main').first();

    // 1. Verify unified missing-info indicator without AI tool picker clutter
    await sessionGroup.locator('.session-missing-pill').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sessionGroup.locator('.session-ai-pill, .session-sid-pill').count(), 0);
    await sessionGroup.locator('.session-missing-pill').click();
    assert.equal(await sessionGroup.locator('.session-ai-chip, #group-ai-input').count(), 0, '精简设置后不再显示 AI 客户端切换芯片或输入框');
    await sessionGroup.locator('#group-sid-input').fill('sess-fb-test-99');
    await sessionGroup.locator('[data-action="commit-group-sid"]').click();
    await win.waitForTimeout(200);
    assert.equal(await sessionGroup.locator('.session-missing-pill').count(), 0, 'missing pill should disappear once SID is filled');
    assert.equal(await sessionGroup.locator('.session-brand-btn').count(), 0, '不再显示可点击切换 AI 工具的品牌图标按钮');

    // Rename this Session via double-click
    await sessionGroup.locator('[data-dbl-group-rename="true"]').dblclick();
    await sessionGroup.locator('#group-title-input').waitFor({ state: 'visible', timeout: 5000 });
    await sessionGroup.locator('#group-title-input').fill('重构鉴权对话');
    await sessionGroup.locator('#group-title-input').press('Enter');
    await sessionGroup.locator('.session-id-label', { hasText: '重构鉴权对话' }).waitFor({ state: 'visible', timeout: 5000 });

    // 2. Verify retired entries (Snippet / 功能模块 / 记反馈 / 配置详情 2) are completely removed
    assert.equal(await win.locator('#btn-topbar-quick-feedback').count(), 0, 'Topbar quick feedback button must be removed');
    assert.equal(await win.locator('#modal-quick-feedback').count(), 0, 'Quick feedback modal must be removed');
    assert.equal(await sidebar.locator('#btn-sidebar-view-module').count(), 0, 'Sidebar module view switch must be removed');
    assert.equal(await sidebar.locator('.session-fb-btn').count(), 0, 'Session header feedback bubble must stay removed');
    assert.equal(await sidebar.locator('.topic-cat-block.is-feedback').count(), 0, 'Todo pool Session-feedback split banner must stay removed');
    await sessionGroup.locator('.session-head').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('#row-context-menu [data-ctx-action="group-open-feedback"]').count(), 0, 'Session context menu must NOT show Session feedback item');
    await sidebar.locator('body').press('Escape');
    await sidebar.locator('#row-context-menu').waitFor({ state: 'hidden', timeout: 5000 });

    // 3. Add a todo directly in unified 待办池 and verify removed detail affordances stay gone
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail iframe should exist');
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#detail-module-btn').count(), 0, 'Detail module picker button must be removed');
    assert.equal(await detail.locator('[data-action="open-snippet-picker"]').count(), 0, 'Detail snippet picker button must be removed');
    await detail.locator('#doc-prompt-textarea').fill('整理本周迭代日志');
    await detail.locator('#doc-prompt-textarea').blur();
    await win.waitForTimeout(260);
    assert.equal(await detail.locator('body.is-feedback-mode').count(), 0, 'regular todo must not use feedback visual theme');

    // 4. Verify disk persistence & absence of legacy taskDetail modules/snippets/Studio controls
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(250);
    const tdFrame = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(tdFrame, 'taskDetail iframe should exist');
    await tdFrame.locator('#td-title-input').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await tdFrame.locator('.td-mode-tab').count(), 0, 'IT-205: obsolete top tabs must be removed');
    assert.equal(await tdFrame.locator('.td-left .td-nav-item').count(), 2, 'IT-205: taskDetail left sidebar must have 2 fixed nav items (基本信息与文件夹 | 快捷指令与最近文件)');
    assert.equal(await tdFrame.locator('[data-subtab="playbook"]').count(), 0, 'Playbook mode tab must stay removed');
    assert.equal(await tdFrame.locator('#td-open-studio-btn').count(), 0, 'Studio launcher button must be removed');
    assert.equal(await tdFrame.locator('#td-modules-card').count(), 0, 'Modules manager card must be removed');

    const stateFile = path.join(tmpHome, '.ai-collab-planner', 'planner-state.json');
    const diskJson = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const savedTask = diskJson.tasks.find((t: { title: string }) => t.title === 'Session精简闭环验证');
    assert.ok(savedTask, 'saved task should exist on disk');
    assert.ok(savedTask.nodes.some((n: { promptText?: string }) => (n.promptText || '').includes('整理本周迭代日志')));
    assert.equal(savedTask.snippets, undefined);
    assert.equal(savedTask.modules, undefined);

    assert.deepEqual(errors, []);
  });

  it('IT-030 + IT-174: sidebar search IME / internal drop 防卡死，且已彻底移除收益评分与旧投票入口（左栏、详情页及右键菜单均无评分与按分排序）', async () => {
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
    // —— 合并自原 IT-174 只读防回归用例（与 IT-030 共享同一次冷启动，断言完整保留）——
    {
    const isWindowVisibleInSilentTest = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((w) => w.isVisible())
    );
    assert.equal(isWindowVisibleInSilentTest, false, 'E2E test BrowserWindow must stay hidden (show: false)');
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar iframe should exist');
    await sidebar.locator('.board-filter-bar').waitFor({ state: 'visible', timeout: 10000 });

    // Confirm old vote UI & dual-mode toggle are both absent
    assert.equal(await sidebar.locator('#dev-vote-rank-toggle-btn, .vote-pill-btn').count(), 0);
    assert.equal(await win.locator('#btn-focus-mode').count(), 0);

    // Create clean project task and verify neither Session nor Todo Pool shows benefit score UI
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('无收益评分验证');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('无收益评分验证'), undefined, { timeout: 5000 });

    await sidebar.locator('.session-group.is-main').first().waitFor({ state: 'visible', timeout: 5000 });
    const sGroup = sidebar.locator('.session-group.is-main').first();
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail iframe should exist');

    await setSessionCardExpanded(sidebar, sGroup, true);
    await sGroup.locator('.step-row').first().click();
    await sGroup.locator('.step-row.selected').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sGroup.locator('.benefit-score-pill, [data-action="sort-group-by-score"], [data-action="sort-section-by-score"]').count(), 0);
    assert.equal(await detail.locator('#detail-score-btn, .benefit-score-pill').count(), 0);

    // Switch to 「写需求」 (empty stage -> click 新建草稿) and verify score pill / sort button / ctx menu are all removed
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await sidebar.locator('.session-group.is-topic').first().waitFor({ state: 'visible', timeout: 5000 });
    const tGroup = sidebar.locator('.session-group.is-topic').first();
    await tGroup.locator('.step-row.selected').first().waitFor({ state: 'visible', timeout: 5000 });
    await detail.waitForFunction(() => (document.body.innerText || '').includes('草稿正文'), undefined, { timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('普通待办验证无评分');
    await tGroup.locator('.step-row').first().locator('.row-title', { hasText: '普通待办验证无评分' }).waitFor({ state: 'visible', timeout: 5000 });

    assert.equal(await tGroup.locator('.benefit-score-pill, [data-action="sort-group-by-score"]').count(), 0);
    assert.equal(await detail.locator('#detail-score-btn, .benefit-score-pill, #benefit-score-popover').count(), 0);

    // Context menu on topic group must not contain group-sort-score
    await tGroup.locator('.session-head').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await sidebar.locator('#row-context-menu [data-ctx-action="group-sort-score"]').count(), 0);

      await win.keyboard.press('Escape');
    }


    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('稳定性回归测试主题');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => {
      const el = document.getElementById('topbar-task-title');
      return Boolean(el && el.textContent && el.textContent.includes('稳定性回归测试主题'));
    }, undefined, { timeout: 5000 });

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames must exist');

    // Create 2 todo items in the topic pool (entering 「写需求」 shows empty stage -> click 新建草稿 opens draft #1 ready to type)
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await sidebar.locator('.session-group.is-topic').first().waitFor({ state: 'visible', timeout: 5000 });
    const tGroup = sidebar.locator('.session-group.is-topic').first();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('第一条：协作搜索测试');
    await tGroup.locator('.step-row').first().locator('.row-title', { hasText: '协作搜索测试' }).waitFor({ state: 'visible', timeout: 5000 });

    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await detail.waitForFunction(() => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '', undefined, { timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('第二条：普通待办条目');
    await tGroup.locator('.step-row').nth(1).locator('.row-title', { hasText: '普通待办条目' }).waitFor({ state: 'visible', timeout: 5000 });

    // 1. Quick Search overlay IME composition must NOT destroy <input> DOM or prematurely filter results
    await sidebar.locator('#sidebar-search-toggle-btn').click();
    await win.locator('#modal-quick-search').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#qs-search-input').waitFor({ state: 'visible', timeout: 5000 });
    const imeCheck = await win.evaluate(() => {
      const inp = document.getElementById('qs-search-input') as HTMLInputElement;
      const listEl = document.getElementById('qs-list');
      (window as unknown as { __searchInpRef?: HTMLInputElement }).__searchInpRef = inp;
      const listHtmlBeforeIme = listEl ? listEl.innerHTML : '';
      inp.focus();
      inp.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      inp.value = 'xiez';
      inp.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'xiez', isComposing: true }));
      const sameDuringIme = document.getElementById('qs-search-input') === (window as unknown as { __searchInpRef?: HTMLInputElement }).__searchInpRef;
      const listUnchangedDuringIme = Boolean(listEl && listEl.innerHTML === listHtmlBeforeIme);
      const resultCountDuringIme = document.querySelectorAll('#qs-list .qs-item').length;
      inp.value = '协作';
      inp.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '协作' }));
      const sameAfterIme = document.getElementById('qs-search-input') === (window as unknown as { __searchInpRef?: HTMLInputElement }).__searchInpRef;
      const hitCountAfterIme = document.querySelectorAll('#qs-list .qs-item').length;
      const firstHitText = document.querySelector('#qs-list .qs-item .qs-item-title')?.textContent || '';
      return { sameDuringIme, listUnchangedDuringIme, resultCountDuringIme, sameAfterIme, hitCountAfterIme, firstHitText };
    });
    assert.equal(imeCheck.sameDuringIme, true, 'search <input> must not be rebuilt during IME composition');
    assert.equal(imeCheck.listUnchangedDuringIme, true, 'search filtering must wait until IME compositionend');
    assert.ok(imeCheck.resultCountDuringIme >= 1, 'open quick search should already show recent items before IME typing');
    assert.equal(imeCheck.sameAfterIme, true, 'search <input> DOM identity must stay intact after compositionend');
    assert.equal(imeCheck.hitCountAfterIme, 1, 'search must match after compositionend');
    assert.ok(imeCheck.firstHitText.includes('协作搜索测试'), `search result should match typed keyword, got ${imeCheck.firstHitText}`);

    await win.keyboard.press('Escape');
    await win.locator('#modal-quick-search').waitFor({ state: 'hidden', timeout: 5000 });
    await tGroup.locator('.step-row').nth(1).waitFor({ state: 'visible', timeout: 5000 });

    // 2. Dragging a sidebar row and dropping INSIDE sidebar (even without dragend firing) must clear parent overlay
    await tGroup.locator('.step-row').first().evaluate((el: HTMLElement) => {
      const dt = new DataTransfer();
      el.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await win.waitForFunction(() => document.body.classList.contains('is-dragging-sidebar-node'), undefined, { timeout: 5000 });

    await tGroup.locator('.step-row').nth(1).evaluate((targetEl: HTMLElement) => {
      const rect = targetEl.getBoundingClientRect();
      const dt = new DataTransfer();
      targetEl.dispatchEvent(new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        clientX: rect.left + 12,
        clientY: rect.bottom - 2,
        dataTransfer: dt
      }));
      // Intentionally do NOT dispatch dragend (simulates Chromium skipping dragend when render() detaches source row)
    });
    await win.waitForFunction(() => !document.body.classList.contains('is-dragging-sidebar-node'), undefined, { timeout: 5000 });

    // Detail editor must remain clickable & editable immediately after sidebar internal drop
    await detail.locator('#doc-prompt-textarea').click();
    await detail.locator('#doc-prompt-textarea').fill('拖拽后详情页依然可正常点击与输入');
    assert.equal(await detail.locator('#doc-prompt-textarea').inputValue(), '拖拽后详情页依然可正常点击与输入');

    // 3. Also verify self-healing pointerdown on stuck .pane-drop-overlay and Escape on shell clear stuck states
    await win.evaluate(() => {
      document.body.classList.add('is-dragging-sidebar-node');
    });
    await win.locator('.pane-slot:not(.hidden) .pane-drop-overlay').first().dispatchEvent('pointerdown');
    await win.waitForFunction(
      () => !document.body.classList.contains('is-dragging-sidebar-node'),
      undefined,
      { timeout: 5000 }
    );

    await win.evaluate(() => {
      document.body.classList.add('is-dragging-sidebar-node', 'is-resizing');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await win.waitForFunction(
      () => !document.body.classList.contains('is-dragging-sidebar-node') && !document.body.classList.contains('is-resizing'),
      undefined,
      { timeout: 5000 }
    );

    assert.deepEqual(errors, []);
  });

  it('IT-035: supports deleting active or archived theme tasks from topbar switcher and taskDetail archive page', async () => {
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

    // 1. Create Task A ("保留主题") and Task B ("行内删除主题") and Task C ("详情页删除主题")
    const createTask = async (title: string) => {
      await win.locator('button[data-cmd="newTask"]').click();
      await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
      await win.locator('#input-field').fill(title);
      await win.locator('#input-ok').click();
      await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
      await win.waitForFunction((t: string) => Boolean(document.getElementById('topbar-task-title')?.textContent?.includes(t)), title, { timeout: 5000 });
    };
    await createTask('保留主题');
    await createTask('行内删除主题');
    await createTask('详情页删除主题');

    // 2. Delete "行内删除主题" directly from topbar #task-ctx-popover row delete button (keeps "详情页删除主题" active!)
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#task-ctx-delete-btn').count(), 1, 'task switcher footer must include delete button');
    await win.locator('#task-ctx-list .task-ctx-item', { hasText: '行内删除主题' }).locator('.task-ctx-item-del').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-danger', { hasText: '删除' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(250);
    assert.ok((await win.locator('#topbar-task-title').innerText()).includes('详情页删除主题'), 'deleting non-active task must keep current active task');

    // 3. Open "🗂 本主题 -> ⚙️ 档案与目录", archive "详情页删除主题", then delete it from archived drawer in popover
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(300);
    const tdFrame = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(tdFrame, 'taskDetail frame must exist');
    await tdFrame.locator('[data-action="delete-task"]').waitFor({ state: 'visible', timeout: 5000 });
    await tdFrame.locator('[data-action="toggle-archive-task"]').click();
    await win.waitForFunction(() => {
      const text = document.getElementById('topbar-task-title')?.textContent || '';
      return text.length > 0 && !text.includes('详情页删除主题');
    }, undefined, { timeout: 5000 });

    // Verify default switcher list stays focused on active tasks (no inline "已归档主题" clutter), and footer button opens archived view for restore/delete
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#task-ctx-list .task-ctx-arch-toggle').count(), 0, 'default active switcher list must not show archived toggle row');
    assert.equal(await win.locator('#task-ctx-list .task-ctx-arch-row').count(), 0, 'default active switcher list must not inline archived tasks');
    await win.locator('#task-ctx-manage-archived-btn').click();
    await win.locator('#task-ctx-list .task-ctx-arch-row', { hasText: '详情页删除主题' }).locator('.task-ctx-arch-act.danger').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-danger', { hasText: '删除' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(250);

    // 4. Create one more active task and delete it via footer #task-ctx-delete-btn
    await createTask('底栏删除主题');
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-delete-btn').click();
    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#confirm-actions .btn-danger', { hasText: '删除' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => {
      const text = document.getElementById('topbar-task-title')?.textContent || '';
      return text.length > 0 && !text.includes('底栏删除主题');
    }, undefined, { timeout: 5000 });

    // 5. Verify disk persistence: none of the 3 deleted tasks remain on disk, "保留主题" remains
    const stateFile = path.join(tmpHome, '.ai-collab-planner', 'planner-state.json');
    const diskJson = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const titles = (diskJson.tasks || []).map((t: { title: string }) => t.title);
    assert.ok(titles.includes('保留主题'));
    assert.ok(!titles.includes('行内删除主题'));
    assert.ok(!titles.includes('详情页删除主题'));
    assert.ok(!titles.includes('底栏删除主题'));

    assert.deepEqual(errors, []);
  });

  it('IT-064: Antigravity Session auto-snapshots creation workspace folders, detects drift, and supports custom add/remove/sync', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-agyws-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const dirA = path.join(tmpHome, 'repo-alpha');
    const dirB = path.join(tmpHome, 'repo-beta');
    const dirC = path.join(tmpHome, 'repo-gamma');
    fs.mkdirSync(dirA, { recursive: true });
    fs.mkdirSync(dirB, { recursive: true });
    fs.mkdirSync(dirC, { recursive: true });

    const seedState = {
      version: 2,
      activeTaskId: 'task_agy_ws',
      tasks: [
        {
          id: 'task_agy_ws',
          title: '跨仓权限验证主题',
          projectPath: dirA,
          projectLinks: [
            { id: 'lnk_a', title: '主仓', path: dirA },
            { id: 'lnk_b', title: '附仓', path: dirB }
          ],
          rootSessionId: 'sess-agy-001',
          firstPrompt: '',
          dialogs: [
            { id: 'dlg_agy', sessionId: 'sess-agy-001', kind: 'dialog', aiTool: 'Claude Code' }
          ],
          nodes: [
            {
              id: 'n_1',
              title: '先测权限目录',
              growthKind: 'main',
              status: 'draft',
              promptText: '测试 Antigravity 权限目录快照',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_agy',
              dialogMode: 'inherit',
              sessionId: 'sess-agy-001',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now()
            }
          ],
          unexpectedItems: [],
          updatedAt: Date.now()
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

    // Open Session Detail overview
    await openSessionOverview(win, sidebar, 'dlg_agy');
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(250);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');

    // 1. 全软件聚焦 Antigravity，对话总览不再展示多客户端选择行，且直接呈现权限目录（默认沿用主题目录）
    assert.equal(await dlgFrame.locator('#dlg-ai-input, .ai-chip').count(), 0, '对话总览不再展示所属 AI 工具切换');
    await dlgFrame.locator('#dlg-ws-section').waitFor({ state: 'visible', timeout: 5000 });
    const summaryText = await dlgFrame.locator('#dlg-ws-summary-bar').innerText();
    assert.ok(summaryText.includes('repo-alpha') && summaryText.includes('repo-beta'), `expected both snapshotted dirs, got: ${summaryText}`);
    assert.equal(await dlgFrame.locator('#dlg-ws-drift-badge').count(), 0, 'fresh snapshot matches theme dirs so no drift badge yet');

    // 3. Edit custom workspace folders: add repo-gamma, remove repo-beta -> drift badge appears
    await dlgFrame.locator('#btn-toggle-dlg-ws').click();
    await dlgFrame.locator('#dlg-ws-editor').waitFor({ state: 'visible', timeout: 5000 });
    await dlgFrame.locator('#dlg-ws-add-input').fill(dirC);
    await dlgFrame.locator('[data-action="add-dlg-ws-manual"]').click();
    await dlgFrame.locator('[data-ws-row="2"]').waitFor({ state: 'visible', timeout: 5000 });
    await dlgFrame.locator('[data-action="remove-dlg-ws"][data-ws-idx="1"]').click();
    await win.waitForTimeout(220);

    await dlgFrame.locator('#dlg-ws-drift-badge').waitFor({ state: 'visible', timeout: 5000 });
    const afterCustomState = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.deepEqual(
      afterCustomState.tasks[0].dialogs[0].workspacePaths,
      [dirA, dirC],
      'custom Antigravity workspacePaths must persist accurately on disk'
    );

    // 4. Click sync back to current theme folders -> restores [dirA, dirB] and clears drift badge
    await dlgFrame.locator('[data-action="sync-dlg-ws-from-task"]').click();
    await win.waitForTimeout(220);
    assert.equal(await dlgFrame.locator('#dlg-ws-drift-badge').count(), 0, 'drift badge must clear after syncing with theme dirs');
    const afterSyncState = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.deepEqual(afterSyncState.tasks[0].dialogs[0].workspacePaths, [dirA, dirB]);

    assert.deepEqual(errors, []);
  });

  it('IT-065: unarchiving a task with attachments and typing in taskDetail title never loses focus due to attachmentPreviews echo', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-td-focus-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const projDir = path.join(tmpHome, '示例项目');
    fs.mkdirSync(projDir, { recursive: true });
    const shotImg = path.join(tmpHome, 'mod-shot.png');
    fs.writeFileSync(shotImg, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', 'base64'));

    const seed = {
      version: 2,
      activeTaskId: 't_cur',
      tasks: [
        {
          id: 't_cur',
          title: '当前活跃主题',
          rootSessionId: '',
          firstPrompt: '',
          dialogs: [{ id: 'd1', title: '待办池', sessionId: '', kind: 'topic' }],
          nodes: [],
          unexpectedItems: [],
          updatedAt: Date.now()
        },
        {
          id: 't_arch',
          title: '旧归档主题',
          archived: true,
          projectPath: projDir,
          projectLinks: [{ id: 'p1', path: projDir }],
          modules: [
            {
              id: 'm1',
              name: '测试模块',
              summary: '带图模块',
              attachments: [{ id: 'a1', name: 'mod-shot.png', path: shotImg, kind: 'image', scope: 'prompt', createdAt: 1 }]
            }
          ],
          rootSessionId: '',
          firstPrompt: '',
          dialogs: [{ id: 'd2', title: '待办池', sessionId: '', kind: 'topic' }],
          nodes: [],
          unexpectedItems: [],
          updatedAt: Date.now() - 10000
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

    // 1. Restore archived task from topbar switcher
    await win.locator('#topbar-task-title').click();
    await win.locator('#task-ctx-manage-archived-btn').click();
    await win.locator('[data-archived-task-id="t_arch"] .task-ctx-arch-act').first().click();
    await waitForPlannerReady(win);

    // 2. Open taskDetail
    await win.locator('#btn-topbar-task-detail').click();
    await win.waitForTimeout(350);
    const td = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(td, 'taskDetail frame must exist');
    await td.locator('#td-title-input').waitFor({ state: 'visible', timeout: 5000 });

    // 3. Clear title and type characters slowly across auto-save cycles (>220ms)
    const inp = td.locator('#td-title-input');
    await inp.click();
    await inp.press('Meta+a');
    await inp.press('Backspace');
    await win.keyboard.type('示');
    await win.waitForTimeout(320);
    await win.keyboard.type('例');
    await win.waitForTimeout(320);
    await win.keyboard.type('项');
    await win.waitForTimeout(350);

    const snap = await td.evaluate(() => ({
      val: (document.getElementById('td-title-input') as HTMLInputElement | null)?.value || '',
      heading: document.querySelector('.td-task-heading')?.textContent || '',
      activeId: document.activeElement?.id || ''
    }));
    assert.equal(snap.val, '示例项', 'continuous typing across save cycles must keep all typed chars');
    assert.equal(snap.heading, '示例项', 'header title should update smoothly in place');
    assert.equal(snap.activeId, 'td-title-input', '#td-title-input must never lose focus during typing');

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const restored = disk.tasks.find((t: { id: string }) => t.id === 't_arch');
    assert.equal(restored?.title, '示例项');
    assert.equal(Boolean(restored?.archived), false);

    assert.deepEqual(errors, []);
  });

  it('IT-074: sidebar inline rename (group/section double-click, row right-click menu) stays open and editable when clicking inside input', async () => {
    const seededState = {
      activeTaskId: 'task_dbl_1',
      tasks: [
        {
          id: 'task_dbl_1',
          title: '双击编辑保活验证',
          dialogs: [
            {
              id: 'dlg_dbl_1',
              title: '原分组名',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: 'sess-dbl-1',
              sections: [{ id: 'sec_dbl_1', title: '原分段名' }]
            }
          ],
          nodes: [
            {
              id: 'nd_dbl_1',
              title: '原需求短标题',
              promptText: '原需求正文',
              status: 'draft',
              dialogId: 'dlg_dbl_1',
              sectionId: 'sec_dbl_1'
            }
          ]
        }
      ]
    };

    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-dblclick-e2e-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seededState, null, 2), 'utf8');

    const app = await launchPlannerApp(tmpHome);
    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar iframe should exist');

    await setSessionCardExpanded(sidebar, 'dlg_dbl_1', true);
    await sidebar.locator('.step-row[data-node-id="nd_dbl_1"]').waitFor({ state: 'visible', timeout: 5000 });

    // 1. Node row right-click -> 重命名短标题 -> click inside input -> stays focused & editable
    await sidebar.locator('.step-row[data-node-id="nd_dbl_1"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('#row-context-menu [data-ctx-action="rename-node"]').click();
    const rowInput = sidebar.locator('#row-title-inline-input');
    await rowInput.waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(80);
    await rowInput.click({ position: { x: 8, y: 8 } });
    await rowInput.waitFor({ state: 'visible', timeout: 2000 });
    assert.equal(
      await sidebar.evaluate(() => document.activeElement?.id),
      'row-title-inline-input',
      'clicking inside #row-title-inline-input must keep focus inside input instead of triggering select-node blur'
    );
    await rowInput.fill('改后需求标题');
    await rowInput.press('Enter');
    await sidebar.locator('.step-row[data-node-id="nd_dbl_1"] .row-title', { hasText: '改后需求标题' }).waitFor({ state: 'visible', timeout: 5000 });

    // 2. Section title double-click -> click inside input -> stays open & does not collapse section
    await sidebar.locator('.session-section-head[data-section-id="sec_dbl_1"] [data-dbl-section-rename="true"]').dblclick();
    const secInput = sidebar.locator('#section-title-input');
    await secInput.waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(80);
    await secInput.click({ position: { x: 8, y: 8 } });
    await secInput.waitFor({ state: 'visible', timeout: 2000 });
    assert.equal(
      await sidebar.evaluate(() => document.activeElement?.id),
      'section-title-input',
      'clicking inside #section-title-input must keep focus inside input instead of toggling section collapse'
    );
    await secInput.fill('改后分段名');
    await secInput.press('Enter');
    await sidebar.locator('.session-section-title', { hasText: '改后分段名' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await sidebar.locator('.step-row[data-node-id="nd_dbl_1"]').isVisible(),
      true,
      'section should remain expanded after editing section title'
    );

    // 3. Group/Session title double-click -> click inside input -> stays focused & editable
    await sidebar.locator('.session-head[data-group-key="dlg_dbl_1"] [data-dbl-group-rename="true"]').dblclick();
    const grpInput = sidebar.locator('#group-title-input');
    await grpInput.waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(80);
    await grpInput.click({ position: { x: 8, y: 8 } });
    await grpInput.waitFor({ state: 'visible', timeout: 2000 });
    assert.equal(
      await sidebar.evaluate(() => document.activeElement?.id),
      'group-title-input',
      'clicking inside #group-title-input must keep focus inside input'
    );
    await grpInput.fill('改后分组名');
    await grpInput.press('Enter');
    await sidebar.locator('.session-id-label', { hasText: '改后分组名' }).waitFor({ state: 'visible', timeout: 5000 });

    // 4. IT-075: Session context menu stays compact (<= 10 rows) with working sync & meta submenus + back navigation
    await sidebar.locator('.session-head[data-group-key="dlg_dbl_1"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    const rowCount = await sidebar.locator('#row-context-menu > .ctx-item, #row-context-menu > .ctx-split-row, #row-context-menu > .ctx-quick-bar').count();
    assert.ok(rowCount <= 10, `Session main context menu must stay compact (<= 10 rows), got ${rowCount}`);
    await sidebar.locator('[data-ctx-action="sub-group-meta"]').click();
    await sidebar.locator('[data-ctx-action="group-edit-sid"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await sidebar.locator('[data-ctx-action="sub-group-ai"]').count(), 0, '精简后右键菜单不再显示所属 AI 工具子菜单');
    await sidebar.locator('[data-ctx-action="group-copy-sid"]').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('[data-ctx-action="sub-back"]').click();
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-sync-prompts"]').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('body').press('Escape');
    await sidebar.locator('#row-context-menu').waitFor({ state: 'hidden', timeout: 5000 });

    assert.deepEqual(errors, []);
  });

  it('IT-076: cold open focuses todo draft above compact collapsed Sessions; supports drop onto collapsed Session and 1-click hot continuation', async () => {
    const seededState = {
      activeTaskId: 'task_focus_1',
      tasks: [
        {
          id: 'task_focus_1',
          title: '首屏注意力与双场景验证',
          dialogs: [
            {
              id: 'dlg_focus_s1',
              title: '历史对话甲',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: 'sess-focus-1'
            },
            {
              id: 'dlg_focus_s2',
              title: '历史对话乙',
              kind: 'dialog',
              aiTool: 'Codex',
              sessionId: 'sess-focus-2'
            },
            {
              id: 'dlg_focus_pool',
              title: '待办池',
              kind: 'topic',
              sessionId: ''
            }
          ],
          nodes: [
            {
              id: 'nd_old_done',
              title: '早年已完成卡片',
              promptText: '早年已完成的正文，不应首屏抢先打开',
              status: 'done',
              dialogId: 'dlg_focus_s1',
              createdAt: 1000,
              updatedAt: 1000
            },
            {
              id: 'nd_s2_done',
              title: '对话乙已完成卡片',
              promptText: '对话乙旧指令',
              status: 'done',
              dialogId: 'dlg_focus_s2',
              createdAt: 1200,
              updatedAt: 1200
            },
            {
              id: 'nd_todo_draft',
              title: '最新待办草稿',
              promptText: '准备写完拖拽分配给 Session 的需求草稿',
              status: 'draft',
              dialogId: 'dlg_focus_pool',
              createdAt: 2000,
              updatedAt: 2000
            }
          ]
        }
      ]
    };

    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-focus-e2e-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seededState, null, 2), 'utf8');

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
    assert.ok(sidebar && detail, 'sidebar and detail iframes should exist');

    // 1. Default cold-start lands on wide Sessions board with Sessions collapsed; switching to ✎ 写需求 focuses todo draft
    assert.equal(
      await sidebar.locator('.session-group[data-group-key="dlg_focus_s1"].is-collapsed').count(),
      1,
      'Session 1 should start collapsed by default on Sessions board'
    );
    assert.equal(
      await sidebar.locator('.session-group[data-group-key="dlg_focus_s2"].is-collapsed').count(),
      1,
      'Session 2 should start collapsed by default on Sessions board'
    );
    assert.equal(await sidebar.locator('.step-row[data-node-id="nd_old_done"]').count(), 0);
    assert.equal(await sidebar.locator('.step-row[data-node-id="nd_s2_done"]').count(), 0);

    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 8000 });
    assert.equal(
      await detail.locator('#doc-prompt-textarea').inputValue(),
      '准备写完拖拽分配给 Session 的需求草稿',
      'entering ✎ 写需求 must focus latest todo draft rather than historical nodes[0]'
    );
    await sidebar.locator('.step-row[data-node-id="nd_todo_draft"]').waitFor({ state: 'visible', timeout: 5000 });

    // 2. Back to Session 台: expanding Session 1 keeps Session 2 collapsed, and opening Session 1's turn focuses it cleanly
    await win.locator('#btn-mode-sessions').click();
    await setSessionCardExpanded(sidebar, 'dlg_focus_s1', true);
    await openNodeDetail(win, sidebar, 'nd_old_done');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await sidebar.locator('.session-group[data-group-key="dlg_focus_s2"].is-collapsed').count(),
      1,
      'unrelated Session 2 must stay collapsed when Session 1 becomes focused'
    );

    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await closeInspector(win, sidebar);
    }
    await setSessionCardExpanded(sidebar, 'dlg_focus_s1', false);
    await setSessionCardExpanded(sidebar, 'dlg_focus_s2', true);
    await openNodeDetail(win, sidebar, 'nd_s2_done');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.session-group[data-group-key="dlg_focus_s2"]:not(.is-collapsed) .step-row.selected').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await sidebar.locator('.session-group[data-group-key="dlg_focus_s1"].is-collapsed').count(),
      1,
      'collapsed Session 1 stays compact while Session 2 is focused'
    );

    assert.deepEqual(errors, []);
  });

  it('IT-077: limits active level-1 todos per task to 3, allows unlimited children & Sessions, and offers lowest-benefit triage modal & settings toggle', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-todolimit-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seed = {
      version: 2,
      activeTaskId: 't_lim',
      tasks: [
        {
          id: 't_lim',
          title: '待办上限取舍验证',
          rootSessionId: 's-lim-1',
          firstPrompt: '',
          dialogs: [
            { id: 'dlg_lim_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic' },
            { id: 'dlg_lim_sess', sessionId: 's-lim-1', isNew: false, kind: 'dialog', aiTool: 'Antigravity' }
          ],
          nodes: [
            {
              id: 'td_high',
              title: '核心高收益需求',
              growthKind: 'main',
              status: 'draft',
              promptText: '核心高收益需求',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_lim_pool',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 3000
            },
            {
              id: 'td_low',
              title: '低收益鸡肋待办',
              growthKind: 'main',
              status: 'draft',
              promptText: '低收益鸡肋待办',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_lim_pool',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 2000
            },
            {
              id: 'td_mid',
              title: '中等收益待办',
              growthKind: 'main',
              status: 'draft',
              promptText: '中等收益待办',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_lim_pool',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 1000
            },
            {
              id: 'sd_1',
              title: 'Session内已有需求',
              growthKind: 'main',
              status: 'done',
              isSentLocked: true,
              promptText: 'Session内已有需求',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_lim_sess',
              dialogMode: 'inherit',
              sessionId: 's-lim-1',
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
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');

    // 1. Switch to 草稿箱: quota badge should display 草稿 3 / 3 full
    await win.locator('#btn-mode-drafts').click();
    const badge = sidebar.locator('.session-group[data-group-key="dlg_lim_pool"] .session-kind-badge.is-topic.is-quota-full');
    await badge.waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await badge.innerText()).includes('草稿 3 / 3'), 'topic badge should display 草稿 3 / 3 full');
    await waitForSidebarLayoutSettled(win, sidebar);

    // 2. Clicking '+ 新建草稿' at 3/3 opens decision modal listing active draft items without benefit score badges
    await sidebar.locator('[data-action="quick-record-todo"]').click();
    await win.locator('#modal-todo-limit').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#todo-limit-list .todo-limit-row').count(), 3);
    assert.equal(await win.locator('#todo-limit-list .todo-limit-score, #todo-limit-list .todo-limit-lowest').count(), 0);
    const limitModalTitleText = await win.locator('#todo-limit-title').innerText();
    const limitModalSubText = await win.locator('#todo-limit-subtitle').innerText();
    const limitCopy = limitModalTitleText + ' ' + limitModalSubText;
    assert.ok(limitCopy.includes('草稿箱已有 3 条草稿') && !limitCopy.includes('一级待办') && !limitCopy.includes('待办池'), `上限弹窗应使用草稿大白话，实得：${limitCopy}`);

    // 2a. Choose '↳ 作为子项' on td_high -> adds child without blocking or deleting
    await win.locator('.todo-limit-row[data-todo-limit-node-id="td_high"] [data-limit-act="attachAsChild"]').click();
    await win.locator('#modal-todo-limit').waitFor({ state: 'hidden', timeout: 5000 });
    await detail.waitForFunction(() => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '', undefined, { timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('挂进高收益的子项1.2');
    await sidebar.locator('.step-row .row-title', { hasText: '挂进高收益的子项1.2' }).waitFor({ state: 'visible', timeout: 5000 });

    // 3. Click '+ 新建草稿' again -> delete one draft (td_low) to make room for new draft
    await sidebar.locator('[data-action="quick-record-todo"]').click();
    await win.locator('#modal-todo-limit').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('.todo-limit-row[data-todo-limit-node-id="td_low"] [data-limit-act="deleteTodo"]').click();
    await win.locator('#modal-todo-limit').waitFor({ state: 'hidden', timeout: 5000 });
    await detail.waitForFunction(() => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '', undefined, { timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('取舍后新一级待办');
    await sidebar.locator('.step-row .row-title', { hasText: '取舍后新一级待办' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.step-row[data-node-id="td_low"]').count(), 0, 'dropped draft item should be removed');

    // 5. Creating a blank Session from import modal must NEVER be blocked by todo limit
    await win.locator('#btn-mode-sessions').click();
    await sidebar.locator('[data-action="import-agy-sessions"]').first().click();
    await win.locator('#modal-agy-import:not(.hidden)').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-import-manual-btn').click();
    await win.locator('#modal-agy-import.hidden').waitFor({ state: 'attached', timeout: 5000 });
    await sidebar.waitForFunction(() => document.querySelectorAll('.session-group.is-main').length >= 2, undefined, { timeout: 5000 });
    assert.equal(await win.locator('#modal-todo-limit').isVisible(), false, 'Session additions must not trigger todo limit modal');

    // 6. Settings modal allows adjusting limit (e.g. 4) -> unblocks badge from full
    await win.locator('#btn-settings').click();
    await win.locator('#modal-settings').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#set-todo-limit-value').fill('4');
    await win.locator('#set-todo-limit-value').dispatchEvent('change');
    await win.locator('#set-close').click();
    await win.locator('#modal-settings').waitFor({ state: 'hidden', timeout: 5000 });
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.session-group[data-group-key="dlg_lim_pool"] .session-kind-badge.is-topic', { hasText: '草稿 3 / 4' }).waitFor({ state: 'visible', timeout: 5000 });

    await win.waitForTimeout(260);
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(disk.maxTopLevelTodos, 4);
    assert.deepEqual(errors, []);
  });

  it('IT-080: moving Session child to todo pool clears cross-group parentId and never renders legacy explicit-ref strip', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it080-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it080',
      tasks: [
        {
          id: 'task_it080',
          title: '跨组引用清场验收',
          firstPrompt: '验收跨组拖拽到待办池',
          sessionId: 'sid-it080',
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_it080_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic', isInbox: true },
            { id: 'dlg_it080_sess', title: '排查根因Session', sessionId: 'sid-it080', aiTool: 'Antigravity', isNew: false, kind: 'dialog' }
          ],
          nodes: [
            {
              id: 'n_it080_legacy',
              title: '历史遗留跨组待办',
              promptText: '历史遗留跨组待办',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_it080_pool',
              parentId: 'n_it080_parent',
              growthKind: 'main',
              createdAt: Date.now() - 9000,
              updatedAt: Date.now() - 9000
            },
            {
              id: 'n_it080_parent',
              title: 'Session父任务',
              promptText: 'Session父任务',
              status: 'done',
              dialogMode: 'inherit',
              sessionId: 'sid-it080',
              dialogId: 'dlg_it080_sess',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 8000,
              updatedAt: Date.now() - 8000
            },
            {
              id: 'n_it080_child',
              title: 'Session子任务待移出',
              promptText: 'Session子任务待移出',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: 'sid-it080',
              dialogId: 'dlg_it080_sess',
              parentId: 'n_it080_parent',
              growthKind: 'deepen',
              createdAt: Date.now() - 7000,
              updatedAt: Date.now() - 7000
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

    // 1. Switch to ✎ 写需求: legacy explicit-reference strip must never render in sidebar
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n_it080_legacy"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.group-origin-strip').count(), 0, 'legacy .group-origin-strip must be removed');
    assert.ok(!(await sidebar.locator('body').innerText()).includes('显式引用'), 'sidebar must not display 显式引用');

    // 2. Back to Sessions flow: Session turn context menu no longer exposes legacy cross-group move, and reconcile already cleared legacy parentId
    await win.locator('#btn-mode-sessions').click();
    await setSessionCardExpanded(sidebar, 'dlg_it080_sess', true);
    const childRow = sidebar.locator('.step-row[data-node-id="n_it080_child"]');
    await childRow.waitFor({ state: 'visible', timeout: 5000 });
    await childRow.click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('#row-ctx-root [data-ctx-action="sub-move-dialog"]').count(), 0, 'Session turn menu must not expose legacy cross-group move');
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

    // 3. Still no explicit-ref strip, and reconcile cleared legacy cross-group parentId
    assert.equal(await sidebar.locator('.group-origin-strip').count(), 0, 'sidebar must not show .group-origin-strip');
    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const legacy = disk.tasks[0].nodes.find((n: { id: string }) => n.id === 'n_it080_legacy');
    assert.equal(legacy?.parentId, '', 'reconcile must clear legacy cross-group parentId');
    assert.deepEqual(errors, []);
  });

  it('IT-097: window.blur resets IME composing and flushes pending edits in taskDetail and dialogOverview', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it097-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seed = {
      version: 2,
      activeTaskId: 't_097',
      tasks: [
        {
          id: 't_097',
          title: '原始主题名',
          rootSessionId: 'sid-init',
          firstPrompt: '',
          dialogs: [
            {
              id: 'dlg_097',
              sessionId: 'sid-init',
              kind: 'dialog',
              aiTool: 'Antigravity'
            }
          ],
          nodes: [
            {
              id: 'n_097',
              title: '初始步骤',
              growthKind: 'main',
              status: 'draft',
              promptText: '测试失焦保存',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_097',
              dialogMode: 'inherit',
              sessionId: 'sid-init',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now()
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

    // 1. Open taskDetail, start IME composition in #td-title-input without compositionend, then blur window
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(300);
    const taskDetail = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetail, 'taskDetail frame should exist');
    await taskDetail.locator('#td-title-input').waitFor({ state: 'visible', timeout: 5000 });
    await taskDetail.evaluate(() => {
      const inp = document.getElementById('td-title-input') as HTMLInputElement | null;
      if (!inp) throw new Error('missing #td-title-input');
      inp.focus();
      inp.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      inp.value = '失焦自动保存主题';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      window.dispatchEvent(new Event('blur'));
    });
    await win.waitForTimeout(350);
    const diskAfterTaskBlur = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(diskAfterTaskBlur.tasks[0].title, '失焦自动保存主题', 'taskDetail window.blur must flush IME draft');

    // 2. Open dialogOverview, start IME composition in #dlg-sid-input without compositionend, then blur window
    await win.locator('#btn-mode-sessions').click();
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    await openSessionOverview(win, sidebar, sidebar.locator('.session-group').first());
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(300);
    const dialogOv = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dialogOv, 'dialogOverview frame should exist');
    await dialogOv.locator('#dlg-sid-input').waitFor({ state: 'visible', timeout: 5000 });
    await dialogOv.evaluate(() => {
      const inp = document.getElementById('dlg-sid-input') as HTMLInputElement | null;
      if (!inp) throw new Error('missing #dlg-sid-input');
      inp.focus();
      inp.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      inp.value = 'sid-blur-flushed';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      window.dispatchEvent(new Event('blur'));
    });
    await win.waitForTimeout(350);
    const diskAfterDlgBlur = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(diskAfterDlgBlur.tasks[0].dialogs[0].sessionId, 'sid-blur-flushed', 'dialogOverview window.blur must flush IME draft');

    assert.deepEqual(errors, []);
  });

  it('IT-109: hides short ID & section ctx on named Session header and auto-locates sidebar on detail/dialog tab focus', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it109-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const seeded = {
      version: 2,
      activeTaskId: 'task_it109',
      tasks: [
        {
          id: 'task_it109',
          title: '左栏精简与定位同步验收',
          firstPrompt: '验收标题行与右向左定位',
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_109_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true },
            {
              id: 'dlg_109_sess',
              title: '搭好Antigravity工作流',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: '58236540-a8fc-4e58-b041-89722fea8880',
              sections: [
                { id: 'sec_109', title: '主题级配置拆分', order: 0 }
              ]
            }
          ],
          nodes: [
            {
              id: 'n_109_pool',
              title: '待办区当前需求',
              promptText: '待办区内容',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_109_pool',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 2000,
              updatedAt: Date.now() - 2000
            },
            {
              id: 'n_109_sess',
              title: 'Session内历史需求',
              promptText: 'Session内指令详情',
              status: 'done',
              dialogMode: 'inherit',
              sessionId: '58236540-a8fc-4e58-b041-89722fea8880',
              dialogId: 'dlg_109_sess',
              sectionId: 'sec_109',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 8000,
              updatedAt: Date.now() - 8000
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

    // 1. Named Session header hides both #582365 and collapsed ctx summary
    const sessHead = sidebar.locator('.session-head[data-group-key="dlg_109_sess"]');
    await sessHead.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sessHead.locator('.session-head-sid').count(), 0, 'named Session must hide #shortId from header');
    assert.equal(await sessHead.locator('.session-head-ctx').count(), 0, 'named Session must hide section ctx summary from header');
    assert.ok((await sessHead.innerText()).includes('搭好Antigravity工作流'), 'Session header must still show readable custom title');

    // 2. Open Session detail (dialog tab) from sidebar, then switch to ✎ 写需求 & back via nav history -> sidebar persistently highlights & tracks Session
    await openSessionOverview(win, sidebar, sessHead, { force: true });
    await waitForTabViewActive(win, 'dialog', 5000);
    await sidebar.locator('.session-group[data-group-key="dlg_109_sess"].is-focused-dialog').waitFor({ state: 'visible', timeout: 5000 });

    // Switch to ✎ 写需求 -> dialog highlight clears, detail node n_109_pool is highlighted
    await win.locator('#btn-mode-drafts').click();
    await win.waitForTimeout(200);
    assert.equal(await sidebar.locator('.session-group.is-focused-dialog').count(), 0, 'switching to drafts mode must clear Session highlight');
    assert.equal(await sidebar.locator('.step-row[data-node-id="n_109_pool"].selected').count(), 1, 'detail focus must highlight matching node');

    // Back via history -> Session highlight automatically returns
    await win.locator('#btn-nav-back').click();
    await sidebar.locator('.session-group[data-group-key="dlg_109_sess"].is-focused-dialog').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.session-group[data-group-key="dlg_109_sess"].is-focused-dialog').waitFor({ state: 'visible', timeout: 5000 });

    // 3. Expand Session, open n_109_sess, collapse Session & switch to ✎ 写需求 (n_109_pool), then navigate back -> auto-expands & locates n_109_sess
    await setSessionCardExpanded(sidebar, 'dlg_109_sess', true);
    await sidebar.locator('.step-row[data-node-id="n_109_sess"]').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.step-row[data-node-id="n_109_sess"]').click({ position: { x: 60, y: 10 } });
    await win.waitForTimeout(200);
    await setSessionCardExpanded(sidebar, 'dlg_109_sess', false);
    await sidebar.locator('.session-group[data-group-key="dlg_109_sess"].is-collapsed').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n_109_pool"].selected').waitFor({ state: 'visible', timeout: 5000 });
    // Navigate back in history to n_109_sess -> sidebar must auto-expand collapsed Session and highlight n_109_sess
    await win.locator('#btn-nav-back').click();
    await sidebar.locator('.session-group[data-group-key="dlg_109_sess"]:not(.is-collapsed) .step-row[data-node-id="n_109_sess"].selected').waitFor({ state: 'visible', timeout: 5000 });

    assert.deepEqual(errors, []);
  });

  it('IT-117: sidebar fast hover tooltip (~150ms) shows only reply time on node rows and live active + unsynced count on Session headers', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it117-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const sid = 'agy-117-hover-sid';
    const logDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    const now = Date.now();
    const replyIso = new Date(now - 2 * 3600 * 1000).toISOString();
    const userIso = new Date(now - 2 * 3600 * 1000 - 60_000).toISOString();
    const unsyncedIso = new Date(now - 30 * 60 * 1000).toISOString();
    const logPath = path.join(logDir, 'transcript.jsonl');
    fs.writeFileSync(
      logPath,
      [
        JSON.stringify({ type: 'USER_INPUT', step_index: 0, created_at: userIso, content: '<USER_REQUEST>\n排查左栏悬停显示问题\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 1, created_at: replyIso, content: '已核查悬停逻辑并准备优化。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 2, created_at: unsyncedIso, content: '<USER_REQUEST>\n补录的未同步问题\n</USER_REQUEST>' })
      ].join('\n'),
      'utf8'
    );

    const seed = {
      version: 2,
      activeTaskId: 'task_117',
      tasks: [
        {
          id: 'task_117',
          title: '左栏快速悬停验证',
          firstPrompt: '测试',
          dialogs: [
            {
              id: 'dlg_117',
              title: '左栏悬停与活跃态测试',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: sid,
              logFilePath: logPath
            }
          ],
          nodes: [
            {
              id: 'n117_1',
              title: '优化左栏悬停提示速度与内容',
              promptText: '排查左栏悬停显示问题',
              outcomeNote: '不应出现在左栏节点悬停里的注记',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_117',
              sessionId: sid,
              parentId: '',
              growthKind: 'main',
              updatedAt: now - 5 * 86400 * 1000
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

    // 1. Expand Session if collapsed and hover Session header -> fast custom tooltip shows active age + unsynced count
    const sessToggle = sidebar.locator('.session-head[data-group-key="dlg_117"] .session-toggle');
    if ((await sidebar.locator('.step-row[data-node-id="n117_1"]').count()) === 0) {
      await sessToggle.click();
    }
    await sidebar.locator('.step-row[data-node-id="n117_1"]').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(250);

    await sessToggle.hover();
    const hoverTip = sidebar.locator('#sidebar-hover-tip.is-visible');
    await hoverTip.waitFor({ state: 'visible', timeout: 1500 });
    const headTipText = await hoverTip.innerText();
    assert.ok(headTipText.includes('活跃') && headTipText.includes('有 1 轮新指令未补录'), `Session hover tip should show live active & unsynced count, got: ${headTipText}`);

    // 2. Hover node title -> restrained custom tooltip (650ms dwell) shows ONLY recent reply time from log (2小时前), without outcomeNote/promptText
    const rowTitle = sidebar.locator('.step-row[data-node-id="n117_1"] .row-title');
    await rowTitle.hover();
    await hoverTip.waitFor({ state: 'visible', timeout: 1500 });
    const nodeTipText = await hoverTip.innerText();
    assert.equal(nodeTipText, '最近回复：2小时前', 'node hover tip should show only matched AI reply time');
    assert.ok(!nodeTipText.includes('不应出现在左栏节点悬停里的注记'));

    // 3. Pressing Escape or moving cursor away dismisses tooltip immediately
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    await sidebar.locator('#sidebar-hover-tip.is-visible').waitFor({ state: 'hidden', timeout: 1000 });

    assert.deepEqual(errors, []);
  });

  it('IT-125: delete-group confirm modal keeps buttons unwrapped/unclipped even with long fallback group title', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-del-dlg-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_del_dlg',
      tasks: [
        {
          id: 'task_del_dlg',
          title: '确认弹窗排版回归主题',
          rootSessionId: '',
          firstPrompt: '测试删除分组',
          dialogs: [
            { id: 'dlg_fallback_long', title: '修好批注指令串台、验收误报与记录漏核销', kind: 'dialog', sessionId: 'sid-long-1' },
            { id: 'dlg_unbound_to_del', title: '', kind: 'dialog', sessionId: '' }
          ],
          nodes: [
            {
              id: 'n_fb_1',
              title: '长标题组里的内容',
              growthKind: 'main',
              status: 'done',
              promptText: '长标题组里的内容',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_fallback_long',
              dialogMode: 'inherit',
              sessionId: 'sid-long-1',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: now - 2000
            },
            {
              id: 'n_del_1',
              title: '待合并的未命名会话条目',
              growthKind: 'main',
              status: 'draft',
              promptText: '待合并的未命名会话条目',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_unbound_to_del',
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

    await sidebar.locator('.session-head[data-group-key="dlg_unbound_to_del"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="group-delete"]').click();

    await win.locator('#modal-confirm').waitFor({ state: 'visible', timeout: 5000 });
    const msgText = await win.locator('#confirm-msg').innerText();
    assert.ok(msgText.includes('并入「修好批注指令串台、验收误报与记录漏核销」'), 'fallback group name must appear cleanly in confirm description');
    assert.ok(!msgText.includes('Session「Session'), 'must not repeat Session twice');

    const btnMetrics = await win.locator('#confirm-actions button').evaluateAll((btns) =>
      btns.map((b) => {
        const rect = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return {
          text: (b.textContent || '').trim(),
          height: rect.height,
          scrollHeight: (b as HTMLElement).scrollHeight,
          clientHeight: (b as HTMLElement).clientHeight,
          scrollWidth: (b as HTMLElement).scrollWidth,
          clientWidth: (b as HTMLElement).clientWidth,
          lineHeight: parseFloat(cs.lineHeight) || 16
        };
      })
    );
    assert.equal(btnMetrics.length, 3);
    assert.equal(btnMetrics[0].text, '取消');
    assert.ok(btnMetrics[0].height <= 36, `cancel button must stay single-line without squishing, got height=${btnMetrics[0].height}`);
    for (const m of btnMetrics) {
      assert.ok(m.scrollHeight <= m.clientHeight + 2, `button "${m.text}" must not clip vertically (${m.scrollHeight} > ${m.clientHeight})`);
      assert.ok(m.scrollWidth <= m.clientWidth + 2, `button "${m.text}" must not overflow horizontally (${m.scrollWidth} > ${m.clientWidth})`);
    }

    await win.locator('#confirm-actions button', { hasText: '仅删分组（保留内容）' }).click();
    await win.locator('#modal-confirm').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(250);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.equal(disk.tasks[0].dialogs.length, 1);
    assert.equal(disk.tasks[0].nodes.length, 2);
    assert.equal(disk.tasks[0].nodes[1].dialogId, 'dlg_fallback_long');
    assert.deepEqual(errors, []);
  });

  it('IT-126: topbar popovers (moreMenu/taskCtx) close on sidebar click, mutual switch, and Esc; settings backdrop & sidebar setup panel close on outside click', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-dismiss-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_dismiss',
      tasks: [
        {
          id: 'task_dismiss',
          title: '点击空白收起测试',
          rootSessionId: '',
          firstPrompt: '测试第一条',
          dialogs: [
            { id: 'dlg_dis_pool', title: '待办池', kind: 'topic', sessionId: '' },
            { id: 'dlg_dis_sess', title: '', kind: 'dialog', sessionId: '' }
          ],
          nodes: [
            {
              id: 'n_dis_1',
              title: '测试条目',
              growthKind: 'main',
              status: 'draft',
              promptText: '测试条目',
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_dis_sess',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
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

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');

    // 1. Topbar "更多" opens and closes when clicking inside left sidebar empty space
    await win.locator('#btn-more-menu').click();
    await win.locator('#more-menu').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('#app').click({ position: { x: 12, y: 420 } });
    await win.locator('#more-menu').waitFor({ state: 'hidden', timeout: 3000 });

    // 2. Topbar "更多" closes on Escape even when focus is inside right editor textarea
    await win.locator('#btn-mode-sessions').click();
    await setSessionCardExpanded(sidebar, 'dlg_dis_sess', true);
    await openNodeDetail(win, sidebar, 'n_dis_1');
    await detail.locator('#doc-waiting-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-more-menu').click();
    await win.locator('#more-menu').waitFor({ state: 'visible', timeout: 3000 });
    await detail.locator('#doc-waiting-textarea').focus();
    await detail.locator('#doc-waiting-textarea').press('Escape');
    await win.locator('#more-menu').waitFor({ state: 'hidden', timeout: 3000 });
    await win.waitForTimeout(250);
    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await closeInspector(win, sidebar);
    }

    // 3. Topbar task switcher closes on sidebar click & closes mutually when clicking "更多"
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 3000 });
    await win.locator('#btn-more-menu').click();
    assert.equal(await win.locator('#task-ctx-popover').isVisible(), false, 'opening moreMenu must close taskCtxPopover');
    assert.equal(await win.locator('#more-menu').isVisible(), true);
    await win.keyboard.press('Escape');
    await win.locator('#more-menu').waitFor({ state: 'hidden', timeout: 3000 });

    // 4. Settings modal closes on clicking dark backdrop
    await win.locator('#btn-settings').click();
    await win.locator('#modal-settings').waitFor({ state: 'visible', timeout: 3000 });
    await win.locator('#modal-settings').click({ position: { x: 12, y: 12 } });
    await win.locator('#modal-settings').waitFor({ state: 'hidden', timeout: 3000 });

    // 5. Left sidebar Session setup panel closes on clicking empty space when clean
    await sidebar.locator('.session-head[data-group-key="dlg_dis_sess"] [data-action="setup-group-meta"]').click();
    await sidebar.locator('.session-edit-stack').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('#app').click({ position: { x: 12, y: 420 } });
    await sidebar.locator('.session-edit-stack').waitFor({ state: 'hidden', timeout: 3000 });

    assert.deepEqual(errors, []);
  });

  it('IT-133: left sidebar shows live client-archived badge and actual Antigravity session name on hover', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it133-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const annDir = path.join(agyDir, 'annotations');
    fs.mkdirSync(plannerDir, { recursive: true });
    fs.mkdirSync(annDir, { recursive: true });

    const sidArch = 'aaaa1331-1111-4111-8111-111111111111';
    const sidLive = 'bbbb1331-2222-4222-8222-222222222222';
    fs.writeFileSync(path.join(annDir, `${sidArch}.pbtxt`), `title:"Antigravity真实名称A" archived:true\n`, 'utf8');
    fs.writeFileSync(path.join(annDir, `${sidLive}.pbtxt`), `title:"Antigravity真实名称B"\n`, 'utf8');

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sqlScript = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidArch}', 'DB旧名A', '', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidLive}', 'DB旧名B', '', 3, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversations_fts VALUES ('${sidArch}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidLive}', 0);`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sqlScript, encoding: 'utf8' });

    const seed = {
      version: 2,
      activeTaskId: 'task_133',
      tasks: [
        {
          id: 'task_133',
          title: '左栏归档标与原名悬停验证',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_133_arch', title: '我在本软件改的名字A', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidArch, outlineAppliedAt: now - 5000, outlineNodeCount: 1 },
            { id: 'dlg_133_live', title: '我在本软件改的名字B', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidLive, outlineAppliedAt: now - 5000, outlineNodeCount: 1 }
          ],
          nodes: [
            { id: 'n133_1', title: '需求一', promptText: 'p1', status: 'todo', dialogId: 'dlg_133_arch', sessionId: sidArch, parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'n133_2', title: '需求二', promptText: 'p2', status: 'todo', dialogId: 'dlg_133_live', sessionId: sidLive, parentId: '', growthKind: 'main', updatedAt: now }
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

    // 1. Visual pill "原工具已归档" renders on collapsed preview status of archived session row, NOT in head and NOT on live session row
    const archPill = sidebar.locator('.session-group[data-group-key="dlg_133_arch"] .session-collapsed-preview-status .session-client-arch-pill');
    await archPill.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await archPill.innerText()).trim(), '原工具已归档');
    assert.equal(await sidebar.locator('.session-head[data-group-key="dlg_133_arch"] .session-client-arch-pill').count(), 0);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_133_live"] .session-client-arch-pill').count(), 0);

    // 2. Hovering session row displays actual Antigravity session name alongside live status
    const liveToggle = sidebar.locator('.session-head[data-group-key="dlg_133_live"] .session-toggle');
    await liveToggle.hover();
    const hoverTip = sidebar.locator('#sidebar-hover-tip.is-visible');
    await hoverTip.waitFor({ state: 'visible', timeout: 1500 });
    const tipText = await hoverTip.innerText();
    assert.ok(tipText.includes('Antigravity真实名称B'), `hover tip must display actual Antigravity name, got: ${tipText}`);

    // 3. Real-time update: archiving sidLive on disk + refocusing window updates group class & hover tip in-place without polluting expanded head
    fs.writeFileSync(path.join(annDir, `${sidLive}.pbtxt`), `title:"Antigravity真实名称B" archived:true\n`, 'utf8');
    await sidebar.evaluate(() => {
      window.postMessage({ __acpRefreshSidebarMeta: true }, '*');
    });
    // Force bypass 3s throttle in test if needed by waiting or sending after 3.1s, or dispatch directly after 3.1s
    await win.waitForTimeout(3100);
    await sidebar.evaluate(() => {
      window.postMessage({ __acpRefreshSidebarMeta: true }, '*');
    });
    await sidebar.locator('.session-group[data-group-key="dlg_133_live"].is-client-archived').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('.session-head[data-group-key="dlg_133_live"] .session-client-arch-pill').count(), 0);
    // Collapsing dlg_133_live shows "原工具已归档" on its secondary row
    if (await sidebar.locator('.session-group[data-group-key="dlg_133_live"].is-collapsed').count() === 0) {
      await liveToggle.click();
    }
    const liveNowPill = sidebar.locator('.session-group[data-group-key="dlg_133_live"] .session-collapsed-preview-status .session-client-arch-pill');
    await liveNowPill.waitFor({ state: 'visible', timeout: 3000 });

    assert.deepEqual(errors, []);
  });

  it('IT-145: 左栏 Session 收起显示轮数与上轮摘要，展开后按分段切：当前场景展开、更早分段收起，没分段则平铺', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it145-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_145',
      tasks: [
        {
          id: 'task_145',
          title: 'Session 轮次折叠验证',
          dialogs: [
            { id: 'dlg_topic', title: '待办', kind: 'topic' },
            { id: 'dlg_flat', title: '未分段会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: '14500002-2222-4222-8222-222222222222' },
            {
              id: 'dlg_rounds',
              title: '五轮会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: '14500001-1111-4111-8111-111111111111',
              sections: [
                { id: 'sec_old', title: '早期需求' },
                { id: 'sec_new', title: '近期需求' }
              ]
            }
          ],
          nodes: [
            { id: 't_1', title: '待办草稿', promptText: '待办草稿', status: 'draft', dialogId: 'dlg_topic', parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'f_1', title: '平铺第1轮', promptText: '平铺第1轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 1 },
            { id: 'f_2', title: '平铺第2轮', promptText: '平铺第2轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 2 },
            { id: 'f_3', title: '平铺第3轮', promptText: '平铺第3轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 3 },
            { id: 'f_4', title: '平铺第4轮', promptText: '平铺第4轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 4 },
            { id: 'r_1', title: '第一轮：建立项目骨架', promptText: '第一轮：建立项目骨架', status: 'done', dialogId: 'dlg_rounds', sectionId: 'sec_old', parentId: '', growthKind: 'main', updatedAt: now + 1 },
            { id: 'r_2', title: '第二轮：补齐配置', promptText: '第二轮：补齐配置', status: 'done', dialogId: 'dlg_rounds', sectionId: 'sec_old', parentId: '', growthKind: 'main', updatedAt: now + 2 },
            { id: 'r_3', title: '第三轮：接通数据', promptText: '第三轮：接通数据', status: 'done', dialogId: 'dlg_rounds', sectionId: 'sec_new', parentId: '', growthKind: 'main', updatedAt: now + 3 },
            { id: 'r_4', title: '第四轮：优化交互', promptText: '第四轮：优化交互', status: 'todo', dialogId: 'dlg_rounds', sectionId: 'sec_new', parentId: '', growthKind: 'main', updatedAt: now + 4 },
            { id: 'r_5', title: '第五轮：修正终版文案', promptText: '第五轮：修正终版文案', status: 'todo', dialogId: 'dlg_rounds', sectionId: 'sec_new', parentId: '', growthKind: 'main', updatedAt: now + 5 }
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
    const group = sidebar.locator('.session-group[data-group-key="dlg_rounds"]');
    await group.waitFor({ state: 'visible', timeout: 5000 });

    // 收起态：轮数醒目显示在第一行右侧，且无重复 .session-count；下方灰字显示最近一条用户指令（不再显示分段名）
    assert.equal(await group.locator('.session-head .session-count').count(), 0);
    assert.equal((await group.locator('.session-head .session-rounds-badge').innerText()).trim(), '5 轮');
    const preview = group.locator('.session-collapsed-preview');
    await preview.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal((await preview.locator('.session-preview-label').innerText()).trim(), '↳');
    assert.equal((await preview.locator('.session-preview-text').innerText()).trim(), '第五轮：修正终版文案');

    // 点击左侧 ▸ 箭头原地展开轮次与分段（点击卡片正文/副行则打开右侧详情抽屉）
    await setSessionCardExpanded(sidebar, group, true);
    const tailSec = group.locator('.session-section.is-tail-section');
    await tailSec.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await tailSec.locator('.session-section-title').innerText()).includes('近期需求'));
    assert.equal(await tailSec.locator('.step-row').count(), 3);
    assert.equal(await group.locator('.sec-kind-tag, .session-tail-add').count(), 0, '展开态不再有重复 [分段] 标签与常驻尾部虚线框');
    // 默认：更早分段整段不进入 DOM，只占一条汇总行
    const olderSummary = group.locator('.session-older-summary');
    await olderSummary.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await olderSummary.innerText()).includes('前面还有 1 段'));
    assert.equal(await group.locator('.session-section.is-older-section').count(), 0, '默认收起态不应渲染更早分段标题行');
    assert.equal(await group.locator('.history-fold-bar, .session-recent-label').count(), 0, '不再有机械的「最近 N 轮」切分');

    // 一次点击即见步骤：更早分段展开并显示条目；临时切换不写盘
    await olderSummary.click();
    await group.locator('.session-section.is-older-section.is-expanded .step-row').first().waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section .step-row').count(), 2);
    assert.ok((await olderSummary.innerText()).includes('收起前面 1 段'));
    const olderGroup = group.locator('.session-older-group.is-expanded');
    assert.equal(await olderGroup.count(), 1, '展开后更早分段应落入统一容器区间');
    assert.equal(await olderGroup.locator('.session-section.is-older-section.is-expanded').count(), 1, '展开时更早分段本身也应默认展开步骤');
    assert.equal(await olderSummary.locator('.chev').count(), 0, '折叠开关条沿用轻量微标，不再有分段三角箭头');
    const savedBeforeCollapse = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const savedSecOld = savedBeforeCollapse.tasks[0].dialogs.find((d: any) => d.id === 'dlg_rounds').sections.find((s: any) => s.id === 'sec_old');
    assert.equal(savedSecOld.collapsed, undefined, '临时展开更早分段不能把 collapsed 写入磁盘');
    // 展开期间仍可单独收起/展开某一个分段
    await group.locator('.session-section.is-older-section .session-section-head').click();
    await group.locator('.session-section.is-older-section.is-collapsed').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section .step-row').count(), 0);
    await group.locator('.session-section.is-older-section .session-section-head').click();
    await group.locator('.session-section.is-older-section.is-expanded').waitFor({ state: 'visible', timeout: 3000 });
    // 再点汇总整体折回一条
    await olderSummary.click();
    await group.locator('.session-older-summary.is-collapsed').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section').count(), 0);

    // 没分段的 Session：收起态第一行显示轮数、灰字显示指令，展开后不硬切、全部平铺，且后台刷新不会把补录塞回标题行
    const flat = sidebar.locator('.session-group[data-group-key="dlg_flat"]');
    assert.equal((await flat.locator('.session-head .session-rounds-badge').innerText()).trim(), '4 轮');
    const flatPreview = flat.locator('.session-collapsed-preview');
    await flatPreview.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal((await flatPreview.locator('.session-preview-label').innerText()).trim(), '↳');
    assert.equal((await flatPreview.locator('.session-preview-text').innerText()).trim(), '平铺第4轮');
    await setSessionCardExpanded(sidebar, flat, true);
    await flat.locator('.step-row').first().waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await flat.locator('.step-row').count(), 4);
    assert.equal(await flat.locator('.session-section').count(), 0);
    await flat.locator('.session-expanded-tip.is-unsectioned').waitFor({ state: 'visible', timeout: 3000 });
    // 模拟后台刷新：展开态绝不把 pill 回弹插回 .session-head
    await sidebar.evaluate(() => {
      window.postMessage({ __acpRefreshSidebarMeta: true }, '*');
    });
    await win.waitForTimeout(200);
    assert.equal(await flat.locator('.session-head .session-unsynced-pill, .session-head .session-unsectioned-pill').count(), 0);

    assert.deepEqual(errors, []);
  });

  it('IT-150: 有分段的 Session 默认只展开最后一段，前面分段收进「前面还有 N 段」入口，可单段或整体展开且重绘不弹回', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it150-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 'task_150',
      tasks: [
        {
          id: 'task_150',
          title: '多分段折叠入口验证',
          dialogs: [
            { id: 'dlg_topic', title: '待办', kind: 'topic' },
            { id: 'dlg_flat', title: '未分段会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: '15000002-2222-4222-8222-222222222222' },
            {
              id: 'dlg_single',
              title: '单段会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: '15000003-3333-4333-8333-333333333333',
              sections: [{ id: 'sec_only', title: '唯一分段' }]
            },
            {
              id: 'dlg_multi',
              title: '多段会话',
              kind: 'dialog',
              aiTool: 'Claude Code',
              sessionId: '15000001-1111-4111-8111-111111111111',
              sections: [
                { id: 'sec_a', title: '早期需求' },
                { id: 'sec_b', title: '中期需求' },
                { id: 'sec_c', title: '近期需求' }
              ]
            }
          ],
          nodes: [
            { id: 't_1', title: '待办草稿', promptText: '待办草稿', status: 'draft', dialogId: 'dlg_topic', parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'f_1', title: '平铺第1轮', promptText: '平铺第1轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 1 },
            { id: 'f_2', title: '平铺第2轮', promptText: '平铺第2轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 2 },
            { id: 'f_3', title: '平铺第3轮', promptText: '平铺第3轮', status: 'done', dialogId: 'dlg_flat', parentId: '', growthKind: 'main', updatedAt: now + 3 },
            { id: 's_1', title: '单段第1轮', promptText: '单段第1轮', status: 'done', dialogId: 'dlg_single', sectionId: 'sec_only', parentId: '', growthKind: 'main', updatedAt: now + 1 },
            { id: 'a_1', title: '早期第1轮', promptText: '早期第1轮', status: 'done', dialogId: 'dlg_multi', sectionId: 'sec_a', parentId: '', growthKind: 'main', updatedAt: now + 1 },
            { id: 'a_2', title: '早期第2轮', promptText: '早期第2轮', status: 'done', dialogId: 'dlg_multi', sectionId: 'sec_a', parentId: '', growthKind: 'main', updatedAt: now + 2 },
            { id: 'b_1', title: '中期第1轮', promptText: '中期第1轮', status: 'done', dialogId: 'dlg_multi', sectionId: 'sec_b', parentId: '', growthKind: 'main', updatedAt: now + 3 },
            { id: 'c_1', title: '近期第1轮', promptText: '近期第1轮', status: 'todo', dialogId: 'dlg_multi', sectionId: 'sec_c', parentId: '', growthKind: 'main', updatedAt: now + 4 },
            { id: 'c_2', title: '近期第2轮', promptText: '近期第2轮', status: 'todo', dialogId: 'dlg_multi', sectionId: 'sec_c', parentId: '', growthKind: 'main', updatedAt: now + 5 }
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
    const group = sidebar.locator('.session-group[data-group-key="dlg_multi"]');
    await group.waitFor({ state: 'visible', timeout: 5000 });
    await setSessionCardExpanded(sidebar, group, true);

    // 默认：只展开最后一段；更早分段整段不进入 DOM，只占一条汇总行
    const tailSec = group.locator('.session-section.is-tail-section');
    await tailSec.waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await tailSec.locator('.session-section-title').innerText()).includes('近期需求'));
    assert.equal(await tailSec.locator('.step-row').count(), 2);
    assert.equal(await group.locator('.session-section.is-older-section').count(), 0, '默认收起态不应渲染更早分段标题行');

    // 汇总入口：无边框按钮，一眼看出前面还有几段几条
    const summary = group.locator('.session-older-summary');
    await summary.waitFor({ state: 'visible', timeout: 3000 });
    const summaryText = await summary.innerText();
    assert.ok(summaryText.includes('前面还有 2 段'), '应标出前面还有几段');
    assert.ok(summaryText.includes('共 3 条'), '应标出前面一共几条');
    assert.equal(await summary.locator('.chev').count(), 0, '折叠开关条不应再有与分段同列的三角箭头');
    assert.equal(await summary.locator('.older-summary-line').count(), 2, '居中分割条应由左右两条细线夹住中间胶囊');
    assert.equal(await summary.locator('.older-summary-pill').count(), 1);
    assert.equal(await summary.locator('.session-older-summary-action').innerText(), '展开全部');
    assert.equal(await summary.locator('.older-summary-fold').evaluate(el => getComputedStyle(el, '::before').content), '"⋯"');
    assert.equal(await summary.evaluate(el => el.tagName), 'BUTTON');
    assert.equal(await group.locator('.session-older-group').count(), 0, '收起态只保留一条提示带，不生成展开区间');
    const summaryBtnStyle = await summary.evaluate(el => {
      const cs = getComputedStyle(el);
      return {
        borderTopWidth: cs.borderTopWidth,
        borderLeftWidth: cs.borderLeftWidth,
        borderRightWidth: cs.borderRightWidth,
        borderBottomWidth: cs.borderBottomWidth,
        background: cs.backgroundColor,
        width: cs.width,
        textAlign: cs.textAlign,
        minHeight: cs.minHeight
      };
    });
    assert.equal(summaryBtnStyle.borderTopWidth, '0px');
    assert.equal(summaryBtnStyle.borderLeftWidth, '0px');
    assert.equal(summaryBtnStyle.borderRightWidth, '0px');
    assert.equal(summaryBtnStyle.borderBottomWidth, '0px');
    assert.equal(summaryBtnStyle.background, 'rgba(0, 0, 0, 0)', '按钮本身不再有整行底色，视觉重量集中到居中胶囊');
    const pillBg = await summary.locator('.older-summary-pill').evaluate(el => getComputedStyle(el).backgroundColor);
    assert.notEqual(pillBg, 'rgba(0, 0, 0, 0)');
    assert.ok(parseFloat(summaryBtnStyle.minHeight) <= 26, '折叠提示条应保持紧凑微缩高度');
    assert.ok(summaryBtnStyle.textAlign === 'center');

    // 真点击一次即见步骤：更早分段一次性全部展开
    await summary.click();
    await group.locator('.session-section.is-older-section.is-expanded').nth(1).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section').count(), 2);
    assert.equal(await group.locator('.session-section.is-older-section.is-expanded').count(), 2);
    assert.equal(await group.locator('.session-section.is-older-section .step-row').count(), 3);
    assert.ok((await summary.innerText()).includes('收起前面 2 段'));
    assert.equal(await summary.locator('.session-older-summary-action').count(), 0, '展开态不再保留右侧独立动作列');
    assert.equal(await summary.locator('.older-summary-fold').evaluate(el => getComputedStyle(el, '::before').content), '"▴"');
    // 展开态：控制条与更早分段同处一个轻量容器区间，且与下方当前分段用底线区隔。
    const olderGroup = group.locator('.session-older-group.is-expanded');
    assert.equal(await olderGroup.count(), 1, '展开态应生成唯一的更早分段容器区间');
    assert.equal(await olderGroup.locator('.session-older-summary').count(), 1);
    assert.equal(await olderGroup.locator('.session-section.is-older-section').count(), 2);
    assert.equal(await olderGroup.locator('.step-row').count(), 3);
    const olderGroupStyle = await olderGroup.evaluate(el => {
      const cs = getComputedStyle(el);
      return {
        borderTopWidth: cs.borderTopWidth,
        borderLeftWidth: cs.borderLeftWidth,
        borderRightWidth: cs.borderRightWidth,
        borderBottomWidth: cs.borderBottomWidth,
        background: cs.backgroundColor,
        guideWidth: getComputedStyle(el, '::before').width
      };
    });
    assert.equal(olderGroupStyle.borderTopWidth, '0px', '历史区不套四周框线，避免框中框');
    assert.equal(olderGroupStyle.borderLeftWidth, '0px');
    assert.equal(olderGroupStyle.borderRightWidth, '0px');
    assert.equal(olderGroupStyle.borderBottomWidth, '1px', '仅保留底部 1px 分割线与当前分段区隔');
    assert.equal(olderGroupStyle.guideWidth, '2px', '左侧引导线用内嵌伪元素绘制');
    assert.notEqual(olderGroupStyle.background, 'rgba(0, 0, 0, 0)');

    // 展开期间仍可单独收起/展开某个更早分段
    const secA = group.locator('.session-section[data-section-id="sec_a"]');
    await secA.locator('.session-section-head').click();
    await group.locator('.session-section[data-section-id="sec_a"].is-collapsed').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section.is-expanded').count(), 1);
    assert.equal(await group.locator('.session-section.is-older-section .step-row').count(), 1);
    await secA.locator('.session-section-head').click();
    await group.locator('.session-section[data-section-id="sec_a"].is-expanded').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section .step-row').count(), 3);

    // 重绘不弹回：收起再展开整个 Session，更早分段仍保持容器展开与各段状态
    await setSessionCardExpanded(sidebar, group, false);
    await setSessionCardExpanded(sidebar, group, true);
    await group.locator('.session-section.is-older-section.is-expanded').nth(1).waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section.is-expanded').count(), 2);

    // 再点一次汇总整体折回 1 行：更早分段再次从 DOM 消失
    await group.locator('.session-older-summary').click();
    await group.locator('.session-older-summary.is-collapsed').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await group.locator('.session-section.is-older-section').count(), 0);
    assert.equal(await group.locator('.session-section.is-older-section .step-row').count(), 0);
    assert.equal(await group.locator('.session-older-group').count(), 0, '折回后展开区间应整体消失');
    assert.equal(await group.locator('.session-older-summary .chev').count(), 0);

    // 没有分段的 Session：不出现折叠入口，全部平铺
    const flat = sidebar.locator('.session-group[data-group-key="dlg_flat"]');
    await setSessionCardExpanded(sidebar, flat, true);
    await flat.locator('.step-row').first().waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await flat.locator('.step-row').count(), 3);
    assert.equal(await flat.locator('.session-section').count(), 0);
    assert.equal(await flat.locator('.session-older-summary').count(), 0);

    // 只有 1 个分段的 Session：不出现汇总行，唯一段落直接展示
    const single = sidebar.locator('.session-group[data-group-key="dlg_single"]');
    await setSessionCardExpanded(sidebar, single, true);
    await single.locator('.step-row').first().waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await single.locator('.step-row').count(), 1);
    assert.equal(await single.locator('.session-section.is-tail-section').count(), 1);
    assert.equal(await single.locator('.session-older-summary').count(), 0);

    assert.deepEqual(errors, []);
  });

  it('IT-174: 左栏 Session 默认按最近活跃降序排列（含异步实况重排与已归档列表），且收起灰字始终显示该 Session 最近一条用户指令', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it174-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const logsDir = path.join(tmpHome, 'it174-logs');
    fs.mkdirSync(logsDir, { recursive: true });

    const writeAgyLog = (fileName: string, userPrompts: string[], mtimeMs: number) => {
      const filePath = path.join(logsDir, fileName);
      const lines = userPrompts.flatMap((text, idx) => [
        JSON.stringify({ type: 'USER_INPUT', step_index: idx * 2 + 1, timestamp: new Date(mtimeMs - (userPrompts.length - idx) * 60000).toISOString(), content: text }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: idx * 2 + 2, timestamp: new Date(mtimeMs - (userPrompts.length - idx) * 60000 + 5000).toISOString(), content: '已收到' })
      ]);
      fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
      const sec = mtimeMs / 1000;
      fs.utimesSync(filePath, sec, sec);
      return filePath;
    };

    const now = Date.now();
    // 故意在 task.dialogs 中把旧会话放前面、最新会话放后面，验证默认按最近活跃降序重排
    const logOld = writeAgyLog('sess-old.jsonl', ['早期问题：初始化项目结构'], now - 3 * 3600_000);
    const logMid = writeAgyLog(
      'sess-mid.jsonl',
      ['第一条：搭建页面框架', '如果我要只看软件批注呢，好像每个筛选条件都要点'],
      now - 1 * 3600_000
    );
    const logFresh = writeAgyLog(
      'sess-fresh.jsonl',
      ['先导入旧记录', '原日志里刚发的新指令：请顺便把导出按钮也对齐'],
      now - 5 * 60_000
    );
    const logArchOld = writeAgyLog('sess-arch-old.jsonl', ['归档较早的会话指令'], now - 20 * 3600_000);
    const logArchNew = writeAgyLog('sess-arch-new.jsonl', ['归档较新的会话指令'], now - 2 * 3600_000);

    const seed = {
      version: 2,
      activeTaskId: 'task_174',
      tasks: [
        {
          id: 'task_174',
          title: 'IT-174 活跃排序与最近指令预览',
          dialogs: [
            { id: 'dlg_topic_174', title: '待办池', kind: 'topic', sessionId: '' },
            {
              id: 'dlg_old',
              title: '较早的会话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: '17400001-1111-4111-8111-111111111111',
              logFilePath: logOld,
              lastActiveAt: now - 3 * 3600_000
            },
            {
              id: 'dlg_mid',
              title: '已分段且改短标题会话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: '17400002-2222-4222-8222-222222222222',
              logFilePath: logMid,
              lastActiveAt: now - 1 * 3600_000,
              outlineAppliedAt: now - 10_000,
              outlineNodeCount: 2,
              outlineNodeIds: ['n_mid_1', 'n_mid_2'],
              sections: [
                { id: 'sec_m1', title: '框架搭建' },
                { id: 'sec_m2', title: '批注筛选优化分段名' }
              ]
            },
            {
              id: 'dlg_fresh',
              title: '最近活跃但未补录会话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: '17400003-3333-4333-8333-333333333333',
              logFilePath: logFresh,
              lastActiveAt: now - 5 * 60_000
            },
            {
              id: 'dlg_arch_old',
              title: '较早归档会话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: '17400004-4444-4444-8444-444444444444',
              logFilePath: logArchOld,
              archived: true,
              lastActiveAt: now - 20 * 3600_000
            },
            {
              id: 'dlg_arch_new',
              title: '较新归档会话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: '17400005-5555-4555-8555-555555555555',
              logFilePath: logArchNew,
              archived: true,
              lastActiveAt: now - 2 * 3600_000
            }
          ],
          nodes: [
            { id: 'n_topic_1', title: '待办项', promptText: '待办项', status: 'draft', dialogId: 'dlg_topic_174', parentId: '', growthKind: 'main', updatedAt: now },
            { id: 'n_old_1', title: '早期问题', promptText: '早期问题：初始化项目结构', status: 'done', isSentLocked: true, dialogId: 'dlg_old', parentId: '', growthKind: 'main', updatedAt: now - 1000 },
            { id: 'n_mid_1', title: '短标题1', promptText: '第一条：搭建页面框架', status: 'done', isSentLocked: true, dialogId: 'dlg_mid', sectionId: 'sec_m1', parentId: '', growthKind: 'main', updatedAt: now - 900 },
            { id: 'n_mid_2', title: 'AI概括短标题', promptText: '如果我要只看软件批注呢，好像每个筛选条件都要点', status: 'done', isSentLocked: true, dialogId: 'dlg_mid', sectionId: 'sec_m2', parentId: '', growthKind: 'main', updatedAt: now - 800 },
            { id: 'n_fresh_1', title: '先导入旧记录', promptText: '先导入旧记录', status: 'done', isSentLocked: true, dialogId: 'dlg_fresh', parentId: '', growthKind: 'main', updatedAt: now - 5000 },
            { id: 'n_arch_old_1', title: '归档旧', promptText: '归档较早的会话指令', status: 'done', isSentLocked: true, dialogId: 'dlg_arch_old', parentId: '', growthKind: 'main', updatedAt: now - 4000 },
            { id: 'n_arch_new_1', title: '归档新', promptText: '归档较新的会话指令', status: 'done', isSentLocked: true, dialogId: 'dlg_arch_new', parentId: '', growthKind: 'main', updatedAt: now - 3000 }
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

    // 1. 等待异步 liveMeta 加载完成：未补录的 dlg_fresh 灰字应更新为原日志最新用户指令
    await sidebar.waitForFunction(() => {
      const el = document.querySelector('.session-group[data-group-key="dlg_fresh"] .session-preview-text');
      return Boolean(el && (el.textContent || '').includes('请顺便把导出按钮也对齐'));
    }, undefined, { timeout: 8000 });

    // 2. 验证活跃 Session 默认按最近活跃降序排列：dlg_fresh -> dlg_mid -> dlg_old
    const activeSessionKeys = await sidebar.locator('.session-group:not(.is-topic):not(.is-archived)').evaluateAll(
      (els) => els.map((el) => el.getAttribute('data-group-key'))
    );
    assert.deepEqual(activeSessionKeys, ['dlg_fresh', 'dlg_mid', 'dlg_old']);

    // 3. 验证已分段且有 AI 短标题的 dlg_mid，收起灰字显示最近一条用户原始指令，而非分段名或 AI 短标题
    const midPreview = sidebar.locator('.session-group[data-group-key="dlg_mid"] .session-collapsed-preview');
    assert.equal((await midPreview.locator('.session-preview-label').innerText()).trim(), '↳');
    assert.equal(
      (await midPreview.locator('.session-preview-text').innerText()).trim(),
      '如果我要只看软件批注呢，好像每个筛选条件都要点'
    );

    // 4. 验证右键 Session 不再出现手动上下移动/按分排序入口
    await sidebar.locator('.session-head[data-group-key="dlg_mid"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await sidebar.locator('#row-context-menu [data-ctx-action="group-move-top"], #row-context-menu [data-ctx-action="group-sort-score"]').count(), 0);
    await sidebar.locator('.tree-scroll').click({ position: { x: 4, y: 4 } });

    // 5. 模拟 dlg_old 刚刚发了最新一条指令并更新 mtime -> 刷新 liveMeta 后 dlg_old 应自动浮到最顶，灰字同步更新
    writeAgyLog('sess-old.jsonl', ['早期问题：初始化项目结构', '最新追加：把会话列表置顶逻辑也验证一下'], now + 30_000);
    await win.waitForTimeout(3200);
    await sidebar.evaluate(() => {
      window.postMessage({ __acpRefreshSidebarMeta: true }, '*');
    });
    await sidebar.waitForFunction(() => {
      const first = document.querySelector('.session-group:not(.is-topic):not(.is-archived)');
      const txt = first?.querySelector('.session-preview-text')?.textContent || '';
      return first?.getAttribute('data-group-key') === 'dlg_old' && txt.includes('把会话列表置顶逻辑也验证一下');
    }, undefined, { timeout: 10000 });

    const reorderedKeys = await sidebar.locator('.session-group:not(.is-topic):not(.is-archived)').evaluateAll(
      (els) => els.map((el) => el.getAttribute('data-group-key'))
    );
    assert.deepEqual(reorderedKeys, ['dlg_old', 'dlg_fresh', 'dlg_mid']);

    // 6. 切到已归档页签，验证已归档 Session 同样按最近活跃降序排列：dlg_arch_new -> dlg_arch_old
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"]').click();
    await sidebar.locator('.archived-list .session-group').first().waitFor({ state: 'visible', timeout: 5000 });
    const archivedSessionKeys = await sidebar.locator('.archived-list .session-group:not(.is-topic)').evaluateAll(
      (els) => els.map((el) => el.getAttribute('data-group-key'))
    );
    assert.deepEqual(archivedSessionKeys, ['dlg_arch_new', 'dlg_arch_old']);

    assert.deepEqual(errors, []);
  });

  it('IT-181: 外壳快捷搜索浮层（列表保活、预览高亮、只读复制、已归档定位与四页 Cmd+F 唤醒）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it181-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const seed = {
      version: 2,
      activeTaskId: 't_qs',
      tasks: [
        {
          id: 't_qs',
          title: '快捷搜索体验回归主题',
          createdAt: now - 120_000,
          updatedAt: now,
          dialogs: [
            {
              id: 'dlg_qs_main',
              kind: 'dialog',
              title: '排查输入卡顿链路',
              aiTool: 'Antigravity',
              sessionId: 'qs-main-0001',
              realNeed: '优先保证星云摘要检索顺手，只读复制绝不误改草稿状态。',
              contextSummary: '已完成搜索浮层与跨页签定位收口，待补回归断言。',
              sections: [
                { id: 'sec_qs_1', title: '定位与复现' },
                { id: 'sec_qs_2', title: '收口与验证' }
              ],
              outlineAppliedAt: now - 10_000,
              outlineNodeIds: ['n_qs_1', 'n_qs_2', 'n_qs_3'],
              lastActiveAt: now - 1000,
              createdAt: now - 90_000,
              updatedAt: now - 1000
            },
            {
              id: 'dlg_qs_archived',
              kind: 'dialog',
              title: '已归档旧版搜索收口',
              aiTool: 'Antigravity',
              sessionId: 'qs-arch-0002',
              archived: true,
              outlineAppliedAt: now - 20_000,
              outlineNodeIds: ['n_qs_arch'],
              lastActiveAt: now - 5000,
              createdAt: now - 90_000,
              updatedAt: now - 5000
            },
            {
              id: 'dlg_qs_topic',
              kind: 'topic',
              title: '待办池',
              sessionId: '',
              createdAt: now - 90_000,
              updatedAt: now - 500
            }
          ],
          nodes: [
            {
              id: 'n_qs_1',
              title: '复现长正文输入卡顿',
              promptText: '请梳理详情页长正文输入卡顿链路（星尘链路）：\n1. 检查打字时是否触发全量状态广播\n2. 确认左侧列表不在输入时整树重绘',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_qs_main',
              sectionId: 'sec_qs_1',
              sessionId: 'qs-main-0001',
              parentId: '',
              growthKind: 'main',
              createdAt: now - 80_000,
              updatedAt: now - 3000
            },
            {
              id: 'n_qs_2',
              title: '补全快捷搜索回归测试',
              promptText: '补充快捷搜索的防复发回归测试，覆盖回响断言与只读复制链路。\n第二条要求：验证左侧列表滚动现场保持不动，且右侧预览完整展示正文。',
              waitingNotes: '等待期补充：别忘了覆盖已归档对话和草稿的定位。',
              tags: ['搜索', '回归'],
              status: 'waiting',
              isSentLocked: true,
              dialogId: 'dlg_qs_main',
              sectionId: 'sec_qs_2',
              sessionId: 'qs-main-0001',
              parentId: '',
              growthKind: 'main',
              createdAt: now - 70_000,
              updatedAt: now - 2000
            },
            {
              id: 'n_qs_3',
              title: '整理跨页签定位结论',
              promptText: '整理跨页签定位结论并抄送星尘链路。',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_qs_main',
              sectionId: 'sec_qs_2',
              sessionId: 'qs-main-0001',
              parentId: '',
              growthKind: 'main',
              createdAt: now - 60_000,
              updatedAt: now - 1500
            },
            {
              id: 'n_qs_arch',
              title: '归档旧占屏搜索',
              promptText: '彻底清理旧占屏搜索渲染与样式，旧占屏搜索也出现在归档记录里。',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_qs_archived',
              sessionId: 'qs-arch-0002',
              parentId: '',
              growthKind: 'main',
              createdAt: now - 60_000,
              updatedAt: now - 5000
            },
            {
              id: 'n_qs_draft',
              title: '草稿待打磨指令',
              promptText: '草稿待打磨：草稿只读复制不应锁定状态，也不应把草稿变成等待回复。',
              status: 'draft',
              isSentLocked: false,
              dialogId: 'dlg_qs_topic',
              sessionId: '',
              parentId: '',
              growthKind: 'main',
              createdAt: now - 50_000,
              updatedAt: now - 500
            }
          ],
          unexpectedItems: []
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
    const modKey = process.platform === 'darwin' ? 'Meta+f' : 'Control+f';
    const qsModal = win.locator('#modal-quick-search');
    const qsInput = win.locator('#qs-search-input');

    // 1. 顶栏搜索入口保持干净搜索框外观且默认浮层关闭
    const trigger = sidebar.locator('#task-search-trigger');
    await trigger.waitFor({ state: 'visible', timeout: 8000 });
    const triggerText = await trigger.innerText();
    assert.ok(triggerText.includes('搜索对话内容或备注'), `入口应保持统一搜索文案，实得：${triggerText}`);
    assert.ok(triggerText.includes('⌘F'), '入口应带静默 ⌘F 提示');
    assert.equal(await qsModal.isVisible(), false, '初始不应显示快捷搜索浮层');

    // 2. 打开搜索输入关键词期间，底层主列表与筛选页签 DOM 不被替换；Esc 秒关后滚动现场原样保留
    await sidebar.evaluate(() => {
      const sc = document.querySelector('.tree-scroll') as HTMLElement | null;
      if (sc) sc.scrollTop = 24;
      (window as unknown as { __qsRefs?: { bar: Element | null; sc: Element | null } }).__qsRefs = {
        bar: document.querySelector('.board-filter-bar'),
        sc: document.querySelector('.tree-scroll')
      };
    });
    const beforeUnderlying = await sidebar.evaluate(() => {
      const refs = (window as unknown as { __qsRefs?: { bar: Element | null; sc: Element | null } }).__qsRefs;
      const sc = document.querySelector('.tree-scroll') as HTMLElement | null;
      return {
        scrollTop: sc ? sc.scrollTop : 0,
        activeTab: document.querySelector('.board-filter-tab.active')?.getAttribute('data-filter') || '',
        same: Boolean(refs && refs.bar === document.querySelector('.board-filter-bar') && refs.sc === document.querySelector('.tree-scroll'))
      };
    });
    assert.equal(beforeUnderlying.same, true, '前置主列表 DOM 引用应有效');

    await trigger.click();
    await qsModal.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.evaluate(() => document.activeElement?.id), 'qs-search-input', '打开浮层应自动聚焦搜索框');
    await qsInput.fill('回响断言');
    await win.locator('#qs-list .qs-item-node').first().waitFor({ state: 'visible', timeout: 5000 });
    const duringUnderlying = await sidebar.evaluate(() => {
      const refs = (window as unknown as { __qsRefs?: { bar: Element | null; sc: Element | null } }).__qsRefs;
      return {
        same: Boolean(refs && refs.bar === document.querySelector('.board-filter-bar') && refs.sc === document.querySelector('.tree-scroll')),
        activeTab: document.querySelector('.board-filter-tab.active')?.getAttribute('data-filter') || ''
      };
    });
    assert.equal(duringUnderlying.same, true, '搜索输入期间底层主列表 DOM 不得被替换');
    assert.equal(duringUnderlying.activeTab, beforeUnderlying.activeTab, '搜索期间筛选页签不得被重置');

    await win.keyboard.press('Escape');
    await qsModal.waitFor({ state: 'hidden', timeout: 5000 });
    const afterUnderlying = await sidebar.evaluate(() => {
      const refs = (window as unknown as { __qsRefs?: { bar: Element | null; sc: Element | null } }).__qsRefs;
      const sc = document.querySelector('.tree-scroll') as HTMLElement | null;
      return {
        scrollTop: sc ? sc.scrollTop : 0,
        activeTab: document.querySelector('.board-filter-tab.active')?.getAttribute('data-filter') || '',
        same: Boolean(refs && refs.bar === document.querySelector('.board-filter-bar') && refs.sc === document.querySelector('.tree-scroll'))
      };
    });
    assert.equal(afterUnderlying.same, true, 'Esc 关闭后底层主列表仍保持原 DOM 节点');
    assert.equal(afterUnderlying.activeTab, beforeUnderlying.activeTab, 'Esc 关闭后筛选页签保持不变');
    assert.equal(afterUnderlying.scrollTop, beforeUnderlying.scrollTop, 'Esc 关闭后底层滚动位置应原封不动');

    // 3. 再次打开保留上次搜索词并全选
    await win.keyboard.press(modKey);
    await qsModal.waitFor({ state: 'visible', timeout: 5000 });
    const retained = await win.evaluate(() => {
      const inp = document.getElementById('qs-search-input') as HTMLInputElement;
      return { value: inp.value, start: inp.selectionStart, end: inp.selectionEnd };
    });
    assert.equal(retained.value, '回响断言', '再次打开应保留上次搜索词');
    assert.equal(retained.start, 0, '再次打开搜索词应全选（起始位置为 0）');
    assert.equal(retained.end, retained.value.length, '再次打开搜索词应全选（结束位置为末尾）');

    // 4. 单击左侧需求指令：浮层不关闭，右侧预览完整正文、命中高亮、等待期补充与前后轮脉络
    await qsInput.fill('回响断言');
    const hitNodeItem = win.locator('#qs-list .qs-item-node').first();
    await hitNodeItem.waitFor({ state: 'visible', timeout: 5000 });
    const searchSectionLabels = await win.locator('#qs-list .qs-section-label').allInnerTexts();
    assert.equal(searchSectionLabels.length, 1, '搜索结果只保留单段');
    assert.ok(searchSectionLabels[0].includes('搜索结果') && !searchSectionLabels[0].includes('最近记录'), `不再展示独立对话分组，实得：${searchSectionLabels[0]}`);
    await hitNodeItem.click();
    assert.equal(await qsModal.isVisible(), true, '单击左侧结果应停留在搜索浮层内');
    const nodePreviewText = await win.locator('#qs-preview').innerText();
    assert.ok(nodePreviewText.includes('补全快捷搜索回归测试'), `预览应展示短标题，实得：${nodePreviewText}`);
    assert.ok(nodePreviewText.includes('第二条要求：验证左侧列表滚动现场保持不动，且右侧预览完整展示正文。'), '预览应展示完整正文');
    assert.ok(nodePreviewText.includes('等待期补充：别忘了覆盖已归档对话和草稿的定位。'), '预览应展示等待期补充');
    assert.ok(nodePreviewText.includes('上一轮') && nodePreviewText.includes('下一轮'), '预览应提供前后轮脉络入口');
    const hitMarks = await win.locator('#qs-preview mark.qs-hl').allInnerTexts();
    assert.ok(hitMarks.some((t) => t.includes('回响断言')), `右侧预览应对命中词高亮，实得：${hitMarks.join('|')}`);
    assert.equal(await win.locator('#qs-preview [data-qs-action="primary"]').innerText(), '打开详情 ↵');
    assert.ok((await win.locator('#qs-preview .qs-action-bar').innerText()).includes('在列表定位'));
    assert.ok((await win.locator('#qs-preview .qs-action-bar').innerText()).includes('复制内容'));
    assert.ok(!(await win.locator('#qs-preview .qs-action-bar').innerText()).includes('分屏对照'), '分屏对照入口应已下线');

    // 前后轮脉络：点击上一轮直接切预览到同对话上一轮，再点下一轮切回
    await win.locator('#qs-preview .qs-turn-link', { hasText: '上一轮' }).click();
    assert.ok((await win.locator('#qs-preview').innerText()).includes('星尘链路'), '点击上一轮应切到上一轮正文预览');
    await win.locator('#qs-preview .qs-turn-link', { hasText: '下一轮' }).click();
    assert.ok((await win.locator('#qs-preview').innerText()).includes('回响断言'), '点击下一轮应切回当前轮预览');

    // 4.5 仅命中等待期补充的关键词：左侧片段带「补充：」轻标，右侧等待期补充块高亮
    await qsInput.fill('覆盖已归档对话');
    await win.locator('#qs-list .qs-item-node').first().waitFor({ state: 'visible', timeout: 5000 });
    const waitingHitItem = win.locator('#qs-list .qs-item-node').first();
    assert.ok((await waitingHitItem.innerText()).includes('备注：'), '命中备注说明时左侧片段应带「备注：」轻标');
    await waitingHitItem.click();
    assert.ok((await win.locator('#qs-preview .qs-waiting-body').innerText()).includes('覆盖已归档对话'));
    const waitingMarks = await win.locator('#qs-preview .qs-waiting-body mark.qs-hl').allInnerTexts();
    assert.ok(waitingMarks.some((t) => t.includes('覆盖已归档对话')), '等待期补充块应对命中词高亮');

    // 5. 回车关闭搜索并滑出右侧详情抽屉
    await qsInput.focus();
    await win.keyboard.press('Enter');
    await qsModal.waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => Boolean(document.getElementById('workbench')?.classList.contains('is-sessions-inspect')), undefined, { timeout: 5000 });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(detail, 'detail frame should exist');
    await detail.locator('body').waitFor({ state: 'visible', timeout: 5000 });
    await detail.waitForFunction(() => (document.body.innerText || '').includes('回响断言'), undefined, { timeout: 5000 });
    const detailEditor = detail.locator('#doc-waiting-textarea, #doc-prompt-textarea, #doc-sent-edit-textarea').first();
    await detailEditor.waitFor({ state: 'visible', timeout: 5000 });

    // 6. 详情页 <textarea> 聚焦时按 Cmd/Ctrl+F 也能呼出外壳快捷搜索
    await detailEditor.click();
    await detailEditor.press(modKey);
    await qsModal.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.evaluate(() => document.getElementById('modal-quick-search')?.classList.contains('hidden')), false, '详情页聚焦输入框按 Cmd/Ctrl+F 应打开外壳快捷搜索');
    await win.keyboard.press('Escape');
    await qsModal.waitFor({ state: 'hidden', timeout: 5000 });

    // 7. 搜索草稿节点 -> 点击「复制指令」走只读复制，不改草稿状态与锁定标记
    await win.keyboard.press(modKey);
    await qsModal.waitFor({ state: 'visible', timeout: 5000 });
    await qsInput.fill('草稿只读复制');
    await win.locator('#qs-list .qs-item-node').first().waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#qs-list .qs-item-node').first().click();
    assert.ok((await win.locator('#qs-preview').innerText()).includes('草稿待打磨指令'));
    await win.locator('#qs-preview [data-qs-action="copy-prompt"]').click();
    await win.waitForTimeout(300);
    const clipboardText = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(clipboardText.includes('草稿只读复制'), `只读复制应写入完整指令，实得：${clipboardText}`);
    const diskAfterCopy = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const draftNodeOnDisk = diskAfterCopy.tasks[0].nodes.find((n: { id: string }) => n.id === 'n_qs_draft');
    assert.equal(draftNodeOnDisk.status, 'draft', '只读复制不得把草稿改成等待回复');
    assert.notEqual(draftNodeOnDisk.isSentLocked, true, '只读复制不得锁定草稿为已发');
    assert.equal(await qsModal.isVisible(), true, '点击复制指令后浮层可继续查看');
    await win.keyboard.press('Escape');
    await qsModal.waitFor({ state: 'hidden', timeout: 5000 });

    // 8. 搜索数据源严格收窄：仅对话标题、摘要或 Session ID 出现的词不得命中，左侧不出现「对话」分组
    await win.keyboard.press(modKey);
    await qsModal.waitFor({ state: 'visible', timeout: 5000 });
    for (const nonPromptKeyword of ['排查输入卡顿链路', '星云摘要', '已完成搜索浮层', 'qs-main-0001']) {
      await qsInput.fill(nonPromptKeyword);
      assert.equal(await win.locator('#qs-list .qs-item').count(), 0, `对话标题/摘要/Session ID 关键词不应命中：${nonPromptKeyword}`);
      assert.equal(await win.locator('#qs-list .qs-item-dialog').count(), 0, '不应渲染独立对话结果项');
      assert.equal(await win.locator('#qs-list .qs-section-label').count(), 0, '无命中时不应出现任何分组');
      assert.ok(!(await win.locator('#qs-list').innerText()).includes('最近记录'), '左侧列表不应出现独立对话分组');
      await win.locator('#qs-list .qs-empty').waitFor({ state: 'visible', timeout: 3000 });
    }
    await win.keyboard.press('Escape');
    await qsModal.waitFor({ state: 'hidden', timeout: 5000 });

    // 9. 已归档需求指令点击「在列表定位」自动切到已归档页签并聚焦目标
    await win.keyboard.press(modKey);
    await qsModal.waitFor({ state: 'visible', timeout: 5000 });
    await qsInput.fill('旧占屏搜索');
    await win.locator('#qs-list .qs-item-node').first().waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#qs-list .qs-item-node').first().click();
    assert.ok((await win.locator('#qs-preview').innerText()).includes('已归档'), '已归档需求预览应带已归档轻标');
    await win.locator('#qs-preview [data-qs-action="locate"]').click();
    await qsModal.waitFor({ state: 'hidden', timeout: 5000 });
    await sidebar.locator('[data-action="set-session-filter"][data-filter="archived"].active').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.step-row[data-node-id="n_qs_arch"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(
      await sidebar.locator('.session-group[data-group-key="dlg_qs_archived"] .step-row[data-node-id="n_qs_arch"].selected').count(),
      1,
      '定位已归档需求时应选中并展开所属已归档对话'
    );

    assert.deepEqual(errors, []);
  });
});
