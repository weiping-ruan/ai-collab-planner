import * as crypto from 'crypto';
import { DETAIL_EDITOR_CSS } from './detailEditorCss';
import { DETAIL_EDITOR_ADVICE_JS } from './detailEditorAdviceJs';
import { SHARED_UTILS_JS } from './sharedUtilsJs';

export function getDetailEditorHtml(webview: { cspSource: string }): string {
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
  <title>AI Collab Detail</title>
  <style>
${DETAIL_EDITOR_CSS}
  </style>
</head>
<body>
  <div id="app" class="container"></div>
  <div id="toast" class="toast"></div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const _detailParams = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
    const VIEW_ID = (_detailParams.get('tabId') || '').trim() || 'detail';
    const INITIAL_NODE_ID = (_detailParams.get('nodeId') || '').trim();
    const INITIAL_TASK_ID = (_detailParams.get('taskId') || '').trim();

    let state = { version: 2, activeTaskId: '', tasks: [] };
    let selectedNodeId = INITIAL_NODE_ID || null;
    let selectedTaskId = INITIAL_TASK_ID || null;
    let editingSentNodeId = null;
    let focusWriteMode = false;
    let docToolsCollapsed = true;
    const expandedLegacyDraftNoteIds = new Set();
    let attachmentPreviews = {};
    let metaDrawerExpanded = false;
    let adviceExpanded = true;
    let studioIndexClientCache = null;
    let adviceExtraToolsOpen = false;
    let adviceLocalFilterQuery = '';
    let adviceReviewContextOpen = false;
    let adviceDraftRefreshTimer = null;
    let adviceLoading = false;
    let adviceCliPending = false;
    let adviceNoticeText = '';
    let adviceTargetTool = 'auto';
    let adviceAnalysisConfig = { engine: 'claude', availableEngines: [] };
    let isDetailComposing = false;
    let detailPersistTimer = null;
    let detailTextPatchTimer = null;
    let pendingTextPatch = null;
    let editorVisualRafId = null;
    let pendingVisualSync = null;
    let lastReportedTabMetaKey = '';
    let lastContextGuideHtml = null;
    let pendingDetailStateUpdate = null;
    let pendingAttachmentPreviewRefresh = false;
    let detailTabVisible = true;
    let detailDirtyRender = false;
    let detailHasRenderedOnce = false;
    let lastDetailRenderSig = '';
    window.__acpPerfCounters = {
      saveStateCount: 0,
      patchNodeTextCount: 0,
      fullBackdropRenderCount: 0,
      incrementalBackdropPatchCount: 0,
      advicePanelRebuildCount: 0
    };
    const adviceByNodeId = {};
    const localAdviceByNodeId = {};
    const aiAdviceByNodeId = {};
    const aiAdviceErrorByNodeId = {};
    const adviceTabByNodeId = {};
    const adviceCacheKeyByNodeId = {};
    const adviceManualReviewRequestedByNodeId = {};
    const adviceReviewedCacheKeyByNodeId = {};
    const adviceIncludeContextByNodeId = {};
    const advicePromptByNodeId = {};
    const adviceRawOutputByNodeId = {};
    const adviceSessionIdByNodeId = {};
    const adviceStreamByNodeId = {};
    const adviceFollowupDraftByNodeId = {};
    const adviceInspectorOpenByNodeId = {};
    const adviceExternalPasteOpenByNodeId = {};
    const adviceExternalPasteDraftByNodeId = {};
    const adviceRunIdByNodeId = {};
    let adviceCopyPendingNodeId = null;
    let adviceRelayPendingNodeId = null;
    let adviceNewModuleOpen = false;
    let adviceNewModuleDraft = '';
    let adviceRecentFilesOpen = false;
    let moduleSuggestTimer = null;
    const moduleHealthByTaskId = {};
    const moduleHealthRequestKeyByTaskId = {};
    const moduleHealthRequestedAtByTaskId = {};
    const recentFilesByTaskId = {};
    const dismissedDispatchNodeIds = new Set();
    const dialogContextMetaByDialogId = {};
    let dialogContextMetaRequestKey = '';
    let dialogContextMetaRequestedAt = 0;

    ${SHARED_UTILS_JS}

    function getActiveTask() {
      const tasks = Array.isArray(state.tasks) ? state.tasks : [];
      if (!tasks.length) return null;
      if (selectedTaskId) {
        const hit = tasks.find(t => t.id === selectedTaskId);
        if (hit) return hit;
      }
      return tasks.find(t => t.id === state.activeTaskId) || tasks.find(t => !t.archived) || tasks[0];
    }

    function isDraftNodeClient(task, node) {
      if (!task || !node) return false;
      const ownerDlg = node.dialogId
        ? ((task.dialogs || []).find(d => d && d.id === node.dialogId) || null)
        : null;
      return !ownerDlg || resolveGroupKind(ownerDlg) === 'topic';
    }

    function computeDetailRenderSignature() {
      const task = getActiveTask();
      if (!task) return 'no-task';
      const nodes = Array.isArray(task.nodes) ? task.nodes : [];
      const node = selectedNodeId ? (nodes.find(n => n && n.id === selectedNodeId) || null) : null;
      const dlg = (node && node.dialogId)
        ? ((task.dialogs || []).find(d => d && d.id === node.dialogId) || null)
        : null;
      let neighbors = '';
      if (node) {
        const siblings = nodes.filter(n => n && (dlg ? n.dialogId === dlg.id : n.dialogId === node.dialogId));
        const idx = siblings.findIndex(n => n.id === node.id);
        neighbors = ((idx > 0 && siblings[idx - 1]) ? siblings[idx - 1].id : '') + '|' + ((idx >= 0 && idx < siblings.length - 1 && siblings[idx + 1]) ? siblings[idx + 1].id : '');
      }
      return JSON.stringify({
        st: selectedTaskId || '',
        sid: selectedNodeId || '',
        tid: task.id || '',
        tTitle: task.title || '',
        tArch: Boolean(task.archived),
        tModules: Array.isArray(task.activeModules) ? task.activeModules : null,
        tLastMod: task.lastUsedModuleId || '',
        tRecentFiles: { en: Boolean(task.recentFilesEnabled), dir: task.recentFilesDir || '' },
        node,
        dlg,
        neighbors,
        toolsCollapsed: docToolsCollapsed,
        adviceExpanded
      });
    }

    function reportDetailTabMeta(task, node) {
      try {
        if (window.parent && window.parent !== window) {
          const nodeTitle = node ? getNodeDisplayTitle(node) : '';
          const taskLabel = task ? String(task.title || '').trim() : '';
          const title = nodeTitle || (taskLabel || '草稿');
          const taskId = task ? task.id : '';
          const nodeId = node ? node.id : '';
          const ownerDlg = (task && node && node.dialogId)
            ? ((task.dialogs || []).find(d => d && d.id === node.dialogId) || null)
            : null;
          const isSessionTurn = Boolean(ownerDlg && resolveGroupKind(ownerDlg) !== 'topic');
          const dialogLabel = isSessionTurn && ownerDlg ? getDialogDisplayLabel(ownerDlg) : '';
          const aiTool = isSessionTurn ? resolveEffectiveAiTool(node, ownerDlg) : '';
          const dialogId = isSessionTurn && ownerDlg ? ownerDlg.id : '';
          const nextKey = [VIEW_ID, taskId, nodeId, title, isSessionTurn ? '1' : '0', dialogId, dialogLabel, aiTool].join('|');
          if (nextKey === lastReportedTabMetaKey) return;
          lastReportedTabMetaKey = nextKey;
          window.parent.postMessage({
            __acpTabMeta: true,
            viewId: VIEW_ID,
            kind: 'detail',
            title,
            taskId,
            nodeId,
            dialogId,
            isSessionTurn,
            dialogLabel,
            aiTool
          }, '*');
        }
      } catch {}
    }

    function captureFocusState() {
      const el = document.activeElement;
      if (!el || !el.id) return null;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
        return {
          id: el.id,
          start: typeof el.selectionStart === 'number' ? el.selectionStart : null,
          end: typeof el.selectionEnd === 'number' ? el.selectionEnd : null
        };
      }
      return null;
    }

    function restoreFocusState(snap) {
      if (!snap || !snap.id) return;
      requestAnimationFrame(() => {
        const el = document.getElementById(snap.id);
        if (!el) return;
        el.focus();
        if (snap.start !== null && typeof el.setSelectionRange === 'function') {
          try {
            el.setSelectionRange(snap.start, snap.end !== null ? snap.end : snap.start);
          } catch {}
        }
      });
    }

    function renderAttachToolbarButtons(scope) {
      return \`
        <span class="tb-sep"></span>
        <button class="tb-btn" data-action="pick-attachments" data-att-scope="\${scope}" title="选择本地图片/文件作为附件（也可直接在编辑区 Cmd/Ctrl+V 贴截图或拖入文件）">🖼 附件</button>
        <button class="tb-btn" data-action="open-ref-picker" data-ref-scope="\${scope}" title="关联其他草稿或记录（或复制引用编号后直接在编辑框 Cmd/Ctrl+V 粘贴关联）">🔗 关联</button>
      \`;
    }

    function resolveTargetTextareaForScope(scope) {
      if (scope === 'waiting') {
        return document.getElementById('doc-waiting-textarea');
      }
      return document.getElementById('doc-prompt-textarea');
    }

    function insertInlineRefTokenIntoTextarea(ta, token) {
      if (!ta || !token) return false;
      const val = String(ta.value || '');
      const hasSel = typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number';
      const start = hasSel ? ta.selectionStart : val.length;
      const end = hasSel ? ta.selectionEnd : val.length;
      ta.value = val.slice(0, start) + token + val.slice(end);
      const nextPos = start + token.length;
      ta.focus();
      try {
        ta.setSelectionRange(nextPos, nextPos);
      } catch {}
      syncTextareaToModel(ta, false, true);
      return true;
    }

    function renderRefStripHtml(node, scope, editable = true) {
      const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
      const bodyText = targetScope === 'waiting' ? String((node && node.waitingNotes) || '') : String((node && node.promptText) || '');
      // 仅展示未内联出现在正文文本里的遗留关联（内联引用直接显示在编辑框文本中，不再像附件那样挂在底部）
      const refs = getNodeRefsByScopeClient(node, targetScope).filter(r => !r.token || !bodyText.includes(r.token));
      if (refs.length === 0) return '';
      const stripLabel = targetScope === 'waiting' ? '🔗 补充关联' : '🔗 关联内容';
      return \`
        <div class="ref-strip" data-ref-scope="\${targetScope}">
          <span class="ref-strip-label" title="关联其他草稿或记录的快捷超链：点击直接跳转详情页">\${stripLabel}(\${refs.length})</span>
          \${refs.map(ref => {
            const target = findNodeAcrossTasksClient(state && state.tasks, ref.nodeId);
            if (!target || !target.node) {
              return \`
                <div class="ref-chip is-missing" data-ref-node-id="\${escapeHtml(ref.nodeId)}" title="\${escapeHtml('关联需求已删除或不存在（ID: ' + ref.nodeId + '）')}">
                  <button type="button" class="ref-chip-link" disabled>
                    <span class="ref-chip-icon">🔗</span>
                    <span class="ref-chip-text">已失效(\${escapeHtml(String(ref.nodeId || '').slice(-4))})</span>
                  </button>
                  \${editable ? \`<button type="button" class="ref-chip-del" data-action="remove-ref-node" data-ref-node-id="\${escapeHtml(ref.nodeId)}" data-ref-scope="\${escapeHtml(targetScope)}" title="移除失效关联">×</button>\` : ''}
                </div>
              \`;
            }
            const tTask = target.task;
            const tNode = target.node;
            const fullLabel = getNodeDisplayLabelForRefClient(tNode);
            const shortLabel = truncateRefLabelClient(fullLabel, 8);
            const tTaskTitle = String((tTask && tTask.title) || '当前任务').trim();
            const { map: tMap } = indexSessionGroups(tTask);
            const tEntry = tMap.get(tNode.id);
            const stepTag = tEntry ? ('#' + tEntry.treeNum + ' ') : '';
            const previewSnippet = String(tNode.promptText || tNode.waitingNotes || '').trim().replace(/\\s+/g, ' ').slice(0, 120);
            const tip = [
              '关联内容：' + stepTag + fullLabel,
              '所属主题：' + tTaskTitle,
              previewSnippet ? ('摘要：' + previewSnippet) : '',
              '',
              '• 点击超链：跳转切换到此内容详情页'
            ].filter(Boolean).join('\\n');
            return \`
              <div class="ref-chip" data-ref-node-id="\${escapeHtml(tNode.id)}" data-ref-task-id="\${escapeHtml(tTask.id)}">
                <button type="button" class="ref-chip-link" data-action="open-ref-node" data-ref-node-id="\${escapeHtml(tNode.id)}" data-ref-task-id="\${escapeHtml(tTask.id)}" title="\${escapeHtml(tip)}">
                  <span class="ref-chip-icon">🔗</span>
                  <span class="ref-chip-text">\${escapeHtml(shortLabel)}</span>
                </button>
                \${editable ? \`<button type="button" class="ref-chip-del" data-action="remove-ref-node" data-ref-node-id="\${escapeHtml(tNode.id)}" data-ref-scope="\${escapeHtml(targetScope)}" title="移除此关联引用">×</button>\` : ''}
              </div>
            \`;
          }).join('')}
        </div>
      \`;
    }

    function openRefPickerModal(currentTask, ownerNode, scope) {
      if (!ownerNode) return;
      const old = document.getElementById('ref-picker-modal-backdrop');
      if (old) old.remove();

      const backdrop = document.createElement('div');
      backdrop.id = 'ref-picker-modal-backdrop';
      backdrop.className = 'node-modal-backdrop';
      const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
      const existingIds = new Set(getNodeRefsByScopeClient(ownerNode, targetScope).map(r => r.nodeId));

      const candidates = [];
      const orderedTasks = [
        ...(currentTask ? [currentTask] : []),
        ...((state && Array.isArray(state.tasks) ? state.tasks : []).filter(t => !currentTask || t.id !== currentTask.id))
      ];
      for (const t of orderedTasks) {
        if (!t || !Array.isArray(t.nodes)) continue;
        const { map } = indexSessionGroups(t);
        for (const n of t.nodes) {
          if (!n || !n.id || n.id === ownerNode.id || existingIds.has(n.id)) continue;
          const entry = map.get(n.id);
          const fullTitle = getNodeDisplayLabelForRefClient(n);
          const tTitle = String(t.title || '未命名任务').trim();
          const groupLabel = entry ? entry.groupLabel : '';
          const stepNum = entry ? ('#' + entry.treeNum) : '';
          candidates.push({
            nodeId: n.id,
            taskId: t.id,
            taskTitle: tTitle,
            isSameTask: Boolean(currentTask && t.id === currentTask.id),
            fullTitle,
            stepNum,
            groupLabel,
            searchHaystack: (n.id + ' ' + fullTitle + ' ' + tTitle + ' ' + groupLabel + ' ' + (n.promptText || '')).toLowerCase()
          });
        }
      }

      backdrop.innerHTML = \`
        <div class="ref-picker-modal" role="dialog" aria-modal="true" aria-label="关联其他草稿或记录">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <div style="font-size:13px; font-weight:600;">🔗 关联其他草稿或记录</div>
            <button type="button" id="ref-picker-close-btn" class="att-mini-btn" title="关闭">✕</button>
          </div>
          <div style="font-size:11px; color:var(--muted);">选择下方内容，或在左侧边栏右键复制引用编号后直接在编辑框按 ⌘/Ctrl+V 粘贴关联。</div>
          <input id="ref-picker-search" class="meta-kv-input" type="text" placeholder="🔍 搜索标题/内容，或直接粘贴引用编号（node_...）…" />
          <div id="ref-picker-list" class="ref-picker-list"></div>
        </div>
      \`;
      document.body.appendChild(backdrop);

      const targetTa = resolveTargetTextareaForScope(targetScope);
      const savedSelStart = targetTa && typeof targetTa.selectionStart === 'number' ? targetTa.selectionStart : null;
      const savedSelEnd = targetTa && typeof targetTa.selectionEnd === 'number' ? targetTa.selectionEnd : null;
      const closeModal = () => backdrop.remove();
      const attachTargetId = (targetId) => {
        const res = addNodeRefClient(state, ownerNode, targetId, targetScope);
        closeModal();
        if (res.ok) {
          if (targetTa && res.token) {
            if (savedSelStart !== null && savedSelEnd !== null) {
              try { targetTa.setSelectionRange(savedSelStart, savedSelEnd); } catch {}
            }
            insertInlineRefTokenIntoTextarea(targetTa, res.token);
          } else {
            persist();
          }
          showToast('🔗 已插入内联超链 ' + res.token + '（点击可跳转；复制草稿给 AI 时会自动展开引用内容）');
        } else {
          showToast(res.reason || '未能关联该内容');
        }
      };

      const listEl = backdrop.querySelector('#ref-picker-list');
      const searchEl = backdrop.querySelector('#ref-picker-search');
      const renderList = () => {
        const rawQ = String((searchEl && searchEl.value) || '').trim();
        const pastedId = extractPastedNodeRefIdClient(rawQ);
        const q = rawQ.toLowerCase();
        const filtered = pastedId
          ? candidates.filter(c => c.nodeId === pastedId)
          : (q ? candidates.filter(c => c.searchHaystack.includes(q)) : candidates.slice(0, 60));
        if (filtered.length === 0) {
          listEl.innerHTML = '<div style="padding:18px 8px; text-align:center; color:var(--muted); font-size:12px;">' +
            (candidates.length === 0 ? '没有可关联的其他草稿或记录' : '未找到匹配的草稿或记录') + '</div>';
          return;
        }
        listEl.innerHTML = filtered.slice(0, 60).map(c => \`
          <button type="button" class="ref-picker-item" data-pick-ref-id="\${escapeHtml(c.nodeId)}">
            <span class="ref-picker-item-title">\${c.stepNum ? ('<span style="color:var(--accent);font-weight:600;margin-right:4px;">' + escapeHtml(c.stepNum) + '</span>') : ''}\${escapeHtml(c.fullTitle)}</span>
            <span class="ref-picker-item-meta">\${escapeHtml((c.isSameTask ? '' : (c.taskTitle.slice(0, 10) + ' · ')) + (c.groupLabel ? c.groupLabel.slice(0, 12) : c.nodeId.slice(-6)))}</span>
          </button>
        \`).join('');
      };
      renderList();
      requestAnimationFrame(() => searchEl && searchEl.focus());

      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop || (ev.target.closest && ev.target.closest('#ref-picker-close-btn'))) {
          closeModal();
          return;
        }
        const itemBtn = ev.target.closest ? ev.target.closest('[data-pick-ref-id]') : null;
        if (itemBtn) {
          attachTargetId(itemBtn.getAttribute('data-pick-ref-id') || '');
        }
      });
      if (searchEl) {
        searchEl.addEventListener('input', renderList);
        searchEl.addEventListener('keydown', (ev) => {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter') {
            ev.preventDefault();
            const pastedId = extractPastedNodeRefIdClient(searchEl.value);
            if (pastedId) {
              attachTargetId(pastedId);
              return;
            }
            const firstBtn = listEl.querySelector('[data-pick-ref-id]');
            if (firstBtn) attachTargetId(firstBtn.getAttribute('data-pick-ref-id') || '');
          }
        });
      }
    }

    function renderAttachmentStripHtml(node, scope, editable = true, task = null) {
      const targetScope = scope === 'waiting' ? 'waiting' : 'prompt';
      const health = task ? (moduleHealthByTaskId[task.id] || null) : null;
      const entries = getPromptContextEntriesClient(task, node, targetScope, { health });
      const hasManualNonImage = entries.some(e => e.source === 'manual' && e.kind !== 'image');
      const canSaveAsModule = Boolean(editable && targetScope === 'prompt' && node && getNodeActiveModuleIdsClient(node).length === 0 && hasManualNonImage);
      if (entries.length === 0) return '';
      const effectiveCount = getEffectiveFileAttachmentCountClient(entries);
      const hasModuleNoteEntry = entries.some(e => e.source === 'module-note');
      const isNoteOnlyStrip = targetScope !== 'waiting' && effectiveCount === 0 && hasModuleNoteEntry;
      const stripLabelHtml = isNoteOnlyStrip
        ? '<span class="att-strip-label is-note" title="来自关联模块的模块说明，不计入文件附件数">模块说明</span>'
        : '<span class="att-strip-label" title="' +
            (targetScope === 'waiting'
              ? '复制给 AI 时若正文未写出路径，会自动在末尾附上终端可直接读取的路径'
              : '复制给 AI 时若正文未写出路径，会自动在末尾附上终端可直接读取的路径') +
          '">' +
            (targetScope === 'waiting' ? '📎 等待' : '📎 附件') + '(' + effectiveCount + ')' +
          '</span>';
      const saveBtnHtml = canSaveAsModule
        ? \`<button type="button" class="att-strip-link-btn" data-action="save-attachments-as-module" title="把附带文件路径存成活动模块，之后写草稿可一键挂上">存为活动模块</button>\`
        : '';
      return \`
        <div class="attach-strip" data-scope="\${targetScope}">
          \${stripLabelHtml}
          \${entries.map(entry => {
            const pUri = resolveImagePreviewUriClient(entry.path, attachmentPreviews);
            const isImg = isImageAttachmentClient(entry.path, entry.kind);
            const isDoc = !isImg && isTextPreviewableAttachmentClient(entry.path, entry.kind);
            const openTip = isImg
              ? ('点击预览大图：\\n' + entry.path)
              : (isDoc ? ('点击软件内预览文档：\\n' + entry.path) : ('点击用系统应用打开：\\n' + entry.path));
            const thumbHtml = (isImg && pUri)
              ? \`<img class="attach-thumb" src="\${escapeHtml(pUri)}" data-action="open-att" data-att-path="\${escapeHtml(entry.path)}" data-att-kind="\${escapeHtml(entry.kind || '')}" data-att-scope="\${escapeHtml(targetScope)}" title="\${escapeHtml(openTip)}" />\`
              : \`<button class="attach-icon" data-action="open-att" data-att-path="\${escapeHtml(entry.path)}" data-att-kind="\${escapeHtml(entry.kind || '')}" data-att-scope="\${escapeHtml(targetScope)}" title="\${escapeHtml(openTip)}">\${isImg ? '🖼' : '📄'}</button>\`;
            const terminalPath = formatPathForTerminal(entry.path);
            if (entry.source === 'module-note') {
              const noteChipCls = 'attach-chip attach-module-chip attach-module-note-chip' + (entry.excluded ? ' is-excluded' : '');
              const noteTitle = '来自活动模块「' + (entry.moduleName || '') + '」的模块说明：\\n' + (entry.moduleNote || '');
              const modIdAttr = escapeHtml(entry.moduleId || '');
              const noteActs = entry.excluded
                ? (editable ? \`<button class="att-mini-btn" data-action="restore-module-context-note" data-module-id="\${modIdAttr}" title="恢复本次排除（不改模块本身）">恢复</button>\` : '')
                : (editable ? \`<button class="att-mini-btn danger" data-action="exclude-module-context-note" data-module-id="\${modIdAttr}" title="仅本次排除，不修改模块定义">×</button>\` : '');
              return \`
                <div class="\${noteChipCls}" data-module-note-chip="1" data-module-id="\${modIdAttr}" title="\${escapeHtml(noteTitle)}">
                  <span class="attach-module-tag">\${escapeHtml((entry.moduleName || '模块') + ' · 模块说明')}</span>
                  \${entry.excluded ? '<span class="attach-excluded-note">已排除</span>' : ''}
                  <div class="attach-acts">\${noteActs}</div>
                </div>
              \`;
            }
            if (entry.source === 'module') {
              const chipCls = 'attach-chip attach-module-chip' + (entry.excluded ? ' is-excluded' : '') + (entry.invalid ? ' is-invalid' : '');
              const moduleTag = \`<span class="attach-module-tag" title="来自活动模块「\${escapeHtml(entry.moduleName || '')}」">\${escapeHtml(entry.moduleName || '模块')}</span>\`;
              const invalidBadge = (entry.invalid && !entry.excluded) ? '<span class="attach-invalid-badge" title="路径已失效">失效</span>' : '';
              const excludedNote = entry.excluded ? '<span class="attach-excluded-note">已排除</span>' : '';
              const acts = entry.excluded
                ? (editable ? \`<button class="att-mini-btn" data-action="restore-module-path" data-att-path="\${escapeHtml(entry.path)}" title="恢复本次排除（不改模块本身）">恢复</button>\` : '')
                : (entry.invalid ? '' : \`<button class="att-mini-btn" data-action="copy-att-path" data-att-path="\${escapeHtml(terminalPath)}" title="复制地址：\${escapeHtml(terminalPath)}">📋</button>\`) +
                  (editable ? \`<button class="att-mini-btn danger" data-action="exclude-module-path" data-att-path="\${escapeHtml(entry.path)}" title="仅本次排除，不修改模块定义">×</button>\` : '');
              return \`
                <div class="\${chipCls}" data-module-path="\${escapeHtml(entry.path)}" title="\${escapeHtml('来自活动模块「' + (entry.moduleName || '') + '」 · ' + entry.path)}">
                  \${moduleTag}
                  \${thumbHtml}
                  <span class="attach-name" data-action="open-att" data-att-path="\${escapeHtml(entry.path)}" data-att-kind="\${escapeHtml(entry.kind || '')}" data-att-scope="\${escapeHtml(targetScope)}">\${escapeHtml(entry.name)}</span>
                  \${invalidBadge}\${excludedNote}
                  <div class="attach-acts">\${acts}</div>
                </div>
              \`;
            }
            const att = (node && Array.isArray(node.attachments) ? node.attachments : []).find(a => a && String(a.path || '').trim() === entry.path) || null;
            return \`
              <div class="attach-chip" title="\${escapeHtml((isImg ? '图片' : (isDoc ? '文档' : '文件')) + ' · ' + entry.path)}">
                \${thumbHtml}
                <span class="attach-name" data-action="open-att" data-att-path="\${escapeHtml(entry.path)}" data-att-kind="\${escapeHtml(entry.kind || '')}" data-att-scope="\${escapeHtml(targetScope)}">\${escapeHtml(entry.name)}</span>
                <div class="attach-acts">
                  <button class="att-mini-btn" data-action="copy-att-path" data-att-path="\${escapeHtml(terminalPath)}" title="复制地址：\${escapeHtml(terminalPath)}">📋</button>
                  \${editable && att ? \`<button class="att-mini-btn danger" data-action="remove-att" data-att-id="\${escapeHtml(att.id)}" title="从此步移除（保留磁盘原文件）">×</button>\` : ''}
                </div>
              </div>
            \`;
          }).join('')}
          \${saveBtnHtml}
        </div>
      \`;
    }

    function refreshPromptAttachmentStripInPlace(taskArg, nodeArg) {
      const task = taskArg || getActiveTask();
      let node = nodeArg;
      if (!node && task && selectedNodeId) {
        const hit = findNodeAndParent(task.nodes, selectedNodeId);
        node = hit ? hit.node : null;
      }
      if (!task || !node) return;
      const editor = document.querySelector('.doc-editor[data-drop-scope="prompt"]');
      if (!editor) return;
      const existing = editor.querySelector('.attach-strip[data-scope="prompt"]');
      const health = moduleHealthByTaskId[task.id] || null;
      const effEntries = getPromptContextEntriesClient(task, node, 'prompt', { health });
      const fileAttCount = getEffectiveFileAttachmentCountClient(effEntries);
      const noteCount = getEffectiveModuleNoteEntriesClient(effEntries).length;
      const badgeText = fileAttCount > 0 ? ('附件 ' + fileAttCount) : (noteCount > 0 ? '模块说明' : '');
      const badgeTitle = fileAttCount > 0
        ? ('草稿附带 ' + fileAttCount + ' 个图片/文件附件')
        : '草稿已关联模块说明（不计入文件附件数）';
      const countBadge = document.getElementById('doc-att-count-badge');
      if (badgeText) {
        if (countBadge) {
          countBadge.textContent = badgeText;
          countBadge.setAttribute('title', badgeTitle);
          countBadge.classList.toggle('is-note', fileAttCount === 0);
          countBadge.style.display = '';
        } else {
          const statsEl = document.getElementById('doc-char-count');
          if (statsEl && statsEl.parentNode) {
            const sp = document.createElement('span');
            sp.id = 'doc-att-count-badge';
            sp.className = 'sent-att-count-badge' + (fileAttCount === 0 ? ' is-note' : '');
            sp.setAttribute('title', badgeTitle);
            sp.textContent = badgeText;
            statsEl.insertAdjacentElement('afterend', sp);
          }
        }
      } else if (countBadge) {
        countBadge.remove();
      }
      const html = renderAttachmentStripHtml(node, 'prompt', true, task);
      if (!html) {
        if (existing) existing.remove();
        return;
      }
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const next = tmp.firstElementChild;
      if (!next) return;
      if (existing) {
        existing.replaceWith(next);
        return;
      }
      const refStrip = editor.querySelector('.ref-strip[data-ref-scope="prompt"]');
      if (refStrip && refStrip.parentNode) refStrip.parentNode.insertBefore(next, refStrip);
      else editor.appendChild(next);
    }

    function refreshAttachmentThumbnailsInPlace() {
      const icons = document.querySelectorAll('.attach-icon[data-att-path]');
      let updated = false;
      icons.forEach(btn => {
        const p = btn.getAttribute('data-att-path') || '';
        const pUri = attachmentPreviews[p];
        if (pUri) {
          updated = true;
        }
      });
      if (updated) {
        if (isDetailComposing) {
          pendingAttachmentPreviewRefresh = true;
          return;
        }
        pendingAttachmentPreviewRefresh = false;
        const snap = captureFocusState();
        render();
        restoreFocusState(snap);
      }
    }

    function sendTextPatchNow(patchPayload) {
      if (!patchPayload || !patchPayload.nodeId) return false;
      if (window.__acpPerfCounters) {
        window.__acpPerfCounters.patchNodeTextCount += 1;
      }
      vscode.postMessage({
        type: 'patchNodeText',
        taskId: patchPayload.taskId || '',
        nodeId: patchPayload.nodeId,
        field: patchPayload.field,
        value: patchPayload.value,
        ...(patchPayload.hasRefsPatch ? { hasRefsPatch: true, refs: patchPayload.refs } : {}),
        updatedAt: patchPayload.updatedAt,
        sourceId: VIEW_ID
      });
      return true;
    }

    function clearPendingTextPatch() {
      if (detailTextPatchTimer) {
        clearTimeout(detailTextPatchTimer);
        detailTextPatchTimer = null;
      }
      pendingTextPatch = null;
    }

    function scheduleTextPatchPersist(task, node, field, hasRefsPatch = false, delayMs = 200) {
      if (!task || !node || (field !== 'promptText' && field !== 'waitingNotes')) return;
      const now = Date.now();
      node.updatedAt = now;
      const carryRefs = Boolean(
        hasRefsPatch ||
        (pendingTextPatch && pendingTextPatch.nodeId === node.id && pendingTextPatch.field === field && pendingTextPatch.hasRefsPatch)
      );
      if (pendingTextPatch && (pendingTextPatch.nodeId !== node.id || pendingTextPatch.field !== field)) {
        const prevPatch = pendingTextPatch;
        clearPendingTextPatch();
        sendTextPatchNow(prevPatch);
      }
      pendingTextPatch = {
        taskId: task.id,
        nodeId: node.id,
        field,
        value: typeof node[field] === 'string' ? node[field] : '',
        ...(carryRefs ? { hasRefsPatch: true, refs: Array.isArray(node.refs) ? node.refs.map(r => ({ ...r })) : [] } : {}),
        updatedAt: now
      };
      if (detailTextPatchTimer) clearTimeout(detailTextPatchTimer);
      detailTextPatchTimer = setTimeout(() => {
        detailTextPatchTimer = null;
        const toSend = pendingTextPatch;
        pendingTextPatch = null;
        sendTextPatchNow(toSend);
      }, delayMs);
    }

    function persist(skipRender = false) {
      clearPendingTextPatch();
      if (detailPersistTimer) {
        clearTimeout(detailPersistTimer);
        detailPersistTimer = null;
      }
      if (window.__acpPerfCounters) {
        window.__acpPerfCounters.saveStateCount += 1;
      }
      vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
      if (!skipRender) render();
    }

    function schedulePersist(delayMs = 350) {
      if (detailPersistTimer) clearTimeout(detailPersistTimer);
      detailPersistTimer = setTimeout(() => {
        detailPersistTimer = null;
        clearPendingTextPatch();
        if (window.__acpPerfCounters) {
          window.__acpPerfCounters.saveStateCount += 1;
        }
        vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
      }, delayMs);
    }

    function flushPendingPersist() {
      let flushed = false;
      if (pendingTextPatch || detailTextPatchTimer) {
        const toSend = pendingTextPatch;
        clearPendingTextPatch();
        if (toSend) {
          sendTextPatchNow(toSend);
          flushed = true;
        }
      }
      if (detailPersistTimer) {
        clearTimeout(detailPersistTimer);
        detailPersistTimer = null;
        if (window.__acpPerfCounters) {
          window.__acpPerfCounters.saveStateCount += 1;
        }
        vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
        flushed = true;
      }
      return flushed;
    }

    function getActiveMarkdownTextarea(preferredEl) {
      if (preferredEl && preferredEl.getAttribute && preferredEl.getAttribute('data-md-editor') === 'true') {
        return preferredEl;
      }
      const active = document.activeElement;
      if (active && active.getAttribute && active.getAttribute('data-md-editor') === 'true') {
        return active;
      }
      return document.getElementById('doc-prompt-textarea') || document.getElementById('doc-waiting-textarea');
    }

    function getCrumbMeta(entry, fallbackDlg) {
      const currentDlg = entry.dialog || fallbackDlg || null;
      const currentGroupKind = currentDlg ? resolveGroupKind(currentDlg) : (entry.groupKind || 'dialog');
      const isCurrentTopic = currentGroupKind === 'topic';
      const isCurrentDlgClean = false;
      const currentGroupIcon = entry.groupIcon || (currentDlg ? getGroupDisplayIcon(currentDlg) : '💬');
      const crumbChipClass = isCurrentTopic ? 'dialog-topic' : 'dialog-main';
      const crumbChipTitle = isCurrentTopic
        ? '草稿箱'
        : ('对话 · 对话编号: ' + (entry.effSid || '未绑定'));
      return { currentDlg, currentGroupKind, isCurrentTopic, isCurrentDlgClean, currentGroupIcon, crumbChipClass, crumbChipTitle };
    }

    function buildCrumbSidSlotHtml(entry, meta) {
      const { currentDlg, isCurrentTopic, crumbChipClass, crumbChipTitle } = meta;
      const sep = '<span class="crumb-sep">·</span>';
      const icoCrumbTopic = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M2 9.5h3.5l1.2 1.8h2.6l1.2-1.8H14"/></svg>';
      const icoCrumbChat = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 4.2A1.7 1.7 0 0 1 4.5 2.5h7a1.7 1.7 0 0 1 1.7 1.7v5.2a1.7 1.7 0 0 1-1.7 1.7H6.6L3.4 13.5v-2.4H4.5a1.7 1.7 0 0 1-1.7-1.7V4.2z"/></svg>';
      const archivedTag = currentDlg && currentDlg.archived
        ? \`\${sep}<span class="crumb-archived-tag" title="所在分组已归档，可在左栏还原">已归档</span>\`
        : '';
      if (!currentDlg || isCurrentTopic) {
        const displayTopicName = (currentDlg && isInboxTopicDialog(currentDlg)) ? '草稿箱' : entry.groupLabel;
        return \`<button type="button" class="crumb-chip \${crumbChipClass} is-copyable" data-action="copy-crumb" data-copy-value="\${escapeHtml(displayTopicName)}" data-copy-label="分组名称" title="\${escapeHtml(crumbChipTitle + '（点击复制名称）')}">\${icoCrumbTopic} <span>\${escapeHtml(displayTopicName)}</span></button>\${archivedTag}\`;
      }
      const readableDlgTitle = (currentDlg && currentDlg.title ? String(currentDlg.title).trim() : '');
      const sidChipHtml = readableDlgTitle
        ? \`<button type="button" class="crumb-chip \${crumbChipClass} is-copyable" data-action="copy-crumb" data-copy-value="\${escapeHtml(readableDlgTitle)}" data-copy-label="对话名称" title="\${escapeHtml(crumbChipTitle + (entry.effSid ? ' · ID: ' + entry.effSid : '') + '（点击复制名称）')}">\${icoCrumbChat} <span>\${escapeHtml(readableDlgTitle)}</span></button>\`
        : (entry.effSid
          ? \`<button type="button" class="crumb-chip \${crumbChipClass} crumb-sid-pill is-copyable" data-action="copy-crumb" data-copy-value="\${escapeHtml(entry.effSid)}" data-copy-label="对话编号" title="\${escapeHtml(crumbChipTitle + ' · 对话编号: ' + entry.effSid + '（点击复制完整编号）')}">\${icoCrumbChat} <span class="crumb-sid-tag">#\${escapeHtml(entry.effSid.slice(0, 6))}</span></button>\`
          : \`<span class="crumb-chip \${crumbChipClass}" title="\${escapeHtml(crumbChipTitle + ' · 尚未绑定对话编号（请在左栏双击或右键绑定）')}">\${icoCrumbChat} <span class="crumb-sid-unbound-tag">未绑编号</span></span>\`);
      return sidChipHtml + archivedTag;
    }

    function buildDetailCrumbLeftHtml(task, entry, crumbMeta) {
      const { node, treeNum } = entry;
      const customAlias = (node.title || '').trim();
      const sectionTitle = (!entry.isTopic && entry.sectionTitle) ? String(entry.sectionTitle).trim() : '';
      const icoLink = '<svg width="11.5" height="11.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.6 9.4l2.8-2.8M5.2 10.8a2.5 2.5 0 0 1 0-3.5l1.5-1.5a2.5 2.5 0 0 1 3.5 0M10.8 5.2a2.5 2.5 0 0 1 0 3.5l-1.5 1.5a2.5 2.5 0 0 1-3.5 0"/></svg>';
      return \`
        <span class="crumb-context-line">
          <span id="doc-crumb-sid-slot" class="crumb-sid-slot">\${buildCrumbSidSlotHtml(entry, crumbMeta)}</span>
          \${sectionTitle ? \`<span class="crumb-sep">›</span><button type="button" class="crumb-chip crumb-section-chip is-copyable" data-action="copy-crumb" data-copy-value="\${escapeHtml(sectionTitle)}" data-copy-label="分段名称" title="\${escapeHtml('所属分段：' + sectionTitle + '（点击复制）')}"><span>\${escapeHtml(sectionTitle)}</span></button>\` : ''}
        </span>
        <span class="crumb-sep crumb-node-sep">·</span>
        <span class="crumb-node-unit">
          <button type="button" class="crumb-num-pill" data-action="copy-crumb" data-copy-value="\${entry.isTopic ? '草稿 #' : '#'}\${escapeHtml(treeNum)}" data-copy-label="序号" title="当前序号 \${entry.isTopic ? '草稿 #' : '#'}\${escapeHtml(treeNum)}（点击复制）">\${entry.isTopic ? '草稿 #' : '#'}\${escapeHtml(treeNum)}</button>
          \${customAlias ? \`<button type="button" class="crumb-alias is-copyable" data-action="copy-crumb" data-copy-value="\${escapeHtml(customAlias)}" data-copy-label="标题" title="\${escapeHtml('标题：' + customAlias + '（点击复制）')}">\${escapeHtml(customAlias)}</button>\` : ''}
          <button type="button" class="crumb-copy-id-btn" data-action="copy-crumb" data-copy-value="\${escapeHtml(node.id)}" data-copy-label="引用编号" title="\${escapeHtml('复制引用编号（粘贴到其他内容里可关联跳转）')}" aria-label="复制引用编号">\${icoLink}</button>
        </span>
      \`;
    }

    const SCHEMA_OPT_CLASS_MAP = {
      high_yield: 'tag-high-yield',
      how_to_implement: 'tag-how-impl',
      with_context: 'tag-context-yes',
      no_context: 'tag-context-no',
      use_worktree: 'tag-worktree'
    };

    function getDefaultTagSchemaClient() {
      return [
        {
          id: 'nature_other',
          category: 'nature',
          label: '其他标签',
          mode: 'multi',
          options: [
            { id: 'high_yield', label: '💎 高收益' },
            { id: 'how_to_implement', label: '💭 怎么实现' }
          ]
        },
        {
          id: 'context_pref',
          category: 'followup',
          label: '上下文偏好',
          mode: 'single',
          options: [
            { id: 'with_context', label: '💬 有', summaryLabel: '💬 有上下文' },
            { id: 'no_context', label: '🧹 无', summaryLabel: '🧹 无上下文' }
          ]
        },
        {
          id: 'followup_other',
          category: 'followup',
          label: '其他标签',
          mode: 'multi',
          options: [
            { id: 'use_worktree', label: '🌿 开worktree处理' }
          ]
        }
      ];
    }

    function getTagSchemaClient() {
      if (state && Array.isArray(state.tagSchema)) {
        return state.tagSchema;
      }
      return getDefaultTagSchemaClient();
    }

    function getSchemaOptionCls(optId) {
      return SCHEMA_OPT_CLASS_MAP[optId] || 'tag-schema-active';
    }

    function formatSchemaSummaryLabelClient(key, opt) {
      if (opt && opt.summaryLabel && String(opt.summaryLabel).trim()) {
        return String(opt.summaryLabel).trim();
      }
      if (key && (key.mode === 'single' || (key.label && key.label !== '其他标签'))) {
        return String(key.label || '') + ': ' + String(opt.label || '');
      }
      return String((opt && opt.label) || '');
    }

    function getNodeSchemaOptionIds(node, keyId) {
      if (!node || !node.tagValues || typeof node.tagValues !== 'object') return [];
      const arr = node.tagValues[keyId];
      return Array.isArray(arr) ? arr : [];
    }

    function normalizeFreeTagName(raw) {
      return String(raw || '').trim().replace(/^#+/, '').trim();
    }

    function getNodeFreeTags(node) {
      if (!node || !Array.isArray(node.tags)) return [];
      const seen = new Set();
      const out = [];
      for (const raw of node.tags) {
        const clean = normalizeFreeTagName(raw);
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
      }
      return out;
    }

    function collectGlobalFreeTagSuggestions(excludeTags) {
      const excluded = new Set(excludeTags || []);
      const counts = new Map();
      const visit = (nodes) => {
        for (const n of nodes || []) {
          for (const t of getNodeFreeTags(n)) {
            if (!excluded.has(t)) {
              counts.set(t, (counts.get(t) || 0) + 1);
            }
          }
          if (Array.isArray(n && n.children) && n.children.length > 0) {
            visit(n.children);
          }
        }
      };
      for (const t of (state && state.tasks) || []) {
        visit(t.nodes);
      }
      return Array.from(counts.entries())
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
        .map(([tag]) => tag)
        .slice(0, 12);
    }

    function getCustomMetaList(node) {
      return Array.isArray(node && node.customMeta) ? node.customMeta : [];
    }

    function getFilledCustomMetaCount(node) {
      return getCustomMetaList(node).filter(m => m && ((m.key || '').trim() || (m.value || '').trim())).length;
    }

    function hasAnyNodeTagOrMeta(node) {
      if (!node) return false;
      const schema = getTagSchemaClient();
      const hasSchemaTag = schema.some(k => {
        const selected = getNodeSchemaOptionIds(node, k.id);
        return selected.some(oid => k.options.some(o => o.id === oid));
      });
      return Boolean(
        hasSchemaTag ||
        getNodeFreeTags(node).length > 0 ||
        getFilledCustomMetaCount(node) > 0
      );
    }

    function pruneBlankCustomMetaOnNode(node) {
      if (!node || !Array.isArray(node.customMeta)) return false;
      const before = node.customMeta.length;
      node.customMeta = node.customMeta.filter(m => m && ((m.key || '').trim() || (m.value || '').trim()));
      if (node.customMeta.length === 0) delete node.customMeta;
      return (node.customMeta ? node.customMeta.length : 0) !== before;
    }

    function buildTagSummaryChipsHtml(node) {
      if (!node) return '';
      const chips = [];
      const schema = getTagSchemaClient();
      for (const schemaKey of schema) {
        const selectedIds = getNodeSchemaOptionIds(node, schemaKey.id);
        for (const optId of selectedIds) {
          const opt = schemaKey.options.find(o => o.id === optId);
          if (!opt) continue;
          const summaryText = formatSchemaSummaryLabelClient(schemaKey, opt);
          const cls = getSchemaOptionCls(opt.id);
          chips.push('<button type="button" class="tag-summary-chip ' + cls + '" data-action="toggle-meta-drawer" title="' + escapeHtml(schemaKey.label + ': ' + opt.label + '（点击编辑标签）') + '">' + escapeHtml(summaryText) + '</button>');
        }
      }
      for (const ft of getNodeFreeTags(node)) {
        chips.push('<button type="button" class="tag-summary-chip tag-free" data-action="toggle-meta-drawer" title="自由标签（点击编辑标签）">#' + escapeHtml(ft) + '</button>');
      }
      return chips.join('');
    }

    function buildMetaToggleSummaryHtml(node) {
      const extraCount = getFilledCustomMetaCount(node);
      const hasAny = hasAnyNodeTagOrMeta(node);
      const arrow = metaDrawerExpanded ? '▲' : '▾';
      if (extraCount > 0) {
        return '<span class="meta-summary-count">🏷 标签 · ' + extraCount + '自定义</span><span>' + arrow + '</span>';
      }
      if (hasAny) {
        return '<span>🏷 标签</span><span>' + arrow + '</span>';
      }
      return '<span>+ 标签</span><span>' + arrow + '</span>';
    }

    function buildDrawerRightHtml(node) {
      const summaryChips = buildTagSummaryChipsHtml(node);
      const hasMeta = hasAnyNodeTagOrMeta(node);
      const btnCls = 'meta-toggle-btn' + (metaDrawerExpanded ? ' active' : '') + (hasMeta ? ' has-meta' : '');
      return (summaryChips ? ('<span class="tag-summary-chips">' + summaryChips + '</span>') : '') +
        '<button type="button" id="doc-meta-toggle-btn" class="' + btnCls + '" data-action="toggle-meta-drawer" title="展开或收起标签与自定义字段面板">' + buildMetaToggleSummaryHtml(node) + '</button>';
    }

    function buildSchemaRowsHtml(node, category) {
      const schema = getTagSchemaClient();
      return schema
        .filter(k => k.category === category)
        .map(k => {
          const selected = getNodeSchemaOptionIds(node, k.id);
          const modeHint = k.mode === 'single' ? '单选' : '多选';
          const btnsHtml = k.options.length > 0
            ? k.options.map(opt => {
                const active = selected.includes(opt.id);
                const cls = getSchemaOptionCls(opt.id);
                return \`<button type="button" class="tag-opt-btn \${active ? ('active ' + cls) : ''}" data-action="toggle-node-schema-tag" data-tag-key-id="\${escapeHtml(k.id)}" data-tag-opt-id="\${escapeHtml(opt.id)}" title="\${escapeHtml(k.label + '（' + modeHint + '）：' + opt.label)}">\${escapeHtml(opt.label)}</button>\`;
              }).join('')
            : '<span class="meta-sub-hint">（暂无可选值，点右上角「⚙️ 自定义键/值」添加）</span>';
          return \`
            <div class="meta-row" data-schema-key-id="\${escapeHtml(k.id)}">
              <span class="meta-row-label" title="\${escapeHtml(k.label + '（' + modeHint + '）')}">\${escapeHtml(k.label)}</span>
              <div class="meta-row-body">
                \${btnsHtml}
              </div>
            </div>
          \`;
        }).join('');
    }

    function buildMetaPanelHtml(node) {
      if (!metaDrawerExpanded) return '';
      const natureSchemaRowsHtml = buildSchemaRowsHtml(node, 'nature');
      const followupSchemaRowsHtml = buildSchemaRowsHtml(node, 'followup');

      const freeTags = getNodeFreeTags(node);
      const freeTagsHtml = freeTags.map(ft => \`
        <span class="free-tag-pill">
          <span>#\${escapeHtml(ft)}</span>
          <button type="button" class="free-tag-del" data-action="remove-free-tag" data-tag="\${escapeHtml(ft)}" title="移除标签">×</button>
        </span>
      \`).join('');

      const suggestions = collectGlobalFreeTagSuggestions(freeTags);
      const suggestionsHtml = suggestions.length > 0
        ? \`<div class="free-tag-suggestions"><span class="meta-sub-hint">常用复用：</span>\${suggestions.map(st => \`<button type="button" class="preset-chip" data-action="pick-free-tag" data-tag="\${escapeHtml(st)}" title="点击添加自由标签">+ #\${escapeHtml(st)}</button>\`).join('')}</div>\`
        : '';

      const metaList = getCustomMetaList(node);
      const kvRowsHtml = metaList.map((item, idx) => \`
        <div class="meta-kv-row" data-meta-row="\${idx}">
          <input type="text" class="meta-kv-input meta-kv-key" data-meta-role="key" data-meta-idx="\${idx}" value="\${escapeHtml(item.key || '')}" placeholder="字段名（如 模型/分支）" />
          <input type="text" class="meta-kv-input meta-kv-val" data-meta-role="value" data-meta-idx="\${idx}" value="\${escapeHtml(item.value || '')}" placeholder="填写内容..." />
          <button type="button" class="att-mini-btn" data-action="copy-custom-meta" data-meta-idx="\${idx}" title="复制这一项内容">📋</button>
          <button type="button" class="att-mini-btn danger" data-action="remove-custom-meta" data-meta-idx="\${idx}" title="删除这一项">×</button>
        </div>
      \`).join('');

      return \`
        <div id="doc-meta-panel" class="doc-meta-panel hide-in-focus">
          <div class="meta-section">
            <div class="meta-section-head">
              <div class="meta-section-title">需求类型与性质</div>
              <button type="button" id="open-tag-schema-btn" class="meta-schema-config-btn" data-action="open-tag-schema-modal" title="自由新增、编辑或删除「需求类型与性质」「后续处理」下的键与值">⚙️ 自定义键/值</button>
            </div>
            \${natureSchemaRowsHtml}
          </div>
          <div class="meta-section">
            <div class="meta-section-title">后续处理</div>
            \${followupSchemaRowsHtml || '<div class="meta-sub-hint">暂无配置键，可点击右上角「⚙️ 自定义键/值」添加</div>'}
          </div>
          <div class="meta-row">
            <span class="meta-row-label">自由标签</span>
            <div class="meta-row-body">
              \${freeTagsHtml}
              <input type="text" id="doc-free-tag-input" class="meta-kv-input free-tag-input" placeholder="输入标签按回车添加…" />
              <button type="button" class="meta-add-btn" data-action="add-free-tag" title="添加自由标签">＋ 添加</button>
              \${suggestionsHtml}
            </div>
          </div>
          <div class="meta-row">
            <span class="meta-row-label">自定义字段</span>
            <div class="meta-row-body">
              \${metaList.length > 0 ? \`<div class="meta-kv-list">\${kvRowsHtml}</div>\` : ''}
              <button type="button" class="meta-add-btn" data-action="add-custom-meta" title="添加一条可扩展的自定义附加信息（如模型版本、分支、参考备注等）">＋ 添加自定义字段</button>
            </div>
          </div>
        </div>
      \`;
    }

    function openTagSchemaModal() {
      const oldModal = document.getElementById('tag-schema-modal-backdrop');
      if (oldModal) oldModal.remove();

      const draft = JSON.parse(JSON.stringify(getTagSchemaClient() || []));
      const backdrop = document.createElement('div');
      backdrop.id = 'tag-schema-modal-backdrop';
      backdrop.className = 'node-modal-backdrop';

      const makeUid = (prefix) => prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);

      const renderModal = () => {
        const renderCatSection = (catId, catTitle, lockedNote) => {
          const catKeys = draft.map((k, idx) => ({ k, idx })).filter(x => x.k.category === catId);
          const keysHtml = catKeys.map(({ k, idx }) => {
            const optsHtml = (k.options || []).map((opt, oIdx) =>
              '<div class="tag-schema-opt-row">' +
                '<input type="text" class="meta-kv-input" style="width:150px;" data-schema-opt-label="' + idx + ':' + oIdx + '" value="' + escapeHtml(opt.label || '') + '" placeholder="值名称（如 💎 高收益）" />' +
                '<input type="text" class="meta-kv-input" style="flex:1;min-width:110px;" data-schema-opt-summary="' + idx + ':' + oIdx + '" value="' + escapeHtml(opt.summaryLabel || '') + '" placeholder="摘要短称（选填）" />' +
                '<button type="button" class="att-mini-btn danger" data-schema-del-opt="' + idx + ':' + oIdx + '" title="删除该值">×</button>' +
              '</div>'
            ).join('');
            return (
              '<div class="tag-schema-key-card" data-schema-key-idx="' + idx + '">' +
                '<div class="tag-schema-key-head">' +
                  '<input type="text" class="meta-kv-input" style="flex:1;min-width:130px;font-weight:600;" data-schema-key-label="' + idx + '" value="' + escapeHtml(k.label || '') + '" placeholder="键名称（如 优先级 / 上下文偏好）" />' +
                  '<select class="meta-kv-input" data-schema-key-mode="' + idx + '">' +
                    '<option value="single"' + (k.mode === 'single' ? ' selected' : '') + '>单选</option>' +
                    '<option value="multi"' + (k.mode !== 'single' ? ' selected' : '') + '>多选</option>' +
                  '</select>' +
                  '<button type="button" class="att-mini-btn danger" data-schema-del-key="' + idx + '" title="删除此键及其所有值">🗑 删除键</button>' +
                '</div>' +
                '<div class="tag-schema-opt-list">' +
                  optsHtml +
                  '<button type="button" class="meta-add-btn" data-schema-add-opt="' + idx + '">＋ 添加值</button>' +
                '</div>' +
              '</div>'
            );
          }).join('');

          return (
            '<div class="tag-schema-cat-box">' +
              '<div class="tag-schema-cat-head">' +
                '<span class="tag-schema-cat-title">' + escapeHtml(catTitle) + '</span>' +
                '<button type="button" class="meta-add-btn" data-schema-add-key="' + catId + '">＋ 新增键</button>' +
              '</div>' +
              (lockedNote ? '<div class="tag-schema-locked-row">' + escapeHtml(lockedNote) + '</div>' : '') +
              (keysHtml || '<div class="meta-sub-hint">暂无自定义键，点击右上角「＋ 新增键」创建</div>') +
            '</div>'
          );
        };

        backdrop.innerHTML =
          '<div class="node-modal tag-schema-modal" role="dialog" aria-modal="true" aria-label="设置键/值标签体系">' +
            '<div class="node-modal-prompt">自定义键/值标签体系（保留「需求类型与性质」「后续处理」两大分类）</div>' +
            '<div class="tag-schema-scroll">' +
              renderCatSection('nature', '一、需求类型与性质', '系统内置 · 类型（二选一）：📦 项目 / 🛠 技术（控制项目/技术模式分流，不可删除）') +
              renderCatSection('followup', '二、后续处理', '') +
            '</div>' +
            '<div class="node-modal-footer">' +
              '<button type="button" class="node-modal-btn" id="tag-schema-reset-btn" title="恢复为系统初始键/值体系">↺ 恢复默认</button>' +
              '<div class="node-modal-actions">' +
                '<button type="button" class="node-modal-btn" id="tag-schema-cancel-btn">取消</button>' +
                '<button type="button" class="node-modal-btn primary" id="tag-schema-save-btn">✓ 保存标签体系</button>' +
              '</div>' +
            '</div>' +
          '</div>';
      };

      const syncInputsToDraft = () => {
        backdrop.querySelectorAll('[data-schema-key-label]').forEach(el => {
          const idx = Number(el.getAttribute('data-schema-key-label'));
          if (draft[idx]) draft[idx].label = el.value;
        });
        backdrop.querySelectorAll('[data-schema-key-mode]').forEach(el => {
          const idx = Number(el.getAttribute('data-schema-key-mode'));
          if (draft[idx]) draft[idx].mode = el.value === 'single' ? 'single' : 'multi';
        });
        backdrop.querySelectorAll('[data-schema-opt-label]').forEach(el => {
          const [kIdx, oIdx] = String(el.getAttribute('data-schema-opt-label') || '').split(':').map(Number);
          if (draft[kIdx] && draft[kIdx].options && draft[kIdx].options[oIdx]) {
            draft[kIdx].options[oIdx].label = el.value;
          }
        });
        backdrop.querySelectorAll('[data-schema-opt-summary]').forEach(el => {
          const [kIdx, oIdx] = String(el.getAttribute('data-schema-opt-summary') || '').split(':').map(Number);
          if (draft[kIdx] && draft[kIdx].options && draft[kIdx].options[oIdx]) {
            const v = el.value.trim();
            if (v) draft[kIdx].options[oIdx].summaryLabel = v;
            else delete draft[kIdx].options[oIdx].summaryLabel;
          }
        });
      };

      renderModal();
      document.body.appendChild(backdrop);

      const closeModal = () => backdrop.remove();
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          closeModal();
          return;
        }
        const t = e.target.closest('button');
        if (!t) return;
        if (t.id === 'tag-schema-cancel-btn') {
          closeModal();
          return;
        }
        if (t.id === 'tag-schema-reset-btn') {
          draft.length = 0;
          for (const item of getDefaultTagSchemaClient()) draft.push(item);
          renderModal();
          return;
        }
        if (t.id === 'tag-schema-save-btn') {
          syncInputsToDraft();
          const cleaned = [];
          for (const k of draft) {
            const label = String(k.label || '').trim();
            if (!label) continue;
            const opts = (k.options || [])
              .map(o => ({
                id: o.id || makeUid('tv'),
                label: String(o.label || '').trim(),
                ...(o.summaryLabel && String(o.summaryLabel).trim() ? { summaryLabel: String(o.summaryLabel).trim() } : {})
              }))
              .filter(o => Boolean(o.label));
            cleaned.push({
              id: k.id || makeUid('tk'),
              category: k.category === 'followup' ? 'followup' : 'nature',
              label,
              mode: k.mode === 'single' ? 'single' : 'multi',
              options: opts
            });
          }
          state.tagSchema = cleaned;
          persist(true);
          closeModal();
          if (!refreshBottomMetaOnly()) render();
          showToast('✅ 已更新键/值标签体系');
          return;
        }
        const addKeyCat = t.getAttribute('data-schema-add-key');
        if (addKeyCat === 'nature' || addKeyCat === 'followup') {
          syncInputsToDraft();
          draft.push({
            id: makeUid('tk'),
            category: addKeyCat,
            label: '',
            mode: 'multi',
            options: [{ id: makeUid('tv'), label: '' }]
          });
          renderModal();
          const inputs = backdrop.querySelectorAll('[data-schema-key-label]');
          const last = inputs[inputs.length - 1];
          if (last) last.focus();
          return;
        }
        const delKeyIdx = t.getAttribute('data-schema-del-key');
        if (delKeyIdx !== null) {
          syncInputsToDraft();
          draft.splice(Number(delKeyIdx), 1);
          renderModal();
          return;
        }
        const addOptIdx = t.getAttribute('data-schema-add-opt');
        if (addOptIdx !== null) {
          syncInputsToDraft();
          const kIdx = Number(addOptIdx);
          if (draft[kIdx]) {
            draft[kIdx].options = draft[kIdx].options || [];
            draft[kIdx].options.push({ id: makeUid('tv'), label: '' });
            renderModal();
            const optInputs = backdrop.querySelectorAll('[data-schema-opt-label^="' + kIdx + ':"]');
            const lastOpt = optInputs[optInputs.length - 1];
            if (lastOpt) lastOpt.focus();
          }
          return;
        }
        const delOpt = t.getAttribute('data-schema-del-opt');
        if (delOpt !== null) {
          syncInputsToDraft();
          const [kIdx, oIdx] = delOpt.split(':').map(Number);
          if (draft[kIdx] && Array.isArray(draft[kIdx].options)) {
            draft[kIdx].options.splice(oIdx, 1);
            renderModal();
          }
        }
      });
    }

${DETAIL_EDITOR_ADVICE_JS}

    function refreshMetaToggleOnly() {
      const rightGroup = document.getElementById('doc-drawer-right');
      if (!rightGroup) return;
      const task = getActiveTask();
      if (!task || !selectedNodeId) return;
      const { map } = indexSessionGroups(task);
      const entry = map.get(selectedNodeId);
      if (!entry) return;
      rightGroup.innerHTML = buildDrawerRightHtml(entry.node);
    }

    function refreshBottomMetaOnly() {
      refreshMetaToggleOnly();
      const wrap = document.getElementById('doc-meta-panel-wrap');
      if (!wrap) return false;
      const task = getActiveTask();
      if (!task || !selectedNodeId) return false;
      const { map } = indexSessionGroups(task);
      const entry = map.get(selectedNodeId);
      if (!entry) return false;
      wrap.innerHTML = buildMetaPanelHtml(entry.node, task);
      return true;
    }

    function refreshDetailTopAndMetaSummaryOnly() {
      const task = getActiveTask();
      if (!task || !selectedNodeId) return false;
      const { groups, map } = indexSessionGroups(task);
      const entry = map.get(selectedNodeId);
      if (!entry) return false;
      const meta = getCrumbMeta(entry, groups[0] && groups[0].dialog);
      const crumbLeft = document.getElementById('doc-crumb-left');
      if (crumbLeft) {
        crumbLeft.innerHTML = buildDetailCrumbLeftHtml(task, entry, meta);
      }
      refreshMetaToggleOnly();
      return true;
    }

    function focusDefaultEditor() {
      const task = getActiveTask();
      const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
      if (!found) return;
      const ownerDlg = found.node.dialogId ? ((task.dialogs || []).find(d => d && d.id === found.node.dialogId) || null) : null;
      if (ownerDlg && resolveGroupKind(ownerDlg) !== 'topic') {
        return;
      }
      if (!(found.node.promptText || '').trim()) {
        requestAnimationFrame(() => document.getElementById('doc-prompt-textarea')?.focus());
      }
    }

    function selectAndSync(nodeId) {
      flushPendingPersist();
      const prevTask = getActiveTask();
      const prevFound = prevTask && selectedNodeId ? findNodeAndParent(prevTask.nodes, selectedNodeId) : null;
      if (prevFound && pruneBlankCustomMetaOnNode(prevFound.node)) {
        vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
      }
      if (typeof location !== 'undefined' && location.protocol === 'acp:' && window.parent && window.parent !== window) {
        window.parent.postMessage({
          __acpSwitchNodeInTab: true,
          viewId: VIEW_ID,
          nodeId,
          taskId: prevTask ? prevTask.id : ''
        }, '*');
        return;
      }
      selectedNodeId = nodeId;
      editingSentNodeId = null;
      vscode.postMessage({ type: 'selectNode', nodeId, openEditor: false });
      render();
      focusDefaultEditor();
      if (adviceExpanded && prevTask) {
        const hitNext = findNodeAndParent(prevTask.nodes, nodeId);
        if (hitNext && hitNext.node && isDraftNodeClient(prevTask, hitNext.node)) {
          requestPromptAdvice(prevTask, hitNext.node, 'local', false, true);
        }
      }
    }

    function autoResizeTextarea(el, forceMeasure = false) {
      if (!el || !el.style) return;
      let minH = 74;
      if (el.id === 'doc-waiting-textarea') {
        minH = 136;
      } else if (el.classList.contains('doc-textarea')) {
        minH = 270;
      }
      const valStr = String(el.value || '');
      const valLen = valStr.length;
      const lineCount = valStr ? valStr.split('\\n').length : 0;
      const prevH = el.__acpLastHeight || 0;
      const prevMinH = el.__acpLastMinH || 0;
      const prevLen = el.__acpLastValLen || 0;
      const prevLines = el.__acpLastLineCount || 0;

      // 快路径：内容未减少且当前 scrollHeight 未超出已设高度，避免反复 height='auto' 强触发全页同步回流
      if (!forceMeasure && prevH > 0 && prevMinH === minH && valLen >= prevLen && lineCount >= prevLines) {
        const curScrollH = el.scrollHeight;
        if (curScrollH <= prevH) {
          el.__acpLastValLen = valLen;
          el.__acpLastLineCount = lineCount;
          return;
        }
        const grownH = Math.max(minH, curScrollH + 2);
        el.style.height = grownH + 'px';
        el.__acpLastHeight = grownH;
        el.__acpLastValLen = valLen;
        el.__acpLastLineCount = lineCount;
      } else {
        el.style.height = 'auto';
        const nextH = Math.max(minH, el.scrollHeight + 2);
        el.style.height = nextH + 'px';
        el.__acpLastHeight = nextH;
        el.__acpLastMinH = minH;
        el.__acpLastValLen = valLen;
        el.__acpLastLineCount = lineCount;
      }

      const bd = el.id === 'doc-prompt-textarea'
        ? document.getElementById('doc-backdrop')
        : (el.id === 'doc-waiting-textarea' ? document.getElementById('doc-waiting-backdrop') : null);
      if (bd) {
        if (bd.style && bd.style.height) bd.style.height = '';
        bd.scrollTop = el.scrollTop;
        bd.scrollLeft = el.scrollLeft;
      }
    }

    function autoResizeAll() {
      document.querySelectorAll('textarea[data-autogrow="true"]').forEach(el => autoResizeTextarea(el, true));
    }

    function getFieldTextStats(text) {
      const raw = String(text || '');
      const chars = raw.replace(/\\s+/g, '').length;
      const lines = raw ? raw.split('\\n').length : 0;
      return chars + ' 字 · ' + lines + ' 行';
    }

    function flushEditorVisualSync(textarea, field) {
      if (editorVisualRafId) {
        cancelAnimationFrame(editorVisualRafId);
        editorVisualRafId = null;
      }
      pendingVisualSync = null;
      if (!textarea) return;
      updateDocMetricsAndPreview(textarea.value, field);
      autoResizeTextarea(textarea, false);
      if (field === 'node-prompt') {
        const curTask = getActiveTask();
        const curFound = curTask && selectedNodeId ? findNodeAndParent(curTask.nodes, selectedNodeId) : null;
        if (curTask && curFound && curFound.node && !(curFound.node.title || '').trim()) {
          reportDetailTabMeta(curTask, curFound.node);
        }
      }
    }

    function scheduleEditorVisualSync(textarea, field) {
      pendingVisualSync = { textarea, field };
      if (editorVisualRafId) return;
      editorVisualRafId = requestAnimationFrame(() => {
        editorVisualRafId = null;
        const job = pendingVisualSync;
        pendingVisualSync = null;
        if (job && job.textarea && job.textarea.isConnected) {
          flushEditorVisualSync(job.textarea, job.field);
        }
      });
    }

    function syncTextareaToModel(textarea, immediatePersist = false, forceRefsPatch = false) {
      if (!textarea) return;
      const task = getActiveTask();
      if (!task) return;
      const field = textarea.getAttribute('data-input');
      const found = selectedNodeId && findNodeAndParent(task.nodes, selectedNodeId);
      if (!found) return;
      const prevRefsLen = Array.isArray(found.node.refs) ? found.node.refs.length : 0;
      let patchField = '';
      if (field === 'node-prompt') {
        found.node.promptText = textarea.value;
        pruneDeletedInlineRefsClient(found.node, 'prompt', textarea.value);
        patchField = 'promptText';
      } else if (field === 'node-waiting-notes') {
        found.node.waitingNotes = textarea.value;
        pruneDeletedInlineRefsClient(found.node, 'waiting', textarea.value);
        patchField = 'waitingNotes';
      }
      const nextRefsLen = Array.isArray(found.node.refs) ? found.node.refs.length : 0;
      const refsChanged = Boolean(forceRefsPatch || prevRefsLen !== nextRefsLen);
      flushEditorVisualSync(textarea, field);
      if (field === 'node-prompt' && !isDetailComposing && adviceExpanded) {
        schedulePromptAdviceLocalRefresh(task, found.node, textarea.value);
      }
      if (!patchField) return;
      if (immediatePersist) {
        scheduleTextPatchPersist(task, found.node, patchField, refsChanged, 0);
        flushPendingPersist();
      } else if (!isDetailComposing) {
        scheduleTextPatchPersist(task, found.node, patchField, refsChanged, 200);
      }
    }

    function updateDocMetricsAndPreview(promptValue, field) {
      const curTask = getActiveTask();
      const curFound = curTask && selectedNodeId ? findNodeAndParent(curTask.nodes, selectedNodeId) : null;
      const curNode = curFound ? curFound.node : null;
      if (field === 'node-waiting-notes') {
        const waitVal = promptValue !== undefined
          ? promptValue
          : ((document.getElementById('doc-waiting-textarea') || {}).value || '');
        const waitBd = document.getElementById('doc-waiting-backdrop');
        if (waitBd) {
          const mode = updateEditorBackdropIncremental(waitBd, waitVal, { node: curNode, scope: 'waiting', tasks: state && state.tasks });
          if (window.__acpPerfCounters) {
            if (mode === 'full') window.__acpPerfCounters.fullBackdropRenderCount += 1;
            else if (mode === 'incremental') window.__acpPerfCounters.incrementalBackdropPatchCount += 1;
          }
        }
        const waitStats = document.getElementById('doc-waiting-char-count');
        if (waitStats) waitStats.textContent = getFieldTextStats(waitVal);
        return;
      }
      if (field && field !== 'node-prompt') return;
      const val = promptValue !== undefined
        ? promptValue
        : ((document.getElementById('doc-prompt-textarea') || {}).value || '');
      const bd = document.getElementById('doc-backdrop');
      if (bd) {
        const mode = updateEditorBackdropIncremental(bd, val, { node: curNode, scope: 'prompt', tasks: state && state.tasks });
        if (window.__acpPerfCounters) {
          if (mode === 'full') window.__acpPerfCounters.fullBackdropRenderCount += 1;
          else if (mode === 'incremental') window.__acpPerfCounters.incrementalBackdropPatchCount += 1;
        }
      }
      const statsEl = document.getElementById('doc-char-count');
      if (statsEl) statsEl.textContent = getFieldTextStats(val);
    }

    function toggleLineTaskState(textarea) {
      if (!textarea) return;
      const val = textarea.value || '';
      const start = textarea.selectionStart || 0;
      const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
      let lineEnd = val.indexOf('\\n', start);
      if (lineEnd === -1) lineEnd = val.length;
      const line = val.slice(lineStart, lineEnd);

      let nextLine = '';
      let delta = 0;
      const todoM = line.match(/^(\\s*[-*]\\s+\\[) (\\]\\s*.*)$/);
      const doneM = !todoM && line.match(/^(\\s*[-*]\\s+\\[)[xX](\\]\\s*.*)$/);
      const ulM = !todoM && !doneM && line.match(/^(\\s*[-*•]\\s+)(.*)$/);
      if (todoM) {
        nextLine = todoM[1] + 'x' + todoM[2];
      } else if (doneM) {
        nextLine = doneM[1] + ' ' + doneM[2];
      } else if (ulM) {
        nextLine = ulM[1] + '[ ] ' + ulM[2];
        delta = 4;
      } else {
        const leadM = line.match(/^(\\s*)(.*)$/);
        nextLine = (leadM ? leadM[1] : '') + '- [ ] ' + (leadM ? leadM[2] : line);
        delta = 6;
      }
      textarea.value = val.slice(0, lineStart) + nextLine + val.slice(lineEnd);
      const pos = Math.max(lineStart, Math.min(lineStart + nextLine.length, start + delta));
      textarea.focus();
      textarea.setSelectionRange(pos, pos);
      syncTextareaToModel(textarea);
    }

    function applyMarkdownFormat(textarea, fmt) {
      if (!textarea) return;
      const val = textarea.value || '';
      const start = textarea.selectionStart || 0;
      const end = textarea.selectionEnd || 0;
      const selected = val.slice(start, end);

      if (fmt === 'bold' || fmt === 'code') {
        if (fmt === 'code' && (selected.includes('\\n') || (!selected && (start === 0 || val[start - 1] === '\\n')))) {
          const inner = selected || 'code';
          const block = '\`\`\`\\n' + inner + '\\n\`\`\`';
          textarea.value = val.slice(0, start) + block + val.slice(end);
          textarea.focus();
          textarea.setSelectionRange(start + 4, start + 4 + inner.length);
          syncTextareaToModel(textarea);
          return;
        }
        const marker = fmt === 'bold' ? '**' : '\`';
        const inner = selected || (fmt === 'bold' ? '重点' : 'symbol');
        textarea.value = val.slice(0, start) + marker + inner + marker + val.slice(end);
        textarea.focus();
        textarea.setSelectionRange(start + marker.length, start + marker.length + inner.length);
        syncTextareaToModel(textarea);
        return;
      }

      const prefixMap = { h2: '## ', ul: '- ', task: '- [ ] ', quote: '> ' };
      const prefix = prefixMap[fmt] || '';
      if (!prefix) return;
      const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
      let lineEnd = val.indexOf('\\n', end);
      if (lineEnd === -1) lineEnd = val.length;
      const block = val.slice(lineStart, lineEnd);
      const lines = block.split('\\n');
      const allHave = lines.every(l => l.startsWith(prefix));
      const updated = lines.map(l => (allHave ? l.slice(prefix.length) : prefix + l)).join('\\n');
      textarea.value = val.slice(0, lineStart) + updated + val.slice(lineEnd);
      textarea.focus();
      const newEnd = lineStart + updated.length;
      textarea.setSelectionRange(selected ? lineStart : newEnd, newEnd);
      syncTextareaToModel(textarea);
    }

    function formatContextTokensShortClient(tokens) {
      const safe = typeof tokens === 'number' && isFinite(tokens) && tokens > 0 ? tokens : 0;
      return Math.round(safe / 1000) + 'K';
    }

    function requestDialogContextMeta(task, dlg, force) {
      if (!task || !dlg || resolveGroupKind(dlg) === 'topic') return;
      const sid = String(dlg.sessionId || '').trim();
      const logPath = String(dlg.logFilePath || '').trim();
      if (!sid && !logPath) return;
      const nodeCount = (task.nodes || []).filter(n => n && n.dialogId === dlg.id).length;
      const reqKey = [task.id, dlg.id, sid, logPath, String(dlg.aiTool || '').trim(), nodeCount].join('|');
      if (!force && reqKey === dialogContextMetaRequestKey && Date.now() - dialogContextMetaRequestedAt < 30000) return;
      dialogContextMetaRequestKey = reqKey;
      dialogContextMetaRequestedAt = Date.now();
      vscode.postMessage({
        type: 'getDialogClientLiveStatus',
        taskId: task.id,
        dialogId: dlg.id
      });
    }

    function render() {
      const app = document.getElementById('app');
      if (!app) return;
      const task = getActiveTask();
      if (!task) {
        document.body.classList.remove('is-session-turn', 'focus-mode', 'has-advice-split');
        app.innerHTML = '<div style="color:var(--muted); padding:32px; text-align:center;">暂无主题任务，可在左侧或顶部新建</div>';
        return;
      }

      const { groups, groupMap, map: treeMap, list: treeList } = indexSessionGroups(task);
      const entry = (selectedNodeId && treeMap.get(selectedNodeId)) || treeList[0];
      if (!entry) {
        document.body.classList.remove('is-session-turn', 'focus-mode', 'has-advice-split');
        app.innerHTML = '<div style="color:var(--muted); padding:32px; text-align:center;">在左侧选择一条记录即可查看详情</div>';
        return;
      }
      selectedNodeId = entry.node.id;
      const { node } = entry;
      const crumbMeta = getCrumbMeta(entry, groups[0] && groups[0].dialog);
      const { currentDlg, isCurrentTopic } = crumbMeta;
      const isSessionTurn = !isCurrentTopic;
      document.body.classList.toggle('is-session-turn', isSessionTurn);
      document.body.classList.remove('focus-mode');
      const icoCopy = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.4"/><path d="M10.5 5.5V4.2A1.2 1.2 0 0 0 9.3 3H4.2A1.2 1.2 0 0 0 3 4.2v5.1a1.2 1.2 0 0 0 1.2 1.2h1.3"/></svg>';
      const icoSpark = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2l1.2 3.5 3.6 1.2-3.6 1.2L8 11.8 6.8 8.1 3.2 6.9l3.6-1.2L8 2.2z"/></svg>';
      const icoNote = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 2.5h9a1 1 0 0 1 1 1v7.2l-2.8 2.8H3.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/><path d="M10.5 13.5v-2.8h2.8M5.5 6h5M5.5 8.8h3.5"/></svg>';
      const icoPen = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.8l2 2-7.4 7.4-2.6.6.6-2.6 7.4-7.4z"/></svg>';
      document.body.classList.remove('is-feedback-mode');

      const promptText = String(node.promptText || '').replace(/\\r\\n?/g, '\\n');
      const promptStats = getFieldTextStats(promptText);
      const firstLineAuto = extractPromptFirstLine(promptText);
      const waitingNotes = String(node.waitingNotes || '').replace(/\\r\\n?/g, '\\n');
      const waitingStats = getFieldTextStats(waitingNotes);
      const promptAtts = getNodeAttachmentsByScope(node, 'prompt');
      const waitAtts = getNodeAttachmentsByScope(node, 'waiting');

      if (isSessionTurn) {
        const ownerGrp = groupMap.get(entry.groupKey);
        const navList = (ownerGrp && Array.isArray(ownerGrp.allEntries) && ownerGrp.allEntries.length > 0)
          ? ownerGrp.allEntries
          : [entry];
        const curTurnIdx = navList.findIndex(e => e.node.id === node.id);
        const prevTurn = curTurnIdx > 0 ? navList[curTurnIdx - 1] : null;
        const nextTurn = curTurnIdx >= 0 && curTurnIdx < navList.length - 1 ? navList[curTurnIdx + 1] : null;
        const turnTitleText = getNodeDisplayTitle(node);
        const icoPaperclip = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.2 7.4l-5.6 5.6a3.3 3.3 0 0 1-4.7-4.7l6-6a2.2 2.2 0 1 1 3.1 3.1l-6 6a1.1 1.1 0 0 1-1.5-1.5l5.4-5.4"/></svg>';

        document.body.classList.toggle('has-advice-split', false);
        app.innerHTML = \`
          <div class="session-turn-shell" data-node-id="\${escapeHtml(node.id)}">
            <div class="session-turn-head">
              <div class="session-turn-meta-row">
                <span class="session-turn-num">第 \${escapeHtml(entry.treeNum)} 轮</span>
                <div class="session-turn-nav">
                  <button type="button" class="crumb-btn" \${prevTurn ? '' : 'disabled'} data-action="nav-step" data-target-id="\${prevTurn ? prevTurn.node.id : ''}" title="查看同一对话的上一轮">◀ 上一轮</button>
                  <button type="button" class="crumb-btn" \${nextTurn ? '' : 'disabled'} data-action="nav-step" data-target-id="\${nextTurn ? nextTurn.node.id : ''}" title="查看同一对话的下一轮">下一轮 ▶</button>
                </div>
              </div>
              <div class="session-turn-title" title="\${escapeHtml(turnTitleText)}">\${escapeHtml(turnTitleText)}</div>
            </div>

            <section class="turn-section turn-archive-card" aria-label="本轮原话">
              <div class="turn-sec-head turn-archive-head">
                <div class="turn-archive-meta">
                  <span class="turn-sec-title">本轮原话</span>
                  \${promptAtts.length > 0 ? \`<span class="sent-att-count-badge" title="本轮附带 \${promptAtts.length} 个图片或文件">附件 \${promptAtts.length}</span>\` : ''}
                </div>
                <button type="button" class="turn-sec-btn turn-copy-btn" data-action="copy-prompt" title="原样复制本轮发出的完整原话与附件路径">\${icoCopy} 复制原话</button>
              </div>
              <div class="turn-archive-body">\${renderEditorBackdrop(promptText || (promptAtts.length > 0 ? ('（无文字内容 · 附带 ' + promptAtts.length + ' 个附件）') : '（本轮原话为空）'), { node, scope: 'prompt', tasks: state && state.tasks })}</div>
              \${renderAttachmentStripHtml(node, 'prompt', false, task)}
              \${renderRefStripHtml(node, 'prompt', false)}
            </section>

            <section class="turn-section waiting-pane node-note-card turn-note-card" data-drop-scope="waiting" aria-label="备注说明">
              <div class="turn-sec-head node-note-head">
                <div class="turn-archive-meta">
                  <span class="turn-sec-title">备注说明</span>
                  \${waitAtts.length > 0 ? \`<span class="sent-att-count-badge" title="备注附带 \${waitAtts.length} 个图片或文件">附件 \${waitAtts.length}</span>\` : ''}
                </div>
                <button type="button" class="turn-sec-btn turn-attach-btn" data-action="pick-attachments" data-att-scope="waiting" title="给备注添加图片或文件（也可直接粘贴截图）">\${icoPaperclip} 附图</button>
              </div>
              <div class="turn-note-surface doc-surface">
                <div class="doc-stage doc-stage-waiting">
                  <div id="doc-waiting-backdrop" class="doc-backdrop" aria-hidden="true"></div>
                  <textarea
                    id="doc-waiting-textarea"
                    class="doc-textarea"
                    data-input="node-waiting-notes"
                    data-md-editor="true"
                    data-autogrow="true"
                    placeholder="记下本轮的背景、踩坑经验或方便日后搜索的关键词（自动保存，可直接粘贴截图）…"
                  ></textarea>
                </div>
              </div>
              \${waitAtts.length > 0 ? renderAttachmentStripHtml(node, 'waiting', true, task) : ''}
              \${renderRefStripHtml(node, 'waiting', true)}
            </section>
          </div>
        \`;

        lastContextGuideHtml = '';
        const waitTa = document.getElementById('doc-waiting-textarea');
        if (waitTa) waitTa.value = waitingNotes;
        const waitBd = document.getElementById('doc-waiting-backdrop');
        if (waitBd) updateEditorBackdropIncremental(waitBd, waitingNotes, { node, scope: 'waiting', tasks: state && state.tasks });

        autoResizeAll();
        requestAnimationFrame(autoResizeAll);
        reportDetailTabMeta(task, node);
        lastDetailRenderSig = computeDetailRenderSignature();
        detailHasRenderedOnce = true;
        detailDirtyRender = false;
        return;
      }

      // 草稿编辑页上下翻页严格限定在当前主题的草稿列表内，避免混入对话轮次导致首条草稿误判可翻页
      const draftEntries = [];
      groups.forEach(g => {
        if (g && g.isTopic && Array.isArray(g.allEntries)) {
          g.allEntries.forEach(e => draftEntries.push(e));
        }
      });
      const currentIdx = draftEntries.findIndex(e => e.node.id === node.id);
      const prevEntry = currentIdx > 0 ? draftEntries[currentIdx - 1] : null;
      const nextEntry = currentIdx >= 0 && currentIdx < draftEntries.length - 1 ? draftEntries[currentIdx + 1] : null;

      const linkedModulesForBtn = getLinkedModulesClient(task, node);
      const linkedModuleNamesStr = linkedModulesForBtn.map(m => m.name).join('、');
      const adviceBtnTitle = adviceExpanded
        ? '收起右侧写作助手'
        : (linkedModuleNamesStr
            ? ('打开右侧写作助手（已关联模块：' + linkedModuleNamesStr + '）')
            : '打开右侧写作助手（排查表达盲区、规范冲突与推荐快捷指令）');
      const adviceModuleDotHtml = (!adviceExpanded && linkedModuleNamesStr)
        ? \`<span class="advice-entry-dot" data-linked-module-name="\${escapeHtml(linkedModuleNamesStr)}" title="\${escapeHtml('已关联模块：' + linkedModuleNamesStr)}"></span>\`
        : '';
      const adviceToggleBtnHtml = \`<button type="button" id="btn-prompt-advice" class="tb-btn is-advice-entry \${adviceExpanded ? 'active' : ''}" data-action="toggle-prompt-advice" data-linked-module-name="\${escapeHtml(linkedModuleNamesStr)}" title="\${escapeHtml(adviceBtnTitle)}">\${icoSpark} 写作助手\${adviceModuleDotHtml}</button>\`;
      const promptContextEntries = getPromptContextEntriesClient(task, node, 'prompt', {
        health: moduleHealthByTaskId[task.id] || null
      });
      const promptEffectiveAttCount = getEffectiveFileAttachmentCountClient(promptContextEntries);
      const promptEffectiveNoteCount = getEffectiveModuleNoteEntriesClient(promptContextEntries).length;
      const docAttBadgeText = promptEffectiveAttCount > 0
        ? ('附件 ' + promptEffectiveAttCount)
        : (promptEffectiveNoteCount > 0 ? '模块说明' : '');
      const docAttBadgeTitle = promptEffectiveAttCount > 0
        ? ('草稿附带 ' + promptEffectiveAttCount + ' 个图片/文件附件')
        : '草稿已关联模块说明（不计入文件附件数）';

      const mdToolsButtonsHtml = \`
        <button class="tb-btn" data-action="md-fmt" data-fmt="bold" title="加粗 (Cmd/Ctrl+B)"><b>B</b></button>
        <button class="tb-btn" data-action="toggle-line-task" title="插入或切换当前行待办完成态 (Cmd/Ctrl+L)">待办</button>
        <button class="tb-btn" data-action="md-fmt" data-fmt="code" title="插入代码块 (Cmd/Ctrl+E)">代码块</button>
      \`;

      const docToolsToggleBtnHtml = \`<button type="button" class="tb-btn doc-tools-toggle-btn" data-action="toggle-doc-tools" title="\${docToolsCollapsed ? '展开格式与附件工具栏' : '收起工具栏以释放更大写作空间'}">\${docToolsCollapsed ? '＋ 格式与附件' : '收起格式栏'}</button>\`;

      const hasLegacyDraftNote = Boolean(waitingNotes.trim() || waitAtts.length > 0);
      if (!hasLegacyDraftNote && expandedLegacyDraftNoteIds.has(node.id)) {
        expandedLegacyDraftNoteIds.delete(node.id);
      }
      const legacyNoteExpanded = hasLegacyDraftNote && expandedLegacyDraftNoteIds.has(node.id);
      const noteSectionHtml = hasLegacyDraftNote ? (legacyNoteExpanded ? \`
        <div class="legacy-draft-note-wrap is-expanded">
          <div class="doc-editor waiting-pane node-note-card" data-drop-scope="waiting">
            <div class="box-card-head waiting node-note-head">
              <span class="waiting-tag node-note-title" title="旧版本草稿留存的备注内容，仅作防丢数据兼容">\${icoNote} 历史备注（旧草稿留存）</span>
              <div class="box-card-actions">
                <span id="doc-waiting-char-count" class="doc-stats">\${escapeHtml(waitingStats)}</span>
                \${waitAtts.length > 0 ? \`<span class="sent-att-count-badge" title="备注附带 \${waitAtts.length} 个图片/文件">附件 \${waitAtts.length}</span>\` : ''}
                <button type="button" class="tb-btn" data-action="toggle-legacy-draft-note" title="收起历史备注（清空内容和附件后将自动隐藏）">收起</button>
              </div>
            </div>

            <div class="doc-surface">
              <div class="doc-stage doc-stage-waiting">
                <div id="doc-waiting-backdrop" class="doc-backdrop" aria-hidden="true"></div>
                <textarea
                  id="doc-waiting-textarea"
                  class="doc-textarea"
                  data-input="node-waiting-notes"
                  data-md-editor="true"
                  data-autogrow="true"
                  placeholder="清空内容与附件并收起后，此历史备注区会自动隐藏…"
                ></textarea>
              </div>
            </div>

            \${waitAtts.length > 0 ? renderAttachmentStripHtml(node, 'waiting', true, task) : ''}
            \${renderRefStripHtml(node, 'waiting', true)}
          </div>
        </div>
      \` : \`
        <div class="legacy-draft-note-wrap">
          <button type="button" class="legacy-draft-note-toggle" data-action="toggle-legacy-draft-note" title="展开查看或清理这条旧草稿之前留存的备注">
            <span class="legacy-draft-note-chev" aria-hidden="true">▸</span>
            <span>历史备注（旧草稿留存）</span>
            \${waitAtts.length > 0 ? \`<span class="sent-att-count-badge">附件 \${waitAtts.length}</span>\` : ''}
          </button>
        </div>
      \`) : '';

      const editorHtml = \`
        <div class="doc-editor" data-drop-scope="prompt">
          <div class="box-card-head draft">
            <span class="draft-tag">\${icoPen} 草稿正文</span>
            <div class="box-card-actions">
              <span id="doc-char-count" class="doc-stats">\${escapeHtml(promptStats)}</span>
              \${docAttBadgeText ? \`<span id="doc-att-count-badge" class="sent-att-count-badge\${promptEffectiveAttCount > 0 ? '' : ' is-note'}" title="\${escapeHtml(docAttBadgeTitle)}">\${escapeHtml(docAttBadgeText)}</span>\` : ''}
              \${docToolsToggleBtnHtml}
              \${adviceToggleBtnHtml}
              <button class="tb-btn primary-cta" data-action="copy-prompt" title="复制草稿正文（若有附件或引用会自动附带，Cmd/Ctrl+Enter）">\${icoCopy} 复制草稿</button>
            </div>
          </div>
          \${docToolsCollapsed ? '' : \`
            <div class="doc-toolbar">
              <div class="doc-tools">
                \${mdToolsButtonsHtml}\${renderAttachToolbarButtons('prompt')}
              </div>
            </div>
          \`}

          <div class="doc-surface">
            <div class="doc-stage">
              <div id="doc-backdrop" class="doc-backdrop" aria-hidden="true"></div>
              <textarea
                id="doc-prompt-textarea"
                class="doc-textarea"
                data-input="node-prompt"
                data-md-editor="true"
                data-autogrow="true"
                placeholder="直接写下你想让 AI 做的事…\\n\\n• 支持按 Cmd/Ctrl+V 直接粘贴截图或拖拽文件\\n• 写好点右上「复制草稿」即可复制带走，正文随时可继续编辑"
              ></textarea>
            </div>
          </div>

          \${renderAttachmentStripHtml(node, 'prompt', true, task)}
          \${renderRefStripHtml(node, 'prompt', true)}
        </div>

        \${noteSectionHtml}
      \`;

      const crumbLeftHtml = buildDetailCrumbLeftHtml(task, entry, crumbMeta);

      const emblemHtml = \`
          <span class="doc-type-emblem" title="草稿详情页（核心编辑对象）">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="10" height="12" rx="1.8"/><path d="M5.5 6h5M5.5 8.8h5M5.5 11.5h3.2"/></svg>
          </span>
        \`;

      const useAdviceSplit = Boolean(adviceExpanded);
      document.body.classList.toggle('has-advice-split', useAdviceSplit);

      app.innerHTML = \`
        <div class="doc-top-quiet">
          \${emblemHtml}
          <div id="doc-crumb-left" class="crumb-left">\${crumbLeftHtml}</div>
          <div class="crumb-right">
            <button class="crumb-btn" \${prevEntry ? '' : 'disabled style="opacity:0.35;"'} data-action="nav-step" data-target-id="\${prevEntry ? prevEntry.node.id : ''}" title="上一条草稿">◀ 上一条</button>
            <button class="crumb-btn" \${nextEntry ? '' : 'disabled style="opacity:0.35;"'} data-action="nav-step" data-target-id="\${nextEntry ? nextEntry.node.id : ''}" title="下一条草稿">下一条 ▶</button>
          </div>
        </div>

        <div class="doc-workspace \${useAdviceSplit ? 'is-split-advice' : ''}" data-node-id="\${escapeHtml(node.id)}">
          <div class="doc-workspace-main">
            \${editorHtml}
          </div>

          \${buildAdvicePanelHtml(task, node)}
        </div>
      \`;

      const waitTa = document.getElementById('doc-waiting-textarea');
      if (waitTa) waitTa.value = waitingNotes;
      const promptTa = document.getElementById('doc-prompt-textarea');
      if (promptTa) promptTa.value = promptText;

      const waitBd = document.getElementById('doc-waiting-backdrop');
      if (waitBd) updateEditorBackdropIncremental(waitBd, waitingNotes, { node, scope: 'waiting', tasks: state && state.tasks });
      const promptBd = document.getElementById('doc-backdrop');
      if (promptBd) updateEditorBackdropIncremental(promptBd, promptText, { node, scope: 'prompt', tasks: state && state.tasks });

      autoResizeAll();
      requestAnimationFrame(autoResizeAll);
      reportDetailTabMeta(task, node);
      maybeRequestModuleHealthForDetail(task);
      lastDetailRenderSig = computeDetailRenderSignature();
      detailHasRenderedOnce = true;
      detailDirtyRender = false;
    }

    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      flushPendingPersist();
      const action = btn.getAttribute('data-action');
      const task = getActiveTask();
      if (!task) return;

      if (action === 'copy-crumb') {
        const copyVal = btn.getAttribute('data-copy-value') || '';
        const copyLabel = btn.getAttribute('data-copy-label') || '信息';
        if (copyVal) {
          const preview = copyVal.length > 26 ? (copyVal.slice(0, 26) + '…') : copyVal;
          copyText(copyVal, '已复制' + copyLabel + '：' + preview);
        }
        return;
      }
      if (action === 'nav-step') {
        const targetId = btn.getAttribute('data-target-id');
        if (targetId) selectAndSync(targetId);
        return;
      }
      if (action === 'toggle-doc-tools') {
        docToolsCollapsed = !docToolsCollapsed;
        render();
        return;
      }
      if (action === 'toggle-legacy-draft-note') {
        if (selectedNodeId) {
          if (expandedLegacyDraftNoteIds.has(selectedNodeId)) {
            expandedLegacyDraftNoteIds.delete(selectedNodeId);
          } else {
            expandedLegacyDraftNoteIds.add(selectedNodeId);
          }
          render();
          if (expandedLegacyDraftNoteIds.has(selectedNodeId)) {
            requestAnimationFrame(() => document.getElementById('doc-waiting-textarea')?.focus());
          }
        }
        return;
      }
      if (action === 'md-fmt') {
        const fmt = btn.getAttribute('data-fmt') || '';
        const ta = getActiveMarkdownTextarea(btn.closest('.doc-editor, .sent-edit-stage')?.querySelector('[data-md-editor="true"]'));
        if (ta) applyMarkdownFormat(ta, fmt);
        return;
      }

      const found = selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
      if (!found) return;
      const { node } = found;

      if (action === 'toggle-line-task') {
        const ta = getActiveMarkdownTextarea(btn.closest('.doc-editor, .sent-edit-stage')?.querySelector('[data-md-editor="true"]'));
        if (ta) toggleLineTaskState(ta);
      } else if (action === 'copy-prompt') {
        const healthForCopy = moduleHealthByTaskId[task.id] || null;
        const copyEntries = getPromptContextEntriesClient(task, node, 'prompt', { health: healthForCopy });
        const effectiveCopyEntries = copyEntries.filter(e => !e.excluded && !e.invalid);
        const hasAny = Boolean((node.promptText || '').trim() || effectiveCopyEntries.length > 0);
        if (!hasAny) {
          showToast('草稿正文和附件都是空的');
          return;
        }
        const ownerDlgForCopy = node.dialogId ? ((task.dialogs || []).find(d => d && d.id === node.dialogId) || null) : null;
        const isTurnArchive = Boolean(ownerDlgForCopy && resolveGroupKind(ownerDlgForCopy) !== 'topic');
        const expandedRefs = resolvePromptWithRefsForAiClient(node.promptText || '', node, state && state.tasks, 'prompt');
        const hasRefsExpanded = expandedRefs !== String(node.promptText || '');
        const refHint = hasRefsExpanded ? '（含关联需求正文）' : '';
        const noteIncludedForCopy = resolveModuleContextNotesForCopyClient(task, node, 'prompt', expandedRefs).length > 0;
        const hasPathEntriesForCopy = getEffectiveFileAttachmentCountClient(effectiveCopyEntries) > 0;
        const attHintParts = [];
        if (noteIncludedForCopy) attHintParts.push('含模块说明');
        if (hasPathEntriesForCopy) attHintParts.push('含终端附件路径');
        const attHint = attHintParts.length > 0 ? '（' + attHintParts.join('、') + '）' : '';
        const finalText = appendAttachmentsForTerminal(expandedRefs, node, 'prompt', { task, health: healthForCopy });
        copyText(finalText, (isTurnArchive ? '已复制本轮原话' : '已复制草稿') + refHint + attHint);
        if (!isTurnArchive) {
          btn.classList.add('is-copied');
          btn.setAttribute('data-copied', '1');
          setTimeout(() => {
            if (!btn.isConnected) return;
            btn.classList.remove('is-copied');
            btn.removeAttribute('data-copied');
          }, 1500);
        }
      } else if (action === 'pick-attachments') {
        const scope = btn.getAttribute('data-att-scope') || 'prompt';
        vscode.postMessage({ type: 'pickAttachments', nodeId: node.id, scope });
      } else if (action === 'open-att') {
        const filePath = btn.getAttribute('data-att-path') || '';
        const attKind = btn.getAttribute('data-att-kind') || '';
        const attScope = btn.getAttribute('data-att-scope') || '';
        if (filePath && isPreviewableAttachmentClient(filePath, attKind)) {
          const targetScope = attScope === 'waiting' ? 'waiting' : (attScope === 'prompt' ? 'prompt' : '');
          const health = task ? (moduleHealthByTaskId[task.id] || null) : null;
          const scopedEntries = targetScope
            ? getPromptContextEntriesClient(task, node, targetScope, { health })
            : (node.attachments || []).map(a => ({
                path: a && a.path ? String(a.path).trim() : '',
                name: (a && a.name) || '',
                kind: (a && a.kind) || '',
                source: 'manual',
                excluded: false
              }));
          const previewItems = [];
          const seenPaths = new Set();
          scopedEntries.forEach(a => {
            if (!a || !a.path || a.source === 'module-note') return;
            if (a.excluded && a.path !== filePath) return;
            if (seenPaths.has(a.path)) return;
            const itemName = a.name || (String(a.path || '').split(/[\\\\/]/).pop() || '附件');
            if (isImageAttachmentClient(a.path, a.kind)) {
              const src = resolveImagePreviewUriClient(a.path, attachmentPreviews);
              if (!src) return;
              seenPaths.add(a.path);
              previewItems.push({
                kind: 'image',
                src,
                name: itemName,
                filePath: a.path,
                terminalPath: formatPathForTerminal(a.path)
              });
            } else if (isTextPreviewableAttachmentClient(a.path, a.kind)) {
              seenPaths.add(a.path);
              previewItems.push({
                kind: 'text',
                isMarkdown: isMarkdownAttachmentClient(a.path),
                name: itemName,
                filePath: a.path,
                terminalPath: formatPathForTerminal(a.path)
              });
            }
          });
          if (!seenPaths.has(filePath)) {
            const fallbackName = String(filePath).split(/[\\\\/]/).pop() || '附件';
            if (isImageAttachmentClient(filePath, attKind)) {
              const src = resolveImagePreviewUriClient(filePath, attachmentPreviews);
              if (src) {
                previewItems.push({
                  kind: 'image',
                  src,
                  name: fallbackName,
                  filePath,
                  terminalPath: formatPathForTerminal(filePath)
                });
              }
            } else if (isTextPreviewableAttachmentClient(filePath, attKind)) {
              previewItems.push({
                kind: 'text',
                isMarkdown: isMarkdownAttachmentClient(filePath),
                name: fallbackName,
                filePath,
                terminalPath: formatPathForTerminal(filePath)
              });
            }
          }
          if (previewItems.length > 0) {
            const hitIdx = Math.max(0, previewItems.findIndex(it => it.filePath === filePath));
            if (openInPlaceImageLightboxClient(previewItems, hitIdx, VIEW_ID)) {
              return;
            }
          }
        }
        if (filePath) vscode.postMessage({ type: 'openAttachment', filePath });
      } else if (action === 'copy-att-path') {
        const tPath = btn.getAttribute('data-att-path') || '';
        if (tPath) copyText(tPath, '已复制终端可用路径');
      } else if (action === 'remove-att') {
        const attId = btn.getAttribute('data-att-id') || '';
        node.attachments = (node.attachments || []).filter(a => a.id !== attId);
        node.updatedAt = Date.now();
        const snap = captureFocusState();
        persist();
        restoreFocusState(snap);
        showToast('已移除附件引用（保留磁盘原文件）');
      } else if (action === 'exclude-module-path') {
        const targetPath = btn.getAttribute('data-att-path') || '';
        if (!targetPath) return;
        const curExcluded = Array.isArray(node.excludedModulePaths) ? node.excludedModulePaths.slice() : [];
        if (!curExcluded.includes(targetPath)) curExcluded.push(targetPath);
        node.excludedModulePaths = curExcluded;
        node.updatedAt = Date.now();
        persist();
        showToast('已仅本次排除该路径（不修改模块本身）');
      } else if (action === 'restore-module-path') {
        const targetPath = btn.getAttribute('data-att-path') || '';
        if (!targetPath) return;
        const nextExcluded = (Array.isArray(node.excludedModulePaths) ? node.excludedModulePaths : []).filter(p => p !== targetPath);
        if (nextExcluded.length > 0) node.excludedModulePaths = nextExcluded;
        else delete node.excludedModulePaths;
        node.updatedAt = Date.now();
        persist();
        showToast('已恢复该路径（复制草稿时会重新带上）');
      } else if (action === 'exclude-module-context-note') {
        const targetModId = String(btn.getAttribute('data-module-id') || '').trim();
        const linkedIds = getNodeActiveModuleIdsClient(node);
        if (linkedIds.length <= 1 || !targetModId) {
          node.excludeModuleContextNote = true;
          delete node.excludedModuleNoteIds;
        } else {
          const nextExcl = new Set(Array.isArray(node.excludedModuleNoteIds) ? node.excludedModuleNoteIds : []);
          if (node.excludeModuleContextNote === true && linkedIds[0]) nextExcl.add(linkedIds[0]);
          nextExcl.add(targetModId);
          delete node.excludeModuleContextNote;
          node.excludedModuleNoteIds = Array.from(nextExcl);
        }
        node.updatedAt = Date.now();
        persist();
        showToast('已仅本次排除模块说明（不修改模块本身）');
      } else if (action === 'restore-module-context-note') {
        const targetModId = String(btn.getAttribute('data-module-id') || '').trim();
        const linkedIds = getNodeActiveModuleIdsClient(node);
        if (linkedIds.length <= 1 || !targetModId) {
          delete node.excludeModuleContextNote;
          delete node.excludedModuleNoteIds;
        } else {
          const nextExcl = new Set(Array.isArray(node.excludedModuleNoteIds) ? node.excludedModuleNoteIds : []);
          if (node.excludeModuleContextNote === true && linkedIds[0]) nextExcl.add(linkedIds[0]);
          nextExcl.delete(targetModId);
          delete node.excludeModuleContextNote;
          const arr = Array.from(nextExcl);
          if (arr.length > 0) node.excludedModuleNoteIds = arr;
          else delete node.excludedModuleNoteIds;
        }
        node.updatedAt = Date.now();
        persist();
        showToast('已恢复模块说明（复制草稿时会重新带上）');
      } else if (action === 'save-attachments-as-module') {
        const manualFiles = getNodeAttachmentsByScope(node, 'prompt').filter(a => a && a.kind !== 'image');
        if (manualFiles.length === 0) {
          showToast('当前没有可存为模块的文件路径');
          return;
        }
        const nowIso = new Date().toISOString();
        const firstPath = manualFiles[0].path || '';
        const parentDir = firstPath.replace(/[\\\\/][^\\\\/]+$/, '');
        const parentName = getPathBasenameClient(parentDir);
        const firstName = getPathBasenameClient(firstPath).replace(/\\.[^.]+$/, '');
        const sameParent = manualFiles.every(a => String(a.path || '').replace(/[\\\\/][^\\\\/]+$/, '') === parentDir);
        const modName = (sameParent && parentName ? parentName : (firstName || '我的活动模块')).slice(0, 24);
        const paths = Array.from(new Set(manualFiles.map(a => String(a.path || '').trim()).filter(Boolean)));
        const keywords = Array.from(new Set([
          modName,
          ...manualFiles.map(a => getPathBasenameClient(a.path || '').replace(/\\.[^.]+$/, '')).filter(Boolean)
        ])).slice(0, 8);
        const mod = {
          id: uid('mod'),
          name: modName,
          description: '由草稿附件存成的活动模块',
          ...(keywords.length > 0 ? { keywords } : {}),
          paths,
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
          lastUsedAt: nowIso,
          useCount: 1
        };
        if (!Array.isArray(task.activeModules)) task.activeModules = [];
        task.activeModules.push(mod);
        setNodeActiveModuleIdsClient(node, [mod.id]);
        delete node.excludedModulePaths;
        delete node.excludeModuleContextNote;
        delete node.excludedModuleNoteIds;
        task.lastUsedModuleId = mod.id;
        const movedIds = new Set(manualFiles.map(a => a.id));
        node.attachments = (node.attachments || []).filter(a => !movedIds.has(a.id));
        node.updatedAt = Date.now();
        persist();
        showToast('已存为活动模块「' + mod.name + '」并关联到本草稿');
      } else if (action === 'advice-manage-modules') {
        flushPendingPersist();
        vscode.postMessage({
          type: 'openTaskDetail',
          taskId: task.id,
          subTab: 'advice',
          returnNodeId: node.id
        });
      } else if (action === 'advice-attach-module') {
        const moduleId = btn.getAttribute('data-module-id') || '';
        const mod = linkModuleToNodeClient(task, node, moduleId);
        if (!mod) {
          showToast('未找到这个活动模块，可能已被归档或删除');
          return;
        }
        persist();
        showToast('已关联活动模块「' + mod.name + '」');
      } else if (action === 'advice-detach-module') {
        const moduleId = btn.getAttribute('data-module-id') || '';
        const removed = unlinkModuleFromNodeClient(task, node, moduleId);
        persist();
        showToast(removed ? ('已取消关联活动模块「' + removed.name + '」') : '已取消关联活动模块');
      } else if (action === 'advice-cancel-new-module') {
        adviceNewModuleOpen = false;
        adviceNewModuleDraft = '';
        refreshAdviceContextReadyInPlace(task, node);
      } else if (action === 'advice-create-module') {
        const inp = document.getElementById('advice-new-module-name');
        const rawName = String((inp ? inp.value : adviceNewModuleDraft) || '').trim();
        if (!rawName) {
          showToast('请先输入模块名称');
          if (inp) inp.focus();
          return;
        }
        const nowIso = new Date().toISOString();
        const mod = {
          id: uid('mod'),
          name: rawName.slice(0, 24),
          description: '',
          keywords: [rawName.slice(0, 24)],
          paths: [],
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
          lastUsedAt: nowIso,
          useCount: 1
        };
        if (!Array.isArray(task.activeModules)) task.activeModules = [];
        task.activeModules.push(mod);
        const prevIds = getNodeActiveModuleIdsClient(node);
        setNodeActiveModuleIdsClient(node, prevIds.concat([mod.id]));
        if (prevIds.length === 0) {
          delete node.excludedModulePaths;
          delete node.excludeModuleContextNote;
          delete node.excludedModuleNoteIds;
        }
        task.lastUsedModuleId = mod.id;
        node.updatedAt = Date.now();
        adviceNewModuleOpen = false;
        adviceNewModuleDraft = '';
        persist();
        showToast('已新建活动模块「' + mod.name + '」并关联到本草稿');
      } else if (action === 'toggle-recent-files') {
        adviceRecentFilesOpen = !adviceRecentFilesOpen;
        if (adviceRecentFilesOpen) requestRecentFilesScanIfNeeded(task, false);
        refreshAdviceContextReadyInPlace(task, node);
      } else if (action === 'toggle-recent-file') {
        const filePath = btn.getAttribute('data-att-path') || '';
        const fileName = btn.getAttribute('data-att-name') || getPathBasenameClient(filePath);
        if (!filePath) return;
        if (!Array.isArray(node.attachments)) node.attachments = [];
        const existingIdx = node.attachments.findIndex(a => a && (a.scope || 'prompt') === 'prompt' && String(a.path || '').trim() === filePath);
        if (existingIdx >= 0) {
          node.attachments.splice(existingIdx, 1);
          showToast('已取消附带「' + fileName + '」');
        } else {
          node.attachments.push({
            id: uid('att'),
            name: fileName,
            path: filePath,
            kind: isImageAttachmentClient(filePath, '') ? 'image' : 'file',
            scope: 'prompt',
            createdAt: Date.now()
          });
          showToast('已附带「' + fileName + '」（复制草稿时自动带上路径）');
        }
        node.updatedAt = Date.now();
        persist(true);
        refreshPromptAttachmentStripInPlace(task, node);
        refreshAdviceContextReadyInPlace(task, node);
      } else if (action === 'open-ref-picker') {
        const scope = btn.getAttribute('data-ref-scope') === 'waiting' ? 'waiting' : 'prompt';
        openRefPickerModal(task, node, scope);
      } else if (action === 'open-ref-node') {
        hideInlineRefPopoverNow();
        const refNodeId = btn.getAttribute('data-ref-node-id') || '';
        const refTaskId = btn.getAttribute('data-ref-task-id') || '';
        if (refNodeId) {
          vscode.postMessage({
            type: 'openInEditor',
            nodeId: refNodeId,
            taskId: refTaskId || task.id,
            preserveFocus: false
          });
        }
      } else if (action === 'remove-ref-node') {
        const refNodeId = btn.getAttribute('data-ref-node-id') || '';
        const refScope = btn.getAttribute('data-ref-scope') === 'waiting' ? 'waiting' : 'prompt';
        node.refs = (node.refs || []).filter(r => !(r && r.nodeId === refNodeId && (r.scope || 'prompt') === refScope));
        if (node.refs.length === 0) delete node.refs;
        node.updatedAt = Date.now();
        const snap = captureFocusState();
        persist();
        restoreFocusState(snap);
        showToast('已移除关联引用');
      } else if (action === 'toggle-prompt-advice') {
        if (adviceExpanded) {
          adviceExpanded = false;
          render();
        } else {
          requestPromptAdvice(task, node, 'local', false);
        }
      } else if (action === 'close-prompt-advice') {
        adviceExpanded = false;
        render();
      } else if (action === 'open-advice-theme-settings') {
        flushPendingPersist();
        vscode.postMessage({
          type: 'openTaskDetail',
          taskId: task.id,
          subTab: 'advice',
          returnNodeId: node.id
        });
      } else if (action === 'toggle-advice-prep-context') {
        adviceReviewContextOpen = !adviceReviewContextOpen;
        refreshAdvicePanelInPlace(task, node);
      } else if (action === 'toggle-advice-extra-tools') {
        adviceExtraToolsOpen = !adviceExtraToolsOpen;
        refreshAdvicePanelInPlace(task, node);
      } else if (action === 'clear-advice-local-filter') {
        adviceLocalFilterQuery = '';
        const filterInp = document.getElementById('advice-local-filter-input');
        if (filterInp) filterInp.value = '';
        if (!refreshLocalCatalogBodyOnly(task, node)) {
          refreshAdvicePanelInPlace(task, node);
        }
        requestAnimationFrame(() => document.getElementById('advice-local-filter-input')?.focus());
      } else if (action === 'set-advice-tab') {
        const nextTab = btn.getAttribute('data-advice-tab') === 'ai' ? 'ai' : 'local';
        adviceTabByNodeId[node.id] = nextTab;
        refreshAdvicePanelInPlace(task, node);
      } else if (action === 'toggle-advice-dialog-context') {
        const nextVal = !resolveAdviceIncludeContextClient(task, node);
        adviceIncludeContextByNodeId[node.id] = nextVal;
        requestPromptAdvice(task, node, 'local', true, true);
      } else if (action === 'advice-locate-quote') {
        const quote = btn.getAttribute('data-quote') || '';
        const ta = document.getElementById('doc-prompt-textarea');
        if (quote && ta) {
          const cur = String(ta.value || '');
          const idx = cur.indexOf(quote);
          if (idx >= 0) {
            scrollTextareaRangeIntoView(ta, idx, idx + quote.length);
            showToast('🎯 已在左侧正文高亮定位对应原句');
          } else {
            showToast('这句话刚才好像改过字，已在原文里找不到完全一致的一句');
          }
        }
      } else if (action === 'run-prompt-advice-cli') {
        requestPromptAdvice(task, node, 'cli', true);
      } else if (action === 'cancel-prompt-advice-cli') {
        const curRunId = adviceRunIdByNodeId[node.id] || ('advice:' + node.id);
        vscode.postMessage({ type: 'cancelPromptAdviceCli', nodeId: node.id, runId: curRunId });
      } else if (action === 'toggle-advice-inspector') {
        const nextOpen = !adviceInspectorOpenByNodeId[node.id];
        adviceInspectorOpenByNodeId[node.id] = nextOpen;
        if (nextOpen && !advicePromptByNodeId[node.id]) {
          requestPromptAdvice(task, node, 'local', true, true, { previewPromptOnly: true });
        }
        refreshAdvicePanelInPlace(task, node);
      } else if (action === 'relay-advice-external') {
        const ta = document.getElementById('advice-prompt-editor');
        const cachedPrompt = ta ? String(ta.value || '').trim() : String(advicePromptByNodeId[node.id] || '').trim();
        const dlg = node.dialogId ? (task.dialogs || []).find(d => d.id === node.dialogId) : null;
        if (cachedPrompt) {
          vscode.postMessage({
            type: 'startAiExternalRelay',
            aiJobKind: 'writing_advice',
            taskId: task.id,
            dialogId: dlg ? dlg.id : '',
            nodeId: node.id,
            targetAiTool: dlg ? (dlg.aiTool || '') : '',
            promptText: cachedPrompt
          });
        } else {
          adviceRelayPendingNodeId = node.id;
          requestPromptAdvice(task, node, 'local', true, true, { previewPromptOnly: true });
        }
      } else if (action === 'copy-advice-prompt') {
        const ta = document.getElementById('advice-prompt-editor');
        const cachedPrompt = ta ? String(ta.value || '').trim() : String(advicePromptByNodeId[node.id] || '').trim();
        if (cachedPrompt) {
          copyText(cachedPrompt, '📋 已复制本次 AI 分析指令，可贴给外部 AI 后再把回复粘回来');
        } else {
          adviceCopyPendingNodeId = node.id;
          requestPromptAdvice(task, node, 'local', true, true, { previewPromptOnly: true });
        }
      } else if (action === 'run-prompt-advice-custom') {
        const ta = document.getElementById('advice-prompt-editor');
        const customPrompt = ta ? String(ta.value || '').trim() : String(advicePromptByNodeId[node.id] || '').trim();
        if (!customPrompt) {
          showToast('请先填写分析指令');
          return;
        }
        advicePromptByNodeId[node.id] = customPrompt;
        requestPromptAdvice(task, node, 'cli', true, false, { customPrompt });
      } else if (action === 'toggle-advice-external-paste') {
        adviceInspectorOpenByNodeId[node.id] = true;
        adviceExternalPasteOpenByNodeId[node.id] = !adviceExternalPasteOpenByNodeId[node.id];
        refreshAdvicePanelInPlace(task, node);
        if (adviceExternalPasteOpenByNodeId[node.id]) {
          requestAnimationFrame(() => document.getElementById('advice-external-reply-input')?.focus());
        }
      } else if (action === 'apply-advice-external-reply') {
        const inp = document.getElementById('advice-external-reply-input');
        const extRaw = inp ? String(inp.value || '').trim() : String(adviceExternalPasteDraftByNodeId[node.id] || '').trim();
        if (!extRaw) {
          showToast('请先粘贴外部 AI 回复的内容');
          if (inp) inp.focus();
          return;
        }
        adviceExternalPasteDraftByNodeId[node.id] = '';
        adviceExternalPasteOpenByNodeId[node.id] = false;
        requestPromptAdvice(task, node, 'cli', true, true, {
          externalRawOutput: extRaw,
          customPrompt: advicePromptByNodeId[node.id] || ''
        });
      } else if (action === 'submit-advice-followup') {
        const inp = document.getElementById('advice-followup-input');
        const note = inp ? String(inp.value || '').trim() : String(adviceFollowupDraftByNodeId[node.id] || '').trim();
        if (!note) {
          showToast('请先写一句想让 AI 怎么改的说明');
          if (inp) inp.focus();
          return;
        }
        adviceFollowupDraftByNodeId[node.id] = '';
        requestPromptAdvice(task, node, 'cli', true, false, {
          followUpNote: note,
          resumeSessionId: adviceSessionIdByNodeId[node.id] || '',
          customPrompt: advicePromptByNodeId[node.id] || ''
        });
      } else if (action === 'advice-insert-text') {
        const ins = btn.getAttribute('data-insert-text') || '';
        if (!ins) return;
        const targetQuote = btn.getAttribute('data-target-quote') || '';
        const ta = document.getElementById('doc-prompt-textarea');
        if (ta) {
          const cur = String(ta.value || '');
          const qIdx = targetQuote ? cur.indexOf(targetQuote) : -1;
          if (qIdx >= 0) {
            const afterQ = qIdx + targetQuote.length;
            const nextNl = cur.indexOf('\\n', afterQ);
            const insertAt = nextNl >= 0 ? nextNl : cur.length;
            const prefix = cur.slice(0, insertAt);
            const suffix = cur.slice(insertAt);
            const insertedChunk = '\\n' + ins;
            ta.value = prefix + insertedChunk + suffix;
            syncTextareaToModel(ta);
            refreshAdvicePanelInPlace(task, node);
            scrollTextareaRangeIntoView(ta, insertAt + 1, insertAt + insertedChunk.length);
            showToast('✓ 已紧跟对应原句写进左侧正文，可直接微调');
          } else if (ins.trim().startsWith('/') || isAgyChipString(ins.trim())) {
            const cmdTrim = ins.trim();
            const replacePlain = (btn.getAttribute('data-replace-plain') || '').trim();
            if (replacePlain) {
              const barePlain = replacePlain.replace(/^\\/+/, '').replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
              const plainSwapRe = new RegExp('(^|[\\\\s(])\\\\/' + barePlain + '(?=\\\\b|$)', 'im');
              if (plainSwapRe.test(cur)) {
                ta.value = cur.replace(plainSwapRe, (_m, lead) => lead + cmdTrim);
                syncTextareaToModel(ta);
                refreshAdvicePanelInPlace(task, node);
                const pos = ta.value.indexOf(cmdTrim);
                scrollTextareaRangeIntoView(ta, Math.max(0, pos), Math.max(0, pos) + cmdTrim.length);
                showToast('✓ 已替换为 Antigravity 自动触发格式');
                return;
              }
            }
            const trimmedCur = cur.replace(/^\\s+/, '');
            const curStartsCmd = trimmedCur.startsWith('/') || isAgyChipString(trimmedCur.split(/\\s+/)[0]);
            const sep = trimmedCur ? (curStartsCmd ? '\\n' : ' ') : '';
            ta.value = cmdTrim + (sep || ' ') + trimmedCur;
            syncTextareaToModel(ta);
            refreshAdvicePanelInPlace(task, node);
            scrollTextareaRangeIntoView(ta, 0, cmdTrim.length);
            showToast('✓ 已按斜杠命令格式插入指令开头');
          } else {
            const sep = cur.trim() ? '\\n\\n' : '';
            const base = cur.replace(/\\s+$/, '');
            ta.value = base + sep + ins;
            syncTextareaToModel(ta);
            refreshAdvicePanelInPlace(task, node);
            const startPos = base.length + sep.length;
            scrollTextareaRangeIntoView(ta, startPos, ta.value.length);
            showToast('✓ 已放入左侧正文末尾，可直接预览与微调');
          }
        }
      } else if (action === 'advice-open-file') {
        const fp = btn.getAttribute('data-file-path') || '';
        if (fp) vscode.postMessage({ type: 'openLocalFile', filePath: fp });
      }
    });

    document.addEventListener('change', (e) => {
      const target = e.target;
      if (!target || !target.getAttribute) return;
      const changeAct = target.getAttribute('data-change-action');
      if (changeAct === 'advice-module-select') {
        const task = getActiveTask();
        const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
        if (!task || !found) return;
        const node = found.node;
        const chosen = String(target.value || '');
        if (chosen === '__new__') {
          adviceNewModuleOpen = true;
          adviceNewModuleDraft = '';
          target.value = '';
          refreshAdviceContextReadyInPlace(task, node);
          requestAnimationFrame(() => {
            const inp = document.getElementById('advice-new-module-name');
            if (inp) inp.focus();
          });
          return;
        }
        if (chosen === '__manage__') {
          target.value = '';
          flushPendingPersist();
          vscode.postMessage({
            type: 'openTaskDetail',
            taskId: task.id,
            subTab: 'advice',
            returnNodeId: node.id
          });
          return;
        }
        if (!chosen) {
          target.value = '';
          return;
        }
        const mod = linkModuleToNodeClient(task, node, chosen);
        target.value = '';
        if (!mod) {
          showToast('未找到这个活动模块，可能已被归档或删除');
          return;
        }
        adviceNewModuleOpen = false;
        persist();
        showToast('已关联活动模块「' + mod.name + '」');
        return;
      }
    });

    document.addEventListener('compositionstart', () => {
      isDetailComposing = true;
    });

    document.addEventListener('compositionend', (e) => {
      isDetailComposing = false;
      const target = e.target;
      if (target && target.id === 'advice-local-filter-input') {
        adviceLocalFilterQuery = String(target.value || '');
        refreshLocalCatalogBodyOnly();
        return;
      }
      if (target && target.id === 'advice-prompt-editor') {
        if (selectedNodeId) advicePromptByNodeId[selectedNodeId] = target.value;
        return;
      }
      if (target && target.id === 'advice-new-module-name') {
        adviceNewModuleDraft = String(target.value || '');
        return;
      }
      if (target && target.id === 'advice-followup-input') {
        if (selectedNodeId) adviceFollowupDraftByNodeId[selectedNodeId] = target.value;
        return;
      }
      if (target && target.id === 'advice-external-reply-input') {
        if (selectedNodeId) adviceExternalPasteDraftByNodeId[selectedNodeId] = target.value;
        return;
      }
      const metaRole = target && target.getAttribute ? target.getAttribute('data-meta-role') : null;
      if (metaRole === 'key' || metaRole === 'value') {
        const idx = parseInt(target.getAttribute('data-meta-idx') || '-1', 10);
        const task = getActiveTask();
        const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
        if (found && Array.isArray(found.node.customMeta) && idx >= 0 && idx < found.node.customMeta.length) {
          found.node.customMeta[idx][metaRole] = target.value;
          found.node.updatedAt = Date.now();
          schedulePersist(160);
          refreshMetaToggleOnly();
        }
      } else {
        const inputType = target && target.getAttribute ? target.getAttribute('data-input') : null;
        if (inputType === 'node-prompt' || inputType === 'node-waiting-notes') {
          syncTextareaToModel(target, false);
          if (inputType === 'node-prompt' && adviceExpanded) {
            scheduleModuleSuggestRefresh();
          }
        }
      }
      if (pendingDetailStateUpdate) {
        const queued = pendingDetailStateUpdate;
        pendingDetailStateUpdate = null;
        window.dispatchEvent(new MessageEvent('message', { data: queued }));
      } else if (pendingAttachmentPreviewRefresh) {
        refreshAttachmentThumbnailsInPlace();
      }
    });

    document.addEventListener('input', (e) => {
      const target = e.target;
      if (target && target.id === 'advice-local-filter-input') {
        adviceLocalFilterQuery = String(target.value || '');
        if (!isDetailComposing && !e.isComposing) {
          refreshLocalCatalogBodyOnly();
        }
        return;
      }
      if (target && target.id === 'advice-prompt-editor') {
        if (selectedNodeId) advicePromptByNodeId[selectedNodeId] = target.value;
        return;
      }
      if (target && target.id === 'advice-new-module-name') {
        adviceNewModuleDraft = String(target.value || '');
        return;
      }
      if (target && target.id === 'advice-followup-input') {
        if (selectedNodeId) adviceFollowupDraftByNodeId[selectedNodeId] = target.value;
        return;
      }
      if (target && target.id === 'advice-external-reply-input') {
        if (selectedNodeId) adviceExternalPasteDraftByNodeId[selectedNodeId] = target.value;
        return;
      }
      const metaRole = target && target.getAttribute ? target.getAttribute('data-meta-role') : null;
      if (metaRole === 'key' || metaRole === 'value') {
        const idx = parseInt(target.getAttribute('data-meta-idx') || '-1', 10);
        const task = getActiveTask();
        const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
        if (!found || !Array.isArray(found.node.customMeta) || idx < 0 || idx >= found.node.customMeta.length) return;
        found.node.customMeta[idx][metaRole] = target.value;
        found.node.updatedAt = Date.now();
        if (!isDetailComposing && !e.isComposing) schedulePersist(180);
        refreshMetaToggleOnly();
        return;
      }
      const inputType = target.getAttribute('data-input');
      if (!inputType) return;
      const task = getActiveTask();
      const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
      if (!found) return;
      const node = found.node;

      if (inputType === 'node-prompt') {
        const prevRefsLen = Array.isArray(node.refs) ? node.refs.length : 0;
        node.promptText = target.value;
        pruneDeletedInlineRefsClient(node, 'prompt', target.value);
        const refsChanged = (Array.isArray(node.refs) ? node.refs.length : 0) !== prevRefsLen;
        scheduleEditorVisualSync(target, 'node-prompt');
        if (!isDetailComposing && !e.isComposing) {
          if (adviceExpanded) {
            schedulePromptAdviceLocalRefresh(task, node, target.value);
            scheduleModuleSuggestRefresh(task, node, target.value);
          }
          scheduleTextPatchPersist(task, node, 'promptText', refsChanged, 200);
        }
      } else if (inputType === 'node-waiting-notes') {
        const prevRefsLen = Array.isArray(node.refs) ? node.refs.length : 0;
        node.waitingNotes = target.value;
        pruneDeletedInlineRefsClient(node, 'waiting', target.value);
        const refsChanged = (Array.isArray(node.refs) ? node.refs.length : 0) !== prevRefsLen;
        scheduleEditorVisualSync(target, 'node-waiting-notes');
        if (!isDetailComposing && !e.isComposing) {
          scheduleTextPatchPersist(task, node, 'waitingNotes', refsChanged, 200);
        }
      }
    });

    document.addEventListener('focusout', (e) => {
      const el = e.target;
      if (!el || !el.getAttribute) return;
      if (el.getAttribute('data-input') || el.getAttribute('data-meta-role')) {
        flushPendingPersist();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPendingPersist();
    });

    window.addEventListener('pagehide', () => {
      flushPendingPersist();
    });

    document.addEventListener('keydown', (e) => {
      const target = e.target;
      if (target && target.id === 'advice-local-filter-input' && e.key === 'Escape' && !e.isComposing) {
        if (adviceLocalFilterQuery || target.value) {
          e.preventDefault();
          adviceLocalFilterQuery = '';
          target.value = '';
          refreshLocalCatalogBodyOnly();
        } else {
          target.blur();
        }
        return;
      }
      if (target && target.id === 'doc-free-tag-input' && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        document.querySelector('[data-action="add-free-tag"]')?.click();
        return;
      }
      if (target && target.id === 'advice-followup-input' && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        document.querySelector('[data-action="submit-advice-followup"]')?.click();
        return;
      }
      if (target && target.id === 'advice-new-module-name' && !e.isComposing) {
        if (e.key === 'Enter') {
          e.preventDefault();
          document.querySelector('[data-action="advice-create-module"]')?.click();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          document.querySelector('[data-action="advice-cancel-new-module"]')?.click();
          return;
        }
      }
      if (target && target.getAttribute && target.getAttribute('data-meta-role') && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        target.blur();
        return;
      }
      if (target && target.getAttribute('data-md-editor') === 'true') {
        const isMod = e.metaKey || e.ctrlKey;
        const k = (e.key || '').toLowerCase();

        if (isMod && e.key === 'Enter') {
          e.preventDefault();
          if (target.id === 'doc-prompt-textarea') {
            document.querySelector('[data-action="copy-prompt"]')?.click();
          }
          return;
        }
        if (isMod && k === 'b') {
          e.preventDefault();
          applyMarkdownFormat(target, 'bold');
          return;
        }
        if (isMod && (k === 'e' || k === 'k')) {
          e.preventDefault();
          applyMarkdownFormat(target, 'code');
          return;
        }
        if (isMod && k === 'l') {
          e.preventDefault();
          toggleLineTaskState(target);
          return;
        }

        // Wrap active selection with matching delimiters
        const wrapPairs = { '\`': '\`', '*': '*', '"': '"', '(': ')', '[': ']' };
        const start = target.selectionStart || 0;
        const end = target.selectionEnd || 0;
        if (!isMod && !e.altKey && !e.isComposing && !isDetailComposing && wrapPairs[e.key] && start !== end) {
          e.preventDefault();
          const val = target.value || '';
          const closeChar = wrapPairs[e.key];
          target.value = val.slice(0, start) + e.key + val.slice(start, end) + closeChar + val.slice(end);
          target.setSelectionRange(start + 1, end + 1);
          syncTextareaToModel(target);
          return;
        }

        if (e.key === 'Tab' && !e.isComposing && !isDetailComposing) {
          e.preventDefault();
          const val = target.value || '';
          const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
          let lineEnd = val.indexOf('\\n', end);
          if (lineEnd === -1) lineEnd = val.length;
          const block = val.slice(lineStart, lineEnd);
          const lines = block.split('\\n');
          if (e.shiftKey) {
            let removedBeforeStart = 0;
            let totalRemoved = 0;
            const outLines = lines.map((line, i) => {
              const m = line.match(/^ {1,2}|^\\t/);
              const rm = m ? m[0].length : 0;
              if (i === 0) removedBeforeStart = Math.min(rm, Math.max(0, start - lineStart));
              totalRemoved += rm;
              return line.slice(rm);
            });
            target.value = val.slice(0, lineStart) + outLines.join('\\n') + val.slice(lineEnd);
            target.setSelectionRange(Math.max(lineStart, start - removedBeforeStart), Math.max(lineStart, end - totalRemoved));
          } else if (start === end && lines.length === 1 && start > lineStart && !/^\\s*([-*]|\\d+\\.)\\s/.test(lines[0])) {
            target.value = val.slice(0, start) + '  ' + val.slice(end);
            target.setSelectionRange(start + 2, start + 2);
          } else {
            const inLines = lines.map(line => '  ' + line);
            target.value = val.slice(0, lineStart) + inLines.join('\\n') + val.slice(lineEnd);
            target.setSelectionRange(start + 2, end + inLines.length * 2);
          }
          syncTextareaToModel(target);
          return;
        }

        if (e.key === 'Enter' && !e.shiftKey && !isMod && !e.isComposing && start === end) {
          const val = target.value || '';
          const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
          const upToCursor = val.slice(lineStart, start);
          const taskMatch = upToCursor.match(/^(\\s*)([-*])\\s\\[(?: |x|X)\\]\\s(.*)$/);
          const ulMatch = !taskMatch && upToCursor.match(/^(\\s*)([-*•])\\s(.*)$/);
          const olMatch = !taskMatch && !ulMatch && upToCursor.match(/^(\\s*)(\\d+)\\.\\s(.*)$/);
          const qtMatch = !taskMatch && !ulMatch && !olMatch && upToCursor.match(/^(\\s*>\\s)(.*)$/);

          const m = taskMatch || ulMatch || olMatch || qtMatch;
          if (m) {
            e.preventDefault();
            const bodyText = taskMatch ? taskMatch[3] : (ulMatch ? ulMatch[3] : (olMatch ? olMatch[3] : qtMatch[2]));
            if (!bodyText.trim()) {
              // Empty bullet -> exit list cleanly
              target.value = val.slice(0, lineStart) + val.slice(start);
              target.setSelectionRange(lineStart, lineStart);
            } else {
              let nextPrefix = '';
              if (taskMatch) nextPrefix = taskMatch[1] + taskMatch[2] + ' [ ] ';
              else if (ulMatch) nextPrefix = ulMatch[1] + ulMatch[2] + ' ';
              else if (olMatch) nextPrefix = olMatch[1] + (Number(olMatch[2]) + 1) + '. ';
              else nextPrefix = qtMatch[1];
              const insert = '\\n' + nextPrefix;
              target.value = val.slice(0, start) + insert + val.slice(end);
              const pos = start + insert.length;
              target.setSelectionRange(pos, pos);
            }
            syncTextareaToModel(target);
            return;
          }
        }
      }
    });

    function inferAttachmentScopeForTarget(el, node) {
      if (document.body && document.body.classList.contains('is-session-turn')) return 'waiting';
      if (el && el.closest && el.closest('.waiting-pane')) return 'waiting';
      if (el && el.id === 'doc-prompt-textarea') return 'prompt';
      if (el && el.closest && el.closest('.doc-editor[data-drop-scope="waiting"]')) return 'waiting';
      return 'prompt';
    }

    function sendImageFilesAsAttachments(fileList, nodeId, scope) {
      const imgs = Array.from(fileList || []).filter(f => f && ((f.type && f.type.startsWith('image/')) || /\\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i.test(f.name || '')));
      if (imgs.length === 0) return false;
      imgs.forEach(file => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            vscode.postMessage({
              type: 'saveClipboardImage',
              nodeId,
              scope,
              dataUrl: reader.result,
              mimeType: file.type || 'image/png',
              fileName: file.name || ''
            });
          }
        };
        reader.readAsDataURL(file);
      });
      return true;
    }

    document.addEventListener('paste', (e) => {
      const task = getActiveTask();
      const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
      if (!found || !e.clipboardData) return;
      const node = found.node;
      const scope = inferAttachmentScopeForTarget(e.target, node);

      const imageFiles = [];
      const items = e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
      for (const item of items) {
        if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length === 0 && e.clipboardData.files && e.clipboardData.files.length > 0) {
        for (const f of Array.from(e.clipboardData.files)) {
          if (f && ((f.type && f.type.startsWith('image/')) || /\\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i.test(f.name || ''))) {
            imageFiles.push(f);
          }
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        sendImageFilesAsAttachments(imageFiles, node.id, scope);
        return;
      }

      const plain = e.clipboardData.getData('text/plain') || '';
      const pastedRefId = extractPastedNodeRefIdClient(plain);
      if (pastedRefId) {
        const res = addNodeRefClient(state, node, pastedRefId, scope);
        if (res.ok || res.isSelf || /^\\[\\[node:/i.test(plain.trim())) {
          e.preventDefault();
          if (res.ok) {
            const pasteTargetTa = (e.target && e.target.tagName === 'TEXTAREA')
              ? e.target
              : resolveTargetTextareaForScope(scope);
            if (pasteTargetTa && res.token) {
              insertInlineRefTokenIntoTextarea(pasteTargetTa, res.token);
            } else {
              const snap = captureFocusState();
              persist();
              restoreFocusState(snap);
            }
            showToast('🔗 已在编辑框插入内联超链 ' + res.token + '（点击跳转，悬停可分屏；复制给 AI 会自动展开内容）');
          } else {
            showToast(res.reason || '未找到对应需求 ID');
          }
          return;
        }
      }

      const targetTag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      const isTextInput = targetTag === 'TEXTAREA' || targetTag === 'INPUT' || (e.target && e.target.isContentEditable);
      if (!isTextInput) {
        if (plain.trim()) {
          e.preventDefault();
          vscode.postMessage({ type: 'addAttachmentsFromClipboardText', nodeId: node.id, scope, text: plain });
        }
      }
    });

    document.addEventListener('dragover', (e) => {
      const editor = e.target && e.target.closest ? e.target.closest('.doc-editor, .sent-edit-stage') : null;
      const dt = e.dataTransfer;
      if (!editor || !dt) return;
      const types = Array.from(dt.types || []);
      if (types.includes('text/x-collab-node')) return;
      if (types.includes('Files') || types.includes('text/uri-list') || types.includes('application/vnd.code.uri-list') || types.includes('resourceurls')) {
        e.preventDefault();
        dt.dropEffect = 'copy';
        const box = editor.classList.contains('doc-editor') ? editor : editor.closest('.doc-editor');
        document.querySelectorAll('.doc-editor.is-drag-over').forEach(el => { if (el !== box) el.classList.remove('is-drag-over'); });
        if (box) box.classList.add('is-drag-over');
      }
    });

    document.addEventListener('dragleave', (e) => {
      const box = e.target && e.target.closest ? e.target.closest('.doc-editor.is-drag-over') : null;
      if (box && (!e.relatedTarget || !box.contains(e.relatedTarget))) {
        box.classList.remove('is-drag-over');
      }
    });

    document.addEventListener('drop', (e) => {
      document.querySelectorAll('.doc-editor.is-drag-over').forEach(el => el.classList.remove('is-drag-over'));
      const editor = e.target && e.target.closest ? e.target.closest('.doc-editor, .sent-edit-stage') : null;
      const dt = e.dataTransfer;
      if (!editor || !dt) return;
      const types = Array.from(dt.types || []);
      if (types.includes('text/x-collab-node')) return;

      const task = getActiveTask();
      const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
      if (!found) return;
      const node = found.node;
      const scope = editor.getAttribute('data-drop-scope') || (editor.classList.contains('waiting-pane') ? 'waiting' : 'prompt');

      const uriText = dt.getData('text/uri-list') || dt.getData('application/vnd.code.uri-list') || dt.getData('resourceurls') || dt.getData('text/plain') || '';
      if (uriText.trim() && (/^(file:\\/\\/|\\/|~\\/|\\[)/m.test(uriText.trim()))) {
        e.preventDefault();
        vscode.postMessage({ type: 'resolveDroppedPaths', nodeId: node.id, scope, rawText: uriText });
        return;
      }
      if (dt.files && dt.files.length > 0) {
        e.preventDefault();
        if (!sendImageFilesAsAttachments(dt.files, node.id, scope)) {
          const pathsText = Array.from(dt.files).map(f => (typeof window.__resolveDroppedFilePath === 'function' ? window.__resolveDroppedFilePath(f) : f.path) || '').filter(Boolean).join('\\n');
          if (pathsText) {
            vscode.postMessage({ type: 'resolveDroppedPaths', nodeId: node.id, scope, rawText: pathsText });
          } else {
            showToast('请点击「🖼 附件」选择非图片文件，或直接粘贴路径');
          }
        }
      }
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'tabVisibility') {
        detailTabVisible = Boolean(msg.visible);
        if (detailTabVisible && detailDirtyRender) {
          detailDirtyRender = false;
          render();
          if (adviceExpanded) {
            const nextT = getActiveTask();
            const nextHit = nextT && selectedNodeId ? findNodeAndParent(nextT.nodes, selectedNodeId) : null;
            if (nextT && nextHit && nextHit.node && isDraftNodeClient(nextT, nextHit.node)) {
              requestPromptAdvice(nextT, nextHit.node, 'local', false, true);
            }
          }
        }
        return;
      }
      if (msg.type === 'nodeTextPatched') {
        if (msg.sourceId && msg.sourceId === VIEW_ID) return;
        const patched = applyNodeTextPatchToStateClient(state, msg);
        if (!patched || !selectedNodeId || patched.node.id !== selectedNodeId) return;
        if (!detailTabVisible) {
          detailDirtyRender = true;
          return;
        }
        const activeEl = document.activeElement;
        if (patched.field === 'promptText') {
          const ta = document.getElementById('doc-prompt-textarea');
          if (ta && activeEl !== ta) {
            ta.value = patched.node.promptText || '';
            flushEditorVisualSync(ta, 'node-prompt');
          } else if (!ta) {
            const turnBody = document.querySelector('.turn-archive-body');
            if (turnBody) {
              const pAtts = getNodeAttachmentsByScope(patched.node, 'prompt');
              const pText = String(patched.node.promptText || '').replace(/\\r\\n?/g, '\\n');
              turnBody.innerHTML = renderEditorBackdrop(
                pText || (pAtts.length > 0 ? ('（无正文文字 · 已附带 ' + pAtts.length + ' 个附件）') : '（本轮原话为空）'),
                { node: patched.node, scope: 'prompt', tasks: state && state.tasks }
              );
            }
          }
          if (!(patched.node.title || '').trim()) {
            reportDetailTabMeta(patched.task, patched.node);
          }
        } else if (patched.field === 'waitingNotes') {
          const waitTa = document.getElementById('doc-waiting-textarea');
          if (waitTa && activeEl !== waitTa) {
            waitTa.value = patched.node.waitingNotes || '';
            flushEditorVisualSync(waitTa, 'node-waiting-notes');
          }
        }
        return;
      }
      if (msg.type === 'stateUpdate') {
        if (Object.prototype.hasOwnProperty.call(msg, 'studioIndex')) {
          studioIndexClientCache = msg.studioIndex || null;
        }
        if (msg.sourceId && msg.sourceId === VIEW_ID) return;
        if (!detailTabVisible && detailHasRenderedOnce) {
          state = msg.state;
          detailDirtyRender = true;
          return;
        }
        const activeEl = document.activeElement;
        const activeId = activeEl && activeEl.id ? activeEl.id : '';
        const fieldById = {
          'doc-prompt-textarea': 'promptText',
          'doc-waiting-textarea': 'waitingNotes'
        };
        const isMetaInputFocused = Boolean(
          activeEl &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
          activeEl.closest &&
          activeEl.closest('.doc-meta-panel')
        );
        const isAdviceInputFocused = Boolean(
          activeEl &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
          activeEl.closest &&
          activeEl.closest('.doc-advice-panel')
        );
        const refreshAdviceOnStateUpdate = (t, n) => {
          if (!adviceExpanded || !t || !n || adviceCliPending || !isDraftNodeClient(t, n)) return;
          const prevAdvice = adviceByNodeId[n.id];
          const inManualReview = Boolean((prevAdvice && prevAdvice.source === 'cli') || adviceManualReviewRequestedByNodeId[n.id]);
          if (!inManualReview) {
            requestPromptAdvice(t, n, 'local', true, true);
          }
        };
        if ((Object.prototype.hasOwnProperty.call(fieldById, activeId) || isMetaInputFocused || isAdviceInputFocused) && selectedNodeId) {
          const prevTask = getActiveTask();
          const prevHit = prevTask ? findNodeAndParent(prevTask.nodes, selectedNodeId) : null;
          const nextTask = (selectedTaskId ? (msg.state.tasks || []).find(t => t.id === selectedTaskId) : null)
            || (msg.state.tasks || []).find(t => t.id === msg.state.activeTaskId)
            || (msg.state.tasks || [])[0];
          const nextHit = nextTask ? findNodeAndParent(nextTask.nodes, selectedNodeId) : null;
          if (
            prevTask && nextTask && prevTask.id === nextTask.id &&
            prevHit && nextHit
          ) {
            const field = fieldById[activeId];
            if (field) {
              // 保留正在输入/IME 组词中的实时文本与原生选区，不重建 textarea DOM
              nextHit.node[field] = activeEl.value || '';
              state = msg.state;
              refreshDetailTopAndMetaSummaryOnly();
              refreshAdviceOnStateUpdate(nextTask, nextHit.node);
              return;
            }
            if (isMetaInputFocused) {
              const role = activeEl.getAttribute && activeEl.getAttribute('data-meta-role');
              if (role === 'key' || role === 'value') {
                const idx = parseInt(activeEl.getAttribute('data-meta-idx') || '-1', 10);
                if (!Array.isArray(nextHit.node.customMeta)) {
                  nextHit.node.customMeta = Array.isArray(prevHit.node.customMeta) ? prevHit.node.customMeta.map(x => ({ ...x })) : [];
                }
                if (nextHit.node.customMeta[idx]) {
                  nextHit.node.customMeta[idx][role] = activeEl.value || '';
                }
              }
              state = msg.state;
              refreshDetailTopAndMetaSummaryOnly();
              refreshAdviceOnStateUpdate(nextTask, nextHit.node);
              return;
            }
            if (isAdviceInputFocused) {
              state = msg.state;
              refreshDetailTopAndMetaSummaryOnly();
              refreshAdviceOnStateUpdate(nextTask, nextHit.node);
              return;
            }
          }
        }
        if (isDetailComposing) {
          pendingDetailStateUpdate = msg;
          return;
        }
        if ((detailPersistTimer || pendingTextPatch) && selectedNodeId) {
          const prevTask = getActiveTask();
          const prevHit = prevTask ? findNodeAndParent(prevTask.nodes, selectedNodeId) : null;
          const nextTask = (selectedTaskId ? (msg.state.tasks || []).find(t => t.id === selectedTaskId) : null)
            || (msg.state.tasks || []).find(t => t.id === msg.state.activeTaskId)
            || (msg.state.tasks || [])[0];
          const nextHit = nextTask ? findNodeAndParent(nextTask.nodes, selectedNodeId) : null;
          if (prevTask && nextTask && prevTask.id === nextTask.id && prevHit && nextHit) {
            nextHit.node.promptText = prevHit.node.promptText;
            nextHit.node.waitingNotes = prevHit.node.waitingNotes;
            if (prevHit.node.customMeta !== undefined) {
              nextHit.node.customMeta = prevHit.node.customMeta;
            }
          }
        }
        const focusSnap = captureFocusState();
        state = msg.state;
        if (!detailDirtyRender && !metaDrawerExpanded && computeDetailRenderSignature() === lastDetailRenderSig) {
          const sameTask = getActiveTask();
          const sameHit = sameTask && selectedNodeId ? findNodeAndParent(sameTask.nodes, selectedNodeId) : null;
          if (sameHit && sameHit.node && isDraftNodeClient(sameTask, sameHit.node)) {
            refreshAdviceOnStateUpdate(sameTask, sameHit.node);
          }
          return;
        }
        detailDirtyRender = false;
        render();
        restoreFocusState(focusSnap);
        const postRenderTask = getActiveTask();
        const postRenderHit = postRenderTask && selectedNodeId ? findNodeAndParent(postRenderTask.nodes, selectedNodeId) : null;
        if (postRenderHit && postRenderHit.node) {
          refreshAdviceOnStateUpdate(postRenderTask, postRenderHit.node);
        }
      } else if (msg.type === 'selectionUpdate') {
        if (INITIAL_NODE_ID && msg.isInitialReady) return;
        const nextNodeId = msg.nodeId ?? null;
        const sameSelection = selectedNodeId !== null && nextNodeId === selectedNodeId && (!msg.taskId || msg.taskId === selectedTaskId);
        if (sameSelection && !detailDirtyRender) return;
        if (!detailTabVisible && detailHasRenderedOnce) {
          if (msg.taskId) selectedTaskId = msg.taskId;
          selectedNodeId = nextNodeId;
          editingSentNodeId = null;
          adviceTargetTool = 'auto';
          adviceLoading = false;
          adviceCliPending = false;
          adviceNoticeText = '';
          detailDirtyRender = true;
          return;
        }
        if (INITIAL_NODE_ID && msg.isInitialReady) return;
        flushPendingPersist();
        const curTask = getActiveTask();
        const curFound = curTask && selectedNodeId ? findNodeAndParent(curTask.nodes, selectedNodeId) : null;
        if (curFound) pruneBlankCustomMetaOnNode(curFound.node);
        if (msg.taskId) selectedTaskId = msg.taskId;
        selectedNodeId = nextNodeId;
        editingSentNodeId = null;
        adviceTargetTool = 'auto';
        adviceLoading = false;
        adviceCliPending = false;
        adviceNoticeText = '';
        detailDirtyRender = false;
        render();
        focusDefaultEditor();
        if (adviceExpanded) {
          const nextT = getActiveTask();
          const nextHit = nextT && selectedNodeId ? findNodeAndParent(nextT.nodes, selectedNodeId) : null;
          if (nextT && nextHit && isDraftNodeClient(nextT, nextHit.node)) {
            requestPromptAdvice(nextT, nextHit.node, 'local', false, true);
          }
        }
      } else if (msg.type === 'dialogClientLiveStatus') {
        if (msg.dialogId && msg.status) {
          const task = getActiveTask();
          if (!msg.taskId || !task || msg.taskId === task.id) {
            dialogContextMetaByDialogId[msg.dialogId] = msg.status;
          }
        }
      } else if (msg.type === 'attachmentPreviews') {
        attachmentPreviews = Object.assign({}, attachmentPreviews, msg.uris || {});
        refreshAttachmentThumbnailsInPlace();
      } else if (msg.type === 'attachmentsAdded') {
        if (msg.previews) {
          attachmentPreviews = Object.assign({}, attachmentPreviews, msg.previews);
        }
        const task = getActiveTask();
        const found = task && msg.nodeId ? findNodeAndParent(task.nodes, msg.nodeId) : null;
        const incoming = Array.isArray(msg.items) ? msg.items : [];
        if (found && incoming.length > 0) {
          const targetNode = found.node;
          if (!Array.isArray(targetNode.attachments)) targetNode.attachments = [];
          const existingKeys = new Set(targetNode.attachments.map(a => (a.path || '') + '::' + (a.scope || 'prompt')));
          let addedCount = 0;
          for (const item of incoming) {
            const k = (item.path || '') + '::' + (item.scope || 'prompt');
            if (!existingKeys.has(k)) {
              existingKeys.add(k);
              targetNode.attachments.push(item);
              addedCount++;
            }
          }
          if (addedCount > 0) {
            targetNode.updatedAt = Date.now();
            const snap = captureFocusState();
            persist();
            restoreFocusState(snap);
            showToast(addedCount === 1
              ? ('📎 已添加附件：' + incoming[0].name + '（复制时自动带上终端路径）')
              : ('📎 已添加 ' + addedCount + ' 个附件（复制时自动带上终端路径）'));
          } else {
            showToast('该附件已在当前列表中');
          }
        }
      } else if (msg.type === 'analysisConfigUpdate') {
        const incomingEng = msg.engine && msg.engine !== 'auto' ? msg.engine : 'claude';
        adviceAnalysisConfig = {
          engine: incomingEng,
          availableEngines: Array.isArray(msg.availableEngines) ? msg.availableEngines : []
        };
      } else if (msg.type === 'nodePromptAdvicePromptPreview') {
        if (msg.nodeId && typeof msg.promptUsed === 'string') {
          advicePromptByNodeId[msg.nodeId] = msg.promptUsed;
          if (adviceCopyPendingNodeId === msg.nodeId) {
            adviceCopyPendingNodeId = null;
            copyText(msg.promptUsed, '📋 已复制本次 AI 分析指令，可贴给外部 AI 后再把回复粘回来');
          }
          if (adviceRelayPendingNodeId === msg.nodeId) {
            adviceRelayPendingNodeId = null;
            const tCur = getActiveTask();
            const fCur = tCur ? findNodeAndParent(tCur.nodes, msg.nodeId) : null;
            const dCur = (tCur && fCur && fCur.node.dialogId) ? (tCur.dialogs || []).find(d => d.id === fCur.node.dialogId) : null;
            vscode.postMessage({
              type: 'startAiExternalRelay',
              aiJobKind: 'writing_advice',
              taskId: tCur ? tCur.id : '',
              dialogId: dCur ? dCur.id : '',
              nodeId: msg.nodeId,
              targetAiTool: dCur ? (dCur.aiTool || '') : '',
              promptText: msg.promptUsed
            });
          }
          const ed = document.getElementById('advice-prompt-editor');
          if (ed && msg.nodeId === selectedNodeId && document.activeElement !== ed) {
            ed.value = msg.promptUsed;
          }
        }
      } else if (msg.type === 'nodePromptAdviceStream') {
        if (msg.nodeId && typeof msg.partialText === 'string') {
          adviceStreamByNodeId[msg.nodeId] = msg.partialText;
          if (msg.nodeId === selectedNodeId) {
            const box = document.getElementById('advice-stream-preview');
            if (box) {
              box.textContent = msg.partialText;
              box.scrollTop = box.scrollHeight;
            }
          }
        }
      } else if (msg.type === 'nodePromptAdviceResult') {
        adviceLoading = false;
        adviceCliPending = Boolean(msg.cliPending);
        adviceNoticeText = typeof msg.fallbackNotice === 'string' ? msg.fallbackNotice : '';
        if (msg.openAdvicePanel) {
          adviceExpanded = true;
          if (msg.nodeId) adviceTabByNodeId[msg.nodeId] = 'ai';
        }
        if (msg.nodeId && typeof msg.promptUsed === 'string' && msg.promptUsed.trim()) {
          advicePromptByNodeId[msg.nodeId] = msg.promptUsed;
        }
        if (msg.nodeId && typeof msg.cliRawOutput === 'string') {
          adviceRawOutputByNodeId[msg.nodeId] = msg.cliRawOutput;
        }
        if (msg.nodeId && typeof msg.cliSessionId === 'string' && msg.cliSessionId.trim()) {
          adviceSessionIdByNodeId[msg.nodeId] = msg.cliSessionId.trim();
        }
        if (msg.ok && msg.advice && msg.nodeId) {
          adviceByNodeId[msg.nodeId] = msg.advice;
          if (msg.advice.source === 'cli') {
            aiAdviceByNodeId[msg.nodeId] = msg.advice;
            delete aiAdviceErrorByNodeId[msg.nodeId];
            adviceTabByNodeId[msg.nodeId] = 'ai';
          } else {
            localAdviceByNodeId[msg.nodeId] = msg.advice;
            if (!msg.cliPending && msg.fallbackNotice) {
              aiAdviceErrorByNodeId[msg.nodeId] = msg.fallbackNotice;
              adviceTabByNodeId[msg.nodeId] = 'ai';
            } else if (!adviceTabByNodeId[msg.nodeId]) {
              adviceTabByNodeId[msg.nodeId] = aiAdviceByNodeId[msg.nodeId] ? 'ai' : 'local';
            }
          }
        }
        if (adviceExpanded && document.getElementById('doc-advice-panel') && msg.nodeId === selectedNodeId) {
          refreshAdvicePanelInPlace();
        } else {
          render();
        }
      } else if (msg.type === 'taskModulesHealthResult') {
        const tid = String(msg.taskId || '').trim();
        if (!tid || !msg.health) return;
        moduleHealthByTaskId[tid] = msg.health;
        const curTask = getActiveTask();
        if (curTask && curTask.id === tid) {
          const hit = selectedNodeId ? findNodeAndParent(curTask.nodes, selectedNodeId) : null;
          if (hit && hit.node) {
            const activeEl = document.activeElement;
            const isTyping = Boolean(
              activeEl &&
              (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') &&
              activeEl.closest &&
              activeEl.closest('.doc-editor, .doc-advice-panel')
            );
            if (isTyping || isDetailComposing) {
              refreshPromptAttachmentStripInPlace(curTask, hit.node);
            } else {
              const snap = captureFocusState();
              render();
              restoreFocusState(snap);
            }
          }
        }
      } else if (msg.type === 'recentModuleFilesResult') {
        const tid = String(msg.taskId || '').trim();
        if (!tid) return;
        recentFilesByTaskId[tid] = {
          dir: msg.dir || '',
          resolvedDir: msg.resolvedDir || '',
          files: Array.isArray(msg.files) ? msg.files : [],
          scannedAt: typeof msg.scannedAt === 'number' ? msg.scannedAt : Date.now(),
          error: msg.error || '',
          loading: false
        };
        const curTask = getActiveTask();
        if (curTask && curTask.id === tid && adviceExpanded) {
          const hit = selectedNodeId ? findNodeAndParent(curTask.nodes, selectedNodeId) : null;
          if (hit && hit.node) refreshAdviceContextReadyInPlace(curTask, hit.node);
        }
      } else if (msg.type === 'pickedRecentFilesDir') {
        const targetTask = (msg.taskId ? (state.tasks || []).find(t => t.id === msg.taskId) : null) || getActiveTask();
        if (targetTask && typeof msg.path === 'string' && msg.path.trim()) {
          targetTask.recentFilesDir = msg.path.trim();
          targetTask.recentFilesEnabled = true;
          targetTask.updatedAt = Date.now();
          persist();
          showToast('已更新最近本地文件夹');
        }
      } else if (msg.type === 'toastMessage') {
        showToast(msg.text || '');
      }
    });

    document.addEventListener('scroll', (e) => {
      if (!e.target) return;
      if (e.target.id === 'doc-prompt-textarea') {
        const bd = document.getElementById('doc-backdrop');
        if (bd) {
          bd.scrollTop = e.target.scrollTop;
          bd.scrollLeft = e.target.scrollLeft;
        }
      } else if (e.target.id === 'doc-waiting-textarea') {
        const bd = document.getElementById('doc-waiting-backdrop');
        if (bd) {
          bd.scrollTop = e.target.scrollTop;
          bd.scrollLeft = e.target.scrollLeft;
        }
      }
    }, true);

    window.addEventListener('blur', () => {
      isDetailComposing = false;
      flushPendingPersist();
    });

    // Inline Hyperlink Hit-Testing & Floating Action Popover for .doc-stage & .sent-card-body
    let inlineRefPopoverHideTimer = null;
    let inlineRefDownPoint = null;

    function getInlineRefPopoverEl() {
      let pop = document.getElementById('inline-ref-popover');
      if (!pop) {
        pop = document.createElement('div');
        pop.id = 'inline-ref-popover';
        pop.className = 'inline-ref-popover';
        pop.style.display = 'none';
        pop.addEventListener('mouseenter', () => clearTimeout(inlineRefPopoverHideTimer));
        pop.addEventListener('mouseleave', () => scheduleHideInlineRefPopover(160));
        document.body.appendChild(pop);
      }
      return pop;
    }

    function hideInlineRefPopoverNow() {
      clearTimeout(inlineRefPopoverHideTimer);
      const pop = document.getElementById('inline-ref-popover');
      if (pop) pop.style.display = 'none';
    }

    function scheduleHideInlineRefPopover(delay = 180) {
      clearTimeout(inlineRefPopoverHideTimer);
      inlineRefPopoverHideTimer = setTimeout(() => {
        const pop = document.getElementById('inline-ref-popover');
        if (pop) pop.style.display = 'none';
      }, delay);
    }

    function findBackdropRefSpanAtPoint(stageEl, clientX, clientY) {
      if (!stageEl) return null;
      const backdrop = stageEl.querySelector('.doc-backdrop') || stageEl;
      const spans = backdrop.querySelectorAll('.hl-node-ref');
      for (const sp of spans) {
        const rects = sp.getClientRects ? sp.getClientRects() : [];
        for (const r of rects) {
          if (clientX >= r.left - 2 && clientX <= r.right + 2 && clientY >= r.top - 1 && clientY <= r.bottom + 1) {
            return { span: sp, rect: r };
          }
        }
      }
      return null;
    }

    function showInlineRefPopoverForSpan(sp, rect) {
      if (!sp || !rect) return;
      const refNodeId = sp.getAttribute('data-ref-node-id') || '';
      const refTaskId = sp.getAttribute('data-ref-task-id') || '';
      const refScope = sp.getAttribute('data-ref-scope') || 'prompt';
      const refToken = sp.getAttribute('data-ref-token') || '';
      const refLabel = sp.getAttribute('data-ref-label') || '关联需求';
      const isMissing = sp.classList.contains('is-missing');
      const hasEditableTa = Boolean(resolveTargetTextareaForScope(refScope));
      clearTimeout(inlineRefPopoverHideTimer);

      const pop = getInlineRefPopoverEl();
      pop.innerHTML =
        '<span class="inline-ref-pop-title" title="' + escapeHtml(refLabel) + '">🔗 ' + escapeHtml(refLabel) + '</span>' +
        (!isMissing ? (
          '<button type="button" class="inline-ref-pop-btn primary" data-action="open-ref-node" data-ref-node-id="' + escapeHtml(refNodeId) + '" data-ref-task-id="' + escapeHtml(refTaskId) + '">↗ 跳转</button>'
        ) : '') +
        (hasEditableTa ? (
          '<button type="button" class="inline-ref-pop-btn danger" data-action="remove-inline-ref" data-ref-node-id="' + escapeHtml(refNodeId) + '" data-ref-scope="' + escapeHtml(refScope) + '" data-ref-token="' + escapeHtml(refToken) + '" title="从编辑框移除此引用">✕</button>'
        ) : '');
      pop.style.display = 'inline-flex';

      const popRect = pop.getBoundingClientRect();
      const topAbove = rect.top - popRect.height - 6;
      const topPos = topAbove >= 6 ? topAbove : Math.min(window.innerHeight - popRect.height - 6, rect.bottom + 6);
      const leftPos = Math.max(8, Math.min(rect.left, window.innerWidth - popRect.width - 8));
      pop.style.top = topPos + 'px';
      pop.style.left = leftPos + 'px';
    }

    document.addEventListener('click', (e) => {
      const popRemove = e.target && e.target.closest ? e.target.closest('[data-action="remove-inline-ref"]') : null;
      if (popRemove) {
        const refNodeId = popRemove.getAttribute('data-ref-node-id') || '';
        const refScope = popRemove.getAttribute('data-ref-scope') === 'waiting' ? 'waiting' : 'prompt';
        const refToken = popRemove.getAttribute('data-ref-token') || '';
        const task = getActiveTask();
        const found = task && selectedNodeId ? findNodeAndParent(task.nodes, selectedNodeId) : null;
        if (found && found.node) {
          const ta = resolveTargetTextareaForScope(refScope);
          if (ta && refToken) {
            ta.value = String(ta.value || '').split(refToken).join('');
            syncTextareaToModel(ta);
          } else {
            const fieldKey = refScope === 'waiting' ? 'waitingNotes' : 'promptText';
            if (refToken && typeof found.node[fieldKey] === 'string') {
              found.node[fieldKey] = found.node[fieldKey].split(refToken).join('');
            }
            found.node.refs = (found.node.refs || []).filter(r => !(r && r.nodeId === refNodeId && (r.scope || 'prompt') === refScope));
            if (found.node.refs.length === 0) delete found.node.refs;
            persist();
          }
          hideInlineRefPopoverNow();
          showToast('已移除内联关联');
        }
        return;
      }

      const sentSpan = e.target && e.target.closest ? e.target.closest('.turn-archive-body .hl-node-ref:not(.is-missing)') : null;
      if (sentSpan) {
        const refNodeId = sentSpan.getAttribute('data-ref-node-id') || '';
        const refTaskId = sentSpan.getAttribute('data-ref-task-id') || '';
        if (refNodeId) {
          hideInlineRefPopoverNow();
          vscode.postMessage({
            type: 'openInEditor',
            nodeId: refNodeId,
            taskId: refTaskId,
            openInNewTab: Boolean(e.metaKey || e.ctrlKey),
            openInSplit: Boolean(e.altKey),
            preserveFocus: false
          });
        }
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (e.button === 0 && e.target && e.target.classList && e.target.classList.contains('doc-textarea')) {
        inlineRefDownPoint = { x: e.clientX, y: e.clientY, target: e.target };
      } else {
        inlineRefDownPoint = null;
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (e.target && e.target.closest && e.target.closest('#inline-ref-popover')) return;
      const sentSpan = e.target && e.target.closest ? e.target.closest('.turn-archive-body .hl-node-ref') : null;
      if (sentSpan) {
        const rects = sentSpan.getClientRects ? sentSpan.getClientRects() : [];
        if (rects.length > 0) {
          showInlineRefPopoverForSpan(sentSpan, rects[0]);
          return;
        }
      }
      const ta = e.target && e.target.classList && e.target.classList.contains('doc-textarea') ? e.target : null;
      if (!ta) {
        scheduleHideInlineRefPopover(180);
        return;
      }
      const stage = ta.closest('.doc-stage');
      const hit = findBackdropRefSpanAtPoint(stage, e.clientX, e.clientY);
      if (hit && hit.span) {
        ta.style.cursor = 'pointer';
        showInlineRefPopoverForSpan(hit.span, hit.rect);
      } else {
        if (ta.style.cursor === 'pointer') ta.style.cursor = '';
        scheduleHideInlineRefPopover(180);
      }
    });

    document.addEventListener('click', (e) => {
      const ta = e.target && e.target.classList && e.target.classList.contains('doc-textarea') ? e.target : null;
      if (!ta || !inlineRefDownPoint || inlineRefDownPoint.target !== ta) return;
      const dx = Math.abs(e.clientX - inlineRefDownPoint.x);
      const dy = Math.abs(e.clientY - inlineRefDownPoint.y);
      inlineRefDownPoint = null;
      if (dx > 4 || dy > 4) return;
      if (typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number' && ta.selectionStart !== ta.selectionEnd) return;
      const stage = ta.closest('.doc-stage');
      const hit = findBackdropRefSpanAtPoint(stage, e.clientX, e.clientY);
      if (!hit || !hit.span || hit.span.classList.contains('is-missing')) return;
      const refNodeId = hit.span.getAttribute('data-ref-node-id') || '';
      const refTaskId = hit.span.getAttribute('data-ref-task-id') || '';
      if (refNodeId) {
        hideInlineRefPopoverNow();
        vscode.postMessage({
          type: 'openInEditor',
          nodeId: refNodeId,
          taskId: refTaskId,
          openInNewTab: Boolean(e.metaKey || e.ctrlKey),
          openInSplit: Boolean(e.altKey),
          preserveFocus: false
        });
      }
    });

    window.addEventListener('resize', () => {
      hideInlineRefPopoverNow();
      requestAnimationFrame(autoResizeAll);
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
}
