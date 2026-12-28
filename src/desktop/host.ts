import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import type {
  AiActivityJobSummary,
  AntigravityImportModalPayload,
  AntigravityImportModalResult,
  AntigravityProjectPickerPayload,
  AntigravityProjectPickerResult,
  ApplySessionOutlineResult,
  BatchSyncPromptsModalPayload,
  BatchSyncPromptsModalResult,
  LogReaderPayload,
  PasteAiReplyModalPayload,
  SessionOutlineJobSummary,
  SessionOutlineModalPayload,
  SyncDialogPromptsModalPayload,
  SyncPromptsPickerResult
} from '../dialogLogReader';
import type { PlannerHost, QuickPickItemLike, WebviewLike } from '../plannerCore';
import type { DesktopPrefsStore } from './prefs';

export interface DesktopTabOpenOptions {
  preserveFocus?: boolean;
  openInNewTab?: boolean;
  openInSplit?: boolean;
  taskId?: string;
  nodeId?: string;
  dialogId?: string;
  subTab?: 'archive' | 'advice';
  returnNodeId?: string;
}

export interface DesktopShellBridge {
  ensureSidebarVisible(): void;
  openTab(tab: 'detail' | 'taskDetail' | 'dialog' | 'logReader' | 'markdown', opts?: DesktopTabOpenOptions): void;
  updateTabTitle(tab: 'detail' | 'taskDetail' | 'dialog' | 'logReader' | 'markdown', title: string): void;
  updateTaskDetailAlert?(taskId: string, hasChanges: boolean): void;
  setMarkdownContent(taskTitle: string, markdown: string): void;
  showAlert(level: 'info' | 'warning' | 'error', message: string, buttons?: string[]): Promise<string | undefined>;
  showConfirmModal(message: string, buttons: string[]): Promise<string | undefined>;
  showInputBox(options: {
    title?: string;
    prompt?: string;
    value?: string;
    placeHolder?: string;
  }): Promise<string | undefined>;
  showQuickPick(
    items: Array<{ index: number; label: string; description?: string; detail?: string }>,
    options: {
      title?: string;
      placeHolder?: string;
      matchOnDescription?: boolean;
      matchOnDetail?: boolean;
    }
  ): Promise<number | undefined>;
  showSyncPromptsPicker?(payload: SyncDialogPromptsModalPayload): Promise<SyncPromptsPickerResult | undefined>;
  showBatchSyncPromptsPicker?(payload: BatchSyncPromptsModalPayload): Promise<BatchSyncPromptsModalResult | undefined>;
  showAntigravityImportModal?(payload: AntigravityImportModalPayload): Promise<AntigravityImportModalResult | undefined>;
  showAntigravityProjectPicker?(payload: AntigravityProjectPickerPayload): Promise<AntigravityProjectPickerResult | undefined>;
  showSessionOutlinePreviewModal?(payload: SessionOutlineModalPayload): Promise<ApplySessionOutlineResult | undefined>;
  showPasteAiReplyModal?(payload: PasteAiReplyModalPayload): Promise<string | undefined>;
  showTodoLimitModal?(payload: import('../store').TodoLimitModalPayload): Promise<import('../store').TodoLimitModalResult | undefined>;
  openSettings?(): void;
  updateOutlineJobs?(jobs: SessionOutlineJobSummary[]): void;
  notifyOutlineJobDone?(job: SessionOutlineJobSummary): void;
  updateAiJobs?(jobs: AiActivityJobSummary[]): void;
  notifyAiJobDone?(job: AiActivityJobSummary): void;
  postToView(viewId: string, msg: unknown): boolean;
  setLatestLogPayload(payload: LogReaderPayload): void;
  getOtherOpenWindowTaskIds?(): string[];
  tryFocusExistingTaskWindow?(
    taskId: string,
    opts?: {
      dialogId?: string;
      nodeId?: string;
      openDialogOverview?: boolean;
      openTaskDetailSubTab?: 'archive' | 'advice';
      openDetail?: boolean;
      openInSplit?: boolean;
    }
  ): boolean;
  focusTaskWindowAndCloseSelf?(taskId: string): boolean;
}

