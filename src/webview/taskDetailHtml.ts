import * as crypto from 'crypto';
import { SHARED_CSS } from './sharedCss';
import { SHARED_UTILS_JS } from './sharedUtilsJs';

export function getTaskDetailHtml(webview: { cspSource: string }): string {
  const nonce = crypto.randomBytes(16).toString('hex');

  return /* html */ `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>本主题</title>
  <style>
    ${SHARED_CSS}

    html, body {
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
      background: var(--surface);
    }

    #app {
      height: 100%;
      width: 100%;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    /* Two-column master-detail workspace */
    .td-workspace {
      flex: 1 1 auto;
      min-height: 0;
      width: 100%;
      display: flex;
      overflow: hidden;
    }

    .td-left {
      width: 252px;
      min-width: 210px;
      max-width: 276px;
      flex-shrink: 0;
      background: var(--sidebar-bg);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      min-height: 0;
      user-select: none;
    }

    .td-left-top {
      padding: 12px 12px 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
    }

    .td-left-identity {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }

    .td-task-heading {
      font-size: 13px;
      font-weight: 650;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
      flex: 1 1 auto;
    }

    .td-left-nav {
      padding: 0 8px 10px;
      border-bottom: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex-shrink: 0;
    }

    .td-nav-item {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.86;
      border-radius: 6px;
      padding: 7px 9px;
      font-size: 12.5px;
      font-weight: 450;
      font-family: inherit;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      text-align: left;
      min-width: 0;
      transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
    }
    .td-nav-item svg {
      flex-shrink: 0;
      opacity: 0.72;
    }
    .td-nav-item > span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .td-nav-item:hover {
      opacity: 1;
      background: var(--hover-bg);
    }
    .td-nav-item.is-active {
      opacity: 1;
      background: var(--selected-bg);
      color: var(--vscode-foreground);
      font-weight: 600;
    }
    .td-nav-item.is-active svg {
      color: var(--accent);
      opacity: 1;
    }

    .td-left-sec-head {
      padding: 12px 10px 6px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      flex-shrink: 0;
    }
    .td-left-sec-title-wrap {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .td-left-sec-title {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
      white-space: nowrap;
    }
    .td-left-count {
      font-size: 11px;
      color: var(--muted);
      opacity: 0.8;
      font-variant-numeric: tabular-nums;
    }
    .td-left-sec-acts {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .td-left-head-btn {
      border: none;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.78;
      font-size: 11.5px;
      font-weight: 500;
      font-family: inherit;
      padding: 3px 6px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
    }
    .td-left-head-btn:hover:not(:disabled) {
      opacity: 1;
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }
    .td-left-head-btn:disabled {
      opacity: 0.5;
      cursor: wait;
    }
    .td-left-head-btn.is-primary {
      opacity: 1;
      color: var(--accent);
      font-weight: 600;
    }
    .td-left-head-btn.is-primary:hover:not(:disabled) {
      background: rgba(55, 148, 255, 0.12);
      color: var(--accent);
    }
    .td-left-head-btn.is-active {
      opacity: 1;
      color: var(--accent);
      background: rgba(55, 148, 255, 0.12);
      font-weight: 600;
    }

    .td-left-modules-scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 2px 8px 18px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .td-mod-nav-item {
      position: relative;
      width: 100%;
      border: none;
      background: transparent;
      color: var(--vscode-foreground);
      border-radius: 6px;
      padding: 7px 26px 7px 9px;
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      transition: background 0.12s ease, color 0.12s ease;
    }
    .td-mod-nav-item:hover {
      background: var(--hover-bg);
    }
    .td-mod-nav-item.is-active {
      background: var(--selected-bg);
    }
    .td-mod-nav-item.is-archived {
      opacity: 0.72;
    }
    .td-mod-nav-item.is-archived.is-active {
      opacity: 0.96;
    }
    .td-mod-nav-row1 {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .td-mod-nav-name {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .td-mod-nav-item.is-active .td-mod-nav-name {
      font-weight: 650;
    }
    .td-mod-alert-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #f59e0b;
      flex-shrink: 0;
    }
    .td-mod-nav-sub {
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .td-mod-nav-more {
      position: absolute;
      top: 50%;
      right: 5px;
      transform: translateY(-50%);
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      line-height: 1;
      padding: 3px 4px;
      border-radius: 4px;
      cursor: pointer;
      opacity: 0;
      transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease;
    }
    .td-mod-nav-item:hover .td-mod-nav-more,
    .td-mod-nav-item.is-active .td-mod-nav-more,
    .td-mod-nav-more:focus {
      opacity: 0.9;
    }
    .td-mod-nav-more:hover {
      opacity: 1;
      background: rgba(128, 128, 128, 0.16);
      color: var(--vscode-foreground);
    }

    .td-left-empty {
      padding: 10px 8px;
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.5;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }

    .td-left-drawer-group {
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .td-left-drawer-toggle {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 11.5px;
      font-weight: 500;
      font-family: inherit;
      padding: 5px 8px;
      border-radius: 5px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 5px;
      text-align: left;
      font-variant-numeric: tabular-nums;
      transition: background 0.12s ease, color 0.12s ease;
    }
    .td-left-drawer-toggle:hover {
      background: var(--hover-bg);
      color: var(--vscode-foreground);
    }

    /* Right spacious workspace */
    .td-right {
      flex: 1 1 auto;
      min-width: 0;
      overflow-y: auto;
      scrollbar-gutter: stable;
      background: var(--surface);
    }
    .td-right-inner {
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
      padding: 24px 32px 64px;
      display: flex;
      flex-direction: column;
      gap: 18px;
      min-width: 0;
    }
    .td-right-page-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
      flex-wrap: wrap;
    }
    .td-right-page-title-wrap {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .td-right-page-title {
      font-size: 15.5px;
      font-weight: 700;
      color: var(--vscode-foreground);
      margin: 0;
    }

    .td-save-status {
      font-size: 11px;
      color: var(--muted);
      white-space: nowrap;
    }
    .td-save-status.saving { color: var(--accent); }

    .td-return-link {
      align-self: flex-start;
      border: none;
      background: transparent;
      color: var(--accent);
      font-size: 12px;
      font-weight: 500;
      padding: 3px 6px;
      margin-left: -6px;
      border-radius: var(--radius-sm);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      white-space: nowrap;
      transition: background 0.12s;
    }
    .td-return-link:hover {
      background: var(--hover-bg);
    }

    /* Module Living Markdown Document */
    .mod-doc {
      display: flex;
      flex-direction: column;
      gap: 18px;
      min-width: 0;
    }
    .mod-doc-head {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }
    .mod-doc-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) clamp(244px, 37%, 272px);
      gap: 36px;
      align-items: start;
      min-width: 0;
    }
    .mod-doc-head-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px 14px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .mod-doc-title-wrap {
      flex: 1 1 220px;
      min-width: 0;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border-bottom: 1px dashed var(--border);
      padding-bottom: 2px;
      transition: border-color 0.12s ease;
    }
    .mod-doc-title-wrap:hover {
      border-bottom-color: rgba(128, 128, 128, 0.5);
    }
    .mod-doc-title-wrap:focus-within {
      border-bottom-style: solid;
      border-bottom-color: var(--accent);
    }
    .mod-doc-title-input {
      flex: 1 1 auto;
      min-width: 0;
      border: none;
      background: transparent;
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 18px;
      font-weight: 700;
      line-height: 1.35;
      padding: 3px 6px 3px 2px;
      border-radius: 5px;
      transition: background 0.12s ease;
    }
    .mod-doc-title-input:focus {
      outline: none;
    }
    .mod-doc-title-edit-ico {
      flex-shrink: 0;
      border: none;
      background: transparent;
      color: var(--muted);
      opacity: 0.58;
      padding: 4px;
      border-radius: 4px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease;
    }
    .mod-doc-title-wrap:hover .mod-doc-title-edit-ico,
    .mod-doc-title-wrap:focus-within .mod-doc-title-edit-ico {
      opacity: 0.95;
      color: var(--accent);
    }
    .mod-doc-title-edit-ico:hover {
      background: var(--hover-bg);
    }
    .mod-doc-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      flex-shrink: 0;
      padding-top: 3px;
    }
    .mod-doc-meta {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
      font-size: 11.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    /* Live Markdown Editor Stage (shared metrics with detailEditorCss) */
    .mod-doc-editor-sec {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    .mod-doc-editor-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px 8px;
      flex-wrap: wrap;
      min-height: 24px;
    }
    .mod-doc-editor-label {
      display: inline-flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mod-doc-editor-title {
      font-size: 12.5px;
      font-weight: 650;
      color: var(--vscode-foreground);
    }
    .mod-doc-editor-foot {
      font-size: 11px;
      color: var(--muted);
      opacity: 0.82;
      line-height: 1.45;
    }
    .mod-md-tools {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }
    .mod-md-tool-btn {
      border: 1px solid transparent;
      background: rgba(128, 128, 128, 0.085);
      color: var(--vscode-foreground);
      opacity: 0.8;
      font-size: 11px;
      font-weight: 500;
      font-family: inherit;
      padding: 2px 6px;
      border-radius: 5px;
      cursor: pointer;
      transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease, border-color 0.12s ease;
    }
    .mod-md-tool-btn:hover {
      opacity: 1;
      background: var(--hover-bg);
      border-color: var(--border);
      color: var(--vscode-foreground);
    }
    .mod-md-sep {
      width: 1px;
      height: 12px;
      background: var(--border);
      margin: 0 3px;
    }
    .mod-note-count {
      font-size: 11px;
      color: var(--muted);
      opacity: 0.78;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .mod-md-surface {
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--input-bg);
      transition: border-color 0.14s ease, box-shadow 0.14s ease;
      overflow: hidden;
    }
    .mod-md-surface:hover {
      border-color: rgba(128, 128, 128, 0.36);
    }
    .mod-md-surface:focus-within {
      border-color: var(--accent);
      box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.10);
    }
    .doc-stage {
      position: relative;
      width: 100%;
      min-width: 0;
    }
    .doc-backdrop,
    .doc-textarea {
      width: 100%;
      margin: 0;
      padding: 12px 14px 16px;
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
      min-height: 168px;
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
    .hl-line { min-height: 1.65em; }
    .hl-dim { opacity: 0.42; }
    .hl-h { border-radius: 3px; }
    .hl-h1 {
      background: linear-gradient(90deg, rgba(59, 130, 246, 0.13), rgba(59, 130, 246, 0.02) 85%, transparent);
      color: var(--vscode-foreground);
      text-shadow: 0.35px 0 0 currentColor;
    }
    .hl-h2 {
      background: linear-gradient(90deg, rgba(16, 185, 129, 0.11), rgba(16, 185, 129, 0.015) 85%, transparent);
      text-shadow: 0.25px 0 0 currentColor;
    }
    .hl-h3 {
      background: linear-gradient(90deg, rgba(168, 85, 247, 0.1), transparent 80%);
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
      border-radius: 3px;
      color: var(--muted);
    }
    .hl-quote-mark { color: var(--green); opacity: 0.85; }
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

    /* Companion linked paths column inside module doc */
    .mod-doc-paths-sec {
      padding-top: 0;
      border-top: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .mod-doc-paths-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 24px;
    }
    .mod-doc-paths-heading {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
    }
    .mod-doc-paths-title {
      font-size: 12.5px;
      font-weight: 650;
      color: var(--vscode-foreground);
      margin: 0;
    }
    .mod-doc-paths-acts {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .mod-doc-sub-btn {
      border: 1px solid transparent;
      background: rgba(128, 128, 128, 0.085);
      color: var(--vscode-foreground);
      opacity: 0.8;
      font-size: 11px;
      font-weight: 500;
      font-family: inherit;
      padding: 3px 8px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease, border-color 0.12s ease;
    }
    .mod-doc-sub-btn:hover {
      opacity: 1;
      background: var(--hover-bg);
      border-color: var(--border);
      color: var(--vscode-foreground);
    }
    .mod-doc-paths-list {
      display: flex;
      flex-direction: column;
      border-top: 1px solid var(--border);
    }
    .mod-doc-path-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 0;
      border-bottom: 1px solid var(--border);
      min-width: 0;
      font-size: 12px;
    }
    .mod-doc-path-main {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .mod-doc-path-text {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      color: var(--vscode-foreground);
      opacity: 0.84;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .mod-doc-path-row.is-invalid .mod-doc-path-text {
      color: #b45309;
      opacity: 1;
    }
    html[data-theme="dark"] .mod-doc-path-row.is-invalid .mod-doc-path-text {
      color: #fbbf24;
    }
    .mod-doc-paste-box {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
    }
    .mod-doc-paste-box textarea {
      width: 100%;
      min-height: 58px;
      resize: vertical;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      border-radius: var(--radius-sm);
      padding: 6px 9px;
      font-size: 11.5px;
      font-family: var(--vscode-editor-font-family, monospace);
      line-height: 1.45;
    }
    .mod-doc-paste-box textarea:focus {
      outline: none;
      border-color: var(--accent);
    }
    .mod-doc-paste-box .td-btn-primary {
      align-self: flex-end;
    }
    .mod-doc-empty-stage {
      padding: 48px 18px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .mod-doc-empty-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--vscode-foreground);
    }
    .mod-doc-empty-sub {
      font-size: 12px;
      color: var(--muted);
      max-width: 380px;
      line-height: 1.55;
    }
    .mod-doc-empty-acts {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin-top: 4px;
      flex-wrap: wrap;
      justify-content: center;
    }

    /* Context menu for module items */
    .td-mod-ctx-menu {
      position: fixed;
      z-index: 3000;
      min-width: 184px;
      max-width: 280px;
      padding: 4px;
      border-radius: 8px;
      background: var(--vscode-menu-background, var(--surface));
      border: 1px solid var(--vscode-menu-border, var(--border));
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .td-mod-ctx-menu.hidden { display: none; }
    .td-mod-ctx-item {
      border: none;
      background: transparent;
      color: var(--vscode-menu-foreground, var(--vscode-foreground));
      font-size: 12px;
      font-family: inherit;
      padding: 6px 10px;
      border-radius: 5px;
      text-align: left;
      cursor: pointer;
      white-space: nowrap;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      box-sizing: border-box;
    }
    .td-mod-ctx-item:hover:not(:disabled) {
      background: var(--hover-bg);
    }
    .td-mod-ctx-item:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .td-mod-ctx-item.is-back {
      color: var(--muted);
    }
    .td-mod-ctx-item.is-back:hover:not(:disabled) {
      color: var(--vscode-foreground);
    }
    .td-mod-ctx-item.is-sub-theme {
      padding-left: 18px;
    }
    .td-mod-ctx-item-label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .td-mod-ctx-item-hint {
      flex-shrink: 0;
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .td-mod-ctx-item.danger {
      color: var(--red, #f14c4c);
    }
    .td-mod-ctx-item.danger:hover:not(:disabled) {
      background: rgba(241, 76, 76, 0.12);
    }
    .td-mod-ctx-sep {
      height: 1px;
      background: var(--vscode-menu-separatorBackground, var(--border));
      margin: 3px 4px;
    }
    .td-mod-ctx-search-wrap {
      padding: 2px 4px 5px;
    }
    .td-mod-ctx-search {
      width: 100%;
      box-sizing: border-box;
      height: 26px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      font-size: 11.5px;
      font-family: inherit;
      outline: none;
    }
    .td-mod-ctx-search:focus {
      border-color: var(--accent);
    }
    .td-mod-ctx-sublist {
      max-height: 236px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .td-mod-ctx-empty {
      padding: 10px 10px;
      font-size: 11.5px;
      color: var(--muted);
      text-align: center;
      white-space: nowrap;
    }

    /* Buttons */
    .td-btn {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--vscode-foreground);
      border-radius: var(--radius-sm);
      padding: 4px 10px;
      font-size: 11.5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .td-btn:hover:not(:disabled) {
      background: var(--hover-bg);
      border-color: var(--accent);
    }
    .td-btn:disabled {
      opacity: 0.44;
      filter: grayscale(1);
      background: rgba(128, 128, 128, 0.08);
      border: 1px solid rgba(128, 128, 128, 0.28);
      color: var(--muted);
      cursor: not-allowed;
    }
    .td-btn.accent {
      border-color: rgba(99, 102, 241, 0.42);
      background: rgba(99, 102, 241, 0.1);
      color: var(--accent);
      font-weight: 600;
    }
    .td-btn.accent:hover:not(:disabled) {
      background: rgba(99, 102, 241, 0.18);
      border-color: var(--accent);
    }
    .td-btn.danger {
      color: var(--red, #f14c4c);
      border-color: rgba(241, 76, 76, 0.38);
    }
    .td-btn.danger:hover:not(:disabled) {
      background: rgba(241, 76, 76, 0.12);
      border-color: var(--red, #f14c4c);
    }
    .td-card-footer {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .td-card-footer-hint {
      font-size: 11.5px;
      color: var(--muted);
    }
    .td-card-footer-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .td-btn-primary {
      background: var(--accent);
      border: 1px solid var(--accent);
      color: #ffffff;
      border-radius: var(--radius-sm);
      padding: 5px 13px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }
    .td-btn-primary:hover:not(:disabled) {
      filter: brightness(1.08);
    }

    .td-link-btn {
      border: none;
      background: transparent;
      color: var(--accent);
      opacity: 0.8;
      font-size: 11px;
      padding: 1px 4px;
      border-radius: 4px;
      cursor: pointer;
      white-space: nowrap;
      transition: opacity 0.12s, background 0.12s;
    }
    .td-link-btn:hover {
      opacity: 1;
      background: var(--hover-bg);
    }

    /* Archive & Directories */
    .td-card {
      padding: 4px 0;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .td-list {
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .td-empty {
      padding: 28px 16px;
      text-align: center;
      color: var(--muted);
      font-size: 12.5px;
      line-height: 1.6;
      border: 1px dashed var(--border);
      border-radius: var(--radius);
    }

    .td-mini-btn {
      border: 1px solid var(--border);
      background: var(--card-bg, var(--bg, transparent));
      color: var(--vscode-foreground);
      border-radius: 5px;
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
    }
    .td-mini-btn:hover {
      color: var(--vscode-foreground);
      border-color: rgba(128, 128, 128, 0.45);
      background: var(--hover-bg);
    }
    .td-mini-btn.active {
      color: var(--accent);
      border-color: rgba(55, 148, 255, 0.28);
      background: rgba(55, 148, 255, 0.08);
      font-weight: 550;
    }
    .td-mini-btn.accent {
      color: var(--accent);
      border-color: rgba(55, 148, 255, 0.42);
      background: rgba(55, 148, 255, 0.12);
      font-weight: 600;
    }
    .td-mini-btn.accent:hover:not(:disabled) {
      border-color: var(--accent);
      background: rgba(55, 148, 255, 0.2);
    }
    .td-ghost-btn {
      border: 1px solid transparent;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.88;
      border-radius: 5px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 450;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease, border-color 0.12s ease;
    }
    .td-ghost-btn:hover:not(:disabled) {
      opacity: 1;
      background: rgba(128, 128, 128, 0.14);
    }
    .td-ghost-btn.is-configured {
      color: var(--accent);
      opacity: 0.94;
    }
    .td-ghost-btn.is-configured:hover:not(:disabled) {
      opacity: 1;
      background: rgba(55, 148, 255, 0.12);
    }
    .td-ghost-btn.is-warn:hover:not(:disabled) {
      opacity: 1;
      color: #b45309;
      background: rgba(245, 158, 11, 0.12);
    }
    html[data-theme="dark"] .td-ghost-btn.is-warn:hover:not(:disabled) {
      color: #fbbf24;
    }
    .td-ghost-btn.danger-hover:hover:not(:disabled) {
      opacity: 1;
      color: var(--red, #f14c4c);
      background: rgba(241, 76, 76, 0.08);
      border-color: transparent;
    }
    .td-mini-btn.danger {
      color: var(--red, #f14c4c);
      border-color: rgba(241, 76, 76, 0.28);
    }
    .td-mini-btn.danger:hover {
      color: var(--red);
      border-color: var(--red);
      background: var(--red-bg);
    }

    .profile-grid {
      display: grid;
      grid-template-columns: 104px 1fr;
      gap: 12px 14px;
      align-items: start;
    }

    .profile-label {
      font-size: 12px;
      color: var(--muted);
      font-weight: 500;
      padding-top: 6px;
    }

    .profile-ctrl {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .profile-ctrl .plain-input {
      flex: 1;
      min-width: 120px;
    }

    .kind-pills { display: flex; gap: 6px; flex-wrap: wrap; }
    .kind-pill {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      border-radius: var(--radius-sm);
      padding: 4px 11px;
      font-size: 12px;
      cursor: pointer;
    }
    .kind-pill.active {
      border-color: var(--accent);
      background: var(--selected-bg);
      color: var(--vscode-foreground);
      font-weight: 600;
    }
    .kind-pill:disabled { opacity: 0.5; cursor: not-allowed; }

    .proj-ai-slot {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 100%;
      padding: 2px 0 10px;
      border-bottom: 1px solid var(--border);
    }
    .proj-ai-path-line {
      display: flex;
      align-items: center;
      min-width: 0;
      width: 100%;
    }
    .proj-ai-path-line .proj-link-path-wrap {
      flex: 1 1 100%;
      min-width: 0;
    }
    .td-link-group-label {
      display: flex;
      flex-direction: column;
      gap: 1px;
      line-height: 1.25;
    }
    .td-link-group-sub,
    .td-module-group-sub {
      font-size: 11px;
      font-weight: 400;
      color: var(--muted);
      white-space: normal;
      max-width: 100%;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .td-agy-bind-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
      width: 100%;
      min-width: 0;
    }
    .td-agy-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      max-width: 100%;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid rgba(55, 148, 255, 0.35);
      background: rgba(55, 148, 255, 0.07);
      font-size: 12px;
      line-height: 1.4;
    }
    .td-agy-chip-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .td-agy-pure {
      flex-shrink: 0;
      padding: 0 5px;
      border-radius: 4px;
      background: rgba(100, 116, 139, 0.14);
      color: var(--muted);
      font-size: 10px;
      font-weight: 400;
      white-space: nowrap;
    }
    .td-agy-note {
      flex: 1 1 100%;
      min-width: 0;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--muted);
      overflow-wrap: anywhere;
    }
    .td-agy-actions {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .proj-links-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 100%;
    }
    .proj-link-row {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 2px 0 8px;
      border-bottom: 1px solid var(--border);
    }
    .proj-link-row:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }
    .proj-link-inputs {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-wrap: wrap;
    }
    .proj-link-title-input {
      width: 140px;
      flex: 0 1 140px !important;
      min-width: 100px !important;
    }
    .proj-link-path-wrap {
      position: relative;
      flex: 1 1 190px;
      min-width: 190px;
      display: flex;
      align-items: center;
    }
    .proj-link-path-wrap .proj-link-path-input {
      width: 100%;
      flex: 1 1 auto !important;
      font-family: var(--vscode-editor-font-family, monospace);
    }
    .proj-link-path-wrap:not(:focus-within):not(.is-empty) .proj-link-path-input {
      color: transparent;
      caret-color: transparent;
    }
    .proj-link-path-display {
      position: absolute;
      inset: 1px;
      display: flex;
      align-items: center;
      overflow: hidden;
      white-space: nowrap;
      pointer-events: none;
      padding: 0 8px;
      border-radius: calc(var(--radius-sm) - 1px);
      background: var(--input-bg);
      color: var(--input-fg);
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 12.5px;
      direction: ltr;
      scrollbar-width: none;
    }
    .proj-link-path-display::-webkit-scrollbar {
      display: none;
    }
    .proj-link-path-text {
      display: inline-block;
      white-space: pre;
    }
    .proj-link-path-wrap.is-empty .proj-link-path-display,
    .proj-link-path-wrap:focus-within .proj-link-path-display {
      display: none;
    }
    /* 目录路径超宽时左侧渐隐省略，未聚焦优先保留最右侧子目录 */
    .proj-link-path-wrap.is-overflow-left:not(:focus-within):not(.is-empty)::before {
      content: '…';
      position: absolute;
      left: 1px;
      top: 1px;
      bottom: 1px;
      z-index: 2;
      display: flex;
      align-items: center;
      padding: 0 3px 0 8px;
      border-radius: calc(var(--radius-sm) - 1px) 0 0 calc(var(--radius-sm) - 1px);
      background: var(--input-bg);
      box-shadow: 6px 0 8px var(--input-bg);
      color: var(--muted);
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 12.5px;
      pointer-events: none;
    }
    .proj-link-actions {
      display: flex;
      gap: 6px;
      align-items: center;
      flex-wrap: wrap;
    }

    .proj-link-scan-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 4px;
      border-top: 1px dashed var(--border);
      font-size: 11.5px;
    }
    .proj-scan-toggle {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--muted);
      cursor: pointer;
      user-select: none;
    }
    .proj-scan-toggle input { cursor: pointer; }
    .proj-scan-badges {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .ai-tool-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      padding: 1px 7px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--sidebar-bg);
      color: var(--vscode-foreground);
      white-space: nowrap;
    }
    .ai-tool-pill[data-tool="claude"] { border-color: rgba(139, 92, 246, 0.35); background: rgba(139, 92, 246, 0.1); }
    .ai-tool-pill[data-tool="antigravity"] { border-color: rgba(37, 99, 235, 0.35); background: rgba(37, 99, 235, 0.1); }
    .ai-tool-pill[data-tool="codex"] { border-color: rgba(16, 185, 129, 0.35); background: rgba(16, 185, 129, 0.1); }
    .ai-tool-pill[data-tool="cursor"] { border-color: rgba(100, 116, 139, 0.35); background: rgba(100, 116, 139, 0.1); }
    .ai-tool-pill.is-muted { opacity: 0.65; }

    /* Preserved .td-* styles used in taskDetailHtml */
    .td-ai-item-badges {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .td-parent-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 8px 12px;
      margin-bottom: 12px;
      border-radius: var(--radius-sm);
      border: 1px solid rgba(55, 148, 255, 0.32);
      background: rgba(55, 148, 255, 0.08);
      font-size: 12px;
    }
    .td-inherited-dirs-box {
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      border: 1px dashed rgba(55, 148, 255, 0.35);
      background: rgba(55, 148, 255, 0.05);
      font-size: 12px;
      margin-bottom: 8px;
    }
    .td-inherited-dir-line {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11.5px;
      color: var(--vscode-foreground);
      margin-top: 4px;
      word-break: break-all;
    }
    .td-inherited-role-tag {
      display: inline-block;
      margin-right: 6px;
      padding: 0 6px;
      border-radius: 4px;
      background: rgba(100, 116, 139, 0.1);
      color: var(--muted);
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 10.5px;
      vertical-align: 1px;
    }
    .td-inherited-role-tag.is-ai {
      background: rgba(55, 148, 255, 0.1);
      color: var(--vscode-textLink-foreground, var(--accent));
    }
    .td-child-chips {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .td-child-chip-grp {
      display: inline-flex;
      align-items: center;
      border: 1px solid rgba(55, 148, 255, 0.34);
      border-radius: 6px;
      background: rgba(55, 148, 255, 0.08);
      overflow: hidden;
    }
    .td-child-chip-btn {
      border: none;
      background: transparent;
      color: var(--vscode-textLink-foreground, var(--accent));
      font-size: 12px;
      font-weight: 500;
      padding: 4px 8px;
      cursor: pointer;
    }
    .td-child-chip-btn:hover {
      background: rgba(55, 148, 255, 0.14);
    }
    .td-child-win-btn {
      border: none;
      border-left: 1px solid rgba(55, 148, 255, 0.22);
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      padding: 4px 6px;
      cursor: pointer;
    }
    .td-child-win-btn:hover {
      color: var(--vscode-foreground);
      background: rgba(55, 148, 255, 0.14);
    }
    .td-tab-alert-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #f59e0b;
      display: inline-block;
      flex-shrink: 0;
    }

    /* Theme-level Writing Assistant Settings (活动模块 + 最近本地文件 + 快捷指令) */
    .td-assistant-wrap {
      display: flex;
      flex-direction: column;
      gap: 28px;
      padding-top: 4px;
    }
    .td-sec {
      display: flex;
      flex-direction: column;
      gap: 11px;
      min-width: 0;
    }
    .td-sec + .td-sec {
      padding-top: 24px;
      border-top: 1px solid var(--border);
    }
    .td-sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px 14px;
      flex-wrap: wrap;
    }
    .td-sec-heading {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .td-sec-title {
      font-size: 13.5px;
      font-weight: 650;
      color: var(--vscode-foreground);
      margin: 0;
    }
    .td-sec-sub {
      font-size: 11.5px;
      color: var(--muted);
    }
    .td-sec-acts {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .td-sec-switch {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      font-weight: 500;
      color: var(--vscode-foreground);
      opacity: 0.88;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
    }
    .td-sec-switch:hover {
      opacity: 1;
    }
    .td-sec-switch input {
      appearance: none;
      -webkit-appearance: none;
      position: relative;
      width: 30px;
      height: 17px;
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.32);
      border: 1px solid rgba(128, 128, 128, 0.22);
      cursor: pointer;
      margin: 0;
      flex-shrink: 0;
      transition: background 0.16s ease, border-color 0.16s ease;
    }
    .td-sec-switch input::after {
      content: '';
      position: absolute;
      top: 1px;
      left: 1px;
      width: 13px;
      height: 13px;
      border-radius: 999px;
      background: #ffffff;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
      transition: transform 0.16s ease;
    }
    .td-sec-switch input:checked {
      background: var(--accent);
      border-color: var(--accent);
    }
    .td-sec-switch input:checked::after {
      transform: translateX(13px);
    }
    .td-link-toggle {
      border: 1px solid rgba(128, 128, 128, 0.24);
      background: rgba(128, 128, 128, 0.055);
      color: var(--vscode-foreground);
      opacity: 0.84;
      font-size: 11px;
      font-weight: 450;
      padding: 2px 9px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
      transition: color 0.12s, background 0.12s, border-color 0.12s, opacity 0.14s ease;
    }
    .td-link-toggle:hover {
      opacity: 1;
      border-color: rgba(128, 128, 128, 0.45);
      background: rgba(128, 128, 128, 0.12);
    }
    .td-link-toggle.is-muted {
      color: #b45309;
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.38);
      font-weight: 550;
      opacity: 1;
    }
    html[data-theme="dark"] .td-link-toggle.is-muted {
      color: #fbbf24;
    }
    .td-link-toggle.is-muted:hover {
      background: rgba(245, 158, 11, 0.2);
      border-color: rgba(245, 158, 11, 0.56);
    }
    .advice-toolbar-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .advice-inline-chk {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      color: var(--muted);
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
    }
    .advice-inline-chk:hover {
      color: var(--vscode-foreground);
    }
    .advice-inline-chk input {
      cursor: pointer;
    }
    .advice-catalog-settings {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .advice-cat-sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .advice-cat-sec-head .advice-cat-sec-title {
      margin-bottom: 0;
    }
    .advice-cat-sec-title {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 6px;
      font-variant-numeric: tabular-nums;
    }
    .advice-cat-list {
      display: flex;
      flex-direction: column;
      gap: 0;
      border-top: 1px solid var(--border);
    }
    .advice-cat-item {
      border: none;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      background: transparent;
      padding: 10px 6px;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: background 0.12s ease;
    }
    .advice-cat-item:hover {
      background: rgba(128, 128, 128, 0.045);
    }
    .advice-cat-item.is-shelved .advice-cat-info {
      opacity: 0.68;
    }
    .advice-cat-item-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      flex-wrap: wrap;
      min-width: 0;
    }
    .advice-cat-info {
      flex: 1 1 280px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .advice-cat-acts {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      flex-shrink: 0;
      margin-left: auto;
    }
    .advice-quick-btn:not(.active) {
      color: var(--vscode-foreground);
      opacity: 0.88;
      border-color: rgba(128, 128, 128, 0.34);
      transition: opacity 0.14s ease, color 0.12s, background 0.12s, border-color 0.12s;
    }
    .advice-quick-btn:not(.active):hover {
      opacity: 1;
      border-color: rgba(128, 128, 128, 0.56);
      background: var(--hover-bg);
    }
    .advice-item-desc {
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--muted);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .advice-cat-trigger {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.09);
      padding: 1px 6px;
      border-radius: 4px;
    }
    .advice-source-tag {
      font-size: 10.5px;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.09);
      padding: 1px 6px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .advice-paused-badge {
      font-size: 10.5px;
      font-weight: 550;
      color: #b45309;
      background: rgba(245, 158, 11, 0.14);
      padding: 1px 6px;
      border-radius: 999px;
      white-space: nowrap;
    }
    html[data-theme="dark"] .advice-paused-badge {
      color: #fbbf24;
    }
    .advice-disclosure-wrap {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .advice-disclosure-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      background: rgba(128, 128, 128, 0.06);
      color: var(--vscode-foreground);
      opacity: 0.88;
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      text-align: left;
      transition: background 0.12s, opacity 0.12s, border-color 0.12s;
    }
    .advice-disclosure-btn:hover {
      opacity: 1;
      background: rgba(128, 128, 128, 0.1);
      border-color: rgba(128, 128, 128, 0.22);
    }
    .advice-disclosure-sub {
      font-size: 11px;
      font-weight: 400;
      color: var(--muted);
    }
    .advice-disclosure-body {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding-top: 2px;
    }
    .advice-rule-box {
      padding: 4px 0 2px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .advice-rule-tag {
      display: inline;
      font-size: 10.5px;
      font-weight: 600;
      padding: 0;
      margin-right: 2px;
      color: var(--accent);
    }
    .advice-rule-tag::after {
      content: ' ·';
      opacity: 0.65;
    }
    .advice-rule-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .advice-rule-input {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      color: var(--input-fg);
      border-radius: var(--radius-sm);
      padding: 5px 8px;
      font-size: 12px;
      font-family: inherit;
      line-height: 1.45;
      resize: vertical;
    }
    .advice-empty-hint {
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.5;
      padding: 6px 0;
    }

    /* 活动模块状态提示与同步提案样式 */
    .mod-health-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 7px 10px;
      border-radius: var(--radius-sm);
      background: rgba(245, 158, 11, 0.1);
      border: 1px solid rgba(245, 158, 11, 0.28);
      color: #92400e;
      font-size: 11.5px;
      line-height: 1.45;
    }
    html[data-theme="dark"] .mod-health-banner {
      color: #fbbf24;
    }
    .mod-health-banner-text {
      flex: 1 1 180px;
      min-width: 0;
    }
    .mod-health-badge {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      white-space: nowrap;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.09);
    }
    .mod-health-badge.is-warn {
      color: #b45309;
      background: rgba(245, 158, 11, 0.15);
    }
    html[data-theme="dark"] .mod-health-badge.is-warn {
      color: #fbbf24;
    }
    .mod-path-flag {
      font-size: 10px;
      color: #b45309;
      background: rgba(245, 158, 11, 0.14);
      border-radius: 4px;
      padding: 0 5px;
      flex-shrink: 0;
    }
    html[data-theme="dark"] .mod-path-flag {
      color: #fbbf24;
    }
    .mod-form-paths-empty {
      font-size: 11.5px;
      color: var(--muted);
      opacity: 0.82;
      line-height: 1.5;
    }
    .mod-inline-form-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .mod-sync-card {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 0;
    }
    .mod-sync-head {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 12.5px;
      font-weight: 600;
    }
    .mod-sync-source {
      font-size: 10.5px;
      font-weight: 500;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.09);
      border-radius: 999px;
      padding: 2px 8px;
    }
    .mod-sync-source.is-local {
      color: #b45309;
      background: rgba(245, 158, 11, 0.14);
    }
    html[data-theme="dark"] .mod-sync-source.is-local {
      color: #fbbf24;
    }
    .mod-sync-summary,
    .mod-sync-notice {
      font-size: 12px;
      color: var(--muted);
      line-height: 1.5;
    }
    .mod-sync-notice {
      color: #b45309;
    }
    html[data-theme="dark"] .mod-sync-notice {
      color: #fbbf24;
    }
    .mod-proposal-list {
      display: flex;
      flex-direction: column;
      border-top: 1px solid var(--border);
    }
    .mod-proposal-row {
      display: flex;
      align-items: flex-start;
      gap: 9px;
      padding: 11px 2px;
      border-bottom: 1px solid var(--border);
      background: transparent;
      font-size: 12px;
      line-height: 1.5;
      cursor: pointer;
    }
    .mod-proposal-row:hover {
      background: var(--hover-bg);
    }
    }
    .mod-proposal-row input[type="checkbox"] {
      margin-top: 2px;
      flex-shrink: 0;
    }
    .mod-proposal-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .mod-proposal-title {
      font-weight: 600;
      color: var(--vscode-foreground);
    }
    .mod-proposal-kind {
      font-size: 10px;
      font-weight: 600;
      border-radius: 4px;
      padding: 0 4px;
      margin-right: 4px;
      background: rgba(128, 128, 128, 0.12);
      color: var(--muted);
    }
    .mod-proposal-kind.is-add { color: #0f766e; background: rgba(13, 148, 136, 0.14); }
    .mod-proposal-kind.is-update { color: #1d4ed8; background: rgba(59, 130, 246, 0.14); }
    .mod-proposal-kind.is-archive { color: #b45309; background: rgba(245, 158, 11, 0.16); }
    html[data-theme="dark"] .mod-proposal-kind.is-add { color: #5eead4; background: rgba(45, 212, 191, 0.18); }
    html[data-theme="dark"] .mod-proposal-kind.is-update { color: #93c5fd; background: rgba(96, 165, 250, 0.2); }
    html[data-theme="dark"] .mod-proposal-kind.is-archive { color: #fcd34d; background: rgba(251, 191, 36, 0.2); }
    .mod-proposal-desc,
    .mod-proposal-paths {
      color: var(--muted);
      overflow-wrap: anywhere;
    }
    .mod-proposal-note {
      color: var(--vscode-foreground);
      opacity: 0.82;
      overflow-wrap: anywhere;
    }
    .mod-archived-toggle {
      align-self: flex-start;
      border: none;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.72;
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      padding: 3px 0;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      transition: opacity 0.12s ease;
    }
    .mod-archived-toggle:hover {
      opacity: 1;
    }
    .mod-archived-list {
      display: flex;
      flex-direction: column;
      border-top: 1px solid var(--border);
    }
    .mod-archived-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 7px 0;
      border-bottom: 1px solid var(--border);
      opacity: 0.86;
    }
    .mod-archived-info {
      flex: 1 1 200px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .recent-files-line {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: nowrap;
      min-width: 0;
      font-size: 12px;
    }
    .recent-files-path-label {
      font-size: 11.5px;
      color: var(--muted);
      flex-shrink: 0;
    }
    .recent-files-path {
      flex: 1 1 auto;
      min-width: 0;
      font-size: 11.5px;
      color: var(--vscode-foreground);
      opacity: 0.82;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    @media (max-width: 940px) {
      .mod-doc-body {
        grid-template-columns: 1fr;
        gap: 20px;
      }
      .mod-doc-paths-sec {
        padding-top: 16px;
        border-top: 1px solid var(--border);
      }
    }
    @media (max-width: 760px) {
      .td-left { width: 210px; min-width: 190px; }
      .td-right-inner { padding: 18px 20px 48px; }
    }
    @media (max-width: 640px) {
      .profile-grid { grid-template-columns: 1fr; gap: 6px; }
    }
  </style>
</head>
<body>
  <div id="app"></div>
  <div id="td-mod-ctx-menu" class="td-mod-ctx-menu hidden" role="menu"></div>
  <div id="toast" class="toast"></div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const _tdParams = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
    const VIEW_ID = (_tdParams.get('tabId') || '').trim() || 'taskDetail';
    const INITIAL_TASK_ID = (_tdParams.get('taskId') || '').trim();
    const INITIAL_SUBTAB = (_tdParams.get('subTab') || '').trim();
    const INITIAL_RETURN_NODE_ID = (_tdParams.get('returnNodeId') || '').trim();

    const MODULE_NOTE_MAX_CHARS = 4000;
    let state = { version: 2, activeTaskId: '', tasks: [] };
    let selectedTaskId = INITIAL_TASK_ID || null;
    // activeView: 'basic' | 'commands' | 'module' | 'aiSync'
    let activeView = INITIAL_SUBTAB === 'advice' ? 'module' : 'basic';
    let pendingInitialAdviceLanding = INITIAL_SUBTAB === 'advice';
    let selectedModuleId = '';
    let returnNodeId = INITIAL_RETURN_NODE_ID;
    let studioIndexClientCache = null;
    let adviceAnalysisConfig = { engine: 'claude', availableEngines: [] };
    let adviceCatalogGlobalFilter = '';
    let adviceCatalogScanning = false;
    let adviceMoreCommandsExpanded = false;
    let advicePausedExpanded = false;
    let editingUsageNoteKey = '';
    let editingUsageNoteDraft = '';
    const studyingUsageRuleKeys = new Set();
    let isComposing = false;
    let pendingDeferredRender = false;
    let persistTimer = null;
    let saveStatusText = '已自动保存';
    let isSavingNow = false;
    const draftRowCounts = {};
    const agyProjectsByTask = {};
    const agyProjectsRequested = new Set();
    const modulesHealthByTaskId = {};
    let modulesHealthRequestKey = '';
    let modulesHealthRequestedAt = 0;
    let modulePasteOpen = false;
    let modulePasteDraft = '';
    let moduleSyncState = null;
    let staleModulesExpanded = false;
    let archivedModulesExpanded = false;
    let ctxMenuModuleId = '';
    let ctxMenuSubMode = 'main';
    let ctxMenuSearchQuery = '';
    let ctxMenuAnchor = { x: 0, y: 0 };
    let backdropRafId = 0;
    let lastModNoteLen = 0;

    ${SHARED_UTILS_JS}

    function makeLinkId() {
      return 'proj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }

    function makeModuleId() {
      return 'mod_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }

    function getTaskMainRootPath(task) {
      const aiLink = task && Array.isArray(task.projectLinks)
        ? (task.projectLinks.find(l => l && l.role === 'ai' && l.path) || task.projectLinks[0])
        : null;
      const raw = String((aiLink && aiLink.path) || (task && task.projectPath) || '').trim();
      return raw.replace(/[\\/]+$/, '');
    }

    function shortenModuleFormPath(task, raw) {
      const p = String(raw || '').trim();
      if (!p) return '';
      const mainRoot = getTaskMainRootPath(task);
      let rel = p;
      if (mainRoot && (p === mainRoot || p.startsWith(mainRoot + '/') || p.startsWith(mainRoot + '\\\\'))) {
        rel = p.slice(mainRoot.length).replace(/^[\\/]+/, '') || getPathBasenameClient(p);
      }
      const parts = rel.split(/[\\/]+/).filter(Boolean);
      const shortRel = parts.length > 2 ? parts.slice(-2).join('/') : rel;
      return shortRel.length > 36 ? ('…' + shortRel.slice(-35)) : shortRel;
    }

    function mergeModulePathsFromText(mod, text) {
      if (!mod) return 0;
      if (!Array.isArray(mod.paths)) mod.paths = [];
      const incoming = String(text || '')
        .split(/\\r?\\n/)
        .map(x => x.trim().replace(/^(['"])(.*)\\1$/, '$2').trim())
        .filter(Boolean);
      const seen = new Set(mod.paths);
      let added = 0;
      for (const p of incoming) {
        if (seen.has(p)) continue;
        seen.add(p);
        mod.paths.push(p);
        added += 1;
      }
      return added;
    }

    function formatModuleLastUsedLabel(iso) {
      if (!iso) return '还没用过';
      const t = Date.parse(iso);
      if (!isFinite(t)) return '还没用过';
      const d = new Date(t);
      const pad = n => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function getTaskModules(task) {
      return Array.isArray(task && task.activeModules) ? task.activeModules.filter(m => m && m.id && m.name) : [];
    }

    function partitionTaskModules(task) {
      const modules = getTaskModules(task);
      const now = Date.now();
      const activeMods = modules
        .filter(m => m.status !== 'archived' && !isModuleStaleClient(m, now))
        .sort((a, b) => getModuleLastUsedMsClient(b) - getModuleLastUsedMsClient(a));
      const staleMods = modules
        .filter(m => m.status !== 'archived' && isModuleStaleClient(m, now))
        .sort((a, b) => getModuleLastUsedMsClient(b) - getModuleLastUsedMsClient(a));
      const archivedMods = modules.filter(m => m.status === 'archived');
      return { modules, activeMods, staleMods, archivedMods };
    }

    function resolveSelectedModule(task) {
      const { modules, activeMods, staleMods, archivedMods } = partitionTaskModules(task);
      if (selectedModuleId) {
        const hit = modules.find(m => m.id === selectedModuleId);
        if (hit) return hit;
      }
      const fallback = activeMods[0] || staleMods[0] || archivedMods[0] || null;
      selectedModuleId = fallback ? fallback.id : '';
      return fallback;
    }

    function getModulesHealth(task) {
      return task ? (modulesHealthByTaskId[task.id] || null) : null;
    }

    function maybeRequestModulesHealth(task, force) {
      if (!task) return;
      const mods = getTaskModules(task);
      const activeMods = mods.filter(m => m.status !== 'archived');
      if (activeMods.length === 0) return;
      const sig = JSON.stringify({
        t: task.id,
        m: mods.map(m => ({ id: m.id, s: m.status, p: m.paths || [] })),
        p: task.projectPath || '',
        l: task.projectLinks || [],
        sa: task.modulesLastSyncedAt || '',
        sc: task.modulesLastSyncedCommit || '',
        d: (Array.isArray(task.dialogs) ? task.dialogs : []).filter(d => d && d.archived).map(d => d.id + ':' + (d.archivedAt || d.lastActiveAt || 0)).join(',')
      });
      const now = Date.now();
      if (!force && modulesHealthRequestKey === sig && now - modulesHealthRequestedAt < 10000) return;
      modulesHealthRequestKey = sig;
      modulesHealthRequestedAt = now;
      vscode.postMessage({ type: 'checkTaskModulesHealth', taskId: task.id });
    }

    function isContextMenuOpen() {
      const menu = document.getElementById('td-mod-ctx-menu');
      return Boolean(menu && !menu.classList.contains('hidden'));
    }

    function hideModuleContextMenu() {
      ctxMenuModuleId = '';
      ctxMenuSubMode = 'main';
      ctxMenuSearchQuery = '';
      const menu = document.getElementById('td-mod-ctx-menu');
      if (menu) {
        menu.classList.add('hidden');
        menu.innerHTML = '';
      }
      if (pendingDeferredRender && !isTextInputFocused()) {
        pendingDeferredRender = false;
        render();
      }
    }

    function getMovableTargetTasks(sourceTask) {
      const all = Array.isArray(state.tasks) ? state.tasks : [];
      const others = all.filter(t => t && !t.archived && (!sourceTask || t.id !== sourceTask.id));
      if (others.length === 0) return [];
      const byId = new Map(others.map(t => [t.id, t]));
      const childrenByParent = new Map();
      const roots = [];
      for (const t of others) {
        const pid = t.parentTaskId || '';
        if (pid && byId.has(pid)) {
          if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
          childrenByParent.get(pid).push(t);
        } else {
          roots.push(t);
        }
      }
      const ordered = [];
      const pushTask = (t, indent) => {
        const activeModCount = getTaskModules(t).filter(m => m.status !== 'archived').length;
        const isParentOfSource = Boolean(sourceTask && sourceTask.parentTaskId && sourceTask.parentTaskId === t.id);
        const isChildOfSource = Boolean(sourceTask && t.parentTaskId === sourceTask.id);
        ordered.push({
          task: t,
          indent,
          isParentOfSource,
          isChildOfSource,
          activeModCount
        });
      };
      // 与当前主题直接相关的父/子主题排在最前，方便主主题与子主题间就近归类
      const isRelatedRoot = (t) => Boolean(
        sourceTask && (
          (sourceTask.parentTaskId && sourceTask.parentTaskId === t.id) ||
          t.parentTaskId === sourceTask.id
        )
      );
      const sortedRoots = [
        ...roots.filter(isRelatedRoot),
        ...roots.filter(r => !isRelatedRoot(r))
      ];
      for (const r of sortedRoots) {
        pushTask(r, false);
        const kids = childrenByParent.get(r.id) || [];
        for (const k of kids) pushTask(k, true);
      }
      return ordered;
    }

    function renderMoveTargetListItemsHtml(sourceTask, moduleId, query) {
      const entries = getMovableTargetTasks(sourceTask);
      const q = String(query || '').trim().toLowerCase();
      const filtered = q
        ? entries.filter(e => String(e.task.title || '').toLowerCase().includes(q))
        : entries;
      if (filtered.length === 0) {
        return '<div class="td-mod-ctx-empty">' + (q ? '没有匹配的主题' : '暂无其他可移入的主题') + '</div>';
      }
      return filtered.map(entry => {
        const t = entry.task;
        const title = t.title || '未命名主题';
        const label = entry.indent ? ('↳ ' + title) : title;
        let hint = entry.activeModCount > 0 ? (entry.activeModCount + ' 个模块') : '暂无模块';
        if (entry.isParentOfSource) hint = '主主题';
        else if (entry.isChildOfSource) hint = '子主题';
        return '<button type="button" class="td-mod-ctx-item' + (entry.indent ? ' is-sub-theme' : '') + '" data-action="move-active-module-to-task" data-module-id="' + escapeHtml(moduleId) + '" data-target-task-id="' + escapeHtml(t.id) + '" title="移到「' + escapeHtml(title) + '」">' +
          '<span class="td-mod-ctx-item-label">' + escapeHtml(label) + '</span>' +
          '<span class="td-mod-ctx-item-hint">' + escapeHtml(hint) + '</span>' +
        '</button>';
      }).join('');
    }

    function positionModuleContextMenu(menu, x, y) {
      const vw = window.innerWidth || 800;
      const vh = window.innerHeight || 600;
      const rect = menu.getBoundingClientRect();
      const width = Math.max(184, rect.width || 184);
      const height = Math.max(88, rect.height || 110);
      const left = Math.max(8, Math.min(x, vw - width - 8));
      const top = Math.max(8, Math.min(y, vh - height - 8));
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
    }

    function refreshMoveTargetSublistOnly() {
      const sublist = document.getElementById('td-mod-ctx-sublist');
      const task = resolveTargetTask();
      if (!sublist || !task || !ctxMenuModuleId) return;
      sublist.innerHTML = renderMoveTargetListItemsHtml(task, ctxMenuModuleId, ctxMenuSearchQuery);
      const menu = document.getElementById('td-mod-ctx-menu');
      if (menu && !menu.classList.contains('hidden')) {
        positionModuleContextMenu(menu, ctxMenuAnchor.x, ctxMenuAnchor.y);
      }
    }

    function openModuleContextMenu(x, y, moduleId, subMode) {
      const task = resolveTargetTask();
      if (!task || !moduleId) return;
      const mod = getTaskModules(task).find(m => m.id === moduleId);
      if (!mod) return;
      const menu = document.getElementById('td-mod-ctx-menu');
      if (!menu) return;
      ctxMenuModuleId = mod.id;
      ctxMenuSubMode = subMode === 'move-task' ? 'move-task' : 'main';
      if (typeof x === 'number' && typeof y === 'number') {
        ctxMenuAnchor = { x, y };
      }
      const isArch = mod.status === 'archived';
      const targetTasks = getMovableTargetTasks(task);
      const hasMoveTargets = targetTasks.length > 0;
      if (ctxMenuSubMode === 'move-task') {
        ctxMenuSearchQuery = '';
        const showSearch = targetTasks.length >= 6;
        menu.innerHTML =
          '<button type="button" class="td-mod-ctx-item is-back" data-action="back-module-ctx-menu" data-module-id="' + escapeHtml(mod.id) + '">' +
            '<span class="td-mod-ctx-item-label">‹ 返回模块菜单</span>' +
            '<span class="td-mod-ctx-item-hint">移到其他主题</span>' +
          '</button>' +
          '<div class="td-mod-ctx-sep"></div>' +
          (showSearch
            ? '<div class="td-mod-ctx-search-wrap"><input id="td-mod-ctx-search" class="td-mod-ctx-search" type="text" placeholder="搜索目标主题…" autocomplete="off" /></div>'
            : '') +
          '<div id="td-mod-ctx-sublist" class="td-mod-ctx-sublist">' +
            renderMoveTargetListItemsHtml(task, mod.id, '') +
          '</div>';
      } else {
        menu.innerHTML =
          (!isArch
            ? '<button type="button" class="td-mod-ctx-item" data-action="module-write-draft" data-module-id="' + escapeHtml(mod.id) + '"><span class="td-mod-ctx-item-label">用此模块新建草稿</span></button>'
            : '') +
          '<button type="button" class="td-mod-ctx-item" data-action="open-move-module-submenu" data-module-id="' + escapeHtml(mod.id) + '"' + (hasMoveTargets ? '' : ' disabled title="目前没有其他未归档主题可移入"') + '>' +
            '<span class="td-mod-ctx-item-label">移到其他主题</span>' +
            '<span class="td-mod-ctx-item-hint">' + (hasMoveTargets ? '▸' : '暂无其他主题') + '</span>' +
          '</button>' +
          (isArch
            ? '<button type="button" class="td-mod-ctx-item" data-action="restore-active-module" data-module-id="' + escapeHtml(mod.id) + '"><span class="td-mod-ctx-item-label">恢复启用</span></button>'
            : '<button type="button" class="td-mod-ctx-item" data-action="archive-active-module" data-module-id="' + escapeHtml(mod.id) + '"><span class="td-mod-ctx-item-label">归档此模块</span></button>') +
          '<div class="td-mod-ctx-sep"></div>' +
          '<button type="button" class="td-mod-ctx-item danger" data-action="delete-active-module" data-module-id="' + escapeHtml(mod.id) + '"><span class="td-mod-ctx-item-label">删除此模块</span></button>';
      }
      menu.classList.remove('hidden');
      positionModuleContextMenu(menu, ctxMenuAnchor.x, ctxMenuAnchor.y);
      if (ctxMenuSubMode === 'move-task') {
        const searchEl = document.getElementById('td-mod-ctx-search');
        if (searchEl) requestAnimationFrame(() => searchEl.focus());
      }
    }

    function syncModuleNoteEditorDom(forceFullResize) {
      const ta = document.getElementById('mod-note-textarea');
      const bd = document.getElementById('mod-note-backdrop');
      if (!ta || !bd) return;
      const val = String(ta.value || '');
      updateEditorBackdropIncremental(bd, val, null);
      const minH = 168;
      const prevLen = lastModNoteLen;
      lastModNoteLen = val.length;
      const needShrink = forceFullResize || val.length < prevLen || !ta.style.height;
      if (needShrink) {
        ta.style.height = 'auto';
        const nextH = Math.max(minH, ta.scrollHeight + 4);
        ta.style.height = nextH + 'px';
        bd.style.height = nextH + 'px';
      } else if (ta.scrollHeight + 4 > ta.clientHeight) {
        const nextH = Math.max(minH, ta.scrollHeight + 4);
        ta.style.height = nextH + 'px';
        bd.style.height = nextH + 'px';
      }
      const cntEl = document.getElementById('mod-note-char-count');
      if (cntEl) cntEl.textContent = val.length + ' / ' + MODULE_NOTE_MAX_CHARS + ' 字';
    }

    function scheduleModuleNoteBackdropSync() {
      if (backdropRafId) return;
      backdropRafId = requestAnimationFrame(() => {
        backdropRafId = 0;
        syncModuleNoteEditorDom(false);
      });
    }

    function applyModuleMarkdownFormat(ta, fmt) {
      if (!ta) return;
      const val = String(ta.value || '');
      const start = typeof ta.selectionStart === 'number' ? ta.selectionStart : val.length;
      const end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : val.length;
      const selected = val.slice(start, end);
      if (fmt === 'bold' || fmt === 'code') {
        const marker = fmt === 'bold' ? '**' : '\`';
        const inner = selected || (fmt === 'bold' ? '重点约定' : '示例');
        ta.value = val.slice(0, start) + marker + inner + marker + val.slice(end);
        const s = start + marker.length;
        ta.focus();
        ta.setSelectionRange(s, s + inner.length);
      } else if (fmt === 'heading') {
        const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
        const alreadyH2 = val.slice(lineStart, lineStart + 3) === '## ';
        const nextPrefix = alreadyH2 ? '' : '## ';
        ta.value = val.slice(0, lineStart) + nextPrefix + val.slice(lineStart);
        const pos = start + nextPrefix.length;
        ta.focus();
        ta.setSelectionRange(pos, pos);
      } else if (fmt === 'task') {
        const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
        let lineEnd = val.indexOf('\\n', start);
        if (lineEnd === -1) lineEnd = val.length;
        const line = val.slice(lineStart, lineEnd);
        let nextLine = line;
        if (/^(\\s*)[-*]\\s+\\[ \\]\\s/.test(line)) nextLine = line.replace(/^(\\s*)[-*]\\s+\\[ \\]\\s/, '$1- [x] ');
        else if (/^(\\s*)[-*]\\s+\\[[xX]\\]\\s/.test(line)) nextLine = line.replace(/^(\\s*)[-*]\\s+\\[[xX]\\]\\s/, '$1- [ ] ');
        else nextLine = '- [ ] ' + line;
        ta.value = val.slice(0, lineStart) + nextLine + val.slice(lineEnd);
        const pos = lineStart + nextLine.length;
        ta.focus();
        ta.setSelectionRange(pos, pos);
      }
      applyEditFromInput(ta);
      scheduleModuleNoteBackdropSync();
      schedulePersist(350);
    }

    function renderModuleSyncCardHtml(task) {
      const st = moduleSyncState;
      if (!st || st.taskId !== task.id) {
        return '<div class="mod-doc-empty-stage">' +
          '<div class="mod-doc-empty-title">AI 整理模块建议</div>' +
          '<div class="mod-doc-empty-sub">扫描当前目录、近期提交与对话，整理出可勾选的新增、更新或归档建议，确认后才会写入活动模块。</div>' +
          '<div class="mod-doc-empty-acts">' +
            '<button type="button" class="td-btn-primary" data-action="ai-sync-modules">开始扫描整理</button>' +
          '</div>' +
        '</div>';
      }
      if (st.loading) {
        return '<div class="mod-sync-card">' +
          '<div class="mod-sync-head"><span>正在扫描目录、文件与近期变化并整理模块建议…</span><span class="mod-sync-source">请稍候</span></div>' +
          '<div class="mod-sync-summary">不会改动现有模块，只会给出可勾选的建议。</div>' +
        '</div>';
      }
      if (!st.ok) {
        return '<div class="mod-sync-card">' +
          '<div class="mod-sync-head"><span>整理模块建议没成功</span></div>' +
          '<div class="mod-sync-summary">原因：' + escapeHtml(st.error || '未知错误') + '。可以稍后重试，或点左栏「＋ 新建」手动创建。</div>' +
          '<div class="mod-inline-form-actions">' +
            '<button type="button" class="td-mini-btn" data-action="ai-sync-modules">重新扫描</button>' +
            '<button type="button" class="td-mini-btn" data-action="dismiss-module-sync">收起</button>' +
          '</div>' +
        '</div>';
      }
      const result = st.result || { source: 'local', proposals: [] };
      const proposals = Array.isArray(result.proposals) ? result.proposals : [];
      const isAi = result.source === 'cli';
      const sourceLabel = isAi ? ('AI 结论' + (result.engineLabel ? ' · ' + result.engineLabel : '')) : '本地规则整理（未用 AI）';
      const noticeHtml = result.fallbackNotice ? '<div class="mod-sync-notice">' + escapeHtml(result.fallbackNotice) + '</div>' : '';
      const mainRoot = getTaskMainRootPath(task);
      const shortenProposalPath = (raw) => {
        const p = String(raw || '').trim();
        if (!p) return '';
        if (mainRoot && (p === mainRoot || p.startsWith(mainRoot + '/') || p.startsWith(mainRoot + '\\\\'))) {
          const rel = p.slice(mainRoot.length).replace(/^[\\/]+/, '');
          return rel || getPathBasenameClient(p);
        }
        const parts = p.split(/[\\/]+/).filter(Boolean);
        return parts.length > 2 ? parts.slice(-2).join('/') : p;
      };
      if (proposals.length === 0) {
        return '<div class="mod-sync-card">' +
          (result.summary ? '<div class="mod-sync-summary">' + escapeHtml(result.summary) + '</div>' : '') +
          noticeHtml +
          '<div class="mod-sync-summary">当前模块和文件夹已经对得上，没有需要调整的地方。</div>' +
          '<div class="mod-inline-form-actions"><button type="button" class="td-mini-btn" data-action="dismiss-module-sync">返回模块</button></div>' +
        '</div>';
      }
      const rows = proposals.map((p, idx) => {
        const checked = st.selected.has(idx);
        const kindLabel = p.kind === 'add' ? '新增' : (p.kind === 'update' ? '更新' : '归档');
        const existingMod = (p.kind !== 'add' && p.moduleId) ? getTaskModules(task).find(m => m.id === p.moduleId) : null;
        const title = p.name || (existingMod ? existingMod.name : '未命名模块');
        const descParts = [];
        if (p.description) descParts.push(p.description);
        if (p.reason) descParts.push(p.reason);
        const pathPrefix = p.kind === 'update' ? '保留文件：' : '包含文件：';
        const fullPathsTip = Array.isArray(p.paths) ? p.paths.join('\\n') : '';
        const hasNoPaths = p.kind !== 'archive' && Array.isArray(p.paths) && p.paths.length === 0;
        const pathsText = p.kind !== 'archive' && Array.isArray(p.paths) && p.paths.length > 0
          ? (pathPrefix + p.paths.map(shortenProposalPath).join('、'))
          : (hasNoPaths && p.contextNote ? '不绑定具体文件（纯概念说明）' : '');
        return '<label class="mod-proposal-row">' +
          '<input type="checkbox" data-sync-proposal-idx="' + idx + '"' + (checked ? ' checked' : '') + ' />' +
          '<span class="mod-proposal-body">' +
            '<span class="mod-proposal-title"><span class="mod-proposal-kind is-' + escapeHtml(p.kind) + '">' + kindLabel + '</span>' + escapeHtml(title) + '</span>' +
            (descParts.length > 0 ? '<span class="mod-proposal-desc">' + escapeHtml(descParts.join(' · ')) + '</span>' : '') +
            (p.contextNote ? '<span class="mod-proposal-note">模块说明：' + escapeHtml(p.contextNote) + '</span>' : '') +
            (pathsText ? '<span class="mod-proposal-paths" title="' + escapeHtml(fullPathsTip) + '">' + escapeHtml(pathsText) + '</span>' : '') +
          '</span>' +
        '</label>';
      }).join('');
      const selectedCount = st.selected.size;
      const summaryLead = result.summary
        ? (escapeHtml(result.summary) + '；勾选要采纳的建议，点确认后才会更新模块。')
        : '勾选需要采纳的建议，点下方确认后才会更新模块。';
      return '<div class="mod-sync-card">' +
        '<div class="mod-sync-summary">' + summaryLead + '</div>' +
        noticeHtml +
        '<div class="mod-proposal-list">' + rows + '</div>' +
        '<div class="mod-inline-form-actions">' +
          '<button type="button" class="td-btn-primary" data-action="apply-module-sync-proposals"' + (selectedCount === 0 ? ' disabled' : '') + '>按勾选更新模块（' + selectedCount + '）</button>' +
          '<button type="button" class="td-mini-btn" data-action="dismiss-module-sync">取消</button>' +
        '</div>' +
      '</div>';
    }

    function renderModuleWorkspaceHtml(task) {
      const health = getModulesHealth(task);
      const mod = resolveSelectedModule(task);
      if (!mod) {
        return '<div class="mod-doc-empty-stage">' +
          '<div class="mod-doc-empty-title">还没有活动模块</div>' +
          '<div class="mod-doc-empty-sub">把长期维护的功能、边界或机制写成模块说明，写草稿时选中即可自动带给 AI。</div>' +
          '<div class="mod-doc-empty-acts">' +
            '<button type="button" class="td-btn-primary" data-action="add-active-module">＋ 新建活动模块</button>' +
            '<button type="button" class="td-mini-btn" data-action="ai-sync-modules">✨ AI 整理建议</button>' +
          '</div>' +
        '</div>';
      }
      const isArchived = mod.status === 'archived';
      const isStale = !isArchived && isModuleStaleClient(mod, Date.now());
      const modH = health && health.moduleHealth ? health.moduleHealth[mod.id] : null;
      const modMissing = modH && Array.isArray(modH.missingPaths) ? modH.missingPaths : [];
      const missingSet = new Set(modMissing);
      const paths = Array.isArray(mod.paths) ? mod.paths : [];
      const noteText = String(mod.contextNote || '');
      const healthBannerHtml = modMissing.length > 0
        ? '<div class="mod-health-banner" id="mod-health-banner">' +
            '<span class="mod-health-banner-text">当前模块有 ' + modMissing.length + ' 处关联文件失效，可在关联文件列表中移除或重新选择。</span>' +
            '<button type="button" class="td-mini-btn" data-action="ai-sync-modules">去 AI 整理修复</button>' +
          '</div>'
        : '';
      const pathsListHtml = paths.length > 0
        ? '<div class="mod-doc-paths-list">' + paths.map((p, pIdx) => {
            const isBad = missingSet.has(p);
            const shortPath = shortenModuleFormPath(task, p);
            return '<div class="mod-doc-path-row' + (isBad ? ' is-invalid' : '') + '" data-path-idx="' + pIdx + '">' +
              '<div class="mod-doc-path-main">' +
                '<span class="mod-doc-path-text" title="' + escapeHtml(p) + '">' + escapeHtml(shortPath || p) + '</span>' +
                (isBad ? '<span class="mod-path-flag">失效</span>' : '') +
              '</div>' +
              '<button type="button" class="td-ghost-btn danger-hover" data-action="remove-module-path" data-module-id="' + escapeHtml(mod.id) + '" data-path-idx="' + pIdx + '" title="从这个模块里移除这项（不影响电脑里的真实文件）">移除</button>' +
            '</div>';
          }).join('') + '</div>'
        : '<div class="mod-form-paths-empty">暂未关联文件或文件夹。纯概念或流程模块可留空，写草稿时仍会自动附带模块说明。</div>';

      const icoPencil = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.8l2 2-7.4 7.4-2.6.6.6-2.6 7.4-7.4z"/></svg>';

      const useCnt = typeof mod.useCount === 'number' && mod.useCount > 0 ? Math.floor(mod.useCount) : 0;
      return '<div class="mod-doc" data-active-module-doc="' + escapeHtml(mod.id) + '">' +
        '<div class="mod-doc-head">' +
          '<div class="mod-doc-head-row">' +
            '<div class="mod-doc-title-wrap" title="点击直接修改模块名称">' +
              '<input id="mod-title-input" class="mod-doc-title-input" type="text" maxlength="24" data-module-id="' + escapeHtml(mod.id) + '" value="' + escapeHtml(mod.name || '') + '" placeholder="输入活动模块名称，例如：草稿箱、核心交互规范" />' +
              '<button type="button" class="mod-doc-title-edit-ico" data-action="focus-module-title" title="重命名此模块" aria-label="重命名此模块">' + icoPencil + '</button>' +
            '</div>' +
            '<div class="mod-doc-actions">' +
              '<span id="td-save-status" class="td-save-status ' + (isSavingNow ? 'saving' : '') + '">' + escapeHtml(saveStatusText) + '</span>' +
              (isArchived
                ? '<button type="button" class="td-btn-primary" data-action="restore-active-module" data-module-id="' + escapeHtml(mod.id) + '">恢复启用</button>'
                : '<button type="button" class="td-btn-primary" data-action="module-write-draft" data-module-id="' + escapeHtml(mod.id) + '" title="用这个模块新建一条草稿">用此模块新建草稿</button>' +
                  '<button type="button" class="td-ghost-btn" data-action="archive-active-module" data-module-id="' + escapeHtml(mod.id) + '">归档</button>') +
              '<button type="button" class="td-ghost-btn" data-action="open-module-ctx-menu" data-module-id="' + escapeHtml(mod.id) + '" title="更多操作（移到其他主题、删除此模块）" aria-label="更多操作">···</button>' +
            '</div>' +
          '</div>' +
          '<div class="mod-doc-meta">' +
            (isArchived ? '<span class="mod-health-badge">已归档</span>' : '') +
            (isStale ? '<span class="mod-health-badge">近期少用</span>' : '') +
            (useCnt > 0 ? '<span class="mod-use-count">已用 ' + useCnt + ' 次</span><span>·</span>' : '') +
            '<span>最近使用：' + escapeHtml(formatModuleLastUsedLabel(mod.lastUsedAt)) + '</span>' +
            '<span>·</span>' +
            '<span>' + (paths.length > 0 ? (paths.length + ' 个关联文件') : '纯概念说明') + '</span>' +
            (modMissing.length > 0 ? '<span class="mod-health-badge is-warn">' + modMissing.length + ' 处失效</span>' : '') +
          '</div>' +
        '</div>' +
        healthBannerHtml +
        '<div class="mod-doc-body">' +
          '<section class="mod-doc-editor-sec">' +
            '<div class="mod-doc-editor-bar">' +
              '<div class="mod-doc-editor-label">' +
                '<span class="mod-doc-editor-title">模块说明</span>' +
              '</div>' +
              '<div class="mod-md-tools">' +
                '<button type="button" class="mod-md-tool-btn" data-action="mod-md-fmt" data-fmt="heading" title="插入小标题">小标题</button>' +
                '<button type="button" class="mod-md-tool-btn" data-action="mod-md-fmt" data-fmt="bold" title="加粗选中文字 (Cmd/Ctrl+B)">加粗</button>' +
                '<button type="button" class="mod-md-tool-btn" data-action="mod-md-fmt" data-fmt="task" title="插入或勾选待办 (Cmd/Ctrl+L)">待办</button>' +
                '<button type="button" class="mod-md-tool-btn" data-action="mod-md-fmt" data-fmt="code" title="高亮标出关键词或文件 (Cmd/Ctrl+E)">标重点</button>' +
                '<span class="mod-md-sep" aria-hidden="true"></span>' +
                '<span id="mod-note-char-count" class="mod-note-count">' + noteText.length + ' / ' + MODULE_NOTE_MAX_CHARS + ' 字</span>' +
              '</div>' +
            '</div>' +
            '<div class="mod-md-surface">' +
              '<div class="doc-stage">' +
                '<div id="mod-note-backdrop" class="doc-backdrop" aria-hidden="true"></div>' +
                '<textarea id="mod-note-textarea" class="doc-textarea" data-md-editor="true" data-module-id="' + escapeHtml(mod.id) + '" maxlength="' + MODULE_NOTE_MAX_CHARS + '" placeholder="写下这个模块的背景、边界，或提醒 AI 要注意的约定…&#10;&#10;支持 # 小标题、**加粗**、- 列表、- [ ] 待办，全程自动保存">' + escapeHtml(noteText) + '</textarea>' +
              '</div>' +
            '</div>' +
            '<div class="mod-doc-editor-foot">选用此模块写草稿时自动发给 AI</div>' +
          '</section>' +
          '<section class="mod-doc-paths-sec">' +
            '<div class="mod-doc-paths-head">' +
              '<div class="mod-doc-paths-heading">' +
                '<h3 class="mod-doc-paths-title">关联文件与文件夹</h3>' +
                '<span class="td-sec-sub">选填</span>' +
              '</div>' +
            '</div>' +
            '<div class="mod-doc-paths-acts">' +
              '<button type="button" class="td-mini-btn" data-action="pick-module-files" title="从电脑里挑选具体文件">＋ 选文件</button>' +
              '<button type="button" class="td-mini-btn" data-action="pick-module-folders" title="从电脑里挑选文件夹">＋ 选文件夹</button>' +
              '<button type="button" class="mod-doc-sub-btn" data-action="toggle-module-paste-paths" aria-expanded="' + (modulePasteOpen ? 'true' : 'false') + '">' + (modulePasteOpen ? '收起粘贴框' : '粘贴文件位置') + '</button>' +
              (paths.length > 0
                ? '<button type="button" class="mod-doc-sub-btn" data-action="refresh-modules-health" title="检查各关联文件与文件夹是否仍然存在">核对失效文件</button>'
                : '') +
            '</div>' +
            (modulePasteOpen
              ? '<div class="mod-doc-paste-box">' +
                  '<textarea id="mod-paste-paths" placeholder="每行粘贴一条文件或文件夹位置，点下方「加入列表」合并">' + escapeHtml(modulePasteDraft) + '</textarea>' +
                  '<button type="button" class="td-btn-primary" data-action="confirm-paste-module-paths" data-module-id="' + escapeHtml(mod.id) + '">加入列表</button>' +
                '</div>'
              : '') +
            pathsListHtml +
          '</section>' +
        '</div>' +
      '</div>';
    }

    function renderLeftSidebarHtml(task) {
      const canReturnToNode = Boolean(
        returnNodeId &&
        Array.isArray(task.nodes) &&
        task.nodes.some(n => n && n.id === returnNodeId)
      );
      const health = getModulesHealth(task);
      const { activeMods, staleMods, archivedMods } = partitionTaskModules(task);
      const missingCount = health && Array.isArray(health.missingPaths) ? health.missingPaths.length : 0;
      const hasModuleAlert = Boolean(health && health.hasChanges && missingCount > 0);
      const isSyncing = Boolean(moduleSyncState && moduleSyncState.loading && moduleSyncState.taskId === task.id);

      const renderModNavItem = (mod, opts) => {
        const isSel = activeView === 'module' && selectedModuleId === mod.id;
        const isArch = Boolean(opts && opts.archived);
        const h = health && health.moduleHealth ? health.moduleHealth[mod.id] : null;
        const modMissingCnt = h && Array.isArray(h.missingPaths) ? h.missingPaths.length : 0;
        const pathCnt = Array.isArray(mod.paths) ? mod.paths.length : 0;
        const navUseCnt = typeof mod.useCount === 'number' && mod.useCount > 0 ? Math.floor(mod.useCount) : 0;
        const baseSub = pathCnt > 0 ? (pathCnt + ' 个关联文件') : '纯概念说明';
        const subText = navUseCnt > 0 ? ('已用 ' + navUseCnt + ' 次 · ' + baseSub) : baseSub;
        return '<div class="td-mod-nav-item' + (isSel ? ' is-active' : '') + (isArch ? ' is-archived' : '') + '" role="button" tabindex="0" data-action="select-active-module" data-module-id="' + escapeHtml(mod.id) + '" title="' + escapeHtml(mod.name) + '">' +
          '<div class="td-mod-nav-row1">' +
            '<span class="td-mod-nav-name">' + escapeHtml(mod.name) + '</span>' +
            (modMissingCnt > 0 ? '<span class="td-mod-alert-dot" aria-label="' + modMissingCnt + ' 处路径失效" title="' + modMissingCnt + ' 处路径失效"></span>' : '') +
          '</div>' +
          '<div class="td-mod-nav-sub">' + escapeHtml(subText) + '</div>' +
          '<button type="button" class="td-mod-nav-more" data-action="open-module-ctx-menu" data-module-id="' + escapeHtml(mod.id) + '" title="更多操作（右键模块同样可用）" aria-label="更多操作">···</button>' +
        '</div>';
      };

      const activeListHtml = activeMods.length > 0
        ? activeMods.map(m => renderModNavItem(m)).join('')
        : '<div class="td-left-empty">' +
            '<span>' + (staleMods.length > 0 ? '近期暂无常用模块，可展开下方「近期少用」或新建。' : '还没有活动模块') + '</span>' +
            '<button type="button" class="td-mini-btn" data-action="add-active-module">＋ 新建第一个模块</button>' +
          '</div>';

      const staleDrawerHtml = staleMods.length > 0
        ? '<div class="td-left-drawer-group">' +
            '<button type="button" class="td-left-drawer-toggle" data-action="toggle-stale-modules">' + (staleModulesExpanded ? '▾ ' : '▸ ') + '近期少用（' + staleMods.length + '）</button>' +
            (staleModulesExpanded ? staleMods.map(m => renderModNavItem(m, { stale: true })).join('') : '') +
          '</div>'
        : '';

      const archivedDrawerHtml = archivedMods.length > 0
        ? '<div class="td-left-drawer-group">' +
            '<button type="button" class="td-left-drawer-toggle" data-action="toggle-archived-modules">' + (archivedModulesExpanded ? '▾ ' : '▸ ') + '已归档（' + archivedMods.length + '）</button>' +
            (archivedModulesExpanded ? archivedMods.map(m => renderModNavItem(m, { archived: true })).join('') : '') +
          '</div>'
        : '';

      return '<aside class="td-left" aria-label="主题设置导航">' +
        '<div class="td-left-top">' +
          (canReturnToNode ? '<button type="button" class="td-return-link" data-action="return-to-node" title="保存设置并回到刚才正在编辑的草稿">← 回到刚才草稿</button>' : '') +
          '<div class="td-left-identity">' +
            '<span class="td-task-heading" title="' + escapeHtml(task.title || '未命名主题') + '">' + escapeHtml(task.title || '未命名主题') + '</span>' +
          '</div>' +
        '</div>' +
        '<nav class="td-left-nav" role="tablist" aria-label="主题通用配置">' +
          '<button type="button" class="td-nav-item' + (activeView === 'basic' ? ' is-active' : '') + '" data-action="select-td-view" data-td-target="basic" role="tab" aria-selected="' + (activeView === 'basic' ? 'true' : 'false') + '"><svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.4A1.4 1.4 0 0 1 3.9 3h2.8l1.2 1.4h4.2a1.4 1.4 0 0 1 1.4 1.4v5.8a1.4 1.4 0 0 1-1.4 1.4H3.9a1.4 1.4 0 0 1-1.4-1.4V4.4z"/></svg><span>基本信息与文件夹</span></button>' +
          '<button type="button" class="td-nav-item' + (activeView === 'commands' ? ' is-active' : '') + '" data-action="select-td-view" data-td-target="commands" role="tab" aria-selected="' + (activeView === 'commands' ? 'true' : 'false') + '"><svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2l1.2 3.5 3.6 1.2-3.6 1.2L8 11.8 6.8 8.1 3.2 6.9l3.6-1.2L8 2.2z"/></svg><span>快捷指令与最近文件</span></button>' +
        '</nav>' +
        '<div class="td-left-sec-head">' +
          '<div class="td-left-sec-title-wrap">' +
            '<span class="td-left-sec-title">活动模块</span>' +
            '<span class="td-left-count">' + activeMods.length + '</span>' +
            (hasModuleAlert ? '<span class="td-tab-alert-dot" aria-label="活动模块有失效文件" title="有活动模块的文件路径失效"></span>' : '') +
          '</div>' +
          '<div class="td-left-sec-acts">' +
            '<button type="button" class="td-left-head-btn' + (activeView === 'aiSync' ? ' is-active' : '') + '" data-action="ai-sync-modules"' + (isSyncing ? ' disabled' : '') + ' title="扫描项目与近期变化，给出可勾选的模块建议">' + (isSyncing ? '整理中…' : '✨ AI 整理') + '</button>' +
            '<button type="button" class="td-left-head-btn is-primary" data-action="add-active-module" title="新建一个活动模块并立即编辑">＋ 新建</button>' +
          '</div>' +
        '</div>' +
        '<div class="td-left-modules-scroll" id="td-left-modules-scroll">' +
          activeListHtml +
          staleDrawerHtml +
          archivedDrawerHtml +
        '</div>' +
      '</aside>';
    }

    function renderRecentFilesConfigHtml(task) {
      const enabled = Boolean(task && task.recentFilesEnabled);
      const dirText = task && task.recentFilesDir ? task.recentFilesDir : '~/Downloads（默认）';
      return '<div class="td-sec-head">' +
        '<div class="td-sec-heading">' +
          '<h2 class="td-sec-title">最近本地文件</h2>' +
          '<span class="td-sec-sub">写草稿时自动列出最近 15 分钟改动的 3 个文件，点一下即可附带</span>' +
        '</div>' +
        '<div class="td-sec-acts">' +
          '<label class="td-sec-switch' + (enabled ? ' is-on' : '') + '">' +
            '<input type="checkbox" data-module-setting="recent-files-enabled"' + (enabled ? ' checked' : '') + ' />' +
            '<span>' + (enabled ? '已开启' : '开启') + '</span>' +
          '</label>' +
        '</div>' +
      '</div>' +
      (enabled
        ? '<div class="recent-files-line">' +
            '<span class="recent-files-path-label">文件夹：</span>' +
            '<span class="recent-files-path" title="' + escapeHtml(dirText) + '">' + escapeHtml(dirText) + '</span>' +
            '<button type="button" class="td-mini-btn" data-action="pick-recent-files-dir">更换文件夹</button>' +
            (task && task.recentFilesDir ? '<button type="button" class="td-ghost-btn" data-action="reset-recent-files-dir" title="改回默认下载文件夹 ~/Downloads">恢复默认</button>' : '') +
          '</div>'
        : '');
    }

    function resolveTargetTask() {
      const tasks = Array.isArray(state.tasks) ? state.tasks : [];
      if (!tasks.length) return null;
      if (selectedTaskId) {
        const hit = tasks.find(t => t.id === selectedTaskId);
        if (hit) return hit;
      }
      return tasks.find(t => t.id === state.activeTaskId) || tasks.find(t => !t.archived) || tasks[0];
    }

    function resolveInheritedParentTask(task) {
      if (!task || !task.parentTaskId) return null;
      const tasks = Array.isArray(state.tasks) ? state.tasks : [];
      const direct = tasks.find(t => t && t.id === task.parentTaskId && t.id !== task.id);
      if (!direct) return null;
      if (direct.parentTaskId) {
        const root = tasks.find(t => t && t.id === direct.parentTaskId && t.id !== task.id && !t.parentTaskId);
        if (root) return root;
      }
      return direct;
    }

    function getAgyProjectsEntry(task) {
      return task && agyProjectsByTask[task.id] ? agyProjectsByTask[task.id] : null;
    }

    function agyIdsSignature(task) {
      if (!task || task.agyProjectIds === undefined) return 'INHERIT';
      return Array.isArray(task.agyProjectIds) ? JSON.stringify(task.agyProjectIds) : 'INVALID';
    }

    function invalidateAgyProjectsCacheIfChanged(prevState, nextState) {
      const prevById = {};
      ((prevState && prevState.tasks) || []).forEach(t => {
        if (t && t.id) prevById[t.id] = t;
      });
      let changed = false;
      ((nextState && nextState.tasks) || []).forEach(t => {
        if (!t || !t.id) return;
        if (!prevById[t.id] || agyIdsSignature(prevById[t.id]) !== agyIdsSignature(t)) changed = true;
      });
      if (!changed) return;
      Object.keys(agyProjectsByTask).forEach(k => {
        delete agyProjectsByTask[k];
      });
      agyProjectsRequested.clear();
    }

    function resolveEffectiveAgyProjectIds(task, parentTask, entry) {
      if (entry && Array.isArray(entry.effectiveProjectIds)) return entry.effectiveProjectIds;
      const own = Array.isArray(task.agyProjectIds)
        ? task.agyProjectIds.filter(id => typeof id === 'string' && id.trim())
        : undefined;
      if (own !== undefined) return own;
      const parentIds = parentTask && Array.isArray(parentTask.agyProjectIds) ? parentTask.agyProjectIds : [];
      return parentIds.filter(id => typeof id === 'string' && id.trim());
    }

    function renderAgyBindingRowHtml(task, parentTask) {
      const entry = getAgyProjectsEntry(task);
      const projects = entry && Array.isArray(entry.projects) ? entry.projects : [];
      const projectById = {};
      projects.forEach(p => {
        if (p && p.id) projectById[p.id] = p;
      });
      const effectiveIds = resolveEffectiveAgyProjectIds(task, parentTask, entry);
      const inherited = (entry && entry.inherited === true) || (task.agyProjectIds === undefined && effectiveIds.length > 0);
      const hasOwnBinding = Array.isArray(task.agyProjectIds);
      const parentHasIds = Boolean(parentTask && Array.isArray(parentTask.agyProjectIds) && parentTask.agyProjectIds.length > 0);

      if (effectiveIds.length === 0) {
        const suggested = entry && Array.isArray(entry.suggestedProjectIds) ? entry.suggestedProjectIds : [];
        let suggestedHtml = '';
        if (suggested.length === 1) {
          const sMeta = projectById[suggested[0]];
          const sName = sMeta && sMeta.name ? sMeta.name : ('项目 ' + suggested[0].slice(0, 8));
          suggestedHtml = '<button type="button" class="td-mini-btn" data-action="one-click-agy-bind" data-project-id="' + escapeHtml(suggested[0]) + '" title="当前 AI 库与本机该 Antigravity 项目目录匹配，一键建立精准绑定">⚡ 一键绑定「' + escapeHtml(sName) + '」</button>';
        }
        return '<div class="td-agy-bind-row">' +
          '<span class="td-agy-note" style="flex:0 1 auto;">暂未绑定</span>' +
          '<div class="td-agy-actions">' +
          '<button type="button" class="td-mini-btn" data-action="pick-agy-projects" title="按本机 Antigravity 项目精准同步该项目的对话">选择项目</button>' +
          suggestedHtml +
          '</div></div>';
      }

      const chips = effectiveIds.map(id => {
        const meta = projectById[id];
        const display = meta && meta.name ? String(meta.name) : ('项目 ' + id.slice(0, 8));
        const pure = Boolean(meta) && (!Array.isArray(meta.folderPaths) || meta.folderPaths.length === 0);
        return '<span class="td-agy-chip" title="' + escapeHtml(meta && Array.isArray(meta.folderPaths) && meta.folderPaths[0] ? meta.folderPaths[0] : id) + '">' +
          '<span class="td-agy-chip-name">' + escapeHtml(display) + '</span>' +
          (pure ? '<span class="td-agy-pure">无文件夹</span>' : '') +
          '</span>';
      }).join('');
      const parentLabel = parentTask && parentTask.title ? parentTask.title : '未命名主主题';
      const noteHtml = inherited
        ? '<div class="td-agy-note">已继承主主题「' + escapeHtml(parentLabel) + '」的绑定；如需单独调整，可更换或取消。</div>'
        : '';
      const inheritBtnHtml = !inherited && hasOwnBinding && parentHasIds
        ? '<button type="button" class="td-mini-btn" data-action="inherit-agy-projects" title="删除本主题的单独绑定，改回跟随主主题">↩ 改回继承</button>'
        : '';
      return '<div class="td-agy-bind-row">' + chips +
        '<div class="td-agy-actions">' +
        '<button type="button" class="td-mini-btn" data-action="pick-agy-projects">更换项目</button>' +
        '<button type="button" class="td-mini-btn" data-action="clear-agy-projects">✕ 解除绑定</button>' +
        inheritBtnHtml +
        '</div>' + noteHtml + '</div>';
    }

    function getOwnNonEmptyProjectLinks(task) {
      if (!task) return [];
      if (Array.isArray(task.projectLinks) && task.projectLinks.length > 0) {
        return task.projectLinks.filter(l => l && String(l.path || '').trim());
      }
      return String(task.projectPath || '').trim() ? [{ id: 'primary', path: String(task.projectPath || '').trim() }] : [];
    }

    function getDraftProjectLinks(task) {
      if (!task) return [];
      const minRows = Math.max(1, draftRowCounts[task.id] || 1);
      let links = [];
      if (Array.isArray(task.projectLinks) && task.projectLinks.length > 0) {
        links = task.projectLinks.map((l, i) => ({
          id: l.id || ('proj_' + (i + 1)),
          title: String(l.title || ''),
          path: String(l.path || ''),
          ...(l.role === 'ai' || l.role === 'related' ? { role: l.role } : {}),
          ...(l.scanEnabled === false ? { scanEnabled: false } : {})
        }));
      } else {
        const single = String(task.projectPath || '').trim();
        if (single) links = [{ id: 'primary', title: '', path: single }];
      }
      while (links.length < minRows) {
        // 第 1 个空占位行属于 AI 槽位；其后补出的空行默认是「相关库」且不主动混入扫描
        links.push(links.length === 0
          ? { id: makeLinkId(), title: '', path: '' }
          : { id: makeLinkId(), title: '', path: '', role: 'related', scanEnabled: false });
      }
      return links;
    }

    function ensureWritableProjectLinks(task) {
      const links = getDraftProjectLinks(task);
      task.projectLinks = links;
      return links;
    }

    function sanitizeTaskBeforePersist(task) {
      if (!task) return;
      if (Array.isArray(task.projectLinks)) {
        const mapped = task.projectLinks
          .map((l, i) => ({
            id: (l && l.id) ? String(l.id) : ('proj_' + (i + 1)),
            title: String((l && l.title) || '').trim(),
            path: String((l && l.path) || '').trim().replace(/^(['"])(.*)\\1$/, '$2').trim(),
            role: l && (l.role === 'ai' || l.role === 'related') ? l.role : '',
            scanEnabled: l && l.scanEnabled === false ? false : true
          }))
          .filter(l => Boolean(l.title || l.path));
        if (mapped.length > 0) {
          let aiIdx = mapped.findIndex(l => l.role === 'ai');
          // 没有显式身份、也没有「用户清空过 AI 库」的标记时，按老数据启发式锁定 AI 库
          if (aiIdx < 0 && !mapped.some(l => l.role === 'related')) {
            const withPath = mapped.map((l, i) => ({ l, i })).filter(x => Boolean(x.l.path));
            const named = withPath.find(x => /ai\s*库/i.test(x.l.title));
            aiIdx = (named || withPath[0] || { i: -1 }).i;
          }
          const cleaned = mapped.map((l, i) => ({
            id: l.id,
            ...(l.title ? { title: l.title } : {}),
            path: l.path,
            role: aiIdx >= 0 ? (i === aiIdx ? 'ai' : 'related') : 'related',
            ...(l.scanEnabled === false ? { scanEnabled: false } : {})
          }));
          task.projectLinks = cleaned;
          syncTaskProjectPathFromLinksClient(task, cleaned);
        } else {
          delete task.projectLinks;
          delete task.projectPath;
        }
      }
    }

    function setSaveBadge(text, saving) {
      saveStatusText = text;
      isSavingNow = Boolean(saving);
      const el = document.getElementById('td-save-status');
      if (el) {
        el.textContent = text;
        el.classList.toggle('saving', isSavingNow);
      }
    }

    function persistNow(silent = true) {
      if (persistTimer) {
        clearTimeout(persistTimer);
        persistTimer = null;
      }
      const task = resolveTargetTask();
      if (task) {
        sanitizeTaskBeforePersist(task);
        task.updatedAt = Date.now();
      }
      vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
      setSaveBadge('✓ 已自动保存', false);
      if (!silent) render();
    }

    function schedulePersist(delay = 350) {
      if (persistTimer) clearTimeout(persistTimer);
      setSaveBadge('保存中…', true);
      persistTimer = setTimeout(() => {
        persistTimer = null;
        persistNow(true);
      }, delay);
    }

    function autoResizeEl(el, minH = 30, maxH = 260) {
      if (!el || !el.style) return;
      el.style.height = 'auto';
      el.style.height = Math.max(minH, Math.min(el.scrollHeight + 2, maxH)) + 'px';
    }

    function syncProjectPathDisplay(wrap) {
      if (!wrap) return;
      const input = wrap.querySelector('.proj-link-path-input');
      const disp = wrap.querySelector('.proj-link-path-display');
      const textEl = wrap.querySelector('.proj-link-path-text');
      const val = input ? String(input.value || '') : '';
      wrap.classList.toggle('is-empty', !val.trim());
      if (input) input.title = val.trim();
      if (textEl && textEl.textContent !== val) {
        textEl.textContent = val;
      }
      if (!disp || !val.trim()) {
        wrap.classList.remove('is-overflow-left');
        return;
      }
      if (disp.clientWidth <= 0) return;
      const overflow = disp.scrollWidth > disp.clientWidth + 1;
      wrap.classList.toggle('is-overflow-left', overflow);
      disp.scrollLeft = overflow ? disp.scrollWidth : 0;
    }

    function syncProjectPathDisplays() {
      document.querySelectorAll('.proj-link-path-wrap').forEach(syncProjectPathDisplay);
    }

    function autoResizeAll() {
      syncProjectPathDisplays();
    }

    function formatScanTimeClient(ts) {
      if (!ts) return '尚未扫描';
      try {
        const d = new Date(ts);
        const pad = n => String(n).padStart(2, '0');
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      } catch {
        return '已扫描';
      }
    }

    function renderArchiveModeHtml(task) {
      const parentTask = resolveInheritedParentTask(task);
      const ownNonEmptyLinks = getOwnNonEmptyProjectLinks(task);
      const parentSplit = parentTask
        ? splitProjectLinksByRoleClient(parentTask.projectLinks, parentTask.projectPath)
        : { aiLink: null, relatedLinks: [] };

      const links = getDraftProjectLinks(task);
      const dirDetections = Array.isArray(task.aiConfig && task.aiConfig.snapshot && task.aiConfig.snapshot.dirDetections)
        ? task.aiConfig.snapshot.dirDetections
        : [];
      const renderDetBadges = (lPath, scanOn, showScanOff = true) => {
        if (!lPath) return '';
        const det = dirDetections.find(d => String(d.path || '').trim() === lPath);
        if (!scanOn) return showScanOff ? '<span style="color:var(--muted);">已关闭 AI 扫描</span>' : '';
        if (det) {
          if (!det.exists) return '<span style="color:#b45309;">⚠ 目录不存在</span>';
          const hasAgy = Array.isArray(det.detectedTools) && det.detectedTools.includes('antigravity');
          if (hasAgy || det.ruleCount > 0 || det.skillCount > 0) {
            return '<span style="color:var(--muted);">已识别 ' + det.ruleCount + ' 条规则 · ' + det.skillCount + ' 个快捷指令' + (det.shelvedCount ? (' · ' + det.shelvedCount + ' 已忽略/未启用') : '') + '</span>';
          }
          return '<span style="color:var(--muted);">未检测到 Antigravity 配置</span>';
        }
        return '<span style="color:var(--muted);">待扫描识别</span>';
      };

      const aiIdx = resolveAiDraftLinkIndexClient(links);
      const aiLink = aiIdx >= 0 && links[aiIdx] ? links[aiIdx] : { id: '', title: '', path: '' };
      const aiPath = String(aiLink.path || '').trim();
      const aiScanOn = aiLink.scanEnabled !== false;
      const icoFolderPick = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.4A1.4 1.4 0 0 1 3.9 3h2.8l1.2 1.4h4.2a1.4 1.4 0 0 1 1.4 1.4v5.8a1.4 1.4 0 0 1-1.4 1.4H3.9a1.4 1.4 0 0 1-1.4-1.4V4.4z"/></svg>';
      const icoFolderOpen = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 9.5l6-6M8.5 3.5h4v4"/><path d="M11.5 9.5v2.3a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 11.8V5.7a1.2 1.2 0 0 1 1.2-1.2h2.3"/></svg>';
      const icoCopyPath = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.4"/><path d="M10.5 5.5V4.2A1.2 1.2 0 0 0 9.3 3H4.2A1.2 1.2 0 0 0 3 4.2v5.1a1.2 1.2 0 0 0 1.2 1.2h1.3"/></svg>';
      const icoArchTask = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="3" rx="0.9"/><path d="M3.5 6v6.2a1.2 1.2 0 0 0 1.2 1.2h6.6a1.2 1.2 0 0 0 1.2-1.2V6"/><path d="M6.5 9h3"/></svg>';
      const icoTrashTask = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3.2A1 1 0 0 1 7 2.2h2a1 1 0 0 1 1 1v1.3M4.5 4.5l.6 8.2a1.2 1.2 0 0 0 1.2 1.1h3.4a1.2 1.2 0 0 0 1.2-1.1l.6-8.2"/></svg>';
      const aiSlotHtml = \`
        <div class="proj-ai-slot" data-ai-slot="1">
          <div class="proj-ai-path-line">
            <div class="proj-link-path-wrap \${aiPath ? '' : 'is-empty'}">
              <input id="td-link-path-\${aiIdx}" class="plain-input proj-link-path-input" data-link-idx="\${aiIdx}" data-link-part="path" data-link-role="ai" value="\${escapeHtml(aiLink.path || '')}" title="\${escapeHtml(aiPath)}" placeholder="选择日常协作与存放说明的主文件夹" />
              <div class="proj-link-path-display" aria-hidden="true"><span class="proj-link-path-text">\${escapeHtml(aiLink.path || '')}</span></div>
            </div>
          </div>
          <div class="proj-link-actions">
            <button type="button" class="td-btn" data-action="pick-project-folder" data-link-idx="\${aiIdx}" data-link-role="ai">\${icoFolderPick}<span>选文件夹</span></button>
            <button type="button" class="td-btn" data-action="jump-project-path" data-link-idx="\${aiIdx}" \${aiPath ? '' : 'disabled'}>\${icoFolderOpen}<span>打开文件夹</span></button>
            <button type="button" class="td-btn" data-action="copy-project-path" data-link-idx="\${aiIdx}" \${aiPath ? '' : 'disabled'}>\${icoCopyPath}<span>复制路径</span></button>
            \${aiPath ? \`<button type="button" class="td-btn" data-action="clear-ai-project-link" data-link-idx="\${aiIdx}">✕ 取消关联</button>\` : ''}
          </div>
          \${aiPath ? \`
            <div class="proj-link-scan-bar">
              <label class="proj-scan-toggle" title="勾选后，「写作助手」会自动从该文件夹读取自定义指令和规则">
                <input type="checkbox" data-link-scan-idx="\${aiIdx}" \${aiScanOn ? 'checked' : ''} />
                <span>从该文件夹读取自定义指令</span>
              </label>
              <div class="proj-scan-badges">\${renderDetBadges(aiPath, aiScanOn)}</div>
            </div>
          \` : ''}
        </div>
      \`;

      const linksHtml = links.map((lnk, idx) => {
        if (idx === aiIdx) return '';
        const lTitle = String(lnk.title || '');
        const lPath = String(lnk.path || '').trim();
        const scanOn = lnk.scanEnabled !== false;
        return \`
          <div class="proj-link-row" data-link-row="\${idx}">
            <div class="proj-link-inputs">
              <input id="td-link-title-\${idx}" class="plain-input proj-link-title-input" data-link-idx="\${idx}" data-link-part="title" value="\${escapeHtml(lTitle)}" placeholder="备注名称（如：参考代码、文档）" />
              <div class="proj-link-path-wrap \${lPath ? '' : 'is-empty'}">
                <input id="td-link-path-\${idx}" class="plain-input proj-link-path-input" data-link-idx="\${idx}" data-link-part="path" data-link-role="related" value="\${escapeHtml(lnk.path || '')}" title="\${escapeHtml(lPath)}" placeholder="未选择文件夹（点击下方按钮选择）" />
                <div class="proj-link-path-display" aria-hidden="true"><span class="proj-link-path-text">\${escapeHtml(lnk.path || '')}</span></div>
              </div>
            </div>
            <div class="proj-link-actions">
              <button type="button" class="td-btn" data-action="pick-project-folder" data-link-idx="\${idx}" data-link-role="related">\${icoFolderPick}<span>选文件夹</span></button>
              <button type="button" class="td-btn" data-action="jump-project-path" data-link-idx="\${idx}" \${lPath ? '' : 'disabled'}>\${icoFolderOpen}<span>打开文件夹</span></button>
              <button type="button" class="td-btn" data-action="copy-project-path" data-link-idx="\${idx}" \${lPath ? '' : 'disabled'}>\${icoCopyPath}<span>复制路径</span></button>
              \${lPath ? \`<button type="button" class="td-link-btn" data-action="promote-project-link-to-ai" data-link-idx="\${idx}" title="\${aiPath ? '换作主工作文件夹；原主文件夹会自动降级保留到参考文件夹' : '设为主工作文件夹'}">\${aiPath ? '换作主文件夹' : '设为主文件夹'}</button>\` : ''}
              <button type="button" class="td-btn" data-action="remove-project-link" data-link-idx="\${idx}">✕ 移出</button>
            </div>
            \${lPath ? \`
              <div class="proj-link-scan-bar">
                <label class="proj-scan-toggle" title="勾选后，「写作助手」会自动从该文件夹读取自定义指令和规则">
                  <input type="checkbox" data-link-scan-idx="\${idx}" \${scanOn ? 'checked' : ''} />
                  <span>从该文件夹读取自定义指令</span>
                </label>
                <div class="proj-scan-badges">\${renderDetBadges(lPath, scanOn, false)}</div>
              </div>
            \` : ''}
          </div>
        \`;
      }).join('');

      const inheritedDirsHtml = (parentTask && ownNonEmptyLinks.length === 0 && (parentSplit.aiLink || parentSplit.relatedLinks.length > 0))
        ? \`
          <div class="td-inherited-dirs-box">
            <div>🔗 <strong>沿用原主题「\${escapeHtml(parentTask.title || '')}」的目录</strong>（如需单独补充可在下方填写）：</div>
            \${parentSplit.aiLink ? \`<div class="td-inherited-dir-line"><span class="td-inherited-role-tag is-ai">主工作文件夹</span>📂 \${escapeHtml(parentSplit.aiLink.path)}</div>\` : ''}
            \${parentSplit.relatedLinks.map(l => '<div class="td-inherited-dir-line"><span class="td-inherited-role-tag">参考文件夹</span>📂 ' + escapeHtml((l.title ? l.title + '：' : '') + l.path) + '</div>').join('')}
          </div>
        \`
        : '';

      return \`
        <div class="td-card">
          <div class="profile-grid">
            <label class="profile-label" for="td-title-input">主题名称</label>
            <div class="profile-ctrl">
              <input id="td-title-input" class="plain-input" value="\${escapeHtml(task.title || '')}" placeholder="输入主题名称..." />
            </div>

            <div class="profile-label td-link-group-label" title="按本机 Antigravity 原生项目 1:1 精准同步对话">
              <span>Antigravity 项目</span>
              <span class="td-link-group-sub">按项目精准同步对话</span>
            </div>
            <div class="profile-ctrl" style="flex-direction:column; align-items:stretch;">
              \${renderAgyBindingRowHtml(task, parentTask)}
            </div>

            <div class="profile-label td-link-group-label" title="日常打开 AI 工具与存放协作说明的主文件夹">
              <span>主工作文件夹</span>
              <span class="td-link-group-sub">日常协作与存放说明</span>
            </div>
            <div class="profile-ctrl" style="flex-direction:column; align-items:stretch;">
              \${inheritedDirsHtml}
              \${aiSlotHtml}
            </div>

            <div class="profile-label td-link-group-label" title="参考资料、文档等辅助文件夹，可自由添加多个">
              <span>参考文件夹</span>
            </div>
            <div class="profile-ctrl" style="flex-direction:column; align-items:stretch;">
              \${linksHtml ? \`<div class="proj-links-list">\${linksHtml}</div>\` : ''}
              <div>
                <button type="button" class="td-mini-btn" data-action="add-project-link">＋ 添加参考文件夹</button>
              </div>
            </div>
          </div>

          <div class="td-card-footer">
            <span class="td-card-footer-hint">归档后可随时恢复；删除将永久移除本主题下的全部对话与草稿。</span>
            <div class="td-card-footer-actions">
              <button type="button" class="td-btn" data-action="toggle-archive-task">\${task.archived ? '↩ 取消归档' : (icoArchTask + '<span>归档此主题</span>')}</button>
              <button type="button" class="td-btn danger" data-action="delete-task">\${icoTrashTask}<span>删除此主题</span></button>
            </div>
          </div>
        </div>
      \`;
    }

    function renderAdviceSettingsModeHtml(task) {
      const shelvedSet = new Set(Array.isArray(task && task.aiConfig && task.aiConfig.shelvedKeys) ? task.aiConfig.shelvedKeys : []);
      const quickSet = new Set(Array.isArray(task && task.aiConfig && task.aiConfig.quickKeys) ? task.aiConfig.quickKeys : []);
      const isQuickCustomized = Boolean(task && task.aiConfig && task.aiConfig.quickCustomized);
      const effectiveQuickSet = new Set(quickSet);
      if (!isQuickCustomized) {
        effectiveQuickSet.add('builtin:plan');
        effectiveQuickSet.add('builtin:grill-me');
      }
      const ownNonEmptyLinks = getOwnNonEmptyProjectLinks(task);
      const includeGlobal = !(task && task.aiConfig && task.aiConfig.includeGlobal === false);
      const toolGroups = getActionableCatalogGroups(task);
      const activeGroup = toolGroups[0] || null;
      const builtinItems = getBuiltinAdvisorCommandsClient('antigravity').map(b => ({ ...b, tool: 'antigravity', toolLabel: 'Antigravity', _origin: 'builtin' }));
      const projectItemsList = (activeGroup && Array.isArray(activeGroup.projectItems) ? activeGroup.projectItems : []).map(it => ({ ...it, _origin: 'project' }));
      const globalItemsList = (includeGlobal && activeGroup && Array.isArray(activeGroup.globalItems) ? activeGroup.globalItems : []).map(it => ({ ...it, _origin: 'global' }));

      const isClientDisabledItem = (item) => {
        const isManualShelved = shelvedSet.has(item.key);
        return item.status === 'shelved' && !isManualShelved && item.shelvedReason !== '仅本主题已忽略（原工具照常生效）';
      };
      const isPausedItem = (item) => shelvedSet.has(item.key) || isClientDisabledItem(item);

      const renderAdviceItemCard = (item, opts = {}) => {
        const showOriginBadge = Boolean(opts.showOriginBadge);
        const isManualShelved = shelvedSet.has(item.key);
        const isClientDisabled = isClientDisabledItem(item);
        const isQuick = effectiveQuickSet.has(item.key);
        const trigger = item.trigger || '';
        const cleanTrigger = trigger.replace(/^\\[([^\\]]+)\\]\\(slashCommand;[^)]+\\)$/, '/$1');
        const resolvedRule = resolveEffectiveUsageNoteClient(task, item, state.globalSkillUsageNotes, studioIndexClientCache);
        const friendlyMeta = resolveFriendlySkillMetaClient(item);
        const isEditingThis = editingUsageNoteKey === item.key;
        const isStudyingThis = studyingUsageRuleKeys.has(item.key);
        const scopeMark = item.scope === 'global' || String(item.key || '').startsWith('builtin:') ? 'true' : 'false';
        const rawItemName = item.name || item.key;
        const itemTitle = (!/[\\u4e00-\\u9fa5]/.test(rawItemName) && friendlyMeta && friendlyMeta.title)
          ? friendlyMeta.title
          : rawItemName;
        const badgeTrigger = cleanTrigger || (itemTitle !== rawItemName ? rawItemName : '');
        const toolNameLabel = 'Antigravity';
        const studyBtnTitle = item.filePath
          ? '读取该指令对应的本地说明文档，自动总结写需求时的适用条件'
          : '让 AI 帮写一句通俗的适用场景要求';
        const originBadgeHtml = showOriginBadge && item._origin === 'project'
          ? '<span class="advice-source-tag">当前文件夹</span>'
          : '';
        const descText = String(resolvedRule.text || '').trim();
        const sceneBtnCls = 'td-ghost-btn' + (resolvedRule.isVerified ? ' is-configured' : '');
        const rightActsHtml = isClientDisabled
          ? '<span style="font-size:11px;color:var(--muted);">外部工具已停用</span>'
          : (isManualShelved
              ? \`
                <button type="button" class="\${sceneBtnCls}" data-action="edit-advice-usage-rule" data-item-key="\${escapeHtml(item.key)}" title="告诉 AI 什么时候适合推荐这条指令">改推荐场景</button>
                <button type="button" class="td-link-toggle is-muted" data-action="toggle-advice-item-shelve" data-item-key="\${escapeHtml(item.key)}" title="恢复在本主题使用与 AI 推荐">恢复启用</button>
              \`
              : \`
                <button type="button" class="td-mini-btn advice-quick-btn \${isQuick ? 'active' : ''}" data-action="toggle-advice-item-quick" data-item-key="\${escapeHtml(item.key)}" title="\${isQuick ? '已固定在写草稿的「写作助手」里，点击可取消固定' : '设为常用后，会直接固定在写草稿的「写作助手」里'}">\${isQuick ? '★ 已设常用' : '☆ 设常用'}</button>
                <button type="button" class="\${sceneBtnCls}" data-action="edit-advice-usage-rule" data-item-key="\${escapeHtml(item.key)}" title="告诉 AI 什么时候适合推荐这条指令">改推荐场景</button>
                <button type="button" class="td-ghost-btn is-warn" data-action="toggle-advice-item-shelve" data-item-key="\${escapeHtml(item.key)}" title="在本主题停用：草稿箱不显示、AI 也不推荐（不影响原工具）">停用</button>
              \`);
        const editBoxHtml = isEditingThis ? \`
          <div class="advice-rule-box">
            <div style="font-size:11px;color:var(--muted);">告诉 AI「什么时候推荐 / 什么时候别推荐」（最多 140 字）：</div>
            <textarea id="advice-usage-rule-input" class="advice-rule-input" rows="2" maxlength="140" data-item-key="\${escapeHtml(item.key)}" placeholder="例：大改动前先对齐步骤再用；只改文字别用">\${escapeHtml(editingUsageNoteDraft)}</textarea>
            <div class="advice-rule-actions">
              <button type="button" class="td-btn-primary" data-action="save-advice-usage-rule" data-item-key="\${escapeHtml(item.key)}" data-save-globally="\${scopeMark}">✓ 保存条件</button>
              <button type="button" class="td-btn" data-action="cancel-advice-usage-rule">取消</button>
              <button type="button" class="td-btn" data-action="study-advice-usage-rule" data-item-key="\${escapeHtml(item.key)}" data-item-name="\${escapeHtml(itemTitle)}" data-item-trigger="\${escapeHtml(cleanTrigger)}" data-tool-label="\${escapeHtml(toolNameLabel)}" data-file-path="\${escapeHtml(item.filePath || '')}" data-save-globally="\${scopeMark}" \${isStudyingThis ? 'disabled' : ''} title="\${escapeHtml(studyBtnTitle)}">\${isStudyingThis ? '生成中…' : '✨ AI 帮写条件'}</button>
              \${resolvedRule.isVerified ? \`<button type="button" class="td-btn" data-action="clear-advice-usage-rule" data-item-key="\${escapeHtml(item.key)}" data-save-globally="\${scopeMark}" style="margin-left:auto;">恢复默认说明</button>\` : ''}
            </div>
          </div>
        \` : '';
        return \`
          <div class="advice-cat-item \${(isClientDisabled || isManualShelved) ? 'is-shelved' : ''}" data-advice-item-key="\${escapeHtml(item.key)}">
            <div class="advice-cat-item-main">
              <div class="advice-cat-info">
                <div class="advice-cat-title-wrap" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
                  <strong style="font-size:12.5px;">\${escapeHtml(itemTitle)}</strong>
                  \${badgeTrigger ? \`<span class="advice-cat-trigger">\${escapeHtml(badgeTrigger)}</span>\` : ''}
                  \${originBadgeHtml}
                  \${isManualShelved ? '<span class="advice-paused-badge">本主题已停用</span>' : ''}
                </div>
                \${!isEditingThis ? \`
                  <div class="advice-item-desc" title="\${escapeHtml(descText)}">
                    \${resolvedRule.isVerified ? \`<span class="advice-rule-tag">\${escapeHtml(resolvedRule.tagLabel)}</span> \` : ''}\${descText ? escapeHtml(descText) : '<span style="opacity:0.65;">暂无说明，可点右侧补充推荐条件</span>'}
                  </div>
                \` : ''}
              </div>
              <div class="advice-cat-acts">
                \${rightActsHtml}
              </div>
            </div>
            \${editBoxHtml}
          </div>
        \`;
      };

      const matchesQuery = (item, qLower) => {
        const resolved = resolveEffectiveUsageNoteClient(task, item, state.globalSkillUsageNotes, studioIndexClientCache);
        const friendlyMeta = resolveFriendlySkillMetaClient(item);
        const hay = [item.name || '', friendlyMeta ? friendlyMeta.title : '', item.trigger || '', resolved.text || '', item.description || '', item.summary || ''].join(' ').toLowerCase();
        return hay.includes(qLower);
      };

      const hasLinkedOrScanned = ownNonEmptyLinks.length > 0 || toolGroups.length > 0;
      const curQuery = String(adviceCatalogGlobalFilter || '').trim();
      const qLower = curQuery.toLowerCase();

      // 去重汇总全部条目，避免同一 key 重复渲染
      const seenAll = new Set();
      const dedup = (arr) => arr.filter(it => {
        if (!it || !it.key || seenAll.has(it.key)) return false;
        seenAll.add(it.key);
        return true;
      });
      const projDedup = dedup(projectItemsList);
      const builtinDedup = dedup(builtinItems);
      const globalDedup = dedup(globalItemsList);
      const allDedup = [...projDedup, ...builtinDedup, ...globalDedup];

      let sectionsInnerHtml = '';
      if (curQuery) {
        const matchedProj = projDedup.filter(it => matchesQuery(it, qLower));
        const matchedBuiltin = builtinDedup.filter(it => matchesQuery(it, qLower));
        const matchedGlobal = globalDedup.filter(it => matchesQuery(it, qLower));
        if (matchedProj.length + matchedBuiltin.length + matchedGlobal.length === 0) {
          sectionsInnerHtml = '<div class="advice-empty-hint">未找到匹配的快捷指令，可换个关键词或清空搜索框。</div>';
        } else {
          sectionsInnerHtml = \`
            \${matchedProj.length > 0 ? \`
              <div data-advice-section="project">
                <div class="advice-cat-sec-title">当前文件夹专属（匹配 \${matchedProj.length} 项）</div>
                <div class="advice-cat-list">\${matchedProj.map(it => renderAdviceItemCard(it)).join('')}</div>
              </div>
            \` : ''}
            \${matchedBuiltin.length > 0 ? \`
              <div data-advice-section="builtin">
                <div class="advice-cat-sec-title">Antigravity 自带指令（匹配 \${matchedBuiltin.length} 项）</div>
                <div class="advice-cat-list">\${matchedBuiltin.map(it => renderAdviceItemCard(it)).join('')}</div>
              </div>
            \` : ''}
            \${matchedGlobal.length > 0 ? \`
              <div data-advice-section="global">
                <div class="advice-cat-sec-title">跨主题通用指令（匹配 \${matchedGlobal.length} 项）</div>
                <div id="advice-catalog-global-list" class="advice-cat-list">\${matchedGlobal.map(it => renderAdviceItemCard(it)).join('')}</div>
              </div>
            \` : ''}
          \`;
        }
      } else {
        const quickActiveItems = allDedup.filter(it => !isPausedItem(it) && effectiveQuickSet.has(it.key));
        const restProjItems = projDedup.filter(it => !isPausedItem(it) && !effectiveQuickSet.has(it.key));
        const restBuiltinItems = builtinDedup.filter(it => !isPausedItem(it) && !effectiveQuickSet.has(it.key));
        const restGlobalItems = globalDedup.filter(it => !isPausedItem(it) && !effectiveQuickSet.has(it.key));
        const pausedItems = allDedup.filter(isPausedItem);
        const moreTotal = restBuiltinItems.length + restGlobalItems.length;
        const moreBreakdownText = (!adviceMoreCommandsExpanded && restBuiltinItems.length > 0 && restGlobalItems.length > 0)
          ? ('Antigravity 自带 ' + restBuiltinItems.length + ' 项 · 跨主题通用 ' + restGlobalItems.length + ' 项')
          : '';

        sectionsInnerHtml = \`
          <div data-advice-section="quick">
            <div class="advice-cat-sec-title">写草稿常用（\${quickActiveItems.length} 项 · 直接显示在草稿箱写作助手里）</div>
            \${quickActiveItems.length > 0
              ? \`<div class="advice-cat-list">\${quickActiveItems.map(it => renderAdviceItemCard(it, { showOriginBadge: true })).join('')}</div>\`
              : '<div class="advice-empty-hint">还没有固定到写草稿界面的快捷指令，可在下方展开列表点「☆ 设常用」固定到这里。</div>'}
          </div>

          \${restProjItems.length > 0 ? \`
            <div data-advice-section="project">
              <div class="advice-cat-sec-title">当前文件夹专属（\${restProjItems.length} 项）</div>
              <div class="advice-cat-list">\${restProjItems.map(it => renderAdviceItemCard(it)).join('')}</div>
            </div>
          \` : ''}

          \${moreTotal > 0 ? \`
            <div class="advice-disclosure-wrap" data-advice-section="more-commands">
              <button type="button" class="advice-disclosure-btn" data-action="toggle-advice-more-commands" aria-expanded="\${adviceMoreCommandsExpanded ? 'true' : 'false'}">
                <span>\${adviceMoreCommandsExpanded ? '▾ 收起其余可用指令' : ('▸ 展开其余可用指令（共 ' + moreTotal + ' 项）')}</span>
                \${moreBreakdownText ? \`<span class="advice-disclosure-sub">\${escapeHtml(moreBreakdownText)}</span>\` : ''}
              </button>
              \${adviceMoreCommandsExpanded ? \`
                <div class="advice-disclosure-body">
                  \${restBuiltinItems.length > 0 ? \`
                    <div data-advice-section="builtin">
                      <div class="advice-cat-sec-title">Antigravity 自带指令（\${restBuiltinItems.length} 项）</div>
                      <div class="advice-cat-list">\${restBuiltinItems.map(it => renderAdviceItemCard(it)).join('')}</div>
                    </div>
                  \` : ''}
                  \${restGlobalItems.length > 0 ? \`
                    <div data-advice-section="global">
                      <div class="advice-cat-sec-title">跨主题通用指令（仅影响本主题，\${restGlobalItems.length} 项）</div>
                      <div id="advice-catalog-global-list" class="advice-cat-list">\${restGlobalItems.map(it => renderAdviceItemCard(it)).join('')}</div>
                    </div>
                  \` : ''}
                </div>
              \` : ''}
            </div>
          \` : ''}

          \${pausedItems.length > 0 ? \`
            <div class="advice-disclosure-wrap" data-advice-section="paused-commands">
              <button type="button" class="advice-disclosure-btn" data-action="toggle-advice-paused-commands" aria-expanded="\${advicePausedExpanded ? 'true' : 'false'}">
                <span>\${advicePausedExpanded ? '▾ 收起本主题已停用指令' : ('▸ 本主题已停用指令（' + pausedItems.length + ' 项）')}</span>
                <span class="advice-disclosure-sub">仅本主题生效，不影响原工具</span>
              </button>
              \${advicePausedExpanded ? \`
                <div class="advice-disclosure-body">
                  <div class="advice-cat-list">\${pausedItems.map(it => renderAdviceItemCard(it, { showOriginBadge: true })).join('')}</div>
                </div>
              \` : ''}
            </div>
          \` : ''}
        \`;
      }

      return \`
        <div class="td-assistant-wrap">
          <div class="td-right-page-head">
            <h1 class="td-right-page-title">快捷指令与最近文件</h1>
            <span id="td-save-status" class="td-save-status \${isSavingNow ? 'saving' : ''}">\${escapeHtml(saveStatusText)}</span>
          </div>

          <section class="td-sec" id="td-recent-files-section">
            \${renderRecentFilesConfigHtml(task)}
          </section>

          <section id="td-advice-panel" class="td-sec" data-advice-catalog-settings="1">
            <div class="td-sec-head">
              <div class="td-sec-heading">
                <h2 class="td-sec-title">快捷指令</h2>
                <span class="td-sec-sub">写草稿时点一下插进开头，也会在「AI 推荐」里自动匹配</span>
              </div>
              <div class="td-sec-acts">
                \${hasLinkedOrScanned ? \`
                  <button type="button" class="td-mini-btn" data-action="rescan-task-ai-config" \${adviceCatalogScanning ? 'disabled' : ''}>\${adviceCatalogScanning ? '刷新中…' : '↻ 刷新指令列表'}</button>
                \` : ''}
              </div>
            </div>

            <div class="advice-toolbar-row">
              <input type="text" id="advice-catalog-global-filter" class="plain-input" style="flex:1;min-width:180px;" value="\${escapeHtml(adviceCatalogGlobalFilter)}" placeholder="搜索快捷指令名称或用途…" />
              \${hasLinkedOrScanned ? \`
                <label class="advice-inline-chk" title="开启后，列表和「AI 推荐」都会包含电脑里所有文件夹共用的跨主题通用指令">
                  <input type="checkbox" id="advice-include-global-chk" \${includeGlobal ? 'checked' : ''} />
                  <span>包含跨主题通用指令</span>
                </label>
              \` : ''}
            </div>

            \${ownNonEmptyLinks.length === 0 && toolGroups.length === 0 ? \`
              <div class="advice-empty-hint">
                暂未关联文件夹：目前只列出 Antigravity 自带指令；在左栏「基本信息与文件夹」里选择主工作文件夹后，可自动读取当前文件夹专属与跨主题通用指令。
              </div>
            \` : ''}

            <div id="advice-catalog-sections-wrap" class="advice-catalog-settings">
              \${sectionsInnerHtml}
            </div>
          </section>
        </div>
      \`;
    }

    function refreshAdviceCatalogGlobalOnly() {
      const wrapEl = document.getElementById('advice-catalog-sections-wrap');
      if (!wrapEl) return false;
      const task = resolveTargetTask();
      if (!task) return false;
      const tmp = document.createElement('div');
      tmp.innerHTML = renderAdviceSettingsModeHtml(task);
      const nextWrap = tmp.querySelector('#advice-catalog-sections-wrap');
      if (!nextWrap) return false;
      wrapEl.innerHTML = nextWrap.innerHTML;
      return true;
    }

    function renderBasicPageHtml(task) {
      return '<div class="td-right-page-head">' +
        '<h1 class="td-right-page-title">基本信息与文件夹</h1>' +
        '<span id="td-save-status" class="td-save-status ' + (isSavingNow ? 'saving' : '') + '">' + escapeHtml(saveStatusText) + '</span>' +
      '</div>' +
      renderArchiveModeHtml(task);
    }

    function renderAiSyncPageHtml(task) {
      const st = moduleSyncState && moduleSyncState.taskId === task.id ? moduleSyncState : null;
      let sourcePillHtml = '';
      if (st && !st.loading && st.ok && st.result) {
        const isAi = st.result.source === 'cli';
        const sourceLabel = isAi ? ('AI 结论' + (st.result.engineLabel ? ' · ' + st.result.engineLabel : '')) : '本地规则整理（未用 AI）';
        sourcePillHtml = '<span class="mod-sync-source' + (isAi ? '' : ' is-local') + '">' + escapeHtml(sourceLabel) + '</span>';
      }
      return '<div class="td-right-page-head">' +
        '<div class="td-right-page-title-wrap">' +
          '<h1 class="td-right-page-title">AI 整理模块建议</h1>' +
          sourcePillHtml +
        '</div>' +
        '<span class="td-save-status">确认后才会更新</span>' +
      '</div>' +
      renderModuleSyncCardHtml(task);
    }

    function render() {
      const rightPanePrev = document.getElementById('td-right-pane');
      const leftScrollPrev = document.getElementById('td-left-modules-scroll');
      const prevRightScrollTop = rightPanePrev ? rightPanePrev.scrollTop : 0;
      const prevLeftScrollTop = leftScrollPrev ? leftScrollPrev.scrollTop : 0;
      const app = document.getElementById('app');
      if (!app) return;
      const task = resolveTargetTask();
      if (!task) {
        app.innerHTML = '<div class="td-right-inner"><div class="td-empty">暂无主题任务，请先在顶栏创建一个主题任务。</div></div>';
        return;
      }
      if (!agyProjectsByTask[task.id] && !agyProjectsRequested.has(task.id)) {
        agyProjectsRequested.add(task.id);
        vscode.postMessage({ type: 'listAntigravityProjects', taskId: task.id });
      }
      if (pendingInitialAdviceLanding) {
        pendingInitialAdviceLanding = false;
        const { modules, activeMods, staleMods, archivedMods } = partitionTaskModules(task);
        if (modules.length > 0) {
          activeView = 'module';
          const first = activeMods[0] || staleMods[0] || archivedMods[0];
          selectedModuleId = first ? first.id : '';
        } else {
          activeView = 'commands';
        }
      }
      if (activeView === 'module') {
        resolveSelectedModule(task);
      }

      let rightBodyHtml = '';
      if (activeView === 'basic') {
        rightBodyHtml = renderBasicPageHtml(task);
      } else if (activeView === 'commands') {
        rightBodyHtml = renderAdviceSettingsModeHtml(task);
      } else if (activeView === 'aiSync') {
        rightBodyHtml = renderAiSyncPageHtml(task);
      } else {
        rightBodyHtml = renderModuleWorkspaceHtml(task);
      }

      const compatSubTab = activeView === 'basic' ? 'archive' : 'advice';
      app.innerHTML = \`
        <div class="td-workspace" data-td-view="\${activeView}" data-td-subtab="\${compatSubTab}">
          \${renderLeftSidebarHtml(task)}
          <main id="td-right-pane" class="td-right">
            <div class="td-right-inner">
              \${rightBodyHtml}
            </div>
          </main>
        </div>
      \`;

      autoResizeAll();
      if (activeView === 'module') {
        syncModuleNoteEditorDom(true);
      }
      maybeRequestModulesHealth(task, false);
      const nextRight = document.getElementById('td-right-pane');
      if (nextRight && prevRightScrollTop > 0) nextRight.scrollTop = prevRightScrollTop;
      const nextLeft = document.getElementById('td-left-modules-scroll');
      if (nextLeft && prevLeftScrollTop > 0) nextLeft.scrollTop = prevLeftScrollTop;
      try {
        if (window.parent && window.parent !== window) {
          const taskLabel = String(task.title || '').trim();
          window.parent.postMessage({
            __acpTabMeta: true,
            viewId: VIEW_ID,
            kind: 'taskDetail',
            title: taskLabel || '本主题',
            taskId: task.id,
            subTab: compatSubTab
          }, '*');
        }
      } catch {}
    }

    function applyEditFromInput(el) {
      const task = resolveTargetTask();
      if (!task || !el) return;
      const val = String(el.value || '');
      if (el.id === 'td-title-input') {
        if (val.trim()) {
          task.title = val.trim();
          const headEl = document.querySelector('.td-task-heading');
          if (headEl) {
            headEl.textContent = task.title;
            headEl.title = task.title;
          }
        }
        return;
      }
      if (el.id === 'mod-title-input') {
        const modId = el.getAttribute('data-module-id') || selectedModuleId;
        const mod = getTaskModules(task).find(m => m.id === modId);
        if (!mod) return;
        const trimmed = val.trim().slice(0, 24);
        if (trimmed) {
          mod.name = trimmed;
          mod.updatedAt = new Date().toISOString();
          const leftRow = document.querySelector('.td-mod-nav-item[data-module-id="' + mod.id + '"] .td-mod-nav-name');
          if (leftRow) leftRow.textContent = mod.name;
          const leftWrap = document.querySelector('.td-mod-nav-item[data-module-id="' + mod.id + '"]');
          if (leftWrap) leftWrap.title = mod.name;
        }
        return;
      }
      if (el.id === 'mod-note-textarea') {
        const modId = el.getAttribute('data-module-id') || selectedModuleId;
        const mod = getTaskModules(task).find(m => m.id === modId);
        if (!mod) return;
        const cleaned = val.slice(0, MODULE_NOTE_MAX_CHARS);
        if (cleaned.trim()) mod.contextNote = cleaned;
        else delete mod.contextNote;
        mod.updatedAt = new Date().toISOString();
        return;
      }
      const linkScanIdxAttr = el.getAttribute('data-link-scan-idx');
      if (linkScanIdxAttr !== null) {
        const sIdx = parseInt(linkScanIdxAttr, 10);
        if (Number.isFinite(sIdx) && sIdx >= 0) {
          const links = ensureWritableProjectLinks(task);
          if (links[sIdx]) {
            if (el.checked) delete links[sIdx].scanEnabled;
            else links[sIdx].scanEnabled = false;
          }
        }
        return;
      }
      const linkIdxAttr = el.getAttribute('data-link-idx');
      const linkPart = el.getAttribute('data-link-part');
      if (linkIdxAttr !== null && (linkPart === 'title' || linkPart === 'path')) {
        const idx = parseInt(linkIdxAttr, 10);
        if (!Number.isFinite(idx) || idx < 0) return;
        const linkRole = el.getAttribute('data-link-role') || '';
        const links = ensureWritableProjectLinks(task);
        while (links.length <= idx) {
          const isRelatedSlot = linkRole !== 'ai';
          links.push({
            id: makeLinkId(),
            title: '',
            path: '',
            ...(isRelatedSlot ? { role: 'related', scanEnabled: false } : {})
          });
        }
        draftRowCounts[task.id] = Math.max(draftRowCounts[task.id] || 1, links.length);
        if (linkPart === 'title') {
          links[idx].title = val;
        } else {
          const cleaned = val.trim().replace(/^(['"])(.*)\\1$/, '$2').trim();
          links[idx].path = cleaned;
          if (linkRole === 'ai') {
            const wasAi = links[idx].role === 'ai';
            links.forEach((l, i) => {
              if (i !== idx && l && l.role === 'ai') l.role = 'related';
            });
            links[idx].role = 'ai';
            if (!wasAi) delete links[idx].scanEnabled;
          } else if (linkRole === 'related' && !links[idx].role) {
            links[idx].role = 'related';
          }
          syncTaskProjectPathFromLinksClient(task, links);
        }
        const row = el.closest('.proj-link-row');
        if (row) {
          const curPath = String((links[idx] && links[idx].path) || '').trim();
          const wrap = el.closest('.proj-link-path-wrap');
          if (wrap) syncProjectPathDisplay(wrap);
          const curTitle = String((links[idx] && links[idx].title) || '').trim();
          const hasPath = Boolean(curPath);
          row.querySelectorAll('[data-action="jump-project-path"], [data-action="copy-project-path"]').forEach(btn => {
            btn.disabled = !hasPath;
          });
          const removeBtn = row.querySelector('[data-action="remove-project-link"]');
          if (removeBtn) {
            const canRem = links.length > 1 || Boolean(curTitle || curPath);
            removeBtn.disabled = !canRem;
            removeBtn.style.display = canRem ? '' : 'none';
          }
        }
      }
    }

    document.addEventListener('compositionstart', () => { isComposing = true; });
    document.addEventListener('compositionend', (e) => {
      isComposing = false;
      const el = e.target;
      if (el && el.id === 'td-mod-ctx-search') {
        ctxMenuSearchQuery = String(el.value || '');
        refreshMoveTargetSublistOnly();
        return;
      }
      if (el && el.id === 'advice-catalog-global-filter') {
        adviceCatalogGlobalFilter = String(el.value || '');
        refreshAdviceCatalogGlobalOnly();
        return;
      }
      if (el && el.id === 'advice-usage-rule-input') {
        editingUsageNoteDraft = String(el.value || '');
        return;
      }
      if (el && el.id === 'mod-paste-paths') {
        modulePasteDraft = String(el.value || '');
        return;
      }
      applyEditFromInput(el);
      if (el && el.id === 'mod-note-textarea') {
        scheduleModuleNoteBackdropSync();
      }
      schedulePersist(350);
    });

    document.addEventListener('input', (e) => {
      const el = e.target;
      if (!el) return;
      if (el.id === 'td-mod-ctx-search') {
        ctxMenuSearchQuery = String(el.value || '');
        refreshMoveTargetSublistOnly();
        return;
      }
      if (el.id === 'advice-catalog-global-filter') {
        adviceCatalogGlobalFilter = String(el.value || '');
        refreshAdviceCatalogGlobalOnly();
        return;
      }
      if (el.id === 'advice-usage-rule-input') {
        editingUsageNoteDraft = String(el.value || '');
        return;
      }
      if (el.id === 'mod-paste-paths') {
        modulePasteDraft = String(el.value || '');
        return;
      }
      applyEditFromInput(el);
      if (el.id === 'mod-note-textarea') {
        scheduleModuleNoteBackdropSync();
      }
      if (!isComposing) schedulePersist(350);
    });

    document.addEventListener('change', (e) => {
      const el = e.target;
      if (!el) return;
      if (el.id === 'td-mod-ctx-search') {
        return;
      }
      if (el.getAttribute && el.getAttribute('data-module-setting') === 'recent-files-enabled') {
        const targetTask = resolveTargetTask();
        if (!targetTask) return;
        targetTask.recentFilesEnabled = Boolean(el.checked);
        if (targetTask.recentFilesEnabled && !targetTask.recentFilesDir) {
          targetTask.recentFilesDir = '';
          delete targetTask.recentFilesDir;
        }
        targetTask.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast(targetTask.recentFilesEnabled ? '已开启「最近本地文件」（写草稿时显示在写作助手里）' : '已关闭「最近本地文件」');
        return;
      }
      if (el.getAttribute && el.getAttribute('data-sync-proposal-idx') !== null) {
        if (!moduleSyncState) return;
        const idx = parseInt(el.getAttribute('data-sync-proposal-idx') || '-1', 10);
        if (!Number.isFinite(idx) || idx < 0) return;
        if (el.checked) moduleSyncState.selected.add(idx);
        else moduleSyncState.selected.delete(idx);
        const applyBtn = document.querySelector('[data-action="apply-module-sync-proposals"]');
        if (applyBtn) {
          applyBtn.textContent = '按勾选更新模块（' + moduleSyncState.selected.size + '）';
          applyBtn.disabled = moduleSyncState.selected.size === 0;
        }
        return;
      }
      if (el.id === 'advice-include-global-chk') {
        const targetTask = resolveTargetTask();
        if (!targetTask) return;
        if (!targetTask.aiConfig || typeof targetTask.aiConfig !== 'object') targetTask.aiConfig = {};
        targetTask.aiConfig.includeGlobal = Boolean(el.checked);
        persistNow(true);
        adviceCatalogScanning = true;
        render();
        vscode.postMessage({ type: 'scanTaskAiConfig', taskId: targetTask.id, includeGlobal: Boolean(el.checked) });
        return;
      }
      if (el.id === 'mod-paste-paths') {
        modulePasteDraft = String(el.value || '');
        return;
      }
      if (el.id === 'mod-title-input' || el.id === 'mod-note-textarea') {
        applyEditFromInput(el);
        if (el.id === 'mod-note-textarea') syncModuleNoteEditorDom(false);
        persistNow(true);
        return;
      }
      applyEditFromInput(el);
      persistNow(true);
      if (el.hasAttribute('data-link-scan-idx')) render();
      if (el.getAttribute('data-link-part') === 'path' && String(el.value || '').trim()) {
        const targetTask = resolveTargetTask();
        if (targetTask) {
          vscode.postMessage({ type: 'scanTaskAiConfig', taskId: targetTask.id, silent: true });
        }
      }
    });

    function isTextInputFocused() {
      if (isComposing) return true;
      const el = document.activeElement;
      if (!el) return false;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName === 'INPUT') {
        const t = String(el.type || 'text').toLowerCase();
        return t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit';
      }
      return false;
    }

    document.addEventListener('focusout', (e) => {
      const el = e.target;
      if (!el) return;
      if (
        el.id === 'td-title-input' ||
        el.id === 'mod-title-input' ||
        el.id === 'mod-note-textarea' ||
        el.hasAttribute('data-link-idx')
      ) {
        if (el.id === 'mod-title-input' && !String(el.value || '').trim()) {
          const curTask = resolveTargetTask();
          const mod = curTask ? getTaskModules(curTask).find(m => m.id === (el.getAttribute('data-module-id') || selectedModuleId)) : null;
          if (mod) el.value = mod.name || '未命名活动模块';
        }
        if (el.id === 'mod-note-textarea') syncModuleNoteEditorDom(false);
        if (persistTimer) persistNow(true);
      }
      if (el.getAttribute('data-link-part') === 'path') {
        const wrap = el.closest('.proj-link-path-wrap');
        requestAnimationFrame(() => syncProjectPathDisplay(wrap));
      }
      if (el.id === 'mod-paste-paths') {
        modulePasteDraft = String(el.value || '');
      }
      if (pendingDeferredRender) {
        setTimeout(() => {
          if (pendingDeferredRender && !isTextInputFocused() && !isContextMenuOpen()) {
            pendingDeferredRender = false;
            render();
          }
        }, 0);
      }
    });

    function flushBlurComposingAndPersist() {
      const wasComposing = isComposing;
      isComposing = false;
      const activeEl = document.activeElement;
      const isTransientFilter = Boolean(activeEl && (activeEl.id === 'td-mod-ctx-search' || activeEl.id === 'advice-catalog-global-filter'));
      const isEditingText = Boolean(activeEl && !isTransientFilter && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA'));
      if (activeEl && !isTransientFilter) applyEditFromInput(activeEl);
      if (persistTimer || (wasComposing && isEditingText)) {
        persistNow(true);
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        hideModuleContextMenu();
        flushBlurComposingAndPersist();
      }
    });

    window.addEventListener('pagehide', () => {
      hideModuleContextMenu();
      flushBlurComposingAndPersist();
    });

    window.addEventListener('blur', () => {
      hideModuleContextMenu();
      flushBlurComposingAndPersist();
      if (pendingDeferredRender && !isTextInputFocused()) {
        pendingDeferredRender = false;
        render();
      }
    });

    window.addEventListener('resize', () => {
      requestAnimationFrame(() => {
        autoResizeAll();
        if (activeView === 'module') syncModuleNoteEditorDom(true);
      });
    });

    document.addEventListener('contextmenu', (e) => {
      const modItem = e.target && e.target.closest ? e.target.closest('.td-mod-nav-item[data-module-id]') : null;
      if (!modItem) return;
      e.preventDefault();
      openModuleContextMenu(e.clientX, e.clientY, modItem.getAttribute('data-module-id') || '');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isContextMenuOpen() && !e.isComposing && !isComposing) {
        e.preventDefault();
        const searchEl = document.getElementById('td-mod-ctx-search');
        if (searchEl && document.activeElement === searchEl && (ctxMenuSearchQuery || searchEl.value)) {
          ctxMenuSearchQuery = '';
          searchEl.value = '';
          refreshMoveTargetSublistOnly();
        } else {
          hideModuleContextMenu();
        }
        return;
      }
      const target = e.target;
      if (!target) return;
      if (target.id === 'advice-catalog-global-filter' && e.key === 'Escape' && !e.isComposing && !isComposing) {
        if (adviceCatalogGlobalFilter || target.value) {
          e.preventDefault();
          adviceCatalogGlobalFilter = '';
          target.value = '';
          refreshAdviceCatalogGlobalOnly();
        } else {
          target.blur();
        }
        return;
      }
      if (target.id === 'advice-usage-rule-input') {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !isComposing) {
          e.preventDefault();
          document.querySelector('[data-action="save-advice-usage-rule"]')?.click();
        } else if (e.key === 'Escape' && !e.isComposing && !isComposing) {
          e.preventDefault();
          document.querySelector('[data-action="cancel-advice-usage-rule"]')?.click();
        }
        return;
      }
      if (target.id === 'mod-title-input' && e.key === 'Enter' && !e.isComposing && !isComposing) {
        e.preventDefault();
        const noteEl = document.getElementById('mod-note-textarea');
        if (noteEl) noteEl.focus();
        return;
      }
      if (target.getAttribute && target.getAttribute('data-md-editor') === 'true') {
        const isMod = e.metaKey || e.ctrlKey;
        const k = (e.key || '').toLowerCase();
        if (isMod && k === 'b') {
          e.preventDefault();
          applyModuleMarkdownFormat(target, 'bold');
          return;
        }
        if (isMod && (k === 'e' || k === 'k')) {
          e.preventDefault();
          applyModuleMarkdownFormat(target, 'code');
          return;
        }
        if (isMod && k === 'l') {
          e.preventDefault();
          applyModuleMarkdownFormat(target, 'task');
          return;
        }
        const wrapPairs = { '\`': '\`', '*': '*', '"': '"', '(': ')', '[': ']' };
        const start = target.selectionStart || 0;
        const end = target.selectionEnd || 0;
        if (!isMod && !e.altKey && !e.isComposing && !isComposing && wrapPairs[e.key] && start !== end) {
          e.preventDefault();
          const val = target.value || '';
          const closeChar = wrapPairs[e.key];
          target.value = val.slice(0, start) + e.key + val.slice(start, end) + closeChar + val.slice(end);
          target.setSelectionRange(start + 1, end + 1);
          applyEditFromInput(target);
          scheduleModuleNoteBackdropSync();
          schedulePersist(350);
          return;
        }
        if (e.key === 'Tab' && !e.isComposing && !isComposing) {
          e.preventDefault();
          const val = target.value || '';
          const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
          let lineEnd = val.indexOf('\\n', end);
          if (lineEnd === -1) lineEnd = val.length;
          const block = val.slice(lineStart, lineEnd);
          const lines = block.split('\\n');
          if (e.shiftKey) {
            let removedBeforeStart = 0;
            let totalRemoved = 0;
            const outLines = lines.map((line, i) => {
              const m = line.match(/^ {1,2}|^\\t/);
              const rm = m ? m[0].length : 0;
              if (i === 0) removedBeforeStart = Math.min(rm, Math.max(0, start - lineStart));
              totalRemoved += rm;
              return line.slice(rm);
            });
            target.value = val.slice(0, lineStart) + outLines.join('\\n') + val.slice(lineEnd);
            target.setSelectionRange(Math.max(lineStart, start - removedBeforeStart), Math.max(lineStart, end - totalRemoved));
          } else if (start === end && lines.length === 1 && start > lineStart && !/^\\s*([-*]|\\d+\\.)\\s/.test(lines[0])) {
            target.value = val.slice(0, start) + '  ' + val.slice(end);
            target.setSelectionRange(start + 2, start + 2);
          } else {
            const inLines = lines.map(line => '  ' + line);
            target.value = val.slice(0, lineStart) + inLines.join('\\n') + val.slice(lineEnd);
            target.setSelectionRange(start + 2, end + inLines.length * 2);
          }
          applyEditFromInput(target);
          scheduleModuleNoteBackdropSync();
          schedulePersist(350);
          return;
        }
        if (e.key === 'Enter' && !e.shiftKey && !isMod && !e.isComposing && !isComposing && start === end) {
          const val = target.value || '';
          const lineStart = val.lastIndexOf('\\n', start - 1) + 1;
          const upToCursor = val.slice(lineStart, start);
          const taskMatch = upToCursor.match(/^(\\s*)([-*])\\s\\[(?: |x|X)\\]\\s(.*)$/);
          const ulMatch = !taskMatch && upToCursor.match(/^(\\s*)([-*•])\\s(.*)$/);
          const olMatch = !taskMatch && !ulMatch && upToCursor.match(/^(\\s*)(\\d+)\\.\\s(.*)$/);
          const qtMatch = !taskMatch && !ulMatch && !olMatch && upToCursor.match(/^(\\s*>\\s)(.*)$/);
          const m = taskMatch || ulMatch || olMatch || qtMatch;
          if (m) {
            e.preventDefault();
            const bodyText = taskMatch ? taskMatch[3] : (ulMatch ? ulMatch[3] : (olMatch ? olMatch[3] : qtMatch[2]));
            if (!bodyText.trim()) {
              target.value = val.slice(0, lineStart) + val.slice(start);
              target.setSelectionRange(lineStart, lineStart);
            } else {
              let nextPrefix = '';
              if (taskMatch) nextPrefix = taskMatch[1] + taskMatch[2] + ' [ ] ';
              else if (ulMatch) nextPrefix = ulMatch[1] + ulMatch[2] + ' ';
              else if (olMatch) nextPrefix = olMatch[1] + (Number(olMatch[2]) + 1) + '. ';
              else nextPrefix = qtMatch[1];
              const insert = '\\n' + nextPrefix;
              target.value = val.slice(0, start) + insert + val.slice(end);
              const pos = start + insert.length;
              target.setSelectionRange(pos, pos);
            }
            applyEditFromInput(target);
            scheduleModuleNoteBackdropSync();
            schedulePersist(350);
          }
        }
      }
    });

    document.addEventListener('click', (e) => {
      if (isContextMenuOpen() && !(e.target && e.target.closest && e.target.closest('#td-mod-ctx-menu, [data-action="open-module-ctx-menu"]'))) {
        hideModuleContextMenu();
      }
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      const btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || btn.disabled) return;
      const action = btn.getAttribute('data-action');
      const task = resolveTargetTask();
      if (!task) return;

      if (action === 'open-module-ctx-menu') {
        e.stopPropagation();
        const modId = btn.getAttribute('data-module-id') || '';
        const rect = btn.getBoundingClientRect();
        openModuleContextMenu(rect.right - 184, rect.bottom + 4, modId, 'main');
        return;
      }
      if (action === 'open-move-module-submenu') {
        e.stopPropagation();
        const modId = btn.getAttribute('data-module-id') || ctxMenuModuleId;
        openModuleContextMenu(ctxMenuAnchor.x, ctxMenuAnchor.y, modId, 'move-task');
        return;
      }
      if (action === 'back-module-ctx-menu') {
        e.stopPropagation();
        const modId = btn.getAttribute('data-module-id') || ctxMenuModuleId;
        openModuleContextMenu(ctxMenuAnchor.x, ctxMenuAnchor.y, modId, 'main');
        return;
      }
      if (action === 'move-active-module-to-task') {
        const modId = btn.getAttribute('data-module-id') || ctxMenuModuleId;
        const targetTaskId = btn.getAttribute('data-target-task-id') || '';
        hideModuleContextMenu();
        if (!modId || !targetTaskId || targetTaskId === task.id) return;
        flushBlurComposingAndPersist();
        vscode.postMessage({
          type: 'moveActiveModuleToTask',
          sourceTaskId: task.id,
          targetTaskId,
          moduleId: modId
        });
        return;
      }

      if (isContextMenuOpen()) {
        hideModuleContextMenu();
      }

      if (action === 'select-td-view') {
        const targetView = btn.getAttribute('data-td-target') || 'basic';
        if (targetView !== activeView) {
          flushBlurComposingAndPersist();
          activeView = targetView;
          editingUsageNoteKey = '';
          editingUsageNoteDraft = '';
          modulePasteOpen = false;
          modulePasteDraft = '';
          render();
          const rightPane = document.getElementById('td-right-pane');
          if (rightPane) rightPane.scrollTop = 0;
        }
        return;
      }
      if (action === 'select-active-module') {
        const modId = btn.getAttribute('data-module-id') || '';
        if (!modId) return;
        if (activeView !== 'module' || selectedModuleId !== modId) {
          flushBlurComposingAndPersist();
          activeView = 'module';
          selectedModuleId = modId;
          modulePasteOpen = false;
          modulePasteDraft = '';
          render();
          const rightPane = document.getElementById('td-right-pane');
          if (rightPane) rightPane.scrollTop = 0;
        }
        return;
      }
      if (action === 'focus-module-title') {
        const inp = document.getElementById('mod-title-input');
        if (inp) {
          inp.focus();
          inp.select();
        }
        return;
      }
      if (action === 'mod-md-fmt') {
        const fmt = btn.getAttribute('data-fmt') || '';
        const ta = document.getElementById('mod-note-textarea');
        if (ta && fmt) applyModuleMarkdownFormat(ta, fmt);
        return;
      }
      if (action === 'return-to-node') {
        if (persistTimer) persistNow(true);
        const targetNodeId = returnNodeId;
        returnNodeId = '';
        if (targetNodeId) {
          vscode.postMessage({ type: 'openInEditor', taskId: task.id, nodeId: targetNodeId, preserveFocus: false });
        }
        return;
      }
      if (action === 'toggle-advice-more-commands') {
        adviceMoreCommandsExpanded = !adviceMoreCommandsExpanded;
        render();
        return;
      }
      if (action === 'toggle-advice-paused-commands') {
        advicePausedExpanded = !advicePausedExpanded;
        render();
        return;
      }
      if (action === 'toggle-advice-item-quick') {
        const itemKey = btn.getAttribute('data-item-key') || '';
        if (!itemKey) return;
        if (!task.aiConfig || typeof task.aiConfig !== 'object') task.aiConfig = {};
        let curList = Array.isArray(task.aiConfig.quickKeys) ? [...task.aiConfig.quickKeys] : [];
        if (!task.aiConfig.quickCustomized) {
          for (const defKey of ['builtin:plan', 'builtin:grill-me']) {
            if (!curList.includes(defKey)) curList.push(defKey);
          }
          task.aiConfig.quickCustomized = true;
        }
        if (curList.includes(itemKey)) {
          task.aiConfig.quickKeys = curList.filter(k => k !== itemKey);
          showToast('已移出写草稿常用区');
        } else {
          task.aiConfig.quickKeys = [...curList, itemKey];
          showToast('★ 已设为写草稿常用');
        }
        persistNow(true);
        render();
        return;
      }
      if (action === 'toggle-advice-item-shelve') {
        const itemKey = btn.getAttribute('data-item-key') || '';
        if (!itemKey) return;
        if (!task.aiConfig || typeof task.aiConfig !== 'object') task.aiConfig = {};
        const curList = Array.isArray(task.aiConfig.shelvedKeys) ? task.aiConfig.shelvedKeys : [];
        if (curList.includes(itemKey)) {
          task.aiConfig.shelvedKeys = curList.filter(k => k !== itemKey);
          showToast('✓ 已恢复启用这条指令');
        } else {
          task.aiConfig.shelvedKeys = [...curList, itemKey];
          advicePausedExpanded = true;
          showToast('已在本主题停用（可在下方「本主题已停用指令」恢复，不影响原工具）');
        }
        persistNow(true);
        render();
        return;
      }
      if (action === 'edit-advice-usage-rule') {
        const itemKey = btn.getAttribute('data-item-key') || '';
        if (!itemKey) return;
        let matchedItem = getBuiltinAdvisorCommandsClient('antigravity').find(b => b.key === itemKey);
        if (!matchedItem) {
          for (const grp of getActionableCatalogGroups(task)) {
            const hit = [...(grp.projectItems || []), ...(grp.globalItems || [])].find(x => x && x.key === itemKey);
            if (hit) { matchedItem = hit; break; }
          }
        }
        const resolved = resolveEffectiveUsageNoteClient(task, matchedItem || { key: itemKey }, state.globalSkillUsageNotes, studioIndexClientCache);
        editingUsageNoteKey = itemKey;
        editingUsageNoteDraft = resolved.customOnlyText || '';
        render();
        requestAnimationFrame(() => {
          const el = document.getElementById('advice-usage-rule-input');
          if (el) {
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
          }
        });
        return;
      }
      if (action === 'cancel-advice-usage-rule') {
        editingUsageNoteKey = '';
        editingUsageNoteDraft = '';
        render();
        return;
      }
      if (action === 'save-advice-usage-rule' || action === 'clear-advice-usage-rule') {
        const itemKey = btn.getAttribute('data-item-key') || editingUsageNoteKey;
        if (!itemKey) return;
        const saveGlobally = btn.getAttribute('data-save-globally') === 'true';
        const inp = document.getElementById('advice-usage-rule-input');
        const nextVal = action === 'clear-advice-usage-rule'
          ? ''
          : String((inp ? inp.value : editingUsageNoteDraft) || '').replace(/\\s+/g, ' ').trim().slice(0, 140);
        if (!task.aiConfig || typeof task.aiConfig !== 'object') task.aiConfig = {};
        if (!task.aiConfig.skillUsageNotes || typeof task.aiConfig.skillUsageNotes !== 'object') {
          task.aiConfig.skillUsageNotes = {};
        }
        if (nextVal) {
          task.aiConfig.skillUsageNotes[itemKey] = nextVal;
        } else {
          delete task.aiConfig.skillUsageNotes[itemKey];
          if (Object.keys(task.aiConfig.skillUsageNotes).length === 0) delete task.aiConfig.skillUsageNotes;
        }
        if (saveGlobally) {
          if (!state.globalSkillUsageNotes || typeof state.globalSkillUsageNotes !== 'object') {
            state.globalSkillUsageNotes = {};
          }
          if (nextVal) {
            state.globalSkillUsageNotes[itemKey] = nextVal;
          } else {
            delete state.globalSkillUsageNotes[itemKey];
            if (Object.keys(state.globalSkillUsageNotes).length === 0) delete state.globalSkillUsageNotes;
          }
        }
        editingUsageNoteKey = '';
        editingUsageNoteDraft = '';
        persistNow(true);
        render();
        showToast(nextVal ? '✓ 已保存适用场景（回到需求页即可看到）' : '已恢复默认说明');
        return;
      }
      if (action === 'study-advice-usage-rule') {
        const itemKey = btn.getAttribute('data-item-key') || '';
        if (!itemKey || studyingUsageRuleKeys.has(itemKey)) return;
        const itemName = btn.getAttribute('data-item-name') || itemKey;
        const triggerText = btn.getAttribute('data-item-trigger') || '';
        const toolLabel = btn.getAttribute('data-tool-label') || '';
        const filePath = btn.getAttribute('data-file-path') || '';
        const saveGlobally = btn.getAttribute('data-save-globally') === 'true';
        const engineSelVal = (adviceAnalysisConfig && adviceAnalysisConfig.engine && adviceAnalysisConfig.engine !== 'auto')
          ? adviceAnalysisConfig.engine
          : 'claude';
        studyingUsageRuleKeys.add(itemKey);
        render();
        vscode.postMessage({
          type: 'studySkillUsageRule',
          taskId: task.id,
          itemKey,
          itemName,
          triggerText,
          toolLabel,
          filePath,
          saveGlobally,
          engine: engineSelVal
        });
        return;
      }
      if (action === 'rescan-task-ai-config') {
        if (adviceCatalogScanning) return;
        adviceCatalogScanning = true;
        render();
        const includeGlobal = !(task.aiConfig && task.aiConfig.includeGlobal === false);
        vscode.postMessage({ type: 'scanTaskAiConfig', taskId: task.id, includeGlobal });
        return;
      }

      if (action === 'open-ai-file') {
        const fp = btn.getAttribute('data-file-path') || '';
        if (fp) vscode.postMessage({ type: 'openLocalFile', filePath: fp });
        return;
      }

      if (action === 'pick-agy-projects') {
        vscode.postMessage({ type: 'pickAntigravityProjects', taskId: task.id });
        return;
      }
      if (action === 'clear-agy-projects') {
        vscode.postMessage({ type: 'setTaskAgyProjects', taskId: task.id, projectIds: [] });
        return;
      }
      if (action === 'inherit-agy-projects') {
        vscode.postMessage({ type: 'setTaskAgyProjects', taskId: task.id, inherit: true });
        return;
      }
      if (action === 'one-click-agy-bind') {
        const projectId = btn.getAttribute('data-project-id') || '';
        if (projectId) vscode.postMessage({ type: 'setTaskAgyProjects', taskId: task.id, projectIds: [projectId] });
        return;
      }

      // 活动模块管理
      if (action === 'toggle-stale-modules') {
        staleModulesExpanded = !staleModulesExpanded;
        render();
        return;
      }
      if (action === 'toggle-archived-modules') {
        archivedModulesExpanded = !archivedModulesExpanded;
        render();
        return;
      }
      if (action === 'add-active-module') {
        flushBlurComposingAndPersist();
        if (!Array.isArray(task.activeModules)) task.activeModules = [];
        const nowIso = new Date().toISOString();
        const newMod = {
          id: makeModuleId(),
          name: '未命名活动模块',
          description: '',
          paths: [],
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso
        };
        task.activeModules.unshift(newMod);
        activeView = 'module';
        selectedModuleId = newMod.id;
        modulePasteOpen = false;
        modulePasteDraft = '';
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        const createdTitleInp = document.getElementById('mod-title-input');
        if (createdTitleInp) {
          createdTitleInp.focus();
          createdTitleInp.select();
        }
        showToast('已新建活动模块，右侧编辑即时自动保存');
        return;
      }
      if (action === 'toggle-module-paste-paths') {
        modulePasteOpen = !modulePasteOpen;
        if (!modulePasteOpen) modulePasteDraft = '';
        render();
        if (modulePasteOpen) {
          requestAnimationFrame(() => document.getElementById('mod-paste-paths')?.focus());
        }
        return;
      }
      if (action === 'confirm-paste-module-paths') {
        const modId = btn.getAttribute('data-module-id') || selectedModuleId;
        const mod = getTaskModules(task).find(m => m.id === modId);
        const pasteEl = document.getElementById('mod-paste-paths');
        const raw = String((pasteEl ? pasteEl.value : modulePasteDraft) || '').trim();
        if (!mod || !raw) {
          showToast('请先粘贴文件或文件夹路径');
          return;
        }
        const added = mergeModulePathsFromText(mod, raw);
        modulePasteDraft = '';
        modulePasteOpen = false;
        mod.updatedAt = new Date().toISOString();
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast(added > 0 ? ('已加入 ' + added + ' 条路径') : '这些路径已经在列表里了');
        return;
      }
      if (action === 'archive-active-module') {
        const moduleId = btn.getAttribute('data-module-id') || selectedModuleId;
        const mod = getTaskModules(task).find(m => m.id === moduleId);
        if (!mod) return;
        flushBlurComposingAndPersist();
        mod.status = 'archived';
        mod.updatedAt = new Date().toISOString();
        archivedModulesExpanded = true;
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast('已归档「' + mod.name + '」，可在左栏「已归档」里恢复');
        return;
      }
      if (action === 'restore-active-module') {
        const moduleId = btn.getAttribute('data-module-id') || selectedModuleId;
        const mod = getTaskModules(task).find(m => m.id === moduleId);
        if (!mod) return;
        const nowIso = new Date().toISOString();
        mod.status = 'active';
        mod.lastUsedAt = nowIso;
        mod.updatedAt = nowIso;
        activeView = 'module';
        selectedModuleId = mod.id;
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast('已恢复启用「' + mod.name + '」');
        return;
      }
      if (action === 'delete-active-module') {
        const moduleId = btn.getAttribute('data-module-id') || selectedModuleId;
        const mod = getTaskModules(task).find(m => m.id === moduleId);
        if (!mod) return;
        flushBlurComposingAndPersist();
        vscode.postMessage({ type: 'confirmDeleteActiveModule', taskId: task.id, moduleId: mod.id });
        return;
      }
      if (action === 'remove-module-path') {
        const moduleId = btn.getAttribute('data-module-id') || selectedModuleId;
        const pathIdx = parseInt(btn.getAttribute('data-path-idx') || '-1', 10);
        const mod = getTaskModules(task).find(m => m.id === moduleId);
        if (!mod || !Array.isArray(mod.paths) || pathIdx < 0 || pathIdx >= mod.paths.length) return;
        mod.paths.splice(pathIdx, 1);
        mod.updatedAt = new Date().toISOString();
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast('已从模块里删减路径（不影响磁盘文件）');
        return;
      }
      if (action === 'pick-module-files' || action === 'pick-module-folders') {
        flushBlurComposingAndPersist();
        vscode.postMessage({
          type: 'pickModulePaths',
          taskId: task.id,
          modulePickMode: action === 'pick-module-folders' ? 'folder' : 'file'
        });
        return;
      }
      if (action === 'module-write-draft') {
        const moduleId = btn.getAttribute('data-module-id') || selectedModuleId;
        if (!moduleId) return;
        flushBlurComposingAndPersist();
        vscode.postMessage({ type: 'createDraftWithModule', taskId: task.id, moduleId });
        return;
      }
      if (action === 'ai-sync-modules') {
        flushBlurComposingAndPersist();
        activeView = 'aiSync';
        if (moduleSyncState && moduleSyncState.loading && moduleSyncState.taskId === task.id) {
          render();
          return;
        }
        moduleSyncState = {
          taskId: task.id,
          loading: true,
          ok: true,
          error: '',
          result: null,
          selected: new Set()
        };
        render();
        const eng = (adviceAnalysisConfig && adviceAnalysisConfig.engine && adviceAnalysisConfig.engine !== 'auto')
          ? adviceAnalysisConfig.engine
          : 'claude';
        vscode.postMessage({ type: 'aiSyncActiveModules', taskId: task.id, engine: eng });
        return;
      }
      if (action === 'dismiss-module-sync') {
        const closing = moduleSyncState;
        const isEmptyConfirmed = Boolean(
          closing &&
          closing.taskId === task.id &&
          closing.ok &&
          closing.result &&
          Array.isArray(closing.result.proposals) &&
          closing.result.proposals.length === 0
        );
        moduleSyncState = null;
        activeView = 'module';
        render();
        if (isEmptyConfirmed) {
          vscode.postMessage({ type: 'markModulesSynced', taskId: task.id });
        }
        return;
      }
      if (action === 'apply-module-sync-proposals') {
        const st = moduleSyncState;
        if (!st || st.taskId !== task.id || !st.result) return;
        const proposals = Array.isArray(st.result.proposals) ? st.result.proposals : [];
        if (!Array.isArray(task.activeModules)) task.activeModules = [];
        const nowIso = new Date().toISOString();
        let applied = 0;
        let lastTouchedId = '';
        proposals.forEach((p, idx) => {
          if (!st.selected.has(idx) || !p) return;
          if (p.kind === 'add') {
            const name = String(p.name || '').trim().slice(0, 24);
            if (!name) return;
            const dup = task.activeModules.find(m => m && m.status !== 'archived' && String(m.name || '').trim().toLowerCase() === name.toLowerCase());
            if (dup) return;
            const addedId = makeModuleId();
            task.activeModules.push({
              id: addedId,
              name,
              description: String(p.description || '').trim().slice(0, 80),
              ...(typeof p.contextNote === 'string' && p.contextNote.trim() ? { contextNote: p.contextNote.trim().slice(0, MODULE_NOTE_MAX_CHARS) } : {}),
              ...(Array.isArray(p.keywords) && p.keywords.length > 0 ? { keywords: p.keywords.slice(0, 8) } : {}),
              paths: Array.isArray(p.paths) ? Array.from(new Set(p.paths.filter(Boolean))) : [],
              status: 'active',
              createdAt: nowIso,
              updatedAt: nowIso
            });
            lastTouchedId = addedId;
            applied += 1;
          } else if (p.kind === 'update') {
            const mod = task.activeModules.find(m => m && m.id === p.moduleId);
            if (!mod) return;
            if (p.name) mod.name = String(p.name).trim().slice(0, 24);
            if (typeof p.description === 'string') mod.description = p.description.trim().slice(0, 80);
            if (typeof p.contextNote === 'string') {
              const nextNote = p.contextNote.trim().slice(0, MODULE_NOTE_MAX_CHARS);
              if (nextNote) mod.contextNote = nextNote;
              else delete mod.contextNote;
            }
            if (Array.isArray(p.keywords) && p.keywords.length > 0) mod.keywords = p.keywords.slice(0, 8);
            if (Array.isArray(p.paths)) mod.paths = Array.from(new Set(p.paths.filter(Boolean)));
            mod.updatedAt = nowIso;
            lastTouchedId = mod.id;
            applied += 1;
          } else if (p.kind === 'archive') {
            const mod = task.activeModules.find(m => m && m.id === p.moduleId);
            if (!mod) return;
            mod.status = 'archived';
            mod.updatedAt = nowIso;
            applied += 1;
          }
        });
        moduleSyncState = null;
        activeView = 'module';
        if (lastTouchedId) selectedModuleId = lastTouchedId;
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        vscode.postMessage({ type: 'markModulesSynced', taskId: task.id });
        showToast(applied > 0 ? ('已应用 ' + applied + ' 条模块变化') : '没有勾选需要应用的变化');
        return;
      }
      if (action === 'refresh-modules-health') {
        maybeRequestModulesHealth(task, true);
        showToast('正在重新检查路径和文件夹变化…');
        return;
      }
      if (action === 'pick-recent-files-dir') {
        persistNow(true);
        vscode.postMessage({ type: 'pickRecentFilesDir', taskId: task.id });
        return;
      }
      if (action === 'reset-recent-files-dir') {
        delete task.recentFilesDir;
        task.recentFilesEnabled = true;
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast('已改回默认下载文件夹');
        return;
      }

      // Archive mode actions
      const idx = parseInt(btn.getAttribute('data-link-idx') || '0', 10);
      if (action === 'add-project-link') {
        const links = ensureWritableProjectLinks(task);
        links.push({ id: makeLinkId(), title: '', path: '', role: 'related', scanEnabled: false });
        draftRowCounts[task.id] = links.length;
        const newIdx = links.length - 1;
        render();
        requestAnimationFrame(() => {
          document.getElementById('td-link-title-' + newIdx)?.focus();
        });
        return;
      }
      if (action === 'promote-project-link-to-ai') {
        const links = ensureWritableProjectLinks(task);
        const target = links[idx];
        if (!target || !String(target.path || '').trim()) return;
        const prevAiIdx = resolveAiProjectLinkIndexClient(links);
        if (prevAiIdx >= 0 && prevAiIdx !== idx) links[prevAiIdx].role = 'related';
        target.role = 'ai';
        delete target.scanEnabled;
        syncTaskProjectPathFromLinksClient(task, links);
        persistNow(true);
        render();
        showToast('⭐ 已设为主工作文件夹，原主文件夹已保留到参考文件夹');
        return;
      }
      if (action === 'clear-ai-project-link') {
        const links = ensureWritableProjectLinks(task);
        const aiIdxToClear = resolveAiProjectLinkIndexClient(links);
        if (aiIdxToClear < 0) return;
        links.splice(aiIdxToClear, 1);
        links.forEach(l => {
          if (l && !l.role) l.role = 'related';
        });
        draftRowCounts[task.id] = Math.max(1, links.length);
        delete task.projectPath;
        persistNow(true);
        render();
        return;
      }
      if (action === 'pick-project-folder') {
        draftRowCounts[task.id] = Math.max(draftRowCounts[task.id] || 1, idx + 1);
        const linkRole = btn.getAttribute('data-link-role') || '';
        vscode.postMessage({
          type: 'pickTaskProjectPath',
          taskId: task.id,
          linkIndex: idx,
          pickMode: 'folder',
          ...(linkRole ? { linkRole } : {})
        });
        return;
      }
      if (action === 'jump-project-path') {
        if (persistTimer) persistNow(true);
        const links = getDraftProjectLinks(task);
        const curPath = String((links[idx] && links[idx].path) || '').trim();
        if (curPath) vscode.postMessage({ type: 'jumpTaskProject', taskId: task.id, projectPath: curPath });
        return;
      }
      if (action === 'copy-project-path') {
        const links = getDraftProjectLinks(task);
        const curPath = String((links[idx] && links[idx].path) || '').trim();
        if (curPath) {
          vscode.postMessage({ type: 'copyText', text: curPath });
          showToast('📋 已复制路径');
        }
        return;
      }
      if (action === 'toggle-archive-task') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({ type: 'setTaskArchive', taskId: task.id, archived: !Boolean(task.archived) });
        return;
      }
      if (action === 'delete-task') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({ type: 'confirmDeleteTask', taskId: task.id, taskTitle: task.title || '' });
        return;
      }
      if (action === 'remove-project-link') {
        const links = ensureWritableProjectLinks(task);
        if (idx >= 0 && idx < links.length) links.splice(idx, 1);
        draftRowCounts[task.id] = Math.max(1, links.length);
        syncTaskProjectPathFromLinksClient(task, links);
        persistNow(true);
        render();
      }
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || !msg.type) return;
      if (msg.type === 'nodeTextPatched') {
        applyNodeTextPatchToStateClient(state, msg);
        return;
      }
      if (msg.type === 'stateUpdate') {
        if (msg.studioIndex !== undefined) studioIndexClientCache = msg.studioIndex;
        if (msg.sourceId && msg.sourceId === VIEW_ID) return;
        invalidateAgyProjectsCacheIfChanged(state, msg.state);
        const activeEl = document.activeElement;
        const isEditing = isTextInputFocused();
        const menuOpen = isContextMenuOpen();
        if (isEditing || menuOpen) {
          const curTask = resolveTargetTask();
          const curTaskId = selectedTaskId || (curTask && curTask.id) || '';
          const nextTask = curTaskId ? (msg.state.tasks || []).find(t => t.id === curTaskId) : null;
          if (nextTask) {
            state = msg.state;
            if (isEditing && activeEl) applyEditFromInput(activeEl);
            pendingDeferredRender = true;
            return;
          }
        }
        pendingDeferredRender = false;
        const focusSnap = captureFocusState();
        state = msg.state;
        const nextTarget = resolveTargetTask();
        if (nextTarget && (draftRowCounts[nextTarget.id] || 0) > (Array.isArray(nextTarget.projectLinks) ? nextTarget.projectLinks.length : 0)) {
          ensureWritableProjectLinks(nextTarget);
        }
        render();
        restoreFocusState(focusSnap);
      } else if (msg.type === 'taskSelectionUpdate') {
        if ((INITIAL_TASK_ID || INITIAL_SUBTAB || INITIAL_RETURN_NODE_ID) && msg.isInitialReady) return;
        flushBlurComposingAndPersist();
        hideModuleContextMenu();
        selectedTaskId = msg.taskId || null;
        if (msg.subTab === 'archive') {
          activeView = 'basic';
          pendingInitialAdviceLanding = false;
        } else if (msg.subTab === 'advice') {
          const curTask = resolveTargetTask();
          if (curTask && getTaskModules(curTask).length > 0) {
            activeView = 'module';
            const { activeMods, staleMods, archivedMods } = partitionTaskModules(curTask);
            const first = activeMods[0] || staleMods[0] || archivedMods[0];
            selectedModuleId = first ? first.id : '';
            pendingInitialAdviceLanding = false;
          } else if (curTask) {
            activeView = 'commands';
            pendingInitialAdviceLanding = false;
          } else {
            activeView = 'module';
            pendingInitialAdviceLanding = true;
          }
        }
        if (typeof msg.returnNodeId === 'string') returnNodeId = msg.returnNodeId;
        saveStatusText = '已自动保存';
        isSavingNow = false;
        render();
        const rightPane = document.getElementById('td-right-pane');
        if (rightPane) rightPane.scrollTop = 0;
      } else if (msg.type === 'taskModulesHealthResult') {
        const tid = String(msg.taskId || '').trim();
        if (!tid || !msg.health) return;
        modulesHealthByTaskId[tid] = msg.health;
        const curTask = resolveTargetTask();
        if (curTask && curTask.id === tid) {
          if (isTextInputFocused() || isContextMenuOpen()) pendingDeferredRender = true;
          else render();
        }
      } else if (msg.type === 'activeModulesSyncResult') {
        const tid = String(msg.taskId || '').trim();
        if (!moduleSyncState || moduleSyncState.taskId !== tid) return;
        if (msg.ok && msg.result) {
          const proposals = Array.isArray(msg.result.proposals) ? msg.result.proposals : [];
          moduleSyncState = {
            taskId: tid,
            loading: false,
            ok: true,
            error: '',
            result: msg.result,
            selected: new Set(proposals.map((_, idx) => idx))
          };
          showToast(proposals.length > 0 ? ('已整理出 ' + proposals.length + ' 条模块建议，请勾选确认') : '当前模块和文件夹一致，暂无新建议');
        } else {
          moduleSyncState = {
            taskId: tid,
            loading: false,
            ok: false,
            error: String(msg.error || '未知错误'),
            result: null,
            selected: new Set()
          };
        }
        if (isTextInputFocused() || isContextMenuOpen()) pendingDeferredRender = true;
        else render();
      } else if (msg.type === 'pickedModulePaths') {
        const tid = String(msg.taskId || '').trim();
        const curTask = resolveTargetTask();
        if (tid && curTask && curTask.id !== tid) return;
        const pickedPaths = Array.isArray(msg.paths)
          ? msg.paths.map(p => String(p || '').trim()).filter(Boolean)
          : [];
        if (pickedPaths.length === 0) return;
        const mod = resolveSelectedModule(curTask);
        if (!mod) return;
        const added = mergeModulePathsFromText(mod, pickedPaths.join('\\n'));
        if (added > 0) {
          mod.updatedAt = new Date().toISOString();
          curTask.updatedAt = Date.now();
          persistNow(true);
          render();
        }
        showToast(added > 0 ? ('已加入 ' + added + ' 条路径') : '这些路径已经在列表里了');
      } else if (msg.type === 'pickedRecentFilesDir') {
        const target = (msg.taskId ? (state.tasks || []).find(t => t.id === msg.taskId) : null) || resolveTargetTask();
        if (target && typeof msg.path === 'string' && msg.path.trim()) {
          target.recentFilesDir = msg.path.trim();
          target.recentFilesEnabled = true;
          target.updatedAt = Date.now();
          persistNow(true);
          render();
          showToast('已更新最近本地文件夹');
        }
      } else if (msg.type === 'analysisConfigUpdate') {
        const incomingEng = msg.engine && msg.engine !== 'auto' ? msg.engine : 'claude';
        adviceAnalysisConfig = {
          engine: incomingEng,
          availableEngines: Array.isArray(msg.availableEngines) ? msg.availableEngines : []
        };
        if (activeView === 'commands' && !isTextInputFocused() && !isContextMenuOpen()) render();
      } else if (msg.type === 'studySkillUsageRuleStatus') {
        const sKey = String(msg.itemKey || '').trim();
        if (sKey) {
          if (msg.studying) studyingUsageRuleKeys.add(sKey);
          else studyingUsageRuleKeys.delete(sKey);
          if (activeView === 'commands' && document.activeElement?.id !== 'advice-usage-rule-input' && !isContextMenuOpen()) {
            render();
          }
        }
      } else if (msg.type === 'studySkillUsageRuleResult') {
        const rKey = String(msg.itemKey || '').trim();
        if (rKey) studyingUsageRuleKeys.delete(rKey);
        const tCur = resolveTargetTask();
        if (msg.ok && tCur && rKey && typeof msg.usageNote === 'string' && msg.usageNote.trim()) {
          const cleanNote = msg.usageNote.trim();
          if (!tCur.aiConfig || typeof tCur.aiConfig !== 'object') tCur.aiConfig = {};
          if (!tCur.aiConfig.skillUsageNotes || typeof tCur.aiConfig.skillUsageNotes !== 'object') {
            tCur.aiConfig.skillUsageNotes = {};
          }
          tCur.aiConfig.skillUsageNotes[rKey] = cleanNote;
          if (msg.savedGlobally) {
            if (!state.globalSkillUsageNotes || typeof state.globalSkillUsageNotes !== 'object') {
              state.globalSkillUsageNotes = {};
            }
            state.globalSkillUsageNotes[rKey] = cleanNote;
          }
        }
        if (activeView === 'commands' && document.activeElement?.id !== 'advice-usage-rule-input' && !isContextMenuOpen()) {
          render();
        }
      } else if (msg.type === 'pickedTaskProjectPath') {
        const target = (msg.taskId ? (state.tasks || []).find(t => t.id === msg.taskId) : null) || resolveTargetTask();
        if (target && typeof msg.path === 'string') {
          const links = ensureWritableProjectLinks(target);
          const targetIdx = typeof msg.linkIndex === 'number' && msg.linkIndex >= 0 ? msg.linkIndex : 0;
          while (links.length <= targetIdx) {
            const isRelatedSlot = msg.linkRole !== 'ai';
            links.push({
              id: makeLinkId(),
              title: '',
              path: '',
              ...(isRelatedSlot ? { role: 'related', scanEnabled: false } : {})
            });
          }
          draftRowCounts[target.id] = Math.max(draftRowCounts[target.id] || 1, links.length);
          links[targetIdx].path = msg.path;
          if (msg.linkRole === 'ai') {
            const wasAi = links[targetIdx].role === 'ai';
            links.forEach((l, i) => {
              if (i !== targetIdx && l && l.role === 'ai') l.role = 'related';
            });
            links[targetIdx].role = 'ai';
            if (!wasAi) delete links[targetIdx].scanEnabled;
          } else if (msg.linkRole === 'related' && !links[targetIdx].role) {
            links[targetIdx].role = 'related';
          }
          syncTaskProjectPathFromLinksClient(target, links);
          selectedTaskId = target.id;
          persistNow(true);
          render();
          showToast('📁 已更新对应文件夹，正在后台同步该文件夹的 AI 规矩');
          vscode.postMessage({ type: 'scanTaskAiConfig', taskId: target.id, silent: true });
        }
      } else if (msg.type === 'antigravityProjectsResult') {
        const tid = String(msg.taskId || '').trim();
        if (tid) {
          agyProjectsByTask[tid] = {
            projects: Array.isArray(msg.projects) ? msg.projects : [],
            effectiveProjectIds: Array.isArray(msg.effectiveProjectIds) ? msg.effectiveProjectIds : [],
            inherited: Boolean(msg.inherited),
            suggestedProjectIds: Array.isArray(msg.suggestedProjectIds) ? msg.suggestedProjectIds : []
          };
          agyProjectsRequested.add(tid);
        }
        if (isTextInputFocused() || isContextMenuOpen()) {
          pendingDeferredRender = true;
          return;
        }
        render();
      } else if (msg.type === 'aiConfigScanResult') {
        adviceCatalogScanning = false;
        showToast(msg.text || '');
        if (activeView === 'commands' && !isTextInputFocused() && !isContextMenuOpen()) render();
      } else if (msg.type === 'toastMessage') {
        showToast(String(msg.text || ''));
      }
    });

    function captureFocusState() {
      const el = document.activeElement;
      if (!el || !el.id) return null;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
        return {
          id: el.id,
          start: typeof el.selectionStart === 'number' ? el.selectionStart : null,
          end: typeof el.selectionEnd === 'number' ? el.selectionEnd : null
        };
      }
      return null;
    }

    function restoreFocusState(snap) {
      if (!snap || !snap.id) return;
      requestAnimationFrame(() => {
        const el = document.getElementById(snap.id);
        if (!el) return;
        el.focus();
        if (snap.start !== null && typeof el.setSelectionRange === 'function') {
          try {
            el.setSelectionRange(snap.start, snap.end !== null ? snap.end : snap.start);
          } catch {}
        }
      });
    }

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
}
