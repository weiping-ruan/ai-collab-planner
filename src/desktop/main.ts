import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
  shell,
  systemPreferences
} from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getStudioLibraryIndexPath } from '../aiConfigScanner';
import { buildEnergyConnectedProjectsFromTasks } from '../energyPlannerLink';
import { EnergyProfileStore } from '../energyProfileStore';
import { computeEnergyAlertSummary, computeEnergyStats } from '../energyStatsMiner';
import type {
  EnergyAlertStatus,
  EnergyCategoryInput,
  EnergySettingsInput,
  EnergyStatsPayload,
  EnergyStatsQuery
} from '../energyTypes';
import { getLogReaderHtml, LogReaderPayload } from '../dialogLogReader';
import {
  consumeOpenRequest,
  getOpenRequestDir,
  getOpenRequestPath,
  OPEN_REQUEST_FILE_NAME,
  resolveOpenTarget
} from '../openRequest';
import { PlannerMessenger, WebviewLike, WebviewMessage } from '../plannerCore';
import { readTextFilePreview } from '../plannerAttachments';
import { getDefaultStorageFilePath, PlannerStore, WindowPlannerStore } from '../store';
import { getDetailEditorHtml, getDialogOverviewHtml, getSidebarHtml, getTaskDetailHtml } from '../webviewHtml';
import {
  activateMacAppAndPasteSearch,
  DesktopNativeAdapter,
  DesktopPlannerHost,
  DesktopShellBridge,
  launchMacTerminalCommand,
  openPathWithMacApp
} from './host';
import { DesktopPrefsStore, DesktopThemeMode } from './prefs';
import { getDesktopShellHtml } from './shellHtml';

const ACP_CSP_SOURCE = "'self' acp:";
let promptedAccessibilityInSession = false;
const isSilentTestMode =
  process.env.ACP_HEADLESS_TEST === '1' ||
  process.env.ACP_SKIP_CLI_IN_TEST === '1' ||
  process.env.NODE_ENV === 'test';

if (isSilentTestMode && process.platform === 'darwin') {
  app.dock?.hide();
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'acp',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
]);

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function resolveEffectiveTheme(mode: DesktopThemeMode): 'dark' | 'light' {
  if (mode === 'dark' || mode === 'light') return mode;
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function buildFiltersForElectron(filters?: Record<string, string[]>) {
  if (!filters) return undefined;
  return Object.entries(filters).map(([name, extensions]) => ({
    name,
    extensions
  }));
}

interface DesktopWindowSession {
  winId: string;
  win: BrowserWindow;
  winStore: WindowPlannerStore;
  host: DesktopPlannerHost;
  messenger: PlannerMessenger;
  viewWebviews: Map<string, WebviewLike>;
  unregisterWebviews: Map<string, () => void>;
  pendingModals: Map<string, (val: unknown) => void>;
  latestLogPayload: LogReaderPayload;
  storeSub: { dispose(): void };
  sendShellEvent(evt: unknown): void;
  getOrCreateWebview(viewId: string): WebviewLike;
  runCommand(cmd: string): void;
  dispose(): void;
}

const DEFAULT_LOG_PAYLOAD: LogReaderPayload = {
  dialogId: '',
  dialogLabel: '对话实录阅读器',
  sessionId: '',
  aiTool: '',
  filePath: '',
  parsed: { format: 'unknown', turns: [], truncatedBytes: false }
};

let rootStore: PlannerStore | null = null;
let prefs: DesktopPrefsStore | null = null;
let ipcRegistered = false;
let windowSeq = 0;
let isQuittingApp = false;
let lastFocusedBwId: number | null = null;
const sessionsByBwId = new Map<number, DesktopWindowSession>();
const sessionsByWinId = new Map<string, DesktopWindowSession>();

// ---- Antigravity 精力统计与防上头常驻预警（主进程后台静默刷新） ----
const ENERGY_SILENT_REFRESH_INTERVAL_MS = 3 * 60 * 1000;
const ENERGY_FOCUS_REFRESH_MIN_GAP_MS = 30 * 1000;
let energyProfileStore: EnergyProfileStore | null = null;
let energyRefreshTimer: NodeJS.Timeout | null = null;
let energyRefreshInitialTimer: NodeJS.Timeout | null = null;
let energyRefreshInFlight: Promise<EnergyAlertStatus | null> | null = null;
let lastEnergyAlertSignature = '';
let lastEnergyAlertRefreshAt = 0;

function getEnergyProfileStore(): EnergyProfileStore {
  if (!energyProfileStore) {
    energyProfileStore = new EnergyProfileStore({ homeDir: os.homedir() });
  }
  return energyProfileStore;
}

function getConnectedEnergyProjects() {
  try {
    const state = rootStore?.getState();
    return state ? buildEnergyConnectedProjectsFromTasks(state.tasks) : [];
  } catch {
    return [];
  }
}

function broadcastEnergyAlert(status: EnergyAlertStatus): void {
  const signature = JSON.stringify([
    status.level,
    status.windowDays,
    status.totalSeconds,
    status.businessSeconds,
    status.toolingSeconds,
    status.uncategorizedSeconds,
    status.headline,
    status.detailHint
  ]);
  if (signature === lastEnergyAlertSignature) return;
  lastEnergyAlertSignature = signature;
  for (const s of sessionsByBwId.values()) {
    if (!s.win.isDestroyed()) {
      s.win.webContents.send('acp:energy-alert-changed', status);
    }
  }
}

async function computeEnergyPayload(query?: Partial<EnergyStatsQuery>): Promise<EnergyStatsPayload> {
  const profile = getEnergyProfileStore().loadEnergyProfile();
  return computeEnergyStats({
    homeDir: os.homedir(),
    profile,
    granularity:
      query?.granularity === 'week' || query?.granularity === 'total' ? query.granularity : 'day',
    ...(query?.anchorDate ? { anchorDate: query.anchorDate } : {}),
    forceRefresh: Boolean(query?.forceRefresh),
    connectedProjects: getConnectedEnergyProjects()
  });
}

function refreshEnergyAlertSilently(forceRefresh = false): Promise<EnergyAlertStatus | null> {
  if (energyRefreshInFlight) return energyRefreshInFlight;
  const task = (async () => {
    try {
      const profile = getEnergyProfileStore().loadEnergyProfile();
      const status = await computeEnergyAlertSummary({
        homeDir: os.homedir(),
        profile,
        forceRefresh,
        connectedProjects: getConnectedEnergyProjects()
      });
      lastEnergyAlertRefreshAt = Date.now();
      broadcastEnergyAlert(status);
      return status;
    } catch {
      return null;
    } finally {
      energyRefreshInFlight = null;
    }
  })();
  energyRefreshInFlight = task;
  return task;
}

function maybeRefreshEnergyAlertOnFocus(): void {
  if (Date.now() - lastEnergyAlertRefreshAt < ENERGY_FOCUS_REFRESH_MIN_GAP_MS) return;
  void refreshEnergyAlertSilently(false);
}

function startEnergySilentRefresh(): void {
  if (energyRefreshTimer || energyRefreshInitialTimer) return;
  // 首次延迟刷新，绝不阻塞主窗口启动
  energyRefreshInitialTimer = setTimeout(() => {
    energyRefreshInitialTimer = null;
    void refreshEnergyAlertSilently(false);
  }, 3000);
  energyRefreshTimer = setInterval(() => {
    void refreshEnergyAlertSilently(false);
  }, ENERGY_SILENT_REFRESH_INTERVAL_MS);
}

function stopEnergySilentRefresh(): void {
  if (energyRefreshInitialTimer) {
    clearTimeout(energyRefreshInitialTimer);
    energyRefreshInitialTimer = null;
  }
  if (energyRefreshTimer) {
    clearInterval(energyRefreshTimer);
    energyRefreshTimer = null;
  }
}

async function handleEnergyMutation(
  mutate: (store: EnergyProfileStore) => unknown,
  query?: Partial<EnergyStatsQuery>
): Promise<EnergyStatsPayload> {
  mutate(getEnergyProfileStore());
  const payload = await computeEnergyPayload(query);
  lastEnergyAlertRefreshAt = Date.now();
  broadcastEnergyAlert(payload.alertStatus);
  return payload;
}

function getFocusedOrPrimarySession(): DesktopWindowSession | null {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && !focused.isDestroyed()) {
    const hit = sessionsByBwId.get(focused.id);
    if (hit) return hit;
  }
  if (lastFocusedBwId !== null) {
    const hit = sessionsByBwId.get(lastFocusedBwId);
    if (hit && !hit.win.isDestroyed()) return hit;
  }
  for (const s of sessionsByBwId.values()) {
    if (!s.win.isDestroyed()) return s;
  }
  return null;
}

