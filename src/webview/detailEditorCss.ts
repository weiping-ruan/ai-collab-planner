import { SHARED_CSS } from './sharedCss';

export const DETAIL_EDITOR_CSS = /* css */ `    ${SHARED_CSS}

    body {
      background: var(--surface);
      padding: 18px 22px 48px;
      overflow-y: auto;
      position: relative;
    }

    .doc-type-emblem {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: var(--hover-bg);
      border: 1px solid var(--border);
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .container {
      max-width: 760px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: max-width 0.15s ease;
    }

    /* Anchor Banner */
    .anchor-banner {
      border: 1px solid var(--border);
      border-left: 3px solid var(--accent);
      border-radius: var(--radius);
      padding: 7px 12px;
      background: var(--sidebar-bg);
    }

    .anchor-top {
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      font-size: 12px;
    }

    .anchor-text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
    }

    /* Document Breadcrumb & Nav */
    .doc-breadcrumb {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--muted);
      flex-wrap: wrap;
    }

    .crumb-left {
      display: flex;
      align-items: center;
      gap: 3px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .crumb-chip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 4px;
      border-radius: var(--radius-sm);
      background: transparent;
      border: 1px solid transparent;
      font-size: 11px;
      color: var(--muted);
      max-width: 240px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .crumb-chip svg {
      flex-shrink: 0;
    }

    .crumb-chip > span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .crumb-context-line,
    .crumb-sid-slot,
    .crumb-node-unit {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-wrap: nowrap;
      min-width: 0;
      max-width: 100%;
    }

    .crumb-node-unit .crumb-alias {
      flex: 0 1 auto;
      min-width: 0;
    }

    .crumb-node-unit .crumb-num-pill {
      flex-shrink: 0;
    }

    .crumb-chip.dialog-main { color: var(--muted); }
    .crumb-chip.dialog-new { color: var(--amber); opacity: 0.88; }
    .crumb-chip.dialog-topic { color: var(--muted); }

    .crumb-chip.is-clickable,
    .crumb-chip.is-copyable {
      cursor: pointer;
      font-family: inherit;
      transition: background 0.12s, color 0.12s;
    }

    .crumb-chip.is-clickable:hover,
    .crumb-chip.is-copyable:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    .crumb-chip.crumb-task {
      color: var(--muted);
      max-width: 185px;
    }

    .crumb-sep {
      color: var(--muted);
      opacity: 0.48;
      font-size: 11px;
      user-select: none;
    }

    .crumb-chip.crumb-ai {
      color: var(--muted);
      flex-shrink: 0;
    }

    .crumb-chip.crumb-sid-pill {
      padding: 1px 4px;
      font-family: var(--vscode-editor-font-family, monospace);
    }

    .crumb-num-pill {
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      color: var(--muted);
      cursor: pointer;
      font-size: 11px;
      padding: 1px 4px;
      font-family: var(--vscode-editor-font-family, monospace);
    }

    .crumb-num-pill:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    .crumb-sid-tag {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
      opacity: 0.85;
    }

    .crumb-sid-unbound-tag {
      display: inline-flex;
      align-items: center;
      padding: 1px 4px;
      font-size: 10.5px;
      color: var(--amber);
      opacity: 0.8;
      white-space: nowrap;
      user-select: none;
    }

    .crumb-archived-tag {
      display: inline-flex;
      align-items: center;
      padding: 1px 4px;
      font-size: 10.5px;
      color: var(--muted);
      opacity: 0.8;
      white-space: nowrap;
    }

    .doc-tools-toggle-btn {
      border: 1px solid var(--border) !important;
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 5px;
    }
    .doc-tools-toggle-btn:hover {
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .tb-btn.is-advice-entry:not(.active) {
      border-color: var(--border);
      background: transparent;
      color: var(--vscode-foreground);
    }
    .tb-btn.is-advice-entry.active {
      border-color: rgba(128, 128, 128, 0.34);
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      font-weight: 600;
    }

    .tb-btn.is-advice-entry:not(.active):hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.13);
    }

    .crumb-right {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .crumb-btn {
      background: transparent;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 2px 8px;
      font-size: 11px;
      cursor: pointer;
      color: var(--muted);
    }

    .crumb-btn:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      border-color: var(--accent);
    }

    .crumb-btn.active {
      background: rgba(59, 130, 246, 0.14);
      border-color: var(--accent);
      color: var(--vscode-foreground);
      font-weight: 600;
    }

    .step-header {
      display: flex;
      align-items: center;
      gap: 6px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border);
    }

    .step-num {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
      background: rgba(59, 130, 246, 0.12);
      padding: 2px 7px;
      border-radius: var(--radius-sm);
      flex-shrink: 0;
    }

    .title-input {
      flex: 1;
      min-width: 0;
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      padding: 3px 6px;
      font-size: 13.5px;
      font-weight: 600;
    }

    .title-input::placeholder {
      font-weight: 400;
      font-size: 12px;
      color: var(--muted);
      opacity: 0.78;
    }

    .title-input:hover, .title-input:focus {
      background: var(--input-bg);
      border-color: var(--input-border);
      outline: none;
    }

    /* Quick One-Click Status Check Pills */
    /* Context & Timing Strip */
    .pill-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }

    .compact-select {
      background: var(--hover-bg);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11.5px;
      cursor: pointer;
      max-width: 240px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .compact-toggle {
      border: 1px solid transparent;
      border-radius: 999px;
      padding: 4px 11px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }

    .compact-toggle.inherit { background: var(--green-bg); color: var(--green); }
    .compact-toggle.new { background: var(--amber-bg); color: var(--amber); }

    .sid-box {
      display: inline-flex;
      align-items: center;
      background: var(--input-bg);
      border: 1px solid var(--input-border);
      border-radius: 999px;
      padding: 2px 8px;
      gap: 4px;
      flex-shrink: 0;
    }

    .sid-box input {
      width: 112px;
      border: none;
      background: transparent;
      font-size: 12px;
      font-family: var(--vscode-editor-font-family, monospace);
      outline: none;
    }

    .dep-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      font-size: 12px;
    }

    .dep-banner.blocked {
      background: var(--amber-bg);
      border-color: rgba(245, 158, 11, 0.35);
      color: var(--vscode-foreground);
    }

    .dep-banner.ready {
      background: var(--green-bg);
      border-color: rgba(34, 197, 94, 0.35);
      color: var(--vscode-foreground);
    }

    .dep-banner.missing {
      background: var(--hover-bg);
      color: var(--muted);
    }

    .dep-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    /* Document Markdown Writing Surface (clean frameless-feel canvas) */
    .doc-editor {
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--input-bg);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .doc-editor:focus-within {
      border-color: rgba(59, 130, 246, 0.45);
    }

    .doc-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px 10px;
      background: var(--input-bg);
      border-bottom: 1px solid var(--border);
    }

    .doc-tools, .doc-controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 2px;
    }

    .tb-btn {
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      padding: 3px 7px;
      font-size: 11.5px;
      color: var(--vscode-foreground);
      cursor: pointer;
      font-weight: 500;
      line-height: 1.3;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .tb-btn:hover {
      background: var(--hover-bg);
      border-color: var(--border);
    }

    .tb-btn.accent {
      background: rgba(59, 130, 246, 0.12);
      border-color: rgba(59, 130, 246, 0.3);
      color: var(--vscode-foreground);
    }

    .tb-btn.accent:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.22);
    }

    .tb-btn.primary-cta {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
      font-weight: 600;
      box-shadow: 0 1px 4px rgba(59, 130, 246, 0.3);
    }

    .tb-btn.primary-cta:hover {
      background: var(--accent-hover, #2563eb);
      border-color: var(--accent-hover, #2563eb);
      color: #ffffff;
    }

    .tb-btn.active {
      background: rgba(59, 130, 246, 0.10);
      border-color: rgba(59, 130, 246, 0.32);
      color: var(--accent);
    }

    .tb-sep {
      width: 1px;
      height: 14px;
      background: var(--border);
      margin: 0 2px;
    }

    .doc-top-quiet {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 8px;
      font-size: 11.5px;
      color: var(--muted);
      min-height: 28px;
      flex-wrap: nowrap;
    }
    .doc-top-quiet .crumb-left {
      flex: 1;
      min-width: 0;
      justify-content: flex-start;
    }
    .doc-top-quiet .crumb-num-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    @media (max-width: 680px) {
      body {
        padding: 12px 16px 36px;
      }
      .doc-top-quiet {
        display: grid;
        grid-template-columns: 24px minmax(0, 1fr);
        column-gap: 8px;
        row-gap: 6px;
        align-items: start;
      }
      .doc-top-quiet .doc-type-emblem {
        margin-top: 1px;
      }
      .doc-top-quiet .crumb-left {
        flex-direction: column;
        align-items: flex-start;
        gap: 3px;
        width: 100%;
      }
      .doc-top-quiet .crumb-node-sep {
        display: none;
      }
      .doc-top-quiet .crumb-chip {
        max-width: 100%;
      }
      .doc-top-quiet .crumb-alias {
        max-width: 100%;
      }
      .doc-top-quiet .crumb-right {
        grid-column: 1 / -1;
        width: 100%;
        justify-content: flex-end;
        padding-top: 2px;
      }
    }

    .crumb-alias {
      max-width: 280px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--vscode-foreground);
      font-weight: 600;
      opacity: 0.95;
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      padding: 1px 5px;
      font-size: 12.5px;
      font-family: inherit;
    }

    .crumb-copy-id-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
    }
    .crumb-copy-id-btn:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      border-color: var(--border);
    }

    .crumb-alias.is-copyable {
      cursor: pointer;
    }

    .crumb-alias.is-copyable:hover {
      opacity: 1;
      background: var(--hover-bg);
      border-color: var(--border);
    }

    .doc-stats {
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      padding: 0 4px;
      white-space: nowrap;
    }

    .action-pill {
      background: var(--hover-bg);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 3px 8px;
      font-size: 11.5px;
      cursor: pointer;
      color: var(--vscode-foreground);
    }

    .action-pill:hover {
      border-color: var(--accent);
    }

    .action-pill.primary {
      background: rgba(59, 130, 246, 0.14);
      border-color: rgba(59, 130, 246, 0.45);
      font-weight: 600;
    }

    .doc-surface {
      display: block;
      width: 100%;
    }

    /* Live Syntax & Indent-Guide Backdrop Stage (pixel-locked metrics, NO font-size bloat) */
    .doc-stage {
      position: relative;
      width: 100%;
      min-width: 0;
    }

    .doc-backdrop,
    .doc-textarea {
      width: 100%;
      margin: 0;
      padding: 16px 18px;
      border: none;
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, sans-serif);
      font-size: 13.5px;
      line-height: 1.65;
      letter-spacing: normal;
      word-spacing: normal;
      text-indent: 0;
      font-kerning: normal;
      font-variant-ligatures: none;
      tab-size: 2;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      word-break: normal;
      min-height: 270px;
    }

    .doc-stage-waiting .doc-backdrop,
    .doc-stage-waiting .doc-textarea {
      min-height: 136px;
    }

    .doc-backdrop {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 1;
      color: var(--input-fg);
      user-select: none;
    }

    .doc-textarea {
      position: relative;
      z-index: 2;
      display: block;
      background: transparent;
      color: transparent;
      -webkit-text-fill-color: transparent;
      caret-color: var(--vscode-editorCursor-foreground, var(--vscode-foreground, #e5e7eb));
      resize: none;
      outline: none;
      overflow-y: hidden;
    }

    .doc-textarea::placeholder {
      color: var(--muted);
      -webkit-text-fill-color: var(--muted);
      opacity: 0.72;
    }

    .doc-textarea::selection {
      background: rgba(59, 130, 246, 0.30);
      color: transparent;
      -webkit-text-fill-color: transparent;
    }

    /* Live Syntax Line & Inline Highlight Tokens (strictly zero layout shift) */
    .hl-line {
      min-height: 1.65em;
    }

    .hl-dim { opacity: 0.42; }

    .hl-h { border-radius: 2px; }
    .hl-h1 {
      background: linear-gradient(90deg, rgba(59, 130, 246, 0.15), rgba(59, 130, 246, 0.02) 85%, transparent);
      box-shadow: inset 3px 0 0 rgba(59, 130, 246, 0.85);
      color: var(--vscode-foreground);
      text-shadow: 0.35px 0 0 currentColor;
    }
    .hl-h2 {
      background: linear-gradient(90deg, rgba(16, 185, 129, 0.12), rgba(16, 185, 129, 0.015) 85%, transparent);
      box-shadow: inset 3px 0 0 rgba(16, 185, 129, 0.80);
      text-shadow: 0.25px 0 0 currentColor;
    }
    .hl-h3 {
      background: linear-gradient(90deg, rgba(168, 85, 247, 0.11), transparent 80%);
      box-shadow: inset 3px 0 0 rgba(168, 85, 247, 0.72);
    }

    .hl-ig {
      display: inline;
      box-shadow: inset 1.5px 0 0 rgba(128, 128, 128, 0.28);
    }
    .hl-ig-0 { box-shadow: inset 1.5px 0 0 rgba(59, 130, 246, 0.44); }
    .hl-ig-1 { box-shadow: inset 1.5px 0 0 rgba(16, 185, 129, 0.44); }
    .hl-ig-2 { box-shadow: inset 1.5px 0 0 rgba(217, 119, 6, 0.44); }
    .hl-ig-3 { box-shadow: inset 1.5px 0 0 rgba(168, 85, 247, 0.44); }

    .hl-bullet { text-shadow: 0.2px 0 0 currentColor; }
    .hl-b-0 { color: var(--muted); }
    .hl-b-1 { color: var(--green); }
    .hl-b-2 { color: var(--amber); }
    .hl-b-3 { color: var(--purple); }

    .hl-check-todo { color: var(--amber); text-shadow: 0.25px 0 0 currentColor; }
    .hl-check-done { color: var(--green); }
    .hl-done { opacity: 0.52; text-decoration: line-through; }

    .hl-quote {
      background: rgba(128, 128, 128, 0.06);
      box-shadow: inset 2.5px 0 0 rgba(16, 185, 129, 0.6);
      color: var(--muted);
    }
    .hl-quote-mark { color: var(--green); opacity: 0.8; }
    .hl-fence {
      background: rgba(128, 128, 128, 0.10);
      color: var(--vscode-textPreformat-foreground, inherit);
    }
    .hl-hr { opacity: 0.4; box-shadow: inset 0 -1px 0 var(--border); }
    .hl-code {
      background: rgba(128, 128, 128, 0.16);
      border-radius: 2px;
      color: var(--vscode-textPreformat-foreground, var(--accent));
    }
    .hl-bold {
      text-shadow: 0.4px 0 0 currentColor;
      color: var(--vscode-foreground);
    }
    .hl-emoji {
      background: rgba(217, 119, 6, 0.14);
      border-radius: 2px;
    }

    /* Inline Node Hyperlink inside Live Editor Backdrop & Sent Card (zero layout shift!) */
    .hl-node-ref {
      color: var(--accent);
      background: rgba(59, 130, 246, 0.14);
      border-radius: 3px;
      text-decoration: underline;
      text-decoration-color: rgba(59, 130, 246, 0.55);
      text-underline-offset: 2px;
      box-shadow: inset 0 0 0 1px rgba(59, 130, 246, 0.25);
      cursor: pointer;
    }

    .turn-archive-body .hl-node-ref:hover {
      background: rgba(59, 130, 246, 0.24);
      box-shadow: inset 0 0 0 1px var(--accent);
    }

    .hl-node-ref.is-missing {
      color: var(--muted);
      background: rgba(128, 128, 128, 0.12);
      box-shadow: inset 0 0 0 1px var(--border);
      text-decoration: line-through;
    }

    .inline-ref-popover {
      position: fixed;
      z-index: 6000;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 7px;
      border-radius: 7px;
      border: 1px solid rgba(59, 130, 246, 0.42);
      background: var(--surface);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24);
      font-size: 11px;
      color: var(--vscode-foreground);
      max-width: min(360px, 92vw);
    }

    .inline-ref-pop-title {
      max-width: 170px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
      font-weight: 500;
    }

    .inline-ref-pop-btn {
      border: 1px solid var(--border);
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      border-radius: 4px;
      padding: 2px 6px;
      font-size: 11px;
      cursor: pointer;
      white-space: nowrap;
    }

    .inline-ref-pop-btn:hover {
      border-color: var(--accent);
      background: var(--selected-bg);
    }

    .inline-ref-pop-btn.primary {
      border-color: rgba(59, 130, 246, 0.45);
      background: rgba(59, 130, 246, 0.14);
      color: var(--accent);
      font-weight: 600;
    }

    .inline-ref-pop-btn.danger:hover {
      border-color: var(--red);
      color: var(--red);
      background: var(--red-bg);
    }

    /* Collapsible Priority-2 Organization & Secondary Drawers (Below Writing Canvas) */
    .drawer-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      padding: 4px 0;
    }

    .drawer-tabs {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
    }

    .drawer-tab {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid var(--border);
      background: var(--sidebar-bg);
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11.5px;
      color: var(--muted);
      cursor: pointer;
    }

    .drawer-tab:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      border-color: var(--accent);
    }

    .drawer-tab.active {
      background: rgba(59, 130, 246, 0.12);
      border-color: var(--accent);
      color: var(--vscode-foreground);
      font-weight: 600;
    }

    .drawer-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent);
      display: inline-block;
    }

    .drawer-panel {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 10px 12px;
      background: var(--sidebar-bg);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .drawer-right-group {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 4px;
    }

    .tag-summary-chips {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
    }

    .tag-summary-chip,
    .tag-opt-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      border: 1px solid var(--border);
      background: transparent;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 10.5px;
      line-height: 1.35;
      color: var(--muted);
      cursor: pointer;
      font-family: inherit;
      white-space: nowrap;
      transition: border-color 0.12s, background 0.12s, color 0.12s, filter 0.12s;
    }

    .tag-opt-btn:hover,
    .tag-summary-chip:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      border-color: var(--accent);
    }

    .tag-how-impl,
    .tag-opt-btn.active.tag-how-impl {
      color: #a855f7;
      background: rgba(168, 85, 247, 0.12);
      border-color: rgba(168, 85, 247, 0.36);
      font-weight: 600;
    }

    .tag-context-yes,
    .tag-opt-btn.active.tag-context-yes {
      color: var(--green);
      background: var(--green-bg);
      border-color: rgba(46, 160, 67, 0.42);
      font-weight: 600;
    }

    .tag-context-no,
    .tag-opt-btn.active.tag-context-no {
      color: #64748b;
      background: rgba(100, 116, 139, 0.12);
      border-color: rgba(100, 116, 139, 0.38);
      font-weight: 600;
    }

    .tag-worktree,
    .tag-opt-btn.active.tag-worktree {
      color: #059669;
      background: rgba(5, 150, 105, 0.12);
      border-color: rgba(5, 150, 105, 0.4);
      font-weight: 600;
    }

    .tag-high-yield,
    .tag-opt-btn.active.tag-high-yield {
      color: var(--amber);
      background: var(--amber-bg);
      border-color: rgba(217, 119, 6, 0.48);
      font-weight: 600;
    }

    .tag-free {
      color: var(--vscode-foreground);
      background: var(--hover-bg);
      border-color: var(--border);
    }

    .meta-inline-sep {
      display: inline-block;
      width: 1px;
      height: 14px;
      background: var(--border);
      margin: 0 2px;
    }

    .free-tag-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 6px 1px 8px;
      border-radius: 999px;
      background: var(--hover-bg);
      border: 1px solid var(--border);
      font-size: 11px;
      color: var(--vscode-foreground);
    }

    .free-tag-del {
      border: none;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      padding: 0 2px;
      font-size: 12px;
      line-height: 1;
    }

    .free-tag-del:hover {
      color: var(--red);
    }

    .free-tag-input {
      width: 148px;
      font-size: 11px;
    }

    .free-tag-suggestions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      width: 100%;
    }

    .meta-sub-hint {
      font-size: 10.5px;
      color: var(--muted);
    }

    .meta-toggle-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: transparent;
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11px;
      color: var(--muted);
      cursor: pointer;
      font-family: inherit;
      transition: border-color 0.12s, background 0.12s, color 0.12s;
    }

    .meta-toggle-btn:hover,
    .meta-toggle-btn.active {
      background: var(--hover-bg);
      border-color: var(--accent);
      color: var(--vscode-foreground);
    }

    .meta-toggle-btn.has-meta {
      border-color: rgba(59, 130, 246, 0.35);
      background: rgba(59, 130, 246, 0.07);
      color: var(--vscode-foreground);
    }

    .meta-summary-count {
      font-size: 10.5px;
      color: var(--muted);
    }

    .doc-meta-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--sidebar-bg);
      font-size: 11.5px;
    }

    .meta-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-bottom: 8px;
      border-bottom: 1px dashed var(--border);
    }

    .meta-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .meta-section-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--vscode-foreground);
      letter-spacing: 0.2px;
    }

    .meta-schema-config-btn {
      background: transparent;
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 10.5px;
      color: var(--muted);
      cursor: pointer;
      font-family: inherit;
      transition: border-color 0.12s, color 0.12s, background 0.12s;
    }

    .meta-schema-config-btn:hover {
      border-color: var(--accent);
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .tag-opt-btn.active.tag-schema-active,
    .tag-summary-chip.tag-schema-active {
      background: rgba(59, 130, 246, 0.14);
      border-color: rgba(59, 130, 246, 0.5);
      color: var(--vscode-foreground);
    }

    .tag-schema-modal {
      width: min(640px, 94vw);
      max-height: 85vh;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .tag-schema-scroll {
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-right: 4px;
    }

    .tag-schema-cat-box {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 10px;
      background: var(--sidebar-bg);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tag-schema-cat-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .tag-schema-cat-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--vscode-foreground);
    }

    .tag-schema-locked-row {
      font-size: 11px;
      color: var(--muted);
      padding: 6px 8px;
      border-radius: var(--radius-sm);
      border: 1px dashed var(--border);
      background: var(--hover-bg);
    }

    .tag-schema-key-card {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 8px;
      background: var(--vscode-editor-background);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .tag-schema-key-head {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .tag-schema-opt-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding-left: 10px;
      border-left: 2px solid var(--border);
    }

    .tag-schema-opt-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .meta-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      flex-wrap: wrap;
    }

    .meta-row-label {
      width: 96px;
      flex-shrink: 0;
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      padding-top: 4px;
    }

    .meta-row-body {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      flex: 1;
      min-width: 0;
    }

    .meta-kv-input {
      background: var(--input-bg);
      color: var(--vscode-foreground);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 3px 7px;
      font-size: 11px;
      outline: none;
      font-family: inherit;
    }

    .meta-kv-input:focus {
      border-color: var(--accent);
    }

    .meta-kv-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }

    .meta-kv-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .meta-kv-key {
      width: 106px;
      font-weight: 600;
    }

    .meta-kv-val {
      flex: 1;
      min-width: 150px;
    }

    .meta-add-btn {
      background: transparent;
      border: 1px dashed var(--border);
      border-radius: var(--radius-sm);
      padding: 3px 8px;
      font-size: 11px;
      color: var(--muted);
      cursor: pointer;
      font-family: inherit;
      align-self: flex-start;
    }

    .meta-add-btn:hover {
      border-color: var(--accent);
      color: var(--vscode-foreground);
      background: var(--hover-bg);
    }

    .quick-presets {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
    }

    .preset-chip {
      border: 1px dashed var(--border);
      background: transparent;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 11px;
      color: var(--muted);
      cursor: pointer;
    }

    .preset-chip:hover {
      border-style: solid;
      border-color: var(--accent);
      color: var(--vscode-foreground);
    }

    .plan-deck-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-bottom: 8px;
      border-bottom: 1px dashed var(--border);
    }

    .plan-deck-section:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }

    .plan-deck-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .drawer-panel .title-input {
      background: var(--input-bg);
      border-color: var(--input-border);
      font-size: 12.5px;
      padding: 4px 8px;
    }

    .drawer-tab-warn {
      font-size: 10.5px;
      color: var(--amber);
      font-weight: 600;
    }

    .plan-context-note {
      font-size: 11px;
      line-height: 1.5;
      color: var(--muted);
      background: var(--hover-bg);
      border-left: 2px solid var(--border);
      border-radius: 3px;
      padding: 5px 8px;
    }

    .plan-context-note b {
      color: var(--vscode-foreground);
      font-weight: 600;
    }

    .doc-kbd-hint {
      padding: 4px 12px;
      font-size: 10.5px;
      color: var(--muted);
      border-top: 1px solid var(--border);
      background: var(--sidebar-bg);
      display: flex;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    /* Section Header & Checklist */
    .section-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .section-label {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--muted);
      letter-spacing: 0.02em;
    }

    .btn-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    .soft-btn {
      background: var(--hover-bg);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 5px 10px;
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .soft-btn:hover { border-color: var(--accent); }

    /* 方案 2：上方「本轮已发需求指令」可折叠锁定卡 + 下方「⏳ 等待 AI 期补充内容与说明」写区 */
    .sent-card {
      border: 1px solid var(--border);
      border-left: 3px solid var(--muted);
      border-radius: var(--radius);
      background: var(--sidebar-bg);
      overflow: hidden;
    }

    .sent-card.is-editing {
      border-left-color: var(--amber);
      background: var(--input-bg);
    }

    .sent-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      column-gap: 8px;
      row-gap: 5px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border);
      background: rgba(128, 128, 128, 0.05);
      flex-wrap: wrap;
    }

    .sent-card.is-collapsed .sent-card-head {
      border-bottom: none;
    }

    .sent-card-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 1 0 auto;
      max-width: 100%;
      overflow: hidden;
      background: transparent;
      border: none;
      padding: 2px 4px;
      color: var(--vscode-foreground);
      cursor: pointer;
      text-align: left;
      font-size: 12px;
    }

    .sent-card.is-collapsed .sent-card-toggle {
      flex: 1 1 180px;
      min-width: 150px;
    }

    .sent-card-title {
      font-weight: 700;
      color: var(--muted);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .sent-card-preview {
      flex: 1;
      min-width: 0;
      color: var(--muted);
      font-size: 11.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      opacity: 0.85;
    }

    .sent-card-stats {
      color: var(--muted);
      font-size: 10.5px;
      white-space: nowrap;
    }

    .sent-card-actions {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 4px;
      max-width: 100%;
      flex: 0 1 auto;
      min-width: 0;
      margin-left: auto;
    }

    .sent-card-body {
      padding: 12px 16px;
      max-height: 260px;
      overflow-y: auto;
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, sans-serif);
      font-size: 13.5px;
      line-height: 1.65;
      color: var(--input-fg);
      opacity: 0.82;
      user-select: text;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      word-break: normal;
    }

    .sent-edit-stage {
      padding: 8px 10px 10px;
      background: var(--input-bg);
    }

    .sent-edit-textarea {
      width: 100%;
      min-height: 180px;
      resize: vertical;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--input-bg);
      color: var(--input-fg);
      padding: 12px 14px;
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, sans-serif);
      font-size: 13.5px;
      line-height: 1.65;
      outline: none;
      overflow-y: hidden;
    }

    .sent-edit-textarea:focus {
      border-color: var(--amber);
    }

    /* Calm Secondary Note Card (replaces old alarming amber waiting-pane) */
    .doc-editor.waiting-pane,
    .doc-editor.node-note-card {
      border-color: var(--border);
      background: var(--sidebar-bg);
    }

    /* Clean Read-Only Session Turn Archive & Note Drawer (对话模式单轮回溯抽屉 · 去盒化极简排布) */
    body.is-session-turn {
      padding: 14px 20px 36px;
    }
    .session-turn-shell {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .session-turn-head {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .session-turn-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .session-turn-num {
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
      letter-spacing: 0.01em;
    }
    .session-turn-title {
      font-size: 15px;
      font-weight: 600;
      line-height: 1.44;
      color: var(--vscode-foreground);
      min-width: 0;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      word-break: break-word;
    }
    .session-turn-nav {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .session-turn-nav .crumb-btn:disabled {
      opacity: 0.35;
      cursor: default;
      pointer-events: none;
    }
    .turn-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .turn-sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 26px;
    }
    .turn-archive-meta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .turn-sec-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--muted);
      white-space: nowrap;
    }
    .turn-sec-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--vscode-foreground);
      padding: 3px 9px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1.3;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      font-family: inherit;
      transition: background-color 0.12s ease, border-color 0.12s ease;
    }
    .turn-sec-btn:hover {
      border-color: rgba(128, 128, 128, 0.48);
      background: var(--hover-bg);
    }
    .turn-archive-body {
      padding: 13px 15px;
      max-height: 360px;
      opacity: 1;
      color: var(--vscode-foreground);
      font-size: 13.5px;
      line-height: 1.68;
      background: var(--hover-bg);
      border-radius: 9px;
      border: none;
    }
    .turn-note-surface {
      border: 1px solid var(--border);
      border-radius: 9px;
      background: var(--input-bg);
      overflow: hidden;
      transition: border-color 0.14s ease, box-shadow 0.14s ease;
    }
    .turn-note-surface:focus-within {
      border-color: rgba(59, 130, 246, 0.52);
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.08);
    }
    .turn-note-surface .doc-stage-waiting .doc-backdrop,
    .turn-note-surface .doc-stage-waiting .doc-textarea {
      padding: 12px 14px;
      min-height: 120px;
    }

    .doc-editor.waiting-pane:focus-within,
    .doc-editor.node-note-card:focus-within {
      border-color: rgba(59, 130, 246, 0.42);
      background: var(--input-bg);
    }

    .box-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border);
      background: transparent;
      flex-wrap: nowrap;
    }
    .box-card-actions {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: nowrap;
      gap: 4px;
      flex-shrink: 0;
      margin-left: auto;
    }
    @media (max-width: 680px) {
      .box-card-head,
      .box-card-actions {
        flex-wrap: wrap;
      }
    }
    @media (max-width: 860px) {
      body.has-advice-split .box-card-head,
      body.has-advice-split .box-card-actions {
        flex-wrap: wrap;
      }
    }

    .draft-tag,
    .waiting-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      font-weight: 600;
      padding: 0 2px;
      color: var(--vscode-foreground);
      white-space: nowrap;
    }

    .waiting-tag {
      color: var(--vscode-foreground);
      background: transparent;
    }

    .legacy-draft-note-wrap {
      display: flex;
      flex-direction: column;
    }
    .legacy-draft-note-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      align-self: flex-start;
      padding: 4px 8px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      transition: background-color 0.12s ease, color 0.12s ease;
    }
    .legacy-draft-note-toggle:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }
    .legacy-draft-note-chev {
      font-size: 11px;
      line-height: 1;
    }
    .tb-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .sent-card-title {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    /* 附件条与终端友好路径支持 */
    .doc-editor.is-drag-over {
      border-color: var(--accent) !important;
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.22);
      background: rgba(59, 130, 246, 0.03);
    }

    .sent-edit-tools {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 2px 6px;
      flex-wrap: wrap;
    }

    .sent-att-count-badge {
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 999px;
      font-weight: 600;
      background: rgba(13, 148, 136, 0.14);
      color: #0f766e;
      white-space: nowrap;
    }

    .sent-att-count-badge.is-note {
      background: rgba(128, 128, 128, 0.12);
      color: var(--muted);
      font-weight: 500;
    }

    .attach-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-top: 1px solid var(--border);
      background: rgba(128, 128, 128, 0.03);
    }

    .att-strip-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--muted);
      margin-right: 2px;
      white-space: nowrap;
    }

    .att-strip-label.is-note {
      font-weight: 500;
    }

    .attach-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 5px;
      border: 1px solid var(--border);
      border-radius: 5px;
      background: var(--surface);
      max-width: 240px;
      height: 22px;
      transition: border-color 0.12s;
    }

    .attach-chip:hover {
      border-color: var(--accent);
    }

    .attach-thumb {
      width: 16px;
      height: 16px;
      border-radius: 3px;
      object-fit: cover;
      border: 1px solid var(--border);
      background: var(--hover-bg);
      cursor: pointer;
      flex-shrink: 0;
    }

    .attach-icon {
      width: 16px;
      height: 16px;
      border-radius: 3px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      background: var(--hover-bg);
      border: none;
      padding: 0;
      cursor: pointer;
      flex-shrink: 0;
    }

    .attach-name {
      font-size: 11px;
      font-weight: 500;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 145px;
      cursor: pointer;
      min-width: 0;
    }

    .attach-name:hover {
      color: var(--accent);
      text-decoration: underline;
    }

    .attach-acts {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      flex-shrink: 0;
    }

    .att-mini-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      padding: 1px 3px;
      border-radius: 3px;
      cursor: pointer;
      line-height: 1;
    }

    .att-mini-btn:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    .att-mini-btn.danger:hover {
      color: var(--red);
      background: var(--red-bg);
    }

    .ref-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      padding: 5px 10px;
      border-top: 1px solid var(--border);
      background: rgba(59, 130, 246, 0.03);
    }

    .ref-strip-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--muted);
      margin-right: 2px;
      white-space: nowrap;
    }

    .ref-chip {
      display: inline-flex;
      align-items: center;
      border: 1px solid rgba(59, 130, 246, 0.3);
      border-radius: 999px;
      background: rgba(59, 130, 246, 0.08);
      height: 22px;
      overflow: hidden;
      transition: border-color 0.12s ease, background 0.12s ease;
    }

    .ref-chip:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.14);
    }

    .ref-chip.is-missing {
      border-color: var(--border);
      border-style: dashed;
      background: var(--hover-bg);
      opacity: 0.72;
    }

    .ref-chip-link {
      border: none;
      background: transparent;
      color: var(--accent);
      font-size: 11px;
      font-weight: 600;
      padding: 0 6px 0 7px;
      height: 100%;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      cursor: pointer;
      white-space: nowrap;
    }

    .ref-chip-link:hover .ref-chip-text {
      text-decoration: underline;
    }

    .ref-chip-link:disabled {
      color: var(--muted);
      cursor: default;
    }

    .ref-chip-icon {
      font-size: 10px;
      line-height: 1;
    }

    .ref-chip-text {
      max-width: 112px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ref-chip-split,
    .ref-chip-del {
      border: none;
      border-left: 1px solid rgba(59, 130, 246, 0.22);
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      padding: 0 5px;
      height: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      line-height: 1;
    }

    .ref-chip-split:hover {
      background: rgba(59, 130, 246, 0.18);
      color: var(--accent);
    }

    .ref-chip-del:hover {
      background: var(--red-bg);
      color: var(--red);
    }

    .ref-add-chip-btn {
      font-size: 10.5px;
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px dashed var(--border);
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }

    .ref-add-chip-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
      background: rgba(59, 130, 246, 0.08);
    }

    .ref-picker-modal {
      width: min(480px, 94vw);
      max-height: 76vh;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      border-radius: var(--radius);
      border: 1px solid var(--border);
      background: var(--surface);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24);
    }

    .ref-picker-list {
      overflow-y: auto;
      max-height: 46vh;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .ref-picker-item {
      width: 100%;
      text-align: left;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--sidebar-bg);
      color: var(--vscode-foreground);
      padding: 6px 9px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }

    .ref-picker-item:hover {
      border-color: var(--accent);
      background: var(--selected-bg);
    }

    .ref-picker-item-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }

    .ref-picker-item-meta {
      font-size: 10.5px;
      color: var(--muted);
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* 指令智能建议面板（宽屏自动左右双栏对照，窄屏自动上下回退） */
    .doc-workspace {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    .doc-workspace-main {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    @media (min-width: 740px) {
      body.has-advice-split {
        height: 100vh;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        padding: 0;
      }
      body.has-advice-split .container {
        width: 100%;
        max-width: none;
        flex: 1;
        min-height: 0;
        gap: 0;
        overflow: hidden;
      }
      body.has-advice-split .doc-top-quiet {
        min-height: 40px;
        padding: 6px 20px;
        border-bottom: 1px solid var(--border);
      }
      .doc-workspace.is-split-advice {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr) clamp(305px, 34%, 375px);
        gap: 0;
        align-items: stretch;
      }
      .doc-workspace.is-split-advice > .doc-workspace-main,
      .doc-workspace.is-split-advice > .doc-advice-panel {
        min-width: 0;
        min-height: 0;
        overflow-y: auto;
      }
      .doc-workspace.is-split-advice > .doc-workspace-main {
        padding: 14px 20px 20px;
      }
      .doc-workspace.is-split-advice > .doc-workspace-main > .doc-editor,
      .doc-workspace.is-split-advice > .doc-workspace-main > .legacy-draft-note-wrap {
        width: 100%;
        max-width: 720px;
        margin: 0 auto;
      }
      .doc-workspace.is-split-advice > .doc-advice-panel {
        padding: 14px 16px 20px;
        border-top: none;
        border-left: 1px solid var(--border);
      }
    }
    .doc-advice-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px 2px 16px;
      border: none;
      border-top: 1px solid var(--border);
      border-radius: 0;
      background: transparent;
      font-size: 12px;
    }
    .advice-head {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      width: 100%;
    }
    .advice-head-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      flex-wrap: nowrap;
    }
    .advice-head-tool-row {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
    }
    .advice-head-tool-row .advice-select.is-pill {
      width: 100%;
      max-width: none;
      height: 30px;
      padding: 0 28px 0 10px;
      border-radius: 7px;
      -webkit-appearance: none;
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16' fill='none' stroke='%238b949e' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 6.2L8 9.8l3.5-3.6'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 10px center;
      background-size: 12px 12px;
    }
    .advice-manage-btn {
      border: 1px solid var(--border) !important;
      background: var(--bg, var(--card-bg, transparent)) !important;
      color: var(--vscode-foreground) !important;
      opacity: 0.86;
      padding: 3px 8px !important;
      border-radius: 6px !important;
      font-size: 11.5px !important;
    }
    .advice-manage-btn:hover {
      opacity: 1;
      background: var(--hover-bg) !important;
      border-color: rgba(128, 128, 128, 0.4) !important;
    }
    .advice-filter-row {
      position: relative;
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .advice-filter-ico {
      position: absolute;
      left: 8px;
      color: var(--muted);
      pointer-events: none;
      opacity: 0.72;
    }
    .advice-filter-row .advice-filter-inp {
      padding-left: 26px;
    }
    .advice-quote-anchor {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      align-self: flex-start;
      max-width: 100%;
      padding: 2px 8px;
      border-radius: 5px;
      border: 1px solid rgba(99, 102, 241, 0.28);
      background: rgba(99, 102, 241, 0.08);
      color: var(--vscode-foreground);
      font-size: 11px;
      line-height: 1.35;
      text-align: left;
      cursor: pointer;
      transition: background 0.12s, border-color 0.12s;
    }
    .advice-quote-anchor:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.16);
    }
    .advice-quote-anchor.is-global {
      border-color: var(--border);
      background: var(--surface);
      color: var(--muted);
      cursor: default;
    }
    .advice-quote-anchor-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 100%;
    }
    .advice-compact-desc {
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .advice-compact-desc.is-single-line {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .advice-title-grp {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .advice-title {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--vscode-foreground);
    }
    .advice-src-badge {
      font-size: 10.5px;
      padding: 1px 7px;
      border-radius: 999px;
      border: 1px solid rgba(99, 102, 241, 0.32);
      background: rgba(99, 102, 241, 0.1);
      color: var(--vscode-foreground);
    }
    .advice-actions {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .advice-quick-list {
      display: flex;
      flex-direction: column;
      gap: 0;
      border-top: 1px solid var(--border);
    }
    .advice-quick-row {
      border: none;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      background: transparent;
      padding: 9px 2px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .advice-quick-row.is-used {
      background: rgba(16, 185, 129, 0.06);
      padding: 9px 6px;
    }
    .advice-quick-row-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }
    .advice-quick-row .advice-mode-pill {
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-color: var(--border);
      background: var(--surface);
      color: var(--vscode-foreground);
    }
    .advice-quick-row .advice-mode-pill:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.08);
      color: var(--accent);
    }
    .advice-quick-row .advice-mode-pill code {
      font-size: 11px;
      font-weight: 500;
      color: var(--accent);
    }
    .advice-quick-row .advice-mode-pill.is-used {
      border-color: rgba(16, 185, 129, 0.45);
      background: rgba(16, 185, 129, 0.12);
      color: #059669;
    }
    .advice-quick-row .advice-mode-pill.is-used code {
      color: #059669;
    }
    .advice-quick-rule {
      font-size: 10.5px;
      line-height: 1.35;
      color: var(--muted);
      opacity: 0.92;
      padding-left: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .advice-quick-rule.is-fallback {
      color: var(--muted);
      opacity: 0.78;
    }
    .advice-rule-tag {
      display: inline;
      font-size: 10px;
      font-weight: 600;
      padding: 0;
      margin-right: 2px;
      border: none;
      background: transparent;
      color: var(--accent);
      vertical-align: baseline;
    }
    .advice-rule-tag::after {
      content: ' ·';
      opacity: 0.65;
    }
    .advice-rule-tag.is-fallback {
      color: var(--muted);
      font-weight: 500;
    }
    .advice-select {
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      border-radius: var(--radius-sm);
      padding: 2px 7px;
      font-size: 11px;
      cursor: pointer;
    }
    .advice-select.is-pill {
      border-radius: var(--radius-sm);
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      padding: 2px 7px;
      font-size: 11.5px;
      max-width: 210px;
    }
    .advice-prep-toggle {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      text-align: left;
      padding: 5px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--sidebar-bg);
      color: var(--vscode-foreground);
      font-size: 11.5px;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s;
    }
    .advice-prep-toggle:hover {
      border-color: var(--accent);
    }
    .advice-prep-toggle-label {
      font-weight: 600;
      flex-shrink: 0;
    }
    .advice-prep-toggle-preview {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
    }
    .advice-footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .advice-summary {
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.45;
    }
    .advice-verdict-card {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .advice-verdict-card.is-ai {
      border: 1px solid rgba(59, 130, 246, 0.42);
      border-left: 3.5px solid var(--accent);
      background: linear-gradient(135deg, rgba(59, 130, 246, 0.12) 0%, rgba(99, 102, 241, 0.06) 100%);
    }
    .advice-verdict-card.is-pending {
      border: 1px dashed var(--accent);
      background: rgba(59, 130, 246, 0.07);
    }
    .advice-verdict-card.is-fallback {
      border: 1px dashed var(--amber);
      border-left: 3.5px solid var(--amber);
      background: var(--amber-bg);
    }
    .advice-verdict-card.is-unanalyzed {
      border: 1px dashed var(--border);
      background: var(--sidebar-bg);
    }
    .advice-verdict-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }
    .advice-verdict-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 650;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid transparent;
    }
    .advice-verdict-card.is-ai .advice-verdict-badge {
      background: var(--accent);
      color: #ffffff;
    }
    .advice-verdict-card.is-pending .advice-verdict-badge {
      background: rgba(59, 130, 246, 0.16);
      border-color: rgba(59, 130, 246, 0.35);
      color: var(--vscode-foreground);
    }
    .advice-verdict-card.is-fallback .advice-verdict-badge {
      background: rgba(245, 158, 11, 0.18);
      border-color: rgba(245, 158, 11, 0.45);
      color: var(--vscode-foreground);
    }
    .advice-verdict-card.is-unanalyzed .advice-verdict-badge {
      background: var(--surface);
      border-color: var(--border);
      color: var(--muted);
    }
    .advice-verdict-body {
      font-size: 12.5px;
      font-weight: 550;
      color: var(--vscode-foreground);
      line-height: 1.5;
    }
    .advice-verdict-sub {
      font-size: 11px;
      color: var(--muted);
      line-height: 1.45;
    }
    .advice-stream-box {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      line-height: 1.45;
      color: var(--vscode-foreground);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 6px 8px;
      max-height: 120px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .advice-followup-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .advice-followup-inp {
      flex: 1;
      min-width: 0;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      border-radius: var(--radius-sm);
      padding: 4px 8px;
      font-size: 11.5px;
      outline: none;
    }
    .advice-followup-inp:focus {
      border-color: var(--accent);
    }
    .advice-inspector {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--sidebar-bg);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .advice-inspector-ta {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      border-radius: var(--radius-sm);
      padding: 6px 8px;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      line-height: 1.45;
      min-height: 92px;
      max-height: 220px;
      resize: vertical;
      outline: none;
    }
    .advice-inspector-ta:focus {
      border-color: var(--accent);
    }
    .advice-raw-pre {
      margin: 0;
      padding: 6px 8px;
      border-radius: var(--radius-sm);
      background: var(--surface);
      border: 1px solid var(--border);
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 10.5px;
      line-height: 1.4;
      max-height: 120px;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--muted);
    }
    .advice-tabs-bar {
      display: flex;
      align-items: center;
      gap: 14px;
      border-bottom: 1px solid var(--border);
    }
    .advice-tab-btn {
      border: none;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      background: transparent;
      color: var(--muted);
      font-size: 11.5px;
      font-weight: 500;
      padding: 4px 2px 6px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      transition: color 0.12s, border-color 0.12s;
    }
    .advice-tab-btn:hover {
      color: var(--vscode-foreground);
    }
    .advice-tab-btn.active {
      color: var(--vscode-foreground);
      border-bottom-color: var(--accent);
      font-weight: 650;
    }
    .advice-context-strip {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .advice-ctx-label {
      font-size: 11px;
      color: var(--muted);
      font-weight: 500;
    }
    .advice-ctx-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      font-size: 11px;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s, color 0.12s;
    }
    .advice-ctx-pill:hover {
      border-color: var(--accent);
      color: var(--vscode-foreground);
    }
    .advice-ctx-pill.is-on {
      border-color: rgba(59, 130, 246, 0.42);
      background: rgba(59, 130, 246, 0.1);
      color: var(--vscode-foreground);
    }
    .advice-exec-tip {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      padding: 6px 8px;
      border: 1px solid rgba(99, 102, 241, 0.28);
      border-radius: var(--radius-sm);
      background: rgba(99, 102, 241, 0.06);
      font-size: 11.5px;
    }
    .advice-exec-badge {
      font-weight: 600;
      color: var(--vscode-foreground);
    }
    .advice-exec-reason {
      color: var(--muted);
    }
    .advice-filter-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .advice-filter-inp {
      flex: 1;
      min-width: 0;
      padding: 4px 8px;
      font-size: 11.5px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--vscode-foreground);
      outline: none;
    }
    .advice-filter-inp:focus {
      border-color: var(--accent);
    }
    .advice-sec-head-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .advice-mode-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
    }
    .advice-mode-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--vscode-foreground);
      font-size: 11px;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s;
    }
    .advice-mode-pill:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.08);
    }
    .advice-mode-pill code {
      font-size: 10.5px;
      color: var(--muted);
      background: transparent;
      padding: 0;
    }
    .advice-mode-pill.is-used {
      border-color: rgba(59, 130, 246, 0.45);
      background: rgba(59, 130, 246, 0.12);
      color: var(--accent);
      font-weight: 600;
      cursor: default;
    }
    .advice-mode-pill.is-used code {
      color: var(--accent);
    }
    .advice-sec {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .advice-sec-label {
      font-size: 11.5px;
      font-weight: 650;
      color: var(--vscode-foreground);
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .advice-item {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--sidebar-bg);
      padding: 7px 9px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .advice-item.sev-high {
      border-left: 3px solid var(--red);
      background: var(--red-bg);
    }
    .advice-item.sev-medium {
      border-left: 3px solid var(--amber);
      background: var(--amber-bg);
    }
    .advice-item.sev-info {
      border-left: 3px solid rgba(59, 130, 246, 0.55);
    }
    .advice-item-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }
    .advice-item-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--vscode-foreground);
    }
    .advice-item-meta {
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
    }
    .advice-item-desc {
      font-size: 11.5px;
      color: var(--vscode-foreground);
      line-height: 1.45;
    }
    .advice-item-hint {
      font-size: 11px;
      color: var(--muted);
      line-height: 1.4;
    }
    .advice-opt-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 3px;
    }
    .advice-opt-btn {
      border: 1px solid rgba(59, 130, 246, 0.35);
      background: rgba(59, 130, 246, 0.08);
      color: var(--vscode-foreground);
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11.5px;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s;
    }
    .advice-opt-btn:hover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.16);
    }
    .advice-opt-btn.is-inserted {
      border-color: var(--border);
      background: var(--surface);
      color: var(--accent);
      cursor: default;
    }
    .advice-improved-box {
      border: 1px dashed var(--accent);
      border-radius: var(--radius-sm);
      background: var(--sidebar-bg);
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .advice-improved-pre {
      margin: 0;
      white-space: pre-wrap;
      font-family: inherit;
      font-size: 12px;
      line-height: 1.5;
      color: var(--vscode-foreground);
    }

    /* 活动模块：写作助手「上下文配齐」区块（去框化轻量排布） */
    .ctx-ready {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 0 0 10px;
      border-bottom: 1px dashed var(--border);
    }
    .ctx-ready-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .ctx-ready-title {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 650;
      color: var(--vscode-foreground);
      white-space: nowrap;
    }
    .ctx-manage-link {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      font-family: inherit;
      padding: 1px 2px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .ctx-manage-link:hover {
      color: var(--vscode-foreground);
    }
    .ctx-ready-row {
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      min-width: 0;
      overflow: hidden;
    }
    .ctx-ready-label {
      font-size: 11px;
      color: var(--muted);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .ctx-module-select {
      flex: 1 1 0;
      width: 0;
      min-width: 0;
      max-width: 100%;
      height: 28px;
      border: 1px solid var(--input-border, var(--border));
      border-radius: 7px;
      background-color: var(--input-bg, var(--surface));
      color: var(--input-fg, var(--vscode-foreground));
      font-size: 11.5px;
      font-family: inherit;
      padding: 0 26px 0 9px;
      cursor: pointer;
      -webkit-appearance: none;
      appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16' fill='none' stroke='%238b949e' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4.5 6.2L8 9.8l3.5-3.6'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 8px center;
      background-size: 12px 12px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ctx-module-select:hover {
      border-color: rgba(128, 128, 128, 0.5);
    }
    .ctx-attached-modules {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .ctx-mod-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      min-width: 0;
      padding: 2px 6px 2px 8px;
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.11);
      color: var(--vscode-foreground);
      font-size: 11px;
      line-height: 1.45;
    }
    .ctx-mod-pill-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .ctx-mod-pill-remove {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      line-height: 1;
      padding: 0 2px;
      border-radius: 999px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .ctx-mod-pill-remove:hover {
      color: var(--vscode-foreground);
      background: rgba(128, 128, 128, 0.16);
    }
    .ctx-module-note-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 4px;
    }
    .ctx-module-note-list .ctx-module-note-preview {
      margin-bottom: 0;
      margin-top: 0;
    }
    .ctx-module-note-preview {
      font-size: 11px;
      line-height: 1.45;
      color: var(--muted);
      margin-bottom: 6px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      overflow-wrap: anywhere;
      margin-top: -2px;
    }
    .ctx-module-note-label {
      opacity: 0.72;
    }
    .ctx-new-module-row {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .ctx-new-module-inp {
      flex: 1 1 auto;
      min-width: 0;
      height: 25px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface);
      color: var(--vscode-foreground);
      font-size: 11.5px;
      font-family: inherit;
      padding: 0 7px;
    }
    .ctx-link-btn {
      border: 1px solid var(--border);
      background: transparent;
      color: var(--vscode-foreground);
      border-radius: 999px;
      padding: 2px 9px;
      font-size: 11px;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: border-color 0.12s, background 0.12s;
    }
    .ctx-link-btn:hover {
      border-color: var(--accent);
      background: var(--hover-bg);
    }
    .ctx-link-btn.is-primary {
      border-color: rgba(128, 128, 128, 0.42);
      background: rgba(128, 128, 128, 0.07);
      font-weight: 600;
    }
    .ctx-suggest-slot:empty {
      display: none;
    }
    .ctx-suggest-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 11.5px;
      color: var(--muted);
      padding: 4px 7px;
      border-radius: 6px;
      background: rgba(128, 128, 128, 0.055);
    }
    .ctx-suggest-text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ctx-recent {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .ctx-recent-toggle {
      align-self: flex-start;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 11.5px;
      font-family: inherit;
      padding: 1px 0;
      cursor: pointer;
      white-space: nowrap;
    }
    .ctx-recent-toggle:hover {
      color: var(--vscode-foreground);
    }
    .ctx-recent-empty {
      font-size: 11px;
      color: var(--muted);
      padding: 2px 2px;
      line-height: 1.5;
    }
    .ctx-recent-empty.is-error {
      color: #b45309;
    }
    html[data-theme="dark"] .ctx-recent-empty.is-error {
      color: #fbbf24;
    }
    .ctx-recent-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .ctx-recent-item {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      border: 1px solid transparent;
      border-radius: 6px;
      background: transparent;
      color: var(--vscode-foreground);
      font-size: 11.5px;
      font-family: inherit;
      padding: 4px 6px;
      cursor: pointer;
      text-align: left;
      min-width: 0;
    }
    .ctx-recent-item:hover {
      background: var(--hover-bg);
      border-color: var(--border);
    }
    .ctx-recent-item.is-checked {
      background: rgba(59, 130, 246, 0.08);
      border-color: rgba(59, 130, 246, 0.28);
    }
    .ctx-recent-check {
      flex-shrink: 0;
      font-size: 12px;
    }
    .ctx-recent-name {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ctx-recent-time {
      flex-shrink: 0;
      font-size: 10.5px;
      color: var(--muted);
      white-space: nowrap;
    }
    .advice-module-recommend {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
      padding: 6px 8px;
      border: 1px solid rgba(59, 130, 246, 0.26);
      border-radius: var(--radius-sm);
      background: rgba(59, 130, 246, 0.07);
      font-size: 11.5px;
    }
    .advice-module-recommend-text {
      flex: 1 1 auto;
      min-width: 0;
      line-height: 1.45;
    }

    /* 草稿附件区：活动模块路径芯片 */
    .attach-module-chip {
      border-style: solid;
      border-color: rgba(128, 128, 128, 0.28);
    }
    .attach-module-chip.is-excluded {
      border-style: dashed;
      opacity: 0.72;
      background: transparent;
    }
    .attach-module-chip.is-excluded .attach-name {
      text-decoration: line-through;
    }
    .attach-module-chip.is-invalid {
      border-color: rgba(245, 158, 11, 0.45);
    }
    .attach-module-tag {
      font-size: 10px;
      font-weight: 600;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.1);
      border-radius: 4px;
      padding: 1px 4px;
      max-width: 72px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .attach-module-note-chip .attach-module-tag {
      max-width: 180px;
    }
    .attach-invalid-badge {
      font-size: 10px;
      font-weight: 600;
      color: #b45309;
      background: rgba(245, 158, 11, 0.14);
      border-radius: 4px;
      padding: 1px 4px;
      flex-shrink: 0;
      white-space: nowrap;
    }
    html[data-theme="dark"] .attach-invalid-badge {
      color: #fbbf24;
    }
    .attach-excluded-note {
      font-size: 10px;
      color: var(--muted);
      flex-shrink: 0;
      white-space: nowrap;
    }
    .att-strip-link-btn {
      margin-left: auto;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      border-radius: 999px;
      padding: 1px 8px;
      font-size: 10.5px;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: color 0.12s, border-color 0.12s, background 0.12s;
    }
    .att-strip-link-btn:hover {
      color: var(--vscode-foreground);
      border-color: var(--accent);
      background: var(--hover-bg);
    }
    .advice-entry-dot {
      display: inline-block;
      width: 6px;
      height: 6px;
      margin-left: 3px;
      border-radius: 50%;
      background: var(--accent);
      opacity: 0.85;
      flex-shrink: 0;
    }`;
