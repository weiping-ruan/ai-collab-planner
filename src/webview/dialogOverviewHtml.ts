import * as crypto from 'crypto';
import { SHARED_CSS } from './sharedCss';
import { SHARED_UTILS_JS } from './sharedUtilsJs';

export function getDialogOverviewHtml(webview: { cspSource: string }): string {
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
  <title>对话上下文总览</title>
  <style>
    ${SHARED_CSS}

    body {
      background: var(--surface);
      padding: 18px 22px 54px;
      overflow-y: auto;
      scrollbar-gutter: stable;
      position: relative;
    }

    .dlg-container {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .overview-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 0 0 12px;
      border-bottom: 1px solid var(--border);
    }

    .dlg-heading {
      font-size: 14.5px;
      font-weight: 700;
      color: var(--vscode-foreground);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dlg-type-emblem {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: rgba(59, 130, 246, 0.11);
      border: 1px solid rgba(59, 130, 246, 0.28);
      color: var(--accent);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .crumb-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .crumb-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--hover-bg);
      border: 1px solid var(--border);
      font-size: 11.5px;
      color: var(--vscode-foreground);
      max-width: 240px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .crumb-chip.dialog-main { border-color: rgba(59, 130, 246, 0.42); }
    .crumb-chip.dialog-new { border-color: rgba(245, 158, 11, 0.48); color: var(--amber); }
    .crumb-chip.dialog-topic { border-style: dashed; border-color: rgba(217, 119, 6, 0.48); color: var(--amber); }
    .crumb-chip.crumb-task { background: rgba(128, 128, 128, 0.08); border-color: rgba(128, 128, 128, 0.28); max-width: 190px; }
    .crumb-chip.crumb-ai { background: rgba(59, 130, 246, 0.08); border-color: rgba(59, 130, 246, 0.3); }
    .crumb-chip.crumb-sid-pill { font-family: var(--vscode-editor-font-family, monospace); }
    .crumb-chip.crumb-archived { border-color: rgba(148, 163, 184, 0.45); color: var(--muted); }

    .crumb-chip.is-copyable {
      cursor: pointer;
      font-family: inherit;
      transition: border-color 0.12s, background 0.12s;
    }

    .crumb-chip.is-copyable:hover {
      border-color: var(--accent);
      background: var(--surface);
    }

    .crumb-sep {
      color: var(--muted);
      opacity: 0.55;
      font-size: 11px;
      user-select: none;
    }

    .pill-btn, .primary-btn {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 4px 9px;
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: transparent;
      color: var(--vscode-foreground);
      transition: border-color 0.12s, background 0.12s;
    }

    .pill-btn:hover:not(:disabled) {
      border-color: var(--accent);
      background: var(--hover-bg);
    }

    .pill-btn:disabled, .primary-btn:disabled {
      opacity: 0.44;
      filter: grayscale(1);
      cursor: not-allowed;
      background: rgba(128, 128, 128, 0.08);
      border: 1px solid rgba(128, 128, 128, 0.28);
      color: var(--muted);
      font-weight: 400;
    }

    .pill-btn.active {
      border-color: var(--amber);
      background: var(--amber-bg);
      color: var(--vscode-foreground);
    }

    .primary-btn {
      background: rgba(55, 148, 255, 0.14);
      border-color: rgba(55, 148, 255, 0.42);
      color: var(--accent);
      font-weight: 550;
    }

    .primary-btn:hover:not(:disabled) {
      background: rgba(55, 148, 255, 0.22);
      border-color: var(--accent);
    }

    .ghost-btn {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding: 4px 9px;
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: var(--card-bg, var(--bg, transparent));
      color: var(--vscode-foreground);
      opacity: 0.88;
      transition: background 0.12s, border-color 0.12s, opacity 0.12s;
    }

    .ghost-btn:hover:not(:disabled) {
      background: var(--hover-bg);
      border-color: rgba(128, 128, 128, 0.36);
      opacity: 1;
    }

    .ghost-btn:disabled {
      opacity: 0.36;
      cursor: not-allowed;
    }

    .overview-card {
      padding: 4px 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .overview-card.is-config-primary {
      border: none;
    }

    .overview-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .overview-card-title {
      font-size: 13px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .overview-card-hint {
      font-size: 11.5px;
      color: var(--muted);
      line-height: 1.45;
    }

    .overview-brief-section {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }

    .overview-brief-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .overview-brief-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .overview-brief-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--vscode-foreground);
    }

    .overview-brief-badge {
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .overview-brief-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .overview-brief-actions-sep {
      width: 1px;
      height: 14px;
      background: var(--border);
      margin: 0 3px;
      flex-shrink: 0;
    }

    .overview-brief-card {
      background: var(--hover-bg);
      border-radius: 8px;
      padding: 12px 15px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .overview-brief-block {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .overview-brief-block + .overview-brief-block {
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }

    .overview-brief-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      letter-spacing: 0.01em;
    }

    .overview-brief-text {
      font-size: 12.5px;
      line-height: 1.6;
      color: var(--vscode-foreground);
      opacity: 0.9;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .overview-brief-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .overview-brief-li {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      font-size: 12.5px;
      line-height: 1.6;
      color: var(--vscode-foreground);
    }

    .overview-brief-bullet {
      flex-shrink: 0;
      color: var(--accent);
      opacity: 0.8;
      line-height: 1.6;
      user-select: none;
    }

    .overview-brief-li-body {
      flex: 1;
      min-width: 0;
      color: var(--vscode-foreground);
      opacity: 0.86;
      word-break: break-word;
    }

    .overview-brief-lead {
      font-weight: 600;
      color: var(--vscode-foreground);
      opacity: 1;
    }

    .overview-brief-empty {
      font-size: 12px;
      color: var(--muted);
      line-height: 1.55;
      padding: 8px 12px;
      border-radius: 6px;
      background: var(--hover-bg);
    }

    .overview-brief-editor {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 6px;
      background: var(--hover-bg);
    }

    .overview-brief-editor textarea {
      width: 100%;
      min-height: 54px;
      resize: vertical;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--vscode-foreground);
      font-family: inherit;
      font-size: 12.5px;
      line-height: 1.5;
      padding: 7px 9px;
      outline: none;
    }

    .overview-brief-editor textarea:focus {
      border-color: var(--accent);
    }

    .overview-direct-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .overview-chat-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }

    .overview-chat-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .overview-missing-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px dashed var(--border);
      background: transparent;
      font-size: 12px;
      color: var(--muted);
    }

    .overview-brief-maint {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      padding-top: 2px;
    }

    .overview-head-stack {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1;
    }

    .overview-meta-subline {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      font-size: 11.5px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .overview-archive-btn {
      flex-shrink: 0;
    }

    .ghost-btn.is-quiet-link {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--vscode-foreground);
      padding: 3px 9px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 500;
    }
    .ghost-btn.is-quiet-link:hover:not(:disabled) {
      color: var(--vscode-foreground);
      background: var(--hover-bg);
      border-color: rgba(128, 128, 128, 0.45);
    }

    .dlg-client-live-strip.is-empty {
      display: none;
    }

    .overview-config-details {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .overview-config-summary {
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      cursor: pointer;
      padding: 4px 2px;
      user-select: none;
      color: var(--muted);
      font-size: 12px;
    }

    .overview-config-summary::-webkit-details-marker {
      display: none;
    }

    .overview-config-summary-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .overview-config-caret {
      display: inline-block;
      font-size: 10px;
      transition: transform 0.12s;
    }

    .overview-config-details[open] .overview-config-caret {
      transform: rotate(90deg);
    }

    .overview-config-summary-title {
      font-weight: 600;
      color: var(--vscode-foreground);
    }

    .overview-config-summary-meta {
      font-size: 11.5px;
      color: var(--muted);
      font-family: var(--vscode-editor-font-family, monospace);
    }

    .overview-config-summary-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .profile-grid {
      display: grid;
      grid-template-columns: 92px 1fr;
      gap: 10px 12px;
      align-items: start;
    }

    .profile-label {
      font-size: 11.5px;
      color: var(--muted);
      padding-top: 6px;
      user-select: none;
    }

    .profile-row-ctrl {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .profile-row-ctrl .plain-input {
      flex: 1;
      min-width: 180px;
    }

    .kind-pills {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--sidebar-bg);
      width: fit-content;
    }

    .ai-preset-chips {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }

    .kind-pill {
      border: 1px solid transparent;
      background: transparent;
      color: var(--vscode-foreground);
      opacity: 0.68;
      border-radius: 4px;
      padding: 3px 10px;
      font-size: 11.5px;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s, color 0.12s, opacity 0.12s;
    }

    .ai-chip {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--muted);
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 11.5px;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s, color 0.12s;
    }

    .kind-pill:hover, .ai-chip:hover {
      color: var(--vscode-foreground);
      opacity: 1;
    }

    .ai-chip:hover {
      border-color: var(--accent);
    }

    .kind-pill.active {
      background: var(--surface);
      border-color: rgba(128, 128, 128, 0.18);
      color: var(--vscode-foreground);
      font-weight: 600;
      opacity: 1;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.07);
    }

    .ai-chip.active {
      border-color: var(--accent);
      background: rgba(55, 148, 255, 0.16);
      color: var(--vscode-foreground);
      font-weight: 500;
    }

    .dlg-ws-wrap {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      width: 100%;
    }
    .dlg-ws-summary-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .dlg-ws-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 11.5px;
      color: var(--vscode-foreground);
      max-width: 240px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dlg-ws-drift-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 500;
      background: rgba(245, 158, 11, 0.14);
      color: #d97706;
      border: 1px solid rgba(245, 158, 11, 0.3);
    }
    .dlg-client-live-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 6px 10px;
      border-radius: 7px;
      border: none;
      background: var(--hover-bg);
      font-size: 11.5px;
    }
    .dlg-client-live-main {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
      min-width: 0;
      flex: 1;
    }
    .dlg-live-name {
      font-weight: 600;
      color: var(--vscode-foreground);
      max-width: 280px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dlg-live-age {
      color: var(--muted);
      font-size: 11px;
    }
    .dlg-client-live-strip .icon-btn {
      width: 24px;
      height: 24px;
      padding: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--card-bg, var(--bg, transparent));
      color: var(--muted);
    }
    .dlg-client-live-strip .icon-btn:hover {
      color: var(--vscode-foreground);
      border-color: rgba(128, 128, 128, 0.4);
      background: var(--hover-bg);
    }
    .dlg-live-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 500;
      border: 1px solid var(--border);
      background: var(--hover-bg);
      color: var(--muted);
    }
    .dlg-live-pill.is-running {
      color: #10b981;
      border-color: rgba(16, 185, 129, 0.35);
      background: rgba(16, 185, 129, 0.1);
    }
    .dlg-live-pill.is-archived {
      color: #d97706;
      border-color: rgba(245, 158, 11, 0.35);
      background: rgba(245, 158, 11, 0.12);
    }
    .dlg-live-pill.is-unsynced {
      color: var(--accent);
      border-color: rgba(99, 102, 241, 0.35);
      background: rgba(99, 102, 241, 0.1);
    }
    .dlg-live-pill.is-synced {
      color: #10b981;
      border-color: rgba(16, 185, 129, 0.25);
      background: rgba(16, 185, 129, 0.08);
    }
    .dlg-live-pill.is-context-heavy {
      color: #b65a45;
      border-color: rgba(182, 90, 69, 0.38);
      background: rgba(182, 90, 69, 0.11);
    }

    .dlg-live-pill.is-context-warm {
      color: #8a7a68;
      border-color: rgba(138, 122, 104, 0.34);
      background: rgba(138, 122, 104, 0.1);
    }

    .pill-btn, .primary-btn, .ghost-btn, .overview-brief-title {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .dlg-live-pill.is-context-light {
      color: var(--muted);
      border-color: var(--border);
      background: var(--hover-bg);
    }
    .dlg-live-btn {
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      font-size: 10.5px;
      padding: 1px 8px;
      cursor: pointer;
      font-family: inherit;
    }
    .dlg-live-btn:hover {
      border-color: var(--accent);
    }
    .dlg-ws-editor {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      padding: 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .dlg-ws-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .dlg-ws-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 8px;
      border-radius: var(--radius-sm);
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 11.5px;
    }
    .dlg-ws-item-path {
      font-family: var(--vscode-editor-font-family, monospace);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
      min-width: 0;
    }
    .dlg-ws-add-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .dlg-ws-quick-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      padding-top: 2px;
      border-top: 1px dashed var(--border);
    }

    .insight-grid {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .insight-block {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      padding: 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .insight-block.is-filled,
    .overview-card.is-filled {
      border-left: 3px solid rgba(55, 148, 255, 0.65);
    }

    .insight-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .insight-head > div:first-child {
      flex: 1;
      min-width: 200px;
    }

    .insight-head-actions {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
      white-space: nowrap;
    }

    .insight-head-actions button {
      white-space: nowrap;
    }

    .insight-ai-btn {
      background: rgba(55, 148, 255, 0.12);
      border-color: rgba(55, 148, 255, 0.35);
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 500;
    }

    .insight-ai-btn:hover:not(:disabled) {
      background: rgba(55, 148, 255, 0.22);
      border-color: var(--accent);
    }

    .insight-title {
      font-size: 12.5px;
      font-weight: 600;
    }

    .insight-sub {
      font-size: 11px;
      color: var(--muted);
      margin-top: 1px;
    }

    .timeline-list {
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .timeline-item {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      padding: 9px 11px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .timeline-item-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .timeline-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .timeline-num {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      padding: 1px 6px;
      border-radius: var(--radius-sm);
      background: var(--hover-bg);
      border: 1px solid var(--border);
    }

    .timeline-status {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid var(--border);
      color: var(--muted);
    }

    .timeline-status.s-waiting { color: var(--blue); border-color: rgba(59, 130, 246, 0.35); }
    .timeline-status.s-reviewing { color: #0d9488; border-color: rgba(13, 148, 136, 0.4); }
    .timeline-status.s-done { color: var(--green); border-color: rgba(46, 160, 67, 0.38); }

    .timeline-growth {
      font-size: 10.5px;
      color: var(--muted);
      background: rgba(128, 128, 128, 0.08);
      border-radius: var(--radius-sm);
      padding: 1px 5px;
    }

    .timeline-step-title {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--vscode-foreground);
    }

    .timeline-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .timeline-prompt {
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--vscode-foreground);
      opacity: 0.92;
      max-height: 180px;
      overflow-y: auto;
      padding: 6px 8px;
      border-radius: var(--radius-sm);
      background: rgba(128, 128, 128, 0.06);
    }

    .timeline-atts {
      font-size: 11px;
      color: var(--muted);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
    }

    .timeline-att-link {
      border: 1px solid var(--border);
      background: var(--hover-bg);
      color: var(--vscode-foreground);
      border-radius: 4px;
      padding: 1px 6px;
      font-size: 11px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .timeline-att-link:hover {
      border-color: var(--accent);
      color: var(--accent);
    }

    .timeline-waiting-box {
      border-left: 3px solid var(--amber);
      background: var(--amber-bg);
      border-radius: var(--radius-sm);
      padding: 6px 9px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .timeline-waiting-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--amber);
    }

    .timeline-waiting-body {
      font-size: 12px;
      line-height: 1.48;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .timeline-section-divider {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 6px 0 2px;
      padding: 4px 8px;
      border-radius: var(--radius-sm);
      background: rgba(128, 128, 128, 0.09);
      border-left: 3px solid var(--vscode-focusBorder, var(--accent));
      font-size: 11px;
      font-weight: 600;
      color: var(--vscode-foreground);
    }

    .timeline-section-divider:first-child {
      margin-top: 0;
    }

    .timeline-section-count {
      margin-left: auto;
      font-size: 10px;
      font-weight: 500;
      color: var(--muted);
    }

    .empty-placeholder {
      padding: 16px 12px;
      text-align: center;
      color: var(--muted);
      font-size: 12px;
      border: 1px dashed var(--border);
      border-radius: var(--radius-sm);
    }

    @media (max-width: 620px) {
      .profile-grid {
        grid-template-columns: 1fr;
        gap: 5px;
      }
    }
  </style>
</head>
<body>
  <div id="app"></div>
  <div id="toast" class="toast"></div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const _dlgParams = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
    const VIEW_ID = (_dlgParams.get('tabId') || '').trim() || 'dialog';
    const INITIAL_DIALOG_ID = (_dlgParams.get('dialogId') || '').trim();
    const INITIAL_TASK_ID = (_dlgParams.get('taskId') || '').trim();

    let state = { tasks: [], activeTaskId: '' };
    let selectedTaskId = INITIAL_TASK_ID || null;
    let selectedDialogId = INITIAL_DIALOG_ID || null;
    let persistTimer = null;
    let isComposing = false;
    let editingWorkspaceDialogId = '';
    let workspaceDraftInput = '';
    let editingBriefDialogId = '';
    let configDetailsOpenByDialogId = {};
    let outlineJobsByDialogId = {};
    let clientLiveStatusByDialogId = {};
    let clientLiveStatusRequestedKey = '';
    let dialogTabVisible = true;
    let dialogDirtyRender = false;
    let dialogHasRenderedOnce = false;
    let lastDialogRenderSig = '';

    ${SHARED_UTILS_JS}

    function getActiveTask() {
      const tasks = Array.isArray(state.tasks) ? state.tasks : [];
      if (!tasks.length) return null;
      if (selectedTaskId) {
        const hit = tasks.find(t => t.id === selectedTaskId);
        if (hit) return hit;
      }
      return tasks.find(t => t.id === state.activeTaskId) || tasks.find(t => !t.archived) || tasks[0];
    }

    function computeDialogRenderSignature() {
      const task = getActiveTask();
      if (!task) return 'no-task';
      const dialogs = Array.isArray(task.dialogs) ? task.dialogs : [];
      const dlg = (selectedDialogId ? dialogs.find(d => d && d.id === selectedDialogId) : null) || dialogs[0] || null;
      const nodes = (task.nodes || []).filter(n => n && dlg && n.dialogId === dlg.id);
      return JSON.stringify({
        st: selectedTaskId || '',
        sd: selectedDialogId || '',
        tid: task.id || '',
        tTitle: task.title || '',
        tArch: Boolean(task.archived),
        dlg,
        nodes,
        dlgIds: dialogs.map(d => d && d.id),
        editingWs: editingWorkspaceDialogId || '',
        wsDraft: workspaceDraftInput || '',
        editingBrief: editingBriefDialogId || '',
        cfgOpen: configDetailsOpenByDialogId,
        outlineJob: (dlg && outlineJobsByDialogId[dlg.id]) || null,
        tagSchema: state.tagSchema || null
      });
    }

    function reportDialogTabMeta(task, dlg) {
      try {
        if (window.parent && window.parent !== window) {
          const rawTitle = dlg ? getDialogDisplayLabel(dlg) : 'Session 详情';
          const title = rawTitle.length > 26 ? rawTitle.slice(0, 26) + '…' : rawTitle;
          window.parent.postMessage({
            __acpTabMeta: true,
            viewId: VIEW_ID,
            kind: 'dialog',
            title,
            taskId: task ? task.id : '',
            dialogId: dlg ? dlg.id : ''
          }, '*');
        }
      } catch {}
    }

    const KIND_LABELS = {
      topic: '🗂 草稿箱',
      dialog: '💬 对话'
    };

    const KIND_HINTS = {
      topic: '草稿箱',
      dialog: '已关联对话'
    };

    function unwrapQuotedPath(raw) {
      const s = String(raw || '').trim();
      if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) {
        return s.slice(1, -1).trim();
      }
      return s;
    }

    function persistNow(commitTrim = false) {
      clearTimeout(persistTimer);
      persistTimer = null;
      const task = getActiveTask();
      if (commitTrim && task) {
        const dlg = (task.dialogs || []).find(d => d.id === selectedDialogId);
        if (dlg) {
          if (typeof dlg.logFilePath === 'string') {
            const cleanedPath = unwrapQuotedPath(dlg.logFilePath);
            if (cleanedPath) dlg.logFilePath = cleanedPath;
            else delete dlg.logFilePath;
          }
        }
      }
      vscode.postMessage({ type: 'saveState', state, sourceId: VIEW_ID });
    }

    function schedulePersist(delay = 350) {
      clearTimeout(persistTimer);
      persistTimer = setTimeout(() => persistNow(false), delay);
    }

    function resolveOverviewContext() {
      const task = getActiveTask();
      if (!task) return { task: null, g: null, dlg: null, groups: [] };
      ensureFlatNodes(task);
      ensureTaskDialogsClient(task);
      const { groups, groupMap } = indexSessionGroups(task);
      const g = (selectedDialogId && groupMap.get(selectedDialogId)) || groups[0] || null;
      if (g && g.id !== selectedDialogId) {
        selectedDialogId = g.id;
      }
      return { task, g, dlg: g ? g.dialog : null, groups };
    }

    function autoResizeTextarea(el, forceMeasure = false) {
      if (!el || el.tagName !== 'TEXTAREA') return;
      const valLen = String(el.value || '').length;
      const prevH = el.__acpLastHeight || 0;
      const prevLen = el.__acpLastValLen || 0;
      if (!forceMeasure && prevH > 0 && valLen >= prevLen && el.scrollHeight <= prevH) {
        el.__acpLastValLen = valLen;
        return;
      }
      el.style.height = 'auto';
      const nextH = Math.max(76, Math.min(el.scrollHeight + 2, 340));
      el.style.height = nextH + 'px';
      el.__acpLastHeight = nextH;
      el.__acpLastValLen = valLen;
    }

    function autoResizeAll() {
      document.querySelectorAll('.dlg-insight-textarea').forEach(el => autoResizeTextarea(el, true));
    }

    function computeOverviewStatusLabelClient(targetDlg, nodesList, unsyncedCnt) {
      const orgNodes = getOrganizableDialogNodesClient(nodesList);
      const cnt = Array.isArray(orgNodes) ? orgNodes.length : 0;
      const ids = Array.isArray(orgNodes) ? orgNodes.map(n => n.id) : [];
      const isUnorg = isUnorganizedDialog(targetDlg, cnt, { nodeIds: ids, sectionedNodeIds: getDialogSectionedNodeIds(targetDlg, orgNodes), unsyncedPromptCount: unsyncedCnt });
      const wasPrev = wasSessionPreviouslyOrganized(targetDlg);
      const hasSecs = resolveGroupKind(targetDlg) !== 'topic' && Array.isArray(targetDlg.sections) && targetDlg.sections.length > 0;
      if (isUnorg) {
        if (wasPrev) {
          const baseCount = (typeof targetDlg.outlineNodeCount === 'number' && targetDlg.outlineNodeCount >= 0) ? targetDlg.outlineNodeCount : cnt;
          const addedTotal = Math.max(0, cnt - baseCount) + (unsyncedCnt > 0 ? unsyncedCnt : 0);
          return addedTotal > 0 ? ('未整理 · 整理后新增 ' + addedTotal + ' 轮') : '未整理 · 有新增指令';
        }
        return '未整理 · ' + (cnt + (unsyncedCnt > 0 ? unsyncedCnt : 0)) + ' 轮';
      }
      if (hasSecs) return '已整理 · ' + targetDlg.sections.length + ' 段 · ' + cnt + ' 轮';
      if (targetDlg.outlineAppliedAt) return '已整理 · ' + cnt + ' 轮';
      return cnt > 0 ? ('未整理 · ' + cnt + ' 轮') : '暂无对话记录';
    }

    function buildOverviewQuietBarHtml(task, g, dlg) {
      const gKind = resolveGroupKind(dlg);
      const dlgLabel = getDialogDisplayLabel(dlg);
      const aiTool = (dlg.aiTool || '').trim();
      const effSid = gKind === 'topic' ? '' : (dlg.sessionId || '').trim();
      const titleElHtml = (gKind !== 'topic' && effSid)
        ? \`<span class="dlg-heading" title="\${escapeHtml('对话编号：' + effSid)}">\${escapeHtml(dlgLabel)}</span>\`
        : \`<span class="dlg-heading">\${escapeHtml(dlgLabel)}</span>\`;
      const allNodes = Array.isArray(task.nodes) ? task.nodes.filter(n => n && n.dialogId === dlg.id) : [];
      const liveSt = clientLiveStatusByDialogId[dlg.id];
      const unsyncedCnt = (liveSt && typeof liveSt.unsyncedPromptCount === 'number' && liveSt.unsyncedPromptCount > 0) ? liveSt.unsyncedPromptCount : 0;
      const statusText = gKind !== 'topic' ? computeOverviewStatusLabelClient(dlg, allNodes, unsyncedCnt) : '';
      const metaParts = [];
      if (statusText) metaParts.push('<span id="dlg-subline-status">' + escapeHtml(statusText) + '</span>');
      if (dlg.archived) metaParts.push('<span class="crumb-chip crumb-archived">已归档</span>');
      return \`
        <div class="overview-head-stack" id="dlg-quiet-crumbs">
          \${titleElHtml}
          \${metaParts.length > 0 ? \`<div class="overview-meta-subline">\${metaParts.join('<span aria-hidden="true">·</span>')}</div>\` : ''}
        </div>
      \`;
    }

    function refreshOverviewSummaryInPlace() {
      const { task, g, dlg } = resolveOverviewContext();
      if (!task || !g || !dlg) return;
      const topSlot = document.getElementById('dlg-quiet-crumbs');
      if (topSlot) {
        topSlot.outerHTML = buildOverviewQuietBarHtml(task, g, dlg);
      }
      const activeId = document.activeElement && document.activeElement.id ? document.activeElement.id : '';
      const effLogPath = (dlg.logFilePath || '').trim();
      const effSid = resolveGroupKind(dlg) === 'topic' ? '' : (dlg.sessionId || '').trim();
      const effAiTool = (dlg.aiTool || '').trim();
      if (activeId !== 'dlg-logpath-input') {
        const logInp = document.getElementById('dlg-logpath-input');
        if (logInp && logInp.value !== effLogPath) logInp.value = effLogPath;
        const openBtn = document.querySelector('[data-action="open-dlg-log"]');
        const copyBtn = document.querySelector('[data-action="copy-dlg-log"]');
        if (openBtn) openBtn.disabled = !effLogPath;
        if (copyBtn) copyBtn.disabled = !effLogPath;
      }
      const copySidBtn = document.querySelector('[data-action="copy-dlg-sid"]');
      if (copySidBtn) copySidBtn.disabled = !effSid;
      const autoBtn = document.querySelector('[data-action="auto-dlg-log"]');
      if (autoBtn) autoBtn.disabled = !effSid;
      const jumpBtn = document.querySelector('[data-action="jump-client-session"]');
      if (jumpBtn) {
        jumpBtn.disabled = !effSid;
        jumpBtn.title = getClientJumpTooltipClient(effAiTool, effSid);
      }
      const cliBtn = document.querySelector('[data-action="resume-cli-session"]');
      if (cliBtn) cliBtn.disabled = !effSid;
      const readBtn = document.querySelector('[data-action="read-dlg-log"]');
      if (readBtn) readBtn.disabled = !(effLogPath || effSid);
      const syncBtn = document.querySelector('[data-action="sync-dlg-prompts"]');
      if (syncBtn) syncBtn.disabled = !(effLogPath || effSid);
    }

    function switchDialogKind(task, dlg, nextKind) {
      if (!task || !dlg || !nextKind) return;
      const normalizedKind = nextKind === 'topic' ? 'topic' : 'dialog';
      dlg.kind = normalizedKind;
      dlg.isNew = false;
      if (normalizedKind === 'topic') {
        dlg.sessionId = '';
        if (!String(dlg.title || '').trim()) {
          dlg.title = nextClientDialogTitle(task, 'topic');
        }
      }
      (task.nodes || []).forEach(n => {
        if (n.dialogId === dlg.id) {
          n.dialogMode = 'inherit';
          n.sessionId = normalizedKind === 'topic' ? '' : (dlg.sessionId || '');
        }
      });
      ensureTaskDialogsClient(task);
      persistNow(true);
      render();
      showToast('已切换为 ' + (KIND_LABELS[normalizedKind] || normalizedKind));
    }

    function getFolderBaseName(rawPath) {
      const cleaned = String(rawPath || '').trim().replace(/[\\\\/]+$/, '');
      if (!cleaned) return '';
      const parts = cleaned.split(/[\\\\/]/).filter(Boolean);
      return parts[parts.length - 1] || cleaned;
    }

    function normalizeWsKey(rawPath) {
      return String(rawPath || '').trim().replace(/[\\\\/]+$/, '').toLowerCase();
    }

    function areWsListsEqual(a, b) {
      const setA = Array.from(new Set((a || []).map(normalizeWsKey).filter(Boolean))).sort();
      const setB = Array.from(new Set((b || []).map(normalizeWsKey).filter(Boolean))).sort();
      if (setA.length !== setB.length) return false;
      return setA.every((v, i) => v === setB[i]);
    }

    function ensureDialogWorkspaceArray(task, dlg) {
      if (!Array.isArray(dlg.workspacePaths)) {
        dlg.workspacePaths = getTaskFolderPathsClient(task, state.tasks || []);
      }
      return dlg.workspacePaths;
    }

    function renderAntigravityWorkspaceRowHtml(task, dlg, gKind, _effAiTool) {
      if (gKind === 'topic') return '';
      const taskDirs = getTaskFolderPathsClient(task, state.tasks || []);
      const hasExplicit = Array.isArray(dlg.workspacePaths);
      const effectiveDirs = hasExplicit ? dlg.workspacePaths : taskDirs;
      const isDrifted = !areWsListsEqual(effectiveDirs, taskDirs);
      const isEditing = editingWorkspaceDialogId === dlg.id;
      const currentKeySet = new Set(effectiveDirs.map(normalizeWsKey));
      const missingFromTask = taskDirs.filter(p => !currentKeySet.has(normalizeWsKey(p)));

      const chipsHtml = effectiveDirs.length > 0
        ? effectiveDirs.map(p => \`<span class="dlg-ws-chip" title="\${escapeHtml(p)}">📁 \${escapeHtml(getFolderBaseName(p))}</span>\`).join('')
        : '<span class="overview-card-hint">未绑定权限目录</span>';

      const editorHtml = isEditing
        ? \`
          <div class="dlg-ws-editor" id="dlg-ws-editor">
            <div class="overview-card-hint">Antigravity 会话沿用创建时的文件夹权限，不随主题目录后续变动同步；可在此自由增删以还原真实权限。</div>
            <div class="dlg-ws-list">
              \${effectiveDirs.length === 0
                ? '<div class="overview-card-hint" style="padding:2px 0;">当前列表为空，可从下方添加文件夹或一键同步当前主题目录。</div>'
                : effectiveDirs.map((p, idx) => \`
                  <div class="dlg-ws-item" data-ws-row="\${idx}">
                    <span class="dlg-ws-item-path" title="\${escapeHtml(p)}">📁 \${escapeHtml(p)}</span>
                    <button type="button" class="icon-btn" data-action="remove-dlg-ws" data-ws-idx="\${idx}" title="从此 Session 权限目录中移除">✕</button>
                  </div>
                \`).join('')}
            </div>
            <div class="dlg-ws-add-row">
              <input id="dlg-ws-add-input" class="plain-input" style="font-family:var(--vscode-editor-font-family, monospace);" value="\${escapeHtml(workspaceDraftInput)}" placeholder="粘贴或输入本地文件夹路径..." />
              <button type="button" class="pill-btn" data-action="add-dlg-ws-manual">＋ 添加</button>
              <button type="button" class="pill-btn" data-action="pick-dlg-ws-folder">📂 选文件夹</button>
            </div>
            <div class="dlg-ws-quick-row">
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                \${missingFromTask.map(p => \`<button type="button" class="icon-btn" data-action="add-dlg-ws-preset" data-ws-path="\${escapeHtml(p)}" title="将当前主题目录加回本 Session：\${escapeHtml(p)}">＋ 补回：\${escapeHtml(getFolderBaseName(p))}</button>\`).join('')}
              </div>
              <button type="button" class="icon-btn" data-action="sync-dlg-ws-from-task" title="重置为当前主题的关联目录列表">↺ 同步当前主题目录</button>
            </div>
          </div>
        \`
        : '';

      return \`
        <div class="profile-label">权限目录</div>
        <div class="profile-row-ctrl">
          <div class="dlg-ws-wrap" id="dlg-ws-section">
            <div class="dlg-ws-summary-bar" id="dlg-ws-summary-bar">
              \${chipsHtml}
              \${isDrifted ? '<span class="dlg-ws-drift-badge" id="dlg-ws-drift-badge" title="此 Antigravity 会话记录的权限目录与当前主题目录不一致">与主题目录不同</span>' : ''}
              <button type="button" class="icon-btn" id="btn-toggle-dlg-ws" data-action="toggle-dlg-ws-edit">\${isEditing ? '完成' : '✎ 调整'}</button>
            </div>
            \${editorHtml}
          </div>
        </div>
      \`;
    }

    function formatClientRelativeTime(ms) {
      if (!ms || !Number.isFinite(ms)) return '';
      const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
      if (diffSec < 60) return '刚刚活跃';
      if (diffSec < 3600) return Math.floor(diffSec / 60) + ' 分钟前活跃';
      if (diffSec < 86400) return Math.floor(diffSec / 3600) + ' 小时前活跃';
      return Math.floor(diffSec / 86400) + ' 天前活跃';
    }

    function requestClientLiveStatus(task, dlg, force) {
      if (!task || !dlg || resolveGroupKind(dlg) === 'topic') return;
      const effSid = (dlg.sessionId || '').trim();
      const effLog = (dlg.logFilePath || '').trim();
      if (!effSid && !effLog) return;
      const nodeCount = (task.nodes || []).filter(n => n.dialogId === dlg.id).length;
      const reqKey = [task.id, dlg.id, effSid, effLog, (dlg.aiTool || '').trim(), nodeCount].join('|');
      if (!force && clientLiveStatusRequestedKey === reqKey) return;
      clientLiveStatusRequestedKey = reqKey;
      vscode.postMessage({
        type: 'getDialogClientLiveStatus',
        taskId: task.id,
        dialogId: dlg.id
      });
    }

    function buildClientLiveStripHtml(task, dlg) {
      if (!task || !dlg || resolveGroupKind(dlg) === 'topic') return '';
      const effSid = (dlg.sessionId || '').trim();
      const effLog = (dlg.logFilePath || '').trim();
      if (!effSid && !effLog) return '';
      const st = clientLiveStatusByDialogId[dlg.id];
      if (!st || !st.found) {
        return '<div id="dlg-client-live-strip" class="dlg-client-live-strip is-empty"></div>';
      }
      const parts = [];
      if (st.sessionName) {
        parts.push('<span class="dlg-live-name" title="' + escapeHtml(st.sessionName) + '">' + escapeHtml(st.sessionName) + '</span>');
      }
      if (st.lastActiveAtMs) {
        const absTime = new Date(st.lastActiveAtMs).toLocaleString();
        parts.push('<span class="dlg-live-age" title="' + escapeHtml('最后活跃：' + absTime) + '">' + escapeHtml(formatClientRelativeTime(st.lastActiveAtMs)) + '</span>');
      }
      const ctxLevel = st.contextLoadLevel;
      const ctxTokens = typeof st.contextTokens === 'number' && st.contextTokens > 0 ? st.contextTokens : 0;
      const ctxSteps = typeof st.backendStepCount === 'number' && st.backendStepCount > 0 ? st.backendStepCount : 0;
      if (ctxTokens > 0 || ctxSteps > 0) {
        const mainParts = [];
        if (ctxTokens > 0) mainParts.push('约 ' + Math.round(ctxTokens / 1000) + 'K');
        if (ctxSteps > 0) mainParts.push('累计 ' + ctxSteps + ' 步');
        let mainText = mainParts.join(' · ');
        if (ctxLevel === 'heavy') {
          mainText += (mainText ? ' · ' : '') + '已过重（建议换新）';
        } else if (ctxLevel === 'warm') {
          mainText += (mainText ? ' · ' : '') + '偏重（新任务建议换新）';
        }

        const tipParts = [];
        if (ctxTokens > 0) tipParts.push('当前对话约 ' + Math.round(ctxTokens / 1000) + 'K');
        if (ctxSteps > 0) tipParts.push('累计执行 ' + ctxSteps + ' 步');
        let tip = tipParts.join('，');
        if (ctxLevel === 'heavy') {
          tip += '，已经过重：继续聊会更慢更费额度，新任务建议换新对话。';
        } else if (ctxLevel === 'warm') {
          tip += '，已经偏重：新任务建议换新对话。';
        } else {
          tip += '，目前还算清爽。';
        }

        const pillCls = ctxLevel === 'heavy'
          ? ' is-context-heavy'
          : (ctxLevel === 'warm' ? ' is-context-warm' : ' is-context-light');
        parts.push('<span class="dlg-live-pill' + pillCls + '" title="' + escapeHtml(tip) + '">' + escapeHtml(mainText) + '</span>');
      }
      if (st.clientRunState === 'running') {
        parts.push('<span class="dlg-live-pill is-running">● 客户端运行中</span>');
      }
      if (st.clientArchived === true) {
        parts.push('<span class="dlg-live-pill is-archived">📦 客户端已归档</span>');
        if (!dlg.archived) {
          parts.push('<button type="button" class="dlg-live-btn" data-action="sync-archive-from-client" title="同步把本软件中的此 Session 设为已归档">同步归档此处</button>');
        }
      }
      if (typeof st.unsyncedPromptCount === 'number' && st.unsyncedPromptCount > 0) {
        parts.push('<span class="dlg-live-pill is-unsynced">有 ' + st.unsyncedPromptCount + ' 轮新指令未补录</span>');
        parts.push('<button type="button" class="dlg-live-btn" data-action="sync-dlg-prompts-live" title="打开原文件补录与校准弹窗">⬇ 去补录</button>');
      } else if (typeof st.unsyncedPromptCount === 'number') {
        parts.push('<span class="dlg-live-pill is-synced">✓ 已同步最新</span>');
      }
      return '<div id="dlg-client-live-strip" class="dlg-client-live-strip"><div class="dlg-client-live-main">' + parts.join('') + '</div><button type="button" class="icon-btn" data-action="refresh-client-live-status" title="刷新客户端实时状态">↻</button></div>';
    }

    function render() {
      const app = document.getElementById('app');
      if (!app) return;
      const { task, g, dlg } = resolveOverviewContext();
      if (!task || !g || !dlg) {
        app.innerHTML = '<div class="dlg-container"><div class="empty-placeholder">暂无可展示的对话或草稿箱</div></div>';
        return;
      }

      const gKind = resolveGroupKind(dlg);
      const effAiTool = (dlg.aiTool || '').trim() || 'Antigravity';
      const effSid = gKind === 'topic' ? '' : (dlg.sessionId || '').trim();
      const effLogPath = (dlg.logFilePath || '').trim();

      const hasSections = gKind !== 'topic' && Array.isArray(dlg.sections) && dlg.sections.length > 0;
      const overviewDlgNodesAll = Array.isArray(task.nodes) ? task.nodes.filter(n => n && n.dialogId === dlg.id) : [];
      const overviewDlgNodes = getOrganizableDialogNodesClient(overviewDlgNodesAll);
      const overviewDlgNodeCount = overviewDlgNodes.length;
      const overviewDlgNodeIds = overviewDlgNodes.map(n => n.id);
      const overviewLiveSt = clientLiveStatusByDialogId[dlg.id];
      const overviewUnsyncedCount = (overviewLiveSt && typeof overviewLiveSt.unsyncedPromptCount === 'number' && overviewLiveSt.unsyncedPromptCount > 0)
        ? overviewLiveSt.unsyncedPromptCount
        : 0;
      const overviewIsUnorganized = isUnorganizedDialog(dlg, overviewDlgNodeCount, {
        nodeIds: overviewDlgNodeIds,
        sectionedNodeIds: getDialogSectionedNodeIds(dlg, overviewDlgNodes),
        unsyncedPromptCount: overviewUnsyncedCount
      });
      const overviewWasPreviouslyOrganized = wasSessionPreviouslyOrganized(dlg);
      const overviewNeedsOutline = !dlg.archived && overviewIsUnorganized;
      const archiveDlgTitle = overviewNeedsOutline
        ? (overviewWasPreviouslyOrganized
            ? '该对话整理后有新增需求指令，归档前会提示重新进行 Session 整理并自动归档'
            : '该对话尚未整理，归档前会提示先进行 Session 整理并自动归档')
        : (dlg.archived ? '取消归档，恢复到活跃列表' : (gKind === 'topic' ? '归档此草稿箱，之后可在左栏底部恢复' : '归档此对话，之后可在左栏底部恢复'));

      const realNeedText = String(dlg.realNeed || '').trim();
      const contextSummaryText = String(dlg.contextSummary || '').trim();
      const hasBriefText = Boolean(realNeedText || contextSummaryText);
      const isEditingBrief = editingBriefDialogId === dlg.id;

      const renderContextSummaryHtml = (raw) => {
        const lines = String(raw || '')
          .replace(/\\r\\n?/g, '\\n')
          .split('\\n')
          .map(l => l.trim())
          .filter(Boolean);
        if (lines.length === 0) return '';
        const itemsHtml = lines.map((line) => {
          const cleanLine = line.replace(/^[•·\\-*]+\\s*/, '');
          const colonIdx = cleanLine.indexOf('：');
          const hasLead = colonIdx > 0 && colonIdx <= 12;
          const bodyHtml = hasLead
            ? '<span class="overview-brief-lead">' + escapeHtml(cleanLine.slice(0, colonIdx + 1)) + '</span>' + escapeHtml(cleanLine.slice(colonIdx + 1))
            : escapeHtml(cleanLine);
          return '<li class="overview-brief-li"><span class="overview-brief-bullet" aria-hidden="true">•</span><span class="overview-brief-li-body">' + bodyHtml + '</span></li>';
        }).join('');
        return '<ul class="overview-brief-list">' + itemsHtml + '</ul>';
      };

      const icoSpark = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2l1.2 3.5 3.6 1.2-3.6 1.2L8 11.8 6.8 8.1 3.2 6.9l3.6-1.2L8 2.2z"/></svg>';
      const icoCopy = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.4"/><path d="M10.5 5.5V4.2A1.2 1.2 0 0 0 9.3 3H4.2A1.2 1.2 0 0 0 3 4.2v5.1a1.2 1.2 0 0 0 1.2 1.2h1.3"/></svg>';
      const icoEdit = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.8l2 2-7.4 7.4-2.6.6.6-2.6 7.4-7.4z"/></svg>';
      const icoArch = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="3" rx="0.9"/><path d="M3.5 6v6.2a1.2 1.2 0 0 0 1.2 1.2h6.6a1.2 1.2 0 0 0 1.2-1.2V6"/><path d="M6.5 9h3"/></svg>';
      const icoBook = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h4.2A1.8 1.8 0 0 1 8.5 5.3v7.7a1.4 1.4 0 0 0-1.4-1.4H2.5V3.5z"/><path d="M13.5 3.5H9.3a1.8 1.8 0 0 0-1.8 1.8v7.7a1.4 1.4 0 0 1 1.4-1.4h4.6V3.5z"/></svg>';
      const icoJump = '<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 9.5l6-6M8.5 3.5h4v4"/><path d="M11.5 9.5v2.3a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 11.8V5.7a1.2 1.2 0 0 1 1.2-1.2h2.3"/></svg>';
      const icoBrief = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 6h5M5.5 9h3.5"/></svg>';

      const buildDirectActionsSlotHtml = (targetDlg) => {
        if (resolveGroupKind(targetDlg) === 'topic') return '';
        const sidVal = (targetDlg.sessionId || '').trim();
        const logVal = (targetDlg.logFilePath || '').trim();
        const aiVal = (targetDlg.aiTool || '').trim();
        if (!sidVal && !logVal) return '<div id="dlg-direct-actions-slot"></div>';
        const liveSt = clientLiveStatusByDialogId[targetDlg.id];
        const localNotFound = Boolean(liveSt && liveSt.found === false && !logVal);
        const bodyHtml = localNotFound
          ? \`
            <div class="overview-missing-row">
              <span>这台电脑上暂未找到原工具记录，暂无聊天全文可看</span>
              <button type="button" class="pill-btn" data-action="refresh-client-live-status" title="重新在这台电脑上查找原工具对话记录">↻ 重新查找</button>
            </div>
          \`
          : \`
            <div class="overview-direct-actions">
              \${(logVal || sidVal) ? ('<button type="button" class="' + (overviewIsUnorganized ? 'pill-btn' : 'primary-btn') + '" data-action="read-dlg-log" title="查看包含你与 AI 全部来回的完整聊天记录">' + icoBook + '<span>查看完整聊天记录</span></button>') : ''}
              \${sidVal ? \`<button type="button" class="pill-btn" data-action="jump-client-session" title="\${escapeHtml(getClientJumpTooltipClient(aiVal, sidVal))}">\${icoJump}<span>去原工具打开</span></button>\` : ''}
            </div>
          \`;
        return \`
          <section id="dlg-direct-actions-slot" class="overview-chat-section">
            <div class="overview-chat-head">
              <span class="overview-brief-title">\${icoBook}<span>完整聊天记录</span></span>
            </div>
            \${bodyHtml}
          </section>
        \`;
      };

      const sessionBriefSectionHtml = gKind !== 'topic' ? (() => {
        const oJob = outlineJobsByDialogId[dlg.id];
        const canOutline = overviewDlgNodeCount >= 1 || overviewUnsyncedCount >= 1 || Boolean(effLogPath || effSid);
        const overviewIsUnorg = isUnorganizedDialog(dlg, overviewDlgNodeCount, {
          nodeIds: overviewDlgNodes.map(n => n.id),
          sectionedNodeIds: getDialogSectionedNodeIds(dlg, overviewDlgNodes),
          unsyncedPromptCount: overviewUnsyncedCount
        });
        const organizeBtnLabel = overviewWasPreviouslyOrganized ? '重新 Session 整理' : 'Session 整理';
        const organizeBtnCls = overviewIsUnorg ? 'primary-btn' : 'ghost-btn is-quiet-link';
        let ctrlHtml = '<button type="button" class="' + organizeBtnCls + '" data-action="auto-outline-dlg" title="结合本地对话原文件补齐漏录内容，提炼起因背景、拍板结论、Session 主线名与每轮脉络（不改原话，生成后先预览再决定是否应用）"' + (canOutline ? '' : ' disabled') + '>' + icoSpark + '<span>' + organizeBtnLabel + '</span></button>'
          + '<button type="button" class="ghost-btn is-quiet-link" data-action="relay-outline-dlg" title="备用方式：复制整理要求，粘贴到其他 AI 对话框整理后再贴回预览"' + (canOutline ? '' : ' disabled') + '>' + icoCopy + '<span>复制给外部 AI 整理</span></button>';
        let statusHintHtml = '';
        if (oJob && oJob.status === 'running') {
          ctrlHtml = '<button type="button" class="pill-btn" disabled>整理中（' + escapeHtml(oJob.engineLabel || 'AI') + '）…</button>';
          statusHintHtml = '<div class="overview-card-hint" style="color:var(--accent);">正在后台进行 Session 整理，可先去处理其他任务；完成后会自动保留待预览。</div>';
        } else if (oJob && oJob.status === 'awaiting_paste') {
          ctrlHtml = '<button type="button" class="primary-btn" data-action="open-saved-outline-dlg" title="读取剪贴板中的外部 AI 回复并进入预览">' + (oJob.clipboardReadyHint ? '检测到新回复 · 一键预览' : '读取剪贴板并预览') + '</button>'
            + '<button type="button" class="ghost-btn is-quiet-link" data-action="paste-outline-manual-dlg">' + icoEdit + '<span>手动粘贴</span></button>'
            + '<button type="button" class="icon-btn" data-action="discard-outline-dlg">✕ 取消</button>';
          statusHintHtml = '<div class="overview-card-hint" style="color:#6366f1;">整理提示词已外送（' + escapeHtml(oJob.engineLabel || '外部 AI') + '），复制 AI 回复后切回点「读取剪贴板并预览」即可。</div>';
        } else if (oJob && oJob.status === 'ready') {
          ctrlHtml = '<button type="button" class="primary-btn" data-action="open-saved-outline-dlg" title="打开已暂存的 Session 整理方案并确认应用">' + icoSpark + '<span>查看待预览方案</span></button>'
            + '<button type="button" class="ghost-btn is-quiet-link" data-action="rerun-outline-dlg" title="丢弃当前暂存并重新运行 Session 整理">↻ 重新分析</button>'
            + '<button type="button" class="icon-btn" data-action="discard-outline-dlg" title="清除暂存的整理结果">丢弃</button>';
          statusHintHtml = '<div class="overview-card-hint" style="color:#10b981;">Session 整理已完成并安全暂存（' + (oJob.sectionCount > 0 ? (oJob.sectionCount + ' 个分段 · ') : '') + (oJob.nodeCount || 0) + ' 条），点「查看待预览方案」确认应用。</div>';
        } else if (oJob && oJob.status === 'error') {
          ctrlHtml = '<button type="button" class="primary-btn" data-action="rerun-outline-dlg">↻ 重试 Session 整理</button>'
            + '<button type="button" class="icon-btn" data-action="discard-outline-dlg">✕ 清除</button>';
          statusHintHtml = '<div class="overview-card-hint" style="color:var(--amber);">上次整理失败：' + escapeHtml(oJob.errorMessage || '请重试') + '</div>';
        }

        const editBriefBtnHtml = '<button type="button" class="' + (isEditingBrief ? 'primary-btn' : 'ghost-btn is-quiet-link') + '" data-action="toggle-edit-brief" title="' + (isEditingBrief ? '结束编辑并保存摘要' : '手工微调起因与关键结论') + '">' + (isEditingBrief ? '✓ 完成编辑' : (icoEdit + '<span>编辑摘要</span>')) + '</button>';

        const briefBodyHtml = isEditingBrief
          ? \`
            <div class="overview-brief-editor">
              <div class="overview-brief-block">
                <label class="overview-brief-label" for="dlg-realneed-input">起因与核心诉求</label>
                <textarea id="dlg-realneed-input" data-dlg-field="realNeed" placeholder="一句话写清在什么背景下开启本场对话、真正想解决什么问题与核心约束…">\${escapeHtml(realNeedText)}</textarea>
              </div>
              <div class="overview-brief-block">
                <label class="overview-brief-label" for="dlg-ctxsum-input">关键结论与落地</label>
                <textarea id="dlg-ctxsum-input" data-dlg-field="contextSummary" placeholder="分条写清最终拍板了什么、否决了什么思路、实际改了哪以及未完遗留…">\${escapeHtml(contextSummaryText)}</textarea>
              </div>
            </div>
          \`
          : (hasBriefText
            ? \`
              <div id="dlg-brief-card" class="overview-brief-card">
                \${realNeedText ? \`
                  <div class="overview-brief-block">
                    <div class="overview-brief-label">起因与核心诉求</div>
                    <div class="overview-brief-text">\${escapeHtml(realNeedText)}</div>
                  </div>
                \` : ''}
                \${contextSummaryText ? \`
                  <div class="overview-brief-block">
                    <div class="overview-brief-label">关键结论与落地</div>
                    \${renderContextSummaryHtml(contextSummaryText)}
                  </div>
                \` : ''}
              </div>
            \`
            : ('<div class="overview-brief-empty">暂无摘要，可点下方「' + organizeBtnLabel + '」自动提炼，或点右上「编辑摘要」手工补充。</div>'));

        return \`
          <section id="dlg-brief-section" class="overview-brief-section">
            <div class="overview-brief-head">
              <div class="overview-brief-title-group">
                <span class="overview-brief-title">\${icoBrief}<span>摘要</span></span>
              </div>
              \${editBriefBtnHtml}
            </div>
            \${briefBodyHtml}
            \${statusHintHtml}
            <div class="overview-brief-maint">\${ctrlHtml}</div>
          </section>
          \${buildDirectActionsSlotHtml(dlg)}
        \`;
      })() : '';

      const hasOrganizedInsights = Boolean(gKind !== 'topic' && (hasBriefText || dlg.outlineAppliedAt) && (effSid || effLogPath));
      const storedOpenPref = Object.prototype.hasOwnProperty.call(configDetailsOpenByDialogId, dlg.id)
        ? Boolean(configDetailsOpenByDialogId[dlg.id])
        : !hasOrganizedInsights;
      const summaryMetaParts = [];
      if (!effSid && !effLogPath) summaryMetaParts.push('未绑定');
      const configSummaryMeta = summaryMetaParts.join(' · ');

      const topicAttachCount = (task.nodes || []).reduce((acc, n) => {
        if (!n || n.dialogId !== dlg.id) return acc;
        return acc + (Array.isArray(n.attachments) ? n.attachments.length : 0);
      }, 0);
      const profileGridInnerHtml = gKind === 'topic'
        ? \`
            <div class="profile-grid">
              <div class="profile-label">草稿箱名称</div>
              <div class="profile-row-ctrl">
                <input id="dlg-title-input" class="plain-input" value="\${escapeHtml(dlg.title || '')}" placeholder="输入草稿箱名称..." />
              </div>

              <div class="profile-label">备注</div>
              <div class="profile-row-ctrl">
                <textarea class="plain-input" id="dlg-topic-note-input" data-dlg-field="contextSummary" rows="3" placeholder="记下这个草稿箱的背景、思路或后续打算（选填）">\${escapeHtml(contextSummaryText)}</textarea>
              </div>

              <div class="profile-label">附件</div>
              <div class="profile-row-ctrl">
                <span class="overview-card-hint">草稿箱附件共 \${topicAttachCount} 个，可在各条草稿详情中查看与添加。</span>
              </div>
            </div>
        \`
        : \`
            <div class="profile-grid">
              \${renderAntigravityWorkspaceRowHtml(task, dlg, gKind, effAiTool)}

              <div class="profile-label">对话编号</div>
              <div class="profile-row-ctrl" style="flex-direction:column; align-items:stretch; gap:4px;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <input id="dlg-sid-input" class="plain-input" style="font-family:var(--vscode-editor-font-family, monospace);flex:1;min-width:180px;" value="\${escapeHtml(effSid)}" placeholder="粘贴或输入终端 / 会话对话编号..." />
                  <button class="pill-btn" data-action="copy-dlg-sid" title="复制完整对话编号" \${effSid ? '' : 'disabled'}>📋 复制编号</button>
                  <button class="pill-btn" data-action="resume-cli-session" title="在集成终端中接续此对话" \${effSid ? '' : 'disabled'}>💻 在终端继续</button>
                </div>
                <div id="dlg-sid-dup-hint" class="overview-card-hint hidden" style="color:#d97706;"></div>
              </div>

              <div class="profile-label">本地对话文件</div>
              <div class="profile-row-ctrl" style="flex-direction:column; align-items:stretch; gap:6px;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <input id="dlg-logpath-input" class="plain-input" style="font-family:var(--vscode-editor-font-family, monospace);flex:1;min-width:0;" value="\${escapeHtml(effLogPath)}" placeholder="输入或从右侧选择本地对话文件..." />
                  <button class="pill-btn" data-action="auto-dlg-log" title="根据对话编号自动查找本地对话文件" \${effSid ? '' : 'disabled'}>🔍 自动匹配</button>
                  <button class="pill-btn" data-action="pick-dlg-log" title="从本机浏览选择对话文件">📂 选择</button>
                </div>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <button class="pill-btn" data-action="sync-dlg-prompts" title="从本地对话文件补录漏掉的提问，自动去重" \${(effLogPath || effSid) ? '' : 'disabled'}>⬇ 从文件补录提问</button>
                  <button class="pill-btn" data-action="open-dlg-log" title="打开原始本地对话文件" \${effLogPath ? '' : 'disabled'}>↗ 原文件</button>
                  <button class="pill-btn" data-action="copy-dlg-log" title="复制本地对话文件完整路径" \${effLogPath ? '' : 'disabled'}>📋 复制路径</button>
                </div>
                <div class="overview-card-hint">💡 本软件内仅作梳理与回溯参考，完整对话请以本地对话文件为准。</div>
              </div>
            </div>
      \`;

      app.innerHTML = \`
        <div class="dlg-container">
          <div class="overview-topbar">
            <div style="display:flex; align-items:flex-start; gap:9px; min-width:0; flex:1;">
              <span class="dlg-type-emblem" title="对话总览" style="margin-top:2px;">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3.5h8a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5H6l-2.5 2V10.5H2.5A1.5 1.5 0 0 1 1 9V5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M12 6.5h1.5A1.5 1.5 0 0 1 15 8v3.5a1.5 1.5 0 0 1-1.5 1.5h-1v1.8L10.2 13H7.5"/></svg>
              </span>
              \${buildOverviewQuietBarHtml(task, g, dlg)}
            </div>
            <button class="pill-btn overview-archive-btn" data-action="toggle-archive-dlg" title="\${escapeHtml(archiveDlgTitle)}">\${dlg.archived ? '↩ 取消归档' : (gKind === 'topic' ? (icoArch + '<span>归档草稿箱</span>') : (icoArch + '<span>归档</span>'))}</button>
          </div>

          <div class="overview-card is-config-primary">
            \${buildClientLiveStripHtml(task, dlg)}
            \${sessionBriefSectionHtml}
            \${gKind !== 'topic' ? \`
              <details id="dlg-config-details" class="overview-config-details" \${storedOpenPref ? 'open' : ''}>
                <summary class="overview-config-summary">
                  <span class="overview-config-summary-left">
                    <span class="overview-config-caret" aria-hidden="true">▸</span>
                    <span class="overview-config-summary-title">对话编号与记录位置</span>
                    <span id="dlg-config-summary-meta" class="overview-config-summary-meta">\${escapeHtml(configSummaryMeta)}</span>
                  </span>
                </summary>
                \${profileGridInnerHtml}
              </details>
            \` : profileGridInnerHtml}
          </div>
        </div>
      \`;

      autoResizeAll();
      reportDialogTabMeta(task, dlg);
      requestClientLiveStatus(task, dlg, false);
      lastDialogRenderSig = computeDialogRenderSignature();
      dialogHasRenderedOnce = true;
      dialogDirtyRender = false;
    }

    function applyFieldEditFromElement(el) {
      const { task, dlg } = resolveOverviewContext();
      if (!task || !dlg || !el) return;
      const val = String(el.value || '');
      if (el.id === 'dlg-title-input') {
        const trimmed = val.trim();
        if (resolveGroupKind(dlg) === 'topic' && trimmed) {
          updateDialogMetaClient(task, dlg.id, trimmed, undefined, undefined);
        }
      } else if (el.id === 'dlg-sid-input') {
        const nextSidVal = val.trim();
        const allTasks = (state && Array.isArray(state.tasks) && state.tasks.length > 0) ? state.tasks : [task];
        const dupOwner = (resolveGroupKind(dlg) !== 'topic' && nextSidVal)
          ? findDuplicateDialogSessionOwnerClient(allTasks, nextSidVal, dlg.id)
          : null;
        const dupHintEl = document.getElementById('dlg-sid-dup-hint');
        if (dupOwner) {
          if (dupHintEl) {
            dupHintEl.textContent = '⛔ 该 Session 已存在于' + formatDuplicateSessionOwnerClient(dupOwner) + '，同一 Session 不能重复绑定';
            dupHintEl.classList.remove('hidden');
          }
          return false;
        }
        if (dupHintEl) {
          dupHintEl.textContent = '';
          dupHintEl.classList.add('hidden');
        }
        updateDialogMetaClient(task, dlg.id, null, nextSidVal, undefined);
        const copySidBtn = document.querySelector('[data-action="copy-dlg-sid"]');
        if (copySidBtn) copySidBtn.disabled = !nextSidVal;
        const autoBtn = document.querySelector('[data-action="auto-dlg-log"]');
        if (autoBtn) autoBtn.disabled = !nextSidVal;
      } else if (el.id === 'dlg-logpath-input') {
        const cleanedLog = unwrapQuotedPath(val);
        if (cleanedLog) dlg.logFilePath = cleanedLog;
        else delete dlg.logFilePath;
        const openBtn = document.querySelector('[data-action="open-dlg-log"]');
        const copyBtn = document.querySelector('[data-action="copy-dlg-log"]');
        if (openBtn) openBtn.disabled = !cleanedLog;
        if (copyBtn) copyBtn.disabled = !cleanedLog;
      } else if (el.id === 'dlg-ws-add-input') {
        workspaceDraftInput = val;
        return;
      } else {
        const fKey = el.getAttribute && el.getAttribute('data-dlg-field');
        if (fKey) {
          if (val.trim()) dlg[fKey] = val;
          else delete dlg[fKey];
          autoResizeTextarea(el);
        }
      }
      refreshOverviewSummaryInPlace();
    }

    document.addEventListener('compositionstart', () => {
      isComposing = true;
    });

    document.addEventListener('compositionend', (e) => {
      isComposing = false;
      applyFieldEditFromElement(e.target);
      schedulePersist();
    });

    document.addEventListener('input', (e) => {
      applyFieldEditFromElement(e.target);
      if (!isComposing) {
        schedulePersist();
      }
    });

    document.addEventListener('blur', (e) => {
      const el = e.target;
      if (!el || (!el.id && !el.getAttribute('data-dlg-field'))) return;
      if (el.id === 'dlg-title-input' || el.id === 'dlg-sid-input' || el.id === 'dlg-logpath-input' || el.getAttribute('data-dlg-field')) {
        const applied = applyFieldEditFromElement(el);
        if (el.id === 'dlg-sid-input' && applied === false) {
          const { task, dlg } = resolveOverviewContext();
          const allTasks = (state && Array.isArray(state.tasks) && state.tasks.length > 0) ? state.tasks : (task ? [task] : []);
          const dupOwner = (dlg && el.value.trim()) ? findDuplicateDialogSessionOwnerClient(allTasks, el.value.trim(), dlg.id) : null;
          el.value = (dlg && dlg.sessionId) || '';
          const dupHintEl = document.getElementById('dlg-sid-dup-hint');
          if (dupHintEl) {
            dupHintEl.textContent = '';
            dupHintEl.classList.add('hidden');
          }
          if (dupOwner) {
            showToast('⛔ 该 Session 已存在于' + formatDuplicateSessionOwnerClient(dupOwner) + '，同一 Session 不能重复绑定');
          }
          return;
        }
        persistNow(true);
        if (el.id === 'dlg-logpath-input') {
          el.value = unwrapQuotedPath(el.value);
        }
        if (el.id === 'dlg-title-input' && !String(el.value || '').trim()) {
          const { dlg } = resolveOverviewContext();
          if (dlg) el.value = dlg.title || '';
        }
      }
    }, true);

    function flushBlurComposingAndPersist() {
      const wasComposing = isComposing;
      isComposing = false;
      const activeEl = document.activeElement;
      const isEditingText = Boolean(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA'));
      if (activeEl) applyFieldEditFromElement(activeEl);
      if (persistTimer || (wasComposing && isEditingText)) {
        persistNow(true);
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushBlurComposingAndPersist();
      }
    });

    window.addEventListener('pagehide', () => {
      flushBlurComposingAndPersist();
    });

    window.addEventListener('blur', () => {
      flushBlurComposingAndPersist();
    });

    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      const btn = e.target.closest('[data-action]');
      if (!btn) {
        const sumEl = e.target && e.target.closest ? e.target.closest('.overview-config-summary') : null;
        if (sumEl) {
          const det = sumEl.closest('#dlg-config-details');
          const { dlg: curDlg } = resolveOverviewContext();
          if (det && curDlg && curDlg.id) {
            configDetailsOpenByDialogId[curDlg.id] = !det.open;
          }
        }
        return;
      }
      if (btn.getAttribute('data-no-toggle') === '1') {
        e.preventDefault();
        e.stopPropagation();
      }
      const action = btn.getAttribute('data-action');
      const { task, g, dlg } = resolveOverviewContext();

      if (action === 'copy-raw') {
        const txt = btn.getAttribute('data-copy-text') || '';
        const label = btn.getAttribute('data-copy-label') || '已复制';
        copyText(txt, label);
        return;
      }
      if (!task || !g || !dlg) return;

      if (action === 'toggle-edit-brief') {
        flushBlurComposingAndPersist();
        if (editingBriefDialogId === dlg.id) {
          editingBriefDialogId = '';
          persistNow(true);
          render();
          showToast('✓ 语境摘要已保存');
        } else {
          editingBriefDialogId = dlg.id;
          render();
          requestAnimationFrame(() => {
            const el = document.getElementById('dlg-realneed-input');
            if (el) el.focus();
          });
        }
        return;
      }

      if (action === 'copy-dlg-sid') {
        copyText(dlg.sessionId || '', dlg.sessionId ? '已复制对话编号' : '对话编号为空');
        return;
      }
      if (action === 'jump-client-session' || action === 'resume-cli-session') {
        if (persistTimer) persistNow(true);
        const effSid = (dlg.sessionId || '').trim();
        if (!effSid) {
          showToast('请先填写对话编号后再跳转');
          return;
        }
        vscode.postMessage({
          type: 'jumpClientSession',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: effSid,
          aiTool: (dlg.aiTool || '').trim(),
          mode: action === 'resume-cli-session' ? 'cli' : 'auto'
        });
        return;
      }
      if (action === 'read-dlg-log') {
        if (persistTimer) persistNow(true);
        const targetLog = unwrapQuotedPath(dlg.logFilePath || '');
        const effSid = (dlg.sessionId || '').trim();
        if (!targetLog && !effSid) {
          showToast('请先绑定对话编号或选择本地对话文件');
          return;
        }
        vscode.postMessage({
          type: 'openDialogLogReader',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: effSid,
          aiTool: (dlg.aiTool || '').trim(),
          filePath: targetLog
        });
        return;
      }
      if (action === 'sync-dlg-prompts' || action === 'sync-dlg-prompts-live') {
        if (persistTimer) persistNow(true);
        const targetLog = unwrapQuotedPath(dlg.logFilePath || '');
        const effSid = (dlg.sessionId || '').trim();
        if (!targetLog && !effSid) {
          showToast('请先绑定对话编号或选择本地对话文件');
          return;
        }
        vscode.postMessage({
          type: 'syncDialogPromptsFromLog',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: effSid,
          aiTool: (dlg.aiTool || '').trim(),
          filePath: targetLog
        });
        return;
      }
      if (action === 'auto-outline-dlg' || action === 'rerun-outline-dlg') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({
          type: 'autoOrganizeSessionOutline',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: (dlg.sessionId || '').trim(),
          aiTool: (dlg.aiTool || '').trim(),
          filePath: unwrapQuotedPath(dlg.logFilePath || ''),
          forceRerun: action === 'rerun-outline-dlg'
        });
        return;
      }
      if (action === 'relay-outline-dlg') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({
          type: 'startAiExternalRelay',
          aiJobKind: 'outline',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: (dlg.sessionId || '').trim(),
          aiTool: (dlg.aiTool || '').trim(),
          filePath: unwrapQuotedPath(dlg.logFilePath || '')
        });
        return;
      }
      if (action === 'paste-outline-manual-dlg') {
        const oJob = outlineJobsByDialogId[dlg.id];
        if (oJob && oJob.jobKey) {
          vscode.postMessage({ type: 'pasteAiJobFromClipboard', jobKey: oJob.jobKey, manualFallback: true });
        }
        return;
      }
      if (action === 'open-saved-outline-dlg') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({
          type: 'openSavedSessionOutline',
          taskId: task.id,
          dialogId: dlg.id
        });
        return;
      }
      if (action === 'discard-outline-dlg') {
        vscode.postMessage({
          type: 'discardSavedSessionOutline',
          taskId: task.id,
          dialogId: dlg.id
        });
        return;
      }
      if (action === 'pick-dlg-log') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({ type: 'pickDialogLogFile', taskId: task.id, dialogId: dlg.id });
        return;
      }
      if (action === 'auto-dlg-log') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({
          type: 'autoResolveDialogLogFile',
          taskId: task.id,
          dialogId: dlg.id,
          sessionId: (dlg.sessionId || '').trim(),
          aiTool: (dlg.aiTool || '').trim()
        });
        return;
      }
      if (action === 'open-dlg-log') {
        const targetLog = unwrapQuotedPath(dlg.logFilePath || '');
        if (!targetLog) {
          showToast('请先填写或选择本地对话文件地址');
          return;
        }
        vscode.postMessage({ type: 'openLocalFile', filePath: targetLog });
        return;
      }
      if (action === 'copy-dlg-log') {
        const targetLog = unwrapQuotedPath(dlg.logFilePath || '');
        copyText(targetLog, targetLog ? '已复制本地对话文件地址' : '本地对话文件地址为空');
        return;
      }
      if (action === 'toggle-dlg-ws-edit') {
        editingWorkspaceDialogId = editingWorkspaceDialogId === dlg.id ? '' : dlg.id;
        workspaceDraftInput = '';
        render();
        return;
      }
      if (action === 'remove-dlg-ws') {
        const idx = Number(btn.getAttribute('data-ws-idx'));
        const list = ensureDialogWorkspaceArray(task, dlg);
        if (!Number.isNaN(idx) && idx >= 0 && idx < list.length) {
          list.splice(idx, 1);
          task.updatedAt = Date.now();
          persistNow(true);
          render();
          showToast('已从本 Session 权限目录移除');
        }
        return;
      }
      if (action === 'add-dlg-ws-manual') {
        const inp = document.getElementById('dlg-ws-add-input');
        const cleaned = unwrapQuotedPath(inp ? inp.value : workspaceDraftInput);
        if (!cleaned) {
          showToast('请先输入或粘贴文件夹路径');
          inp?.focus();
          return;
        }
        const list = ensureDialogWorkspaceArray(task, dlg);
        const key = normalizeWsKey(cleaned);
        if (!list.some(p => normalizeWsKey(p) === key)) {
          list.push(cleaned);
          task.updatedAt = Date.now();
          workspaceDraftInput = '';
          persistNow(true);
          render();
          showToast('📁 已添加权限目录：' + getFolderBaseName(cleaned));
        } else {
          showToast('该目录已在权限列表中');
        }
        return;
      }
      if (action === 'add-dlg-ws-preset') {
        const rawPath = unwrapQuotedPath(btn.getAttribute('data-ws-path') || '');
        if (!rawPath) return;
        const list = ensureDialogWorkspaceArray(task, dlg);
        const key = normalizeWsKey(rawPath);
        if (!list.some(p => normalizeWsKey(p) === key)) {
          list.push(rawPath);
          task.updatedAt = Date.now();
          persistNow(true);
          render();
          showToast('📁 已补回目录：' + getFolderBaseName(rawPath));
        }
        return;
      }
      if (action === 'sync-dlg-ws-from-task') {
        const taskDirs = getTaskFolderPathsClient(task, state.tasks || []);
        dlg.workspacePaths = [...taskDirs];
        task.updatedAt = Date.now();
        persistNow(true);
        render();
        showToast('↺ 已同步为当前主题目录（共 ' + taskDirs.length + ' 个）');
        return;
      }
      if (action === 'pick-dlg-ws-folder') {
        if (persistTimer) persistNow(true);
        vscode.postMessage({ type: 'pickDialogWorkspaceFolder', taskId: task.id, dialogId: dlg.id });
        return;
      }
      if (action === 'toggle-archive-dlg') {
        const dlgLabel = getDialogDisplayLabel(dlg);
        if (dlg.archived) {
          delete dlg.archived;
          showToast('↩ 已恢复「' + dlgLabel + '」到活跃列表');
          persistNow(true);
          render();
        } else {
          if (persistTimer) persistNow(true);
          vscode.postMessage({
            type: 'archiveSessionDialogsWithGuard',
            taskId: task.id,
            dialogIds: [dlg.id],
            archiveIntent: 'single',
            archiveSource: 'dialog',
            sourceId: VIEW_ID
          });
        }
        return;
      }
      if (action === 'sync-archive-from-client') {
        if (!dlg.archived) {
          if (persistTimer) persistNow(true);
          vscode.postMessage({
            type: 'archiveSessionDialogsWithGuard',
            taskId: task.id,
            dialogIds: [dlg.id],
            archiveIntent: 'sync-client',
            archiveSource: 'dialog',
            sourceId: VIEW_ID
          });
        }
        return;
      }
      if (action === 'refresh-client-live-status') {
        requestClientLiveStatus(task, dlg, true);
        return;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !isComposing && e.target && e.target.id === 'dlg-ws-add-input') {
        e.preventDefault();
        const addBtn = document.querySelector('[data-action="add-dlg-ws-manual"]');
        if (addBtn) addBtn.click();
      }
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || !msg.type) return;
      if (msg.type === 'tabVisibility') {
        dialogTabVisible = Boolean(msg.visible);
        if (dialogTabVisible && dialogDirtyRender) {
          dialogDirtyRender = false;
          render();
        }
        return;
      }
      if (msg.type === 'nodeTextPatched') {
        applyNodeTextPatchToStateClient(state, msg);
        if (!dialogTabVisible) dialogDirtyRender = true;
        return;
      }      if (msg.type === 'stateUpdate') {
        if (msg.sourceId && msg.sourceId === VIEW_ID) return;
        if (!dialogTabVisible && dialogHasRenderedOnce) {
          state = msg.state;
          dialogDirtyRender = true;
          return;
        }
        const activeEl = document.activeElement;
        const activeId = activeEl && activeEl.id ? activeEl.id : '';
        const activeField = activeEl && activeEl.getAttribute ? activeEl.getAttribute('data-dlg-field') : '';
        const isEditingField = Boolean(
          activeEl &&
          (activeId === 'dlg-title-input' || activeId === 'dlg-sid-input' || activeId === 'dlg-logpath-input' || activeId === 'dlg-ws-add-input' || activeField)
        );
        if (isEditingField && selectedDialogId) {
          const prevTask = getActiveTask();
          const nextTask = (selectedTaskId ? (msg.state.tasks || []).find(t => t.id === selectedTaskId) : null)
            || (msg.state.tasks || []).find(t => t.id === msg.state.activeTaskId)
            || (msg.state.tasks || [])[0];
          const prevDlg = prevTask ? (prevTask.dialogs || []).find(d => d.id === selectedDialogId) : null;
          const nextDlg = nextTask ? (nextTask.dialogs || []).find(d => d.id === selectedDialogId) : null;
          if (prevTask && nextTask && prevTask.id === nextTask.id && prevDlg && nextDlg) {
            const rawVal = activeEl.value || '';
            if (activeId === 'dlg-title-input') {
              if (resolveGroupKind(nextDlg) === 'topic' && rawVal.trim()) nextDlg.title = rawVal.trim();
            } else if (activeId === 'dlg-sid-input') {
              const candSid = rawVal.trim();
              if (resolveGroupKind(nextDlg) !== 'topic' && !findDuplicateDialogSessionOwnerClient(msg.state.tasks || [nextTask], candSid, nextDlg.id)) {
                nextDlg.sessionId = candSid;
              }
            } else if (activeId === 'dlg-logpath-input') {
              const cleaned = unwrapQuotedPath(rawVal);
              if (cleaned) nextDlg.logFilePath = cleaned;
              else delete nextDlg.logFilePath;
            } else if (activeField) {
              if (rawVal.trim()) nextDlg[activeField] = rawVal;
              else delete nextDlg[activeField];
            }
            state = msg.state;
            refreshOverviewSummaryInPlace();
            return;
          }
        }
        const focusSnap = captureFocusState();
        state = msg.state;
        if (!dialogDirtyRender && computeDialogRenderSignature() === lastDialogRenderSig) {
          return;
        }
        dialogDirtyRender = false;
        render();
        restoreFocusState(focusSnap);
      } else if (msg.type === 'dialogSelectionUpdate') {
        if (INITIAL_DIALOG_ID && msg.isInitialReady) return;
        const nextDlgId = msg.dialogId || null;
        const sameSelection = selectedDialogId !== null && nextDlgId === selectedDialogId && (!msg.taskId || msg.taskId === selectedTaskId);
        if (sameSelection && !dialogDirtyRender) return;
        if (!dialogTabVisible && dialogHasRenderedOnce) {
          if (msg.taskId) selectedTaskId = msg.taskId;
          selectedDialogId = nextDlgId;
          dialogDirtyRender = true;
          return;
        }
        if (msg.taskId) selectedTaskId = msg.taskId;
        selectedDialogId = nextDlgId;
        dialogDirtyRender = false;
        render();
      } else if (msg.type === 'aiJobsUpdate') {
        const nextOut = {};
        for (const item of (Array.isArray(msg.jobs) ? msg.jobs : [])) {
          if (!item || !item.dialogId) continue;
          if (item.kind === 'outline') nextOut[item.dialogId] = item;
        }
        outlineJobsByDialogId = nextOut;
        const activeEl = document.activeElement;
        const isTyping = isComposing || Boolean(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA'));
        if (!isTyping) {
          render();
        }
      } else if (msg.type === 'outlineJobsUpdate') {
        const nextMap = {};
        for (const item of (Array.isArray(msg.jobs) ? msg.jobs : [])) {
          if (item && item.dialogId) nextMap[item.dialogId] = item;
        }
        outlineJobsByDialogId = nextMap;
        const activeEl = document.activeElement;
        const isTyping = isComposing || Boolean(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA'));
        if (!isTyping) {
          render();
        }
      } else if (msg.type === 'dialogClientLiveStatus') {
        if (msg.dialogId && msg.status) {
          clientLiveStatusByDialogId[msg.dialogId] = msg.status;
          if (!dialogTabVisible) dialogDirtyRender = true;
          const { task, dlg } = resolveOverviewContext();
          if (task && dlg && dlg.id === msg.dialogId) {
            const activeEl = document.activeElement;
            const isTyping = isComposing || Boolean(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA'));
            if (!isTyping) {
              render();
            } else {
              const stripEl = document.getElementById('dlg-client-live-strip');
              if (stripEl) stripEl.outerHTML = buildClientLiveStripHtml(task, dlg);
            }
          }
        }
      } else if (msg.type === 'toastMessage') {
        showToast(msg.text || '');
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

    window.addEventListener('resize', () => {
      requestAnimationFrame(autoResizeAll);
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
}
