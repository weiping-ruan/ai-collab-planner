import * as fs from 'node:fs';
import * as path from 'node:path';
import { _electron as electron, type ElectronApplication, type Frame, type Locator, type Page } from 'playwright-core';

export const tempDirs: string[] = [];
const runningApps: ElectronApplication[] = [];

export async function cleanupE2eResources(): Promise<void> {
  while (runningApps.length > 0) {
    const app = runningApps.pop();
    if (app) {
      await app.close().catch(() => {});
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

export const UI_WAIT_MS = 5000;
export const SHORT_TIMEOUT_MS = 3000;
export const BOOT_TIMEOUT_MS = 15000;

export async function waitForCondition(
  win: { waitForTimeout(ms: number): Promise<void> },
  predicate: () => boolean | Promise<boolean>,
  timeout = UI_WAIT_MS,
  label = 'condition'
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await predicate()) return;
    } catch {
      // polling retry (e.g. state file mid-write)
    }
    await win.waitForTimeout(60);
  }
  throw new Error('timeout waiting for ' + label);
}

export async function waitForTabViewActive(
  win: { waitForFunction(fn: (arg: string) => boolean, arg: string, opts?: { timeout?: number }): Promise<unknown> },
  kind: 'detail' | 'taskDetail' | 'dialog' | 'logReader',
  timeout = SHORT_TIMEOUT_MS
): Promise<void> {
  await win.waitForFunction(
    (k: string) => {
      const wb = document.getElementById('workbench');
      if (wb && wb.classList.contains('is-wide-sessions')) return false;
      const panels = document.getElementById('tab-panels');
      if (panels && panels.classList.contains('hidden')) return false;
      return Array.from(document.querySelectorAll(`.pane-slot[data-pane-kind="${k}"]`)).some(
        (el) => !el.classList.contains('hidden')
      );
    },
    kind,
    { timeout }
  );
}

export async function launchPlannerApp(
  tmpHome: string,
  extraEnv: Record<string, string> = {}
): Promise<ElectronApplication> {
  const app = await electron.launch({
    args: [
      path.join(process.cwd(), 'out/desktop/main.js'),
      `--user-data-dir=${path.join(tmpHome, 'electron-userdata')}`
    ],
    env: {
      ...process.env,
      HOME: tmpHome,
      ACP_SKIP_CLI_IN_TEST: '1',
      ACP_HEADLESS_TEST: '1',
      ...extraEnv
    }
  });
  runningApps.push(app);
  return app;
}

export async function firstPlannerWindow(app: ElectronApplication): Promise<Page> {
  const win = await app.firstWindow();
  // Playwright 默认 30s 超时只用于等待失败兜底，成功操作仍是毫秒级；统一收紧到 5s 防白等
  win.setDefaultTimeout(UI_WAIT_MS);
  return win;
}

export async function waitForPlannerReady(win: Page, timeout = BOOT_TIMEOUT_MS): Promise<void> {
  await win.waitForLoadState('domcontentloaded');
  await win.waitForFunction(
    () => {
      const title = document.getElementById('topbar-task-title');
      if (!title || !title.textContent || title.textContent.trim() === '加载主题中...') return false;
      return Boolean(document.getElementById('workbench'));
    },
    undefined,
    { timeout }
  );
  const sidebar = win.frame({ url: /\/view\/sidebar/ });
  if (sidebar) {
    await sidebar.waitForFunction(
      () => {
        const app = document.getElementById('app');
        return Boolean(app && app.querySelector('.tree-scroll'));
      },
      undefined,
      { timeout }
    );
  }
}

