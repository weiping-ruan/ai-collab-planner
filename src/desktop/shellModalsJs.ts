export const DESKTOP_SHELL_MODALS_JS = /* js */ `    // Modal: Sync Prompts From Local Dialog Log
    const syncPromptsModal = document.getElementById('modal-sync-prompts');
    const syncPromptsTitle = document.getElementById('sync-prompts-title');
    const syncPromptsCloseBtn = document.getElementById('sync-prompts-close');
    const syncPromptsSubtitle = document.getElementById('sync-prompts-subtitle');
    const syncPromptsCounter = document.getElementById('sync-prompts-counter');
    const syncPromptsList = document.getElementById('sync-prompts-list');
    const syncPromptsToolbar = document.getElementById('sync-prompts-toolbar');
    const syncUpperTitle = document.getElementById('sync-upper-title');
    const syncPromptsQuick = syncPromptsToolbar ? syncPromptsToolbar.querySelector('.sync-prompts-quick') : null;
    const syncReorderBanner = document.getElementById('sync-reorder-banner');
    const syncReorderCb = document.getElementById('sync-reorder-cb');
    const syncReorderLabel = document.getElementById('sync-reorder-label');
    const syncUnmatchedSection = document.getElementById('sync-unmatched-section');
    const syncUnmatchedTitle = document.getElementById('sync-unmatched-title');
    const syncUnmatchedToggleAllBtn = document.getElementById('sync-unmatched-toggle-all');
    const syncUnmatchedClearBtn = document.getElementById('sync-unmatched-clear-btn');
    const syncUnmatchedList = document.getElementById('sync-unmatched-list');
    const syncExistingDetails = document.getElementById('sync-existing-details');
    const syncExistingSummary = document.getElementById('sync-existing-summary');
    const syncExistingList = document.getElementById('sync-existing-list');
    const syncPromptsOkBtn = document.getElementById('sync-prompts-ok');
    const syncPromptsCancelBtn = document.getElementById('sync-prompts-cancel');
    let activeSyncPromptsReqId = null;
    let syncPromptCandidates = [];
    let syncUnmatchedNodes = [];
    let syncAddTurnSet = new Set();
    let syncOverwriteTurnSet = new Set();
    let syncAttTurnSet = new Set();
    let syncDeleteNodeIdSet = new Set();
    let syncOrderNeedsFix = false;

    function finishSyncPrompts(resultPayload) {
      if (!activeSyncPromptsReqId) return;
      const reqId = activeSyncPromptsReqId;
      activeSyncPromptsReqId = null;
      syncPromptsModal.classList.add('hidden');
      api.resolveModal(reqId, resultPayload);
    }

    function updateSyncPromptsSelectionUi() {
      const addCount = syncAddTurnSet.size;
      const owCount = syncOverwriteTurnSet.size;
      const attTurnCount = syncAttTurnSet.size;
      const attFileCount = syncPromptCandidates.reduce((sum, c) => {
        if (c.alreadyExists && !c.textDiffers && syncAttTurnSet.has(c.turnIndex)) {
          return sum + Math.max(1, Number(c.missingAttachmentCount || 0));
        }
        return sum;
      }, 0);
      const delCount = syncDeleteNodeIdSet.size;
      const reorderChecked = Boolean(syncReorderCb && !syncReorderBanner.classList.contains('hidden') && syncReorderCb.checked);
      const totalActions = addCount + owCount + attTurnCount + delCount + (reorderChecked ? 1 : 0);

      if (syncPromptsCounter) {
        const parts = [];
        if (addCount > 0) parts.push('补录 ' + addCount + ' 条');
        if (owCount > 0) parts.push('修正 ' + owCount + ' 条');
        if (attFileCount > 0) parts.push('补齐 ' + attFileCount + ' 个附件');
        if (delCount > 0) parts.push('删除 ' + delCount + ' 条');
        if (reorderChecked) parts.push('重排顺序');
        syncPromptsCounter.textContent = parts.length > 0 ? ('已选：' + parts.join(' · ')) : '未选择改动';
      }
      if (syncPromptsOkBtn) {
        const btnParts = [];
        if (addCount > 0) btnParts.push('补录 ' + addCount + ' 条');
        if (owCount > 0) btnParts.push('修正 ' + owCount + ' 条');
        if (attFileCount > 0) btnParts.push('补齐 ' + attFileCount + ' 个附件');
        if (delCount > 0) btnParts.push('删除 ' + delCount + ' 条');
        if (reorderChecked) btnParts.push('校准顺序');
        syncPromptsOkBtn.textContent = btnParts.length > 0 ? ('✓ ' + btnParts.join('并')) : '✓ 应用校准';
        syncPromptsOkBtn.disabled = totalActions === 0;
      }
      document.querySelectorAll('#modal-sync-prompts .sync-prompt-row').forEach((row) => {
        const rowKind = row.getAttribute('data-row-kind') || 'add';
        if (rowKind === 'existing') return;
        if (rowKind === 'unmatched') {
          const nid = row.getAttribute('data-node-id') || '';
          const checked = Boolean(nid && syncDeleteNodeIdSet.has(nid));
          row.classList.toggle('is-checked', checked);
          const cb = row.querySelector('.sync-unmatched-cb');
          if (cb) cb.checked = checked;
          const statusTag = row.querySelector('.sync-unmatched-status-tag');
          if (statusTag) {
            statusTag.className = 'sync-prompt-tag sync-unmatched-status-tag ' + (checked ? 'is-orphan-del' : 'is-keep');
            statusTag.textContent = checked ? '将随本次删除' : '默认保留';
          }
          return;
        }
        const ti = Number(row.getAttribute('data-turn-index'));
        const checked = rowKind === 'overwrite'
          ? syncOverwriteTurnSet.has(ti)
          : (rowKind === 'sync-att' ? syncAttTurnSet.has(ti) : syncAddTurnSet.has(ti));
        row.classList.toggle('is-checked', checked);
        const cb = row.querySelector('.sync-prompt-cb');
        if (cb) cb.checked = checked;
      });
      if (syncUnmatchedToggleAllBtn && syncUnmatchedNodes.length > 0) {
        syncUnmatchedToggleAllBtn.textContent =
          syncDeleteNodeIdSet.size >= syncUnmatchedNodes.length ? '取消全选删除' : '全选删除';
      }
      if (syncUnmatchedClearBtn) {
        syncUnmatchedClearBtn.disabled = syncDeleteNodeIdSet.size === 0;
        syncUnmatchedClearBtn.style.opacity = syncDeleteNodeIdSet.size === 0 ? '0.45' : '';
      }
    }

    function buildSyncPromptRowEl(cand, rowKind = 'add') {
      const isExistingReadonly = rowKind === 'existing';
      const isOverwrite = rowKind === 'overwrite';
      const isSyncAtt = rowKind === 'sync-att';
      const isChecked = isExistingReadonly
        ? false
        : (isOverwrite
            ? syncOverwriteTurnSet.has(cand.turnIndex)
            : (isSyncAtt ? syncAttTurnSet.has(cand.turnIndex) : syncAddTurnSet.has(cand.turnIndex)));
      const row = document.createElement(isExistingReadonly ? 'div' : 'label');
      row.className = 'sync-prompt-row' + (isExistingReadonly ? ' is-existing' : '') + (isChecked ? ' is-checked' : '');
      row.setAttribute('data-turn-index', String(cand.turnIndex));
      row.setAttribute('data-row-kind', rowKind);
      row.title = cand.promptText || '';

      if (isExistingReadonly) {
        const statusDot = document.createElement('span');
        statusDot.className = 'sync-prompt-status-dot';
        statusDot.textContent = '✓';
        statusDot.title = '该条已在左栏且内容一致，不可重复补录';
        row.appendChild(statusDot);
      } else {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'sync-prompt-cb';
        cb.checked = isChecked;
        cb.addEventListener('change', () => {
          const targetSet = isOverwrite ? syncOverwriteTurnSet : (isSyncAtt ? syncAttTurnSet : syncAddTurnSet);
          if (cb.checked) targetSet.add(cand.turnIndex);
          else targetSet.delete(cand.turnIndex);
          updateSyncPromptsSelectionUi();
        });
        row.appendChild(cb);
      }

      const body = document.createElement('div');
      body.className = 'sync-prompt-body';

      const meta = document.createElement('div');
      meta.className = 'sync-prompt-meta';
      const idxSpan = document.createElement('span');
      idxSpan.textContent = '原对话第 ' + cand.turnIndex + ' 条';
      meta.appendChild(idxSpan);
      const totalAttCount = Number(
        cand.attachmentCount ??
        ((Array.isArray(cand.attachmentPaths) ? cand.attachmentPaths.length : 0) +
         (Array.isArray(cand.inlineAttachments) ? cand.inlineAttachments.length : 0))
      );
      const missingAttCount = Number(cand.missingAttachmentCount || 0);
      if (isOverwrite) {
        const tag = document.createElement('span');
        tag.className = 'sync-prompt-tag is-diff';
        tag.textContent = '✎ 正文有差异 · 勾选以原文件覆盖修正';
        meta.appendChild(tag);
        if (missingAttCount > 0) {
          const attMissTag = document.createElement('span');
          attMissTag.className = 'sync-prompt-tag is-diff';
          attMissTag.textContent = '+ 漏录 ' + missingAttCount + ' 个附件';
          meta.appendChild(attMissTag);
        }
      } else if (isSyncAtt) {
        const tag = document.createElement('span');
        tag.className = 'sync-prompt-tag is-diff';
        const missNum = Math.max(1, missingAttCount);
        tag.textContent = totalAttCount > missNum
          ? ('📎 已在左栏 · 原共 ' + totalAttCount + ' 个附件，漏录 ' + missNum + ' 个（勾选补齐）')
          : ('📎 已在左栏 · 漏录 ' + missNum + ' 个附件（勾选补齐）');
        meta.appendChild(tag);
      } else if (isExistingReadonly) {
        const tag = document.createElement('span');
        tag.className = 'sync-prompt-tag is-existing';
        tag.textContent = '已在左栏 · 内容一致';
        meta.appendChild(tag);
      } else {
        const addTag = document.createElement('span');
        addTag.className = 'sync-prompt-tag is-add';
        addTag.textContent = '漏录 · 将按原顺序补回';
        meta.appendChild(addTag);
        if (cand.isTrivialReply) {
          const tag = document.createElement('span');
          tag.className = 'sync-prompt-tag';
          tag.textContent = '短指令';
          meta.appendChild(tag);
        }
        if (cand.isAwaitingReply) {
          const tag = document.createElement('span');
          tag.className = 'sync-prompt-tag is-waiting';
          tag.textContent = '等待 AI 回复';
          meta.appendChild(tag);
        }
      }
      if (!isSyncAtt && totalAttCount > 0) {
        const tag = document.createElement('span');
        tag.className = 'sync-prompt-tag';
        tag.textContent = '📎 ' + totalAttCount + ' 个附件';
        meta.appendChild(tag);
      }

      const txt = document.createElement('div');
      txt.className = 'sync-prompt-text';
      txt.textContent = (isOverwrite ? '原文件：' : '') + (cand.promptText || cand.titlePreview || '');

      body.appendChild(meta);
      body.appendChild(txt);
      if (isOverwrite && cand.existingPromptPreview) {
        const oldEl = document.createElement('div');
        oldEl.className = 'sync-prompt-old-preview';
        oldEl.textContent = '软件中现存：' + cand.existingPromptPreview;
        oldEl.title = cand.existingPromptPreview;
        body.appendChild(oldEl);
      }
      row.appendChild(body);
      return row;
    }

    function buildSyncUnmatchedRowEl(node) {
      const isChecked = syncDeleteNodeIdSet.has(node.nodeId);
      const row = document.createElement('label');
      row.className = 'sync-prompt-row sync-unmatched-row' + (isChecked ? ' is-checked' : '');
      row.setAttribute('data-row-kind', 'unmatched');
      row.setAttribute('data-node-id', String(node.nodeId || ''));
      row.title = node.promptText || node.title || '';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'sync-prompt-cb sync-unmatched-cb';
      cb.checked = isChecked;
      cb.addEventListener('change', () => {
        if (cb.checked) syncDeleteNodeIdSet.add(node.nodeId);
        else syncDeleteNodeIdSet.delete(node.nodeId);
        updateSyncPromptsSelectionUi();
      });
      row.appendChild(cb);

      const body = document.createElement('div');
      body.className = 'sync-prompt-body';

      const meta = document.createElement('div');
      meta.className = 'sync-prompt-meta';
      const idxSpan = document.createElement('span');
      idxSpan.textContent = '左栏第 ' + node.orderIndex + ' 条';
      meta.appendChild(idxSpan);

      const orphanTag = document.createElement('span');
      orphanTag.className = 'sync-prompt-tag sync-unmatched-status-tag ' + (isChecked ? 'is-orphan-del' : 'is-keep');
      orphanTag.textContent = isChecked ? '将随本次删除' : '默认保留';
      meta.appendChild(orphanTag);

      if (Number(node.attachmentCount || 0) > 0) {
        const attTag = document.createElement('span');
        attTag.className = 'sync-prompt-tag';
        attTag.textContent = '📎 ' + node.attachmentCount + ' 个附件';
        meta.appendChild(attTag);
      }

      body.appendChild(meta);
      const cleanTitle = String(node.title || '').trim();
      const cleanPreview = String(node.promptPreview || '').trim();
      if (cleanTitle && cleanPreview && cleanTitle !== cleanPreview && !cleanPreview.startsWith(cleanTitle)) {
        const titleEl = document.createElement('div');
        titleEl.className = 'sync-unmatched-row-title';
        titleEl.textContent = cleanTitle;
        const subEl = document.createElement('div');
        subEl.className = 'sync-unmatched-row-sub';
        subEl.textContent = cleanPreview;
        body.appendChild(titleEl);
        body.appendChild(subEl);
      } else {
        const txt = document.createElement('div');
        txt.className = 'sync-prompt-text';
        txt.textContent = cleanPreview || cleanTitle || '未命名指令';
        body.appendChild(txt);
      }

      row.appendChild(body);
      return row;
    }

    function openSyncPromptsModal(reqId, payload) {
      activeSyncPromptsReqId = reqId;
      syncPromptCandidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
      syncUnmatchedNodes = Array.isArray(payload?.unmatchedLocalNodes) ? payload.unmatchedLocalNodes : [];
      syncOrderNeedsFix = Boolean(payload?.orderNeedsFix);
      syncAddTurnSet = new Set(
        syncPromptCandidates.filter((c) => !c.alreadyExists && c.defaultSelected !== false).map((c) => c.turnIndex)
      );
      syncOverwriteTurnSet = new Set();
      syncAttTurnSet = new Set(
        syncPromptCandidates
          .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0 && c.defaultSyncAttachments !== false)
          .map((c) => c.turnIndex)
      );
      // 原对话找不到的本地记录默认不勾选删除，避免误删
      syncDeleteNodeIdSet = new Set();

      const missing = syncPromptCandidates.filter((c) => !c.alreadyExists);
      const diffItems = syncPromptCandidates.filter((c) => c.alreadyExists && c.textDiffers);
      const missingAttItems = syncPromptCandidates.filter(
        (c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0
      );
      const exactExisting = syncPromptCandidates.filter(
        (c) => c.alreadyExists && !c.textDiffers && !(c.missingAttachmentCount > 0)
      );

      if (syncPromptsTitle) {
        const fullTitle = '⬇ 原对话对照补录与校准 · ' + (payload?.dialogLabel || 'Session');
        syncPromptsTitle.textContent = fullTitle;
        syncPromptsTitle.title = fullTitle;
      }
      if (syncPromptsSubtitle) {
        const missingAttFileTotal = missingAttItems.reduce((sum, c) => sum + Math.max(1, Number(c.missingAttachmentCount || 0)), 0);
        const summaryBits = ['原对话共 ' + syncPromptCandidates.length + ' 条'];
        if (exactExisting.length > 0) summaryBits.push('已有 ' + exactExisting.length + ' 条一致');
        if (missing.length > 0) summaryBits.push('漏录 ' + missing.length + ' 条');
        if (diffItems.length > 0) summaryBits.push('正文差异 ' + diffItems.length + ' 条');
        if (missingAttFileTotal > 0) summaryBits.push('漏录 ' + missingAttFileTotal + ' 个附件');
        if (syncUnmatchedNodes.length > 0) summaryBits.push('左栏多出 ' + syncUnmatchedNodes.length + ' 条');
        if (syncOrderNeedsFix) summaryBits.push('顺序不一致');
        syncPromptsSubtitle.textContent = summaryBits.join(' · ') + '（未发草稿自动保留）';
      }

      if (syncReorderBanner && syncReorderCb) {
        if (syncOrderNeedsFix) {
          syncReorderBanner.classList.remove('hidden');
          syncReorderCb.checked = true;
          if (syncReorderLabel) {
            syncReorderLabel.textContent = '同时按原对话真实先后顺序重排本 Session 已有条目（检测到当前顺序与原对话不一致）';
          }
        } else {
          syncReorderBanner.classList.add('hidden');
          syncReorderCb.checked = false;
        }
      }

      const actionableCount = missing.length + diffItems.length + missingAttItems.length;
      const showQuickButtons = missing.length > 0 || missingAttItems.length > 0;
      const inlineExistingThreshold = 6;
      const showTimelineInline = exactExisting.length <= inlineExistingThreshold;

      syncPromptsList.innerHTML = '';
      if (actionableCount === 0 && syncOrderNeedsFix) {
        const hint = document.createElement('div');
        hint.className = 'setting-hint';
        hint.style.padding = '6px 2px';
        hint.textContent = '所有指令正文均已在软件中，仅顺序与原对话不一致；点击下方按钮即可按原文件真实时间线排好（未发草稿会留在末尾）。';
        syncPromptsList.appendChild(hint);
      }

      const timelineItems = syncPromptCandidates
        .map((c) => {
          if (!c.alreadyExists) return { cand: c, kind: 'add' };
          if (c.textDiffers) return { cand: c, kind: 'overwrite' };
          if ((c.missingAttachmentCount || 0) > 0) return { cand: c, kind: 'sync-att' };
          return showTimelineInline ? { cand: c, kind: 'existing' } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.cand.turnIndex - b.cand.turnIndex);

      timelineItems.forEach((it) => syncPromptsList.appendChild(buildSyncPromptRowEl(it.cand, it.kind)));
      const hasUpperRows = syncPromptsList.childElementCount > 0;
      syncPromptsList.classList.toggle('hidden', !hasUpperRows);
      if (syncUpperTitle) {
        syncUpperTitle.textContent = '原对话记录（' + syncPromptCandidates.length + ' 条）';
      }
      if (syncPromptsQuick) {
        syncPromptsQuick.classList.toggle('hidden', !showQuickButtons);
      }
      if (syncPromptsToolbar) {
        syncPromptsToolbar.classList.toggle('hidden', !hasUpperRows && !showQuickButtons);
      }

      if (syncUnmatchedSection && syncUnmatchedList) {
        syncUnmatchedList.innerHTML = '';
        if (syncUnmatchedNodes.length > 0) {
          syncUnmatchedSection.classList.remove('hidden');
          if (syncUnmatchedTitle) {
            syncUnmatchedTitle.textContent = '左栏多出 ' + syncUnmatchedNodes.length + ' 条（原对话未找到）';
          }
          syncUnmatchedNodes.forEach((node) => syncUnmatchedList.appendChild(buildSyncUnmatchedRowEl(node)));
        } else {
          syncUnmatchedSection.classList.add('hidden');
        }
      }

      syncExistingList.innerHTML = '';
      if (!showTimelineInline && exactExisting.length > 0) {
        syncExistingDetails.classList.remove('hidden');
        syncExistingDetails.open = false;
        syncExistingSummary.textContent = '已完全一致（' + exactExisting.length + ' 条，仅对照真实顺序·不可重复）';
        exactExisting.forEach((cand) => syncExistingList.appendChild(buildSyncPromptRowEl(cand, 'existing')));
      } else {
        syncExistingDetails.classList.add('hidden');
      }

      updateSyncPromptsSelectionUi();
      syncPromptsModal.classList.remove('hidden');
    }

    syncReorderCb?.addEventListener('change', () => updateSyncPromptsSelectionUi());
    document.getElementById('sync-pick-default-btn')?.addEventListener('click', () => {
      syncAddTurnSet = new Set(
        syncPromptCandidates.filter((c) => !c.alreadyExists && !c.isTrivialReply).map((c) => c.turnIndex)
      );
      syncOverwriteTurnSet = new Set();
      syncAttTurnSet = new Set(
        syncPromptCandidates
          .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0)
          .map((c) => c.turnIndex)
      );
      updateSyncPromptsSelectionUi();
    });
    document.getElementById('sync-pick-all-btn')?.addEventListener('click', () => {
      syncAddTurnSet = new Set(
        syncPromptCandidates.filter((c) => !c.alreadyExists).map((c) => c.turnIndex)
      );
      syncAttTurnSet = new Set(
        syncPromptCandidates
          .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0)
          .map((c) => c.turnIndex)
      );
      updateSyncPromptsSelectionUi();
    });
    document.getElementById('sync-pick-none-btn')?.addEventListener('click', () => {
      syncAddTurnSet = new Set();
      syncOverwriteTurnSet = new Set();
      syncAttTurnSet = new Set();
      updateSyncPromptsSelectionUi();
    });
    syncUnmatchedToggleAllBtn?.addEventListener('click', () => {
      if (syncDeleteNodeIdSet.size >= syncUnmatchedNodes.length) {
        syncDeleteNodeIdSet = new Set();
      } else {
        syncDeleteNodeIdSet = new Set(syncUnmatchedNodes.map((n) => n.nodeId).filter(Boolean));
      }
      updateSyncPromptsSelectionUi();
    });
    syncUnmatchedClearBtn?.addEventListener('click', () => {
      syncDeleteNodeIdSet = new Set();
      updateSyncPromptsSelectionUi();
    });
    syncPromptsCloseBtn?.addEventListener('click', () => finishSyncPrompts(undefined));
    syncPromptsCancelBtn?.addEventListener('click', () => finishSyncPrompts(undefined));
    syncPromptsOkBtn?.addEventListener('click', () => {
      const addTurnIndices = syncPromptCandidates
        .filter((c) => !c.alreadyExists && syncAddTurnSet.has(c.turnIndex))
        .map((c) => c.turnIndex);
      const overwriteTurnIndices = syncPromptCandidates
        .filter((c) => syncOverwriteTurnSet.has(c.turnIndex))
        .map((c) => c.turnIndex);
      const syncAttachmentTurnIndices = syncPromptCandidates
        .filter((c) => c.alreadyExists && !c.textDiffers && syncAttTurnSet.has(c.turnIndex))
        .map((c) => c.turnIndex);
      const deleteNodeIds = syncUnmatchedNodes
        .filter((n) => syncDeleteNodeIdSet.has(n.nodeId))
        .map((n) => n.nodeId);
      const reorderExisting = Boolean(syncReorderCb && !syncReorderBanner.classList.contains('hidden') && syncReorderCb.checked);
      finishSyncPrompts({ addTurnIndices, overwriteTurnIndices, syncAttachmentTurnIndices, deleteNodeIds, reorderExisting });
    });
    syncPromptsModal?.addEventListener('click', (e) => {
      if (e.target === syncPromptsModal) finishSyncPrompts(undefined);
    });

    // Modal: Batch Sync Prompts Confirmation
    const batchSyncModal = document.getElementById('modal-batch-sync-prompts');
    const batchSyncTitle = document.getElementById('batch-sync-title');
    const batchSyncCloseBtn = document.getElementById('batch-sync-close');
    const batchSyncSubtitle = document.getElementById('batch-sync-subtitle');
    const batchSyncPickAllBtn = document.getElementById('batch-sync-pick-all');
    const batchSyncPickNoneBtn = document.getElementById('batch-sync-pick-none');
    const batchSyncCounter = document.getElementById('batch-sync-counter');
    const batchSyncList = document.getElementById('batch-sync-list');
    const batchSyncCancelBtn = document.getElementById('batch-sync-cancel');
    const batchSyncOkBtn = document.getElementById('batch-sync-ok');
    let activeBatchSyncReqId = null;
    let batchSyncPayload = null;
    let batchSyncStateByDialogId = new Map();

    function finishBatchSyncModal(resultPayload) {
      if (!activeBatchSyncReqId) return;
      const reqId = activeBatchSyncReqId;
      activeBatchSyncReqId = null;
      batchSyncModal.classList.add('hidden');
      api.resolveModal(reqId, resultPayload);
    }

    function updateBatchSyncSelectionUi() {
      const dialogs = Array.isArray(batchSyncPayload?.dialogs) ? batchSyncPayload.dialogs : [];
      let totalDialogs = 0;
      let totalAdd = 0;
      let totalAttFiles = 0;
      let totalReorder = 0;
      for (const d of dialogs) {
        const st = batchSyncStateByDialogId.get(d.dialogId);
        if (!st || !st.enabled) continue;
        const hasAction = st.addTurns.size > 0 || st.attTurns.size > 0 || st.reorderExisting;
        if (!hasAction) continue;
        totalDialogs += 1;
        totalAdd += st.addTurns.size;
        if (st.reorderExisting) totalReorder += 1;
        d.candidates.forEach((c) => {
          if (c.alreadyExists && !c.textDiffers && st.attTurns.has(c.turnIndex)) {
            totalAttFiles += Math.max(1, Number(c.missingAttachmentCount || 0));
          }
        });
      }
      const parts = [];
      const btnParts = [];
      if (totalAdd > 0) {
        parts.push('补录 ' + totalAdd + ' 条');
        btnParts.push(totalAdd + ' 条');
      }
      if (totalAttFiles > 0) {
        parts.push('补 ' + totalAttFiles + ' 个附件');
        btnParts.push(totalAttFiles + ' 个附件');
      }
      if (totalReorder > 0) {
        parts.push('校准 ' + totalReorder + ' 个顺序');
        btnParts.push('校准 ' + totalReorder + ' 个顺序');
      }
      if (batchSyncCounter) {
        batchSyncCounter.textContent = totalDialogs > 0
          ? ('将更新 ' + totalDialogs + ' 个对话（' + parts.join(' · ') + '）')
          : '未选择待补录项目';
      }
      if (batchSyncOkBtn) {
        batchSyncOkBtn.disabled = totalDialogs === 0;
        batchSyncOkBtn.textContent = totalDialogs > 0 ? ('✓ 确认补录 ' + btnParts.join(' · ')) : '✓ 一键补录';
      }
    }

    function renderBatchSyncList() {
      if (!batchSyncList) return;
      batchSyncList.innerHTML = '';
      const dialogs = Array.isArray(batchSyncPayload?.dialogs) ? batchSyncPayload.dialogs : [];
      const autoExpand = dialogs.length <= 4;
      for (const d of dialogs) {
        const st = batchSyncStateByDialogId.get(d.dialogId);
        const hasActionable = d.missingCount > 0 || d.missingAttTurnsCount > 0 || d.orderNeedsFix;
        const groupEl = document.createElement('div');
        groupEl.className = 'batch-sync-group';
        groupEl.setAttribute('data-batch-sync-dlg', d.dialogId);

        const headLabel = document.createElement(hasActionable ? 'label' : 'div');
        headLabel.className = 'batch-sync-group-head' + (hasActionable ? '' : ' is-review-only');
        let dlgCb = null;
        if (hasActionable) {
          dlgCb = document.createElement('input');
          dlgCb.type = 'checkbox';
          dlgCb.className = 'sync-prompt-cb';
          dlgCb.checked = Boolean(st && st.enabled);
          dlgCb.addEventListener('change', () => {
            if (st) st.enabled = dlgCb.checked;
            groupEl.querySelectorAll('.batch-sync-item-cb').forEach((subCb) => {
              subCb.disabled = !dlgCb.checked;
            });
            updateBatchSyncSelectionUi();
          });
          headLabel.appendChild(dlgCb);
        } else {
          const dot = document.createElement('span');
          dot.className = 'batch-sync-review-dot';
          dot.textContent = '!';
          dot.title = '本对话无可批量补录项，需点击右侧「去核对」单独处理';
          headLabel.appendChild(dot);
        }

        const headBody = document.createElement('div');
        headBody.style.flex = '1';
        headBody.style.minWidth = '0';
        const titleDiv = document.createElement('div');
        titleDiv.className = 'batch-sync-group-title';
        titleDiv.textContent = d.dialogLabel || 'Session';
        headBody.appendChild(titleDiv);

        const metaDiv = document.createElement('div');
        metaDiv.className = 'batch-sync-group-meta';
        if (d.missingCount > 0) {
          const t = document.createElement('span');
          t.className = 'sync-prompt-tag is-add';
          t.textContent = '+ 补录 ' + d.missingCount + ' 条';
          metaDiv.appendChild(t);
        }
        if (d.missingAttFilesCount > 0) {
          const t = document.createElement('span');
          t.className = 'sync-prompt-tag is-diff';
          t.textContent = '📎 补 ' + d.missingAttFilesCount + ' 个附件';
          metaDiv.appendChild(t);
        }
        if (d.orderNeedsFix) {
          const t = document.createElement('span');
          t.className = 'sync-prompt-tag is-diff';
          t.textContent = '校准顺序';
          metaDiv.appendChild(t);
        }
        if (d.diffCount > 0) {
          const t = document.createElement('span');
          t.className = 'sync-prompt-tag';
          t.textContent = d.diffCount + ' 条内容有差异';
          t.title = '另有 ' + d.diffCount + ' 条内容与原对话不一致（批量补录不会自动覆盖）';
          metaDiv.appendChild(t);
        }
        if (d.unmatchedLocalCount > 0) {
          const t = document.createElement('span');
          t.className = 'sync-prompt-tag is-orphan';
          t.textContent = '左栏多出 ' + d.unmatchedLocalCount + ' 条';
          t.title = '左栏多出 ' + d.unmatchedLocalCount + ' 条已发记录在原对话中未找到（批量补录不会自动删除）';
          metaDiv.appendChild(t);
        }
        if (d.matchedCount > 0) {
          const m = document.createElement('span');
          m.textContent = '已有 ' + d.matchedCount + ' 条一致';
          metaDiv.appendChild(m);
        }
        if (d.unmatchedLocalCount > 0 || d.diffCount > 0) {
          const inspectBtn = document.createElement('button');
          inspectBtn.type = 'button';
          inspectBtn.className = 'batch-sync-inspect-btn';
          inspectBtn.setAttribute('data-action', 'batch-sync-inspect');
          inspectBtn.textContent = '去核对 ›';
          inspectBtn.title = '打开该对话的逐条对照弹窗，单独核对差异或删除多出记录';
          inspectBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            finishBatchSyncModal({ selections: [], inspectDialogId: d.dialogId });
          });
          metaDiv.appendChild(inspectBtn);
        }
        headBody.appendChild(metaDiv);
        headLabel.appendChild(headBody);
        groupEl.appendChild(headLabel);

        const detailCandidates = (d.candidates || []).filter(
          (c) => !c.alreadyExists || (!c.textDiffers && (c.missingAttachmentCount || 0) > 0)
        );
        if (detailCandidates.length > 0) {
          const details = document.createElement('details');
          details.className = 'batch-sync-details';
          if (autoExpand) details.open = true;
          const summary = document.createElement('summary');
          const updateSummaryText = () => {
            summary.textContent = (details.open ? '▾ 收起明细' : '▸ 展开明细') + '（' + detailCandidates.length + ' 条可补录）';
          };
          updateSummaryText();
          details.addEventListener('toggle', updateSummaryText);
          details.appendChild(summary);

          const subList = document.createElement('div');
          subList.className = 'batch-sync-sublist';
          for (const c of detailCandidates) {
            const isAttOnly = Boolean(c.alreadyExists);
            const row = document.createElement('label');
            row.className = 'sync-prompt-row';
            const subCb = document.createElement('input');
            subCb.type = 'checkbox';
            subCb.className = 'sync-prompt-cb batch-sync-item-cb';
            subCb.disabled = !(dlgCb && dlgCb.checked);
            subCb.checked = st ? (isAttOnly ? st.attTurns.has(c.turnIndex) : st.addTurns.has(c.turnIndex)) : true;
            subCb.addEventListener('change', () => {
              if (!st) return;
              const targetSet = isAttOnly ? st.attTurns : st.addTurns;
              if (subCb.checked) targetSet.add(c.turnIndex);
              else targetSet.delete(c.turnIndex);
              updateBatchSyncSelectionUi();
            });
            row.appendChild(subCb);

            const body = document.createElement('div');
            body.className = 'sync-prompt-body';
            const m = document.createElement('div');
            m.className = 'sync-prompt-meta';
            m.textContent = '第 ' + c.turnIndex + ' 条 · ' + (isAttOnly ? ('补齐 ' + (c.missingAttachmentCount || 1) + ' 个附件') : '漏录指令');
            const txt = document.createElement('div');
            txt.className = 'sync-prompt-text';
            txt.textContent = c.promptText || c.titlePreview || '';
            body.appendChild(m);
            body.appendChild(txt);
            row.appendChild(body);
            subList.appendChild(row);
          }
          details.appendChild(subList);
          groupEl.appendChild(details);
        }

        batchSyncList.appendChild(groupEl);
      }
      updateBatchSyncSelectionUi();
    }

    function openBatchSyncPromptsModal(reqId, payload) {
      dismissTransientAlertCards();
      activeBatchSyncReqId = reqId;
      batchSyncPayload = payload || { dialogs: [] };
      const dialogs = Array.isArray(batchSyncPayload.dialogs) ? batchSyncPayload.dialogs : [];
      batchSyncStateByDialogId = new Map();
      for (const d of dialogs) {
        const hasActionable = d.missingCount > 0 || d.missingAttTurnsCount > 0 || d.orderNeedsFix;
        const addTurns = new Set(
          (d.candidates || []).filter((c) => !c.alreadyExists && c.defaultSelected !== false).map((c) => c.turnIndex)
        );
        const attTurns = new Set(
          (d.candidates || [])
            .filter((c) => c.alreadyExists && !c.textDiffers && (c.missingAttachmentCount || 0) > 0 && c.defaultSyncAttachments !== false)
            .map((c) => c.turnIndex)
        );
        batchSyncStateByDialogId.set(d.dialogId, {
          enabled: hasActionable,
          addTurns,
          attTurns,
          reorderExisting: Boolean(d.orderNeedsFix)
        });
      }
      if (batchSyncTitle) {
        batchSyncTitle.textContent = '⬇ 批量补录确认清单 · ' + (batchSyncPayload.taskTitle || '当前主题');
      }
      if (batchSyncSubtitle) {
        const canSyncCount = dialogs.filter((d) => d.missingCount > 0 || d.missingAttTurnsCount > 0 || d.orderNeedsFix).length;
        const reviewOnlyCount = Math.max(0, dialogs.length - canSyncCount);
        const bits = ['已扫描 ' + (batchSyncPayload.scannedCount || dialogs.length) + ' 个对话'];
        if (canSyncCount > 0) bits.push(canSyncCount + ' 个可补录');
        if (reviewOnlyCount > 0) bits.push(reviewOnlyCount + ' 个需单独核对');
        if (batchSyncPayload.alreadyAlignedCount > 0) bits.push('已一致跳过 ' + batchSyncPayload.alreadyAlignedCount + ' 个');
        if (batchSyncPayload.skippedNoLogCount > 0) bits.push('未关联对话记录 ' + batchSyncPayload.skippedNoLogCount + ' 个');
        batchSyncSubtitle.textContent = bits.join(' · ');
      }
      renderBatchSyncList();
      batchSyncModal?.classList.remove('hidden');
    }

    batchSyncPickAllBtn?.addEventListener('click', () => {
      const dialogs = Array.isArray(batchSyncPayload?.dialogs) ? batchSyncPayload.dialogs : [];
      for (const d of dialogs) {
        const st = batchSyncStateByDialogId.get(d.dialogId);
        if (st && (d.missingCount > 0 || d.missingAttTurnsCount > 0 || d.orderNeedsFix)) {
          st.enabled = true;
        }
      }
      renderBatchSyncList();
    });
    batchSyncPickNoneBtn?.addEventListener('click', () => {
      for (const st of batchSyncStateByDialogId.values()) st.enabled = false;
      renderBatchSyncList();
    });
    batchSyncCancelBtn?.addEventListener('click', () => finishBatchSyncModal(undefined));
    batchSyncCloseBtn?.addEventListener('click', () => finishBatchSyncModal(undefined));
    batchSyncOkBtn?.addEventListener('click', () => {
      const dialogs = Array.isArray(batchSyncPayload?.dialogs) ? batchSyncPayload.dialogs : [];
      const selections = [];
      for (const d of dialogs) {
        const st = batchSyncStateByDialogId.get(d.dialogId);
        if (!st || !st.enabled) continue;
        if (st.addTurns.size === 0 && st.attTurns.size === 0 && !st.reorderExisting) continue;
        selections.push({
          dialogId: d.dialogId,
          addTurnIndices: Array.from(st.addTurns),
          syncAttachmentTurnIndices: Array.from(st.attTurns),
          reorderExisting: st.reorderExisting
        });
      }
      if (selections.length > 0) finishBatchSyncModal({ selections });
    });
    batchSyncModal?.addEventListener('click', (e) => {
      if (e.target === batchSyncModal) finishBatchSyncModal(undefined);
    });

    // Modal: Import Local Antigravity Sessions
    const agyImportModal = document.getElementById('modal-agy-import');
    const agyImportTitle = document.getElementById('agy-import-title');
    const agyImportCloseBtn = document.getElementById('agy-import-close');
    const agyImportSearchWrap = document.getElementById('agy-import-search-wrap');
    const agyImportSearchInput = document.getElementById('agy-import-search');
    const agyImportSearchClearBtn = document.getElementById('agy-import-search-clear');
    const agyImportToolbar = document.getElementById('agy-import-toolbar');
    const agyImportScope = document.getElementById('agy-import-scope');
    const agyImportScopeText = document.getElementById('agy-import-scope-text');
    const agyImportScopeSwitchBtn = document.getElementById('agy-import-scope-switch');
    const agyImportArchivedCb = document.getElementById('agy-import-archived-cb');
    const agyImportSelectAllBtn = document.getElementById('agy-import-select-all');
    const agyImportClearSelBtn = document.getElementById('agy-import-clear-sel');
    const agyImportCounter = document.getElementById('agy-import-counter');
    const agyImportList = document.getElementById('agy-import-list');
    const agyImportOkBtn = document.getElementById('agy-import-ok');
    const agyImportCancelBtn = document.getElementById('agy-import-cancel');
    const agyImportManualBtn = document.getElementById('agy-import-manual-btn');
    let activeAgyImportReqId = null;
    let agyImportSessions = [];
    let agyImportExistingSet = new Set();
    let agyImportSelectedSet = new Set();
    let agyImportBoundProjectIds = [];
    let agyImportBoundProjects = [];
    let agyImportSuggestedProjects = [];
    let agyImportAllProjectsMode = false;
    let agyImportIncludeArchived = false;
    let agyImportQuery = '';
    let agyImportComposing = false;

    function finishAgyImportModal(resultPayload) {
      if (!activeAgyImportReqId) return;
      const reqId = activeAgyImportReqId;
      activeAgyImportReqId = null;
      agyImportComposing = false;
      if (agyImportSearchInput) agyImportSearchInput.blur();
      agyImportModal?.classList.add('hidden');
      api.resolveModal(reqId, resultPayload);
    }

    function formatAgyTimeLabel(ms) {
      const n = Number(ms);
      if (!Number.isFinite(n) || n <= 0) return '';
      const diffSec = Math.max(0, Math.round((Date.now() - n) / 1000));
      if (diffSec < 60) return '刚刚';
      if (diffSec < 3600) return Math.floor(diffSec / 60) + '分钟前';
      if (diffSec < 86400) return Math.floor(diffSec / 3600) + '小时前';
      if (diffSec < 86400 * 7) return Math.floor(diffSec / 86400) + '天前';
      try {
        const d = new Date(n);
        const pad = (x) => String(x).padStart(2, '0');
        return pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      } catch {
        return '';
      }
    }

    function isAgySessionAlreadyImported(s) {
      if (!s || !s.sessionId) return true;
      return agyImportExistingSet.has(String(s.sessionId).trim().toLowerCase());
    }

    function isAgyImportGuideMode() {
      return agyImportBoundProjectIds.length === 0 && !agyImportAllProjectsMode;
    }

    function getVisibleAgyImportSessions() {
      const q = (agyImportQuery || '').trim().toLowerCase();
      return agyImportSessions.filter((s) => {
        if (isAgySessionAlreadyImported(s)) return false;
        // 默认只展示真实主线对话：CLI/后台记录与子对话/侧边提问均不显示。
        if (s.isCliSource || s.isSubagent) return false;
        if (!agyImportIncludeArchived && s.clientArchived) return false;
        if (q) {
          const nameLower = String(s.sessionName || '').toLowerCase();
          const sidLower = String(s.sessionId || '').toLowerCase();
          const projectLower = String(s.projectName || '').toLowerCase();
          return nameLower.includes(q) || sidLower.includes(q) || projectLower.includes(q);
        }
        return true;
      });
    }

    function updateAgyImportSelectionUi() {
      const totalSelected = agyImportSelectedSet.size;
      const visible = getVisibleAgyImportSessions();
      const visibleSelectedCount = visible.filter((s) => agyImportSelectedSet.has(s.sessionId)).length;

      if (agyImportCounter) {
        if (visible.length === 0 && totalSelected > 0) {
          agyImportCounter.textContent = '0 条匹配（另有 ' + totalSelected + ' 条已选）';
        } else {
          agyImportCounter.textContent = '已选 ' + visibleSelectedCount + '/' + visible.length;
        }
      }
      if (agyImportSelectAllBtn) {
        agyImportSelectAllBtn.disabled = visible.length === 0;
      }
      if (agyImportClearSelBtn) {
        agyImportClearSelBtn.disabled = totalSelected === 0;
      }
      if (agyImportOkBtn) {
        agyImportOkBtn.textContent = visibleSelectedCount > 0 ? ('✓ 导入选中 (' + visibleSelectedCount + ')') : '✓ 导入选中';
        agyImportOkBtn.disabled = visibleSelectedCount === 0;
      }
      document.querySelectorAll('#agy-import-list .agy-import-row').forEach((row) => {
        const sid = row.getAttribute('data-sid') || '';
        if (!sid) return;
        const checked = agyImportSelectedSet.has(sid);
        row.classList.toggle('is-checked', checked);
        const cb = row.querySelector('.sync-prompt-cb');
        if (cb) cb.checked = checked;
      });
    }

    function createAgyImportActionBtn(label, className, onClick) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className;
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    }

    function renderAgyImportGuide(empty) {
      empty.classList.add('agy-import-guide');
      const titleEl = document.createElement('div');
      titleEl.className = 'agy-import-guide-title';
      titleEl.textContent = '先绑定 Antigravity 项目';
      empty.appendChild(titleEl);
      const descEl = document.createElement('div');
      descEl.className = 'agy-import-guide-desc';
      descEl.textContent = '绑定后只显示该项目的对话，不会混入其他项目';
      empty.appendChild(descEl);

      const suggested = agyImportSuggestedProjects.length > 0 ? agyImportSuggestedProjects[0] : null;
      const suggestedId = suggested ? String(suggested.id || '').trim() : '';
      const suggestedName = suggested ? (String(suggested.name || '').trim() || suggestedId) : '';
      const actions = document.createElement('div');
      actions.className = 'agy-import-guide-actions';
      if (suggestedId) {
        actions.appendChild(createAgyImportActionBtn(
          '一键绑定「' + suggestedName + '」',
          'btn-primary agy-import-guide-btn',
          () => finishAgyImportModal({ action: 'bindSuggestedProject', bindSuggestedProjectId: suggestedId, items: [] })
        ));
        actions.appendChild(createAgyImportActionBtn(
          '选择其他项目',
          'btn-secondary agy-import-guide-btn',
          () => finishAgyImportModal({ action: 'bindProject', items: [] })
        ));
      } else {
        actions.appendChild(createAgyImportActionBtn(
          '选择 Antigravity 项目',
          'btn-primary agy-import-guide-btn',
          () => finishAgyImportModal({ action: 'bindProject', items: [] })
        ));
      }
      empty.appendChild(actions);

      const links = document.createElement('div');
      links.className = 'agy-import-guide-links';
      links.appendChild(createAgyImportActionBtn(
        '仍要浏览全机全部对话',
        'agy-import-link-muted',
        () => finishAgyImportModal({ action: 'loadAllProjects', items: [] })
      ));
      empty.appendChild(links);
    }

    function renderAgyImportList() {
      if (!agyImportList) return;
      agyImportList.innerHTML = '';
      if (agyImportSearchClearBtn) {
        agyImportSearchClearBtn.classList.toggle('hidden', !(agyImportQuery || '').trim());
      }
      const guideMode = isAgyImportGuideMode();
      if (agyImportSearchWrap) agyImportSearchWrap.classList.toggle('hidden', guideMode);
      if (agyImportToolbar) agyImportToolbar.classList.toggle('hidden', guideMode);
      if (guideMode) {
        const empty = document.createElement('div');
        empty.className = 'agy-import-empty';
        renderAgyImportGuide(empty);
        agyImportList.appendChild(empty);
        updateAgyImportSelectionUi();
        return;
      }

      const visible = getVisibleAgyImportSessions();
      if (visible.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'agy-import-empty';
        const msgEl = document.createElement('div');
        const q = (agyImportQuery || '').trim();
        const importablePool = agyImportSessions.filter(
          (s) => !isAgySessionAlreadyImported(s) && !s.isCliSource && !s.isSubagent
        );
        const scopedPool = agyImportBoundProjectIds.length > 0 && !agyImportAllProjectsMode
          ? importablePool.filter((s) => s.matchesBoundProject)
          : importablePool;
        const hasHiddenArchivedInScope = !agyImportIncludeArchived && scopedPool.some((s) => s.clientArchived);

        if (agyImportSessions.length === 0) {
          msgEl.textContent = agyImportBoundProjectIds.length > 0
            ? '当前绑定项目下暂无可导入的对话'
            : '本机暂未扫描到 Antigravity 对话记录';
        } else if (q) {
          msgEl.textContent = '未找到名称、项目名或编号匹配「' + q + '」的待导入记录';
        } else if (importablePool.length === 0) {
          msgEl.textContent = '扫描到的对话均已导入，暂无新的待导入记录';
        } else if (agyImportBoundProjectIds.length > 0 && !agyImportAllProjectsMode && scopedPool.length === 0) {
          msgEl.textContent = '当前绑定项目下暂无可导入的新对话';
        } else if (hasHiddenArchivedInScope) {
          msgEl.textContent = '当前没有活跃对话，可查看已归档记录';
        } else {
          msgEl.textContent = '当前条件下没有可显示的对话';
        }
        empty.appendChild(msgEl);

        const recoveryWrap = document.createElement('div');
        recoveryWrap.className = 'agy-import-recovery';

        if (q) {
          recoveryWrap.appendChild(createAgyImportActionBtn('清空搜索', 'btn-secondary agy-import-recovery-btn', () => {
            agyImportQuery = '';
            if (agyImportSearchInput) agyImportSearchInput.value = '';
            renderAgyImportList();
          }));
        } else {
          if (hasHiddenArchivedInScope) {
            recoveryWrap.appendChild(createAgyImportActionBtn(
              '查看已归档记录',
              'btn-secondary agy-import-recovery-btn',
              () => {
                agyImportIncludeArchived = true;
                if (agyImportArchivedCb) agyImportArchivedCb.checked = true;
                renderAgyImportList();
              }
            ));
          }
          if (agyImportBoundProjectIds.length > 0) {
            recoveryWrap.appendChild(createAgyImportActionBtn('更换绑定项目', 'agy-import-link-muted', () => {
              finishAgyImportModal({ action: 'bindProject', items: [] });
            }));
            if (!agyImportAllProjectsMode) {
              recoveryWrap.appendChild(createAgyImportActionBtn('查看全部本机记录', 'agy-import-link-muted', () => {
                finishAgyImportModal({ action: 'loadAllProjects', items: [] });
              }));
            }
          } else if (agyImportAllProjectsMode) {
            recoveryWrap.appendChild(createAgyImportActionBtn('绑定项目', 'agy-import-link-muted', () => {
              finishAgyImportModal({ action: 'bindProject', items: [] });
            }));
          }
        }
        if (recoveryWrap.childElementCount > 0) {
          empty.appendChild(recoveryWrap);
        }
        agyImportList.appendChild(empty);
        updateAgyImportSelectionUi();
        return;
      }

      const showProjectName = agyImportAllProjectsMode || agyImportBoundProjectIds.length > 1;
      visible.forEach((s) => {
        const isChecked = agyImportSelectedSet.has(s.sessionId);
        const row = document.createElement('label');
        row.className = 'agy-import-row' + (isChecked ? ' is-checked' : '');
        row.setAttribute('data-sid', s.sessionId);

        const tipLines = [];
        if (s.sessionName) tipLines.push('名称：' + s.sessionName);
        tipLines.push('编号：' + s.sessionId);
        if (s.projectName) tipLines.push('项目：' + s.projectName);
        if (s.matchedWorkspacePath || (Array.isArray(s.workspacePaths) && s.workspacePaths[0])) {
          tipLines.push('文件夹：' + (s.matchedWorkspacePath || s.workspacePaths[0]));
        }
        row.title = tipLines.join('\\n');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'sync-prompt-cb';
        cb.checked = isChecked;
        cb.addEventListener('change', () => {
          if (cb.checked) agyImportSelectedSet.add(s.sessionId);
          else agyImportSelectedSet.delete(s.sessionId);
          updateAgyImportSelectionUi();
        });
        row.appendChild(cb);

        const body = document.createElement('div');
        body.className = 'sync-prompt-body';

        const head = document.createElement('div');
        head.className = 'agy-import-row-head';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'agy-import-row-title-wrap';
        const titleEl = document.createElement('span');
        titleEl.className = 'agy-import-row-title';
        titleEl.textContent = (s.sessionName || '').trim() || (s.titlePreview || '').trim() || '未命名对话';
        titleWrap.appendChild(titleEl);

        const sidEl = document.createElement('span');
        sidEl.className = 'agy-import-row-sid';
        sidEl.textContent = '#' + s.sessionId.slice(0, 8);
        titleWrap.appendChild(sidEl);
        head.appendChild(titleWrap);

        const timeText = formatAgyTimeLabel(s.updatedAtMs);
        if (timeText) {
          const rightMeta = document.createElement('div');
          rightMeta.className = 'agy-import-row-right';
          const timeEl = document.createElement('span');
          timeEl.className = 'agy-import-row-time';
          timeEl.textContent = timeText;
          rightMeta.appendChild(timeEl);
          head.appendChild(rightMeta);
        }
        body.appendChild(head);

        const metaParts = [];
        const projectLabel = String(s.projectName || '').trim();
        if (showProjectName && projectLabel) metaParts.push(projectLabel);
        if (s.clientArchived) metaParts.push('已归档');
        if (!s.hasTranscript) metaParts.push('仅存标题（无聊天内容）');
        if (metaParts.length > 0) {
          const meta = document.createElement('div');
          meta.className = 'agy-import-meta-line';
          meta.textContent = metaParts.join(' · ');
          body.appendChild(meta);
        }
        row.appendChild(body);
        agyImportList.appendChild(row);
      });

      updateAgyImportSelectionUi();
    }

    function openAgyImportModal(reqId, payload) {
      activeAgyImportReqId = reqId;
      agyImportSessions = Array.isArray(payload?.sessions) ? payload.sessions : [];
      agyImportBoundProjectIds = Array.isArray(payload?.boundProjectIds) ? payload.boundProjectIds : [];
      agyImportBoundProjects = Array.isArray(payload?.boundProjects) ? payload.boundProjects : [];
      agyImportSuggestedProjects = Array.isArray(payload?.suggestedProjects) ? payload.suggestedProjects : [];
      agyImportExistingSet = new Set(
        (Array.isArray(payload?.existingSessionIds) ? payload.existingSessionIds : [])
          .map((x) => String(x || '').trim().toLowerCase())
          .filter(Boolean)
      );
      agyImportSelectedSet = new Set();
      agyImportAllProjectsMode = Boolean(payload?.includeAllProjects)
        || (agyImportBoundProjectIds.length === 0 && agyImportSessions.length > 0);
      agyImportIncludeArchived = false;
      agyImportQuery = '';
      agyImportComposing = false;

      if (agyImportTitle) {
        const tTitle = String(payload?.taskTitle || '').trim();
        agyImportTitle.textContent = tTitle ? ('导入 Antigravity Session · ' + tTitle) : '导入 Antigravity Session';
      }
      if (agyImportSearchInput) {
        agyImportSearchInput.value = '';
      }
      if (agyImportScope && agyImportScopeText && agyImportScopeSwitchBtn) {
        const names = agyImportBoundProjects.map((p) => String(p && p.name || '').trim()).filter(Boolean);
        if (agyImportBoundProjectIds.length > 0) {
          agyImportScope.classList.remove('hidden');
          const projectDesc = names.length > 0
            ? names.join('、')
            : ('共 ' + agyImportBoundProjectIds.length + ' 个项目');
          agyImportScopeText.textContent = agyImportAllProjectsMode
            ? ('全机记录（已绑定项目：' + projectDesc + '）')
            : ('已绑定项目：' + projectDesc);
          agyImportScopeSwitchBtn.textContent = '切换项目';
          agyImportScope.title = names.length > 0 ? names.join('\\n') : agyImportBoundProjectIds.join('\\n');
        } else if (agyImportAllProjectsMode) {
          agyImportScope.classList.remove('hidden');
          agyImportScopeText.textContent = '全机记录';
          agyImportScopeSwitchBtn.textContent = '绑定项目';
          agyImportScope.title = '';
        } else {
          agyImportScope.classList.add('hidden');
        }
      }
      if (agyImportArchivedCb) {
        agyImportArchivedCb.checked = false;
      }

      renderAgyImportList();
      agyImportModal?.classList.remove('hidden');
      if (!isAgyImportGuideMode()) {
        requestAnimationFrame(() => agyImportSearchInput?.focus());
      }
    }

    agyImportSearchInput?.addEventListener('compositionstart', () => {
      agyImportComposing = true;
    });
    agyImportSearchInput?.addEventListener('compositionend', () => {
      agyImportComposing = false;
      agyImportQuery = agyImportSearchInput.value || '';
      renderAgyImportList();
    });
    agyImportSearchInput?.addEventListener('input', (e) => {
      if (agyImportComposing || e.isComposing) return;
      agyImportQuery = agyImportSearchInput.value || '';
      renderAgyImportList();
    });
    agyImportSearchClearBtn?.addEventListener('click', () => {
      agyImportComposing = false;
      agyImportQuery = '';
      if (agyImportSearchInput) {
        agyImportSearchInput.value = '';
        agyImportSearchInput.focus();
      }
      renderAgyImportList();
    });
    agyImportScopeSwitchBtn?.addEventListener('click', () => {
      finishAgyImportModal({ action: 'bindProject', items: [] });
    });
    agyImportArchivedCb?.addEventListener('change', () => {
      agyImportIncludeArchived = Boolean(agyImportArchivedCb.checked);
      renderAgyImportList();
    });
    agyImportSelectAllBtn?.addEventListener('click', () => {
      const visible = getVisibleAgyImportSessions();
      visible.forEach((s) => {
        agyImportSelectedSet.add(s.sessionId);
      });
      updateAgyImportSelectionUi();
    });
    agyImportClearSelBtn?.addEventListener('click', () => {
      agyImportSelectedSet.clear();
      updateAgyImportSelectionUi();
    });
    agyImportCloseBtn?.addEventListener('click', () => finishAgyImportModal(undefined));
    agyImportCancelBtn?.addEventListener('click', () => finishAgyImportModal(undefined));
    agyImportManualBtn?.addEventListener('click', () => finishAgyImportModal({ action: 'createManualDialog', items: [] }));
    agyImportOkBtn?.addEventListener('click', () => {
      const visible = getVisibleAgyImportSessions();
      const chosen = visible
        .filter((s) => agyImportSelectedSet.has(s.sessionId))
        .map((s) => ({
          sessionId: s.sessionId,
          ...(s.sessionName ? { sessionName: s.sessionName } : {}),
          ...(s.titlePreview ? { titlePreview: s.titlePreview } : {}),
          ...(Array.isArray(s.workspacePaths) && s.workspacePaths.length > 0 ? { workspacePaths: s.workspacePaths } : {}),
          ...(s.matchedWorkspacePath ? { matchedWorkspacePath: s.matchedWorkspacePath } : {}),
          ...(s.logFilePath ? { logFilePath: s.logFilePath } : {}),
          ...(typeof s.updatedAtMs === 'number' && s.updatedAtMs > 0 ? { updatedAtMs: s.updatedAtMs } : {})
        }));
      finishAgyImportModal({ items: chosen });
    });
    agyImportModal?.addEventListener('click', (e) => {
      if (e.target === agyImportModal) finishAgyImportModal(undefined);
    });

    // Modal: Antigravity Project Picker (reusable)
    const agyProjectModal = document.getElementById('modal-agy-project');
    const agyProjectTitle = document.getElementById('agy-project-title');
    const agyProjectCloseBtn = document.getElementById('agy-project-close');
    const agyProjectSearchInput = document.getElementById('agy-project-search');
    const agyProjectSearchClearBtn = document.getElementById('agy-project-search-clear');
    const agyProjectFilters = document.getElementById('agy-project-filters');
    const agyProjectCounter = document.getElementById('agy-project-counter');
    const agyProjectList = document.getElementById('agy-project-list');
    const agyProjectCancelBtn = document.getElementById('agy-project-cancel');
    const agyProjectNoneBtn = document.getElementById('agy-project-none');
    const agyProjectOkBtn = document.getElementById('agy-project-ok');
    let activeAgyProjectReqId = null;
    let agyProjectItems = [];
    let agyProjectSelectedId = '';
    let agyProjectHadBindingOnOpen = false;
    let agyProjectQuery = '';
    let agyProjectFilter = 'all';
    let agyProjectComposing = false;

    function finishAgyProjectModal(resultPayload) {
      if (!activeAgyProjectReqId) return;
      const reqId = activeAgyProjectReqId;
      activeAgyProjectReqId = null;
      agyProjectComposing = false;
      agyProjectModal?.classList.add('hidden');
      api.resolveModal(reqId, resultPayload);
    }

    function isPureAgyProject(p) {
      return !Array.isArray(p && p.folderPaths) || p.folderPaths.length === 0;
    }

    function agyProjectFolderLabel(p) {
      if (!p || !Array.isArray(p.folderPaths) || p.folderPaths.length === 0) return '';
      const raw = String(p.folderPaths[0] || '').trim().replace(/[\\\\/]+$/, '');
      if (!raw) return '';
      const parts = raw.split(/[\\\\/]/).filter(Boolean);
      return parts[parts.length - 1] || raw;
    }

    function getVisibleAgyProjects() {
      const q = (agyProjectQuery || '').trim().toLowerCase();
      return agyProjectItems.filter((p) => {
        if (agyProjectFilter === 'local' && isPureAgyProject(p)) return false;
        if (agyProjectFilter === 'pure' && !isPureAgyProject(p)) return false;
        if (!q) return true;
        const name = String(p && p.name || '').toLowerCase();
        const id = String(p && p.id || '').toLowerCase();
        const folders = (Array.isArray(p && p.folderPaths) ? p.folderPaths : []).join(' ').toLowerCase();
        return name.includes(q) || id.includes(q) || folders.includes(q);
      });
    }

    function updateAgyProjectSelectionUi() {
      if (agyProjectCounter) {
        agyProjectCounter.textContent = '共 ' + agyProjectItems.length + ' 个项目';
      }
      if (agyProjectNoneBtn) {
        agyProjectNoneBtn.classList.toggle('hidden', !agyProjectHadBindingOnOpen);
      }
      if (agyProjectOkBtn) {
        agyProjectOkBtn.disabled = !agyProjectSelectedId;
        agyProjectOkBtn.textContent = '✓ 保存绑定';
      }
      document.querySelectorAll('#agy-project-list .agy-project-row').forEach((row) => {
        const pid = row.getAttribute('data-pid') || '';
        const checked = Boolean(agyProjectSelectedId) && pid === agyProjectSelectedId;
        row.classList.toggle('is-checked', checked);
        const radio = row.querySelector('.agy-project-radio');
        if (radio) radio.checked = checked;
      });
    }

    function appendAgyProjectRow(project, pinned) {
      if (!agyProjectList || !project || !project.id) return;
      const isChecked = Boolean(agyProjectSelectedId) && agyProjectSelectedId === project.id;
      const row = document.createElement('label');
      row.className = 'agy-import-row agy-project-row' + (isChecked ? ' is-checked' : '') + (pinned ? ' is-pinned' : '');
      row.setAttribute('data-pid', project.id);
      const folderPaths = Array.isArray(project.folderPaths) ? project.folderPaths.filter(Boolean) : [];
      row.title = [
        '项目：' + (project.name || project.id),
        '项目编号：' + project.id,
        folderPaths.length > 0 ? ('文件夹：' + folderPaths.join('\\n')) : '无本地文件夹'
      ].join('\\n');

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'agy-project-choice';
      radio.className = 'agy-project-radio';
      radio.checked = isChecked;
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        agyProjectSelectedId = project.id;
        renderAgyProjectList();
      });
      row.appendChild(radio);

      const body = document.createElement('div');
      body.className = 'sync-prompt-body';
      const head = document.createElement('div');
      head.className = 'agy-import-row-head';
      const titleWrap = document.createElement('div');
      titleWrap.className = 'agy-import-row-title-wrap';
      const titleEl = document.createElement('span');
      titleEl.className = 'agy-import-row-title';
      titleEl.textContent = String(project.name || project.id);
      titleWrap.appendChild(titleEl);
      if (pinned) {
        const pinnedTag = document.createElement('span');
        pinnedTag.className = 'agy-project-pinned-tag';
        pinnedTag.textContent = '已选';
        titleWrap.appendChild(pinnedTag);
      }
      head.appendChild(titleWrap);
      body.appendChild(head);

      const meta = document.createElement('div');
      meta.className = 'agy-project-row-meta';
      if (isPureAgyProject(project)) {
        const pureTag = document.createElement('span');
        pureTag.className = 'agy-project-pure-tag';
        pureTag.textContent = '无文件夹';
        meta.appendChild(pureTag);
      } else {
        const pathEl = document.createElement('span');
        pathEl.className = 'agy-project-row-path';
        pathEl.textContent = '📂 ' + (agyProjectFolderLabel(project) || folderPaths[0] || '');
        pathEl.title = folderPaths.join('\\n');
        meta.appendChild(pathEl);
      }
      if (typeof project.conversationCount === 'number' && project.conversationCount > 0) {
        const countEl = document.createElement('span');
        countEl.textContent = project.conversationCount + ' 条对话';
        meta.appendChild(countEl);
      }
      body.appendChild(meta);
      row.appendChild(body);
      agyProjectList.appendChild(row);
    }

    function renderAgyProjectList() {
      if (!agyProjectList) return;
      agyProjectList.innerHTML = '';
      if (agyProjectSearchClearBtn) {
        agyProjectSearchClearBtn.classList.toggle('hidden', !(agyProjectQuery || '').trim());
      }
      const visible = getVisibleAgyProjects();
      const visibleIds = new Set(visible.map((p) => p.id));
      const pinned = agyProjectItems.filter(
        (p) => p && agyProjectSelectedId && p.id === agyProjectSelectedId && !visibleIds.has(p.id)
      );
      if (pinned.length > 0) {
        const divider = document.createElement('div');
        divider.className = 'agy-project-pinned-divider';
        divider.textContent = '已选项目（当前筛选外，仍会保留）';
        agyProjectList.appendChild(divider);
        pinned.forEach((p) => appendAgyProjectRow(p, true));
      }
      if (visible.length === 0 && pinned.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'agy-import-empty';
        empty.textContent = agyProjectItems.length === 0
          ? '本机暂未扫描到 Antigravity 项目'
          : '没有匹配当前搜索或筛选的项目';
        agyProjectList.appendChild(empty);
      } else {
        visible.forEach((p) => appendAgyProjectRow(p, false));
      }
      updateAgyProjectSelectionUi();
    }

    function openAgyProjectPicker(reqId, payload) {
      activeAgyProjectReqId = reqId;
      agyProjectItems = Array.isArray(payload && payload.projects) ? payload.projects : [];
      const currentIds = (Array.isArray(payload && payload.currentIds) ? payload.currentIds : [])
        .map((x) => String(x || '').trim())
        .filter(Boolean);
      // 单选：已有绑定时自动预选第一个项目
      agyProjectSelectedId = currentIds[0] || '';
      agyProjectHadBindingOnOpen = currentIds.length > 0;
      agyProjectQuery = '';
      agyProjectFilter = 'all';
      agyProjectComposing = false;
      if (agyProjectTitle) {
        const customTitle = String(payload && payload.title || '').trim();
        agyProjectTitle.textContent = customTitle || '选择 Antigravity 项目';
      }
      if (agyProjectSearchInput) agyProjectSearchInput.value = '';
      if (agyProjectFilters) {
        agyProjectFilters.querySelectorAll('.agy-project-filter').forEach((btn) => {
          btn.classList.toggle('active', (btn.getAttribute('data-filter') || 'all') === 'all');
        });
      }
      renderAgyProjectList();
      agyProjectModal?.classList.remove('hidden');
      requestAnimationFrame(() => agyProjectSearchInput?.focus());
    }

    agyProjectSearchInput?.addEventListener('compositionstart', () => {
      agyProjectComposing = true;
    });
    agyProjectSearchInput?.addEventListener('compositionend', () => {
      agyProjectComposing = false;
      agyProjectQuery = agyProjectSearchInput.value || '';
      renderAgyProjectList();
    });
    agyProjectSearchInput?.addEventListener('input', (e) => {
      if (agyProjectComposing || e.isComposing) return;
      agyProjectQuery = agyProjectSearchInput.value || '';
      renderAgyProjectList();
    });
    agyProjectSearchClearBtn?.addEventListener('click', () => {
      agyProjectComposing = false;
      agyProjectQuery = '';
      if (agyProjectSearchInput) {
        agyProjectSearchInput.value = '';
        agyProjectSearchInput.focus();
      }
      renderAgyProjectList();
    });
    agyProjectFilters?.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.agy-project-filter') : null;
      if (!btn) return;
      const nextFilter = btn.getAttribute('data-filter') || 'all';
      agyProjectFilter = nextFilter === 'local' || nextFilter === 'pure' ? nextFilter : 'all';
      agyProjectFilters.querySelectorAll('.agy-project-filter').forEach((b) => {
        b.classList.toggle('active', (b.getAttribute('data-filter') || 'all') === agyProjectFilter);
      });
      renderAgyProjectList();
    });
    agyProjectCloseBtn?.addEventListener('click', () => finishAgyProjectModal(undefined));
    agyProjectCancelBtn?.addEventListener('click', () => finishAgyProjectModal(undefined));
    agyProjectNoneBtn?.addEventListener('click', () => finishAgyProjectModal({ projectIds: [] }));
    agyProjectOkBtn?.addEventListener('click', () => {
      if (!agyProjectSelectedId) return;
      finishAgyProjectModal({ projectIds: [agyProjectSelectedId] });
    });
    agyProjectModal?.addEventListener('click', (e) => {
      if (e.target === agyProjectModal) finishAgyProjectModal(undefined);
    });

    // Modal: AI Session Outline Preview (Sections + 2-level Indent + Concise Titles)
    const outlineModal = document.getElementById('modal-session-outline');
    const outlineModalTitle = document.getElementById('outline-modal-title');
    const outlineModalSubtitle = document.getElementById('outline-modal-subtitle');
    const outlineContextBrief = document.getElementById('outline-context-brief');
    const outlinePreviewTree = document.getElementById('outline-preview-tree');
    const outlineOptDialogTitleWrap = document.getElementById('outline-opt-dialog-title-wrap');
    const outlineOptDialogTitle = document.getElementById('outline-opt-dialog-title');
    const outlineOptDialogTitleLabel = document.getElementById('outline-opt-dialog-title-label');
    const outlineOptDialogTitlePreview = document.getElementById('outline-opt-dialog-title-preview');
    const outlineOptSections = document.getElementById('outline-opt-sections');
    const outlineOptSectionsLabel = document.getElementById('outline-opt-sections-label');
    const outlineOptIndent = document.getElementById('outline-opt-indent');
    const outlineOptIndentLabel = document.getElementById('outline-opt-indent-label');
    const outlineOptTitles = document.getElementById('outline-opt-titles');
    const outlineOptNextWrap = document.getElementById('outline-opt-next-wrap');
    const outlineOptNextReady = document.getElementById('outline-opt-next-ready');
    const outlineOptNextLabel = document.getElementById('outline-opt-next-label');
    const outlineOkBtn = document.getElementById('outline-modal-ok');
    const outlineCancelBtn = document.getElementById('outline-modal-cancel');
    const outlineApplyAllBtn = document.getElementById('outline-modal-apply-all');
    const outlineCopyPromptBtn = document.getElementById('outline-copy-prompt-btn');
    const outlineRerunBtn = document.getElementById('outline-rerun-btn');
    const outlineDiscardBtn = document.getElementById('outline-discard-btn');
    const outlineJobsPillBtn = document.getElementById('btn-outline-jobs-pill');
    const outlineJobsPopover = document.getElementById('outline-jobs-popover');
    let activeOutlineReqId = null;
    let currentOutlinePayload = null;
    let latestOutlineJobs = [];
    let outlineJobsTimer = null;
    let outlineTitleTouchedByUser = false;
    let outlinePopoverApplyTitle = true;

    function finishOutlineModal(resultPayload) {
      if (!activeOutlineReqId) return;
      const reqId = activeOutlineReqId;
      activeOutlineReqId = null;
      outlineModal.classList.add('hidden');
      api.resolveModal(reqId, resultPayload);
    }

    function renderOutlinePreviewTree() {
      if (!outlinePreviewTree || !currentOutlinePayload) return;
      const applySec = Boolean(outlineOptSections && outlineOptSections.checked);
      const applyInd = Boolean(outlineOptIndent && outlineOptIndent.checked);
      const applyTit = Boolean(outlineOptTitles && outlineOptTitles.checked);
      const applyDlgTitle = Boolean(outlineOptDialogTitle && !outlineOptDialogTitle.disabled && outlineOptDialogTitle.checked);

      if (outlineOkBtn) {
        outlineOkBtn.disabled = !applySec && !applyInd && !applyTit && !applyDlgTitle;
        const hasNextReady = Boolean(
          outlineOptNextWrap &&
          !outlineOptNextWrap.classList.contains('hidden') &&
          outlineOptNextReady &&
          outlineOptNextReady.checked
        );
        outlineOkBtn.textContent = hasNextReady ? '✓ 应用并看下一条' : '✓ 应用到左栏';
      }

      outlinePreviewTree.innerHTML = '';
      const sections = Array.isArray(currentOutlinePayload.sections) ? currentOutlinePayload.sections : [];
      const nodes = Array.isArray(currentOutlinePayload.nodes) ? currentOutlinePayload.nodes : [];

      let lastRenderedSec = -999;
      let topNum = 0;
      let childNum = 0;

      for (const item of nodes) {
        if (applySec && sections.length > 0 && item.sectionIndex >= 0 && item.sectionIndex !== lastRenderedSec) {
          lastRenderedSec = item.sectionIndex;
          const secObj = sections[item.sectionIndex];
          const secHead = document.createElement('div');
          secHead.className = 'outline-sec-head';
          const badge = document.createElement('span');
          badge.className = 'outline-sec-badge';
          badge.textContent = '分段';
          const titleEl = document.createElement('span');
          titleEl.textContent = (secObj && secObj.title) ? secObj.title : ('阶段 ' + (item.sectionIndex + 1));
          const rule = document.createElement('span');
          rule.className = 'outline-sec-rule';
          secHead.appendChild(badge);
          secHead.appendChild(titleEl);
          secHead.appendChild(rule);
          outlinePreviewTree.appendChild(secHead);
        }

        const isChild = Boolean(applyInd && item.parentNodeId);
        if (!isChild) {
          topNum += 1;
          childNum = 0;
        } else {
          childNum += 1;
        }
        const numLabel = isChild ? (topNum + '.' + childNum) : String(topNum);

        const row = document.createElement('div');
        row.className = 'outline-row' + (isChild ? ' is-child' : '');
        row.setAttribute('data-outline-node-id', item.nodeId);
        row.title = '原标题：' + (item.currentTitle || '') +
          '\\n建议标题：' + (item.suggestedTitle || '') +
          (item.outcomeNote ? ('\\n📌 结论/结果：' + item.outcomeNote) : '');

        const numEl = document.createElement('span');
        numEl.className = 'outline-num';
        numEl.textContent = numLabel;

        const contentEl = document.createElement('div');
        contentEl.className = 'outline-row-content';

        const titleEl = document.createElement('span');
        titleEl.className = 'outline-title';
        titleEl.textContent = applyTit ? (item.suggestedTitle || item.currentTitle) : item.currentTitle;
        contentEl.appendChild(titleEl);

        if (applyTit && item.outcomeNote) {
          const noteEl = document.createElement('div');
          noteEl.className = 'outline-row-sub';
          noteEl.textContent = '→ ' + item.outcomeNote;
          noteEl.title = item.outcomeNote;
          contentEl.appendChild(noteEl);
        } else if (applyTit && item.currentTitle && item.suggestedTitle && item.currentTitle !== item.suggestedTitle) {
          const oldEl = document.createElement('div');
          oldEl.className = 'outline-row-sub';
          oldEl.textContent = '原：' + item.currentTitle;
          oldEl.title = '原标题：' + item.currentTitle;
          contentEl.appendChild(oldEl);
        }

        row.appendChild(numEl);
        row.appendChild(contentEl);
        outlinePreviewTree.appendChild(row);
      }
    }

    function dismissTransientAlertCards() {
      if (!alertStack) return;
      alertStack.querySelectorAll('.alert-card:not([data-req-id])').forEach((el) => el.remove());
    }

    function openSessionOutlineModal(reqId, payload) {
      dismissTransientAlertCards();
      activeOutlineReqId = reqId;
      currentOutlinePayload = payload || null;
      outlineTitleTouchedByUser = false;
      const sections = Array.isArray(payload?.sections) ? payload.sections : [];
      if (outlineModalTitle) {
        outlineModalTitle.textContent = '✨ Session 整理预览 · ' + (payload?.dialogLabel || '当前对话');
      }
      if (outlineModalSubtitle) {
        const metaTag = (payload?.engineLabel || 'AI') + (payload?.usedLogContext ? ' · 已结合 AI 回复上下文补全意思' : '');
        outlineModalSubtitle.textContent = (payload?.summary ? (payload.summary + ' · ') : '') + metaTag;
      }
      if (outlineContextBrief) {
        const briefNeed = String(payload?.realNeed || '').trim();
        const briefSummary = String(payload?.contextSummary || '').trim();
        outlineContextBrief.innerHTML = '';
        if (briefNeed || briefSummary) {
          const addBriefRow = (label, text) => {
            const row = document.createElement('div');
            row.className = 'outline-context-brief-row';
            const lb = document.createElement('span');
            lb.className = 'outline-context-brief-label';
            lb.textContent = label;
            const val = document.createElement('span');
            val.className = 'outline-context-brief-val';
            val.textContent = text;
            row.appendChild(lb);
            row.appendChild(val);
            outlineContextBrief.appendChild(row);
          };
          if (briefNeed) addBriefRow('起因与诉求', briefNeed);
          if (briefSummary) addBriefRow('关键结论', briefSummary);
          outlineContextBrief.classList.remove('hidden');
        } else {
          outlineContextBrief.classList.add('hidden');
        }
      }
      if (outlineOptDialogTitleWrap && outlineOptDialogTitle) {
        const sumText = String(payload?.summary || '').trim();
        if (sumText) {
          outlineOptDialogTitleWrap.classList.remove('hidden');
          outlineOptDialogTitle.disabled = false;
          outlineOptDialogTitle.checked = !payload?.hasCustomDialogTitle;
          if (outlineOptDialogTitleLabel) {
            outlineOptDialogTitleLabel.textContent = payload?.hasCustomDialogTitle
              ? '更新对话标题（覆盖现有）：'
              : '补全对话标题：';
          }
          if (outlineOptDialogTitlePreview) {
            outlineOptDialogTitlePreview.textContent = sumText;
          }
        } else {
          outlineOptDialogTitleWrap.classList.add('hidden');
          outlineOptDialogTitle.disabled = true;
          outlineOptDialogTitle.checked = false;
        }
      }
      const hasExistingSections = Boolean(payload?.hasExistingSections);
      if (outlineOptSections) {
        if (sections.length > 0) {
          outlineOptSections.checked = true;
          outlineOptSections.disabled = false;
          if (outlineOptSectionsLabel) outlineOptSectionsLabel.textContent = '应用分段';
        } else if (hasExistingSections) {
          outlineOptSections.checked = true;
          outlineOptSections.disabled = false;
          if (outlineOptSectionsLabel) outlineOptSectionsLabel.textContent = '清空旧分段（此对话无需分段）';
        } else {
          outlineOptSections.checked = false;
          outlineOptSections.disabled = true;
          if (outlineOptSectionsLabel) outlineOptSectionsLabel.textContent = '应用分段（此对话无需分段）';
        }
      }
      const hasMultiNodes = Array.isArray(payload?.nodes) && payload.nodes.length >= 2;
      if (outlineOptIndent) {
        outlineOptIndent.checked = hasMultiNodes;
        outlineOptIndent.disabled = !hasMultiNodes;
        if (outlineOptIndentLabel) {
          outlineOptIndentLabel.textContent = hasMultiNodes ? '应用层级缩进' : '应用层级缩进（仅 1 条无需缩进）';
        }
      }
      if (outlineOptTitles) outlineOptTitles.checked = true;
      const remainingReady = Number(payload?.remainingReadyCount || 0);
      if (outlineOptNextWrap && outlineOptNextReady) {
        if (remainingReady > 0) {
          outlineOptNextWrap.classList.remove('hidden');
          outlineOptNextReady.checked = true;
          if (outlineOptNextLabel) {
            outlineOptNextLabel.textContent = '应用后自动打开下一条待预览（还剩 ' + remainingReady + ' 个待预览）';
          }
        } else {
          outlineOptNextWrap.classList.add('hidden');
          outlineOptNextReady.checked = false;
        }
      }
      if (outlineApplyAllBtn) {
        if (remainingReady > 0) {
          outlineApplyAllBtn.textContent = '一键应用全部 (' + (remainingReady + 1) + ')';
          outlineApplyAllBtn.classList.remove('hidden');
        } else {
          outlineApplyAllBtn.textContent = '一键应用全部';
          outlineApplyAllBtn.classList.add('hidden');
        }
      }
      renderOutlinePreviewTree();
      outlineModal.classList.remove('hidden');
    }

    function formatElapsedShort(startedAt) {
      const sec = Math.max(0, Math.floor((Date.now() - (Number(startedAt) || Date.now())) / 1000));
      if (sec < 60) return sec + 's';
      const min = Math.floor(sec / 60);
      return min + 'm' + (sec % 60) + 's';
    }

    function hideOutlineJobsPopover() {
      if (outlineJobsPopover) outlineJobsPopover.classList.add('hidden');
    }

    function renderOutlineJobsPopover() {
      if (!outlineJobsPopover) return;
      outlineJobsPopover.innerHTML = '';
      if (!latestOutlineJobs.length) {
        hideOutlineJobsPopover();
        return;
      }
      const readyOutlines = latestOutlineJobs.filter((j) => j.kind === 'outline' && j.status === 'ready');
      const activeOutlines = latestOutlineJobs.filter((j) => j.kind === 'outline' && (j.status === 'running' || j.status === 'queued'));
      if (readyOutlines.length >= 2 || activeOutlines.length >= 2) {
        const bar = document.createElement('div');
        bar.className = 'outline-jobs-popover-head';
        const info = document.createElement('span');
        info.textContent = '共 ' + latestOutlineJobs.length + ' 项后台整理';
        bar.appendChild(info);
        const barActs = document.createElement('div');
        barActs.className = 'outline-jobs-popover-head-actions';
        if (readyOutlines.length >= 2) {
          const applyAllBtn = document.createElement('button');
          applyAllBtn.type = 'button';
          applyAllBtn.id = 'outline-popover-apply-all';
          applyAllBtn.className = 'outline-job-mini-btn primary';
          applyAllBtn.textContent = '✓ 一键全部应用 (' + readyOutlines.length + ')';
          applyAllBtn.addEventListener('click', () => {
            hideOutlineJobsPopover();
            api.sendViewMessage('sidebar', {
              type: 'applyAllReadyOutlines',
              applyDialogTitle: outlinePopoverApplyTitle
            });
          });
          barActs.appendChild(applyAllBtn);

          const seqBtn = document.createElement('button');
          seqBtn.type = 'button';
          seqBtn.id = 'outline-popover-review-next';
          seqBtn.className = 'outline-job-mini-btn';
          seqBtn.textContent = '👀 依次预览 (' + readyOutlines.length + ')';
          seqBtn.addEventListener('click', () => {
            hideOutlineJobsPopover();
            api.sendViewMessage('sidebar', { type: 'openNextReadyOutline' });
          });
          barActs.appendChild(seqBtn);
        }
        if (activeOutlines.length >= 2) {
          const stopAllBtn = document.createElement('button');
          stopAllBtn.type = 'button';
          stopAllBtn.id = 'outline-popover-abort-all';
          stopAllBtn.className = 'outline-job-mini-btn danger';
          stopAllBtn.textContent = '⏹ 停止全部';
          stopAllBtn.addEventListener('click', () => {
            api.sendViewMessage('sidebar', { type: 'abortAllOutlineJobs' });
          });
          barActs.appendChild(stopAllBtn);
        }
        bar.appendChild(barActs);
        outlineJobsPopover.appendChild(bar);
      }
      if (readyOutlines.length >= 2) {
        const titleOptRow = document.createElement('label');
        titleOptRow.className = 'outline-popover-apply-title-row';
        const titleOptCb = document.createElement('input');
        titleOptCb.type = 'checkbox';
        titleOptCb.id = 'outline-popover-apply-title';
        titleOptCb.checked = outlinePopoverApplyTitle;
        titleOptCb.addEventListener('change', () => {
          outlinePopoverApplyTitle = Boolean(titleOptCb.checked);
        });
        const titleOptTxt = document.createElement('span');
        titleOptTxt.textContent = '同时更新 Session 名称';
        titleOptRow.appendChild(titleOptCb);
        titleOptRow.appendChild(titleOptTxt);
        outlineJobsPopover.appendChild(titleOptRow);
      }
      for (const job of latestOutlineJobs) {
        const card = document.createElement('div');
        card.className = 'outline-job-card';
        card.setAttribute('data-ai-job-key', job.jobKey || '');
        if (job.dialogId) card.setAttribute('data-outline-job-id', job.dialogId);

        const head = document.createElement('div');
        head.className = 'outline-job-card-head';
        const titleWrap = document.createElement('span');
        const kindTag = document.createElement('span');
        kindTag.className = 'outline-job-kind-tag';
        kindTag.textContent = job.kind === 'writing_advice' ? '写作把关' : 'Session 整理';
        const titleSpan = document.createElement('span');
        const prefix = (job.status === 'running' || job.status === 'queued') ? '⏳ ' : (job.status === 'awaiting_paste' ? '📥 ' : (job.status === 'ready' ? '✨ ' : '⚠️ '));
        titleSpan.textContent = prefix + (job.title || job.dialogLabel || 'AI 任务');
        titleWrap.appendChild(kindTag);
        titleWrap.appendChild(titleSpan);

        const statusSpan = document.createElement('span');
        statusSpan.style.fontSize = '10.5px';
        statusSpan.style.whiteSpace = 'nowrap';
        statusSpan.style.flexShrink = '0';
        statusSpan.style.color = job.clipboardReadyHint ? '#10b981' : 'var(--muted)';
        statusSpan.textContent = job.status === 'running'
          ? ('运行中 · ' + formatElapsedShort(job.startedAt))
          : (job.status === 'queued'
            ? '排队等待中'
            : (job.status === 'awaiting_paste'
              ? (job.clipboardReadyHint ? '✨ 已检测到新回复' : '等待贴回回复')
              : (job.status === 'ready' ? '已就绪 · 待预览' : '执行失败')));
        head.appendChild(titleWrap);
        head.appendChild(statusSpan);
        card.appendChild(head);

        const meta = document.createElement('div');
        meta.className = 'outline-job-card-meta';
        if (job.status === 'running') {
          meta.textContent = (job.engineLabel || 'AI') + (job.usedLogContext ? ' · 已结合对话上下文' : '') + ' · 后台整理中，可先处理其他事';
        } else if (job.status === 'queued') {
          meta.textContent = (job.engineLabel || 'AI') + ' · 正在排队依次分析，整理效果与单独处理一样';
        } else if (job.status === 'awaiting_paste') {
          meta.textContent = job.clipboardReadyHint
            ? ('剪贴板中已检测到来自 ' + (job.targetAiTool || '外部 AI') + ' 的新回复，点下方按钮直接解析展示')
            : ('指令已复制到剪贴板（' + (job.engineLabel || '外部 AI 接力') + '），复制 AI 回复后切回点下方一键解析');
        } else if (job.status === 'ready') {
          const secBit = job.kind === 'outline'
            ? ((job.sectionCount > 0 ? (job.sectionCount + ' 个分段 · ') : '') + (job.nodeCount || 0) + ' 条目录 · ')
            : '';
          meta.textContent = (job.summary ? (job.summary + ' · ') : '') + secBit + '结果已持久保留不会丢失';
        } else {
          meta.textContent = (job.errorMessage || '执行异常') + '（' + (job.engineLabel || 'AI') + '）';
        }
        card.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'outline-job-card-actions';
        if (job.status === 'awaiting_paste') {
          const readClipBtn = document.createElement('button');
          readClipBtn.type = 'button';
          readClipBtn.className = 'outline-job-mini-btn primary';
          readClipBtn.setAttribute('data-ai-act', 'paste-clip');
          readClipBtn.textContent = job.clipboardReadyHint ? '📥 一键解析剪贴板新回复' : '📥 读取剪贴板并解析';
          readClipBtn.addEventListener('click', () => {
            hideOutlineJobsPopover();
            api.sendViewMessage('sidebar', { type: 'pasteAiJobFromClipboard', jobKey: job.jobKey, manualFallback: false });
          });
          actions.appendChild(readClipBtn);

          const manualBtn = document.createElement('button');
          manualBtn.type = 'button';
          manualBtn.className = 'outline-job-mini-btn';
          manualBtn.setAttribute('data-ai-act', 'paste-manual');
          manualBtn.textContent = '✎ 手动粘贴';
          manualBtn.addEventListener('click', () => {
            hideOutlineJobsPopover();
            api.sendViewMessage('sidebar', { type: 'pasteAiJobFromClipboard', jobKey: job.jobKey, manualFallback: true });
          });
          actions.appendChild(manualBtn);

          if (job.hasPromptPreview) {
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'outline-job-mini-btn';
            copyBtn.textContent = '📋 重复制';
            copyBtn.addEventListener('click', () => {
              api.sendViewMessage('sidebar', { type: 'copyAiJobPrompt', jobKey: job.jobKey });
            });
            actions.appendChild(copyBtn);
          }

          const cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'outline-job-mini-btn danger';
          cancelBtn.textContent = '取消';
          cancelBtn.addEventListener('click', () => {
            api.sendViewMessage('sidebar', { type: 'discardAiJob', jobKey: job.jobKey });
          });
          actions.appendChild(cancelBtn);
        } else if (job.status === 'ready') {
          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'outline-job-mini-btn primary';
          openBtn.textContent = job.kind === 'outline' ? '👀 预览并应用' : '👀 打开查看';
          openBtn.addEventListener('click', () => {
            hideOutlineJobsPopover();
            api.sendViewMessage('sidebar', { type: 'openAiJob', jobKey: job.jobKey });
          });
          actions.appendChild(openBtn);

          if (job.kind === 'outline') {
            const rerunBtn = document.createElement('button');
            rerunBtn.type = 'button';
            rerunBtn.className = 'outline-job-mini-btn';
            rerunBtn.textContent = '↻ 重跑';
            rerunBtn.addEventListener('click', () => {
              hideOutlineJobsPopover();
              api.sendViewMessage('sidebar', { type: 'autoOrganizeSessionOutline', taskId: job.taskId, dialogId: job.dialogId, forceRerun: true });
            });
            actions.appendChild(rerunBtn);
          }

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'outline-job-mini-btn danger';
          delBtn.textContent = '丢弃';
          delBtn.addEventListener('click', () => {
            api.sendViewMessage('sidebar', { type: 'discardAiJob', jobKey: job.jobKey });
          });
          actions.appendChild(delBtn);
        } else if (job.status === 'running' || job.status === 'queued') {
          if (job.canAbort) {
            const stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.className = 'outline-job-mini-btn danger';
            stopBtn.setAttribute('data-ai-act', 'abort');
            stopBtn.textContent = job.status === 'queued' ? '⏹ 移出队列' : '⏹ 停止';
            stopBtn.addEventListener('click', () => {
              api.sendViewMessage('sidebar', { type: 'abortAiJob', jobKey: job.jobKey });
            });
            actions.appendChild(stopBtn);
          }
          if (job.hasPromptPreview) {
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'outline-job-mini-btn';
            copyBtn.textContent = '⎘ 复制整理提示词';
            copyBtn.addEventListener('click', () => {
              api.sendViewMessage('sidebar', { type: 'copyAiJobPrompt', jobKey: job.jobKey });
            });
            actions.appendChild(copyBtn);
          }
        } else if (job.status === 'error') {
          if (job.kind === 'outline') {
            const retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'outline-job-mini-btn primary';
            retryBtn.textContent = '↻ 重试';
            retryBtn.addEventListener('click', () => {
              hideOutlineJobsPopover();
              api.sendViewMessage('sidebar', { type: 'autoOrganizeSessionOutline', taskId: job.taskId, dialogId: job.dialogId, forceRerun: true });
            });
            actions.appendChild(retryBtn);
          }
          if (job.hasPromptPreview) {
            const relayBtn = document.createElement('button');
            relayBtn.type = 'button';
            relayBtn.className = 'outline-job-mini-btn';
            relayBtn.textContent = '📋↗ 转外部 AI 接力';
            relayBtn.addEventListener('click', () => {
              hideOutlineJobsPopover();
              api.sendViewMessage('sidebar', {
                type: 'startAiExternalRelay',
                aiJobKind: job.kind,
                taskId: job.taskId,
                dialogId: job.dialogId,
                nodeId: job.nodeId,
                fieldKey: job.fieldKey
              });
            });
            actions.appendChild(relayBtn);
          }
          const clearBtn = document.createElement('button');
          clearBtn.type = 'button';
          clearBtn.className = 'outline-job-mini-btn';
          clearBtn.textContent = '清除';
          clearBtn.addEventListener('click', () => {
            api.sendViewMessage('sidebar', { type: 'discardAiJob', jobKey: job.jobKey });
          });
          actions.appendChild(clearBtn);
        }
        if (actions.childElementCount > 0) card.appendChild(actions);
        outlineJobsPopover.appendChild(card);
      }
    }

    function renderOutlineJobsPill() {
      if (!outlineJobsPillBtn) return;
      if (!latestOutlineJobs.length) {
        outlineJobsPillBtn.classList.add('hidden');
        outlineJobsPillBtn.classList.remove('is-running', 'is-ready', 'is-error', 'is-awaiting', 'is-clip-ready');
        hideOutlineJobsPopover();
        return;
      }
      const clipReady = latestOutlineJobs.filter((j) => j.status === 'awaiting_paste' && j.clipboardReadyHint);
      const running = latestOutlineJobs.filter((j) => j.status === 'running');
      const queued = latestOutlineJobs.filter((j) => j.status === 'queued');
      const ready = latestOutlineJobs.filter((j) => j.status === 'ready');
      const awaiting = latestOutlineJobs.filter((j) => j.status === 'awaiting_paste');
      const errors = latestOutlineJobs.filter((j) => j.status === 'error');

      outlineJobsPillBtn.classList.remove('hidden', 'is-running', 'is-ready', 'is-error', 'is-awaiting', 'is-clip-ready');
      outlineJobsPillBtn.innerHTML = '';

      if (clipReady.length > 0) {
        outlineJobsPillBtn.classList.add('is-awaiting', 'is-clip-ready');
        outlineJobsPillBtn.textContent = clipReady.length === 1
          ? ('📥 检测到新回复 · 一键解析')
          : ('📥 检测到新回复 (' + clipReady.length + ')');
        outlineJobsPillBtn.title = '剪贴板中检测到外部 AI 新回复，点击直接解析展示';
      } else if (running.length > 0 || queued.length > 0) {
        outlineJobsPillBtn.classList.add('is-running');
        const dot = document.createElement('span');
        dot.className = 'outline-spinner-dot';
        const txt = document.createElement('span');
        const first = running[0] || queued[0];
        const shortLabel = (first.title || first.dialogLabel || 'AI').slice(0, 10);
        if (queued.length > 0) {
          txt.textContent = 'AI 整理中 (进行中 ' + running.length + ' · 排队 ' + queued.length + (ready.length > 0 ? (' · 就绪 ' + ready.length) : '') + ')';
        } else {
          txt.textContent = running.length === 1
            ? ('AI 处理中 · ' + shortLabel + ' ' + formatElapsedShort(first.startedAt))
            : ('AI 处理中 (' + running.length + ') · ' + formatElapsedShort(first.startedAt));
        }
        outlineJobsPillBtn.appendChild(dot);
        outlineJobsPillBtn.appendChild(txt);
        outlineJobsPillBtn.title = '正在后台用 ' + (first.engineLabel || 'AI') + ' 执行 ' + (first.kindLabel || 'AI 任务') + '，点击查看或停止';
      } else if (ready.length > 0) {
        outlineJobsPillBtn.classList.add('is-ready');
        outlineJobsPillBtn.textContent = ready.length === 1
          ? ('✨ 待预览 · ' + (ready[0].title || ready[0].dialogLabel || 'AI').slice(0, 10))
          : ('✨ AI 结果待预览 (' + ready.length + ')');
        outlineJobsPillBtn.title = 'AI 结果已持久保存（不会丢失），点击查看或应用';
      } else if (awaiting.length > 0) {
        outlineJobsPillBtn.classList.add('is-awaiting');
        outlineJobsPillBtn.textContent = awaiting.length === 1
          ? ('📥 等你贴回 · ' + (awaiting[0].title || '外部 AI').slice(0, 10))
          : ('📥 等待贴回 (' + awaiting.length + ')');
        outlineJobsPillBtn.title = '在外部 AI 复制回复后，点击此处一键读取剪贴板并解析';
      } else if (errors.length > 0) {
        outlineJobsPillBtn.classList.add('is-error');
        outlineJobsPillBtn.textContent = '⚠ AI 失败 (' + errors.length + ')';
        outlineJobsPillBtn.title = '点击查看失败原因、重试或转外部 AI 接力';
      }

      if (outlineJobsPopover && !outlineJobsPopover.classList.contains('hidden')) {
        renderOutlineJobsPopover();
      }
    }

    function setOutlineJobs(jobs) {
      latestOutlineJobs = Array.isArray(jobs) ? jobs : [];
      const hasRunning = latestOutlineJobs.some((j) => j.status === 'running');
      if (hasRunning && !outlineJobsTimer) {
        outlineJobsTimer = setInterval(() => {
          renderOutlineJobsPill();
        }, 1000);
      } else if (!hasRunning && outlineJobsTimer) {
        clearInterval(outlineJobsTimer);
        outlineJobsTimer = null;
      }
      renderOutlineJobsPill();
    }

    function showOutlineJobDoneCard(job) {
      if (!job || !alertStack) return;
      const card = document.createElement('div');
      const bs = job.batchSummary;
      const isBatch = Boolean(bs && (bs.total > 1 || bs.autoArchiveMode));
      const isAutoArchiveBatch = Boolean(bs && bs.autoArchiveMode);
      const isAutoArchiveSingle = Boolean(!isBatch && job.autoArchiveOnComplete);
      const hasReadyInBatch = Boolean(bs && bs.readyCount > 0);
      const archivedInBatch = bs && typeof bs.archivedCount === 'number' ? bs.archivedCount : 0;
      const isSuccessCard = isAutoArchiveBatch
        ? archivedInBatch > 0
        : (isBatch ? hasReadyInBatch : job.status === 'ready');
      card.className = 'alert-card ' + (isSuccessCard ? 'info' : 'warning');
      const msgEl = document.createElement('div');
      const label = job.title || job.dialogLabel || 'AI 任务';
      const kindText = job.kindLabel || 'AI 任务';
      if (isAutoArchiveBatch && bs) {
        const failBit = bs.errorCount > 0 ? ('，' + bs.errorCount + ' 个整理失败暂未归档，可点击顶部重试') : '';
        msgEl.textContent = archivedInBatch > 0
          ? ('📦 一键归档完成：已整理并归档 ' + archivedInBatch + ' 个对话' + failBit)
          : ('⚠️ 一键归档未完成：' + bs.errorCount + ' 个对话 Session 整理失败（暂未归档），请点击顶部状态栏重试');
      } else if (isBatch && bs) {
        const failBit = bs.errorCount > 0 ? ('，' + bs.errorCount + ' 个失败可点击顶部重试') : '';
        msgEl.textContent = hasReadyInBatch
          ? ('✨ 批量 Session 整理完成：共 ' + bs.total + ' 个对话，' + bs.readyCount + ' 个待预览' + failBit)
          : ('⚠️ 批量 Session 整理结束：' + bs.errorCount + ' 个对话失败，请点击顶部状态栏重试');
      } else if (isAutoArchiveSingle) {
        if (job.status === 'ready') {
          const secHint = job.sectionCount > 0 ? ('（' + job.sectionCount + ' 个分段）') : '';
          msgEl.textContent = '📦「' + label + '」已整理' + secHint + '并归档';
        } else {
          msgEl.textContent = '⚠️「' + label + '」Session 整理失败，暂未归档：' + (job.errorMessage || '请点击顶部重试');
        }
      } else if (job.status === 'ready') {
        const secHint = job.kind === 'outline' && job.sectionCount > 0 ? ('（' + job.sectionCount + ' 个分段）') : '';
        msgEl.textContent = '✨「' + label + '」' + kindText + '已完成' + secHint + '，结果已保留，不会丢失';
      } else {
        msgEl.textContent = '⚠️「' + label + '」' + kindText + '失败：' + (job.errorMessage || '请重试');
      }
      card.appendChild(msgEl);

      const actions = document.createElement('div');
      actions.className = 'alert-actions';
      if (!isAutoArchiveBatch && !isAutoArchiveSingle && ((isBatch && hasReadyInBatch) || (!isBatch && job.status === 'ready'))) {
        const openBtn = document.createElement('button');
        openBtn.className = 'btn-primary';
        openBtn.textContent = isBatch ? ('👀 依次预览 (' + bs.readyCount + ')') : (job.kind === 'outline' ? '👀 立即预览' : '👀 打开查看');
        openBtn.addEventListener('click', () => {
          card.remove();
          if (isBatch) api.sendViewMessage('sidebar', { type: 'openNextReadyOutline', taskId: job.taskId });
          else api.sendViewMessage('sidebar', { type: 'openAiJob', jobKey: job.jobKey });
        });
        const laterBtn = document.createElement('button');
        laterBtn.className = 'btn-secondary';
        laterBtn.textContent = '稍后再看';
        laterBtn.addEventListener('click', () => card.remove());
        actions.appendChild(openBtn);
        actions.appendChild(laterBtn);
      } else {
        const closeBtn = document.createElement('button');
        closeBtn.className = 'btn-secondary';
        closeBtn.textContent = '知道了';
        closeBtn.addEventListener('click', () => card.remove());
        actions.appendChild(closeBtn);
      }
      card.appendChild(actions);
      alertStack.appendChild(card);
      setTimeout(() => {
        if (card.isConnected) card.remove();
      }, 9000);
    }

    outlineJobsPillBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof hideAllShellPopovers === 'function') hideAllShellPopovers('outlineJobs');
      if (latestOutlineJobs.length === 1 && outlineJobsPopover?.classList.contains('hidden')) {
        const only = latestOutlineJobs[0];
        if (only.status === 'ready') {
          api.sendViewMessage('sidebar', { type: 'openAiJob', jobKey: only.jobKey });
          return;
        }
        if (only.status === 'awaiting_paste' && only.clipboardReadyHint) {
          api.sendViewMessage('sidebar', { type: 'pasteAiJobFromClipboard', jobKey: only.jobKey, manualFallback: false });
          return;
        }
      }
      if (!outlineJobsPopover) return;
      if (outlineJobsPopover.classList.contains('hidden')) {
        api.sendViewMessage('sidebar', { type: 'checkRelayClipboard' });
        renderOutlineJobsPopover();
        outlineJobsPopover.classList.remove('hidden');
      } else {
        hideOutlineJobsPopover();
      }
    });

    document.addEventListener('click', (e) => {
      if (outlineJobsPopover && !outlineJobsPopover.classList.contains('hidden')) {
        if (!outlineJobsPopover.contains(e.target) && e.target !== outlineJobsPillBtn && !outlineJobsPillBtn?.contains(e.target)) {
          hideOutlineJobsPopover();
        }
      }
    });

    outlineOptDialogTitle?.addEventListener('change', () => {
      outlineTitleTouchedByUser = true;
      renderOutlinePreviewTree();
    });
    outlineOptSections?.addEventListener('change', renderOutlinePreviewTree);
    outlineOptIndent?.addEventListener('change', renderOutlinePreviewTree);
    outlineOptTitles?.addEventListener('change', renderOutlinePreviewTree);
    outlineOptNextReady?.addEventListener('change', renderOutlinePreviewTree);
    outlineCancelBtn?.addEventListener('click', () => {
      finishOutlineModal({ action: 'defer', applySections: false, applyIndent: false, applyTitles: false, applyDialogTitle: false });
    });
    outlineApplyAllBtn?.addEventListener('click', () => {
      const applyDialogTitle = outlineTitleTouchedByUser
        ? Boolean(outlineOptDialogTitle && !outlineOptDialogTitle.disabled && outlineOptDialogTitle.checked)
        : true;
      finishOutlineModal({
        action: 'applyAll',
        applyTitles: true,
        applySections: true,
        applyIndent: true,
        applyDialogTitle
      });
    });
    outlineOkBtn?.addEventListener('click', () => {
      finishOutlineModal({
        action: 'apply',
        applySections: Boolean(outlineOptSections && !outlineOptSections.disabled && outlineOptSections.checked),
        applyIndent: Boolean(outlineOptIndent && !outlineOptIndent.disabled && outlineOptIndent.checked),
        applyTitles: Boolean(outlineOptTitles && outlineOptTitles.checked),
        applyDialogTitle: Boolean(outlineOptDialogTitle && !outlineOptDialogTitle.disabled && outlineOptDialogTitle.checked),
        openNextReady: Boolean(
          outlineOptNextWrap &&
          !outlineOptNextWrap.classList.contains('hidden') &&
          outlineOptNextReady &&
          outlineOptNextReady.checked
        )
      });
    });
    outlineRerunBtn?.addEventListener('click', () => {
      finishOutlineModal({ action: 'rerun', applySections: false, applyIndent: false, applyTitles: false });
    });
    outlineDiscardBtn?.addEventListener('click', () => {
      finishOutlineModal({ action: 'discard', applySections: false, applyIndent: false, applyTitles: false });
    });
    outlineCopyPromptBtn?.addEventListener('click', () => {
      if (currentOutlinePayload?.promptPreview) {
        api.sendViewMessage('sidebar', { type: 'copyText', text: currentOutlinePayload.promptPreview });
        showAlertCard('info', '📋 已复制整理 Prompt 到剪贴板');
      }
    });
    outlineModal?.addEventListener('click', (e) => {
      if (e.target === outlineModal) {
        finishOutlineModal({ action: 'defer', applySections: false, applyIndent: false, applyTitles: false });
      }
    });

    // Alerts / Toasts
    const alertStack = document.getElementById('alert-stack');
    function showAlertCard(level, message, buttons, reqId) {
      const card = document.createElement('div');
      card.className = 'alert-card ' + (level || 'info');
      const msgEl = document.createElement('div');
      msgEl.textContent = message;
      card.appendChild(msgEl);

      const hasButtons = Array.isArray(buttons) && buttons.length > 0;
      if (hasButtons) {
        const actions = document.createElement('div');
        actions.className = 'alert-actions';
        buttons.forEach((b, i) => {
          const btn = document.createElement('button');
          btn.className = i === 0 ? 'btn-primary' : 'btn-secondary';
          btn.textContent = b;
          btn.addEventListener('click', () => {
            card.remove();
            if (reqId) api.resolveModal(reqId, b);
          });
          actions.appendChild(btn);
        });
        card.appendChild(actions);
      }
      alertStack.appendChild(card);

      if (!hasButtons) {
        setTimeout(() => {
          card.remove();
          if (reqId) api.resolveModal(reqId, undefined);
        }, 4200);
      }
    }

    const imageLightboxEl = document.getElementById('image-lightbox');
    const lbTitleEl = document.getElementById('lb-title');
    const lbCounterEl = document.getElementById('lb-counter');
    const lbDocMetaEl = document.getElementById('lb-doc-meta');
    const lbImgControlsEl = document.getElementById('lb-img-controls');
    const lbDocControlsEl = document.getElementById('lb-doc-controls');
    const lbMdSwitchEl = document.getElementById('lb-md-switch');
    const lbMdSepEl = document.getElementById('lb-md-sep');
    const lbModeRenderedBtn = document.getElementById('lb-mode-rendered');
    const lbModeRawBtn = document.getElementById('lb-mode-raw');
    const lbCopyContentBtn = document.getElementById('lb-copy-content');
    const lbCopyPathBtn = document.getElementById('lb-copy-path');
    const lbStageEl = document.getElementById('lb-stage');
    const lbImgEl = document.getElementById('lb-img');
    const lbDocSheetEl = document.getElementById('lb-doc-sheet');
    const lbDocBannerEl = document.getElementById('lb-doc-banner');
    const lbDocScrollEl = document.getElementById('lb-doc-scroll');
    const lbDocLoadingEl = document.getElementById('lb-doc-loading');
    const lbDocEmptyEl = document.getElementById('lb-doc-empty');
    const lbDocMdEl = document.getElementById('lb-doc-md');
    const lbDocPlainEl = document.getElementById('lb-doc-plain');
    const lbErrorEl = document.getElementById('lb-error');
    const lbErrorTextEl = document.getElementById('lb-error-text');
    const lbErrorOpenExtBtn = document.getElementById('lb-error-open-ext');
    const lbZoomValEl = document.getElementById('lb-zoom-val');
    const lbPrevBtn = document.getElementById('lb-prev');
    const lbNextBtn = document.getElementById('lb-next');
    let lbItems = [];
    let lbIndex = 0;
    let lbZoom = 0; // 0 = fit to viewport, >0 = explicit scale factor
    let lbSourceViewId = 'detail';
    let lbLoadSeq = 0;
    let lbDocMode = 'rendered'; // 'rendered' | 'raw'
    let lbLoadedDoc = null;
    let lbCopyFeedbackTimer = null;
    let lbCopyPathFeedbackTimer = null;

    function lbEscHtml(str) {
      return String(str === null || str === undefined ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function lbFormatBytes(bytes) {
      const n = Number(bytes) || 0;
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10 * 1024 ? 1 : 0) + ' KB';
      return (n / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function lbFormatInlineMd(raw) {
      const codeSpans = [];
      let text = String(raw || '').replace(/\`([^\`]+)\`/g, (_m, code) => {
        const idx = codeSpans.length;
        codeSpans.push('<code class="lb-md-inline-code">' + lbEscHtml(code) + '</code>');
        return '\\u0000CODE' + idx + '\\u0000';
      });
      text = lbEscHtml(text);
      // Images: ![alt](url) -> quiet badge to avoid broken local image loads
      text = text.replace(/!\\[([^\\]]*)\\]\\(([^)]+)\\)/g, (_m, alt) => {
        const label = String(alt || '').trim() || '图片';
        return '<span class="lb-md-img-alt">🖼 ' + label + '</span>';
      });
      // Links: [label](url) -> allow only safe protocols
      text = text.replace(/\\[([^\\]]+)\\]\\(([^)]+)\\)/g, (_m, label, rawUrl) => {
        const cleanUrl = String(rawUrl || '').trim();
        if (/^(?:https?:|mailto:)/i.test(cleanUrl)) {
          return '<a href="' + cleanUrl + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
        }
        return '<code class="lb-md-inline-code">' + label + '</code>';
      });
      text = text.replace(/\\*\\*\\*([^*]+)\\*\\*\\*/g, '<strong><em>$1</em></strong>');
      text = text.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
      text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');
      text = text.replace(/(^|[^\\w*])\\*([^\\s*][^*]*?)\\*(?!\\w)/g, '$1<em>$2</em>');
      text = text.replace(/\\u0000CODE(\\d+)\\u0000/g, (_m, idx) => codeSpans[Number(idx)] || '');
      return text;
    }

    function lbParseTableCells(rowLine) {
      let s = String(rowLine || '').trim();
      if (s.startsWith('|')) s = s.slice(1);
      if (s.endsWith('|')) s = s.slice(0, -1);
      return s.split('|').map(c => c.trim());
    }

    function lbIsTableSeparator(line) {
      const s = String(line || '').trim();
      if (!s || s.indexOf('-') === -1) return false;
      const cells = lbParseTableCells(s);
      return cells.length >= 1 && cells.every(c => /^:?-{3,}:?$/.test(c));
    }

    function lbRenderMarkdown(mdText) {
      const lines = String(mdText || '').replace(/\\r\\n?/g, '\\n').split('\\n');
      const out = [];
      let i = 0;
      const total = lines.length;

      while (i < total) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed) {
          i += 1;
          continue;
        }

        // Fenced code block (backticks or tildes)
        const fenceMatch = trimmed.match(/^(\`{3,}|~{3,})(.*)$/);
        if (fenceMatch) {
          const fenceChar = fenceMatch[1].charAt(0);
          const fenceLen = fenceMatch[1].length;
          const lang = String(fenceMatch[2] || '').trim();
          const codeLines = [];
          i += 1;
          while (i < total) {
            const closeTrim = lines[i].trim();
            if (closeTrim.length >= fenceLen && closeTrim.charAt(0) === fenceChar && new RegExp('^' + fenceChar + '{' + fenceLen + ',}$').test(closeTrim)) {
              i += 1;
              break;
            }
            codeLines.push(lines[i]);
            i += 1;
          }
          const codeStr = codeLines.join('\\n');
          out.push(
            '<div class="lb-md-code-wrap">' +
              '<div class="lb-md-code-head"><span>' + lbEscHtml(lang || '代码') + '</span><button type="button" class="lb-md-code-copy" data-lb-copy-code="1">复制</button></div>' +
              '<pre><code>' + lbEscHtml(codeStr) + '</code></pre>' +
            '</div>'
          );
          continue;
        }

        // Horizontal rule
        if (/^(?:[-*_]\\s*){3,}$/.test(trimmed)) {
          out.push('<hr />');
          i += 1;
          continue;
        }

        // ATX Heading
        const hMatch = trimmed.match(/^(#{1,6})\\s+(.*)$/);
        if (hMatch) {
          const lvl = hMatch[1].length;
          const headingText = hMatch[2].replace(/\\s+#+\\s*$/, '');
          out.push('<h' + lvl + '>' + lbFormatInlineMd(headingText) + '</h' + lvl + '>');
          i += 1;
          continue;
        }

        // GFM Table
        if (line.indexOf('|') !== -1 && i + 1 < total && lbIsTableSeparator(lines[i + 1])) {
          const headers = lbParseTableCells(line);
          i += 2;
          const rows = [];
          while (i < total && lines[i].trim() && lines[i].indexOf('|') !== -1) {
            rows.push(lbParseTableCells(lines[i]));
            i += 1;
          }
          let tbl = '<div class="lb-md-table-wrap"><table><thead><tr>';
          headers.forEach(h => { tbl += '<th>' + lbFormatInlineMd(h) + '</th>'; });
          tbl += '</tr></thead><tbody>';
          rows.forEach(r => {
            tbl += '<tr>';
            const cols = Math.max(headers.length, r.length);
            for (let c = 0; c < cols; c++) {
              tbl += '<td>' + lbFormatInlineMd(r[c] || '') + '</td>';
            }
            tbl += '</tr>';
          });
          tbl += '</tbody></table></div>';
          out.push(tbl);
          continue;
        }

        // Blockquote
        if (/^>\\s?/.test(trimmed)) {
          const qLines = [];
          while (i < total && /^\\s*>\\s?/.test(lines[i])) {
            qLines.push(lines[i].replace(/^\\s*>\\s?/, ''));
            i += 1;
          }
          out.push('<blockquote><p>' + qLines.map(ql => lbFormatInlineMd(ql)).join('<br />') + '</p></blockquote>');
          continue;
        }

        // Unordered / task list
        if (/^\\s*[-*+]\\s+/.test(line)) {
          const itemsHtml = [];
          while (i < total && /^\\s*[-*+]\\s+/.test(lines[i])) {
            const content = lines[i].replace(/^\\s*[-*+]\\s+/, '');
            const taskMatch = content.match(/^\\[([ xX])\\]\\s*(.*)$/);
            if (taskMatch) {
              const done = taskMatch[1].toLowerCase() === 'x';
              itemsHtml.push(
                '<li class="lb-md-task"><span class="lb-md-check' + (done ? ' is-done' : '') + '">' + (done ? '☑' : '☐') + '</span>' + lbFormatInlineMd(taskMatch[2]) + '</li>'
              );
            } else {
              itemsHtml.push('<li>' + lbFormatInlineMd(content) + '</li>');
            }
            i += 1;
          }
          out.push('<ul>' + itemsHtml.join('') + '</ul>');
          continue;
        }

        // Ordered list
        if (/^\\s*\\d+\\.\\s+/.test(line)) {
          const itemsHtml = [];
          while (i < total && /^\\s*\\d+\\.\\s+/.test(lines[i])) {
            const content = lines[i].replace(/^\\s*\\d+\\.\\s+/, '');
            itemsHtml.push('<li>' + lbFormatInlineMd(content) + '</li>');
            i += 1;
          }
          out.push('<ol>' + itemsHtml.join('') + '</ol>');
          continue;
        }

        // Paragraph (collect consecutive plain lines)
        const pLines = [line];
        i += 1;
        while (i < total) {
          const nxt = lines[i];
          const nxtTrim = nxt.trim();
          if (
            !nxtTrim ||
            /^(\`{3,}|~{3,})/.test(nxtTrim) ||
            /^(#{1,6})\\s+/.test(nxtTrim) ||
            /^(?:[-*_]\\s*){3,}$/.test(nxtTrim) ||
            /^>\\s?/.test(nxtTrim) ||
            /^\\s*[-*+]\\s+/.test(nxt) ||
            /^\\s*\\d+\\.\\s+/.test(nxt) ||
            (nxt.indexOf('|') !== -1 && i + 1 < total && lbIsTableSeparator(lines[i + 1]))
          ) {
            break;
          }
          pLines.push(nxt);
          i += 1;
        }
        out.push('<p>' + pLines.map(pl => lbFormatInlineMd(pl)).join('<br />') + '</p>');
      }
      return out.join('');
    }

    function isCurrentLightboxDoc() {
      const cur = lbItems[lbIndex];
      return Boolean(cur && cur.kind === 'text');
    }

    function applyLightboxZoom() {
      if (!lbImgEl || !lbZoomValEl) return;
      if (!lbZoom || lbZoom <= 0) {
        lbImgEl.classList.remove('is-zoomed');
        lbImgEl.style.width = '';
        lbZoomValEl.textContent = '适应';
      } else {
        lbImgEl.classList.add('is-zoomed');
        const baseW = lbImgEl.naturalWidth || lbImgEl.clientWidth || 800;
        lbImgEl.style.width = Math.max(40, Math.round(baseW * lbZoom)) + 'px';
        lbZoomValEl.textContent = Math.round(lbZoom * 100) + '%';
      }
    }

    function stepLightboxZoom(delta) {
      if (isCurrentLightboxDoc()) return;
      if (lbZoom === 0) {
        lbZoom = delta > 0 ? 1.25 : 0.75;
      } else {
        lbZoom = Math.min(4, Math.max(0.25, Math.round((lbZoom + delta) * 100) / 100));
      }
      applyLightboxZoom();
    }

    function updateDocModeSwitchUi(isMarkdown) {
      if (!lbMdSwitchEl) return;
      lbMdSwitchEl.classList.toggle('hidden', !isMarkdown);
      if (lbMdSepEl) lbMdSepEl.classList.toggle('hidden', !isMarkdown);
      if (lbModeRenderedBtn) {
        const isRend = lbDocMode === 'rendered';
        lbModeRenderedBtn.classList.toggle('is-active', isRend);
        lbModeRenderedBtn.setAttribute('aria-selected', isRend ? 'true' : 'false');
      }
      if (lbModeRawBtn) {
        const isRaw = lbDocMode === 'raw';
        lbModeRawBtn.classList.toggle('is-active', isRaw);
        lbModeRawBtn.setAttribute('aria-selected', isRaw ? 'true' : 'false');
      }
    }

    function renderLoadedDocBody() {
      if (!lbLoadedDoc || !lbLoadedDoc.ok) return;
      const doc = lbLoadedDoc;
      if (lbDocLoadingEl) lbDocLoadingEl.classList.add('hidden');
      if (lbDocBannerEl) {
        if (doc.truncated) {
          lbDocBannerEl.textContent = '文件较大（共 ' + lbFormatBytes(doc.totalBytes) + '），当前展示前 ' + lbFormatBytes(doc.shownBytes) + ' · 点右上「系统打开」可查看完整文件';
          lbDocBannerEl.classList.remove('hidden');
        } else {
          lbDocBannerEl.classList.add('hidden');
          lbDocBannerEl.textContent = '';
        }
      }
      if (doc.empty) {
        if (lbDocEmptyEl) lbDocEmptyEl.classList.remove('hidden');
        if (lbDocMdEl) { lbDocMdEl.classList.add('hidden'); lbDocMdEl.innerHTML = ''; }
        if (lbDocPlainEl) { lbDocPlainEl.classList.add('hidden'); lbDocPlainEl.textContent = ''; }
        return;
      }
      if (lbDocEmptyEl) lbDocEmptyEl.classList.add('hidden');
      if (doc.isMarkdown && lbDocMode === 'rendered') {
        if (lbDocPlainEl) lbDocPlainEl.classList.add('hidden');
        if (lbDocMdEl) {
          lbDocMdEl.innerHTML = lbRenderMarkdown(doc.content);
          lbDocMdEl.classList.remove('hidden');
        }
      } else {
        if (lbDocMdEl) lbDocMdEl.classList.add('hidden');
        if (lbDocPlainEl) {
          lbDocPlainEl.textContent = doc.content;
          lbDocPlainEl.classList.remove('hidden');
        }
      }
      if (lbDocScrollEl) lbDocScrollEl.scrollTop = 0;
    }

    async function loadLightboxTextItem(cur, seq) {
      lbLoadedDoc = null;
      if (lbCopyContentBtn) lbCopyContentBtn.disabled = true;
      if (lbDocMetaEl) { lbDocMetaEl.classList.add('hidden'); lbDocMetaEl.textContent = ''; }
      if (lbDocBannerEl) { lbDocBannerEl.classList.add('hidden'); lbDocBannerEl.textContent = ''; }
      if (lbDocEmptyEl) lbDocEmptyEl.classList.add('hidden');
      if (lbDocMdEl) { lbDocMdEl.classList.add('hidden'); lbDocMdEl.innerHTML = ''; }
      if (lbDocPlainEl) { lbDocPlainEl.classList.add('hidden'); lbDocPlainEl.textContent = ''; }
      if (lbDocLoadingEl) lbDocLoadingEl.classList.remove('hidden');
      if (lbDocSheetEl) lbDocSheetEl.classList.remove('hidden');

      let res = null;
      try {
        if (api && typeof api.readTextFilePreview === 'function') {
          res = await api.readTextFilePreview(cur.filePath || '');
        }
      } catch (err) {
        res = { ok: false, message: '读取文档时发生异常', canOpenExternal: true };
      }
      if (seq !== lbLoadSeq || imageLightboxEl.classList.contains('hidden')) return;

      if (!res || !res.ok) {
        if (lbDocSheetEl) lbDocSheetEl.classList.add('hidden');
        if (lbDocControlsEl) lbDocControlsEl.classList.add('hidden');
        if (lbErrorTextEl) lbErrorTextEl.textContent = (res && res.message) || '当前文档无法直接在软件内预览';
        if (lbErrorOpenExtBtn) lbErrorOpenExtBtn.classList.toggle('hidden', res && res.canOpenExternal === false);
        lbErrorEl.classList.remove('hidden');
        return;
      }

      lbLoadedDoc = res;
      if (lbCopyContentBtn) lbCopyContentBtn.disabled = Boolean(res.empty);
      if (lbDocMetaEl) {
        const metaParts = [];
        if (res.lineCount > 0) metaParts.push(res.lineCount + ' 行');
        metaParts.push(lbFormatBytes(res.totalBytes));
        lbDocMetaEl.textContent = metaParts.join(' · ');
        lbDocMetaEl.classList.remove('hidden');
      }
      lbDocMode = res.isMarkdown ? 'rendered' : 'raw';
      updateDocModeSwitchUi(Boolean(res.isMarkdown));
      renderLoadedDocBody();
    }

    function renderLightboxFrame() {
      if (!lbItems.length) return;
      const cur = lbItems[lbIndex] || lbItems[0];
      const seq = ++lbLoadSeq;
      const isDoc = cur.kind === 'text';
      lbZoom = 0;
      lbLoadedDoc = null;
      if (lbCopyFeedbackTimer) {
        clearTimeout(lbCopyFeedbackTimer);
        lbCopyFeedbackTimer = null;
      }
      if (lbCopyPathFeedbackTimer) {
        clearTimeout(lbCopyPathFeedbackTimer);
        lbCopyPathFeedbackTimer = null;
      }
      if (lbCopyContentBtn) lbCopyContentBtn.textContent = '复制全文';
      if (lbCopyPathBtn) lbCopyPathBtn.textContent = '复制路径';

      lbErrorEl.classList.add('hidden');
      if (lbErrorOpenExtBtn) lbErrorOpenExtBtn.classList.remove('hidden');
      lbTitleEl.textContent = cur.name || cur.filePath || (isDoc ? '文档预览' : '图片预览');
      lbTitleEl.title = cur.filePath || cur.name || '';
      imageLightboxEl.setAttribute('data-mode', isDoc ? 'text' : 'image');
      if (lbStageEl) lbStageEl.classList.toggle('is-doc-mode', isDoc);

      if (lbItems.length > 1) {
        lbCounterEl.textContent = (lbIndex + 1) + ' / ' + lbItems.length;
        lbCounterEl.classList.remove('hidden');
        lbPrevBtn.classList.remove('hidden');
        lbNextBtn.classList.remove('hidden');
      } else {
        lbCounterEl.classList.add('hidden');
        lbPrevBtn.classList.add('hidden');
        lbNextBtn.classList.add('hidden');
      }

      if (isDoc) {
        lbImgEl.classList.add('hidden');
        lbImgEl.src = '';
        if (lbImgControlsEl) lbImgControlsEl.classList.add('hidden');
        if (lbDocControlsEl) lbDocControlsEl.classList.remove('hidden');
        lbDocMode = cur.isMarkdown ? 'rendered' : 'raw';
        updateDocModeSwitchUi(Boolean(cur.isMarkdown));
        void loadLightboxTextItem(cur, seq);
      } else {
        if (lbDocSheetEl) lbDocSheetEl.classList.add('hidden');
        if (lbDocMetaEl) { lbDocMetaEl.classList.add('hidden'); lbDocMetaEl.textContent = ''; }
        if (lbDocControlsEl) lbDocControlsEl.classList.add('hidden');
        if (lbImgControlsEl) lbImgControlsEl.classList.remove('hidden');
        lbImgEl.classList.remove('hidden');
        lbImgEl.src = cur.src || '';
        lbImgEl.alt = cur.name || '图片预览';
        applyLightboxZoom();
      }
    }

    function openImageLightbox(items, index, sourceViewId) {
      const list = Array.isArray(items)
        ? items.filter(it => it && ((it.kind === 'text' && it.filePath) || it.src))
        : [];
      if (!list.length) return;
      lbItems = list.map(it => Object.assign({ kind: it.kind === 'text' ? 'text' : 'image' }, it));
      lbIndex = Math.max(0, Math.min(Number(index) || 0, lbItems.length - 1));
      lbSourceViewId = sourceViewId || 'detail';
      renderLightboxFrame();
      document.body.classList.add('is-lightbox-open');
      imageLightboxEl.classList.remove('hidden');
      imageLightboxEl.focus();
    }

    function closeImageLightbox() {
      lbLoadSeq += 1;
      document.body.classList.remove('is-lightbox-open');
      imageLightboxEl.classList.add('hidden');
      if (lbCopyFeedbackTimer) {
        clearTimeout(lbCopyFeedbackTimer);
        lbCopyFeedbackTimer = null;
      }
      if (lbCopyPathFeedbackTimer) {
        clearTimeout(lbCopyPathFeedbackTimer);
        lbCopyPathFeedbackTimer = null;
      }
      if (lbCopyContentBtn) lbCopyContentBtn.textContent = '复制全文';
      if (lbCopyPathBtn) lbCopyPathBtn.textContent = '复制路径';
      lbImgEl.src = '';
      if (lbDocMdEl) lbDocMdEl.innerHTML = '';
      if (lbDocPlainEl) lbDocPlainEl.textContent = '';
      if (lbDocSheetEl) lbDocSheetEl.classList.add('hidden');
      lbItems = [];
      lbLoadedDoc = null;
      lbZoom = 0;
    }

    function stepLightboxItem(delta) {
      if (lbItems.length <= 1) return;
      lbIndex = (lbIndex + delta + lbItems.length) % lbItems.length;
      renderLightboxFrame();
    }

    lbImgEl.addEventListener('error', () => {
      if (!lbImgEl.getAttribute('src') || isCurrentLightboxDoc()) return;
      lbImgEl.classList.add('hidden');
      if (lbErrorTextEl) lbErrorTextEl.textContent = '当前图片格式无法直接在内嵌视图预览';
      if (lbErrorOpenExtBtn) lbErrorOpenExtBtn.classList.remove('hidden');
      lbErrorEl.classList.remove('hidden');
    });
    lbImgEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isCurrentLightboxDoc()) return;
      if (lbZoom === 0) {
        const natW = lbImgEl.naturalWidth || 0;
        const renW = lbImgEl.clientWidth || 0;
        lbZoom = (natW > renW * 1.15) ? 1 : 1.5;
      } else {
        lbZoom = 0;
      }
      applyLightboxZoom();
    });
    lbDocSheetEl?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const copyCodeBtn = e.target && e.target.closest ? e.target.closest('[data-lb-copy-code]') : null;
      if (!copyCodeBtn) return;
      const wrap = copyCodeBtn.closest('.lb-md-code-wrap');
      const codeEl = wrap ? wrap.querySelector('pre code') : null;
      const codeText = codeEl ? (codeEl.textContent || '') : '';
      if (codeText) {
        await api.copyText(codeText);
        copyCodeBtn.textContent = '已复制';
        setTimeout(() => {
          if (copyCodeBtn.isConnected) copyCodeBtn.textContent = '复制';
        }, 1400);
      }
    });
    lbStageEl.addEventListener('click', (e) => {
      if (e.target === lbStageEl) closeImageLightbox();
    });
    lbStageEl.addEventListener('wheel', (e) => {
      if (imageLightboxEl.classList.contains('hidden')) return;
      if (isCurrentLightboxDoc()) return;
      e.preventDefault();
      stepLightboxZoom(e.deltaY < 0 ? 0.15 : -0.15);
    }, { passive: false });
    document.getElementById('lb-close')?.addEventListener('click', closeImageLightbox);
    document.getElementById('lb-prev')?.addEventListener('click', (e) => { e.stopPropagation(); stepLightboxItem(-1); });
    document.getElementById('lb-next')?.addEventListener('click', (e) => { e.stopPropagation(); stepLightboxItem(1); });
    document.getElementById('lb-zoom-in')?.addEventListener('click', (e) => { e.stopPropagation(); stepLightboxZoom(0.25); });
    document.getElementById('lb-zoom-out')?.addEventListener('click', (e) => { e.stopPropagation(); stepLightboxZoom(-0.25); });
    document.getElementById('lb-zoom-reset')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isCurrentLightboxDoc()) return;
      lbZoom = lbZoom === 0 ? 1 : 0;
      applyLightboxZoom();
    });
    lbModeRenderedBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!lbLoadedDoc || !lbLoadedDoc.ok || !lbLoadedDoc.isMarkdown) return;
      lbDocMode = 'rendered';
      updateDocModeSwitchUi(true);
      renderLoadedDocBody();
    });
    lbModeRawBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!lbLoadedDoc || !lbLoadedDoc.ok || !lbLoadedDoc.isMarkdown) return;
      lbDocMode = 'raw';
      updateDocModeSwitchUi(true);
      renderLoadedDocBody();
    });
    lbCopyContentBtn?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!lbLoadedDoc || !lbLoadedDoc.ok || lbLoadedDoc.empty) return;
      await api.copyText(lbLoadedDoc.content || '');
      lbCopyContentBtn.textContent = '已复制';
      if (lbCopyFeedbackTimer) clearTimeout(lbCopyFeedbackTimer);
      lbCopyFeedbackTimer = setTimeout(() => {
        if (lbCopyContentBtn) lbCopyContentBtn.textContent = '复制全文';
        lbCopyFeedbackTimer = null;
      }, 1500);
      showAlertCard('info', lbLoadedDoc.truncated ? '已复制当前预览内容（前 ' + lbFormatBytes(lbLoadedDoc.shownBytes) + '）' : '已复制文档全文', []);
    });
    lbCopyPathBtn?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const cur = lbItems[lbIndex];
      const copyTarget = cur && (cur.terminalPath || cur.filePath);
      if (copyTarget) {
        await api.copyText(copyTarget);
        lbCopyPathBtn.textContent = '已复制';
        if (lbCopyPathFeedbackTimer) clearTimeout(lbCopyPathFeedbackTimer);
        lbCopyPathFeedbackTimer = setTimeout(() => {
          if (lbCopyPathBtn) lbCopyPathBtn.textContent = '复制路径';
          lbCopyPathFeedbackTimer = null;
        }, 1500);
        showAlertCard('info', (cur && cur.kind === 'text' ? '已复制文件路径：' : '已复制图片路径：') + copyTarget, []);
      }
    });
    const openCurrentLightboxExternally = () => {
      const cur = lbItems[lbIndex];
      if (cur && cur.filePath) {
        api.sendViewMessage(lbSourceViewId || 'detail', { type: 'openAttachment', filePath: cur.filePath });
      }
    };
    document.getElementById('lb-open-external')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openCurrentLightboxExternally();
    });
    lbErrorOpenExtBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      openCurrentLightboxExternally();
    });
    imageLightboxEl.addEventListener('keydown', (e) => {
      if (imageLightboxEl.classList.contains('hidden')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeImageLightbox();
      } else if (e.key === 'ArrowLeft') {
        if (lbItems.length > 1) {
          e.preventDefault();
          stepLightboxItem(-1);
        }
      } else if (e.key === 'ArrowRight') {
        if (lbItems.length > 1) {
          e.preventDefault();
          stepLightboxItem(1);
        }
      } else if (!isCurrentLightboxDoc() && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        stepLightboxZoom(0.25);
      } else if (!isCurrentLightboxDoc() && e.key === '-') {
        e.preventDefault();
        stepLightboxZoom(-0.25);
      } else if (!isCurrentLightboxDoc() && e.key === '0') {
        e.preventDefault();
        lbZoom = 0;
        applyLightboxZoom();
      }
    });`;
