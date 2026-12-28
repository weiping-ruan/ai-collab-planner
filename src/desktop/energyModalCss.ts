export const DESKTOP_ENERGY_CSS = String.raw`
    /* ================= 顶栏精力状态胶囊 + 精力统计面板 ================= */
    html[data-theme="dark"] {
      --energy-card-bg: #2b2d30;
      --energy-muted-bg: rgba(255, 255, 255, 0.06);
      --energy-ok: #3fb950;
      --energy-warn: #f59e0b;
      --energy-primary: #3794ff;
      --energy-purple: #a78bfa;
      --energy-teal: #2dd4bf;
      --energy-rose: #fb7185;
      --energy-bar-track: rgba(255, 255, 255, 0.08);
      --energy-border-strong: rgba(255, 255, 255, 0.24);
      --energy-pop-bg: #2b2d30;
      --energy-ok-bg: rgba(63, 185, 80, 0.14);
      --energy-warn-bg: rgba(245, 158, 11, 0.16);
      --energy-banner-bg: rgba(245, 158, 11, 0.14);
      --energy-banner-border: rgba(245, 158, 11, 0.48);
      --energy-banner-fg: #fbbf24;
      --energy-warning-pill-bg: rgba(245, 158, 11, 0.2);
      --energy-warning-pill-border: rgba(245, 158, 11, 0.65);
      --energy-warning-pill-fg: #fcd34d;
      --energy-normal-pill-bg: rgba(46, 160, 67, 0.14);
      --energy-normal-pill-border: rgba(46, 160, 67, 0.38);
      --energy-normal-pill-fg: #7ee787;
      --energy-unclassified-bg: rgba(255, 255, 255, 0.07);
      --energy-unclassified-fg: #d4d4d4;
    }
    html[data-theme="light"] {
      --energy-card-bg: #ffffff;
      --energy-muted-bg: #f5f5f7;
      --energy-ok: #16a34a;
      --energy-warn: #d97706;
      --energy-primary: #0066cc;
      --energy-purple: #7c3aed;
      --energy-teal: #0d9488;
      --energy-rose: #e11d48;
      --energy-bar-track: rgba(0, 0, 0, 0.055);
      --energy-border-strong: rgba(0, 0, 0, 0.22);
      --energy-pop-bg: #ffffff;
      --energy-ok-bg: rgba(22, 163, 74, 0.1);
      --energy-warn-bg: rgba(245, 158, 11, 0.13);
      --energy-banner-bg: rgba(245, 158, 11, 0.12);
      --energy-banner-border: rgba(217, 119, 6, 0.45);
      --energy-banner-fg: #9a5b00;
      --energy-warning-pill-bg: rgba(245, 158, 11, 0.15);
      --energy-warning-pill-border: rgba(217, 119, 6, 0.58);
      --energy-warning-pill-fg: #9a5b00;
      --energy-normal-pill-bg: rgba(22, 163, 74, 0.08);
      --energy-normal-pill-border: rgba(22, 163, 74, 0.3);
      --energy-normal-pill-fg: #15803d;
      --energy-unclassified-bg: rgba(0, 0, 0, 0.045);
      --energy-unclassified-fg: #3f4650;
    }

    /* 顶栏常驻状态胶囊：高度圆角与 .tb-btn 协调，窄窗自动切换精简文案 */
    .energy-status-pill {
      height: 26px;
      max-width: 260px;
      padding: 0 10px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      font-weight: 550;
      font-family: inherit;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      overflow: hidden;
      transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
    }
    .energy-status-pill > span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .energy-status-pill:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .energy-status-pill.is-empty {
      color: var(--muted);
      border-color: transparent;
    }
    .energy-status-pill.is-normal {
      background: var(--energy-normal-pill-bg);
      border-color: var(--energy-normal-pill-border);
      color: var(--energy-normal-pill-fg);
    }
    .energy-status-pill.is-normal:hover {
      filter: brightness(1.06);
      background: var(--energy-normal-pill-bg);
      color: var(--energy-normal-pill-fg);
    }
    .energy-status-pill.is-unclassified {
      background: var(--energy-unclassified-bg);
      border-color: var(--border);
      color: var(--energy-unclassified-fg);
    }
    .energy-status-pill.is-unclassified:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .energy-status-pill.is-warning {
      background: var(--energy-warning-pill-bg);
      border-color: var(--energy-warning-pill-border);
      color: var(--energy-warning-pill-fg);
      font-weight: 680;
      box-shadow: 0 0 0 1px rgba(245, 158, 11, 0.08) inset;
    }
    .energy-status-pill.is-warning:hover {
      background: var(--energy-warning-pill-bg);
      border-color: var(--energy-warning-pill-border);
      color: var(--energy-warning-pill-fg);
      filter: brightness(1.06);
    }
    .energy-status-short,
    .energy-status-mini {
      display: none;
    }
    @media (max-width: 1180px) {
      .energy-status-pill .energy-status-main { display: none; }
      .energy-status-pill .energy-status-short { display: inline; }
    }
    @media (max-width: 980px) {
      .energy-status-pill .energy-status-short { display: none; }
      .energy-status-pill .energy-status-mini { display: inline; }
      .energy-status-pill { max-width: 170px; }
    }

    /* 精力统计大弹窗 */
    .energy-modal-backdrop {
      padding: clamp(12px, 4vh, 36px) 16px;
      align-items: flex-start;
      z-index: 3000;
    }
    .energy-modal-card {
      width: min(940px, calc(100vw - 32px));
      height: min(90vh, 920px);
      max-height: 100%;
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .energy-modal-root {
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1 1 auto;
    }
    .energy-modal-head {
      flex-shrink: 0;
      padding: 13px 18px 11px;
      border-bottom: 1px solid var(--border);
      background: var(--modal-bg);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .energy-modal-title-row {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .energy-modal-title {
      margin: 0;
      font-size: 16px;
      font-weight: 720;
      letter-spacing: -0.01em;
    }
    .energy-modal-sub {
      font-size: 11.5px;
      color: var(--muted);
    }
    .energy-modal-toolbar {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .energy-toolbar-spacer { flex: 1 1 auto; min-width: 4px; }
    .energy-close-btn { min-height: 26px; padding: 2px 11px; }

    .energy-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 8px;
      background: var(--energy-muted-bg);
      border: 1px solid var(--border);
    }
    .energy-seg-btn {
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      font-family: inherit;
    }
    .energy-seg-btn:hover { color: var(--fg); }
    .energy-seg-btn.active {
      background: var(--energy-card-bg);
      color: var(--fg);
      border-color: var(--border);
      font-weight: 680;
    }
    .energy-period-nav { display: inline-flex; align-items: center; gap: 2px; }
    .energy-period-btn {
      border: 1px solid var(--border);
      background: var(--energy-card-bg);
      color: var(--fg);
      width: 26px;
      height: 26px;
      border-radius: 7px;
      cursor: pointer;
      font-size: 15px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .energy-period-btn:hover:not(:disabled) { background: var(--hover); }
    .energy-period-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .energy-period-label {
      font-size: 12px;
      color: var(--fg);
      font-weight: 550;
      padding: 0 5px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .energy-settings-btn,
    .energy-refresh-btn {
      min-height: 26px;
      height: 26px;
      padding: 2px 10px;
      font-size: 12px;
      white-space: nowrap;
    }

    .energy-modal-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 13px 18px 18px;
      background: var(--bg);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .energy-page {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }

    /* 顶部不可关闭预警横幅 */
    .energy-alert-banner {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 9px 13px;
      border-radius: 10px;
      background: var(--energy-banner-bg);
      border: 1px solid var(--energy-banner-border);
      color: var(--fg);
    }
    .energy-alert-banner.hidden { display: none; }
    .energy-alert-banner-icon {
      font-size: 16px;
      line-height: 1.3;
      color: var(--energy-warn);
      flex-shrink: 0;
    }
    .energy-alert-banner-body { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .energy-alert-banner-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--energy-banner-fg);
    }
    .energy-alert-banner-text {
      font-size: 12px;
      line-height: 1.55;
      color: var(--fg);
      user-select: text;
    }

    .energy-card {
      background: var(--energy-card-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 13px 16px;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
    }
    html[data-theme="dark"] .energy-card { box-shadow: none; }
    .energy-loading-card {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      color: var(--muted);
      font-size: 12.5px;
      padding: 34px 18px;
    }
    .energy-loading-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--energy-primary);
      opacity: 0.75;
      animation: energyPulse 1.1s ease-in-out infinite;
    }
    @keyframes energyPulse {
      0%, 100% { opacity: 0.35; transform: scale(0.85); }
      50% { opacity: 1; transform: scale(1.1); }
    }
    .energy-empty-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 28px 18px;
      text-align: center;
    }
    .energy-empty-title { font-size: 14px; font-weight: 650; }
    .energy-empty-sub { font-size: 12.5px; color: var(--muted); }

    /* 精力占比对比卡片 */
    .energy-overview-card { display: flex; flex-direction: column; gap: 11px; }
    .energy-overview-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
    }
    .energy-total-block { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .energy-total-label { font-size: 11.5px; color: var(--muted); font-weight: 600; letter-spacing: 0.02em; }
    .energy-total-value {
      font-size: 28px;
      font-weight: 720;
      letter-spacing: -0.02em;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
    }
    .energy-overview-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--muted);
    }
    .energy-parallel-hint {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--energy-muted-bg);
      color: var(--muted);
      font-size: 11px;
    }
    .energy-balance-pill {
      display: inline-flex;
      align-items: center;
      max-width: 100%;
      padding: 7px 11px;
      border-radius: 10px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.5;
      border: 1px solid transparent;
    }
    .energy-balance-pill.is-warn {
      background: var(--energy-warn-bg);
      color: var(--energy-warn);
      border-color: rgba(180, 83, 9, 0.18);
    }
    .energy-balance-pill.is-ok {
      background: var(--energy-ok-bg);
      color: var(--energy-ok);
      border-color: rgba(21, 128, 61, 0.16);
    }
    .energy-balance-pill.is-muted { background: var(--energy-muted-bg); color: var(--muted); }
    .energy-stack-bar {
      display: flex;
      width: 100%;
      height: 14px;
      border-radius: 999px;
      overflow: hidden;
      background: var(--energy-bar-track);
      gap: 1px;
    }
    .energy-stack-bar.is-empty { background: var(--energy-bar-track); }
    .energy-stack-seg {
      border: none;
      padding: 0;
      height: 100%;
      cursor: pointer;
      min-width: 3px;
      opacity: 0.92;
      transition: opacity 0.12s ease;
    }
    .energy-stack-seg:hover { opacity: 1; }
    .energy-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
    .energy-legend-item { display: inline-flex; align-items: center; gap: 4px; }
    .energy-legend-item.is-zero { opacity: 0.5; }
    .energy-legend-btn {
      border: none;
      background: transparent;
      padding: 3px 4px;
      border-radius: 6px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--fg);
      font-family: inherit;
    }
    .energy-legend-btn:hover:not(:disabled) { background: var(--energy-muted-bg); }
    .energy-legend-btn:disabled { cursor: default; }
    .energy-dot { width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; display: inline-block; }
    .energy-legend-name { font-weight: 550; }
    .energy-legend-val { color: var(--muted); font-variant-numeric: tabular-nums; }
    .energy-legend-pct {
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      min-width: 34px;
      text-align: right;
    }
    .energy-uncat-guide {
      border: none;
      background: transparent;
      color: var(--energy-primary);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 5px;
      font-family: inherit;
    }
    .energy-uncat-guide:hover { background: rgba(37, 99, 235, 0.08); }

    /* 趋势分布 */
    .energy-card-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .energy-card-title { margin: 0; font-size: 14px; font-weight: 700; }
    .energy-card-sub { font-size: 11.5px; color: var(--muted); }
    .energy-bars { display: flex; align-items: stretch; gap: 4px; min-height: 176px; }
    .energy-bars-day { gap: 2px; }
    .energy-bar-col {
      flex: 1 1 0;
      min-width: 0;
      border: none;
      background: transparent;
      padding: 0;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      color: var(--muted);
      font-family: inherit;
      border-radius: 7px;
    }
    .energy-bar-col:hover { background: var(--energy-muted-bg); }
    .energy-bar-col:not([data-energy-drill-granularity]) { cursor: default; }
    .energy-bar-col:not([data-energy-drill-granularity]):hover { background: transparent; }
    .energy-bar-val {
      height: 14px;
      font-size: 10px;
      line-height: 14px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .energy-bar-col.has-data .energy-bar-val { color: var(--fg); font-weight: 600; }
    .energy-bars-day .energy-bar-val { font-size: 9px; letter-spacing: -0.02em; }
    .energy-bar-track {
      width: 100%;
      height: 112px;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      border-bottom: 1px solid var(--border);
    }
    .energy-bar-fill {
      width: 72%;
      max-width: 34px;
      min-height: 0;
      display: flex;
      flex-direction: column-reverse;
      border-radius: 6px 6px 2px 2px;
      overflow: hidden;
      background: var(--energy-muted-bg);
      transition: height 0.18s ease;
    }
    .energy-bars-day .energy-bar-fill { width: 84%; max-width: 22px; }
    .energy-bars-total .energy-bar-fill { width: 62%; max-width: 28px; }
    .energy-bar-seg { display: block; width: 100%; min-height: 1px; }
    .energy-bar-label {
      font-size: 10.5px;
      line-height: 13px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
      min-height: 13px;
    }
    .energy-bars-day .energy-bar-label { font-size: 10px; }
    .energy-bar-sublabel {
      font-size: 10px;
      line-height: 12px;
      color: var(--muted);
      opacity: 0.8;
      white-space: nowrap;
      min-height: 12px;
    }
    .energy-trend-empty { margin-top: 8px; text-align: center; font-size: 12px; color: var(--muted); }

    /* 各项目用时排行 */
    .energy-projects-section { display: flex; flex-direction: column; gap: 10px; }
    .energy-section-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 2px 2px 0;
    }
    .energy-section-title { margin: 0; font-size: 14px; font-weight: 700; }
    .energy-section-sub { font-size: 11.5px; color: var(--muted); margin-left: 6px; }
    .energy-project-tools { min-width: 180px; }
    .energy-search {
      width: 210px;
      max-width: 100%;
      height: 30px;
      padding: 4px 9px;
      font-size: 12px;
      border-radius: 6px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--fg);
      outline: none;
      font-family: inherit;
    }
    .energy-search:focus { border-color: var(--energy-primary); }
    .energy-filter-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .energy-filter-pill {
      border: 1px solid var(--border);
      background: var(--energy-card-bg);
      color: var(--muted);
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      font-family: inherit;
    }
    .energy-filter-pill:hover { color: var(--fg); background: var(--hover); }
    .energy-filter-pill.active {
      background: var(--energy-primary);
      border-color: var(--energy-primary);
      color: #ffffff;
      font-weight: 650;
    }
    .energy-project-list { display: flex; flex-direction: column; gap: 8px; }
    .energy-empty-inline {
      padding: 20px 10px;
      text-align: center;
      color: var(--muted);
      font-size: 12.5px;
      background: var(--energy-card-bg);
      border: 1px dashed var(--border);
      border-radius: 10px;
    }
    .energy-proj-row {
      position: relative;
      background: var(--energy-card-bg);
      border: 1px solid var(--border);
      border-radius: 11px;
    }
    .energy-proj-row.is-expanded { border-color: var(--energy-border-strong); }
    .energy-proj-body {
      padding: 11px 13px 10px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-radius: 11px;
    }
    .energy-proj-body:hover { background: var(--energy-muted-bg); }
    .energy-proj-top {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .energy-proj-name { font-size: 13px; font-weight: 650; color: var(--fg); overflow-wrap: anywhere; }
    .energy-tag-pill {
      border: 1px solid var(--border);
      background: var(--energy-card-bg);
      color: var(--fg);
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      font-family: inherit;
    }
    .energy-tag-pill:hover { border-color: var(--energy-primary); color: var(--energy-primary); }
    .energy-tag-pill.is-uncat { color: var(--muted); border-style: dashed; }
    .energy-chip {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--energy-muted-bg);
      color: var(--muted);
      font-size: 10.5px;
      font-weight: 550;
      white-space: nowrap;
    }
    .energy-chip.is-bg { background: var(--energy-muted-bg); color: var(--muted); }
    .energy-proj-spacer { flex: 1; min-width: 4px; }
    .energy-proj-time {
      font-size: 12.5px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .energy-proj-ratio {
      font-size: 12px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      min-width: 34px;
      text-align: right;
      white-space: nowrap;
    }
    .energy-proj-sessions { font-size: 11.5px; color: var(--muted); white-space: nowrap; }
    .energy-proj-more {
      border: none;
      background: transparent;
      color: var(--muted);
      width: 26px;
      height: 24px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 15px;
      line-height: 1;
    }
    .energy-proj-more:hover { background: var(--energy-muted-bg); color: var(--fg); }
    .energy-proj-progress {
      height: 5px;
      border-radius: 999px;
      background: var(--energy-bar-track);
      overflow: hidden;
    }
    .energy-proj-progress > span { display: block; height: 100%; border-radius: 999px; min-width: 2px; }

    /* 行内展开与内联面板 */
    .energy-inline-panel {
      margin: 0 12px 12px;
      padding: 11px 12px;
      border-radius: 9px;
      background: var(--energy-muted-bg);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .energy-inline-title { font-size: 12px; font-weight: 650; }
    .energy-inline-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .energy-inline-row .energy-input { flex: 1 1 180px; min-width: 140px; height: 30px; padding: 4px 9px; font-size: 12px; }
    .energy-inline-row .energy-select { flex: 1 1 180px; }
    .energy-inline-hint { font-size: 11.5px; color: var(--muted); line-height: 1.5; }
    .energy-merge-source-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 7px;
      background: var(--energy-card-bg);
      border: 1px solid var(--border);
      font-size: 12px;
    }
    .energy-sessions-panel {
      border-top: 1px solid var(--border);
      padding: 8px 12px 10px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .energy-session-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 8px;
      border-radius: 8px;
    }
    .energy-session-row:hover { background: var(--energy-muted-bg); }
    .energy-session-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
    .energy-session-title { font-size: 12.5px; font-weight: 550; color: var(--fg); overflow-wrap: anywhere; }
    .energy-session-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .energy-foot {
      text-align: center;
      font-size: 11.5px;
      color: var(--muted);
      padding: 2px 0 4px;
      line-height: 1.5;
    }

    /* 顶层固定定位下拉浮层（挂载 body，绝不随弹窗滚动漂移） */
    .energy-pop {
      position: fixed;
      z-index: 3600;
      background: var(--energy-pop-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 5px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.18);
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 168px;
      max-width: min(280px, 86vw);
      max-height: min(320px, 60vh);
      overflow-y: auto;
      visibility: hidden;
    }
    .energy-pop.hidden { display: none; }
    html[data-theme="dark"] .energy-pop { box-shadow: 0 14px 34px rgba(0, 0, 0, 0.5); }
    .energy-tag-option {
      border: none;
      background: transparent;
      color: var(--fg);
      padding: 7px 9px;
      border-radius: 7px;
      font-size: 12px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      text-align: left;
      font-family: inherit;
    }
    .energy-tag-option:hover { background: var(--energy-muted-bg); }
    .energy-tag-option.active { background: var(--energy-muted-bg); font-weight: 650; }
    .energy-tag-check { margin-left: auto; color: var(--energy-primary); font-weight: 700; }
    .energy-menu-item {
      border: none;
      background: transparent;
      color: var(--fg);
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 12px;
      cursor: pointer;
      text-align: left;
      white-space: nowrap;
      font-family: inherit;
    }
    .energy-menu-item:hover { background: var(--energy-muted-bg); }
    .energy-menu-item.is-danger { color: var(--energy-warn); }

    /* 统计规则与分类弹层 */
    .energy-settings-overlay {
      position: fixed;
      inset: 0;
      z-index: 3300;
      background: rgba(0, 0, 0, 0.38);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .energy-settings-overlay.hidden { display: none; }
    .energy-settings-modal {
      width: min(620px, 94vw);
      max-height: 86vh;
      overflow-y: auto;
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 11px;
      box-shadow: var(--shadow);
      padding: 15px 19px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .energy-settings-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .energy-settings-head-title { margin: 0; font-size: 14px; font-weight: 700; }
    .energy-settings-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
    }
    .energy-settings-section:last-child { border-bottom: none; padding-bottom: 0; }
    .energy-settings-label { font-size: 12.5px; font-weight: 680; color: var(--fg); }
    .energy-settings-hint { font-size: 11.5px; color: var(--muted); line-height: 1.55; }
    .energy-threshold-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .energy-threshold-btn {
      border: 1px solid var(--border);
      background: var(--energy-card-bg);
      color: var(--fg);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      cursor: pointer;
      font-family: inherit;
    }
    .energy-threshold-btn:hover { background: var(--hover); }
    .energy-threshold-btn.active {
      border-color: var(--energy-primary);
      color: var(--energy-primary);
      background: rgba(55, 148, 255, 0.1);
      font-weight: 650;
    }
    .energy-alert-rule-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px 12px;
    }
    .energy-alert-rule-field {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--fg);
      min-width: 0;
    }
    .energy-alert-rule-field input {
      width: 64px;
      height: 28px;
      padding: 2px 6px;
      border-radius: 6px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--fg);
      font-size: 12px;
      text-align: center;
      font-variant-numeric: tabular-nums;
      outline: none;
    }
    .energy-alert-rule-field input:focus { border-color: var(--energy-primary); }
    .energy-alert-rule-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .energy-notes {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 12px;
      line-height: 1.5;
      color: var(--fg);
    }
    .energy-diagnostics {
      font-size: 11.5px;
      color: var(--muted);
      background: var(--energy-muted-bg);
      padding: 7px 10px;
      border-radius: 8px;
      line-height: 1.5;
    }
    .energy-cat-list { display: flex; flex-direction: column; gap: 5px; }
    .energy-cat-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--energy-card-bg);
      font-size: 12px;
    }
    .energy-cat-row.is-editing { border-color: var(--energy-primary); }
    .energy-cat-name { font-weight: 550; overflow-wrap: anywhere; }
    .energy-cat-actions { margin-left: auto; display: inline-flex; gap: 2px; }
    .energy-danger-btn { color: var(--energy-warn); }
    .energy-cat-editor {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 10px;
      border-radius: 9px;
      background: var(--energy-muted-bg);
      border: 1px solid var(--border);
    }
    .energy-cat-editor .energy-input {
      width: 100%;
      height: 30px;
      padding: 4px 9px;
      font-size: 12px;
      border-radius: 6px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--fg);
      outline: none;
      font-family: inherit;
    }
    .energy-cat-editor .energy-input:focus { border-color: var(--energy-primary); }
    .energy-swatch-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .energy-swatch {
      width: 22px;
      height: 22px;
      border-radius: 999px;
      border: 2px solid transparent;
      cursor: pointer;
      padding: 0;
      opacity: 0.78;
    }
    .energy-swatch:hover { opacity: 1; }
    .energy-swatch.active {
      opacity: 1;
      border-color: var(--fg);
      box-shadow: 0 0 0 2px var(--modal-bg);
    }
    .energy-hidden-list { display: flex; flex-direction: column; gap: 5px; }
    .energy-hidden-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      font-size: 12px;
    }
    .energy-hidden-name { overflow-wrap: anywhere; }
    .energy-btn-quiet {
      border: none;
      background: transparent;
      color: var(--muted);
      padding: 4px 8px;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
      font-family: inherit;
    }
    .energy-btn-quiet:hover { background: var(--hover); color: var(--fg); }
    .energy-select {
      height: 30px;
      border-radius: 6px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--fg);
      font-size: 12px;
      padding: 2px 6px;
      font-family: inherit;
      outline: none;
    }

    @media (max-width: 760px) {
      .energy-modal-backdrop { padding: 10px; }
      .energy-modal-card { width: calc(100vw - 20px); height: calc(100vh - 20px); }
      .energy-modal-head { padding: 11px 13px 10px; }
      .energy-modal-body { padding: 12px 13px 16px; }
      .energy-bars { gap: 2px; }
      .energy-bar-val { font-size: 9px; }
      .energy-bars-day .energy-bar-val { visibility: hidden; }
      .energy-bar-label { font-size: 9.5px; }
      .energy-bar-sublabel { display: none; }
      .energy-search { width: 100%; }
      .energy-alert-rule-grid { grid-template-columns: minmax(0, 1fr); }
    }
`;
