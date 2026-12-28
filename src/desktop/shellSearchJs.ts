// 外壳级居中双栏快捷搜索浮层（当前主题/全部主题 · 仅搜索需求指令正文与等待期补充 · 右侧完整详情预览）
export const DESKTOP_SHELL_SEARCH_JS = /* js */ `    // ---- Quick Search Overlay ----
    const qsModalEl = document.getElementById('modal-quick-search');
    const qsInputEl = document.getElementById('qs-search-input');
    const qsClearBtn = document.getElementById('qs-clear-btn');
    const qsListEl = document.getElementById('qs-list');
    const qsPreviewEl = document.getElementById('qs-preview');
    const qsScopeBtns = Array.from(document.querySelectorAll('.qs-scope-btn'));
    let qsIsOpen = false;
    let qsQuery = '';
    let qsScope = 'task';
    let qsIsComposing = false;
    let qsSelectedRef = null;
    let qsFlatItems = [];
    let qsCurrentModel = null;
    let qsRenderTimer = null;
    let qsRefreshTimer = null;
    let qsLastInputAt = 0;
    let qsForceLeadingInput = true;
    let qsLastPreviewKey = '';

    function isQuickSearchOpen() {
      return qsIsOpen;
    }

    function qsEscHtml(str) {
      return String(str === null || str === undefined ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function qsBasename(rawPath) {
      const clean = String(rawPath || '').trim().replace(/[\\\\/]+$/, '');
      if (!clean) return '';
      const parts = clean.split(/[\\\\/]/);
      return parts[parts.length - 1] || clean;
    }

    function qsResolveGroupKind(dlg) {
      if (!dlg) return 'dialog';
      if (dlg.kind === 'topic') return 'topic';
      if (dlg.kind === 'dialog' || dlg.kind === 'clean') return 'dialog';
      if (dlg.isDefaultInbox || dlg.id === 'dlg_default_inbox' || dlg.id === 'dlg_inbox') return 'topic';
      if (!dlg.isNew && !String(dlg.sessionId || '').trim() && /^(?:待办池|待办主题(?:\\s+\\d+)?|草稿箱(?:\\s+\\d+)?)$/i.test(String(dlg.title || '').trim())) return 'topic';
      return 'dialog';
    }

    function qsDialogLabel(dlg) {
      const kind = qsResolveGroupKind(dlg);
      const custom = String(dlg && dlg.title || '').trim();
      if (kind === 'topic') return custom || '草稿箱';
      if (custom) return custom;
      const sid = String(dlg && dlg.sessionId || '').trim();
      if (sid) return '对话 #' + sid.slice(0, 8);
      return '未命名对话';
    }

    function qsExtractFirstLine(promptText) {
      const lines = String(promptText || '').split(/\\r?\\n/);
      for (let i = 0; i < lines.length; i++) {
        const cleaned = String(lines[i] || '').trim()
          .replace(/^#{1,6}\\s*/, '')
          .replace(/^[-*•]\\s*(?:\\[(?: |x|X)\\]\\s*)?/, '')
          .replace(/^\\d+(?:\\.\\d+)*[、.)]\\s*/, '')
          .replace(/^[⏳✅✓○◉◷↻⏸✕🔒]+\\s*/g, '')
          .replace(/^\\[弃\\]\\s*/, '')
          .replace(/^(?:需求|目标|任务)[:：]\\s*/, '')
          .trim();
        if (cleaned) return cleaned.length > 42 ? cleaned.slice(0, 42) + '…' : cleaned;
      }
      return '';
    }

    function qsNodeTitle(node) {
      if (!node) return '（未写内容）';
      const custom = String(node.title || '').trim();
      if (custom) return custom;
      const first = qsExtractFirstLine(node.promptText);
      if (first) return first;
      const atts = Array.isArray(node.attachments) ? node.attachments : [];
      if (atts.length > 0) {
        const firstAtt = (atts[0] && atts[0].name) || '附件';
        return atts.length > 1 ? ('📎 ' + firstAtt + ' 等' + atts.length + '个') : ('📎 ' + firstAtt);
      }
      return '（未写内容）';
    }

    function qsIsImageAtt(att) {
      if (!att || !att.path) return false;
      if (att.kind === 'image') return true;
      return /\\.(png|jpe?g|gif|webp|bmp|svg|heic|ico)$/i.test(String(att.path || ''));
    }

    function qsIsMarkdownPath(filePath) {
      return /\\.(md|markdown|mdx)$/i.test(String(filePath || '').trim());
    }

    function qsIsTextPreviewAtt(att) {
      if (!att || !att.path || qsIsImageAtt(att)) return false;
      const clean = String(att.path || '').trim();
      if (/\\.(txt|md|markdown|mdx|log|json|jsonl|yaml|yml|toml|csv|tsv|ini|conf|cfg|xml|sql|sh|bash|zsh|js|mjs|cjs|ts|tsx|jsx|css|scss|less|html|htm|py|rb|go|rs|java|c|h|cpp|hpp|swift|kt|vue|svelte|env)$/i.test(clean)) {
        return true;
      }
      const base = qsBasename(clean);
      return /^(\\.gitignore|\\.editorconfig|\\.npmrc|\\.env(?:\\.[^.]+)?|makefile|dockerfile|readme|license|changelog)$/i.test(base);
    }

    function qsRefKey(ref) {
      if (!ref) return '';
      return (ref.taskId || '') + '|node|' + (ref.nodeId || '');
    }

    function qsHighlightTokens() {
      return String(qsQuery || '').trim().toLowerCase().split(/\\s+/).filter(Boolean);
    }

    function qsEscRe(s) {
      const bs = String.fromCharCode(92);
      let out = '';
      for (let i = 0; i < s.length; i++) {
        const ch = s.charAt(i);
        out += '^$.*+?()[]{}|'.indexOf(ch) >= 0 ? (bs + ch) : ch;
      }
      return out;
    }

    function qsHighlightHtml(text, tokens) {
      const raw = String(text === null || text === undefined ? '' : text);
      if (!raw) return '';
      const hs = (tokens || qsHighlightTokens()).filter(Boolean).slice().sort(function(a, b) { return b.length - a.length; });
      if (!hs.length) return qsEscHtml(raw);
      let re;
      try {
        re = new RegExp('(' + hs.map(qsEscRe).join('|') + ')', 'gi');
      } catch (e) {
        return qsEscHtml(raw);
      }
      let out = '';
      let last = 0;
      let m;
      while ((m = re.exec(raw))) {
        if (!m[0].length) { re.lastIndex += 1; continue; }
        out += qsEscHtml(raw.slice(last, m.index)) + '<mark class="qs-hl">' + qsEscHtml(m[0]) + '</mark>';
        last = m.index + m[0].length;
      }
      out += qsEscHtml(raw.slice(last));
      return out;
    }

    function qsSnippetHtml(source, tokens) {
      const clean = String(source || '').replace(/\\s+/g, ' ').trim();
      if (!clean) return '';
      const hs = (tokens || []).filter(Boolean);
      let hitIdx = -1;
      for (let i = 0; i < hs.length; i++) {
        const idx = clean.toLowerCase().indexOf(hs[i]);
        if (idx >= 0) { hitIdx = idx; break; }
      }
      let start = 0;
      let end = clean.length;
      if (clean.length > 110) {
        if (hitIdx > 50) {
          start = Math.max(0, hitIdx - 24);
          end = Math.min(clean.length, start + 110);
          start = Math.max(0, end - 110);
        } else {
          end = 110;
        }
      }
      const slice = clean.slice(start, end);
      return (start > 0 ? '…' : '') + qsHighlightHtml(slice, hs) + (end < clean.length ? '…' : '');
    }

    function qsTokenizeQuery() {
      const q = String(qsQuery || '').trim().toLowerCase();
      if (!q) return [];
      return q.split(/\\s+/).filter(Boolean);
    }

    function qsTextMatchesAll(texts, tokens) {
      if (!tokens.length) return true;
      return tokens.every(function(tok) {
        return texts.some(function(t) {
          if (!t) return false;
          return String(t).toLowerCase().indexOf(tok) >= 0;
        });
      });
    }

    function qsFieldHasHit(text, tokens) {
      if (!tokens || !tokens.length) return false;
      const low = String(text || '').toLowerCase();
      if (!low) return false;
      return tokens.some(function(tok) { return Boolean(tok) && low.indexOf(tok) >= 0; });
    }

    function qsScoreFields(pairs, tokens) {
      let score = 0;
      tokens.forEach(function(tok) {
        pairs.forEach(function(pair) {
          const text = String(pair[0] || '').toLowerCase();
          if (text && text.indexOf(tok) >= 0) score += pair[1] * 2;
        });
      });
      return score;
    }

    function qsCollectForTask(task, isCurrentTask, tokens, queryMode) {
      const nodesOut = [];
      if (!task) return { nodes: nodesOut };
      const dialogs = Array.isArray(task.dialogs) ? task.dialogs : [];
      const nodes = Array.isArray(task.nodes) ? task.nodes : [];
      const dlgMap = new Map();
      dialogs.forEach(function(d) { if (d && d.id) dlgMap.set(d.id, d); });

      nodes.forEach(function(node) {
        if (!node) return;
        const rawTitle = String(node.title || '');
        const promptText = String(node.promptText || '');
        const waitingNotes = String(node.waitingNotes || '');
        const title = qsNodeTitle(node);
        const fields = [title, rawTitle, promptText, waitingNotes];
        if (queryMode && !qsTextMatchesAll(fields, tokens)) return;
        const dlg = node.dialogId ? (dlgMap.get(node.dialogId) || null) : null;
        const score = qsScoreFields([
          [rawTitle, 12], [title, 12], [promptText, 4], [waitingNotes, 3]
        ], tokens);
        const ts = Number(node.updatedAt || 0) || Number(node.createdAt || 0) || Number((dlg && dlg.lastActiveAt) || 0) || Number(task.updatedAt || 0) || 0;
        const mainAll = qsTextMatchesAll([rawTitle, promptText], tokens);
        const mainHasHit = qsFieldHasHit(rawTitle + '\\n' + promptText, tokens);
        const waitHasHit = qsFieldHasHit(waitingNotes, tokens);
        const snippetFromWaiting = Boolean(queryMode && waitHasHit && (!mainAll || !mainHasHit));
        const snippetSource = snippetFromWaiting
          ? waitingNotes
          : (promptText.trim() || rawTitle.trim() || waitingNotes);
        nodesOut.push({
          ref: { kind: 'node', taskId: task.id, dialogId: dlg ? dlg.id : (node.dialogId || ''), nodeId: node.id },
          node: node,
          dlg: dlg,
          task: task,
          isCross: !isCurrentTask,
          score: score,
          ts: ts,
          snippetSource: snippetSource,
          snippetFromWaiting: snippetFromWaiting
        });
      });

      return { nodes: nodesOut };
    }

    function qsBuildModel() {
      const tokens = qsTokenizeQuery();
      const queryMode = tokens.length > 0;
      const state = latestSyncedState;
      const tasks = state && Array.isArray(state.tasks) ? state.tasks : [];
      const activeTask = getActiveTaskFromState(state);
      const activeId = activeTask ? activeTask.id : '';
      const nodeEntries = [];

      if (qsScope === 'all') {
        const ordered = activeTask ? [activeTask].concat(tasks.filter(function(t) { return t && t.id !== activeTask.id; })) : tasks;
        ordered.forEach(function(t) {
          if (!t) return;
          const res = qsCollectForTask(t, t.id === activeId, tokens, queryMode);
          res.nodes.forEach(function(e) { nodeEntries.push(e); });
        });
      } else if (activeTask) {
        const res = qsCollectForTask(activeTask, true, tokens, queryMode);
        res.nodes.forEach(function(e) { nodeEntries.push(e); });
      }

      nodeEntries.sort(function(a, b) {
        if (queryMode && b.score !== a.score) return b.score - a.score;
        return (b.ts || 0) - (a.ts || 0);
      });
      if (!queryMode) nodeEntries.splice(10);

      let crossAllCount = 0;
      if (queryMode && qsScope === 'task' && nodeEntries.length === 0) {
        tasks.forEach(function(t) {
          if (!t) return;
          const res = qsCollectForTask(t, t.id === activeId, tokens, true);
          crossAllCount += res.nodes.length;
        });
      }

      return {
        tokens: tokens,
        queryMode: queryMode,
        nodeEntries: nodeEntries,
        crossAllCount: crossAllCount,
        activeTask: activeTask
      };
    }

    function qsFindTask(taskId) {
      const state = latestSyncedState;
      const tasks = state && Array.isArray(state.tasks) ? state.tasks : [];
      if (taskId) {
        const hit = tasks.find(function(t) { return t && t.id === taskId; });
        if (hit) return hit;
      }
      return getActiveTaskFromState(state);
    }

    function qsResolveNodeInfo(taskId, nodeId) {
      const task = qsFindTask(taskId);
      if (!task || !nodeId) return null;
      const nodes = Array.isArray(task.nodes) ? task.nodes : [];
      const node = nodes.find(function(n) { return n && n.id === nodeId; });
      if (!node) return null;
      const dialogs = Array.isArray(task.dialogs) ? task.dialogs : [];
      const dlg = node.dialogId ? dialogs.find(function(d) { return d && d.id === node.dialogId; }) : null;
      const siblings = nodes.filter(function(n) {
        if (!n) return false;
        if (dlg) return n.dialogId === dlg.id;
        return n.dialogId === node.dialogId;
      });
      let idx = siblings.findIndex(function(n) { return n.id === node.id; });
      if (idx < 0) idx = nodes.indexOf(node);
      if (idx < 0) idx = 0;
      return { task: task, node: node, dlg: dlg || null, siblings: siblings, idx: idx };
    }

    function qsResolveRefExists(ref) {
      if (!ref || ref.kind !== 'node') return false;
      return Boolean(qsResolveNodeInfo(ref.taskId, ref.nodeId));
    }

    function qsItemHtml(entry, idx, isSelected) {
      const tokens = qsHighlightTokens();
      const tagParts = [];
      const archived = Boolean((entry.dlg && entry.dlg.archived) || entry.task.archived);
      if (archived) tagParts.push('<span class="qs-mini-tag is-arch">已归档</span>');
      if (entry.isCross) tagParts.push('<span class="qs-mini-tag is-task">' + qsEscHtml(entry.task.title || '未命名主题') + '</span>');
      const node = entry.node;
      const isTopicEntry = !entry.dlg || qsResolveGroupKind(entry.dlg) === 'topic';
      const title = qsNodeTitle(node);
      if (isTopicEntry) tagParts.push('<span class="qs-mini-tag is-draft">草稿</span>');
      else tagParts.push('<span class="qs-mini-tag">对话</span>');
      const snippetHtml = qsSnippetHtml(entry.snippetSource, tokens);
      return '<div class="qs-item qs-item-node ' + (isSelected ? 'is-selected' : '') + '" data-qs-idx="' + idx + '">' +
        '<div class="qs-item-line1">' +
          '<span class="qs-item-title">' + qsHighlightHtml(title, tokens) + '</span>' +
          tagParts.join('') +
        '</div>' +
        (snippetHtml
          ? '<div class="qs-item-line2">' + (entry.snippetFromWaiting ? '<span class="qs-snippet-tag">备注：</span>' : '') + snippetHtml + '</div>'
          : '') +
      '</div>';
    }

    function qsRenderListHtml(model) {
      if (!qsListEl) return;
      const htmlParts = [];
      if (model.queryMode && qsScope === 'task' && model.nodeEntries.length === 0 && model.crossAllCount > 0) {
        htmlParts.push('<button type="button" class="qs-cross-hint" data-qs-action="use-all-scope">当前主题没搜到 · 全部主题有 ' + model.crossAllCount + ' 条，点此查看</button>');
      }
      const idxByKey = {};
      qsFlatItems.forEach(function(item, i) { idxByKey[qsRefKey(item.ref)] = i; });
      const selKey = qsSelectedRef ? qsRefKey(qsSelectedRef) : '';

      if (!model.queryMode) {
        if (model.nodeEntries.length > 0) {
          htmlParts.push('<div class="qs-section-label">最近记录<span class="qs-section-count">' + model.nodeEntries.length + '</span></div>');
          model.nodeEntries.forEach(function(e) {
            const key = qsRefKey(e.ref);
            htmlParts.push(qsItemHtml(e, idxByKey[key], key === selKey));
          });
        } else {
          htmlParts.push('<div class="qs-empty">还没有可搜索的对话或草稿<div class="qs-empty-sub">先在左侧写一条草稿或记下备注，再来这里快速查找</div></div>');
        }
      } else {
        if (model.nodeEntries.length > 0) {
          htmlParts.push('<div class="qs-section-label">搜索结果<span class="qs-section-count">' + model.nodeEntries.length + '</span></div>');
          model.nodeEntries.forEach(function(e) {
            const key = qsRefKey(e.ref);
            htmlParts.push(qsItemHtml(e, idxByKey[key], key === selKey));
          });
        } else if (model.crossAllCount > 0) {
          htmlParts.push('<div class="qs-empty is-soft">当前主题中没有匹配结果</div>');
        } else {
          htmlParts.push('<div class="qs-empty">没有找到匹配「' + qsEscHtml(String(qsQuery || '').trim()) + '」的对话、草稿或备注<div class="qs-empty-sub">搜索范围包含正文、标题与备注</div>' +
            (qsScope === 'task' ? '<button type="button" class="qs-empty-btn" data-qs-action="use-all-scope">查看全部主题</button>' : '') +
          '</div>');
        }
      }
      qsListEl.innerHTML = htmlParts.join('');
    }

    function qsRenderNodePreview(model, info) {
      const node = info.node;
      const task = info.task;
      const dlg = info.dlg;
      const tokens = model.tokens;
      const activeTask = getActiveTaskFromState(latestSyncedState);
      const isCross = Boolean(activeTask && task.id !== activeTask.id);
      const isTopic = !dlg || qsResolveGroupKind(dlg) === 'topic';
      const dlgLabel = dlg ? (isTopic ? (String(dlg.title || '').trim() || '草稿箱') : qsDialogLabel(dlg)) : '草稿箱';
      const section = dlg && Array.isArray(dlg.sections) && node.sectionId
        ? dlg.sections.find(function(s) { return s && s.id === node.sectionId; })
        : null;
      const roundNum = Math.max(1, info.idx + 1);
      const archived = Boolean((dlg && dlg.archived) || task.archived);
      const tags = [];
      if (archived) tags.push('<span class="qs-mini-tag is-arch">已归档</span>');
      if (isCross) tags.push('<span class="qs-mini-tag is-task">' + qsEscHtml(task.title || '未命名主题') + '</span>');

      let html = '<div class="qs-preview-scroll">';
      html += '<div class="qs-preview-eyebrow">' +
        (isCross ? '<span class="qs-ctx">' + qsEscHtml(task.title || '未命名主题') + ' › </span>' : '') +
        '<span class="qs-ctx">' + qsEscHtml(dlgLabel) + '</span>' +
        (section ? '<span class="qs-sep">›</span><span class="qs-section-name">' + qsEscHtml(section.title) + '</span>' : '') +
        '<span class="qs-sep">·</span><span>' + (isTopic ? ('草稿 #' + roundNum) : ('第 ' + roundNum + ' 轮')) + '</span>' +
        tags.join('') +
      '</div>';

      const shortTitle = String(node.title || '').trim();
      if (shortTitle) {
        html += '<div class="qs-preview-title">' + qsHighlightHtml(shortTitle, tokens) + '</div>';
      }
      const promptText = String(node.promptText || '');
      html += '<div class="qs-preview-body">' + (promptText.trim() ? qsHighlightHtml(promptText, tokens) : '<span class="qs-muted">（未填写指令正文）</span>') + '</div>';

      const waitingNotes = String(node.waitingNotes || '');
      if (waitingNotes.trim()) {
        html += '<div class="qs-waiting-block"><div class="qs-waiting-label">备注说明</div><div class="qs-waiting-body">' + qsHighlightHtml(waitingNotes, tokens) + '</div></div>';
      }

      const atts = Array.isArray(node.attachments) ? node.attachments : [];
      const freeTags = Array.isArray(node.tags) ? node.tags : [];
      if (atts.length > 0 || freeTags.length > 0) {
        html += '<div class="qs-meta-row">';
        atts.forEach(function(att, i) {
          if (!att) return;
          const name = att.name || qsBasename(att.path) || '附件';
          if (qsIsImageAtt(att)) {
            html += '<button type="button" class="qs-att-chip is-image" data-qs-action="open-att-preview" data-qs-att-idx="' + i + '" title="点击预览大图">📎 ' + qsEscHtml(name) + '</button>';
          } else if (qsIsTextPreviewAtt(att)) {
            html += '<button type="button" class="qs-att-chip is-previewable" data-qs-action="open-att-preview" data-qs-att-idx="' + i + '" title="点击预览文档">📄 ' + qsEscHtml(name) + '</button>';
          } else {
            html += '<span class="qs-att-chip" title="' + qsEscHtml(att.path || '') + '">📎 ' + qsEscHtml(name) + '</span>';
          }
        });
        freeTags.forEach(function(tag) {
          html += '<span class="qs-free-tag">#' + qsEscHtml(tag) + '</span>';
        });
        html += '</div>';
      }

      if (dlg && qsResolveGroupKind(dlg) === 'dialog' && info.siblings.length > 1) {
        const prev = info.idx > 0 ? info.siblings[info.idx - 1] : null;
        const next = info.idx < info.siblings.length - 1 ? info.siblings[info.idx + 1] : null;
        if (prev || next) {
          html += '<div class="qs-turn-nav">';
          if (prev) html += '<button type="button" class="qs-turn-link" data-qs-nav-node="' + qsEscHtml(prev.id) + '" data-qs-nav-task="' + qsEscHtml(task.id) + '">‹ 上一轮 #' + info.idx + '</button>';
          if (next) html += '<button type="button" class="qs-turn-link" data-qs-nav-node="' + qsEscHtml(next.id) + '" data-qs-nav-task="' + qsEscHtml(task.id) + '">下一轮 #' + (info.idx + 2) + ' ›</button>';
          html += '</div>';
        }
      }

      html += '</div>';
      html += '<div class="qs-action-bar">' +
        '<div class="qs-action-left">' +
          '<button type="button" class="qs-btn-ghost" data-qs-action="locate">在列表定位</button>' +
          '<button type="button" class="qs-btn-ghost" data-qs-action="copy-prompt">复制内容</button>' +
        '</div>' +
        '<button type="button" class="qs-btn-primary" data-qs-action="primary">打开详情 ↵</button>' +
      '</div>';
      return html;
    }

    function qsBuildPreviewKey(info, model) {
      const n = info.node;
      const d = info.dlg || null;
      const section = d && Array.isArray(d.sections) && n.sectionId
        ? (d.sections.find(function(s) { return s && s.id === n.sectionId; }) || null)
        : null;
      const atts = Array.isArray(n.attachments)
        ? n.attachments.map(function(a) { return a ? ((a.kind || '') + '|' + (a.name || '') + '|' + (a.path || '')) : ''; }).join(',')
        : '';
      const tags = Array.isArray(n.tags) ? n.tags.join(',') : '';
      const sibs = Array.isArray(info.siblings) ? info.siblings.map(function(s) { return s && s.id || ''; }).join(',') : '';
      return [
        qsQuery,
        qsScope,
        info.task ? (info.task.id || '') : '',
        info.task ? (info.task.title || '') : '',
        info.task && info.task.archived ? '1' : '0',
        n.id || '',
        n.title || '',
        n.status || '',
        n.updatedAt || 0,
        (n.promptText || '').length,
        (n.waitingNotes || '').length,
        n.isSentLocked ? '1' : '0',
        atts,
        tags,
        d ? (d.id || '') : '',
        d ? (d.title || '') : '',
        d && d.archived ? '1' : '0',
        section ? (section.title || '') : '',
        String(info.idx),
        sibs,
        (model && model.tokens ? model.tokens.join(' ') : '')
      ].join('|');
    }

    function qsRenderPreview(model) {
      if (!qsPreviewEl) return;
      const ref = qsSelectedRef;
      let html = '';
      let previewKey = '';
      if (!ref || ref.kind !== 'node') {
        previewKey = 'empty|' + qsQuery + '|' + (model && model.queryMode ? '1' : '0');
        html = '<div class="qs-preview-empty">' + (model.queryMode ? '在左侧选择一条内容查看完整预览' : '在左侧选择一条内容查看完整预览') + '</div>';
      } else {
        const info = qsResolveNodeInfo(ref.taskId, ref.nodeId);
        if (info) {
          previewKey = qsBuildPreviewKey(info, model);
          html = qsRenderNodePreview(model, info);
        } else {
          previewKey = 'missing|' + (ref.taskId || '') + '|' + (ref.nodeId || '');
          html = '<div class="qs-preview-empty">这条内容已被删除或移动</div>';
        }
      }
      if (previewKey && previewKey === qsLastPreviewKey && qsPreviewEl.innerHTML) return;
      qsLastPreviewKey = previewKey;
      qsPreviewEl.innerHTML = html;
      qsPreviewEl.scrollTop = 0;
      const firstMark = qsPreviewEl.querySelector('mark.qs-hl');
      if (firstMark) {
        try {
          const pr = qsPreviewEl.getBoundingClientRect();
          const mr = firstMark.getBoundingClientRect();
          if (mr.top < pr.top + 8 || mr.bottom > pr.bottom - 8) {
            qsPreviewEl.scrollTop += (mr.top - pr.top) - Math.max(24, pr.height * 0.28);
          }
        } catch (e) {}
      }
    }

    function qsRenderQuickSearch(resetSelection) {
      if (!qsIsOpen) return;
      const model = qsBuildModel();
      qsCurrentModel = model;
      const flat = [];
      model.nodeEntries.forEach(function(e) { flat.push({ ref: e.ref, entry: e }); });
      qsFlatItems = flat;
      if (resetSelection) {
        qsSelectedRef = flat.length > 0 ? flat[0].ref : null;
      } else if (qsSelectedRef && !qsResolveRefExists(qsSelectedRef)) {
        qsSelectedRef = flat.length > 0 ? flat[0].ref : null;
      }
      if (!qsSelectedRef && flat.length > 0) qsSelectedRef = flat[0].ref;
      qsRenderListHtml(model);
      qsRenderPreview(model);
    }

    function qsCancelPendingInputRender() {
      if (qsRenderTimer) {
        clearTimeout(qsRenderTimer);
        qsRenderTimer = null;
      }
    }

    function qsRunRenderNow(resetSelection) {
      qsCancelPendingInputRender();
      qsRenderQuickSearch(resetSelection);
    }

    function qsHasLargeSearchDataset() {
      const state = latestSyncedState;
      const tasks = state && Array.isArray(state.tasks) ? state.tasks : [];
      let total = 0;
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        total += (t && Array.isArray(t.nodes) ? t.nodes.length : 0);
        if (total > 250) return true;
      }
      return false;
    }

    function qsScheduleInputRender() {
      const now = Date.now();
      const sinceLast = now - qsLastInputAt;
      qsLastInputAt = now;
      if (qsForceLeadingInput || sinceLast > 120 || !qsHasLargeSearchDataset()) {
        qsForceLeadingInput = false;
        qsRunRenderNow(true);
        return;
      }
      qsCancelPendingInputRender();
      qsRenderTimer = setTimeout(function() {
        qsRenderTimer = null;
        if (!qsIsOpen) return;
        qsRenderQuickSearch(true);
      }, 90);
    }

    function qsSyncScopeButtons() {
      qsScopeBtns.forEach(function(btn) {
        const active = btn.getAttribute('data-qs-scope') === qsScope;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    function qsToggleClear() {
      if (!qsClearBtn) return;
      const hasText = Boolean(String(qsInputEl ? qsInputEl.value : qsQuery || '').trim());
      qsClearBtn.classList.toggle('hidden', !hasText);
    }

    function openQuickSearch() {
      if (!qsModalEl) return;
      if (qsIsOpen) {
        if (qsInputEl) {
          try {
            qsInputEl.focus();
            if (typeof qsInputEl.select === 'function') qsInputEl.select();
          } catch (e) {}
        }
        return;
      }
      hideAllShellPopovers();
      if (qsRefreshTimer) {
        clearTimeout(qsRefreshTimer);
        qsRefreshTimer = null;
      }
      qsIsOpen = true;
      qsIsComposing = false;
      qsForceLeadingInput = true;
      qsLastInputAt = 0;
      qsModalEl.classList.remove('hidden');
      if (qsInputEl) qsInputEl.value = qsQuery;
      qsToggleClear();
      qsSyncScopeButtons();
      qsRunRenderNow(true);
      const focusInput = function() {
        if (!qsInputEl) return;
        try {
          qsInputEl.focus();
          if (typeof qsInputEl.select === 'function') qsInputEl.select();
        } catch (e) {}
      };
      focusInput();
      setTimeout(focusInput, 0);
    }

    function closeQuickSearch() {
      if (!qsModalEl) return;
      if (qsInputEl) qsQuery = qsInputEl.value || '';
      qsIsOpen = false;
      qsIsComposing = false;
      qsCancelPendingInputRender();
      if (qsRefreshTimer) {
        clearTimeout(qsRefreshTimer);
        qsRefreshTimer = null;
      }
      qsModalEl.classList.add('hidden');
    }

    function refreshQuickSearchIfOpen() {
      if (!qsIsOpen || qsIsComposing) return;
      if (qsRefreshTimer) clearTimeout(qsRefreshTimer);
      qsRefreshTimer = setTimeout(function() {
        qsRefreshTimer = null;
        if (!qsIsOpen || qsIsComposing) return;
        const activeEl = document.activeElement;
        const inputHadFocus = Boolean(activeEl && activeEl === qsInputEl);
        const selStart = inputHadFocus ? qsInputEl.selectionStart : null;
        const selEnd = inputHadFocus ? qsInputEl.selectionEnd : null;
        qsRenderQuickSearch(false);
        if (inputHadFocus && qsInputEl) {
          try {
            if (typeof selStart === 'number' && typeof selEnd === 'number' && qsInputEl.setSelectionRange) {
              qsInputEl.setSelectionRange(selStart, selEnd);
            }
          } catch (e) {}
        }
      }, 110);
    }

    function qsUpdateListSelection() {
      if (!qsListEl) return;
      const selKey = qsSelectedRef ? qsRefKey(qsSelectedRef) : '';
      const itemEls = qsListEl.querySelectorAll('.qs-item');
      for (let i = 0; i < itemEls.length; i++) {
        const el = itemEls[i];
        const idx = Number(el.getAttribute('data-qs-idx'));
        const entry = isFinite(idx) ? qsFlatItems[idx] : null;
        const key = entry ? qsRefKey(entry.ref) : '';
        el.classList.toggle('is-selected', Boolean(selKey && key === selKey));
      }
    }

    function qsSelectRef(ref) {
      if (!ref) return;
      qsSelectedRef = { kind: 'node', taskId: ref.taskId || '', dialogId: ref.dialogId || '', nodeId: ref.nodeId || '' };
      qsUpdateListSelection();
      qsRenderPreview(qsCurrentModel || qsBuildModel());
      if (qsListEl) {
        const selEl = qsListEl.querySelector('.qs-item.is-selected');
        if (selEl && typeof selEl.scrollIntoView === 'function') {
          try { selEl.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        }
      }
    }

    function qsMoveSelection(delta) {
      if (!qsFlatItems.length) return;
      const curKey = qsSelectedRef ? qsRefKey(qsSelectedRef) : '';
      let curIdx = qsFlatItems.findIndex(function(it) { return qsRefKey(it.ref) === curKey; });
      let nextIdx;
      if (curIdx === -1) {
        nextIdx = delta > 0 ? 0 : qsFlatItems.length - 1;
      } else {
        nextIdx = Math.max(0, Math.min(qsFlatItems.length - 1, curIdx + delta));
      }
      if (nextIdx === curIdx) return;
      qsSelectRef(qsFlatItems[nextIdx].ref);
    }

    function qsOpenNodeTarget(ref, split) {
      closeQuickSearch();
      const isCross = Boolean(ref.taskId && currentWorkspaceTaskId && ref.taskId !== currentWorkspaceTaskId);
      if (isCross) {
        api.sendViewMessage('sidebar', {
          type: 'switchTask',
          taskId: ref.taskId,
          dialogId: ref.dialogId || undefined,
          nodeId: ref.nodeId,
          openDetail: true,
          ...(split ? { openInSplit: true } : {}),
          sourceId: 'shell'
        });
        return;
      }
      const taskId = ref.taskId || currentWorkspaceTaskId || '';
      openTargetTab('detail', {
        taskId: taskId,
        nodeId: ref.nodeId,
        ...(split ? { openInSplit: true } : {})
      });
      api.sendViewMessage('sidebar', { type: 'selectNode', nodeId: ref.nodeId, taskId: taskId, openEditor: false, sourceId: 'shell' });
      if (sidebarPane && sidebarPane.classList.contains('is-hidden')) toggleSidebar();
    }

    function qsCopyNodePrompt(ref) {
      api.sendViewMessage('sidebar', { type: 'copyNodePromptReadOnly', taskId: ref.taskId, nodeId: ref.nodeId });
      showAlertCard('info', '📋 已复制内容（不会改动草稿）');
    }

    function qsLocateInSidebar(ref) {
      if (!ref) return;
      closeQuickSearch();
      if (sidebarPane && sidebarPane.classList.contains('is-hidden')) toggleSidebar();
      const isCross = Boolean(ref.taskId && currentWorkspaceTaskId && ref.taskId !== currentWorkspaceTaskId);
      const targetTaskId = ref.taskId || currentWorkspaceTaskId || '';
      if (isCross) {
        api.sendViewMessage('sidebar', {
          type: 'switchTask',
          taskId: ref.taskId,
          dialogId: ref.dialogId || undefined,
          nodeId: ref.nodeId,
          sourceId: 'shell'
        });
      }
      const sendLocate = function() {
        if (!sidebarFrame || !sidebarFrame.contentWindow) return;
        try {
          sidebarFrame.contentWindow.postMessage({ type: 'locateNodeInSidebar', nodeId: ref.nodeId, taskId: targetTaskId }, '*');
        } catch (e) {}
      };
      if (isCross) setTimeout(sendLocate, 450);
      else sendLocate();
    }

    function qsActivateSelected(mode) {
      const ref = qsSelectedRef;
      if (!ref || ref.kind !== 'node') return;
      if (mode === 'primary') qsOpenNodeTarget(ref, false);
      else if (mode === 'split') qsOpenNodeTarget(ref, true);
      else if (mode === 'modEnter') qsCopyNodePrompt(ref);
    }

    function qsOpenNodeAttPreview(node, attIdx) {
      if (!node) return;
      const atts = Array.isArray(node.attachments) ? node.attachments : [];
      const target = atts[attIdx];
      if (!target) return;
      const previewItems = [];
      let targetIdx = 0;
      atts.forEach(function(att) {
        if (!att || !att.path) return;
        if (qsIsImageAtt(att)) {
          const item = {
            kind: 'image',
            src: 'acp://app/local-file?path=' + encodeURIComponent(att.path),
            name: att.name || qsBasename(att.path) || '图片',
            filePath: att.path,
            terminalPath: att.path
          };
          if (att === target) targetIdx = previewItems.length;
          previewItems.push(item);
        } else if (qsIsTextPreviewAtt(att)) {
          const item = {
            kind: 'text',
            isMarkdown: qsIsMarkdownPath(att.path),
            name: att.name || qsBasename(att.path) || '文档',
            filePath: att.path,
            terminalPath: att.path
          };
          if (att === target) targetIdx = previewItems.length;
          previewItems.push(item);
        }
      });
      if (previewItems.length > 0 && typeof openImageLightbox === 'function') {
        openImageLightbox(previewItems, targetIdx, 'quickSearch');
      }
    }

    function qsHasHigherModalOpen() {
      try {
        if (typeof imageLightboxEl !== 'undefined' && imageLightboxEl && !imageLightboxEl.classList.contains('hidden')) return true;
        if (typeof confirmModal !== 'undefined' && confirmModal && !confirmModal.classList.contains('hidden')) return true;
      } catch (e) {}
      return false;
    }

    if (qsInputEl) {
      qsInputEl.addEventListener('compositionstart', function() {
        qsIsComposing = true;
      });
      qsInputEl.addEventListener('compositionend', function() {
        qsIsComposing = false;
        qsForceLeadingInput = false;
        qsLastInputAt = Date.now();
        qsQuery = qsInputEl.value || '';
        qsToggleClear();
        qsSelectedRef = null;
        qsRunRenderNow(true);
      });
      qsInputEl.addEventListener('input', function(e) {
        if (qsIsComposing || (e && e.isComposing)) return;
        qsQuery = qsInputEl.value || '';
        qsToggleClear();
        qsSelectedRef = null;
        if (!String(qsQuery || '').trim()) {
          qsForceLeadingInput = false;
          qsLastInputAt = Date.now();
          qsRunRenderNow(true);
          return;
        }
        qsScheduleInputRender();
      });
    }
    if (qsClearBtn) {
      qsClearBtn.addEventListener('click', function() {
        qsQuery = '';
        if (qsInputEl) qsInputEl.value = '';
        qsToggleClear();
        qsSelectedRef = null;
        qsForceLeadingInput = true;
        qsLastInputAt = 0;
        qsRunRenderNow(true);
        if (qsInputEl) qsInputEl.focus();
      });
    }
    qsScopeBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        const next = btn.getAttribute('data-qs-scope') === 'all' ? 'all' : 'task';
        if (next === qsScope) return;
        qsScope = next;
        qsSyncScopeButtons();
        qsSelectedRef = null;
        qsRenderQuickSearch(true);
        if (qsInputEl) qsInputEl.focus();
      });
    });
    if (qsModalEl) {
      qsModalEl.addEventListener('click', function(e) {
        if (e.target === qsModalEl) closeQuickSearch();
      });
    }
    if (qsListEl) {
      qsListEl.addEventListener('mousedown', function(e) {
        const itemEl = e.target && e.target.closest ? e.target.closest('.qs-item') : null;
        if (itemEl) e.preventDefault();
      });
      qsListEl.addEventListener('click', function(e) {
        const hint = e.target && e.target.closest ? e.target.closest('[data-qs-action="use-all-scope"]') : null;
        if (hint) {
          qsScope = 'all';
          qsSyncScopeButtons();
          qsSelectedRef = null;
          qsRenderQuickSearch(true);
          if (qsInputEl) qsInputEl.focus();
          return;
        }
        const itemEl = e.target && e.target.closest ? e.target.closest('.qs-item') : null;
        if (!itemEl) return;
        const idx = Number(itemEl.getAttribute('data-qs-idx'));
        if (!isFinite(idx) || !qsFlatItems[idx]) return;
        qsSelectRef(qsFlatItems[idx].ref);
      });
      qsListEl.addEventListener('dblclick', function(e) {
        const itemEl = e.target && e.target.closest ? e.target.closest('.qs-item') : null;
        if (!itemEl) return;
        const idx = Number(itemEl.getAttribute('data-qs-idx'));
        if (!isFinite(idx) || !qsFlatItems[idx]) return;
        qsSelectedRef = qsFlatItems[idx].ref;
        qsActivateSelected('primary');
      });
    }
    if (qsPreviewEl) {
      qsPreviewEl.addEventListener('click', function(e) {
        const navEl = e.target && e.target.closest ? e.target.closest('[data-qs-nav-node]') : null;
        if (navEl) {
          const taskId = navEl.getAttribute('data-qs-nav-task') || '';
          const nodeId = navEl.getAttribute('data-qs-nav-node') || '';
          const info = qsResolveNodeInfo(taskId, nodeId);
          if (info) {
            qsSelectRef({ kind: 'node', taskId: info.task.id, dialogId: info.dlg ? info.dlg.id : (info.node.dialogId || ''), nodeId: info.node.id });
          }
          return;
        }
        const actEl = e.target && e.target.closest ? e.target.closest('[data-qs-action]') : null;
        if (!actEl) return;
        const action = actEl.getAttribute('data-qs-action');
        if (action === 'open-att-preview' || action === 'open-att-image') {
          const attIdx = Number(actEl.getAttribute('data-qs-att-idx'));
          if (qsSelectedRef && qsSelectedRef.kind === 'node') {
            const info = qsResolveNodeInfo(qsSelectedRef.taskId, qsSelectedRef.nodeId);
            if (info && isFinite(attIdx)) qsOpenNodeAttPreview(info.node, attIdx);
          }
          return;
        }
        if (action === 'copy-prompt') {
          if (qsSelectedRef && qsSelectedRef.kind === 'node') qsCopyNodePrompt(qsSelectedRef);
          return;
        }
        if (action === 'locate') {
          qsLocateInSidebar(qsSelectedRef);
          return;
        }
        if (action === 'primary') {
          qsActivateSelected('primary');
          return;
        }
      });
    }

    window.addEventListener('blur', function() {
      qsIsComposing = false;
    });

    document.addEventListener('keydown', function(e) {
      if (!qsIsOpen) return;
      if (qsIsComposing || e.isComposing || e.keyCode === 229) return;
      if (qsHasHigherModalOpen()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeQuickSearch();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        qsMoveSelection(1);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        qsMoveSelection(-1);
        return;
      }
      if (e.key === 'Enter') {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          e.stopPropagation();
          qsActivateSelected('modEnter');
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        qsActivateSelected('primary');
      }
    }, false);
`;
