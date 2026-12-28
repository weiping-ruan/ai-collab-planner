export const SIDEBAR_CONTEXT_MENU_JS = /* js */ `    function closeContextMenu() {
      if (!ctxMenu) return;
      ctxMenu = null;
      const root = document.getElementById('row-ctx-root');
      if (root) root.innerHTML = '';
      document.querySelectorAll('.step-row.ctx-target, .session-head.ctx-target, .session-section-head.ctx-target').forEach(el => el.classList.remove('ctx-target'));
      if (pendingRenderDeferredByMenu) {
        pendingRenderDeferredByMenu = false;
        setTimeout(() => {
          if (!ctxMenu) render();
        }, 0);
      }
    }

    function positionContextMenu(menuEl) {
      if (!menuEl || !menuEl.getBoundingClientRect || !menuEl.style) return;
      const vw = typeof window.innerWidth === 'number' ? window.innerWidth : 360;
      const vh = typeof window.innerHeight === 'number' ? window.innerHeight : 640;
      const rect = menuEl.getBoundingClientRect();
      const clampedX = Math.max(4, Math.min(ctxMenu.x || 0, vw - (rect.width || 190) - 6));
      const clampedY = Math.max(4, Math.min(ctxMenu.y || 0, vh - (rect.height || 260) - 6));
      menuEl.style.left = clampedX + 'px';
      menuEl.style.top = clampedY + 'px';
    }

    function renderGroupContextMenu(root, groups) {
      const gIdx = groups.findIndex(item => item.key === ctxMenu.groupKey);
      const g = gIdx !== -1 ? groups[gIdx] : null;
      if (!g) {
        ctxMenu = null;
        root.innerHTML = '';
        return;
      }
      const targetHead = document.querySelector('.session-head[data-group-key="' + g.key + '"]');
      if (targetHead && targetHead.classList) targetHead.classList.add('ctx-target');

      const task = getActiveTask();
      const icon = (g.groupIcon || (g.isTopic ? '🗂' : '💬')) + ' ';
      const titleLabel = icon + (g.isTopic ? g.title : g.label);
      const canDelete = groups.length > 1;
      const canMoveGroupOut = groups.length > 1;
      const countUnit = ' 条';
      const emptyLabel = g.isTopic ? '空主题' : '空对话';
      const deleteHint = !canDelete ? '至少保留1个' : (g.totalCount > 0 ? (g.totalCount + countUnit) : emptyLabel);
      const subMode = ctxMenu.sub || 'main';
      const backTarget = ctxMenu.parentSub || 'main';
      const overviewRowHtml = \`
        <button class="ctx-item" data-ctx-action="group-open-overview">
          <span>📑 查看总览</span>
        </button>
      \`;
      const buildSyncHint = () => {
        const job = !g.isTopic ? outlineJobsByDialogId[g.key] : null;
        if (job && job.status === 'running') return '⏳ 整理中';
        if (job && job.status === 'queued') return '⏳ 排队中';
        if (job && job.status === 'awaiting_paste') return job.clipboardReadyHint ? '📥 有新回复' : '📥 等贴回';
        if (job && job.status === 'ready') return '✨ 待预览';
        return '补录 / 整理 ▸';
      };
      const dialogGroupsCount = groups.filter(item => !item.isTopic).length;

      let bodyHtml = '';
      if (subMode === 'group-move-task') {
        const otherTasks = (state.tasks || []).filter(t => task && t.id !== task.id && !t.archived);
        const taskItemsHtml = otherTasks.map(t => {
          const pending = (t.nodes || []).filter(n => n.status !== 'done').length;
          return '<button class="ctx-item" data-ctx-action="group-move-to-task" data-task-id="' + escapeHtml(t.id) + '"><span>🗂 ' + escapeHtml(t.title || '未命名任务') + '</span><span class="ctx-hint">' + (pending > 0 ? (pending + ' 待办') : ((t.nodes || []).length + ' 条')) + '</span></button>';
        }).join('');
        bodyHtml = \`
          <button class="ctx-item" data-ctx-action="\${backTarget === 'group-meta' ? 'sub-back-meta' : 'sub-back'}"><span>‹ 返回\${backTarget === 'group-meta' ? '绑定与归属' : '分组菜单'}</span><span class="ctx-hint">跨任务迁移</span></button>
          <div class="ctx-sep"></div>
          \${otherTasks.length ? \`<div class="ctx-sub-list">\${taskItemsHtml}</div><div class="ctx-sep"></div>\` : ''}
          <button class="ctx-item" data-ctx-action="group-create-task">
            <span>＋ 拆分为独立新任务主题…</span>
          </button>
        \`;
      } else if (subMode === 'group-sync') {
        const hasLogSource = Boolean(!g.isTopic && (g.sid || (g.dialog && g.dialog.logFilePath)));
        const outlineItemsHtml = !g.isTopic ? (() => {
          const job = outlineJobsByDialogId[g.key];
          if (job && (job.status === 'running' || job.status === 'queued')) {
            return \`
              <button class="ctx-item" data-ctx-action="group-auto-outline" disabled>
                <span>\${job.status === 'queued' ? '⏳ 已在批量排队等待精算…' : '⏳ AI 正在后台整理中…'}</span>
                <span class="ctx-hint">查看顶栏</span>
              </button>
            \`;
          }
          if (job && job.status === 'awaiting_paste') {
            return \`
              <button class="ctx-item" data-ctx-action="group-paste-outline-relay">
                <span>📥 读取剪贴板并预览整理</span>
                <span class="ctx-hint">\${job.clipboardReadyHint ? '检测到新回复' : '外送回填'}</span>
              </button>
              <button class="ctx-item" data-ctx-action="group-auto-outline" \${(!hasLogSource && (g.totalCount || 0) < 1) ? 'disabled' : ''}>
                <span>✨ 改用本地 AI 整理</span>
                <span class="ctx-hint">后台跑</span>
              </button>
            \`;
          }
          if (job && job.status === 'ready') {
            return \`
              <button class="ctx-item" data-ctx-action="group-open-saved-outline">
                <span>✨ 查看待预览的整理方案</span>
                <span class="ctx-hint">已暂存</span>
              </button>
              <button class="ctx-item" data-ctx-action="group-rerun-outline" \${(!hasLogSource && (g.totalCount || 0) < 1) ? 'disabled' : ''}>
                <span>↻ 重新 Session 整理</span>
                <span class="ctx-hint">重新生成</span>
              </button>
            \`;
          }
          return \`
            <button class="ctx-item" data-ctx-action="group-auto-outline" \${(!hasLogSource && (g.totalCount || 0) < 1) ? 'disabled' : ''}>
              <span>✨ Session 整理</span>
              <span class="ctx-hint">\${hasLogSource ? '补录、分段、重命名' : '分段、重命名'}</span>
            </button>
            <button class="ctx-item" data-ctx-action="group-relay-outline" \${(!hasLogSource && (g.totalCount || 0) < 1) ? 'disabled' : ''}>
              <span>📋↗ 复制整理指令去外部 AI</span>
              <span class="ctx-hint">\${hasLogSource ? '补录并接力' : '接力回填'}</span>
            </button>
          \`;
        })() : '';
        bodyHtml = \`
          <button class="ctx-item" data-ctx-action="sub-back"><span>‹ 返回分组菜单</span><span class="ctx-hint">对话同步与整理</span></button>
          <div class="ctx-sep"></div>
          \${hasLogSource ? \`
            <button class="ctx-item" data-ctx-action="group-sync-prompts">
              <span>⬇ 从原文件补录我的指令</span>
              <span class="ctx-hint">去重增量</span>
            </button>
          \` : ''}
          \${outlineItemsHtml}
          \${hasLogSource ? \`
            <button class="ctx-item" data-ctx-action="group-read-log">
              <span>📖 格式化阅读本地对话</span>
            </button>
          \` : ''}
          \${dialogGroupsCount >= 2 ? \`
            <div class="ctx-sep"></div>
            <button class="ctx-item" data-ctx-action="group-batch-organize">
              <span>⚡ 批量补录 / AI 整理多个对话…</span>
              <span class="ctx-hint">\${dialogGroupsCount} 个对话</span>
            </button>
          \` : ''}
        \`;
      } else if (subMode === 'group-meta') {
        bodyHtml = \`
          <button class="ctx-item" data-ctx-action="sub-back"><span>‹ 返回分组菜单</span><span class="ctx-hint">绑定与归属设置</span></button>
          <div class="ctx-sep"></div>
          \${!g.isTopic ? \`
            <button class="ctx-item" data-ctx-action="group-edit-sid">
              <span>🔑 设置对话编号</span>
              <span class="ctx-hint">\${g.sid ? '#' + escapeHtml(g.sid.slice(0, 6)) : '未绑定'}</span>
            </button>
          \` : ''}
          \${(!g.isTopic && g.sid) ? \`
            <button class="ctx-item" data-ctx-action="group-copy-sid">
              <span>📋 复制对话编号</span>
              <span class="ctx-hint">#\${escapeHtml(g.sid.slice(0, 6))}</span>
            </button>
          \` : ''}
          \${(!g.isTopic && g.sid) ? \`
            <button class="ctx-item" data-ctx-action="group-resume-cli">
              <span>💻 在终端用 CLI 接续</span>
              <span class="ctx-hint">#\${escapeHtml(g.sid.slice(0, 6))}</span>
            </button>
          \` : ''}
          <div class="ctx-sep"></div>
          <button class="ctx-item" data-ctx-action="sub-group-move-task" \${canMoveGroupOut ? '' : 'disabled'}>
            <span>⇄ 移至其他任务主题</span>
            <span class="ctx-hint">\${canMoveGroupOut ? '▸' : '唯一分组'}</span>
          </button>
        \`;
      } else if (g.isArchived) {
        const metaHint = g.isTopic ? '迁移 ▸' : ((g.sid ? ('#' + g.sid.slice(0, 6)) : '未绑 ID') + ' ▸');
        bodyHtml = \`
          \${overviewRowHtml}
          \${(!g.isTopic && g.sid) ? \`
            <button class="ctx-item" data-ctx-action="group-jump-client" title="\${escapeHtml(getClientJumpTooltipClient(g.aiTool, g.sid))}">
              <span>↗ 去原工具打开</span>
              <span class="ctx-hint">Antigravity</span>
            </button>
          \` : ''}
          \${!g.isTopic ? \`
            <button class="ctx-item" data-ctx-action="sub-group-sync">
              <span>✨ 对话同步与整理</span>
              <span class="ctx-hint">\${escapeHtml(buildSyncHint())}</span>
            </button>
          \` : ''}
          <button class="ctx-item" data-ctx-action="group-unarchive">
            <span>📤 取消归档（恢复主列表）</span>
          </button>
          <button class="ctx-item" data-ctx-action="group-rename">
            <span>\${g.isTopic ? '✎ 重命名' : '✎ 命名 / 改名'}</span>
            \${g.isTopic ? '<span class="ctx-hint">双击</span>' : ''}
          </button>
          \${!g.isTopic ? \`
            <button class="ctx-item" data-ctx-action="sub-group-meta">
              <span>⚙ 绑定与归属设置</span>
              <span class="ctx-hint">\${escapeHtml(metaHint)}</span>
            </button>
          \` : ''}
          <div class="ctx-sep"></div>
          <button class="ctx-item danger" data-ctx-action="group-delete" \${canDelete ? '' : 'disabled'}>
            <span>\${g.isTopic ? '🗑 仅从本软件删除草稿箱' : '🗑 仅从本软件删除记录'}</span>
            <span class="ctx-hint">\${escapeHtml(deleteHint)}</span>
          </button>
        \`;
      } else {
        const activeGroups = groups.filter(x => !x.isArchived);
        const activeIdx = activeGroups.findIndex(x => x.key === g.key);
        const clientArchivedKeys = getClientArchivedGroupKeys(task);
        const metaHint = g.isTopic
          ? '迁移 ▸'
          : ((g.sid ? ('#' + escapeHtml(g.sid.slice(0, 6))) : '未绑 ID') + ' ▸');
        const addRowHtml = g.isTopic
          ? \`<button class="ctx-item" data-ctx-action="group-add-step"><span>＋ 在此新建草稿</span></button>\`
          : \`<button class="ctx-item" data-ctx-action="group-add-section" title="在此对话新建分段，方便整理长对话脉络"><span>📂 新建分段</span></button>\`;
        const archiveRowHtml = \`
          <button class="ctx-item" data-ctx-action="group-archive">
            <span>\${g.isTopic ? '📦 归档草稿箱' : '📦 归档此对话'}</span>
            <span class="ctx-hint">\${escapeHtml(g.totalCount > 0 ? (g.totalCount + countUnit) : '移入底部')}</span>
          </button>
        \`;
        const batchArchiveRowsHtml = (clientArchivedKeys.length > 0 || dialogGroupsCount >= 2)
          ? \`
            <div class="ctx-sep"></div>
            \${dialogGroupsCount >= 2 ? \`
              <button class="ctx-item" data-ctx-action="group-batch-organize" title="勾选当前主题下多个对话，一次性批量补录、Session 整理或一键归档">
                <span>⚡ 批量补录 / AI 整理多个对话…</span>
                <span class="ctx-hint">\${dialogGroupsCount} 个对话</span>
              </button>
            \` : ''}
            \${clientArchivedKeys.length > 0 ? \`
              <button class="ctx-item" data-ctx-action="group-archive-client-archived" title="把在原 AI 工具中已归档的所有对话批量收进底部抽屉（不影响原工具）">
                <span>🗂 批量归档原工具已归档对话</span>
                <span class="ctx-hint">\${clientArchivedKeys.length} 个</span>
              </button>
            \` : ''}
          \`
          : '';
        bodyHtml = g.isTopic ? \`
          \${overviewRowHtml}
          \${addRowHtml}
          <button class="ctx-item" data-ctx-action="group-rename">
            <span>✎ 重命名</span>
            <span class="ctx-hint">双击</span>
          </button>
          <div class="ctx-sep"></div>
          <div class="ctx-quick-bar cols-3">
            <button class="ctx-mini-btn" data-ctx-action="group-move-top" \${activeIdx <= 0 ? 'disabled' : ''} title="将此草稿箱置顶">⤒ 置顶</button>
            <button class="ctx-mini-btn" data-ctx-action="group-move-up" \${activeIdx <= 0 ? 'disabled' : ''} title="上移草稿箱">↑ 上移</button>
            <button class="ctx-mini-btn" data-ctx-action="group-move-down" \${activeIdx >= activeGroups.length - 1 ? 'disabled' : ''} title="下移草稿箱">↓ 下移</button>
          </div>
          <button class="ctx-item" data-ctx-action="group-archive">
            <span>📦 归档草稿箱</span>
            <span class="ctx-hint">\${escapeHtml(g.totalCount > 0 ? (g.totalCount + countUnit) : '移入底部')}</span>
          </button>
          <div class="ctx-sep"></div>
          <button class="ctx-item danger" data-ctx-action="group-delete" \${canDelete ? '' : 'disabled'}>
            <span>🗑 仅从本软件删除草稿箱</span>
            <span class="ctx-hint">\${escapeHtml(deleteHint)}</span>
          </button>
        \` : \`
          \${overviewRowHtml}
          \${g.sid ? \`
            <button class="ctx-item" data-ctx-action="group-jump-client" title="\${escapeHtml(getClientJumpTooltipClient(g.aiTool, g.sid))}">
              <span>↗ 去原工具打开</span>
              <span class="ctx-hint">Antigravity</span>
            </button>
          \` : ''}
          \${addRowHtml}
          <button class="ctx-item" data-ctx-action="sub-group-sync">
            <span>✨ 对话同步与整理</span>
            <span class="ctx-hint">\${escapeHtml(buildSyncHint())}</span>
          </button>
          <button class="ctx-item" data-ctx-action="group-rename">
            <span>✎ 命名 / 改名</span>
          </button>
          <button class="ctx-item" data-ctx-action="sub-group-meta">
            <span>⚙ 绑定与归属设置</span>
            <span class="ctx-hint">\${metaHint}</span>
          </button>
          <div class="ctx-sep"></div>
          \${archiveRowHtml}
          \${batchArchiveRowsHtml}
          <div class="ctx-sep"></div>
          <button class="ctx-item danger" data-ctx-action="group-delete" \${canDelete ? '' : 'disabled'}>
            <span>🗑 仅从本软件删除记录</span>
            <span class="ctx-hint">\${escapeHtml(deleteHint)}</span>
          </button>
        \`;
      }

      root.innerHTML = \`
        <div id="row-context-menu" class="ctx-menu" data-group-key="\${escapeHtml(g.key)}" style="left:\${Math.max(4, ctxMenu.x || 0)}px; top:\${Math.max(4, ctxMenu.y || 0)}px;">
          <div class="ctx-head" title="\${escapeHtml(titleLabel)}">\${escapeHtml(titleLabel)}</div>
          \${bodyHtml}
        </div>
      \`;
      positionContextMenu(document.getElementById('row-context-menu'));
    }

    function renderSectionContextMenu(root, groups) {
      const g = groups.find(item => item.key === ctxMenu.groupKey);
      const rawSections = (!g || g.isTopic || !g.dialog || !Array.isArray(g.dialog.sections)) ? [] : g.dialog.sections;
      const secIdx = rawSections.findIndex(s => s.id === ctxMenu.sectionId);
      const sec = secIdx !== -1 ? rawSections[secIdx] : null;
      if (!g || !sec) {
        ctxMenu = null;
        root.innerHTML = '';
        return;
      }
      const targetSecHead = document.querySelector('.session-section-head[data-group-key="' + g.key + '"][data-section-id="' + sec.id + '"]');
      if (targetSecHead && targetSecHead.classList) targetSecHead.classList.add('ctx-target');

      const secEntryCount = (g.allEntries || []).filter(e => e.node.sectionId === sec.id).length;
      const bodyHtml = \`
        <button class="ctx-item" data-ctx-action="section-rename">
          <span>✎ 重命名分段</span>
          <span class="ctx-hint">双击</span>
        </button>
        <div class="ctx-sep"></div>
        <div class="ctx-quick-bar cols-3">
          <button class="ctx-mini-btn" data-ctx-action="section-move-top" \${secIdx <= 0 ? 'disabled' : ''} title="将此分段置顶">⤒ 置顶</button>
          <button class="ctx-mini-btn" data-ctx-action="section-move-up" \${secIdx <= 0 ? 'disabled' : ''} title="上移分段">↑ 上移</button>
          <button class="ctx-mini-btn" data-ctx-action="section-move-down" \${secIdx >= rawSections.length - 1 ? 'disabled' : ''} title="下移分段">↓ 下移</button>
        </div>
        <div class="ctx-sep"></div>
        <button class="ctx-item" data-ctx-action="section-dissolve">
          <span>🫧 解散此分段（轮次保留原位）</span>
          <span class="ctx-hint">原位保留</span>
        </button>
        <button class="ctx-item danger" data-ctx-action="section-delete">
          <span>🗑 删除此分段</span>
          <span class="ctx-hint">\${secEntryCount > 0 ? (secEntryCount + ' 轮') : '空分段'}</span>
        </button>
      \`;
      root.innerHTML = \`
        <div id="row-context-menu" class="ctx-menu" data-group-key="\${escapeHtml(g.key)}" data-section-id="\${escapeHtml(sec.id)}" style="left:\${Math.max(4, ctxMenu.x || 0)}px; top:\${Math.max(4, ctxMenu.y || 0)}px;">
          <div class="ctx-head" title="\${escapeHtml(sec.title)}">📂 \${escapeHtml(sec.title)}</div>
          \${bodyHtml}
        </div>
      \`;
      positionContextMenu(document.getElementById('row-context-menu'));
    }

    function renderContextMenu() {
      const root = document.getElementById('row-ctx-root');
      if (!root) return;
      document.querySelectorAll('.step-row.ctx-target, .session-head.ctx-target, .session-section-head.ctx-target').forEach(el => el.classList.remove('ctx-target'));
      if (!ctxMenu) {
        root.innerHTML = '';
        return;
      }
      const task = getActiveTask();
      if (!task) {
        ctxMenu = null;
        root.innerHTML = '';
        return;
      }
      const { groups, groupMap, map } = indexSessionGroups(task);
      if (ctxMenu.kind === 'group') {
        renderGroupContextMenu(root, groups);
        return;
      }
      if (ctxMenu.kind === 'section') {
        renderSectionContextMenu(root, groups);
        return;
      }
      if (!ctxMenu.nodeId) {
        ctxMenu = null;
        root.innerHTML = '';
        return;
      }
      const entry = map.get(ctxMenu.nodeId);
      if (!entry) {
        ctxMenu = null;
        root.innerHTML = '';
        return;
      }
      const { node, treeNum, groupKey, parentIdInGroup, siblingIndex, isFirstInGroup, isLastInGroup } = entry;
      const g = groupMap.get(groupKey);
      const isTopicGroup = Boolean(g && g.isTopic);
      const hasPrompt = !!(node.promptText && node.promptText.trim()) || getNodeAttachmentsByScope(node, 'prompt').length > 0;
      const hasCustomTitle = !!(node.title && node.title.trim());
      const alreadySoleDialog = Boolean(entry.dialog && resolveGroupKind(entry.dialog) === 'dialog' && g && g.totalCount === 1);
      const copyLabel = '📋 复制本步指令';
      const titleLabel = '#' + treeNum + ' · ' + getNodeDisplayTitle(node);
      const subMode = ctxMenu.sub || 'main';
      const otherTasks = (state.tasks || []).filter(t => t.id !== task.id && !t.archived);

      const targetRow = document.querySelector('.step-row[data-node-id="' + node.id + '"]');
      if (targetRow && targetRow.classList) targetRow.classList.add('ctx-target');

      let bodyHtml = '';
      if (subMode === 'move-dialog') {
        const dlgItemsHtml = groups
          .filter(gg => !gg.isArchived || gg.key === groupKey)
          .map(gg => {
            const isCur = gg.key === groupKey;
            const icon = (gg.groupIcon || '💬') + ' ';
            const unit = gg.isTopic ? '待办' : '步';
            const ggName = gg.isTopic ? gg.title : gg.label;
            return '<button class="ctx-item' + (isCur ? ' active-opt' : '') + '" data-ctx-action="move-to-dialog" data-dialog-id="' + escapeHtml(gg.id) + '"' + (isCur ? ' disabled' : '') + '><span>' + icon + escapeHtml(ggName) + '</span><span class="ctx-hint">' + (isCur ? '当前' : (gg.entries.length + unit)) + '</span></button>';
          }).join('');
        bodyHtml = \`
          <button class="ctx-item" data-ctx-action="sub-back"><span>‹ 返回主菜单</span><span class="ctx-hint">本任务内迁移</span></button>
          <div class="ctx-sep"></div>
          <div class="ctx-sub-list">\${dlgItemsHtml}</div>
          <div class="ctx-sep"></div>
          <button class="ctx-item" data-ctx-action="move-to-new-topic">
            <span>🗂 新建待办分组并移入</span>
          </button>
          <button class="ctx-item" data-ctx-action="move-to-clean-dialog" \${alreadySoleDialog ? 'disabled' : ''}>
            <span>💬 新建 Session 对话框并移入</span>
          </button>
        \`;
      } else if (subMode === 'move-task') {
        const taskItemsHtml = otherTasks.map(ot => {
          ensureTaskDialogsClient(ot);
          const otDialogs = ot.dialogs || [];
          const pending = (ot.nodes || []).filter(n => n.status !== 'done').length;
          const hintText = (pending > 0 ? (pending + '待办') : ((ot.nodes || []).length + '条')) + (otDialogs.length > 1 || resolveGroupKind(otDialogs[0]) !== 'topic' ? ' ▸' : '');
          const soleTopic = otDialogs.length === 1 && resolveGroupKind(otDialogs[0]) === 'topic';
          if (soleTopic) {
            return '<button class="ctx-item" data-ctx-action="move-to-task" data-task-id="' + escapeHtml(ot.id) + '" data-dialog-id="' + escapeHtml(otDialogs[0].id) + '"><span>🗂 ' + escapeHtml(ot.title || '未命名任务') + '</span><span class="ctx-hint">' + escapeHtml(hintText) + '</span></button>';
          }
          return '<button class="ctx-item" data-ctx-action="sub-move-task-target" data-task-id="' + escapeHtml(ot.id) + '"><span>🗂 ' + escapeHtml(ot.title || '未命名任务') + '</span><span class="ctx-hint">' + escapeHtml(hintText) + '</span></button>';
        }).join('');
        bodyHtml = \`
          <button class="ctx-item" data-ctx-action="sub-back"><span>‹ 返回主菜单</span><span class="ctx-hint">移至任务主题</span></button>
          <div class="ctx-sep"></div>
          \${otherTasks.length ? \`<div class="ctx-sub-list">\${taskItemsHtml}</div><div class="ctx-sep"></div>\` : ''}
          <button class="ctx-item" data-ctx-action="move-to-new-task">
            <span>＋ 新建任务主题并移入…</span>
          </button>
        \`;
      } else if (subMode === 'move-task-target') {
        const targetTask = otherTasks.find(t => t.id === ctxMenu.targetTaskId);
        if (!targetTask) {
          ctxMenu.sub = 'move-task';
          renderContextMenu();
          return;
        }
        ensureTaskDialogsClient(targetTask);
        const targetDialogs = (targetTask.dialogs || []).filter(d => !d.archived);
        const hasTopicGroup = targetDialogs.some(d => resolveGroupKind(d) === 'topic');
        const dlgTargetHtml = targetDialogs.map(td => {
          const icon = getGroupDisplayIcon(td) + ' ';
          const tdKind = resolveGroupKind(td);
          const count = (targetTask.nodes || []).filter(n => n.dialogId === td.id).length;
          return '<button class="ctx-item" data-ctx-action="move-to-task" data-task-id="' + escapeHtml(targetTask.id) + '" data-dialog-id="' + escapeHtml(td.id) + '"><span>' + icon + escapeHtml(getDialogDisplayLabel(td)) + '</span><span class="ctx-hint">' + count + (tdKind === 'topic' ? '待办' : '步') + '</span></button>';
        }).join('');
        bodyHtml = \`
          <button class="ctx-item" data-ctx-action="sub-move-task"><span>‹ 返回任务列表</span><span class="ctx-hint">\${escapeHtml((targetTask.title || '').slice(0, 10))}</span></button>
          <div class="ctx-sep"></div>
          \${!hasTopicGroup ? \`
            <button class="ctx-item" data-ctx-action="move-to-task" data-task-id="\${escapeHtml(targetTask.id)}" data-dialog-id="">
              <span>📥 放入草稿箱（不打扰对话）</span>
            </button>
            <div class="ctx-sep"></div>
          \` : ''}
          <div class="ctx-sub-list">\${dlgTargetHtml}</div>
        \`;
      } else {
        const canOpenMoveDialog = groups.length > 1 || !alreadySoleDialog;
        let canSplitSectionHere = false;
        let canMoveToTail = false;
        let splitHint = '阶段切分';
        if (!isTopicGroup) {
          if (parentIdInGroup) {
            splitHint = '仅顶层需求';
          } else if (!g || !g.sections || g.sections.length === 0) {
            canSplitSectionHere = true;
          } else if (!entry.sectionId) {
            canSplitSectionHere = true;
            splitHint = '顺延转分段';
          } else {
            const curSecRoots = (g.allEntries || []).filter(e => e.depth === 0 && e.node.sectionId === node.sectionId);
            const splitPos = curSecRoots.findIndex(e => e.node.id === node.id);
            canSplitSectionHere = splitPos > 0;
            canMoveToTail = true;
            if (!canSplitSectionHere) splitHint = '已是段首';
          }
        }
        bodyHtml = isTopicGroup ? \`
          <button class="ctx-item" data-ctx-action="rename-node">
            <span>✎ 重命名短标题</span>
          </button>
          <button class="ctx-item" data-ctx-action="copy-row-prompt" \${hasPrompt ? '' : 'disabled'}>
            <span>\${copyLabel}</span>
          </button>
          \${hasCustomTitle ? \`
            <button class="ctx-item" data-ctx-action="clear-node-title">
              <span>🏷 清空标题（恢复首行）</span>
            </button>
          \` : ''}
          <button class="ctx-item danger" data-ctx-action="delete-node">
            <span>🗑 删除此草稿</span>
          </button>
        \` : \`
          <button class="ctx-item" data-ctx-action="open-node-detail">
            <span>👁 查看详情</span>
          </button>
          <button class="ctx-item" data-ctx-action="copy-row-prompt" \${hasPrompt ? '' : 'disabled'}>
            <span>📋 复制本轮原文</span>
          </button>
          <button class="ctx-item" data-ctx-action="rename-node">
            <span>✎ 重命名短标题</span>
          </button>
          \${hasCustomTitle ? \`
            <button class="ctx-item" data-ctx-action="clear-node-title">
              <span>🏷 恢复默认首行标题</span>
            </button>
          \` : ''}
          \${(!parentIdInGroup || canMoveToTail) ? \`
            <div class="ctx-sep"></div>
            \${!parentIdInGroup ? \`
              <button class="ctx-item" data-ctx-action="split-section-here" \${canSplitSectionHere ? '' : 'disabled'}>
                <span>✂ 从此轮切分新分段</span>
                <span class="ctx-hint">\${escapeHtml(splitHint)}</span>
              </button>
            \` : ''}
            \${canMoveToTail ? \`
              <button class="ctx-item" data-ctx-action="release-from-section">
                <span>↳ 移出当前分段</span>
              </button>
            \` : ''}
          \` : ''}
          <div class="ctx-sep"></div>
          <button class="ctx-item danger" data-ctx-action="delete-node">
            <span>🗑 删除此轮记录</span>
          </button>
        \`;
      }

      root.innerHTML = \`
        <div id="row-context-menu" class="ctx-menu" data-node-id="\${escapeHtml(node.id)}" style="left:\${Math.max(4, ctxMenu.x || 0)}px; top:\${Math.max(4, ctxMenu.y || 0)}px;">
          <div class="ctx-head" title="\${escapeHtml(titleLabel)}">\${escapeHtml(titleLabel)}</div>
          \${bodyHtml}
        </div>
      \`;

      positionContextMenu(document.getElementById('row-context-menu'));
    }

    function executeStepCommand(task, nodeId, command, payload) {
      if (!task || !nodeId || !command) return;
      const found = findNodeAndParent(task.nodes, nodeId);
      if (!found) return;
      const { node } = found;

      if (command === 'open-node-detail') {
        openNodeDetailFromSidebar(task, node.id);
      } else if (command === 'open-node-new-tab') {
        vscode.postMessage({ type: 'openInEditor', nodeId: node.id, taskId: task.id, openInNewTab: true, preserveFocus: false });
      } else if (command === 'open-node-split') {
        vscode.postMessage({ type: 'openInEditor', nodeId: node.id, taskId: task.id, openInSplit: true, preserveFocus: false });
      } else if (command === 'indent-step') {
        if (indentNodeInGroup(task, node.id)) persist();
      } else if (command === 'outdent-step') {
        if (wouldOutdentIncreaseTopLevelTodosClient(task, node.id) && guardTopLevelTodoAddClient(task, {
          intentLabel: '准备调整草稿层级',
          canAttachAsChild: false
        })) {
          return;
        }
        if (outdentNodeInGroup(task, node.id)) persist();
      } else if (command === 'move-step-up') {
        if (moveStepWithinGroup(task, node.id, -1)) persist();
      } else if (command === 'move-step-down') {
        if (moveStepWithinGroup(task, node.id, 1)) persist();
      } else if (command === 'copy-row-prompt') {
        const contextEntries = getPromptContextEntriesClient(task, node, 'prompt', {});
        const effectiveAttCount = contextEntries.filter(e => !e.excluded && !e.invalid).length;
        if (!(node.promptText || '').trim() && effectiveAttCount === 0) {
          showToast('本轮原文与附件皆为空');
          return;
        }
        const ownerDlg = node.dialogId ? ((task.dialogs || []).find(d => d && d.id === node.dialogId) || null) : null;
        const isSessionTurn = Boolean(ownerDlg && resolveGroupKind(ownerDlg) !== 'topic');
        const shouldAutoLock = !isSessionTurn && !node.isSentLocked && node.status === 'draft';
        const msgSuffix = effectiveAttCount > 0 ? '（含终端附件路径）' : '';
        const expandedRefs = resolvePromptWithRefsForAiClient(node.promptText || '', node, state && state.tasks, 'prompt');
        const finalText = appendAttachmentsForTerminal(expandedRefs, node, 'prompt', { task });
        copyText(finalText, (shouldAutoLock ? '已复制指令并标为已发' : (isSessionTurn ? '已复制本轮原文' : '已复制本步指令')) + msgSuffix);
        if (shouldAutoLock) {
          node.isSentLocked = true;
          node.status = 'waiting';
          node.sentCardCollapsed = false;
          persist();
        }
      } else if (command === 'copy-node-id') {
        copyText(node.id, '🔗 已复制需求 ID（到其他需求编辑框粘贴即可生成关联超链）');
      } else if (command === 'grow-deepen') {
        ensureFlatNodes(task);
        const { groupMap, map } = indexSessionGroups(task);
        const entry = map.get(node.id);
        const g = entry ? groupMap.get(entry.groupKey) : null;
        const child = inheritDeepenMaterials(node, (g && g.isTopic) ? '' : (entry ? entry.effSid : ''));
        node.collapsed = false;
        const subIds = g ? getSubtreeIdsFromEntries(g.allEntries, node.id) : [node.id];
        const lastId = subIds[subIds.length - 1];
        const lastIdx = task.nodes.findIndex(n => n.id === lastId);
        if (lastIdx !== -1) task.nodes.splice(lastIdx + 1, 0, child);
        else task.nodes.push(child);
        persist(true);
        notifySelection(child.id, true);
      } else if (command === 'grow-bundle') {
        ensureFlatNodes(task);
        const { groupMap, map } = indexSessionGroups(task);
        const entry = map.get(node.id);
        const g = entry ? groupMap.get(entry.groupKey) : null;
        const isTopic = Boolean(g && g.isTopic);
        if (isTopic && !(entry && entry.parentIdInGroup) && guardTopLevelTodoAddClient(task, {
          intentLabel: '准备新增同级草稿',
          dialogId: node.dialogId || ''
        })) {
          return;
        }
        const sib = createClientNode({
          title: '',
          parentId: node.parentId || '',
          growthKind: isTopic ? 'main' : 'bundle',
          status: 'draft',
          dialogId: node.dialogId || '',
          ...(!isTopic && node.sectionId ? { sectionId: node.sectionId } : {}),
          dialogMode: isTopic ? 'inherit' : (node.dialogMode || 'inherit'),
          sessionId: isTopic ? '' : ((entry && entry.effSid) || node.sessionId || task.rootSessionId || ''),
          dependsOnId: ''
        });
        const subIds = g ? getSubtreeIdsFromEntries(g.allEntries, node.id) : [node.id];
        const lastId = subIds[subIds.length - 1];
        const lastIdx = task.nodes.findIndex(n => n.id === lastId);
        if (lastIdx !== -1) task.nodes.splice(lastIdx + 1, 0, sib);
        else task.nodes.push(sib);
        persist(true);
        notifySelection(sib.id, true);
      } else if (command === 'grow-bundle-outside-section') {
        const { map } = indexSessionGroups(task);
        const entry = map.get(node.id);
        const gKey = (entry && entry.groupKey) || node.dialogId || '';
        if (gKey && node.sectionId) {
          addPlainStepAfterSectionClient(task, gKey, node.sectionId);
        }
      } else if (command === 'split-section-here') {
        const res = splitSectionAtNodeClient(task, node.id);
        if (res && res.createdSection) {
          setGroupExpandedState(res.dialog.id, true, task, true);
          persist(true);
          openSectionInlineRename(res.dialog.id, res.createdSection.id);
          showToast('✂ 已切分新需求分段「' + res.createdSection.title + '」');
        }
      } else if (command === 'release-from-section') {
        if (releaseNodeFromSectionClient(task, node.id)) {
          persist();
          showToast('↳ 已移出需求组，保留为独立需求条');
        }
      } else if (command === 'move-to-clean-dialog' || command === 'move-to-new-topic') {
        const toTopic = command === 'move-to-new-topic';
        if (toTopic && node.status !== 'done') {
          const { groupMap, map } = indexSessionGroups(task);
          const entry = map.get(node.id);
          const g = entry ? groupMap.get(entry.groupKey) : null;
          const wasCounted = Boolean(g && g.isTopic && !g.isArchived && entry && !entry.parentIdInGroup);
          if (!wasCounted && guardTopLevelTodoAddClient(task, {
            intentLabel: '准备移出为独立草稿',
            canAttachAsChild: false
          })) {
            return;
          }
        }
        const newDlg = moveSubtreeToNewDialogClient(task, node.id, toTopic ? 'topic' : 'dialog', '');
        if (newDlg) {
          setGroupExpandedState(newDlg.id, true, task, true);
          persist();
          showToast(toTopic ? ('🗂 已移入新草稿箱「' + getDialogDisplayLabel(newDlg) + '」') : '💬 已移入新对话');
        }
      } else if (command === 'move-to-dialog') {
        const targetDlgId = payload && payload.dialogId;
        if (targetDlgId && targetDlgId !== node.dialogId) {
          if (wouldMoveStepIncreaseTopLevelTodosClient(task, node.id, '', 'after', targetDlgId) && guardTopLevelTodoAddClient(task, {
            intentLabel: '准备移入草稿箱',
            canAttachAsChild: false
          })) {
            return;
          }
          ensureFlatNodes(task);
          ensureTaskDialogsClient(task);
          moveNodeToDialog(task, node.id, targetDlgId);
          setGroupExpandedState(targetDlgId, true, task, node.id !== selectedNodeId);
          persist();
          const targetDlg = (task.dialogs || []).find(d => d.id === targetDlgId);
          showToast('⇄ 已移至「' + (targetDlg ? getDialogDisplayLabel(targetDlg) : '目标分组') + '」');
        }
      } else if (command === 'move-to-task') {
        const targetTaskId = payload && payload.taskId;
        const targetDlgId = payload && payload.dialogId;
        const targetTask = targetTaskId ? (state.tasks || []).find(t => t.id === targetTaskId) : null;
        if (!targetTask || targetTask.id === task.id) return;
        const resolvedTargetDlg = targetDlgId
          ? (targetTask.dialogs || []).find(d => d.id === targetDlgId)
          : findOrCreateClientTopicInbox(targetTask);
        if (resolvedTargetDlg && !resolvedTargetDlg.archived && resolveGroupKind(resolvedTargetDlg) === 'topic' && node.status !== 'done') {
          if (getTopLevelTodoLimitStatusClient(targetTask, state, 1).wouldExceed) {
            showToast('⛔ 目标主题「' + (targetTask.title || '目标任务') + '」草稿箱已有 ' + getTopLevelTodoLimitStatusClient(targetTask, state, 0).count + ' 条草稿（上限 ' + resolveMaxTopLevelTodosClient(state) + ' 条），请先清理或归档再新建');
            return;
          }
        }
        ensureFlatNodes(task);
        const { groupMap, map, list: beforeList } = indexSessionGroups(task);
        const curEntry = map.get(node.id);
        const g = curEntry ? groupMap.get(curEntry.groupKey) : null;
        const movingIds = g ? getSubtreeIdsFromEntries(g.allEntries, node.id) : [node.id];
        const movingSet = new Set(movingIds);
        const oldIdx = beforeList.findIndex(e => e.node.id === node.id);
        const wasSelected = Boolean(selectedNodeId && movingSet.has(selectedNodeId));
        const { movedCount, targetDialog } = moveNodesToTaskClient(task, targetTask, movingIds, targetDlgId || undefined);
        if (movedCount > 0) {
          if (wasSelected) {
            const afterList = indexSessionGroups(task).list;
            const fallback = afterList[oldIdx] || afterList[oldIdx - 1] || afterList[0] || null;
            selectedNodeId = fallback ? fallback.node.id : null;
            persist();
            vscode.postMessage({ type: 'selectNode', nodeId: selectedNodeId, openEditor: false });
          } else {
            persist();
          }
          const tDlgName = targetDialog ? (' · ' + getDialogDisplayLabel(targetDialog)) : '';
          showToast('🗂 已移入「' + (targetTask.title || '目标任务') + tDlgName + '」');
        }
      } else if (command === 'move-to-new-task') {
        ensureFlatNodes(task);
        const { groupMap, map } = indexSessionGroups(task);
        const curEntry = map.get(node.id);
        const g = curEntry ? groupMap.get(curEntry.groupKey) : null;
        const movingIds = g ? getSubtreeIdsFromEntries(g.allEntries, node.id) : [node.id];
        vscode.postMessage({
          type: 'createTaskAndMoveNodes',
          sourceTaskId: task.id,
          nodeIds: movingIds,
          defaultTitleHint: ''
        });
      } else if (command === 'rename-node') {
        openNodeInlineRename(node.id);
      } else if (command === 'clear-node-title') {
        if ((node.title || '').trim()) {
          node.title = '';
          node.updatedAt = Date.now();
          persist();
          showToast('已清空自定义标题，恢复显示正文首行');
        }
      } else if (command === 'delete-node') {
        if (editingTitleNodeId === node.id) editingTitleNodeId = null;
        const hadChildren = (task.nodes || []).some(n => n.parentId === node.id);
        const beforeIdxRes = indexSessionGroups(task);
        const beforeGroup = beforeIdxRes.groupMap.get(node.dialogId || '__default__');
        const deletedIsTopic = Boolean(beforeGroup && beforeGroup.isTopic);
        const deletedDialogId = node.dialogId || '__default__';
        const beforeScopedList = beforeIdxRes.list.filter(e => {
          const g = beforeIdxRes.groupMap.get(e.groupKey);
          return deletedIsTopic ? Boolean(g && g.isTopic) : Boolean(g && !g.isTopic);
        });
        const oldIdx = beforeScopedList.findIndex(e => e.node.id === node.id);
        const wasSelected = selectedNodeId === node.id;
        if (removeNodePreservingChildren(task, node.id)) {
          if (wasSelected) {
            const afterIdxRes = indexSessionGroups(task);
            const afterScopedList = afterIdxRes.list.filter(e => {
              const g = afterIdxRes.groupMap.get(e.groupKey);
              return deletedIsTopic ? Boolean(g && g.isTopic) : Boolean(g && !g.isTopic);
            });
            let fallback = afterScopedList[oldIdx] || afterScopedList[oldIdx - 1] || afterScopedList[0] || null;
            if (!deletedIsTopic) {
              const sameDlgAfter = afterScopedList.filter(e => e.groupKey === deletedDialogId);
              if (sameDlgAfter.length > 0 && (!fallback || fallback.groupKey !== deletedDialogId)) {
                fallback = sameDlgAfter[sameDlgAfter.length - 1];
              }
            }
            selectedNodeId = fallback ? fallback.node.id : null;
            persist();
            vscode.postMessage({ type: 'selectNode', nodeId: selectedNodeId, openEditor: false });
          } else {
            persist();
          }
          showToast(deletedIsTopic
            ? (hadChildren ? '已删除草稿（子草稿已上提保留）' : '已删除草稿')
            : (hadChildren ? '已删除需求条（子需求已上提保留）' : '已删除需求条'));
        }
      }
    }

    function executeGroupCommand(task, groupKey, command, payload) {
      if (!task || !groupKey || !command) return;
      ensureFlatNodes(task);
      ensureTaskDialogsClient(task);
      const { groupMap } = indexSessionGroups(task);
      const g = groupMap.get(groupKey);
      const dialogs = task.dialogs || [];
      const dlgIdx = dialogs.findIndex(d => d.id === groupKey);
      const dlg = dlgIdx !== -1 ? dialogs[dlgIdx] : null;
      if (!dlg) return;

      if (command === 'group-open-overview') {
        vscode.postMessage({ type: 'openDialogOverview', groupKey, taskId: task.id, preserveFocus: false });
      } else if (command === 'group-open-overview-new-tab') {
        vscode.postMessage({ type: 'openDialogOverview', groupKey, taskId: task.id, openInNewTab: true, preserveFocus: false });
      } else if (command === 'group-open-overview-split') {
        vscode.postMessage({ type: 'openDialogOverview', groupKey, taskId: task.id, openInSplit: true, preserveFocus: false });
      } else if (command === 'group-jump-client' || command === 'group-resume-cli') {
        vscode.postMessage({
          type: 'jumpClientSession',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          aiTool: dlg.aiTool || '',
          mode: command === 'group-resume-cli' ? 'cli' : 'auto'
        });
      } else if (command === 'group-read-log') {
        vscode.postMessage({
          type: 'openDialogLogReader',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          aiTool: dlg.aiTool || '',
          filePath: dlg.logFilePath || ''
        });
      } else if (command === 'group-sync-prompts') {
        vscode.postMessage({
          type: 'syncDialogPromptsFromLog',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          aiTool: dlg.aiTool || '',
          filePath: dlg.logFilePath || ''
        });
      } else if (command === 'group-batch-organize') {
        enterBatchSelectMode(task, dlg.id);
      } else if (command === 'group-auto-outline') {
        vscode.postMessage({
          type: 'autoOrganizeSessionOutline',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          aiTool: dlg.aiTool || '',
          filePath: dlg.logFilePath || ''
        });
      } else if (command === 'group-open-saved-outline' || command === 'group-paste-outline-relay') {
        vscode.postMessage({
          type: 'openSavedSessionOutline',
          taskId: task.id,
          dialogId: dlg.id
        });
      } else if (command === 'group-relay-outline') {
        vscode.postMessage({
          type: 'startAiExternalRelay',
          aiJobKind: 'outline',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          aiTool: dlg.aiTool || '',
          filePath: dlg.logFilePath || ''
        });
      } else if (command === 'group-rerun-outline') {
        vscode.postMessage({
          type: 'autoOrganizeSessionOutline',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          aiTool: dlg.aiTool || '',
          filePath: dlg.logFilePath || '',
          forceRerun: true
        });
      } else if (command === 'group-add-step') {
        addStepToDialog(task, groupKey);
      } else if (command === 'group-add-section') {
        const createdSec = addSectionToDialogClient(task, groupKey);
        if (createdSec) {
          setGroupExpandedState(groupKey, true, task, true);
          persist(true);
          openSectionInlineRename(groupKey, createdSec.id);
          showToast('📂 已新建需求分段「' + createdSec.title + '」');
        }
      } else if (command === 'group-rename') {
        openGroupInlineEdit(groupKey, 'group-title-input', 'title');
      } else if (command === 'group-edit-sid') {
        const isTopic = resolveGroupKind(dlg) === 'topic';
        openGroupInlineEdit(groupKey, isTopic ? 'group-title-input' : 'group-sid-input', isTopic ? 'title' : 'sid');
      } else if (command === 'group-copy-sid') {
        copyText(dlg.sessionId || '', dlg.sessionId ? '已复制对话编号' : '对话编号为空');
      } else if (command === 'group-move-top') {
        const firstActiveIdx = dialogs.findIndex(d => !d.archived);
        if (firstActiveIdx !== -1 && dlgIdx > firstActiveIdx) {
          dialogs.splice(dlgIdx, 1);
          dialogs.splice(firstActiveIdx, 0, dlg);
          persist();
          showToast('已将分组置顶');
        }
      } else if (command === 'group-move-up') {
        const activeIndices = dialogs.map((d, i) => !d.archived ? i : -1).filter(i => i !== -1);
        const pos = activeIndices.indexOf(dlgIdx);
        if (pos > 0) {
          const prevIdx = activeIndices[pos - 1];
          dialogs.splice(dlgIdx, 1);
          dialogs.splice(prevIdx, 0, dlg);
          persist();
        }
      } else if (command === 'group-move-down') {
        const activeIndices = dialogs.map((d, i) => !d.archived ? i : -1).filter(i => i !== -1);
        const pos = activeIndices.indexOf(dlgIdx);
        if (pos !== -1 && pos < activeIndices.length - 1) {
          const nextIdx = activeIndices[pos + 1];
          dialogs.splice(dlgIdx, 1);
          dialogs.splice(nextIdx, 0, dlg);
          persist();
        }
      } else if (command === 'group-archive') {
        archiveDialogsByKeys(task, [dlg.id], 'single');
      } else if (command === 'group-unarchive') {
        if (dlg.archived) {
          if (resolveGroupKind(dlg) === 'topic') {
            const incomingRoots = (g ? (g.allEntries || []) : []).filter(e => e.depth === 0 && e.node && e.node.status !== 'done').length;
            if (incomingRoots > 0 && guardTopLevelTodoAddClient(task, {
              delta: incomingRoots,
              intentLabel: '准备恢复已归档待办分组（含 ' + incomingRoots + ' 条未完成一级项）',
              canAttachAsChild: false
            })) {
              return;
            }
          }
          delete dlg.archived;
          collapsedGroups.delete(dlg.id);
          expandedSessionGroups.delete(dlg.id);
          manuallyCollapsedSessionGroups.delete(dlg.id);
          expandedArchivedGroups.delete(dlg.id);
          persist();
          showToast('📤 已恢复「' + getDialogDisplayLabel(dlg) + '」到活跃列表');
        }
      } else if (command === 'group-archive-client-archived') {
        const keys = getClientArchivedGroupKeys(task);
        if (keys.length > 0) {
          archiveDialogsByKeys(task, keys, 'batch-client');
        }
      } else if (command === 'group-set-topic' || command === 'group-set-dialog' || command === 'group-set-clean') {
        const nextKind = command === 'group-set-topic' ? 'topic' : 'dialog';
        if (nextKind === 'topic' && resolveGroupKind(dlg) !== 'topic' && !dlg.archived) {
          const incomingRoots = (g ? (g.allEntries || []) : []).filter(e => e.depth === 0 && e.node && e.node.status !== 'done').length;
          if (incomingRoots > 0 && guardTopLevelTodoAddClient(task, {
            delta: incomingRoots,
            intentLabel: '准备将该 Session 转为待办（含 ' + incomingRoots + ' 条未完成一级项）',
            canAttachAsChild: false
          })) {
            return;
          }
        }
        dlg.kind = nextKind;
        dlg.isNew = false;
        if (nextKind === 'topic') {
          dlg.sessionId = '';
          delete dlg.sections;
          if (!(dlg.title || '').trim()) {
            dlg.title = nextClientDialogTitle(task.dialogs || [], 'topic');
          }
        } else {
          delete dlg.title;
        }
        (task.nodes || []).forEach(n => {
          if (n.dialogId === dlg.id) {
            n.dialogMode = 'inherit';
            n.sessionId = nextKind === 'topic' ? '' : dlg.sessionId;
            if (nextKind === 'topic') delete n.sectionId;
          }
        });
        persist();
        const label = nextKind === 'topic' ? '🗂 待办（不绑 Session）' : '💬 Session 对话框';
        showToast('已转换为 ' + label);
      } else if (command === 'group-move-to-task') {
        const targetTaskId = payload && payload.taskId;
        const targetTask = targetTaskId ? (state.tasks || []).find(t => t.id === targetTaskId) : null;
        if (!targetTask || targetTask.id === task.id) return;
        const movingIds = new Set((task.nodes || []).filter(n => n.dialogId === dlg.id).map(n => n.id));
        const { movedGroup } = moveGroupToTaskClient(task, targetTask, dlg.id);
        if (movedGroup) {
          if (selectedNodeId && movingIds.has(selectedNodeId)) {
            const afterList = indexSessionGroups(task).list;
            selectedNodeId = afterList[0] ? afterList[0].node.id : null;
            persist();
            vscode.postMessage({ type: 'selectNode', nodeId: selectedNodeId, openEditor: false });
          } else {
            persist();
          }
          showToast('⇄ 已将「' + getDialogDisplayLabel(movedGroup) + '」移入「' + (targetTask.title || '目标任务') + '」');
        }
      } else if (command === 'group-create-task') {
        if (dialogs.length <= 1) {
          showToast('唯一分组不可拆出');
          return;
        }
        vscode.postMessage({
          type: 'createTaskAndMoveGroup',
          sourceTaskId: task.id,
          groupKey: dlg.id,
          defaultTitleHint: resolveGroupKind(dlg) === 'topic' ? (dlg.title || '') : ''
        });
      } else if (command === 'group-delete') {
        if (dialogs.length <= 1) {
          showToast('任务至少保留 1 个分组');
          return;
        }
        const nodeCount = g ? (g.allEntries || g.entries || []).length : (task.nodes || []).filter(n => n.dialogId === dlg.id).length;
        if (nodeCount === 0) {
          task.dialogs = dialogs.filter(d => d.id !== dlg.id);
          collapsedGroups.delete(dlg.id);
          expandedSessionGroups.delete(dlg.id);
          manuallyCollapsedSessionGroups.delete(dlg.id);
          if (editingGroupKey === dlg.id) editingGroupKey = null;
          persist();
          showToast(resolveGroupKind(dlg) === 'topic' ? '已删除空草稿箱' : '已删除空对话');
        } else {
          vscode.postMessage({
            type: 'confirmDeleteDialog',
            taskId: task.id,
            dialogId: dlg.id,
            dialogTitle: getDialogDisplayLabel(dlg),
            nodeCount
          });
        }
      }
    }

    function executeSectionCommand(task, groupKey, sectionId, command) {
      if (!task || !groupKey || !sectionId || !command) return;
      ensureFlatNodes(task);
      ensureTaskDialogsClient(task);
      const dlg = (task.dialogs || []).find(d => d.id === groupKey);
      if (!dlg || !Array.isArray(dlg.sections)) return;
      const sec = dlg.sections.find(s => s.id === sectionId);
      if (!sec) return;

      if (command === 'section-add-step') {
        addStepToDialog(task, groupKey, sectionId);
      } else if (command === 'section-add-plain-after') {
        addPlainStepAfterSectionClient(task, groupKey, sectionId);
      } else if (command === 'section-rename') {
        openSectionInlineRename(groupKey, sectionId);
      } else if (command === 'section-move-top') {
        if (moveSectionInDialogClient(task, groupKey, sectionId, 'top')) {
          persist();
          showToast('已将分段置顶');
        }
      } else if (command === 'section-move-up') {
        if (moveSectionInDialogClient(task, groupKey, sectionId, 'up')) persist();
      } else if (command === 'section-move-down') {
        if (moveSectionInDialogClient(task, groupKey, sectionId, 'down')) persist();
      } else if (command === 'section-dissolve') {
        const removed = dissolveSectionShellClient(task, groupKey, sectionId);
        if (removed) {
          if (editingSectionTarget && editingSectionTarget.sectionId === sectionId) editingSectionTarget = null;
          persist();
          showToast('已拆掉分段「' + removed.title + '」（需求条已完整保留）');
        }
      } else if (command === 'section-delete') {
        const inSecCount = (task.nodes || []).filter(n => n.dialogId === dlg.id && n.sectionId === sec.id).length;
        if (inSecCount === 0) {
          dlg.sections = dlg.sections.filter(s => s.id !== sec.id);
          if (dlg.sections.length === 0) delete dlg.sections;
          if (editingSectionTarget && editingSectionTarget.sectionId === sectionId) editingSectionTarget = null;
          persist();
          showToast('已删除空分段');
        } else {
          vscode.postMessage({
            type: 'confirmDeleteSection',
            taskId: task.id,
            dialogId: dlg.id,
            sectionId: sec.id
          });
        }
      }
    }`;
