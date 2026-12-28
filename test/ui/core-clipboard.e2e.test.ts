import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  UI_WAIT_MS,
  cleanupE2eResources,
  clickSessionContextAction,
  closeInspector,
  firstPlannerWindow,
  launchPlannerApp,
  openNodeDetail,
  openSessionContextMenu,
  openSessionOverview,
  setSessionCardExpanded,
  tempDirs,
  waitForCondition,
  waitForPlannerReady,
  waitForSidebarLayoutSettled,
  waitForTabViewActive,
} from './e2eHelpers';

afterEach(cleanupE2eResources);

describe('Electron 桌面端核心流程、AI 工具配置与剪贴板联动 E2E 测试', () => {
  it('启动桌面端、新建任务、写待办并复制锁定、打开对话总览页、导出 Markdown 与切换明暗主题均零报错', async () => {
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
    const isWindowVisibleInSilentTest = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((w) => w.isVisible())
    );
    assert.equal(isWindowVisibleInSilentTest, false, 'E2E test BrowserWindow must stay hidden (show: false)');

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar, 'sidebar iframe should be mounted');
    assert.ok(detail, 'detail iframe should be mounted');

    // 1. Click "＋ 新建任务" in topbar and submit via in-app InputBox modal
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('桌面版全链路验证任务');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });

    await win.locator('#topbar-task-title').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForFunction(() => {
      const el = document.getElementById('topbar-task-title');
      return Boolean(el && el.textContent && el.textContent.includes('桌面版全链路验证任务'));
    }, undefined, { timeout: 5000 });
    const selectedTaskText = await win.locator('#topbar-task-title').innerText();
    assert.ok(selectedTaskText.includes('桌面版全链路验证任务'), `expected new task in topbar, got ${selectedTaskText}`);
    assert.equal(await sidebar.locator('.task-select').count(), 0, 'sidebar must not duplicate topbar task switcher');

    // 2. Switch to 「草稿箱」: empty stage shown -> click 「＋ 新建草稿」 -> write prompt in detail editor, copy without locking
    await win.locator('#btn-mode-drafts').click();
    await win.locator('#drafts-empty-stage').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-drafts-empty-create').click();
    await sidebar.locator('.session-group.is-topic .step-row').first().waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('请帮我验证独立桌面应用的核心写作和复制流程');
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(200);
    assert.ok((await app.evaluate(({ clipboard }) => clipboard.readText())).includes('请帮我验证独立桌面应用的核心写作和复制流程'), '复制草稿应写入剪贴板');
    assert.equal(await detail.locator('.sent-card').count(), 0, '复制草稿不应锁定为已发卡片');
    await detail.locator('#doc-prompt-textarea').fill('请帮我验证独立桌面应用的核心写作和复制流程（复制后仍可继续编辑）');
    assert.ok((await detail.locator('#doc-prompt-textarea').inputValue()).includes('复制后仍可继续编辑'), '复制后草稿正文仍可直接编辑');
    await detail.locator('#doc-prompt-textarea').fill('请帮我验证独立桌面应用的核心写作和复制流程');
    assert.equal(await detail.locator('[data-action="expand-node-note"]').count(), 0, '草稿箱编辑区不应再展示「添加备注」按钮');
    assert.equal(await detail.locator('#doc-waiting-textarea').count(), 0, '无历史备注的草稿不应渲染备注编辑框');

    // 3. Open unified Theme Page from Topbar "🗂 本主题" button, switch to Archive & Directories mode, verify single profile card, add multiple labeled project links
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(400);
    const taskDetailFrame = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetailFrame, 'taskDetail iframe should be mounted');

    await taskDetailFrame.locator('#td-title-input').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await taskDetailFrame.locator('.td-card').count(), 1, 'Unified taskDetail archive view should render a single card');
    assert.equal(await taskDetailFrame.locator('.td-mode-tab').count(), 0, 'IT-205: obsolete top underline tabs must be replaced by left-right nav');
    assert.equal(await taskDetailFrame.locator('.td-left .td-nav-item').count(), 2, 'IT-205: taskDetail left sidebar must offer 2 fixed nav items (基本信息与文件夹 | 快捷指令与最近文件)');
    assert.equal(await taskDetailFrame.locator('#td-open-studio-btn').count(), 0, 'Obsolete Studio button must be removed');
    assert.equal(await taskDetailFrame.locator('#td-studio-summary-card').count(), 0);
    assert.equal(await taskDetailFrame.locator('#td-product-ai-section').count(), 0);
    assert.equal(await taskDetailFrame.locator('#td-desc-input').count(), 0);
    // AI 库槽位：只有一行路径输入，不再有备注名称框
    assert.equal(await taskDetailFrame.locator('[data-link-idx="0"][data-link-part="title"]').count(), 0, 'AI 库槽位不应展示备注名称输入框');
    await taskDetailFrame.locator('[data-ai-slot] [data-link-role="ai"][data-link-part="path"]').fill('/tmp/demo-src');
    await taskDetailFrame.locator('[data-action="add-project-link"]').click();
    await taskDetailFrame.locator('[data-link-idx="1"][data-link-part="path"]').waitFor({ state: 'visible', timeout: 5000 });
    // Real user pause (>350ms after adding an empty row) must NOT cause backend reconcileState to wipe row 1
    await win.waitForTimeout(350);
    assert.equal(await taskDetailFrame.locator('[data-link-row="1"]').count(), 1, 'empty draft row 1 must stay visible after pause');
    await taskDetailFrame.locator('[data-link-idx="1"][data-link-part="title"]').fill('规范');
    await taskDetailFrame.locator('[data-link-idx="1"][data-link-part="path"]').fill('/tmp/demo-specs');
    await taskDetailFrame.locator('[data-link-idx="1"][data-link-part="path"]').blur();
    await win.waitForTimeout(300);
    assert.equal(await taskDetailFrame.locator('#td-save-status').innerText(), '✓ 已自动保存');

    // Also verify adding row 2 and completing via pickedTaskProjectPath preserves all rows & saves to disk
    await taskDetailFrame.locator('[data-action="add-project-link"]').click();
    await taskDetailFrame.locator('[data-link-idx="2"][data-link-part="path"]').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(350);
    const longPickedPath = '/Users/demo/Documents/workspace/scripts-and-very-long-parent-directory/sub-target-project';
    await taskDetailFrame.evaluate((pickedPath) => {
      const taskTitleEl = document.getElementById('td-title-input');
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'pickedTaskProjectPath',
          linkIndex: 2,
          path: pickedPath
        }
      }));
      void taskTitleEl;
    }, longPickedPath);
    await win.waitForTimeout(300);
    const overflowMetrics = await taskDetailFrame.locator('[data-link-row="2"] .proj-link-path-wrap').evaluate((wrap) => {
      const disp = wrap.querySelector('.proj-link-path-display');
      const input = wrap.querySelector('.proj-link-path-input');
      return {
        hasOverflowClass: wrap.classList.contains('is-overflow-left'),
        scrollLeft: disp ? disp.scrollLeft : 0,
        scrollWidth: disp ? disp.scrollWidth : 0,
        clientWidth: disp ? disp.clientWidth : 0,
        title: input ? input.getAttribute('title') : ''
      };
    });
    assert.equal(overflowMetrics.title, longPickedPath);
    assert.ok(overflowMetrics.hasOverflowClass, 'long directory path must show left-overflow indicator');
    assert.ok(overflowMetrics.scrollLeft > 0, 'long directory path overlay must scroll to rightmost tail');

    // Sidebar should NOT bloat with directory chips; Topbar 目录 button shows count 3 & dropdown list
    assert.equal(await sidebar.locator('.task-project-jump-btn').count(), 0);
    await win.waitForFunction(() => document.getElementById('btn-task-projects')?.textContent?.trim() === '文件夹 3', undefined, { timeout: 5000 });
    await win.locator('#btn-task-projects').click();
    await win.locator('#project-links-popover').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#project-links-popover .dd-item[title]').count(), 3);
    await win.locator('body').click({ position: { x: 4, y: 4 } });

    // Also open Dialog Overview tab from sidebar (explicitly target main Session group)
    await win.locator('#btn-mode-sessions').click();
    await openSessionOverview(win, sidebar, sidebar.locator('.session-group.is-main'));
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(400);
    const dialogFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dialogFrame, 'dialog overview iframe should be mounted');
    const overviewText = await dialogFrame.locator('body').innerText();
    assert.ok(!overviewText.includes('所属 AI 工具') && overviewText.includes('本地对话文件'), 'dialog overview should omit removed AI client picker and render Session profile cleanly');

    // 3.5 单视图收口：不再展示多标签栏 / 分屏按钮 / 新建空白标签页 / 固定标签
    assert.equal(await win.locator('.tab-bar, .pane-header-col').count(), 0, '多标签栏应已下线');
    assert.equal(await win.locator('#btn-new-tab, #btn-split-pane, #tab-ctx-menu').count(), 0, '新建标签页、分屏与标签右键菜单应已下线');
    assert.equal(await detail.locator('.doc-type-emblem svg').count(), 1, '草稿详情页类型徽标应保留');
    assert.ok((await taskDetailFrame.locator('.td-left .td-nav-item svg').count()) >= 2, '主题设置页左栏导航图标应保留');
    assert.equal(await dialogFrame.locator('.dlg-type-emblem svg').count(), 1, '对话总览页类型徽标应保留');

    // 3.10 Draft new prompt -> verify legacy "附带规范" button is gone and copying does not append removed rules block
    await win.locator('#btn-mode-drafts').click();
    await win.waitForTimeout(250);
    await sidebar.locator('.session-group.is-topic .step-row').last().click();
    await win.waitForTimeout(250);
    const activeDetailFrame310 = detail;
    await activeDetailFrame310.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await activeDetailFrame310.locator('[data-action="toggle-include-rules"]').count(), 0, 'legacy include-rules button must be removed');
    await activeDetailFrame310.locator('#doc-prompt-textarea').fill('新起草指令验证无默认规范附带');
    await activeDetailFrame310.locator('[data-action="copy-prompt"]').click();
    assert.equal(await activeDetailFrame310.locator('.sent-card').count(), 0, '复制草稿不再生成已发锁定卡片');
    let copiedSessionPrompt = '';
    for (let i = 0; i < 20; i += 1) {
      copiedSessionPrompt = await app.evaluate(({ clipboard }) => clipboard.readText());
      if (copiedSessionPrompt.includes('新起草指令验证无默认规范附带')) break;
      await win.waitForTimeout(50);
    }
    assert.ok(copiedSessionPrompt.includes('新起草指令验证无默认规范附带'));
    assert.ok(!copiedSessionPrompt.includes('[本主题默认规范'), 'must not append removed rules block');

    // 3.11 Cross-node hyperlink reference: copy node ID from sidebar -> paste in editor -> concise truncated pill -> jump & split screen
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.session-group.is-topic .step-row').first().waitFor({ state: 'visible', timeout: 5000 });
    await waitForSidebarLayoutSettled(win, sidebar, 120, 3000);
    await sidebar.locator('.session-group.is-topic .step-row').first().click();
    await sidebar.locator('.session-group.is-topic .step-row.selected').first().waitFor({ state: 'visible', timeout: 5000 });
    await detail.waitForFunction(() => {
      const ta = document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null;
      return Boolean(ta && ta.value.includes('新起草指令验证无默认规范附带'));
    }, undefined, { timeout: 5000 });
    await detail.locator('#doc-crumb-left .crumb-copy-id-btn').click();
    let copiedRefNodeId = '';
    for (let i = 0; i < 20; i += 1) {
      copiedRefNodeId = await app.evaluate(({ clipboard }) => clipboard.readText());
      if (copiedRefNodeId.startsWith('node_')) break;
      await win.waitForTimeout(50);
    }
    assert.ok(copiedRefNodeId.startsWith('node_'), `expected copied node_ ID, got ${copiedRefNodeId}`);

    const topicRowsBeforeRefTodo = await sidebar.locator('.session-group.is-topic .step-row').count();
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await sidebar.waitForFunction((prev: number) => document.querySelectorAll('.session-group.is-topic .step-row').length > prev, topicRowsBeforeRefTodo, { timeout: 5000 });
    await detail.waitForFunction(() => (document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null)?.value === '', undefined, { timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    const ownerRefTodoId = await sidebar.locator('.step-row.selected').getAttribute('data-node-id');
    assert.ok(ownerRefTodoId, 'selected ref-owner todo row should have data-node-id');

    // Paste the copied requirement ID inside #doc-prompt-textarea -> renders INLINE short token inside textbox (no separate attachment strip!)
    await detail.locator('#doc-prompt-textarea').fill('参考 ');
    await detail.evaluate((idToPaste: string) => {
      const ta = document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null;
      if (!ta) throw new Error('missing #doc-prompt-textarea');
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      const dt = new DataTransfer();
      dt.setData('text/plain', idToPaste);
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      ta.dispatchEvent(evt);
    }, copiedRefNodeId);

    await detail.locator('#doc-backdrop .hl-node-ref').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('.ref-strip').count(), 0, 'inline ref should live inside editor box instead of bottom attachment strip');
    const editorInlineVal = await detail.locator('#doc-prompt-textarea').inputValue();
    assert.ok(editorInlineVal.startsWith('参考 「🔗新起草指令'), `expected inline short link token inside textarea, got ${editorInlineVal}`);
    assert.ok(!editorInlineVal.includes(copiedRefNodeId), 'raw node_ ID should not remain in textarea');

    // Click directly on the inline hyperlink span inside the live textarea -> jumps to referenced requirement!
    const refBox = await detail.locator('#doc-backdrop .hl-node-ref').first().boundingBox();
    assert.ok(refBox, 'inline .hl-node-ref should have layout boundingBox');
    await detail.locator('#doc-prompt-textarea').click({
      position: {
        x: Math.max(2, refBox.x - (await detail.locator('#doc-prompt-textarea').boundingBox())!.x + refBox.width / 2),
        y: Math.max(2, refBox.y - (await detail.locator('#doc-prompt-textarea').boundingBox())!.y + refBox.height / 2)
      }
    });
    await detail.waitForFunction(() => {
      const el = document.getElementById('doc-prompt-textarea');
      return Boolean(el && (el as HTMLTextAreaElement).value && (el as HTMLTextAreaElement).value.includes('新起草指令验证无默认规范附带'));
    }, undefined, { timeout: 5000 });

    // Switch back to owner todo row, hover inline link to verify floating popover has no split action left
    await sidebar.locator(`.step-row[data-node-id="${ownerRefTodoId}"]`).click();
    await detail.locator('#doc-backdrop .hl-node-ref').waitFor({ state: 'visible', timeout: 5000 });
    const refRectHover = await detail.locator('#doc-backdrop .hl-node-ref').first().boundingBox();
    const taRectHover = await detail.locator('#doc-prompt-textarea').boundingBox();
    assert.ok(refRectHover && taRectHover);
    await detail.locator('#doc-prompt-textarea').hover({
      position: {
        x: Math.max(2, refRectHover.x - taRectHover.x + refRectHover.width / 2),
        y: Math.max(2, refRectHover.y - taRectHover.y + refRectHover.height / 2)
      }
    });
    await detail.locator('#inline-ref-popover').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#inline-ref-popover [data-action="split-ref-node"]').count(), 0, '分屏对照已下线，引用浮层不应再提供分屏入口');

    // Verify AI copy expands referenced content
    await detail.locator('[data-action="copy-prompt"]').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('[data-action="copy-prompt"]').click();
    let copiedWithExpandedRef = '';
    for (let i = 0; i < 20; i += 1) {
      copiedWithExpandedRef = await app.evaluate(({ clipboard }) => clipboard.readText());
      if (copiedWithExpandedRef.includes('[关联需求引用内容]')) break;
      await win.waitForTimeout(50);
    }
    assert.ok(copiedWithExpandedRef.includes('[关联需求引用内容]'), 'copied AI prompt must expand referenced content block');
    assert.ok(copiedWithExpandedRef.includes('新起草指令验证无默认规范附带'), 'copied AI prompt must include target requirement full promptText');

    // 4. Open More menu -> Export Markdown tab and verify Task Detail fields appear
    await win.locator('#btn-more-menu').click();
    await win.locator('#more-menu button[data-cmd="exportMarkdown"]').click();
    await win.locator('#panel-markdown').waitFor({ state: 'visible', timeout: 5000 });
    const mdValue = await win.locator('#md-textarea').inputValue();
    assert.ok(mdValue.includes('桌面版全链路验证任务'));
    assert.ok(mdValue.includes('新起草指令验证无默认规范附带'));
    assert.ok(mdValue.includes('- **关联项目库**:'));
    assert.ok(mdValue.includes('`/tmp/demo-src`'));
    assert.ok(mdValue.includes('规范: `/tmp/demo-specs`'));
    assert.ok(mdValue.includes('/tmp/demo-specs'));
    assert.ok(mdValue.includes('🔗 关联记录'));

    // 5. Toggle Light/Dark theme and verify sync into iframes (system->light->dark cycles; click until effective theme flips)
    const initialTheme = await win.locator('html').getAttribute('data-theme');
    let toggledTheme = initialTheme;
    for (let i = 0; i < 3 && toggledTheme === initialTheme; i += 1) {
      await win.locator('#btn-theme-toggle').click();
      await win.waitForTimeout(200);
      toggledTheme = await win.locator('html').getAttribute('data-theme');
    }
    assert.notEqual(toggledTheme, initialTheme);
    const sidebarTheme = await sidebar.locator('html').getAttribute('data-theme');
    assert.equal(sidebarTheme, toggledTheme);
    const taskDetailTheme = await taskDetailFrame.locator('html').getAttribute('data-theme');
    assert.equal(taskDetailTheme, toggledTheme);

    // 5.5 Verify collapsible doc toolbar (collapsed by default -> expand -> collapse) + strict Single-Task Workspace isolation
    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('[data-action="toggle-doc-tools"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('.doc-toolbar').count(), 0, 'doc-toolbar is collapsed by default for clean canvas');
    await detail.locator('[data-action="toggle-doc-tools"]').click();
    assert.equal(await detail.locator('.doc-toolbar').isVisible(), true);
    await detail.locator('[data-action="toggle-doc-tools"]').click();
    assert.equal(await detail.locator('.doc-toolbar').count(), 0, 'doc-toolbar collapses cleanly on click');

    const draftsBeforeSwitch = await sidebar.locator('.session-group.is-topic .step-row').count();
    assert.ok(draftsBeforeSwitch >= 2, 'current task has multiple drafts before switching');
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#task-ctx-list .task-ctx-item:not(.is-active)').first().click();
    await win.waitForFunction(() => {
      const el = document.getElementById('topbar-task-title');
      return Boolean(el && el.textContent && !el.textContent.includes('桌面版全链路验证任务'));
    }, undefined, { timeout: 5000 });
    // Switching tasks isolates workspace strictly to the target task (no old-task drafts leak into sidebar)
    await win.locator('#btn-mode-drafts').click();
    await sidebar.waitForFunction(
      () => document.querySelectorAll('.session-group.is-topic .step-row').length < 2 || !(document.body.innerText || '').includes('新起草指令验证无默认规范附带'),
      undefined,
      { timeout: 5000 }
    );
    assert.equal(await win.locator('.tab-bar, .pane-header-col, #btn-new-tab').count(), 0, '单视图下切换主题不应残留多标签设施');

    // Switch back to 桌面版全链路验证任务 -> its drafts are restored!
    await win.locator('#btn-task-context').click();
    await win.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#task-ctx-list .task-ctx-item', { hasText: '桌面版全链路验证任务' }).click();
    await win.waitForFunction(() => {
      const el = document.getElementById('topbar-task-title');
      return Boolean(el && el.textContent && el.textContent.includes('桌面版全链路验证任务'));
    }, undefined, { timeout: 5000 });
    await win.locator('#btn-mode-drafts').click();
    await sidebar.waitForFunction((expected: number) => document.querySelectorAll('.session-group.is-topic .step-row').length === expected, draftsBeforeSwitch, { timeout: 5000 });

    // 6. Verify disk persistence in isolated HOME
    const stateFile = path.join(tmpHome, '.ai-collab-planner', 'planner-state.json');
    assert.ok(fs.existsSync(stateFile), 'planner-state.json should be persisted on disk');
    const diskJson = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const savedTask = diskJson.tasks.find((t: { title: string }) => t.title === '桌面版全链路验证任务');
    assert.ok(savedTask, 'saved task should exist on disk');
    assert.equal(savedTask.projectPath, '/tmp/demo-src');
    assert.equal(savedTask.projectLinks.length, 3);
    assert.equal(savedTask.projectLinks[0].role, 'ai');
    assert.equal(savedTask.projectLinks[0].path, '/tmp/demo-src');
    assert.equal(savedTask.projectLinks[1].role, 'related');
    assert.equal(savedTask.projectLinks[1].title, '规范');
    assert.equal(savedTask.projectLinks[1].path, '/tmp/demo-specs');
    assert.equal(savedTask.projectLinks[2].role, 'related');
    assert.equal(savedTask.projectLinks[2].path, longPickedPath);
    assert.equal(savedTask.rules, undefined);
    assert.equal(diskJson.sharedSnippets, undefined);
    assert.equal(savedTask.snippets, undefined);
    const savedRefOwner = savedTask.nodes.find((n: { id: string }) => n.id === ownerRefTodoId);
    assert.ok(savedRefOwner && Array.isArray(savedRefOwner.refs) && savedRefOwner.refs.length === 1, 'persisted node should save refs array');
    assert.equal(savedRefOwner.refs[0].nodeId, copiedRefNodeId);

    // 7. 草稿箱单视图内：点左栏草稿行直接切换右侧草稿正文，且不再有旧待办树右键菜单
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.session-group.is-topic .step-row').first().waitFor({ state: 'visible', timeout: 5000 });
    const firstDraftRowId = await sidebar.locator('.session-group.is-topic .step-row').first().getAttribute('data-node-id');
    await sidebar.locator('.session-group.is-topic .step-row').first().click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    for (const removed of ['grow-deepen', 'grow-bundle', 'open-node-new-tab', 'open-node-split', 'copy-node-id']) {
      assert.equal(await sidebar.locator(`#row-ctx-root [data-ctx-action="${removed}"]`).count(), 0, `旧草稿右键菜单项 ${removed} 应已下线`);
    }
    await sidebar.locator('body').press('Escape');
    await sidebar.locator(`.step-row[data-node-id="${firstDraftRowId}"]`).click();
    await sidebar.locator(`.step-row[data-node-id="${firstDraftRowId}"].selected`).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-prompt-textarea').isVisible(), true, '草稿详情编辑器应保持可用');

    assert.deepEqual(errors, []);
  });

  it('支持 Session 绑定展示、跨任务按需求指令内容搜索直达详情、图片预览与写作助手外部回填（共享冷启动）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-electron-e2e-features-'));
    tempDirs.push(tmpHome);

    // Pre-create a real 1x1 PNG file in tmpHome for attachment preview testing
    const attDir = path.join(tmpHome, '.ai-collab-planner', 'attachments');
    fs.mkdirSync(attDir, { recursive: true });
    const samplePngPath = path.join(attDir, 'demo-preview.png');
    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=';
    fs.writeFileSync(samplePngPath, Buffer.from(tinyPngBase64, 'base64'));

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
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar, 'sidebar iframe should be mounted');
    assert.ok(detail, 'detail iframe should be mounted');

    // 1. Create Task A: draft with pasted image -> lightbox preview, plus a Session dialog bound to Session ID
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('Session检索测试任务A');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('Session检索测试任务A'), undefined, { timeout: 5000 });

    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-prompt-textarea').fill('带有截图附件的规划指令');

    // Paste a real PNG File via ClipboardEvent on #doc-prompt-textarea so the full paste->save->preview pipeline runs
    await detail.evaluate((b64: string) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], 'pasted-shot.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const ta = document.getElementById('doc-prompt-textarea');
      if (ta) {
        ta.focus();
        const pasteEvt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        ta.dispatchEvent(pasteEvt);
      }
    }, tinyPngBase64);

    // Wait for thumbnail image to render in detail view
    await detail.locator('.attach-thumb').waitFor({ state: 'visible', timeout: 5000 });

    // Click the image thumbnail -> must open #image-lightbox centered in shell WITHOUT leaving the detail editor!
    await detail.locator('.attach-thumb').first().click();
    await win.locator('#image-lightbox').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-prompt-textarea').inputValue(), '带有截图附件的规划指令', 'clicking image must keep current draft content');
    await win.waitForFunction(() => {
      const img = document.getElementById('lb-img') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 0);
    }, undefined, { timeout: 5000 });

    // Test zoom button & Escape close
    await win.locator('#lb-zoom-in').click();
    assert.notEqual(await win.locator('#lb-zoom-val').innerText(), '适应');
    await win.keyboard.press('Escape');
    await win.locator('#image-lightbox').waitFor({ state: 'hidden', timeout: 5000 });

    // 2. Switch to Sessions mode, open Dialog Overview for the task's blank Session, bind Session ID
    await win.locator('#btn-mode-sessions').click();
    await sidebar.locator('.session-head').first().waitFor({ state: 'visible', timeout: 5000 });
    await openSessionOverview(win, sidebar, sidebar.locator('.session-head').first());
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(300);
    const dialogFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dialogFrame, 'dialog overview iframe should be mounted');

    await dialogFrame.locator('#dlg-sid-input').waitFor({ state: 'visible', timeout: 5000 });
    const targetSessionId = 'sid-find-me-884210aa';
    await dialogFrame.locator('#dlg-sid-input').fill(targetSessionId);
    await dialogFrame.locator('#dlg-sid-input').blur();
    await waitForCondition(
      win,
      () => {
        try {
          const disk = JSON.parse(fs.readFileSync(path.join(tmpHome, '.ai-collab-planner', 'planner-state.json'), 'utf8'));
          return JSON.stringify(disk).includes(targetSessionId);
        } catch {
          return false;
        }
      },
      UI_WAIT_MS,
      'Session ID 落盘'
    );
    await sidebar.locator('.session-head-sid', { hasText: '#sid-fi' }).first().waitFor({ state: 'visible', timeout: UI_WAIT_MS });

    // Verify "规划指令与思考轨迹", topbar switcher/MD copy, and retired "线性分段与续接雷达" are completely removed from Session Detail page
    assert.equal(await dialogFrame.locator('.timeline-list').count(), 0, 'session detail must not render timeline list');
    assert.equal(await dialogFrame.locator('.timeline-item').count(), 0, 'session detail must not render round items');
    assert.equal(await dialogFrame.locator('#dlg-switcher').count(), 0, 'session detail must remove topbar #dlg-switcher');
    assert.equal(await dialogFrame.locator('[data-action="copy-dialog-md"]').count(), 0, 'session detail must remove 复制全脉络 MD button');
    assert.equal(await dialogFrame.locator('#dlg-field-contextSummary').count(), 0, 'session detail must remove contextSummary radar card');
    const dialogBodyText = await dialogFrame.locator('body').innerText();
    assert.ok(!dialogBodyText.includes('规划指令与思考轨迹'), 'session detail must not render timeline section title');
    assert.ok(!dialogBodyText.includes('复制全脉络 MD'), 'session detail must not render 复制全脉络 MD');
    assert.ok(!dialogBodyText.includes('线性分段与续接雷达'), 'session detail must not render 线性分段与续接雷达');
    assert.ok(!dialogBodyText.includes('上下文驾驶舱与深度沉淀'), 'session detail must remove outer nested header');
    assert.ok(!dialogBodyText.includes('纵向真实需求与隐性约束'), 'session detail must not render 纵向真实需求与隐性约束');
    assert.ok(!dialogBodyText.includes('高价值上下文与资产沉淀'), 'session detail must not render 高价值上下文与资产沉淀');

    // 3. Create Task B so we are on a DIFFERENT task, then search a requirement prompt (Session ID / dialog metadata must NOT match)
    await win.locator('button[data-cmd="newTask"]').click();
    await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#input-field').fill('另一个任务B');
    await win.locator('#input-ok').click();
    await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('另一个任务B'), undefined, { timeout: 5000 });
    await sidebar.waitForFunction(
      () => !(document.body.innerText || '').includes('#sid-fi'),
      undefined,
      { timeout: UI_WAIT_MS }
    );

    await sidebar.locator('#task-search-trigger').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('#task-search-trigger').click();
    await win.locator('#modal-quick-search').waitFor({ state: 'visible', timeout: 5000 });
    // Search is strictly limited to promptText/title/waitingNotes: Session ID must yield zero results
    await win.locator('#qs-search-input').fill('884210aa');
    assert.equal(await win.locator('#qs-list .qs-item').count(), 0, '快捷搜索不应匹配 Session ID');
    assert.equal(await win.locator('#qs-list .qs-section-label').count(), 0, '无命中时不应出现任何分组（含对话分组）');
    // Searching the requirement prompt text finds the cross-task directive and surfaces the all-themes fallback
    await win.locator('#qs-search-input').fill('带有截图附件的规划指令');
    await win.locator('.qs-cross-hint').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await win.locator('.qs-cross-hint').innerText()).includes('全部主题有 1 条'), '当前主题 0 命中时应提示切到全部主题');
    await win.locator('.qs-cross-hint').click();
    await win.locator('#qs-list .qs-item-node').waitFor({ state: 'visible', timeout: 5000 });
    const matchedPreviewText = await win.locator('#qs-preview').innerText();
    assert.ok(matchedPreviewText.includes('带有截图附件的规划指令'), `右侧预览应展示命中的需求指令正文，实得：${matchedPreviewText}`);
    assert.ok((await win.locator('#qs-preview .qs-att-chip').count()) >= 1, '右侧预览应展示该需求指令的附件芯片');

    // Primary action switches back to Task A and opens the matched requirement detail page
    await win.locator('#qs-preview [data-qs-action="primary"]').click();
    await win.locator('#modal-quick-search').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('Session检索测试任务A'), undefined, { timeout: 5000 });
    await waitForTabViewActive(win, 'detail', 5000);
    const restoredDetailFrame = win.frame({ url: /\/view\/detail/ });
    assert.ok(restoredDetailFrame, 'restored detail iframe should be mounted');
    await restoredDetailFrame.waitForFunction(() => {
      const ta = document.getElementById('doc-prompt-textarea') as HTMLTextAreaElement | null;
      return Boolean(ta && ta.value.includes('带有截图附件的规划指令'));
    }, undefined, { timeout: 5000 });

    {
      await win.locator('button[data-cmd="newTask"]').click();
      await win.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
      await win.locator('#input-field').fill('写作助手填充验证');
      await win.locator('#input-ok').click();
      await win.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
      await win.waitForFunction(() => document.getElementById('topbar-task-title')?.textContent?.includes('写作助手填充验证'), undefined, { timeout: 5000 });

    // 1. Verify standalone simplicity (fresh topic needs only title, zero Studio dependency, zero legacy strip)
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(250);
    const tdFrame = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(tdFrame, 'taskDetail frame must exist');

    assert.equal(await tdFrame.locator('#td-goal-input').count(), 0, 'rigid goalSummary textarea must stay removed');
    assert.equal(await tdFrame.locator('#td-desc-input').count(), 0, 'heavy background textarea must stay out of Software 1');
    assert.equal(await tdFrame.locator('#td-studio-summary-card').count(), 0, 'settings page must not show cluttered Studio status card');
    assert.equal(await tdFrame.locator('#td-legacy-data-strip').count(), 0, 'fresh topics must not render legacy hand-filled strip');
    assert.equal(await tdFrame.locator('#td-open-studio-btn').count(), 0, 'retired Studio launcher button must stay removed');
    assert.equal(await tdFrame.locator('[data-subtab="playbook"]').count(), 0, 'retired Playbook mode tab must stay removed');

    // 2. Open Detail Editor and verify transparent Advisor Prompt Inspector + external reply flow
    await win.locator('#btn-mode-drafts').click();
    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames must exist');

    await sidebar.locator('[data-action="quick-record-todo"]').first().click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('[data-action="open-snippet-picker"]').count(), 0, 'retired snippet picker must be completely removed');

    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('.doc-workspace.is-split-advice').count(), 1, '草稿箱默认应以三栏布局展开右侧写作助手');

    await detail.locator('#doc-prompt-textarea').fill('帮我把设置页面的弹窗改成按 ESC 自动关闭，注意别影响输入法组词');

    await detail.locator('[data-action="set-advice-tab"][data-advice-tab="ai"]').click();
    await detail.locator('[data-action="toggle-advice-inspector"]').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('[data-action="toggle-advice-inspector"]').click();
    await detail.locator('#advice-prompt-editor').waitFor({ state: 'visible', timeout: 5000 });

    await detail.waitForFunction(
      () => {
        const el = document.getElementById('advice-prompt-editor') as HTMLTextAreaElement | null;
        return Boolean(
          el &&
          el.value.includes('帮我把设置页面的弹窗改成按 ESC 自动关闭')
        );
      },
      undefined,
      { timeout: 5000 }
    );

    await detail.locator('[data-action="copy-advice-prompt"]').click();
    await win.waitForTimeout(200);
    const copiedAdvisorPrompt = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copiedAdvisorPrompt.includes('帮我把设置页面的弹窗改成按 ESC 自动关闭'));

    await detail.locator('[data-action="toggle-advice-external-paste"]').click();
    await detail.locator('#advice-external-reply-input').fill(
      JSON.stringify({
        summary: '外部 AI 审阅结论：指令清晰，建议确认是否在有确认弹框时只关闭最顶层',
        warnings: [],
        clarityTips: [],
        recommendedSkills: [],
        recommendedSnippets: []
      })
    );
    await detail.locator('[data-action="apply-advice-external-reply"]').click();
    await detail.locator('.advice-verdict-card.is-ai').waitFor({ state: 'visible', timeout: 5000 });
    const verdictText = await detail.locator('.advice-verdict-card.is-ai').innerText();
    assert.ok(verdictText.includes('外部 AI 审阅结论：指令清晰'));
    assert.equal(await detail.locator('#advice-followup-input').count(), 1, 'must show inline follow-up bar after AI verdict');

    }
    assert.deepEqual(errors, []);
  });

  it('支持在主题详情「🤖 AI 工具与配置」一键扫描目录，展示 AI 必看信息、已启用与搁置设置及 Skill 触发速查', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-electron-e2e-aiconfig-'));
    tempDirs.push(tmpHome);

    const demoRepo = path.join(tmpHome, 'demo-ai-repo');
    fs.mkdirSync(path.join(demoRepo, '.claude', 'skills', 'deploy-check'), { recursive: true });
    fs.mkdirSync(path.join(demoRepo, '.agents', 'skills', 'ui-helper'), { recursive: true });
    fs.mkdirSync(path.join(demoRepo, '.agents', 'skills', 'deploy-check'), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'feishu-cli'), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'browser-check'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'feishu-cli', 'SKILL.md'),
      '---\nname: feishu-cli\ndescription: 飞书文档与群消息命令行操作\n---\n输入 /feishu-cli 触发飞书操作。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'browser-check', 'SKILL.md'),
      '---\nname: browser-check\ndescription: 打开浏览器检查页面报错与样式\n---\n输入 /browser-check 触发。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(demoRepo, 'GEMINI.md'),
      '# 项目约束\n\n- 禁止绕过权限检查，必须通过 npm run check 验收。\n- 必须保留已有文档注释与上下文，禁止擅自删除。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(demoRepo, '.agents', 'skills', 'deploy-check', 'SKILL.md'),
      '---\nname: deploy-check\ndescription: 发布前检查构建产物的完整性\n---\n输入 /deploy-check 触发部署前全检。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(demoRepo, '.agents', 'skills', 'ui-helper', 'SKILL.md'),
      '---\nname: ui-helper\ndescription: 界面布局、弹窗交互与间距视觉优化规范\n---\n输入 /ui-helper 唤醒极简界面协作流程。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(demoRepo, '.agents', 'settings.json'),
      JSON.stringify({
        mcpServers: {
          'legacy-mcp': { command: 'node', disabled: true }
        }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(demoRepo, '.agents', 'hooks.json'),
      JSON.stringify({ hooks: { PreInvocation: [{ command: 'echo sync' }], Stop: [{ command: 'echo stop' }] } }),
      'utf8'
    );

    // IT-157: 预置隔离的 Antigravity 项目 A（demoRepo）与项目 B（无关仓库）
    // 左栏「未收录对话」现在只按绑定项目的 project_id 取数，不再扫描 Claude Code / Codex 本地日志。
    const matchedSid = 'aaaa1111-2222-3333-4444-555566667777';
    const unrelatedSid = 'bbbb9999-8888-7777-6666-555544443333';
    const agyProjectsDir = path.join(tmpHome, '.gemini', 'config', 'projects');
    const agyDataDir = path.join(tmpHome, '.gemini', 'antigravity');
    fs.mkdirSync(agyProjectsDir, { recursive: true });
    fs.mkdirSync(agyDataDir, { recursive: true });
    fs.writeFileSync(
      path.join(agyProjectsDir, 'proj-ai-cfg.json'),
      JSON.stringify({
        id: 'proj-ai-cfg',
        name: 'AI 配置验收项目',
        projectResources: { resources: [{ folderUri: `file://${demoRepo}` }] }
      }),
      'utf8'
    );
    const nowIso = new Date().toISOString();
    const demoUri = JSON.stringify([`file://${demoRepo}`]);
    execFileSync('sqlite3', [path.join(agyDataDir, 'conversation_summaries.db')], {
      input: [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
        'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
        `INSERT INTO conversation_summaries VALUES ('${matchedSid}', '优化列表空状态间距与图标', '本文件夹对话：优化列表空状态间距与图标', 2, '${nowIso}', '${demoUri}', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-ai-cfg');`,
        `INSERT INTO conversation_summaries VALUES ('${unrelatedSid}', '其他仓库对话', '其他仓库对话：不要默认混进当前主题', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-other');`,
        `INSERT INTO conversations_fts VALUES ('${matchedSid}', 0);`,
        `INSERT INTO conversations_fts VALUES ('${unrelatedSid}', 0);`
      ].join('\n'),
      encoding: 'utf8'
    });

    const app = await launchPlannerApp(tmpHome);

    const win = await firstPlannerWindow(app);
    const errors: string[] = [];
    win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    await waitForPlannerReady(win);

    // 1. Open 「🗂 本主题」 unified page, add project folder
    await win.locator('#btn-topbar-task-detail').click();
    await waitForTabViewActive(win, 'taskDetail', 5000);
    await win.waitForTimeout(300);
    const taskDetailFrame = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(taskDetailFrame, 'taskDetail iframe should mount');

    assert.equal(await taskDetailFrame.locator('#td-desc-input').count(), 0, 'heavy profile description textarea must stay out of Software 1');
    assert.equal(await taskDetailFrame.locator('#td-profile-ai-toggle-btn').count(), 0, 'profile AI fill controls must stay removed');
    assert.equal(await taskDetailFrame.locator('[data-action="enable-product-builtin-ai"]').count(), 0, 'built-in AI inventory editing must stay removed');
    await taskDetailFrame.locator('[data-link-idx="0"][data-link-part="path"]').fill(demoRepo);
    await taskDetailFrame.locator('[data-link-idx="0"][data-link-part="path"]').blur();
    await win.waitForTimeout(250);
    assert.equal(await taskDetailFrame.locator('[data-link-scan-idx="0"]').isChecked(), true);

    assert.equal(await taskDetailFrame.locator('#td-gen-product-map-btn').count(), 0, 'legacy auto productMap generator must be removed');
    assert.equal(await taskDetailFrame.locator('#td-product-map-input').count(), 0, 'legacy productMap textarea must be removed');

    // 2. Left sidebar navigation 「基本信息与文件夹 | 快捷指令与最近文件」 + 活动模块: no Playbook/Studio buttons, silent directory auto-scan
    assert.equal(await taskDetailFrame.locator('.td-mode-tab').count(), 0, 'IT-205: obsolete top underline tabs must be removed');
    assert.equal(await taskDetailFrame.locator('.td-left .td-nav-item').count(), 2, 'IT-205: taskDetail left sidebar must show 2 fixed nav items');
    assert.equal(await taskDetailFrame.locator('[data-subtab="playbook"]').count(), 0, 'obsolete Playbook tab must stay removed');
    assert.equal(await taskDetailFrame.locator('#td-open-studio-btn').count(), 0, 'obsolete Studio launcher button must be removed');
    assert.equal(await taskDetailFrame.locator('#td-refresh-studio-btn').count(), 0, 'manual refresh button must stay hidden in favor of silent background sync');
    assert.equal(await taskDetailFrame.locator('#td-scan-ai-btn').count(), 0, 'manual scan button must stay hidden in favor of directory-change silent scan');
    await taskDetailFrame.locator('.proj-scan-badges', { hasText: '快捷指令' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await taskDetailFrame.locator('.proj-scan-badges .ai-tool-pill').count(), 0, '精简设置后不再展示多客户端工具徽章');
    assert.equal(await taskDetailFrame.locator('#td-ai-engine-select').count(), 0, 'global planner analysis engine belongs outside per-theme config');
    assert.equal(await taskDetailFrame.locator('[data-action="toggle-ai-global-picker"]').count(), 0, 'global picker editing must be moved to AI Library Studio');
    assert.equal(await taskDetailFrame.locator('#td-ai-notes-input').count(), 0, 'manual AI notes textarea must be moved to AI Library Studio');

    // 3. Simulate passive library-index.json (skillUsageNotes, topicEnabledSkillKeys, topicRuleHighlights)
    // while ensuring retired module cards are NOT rendered
    const activePlannerState = JSON.parse(fs.readFileSync(path.join(tmpHome, '.ai-collab-planner', 'planner-state.json'), 'utf8'));
    const curTaskId = activePlannerState.tasks[0].id;
    const uiHelperPath = path.join(demoRepo, '.agents', 'skills', 'ui-helper', 'SKILL.md');
    const deployCheckPath = path.join(demoRepo, '.agents', 'skills', 'deploy-check', 'SKILL.md');
    const studioIndexDir = path.join(tmpHome, '.ai-library-studio');
    fs.mkdirSync(studioIndexDir, { recursive: true });
    fs.writeFileSync(
      path.join(studioIndexDir, 'library-index.json'),
      JSON.stringify({
        version: 1,
        updatedAt: Date.now() + 2000,
        skillUsageNotes: {
          [`skill:antigravity:project:ui-helper:${uiHelperPath}`]: '改页面布局和按钮间距时必用'
        },
        topicEnabledSkillKeys: {
          [curTaskId]: [
            `skill:antigravity:project:ui-helper:${uiHelperPath}`,
            `skill:antigravity:project:deploy-check:${deployCheckPath}`
          ]
        },
        topicRuleHighlights: {
          [curTaskId]: ['发版前注意先跑 npm run build:mac']
        }
      }),
      'utf8'
    );
    assert.equal(await taskDetailFrame.locator('#td-product-ai-section').count(), 0, 'retired product AI modules section must not render');

    // 4. Verify directory row right on the unified tab reflects concise Antigravity scan counts without multi-client pills
    await taskDetailFrame.locator('.proj-scan-badges', { hasText: '已识别' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await taskDetailFrame.locator('#td-user-prefs-card').count(), 0, 'legacy separate userPreferences card must stay removed');

    // 4b. Bind Antigravity project A so the new project-based local session picker has data
    await taskDetailFrame.locator('[data-action="pick-agy-projects"]').click();
    await win.locator('#modal-agy-project').waitFor({ state: 'visible', timeout: 5000 });
    const aiCfgProjectRow = win.locator('#agy-project-list .agy-project-row[data-pid="proj-ai-cfg"]');
    await aiCfgProjectRow.waitFor({ state: 'visible', timeout: 5000 });
    await aiCfgProjectRow.locator('.agy-project-radio').check();
    await win.locator('#agy-project-ok').click();
    await win.locator('#modal-agy-project').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    // 5. Verify focused Skill suggestion inside detail editor matches prompt intent & inserts cleanly inline
    await win.locator('#btn-mode-drafts').click();
    const sidebarFrame = win.frame({ url: /\/view\/sidebar/ });
    assert.ok(sidebarFrame, 'sidebar iframe should be mounted');
    await sidebarFrame.locator('[data-action="quick-record-todo"]').first().click();
    const detailFrame = win.frame({ url: /\/view\/detail/ });
    assert.ok(detailFrame, 'detail iframe should be mounted');
    await detailFrame.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });

    // 5a. Empty draft opens in default 3-column layout (writing assistant open in column 3) with 0 auto-AI calls, no "接上刚才", no Snippets module
    await detailFrame.locator('#doc-advice-panel[data-advice-ready="1"][data-advice-mode="prep"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detailFrame.locator('.doc-workspace.is-split-advice').count(), 1, 'drafts must open directly in 3-column split-advice layout');
    const splitGeom = await detailFrame.evaluate(() => {
      const editor = document.querySelector('.doc-workspace-main .doc-editor');
      const panel = document.getElementById('doc-advice-panel');
      if (!editor || !panel) return null;
      const er = editor.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      return { editorWidth: er.width, editorRight: er.right, panelLeft: pr.left, panelWidth: pr.width };
    });
    assert.ok(splitGeom, 'split geometry should be measurable');
    assert.ok(splitGeom.panelLeft >= splitGeom.editorRight - 4, `writing assistant should sit to the right of editor as 3rd column: ${JSON.stringify(splitGeom)}`);
    assert.ok(splitGeom.editorWidth <= 730, `draft editor width should stay comfortable (<=730px), got ${splitGeom.editorWidth}`);
    assert.equal(await detailFrame.locator('#doc-advice-panel').getAttribute('data-cli-pending'), '0', 'empty draft must never auto-invoke AI CLI');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="advice-insert-starter"]').count(), 0, 'prep mode must not render starter template pills');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="run-prompt-advice-cli"]').count(), 0, 'local tab must hide AI review CTA');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="toggle-advice-prep-context"]').count(), 0, 'local mode must not show removed 接上刚才 toggle');
    assert.ok(!(await detailFrame.locator('#doc-advice-panel').innerText()).includes('接上刚才'), 'local mode must remove 接上刚才 section completely');
    assert.equal(await detailFrame.locator('#advice-local-mod-tools').count(), 1, 'local mode must render Module 1 (AI modes/skills)');
    assert.equal(await detailFrame.locator('#advice-local-mod-snippets').count(), 0, 'retired Snippet module must be removed from Writing Advisor');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="open-snippet-picker"]').count(), 0, 'retired Snippet picker button must be removed');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-change-action="advice-target-tool"]').count(), 0, '全软件聚焦 Antigravity，写作助手不再显示目标工具切换下拉框');

    // 5b. Drafting mid-way stays calm in categorized mode (no keyword guesses, no "接上刚才", quick filter keeps focus)
    const uiDraftPrompt = '帮我把列表页的空状态和这块弹窗按钮间距调整一下\n另外底部的状态栏先保持原样不要改动';
    await detailFrame.locator('#doc-prompt-textarea').fill(uiDraftPrompt);
    await detailFrame.locator('#doc-advice-panel[data-advice-mode="draft"][data-advice-ready="1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel').getAttribute('data-cli-pending'), '0', 'switching to drafting text must not auto-invoke AI CLI');
    assert.equal(await detailFrame.locator('#doc-advice-panel').getAttribute('data-advice-source'), 'local', 'draft mode must explicitly declare local state');
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-verdict-card').count(), 0, 'local tab must not waste space with redundant unanalyzed banner card');
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-context-strip').count(), 0, 'local tab must not show AI-only dialog context toggle');
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-quote-anchor').count(), 0, 'local tab must not render keyword clarity guesses');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="run-prompt-advice-cli"]').count(), 0, 'header must not duplicate AI analyze CTA already inside AI tab');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="toggle-advice-prep-context"]').count(), 0, '接上刚才 toggle must remain removed in draft mode');
    await detailFrame.locator('#advice-local-filter-input').click();
    await detailFrame.locator('#advice-local-filter-input').type('ui-helper');
    assert.equal(await detailFrame.evaluate(() => document.activeElement?.id), 'advice-local-filter-input', 'typing in local catalog filter must keep focus');
    const filteredText = await detailFrame.locator('#advice-local-mod-tools').innerText();
    assert.ok(filteredText.includes('ui-helper'), 'quick filter must surface matching Skill');
    assert.ok(filteredText.includes('slashCommand;ui-helper'), 'must display Antigravity slashCommand trigger hint');
    assert.ok(filteredText.includes('改页面布局和按钮间距时必用'), 'writing assistant must surface custom plain-language usage note');
    assert.ok(!filteredText.includes('feishu-cli'), 'un-enrolled global Skill must never appear in writing assistant');
    await detailFrame.locator('#doc-advice-panel .advice-item', { hasText: 'ui-helper' }).locator('[data-action="advice-insert-text"]').click();
    await win.waitForTimeout(180);
    const updatedPrompt = await detailFrame.locator('#doc-prompt-textarea').inputValue();
    assert.ok(updatedPrompt.includes('[ui-helper](slashCommand;ui-helper)'), 'clicking insert must place Antigravity skill chip inline into prompt box');
    assert.ok((await detailFrame.locator('#doc-advice-panel').innerText()).includes('✓ 已放入'), 'inserted skill must reflect ✓ 已放入 state');
    await detailFrame.locator('[data-action="clear-advice-local-filter"]').click();
    assert.equal(await detailFrame.locator('.doc-workspace.is-split-advice').count(), 1, 'opening advice panel must switch workspace into split-advice layout');
    assert.equal(await detailFrame.locator('.advice-settings-bar').count(), 0, 'settings bar must not appear inline in detail advisor');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="open-advice-theme-settings"]').count(), 1, 'only one 管理指令 settings button should exist in advisor header');
    await detailFrame.locator('#doc-advice-panel [data-action="open-advice-theme-settings"]').click();
    await win.waitForTimeout(300);
    const tdFrameForAdvice = win.frame({ url: /\/view\/task-detail/ });
    assert.ok(tdFrameForAdvice, 'clicking 管理指令 must open full-pane taskDetail frame');
    await tdFrameForAdvice.locator('#td-advice-panel[data-advice-catalog-settings="1"]').waitFor({ state: 'visible', timeout: 5000 });
    await tdFrameForAdvice.locator('#td-left-modules-scroll').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await tdFrameForAdvice.locator('.advice-more-options').count(), 0, '不再使用晦涩的「更多选项」抽屉');
    await tdFrameForAdvice.locator('#advice-include-global-chk').waitFor({ state: 'visible', timeout: 3000 });
    await tdFrameForAdvice.locator('[data-action="return-to-node"]').click();
    await win.waitForTimeout(250);

    // 5c. Switching to "AI 分析" tab shows single AI CTA; in skipped-CLI test env it warns "未经 AI 分析", while "未用 AI" tab shows categorized modules
    await detailFrame.locator('#doc-advice-panel [data-action="set-advice-tab"][data-advice-tab="ai"]').click();
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="ai"] .advice-verdict-card.is-unanalyzed').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="run-prompt-advice-cli"]').count(), 1, 'AI tab must render single clear AI analyze CTA');
    await detailFrame.locator('#doc-advice-panel [data-action="run-prompt-advice-cli"]').click();
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="ai"][data-advice-ready="1"] .advice-verdict-card.is-fallback').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel').getAttribute('data-advice-source'), 'local');
    assert.ok((await detailFrame.locator('#doc-advice-panel .advice-verdict-card.is-fallback').innerText()).includes('未经 AI 分析'), 'AI tab fallback must clearly warn user AI did not run');

    // Switch back to "未用 AI（分类自选）" tab to verify sorted mode pills & Skill list
    await detailFrame.locator('#doc-advice-panel [data-action="set-advice-tab"][data-advice-tab="local"]').click();
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="local"][data-advice-ready="1"] #advice-local-mod-tools').waitFor({ state: 'visible', timeout: 5000 });

    const adviceText = await detailFrame.locator('#doc-advice-panel').innerText();
    assert.ok(adviceText.includes('先规划方案'), 'Module 1 must show quick AI mode pills');
    assert.equal(await detailFrame.locator('#doc-advice-panel [data-action="run-prompt-advice-cli"]').count(), 0, 'local tab must keep header free of duplicate AI analyze CTA');

    // Verify real CLI AI verdict card rendering in AI tab (including anchored clarity option pills) & preserves Local tab independently
    await detailFrame.evaluate(() => {
      const nid = (typeof (window as unknown as { selectedNodeId?: string }).selectedNodeId === 'string' && (window as unknown as { selectedNodeId?: string }).selectedNodeId)
        || document.querySelector('[data-node-id]')?.getAttribute('data-node-id')
        || (window.location.search.match(/nodeId=([^&]+)/)?.[1] || '');
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'nodePromptAdviceResult',
          nodeId: nid,
          ok: true,
          cliPending: false,
          advice: {
            nodeId: nid,
            analyzedAt: Date.now(),
            source: 'cli',
            engineLabel: 'Claude Code CLI',
            targetClient: 'Claude Code',
            targetClientKind: 'claude',
            totalClientSkills: 1,
            totalAvailableSnippets: 1,
            summary: '目标 AI 能看懂，建议补上交互标准后直接发送',
            clarityTips: [
              {
                targetQuote: '列表页的空状态',
                title: '补充空状态期望效果',
                whyItMatters: '目标 AI 不确定空状态要加图还是调文字间距',
                options: [{ label: '只微调间距不动文案', insertText: '注：只微调空状态图标和文字间距。' }]
              }
            ],
            recommendedSkills: [],
            recommendedSnippets: [],
            warnings: []
          }
        }
      }));
    });
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="ai"][data-advice-source="cli"] .advice-verdict-card.is-ai').waitFor({ state: 'visible', timeout: 3000 });
    const aiVerdictText = await detailFrame.locator('#doc-advice-panel .advice-verdict-card.is-ai').innerText();
    assert.ok(aiVerdictText.includes('Claude Code CLI 智能分析结论') && aiVerdictText.includes('目标 AI 能看懂'));
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-verdict-card.is-ai [data-action="run-prompt-advice-cli"]').count(), 1, 'AI verdict card must provide single re-review action inside AI tab');
    await detailFrame.locator('#doc-advice-panel .advice-opt-btn').first().click();
    await win.waitForTimeout(180);
    const promptAfterOpt = await detailFrame.locator('#doc-prompt-textarea').inputValue();
    assert.ok(
      promptAfterOpt.indexOf('注：') > 0 && promptAfterOpt.indexOf('注：') < promptAfterOpt.indexOf('另外底部的状态栏'),
      'clicking AI clarity option must insert right after the quoted line rather than burying at bottom'
    );
    // Toggle back to local tab and back to ai tab to verify side-by-side comparison works
    await detailFrame.locator('#doc-advice-panel [data-action="set-advice-tab"][data-advice-tab="local"]').click();
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="local"][data-advice-ready="1"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-verdict-card').count(), 0);
    await detailFrame.locator('#doc-advice-panel [data-action="set-advice-tab"][data-advice-tab="ai"]').click();
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="ai"] .advice-verdict-card.is-ai').waitFor({ state: 'visible', timeout: 3000 });

    // Switch back to local tab and test Antigravity mode pills + bare /plan upgrade fix
    await detailFrame.locator('#doc-advice-panel [data-action="set-advice-tab"][data-advice-tab="local"]').click();
    await detailFrame.locator('#doc-advice-panel[data-advice-tab="local"][data-advice-ready="1"]').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-quote-anchor').count(), 0, 'local tab must stay free of clarity quiz cards');

    // Antigravity mode shortcut pill works directly without any tool selector & prepends cleanly
    await detailFrame.locator('#doc-prompt-textarea').fill('帮我重构顶栏并多模块调整');
    const agyPlanPill = detailFrame.locator('#advice-local-mod-tools .advice-mode-pill[data-insert-text="[/plan](slashCommand;plan) "]');
    await agyPlanPill.waitFor({ state: 'visible', timeout: 5000 });
    await agyPlanPill.click();
    await win.waitForTimeout(160);
    assert.ok(
      (await detailFrame.locator('#doc-prompt-textarea').inputValue()).startsWith('[/plan](slashCommand;plan) '),
      'clicking Antigravity plan shortcut pill must prepend [/plan](slashCommand;plan) at prompt start'
    );
    await detailFrame.locator('#advice-local-mod-tools .advice-mode-pill.is-used').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel .advice-exec-tip').count(), 0);

    // Typing plain /plan in Antigravity warns and offers 1-click upgrade to [/plan](slashCommand;plan)
    await detailFrame.locator('#doc-prompt-textarea').fill('/plan 你理解我的需求，做好规划。');
    await detailFrame.locator('#doc-advice-panel .advice-exec-tip [data-action="advice-insert-text"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await detailFrame.locator('#doc-advice-panel').innerText()).includes('纯文本 /plan 不会自动触发'));
    await detailFrame.locator('#doc-advice-panel .advice-exec-tip [data-action="advice-insert-text"]').click();
    await win.waitForTimeout(180);
    assert.equal(
      await detailFrame.locator('#doc-prompt-textarea').inputValue(),
      '[/plan](slashCommand;plan) 你理解我的需求，做好规划。',
      '1-click upgrade must replace bare /plan with [/plan](slashCommand;plan)'
    );

    // Clearing prompt back to empty keeps categorized non-AI panel responsive without calling AI
    await detailFrame.locator('#doc-prompt-textarea').fill('');
    await detailFrame.locator('#doc-advice-panel[data-advice-mode="prep"][data-advice-ready="1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detailFrame.locator('#doc-advice-panel').getAttribute('data-cli-pending'), '0');

    // 5d. Verify project-bound local session picker (1-click bind without pasting ID) via import modal manual blank Session
    await win.locator('#btn-mode-sessions').click();
    await sidebarFrame.locator('[data-action="import-agy-sessions"]').first().click();
    await win.locator('#modal-agy-import:not(.hidden)').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-import-manual-btn').click();
    await win.locator('#modal-agy-import.hidden').waitFor({ state: 'attached', timeout: 5000 });
    await win.waitForTimeout(250);
    if (await win.locator('#btn-close-inspector').isVisible().catch(() => false)) {
      await win.locator('#btn-close-inspector').click();
      await win.waitForTimeout(250);
    }
    await sidebarFrame.locator('.session-group:not(.is-topic) [data-action="setup-group-meta"]').first().waitFor({ state: 'visible', timeout: 5000 });
    await sidebarFrame.locator('.session-group:not(.is-topic) [data-action="setup-group-meta"]').first().click();
    await sidebarFrame.locator('.session-local-picker [data-action="pick-local-session"]').first().waitFor({ state: 'visible', timeout: 5000 });
    const pickerText = await sidebarFrame.locator('.session-local-picker').innerText();
    assert.ok(pickerText.includes('优化列表空状态间距与图标'), 'picker must show recent conversation from bound Antigravity project');
    assert.ok(!pickerText.includes('其他仓库对话'), 'unrelated folder sessions must stay hidden behind toggle by default');
    await sidebarFrame.locator('.session-local-picker [data-action="pick-local-session"]').first().click();
    await win.waitForTimeout(200);
    assert.equal(await sidebarFrame.locator('.session-group:not(.is-topic) [data-action="setup-group-meta"]').count(), 0, '绑定本地对话后待关联提示应消失');
    assert.equal(await sidebarFrame.locator('.session-brand-btn').count(), 0, '左栏不再显示可点击切换 AI 客户端的品牌图标按钮');

    // Switch back to Drafts to verify AI advice tab still stays clean without retired snippet picker
    await win.locator('#btn-mode-drafts').click();
    await win.waitForTimeout(300);
    await detailFrame.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detailFrame.locator('[data-action="open-snippet-picker"]').count(), 0, 'snippet picker button must be completely removed');
    await detailFrame.locator('#doc-prompt-textarea').fill('确认使用当前文件夹的 AI 来修改空状态间距');
    await detailFrame.locator('[data-action="copy-prompt"]').click();
    assert.equal(await detailFrame.locator('.sent-card').count(), 0, '复制草稿不再生成已发锁定卡片');
    await waitForCondition(
      win,
      async () => (await app.evaluate(({ clipboard }) => clipboard.readText())).includes('确认使用当前文件夹的 AI'),
      4000,
      'copy-prompt must copy prompt to clipboard'
    );

    // 5e. 父子主题（子主题、归属上级、双窗对照）已下线：主题设置不再提供创建子主题或层级配置块
    const liveTd = win.frameLocator('iframe[src*="/view/task-detail"]').first();
    await win.locator('#btn-topbar-task-detail').click();
    await liveTd.locator('.td-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await liveTd.locator('[data-action="create-child-task"], #td-parent-banner, #td-parent-select').count(), 0, '父子主题配置入口应已彻底下线');
    assert.ok(!(await liveTd.locator('body').innerText()).includes('子主题'), '主题设置页不应再出现子主题字样');

    // 6. Verify disk persistence
    const stateFile = path.join(tmpHome, '.ai-collab-planner', 'planner-state.json');
    const diskJson = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const savedTask = diskJson.tasks[0];
    assert.equal(savedTask.snippets, undefined);
    assert.equal(savedTask.modules, undefined);
    assert.equal(savedTask.productMap, undefined);
    assert.equal(diskJson.userPreferences, undefined);
    assert.equal(diskJson.sharedSnippets, undefined);
    assert.ok((savedTask.aiConfig?.snapshot?.skills?.length || 0) >= 1);
    const savedStudioIdx = JSON.parse(fs.readFileSync(path.join(tmpHome, '.ai-library-studio', 'library-index.json'), 'utf8'));
    assert.ok(Object.values(savedStudioIdx.skillUsageNotes || {}).includes('改页面布局和按钮间距时必用'), 'custom skill usage note must live in library-index.json');

    assert.deepEqual(errors, []);
  });

  it('IT-037: supports Obsidian-style per-task windows and copy-and-jump preserves image attachment paths', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-electron-e2e-'));
    tempDirs.push(tmpHome);

    const app = await launchPlannerApp(tmpHome);

    const win1 = await firstPlannerWindow(app);
    const errors: string[] = [];
    win1.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    win1.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await waitForPlannerReady(win1);

    const createTask = async (title: string) => {
      await win1.locator('button[data-cmd="newTask"]').click();
      await win1.locator('#modal-input').waitFor({ state: 'visible', timeout: 5000 });
      await win1.locator('#input-field').fill(title);
      await win1.locator('#input-ok').click();
      await win1.locator('#modal-input').waitFor({ state: 'hidden', timeout: 5000 });
      await win1.waitForFunction((t: string) => Boolean(document.getElementById('topbar-task-title')?.textContent?.includes(t)), title, { timeout: 5000 });
    };
    await createTask('独立窗口A');
    await createTask('当前保留B');

    // 1. Open "独立窗口A" in its own dedicated window via #task-ctx-popover 🪟 button
    const secondWinPromise = app.waitForEvent('window');
    await win1.locator('#btn-task-context').click();
    await win1.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    await win1.locator('#task-ctx-list .task-ctx-item', { hasText: '独立窗口A' }).locator('.task-ctx-item-win').click();
    const win2 = await secondWinPromise;
    await win2.waitForLoadState('domcontentloaded');
    await win2.waitForFunction(() => Boolean(document.getElementById('topbar-task-title')?.textContent?.includes('独立窗口A')), undefined, { timeout: 5000 });

    assert.equal(app.windows().length, 2, 'must open a second dedicated BrowserWindow for task A');
    assert.ok((await win1.locator('#topbar-task-title').innerText()).includes('当前保留B'), 'win1 must keep its own active task');
    assert.ok((await win2.title()).includes('独立窗口A'), 'win2 title must reflect its vault task name');

    const anyWinVisible = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some((w) => w.isVisible())
    );
    assert.equal(anyWinVisible, false, 'multi-window test must also remain hidden in silent test mode');

    // IT-202: verify #task-ctx-popover visually separates open windows ("已开窗口") from unopened themes ("未打开")
    await win1.locator('#btn-task-context').click();
    await win1.locator('#task-ctx-popover').waitFor({ state: 'visible', timeout: 5000 });
    const ctxVisualCheck = await win1.evaluate(() => {
      const list = document.getElementById('task-ctx-list');
      if (!list) return null;
      const headers = Array.from(list.querySelectorAll('.task-ctx-section-header')).map((el) => ({
        group: el.getAttribute('data-task-group'),
        text: (el.textContent || '').trim()
      }));
      const items = Array.from(list.querySelectorAll('.task-ctx-item')).map((el) => {
        const cs = getComputedStyle(el);
        const dot = el.querySelector('.task-ctx-dot');
        return {
          title: (el.querySelector('.task-ctx-item-name')?.textContent || '').trim(),
          state: el.getAttribute('data-window-state'),
          hasActiveClass: el.classList.contains('is-active'),
          hasOpenWinRowClass: el.classList.contains('is-open-win-row'),
          bg: cs.backgroundColor,
          dotClass: dot ? dot.className : '',
          dotBg: dot ? getComputedStyle(dot).backgroundColor : '',
          currentPill: (el.querySelector('.task-ctx-status-pill.is-current')?.textContent || '').trim(),
          openBtn: (el.querySelector('.task-ctx-item-win.is-open-win')?.textContent || '').trim()
        };
      });
      return { headers, items, hasDivider: list.querySelectorAll('.task-ctx-section-divider').length === 1 };
    });
    assert.ok(ctxVisualCheck, 'task-ctx-list must exist');
    assert.equal(ctxVisualCheck.headers.length, 2, 'must render open & closed section headers when both exist');
    assert.equal(ctxVisualCheck.headers[0].group, 'open');
    assert.ok(ctxVisualCheck.headers[0].text.includes('已开窗口') && ctxVisualCheck.headers[0].text.includes('2'));
    assert.equal(ctxVisualCheck.headers[1].group, 'closed');
    assert.ok(ctxVisualCheck.headers[1].text.includes('未打开'));
    assert.equal(ctxVisualCheck.hasDivider, true, 'must render hairline divider between open and unopened groups');
    assert.equal(ctxVisualCheck.items[0].title, '当前保留B', 'current window must be pinned first');
    assert.equal(ctxVisualCheck.items[0].state, 'current');
    assert.equal(ctxVisualCheck.items[0].currentPill, '当前');
    assert.ok(ctxVisualCheck.items[0].dotClass.includes('is-current'));
    assert.equal(ctxVisualCheck.items[1].title, '独立窗口A', 'other open window must appear directly under current window');
    assert.equal(ctxVisualCheck.items[1].state, 'open');
    assert.equal(ctxVisualCheck.items[1].hasOpenWinRowClass, true);
    assert.ok(ctxVisualCheck.items[1].dotClass.includes('is-open'));
    assert.ok(ctxVisualCheck.items[1].openBtn.includes('切过去'));
    assert.ok(ctxVisualCheck.items[2] && ctxVisualCheck.items[2].state === 'closed', 'unopened themes must appear in the lower group');
    assert.ok(ctxVisualCheck.items[2].dotClass.includes('is-closed'));
    assert.notEqual(ctxVisualCheck.items[1].dotBg, ctxVisualCheck.items[2].dotBg, 'open-window dot must be solid colored while unopened dot is hollow');
    assert.notEqual(ctxVisualCheck.items[0].bg, ctxVisualCheck.items[1].bg, 'current-window row must keep unique focal highlight');

    // Clicking open-window pill on an already-open task focuses existing window without spawning a 3rd window
    await win1.locator('#task-ctx-list .task-ctx-item', { hasText: '独立窗口A' }).locator('.task-ctx-item-win.is-open-win').click();
    await win1.waitForTimeout(250);
    assert.equal(app.windows().length, 2, 'must deduplicate already-open task window like Obsidian Vault');

    // Clicking the row of "独立窗口A" in win1 must NOT switch win1 onto A (would create 2 windows on A!); win1 must stay on B
    await win1.locator('#btn-task-context').click();
    await win1.locator('#task-ctx-list .task-ctx-item', { hasText: '独立窗口A' }).click();
    await win1.waitForTimeout(250);
    assert.equal(app.windows().length, 2, 'clicking open task row must not spawn duplicate window');
    assert.ok((await win1.locator('#topbar-task-title').innerText()).includes('当前保留B'), 'win1 must not switch onto a task already open in win2');

    // Opening openTaskWindowPicker via more-menu and picking "独立窗口A" must also refuse to open a 2nd window for A
    await win1.locator('#btn-more-menu').click();
    await win1.locator('#more-menu [data-cmd="openTaskWindowPicker"]').click();
    await win1.locator('#modal-quickpick').waitFor({ state: 'visible', timeout: 5000 });
    await win1.locator('#qp-list .qp-item', { hasText: '独立窗口A' }).click();
    await win1.locator('#modal-quickpick').waitFor({ state: 'hidden', timeout: 5000 });
    await win1.waitForTimeout(250);
    assert.equal(app.windows().length, 2, 'window picker must never open a 2nd window for the same theme task');
    assert.ok((await win1.locator('#topbar-task-title').innerText()).includes('当前保留B'), 'win1 must remain on B after picking A from picker');

    // 2. Verify copying draft with pasted image preserves attachment paths & 备注说明 supports screenshot attachment
    const sidebar1 = win1.frame({ url: /\/view\/sidebar/ });
    const detail1 = win1.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar1 && detail1, 'sidebar and detail frames must exist in win1');

    await win1.locator('#btn-mode-drafts').click();
    await sidebar1.locator('[data-action="quick-record-todo"]').first().click();
    await detail1.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });

    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=';
    await detail1.evaluate((b64: string) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], 'clip-test.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const ta = document.getElementById('doc-prompt-textarea');
      if (ta) {
        ta.focus();
        ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }
    }, tinyPngBase64);

    await detail1.locator('.attach-thumb').waitFor({ state: 'visible', timeout: 5000 });
    await detail1.locator('#doc-prompt-textarea').fill('请结合这张截图检查并复制不丢路径');
    await detail1.locator('[data-action="copy-prompt"]').first().click();
    assert.equal(await detail1.locator('.sent-card').count(), 0, '复制草稿不再生成已发锁定卡片');
    await win1.waitForTimeout(300);

    const clipboardAfterPromptJump = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.match(clipboardAfterPromptJump, /请结合这张截图检查并复制不丢路径/);
    assert.match(clipboardAfterPromptJump, /\[附件路径（可直接供终端 AI 读取）\]/);
    assert.match(clipboardAfterPromptJump, /\.png/);

    // 草稿箱不展示备注入口或发送式补充按钮（备注说明归属于已发送的 Session 轮次）
    assert.equal(await detail1.locator('[data-action="copy-waiting-notes"]').count(), 0, '草稿箱不应出现发送式「复制补充」主按钮');
    assert.equal(await detail1.locator('[data-action="copy-waiting-and-jump"]').count(), 0, '草稿箱不应出现「复制并去对话」按钮');
    assert.equal(await detail1.locator('[data-action="expand-node-note"]').count(), 0, '草稿箱不应出现「添加备注」按钮');
    assert.equal(await detail1.locator('#doc-waiting-textarea').count(), 0, '草稿箱不应默认展示备注编辑框');

    assert.deepEqual(errors, []);
  });

  it('IT-071: external AI relay copies prompt, detects fresh clipboard reply on return, parses directly into outline preview, and supports aborting running jobs from Activity Center', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-relay-'));
    tempDirs.push(tmpHome);

    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const seed = {
      version: 2,
      activeTaskId: 't_relay',
      tasks: [
        {
          id: 't_relay',
          title: '外送接力测试主题',
          rootSessionId: 'agy-rel-01',
          firstPrompt: '',
          dialogs: [
            {
              id: 'dlg_rel_1',
              sessionId: 'agy-rel-01',
              kind: 'dialog',
              aiTool: 'Antigravity'
            }
          ],
          nodes: [
            {
              id: 'r_1',
              title: '给软件加一个状态栏',
              growthKind: 'main',
              status: 'done',
              promptText: '给软件加一个统一后台 AI 状态栏',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_rel_1',
              dialogMode: 'inherit',
              sessionId: 'agy-rel-01',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: Date.now() - 4000
            },
            {
              id: 'r_2',
              title: '再补一个粘贴解析',
              growthKind: 'main',
              status: 'done',
              promptText: '再顺手做一个复制切去 AI 后自动识别剪贴板并一键解析',
              isSentLocked: true,
              criteria: [],
              extraNotes: '',
              dialogId: 'dlg_rel_1',
              dialogMode: 'inherit',
              sessionId: 'agy-rel-01',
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

    const externalReplyJson = JSON.stringify({
      summary: '后台状态中心与外送接力',
      sections: [{ title: 'AI 活动中心改造', nodeIds: ['r_1', 'r_2'] }],
      items: [
        { id: 'r_1', title: '统一后台AI状态栏', parentId: '' },
        { id: 'r_2', title: '剪贴板一键回填解析', parentId: 'r_1' }
      ]
    });

    const app = await launchPlannerApp(tmpHome, {
      ACP_MOCK_OUTLINE_JSON: externalReplyJson,
      ACP_MOCK_OUTLINE_DELAY_MS: '8000'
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

    // 1. Start a slow running job and abort it cleanly from topbar Activity Center popover
    await sidebar.locator('.session-head[data-group-key="dlg_rel_1"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-auto-outline"]').click();
    await win.locator('#btn-outline-jobs-pill.is-running').waitFor({ state: 'visible', timeout: 3000 });
    await win.locator('#btn-outline-jobs-pill').click();
    await win.locator('#outline-jobs-popover [data-ai-act="abort"]').waitFor({ state: 'visible', timeout: 3000 });
    await win.locator('#outline-jobs-popover [data-ai-act="abort"]').click();
    await win.locator('#btn-outline-jobs-pill').waitFor({ state: 'hidden', timeout: 3000 });

    // 2. Start external AI relay from Session right-click menu -> shows awaiting_paste pill
    await sidebar.locator('.session-head[data-group-key="dlg_rel_1"]').click({ button: 'right' });
    await sidebar.locator('[data-ctx-action="sub-group-sync"]').click();
    await sidebar.locator('[data-ctx-action="group-relay-outline"]').click();
    await win.locator('#btn-outline-jobs-pill.is-awaiting').waitFor({ state: 'visible', timeout: 3000 });
    await sidebar.locator('.session-head[data-group-key="dlg_rel_1"] .session-outline-pill.is-awaiting').waitFor({ state: 'visible', timeout: 3000 });

    // Prompt must be in clipboard and NOT yet flagged as clip-ready
    const copiedPrompt = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copiedPrompt.includes('r_1') && copiedPrompt.includes('r_2'), 'relay should copy complete outline prompt to clipboard');
    assert.equal(await win.locator('#btn-outline-jobs-pill.is-clip-ready').count(), 0);

    // 3. Simulate user copying external AI JSON reply and returning to app -> pill flips to is-clip-ready
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), externalReplyJson);
    await win.locator('#btn-outline-jobs-pill').click(); // opens popover and triggers checkRelayClipboard
    await win.locator('#btn-outline-jobs-pill.is-clip-ready').waitFor({ state: 'visible', timeout: 3000 });

    // 4. Click one-click clipboard parse button -> opens #modal-session-outline directly!
    await win.locator('#outline-jobs-popover [data-ai-act="paste-clip"]').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'visible', timeout: 5000 });
    assert.ok((await win.locator('#outline-preview-tree').innerText()).includes('剪贴板一键回填解析'));

    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline').waitFor({ state: 'hidden', timeout: 5000 });
    await win.waitForTimeout(300);

    const disk = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    assert.deepEqual(
      disk.tasks[0].dialogs[0].sections.map((s: { title: string }) => s.title),
      ['AI 活动中心改造']
    );
    const n2 = disk.tasks[0].nodes.find((n: { id: string }) => n.id === 'r_2');
    assert.equal(n2?.parentId, 'r_1');
    assert.equal(n2?.title, '剪贴板一键回填解析');
    assert.equal(n2?.promptText, '再顺手做一个复制切去 AI 后自动识别剪贴板并一键解析', 'original promptText stays untouched');

    assert.deepEqual(errors, []);
  });

  it('IT-116: Writing Advisor resets target tool on node switch, runs honest generic mode for unassigned todos, persists todo aiTool into promoted Session, and filters starred quick skills by client', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it116-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const agySkillKey = 'antigravity:skill:/tmp/repo116/.agents/skills/agy-ui/SKILL.md';
    const claudeSkillKey = 'claude:skill:/tmp/repo116/.claude/skills/claude-audit/SKILL.md';
    const seed = {
      version: 2,
      activeTaskId: 'task_116',
      tasks: [
        {
          id: 'task_116',
          title: '多端切换与待办记忆验证',
          firstPrompt: '待办与正式对话验证',
          projectPath: '/tmp/repo116',
          projectLinks: [{ id: 'lnk_116', title: 'Repo', path: '/tmp/repo116' }],
          aiConfig: {
            quickCustomized: true,
            quickKeys: ['builtin:plan', agySkillKey, claudeSkillKey],
            snapshot: {
              scannedAt: Date.now() - 1000,
              includeGlobal: true,
              scannedPaths: ['/tmp/repo116'],
              dirDetections: [],
              tools: [
                {
                  tool: 'claude',
                  label: 'Claude Code',
                  configured: true,
                  scopes: ['project'],
                  activeRuleCount: 0,
                  activeSkillCount: 1,
                  activeHookCount: 0,
                  activeMcpCount: 0,
                  shelvedCount: 0
                },
                {
                  tool: 'antigravity',
                  label: 'Antigravity (agy)',
                  configured: true,
                  scopes: ['project'],
                  activeRuleCount: 0,
                  activeSkillCount: 1,
                  activeHookCount: 0,
                  activeMcpCount: 0,
                  shelvedCount: 0
                }
              ],
              skills: [
                {
                  key: claudeSkillKey,
                  tool: 'claude',
                  toolLabel: 'Claude Code',
                  scope: 'project',
                  name: 'claude-audit',
                  description: 'Claude 专属检查技能',
                  triggerHint: '输入 /claude-audit 触发',
                  slashCommand: '/claude-audit',
                  filePath: '/tmp/repo116/.claude/skills/claude-audit/SKILL.md',
                  sourcePath: '/tmp/repo116',
                  kind: 'skill',
                  status: 'active'
                },
                {
                  key: agySkillKey,
                  tool: 'antigravity',
                  toolLabel: 'Antigravity (agy)',
                  scope: 'project',
                  name: 'agy-ui',
                  description: 'Antigravity 专属界面技能',
                  triggerHint: '输入 [agy-ui](slashCommand;agy-ui) 触发',
                  slashCommand: '/agy-ui',
                  filePath: '/tmp/repo116/.agents/skills/agy-ui/SKILL.md',
                  sourcePath: '/tmp/repo116',
                  kind: 'skill',
                  status: 'active'
                }
              ],
              artifacts: [],
              projectHighlights: []
            }
          },
          createdAt: Date.now() - 10000,
          updatedAt: Date.now() - 1000,
          dialogs: [
            { id: 'dlg_116_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true },
            { id: 'dlg_116_claude', title: 'Claude 专项会话', kind: 'dialog', aiTool: 'Claude Code', sessionId: 'sess_claude_116' }
          ],
          nodes: [
            {
              id: 'n116_todo',
              title: '待办第一条',
              promptText: '准备梳理弹窗交互设计',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: '',
              dialogId: 'dlg_116_pool',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 5000,
              updatedAt: Date.now() - 5000
            },
            {
              id: 'n116_claude',
              title: 'Claude 代码审查',
              promptText: '帮我检查一下接口并发安全',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: 'sess_claude_116',
              dialogId: 'dlg_116_claude',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 4000,
              updatedAt: Date.now() - 4000
            }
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
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');

    // 1. Switch to ✎ 写需求 -> writing assistant opens by default in 3rd column, always Antigravity, no tool selector, excludes legacy claude-audit
    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#btn-prompt-advice').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-advice-panel[data-advice-ready="1"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('[data-change-action="advice-target-tool"]').count(), 0, '写作助手不再显示适用工具切换器');
    const agyTodoText = await detail.locator('#advice-local-mod-tools').innerText();
    assert.ok(agyTodoText.includes('agy-ui'), 'Antigravity skill must stay visible');
    assert.ok(!agyTodoText.includes('claude-audit'), 'legacy Claude skill must be filtered out automatically');
    assert.equal(await detail.locator('#advice-local-mod-tools [data-insert-text*="slashCommand;plan"]').count(), 1, 'Antigravity mode must format commands as inline chips');

    // 2. Switch to Session 台 -> Session turn renders read-only archive without Writing Advisor
    await win.locator('#btn-mode-sessions').click();
    await setSessionCardExpanded(sidebar, 'dlg_116_claude', true);
    await openNodeDetail(win, sidebar, 'n116_claude');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-advice-panel').count(), 0, 'Session turn archive must not render Writing Advisor');

    // 3. Switch back to ✎ 写需求 todo node -> keeps clean Antigravity advisor
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n116_todo"]').click();
    await detail.locator('#doc-advice-panel').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('[data-change-action="advice-target-tool"]').count(), 0);

    // 5. Copy todo prompt -> no legacy post-send strip / assignment controls, draft stays editable & remembered tool persists
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    assert.ok((await app.evaluate(({ clipboard }) => clipboard.readText())).includes('准备梳理弹窗交互设计'), '复制草稿应写入剪贴板');
    assert.equal(await detail.locator('[data-action="import-agy-sessions-from-detail"], [data-action="mark-sent-todo-done"], [data-action="split-to-new-dialog"], [data-change-action="assign-existing-dialog"], .sent-card').count(), 0, '旧发后引导条与锁定卡片应已下线');
    await detail.locator('#doc-prompt-textarea').fill('准备梳理弹窗交互设计（补充）');
    assert.equal(await detail.locator('#doc-prompt-textarea').isVisible(), true, '复制后草稿仍可直接编辑');
    await detail.locator('#doc-prompt-textarea').blur();
    await win.waitForTimeout(350);

    const diskAfterCopy116 = JSON.parse(fs.readFileSync(path.join(plannerDir, 'planner-state.json'), 'utf8'));
    const todoNode116 = diskAfterCopy116.tasks[0].nodes.find((n: { id: string }) => n.id === 'n116_todo');
    assert.equal(todoNode116?.status, 'draft', '复制草稿不应把状态改成已完成');
    assert.equal(todoNode116?.promptText, '准备梳理弹窗交互设计（补充）', '复制后编辑的新正文应落盘');

    assert.deepEqual(errors, []);
  });

  it('IT-141: sidebar ↗ jump for Antigravity copies Session ID and triggers search prompt toast, while copy-and-jump preserves prompt text without triggering Cmd+K', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it141-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const sidJump = '13936e89-c34b-49b2-b2dd-674169b7d35c';
    const seed = {
      version: 2,
      activeTaskId: 'task_141',
      tasks: [
        {
          id: 'task_141',
          title: 'Antigravity 自动搜索跳转回归',
          firstPrompt: '测试',
          dialogs: [
            { id: 'dlg_agy_141', title: '主对话 141', kind: 'dialog', aiTool: 'Antigravity', sessionId: sidJump }
          ],
          nodes: [
            {
              id: 'n_141',
              title: '待发送指令',
              promptText: '请帮我检查弹窗高度',
              status: 'draft',
              dialogMode: 'inherit',
              sessionId: sidJump,
              dialogId: 'dlg_agy_141',
              parentId: '',
              growthKind: 'main',
              createdAt: Date.now() - 2000,
              updatedAt: Date.now() - 2000
            }
          ],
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

    // 1. 左栏右键菜单点「打开原 AI 对话」：复制 Session ID，并反馈已切到 Antigravity 自动搜索
    const head = sidebar.locator('.session-head[data-group-key="dlg_agy_141"]');
    await openSessionContextMenu(sidebar, head);
    const jumpItem = sidebar.locator('#row-ctx-root [data-ctx-action="group-jump-client"]');
    const jumpTip = await jumpItem.getAttribute('title');
    assert.ok(jumpTip && jumpTip.includes('自动打开搜索填入'), 'sidebar jump menu item tooltip should describe auto-search behavior');
    await jumpItem.click();
    await win.waitForTimeout(200);

    const clipAfterJump = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.equal(clipAfterJump, sidJump, 'sidebar ↗ jump must copy full Session ID');
    const sidebarToast = await sidebar.locator('#toast').innerText();
    assert.ok(sidebarToast.includes('自动搜索 #13936e'), `expected auto-search toast, got: ${sidebarToast}`);

    // 2. 展开该 Session 并点开单轮详情抽屉：已瘦身为纯只读原话 + 备注本，无「复制并去对话」，点「复制原文」只复制原话且不触发自动搜索
    await setSessionCardExpanded(sidebar, (await head.getAttribute('data-group-key')) || '', true);
    await openNodeDetail(win, sidebar, (await sidebar.locator('.session-group[data-group-key="dlg_agy_141"] .step-row').first().getAttribute('data-node-id')) || '');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('button[data-action="copy-and-jump"]').count(), 0, 'Session 单轮详情不应再显示「复制并去对话」');
    await detail.locator('button[data-action="copy-prompt"]').click();
    await win.waitForTimeout(200);
    const clipAfterPrompt = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.equal(clipAfterPrompt, '请帮我检查弹窗高度');
    const detailToast = await detail.locator('#toast').innerText();
    assert.ok(detailToast.includes('已复制本轮原话'), `expected copy toast, got: ${detailToast}`);
    assert.ok(!detailToast.includes('自动搜索'), 'copy-prompt must not trigger Cmd+K search');

    assert.deepEqual(errors, []);
  });

  it('IT-168: 写需求/导入 Session 双主入口、发后直达导入与 Session 整理语境复盘台全链路', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it168-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const mockOutlineJson = JSON.stringify({
      summary: '理顺写需求与语境复盘台',
      realNeed: '日常改为一需求一新对话，需突出起草与语境保真供炼金台分析',
      contextSummary: '• 拍板与取舍：保留负载护栏，不做重型分析，由炼金台承接深度复盘\n• 实际落地：总览页展示起因与脉络，自动写入摘要供下游读取',
      sections: [],
      items: [
        {
          id: 'n168_s1',
          title: '对齐双软件分工与新重心',
          outcomeNote: '确认本软件聚焦起草与一阶语境清洗',
          parentId: ''
        },
        {
          id: 'n168_s2',
          title: '落地语境复盘台与写需求入口',
          outcomeNote: '总览首屏展示摘要与每轮结论并折叠管道配置',
          parentId: 'n168_s1'
        }
      ]
    });

    const now = Date.now();
    const stateFile = path.join(plannerDir, 'planner-state.json');
    fs.writeFileSync(
      stateFile,
      JSON.stringify(
        {
          version: 2,
          activeTaskId: 'task_168',
          tasks: [
            {
              id: 'task_168',
              title: 'IT-168 语境复盘测试',
              createdAt: now - 5000,
              updatedAt: now,
              dialogs: [
                { id: 'dlg_168_todo', title: '待办', sessionId: '', kind: 'topic' },
                { id: 'dlg_168_sess', title: '待整理会话', sessionId: 'sid-168-demo-001', kind: 'dialog', aiTool: 'Antigravity' }
              ],
              nodes: [
                {
                  id: 'n168_draft',
                  title: '起草一条新需求指令',
                  promptText: '帮我把首页顶栏收干净，只留核心动作',
                  status: 'draft',
                  dialogMode: 'continue',
                  dialogId: 'dlg_168_todo',
                  createdAt: now - 4000,
                  updatedAt: now - 4000
                },
                {
                  id: 'n168_s1',
                  title: '讨论软件重心调整',
                  promptText: '现在日常改成每个需求开新 Session，软件该怎么调',
                  status: 'done',
                  isSentLocked: true,
                  dialogMode: 'continue',
                  dialogId: 'dlg_168_sess',
                  createdAt: now - 3000,
                  updatedAt: now - 3000
                },
                {
                  id: 'n168_s2',
                  title: '按你的建议来',
                  promptText: '按你的建议来',
                  status: 'done',
                  isSentLocked: true,
                  dialogMode: 'continue',
                  dialogId: 'dlg_168_sess',
                  createdAt: now - 2000,
                  updatedAt: now - 2000
                }
              ]
            }
          ]
        },
        null,
        2
      ),
      'utf8'
    );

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
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar, 'sidebar frame should exist');
    assert.ok(detail, 'detail frame should exist');

    // 1. 左侧本主题轻导航栏提供「对话 / 草稿箱 / 主题设置」，宽屏整理台聚焦导入与多选，不再常驻「手动记一条」
    assert.ok((await win.locator('#btn-mode-drafts').innerText()).includes('草稿箱'));
    assert.equal(await sidebar.locator('[data-action="import-agy-sessions"]').count() >= 1, true, 'Session 台应展示导入 Session 入口');
    assert.equal(await sidebar.locator('.board-filter-right [data-action="add-new-dialog"]').count(), 0, '主筛选条不再常驻「手动记一条」');

    // 2. 切入「草稿箱」：复制草稿不再锁死，也不出现旧发后引导条；正文保持可直接编辑
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n168_draft"]').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.step-row[data-node-id="n168_draft"]').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#btn-prompt-advice.is-advice-entry').count(), 1, 'writing assistant button should carry subtle entry styling');
    await detail.locator('[data-action="copy-prompt"]').click();
    await win.waitForTimeout(250);
    assert.ok((await app.evaluate(({ clipboard }) => clipboard.readText())).includes('帮我把首页顶栏收干净'), '复制草稿应写入剪贴板');
    assert.equal(await detail.locator('[data-action="import-agy-sessions-from-detail"], [data-action="mark-sent-todo-done"], .sent-card').count(), 0, '旧发后引导条与已发卡片应已下线');
    assert.equal(await detail.locator('#doc-prompt-textarea').isVisible(), true, '复制草稿后正文仍保持可编辑');

    // 3. 回到「💬 Session 台」打开未整理 Session 总览页：未整理时连接配置默认展开，点「✨ Session 整理」产出含语境摘要的预览并应用
    await win.locator('#btn-mode-sessions').click();
    await openSessionOverview(win, sidebar, 'dlg_168_sess', { force: true });
    await waitForTabViewActive(win, 'dialog', 5000);
    await win.waitForTimeout(300);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    await dlgFrame.locator('#dlg-brief-section').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await dlgFrame.locator('#dlg-config-details').getAttribute('open'), '', 'unorganized session should keep connection details open by default');

    await dlgFrame.locator('[data-action="auto-outline-dlg"]').click();
    await dlgFrame.locator('[data-action="open-saved-outline-dlg"]').waitFor({ state: 'visible', timeout: 10000 });
    await dlgFrame.locator('[data-action="open-saved-outline-dlg"]').click();

    await win.locator('#modal-session-outline:not(.hidden)').waitFor({ state: 'visible', timeout: 5000 });
    const briefPreviewText = await win.locator('#outline-context-brief').innerText();
    assert.ok(briefPreviewText.includes('起因与诉求') && briefPreviewText.includes('一需求一新对话'), `preview modal should render realNeed, got: ${briefPreviewText}`);
    assert.ok(briefPreviewText.includes('关键结论') && briefPreviewText.includes('保留负载护栏'), `preview modal should render contextSummary, got: ${briefPreviewText}`);

    await win.locator('#outline-modal-ok').click();
    await win.locator('#modal-session-outline.hidden').waitFor({ state: 'attached', timeout: 5000 });

    // 4. 应用后：落盘 realNeed / contextSummary（供炼金台直接消费），总览首屏变身语境复盘台，连接配置默认折叠
    await waitForCondition(
      win,
      () => {
        const disk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        const d = disk.tasks[0].dialogs.find((item: { id: string }) => item.id === 'dlg_168_sess');
        return Boolean(d?.realNeed && d?.contextSummary && d?.outlineAppliedAt);
      },
      5000,
      'applying Session 整理 should persist realNeed and contextSummary onto PlanDialog'
    );

    await dlgFrame.locator('#dlg-brief-card').waitFor({ state: 'visible', timeout: 5000 });
    const briefCardText = await dlgFrame.locator('#dlg-brief-card').innerText();
    assert.ok(briefCardText.includes('起因与核心诉求') && briefCardText.includes('一需求一新对话'));
    assert.ok(briefCardText.includes('关键结论与落地') && briefCardText.includes('保留负载护栏'));
    assert.equal(await dlgFrame.locator('#dlg-outline-trail').count(), 0, 'Session overview must not duplicate the sidebar directory tree');
    assert.equal(await dlgFrame.locator('#dlg-config-details').getAttribute('open'), null, 'organized bound session should collapse connection details by default');

    // 5. 手工编辑摘要可持久化
    await dlgFrame.locator('[data-action="toggle-edit-brief"]').click();
    await dlgFrame.locator('#dlg-realneed-input').waitFor({ state: 'visible', timeout: 5000 });
    await dlgFrame.locator('#dlg-realneed-input').fill('手工补全的起因背景与核心约束');
    await dlgFrame.locator('[data-action="toggle-edit-brief"]').click();
    await waitForCondition(
      win,
      () => {
        const disk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        const d = disk.tasks[0].dialogs.find((item: { id: string }) => item.id === 'dlg_168_sess');
        return d?.realNeed === '手工补全的起因背景与核心约束';
      },
      5000,
      'manual brief edit should persist to planner-state.json'
    );

    assert.deepEqual(errors, []);
  });

  it('IT-189: 展开卡片「去原工具打开」正确触发跳转；浮层抽屉打开需求指令详情时顶栏与已发卡片不重叠、图标不挤压', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it189-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const sidJump = 'a9876543-2222-4111-8111-189189189189';
    const now = Date.now();
    const seed = {
      version: 1,
      activeTaskId: 't_189',
      tasks: [
        {
          id: 't_189',
          title: '抽屉排版与卡片跳转回归',
          dialogs: [
            {
              id: 'dlg_189_agy',
              title: '用 ui-design-rules 体检并改完 5 处重点与 3 个界面细节回归专项',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: sidJump,
              sections: [{ id: 'sec_189', title: '界面层级与窄栏适配', order: 0 }]
            }
          ],
          nodes: [
            {
              id: 'n_189_1',
              title: 'ui-design-rules 审出 5 处界面重点与长标题压测验收',
              promptText: '/ui-design-rules 替我审一下现在的界面与交互',
              waitingNotes: '',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_189_agy',
              sectionId: 'sec_189',
              sessionId: sidJump,
              growthKind: 'main',
              createdAt: now - 2000,
              updatedAt: now - 1000
            },
            {
              id: 'n_189_2',
              title: '第二轮跟进微调',
              promptText: '检查窄抽屉下的卡片与备注区域换行',
              waitingNotes: '',
              status: 'waiting',
              isSentLocked: true,
              dialogId: 'dlg_189_agy',
              sectionId: 'sec_189',
              sessionId: sidJump,
              growthKind: 'main',
              createdAt: now - 500,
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
    await win.setViewportSize({ width: 1080, height: 760 });
    await waitForPlannerReady(win);

    const sidebar = win.frame({ url: /\/view\/sidebar/ });
    const detail = win.frame({ url: /\/view\/detail/ });
    assert.ok(sidebar && detail, 'sidebar and detail frames should exist');

    // 1. 展开 Session 卡片并点击底部「去原工具打开」按钮：必须触发 jumpClientSession，复制 Session ID 并弹 Toast
    await setSessionCardExpanded(sidebar, 'dlg_189_agy', true);
    const cardJumpBtn = sidebar.locator('.session-group[data-group-key="dlg_189_agy"] [data-action="card-jump-client"]');
    await cardJumpBtn.waitFor({ state: 'visible', timeout: 5000 });
    await app.evaluate(({ clipboard }) => clipboard.writeText('before-jump-sentinel'));
    await cardJumpBtn.click();
    await waitForCondition(
      win,
      async () => (await app.evaluate(({ clipboard }) => clipboard.readText())) === sidJump,
      5000,
      'clicking card 「去原工具打开」 must invoke jumpClientSession and copy full Session ID'
    );
    const sidebarToast = await sidebar.locator('#toast').innerText();
    assert.ok(
      sidebarToast.includes('自动搜索 #a98765') || sidebarToast.includes('Antigravity'),
      `expected jump toast after clicking card 「去原工具打开」, got: ${sidebarToast}`
    );

    // 2. 在对话流点击该轮次打开右侧浮层抽屉（窄宽度 ~450px），断言极简只读档案与备注本零重叠、零裁切
    await openNodeDetail(win, sidebar, 'n_189_1');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForTimeout(300);

    const checkNoOverlapInDrawer = async (label: string) => {
      const metrics = await detail.evaluate(() => {
        const intersect = (a: DOMRect | null, b: DOMRect | null) => {
          if (!a || !b) return false;
          return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        };
        const turnHead = document.querySelector('.session-turn-meta-row')?.getBoundingClientRect() || null;
        const turnTitleWrap = document.querySelector('.session-turn-num')?.getBoundingClientRect() || null;
        const turnNav = document.querySelector('.session-turn-nav')?.getBoundingClientRect() || null;
        const archHead = document.querySelector('.turn-archive-head')?.getBoundingClientRect() || null;
        const archMeta = document.querySelector('.turn-archive-meta')?.getBoundingClientRect() || null;
        const copyBtn = document.querySelector('.turn-copy-btn')?.getBoundingClientRect() || null;
        const noteHead = document.querySelector('.turn-note-card .node-note-head')?.getBoundingClientRect() || null;
        const attachBtn = document.querySelector('.turn-attach-btn')?.getBoundingClientRect() || null;
        return {
          titleOverlapsNav: intersect(turnTitleWrap, turnNav),
          navOverflowHead: Boolean(turnHead && turnNav && turnNav.right > turnHead.right + 2),
          metaOverlapsCopy: intersect(archMeta, copyBtn),
          copyOverflowHead: Boolean(archHead && copyBtn && copyBtn.right > archHead.right + 2),
          attachOverflowNoteHead: Boolean(noteHead && attachBtn && attachBtn.right > noteHead.right + 2)
        };
      });
      assert.equal(metrics.titleOverlapsNav, false, `${label}: turn title must not overlap prev/next nav`);
      assert.equal(metrics.navOverflowHead, false, `${label}: turn nav must stay within header`);
      assert.equal(metrics.metaOverlapsCopy, false, `${label}: archive meta must not overlap copy button`);
      assert.equal(metrics.copyOverflowHead, false, `${label}: copy button must stay within archive head`);
      assert.equal(metrics.attachOverflowNoteHead, false, `${label}: note attach button must stay within note head`);
    };

    await checkNoOverlapInDrawer('session turn archive in 1080px window drawer');

    // 切到更窄 920px 窗口复核零重叠
    await win.setViewportSize({ width: 920, height: 700 });
    await win.waitForTimeout(250);
    await checkNoOverlapInDrawer('session turn archive in 920px narrow window drawer');

    assert.deepEqual(errors, []);
  });

  it('IT-190: 对话模式三页彻底收口（单轮只读原话+备注本、总览去重复脉络与分组类型、主列表去状态点与新增指令入口，草稿箱不受影响）', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it190-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });

    const now = Date.now();
    const sid = '19001900-aaaa-4111-8111-190190190190';
    const seed = {
      version: 2,
      activeTaskId: 't_190',
      tasks: [
        {
          id: 't_190',
          title: '对话模式极简回溯台回归',
          dialogs: [
            { id: 'dlg_190_pool', title: '待办池', kind: 'topic', sessionId: '', isInbox: true },
            {
              id: 'dlg_190_sess',
              title: '架构收口与界面做减法',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: sid,
              realNeed: '让对话模式回归纯整理与回溯，不再背着旧草稿编辑器的包袱',
              contextSummary: '• 拍板结论：单轮详情改为只读原话 + 备注本\n• 落地范围：总览去掉重复轮次列表，主列表去掉状态点与新增指令入口',
              outlineAppliedAt: now - 1000,
              outlineNodeIds: ['n_190_1', 'n_190_2'],
              sections: [{ id: 'sec_190', title: '核心界面减法', order: 0 }]
            }
          ],
          nodes: [
            {
              id: 'n_190_draft',
              title: '草稿箱待打磨条目',
              promptText: '这是草稿箱里的未发草稿，应保留完整写作体验',
              status: 'draft',
              dialogId: 'dlg_190_pool',
              dialogMode: 'inherit',
              sessionId: '',
              growthKind: 'main',
              createdAt: now - 5000,
              updatedAt: now - 5000
            },
            {
              id: 'n_190_1',
              title: '第一轮：梳理对话模式信息架构',
              promptText: '帮我重新梳理对话模式主页面、Session详情和单轮详情该留什么、砍什么',
              waitingNotes: '复盘备注：这一轮定下了只读档案+备注本方向',
              status: 'done',
              isSentLocked: true,
              dialogId: 'dlg_190_sess',
              sectionId: 'sec_190',
              sessionId: sid,
              growthKind: 'main',
              createdAt: now - 3000,
              updatedAt: now - 2000
            },
            {
              id: 'n_190_2',
              title: '第二轮：落地减法并验证',
              promptText: '可以，按这个方案直接帮我清理落地',
              waitingNotes: '',
              status: 'draft',
              isSentLocked: false,
              dialogId: 'dlg_190_sess',
              sectionId: 'sec_190',
              sessionId: sid,
              growthKind: 'main',
              createdAt: now - 1000,
              updatedAt: now - 500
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

    // 1. 「对话」模式主页面：无常驻「手动记一条」、展开卡片无状态圆点、分段无 ＋ 按钮，右键菜单已清干净
    assert.equal(await sidebar.locator('.board-filter-right [data-action="add-new-dialog"]').count(), 0, '筛选条不再常驻「手动记一条」');
    await setSessionCardExpanded(sidebar, 'dlg_190_sess', true);
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_190_sess"] .status-glyph').count(), 0, '对话轮次前不再渲染状态圆点');
    assert.equal(await sidebar.locator('.session-group[data-group-key="dlg_190_sess"] .sec-add-btn').count(), 0, '分段标题旁不再渲染 ＋ 新增指令按钮');

    // 检查 Session 右键、分段右键、单轮右键均已剔除旧编辑入口
    await openSessionContextMenu(sidebar, sidebar.locator('.session-head[data-group-key="dlg_190_sess"]'));
    assert.equal(await sidebar.locator('#row-ctx-root [data-ctx-action="group-add-step"]').count(), 0, 'Session 右键不应包含新增需求');
    await sidebar.locator('#row-ctx-root [data-ctx-action="sub-group-meta"]').click();
    assert.equal(await sidebar.locator('#row-ctx-root [data-ctx-action="group-set-topic"]').count(), 0, 'Session 绑定子菜单不应包含「转为待办」');
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

    await sidebar.locator('.session-section-head[data-section-id="sec_190"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await sidebar.locator('#row-ctx-root [data-ctx-action="section-add-step"]').count(), 0, '分段右键不应包含新增需求');
    assert.equal(await sidebar.locator('#row-ctx-root [data-ctx-action="section-add-plain-after"]').count(), 0, '分段右键不应包含组外新增');
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

    await sidebar.locator('.step-row[data-node-id="n_190_1"]').click({ button: 'right' });
    await sidebar.locator('#row-context-menu').waitFor({ state: 'visible', timeout: 5000 });
    for (const removed of ['grow-deepen', 'grow-bundle', 'sub-move-dialog', 'sub-move-task', 'move-to-clean-dialog', 'indent-step', 'copy-node-id']) {
      assert.equal(await sidebar.locator(`#row-ctx-root [data-ctx-action="${removed}"]`).count(), 0, `单轮右键不应包含旧菜单项 ${removed}`);
    }
    await sidebar.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

    // 2. 侧边「单轮详情页」：即使是旧未锁草稿态节点也始终展示极简只读原话 + 备注本，且外框标题显示所属 Session 名不重复
    await openNodeDetail(win, sidebar, 'n_190_1');
    await detail.locator('.turn-archive-card').waitFor({ state: 'visible', timeout: 5000 });
    await win.waitForFunction(
      () => (document.getElementById('inspect-mini-title')?.textContent || '').includes('架构收口与界面做减法'),
      undefined,
      { timeout: 5000 }
    );
    const drawerTitle = await win.locator('#inspect-mini-title').innerText();
    assert.ok(drawerTitle.includes('架构收口与界面做减法') && !drawerTitle.includes('Antigravity'), `外框抽屉栏应干净展示所属 Session 名（不再重复拼工具名），实得：${drawerTitle}`);
    assert.ok(!drawerTitle.includes('第一轮'), '外框抽屉栏不应与页内短标题重复');
    assert.equal(await detail.locator('.status-check-bar').count(), 0, '单轮详情不应渲染底部状态栏');
    assert.equal(await detail.locator('#doc-meta-toggle-btn').count(), 0, '单轮详情不应渲染底部标签按钮');
    assert.equal(await detail.locator('[data-action="unlock-sent"]').count(), 0, '单轮详情不应渲染修改原文按钮');
    assert.equal(await detail.locator('[data-action="copy-and-jump"]').count(), 0, '单轮详情不应渲染复制并去对话按钮');
    assert.equal(await detail.locator('[data-action="toggle-focus-write"]').count(), 0, '单轮详情不应渲染专注按钮');
    assert.equal(await detail.locator('.turn-copy-btn').count(), 1, '单轮原话只保留唯一复制原文按钮');
    assert.equal(await detail.locator('#doc-waiting-textarea').inputValue(), '复盘备注：这一轮定下了只读档案+备注本方向');

    // 点「下一轮 ▶」严格在同一 Session 内翻到第 2 轮（即使第 2 轮底层 status=draft 也依然是只读档案+备注本，且到末尾禁用下一轮不跳去草稿箱）
    await detail.locator('.session-turn-nav [data-action="nav-step"]').nth(1).click();
    await detail.locator('.session-turn-title', { hasText: '第二轮：落地减法并验证' }).waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-prompt-textarea').count(), 0, '对话内的轮次绝不可退回草稿正文编辑器');
    assert.equal(await detail.locator('.session-turn-nav [data-action="nav-step"]').nth(1).isDisabled(), true, '末轮后「下一轮」必须禁用，不跨组跳去草稿箱');
    await detail.locator('#doc-waiting-textarea').fill('第二轮新加的复盘备注');
    await detail.locator('#doc-waiting-textarea').blur();
    await win.waitForTimeout(300);

    // 3. 侧边「Session 详情页（对话总览）」：去掉重复对话脉络与分组类型，保留摘要、实况与查看完整聊天记录/缺省引导
    await win.locator('#btn-inspect-open-overview').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#btn-inspect-open-overview').click();
    await waitForTabViewActive(win, 'dialog', 5000);
    const dlgFrame = win.frame({ url: /\/view\/dialog/ });
    assert.ok(dlgFrame, 'dialog overview frame should exist');
    await dlgFrame.locator('#dlg-brief-card').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await dlgFrame.locator('#dlg-turns-section').count(), 0, '对话总览不应再重复渲染对话脉络轮次列表');
    assert.equal(await dlgFrame.locator('[data-action="set-dlg-kind"]').count(), 0, '对话总览不应再渲染分组类型切换');
    assert.equal(await dlgFrame.locator('#dlg-direct-actions-slot').count(), 1, '对话总览应直给聊天记录或查找引导槽位');

    // 4. 关闭右侧抽屉后，打开导入弹窗 -> 左下角保留「＋ 手动新建空白对话」次要入口，点后新建空白对话并直达其总览页
    await closeInspector(win, sidebar);
    await sidebar.locator('[data-action="import-agy-sessions"]').first().click();
    await win.locator('#modal-agy-import:not(.hidden)').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#agy-import-manual-btn').click();
    await win.locator('#modal-agy-import.hidden').waitFor({ state: 'attached', timeout: 5000 });
    await sidebar.waitForFunction(() => document.querySelectorAll('.session-group.is-main').length === 2, undefined, { timeout: 5000 });

    // 5. 切回「草稿箱」：草稿正文可编辑、复制草稿与写作助手 100% 完好，旧状态栏/标签/状态点保持下线
    await win.locator('#btn-mode-drafts').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#btn-prompt-advice').isVisible(), true, '草稿箱写作助手必须完好');
    assert.equal(await detail.locator('#doc-prompt-textarea').isVisible(), true, '草稿箱正文编辑器必须完好');
    assert.equal((await detail.locator('[data-action="copy-prompt"]').innerText()).includes('复制草稿'), true, '草稿箱主按钮应为「复制草稿」');
    assert.equal(await detail.locator('.status-check-bar, #doc-meta-toggle-btn').count(), 0, '草稿箱状态栏与标签按钮应已下线');
    assert.equal(await sidebar.locator('.session-group.is-topic .status-glyph').count(), 0, '草稿箱左栏状态点应已下线');

    assert.deepEqual(errors, []);
  });

  it('IT-199: 草稿箱移除「添加备注」入口、旧草稿历史备注默认折叠兼容，Session 轮次备注与截图粘贴完好', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-it199-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    fs.mkdirSync(plannerDir, { recursive: true });
    const now = Date.now();
    const seeded = {
      version: 2,
      activeTaskId: 't_199',
      tasks: [
        {
          id: 't_199',
          title: '草稿减法与对话备注边界',
          dialogs: [
            {
              id: 'dlg_199_pool',
              title: '草稿箱',
              kind: 'topic',
              aiTool: 'Antigravity',
              sessionId: '',
              createdAt: now - 30000
            },
            {
              id: 'dlg_199_sess',
              title: '线上排查主对话',
              kind: 'dialog',
              aiTool: 'Antigravity',
              sessionId: 'sess-199-a',
              createdAt: now - 20000
            }
          ],
          nodes: [
            {
              id: 'n_199_draft_clean',
              title: '干净的新草稿',
              dialogId: 'dlg_199_pool',
              status: 'draft',
              promptText: '帮我精简草稿箱编辑区。',
              waitingNotes: '',
              children: [],
              createdAt: now - 15000,
              updatedAt: now - 15000
            },
            {
              id: 'n_199_draft_legacy',
              title: '带旧备注的历史草稿',
              dialogId: 'dlg_199_pool',
              status: 'draft',
              promptText: '这是之前写的草稿正文。',
              waitingNotes: '历史旧备注：上线前核对兼容数据',
              children: [],
              createdAt: now - 14000,
              updatedAt: now - 14000
            },
            {
              id: 'n_199_turn_1',
              title: '第一轮：排查接口超时',
              dialogId: 'dlg_199_sess',
              status: 'done',
              isSentLocked: true,
              promptText: '帮我定位一下接口超时原因。',
              waitingNotes: '已发轮次备注：复盘时重点关注连接池',
              children: [],
              createdAt: now - 10000,
              updatedAt: now - 10000
            }
          ],
          createdAt: now - 40000,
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

    // 1. 草稿箱：普通草稿零备注入口，左栏草稿行不显示「有备注」徽标
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n_199_draft_clean"]').waitFor({ state: 'visible', timeout: 5000 });
    await sidebar.locator('.step-row[data-node-id="n_199_draft_clean"]').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('[data-action="expand-node-note"]').count(), 0, '普通草稿不应展示「添加备注」按钮');
    assert.equal(await detail.locator('[data-action="toggle-legacy-draft-note"]').count(), 0, '无旧备注的草稿不应展示历史备注折叠条');
    assert.equal(await detail.locator('#doc-waiting-textarea').count(), 0, '普通草稿不应渲染备注输入框');
    assert.equal(await sidebar.locator('.session-group.is-topic .badge-wait-note').count(), 0, '草稿左栏不应显示「有备注」徽标');

    // 2. 旧草稿兼容：历史留存的草稿备注默认折叠，点开可查看/清空，清空并收起后彻底消失
    await sidebar.locator('.step-row[data-node-id="n_199_draft_legacy"]').click();
    await detail.locator('[data-action="toggle-legacy-draft-note"]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-waiting-textarea').count(), 0, '旧草稿历史备注默认必须折叠收起，严禁平铺');
    await detail.locator('[data-action="toggle-legacy-draft-note"]').click();
    await detail.locator('#doc-waiting-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-waiting-textarea').inputValue(), '历史旧备注：上线前核对兼容数据');
    await detail.locator('#doc-waiting-textarea').fill('');
    await detail.locator('[data-action="toggle-legacy-draft-note"]').click();
    await win.waitForTimeout(250);
    assert.equal(await detail.locator('#doc-waiting-textarea').count(), 0, '清空并收起后备注框应消失');
    assert.equal(await detail.locator('[data-action="toggle-legacy-draft-note"]').count(), 0, '历史旧备注清空后不应再保留折叠条');

    // 3. 已发送 Session 轮次：备注说明、编辑持久化与粘贴截图附件 100% 保留完好
    await win.locator('#btn-mode-sessions').click();
    await setSessionCardExpanded(sidebar, 'dlg_199_sess', true);
    assert.equal(await sidebar.locator('.step-row[data-node-id="n_199_turn_1"] .badge-wait-note').count(), 1, '已发送 Session 轮次仍应保留「有备注」徽标');
    await openNodeDetail(win, sidebar, 'n_199_turn_1');
    await detail.locator('#doc-waiting-textarea').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await detail.locator('#doc-waiting-textarea').inputValue(), '已发轮次备注：复盘时重点关注连接池');

    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=';
    await detail.evaluate((b64: string) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], 'turn-note.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const ta = document.getElementById('doc-waiting-textarea');
      if (ta) {
        ta.focus();
        ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }
    }, tinyPngBase64);
    await detail.locator('.attach-strip[data-scope="waiting"] .attach-thumb').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('#doc-waiting-textarea').fill('已发轮次备注：截图已附带');
    await detail.locator('#doc-waiting-textarea').blur();
    await win.waitForTimeout(300);
    assert.equal(await detail.locator('#doc-waiting-textarea').inputValue(), '已发轮次备注：截图已附带');

    assert.deepEqual(errors, []);
  });

  it('IT-203: supports in-app preview for txt/md attachments in draft editor, turn notes, and quick search without leaving the app', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-electron-e2e-it203-'));
    tempDirs.push(tmpHome);
    const plannerDir = path.join(tmpHome, '.ai-collab-planner');
    const attDir = path.join(plannerDir, 'attachments');
    fs.mkdirSync(attDir, { recursive: true });

    const draftMdPath = path.join(attDir, 'release-plan.md');
    const draftMdContent = [
      '# 发布核对清单',
      '',
      '这是用于测试软件内预览的 **Markdown** 文档，含 `<script>window.__xss=1</script>` 安全转义检查。',
      '',
      '| 模块 | 状态 |',
      '| --- | --- |',
      '| 需求编辑区 | 已支持 |',
      '| 备注说明 | 已支持 |',
      '',
      '- [x] 支持 Markdown 渲染',
      '- [ ] 支持原文切换',
      '',
      '```ts',
      'export const ok = true;',
      '```'
    ].join('\n');
    fs.writeFileSync(draftMdPath, draftMdContent, 'utf8');

    const draftTxtPath = path.join(attDir, 'api-log.txt');
    const draftTxtContent = '2026-12-26 14:20:01 [INFO] server started\n2026-12-26 14:20:02 [OK] health check passed\n';
    fs.writeFileSync(draftTxtPath, draftTxtContent, 'utf8');

    const shotPngPath = path.join(attDir, 'ui-shot.png');
    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1sAAAAASUVORK5CYII=';
    fs.writeFileSync(shotPngPath, Buffer.from(tinyPngBase64, 'base64'));

    const noteTxtPath = path.join(attDir, 'note-memo.txt');
    fs.writeFileSync(noteTxtPath, '备注附件记录：\n1. 连接池超时已调整为 15s\n2. 压测无异常\n', 'utf8');
    const missingNoteTxtPath = path.join(attDir, 'deleted-memo.txt');

    const now = Date.now();
    const seeded = {
      version: 2,
      activeTaskId: 't_203',
      tasks: [
        {
          id: 't_203',
          title: '文档附件内嵌预览测试主题',
          dialogs: [
            { id: 'dlg_203_topic', title: '草稿箱', kind: 'topic', isDefaultInbox: true, createdAt: now - 30000 },
            { id: 'dlg_203_sess', title: '联调复盘对话', kind: 'dialog', aiTool: 'Codex', sessionId: 'sid-203-preview', createdAt: now - 20000 }
          ],
          nodes: [
            {
              id: 'n_203_draft',
              dialogId: 'dlg_203_topic',
              title: '带文档附件的草稿',
              promptText: '请参考附带的 release-plan.md 和 api-log.txt 完成检查',
              status: 'todo',
              attachments: [
                { id: 'a_md', name: 'release-plan.md', path: draftMdPath, kind: 'file', scope: 'prompt', createdAt: now - 9000 },
                { id: 'a_txt', name: 'api-log.txt', path: draftTxtPath, kind: 'file', scope: 'prompt', createdAt: now - 8000 },
                { id: 'a_png', name: 'ui-shot.png', path: shotPngPath, kind: 'image', scope: 'prompt', createdAt: now - 7000 }
              ],
              createdAt: now - 10000,
              updatedAt: now - 5000
            },
            {
              id: 'n_203_turn',
              dialogId: 'dlg_203_sess',
              title: '第一轮压测',
              promptText: '帮我分析这轮压测结果',
              waitingNotes: '详见下方备注附件',
              status: 'done',
              attachments: [
                { id: 'a_note_txt', name: 'note-memo.txt', path: noteTxtPath, kind: 'file', scope: 'waiting', createdAt: now - 6000 },
                { id: 'a_note_missing', name: 'deleted-memo.txt', path: missingNoteTxtPath, kind: 'file', scope: 'waiting', createdAt: now - 5500 }
              ],
              createdAt: now - 9000,
              updatedAt: now - 4000
            }
          ],
          createdAt: now - 40000,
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

    // 1. 需求编辑区（草稿正文）：点击 .md 附件直接软件内渲染预览，支持阅读/原文切换、复制全文，以及左右翻看 .txt 与图片
    await win.locator('#btn-mode-drafts').click();
    await sidebar.locator('.step-row[data-node-id="n_203_draft"]').click();
    await detail.locator('#doc-prompt-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('.attach-strip[data-scope="prompt"] .attach-name', { hasText: 'release-plan.md' }).click();

    await win.locator('#image-lightbox').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#image-lightbox').getAttribute('data-mode'), 'text');
    assert.equal(await win.locator('#lb-title').innerText(), 'release-plan.md');
    assert.equal(await win.locator('#lb-counter').innerText(), '1 / 3');
    await win.locator('#lb-doc-md h1').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#lb-doc-md h1').innerText(), '发布核对清单');
    assert.equal(await win.locator('#lb-doc-md table tbody tr').count(), 2, 'Markdown 表格应正常渲染');
    assert.equal(await win.locator('#lb-doc-md .lb-md-code-wrap pre code').innerText(), 'export const ok = true;');
    assert.equal(await win.evaluate(() => Boolean((window as unknown as { __xss?: unknown }).__xss)), false, 'Markdown 预览必须转义 script 标签');
    assert.equal(await win.locator('#lb-img-controls').isVisible(), false, '文档模式不应显示图片缩放按钮');
    assert.equal(await win.locator('#lb-md-switch').isVisible(), true, 'Markdown 文档应显示阅读/原文切换');

    // 切换原文 / 切回阅读
    await win.locator('#lb-mode-raw').click();
    await win.locator('#lb-doc-plain').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await win.locator('#lb-doc-plain').innerText()).includes('# 发布核对清单'));
    assert.equal(await win.locator('#lb-doc-md').isVisible(), false);
    await win.locator('#lb-mode-rendered').click();
    await win.locator('#lb-doc-md').waitFor({ state: 'visible', timeout: 3000 });

    // 校验 macOS 标题栏防拖拽劫持 & 提示浮层层级高于预览层（防止「复制全文/复制路径」在真实窗口点不动或提示被遮住）
    const lbGuardCheck = await win.evaluate(() => {
      const lb = document.getElementById('image-lightbox');
      const topbar = document.querySelector('.topbar');
      const copyContent = document.getElementById('lb-copy-content');
      const copyPath = document.getElementById('lb-copy-path');
      const alertStack = document.getElementById('alert-stack');
      const getDrag = (el: Element | null) => el ? (getComputedStyle(el) as CSSStyleDeclaration & { webkitAppRegion?: string }).webkitAppRegion || '' : '';
      return {
        bodyHasOpenCls: document.body.classList.contains('is-lightbox-open'),
        topbarDrag: getDrag(topbar),
        copyContentDrag: getDrag(copyContent),
        copyPathDrag: getDrag(copyPath),
        alertZ: alertStack ? Number(getComputedStyle(alertStack).zIndex || 0) : 0,
        lbZ: lb ? Number(getComputedStyle(lb).zIndex || 0) : 0
      };
    });
    assert.equal(lbGuardCheck.bodyHasOpenCls, true);
    assert.equal(lbGuardCheck.topbarDrag, 'no-drag', '预览打开时顶栏必须解除 drag 区域，避免 macOS 吞掉复制按钮点击');
    assert.equal(lbGuardCheck.copyContentDrag, 'no-drag');
    assert.equal(lbGuardCheck.copyPathDrag, 'no-drag');
    assert.ok(lbGuardCheck.alertZ > lbGuardCheck.lbZ, '复制成功提示卡片层级必须高于预览浮层');

    // 复制全文
    await win.locator('#lb-copy-content').click();
    await win.waitForFunction(() => document.getElementById('lb-copy-content')?.textContent === '已复制', undefined, { timeout: 3000 });
    const copiedDoc = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.equal(copiedDoc, draftMdContent);

    // 复制路径
    await win.locator('#lb-copy-path').click();
    await win.waitForFunction(() => document.getElementById('lb-copy-path')?.textContent === '已复制', undefined, { timeout: 3000 });
    const copiedPath = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(copiedPath.includes('release-plan.md'), `expected copied path to include release-plan.md, got: ${copiedPath}`);

    // 按 → 切到同草稿的 .txt 文档
    await win.keyboard.press('ArrowRight');
    await win.waitForFunction(() => document.getElementById('lb-title')?.textContent === 'api-log.txt', undefined, { timeout: 3000 });
    assert.equal(await win.locator('#lb-counter').innerText(), '2 / 3');
    assert.equal(await win.locator('#lb-md-switch').isVisible(), false, '纯 txt 文档不应显示 Markdown 阅读/原文切换');
    await win.locator('#lb-doc-plain').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await win.locator('#lb-doc-plain').innerText()).includes('health check passed'));
    assert.ok((await win.locator('#lb-doc-meta').innerText()).includes('行'));

    // 再按 → 切到同草稿的 .png 图片，无缝切换回图片模式
    await win.keyboard.press('ArrowRight');
    await win.waitForFunction(() => document.getElementById('image-lightbox')?.getAttribute('data-mode') === 'image', undefined, { timeout: 3000 });
    assert.equal(await win.locator('#lb-counter').innerText(), '3 / 3');
    assert.equal(await win.locator('#lb-img-controls').isVisible(), true);
    await win.waitForFunction(() => {
      const img = document.getElementById('lb-img') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 0);
    }, undefined, { timeout: 5000 });

    // Esc 关闭后草稿正文完好保留，且解除预览状态恢复顶栏拖拽区
    await win.keyboard.press('Escape');
    await win.locator('#image-lightbox').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(await win.evaluate(() => document.body.classList.contains('is-lightbox-open')), false);
    assert.equal(await detail.locator('#doc-prompt-textarea').inputValue(), '请参考附带的 release-plan.md 和 api-log.txt 完成检查');

    // 2. 备注区（已发送 Session 轮次「备注说明」）：支持 .txt 软件内预览与失效文件友好报错
    await win.locator('#btn-mode-sessions').click();
    await setSessionCardExpanded(sidebar, 'dlg_203_sess', true);
    await openNodeDetail(win, sidebar, 'n_203_turn');
    await detail.locator('#doc-waiting-textarea').waitFor({ state: 'visible', timeout: 5000 });
    await detail.locator('.attach-strip[data-scope="waiting"] .attach-name', { hasText: 'note-memo.txt' }).click();

    await win.locator('#image-lightbox').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#lb-title').innerText(), 'note-memo.txt');
    await win.locator('#lb-doc-plain').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await win.locator('#lb-doc-plain').innerText()).includes('连接池超时已调整为 15s'));

    // 翻到下一个缺失文件 -> 显示清晰中文报错且隐藏不可用的系统打开按钮
    await win.locator('#lb-next').click();
    await win.locator('#lb-error').waitFor({ state: 'visible', timeout: 3000 });
    assert.ok((await win.locator('#lb-error-text').innerText()).includes('找不到该文件'));
    assert.equal(await win.locator('#lb-error-open-ext').isVisible(), false);
    await win.locator('#lb-close').click();
    await win.locator('#image-lightbox').waitFor({ state: 'hidden', timeout: 3000 });

    // 3. 快捷搜索预览面板中的文档附件芯片也可直接点击软件内预览
    await win.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
    await win.locator('#modal-quick-search').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#qs-search-input').fill('release-plan');
    await win.locator('button.qs-att-chip.is-previewable', { hasText: 'release-plan.md' }).waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('button.qs-att-chip.is-previewable', { hasText: 'release-plan.md' }).click();
    await win.locator('#image-lightbox').waitFor({ state: 'visible', timeout: 5000 });
    await win.locator('#lb-doc-md h1').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await win.locator('#lb-doc-md h1').innerText(), '发布核对清单');
    await win.keyboard.press('Escape');
    await win.locator('#image-lightbox').waitFor({ state: 'hidden', timeout: 3000 });

    assert.deepEqual(errors, []);
  });
});