export interface DesktopNativeAdapter {
  showOpenDialog(options: {
    canSelectMany?: boolean;
    canSelectFiles?: boolean;
    canSelectFolders?: boolean;
    openLabel?: string;
    filters?: Record<string, string[]>;
  }): Promise<string[] | undefined>;
  showSaveDialog(options: {
    defaultPath?: string;
    filters?: Record<string, string[]>;
    saveLabel?: string;
  }): Promise<string | undefined>;
  clipboardReadText(): Promise<string> | string;
  clipboardWriteText(text: string): void;
  openExternalUrl(url: string): Promise<boolean>;
  openLocalPath(filePath: string): Promise<void>;
  showItemInFolder(filePath: string): void;
  runTerminalCommand(command: string, terminalName: string, cwd?: string): Promise<'reused' | 'created'>;
  openWithApp(appName: string, targetPath: string): Promise<boolean>;
  activateAppAndSearch?(appName: string): Promise<'opened-and-pasted' | 'no-accessibility' | 'failed'>;
  openTaskWindow?(taskId: string): Promise<void> | void;
}

function appleScriptQuote(raw: string): string {
  return `"${raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function shellSingleQuote(raw: string): string {
  return `'${raw.replace(/'/g, `'\\''`)}'`;
}

export function buildMacTerminalCommandScript(command: string, cwd?: string): string {
  const fullCmd = cwd ? `cd ${shellSingleQuote(cwd)} && ${command}` : command;
  return [
    'tell application "Terminal"',
    '  activate',
    `  do script ${appleScriptQuote(fullCmd)}`,
    'end tell'
  ].join('\n');
}

export function buildMacAppSearchConversationScript(appName: string): string {
  const quotedApp = appleScriptQuote(appName);
  // 用物理键码发 Cmd+K (40) 与 Cmd+V (9)，避免中文输入法拦截字符；确认目标应用已在前台后再按键
  return [
    `tell application ${quotedApp} to activate`,
    'repeat 25 times',
    '  tell application "System Events"',
    `    if exists process ${quotedApp} then`,
    `      if frontmost of process ${quotedApp} then exit repeat`,
    '    end if',
    '  end tell',
    '  delay 0.08',
    'end repeat',
    'tell application "System Events"',
    `  tell process ${quotedApp}`,
    '    if frontmost is true then',
    '      delay 0.06',
    '      key code 40 using command down',
    '      delay 0.25',
    '      key code 9 using command down',
    '    else',
    '      error "APP_NOT_FRONTMOST"',
    '    end if',
    '  end tell',
    'end tell'
  ].join('\n');
}

export function activateMacAppAndPasteSearch(
  appName: string
): Promise<'opened-and-pasted' | 'no-accessibility' | 'failed'> {
  return new Promise((resolve) => {
    if (process.env.ACP_SKIP_CLI_IN_TEST === '1') {
      resolve('opened-and-pasted');
      return;
    }
    if (process.platform !== 'darwin') {
      resolve('failed');
      return;
    }
    const script = buildMacAppSearchConversationScript(appName);
    execFile('osascript', ['-e', script], (err, _stdout, stderr) => {
      if (!err) {
        resolve('opened-and-pasted');
        return;
      }
      const errDetail = `${err.message || ''}\n${stderr || ''}`;
      const isAccessibilityDenied =
        /assistive|not allowed to send keystrokes|1002|25211|辅助功能/i.test(errDetail);
      execFile('open', ['-a', appName], () => {
        resolve(isAccessibilityDenied ? 'no-accessibility' : 'failed');
      });
    });
  });
}

export function launchMacTerminalCommand(command: string, cwd?: string): Promise<void> {
  return new Promise((resolve) => {
    if (process.env.ACP_SKIP_CLI_IN_TEST === '1') {
      resolve();
      return;
    }
    if (process.platform === 'darwin') {
      const script = buildMacTerminalCommandScript(command, cwd);
      execFile('osascript', ['-e', script], () => resolve());
      return;
    }
    resolve();
  });
}

