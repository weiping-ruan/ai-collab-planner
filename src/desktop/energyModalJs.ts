export const DESKTOP_ENERGY_JS = String.raw`
      // ================= 精力统计与防上头常驻预警 =================
      let energyAlertStatus = null;
      let energyModalOpen = false;
      let energyStats = null;
      let energyLoading = false;
      let energyError = '';
      let energyGranularity = 'week';
      let energyAnchorDate = '';
      let energyCategoryFilter = 'all';
      let energySearchQuery = '';
      let energyExpandedProjects = new Set();
      let energyTagPopoverKey = '';
      let energyMenuKey = '';
      let energyPopoverAnchor = null;
      let energyInlinePanel = null;
      let energySettingsOpen = false;
      let energyCategoryEditingId = '';
      let energyCategoryName = '';
      let energyCategoryColor = 'primary';
      let energyRequestSeq = 0;
      const ENERGY_COLOR_TOKENS = ['ok', 'warn', 'primary', 'purple', 'teal', 'rose'];
      const ENERGY_COLOR_LABELS = { ok: '绿色', warn: '琥珀', primary: '蓝色', purple: '紫色', teal: '青色', rose: '玫红' };

      const energyModalEl = document.getElementById('modal-energy');
      const energyModalRootEl = document.getElementById('energy-modal-root');
      const energyTagPopEl = document.getElementById('energy-tag-pop');
      const energyMenuPopEl = document.getElementById('energy-menu-pop');
      const energySettingsOverlayEl = document.getElementById('energy-settings-overlay');
      const energyStatusPillEl = document.getElementById('btn-energy-status');

      function energyColorVar(token, categoryId) {
        if (categoryId === 'uncategorized') return 'var(--muted)';
        if (token === 'ok') return 'var(--energy-ok)';
        if (token === 'warn') return 'var(--energy-warn)';
        if (token === 'primary') return 'var(--energy-primary)';
        if (token === 'purple') return 'var(--energy-purple)';
        if (token === 'teal') return 'var(--energy-teal)';
        if (token === 'rose') return 'var(--energy-rose)';
        return 'var(--energy-primary)';
      }

      function energyFmtDuration(sec) {
        const n = Math.max(0, Math.round(Number(sec) || 0));
        if (n <= 0) return '0 分钟';
        if (n < 60) return n + ' 秒';
        const totalMin = Math.round(n / 60);
        if (totalMin < 60) return totalMin + ' 分钟';
        const h = Math.floor(totalMin / 60);
        const m = totalMin % 60;
        return m > 0 ? (h + ' 小时 ' + m + ' 分') : (h + ' 小时');
      }

      function energyFmtShortDuration(sec) {
        const n = Math.max(0, Math.round(Number(sec) || 0));
        if (n <= 0) return '';
        if (n < 60) return n + '秒';
        const totalMin = Math.round(n / 60);
        if (totalMin < 60) return totalMin + '分';
        const h = Math.floor(totalMin / 60);
        const m = totalMin % 60;
        return m > 0 ? (h + '时' + m + '分') : (h + '小时');
      }

      function energyFmtPct(ratio) {
        return Math.round((Number(ratio) || 0) * 100) + '%';
      }

      function energyPad2(n) {
        return (n < 10 ? '0' : '') + n;
      }

      function energyParseDateKey(key) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
        if (!m) return null;
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      }

      function energyLocalDateKey(d) {
        return d.getFullYear() + '-' + energyPad2(d.getMonth() + 1) + '-' + energyPad2(d.getDate());
      }

      function energyTodayKey() {
        return energyLocalDateKey(new Date());
      }

      function energyAddDaysKey(key, days) {
        const d = energyParseDateKey(key);
        if (!d) return key;
        d.setDate(d.getDate() + days);
        return energyLocalDateKey(d);
      }

      function energyMondayKey(key) {
        const d = energyParseDateKey(key);
        if (!d) return key;
        const dow = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - dow);
        return energyLocalDateKey(d);
      }

      function energyMdLabel(key) {
        const d = energyParseDateKey(key);
        if (!d) return String(key || '');
        return (d.getMonth() + 1) + '/' + d.getDate();
      }

      function energyTotalLabel(payload) {
        if (!payload) return '总用时';
        const g = payload.granularity;
        const anchor = payload.anchorDate || energyTodayKey();
        if (g === 'total') return '全部累计总用时';
        if (g === 'week') return energyMondayKey(anchor) === energyMondayKey(energyTodayKey()) ? '本周总用时' : '该周总用时';
        if (g === 'day') return anchor === energyTodayKey() ? '今日总用时' : '当日总用时';
        return '总用时';
      }

      function energyPeriodNavLabel(payload) {
        if (!payload || payload.granularity === 'total') return '';
        const anchor = payload.anchorDate || energyTodayKey();
        if (payload.granularity === 'day') {
          if (anchor === energyTodayKey()) return '今天 ' + energyMdLabel(anchor);
          return energyMdLabel(anchor);
        }
        const monday = energyMondayKey(anchor);
        const sunday = energyAddDaysKey(monday, 6);
        const range = energyMdLabel(monday) + '–' + energyMdLabel(sunday);
        const curMonday = energyMondayKey(energyTodayKey());
        if (monday === curMonday) return '本周 ' + range;
        if (monday === energyAddDaysKey(curMonday, -7)) return '上周 ' + range;
        return range;
      }

      function energyCaptureAnchor(el) {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }

      function closeEnergyPopovers() {
        energyTagPopoverKey = '';
        energyMenuKey = '';
        energyPopoverAnchor = null;
        if (energyTagPopEl) {
          energyTagPopEl.classList.add('hidden');
          energyTagPopEl.innerHTML = '';
          energyTagPopEl.style.visibility = 'hidden';
        }
        if (energyMenuPopEl) {
          energyMenuPopEl.classList.add('hidden');
          energyMenuPopEl.innerHTML = '';
          energyMenuPopEl.style.visibility = 'hidden';
        }
      }

      function positionEnergyPopover() {
        const pop = energyTagPopoverKey ? energyTagPopEl : (energyMenuKey ? energyMenuPopEl : null);
        if (!pop || pop.classList.contains('hidden')) return;
        const anchor = energyPopoverAnchor;
        const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
        const vh = window.innerHeight || document.documentElement.clientHeight || 800;
        const gap = 6;
        const margin = 8;
        pop.style.left = '0px';
        pop.style.top = '0px';
        pop.style.visibility = 'hidden';
        const rect = pop.getBoundingClientRect();
        const popW = rect.width || 180;
        const popH = rect.height || 160;
        let left = anchor ? anchor.left : margin;
        if (left + popW > vw - margin) left = vw - margin - popW;
        if (left < margin) left = margin;
        let top = anchor ? anchor.bottom + gap : margin;
        if (anchor && top + popH > vh - margin) {
          const aboveTop = anchor.top - gap - popH;
          if (aboveTop >= margin) top = aboveTop;
          else top = Math.max(margin, vh - margin - popH);
        }
        pop.style.left = Math.round(left) + 'px';
        pop.style.top = Math.round(top) + 'px';
        pop.style.right = 'auto';
        pop.style.bottom = 'auto';
        pop.style.visibility = 'visible';
      }

      function renderEnergyStatusPill(status) {
        if (!energyStatusPillEl) return;
        const level = status && (status.level === 'normal' || status.level === 'warning' || status.level === 'unclassified' || status.level === 'empty')
          ? status.level
          : 'empty';
        energyStatusPillEl.classList.remove('is-empty', 'is-normal', 'is-unclassified', 'is-warning');
        energyStatusPillEl.classList.add('is-' + level);
        energyStatusPillEl.setAttribute('data-level', level);
        energyStatusPillEl.title = status && status.detailHint ? status.detailHint : '查看精力统计';
        let mainText = '精力统计';
        let shortText = '精力统计';
        let miniText = '精力统计';
        if (level === 'warning') {
          const pct = Math.round((Number(status.toolingRatio) || 0) * 100);
          mainText = '⚠ ' + (status.headline || ('工具占比 ' + pct + '% · 该推业务了'));
          shortText = '⚠ 工具 ' + pct + '% · 该推业务了';
          miniText = '⚠ 工具 ' + pct + '%';
        } else if (level === 'normal') {
          const biz = Math.round((Number(status.businessRatio) || 0) * 100);
          const tool = Math.round((Number(status.toolingRatio) || 0) * 100);
          const days = Number(status.windowDays) || 7;
          mainText = '● ' + (status.headline || ('近' + days + '天 业务 ' + biz + '% · 工具 ' + tool + '%'));
          shortText = '● 业务 ' + biz + '% · 工具 ' + tool + '%';
          miniText = '● 业务 ' + biz + '%';
        } else if (level === 'unclassified') {
          mainText = '● ' + (status.headline || '待归类项目较多');
          shortText = '● 待归类项目较多';
          miniText = '● 待归类';
        }
        energyStatusPillEl.innerHTML =
          '<span class="energy-status-main">' + escapeHtmlShell(mainText) + '</span>' +
          '<span class="energy-status-short">' + escapeHtmlShell(shortText) + '</span>' +
          '<span class="energy-status-mini">' + escapeHtmlShell(miniText) + '</span>';
      }

      function buildEnergyAlertBannerHtml(status) {
        if (!status || status.level !== 'warning') {
          return '<div id="energy-alert-banner" class="energy-alert-banner hidden"></div>';
        }
        return '<div id="energy-alert-banner" class="energy-alert-banner" role="status">' +
          '<div class="energy-alert-banner-icon" aria-hidden="true">⚠</div>' +
          '<div class="energy-alert-banner-body">' +
            '<div class="energy-alert-banner-title">近 ' + (Number(status.windowDays) || 7) + ' 天精力失衡预警</div>' +
            '<div class="energy-alert-banner-text" id="energy-alert-banner-text">' + escapeHtmlShell(status.detailHint || '') + '</div>' +
          '</div>' +
        '</div>';
      }

      function updateEnergyAlertBanner(status) {
        const el = document.getElementById('energy-alert-banner');
        if (!el) return;
        el.outerHTML = buildEnergyAlertBannerHtml(status);
      }

      function applyEnergyAlertStatus(status) {
        energyAlertStatus = status && status.level ? status : null;
        renderEnergyStatusPill(energyAlertStatus);
        if (energyModalOpen) {
          if (energyStats && energyAlertStatus) energyStats.alertStatus = energyAlertStatus;
          updateEnergyAlertBanner(energyAlertStatus);
        }
      }

      async function loadEnergyAlertStatus() {
        if (!api || typeof api.getEnergyAlertSummary !== 'function') return;
        try {
          const status = await api.getEnergyAlertSummary(false);
          if (status && status.level) applyEnergyAlertStatus(status);
        } catch {
          // 预警摘要失败不打扰主界面
        }
      }

      async function loadEnergyStats(opts) {
        opts = opts || {};
        const granularity = opts.granularity || energyGranularity || 'week';
        const anchor = Object.prototype.hasOwnProperty.call(opts, 'anchorDate') ? opts.anchorDate : energyAnchorDate;
        energyGranularity = granularity;
        energyAnchorDate = anchor || '';
        energyLoading = true;
        energyError = '';
        const seq = ++energyRequestSeq;
        renderEnergyModal();
        const req = { granularity: granularity };
        if (anchor) req.anchorDate = anchor;
        if (opts.forceRefresh) req.forceRefresh = true;
        try {
          const payload = await api.queryEnergyStats(req);
          if (seq !== energyRequestSeq) return;
          if (payload && typeof payload === 'object' && payload.breakdown) {
            energyStats = payload;
            if (payload.anchorDate) energyAnchorDate = payload.anchorDate;
            if (payload.alertStatus) applyEnergyAlertStatus(payload.alertStatus);
          } else {
            energyError = '暂时没有拿到统计数据，请稍后重试';
          }
        } catch (e) {
          if (seq !== energyRequestSeq) return;
          energyError = (e && e.message) ? e.message : String(e || '加载失败');
        }
        if (seq === energyRequestSeq) {
          energyLoading = false;
          renderEnergyModal();
        }
      }

      async function energyMutate(action, payload) {
        payload = payload || {};
        const query = { granularity: energyGranularity || 'week' };
        if (energyAnchorDate) query.anchorDate = energyAnchorDate;
        try {
          let next = null;
          if (action === 'setEnergyProjectCategory') {
            next = await api.setEnergyProjectCategory(payload.canonicalKey, payload.categoryId, query);
          } else if (action === 'mergeEnergyProjects') {
            next = await api.mergeEnergyProjects(payload.sourceKey, payload.targetKey, query);
          } else if (action === 'unmergeEnergyProject') {
            next = await api.unmergeEnergyProject(payload.sourceKey, query);
          } else if (action === 'renameEnergyProject') {
            next = await api.renameEnergyProject(payload.canonicalKey, payload.alias, query);
          } else if (action === 'setEnergyProjectHidden') {
            next = await api.setEnergyProjectHidden(payload.canonicalKey, Boolean(payload.hidden), query);
          } else if (action === 'saveEnergyCategory') {
            next = await api.saveEnergyCategory(payload, query);
          } else if (action === 'deleteEnergyCategory') {
            next = await api.deleteEnergyCategory(payload.categoryId, query);
          } else if (action === 'updateEnergySettings') {
            next = await api.updateEnergySettings(payload, query);
          }
          if (next && typeof next === 'object' && next.breakdown) {
            energyStats = next;
            if (next.anchorDate) energyAnchorDate = next.anchorDate;
            energyLoading = false;
            energyError = '';
            if (next.alertStatus) applyEnergyAlertStatus(next.alertStatus);
          }
        } catch (e) {
          showAlertCard('warn', (e && e.message) ? e.message : '操作没成功，请稍后再试');
        }
        renderEnergyModal();
      }

      function buildEnergyHeadHtml(payload, granularity) {
        const segs = [['day', '按天'], ['week', '按周'], ['total', '总计']];
        const segHtml = segs.map(function (pair) {
          const active = granularity === pair[0];
          return '<button type="button" class="energy-seg-btn' + (active ? ' active' : '') + '" data-energy-granularity="' + pair[0] + '">' + pair[1] + '</button>';
        }).join('');
        let navHtml = '';
        if (granularity !== 'total') {
          if (payload) {
            navHtml =
              '<div class="energy-period-nav" id="energy-period-nav">' +
                '<button type="button" class="energy-period-btn" data-energy-nav="-1" title="上一个周期" aria-label="上一个周期">‹</button>' +
                '<span class="energy-period-label" id="energy-period-label">' + escapeHtmlShell(energyPeriodNavLabel(payload)) + '</span>' +
                '<button type="button" class="energy-period-btn" data-energy-nav="1" title="下一个周期" aria-label="下一个周期"' + (payload.canGoNext ? '' : ' disabled') + '>›</button>' +
              '</div>';
          } else {
            navHtml = '<div class="energy-period-nav" id="energy-period-nav"><button type="button" class="energy-period-btn" disabled>‹</button><span class="energy-period-label">加载中…</span><button type="button" class="energy-period-btn" disabled>›</button></div>';
          }
        }
        return '<div class="energy-modal-head">' +
          '<div class="energy-modal-title-row">' +
            '<h2 class="energy-modal-title">精力统计</h2>' +
            '<span class="energy-modal-sub">仅统计 Antigravity 正在用的项目，已归档项目自动跳过</span>' +
          '</div>' +
          '<div class="energy-modal-toolbar">' +
            '<div class="energy-seg" role="tablist" aria-label="统计粒度">' + segHtml + '</div>' +
            navHtml +
            '<button type="button" class="btn-secondary energy-settings-btn" data-energy-open-settings="1">统计规则与分类</button>' +
            '<button type="button" class="btn-secondary energy-refresh-btn" data-energy-refresh="1" title="重新统计本地对话用时">↻ 刷新</button>' +
            '<span class="energy-toolbar-spacer"></span>' +
            '<button type="button" class="btn-secondary energy-close-btn" id="energy-modal-close" title="关闭精力统计（不会消除顶栏提醒）">关闭</button>' +
          '</div>' +
        '</div>';
      }

      function buildEnergyOverviewHtml(payload) {
        const total = Number(payload.totalActiveSeconds || 0);
        const hintText = String(payload.balanceHint || '');
        let hintClass = 'is-ok';
        if (hintText.indexOf('偏高') !== -1 || hintText.indexOf('未分类') !== -1 || hintText.indexOf('还没有') !== -1) hintClass = 'is-warn';
        if (total <= 0) hintClass = 'is-muted';
        const metaText = '覆盖 ' + (payload.totalProjects || 0) + ' 个项目 · 共 ' + (payload.totalSessions || 0) + ' 场对话';
        const parallelHtml = payload.showParallelHint
          ? '<span class="energy-parallel-hint" id="energy-parallel-hint">含多窗口并行，实际在线约 ' + escapeHtmlShell(energyFmtDuration(payload.dedupedOnlineSeconds)) + '</span>'
          : '';
        const breakdown = payload.breakdown || [];
        const entries = breakdown.filter(function (b) { return Number(b.activeSeconds || 0) > 0; });
        let barHtml = '';
        if (entries.length > 0 && total > 0) {
          barHtml = '<div class="energy-stack-bar" id="energy-stack-bar" role="img" aria-label="精力占比">' +
            entries.map(function (b) {
              const pct = Math.max(0.6, Math.round((Number(b.ratio) || 0) * 1000) / 10);
              const color = energyColorVar(b.colorToken, b.categoryId);
              const title = b.name + ' · ' + energyFmtDuration(b.activeSeconds) + ' · ' + energyFmtPct(b.ratio);
              return '<button type="button" class="energy-stack-seg" data-energy-filter="' + escapeHtmlShell(b.categoryId) + '" style="width:' + pct + '%;background:' + color + ';" title="' + escapeHtmlShell(title) + '" aria-label="' + escapeHtmlShell(title) + '"></button>';
            }).join('') +
          '</div>';
        } else {
          barHtml = '<div class="energy-stack-bar is-empty"></div>';
        }
        const legendHtml = breakdown.map(function (b) {
          const active = Number(b.activeSeconds || 0) > 0;
          const color = energyColorVar(b.colorToken, b.categoryId);
          const isUncat = b.categoryId === 'uncategorized';
          const guide = isUncat && active
            ? '<button type="button" class="energy-uncat-guide" data-energy-filter="uncategorized">查看未分类项 ›</button>'
            : '';
          return '<div class="energy-legend-item' + (active ? '' : ' is-zero') + '" data-energy-legend="' + escapeHtmlShell(b.categoryId) + '">' +
            '<button type="button" class="energy-legend-btn" data-energy-filter="' + escapeHtmlShell(b.categoryId) + '"' + (active ? '' : ' disabled') + '>' +
              '<span class="energy-dot" style="background:' + color + ';"></span>' +
              '<span class="energy-legend-name">' + escapeHtmlShell(b.name) + '</span>' +
              '<span class="energy-legend-val">' + escapeHtmlShell(energyFmtDuration(b.activeSeconds)) + '</span>' +
              '<span class="energy-legend-pct">' + escapeHtmlShell(energyFmtPct(b.ratio)) + '</span>' +
            '</button>' + guide +
          '</div>';
        }).join('');
        const showBalancePill = !(payload.alertStatus && payload.alertStatus.level === 'warning');
        const balancePillHtml = showBalancePill
          ? '<div class="energy-balance-pill ' + hintClass + '" id="energy-balance-hint">' + escapeHtmlShell(hintText) + '</div>'
          : '';
        return '<div class="energy-card energy-overview-card" id="energy-overview-card">' +
          '<div class="energy-overview-top">' +
            '<div class="energy-total-block">' +
              '<div class="energy-total-label" id="energy-total-label">' + escapeHtmlShell(energyTotalLabel(payload)) + '</div>' +
              '<div class="energy-total-value" id="energy-total-value">' + escapeHtmlShell(energyFmtDuration(total)) + '</div>' +
              '<div class="energy-overview-meta" id="energy-overview-meta"><span>' + escapeHtmlShell(metaText) + '</span>' + parallelHtml + '</div>' +
            '</div>' +
            balancePillHtml +
          '</div>' +
          barHtml +
          '<div class="energy-legend" id="energy-legend">' + legendHtml + '</div>' +
        '</div>';
      }

      function buildEnergyTrendHtml(payload) {
        const buckets = payload.trendBuckets || [];
        const granularity = payload.granularity || 'week';
        let maxTotal = 0;
        buckets.forEach(function (b) { if (Number(b.totalSeconds || 0) > maxTotal) maxTotal = Number(b.totalSeconds || 0); });
        const subtitle = granularity === 'day'
          ? '当天各小时活跃分布'
          : granularity === 'week'
            ? '本周每天用时，点柱子查看当天'
            : '最近 12 周用时，点柱子查看那一周';
        const catMeta = {};
        (payload.categories || []).forEach(function (c) { catMeta[c.id] = { name: c.name, colorToken: c.colorToken }; });
        (payload.breakdown || []).forEach(function (c) {
          if (!catMeta[c.categoryId]) catMeta[c.categoryId] = { name: c.name, colorToken: c.colorToken };
        });
        const colsHtml = buckets.map(function (b, idx) {
          const total = Number(b.totalSeconds || 0);
          const heightPct = maxTotal > 0 ? Math.max(total > 0 ? 4 : 0, Math.round((total / maxTotal) * 100)) : 0;
          const byCat = b.byCategory || {};
          const catOrder = (payload.categories || []).map(function (c) { return c.id; }).concat(['uncategorized']);
          Object.keys(byCat).forEach(function (k) { if (catOrder.indexOf(k) === -1) catOrder.push(k); });
          let segmentsHtml = '';
          catOrder.forEach(function (cid) {
            const sec = Number(byCat[cid] || 0);
            if (sec <= 0 || total <= 0) return;
            const meta = catMeta[cid] || { name: '未分类', colorToken: 'primary' };
            const segPct = Math.max(2, (sec / total) * 100);
            const color = energyColorVar(meta.colorToken, cid);
            segmentsHtml += '<span class="energy-bar-seg" style="height:' + segPct + '%;background:' + color + ';" title="' + escapeHtmlShell(meta.name + ' · ' + energyFmtDuration(sec)) + '"></span>';
          });
          let label = b.label || '';
          let subLabel = b.subLabel || '';
          let showLabel = true;
          if (granularity === 'day') {
            const hourMatch = /^(\d{2}):00$/.exec(label);
            const hour = hourMatch ? Number(hourMatch[1]) : idx;
            showLabel = hour % 3 === 0;
            if (showLabel) label = hour + '时';
            subLabel = '';
          } else if (granularity === 'total') {
            label = energyMdLabel(b.anchorDate);
            subLabel = '';
          }
          const valText = total > 0 ? energyFmtShortDuration(total) : '';
          const title = (b.label || '') + (b.subLabel ? ' ' + b.subLabel : '') + ' · ' + (total > 0 ? energyFmtDuration(total) : '暂无记录');
          const drillAttr = b.drillGranularity && b.anchorDate
            ? ' data-energy-drill-granularity="' + escapeHtmlShell(b.drillGranularity) + '" data-energy-drill-anchor="' + escapeHtmlShell(b.anchorDate) + '"'
            : '';
          return '<button type="button" class="energy-bar-col' + (total > 0 ? ' has-data' : '') + '" data-energy-bucket="' + escapeHtmlShell(b.key) + '"' + drillAttr + ' title="' + escapeHtmlShell(title) + '">' +
            '<span class="energy-bar-val">' + escapeHtmlShell(valText) + '</span>' +
            '<span class="energy-bar-track">' +
              '<span class="energy-bar-fill" style="height:' + heightPct + '%;">' + segmentsHtml + '</span>' +
            '</span>' +
            '<span class="energy-bar-label">' + escapeHtmlShell(showLabel ? label : '') + '</span>' +
            '<span class="energy-bar-sublabel">' + escapeHtmlShell(subLabel) + '</span>' +
          '</button>';
        }).join('');
        const emptyHtml = maxTotal <= 0 ? '<div class="energy-trend-empty">这个周期还没有活跃记录</div>' : '';
        return '<div class="energy-card energy-trend-card" id="energy-trend-card">' +
          '<div class="energy-card-head"><h2 class="energy-card-title">趋势分布</h2><span class="energy-card-sub">' + escapeHtmlShell(subtitle) + '</span></div>' +
          '<div class="energy-bars energy-bars-' + escapeHtmlShell(granularity) + '" id="energy-trend-bars">' + colsHtml + '</div>' +
          emptyHtml +
        '</div>';
      }

      function energyFilteredProjects(payload) {
        const list = (payload && payload.projects) || [];
        const q = String(energySearchQuery || '').trim().toLowerCase();
        return list.filter(function (p) {
          if (energyCategoryFilter !== 'all') {
            if (energyCategoryFilter === 'uncategorized') {
              if (p.categoryId !== 'uncategorized') return false;
            } else if (p.categoryId !== energyCategoryFilter) {
              return false;
            }
          }
          if (q) {
            const hay = [p.displayName, p.rawName, p.categoryName]
              .concat((p.sessions || []).map(function (s) { return s.title; }))
              .join(' ')
              .toLowerCase();
            if (hay.indexOf(q) === -1) return false;
          }
          return true;
        });
      }

      function buildEnergyProjectRowHtml(p) {
        const key = p.canonicalKey;
        const expanded = energyExpandedProjects.has(key);
        const color = energyColorVar(p.colorToken, p.categoryId);
        const isUncat = p.categoryId === 'uncategorized';
        const tagLabel = isUncat ? '+ 选分类' : p.categoryName;
        const badges =
          (p.mergedSources && p.mergedSources.length > 0 ? '<span class="energy-chip">含 ' + p.mergedSources.length + ' 个来源</span>' : '');
        let extraHtml = '';
        if (energyInlinePanel && energyInlinePanel.key === key) {
          const kind = energyInlinePanel.kind;
          if (kind === 'rename') {
            extraHtml += '<div class="energy-inline-panel" data-energy-inline="rename">' +
              '<div class="energy-inline-title">重命名显示名</div>' +
              '<div class="energy-inline-row">' +
                '<input class="energy-input" id="input-energy-rename" type="text" value="' + escapeHtmlShell(energyInlinePanel.value || '') + '" placeholder="留空恢复自动名称" />' +
                '<button type="button" class="btn-primary" data-energy-rename-save="' + escapeHtmlShell(key) + '">保存</button>' +
                '<button type="button" class="energy-btn-quiet" data-energy-inline-cancel="1">取消</button>' +
              '</div>' +
              '<div class="energy-inline-hint">只改这里展示的名字，不影响 Antigravity 里的项目名；留空可恢复自动名称。</div>' +
            '</div>';
          } else if (kind === 'merge') {
            const others = ((energyStats && energyStats.projects) || []).filter(function (x) { return x.canonicalKey !== key; });
            const options = others.map(function (x) {
              return '<option value="' + escapeHtmlShell(x.canonicalKey) + '">' + escapeHtmlShell(x.displayName) + ' · ' + escapeHtmlShell(energyFmtDuration(x.activeSeconds)) + '</option>';
            }).join('');
            extraHtml += '<div class="energy-inline-panel" data-energy-inline="merge">' +
              '<div class="energy-inline-title">把「' + escapeHtmlShell(p.displayName) + '」合并到其他项目</div>' +
              (options
                ? '<div class="energy-inline-row"><select class="energy-select" id="select-energy-merge-target">' + options + '</select><button type="button" class="btn-primary" data-energy-merge-save="' + escapeHtmlShell(key) + '">确认合并</button><button type="button" class="energy-btn-quiet" data-energy-inline-cancel="1">取消</button></div>'
                : '<div class="energy-inline-hint">当前没有其他项目可合并。</div>') +
              '<div class="energy-inline-hint">合并后用时和场次会合在一起，随时可在「查看并拆出来源」里拆回。</div>' +
            '</div>';
          } else if (kind === 'unmerge') {
            const srcHtml = (p.mergedSources || []).map(function (s) {
              return '<div class="energy-merge-source-row"><span class="energy-merge-source-name">' + escapeHtmlShell(s.displayName) + '</span>' +
                '<button type="button" class="btn-secondary" data-energy-unmerge="' + escapeHtmlShell(s.canonicalKey) + '">拆回</button></div>';
            }).join('');
            extraHtml += '<div class="energy-inline-panel" data-energy-inline="unmerge">' +
              '<div class="energy-inline-title">已合并进来的来源</div>' + srcHtml +
              '<div class="energy-inline-hint">拆回后来源项目会恢复成独立一行，各自统计用时。</div>' +
            '</div>';
          }
        }
        if (expanded) {
          const sessionsHtml = (p.sessions || []).map(function (s) {
            const bgTag = s.includesBackgroundWork ? '<span class="energy-chip is-bg">含后台任务</span>' : '';
            return '<div class="energy-session-row">' +
              '<div class="energy-session-main">' +
                '<div class="energy-session-title">' + escapeHtmlShell(s.title) + '</div>' +
                '<div class="energy-session-meta">' +
                  '<span>' + escapeHtmlShell(s.timeRangeLabel) + '</span>' +
                  '<span>活跃 ' + escapeHtmlShell(energyFmtDuration(s.activeSeconds)) + '</span>' +
                  '<span>' + (Number(s.turnCount) || 0) + ' 轮</span>' +
                  bgTag +
                '</div>' +
              '</div>' +
            '</div>';
          }).join('');
          extraHtml += '<div class="energy-sessions-panel">' + sessionsHtml + '</div>';
        }
        const progressPct = Math.max(0, Math.min(100, Math.round((Number(p.ratio) || 0) * 1000) / 10));
        return '<div class="energy-proj-row' + (expanded ? ' is-expanded' : '') + '" data-energy-project-row="' + escapeHtmlShell(key) + '">' +
          '<div class="energy-proj-body" data-energy-toggle-project="' + escapeHtmlShell(key) + '" title="点击展开或收起对话明细">' +
            '<div class="energy-proj-top">' +
              '<span class="energy-dot" style="background:' + color + ';"></span>' +
              '<span class="energy-proj-name">' + escapeHtmlShell(p.displayName) + '</span>' +
              '<button type="button" class="energy-tag-pill' + (isUncat ? ' is-uncat' : '') + '" data-energy-tag-toggle="' + escapeHtmlShell(key) + '">' + escapeHtmlShell(tagLabel) + ' ▾</button>' +
              badges +
              '<span class="energy-proj-spacer"></span>' +
              '<span class="energy-proj-time">' + escapeHtmlShell(energyFmtDuration(p.activeSeconds)) + '</span>' +
              '<span class="energy-proj-ratio">' + escapeHtmlShell(energyFmtPct(p.ratio)) + '</span>' +
              '<span class="energy-proj-sessions">' + (Number(p.sessionCount) || 0) + ' 场</span>' +
              '<button type="button" class="energy-proj-more" data-energy-menu-toggle="' + escapeHtmlShell(key) + '" title="更多操作" aria-label="更多操作">⋯</button>' +
            '</div>' +
            '<div class="energy-proj-progress"><span style="width:' + progressPct + '%;background:' + color + ';"></span></div>' +
          '</div>' +
          extraHtml +
        '</div>';
      }

      function buildEnergyProjectListHtml(payload) {
        if (!((payload && payload.projects) || []).length) {
          return '<div class="energy-empty-inline">这个周期还没有项目用时记录</div>';
        }
        const projects = energyFilteredProjects(payload);
        if (!projects.length) {
          return '<div class="energy-empty-inline">没有符合筛选条件的项目，换个分类或清空搜索试试</div>';
        }
        return projects.map(buildEnergyProjectRowHtml).join('');
      }

      function buildEnergyProjectsSectionHtml(payload) {
        const pills = [['all', '全部']];
        (payload.categories || []).forEach(function (c) { pills.push([c.id, c.name]); });
        pills.push(['uncategorized', '未分类']);
        const filterHtml = pills.map(function (pair) {
          const active = energyCategoryFilter === pair[0];
          return '<button type="button" class="energy-filter-pill' + (active ? ' active' : '') + '" data-energy-filter="' + escapeHtmlShell(pair[0]) + '">' + escapeHtmlShell(pair[1]) + '</button>';
        }).join('');
        return '<div class="energy-projects-section" id="energy-projects-section">' +
          '<div class="energy-section-head">' +
            '<div><h2 class="energy-section-title">各项目用时排行</h2><span class="energy-section-sub">按用时从高到低，点一行可展开对话明细</span></div>' +
            '<div class="energy-project-tools"><input class="energy-search" id="input-energy-project-search" type="search" autocomplete="off" placeholder="搜索项目或对话" value="' + escapeHtmlShell(energySearchQuery) + '" /></div>' +
          '</div>' +
          '<div class="energy-filter-row" id="energy-filter-row">' + filterHtml + '</div>' +
          '<div class="energy-project-list" id="energy-project-list">' + buildEnergyProjectListHtml(payload) + '</div>' +
        '</div>';
      }

      function buildEnergyTagPopHtml(key) {
        const proj = ((energyStats && energyStats.projects) || []).find(function (p) { return p.canonicalKey === key; });
        const isUncat = !proj || proj.categoryId === 'uncategorized';
        let options = '';
        ((energyStats && energyStats.categories) || []).forEach(function (c) {
          const active = proj && proj.categoryId === c.id;
          options += '<button type="button" class="energy-tag-option' + (active ? ' active' : '') + '" data-energy-set-category="' + escapeHtmlShell(key) + '" data-category-id="' + escapeHtmlShell(c.id) + '">' +
            '<span class="energy-dot" style="background:' + energyColorVar(c.colorToken, c.id) + ';"></span>' +
            '<span>' + escapeHtmlShell(c.name) + '</span>' + (active ? '<span class="energy-tag-check">✓</span>' : '') +
          '</button>';
        });
        options += '<button type="button" class="energy-tag-option' + (isUncat ? ' active' : '') + '" data-energy-set-category="' + escapeHtmlShell(key) + '" data-category-id="uncategorized">' +
          '<span class="energy-dot" style="background:var(--muted);"></span><span>未分类（清除分类）</span>' + (isUncat ? '<span class="energy-tag-check">✓</span>' : '') +
        '</button>';
        return options;
      }

      function buildEnergyMenuPopHtml(key) {
        const proj = ((energyStats && energyStats.projects) || []).find(function (p) { return p.canonicalKey === key; });
        let menu = '';
        menu += '<button type="button" class="energy-menu-item" data-energy-rename-open="' + escapeHtmlShell(key) + '">重命名显示名</button>';
        menu += '<button type="button" class="energy-menu-item" data-energy-merge-open="' + escapeHtmlShell(key) + '">合并到其他项目</button>';
        if (proj && proj.mergedSources && proj.mergedSources.length > 0) {
          menu += '<button type="button" class="energy-menu-item" data-energy-unmerge-open="' + escapeHtmlShell(key) + '">查看并拆出来源</button>';
        }
        menu += '<button type="button" class="energy-menu-item is-danger" data-energy-hide="' + escapeHtmlShell(key) + '">暂不计入统计</button>';
        return menu;
      }

      function renderEnergySettingsOverlay() {
        if (!energySettingsOverlayEl) return;
        const payload = energyStats;
        if (!energySettingsOpen || !payload) {
          energySettingsOverlayEl.classList.add('hidden');
          energySettingsOverlayEl.innerHTML = '';
          return;
        }
        const settings = payload.alertSettings || {
          alertWindowDays: 7,
          alertMinActiveMinutes: 30,
          alertToolMaxRatio: 0.55,
          alertLeadGapRatio: 0.15
        };
        const days = Number(settings.alertWindowDays) || 7;
        const minActive = Number(settings.alertMinActiveMinutes);
        const toolPct = Math.round((Number(settings.alertToolMaxRatio) || 0) * 10000) / 100;
        const gapPct = Math.round((Number(settings.alertLeadGapRatio) || 0) * 10000) / 100;
        const thresholds = [[10, '10 分钟'], [15, '15 分钟（推荐）'], [30, '30 分钟']];
        const thresholdHtml = thresholds.map(function (pair) {
          const active = Number(payload.idleThresholdMinutes) === pair[0];
          return '<button type="button" class="energy-threshold-btn' + (active ? ' active' : '') + '" data-energy-threshold="' + pair[0] + '">' + pair[1] + '</button>';
        }).join('');
        const diag = payload.diagnostics || {};
        const diagText = '已自动跳过 ' + (diag.excludedArchivedProjects || 0) + ' 个已归档项目、' + (diag.excludedSubagents || 0) + ' 场后台子任务、' + (diag.skippedEmptyLogs || 0) + ' 场空对话';
        const catsHtml = (payload.categories || []).map(function (c) {
          const editing = energyCategoryEditingId === c.id;
          const color = energyColorVar(c.colorToken, c.id);
          return '<div class="energy-cat-row' + (editing ? ' is-editing' : '') + '" data-energy-cat-row="' + escapeHtmlShell(c.id) + '">' +
            '<span class="energy-dot" style="background:' + color + ';"></span>' +
            '<span class="energy-cat-name">' + escapeHtmlShell(c.name) + '</span>' +
            (c.builtIn ? '<span class="energy-chip">内置</span>' : '') +
            '<span class="energy-cat-actions">' +
              '<button type="button" class="energy-btn-quiet" data-energy-cat-edit="' + escapeHtmlShell(c.id) + '">编辑</button>' +
              (c.builtIn ? '' : '<button type="button" class="energy-btn-quiet energy-danger-btn" data-energy-cat-delete="' + escapeHtmlShell(c.id) + '">删除</button>') +
            '</span>' +
          '</div>';
        }).join('');
        const swatches = ENERGY_COLOR_TOKENS.map(function (token) {
          const active = energyCategoryColor === token;
          return '<button type="button" class="energy-swatch' + (active ? ' active' : '') + '" data-energy-cat-color="' + token + '" title="' + escapeHtmlShell(ENERGY_COLOR_LABELS[token] || token) + '" style="background:' + energyColorVar(token, '') + ';"></button>';
        }).join('');
        const hiddenList = payload.hiddenProjectList || [];
        const hiddenHtml = hiddenList.length > 0
          ? hiddenList.map(function (h) {
              return '<div class="energy-hidden-row"><span class="energy-hidden-name">' + escapeHtmlShell(h.displayName) + '</span>' +
                '<button type="button" class="btn-secondary" data-energy-unhide="' + escapeHtmlShell(h.canonicalKey) + '">恢复统计</button></div>';
            }).join('')
          : '<div class="energy-settings-hint">暂无隐藏的项目。</div>';
        const editingLabel = energyCategoryEditingId ? '保存修改' : '新增分类';
        const alertRuleHint = '近 ' + days + ' 天内，如果工具开发占比达到 ' + toolPct + '%，或者比业务推进高 ' + gapPct + ' 个百分点，并且总用时满 ' + (Number.isFinite(minActive) ? minActive : 30) + ' 分钟，顶栏就会常驻提醒；不能手动关闭，只有把业务投入拉上来、比例恢复正常后才会自动消除。';
        energySettingsOverlayEl.innerHTML =
          '<div class="energy-settings-modal" id="energy-settings-modal" role="dialog" aria-modal="true" aria-label="统计规则与分类">' +
            '<div class="energy-settings-head">' +
              '<h3 class="energy-settings-head-title">统计规则与分类</h3>' +
              '<button type="button" class="btn-secondary" data-energy-close-settings="1">关闭</button>' +
            '</div>' +
            '<div class="energy-settings-section">' +
              '<div class="energy-settings-label">停顿多久暂停计时</div>' +
              '<div class="energy-threshold-row">' + thresholdHtml + '</div>' +
              '<div class="energy-settings-hint">连续对话中间停顿超过这个时长，就暂停计时，不把空档算进用时；点一下立即重算。</div>' +
            '</div>' +
            '<div class="energy-settings-section">' +
              '<div class="energy-settings-label">防上头预警提醒</div>' +
              '<div class="energy-settings-hint" id="energy-alert-rule-hint">' + escapeHtmlShell(alertRuleHint) + '</div>' +
              '<div class="energy-alert-rule-grid">' +
                '<label class="energy-alert-rule-field">统计近 <input id="energy-input-alert-days" type="number" min="1" max="90" step="1" value="' + escapeHtmlShell(String(days)) + '" /> 天</label>' +
                '<label class="energy-alert-rule-field">总用时满 <input id="energy-input-alert-minutes" type="number" min="0" max="100000" step="1" value="' + escapeHtmlShell(String(Number.isFinite(minActive) ? minActive : 30)) + '" /> 分钟</label>' +
                '<label class="energy-alert-rule-field">工具占比达到 <input id="energy-input-alert-tool" type="number" min="0" max="100" step="1" value="' + escapeHtmlShell(String(toolPct)) + '" /> %</label>' +
                '<label class="energy-alert-rule-field">或比业务高 <input id="energy-input-alert-gap" type="number" min="0" max="100" step="1" value="' + escapeHtmlShell(String(gapPct)) + '" /> %</label>' +
              '</div>' +
              '<div class="energy-alert-rule-actions">' +
                '<button type="button" class="btn-primary" data-energy-save-alert-settings="1">保存提醒规则</button>' +
                '<span class="energy-settings-hint">顶部提醒不可手动关闭，仅在数据恢复正常后自动消除。</span>' +
              '</div>' +
            '</div>' +
            '<div class="energy-settings-section">' +
              '<div class="energy-settings-label">计时方式说明</div>' +
              '<ol class="energy-notes">' +
                '<li>只统计 Antigravity 正在用的项目，已归档项目会自动跳过；后台自动派出的子任务、批量分析任务也会跳过。</li>' +
                '<li>按 Antigravity 里的项目分开统计（同一文件夹建了业务和开发两个项目时各自独立算）；同时开多个窗口时，总用时按各场相加，实际在线时长会去重。</li>' +
                '<li>后台跑长任务（1 小时内）会按连续工作保留，不会被暂停计时误切；不到 1 分钟的小对话按 1 分钟算。</li>' +
              '</ol>' +
              '<div class="energy-diagnostics" id="energy-diagnostics">' + escapeHtmlShell(diagText) + '</div>' +
            '</div>' +
            '<div class="energy-settings-section">' +
              '<div class="energy-settings-label">分类管理</div>' +
              '<div class="energy-cat-list" id="energy-cat-list">' + catsHtml + '</div>' +
              '<div class="energy-cat-editor" id="energy-cat-editor">' +
                '<input class="energy-input" id="input-energy-cat-name" type="text" placeholder="分类名称，例如：客户沟通" value="' + escapeHtmlShell(energyCategoryName) + '" />' +
                '<div class="energy-swatch-row" id="energy-swatch-row">' + swatches + '</div>' +
                '<div class="energy-inline-row">' +
                  '<button type="button" class="btn-primary" data-energy-cat-save="1">' + editingLabel + '</button>' +
                  (energyCategoryEditingId ? '<button type="button" class="energy-btn-quiet" data-energy-cat-cancel="1">取消编辑</button>' : '') +
                '</div>' +
              '</div>' +
              '<div class="energy-settings-hint">内置分类可改名改色但不能删除；删除自定义分类后，归到该分类的项目会自动回落到「未分类」，不会丢数据。</div>' +
            '</div>' +
            '<div class="energy-settings-section">' +
              '<div class="energy-settings-label">已隐藏的项目</div>' +
              '<div class="energy-hidden-list" id="energy-hidden-list">' + hiddenHtml + '</div>' +
            '</div>' +
          '</div>';
        energySettingsOverlayEl.classList.remove('hidden');
      }

      function renderEnergyModal() {
        if (!energyModalRootEl) return;
        const prevBody = document.getElementById('energy-modal-body');
        const scrollTop = prevBody ? prevBody.scrollTop : 0;
        const payload = energyStats;
        const granularity = (payload && payload.granularity) || energyGranularity || 'week';
        const status = payload && payload.alertStatus ? payload.alertStatus : energyAlertStatus;
        let bodyHtml = '';
        if (energyError && !payload) {
          bodyHtml = buildEnergyAlertBannerHtml(status) +
            '<div class="energy-card energy-empty-card" id="energy-empty-card">' +
              '<div class="energy-empty-title">统计暂时没加载出来</div>' +
              '<div class="energy-empty-sub">' + escapeHtmlShell(energyError) + '</div>' +
              '<button type="button" class="btn-secondary" data-energy-retry="1">重新试一次</button>' +
            '</div>';
        } else if (payload) {
          bodyHtml =
            buildEnergyAlertBannerHtml(status) +
            buildEnergyOverviewHtml(payload) +
            buildEnergyTrendHtml(payload) +
            buildEnergyProjectsSectionHtml(payload) +
            '<div class="energy-foot" id="energy-foot">相邻操作间隔超过 ' + (Number(payload.idleThresholdMinutes) || 15) + ' 分钟自动暂停计时 · 跨天按实际日期拆分</div>';
        } else if (energyLoading) {
          bodyHtml = buildEnergyAlertBannerHtml(status) +
            '<div class="energy-card energy-loading-card" id="energy-loading-card"><span class="energy-loading-dot"></span><span>正在整理本地对话用时…</span></div>';
        } else {
          bodyHtml = buildEnergyAlertBannerHtml(status) +
            '<div class="energy-card energy-empty-card"><div class="energy-empty-title">正在准备精力统计</div></div>';
        }
        energyModalRootEl.innerHTML =
          buildEnergyHeadHtml(payload, granularity) +
          '<div class="energy-modal-body" id="energy-modal-body"><div class="energy-page" id="energy-page">' + bodyHtml + '</div></div>';
        const newBody = document.getElementById('energy-modal-body');
        if (newBody) {
          newBody.scrollTop = scrollTop;
          newBody.addEventListener('scroll', function () {
            if (energyTagPopoverKey || energyMenuKey) closeEnergyPopovers();
          }, { passive: true });
        }
        renderEnergySettingsOverlay();
      }

      function openEnergyModal() {
        if (!energyModalEl) return;
        energyModalOpen = true;
        closeEnergyPopovers();
        energySettingsOpen = false;
        energyInlinePanel = null;
        if (typeof hideAllShellPopovers === 'function') hideAllShellPopovers();
        energyModalEl.classList.remove('hidden');
        renderEnergyModal();
        loadEnergyStats({ granularity: energyGranularity || 'week', anchorDate: energyAnchorDate || undefined });
      }

      function closeEnergyModal() {
        energyModalOpen = false;
        closeEnergyPopovers();
        energySettingsOpen = false;
        if (energySettingsOverlayEl) {
          energySettingsOverlayEl.classList.add('hidden');
          energySettingsOverlayEl.innerHTML = '';
        }
        if (energyModalEl) energyModalEl.classList.add('hidden');
      }

      energyStatusPillEl?.addEventListener('click', function (ev) {
        ev.preventDefault();
        openEnergyModal();
      });

      document.addEventListener('click', async function (ev) {
        const target = ev.target;
        if (!(target instanceof HTMLElement)) return;

        if (target === energyModalEl) {
          closeEnergyModal();
          return;
        }
        if (energySettingsOverlayEl && target === energySettingsOverlayEl) {
          energySettingsOpen = false;
          renderEnergyModal();
          return;
        }
        if (target.id === 'energy-modal-close' || target.closest('#energy-modal-close')) {
          closeEnergyModal();
          return;
        }

        const granularityBtn = target.closest('[data-energy-granularity]');
        if (granularityBtn) {
          const g = granularityBtn.getAttribute('data-energy-granularity') || 'week';
          if (energyStats && energyStats.granularity === g) return;
          closeEnergyPopovers();
          energyInlinePanel = null;
          loadEnergyStats({ granularity: g, anchorDate: undefined });
          return;
        }
        const navBtn = target.closest('[data-energy-nav]');
        if (navBtn) {
          if (!energyStats) return;
          const dir = Number(navBtn.getAttribute('data-energy-nav') || '0');
          if (dir > 0 && !energyStats.canGoNext) return;
          const nextAnchor = dir < 0 ? energyStats.prevAnchorDate : energyStats.nextAnchorDate;
          if (nextAnchor) {
            closeEnergyPopovers();
            loadEnergyStats({ granularity: energyStats.granularity, anchorDate: nextAnchor });
          }
          return;
        }
        if (target.closest('[data-energy-retry]')) {
          closeEnergyPopovers();
          loadEnergyStats({ granularity: energyGranularity || 'week', anchorDate: energyAnchorDate || undefined, forceRefresh: true });
          return;
        }
        if (target.closest('[data-energy-refresh]')) {
          closeEnergyPopovers();
          loadEnergyStats({ granularity: energyGranularity || 'week', anchorDate: energyAnchorDate || undefined, forceRefresh: true });
          return;
        }
        if (target.closest('[data-energy-open-settings]')) {
          energySettingsOpen = true;
          energyCategoryEditingId = '';
          energyCategoryName = '';
          energyCategoryColor = 'primary';
          closeEnergyPopovers();
          energyInlinePanel = null;
          renderEnergyModal();
          return;
        }
        if (target.closest('[data-energy-close-settings]')) {
          energySettingsOpen = false;
          renderEnergyModal();
          return;
        }
        const thresholdBtn = target.closest('[data-energy-threshold]');
        if (thresholdBtn) {
          const mins = Number(thresholdBtn.getAttribute('data-energy-threshold') || '15');
          if (energyStats && Number(energyStats.idleThresholdMinutes) === mins) return;
          await energyMutate('updateEnergySettings', { idleThresholdMinutes: mins });
          return;
        }
        if (target.closest('[data-energy-save-alert-settings]')) {
          const daysEl = document.getElementById('energy-input-alert-days');
          const minEl = document.getElementById('energy-input-alert-minutes');
          const toolEl = document.getElementById('energy-input-alert-tool');
          const gapEl = document.getElementById('energy-input-alert-gap');
          const daysVal = Number(daysEl && daysEl.value);
          const minVal = Number(minEl && minEl.value);
          const toolVal = Number(toolEl && toolEl.value);
          const gapVal = Number(gapEl && gapEl.value);
          if (!Number.isFinite(daysVal) || daysVal < 1 || daysVal > 90) {
            showAlertCard('warn', '统计天数请填 1 到 90 之间');
            return;
          }
          if (!Number.isFinite(minVal) || minVal < 0 || minVal > 100000) {
            showAlertCard('warn', '最少活跃分钟数不能小于 0');
            return;
          }
          if (!Number.isFinite(toolVal) || toolVal < 0 || toolVal > 100) {
            showAlertCard('warn', '工具占比请填 0 到 100 之间');
            return;
          }
          if (!Number.isFinite(gapVal) || gapVal < 0 || gapVal > 100) {
            showAlertCard('warn', '领先差值请填 0 到 100 之间');
            return;
          }
          await energyMutate('updateEnergySettings', {
            alertWindowDays: Math.round(daysVal),
            alertMinActiveMinutes: Math.round(minVal),
            alertToolMaxRatio: Math.round(toolVal * 100) / 10000,
            alertLeadGapRatio: Math.round(gapVal * 100) / 10000
          });
          return;
        }
        const catEditBtn = target.closest('[data-energy-cat-edit]');
        if (catEditBtn) {
          const cid = catEditBtn.getAttribute('data-energy-cat-edit') || '';
          const cat = ((energyStats && energyStats.categories) || []).find(function (c) { return c.id === cid; });
          if (cat) {
            energyCategoryEditingId = cat.id;
            energyCategoryName = cat.name;
            energyCategoryColor = cat.colorToken || 'primary';
            renderEnergyModal();
          }
          return;
        }
        const catDeleteBtn = target.closest('[data-energy-cat-delete]');
        if (catDeleteBtn) {
          const delId = catDeleteBtn.getAttribute('data-energy-cat-delete') || '';
          if (energyCategoryFilter === delId) energyCategoryFilter = 'all';
          if (energyCategoryEditingId === delId) {
            energyCategoryEditingId = '';
            energyCategoryName = '';
            energyCategoryColor = 'primary';
          }
          await energyMutate('deleteEnergyCategory', { categoryId: delId });
          return;
        }
        const colorBtn = target.closest('[data-energy-cat-color]');
        if (colorBtn) {
          energyCategoryColor = colorBtn.getAttribute('data-energy-cat-color') || 'primary';
          renderEnergyModal();
          return;
        }
        const catSaveBtn = target.closest('[data-energy-cat-save]');
        if (catSaveBtn) {
          const nameInput = document.getElementById('input-energy-cat-name');
          const catName = String((nameInput && nameInput.value) || energyCategoryName || '').trim();
          if (!catName) {
            showAlertCard('warn', '先给分类起个名字');
            return;
          }
          const catPayload = { name: catName, colorToken: energyCategoryColor };
          if (energyCategoryEditingId) catPayload.id = energyCategoryEditingId;
          energyCategoryEditingId = '';
          energyCategoryName = '';
          energyCategoryColor = 'primary';
          await energyMutate('saveEnergyCategory', catPayload);
          return;
        }
        if (target.closest('[data-energy-cat-cancel]')) {
          energyCategoryEditingId = '';
          energyCategoryName = '';
          energyCategoryColor = 'primary';
          renderEnergyModal();
          return;
        }
        const unhideBtn = target.closest('[data-energy-unhide]');
        if (unhideBtn) {
          await energyMutate('setEnergyProjectHidden', { canonicalKey: unhideBtn.getAttribute('data-energy-unhide') || '', hidden: false });
          return;
        }
        const filterBtn = target.closest('[data-energy-filter]');
        if (filterBtn) {
          energyCategoryFilter = filterBtn.getAttribute('data-energy-filter') || 'all';
          closeEnergyPopovers();
          energyInlinePanel = null;
          renderEnergyModal();
          return;
        }
        const drillBtn = target.closest('[data-energy-drill-granularity]');
        if (drillBtn) {
          const dg = drillBtn.getAttribute('data-energy-drill-granularity') || '';
          const da = drillBtn.getAttribute('data-energy-drill-anchor') || '';
          if (dg && da) {
            closeEnergyPopovers();
            energyInlinePanel = null;
            loadEnergyStats({ granularity: dg, anchorDate: da });
          }
          return;
        }
        const tagToggle = target.closest('[data-energy-tag-toggle]');
        if (tagToggle) {
          const tk = tagToggle.getAttribute('data-energy-tag-toggle') || '';
          const wasOpen = energyTagPopoverKey === tk;
          closeEnergyPopovers();
          if (!wasOpen) {
            energyTagPopoverKey = tk;
            energyPopoverAnchor = energyCaptureAnchor(tagToggle);
            energyInlinePanel = null;
            if (energyTagPopEl) {
              energyTagPopEl.innerHTML = buildEnergyTagPopHtml(tk);
              energyTagPopEl.classList.remove('hidden');
              positionEnergyPopover();
            }
          }
          return;
        }
        const setCatBtn = target.closest('[data-energy-set-category]');
        if (setCatBtn) {
          const sk = setCatBtn.getAttribute('data-energy-set-category') || '';
          const sc = setCatBtn.getAttribute('data-category-id') || 'uncategorized';
          closeEnergyPopovers();
          await energyMutate('setEnergyProjectCategory', { canonicalKey: sk, categoryId: sc });
          return;
        }
        const menuToggle = target.closest('[data-energy-menu-toggle]');
        if (menuToggle) {
          const mk = menuToggle.getAttribute('data-energy-menu-toggle') || '';
          const wasOpen = energyMenuKey === mk;
          closeEnergyPopovers();
          if (!wasOpen) {
            energyMenuKey = mk;
            energyPopoverAnchor = energyCaptureAnchor(menuToggle);
            energyInlinePanel = null;
            if (energyMenuPopEl) {
              energyMenuPopEl.innerHTML = buildEnergyMenuPopHtml(mk);
              energyMenuPopEl.classList.remove('hidden');
              positionEnergyPopover();
            }
          }
          return;
        }
        const renameOpen = target.closest('[data-energy-rename-open]');
        if (renameOpen) {
          const rk = renameOpen.getAttribute('data-energy-rename-open') || '';
          const proj = ((energyStats && energyStats.projects) || []).find(function (p) { return p.canonicalKey === rk; });
          closeEnergyPopovers();
          energyInlinePanel = { kind: 'rename', key: rk, value: proj ? (proj.displayName || '') : '' };
          renderEnergyModal();
          const rnInput = document.getElementById('input-energy-rename');
          if (rnInput && rnInput.focus) {
            rnInput.focus();
            if (rnInput.select) rnInput.select();
          }
          return;
        }
        const mergeOpen = target.closest('[data-energy-merge-open]');
        if (mergeOpen) {
          const mgk = mergeOpen.getAttribute('data-energy-merge-open') || '';
          closeEnergyPopovers();
          energyInlinePanel = { kind: 'merge', key: mgk };
          renderEnergyModal();
          return;
        }
        const unmergeOpen = target.closest('[data-energy-unmerge-open]');
        if (unmergeOpen) {
          const uk = unmergeOpen.getAttribute('data-energy-unmerge-open') || '';
          closeEnergyPopovers();
          energyInlinePanel = { kind: 'unmerge', key: uk };
          renderEnergyModal();
          return;
        }
        if (target.closest('[data-energy-inline-cancel]')) {
          energyInlinePanel = null;
          renderEnergyModal();
          return;
        }
        const renameSave = target.closest('[data-energy-rename-save]');
        if (renameSave) {
          const rsk = renameSave.getAttribute('data-energy-rename-save') || '';
          const ri = document.getElementById('input-energy-rename');
          const val = String((ri && ri.value) || '').trim();
          energyInlinePanel = null;
          await energyMutate('renameEnergyProject', { canonicalKey: rsk, alias: val });
          return;
        }
        const mergeSave = target.closest('[data-energy-merge-save]');
        if (mergeSave) {
          const msk = mergeSave.getAttribute('data-energy-merge-save') || '';
          const sel = document.getElementById('select-energy-merge-target');
          const targetKey = sel && sel.value ? sel.value : '';
          if (!targetKey) {
            showAlertCard('warn', '先选一个要合并到的项目');
            return;
          }
          energyInlinePanel = null;
          await energyMutate('mergeEnergyProjects', { sourceKey: msk, targetKey: targetKey });
          return;
        }
        const unmergeBtn = target.closest('[data-energy-unmerge]');
        if (unmergeBtn) {
          const usk = unmergeBtn.getAttribute('data-energy-unmerge') || '';
          energyInlinePanel = null;
          await energyMutate('unmergeEnergyProject', { sourceKey: usk });
          return;
        }
        const hideBtn = target.closest('[data-energy-hide]');
        if (hideBtn) {
          const hk = hideBtn.getAttribute('data-energy-hide') || '';
          closeEnergyPopovers();
          energyInlinePanel = null;
          energyExpandedProjects.delete(hk);
          await energyMutate('setEnergyProjectHidden', { canonicalKey: hk, hidden: true });
          return;
        }
        const toggleProj = target.closest('[data-energy-toggle-project]');
        if (toggleProj) {
          const pk = toggleProj.getAttribute('data-energy-toggle-project') || '';
          if (energyExpandedProjects.has(pk)) energyExpandedProjects.delete(pk);
          else energyExpandedProjects.add(pk);
          closeEnergyPopovers();
          energyInlinePanel = null;
          renderEnergyModal();
          return;
        }
        if (energyTagPopoverKey || energyMenuKey) {
          if (!target.closest('.energy-pop') && !target.closest('[data-energy-tag-toggle]') && !target.closest('[data-energy-menu-toggle]')) {
            closeEnergyPopovers();
          }
        }
      });

      window.addEventListener('resize', function () {
        if (energyTagPopoverKey || energyMenuKey) closeEnergyPopovers();
      });

      window.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape') return;
        if (!energyModalOpen && !energySettingsOpen) return;
        if (energyTagPopoverKey || energyMenuKey) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          closeEnergyPopovers();
          return;
        }
        if (energySettingsOpen) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          energySettingsOpen = false;
          renderEnergyModal();
          return;
        }
        if (energyModalOpen) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          closeEnergyModal();
        }
      }, true);

      document.addEventListener('input', function (ev) {
        const target = ev.target;
        if (!(target instanceof HTMLElement)) return;
        if (target.id === 'input-energy-project-search') {
          energySearchQuery = target.value || '';
          const listEl = document.getElementById('energy-project-list');
          if (listEl && energyStats) listEl.innerHTML = buildEnergyProjectListHtml(energyStats);
          return;
        }
        if (target.id === 'input-energy-cat-name') {
          energyCategoryName = target.value || '';
          return;
        }
        if (target.id === 'input-energy-rename') {
          if (energyInlinePanel) energyInlinePanel.value = target.value || '';
        }
      });

      document.addEventListener('keydown', function (ev) {
        const target = ev.target;
        if (!(target instanceof HTMLElement)) return;
        if (ev.key !== 'Enter') return;
        if (target.id === 'input-energy-rename') {
          ev.preventDefault();
          const btn = document.querySelector('[data-energy-rename-save]');
          if (btn) btn.click();
        } else if (target.id === 'input-energy-cat-name') {
          ev.preventDefault();
          const saveBtn = document.querySelector('[data-energy-cat-save]');
          if (saveBtn) saveBtn.click();
        }
      });

      if (api && typeof api.onEnergyAlertChanged === 'function') {
        api.onEnergyAlertChanged(function (status) {
          if (status && status.level) applyEnergyAlertStatus(status);
        });
      }
      renderEnergyStatusPill(null);
      setTimeout(function () {
        void loadEnergyAlertStatus();
      }, 0);
`;