export function resolveSessionGroup(sidebar: Frame, target: string | Locator): Locator {
  if (typeof target === 'string') {
    const selector = /^[.#[]/.test(target) ? target : '.session-group[data-group-key="' + target + '"]';
    return sidebar.locator(selector).first();
  }
  return target.first();
}

export async function waitForInspectorState(
  win: Page,
  sidebar: Frame,
  open: boolean,
  timeout = UI_WAIT_MS
): Promise<void> {
  if (open) {
    await win.waitForFunction(
      () => Boolean(document.getElementById('workbench')?.classList.contains('is-sessions-inspect')),
      undefined,
      { timeout }
    );
  } else {
    await win.waitForFunction(
      () => Boolean(document.getElementById('workbench')?.classList.contains('is-wide-sessions')),
      undefined,
      { timeout }
    );
  }
  await sidebar.waitForFunction(
    (expectOpen: boolean) => document.body.classList.contains('is-inspector-open') === expectOpen,
    open,
    { timeout }
  );
}

async function resolveSessionHead(root: Locator): Promise<Locator> {
  const isHead = await root.evaluate((el) => el.classList.contains('session-head')).catch(() => false);
  return isHead ? root : root.locator('.session-head').first();
}

// 统一入口：右键 Session 卡片打开分组右键菜单（所有卡片操作均收口在右键菜单）
export async function openSessionContextMenu(
  sidebar: Frame,
  target: string | Locator,
  opts: { force?: boolean; timeout?: number } = {}
): Promise<void> {
  const timeout = opts.timeout ?? UI_WAIT_MS;
  const root = resolveSessionGroup(sidebar, target);
  await root.waitFor({ state: 'visible', timeout });
  const head = await resolveSessionHead(root);
  await head.click({ button: 'right', position: { x: 44, y: 12 }, force: Boolean(opts.force) });
  await sidebar.locator('#row-ctx-root [data-ctx-action]').first().waitFor({ state: 'visible', timeout });
}

// 统一入口：右键 Session 卡片并触发对应右键菜单动作
export async function clickSessionContextAction(
  sidebar: Frame,
  target: string | Locator,
  ctxAction: string,
  opts: { force?: boolean; timeout?: number } = {}
): Promise<void> {
  await openSessionContextMenu(sidebar, target, opts);
  await sidebar.locator('#row-ctx-root [data-ctx-action="' + ctxAction + '"]').click({ force: Boolean(opts.force) });
}

// 统一入口：打开某个 Session 的总览（右键卡片 → 「查看总览」并等待右侧抽屉就绪）
export async function openSessionOverview(
  win: Page,
  sidebar: Frame,
  target: string | Locator,
  opts: { force?: boolean; timeout?: number } = {}
): Promise<void> {
  await clickSessionContextAction(sidebar, target, 'group-open-overview', opts);
  await waitForInspectorState(win, sidebar, true, opts.timeout ?? UI_WAIT_MS);
}

// 统一入口：按目标状态原地展开或收起 Session 卡片（通过 ▸ 箭头 / 卡片切换区触发，绝不弹出右侧抽屉）
export async function setSessionCardExpanded(
  sidebar: Frame,
  target: string | Locator,
  expanded: boolean,
  timeout = UI_WAIT_MS
): Promise<Locator> {
  const group = resolveSessionGroup(sidebar, target);
  await group.waitFor({ state: 'visible', timeout });
  const isCollapsed = await group.evaluate((el) => el.classList.contains('is-collapsed'));
  if (isCollapsed === expanded) {
    const toggle = group.locator('.session-head .session-toggle').first();
    await toggle.click();
  }
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const collapsedNow = await group.evaluate((el) => el.classList.contains('is-collapsed'));
    if (collapsedNow === !expanded) return group;
    await sidebar.waitForTimeout(30);
  }
  throw new Error('timeout waiting for session card expanded=' + expanded);
}

// 统一入口：打开指定轮次详情（点「详情」按钮或双击轮次行）并等待右侧抽屉就绪
export async function openNodeDetail(
  win: Page,
  sidebar: Frame,
  nodeId: string,
  opts: { mode?: 'button' | 'dblclick'; timeout?: number } = {}
): Promise<void> {
  const timeout = opts.timeout ?? UI_WAIT_MS;
  const row = sidebar.locator('.step-row[data-node-id="' + nodeId + '"]').first();
  await row.waitFor({ state: 'visible', timeout });
  if (opts.mode === 'dblclick') {
    await row.dblclick({ position: { x: 70, y: 10 } });
  } else {
    await row.hover();
    await row.locator('.row-detail-btn').click();
  }
  await waitForInspectorState(win, sidebar, true, timeout);
}

