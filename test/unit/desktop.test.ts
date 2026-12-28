import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildMacAppSearchConversationScript,
  buildMacTerminalCommandScript,
  DesktopNativeAdapter,
  DesktopPlannerHost,
  DesktopShellBridge
} from '../../src/desktop/host';
import { DesktopPrefsStore } from '../../src/desktop/prefs';
import {
  isMarkdownPath,
  isTextPreviewablePath,
  readTextFilePreview
} from '../../src/plannerAttachments';
import { PlannerMessenger, WebviewLike } from '../../src/plannerCore';
import { PlannerStore } from '../../src/store';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'acp-desktop-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Desktop 独立桌面端偏好存储与宿主适配层测试', () => {
  it('DesktopPrefsStore 能持久化主题、侧栏宽度、窗口尺寸、自定义存储路径与 KV 状态', () => {
    const dir = makeTempDir();
    const prefsPath = path.join(dir, 'desktop-prefs.json');

    const prefs1 = new DesktopPrefsStore(prefsPath);
    assert.equal(prefs1.getTheme(), 'system');
    assert.equal(prefs1.getSidebarWidth(), 340);

    prefs1.setTheme('dark');
    prefs1.setSidebarWidth(412);
    prefs1.setStoragePath('/tmp/custom-planner.json');
    prefs1.setWindowBounds({ width: 1400, height: 900, x: 40, y: 50 });
    prefs1.setKv('aiCollabPlanner.windowFocusMode', 'tech');

    const prefs2 = new DesktopPrefsStore(prefsPath);
    assert.equal(prefs2.getTheme(), 'dark');
    assert.equal(prefs2.getSidebarWidth(), 412);
    assert.equal(prefs2.getStoragePath(), '/tmp/custom-planner.json');
    assert.deepEqual(prefs2.getWindowBounds(), { width: 1400, height: 900, x: 40, y: 50 });
    assert.equal(prefs2.getKv('aiCollabPlanner.windowFocusMode'), 'tech');
  });

  it('DesktopPlannerHost + PlannerMessenger 支持新建任务、导出 Markdown 与终端跳转脚本生成', async () => {
    const dir = makeTempDir();
    const prefs = new DesktopPrefsStore(path.join(dir, 'prefs.json'));
    const stateFile = path.join(dir, 'planner-state.json');
    const store = new PlannerStore(prefs.createStoreContext(), stateFile);

    const openedTabs: string[] = [];
    const tabTitles: Record<string, string> = {};
    let lastMarkdown = '';
    let clipboardText = '';
    const terminalCalls: Array<{ command: string; terminalName: string; cwd?: string }> = [];

    const shellBridge: DesktopShellBridge = {
      ensureSidebarVisible() {},
      openTab(tab) {
        openedTabs.push(tab);
      },
      updateTabTitle(tab, title) {
        tabTitles[tab] = title;
      },
      setMarkdownContent(_taskTitle, markdown) {
        lastMarkdown = markdown;
      },
      async showAlert() {
        return undefined;
      },
      async showConfirmModal(_msg, buttons) {
        return buttons[0];
      },
      async showInputBox() {
        return '独立桌面版测试任务';
      },
      async showQuickPick() {
        return 0;
      },
      postToView() {
        return true;
      },
      setLatestLogPayload() {}
    };

    const native: DesktopNativeAdapter = {
      async showOpenDialog() {
        return undefined;
      },
      async showSaveDialog() {
        return undefined;
      },
      clipboardReadText() {
        return clipboardText;
      },
      clipboardWriteText(text) {
        clipboardText = text;
      },
      async openExternalUrl() {
        return true;
      },
      async openLocalPath() {},
      showItemInFolder() {},
      async runTerminalCommand(command, terminalName, cwd) {
        terminalCalls.push({ command, terminalName, cwd });
        return 'created';
      },
      async openWithApp() {
        return true;
      }
    };

    const host = new DesktopPlannerHost(prefs, shellBridge, native);
    const messenger = new PlannerMessenger(store, host);

    const posted: unknown[] = [];
    const fakeSidebar: WebviewLike = {
      cspSource: "'self' acp:",
      postMessage(msg) {
        posted.push(msg);
        return true;
      }
    };
    messenger.registerWebview('sidebar', fakeSidebar);

    await messenger.createNewTask();
    const state = store.getState();
    assert.equal(state.tasks[0].title, '独立桌面版测试任务');

    await messenger.exportActiveTaskMarkdown();
    assert.ok(openedTabs.includes('markdown'));
    assert.ok(lastMarkdown.includes('独立桌面版测试任务'));
    assert.ok(tabTitles.markdown.includes('独立桌面版测试任务'));

    await messenger.handleMessage(fakeSidebar, {
      type: 'jumpClientSession',
      sessionId: 'abc123456789',
      aiTool: 'Claude Code',
      mode: 'cli'
    });
    assert.equal(terminalCalls.length, 1);
    assert.ok(terminalCalls[0].command.includes('claude --resume'));

    const osa = buildMacTerminalCommandScript("claude --resume 'abc123'", '/tmp/my project');
    assert.ok(osa.includes('tell application "Terminal"'));
    assert.ok(osa.includes("cd '/tmp/my project' && claude --resume 'abc123'"));

    store.dispose();
  });

  it('resolveAvailableAnalysisCli 与 listAvailableAnalysisEngines 仅锁定 Claude Code CLI', () => {
    const { listAvailableAnalysisEngines, resolveAvailableAnalysisCli } = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const dir = makeTempDir('acp-cli-order-');
    const binDir = path.join(dir, 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    for (const binName of ['agy', 'claude', 'codex']) {
      const p = path.join(binDir, binName);
      fs.writeFileSync(p, '#!/bin/sh\nexit 0\n', 'utf8');
      fs.chmodSync(p, 0o755);
    }

    const available = listAvailableAnalysisEngines(dir, binDir);
    assert.deepEqual(available, ['claude']);
    const resolvedAuto = resolveAvailableAnalysisCli('auto', dir, binDir);
    assert.equal(resolvedAuto?.engine, 'claude');
    assert.equal(resolvedAuto?.label, 'Claude Code CLI');
    const resolvedAgy = resolveAvailableAnalysisCli('agy', dir, binDir);
    assert.equal(resolvedAgy?.engine, 'claude', '内置 AI 功能锁定 Claude Code，不可切到其他 CLI');
  });

  it('IT-050: parseClaudeStreamJsonLine 解析流式事件与 session_id 且不影响纯文本兼容', () => {
    const { parseClaudeStreamJsonLine } = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    assert.deepEqual(parseClaudeStreamJsonLine('not json'), {});
    assert.deepEqual(
      parseClaudeStreamJsonLine(JSON.stringify({ type: 'system', session_id: 'sid-stream-1' })),
      { sessionId: 'sid-stream-1' }
    );
    assert.deepEqual(
      parseClaudeStreamJsonLine(JSON.stringify({ type: 'content_block_delta', delta: { text: '你好' } })),
      { sessionId: undefined, deltaText: '你好' }
    );
    assert.deepEqual(
      parseClaudeStreamJsonLine(
        JSON.stringify({
          type: 'assistant',
          session_id: 'sid-stream-1',
          message: { content: [{ type: 'text', text: '{"summary":"ok"}' }] }
        })
      ),
      { sessionId: 'sid-stream-1', fullText: '{"summary":"ok"}' }
    );
    assert.deepEqual(
      parseClaudeStreamJsonLine(JSON.stringify({ type: 'result', session_id: 'sid-stream-1', result: 'final' })),
      { sessionId: 'sid-stream-1', resultText: 'final' }
    );
  });

  it('IT-141: Antigravity jump script generates Cmd+K + Cmd+V sequence, triggers only on ID-search jumps, and falls back gracefully without accessibility', async () => {
    const script = buildMacAppSearchConversationScript('Antigravity');
    assert.ok(script.includes('tell application "Antigravity" to activate'));
    assert.ok(script.includes('frontmost of process "Antigravity"'));
    assert.ok(script.includes('key code 40 using command down'));
    assert.ok(script.includes('key code 9 using command down'));

    const dir = makeTempDir('acp-it141-');
    const prefs = new DesktopPrefsStore(path.join(dir, 'prefs.json'));
    const store = new PlannerStore(prefs.createStoreContext(), path.join(dir, 'state.json'));

    let clipboardText = '';
    const searchCalls: string[] = [];
    let searchReturn: 'opened-and-pasted' | 'no-accessibility' | 'failed' = 'opened-and-pasted';

    const shellBridge: DesktopShellBridge = {
      ensureSidebarVisible() {},
      openTab() {},
      updateTabTitle() {},
      setMarkdownContent() {},
      async showAlert() { return undefined; },
      async showConfirmModal(_m, b) { return b[0]; },
      async showInputBox() { return undefined; },
      async showQuickPick() { return undefined; },
      postToView() { return true; },
      setLatestLogPayload() {}
    };
    const native: DesktopNativeAdapter = {
      async showOpenDialog() { return undefined; },
      async showSaveDialog() { return undefined; },
      clipboardReadText() { return clipboardText; },
      clipboardWriteText(text) { clipboardText = text; },
      async openExternalUrl() { return true; },
      async openLocalPath() {},
      showItemInFolder() {},
      async runTerminalCommand() { return 'created'; },
      async openWithApp() { return true; },
      async activateAppAndSearch(appName) {
        searchCalls.push(appName);
        return searchReturn;
      }
    };

    const host = new DesktopPlannerHost(prefs, shellBridge, native);
    const messenger = new PlannerMessenger(store, host);
    const posted: Array<{ type?: string; text?: string }> = [];
    const fakeWebview: WebviewLike = {
      cspSource: "'self' acp:",
      postMessage(msg) {
        posted.push(msg as { type?: string; text?: string });
        return true;
      }
    };

    // 1. 正常点 ↗ 跳转 Antigravity：复制 Session ID，并调用 activateAppAndSearch
    await messenger.handleMessage(fakeWebview, {
      type: 'jumpClientSession',
      sessionId: '13936e89-1111-4111-8111-111111111111',
      aiTool: 'Antigravity',
      mode: 'auto'
    });
    assert.equal(clipboardText, '13936e89-1111-4111-8111-111111111111');
    assert.deepEqual(searchCalls, ['Antigravity']);
    assert.ok(posted.at(-1)?.text?.includes('自动搜索 #13936e'));

    // 2. 无辅助功能权限兜底：仍保留 Session ID 在剪贴板并明确提示去系统设置勾选
    searchReturn = 'no-accessibility';
    await messenger.handleMessage(fakeWebview, {
      type: 'jumpClientSession',
      sessionId: '13936e89-1111-4111-8111-111111111111',
      aiTool: 'Antigravity',
      mode: 'auto'
    });
    assert.equal(clipboardText, '13936e89-1111-4111-8111-111111111111');
    assert.ok(posted.at(-1)?.text?.includes('辅助功能'));

    // 3. 详情页「📋↗ 复制并去对话」(preserveClipboard=true)：剪贴板装的是指令正文，严禁触发 Cmd+K 搜索
    clipboardText = '这里是用户的提问指令正文';
    await messenger.handleMessage(fakeWebview, {
      type: 'jumpClientSession',
      sessionId: '13936e89-1111-4111-8111-111111111111',
      aiTool: 'Antigravity',
      mode: 'auto',
      preserveClipboard: true
    });
    assert.equal(clipboardText, '这里是用户的提问指令正文');
    assert.equal(searchCalls.length, 2);
    assert.ok(posted.at(-1)?.text?.includes('已复制指令并唤起'));

    store.dispose();
  });

  it('IT-203: readTextFilePreview safely detects and reads txt/md docs with UTF-8 truncation, empty, binary, and missing guards', async () => {
    const dir = makeTempDir('acp-doc-preview-');

    // Extension detection
    assert.equal(isMarkdownPath('/tmp/spec.md'), true);
    assert.equal(isMarkdownPath('/tmp/README.MARKDOWN'), true);
    assert.equal(isMarkdownPath('/tmp/notes.txt'), false);
    assert.equal(isTextPreviewablePath('/tmp/notes.txt'), true);
    assert.equal(isTextPreviewablePath('/tmp/spec.md'), true);
    assert.equal(isTextPreviewablePath('/tmp/data.json'), true);
    assert.equal(isTextPreviewablePath('/tmp/.gitignore'), true);
    assert.equal(isTextPreviewablePath('/tmp/shot.png'), false);
    assert.equal(isTextPreviewablePath('/tmp/archive.zip'), false);
    assert.equal(isTextPreviewablePath('/tmp/manual.pdf'), false);

    // 1. Markdown with UTF-8 BOM
    const mdPath = path.join(dir, 'design.md');
    fs.writeFileSync(mdPath, '\uFEFF# 标题\n\n第一行\n第二行\n', 'utf8');
    const mdRes = await readTextFilePreview(mdPath);
    assert.equal(mdRes.ok, true);
    if (mdRes.ok) {
      assert.equal(mdRes.isMarkdown, true);
      assert.equal(mdRes.truncated, false);
      assert.equal(mdRes.empty, false);
      assert.ok(mdRes.content.startsWith('# 标题'), 'should strip UTF-8 BOM');
      assert.equal(mdRes.lineCount, 5);
    }

    // 2. Empty txt file
    const emptyPath = path.join(dir, 'empty.txt');
    fs.writeFileSync(emptyPath, '', 'utf8');
    const emptyRes = await readTextFilePreview(emptyPath);
    assert.equal(emptyRes.ok, true);
    if (emptyRes.ok) {
      assert.equal(emptyRes.empty, true);
      assert.equal(emptyRes.lineCount, 0);
      assert.equal(emptyRes.isMarkdown, false);
    }

    // 3. Large UTF-8 Chinese txt file truncated cleanly without broken multi-byte tail
    const bigPath = path.join(dir, 'big.txt');
    // '中文测试' is 12 bytes in UTF-8; repeat 120 times = 1440 bytes; cap at 1025 bytes (cuts mid-char!)
    fs.writeFileSync(bigPath, '中文测试'.repeat(120), 'utf8');
    const bigRes = await readTextFilePreview(bigPath, { maxBytes: 1025 });
    assert.equal(bigRes.ok, true);
    if (bigRes.ok) {
      assert.equal(bigRes.truncated, true);
      assert.equal(bigRes.totalBytes, 1440);
      assert.ok(bigRes.shownBytes <= 1025);
      assert.equal(bigRes.content.includes('\uFFFD'), false, 'must not emit broken UTF-8 replacement character');
    }

    // 4. Binary file disguised with .txt extension
    const binPath = path.join(dir, 'fake.txt');
    fs.writeFileSync(binPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x01, 0x02]));
    const binRes = await readTextFilePreview(binPath);
    assert.equal(binRes.ok, false);
    if (!binRes.ok) {
      assert.equal(binRes.errorCode, 'binary');
      assert.equal(binRes.canOpenExternal, true);
    }

    // 5. Missing file & directory path
    const missingRes = await readTextFilePreview(path.join(dir, 'nope.md'));
    assert.equal(missingRes.ok, false);
    if (!missingRes.ok) {
      assert.equal(missingRes.errorCode, 'not_found');
      assert.equal(missingRes.canOpenExternal, false);
    }
    const dirRes = await readTextFilePreview(dir);
    assert.equal(dirRes.ok, false);
    if (!dirRes.ok) {
      assert.equal(dirRes.errorCode, 'not_file');
    }
  });
});