export function openPathWithMacApp(appName: string, targetPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (process.platform === 'darwin') {
      execFile('open', ['-a', appName, targetPath], (err) => {
        resolve(!err);
      });
      return;
    }
    resolve(false);
  });
}

export function isMacAppInstalled(appName: string): boolean {
  if (process.platform !== 'darwin') return false;
  const candidates = [
    `/Applications/${appName}.app`,
    path.join(process.env.HOME || '', 'Applications', `${appName}.app`)
  ];
  return candidates.some((p) => fs.existsSync(p));
}

export class DesktopPlannerHost implements PlannerHost {
  constructor(
    private readonly prefs: DesktopPrefsStore,
    private readonly shellBridge: DesktopShellBridge,
    private readonly native: DesktopNativeAdapter
  ) {}

  getWorkspaceRoots(): string[] {
    return [];
  }

  getGlobalPref<T>(key: string): T | undefined {
    return this.prefs.getKv<T>(key);
  }

  setGlobalPref(key: string, value: unknown): void {
    this.prefs.setKv(key, value);
  }

  toViewUri(_webview: WebviewLike, filePath: string): string {
    return `acp://app/local-file?path=${encodeURIComponent(filePath)}`;
  }

  async ensureSidebarVisible(): Promise<void> {
    this.shellBridge.ensureSidebarVisible();
  }

