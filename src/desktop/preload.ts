import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  EnergyAlertStatus,
  EnergyCategoryInput,
  EnergySettingsInput,
  EnergyStatsPayload,
  EnergyStatsQuery
} from '../energyTypes';

function detectViewId(pathname: string): string | null {
  if (pathname === '/view/sidebar') return 'sidebar';
  if (pathname === '/view/detail') return 'detail';
  if (pathname === '/view/task-detail') return 'taskDetail';
  if (pathname === '/view/dialog') return 'dialog';
  if (pathname === '/view/log-reader') return 'logReader';
  return null;
}

const currentPath = typeof window !== 'undefined' && window.location ? window.location.pathname : '';
const detectedKind = detectViewId(currentPath);
const queryTabId = typeof window !== 'undefined' && window.location ? (new URLSearchParams(window.location.search).get('tabId') || '').trim() : '';
const viewId = detectedKind ? (queryTabId || detectedKind) : null;

if (viewId) {
  let savedState: unknown = undefined;
  contextBridge.exposeInMainWorld('acquireVsCodeApi', () => ({
    postMessage(msg: unknown) {
      window.parent.postMessage({ __acpViewMsg: true, viewId, msg }, '*');
    },
    getState() {
      return savedState;
    },
    setState(next: unknown) {
      savedState = next;
    }
  }));

  contextBridge.exposeInMainWorld('__resolveDroppedFilePath', (file: File) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  });

  // Sync theme attribute as early as possible
  void ipcRenderer.invoke('acp:get-effective-theme').then((theme: unknown) => {
    const resolved = theme === 'light' ? 'light' : 'dark';
    document.documentElement?.setAttribute('data-theme', resolved);
  }).catch(() => {});
} else {
  contextBridge.exposeInMainWorld('plannerShell', {
    runCommand(cmd: string) {
      ipcRenderer.send('acp:run-command', cmd);
    },
    sendViewMessage(targetViewId: string, msg: unknown) {
      ipcRenderer.send('acp:view-message', targetViewId, msg);
    },
    onViewMessage(handler: (targetViewId: string, msg: unknown) => void) {
      ipcRenderer.on('acp:to-view', (_event, targetViewId: string, msg: unknown) => {
        handler(targetViewId, msg);
      });
    },
    onShellEvent(handler: (evt: unknown) => void) {
      ipcRenderer.on('acp:shell-event', (_event, evt: unknown) => {
        handler(evt);
      });
    },
    resolveModal(reqId: string, value: unknown) {
      ipcRenderer.send('acp:modal-response', reqId, value);
    },
    notifyTabState(activeTab: string, openTabs: string[]) {
      ipcRenderer.send('acp:tab-state', activeTab, openTabs);
    },
    notifyViewClosed(targetViewId: string) {
      ipcRenderer.send('acp:view-closed', targetViewId);
    },
    saveSidebarWidth(width: number) {
      ipcRenderer.send('acp:save-sidebar-width', width);
    },
    setTheme(themeMode: 'system' | 'dark' | 'light'): Promise<'dark' | 'light'> {
      return ipcRenderer.invoke('acp:set-theme', themeMode);
    },
    getSettingsInfo(): Promise<{ effectiveStoragePath: string; theme: string }> {
      return ipcRenderer.invoke('acp:get-settings-info');
    },
    pickStoragePath(): Promise<string | undefined> {
      return ipcRenderer.invoke('acp:pick-storage-path');
    },
    resetStoragePath(): Promise<string> {
      return ipcRenderer.invoke('acp:reset-storage-path');
    },
    revealStoragePath() {
      ipcRenderer.send('acp:reveal-storage-path');
    },
    copyText(text: string): Promise<void> {
      return ipcRenderer.invoke('acp:copy-text', text);
    },
    readTextFilePreview(filePath: string): Promise<unknown> {
      return ipcRenderer.invoke('acp:read-text-file-preview', filePath);
    },
    saveMarkdownFile(taskTitle: string, markdown: string): Promise<boolean> {
      return ipcRenderer.invoke('acp:save-markdown-file', taskTitle, markdown);
    },
    openTaskWindow(taskId?: string) {
      ipcRenderer.send('acp:open-task-window', taskId);
    },
    queryEnergyStats(query?: Partial<EnergyStatsQuery>): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:query-energy-stats', query);
    },
    getEnergyAlertSummary(forceRefresh?: boolean): Promise<EnergyAlertStatus> {
      return ipcRenderer.invoke('acp:get-energy-alert-summary', Boolean(forceRefresh));
    },
    setEnergyProjectCategory(
      canonicalKey: string,
      categoryId: string,
      query?: Partial<EnergyStatsQuery>
    ): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:set-energy-project-category', canonicalKey, categoryId, query);
    },
    mergeEnergyProjects(
      sourceKey: string,
      targetKey: string,
      query?: Partial<EnergyStatsQuery>
    ): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:merge-energy-projects', sourceKey, targetKey, query);
    },
    unmergeEnergyProject(sourceKey: string, query?: Partial<EnergyStatsQuery>): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:unmerge-energy-project', sourceKey, query);
    },
    renameEnergyProject(
      canonicalKey: string,
      alias: string,
      query?: Partial<EnergyStatsQuery>
    ): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:rename-energy-project', canonicalKey, alias, query);
    },
    setEnergyProjectHidden(
      canonicalKey: string,
      hidden: boolean,
      query?: Partial<EnergyStatsQuery>
    ): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:set-energy-project-hidden', canonicalKey, Boolean(hidden), query);
    },
    saveEnergyCategory(input: EnergyCategoryInput, query?: Partial<EnergyStatsQuery>): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:save-energy-category', input, query);
    },
    deleteEnergyCategory(categoryId: string, query?: Partial<EnergyStatsQuery>): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:delete-energy-category', categoryId, query);
    },
    updateEnergySettings(input: EnergySettingsInput, query?: Partial<EnergyStatsQuery>): Promise<EnergyStatsPayload> {
      return ipcRenderer.invoke('acp:update-energy-settings', input, query);
    },
    onEnergyAlertChanged(handler: (status: EnergyAlertStatus) => void): () => void {
      const listener = (_event: unknown, status: EnergyAlertStatus) => handler(status);
      ipcRenderer.on('acp:energy-alert-changed', listener as Parameters<typeof ipcRenderer.on>[1]);
      return () => ipcRenderer.removeListener('acp:energy-alert-changed', listener as Parameters<typeof ipcRenderer.removeListener>[1]);
    }
  });
}
