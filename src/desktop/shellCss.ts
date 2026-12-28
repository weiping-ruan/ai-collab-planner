export const DESKTOP_SHELL_CSS = (options: {
  isMac: boolean;
  initialSidebarWidth: number;
}): string => /* css */ `    html[data-theme="dark"] {
      --bg: #1e1e1e;
      --topbar-bg: #18181a;
      --sidebar-bg: #252526;
      --tabbar-bg: #202023;
      --tab-active-bg: #1e1e1e;
      --fg: #d4d4d4;
      --muted: #8b949e;
      --border: rgba(255, 255, 255, 0.1);
      --hover: rgba(255, 255, 255, 0.08);
      --surface: #252526;
      --input-bg: #2b2d30;
      --input-border: rgba(255, 255, 255, 0.16);
      --accent: #3794ff;
      --danger: #ef4444;
      --amber: #f59e0b;
      --green: #2ea043;
      --modal-bg: #252526;
      --shadow: 0 14px 40px rgba(0, 0, 0, 0.55);
    }

    html[data-theme="light"] {
      --bg: #ffffff;
      --topbar-bg: #f3f3f5;
      --sidebar-bg: #f5f5f7;
      --tabbar-bg: #ececef;
      --tab-active-bg: #ffffff;
      --fg: #1f2328;
      --muted: #656d76;
      --border: rgba(0, 0, 0, 0.11);
      --hover: rgba(0, 0, 0, 0.06);
      --surface: #f5f5f7;
      --input-bg: #ffffff;
      --input-border: rgba(0, 0, 0, 0.18);
      --accent: #0066cc;
      --danger: #dc2626;
      --amber: #d97706;
      --green: #16a34a;
      --modal-bg: #ffffff;
      --shadow: 0 14px 40px rgba(0, 0, 0, 0.18);
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
      font-size: 13px;
      user-select: none;
    }

    .app-root {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100vh;
    }

    /* Top Titlebar & Workbench Controls */
    .topbar {
      height: 42px;
      flex-shrink: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: center;
      gap: 10px;
      padding: 0 12px 0 ${options.isMac ? '78px' : '12px'};
      background: var(--topbar-bg);
      border-bottom: 1px solid var(--border);
      -webkit-app-region: drag;
    }

    @media (max-width: 1180px) {
      .topbar {
        grid-template-columns: minmax(220px, 1.35fr) auto minmax(126px, 0.78fr);
        gap: 8px;
      }
    }

    @media (max-width: 1040px) {
      .topbar {
        grid-template-columns: minmax(230px, 1.45fr) auto minmax(112px, 0.72fr);
        gap: 6px;
      }
      .topbar-new-task-label,
      #topbar-projects-label,
      .topbar-settings-prefix {
        display: none;
      }
      .topbar-new-task-btn,
      #btn-task-projects {
        padding: 0 6px;
      }
    }

    .topbar-left, .topbar-right, .topbar-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }

    .topbar-right {
      justify-content: flex-end;
    }

    .topbar-left > *, .topbar-right > *, .topbar-actions > * {
      -webkit-app-region: no-drag;
    }

    .topbar-center {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      height: 100%;
    }
    .topbar-center > * {
      -webkit-app-region: no-drag;
    }

    /* Current-Topic Segmented Workspace Switcher (distinct from lower underline filter tabs; zero cross-topic distraction) */
    .topbar-topic-tabs {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 8px;
      background: rgba(128, 128, 128, 0.09);
      border: 1px solid var(--border);
    }
    html[data-theme="dark"] .topbar-topic-tabs {
      background: rgba(255, 255, 255, 0.05);
    }
    .topbar-topic-tab {
      height: 24px;
      padding: 0 10px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 0.12s ease, color 0.12s ease, box-shadow 0.12s ease;
    }
    .topbar-topic-tab:hover {
      color: var(--fg);
    }
    .topbar-topic-tab.is-active {
      background: var(--bg);
      color: var(--fg);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }
    .topbar-topic-tab.has-alert-dot {
      position: relative;
    }
    .topbar-topic-tab.has-alert-dot::after {
      content: "";
      position: absolute;
      top: 3px;
      right: 3px;
      width: 5.5px;
      height: 5.5px;
      border-radius: 50%;
      background: #f59e0b;
      box-shadow: 0 0 0 1.5px var(--bg, #fff);
      pointer-events: none;
    }
    html[data-theme="dark"] .topbar-topic-tab.is-active {
      background: rgba(255, 255, 255, 0.12);
      box-shadow: none;
    }
    .topbar-topic-tab svg {
      flex-shrink: 0;
      opacity: 0.78;
    }
    .topbar-topic-tab.is-active svg {
      color: var(--accent);
      opacity: 1;
    }
    .topbar-tab-cnt {
      font-size: 10.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
    }
    .topbar-topic-tab.is-active .topbar-tab-cnt {
      color: var(--accent);
    }
    .topbar-tab-cnt.hidden { display: none; }

    /* Contextual Back Button (symmetrical crisp outlined pill matching 写需求) */
    .tb-btn.topbar-back-btn {
      height: 27px;
      padding: 0 11px 0 8px;
      margin-right: 4px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 12px;
      font-weight: 500;
      transition: border-color 0.14s, color 0.14s, background 0.14s;
    }
    .tb-btn.topbar-back-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
      background: var(--bg);
    }

    /* Low-frequency Topic Settings & Topic Sub-Actions tucked gently right next to Topic pill */
    .topbar-topic-cfg-btn,
    .topbar-topic-sub-btn {
      color: var(--muted);
      font-size: 12px;
      padding: 0 7px;
    }
    .topbar-topic-cfg-btn.active {
      background: var(--hover);
      color: var(--fg);
      font-weight: 500;
    }
    .nav-history-group.is-empty-hist {
      display: none;
    }

    /* On-demand Quiet Drafting Room Button in Top-Right */
    .topbar-draft-btn {
      height: 27px;
      padding: 0 11px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
      transition: border-color 0.14s, color 0.14s, background 0.14s;
    }
    .topbar-draft-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .topbar-draft-btn.is-hidden-in-mode { display: none; }
    .topbar-draft-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 16px;
      height: 16px;
      padding: 0 5px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      background: rgba(37, 99, 235, 0.12);
      color: var(--accent);
    }
    html[data-theme="dark"] .topbar-draft-badge {
      background: rgba(55, 148, 255, 0.18);
    }
    .topbar-draft-badge.hidden { display: none; }
    .tb-btn.is-hidden-in-mode { display: none; }

    .brand-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      font-size: 12.5px;
      color: var(--fg);
      margin-right: 6px;
      white-space: nowrap;
    }

    .brand-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      display: inline-block;
    }

    .tb-btn {
      height: 26px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }

    .tb-btn:hover {
      background: var(--hover);
      color: var(--fg);
    }

    .tb-btn.icon-only {
      padding: 0 7px;
      font-size: 13px;
    }

    .nav-history-group {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      margin: 0 2px;
    }

    .nav-hist-btn {
      width: 24px;
      padding: 0;
      justify-content: center;
    }

    .nav-hist-btn:disabled {
      opacity: 0.42;
      cursor: default;
      pointer-events: none;
    }

    .tb-sep {
      width: 1px;
      height: 16px;
      background: var(--border);
      margin: 0 3px;
      -webkit-app-region: drag;
    }

    /* Active Theme Context Anchor (calm neutral pill, never competes with Primary CTA) */
    .task-context-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      min-width: 136px;
      max-width: 240px;
      padding: 0 9px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: rgba(128, 128, 128, 0.05);
      color: var(--fg);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s, border-color 0.12s;
    }
    html[data-theme="dark"] .task-context-pill {
      background: rgba(255, 255, 255, 0.04);
    }
    .task-context-pill:hover {
      background: var(--hover);
      border-color: rgba(128, 128, 128, 0.34);
    }
    .task-context-pill.is-archived {
      border-style: dashed;
      opacity: 0.85;
    }
    .task-context-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--muted);
      opacity: 0.65;
      flex-shrink: 0;
    }
    .task-context-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .task-context-badge {
      font-size: 10.5px;
      font-weight: 500;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--muted);
      flex-shrink: 0;
    }
    .task-context-badge.hidden {
      display: none !important;
    }
    .task-context-caret {
      font-size: 10px;
      opacity: 0.72;
      flex-shrink: 0;
    }

    .tb-btn.is-muted-empty {
      opacity: 0.52;
    }

    .task-ctx-popover {
      position: fixed;
      top: 44px;
      left: 16px;
      width: 396px;
      max-height: 480px;
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      box-shadow: var(--shadow);
      z-index: 2200;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .task-ctx-popover.hidden { display: none; }
    .task-ctx-search-wrap {
      padding: 8px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .task-ctx-search {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--border);
      background: var(--input-bg);
      color: var(--fg);
      border-radius: 6px;
      padding: 5px 9px;
      font-size: 12px;
      outline: none;
    }
    .task-ctx-search:focus { border-color: var(--accent); }
    .task-ctx-list {
      flex: 1;
      overflow-y: auto;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 340px;
    }
    .task-ctx-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 10px 3px;
      font-size: 11px;
      font-weight: 500;
      color: var(--muted);
      letter-spacing: 0.01em;
      user-select: none;
    }
    .task-ctx-section-count {
      font-variant-numeric: tabular-nums;
      opacity: 0.85;
    }
    .task-ctx-section-divider {
      height: 1px;
      background: var(--border);
      margin: 5px 8px 2px;
      flex-shrink: 0;
    }
    .task-ctx-item {
      position: relative;
      width: 100%;
      min-height: 36px;
      text-align: left;
      border: none;
      background: transparent;
      color: var(--fg);
      padding: 6px 10px;
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12.5px;
      transition: background 0.12s ease;
    }
    .task-ctx-item:hover { background: var(--hover); }
    .task-ctx-item.is-active {
      background: rgba(0, 102, 204, 0.09);
      font-weight: 600;
    }
    .task-ctx-item.is-active:hover {
      background: rgba(0, 102, 204, 0.13);
    }
    html[data-theme="dark"] .task-ctx-item.is-active {
      background: rgba(55, 148, 255, 0.13);
    }
    html[data-theme="dark"] .task-ctx-item.is-active:hover {
      background: rgba(55, 148, 255, 0.18);
    }
    .task-ctx-item.is-open-win-row {
      font-weight: 500;
    }
    .task-ctx-item[data-window-state="closed"] .task-ctx-item-name {
      opacity: 0.86;
    }
    .task-ctx-item[data-window-state="closed"]:hover .task-ctx-item-name {
      opacity: 1;
    }
    .task-ctx-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
      display: inline-block;
    }
    .task-ctx-dot.is-current {
      background: var(--accent);
    }
    .task-ctx-dot.is-open {
      background: var(--green);
    }
    html[data-theme="dark"] .task-ctx-dot.is-open {
      background: #34a853;
    }
    .task-ctx-dot.is-closed {
      width: 6.5px;
      height: 6.5px;
      margin: 0 0.25px;
      border: 1.5px solid var(--muted);
      background: transparent;
      opacity: 0.42;
    }
    .task-ctx-item.is-child-task {
      padding-left: 24px;
      position: relative;
    }
    .task-ctx-item.is-child-task::before {
      content: "";
      position: absolute;
      left: 12px;
      top: 5px;
      bottom: 5px;
      width: 1.5px;
      background: rgba(55, 148, 255, 0.32);
      border-radius: 2px;
    }
    .task-ctx-parent-tag {
      font-size: 10px;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.12);
      padding: 1px 5px;
      border-radius: 4px;
      flex-shrink: 0;
      max-width: 100px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .task-ctx-item-left {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
      flex: 1;
    }
    .task-ctx-item-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .task-ctx-item-resting {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      flex-shrink: 0;
      transition: opacity 0.1s ease;
    }
    .task-ctx-item-actions {
      position: absolute;
      right: 8px;
      top: 50%;
      transform: translateY(-50%);
      display: inline-flex;
      align-items: center;
      gap: 4px;
      opacity: 0;
      transition: opacity 0.1s ease;
    }
    .task-ctx-item:hover .task-ctx-item-resting,
    .task-ctx-item:focus-within .task-ctx-item-resting {
      opacity: 0;
      pointer-events: none;
    }
    .task-ctx-item.is-active:hover .task-ctx-item-resting,
    .task-ctx-item.is-active:focus-within .task-ctx-item-resting {
      min-width: 28px;
    }
    .task-ctx-item.is-open-win-row:hover .task-ctx-item-resting,
    .task-ctx-item.is-open-win-row:focus-within .task-ctx-item-resting {
      min-width: 92px;
    }
    .task-ctx-item[data-window-state="closed"]:hover .task-ctx-item-resting,
    .task-ctx-item[data-window-state="closed"]:focus-within .task-ctx-item-resting {
      min-width: 54px;
    }
    .task-ctx-item:hover .task-ctx-item-actions,
    .task-ctx-item:focus-within .task-ctx-item-actions {
      opacity: 1;
    }
    .task-ctx-item-meta {
      font-size: 11px;
      font-weight: 400;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .task-ctx-status-pill {
      display: inline-flex;
      align-items: center;
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1.2;
      padding: 2px 6px;
      border-radius: 4px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .task-ctx-status-pill.is-current {
      color: var(--accent);
      background: rgba(0, 102, 204, 0.1);
    }
    html[data-theme="dark"] .task-ctx-status-pill.is-current {
      color: #6cb6ff;
      background: rgba(55, 148, 255, 0.16);
    }
    .task-ctx-item-del,
    .task-ctx-item-win,
    .task-ctx-item-sub,
    .task-ctx-arch-act {
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      border-radius: 5px;
      padding: 4px;
      font-size: 11px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: color 0.12s, background 0.12s, border-color 0.12s;
    }
    .task-ctx-item-del,
    .task-ctx-item-win:not(.is-open-win) {
      color: #57606a;
    }
    html[data-theme="dark"] .task-ctx-item-del,
    html[data-theme="dark"] .task-ctx-item-win:not(.is-open-win) {
      color: #9aa4b0;
    }
    .task-ctx-item-win.is-open-win {
      gap: 3px;
      padding: 3px 7px;
      border-radius: 5px;
      font-size: 11px;
      font-weight: 500;
      line-height: 1.2;
      white-space: nowrap;
      color: #15803d;
      background: rgba(22, 163, 74, 0.1);
    }
    html[data-theme="dark"] .task-ctx-item-win.is-open-win {
      color: #56c271;
      background: rgba(46, 160, 67, 0.16);
    }
    .task-ctx-item-win.is-open-win:hover {
      color: #166534;
      background: rgba(22, 163, 74, 0.18);
    }
    html[data-theme="dark"] .task-ctx-item-win.is-open-win:hover {
      color: #7ee787;
      background: rgba(46, 160, 67, 0.26);
    }
    .task-ctx-item-win:not(.is-open-win):hover,
    .task-ctx-item-sub:hover {
      color: var(--accent);
      background: rgba(0, 102, 204, 0.1);
    }
    html[data-theme="dark"] .task-ctx-item-win:not(.is-open-win):hover,
    html[data-theme="dark"] .task-ctx-item-sub:hover {
      background: rgba(55, 148, 255, 0.16);
    }
    .task-ctx-item-del:hover,
    .task-ctx-arch-act.danger:hover {
      color: var(--danger);
      background: rgba(241, 76, 76, 0.12);
    }
    .task-ctx-arch-act:hover {
      color: var(--fg);
      background: var(--hover);
      border-color: var(--border);
    }
    .task-ctx-arch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 9px;
      border-radius: 6px;
      font-size: 12px;
      color: var(--fg);
    }
    .task-ctx-arch-row:hover { background: var(--hover); }
    .task-ctx-arch-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .task-ctx-footer {
      padding: 6px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      background: var(--topbar-bg);
    }
    .task-ctx-foot-btn {
      border: 1px solid var(--border);
      background: transparent;
      color: var(--fg);
      border-radius: 5px;
      padding: 4px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .task-ctx-foot-btn:hover { background: var(--hover); }
    .task-ctx-foot-btn.is-active {
      background: rgba(55, 148, 255, 0.14);
      border-color: rgba(55, 148, 255, 0.45);
      color: var(--accent);
      font-weight: 500;
    }
    .task-ctx-foot-btn.danger {
      color: var(--danger);
      border-color: rgba(241, 76, 76, 0.35);
    }
    .task-ctx-foot-btn.danger:hover {
      background: rgba(241, 76, 76, 0.14);
      border-color: var(--danger);
    }

    /* Main Split Workbench */
    .workbench {
      flex: 1;
      min-height: 0;
      display: flex;
      width: 100%;
      position: relative;
      overflow: hidden;
      overflow: clip;
    }

    .sidebar-pane {
      width: ${options.initialSidebarWidth}px;
      min-width: 240px;
      max-width: 620px;
      height: 100%;
      flex-shrink: 0;
      background: var(--sidebar-bg);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease, border-color 180ms ease;
    }
    body.is-resizing .sidebar-pane,
    body.is-resizing .main-pane {
      transition: none !important;
    }

    .sidebar-pane.is-hidden {
      display: none;
    }

    /* Wide Sessions Flow Mode (centered list stays full-width; detail drawer lives off-canvas until explicitly opened) */
    .workbench.is-wide-sessions .sidebar-pane,
    .workbench.is-sessions-inspect .sidebar-pane {
      width: 100% !important;
      min-width: 0;
      max-width: none;
      flex: 1 1 auto;
      border-right-color: transparent;
      background: var(--bg);
    }
    .workbench.is-wide-sessions .split-resizer,
    .workbench.is-sessions-inspect:not(.is-inspect-pinned) .split-resizer {
      width: 0;
      margin: 0;
      opacity: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .workbench.is-wide-sessions .main-pane {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: auto;
      width: clamp(420px, 42%, 580px);
      max-width: 92vw;
      height: 100%;
      flex: none;
      min-width: 0;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      overflow: hidden;
      transform: translateX(100%);
      border-left: 1px solid transparent;
      box-shadow: -14px 0 36px rgba(15, 23, 42, 0.14);
      transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, visibility 0s linear 220ms;
    }

    /* Floating Light Detail Drawer (default inspect state): left centered list keeps its exact geometry */
    .workbench.is-sessions-inspect:not(.is-inspect-pinned) .main-pane {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: auto;
      width: clamp(420px, 42%, 580px);
      max-width: 92vw;
      height: 100%;
      flex: none;
      min-width: 0;
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      overflow: hidden;
      z-index: 30;
      background: var(--bg);
      border-left: 1px solid var(--border);
      box-shadow: -14px 0 36px rgba(15, 23, 42, 0.14);
      transform: translateX(0);
      transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease, visibility 0s linear 0s;
    }
    html[data-theme="dark"] .workbench.is-sessions-inspect:not(.is-inspect-pinned) .main-pane {
      border-left-color: rgba(255, 255, 255, 0.12);
      box-shadow: -12px 0 32px rgba(0, 0, 0, 0.44), -2px 0 8px rgba(0, 0, 0, 0.28);
    }
    html[data-theme="light"] .workbench.is-sessions-inspect:not(.is-inspect-pinned) .main-pane {
      border-left-color: rgba(15, 23, 42, 0.12);
      box-shadow: -10px 0 28px rgba(15, 23, 42, 0.10), -2px 0 8px rgba(15, 23, 42, 0.05);
    }

    /* Optional Pinned Split Mode (clicked 固定分栏 or multi-tab/split comparison is active) */
    .workbench.is-sessions-inspect.is-inspect-pinned .sidebar-pane {
      width: var(--inspect-sidebar-w, clamp(350px, 42%, 510px)) !important;
      min-width: 320px;
      max-width: 620px;
      flex: 0 0 auto;
      background: var(--sidebar-bg);
      border-right: 1px solid var(--border);
    }
    .workbench.is-sessions-inspect.is-inspect-pinned .main-pane {
      position: relative;
      flex: 1 1 58%;
      width: auto;
      max-width: none;
      height: 100%;
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      z-index: auto;
      border-left: none;
      box-shadow: none;
      transform: translateX(0);
      transition: flex-basis 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease 40ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0s;
    }

    /* Very light backdrop for the floating drawer only.
       It stays click-through so the centered list keeps hover/click (expand card, switch turn);
       blank-area clicks inside the sidebar close the drawer immediately. */
    .inspect-overlay-backdrop {
      position: absolute;
      inset: 0;
      z-index: 20;
      pointer-events: none;
      background: rgba(15, 23, 42, 0.055);
    }
    html[data-theme="dark"] .inspect-overlay-backdrop {
      background: rgba(0, 0, 0, 0.22);
    }
    .inspect-overlay-backdrop.hidden {
      display: none;
    }

    /* Full Main Mode (e.g. 主题设置) */
    .workbench.is-full-main .sidebar-pane,
    .workbench.is-full-main .split-resizer {
      display: none;
    }

    /* Compact Drafts Mode Sidebar Width */
    .workbench.is-drafts-mode .sidebar-pane {
      min-width: 220px;
    }

    .split-resizer {
      width: 5px;
      margin-left: -2px;
      margin-right: -3px;
      cursor: col-resize;
      z-index: 10;
      position: relative;
      flex-shrink: 0;
    }

    .split-resizer:hover, .split-resizer.is-dragging {
      background: var(--accent);
      opacity: 0.65;
    }

    .split-resizer.is-hidden { display: none; }

    .main-pane {
      flex: 1;
      min-width: 0;
      height: 100%;
      display: flex;
      flex-direction: column;
      background: var(--bg);
      position: relative;
    }

    /* Compact Inspector Mini Bar (shown only when inspecting a Session/Node in Sessions mode without multi-tab bar) */
    .inspect-mini-bar {
      height: 36px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 0 12px 0 14px;
      background: var(--bg);
      border-bottom: 1px solid var(--border);
      min-width: 0;
    }
    .inspect-mini-bar.hidden { display: none; }
    .inspect-mini-title {
      font-size: 12px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .inspect-mini-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .inspect-mini-btn {
      height: 24px;
      padding: 0 9px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface, var(--bg));
      color: var(--fg);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .inspect-mini-btn.hidden {
      display: none !important;
    }
    .inspect-mini-btn:hover {
      background: var(--hover);
      border-color: rgba(128, 128, 128, 0.36);
      color: var(--fg);
    }
    .inspect-mini-btn.is-close {
      font-weight: 500;
    }
    .inspect-mini-btn svg {
      display: block;
      flex-shrink: 0;
    }
    .inspect-mini-btn.is-pin {
      border-color: var(--border);
      border-radius: 6px;
      background: var(--surface, var(--bg));
      color: var(--fg);
      padding: 0 9px;
    }
    .inspect-mini-btn.is-pin:hover {
      background: var(--hover);
      border-color: rgba(128, 128, 128, 0.36);
      color: var(--fg);
    }
    .inspect-mini-btn.is-active,
    .inspect-mini-btn.is-pin.is-active {
      color: var(--accent);
      background: rgba(55, 148, 255, 0.12);
      border-color: rgba(55, 148, 255, 0.36);
    }
    .inspect-mini-btn.is-active:hover,
    .inspect-mini-btn.is-pin.is-active:hover {
      color: var(--accent);
      background: rgba(55, 148, 255, 0.18);
      border-color: rgba(55, 148, 255, 0.46);
    }

    /* Empty Drafts Stage inside Main Pane */
    .drafts-empty-stage {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 28px;
      text-align: center;
      background: var(--bg);
    }
    .drafts-empty-stage.hidden { display: none; }
    .drafts-empty-title {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--fg);
    }
    .drafts-empty-desc {
      font-size: 12.5px;
      color: var(--muted);
      max-width: 360px;
      line-height: 1.6;
    }

    /* Pane Headers Row (Obsidian Independent Per-Pane Tab Bars + Visible Split Controls) */
    .pane-headers-row {
      height: 36px;
      flex-shrink: 0;
      display: flex;
      flex-direction: row;
      align-items: stretch;
      background: var(--tabbar-bg);
      border-bottom: 1px solid var(--border);
      min-width: 0;
    }
    .pane-headers-row.is-compact-hidden {
      display: none;
    }

    .pane-header-col {
      min-width: 220px;
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      min-height: 0;
      overflow: hidden;
      border-bottom: 2px solid transparent;
      transition: opacity 0.12s, background 0.12s;
    }

    .pane-headers-row.is-split .pane-header-col {
      opacity: 0.78;
    }

    .pane-headers-row.is-split .pane-header-col:hover {
      opacity: 0.96;
    }

    .pane-headers-row.is-split .pane-header-col.is-active-pane {
      opacity: 1;
      background: rgba(55, 148, 255, 0.08);
      border-bottom-color: var(--accent);
    }

    .pane-active-dot {
      display: none;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 0 2px rgba(55, 148, 255, 0.25);
      flex-shrink: 0;
      margin-right: 2px;
    }

    .pane-headers-row.is-split .pane-header-col.is-active-pane .pane-active-dot {
      display: inline-block;
    }

    .pane-tab-list {
      display: flex;
      align-items: stretch;
      min-width: 0;
      flex: 1 1 auto;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .pane-tab-list::-webkit-scrollbar { display: none; }

    .pane-tab-list.drag-over-tabbar {
      background: rgba(55, 148, 255, 0.11);
      box-shadow: inset 0 -2px 0 var(--accent);
    }

    .pane-new-btn {
      width: 28px;
      flex-shrink: 0;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 5px;
      margin: 4px 2px;
      transition: background 0.12s, color 0.12s;
    }

    .pane-new-btn:hover {
      background: var(--hover);
      color: var(--fg);
    }

    .pane-header-controls {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 0 7px 0 4px;
      flex-shrink: 0;
      background: var(--tabbar-bg);
      border-left: 1px solid rgba(128, 128, 128, 0.14);
    }

    .pane-split-pill {
      height: 24px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--fg);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      transition: background 0.12s, border-color 0.12s, color 0.12s;
    }

    .pane-split-pill:hover {
      background: rgba(55, 148, 255, 0.12);
      border-color: var(--accent);
      color: var(--accent);
    }

    .pane-ctrl-btn {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      transition: background 0.12s, color 0.12s, border-color 0.12s;
    }

    .pane-ctrl-btn:hover {
      background: var(--hover);
      color: var(--fg);
    }

    .pane-ctrl-btn.is-active {
      background: rgba(55, 148, 255, 0.16);
      border-color: rgba(55, 148, 255, 0.45);
      color: var(--accent);
    }

    .pane-header-divider {
      width: 5px;
      flex-shrink: 0;
      cursor: col-resize;
      background: var(--border);
      transition: background 0.12s;
    }

    .pane-header-divider:hover,
    .pane-header-divider.is-dragging {
      background: var(--accent);
    }

    .tab-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 10px 0 9px;
      font-size: 12px;
      color: var(--muted);
      border-right: 1px solid var(--border);
      cursor: pointer;
      min-width: 110px;
      max-width: 240px;
      flex-shrink: 0;
      border-top: 3px solid transparent;
      border-bottom: 2px solid transparent;
      position: relative;
      transition: background 0.12s, color 0.12s;
    }

    .tab-item:hover {
      background: var(--hover);
      color: var(--fg);
    }

    .tab-item.active {
      background: var(--tab-active-bg);
      color: var(--fg);
      font-weight: 600;
    }

    .tab-item.in-split {
      background: var(--tab-active-bg);
      color: var(--fg);
    }

    .tab-item.drag-over-left {
      box-shadow: inset 3px 0 0 var(--accent);
    }

    .tab-item.drag-over-right {
      box-shadow: inset -3px 0 0 var(--accent);
    }

    /* Visual Differentiation by Page Kind (Unmistakable without reading text) */
    .tab-type-badge {
      width: 19px;
      height: 19px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    /* Primary Core Object: Cobalt Blue sharp-rect doc badge */
    .tab-item[data-tab-kind="detail"] .tab-type-badge {
      border-radius: 4px;
      background: rgba(55, 148, 255, 0.17);
      border: 1px solid rgba(55, 148, 255, 0.45);
      color: #3794ff;
    }
    .tab-item[data-tab-kind="detail"].active,
    .tab-item[data-tab-kind="detail"].in-split {
      border-top-color: #3794ff;
    }

    /* Special Config Object 1: Theme Task Archive (Amber rounded dashed badge + warm tint) */
    .tab-item[data-tab-kind="taskDetail"] {
      background: rgba(245, 158, 11, 0.06);
      border-bottom: 2px dashed rgba(245, 158, 11, 0.48);
    }
    .tab-item[data-tab-kind="taskDetail"] .tab-type-badge {
      border-radius: 999px;
      background: rgba(245, 158, 11, 0.2);
      border: 1px dashed rgba(245, 158, 11, 0.72);
      color: #f59e0b;
    }
    .tab-item[data-tab-kind="taskDetail"].active,
    .tab-item[data-tab-kind="taskDetail"].in-split {
      background: rgba(245, 158, 11, 0.11);
      border-top-color: #f59e0b;
      border-bottom-color: #f59e0b;
    }

    /* Special Config Object 2: Session Dialog Overview (Violet rounded dashed badge + violet tint) */
    .tab-item[data-tab-kind="dialog"] {
      background: rgba(168, 85, 247, 0.06);
      border-bottom: 2px dashed rgba(168, 85, 247, 0.48);
    }
    .tab-item[data-tab-kind="dialog"] .tab-type-badge {
      border-radius: 999px;
      background: rgba(168, 85, 247, 0.2);
      border: 1px dashed rgba(168, 85, 247, 0.72);
      color: #a855f7;
    }
    .tab-item[data-tab-kind="dialog"].active,
    .tab-item[data-tab-kind="dialog"].in-split {
      background: rgba(168, 85, 247, 0.11);
      border-top-color: #a855f7;
      border-bottom-color: #a855f7;
    }

    /* Utility kinds */
    .tab-item[data-tab-kind="logReader"] .tab-type-badge {
      border-radius: 5px;
      background: rgba(20, 184, 166, 0.16);
      border: 1px solid rgba(20, 184, 166, 0.42);
      color: #14b8a6;
    }
    .tab-item[data-tab-kind="logReader"].active,
    .tab-item[data-tab-kind="logReader"].in-split {
      border-top-color: #14b8a6;
    }

    .tab-item[data-tab-kind="markdown"] .tab-type-badge {
      border-radius: 5px;
      background: rgba(100, 116, 139, 0.18);
      border: 1px solid rgba(100, 116, 139, 0.42);
      color: #64748b;
    }
    .tab-item[data-tab-kind="markdown"].active,
    .tab-item[data-tab-kind="markdown"].in-split {
      border-top-color: #64748b;
    }

    .tab-item[data-tab-kind="newTab"] .tab-type-badge {
      border-radius: 5px;
      background: var(--hover);
      border: 1px dashed var(--border);
      color: var(--muted);
    }
    .tab-item[data-tab-kind="newTab"].active {
      border-top-color: var(--muted);
    }

    .tab-pin-dot {
      font-size: 10.5px;
      line-height: 1;
      flex-shrink: 0;
      opacity: 0.9;
      border: none;
      background: transparent;
      padding: 1px 2px;
      border-radius: 3px;
      cursor: pointer;
    }

    .tab-pin-dot:hover {
      background: var(--hover);
      opacity: 1;
    }

    .tab-item[data-pinned="true"] .tab-close {
      display: none;
    }

    .tab-split-dot {
      font-size: 10.5px;
      color: var(--accent);
      display: none;
      flex-shrink: 0;
    }

    .tab-item.in-split .tab-split-dot {
      display: inline;
    }

    .tab-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
      flex: 1;
    }

    .tab-close {
      border: none;
      background: transparent;
      color: var(--muted);
      width: 16px;
      height: 16px;
      border-radius: 3px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      padding: 0;
      flex-shrink: 0;
      opacity: 0.68;
    }

    .tab-item:hover .tab-close,
    .tab-item.active .tab-close {
      opacity: 1;
    }

    .tab-close:hover {
      background: var(--hover);
      color: var(--fg);
    }

    .tab-panels {
      flex: 1;
      min-height: 0;
      min-width: 0;
      position: relative;
      display: flex;
      flex-direction: row;
    }

    .tab-panels.hidden {
      display: none !important;
    }

    .pane-slot {
      flex: 1 1 0;
      min-width: 220px;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: var(--bg);
      position: relative;
    }

    .pane-slot.hidden {
      display: none !important;
    }

    .tab-panels.is-split .pane-slot.is-active-pane::after {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      box-shadow: inset 0 0 0 2px rgba(55, 148, 255, 0.34);
      z-index: 30;
    }

    .pane-drop-overlay {
      display: none;
      position: absolute;
      inset: 0;
      z-index: 60;
      pointer-events: none;
    }

    body.is-dragging-tab .pane-drop-overlay,
    body.is-dragging-sidebar-node .pane-drop-overlay {
      display: block;
      pointer-events: auto;
    }

    body.is-dragging-tab .view-frame,
    body.is-dragging-sidebar-node .tab-panels .view-frame {
      pointer-events: none;
    }

    .pane-drop-highlight {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0;
      border: 2px solid var(--accent);
      background: rgba(55, 148, 255, 0.16);
      border-radius: 4px;
      transition: all 0.1s ease;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .pane-drop-overlay[data-drop-hint] .pane-drop-highlight::after {
      content: attr(data-drop-hint);
      padding: 6px 12px;
      border-radius: 999px;
      background: var(--accent);
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
      white-space: nowrap;
    }

    .pane-drop-overlay[data-drop-zone="left"] .pane-drop-highlight {
      opacity: 1;
      left: 4px;
      right: 50%;
      top: 4px;
      bottom: 4px;
    }

    .pane-drop-overlay[data-drop-zone="right"] .pane-drop-highlight {
      opacity: 1;
      left: 50%;
      right: 4px;
      top: 4px;
      bottom: 4px;
    }

    .pane-drop-overlay[data-drop-zone="center"] .pane-drop-highlight {
      opacity: 1;
      left: 4px;
      right: 4px;
      top: 4px;
      bottom: 4px;
    }

    /* Obsidian-style New Tab Launcher */
    .newtab-launcher {
      flex: 1;
      overflow-y: auto;
      padding: 28px 24px 48px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
      background: var(--bg);
    }

    .newtab-inner {
      width: min(780px, 100%);
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .newtab-hero {
      font-size: 14px;
      font-weight: 600;
      color: var(--fg);
    }

    .newtab-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
    }

    .newtab-card {
      text-align: left;
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 14px;
      background: var(--sidebar-bg);
      color: var(--fg);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 8px;
      transition: transform 0.1s, border-color 0.12s, background 0.12s;
    }

    .newtab-card:hover {
      transform: translateY(-1px);
    }

    .newtab-card.kind-detail {
      border-top: 3px solid #3794ff;
    }
    .newtab-card.kind-detail:hover {
      border-color: #3794ff;
      background: rgba(55, 148, 255, 0.08);
    }

    .newtab-card.kind-taskDetail {
      border: 1px dashed rgba(245, 158, 11, 0.52);
      border-left: 4px solid #f59e0b;
    }
    .newtab-card.kind-taskDetail:hover {
      border-color: #f59e0b;
      background: rgba(245, 158, 11, 0.09);
    }

    .newtab-card.kind-dialog {
      border: 1px dashed rgba(168, 85, 247, 0.52);
      border-left: 4px solid #a855f7;
    }
    .newtab-card.kind-dialog:hover {
      border-color: #a855f7;
      background: rgba(168, 85, 247, 0.09);
    }

    .newtab-card-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
    }

    .newtab-card-desc {
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.45;
    }

    .newtab-quick-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }

    .newtab-quick-title {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
    }

    .newtab-quick-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .newtab-chip {
      border: 1px solid var(--border);
      background: var(--sidebar-bg);
      color: var(--fg);
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11.5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      max-width: 260px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .newtab-chip:hover {
      border-color: var(--accent);
      background: var(--hover);
    }

    .pane-slot-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .pane-head-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      border-radius: 4px;
      padding: 1px 5px;
      font-size: 11px;
      cursor: pointer;
    }

    .pane-head-btn:hover {
      background: var(--hover);
      color: var(--fg);
    }

    .pane-resizer {
      width: 5px;
      flex-shrink: 0;
      cursor: col-resize;
      background: var(--border);
      transition: background 0.12s;
    }

    .pane-resizer:hover, .pane-resizer.is-dragging {
      background: var(--accent);
    }

    .pane-resizer.hidden {
      display: none !important;
    }

    .view-frame {
      flex: 1;
      width: 100%;
      height: 100%;
      min-height: 0;
      border: none;
      display: block;
      background: transparent;
    }

    body.is-resizing iframe {
      pointer-events: none;
    }

    /* Markdown Export Panel */
    .markdown-panel {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      background: var(--bg);
    }

    .markdown-panel.hidden { display: none; }

    .md-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 18px;
      border-bottom: 1px solid var(--border);
      gap: 10px;
    }

    .md-toolbar-title {
      font-size: 13px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .md-toolbar-actions {
      display: flex;
      gap: 8px;
      flex-shrink: 0;
    }

    .btn-primary, .btn-secondary {
      min-height: 28px;
      height: auto;
      padding: 4px 12px;
      border-radius: 5px;
      font-size: 12px;
      line-height: 1.35;
      cursor: pointer;
      border: 1px solid var(--border);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }

    .btn-primary {
      background: var(--accent);
      color: #ffffff;
      border-color: var(--accent);
      font-weight: 500;
    }

    .btn-primary:hover:not(:disabled) { filter: brightness(1.08); }

    .btn-primary:disabled {
      opacity: 0.44;
      filter: grayscale(1);
      background: rgba(128, 128, 128, 0.14);
      border-color: rgba(128, 128, 128, 0.3);
      color: var(--muted);
      cursor: not-allowed;
    }

    .btn-secondary {
      background: transparent;
      color: var(--fg);
    }

    .btn-secondary:hover:not(:disabled) { background: var(--hover); }

    .btn-secondary:disabled {
      opacity: 0.44;
      color: var(--muted);
      cursor: not-allowed;
    }

    .btn-danger {
      min-height: 28px;
      height: auto;
      padding: 4px 12px;
      border-radius: 5px;
      font-size: 12px;
      line-height: 1.35;
      cursor: pointer;
      border: 1px solid var(--danger);
      background: var(--danger);
      color: #ffffff;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }

    .md-textarea {
      flex: 1;
      width: 100%;
      border: none;
      resize: none;
      padding: 18px 24px;
      background: var(--bg);
      color: var(--fg);
      font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.6;
      outline: none;
      user-select: text;
    }

    /* Dropdown Menu */
    .dropdown-anchor { position: relative; }

    .dropdown-menu {
      position: fixed;
      top: 42px;
      min-width: 210px;
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 7px;
      box-shadow: var(--shadow);
      padding: 5px;
      z-index: 2000;
    }

    .dropdown-menu.hidden { display: none; }

    .dd-item {
      width: 100%;
      text-align: left;
      background: transparent;
      border: none;
      color: var(--fg);
      padding: 6px 10px;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .dd-item:hover {
      background: var(--accent);
      color: #ffffff;
    }

    .dd-item.danger:hover {
      background: var(--danger);
      color: #ffffff;
    }

    .dd-sep {
      height: 1px;
      background: var(--border);
      margin: 4px 2px;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: clamp(16px, 8vh, 72px) 0 16px;
      box-sizing: border-box;
      z-index: 3000;
    }

    .modal-backdrop.hidden { display: none; }

    .modal-card {
      width: min(520px, calc(100vw - 32px));
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 9px;
      box-shadow: var(--shadow);
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      /* 窗口矮时卡片不超出窗口：列表区自己缩短，其余内容整体可滚，底部按钮不再被裁掉 */
      max-height: 100%;
      overflow-y: auto;
    }
    .modal-card > * {
      flex-shrink: 0;
    }

    .modal-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--fg);
    }

    .modal-desc {
      font-size: 12.5px;
      color: var(--muted);
      line-height: 1.5;
      white-space: pre-wrap;
      user-select: text;
    }

    .modal-input {
      width: 100%;
      height: 34px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--fg);
      font-size: 13px;
      outline: none;
    }

    .modal-input:focus {
      border-color: var(--accent);
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 4px;
    }

    .modal-actions .btn-primary,
    .modal-actions .btn-secondary,
    .modal-actions .btn-danger {
      max-width: 100%;
    }

    .qp-list {
      flex-shrink: 1;
      min-height: 0;
      max-height: 340px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-top: 2px;
    }

    .qp-item {
      text-align: left;
      width: 100%;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--fg);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .qp-item:hover, .qp-item.active {
      background: var(--hover);
      border-color: var(--accent);
    }

    .qp-main {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
    }

    .qp-label {
      font-size: 12.5px;
      font-weight: 500;
    }

    .qp-desc {
      font-size: 11.5px;
      color: var(--muted);
      flex-shrink: 0;
    }

    .qp-detail {
      font-size: 11px;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .qp-empty {
      padding: 18px 8px;
      text-align: center;
      color: var(--muted);
      font-size: 12px;
    }

    /* Settings Form */
    .setting-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
    }
    .setting-row:last-of-type { border-bottom: none; }
    .setting-label { font-size: 12.5px; font-weight: 600; }
    .setting-hint { font-size: 11.5px; color: var(--muted); line-height: 1.45; }
    .setting-inline { display: flex; gap: 6px; align-items: center; }
    .setting-storage-block { display: flex; flex-direction: column; gap: 6px; }
    .setting-storage-block .modal-input { width: 100%; box-sizing: border-box; }
    .setting-storage-actions { display: flex; gap: 6px; align-items: center; flex-wrap: nowrap; }
    .setting-storage-actions .btn-secondary { white-space: nowrap; flex-shrink: 0; }

    .theme-pills { display: flex; gap: 6px; }
    .theme-pill {
      padding: 5px 12px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--fg);
      cursor: pointer;
      font-size: 12px;
    }
    .theme-pill.active {
      border-color: var(--accent);
      background: rgba(55, 148, 255, 0.16);
      color: var(--accent);
      font-weight: 600;
    }

    /* Alert / Notification Banner Stack */
    .alert-stack {
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 4000;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-width: 440px;
      -webkit-app-region: no-drag;
    }

    body.is-lightbox-open .topbar,
    body.is-lightbox-open .tb-sep {
      -webkit-app-region: no-drag;
    }

    /* In-app Attachment Lightbox (image & text/Markdown centered preview) */
    .lightbox-backdrop {
      position: fixed;
      inset: 0;
      z-index: 3500;
      background: rgba(12, 14, 18, 0.78);
      backdrop-filter: blur(5px);
      display: flex;
      flex-direction: column;
      outline: none;
      -webkit-app-region: no-drag;
    }
    .lightbox-backdrop.hidden { display: none; }
    .lightbox-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px 10px ${options.isMac ? '82px' : '16px'};
      background: rgba(18, 20, 26, 0.84);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      color: #f3f4f6;
      flex-shrink: 0;
      -webkit-app-region: no-drag;
    }
    .lightbox-topbar * {
      -webkit-app-region: no-drag;
    }
    .lightbox-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }
    .lightbox-title {
      font-size: 12.5px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #f9fafb;
    }
    .lightbox-counter {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.78);
      background: rgba(255, 255, 255, 0.1);
      border-radius: 999px;
      padding: 1px 7px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .lightbox-counter.hidden { display: none; }
    .lightbox-doc-meta {
      font-size: 11.5px;
      color: rgba(255, 255, 255, 0.62);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .lightbox-doc-meta.hidden { display: none; }
    .lightbox-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .lb-action-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .lb-action-group.hidden { display: none; }
    .lb-sep {
      width: 1px;
      height: 14px;
      background: rgba(255, 255, 255, 0.14);
      margin: 0 5px;
      flex-shrink: 0;
    }
    .lb-sep.hidden { display: none; }
    .lb-segmented {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.09);
    }
    .lb-segmented.hidden { display: none; }
    .lb-seg-btn {
      height: 22px;
      padding: 0 10px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: rgba(255, 255, 255, 0.68);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s ease, color 0.12s ease;
    }
    .lb-seg-btn:hover { color: #ffffff; }
    .lb-seg-btn.is-active {
      background: rgba(255, 255, 255, 0.22);
      color: #ffffff;
      font-weight: 600;
    }
    .lb-btn {
      height: 26px;
      padding: 0 9px;
      border-radius: 5px;
      border: 1px solid transparent;
      background: transparent;
      color: rgba(243, 244, 246, 0.86);
      font-size: 11.5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      white-space: nowrap;
      transition: background 0.12s ease, color 0.12s ease;
    }
    .lb-btn:hover {
      background: rgba(255, 255, 255, 0.12);
      color: #ffffff;
    }
    .lb-btn:focus-visible {
      outline: 1.5px solid rgba(255, 255, 255, 0.45);
      outline-offset: 1px;
    }
    .lb-btn:disabled { opacity: 0.4; cursor: default; }
    .lb-btn:disabled:hover { background: transparent; color: rgba(243, 244, 246, 0.86); }
    .lb-btn.hidden { display: none; }
    .lb-btn.close-btn {
      padding: 0 10px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.92);
      background: rgba(255, 255, 255, 0.08);
    }
    .lb-btn.close-btn:hover {
      background: rgba(255, 255, 255, 0.18);
      color: #ffffff;
    }
    .lb-zoom-val {
      font-size: 11px;
      color: #d1d5db;
      min-width: 40px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .lightbox-stage {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: auto;
      padding: 20px 56px;
    }
    .lightbox-stage.is-doc-mode {
      align-items: stretch;
      justify-content: center;
      overflow: hidden;
      padding: 18px 68px;
    }
    .lightbox-img {
      max-width: 92vw;
      max-height: calc(100vh - 104px);
      object-fit: contain;
      border-radius: 6px;
      box-shadow: 0 18px 54px rgba(0, 0, 0, 0.55);
      background: rgba(255, 255, 255, 0.02);
      transition: transform 0.14s ease;
      transform-origin: center center;
      cursor: zoom-in;
      user-select: none;
    }
    .lightbox-img.hidden { display: none; }
    .lightbox-img.is-zoomed {
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }
    .lightbox-doc-sheet {
      width: min(840px, 100%);
      height: 100%;
      max-height: 100%;
      min-height: 0;
      display: flex;
      flex-direction: column;
      background: var(--bg);
      color: var(--fg);
      border: 1px solid var(--border);
      border-radius: 10px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
      overflow: hidden;
      user-select: text;
      -webkit-user-select: text;
    }
    .lightbox-doc-sheet.hidden { display: none; }
    .lb-doc-banner {
      padding: 8px 16px;
      font-size: 12px;
      color: var(--amber);
      background: rgba(245, 158, 11, 0.1);
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .lb-doc-banner.hidden { display: none; }
    .lb-doc-scroll {
      flex: 1;
      min-height: 0;
      overflow: auto;
      padding-bottom: 14px;
    }
    .lb-doc-state {
      padding: 56px 24px;
      text-align: center;
      font-size: 13px;
      color: var(--muted);
    }
    .lb-doc-state.hidden { display: none; }
    .lb-doc-plain {
      margin: 0;
      padding: 24px 28px 36px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      font-size: 13px;
      line-height: 1.68;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--fg);
      tab-size: 2;
    }
    .lb-doc-plain.hidden { display: none; }
    .lb-doc-md {
      padding: 28px 36px 40px;
      font-size: 14px;
      line-height: 1.72;
      color: var(--fg);
      word-break: break-word;
    }
    .lb-doc-md.hidden { display: none; }
    .lb-doc-md > :first-child { margin-top: 0; }
    .lb-doc-md > :last-child { margin-bottom: 0; }
    .lb-doc-md h1 {
      font-size: 20px;
      font-weight: 650;
      line-height: 1.35;
      margin: 22px 0 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .lb-doc-md h2 {
      font-size: 16.5px;
      font-weight: 650;
      line-height: 1.4;
      margin: 20px 0 10px;
      padding-bottom: 5px;
      border-bottom: 1px solid var(--border);
    }
    .lb-doc-md h3 {
      font-size: 14.5px;
      font-weight: 650;
      line-height: 1.45;
      margin: 16px 0 8px;
    }
    .lb-doc-md h4, .lb-doc-md h5, .lb-doc-md h6 {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--muted);
      margin: 14px 0 6px;
    }
    .lb-doc-md p {
      margin: 0 0 11px;
    }
    .lb-doc-md ul, .lb-doc-md ol {
      margin: 0 0 12px;
      padding-left: 22px;
    }
    .lb-doc-md li {
      margin: 4px 0;
    }
    .lb-doc-md li.lb-md-task {
      list-style: none;
      margin-left: -18px;
    }
    .lb-md-check {
      display: inline-block;
      width: 16px;
      color: var(--muted);
      font-size: 13px;
    }
    .lb-md-check.is-done {
      color: var(--green);
    }
    .lb-doc-md blockquote {
      margin: 0 0 12px;
      padding: 8px 14px;
      border-left: 3px solid var(--accent);
      background: var(--hover);
      border-radius: 0 6px 6px 0;
      color: var(--fg);
    }
    html[data-theme="dark"] .lb-doc-md blockquote {
      color: rgba(229, 231, 235, 0.88);
      background: rgba(255, 255, 255, 0.045);
    }
    html[data-theme="light"] .lb-doc-md blockquote {
      color: #424a53;
      background: rgba(0, 0, 0, 0.035);
    }
    .lb-doc-md blockquote p:last-child { margin-bottom: 0; }
    .lb-doc-md code.lb-md-inline-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      padding: 1px 5px;
      border-radius: 4px;
      background: var(--hover);
    }
    html[data-theme="dark"] .lb-doc-md blockquote code.lb-md-inline-code {
      background: rgba(255, 255, 255, 0.12);
      color: #f3f4f6;
    }
    html[data-theme="light"] .lb-doc-md blockquote code.lb-md-inline-code {
      background: rgba(0, 0, 0, 0.075);
      color: #1f2328;
    }
    .lb-md-code-wrap {
      margin: 0 0 14px;
      border: 1px solid var(--border);
      border-radius: 7px;
      overflow: hidden;
      background: var(--surface);
    }
    .lb-md-code-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 10px;
      border-bottom: 1px solid var(--border);
      font-size: 11px;
      color: var(--muted);
    }
    .lb-md-code-copy {
      height: 20px;
      padding: 0 7px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--fg);
      font-size: 11px;
      cursor: pointer;
    }
    .lb-md-code-copy:hover {
      background: var(--hover);
    }
    .lb-md-code-wrap pre {
      margin: 0;
      padding: 11px 14px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.6;
    }
    .lb-md-table-wrap {
      margin: 0 0 14px;
      overflow-x: auto;
    }
    .lb-doc-md table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .lb-doc-md th, .lb-doc-md td {
      padding: 7px 10px;
      border: 1px solid var(--border);
      text-align: left;
      vertical-align: top;
    }
    .lb-doc-md th {
      background: var(--surface);
      font-weight: 600;
    }
    .lb-doc-md hr {
      border: none;
      border-top: 1px solid var(--border);
      margin: 16px 0;
    }
    .lb-doc-md a {
      color: var(--accent);
      text-decoration: none;
    }
    .lb-doc-md a:hover {
      text-decoration: underline;
    }
    .lb-md-img-alt {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--hover);
      color: var(--muted);
      font-size: 12px;
    }
    @media (max-width: 720px) {
      .lightbox-topbar { padding: 8px 10px 8px ${options.isMac ? '78px' : '10px'}; gap: 8px; }
      .lightbox-doc-meta { display: none; }
      .lightbox-stage.is-doc-mode { padding: 12px 16px; }
      .lb-doc-md { padding: 18px 20px 24px; }
      .lb-doc-plain { padding: 14px 16px; }
    }
    .lightbox-nav {
      position: fixed;
      top: 50%;
      transform: translateY(-50%);
      width: 36px;
      height: 52px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(24, 24, 28, 0.58);
      color: rgba(255, 255, 255, 0.86);
      font-size: 22px;
      line-height: 1;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 3510;
      outline: none;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .lightbox-nav:hover {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.28);
      color: #ffffff;
    }
    .lightbox-nav:focus-visible {
      outline: 1.5px solid rgba(255, 255, 255, 0.48);
      outline-offset: 2px;
    }
    .lightbox-nav.hidden { display: none; }
    .lightbox-nav.prev { left: 14px; }
    .lightbox-nav.next { right: 14px; }
    .lightbox-error {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 22px 26px;
      border-radius: 8px;
      background: rgba(24, 24, 28, 0.9);
      border: 1px solid rgba(255, 255, 255, 0.16);
      color: #e5e7eb;
      font-size: 12.5px;
      text-align: center;
      max-width: 460px;
    }
    .lightbox-error.hidden { display: none; }

    .alert-card {
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      border-radius: 7px;
      padding: 10px 12px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 12.5px;
      line-height: 1.45;
      user-select: text;
    }
    .alert-card.warning { border-left-color: var(--amber); }
    .alert-card.error { border-left-color: var(--danger); }

    .alert-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }

    .sync-prompts-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin: 10px 0 4px;
    }
    .sync-prompts-quick {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-left: auto;
    }
    .sync-prompts-list {
      flex-shrink: 1;
      min-height: 0;
      max-height: 360px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0;
      border-top: 1px solid rgba(128, 128, 128, 0.14);
      padding: 0;
    }
    .sync-prompt-row {
      display: flex;
      align-items: flex-start;
      gap: 9px;
      padding: 8px 6px;
      border: none;
      border-bottom: 1px solid rgba(128, 128, 128, 0.12);
      border-radius: 0;
      background: transparent;
      cursor: pointer;
      transition: background 0.12s;
    }
    .sync-prompt-row:last-child {
      border-bottom: none;
    }
    .sync-prompt-row:hover {
      background: rgba(128, 128, 128, 0.045);
    }
    .sync-prompt-row.is-checked {
      background: rgba(55, 148, 255, 0.045);
    }
    .sync-prompt-row.is-existing {
      opacity: 0.7;
      cursor: default;
      background: transparent;
    }
    .sync-prompt-row.is-existing:hover {
      background: transparent;
    }
    .sync-prompt-status-dot {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: rgba(16, 185, 129, 0.14);
      color: #10b981;
      font-size: 10px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 2px;
      flex-shrink: 0;
    }
    .sync-prompt-cb {
      margin-top: 3px;
      flex-shrink: 0;
      cursor: pointer;
    }
    .sync-prompt-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .sync-prompt-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 11px;
      color: var(--muted);
    }
    .sync-prompt-tag {
      padding: 0 6px;
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.14);
      font-size: 10.5px;
    }
    .sync-prompt-tag.is-existing {
      background: rgba(16, 185, 129, 0.14);
      color: #10b981;
    }
    .sync-prompt-tag.is-add {
      background: rgba(55, 148, 255, 0.14);
      color: var(--accent);
    }
    .sync-prompt-tag.is-waiting {
      background: rgba(55, 148, 255, 0.16);
      color: var(--accent);
    }
    .sync-prompt-tag.is-diff {
      background: rgba(245, 158, 11, 0.16);
      color: #d97706;
    }
    .sync-prompt-tag.is-keep {
      background: rgba(128, 128, 128, 0.11);
      color: var(--muted);
    }
    .sync-prompt-tag.is-orphan {
      background: rgba(220, 38, 38, 0.09);
      color: #b91c1c;
    }
    .sync-prompt-tag.is-orphan-del {
      background: rgba(220, 38, 38, 0.13);
      color: #b91c1c;
      font-weight: 500;
    }
    .sync-prompts-title-ellipsis {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding-right: 8px;
    }
    .sync-prompts-quick.hidden,
    .sync-prompts-list.hidden,
    .sync-unmatched-section.hidden {
      display: none !important;
    }
    .sync-unmatched-section {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .sync-prompts-list.hidden + .sync-unmatched-section {
      margin-top: 4px;
      padding-top: 0;
      border-top: none;
    }
    .sync-unmatched-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .sync-unmatched-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--fg);
      font-variant-numeric: tabular-nums;
    }
    .sync-unmatched-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .sync-unmatched-hint {
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.4;
    }
    .sync-unmatched-list {
      max-height: 180px;
    }
    .sync-unmatched-cb {
      accent-color: #dc2626;
    }
    .sync-unmatched-row:hover {
      background: rgba(220, 38, 38, 0.03);
    }
    .sync-unmatched-row.is-checked {
      background: rgba(220, 38, 38, 0.055);
    }
    .sync-unmatched-row-title {
      font-size: 12px;
      font-weight: 500;
      color: var(--fg);
      line-height: 1.35;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sync-unmatched-row-sub {
      font-size: 11px;
      color: var(--muted);
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .sync-prompts-footer {
      justify-content: space-between !important;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .sync-prompts-footer-btns {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-left: auto;
    }
    #sync-prompts-counter {
      font-variant-numeric: tabular-nums;
    }
    .sync-reorder-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      margin-top: 8px;
      border-radius: 7px;
      border: 1px solid rgba(245, 158, 11, 0.42);
      background: rgba(245, 158, 11, 0.08);
      font-size: 12px;
      cursor: pointer;
    }
    .sync-reorder-banner.hidden,
    .sync-prompts-toolbar.hidden,
    .sync-existing-details.hidden {
      display: none !important;
    }
    .sync-prompt-old-preview {
      font-size: 11px;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.08);
      padding: 3px 6px;
      border-radius: 4px;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .agy-import-modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    .agy-import-close-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 17px;
      line-height: 1;
      width: 24px;
      height: 24px;
      border-radius: 5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .agy-import-close-btn:hover {
      color: var(--fg);
      background: var(--hover-bg);
    }
    .agy-import-search-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .agy-import-search-wrap .modal-input {
      padding-right: 28px;
      margin-top: 0;
    }
    .agy-import-search-clear {
      position: absolute;
      right: 7px;
      top: 50%;
      transform: translateY(-50%);
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 14px;
      line-height: 1;
      padding: 2px 5px;
      border-radius: 4px;
      cursor: pointer;
    }
    .agy-import-search-clear:hover {
      color: var(--fg);
      background: var(--hover-bg);
    }
    .agy-import-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      margin: 10px 0 6px;
    }
    .agy-import-filters {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      min-width: 0;
    }
    .agy-import-scope {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      max-width: 100%;
      font-size: 11.5px;
      color: var(--muted);
    }
    .agy-import-scope-text {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .agy-import-scope .agy-import-link-muted {
      flex-shrink: 0;
      white-space: nowrap;
      padding: 0 2px;
    }
    .agy-import-filter-lbl {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      color: var(--fg);
      cursor: pointer;
      user-select: none;
      min-width: 0;
    }
    .agy-import-quick {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .agy-import-link-btn {
      border: none;
      background: transparent;
      color: var(--accent);
      font-size: 11.5px;
      font-family: inherit;
      padding: 1px 4px;
      border-radius: 4px;
      cursor: pointer;
    }
    .agy-import-link-btn:hover:not(:disabled) {
      background: var(--hover-bg);
      text-decoration: underline;
    }
    .agy-import-link-btn:disabled {
      color: var(--muted);
      opacity: 0.45;
      cursor: not-allowed;
      text-decoration: none;
    }
    .agy-import-list {
      scrollbar-gutter: stable;
      flex-shrink: 1;
      max-height: 360px;
      min-height: 96px;
      overflow-y: auto;
      border-top: 1px solid var(--border);
      border-bottom: 1px solid var(--border);
      display: flex;
      flex-direction: column;
    }
    .agy-import-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 9px 10px;
      border-bottom: 1px solid var(--border);
      background: transparent;
      cursor: pointer;
      transition: background 0.12s;
    }
    .agy-import-row:last-child {
      border-bottom: none;
    }
    .agy-import-row:hover {
      background: var(--hover-bg);
    }
    .agy-import-row.is-checked {
      background: rgba(55, 148, 255, 0.08);
    }
    .agy-import-row-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .agy-import-row-title-wrap {
      display: flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
    .agy-import-row-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--fg);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .agy-import-row-sid {
      font-family: var(--mono, monospace);
      font-size: 11px;
      color: var(--muted);
      flex-shrink: 0;
    }
    .agy-import-row-right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .agy-import-link-muted {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 11.5px;
      font-family: inherit;
      padding: 2px 4px;
      cursor: pointer;
      text-decoration: underline;
    }
    .agy-import-link-muted:hover {
      color: var(--fg);
    }
    .agy-import-row-time {
      font-size: 11px;
      color: var(--muted);
      flex-shrink: 0;
    }
    .agy-import-meta-line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .agy-import-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 36px 16px;
      text-align: center;
      font-size: 12.5px;
      color: var(--muted);
    }
    .agy-import-empty.agy-import-guide {
      padding: 32px 16px;
    }
    .agy-import-guide-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--fg);
    }
    .agy-import-guide-desc {
      max-width: 360px;
      line-height: 1.55;
    }
    .agy-import-guide-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 10px;
      max-width: 100%;
    }
    .agy-import-guide-btn,
    .agy-import-recovery-btn {
      font-size: 11.5px;
      white-space: nowrap;
    }
    .agy-import-guide-links,
    .agy-import-recovery {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .agy-import-guide-links {
      margin-top: 2px;
    }
    .agy-import-search-clear.hidden,
    #agy-import-search-wrap.hidden,
    #agy-import-toolbar.hidden,
    .agy-import-scope.hidden,
    #agy-project-search-clear.hidden {
      display: none !important;
    }
    .agy-project-filters {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      padding: 2px;
      border-radius: 7px;
      background: rgba(128, 128, 128, 0.09);
    }
    .agy-project-list {
      /* 只留必要留白：1~2 条项目时不再出现一大片空白，同时保留列表滚动上限 */
      min-height: 0;
      max-height: 320px;
    }
    .agy-project-radio {
      flex-shrink: 0;
      margin: 2px 0 0;
      accent-color: var(--accent);
      cursor: pointer;
    }
    #agy-project-none.hidden {
      display: none !important;
    }
    .agy-project-filter {
      border: none;
      background: transparent;
      color: var(--muted);
      font-family: inherit;
      font-size: 11.5px;
      line-height: 1.6;
      padding: 3px 10px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
    }
    .agy-project-filter:hover {
      color: var(--fg);
    }
    .agy-project-filter.active {
      background: var(--modal-bg);
      color: var(--fg);
      box-shadow: 0 0 0 1px var(--border);
    }
    .agy-project-row-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
      margin-top: 3px;
      font-size: 11px;
      color: var(--muted);
      min-width: 0;
    }
    .agy-project-row-path {
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--mono, monospace);
    }
    .agy-project-pure-tag,
    .agy-project-pinned-tag {
      flex-shrink: 0;
      padding: 0 5px;
      border-radius: 4px;
      background: rgba(100, 116, 139, 0.14);
      font-size: 10px;
      white-space: nowrap;
    }
    .agy-project-pinned-tag {
      background: rgba(55, 148, 255, 0.14);
      color: var(--accent);
    }
    .agy-project-pinned-divider {
      padding: 6px 10px 4px;
      font-size: 10.5px;
      color: var(--muted);
      border-bottom: 1px solid var(--border);
    }
    .outline-context-brief {
      margin-top: 8px;
      padding: 8px 11px;
      border-radius: 7px;
      background: var(--hover);
      border-left: 2.5px solid var(--accent);
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--fg);
      max-height: 132px;
      overflow-y: auto;
    }
    .outline-context-brief-row {
      display: flex;
      gap: 6px;
      align-items: baseline;
    }
    .outline-context-brief-label {
      flex-shrink: 0;
      font-size: 10.5px;
      font-weight: 600;
      color: var(--muted);
    }
    .outline-context-brief-val {
      white-space: pre-wrap;
      word-break: break-word;
      min-width: 0;
    }
    .outline-preview-box {
      flex-shrink: 1;
      min-height: 0;
      max-height: 360px;
      overflow-y: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
      padding: 10px 12px;
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .outline-sec-head {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--fg);
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px dashed var(--border);
    }
    .outline-sec-head:first-child {
      margin-top: 0;
      padding-top: 0;
      border-top: none;
    }
    .outline-sec-badge {
      font-size: 10px;
      font-weight: 500;
      color: var(--muted);
      padding: 0 5px;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--surface);
    }
    .outline-sec-rule {
      flex: 1;
      height: 1px;
      background: var(--border);
      opacity: 0.6;
    }
    .outline-row {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      padding: 5px 6px;
      border-radius: 5px;
      font-size: 12.5px;
      line-height: 1.4;
    }
    .outline-row.is-child {
      margin-left: 20px;
      padding-left: 10px;
      border-left: 2px solid var(--border);
      font-size: 12px;
    }
    .outline-num {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      min-width: 22px;
      line-height: 1.6;
      flex-shrink: 0;
    }
    .outline-row-content {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .outline-title {
      color: var(--fg);
      font-weight: 500;
      min-width: 0;
      word-break: break-word;
    }
    .outline-row-sub {
      font-size: 11px;
      color: var(--muted);
      line-height: 1.35;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .outline-old-hint {
      font-size: 10.5px;
      color: var(--muted);
      max-width: 190px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .outline-dialog-title-preview {
      color: var(--fg);
      background: rgba(128, 128, 128, 0.1);
      padding: 1px 6px;
      border-radius: 4px;
      font-weight: 500;
    }
    .todo-limit-list {
      margin-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-shrink: 1;
      min-height: 0;
      max-height: 290px;
      overflow-y: auto;
    }
    .todo-limit-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 11px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .todo-limit-main {
      flex: 1;
      min-width: 0;
    }
    .todo-limit-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--fg);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .todo-limit-meta {
      margin-top: 3px;
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 11px;
      color: var(--muted);
    }
    .todo-limit-acts {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .todo-limit-btn {
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 11.5px;
      cursor: pointer;
      white-space: nowrap;
    }
    .todo-limit-btn:hover {
      border-color: var(--accent, #2563eb);
    }
    .todo-limit-btn.danger:hover {
      border-color: #e05252;
      color: #e05252;
    }
    .outline-opts-bar {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 16px;
      align-items: center;
      margin-top: 10px;
      font-size: 12px;
      color: var(--fg);
    }
    .outline-opts-bar label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      user-select: none;
      min-width: 0;
    }
    #outline-opt-dialog-title-wrap {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      width: 100%;
    }
    #outline-opt-dialog-title-wrap.hidden {
      display: none !important;
    }
    .btn-ghost {
      border: 1px solid rgba(128, 128, 128, 0.2);
      background: rgba(128, 128, 128, 0.06);
      color: var(--fg);
      font-size: 11.5px;
      font-family: inherit;
      padding: 4px 9px;
      min-height: 28px;
      border-radius: 6px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .btn-ghost:hover {
      background: var(--hover-bg);
      border-color: rgba(128, 128, 128, 0.36);
    }
    .btn-ghost.danger {
      color: #c94a4a;
      border-color: rgba(224, 82, 82, 0.24);
      background: rgba(224, 82, 82, 0.04);
    }
    .btn-ghost.danger:hover {
      color: #b83232;
      border-color: rgba(224, 82, 82, 0.45);
      background: rgba(224, 82, 82, 0.1);
    }
    @keyframes acpOutlineSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .outline-jobs-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 26px;
      padding: 0 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .outline-jobs-pill.hidden { display: none; }
    .outline-jobs-pill.is-running {
      border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
      background: color-mix(in srgb, var(--accent) 12%, var(--surface));
      color: var(--fg);
    }
    .outline-jobs-pill.is-ready {
      border-color: rgba(16, 185, 129, 0.55);
      background: rgba(16, 185, 129, 0.14);
      color: var(--fg);
    }
    .outline-jobs-pill.is-ready:hover {
      background: rgba(16, 185, 129, 0.22);
    }
    .outline-jobs-pill.is-awaiting {
      border-color: rgba(99, 102, 241, 0.5);
      background: rgba(99, 102, 241, 0.12);
      color: var(--fg);
    }
    .outline-jobs-pill.is-awaiting.is-clip-ready {
      border-color: rgba(16, 185, 129, 0.72);
      background: rgba(16, 185, 129, 0.2);
      color: var(--fg);
      font-weight: 600;
    }
    .outline-job-kind-tag {
      display: inline-block;
      font-size: 10px;
      font-weight: 600;
      padding: 0 5px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      margin-right: 5px;
      vertical-align: middle;
    }
    .outline-jobs-pill.is-error {
      border-color: rgba(245, 158, 11, 0.55);
      background: rgba(245, 158, 11, 0.14);
      color: var(--fg);
    }
    .outline-spinner-dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      border: 1.8px solid color-mix(in srgb, var(--accent) 28%, transparent);
      border-top-color: var(--accent);
      display: inline-block;
      flex-shrink: 0;
      animation: acpOutlineSpin 0.85s linear infinite;
    }
    .outline-jobs-popover {
      position: fixed;
      top: 44px;
      right: 14px;
      width: min(380px, 92vw);
      max-height: min(460px, 72vh);
      overflow-y: auto;
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      box-shadow: var(--shadow);
      z-index: 950;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .outline-jobs-popover.hidden { display: none; }
    .outline-job-card {
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      background: var(--bg);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .outline-job-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      font-weight: 600;
      color: var(--fg);
    }
    .outline-job-card-meta {
      font-size: 11px;
      color: var(--muted);
      line-height: 1.4;
    }
    .outline-job-card-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 2px;
    }
    .outline-job-mini-btn {
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 5px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      cursor: pointer;
    }
    .outline-job-mini-btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .outline-job-mini-btn.danger {
      color: #e05252;
      border-color: rgba(224, 82, 82, 0.35);
    }
    .outline-save-hint {
      font-size: 11px;
      color: var(--muted);
      margin-top: 4px;
    }
    .sync-prompt-text {
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--fg);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }
    .sync-existing-details {
      margin-top: 8px;
      border-top: 1px dashed var(--border);
      padding-top: 6px;
    }
    .sync-existing-details summary {
      cursor: pointer;
      font-size: 11.5px;
      color: var(--muted);
      user-select: none;
    }
    .batch-sync-group {
      border-bottom: 1px solid var(--border);
      padding: 8px 4px;
    }
    .batch-sync-group:last-child {
      border-bottom: none;
    }
    .batch-sync-group-head {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      cursor: pointer;
    }
    .batch-sync-group-head.is-review-only {
      cursor: default;
    }
    .batch-sync-review-dot {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      background: rgba(128, 128, 128, 0.14);
      color: var(--muted);
      font-size: 10px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 2px;
      flex-shrink: 0;
    }
    .batch-sync-group-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--fg);
      line-height: 1.35;
    }
    .batch-sync-group-head.is-review-only .batch-sync-group-title {
      color: var(--muted);
      font-weight: 500;
    }
    .batch-sync-group-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 3px;
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .batch-sync-inspect-btn {
      border: none;
      background: transparent;
      color: var(--accent);
      font-size: 11px;
      font-weight: 500;
      padding: 1px 5px;
      border-radius: 4px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .batch-sync-inspect-btn:hover {
      background: rgba(55, 148, 255, 0.12);
    }
    .batch-sync-details {
      margin: 6px 0 0 22px;
      border-left: 2px solid var(--border);
      padding-left: 10px;
    }
    .batch-sync-details summary {
      list-style: none;
      cursor: pointer;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--fg);
      opacity: 0.76;
      user-select: none;
      margin-bottom: 4px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1px 4px;
      margin-left: -4px;
      border-radius: 4px;
      background: transparent;
    }
    .batch-sync-details summary::-webkit-details-marker {
      display: none;
    }
    .batch-sync-details summary:hover {
      background: rgba(128, 128, 128, 0.1);
      opacity: 1;
    }
    .batch-sync-sublist {
      display: flex;
      flex-direction: column;
      gap: 0;
    }
    .batch-sync-sublist .sync-prompt-row {
      border: none;
      border-bottom: 1px solid rgba(128, 128, 128, 0.12);
      background: transparent;
      border-radius: 0;
      padding: 6px 2px;
    }
    .batch-sync-sublist .sync-prompt-row:last-child {
      border-bottom: none;
    }
    .batch-sync-sublist .sync-prompt-row:hover {
      background: rgba(128, 128, 128, 0.04);
    }
    .outline-next-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--fg);
      margin-top: 4px;
      padding-top: 8px;
      border-top: 1px dashed var(--border);
      cursor: pointer;
      user-select: none;
    }
    .outline-next-wrap.hidden {
      display: none !important;
    }
    .outline-modal-apply-all.hidden {
      display: none !important;
    }
    .outline-popover-apply-title-row {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 0 2px;
      font-size: 11px;
      color: var(--muted);
      cursor: pointer;
      user-select: none;
    }
    .outline-popover-apply-title-row input {
      margin: 0;
      cursor: pointer;
    }
    .outline-jobs-popover-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 2px 6px;
      border-bottom: 1px solid var(--border);
      font-size: 11.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .outline-jobs-popover-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }

    /* Quick Search Overlay (外壳级居中双栏快捷搜索) */
    .qs-backdrop {
      align-items: flex-start;
      padding: 9vh 20px 20px;
      z-index: 3200;
    }
    .qs-panel {
      width: min(920px, calc(100vw - 40px));
      height: min(620px, calc(100vh - 16vh));
      max-width: 100%;
      background: var(--modal-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      min-width: 0;
    }
    .qs-search-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
      min-width: 0;
    }
    .qs-search-ico {
      color: var(--muted);
      flex-shrink: 0;
    }
    .qs-search-input {
      flex: 1 1 auto;
      min-width: 0;
      border: none;
      outline: none;
      background: transparent;
      color: var(--fg);
      font-family: inherit;
      font-size: 15px;
      line-height: 1.4;
      padding: 2px 0;
    }
    .qs-search-input::placeholder {
      color: var(--muted);
      opacity: 0.85;
    }
    .qs-clear-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      font-size: 16px;
      line-height: 1;
      width: 22px;
      height: 22px;
      border-radius: 5px;
      flex-shrink: 0;
    }
    .qs-clear-btn:hover {
      color: var(--fg);
      background: var(--hover);
    }
    .qs-clear-btn.hidden {
      display: none;
    }
    .qs-scope-switch {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      border-radius: 7px;
      background: var(--surface);
      border: 1px solid var(--border);
      flex-shrink: 0;
    }
    .qs-scope-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      font-family: inherit;
      font-size: 11.5px;
      padding: 3px 9px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
    }
    .qs-scope-btn:hover {
      color: var(--fg);
    }
    .qs-scope-btn.is-active {
      background: var(--bg);
      color: var(--fg);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
    }
    .qs-esc-hint {
      font-size: 10.5px;
      color: var(--muted);
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 1px 5px;
      line-height: 1.4;
      flex-shrink: 0;
    }
    .qs-body {
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(280px, 38%) minmax(0, 1fr);
      overflow: hidden;
    }
    .qs-list {
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      border-right: 1px solid var(--border);
      padding: 6px 6px 10px;
    }
    .qs-preview {
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .qs-preview-scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 12px 16px 16px;
    }
    .qs-preview-empty {
      margin: auto;
      padding: 32px 18px;
      text-align: center;
      color: var(--muted);
      font-size: 12.5px;
    }
    .qs-section-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 8px 4px;
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      letter-spacing: 0.01em;
    }
    .qs-section-count {
      font-size: 10.5px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      opacity: 0.85;
    }
    .qs-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 7px 9px;
      border-radius: 7px;
      border: 1px solid transparent;
      cursor: pointer;
      min-width: 0;
    }
    .qs-item + .qs-item {
      margin-top: 1px;
    }
    .qs-item:hover {
      background: var(--hover);
    }
    .qs-item.is-selected {
      background: var(--hover);
      border-color: var(--border);
    }
    .qs-item-line1 {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .qs-item-ico {
      flex-shrink: 0;
      font-size: 12px;
      width: 15px;
      text-align: center;
      color: var(--muted);
    }
    .qs-item-title {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--fg);
    }
    .qs-item-line2 {
      font-size: 11.5px;
      line-height: 1.4;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding-left: 21px;
    }
    .qs-snippet-tag {
      color: var(--amber);
      font-weight: 500;
      margin-right: 1px;
    }
    .qs-mini-tag {
      flex-shrink: 0;
      font-size: 9.5px;
      line-height: 1.5;
      padding: 0 5px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      max-width: 100px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .qs-mini-tag.is-arch {
      color: var(--amber);
      border-color: rgba(245, 158, 11, 0.32);
      background: rgba(245, 158, 11, 0.1);
    }
    .qs-mini-tag.is-task {
      color: var(--accent);
      border-color: rgba(55, 148, 255, 0.32);
      background: rgba(55, 148, 255, 0.08);
    }
    .qs-hl {
      background: rgba(245, 158, 11, 0.26);
      color: inherit;
      border-radius: 3px;
      padding: 0 1px;
    }
    .qs-cross-hint {
      display: block;
      width: calc(100% - 4px);
      margin: 4px 2px 8px;
      padding: 8px 10px;
      text-align: left;
      border-radius: 7px;
      border: 1px solid rgba(245, 158, 11, 0.32);
      background: rgba(245, 158, 11, 0.1);
      color: var(--fg);
      font-family: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .qs-cross-hint:hover {
      border-color: var(--amber);
      background: rgba(245, 158, 11, 0.16);
    }
    .qs-empty {
      padding: 26px 14px;
      text-align: center;
      color: var(--muted);
      font-size: 12.5px;
      line-height: 1.6;
    }
    .qs-empty.is-soft {
      padding: 14px 14px 8px;
      font-size: 12px;
    }
    .qs-empty-sub {
      margin-top: 4px;
      font-size: 11.5px;
      opacity: 0.85;
    }
    .qs-empty-btn {
      margin-top: 10px;
      padding: 4px 12px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      font-family: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .qs-empty-btn:hover {
      border-color: var(--accent);
    }
    .qs-preview-eyebrow {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 11.5px;
      color: var(--muted);
      margin-bottom: 8px;
      line-height: 1.5;
    }
    .qs-ctx {
      color: var(--fg);
      font-weight: 500;
    }
    .qs-section-name {
      color: var(--fg);
    }
    .qs-sep {
      opacity: 0.55;
    }
    .qs-status-pill {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 10.5px;
      line-height: 1.5;
      color: var(--fg);
      white-space: nowrap;
    }
    .qs-st-pill-waiting {
      color: var(--amber);
      border-color: rgba(245, 158, 11, 0.32);
      background: rgba(245, 158, 11, 0.1);
    }
    .qs-st-pill-done {
      color: var(--green);
      border-color: rgba(46, 160, 67, 0.35);
      background: rgba(46, 160, 67, 0.1);
    }
    .qs-st-pill-reviewing {
      color: var(--accent);
      border-color: rgba(55, 148, 255, 0.32);
      background: rgba(55, 148, 255, 0.08);
    }
    .qs-preview-title {
      font-size: 13px;
      font-weight: 600;
      margin: 2px 0 6px;
      color: var(--fg);
      line-height: 1.5;
      word-break: break-word;
    }
    .qs-preview-body {
      white-space: pre-wrap;
      word-break: break-word;
      font-size: 13px;
      line-height: 1.65;
      color: var(--fg);
      user-select: text;
    }
    .qs-muted {
      color: var(--muted);
    }
    .qs-waiting-block {
      margin-top: 10px;
      border-left: 2px solid rgba(245, 158, 11, 0.55);
      padding: 2px 0 2px 10px;
    }
    .qs-waiting-label {
      font-size: 11px;
      color: var(--amber);
      margin-bottom: 3px;
    }
    .qs-waiting-body {
      white-space: pre-wrap;
      word-break: break-word;
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--fg);
      user-select: text;
    }
    .qs-meta-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
      margin-top: 10px;
    }
    .qs-att-chip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      font-family: inherit;
      font-size: 11px;
      line-height: 1.5;
      max-width: 220px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    button.qs-att-chip.is-image,
    button.qs-att-chip.is-previewable {
      cursor: pointer;
    }
    button.qs-att-chip.is-image:hover,
    button.qs-att-chip.is-previewable:hover {
      border-color: var(--accent);
    }
    .qs-free-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--muted);
      font-size: 11px;
      line-height: 1.5;
    }
    .qs-turn-nav {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
    }
    .qs-turn-link {
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      border-radius: 6px;
      padding: 3px 9px;
      font-family: inherit;
      font-size: 11.5px;
      cursor: pointer;
    }
    .qs-turn-link:hover {
      color: var(--fg);
      border-color: var(--accent);
    }
    .qs-action-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-top: 1px solid var(--border);
      flex-shrink: 0;
      min-width: 0;
    }
    .qs-action-left {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .qs-btn-ghost {
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font-family: inherit;
      font-size: 12px;
      padding: 4px 8px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
    }
    .qs-btn-ghost:hover {
      color: var(--fg);
      background: var(--hover);
    }
    .qs-btn-primary {
      border: none;
      background: var(--accent);
      color: #fff;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      padding: 5px 14px;
      border-radius: 7px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .qs-btn-primary:hover {
      filter: brightness(1.08);
    }
    .qs-foot-hint {
      border-top: 1px solid var(--border);
      padding: 6px 14px;
      font-size: 11px;
      color: var(--muted);
      text-align: center;
      flex-shrink: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    @media (max-width: 680px) {
      .qs-backdrop {
        padding: 12px 10px;
      }
      .qs-panel {
        width: calc(100vw - 20px);
        height: calc(100vh - 24px);
      }
      .qs-search-row {
        flex-wrap: wrap;
        gap: 6px;
      }
      .qs-search-input {
        flex: 1 1 140px;
      }
      .qs-esc-hint {
        display: none;
      }
      .qs-body {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(120px, 42%) minmax(0, 1fr);
      }
      .qs-list {
        border-right: none;
        border-bottom: 1px solid var(--border);
      }
      .qs-foot-hint {
        white-space: normal;
        line-height: 1.4;
      }
    }`;
