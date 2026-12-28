import { SHARED_CSS } from './sharedCss';

export const SIDEBAR_CSS = /* css */ `    ${SHARED_CSS}

    html, body {
      overflow: hidden;
      background: var(--sidebar-bg);
    }

    .shell {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }

    .header-area {
      flex-shrink: 0;
      padding: 5px 7px;
      border-bottom: 1px solid var(--border);
    }

    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      row-gap: 4px;
      column-gap: 6px;
      min-height: 24px;
      padding-right: 4px;
    }

    .topbar-actions {
      display: inline-flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 4px;
      min-width: 0;
    }

    .topbar-actions-right {
      margin-left: auto;
      flex-shrink: 0;
    }

    .sidebar-subtle-btn {
      border: 1px solid rgba(128, 128, 128, 0.28);
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      font-family: inherit;
      padding: 2px 7px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
      line-height: 1.4;
    }

    .sidebar-subtle-btn:hover {
      color: var(--vscode-foreground);
      border-color: rgba(128, 128, 128, 0.5);
      background: var(--hover-bg);
    }

    .sidebar-search-trigger {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      min-width: 0;
      height: 27px;
      padding: 0 8px 0 26px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--input-bg);
      color: var(--muted);
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      position: relative;
    }

    .sidebar-search-trigger:hover {
      border-color: var(--accent);
      color: var(--vscode-foreground);
    }

    .sidebar-search-trigger .board-search-ico {
      left: 8px;
    }

    .sidebar-search-trigger-text {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sidebar-search-kbd {
      flex-shrink: 0;
      font-size: 9.5px;
      font-family: inherit;
      color: var(--muted);
      opacity: 0.8;
      border: 1px solid var(--border);
      border-radius: 4px;
      padding: 0 4px;
      line-height: 1.5;
    }

    .pill-new-dialog {
      border: 1px solid var(--border);
      background: transparent;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 11px;
      color: var(--vscode-foreground);
      opacity: 0.88;
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 0.12s ease, background 0.12s ease, opacity 0.12s ease;
    }

    .pill-new-dialog:hover {
      border-color: var(--accent);
      color: var(--vscode-foreground);
      opacity: 1;
      background: var(--hover-bg);
    }

    .task-meta-strip {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
      min-width: 0;
    }

    .task-project-jump-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      max-width: 100%;
      border: 1px solid var(--border);
      background: rgba(59, 130, 246, 0.08);
      color: var(--vscode-foreground);
      border-radius: 999px;
      padding: 1px 7px;
      font-size: 10.5px;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }

    .task-project-jump-btn:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.16);
    }

    .task-desc-chip {
      flex: 1;
      min-width: 0;
      font-size: 10.5px;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;
    }

    .task-desc-chip:hover {
      color: var(--vscode-foreground);
    }

    .task-archived-pill {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      border: 1px solid rgba(217, 119, 6, 0.45);
      background: var(--amber-bg);
      color: var(--amber);
      flex-shrink: 0;
    }

    .task-unarchive-btn {
      border: 1px solid var(--border);
      background: transparent;
      color: var(--vscode-foreground);
      border-radius: 999px;
      padding: 1px 7px;
      font-size: 10px;
      cursor: pointer;
      flex-shrink: 0;
    }

    .task-unarchive-btn:hover {
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    .tree-scroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 6px 6px 16px;
    }

    .session-group {
      margin-bottom: 10px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      overflow: hidden;
    }

    .session-group.is-topic {
      border: 1.5px dashed rgba(217, 119, 6, 0.5);
      background: rgba(217, 119, 6, 0.03);
    }

    .session-group:not(.is-topic) {
      margin-bottom: 6px;
      border: 1px solid var(--session-card-border);
      border-left: 1px solid var(--session-card-border);
      border-radius: 8px;
      background: var(--session-card-bg);
      box-shadow: var(--session-card-shadow);
      transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
    }

    .session-group:not(.is-topic):not(.is-collapsed) {
      border-color: var(--session-card-expanded-border);
    }

    .session-group:not(.is-topic).is-collapsed {
      margin-bottom: 6px;
      border: 1px solid var(--session-card-border);
      border-left: 1px solid var(--session-card-border);
      background: var(--session-card-bg);
      box-shadow: var(--session-card-shadow);
    }

    .session-group:not(.is-topic):hover {
      background: var(--session-card-hover-bg);
      border-color: var(--session-card-hover-border);
      box-shadow: var(--session-card-hover-shadow);
    }

    .sidebar-sessions-divider {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 4px;
      margin: 12px 2px 7px;
      font-size: 10px;
      color: var(--muted);
      white-space: nowrap;
      user-select: none;
    }

    .sidebar-sessions-divider.is-top {
      margin: 2px 2px 7px;
    }

    .sessions-divider-label {
      flex-shrink: 0;
      white-space: nowrap;
      opacity: 0.78;
      font-weight: 500;
    }

    .sessions-divider-line {
      flex: 1 1 4px;
      min-width: 4px;
      height: 1px;
      background: var(--border);
      opacity: 0.65;
    }

    .sessions-meta-actions {
      display: inline-flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 5px;
      margin-left: auto;
      flex-shrink: 0;
    }

    .sessions-meta-chip {
      border: 1px solid rgba(128, 128, 128, 0.24);
      background: var(--vscode-editor-background, transparent);
      color: var(--vscode-descriptionForeground, var(--muted));
      font-size: 9.5px;
      font-weight: 500;
      font-family: inherit;
      line-height: 1.35;
      padding: 1px 5px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease, opacity 0.12s ease;
    }

    .sessions-meta-chip.is-ghost {
      border-color: transparent;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.72;
      padding: 1px 4px;
    }

    .sessions-meta-chip.is-ghost:hover {
      background: var(--hover-bg);
      border-color: transparent;
      color: var(--vscode-foreground);
      opacity: 1;
    }

    .sessions-meta-chip:hover {
      background: var(--hover-bg);
      border-color: var(--accent);
      color: var(--vscode-foreground);
    }

    .sessions-meta-chip.is-unsynced {
      border-color: rgba(59, 130, 246, 0.36);
      color: var(--accent);
      font-weight: 500;
    }

    .sessions-meta-chip.is-unsynced:hover {
      background: rgba(59, 130, 246, 0.08);
      border-color: var(--accent);
      color: var(--accent);
    }

    .sessions-meta-chip.is-unsectioned {
      border-color: rgba(128, 128, 128, 0.3);
      color: var(--vscode-foreground);
      font-weight: 500;
    }

    .sessions-meta-chip.is-unsectioned:hover {
      background: var(--hover-bg);
      border-color: var(--accent);
    }

    .session-group.is-archived {
      opacity: 0.84;
    }

    .session-group.is-topic .session-head {
      background: rgba(217, 119, 6, 0.085);
      border-bottom: 1px dashed rgba(217, 119, 6, 0.3);
      min-height: 27px;
      padding: 3.5px 5px;
    }

    .session-group.drop-group-before {
      border-top: 2px solid var(--accent) !important;
    }

    .session-group.drop-group-after {
      border-bottom: 2px solid var(--accent) !important;
    }

    .tree-guides {
      display: inline-flex;
      align-items: stretch;
      align-self: stretch;
      flex-shrink: 0;
      margin: -5px 0;
    }

    .tg-col {
      position: relative;
      width: 16px;
      flex-shrink: 0;
    }

    .tg-col.has-line::before {
      content: '';
      position: absolute;
      left: 6px;
      top: 0;
      bottom: 0;
      width: 1px;
      background: rgba(128, 128, 128, 0.38);
    }

    .tg-col.tg-branch.is-last::before {
      content: '';
      position: absolute;
      left: 6px;
      top: 0;
      height: 50%;
      width: 1px;
      background: rgba(128, 128, 128, 0.38);
    }

    .tg-col.tg-branch::after {
      content: '';
      position: absolute;
      left: 6px;
      top: 50%;
      width: 9px;
      height: 1px;
      background: rgba(128, 128, 128, 0.38);
    }

    .branch-chev, .branch-spacer {
      width: 12px;
      height: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 9px;
      color: var(--muted);
      background: transparent;
      border: none;
      padding: 0;
      flex-shrink: 0;
    }

    .branch-chev {
      cursor: pointer;
      border-radius: 3px;
    }

    .branch-chev:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    .step-row.drop-into-child {
      background: rgba(55, 148, 255, 0.16);
      outline: 1.5px dashed var(--accent);
      outline-offset: -1px;
    }

    .step-row.drop-into-child::after {
      content: '↳ 设为子需求';
      position: absolute;
      right: 6px;
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 3px;
      background: var(--accent);
      color: #ffffff;
      pointer-events: none;
    }

    .session-head {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 3px;
      padding: 4px 5px;
      background: var(--hover-bg);
      border-bottom: 1px solid var(--border);
      min-height: 28px;
    }

    .session-group:not(.is-topic) .session-head {
      align-items: flex-start;
      background: var(--session-card-head-tint);
      border-bottom: 1px solid var(--session-card-head-sep);
      min-height: 0;
      padding: 7px 8px;
    }

    .session-group:not(.is-topic) .session-head > .session-toggle.is-chev-only {
      flex: 0 0 auto;
      width: 22px;
      height: 22px;
      min-width: 22px;
      padding: 0;
      margin: -1px 2px 0 -2px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.12s ease, color 0.12s ease;
    }
    .session-group:not(.is-topic) .session-head > .session-toggle.is-chev-only:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }
    .session-group:not(.is-topic) .session-head > .session-toggle.is-chev-only .chev {
      margin-top: 0;
      width: auto;
      font-size: 11px;
      line-height: 1;
      opacity: 0.78;
    }
    html[data-theme="dark"] .session-group:not(.is-topic) .session-head > .session-toggle.is-chev-only .chev,
    body.vscode-dark .session-group:not(.is-topic) .session-head > .session-toggle.is-chev-only .chev {
      color: var(--vscode-foreground);
      opacity: 0.68;
    }
    .session-group:not(.is-topic) .session-head > .session-toggle.is-chev-only:hover .chev {
      opacity: 1;
    }
    .session-card-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin-right: 12px;
      cursor: pointer;
      user-select: none;
    }
    .session-group:not(.is-topic).is-focused-dialog {
      background: rgba(37, 99, 235, 0.08);
      border-color: rgba(37, 99, 235, 0.28);
    }
    html[data-theme="dark"] .session-group:not(.is-topic).is-focused-dialog,
    body.vscode-dark .session-group:not(.is-topic).is-focused-dialog {
      background: rgba(255, 255, 255, 0.045);
      border-color: rgba(147, 197, 253, 0.28);
    }
    .session-group:not(.is-topic).is-focused-dialog .session-id-label {
      color: var(--accent);
    }

    .session-group:not(.is-topic).is-collapsed .session-head {
      align-items: flex-start;
      background: transparent;
      border-bottom: none;
      border-radius: 8px 8px 0 0;
      min-height: 0;
      padding: 7px 8px 0;
    }

    .session-group:not(.is-topic).is-collapsed .session-head:hover {
      background: transparent;
    }

    .session-group:not(.is-topic) .session-head .chev {
      width: 10px;
      font-size: 10px;
      line-height: 1.35;
      opacity: 0.42;
      margin-top: 2px;
      transition: opacity 0.14s ease;
    }

    .session-group:not(.is-topic):hover .session-head .chev,
    .session-group:not(.is-topic) .session-head:focus-within .chev {
      opacity: 0.9;
    }

    .group-kind-icon {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
      display: inline-block;
      vertical-align: middle;
    }

    .group-kind-icon.is-topic {
      color: var(--amber);
    }

    .group-kind-icon.is-session {
      color: var(--blue);
    }

    .session-brand-slot {
      width: 20px;
      height: 20px;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: -1px;
      background: rgba(128, 128, 128, 0.10);
      color: var(--muted);
    }

    .session-brand-slot .group-kind-icon.is-session {
      width: 12px;
      height: 12px;
      display: block;
    }

    .session-kind-badge {
      display: inline-flex;
      align-items: center;
      font-size: 9.5px;
      font-weight: 600;
      line-height: 1;
      padding: 2px 5px;
      border-radius: 4px;
      flex-shrink: 0;
      letter-spacing: 0.2px;
      user-select: none;
    }

    .session-kind-badge.is-topic {
      color: var(--amber);
      background: rgba(217, 119, 6, 0.13);
      border: 1px solid rgba(217, 119, 6, 0.38);
    }

    .session-kind-badge.is-topic.is-quota-full {
      color: #d97706;
      background: rgba(217, 119, 6, 0.22);
      border-color: rgba(217, 119, 6, 0.65);
    }

    .session-head-meta {
      flex: 1;
      min-width: 0;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      overflow: hidden;
      font-size: 10.5px;
      color: var(--muted);
    }

    .session-group:not(.is-topic) .session-head-meta {
      margin-left: 3px;
    }

    .session-head-sid {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10px;
      font-weight: 600;
      color: var(--vscode-foreground);
      opacity: 0.78;
      flex-shrink: 0;
    }

    .session-group:not(.is-topic) .session-head-sid.is-untitled-sid {
      display: inline-flex;
      align-items: center;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      font-weight: 500;
      line-height: 1.35;
      color: var(--session-summary-color);
      background: var(--session-untitled-bg);
      border-radius: 4px;
      padding: 1px 6px;
      opacity: 1;
    }

    .session-head-sid.is-unbound {
      color: var(--amber);
      opacity: 0.9;
    }

    .session-group:not(.is-topic) .session-head-sid.is-untitled-sid.is-unbound {
      color: var(--amber);
      opacity: 0.9;
    }

    .session-group.is-topic.is-collapsed .session-head,
    .session-group.is-collapsed .session-head {
      border-bottom: none;
    }

    .session-head.drop-into-group,
    .session-group:not(.is-topic).is-collapsed .session-head.drop-into-group {
      background: rgba(55, 148, 255, 0.12);
      outline: 1.5px solid var(--accent);
      outline-offset: -1px;
    }

    .session-head.ctx-target {
      background: var(--hover-bg);
      outline: 1px dashed var(--accent);
      outline-offset: -1px;
    }

    .session-head.dragging {
      opacity: 0.45;
    }

    .session-toggle {
      flex: 1;
      min-width: 52px;
      display: flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      user-select: none;
    }

    .session-id-label {
      flex: 1;
      min-width: 0;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: normal;
      word-break: break-word;
      line-height: 1.35;
      font-size: 11.5px;
      font-weight: 600;
    }

    .session-group:not(.is-topic) .session-id-label {
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.35;
      color: var(--session-title-color);
    }

    .session-sid-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 17px;
      min-width: 19px;
      padding: 0 3.5px;
      white-space: nowrap;
      font-family: var(--vscode-font-family);
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.2px;
      line-height: 1;
      color: var(--muted);
      background: transparent;
      border-radius: 4px;
      border: 1px dashed rgba(128, 128, 128, 0.42);
      cursor: pointer;
      flex-shrink: 0;
      transition: opacity 0.14s ease, border-color 0.14s ease, background 0.14s ease, color 0.14s ease;
    }

    .session-sid-pill.is-unlit {
      opacity: 0.46;
      font-weight: 600;
    }

    .session-sid-pill.is-unlit:hover,
    .session-sid-pill.is-unbound:hover {
      opacity: 1;
      border-color: var(--accent);
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .session-sid-pill.is-unbound {
      min-width: 22px;
      padding: 0 4px;
      color: var(--amber);
      border-style: dashed;
      border-color: rgba(217, 119, 6, 0.65);
      background: var(--amber-bg);
    }

    .session-sid-pill.is-lit {
      color: var(--green);
      background: var(--green-bg);
      border: 1px solid rgba(46, 160, 67, 0.42);
    }

    .session-sid-pill.is-lit:hover {
      border-color: var(--green);
      filter: brightness(1.08);
    }

    .session-st-pill {
      font-size: 10px;
      font-weight: 700;
      padding: 0 5px;
      border-radius: 999px;
      line-height: 1.4;
      flex-shrink: 0;
    }

    .session-st-pill.running {
      background: rgba(59, 130, 246, 0.16);
      color: var(--blue);
    }

    .session-st-pill.reviewing {
      background: rgba(13, 148, 136, 0.14);
      color: #0d9488;
    }









    .session-collapsed-preview {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      min-width: 0;
      padding: 3px 8px 7px 49px;
      cursor: pointer;
      user-select: none;
    }

    .session-collapsed-preview-main {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: baseline;
      gap: 4px;
      font-size: 11px;
      font-weight: 400;
      line-height: 1.35;
      color: var(--session-summary-color);
      overflow: hidden;
    }

    .session-group:not(.is-topic) .session-head > .session-rounds-badge {
      margin-top: 2px;
    }

    .session-rounds-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1.25;
      color: var(--session-badge-light-color);
      opacity: 0.88;
      background: transparent;
      padding: 1px 2px;
      border-radius: 999px;
      margin-left: 2px;
      white-space: nowrap;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
      transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease;
      user-select: none;
    }

    .session-group:not(.is-topic).is-collapsed .session-rounds-badge {
      opacity: 0.88;
    }

    .session-rounds-badge.is-load-light::before,
    .session-rounds-badge.is-load-warm::before,
    .session-rounds-badge.is-load-heavy::before {
      content: '';
      width: 5px;
      height: 5px;
      border-radius: 50%;
      flex: 0 0 5px;
      display: inline-block;
    }

    .session-rounds-badge.is-load-light {
      color: var(--session-badge-light-color);
      background: transparent;
      padding: 1px 2px;
      font-weight: 500;
      opacity: 0.9;
    }

    .session-rounds-badge.is-load-light::before {
      background: var(--session-badge-light-dot);
    }

    /* 上下文水位：偏重/过重改为语义色轻胶囊 + 5px 圆点，不拼文字 */
    .session-rounds-badge.is-load-warm {
      color: var(--session-badge-warm-color);
      background: var(--session-badge-warm-bg);
      padding: 1px 6px 1px 5px;
      font-weight: 500;
      opacity: 1;
    }

    .session-rounds-badge.is-load-warm::before {
      background: var(--session-badge-warm-dot);
    }

    .session-rounds-badge.is-load-heavy {
      color: var(--session-badge-heavy-color);
      background: var(--session-badge-heavy-bg);
      padding: 1px 6px 1px 5px;
      font-weight: 500;
      opacity: 1;
    }

    .session-rounds-badge.is-load-heavy::before {
      background: var(--session-badge-heavy-dot);
    }

    .session-group:not(.is-topic).is-collapsed .session-rounds-badge.is-load-warm,
    .session-group:not(.is-topic).is-collapsed .session-rounds-badge.is-load-heavy {
      opacity: 1;
    }

    .session-collapsed-preview .session-preview-label {
      flex-shrink: 0;
      white-space: nowrap;
    }

    .session-collapsed-preview .session-preview-label.is-arrow {
      opacity: 0.58;
      font-size: 10.5px;
      line-height: 1;
      transform: translateY(-0.5px);
    }
    html[data-theme="dark"] .session-collapsed-preview .session-preview-label.is-arrow,
    body.vscode-dark .session-collapsed-preview .session-preview-label.is-arrow {
      opacity: 0.72;
    }

    .session-collapsed-preview .session-preview-text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .session-collapsed-preview-status {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin-left: 8px;
    }

    .session-expanded-tip {
      display: flex;
      align-items: center;
      gap: 5px;
      width: 100%;
      padding: 4px 10px 4px 22px;
      border: none;
      background: transparent;
      font-family: inherit;
      font-size: 10px;
      line-height: 1.35;
      color: var(--muted);
      cursor: pointer;
      text-align: left;
      user-select: none;
      transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
    }

    .session-expanded-tip.is-unsectioned {
      opacity: 0.78;
      border-bottom: 1px dashed rgba(128, 128, 128, 0.14);
    }

    .session-expanded-tip.is-unsectioned:hover {
      opacity: 1;
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .session-expanded-tip.is-unsynced {
      color: var(--blue);
      opacity: 0.88;
      border-top: 1px dashed rgba(128, 128, 128, 0.14);
    }

    .session-expanded-tip.is-unsynced:hover {
      opacity: 1;
      background: rgba(59, 130, 246, 0.08);
    }

    .session-expanded-tip .unsynced-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--blue);
      flex-shrink: 0;
    }



    .session-section.is-older-section .session-section-head {
      opacity: 0.74;
    }

    .session-section.is-older-section .session-section-title {
      font-size: 10.5px;
      font-weight: 450;
    }

    /* 居中分割条：左右细线夹住中间胶囊，彻底脱离分段行的「左标 + 左文 + 右字」结构 */
    .session-older-summary {
      display: flex;
      align-items: center;
      gap: 0;
      width: 100%;
      box-sizing: border-box;
      margin: 0;
      min-height: 24px;
      padding: 1px 6px;
      min-width: 0;
      border: 0;
      background: transparent;
      text-align: center;
      font: inherit;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      overflow: hidden;
    }

    .older-summary-line {
      flex: 1 1 8px;
      min-width: 6px;
      height: 0;
      border-top: 1px dashed rgba(128, 128, 128, 0.24);
    }

    .session-older-summary.is-expanded .older-summary-line {
      border-top-style: solid;
      border-top-color: rgba(128, 128, 128, 0.16);
    }

    .older-summary-pill {
      flex: 0 1 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-width: 0;
      max-width: calc(100% - 12px);
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      line-height: 1.25;
      transition: background 0.12s ease, color 0.12s ease;
    }

    /* 收起态：浅蓝轻胶囊，一眼看出是“还有更早分段”的折叠开关 */
    .session-older-summary.is-collapsed .older-summary-pill {
      background: rgba(59, 130, 246, 0.07);
      color: var(--vscode-descriptionForeground, var(--muted));
    }

    .session-older-summary.is-collapsed:hover .older-summary-pill {
      background: rgba(59, 130, 246, 0.13);
      color: var(--vscode-foreground);
    }

    /* 展开态：静音小标签，悬停才微亮提示可收起 */
    .session-older-summary.is-expanded .older-summary-pill {
      background: transparent;
      color: var(--muted);
      font-weight: 400;
    }

    .session-older-summary.is-expanded:hover .older-summary-pill {
      background: rgba(128, 128, 128, 0.08);
      color: var(--vscode-foreground);
    }

    .older-summary-fold {
      flex: 0 0 auto;
      font-size: 10.5px;
      line-height: 1;
      color: inherit;
      opacity: 0.85;
    }

    .session-older-summary.is-collapsed .older-summary-fold::before {
      content: '⋯';
    }

    .session-older-summary.is-expanded .older-summary-fold::before {
      content: '▴';
    }

    .session-older-summary-text {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .session-older-summary-action {
      flex: 0 0 auto;
      font-weight: 500;
      color: var(--blue);
    }

    .session-older-summary:hover .session-older-summary-action {
      text-decoration: underline;
    }

    /* 展开态历史区：无四周框线，只有极浅底色 + 内缩引导线 + 底部分割线 */
    .session-older-group.is-expanded {
      position: relative;
      margin: 2px 0 4px;
      padding: 2px 0 0 8px;
      background: rgba(128, 128, 128, 0.06);
      border: 0;
      border-bottom: 1px solid rgba(128, 128, 128, 0.28);
      border-radius: 0;
      box-sizing: border-box;
    }

    .session-older-group.is-expanded::before {
      content: '';
      position: absolute;
      left: 3px;
      top: 5px;
      bottom: 7px;
      width: 2px;
      border-radius: 1px;
      background: rgba(128, 128, 128, 0.2);
    }

    .session-older-group .session-section-head {
      padding-left: 7px;
      background: transparent;
      border-bottom-color: rgba(128, 128, 128, 0.11);
    }

    .session-older-group .session-section + .session-section,
    .session-older-group .step-row + .session-section {
      border-top-color: rgba(128, 128, 128, 0.12);
    }

    .session-section {
      margin: 0;
      border: none;
      border-radius: 0;
      background: transparent;
    }

    .session-section + .session-section,
    .step-row + .session-section {
      border-top: 1px dashed rgba(128, 128, 128, 0.22);
    }

    .session-section.is-all-done {
      border-top-color: rgba(128, 128, 128, 0.16);
    }

    .session-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      padding: 3.5px 6px 3.5px 10px;
      background: rgba(128, 128, 128, 0.03);
      border-bottom: 1px dashed rgba(128, 128, 128, 0.14);
      min-height: 23px;
      cursor: pointer;
      user-select: none;
      transition: background 0.12s ease;
    }

    .session-section.is-collapsed .session-section-head {
      background: transparent;
      border-bottom: none;
    }

    .session-section.is-all-done .session-section-head {
      padding: 2.5px 6px 2.5px 10px;
      min-height: 20px;
      background: transparent;
      opacity: 0.92;
    }

    .session-section.is-all-done .session-section-head:hover {
      opacity: 1;
    }

    .session-section-head:hover {
      background: var(--hover-bg);
    }

    .session-section-head.drop-into-section,
    .session-tail-head.drop-into-section {
      background: rgba(55, 148, 255, 0.14);
      outline: 1.5px dashed var(--accent);
      outline-offset: -1px;
    }

    .session-section-head.ctx-target {
      background: var(--hover-bg);
      outline: 1px dashed var(--accent);
      outline-offset: -1px;
    }

    .session-section-toggle {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .session-section-toggle .chev {
      font-size: 9px;
      color: var(--muted);
      flex-shrink: 0;
    }

    .session-section-title {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 11px;
      font-weight: 500;
      color: var(--vscode-descriptionForeground, var(--vscode-foreground));
    }

    .sec-rule-line {
      display: none;
    }

    .session-section.is-all-done .session-section-title {
      color: var(--vscode-foreground);
      opacity: 0.78;
      font-weight: 500;
      font-size: 11px;
    }

    .sec-done-check {
      font-size: 10px;
      font-weight: 700;
      color: var(--green);
      flex-shrink: 0;
    }

    .sec-rename-btn,
    .sec-add-btn {
      width: 0;
      padding: 0;
      margin: 0;
      border: 0;
      overflow: hidden;
      visibility: hidden;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.12s ease;
    }

    .session-section.is-all-done.is-collapsed .sec-hover-only {
      opacity: 0;
      transition: opacity 0.12s ease;
    }

    .session-section-head:hover .sec-rename-btn,
    .session-section-head:focus-within .sec-rename-btn,
    .session-section-head:hover .sec-add-btn,
    .session-section-head:focus-within .sec-add-btn {
      width: auto;
      padding: 1px 4px;
      visibility: visible;
      pointer-events: auto;
      opacity: 0.84;
    }

    .session-section.is-all-done.is-collapsed .session-section-head:hover .sec-hover-only,
    .session-section.is-all-done.is-collapsed .session-section-head:focus-within .sec-hover-only {
      opacity: 0.78;
    }

    .session-section-count {
      font-size: 10px;
      color: var(--muted);
      padding: 0 2px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }

    .session-section-body {
      margin: 2px 0 3px 11px;
      border-left: 2px solid rgba(59, 130, 246, 0.2);
      padding-left: 2px;
    }

    .session-section.is-all-done .session-section-body {
      border-left-color: rgba(128, 128, 128, 0.24);
    }
    html[data-theme="dark"] .session-section.is-all-done .session-section-body,
    body.vscode-dark .session-section.is-all-done .session-section-body {
      border-left-color: rgba(255, 255, 255, 0.16);
    }

    .session-section .step-row {
      padding-left: 6px;
    }

    .session-rows > .step-row {
      padding-left: 8px;
    }

    .session-rows:not(.has-branch-tree) > .step-row > .branch-spacer {
      display: none;
    }

    .session-tail-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      padding: 3px 6px 3px 8px;
      background: rgba(128, 128, 128, 0.03);
      border-bottom: 1px dashed rgba(128, 128, 128, 0.14);
      min-height: 22px;
      user-select: none;
    }

    .session-tail-label {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 10px;
      font-weight: 500;
      color: var(--muted);
    }

    .session-tail-pack-btn {
      font-size: 10px;
      padding: 0 5px;
      height: 17px;
      border-radius: 3px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      opacity: 0;
      transition: opacity 0.12s ease;
      font-family: inherit;
      flex-shrink: 0;
    }

    .session-tail-head:hover .session-tail-pack-btn,
    .session-tail-head:focus-within .session-tail-pack-btn {
      opacity: 0.9;
    }

    .session-tail-pack-btn:hover {
      color: var(--vscode-foreground);
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    .session-section-empty {
      padding: 4px 8px;
      font-size: 10.5px;
      color: var(--muted);
      opacity: 0.78;
    }

    .session-tail-dropzone {
      display: none;
      align-items: center;
      margin: 2px 6px 4px;
      padding: 3px 8px;
      border: 1.5px dashed rgba(59, 130, 246, 0.45);
      border-radius: 4px;
      font-size: 10.5px;
      color: var(--muted);
      background: rgba(59, 130, 246, 0.04);
      user-select: none;
    }

    body.is-dragging-node .session-tail-dropzone {
      display: flex;
    }

    .session-tail-dropzone.drop-into-section {
      color: var(--vscode-foreground);
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.14);
    }

    .session-section-input {
      flex: 1;
      min-width: 0;
      height: 19px;
      padding: 1px 5px;
      font-size: 11px;
      border-radius: 3px;
      border: 1px solid var(--vscode-focusBorder, var(--accent));
      background: var(--input-bg);
      color: var(--input-fg);
      outline: none;
    }

    .session-edit-stack {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .session-edit-main-row {
      display: flex;
      align-items: center;
      gap: 4px;
      width: 100%;
    }

    .session-edit-wrap {
      flex: 1;
      min-width: 0;
      display: flex;
      gap: 4px;
      align-items: center;
    }

    .session-edit-wrap .title-inline {
      font-family: inherit;
      font-weight: 600;
      flex: 1.1;
    }

    .session-edit-ai-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 3px;
      width: 100%;
    }

    .session-ai-chip {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      border-radius: 999px;
      font-size: 10px;
      line-height: 1.3;
      padding: 1px 6px;
      cursor: pointer;
      font-family: inherit;
      white-space: nowrap;
    }

    .session-local-picker {
      margin-top: 2px;
      border: 1px solid rgba(59, 130, 246, 0.25);
      border-radius: 5px;
      background: var(--bg);
      padding: 4px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      max-height: 175px;
      overflow-y: auto;
    }

    .session-local-picker-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 10px;
      color: var(--muted);
      padding: 1px 3px 2px;
      min-width: 0;
    }

    .session-local-picker-head > span {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .session-local-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .session-local-empty {
      font-size: 10.5px;
      color: var(--muted);
      padding: 6px 4px;
      text-align: center;
    }

    .session-local-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
      text-align: left;
      width: 100%;
      border: 1px solid transparent;
      border-radius: 4px;
      background: var(--surface);
      padding: 4px 6px;
      cursor: pointer;
      color: var(--vscode-foreground);
      font-family: inherit;
    }

    .session-local-item:hover {
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    .session-local-item.is-already-bound {
      opacity: 0.6;
      cursor: not-allowed;
      border-style: dashed;
      border-color: var(--border);
    }

    .session-local-item.is-already-bound:hover {
      border-color: var(--border);
      background: var(--surface);
    }

    .session-local-bound-tag {
      color: var(--accent);
      font-weight: 500;
    }

    .session-local-item-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 10px;
      color: var(--muted);
      min-width: 0;
    }

    .session-local-item-tool {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .session-local-item-meta {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .session-local-run-state {
      color: var(--blue, #3b82f6);
      font-weight: 600;
      white-space: nowrap;
    }

    .session-local-round,
    .session-local-age {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .session-local-item-sid {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.5px;
      opacity: 0.85;
    }

    .session-local-item-name {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.35;
    }

    .session-local-item-preview {
      font-size: 11px;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.35;
    }

    .session-local-item-sub {
      font-size: 10px;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      line-height: 1.3;
    }

    .session-local-more-btn {
      align-self: flex-start;
      border: none;
      background: transparent;
      color: var(--accent);
      font-size: 10px;
      cursor: pointer;
      padding: 2px 3px;
      font-family: inherit;
    }

    .session-ai-chip:hover {
      border-color: var(--accent);
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .session-ai-chip.active {
      background: rgba(59, 130, 246, 0.16);
      border-color: var(--accent);
      color: var(--vscode-foreground);
      font-weight: 600;
    }

    .session-ai-input {
      flex: 1;
      min-width: 78px;
      font-family: inherit;
      font-size: 10.5px;
    }

    .session-ai-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 17px;
      min-width: 19px;
      padding: 0 3.5px;
      white-space: nowrap;
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.2px;
      line-height: 1;
      color: var(--muted);
      background: transparent;
      border: 1px dashed rgba(128, 128, 128, 0.42);
      border-radius: 4px;
      cursor: pointer;
      flex-shrink: 0;
      font-family: var(--vscode-font-family);
      transition: opacity 0.14s ease, border-color 0.14s ease, background 0.14s ease, color 0.14s ease;
    }

    .session-ai-pill.is-unlit {
      opacity: 0.46;
    }

    .session-ai-pill.is-unlit:hover {
      opacity: 1;
      border-color: var(--accent);
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .session-ai-pill.is-lit {
      width: 19px;
      padding: 0;
      border-style: solid;
    }

    .session-ai-pill.is-lit:hover {
      border-color: currentColor;
      filter: brightness(1.08);
    }

    .session-ai-pill .ai-brand-svg {
      display: block;
      width: 12px;
      height: 12px;
      flex-shrink: 0;
    }

    .session-ai-pill.is-brand-claude {
      color: #d97757;
      background: rgba(217, 119, 87, 0.14);
      border-color: rgba(217, 119, 87, 0.42);
    }

    .session-ai-pill.is-brand-gemini {
      color: #4285f4;
      background: rgba(66, 133, 244, 0.14);
      border-color: rgba(66, 133, 244, 0.42);
    }

    .session-ai-pill.is-brand-codex {
      color: #10a37f;
      background: rgba(16, 163, 127, 0.14);
      border-color: rgba(16, 163, 127, 0.42);
    }

    .session-ai-pill.is-brand-cursor {
      color: #6366f1;
      background: rgba(99, 102, 241, 0.15);
      border-color: rgba(99, 102, 241, 0.44);
    }

    .session-ai-pill.is-brand-antigravity {
      color: #0ea5e9;
      background: rgba(14, 165, 233, 0.14);
      border-color: rgba(14, 165, 233, 0.42);
    }

    .session-ai-pill.is-brand-custom {
      color: var(--blue);
      background: rgba(59, 130, 246, 0.12);
      border-color: rgba(59, 130, 246, 0.38);
    }

    .group-empty-hint {
      padding: 7px 10px;
      font-size: 11px;
      color: var(--muted);
      font-style: italic;
    }

    .session-count {
      font-size: 10px;
      color: var(--muted);
      opacity: 0.68;
      margin-left: 2px;
      padding: 0 2px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }

    .session-group:not(.is-topic).is-collapsed .session-head-sid {
      opacity: 1;
    }

    .session-group:not(.is-topic).is-collapsed .session-count {
      opacity: 0.56;
    }

    .session-client-arch-pill,
    .session-sidechat-pill {
      display: inline-flex;
      align-items: center;
      font-size: 9.5px;
      font-weight: 450;
      line-height: 1.25;
      padding: 0;
      white-space: nowrap;
      flex-shrink: 0;
      color: var(--muted);
      opacity: 0.72;
    }

    .session-unsynced-pill,
    .session-unsectioned-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-family: inherit;
      font-size: 9.5px;
      font-weight: 500;
      line-height: 1.25;
      padding: 1px 4px;
      border: none;
      border-radius: 3px;
      background: transparent;
      white-space: nowrap;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
      transition: background 0.12s ease, opacity 0.12s ease;
    }

    .session-unsynced-pill {
      color: var(--blue);
      cursor: pointer;
    }

    .session-unsynced-pill:hover {
      background: rgba(59, 130, 246, 0.12);
    }

    .session-unsynced-pill .unsynced-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--blue);
      flex-shrink: 0;
    }

    .session-unsectioned-pill {
      padding: 0;
      color: var(--muted);
      opacity: 0.78;
    }

    .session-brand-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 6px;
      background: transparent;
      cursor: pointer;
      flex-shrink: 0;
      margin-top: -1px;
      transition: background 0.12s ease, border-color 0.12s ease, filter 0.12s ease;
    }

    .session-brand-btn:hover {
      border-color: rgba(128, 128, 128, 0.22);
      filter: brightness(1.05);
    }

    .session-brand-btn .ai-brand-svg {
      width: 12px;
      height: 12px;
      display: block;
    }

    .session-brand-btn.is-brand-claude { color: #d97757; background: rgba(217, 119, 87, 0.12); }
    .session-brand-btn.is-brand-gemini { color: #4285f4; background: rgba(66, 133, 244, 0.11); }
    .session-brand-btn.is-brand-codex { color: #10a37f; background: rgba(16, 163, 127, 0.12); }
    .session-brand-btn.is-brand-cursor { color: #6366f1; background: rgba(99, 102, 241, 0.12); }
    .session-brand-btn.is-brand-antigravity { color: #0ea5e9; background: rgba(14, 165, 233, 0.11); }
    .session-brand-btn.is-brand-custom { color: var(--blue); background: rgba(59, 130, 246, 0.10); }

    .session-missing-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 18px;
      padding: 0 6px;
      font-size: 10px;
      font-weight: 500;
      line-height: 1;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.08);
      border: 1px solid var(--border);
      border-radius: 999px;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
    }

    .session-missing-pill.is-urgent {
      color: var(--vscode-foreground);
      background: rgba(128, 128, 128, 0.12);
    }

    .session-missing-pill:hover {
      color: var(--vscode-foreground);
      background: var(--hover-bg);
      border-color: var(--accent);
    }

    .session-outline-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9.5px;
      font-weight: 600;
      line-height: 1.25;
      padding: 1px 6px;
      border-radius: 999px;
      white-space: nowrap;
      flex-shrink: 0;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--vscode-foreground);
    }

    .session-outline-pill.is-running {
      border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
      background: color-mix(in srgb, var(--accent) 14%, transparent);
      color: var(--accent);
    }

    .session-outline-pill.is-ready {
      border-color: rgba(16, 185, 129, 0.55);
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
      cursor: pointer;
    }

    .session-outline-pill.is-ready:hover {
      background: rgba(16, 185, 129, 0.26);
    }

    .session-outline-pill.is-awaiting {
      border-color: rgba(99, 102, 241, 0.5);
      background: rgba(99, 102, 241, 0.14);
      color: #6366f1;
      cursor: pointer;
    }

    .session-outline-pill.is-awaiting.is-clip-ready {
      border-color: rgba(16, 185, 129, 0.65);
      background: rgba(16, 185, 129, 0.2);
      color: #10b981;
    }

    .session-outline-pill.is-error {
      border-color: rgba(245, 158, 11, 0.5);
      background: rgba(245, 158, 11, 0.14);
      color: var(--amber);
      cursor: pointer;
    }

    .session-group.is-focused-dialog:not(.is-topic) {
      border-color: var(--session-focus-border) !important;
    }

    .session-group.is-focused-dialog > .session-head {
      background: transparent !important;
      box-shadow: none;
    }

    .session-group.is-flash-focus .session-head {
      outline: 2px solid var(--amber);
      outline-offset: -1px;
      background: rgba(217, 119, 6, 0.16) !important;
    }

    .sid-inline-input {
      flex: 1;
      min-width: 0;
      background: var(--input-bg);
      color: var(--input-fg);
      border: 1px solid var(--vscode-focusBorder, var(--accent));
      border-radius: 3px;
      padding: 1px 5px;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
    }

    .session-rows {
      display: flex;
      flex-direction: column;
    }

    .step-row {
      position: relative;
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 5px 7px 5px 8px;
      cursor: pointer;
      user-select: none;
      min-height: 29px;
      border-top: 1px solid transparent;
      border-bottom: 1px solid transparent;
    }

    .step-row + .step-row {
      border-top-color: rgba(128, 128, 128, 0.08);
    }

    .step-row:hover { background: var(--hover-bg); }

    .step-row.selected {
      background: var(--selected-bg);
      box-shadow: inset 2.5px 0 0 var(--accent);
    }

    .step-row.is-flash-focus {
      outline: 2px solid var(--accent);
      outline-offset: -1px;
      background: rgba(55, 148, 255, 0.22) !important;
    }

    .step-row.status-done {
      opacity: 1;
    }

    .step-row.dragging {
      opacity: 0.45;
    }

    .step-row.ctx-target {
      background: var(--hover-bg);
      outline: 1px dashed var(--accent);
      outline-offset: -1px;
    }

    .step-row.drop-before {
      border-top: 2px solid var(--accent) !important;
    }

    .step-row.drop-after {
      border-bottom: 2px solid var(--accent) !important;
    }

    .step-row.drop-before::after,
    .step-row.drop-after::after {
      position: absolute;
      right: 6px;
      font-size: 9.5px;
      padding: 0 4px;
      border-radius: 3px;
      background: var(--accent);
      color: #ffffff;
      pointer-events: none;
      line-height: 1.4;
    }

    .step-row.drop-before::after { content: '↑ 移至此之前'; top: 1px; }
    .step-row.drop-after::after { content: '↓ 移至此之后'; bottom: 1px; }

    .step-row.is-session-turn-row .row-title {
      color: var(--vscode-foreground);
      opacity: 0.96;
    }

    .step-row.status-done .row-title {
      color: var(--vscode-foreground);
      opacity: 0.86;
    }
    html[data-theme="dark"] .step-row.status-done .row-title,
    body.vscode-dark .step-row.status-done .row-title {
      color: var(--vscode-foreground);
      opacity: 0.90;
    }

    .chev {
      width: 12px;
      text-align: center;
      font-size: 10px;
      color: var(--muted);
      flex-shrink: 0;
    }

    .step-seq {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10px;
      font-weight: 700;
      color: var(--muted);
      min-width: 14px;
      text-align: left;
      flex-shrink: 0;
    }

    .kind-tag {
      font-size: 10.5px;
      color: var(--muted);
      flex-shrink: 0;
    }

    .row-title-cluster {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .row-title {
      flex: 0 1 auto;
      min-width: 0;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: normal;
      word-break: break-word;
      line-height: 1.38;
      font-size: 12.5px;
    }

    .row-title.is-auto-empty {
      color: var(--muted);
      font-style: italic;
    }

    .row-title-input {
      flex: 1;
      min-width: 0;
      background: var(--input-bg);
      color: var(--input-fg);
      border: 1px solid var(--vscode-focusBorder, var(--accent));
      border-radius: 3px;
      padding: 1px 4px;
      font-size: 12px;
      outline: none;
    }

    .row-badges {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-shrink: 0;
    }

    .mini-badge {
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 999px;
      font-weight: 600;
      line-height: 1.25;
      white-space: nowrap;
    }

    .badge-new { background: var(--amber-bg); color: var(--amber); }
    .badge-lock { background: var(--red-bg); color: var(--red); }
    .badge-cycle { background: var(--amber-bg); color: var(--amber); }
    .badge-wait-note { background: rgba(217, 119, 6, 0.12); color: #b45309; }
    html[data-theme="dark"] .badge-wait-note,
    body.vscode-dark .badge-wait-note { background: rgba(251, 191, 36, 0.16); color: #fbbf24; }
    .badge-attach { background: rgba(128, 128, 128, 0.13); color: var(--muted); }
    .step-row.status-done .row-badges { opacity: 0.92; }

    /* 轮次行右侧轻量「详情」按钮（占独立弹性位，永不遮挡左侧文字；明确可点击态） */
    .row-detail-btn {
      flex-shrink: 0;
      height: 21px;
      padding: 0 7px;
      border-radius: 5px;
      border: 1px solid var(--border);
      background: var(--bg, var(--card-bg));
      color: var(--vscode-foreground);
      font-size: 10.5px;
      font-weight: 500;
      line-height: 1;
      cursor: pointer;
      white-space: nowrap;
      opacity: 0;
      transition: opacity 0.12s ease, background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
    }
    .step-row:hover .row-detail-btn,
    .step-row.selected .row-detail-btn,
    .step-row:focus-within .row-detail-btn {
      opacity: 0.92;
    }
    .row-detail-btn:hover {
      opacity: 1;
      color: var(--accent);
      background: var(--hover-bg);
      border-color: var(--accent);
    }
    body.is-drafts-mode .row-detail-btn,
    .shell.is-batch-mode .row-detail-btn {
      display: none;
    }

    .ctx-menu {
      position: fixed;
      z-index: 9999;
      min-width: 196px;
      max-width: 272px;
      max-height: calc(100vh - 8px);
      overflow-y: auto;
      padding: 4px;
      border-radius: 6px;
      background: var(--vscode-menu-background, var(--sidebar-bg, #252526));
      color: var(--vscode-menu-foreground, var(--vscode-foreground, #cccccc));
      border: 1px solid var(--vscode-menu-border, var(--border));
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36);
      display: flex;
      flex-direction: column;
      gap: 1px;
      font-size: 12px;
      user-select: none;
    }

    .ctx-head {
      padding: 3px 8px 4px;
      font-size: 10.5px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      border-bottom: 1px solid var(--vscode-menu-separatorBackground, var(--border));
      margin-bottom: 2px;
    }

    .ctx-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 4px 8px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: inherit;
      font-size: 12px;
      text-align: left;
      cursor: pointer;
    }

    .ctx-item > span:first-child {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    .ctx-split-row {
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .ctx-split-row > .ctx-item {
      flex: 1;
      min-width: 0;
    }

    .ctx-inline-btn {
      flex-shrink: 0;
      border: 1px solid transparent;
      background: rgba(128, 128, 128, 0.10);
      color: var(--muted);
      border-radius: 4px;
      padding: 3px 7px;
      font-size: 10.5px;
      line-height: 1.2;
      cursor: pointer;
      white-space: nowrap;
    }

    .ctx-inline-btn:hover:not([disabled]) {
      background: var(--vscode-menu-selectionBackground, var(--accent));
      border-color: var(--vscode-menu-selectionBackground, var(--accent));
      color: var(--vscode-menu-selectionForeground, #ffffff);
    }

    .ctx-item:hover:not([disabled]) {
      background: var(--vscode-menu-selectionBackground, var(--accent));
      color: var(--vscode-menu-selectionForeground, #ffffff);
    }

    .ctx-item.danger {
      color: var(--red);
    }

    .ctx-item.danger:hover:not([disabled]) {
      background: var(--red);
      color: #ffffff;
    }

    .ctx-item[disabled] {
      opacity: 0.38;
      cursor: default;
      pointer-events: none;
    }

    .ctx-hint {
      font-size: 10px;
      opacity: 0.65;
      white-space: nowrap;
    }

    .ctx-sub-list {
      max-height: 220px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .ctx-item.active-opt {
      background: rgba(59, 130, 246, 0.12);
      font-weight: 600;
    }

    .ctx-sep {
      height: 1px;
      margin: 3px 4px;
      background: var(--vscode-menu-separatorBackground, var(--border));
    }

    .ctx-quick-bar {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 3px;
      padding: 2px 4px;
    }

    .ctx-quick-bar.cols-2 {
      grid-template-columns: repeat(2, 1fr);
    }

    .ctx-quick-bar.cols-3 {
      grid-template-columns: repeat(3, 1fr);
    }

    .ctx-mini-btn {
      border: 1px solid transparent;
      background: rgba(128, 128, 128, 0.08);
      color: inherit;
      border-radius: 4px;
      padding: 4px 2px;
      font-size: 11px;
      text-align: center;
      cursor: pointer;
      white-space: nowrap;
    }

    .ctx-mini-btn:hover:not([disabled]) {
      background: var(--vscode-menu-selectionBackground, var(--accent));
      border-color: var(--vscode-menu-selectionBackground, var(--accent));
      color: var(--vscode-menu-selectionForeground, #ffffff);
    }

    .ctx-mini-btn[disabled] {
      opacity: 0.35;
      cursor: default;
      pointer-events: none;
    }

    .add-root-row {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 6px 8px;
      margin-top: 4px;
      color: var(--muted);
      font-size: 12px;
      cursor: pointer;
      border-radius: var(--radius-sm);
    }

    .add-root-row:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    .archived-section {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }

    .archived-tray-bar {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      padding: 2px 0;
      color: var(--muted);
      font-size: 11px;
      user-select: none;
    }

    .archived-tray-title-row {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      width: 100%;
    }

    .archived-tray-title-row > .archived-tray-title {
      flex: 1 1 auto;
      min-width: 0;
    }

    .archived-tray-title {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px 6px;
      border-radius: var(--radius-sm);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
      min-width: 0;
    }

    .archived-tray-quick-slot {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      margin-left: auto;
    }

    .archived-tray-quick-slot:empty {
      display: none;
    }

    .archived-tray-quick-act {
      font-size: 10px;
      line-height: 1.3;
      padding: 2px 6px;
      flex-shrink: 0;
      white-space: nowrap;
    }

    .archived-tray-bar[data-action="toggle-archived-tray"] .archived-tray-title {
      cursor: pointer;
    }

    .archived-tray-bar[data-action="toggle-archived-tray"] .archived-tray-title:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    .archived-tray-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding: 0 4px 2px;
    }

    .archived-mini-act {
      background: rgba(128, 128, 128, 0.11);
      border: 1px solid transparent;
      border-radius: 5px;
      color: var(--vscode-foreground);
      font-size: 11px;
      padding: 3px 8px;
      cursor: pointer;
      white-space: nowrap;
    }

    .archived-mini-act:hover {
      background: rgba(128, 128, 128, 0.20);
    }

    .archived-tray-hint {
      font-size: 10px;
      opacity: 0.78;
    }

    .archived-tray-pending {
      margin-left: 0;
      font-size: 10px;
      font-weight: 400;
      color: var(--muted);
      opacity: 0.85;
      white-space: nowrap;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }

    .archived-list-toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      padding: 0 2px 2px;
      font-size: 10px;
      color: var(--muted);
    }

    .archived-list-toolbar:empty {
      display: none;
    }

    .archived-list-toolbar-label {
      margin-right: auto;
      opacity: 0.85;
    }

    .archived-list {
      margin-top: 6px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .session-group.is-archived {
      opacity: 0.84;
      border-style: dashed;
    }

    .archived-list .session-group.is-archived {
      background: var(--session-card-archived-bg);
      border: 1px dashed var(--session-card-border);
      opacity: 1;
    }

    .archived-list .session-group.is-archived > .session-head {
      background: transparent;
    }

    .archived-list .session-group.is-archived .session-toggle,
    .archived-list .session-group.is-archived .session-collapsed-preview-main {
      opacity: 0.78;
      transition: opacity 0.12s ease;
    }

    .archived-list .session-group.is-archived:hover .session-toggle,
    .archived-list .session-group.is-archived:hover .session-collapsed-preview-main {
      opacity: 1;
    }

    .tech-isolated-section {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px dashed rgba(217, 119, 6, 0.35);
    }

    .tech-tray-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 5px 8px;
      border-radius: var(--radius-sm);
      background: rgba(217, 119, 6, 0.08);
      border: 1px solid rgba(217, 119, 6, 0.28);
      color: var(--amber);
      font-size: 11px;
      cursor: pointer;
      user-select: none;
    }

    .tech-tray-bar:hover {
      background: rgba(217, 119, 6, 0.14);
      border-color: rgba(217, 119, 6, 0.45);
    }

    .tech-tray-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }

    .tech-tray-list {
      margin-top: 5px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .tech-isolated-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 7px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: rgba(128, 128, 128, 0.04);
      font-size: 11px;
      cursor: pointer;
    }

    .tech-isolated-row:hover {
      background: var(--hover-bg);
      border-color: rgba(217, 119, 6, 0.4);
    }

    .tech-isolated-main {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }

    .tech-isolated-origin {
      color: var(--muted);
      font-size: 10px;
      flex-shrink: 0;
      max-width: 82px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tech-isolated-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--vscode-foreground);
    }

    .focus-empty-card {
      margin: 12px 6px;
      padding: 14px 12px;
      border: 1px dashed var(--border);
      border-radius: var(--radius);
      background: rgba(128, 128, 128, 0.04);
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-align: center;
      font-size: 11.5px;
      color: var(--muted);
    }

    .focus-empty-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px;
    }

    .focus-footer {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      padding: 4px 6px;
      border-top: 1px solid var(--border);
      background: var(--surface);
    }

    .focus-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      background: rgba(128, 128, 128, 0.08);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 1px;
      min-width: 0;
    }

    .focus-seg-btn {
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font-size: 10.5px;
      padding: 2px 6px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
      line-height: 1.25;
    }

    .focus-seg-btn:hover {
      color: var(--vscode-foreground);
    }

    .focus-seg-btn.active {
      background: var(--input-bg);
      color: var(--vscode-foreground);
      border-color: var(--accent);
      font-weight: 600;
    }

    .focus-seg-btn.active.is-tech {
      border-color: var(--amber);
      color: var(--amber);
      background: var(--amber-bg);
    }

    .tech-pool-open-btn {
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font-size: 10.5px;
      padding: 2px 7px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .tech-pool-open-btn:hover {
      border-color: var(--amber);
      color: var(--amber);
      background: var(--amber-bg);
    }

    .session-group.is-archived .session-head {
      background: rgba(128, 128, 128, 0.05);
    }

    .archive-restore-btn {
      font-size: 11px;
      padding: 0 4px;
      width: auto;
      min-width: 20px;
    }

    .sidebar-hover-tip {
      position: fixed;
      z-index: 9998;
      pointer-events: none;
      max-width: min(320px, calc(100vw - 14px));
      padding: 4px 8px;
      border-radius: 6px;
      font-size: 11.5px;
      line-height: 1.4;
      white-space: pre-line;
      word-break: break-word;
      background: var(--vscode-menu-background, #252526);
      color: var(--vscode-menu-foreground, #e5e7eb);
      border: 1px solid var(--vscode-menu-border, rgba(128, 128, 128, 0.28));
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
      opacity: 0;
      transition: opacity 0.08s ease;
    }

    .sidebar-hover-tip.is-visible {
      opacity: 1;
    }

    /* Inline Multi-select Batch Mode in Sidebar */
    .batch-topbar {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .batch-topbar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .batch-topbar-row {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      flex-wrap: wrap;
      gap: 6px;
    }

    .batch-topbar-count {
      font-size: 12px;
      font-weight: 600;
      color: var(--vscode-foreground);
      font-variant-numeric: tabular-nums;
    }

    .batch-topbar-links {
      display: inline-flex;
      align-items: center;
      gap: 3px 4px;
      flex-wrap: wrap;
    }

    .batch-links-sep {
      width: 1px;
      height: 11px;
      background: var(--border);
      margin: 0 2px;
      flex-shrink: 0;
    }

    .batch-link-btn {
      border: 1px solid transparent;
      background: rgba(128, 128, 128, 0.08);
      color: var(--vscode-foreground);
      font-size: 10.5px;
      font-family: inherit;
      padding: 2px 5px;
      border-radius: 4px;
      cursor: pointer;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .batch-link-btn:hover {
      background: var(--hover-bg);
      border-color: var(--border);
    }

    .batch-link-btn.is-filter {
      color: var(--accent);
      background: rgba(59, 130, 246, 0.08);
    }

    .batch-link-btn.is-filter:hover {
      background: rgba(59, 130, 246, 0.16);
      border-color: rgba(59, 130, 246, 0.35);
    }

    .batch-link-btn.is-exit {
      color: var(--vscode-foreground);
      background: rgba(128, 128, 128, 0.14);
      padding: 2px 7px;
      text-decoration: none;
    }

    .batch-link-btn.is-exit:hover {
      background: rgba(128, 128, 128, 0.24);
      text-decoration: none;
    }

    .batch-topbar-actions {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      margin-top: 4px;
    }

    .batch-act-btn {
      flex: 1 1 124px;
      min-width: 124px;
      min-height: 26px;
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid rgba(128, 128, 128, 0.24);
      background: rgba(128, 128, 128, 0.05);
      color: var(--vscode-foreground);
      opacity: 0.88;
      font-size: 11.5px;
      font-weight: 400;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
      transition: background 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
    }

    .batch-act-btn.is-full {
      flex: 1 0 100%;
      background: transparent;
      border-color: rgba(128, 128, 128, 0.2);
    }

    .batch-act-btn:hover:not(:disabled) {
      opacity: 1;
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    .batch-act-btn.is-primary {
      opacity: 1;
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
      font-weight: 500;
    }

    .batch-act-btn.is-primary:hover:not(:disabled) {
      opacity: 0.92;
      background: var(--accent);
    }

    .batch-act-btn:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }

    @media (max-width: 268px) {
      .batch-act-btn {
        flex: 1 0 100%;
        min-width: 0;
      }

      .batch-act-btn.is-primary {
        order: -1;
      }
    }

    .session-batch-cb {
      flex-shrink: 0;
      margin: 0 3px 0 1px;
      cursor: pointer;
      accent-color: var(--accent);
    }

    .shell.is-batch-mode .session-group:not(.is-topic) .session-head {
      cursor: pointer;
    }

    .shell.is-batch-mode .session-group:not(.is-topic).is-batch-selected {
      background: var(--session-batch-selected-bg);
      border-color: var(--accent);
    }

    .shell.is-batch-mode .session-group:not(.is-topic).is-batch-selected > .session-head {
      background: transparent;
      border-left: none;
      padding-left: 8px;
    }

    /* ===== Unified Seamless Sessions Flow (Centered List <-> Smooth Slide-Out Detail Drawer, ZERO skin-swap!) ===== */
    body.is-sessions-board {
      background: var(--bg);
    }
    html[data-theme="light"] body.is-wide-board {
      background: #f8f9fb;
    }
    html[data-theme="dark"] body.is-wide-board {
      background: #18191b;
    }
    html[data-theme="light"] body.is-inspect-board {
      background: #f5f6f8;
    }
    html[data-theme="dark"] body.is-inspect-board {
      background: #1d1e21;
    }

    body.is-sessions-board .header-area {
      padding: 16px 28px 0;
      border-bottom: none;
      background: transparent;
      transition: padding 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    body.is-sessions-board .header-area > * {
      max-width: 860px;
      margin-left: auto;
      margin-right: auto;
      width: 100%;
    }
    body.is-sessions-board .tree-scroll {
      padding: 10px 28px 28px;
      transition: padding 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    body.is-sessions-board .tree-scroll-inner {
      max-width: 860px;
      margin: 0 auto;
      width: 100%;
    }

    /* When detail drawer slides open: gracefully stack tabs + search row with ample breathing room */
    body.is-inspect-board .header-area {
      padding: 12px 16px 0;
    }
    body.is-inspect-board .header-area > *,
    body.is-inspect-board .tree-scroll-inner {
      max-width: none;
    }
    body.is-inspect-board .tree-scroll {
      padding: 8px 16px 24px;
    }
    body.is-inspect-board .board-filter-bar {
      flex-direction: column;
      align-items: stretch;
      gap: 9px;
      padding-bottom: 10px;
    }
    body.is-inspect-board .board-filter-tabs {
      border-bottom: 1px solid var(--border);
      padding-bottom: 1px;
    }
    body.is-inspect-board .board-filter-tab {
      margin-bottom: -2px;
      padding: 2px 0 7px;
    }
    body.is-inspect-board .board-filter-right {
      width: 100%;
      justify-content: space-between;
      gap: 6px;
    }
    body.is-inspect-board .board-inline-search-wrap {
      flex: 1 1 auto;
      width: auto;
      min-width: 120px;
    }
    body.is-inspect-board .session-group:not(.is-topic) .session-id-label {
      -webkit-line-clamp: 1;
    }
    @media (max-width: 360px) {
      body.is-inspect-board .board-util-btn .util-lbl {
        display: none;
      }
    }

    /* Triage Action Band: Smart Single-Line Strip (no multi-row wrapping clutter) */
    .triage-band {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 0 0 12px;
      margin-bottom: 2px;
      background: transparent;
      border: none;
    }
    .triage-band.is-smart-strip {
      flex-wrap: nowrap;
      padding: 8px 12px;
      margin-bottom: 10px;
      border-radius: 9px;
      background: rgba(37, 99, 235, 0.055);
      border: 1px solid rgba(37, 99, 235, 0.18);
      gap: 10px;
    }
    html[data-theme="dark"] .triage-band.is-smart-strip,
    body.vscode-dark .triage-band.is-smart-strip {
      background: rgba(55, 148, 255, 0.08);
      border-color: rgba(55, 148, 255, 0.22);
    }
    .triage-smart-left {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1;
      overflow: hidden;
    }
    .triage-smart-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--accent);
      flex-shrink: 0;
    }
    .triage-smart-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--vscode-foreground);
      white-space: nowrap;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .triage-smart-summary {
      font-size: 11.5px;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .triage-smart-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .triage-menu-wrap {
      position: relative;
      display: inline-flex;
    }
    .triage-breakdown-menu {
      position: absolute;
      top: calc(100% + 5px);
      right: 0;
      min-width: 218px;
      padding: 4px;
      border-radius: 8px;
      background: var(--vscode-menu-background, var(--surface));
      border: 1px solid var(--vscode-menu-border, var(--border));
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.2);
      z-index: 60;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .triage-breakdown-menu.hidden { display: none; }
    .triage-menu-item {
      width: 100%;
      padding: 6px 9px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--vscode-foreground);
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      text-align: left;
      white-space: nowrap;
      transition: background 0.12s;
    }
    .triage-menu-item:hover {
      background: var(--hover-bg);
    }
    .triage-menu-item-left {
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }
    body.is-inspect-board .triage-smart-summary {
      display: none;
    }
    @media (max-width: 960px) {
      .triage-smart-summary {
        display: none;
      }
    }

    /* Fixed-width calm ··· button on Session card (permanent slot, zero hover layout shift) */
    .session-more-btn {
      width: 24px;
      height: 24px;
      padding: 0;
      margin-left: 2px;
      border: 1px solid transparent;
      border-radius: 6px;
      background: transparent;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      cursor: pointer;
      opacity: 0.68;
      transition: opacity 0.12s ease, background-color 0.12s ease, color 0.12s ease;
    }
    html[data-theme="dark"] .session-more-btn,
    body.vscode-dark .session-more-btn {
      color: var(--vscode-foreground);
      opacity: 0.62;
    }
    .session-head:hover .session-more-btn,
    .session-more-btn:focus-visible {
      opacity: 1;
    }
    .session-more-btn:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    /* Things 3-style Calm Inline Action Bar inside Expanded Session Card */
    .session-expanded-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }
    .session-exp-act-btn {
      height: 26px;
      padding: 0 9px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--card-bg, transparent);
      color: var(--vscode-foreground);
      opacity: 0.84;
      font-size: 11.5px;
      font-weight: 500;
      font-family: inherit;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
    }
    .session-exp-act-btn.is-primary-exp {
      opacity: 0.96;
      font-weight: 550;
      color: var(--accent);
      border-color: rgba(55, 148, 255, 0.34);
      background: rgba(55, 148, 255, 0.06);
    }
    html[data-theme="dark"] .session-exp-act-btn,
    body.vscode-dark .session-exp-act-btn {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.12);
      opacity: 0.90;
    }
    .session-exp-act-btn:hover {
      background: var(--hover-bg);
      border-color: rgba(128, 128, 128, 0.36);
      color: var(--vscode-foreground);
      opacity: 1;
    }
    .session-exp-act-btn svg {
      flex-shrink: 0;
      opacity: 0.85;
    }
    .triage-band-left {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }
    .triage-band-right {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-left: auto;
    }
    .triage-cta-primary {
      height: 29px;
      padding: 0 12px;
      border-radius: 7px;
      border: 1px solid #1d4ed8;
      background: #2563eb;
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      transition: background 0.12s, border-color 0.12s;
    }
    .triage-cta-primary:hover {
      background: #1d4ed8;
    }
    html[data-theme="dark"] .triage-cta-primary,
    body.vscode-dark .triage-cta-primary {
      background: #2563eb;
      border-color: rgba(96, 165, 250, 0.45);
      color: #ffffff;
    }
    html[data-theme="dark"] .triage-cta-primary:hover,
    body.vscode-dark .triage-cta-primary:hover {
      background: #1d4ed8;
    }

    .triage-chip {
      height: 29px;
      padding: 0 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--session-card-bg);
      color: var(--vscode-foreground);
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      transition: border-color 0.12s, background 0.12s;
    }
    .triage-chip:hover {
      background: var(--hover-bg);
      border-color: var(--accent);
    }
    .triage-chip .triage-num {
      color: var(--accent);
      font-weight: 650;
    }
    .triage-chip.is-amber .triage-num {
      color: var(--amber);
    }
    .triage-chip.is-ready {
      background: rgba(16, 185, 129, 0.12);
      border-color: rgba(16, 185, 129, 0.35);
      color: #10b981;
    }
    .triage-chip.is-outlined {
      border-color: var(--border);
      background: var(--session-card-bg);
    }
    .triage-chip.is-outlined:hover {
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    /* Quiet Inbox Zero Strip */
    .triage-quiet-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 2px 2px 10px;
      color: var(--muted);
      font-size: 12px;
    }
    .triage-quiet-left {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }
    .triage-zero-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #22c55e;
      flex-shrink: 0;
    }

    /* Filter & Utility Bar (Underline tabs — distinct from topbar segmented control) */
    .board-filter-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .board-filter-tabs {
      display: inline-flex;
      align-items: center;
      gap: 16px;
      min-width: 0;
    }
    .board-filter-tab {
      position: relative;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 12.5px;
      font-weight: 500;
      font-family: inherit;
      padding: 3px 0 9px;
      margin-bottom: -9px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      transition: color 0.12s;
    }
    .board-filter-tab:hover {
      color: var(--vscode-foreground);
    }
    .board-filter-tab.active {
      color: var(--vscode-foreground);
      font-weight: 600;
    }
    .board-filter-tab.active::after {
      content: "";
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 2px;
      border-radius: 2px;
      background: var(--accent);
    }
    .board-filter-cnt {
      font-size: 11px;
      color: var(--muted);
      opacity: 0.8;
    }
    .board-filter-tab.active .board-filter-cnt {
      color: var(--accent);
      opacity: 1;
    }

    .board-filter-right {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .board-inline-search-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 216px;
    }
    .board-search-ico {
      position: absolute;
      left: 9px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--muted);
      opacity: 0.72;
      pointer-events: none;
      flex-shrink: 0;
    }
    .board-util-btn {
      height: 27px;
      padding: 0 9px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .board-util-btn:hover {
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }
    .board-util-btn.is-outlined {
      border-color: var(--border);
      background: var(--session-card-bg);
      color: var(--vscode-foreground);
    }
    .board-util-btn.is-outlined:hover {
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    html[data-theme="dark"] .session-toggle .chev,
    body.vscode-dark .session-toggle .chev {
      opacity: 0.84;
    }
    html[data-theme="dark"] .session-client-arch-pill,
    body.vscode-dark .session-client-arch-pill,
    html[data-theme="dark"] .session-unsectioned-pill,
    body.vscode-dark .session-unsectioned-pill {
      color: #a8b3c2;
      opacity: 0.88;
    }

    /* Unified Session Card Comfort (consistent across centered & drawer-open states; hover only gently tints card, zero layout shift) */
    body.is-sessions-board .session-group:not(.is-topic) {
      border-radius: 10px;
      margin-bottom: 8px;
      padding: 10px 14px;
      transition: background-color 140ms ease, border-color 140ms ease;
    }
    body.is-sessions-board .session-group:not(.is-topic):not(.is-collapsed) > .session-head {
      background: transparent;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
      margin-bottom: 4px;
      border-radius: 0;
    }
    body.is-inspect-board .session-group:not(.is-topic) {
      padding: 9px 11px;
    }
    body.is-sessions-board .session-group:not(.is-topic) .session-id-label {
      font-size: 13.5px;
    }
    body.is-sessions-board .session-group:not(.is-topic) .session-collapsed-preview {
      padding-top: 3px;
      font-size: 12px;
      cursor: pointer;
    }

    /* Empty State Card inside Wide / Filtered Session Board */
    .board-empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 10px;
      padding: 42px 20px;
      color: var(--muted);
      font-size: 12.5px;
    }
    .board-empty-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--vscode-foreground);
    }
    .board-empty-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 2px;
    }
    /* 草稿箱为空时左栏保持安静单行轻提示，完整空态引导由右侧主画布承担 */
    .drafts-empty-quiet {
      padding: 22px 12px;
      text-align: center;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.5;
    }

    /* Drafts Mode Sidebar: Borderless, Calm Neutral List (no warm orange dashed box) */
    .drafts-sidebar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 26px;
    }
    .drafts-sidebar-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    body.is-drafts-mode .session-group.is-topic {
      border: none;
      background: transparent;
      border-radius: 0;
      margin-bottom: 4px;
      overflow: visible;
    }
    body.is-drafts-mode .session-group.is-topic .session-head {
      background: transparent;
      border-bottom: none;
      padding: 2px 4px 5px;
      min-height: 24px;
    }
    body.is-drafts-mode .session-group.is-topic .session-count {
      display: none;
    }
    body.is-drafts-mode .session-group.is-topic .session-kind-badge.is-topic {
      background: transparent;
      border-color: transparent;
      color: var(--muted);
      font-weight: 500;
      padding: 0 2px;
    }
    body.is-drafts-mode .session-group.is-topic .session-kind-badge.is-topic.is-quota-full {
      color: var(--amber);
      background: rgba(217, 119, 6, 0.1);
      border-color: rgba(217, 119, 6, 0.28);
      padding: 0 5px;
    }
    body.is-drafts-mode .session-group.is-topic .step-row {
      border-radius: 7px;
      margin: 1px 0;
    }`;
