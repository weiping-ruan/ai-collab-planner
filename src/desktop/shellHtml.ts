import * as crypto from 'crypto';
import { DESKTOP_ENERGY_CSS } from './energyModalCss';
import { DESKTOP_ENERGY_JS } from './energyModalJs';
import { DESKTOP_SHELL_CSS } from './shellCss';
import { DESKTOP_SHELL_MODALS_JS } from './shellModalsJs';
import { DESKTOP_SHELL_SEARCH_JS } from './shellSearchJs';

export function getDesktopShellHtml(options: {
  cspSource: string;
  initialTheme: 'dark' | 'light';
  initialThemeMode: 'system' | 'dark' | 'light';
  initialSidebarWidth: number;
  isMac: boolean;
}): string {
  const nonce = crypto.randomBytes(16).toString('hex');

  return /* html */ `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${options.initialTheme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; frame-src ${options.cspSource}; img-src ${options.cspSource} data:; style-src ${options.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>AI Collab Planner</title>
  <style>
${DESKTOP_SHELL_CSS(options)}
${DESKTOP_ENERGY_CSS}
  </style>
</head>
<body>
  <div class="app-root">
    <header class="topbar">
      <div class="topbar-left">
        <button id="btn-toggle-sidebar" class="tb-btn icon-only is-hidden-in-mode" title="显示 / 隐藏左侧栏 (Cmd+B)"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M6 2.5v11"/></svg></button>
        <div class="nav-history-group is-empty-hist" id="nav-history-group" role="group" aria-label="浏览历史">
          <button id="btn-nav-back" class="tb-btn icon-only nav-hist-btn" disabled title="后退到上一个标签或内容 (Cmd+[)">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 8H3.5"/><path d="M7.5 4L3.5 8l4 4"/></svg>
          </button>
          <button id="btn-nav-forward" class="tb-btn icon-only nav-hist-btn" disabled title="前进到下一个标签或内容 (Cmd+])">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8h9"/><path d="M8.5 4l4 4-4 4"/></svg>
          </button>
        </div>
        <button id="btn-task-context" class="task-context-pill" title="点击切换当前主题 (Cmd+K)">
          <span class="task-context-dot"></span>
          <span id="topbar-task-title" class="task-context-title">加载主题中...</span>
          <span id="topbar-task-badge" class="task-context-badge hidden"></span>
          <span class="task-context-caret">▾</span>
        </button>
        <button type="button" class="tb-btn topbar-new-task-btn" data-cmd="newTask" title="新建主题 (Cmd+N)" aria-label="新建主题"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg><span class="topbar-new-task-label">新主题</span></button>
        <button type="button" id="btn-task-projects" class="tb-btn topbar-topic-sub-btn" title="打开当前主题关联项目文件夹"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.4 4.4A1.4 1.4 0 0 1 3.8 3h2.8l1.2 1.4h4.4a1.4 1.4 0 0 1 1.4 1.4v5.8a1.4 1.4 0 0 1-1.4 1.4H3.8a1.4 1.4 0 0 1-1.4-1.4V4.4z"/></svg><span id="topbar-projects-label">打开文件夹</span></button>
      </div>

      <div class="topbar-center" id="topbar-center">
        <div class="topbar-topic-tabs" role="tablist" aria-label="当前主题工作区">
          <button type="button" id="btn-mode-sessions" class="topbar-topic-tab is-active" data-workspace-mode="sessions" role="tab" aria-selected="true" title="查看当前主题的对话列表">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 4.2A1.7 1.7 0 0 1 4.5 2.5h7a1.7 1.7 0 0 1 1.7 1.7v5.2a1.7 1.7 0 0 1-1.7 1.7H6.6L3.4 13.5v-2.4H4.5a1.7 1.7 0 0 1-1.7-1.7V4.2z"/></svg>
            <span>对话</span>
            <span id="rail-sessions-count" class="topbar-tab-cnt hidden"></span>
          </button>
          <button type="button" id="btn-mode-drafts" class="topbar-topic-tab" data-workspace-mode="drafts" role="tab" aria-selected="false" title="当前主题草稿箱：写草稿并配合写作助手打磨后复制">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.8l2 2-7.4 7.4-2.6.6.6-2.6 7.4-7.4z"/></svg>
            <span>草稿箱</span>
            <span id="topbar-draft-count" class="topbar-draft-badge hidden"></span>
          </button>
          <button type="button" id="btn-topbar-task-detail" class="topbar-topic-tab" data-cmd="editTaskInfo" data-workspace-mode="taskDetail" role="tab" aria-selected="false" title="当前主题设置（基本信息、文件夹与写作助手）">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.2A1.4 1.4 0 0 1 3.9 2.8h2.8l1.2 1.4h4.2a1.4 1.4 0 0 1 1.4 1.4v6.2a1.4 1.4 0 0 1-1.4 1.4H3.9a1.4 1.4 0 0 1-1.4-1.4V4.2z"/></svg>
            <span>主题设置</span>
          </button>
        </div>
      </div>

      <div class="topbar-right">
        <button id="btn-outline-jobs-pill" class="outline-jobs-pill hidden" title="查看后台 Session 整理进度与待预览方案"></button>
        <button id="btn-theme-toggle" class="tb-btn icon-only" title="切换外观：跟随系统 / 浅色 / 深色"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.6 9.8A5.2 5.2 0 1 1 6.2 3.4a4.2 4.2 0 0 0 6.4 6.4z"/></svg></button>
        <button type="button" id="btn-energy-status" class="energy-status-pill is-empty" title="查看精力统计" aria-label="精力统计"><span class="energy-status-main">精力统计</span></button>
        <button id="btn-settings" class="tb-btn" title="软件设置 (Cmd+,)"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><path d="M8 2.2v1.4M8 12.4v1.4M3.9 3.9l1 1M11.1 11.1l1 1M2.2 8h1.4M12.4 8h1.4M3.9 12.1l1-1M11.1 4.9l1-1"/></svg><span><span class="topbar-settings-prefix">软件</span>设置</span></button>
        <button id="btn-more-menu" class="tb-btn icon-only" title="更多操作与备份恢复">···</button>
      </div>
    </header>

    <div id="task-ctx-popover" class="task-ctx-popover hidden">
      <div class="task-ctx-search-wrap">
        <input id="task-ctx-search" class="task-ctx-search" type="text" placeholder="输入关键词快速切换主题..." />
      </div>
      <div id="task-ctx-list" class="task-ctx-list"></div>
      <div class="task-ctx-footer">
        <button type="button" class="task-ctx-foot-btn" id="task-ctx-new-btn">＋ 新建主题</button>
        <div style="display:flex;gap:5px;">
          <button type="button" class="task-ctx-foot-btn" id="task-ctx-archive-btn">📦 归档当前</button>
          <button type="button" class="task-ctx-foot-btn" id="task-ctx-manage-archived-btn">🕘 已归档</button>
          <button type="button" class="task-ctx-foot-btn danger" id="task-ctx-delete-btn" title="删除当前主题及其全部对话与草稿">🗑 删除当前</button>
        </div>
      </div>
    </div>

    <div id="project-links-popover" class="dropdown-menu hidden"></div>
    <div id="outline-jobs-popover" class="outline-jobs-popover hidden"></div>

    <div id="more-menu" class="dropdown-menu hidden">
      <button class="dd-item" data-cmd="openTaskWindowPicker">🪟 在独立窗口打开主题... (⌘⇧N)</button>
      <button class="dd-item" data-cmd="toggleTaskArchive" id="dd-archive-task">📦 归档 / 还原当前主题</button>
      <button class="dd-item" data-cmd="exportMarkdown">📄 导出当前主题 Markdown</button>
      <button class="dd-item" data-cmd="manageArchivedTasks">🕘 查看 / 还原已归档主题</button>
      <div class="dd-sep"></div>
      <button class="dd-item" data-cmd="exportBackup">☁️ 导出完整备份包...</button>
      <button class="dd-item" data-cmd="restoreBackup">🕘 从备份文件 / 本机快照恢复...</button>
      <div class="dd-sep"></div>
      <button class="dd-item" id="dd-open-settings">⚙️ 软件设置...</button>
      <button class="dd-item danger" data-cmd="deleteTask">🗑 删除当前主题</button>
    </div>

    <div id="workbench" class="workbench is-wide-sessions">
      <aside id="sidebar-pane" class="sidebar-pane">
        <iframe id="frame-sidebar" class="view-frame" src="acp://app/view/sidebar"></iframe>
      </aside>
      <div id="split-resizer" class="split-resizer" title="拖拽调整左栏宽度"></div>
      <div id="inspect-overlay-backdrop" class="inspect-overlay-backdrop hidden" aria-hidden="true"></div>
      <main class="main-pane">
        <div class="inspect-mini-bar hidden" id="inspect-mini-bar">
          <span class="inspect-mini-title" id="inspect-mini-title"></span>
          <div class="inspect-mini-actions">
            <button type="button" id="btn-inspect-back" class="inspect-mini-btn hidden" title="返回刚才的对话总览或单轮详情"><span>← 返回</span></button>
            <button type="button" id="btn-inspect-open-overview" class="inspect-mini-btn hidden" title="返回这场对话的「对话总览」（看摘要与完整聊天记录）"><span>← 返回总览</span></button>
            <button type="button" id="btn-close-inspector" class="inspect-mini-btn is-close" title="收起右侧详情，回到居中列表 (Esc)"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg><span>收起</span></button>
          </div>
        </div>
        <div class="drafts-empty-stage hidden" id="drafts-empty-stage">
          <div class="drafts-empty-title">草稿箱是空的</div>
          <div class="drafts-empty-desc">把想发给 AI 的话先写在这里，配合写作助手打磨后再复制。</div>
          <button type="button" id="btn-drafts-empty-create" class="btn-primary">＋ 新建草稿</button>
        </div>
        <div class="tab-panels" id="tab-panels"></div>
      </main>
    </div>
  </div>

  <!-- InputBox Modal -->
  <div id="modal-input" class="modal-backdrop hidden">
    <div class="modal-card">
      <div id="input-title" class="modal-title"></div>
      <div id="input-prompt" class="modal-desc"></div>
      <input id="input-field" class="modal-input" type="text" />
      <div class="modal-actions">
        <button id="input-cancel" class="btn-secondary">取消</button>
        <button id="input-ok" class="btn-primary">确定</button>
      </div>
    </div>
  </div>

  <!-- QuickPick Modal -->
  <div id="modal-quickpick" class="modal-backdrop hidden">
    <div class="modal-card">
      <div id="qp-title" class="modal-title"></div>
      <input id="qp-filter" class="modal-input" type="text" placeholder="输入关键词筛选..." />
      <div id="qp-list" class="qp-list"></div>
      <div class="modal-actions">
        <button id="qp-cancel" class="btn-secondary">取消</button>
      </div>
    </div>
  </div>

  <!-- Quick Search Overlay -->
  <div id="modal-quick-search" class="modal-backdrop qs-backdrop hidden">
    <div class="qs-panel" role="dialog" aria-modal="true" aria-label="搜索对话、草稿与备注">
      <div class="qs-search-row">
        <svg class="qs-search-ico" width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.8 10.8L14 14"/></svg>
        <input id="qs-search-input" class="qs-search-input" type="text" placeholder="搜索对话内容、草稿或备注…" autocomplete="off" spellcheck="false" />
        <button type="button" id="qs-clear-btn" class="qs-clear-btn hidden" title="清空搜索">×</button>
        <div class="qs-scope-switch" role="group" aria-label="搜索范围">
          <button type="button" class="qs-scope-btn is-active" data-qs-scope="task" aria-pressed="true" title="只在当前主题中搜索">当前主题</button>
          <button type="button" class="qs-scope-btn" data-qs-scope="all" aria-pressed="false" title="搜索所有主题">全部主题</button>
        </div>
        <span class="qs-esc-hint">Esc</span>
      </div>
      <div class="qs-body">
        <div id="qs-list" class="qs-list"></div>
        <div id="qs-preview" class="qs-preview"></div>
      </div>
      <div class="qs-foot-hint">↑↓ 切换预览 · Enter 打开详情 · Esc 返回</div>
    </div>
  </div>

  <!-- Confirm Modal -->
  <div id="modal-confirm" class="modal-backdrop hidden">
    <div class="modal-card">
      <div id="confirm-title" class="modal-title">确认操作</div>
      <div id="confirm-msg" class="modal-desc"></div>
      <div id="confirm-actions" class="modal-actions"></div>
    </div>
  </div>

  <!-- Sync Prompts From Log Modal -->
  <div id="modal-sync-prompts" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(620px,94vw);">
      <div class="agy-import-modal-head">
        <div id="sync-prompts-title" class="modal-title sync-prompts-title-ellipsis" style="margin:0;">⬇ 原对话对照补录与校准</div>
        <button type="button" id="sync-prompts-close" class="agy-import-close-btn" title="关闭 (Esc)">×</button>
      </div>
      <div id="sync-prompts-subtitle" class="setting-hint" style="margin-top:4px;"></div>
      <label id="sync-reorder-banner" class="sync-reorder-banner hidden">
        <input type="checkbox" id="sync-reorder-cb" />
        <span id="sync-reorder-label">按原对话真实先后顺序重排已有条目</span>
      </label>
      <div id="sync-prompts-toolbar" class="sync-prompts-toolbar">
        <span id="sync-upper-title" class="sync-unmatched-title">原对话记录</span>
        <div class="sync-prompts-quick">
          <button type="button" id="sync-pick-all-btn" class="agy-import-link-btn">全选漏录</button>
          <button type="button" id="sync-pick-default-btn" class="agy-import-link-btn">仅选较长指令</button>
          <button type="button" id="sync-pick-none-btn" class="agy-import-link-btn">全不选漏录</button>
        </div>
      </div>
      <div id="sync-prompts-list" class="sync-prompts-list"></div>
      <div id="sync-unmatched-section" class="sync-unmatched-section hidden">
        <div class="sync-unmatched-head">
          <span id="sync-unmatched-title" class="sync-unmatched-title"></span>
          <div class="sync-unmatched-actions">
            <button type="button" id="sync-unmatched-toggle-all" class="agy-import-link-btn">全选删除</button>
            <button type="button" id="sync-unmatched-clear-btn" class="agy-import-link-btn">全不删</button>
          </div>
        </div>
        <div class="sync-unmatched-hint">通常是改发到了新对话，或在原工具里撤回改发；默认保留，勾选后随本次校准一并删除。</div>
        <div id="sync-unmatched-list" class="sync-prompts-list sync-unmatched-list"></div>
      </div>
      <details id="sync-existing-details" class="sync-existing-details hidden">
        <summary id="sync-existing-summary">已存在（已自动跳过）</summary>
        <div id="sync-existing-list" class="sync-prompts-list" style="max-height:150px;margin-top:6px;"></div>
      </details>
      <div class="modal-actions sync-prompts-footer" style="margin-top:12px;">
        <span id="sync-prompts-counter" class="setting-hint" style="margin:0;"></span>
        <div class="sync-prompts-footer-btns">
          <button type="button" id="sync-prompts-cancel" class="btn-secondary">取消</button>
          <button type="button" id="sync-prompts-ok" class="btn-primary">✓ 补录选中</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Import Local Antigravity Sessions Modal -->
  <div id="modal-agy-import" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(620px,94vw);">
      <div class="agy-import-modal-head">
        <div id="agy-import-title" class="modal-title" style="margin:0;">导入 Antigravity Session</div>
        <button type="button" id="agy-import-close" class="agy-import-close-btn" title="关闭 (Esc)">×</button>
      </div>
      <div id="agy-import-search-wrap" class="agy-import-search-wrap">
        <input id="agy-import-search" class="modal-input" type="text" placeholder="🔍 搜索名称、项目名或编号..." autocomplete="off" />
        <button type="button" id="agy-import-search-clear" class="agy-import-search-clear hidden" title="清空搜索">×</button>
      </div>
      <div id="agy-import-toolbar" class="agy-import-toolbar">
        <div class="agy-import-filters">
          <span id="agy-import-scope" class="agy-import-scope hidden">
            <span id="agy-import-scope-text" class="agy-import-scope-text"></span>
            <button type="button" id="agy-import-scope-switch" class="agy-import-link-muted">切换项目</button>
          </span>
          <label class="agy-import-filter-lbl" title="默认仅显示活跃记录，勾选后同时列出已归档记录">
            <input type="checkbox" id="agy-import-archived-cb" />
            <span>包含已归档</span>
          </label>
        </div>
        <div class="agy-import-quick">
          <span id="agy-import-counter" class="setting-hint" style="margin:0;"></span>
          <button type="button" id="agy-import-select-all" class="agy-import-link-btn">全选</button>
          <button type="button" id="agy-import-clear-sel" class="agy-import-link-btn">取消已选</button>
        </div>
      </div>
      <div id="agy-import-list" class="agy-import-list"></div>
      <div class="modal-actions" style="margin-top:12px;">
        <button type="button" id="agy-import-manual-btn" class="agy-import-link-muted" style="margin-right:auto;" title="其他工具或暂未扫描到的对话，可手动新建一条空白记录并关联">＋ 手动新建空白对话</button>
        <button type="button" id="agy-import-cancel" class="btn-secondary">取消</button>
        <button type="button" id="agy-import-ok" class="btn-primary" disabled>✓ 导入选中</button>
      </div>
    </div>
  </div>

  <!-- Antigravity Project Picker Modal -->
  <div id="modal-agy-project" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(560px,94vw);">
      <div class="agy-import-modal-head">
        <div id="agy-project-title" class="modal-title" style="margin:0;">选择 Antigravity 项目</div>
        <button type="button" id="agy-project-close" class="agy-import-close-btn" title="关闭 (Esc)">×</button>
      </div>
      <div class="agy-import-search-wrap">
        <input id="agy-project-search" class="modal-input" type="text" placeholder="🔍 搜索项目名称、文件夹或项目编号..." autocomplete="off" />
        <button type="button" id="agy-project-search-clear" class="agy-import-search-clear hidden" title="清空搜索">×</button>
      </div>
      <div class="agy-import-toolbar">
        <div id="agy-project-filters" class="agy-project-filters">
          <button type="button" class="agy-project-filter active" data-filter="all">全部</button>
          <button type="button" class="agy-project-filter" data-filter="local">有本地文件夹</button>
          <button type="button" class="agy-project-filter" data-filter="pure">无本地文件夹</button>
        </div>
        <span id="agy-project-counter" class="setting-hint" style="margin:0;"></span>
      </div>
      <div id="agy-project-list" class="agy-import-list agy-project-list"></div>
      <div class="modal-actions" style="margin-top:12px;">
        <button type="button" id="agy-project-cancel" class="btn-secondary">取消</button>
        <button type="button" id="agy-project-none" class="btn-secondary hidden">解除绑定</button>
        <button type="button" id="agy-project-ok" class="btn-primary" disabled>✓ 保存绑定</button>
      </div>
    </div>
  </div>

  <!-- AI Session Outline Preview Modal -->
  <div id="modal-session-outline" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(620px,94vw);">
      <div id="outline-modal-title" class="modal-title" style="margin-bottom:2px;">✨ Session 整理预览</div>
      <div id="outline-modal-subtitle" class="setting-hint" style="margin-top:0;"></div>
      <div id="outline-context-brief" class="outline-context-brief hidden"></div>
      <div id="outline-preview-tree" class="outline-preview-box"></div>
      <div class="outline-opts-bar">
        <label id="outline-opt-dialog-title-wrap" class="hidden"><input type="checkbox" id="outline-opt-dialog-title" checked /> <span id="outline-opt-dialog-title-label">补全对话标题：</span><span id="outline-opt-dialog-title-preview" class="outline-dialog-title-preview"></span></label>
        <label><input type="checkbox" id="outline-opt-sections" checked /> <span id="outline-opt-sections-label">应用分段</span></label>
        <label><input type="checkbox" id="outline-opt-indent" checked /> <span id="outline-opt-indent-label">应用层级缩进</span></label>
        <label><input type="checkbox" id="outline-opt-titles" checked /> 优化各条目录短标题（不改原指令正文）</label>
      </div>
      <label id="outline-opt-next-wrap" class="outline-next-wrap hidden">
        <input type="checkbox" id="outline-opt-next-ready" checked />
        <span id="outline-opt-next-label">应用后自动打开下一条待预览</span>
      </label>
      <div class="modal-actions" style="margin-top:10px;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" id="outline-copy-prompt-btn" class="btn-ghost">⎘ 复制 AI 整理提示词</button>
          <button type="button" id="outline-rerun-btn" class="btn-ghost">↻ 重新分析</button>
          <button type="button" id="outline-discard-btn" class="btn-ghost danger" title="只放弃这次 Session 整理建议，不会删除原本的对话">✕ 放弃此建议</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button type="button" id="outline-modal-cancel" class="btn-secondary">稍后再看</button>
          <button type="button" id="outline-modal-apply-all" class="btn-secondary outline-modal-apply-all hidden">一键应用全部</button>
          <button type="button" id="outline-modal-ok" class="btn-primary">✓ 应用到左栏</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Manual Paste External AI Reply Modal -->
  <div id="modal-paste-ai-reply" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(580px,94vw);">
      <div id="paste-ai-title" class="modal-title" style="margin-bottom:2px;">📥 粘贴外部 AI 回复并解析</div>
      <div id="paste-ai-hint" class="setting-hint" style="margin-top:0;"></div>
      <textarea id="paste-ai-textarea" class="modal-input" rows="9" style="margin-top:8px;resize:vertical;font-family:var(--mono, monospace);font-size:12px;line-height:1.45;" placeholder="按 Cmd/Ctrl+V 粘贴外部 AI 的完整回复内容..."></textarea>
      <div class="modal-actions" style="margin-top:10px;">
        <button type="button" id="paste-ai-cancel" class="btn-secondary">取消</button>
        <button type="button" id="paste-ai-ok" class="btn-primary">✓ 解析并展示结果</button>
      </div>
    </div>
  </div>

  <!-- Draft Box Limit Decision Modal -->
  <div id="modal-todo-limit" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(610px,94vw);">
      <div id="todo-limit-title" class="modal-title" style="margin-bottom:2px;">⏳ 草稿箱已有 3 条草稿 · 请先清理</div>
      <div id="todo-limit-subtitle" class="setting-hint" style="margin-top:2px;line-height:1.5;"></div>
      <div id="todo-limit-list" class="todo-limit-list"></div>
      <div class="modal-actions" style="margin-top:12px;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <button type="button" id="todo-limit-settings-btn" class="btn-secondary" style="font-size:11.5px;">⚙ 在软件设置中调整上限</button>
        <button type="button" id="todo-limit-cancel-btn" class="btn-secondary">先去草稿箱处理</button>
      </div>
    </div>
  </div>

  <!-- Batch Sync Prompts Confirmation Modal -->
  <div id="modal-batch-sync-prompts" class="modal-backdrop hidden">
    <div class="modal-card" style="width:min(640px,94vw);">
      <div class="agy-import-modal-head">
        <div id="batch-sync-title" class="modal-title" style="margin:0;">⬇ 批量补录确认清单</div>
        <button type="button" id="batch-sync-close" class="agy-import-close-btn" title="关闭 (Esc)">×</button>
      </div>
      <div id="batch-sync-subtitle" class="setting-hint" style="margin:0 0 8px 0;"></div>
      <div class="agy-import-toolbar" style="margin-top:0;">
        <div class="agy-import-quick">
          <button type="button" id="batch-sync-pick-all" class="agy-import-link-btn">全选</button>
          <button type="button" id="batch-sync-pick-none" class="agy-import-link-btn">全不选</button>
        </div>
        <span id="batch-sync-counter" class="setting-hint" style="margin:0;font-variant-numeric:tabular-nums;"></span>
      </div>
      <div id="batch-sync-list" class="agy-import-list"></div>
      <div class="modal-actions" style="margin-top:12px;">
        <button type="button" id="batch-sync-cancel" class="btn-secondary">取消</button>
        <button type="button" id="batch-sync-ok" class="btn-primary" disabled>✓ 一键补录</button>
      </div>
    </div>
  </div>

  <!-- Settings Modal -->
  <div id="modal-settings" class="modal-backdrop hidden">
    <div class="modal-card">
      <div class="modal-title">⚙️ 软件设置</div>
      <div class="setting-row">
        <div class="setting-label">数据保存位置</div>
        <div class="setting-hint">所有主题、对话和草稿都保存在下面这个文件夹里，默认保存在用户主目录的软件数据文件夹内，可随时修改或恢复默认。</div>
        <div class="setting-storage-block">
          <input id="set-storage-path" class="modal-input" type="text" readonly />
          <div class="setting-storage-actions">
            <button id="set-pick-storage" class="btn-secondary">修改路径</button>
            <button id="set-reset-storage" class="btn-secondary">恢复默认</button>
            <button id="set-reveal-storage" class="btn-secondary">打开文件夹</button>
          </div>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-label">界面外观</div>
        <div class="theme-pills" id="set-theme-pills">
          <button class="theme-pill" data-theme-choice="system">跟随系统</button>
          <button class="theme-pill" data-theme-choice="dark">🌙 深色</button>
          <button class="theme-pill" data-theme-choice="light">☀️ 浅色</button>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-label">草稿箱上限（默认 3 条）</div>
        <div class="setting-hint">草稿箱里同时保留的草稿不超过这个数量，提醒你及时清理或归档；也可以关闭提醒，不限制草稿数量。</div>
        <div class="setting-inline" style="margin-top:6px;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
            <input id="set-todo-limit-enabled" type="checkbox" checked /> 启用草稿箱上限提醒
          </label>
          <span style="font-size:12px;color:var(--muted);margin-left:8px;">最多保留</span>
          <input id="set-todo-limit-value" class="modal-input" type="number" min="1" max="20" value="3" style="width:72px;flex:0 0 auto;text-align:center;" />
          <span style="font-size:12px;color:var(--muted);">条草稿</span>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-label">快捷键参考</div>
        <div class="setting-hint">Cmd+N 新建主题 · Cmd+K 切换主题 · Cmd+F 搜索对话、草稿和备注 · Cmd+B 显示 / 隐藏左侧栏 · Cmd+[ / Cmd+] 后退 / 前进 · Cmd+, 打开软件设置</div>
      </div>
      <div class="modal-actions">
        <button id="set-close" class="btn-primary">完成</button>
      </div>
    </div>
  </div>

  <!-- Energy Stats Modal -->
  <div id="modal-energy" class="modal-backdrop energy-modal-backdrop hidden">
    <div class="energy-modal-card" role="dialog" aria-modal="true" aria-label="精力统计">
      <div id="energy-modal-root" class="energy-modal-root"></div>
    </div>
  </div>
  <div id="energy-settings-overlay" class="energy-settings-overlay hidden"></div>
  <div id="energy-tag-pop" class="energy-pop hidden" role="menu"></div>
  <div id="energy-menu-pop" class="energy-pop hidden" role="menu"></div>

  <div id="image-lightbox" class="lightbox-backdrop hidden" tabindex="-1" role="dialog" aria-modal="true" aria-label="附件预览">
    <div class="lightbox-topbar">
      <div class="lightbox-meta">
        <span id="lb-title" class="lightbox-title"></span>
        <span id="lb-counter" class="lightbox-counter hidden"></span>
        <span id="lb-doc-meta" class="lightbox-doc-meta hidden"></span>
      </div>
      <div class="lightbox-actions">
        <div id="lb-img-controls" class="lb-action-group">
          <button type="button" id="lb-zoom-out" class="lb-btn" title="缩小 (-)">－</button>
          <span id="lb-zoom-val" class="lb-zoom-val">适应</span>
          <button type="button" id="lb-zoom-in" class="lb-btn" title="放大 (+)">＋</button>
          <button type="button" id="lb-zoom-reset" class="lb-btn" title="重置适应窗口 (0)">1:1 / 适应</button>
          <span class="lb-sep" aria-hidden="true"></span>
        </div>
        <div id="lb-doc-controls" class="lb-action-group hidden">
          <div id="lb-md-switch" class="lb-segmented hidden" role="tablist" aria-label="文档预览模式">
            <button type="button" id="lb-mode-rendered" class="lb-seg-btn is-active" data-doc-mode="rendered" role="tab" aria-selected="true" title="按排版阅读 Markdown">阅读</button>
            <button type="button" id="lb-mode-raw" class="lb-seg-btn" data-doc-mode="raw" role="tab" aria-selected="false" title="查看文档原始文本">原文</button>
          </div>
          <span id="lb-md-sep" class="lb-sep hidden" aria-hidden="true"></span>
          <button type="button" id="lb-copy-content" class="lb-btn" title="复制当前文档全文">复制全文</button>
        </div>
        <button type="button" id="lb-copy-path" class="lb-btn" title="复制终端可用路径">复制路径</button>
        <button type="button" id="lb-open-external" class="lb-btn" title="在系统默认应用中打开">系统打开</button>
        <span class="lb-sep" aria-hidden="true"></span>
        <button type="button" id="lb-close" class="lb-btn close-btn" title="关闭预览 (Esc)">✕ 关闭</button>
      </div>
    </div>
    <div id="lb-stage" class="lightbox-stage">
      <button type="button" id="lb-prev" class="lightbox-nav prev hidden" title="上一个 (←)">‹</button>
      <img id="lb-img" class="lightbox-img" alt="" />
      <div id="lb-doc-sheet" class="lightbox-doc-sheet hidden" role="document">
        <div id="lb-doc-banner" class="lb-doc-banner hidden"></div>
        <div id="lb-doc-scroll" class="lb-doc-scroll">
          <div id="lb-doc-loading" class="lb-doc-state hidden">正在读取文档…</div>
          <div id="lb-doc-empty" class="lb-doc-state hidden">文件内容为空</div>
          <article id="lb-doc-md" class="lb-doc-md hidden"></article>
          <pre id="lb-doc-plain" class="lb-doc-plain hidden"></pre>
        </div>
      </div>
      <div id="lb-error" class="lightbox-error hidden">
        <div id="lb-error-text">当前文件无法直接在软件内预览</div>
        <button type="button" id="lb-error-open-ext" class="lb-btn">系统打开</button>
      </div>
      <button type="button" id="lb-next" class="lightbox-nav next hidden" title="下一个 (→)">›</button>
    </div>
  </div>

  <div id="alert-stack" class="alert-stack"></div>

  <script nonce="${nonce}">
    const api = window.plannerShell;
    const SHELL_WIN_ID = new URLSearchParams(window.location.search).get('winId') || '';
    let openWindowTaskIds = new Set();
    let currentThemeMode = '${options.initialThemeMode}';
    let currentEffectiveTheme = '${options.initialTheme}';

    const sidebarFrame = document.getElementById('frame-sidebar');
    const paneHeadersRowEl = document.getElementById('pane-headers-row');
    const tabPanelsEl = document.getElementById('tab-panels');
    const loadedFrames = new Set();
    const pendingByView = { sidebar: [] };
    const lastSelectionMsgByTab = new Map();
    let latestMarkdownText = '';
    let latestMarkdownTaskTitle = '';
    let latestSyncedState = null;
    let currentWorkspaceTaskId = '';
    let pendingOpenTabAfterSwitch = null;
    const workspaceSnapshotsByTask = Object.create(null);
    let restoredNodeGuard = { taskId: '', nodeId: '', expiresAt: 0 };

    function getActiveTaskFromState(st) {
      if (!st || !Array.isArray(st.tasks) || st.tasks.length === 0) return null;
      if (st.activeTaskId) {
        const direct = st.tasks.find(t => t.id === st.activeTaskId);
        if (direct) return direct;
      }
      return st.tasks.find(t => !t.archived) || st.tasks[0] || null;
    }

    function pickPreferredDefaultNodeIdShell(task) {
      const nodes = Array.isArray(task && task.nodes) ? task.nodes : [];
      if (nodes.length === 0) return '';
      const dialogs = Array.isArray(task && task.dialogs) ? task.dialogs : [];
      const archivedIds = new Set(dialogs.filter(d => d && d.archived).map(d => d.id));
      const isTopicDlg = (d) => Boolean(
        d && (d.kind === 'topic' || (!d.isNew && !String(d.sessionId || '').trim() && /^(?:待办池|待办主题(?:\s+\d+)?|草稿箱(?:\s+\d+)?)$/i.test(String(d.title || '').trim())))
      );
      const topicIds = new Set(dialogs.filter(d => d && !d.archived && isTopicDlg(d)).map(d => d.id));
      const liveNodes = nodes.filter(n => n && (!n.dialogId || !archivedIds.has(n.dialogId)));
      const pool = liveNodes.length > 0 ? liveNodes : nodes;
      const pickLatest = (list) => {
        if (!list.length) return '';
        let best = list[list.length - 1];
        let bestTs = Number((best && (best.updatedAt || best.createdAt)) || 0);
        for (let i = list.length - 2; i >= 0; i--) {
          const cand = list[i];
          const ts = Number((cand && (cand.updatedAt || cand.createdAt)) || 0);
          if (ts > bestTs) {
            best = cand;
            bestTs = ts;
          }
        }
        return (best && best.id) || '';
      };
      const isDraft = (n) => !n.status || n.status === 'draft';
      const isUndone = (n) => n.status !== 'done';
      const inTopic = (n) => Boolean(n.dialogId && topicIds.has(n.dialogId));
      return (
        pickLatest(pool.filter(n => inTopic(n) && isDraft(n))) ||
        pickLatest(pool.filter(n => inTopic(n) && isUndone(n))) ||
        pickLatest(pool.filter(n => isDraft(n))) ||
        pickLatest(pool.filter(n => isUndone(n))) ||
        (pool[0] && pool[0].id) ||
        (nodes[0] && nodes[0].id) ||
        ''
      );
    }

    function getInheritedParentTaskFromState(task, allTasks) {
      if (!task || !task.parentTaskId || !Array.isArray(allTasks)) return null;
      const direct = allTasks.find(t => t && t.id === task.parentTaskId && t.id !== task.id);
      if (!direct) return null;
      if (direct.parentTaskId) {
        const root = allTasks.find(t => t && t.id === direct.parentTaskId && t.id !== task.id && !t.parentTaskId);
        if (root) return root;
      }
      return direct;
    }

    // 与 store.ts splitTaskProjectLinksByRole 保持同口径：AI 库唯一且排在最前
    function splitProjectLinksByRoleShell(links, fallbackPath) {
      const list = (Array.isArray(links) ? links : [])
        .map(l => ({
          id: String((l && l.id) || ''),
          title: String((l && l.title) || '').trim(),
          path: String((l && l.path) || '').trim(),
          role: l && (l.role === 'ai' || l.role === 'related') ? l.role : ''
        }))
        .filter(l => l.path);
      const explicitAiIdx = list.findIndex(l => l.role === 'ai');
      if (explicitAiIdx >= 0) {
        return { aiLink: list[explicitAiIdx], relatedLinks: list.filter((_, idx) => idx !== explicitAiIdx) };
      }
      if (list.some(l => l.role === 'related')) return { aiLink: null, relatedLinks: list };
      const named = list.find(l => /ai\s*库/i.test(l.title));
      const fallback = String(fallbackPath || '').trim() ? { id: '', title: '', path: String(fallbackPath || '').trim() } : null;
      const aiLink = named || list[0] || fallback;
      return { aiLink, relatedLinks: aiLink ? list.filter(l => l !== aiLink) : list };
    }

    function getTaskProjectLinksFromTask(task, allTasks) {
      const collect = (t) => {
        if (!t) return [];
        const split = splitProjectLinksByRoleShell(t.projectLinks, t.projectPath);
        const out = [];
        if (split.aiLink) out.push({ title: split.aiLink.title, path: split.aiLink.path, role: 'ai' });
        split.relatedLinks.forEach(l => out.push({ title: l.title, path: l.path, role: 'related' }));
        return out;
      };
      const own = collect(task);
      if (own.length > 0) return own;
      const list = Array.isArray(allTasks)
        ? allTasks
        : (Array.isArray(latestSyncedState && latestSyncedState.tasks) ? latestSyncedState.tasks : []);
      const parent = getInheritedParentTaskFromState(task, list);
      return parent ? collect(parent) : [];
    }

    const MAX_PANES = 1;
    let tabSeq = 1;
    let paneSeq = 1;
    let activePaneId = 'pane_1';
    let activeTabId = 'detail';
    let maximizedPaneId = null;
    let activePaneResizer = null;
    const targetFollowTabByKind = {
      detail: 'detail',
      taskDetail: '',
      dialog: '',
      logReader: '',
      markdown: ''
    };

    const TYPE_META = {
      detail: {
        label: '草稿详情',
        badgeTitle: '草稿详情页（核心编辑对象）',
        svg: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="10" height="12" rx="1.6"/><path d="M5.5 6h5M5.5 8.8h5M5.5 11.5h3"/></svg>'
      },
      taskDetail: {
        label: '主题设置',
        badgeTitle: '当前主题设置页（基本信息、文件夹与写作助手）',
        svg: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.4A1.2 1.2 0 0 1 3.2 3.2h2.8l1.2 1.4h5.6A1.2 1.2 0 0 1 14 5.8v6a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 11.8V4.4z"/><circle cx="10.2" cy="8.9" r="1.4"/></svg>'
      },
      dialog: {
        label: 'Session 配置',
        badgeTitle: 'Session 对话框详情页（特殊配置项）',
        svg: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3.5h8a1.5 1.5 0 0 1 1.5 1.5v3.8a1.5 1.5 0 0 1-1.5 1.5H6l-2.3 1.9V10.3H2.5A1.5 1.5 0 0 1 1 8.8V5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M12 6.5h1.5A1.5 1.5 0 0 1 15 8v3.3a1.5 1.5 0 0 1-1.5 1.5H12.5v1.6L10.4 12.8H8"/></svg>'
      },
      logReader: {
        label: '实录阅读器',
        badgeTitle: '对话实录阅读器',
        svg: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3.5h4.5a1.5 1.5 0 0 1 1.5 1.5v8.2c0-.7-.7-1.2-1.5-1.2H2.5V3.5z"/><path d="M13.5 3.5H9a1.5 1.5 0 0 0-1.5 1.5v8.2c0-.7.7-1.2 1.5-1.2h4.5V3.5z"/></svg>'
      },
      markdown: {
        label: 'Markdown 导出',
        badgeTitle: 'Markdown 导出视图',
        svg: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5h5.5L13 6v7.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z"/><path d="M9.5 2.5V6H13"/></svg>'
      },
      newTab: {
        label: '新标签页',
        badgeTitle: '新建标签页',
        svg: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg>'
      }
    };

    const DEFAULT_TITLES = {
      detail: 'AI 协作详情',
      taskDetail: '本主题',
      dialog: 'Session 对话总览',
      logReader: '对话实录阅读器',
      markdown: 'Markdown 导出',
      newTab: '新标签页'
    };

    const VIEW_ROUTE_MAP = {
      detail: 'acp://app/view/detail',
      taskDetail: 'acp://app/view/task-detail',
      dialog: 'acp://app/view/dialog',
      logReader: 'acp://app/view/log-reader'
    };

    // Pane groups: each pane has independent tabs, activeTabId, and flex weight (up to MAX_PANES = 3)
    const panes = [{ id: 'pane_1', weight: 1, tabs: [], activeTabId: '' }];
    const workbenchEl = document.getElementById('workbench');
    const inspectMiniBarEl = document.getElementById('inspect-mini-bar');
    const inspectMiniTitleEl = document.getElementById('inspect-mini-title');
    const inspectOverlayBackdropEl = document.getElementById('inspect-overlay-backdrop');
    const btnPinInspectorEl = document.getElementById('btn-pin-inspector');
    const draftsEmptyStageEl = document.getElementById('drafts-empty-stage');
    const btnModeSessionsEl = document.getElementById('btn-mode-sessions');
    const btnModeDraftsEl = document.getElementById('btn-mode-drafts');
    const btnModeTaskDetailEl = document.getElementById('btn-topbar-task-detail');
    const topbarDraftCountEl = document.getElementById('topbar-draft-count');
    const railSessionsCountEl = document.getElementById('rail-sessions-count');
    const btnToggleSidebarEl = document.getElementById('btn-toggle-sidebar');

    let workspaceMode = 'sessions'; // 'sessions' | 'drafts' | 'taskDetail'
    let sessionInspectorOpen = false;
    let explicitMultiTabActive = false;
    let inspectPinnedByUser = false;
    let lastAppliedSessionsInspect = false;
    const taskDetailAlertTaskIds = new Set();

    function syncTaskDetailAlertDot() {
      if (!btnModeTaskDetailEl) return;
      const hasAlert = Boolean(currentWorkspaceTaskId && taskDetailAlertTaskIds.has(currentWorkspaceTaskId));
      btnModeTaskDetailEl.classList.toggle('has-alert-dot', hasAlert);
      btnModeTaskDetailEl.setAttribute('data-has-alert', hasAlert ? '1' : '0');
      btnModeTaskDetailEl.title = hasAlert
        ? '当前主题设置（有活动模块的文件路径失效）'
        : '当前主题设置（基本信息、文件夹与写作助手）';
    }

    function resolveDialogKindShell(dlg) {
      if (!dlg) return 'dialog';
      if (dlg.kind === 'topic') return 'topic';
      if (dlg.kind === 'dialog' || dlg.kind === 'clean') return 'dialog';
      if (dlg.isDefaultInbox || dlg.id === 'dlg_default_inbox' || dlg.id === 'dlg_inbox') return 'topic';
      if (!dlg.isNew && !String(dlg.sessionId || '').trim() && /^(?:待办池|待办主题(?:\s+\d+)?|草稿箱(?:\s+\d+)?)$/i.test(String(dlg.title || '').trim())) {
        return 'topic';
      }
      return 'dialog';
    }

    function getDraftNodesInTaskShell(task) {
      if (!task || !Array.isArray(task.nodes)) return [];
      const topicIds = new Set(
        (Array.isArray(task.dialogs) ? task.dialogs : [])
          .filter(d => d && !d.archived && resolveDialogKindShell(d) === 'topic')
          .map(d => d.id)
      );
      if (topicIds.size === 0) return [];
      return task.nodes.filter(n => n && n.dialogId && topicIds.has(n.dialogId));
    }

    function isNodeInTopicGroupShell(task, nodeId) {
      if (!task || !nodeId) return false;
      const node = (Array.isArray(task.nodes) ? task.nodes : []).find(n => n && n.id === nodeId);
      if (!node) return false;
      const dlg = (Array.isArray(task.dialogs) ? task.dialogs : []).find(d => d && d.id === node.dialogId);
      return Boolean(dlg && resolveDialogKindShell(dlg) === 'topic');
    }

    function pickPreferredDraftNodeIdShell(task) {
      const draftNodes = getDraftNodesInTaskShell(task);
      if (draftNodes.length === 0) return '';
      const activeDraft = draftNodes.find(n => n.status !== 'done');
      return (activeDraft || draftNodes[0]).id;
    }

    function shouldShowFullTabBar() {
      return false;
    }

    function isInspectPinnedSplitNow() {
      return false;
    }

    function syncSidebarWorkbenchMode(endEditing = false) {
      if (!loadedFrames.has('sidebar') || !sidebarFrame || !sidebarFrame.contentWindow) return;
      try {
        sidebarFrame.contentWindow.postMessage({
          type: 'workbenchModeSync',
          mode: workspaceMode === 'drafts' ? 'drafts' : 'sessions',
          wide: workspaceMode === 'sessions' && !sessionInspectorOpen,
          pinned: isInspectPinnedSplitNow(),
          endEditing: Boolean(endEditing)
        }, '*');
      } catch {}
    }

    function applyWorkbenchModeLayout(endEditing = false) {
      const isWideSessions = workspaceMode === 'sessions' && !sessionInspectorOpen;
      const isSessionsInspect = workspaceMode === 'sessions' && sessionInspectorOpen;
      if (isSessionsInspect && !lastAppliedSessionsInspect) inspectPinnedByUser = false;
      if (!isSessionsInspect) inspectPinnedByUser = false;
      lastAppliedSessionsInspect = isSessionsInspect;
      const fullTabBar = shouldShowFullTabBar();
      if (!fullTabBar && getAllTabs().length <= 1) {
        explicitMultiTabActive = false;
      }
      const isInspectPinned = false;
      const isFullMain = workspaceMode === 'taskDetail' && panes.length === 1 && !fullTabBar;
      const isDrafts = workspaceMode === 'drafts';
      const activeTask = getActiveTaskFromState(latestSyncedState);
      const draftNodes = getDraftNodesInTaskShell(activeTask);
      const curTab = getTabById(activeTabId);
      const isReaderView = Boolean(curTab && (curTab.kind === 'logReader' || curTab.kind === 'markdown'));
      const showDraftsEmpty = isDrafts && draftNodes.length === 0 && !fullTabBar && !isReaderView;

      if (workbenchEl) {
        workbenchEl.classList.toggle('is-wide-sessions', isWideSessions);
        workbenchEl.classList.toggle('is-sessions-inspect', isSessionsInspect);
        workbenchEl.classList.toggle('is-inspect-pinned', isInspectPinned);
        workbenchEl.classList.toggle('is-full-main', isFullMain);
        workbenchEl.classList.toggle('is-drafts-mode', isDrafts);
      }
      if (inspectOverlayBackdropEl) {
        inspectOverlayBackdropEl.classList.toggle('hidden', !(isSessionsInspect && !isInspectPinned));
      }

      if (btnModeSessionsEl) {
        btnModeSessionsEl.classList.toggle('is-active', workspaceMode === 'sessions');
        btnModeSessionsEl.setAttribute('aria-selected', workspaceMode === 'sessions' ? 'true' : 'false');
      }
      if (btnModeDraftsEl) {
        btnModeDraftsEl.classList.toggle('is-active', workspaceMode === 'drafts');
        btnModeDraftsEl.setAttribute('aria-selected', workspaceMode === 'drafts' ? 'true' : 'false');
      }
      if (btnModeTaskDetailEl) {
        btnModeTaskDetailEl.classList.toggle('active', workspaceMode === 'taskDetail');
        btnModeTaskDetailEl.classList.toggle('is-active', workspaceMode === 'taskDetail');
        btnModeTaskDetailEl.setAttribute('aria-selected', workspaceMode === 'taskDetail' ? 'true' : 'false');
        syncTaskDetailAlertDot();
      }
      if (btnToggleSidebarEl) {
        btnToggleSidebarEl.classList.toggle('is-hidden-in-mode', isWideSessions || isSessionsInspect || isFullMain);
      }

      const showMiniBar = (workspaceMode === 'sessions' && sessionInspectorOpen && !fullTabBar) || isReaderView;
      if (inspectMiniBarEl) {
        inspectMiniBarEl.classList.toggle('hidden', !showMiniBar);
      }
      if (showMiniBar && inspectMiniTitleEl) {
        const overviewJumpBtn = document.getElementById('btn-inspect-open-overview');
        if (overviewJumpBtn) {
          const canJumpOverview = Boolean(curTab && curTab.kind === 'detail' && curTab.isSessionTurn && curTab.boundDialogId);
          overviewJumpBtn.classList.toggle('hidden', !canJumpOverview);
        }
        const backBtn = document.getElementById('btn-inspect-back');
        if (backBtn) {
          backBtn.classList.toggle('hidden', !isReaderView);
          backBtn.title = curTab && curTab.kind === 'markdown' ? '返回到刚才的对话总览或单轮详情' : '返回到刚才的对话总览或单轮详情';
        }
        if (curTab?.kind === 'dialog') {
          inspectMiniTitleEl.textContent = '对话总览';
        } else if (curTab?.kind === 'detail') {
          if (curTab.isSessionTurn && curTab.dialogLabel) {
            inspectMiniTitleEl.textContent = curTab.dialogLabel;
          } else {
            inspectMiniTitleEl.textContent = curTab.title ? ('单轮详情 · ' + curTab.title) : '单轮详情';
          }
        } else {
          inspectMiniTitleEl.textContent = (curTab && curTab.title) ? curTab.title : '详情';
        }
      }

      if (draftsEmptyStageEl) {
        draftsEmptyStageEl.classList.toggle('hidden', !showDraftsEmpty);
      }
      if (tabPanelsEl) {
        tabPanelsEl.classList.toggle('hidden', showDraftsEmpty);
      }

      syncSidebarWorkbenchMode(endEditing);
      syncAllTabVisibility();
    }

    function syncAllTabVisibility() {
      const visPanes = getVisiblePanes();
      const shownTabMap = new Map();
      visPanes.forEach((p, idx) => {
        if (p.activeTabId) shownTabMap.set(p.activeTabId, { pane: p, idx });
      });
      getAllTabs().forEach((tab) => {
        if (!tab || !tab.frame) return;
        let visible = Boolean(shownTabMap.get(tab.id));
        if (visible && tab.slot && tab.slot.classList.contains('hidden')) visible = false;
        if (visible && tabPanelsEl && tabPanelsEl.classList.contains('hidden')) visible = false;
        if (visible && workspaceMode === 'sessions' && !sessionInspectorOpen) visible = false;
        if (tab.lastSentVisible === visible) return;
        tab.lastSentVisible = visible;
        const msg = { type: 'tabVisibility', visible };
        if (loadedFrames.has(tab.id) && tab.frame.contentWindow) {
          try { tab.frame.contentWindow.postMessage(msg, '*'); } catch {}
        } else {
          pendingByView[tab.id] = pendingByView[tab.id] || [];
          pendingByView[tab.id].push(msg);
        }
      });
    }

    function closeSessionInspector() {
      if (workspaceMode !== 'sessions' || !sessionInspectorOpen) return;
      sessionInspectorOpen = false;
      explicitMultiTabActive = false;
      inspectPinnedByUser = false;
      lastAppliedSessionsInspect = false;
      if (panes.length > 1) {
        exitAllSplit(activeTabId);
      }
      if (sidebarPane.classList.contains('is-hidden')) {
        sidebarPane.classList.remove('is-hidden');
        splitResizer.classList.remove('is-hidden');
      }
      applyWorkbenchModeLayout();
      if (loadedFrames.has('sidebar') && sidebarFrame && sidebarFrame.contentWindow) {
        try {
          sidebarFrame.contentWindow.postMessage({ type: 'syncFocusFromRight', kind: '' }, '*');
        } catch {}
      }
    }

    function enterWorkspaceMode(nextMode, opts = {}) {
      hideAllShellPopovers();
      inspectPinnedByUser = false;
      if (nextMode === 'sessions') {
        const keepSplit = panes.length >= 2 && workspaceMode !== 'sessions' && !opts.forceWide;
        workspaceMode = 'sessions';
        sessionInspectorOpen = keepSplit || Boolean(opts.openInspector);
        if (!sessionInspectorOpen) {
          explicitMultiTabActive = false;
          if (panes.length > 1) exitAllSplit(activeTabId);
        }
        if (sidebarPane.classList.contains('is-hidden')) {
          sidebarPane.classList.remove('is-hidden');
          splitResizer.classList.remove('is-hidden');
        }
        applyWorkbenchModeLayout(true);
        if (!sessionInspectorOpen && loadedFrames.has('sidebar') && sidebarFrame && sidebarFrame.contentWindow) {
          try {
            sidebarFrame.contentWindow.postMessage({ type: 'syncFocusFromRight', kind: '' }, '*');
          } catch {}
        }
        return;
      }
      if (nextMode === 'drafts') {
        workspaceMode = 'drafts';
        sessionInspectorOpen = false;
        if (sidebarPane.classList.contains('is-hidden')) {
          sidebarPane.classList.remove('is-hidden');
          splitResizer.classList.remove('is-hidden');
        }
        if (panes.length >= 2 && !opts.nodeId) {
          applyWorkbenchModeLayout(true);
          return;
        }
        const task = getActiveTaskFromState(latestSyncedState);
        const targetDraftId = opts.nodeId || pickPreferredDraftNodeIdShell(task);
        if (task && targetDraftId) {
          openTargetTab('detail', { taskId: task.id, nodeId: targetDraftId, fromModeSwitch: true });
          api.sendViewMessage('sidebar', { type: 'selectNode', nodeId: targetDraftId, openEditor: false, sourceId: 'shell' });
        } else {
          // 空草稿箱：保持空态引导页，由用户主动点「＋ 新建草稿」起草，避免空态一闪而过或上下劈屏
          applyWorkbenchModeLayout(true);
        }
        return;
      }
      if (nextMode === 'taskDetail') {
        workspaceMode = 'taskDetail';
        sessionInspectorOpen = false;
        api.runCommand('editTaskInfo');
      }
    }

    function getAllTabs() {
      return panes.flatMap(p => p.tabs);
    }

    function escapeHtmlShell(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function getPaneById(paneId) {
      return panes.find(p => p.id === paneId) || null;
    }

    function findTabAndPane(tabId) {
      for (let pIdx = 0; pIdx < panes.length; pIdx++) {
        const pane = panes[pIdx];
        const tIdx = pane.tabs.findIndex(t => t.id === tabId);
        if (tIdx !== -1) {
          return { tab: pane.tabs[tIdx], pane, paneIdx: pIdx, tabIdx: tIdx };
        }
      }
      return null;
    }

    function getTabById(tabId) {
      return findTabAndPane(tabId)?.tab || null;
    }

    function findExistingTabByTarget(kind, target = {}) {
      if (!target) return null;
      const all = getAllTabs();
      if (kind === 'detail' && target.nodeId) {
        return all.find(t => t.kind === 'detail' && t.boundNodeId === target.nodeId) || null;
      }
      if (kind === 'taskDetail' && target.taskId) {
        return all.find(t => t.kind === 'taskDetail' && t.boundTaskId === target.taskId) || null;
      }
      if (kind === 'dialog' && target.dialogId) {
        return all.find(t => t.kind === 'dialog' && t.boundDialogId === target.dialogId) || null;
      }
      return null;
    }

    function findFirstUnopenedNodeInActiveTask() {
      const tasks = (latestSyncedState && Array.isArray(latestSyncedState.tasks))
        ? latestSyncedState.tasks.filter(t => !t.archived)
        : [];
      const activeTask = (latestSyncedState && latestSyncedState.activeTaskId)
        ? (tasks.find(t => t.id === latestSyncedState.activeTaskId) || tasks[0])
        : tasks[0];
      if (!activeTask || !Array.isArray(activeTask.nodes)) return null;
      const openNodeIds = new Set(
        getAllTabs()
          .filter(t => t.kind === 'detail' && t.boundNodeId)
          .map(t => t.boundNodeId)
      );
      const nextNode = activeTask.nodes.find(n => !openNodeIds.has(n.id));
      return nextNode ? { taskId: activeTask.id, nodeId: nextNode.id } : null;
    }

    function syncSidebarHighlightForTab(tab) {
      if (!loadedFrames.has('sidebar') || !sidebarFrame || !sidebarFrame.contentWindow) return;
      if (workspaceMode === 'drafts') {
        const activeTask = getActiveTaskFromState(latestSyncedState);
        const draftNodes = getDraftNodesInTaskShell(activeTask);
        if (draftNodes.length === 0) return;
        if (tab && tab.kind === 'detail' && tab.boundNodeId && !isNodeInTopicGroupShell(activeTask, tab.boundNodeId)) {
          return;
        }
        if (tab && tab.kind === 'dialog') return;
      }
      try {
        if (tab && tab.kind === 'detail' && tab.boundNodeId) {
          sidebarFrame.contentWindow.postMessage({
            type: 'syncFocusFromRight',
            kind: 'detail',
            nodeId: tab.boundNodeId,
            taskId: tab.boundTaskId || currentWorkspaceTaskId || ''
          }, '*');
        } else if (tab && tab.kind === 'dialog' && tab.boundDialogId) {
          sidebarFrame.contentWindow.postMessage({
            type: 'syncFocusFromRight',
            kind: 'dialog',
            dialogId: tab.boundDialogId,
            taskId: tab.boundTaskId || currentWorkspaceTaskId || ''
          }, '*');
        } else {
          sidebarFrame.contentWindow.postMessage({
            type: 'syncFocusFromRight',
            kind: tab ? tab.kind : ''
          }, '*');
        }
      } catch {}
    }

    function locateTabInSidebar(tab) {
      if (!tab) return;
      if (sidebarPane.classList.contains('is-hidden')) {
        toggleSidebar();
      }
      if (!loadedFrames.has('sidebar') || !sidebarFrame || !sidebarFrame.contentWindow) return;
      if (tab.kind === 'detail' && tab.boundNodeId) {
        sidebarFrame.contentWindow.postMessage({
          type: 'locateNodeInSidebar',
          nodeId: tab.boundNodeId,
          taskId: tab.boundTaskId || currentWorkspaceTaskId || ''
        }, '*');
      } else if (tab.kind === 'dialog' && tab.boundDialogId) {
        sidebarFrame.contentWindow.postMessage({
          type: 'locateDialogInSidebar',
          dialogId: tab.boundDialogId,
          taskId: tab.boundTaskId || currentWorkspaceTaskId || ''
        }, '*');
      } else if (tab.kind === 'taskDetail') {
        showAlertCard('info', '「🗂 本主题」对应顶栏左侧的当前主题切换胶囊');
      }
    }

    const navHistory = [];
    let navHistoryIndex = -1;
    let isRestoringNavHistory = false;
    let restoringNavGuard = { key: '', expiresAt: 0 };
    let pendingNavRestore = null;
    const navBackBtn = document.getElementById('btn-nav-back');
    const navForwardBtn = document.getElementById('btn-nav-forward');

    function captureCurrentNavEntry() {
      const tab = getTabById(activeTabId);
      if (!tab || tab.kind === 'newTab') return null;
      if (tab.kind === 'detail' && !tab.boundNodeId) return null;
      if (tab.kind === 'dialog' && !tab.boundDialogId) return null;
      return {
        taskId: tab.boundTaskId || currentWorkspaceTaskId || '',
        kind: tab.kind,
        nodeId: tab.kind === 'detail' ? (tab.boundNodeId || '') : '',
        dialogId: tab.kind === 'dialog' ? (tab.boundDialogId || '') : '',
        tabId: tab.id,
        title: tab.title || DEFAULT_TITLES[tab.kind] || ''
      };
    }

    function getNavEntryKey(entry) {
      if (!entry) return '';
      if (entry.kind === 'detail') return (entry.taskId || '') + '|detail|' + (entry.nodeId || '');
      if (entry.kind === 'dialog') return (entry.taskId || '') + '|dialog|' + (entry.dialogId || entry.tabId || '');
      if (entry.kind === 'taskDetail') return (entry.taskId || '') + '|taskDetail';
      return (entry.taskId || '') + '|' + entry.kind + '|' + (entry.tabId || '');
    }

    function isNavEntryValid(entry) {
      if (!entry) return false;
      if (entry.taskId && latestSyncedState && Array.isArray(latestSyncedState.tasks)) {
        const task = latestSyncedState.tasks.find(t => t.id === entry.taskId);
        if (!task) return false;
        if (entry.kind === 'detail' && entry.nodeId) {
          if (!Array.isArray(task.nodes) || !task.nodes.some(n => n.id === entry.nodeId)) return false;
        }
        if (entry.kind === 'dialog' && entry.dialogId) {
          if (!Array.isArray(task.dialogs) || !task.dialogs.some(d => d.id === entry.dialogId && !d.archived)) return false;
        }
      }
      if (entry.kind === 'markdown' && !getTabById(entry.tabId)) return false;
      return true;
    }

    function findNextValidNavIndex(delta) {
      if (!delta || navHistory.length === 0) return -1;
      const curKey = navHistoryIndex >= 0 ? getNavEntryKey(navHistory[navHistoryIndex]) : '';
      let idx = navHistoryIndex + delta;
      while (idx >= 0 && idx < navHistory.length) {
        const cand = navHistory[idx];
        if (isNavEntryValid(cand) && getNavEntryKey(cand) !== curKey) {
          return idx;
        }
        idx += delta;
      }
      return -1;
    }

    function renderNavHistoryButtons() {
      if (!navBackBtn || !navForwardBtn) return;
      const prevIdx = findNextValidNavIndex(-1);
      const nextIdx = findNextValidNavIndex(1);
      navBackBtn.disabled = prevIdx === -1;
      navForwardBtn.disabled = nextIdx === -1;
      const navGroup = document.getElementById('nav-history-group');
      if (navGroup) {
        navGroup.classList.toggle('is-empty-hist', prevIdx === -1 && nextIdx === -1);
      }
      navBackBtn.title = prevIdx !== -1
        ? ('后退到：' + (navHistory[prevIdx].title || '上一项') + ' (Cmd+[)')
        : '后退 (Cmd+[)';
      navForwardBtn.title = nextIdx !== -1
        ? ('前进到：' + (navHistory[nextIdx].title || '下一项') + ' (Cmd+])')
        : '前进 (Cmd+])';
    }

    function recordNavHistory(clearRestoreGuard = false) {
      if (clearRestoreGuard) {
        restoringNavGuard = { key: '', expiresAt: 0 };
      }
      if (isRestoringNavHistory) {
        renderNavHistoryButtons();
        return;
      }
      if (Date.now() < restoringNavGuard.expiresAt) {
        renderNavHistoryButtons();
        return;
      }
      const cur = captureCurrentNavEntry();
      const key = getNavEntryKey(cur);
      if (!cur || !key) {
        renderNavHistoryButtons();
        return;
      }
      const existingCur = navHistoryIndex >= 0 ? navHistory[navHistoryIndex] : null;
      if (existingCur && getNavEntryKey(existingCur) === key) {
        if (cur.title) existingCur.title = cur.title;
        if (cur.tabId) existingCur.tabId = cur.tabId;
        renderNavHistoryButtons();
        return;
      }
      if (navHistoryIndex < navHistory.length - 1) {
        navHistory.splice(navHistoryIndex + 1);
      }
      navHistory.push(cur);
      if (navHistory.length > 80) {
        navHistory.shift();
      }
      navHistoryIndex = navHistory.length - 1;
      renderNavHistoryButtons();
    }

    function applyNavEntry(entry) {
      if (!entry) return;
      if (entry.kind === 'detail' && entry.nodeId) {
        openTargetTab('detail', { taskId: entry.taskId, nodeId: entry.nodeId });
        api.sendViewMessage('sidebar', { type: 'selectNode', nodeId: entry.nodeId, openEditor: false, sourceId: 'shell' });
      } else if (entry.kind === 'dialog') {
        openTargetTab('dialog', { taskId: entry.taskId, dialogId: entry.dialogId || '' });
      } else if (entry.kind === 'taskDetail') {
        openTargetTab('taskDetail', { taskId: entry.taskId });
      } else {
        const existingTab = getTabById(entry.tabId);
        if (existingTab) {
          activateTab(existingTab.id);
        } else if (entry.kind === 'logReader') {
          openTargetTab('logReader', { taskId: entry.taskId });
        }
      }
    }

    function goNavHistory(delta) {
      const targetIdx = findNextValidNavIndex(delta);
      if (targetIdx === -1) {
        renderNavHistoryButtons();
        return;
      }
      const entry = navHistory[targetIdx];
      navHistoryIndex = targetIdx;
      restoringNavGuard = { key: getNavEntryKey(entry), expiresAt: Date.now() + 350 };
      isRestoringNavHistory = true;
      try {
        if (entry.taskId && currentWorkspaceTaskId && entry.taskId !== currentWorkspaceTaskId) {
          pendingNavRestore = entry;
          api.sendViewMessage('sidebar', { type: 'switchTask', taskId: entry.taskId, sourceId: 'shell' });
        } else {
          pendingNavRestore = null;
          applyNavEntry(entry);
        }
      } finally {
        isRestoringNavHistory = false;
      }
      renderNavHistoryButtons();
    }

    if (navBackBtn) navBackBtn.addEventListener('click', () => goNavHistory(-1));
    if (navForwardBtn) navForwardBtn.addEventListener('click', () => goNavHistory(1));

    function allocTabId(kind) {
      const all = getAllTabs();
      if (!all.some(t => t.id === kind)) return kind;
      let candidate = kind + '_' + (++tabSeq);
      while (all.some(t => t.id === candidate)) {
        candidate = kind + '_' + (++tabSeq);
      }
      return candidate;
    }

    function allocPaneId() {
      let candidate = 'pane_' + (++paneSeq);
      while (panes.some(p => p.id === candidate)) {
        candidate = 'pane_' + (++paneSeq);
      }
      return candidate;
    }

    function buildViewFrameUrl(tab, bustCache = false) {
      const base = VIEW_ROUTE_MAP[tab.kind];
      if (!base) return '';
      const params = new URLSearchParams();
      params.set('tabId', tab.id);
      if (SHELL_WIN_ID) params.set('winId', SHELL_WIN_ID);
      if (tab.boundTaskId) params.set('taskId', tab.boundTaskId);
      if (tab.kind === 'detail' && tab.boundNodeId) params.set('nodeId', tab.boundNodeId);
      if (tab.kind === 'dialog' && tab.boundDialogId) params.set('dialogId', tab.boundDialogId);
      if (tab.kind === 'taskDetail' && tab.subTab) params.set('subTab', tab.subTab);
      if (tab.kind === 'taskDetail' && tab.returnNodeId) params.set('returnNodeId', tab.returnNodeId);
      if (bustCache) params.set('t', String(Date.now()));
      return base + '?' + params.toString();
    }

    function bindIframeLoad(viewId, frame) {
      if (!frame) return;
      frame.addEventListener('load', () => {
        loadedFrames.add(viewId);
        try {
          if (frame.contentDocument && frame.contentDocument.documentElement) {
            frame.contentDocument.documentElement.setAttribute('data-theme', currentEffectiveTheme);
          }
        } catch {}
        const queued = pendingByView[viewId];
        if (queued && queued.length > 0) {
          while (queued.length > 0) {
            const msg = queued.shift();
            try { frame.contentWindow?.postMessage(msg, '*'); } catch {}
          }
        }
        if (viewId === 'sidebar') {
          syncSidebarWorkbenchMode();
          if (sessionInspectorOpen || workspaceMode === 'drafts') {
            syncSidebarHighlightForTab(getTabById(activeTabId));
          }
        }
      });
    }

    bindIframeLoad('sidebar', sidebarFrame);

    function getAllLiveFrames() {
      const list = [sidebarFrame];
      getAllTabs().forEach(t => {
        if (t.frame) list.push(t.frame);
      });
      return list.filter(Boolean);
    }

    function applyEffectiveTheme(theme) {
      currentEffectiveTheme = theme === 'light' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', currentEffectiveTheme);
      const themeBtn = document.getElementById('btn-theme-toggle');
      if (themeBtn) {
        const modeLabel = currentThemeMode === 'system' ? '跟随系统' : (currentThemeMode === 'light' ? '浅色' : '深色');
        themeBtn.title = '切换外观（当前：' + modeLabel + '）';
        themeBtn.innerHTML = currentEffectiveTheme === 'dark'
          ? '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.8"/><path d="M8 2v1.3M8 12.7V14M3.8 3.8l.9.9M11.3 11.3l.9.9M2 8h1.3M12.7 8H14M3.8 12.2l.9-.9M11.3 4.7l.9-.9"/></svg>'
          : '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.6 9.8A5.2 5.2 0 1 1 6.2 3.4a4.2 4.2 0 0 0 6.4 6.4z"/></svg>';
      }
      for (const f of getAllLiveFrames()) {
        try {
          if (f && f.contentDocument && f.contentDocument.documentElement) {
            f.contentDocument.documentElement.setAttribute('data-theme', currentEffectiveTheme);
          }
        } catch {}
      }
    }

    let draggingTabId = null;
    let draggingSidebarNode = null;

    function clearSidebarNodeDrag() {
      draggingSidebarNode = null;
      document.body.classList.remove('is-dragging-sidebar-node');
      document.querySelectorAll('.pane-drop-overlay').forEach(ov => {
        ov.removeAttribute('data-drop-zone');
        ov.removeAttribute('data-drop-hint');
        const hl = ov.querySelector('.pane-drop-highlight');
        if (hl) hl.removeAttribute('data-drop-hint');
      });
      document.querySelectorAll('.pane-tab-list.drag-over-tabbar').forEach(el => {
        el.classList.remove('drag-over-tabbar');
      });
    }

    function clearAllDragStates() {
      draggingTabId = null;
      document.body.classList.remove('is-dragging-tab');
      document.querySelectorAll('.drag-over-left, .drag-over-right, .drag-over-tabbar').forEach(el => {
        el.classList.remove('drag-over-left', 'drag-over-right', 'drag-over-tabbar');
      });
      clearSidebarNodeDrag();
    }

    function computeDropZoneFromPointer(overlay, clientX) {
      const rect = overlay.getBoundingClientRect();
      const relX = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
      if (panes.length < MAX_PANES && relX < 0.24) return 'left';
      if (panes.length < MAX_PANES && relX > 0.68) return 'right';
      return 'center';
    }

    function handleDropSidebarNodeOnPane(nodeInfo, targetPaneId, zone) {
      if (!nodeInfo || !nodeInfo.nodeId) return;
      const destPane = getPaneById(targetPaneId) || getPaneById(activePaneId) || panes[0];
      if (!destPane) return;
      const resolvedTaskId = nodeInfo.taskId || currentWorkspaceTaskId || '';
      const existing = findExistingTabByTarget('detail', { nodeId: nodeInfo.nodeId });

      if ((zone === 'left' || zone === 'right') && panes.length < MAX_PANES) {
        if (existing) {
          const srcLoc = findTabAndPane(existing.id);
          if (srcLoc && srcLoc.pane.id === destPane.id && srcLoc.pane.tabs.length <= 1) {
            showAlertCard('info', '同一条内容已在当前视图打开');
            activateTab(existing.id);
            return;
          }
          if (srcLoc) {
            srcLoc.pane.tabs.splice(srcLoc.tabIdx, 1);
          }
          const destIdx = panes.findIndex(p => p.id === destPane.id);
          const newPane = { id: allocPaneId(), weight: 1, tabs: [existing], activeTabId: existing.id };
          panes.splice(zone === 'left' ? destIdx : destIdx + 1, 0, newPane);
          maximizedPaneId = null;
          activePaneId = newPane.id;
          activeTabId = existing.id;
          existing.lastActiveAt = Date.now();
          if (!existing.pinned && targetFollowTabByKind.detail !== undefined) {
            targetFollowTabByKind.detail = existing.id;
          }
          cleanupEmptyPanes();
          renderWorkspaceLayout();
          syncSidebarHighlightForTab(existing);
          recordNavHistory();
          return;
        }
        const destIdx = panes.findIndex(p => p.id === destPane.id);
        const newPane = { id: allocPaneId(), weight: 1, tabs: [], activeTabId: '' };
        panes.splice(zone === 'left' ? destIdx : destIdx + 1, 0, newPane);
        maximizedPaneId = null;
        const created = createTab('detail', {
          paneId: newPane.id,
          taskId: resolvedTaskId,
          nodeId: nodeInfo.nodeId
        });
        newPane.activeTabId = created.id;
        activePaneId = newPane.id;
        activeTabId = created.id;
        cleanupEmptyPanes();
        renderWorkspaceLayout();
        syncSidebarHighlightForTab(created);
        recordNavHistory();
        return;
      }

      const opened = navigatePaneToObject(destPane.id, 'detail', {
        taskId: resolvedTaskId,
        nodeId: nodeInfo.nodeId
      });
      if (opened) recordNavHistory();
    }

    function buildPaneSlotDom(tab) {
      const slot = document.createElement('div');
      slot.className = 'pane-slot hidden';
      slot.setAttribute('data-pane', tab.id);
      slot.setAttribute('data-pane-kind', tab.kind);
      slot.addEventListener('mousedown', () => {
        const loc = findTabAndPane(tab.id);
        if (loc && (activePaneId !== loc.pane.id || activeTabId !== tab.id)) {
          activePaneId = loc.pane.id;
          activeTabId = tab.id;
          loc.pane.activeTabId = tab.id;
          tab.lastActiveAt = Date.now();
          renderWorkspaceLayout();
          syncSidebarHighlightForTab(tab);
        }
      });

      if (tab.kind === 'markdown') {
        const mdPanel = document.createElement('div');
        mdPanel.id = tab.id === 'markdown' ? 'panel-markdown' : ('panel-markdown-' + tab.id);
        mdPanel.className = 'markdown-panel';
        const mdTitleId = tab.id === 'markdown' ? 'md-panel-title' : ('md-panel-title-' + tab.id);
        const mdTaId = tab.id === 'markdown' ? 'md-textarea' : ('md-textarea-' + tab.id);
        const mdCopyId = tab.id === 'markdown' ? 'btn-md-copy' : ('btn-md-copy-' + tab.id);
        const mdSaveId = tab.id === 'markdown' ? 'btn-md-save' : ('btn-md-save-' + tab.id);
        mdPanel.innerHTML =
          '<div class="md-toolbar">' +
            '<div class="md-toolbar-title" id="' + mdTitleId + '">📄 Markdown 导出 · ' + escapeHtmlShell(tab.markdownTaskTitle || latestMarkdownTaskTitle || '') + '</div>' +
            '<div class="md-toolbar-actions">' +
              '<button id="' + mdCopyId + '" class="btn-secondary">📋 复制全部</button>' +
              '<button id="' + mdSaveId + '" class="btn-primary">💾 另存为 .md 文件...</button>' +
            '</div>' +
          '</div>' +
          '<textarea id="' + mdTaId + '" class="md-textarea" readonly></textarea>';
        const ta = mdPanel.querySelector('textarea');
        if (ta) ta.value = tab.markdownText ?? latestMarkdownText ?? '';
        mdPanel.querySelector('#' + mdCopyId)?.addEventListener('click', async () => {
          await api.copyText(ta ? ta.value : latestMarkdownText);
          showAlertCard('info', '📋 已复制完整 Markdown 内容到剪贴板');
        });
        mdPanel.querySelector('#' + mdSaveId)?.addEventListener('click', async () => {
          await api.saveMarkdownFile(tab.markdownTaskTitle || latestMarkdownTaskTitle, ta ? ta.value : latestMarkdownText);
        });
        tab.mdTitleEl = mdPanel.querySelector('#' + mdTitleId);
        tab.mdTextareaEl = ta;
        slot.appendChild(mdPanel);
      } else if (tab.kind === 'newTab') {
        const launcher = document.createElement('div');
        launcher.className = 'newtab-launcher';
        launcher.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('[data-launch-kind]') : null;
          if (!btn) return;
          const nextKind = btn.getAttribute('data-launch-kind');
          if (!nextKind) return;
          convertNewTab(tab.id, nextKind, {
            taskId: btn.getAttribute('data-task-id') || '',
            nodeId: btn.getAttribute('data-node-id') || '',
            dialogId: btn.getAttribute('data-dialog-id') || ''
          });
        });
        tab.launcherRoot = launcher;
        launcher.innerHTML = '<div class="newtab-inner"><div class="newtab-hero">从左侧选择一条草稿或对话即可打开</div></div>';
        slot.appendChild(launcher);
      } else {
        const frame = document.createElement('iframe');
        frame.id = 'frame-' + tab.id;
        frame.className = 'view-frame';
        pendingByView[tab.id] = pendingByView[tab.id] || [];
        bindIframeLoad(tab.id, frame);
        tab.frame = frame;
        slot.appendChild(frame);
      }

      // Drop-zone overlay for translucent drag-to-split & drag-to-pane (never reparents iframe!)
      const dropOverlay = document.createElement('div');
      dropOverlay.className = 'pane-drop-overlay';
      dropOverlay.innerHTML = '<div class="pane-drop-highlight"></div>';
      dropOverlay.addEventListener('pointerdown', () => {
        // Self-healing: pointerdown only fires on dropOverlay if an old drag class got stuck
        clearAllDragStates();
      });
      dropOverlay.addEventListener('dragover', (e) => {
        const hasNodeTransfer = Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('application/x-acp-sidebar-node'));
        if (!draggingTabId && !draggingSidebarNode && !hasNodeTransfer) return;
        e.preventDefault();
        const zone = computeDropZoneFromPointer(dropOverlay, e.clientX);
        dropOverlay.setAttribute('data-drop-zone', zone);
        const hl = dropOverlay.querySelector('.pane-drop-highlight');
        if (hl) {
          if (draggingSidebarNode || hasNodeTransfer) {
            const hintText = zone === 'left'
              ? '◫ 在左侧分屏对照打开'
              : (zone === 'right' ? '◫ 在右侧分屏对照打开' : '📄 在此栏打开此需求');
            dropOverlay.setAttribute('data-drop-hint', hintText);
            hl.setAttribute('data-drop-hint', hintText);
          } else {
            dropOverlay.removeAttribute('data-drop-hint');
            hl.removeAttribute('data-drop-hint');
          }
        }
      });
      dropOverlay.addEventListener('dragleave', () => {
        dropOverlay.removeAttribute('data-drop-zone');
        dropOverlay.removeAttribute('data-drop-hint');
      });
      dropOverlay.addEventListener('drop', (e) => {
        e.preventDefault();
        const zone = dropOverlay.getAttribute('data-drop-zone') || computeDropZoneFromPointer(dropOverlay, e.clientX);
        const targetLoc = findTabAndPane(tab.id);
        if (draggingTabId) {
          const dragged = draggingTabId;
          clearAllDragStates();
          if (!targetLoc) return;
          if (zone === 'left' || zone === 'right') explicitMultiTabActive = true;
          handleDropTabOnPane(dragged, targetLoc.pane.id, zone);
          return;
        }
        const dtNodeId = (e.dataTransfer && e.dataTransfer.getData('application/x-acp-sidebar-node')) || '';
        const nodeInfo = draggingSidebarNode || (dtNodeId ? { nodeId: dtNodeId, taskId: currentWorkspaceTaskId || '' } : null);
        clearAllDragStates();
        if (nodeInfo && nodeInfo.nodeId && targetLoc) {
          if (zone === 'left' || zone === 'right') explicitMultiTabActive = true;
          handleDropSidebarNodeOnPane(nodeInfo, targetLoc.pane.id, zone);
        }
      });
      slot.appendChild(dropOverlay);

      tab.slot = slot;
      tabPanelsEl.appendChild(slot);
    }

    function createTab(kind, opts = {}) {
      const targetPane = (opts.paneId && getPaneById(opts.paneId)) || getPaneById(activePaneId) || panes[0];
      const id = opts.explicitId || allocTabId(kind);
      const tab = {
        id,
        kind,
        title: opts.title || DEFAULT_TITLES[kind] || '标签页',
        pinned: Boolean(opts.pinned),
        boundTaskId: opts.taskId || '',
        boundNodeId: opts.nodeId || '',
        boundDialogId: opts.dialogId || '',
        subTab: opts.subTab || '',
        returnNodeId: opts.returnNodeId || '',
        markdownText: opts.markdownText,
        markdownTaskTitle: opts.markdownTaskTitle,
        lastActiveAt: Date.now(),
        frame: null,
        slot: null,
        launcherRoot: null
      };
      targetPane.tabs.push(tab);
      buildPaneSlotDom(tab);
      if (tab.frame) {
        tab.frame.src = buildViewFrameUrl(tab, kind === 'logReader');
      }
      if (!tab.pinned && !opts.doNotFollow && targetFollowTabByKind[kind] !== undefined) {
        targetFollowTabByKind[kind] = tab.id;
      }
      return tab;
    }

    function convertNewTab(tabId, nextKind, payload = {}) {
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      let resolvedPayload = { ...(payload || {}) };
      if (nextKind === 'taskDetail' && !resolvedPayload.taskId && currentWorkspaceTaskId) {
        resolvedPayload.taskId = currentWorkspaceTaskId;
      }
      if (nextKind === 'detail' && !resolvedPayload.nodeId) {
        const unopened = findFirstUnopenedNodeInActiveTask();
        if (unopened) {
          resolvedPayload = { ...resolvedPayload, taskId: unopened.taskId, nodeId: unopened.nodeId };
        } else {
          const anyDetail = getAllTabs().find(t => t.kind === 'detail');
          if (anyDetail) {
            if (getAllTabs().length > 1) closeTab(tabId);
            activateTab(anyDetail.id);
            showAlertCard('info', '当前主题的内容均已打开，已为你定位');
            return;
          }
        }
      }
      const existing = findExistingTabByTarget(nextKind, resolvedPayload);
      if (existing) {
        if (existing.id !== tabId && getAllTabs().length > 1) {
          closeTab(tabId);
        }
        activateTab(existing.id);
        return;
      }

      const oldTab = loc.tab;
      const pane = loc.pane;
      if (oldTab.slot && oldTab.slot.parentNode) oldTab.slot.remove();
      const newId = allocTabId(nextKind);
      const newTab = {
        id: newId,
        kind: nextKind,
        title: DEFAULT_TITLES[nextKind] || '详情',
        pinned: oldTab.pinned,
        boundTaskId: resolvedPayload.taskId || '',
        boundNodeId: resolvedPayload.nodeId || '',
        boundDialogId: resolvedPayload.dialogId || '',
        subTab: resolvedPayload.subTab || '',
        returnNodeId: resolvedPayload.returnNodeId || '',
        lastActiveAt: Date.now(),
        frame: null,
        slot: null,
        launcherRoot: null
      };
      pane.tabs[loc.tabIdx] = newTab;
      if (pane.activeTabId === tabId) pane.activeTabId = newId;
      if (activeTabId === tabId) activeTabId = newId;
      activePaneId = pane.id;
      buildPaneSlotDom(newTab);
      if (newTab.frame) {
        newTab.frame.src = buildViewFrameUrl(newTab, nextKind === 'logReader');
      }
      if (!newTab.pinned && targetFollowTabByKind[nextKind] !== undefined) {
        targetFollowTabByKind[nextKind] = newTab.id;
      }
      renderWorkspaceLayout();
      recordNavHistory(true);
    }

    function cleanupEmptyPanes() {
      for (let i = panes.length - 1; i >= 0; i--) {
        if (panes[i].tabs.length === 0 && panes.length > 1) {
          const removed = panes.splice(i, 1)[0];
          if (maximizedPaneId === removed.id) maximizedPaneId = null;
          if (activePaneId === removed.id) {
            const nextP = panes[Math.min(i, panes.length - 1)] || panes[0];
            activePaneId = nextP.id;
            activeTabId = nextP.activeTabId || (nextP.tabs[0]?.id || '');
          }
        }
      }
      if (panes.length === 1 && panes[0].tabs.length === 0) {
        maximizedPaneId = null;
        const nt = createTab('newTab', { paneId: panes[0].id });
        panes[0].activeTabId = nt.id;
        activePaneId = panes[0].id;
        activeTabId = nt.id;
      }
      panes.forEach(p => {
        if (!p.tabs.some(t => t.id === p.activeTabId)) {
          p.activeTabId = p.tabs[0]?.id || '';
        }
      });
    }

    function createSplitPaneRight(anchorPaneId, initialTabOrKind, opts = {}) {
      if (panes.length >= MAX_PANES) return null;
      const anchorIdx = panes.findIndex(p => p.id === anchorPaneId);
      const insertIdx = anchorIdx === -1 ? panes.length : anchorIdx + 1;
      const newPane = { id: allocPaneId(), weight: 1, tabs: [], activeTabId: '' };
      panes.splice(insertIdx, 0, newPane);
      maximizedPaneId = null;

      if (typeof initialTabOrKind === 'string') {
        const t = createTab(initialTabOrKind, { ...opts, paneId: newPane.id });
        newPane.activeTabId = t.id;
      } else if (initialTabOrKind && initialTabOrKind.id) {
        const loc = findTabAndPane(initialTabOrKind.id);
        if (loc) {
          loc.pane.tabs.splice(loc.tabIdx, 1);
          newPane.tabs.push(loc.tab);
          newPane.activeTabId = loc.tab.id;
        }
      }
      cleanupEmptyPanes();
      return getPaneById(newPane.id);
    }

    function handleDropTabOnPane(draggedId, targetPaneId, zone, targetInsertIdx = -1) {
      const srcLoc = findTabAndPane(draggedId);
      const destPane = getPaneById(targetPaneId);
      if (!srcLoc || !destPane) return;

      if ((zone === 'left' || zone === 'right') && panes.length < MAX_PANES) {
        if (srcLoc.pane.id === destPane.id && srcLoc.pane.tabs.length <= 1) return;
        srcLoc.pane.tabs.splice(srcLoc.tabIdx, 1);
        const destIdx = panes.findIndex(p => p.id === destPane.id);
        const newPane = { id: allocPaneId(), weight: 1, tabs: [srcLoc.tab], activeTabId: srcLoc.tab.id };
        panes.splice(zone === 'left' ? destIdx : destIdx + 1, 0, newPane);
        maximizedPaneId = null;
        activePaneId = newPane.id;
        activeTabId = srcLoc.tab.id;
        srcLoc.tab.lastActiveAt = Date.now();
        cleanupEmptyPanes();
        renderWorkspaceLayout();
        return;
      }

      // Drop into target pane tab bar ('center')
      srcLoc.pane.tabs.splice(srcLoc.tabIdx, 1);
      if (targetInsertIdx >= 0 && targetInsertIdx <= destPane.tabs.length) {
        destPane.tabs.splice(targetInsertIdx, 0, srcLoc.tab);
      } else {
        destPane.tabs.push(srcLoc.tab);
      }
      destPane.activeTabId = srcLoc.tab.id;
      activePaneId = destPane.id;
      activeTabId = srcLoc.tab.id;
      srcLoc.tab.lastActiveAt = Date.now();
      cleanupEmptyPanes();
      renderWorkspaceLayout();
    }

    function findFollowTab(kind, preferPaneId, strictPaneOnly = false) {
      if (preferPaneId) {
        const prefPane = getPaneById(preferPaneId);
        if (prefPane) {
          const activeInPref = prefPane.tabs.find(t => t.id === prefPane.activeTabId && t.kind === kind && !t.pinned);
          if (activeInPref) return activeInPref;
          const anyInPref = prefPane.tabs.find(t => t.kind === kind && !t.pinned);
          if (anyInPref) return anyInPref;
        }
        if (strictPaneOnly) return null;
      }
      const activeLoc = findTabAndPane(activeTabId);
      if (activeLoc && activeLoc.tab.kind === kind && !activeLoc.tab.pinned) {
        return activeLoc.tab;
      }
      const all = getAllTabs();
      const preferredId = targetFollowTabByKind[kind];
      if (preferredId) {
        const pref = all.find(t => t.id === preferredId && t.kind === kind && !t.pinned);
        if (pref) return pref;
      }
      const candidates = all
        .filter(t => t.kind === kind && !t.pinned)
        .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
      return candidates[0] || null;
    }

    function refreshActivePaneVisuals() {
      const isSplit = getVisiblePanes().length >= 2;
      if (paneHeadersRowEl) {
        paneHeadersRowEl.querySelectorAll('.pane-header-col').forEach(col => {
          const pid = col.getAttribute('data-pane-id');
          col.classList.toggle('is-active-pane', pid === activePaneId);
        });
      }
      getAllTabs().forEach(t => {
        if (!t.slot) return;
        const loc = findTabAndPane(t.id);
        const isShownActivePane = Boolean(isSplit && loc && loc.pane.id === activePaneId && loc.pane.activeTabId === t.id);
        t.slot.classList.toggle('is-active-pane', isShownActivePane || (!isSplit && t.id === activeTabId));
      });
    }

    function focusPaneByTabId(tabId) {
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      if (activePaneId === loc.pane.id && activeTabId === loc.tab.id && loc.pane.activeTabId === loc.tab.id) {
        return;
      }
      activePaneId = loc.pane.id;
      activeTabId = loc.tab.id;
      loc.pane.activeTabId = loc.tab.id;
      loc.tab.lastActiveAt = Date.now();
      if (!loc.tab.pinned && targetFollowTabByKind[loc.tab.kind] !== undefined) {
        targetFollowTabByKind[loc.tab.kind] = loc.tab.id;
      }
      refreshActivePaneVisuals();
      syncSidebarHighlightForTab(loc.tab);
    }

    function getVisiblePanes() {
      if (maximizedPaneId && getPaneById(maximizedPaneId)) {
        return [getPaneById(maximizedPaneId)];
      }
      return panes;
    }

    let paneResizerNodes = [];
    function ensurePaneResizers(neededCount) {
      while (paneResizerNodes.length < neededCount) {
        const rzIdx = paneResizerNodes.length;
        const rz = document.createElement('div');
        rz.className = 'pane-resizer hidden';
        rz.setAttribute('data-pane-resizer', String(rzIdx));
        rz.addEventListener('mousedown', (e) => {
          const visPanes = getVisiblePanes();
          if (visPanes.length < 2 || rzIdx >= visPanes.length - 1) return;
          e.preventDefault();
          startPaneResize(rz, rzIdx, e.clientX, visPanes);
        });
        paneResizerNodes.push(rz);
        tabPanelsEl.appendChild(rz);
      }
    }

    function startPaneResize(dragEl, idx, startX, visPanes) {
      const leftPane = visPanes[idx];
      const rightPane = visPanes[idx + 1];
      const leftTab = leftPane && leftPane.tabs.find(t => t.id === leftPane.activeTabId);
      const rightTab = rightPane && rightPane.tabs.find(t => t.id === rightPane.activeTabId);
      const leftSlot = leftTab?.slot;
      const rightSlot = rightTab?.slot;
      if (!leftSlot || !rightSlot) return;
      activePaneResizer = {
        dragEl,
        leftPane,
        rightPane,
        leftHeaderCol: paneHeadersRowEl.querySelector('.pane-header-col[data-pane-id="' + leftPane.id + '"]'),
        rightHeaderCol: paneHeadersRowEl.querySelector('.pane-header-col[data-pane-id="' + rightPane.id + '"]'),
        leftSlot,
        rightSlot,
        startX,
        leftWidth: leftSlot.getBoundingClientRect().width,
        rightWidth: rightSlot.getBoundingClientRect().width,
        weightSum: (leftPane.weight || 1) + (rightPane.weight || 1)
      };
      dragEl.classList.add('is-dragging');
      document.body.classList.add('is-resizing');
    }

    function triggerQuickSplitFromPane(paneId) {
      const pane = getPaneById(paneId);
      if (!pane || panes.length >= MAX_PANES) return;
      const otherTabs = pane.tabs
        .filter(t => t.id !== pane.activeTabId)
        .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
      if (otherTabs.length > 0) {
        const createdPane = createSplitPaneRight(pane.id, otherTabs[0]);
        if (createdPane) {
          activePaneId = createdPane.id;
          activeTabId = otherTabs[0].id;
        }
      } else {
        const createdPane = createSplitPaneRight(pane.id, 'newTab');
        if (createdPane) {
          activePaneId = createdPane.id;
          activeTabId = createdPane.activeTabId;
        }
      }
      renderWorkspaceLayout();
    }

    function swapPaneWithNeighbor(paneId) {
      if (panes.length < 2) return;
      const idx = panes.findIndex(p => p.id === paneId);
      if (idx === -1) return;
      const targetIdx = idx < panes.length - 1 ? idx + 1 : idx - 1;
      const tmp = panes[idx];
      panes[idx] = panes[targetIdx];
      panes[targetIdx] = tmp;
      renderWorkspaceLayout();
    }

    function toggleMaximizePane(paneId) {
      if (panes.length < 2) {
        maximizedPaneId = null;
        return;
      }
      maximizedPaneId = maximizedPaneId === paneId ? null : paneId;
      activePaneId = paneId;
      const p = getPaneById(paneId);
      if (p && p.activeTabId) activeTabId = p.activeTabId;
      renderWorkspaceLayout();
    }

    function closeOrMergePane(paneId) {
      if (panes.length <= 1) return;
      const idx = panes.findIndex(p => p.id === paneId);
      if (idx === -1) return;
      const closingPane = panes[idx];
      const neighbor = panes[idx > 0 ? idx - 1 : idx + 1];
      if (!neighbor) return;

      // Drop pure empty newTab placeholders when merging, preserve all real tabs cleanly
      const realTabs = closingPane.tabs.filter(t => t.kind !== 'newTab');
      closingPane.tabs.forEach(t => {
        if (t.kind === 'newTab') {
          if (t.slot && t.slot.parentNode) t.slot.remove();
          delete pendingByView[t.id];
        }
      });
      realTabs.forEach(t => neighbor.tabs.push(t));
      panes.splice(idx, 1);
      if (maximizedPaneId === paneId) maximizedPaneId = null;
      if (activePaneId === paneId) {
        activePaneId = neighbor.id;
        if (realTabs.length > 0) {
          neighbor.activeTabId = realTabs[realTabs.length - 1].id;
        }
        activeTabId = neighbor.activeTabId || (neighbor.tabs[0]?.id || '');
      }
      cleanupEmptyPanes();
      renderWorkspaceLayout();
    }

    function renderPaneHeadersRow() {
      if (!paneHeadersRowEl) return;
      paneHeadersRowEl.innerHTML = '';
      const visPanes = getVisiblePanes();
      const isSplit = visPanes.length >= 2;
      paneHeadersRowEl.classList.toggle('is-split', isSplit);

      visPanes.forEach((pane, pIdx) => {
        const col = document.createElement('div');
        col.className = 'pane-header-col' + (pane.id === activePaneId ? ' is-active-pane' : '');
        col.setAttribute('data-pane-id', pane.id);
        col.style.flex = String(pane.weight || 1) + ' 1 0';

        const tabList = document.createElement('div');
        tabList.className = 'pane-tab-list';
        tabList.addEventListener('dragover', (e) => {
          const hasNodeTransfer = Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('application/x-acp-sidebar-node'));
          if (!draggingTabId && !draggingSidebarNode && !hasNodeTransfer) return;
          if (!draggingSidebarNode && !hasNodeTransfer && e.target && e.target.closest && e.target.closest('.tab-item')) return;
          e.preventDefault();
          tabList.classList.add('drag-over-tabbar');
        });
        tabList.addEventListener('dragleave', (e) => {
          if (!tabList.contains(e.relatedTarget)) {
            tabList.classList.remove('drag-over-tabbar');
          }
        });
        tabList.addEventListener('drop', (e) => {
          const dtNodeId = (e.dataTransfer && e.dataTransfer.getData('application/x-acp-sidebar-node')) || '';
          const nodeInfo = draggingSidebarNode || (dtNodeId ? { nodeId: dtNodeId, taskId: currentWorkspaceTaskId || '' } : null);
          if (!draggingTabId && !nodeInfo) return;
          if (!nodeInfo && e.target && e.target.closest && e.target.closest('.tab-item')) return;
          e.preventDefault();
          if (draggingTabId) {
            const dragged = draggingTabId;
            clearAllDragStates();
            handleDropTabOnPane(dragged, pane.id, 'center');
            return;
          }
          clearAllDragStates();
          if (nodeInfo && nodeInfo.nodeId) {
            handleDropSidebarNodeOnPane(nodeInfo, pane.id, 'center');
          }
        });

        pane.tabs.forEach((tab) => {
          const meta = TYPE_META[tab.kind] || TYPE_META.detail;
          const isTabActiveInPane = tab.id === pane.activeTabId;
          const item = document.createElement('div');
          item.className = 'tab-item' +
            (isTabActiveInPane ? ' active' : '') +
            (isSplit && isTabActiveInPane ? ' in-split' : '');
          item.setAttribute('data-tab', tab.id);
          item.setAttribute('data-tab-kind', tab.kind);
          item.setAttribute('data-pane-id', pane.id);
          item.setAttribute('data-pinned', tab.pinned ? 'true' : 'false');
          item.setAttribute('draggable', 'true');
          const isCurrentGlobalTab = (tab.id === activeTabId && pane.id === activePaneId);
          item.title = meta.badgeTitle + ' · ' + tab.title + (tab.pinned ? '（已固定）' : '') + (isCurrentGlobalTab && (tab.kind === 'detail' || tab.kind === 'dialog') ? '（再次点击在左栏定位）' : '');

          const badge = document.createElement('span');
          badge.className = 'tab-type-badge';
          badge.innerHTML = meta.svg;
          item.appendChild(badge);

          if (tab.pinned) {
            const pin = document.createElement('button');
            pin.type = 'button';
            pin.className = 'tab-pin-dot';
            pin.title = '已固定（点击取消固定，取消后可关闭并跟随左侧导航）';
            pin.textContent = '📌';
            pin.addEventListener('click', (e) => {
              e.stopPropagation();
              tab.pinned = false;
              if (targetFollowTabByKind[tab.kind] !== undefined) {
                targetFollowTabByKind[tab.kind] = tab.id;
              }
              renderWorkspaceLayout();
            });
            item.appendChild(pin);
          }

          const titleSpan = document.createElement('span');
          titleSpan.className = 'tab-title';
          titleSpan.id = 'tab-title-' + tab.id;
          titleSpan.textContent = tab.title;
          item.appendChild(titleSpan);

          const closeBtn = document.createElement('button');
          closeBtn.className = 'tab-close';
          closeBtn.setAttribute('data-close-tab', tab.id);
          closeBtn.title = '关闭标签页 (Cmd+W)';
          closeBtn.textContent = '×';
          closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeTab(tab.id);
          });
          item.appendChild(closeBtn);

          item.addEventListener('click', (e) => {
            if (e.target && e.target.closest && (e.target.closest('.tab-close') || e.target.closest('.tab-pin-dot'))) return;
            hideTabCtxMenu();
            if (e.altKey && panes.length < MAX_PANES && pane.tabs.length >= 2) {
              // Option+Click tab moves it into right split pane side-by-side
              const newP = createSplitPaneRight(pane.id, tab);
              if (newP) {
                activePaneId = newP.id;
                activeTabId = tab.id;
                renderWorkspaceLayout();
                recordNavHistory(true);
              }
              return;
            }
            if (tab.id === activeTabId && pane.id === activePaneId) {
              locateTabInSidebar(tab);
              return;
            }
            restoringNavGuard = { key: '', expiresAt: 0 };
            activateTab(tab.id);
          });
          item.addEventListener('auxclick', (e) => {
            if (e.button === 1) {
              e.preventDefault();
              closeTab(tab.id);
            }
          });
          item.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openTabContextMenu(tab.id, e.clientX, e.clientY);
          });

          item.addEventListener('dragstart', (e) => {
            draggingTabId = tab.id;
            document.body.classList.add('is-dragging-tab');
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', tab.id);
            }
          });
          item.addEventListener('dragover', (e) => {
            if (!draggingTabId || draggingTabId === tab.id) return;
            e.preventDefault();
            const rect = item.getBoundingClientRect();
            const isLeft = (e.clientX - rect.left) < rect.width / 2;
            item.classList.toggle('drag-over-left', isLeft);
            item.classList.toggle('drag-over-right', !isLeft);
          });
          item.addEventListener('dragleave', () => {
            item.classList.remove('drag-over-left', 'drag-over-right');
          });
          item.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const rect = item.getBoundingClientRect();
            const insertAfter = (e.clientX - rect.left) >= rect.width / 2;
            item.classList.remove('drag-over-left', 'drag-over-right');
            if (!draggingTabId || draggingTabId === tab.id) {
              clearAllDragStates();
              return;
            }
            const dragged = draggingTabId;
            clearAllDragStates();
            const destLoc = findTabAndPane(tab.id);
            if (!destLoc) return;
            let insertAt = destLoc.tabIdx + (insertAfter ? 1 : 0);
            const srcLoc = findTabAndPane(dragged);
            if (srcLoc && srcLoc.pane.id === destLoc.pane.id && srcLoc.tabIdx < insertAt) {
              insertAt -= 1;
            }
            handleDropTabOnPane(dragged, destLoc.pane.id, 'center', Math.max(0, insertAt));
          });
          item.addEventListener('dragend', () => {
            clearAllDragStates();
          });

          tabList.appendChild(item);
        });

        const newBtn = document.createElement('button');
        newBtn.className = 'pane-new-btn';
        if (pane.id === activePaneId || visPanes.length === 1) {
          newBtn.id = 'btn-new-tab';
        }
        newBtn.title = '在此栏新开标签页 (Cmd+T)';
        newBtn.textContent = '＋';
        newBtn.addEventListener('click', () => {
          hideTabCtxMenu();
          openNewLauncherTab(pane.id);
        });
        tabList.appendChild(newBtn);
        col.appendChild(tabList);

        const ctrls = document.createElement('div');
        ctrls.className = 'pane-header-controls';

        const activeDot = document.createElement('span');
        activeDot.className = 'pane-active-dot';
        activeDot.title = '当前目标栏（点击侧边栏将切换此栏内容）';
        ctrls.appendChild(activeDot);

        if (maximizedPaneId === pane.id) {
          const restoreBtn = document.createElement('button');
          restoreBtn.className = 'pane-split-pill';
          restoreBtn.title = '还原双/多栏分屏对照';
          restoreBtn.textContent = '↙ 还原分栏';
          restoreBtn.addEventListener('click', () => toggleMaximizePane(pane.id));
          ctrls.appendChild(restoreBtn);
        } else if (panes.length === 1) {
          const splitBtn = document.createElement('button');
          splitBtn.id = 'btn-split-pane';
          splitBtn.className = 'pane-split-pill';
          splitBtn.title = '开启右侧分栏对照（也可直接拖拽标签到右边缘，或 Option+点击）';
          splitBtn.textContent = '◫ 分屏';
          splitBtn.addEventListener('click', () => triggerQuickSplitFromPane(pane.id));
          ctrls.appendChild(splitBtn);
        } else {
          const swapBtn = document.createElement('button');
          swapBtn.className = 'pane-ctrl-btn';
          swapBtn.setAttribute('data-pane-ctrl', 'swap');
          swapBtn.title = '左右互换分栏位置';
          swapBtn.textContent = '⇄';
          swapBtn.addEventListener('click', () => swapPaneWithNeighbor(pane.id));
          ctrls.appendChild(swapBtn);

          const maxBtn = document.createElement('button');
          maxBtn.className = 'pane-ctrl-btn';
          maxBtn.setAttribute('data-pane-ctrl', 'maximize');
          maxBtn.title = '临时放大查看此栏（再次点击还原对照）';
          maxBtn.textContent = '⤢';
          maxBtn.addEventListener('click', () => toggleMaximizePane(pane.id));
          ctrls.appendChild(maxBtn);

          const closePaneBtn = document.createElement('button');
          closePaneBtn.className = 'pane-ctrl-btn';
          closePaneBtn.setAttribute('data-pane-ctrl', 'close-pane');
          closePaneBtn.title = '合回相邻栏（关闭此分栏）';
          closePaneBtn.textContent = '×';
          closePaneBtn.addEventListener('click', () => closeOrMergePane(pane.id));
          ctrls.appendChild(closePaneBtn);
        }
        col.appendChild(ctrls);
        paneHeadersRowEl.appendChild(col);

        if (isSplit && pIdx < visPanes.length - 1) {
          const div = document.createElement('div');
          div.className = 'pane-header-divider';
          div.addEventListener('mousedown', (e) => {
            e.preventDefault();
            startPaneResize(div, pIdx, e.clientX, visPanes);
          });
          paneHeadersRowEl.appendChild(div);
        }
      });

      requestAnimationFrame(() => {
        paneHeadersRowEl.querySelectorAll('.pane-tab-list .tab-item.active').forEach((el) => {
          try {
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          } catch {}
        });
      });
    }

    function renderWorkspaceLayout() {
      cleanupEmptyPanes();
      if (!getPaneById(activePaneId)) {
        activePaneId = panes[0].id;
      }
      if (!getTabById(activeTabId)) {
        const curPane = getPaneById(activePaneId) || panes[0];
        activeTabId = curPane.activeTabId || (curPane.tabs[0]?.id || '');
      }

      const visPanes = getVisiblePanes();
      const isSplit = visPanes.length >= 2;
      const shownTabMap = new Map();
      visPanes.forEach((p, idx) => {
        if (p.activeTabId) shownTabMap.set(p.activeTabId, { pane: p, idx });
      });

      renderPaneHeadersRow();
      tabPanelsEl.classList.toggle('is-split', isSplit);
      ensurePaneResizers(Math.max(4, visPanes.length));

      getAllTabs().forEach((t) => {
        if (!t.slot) return;
        const shownInfo = shownTabMap.get(t.id);
        const isShown = Boolean(shownInfo);
        t.slot.classList.toggle('hidden', !isShown);
        t.slot.classList.toggle('is-active-pane', Boolean(shownInfo && shownInfo.pane.id === activePaneId));
        if (isShown) {
          t.slot.style.order = String(shownInfo.idx * 2);
          t.slot.style.flex = String(shownInfo.pane.weight || 1) + ' 1 0';
        }
      });

      paneResizerNodes.forEach((rz, idx) => {
        const showRz = isSplit && idx < visPanes.length - 1;
        rz.classList.toggle('hidden', !showRz);
        if (showRz) {
          rz.style.order = String(idx * 2 + 1);
        }
      });

      const activeTabObj = getTabById(activeTabId);
      const openKinds = Array.from(new Set(getAllTabs().map(t => t.kind)));
      api.notifyTabState(activeTabObj ? activeTabObj.kind : 'detail', openKinds);
      applyWorkbenchModeLayout();
    }

    function activateTab(tabId) {
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      loc.tab.lastActiveAt = Date.now();
      loc.pane.activeTabId = tabId;
      activePaneId = loc.pane.id;
      activeTabId = tabId;
      if (maximizedPaneId && maximizedPaneId !== loc.pane.id) {
        maximizedPaneId = loc.pane.id;
      }
      if (!loc.tab.pinned && targetFollowTabByKind[loc.tab.kind] !== undefined) {
        targetFollowTabByKind[loc.tab.kind] = loc.tab.id;
      }
      if (panes.length === 1) {
        if (loc.tab.kind === 'dialog') {
          workspaceMode = 'sessions';
          sessionInspectorOpen = true;
        } else if (loc.tab.kind === 'detail' && loc.tab.boundNodeId) {
          const tActive = getActiveTaskFromState(latestSyncedState);
          const isTopicTab = isNodeInTopicGroupShell(tActive, loc.tab.boundNodeId);
          workspaceMode = isTopicTab ? 'drafts' : 'sessions';
          sessionInspectorOpen = !isTopicTab;
        }
      }
      renderWorkspaceLayout();
      syncSidebarHighlightForTab(loc.tab);
      recordNavHistory();
    }

    function pickOtherPaneIdForSplit(sourcePaneId) {
      const idx = panes.findIndex(p => p.id === sourcePaneId);
      if (panes.length < 2) return null;
      const nextIdx = (idx + 1) % panes.length;
      return panes[nextIdx].id;
    }

    function postSelectionMsgToViewFrame(viewId, msg) {
      if (!msg) return;
      const isSelection = (msg.type === 'selectionUpdate' || msg.type === 'dialogSelectionUpdate' || msg.type === 'taskSelectionUpdate') && !msg.isInitialReady;
      if (isSelection) {
        const key = msg.type + '|' + (msg.nodeId || msg.dialogId || msg.taskId || '') + '|' + (msg.taskId || '') + '|' + (msg.dialogId || '');
        const last = lastSelectionMsgByTab.get(viewId);
        if (last && last.key === key && Date.now() - last.at < 1500) return;
        lastSelectionMsgByTab.set(viewId, { key, at: Date.now() });
      }
      const frame = viewId === 'sidebar' ? sidebarFrame : getTabById(viewId)?.frame;
      if (!frame) return;
      if (!loadedFrames.has(viewId) || !frame.contentWindow) {
        pendingByView[viewId] = pendingByView[viewId] || [];
        pendingByView[viewId].push(msg);
        return;
      }
      frame.contentWindow.postMessage(msg, '*');
    }

    function postSelectionToTabFrame(tab, kind, payload = {}) {
      if (!tab || !tab.frame) return;
      let msg = null;
      if (kind === 'detail' && payload.nodeId) {
        msg = { type: 'selectionUpdate', nodeId: payload.nodeId, taskId: payload.taskId || null };
      } else if (kind === 'taskDetail' && payload.taskId) {
        msg = {
          type: 'taskSelectionUpdate',
          taskId: payload.taskId,
          ...(payload.subTab ? { subTab: payload.subTab } : {}),
          ...(typeof payload.returnNodeId === 'string' ? { returnNodeId: payload.returnNodeId } : {})
        };
      } else if (kind === 'dialog' && payload.dialogId) {
        msg = { type: 'dialogSelectionUpdate', dialogId: payload.dialogId, taskId: payload.taskId || null };
      }
      if (!msg) return;
      postSelectionMsgToViewFrame(tab.id, msg);
    }

    function focusOrMoveExistingTabToPane(existing, targetPane, kind) {
      if (!existing) return null;
      const existingLoc = findTabAndPane(existing.id);
      if (
        existingLoc &&
        targetPane &&
        existingLoc.pane.id !== targetPane.id &&
        existingLoc.pane.activeTabId !== existing.id &&
        existingLoc.pane.tabs.length >= 2
      ) {
        existingLoc.pane.tabs.splice(existingLoc.tabIdx, 1);
        targetPane.tabs.push(existing);
        targetPane.activeTabId = existing.id;
        activePaneId = targetPane.id;
        activeTabId = existing.id;
        existing.lastActiveAt = Date.now();
        if (!existing.pinned && targetFollowTabByKind[existing.kind] !== undefined) {
          targetFollowTabByKind[existing.kind] = existing.id;
        }
        cleanupEmptyPanes();
        renderWorkspaceLayout();
        syncSidebarHighlightForTab(existing);
        return existing;
      }
      if (existingLoc && targetPane && existingLoc.pane.id !== targetPane.id && panes.length >= 2) {
        showAlertCard(
          'info',
          kind === 'detail'
            ? '该内容已在当前视图打开，已为你定位'
            : '该配置页面已在当前视图打开，已为你定位'
        );
      }
      activateTab(existing.id);
      return existing;
    }

    function navigatePaneToObject(paneId, kind, payload = {}) {
      const targetPane = getPaneById(paneId) || getPaneById(activePaneId) || panes[0];
      if (!targetPane) return null;
      const existing = findExistingTabByTarget(kind, payload);
      if (existing) {
        return focusOrMoveExistingTabToPane(existing, targetPane, kind);
      }
      activePaneId = targetPane.id;
      const curTab = targetPane.tabs.find(t => t.id === targetPane.activeTabId);
      if (curTab && curTab.kind === 'newTab') {
        convertNewTab(curTab.id, kind, payload);
        return getTabById(targetPane.activeTabId);
      }
      let target = findFollowTab(kind, targetPane.id, true);
      if (!target) {
        target = createTab(kind, {
          paneId: targetPane.id,
          taskId: payload.taskId || '',
          nodeId: payload.nodeId || '',
          dialogId: payload.dialogId || ''
        });
      } else {
        if (payload.taskId) target.boundTaskId = payload.taskId;
        if (kind === 'detail' && payload.nodeId) target.boundNodeId = payload.nodeId;
        if (kind === 'dialog' && payload.dialogId) target.boundDialogId = payload.dialogId;
        postSelectionToTabFrame(target, kind, payload);
      }
      activateTab(target.id);
      return target;
    }

    function openTargetTab(kind, opts = {}) {
      let resolvedOpts = { ...(opts || {}) };
      // Strict single-task workspace isolation: disallow opening tabs for non-active tasks
      if (
        (kind === 'detail' || kind === 'taskDetail' || kind === 'dialog') &&
        resolvedOpts.taskId &&
        currentWorkspaceTaskId &&
        resolvedOpts.taskId !== currentWorkspaceTaskId
      ) {
        return null;
      }
      if ((kind === 'detail' || kind === 'taskDetail' || kind === 'dialog') && !resolvedOpts.taskId && currentWorkspaceTaskId) {
        resolvedOpts.taskId = currentWorkspaceTaskId;
      }

      // Sync adaptive workspaceMode & inspector visibility with the opened target
      if (resolvedOpts.openInSplit || resolvedOpts.openInNewTab || kind === 'logReader' || kind === 'markdown' || kind === 'newTab') {
        explicitMultiTabActive = true;
      }
      if (kind === 'taskDetail') {
        if (!resolvedOpts.openInSplit) {
          workspaceMode = 'taskDetail';
          sessionInspectorOpen = false;
        } else if (workspaceMode === 'sessions') {
          sessionInspectorOpen = true;
        }
      } else if (kind === 'dialog') {
        workspaceMode = 'sessions';
        sessionInspectorOpen = true;
      } else if (kind === 'detail') {
        const activeTaskForMode = getActiveTaskFromState(latestSyncedState);
        const isTopicNode = Boolean(resolvedOpts.nodeId && isNodeInTopicGroupShell(activeTaskForMode, resolvedOpts.nodeId));
        if (resolvedOpts.fromModeSwitch || (isTopicNode && !resolvedOpts.openInSplit && workspaceMode !== 'sessions')) {
          workspaceMode = 'drafts';
          sessionInspectorOpen = false;
        } else if (!isTopicNode && !resolvedOpts.openInSplit && resolvedOpts.nodeId) {
          workspaceMode = 'sessions';
          sessionInspectorOpen = true;
        } else {
          if (workspaceMode === 'taskDetail') {
            workspaceMode = isTopicNode ? 'drafts' : 'sessions';
          }
          if (workspaceMode === 'sessions') {
            sessionInspectorOpen = true;
          }
        }
      } else if (kind === 'logReader' || kind === 'markdown' || kind === 'newTab') {
        if (workspaceMode === 'sessions') {
          sessionInspectorOpen = true;
        }
      }
      if ((resolvedOpts.openInSplit || resolvedOpts.openInNewTab) && kind === 'detail' && !resolvedOpts.nodeId) {
        const unopened = findFirstUnopenedNodeInActiveTask();
        if (unopened) {
          resolvedOpts = { ...resolvedOpts, taskId: unopened.taskId, nodeId: unopened.nodeId };
        } else {
          const anyDetail = getAllTabs().find(t => t.kind === 'detail');
          if (anyDetail) {
            if (resolvedOpts.openInSplit) {
              showAlertCard('info', '当前主题的内容均已打开，已为你定位');
            }
            activateTab(anyDetail.id);
            return anyDetail;
          }
        }
      }

      let existing = findExistingTabByTarget(kind, resolvedOpts);
      if (!existing && (kind === 'detail' || kind === 'dialog' || kind === 'taskDetail')) {
        existing = getAllTabs().find(t => t.kind === kind) || null;
      }

      if (resolvedOpts.openInSplit) {
        maximizedPaneId = null;
        if (existing) {
          const existingLoc = findTabAndPane(existing.id);
          if (panes.length < MAX_PANES && existingLoc && existingLoc.pane.tabs.length >= 2 && existingLoc.tab.id !== existingLoc.pane.activeTabId) {
            const splitPane = createSplitPaneRight(existingLoc.pane.id, existing);
            if (splitPane) {
              activateTab(existing.id);
              return existing;
            }
          }
          if (kind === 'detail') {
            showAlertCard('info', '同一条内容已在当前视图打开');
          } else {
            showAlertCard('info', '该页面已打开，已为你定位');
          }
          if (kind === 'taskDetail') {
            if (resolvedOpts.subTab) existing.subTab = resolvedOpts.subTab;
            existing.returnNodeId = resolvedOpts.returnNodeId || '';
            postSelectionToTabFrame(existing, 'taskDetail', {
              ...resolvedOpts,
              taskId: existing.boundTaskId || resolvedOpts.taskId,
              returnNodeId: existing.returnNodeId
            });
          }
          activateTab(existing.id);
          return existing;
        }
        let targetPane = null;
        if (panes.length === 1) {
          targetPane = createSplitPaneRight(panes[0].id, kind, {
            taskId: resolvedOpts.taskId || '',
            nodeId: resolvedOpts.nodeId || '',
            dialogId: resolvedOpts.dialogId || '',
            subTab: resolvedOpts.subTab || '',
            returnNodeId: resolvedOpts.returnNodeId || '',
            doNotFollow: true
          });
          if (targetPane) {
            const created = targetPane.tabs[0];
            if (created) activateTab(created.id);
            return created || null;
          }
        } else {
          const otherId = pickOtherPaneIdForSplit(activePaneId);
          targetPane = getPaneById(otherId);
          if (targetPane) {
            const created = createTab(kind, {
              paneId: targetPane.id,
              taskId: resolvedOpts.taskId || '',
              nodeId: resolvedOpts.nodeId || '',
              dialogId: resolvedOpts.dialogId || '',
              subTab: resolvedOpts.subTab || '',
              returnNodeId: resolvedOpts.returnNodeId || '',
              doNotFollow: true
            });
            activateTab(created.id);
            return created;
          }
        }
      }

      if (existing) {
        if (kind === 'taskDetail') {
          if (resolvedOpts.subTab) existing.subTab = resolvedOpts.subTab;
          existing.returnNodeId = resolvedOpts.returnNodeId || '';
          if (!loadedFrames.has(existing.id) && existing.frame) {
            existing.frame.src = buildViewFrameUrl(existing);
          }
          postSelectionToTabFrame(existing, 'taskDetail', {
            ...resolvedOpts,
            taskId: existing.boundTaskId || resolvedOpts.taskId,
            returnNodeId: existing.returnNodeId
          });
        } else if (kind === 'detail') {
          if (resolvedOpts.taskId) existing.boundTaskId = resolvedOpts.taskId;
          if (resolvedOpts.nodeId && existing.boundNodeId !== resolvedOpts.nodeId) {
            existing.boundNodeId = resolvedOpts.nodeId;
            postSelectionToTabFrame(existing, 'detail', {
              nodeId: resolvedOpts.nodeId,
              taskId: existing.boundTaskId || resolvedOpts.taskId || ''
            });
          }
        } else if (kind === 'dialog') {
          if (resolvedOpts.taskId) existing.boundTaskId = resolvedOpts.taskId;
          if (resolvedOpts.dialogId && existing.boundDialogId !== resolvedOpts.dialogId) {
            existing.boundDialogId = resolvedOpts.dialogId;
            postSelectionToTabFrame(existing, 'dialog', {
              dialogId: resolvedOpts.dialogId,
              taskId: existing.boundTaskId || resolvedOpts.taskId || ''
            });
          }
        }
        return focusOrMoveExistingTabToPane(existing, getPaneById(activePaneId) || panes[0], kind);
      }

      if (resolvedOpts.openInNewTab) {
        const created = createTab(kind, {
          paneId: activePaneId,
          taskId: resolvedOpts.taskId || '',
          nodeId: resolvedOpts.nodeId || '',
          dialogId: resolvedOpts.dialogId || '',
          subTab: resolvedOpts.subTab || '',
          returnNodeId: resolvedOpts.returnNodeId || '',
          doNotFollow: true
        });
        activateTab(created.id);
        return created;
      }

      const targetPane = getPaneById(activePaneId) || panes[0];
      const strictPaneOnly = panes.length >= 2;

      // If active pane currently shows a New Tab launcher, replace it directly with the clicked item
      const activeInTarget = targetPane.tabs.find(t => t.id === targetPane.activeTabId);
      if (activeInTarget && activeInTarget.kind === 'newTab' && (kind === 'detail' || kind === 'taskDetail' || kind === 'dialog')) {
        convertNewTab(activeInTarget.id, kind, {
          taskId: resolvedOpts.taskId || '',
          nodeId: resolvedOpts.nodeId || '',
          dialogId: resolvedOpts.dialogId || '',
          subTab: resolvedOpts.subTab || '',
          returnNodeId: resolvedOpts.returnNodeId || ''
        });
        return getTabById(targetPane.activeTabId);
      }

      let target = findFollowTab(kind, targetPane.id, strictPaneOnly);
      if (!target) {
        target = createTab(kind, {
          paneId: targetPane.id,
          taskId: resolvedOpts.taskId || '',
          nodeId: resolvedOpts.nodeId || '',
          dialogId: resolvedOpts.dialogId || '',
          subTab: resolvedOpts.subTab || '',
          returnNodeId: resolvedOpts.returnNodeId || ''
        });
      } else {
        if (resolvedOpts.taskId) target.boundTaskId = resolvedOpts.taskId;
        if (kind === 'detail' && resolvedOpts.nodeId) target.boundNodeId = resolvedOpts.nodeId;
        if (kind === 'dialog' && resolvedOpts.dialogId) target.boundDialogId = resolvedOpts.dialogId;
        if (kind === 'taskDetail') {
          if (resolvedOpts.subTab) target.subTab = resolvedOpts.subTab;
          target.returnNodeId = resolvedOpts.returnNodeId || '';
        }
        postSelectionToTabFrame(target, kind, {
          ...resolvedOpts,
          ...(kind === 'taskDetail' ? { returnNodeId: target.returnNodeId } : {})
        });
        if (kind === 'logReader' && target.frame) {
          target.frame.src = buildViewFrameUrl(target, true);
        } else if (kind === 'markdown' && target.mdTextareaEl) {
          target.mdTextareaEl.value = latestMarkdownText;
          target.markdownText = latestMarkdownText;
          target.markdownTaskTitle = latestMarkdownTaskTitle;
          if (target.mdTitleEl) target.mdTitleEl.textContent = '📄 Markdown 导出 · ' + latestMarkdownTaskTitle;
        }
      }

      const loc = findTabAndPane(target.id);
      if (loc) {
        target.lastActiveAt = Date.now();
        loc.pane.activeTabId = target.id;
        if (!target.pinned && targetFollowTabByKind[kind] !== undefined) {
          targetFollowTabByKind[kind] = target.id;
        }
        activePaneId = loc.pane.id;
        activeTabId = target.id;
      }
      renderWorkspaceLayout();
      syncSidebarHighlightForTab(target);
      recordNavHistory();
      return target;
    }

    function openNewLauncherTab(paneId) {
      explicitMultiTabActive = true;
      if (workspaceMode === 'sessions') sessionInspectorOpen = true;
      const targetPaneId = (paneId && getPaneById(paneId)) ? paneId : activePaneId;
      const nt = createTab('newTab', { paneId: targetPaneId });
      activateTab(nt.id);
    }

    function splitTabIntoRightPane(tabId, anchorTabId) {
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      maximizedPaneId = null;
      if (panes.length >= MAX_PANES) {
        // Move to another pane cleanly if already at max panes
        const otherId = pickOtherPaneIdForSplit(loc.pane.id);
        if (otherId) handleDropTabOnPane(tabId, otherId, 'center');
        return;
      }
      const anchorLoc = anchorTabId ? findTabAndPane(anchorTabId) : null;
      const anchorPaneId = anchorLoc ? anchorLoc.pane.id : loc.pane.id;
      if (loc.pane.id !== anchorPaneId) {
        // Already in separate panes! Just ensure both are active in their panes
        loc.pane.activeTabId = tabId;
        if (anchorLoc) anchorLoc.pane.activeTabId = anchorTabId;
        activePaneId = loc.pane.id;
        activeTabId = tabId;
        renderWorkspaceLayout();
        return;
      }
      if (loc.pane.tabs.length <= 1) return;
      const newP = createSplitPaneRight(anchorPaneId, loc.tab);
      if (newP) {
        activePaneId = newP.id;
        activeTabId = loc.tab.id;
        renderWorkspaceLayout();
      }
    }

    function exitAllSplit(focusTabId) {
      if (panes.length <= 1 && !maximizedPaneId) return;
      maximizedPaneId = null;
      const primary = panes[0];
      while (panes.length > 1) {
        const extra = panes.pop();
        if (extra) {
          extra.tabs.forEach(t => {
            if (t.kind === 'newTab' && primary.tabs.length > 0) {
              if (t.slot && t.slot.parentNode) t.slot.remove();
              delete pendingByView[t.id];
            } else {
              primary.tabs.push(t);
            }
          });
        }
      }
      const chosen = focusTabId && findTabAndPane(focusTabId) ? focusTabId : (primary.tabs[0]?.id || '');
      primary.activeTabId = chosen;
      activePaneId = primary.id;
      activeTabId = chosen;
      renderWorkspaceLayout();
    }

    function duplicateTab(tabId) {
      const loc = findTabAndPane(tabId);
      if (!loc) return null;
      const src = loc.tab;
      return createTab(src.kind, {
        paneId: loc.pane.id,
        title: src.title,
        taskId: src.boundTaskId || '',
        nodeId: src.boundNodeId || '',
        dialogId: src.boundDialogId || '',
        markdownText: src.markdownText,
        markdownTaskTitle: src.markdownTaskTitle,
        doNotFollow: true
      });
    }

    function moveTabOrderInPane(tabId, delta) {
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      const nextIdx = loc.tabIdx + delta;
      if (nextIdx < 0 || nextIdx >= loc.pane.tabs.length) return;
      const [item] = loc.pane.tabs.splice(loc.tabIdx, 1);
      loc.pane.tabs.splice(nextIdx, 0, item);
      renderWorkspaceLayout();
    }

    function closeTab(tabId) {
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      const { tab, pane, tabIdx } = loc;
      const totalTabs = getAllTabs().length;
      if (totalTabs === 1 && tab.kind === 'newTab') return;

      if (tab.slot && tab.slot.parentNode) tab.slot.remove();
      pane.tabs.splice(tabIdx, 1);
      delete pendingByView[tabId];
      loadedFrames.delete(tabId);
      api.notifyViewClosed(tabId);

      if (pane.tabs.length > 0 && pane.activeTabId === tabId) {
        const nextInPane = pane.tabs[tabIdx] || pane.tabs[tabIdx - 1] || pane.tabs[0];
        pane.activeTabId = nextInPane ? nextInPane.id : '';
      }
      cleanupEmptyPanes();
      const activePane = getPaneById(activePaneId) || panes[0];
      activeTabId = activePane.activeTabId || (activePane.tabs[0]?.id || '');
      renderWorkspaceLayout();
      syncSidebarHighlightForTab(getTabById(activeTabId));
      recordNavHistory();
    }

    function closeOtherTabsInPane(keepTabId) {
      const loc = findTabAndPane(keepTabId);
      if (!loc) return;
      const toClose = loc.pane.tabs.filter(t => t.id !== keepTabId && !t.pinned).map(t => t.id);
      toClose.forEach(id => closeTab(id));
    }

    function closeTabsToRightInPane(anchorTabId) {
      const loc = findTabAndPane(anchorTabId);
      if (!loc) return;
      const toClose = loc.pane.tabs.slice(loc.tabIdx + 1).filter(t => !t.pinned).map(t => t.id);
      toClose.forEach(id => closeTab(id));
    }

    function captureWorkspaceSnapshot(taskId) {
      if (!taskId) return;
      workspaceSnapshotsByTask[taskId] = {
        panes: panes.map(p => ({
          id: p.id,
          weight: p.weight || 1,
          activeTabId: p.activeTabId,
          tabs: p.tabs
            .filter(t => !t.boundTaskId || t.boundTaskId === taskId)
            .map(t => ({
              id: t.id,
              kind: t.kind,
              title: t.title,
              pinned: Boolean(t.pinned),
              boundTaskId: taskId,
              boundNodeId: t.boundNodeId || '',
              boundDialogId: t.boundDialogId || '',
              subTab: t.subTab || '',
              markdownText: t.markdownText,
              markdownTaskTitle: t.markdownTaskTitle
            }))
        })).filter(p => p.tabs.length > 0),
        activePaneId,
        activeTabId,
        maximizedPaneId,
        workspaceMode,
        sessionInspectorOpen
      };
    }

    function switchWorkspaceScope(nextTaskId, stateObj) {
      const prevTaskId = currentWorkspaceTaskId;
      if (prevTaskId && Array.isArray(stateObj?.tasks) && stateObj.tasks.some(t => t.id === prevTaskId)) {
        captureWorkspaceSnapshot(prevTaskId);
      }
      currentWorkspaceTaskId = nextTaskId || '';

      const nextTask = nextTaskId && Array.isArray(stateObj?.tasks)
        ? (stateObj.tasks.find(t => t.id === nextTaskId) || null)
        : null;
      const validNodeIds = new Set(Array.isArray(nextTask?.nodes) ? nextTask.nodes.map(n => n.id) : []);
      const validDialogIds = new Set(Array.isArray(nextTask?.dialogs) ? nextTask.dialogs.filter(d => !d.archived).map(d => d.id) : []);

      const snap = nextTaskId ? workspaceSnapshotsByTask[nextTaskId] : null;
      const seenDetailNodeIds = new Set();
      let planPanes = [];
      if (snap && Array.isArray(snap.panes)) {
        snap.panes.forEach(sp => {
          const validTabs = [];
          (sp.tabs || []).forEach(dt => {
            if (dt.kind === 'detail') {
              let nid = dt.boundNodeId || '';
              if (nid && !validNodeIds.has(nid)) {
                nid = pickPreferredDefaultNodeIdShell(nextTask);
              }
              if (nid && seenDetailNodeIds.has(nid)) return;
              if (nid) seenDetailNodeIds.add(nid);
              validTabs.push({ ...dt, boundTaskId: nextTaskId, boundNodeId: nid });
            } else if (dt.kind === 'dialog') {
              if (dt.boundDialogId && !validDialogIds.has(dt.boundDialogId)) return;
              validTabs.push({ ...dt, boundTaskId: nextTaskId });
            } else if (dt.kind === 'taskDetail') {
              validTabs.push({ ...dt, boundTaskId: nextTaskId });
            } else {
              validTabs.push({ ...dt, boundTaskId: nextTaskId });
            }
          });
          if (validTabs.length > 0) {
            planPanes.push({
              id: sp.id || allocPaneId(),
              weight: sp.weight || 1,
              activeTabId: validTabs.some(t => t.id === sp.activeTabId) ? sp.activeTabId : validTabs[0].id,
              tabs: validTabs
            });
          }
        });
      }

      if (planPanes.length === 0) {
        const defaultNodeId = pickPreferredDefaultNodeIdShell(nextTask);
        planPanes = [{
          id: 'pane_1',
          weight: 1,
          activeTabId: 'detail',
          tabs: [{
            id: 'detail',
            kind: 'detail',
            title: DEFAULT_TITLES.detail,
            pinned: false,
            boundTaskId: nextTaskId,
            boundNodeId: defaultNodeId,
            boundDialogId: ''
          }]
        }];
      }

      const liveDetailTab = getTabById('detail');
      const wantsDetailReuse = Boolean(liveDetailTab && planPanes.some(p => p.tabs.some(t => t.id === 'detail' && t.kind === 'detail')));
      const keepIds = wantsDetailReuse ? new Set(['detail']) : new Set();

      getAllTabs().forEach(t => {
        if (!keepIds.has(t.id)) {
          if (t.slot && t.slot.parentNode) t.slot.remove();
          delete pendingByView[t.id];
          loadedFrames.delete(t.id);
          api.notifyViewClosed(t.id);
        }
      });

      panes.length = 0;
      Object.keys(targetFollowTabByKind).forEach(k => { targetFollowTabByKind[k] = ''; });
      maximizedPaneId = null;

      planPanes.forEach(pp => {
        const paneObj = { id: pp.id, weight: pp.weight || 1, tabs: [], activeTabId: pp.activeTabId };
        panes.push(paneObj);
        pp.tabs.forEach(desc => {
          if (desc.id === 'detail' && wantsDetailReuse && liveDetailTab) {
            liveDetailTab.title = desc.title || DEFAULT_TITLES.detail;
            liveDetailTab.pinned = Boolean(desc.pinned);
            liveDetailTab.boundTaskId = nextTaskId;
            liveDetailTab.boundNodeId = desc.boundNodeId || '';
            liveDetailTab.boundDialogId = '';
            liveDetailTab.lastActiveAt = Date.now();
            paneObj.tabs.push(liveDetailTab);
            if (!liveDetailTab.pinned && !targetFollowTabByKind.detail) {
              targetFollowTabByKind.detail = liveDetailTab.id;
            }
            const fallbackDefaultId = pickPreferredDefaultNodeIdShell(nextTask);
            if (nextTask && (desc.boundNodeId || fallbackDefaultId)) {
              postSelectionToTabFrame(liveDetailTab, 'detail', {
                taskId: nextTaskId,
                nodeId: desc.boundNodeId || fallbackDefaultId
              });
            }
          } else {
            createTab(desc.kind, {
              explicitId: desc.id,
              paneId: paneObj.id,
              title: desc.title,
              pinned: desc.pinned,
              taskId: nextTaskId,
              nodeId: desc.boundNodeId || '',
              dialogId: desc.boundDialogId || '',
              subTab: (desc.kind === 'taskDetail' && pendingOpenTabAfterSwitch && pendingOpenTabAfterSwitch.tab === 'taskDetail' && (!pendingOpenTabAfterSwitch.opts.taskId || pendingOpenTabAfterSwitch.opts.taskId === nextTaskId) && pendingOpenTabAfterSwitch.opts.subTab)
                ? pendingOpenTabAfterSwitch.opts.subTab
                : (desc.subTab || ''),
              markdownText: desc.markdownText,
              markdownTaskTitle: desc.markdownTaskTitle,
              doNotFollow: Boolean(desc.pinned)
            });
          }
        });
      });

      const targetActivePane = (snap && snap.activePaneId && getPaneById(snap.activePaneId)) ? snap.activePaneId : panes[0].id;
      activePaneId = targetActivePane;
      const ap = getPaneById(activePaneId) || panes[0];
      activeTabId = (snap && snap.activeTabId && getTabById(snap.activeTabId)) ? snap.activeTabId : (ap.activeTabId || (ap.tabs[0]?.id || ''));
      if (snap && snap.maximizedPaneId && getPaneById(snap.maximizedPaneId)) {
        maximizedPaneId = snap.maximizedPaneId;
      }

      const activeTabObj = getTabById(activeTabId);
      if (snap && activeTabObj && activeTabObj.kind === 'detail' && activeTabObj.boundNodeId) {
        restoredNodeGuard = { taskId: nextTaskId, nodeId: activeTabObj.boundNodeId, expiresAt: Date.now() + 260 };
      } else {
        restoredNodeGuard = { taskId: '', nodeId: '', expiresAt: 0 };
      }

      if (snap && snap.workspaceMode) {
        workspaceMode = snap.workspaceMode;
        sessionInspectorOpen = Boolean(snap.sessionInspectorOpen);
      } else {
        workspaceMode = 'sessions';
        sessionInspectorOpen = false;
      }
      explicitMultiTabActive = false;
      inspectPinnedByUser = false;

      renderWorkspaceLayout();
      if (pendingNavRestore && pendingNavRestore.taskId === nextTaskId) {
        const restoreTarget = pendingNavRestore;
        pendingNavRestore = null;
        isRestoringNavHistory = true;
        try {
          applyNavEntry(restoreTarget);
        } finally {
          isRestoringNavHistory = false;
        }
        renderNavHistoryButtons();
      } else {
        if ((sessionInspectorOpen || workspaceMode === 'drafts') && activeTabObj && activeTabObj.kind === 'detail' && activeTabObj.boundNodeId) {
          syncSidebarHighlightForTab(activeTabObj);
          if (snap) {
            api.sendViewMessage('sidebar', { type: 'selectNode', nodeId: activeTabObj.boundNodeId, openEditor: false, sourceId: 'shell' });
          }
        }
        recordNavHistory();
      }

      if (pendingOpenTabAfterSwitch) {
        const queued = pendingOpenTabAfterSwitch;
        pendingOpenTabAfterSwitch = null;
        if (queued.expiresAt >= Date.now() && (!queued.opts.taskId || queued.opts.taskId === currentWorkspaceTaskId)) {
          openTargetTab(queued.tab, queued.opts);
        }
      }
    }

    function enforceStrictTaskScopeOnTabs() {
      if (!currentWorkspaceTaskId) return;
      const foreignIds = [];
      getAllTabs().forEach(t => {
        if ((t.kind === 'detail' || t.kind === 'taskDetail' || t.kind === 'dialog') && t.boundTaskId && t.boundTaskId !== currentWorkspaceTaskId) {
          foreignIds.push(t.id);
        }
      });
      foreignIds.forEach(id => {
        if (getAllTabs().length > 1) closeTab(id);
      });
    }

    // Initial default tab: 需求指令详情页
    const initialDetailTab = createTab('detail', { explicitId: 'detail', paneId: 'pane_1', title: 'AI 协作详情' });
    panes[0].activeTabId = initialDetailTab.id;
    renderWorkspaceLayout();

    // Bridge child iframe -> Main Process & Tab metadata & Pane focus
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (!data) return;
      if (data.__acpSidebarNodeDrag === 'start' && data.nodeId) {
        draggingSidebarNode = { nodeId: data.nodeId, taskId: data.taskId || '' };
        document.body.classList.add('is-dragging-sidebar-node');
        return;
      }
      if (data.__acpSidebarNodeDrag === 'end') {
        clearSidebarNodeDrag();
        return;
      }
      if (data.__acpShellDismissPopovers) {
        hideAllShellPopovers();
        return;
      }
      if (data.__acpShellEscape) {
        hideAllShellPopovers();
        if (!confirmModal.classList.contains('hidden')) {
          finishConfirm(undefined);
        } else if (workspaceMode === 'sessions' && sessionInspectorOpen) {
          closeSessionInspector();
        }
        return;
      }
      if (data.__acpSwitchWorkspaceMode) {
        enterWorkspaceMode(data.mode, { openInspector: Boolean(data.openInspector), nodeId: data.nodeId || '' });
        return;
      }
      if (data.__acpCloseSessionInspector) {
        closeSessionInspector();
        return;
      }
      if (data.__acpPaneFocus) {
        hideAllShellPopovers();
        if (data.viewId) {
          focusPaneByTabId(data.viewId);
          recordNavHistory(true);
        }
        return;
      }
      if (data.__acpSwitchNodeInTab) {
        const srcTab = getTabById(data.viewId);
        const existing = findExistingTabByTarget('detail', { nodeId: data.nodeId });
        if (existing && existing.id !== data.viewId) {
          restoringNavGuard = { key: '', expiresAt: 0 };
          activateTab(existing.id);
          return;
        }
        if (srcTab) {
          if (typeof data.taskId === 'string' && data.taskId) srcTab.boundTaskId = data.taskId;
          srcTab.boundNodeId = data.nodeId || '';
          postSelectionToTabFrame(srcTab, 'detail', { nodeId: data.nodeId, taskId: srcTab.boundTaskId });
          if (srcTab.id === activeTabId) {
            syncSidebarHighlightForTab(srcTab);
            recordNavHistory(true);
          }
        }
        return;
      }
      if (data.__acpTabMeta) {
        const tab = getTabById(data.viewId);
        const metaTaskId = typeof data.taskId === 'string' ? data.taskId : '';
        if (tab && metaTaskId && currentWorkspaceTaskId && metaTaskId !== currentWorkspaceTaskId) {
          return;
        }
        if (tab) {
          let changed = false;
          if (typeof data.title === 'string' && data.title.trim() && tab.title !== data.title.trim()) {
            tab.title = data.title.trim();
            changed = true;
          }
          if (typeof data.taskId === 'string') tab.boundTaskId = data.taskId;
          if (typeof data.nodeId === 'string') tab.boundNodeId = data.nodeId;
          if (typeof data.dialogId === 'string') tab.boundDialogId = data.dialogId;
          if (typeof data.subTab === 'string') tab.subTab = data.subTab;
          if (typeof data.isSessionTurn === 'boolean' && tab.isSessionTurn !== data.isSessionTurn) {
            tab.isSessionTurn = data.isSessionTurn;
            changed = true;
          }
          if (typeof data.dialogLabel === 'string' && tab.dialogLabel !== data.dialogLabel) {
            tab.dialogLabel = data.dialogLabel;
            changed = true;
          }
          if (typeof data.aiTool === 'string' && tab.aiTool !== data.aiTool) {
            tab.aiTool = data.aiTool;
            changed = true;
          }
          if (changed) {
            const tEl = document.getElementById('tab-title-' + tab.id);
            if (tEl) tEl.textContent = tab.title;
            if (tab.id === activeTabId) {
              applyWorkbenchModeLayout();
            }
          }
          if (tab.id === activeTabId) {
            recordNavHistory();
          }
        }
        return;
      }
      if (data.__acpImagePreview) {
        openImageLightbox(data.items, data.index, data.sourceViewId);
        return;
      }
      if (data.__acpSidebarReady) {
        syncSidebarWorkbenchMode();
        return;
      }
      if (data.__acpOpenQuickSearch) {
        openQuickSearch();
        return;
      }
      if (!data.__acpViewMsg) return;
      const viewId = data.viewId;
      const msg = data.msg;
      api.sendViewMessage(viewId, msg);
    });

    function clearAllResizeStates() {
      if (resizing) {
        resizing = false;
        splitResizer.classList.remove('is-dragging');
        const w = parseInt(sidebarPane.style.width || '', 10);
        if (Number.isFinite(w)) api.saveSidebarWidth(w);
      }
      if (activePaneResizer) {
        activePaneResizer.dragEl.classList.remove('is-dragging');
        activePaneResizer = null;
      }
      document.body.classList.remove('is-resizing');
    }

    window.addEventListener('dragend', () => {
      clearAllDragStates();
    });
    window.addEventListener('blur', () => {
      clearAllDragStates();
      clearAllResizeStates();
      hideAllShellPopovers();
    });
    let lastShellFocusMetaAt = 0;
    window.addEventListener('focus', () => {
      if (Date.now() - lastShellFocusMetaAt < 8000) return;
      lastShellFocusMetaAt = Date.now();
      if (loadedFrames.has('sidebar') && sidebarFrame && sidebarFrame.contentWindow) {
        try { sidebarFrame.contentWindow.postMessage({ __acpRefreshSidebarMeta: true }, '*'); } catch {}
      }
    });

    // Bridge Main Process -> child iframe (with per-tab selection routing & single-task scoping!)
    api.onViewMessage((viewId, msg) => {
      if (msg && msg.type === 'nodeTextPatched' && latestSyncedState && Array.isArray(latestSyncedState.tasks) && msg.nodeId) {
        const patchField = msg.field === 'waitingNotes' ? 'waitingNotes' : (msg.field === 'promptText' ? 'promptText' : '');
        if (patchField) {
          const stack = [];
          const tList = msg.taskId
            ? latestSyncedState.tasks.filter(t => t && t.id === msg.taskId)
            : latestSyncedState.tasks;
          for (const t of tList) {
            if (t && Array.isArray(t.nodes)) {
              for (const n of t.nodes) stack.push(n);
            }
          }
          while (stack.length > 0) {
            const cur = stack.pop();
            if (!cur) continue;
            if (cur.id === msg.nodeId) {
              cur[patchField] = typeof msg.value === 'string' ? msg.value : '';
              if (msg.hasRefsPatch) {
                if (Array.isArray(msg.refs) && msg.refs.length > 0) cur.refs = msg.refs;
                else delete cur.refs;
              }
              if (typeof msg.updatedAt === 'number' && isFinite(msg.updatedAt)) {
                cur.updatedAt = msg.updatedAt;
              }
              break;
            }
            if (Array.isArray(cur.children) && cur.children.length > 0) {
              for (const c of cur.children) stack.push(c);
            }
          }
        }
        if (typeof refreshQuickSearchIfOpen === 'function') {
          refreshQuickSearchIfOpen();
        }
      }

      if (msg && msg.type === 'stateUpdate' && msg.state) {
        latestSyncedState = msg.state;
        if (typeof refreshQuickSearchIfOpen === 'function') {
          refreshQuickSearchIfOpen();
        }
        if (viewId === 'sidebar') {
          const resolvedTask = getActiveTaskFromState(msg.state);
          const nextTaskId = resolvedTask ? resolvedTask.id : '';
          if (!currentWorkspaceTaskId && nextTaskId) {
            currentWorkspaceTaskId = nextTaskId;
            getAllTabs().forEach(t => {
              if (!t.boundTaskId && (t.kind === 'detail' || t.kind === 'taskDetail' || t.kind === 'dialog')) {
                t.boundTaskId = nextTaskId;
              }
            });
          } else if (nextTaskId && nextTaskId !== currentWorkspaceTaskId) {
            switchWorkspaceScope(nextTaskId, msg.state);
          } else {
            enforceStrictTaskScopeOnTabs();
          }
          if (typeof renderTopbarTaskContext === 'function') {
            renderTopbarTaskContext();
          }
        }
        // Guard against duplicate detail tabs converging on the same nodeId after deletion fallback
        const seenDetailNodeIds = new Set();
        const duplicateDetailTabIds = [];
        getAllTabs().forEach(t => {
          if (t.kind === 'detail' && t.boundNodeId) {
            if (seenDetailNodeIds.has(t.boundNodeId)) {
              duplicateDetailTabIds.push(t.id);
            } else {
              seenDetailNodeIds.add(t.boundNodeId);
            }
          }
        });
        duplicateDetailTabIds.forEach(dupId => {
          if (dupId !== activeTabId) closeTab(dupId);
        });
        getAllTabs().forEach(t => {
          if (t.kind === 'newTab' && t.launcherRoot) {
            t.launcherRoot.innerHTML = '<div class="newtab-inner"><div class="newtab-hero">从左侧选择一条草稿或对话即可打开</div></div>';
          }
        });
      }

      if (msg && !msg.isInitialReady) {
        const strictPane = panes.length >= 2;
        if (msg.type === 'selectionUpdate') {
          if (
            restoredNodeGuard.taskId &&
            restoredNodeGuard.taskId === currentWorkspaceTaskId &&
            Date.now() < restoredNodeGuard.expiresAt &&
            msg.nodeId !== restoredNodeGuard.nodeId
          ) {
            return;
          }
          if (restoredNodeGuard.taskId === currentWorkspaceTaskId && msg.nodeId === restoredNodeGuard.nodeId) {
            restoredNodeGuard = { taskId: '', nodeId: '', expiresAt: 0 };
          }
          if (msg.taskId && currentWorkspaceTaskId && msg.taskId !== currentWorkspaceTaskId) {
            return;
          }
          const follow = findFollowTab('detail', activePaneId, strictPane);
          if (!follow || viewId !== follow.id) return;
          const prevNodeId = follow.boundNodeId || '';
          if (typeof msg.taskId === 'string') follow.boundTaskId = msg.taskId;
          follow.boundNodeId = msg.nodeId || '';
          if (follow.id === activeTabId && follow.boundNodeId && follow.boundNodeId !== prevNodeId) {
            syncSidebarHighlightForTab(follow);
          }
          recordNavHistory();
        } else if (msg.type === 'taskSelectionUpdate') {
          if (msg.taskId && currentWorkspaceTaskId && msg.taskId !== currentWorkspaceTaskId) {
            return;
          }
          const follow = findFollowTab('taskDetail', activePaneId, strictPane);
          if (!follow || viewId !== follow.id) return;
          follow.boundTaskId = msg.taskId || '';
          recordNavHistory();
        } else if (msg.type === 'dialogSelectionUpdate') {
          if (msg.taskId && currentWorkspaceTaskId && msg.taskId !== currentWorkspaceTaskId) {
            return;
          }
          const follow = findFollowTab('dialog', activePaneId, strictPane);
          if (!follow || viewId !== follow.id) return;
          const prevDlgId = follow.boundDialogId || '';
          if (typeof msg.taskId === 'string') follow.boundTaskId = msg.taskId;
          follow.boundDialogId = msg.dialogId || '';
          if (follow.id === activeTabId && follow.boundDialogId && follow.boundDialogId !== prevDlgId) {
            syncSidebarHighlightForTab(follow);
          }
          recordNavHistory();
        }
      }

      postSelectionMsgToViewFrame(viewId, msg);
    });

    if (btnModeSessionsEl) {
      btnModeSessionsEl.addEventListener('click', () => enterWorkspaceMode('sessions', { openInspector: false }));
    }
    if (btnModeDraftsEl) {
      btnModeDraftsEl.addEventListener('click', () => enterWorkspaceMode('drafts'));
    }
    if (inspectMiniTitleEl) {
      inspectMiniTitleEl.title = '点击在左栏定位当前项';
      inspectMiniTitleEl.style.cursor = 'pointer';
      inspectMiniTitleEl.addEventListener('click', () => {
        const curTab = getTabById(activeTabId);
        if (curTab) locateTabInSidebar(curTab);
      });
    }
    const btnInspectOpenOverviewEl = document.getElementById('btn-inspect-open-overview');
    if (btnInspectOpenOverviewEl) {
      btnInspectOpenOverviewEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const curTab = getTabById(activeTabId);
        if (!curTab || !curTab.boundDialogId) return;
        api.sendViewMessage('sidebar', {
          type: 'openDialogOverview',
          taskId: curTab.boundTaskId || currentWorkspaceTaskId || '',
          dialogId: curTab.boundDialogId,
          groupKey: curTab.boundDialogId,
          preserveFocus: false
        });
      });
    }
    const btnInspectBackEl = document.getElementById('btn-inspect-back');
    if (btnInspectBackEl) {
      btnInspectBackEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        goNavHistory(-1);
      });
    }
    const btnCloseInspectorEl = document.getElementById('btn-close-inspector');
    if (btnCloseInspectorEl) {
      btnCloseInspectorEl.addEventListener('click', () => closeSessionInspector());
    }
    if (inspectOverlayBackdropEl) {
      inspectOverlayBackdropEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeSessionInspector();
      });
    }
    const btnDraftsEmptyCreateEl = document.getElementById('btn-drafts-empty-create');
    if (btnDraftsEmptyCreateEl) {
      btnDraftsEmptyCreateEl.addEventListener('click', () => {
        if (loadedFrames.has('sidebar') && sidebarFrame && sidebarFrame.contentWindow) {
          try { sidebarFrame.contentWindow.postMessage({ type: 'triggerQuickRecordTodo' }, '*'); } catch {}
        }
      });
    }

    // Topbar commands & dropdown
    document.querySelectorAll('[data-cmd]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const cmd = btn.getAttribute('data-cmd');
        hideMoreMenu();
        if (cmd) api.runCommand(cmd);
      });
    });

    const moreMenu = document.getElementById('more-menu');
    const moreBtn = document.getElementById('btn-more-menu');
    const taskCtxBtn = document.getElementById('btn-task-context');
    const topbarTaskTitleEl = document.getElementById('topbar-task-title');
    const topbarTaskBadgeEl = document.getElementById('topbar-task-badge');
    const taskCtxPopover = document.getElementById('task-ctx-popover');
    const taskCtxSearch = document.getElementById('task-ctx-search');
    const taskCtxList = document.getElementById('task-ctx-list');
    const taskProjectsBtn = document.getElementById('btn-task-projects');
    const projectLinksPopover = document.getElementById('project-links-popover');

    function hideMoreMenu() {
      moreMenu.classList.add('hidden');
    }
    function hideTaskCtxPopover() {
      taskCtxPopover.classList.add('hidden');
    }
    function hideProjectLinksPopover() {
      projectLinksPopover.classList.add('hidden');
    }
    function hideAllShellPopovers(except) {
      if (except !== 'tabCtx') hideTabCtxMenu();
      if (except !== 'more') hideMoreMenu();
      if (except !== 'taskCtx') hideTaskCtxPopover();
      if (except !== 'projectLinks') hideProjectLinksPopover();
      if (except !== 'outlineJobs' && typeof hideOutlineJobsPopover === 'function') hideOutlineJobsPopover();
    }

    function renderTopbarTaskContext() {
      const task = getActiveTaskFromState(latestSyncedState);
      if (!taskCtxBtn || !topbarTaskTitleEl || !topbarTaskBadgeEl) return;
      if (!task) {
        topbarTaskTitleEl.textContent = '暂无主题';
        document.title = 'AI Collab Planner';
        topbarTaskBadgeEl.classList.add('hidden');
        if (topbarDraftCountEl) {
          topbarDraftCountEl.textContent = '';
          topbarDraftCountEl.classList.add('hidden');
        }
        taskCtxBtn.classList.remove('is-archived');
        if (taskProjectsBtn) {
          const projLbl = document.getElementById('topbar-projects-label');
          if (projLbl) projLbl.textContent = '目录';
          taskProjectsBtn.classList.add('is-muted-empty');
          taskProjectsBtn.title = '暂未选择主题';
        }
        return;
      }

      const allTasksForTopbar = Array.isArray(latestSyncedState && latestSyncedState.tasks) ? latestSyncedState.tasks : [];
      taskCtxBtn.classList.toggle('is-archived', Boolean(task.archived));
      topbarTaskTitleEl.textContent = task.title || '未命名主题';
      document.title = (task.title || '未命名主题') + ' — AI Collab Planner';
      taskCtxBtn.title = '当前主题：' + (task.title || '未命名主题') + '（点击或按 Cmd+K 快速切换，点右侧 🪟 可开独立窗口）';

      const nodes = Array.isArray(task.nodes) ? task.nodes : [];
      const activeDialogs = (Array.isArray(task.dialogs) ? task.dialogs : []).filter(
        d => d && !d.archived && resolveDialogKindShell(d) !== 'topic'
      );
      if (railSessionsCountEl) {
        if (activeDialogs.length > 0) {
          railSessionsCountEl.textContent = String(activeDialogs.length);
          railSessionsCountEl.classList.remove('hidden');
        } else {
          railSessionsCountEl.textContent = '';
          railSessionsCountEl.classList.add('hidden');
        }
      }
      const draftNodes = getDraftNodesInTaskShell(task);
      const pendingDraftCount = draftNodes.filter(n => n.status !== 'done').length;
      if (topbarDraftCountEl) {
        if (pendingDraftCount > 0) {
          topbarDraftCountEl.textContent = String(pendingDraftCount);
          topbarDraftCountEl.classList.remove('hidden');
        } else {
          topbarDraftCountEl.textContent = '';
          topbarDraftCountEl.classList.add('hidden');
        }
      }
      if (task.archived) {
        topbarTaskBadgeEl.textContent = '已归档';
        topbarTaskBadgeEl.classList.remove('hidden');
      } else {
        topbarTaskBadgeEl.classList.add('hidden');
      }
      if (workspaceMode === 'drafts') {
        applyWorkbenchModeLayout();
      }

      const ddArch = document.getElementById('dd-archive-task');
      if (ddArch) ddArch.textContent = task.archived ? '↩ 取消归档当前主题' : '📦 归档当前主题';
      const ctxArch = document.getElementById('task-ctx-archive-btn');
      if (ctxArch) ctxArch.textContent = task.archived ? '↩ 恢复当前' : '📦 归档当前';

      if (taskProjectsBtn) {
        const links = getTaskProjectLinksFromTask(task, allTasksForTopbar);
        const projLbl = document.getElementById('topbar-projects-label');
        if (links.length === 0) {
          if (projLbl) projLbl.textContent = '打开文件夹';
          taskProjectsBtn.classList.add('is-muted-empty');
          taskProjectsBtn.title = '暂未关联项目文件夹（点击去「主题设置」添加）';
        } else if (links.length === 1) {
          if (projLbl) projLbl.textContent = '打开文件夹';
          taskProjectsBtn.classList.remove('is-muted-empty');
          taskProjectsBtn.title = '打开' + (links[0].role === 'ai' ? ' AI 库文件夹' : '关联项目文件夹') + '：' + (links[0].title ? links[0].title + ' · ' : '') + links[0].path;
        } else {
          if (projLbl) projLbl.textContent = '文件夹 ' + links.length;
          taskProjectsBtn.classList.remove('is-muted-empty');
          taskProjectsBtn.title = '选择打开本主题的 ' + links.length + ' 个关联项目文件夹';
        }
      }

      if (!taskCtxPopover.classList.contains('hidden')) {
        renderTaskCtxPopoverList();
      }
    }

    function renderTaskCtxPopoverList() {
      if (!taskCtxList) return;
      const q = (taskCtxSearch?.value || '').trim().toLowerCase();
      const allTasks = Array.isArray(latestSyncedState?.tasks) ? latestSyncedState.tasks : [];
      const activeTask = getActiveTaskFromState(latestSyncedState);
      const activeId = activeTask ? activeTask.id : '';
      const archivedView = Boolean(window.__acpTaskCtxArchivedView);
      const manageArchBtn = document.getElementById('task-ctx-manage-archived-btn');

      const findMatchedDialogSid = (t) => {
        if (!q || !t || !Array.isArray(t.dialogs)) return '';
        for (const d of t.dialogs) {
          const sid = String((d && d.sessionId) || '').trim();
          if (sid && sid.toLowerCase().includes(q)) return sid;
        }
        return '';
      };
      const matchesTaskQuery = (t) => String(t.title || '').toLowerCase().includes(q) || Boolean(findMatchedDialogSid(t));

      const archivedTasks = allTasks.filter(t => Boolean(t.archived));
      if (manageArchBtn) {
        manageArchBtn.textContent = archivedView ? '← 返回当前' : '🕘 已归档';
        manageArchBtn.classList.toggle('is-active', archivedView);
        manageArchBtn.title = archivedView
          ? '返回当前主题列表'
          : (archivedTasks.length > 0 ? '查看、恢复或删除已归档主题（' + archivedTasks.length + ' 个）' : '暂无已归档主题');
      }
      if (taskCtxSearch) {
        taskCtxSearch.placeholder = archivedView ? '输入关键词筛选已归档主题...' : '输入关键词快速切换主题...';
      }

      taskCtxList.innerHTML = '';

      if (archivedView) {
        const filteredArchived = q ? archivedTasks.filter(matchesTaskQuery) : archivedTasks;
        if (filteredArchived.length === 0) {
          const empty = document.createElement('div');
          empty.style.cssText = 'padding:16px 8px;text-align:center;color:var(--muted);font-size:12px;';
          empty.textContent = q ? '没有匹配的已归档主题' : '暂无已归档主题';
          taskCtxList.appendChild(empty);
          return;
        }
        filteredArchived.forEach(t => {
          const row = document.createElement('div');
          row.className = 'task-ctx-arch-row';
          row.setAttribute('data-archived-task-id', t.id);

          const nameEl = document.createElement('span');
          nameEl.className = 'task-ctx-arch-name';
          nameEl.textContent = '📦 ' + (t.title || '未命名主题');
          nameEl.title = t.title || '未命名主题';

          const restoreBtn = document.createElement('button');
          restoreBtn.type = 'button';
          restoreBtn.className = 'task-ctx-arch-act';
          restoreBtn.textContent = '↩ 恢复';
          restoreBtn.title = '取消归档并切回此主题';
          restoreBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            hideTaskCtxPopover();
            api.sendViewMessage('sidebar', { type: 'setTaskArchive', taskId: t.id, archived: false });
          });

          const delArchBtn = document.createElement('button');
          delArchBtn.type = 'button';
          delArchBtn.className = 'task-ctx-arch-act danger';
          delArchBtn.textContent = '🗑';
          delArchBtn.title = '永久删除此已归档主题';
          delArchBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            hideTaskCtxPopover();
            api.sendViewMessage('sidebar', { type: 'confirmDeleteTask', taskId: t.id, taskTitle: t.title || '' });
          });

          row.appendChild(nameEl);
          row.appendChild(restoreBtn);
          row.appendChild(delArchBtn);
          taskCtxList.appendChild(row);
        });
        return;
      }

      const visibleTasks = allTasks.filter(t => !t.archived || t.id === activeId);
      const filtered = q ? visibleTasks.filter(matchesTaskQuery) : visibleTasks;
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:16px 8px;text-align:center;color:var(--muted);font-size:12px;';
        empty.textContent = q ? '没有匹配的主题' : '暂无主题';
        taskCtxList.appendChild(empty);
        return;
      }

      // 按「已开窗口（当前窗口优先 + 其他已开独立窗口）」与「未打开」直观分组，一眼分辨开了哪些窗口
      const openTasks = [];
      const closedTasks = [];
      filtered.forEach(t => {
        if (t.id === activeId) {
          openTasks.unshift(t);
        } else if (openWindowTaskIds.has(t.id)) {
          openTasks.push(t);
        } else {
          closedTasks.push(t);
        }
      });

      const showSectionHeaders =
        (openTasks.length > 0 && closedTasks.length > 0) ||
        openTasks.length >= 2;

      const appendSectionHeader = (label, count, groupKind) => {
        const hdr = document.createElement('div');
        hdr.className = 'task-ctx-section-header' + (groupKind ? (' is-' + groupKind) : '');
        hdr.setAttribute('data-task-group', groupKind || '');
        const titleSpan = document.createElement('span');
        titleSpan.textContent = label;
        const cntSpan = document.createElement('span');
        cntSpan.className = 'task-ctx-section-count';
        cntSpan.textContent = String(count);
        hdr.appendChild(titleSpan);
        hdr.appendChild(cntSpan);
        taskCtxList.appendChild(hdr);
      };

      const renderTaskRow = (t) => {
        const isCurrent = t.id === activeId;
        const isOpenInOtherWin = !isCurrent && openWindowTaskIds.has(t.id);

        const item = document.createElement('div');
        item.className = 'task-ctx-item'
          + (isCurrent ? ' is-active' : '')
          + (isOpenInOtherWin ? ' is-open-win-row' : '');
        item.setAttribute('role', 'button');
        item.setAttribute('tabindex', '0');
        item.setAttribute('data-switch-task-id', t.id);
        item.setAttribute('data-window-state', isCurrent ? 'current' : (isOpenInOtherWin ? 'open' : 'closed'));

        const left = document.createElement('span');
        left.className = 'task-ctx-item-left';
        const dot = document.createElement('span');
        dot.className = 'task-ctx-dot ' + (isCurrent ? 'is-current' : (isOpenInOtherWin ? 'is-open' : 'is-closed'));
        dot.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'task-ctx-item-name';
        name.textContent = t.title || '未命名主题';
        name.title = t.title || '未命名主题';
        left.appendChild(dot);
        left.appendChild(name);

        const resting = document.createElement('span');
        resting.className = 'task-ctx-item-resting';

        const meta = document.createElement('span');
        meta.className = 'task-ctx-item-meta';
        const nodes = Array.isArray(t.nodes) ? t.nodes : [];
        const pending = nodes.filter(n => n.status !== 'done').length;
        const dirCount = getTaskProjectLinksFromTask(t, allTasks).length;
        const parts = [];
        if (pending > 0) parts.push(pending + '草稿');
        else if (nodes.length > 0) parts.push('✓');
        if (dirCount > 0) parts.push(dirCount + '目录');
        const matchedSid = findMatchedDialogSid(t);
        if (matchedSid) parts.push('对话 #' + matchedSid.slice(0, 6));
        meta.textContent = parts.join(' · ');
        if (meta.textContent) resting.appendChild(meta);

        if (isCurrent) {
          const curPill = document.createElement('span');
          curPill.className = 'task-ctx-status-pill is-current';
          curPill.textContent = '当前';
          resting.appendChild(curPill);
        }

        const actions = document.createElement('span');
        actions.className = 'task-ctx-item-actions';

        if (!isCurrent) {
          const winBtn = document.createElement('button');
          winBtn.type = 'button';
          winBtn.className = 'task-ctx-item-win' + (isOpenInOtherWin ? ' is-open-win' : '');
          if (isOpenInOtherWin) {
            winBtn.title = '切换聚焦到「' + (t.title || '未命名主题') + '」的独立窗口';
            winBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h6.5V10"/><path d="M12.5 3.5L6.5 9.5"/><path d="M10.5 12.5H4a1 1 0 0 1-1-1V5.5"/></svg><span>切过去</span>';
          } else {
            winBtn.title = '在独立窗口中打开「' + (t.title || '未命名主题') + '」';
            winBtn.setAttribute('aria-label', '在独立窗口中打开「' + (t.title || '未命名主题') + '」');
            winBtn.innerHTML = '<svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.8"/><path d="M2.2 6h11.6"/><path d="M7.5 9.5h3.2M9.1 7.9v3.2"/></svg>';
          }
          winBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            hideTaskCtxPopover();
            api.openTaskWindow(t.id);
          });
          actions.appendChild(winBtn);
        }

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'task-ctx-item-del';
        delBtn.title = '删除主题「' + (t.title || '未命名主题') + '」';
        delBtn.setAttribute('aria-label', '删除主题「' + (t.title || '未命名主题') + '」');
        delBtn.innerHTML = '<svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 4.4h10.4"/><path d="M6 4.4V3.1a.9.9 0 0 1 .9-.9h2.2a.9.9 0 0 1 .9.9v1.3"/><path d="M4.3 4.4l.7 8.4a1.2 1.2 0 0 0 1.2 1.1h3.6a1.2 1.2 0 0 0 1.2-1.1l.7-8.4"/></svg>';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          hideTaskCtxPopover();
          api.sendViewMessage('sidebar', { type: 'confirmDeleteTask', taskId: t.id, taskTitle: t.title || '' });
        });

        actions.appendChild(delBtn);
        item.appendChild(left);
        item.appendChild(resting);
        item.appendChild(actions);
        const activateTaskRow = () => {
          hideTaskCtxPopover();
          if (t.id !== activeId) {
            if (openWindowTaskIds.has(t.id)) {
              api.openTaskWindow(t.id);
            } else {
              api.sendViewMessage('sidebar', { type: 'switchTask', taskId: t.id, sourceId: 'shell' });
            }
          }
        };
        item.addEventListener('click', activateTaskRow);
        item.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activateTaskRow();
          }
        });
        taskCtxList.appendChild(item);
      };

      if (openTasks.length > 0) {
        if (showSectionHeaders) appendSectionHeader('已开窗口', openTasks.length, 'open');
        openTasks.forEach(renderTaskRow);
      }
      if (openTasks.length > 0 && closedTasks.length > 0) {
        const div = document.createElement('div');
        div.className = 'task-ctx-section-divider';
        taskCtxList.appendChild(div);
      }
      if (closedTasks.length > 0) {
        if (showSectionHeaders) appendSectionHeader('未打开', closedTasks.length, 'closed');
        closedTasks.forEach(renderTaskRow);
      }
    }

    function openTaskCtxPopover() {
      hideAllShellPopovers('taskCtx');
      window.__acpTaskCtxArchivedView = false;
      const rect = taskCtxBtn.getBoundingClientRect();
      taskCtxPopover.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 408)) + 'px';
      taskCtxPopover.style.top = (rect.bottom + 5) + 'px';
      if (taskCtxSearch) taskCtxSearch.value = '';
      renderTaskCtxPopoverList();
      taskCtxPopover.classList.remove('hidden');
      setTimeout(() => taskCtxSearch?.focus(), 20);
    }

    taskCtxBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (taskCtxPopover.classList.contains('hidden')) openTaskCtxPopover();
      else hideTaskCtxPopover();
    });
    taskCtxSearch?.addEventListener('input', renderTaskCtxPopoverList);
    taskCtxSearch?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = taskCtxList?.querySelector('.task-ctx-item:not(.is-active)') || taskCtxList?.querySelector('.task-ctx-item');
        if (first) first.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        hideTaskCtxPopover();
      }
    });
    document.getElementById('task-ctx-new-btn')?.addEventListener('click', () => {
      hideTaskCtxPopover();
      api.runCommand('newTask');
    });
    document.getElementById('task-ctx-archive-btn')?.addEventListener('click', () => {
      hideTaskCtxPopover();
      api.runCommand('toggleTaskArchive');
    });
    document.getElementById('task-ctx-manage-archived-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.__acpTaskCtxArchivedView = !window.__acpTaskCtxArchivedView;
      if (taskCtxSearch) taskCtxSearch.value = '';
      renderTaskCtxPopoverList();
      setTimeout(() => taskCtxSearch?.focus(), 20);
    });
    document.getElementById('task-ctx-delete-btn')?.addEventListener('click', () => {
      hideTaskCtxPopover();
      api.runCommand('deleteTask');
    });

    taskProjectsBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      hideAllShellPopovers('projectLinks');
      const task = getActiveTaskFromState(latestSyncedState);
      if (!task) return;
      const links = getTaskProjectLinksFromTask(task);
      if (links.length === 0) {
        api.runCommand('editTaskInfo');
        return;
      }
      if (links.length === 1) {
        api.sendViewMessage('sidebar', { type: 'jumpTaskProject', projectPath: links[0].path, taskId: task.id });
        return;
      }
      projectLinksPopover.innerHTML = '';
      links.forEach(lnk => {
        const item = document.createElement('button');
        item.className = 'dd-item';
        item.title = lnk.path;
        const base = lnk.path.split(/[\\\\/]/).filter(Boolean).pop() || lnk.path;
        item.textContent = lnk.role === 'ai'
          ? '📂 主工作文件夹 · ' + base
          : '📂 ' + (lnk.title ? (lnk.title + ' · ' + base) : base);
        item.addEventListener('click', () => {
          hideProjectLinksPopover();
          api.sendViewMessage('sidebar', { type: 'jumpTaskProject', projectPath: lnk.path, taskId: task.id });
        });
        projectLinksPopover.appendChild(item);
      });
      const sep = document.createElement('div');
      sep.className = 'dd-sep';
      projectLinksPopover.appendChild(sep);
      const editBtn = document.createElement('button');
      editBtn.className = 'dd-item';
      editBtn.textContent = '🗂 编辑关联目录配置...';
      editBtn.addEventListener('click', () => {
        hideProjectLinksPopover();
        api.runCommand('editTaskInfo');
      });
      projectLinksPopover.appendChild(editBtn);

      const rect = taskProjectsBtn.getBoundingClientRect();
      projectLinksPopover.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 260)) + 'px';
      projectLinksPopover.style.top = (rect.bottom + 5) + 'px';
      projectLinksPopover.classList.toggle('hidden');
    });

    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideAllShellPopovers('more');
      const rect = moreBtn.getBoundingClientRect();
      moreMenu.style.left = Math.min(rect.left, window.innerWidth - 225) + 'px';
      moreMenu.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!moreMenu.contains(e.target) && e.target !== moreBtn && !moreBtn.contains(e.target)) {
        hideMoreMenu();
      }
      if (!taskCtxPopover.contains(e.target) && e.target !== taskCtxBtn && !taskCtxBtn.contains(e.target)) {
        hideTaskCtxPopover();
      }
      if (!projectLinksPopover.contains(e.target) && e.target !== taskProjectsBtn && !taskProjectsBtn?.contains(e.target)) {
        hideProjectLinksPopover();
      }
    });

    const sidebarPane = document.getElementById('sidebar-pane');
    const splitResizer = document.getElementById('split-resizer');
    function toggleSidebar() {
      const hidden = sidebarPane.classList.toggle('is-hidden');
      splitResizer.classList.toggle('is-hidden', hidden);
    }
    document.getElementById('btn-toggle-sidebar').addEventListener('click', toggleSidebar);

    // Resizable Sidebar
    let resizing = false;
    splitResizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      resizing = true;
      splitResizer.classList.add('is-dragging');
      document.body.classList.add('is-resizing');
    });
    window.addEventListener('mousemove', (e) => {
      if (!resizing) return;
      if ((e.buttons & 1) === 0) {
        clearAllResizeStates();
        return;
      }
      const isInspectNow = Boolean(workbenchEl && workbenchEl.classList.contains('is-sessions-inspect'));
      const minW = isInspectNow ? 320 : 240;
      const nextWidth = Math.max(minW, Math.min(620, e.clientX));
      if (isInspectNow) {
        workbenchEl.style.setProperty('--inspect-sidebar-w', nextWidth + 'px');
      } else {
        sidebarPane.style.width = nextWidth + 'px';
      }
    });
    window.addEventListener('mouseup', () => {
      if (!resizing) return;
      resizing = false;
      splitResizer.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing');
      const isInspectNow = Boolean(workbenchEl && workbenchEl.classList.contains('is-sessions-inspect'));
      if (!isInspectNow) {
        const w = parseInt(sidebarPane.style.width || '', 10);
        if (Number.isFinite(w)) api.saveSidebarWidth(w);
      }
    });

    // Tab clicks & right-click menu (single-view: no tab bar / no split menu)
    const tabCtxMenu = document.getElementById('tab-ctx-menu');
    function hideTabCtxMenu() {
      if (tabCtxMenu) tabCtxMenu.classList.add('hidden');
    }
    document.addEventListener('click', (e) => {
      if (tabCtxMenu && !tabCtxMenu.contains(e.target)) {
        hideTabCtxMenu();
      }
    });

    function openTabContextMenu(tabId, clientX, clientY) {
      hideAllShellPopovers('tabCtx');
      if (!tabCtxMenu) return;
      const loc = findTabAndPane(tabId);
      if (!loc) return;
      const { tab, pane, paneIdx, tabIdx } = loc;
      tabCtxMenu.innerHTML = '';

      const addMenuItem = (label, onClick, danger = false) => {
        const btn = document.createElement('button');
        btn.className = 'dd-item' + (danger ? ' danger' : '');
        btn.textContent = label;
        btn.addEventListener('click', () => {
          hideTabCtxMenu();
          onClick();
        });
        tabCtxMenu.appendChild(btn);
      };
      const addSep = () => {
        const sep = document.createElement('div');
        sep.className = 'dd-sep';
        tabCtxMenu.appendChild(sep);
      };

      addMenuItem(tab.pinned ? '📌 取消固定（允许跟随左侧切换）' : '📌 固定此标签页（锁定当前对象）', () => {
        tab.pinned = !tab.pinned;
        if (!tab.pinned && targetFollowTabByKind[tab.kind] !== undefined) {
          targetFollowTabByKind[tab.kind] = tab.id;
        }
        renderWorkspaceLayout();
      });
      if ((tab.kind === 'detail' && tab.boundNodeId) || (tab.kind === 'dialog' && tab.boundDialogId)) {
        addMenuItem('📍 在左栏定位此项', () => locateTabInSidebar(tab));
      }
      addMenuItem('🆕 在本栏新开标签页', () => openNewLauncherTab(pane.id));
      addSep();

      if (panes.length === 1) {
        if (tabId !== activeTabId) {
          addMenuItem('◫ 与当前页并列展示', () => splitTabIntoRightPane(tabId, activeTabId));
        }
        const unopenedDetail = findFirstUnopenedNodeInActiveTask();
        if (unopenedDetail) {
          addMenuItem('◫ 右侧分栏打开：📘 另一条需求指令', () => {
            openTargetTab('detail', {
              openInSplit: true,
              taskId: unopenedDetail.taskId,
              nodeId: unopenedDetail.nodeId
            });
          });
        } else {
          addMenuItem('◫ 右侧分栏选择打开...', () => {
            const rightP = createSplitPaneRight(pane.id, 'newTab');
            if (rightP) {
              activePaneId = rightP.id;
              activeTabId = rightP.activeTabId;
              renderWorkspaceLayout();
            }
          });
        }
        if (tab.kind !== 'taskDetail') {
          addMenuItem('◫ 右侧分栏打开：🗂 本主题配置页', () => {
            openTargetTab('taskDetail', {
              openInSplit: true,
              taskId: tab.boundTaskId || (latestSyncedState?.activeTaskId || '')
            });
          });
        }
        if (tab.kind !== 'dialog') {
          addMenuItem('◫ 右侧分栏打开：📒 Session 对话框详情页', () => {
            openTargetTab('dialog', {
              openInSplit: true,
              taskId: tab.boundTaskId || (latestSyncedState?.activeTaskId || ''),
              dialogId: tab.boundDialogId || ''
            });
          });
        }
      } else {
        if (panes.length < MAX_PANES && pane.tabs.length > 1) {
          addMenuItem('◫ 加入并列展示（新增一栏）', () => splitTabIntoRightPane(tabId, pane.activeTabId));
        }
        if (pane.tabs.length > 1 || panes.length > 1) {
          addMenuItem(maximizedPaneId === pane.id ? '↙ 还原并列分栏' : '⤢ 临时放大查看此栏', () => toggleMaximizePane(pane.id));
        }
        addMenuItem('✕ 退出并列分栏（合并为单栏）', () => exitAllSplit(tabId));
      }

      addSep();
      if (tabIdx > 0) {
        addMenuItem('← 标签左移一位', () => moveTabOrderInPane(tabId, -1));
      }
      if (tabIdx < pane.tabs.length - 1) {
        addMenuItem('→ 标签右移一位', () => moveTabOrderInPane(tabId, 1));
      }
      if (panes.length > 1) {
        const otherPanes = panes.filter(p => p.id !== pane.id);
        otherPanes.forEach((op, idx) => {
          const opNum = panes.indexOf(op) + 1;
          addMenuItem('⇄ 移至第 ' + opNum + ' 栏', () => handleDropTabOnPane(tabId, op.id, 'center'));
          void idx;
        });
      }
      addMenuItem('关闭此标签页', () => closeTab(tabId), true);
      if (pane.tabs.length > 1) {
        addMenuItem('关闭本栏其他标签页', () => closeOtherTabsInPane(tabId), true);
        if (tabIdx < pane.tabs.length - 1) {
          addMenuItem('关闭本栏右侧标签页', () => closeTabsToRightInPane(tabId), true);
        }
      }

      tabCtxMenu.style.left = Math.min(clientX, window.innerWidth - 260) + 'px';
      tabCtxMenu.style.top = Math.min(clientY, window.innerHeight - 360) + 'px';
      tabCtxMenu.classList.remove('hidden');
    }

    window.addEventListener('mousemove', (e) => {
      if (!activePaneResizer) return;
      if ((e.buttons & 1) === 0) {
        clearAllResizeStates();
        return;
      }
      const dx = e.clientX - activePaneResizer.startX;
      const totalPx = activePaneResizer.leftWidth + activePaneResizer.rightWidth;
      const minPx = 220;
      if (totalPx <= minPx * 2) return;
      const nextLeft = Math.max(minPx, Math.min(totalPx - minPx, activePaneResizer.leftWidth + dx));
      const ratio = nextLeft / totalPx;
      const leftWeight = activePaneResizer.weightSum * ratio;
      const rightWeight = activePaneResizer.weightSum * (1 - ratio);
      activePaneResizer.leftPane.weight = leftWeight;
      activePaneResizer.rightPane.weight = rightWeight;
      activePaneResizer.leftSlot.style.flex = String(leftWeight) + ' 1 0';
      activePaneResizer.rightSlot.style.flex = String(rightWeight) + ' 1 0';
      if (activePaneResizer.leftHeaderCol) activePaneResizer.leftHeaderCol.style.flex = String(leftWeight) + ' 1 0';
      if (activePaneResizer.rightHeaderCol) activePaneResizer.rightHeaderCol.style.flex = String(rightWeight) + ' 1 0';
    });
    window.addEventListener('mouseup', () => {
      if (!activePaneResizer) return;
      activePaneResizer.dragEl.classList.remove('is-dragging');
      activePaneResizer = null;
      document.body.classList.remove('is-resizing');
    });

    // Theme Toggle: 跟随系统 → 浅色 → 深色 → 跟随系统
    document.getElementById('btn-theme-toggle')?.addEventListener('click', async () => {
      const order = ['system', 'light', 'dark'];
      const curIdx = Math.max(0, order.indexOf(currentThemeMode));
      const next = order[(curIdx + 1) % order.length];
      currentThemeMode = next;
      document.querySelectorAll('[data-theme-choice]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-theme-choice') === next);
      });
      const effective = await api.setTheme(next);
      applyEffectiveTheme(effective);
    });

    // Settings Modal
    const settingsModal = document.getElementById('modal-settings');
    const setTodoLimitEnabledEl = document.getElementById('set-todo-limit-enabled');
    const setTodoLimitValueEl = document.getElementById('set-todo-limit-value');
    function syncTodoLimitSettingsInputs() {
      if (!setTodoLimitEnabledEl || !setTodoLimitValueEl) return;
      const raw = latestSyncedState ? latestSyncedState.maxTopLevelTodos : undefined;
      const isDisabled = raw === 0;
      const effNum = (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) ? Math.max(1, Math.min(20, Math.round(raw))) : 3;
      setTodoLimitEnabledEl.checked = !isDisabled;
      setTodoLimitValueEl.value = String(effNum);
      setTodoLimitValueEl.disabled = isDisabled;
    }
    function commitTodoLimitSettings() {
      if (!setTodoLimitEnabledEl || !setTodoLimitValueEl) return;
      const enabled = Boolean(setTodoLimitEnabledEl.checked);
      setTodoLimitValueEl.disabled = !enabled;
      const rawVal = Number(setTodoLimitValueEl.value);
      const cleanNum = Number.isFinite(rawVal) && rawVal > 0 ? Math.max(1, Math.min(20, Math.round(rawVal))) : 3;
      if (enabled) setTodoLimitValueEl.value = String(cleanNum);
      const nextVal = enabled ? cleanNum : 0;
      if (latestSyncedState) latestSyncedState.maxTopLevelTodos = nextVal;
      api.sendViewMessage('sidebar', { type: 'setMaxTopLevelTodos', maxTopLevelTodos: nextVal });
    }
    setTodoLimitEnabledEl?.addEventListener('change', commitTodoLimitSettings);
    setTodoLimitValueEl?.addEventListener('change', commitTodoLimitSettings);

    async function openSettingsModal() {
      hideMoreMenu();
      const info = await api.getSettingsInfo();
      document.getElementById('set-storage-path').value = info.effectiveStoragePath;
      currentThemeMode = info.theme;
      document.querySelectorAll('[data-theme-choice]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-theme-choice') === info.theme);
      });
      syncTodoLimitSettingsInputs();
      settingsModal.classList.remove('hidden');
    }
    document.getElementById('btn-settings').addEventListener('click', openSettingsModal);
    document.getElementById('dd-open-settings').addEventListener('click', () => {
      hideAllShellPopovers();
      openSettingsModal();
    });
    document.getElementById('set-close').addEventListener('click', () => {
      settingsModal.classList.add('hidden');
    });
    settingsModal?.addEventListener('click', (e) => {
      if (e.target === settingsModal) {
        settingsModal.classList.add('hidden');
      }
    });
    document.getElementById('set-pick-storage').addEventListener('click', async () => {
      const res = await api.pickStoragePath();
      if (res) {
        document.getElementById('set-storage-path').value = res;
        showAlertCard('info', '✅ 已修改数据保存位置并同步数据');
      }
    });
    document.getElementById('set-reset-storage').addEventListener('click', async () => {
      const res = await api.resetStoragePath();
      document.getElementById('set-storage-path').value = res;
      showAlertCard('info', '✅ 已恢复默认数据保存位置');
    });
    document.getElementById('set-reveal-storage').addEventListener('click', () => {
      api.revealStoragePath();
    });
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const choice = btn.getAttribute('data-theme-choice');
        currentThemeMode = choice;
        document.querySelectorAll('[data-theme-choice]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        const eff = await api.setTheme(choice);
        applyEffectiveTheme(eff);
      });
    });

    // Modal: InputBox
    const inputModal = document.getElementById('modal-input');
    const inputTitle = document.getElementById('input-title');
    const inputPrompt = document.getElementById('input-prompt');
    const inputField = document.getElementById('input-field');
    let activeInputReqId = null;

    function finishInput(confirmed) {
      if (!activeInputReqId) return;
      const reqId = activeInputReqId;
      activeInputReqId = null;
      inputModal.classList.add('hidden');
      api.resolveModal(reqId, confirmed ? inputField.value : undefined);
    }
    document.getElementById('input-ok').addEventListener('click', () => finishInput(true));
    document.getElementById('input-cancel').addEventListener('click', () => finishInput(false));
    inputModal?.addEventListener('click', (e) => {
      if (e.target === inputModal) finishInput(false);
    });
    inputField.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finishInput(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishInput(false);
      }
    });

    // Modal: QuickPick
    const qpModal = document.getElementById('modal-quickpick');
    const qpTitle = document.getElementById('qp-title');
    const qpFilter = document.getElementById('qp-filter');
    const qpList = document.getElementById('qp-list');
    let activeQpReqId = null;
    let qpItems = [];
    let qpFiltered = [];
    let qpActiveIdx = 0;

    function renderQuickPickItems() {
      const q = (qpFilter.value || '').trim().toLowerCase();
      qpFiltered = q
        ? qpItems.filter((it) => {
            const hay = [it.label, it.description || '', it.detail || ''].join(' ').toLowerCase();
            return hay.includes(q);
          })
        : qpItems.slice();
      qpActiveIdx = Math.max(0, Math.min(qpActiveIdx, qpFiltered.length - 1));
      qpList.innerHTML = '';
      if (qpFiltered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'qp-empty';
        empty.textContent = '无匹配项';
        qpList.appendChild(empty);
        return;
      }
      qpFiltered.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.className = 'qp-item' + (idx === qpActiveIdx ? ' active' : '');
        const main = document.createElement('div');
        main.className = 'qp-main';
        const lbl = document.createElement('span');
        lbl.className = 'qp-label';
        lbl.textContent = item.label || '';
        main.appendChild(lbl);
        if (item.description) {
          const desc = document.createElement('span');
          desc.className = 'qp-desc';
          desc.textContent = item.description;
          main.appendChild(desc);
        }
        btn.appendChild(main);
        if (item.detail) {
          const det = document.createElement('div');
          det.className = 'qp-detail';
          det.textContent = item.detail;
          btn.appendChild(det);
        }
        btn.addEventListener('click', () => finishQuickPick(item.index));
        qpList.appendChild(btn);
      });
    }

    function finishQuickPick(pickedIndex) {
      if (!activeQpReqId) return;
      const reqId = activeQpReqId;
      activeQpReqId = null;
      qpModal.classList.add('hidden');
      api.resolveModal(reqId, pickedIndex);
    }

    qpFilter.addEventListener('input', () => {
      qpActiveIdx = 0;
      renderQuickPickItems();
    });
    qpFilter.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (qpFiltered.length > 0) {
          qpActiveIdx = (qpActiveIdx + 1) % qpFiltered.length;
          renderQuickPickItems();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (qpFiltered.length > 0) {
          qpActiveIdx = (qpActiveIdx - 1 + qpFiltered.length) % qpFiltered.length;
          renderQuickPickItems();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const picked = qpFiltered[qpActiveIdx];
        if (picked) finishQuickPick(picked.index);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishQuickPick(undefined);
      }
    });
    document.getElementById('qp-cancel').addEventListener('click', () => finishQuickPick(undefined));
    qpModal?.addEventListener('click', (e) => {
      if (e.target === qpModal) finishQuickPick(undefined);
    });

    // Modal: Confirm
    const confirmModal = document.getElementById('modal-confirm');
    const confirmMsg = document.getElementById('confirm-msg');
    const confirmActions = document.getElementById('confirm-actions');
    let activeConfirmReqId = null;

    function finishConfirm(choice) {
      if (!activeConfirmReqId) return;
      const reqId = activeConfirmReqId;
      activeConfirmReqId = null;
      confirmModal.classList.add('hidden');
      api.resolveModal(reqId, choice);
    }

    confirmModal?.addEventListener('click', (e) => {
      if (e.target === confirmModal) finishConfirm(undefined);
    });

${DESKTOP_SHELL_MODALS_JS}
${DESKTOP_SHELL_SEARCH_JS}
${DESKTOP_ENERGY_JS}

    const pasteAiModal = document.getElementById('modal-paste-ai-reply');
    const pasteAiTitle = document.getElementById('paste-ai-title');
    const pasteAiHint = document.getElementById('paste-ai-hint');
    const pasteAiTextarea = document.getElementById('paste-ai-textarea');
    const pasteAiCancelBtn = document.getElementById('paste-ai-cancel');
    const pasteAiOkBtn = document.getElementById('paste-ai-ok');
    let activePasteAiReqId = null;

    function finishPasteAiModal(text) {
      if (!activePasteAiReqId) return;
      const reqId = activePasteAiReqId;
      activePasteAiReqId = null;
      pasteAiModal.classList.add('hidden');
      api.resolveModal(reqId, text);
    }

    function openPasteAiReplyModal(reqId, payload) {
      activePasteAiReqId = reqId;
      if (pasteAiTitle) {
        pasteAiTitle.textContent = '📥 粘贴外部 AI 回复 · ' + (payload?.kindLabel || 'AI 任务') + '（' + (payload?.title || '') + '）';
      }
      if (pasteAiHint) {
        pasteAiHint.textContent = payload?.hint || '将外部 AI 输出的回复粘贴到下方，点击解析即可进入可视化预览。';
      }
      if (pasteAiTextarea) {
        pasteAiTextarea.value = payload?.initialText || '';
      }
      pasteAiModal.classList.remove('hidden');
      setTimeout(() => pasteAiTextarea?.focus(), 30);
    }

    pasteAiCancelBtn?.addEventListener('click', () => finishPasteAiModal(undefined));
    pasteAiOkBtn?.addEventListener('click', () => {
      const val = (pasteAiTextarea?.value || '').trim();
      if (!val) {
        pasteAiTextarea?.focus();
        return;
      }
      finishPasteAiModal(val);
    });
    pasteAiModal?.addEventListener('click', (e) => {
      if (e.target === pasteAiModal) finishPasteAiModal(undefined);
    });

    const todoLimitModal = document.getElementById('modal-todo-limit');
    const todoLimitTitle = document.getElementById('todo-limit-title');
    const todoLimitSubtitle = document.getElementById('todo-limit-subtitle');
    const todoLimitList = document.getElementById('todo-limit-list');
    let activeTodoLimitReqId = null;

    function finishTodoLimitModal(result) {
      if (!activeTodoLimitReqId) return;
      const reqId = activeTodoLimitReqId;
      activeTodoLimitReqId = null;
      todoLimitModal?.classList.add('hidden');
      api.resolveModal(reqId, result);
    }

    function openTodoLimitModal(reqId, payload) {
      activeTodoLimitReqId = reqId;
      const limit = payload?.limit || 3;
      const count = payload?.currentCount || limit;
      if (todoLimitTitle) {
        todoLimitTitle.textContent = '⏳ 草稿箱已有 ' + count + ' 条草稿（上限 ' + limit + '）· 请先清理';
      }
      if (todoLimitSubtitle) {
        todoLimitSubtitle.textContent =
          '草稿箱已有 ' + count + ' 条草稿，建议先清理或归档再新建（也可在软件设置中调整上限或关闭提醒）' +
          (payload?.canAttachAsChild ? '。也可以把新内容作为已有草稿的子项：' : '：');
      }
      if (todoLimitList) {
        todoLimitList.innerHTML = '';
        const items = Array.isArray(payload?.items) ? payload.items : [];
        items.forEach((item) => {
          const row = document.createElement('div');
          row.className = 'todo-limit-row';
          row.setAttribute('data-todo-limit-node-id', item.nodeId);

          const main = document.createElement('div');
          main.className = 'todo-limit-main';
          const titleEl = document.createElement('div');
          titleEl.className = 'todo-limit-title';
          titleEl.textContent = item.title || '未命名草稿';
          titleEl.title = item.title || '';

          const meta = document.createElement('div');
          meta.className = 'todo-limit-meta';
          const grpSpan = document.createElement('span');
          grpSpan.textContent = item.groupLabel || '草稿箱';
          meta.appendChild(grpSpan);

          if (item.childCount > 0) {
            const chSpan = document.createElement('span');
            chSpan.textContent = '含 ' + item.childCount + ' 条子项';
            meta.appendChild(chSpan);
          }

          main.appendChild(titleEl);
          main.appendChild(meta);

          const acts = document.createElement('div');
          acts.className = 'todo-limit-acts';

          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'todo-limit-btn';
          doneBtn.setAttribute('data-limit-act', 'markDone');
          doneBtn.textContent = '✓ 标为已处理';
          doneBtn.title = '将这条草稿标为已处理并腾出空位';
          doneBtn.addEventListener('click', () => finishTodoLimitModal({ action: 'markDone', targetNodeId: item.nodeId }));
          acts.appendChild(doneBtn);

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'todo-limit-btn danger';
          delBtn.setAttribute('data-limit-act', 'deleteTodo');
          delBtn.textContent = item.childCount > 0 ? ('🗑 删除(含' + item.childCount + '子项)') : '🗑 删除';
          delBtn.title = item.childCount > 0 ? '连同其下属子项一并删除以腾出空位' : '删除这条草稿以腾出空位';
          delBtn.addEventListener('click', () => finishTodoLimitModal({ action: 'deleteTodo', targetNodeId: item.nodeId }));
          acts.appendChild(delBtn);

          if (payload?.canAttachAsChild) {
            const childBtn = document.createElement('button');
            childBtn.type = 'button';
            childBtn.className = 'todo-limit-btn';
            childBtn.setAttribute('data-limit-act', 'attachAsChild');
            childBtn.textContent = '↳ 作为子项';
            childBtn.title = '不占草稿上限，直接作为这条草稿的子项';
            childBtn.addEventListener('click', () => finishTodoLimitModal({ action: 'attachAsChild', targetNodeId: item.nodeId }));
            acts.appendChild(childBtn);
          }

          row.appendChild(main);
          row.appendChild(acts);
          todoLimitList.appendChild(row);
        });
      }
      todoLimitModal?.classList.remove('hidden');
    }

    document.getElementById('todo-limit-cancel-btn')?.addEventListener('click', () => finishTodoLimitModal({ action: 'cancel' }));
    document.getElementById('todo-limit-settings-btn')?.addEventListener('click', () => finishTodoLimitModal({ action: 'openSettings' }));
    todoLimitModal?.addEventListener('click', (e) => {
      if (e.target === todoLimitModal) finishTodoLimitModal({ action: 'cancel' });
    });

    // Shell Events from Main Process
    api.onShellEvent((evt) => {
      if (!evt) return;
      if (evt.type === 'themeChanged') {
        applyEffectiveTheme(evt.effectiveTheme);
      } else if (evt.type === 'openQuickSearch') {
        openQuickSearch();
      } else if (evt.type === 'openTaskWindows') {
        openWindowTaskIds = new Set(Array.isArray(evt.taskIds) ? evt.taskIds : []);
        if (!taskCtxPopover.classList.contains('hidden')) {
          renderTaskCtxPopoverList();
        }
      } else if (evt.type === 'ensureSidebar') {
        if (sidebarPane.classList.contains('is-hidden')) toggleSidebar();
      } else if (evt.type === 'toggleSidebar') {
        toggleSidebar();
      } else if (evt.type === 'openSettings') {
        void openSettingsModal();
      } else if (evt.type === 'openTab') {
        restoringNavGuard = { key: '', expiresAt: 0 };
        const openOpts = {
          preserveFocus: Boolean(evt.preserveFocus),
          openInNewTab: Boolean(evt.openInNewTab),
          openInSplit: Boolean(evt.openInSplit),
          taskId: evt.taskId,
          nodeId: evt.nodeId,
          dialogId: evt.dialogId,
          subTab: evt.subTab,
          returnNodeId: evt.returnNodeId
        };
        if (
          (evt.tab === 'detail' || evt.tab === 'taskDetail' || evt.tab === 'dialog') &&
          openOpts.taskId &&
          currentWorkspaceTaskId &&
          openOpts.taskId !== currentWorkspaceTaskId
        ) {
          pendingOpenTabAfterSwitch = { tab: evt.tab, opts: openOpts, expiresAt: Date.now() + 2500 };
        } else {
          openTargetTab(evt.tab, openOpts);
        }
      } else if (evt.type === 'taskDetailAlert') {
        const alertTaskId = String(evt.taskId || '').trim();
        if (alertTaskId) {
          if (evt.hasChanges) taskDetailAlertTaskIds.add(alertTaskId);
          else taskDetailAlertTaskIds.delete(alertTaskId);
        }
        syncTaskDetailAlertDot();
      } else if (evt.type === 'updateTabTitle') {
        const target = findFollowTab(evt.tab, activePaneId) || getTabById(evt.tab);
        if (target && evt.title) {
          target.title = evt.title;
          const tEl = document.getElementById('tab-title-' + target.id);
          if (tEl) tEl.textContent = target.title;
        }
      } else if (evt.type === 'setMarkdown') {
        latestMarkdownTaskTitle = evt.taskTitle || 'task';
        latestMarkdownText = evt.markdown || '';
        const mdTab = findFollowTab('markdown', activePaneId);
        if (mdTab) {
          mdTab.markdownTaskTitle = latestMarkdownTaskTitle;
          mdTab.markdownText = latestMarkdownText;
          if (mdTab.mdTitleEl) mdTab.mdTitleEl.textContent = '📄 Markdown 导出 · ' + latestMarkdownTaskTitle;
          if (mdTab.mdTextareaEl) mdTab.mdTextareaEl.value = latestMarkdownText;
        }
      } else if (evt.type === 'showInputBox') {
        activeInputReqId = evt.reqId;
        inputTitle.textContent = evt.options?.title || '输入';
        inputPrompt.textContent = evt.options?.prompt || '';
        inputPrompt.style.display = evt.options?.prompt ? 'block' : 'none';
        inputField.value = evt.options?.value || '';
        inputField.placeholder = evt.options?.placeHolder || '';
        inputModal.classList.remove('hidden');
        setTimeout(() => {
          inputField.focus();
          inputField.select();
        }, 20);
      } else if (evt.type === 'showQuickPick') {
        activeQpReqId = evt.reqId;
        qpTitle.textContent = evt.options?.title || '选择操作';
        qpFilter.placeholder = evt.options?.placeHolder || '输入关键词筛选...';
        qpFilter.value = '';
        qpItems = Array.isArray(evt.items) ? evt.items : [];
        qpActiveIdx = 0;
        renderQuickPickItems();
        qpModal.classList.remove('hidden');
        setTimeout(() => qpFilter.focus(), 20);
      } else if (evt.type === 'showConfirm') {
        activeConfirmReqId = evt.reqId;
        confirmMsg.textContent = evt.message || '';
        confirmActions.innerHTML = '';
        const labels = Array.isArray(evt.buttons) ? evt.buttons.map((label) => String(label || '')) : [];
        const isCancelLikeLabel = (label) => /^(?:取消|暂不|关闭|返回|不用)/.test(label.trim());
        const hasExplicitCancel = labels.some((label) => isCancelLikeLabel(label));
        if (!hasExplicitCancel) {
          const cancelBtn = document.createElement('button');
          cancelBtn.className = 'btn-secondary';
          cancelBtn.textContent = '取消';
          cancelBtn.addEventListener('click', () => finishConfirm(undefined));
          confirmActions.appendChild(cancelBtn);
        }
        labels.forEach((label) => {
          const btn = document.createElement('button');
          const isSecondary = isCancelLikeLabel(label);
          const isDanger = !isSecondary && (label.includes('删除') || label.includes('还原') || label.includes('覆盖'));
          btn.className = isSecondary ? 'btn-secondary' : (isDanger ? 'btn-danger' : 'btn-primary');
          btn.textContent = label;
          btn.addEventListener('click', () => finishConfirm(label));
          confirmActions.appendChild(btn);
        });
        confirmModal.classList.remove('hidden');
      } else if (evt.type === 'showSyncPromptsModal') {
        openSyncPromptsModal(evt.reqId, evt.payload);
      } else if (evt.type === 'showBatchSyncPromptsModal') {
        openBatchSyncPromptsModal(evt.reqId, evt.payload);
      } else if (evt.type === 'showAntigravityImportModal') {
        openAgyImportModal(evt.reqId, evt.payload);
      } else if (evt.type === 'showAntigravityProjectPicker') {
        openAgyProjectPicker(evt.reqId, evt.payload);
      } else if (evt.type === 'showSessionOutlineModal') {
        openSessionOutlineModal(evt.reqId, evt.payload);
      } else if (evt.type === 'showPasteAiReplyModal') {
        openPasteAiReplyModal(evt.reqId, evt.payload);
      } else if (evt.type === 'showTodoLimitModal') {
        openTodoLimitModal(evt.reqId, evt.payload);
      } else if (evt.type === 'aiJobsUpdate') {
        setOutlineJobs(evt.jobs);
      } else if (evt.type === 'aiJobDone') {
        showOutlineJobDoneCard(evt.job);
      } else if (evt.type === 'showAlert') {
        showAlertCard(evt.level, evt.message, evt.buttons, evt.reqId);
      }
    });

    // Global keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        api.runCommand('openTaskWindowPicker');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === '[') {
          e.preventDefault();
          goNavHistory(-1);
          return;
        }
        if (k === ']') {
          e.preventDefault();
          goNavHistory(1);
          return;
        }
        if (k === 'k') {
          e.preventDefault();
          if (taskCtxPopover.classList.contains('hidden')) openTaskCtxPopover();
          else hideTaskCtxPopover();
        } else if (k === 'n') {
          e.preventDefault();
          api.runCommand('newTask');
        } else if (k === 'w') {
          e.preventDefault();
          if (activeTabId) closeTab(activeTabId);
        } else if (k === 'f') {
          e.preventDefault();
          openQuickSearch();
        } else if (k === 'b') {
          e.preventDefault();
          toggleSidebar();
        } else if (k === ',') {
          e.preventDefault();
          void openSettingsModal();
        }
      } else if (e.key === 'Escape') {
        if (
          document.body.classList.contains('is-dragging-sidebar-node') ||
          document.body.classList.contains('is-dragging-tab') ||
          document.body.classList.contains('is-resizing')
        ) {
          clearAllDragStates();
          clearAllResizeStates();
        }
        if (!imageLightboxEl.classList.contains('hidden')) {
          closeImageLightbox();
        } else if (!moreMenu.classList.contains('hidden')) {
          hideMoreMenu();
        } else if (tabCtxMenu && !tabCtxMenu.classList.contains('hidden')) {
          hideTabCtxMenu();
        } else if (!taskCtxPopover.classList.contains('hidden')) {
          hideTaskCtxPopover();
        } else if (!projectLinksPopover.classList.contains('hidden')) {
          hideProjectLinksPopover();
        } else if (todoLimitModal && !todoLimitModal.classList.contains('hidden')) {
          finishTodoLimitModal({ action: 'cancel' });
        } else if (!settingsModal.classList.contains('hidden')) {
          settingsModal.classList.add('hidden');
        } else if (pasteAiModal && !pasteAiModal.classList.contains('hidden')) {
          finishPasteAiModal(undefined);
        } else if (outlineJobsPopover && !outlineJobsPopover.classList.contains('hidden')) {
          hideOutlineJobsPopover();
        } else if (outlineModal && !outlineModal.classList.contains('hidden')) {
          finishOutlineModal({ action: 'defer', applySections: false, applyIndent: false, applyTitles: false });
        } else if (syncPromptsModal && !syncPromptsModal.classList.contains('hidden')) {
          finishSyncPrompts(undefined);
        } else if (batchSyncModal && !batchSyncModal.classList.contains('hidden')) {
          finishBatchSyncModal(undefined);
        } else if (agyImportModal && !agyImportModal.classList.contains('hidden')) {
          finishAgyImportModal(undefined);
        } else if (agyProjectModal && !agyProjectModal.classList.contains('hidden')) {
          finishAgyProjectModal(undefined);
        } else if (!confirmModal.classList.contains('hidden')) {
          finishConfirm(undefined);
        } else if (!qpModal.classList.contains('hidden')) {
          finishQuickPick(undefined);
        } else if (!inputModal.classList.contains('hidden')) {
          finishInput(false);
        } else if (typeof isQuickSearchOpen === 'function' && isQuickSearchOpen()) {
          closeQuickSearch();
        } else if (workspaceMode === 'sessions' && sessionInspectorOpen) {
          closeSessionInspector();
        }
      }
    });
  </script>
</body>
</html>`;
}