function getSessionBySender(sender: Electron.WebContents): DesktopWindowSession | null {
  const bw = BrowserWindow.fromWebContents(sender);
  if (bw && !bw.isDestroyed()) {
    const hit = sessionsByBwId.get(bw.id);
    if (hit) return hit;
  }
  return getFocusedOrPrimarySession();
}

function broadcastOpenTaskWindows(): void {
  const openIds: string[] = [];
  const seen = new Set<string>();
  for (const s of sessionsByBwId.values()) {
    if (s.win.isDestroyed()) continue;
    const tid = s.winStore.getActiveTask()?.id || '';
    if (tid && !seen.has(tid)) {
      seen.add(tid);
      openIds.push(tid);
    }
  }
  for (const s of sessionsByBwId.values()) {
    if (!s.win.isDestroyed()) {
      s.sendShellEvent({ type: 'openTaskWindows', taskIds: openIds });
    }
  }
  if (!isQuittingApp && prefs && openIds.length > 0) {
    prefs.setOpenTaskIds(openIds);
  }
}

if (!isSilentTestMode && !process.argv.some((a) => a.startsWith('--user-data-dir='))) {
  app.setName('AI Collab Planner');
  app.setPath('userData', path.join(app.getPath('appData'), 'ai-collab-planner'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const target = getFocusedOrPrimarySession();
    if (target && !target.win.isDestroyed() && !isSilentTestMode) {
      if (target.win.isMinimized()) target.win.restore();
      target.win.focus();
    }
  });
}

