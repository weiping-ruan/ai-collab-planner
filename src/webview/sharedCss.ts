export const SHARED_CSS = /* css */ `
  html[data-theme="dark"] {
    --vscode-editor-background: #1e1e1e;
    --vscode-sideBar-background: #252526;
    --vscode-foreground: #d4d4d4;
    --vscode-descriptionForeground: #8b949e;
    --vscode-panel-border: rgba(255, 255, 255, 0.1);
    --vscode-list-hoverBackground: rgba(255, 255, 255, 0.06);
    --vscode-list-activeSelectionBackground: rgba(55, 148, 255, 0.22);
    --vscode-input-background: #2b2d30;
    --vscode-input-foreground: #e5e7eb;
    --vscode-input-border: rgba(255, 255, 255, 0.14);
    --vscode-focusBorder: #3794ff;
    --vscode-textLink-foreground: #4daafc;
    --vscode-textPreformat-foreground: #ce9178;
    --vscode-editorWidget-background: #252526;
    --vscode-editorCursor-foreground: #aeafad;
    --vscode-menu-background: #252526;
    --vscode-menu-foreground: #cccccc;
    --vscode-menu-border: rgba(255, 255, 255, 0.14);
    --vscode-menu-selectionBackground: #04395e;
    --vscode-menu-selectionForeground: #ffffff;
    --vscode-menu-separatorBackground: rgba(255, 255, 255, 0.1);
    --vscode-notifications-background: #252526;
    --vscode-notifications-foreground: #cccccc;
    --vscode-notifications-border: rgba(255, 255, 255, 0.14);
    --vscode-font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
    --vscode-editor-font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
    --vscode-font-size: 13px;
    /* Session 列表卡片表面（深色） */
    --session-card-bg: rgba(255, 255, 255, 0.045);
    --session-card-border: rgba(255, 255, 255, 0.07);
    --session-card-hover-bg: rgba(255, 255, 255, 0.08);
    --session-card-hover-border: rgba(255, 255, 255, 0.14);
    --session-card-shadow: none;
    --session-card-hover-shadow: none;
    --session-card-archived-bg: rgba(255, 255, 255, 0.025);
    --session-card-expanded-border: rgba(59, 130, 246, 0.38);
    --session-card-head-tint: rgba(59, 130, 246, 0.08);
    --session-card-head-sep: rgba(255, 255, 255, 0.06);
    --session-title-color: #e6edf3;
    --session-summary-color: #8b949e;
    --session-untitled-bg: rgba(255, 255, 255, 0.07);
    --session-badge-light-color: #8b949e;
    --session-badge-light-dot: rgba(63, 185, 80, 0.72);
    --session-badge-warm-bg: rgba(245, 158, 11, 0.15);
    --session-badge-warm-color: #f59e0b;
    --session-badge-warm-dot: #f59e0b;
    --session-badge-heavy-bg: rgba(248, 113, 113, 0.16);
    --session-badge-heavy-color: #f87171;
    --session-badge-heavy-dot: #f87171;
    --session-focus-border: rgba(59, 130, 246, 0.48);
    --session-focus-bg: rgba(59, 130, 246, 0.12);
    --session-batch-selected-bg: rgba(59, 130, 246, 0.08);
  }

  html[data-theme="light"] {
    --vscode-editor-background: #ffffff;
    --vscode-sideBar-background: #f5f5f7;
    --vscode-foreground: #1f2328;
    --vscode-descriptionForeground: #656d76;
    --vscode-panel-border: rgba(0, 0, 0, 0.1);
    --vscode-list-hoverBackground: rgba(0, 0, 0, 0.05);
    --vscode-list-activeSelectionBackground: rgba(0, 102, 204, 0.13);
    --vscode-input-background: #ffffff;
    --vscode-input-foreground: #1f2328;
    --vscode-input-border: rgba(0, 0, 0, 0.16);
    --vscode-focusBorder: #0066cc;
    --vscode-textLink-foreground: #0066cc;
    --vscode-textPreformat-foreground: #9a3412;
    --vscode-editorWidget-background: #f6f8fa;
    --vscode-editorCursor-foreground: #1f2328;
    --vscode-menu-background: #ffffff;
    --vscode-menu-foreground: #1f2328;
    --vscode-menu-border: rgba(0, 0, 0, 0.12);
    --vscode-menu-selectionBackground: #0066cc;
    --vscode-menu-selectionForeground: #ffffff;
    --vscode-menu-separatorBackground: rgba(0, 0, 0, 0.08);
    --vscode-notifications-background: #1f2328;
    --vscode-notifications-foreground: #ffffff;
    --vscode-notifications-border: rgba(0, 0, 0, 0.12);
    --vscode-font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
    --vscode-editor-font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
    --vscode-font-size: 13px;
    /* Session 列表卡片表面（浅色） */
    --session-card-bg: #ffffff;
    --session-card-border: rgba(15, 23, 42, 0.06);
    --session-card-hover-bg: #ffffff;
    --session-card-hover-border: rgba(15, 23, 42, 0.13);
    --session-card-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    --session-card-hover-shadow: 0 2px 6px rgba(15, 23, 42, 0.055);
    --session-card-archived-bg: rgba(255, 255, 255, 0.52);
    --session-card-expanded-border: rgba(59, 130, 246, 0.30);
    --session-card-head-tint: rgba(59, 130, 246, 0.045);
    --session-card-head-sep: rgba(15, 23, 42, 0.05);
    --session-title-color: #1f2328;
    --session-summary-color: #6e7781;
    --session-untitled-bg: rgba(15, 23, 42, 0.05);
    --session-badge-light-color: #656d76;
    --session-badge-light-dot: rgba(46, 160, 67, 0.65);
    --session-badge-warm-bg: rgba(217, 119, 6, 0.10);
    --session-badge-warm-color: #b45309;
    --session-badge-warm-dot: #d97706;
    --session-badge-heavy-bg: rgba(220, 38, 38, 0.10);
    --session-badge-heavy-color: #c2410c;
    --session-badge-heavy-dot: #dc2626;
    --session-focus-border: rgba(37, 99, 235, 0.36);
    --session-focus-bg: rgba(37, 99, 235, 0.065);
    --session-batch-selected-bg: rgba(59, 130, 246, 0.08);
  }

  :root {
    /* Session 列表卡片表面（中性透明兜底，兼容无 data-theme 的 VS Code 宿主） */
    --session-card-bg: transparent;
    --session-card-border: rgba(128, 128, 128, 0.18);
    --session-card-hover-bg: rgba(128, 128, 128, 0.08);
    --session-card-hover-border: rgba(128, 128, 128, 0.3);
    --session-card-shadow: none;
    --session-card-hover-shadow: none;
    --session-card-archived-bg: rgba(128, 128, 128, 0.04);
    --session-card-expanded-border: rgba(59, 130, 246, 0.35);
    --session-card-head-tint: rgba(59, 130, 246, 0.06);
    --session-card-head-sep: rgba(128, 128, 128, 0.16);
    --session-title-color: var(--vscode-foreground);
    --session-summary-color: var(--vscode-descriptionForeground, var(--muted));
    --session-untitled-bg: rgba(128, 128, 128, 0.1);
    --session-badge-light-color: var(--muted);
    --session-badge-light-dot: rgba(46, 160, 67, 0.65);
    --session-badge-warm-bg: rgba(217, 119, 6, 0.10);
    --session-badge-warm-color: #b45309;
    --session-badge-warm-dot: #d97706;
    --session-badge-heavy-bg: rgba(220, 38, 38, 0.10);
    --session-badge-heavy-color: #c2410c;
    --session-badge-heavy-dot: #dc2626;
    --session-focus-border: rgba(59, 130, 246, 0.48);
    --session-focus-bg: rgba(59, 130, 246, 0.12);
    --session-batch-selected-bg: rgba(59, 130, 246, 0.08);
    --radius: 6px;
    --radius-sm: 4px;
    --border: var(--vscode-panel-border, rgba(128, 128, 128, 0.22));
    --surface: var(--vscode-editor-background);
    --sidebar-bg: var(--vscode-sideBar-background, var(--vscode-editor-background));
    --hover-bg: var(--vscode-list-hoverBackground, rgba(128, 128, 128, 0.12));
    --selected-bg: var(--vscode-list-activeSelectionBackground, rgba(55, 148, 255, 0.18));
    --input-bg: var(--vscode-input-background);
    --input-fg: var(--vscode-input-foreground);
    --input-border: var(--vscode-input-border, rgba(128, 128, 128, 0.28));
    --muted: var(--vscode-descriptionForeground);
    --accent: var(--vscode-textLink-foreground, #3794ff);
    --green: #2ea043;
    --green-bg: rgba(46, 160, 67, 0.15);
    --amber: #d97706;
    --amber-bg: rgba(217, 119, 6, 0.16);
    --blue: #3b82f6;
    --purple: #a855f7;
    --red: #ef4444;
    --red-bg: rgba(239, 68, 68, 0.15);
  }

  * { box-sizing: border-box; }

  html, body {
    margin: 0;
    padding: 0;
    height: 100%;
    color: var(--vscode-foreground);
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size, 13px);
    line-height: 1.4;
  }

  button, input, select, textarea {
    font-family: inherit;
    font-size: inherit;
    color: inherit;
  }

  .icon-btn {
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    padding: 2px 6px;
    cursor: pointer;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
  }

  .icon-btn:hover {
    background: var(--hover-bg);
    color: var(--vscode-foreground);
  }

  .icon-btn.danger:hover { color: var(--red); }

  .plain-input {
    width: 100%;
    background: var(--input-bg);
    color: var(--input-fg);
    border: 1px solid var(--input-border);
    border-radius: var(--radius-sm);
    padding: 5px 8px;
    font-size: 12.5px;
  }

  .plain-input:focus, textarea:focus, select:focus {
    outline: 1px solid var(--vscode-focusBorder);
    border-color: var(--vscode-focusBorder);
  }

  .toast {
    position: fixed;
    bottom: 14px;
    right: 14px;
    max-width: calc(100% - 28px);
    background: rgba(38, 41, 48, 0.88);
    backdrop-filter: blur(8px);
    color: #f8fafc;
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
    padding: 6px 12px;
    border-radius: 6px;
    font-size: 11.5px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.16s ease;
    z-index: 99;
  }

  .toast.show { opacity: 1; }

  .node-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.56);
    backdrop-filter: blur(2px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 200;
  }

  .node-modal {
    width: 100%;
    max-width: 540px;
    max-height: 88vh;
    overflow: hidden;
    background: var(--vscode-editorWidget-background, var(--surface-elev));
    color: var(--vscode-foreground);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.44);
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .node-modal-prompt {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.45;
  }

  .node-modal-preview-body {
    font-size: 13.5px;
    line-height: 1.68;
    color: var(--vscode-foreground);
    white-space: pre-wrap;
    word-break: break-word;
    min-height: 76px;
    max-height: 300px;
    overflow-y: auto;
    padding: 12px 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    border-left: 3px solid var(--amber);
    background: var(--vscode-editor-background, var(--input-bg));
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .node-modal-preview-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--vscode-foreground);
    margin-bottom: 6px;
    padding-bottom: 6px;
    border-bottom: 1px dashed var(--border);
  }

  .node-modal-empty {
    color: var(--muted);
    font-style: italic;
    font-size: 12.5px;
  }

  .node-modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding-top: 2px;
  }

  .node-modal-meta {
    font-size: 11px;
    color: var(--muted);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node-modal-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    flex-shrink: 0;
  }

  .node-modal-btn {
    padding: 5px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: transparent;
    color: var(--vscode-foreground);
    font-size: 12px;
    cursor: pointer;
    white-space: nowrap;
  }

  .node-modal-btn:hover {
    border-color: var(--accent);
    background: var(--hover-bg);
  }

  .node-modal-btn.primary {
    border-color: rgba(217, 119, 6, 0.55);
    background: rgba(217, 119, 6, 0.14);
    color: var(--amber);
    font-weight: 600;
  }

  .node-modal-btn.primary:hover {
    border-color: var(--amber);
    background: rgba(217, 119, 6, 0.22);
  }

`;