  openDetailView(preserveFocus: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string; nodeId?: string }): void {
    this.shellBridge.openTab('detail', { preserveFocus, ...target });
  }

  updateDetailTitle(title: string): void {
    this.shellBridge.updateTabTitle('detail', title);
  }

  openTaskDetailView(preserveFocus: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string; subTab?: 'archive' | 'advice'; returnNodeId?: string }): void {
    this.shellBridge.openTab('taskDetail', { preserveFocus, ...target });
  }

  updateTaskDetailTitle(title: string): void {
    this.shellBridge.updateTabTitle('taskDetail', title);
  }

  updateTaskDetailAlert(taskId: string, hasChanges: boolean): void {
    this.shellBridge.updateTaskDetailAlert?.(taskId, hasChanges);
  }

  openDialogView(preserveFocus: boolean, target?: { openInNewTab?: boolean; openInSplit?: boolean; taskId?: string; dialogId?: string }): void {
    this.shellBridge.openTab('dialog', { preserveFocus, ...target });
  }

  updateDialogTitle(title: string): void {
    this.shellBridge.updateTabTitle('dialog', title);
  }

  openLogReaderView(payload: LogReaderPayload, title: string): void {
    this.shellBridge.setLatestLogPayload(payload);
    this.shellBridge.updateTabTitle('logReader', title);
    this.shellBridge.openTab('logReader', { preserveFocus: false });
    this.shellBridge.postToView('logReader', { type: 'updateLogPayload', payload });
  }

  async showSyncPromptsPicker(payload: SyncDialogPromptsModalPayload): Promise<SyncPromptsPickerResult | undefined> {
    if (!this.shellBridge.showSyncPromptsPicker) return undefined;
    return await this.shellBridge.showSyncPromptsPicker(payload);
  }

  async showBatchSyncPromptsPicker(payload: BatchSyncPromptsModalPayload): Promise<BatchSyncPromptsModalResult | undefined> {
    if (!this.shellBridge.showBatchSyncPromptsPicker) return undefined;
    return await this.shellBridge.showBatchSyncPromptsPicker(payload);
  }

  async showAntigravityImportModal(payload: AntigravityImportModalPayload): Promise<AntigravityImportModalResult | undefined> {
    if (!this.shellBridge.showAntigravityImportModal) return undefined;
    return await this.shellBridge.showAntigravityImportModal(payload);
  }

  async showAntigravityProjectPicker(
    payload: AntigravityProjectPickerPayload
  ): Promise<AntigravityProjectPickerResult | undefined> {
    if (!this.shellBridge.showAntigravityProjectPicker) return undefined;
    return await this.shellBridge.showAntigravityProjectPicker(payload);
  }

  async showSessionOutlinePreviewModal(payload: SessionOutlineModalPayload): Promise<ApplySessionOutlineResult | undefined> {
    if (!this.shellBridge.showSessionOutlinePreviewModal) return undefined;
    return await this.shellBridge.showSessionOutlinePreviewModal(payload);
  }

  async showPasteAiReplyModal(payload: PasteAiReplyModalPayload): Promise<string | undefined> {
    if (!this.shellBridge.showPasteAiReplyModal) return undefined;
    return await this.shellBridge.showPasteAiReplyModal(payload);
  }

  async showTodoLimitModal(
    payload: import('../store').TodoLimitModalPayload
  ): Promise<import('../store').TodoLimitModalResult | undefined> {
    if (!this.shellBridge.showTodoLimitModal) return undefined;
    return await this.shellBridge.showTodoLimitModal(payload);
  }

  openSettings(): void {
    this.shellBridge.openSettings?.();
  }

  updateOutlineJobs(jobs: SessionOutlineJobSummary[]): void {
    this.shellBridge.updateOutlineJobs?.(jobs);
  }

  notifyOutlineJobDone(job: SessionOutlineJobSummary): void {
    this.shellBridge.notifyOutlineJobDone?.(job);
  }

  updateAiJobs(jobs: AiActivityJobSummary[]): void {
    this.shellBridge.updateAiJobs?.(jobs);
  }

  notifyAiJobDone(job: AiActivityJobSummary): void {
    this.shellBridge.notifyAiJobDone?.(job);
  }

  async openMarkdownExport(taskTitle: string, markdown: string): Promise<void> {
    this.shellBridge.setMarkdownContent(taskTitle, markdown);
    this.shellBridge.updateTabTitle('markdown', `📄 ${taskTitle || 'Markdown 导出'}`);
    this.shellBridge.openTab('markdown', { preserveFocus: false });
  }

  async showInfo(message: string): Promise<void> {
    await this.shellBridge.showAlert('info', message);
  }

  async showWarning(
    message: string,
    options: { modal?: boolean },
    ...buttons: string[]
  ): Promise<string | undefined> {
    if (options.modal) {
      return await this.shellBridge.showConfirmModal(message, buttons);
    }
    return await this.shellBridge.showAlert('warning', message, buttons);
  }

  async showConfirmModal(message: string, buttons: string[]): Promise<string | undefined> {
    return await this.shellBridge.showConfirmModal(message, buttons);
  }

  async showError(message: string): Promise<void> {
    await this.shellBridge.showAlert('error', message);
  }

  async showInputBox(options: {
    title?: string;
    prompt?: string;
    value?: string;
    placeHolder?: string;
  }): Promise<string | undefined> {
    return await this.shellBridge.showInputBox(options);
  }

  async showQuickPick<T extends QuickPickItemLike>(
    items: T[],
    options: {
      title?: string;
      placeHolder?: string;
      matchOnDescription?: boolean;
      matchOnDetail?: boolean;
    }
  ): Promise<T | undefined> {
    const pickedIdx = await this.shellBridge.showQuickPick(
      items.map((item, index) => ({
        index,
        label: item.label,
        description: item.description,
        detail: item.detail
      })),
      options
    );
    if (pickedIdx === undefined || pickedIdx < 0 || pickedIdx >= items.length) {
      return undefined;
    }
    return items[pickedIdx];
  }

  async showOpenDialog(options: {
    canSelectMany?: boolean;
    canSelectFiles?: boolean;
    canSelectFolders?: boolean;
    openLabel?: string;
    filters?: Record<string, string[]>;
  }): Promise<string[] | undefined> {
    return await this.native.showOpenDialog(options);
  }

  async showSaveDialog(options: {
    defaultPath?: string;
    filters?: Record<string, string[]>;
    saveLabel?: string;
  }): Promise<string | undefined> {
    return await this.native.showSaveDialog(options);
  }

  async clipboardReadText(): Promise<string> {
    return await this.native.clipboardReadText();
  }

  async clipboardWriteText(text: string): Promise<void> {
    this.native.clipboardWriteText(text);
  }

  async openExternalUrl(url: string): Promise<boolean> {
    return await this.native.openExternalUrl(url);
  }

  async openLocalFile(filePath: string): Promise<void> {
    await this.native.openLocalPath(filePath);
  }

  async jumpToProjectPath(resolvedPath: string, taskTitle: string): Promise<void> {
    const stat = fs.statSync(resolvedPath);
    const isDir = stat.isDirectory();
    const targetDir = isDir ? resolvedPath : path.dirname(resolvedPath);

    type JumpChoice = QuickPickItemLike & { mode: 'finder' | 'vscode' | 'antigravity' | 'terminal' | 'copy' };
    const picks: JumpChoice[] = [
      {
        mode: 'finder',
        label: '📂 在 Finder 中显示',
        description: path.basename(resolvedPath),
        detail: resolvedPath
      }
    ];
    if (isMacAppInstalled('Antigravity')) {
      picks.push({
        mode: 'antigravity',
        label: '🚀 在 Antigravity 中打开',
        description: path.basename(resolvedPath)
      });
    }
    if (isMacAppInstalled('Visual Studio Code')) {
      picks.push({
        mode: 'vscode',
        label: '💻 在 VS Code 中打开',
        description: path.basename(resolvedPath)
      });
    }
    picks.push(
      {
        mode: 'terminal',
        label: '🖥 在终端 (Terminal) 中打开目录',
        description: targetDir
      },
      {
        mode: 'copy',
        label: '📋 复制项目路径到剪贴板',
        description: resolvedPath
      }
    );

    const picked = await this.showQuickPick(picks, {
      title: `跳转到关联项目「${taskTitle}」`,
      placeHolder: '选择要在哪个工具或位置打开该项目'
    });
    if (!picked) return;

    if (picked.mode === 'finder') {
      this.native.showItemInFolder(resolvedPath);
    } else if (picked.mode === 'antigravity') {
      await this.native.openWithApp('Antigravity', resolvedPath);
    } else if (picked.mode === 'vscode') {
      await this.native.openWithApp('Visual Studio Code', resolvedPath);
    } else if (picked.mode === 'terminal') {
      await this.native.openWithApp('Terminal', targetDir);
    } else if (picked.mode === 'copy') {
      this.native.clipboardWriteText(resolvedPath);
      await this.showInfo(`📋 已复制项目路径：${resolvedPath}`);
    }
  }

  async runCliInTerminal(command: string, terminalName: string, cwd?: string): Promise<'reused' | 'created'> {
    return await this.native.runTerminalCommand(command, terminalName, cwd);
  }

  async activateAppAndSearch(appName: string): Promise<'opened-and-pasted' | 'no-accessibility' | 'failed'> {
    if (this.native.activateAppAndSearch) {
      return await this.native.activateAppAndSearch(appName);
    }
    return await activateMacAppAndPasteSearch(appName);
  }

  getOtherOpenWindowTaskIds(): string[] {
    return this.shellBridge.getOtherOpenWindowTaskIds?.() ?? [];
  }

  tryFocusExistingTaskWindow(
    taskId: string,
    opts?: {
      dialogId?: string;
      nodeId?: string;
      openDialogOverview?: boolean;
      openTaskDetailSubTab?: 'archive' | 'advice';
      openDetail?: boolean;
      openInSplit?: boolean;
    }
  ): boolean {
    return Boolean(this.shellBridge.tryFocusExistingTaskWindow?.(taskId, opts));
  }

  focusTaskWindowAndCloseSelf(taskId: string): boolean {
    return Boolean(this.shellBridge.focusTaskWindowAndCloseSelf?.(taskId));
  }

  async openTaskWindow(taskId: string): Promise<void> {
    await this.native.openTaskWindow?.(taskId);
  }
}