function createDesktopMenu(
  sendShell: (evt: unknown) => void,
  runCmd: (cmd: string) => void
): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'AI Collab Planner',
            submenu: [
              { role: 'about' as const, label: '关于 AI Collab Planner' },
              { type: 'separator' as const },
              {
                label: '软件设置...',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendShell({ type: 'openSettings' })
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const, label: '隐藏 AI Collab Planner' },
              { role: 'hideOthers' as const, label: '隐藏其他' },
              { role: 'unhide' as const, label: '全部显示' },
              { type: 'separator' as const },
              { role: 'quit' as const, label: '退出' }
            ]
          }
        ]
      : []),
    {
      label: '主题',
      submenu: [
        { label: '新建主题', accelerator: 'CmdOrCtrl+N', click: () => runCmd('newTask') },
        { label: '在独立窗口打开主题...', accelerator: 'CmdOrCtrl+Shift+N', click: () => runCmd('openTaskWindowPicker') },
        { label: '打开主题设置页', click: () => runCmd('editTaskInfo') },
        { label: '打开关联项目目录', click: () => runCmd('openTaskProject') },
        { type: 'separator' },
        { label: '导出当前主题 Markdown', click: () => runCmd('exportMarkdown') },
        { label: '导出完整备份包...', click: () => runCmd('exportBackup') },
        { label: '从备份或快照恢复...', click: () => runCmd('restoreBackup') },
        { type: 'separator' },
        { label: '归档 / 还原当前主题', click: () => runCmd('toggleTaskArchive') },
        { label: '查看已归档主题...', click: () => runCmd('manageArchivedTasks') },
        ...(!isMac
          ? [
              { type: 'separator' as const },
              {
                label: '软件设置...',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendShell({ type: 'openSettings' })
              },
              { role: 'quit' as const, label: '退出' }
            ]
          : [])
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '搜索对话、草稿与备注', accelerator: 'CmdOrCtrl+F', click: () => runCmd('toggleSearch') },
        { label: '显示 / 隐藏左侧栏', accelerator: 'CmdOrCtrl+B', click: () => sendShell({ type: 'toggleSidebar' }) },
        { type: 'separator' },
        { role: 'reload', label: '重新加载界面' },
        { role: 'toggleDevTools', label: '切换开发者工具' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        ...(isMac ? [{ type: 'separator' as const }, { role: 'front' as const, label: '前置全部窗口' }] : [{ role: 'close' as const, label: '关闭' }])
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function openTaskWindowPickerForSession(session: DesktopWindowSession): Promise<void> {
  if (!rootStore) return;
  const st = rootStore.getState();
  const activeTasks = st.tasks.filter((t) => !t.archived);
  const candidates = activeTasks.length > 0 ? activeTasks : st.tasks;
  if (candidates.length === 0) return;

  const openTaskSet = new Set<string>();
  for (const s of sessionsByBwId.values()) {
    if (!s.win.isDestroyed()) {
      const tid = s.winStore.getActiveTask()?.id;
      if (tid) openTaskSet.add(tid);
    }
  }
  const curId = session.winStore.getActiveTask()?.id || '';
  const picked = await session.host.showQuickPick(
    candidates.map((t) => {
      const pending = (t.nodes || []).filter((n) => n.status !== 'done').length;
      const isCur = t.id === curId;
      const isOpen = openTaskSet.has(t.id);
      return {
        taskId: t.id,
        label: `📦 ${t.title || '未命名主题'}`,
        description: isCur ? '当前窗口' : (isOpen ? '已开独立窗口 · 切过去（同主题不重复开窗）' : '在新窗口打开'),
        detail: pending > 0 ? `${pending} 条草稿` : `${(t.nodes || []).length} 条记录`
      };
    }),
    {
      title: '在独立窗口打开主题（每个主题最多 1 个窗口）',
      placeHolder: '选择要打开或切换聚焦的主题'
    }
  );
  if (!picked) return;
  if (picked.taskId === curId) {
    await session.host.showInfo(`「${picked.label.replace(/^📦\s*/, '')}」已在当前窗口打开，同一主题不允许打开 2 个窗口`);
    return;
  }
  await openTaskWindow(picked.taskId);
}

function focusExistingSessionForTask(
  taskId: string,
  excludeBwId?: number,
  opts?: {
    dialogId?: string;
    nodeId?: string;
    openDialogOverview?: boolean;
    openTaskDetailSubTab?: 'archive' | 'advice';
    openDetail?: boolean;
    openInSplit?: boolean;
  }
): DesktopWindowSession | null {
  const wantedId = (taskId || '').trim();
  if (!wantedId) return null;
  for (const existing of sessionsByBwId.values()) {
    if (existing.win.isDestroyed()) continue;
    if (excludeBwId !== undefined && existing.win.id === excludeBwId) continue;
    if (existing.winStore.getActiveTask()?.id === wantedId) {
      if (!isSilentTestMode) {
        if (existing.win.isMinimized()) existing.win.restore();
        existing.win.focus();
      }
      if (opts && (opts.dialogId || opts.nodeId || opts.openDialogOverview || opts.openTaskDetailSubTab || opts.openDetail || opts.openInSplit)) {
        existing.messenger.focusTargetInActiveTask(opts);
      }
      return existing;
    }
  }
  return null;
}

async function openTaskWindow(
  requestedTaskId?: string
): Promise<DesktopWindowSession | null> {
  if (!rootStore || !prefs) return null;

  let wantedId = (requestedTaskId || '').trim();
  if (wantedId) {
    const existing = focusExistingSessionForTask(wantedId);
    if (existing) {
      return existing;
    }
  } else {
    const openIds = new Set<string>();
    for (const s of sessionsByBwId.values()) {
      if (!s.win.isDestroyed()) {
        const tid = s.winStore.getActiveTask()?.id;
        if (tid) openIds.add(tid);
      }
    }
    const allTasks = rootStore.getState().tasks;
    const candidate =
      allTasks.find((t) => !t.archived && !openIds.has(t.id)) ??
      allTasks.find((t) => !openIds.has(t.id));
    if (!candidate && allTasks.length > 0) {
      const existingFallback = focusExistingSessionForTask(allTasks[0].id);
      if (existingFallback) return existingFallback;
    }
    if (candidate) {
      wantedId = candidate.id;
    }
  }

  const winId = `w_${++windowSeq}`;
  const winStore = rootStore.createWindowView(wantedId || undefined);
  const initialTask = winStore.getActiveTask();
  const initialTaskId = initialTask?.id || '';
  const taskSpecificBounds = initialTaskId ? prefs.getTaskWindowBounds(initialTaskId) : undefined;
  const baseBounds = taskSpecificBounds || prefs.getWindowBounds();
  const anchorSession = getFocusedOrPrimarySession();
  const spawnBounds =
    !taskSpecificBounds && anchorSession && !anchorSession.win.isDestroyed()
      ? (() => {
          const ab = anchorSession.win.getBounds();
          return {
            width: baseBounds.width,
            height: baseBounds.height,
            x: ab.x + 28,
            y: ab.y + 28
          };
        })()
      : baseBounds;

  const win = new BrowserWindow({
    width: spawnBounds.width,
    height: spawnBounds.height,
    ...(typeof spawnBounds.x === 'number' && typeof spawnBounds.y === 'number'
      ? { x: spawnBounds.x, y: spawnBounds.y }
      : {}),
    minWidth: 840,
    minHeight: 580,
    show: !isSilentTestMode,
    paintWhenInitiallyHidden: true,
    title: initialTask?.title ? `${initialTask.title} — AI Collab Planner` : 'AI Collab Planner',
    ...(process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset',
          trafficLightPosition: { x: 14, y: 12 }
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: true,
      sandbox: false
    }
  });

  const pendingModals = new Map<string, (val: unknown) => void>();
  let modalSeq = 0;
  let sessionRef: DesktopWindowSession;

  const sendShellEvent = (evt: unknown) => {
    if (!win.isDestroyed()) {
      win.webContents.send('acp:shell-event', evt);
    }
  };

  const requestModal = <T>(eventPayload: Record<string, unknown>): Promise<T | undefined> => {
    const reqId = `m_${++modalSeq}_${Date.now()}`;
    return new Promise<T | undefined>((resolve) => {
      pendingModals.set(reqId, (val) => resolve(val as T | undefined));
      sendShellEvent({ ...eventPayload, reqId });
    });
  };

  const shellBridge: DesktopShellBridge = {
    ensureSidebarVisible() {
      sendShellEvent({ type: 'ensureSidebar' });
    },
    openTab(tab, tabOpts) {
      sendShellEvent({
        type: 'openTab',
        tab,
        preserveFocus: Boolean(tabOpts?.preserveFocus),
        openInNewTab: Boolean(tabOpts?.openInNewTab),
        openInSplit: Boolean(tabOpts?.openInSplit),
        ...(tabOpts?.taskId ? { taskId: tabOpts.taskId } : {}),
        ...(tabOpts?.nodeId ? { nodeId: tabOpts.nodeId } : {}),
        ...(tabOpts?.dialogId ? { dialogId: tabOpts.dialogId } : {}),
        ...(tabOpts?.subTab ? { subTab: tabOpts.subTab } : {}),
        ...(typeof tabOpts?.returnNodeId === 'string' ? { returnNodeId: tabOpts.returnNodeId } : {})
      });
    },
    updateTabTitle(tab, title) {
      sendShellEvent({ type: 'updateTabTitle', tab, title });
    },
    updateTaskDetailAlert(taskId, hasChanges) {
      sendShellEvent({ type: 'taskDetailAlert', taskId, hasChanges: Boolean(hasChanges) });
    },
    setMarkdownContent(taskTitle, markdown) {
      sendShellEvent({ type: 'setMarkdown', taskTitle, markdown });
    },
    async showAlert(level, message, buttons) {
      if (buttons && buttons.length > 0) {
        return await requestModal<string>({ type: 'showAlert', level, message, buttons });
      }
      sendShellEvent({ type: 'showAlert', level, message });
      return undefined;
    },
    async showConfirmModal(message, buttons) {
      return await requestModal<string>({ type: 'showConfirm', message, buttons });
    },
    async showInputBox(options) {
      return await requestModal<string>({ type: 'showInputBox', options });
    },
    async showQuickPick(items, options) {
      return await requestModal<number>({ type: 'showQuickPick', items, options });
    },
    async showSyncPromptsPicker(payload) {
      return await requestModal<import('../dialogLogReader').SyncPromptsPickerResult>({ type: 'showSyncPromptsModal', payload });
    },
    async showBatchSyncPromptsPicker(payload) {
      return await requestModal<import('../dialogLogReader').BatchSyncPromptsModalResult>({ type: 'showBatchSyncPromptsModal', payload });
    },
    async showAntigravityImportModal(payload) {
      return await requestModal<import('../dialogLogReader').AntigravityImportModalResult>({ type: 'showAntigravityImportModal', payload });
    },
    async showAntigravityProjectPicker(payload) {
      return await requestModal<import('../dialogLogReader').AntigravityProjectPickerResult>({ type: 'showAntigravityProjectPicker', payload });
    },
    async showSessionOutlinePreviewModal(payload) {
      return await requestModal<import('../dialogLogReader').ApplySessionOutlineResult>({ type: 'showSessionOutlineModal', payload });
    },
    async showPasteAiReplyModal(payload) {
      return await requestModal<string>({ type: 'showPasteAiReplyModal', payload });
    },
    async showTodoLimitModal(payload) {
      return await requestModal<import('../store').TodoLimitModalResult>({ type: 'showTodoLimitModal', payload });
    },
    openSettings() {
      sendShellEvent({ type: 'openSettings' });
    },
    updateOutlineJobs(jobs) {
      sendShellEvent({ type: 'outlineJobsUpdate', jobs });
    },
    notifyOutlineJobDone(job) {
      sendShellEvent({ type: 'outlineJobDone', job });
    },
    updateAiJobs(jobs) {
      sendShellEvent({ type: 'aiJobsUpdate', jobs });
    },
    notifyAiJobDone(job) {
      sendShellEvent({ type: 'aiJobDone', job });
    },
    postToView(viewId, msg) {
      if (win.isDestroyed()) return false;
      win.webContents.send('acp:to-view', viewId, msg);
      return true;
    },
    setLatestLogPayload(payload) {
      if (sessionRef) sessionRef.latestLogPayload = payload;
    },
    getOtherOpenWindowTaskIds() {
      const ids: string[] = [];
      for (const s of sessionsByBwId.values()) {
        if (s.win.isDestroyed() || s.win.id === win.id) continue;
        const tid = s.winStore.getActiveTask()?.id;
        if (tid && !ids.includes(tid)) ids.push(tid);
      }
      return ids;
    },
    tryFocusExistingTaskWindow(taskId, opts) {
      return Boolean(focusExistingSessionForTask(taskId, win.id, opts));
    },
    focusTaskWindowAndCloseSelf(taskId) {
      const target = focusExistingSessionForTask(taskId, win.id);
      if (!target) return false;
      setImmediate(() => {
        if (!win.isDestroyed()) win.close();
      });
      return true;
    }
  };

  const nativeAdapter: DesktopNativeAdapter = {
    async showOpenDialog(options) {
      if (win.isDestroyed()) return undefined;
      const properties: Array<'openFile' | 'openDirectory' | 'multiSelections'> = [];
      if (options.canSelectFolders) properties.push('openDirectory');
      if (options.canSelectFiles !== false || !options.canSelectFolders) properties.push('openFile');
      if (options.canSelectMany) properties.push('multiSelections');
      const res = await dialog.showOpenDialog(win, {
        buttonLabel: options.openLabel,
        properties,
        filters: buildFiltersForElectron(options.filters)
      });
      if (res.canceled || res.filePaths.length === 0) return undefined;
      return res.filePaths;
    },
    async showSaveDialog(options) {
      if (win.isDestroyed()) return undefined;
      const res = await dialog.showSaveDialog(win, {
        defaultPath: options.defaultPath,
        buttonLabel: options.saveLabel,
        filters: buildFiltersForElectron(options.filters)
      });
      if (res.canceled || !res.filePath) return undefined;
      return res.filePath;
    },
    clipboardReadText() {
      return clipboard.readText();
    },
    clipboardWriteText(text) {
      clipboard.writeText(text);
    },
    async openExternalUrl(url) {
      try {
        await shell.openExternal(url);
        return true;
      } catch {
        return false;
      }
    },
    async openLocalPath(filePath) {
      await shell.openPath(filePath);
    },
    showItemInFolder(filePath) {
      shell.showItemInFolder(filePath);
    },
    async runTerminalCommand(command, _terminalName, cwd) {
      await launchMacTerminalCommand(command, cwd);
      return 'created';
    },
    async openWithApp(appName, targetPath) {
      return await openPathWithMacApp(appName, targetPath);
    },
    async activateAppAndSearch(appName) {
      const res = await activateMacAppAndPasteSearch(appName);
      if (res === 'no-accessibility' && !isSilentTestMode && process.platform === 'darwin' && !promptedAccessibilityInSession) {
        promptedAccessibilityInSession = true;
        try {
          systemPreferences.isTrustedAccessibilityClient(true);
        } catch {
          // ignore accessibility prompt failure
        }
      }
      return res;
    },
    async openTaskWindow(taskId) {
      await openTaskWindow(taskId);
    }
  };

  const host = new DesktopPlannerHost(prefs, shellBridge, nativeAdapter);
  const messenger = new PlannerMessenger(winStore, host);
  const viewWebviews = new Map<string, WebviewLike>();
  const unregisterWebviews = new Map<string, () => void>();

  const getOrCreateWebview = (viewId: string): WebviewLike => {
    const existing = viewWebviews.get(viewId);
    if (existing) return existing;
    const wv: WebviewLike = {
      cspSource: ACP_CSP_SOURCE,
      postMessage(msg: unknown) {
        return shellBridge.postToView(viewId, msg);
      }
    };
    viewWebviews.set(viewId, wv);
    unregisterWebviews.set(viewId, messenger.registerWebview(viewId, wv));
    return wv;
  };

  getOrCreateWebview('sidebar');
  getOrCreateWebview('detail');

  const runCommand = (cmd: string) => {
    switch (cmd) {
      case 'toggleSearch':
        sendShellEvent({ type: 'openQuickSearch' });
        void messenger.toggleSidebarSearch();
        break;
      case 'newTask':
        void messenger.createNewTask();
        break;
      case 'openTaskWindowPicker':
        void openTaskWindowPickerForSession(sessionRef);
        break;
      case 'editTaskInfo':
        void messenger.openTaskInfoEditor();
        break;
      case 'openTaskProject':
        void messenger.jumpToTaskProject();
        break;
      case 'toggleTaskArchive':
        void messenger.toggleActiveTaskArchive();
        break;
      case 'manageArchivedTasks':
        void messenger.manageArchivedTasks();
        break;
      case 'deleteTask':
        void messenger.confirmAndDeleteTask();
        break;
      case 'exportMarkdown':
        void messenger.exportActiveTaskMarkdown();
        break;
      case 'exportBackup':
        void messenger.exportFullBackup();
        break;
      case 'restoreBackup':
        void messenger.restoreFromBackupOrSnapshot();
        break;
    }
  };

  const syncTitleAndWindowRegistry = () => {
    if (win.isDestroyed()) return;
    const active = winStore.getActiveTask();
    const nextTitle = active?.title ? `${active.title} — AI Collab Planner` : 'AI Collab Planner';
    win.setTitle(nextTitle);
    broadcastOpenTaskWindows();
  };

  const storeSub = winStore.onDidChange(() => {
    syncTitleAndWindowRegistry();
  });

  sessionRef = {
    winId,
    win,
    winStore,
    host,
    messenger,
    viewWebviews,
    unregisterWebviews,
    pendingModals,
    latestLogPayload: { ...DEFAULT_LOG_PAYLOAD },
    storeSub,
    sendShellEvent,
    getOrCreateWebview,
    runCommand,
    dispose() {
      for (const resolveModal of pendingModals.values()) {
        resolveModal(undefined);
      }
      pendingModals.clear();
      storeSub.dispose();
      for (const unreg of unregisterWebviews.values()) {
        unreg();
      }
      unregisterWebviews.clear();
      viewWebviews.clear();
      winStore.dispose();
    }
  };

  const bwId = win.id;
  sessionsByBwId.set(bwId, sessionRef);
  sessionsByWinId.set(winId, sessionRef);
  lastFocusedBwId = bwId;

  let boundsTimer: NodeJS.Timeout | undefined;
  const saveBounds = () => {
    if (win.isDestroyed() || !prefs) return;
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (win.isDestroyed() || !prefs) return;
      const b = win.getBounds();
      prefs.setWindowBounds(b);
      const curTid = winStore.getActiveTask()?.id;
      if (curTid) prefs.setTaskWindowBounds(curTid, b);
    }, 250);
  };
  win.on('resize', saveBounds);
  win.on('move', saveBounds);
  let lastSeenStudioIndexMtimeMs = 0;
  try {
    const initIdx = getStudioLibraryIndexPath();
    if (fs.existsSync(initIdx)) {
      lastSeenStudioIndexMtimeMs = fs.statSync(initIdx).mtimeMs;
    }
  } catch {
    // ignore initial stat errors
  }

  win.on('focus', () => {
    lastFocusedBwId = bwId;
    void messenger.checkClipboardForAwaitingAiJobs();
    maybeRefreshEnergyAlertOnFocus();
    try {
      const idxPath = getStudioLibraryIndexPath();
      if (fs.existsSync(idxPath)) {
        const st = fs.statSync(idxPath);
        if (st.mtimeMs > lastSeenStudioIndexMtimeMs) {
          lastSeenStudioIndexMtimeMs = st.mtimeMs;
          void messenger.syncFromStudioIndexIfNeeded(st.mtimeMs);
        }
      }
    } catch {
      // ignore focus sync errors
    }
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('acp://app/')) {
      event.preventDefault();
      void shell.openExternal(targetUrl);
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('closed', () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    sessionsByBwId.delete(bwId);
    sessionsByWinId.delete(winId);
    if (lastFocusedBwId === bwId) lastFocusedBwId = null;
    sessionRef.dispose();
    broadcastOpenTaskWindows();
  });

  await win.loadURL(`acp://app/shell?winId=${encodeURIComponent(winId)}`);
  syncTitleAndWindowRegistry();
  return sessionRef;
}

function registerDesktopProtocolAndIpc(): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  protocol.handle('acp', (request) => {
    const reqUrl = new URL(request.url);
    const pathname = reqUrl.pathname;
    if (pathname === '/shell') {
      const html = getDesktopShellHtml({
        cspSource: ACP_CSP_SOURCE,
        initialTheme: resolveEffectiveTheme(prefs!.getTheme()),
        initialThemeMode: prefs!.getTheme(),
        initialSidebarWidth: prefs!.getSidebarWidth(),
        isMac: process.platform === 'darwin'
      });
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (pathname === '/view/sidebar') {
      return new Response(getSidebarHtml({ cspSource: ACP_CSP_SOURCE }), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    if (pathname === '/view/detail') {
      return new Response(getDetailEditorHtml({ cspSource: ACP_CSP_SOURCE }), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    if (pathname === '/view/task-detail') {
      return new Response(getTaskDetailHtml({ cspSource: ACP_CSP_SOURCE }), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    if (pathname === '/view/dialog') {
      return new Response(getDialogOverviewHtml({ cspSource: ACP_CSP_SOURCE }), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    if (pathname === '/view/log-reader') {
      const reqWinId = (reqUrl.searchParams.get('winId') || '').trim();
      const targetSession =
        (reqWinId ? sessionsByWinId.get(reqWinId) : undefined) || getFocusedOrPrimarySession();
      const payload = targetSession ? targetSession.latestLogPayload : DEFAULT_LOG_PAYLOAD;
      return new Response(getLogReaderHtml({ cspSource: ACP_CSP_SOURCE }, payload), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
    if (pathname === '/local-file') {
      const filePath = reqUrl.searchParams.get('path') || '';
      try {
        if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath).toLowerCase();
          const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
          const bytes = fs.readFileSync(filePath);
          return new Response(bytes, { headers: { 'Content-Type': mime } });
        }
      } catch {
        // fall through to 404
      }
      return new Response('Not Found', { status: 404 });
    }
    return new Response('Not Found', { status: 404 });
  });

  ipcMain.on('acp:run-command', (event, cmd: string) => {
    getSessionBySender(event.sender)?.runCommand(cmd);
  });

  ipcMain.on('acp:open-task-window', (_event, taskId?: string) => {
    void openTaskWindow(taskId);
  });

  ipcMain.on('acp:view-message', (event, viewId: string, msg: WebviewMessage) => {
    const session = getSessionBySender(event.sender);
    if (!session || !viewId || !msg) return;
    const wv = session.getOrCreateWebview(viewId);
    void session.messenger.handleMessage(wv, msg);
  });

  ipcMain.on('acp:modal-response', (event, reqId: string, value: unknown) => {
    const session = getSessionBySender(event.sender);
    if (!session) return;
    const resolver = session.pendingModals.get(reqId);
    if (resolver) {
      session.pendingModals.delete(reqId);
      resolver(value);
    }
  });

  ipcMain.on('acp:tab-state', (event, activeTab: string, openTabs: string[]) => {
    const session = getSessionBySender(event.sender);
    if (!session) return;
    const openSet = new Set(Array.isArray(openTabs) ? openTabs : []);
    session.messenger.setDetailOpenState(activeTab === 'detail' || openSet.has('detail'));
    session.messenger.setTaskDetailOpenState(activeTab === 'taskDetail' || openSet.has('taskDetail'));
    session.messenger.setDialogOpenState(activeTab === 'dialog' || openSet.has('dialog'));
  });

  ipcMain.on('acp:view-closed', (event, viewId: string) => {
    const session = getSessionBySender(event.sender);
    if (!session) return;
    const dispose = session.unregisterWebviews.get(viewId);
    if (dispose) {
      session.unregisterWebviews.delete(viewId);
      dispose();
    }
    session.viewWebviews.delete(viewId);
    if (viewId === 'dialog') {
      session.messenger.setDialogOpenState(false);
    } else if (viewId === 'taskDetail') {
      session.messenger.setTaskDetailOpenState(false);
    } else if (viewId === 'detail') {
      session.messenger.setDetailOpenState(false);
    }
  });

  ipcMain.on('acp:save-sidebar-width', (_event, width: number) => {
    prefs?.setSidebarWidth(width);
  });

  ipcMain.handle('acp:get-effective-theme', () => {
    return resolveEffectiveTheme(prefs?.getTheme() || 'system');
  });

  ipcMain.handle('acp:set-theme', (_event, mode: DesktopThemeMode) => {
    const normalized: DesktopThemeMode = mode === 'dark' || mode === 'light' || mode === 'system' ? mode : 'system';
    prefs?.setTheme(normalized);
    const eff = resolveEffectiveTheme(normalized);
    for (const s of sessionsByBwId.values()) {
      s.sendShellEvent({ type: 'themeChanged', effectiveTheme: eff });
    }
    return eff;
  });

  ipcMain.handle('acp:get-settings-info', () => {
    return {
      effectiveStoragePath: rootStore?.getStorageFilePath() || getDefaultStorageFilePath(),
      theme: prefs?.getTheme() || 'system'
    };
  });

  ipcMain.handle('acp:pick-storage-path', async (event) => {
    const session = getSessionBySender(event.sender);
    if (!session || !rootStore || !prefs) return undefined;
    const res = await dialog.showOpenDialog(session.win, {
      title: '选择共享规划数据文件 (planner-state.json)',
      buttonLabel: '使用此文件',
      properties: ['openFile'],
      filters: [{ name: 'JSON 文件', extensions: ['json'] }]
    });
    if (res.canceled || res.filePaths.length === 0) return undefined;
    const chosen = res.filePaths[0];
    prefs.setStoragePath(chosen);
    return rootStore.setStorageFilePath(chosen);
  });

  ipcMain.handle('acp:reset-storage-path', () => {
    if (!rootStore || !prefs) return getDefaultStorageFilePath();
    prefs.setStoragePath('');
    return rootStore.setStorageFilePath('');
  });

  ipcMain.on('acp:reveal-storage-path', () => {
    const p = rootStore?.getStorageFilePath() || getDefaultStorageFilePath();
    if (fs.existsSync(p)) {
      shell.showItemInFolder(p);
    } else {
      void shell.openPath(path.dirname(p));
    }
  });

  ipcMain.handle('acp:copy-text', (_event, text: string) => {
    clipboard.writeText(String(text || ''));
  });

  // ---- Antigravity 精力统计与防上头常驻预警 ----
  ipcMain.handle('acp:query-energy-stats', async (_event, query?: Partial<EnergyStatsQuery>) => {
    const payload = await computeEnergyPayload(query);
    lastEnergyAlertRefreshAt = Date.now();
    broadcastEnergyAlert(payload.alertStatus);
    return payload;
  });

  ipcMain.handle('acp:get-energy-alert-summary', async (_event, forceRefresh?: boolean) => {
    const status = await refreshEnergyAlertSilently(Boolean(forceRefresh));
    if (status) return status;
    const payload = await computeEnergyPayload({ forceRefresh: Boolean(forceRefresh) });
    lastEnergyAlertRefreshAt = Date.now();
    broadcastEnergyAlert(payload.alertStatus);
    return payload.alertStatus;
  });

  ipcMain.handle(
    'acp:set-energy-project-category',
    (_event, canonicalKey: string, categoryId: string, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.setProjectCategory(canonicalKey, categoryId), query)
  );

  ipcMain.handle(
    'acp:merge-energy-projects',
    (_event, sourceKey: string, targetKey: string, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.mergeProjects(sourceKey, targetKey), query)
  );

  ipcMain.handle(
    'acp:unmerge-energy-project',
    (_event, sourceKey: string, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.unmergeProject(sourceKey), query)
  );

  ipcMain.handle(
    'acp:rename-energy-project',
    (_event, canonicalKey: string, alias: string, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.renameProject(canonicalKey, alias), query)
  );

  ipcMain.handle(
    'acp:set-energy-project-hidden',
    (_event, canonicalKey: string, hidden: boolean, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.setProjectHidden(canonicalKey, Boolean(hidden)), query)
  );

  ipcMain.handle(
    'acp:save-energy-category',
    (_event, input: EnergyCategoryInput, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.saveCategory(input), query)
  );

  ipcMain.handle(
    'acp:delete-energy-category',
    (_event, categoryId: string, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.deleteCategory(categoryId), query)
  );

  ipcMain.handle(
    'acp:update-energy-settings',
    (_event, input: EnergySettingsInput, query?: Partial<EnergyStatsQuery>) =>
      handleEnergyMutation((store) => store.updateSettings(input), query)
  );

  ipcMain.handle('acp:read-text-file-preview', async (_event, filePath: string) => {
    return readTextFilePreview(String(filePath || ''));
  });

  ipcMain.handle('acp:save-markdown-file', async (event, taskTitle: string, markdown: string) => {
    const session = getSessionBySender(event.sender);
    if (!session) return false;
    const safeTitle = (taskTitle || 'ai-collab-task').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'ai-collab-task';
    const res = await dialog.showSaveDialog(session.win, {
      defaultPath: `${safeTitle}.md`,
      buttonLabel: '保存 Markdown',
      filters: [{ name: 'Markdown 文件', extensions: ['md'] }]
    });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, String(markdown || ''), 'utf8');
    await session.host.showInfo(`💾 已导出 Markdown 到：${res.filePath}`);
    return true;
  });

  nativeTheme.on('updated', () => {
    if (prefs?.getTheme() === 'system') {
      const eff = resolveEffectiveTheme('system');
      for (const s of sessionsByBwId.values()) {
        s.sendShellEvent({ type: 'themeChanged', effectiveTheme: eff });
      }
    }
  });
}

function waitForWindowReady(win: BrowserWindow): Promise<void> {
  return new Promise((resolve) => {
    if (win.isDestroyed()) return resolve();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      // 页面脚本加载完后再多等一会儿，让侧栏/标签页框架就绪
      setTimeout(resolve, 600);
    };
    // 隐藏窗口里子页面偶尔不触发 did-finish-load，设上限避免一直卡住
    setTimeout(finish, 3000);
    if (!win.webContents.isLoading()) {
      finish();
    } else {
      win.webContents.once('did-finish-load', finish);
    }
  });
}

let handlingOpenRequest = false;

/** 外部软件（如 AI 库炼金台）请求定位到某个 Session：读一次性交接文件，跳到对应主题的对话总览。 */
async function handleOpenRequestFile(): Promise<void> {
  if (!rootStore || handlingOpenRequest) return;
  const req = consumeOpenRequest(getOpenRequestPath());
  if (!req) return;
  handlingOpenRequest = true;
  try {
    const target = resolveOpenTarget(rootStore.getState().tasks, req);
    if (!isSilentTestMode) app.focus({ steal: true });

    if (target.kind === 'none') {
      const fallback = getFocusedOrPrimarySession() ?? (await openTaskWindow());
      if (fallback && !isSilentTestMode) {
        if (fallback.win.isMinimized()) fallback.win.restore();
        fallback.win.focus();
      }
      await fallback?.host.showInfo(
        '🔎 没在这里找到这场对话所属的主题：请先在左栏用「导入 Session」把它录进来，再回到 AI 库炼金台刷新'
      );
      return;
    }

    const alreadyOpen = focusExistingSessionForTask(
      target.taskId,
      undefined,
      target.kind === 'dialog' ? { dialogId: target.dialogId, openDialogOverview: true } : undefined
    );
    const session = alreadyOpen ?? (await openTaskWindow(target.taskId));
    if (!session) return;
    if (!alreadyOpen) {
      await waitForWindowReady(session.win);
      if (target.kind === 'dialog') {
        session.messenger.focusTargetInActiveTask({ dialogId: target.dialogId, openDialogOverview: true });
      }
    }
    if (!isSilentTestMode) {
      if (session.win.isMinimized()) session.win.restore();
      session.win.focus();
    }
    if (target.kind === 'project') {
      await session.host.showInfo(
        '📥 这场对话还没录进软件 1，已为你打开同项目的主题：用左栏「导入 Session」录入后，就能在这里进行 Session 整理'
      );
    }
  } finally {
    handlingOpenRequest = false;
  }
}

let openRequestWatcher: fs.FSWatcher | null = null;

function startOpenRequestWatcher(): void {
  if (openRequestWatcher) return;
  const dir = getOpenRequestDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    let timer: NodeJS.Timeout | null = null;
    openRequestWatcher = fs.watch(dir, (_evt, filename) => {
      if (filename && String(filename) !== OPEN_REQUEST_FILE_NAME) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void handleOpenRequestFile();
      }, 200);
    });
    openRequestWatcher.on('error', () => {
      openRequestWatcher?.close();
      openRequestWatcher = null;
    });
  } catch {
    openRequestWatcher = null;
  }
  // 软件刚被对方拉起时，请求文件可能早已写好
  void handleOpenRequestFile();
}

async function startDesktopApp(): Promise<void> {
  await app.whenReady();

  if (!prefs) {
    prefs = new DesktopPrefsStore();
  }
  if (!rootStore) {
    const explicitStorage = prefs.getStoragePath();
    rootStore = new PlannerStore(prefs.createStoreContext(), explicitStorage || undefined);
  }

  registerDesktopProtocolAndIpc();
  startEnergySilentRefresh();
  createDesktopMenu(
    (evt) => {
      getFocusedOrPrimarySession()?.sendShellEvent(evt);
    },
    (cmd) => {
      getFocusedOrPrimarySession()?.runCommand(cmd);
    }
  );

  if (sessionsByBwId.size > 0) return;

  const st = rootStore.getState();
  const validTaskIds = new Set(st.tasks.filter((t) => !t.archived).map((t) => t.id));
  const savedOpenIds = prefs.getOpenTaskIds().filter((id) => validTaskIds.has(id));
  if (savedOpenIds.length > 0) {
    for (const tid of savedOpenIds) {
      await openTaskWindow(tid);
    }
  } else {
    await openTaskWindow(st.activeTaskId || undefined);
  }
  startOpenRequestWatcher();
}

void startDesktopApp();

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void startDesktopApp();
  }
});

app.on('before-quit', () => {
  isQuittingApp = true;
  const openIds: string[] = [];
  for (const s of sessionsByBwId.values()) {
    const tid = s.winStore.getActiveTask()?.id || '';
    if (tid && !openIds.includes(tid)) openIds.push(tid);
  }
  if (openIds.length > 0 && prefs) {
    prefs.setOpenTaskIds(openIds);
  }
  openRequestWatcher?.close();
  openRequestWatcher = null;
  stopEnergySilentRefresh();
  rootStore?.dispose();
  rootStore = null;
});
