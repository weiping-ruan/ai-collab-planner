import * as crypto from 'crypto';
import { SIDEBAR_CSS } from './sidebarCss';
import { SIDEBAR_CONTEXT_MENU_JS } from './sidebarContextMenuJs';
import { SHARED_UTILS_JS } from './sharedUtilsJs';

export function getSidebarHtml(webview: { cspSource: string }): string {
  const nonce = crypto.randomBytes(16).toString('hex');

  return /* html */ `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>AI Collab Tree</title>
  <style>
${SIDEBAR_CSS}
  </style>
</head>
<body>
  <div id="app" class="shell"></div>
  <div id="row-ctx-root"></div>
  <div id="toast" class="toast"></div>
  <div id="sidebar-hover-tip" class="sidebar-hover-tip hidden" role="tooltip"></div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const VIEW_ID = 'sidebar';

    let state = { version: 2, activeTaskId: '', tasks: [] };
    let selectedNodeId = null;
    let activeFocusedDialogId = '';
    let collapsedGroups = new Set();
    let expandedSessionGroups = new Set();
    let manuallyCollapsedSessionGroups = new Set();
    let expandedEarlierSections = new Set();
    let expandedEarlierContainers = new Set();
    let collapsedTailSections = new Set();
    let archivedTrayExpanded = false;
    let expandedArchivedGroups = new Set();
    let isSidebarComposing = false;
    let pendingSidebarStateMsg = null;
    let editingGroupKey = null;
    let editingGroupMode = 'title'; // 'title' | 'sid' | 'ai' | 'setup'
    let recentLocalSessions = [];
    let recentLocalSessionsGroupKey = '';
    let recentLocalSessionsLoading = false;
    let recentLocalSessionsHasBoundProject = false;
    let recentLocalSessionBoundProjectNames = [];
    let flashFocusGroupKey = '';
    let flashFocusNodeId = '';
    let pendingRenderDeferredByMenu = false;
    let __renderCache = null; // IT-185: { task, indexRes, unsecMemo } 单次渲染内复用索引与整理状态判断，避免重复计算
    let editingSectionTarget = null; // { groupKey, sectionId } | null
    let editingTitleNodeId = null;
    let draggingNodeId = null;
    let draggingGroupKey = null;
    let lastDblTrack = { kind: '', key: '', ts: 0, hadCollapsed: false };
    let ctxMenu = null; // { kind: 'node' | 'group' | 'section', nodeId?, groupKey?, sectionId?, x, y, sub?: 'main' | 'move-dialog' }
    let outlineJobsByDialogId = {};
    let sidebarLiveMetaByDialogId = {};
    const moduleHealthByTaskId = {};
    let batchSelectMode = false;
    let batchSelectedDialogIds = new Set();
    let batchSelectTaskId = '';
    let workbenchMode = 'sessions'; // 'sessions' | 'drafts'
    let workbenchWide = true;
    let workbenchInspectPinned = false;
    let pendingWorkbenchModeRender = false;

    function flushPendingWorkbenchModeRender() {
      if (!pendingWorkbenchModeRender) return;
      if (isSidebarComposing || editingTitleNodeId || editingGroupKey || editingSectionTarget) return;
      pendingWorkbenchModeRender = false;
      render();
    }
    let sessionFilterTab = 'active'; // 'active' | 'pending' | 'archived'
    let unimportedNewSessionCount = 0;
    let hasBoundAgyProject = false;
    let drawerAnimatingUntil = 0;

    function syncWorkbenchBodyClasses() {
      if (!document.body) return;
      const isSessionsMode = workbenchMode === 'sessions';
      const isInspectSessions = isSessionsMode && !workbenchWide && workbenchInspectPinned;
      const isWideSessions = isSessionsMode && !isInspectSessions;
      document.body.classList.toggle('is-sessions-board', isSessionsMode);
      document.body.classList.toggle('is-wide-board', isWideSessions);
      document.body.classList.toggle('is-inspect-board', isInspectSessions);
      document.body.classList.toggle('is-inspector-open', isSessionsMode && !workbenchWide);
      document.body.classList.toggle('is-drafts-mode', workbenchMode === 'drafts');
    }
    syncWorkbenchBodyClasses();

    function isDialogBatchSelectable(dlg) {
      if (!dlg || resolveGroupKind(dlg) === 'topic') return false;
      const job = outlineJobsByDialogId[dlg.id];
      return !job || (job.status !== 'running' && job.status !== 'queued');
    }

    function enterBatchSelectMode(task, preselectDialogOrIds) {
      if (!task) return;
      closeContextMenu();
      editingGroupKey = null;
      editingTitleNodeId = null;
      editingSectionTarget = null;
      batchSelectMode = true;
      batchSelectTaskId = task.id;
      batchSelectedDialogIds = new Set();
      const seedIds = Array.isArray(preselectDialogOrIds)
        ? preselectDialogOrIds
        : (preselectDialogOrIds ? [preselectDialogOrIds] : []);
      for (const sid of seedIds) {
        const dlg = (task.dialogs || []).find(d => d && d.id === sid);
        if (isDialogBatchSelectable(dlg)) batchSelectedDialogIds.add(sid);
      }
      render();
    }

    function exitBatchSelectMode() {
      if (!batchSelectMode) return;
      batchSelectMode = false;
      batchSelectedDialogIds.clear();
      batchSelectTaskId = '';
      render();
    }

    function toggleBatchDialogSelection(task, gKey) {
      if (!task || !gKey) return;
      const dlg = (task.dialogs || []).find(d => d && d.id === gKey);
      if (!isDialogBatchSelectable(dlg)) return;
      if (batchSelectedDialogIds.has(gKey)) batchSelectedDialogIds.delete(gKey);
      else batchSelectedDialogIds.add(gKey);
      render();
    }
    let sidebarLiveMetaTaskId = '';
    let sidebarLiveMetaTimer = null;
    let sidebarLiveMetaLastReqAt = 0;

    ${SHARED_UTILS_JS}

    function getActiveTask() {
      const tasks = Array.isArray(state.tasks) ? state.tasks : [];
      if (!tasks.length) return null;
      return tasks.find(t => t.id === state.activeTaskId) || tasks.find(t => !t.archived) || null;
    }

    function getRenderIndexRes(task) {
      if (__renderCache && __renderCache.task === task) return __renderCache.indexRes;
      return indexSessionGroups(task);
    }

    function applySelectionInPlace(nodeId, opts) {
      const row = nodeId
        ? document.querySelector('.step-row[data-node-id="' + CSS.escape(nodeId) + '"]')
        : null;
      if (nodeId && !row) return null;
      document.querySelectorAll('.step-row.selected').forEach((el) => {
        if (el !== row) el.classList.remove('selected');
      });
      if (row) row.classList.add('selected');
      if (opts && opts.clearDialogFocus) {
        activeFocusedDialogId = '';
        document.querySelectorAll('.session-group.is-focused-dialog').forEach((el) => el.classList.remove('is-focused-dialog'));
      }
      if (row && opts && opts.flash) {
        flashFocusNodeId = nodeId;
        row.classList.add('is-flash-focus');
      }
      return row;
    }

    function applyDialogFocusInPlace(dialogId, opts) {
      if (dialogId) {
        const gEl = document.querySelector('.session-group[data-group-key="' + CSS.escape(dialogId) + '"]');
        if (!gEl) return null;
        document.querySelectorAll('.session-group.is-focused-dialog').forEach((el) => {
          if (el !== gEl) el.classList.remove('is-focused-dialog');
        });
        gEl.classList.add('is-focused-dialog');
        if (opts && opts.flash) {
          flashFocusGroupKey = dialogId;
          gEl.classList.add('is-flash-focus');
        }
        return gEl;
      }
      document.querySelectorAll('.session-group.is-focused-dialog').forEach((el) => el.classList.remove('is-focused-dialog'));
      return true;
    }

    function isGroupCollapsedState(g, task, treeMap) {
      if (!g) return false;
      if (g.isArchived) return !expandedArchivedGroups.has(g.key);
      if (g.isTopic) return collapsedGroups.has(g.key);
      if (manuallyCollapsedSessionGroups.has(g.key)) return true;
      if (expandedSessionGroups.has(g.key)) return false;
      if (flashFocusGroupKey && flashFocusGroupKey === g.key) return false;
      if (editingGroupKey === g.key && editingGroupMode !== 'title') return false;
      const selEntry = (selectedNodeId && treeMap) ? treeMap.get(selectedNodeId) : null;
      if (selEntry && selEntry.groupKey === g.key && (workbenchMode === 'drafts' || (workbenchMode === 'sessions' && !workbenchWide))) return false;
      return true;
    }

    function setGroupExpandedState(gKey, expanded, task, pinOpen = false) {
      if (!gKey) return;
      const gDlg = task && Array.isArray(task.dialogs) ? task.dialogs.find(d => d && d.id === gKey) : null;
      if (gDlg && gDlg.archived) {
        if (expanded) expandedArchivedGroups.add(gKey);
        else expandedArchivedGroups.delete(gKey);
        return;
      }
      if (gDlg && resolveGroupKind(gDlg) !== 'topic') {
        if (expanded) {
          manuallyCollapsedSessionGroups.delete(gKey);
          if (pinOpen) expandedSessionGroups.add(gKey);
        } else {
          expandedSessionGroups.delete(gKey);
          manuallyCollapsedSessionGroups.add(gKey);
        }
        return;
      }
      if (expanded) collapsedGroups.delete(gKey);
      else collapsedGroups.add(gKey);
    }

    function resetGroupCollapseSets() {
      collapsedGroups.clear();
      expandedSessionGroups.clear();
      manuallyCollapsedSessionGroups.clear();
      expandedEarlierSections.clear();
      expandedEarlierContainers.clear();
      collapsedTailSections.clear();
      archivedTrayExpanded = false;
      expandedArchivedGroups.clear();
    }

    function persist(skipRender = false) {
      vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
      if (!skipRender) render();
      scheduleSidebarLiveMetaRequest(150);
    }

    window.__acpPerfCounters = {
      stateUpdateCount: 0,
      fullRenderCount: 0,
      liveMetaReqCount: 0,
      nodeTextPatchCount: 0
    };

    function notifySelection(nodeId, openEditor = true) {
      selectedNodeId = nodeId;
      vscode.postMessage({ type: 'selectNode', nodeId, openEditor });
      render();
    }

    function requestQuickSearchFromSidebar() {
      closeContextMenu();
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ __acpOpenQuickSearch: true }, '*');
        }
      } catch {}
    }

    function ensureSidebarScopeForTarget(task, dlg, isTopic) {
      if (isTopic) {
        if (workbenchMode !== 'drafts') workbenchMode = 'drafts';
        syncWorkbenchBodyClasses();
        return;
      }
      if (workbenchMode !== 'sessions') workbenchMode = 'sessions';
      if (dlg) {
        if (dlg.archived) {
          sessionFilterTab = 'archived';
          archivedTrayExpanded = true;
          expandedArchivedGroups.add(dlg.id);
        } else {
          if (sessionFilterTab === 'archived') sessionFilterTab = 'active';
          else if (sessionFilterTab === 'pending') {
            const pendingSet = new Set(getPendingSessionGroupKeys(task, getRenderIndexRes(task)));
            if (!pendingSet.has(dlg.id)) sessionFilterTab = 'active';
          }
          if (sessionFilterTab === 'active') archivedTrayExpanded = false;
        }
      }
      syncWorkbenchBodyClasses();
    }

    function expandDialogSectionsForLocate(dlg) {
      if (!dlg || !Array.isArray(dlg.sections) || dlg.sections.length === 0) return false;
      let mutated = false;
      expandedEarlierContainers.add(dlg.id);
      dlg.sections.forEach(sec => {
        if (!sec || !sec.id) return;
        const key = dlg.id + '::' + sec.id;
        expandedEarlierSections.add(key);
        collapsedTailSections.delete(key);
        if (sec.collapsed) {
          delete sec.collapsed;
          mutated = true;
        }
      });
      return mutated;
    }

    function openNodeDetailFromSidebar(task, nodeId) {
      if (!task || !nodeId) return;
      selectedNodeId = nodeId;
      if (task.id && task.id !== state.activeTaskId) {
        state.activeTaskId = task.id;
        vscode.postMessage({ type: 'switchTask', taskId: task.id, nodeId, sourceId: VIEW_ID });
      }
      vscode.postMessage({ type: 'selectNode', nodeId, openEditor: true, taskId: task.id, sourceId: VIEW_ID });
      if (!applySelectionInPlace(nodeId, { clearDialogFocus: false })) render();
    }

    function commitNodeTitleEdit(nodeId, rawTitle) {
      const task = getActiveTask();
      if (!task) return;
      const found = findNodeAndParent(task.nodes, nodeId);
      if (found) {
        found.node.title = (rawTitle || '').trim();
        found.node.updatedAt = Date.now();
      }
      editingTitleNodeId = null;
      persist();
      flushPendingWorkbenchModeRender();
    }

    function commitGroupEdit(groupKey, rawTitle, rawSid, rawAiTool) {
      const task = getActiveTask();
      let safeSid = rawSid;
      let dupMsg = '';
      if (task && typeof rawSid === 'string' && rawSid.trim()) {
        const allTasks = (state && Array.isArray(state.tasks) && state.tasks.length > 0) ? state.tasks : [task];
        const dupOwner = findDuplicateDialogSessionOwnerClient(allTasks, rawSid, groupKey);
        if (dupOwner) {
          safeSid = undefined;
          dupMsg = '⛔ 该 Session 已存在于' + formatDuplicateSessionOwnerClient(dupOwner) + '，同一 Session 不能重复绑定';
        }
      }
      if (task) {
        updateDialogMetaClient(task, groupKey, rawTitle, safeSid, rawAiTool);
      }
      editingGroupKey = null;
      editingGroupMode = 'title';
      persist();
      if (dupMsg) showToast(dupMsg);
      flushPendingWorkbenchModeRender();
    }

    function isGroupSetupPanelDirtyClient(task, groupKey) {
      if (!task || !groupKey) return false;
      const dlg = (task.dialogs || []).find(d => d.id === groupKey);
      if (!dlg) return false;
      const sInp = document.getElementById('group-sid-input');
      const sidChanged = sInp ? (sInp.value.trim() !== String(dlg.sessionId || '').trim()) : false;
      return sidChanged;
    }

    function archiveDialogsByKeys(task, groupKeys, archiveIntent) {
      if (!task || !Array.isArray(groupKeys) || groupKeys.length === 0) return false;
      const keySet = new Set(groupKeys);
      const idList = (task.dialogs || [])
        .filter(d => d && keySet.has(d.id) && !d.archived)
        .map(d => d.id);
      if (idList.length === 0) return false;
      vscode.postMessage({
        type: 'archiveSessionDialogsWithGuard',
        taskId: task.id,
        dialogIds: idList,
        archiveIntent: archiveIntent || (idList.length === 1 ? 'single' : 'batch-client'),
        archiveSource: 'sidebar',
        sourceId: VIEW_ID
      });
      return true;
    }

    function getClientArchivedGroupKeys(task) {
      if (!task) return [];
      const { activeGroups } = getRenderIndexRes(task);
      const out = [];
      for (const g of activeGroups) {
        if (!g || g.isTopic || g.isArchived) continue;
        const meta = (g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null;
        if (meta && meta.found && meta.clientArchived === true) {
          out.push(g.id);
        }
      }
      return out;
    }

    function getArchivedSectionSignature(archivedGroups, clientArchivedKeys, task) {
      const archKeys = (archivedGroups || []).map(g => g.key).join(',');
      const clientKeys = (clientArchivedKeys || []).join(',');
      const archPending = getTaskBatchPendingDialogs(task, { archivedGroups }, { scope: 'archived' });
      const pendingKey = 'u:' + archPending.unsyncedIds.join(',') + '|s:' + archPending.unsectionedIds.join(',');
      return clientKeys + '|' + archKeys + '|' + (archivedTrayExpanded ? '1' : '0') + '|' + (batchSelectMode ? 'B' : 'N') + '|' + pendingKey;
    }

    function buildArchivedListToolbarActionsHtml(task, indexRes) {
      if (batchSelectMode) return '';
      const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, indexRes, { scope: 'archived' });
      if (unsyncedIds.length === 0 && unsectionedIds.length === 0) return '';
      const chips = [];
      if (unsyncedIds.length > 0) {
        chips.push('<button type="button" class="sessions-meta-chip is-unsynced" data-action="one-click-sync-archived-unsynced" title="' + escapeHtml('立即一键补录已归档列表中全部 ' + unsyncedIds.length + ' 个待补录对话缺失的提问与附件（不弹确认框）') + '">一键补录 ' + unsyncedIds.length + '</button>');
      }
      if (unsectionedIds.length > 0) {
        chips.push('<button type="button" class="sessions-meta-chip is-unsectioned" data-action="quick-batch-archived-unsectioned" title="' + escapeHtml('勾选已归档列表中尚未整理的 ' + unsectionedIds.length + ' 个对话并批量进行 Session 整理') + '">选未整理 ' + unsectionedIds.length + '</button>');
      }
      return '<span class="archived-list-toolbar-label">已归档待收尾</span>' + chips.join('');
    }

    function buildArchivedPendingSummaryText(task, indexRes) {
      const { unsectionedIds } = getTaskBatchPendingDialogs(task, indexRes, { scope: 'archived' });
      if (unsectionedIds.length > 0) return '未整理 ' + unsectionedIds.length;
      return '';
    }

    function buildArchivedTrayQuickSyncHtml(task, indexRes) {
      const { unsyncedIds } = getTaskBatchPendingDialogs(task, indexRes, { scope: 'archived' });
      if (unsyncedIds.length <= 0) return '';
      return '<button type="button" class="archived-mini-act archived-tray-quick-act" id="archived-tray-quick-sync" data-action="one-click-sync-archived-unsynced" title="' + escapeHtml('立即一键补录已归档列表中的 ' + unsyncedIds.length + ' 个待补录对话（不弹确认框）') + '">一键补录 ' + unsyncedIds.length + '</button>';
    }

    function buildArchivedPendingSummaryTooltip(task, indexRes) {
      const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, indexRes, { scope: 'archived' });
      const parts = [];
      if (unsyncedIds.length > 0) parts.push('待补录 ' + unsyncedIds.length);
      if (unsectionedIds.length > 0) parts.push('未整理 ' + unsectionedIds.length);
      return parts.join(' · ');
    }

    function buildArchivedSectionHtml(task, indexRes) {
      const resolved = indexRes || getRenderIndexRes(task);
      const archivedGroups = resolved.archivedGroups || [];
      const treeMap = resolved.map;
      const clientArchivedKeys = getClientArchivedGroupKeys(task);
      const archivedNodeCount = archivedGroups.reduce((acc, g) => acc + (g.totalCount || 0), 0);
      if (archivedGroups.length === 0 && clientArchivedKeys.length === 0) {
        return '';
      }
      const archivedCountLabel = archivedGroups.length + '组 · ' + archivedNodeCount + '条';
      const batchClientArchivedBtnHtml = clientArchivedKeys.length > 0
        ? \`<button type="button" class="archived-mini-act" data-action="archive-client-archived" title="把 \${clientArchivedKeys.length} 个在原 AI 工具中已归档的对话同步收进此处抽屉（只收进本软件，不影响原工具）">归档原工具已归档 (\${clientArchivedKeys.length})</button>\`
        : '';
      const hasActionsRow = Boolean(batchClientArchivedBtnHtml);
      const archPendingText = archivedGroups.length > 0 ? buildArchivedPendingSummaryText(task, resolved) : '';
      const archPendingTip = archivedGroups.length > 0 ? buildArchivedPendingSummaryTooltip(task, resolved) : '';
      const archPendingSpan = archPendingText
        ? '<span id="archived-tray-pending-slot" class="archived-tray-pending" title="' + escapeHtml(archPendingTip) + '">' + escapeHtml(archPendingText) + '</span>'
        : '<span id="archived-tray-pending-slot" class="archived-tray-pending" style="display:none;"></span>';
      const archQuickHtml = archivedGroups.length > 0 && !archivedTrayExpanded
        ? buildArchivedTrayQuickSyncHtml(task, resolved)
        : '';
      const archQuickSlotHtml = archivedGroups.length > 0
        ? '<span id="archived-tray-quick-slot" class="archived-tray-quick-slot">' + archQuickHtml + '</span>'
        : '';
      const trayTitle = archivedGroups.length > 0
        ? ((archivedTrayExpanded ? '▾' : '▸') + ' 📦 已归档 (' + escapeHtml(archivedCountLabel) + ')')
        : ('原 AI 已归档待同步 (' + clientArchivedKeys.length + ')');
      const trayTitleHint = archivedGroups.length > 0
        ? ('点击展开或收起已归档列表' + (archPendingTip ? ('（含 ' + archPendingTip + '）') : ''))
        : '只在本软件内收进底部已归档，不会删除内容';
      const archToolbarHtml = buildArchivedListToolbarActionsHtml(task, resolved);
      return \`
        <div class="archived-section">
          <div class="archived-tray-bar \${archivedTrayExpanded ? 'is-expanded' : ''}" \${archivedGroups.length > 0 ? 'data-action="toggle-archived-tray"' : ''} title="\${escapeHtml(trayTitleHint)}">
            <div class="archived-tray-title-row">
              <span class="archived-tray-title">\${trayTitle}</span>
              \${archivedGroups.length > 0 ? archPendingSpan + archQuickSlotHtml : ''}
            </div>
            \${hasActionsRow ? \`
              <span class="archived-tray-actions">
                \${batchClientArchivedBtnHtml}
              </span>
            \` : ''}
          </div>
          \${(archivedTrayExpanded && archivedGroups.length > 0)
            ? \`<div class="archived-list"><div id="archived-meta-actions" class="archived-list-toolbar">\${archToolbarHtml}</div>\${renderSessionGroups(archivedGroups, treeMap, { isArchivedSection: true })}</div>\`
            : ''}
        </div>
      \`;
    }

    function formatLocalSessionAgeClient(tsMs) {
      if (!tsMs || !Number.isFinite(tsMs)) return '';
      const diffSec = Math.max(0, Math.round((Date.now() - tsMs) / 1000));
      if (diffSec < 60) return '刚刚';
      if (diffSec < 3600) return Math.floor(diffSec / 60) + '分钟前';
      if (diffSec < 86400) return Math.floor(diffSec / 3600) + '小时前';
      return Math.floor(diffSec / 86400) + '天前';
    }

    function formatSidebarActiveAge(tsMs) {
      if (!tsMs || !Number.isFinite(tsMs)) return '';
      const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
      if (diffSec < 60) return '刚刚活跃';
      if (diffSec < 3600) return Math.floor(diffSec / 60) + ' 分钟前活跃';
      if (diffSec < 86400) return Math.floor(diffSec / 3600) + ' 小时前活跃';
      return Math.floor(diffSec / 86400) + ' 天前活跃';
    }

    function buildNodeHoverTipText(node, g) {
      if (!node) return '';
      const liveMeta = (g && g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null;
      const replyAtMs = liveMeta && liveMeta.nodeReplyTimes ? liveMeta.nodeReplyTimes[node.id] : 0;
      if (replyAtMs) {
        const age = formatLocalSessionAgeClient(replyAtMs);
        return age ? ('最近回复：' + age) : '';
      }
      if (node.status === 'done') {
        const age = formatLocalSessionAgeClient(node.updatedAt);
        return age ? ('最近互动：' + age) : '已完成';
      }
      if (node.status === 'waiting' || node.status === 'reviewing') {
        const age = formatLocalSessionAgeClient(node.waitingStartedAt || node.updatedAt);
        return age ? ('等待回复：' + age) : '等待回复';
      }
      return '';
    }

    function isClientArchivedGroup(g, liveMeta) {
      return Boolean(g && !g.isTopic && !g.isArchived && liveMeta && liveMeta.found && liveMeta.clientArchived === true);
    }

    function buildClientArchivedPillHtml(g, liveMeta) {
      if (!isClientArchivedGroup(g, liveMeta)) return '';
      return '<span class="session-client-arch-pill" title="该对话在原 AI 工具中已归档（可点底部「归档原工具已归档」或右键收进已归档）">原工具已归档</span>';
    }

    function isSideChatGroup(g, liveMeta) {
      return Boolean(g && !g.isTopic && liveMeta && liveMeta.found && liveMeta.isSideChat === true);
    }

    function buildSideChatPillHtml(g, liveMeta) {
      if (!isSideChatGroup(g, liveMeta)) return '';
      return '<span class="session-sidechat-pill" title="这是 Antigravity 主对话里的「侧边提问」，不是独立对话，通常不需要单独管理。确认不需要可右键删除">侧边对话</span>';
    }

    function isUnsectionedGroup(g, liveMeta) {
      if (!g || g.isTopic) return false;
      const resolvedMeta = liveMeta !== undefined
        ? liveMeta
        : ((g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null);
      const cache = __renderCache;
      const memoKey = cache
        ? (g.key + '|' + (liveMeta !== undefined ? 'e' : 'd') + '|' + (resolvedMeta
            ? ((resolvedMeta.found ? 1 : 0) + ',' + (resolvedMeta.unsyncedPromptCount || 0) + ',' + (resolvedMeta.clientArchived === true ? 1 : 0) + ',' + (resolvedMeta.isSideChat === true ? 1 : 0))
            : '0'))
        : '';
      if (cache && cache.unsecMemo && cache.unsecMemo.has(memoKey)) {
        return cache.unsecMemo.get(memoKey);
      }
      const unsynced = getGroupUnsyncedCount(g, resolvedMeta);
      const entries = g.allEntries || g.entries || [];
      const entryNodes = getOrganizableDialogNodesClient(entries.map(e => e && e.node).filter(Boolean));
      const nodeIds = entryNodes.map(n => n.id).filter(Boolean);
      const sectionedNodeIds = getDialogSectionedNodeIds(g.dialog, entryNodes);
      const result = isUnorganizedDialog(g.dialog, entryNodes.length, { nodeIds, sectionedNodeIds, unsyncedPromptCount: unsynced });
      if (cache && cache.unsecMemo) cache.unsecMemo.set(memoKey, result);
      return result;
    }

    function buildExpandedUnsectionedTipText(g, liveMeta) {
      const dlg = g && g.dialog;
      if (wasSessionPreviouslyOrganized(dlg)) {
        const resolvedMeta = liveMeta !== undefined
          ? liveMeta
          : ((g && g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null);
        const unsynced = getGroupUnsyncedCount(g, resolvedMeta);
        const total = (g && g.totalCount) || 0;
        const baseCount = (dlg && typeof dlg.outlineNodeCount === 'number' && dlg.outlineNodeCount >= 0) ? dlg.outlineNodeCount : total;
        const added = Math.max(0, total - baseCount) + unsynced;
        return added > 0
          ? ('整理后新增 ' + added + ' 轮 · 重新 Session 整理')
          : '有新增指令 · 重新 Session 整理';
      }
      return '共 ' + ((g && g.totalCount) || 0) + ' 轮未整理 · Session 整理';
    }

    function getGroupUnsyncedCount(g, liveMeta) {
      if (!g || g.isTopic || !liveMeta || !liveMeta.found) return 0;
      const n = typeof liveMeta.unsyncedPromptCount === 'number' ? liveMeta.unsyncedPromptCount : 0;
      return n > 0 ? n : 0;
    }

    function buildUnsyncedPillHtml(g, liveMeta) {
      const count = getGroupUnsyncedCount(g, liveMeta);
      if (count <= 0) return '';
      return '<button type="button" class="session-unsynced-pill is-inline-quiet" data-action="sync-group-prompts" data-group-key="' + escapeHtml(g.key) + '" title="' + escapeHtml('原对话还有 ' + count + ' 轮新指令待补录，点击打开补录确认') + '"><span class="unsynced-dot" aria-hidden="true"></span>待补录 ' + count + ' 轮</button>';
    }

    function buildUnsectionedPillHtml(g, outlineJob) {
      if (outlineJob || !isUnsectionedGroup(g)) return '';
      const tip = wasSessionPreviouslyOrganized(g && g.dialog)
        ? '该对话在整理后又有新增需求指令，不再视为已整理，需重新进行 Session 整理'
        : ('该对话已有 ' + (g.totalCount || 0) + ' 轮记录但尚未整理，点列表上方「选未整理」可批量进行 Session 整理');
      return '<span class="session-unsectioned-pill is-inline-quiet" title="' + escapeHtml(tip) + '">未整理</span>';
    }

    function formatPromptPreviewSnippet(rawText) {
      const text = String(rawText || '').trim();
      if (!text) return '';
      const singleLine = text
        .split(/\\r?\\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\\s+/g, ' ')
        .trim();
      if (!singleLine) return '';
      return singleLine.length > 120 ? (singleLine.slice(0, 120) + '…') : singleLine;
    }

    function buildCollapsedPreviewMainInfo(g, liveMeta) {
      if (!g || g.isTopic) return { html: '', tip: '' };
      const rawNodes = (Array.isArray(g.rawNodes) && g.rawNodes.length > 0)
        ? g.rawNodes
        : (Array.isArray(g.allEntries) ? g.allEntries.map(e => e && e.node).filter(Boolean) : []);
      const lastRawNode = rawNodes.length > 0 ? rawNodes[rawNodes.length - 1] : null;
      const livePrompt = (liveMeta && liveMeta.found && liveMeta.lastUserPrompt)
        ? formatPromptPreviewSnippet(liveMeta.lastUserPrompt)
        : '';
      const hasUnsynced = Boolean(liveMeta && liveMeta.found && typeof liveMeta.unsyncedPromptCount === 'number' && liveMeta.unsyncedPromptCount > 0);
      const localDraftPrompt = (!hasUnsynced && lastRawNode && lastRawNode.status === 'draft' && !lastRawNode.isSentLocked)
        ? formatPromptPreviewSnippet(lastRawNode.promptText)
        : '';

      let promptText = localDraftPrompt || livePrompt;
      if (!promptText && rawNodes.length > 0) {
        for (let i = rawNodes.length - 1; i >= 0; i--) {
          const snippet = formatPromptPreviewSnippet(rawNodes[i] && rawNodes[i].promptText);
          if (snippet) {
            promptText = snippet;
            break;
          }
        }
      }
      if (!promptText && lastRawNode) {
        promptText = getNodeDisplayTitle(lastRawNode);
      }
      if (!promptText) {
        return {
          html: '<span class="session-preview-text">暂无指令</span>',
          tip: ''
        };
      }
      return {
        html: '<span class="session-preview-label is-arrow">↳</span><span class="session-preview-text">' + escapeHtml(promptText) + '</span>',
        tip: '最近指令：' + promptText
      };
    }

    function buildCollapsedPreviewStatusHtml(g, liveMeta, outlineJob) {
      if (!g || g.isTopic) return '';
      const parts = [];
      const unsyncedHtml = buildUnsyncedPillHtml(g, liveMeta);
      if (unsyncedHtml) parts.push(unsyncedHtml);
      const unsecHtml = buildUnsectionedPillHtml(g, outlineJob);
      if (unsecHtml) parts.push(unsecHtml);
      const clientArchHtml = buildClientArchivedPillHtml(g, liveMeta);
      if (clientArchHtml) parts.push(clientArchHtml);
      if (parts.length > 0) return parts.slice(0, 2).join('');
      const sideChatHtml = buildSideChatPillHtml(g, liveMeta);
      if (sideChatHtml) return sideChatHtml;
      return '';
    }

    function getTaskBatchPendingDialogs(task, groupsOrIndexOpt, opts = {}) {
      const unsyncedIds = [];
      const unsectionedIds = [];
      if (!task) return { unsyncedIds, unsectionedIds };
      const scope = (opts && opts.scope) ? opts.scope : 'active';
      let targetGroups = [];
      if (Array.isArray(groupsOrIndexOpt)) {
        targetGroups = groupsOrIndexOpt;
      } else {
        const resolved = (groupsOrIndexOpt && (groupsOrIndexOpt.activeGroups || groupsOrIndexOpt.archivedGroups))
          ? groupsOrIndexOpt
          : getRenderIndexRes(task);
        const activeG = resolved.activeGroups || [];
        const archG = resolved.archivedGroups || [];
        if (scope === 'archived') targetGroups = archG;
        else if (scope === 'visible') targetGroups = archivedTrayExpanded ? [...activeG, ...archG] : activeG;
        else targetGroups = activeG;
      }
      for (const g of targetGroups) {
        if (!g || g.isTopic || !g.dialog || !isDialogBatchSelectable(g.dialog)) continue;
        if (scope === 'active' && g.isArchived) continue;
        if (scope === 'archived' && !g.isArchived) continue;
        const gLiveMeta = (g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null;
        if (getGroupUnsyncedCount(g, gLiveMeta) > 0) {
          unsyncedIds.push(g.key);
        }
        if (isUnsectionedGroup(g, gLiveMeta)) {
          unsectionedIds.push(g.key);
        }
      }
      return { unsyncedIds, unsectionedIds };
    }

    function getPendingSessionGroupKeys(task, indexRes) {
      const resolved = indexRes || getRenderIndexRes(task);
      const activeSessions = (resolved.activeGroups || []).filter(g => g && !g.isTopic);
      const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, resolved, { scope: 'active' });
      const clientArchivedKeys = getClientArchivedGroupKeys(task);
      const pendingSet = new Set([...unsyncedIds, ...unsectionedIds, ...clientArchivedKeys]);
      for (const g of activeSessions) {
        const job = outlineJobsByDialogId[g.key];
        if (job && (job.status === 'ready' || job.status === 'awaiting_paste' || job.status === 'error')) {
          pendingSet.add(g.key);
        }
      }
      return Array.from(pendingSet);
    }

    function getReadyOutlineDialogIds(task) {
      if (!task || !Array.isArray(task.dialogs)) return [];
      const out = [];
      for (const d of task.dialogs) {
        if (!d || resolveGroupKind(d) === 'topic') continue;
        const job = outlineJobsByDialogId[d.id];
        if (job && (job.status === 'ready' || job.status === 'awaiting_paste')) {
          out.push(d.id);
        }
      }
      return out;
    }

    function buildSessionTriageBandInfo(task, indexRes) {
      if (!task || workbenchMode !== 'sessions' || batchSelectMode) {
        return { sig: 'hidden', html: '' };
      }
      const resolved = indexRes || getRenderIndexRes(task);
      const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, resolved, { scope: 'active' });
      const clientArchivedKeys = getClientArchivedGroupKeys(task);
      const readyOutlineIds = getReadyOutlineDialogIds(task);
      const newCount = Math.max(0, Number(unimportedNewSessionCount) || 0);
      const activeSessionCount = (resolved.activeGroups || []).filter(g => g && !g.isTopic).length;
      const sig = [
        'S',
        newCount,
        hasBoundAgyProject ? 1 : 0,
        unsyncedIds.length,
        unsectionedIds.length,
        readyOutlineIds.length,
        clientArchivedKeys.length,
        activeSessionCount
      ].join('|');

      const hasPendingActions = newCount > 0 || unsyncedIds.length > 0 || unsectionedIds.length > 0 || readyOutlineIds.length > 0 || clientArchivedKeys.length > 0;

      const icoImport = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5"/><path d="M5 7l3 3 3-3"/><path d="M3 11.5v1.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1.5"/></svg>';
      const icoSync = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v7"/><path d="M5.2 7.5L8 10.3l2.8-2.8"/><path d="M3.5 13h9"/></svg>';
      const icoSpark = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2l1.2 3.6 3.6 1.2-3.6 1.2L8 11.8 6.8 8.2 3.2 7l3.6-1.2L8 2.2z"/></svg>';
      const icoArch = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="3" rx="0.8"/><path d="M3.4 6v6.2a1 1 0 0 0 1 1h7.2a1 1 0 0 0 1-1V6"/><path d="M6.5 9.2h3"/></svg>';

      if (!hasPendingActions) {
        const quietLabel = activeSessionCount === 0
          ? '当前主题暂无 Session · 点击右侧导入本机对话'
          : '当前主题对话均已导入并整理完毕，无需处理项';
        return {
          sig,
          html: '<div class="triage-quiet-strip">' +
            '<span class="triage-quiet-left"><span class="triage-zero-dot" aria-hidden="true"></span><span>' + escapeHtml(quietLabel) + '</span></span>' +
            '<button type="button" class="triage-chip is-outlined" data-action="import-agy-sessions" title="从本机 Antigravity 挑选历史 Session 导入当前主题">' + icoImport + ' 导入 Session</button>' +
          '</div>'
        };
      }

      const actions = [];
      const summaryParts = [];
      if (newCount > 0) {
        summaryParts.push(newCount + ' 个新对话可导入');
        actions.push({
          action: 'import-agy-sessions',
          icon: icoImport,
          primaryLabel: '去导入新对话 (' + newCount + ')',
          secondaryLabel: '导入新对话 ' + newCount,
          menuLabel: '导入新对话 (' + newCount + ')',
          cls: '',
          title: '发现 ' + newCount + ' 个当前绑定项目下尚未导入的新活跃 Session，点击挑选导入'
        });
      }
      if (readyOutlineIds.length > 0) {
        summaryParts.push(readyOutlineIds.length + ' 个方案待预览');
        actions.push({
          action: 'open-first-ready-outline',
          icon: icoSpark,
          primaryLabel: '查看方案 ' + readyOutlineIds.length,
          secondaryLabel: '待预览 ' + readyOutlineIds.length,
          menuLabel: '查看待预览方案 (' + readyOutlineIds.length + ')',
          cls: 'is-ready',
          title: '查看并应用已暂存的 Session 整理方案（支持一键全部应用）'
        });
      }
      if (unsyncedIds.length > 0) {
        summaryParts.push(unsyncedIds.length + ' 条待补录');
        actions.push({
          action: 'one-click-sync-unsynced',
          icon: icoSync,
          primaryLabel: '一键补录 ' + unsyncedIds.length,
          secondaryLabel: '一键补录 ' + unsyncedIds.length,
          menuLabel: '一键补录全部 (' + unsyncedIds.length + ')',
          cls: '',
          title: '立即一键补录全部 ' + unsyncedIds.length + ' 个待补录对话缺失的提问与附件（不弹确认框）'
        });
      }
      if (unsectionedIds.length > 0) {
        summaryParts.push(unsectionedIds.length + ' 条未整理');
        actions.push({
          action: 'one-click-organize-unsectioned',
          icon: icoSpark,
          primaryLabel: '一键整理 (' + unsectionedIds.length + ')',
          secondaryLabel: '一键整理 (' + unsectionedIds.length + ')',
          menuLabel: '一键 Session 整理 (' + unsectionedIds.length + ')',
          cls: 'is-amber',
          title: '一键对全部 ' + unsectionedIds.length + ' 个未整理活跃对话发起后台 Session 整理'
        });
      }
      if (clientArchivedKeys.length > 0) {
        summaryParts.push(clientArchivedKeys.length + ' 条原工具已归档');
        actions.push({
          action: 'archive-client-archived',
          icon: icoArch,
          primaryLabel: '原工具已归档 ' + clientArchivedKeys.length + ' · 归档',
          secondaryLabel: '原工具已归档 ' + clientArchivedKeys.length,
          menuLabel: '整理并归档原工具已归档 (' + clientArchivedKeys.length + ')',
          cls: '',
          title: '把 ' + clientArchivedKeys.length + ' 个原工具已归档的对话完成整理并归档收起'
        });
      }

      const pendingSessionCnt = getPendingSessionGroupKeys(task, resolved).length;
      const triageTitleHtml = (newCount > 0 && pendingSessionCnt > 0)
        ? ('发现 <span class="triage-num">' + newCount + '</span> 个新对话 · <span class="triage-num">' + pendingSessionCnt + '</span> 条待收尾')
        : (newCount > 0
          ? ('发现 <span class="triage-num">' + newCount + '</span> 个新对话可导入')
          : ('有 <span class="triage-num">' + pendingSessionCnt + '</span> 条待收尾'));
      const summaryDetailParts = summaryParts.filter(p => !(newCount > 0 && p.includes('新对话')));
      const primaryAct = actions[0];
      const inlineSecondaryHtml = (actions.length === 2)
        ? '<button type="button" class="triage-chip ' + actions[1].cls + '" data-action="' + actions[1].action + '" title="' + escapeHtml(actions[1].title) + '">' + actions[1].icon + ' ' + escapeHtml(actions[1].secondaryLabel) + '</button>'
        : '';
      const directImportHtml = newCount === 0
        ? '<button type="button" class="triage-chip is-outlined" data-action="import-agy-sessions" title="从本机 Antigravity 挑选历史 Session 导入当前主题">' + icoImport + ' 导入新对话</button>'
        : '';

      const icoChevDown = '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
      const breakdownHtml = actions.length >= 3
        ? '<div class="triage-menu-wrap">' +
            '<button type="button" class="triage-chip is-outlined triage-breakdown-btn" data-action="toggle-triage-menu" aria-expanded="false" title="查看并逐项处理待收尾事项">处理待收尾 ' + icoChevDown + '</button>' +
            '<div class="triage-breakdown-menu hidden" id="triage-breakdown-menu" role="menu">' +
              actions.map(item =>
                '<button type="button" class="triage-menu-item ' + item.cls + '" role="menuitem" data-action="' + item.action + '" title="' + escapeHtml(item.title) + '">' +
                  '<span class="triage-menu-item-left">' + item.icon + '<span>' + escapeHtml(item.menuLabel) + '</span></span>' +
                '</button>'
              ).join('') +
            '</div>' +
          '</div>'
        : '';

      return {
        sig,
        html: '<div class="triage-band is-smart-strip">' +
          '<div class="triage-smart-left">' +
            '<span class="triage-smart-dot" aria-hidden="true"></span>' +
            '<span class="triage-smart-title">' + triageTitleHtml + '</span>' +
            (summaryDetailParts.length > 0 ? '<span class="triage-smart-summary" title="' + escapeHtml(summaryDetailParts.join(' · ')) + '">' + escapeHtml(summaryDetailParts.join(' · ')) + '</span>' : '') +
          '</div>' +
          '<div class="triage-smart-right">' +
            '<button type="button" class="triage-cta-primary" data-action="' + primaryAct.action + '" title="' + escapeHtml(primaryAct.title) + '">' + primaryAct.icon + ' ' + escapeHtml(primaryAct.primaryLabel) + '</button>' +
            inlineSecondaryHtml +
            breakdownHtml +
            directImportHtml +
          '</div>' +
        '</div>'
      };
    }

    function buildBoardFilterCounts(task, indexRes) {
      const resolved = indexRes || getRenderIndexRes(task);
      const activeSessions = (resolved.activeGroups || []).filter(g => g && !g.isTopic);
      const archivedSessions = (resolved.archivedGroups || []).filter(g => g && !g.isTopic);
      const pendingKeys = getPendingSessionGroupKeys(task, resolved);
      return {
        activeCount: activeSessions.length,
        pendingCount: pendingKeys.length,
        archivedCount: archivedSessions.length
      };
    }

    function buildSessionsDividerMetaActions(task, activeGroups) {
      const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, activeGroups);
      const hasAnySession = Array.isArray(activeGroups) && activeGroups.some(g => g && !g.isTopic);
      const sig = (batchSelectMode ? 'B' : 'N') + '|h:' + (hasAnySession ? '1' : '0') + '|u:' + unsyncedIds.join(',') + '|s:' + unsectionedIds.join(',');
      if (batchSelectMode) {
        return { sig, html: '' };
      }
      const chips = [];
      if (unsyncedIds.length > 0) {
        chips.push('<button type="button" class="sessions-meta-chip is-unsynced" data-action="one-click-sync-unsynced" title="' + escapeHtml('立即一键补录全部 ' + unsyncedIds.length + ' 个待补录对话缺失的提问与附件（不弹确认框）') + '">一键补录 ' + unsyncedIds.length + '</button>');
      }
      if (unsectionedIds.length > 0) {
        chips.push('<button type="button" class="sessions-meta-chip is-unsectioned" data-action="quick-batch-unsectioned" title="' + escapeHtml('进入批量多选并自动勾中全部未整理的 ' + unsectionedIds.length + ' 个对话') + '">选未整理 ' + unsectionedIds.length + '</button>');
      }
      if (hasAnySession) {
        chips.push('<button type="button" class="sessions-meta-chip is-ghost" data-action="enter-batch-select" title="进入批量多选模式，自由勾选多个对话进行补录、Session 整理或一键归档">多选</button>');
      }
      chips.push('<button type="button" class="sessions-meta-chip is-ghost" data-action="add-new-dialog" title="手动新建空白 Session 对话（日常推荐直接用顶部「导入 Session」）">＋ 新对话</button>');
      return { sig, html: chips.join('') };
    }

    function formatContextTokensShortClient(tokens) {
      const safe = typeof tokens === 'number' && isFinite(tokens) && tokens > 0 ? tokens : 0;
      return Math.round(safe / 1000) + 'K';
    }

    function getGroupContextLoad(g, liveMeta) {
      if (!g || g.isTopic || !liveMeta || !liveMeta.found) return null;
      const tokens = typeof liveMeta.contextTokens === 'number' && liveMeta.contextTokens > 0 ? liveMeta.contextTokens : 0;
      const steps = typeof liveMeta.backendStepCount === 'number' && liveMeta.backendStepCount > 0 ? liveMeta.backendStepCount : 0;
      const level = liveMeta.contextLoadLevel;
      if (!tokens && level !== 'warm' && level !== 'heavy') return null;
      return {
        tokens,
        steps,
        level: level || 'light',
        short: tokens > 0 ? formatContextTokensShortClient(tokens) : ''
      };
    }

    function buildRoundsBadgeText(g, load) {
      if (load) {
        const levelLabel = load.level === 'heavy' ? '过重' : (load.level === 'warm' ? '偏重' : '');
        if (load.tokens > 0) {
          return load.short;
        }
        if (load.level === 'warm' || load.level === 'heavy') {
          return (load.steps > 0 ? ('累计 ' + load.steps + ' 步 · ') : '') + levelLabel;
        }
      }
      return g.totalCount + ' 轮';
    }

    function buildRoundsTipText(g, doneCount, liveMeta) {
      const base = (!g.isTopic && doneCount > 0 && doneCount < g.totalCount)
        ? ('共 ' + g.totalCount + ' 轮（已完成 ' + doneCount + ' 轮）')
        : ('共 ' + g.totalCount + ' 轮对话');
      const load = getGroupContextLoad(g, liveMeta);
      if (!load) return base;
      const detailParts = [base];
      if (load.tokens > 0) detailParts.push('当前约 ' + load.short);
      if (load.steps > 0) detailParts.push('累计 ' + load.steps + ' 步');
      let tip = detailParts.join('，');
      if (load.level === 'heavy') {
        tip += '，已经很重：继续聊易变慢、更费额度且容易串味。新需求建议改用新对话；必须接着改当前功能建议先瘦身再聊。';
      } else if (load.level === 'warm') {
        tip += '，已偏重：接着改刚才的界面或功能可直接聊；要换新需求建议改用新对话，更省额度。';
      } else {
        tip += '，目前还算清爽。';
      }
      return tip;
    }

    function buildGroupHoverTipText(g) {
      if (!g) return '';
      if (g.isTopic) {
        return '待办分组（' + (g.totalCount || 0) + ' 条）';
      }
      const liveMeta = (g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null;
      const unsectioned = isUnsectionedGroup(g);
      if (liveMeta && liveMeta.found) {
        const statusParts = [];
        if (liveMeta.lastActiveAtMs) {
          const ageText = formatSidebarActiveAge(liveMeta.lastActiveAtMs);
          if (ageText) statusParts.push(ageText);
        }
        if (liveMeta.clientRunState === 'running') {
          statusParts.push('● 客户端运行中');
        }
        if (liveMeta.clientArchived === true) {
          statusParts.push('📦 客户端已归档');
        }
        if (liveMeta.isSideChat === true) {
          statusParts.push('侧边对话（非独立对话）');
        }
        if (typeof liveMeta.unsyncedPromptCount === 'number') {
          statusParts.push(
            liveMeta.unsyncedPromptCount > 0
              ? ('有 ' + liveMeta.unsyncedPromptCount + ' 轮新指令未补录')
              : '已同步最新'
          );
        }
        const contextLoad = getGroupContextLoad(g, liveMeta);
        if (contextLoad) {
          const levelText = contextLoad.level === 'heavy'
            ? '（已过重）'
            : (contextLoad.level === 'warm' ? '（偏重）' : '');
          statusParts.push('上下文约 ' + contextLoad.short + levelText);
          if (contextLoad.steps > 0) {
            statusParts.push('后台 ' + contextLoad.steps + ' 步');
          }
        }
        if (unsectioned) {
          statusParts.push(wasSessionPreviouslyOrganized(g && g.dialog) ? '有新增待重新整理' : '尚未整理');
        }
        const lines = [];
        if (liveMeta.sessionName) {
          lines.push((g.aiTool ? (g.aiTool + '：') : '原名：') + liveMeta.sessionName);
        }
        if (statusParts.length > 0) {
          lines.push(statusParts.join(' · '));
        }
        if (lines.length > 0) return lines.join('\\n');
      }
      const sidShort = g.sid ? ('#' + g.sid.slice(0, 6)) : '未绑 ID';
      const unsecSuffix = unsectioned ? (wasSessionPreviouslyOrganized(g && g.dialog) ? ' · 有新增待重新整理' : ' · 尚未整理') : '';
      return (g.aiTool ? (g.aiTool + ' · ') : '') + sidShort + unsecSuffix;
    }

    function scheduleSidebarLiveMetaRequest(delayMs = 60) {
      if (sidebarLiveMetaTimer) clearTimeout(sidebarLiveMetaTimer);
      sidebarLiveMetaTimer = setTimeout(() => {
        sidebarLiveMetaTimer = null;
        const task = getActiveTask();
        if (!task) return;
        sidebarLiveMetaLastReqAt = Date.now();
        if (window.__acpPerfCounters) {
          window.__acpPerfCounters.liveMetaReqCount += 1;
        }
        vscode.postMessage({ type: 'requestSidebarLiveMeta', taskId: task.id });
      }, delayMs);
    }

    function requestLocalSessionsForGroup(groupKey) {
      const task = getActiveTask();
      if (!task || !groupKey) return;
      recentLocalSessions = [];
      recentLocalSessionsGroupKey = groupKey;
      recentLocalSessionsLoading = true;
      recentLocalSessionsHasBoundProject = false;
      recentLocalSessionBoundProjectNames = [];
      vscode.postMessage({ type: 'listRecentLocalSessions', taskId: task.id, groupKey });
    }

    function getBoundLocalSessionsMap(groupKey) {
      const task = getActiveTask();
      const map = new Map();
      let currentSid = '';
      if (!task) return { map, currentSid };
      const allTasks = (state && Array.isArray(state.tasks) && state.tasks.length > 0) ? state.tasks : [task];
      const orderedTasks = [
        task,
        ...allTasks.filter(t => t && t.id !== task.id && !t.archived),
        ...allTasks.filter(t => t && t.id !== task.id && Boolean(t.archived))
      ];
      orderedTasks.forEach(t => {
        if (!t) return;
        const isCurrentTask = t.id === task.id;
        (t.dialogs || []).forEach(d => {
          const sid = (d && d.sessionId ? String(d.sessionId) : '').trim().toLowerCase();
          if (!sid) return;
          if (isCurrentTask && d.id === groupKey) {
            currentSid = sid;
            return;
          }
          if (resolveGroupKind(d) !== 'topic' && !map.has(sid)) {
            map.set(sid, {
              dialogId: d.id,
              taskId: t.id,
              taskTitle: (t.title || '').trim() || '未命名主题',
              taskArchived: Boolean(t.archived),
              isCurrentTask,
              label: getDialogDisplayLabel(d),
              archived: Boolean(d.archived)
            });
          }
        });
      });
      return { map, currentSid };
    }

    function getLocalPickerScopedSessions() {
      // 探测入口已统一收敛到 Antigravity 项目绑定，不再按 Claude/Codex 工具混筛。
      return { toolKey: 'antigravity', scoped: recentLocalSessions };
    }

    function buildLocalSessionPickerInnerHtml(groupKey) {
      if (recentLocalSessionsLoading && recentLocalSessionsGroupKey === groupKey) {
        return '<div class="session-local-picker-head"><span>🔍 正在扫描已绑定项目的对话…</span></div>';
      }
      if (!recentLocalSessionsHasBoundProject) {
        return '<div class="session-local-picker-head"><span>🔗 未绑定 Antigravity 项目</span></div>' +
          '<div id="local-session-list" class="session-local-list" data-group-key="' + escapeHtml(groupKey) + '">' +
          '<div class="session-local-empty">先绑定 Antigravity 项目，即可列出该项目未收录的对话；也可直接粘贴对话编号</div></div>';
      }
      const { scoped } = getLocalPickerScopedSessions();
      const { map: boundMap } = getBoundLocalSessionsMap(groupKey);
      const unrecorded = scoped.filter(s => {
        const sidKey = (s && s.sessionId ? String(s.sessionId) : '').trim().toLowerCase();
        return !sidKey || !boundMap.has(sidKey);
      });
      const boundNames = recentLocalSessionBoundProjectNames
        .map(n => String(n || '').trim())
        .filter(Boolean)
        .join('、');
      const scopeLabel = boundNames ? ('「' + boundNames + '」') : '已绑定项目';
      if (scoped.length === 0) {
        return '<div class="session-local-picker-head"><span>' +
          escapeHtml('📂 ' + scopeLabel + ' · 未收录对话 (0)') +
          '</span></div>' +
          '<div id="local-session-list" class="session-local-list" data-group-key="' + escapeHtml(groupKey) + '">' +
          '<div class="session-local-empty">当前绑定项目暂无未收录的新对话（可直接粘贴对话编号）</div></div>';
      }
      const headTitle = '📂 ' + scopeLabel + ' 未收录对话 (' + unrecorded.length + ') · 点击即可关联';
      return '<div class="session-local-picker-head"><span>' + escapeHtml(headTitle) + '</span></div>' +
        '<div id="local-session-list" class="session-local-list" data-group-key="' + escapeHtml(groupKey) + '">' +
        renderLocalSessionListBodyHtml(groupKey) +
        '</div>';
    }

    function refreshLocalSessionPicker() {
      const pickerEl = document.getElementById('local-session-picker');
      if (!pickerEl || !editingGroupKey) return;
      pickerEl.innerHTML = buildLocalSessionPickerInnerHtml(editingGroupKey);
    }

    function renderLocalSessionListBodyHtml(groupKey) {
      const { map: boundMap, currentSid } = getBoundLocalSessionsMap(groupKey);
      const { scoped } = getLocalPickerScopedSessions();
      const listToRender = scoped.filter(s => {
        const sidKey = (s && s.sessionId ? String(s.sessionId) : '').trim().toLowerCase();
        return !sidKey || !boundMap.has(sidKey);
      });
      if (listToRender.length === 0) {
        const hasHiddenBound = scoped.length > listToRender.length;
        return '<div class="session-local-empty">' + (
          hasHiddenBound
            ? '当前绑定项目的最近对话均已收录（可直接粘贴其他对话编号）'
            : '当前绑定项目暂无未收录的新对话（可直接粘贴对话编号）'
        ) + '</div>';
      }
      return listToRender.map(s => {
        const sidKey = (s && s.sessionId ? String(s.sessionId) : '').trim().toLowerCase();
        const boundInfo = sidKey ? boundMap.get(sidKey) : null;
        const isCurrent = Boolean(currentSid && sidKey === currentSid);
        const sidShort = s.sessionId ? ('#' + s.sessionId.slice(0, 6)) : '';
        const hasName = Boolean(s.sessionName && String(s.sessionName).trim());
        const showSubPreview = Boolean(hasName && s.titlePreview && String(s.titlePreview).trim() !== String(s.sessionName).trim());
        const roundCount = typeof s.roundCount === 'number' && Number.isFinite(s.roundCount) && s.roundCount > 0
          ? Math.floor(s.roundCount)
          : 0;
        const isRunning = s.clientRunState === 'running';
        const tipParts = [];
        if (boundInfo) {
          const archText = (boundInfo.archived || boundInfo.taskArchived) ? '（已归档）' : '';
          tipParts.push(
            boundInfo.isCurrentTask
              ? ('本主题已收录于：' + boundInfo.label + archText)
              : ('已在「' + boundInfo.taskTitle + '」收录于：' + boundInfo.label + archText)
          );
        } else if (isCurrent) tipParts.push('当前分组已绑定此对话');
        if (isRunning) tipParts.push('运行中');
        if (roundCount > 0) tipParts.push(roundCount + ' 轮');
        if (hasName) tipParts.push('Session：' + s.sessionName);
        if (s.sessionId) tipParts.push('ID：' + s.sessionId);
        if (s.cwd) tipParts.push('文件夹：' + s.cwd);
        if (s.titlePreview && s.titlePreview !== s.sessionName) tipParts.push('首句：' + s.titlePreview);
        const boundBadgeHtml = boundInfo
          ? (boundInfo.isCurrentTask
              ? ('<span class="session-local-bound-tag">✓ 已收录 · ' + escapeHtml(boundInfo.label) + (boundInfo.archived ? ' (已归档)' : '') + '</span>')
              : ('<span class="session-local-bound-tag">✓ 已在「' + escapeHtml(boundInfo.taskTitle) + '」' + ((boundInfo.archived || boundInfo.taskArchived) ? ' (已归档)' : '') + '</span>'))
          : (isCurrent ? '<span class="session-local-bound-tag">✓ 当前已绑</span>' : '');
        const ageText = formatLocalSessionAgeClient(s.updatedAtMs);
        const metaHtml = [
          isRunning ? '<span class="session-local-run-state">● 运行中</span>' : '',
          roundCount > 0 ? '<span class="session-local-round">' + roundCount + ' 轮</span>' : '',
          boundBadgeHtml || (ageText ? '<span class="session-local-age">' + escapeHtml(ageText) + '</span>' : '')
        ].filter(Boolean).join('');
        return \`
          <button
            type="button"
            class="session-local-item\${boundInfo ? ' is-already-bound' : ''}"
            data-action="pick-local-session"
            data-group-key="\${escapeHtml(groupKey)}"
            data-sid="\${escapeHtml(s.sessionId)}"
            data-ai-tool="\${escapeHtml(s.aiTool)}"
            data-log-path="\${escapeHtml(s.logFilePath || '')}"
            \${boundInfo ? 'disabled aria-disabled="true"' : ''}
            title="\${escapeHtml(tipParts.join(' · '))}"
          >
            <div class="session-local-item-top">
              <span class="session-local-item-tool">\${escapeHtml(s.aiTool || '本地对话')}\${sidShort ? (' · <span class="session-local-item-sid">' + escapeHtml(sidShort) + '</span>') : ''}</span>
              <span class="session-local-item-meta">\${metaHtml}</span>
            </div>
            \${hasName
              ? \`<div class="session-local-item-name">\${escapeHtml(s.sessionName)}</div>\${showSubPreview ? \`<div class="session-local-item-sub">首句：\${escapeHtml(s.titlePreview)}</div>\` : ''}\`
              : \`<div class="session-local-item-preview">\${escapeHtml(s.titlePreview)}</div>\`}
          </button>
        \`;
      }).join('');
    }

    function openGroupInlineEdit(groupKey, focusTargetId, mode) {
      if (!groupKey) return;
      closeContextMenu();
      editingSectionTarget = null;
      editingGroupKey = groupKey;
      editingGroupMode = mode || (focusTargetId === 'group-sid-input' ? 'sid' : 'title');
      if (editingGroupMode === 'setup' || editingGroupMode === 'sid') {
        requestLocalSessionsForGroup(groupKey);
      }
      render();
      const primary = focusTargetId ? document.getElementById(focusTargetId) : null;
      const inp = primary || document.getElementById('group-title-input') || document.getElementById('group-sid-input');
      if (inp) {
        inp.focus();
        inp.select();
      }
    }

    function openSectionInlineRename(groupKey, sectionId) {
      if (!groupKey || !sectionId) return;
      closeContextMenu();
      editingGroupKey = null;
      editingSectionTarget = { groupKey, sectionId };
      render();
      requestAnimationFrame(() => {
        const inp = document.getElementById('section-title-input');
        if (inp) { inp.focus(); inp.select(); }
      });
    }

    function commitSectionTitleEdit(groupKey, sectionId, rawTitle) {
      const task = getActiveTask();
      if (task && groupKey && sectionId) {
        renameSectionClient(task, groupKey, sectionId, rawTitle);
      }
      editingSectionTarget = null;
      persist();
      flushPendingWorkbenchModeRender();
    }

    function openNodeInlineRename(nodeId) {
      if (!nodeId) return;
      closeContextMenu();
      editingSectionTarget = null;
      editingTitleNodeId = nodeId;
      render();
      requestAnimationFrame(() => {
        const inp = document.getElementById('row-title-inline-input');
        if (inp) { inp.focus(); inp.select(); }
      });
    }

    function guardTopLevelTodoAddClient(task, opts = {}) {
      if (!task) return false;
      const quota = getTopLevelTodoLimitStatusClient(task, state, opts.delta !== undefined ? opts.delta : 1);
      if (!quota.wouldExceed) return false;
      if (opts.toastOnly) {
        showToast('⛔ 草稿箱已有 ' + quota.count + ' 条草稿（上限 ' + quota.limit + '）：建议先清理或归档再新建（也可在软件设置中调整上限或关闭提醒）');
        return true;
      }
      vscode.postMessage({
        type: 'promptTopLevelTodoLimit',
        taskId: task.id,
        intentLabel: opts.intentLabel || '准备新建草稿',
        ...(opts.dialogId ? { dialogId: opts.dialogId } : {}),
        canAttachAsChild: opts.canAttachAsChild !== false,
        openEditor: opts.openEditor !== false
      });
      return true;
    }

    function addStepToDialog(task, gKey, targetSectionId) {
      if (!task) return;
      ensureFlatNodes(task);
      ensureTaskDialogsClient(task);
      const { groupMap } = indexSessionGroups(task);
      const g = gKey ? groupMap.get(gKey) : null;
      const gEntries = g ? (g.allEntries || g.entries || []) : [];
      const isTopic = Boolean(g && g.isTopic);
      if (isTopic && guardTopLevelTodoAddClient(task, {
        intentLabel: '准备在「' + getDialogDisplayLabel(g.dialog) + '」新增待办',
        dialogId: g.id
      })) {
        return;
      }
      if (!isTopic && g && g.dialog) {
        snapshotLegacySectionedBaseline(task, g.dialog);
      }
      const dlgSections = (!isTopic && g && g.dialog && Array.isArray(g.dialog.sections)) ? g.dialog.sections : [];
      const resolvedSecId = (!isTopic && dlgSections.length > 0 && targetSectionId && dlgSections.some(s => s.id === targetSectionId))
        ? targetSectionId
        : '';
      const newNode = createClientNode({
        title: '',
        growthKind: (!isTopic && gEntries.length > 0) ? 'bundle' : 'main',
        status: 'draft',
        dialogId: g ? g.id : (task.dialogs[0] && task.dialogs[0].id) || '',
        ...(resolvedSecId ? { sectionId: resolvedSecId } : {}),
        dialogMode: g && g.isNewDialog ? 'new' : 'inherit',
        sessionId: isTopic ? '' : ((g && g.sid) || '')
      });
      if (resolvedSecId && g && g.dialog && Array.isArray(g.dialog.sections)) {
        const secObj = g.dialog.sections.find(s => s.id === resolvedSecId);
        if (secObj && secObj.collapsed) delete secObj.collapsed;
        const secEntries = gEntries.filter(e => e.node.sectionId === resolvedSecId);
        if (secEntries.length > 0) {
          const idx = task.nodes.findIndex(n => n.id === secEntries[secEntries.length - 1].node.id);
          if (idx !== -1) task.nodes.splice(idx + 1, 0, newNode);
          else task.nodes.push(newNode);
        } else {
          const targetSecIdx = g.dialog.sections.findIndex(s => s.id === resolvedSecId);
          let inserted = false;
          for (let i = targetSecIdx - 1; i >= 0 && !inserted; i--) {
            const prevSecEntries = gEntries.filter(e => e.node.sectionId === g.dialog.sections[i].id);
            if (prevSecEntries.length > 0) {
              const idx = task.nodes.findIndex(n => n.id === prevSecEntries[prevSecEntries.length - 1].node.id);
              if (idx !== -1) {
                task.nodes.splice(idx + 1, 0, newNode);
                inserted = true;
              }
            }
          }
          if (!inserted) {
            for (let i = targetSecIdx + 1; i < g.dialog.sections.length && !inserted; i++) {
              const nextSecEntries = gEntries.filter(e => e.node.sectionId === g.dialog.sections[i].id);
              if (nextSecEntries.length > 0) {
                const idx = task.nodes.findIndex(n => n.id === nextSecEntries[0].node.id);
                if (idx !== -1) {
                  task.nodes.splice(idx, 0, newNode);
                  inserted = true;
                }
              }
            }
          }
          if (!inserted) {
            const lastId = gEntries.length ? gEntries[gEntries.length - 1].node.id : '';
            const lastIdx = lastId ? task.nodes.findIndex(n => n.id === lastId) : -1;
            if (lastIdx !== -1) task.nodes.splice(lastIdx + 1, 0, newNode);
            else task.nodes.push(newNode);
          }
        }
      } else {
        const lastId = gEntries.length ? gEntries[gEntries.length - 1].node.id : '';
        const lastIdx = lastId ? task.nodes.findIndex(n => n.id === lastId) : -1;
        if (lastIdx !== -1) task.nodes.splice(lastIdx + 1, 0, newNode);
        else task.nodes.push(newNode);
      }
      if (gKey) setGroupExpandedState(gKey, true, task);
      persist(true);
      notifySelection(newNode.id, true);
    }

    function addPlainStepAfterSectionClient(task, gKey, sectionId) {
      if (!task || !gKey || !sectionId) return;
      ensureFlatNodes(task);
      ensureTaskDialogsClient(task);
      const { groupMap } = indexSessionGroups(task);
      const g = groupMap.get(gKey);
      if (!g || g.isTopic) return;
      if (g.dialog) snapshotLegacySectionedBaseline(task, g.dialog);
      const gEntries = g.allEntries || g.entries || [];
      const dlgSections = (g.dialog && Array.isArray(g.dialog.sections)) ? g.dialog.sections : [];
      const newNode = createClientNode({
        title: '',
        growthKind: gEntries.length > 0 ? 'bundle' : 'main',
        status: 'draft',
        dialogId: g.id,
        dialogMode: g.isNewDialog ? 'new' : 'inherit',
        sessionId: g.sid || ''
      });
      const secEntries = gEntries.filter(e => e.node.sectionId === sectionId);
      let anchorId = secEntries.length > 0 ? secEntries[secEntries.length - 1].node.id : '';
      if (!anchorId && dlgSections.length > 0) {
        const secIdx = dlgSections.findIndex(s => s.id === sectionId);
        for (let i = secIdx - 1; i >= 0 && !anchorId; i--) {
          const prevSecEntries = gEntries.filter(e => e.node.sectionId === dlgSections[i].id);
          if (prevSecEntries.length > 0) {
            anchorId = prevSecEntries[prevSecEntries.length - 1].node.id;
          }
        }
      }
      if (anchorId) {
        const idx = task.nodes.findIndex(n => n.id === anchorId);
        if (idx !== -1) task.nodes.splice(idx + 1, 0, newNode);
        else task.nodes.push(newNode);
      } else {
        const lastId = gEntries.length ? gEntries[gEntries.length - 1].node.id : '';
        const lastIdx = lastId ? task.nodes.findIndex(n => n.id === lastId) : -1;
        if (lastIdx !== -1) task.nodes.splice(lastIdx + 1, 0, newNode);
        else task.nodes.push(newNode);
      }
      setGroupExpandedState(gKey, true, task);
      persist(true);
      notifySelection(newNode.id, true);
    }

    function captureSidebarViewStructure(gKey, sectionId) {
      const secKey = sectionId ? (gKey + '::' + sectionId) : '';
      return {
        workbenchMode,
        sessionFilterTab,
        archivedTrayExpanded,
        expandedSession: expandedSessionGroups.has(gKey),
        manualCollapsed: manuallyCollapsedSessionGroups.has(gKey),
        collapsedTopic: collapsedGroups.has(gKey),
        archivedExpanded: expandedArchivedGroups.has(gKey),
        container: expandedEarlierContainers.has(gKey),
        secKey,
        secExpanded: secKey ? expandedEarlierSections.has(secKey) : false,
        secTailCollapsed: secKey ? collapsedTailSections.has(secKey) : false
      };
    }

    function didSidebarViewStructureChange(before, gKey, sectionId) {
      if (!before) return true;
      if (before.workbenchMode !== workbenchMode || before.sessionFilterTab !== sessionFilterTab || before.archivedTrayExpanded !== archivedTrayExpanded) return true;
      if (before.expandedSession !== expandedSessionGroups.has(gKey)) return true;
      if (before.manualCollapsed !== manuallyCollapsedSessionGroups.has(gKey)) return true;
      if (before.collapsedTopic !== collapsedGroups.has(gKey)) return true;
      if (before.archivedExpanded !== expandedArchivedGroups.has(gKey)) return true;
      if (before.container !== expandedEarlierContainers.has(gKey)) return true;
      if (sectionId) {
        const secKey = gKey + '::' + sectionId;
        if (before.secExpanded !== expandedEarlierSections.has(secKey)) return true;
        if (before.secTailCollapsed !== collapsedTailSections.has(secKey)) return true;
      }
      return false;
    }

    function focusNodeInSidebar(task, targetNodeId, opts) {
      if (!task || !targetNodeId) return;
      const silent = Boolean(opts && opts.silent);
      const shouldFlash = !(opts && opts.flash === false);
      ensureFlatNodes(task);
      const node = (task.nodes || []).find(n => n.id === targetNodeId);
      if (!node) {
        if (!silent) showToast('当前主题左栏中未找到该需求条目');
        return;
      }
      const gKey = node.dialogId || '__default__';
      const dlg = (task.dialogs || []).find(d => d.id === gKey);
      const isTopicDlg = Boolean(dlg && resolveGroupKind(dlg) === 'topic') || !dlg;
      if (silent && (workbenchMode === 'drafts') !== isTopicDlg) {
        return;
      }
      const structureBefore = captureSidebarViewStructure(gKey, node.sectionId || '');
      ensureSidebarScopeForTarget(task, dlg, isTopicDlg);
      if (dlg && dlg.archived) {
        archivedTrayExpanded = true;
        expandedArchivedGroups.add(dlg.id);
      } else {
        setGroupExpandedState(gKey, true, task, !silent);
      }

      let mutated = false;
      const nodeMap = new Map((task.nodes || []).map(n => [n.id, n]));
      let cur = node;
      const visited = new Set();
      while (cur && cur.parentId && !visited.has(cur.parentId)) {
        visited.add(cur.parentId);
        const parent = nodeMap.get(cur.parentId);
        if (!parent) break;
        if (parent.collapsed) {
          parent.collapsed = false;
          mutated = true;
        }
        cur = parent;
      }
      if (dlg && Array.isArray(dlg.sections) && node.sectionId) {
        const sec = dlg.sections.find(s => s.id === node.sectionId);
        if (sec && sec.collapsed) {
          delete sec.collapsed;
          mutated = true;
        }
        if (dlg.sections.length > 1) expandedEarlierContainers.add(gKey);
        expandedEarlierSections.add(gKey + '::' + node.sectionId);
        collapsedTailSections.delete(gKey + '::' + node.sectionId);
      }

      selectedNodeId = targetNodeId;
      activeFocusedDialogId = '';
      if (shouldFlash) flashFocusNodeId = targetNodeId;
      if (mutated) persist(true);
      const structureChanged = didSidebarViewStructureChange(structureBefore, gKey, node.sectionId || '');
      let rowEl = (!mutated && !structureChanged)
        ? document.querySelector('.step-row[data-node-id="' + CSS.escape(targetNodeId) + '"]')
        : null;
      if (rowEl) {
        applySelectionInPlace(targetNodeId, { clearDialogFocus: true, flash: shouldFlash });
      } else {
        render();
        rowEl = document.querySelector('.step-row[data-node-id="' + targetNodeId + '"]');
      }
      if (!rowEl) {
        expandedEarlierContainers.add(gKey);
        if (node.sectionId) {
          expandedEarlierSections.add(gKey + '::' + node.sectionId);
          collapsedTailSections.delete(gKey + '::' + node.sectionId);
        }
        render();
        rowEl = document.querySelector('.step-row[data-node-id="' + targetNodeId + '"]');
      }

      requestAnimationFrame(() => {
        const el = document.querySelector('.step-row[data-node-id="' + targetNodeId + '"]');
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: shouldFlash ? 'center' : 'nearest', behavior: 'smooth' });
        }
        if (shouldFlash) {
          setTimeout(() => {
            if (flashFocusNodeId === targetNodeId) {
              flashFocusNodeId = '';
              const curEl = document.querySelector('.step-row[data-node-id="' + targetNodeId + '"]');
              if (curEl) curEl.classList.remove('is-flash-focus');
            }
          }, 1200);
        }
      });
    }

    function focusSessionGroupInSidebar(task, targetDialogId, opts) {
      if (!task || !targetDialogId) return;
      const silent = Boolean(opts && opts.silent);
      const shouldFlash = !(opts && opts.flash === false);
      const keepCollapsed = Boolean(opts && opts.keepCollapsed);
      const dlg = (task.dialogs || []).find(d => d.id === targetDialogId);
      if (!dlg) {
        if (!silent) showToast('原 Session 已不在当前主题中（仍保留历史来源标签）');
        return;
      }
      const isTopicDlg = resolveGroupKind(dlg) === 'topic';
      if (silent && (workbenchMode === 'drafts') !== isTopicDlg) {
        return;
      }
      const structureBefore = captureSidebarViewStructure(dlg.id, '');
      ensureSidebarScopeForTarget(task, dlg, isTopicDlg);
      if (dlg.archived) {
        archivedTrayExpanded = true;
        expandedArchivedGroups.add(dlg.id);
      } else if (!keepCollapsed) {
        setGroupExpandedState(dlg.id, true, task, true);
      }
      let mutated = false;
      if (!keepCollapsed && dlg && Array.isArray(dlg.sections) && dlg.sections.length > 0) {
        mutated = expandDialogSectionsForLocate(dlg);
      }
      activeFocusedDialogId = dlg.id;
      if (shouldFlash) flashFocusGroupKey = dlg.id;
      if (mutated) persist(true);
      const structureChanged = didSidebarViewStructureChange(structureBefore, dlg.id, '');
      const groupEl = (!mutated && !structureChanged)
        ? document.querySelector('.session-group[data-group-key="' + CSS.escape(dlg.id) + '"]')
        : null;
      if (groupEl) {
        applyDialogFocusInPlace(dlg.id, { flash: shouldFlash });
      } else {
        render();
      }
      requestAnimationFrame(() => {
        const el = document.querySelector('.session-group[data-group-key="' + dlg.id + '"]');
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: shouldFlash ? 'center' : 'nearest', behavior: 'smooth' });
        }
        if (shouldFlash) {
          setTimeout(() => {
            if (flashFocusGroupKey === dlg.id) {
              flashFocusGroupKey = '';
              const curEl = document.querySelector('.session-group[data-group-key="' + dlg.id + '"]');
              if (curEl) curEl.classList.remove('is-flash-focus');
            }
          }, 1200);
        }
      });
    }

    function getSidebarFileAttachmentCount(task, node) {
      if (!task || !node) return 0;
      const health = moduleHealthByTaskId[task.id] || null;
      const entries = getPromptContextEntriesClient(task, node, 'prompt', { health });
      return getEffectiveFileAttachmentCountClient(entries);
    }

    function updateSidebarAttachBadgesForTask(task) {
      if (!task) return;
      document.querySelectorAll('.step-row[data-node-id]').forEach(rowEl => {
        const nodeId = rowEl.getAttribute('data-node-id') || '';
        if (!nodeId) return;
        const found = findNodeAndParent(task.nodes, nodeId);
        const node = found ? found.node : null;
        if (!node) return;
        const count = getSidebarFileAttachmentCount(task, node);
        const badgesEl = rowEl.querySelector('.row-badges');
        if (!badgesEl) return;
        let badge = badgesEl.querySelector('.badge-attach');
        if (count > 0) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'mini-badge badge-attach';
            badgesEl.appendChild(badge);
          }
          badge.textContent = '📎' + count;
          badge.setAttribute('title', '已附带 ' + count + ' 个图片/文件附件（复制到终端时自动带出路径）');
        } else if (badge) {
          badge.remove();
        }
        const titleEl = rowEl.querySelector('.row-title');
        if (titleEl) {
          const hasFirstLine = Boolean(extractPromptFirstLine(node.promptText)) || count > 0;
          titleEl.classList.toggle('is-auto-empty', !hasFirstLine);
        }
      });
    }

    function renderStepRowHtml(entry, g) {
      const { node, treeNum, depth, ancestorHasMore, isLastSibling, hasChildren, parentIdInGroup, siblingIndex, isFirstInGroup, groupKey } = entry;
      const meta = STATUS_META[node.status] || STATUS_META.draft;
      const isSelected = selectedNodeId === node.id;

      const visualDepth = Math.min(depth, 4);
      let guidesHtml = '';
      if (visualDepth > 0) {
        const cols = [];
        for (let lvl = 0; lvl < visualDepth; lvl++) {
          if (lvl < visualDepth - 1) {
            cols.push(\`<span class="tg-col \${ancestorHasMore[lvl] ? 'has-line' : ''}"></span>\`);
          } else {
            cols.push(\`<span class="tg-col tg-branch \${isLastSibling ? 'is-last' : 'has-line'}"></span>\`);
          }
        }
        guidesHtml = \`<span class="tree-guides">\${cols.join('')}</span>\`;
      }

      const branchToggleHtml = hasChildren
        ? \`<button class="branch-chev" data-action="toggle-branch" data-node-id="\${node.id}" title="\${node.collapsed ? '展开子需求' : '折叠子需求'}">\${node.collapsed ? '▸' : '▾'}</button>\`
        : '<span class="branch-spacer"></span>';

      const activeTaskForRow = getActiveTask();
      const totalAttCount = getSidebarFileAttachmentCount(activeTaskForRow, node);
      const hasWaitingNotes = !g.isTopic && !!(node.waitingNotes && node.waitingNotes.trim());
      const waitNoteBadge = hasWaitingNotes
        ? '<span class="mini-badge badge-wait-note" title="已记录备注说明（供后期复盘与筛选）">有备注</span>'
        : '';
      const attachBadge = totalAttCount > 0
        ? \`<span class="mini-badge badge-attach" title="已附带 \${totalAttCount} 个图片/文件附件（复制到终端时自动带出路径）">📎\${totalAttCount}</span>\`
        : '';
      const isCtxTarget = !!(ctxMenu && ctxMenu.nodeId === node.id);

      const seqTitle = g.isTopic
        ? ('草稿 #' + treeNum + '：先在草稿箱打磨，准备开工时复制带走')
        : (parentIdInGroup
            ? ('深层追问 #' + treeNum + '：延续上步未完成需求往下追问')
            : (siblingIndex > 0
                ? ('顺序顺延 #' + treeNum + '：同对话共享上下文，基于前步修改后的终版文件与现状发问')
                : ('对话起点 #' + treeNum + '：建立本对话初始上下文与工作文件')));

      const customTitle = (node.title || '').trim();
      const hasFirstLine = Boolean(extractPromptFirstLine(node.promptText)) || totalAttCount > 0;
      const displayTitle = getNodeDisplayTitle(node);
      const isEditingTitle = editingTitleNodeId === node.id;
      const rowTipText = buildNodeHoverTipText(node, g);

      return \`
        <div
          class="step-row \${isSelected ? 'selected' : ''} \${flashFocusNodeId === node.id ? 'is-flash-focus' : ''} \${isCtxTarget ? 'ctx-target' : ''} \${g.isTopic ? 'is-draft-row' : 'is-session-turn-row'}"
          draggable="\${isEditingTitle ? 'false' : 'true'}"
          data-action="select-node"
          data-node-id="\${node.id}"
          data-group-key="\${escapeHtml(groupKey)}"
        >
          \${guidesHtml}
          \${branchToggleHtml}
          <span class="step-seq" title="\${escapeHtml(seqTitle)}">\${escapeHtml(treeNum)}</span>
          \${isEditingTitle
            ? \`<input type="text" class="row-title-input" id="row-title-inline-input" data-node-id="\${node.id}" value="\${escapeHtml(customTitle)}" placeholder="\${escapeHtml(extractPromptFirstLine(node.promptText) || '可选短标题（清空自动取首行）')}" />\`
            : \`<span class="row-title-cluster"><span class="row-title \${(!customTitle && !hasFirstLine) ? 'is-auto-empty' : ''}" data-node-id="\${node.id}" data-hover-tip="\${escapeHtml(rowTipText)}">\${escapeHtml(displayTitle)}</span><span class="row-badges">\${waitNoteBadge}\${attachBadge}</span></span>\`
          }
          <button type="button" class="row-detail-btn" draggable="false" data-action="open-node-detail" data-node-id="\${node.id}" title="查看本轮原话与备注说明">详情 ›</button>
        </div>
      \`;
    }

    function renderSessionGroups(groups, treeMap, options = {}) {
      const isArchivedSection = Boolean(options && options.isArchivedSection);
      const hasArchived = Boolean(options && options.hasArchived);
      if (!groups || groups.length === 0) {
        if (isArchivedSection) return '';
        const { sig: emptyMetaSig, html: emptyMetaHtml } = buildSessionsDividerMetaActions(getActiveTask(), []);
        const emptyDividerHtml = '<div class="sidebar-sessions-divider">' +
          '<span class="sessions-divider-label" title="从 Antigravity 导入的历史 Session，可在此整理脉络与归档">💬 Session</span>' +
          '<span class="sessions-divider-line" aria-hidden="true"></span>' +
          '<span id="sidebar-sessions-meta-actions" class="sessions-meta-actions" data-meta-sig="' + escapeHtml(emptyMetaSig) + '">' + emptyMetaHtml + '</span>' +
        '</div>';
        return (hasArchived
          ? '<div class="add-root-row" data-action="quick-record-todo">活跃分组已收起 · ＋ 写第一条记录（可在下方还原已归档）</div>'
          : '<div class="add-root-row" data-action="quick-record-todo">＋ 写第一条记录</div>') + emptyDividerHtml;
      }

      const activeTaskForRender = getActiveTask();
      const defaultPoolObj = (!isArchivedSection && activeTaskForRender) ? getDefaultTopicInboxClient(activeTaskForRender) : null;
      const defaultPoolId = defaultPoolObj ? defaultPoolObj.id : '';

      const orderedGroups = sortSessionGroupsByRecentActivityClient(groups, sidebarLiveMetaByDialogId);
      const hasTopicAbove = orderedGroups.some(item => item.isTopic);
      let emittedSessionDivider = false;

      const activeTaskObj = activeTaskForRender;
      const todoQuota = activeTaskObj ? getTopLevelTodoLimitStatusClient(activeTaskObj, state, 0) : { limit: 0, count: 0, isAtLimit: false };

      return orderedGroups.map(g => {
        const prefixDividerHtml = '';
        const isCollapsed = isGroupCollapsedState(g, activeTaskForRender, treeMap);
        const isEditing = editingGroupKey === g.key;
        const isGroupCtxTarget = Boolean(ctxMenu && ctxMenu.kind === 'group' && ctxMenu.groupKey === g.key);
        const groupLiveMeta = (g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null;
        const outlineJob = (!g.isTopic && g.key) ? outlineJobsByDialogId[g.key] : null;
        const isClientArch = isClientArchivedGroup(g, groupLiveMeta);
        const clientArchivedPillHtml = buildClientArchivedPillHtml(g, groupLiveMeta) + buildSideChatPillHtml(g, groupLiveMeta);
        const unsyncedPillHtml = buildUnsyncedPillHtml(g, groupLiveMeta);
        const groupClass = (g.isTopic ? 'is-topic' : 'is-main') + (g.isArchived ? ' is-archived' : '') + (isClientArch ? ' is-client-archived' : '');

        let runningCount = 0;
        let reviewingCount = 0;
        let doneCount = 0;
        (g.allEntries || []).forEach(e => {
          if (e.node.status === 'waiting') runningCount += 1;
          else if (e.node.status === 'reviewing') reviewingCount += 1;
          else if (e.node.status === 'done') doneCount += 1;
        });
        const groupStatusPillHtml = '';

        const hasSections = Boolean(!g.isTopic && Array.isArray(g.sections) && g.sections.length > 0);
        let bodyContentHtml = '';

        const sectionHasFocus = (sec, secEntries) => Boolean(
          (editingSectionTarget && editingSectionTarget.groupKey === g.key && editingSectionTarget.sectionId === sec.id) ||
          (ctxMenu && ((ctxMenu.kind === 'section' && ctxMenu.groupKey === g.key && ctxMenu.sectionId === sec.id) || (ctxMenu.nodeId && secEntries.some(e => e.node.id === ctxMenu.nodeId)))) ||
          secEntries.some(e => e.node.id === selectedNodeId || e.node.id === editingTitleNodeId)
        );

        const renderSessionSectionBlockHtml = (sec, secEntries, isTailSection) => {
          const isSecEditing = Boolean(editingSectionTarget && editingSectionTarget.groupKey === g.key && editingSectionTarget.sectionId === sec.id);
          const isSecCtxTarget = Boolean(ctxMenu && ctxMenu.kind === 'section' && ctxMenu.groupKey === g.key && ctxMenu.sectionId === sec.id);
          const secTotal = secEntries.length;
          const secDone = secEntries.filter(item => item.node.status === 'done').length;
          const isAllDone = secTotal > 0 && secDone === secTotal;
          const secKey = g.key + '::' + sec.id;
          const secHasFocus = sectionHasFocus(sec, secEntries);
          if (secHasFocus) {
            expandedEarlierSections.add(secKey);
            collapsedTailSections.delete(secKey);
          }
          const defaultCollapsed = Boolean(sec.collapsed) || !isTailSection;
          const effectiveCollapsed = defaultCollapsed ? !expandedEarlierSections.has(secKey) : collapsedTailSections.has(secKey);
          const secBodyEntries = secEntries.filter(item => !item.hiddenByCollapse);
          const secBodyHtml = effectiveCollapsed
            ? ''
            : '<div class="session-section-body">' + (secBodyEntries.length === 0
              ? '<div class="session-section-empty">空分段 · 可将轮次拖入此分段</div>'
              : secBodyEntries.map(item => renderStepRowHtml(item, g)).join('')) + '</div>';
          const countLabel = secTotal + ' 轮';
          return \`
            <div class="session-section \${isTailSection ? 'is-tail-section' : 'is-older-section'} \${effectiveCollapsed ? 'is-collapsed' : 'is-expanded'}" data-section-id="\${escapeHtml(sec.id)}" data-group-key="\${escapeHtml(g.key)}">
              <div
                class="session-section-head \${isSecCtxTarget ? 'ctx-target' : ''}"
                data-action="toggle-section"
                data-group-key="\${escapeHtml(g.key)}"
                data-section-id="\${escapeHtml(sec.id)}"
                data-drop-group-key="\${escapeHtml(g.key)}"
                data-drop-section-id="\${escapeHtml(sec.id)}"
                title="\${escapeHtml(sec.title + '（共 ' + secTotal + ' 轮） · 单击折叠/展开 · 右键管理分段')}"
              >
                \${isSecEditing ? \`
                  <span class="chev">\${effectiveCollapsed ? '▸' : '▾'}</span>
                  <input
                    type="text"
                    class="session-section-input"
                    id="section-title-input"
                    data-group-key="\${escapeHtml(g.key)}"
                    data-section-id="\${escapeHtml(sec.id)}"
                    value="\${escapeHtml(sec.title)}"
                    placeholder="输入分段名称"
                  />
                \` : \`
                  <div class="session-section-toggle">
                    <span class="chev">\${effectiveCollapsed ? '▸' : '▾'}</span>
                    <span class="session-section-title" data-dbl-section-rename="true" data-group-key="\${escapeHtml(g.key)}" data-section-id="\${escapeHtml(sec.id)}">\${escapeHtml(sec.title)}</span>
                    <span class="sec-rule-line" aria-hidden="true"></span>
                  </div>
                  \${!isArchivedSection ? \`<button class="icon-btn sec-rename-btn" title="重命名此分段" data-action="rename-section" data-group-key="\${escapeHtml(g.key)}" data-section-id="\${escapeHtml(sec.id)}">✎</button>\` : ''}
                  <span class="session-section-count" title="共 \${secTotal} 轮">\${countLabel}</span>
                \`}
              </div>
              \${secBodyHtml}
            </div>
          \`;
        };

        const renderSessionEntriesHtml = (olderEntries) => {
          if (!hasSections) {
            return olderEntries.filter(entry => !entry.hiddenByCollapse).map(entry => renderStepRowHtml(entry, g)).join('');
          }
          const secMetaById = new Map();
          g.sections.forEach((s, idx) => secMetaById.set(s.id, { sec: s, idx }));
          const olderBySec = new Map();
          olderEntries.forEach(entry => {
            const sid = entry.node.sectionId;
            if (!sid || !secMetaById.has(sid)) return;
            if (!olderBySec.has(sid)) olderBySec.set(sid, []);
            olderBySec.get(sid).push(entry);
          });
          const emittedSecIds = new Set();
          let tailSectionId = '';
          for (let ti = olderEntries.length - 1; ti >= 0; ti--) {
            const tsid = olderEntries[ti].node.sectionId;
            if (tsid && secMetaById.has(tsid)) { tailSectionId = tsid; break; }
          }
          const olderSectionList = [];
          g.sections.forEach(sec => {
            if (sec.id === tailSectionId) return;
            const secEntries = olderBySec.get(sec.id) || [];
            if (secEntries.length > 0) olderSectionList.push({ sec, entries: secEntries });
          });
          const olderSectionIds = new Set(olderSectionList.map(item => item.sec.id));
          // 焦点保活：更早分段正在改名/打开右键菜单时容器保持展开；普通选中不锁死容器，避免点「收起」被弹回。
          const olderSectionHasEditState = Boolean(
            (editingSectionTarget && editingSectionTarget.groupKey === g.key && olderSectionIds.has(editingSectionTarget.sectionId)) ||
            (editingTitleNodeId && olderSectionList.some(item => item.entries.some(e => e.node.id === editingTitleNodeId))) ||
            (ctxMenu && (
              (ctxMenu.kind === 'section' && ctxMenu.groupKey === g.key && olderSectionIds.has(ctxMenu.sectionId)) ||
              (ctxMenu.nodeId && olderSectionList.some(item => item.entries.some(e => e.node.id === ctxMenu.nodeId)))
            ))
          );
          olderSectionList.forEach(item => {
            if (sectionHasFocus(item.sec, item.entries)) {
              expandedEarlierSections.add(g.key + '::' + item.sec.id);
              collapsedTailSections.delete(g.key + '::' + item.sec.id);
            }
          });
          const olderContainerOpen = expandedEarlierContainers.has(g.key) || olderSectionHasEditState;
          const olderEntryTotal = olderSectionList.reduce((sum, item) => sum + item.entries.length, 0);
          const olderSummaryHtml = olderSectionList.length > 0
            ? '<button type="button" class="session-older-summary ' + (olderContainerOpen ? 'is-expanded' : 'is-collapsed') + '" data-action="toggle-earlier-sections" data-group-key="' + escapeHtml(g.key) + '" data-older-open="' + (olderContainerOpen ? '1' : '0') + '" data-older-section-ids="' + escapeHtml(olderSectionList.map(item => item.sec.id).join(',')) + '" title="' + escapeHtml(olderContainerOpen ? '点此收起前面所有更早分段' : '更早分段默认收起，点此一次全部展开；也可单独点各分段标题') + '">' +
              '<span class="older-summary-line" aria-hidden="true"></span>' +
              '<span class="older-summary-pill">' +
                '<span class="older-summary-fold" aria-hidden="true"></span>' +
                '<span class="session-older-summary-text">' + (olderContainerOpen ? '收起前面 ' : '前面还有 ') + olderSectionList.length + ' 段 · 共 ' + olderEntryTotal + ' 条</span>' +
                (olderContainerOpen ? '' : '<span class="session-older-summary-action">展开全部</span>') +
              '</span>' +
              '<span class="older-summary-line" aria-hidden="true"></span>' +
            '</button>'
            : '';
          // 展开态把控制条与更早分段收进同一个轻量区间，和下方当前分段明确分层。
          const olderGroupHtml = olderSectionList.length > 0
            ? (olderContainerOpen
              ? '<div class="session-older-group is-expanded">' + olderSummaryHtml +
                olderSectionList.map(item => renderSessionSectionBlockHtml(item.sec, item.entries, item.sec.id === tailSectionId)).join('') +
                '</div>'
              : olderSummaryHtml)
            : '';
          let olderSummaryEmitted = false;
          const chunksHtml = [];
          let pendingPlainEntries = [];
          const emitOlderSummary = () => {
            if (!olderSummaryEmitted && olderGroupHtml) {
              chunksHtml.push(olderGroupHtml);
              olderSummaryEmitted = true;
            }
          };
          // 关闭态把汇总行固定在最上方，更早分段整段不进入 DOM：前面无论几段都只占这一行。
          if (olderSummaryHtml && !olderContainerOpen) emitOlderSummary();
          const flushPlainEntries = () => {
            pendingPlainEntries.forEach(entry => {
              if (!entry.hiddenByCollapse) chunksHtml.push(renderStepRowHtml(entry, g));
            });
            pendingPlainEntries = [];
          };
          const emitSection = (sec) => {
            if (emittedSecIds.has(sec.id)) return;
            emittedSecIds.add(sec.id);
            const secEntries = olderBySec.get(sec.id) || [];
            if (secEntries.length === 0) return;
            if (olderSectionIds.has(sec.id)) {
              emitOlderSummary();
              // 更早分段已随汇总区间整体渲染（展开态），这里不再重复输出。
              return;
            }
            chunksHtml.push(renderSessionSectionBlockHtml(sec, secEntries, sec.id === tailSectionId));
          };
          olderEntries.forEach(entry => {
            const secId = (entry.node.sectionId && secMetaById.has(entry.node.sectionId)) ? entry.node.sectionId : '';
            if (!secId) {
              pendingPlainEntries.push(entry);
              return;
            }
            flushPlainEntries();
            if (!emittedSecIds.has(secId)) {
              const targetMeta = secMetaById.get(secId);
              for (let i = 0; i <= targetMeta.idx; i++) emitSection(g.sections[i]);
            }
          });
          flushPlainEntries();
          g.sections.forEach(sec => {
            if (!emittedSecIds.has(sec.id)) emitSection(sec);
          });
          return chunksHtml.join('');
        };

        if (!g.isTopic) {
          const allEntries = g.allEntries || [];
          const entriesHtml = allEntries.length > 0
            ? renderSessionEntriesHtml(allEntries)
            : '<div class="group-empty-hint">空对话 · 可点下方「查看总览」关联文件并补录历史记录</div>';
          const expandedUnsecTipHtml = (!outlineJob && isUnsectionedGroup(g, groupLiveMeta))
            ? \`<button type="button" class="session-expanded-tip is-unsectioned" data-action="auto-outline-group" data-group-key="\${escapeHtml(g.key)}" title="点击立即进行 Session 整理（重命名标题、短标题与按需分段，不改原指令正文）">\${escapeHtml(buildExpandedUnsectionedTipText(g, groupLiveMeta))}</button>\`
            : '';
          const unsyncedCount = getGroupUnsyncedCount(g, groupLiveMeta);
          const expandedUnsyncTipHtml = unsyncedCount > 0
            ? \`<button type="button" class="session-expanded-tip is-unsynced" data-action="sync-group-prompts" data-group-key="\${escapeHtml(g.key)}" title="点击查看并补录原对话中的新指令"><span class="unsynced-dot" aria-hidden="true"></span>原对话有 \${unsyncedCount} 轮新指令 · 补录</button>\`
            : '';
          const tailHtml = !isArchivedSection
            ? \`<div class="session-tail-dropzone" data-drop-group-key="\${escapeHtml(g.key)}" data-drop-section-id="__tail__">↳ 拖到此处：置于组外末尾（独立需求条）</div>\`
            : '';
          const icoOverview = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 6h5M5.5 9h3.5"/></svg>';
          const icoJump = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 9.5l6-6M8.5 3.5h4v4"/><path d="M11.5 9.5v2.3a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 11.8V5.7a1.2 1.2 0 0 1 1.2-1.2h2.3"/></svg>';
          const icoSpark = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2l1.2 3.5 3.6 1.2-3.6 1.2L8 11.8 6.8 8.1 3.2 6.9l3.6-1.2L8 2.2z"/></svg>';
          const icoArch = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="3" rx="0.9"/><path d="M3.5 6v6.2a1.2 1.2 0 0 0 1.2 1.2h6.6a1.2 1.2 0 0 0 1.2-1.2V6"/><path d="M6.5 9h3"/></svg>';
          const expandedActionsHtml = !batchSelectMode ? \`
            <div class="session-expanded-actions" role="toolbar" aria-label="对话快捷操作">
              <button type="button" class="session-exp-act-btn is-primary-exp" data-action="card-open-overview" data-group-key="\${escapeHtml(g.key)}" title="在右侧打开对话总览（摘要与全部轮次脉络）">\${icoOverview}<span>查看总览</span></button>
              \${g.sid ? \`<button type="button" class="session-exp-act-btn" data-action="card-jump-client" data-group-key="\${escapeHtml(g.key)}" title="\${escapeHtml(getClientJumpTooltipClient(g.aiTool, g.sid))}">\${icoJump}<span>去原工具打开</span></button>\` : ''}
              \${!g.isArchived && (!outlineJob || outlineJob.status === 'error') ? \`<button type="button" class="session-exp-act-btn" data-action="auto-outline-group" data-group-key="\${escapeHtml(g.key)}" title="对本对话进行 Session 整理（主线命名、短标题与分段）">\${icoSpark}<span>\${wasSessionPreviouslyOrganized(g.dialog) ? '重新 Session 整理' : 'Session 整理'}</span></button>\` : ''}
              \${!g.isArchived
                ? \`<button type="button" class="session-exp-act-btn" data-action="card-archive-group" data-group-key="\${escapeHtml(g.key)}" title="归档此对话（未整理将自动先整理再归档）">\${icoArch}<span>归档</span></button>\`
                : \`<button type="button" class="session-exp-act-btn" data-action="card-unarchive-group" data-group-key="\${escapeHtml(g.key)}" title="取消归档并恢复到活跃列表">\${icoArch}<span>取消归档</span></button>\`
              }
            </div>
          \` : '';
          bodyContentHtml = expandedUnsecTipHtml + entriesHtml + expandedUnsyncTipHtml + tailHtml + expandedActionsHtml;
        } else {
          const isDefaultTopicPool = Boolean(defaultPoolId && g.id === defaultPoolId && !isArchivedSection);
          if (isDefaultTopicPool) {
            const emptyPoolHint = '<div class="group-empty-hint">暂无草稿 · 点顶部「＋ 新建草稿」直接记录</div>';
            bodyContentHtml = (g.entries.length === 0 ? emptyPoolHint : '') +
              g.entries.map(entry => renderStepRowHtml(entry, g)).join('');
          } else {
            const emptyHint = '<div class="group-empty-hint">空草稿箱 · 拖入条目或点 ＋ 新建草稿</div>';
            bodyContentHtml = (g.entries.length === 0 ? emptyHint : '') +
              g.entries.map(entry => renderStepRowHtml(entry, g)).join('');
          }
        }

        const groupHasBranches = Boolean(
          (g.allEntries || g.entries || []).some(e => e && e.hasChildren)
        );
        const rowsHtml = isCollapsed ? '' : \`
          <div class="session-rows \${groupHasBranches ? 'has-branch-tree' : ''}" data-drop-group-key="\${escapeHtml(g.key)}">
            \${bodyContentHtml}
          </div>
        \`;

        const sidHint = (!g.isTopic && g.sid) ? (' · SID: #' + g.sid.slice(0, 6)) : '';
        const missingFields = [];
        if (!g.isTopic && !g.sid) missingFields.push('对话编号');
        const missingPillHtml = (!g.isTopic && !g.isArchived && missingFields.length > 0)
          ? \`<button type="button" class="session-missing-pill \${(runningCount > 0 || reviewingCount > 0) ? 'is-urgent' : ''}" data-action="setup-group-meta" data-group-key="\${escapeHtml(g.key)}" title="\${escapeHtml('点击补全对话来源：' + missingFields.join(' · '))}">待关联</button>\`
          : '';
        const batchSelectable = batchSelectMode && !g.isTopic && isDialogBatchSelectable(g.dialog);
        const batchChecked = batchSelectable && batchSelectedDialogIds.has(g.key);
        const batchCbHtml = (batchSelectMode && !g.isTopic)
          ? \`<input type="checkbox" class="session-batch-cb" data-group-key="\${escapeHtml(g.key)}" \${batchChecked ? 'checked' : ''} \${batchSelectable ? '' : 'disabled'} title="\${batchSelectable ? '勾选/取消勾选此对话' : '正在整理或排队中'}" />\`
          : '';
        const outlinePillHtml = !outlineJob ? '' : (
          outlineJob.status === 'running'
            ? \`<span class="session-outline-pill is-running" title="\${escapeHtml(outlineJob.autoArchiveOnComplete ? ('正在后台用 ' + (outlineJob.engineLabel || 'AI') + ' 进行 Session 整理，完成后将自动归档该对话') : ('正在后台用 ' + (outlineJob.engineLabel || 'AI') + ' 进行 Session 整理，完成后结果会自动保留'))}">\${outlineJob.autoArchiveOnComplete ? '⏳ 整理归档中' : '⏳ 整理中'}</span>\`
            : (outlineJob.status === 'queued'
              ? \`<span class="session-outline-pill is-running" title="\${escapeHtml(outlineJob.autoArchiveOnComplete ? ('已在 ' + (outlineJob.engineLabel || 'AI') + ' 精算队列等待 Session 整理，完成后将自动归档该对话') : ('已在 ' + (outlineJob.engineLabel || 'AI') + ' 精算队列等待空位（最多 2 路并发），轮到即自动处理'))}">\${outlineJob.autoArchiveOnComplete ? '⏳ 排队归档' : '⏳ 排队中'}</span>\`
              : (outlineJob.status === 'awaiting_paste'
                ? \`<button type="button" class="session-outline-pill is-awaiting \${outlineJob.clipboardReadyHint ? 'is-clip-ready' : ''}" data-action="open-saved-outline" data-group-key="\${escapeHtml(g.key)}" title="\${escapeHtml(outlineJob.clipboardReadyHint ? '剪贴板已检测到外部 AI 回复，点击直接解析预览' : '已外送指令，复制外部 AI 回复后点击读取剪贴板解析')}">\${outlineJob.clipboardReadyHint ? '📥 读新回复' : '📥 待贴回'}</button>\`
                : (outlineJob.status === 'ready'
                  ? \`<button type="button" class="session-outline-pill is-ready" data-action="open-saved-outline" data-group-key="\${escapeHtml(g.key)}" title="\${escapeHtml('Session 整理方案已保存（不会丢失），点击预览并应用')}">✨ 待预览</button>\`
                  : \`<button type="button" class="session-outline-pill is-error" data-action="retry-auto-outline" data-group-key="\${escapeHtml(g.key)}" title="\${escapeHtml((outlineJob.autoArchiveOnComplete ? 'Session 整理失败，暂未归档（点击重试并归档）：' : '上次 Session 整理失败（点击重试）：') + (outlineJob.errorMessage || ''))}">\${outlineJob.autoArchiveOnComplete ? '⚠ 重试归档' : '⚠ 重试'}</button>\`)))
        );
        const unsectionedPillHtml = buildUnsectionedPillHtml(g, outlineJob);
        const headTipText = buildGroupHoverTipText(g);

        const localPickerHtml = (() => {
          if (editingGroupMode !== 'setup' && editingGroupMode !== 'sid') return '';
          return \`
            <div class="session-local-picker" id="local-session-picker">
              \${buildLocalSessionPickerInnerHtml(g.key)}
            </div>
          \`;
        })();

        const editHeadHtml = (editingGroupMode === 'setup' || editingGroupMode === 'sid')
          ? \`
            <div class="session-edit-stack">
              <div class="session-edit-main-row">
                <input
                  type="text"
                  class="sid-inline-input"
                  id="group-sid-input"
                  data-group-key="\${escapeHtml(g.key)}"
                  value="\${escapeHtml(g.sid)}"
                  placeholder="下方点选最近对话，或粘贴对话编号"
                />
                <button class="icon-btn" title="保存对话编号" data-action="commit-group-sid" data-group-key="\${escapeHtml(g.key)}">✓</button>
                <button class="icon-btn" title="取消" data-action="cancel-group-sid">×</button>
              </div>
              \${localPickerHtml}
            </div>
          \`
          : \`
              <div class="session-edit-main-row">
                <span class="chev">\${isCollapsed ? '▸' : '▾'}</span>
                <input
                  type="text"
                  class="sid-inline-input title-inline"
                  id="group-title-input"
                  data-group-key="\${escapeHtml(g.key)}"
                  value="\${escapeHtml(g.isTopic ? g.title : ((g.dialog && g.dialog.title ? g.dialog.title : '').trim()))}"
                  placeholder="\${g.isTopic ? '输入草稿箱名称' : '可选对话名称（留空仅显示编号）'}"
                />
              </div>
            \`;

        let sessionHeadMetaHtml = '';
        if (!g.isTopic) {
          const sidShortText = g.sid ? ('#' + g.sid.slice(0, 6)) : '未绑 ID';
          const customSessionTitle = (g.dialog && g.dialog.title ? g.dialog.title : '').trim();
          sessionHeadMetaHtml = \`
            <span class="session-head-meta" data-dbl-group-rename="true" data-group-key="\${escapeHtml(g.key)}">
              \${customSessionTitle
                ? \`<span class="session-id-label">\${escapeHtml(customSessionTitle)}</span>\`
                : \`<span class="session-head-sid is-untitled-sid \${g.sid ? '' : 'is-unbound'}">\${escapeHtml(sidShortText)}</span>\`}
            </span>
          \`;
        }
        const groupCountLabel = (!g.isTopic && g.totalCount > 0 && doneCount > 0 && doneCount < g.totalCount)
          ? (doneCount + '/' + g.totalCount)
          : String(g.totalCount);

        const groupKindIconHtml = g.isTopic
          ? '<svg class="group-kind-icon is-topic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M2 9.5h3.5l1.2 1.8h2.6l1.2-1.8H14"/></svg>'
          : '<span class="session-brand-slot" aria-hidden="true"><svg class="group-kind-icon is-session" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H6.5L3.5 14v-2h-1a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M5 6.8h6M5 9.2h4"/></svg></span>';
        const groupKindBadgeHtml = g.isTopic
          ? (todoQuota.limit > 0 && !g.isArchived
            ? \`<span class="session-kind-badge is-topic \${(todoQuota.isAtLimit || todoQuota.count > todoQuota.limit) ? 'is-quota-full' : ''}" title="\${escapeHtml((todoQuota.isAtLimit || todoQuota.count > todoQuota.limit) ? ('草稿箱已有 ' + todoQuota.count + ' 条草稿，建议先清理或归档再新建（可在软件设置中调整上限或关闭提醒）') : ('当前主题草稿箱：草稿 ' + todoQuota.count + ' / ' + todoQuota.limit))}">草稿 \${todoQuota.count} / \${todoQuota.limit}</span>\`
            : \`<span class="session-kind-badge is-topic" title="当前主题草稿数量">\${g.totalCount} 条</span>\`)
          : '';

        const roundsTip = buildRoundsTipText(g, doneCount, groupLiveMeta);
        const contextLoad = getGroupContextLoad(g, groupLiveMeta);
        const roundsBadgeClass = contextLoad
          ? (' is-load-' + contextLoad.level)
          : '';
        const roundsBadgeText = buildRoundsBadgeText(g, contextLoad);
        const collapsedPreviewHtml = (isCollapsed && !isEditing && !g.isTopic)
          ? (() => {
              const previewInfo = buildCollapsedPreviewMainInfo(g, groupLiveMeta);
              const statusHtml = buildCollapsedPreviewStatusHtml(g, groupLiveMeta, outlineJob);
              return \`
                <div class="session-collapsed-preview" data-action="toggle-group" data-group-key="\${escapeHtml(g.key)}" title="\${escapeHtml(previewInfo.tip || roundsTip)}">
                  <div class="session-collapsed-preview-main">
                    \${previewInfo.html}
                  </div>
                  <div class="session-collapsed-preview-status">\${statusHtml}</div>
                </div>
              \`;
            })()
          : '';

        const topicDisplayName = (g.isTopic && g.dialog && isInboxTopicDialog(g.dialog) && workbenchMode === 'drafts')
          ? '草稿箱'
          : g.title;
        const headPrimaryHtml = g.isTopic
          ? \`
              <div class="session-toggle" data-action="toggle-group" data-group-key="\${escapeHtml(g.key)}" data-hover-tip="\${escapeHtml(headTipText)}">
                <span class="chev">\${isCollapsed ? '▸' : '▾'}</span>
                \${groupKindIconHtml}
                <span class="session-id-label" data-dbl-group-rename="true" data-group-key="\${escapeHtml(g.key)}">\${escapeHtml(topicDisplayName)}</span>
              </div>
            \`
          : \`
              <button type="button" class="session-toggle is-chev-only" data-action="toggle-group" data-group-key="\${escapeHtml(g.key)}" data-hover-tip="\${escapeHtml(headTipText)}" title="\${isCollapsed ? '原地展开轮次目录（不打开右侧详情）' : '收起轮次目录'}">
                <span class="chev">\${isCollapsed ? '▸' : '▾'}</span>
              </button>
              <div class="session-card-main" data-action="toggle-group" data-group-key="\${escapeHtml(g.key)}" data-hover-tip="\${escapeHtml(headTipText)}">
                \${groupKindIconHtml}
                \${sessionHeadMetaHtml}
              </div>
            \`;

        const moreBtnHtml = (!g.isTopic && !isEditing && !batchSelectMode)
          ? \`<button type="button" class="session-more-btn" data-action="open-group-menu" data-group-key="\${escapeHtml(g.key)}" title="更多操作（查看总览、打开原对话、整理、归档）" aria-label="更多操作"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3.5" cy="8" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="12.5" cy="8" r="1.2"/></svg></button>\`
          : '';

        return prefixDividerHtml + \`
          <div class="session-group \${groupClass} \${isCollapsed ? 'is-collapsed' : ''} \${batchChecked ? 'is-batch-selected' : ''} \${activeFocusedDialogId === g.key ? 'is-focused-dialog' : ''} \${flashFocusGroupKey === g.key ? 'is-flash-focus' : ''}" data-group-key="\${escapeHtml(g.key)}">
            <div class="session-head \${isGroupCtxTarget ? 'ctx-target' : ''}" draggable="\${(isEditing || g.isArchived || batchSelectMode || !g.isTopic) ? 'false' : 'true'}" data-group-key="\${escapeHtml(g.key)}" data-drop-group-key="\${escapeHtml(g.key)}">
              \${isEditing ? editHeadHtml : \`
                \${batchCbHtml}
                \${headPrimaryHtml}
                \${!g.isTopic ? \`<span class="session-rounds-badge\${roundsBadgeClass}" title="\${escapeHtml(roundsTip)}">\${escapeHtml(roundsBadgeText)}</span>\` : ''}
                \${groupKindBadgeHtml}
                \${groupStatusPillHtml}
                \${outlinePillHtml}
                \${missingPillHtml}
                \${g.isTopic ? \`<span class="session-count" title="共 \${g.totalCount} 条（已完成 \${doneCount} 条）">\${groupCountLabel}</span>\` : ''}
                \${moreBtnHtml}
              \`}
            </div>
            \${collapsedPreviewHtml}
            \${rowsHtml}
          </div>
        \`;
      }).join('');
    }

    function buildSidebarTreeScrollHtml(task, indexResParam) {
      const indexRes = indexResParam || getRenderIndexRes(task);
      const { activeGroups, archivedGroups, map: treeMap, list: treeList } = indexRes;
      if (!selectedNodeId || !treeMap.has(selectedNodeId)) {
        if (workbenchMode === 'drafts') {
          const firstDraft = treeList.find(e => {
            const grp = indexRes.groupMap.get(e.groupKey);
            return Boolean(grp && grp.isTopic);
          });
          selectedNodeId = firstDraft ? firstDraft.node.id : null;
        } else {
          selectedNodeId = pickPreferredDefaultNodeId(task) || (treeList[0]?.node.id || null);
        }
      }

      const clientArchivedKeys = getClientArchivedGroupKeys(task);
      const sig = getArchivedSectionSignature(archivedGroups, clientArchivedKeys, task);
      const archivedSectionHtml = '<div id="archived-section-slot" data-meta-sig="' + escapeHtml(sig) + '">' + buildArchivedSectionHtml(task, indexRes) + '</div>';

      if (workbenchMode === 'drafts') {
        const topicGroups = activeGroups.filter(g => g && g.isTopic);
        const topicTotalNodes = topicGroups.reduce((acc, g) => acc + (g.totalCount || 0), 0);
        if (topicGroups.length === 0 || topicTotalNodes === 0) {
          return '<div class="tree-scroll-inner">' +
            '<div class="drafts-empty-quiet">暂无草稿</div>' +
          '</div>';
        }
        return '<div class="tree-scroll-inner">' + renderSessionGroups(topicGroups, treeMap, { hasArchived: false }) + '</div>';
      }

      // workbenchMode === 'sessions'
      const activeSessions = activeGroups.filter(g => g && !g.isTopic);
      const archivedSessions = archivedGroups.filter(g => g && !g.isTopic);

      if (sessionFilterTab === 'archived') {
        if (archivedSessions.length === 0) {
          return '<div class="tree-scroll-inner"><div class="board-empty-state"><div class="board-empty-title">暂无已归档 Session</div><div>归档后的历史对话会收在这里，随时可查阅或取消归档。</div><div class="board-empty-actions"><button type="button" class="triage-chip" data-action="set-session-filter" data-filter="active">查看活跃 Session</button></div></div></div>';
        }
        const archToolbarHtml = buildArchivedListToolbarActionsHtml(task, indexRes);
        return '<div class="tree-scroll-inner"><div class="archived-list" style="margin-top:2px;">' +
          (archToolbarHtml ? ('<div id="archived-meta-actions" class="archived-list-toolbar">' + archToolbarHtml + '</div>') : '') +
          renderSessionGroups(archivedSessions, treeMap, { isArchivedSection: true }) +
        '</div></div>';
      }

      if (sessionFilterTab === 'pending') {
        const pendingSet = new Set(getPendingSessionGroupKeys(task, indexRes));
        const pendingSessions = activeSessions.filter(g => pendingSet.has(g.key));
        if (pendingSessions.length === 0) {
          return '<div class="tree-scroll-inner"><div class="board-empty-state"><div class="board-empty-title">✓ 当前没有待收尾的对话</div><div>所有活跃 Session 均已补录并整理完毕。</div><div class="board-empty-actions"><button type="button" class="triage-chip" data-action="set-session-filter" data-filter="active">查看全部活跃 (' + activeSessions.length + ')</button></div></div></div>';
        }
        return '<div class="tree-scroll-inner">' + renderSessionGroups(pendingSessions, treeMap, { hasArchived: archivedSessions.length > 0 }) + '</div>';
      }

      // sessionFilterTab === 'active'
      if (activeSessions.length === 0) {
        const emptyActions = '<button type="button" class="triage-cta-primary" data-action="import-agy-sessions">📥 导入 Session</button>' +
          (archivedSessions.length > 0 ? '<button type="button" class="triage-chip" data-action="set-session-filter" data-filter="archived">查看已归档 (' + archivedSessions.length + ')</button>' : '') +
          '<button type="button" class="triage-chip" data-action="add-new-dialog">＋ 手动新建空白对话</button>';
        return '<div class="tree-scroll-inner"><div class="board-empty-state"><div class="board-empty-title">' + (archivedSessions.length > 0 ? '活跃 Session 已全部收尾归档' : '当前主题还没有 Session 记录') + '</div><div>直接从本机 Antigravity 导入近期对话，集中整理脉络并挑出归档。</div><div class="board-empty-actions">' + emptyActions + '</div></div></div>';
      }
      return '<div class="tree-scroll-inner">' + renderSessionGroups(activeSessions, treeMap, { hasArchived: archivedSessions.length > 0 }) + '</div>';
    }

    function render() {
      if (ctxMenu) {
        pendingRenderDeferredByMenu = true;
        return;
      }
      pendingWorkbenchModeRender = false;
      if (window.__acpPerfCounters) {
        window.__acpPerfCounters.fullRenderCount += 1;
      }
      hideSidebarHoverTip();
      const app = document.getElementById('app');
      if (!app) return;
      const allTasks = Array.isArray(state.tasks) ? state.tasks : [];
      const archivedTasks = allTasks.filter(t => Boolean(t.archived));
      const task = getActiveTask();

      if (batchSelectMode) {
        if (!task || (batchSelectTaskId && task.id !== batchSelectTaskId)) {
          batchSelectMode = false;
          batchSelectedDialogIds.clear();
          batchSelectTaskId = '';
        } else {
          const validIds = new Set(
            (task.dialogs || []).filter(d => isDialogBatchSelectable(d)).map(d => d.id)
          );
          for (const sid of Array.from(batchSelectedDialogIds)) {
            if (!validIds.has(sid)) batchSelectedDialogIds.delete(sid);
          }
        }
      }
      if (app.classList) app.classList.toggle('is-batch-mode', Boolean(batchSelectMode && task));

      if (!task) {
        const hasArchived = archivedTasks.length > 0;
        const emptyInner = \`
          <div class="focus-empty-card">
            <div>\${hasArchived ? ('暂无活跃主题任务（另有 ' + archivedTasks.length + ' 个已归档任务）') : '暂无主题任务'}</div>
            <div class="focus-empty-actions">
              <button class="pill-new-dialog" style="color:var(--vscode-foreground); border-color:var(--accent);" data-action="new-task">＋ 新建主题任务</button>
              \${hasArchived ? \`<button class="pill-new-dialog" data-action="manage-archived-tasks">📦 恢复已归档任务 (\${archivedTasks.length})</button>\` : ''}
            </div>
          </div>
        \`;

      app.innerHTML = \`
          <div class="header-area">
            <div class="topbar" style="justify-content:space-between;">
              <div class="topbar-actions">
                <button class="pill-new-dialog" style="color:var(--vscode-foreground); border-color:var(--amber);" data-action="quick-record-todo" title="起草一条新草稿">＋ 写草稿</button>
              </div>
              <div class="topbar-actions"></div>
            </div>
          </div>
          <div class="tree-scroll">\${emptyInner}</div>
        \`;
        return;
      }

      const prevScrollEl = typeof app.querySelector === 'function' ? app.querySelector('.tree-scroll') : null;
      const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;

      const indexRes = indexSessionGroups(task);
      const prevRenderCache = __renderCache;
      __renderCache = { task, indexRes, unsecMemo: new Map() };
      try {
      const treeScrollInnerHtml = buildSidebarTreeScrollHtml(task, indexRes);
      const isTaskArchived = Boolean(task.archived);
      const taskArchivedStripHtml = isTaskArchived
        ? \`
          <div class="task-meta-strip">
            <span class="task-archived-pill">📦 当前主题已归档</span>
            <button type="button" id="unarchive-task-btn" class="task-unarchive-btn" data-action="unarchive-task" title="取消归档，恢复到活跃任务列表">↩ 取消归档</button>
          </div>
        \`
        : '';

      const batchBarHtml = (() => {
        if (!batchSelectMode) return '';
        const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'visible' });
        const selectedDlgs = (task.dialogs || []).filter(d => d && batchSelectedDialogIds.has(d.id) && isDialogBatchSelectable(d));
        const syncEligibleCount = selectedDlgs.filter(d => Boolean((d.sessionId || '').trim() || (d.logFilePath || '').trim())).length;
        const outlineEligibleDlgs = selectedDlgs.filter(d => {
          const cnt = (task.nodes || []).filter(n => n && n.dialogId === d.id).length;
          return cnt > 0 || Boolean((d.sessionId || '').trim() || (d.logFilePath || '').trim());
        });
        const outlineEligibleCount = outlineEligibleDlgs.length;
        const isDialogUnorganizedInBatch = (d) => {
          const dNodesAll = (task.nodes || []).filter(n => n && n.dialogId === d.id);
          const dNodes = getOrganizableDialogNodesClient(dNodesAll);
          const dMeta = (d && d.id && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[d.id] : null;
          const dUnsynced = (dMeta && dMeta.found && typeof dMeta.unsyncedPromptCount === 'number' && dMeta.unsyncedPromptCount > 0)
            ? dMeta.unsyncedPromptCount
            : 0;
          return isUnorganizedDialog(d, dNodes.length, { nodeIds: dNodes.map(n => n.id), sectionedNodeIds: getDialogSectionedNodeIds(d, dNodes), unsyncedPromptCount: dUnsynced });
        };
        const selectedUnsecCount = outlineEligibleDlgs.filter(isDialogUnorganizedInBatch).length;
        const archiveEligibleDlgs = selectedDlgs.filter(d => !d.archived);
        const archiveEligibleCount = archiveEligibleDlgs.length;
        const archiveUnsecCount = archiveEligibleDlgs.filter(isDialogUnorganizedInBatch).length;
        const archiveBtnLabel = archiveEligibleCount === 0
          ? '📦 归档选中'
          : (archiveUnsecCount > 0
            ? ('📦 整理并归档 (' + archiveEligibleCount + ')')
            : ('📦 归档选中 (' + archiveEligibleCount + ')'));
        const archiveBtnTitle = archiveEligibleCount === 0
          ? '请先勾选至少 1 个未归档的对话'
          : (archiveUnsecCount > 0
            ? ('一键归档所选 ' + archiveEligibleCount + ' 个未归档对话；其中 ' + archiveUnsecCount + ' 个未整理将自动完成 Session 整理并应用后再归档')
            : ('一键归档所选 ' + archiveEligibleCount + ' 个对话（收进底部已归档抽屉，随时可还原）'));
        return \`
          <div class="batch-topbar">
            <div class="batch-topbar-head">
              <span class="batch-topbar-count">已选 \${selectedDlgs.length} 个对话</span>
              <button type="button" class="batch-link-btn is-exit" data-action="exit-batch-select" title="退出批量多选模式 (Esc)">退出多选</button>
            </div>
            <div class="batch-topbar-row">
              <div class="batch-topbar-links">
                <button type="button" class="batch-link-btn" data-action="batch-select-all">全选</button>
                <button type="button" class="batch-link-btn" data-action="batch-clear-sel">全不选</button>
                <span class="batch-links-sep" aria-hidden="true"></span>
                <button type="button" id="batch-filter-unsynced-btn" class="batch-link-btn is-filter" data-action="batch-select-unsynced" title="\${unsyncedIds.length > 0 ? ('一键勾中有新指令待补录的 ' + unsyncedIds.length + ' 个对话') : '一键勾中有新指令待补录的对话'}">选补录\${unsyncedIds.length > 0 ? (' ' + unsyncedIds.length) : ''}</button>
                <button type="button" id="batch-filter-unsectioned-btn" class="batch-link-btn is-filter" data-action="batch-select-unsectioned" title="\${unsectionedIds.length > 0 ? ('一键勾中尚未整理的 ' + unsectionedIds.length + ' 个对话') : '一键勾中尚未整理的对话'}">选未整理\${unsectionedIds.length > 0 ? (' ' + unsectionedIds.length) : ''}</button>
              </div>
            </div>
            <div class="batch-topbar-actions">
              <button type="button" class="batch-act-btn" data-action="run-batch-sync" \${syncEligibleCount === 0 ? 'disabled' : ''} title="\${syncEligibleCount > 0 ? '比对原对话记录，将这 ' + syncEligibleCount + ' 个对话中漏掉的提问与附件补全到左栏' : '请先勾选至少 1 个已关联记录的对话'}">⬇ 补录缺失内容\${syncEligibleCount > 0 ? (' (' + syncEligibleCount + ')') : ''}</button>
              <button type="button" class="batch-act-btn is-primary" data-action="run-batch-outline" \${outlineEligibleCount === 0 ? 'disabled' : ''} title="\${outlineEligibleCount > 0 ? ('后台按队列为这 ' + outlineEligibleCount + ' 个对话进行 Session 整理（其中 ' + selectedUnsecCount + ' 个当前未整理，原指令正文一字不改）') : '请先勾选有内容或记录的对话'}">✨ Session 整理\${outlineEligibleCount > 0 ? (' (' + outlineEligibleCount + ')') : ''}</button>
              <button type="button" class="batch-act-btn is-full" data-action="run-batch-archive" \${archiveEligibleCount === 0 ? 'disabled' : ''} title="\${escapeHtml(archiveBtnTitle)}">\${escapeHtml(archiveBtnLabel)}</button>
            </div>
          </div>
        \`;
      })();

      syncWorkbenchBodyClasses();
      const indexResForHeader = indexRes;
      const triageInfo = buildSessionTriageBandInfo(task, indexResForHeader);
      const filterCounts = buildBoardFilterCounts(task, indexResForHeader);
      const activeDraftCount = (indexResForHeader.activeGroups || [])
        .filter(g => g && g.isTopic)
        .reduce((acc, g) => acc + (g.totalCount || 0), 0);

      const sessionsHeaderHtml = \`
        \${triageInfo.html ? \`<div id="session-triage-band-slot" data-meta-sig="\${escapeHtml(triageInfo.sig)}">\${triageInfo.html}</div>\` : '<div id="session-triage-band-slot" data-meta-sig="hidden"></div>'}
        <div class="board-filter-bar">
          <div class="board-filter-tabs" role="tablist" aria-label="Session 筛选">
            <button type="button" class="board-filter-tab \${sessionFilterTab === 'active' ? 'active' : ''}" data-action="set-session-filter" data-filter="active">活跃 <span id="filter-cnt-active" class="board-filter-cnt">\${filterCounts.activeCount}</span></button>
            <button type="button" class="board-filter-tab \${sessionFilterTab === 'pending' ? 'active' : ''}" data-action="set-session-filter" data-filter="pending" title="还差一步收尾的对话：含待补录、未整理、原工具已归档">待收尾 <span id="filter-cnt-pending" class="board-filter-cnt">\${filterCounts.pendingCount}</span></button>
            <button type="button" class="board-filter-tab \${sessionFilterTab === 'archived' ? 'active' : ''}" data-action="set-session-filter" data-filter="archived">已归档 <span id="filter-cnt-archived" class="board-filter-cnt">\${filterCounts.archivedCount}</span></button>
          </div>
          <div class="board-filter-right">
            <div class="board-inline-search-wrap">
              <button type="button" id="task-search-trigger" class="sidebar-search-trigger" data-action="open-quick-search" title="搜索对话内容或备注说明 (Cmd+F)">
                <svg class="board-search-ico" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.8 10.8L14 14"/></svg>
                <span class="sidebar-search-trigger-text">搜索对话内容或备注…</span>
                <kbd class="sidebar-search-kbd">⌘F</kbd>
              </button>
            </div>
            <button type="button" class="board-util-btn" data-action="enter-batch-select" title="进入批量多选模式，自由勾选多个 Session 进行补录、整理或归档">☑ <span class="util-lbl">多选</span></button>
          </div>
        </div>
      \`;

      const draftsHeaderHtml = \`
        <div class="drafts-sidebar-head">
          <span class="drafts-sidebar-title">草稿箱</span>
          <div style="display:inline-flex;align-items:center;gap:4px;">
            <button type="button" id="sidebar-search-toggle-btn" class="icon-btn" data-action="open-quick-search" title="搜索对话内容、草稿或备注 (Cmd+F)"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.8 10.8L14 14"/></svg></button>
            <button type="button" class="pill-new-dialog" data-action="quick-record-todo" title="新建一条草稿，配合写作助手把关后复制发出">＋ 新建草稿</button>
          </div>
        </div>
      \`;

      app.innerHTML = \`
        <div class="header-area">
          \${batchSelectMode ? batchBarHtml : (workbenchMode === 'drafts' ? draftsHeaderHtml : sessionsHeaderHtml)}
          \${taskArchivedStripHtml}
        </div>

        <div class="tree-scroll">
          \${treeScrollInnerHtml}
        </div>
      \`;
      const nextScrollEl = typeof app.querySelector === 'function' ? app.querySelector('.tree-scroll') : null;
      if (nextScrollEl && prevScrollTop > 0) {
        nextScrollEl.scrollTop = prevScrollTop;
      }
      if (ctxMenu) renderContextMenu();
      } finally {
        __renderCache = prevRenderCache;
      }
    }

${SIDEBAR_CONTEXT_MENU_JS}

    document.addEventListener('click', (e) => {
      const ctxBtn = e.target.closest('[data-ctx-action]');
      if (ctxBtn) {
        e.stopPropagation();
        if (ctxBtn.hasAttribute('disabled')) return;
        const cmd = ctxBtn.getAttribute('data-ctx-action');
        if (cmd === 'sub-move-dialog' || cmd === 'sub-move-task' || cmd === 'sub-move-task-target' || cmd === 'sub-group-move-task' || cmd === 'sub-group-sync' || cmd === 'sub-group-meta' || cmd === 'sub-back-meta' || cmd === 'sub-back') {
          if (ctxMenu) {
            if (cmd === 'sub-move-dialog') ctxMenu.sub = 'move-dialog';
            else if (cmd === 'sub-move-task') ctxMenu.sub = 'move-task';
            else if (cmd === 'sub-move-task-target') {
              ctxMenu.sub = 'move-task-target';
              ctxMenu.targetTaskId = ctxBtn.getAttribute('data-task-id') || '';
            } else if (cmd === 'sub-group-move-task') {
              ctxMenu.parentSub = ctxMenu.sub === 'group-meta' ? 'group-meta' : '';
              ctxMenu.sub = 'group-move-task';
            } else if (cmd === 'sub-group-sync') {
              ctxMenu.parentSub = '';
              ctxMenu.sub = 'group-sync';
            } else if (cmd === 'sub-group-meta') {
              ctxMenu.parentSub = '';
              ctxMenu.sub = 'group-meta';
            } else if (cmd === 'sub-back-meta') {
              ctxMenu.parentSub = '';
              ctxMenu.sub = 'group-meta';
            } else {
              ctxMenu.parentSub = '';
              ctxMenu.sub = 'main';
            }
            renderContextMenu();
          }
          return;
        }
        const menuKind = ctxMenu ? ctxMenu.kind : 'node';
        const targetNodeId = menuKind === 'node' ? ctxMenu.nodeId : '';
        const targetGroupKey = (menuKind === 'group' || menuKind === 'section') ? ctxMenu.groupKey : '';
        const targetSectionId = menuKind === 'section' ? ctxMenu.sectionId : '';
        const payload = {
          dialogId: ctxBtn.getAttribute('data-dialog-id') || '',
          taskId: ctxBtn.getAttribute('data-task-id') || '',
          aiTool: ctxBtn.getAttribute('data-ai-tool') || ''
        };
        closeContextMenu();
        const task = getActiveTask();
        if (task && cmd) {
          if (menuKind === 'section' && targetGroupKey && targetSectionId) {
            executeSectionCommand(task, targetGroupKey, targetSectionId, cmd);
          } else if (menuKind === 'group' && targetGroupKey) {
            executeGroupCommand(task, targetGroupKey, cmd, payload);
          } else if (targetNodeId) {
            executeStepCommand(task, targetNodeId, cmd, payload);
          }
        }
        return;
      }

      if (ctxMenu && !e.target.closest('#row-context-menu')) {
        closeContextMenu();
      }
      if (
        editingGroupKey &&
        editingGroupMode !== 'title' &&
        !e.target.closest('.session-edit-stack') &&
        !e.target.closest('[data-action="setup-group-meta"]') &&
        !e.target.closest('[data-action="edit-group-sid"]')
      ) {
        const curTask = getActiveTask();
        if (!isGroupSetupPanelDirtyClient(curTask, editingGroupKey)) {
          editingGroupKey = null;
          editingGroupMode = 'title';
          render();
        }
      }
      if (e.target && e.target.classList && e.target.classList.contains('session-batch-cb')) {
        return;
      }
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;

      if (batchSelectMode) {
        const curTask = getActiveTask();
        const headToggle = e.target && e.target.closest ? e.target.closest('.session-head[data-group-key], .session-collapsed-preview[data-group-key]') : null;
        const chevEl = e.target && e.target.closest ? e.target.closest('.chev, .session-toggle.is-chev-only') : null;
        const pillAct = e.target && e.target.closest ? e.target.closest('[data-action="setup-group-meta"], [data-action="open-saved-outline"], [data-action="retry-auto-outline"]') : null;
        if (curTask && headToggle && !chevEl && !pillAct) {
          const gKey = headToggle.getAttribute('data-group-key') || '';
          const dlg = gKey ? (curTask.dialogs || []).find(d => d && d.id === gKey) : null;
          if (dlg && resolveGroupKind(dlg) !== 'topic') {
            e.preventDefault();
            e.stopPropagation();
            toggleBatchDialogSelection(curTask, gKey);
            return;
          }
        }
      }

      const openTriageMenuEl = document.getElementById('triage-breakdown-menu');
      if (openTriageMenuEl && !openTriageMenuEl.classList.contains('hidden')) {
        if (!e.target || !e.target.closest || !e.target.closest('.triage-menu-wrap')) {
          openTriageMenuEl.classList.add('hidden');
          const tBtn = document.querySelector('.triage-breakdown-btn');
          if (tBtn) tBtn.setAttribute('aria-expanded', 'false');
        }
      }

      const btn = e.target.closest('[data-action]');
      if (!btn) {
        if (
          workbenchMode === 'sessions' &&
          !workbenchWide &&
          !batchSelectMode &&
          !editingGroupKey &&
          !editingTitleNodeId &&
          !editingSectionTarget &&
          e.target &&
          e.target.closest &&
          (e.target.closest('.tree-scroll') || e.target.closest('.header-area')) &&
          !e.target.closest('.session-group, .board-empty-state, .focus-empty-card, button, a, input, textarea')
        ) {
          try { window.parent.postMessage({ __acpCloseSessionInspector: true }, '*'); } catch {}
        }
        return;
      }
      const action = btn.getAttribute('data-action');
      const nodeId = btn.getAttribute('data-node-id');
      const task = getActiveTask();

      if (action === 'toggle-triage-menu') {
        e.stopPropagation();
        const menuEl = document.getElementById('triage-breakdown-menu');
        if (menuEl) {
          const willOpen = menuEl.classList.contains('hidden');
          menuEl.classList.toggle('hidden', !willOpen);
          btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        }
        return;
      }
      if (action === 'open-group-menu' && task) {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        if (gKey) {
          const r = btn.getBoundingClientRect();
          ctxMenu = { kind: 'group', groupKey: gKey, x: Math.max(8, r.right - 208), y: r.bottom + 4, sub: 'main' };
          renderContextMenu();
        }
        return;
      }
      if (action === 'card-open-overview' && task) {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        if (gKey) {
          activeFocusedDialogId = gKey;
          vscode.postMessage({ type: 'openDialogOverview', taskId: task.id, dialogId: gKey });
          if (!applyDialogFocusInPlace(gKey)) render();
        }
        return;
      }
      if (action === 'card-jump-client' && task) {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        const { groupMap } = indexSessionGroups(task);
        const g = gKey ? groupMap.get(gKey) : null;
        const gDlg = (g && g.dialog) || (gKey ? (task.dialogs || []).find(d => d && d.id === gKey) : null);
        const effSid = String((g && g.sid) || (gDlg && gDlg.sessionId) || '').trim();
        const effAiTool = String((g && g.aiTool) || (gDlg && gDlg.aiTool) || '').trim();
        if (effSid) {
          vscode.postMessage({
            type: 'jumpClientSession',
            taskId: task.id,
            dialogId: (gDlg && gDlg.id) || gKey || '',
            sessionId: effSid,
            aiTool: effAiTool,
            mode: 'auto'
          });
        }
        return;
      }
      if (action === 'card-archive-group' && task) {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        if (gKey) archiveDialogsByKeys(task, [gKey], 'single');
        return;
      }
      if (action === 'card-unarchive-group' && task) {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        const gDlg = gKey ? (task.dialogs || []).find(d => d && d.id === gKey) : null;
        if (gDlg) {
          gDlg.archived = false;
          persist();
          showToast('已恢复到活跃列表');
        }
        return;
      }
      if (action === 'set-session-filter' && task) {
        const nextFilter = btn.getAttribute('data-filter') || 'active';
        if (nextFilter === 'active' || nextFilter === 'pending' || nextFilter === 'archived') {
          sessionFilterTab = nextFilter;
          archivedTrayExpanded = (nextFilter === 'archived');
          render();
        }
        return;
      }
      if (action === 'one-click-organize-unsectioned' && task) {
        e.stopPropagation();
        const { unsectionedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'active' });
        if (unsectionedIds.length === 0) {
          showToast('当前所有活跃对话均已完成整理');
          return;
        }
        vscode.postMessage({ type: 'batchAutoOrganizeSessions', taskId: task.id, dialogIds: unsectionedIds });
        return;
      }
      if (action === 'open-first-ready-outline' && task) {
        e.stopPropagation();
        const readyIds = getReadyOutlineDialogIds(task);
        if (readyIds.length > 0) {
          vscode.postMessage({ type: 'openSavedSessionOutline', taskId: task.id, dialogId: readyIds[0] });
        }
        return;
      }
      if (action === 'quick-batch-unsynced' && task) {
        const { unsyncedIds } = getTaskBatchPendingDialogs(task);
        if (unsyncedIds.length === 0) {
          showToast('当前没有检测到待补录的 Session');
          return;
        }
        enterBatchSelectMode(task, unsyncedIds);
        return;
      }
      if (action === 'one-click-sync-unsynced' && task) {
        e.stopPropagation();
        const { unsyncedIds } = getTaskBatchPendingDialogs(task);
        if (unsyncedIds.length === 0) {
          showToast('当前没有检测到待补录的 Session');
          return;
        }
        vscode.postMessage({
          type: 'batchSyncDialogPrompts',
          taskId: task.id,
          dialogIds: unsyncedIds,
          directApply: true
        });
        return;
      }
      if (action === 'one-click-sync-archived-unsynced' && task) {
        e.stopPropagation();
        const { unsyncedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'archived' });
        if (unsyncedIds.length === 0) {
          showToast('已归档列表中暂无待补录对话');
          return;
        }
        vscode.postMessage({
          type: 'batchSyncDialogPrompts',
          taskId: task.id,
          dialogIds: unsyncedIds,
          directApply: true
        });
        return;
      }
      if (action === 'quick-batch-unsectioned' && task) {
        const { unsectionedIds } = getTaskBatchPendingDialogs(task);
        if (unsectionedIds.length === 0) {
          showToast('当前所有符合条件的活跃对话均已完成整理');
          return;
        }
        enterBatchSelectMode(task, unsectionedIds);
        return;
      }
      if (action === 'quick-batch-archived-unsynced' && task) {
        const { unsyncedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'archived' });
        if (unsyncedIds.length === 0) {
          showToast('已归档列表中暂无待补录对话');
          return;
        }
        archivedTrayExpanded = true;
        enterBatchSelectMode(task, unsyncedIds);
        return;
      }
      if (action === 'quick-batch-archived-unsectioned' && task) {
        const { unsectionedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'archived' });
        if (unsectionedIds.length === 0) {
          showToast('已归档列表中暂无未整理对话');
          return;
        }
        archivedTrayExpanded = true;
        enterBatchSelectMode(task, unsectionedIds);
        return;
      }
      if (action === 'enter-batch-select' && task) {
        enterBatchSelectMode(task);
        return;
      }
      if (action === 'batch-select-all' && task) {
        if (workbenchMode === 'sessions' && sessionFilterTab === 'archived') {
          for (const d of (task.dialogs || [])) {
            if (!d || !d.archived) continue;
            if (isDialogBatchSelectable(d)) batchSelectedDialogIds.add(d.id);
          }
        } else if (workbenchMode === 'sessions' && sessionFilterTab === 'pending') {
          const pendingKeys = getPendingSessionGroupKeys(task);
          for (const k of pendingKeys) {
            const d = (task.dialogs || []).find(item => item && item.id === k);
            if (d && isDialogBatchSelectable(d)) batchSelectedDialogIds.add(d.id);
          }
        } else {
          for (const d of (task.dialogs || [])) {
            if (!d || (d.archived && !archivedTrayExpanded)) continue;
            if (isDialogBatchSelectable(d)) batchSelectedDialogIds.add(d.id);
          }
        }
        render();
        return;
      }
      if (action === 'batch-select-unsynced' && task) {
        batchSelectedDialogIds.clear();
        const { unsyncedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'visible' });
        for (const sid of unsyncedIds) batchSelectedDialogIds.add(sid);
        render();
        return;
      }
      if (action === 'batch-select-unsectioned' && task) {
        batchSelectedDialogIds.clear();
        const { unsectionedIds } = getTaskBatchPendingDialogs(task, null, { scope: 'visible' });
        for (const sid of unsectionedIds) batchSelectedDialogIds.add(sid);
        render();
        return;
      }
      if (action === 'batch-clear-sel') {
        batchSelectedDialogIds.clear();
        render();
        return;
      }
      if (action === 'exit-batch-select') {
        exitBatchSelectMode();
        return;
      }
      if (action === 'run-batch-sync' && task) {
        const ids = (task.dialogs || [])
          .filter(d => d && batchSelectedDialogIds.has(d.id) && isDialogBatchSelectable(d) && Boolean((d.sessionId || '').trim() || (d.logFilePath || '').trim()))
          .map(d => d.id);
        if (ids.length === 0) return;
        exitBatchSelectMode();
        vscode.postMessage({ type: 'batchSyncDialogPrompts', taskId: task.id, dialogIds: ids });
        return;
      }
      if (action === 'run-batch-outline' && task) {
        const ids = (task.dialogs || [])
          .filter(d => {
            if (!d || !batchSelectedDialogIds.has(d.id) || !isDialogBatchSelectable(d)) return false;
            const cnt = (task.nodes || []).filter(n => n && n.dialogId === d.id).length;
            return cnt > 0 || Boolean((d.sessionId || '').trim() || (d.logFilePath || '').trim());
          })
          .map(d => d.id);
        if (ids.length === 0) return;
        exitBatchSelectMode();
        vscode.postMessage({ type: 'batchAutoOrganizeSessions', taskId: task.id, dialogIds: ids });
        return;
      }
      if (action === 'run-batch-archive' && task) {
        const ids = (task.dialogs || [])
          .filter(d => d && !d.archived && batchSelectedDialogIds.has(d.id) && isDialogBatchSelectable(d))
          .map(d => d.id);
        if (ids.length === 0) return;
        exitBatchSelectMode();
        vscode.postMessage({
          type: 'batchArchiveSelectedSessions',
          taskId: task.id,
          dialogIds: ids,
          archiveSource: 'sidebar',
          sourceId: VIEW_ID
        });
        return;
      }

      if (['toggle-branch', 'indent-step', 'outdent-step', 'cycle-status', 'copy-row-prompt', 'move-step-up', 'move-step-down', 'grow-deepen', 'setup-group-meta', 'open-saved-outline', 'retry-auto-outline', 'open-node-detail', 'rename-section'].includes(action)) {
        e.stopPropagation();
      }

      if (action === 'open-quick-search' || action === 'toggle-sidebar-search') {
        requestQuickSearchFromSidebar();
        return;
      }

      if (action === 'new-task') {
        vscode.postMessage({ type: 'createNewTask', sourceId: VIEW_ID });
        return;
      }
      if (action === 'manage-archived-tasks') {
        vscode.postMessage({ type: 'manageArchivedTasks' });
        return;
      }
      if (!task) return;

      if (action === 'unarchive-task') {
        vscode.postMessage({ type: 'setTaskArchive', taskId: task.id, archived: false });
        return;
      }
      if (action === 'toggle-group') {
        const gKey = btn.getAttribute('data-group-key');
        if (!gKey) return;
        const gDlg = (task.dialogs || []).find(d => d.id === gKey);
        const { groupMap, map: treeMap } = indexSessionGroups(task);
        const curGroup = groupMap.get(gKey);
        const isGroupCollapsedNow = curGroup
          ? isGroupCollapsedState(curGroup, task, treeMap)
          : Boolean((gDlg && gDlg.archived) ? !expandedArchivedGroups.has(gKey) : collapsedGroups.has(gKey));
        const setGroupCollapsedState = (collapsed) => {
          setGroupExpandedState(gKey, !collapsed, task, !collapsed);
        };
        const grpDblEl = e.target.closest && e.target.closest('[data-dbl-group-rename="true"]');
        if (grpDblEl && gDlg) {
          const now = Date.now();
          const isSecondClick = Boolean((e.detail && e.detail >= 2) || (lastDblTrack.kind === 'group' && lastDblTrack.key === gKey && (now - lastDblTrack.ts) < 450));
          if (isSecondClick) {
            if (lastDblTrack.kind === 'group' && lastDblTrack.key === gKey) {
              setGroupCollapsedState(lastDblTrack.hadCollapsed);
            }
            lastDblTrack = { kind: '', key: '', ts: 0, hadCollapsed: false };
            e.stopPropagation();
            openGroupInlineEdit(gKey, 'group-title-input', 'title');
            return;
          }
          lastDblTrack = { kind: 'group', key: gKey, ts: now, hadCollapsed: isGroupCollapsedNow };
        } else {
          lastDblTrack = { kind: '', key: '', ts: 0, hadCollapsed: false };
        }
        setGroupCollapsedState(!isGroupCollapsedNow);
        render();
        return;
      }
      if (action === 'sync-group-prompts') {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        const gDlg = (gKey && task && Array.isArray(task.dialogs)) ? task.dialogs.find(d => d.id === gKey) : null;
        if (!gDlg) return;
        vscode.postMessage({
          type: 'syncDialogPromptsFromLog',
          taskId: task.id,
          dialogId: gDlg.id,
          sessionId: gDlg.sessionId || '',
          aiTool: gDlg.aiTool || '',
          filePath: gDlg.logFilePath || ''
        });
        return;
      }
      if (action === 'auto-outline-group') {
        e.stopPropagation();
        const gKey = btn.getAttribute('data-group-key');
        const gDlg = (gKey && task && Array.isArray(task.dialogs)) ? task.dialogs.find(d => d.id === gKey) : null;
        if (!gDlg) return;
        vscode.postMessage({
          type: 'autoOrganizeSessionOutline',
          taskId: task.id,
          dialogId: gDlg.id,
          sessionId: gDlg.sessionId || '',
          aiTool: gDlg.aiTool || '',
          filePath: gDlg.logFilePath || ''
        });
        return;
      }
      if (action === 'toggle-earlier-sections') {
        const gKey = btn.getAttribute('data-group-key');
        if (!gKey) return;
        const ids = new Set(String(btn.getAttribute('data-older-section-ids') || '').split(',').filter(Boolean));
        // 以当前任务数据兜底补齐分段 id，避免按钮属性过期时只展开容器、分段仍停在 ▸ 收起态。
        const gDlg = task && Array.isArray(task.dialogs) ? task.dialogs.find(d => d && d.id === gKey) : null;
        if (gDlg && Array.isArray(gDlg.sections)) {
          gDlg.sections.forEach(sec => { if (sec && sec.id) ids.add(sec.id); });
        }
        const isOpen = btn.getAttribute('data-older-open') === '1';
        if (isOpen) {
          expandedEarlierContainers.delete(gKey);
          ids.forEach(id => expandedEarlierSections.delete(gKey + '::' + id));
        } else {
          expandedEarlierContainers.add(gKey);
          ids.forEach(id => expandedEarlierSections.add(gKey + '::' + id));
        }
        render();
        return;
      }
      if (action === 'toggle-section') {
        const gKey = btn.getAttribute('data-group-key');
        const secId = btn.getAttribute('data-section-id');
        if (!gKey || !secId) return;
        const gDlg = (task.dialogs || []).find(d => d.id === gKey);
        const sec = (gDlg && Array.isArray(gDlg.sections)) ? gDlg.sections.find(s => s.id === secId) : null;
        if (!sec) return;
        const secDomEl = btn.closest ? btn.closest('.session-section') : null;
        const hadCollapsed = secDomEl ? secDomEl.classList.contains('is-collapsed') : Boolean(sec.collapsed);
        const isTailSec = secDomEl ? secDomEl.classList.contains('is-tail-section') : false;
        const defaultCollapsed = Boolean(sec.collapsed) || !isTailSec;
        const trackKey = gKey + '::' + secId;
        const applySecCollapsedMemory = (collapsed) => {
          if (defaultCollapsed) {
            if (collapsed) expandedEarlierSections.delete(trackKey);
            else expandedEarlierSections.add(trackKey);
          } else {
            if (collapsed) collapsedTailSections.add(trackKey);
            else collapsedTailSections.delete(trackKey);
          }
        };
        const secDblEl = e.target.closest && e.target.closest('[data-dbl-section-rename="true"]');
        if (secDblEl) {
          const now = Date.now();
          const isSecondClick = Boolean((e.detail && e.detail >= 2) || (lastDblTrack.kind === 'section' && lastDblTrack.key === trackKey && (now - lastDblTrack.ts) < 320));
          if (isSecondClick) {
            if (lastDblTrack.kind === 'section' && lastDblTrack.key === trackKey) {
              applySecCollapsedMemory(Boolean(lastDblTrack.hadCollapsed));
            }
            lastDblTrack = { kind: '', key: '', ts: 0, hadCollapsed: false };
            e.stopPropagation();
            openSectionInlineRename(gKey, secId);
            return;
          }
          lastDblTrack = { kind: 'section', key: trackKey, ts: now, hadCollapsed };
        } else {
          lastDblTrack = { kind: '', key: '', ts: 0, hadCollapsed: false };
        }
        applySecCollapsedMemory(!hadCollapsed);
        render();
        return;
      }
      if (action === 'rename-section') {
        const gKey = btn.getAttribute('data-group-key');
        const secId = btn.getAttribute('data-section-id');
        if (gKey && secId) openSectionInlineRename(gKey, secId);
        return;
      }
      if (action === 'toggle-archived-tray') {
        archivedTrayExpanded = !archivedTrayExpanded;
        render();
        return;
      }
      if (action === 'archive-client-archived') {
        const keys = getClientArchivedGroupKeys(task);
        if (keys.length > 0) {
          archiveDialogsByKeys(task, keys, 'batch-client');
        }
        return;
      }
      if (action === 'open-saved-outline') {
        const gKey = btn.getAttribute('data-group-key');
        if (gKey && task) {
          vscode.postMessage({ type: 'openSavedSessionOutline', taskId: task.id, dialogId: gKey });
        }
        return;
      }
      if (action === 'retry-auto-outline') {
        const gKey = btn.getAttribute('data-group-key');
        const dlg = gKey ? (task.dialogs || []).find(d => d.id === gKey) : null;
        if (dlg && task) {
          vscode.postMessage({
            type: 'autoOrganizeSessionOutline',
            taskId: task.id,
            dialogId: dlg.id,
            sessionId: dlg.sessionId || '',
            aiTool: dlg.aiTool || '',
            filePath: dlg.logFilePath || '',
            forceRerun: true
          });
        }
        return;
      }
      if (action === 'setup-group-meta') {
        const gKey = btn.getAttribute('data-group-key');
        if (gKey) {
          openGroupInlineEdit(gKey, 'group-sid-input', 'setup');
        }
        return;
      }
      if (action === 'pick-local-session') {
        if (btn.classList.contains('is-already-bound') || btn.hasAttribute('disabled')) return;
        const gKey = btn.getAttribute('data-group-key');
        const pickedSid = btn.getAttribute('data-sid') || '';
        const pickedAi = btn.getAttribute('data-ai-tool') || '';
        const pickedLog = btn.getAttribute('data-log-path') || '';
        if (task && gKey && pickedSid) {
          const allTasks = (state && Array.isArray(state.tasks) && state.tasks.length > 0) ? state.tasks : [task];
          const dupOwner = findDuplicateDialogSessionOwnerClient(allTasks, pickedSid, gKey);
          if (dupOwner) {
            showToast('⛔ 该 Session 已存在于' + formatDuplicateSessionOwnerClient(dupOwner) + '，同一 Session 不能重复绑定');
            return;
          }
          updateDialogMetaClient(task, gKey, undefined, pickedSid, pickedAi || 'Antigravity');
          if (pickedLog) {
            const dlgObj = (task.dialogs || []).find(d => d.id === gKey);
            if (dlgObj) dlgObj.logFilePath = pickedLog;
          }
          editingGroupKey = null;
          editingGroupMode = 'title';
          persist();
          showToast('✓ 已关联对话（' + (pickedAi || 'AI') + '）');
        }
        return;
      }
      if (action === 'commit-group-sid') {
        const gKey = btn.getAttribute('data-group-key');
        const tInp = document.getElementById('group-title-input');
        const sInp = document.getElementById('group-sid-input');
        commitGroupEdit(
          gKey,
          tInp ? tInp.value : undefined,
          sInp ? sInp.value : undefined,
          undefined
        );
        return;
      }
      if (action === 'cancel-group-sid') {
        editingGroupKey = null;
        editingGroupMode = 'title';
        render();
        return;
      }
      if (action === 'add-tail-step') {
        addStepToDialog(task, btn.getAttribute('data-group-key'));
        return;
      }
      if (action === 'add-new-dialog') {
        ensureFlatNodes(task);
        const newDlg = addClientDialog(task, '', '', 'dialog');
        setGroupExpandedState(newDlg.id, true, task);
        persist(true);
        vscode.postMessage({
          type: 'openDialogOverview',
          taskId: task.id,
          dialogId: newDlg.id,
          groupKey: newDlg.id,
          preserveFocus: false
        });
        return;
      }
      if (action === 'import-agy-sessions') {
        if (task) {
          vscode.postMessage({ type: 'openAntigravityImportModal', taskId: task.id });
        }
        return;
      }
      if (action === 'quick-record-todo') {
        triggerQuickRecordTodoForTask(task);
        return;
      }

      if (!nodeId) return;
      const found = findNodeAndParent(task.nodes, nodeId);
      if (!found) return;
      const { node } = found;

      if (action === 'open-node-detail') {
        e.stopPropagation();
        openNodeDetailFromSidebar(task, node.id);
        return;
      }
      if (action === 'select-node') {
        const now = Date.now();
        const isSecondClick = Boolean((e.detail && e.detail >= 2) || (lastDblTrack.kind === 'node' && lastDblTrack.key === node.id && (now - lastDblTrack.ts) < 450));
        if (isSecondClick) {
          lastDblTrack = { kind: '', key: '', ts: 0, hadCollapsed: false };
          e.stopPropagation();
          openNodeDetailFromSidebar(task, node.id);
          return;
        }
        lastDblTrack = { kind: 'node', key: node.id, ts: now, hadCollapsed: false };
        if (e.metaKey || e.ctrlKey || e.altKey) {
          selectedNodeId = node.id;
          vscode.postMessage({ type: 'openInEditor', nodeId: node.id, taskId: task.id, openInNewTab: Boolean(e.metaKey || e.ctrlKey), openInSplit: Boolean(e.altKey), preserveFocus: false });
          render();
          return;
        }
        if (task.id && task.id !== state.activeTaskId) {
          state.activeTaskId = task.id;
          vscode.postMessage({ type: 'switchTask', taskId: task.id, sourceId: VIEW_ID });
        }
        const isDraftsMode = workbenchMode === 'drafts';
        if (isDraftsMode) {
          notifySelection(node.id, true);
        } else {
          // 会话列表中单击任意轮次，直接滑出右侧详情抽屉（不再需要再点悬停按钮或双击）
          openNodeDetailFromSidebar(task, node.id);
        }
      } else if (action === 'toggle-branch') {
        node.collapsed = !node.collapsed;
        persist();
      } else if (action === 'cycle-status') {
        if (node.status === 'done') {
          const { groupMap, map } = indexSessionGroups(task);
          const curEntry = map.get(node.id);
          const curGrp = curEntry ? groupMap.get(curEntry.groupKey) : null;
          if (curGrp && curGrp.isTopic && !curGrp.isArchived && curEntry && !curEntry.parentIdInGroup) {
            if (guardTopLevelTodoAddClient(task, {
              intentLabel: '准备重新编辑已处理的草稿',
              canAttachAsChild: false
            })) {
              return;
            }
          }
        }
        const i = STATUS_ORDER.indexOf(node.status);
        node.status = i === -1 ? 'reviewing' : STATUS_ORDER[(i + 1) % STATUS_ORDER.length];
        persist();
      } else {
        executeStepCommand(task, node.id, action);
      }
    });

    document.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      const task = getActiveTask();
      if (!task) return;
      if (action === 'select-node') {
        const nodeId = btn.getAttribute('data-node-id');
        if (nodeId) {
          e.preventDefault();
          vscode.postMessage({ type: 'openInEditor', nodeId, taskId: task.id, openInNewTab: true, preserveFocus: false });
        }
      }
    });

    document.addEventListener('contextmenu', (e) => {
      if (e.target && (e.target.id === 'row-title-inline-input' || e.target.id === 'section-title-input' || e.target.closest('input, textarea'))) return;
      const row = e.target.closest('.step-row');
      if (row) {
        const nodeId = row.getAttribute('data-node-id');
        if (!nodeId) return;
        e.preventDefault();
        e.stopPropagation();
        ctxMenu = { kind: 'node', nodeId, x: e.clientX || 0, y: e.clientY || 0, sub: 'main' };
        renderContextMenu();
        return;
      }
      const secHead = e.target.closest('.session-section-head');
      if (secHead) {
        const gKey = secHead.getAttribute('data-group-key');
        const secId = secHead.getAttribute('data-section-id');
        if (!gKey || !secId) return;
        e.preventDefault();
        e.stopPropagation();
        ctxMenu = { kind: 'section', groupKey: gKey, sectionId: secId, x: e.clientX || 0, y: e.clientY || 0 };
        renderContextMenu();
        return;
      }
      const head = e.target.closest('.session-head');
      if (head) {
        const gKey = head.getAttribute('data-group-key') || head.getAttribute('data-drop-group-key');
        if (gKey) {
          if (editingGroupKey === gKey) return;
          e.preventDefault();
          e.stopPropagation();
          ctxMenu = { kind: 'group', groupKey: gKey, x: e.clientX || 0, y: e.clientY || 0 };
          renderContextMenu();
          return;
        }
      }
      if (ctxMenu) closeContextMenu();
    });

    function clearDragIndicators() {
      document.body.classList.remove('is-dragging-node');
      document.querySelectorAll('.drop-before, .drop-after, .drop-into-child, .drop-into-group, .drop-into-section, .drop-into-cat, .drop-group-before, .drop-group-after, .dragging').forEach(el => {
        el.classList.remove('drop-before', 'drop-after', 'drop-into-child', 'drop-into-group', 'drop-into-section', 'drop-into-cat', 'drop-group-before', 'drop-group-after', 'dragging');
      });
    }

    function computeRowDropMode(row, clientY, clientX) {
      const rect = row.getBoundingClientRect();
      const relY = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
      const relX = (rect.width > 0 && typeof clientX === 'number') ? (clientX - rect.left) / rect.width : 0.3;
      if (relX > 0.62 && relY >= 0.2 && relY <= 0.8) return 'child';
      return relY < 0.5 ? 'before' : 'after';
    }

    function computeGroupDropMode(groupEl, headEl, clientY) {
      const boxEl = headEl || groupEl;
      const rect = boxEl.getBoundingClientRect();
      const relY = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
      return relY < 0.5 ? 'before' : 'after';
    }

    document.addEventListener('dragstart', (e) => {
      closeContextMenu();
      draggingNodeId = null;
      draggingGroupKey = null;
      if (e.target.closest('button, input, textarea')) {
        e.preventDefault();
        return;
      }
      const row = e.target.closest('.step-row');
      if (row) {
        draggingNodeId = row.getAttribute('data-node-id');
        document.body.classList.add('is-dragging-node');
        if (draggingNodeId && e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', draggingNodeId);
          e.dataTransfer.setData('application/x-acp-sidebar-node', draggingNodeId);
        }
        if (draggingNodeId && window.parent && window.parent !== window) {
          const activeT = getActiveTask();
          window.parent.postMessage({
            __acpSidebarNodeDrag: 'start',
            nodeId: draggingNodeId,
            taskId: activeT ? activeT.id : ''
          }, '*');
        }
        row.classList.add('dragging');
        return;
      }
      const head = e.target.closest('.session-head');
      if (head) {
        const gKey = head.getAttribute('data-group-key') || head.getAttribute('data-drop-group-key');
        if (!gKey || editingGroupKey === gKey) {
          e.preventDefault();
          return;
        }
        draggingGroupKey = gKey;
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', gKey);
        }
        head.classList.add('dragging');
      }
    });

    document.addEventListener('dragover', (e) => {
      if (!draggingNodeId && !draggingGroupKey) return;
      if (e.target.closest && e.target.closest('.archived-section, .tech-isolated-section')) return;
      if (draggingGroupKey) {
        const headEl = e.target.closest('.session-head');
        const groupEl = e.target.closest('.session-group') || headEl;
        const targetKey = (groupEl && groupEl.getAttribute('data-group-key')) || (headEl && (headEl.getAttribute('data-group-key') || headEl.getAttribute('data-drop-group-key')));
        document.querySelectorAll('.drop-before, .drop-after, .drop-into-child, .drop-into-group, .drop-group-before, .drop-group-after').forEach(el => {
          el.classList.remove('drop-before', 'drop-after', 'drop-into-child', 'drop-into-group', 'drop-group-before', 'drop-group-after');
        });
        if (!groupEl || !targetKey || targetKey === draggingGroupKey) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const mode = computeGroupDropMode(groupEl, headEl, e.clientY);
        groupEl.classList.add(mode === 'before' ? 'drop-group-before' : 'drop-group-after');
        return;
      }
      const row = e.target.closest('.step-row');
      const secHead = !row ? e.target.closest('.session-section-head[data-drop-section-id], .session-tail-head[data-drop-section-id], .session-tail-add[data-drop-section-id], .session-tail-dropzone[data-drop-section-id]') : null;
      const head = (!row && !secHead) ? e.target.closest('.session-head, [data-drop-group-key]') : null;
      if (!row && !secHead && !head) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      document.querySelectorAll('.drop-before, .drop-after, .drop-into-child, .drop-into-group, .drop-into-section, .drop-group-before, .drop-group-after').forEach(el => {
        el.classList.remove('drop-before', 'drop-after', 'drop-into-child', 'drop-into-group', 'drop-into-section', 'drop-group-before', 'drop-group-after');
      });
      if (row) {
        const mode = computeRowDropMode(row, e.clientY, e.clientX);
        row.classList.add(mode === 'before' ? 'drop-before' : (mode === 'after' ? 'drop-after' : 'drop-into-child'));
      } else if (secHead) {
        secHead.classList.add('drop-into-section');
      } else if (head) {
        const gEl = head.closest('.session-group')?.querySelector('.session-head') || head;
        gEl.classList.add('drop-into-group');
      }
    });

    function notifyParentSidebarNodeDragEnd() {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __acpSidebarNodeDrag: 'end' }, '*');
      }
    }

    document.addEventListener('drop', (e) => {
      if (!draggingNodeId && !draggingGroupKey) return;
      const hadNodeDrag = Boolean(draggingNodeId);
      if (e.target.closest && e.target.closest('.archived-section, .tech-isolated-section')) {
        draggingNodeId = null;
        draggingGroupKey = null;
        clearDragIndicators();
        if (hadNodeDrag) notifyParentSidebarNodeDragEnd();
        return;
      }
      const task = getActiveTask();
      const srcId = draggingNodeId;
      const srcGroupKey = draggingGroupKey;
      draggingNodeId = null;
      draggingGroupKey = null;
      clearDragIndicators();
      // Always end parent drag overlay BEFORE persist()/render() detaches the dragged row from DOM
      if (hadNodeDrag) notifyParentSidebarNodeDragEnd();
      if (!task) return;

      if (srcGroupKey) {
        const headEl = e.target.closest('.session-head');
        const groupEl = e.target.closest('.session-group') || headEl;
        const targetKey = (groupEl && groupEl.getAttribute('data-group-key')) || (headEl && (headEl.getAttribute('data-group-key') || headEl.getAttribute('data-drop-group-key')));
        if (!groupEl || !targetKey || targetKey === srcGroupKey) return;
        e.preventDefault();
        const mode = computeGroupDropMode(groupEl, headEl, e.clientY);
        if (moveDialogToTarget(task, srcGroupKey, targetKey, mode)) {
          persist();
        }
        return;
      }

      const row = e.target.closest('.step-row');
      const secHead = !row ? e.target.closest('.session-section-head[data-drop-section-id], .session-tail-head[data-drop-section-id], .session-tail-add[data-drop-section-id], .session-tail-dropzone[data-drop-section-id]') : null;
      const head = (!row && !secHead) ? e.target.closest('.session-head, [data-drop-group-key]') : null;
      if (!row && !secHead && !head) return;
      e.preventDefault();
      if (row) {
        const targetNodeId = row.getAttribute('data-node-id');
        const targetGroupKey = row.getAttribute('data-group-key');
        const mode = computeRowDropMode(row, e.clientY, e.clientX);
        if (wouldMoveStepIncreaseTopLevelTodosClient(task, srcId, targetNodeId, mode, targetGroupKey) && guardTopLevelTodoAddClient(task, {
          intentLabel: '准备移入草稿箱',
          canAttachAsChild: false
        })) {
          return;
        }
        if (moveStepToTarget(task, srcId, targetNodeId, mode, targetGroupKey)) {
          persist();
        }
      } else if (secHead) {
        const targetGroupKey = secHead.getAttribute('data-drop-group-key');
        const targetSectionId = secHead.getAttribute('data-drop-section-id');
        if (targetGroupKey && targetSectionId && moveStepToTarget(task, srcId, null, 'after', targetGroupKey, targetSectionId)) {
          setGroupExpandedState(targetGroupKey, true, task, srcId !== selectedNodeId);
          const dlgObj = (task.dialogs || []).find(d => d.id === targetGroupKey);
          const secObj = dlgObj && Array.isArray(dlgObj.sections) ? dlgObj.sections.find(s => s.id === targetSectionId) : null;
          if (secObj) {
            if (secObj.collapsed) delete secObj.collapsed;
          }
          persist();
        }
      } else if (head) {
        const targetGroupKey = head.getAttribute('data-drop-group-key');
        if (targetGroupKey && wouldMoveStepIncreaseTopLevelTodosClient(task, srcId, null, 'after', targetGroupKey) && guardTopLevelTodoAddClient(task, {
          intentLabel: '准备移入草稿箱',
          canAttachAsChild: false
        })) {
          return;
        }
        if (targetGroupKey && moveStepToTarget(task, srcId, null, 'after', targetGroupKey)) {
          setGroupExpandedState(targetGroupKey, true, task, srcId !== selectedNodeId);
          persist();
        }
      }
    });

    document.addEventListener('dragend', () => {
      draggingNodeId = null;
      draggingGroupKey = null;
      clearDragIndicators();
      notifyParentSidebarNodeDragEnd();
    });

    document.addEventListener('compositionstart', () => {
      isSidebarComposing = true;
    });

    document.addEventListener('compositionend', () => {
      isSidebarComposing = false;
      if (pendingSidebarStateMsg) {
        const queued = pendingSidebarStateMsg;
        pendingSidebarStateMsg = null;
        applySidebarStateUpdate(queued);
      }
      flushPendingWorkbenchModeRender();
    });

    document.addEventListener('change', (e) => {
      const cb = e.target;
      if (cb && cb.classList && cb.classList.contains('session-batch-cb')) {
        const gKey = cb.getAttribute('data-group-key') || '';
        const task = getActiveTask();
        if (task && gKey) {
          const dlg = (task.dialogs || []).find(d => d && d.id === gKey);
          if (isDialogBatchSelectable(dlg)) {
            if (cb.checked) batchSelectedDialogIds.add(gKey);
            else batchSelectedDialogIds.delete(gKey);
            render();
          }
        }
      }
    });

    document.addEventListener('dblclick', (e) => {
      if (batchSelectMode) return;
      const secEl = e.target.closest('[data-dbl-section-rename="true"]');
      if (secEl) {
        const gKey = secEl.getAttribute('data-group-key');
        const secId = secEl.getAttribute('data-section-id');
        if (!gKey || !secId) return;
        if (editingSectionTarget && editingSectionTarget.groupKey === gKey && editingSectionTarget.sectionId === secId) return;
        e.stopPropagation();
        openSectionInlineRename(gKey, secId);
        return;
      }
      const grpEl = e.target.closest('[data-dbl-group-rename="true"]');
      if (grpEl) {
        const gKey = grpEl.getAttribute('data-group-key');
        const task = getActiveTask();
        const gDlg = task && (task.dialogs || []).find(d => d.id === gKey);
        if (!gKey || editingGroupKey === gKey || !gDlg) return;
        e.stopPropagation();
        openGroupInlineEdit(gKey, 'group-title-input', 'title');
        return;
      }
      const titleEl = e.target.closest('[data-dbl-rename="true"]');
      if (!titleEl) return;
      const nId = titleEl.getAttribute('data-node-id');
      if (!nId || editingTitleNodeId === nId) return;
      e.stopPropagation();
      openNodeInlineRename(nId);
    });

    document.addEventListener('blur', (e) => {
      const clickedActionBtn = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-action]');
      const finishInline = (fn) => {
        if (clickedActionBtn) {
          setTimeout(fn, 80);
        } else {
          fn();
        }
      };
      if (e.target && e.target.id === 'row-title-inline-input') {
        const nId = e.target.getAttribute('data-node-id');
        const val = e.target.value;
        finishInline(() => {
          if (editingTitleNodeId === nId) commitNodeTitleEdit(nId, val);
        });
      } else if (e.target && e.target.id === 'section-title-input') {
        const gKey = e.target.getAttribute('data-group-key');
        const secId = e.target.getAttribute('data-section-id');
        const val = e.target.value;
        finishInline(() => {
          if (editingSectionTarget && editingSectionTarget.groupKey === gKey && editingSectionTarget.sectionId === secId) {
            commitSectionTitleEdit(gKey, secId, val);
          }
        });
      } else if (e.target && e.target.id === 'group-title-input' && editingGroupMode === 'title') {
        const gKey = e.target.getAttribute('data-group-key');
        const val = e.target.value;
        finishInline(() => {
          if (gKey && editingGroupKey === gKey && editingGroupMode === 'title') {
            commitGroupEdit(gKey, val, undefined, undefined);
          }
        });
      }
    }, true);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ctxMenu) {
        e.preventDefault();
        closeContextMenu();
        return;
      }
      if (e.key === 'Escape' && batchSelectMode && !editingGroupKey && !editingTitleNodeId && !editingSectionTarget) {
        e.preventDefault();
        exitBatchSelectMode();
        return;
      }
      if (e.target && e.target.id === 'section-title-input') {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          commitSectionTitleEdit(
            e.target.getAttribute('data-group-key'),
            e.target.getAttribute('data-section-id'),
            e.target.value
          );
        } else if (e.key === 'Escape') {
          e.preventDefault();
          editingSectionTarget = null;
          render();
        }
        return;
      }
      if (e.target && e.target.id === 'row-title-inline-input') {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitNodeTitleEdit(e.target.getAttribute('data-node-id'), e.target.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          editingTitleNodeId = null;
          render();
        }
        return;
      }
      if (e.target && (e.target.id === 'group-sid-input' || e.target.id === 'group-title-input')) {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          const tInp = document.getElementById('group-title-input');
          const sInp = document.getElementById('group-sid-input');
          commitGroupEdit(
            e.target.getAttribute('data-group-key'),
            tInp ? tInp.value : undefined,
            sInp ? sInp.value : undefined,
            undefined
          );
        } else if (e.key === 'Escape') {
          e.preventDefault();
          editingGroupKey = null;
          editingGroupMode = 'title';
          render();
        }
      }
    });

    document.addEventListener('scroll', (e) => {
      if (ctxMenu && (!e.target || !e.target.closest || !e.target.closest('#row-context-menu'))) {
        closeContextMenu();
      }
    }, true);

    window.addEventListener('blur', () => {
      isSidebarComposing = false;
      closeContextMenu();
      if (editingGroupKey && editingGroupMode !== 'title' && !isGroupSetupPanelDirtyClient(getActiveTask(), editingGroupKey)) {
        editingGroupKey = null;
        editingGroupMode = 'title';
        render();
      }
      if (pendingSidebarStateMsg) {
        const queued = pendingSidebarStateMsg;
        pendingSidebarStateMsg = null;
        applySidebarStateUpdate(queued);
      }
      flushPendingWorkbenchModeRender();
    });
    window.addEventListener('resize', () => {
      if (ctxMenu && Date.now() < drawerAnimatingUntil) {
        const menuEl = document.getElementById('row-context-menu');
        if (menuEl && typeof positionContextMenu === 'function') positionContextMenu(menuEl);
        return;
      }
      closeContextMenu();
    });

    function applySidebarStateUpdate(msg) {
      if (!msg || !msg.state) return;
      const activeEl = document.activeElement;
      const prevActiveTaskId = state && state.activeTaskId;
      const taskSwitched = Boolean(prevActiveTaskId && msg.state && msg.state.activeTaskId && prevActiveTaskId !== msg.state.activeTaskId);

      const snap = (
        activeEl &&
        activeEl.id &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')
      )
        ? {
            id: activeEl.id,
            value: activeEl.value,
            start: typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null,
            end: typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null
          }
        : null;
      const groupDraftSnap = editingGroupKey ? {
        title: document.getElementById('group-title-input')?.value,
        sid: document.getElementById('group-sid-input')?.value
      } : null;
      const secDraftVal = editingSectionTarget ? document.getElementById('section-title-input')?.value : undefined;
      closeContextMenu();
      if (draggingNodeId) {
        draggingNodeId = null;
        clearDragIndicators();
        notifyParentSidebarNodeDragEnd();
      }
      state = msg.state;
      if (taskSwitched) {
        sessionFilterTab = 'active';
        unimportedNewSessionCount = 0;
        hasBoundAgyProject = false;
        resetGroupCollapseSets();
        editingGroupKey = null;
        editingGroupMode = 'title';
        editingSectionTarget = null;
        selectedNodeId = null;
        sidebarLiveMetaByDialogId = {};
        sidebarLiveMetaTaskId = '';
      }
      render();
      scheduleSidebarLiveMetaRequest(60);
      if (groupDraftSnap && editingGroupKey) {
        const tNext = document.getElementById('group-title-input');
        const sNext = document.getElementById('group-sid-input');
        if (tNext && typeof groupDraftSnap.title === 'string') tNext.value = groupDraftSnap.title;
        if (sNext && typeof groupDraftSnap.sid === 'string') sNext.value = groupDraftSnap.sid;
      }
      if (typeof secDraftVal === 'string' && editingSectionTarget) {
        const secNext = document.getElementById('section-title-input');
        if (secNext) secNext.value = secDraftVal;
      }
      if (snap) {
        const nextEl = document.getElementById(snap.id);
        if (nextEl) {
          nextEl.value = snap.value;
          nextEl.focus({ preventScroll: true });
          if (snap.start !== null && snap.end !== null && typeof nextEl.setSelectionRange === 'function') {
            try { nextEl.setSelectionRange(snap.start, snap.end); } catch {}
          }
        }
      }
    }

    function triggerQuickRecordTodoForTask(task) {
      if (!task) return;
      if (task.archived) {
        showToast('当前主题已归档，请先取消归档后再新建草稿');
        return;
      }
      ensureFlatNodes(task);
      ensureTaskDialogsClient(task);
      const { groupMap, map } = indexSessionGroups(task);
      const selEntry = selectedNodeId ? map.get(selectedNodeId) : null;
      let targetDlg = null;
      if (selEntry && selEntry.isTopic && selEntry.dialog && !selEntry.dialog.archived) {
        targetDlg = selEntry.dialog;
      } else {
        targetDlg = findOrCreateClientTopicInbox(task);
      }
      if (guardTopLevelTodoAddClient(task, {
        intentLabel: '准备新建草稿',
        dialogId: targetDlg ? targetDlg.id : undefined
      })) {
        return;
      }
      const g = targetDlg ? groupMap.get(targetDlg.id) : null;
      const gEntries = g ? (g.allEntries || g.entries || []) : [];
      const targetKind = targetDlg ? resolveGroupKind(targetDlg) : 'dialog';
      const isTopicTarget = targetKind === 'topic';
      const targetSecs = (!isTopicTarget && targetDlg && Array.isArray(targetDlg.sections)) ? targetDlg.sections : [];
      const targetSecId = targetSecs.length > 0 ? targetSecs[targetSecs.length - 1].id : '';
      const n = createClientNode({
        title: '',
        growthKind: isTopicTarget ? 'main' : (gEntries.length > 0 ? 'bundle' : 'main'),
        status: 'draft',
        dialogId: targetDlg ? targetDlg.id : '',
        ...(targetSecId ? { sectionId: targetSecId } : {}),
        dialogMode: 'inherit',
        sessionId: isTopicTarget ? '' : (targetDlg ? targetDlg.sessionId : (task.rootSessionId || ''))
      });
      const lastId = gEntries.length ? gEntries[gEntries.length - 1].node.id : '';
      const lastIdx = lastId ? task.nodes.findIndex(x => x.id === lastId) : -1;
      if (lastIdx !== -1) task.nodes.splice(lastIdx + 1, 0, n);
      else task.nodes.push(n);
      if (targetDlg) {
        setGroupExpandedState(targetDlg.id, true, task);
      }
      persist(true);
      notifySelection(n.id, true);
    }

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'triggerQuickRecordTodo') {
        const curTask = getActiveTask();
        if (curTask && !curTask.archived) {
          triggerQuickRecordTodoForTask(curTask);
        }
        return;
      }
      if (msg.type === 'workbenchModeSync') {
        const nextMode = msg.mode === 'drafts' ? 'drafts' : 'sessions';
        const nextWide = Boolean(msg.wide);
        const nextPinned = Boolean(msg.pinned);
        const modeChanged = nextMode !== workbenchMode;
        const wideChanged = nextWide !== workbenchWide;
        const pinnedChanged = nextPinned !== workbenchInspectPinned;
        workbenchMode = nextMode;
        workbenchWide = nextWide;
        workbenchInspectPinned = nextPinned;
        if (workbenchMode === 'drafts' && batchSelectMode) {
          batchSelectMode = false;
          batchSelectedDialogIds.clear();
          batchSelectTaskId = '';
        }
        if (modeChanged && msg.endEditing) {
          editingTitleNodeId = null;
          editingGroupKey = null;
          editingGroupMode = 'title';
          editingSectionTarget = null;
        }
        syncWorkbenchBodyClasses();
        if (modeChanged) {
          pendingWorkbenchModeRender = true;
          if (isSidebarComposing || editingTitleNodeId || editingGroupKey || editingSectionTarget) {
            return;
          }
          flushPendingWorkbenchModeRender();
        } else if (wideChanged || pinnedChanged) {
          // Same DOM & visual grammar in both centered and drawer-open states: no full re-render flicker!
          drawerAnimatingUntil = Date.now() + 360;
          hideSidebarHoverTip();
        }
        return;
      }
      if (msg.__acpRefreshSidebarMeta) {
        if (Date.now() - sidebarLiveMetaLastReqAt > 3000) {
          scheduleSidebarLiveMetaRequest(80);
        }
        return;
      }
      if (msg.type === 'taskModulesHealthResult') {
        const tid = String(msg.taskId || '').trim();
        if (!tid || !msg.health) return;
        moduleHealthByTaskId[tid] = msg.health;
        const activeTask = getActiveTask();
        if (activeTask && activeTask.id === tid) {
          updateSidebarAttachBadgesForTask(activeTask);
        }
        return;
      }
      if (msg.type === 'nodeTextPatched') {
        if (window.__acpPerfCounters) {
          window.__acpPerfCounters.nodeTextPatchCount += 1;
        }
        const patched = applyNodeTextPatchToStateClient(state, msg);
        if (!patched) return;
        const activeTask = getActiveTask();
        if (
          activeTask &&
          patched.task.id === activeTask.id &&
          patched.field === 'promptText' &&
          editingTitleNodeId !== patched.node.id &&
          !(patched.node.title || '').trim()
        ) {
          const rowEl = document.querySelector('.step-row[data-node-id="' + CSS.escape(patched.node.id) + '"]');
          const titleEl = rowEl ? rowEl.querySelector('.row-title') : null;
          if (titleEl) {
            const nextDisplay = getNodeDisplayTitle(patched.node);
            if (titleEl.textContent !== nextDisplay) {
              titleEl.textContent = nextDisplay;
            }
            const totalAttCount = getSidebarFileAttachmentCount(activeTask, patched.node);
            const hasFirstLine = Boolean(extractPromptFirstLine(patched.node.promptText)) || totalAttCount > 0;
            titleEl.classList.toggle('is-auto-empty', !hasFirstLine);
          }
        }
        return;
      }
      if (msg.type === 'stateUpdate') {
        if (window.__acpPerfCounters) {
          window.__acpPerfCounters.stateUpdateCount += 1;
        }
        if (msg.sourceId && msg.sourceId === VIEW_ID) return;
        if (isSidebarComposing) {
          pendingSidebarStateMsg = msg;
          return;
        }
        applySidebarStateUpdate(msg);
      } else if (msg.type === 'toggleSearch') {
        requestQuickSearchFromSidebar();
      } else if (msg.type === 'selectionUpdate') {
        const prevFocusDlg = activeFocusedDialogId;
        activeFocusedDialogId = '';
        if (selectedNodeId === msg.nodeId) {
          if (prevFocusDlg) applyDialogFocusInPlace('');
          return;
        }
        if (editingTitleNodeId || editingGroupKey || editingSectionTarget) {
          selectedNodeId = msg.nodeId;
          return;
        }
        selectedNodeId = msg.nodeId;
        if (!applySelectionInPlace(selectedNodeId, { clearDialogFocus: true })) render();
      } else if (msg.type === 'syncFocusFromRight') {
        if (isSidebarComposing || editingTitleNodeId || editingGroupKey || editingSectionTarget) {
          if (msg.kind === 'detail' && msg.nodeId) {
            selectedNodeId = msg.nodeId;
            activeFocusedDialogId = '';
          } else if (msg.kind === 'dialog' && msg.dialogId) {
            activeFocusedDialogId = msg.dialogId;
          }
          return;
        }
        const targetTask = (msg.taskId ? state.tasks.find(t => t.id === msg.taskId) : null) || getActiveTask();
        if (msg.kind === 'detail' && msg.nodeId) {
          if (targetTask) focusNodeInSidebar(targetTask, msg.nodeId, { silent: true, flash: false });
          else { activeFocusedDialogId = ''; selectedNodeId = msg.nodeId; render(); }
        } else if (msg.kind === 'dialog' && msg.dialogId) {
          if (targetTask) focusSessionGroupInSidebar(targetTask, msg.dialogId, { silent: true, flash: false, keepCollapsed: true });
          else { activeFocusedDialogId = msg.dialogId; render(); }
        } else if (activeFocusedDialogId) {
          activeFocusedDialogId = '';
          if (!applyDialogFocusInPlace('')) render();
        }
      } else if (msg.type === 'locateNodeInSidebar') {
        const targetTask = (msg.taskId ? state.tasks.find(t => t.id === msg.taskId) : null) || getActiveTask();
        if (targetTask && msg.nodeId) {
          focusNodeInSidebar(targetTask, msg.nodeId);
        }
      } else if (msg.type === 'locateDialogInSidebar') {
        const targetTask = (msg.taskId ? state.tasks.find(t => t.id === msg.taskId) : null) || getActiveTask();
        if (targetTask && msg.dialogId) {
          focusSessionGroupInSidebar(targetTask, msg.dialogId);
        }
      } else if (msg.type === 'selectNodeFromHost') {
        if (msg.nodeId) {
          selectedNodeId = msg.nodeId;
          if (!applySelectionInPlace(selectedNodeId, { clearDialogFocus: true })) render();
        }
      } else if (msg.type === 'outlineJobsUpdate') {
        const nextMap = {};
        for (const item of (Array.isArray(msg.jobs) ? msg.jobs : [])) {
          if (item && item.dialogId) nextMap[item.dialogId] = item;
        }
        outlineJobsByDialogId = nextMap;
        // Preserve active IME, inline editing, or open context menu
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        const isTyping = isSidebarComposing || activeTag === 'INPUT' || activeTag === 'TEXTAREA';
        if (!ctxMenu && !isTyping && !editingGroupKey && !editingTitleNodeId && !editingSectionTarget) {
          render();
        }
      } else if (msg.type === 'recentLocalSessionsResult') {
        if (editingGroupKey && (!msg.groupKey || msg.groupKey === recentLocalSessionsGroupKey)) {
          const activeId = document.activeElement && document.activeElement.id ? document.activeElement.id : '';
          const draftSid = document.getElementById('group-sid-input')?.value;
          recentLocalSessions = Array.isArray(msg.sessions) ? msg.sessions : [];
          recentLocalSessionsHasBoundProject = Boolean(msg.hasBoundProject);
          recentLocalSessionBoundProjectNames = Array.isArray(msg.boundProjectNames) ? msg.boundProjectNames : [];
          recentLocalSessionsLoading = false;
          render();
          const sEl = document.getElementById('group-sid-input');
          if (sEl && typeof draftSid === 'string') sEl.value = draftSid;
          refreshLocalSessionPicker();
          if (activeId) document.getElementById(activeId)?.focus({ preventScroll: true });
        }
      } else if (msg.type === 'focusImportedDialog') {
        const task = getActiveTask();
        const targetDlgId = typeof msg.dialogId === 'string' ? msg.dialogId.trim() : '';
        const targetNodeId = typeof msg.nodeId === 'string' ? msg.nodeId.trim() : '';
        if (task && targetDlgId) {
          const targetDlg = (task.dialogs || []).find(d => d && d.id === targetDlgId);
          if (targetDlg && resolveGroupKind(targetDlg) !== 'topic') {
            if (workbenchMode !== 'sessions') {
              workbenchMode = 'sessions';
              try {
                window.parent.postMessage({ __acpSwitchWorkspaceMode: true, mode: 'sessions', openInspector: false }, '*');
              } catch {}
            }
            if (targetDlg.archived && sessionFilterTab !== 'archived') {
              sessionFilterTab = 'archived';
              archivedTrayExpanded = true;
            } else if (!targetDlg.archived && sessionFilterTab === 'archived') {
              sessionFilterTab = 'active';
              archivedTrayExpanded = false;
            }
          }
          activeFocusedDialogId = '';
          setGroupExpandedState(targetDlgId, true, task);
          if (targetNodeId) selectedNodeId = targetNodeId;
          render();
          requestAnimationFrame(() => {
            const targetEl = targetNodeId
              ? document.querySelector('.step-row[data-node-id="' + CSS.escape(targetNodeId) + '"]')
              : document.querySelector('.session-head[data-group-key="' + CSS.escape(targetDlgId) + '"]');
            if (targetEl && typeof targetEl.scrollIntoView === 'function') {
              targetEl.scrollIntoView({ block: 'nearest' });
            }
          });
        }
        scheduleSidebarLiveMetaRequest(60);
      } else if (msg.type === 'sidebarLiveMeta') {
        const task = getActiveTask();
        if (task && (!msg.taskId || msg.taskId === task.id)) {
          sidebarLiveMetaTaskId = task.id;
          sidebarLiveMetaByDialogId = (msg.byDialogId && typeof msg.byDialogId === 'object') ? msg.byDialogId : {};
          if (typeof msg.unimportedNewSessionCount === 'number') {
            unimportedNewSessionCount = Math.max(0, msg.unimportedNewSessionCount);
          }
          if (typeof msg.hasBoundAgyProject === 'boolean') {
            hasBoundAgyProject = msg.hasBoundAgyProject;
          }
          applySidebarLiveMetaInPlace(task);
        }
      } else if (msg.type === 'archiveSessionsApplied') {
        const ids = Array.isArray(msg.archivedIds) ? msg.archivedIds : [];
        if (ids.length > 0) {
          const idSet = new Set(ids);
          if (editingGroupKey && idSet.has(editingGroupKey)) {
            editingGroupKey = null;
            editingGroupMode = 'title';
          }
          if (activeFocusedDialogId && idSet.has(activeFocusedDialogId)) {
            activeFocusedDialogId = '';
          }
          ids.forEach(k => expandedArchivedGroups.delete(k));
          render();
        }
      } else if (msg.type === 'toastMessage') {
        showToast(msg.text || '');
      }
    });

    // Restrained hover tooltip (650ms dwell + move reset + scroll cooldown so sweeping cursor never distracts)
    const HOVER_TIP_DELAY_MS = 650;
    const sidebarHoverTipEl = document.getElementById('sidebar-hover-tip');
    let hoverTipTarget = null;
    let hoverTipTimer = null;
    let hoverTipVisible = false;
    let hoverTipScrollCooldownUntil = 0;
    let hoverTipLastMoveX = -1;
    let hoverTipLastMoveY = -1;

    function scheduleSidebarHoverTip(el) {
      if (hoverTipTimer) {
        clearTimeout(hoverTipTimer);
        hoverTipTimer = null;
      }
      hoverTipTimer = setTimeout(() => {
        hoverTipTimer = null;
        if (
          hoverTipTarget !== el ||
          ctxMenu ||
          draggingNodeId ||
          draggingGroupKey ||
          batchSelectMode ||
          editingTitleNodeId ||
          editingGroupKey ||
          editingSectionTarget ||
          Date.now() < hoverTipScrollCooldownUntil
        ) return;
        const latestTip = (el.getAttribute('data-hover-tip') || '').trim();
        if (latestTip) positionAndShowSidebarHoverTip(el, latestTip);
      }, HOVER_TIP_DELAY_MS);
    }

    function hideSidebarHoverTip() {
      if (hoverTipTimer) {
        clearTimeout(hoverTipTimer);
        hoverTipTimer = null;
      }
      hoverTipTarget = null;
      hoverTipVisible = false;
      if (sidebarHoverTipEl) {
        sidebarHoverTipEl.classList.remove('is-visible');
        sidebarHoverTipEl.classList.add('hidden');
      }
    }

    function positionAndShowSidebarHoverTip(target, text) {
      if (!sidebarHoverTipEl || !target || !text || !target.isConnected) return;
      sidebarHoverTipEl.textContent = text;
      sidebarHoverTipEl.classList.remove('hidden');
      sidebarHoverTipEl.style.left = '8px';
      sidebarHoverTipEl.style.top = '0px';
      const rect = target.getBoundingClientRect();
      const tipRect = sidebarHoverTipEl.getBoundingClientRect();
      const vw = window.innerWidth || 320;
      const vh = window.innerHeight || 600;
      const left = Math.max(6, Math.min(rect.left + 4, vw - tipRect.width - 6));
      let top = rect.bottom + 5;
      if (top + tipRect.height + 6 > vh && rect.top - tipRect.height - 5 >= 4) {
        top = rect.top - tipRect.height - 5;
      }
      sidebarHoverTipEl.style.left = Math.round(left) + 'px';
      sidebarHoverTipEl.style.top = Math.round(top) + 'px';
      sidebarHoverTipEl.classList.add('is-visible');
      hoverTipVisible = true;
    }

    function applySidebarLiveMetaInPlace(task) {
      if (!task) return;
      const indexRes = indexSessionGroups(task);
      const prevRenderCache = __renderCache;
      __renderCache = { task, indexRes, unsecMemo: new Map() };
      try {
      const { activeGroups, archivedGroups } = indexRes;
      const allGroups = [...(activeGroups || []), ...(archivedGroups || [])];
      const groupElByKey = new Map();
      const headElByKey = new Map();
      const rowTitleByNodeId = new Map();
      document.querySelectorAll('.session-group[data-group-key]').forEach((el) => {
        const k = el.getAttribute('data-group-key') || '';
        if (k && !groupElByKey.has(k)) groupElByKey.set(k, el);
      });
      document.querySelectorAll('.session-head[data-group-key]').forEach((el) => {
        const k = el.getAttribute('data-group-key') || '';
        if (k && !headElByKey.has(k)) headElByKey.set(k, el);
      });
      document.querySelectorAll('.step-row[data-node-id]').forEach((rowEl) => {
        const nid = rowEl.getAttribute('data-node-id') || '';
        if (!nid) return;
        const titleEl = rowEl.querySelector('.row-title');
        if (titleEl && !rowTitleByNodeId.has(nid)) rowTitleByNodeId.set(nid, titleEl);
      });
      for (const g of allGroups) {
        if (!g) continue;
        const gLiveMeta = (g.key && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[g.key] : null;
        const outlineJob = (!g.isTopic && g.key) ? outlineJobsByDialogId[g.key] : null;
        const isClientArch = isClientArchivedGroup(g, gLiveMeta);
        const groupEl = groupElByKey.get(g.key) || null;
        if (groupEl) {
          groupEl.classList.toggle('is-client-archived', isClientArch);
        }
        const headEl = headElByKey.get(g.key) || null;
        if (headEl && editingGroupKey !== g.key) {
          headEl.querySelectorAll('.session-client-arch-pill, .session-sidechat-pill, .session-unsynced-pill, .session-unsectioned-pill').forEach(el => el.remove());
        }
        if (!g.isTopic && groupEl && editingGroupKey !== g.key) {
          const isCollapsedNow = groupEl.classList.contains('is-collapsed');
          const unsyncedCount = getGroupUnsyncedCount(g, gLiveMeta);
          if (isCollapsedNow) {
            const previewWrap = groupEl.querySelector('.session-collapsed-preview');
            const mainSlot = groupEl.querySelector('.session-collapsed-preview-main');
            if (mainSlot) {
              const previewInfo = buildCollapsedPreviewMainInfo(g, gLiveMeta);
              if (mainSlot.innerHTML !== previewInfo.html) {
                mainSlot.innerHTML = previewInfo.html;
              }
              if (previewWrap) {
                let doneForTip = 0;
                (g.allEntries || []).forEach((e) => {
                  if (e && e.node && e.node.status === 'done') doneForTip += 1;
                });
                const nextPreviewTip = previewInfo.tip || buildRoundsTipText(g, doneForTip, gLiveMeta);
                if (previewWrap.getAttribute('title') !== nextPreviewTip) {
                  previewWrap.setAttribute('title', nextPreviewTip);
                }
              }
            }
            const statusSlot = groupEl.querySelector('.session-collapsed-preview-status');
            if (statusSlot) {
              const nextStatusHtml = buildCollapsedPreviewStatusHtml(g, gLiveMeta, outlineJob);
              if (statusSlot.innerHTML !== nextStatusHtml) {
                statusSlot.innerHTML = nextStatusHtml;
              }
            }
          } else {
            const rowsEl = groupEl.querySelector('.session-rows');
            if (rowsEl) {
              const existingUnsecTip = rowsEl.querySelector('.session-expanded-tip.is-unsectioned');
              const needUnsecTip = !outlineJob && isUnsectionedGroup(g, gLiveMeta);
              if (needUnsecTip) {
                const expectedText = buildExpandedUnsectionedTipText(g, gLiveMeta);
                if (existingUnsecTip) {
                  if (existingUnsecTip.textContent !== expectedText) existingUnsecTip.textContent = expectedText;
                } else {
                  const btn = document.createElement('button');
                  btn.type = 'button';
                  btn.className = 'session-expanded-tip is-unsectioned';
                  btn.setAttribute('data-action', 'auto-outline-group');
                  btn.setAttribute('data-group-key', g.key);
                  btn.title = '点击立即进行 Session 整理（重命名标题、短标题与按需分段，不改原指令正文）';
                  btn.textContent = expectedText;
                  rowsEl.insertBefore(btn, rowsEl.firstChild);
                }
              } else if (existingUnsecTip) {
                existingUnsecTip.remove();
              }

              const existingUnsyncTip = rowsEl.querySelector('.session-expanded-tip.is-unsynced');
              if (unsyncedCount > 0) {
                const expectedHtml = '<span class="unsynced-dot" aria-hidden="true"></span>原对话有 ' + unsyncedCount + ' 轮新指令 · 补录';
                if (existingUnsyncTip) {
                  if (existingUnsyncTip.innerHTML !== expectedHtml) existingUnsyncTip.innerHTML = expectedHtml;
                } else {
                  const btn = document.createElement('button');
                  btn.type = 'button';
                  btn.className = 'session-expanded-tip is-unsynced';
                  btn.setAttribute('data-action', 'sync-group-prompts');
                  btn.setAttribute('data-group-key', g.key);
                  btn.title = '点击查看并补录原对话中的新指令';
                  btn.innerHTML = expectedHtml;
                  const dropzone = rowsEl.querySelector('.session-tail-dropzone');
                  if (dropzone) rowsEl.insertBefore(btn, dropzone);
                  else rowsEl.appendChild(btn);
                }
              } else if (existingUnsyncTip) {
                existingUnsyncTip.remove();
              }
            }
          }
        }
        const badgeEl = headEl ? headEl.querySelector('.session-rounds-badge') : null;
        if (badgeEl && !g.isTopic) {
          let doneCount = 0;
          (g.allEntries || []).forEach((e) => {
            if (e && e.node && e.node.status === 'done') doneCount += 1;
          });
          const load = getGroupContextLoad(g, gLiveMeta);
          const nextText = buildRoundsBadgeText(g, load);
          const nextTitle = buildRoundsTipText(g, doneCount, gLiveMeta);
          const nextClass = 'session-rounds-badge' + (load ? (' is-load-' + load.level) : '');
          if (badgeEl.textContent !== nextText) badgeEl.textContent = nextText;
          if (badgeEl.getAttribute('title') !== nextTitle) badgeEl.setAttribute('title', nextTitle);
          if (badgeEl.className !== nextClass) badgeEl.className = nextClass;
        }
        const headTip = buildGroupHoverTipText(g);
        const headToggle = headEl ? headEl.querySelector('.session-toggle') : null;
        if (headToggle) {
          headToggle.setAttribute('data-hover-tip', headTip);
          if (hoverTipVisible && hoverTipTarget === headToggle && headTip) {
            positionAndShowSidebarHoverTip(headToggle, headTip);
          }
        }
        const cardMain = headEl ? headEl.querySelector('.session-card-main') : null;
        if (cardMain) {
          cardMain.setAttribute('data-hover-tip', headTip);
          if (hoverTipVisible && hoverTipTarget === cardMain && headTip) {
            positionAndShowSidebarHoverTip(cardMain, headTip);
          }
        }
        const entries = g.allEntries || g.entries || [];
        for (const entry of entries) {
          if (!entry || !entry.node) continue;
          const rowTitle = rowTitleByNodeId.get(entry.node.id) || null;
          if (rowTitle) {
            const rTip = buildNodeHoverTipText(entry.node, g);
            rowTitle.setAttribute('data-hover-tip', rTip);
            if (hoverTipVisible && hoverTipTarget === rowTitle && rTip) {
              positionAndShowSidebarHoverTip(rowTitle, rTip);
            }
          }
        }
      }
      if (
        !editingGroupKey &&
        !editingTitleNodeId &&
        !editingSectionTarget &&
        !ctxMenu &&
        !draggingNodeId &&
        !draggingGroupKey
      ) {
        const listContainerEl = document.querySelector('.tree-scroll-inner') || document.querySelector('.tree-scroll');
        const dividerEl = listContainerEl ? listContainerEl.querySelector('.sidebar-sessions-divider') : null;
        if (listContainerEl) {
          const sortedActiveSessions = sortSessionGroupsByRecentActivityClient(
            (activeGroups || []).filter(g => g && !g.isTopic),
            sidebarLiveMetaByDialogId
          );
          const currentEls = Array.from(listContainerEl.children).filter(
            el => el.classList && el.classList.contains('session-group') && !el.classList.contains('is-topic') && !el.classList.contains('is-archived')
          );
          const visibleKeySet = new Set(currentEls.map(el => el.getAttribute('data-group-key') || ''));
          const desiredKeys = sortedActiveSessions.map(g => g.key).filter(k => visibleKeySet.has(k));
          const currentKeys = currentEls.map(el => el.getAttribute('data-group-key') || '');
          const orderChanged = desiredKeys.length === currentKeys.length && desiredKeys.some((k, i) => k !== currentKeys[i]);
          if (orderChanged) {
            const elByKey = new Map(currentEls.map(el => [el.getAttribute('data-group-key') || '', el]));
            if (dividerEl) {
              let anchor = dividerEl;
              for (const key of desiredKeys) {
                const el = elByKey.get(key);
                if (!el) continue;
                if (anchor.nextElementSibling !== el) {
                  listContainerEl.insertBefore(el, anchor.nextElementSibling);
                }
                anchor = el;
              }
            } else {
              let insertBeforeRef = currentEls[0] || null;
              for (let i = desiredKeys.length - 1; i >= 0; i--) {
                const el = elByKey.get(desiredKeys[i]);
                if (!el) continue;
                listContainerEl.insertBefore(el, insertBeforeRef);
                insertBeforeRef = el;
              }
            }
          }
        }
        const archivedListEl = archivedTrayExpanded ? document.querySelector('.archived-list') : null;
        if (archivedListEl) {
          const sortedArchivedSessions = sortSessionGroupsByRecentActivityClient(
            (archivedGroups || []).filter(g => g && !g.isTopic),
            sidebarLiveMetaByDialogId
          );
          const desiredArchKeys = sortedArchivedSessions.map(g => g.key);
          const currentArchEls = Array.from(archivedListEl.children).filter(
            el => el.classList && el.classList.contains('session-group') && !el.classList.contains('is-topic')
          );
          const currentArchKeys = currentArchEls.map(el => el.getAttribute('data-group-key') || '');
          const archOrderChanged = desiredArchKeys.length === currentArchKeys.length && desiredArchKeys.some((k, i) => k !== currentArchKeys[i]);
          if (archOrderChanged) {
            const elByKey = new Map(currentArchEls.map(el => [el.getAttribute('data-group-key') || '', el]));
            const firstSessionRef = currentArchEls[0] || null;
            let insertBeforeRef = firstSessionRef;
            for (let i = desiredArchKeys.length - 1; i >= 0; i--) {
              const el = elByKey.get(desiredArchKeys[i]);
              if (!el) continue;
              archivedListEl.insertBefore(el, insertBeforeRef);
              insertBeforeRef = el;
            }
          }
        }
      }
      const triageSlot = document.getElementById('session-triage-band-slot');
      if (
        triageSlot &&
        !batchSelectMode &&
        !editingGroupKey &&
        !editingSectionTarget &&
        !ctxMenu &&
        !draggingNodeId &&
        !draggingGroupKey
      ) {
        const nextTriage = buildSessionTriageBandInfo(task, indexRes);
        if (triageSlot.getAttribute('data-meta-sig') !== nextTriage.sig) {
          triageSlot.setAttribute('data-meta-sig', nextTriage.sig);
          triageSlot.innerHTML = nextTriage.html;
        }
      }
      const nextFilterCounts = buildBoardFilterCounts(task, indexRes);
      const cntActiveEl = document.getElementById('filter-cnt-active');
      if (cntActiveEl && cntActiveEl.textContent !== String(nextFilterCounts.activeCount)) {
        cntActiveEl.textContent = String(nextFilterCounts.activeCount);
      }
      const cntPendingEl = document.getElementById('filter-cnt-pending');
      if (cntPendingEl && cntPendingEl.textContent !== String(nextFilterCounts.pendingCount)) {
        cntPendingEl.textContent = String(nextFilterCounts.pendingCount);
      }
      const cntArchivedEl = document.getElementById('filter-cnt-archived');
      if (cntArchivedEl && cntArchivedEl.textContent !== String(nextFilterCounts.archivedCount)) {
        cntArchivedEl.textContent = String(nextFilterCounts.archivedCount);
      }
      const metaActionsSlot = document.getElementById('sidebar-sessions-meta-actions');
      if (
        metaActionsSlot &&
        !editingGroupKey &&
        !editingSectionTarget &&
        !ctxMenu &&
        !draggingNodeId &&
        !draggingGroupKey
      ) {
        const { sig: nextMetaSig, html: nextMetaHtml } = buildSessionsDividerMetaActions(task, activeGroups);
        if (metaActionsSlot.getAttribute('data-meta-sig') !== nextMetaSig) {
          metaActionsSlot.setAttribute('data-meta-sig', nextMetaSig);
          metaActionsSlot.innerHTML = nextMetaHtml;
        }
      }
      if (batchSelectMode) {
        const { unsyncedIds, unsectionedIds } = getTaskBatchPendingDialogs(task, indexRes, { scope: 'visible' });
        const batchUnsyncedBtn = document.getElementById('batch-filter-unsynced-btn');
        if (batchUnsyncedBtn) {
          batchUnsyncedBtn.textContent = unsyncedIds.length > 0 ? ('选补录 ' + unsyncedIds.length) : '选补录';
          batchUnsyncedBtn.title = unsyncedIds.length > 0 ? ('一键勾中有新指令待补录的 ' + unsyncedIds.length + ' 个对话') : '一键勾中有新指令待补录的对话';
        }
        const batchUnsectionedBtn = document.getElementById('batch-filter-unsectioned-btn');
        if (batchUnsectionedBtn) {
          batchUnsectionedBtn.textContent = unsectionedIds.length > 0 ? ('选未整理 ' + unsectionedIds.length) : '选未整理';
          batchUnsectionedBtn.title = unsectionedIds.length > 0 ? ('一键勾中尚未整理的 ' + unsectionedIds.length + ' 个对话') : '一键勾中尚未整理的对话';
        }
        const batchArchiveBtn = document.querySelector('.batch-topbar-actions [data-action="run-batch-archive"]');
        if (batchArchiveBtn) {
          const selArchiveDlgs = (task.dialogs || []).filter(d => d && batchSelectedDialogIds.has(d.id) && isDialogBatchSelectable(d) && !d.archived);
          const selArchCount = selArchiveDlgs.length;
          const selArchUnsec = selArchiveDlgs.filter(d => {
            const dNodesAll = (task.nodes || []).filter(n => n && n.dialogId === d.id);
            const dNodes = getOrganizableDialogNodesClient(dNodesAll);
            const dMeta = (d.id && sidebarLiveMetaByDialogId) ? sidebarLiveMetaByDialogId[d.id] : null;
            const dUnsynced = (dMeta && dMeta.found && typeof dMeta.unsyncedPromptCount === 'number' && dMeta.unsyncedPromptCount > 0)
              ? dMeta.unsyncedPromptCount
              : 0;
            return isUnorganizedDialog(d, dNodes.length, { nodeIds: dNodes.map(n => n.id), sectionedNodeIds: getDialogSectionedNodeIds(d, dNodes), unsyncedPromptCount: dUnsynced });
          }).length;
          const nextArchLabel = selArchCount === 0
            ? '📦 归档选中'
            : (selArchUnsec > 0 ? ('📦 整理并归档 (' + selArchCount + ')') : ('📦 归档选中 (' + selArchCount + ')'));
          const nextArchTitle = selArchCount === 0
            ? '请先勾选至少 1 个未归档的对话'
            : (selArchUnsec > 0
              ? ('一键归档所选 ' + selArchCount + ' 个未归档对话；其中 ' + selArchUnsec + ' 个未整理将自动完成 Session 整理并应用后再归档')
              : ('一键归档所选 ' + selArchCount + ' 个对话（收进底部已归档抽屉，随时可还原）'));
          if (batchArchiveBtn.textContent !== nextArchLabel) batchArchiveBtn.textContent = nextArchLabel;
          if (batchArchiveBtn.title !== nextArchTitle) batchArchiveBtn.title = nextArchTitle;
        }
      }
      const archPendingSlot = document.getElementById('archived-tray-pending-slot');
      if (archPendingSlot) {
        const nextArchText = archivedGroups.length > 0 ? buildArchivedPendingSummaryText(task, indexRes) : '';
        const nextArchTip = archivedGroups.length > 0 ? buildArchivedPendingSummaryTooltip(task, indexRes) : '';
        if (nextArchText) {
          if (archPendingSlot.textContent !== nextArchText) archPendingSlot.textContent = nextArchText;
          if (archPendingSlot.title !== nextArchTip) archPendingSlot.title = nextArchTip;
          archPendingSlot.style.display = '';
        } else {
          archPendingSlot.textContent = '';
          archPendingSlot.title = '';
          archPendingSlot.style.display = 'none';
        }
      }
      const archQuickSlot = document.getElementById('archived-tray-quick-slot');
      if (archQuickSlot) {
        const nextQuickHtml = archivedGroups.length > 0 && !archivedTrayExpanded
          ? buildArchivedTrayQuickSyncHtml(task, indexRes)
          : '';
        if (archQuickSlot.innerHTML !== nextQuickHtml) {
          archQuickSlot.innerHTML = nextQuickHtml;
        }
      }
      const archMetaSlot = document.getElementById('archived-meta-actions');
      if (archMetaSlot && archivedTrayExpanded) {
        const nextArchToolbarHtml = buildArchivedListToolbarActionsHtml(task, indexRes);
        if (archMetaSlot.innerHTML !== nextArchToolbarHtml) {
          archMetaSlot.innerHTML = nextArchToolbarHtml;
        }
      }
      const archivedSlot = document.getElementById('archived-section-slot');
      if (
        archivedSlot &&
        !batchSelectMode &&
        !editingGroupKey &&
        !editingSectionTarget &&
        !ctxMenu &&
        !draggingNodeId &&
        !draggingGroupKey
      ) {
        const clientArchivedKeys = getClientArchivedGroupKeys(task);
        const nextSig = getArchivedSectionSignature(archivedGroups, clientArchivedKeys, task);
        if (archivedSlot.getAttribute('data-meta-sig') !== nextSig) {
          archivedSlot.setAttribute('data-meta-sig', nextSig);
          archivedSlot.innerHTML = buildArchivedSectionHtml(task, indexRes);
        }
      }
      } finally {
        __renderCache = prevRenderCache;
      }
    }

    document.addEventListener('mouseover', (e) => {
      if (
        ctxMenu ||
        draggingNodeId ||
        draggingGroupKey ||
        batchSelectMode ||
        editingTitleNodeId ||
        editingGroupKey ||
        editingSectionTarget ||
        Date.now() < hoverTipScrollCooldownUntil
      ) {
        hideSidebarHoverTip();
        return;
      }
      const el = e.target && e.target.closest ? e.target.closest('[data-hover-tip]') : null;
      if (!el) {
        if (hoverTipTarget) hideSidebarHoverTip();
        return;
      }
      if (el === hoverTipTarget && (hoverTipVisible || hoverTipTimer)) return;
      const tipText = (el.getAttribute('data-hover-tip') || '').trim();
      if (!tipText) {
        hideSidebarHoverTip();
        return;
      }
      if (hoverTipVisible) hideSidebarHoverTip();
      hoverTipTarget = el;
      hoverTipLastMoveX = typeof e.clientX === 'number' ? e.clientX : -1;
      hoverTipLastMoveY = typeof e.clientY === 'number' ? e.clientY : -1;
      scheduleSidebarHoverTip(el);
    });

    document.addEventListener('mousemove', (e) => {
      if (!hoverTipTimer || hoverTipVisible || !hoverTipTarget) return;
      const dx = Math.abs((e.clientX || 0) - hoverTipLastMoveX);
      const dy = Math.abs((e.clientY || 0) - hoverTipLastMoveY);
      if (dx > 4 || dy > 4) {
        hoverTipLastMoveX = e.clientX || 0;
        hoverTipLastMoveY = e.clientY || 0;
        scheduleSidebarHoverTip(hoverTipTarget);
      }
    });

    document.addEventListener('mouseout', (e) => {
      if (!hoverTipTarget) return;
      const related = e.relatedTarget;
      if (related && hoverTipTarget.contains && hoverTipTarget.contains(related)) return;
      const nextTipEl = related && related.closest ? related.closest('[data-hover-tip]') : null;
      if (nextTipEl && nextTipEl === hoverTipTarget) return;
      if (!nextTipEl) hideSidebarHoverTip();
    });

    const onSidebarScrollOrWheel = () => {
      hoverTipScrollCooldownUntil = Date.now() + 450;
      hideSidebarHoverTip();
    };
    document.addEventListener('pointerdown', hideSidebarHoverTip, true);
    document.addEventListener('dragstart', hideSidebarHoverTip, true);
    document.addEventListener('contextmenu', hideSidebarHoverTip, true);
    document.addEventListener('scroll', onSidebarScrollOrWheel, true);
    document.addEventListener('wheel', onSidebarScrollOrWheel, { passive: true, capture: true });
    document.addEventListener('mouseleave', hideSidebarHoverTip);
    window.addEventListener('blur', hideSidebarHoverTip);
    window.addEventListener('focus', () => {
      if (Date.now() - sidebarLiveMetaLastReqAt > 8000) {
        scheduleSidebarLiveMetaRequest(80);
      }
    });
    setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        !ctxMenu &&
        !draggingNodeId &&
        !draggingGroupKey &&
        !editingGroupKey &&
        !editingTitleNodeId &&
        !editingSectionTarget &&
        !batchSelectMode &&
        Date.now() - sidebarLiveMetaLastReqAt > 18000
      ) {
        scheduleSidebarLiveMetaRequest(100);
      }
    }, 20000);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hideSidebarHoverTip();
    });

    vscode.postMessage({ type: 'ready' });
    try { window.parent.postMessage({ __acpSidebarReady: true }, '*'); } catch {}
  </script>
</body>
</html>`;
}
