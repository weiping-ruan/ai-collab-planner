export const DETAIL_EDITOR_ADVICE_JS = /* js */ `    function resolveAdviceIncludeContextClient(task, node) {
      if (!node) return true;
      if (Object.prototype.hasOwnProperty.call(adviceIncludeContextByNodeId, node.id)) {
        return Boolean(adviceIncludeContextByNodeId[node.id]);
      }
      const dlg = task && Array.isArray(task.dialogs) ? task.dialogs.find(d => d && d.id === node.dialogId) : null;
      return Boolean(dlg && dlg.kind !== 'topic');
    }

    function resolveAdvisorToolKeyClient(rawTool) {
      const s = String(rawTool || '').trim().toLowerCase();
      if (!s || s === 'auto') return '';
      if (s.includes('claude')) return 'claude';
      if (s.includes('antigravity') || s === 'agy' || s.includes('agy') || s.includes('gemini')) return 'antigravity';
      if (s.includes('codex') || s.includes('openai')) return 'codex';
      if (s.includes('cursor')) return 'cursor';
      return '';
    }

    function buildAdviceCacheKeyClient(task, node, promptDraft) {
      if (!node) return '';
      const incCtx = resolveAdviceIncludeContextClient(task, node) ? '1' : '0';
      return 'antigravity::' + incCtx + '::' + String(promptDraft || '').trim();
    }

    function requestPromptAdvice(task, node, adviseMode = 'local', forceRefresh = false, silentInPlace = false, cliOpts = null) {
      if (!task || !node || !isDraftNodeClient(task, node)) return;
      const draftTa = document.getElementById('doc-prompt-textarea');
      const promptDraft = draftTa ? String(draftTa.value || '') : String(node.promptText || '');
      const isPreviewOnly = Boolean(cliOpts && cliOpts.previewPromptOnly);
      const isExternalReply = Boolean(cliOpts && cliOpts.externalRawOutput);
      if (adviseMode === 'cli' && !isPreviewOnly && !isExternalReply && promptDraft.trim().length < 8) {
        showToast('请先在左边写清几句想法（至少 8 个字），再让 AI 逐句把关');
        return;
      }
      const includeDialogContext = resolveAdviceIncludeContextClient(task, node);
      const cacheKey = buildAdviceCacheKeyClient(task, node, promptDraft);
      const chosenEngine = 'claude';

      if (isPreviewOnly) {
        vscode.postMessage({
          type: 'analyzeNodePromptAdvice',
          taskId: task.id,
          nodeId: node.id,
          promptDraft,
          targetAiTool: 'Antigravity',
          includeDialogContext,
          previewPromptOnly: true,
          engine: chosenEngine
        });
        return;
      }

      const runId = 'advice:' + node.id + ':' + Date.now();
      if (adviseMode === 'cli' && !isExternalReply) {
        adviceManualReviewRequestedByNodeId[node.id] = true;
        adviceReviewedCacheKeyByNodeId[node.id] = cacheKey;
        adviceTabByNodeId[node.id] = 'ai';
        adviceStreamByNodeId[node.id] = '';
        adviceRunIdByNodeId[node.id] = runId;
        delete aiAdviceErrorByNodeId[node.id];
      }

      adviceExpanded = true;
      if (!isExternalReply && !forceRefresh && adviceByNodeId[node.id] && adviceCacheKeyByNodeId[node.id] === cacheKey && !adviceCliPending) {
        if (silentInPlace && document.getElementById('doc-advice-panel')) refreshAdvicePanelInPlace(task, node);
        else render();
        return;
      }

      adviceCacheKeyByNodeId[node.id] = cacheKey;
      adviceLoading = silentInPlace ? false : !isExternalReply;
      adviceCliPending = adviseMode === 'cli' && !isExternalReply;
      adviceNoticeText = '';
      if (!silentInPlace || !document.getElementById('doc-advice-panel')) {
        render();
      }
      vscode.postMessage({
        type: 'analyzeNodePromptAdvice',
        taskId: task.id,
        nodeId: node.id,
        promptDraft,
        targetAiTool: 'Antigravity',
        includeDialogContext,
        adviseMode,
        forceCli: adviseMode === 'cli',
        engine: chosenEngine,
        runId,
        ...(cliOpts && cliOpts.customPrompt ? { customPrompt: cliOpts.customPrompt } : {}),
        ...(cliOpts && cliOpts.resumeSessionId ? { resumeSessionId: cliOpts.resumeSessionId } : {}),
        ...(cliOpts && cliOpts.followUpNote ? { followUpNote: cliOpts.followUpNote } : {}),
        ...(cliOpts && cliOpts.externalRawOutput ? { externalRawOutput: cliOpts.externalRawOutput } : {})
      });
    }

    function schedulePromptAdviceLocalRefresh(task, node, valueStr) {
      if (!adviceExpanded || !task || !node || !isDraftNodeClient(task, node)) return;
      const nowShort = String(valueStr || '').trim().length < 8;
      if (nowShort) {
        delete adviceManualReviewRequestedByNodeId[node.id];
        delete adviceReviewedCacheKeyByNodeId[node.id];
        delete aiAdviceByNodeId[node.id];
        delete aiAdviceErrorByNodeId[node.id];
        adviceTabByNodeId[node.id] = 'local';
      }
      clearTimeout(adviceDraftRefreshTimer);
      adviceDraftRefreshTimer = setTimeout(() => {
        adviceDraftRefreshTimer = null;
        const curTask = getActiveTask();
        const curHit = curTask && selectedNodeId ? findNodeAndParent(curTask.nodes, selectedNodeId) : null;
        if (curTask && curHit && adviceExpanded) {
          refreshAdvicePanelInPlace(curTask, curHit.node);
          requestPromptAdvice(curTask, curHit.node, 'local', true, true);
        }
      }, 320);
    }

    function scrollTextareaRangeIntoView(ta, startIdx, endIdx) {
      if (!ta) return;
      try {
        ta.focus();
        ta.setSelectionRange(startIdx, endIdx);
        const beforeText = String(ta.value || '').slice(0, startIdx);
        const totalLines = Math.max(1, String(ta.value || '').split('\\n').length);
        const targetLine = beforeText.split('\\n').length;
        const approxRatio = Math.max(0, Math.min(1, (targetLine - 1) / totalLines));
        const taRect = ta.getBoundingClientRect();
        const scrollWrap = ta.closest('.doc-workspace-main');
        if (scrollWrap && scrollWrap.scrollHeight > scrollWrap.clientHeight + 20) {
          const targetY = ta.offsetTop + Math.round(ta.scrollHeight * approxRatio) - Math.round(scrollWrap.clientHeight * 0.35);
          scrollWrap.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
        } else if (taRect) {
          const absTop = window.scrollY + taRect.top + Math.round(ta.scrollHeight * approxRatio) - Math.round(window.innerHeight * 0.32);
          window.scrollTo({ top: Math.max(0, absTop), behavior: 'smooth' });
        }
      } catch (_) {}
    }

    function extractCmdBareClient(raw) {
      const s = String(raw || '').trim();
      const m = /^\\[\\/?([a-zA-Z][a-zA-Z0-9_-]{0,40})\\]\\(slashCommand;[^)]+\\)$/i.exec(s);
      if (m) return m[1];
      return s.replace(/^\\/+/, '').trim();
    }

    function isAgyChipString(raw) {
      return /^\\[\\/?[a-zA-Z0-9_-]+\\]\\(slashCommand;[^)]+\\)$/.test(String(raw || '').trim());
    }

    function hasPromptCommandToken(promptStr, insertOrCmd, requireChip = false) {
      const target = String(insertOrCmd || '').trim();
      if (!target) return false;
      if (promptStr.includes(target)) return true;
      if (requireChip && isAgyChipString(target)) {
        return false;
      }
      const bare = extractCmdBareClient(target);
      if (!bare) return false;
      const escaped = bare.replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
      return new RegExp('(?:^|[\\\\s(\\\\[])\\\\/' + escaped + '(?:\\\\b|$)', 'im').test(promptStr);
    }

    function resolveQuickStarredItemsClient(task, targetKind, shelvedSet, quickKeysSet) {
      if (!quickKeysSet || quickKeysSet.size === 0) return [];
      const groups = getActionableCatalogGroups(task);
      const out = [];
      const seen = new Set();
      for (const grp of groups) {
        const merged = [...(grp.projectItems || []), ...(grp.globalItems || [])];
        for (const item of merged) {
          if (!item || !item.key || seen.has(item.key)) continue;
          if (!quickKeysSet.has(item.key) || shelvedSet.has(item.key)) continue;
          const itemToolKey = resolveAdvisorToolKeyClient(item.tool || grp.tool);
          if (targetKind !== 'generic' && itemToolKey && itemToolKey !== targetKind) continue;
          const isClientDisabled = item.status === 'shelved' && item.shelvedReason !== '仅本主题已忽略（原工具照常生效）';
          if (isClientDisabled) continue;
          seen.add(item.key);
          const rawName = String(item.name || item.key || '').replace(/\\s*\\((?:内置|插件)\\)\\s*$/i, '').trim();
          const rawTok = String(item.slashCommand || item.trigger || rawName || '').trim();
          const bare = extractCmdBareClient(rawTok.replace(/\\s*\\((?:内置|插件)\\)\\s*$/i, '').trim());
          const isSkill = item.kind !== 'command' && item.category !== 'workflow' && item.category !== 'command';
          const slashCommand = bare ? ('/' + bare) : '';
          const insertText = bare
            ? (targetKind === 'antigravity'
                ? (isSkill ? '[' + bare + '](slashCommand;' + bare + ')' : '[/' + bare + '](slashCommand;' + bare + ')') + ' '
                : '/' + bare + ' ')
            : '';
          out.push({
            key: item.key,
            skillName: rawName || bare || item.key,
            tool: item.tool,
            toolLabel: item.toolLabel || grp.toolLabel || item.tool,
            scope: item.scope || 'project',
            kind: isSkill ? 'skill' : 'command',
            status: 'active',
            skillDescription: item.description || item.summary || '',
            slashCommand,
            insertText,
            filePath: item.filePath
          });
        }
      }
      return out;
    }

    function linkModuleToNodeClient(task, node, moduleId) {
      if (!task || !node) return null;
      const mod = (Array.isArray(task.activeModules) ? task.activeModules : []).find(m => m && m.id === moduleId);
      if (!mod) return null;
      const prevIds = getNodeActiveModuleIdsClient(node);
      const alreadyLinked = prevIds.includes(mod.id);
      if (!alreadyLinked) {
        setNodeActiveModuleIdsClient(node, prevIds.concat([mod.id]));
        if (prevIds.length === 0) {
          delete node.excludedModulePaths;
          delete node.excludeModuleContextNote;
          delete node.excludedModuleNoteIds;
        } else if (Array.isArray(node.excludedModuleNoteIds)) {
          const nextExcl = node.excludedModuleNoteIds.filter(id => id !== mod.id);
          if (nextExcl.length > 0) node.excludedModuleNoteIds = nextExcl;
          else delete node.excludedModuleNoteIds;
        }
        const nowIso = new Date().toISOString();
        mod.useCount = (typeof mod.useCount === 'number' && mod.useCount > 0 ? Math.floor(mod.useCount) : 0) + 1;
        mod.lastUsedAt = nowIso;
        mod.updatedAt = nowIso;
        task.lastUsedModuleId = mod.id;
        node.updatedAt = Date.now();
      }
      return mod;
    }

    function unlinkModuleFromNodeClient(task, node, moduleId) {
      if (!task || !node) return null;
      const targetId = String(moduleId || '').trim();
      if (!targetId) return null;
      const prevIds = getNodeActiveModuleIdsClient(node);
      if (!prevIds.includes(targetId)) return null;
      const mod = (Array.isArray(task.activeModules) ? task.activeModules : []).find(m => m && m.id === targetId) || null;
      const wasFirst = prevIds[0] === targetId;
      const nextIds = prevIds.filter(id => id !== targetId);
      setNodeActiveModuleIdsClient(node, nextIds);
      if (nextIds.length > 0) {
        if (wasFirst && node.excludeModuleContextNote === true) {
          delete node.excludeModuleContextNote;
        }
        if (Array.isArray(node.excludedModuleNoteIds)) {
          const nextExcl = node.excludedModuleNoteIds.filter(id => id !== targetId && nextIds.includes(id));
          if (nextExcl.length > 0) {
            if (nextIds.length === 1 && nextExcl[0] === nextIds[0]) {
              node.excludeModuleContextNote = true;
              delete node.excludedModuleNoteIds;
            } else {
              node.excludedModuleNoteIds = nextExcl;
            }
          } else {
            delete node.excludedModuleNoteIds;
          }
        }
      }
      node.updatedAt = Date.now();
      return mod;
    }

    function formatRecentFileTimeLabel(ms) {
      const t = typeof ms === 'number' ? ms : 0;
      if (!t) return '';
      const diff = Math.max(0, Date.now() - t);
      const mins = Math.floor(diff / 60000);
      if (mins <= 0) return '刚刚';
      return mins + ' 分钟前';
    }

    function requestRecentFilesScanIfNeeded(task, force) {
      if (!task || !task.recentFilesEnabled) return;
      const dir = String(task.recentFilesDir || '~/Downloads');
      const entry = recentFilesByTaskId[task.id];
      const now = Date.now();
      if (!force && entry && (entry.loading || (entry.dir === dir && now - (entry.scannedAt || 0) < 5000))) return;
      recentFilesByTaskId[task.id] = Object.assign({}, entry || {}, {
        dir,
        loading: true,
        error: '',
        files: (entry && entry.dir === dir && Array.isArray(entry.files)) ? entry.files : []
      });
      vscode.postMessage({ type: 'scanRecentFiles', taskId: task.id, recentFilesDir: dir });
    }

    function maybeRequestModuleHealthForDetail(task) {
      if (!task) return;
      const mods = Array.isArray(task.activeModules) ? task.activeModules : [];
      if (mods.length === 0) return;
      const sig = JSON.stringify({
        t: task.id,
        m: mods.map(m => ({ id: m && m.id, s: m && m.status, p: m && m.paths })),
        p: task.projectPath || '',
        l: task.projectLinks || [],
        sa: task.modulesLastSyncedAt || '',
        sc: task.modulesLastSyncedCommit || ''
      });
      const lastAt = moduleHealthRequestedAtByTaskId[task.id] || 0;
      if (moduleHealthRequestKeyByTaskId[task.id] === sig && Date.now() - lastAt < 10000) return;
      moduleHealthRequestKeyByTaskId[task.id] = sig;
      moduleHealthRequestedAtByTaskId[task.id] = Date.now();
      vscode.postMessage({ type: 'checkTaskModulesHealth', taskId: task.id, forDetail: true });
    }

    function buildModuleSuggestRowHtml(task, node, text) {
      if (!task || !node) return '';
      const attachedSet = new Set(getNodeActiveModuleIdsClient(node));
      const promptVal = text !== undefined ? String(text || '') : String(node.promptText || '');
      const curText = String((node.title || '') + '\\n' + promptVal).trim();
      const activeModules = (Array.isArray(task.activeModules) ? task.activeModules : [])
        .filter(m => m && m.id && !attachedSet.has(m.id));
      if (curText) {
        const picked = pickSuggestedModuleClient(activeModules, curText);
        if (picked && picked.module) {
          return '<div class="ctx-suggest-row">' +
            '<span class="ctx-suggest-text">疑似『' + escapeHtml(picked.module.name) + '』</span>' +
            '<button type="button" class="ctx-link-btn" data-action="advice-attach-module" data-module-id="' + escapeHtml(picked.module.id) + '">一键挂上</button>' +
            '</div>';
        }
      }
      if (attachedSet.size === 0 && !curText && task.lastUsedModuleId) {
        const lastMod = activeModules.find(
          m => m && m.id === task.lastUsedModuleId && m.status !== 'archived' && !isModuleStaleClient(m)
        );
        if (lastMod) {
          return '<div class="ctx-suggest-row">' +
            '<span class="ctx-suggest-text">继续用『' + escapeHtml(lastMod.name) + '』？</span>' +
            '<button type="button" class="ctx-link-btn" data-action="advice-attach-module" data-module-id="' + escapeHtml(lastMod.id) + '">沿用</button>' +
            '</div>';
        }
      }
      return '';
    }

    function buildRecentFilesSectionHtml(task, node) {
      if (!task || !task.recentFilesEnabled) return '';
      const open = Boolean(adviceRecentFilesOpen);
      const entry = recentFilesByTaskId[task.id] || null;
      if (open) requestRecentFilesScanIfNeeded(task, false);
      let body = '';
      if (open) {
        if (!entry || entry.loading) {
          body = '<div class="ctx-recent-empty">正在查看最近 15 分钟的文件…</div>';
        } else if (entry.error) {
          body = '<div class="ctx-recent-empty is-error">没能读取文件夹：' + escapeHtml(entry.error) + '（可在主题设置里重新选择）</div>';
        } else if (!Array.isArray(entry.files) || entry.files.length === 0) {
          body = '<div class="ctx-recent-empty">最近 15 分钟没有新文件</div>';
        } else {
          const atts = getNodeAttachmentsByScope(node, 'prompt');
          const attPaths = new Set(atts.map(a => String(a && a.path || '').trim()).filter(Boolean));
          body = '<div class="ctx-recent-list">' + entry.files.map(f => {
            const fPath = String(f && f.path || '').trim();
            const checked = attPaths.has(fPath);
            return '<button type="button" class="ctx-recent-item ' + (checked ? 'is-checked' : '') + '" data-action="toggle-recent-file" data-att-path="' + escapeHtml(fPath) + '" data-att-name="' + escapeHtml(f.name || '') + '" title="' + escapeHtml(fPath) + '">' +
              '<span class="ctx-recent-check">' + (checked ? '☑' : '☐') + '</span>' +
              '<span class="ctx-recent-name">' + escapeHtml(f.name || '') + '</span>' +
              '<span class="ctx-recent-time">' + escapeHtml(formatRecentFileTimeLabel(f.mtimeMs)) + '</span>' +
              '</button>';
          }).join('') + '</div>';
        }
      }
      return '<div class="ctx-recent">' +
        '<button type="button" class="ctx-recent-toggle" data-action="toggle-recent-files" title="最近 15 分钟修改的文件（最多 3 个）">' + (open ? '▾' : '▸') + ' 最近本地文件</button>' +
        body +
        '</div>';
    }

    function buildContextReadyHtml(task, node) {
      if (!task || !node) return '';
      const now = Date.now();
      const curText = String((node.title || '') + '\\n' + (node.promptText || ''));
      const nonArchivedModules = (Array.isArray(task.activeModules) ? task.activeModules : [])
        .filter(m => m && m.id && m.status !== 'archived');
      const recentModules = sortActiveModulesForTextClient(
        nonArchivedModules.filter(m => !isModuleStaleClient(m, now)),
        curText,
        now
      );
      const staleModules = nonArchivedModules
        .filter(m => isModuleStaleClient(m, now))
        .sort((a, b) => getModuleLastUsedMsClient(b) - getModuleLastUsedMsClient(a));
      const orderedModules = recentModules.concat(staleModules);
      const linkedMods = getLinkedModulesClient(task, node);
      const attachedSet = new Set(linkedMods.map(m => m.id));
      const availableOptions = orderedModules.filter(m => !attachedSet.has(m.id));
      const placeholderLabel = linkedMods.length > 0 ? '＋ 再挂一个模块' : '不关联';
      const optItems = ['<option value="">' + placeholderLabel + '</option>'];
      availableOptions.forEach(m => {
        const suffix = m.status === 'archived' ? '（已归档）' : (isModuleStaleClient(m, now) ? '（少用）' : '');
        optItems.push(
          '<option value="' + escapeHtml(m.id) + '">' +
          escapeHtml(m.name) + suffix +
          '</option>'
        );
      });
      optItems.push('<option value="__new__">＋ 新建模块</option>');
      optItems.push('<option value="__manage__">编辑模块 ›</option>');
      const ctxIco = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5h4l1.5 1.8h5.5v6.2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>';
      const attachedPillsHtml = linkedMods.length > 0
        ? '<div class="ctx-attached-modules" id="advice-attached-modules">' +
            linkedMods.map(m => {
              const archivedSuffix = m.status === 'archived' ? '（已归档）' : '';
              return '<span class="ctx-mod-pill" data-attached-module-id="' + escapeHtml(m.id) + '" title="' + escapeHtml('已关联活动模块：' + m.name + archivedSuffix) + '">' +
                '<span class="ctx-mod-pill-name">' + escapeHtml(m.name + archivedSuffix) + '</span>' +
                '<button type="button" class="ctx-mod-pill-remove" data-action="advice-detach-module" data-module-id="' + escapeHtml(m.id) + '" title="' + escapeHtml('取消关联「' + m.name + '」') + '" aria-label="' + escapeHtml('取消关联 ' + m.name) + '">×</button>' +
              '</span>';
            }).join('') +
          '</div>'
        : '';
      const notedLinkedMods = linkedMods
        .map(m => ({ mod: m, note: getModuleContextNoteClient(m) }))
        .filter(item => Boolean(item.note));
      const notePreviewHtml = notedLinkedMods.length === 1
        ? '<div class="ctx-module-note-preview" title="' + escapeHtml('模块说明：' + notedLinkedMods[0].note) + '"><span class="ctx-module-note-label">模块说明：</span>' + escapeHtml(notedLinkedMods[0].note) + '</div>'
        : (notedLinkedMods.length > 1
            ? '<div class="ctx-module-note-list">' + notedLinkedMods.map(item =>
                '<div class="ctx-module-note-preview" title="' + escapeHtml(item.mod.name + ' · 模块说明：' + item.note) + '"><span class="ctx-module-note-label">' + escapeHtml(item.mod.name) + '：</span>' + escapeHtml(item.note) + '</div>'
              ).join('') + '</div>'
            : '');
      const newFormHtml = adviceNewModuleOpen
        ? '<div class="ctx-new-module-row">' +
            '<input id="advice-new-module-name" class="ctx-new-module-inp" type="text" value="' + escapeHtml(adviceNewModuleDraft || '') + '" placeholder="输入模块名称，例如：支付回调" />' +
            '<button type="button" class="ctx-link-btn is-primary" data-action="advice-create-module">创建并关联</button>' +
            '<button type="button" class="ctx-link-btn" data-action="advice-cancel-new-module">取消</button>' +
          '</div>'
        : '';
      return '<div id="advice-context-ready" class="ctx-ready">' +
        '<div class="ctx-ready-head"><span class="ctx-ready-title">' + ctxIco + '背景与文件</span></div>' +
        '<div class="ctx-ready-row">' +
          '<span class="ctx-ready-label">活动模块</span>' +
          '<select id="advice-module-select" class="ctx-module-select" data-change-action="advice-module-select" title="为这条草稿添加活动模块（可挂多个）">' + optItems.join('') + '</select>' +
        '</div>' +
        attachedPillsHtml +
        notePreviewHtml +
        newFormHtml +
        '<div id="advice-module-suggest-slot" class="ctx-suggest-slot">' + buildModuleSuggestRowHtml(task, node) + '</div>' +
        buildRecentFilesSectionHtml(task, node) +
        '</div>';
    }

    function refreshAdviceContextReadyInPlace(taskArg, nodeArg) {
      const cur = document.getElementById('advice-context-ready');
      if (!cur) return false;
      const task = taskArg || getActiveTask();
      let node = nodeArg;
      if (!node && task && selectedNodeId) {
        const hit = findNodeAndParent(task.nodes, selectedNodeId);
        node = hit ? hit.node : null;
      }
      if (!task || !node) return false;
      const tmp = document.createElement('div');
      tmp.innerHTML = buildContextReadyHtml(task, node);
      const next = tmp.querySelector('#advice-context-ready');
      if (!next) return false;
      cur.innerHTML = next.innerHTML;
      return true;
    }

    function scheduleModuleSuggestRefresh(taskArg, nodeArg, text) {
      if (!adviceExpanded) return;
      const targetNodeId = (nodeArg && nodeArg.id) || selectedNodeId || '';
      clearTimeout(moduleSuggestTimer);
      moduleSuggestTimer = setTimeout(() => {
        moduleSuggestTimer = null;
        const curTask = getActiveTask();
        if (!curTask || !selectedNodeId || selectedNodeId !== targetNodeId) return;
        const hit = findNodeAndParent(curTask.nodes, selectedNodeId);
        if (!hit) return;
        const slot = document.getElementById('advice-module-suggest-slot');
        if (!slot) return;
        slot.innerHTML = buildModuleSuggestRowHtml(curTask, hit.node, text);
      }, 320);
    }

    function buildAdvicePanelHtml(task, node) {
      if (!adviceExpanded || !node || !isDraftNodeClient(task, node)) return '';
      const localAdvice = localAdviceByNodeId[node.id]
        || (adviceByNodeId[node.id] && adviceByNodeId[node.id].source !== 'cli' ? adviceByNodeId[node.id] : null);
      const aiAdvice = aiAdviceByNodeId[node.id]
        || (adviceByNodeId[node.id] && adviceByNodeId[node.id].source === 'cli' ? adviceByNodeId[node.id] : null);
      const aiError = aiAdviceErrorByNodeId[node.id] || '';
      const activeTab = adviceTabByNodeId[node.id] || (aiAdvice ? 'ai' : 'local');
      const advice = activeTab === 'ai' ? (aiAdvice || localAdvice) : (localAdvice || aiAdvice);
      const currentPromptText = String(node.promptText || '').trim();
      const isDraftShort = currentPromptText.length < 8;
      const hasManualReview = Boolean(!isDraftShort && (aiAdvice || aiError || adviceCliPending || adviceManualReviewRequestedByNodeId[node.id]));
      const adviceMode = isDraftShort ? 'prep' : (hasManualReview ? 'review' : 'draft');
      const includeCtx = resolveAdviceIncludeContextClient(task, node);
      const curCacheKey = buildAdviceCacheKeyClient(task, node, currentPromptText);
      const isPromptModifiedSinceAdvice = Boolean(
        aiAdvice &&
        adviceReviewedCacheKeyByNodeId[node.id] &&
        adviceReviewedCacheKeyByNodeId[node.id] !== curCacheKey
      );
      const curDlg = Array.isArray(task.dialogs) ? task.dialogs.find(d => d && d.id === node.dialogId) : null;
      const showDialogCtxPill = Boolean((curDlg && curDlg.kind !== 'topic') || (advice && advice.prepContext && advice.prepContext.hasDialogContext));
      const isAiAnalyzed = Boolean(aiAdvice);
      const adviceSourceAttr = activeTab === 'ai'
        ? (adviceCliPending ? 'pending' : (isAiAnalyzed ? 'cli' : 'local'))
        : 'local';
      const headerLabel = adviceCliPending
        ? 'AI 分析中…'
        : (activeTab === 'ai' && isAiAnalyzed ? 'AI 已把关' : '写作助手');

      const renderExecutionTipHtml = (tipObj) => {
        if (!tipObj || !tipObj.modeLabel) return '';
        const insText = String(tipObj.insertText || '').trim();
        const slashCmd = String(tipObj.slashCommand || '').trim();
        const isChipTarget = isAgyChipString(insText);
        const alreadyPlaced = insText ? hasPromptCommandToken(currentPromptText, insText, isChipTarget) : false;
        const hasBarePlain = Boolean(
          isChipTarget &&
          slashCmd &&
          !alreadyPlaced &&
          hasPromptCommandToken(currentPromptText, slashCmd, false)
        );
        const actBtn = insText
          ? (alreadyPlaced
              ? '<span class="advice-item-meta" style="color:var(--accent);margin-left:auto;">✓ 已放入</span>'
              : \`<button type="button" class="tb-btn accent" style="margin-left:auto;" data-action="advice-insert-text" data-insert-text="\${escapeHtml(tipObj.insertText)}" data-replace-plain="\${escapeHtml(hasBarePlain ? slashCmd : '')}" title="点击将 \${escapeHtml(insText)} 写入左侧指令开头">\${hasBarePlain ? '↻ 改为自动触发格式' : ('＋ 放入 ' + escapeHtml(insText))}</button>\`)
          : '';
        return \`
          <div class="advice-exec-tip">
            <span class="advice-exec-badge">🎛 \${escapeHtml(tipObj.modeLabel)}</span>
            \${tipObj.reason ? \`<span class="advice-exec-reason">\${escapeHtml(tipObj.reason)}</span>\` : ''}
            \${actBtn}
          </div>
        \`;
      };

      const renderCompactSkillCard = (sk) => {
        const scopeTag = sk.scope === 'global' ? '全局' : '项目';
        const kindTag = sk.kind === 'command' ? ' · 功能指令' : '';
        const noteTag = sk.hasCustomNote ? ' · 自定义' : '';
        const statusBadge = sk.status === 'shelved'
          ? ' · 本主题忽略'
          : '';
        const insTrim = String(sk.insertText || '').trim();
        const isChipTarget = isAgyChipString(insTrim);
        const alreadyInPrompt = Boolean(insTrim && hasPromptCommandToken(currentPromptText, insTrim, isChipTarget));
        const cmdDisplay = insTrim || sk.slashCommand || '';
        const cardCls = sk.status === 'shelved' ? 'sev-medium' : '';
        const descLine = [sk.skillDescription, sk.reason].filter(Boolean).join(' · ');
        return \`
          <div class="advice-item \${cardCls}" title="\${escapeHtml(descLine)}">
            <div class="advice-item-top">
              <span class="advice-item-title">\${escapeHtml(sk.skillName || '')}\${cmdDisplay ? (' <code>' + escapeHtml(cmdDisplay) + '</code>') : ''}</span>
              <div class="advice-actions">
                <span class="advice-item-meta">\${scopeTag}\${kindTag}\${noteTag}\${statusBadge}</span>
                \${sk.insertText ? (alreadyInPrompt
                  ? '<span class="advice-item-meta" style="color:var(--accent);">✓ 已放入</span>'
                  : \`<button type="button" class="tb-btn accent" data-action="advice-insert-text" data-insert-text="\${escapeHtml(sk.insertText)}" title="放入左侧正文">＋ 放入正文</button>\`) : ''}
                \${sk.filePath ? \`<button type="button" class="tb-btn" data-action="advice-open-file" data-file-path="\${escapeHtml(sk.filePath)}" title="查看 SKILL.md 原文件">📄</button>\` : ''}
              </div>
            </div>
            \${descLine ? \`<div class="advice-compact-desc is-single-line" title="\${escapeHtml(descLine)}">\${escapeHtml(descLine)}</div>\` : ''}
          </div>
        \`;
      };

      const buildPrepContextDetails = (ctx) => {
        const lines = [];
        if (ctx.boundFolderName) lines.push('<div><strong>对应 AI 文件夹：</strong>📂 ' + escapeHtml(ctx.boundFolderName) + '</div>');
        if (ctx.dialogGoal) lines.push('<div><strong>本对话想解决：</strong>' + escapeHtml(ctx.dialogGoal) + '</div>');
        if (ctx.lastStepSummary) lines.push('<div><strong>上一步刚聊过：</strong>' + escapeHtml(ctx.lastStepSummary) + '</div>');
        if (!ctx.dialogGoal && !ctx.lastStepSummary && ctx.productLine) lines.push('<div><strong>当前主题目标：</strong>' + escapeHtml(ctx.productLine) + '</div>');
        const preview = ctx.lastStepSummary || ctx.dialogGoal || ctx.productLine || (ctx.boundFolderName ? ('📂 ' + ctx.boundFolderName) : '');
        return { lines, preview };
      };

      const buildContextStripHtml = () => {
        if (!showDialogCtxPill) return '';
        const ctxPill = \`<button type="button" class="advice-ctx-pill \${includeCtx ? 'is-on' : ''}" data-action="toggle-advice-dialog-context" title="仅控制右侧写作助手分析时是否读取本对话前文（不会修改左侧指令编辑框）">\${includeCtx ? '✓ 💬 附带参考本对话前文' : '💬 仅看当前指令（不带前文）'}</button>\`;
        return '<div class="advice-context-strip"><span class="advice-ctx-label">AI 分析时：</span>' + ctxPill + '</div>';
      };

      const buildWarningsSectionHtml = () => {
        const warnList = advice && Array.isArray(advice.warnings) ? advice.warnings : [];
        if (warnList.length === 0) return '';
        return '<div class="advice-sec"><div class="advice-sec-label">⚠️ 留意矛盾（先避坑）</div>' +
          warnList.map(w => \`
            <div class="advice-item sev-\${escapeHtml(w.severity || 'medium')}">
              <div class="advice-item-top">
                <span class="advice-item-title">\${w.severity === 'high' ? '🔴 ' : '🟠 '}\${escapeHtml(w.title || '')}</span>
                \${w.filePath ? \`<button type="button" class="tb-btn" data-action="advice-open-file" data-file-path="\${escapeHtml(w.filePath)}">📄 来源</button>\` : ''}
              </div>
              \${w.detail ? \`<div class="advice-item-desc">\${escapeHtml(w.detail)}</div>\` : ''}
              \${w.suggestion ? \`<div class="advice-item-hint">建议：\${escapeHtml(w.suggestion)}</div>\` : ''}
            </div>
          \`).join('') + '</div>';
      };

      const renderClarityTipsSectionHtml = (tipsList) => {
        const list = Array.isArray(tipsList) ? tipsList : [];
        if (list.length === 0) return '';
        return '<div class="advice-sec"><div class="advice-sec-label">🔍 目标 AI 可能看不懂 / 缺背景（点选项补充）</div>' +
          list.map(tip => {
            const rawQuote = String(tip.targetQuote || '').trim();
            const hasExactQuote = Boolean(rawQuote && currentPromptText.includes(rawQuote));
            const quoteAnchorHtml = hasExactQuote
              ? \`<button type="button" class="advice-quote-anchor" data-action="advice-locate-quote" data-quote="\${escapeHtml(rawQuote)}" title="点击在左侧正文高亮定位这句话"><span class="advice-quote-anchor-text">🎯 针对你写的：「\${escapeHtml(rawQuote)}」</span></button>\`
              : '<div class="advice-quote-anchor is-global">🎯 针对：整条需求整体补充</div>';
            const opts = Array.isArray(tip.options) ? tip.options : [];
            const optsHtml = opts.length > 0
              ? '<div class="advice-opt-pills">' + opts.map(opt => {
                  const inserted = Boolean(opt.insertText && currentPromptText.includes(opt.insertText.trim()));
                  return inserted
                    ? '<span class="advice-opt-btn is-inserted">✓ 已写入：' + escapeHtml(opt.label || '') + '</span>'
                    : \`<button type="button" class="advice-opt-btn" data-action="advice-insert-text" data-insert-text="\${escapeHtml(opt.insertText || '')}" data-target-quote="\${escapeHtml(hasExactQuote ? rawQuote : '')}" title="点选后直接紧跟对应原句写进左侧正文">＋ \${escapeHtml(opt.label || '')}</button>\`;
                }).join('') + '</div>'
              : '';
            return \`
              <div class="advice-item">
                \${quoteAnchorHtml}
                <div class="advice-item-title">\${escapeHtml(tip.title || '')}</div>
                \${tip.whyItMatters ? \`<div class="advice-compact-desc">\${escapeHtml(tip.whyItMatters)}</div>\` : ''}
                \${optsHtml}
              </div>
            \`;
          }).join('') + '</div>';
      };

      const aiTabBadge = adviceCliPending ? ' · 分析中' : (isAiAnalyzed ? ' · ✓' : (aiError ? ' · !' : ''));
      const tabsBarHtml = \`
        <div class="advice-tabs-bar" role="tablist">
          <button type="button" class="advice-tab-btn \${activeTab === 'local' ? 'active' : ''}" data-action="set-advice-tab" data-advice-tab="local" role="tab" aria-selected="\${activeTab === 'local' ? 'true' : 'false'}">快捷指令</button>
          <button type="button" class="advice-tab-btn \${activeTab === 'ai' ? 'active' : ''}" data-action="set-advice-tab" data-advice-tab="ai" role="tab" aria-selected="\${activeTab === 'ai' ? 'true' : 'false'}">AI 推荐\${aiTabBadge}</button>
        </div>
      \`;

      const buildLocalCatalogBodyHtml = (localSrc) => {
        if (!localSrc) {
          return '<div style="color:var(--muted);padding:8px 2px;">📋 正在整理工具与参考…</div>';
        }
        const q = String(adviceLocalFilterQuery || '').trim().toLowerCase();
        const localExecTipHtml = !q ? renderExecutionTipHtml(localSrc.executionTip) : '';
        const warningsHtml = !q ? buildWarningsSectionHtml() : '';

        // 模块 1：AI 模式指令、Skill 与功能指令（受「写作助手设置」实时控制）
        const shelvedSet = new Set(Array.isArray(task && task.aiConfig && task.aiConfig.shelvedKeys) ? task.aiConfig.shelvedKeys : []);
        const quickKeysSet = new Set(Array.isArray(task && task.aiConfig && task.aiConfig.quickKeys) ? task.aiConfig.quickKeys : []);
        const isQuickCustomized = Boolean(task && task.aiConfig && task.aiConfig.quickCustomized);
        const rawCmds = (Array.isArray(localSrc.catalogCommands) ? localSrc.catalogCommands : [])
          .filter(c => !shelvedSet.has('builtin:' + c.id));
        const matchedCmds = rawCmds.filter(c => {
          if (!q) return true;
          return [c.id, c.slash, c.shortLabel, c.description].join(' ').toLowerCase().includes(q);
        });
        const visibleCmds = q
          ? matchedCmds
          : matchedCmds.filter(c => isQuickCustomized ? quickKeysSet.has('builtin:' + c.id) : c.isCore === true);

        const rawSkills = Array.isArray(localSrc.catalogSkills) ? localSrc.catalogSkills : [];
        const rawExtraSkills = Array.isArray(localSrc.extraCatalogSkills) ? localSrc.extraCatalogSkills : [];
        const allCatalogSkills = [...rawSkills, ...rawExtraSkills].filter(sk => !sk.key || !shelvedSet.has(sk.key));
        const quickSkills = resolveQuickStarredItemsClient(
          task,
          'antigravity',
          shelvedSet,
          quickKeysSet
        );
        const renderQuickDecisionRow = (cfg) => {
          const ins = String(cfg.insertText || '').trim();
          const isChip = isAgyChipString(ins);
          const alreadyPlaced = Boolean(ins && hasPromptCommandToken(currentPromptText, ins, isChip));
          const replacePlain = (isChip && cfg.slash && hasPromptCommandToken(currentPromptText, cfg.slash, false)) ? cfg.slash : '';
          const ruleInfo = resolveEffectiveUsageNoteClient(task, cfg.sourceItem);
          const slashCodeHtml = cfg.slash ? (' <code>' + escapeHtml(cfg.slash) + '</code>') : '';
          const pillHtml = alreadyPlaced
            ? \`<span class="advice-mode-pill is-used" title="\${escapeHtml(ruleInfo.text || '')}（已放入正文）">✓ \${escapeHtml(cfg.label)}\${slashCodeHtml}</span>\`
            : \`<button type="button" class="advice-mode-pill" data-action="advice-insert-text" data-insert-text="\${escapeHtml(cfg.insertText || '')}" data-replace-plain="\${escapeHtml(replacePlain)}" title="点击写入左侧正文开头">＋ \${escapeHtml(cfg.label)}\${slashCodeHtml}</button>\`;
          const rawRuleLine = ruleInfo.text || '暂无使用要求，可在主题设置里补充';
          const ruleLineHtml = ruleInfo.text
            ? \`<div class="advice-quick-rule \${ruleInfo.isVerified ? '' : 'is-fallback'}" title="\${escapeHtml(rawRuleLine)}">\${ruleInfo.isVerified ? \`<span class="advice-rule-tag">\${escapeHtml(ruleInfo.tagLabel)}</span>\` : ''}\${escapeHtml(rawRuleLine)}</div>\`
            : \`<div class="advice-quick-rule is-fallback" title="\${escapeHtml(rawRuleLine)}">\${escapeHtml(rawRuleLine)}</div>\`;
          return \`<div class="advice-quick-row \${alreadyPlaced ? 'is-used' : ''}">
            <div class="advice-quick-row-top">\${pillHtml}</div>
            \${ruleLineHtml}
          </div>\`;
        };
        const defaultQuickRows = !q ? [
          ...visibleCmds.map(cmd => ({
            label: cmd.shortLabel,
            slash: cmd.slash,
            insertText: cmd.insertText,
            sourceItem: { key: 'builtin:' + cmd.id, description: cmd.description, usageNote: cmd.usageNote, usageNoteSource: cmd.usageNoteSource }
          })),
          ...quickSkills.map(sk => ({
            label: sk.skillName || '',
            slash: sk.slashCommand || ('/' + (sk.skillName || '')),
            insertText: sk.insertText || '',
            toolLabel: sk.toolLabel || '',
            sourceItem: sk
          }))
        ] : [];
        const quickListHtml = (!q && defaultQuickRows.length > 0)
          ? '<div class="advice-quick-list">' + defaultQuickRows.map(renderQuickDecisionRow).join('') + '</div>'
          : '';
        const searchCmdsHtml = (q && visibleCmds.length > 0)
          ? '<div class="advice-quick-list">' + visibleCmds.map(cmd => renderQuickDecisionRow({
              label: cmd.shortLabel,
              slash: cmd.slash,
              insertText: cmd.insertText,
              sourceItem: { key: 'builtin:' + cmd.id, description: cmd.description, usageNote: cmd.usageNote, usageNoteSource: cmd.usageNoteSource }
            })).join('') + '</div>'
          : '';
        const matchSkillFn = (sk) => {
          if (!q) return true;
          const ruleInfo = resolveEffectiveUsageNoteClient(task, sk);
          return [
            sk.skillName,
            sk.slashCommand,
            ruleInfo.text,
            sk.skillDescription,
            sk.toolLabel,
            sk.scope === 'project' ? '项目' : '全局',
            sk.kind === 'command' ? '功能指令' : 'skill'
          ].join(' ').toLowerCase().includes(q);
        };
        const searchPoolSkills = [...allCatalogSkills];
        for (const qk of quickSkills) {
          if (qk.key && !searchPoolSkills.some(s => s.key === qk.key)) searchPoolSkills.push(qk);
        }
        const searchMatchedSkills = q ? searchPoolSkills.filter(matchSkillFn) : [];
        const module1EmptyHtml = (visibleCmds.length === 0 && quickSkills.length === 0 && (!q || searchMatchedSkills.length === 0))
          ? \`<div style="color:var(--muted);font-size:11.5px;padding:4px 2px;">\${q ? '未找到匹配的快捷指令' : '暂无常用指令，点右上角「写作助手设置」挑选'}</div>\`
          : '';
        const module1Html = \`
          <div class="advice-sec" id="advice-local-mod-tools">
            \${quickListHtml}
            \${searchCmdsHtml}
            \${searchMatchedSkills.map(renderCompactSkillCard).join('')}
            \${module1EmptyHtml}
          </div>
        \`;

        return \`
          \${warningsHtml}
          \${localExecTipHtml}
          \${module1Html}
        \`;
      };

      let bodyHtml = '';
      if (adviceLoading && !localAdvice && !aiAdvice) {
        bodyHtml = '<div style="color:var(--muted);padding:8px 2px;">正在整理可用快捷指令…</div>';
      } else if (activeTab === 'local') {
        const localSrc = localAdvice || advice;
        const filterVal = String(adviceLocalFilterQuery || '');
        const filterRowHtml = \`
          <div class="advice-filter-row">
            <svg class="advice-filter-ico" width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.5"/><path d="M10.7 10.7L14 14"/></svg>
            <input id="advice-local-filter-input" class="advice-filter-inp" type="text" value="\${escapeHtml(filterVal)}" placeholder="搜索快捷指令或关键词…" />
            <button type="button" id="advice-local-filter-clear-btn" class="tb-btn" data-action="clear-advice-local-filter" title="清空筛选" style="\${filterVal ? '' : 'display:none;'}">✕</button>
          </div>
        \`;
        bodyHtml = \`
          \${tabsBarHtml}
          \${filterRowHtml}
          <div id="advice-local-catalog-body" class="advice-sec" style="gap:10px;">
            \${buildLocalCatalogBodyHtml(localSrc)}
          </div>
        \`;
      } else {
        // activeTab === 'ai'
        const activeEngineLabel = 'Claude Code CLI';
        const inspectorOpen = Boolean(adviceInspectorOpenByNodeId[node.id]);
        const externalPasteOpen = Boolean(adviceExternalPasteOpenByNodeId[node.id]);
        const promptDraftVal = advicePromptByNodeId[node.id] || '';
        const rawOutVal = adviceRawOutputByNodeId[node.id] || '';
        const hasSessionId = Boolean(adviceSessionIdByNodeId[node.id]);
        const followupDraftVal = adviceFollowupDraftByNodeId[node.id] || '';
        const streamPreviewText = adviceStreamByNodeId[node.id] || '';

        const buildInspectorSectionHtml = () => {
          const toggleRow = \`
            <div class="advice-sec" style="padding-top:2px;">
              <div class="advice-footer-links">
                <button type="button" class="tb-btn \${inspectorOpen ? 'active' : ''}" data-action="toggle-advice-inspector" title="查看并微调这次发给 AI 的实际内容，或改成复制给外部 AI 并粘贴回填">\${inspectorOpen ? '▾ 收起发送内容与外部回填' : '▸ 👁 查看/微调发送内容 · 改用外部 AI'}</button>
              </div>
              \${inspectorOpen ? \`
                <div class="advice-inspector" style="margin-top:4px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                    <span style="font-size:11px;font-weight:600;color:var(--vscode-foreground);">发给 AI 的实际指令（可直接改字）</span>
                    <div class="advice-actions">
                      <button type="button" class="tb-btn accent" data-action="relay-advice-external" title="复制把关指令并切去对应 AI 窗口；复制回复切回软件后点顶部「📥 读取剪贴板」即可一键解析展示">📋↗ 复制并切去 AI</button>
                      <button type="button" class="tb-btn" data-action="copy-advice-prompt">📋 仅复制</button>
                      <button type="button" class="tb-btn \${externalPasteOpen ? 'active' : ''}" data-action="toggle-advice-external-paste">📥 粘贴外部回复</button>
                      \${isDraftShort ? '' : '<button type="button" class="tb-btn" data-action="run-prompt-advice-custom">▶ 用改后指令重跑</button>'}
                    </div>
                  </div>
                  <textarea id="advice-prompt-editor" class="advice-inspector-ta" placeholder="正在读取完整分析指令...">\${escapeHtml(promptDraftVal)}</textarea>
                  \${externalPasteOpen ? \`
                    <div style="display:flex;flex-direction:column;gap:5px;padding-top:4px;border-top:1px dashed var(--border);">
                      <span style="font-size:11px;font-weight:600;">粘贴外部 AI 的回复（JSON 或建议正文均可，一键解析回上面卡片）</span>
                      <textarea id="advice-external-reply-input" class="advice-inspector-ta" style="min-height:76px;" placeholder="把外部 AI 输出的结果粘贴到这里...">\${escapeHtml(adviceExternalPasteDraftByNodeId[node.id] || '')}</textarea>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="tb-btn accent" data-action="apply-advice-external-reply">✓ 解析外部 AI 回复</button>
                        <button type="button" class="tb-btn" data-action="toggle-advice-external-paste">取消</button>
                      </div>
                    </div>
                  \` : ''}
                  \${rawOutVal ? \`
                    <div style="display:flex;flex-direction:column;gap:4px;padding-top:4px;border-top:1px dashed var(--border);">
                      <span style="font-size:10.5px;color:var(--muted);">AI 上一轮原始返回：</span>
                      <pre class="advice-raw-pre">\${escapeHtml(rawOutVal)}</pre>
                    </div>
                  \` : ''}
                </div>
              \` : ''}
            </div>
          \`;
          return toggleRow;
        };

        if (adviceCliPending) {
          bodyHtml = \`
            \${tabsBarHtml}
            \${buildContextStripHtml()}
            <div class="advice-verdict-card is-pending">
              <div class="advice-verdict-head">
                <span class="advice-verdict-badge">⏳ 正在调用 \${escapeHtml(activeEngineLabel)} 分析中…</span>
                <div class="advice-actions">
                  <button type="button" class="tb-btn" data-action="cancel-prompt-advice-cli">⏹ 停止</button>
                  <button type="button" class="tb-btn" data-action="relay-advice-external">📋↗ 改转外部 AI 接力</button>
                </div>
              </div>
              <div class="advice-verdict-sub">正在模拟目标 AI 视角排查表达盲区、匹配对口快捷指令与背景（未用 AI 的本地清单保留在左侧）。</div>
              <pre id="advice-stream-preview" class="advice-stream-box">\${escapeHtml(streamPreviewText || '等待模型开始输出...')}</pre>
            </div>
          \`;
        } else if (aiAdvice) {
          const clarityTips = Array.isArray(aiAdvice.clarityTips) ? aiAdvice.clarityTips : [];
          const clarityHtml = renderClarityTipsSectionHtml(clarityTips);
          const warnList = Array.isArray(aiAdvice.warnings) ? aiAdvice.warnings : [];
          const warningsHtml = warnList.length > 0
            ? '<div class="advice-sec"><div class="advice-sec-label">⚠️ 留意矛盾（先避坑）</div>' +
              warnList.map(w => \`
                <div class="advice-item sev-\${escapeHtml(w.severity || 'medium')}">
                  <div class="advice-item-top">
                    <span class="advice-item-title">\${w.severity === 'high' ? '🔴 ' : '🟠 '}\${escapeHtml(w.title || '')}</span>
                    \${w.filePath ? \`<button type="button" class="tb-btn" data-action="advice-open-file" data-file-path="\${escapeHtml(w.filePath)}">📄 来源</button>\` : ''}
                  </div>
                  \${w.detail ? \`<div class="advice-item-desc">\${escapeHtml(w.detail)}</div>\` : ''}
                  \${w.suggestion ? \`<div class="advice-item-hint">建议：\${escapeHtml(w.suggestion)}</div>\` : ''}
                </div>
              \`).join('') + '</div>'
            : '';

          const recSkills = Array.isArray(aiAdvice.recommendedSkills) ? aiAdvice.recommendedSkills : [];
          const execTipHtml = renderExecutionTipHtml(aiAdvice.executionTip);
          const skillsHtml = recSkills.length > 0
            ? '<div class="advice-sec"><div class="advice-sec-label">🧩 对口快捷指令（AI 挑出最搭的）</div>' +
              recSkills.map(renderCompactSkillCard).join('') + '</div>'
            : '';

          const ctxInfo = buildPrepContextDetails(aiAdvice.prepContext || {});
          const allExtraSkills = [
            ...(Array.isArray(aiAdvice.catalogSkills) ? aiAdvice.catalogSkills : []),
            ...(Array.isArray(aiAdvice.extraCatalogSkills) ? aiAdvice.extraCatalogSkills : [])
          ].filter(cs => !recSkills.some(rs => rs.skillName === cs.skillName));
          const extraToolsTotal = allExtraSkills.length;

          const footerButtons = [];
          if (ctxInfo.lines.length > 0) {
            footerButtons.push(\`<button type="button" class="tb-btn \${adviceReviewContextOpen ? 'active' : ''}" data-action="toggle-advice-prep-context">\${adviceReviewContextOpen ? '▾ 收起刚才进度' : '▸ 📌 回看刚才进度'}</button>\`);
          }
          if (extraToolsTotal > 0) {
            footerButtons.push(\`<button type="button" class="tb-btn \${adviceExtraToolsOpen ? 'active' : ''}" data-action="toggle-advice-extra-tools">\${adviceExtraToolsOpen ? '▾ 收起其余工具' : ('▸ 🗂 自取其余 (' + extraToolsTotal + ')')}</button>\`);
          }
          const footerTogglesHtml = footerButtons.length > 0
            ? '<div class="advice-sec"><div class="advice-footer-links">' + footerButtons.join('') + '</div>' +
              (adviceReviewContextOpen && ctxInfo.lines.length > 0
                ? '<div class="advice-item" style="gap:3px;font-size:11.5px;line-height:1.45;">' + ctxInfo.lines.join('') + '</div>'
                : '') +
              (adviceExtraToolsOpen && extraToolsTotal > 0
                ? allExtraSkills.map(renderCompactSkillCard).join('')
                : '') +
              '</div>'
            : '';

          const emptyHintHtml = (clarityTips.length === 0 && recSkills.length === 0 && warnList.length === 0)
            ? '<div style="color:var(--muted);font-size:11.5px;padding:6px 2px;">这段需求目标 AI 已能清晰理解，可直接点左边「📋 复制指令」发送！</div>'
            : '';
          const dirtyHintHtml = isPromptModifiedSinceAdvice
            ? '<span class="advice-item-meta" style="color:var(--amber);">✏️ 正文或材料有改动</span>'
            : '';
          const reanalyzeBtnHtml = isDraftShort
            ? ''
            : \`<button type="button" class="tb-btn \${isPromptModifiedSinceAdvice ? 'accent' : ''}" data-action="run-prompt-advice-cli" title="重新调用 \${escapeHtml(activeEngineLabel)} 结合最新正文与背景分析一遍">🔄 AI 复核</button>\`;
          const engineTag = escapeHtml(aiAdvice.engineLabel || activeEngineLabel) + ' 智能分析结论';
          const verdictCardHtml = \`
            <div class="advice-verdict-card is-ai">
              <div class="advice-verdict-head">
                <span class="advice-verdict-badge">🤖 \${engineTag}</span>
                <div class="advice-actions">\${dirtyHintHtml}\${reanalyzeBtnHtml}</div>
              </div>
              <div class="advice-verdict-body">\${escapeHtml(aiAdvice.summary || '目标 AI 已能清晰理解当前指令')}</div>
              <div class="advice-followup-row" style="margin-top:4px;">
                <input id="advice-followup-input" class="advice-followup-inp" value="\${escapeHtml(followupDraftVal)}" placeholder="\${hasSessionId ? '对这轮结论不满意？直接接话修正（继续同会话 --resume）...' : '对这轮结论有补充/纠正？直接接话让 AI 重改...'}" />
                <button type="button" class="tb-btn accent" data-action="submit-advice-followup">💬 接着改</button>
              </div>
            </div>
          \`;
          const linkedIdsForAiRec = new Set(getNodeActiveModuleIdsClient(node));
          const recMod = (aiAdvice.recommendedModuleId && !linkedIdsForAiRec.has(aiAdvice.recommendedModuleId))
            ? ((Array.isArray(task.activeModules) ? task.activeModules : []).find(m => m && m.id === aiAdvice.recommendedModuleId && m.status !== 'archived') || null)
            : null;
          const recModHtml = recMod
            ? '<div class="advice-module-recommend">' +
                '<span class="advice-module-recommend-text">🤖 建议关联『' + escapeHtml(recMod.name) + '』' + (aiAdvice.recommendedModuleReason ? ' · ' + escapeHtml(aiAdvice.recommendedModuleReason) : '') + '</span>' +
                '<button type="button" class="tb-btn" data-action="advice-attach-module" data-module-id="' + escapeHtml(recMod.id) + '">一键关联</button>' +
              '</div>'
            : '';

          bodyHtml = \`
            \${tabsBarHtml}
            \${buildContextStripHtml()}
            \${verdictCardHtml}
            \${recModHtml}
            \${execTipHtml}
            \${skillsHtml}
            \${warningsHtml}
            \${clarityHtml}
            \${emptyHintHtml}
            \${footerTogglesHtml}
            \${buildInspectorSectionHtml()}
          \`;
        } else if (aiError) {
          bodyHtml = \`
            \${tabsBarHtml}
            \${buildContextStripHtml()}
            <div class="advice-verdict-card is-fallback">
              <div class="advice-verdict-head">
                <span class="advice-verdict-badge">⚠️ 未经 AI 分析 · 未能连上本地 AI</span>
              </div>
              <div class="advice-verdict-body" style="font-size:12px;">\${escapeHtml(aiError)}</div>
              <div class="advice-verdict-sub">当前未经过 AI 语义把关；可切回左侧「📋 未用 AI（本地快检）」对照查看本地结果，或展开下方「改用外部 AI」。</div>
              \${isDraftShort ? '' : '<div style="padding-top:4px;"><button type="button" class="tb-btn accent" data-action="run-prompt-advice-cli">🤖 重试 AI 分析</button></div>'}
            </div>
            \${buildInspectorSectionHtml()}
          \`;
        } else {
          bodyHtml = \`
            \${tabsBarHtml}
            \${buildContextStripHtml()}
            <div class="advice-verdict-card is-unanalyzed">
              <div class="advice-verdict-head">
                <span class="advice-verdict-badge">🤖 尚未运行 AI 深度分析</span>
              </div>
              <div class="advice-verdict-sub">默认调用 \${escapeHtml(activeEngineLabel)} 模拟目标 AI 视角排查表达盲区，支持实时流式查看、原会话追问修正，也支持在下方展开复制给外部 AI。</div>
              \${isDraftShort
                ? '<div class="advice-verdict-sub">请先在左侧写清至少 8 个字的需求内容。</div>'
                : '<div style="padding-top:4px;"><button type="button" class="tb-btn accent" data-action="run-prompt-advice-cli">🤖 请 ' + escapeHtml(activeEngineLabel) + ' 分析</button></div>'}
            </div>
            \${buildInspectorSectionHtml()}
          \`;
        }
      }

      const contextReadyHtml = buildContextReadyHtml(task, node);
      return \`
        <div id="doc-advice-panel" class="doc-advice-panel hide-in-focus" data-advice-ready="\${(localAdvice || aiAdvice) && !adviceLoading ? '1' : '0'}" data-advice-mode="\${adviceMode}" data-advice-tab="\${activeTab}" data-advice-source="\${adviceSourceAttr}" data-cli-pending="\${adviceCliPending ? '1' : '0'}">
          <div class="advice-head">
            <div class="advice-head-top">
              <span class="advice-title">\${escapeHtml(headerLabel)}</span>
              <div class="advice-actions">
                <button type="button" class="tb-btn advice-manage-btn" data-action="open-advice-theme-settings" title="打开当前主题的写作助手设置（活动模块、最近本地文件与快捷指令）"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h10M3 8h10M3 12h6"/></svg><span>写作助手设置</span></button>
                <button type="button" class="tb-btn" data-action="close-prompt-advice" title="收起写作助手">✕</button>
              </div>
            </div>
          </div>
          \${contextReadyHtml}
          \${bodyHtml}
        </div>
      \`;
    }

    function refreshLocalCatalogBodyOnly(taskArg, nodeArg) {
      const curPanel = document.getElementById('doc-advice-panel');
      const curBody = document.getElementById('advice-local-catalog-body');
      if (!curPanel || !curBody) return false;
      const task = taskArg || getActiveTask();
      if (!task || !selectedNodeId) return false;
      let node = nodeArg;
      if (!node) {
        const hit = findNodeAndParent(task.nodes, selectedNodeId);
        node = hit ? hit.node : null;
      }
      if (!node) return false;
      const tmp = document.createElement('div');
      tmp.innerHTML = buildAdvicePanelHtml(task, node);
      const nextBody = tmp.querySelector('#advice-local-catalog-body');
      if (!nextBody) return false;
      curBody.innerHTML = nextBody.innerHTML;
      const clearBtn = document.getElementById('advice-local-filter-clear-btn');
      if (clearBtn) {
        clearBtn.style.display = String(adviceLocalFilterQuery || '').trim() ? '' : 'none';
      }
      return true;
    }

    function refreshAdvicePanelInPlace(taskArg, nodeArg) {
      if (!adviceExpanded) return;
      const curPanel = document.getElementById('doc-advice-panel');
      if (!curPanel) return;
      const activeEl = document.activeElement;
      if (activeEl && activeEl.id === 'advice-local-filter-input') {
        if (refreshLocalCatalogBodyOnly(taskArg, nodeArg)) return;
      }
      const preserveNewModuleName = activeEl && activeEl.id === 'advice-new-module-name'
        ? String(activeEl.value || '')
        : null;
      const task = taskArg || getActiveTask();
      if (!task || !selectedNodeId) return;
      let node = nodeArg;
      if (!node) {
        const hit = findNodeAndParent(task.nodes, selectedNodeId);
        node = hit ? hit.node : null;
      }
      if (!node) return;
      if (window.__acpPerfCounters) {
        window.__acpPerfCounters.advicePanelRebuildCount += 1;
      }
      curPanel.outerHTML = buildAdvicePanelHtml(task, node);
      if (preserveNewModuleName !== null) {
        const inp = document.getElementById('advice-new-module-name');
        if (inp) {
          inp.value = preserveNewModuleName;
          try { inp.focus(); } catch (_) {}
        }
      }
    }`;