// 统一入口：收起右侧抽屉（点「收起」或按 Esc），并等待退出检视态
export async function closeInspector(
  win: Page,
  sidebar: Frame,
  via: 'button' | 'escape' = 'button',
  timeout = UI_WAIT_MS
): Promise<void> {
  if (via === 'escape') {
    await win.keyboard.press('Escape');
  } else {
    await win.locator('#btn-close-inspector').click();
  }
  await waitForInspectorState(win, sidebar, false, timeout);
}

// 统一入口：切换右侧抽屉的固定分栏状态
export async function setInspectorPinned(
  win: Page,
  sidebar: Frame,
  pinned: boolean,
  timeout = UI_WAIT_MS
): Promise<void> {
  const current = await win.locator('#workbench').evaluate((el) => el.classList.contains('is-inspect-pinned'));
  if (current !== pinned) {
    await win.locator('#btn-pin-inspector').click();
  }
  await win.waitForFunction(
    (wantPinned: boolean) => {
      const el = document.getElementById('workbench');
      if (!el) return false;
      if (!wantPinned) return el.classList.contains('is-sessions-inspect') && !el.classList.contains('is-inspect-pinned');
      return el.classList.contains('is-inspect-pinned');
    },
    pinned,
    { timeout }
  );
  await sidebar.waitForFunction(
    (wantPinned: boolean) => document.body.classList.contains('is-inspect-board') === wantPinned,
    pinned,
    { timeout }
  );
}

export async function waitForSidebarLayoutSettled(
  win: Page,
  sidebar: Frame,
  quietMs = 80,
  timeout = 2500
): Promise<void> {
  const start = Date.now();
  let prev = '';
  let stableSince = Date.now();
  while (Date.now() - start < timeout) {
    const size = await sidebar.evaluate(() => window.innerWidth + 'x' + window.innerHeight);
    if (size !== prev) {
      prev = size;
      stableSince = Date.now();
    } else if (Date.now() - stableSince >= quietMs) {
      return;
    }
    await win.waitForTimeout(40);
  }
}

export function writeClaudeSessionLog(
  projDir: string,
  sessionId: string,
  cwd: string,
  prompts: string[]
): string {
  const filePath = path.join(projDir, `${sessionId}.jsonl`);
  const lines: string[] = [];
  prompts.forEach((prompt, idx) => {
    const mm = String(idx).padStart(2, '0');
    lines.push(
      JSON.stringify({
        type: 'user',
        sessionId,
        cwd,
        timestamp: `2026-12-15T08:${mm}:00Z`,
        message: { role: 'user', content: prompt }
      })
    );
    lines.push(
      JSON.stringify({
        type: 'assistant',
        sessionId,
        timestamp: `2026-12-15T08:${mm}:05Z`,
        message: { role: 'assistant', content: `已处理第 ${idx + 1} 轮` }
      })
    );
  });
  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  return filePath;
}

export function makeE2eNode(
  now: number,
  id: string,
  dialogId: string,
  sessionId: string,
  title: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    id,
    title,
    promptText: title,
    status: 'done',
    dialogId,
    sessionId,
    parentId: '',
    growthKind: 'main',
    updatedAt: now,
    ...extra
  };
}

export type E2eDiskDialog = {
  id: string;
  title?: string;
  archived?: boolean;
  sections?: Array<{ id: string; title: string }>;
  outlineAppliedAt?: number;
  outlineNodeCount?: number;
};
export type E2eDiskNode = {
  id: string;
  dialogId?: string;
  promptText?: string;
  title?: string;
  parentId?: string;
  sectionId?: string;
};
export type E2eDiskState = {
  tasks: Array<{ dialogs?: E2eDiskDialog[]; nodes?: E2eDiskNode[] }>;
};
