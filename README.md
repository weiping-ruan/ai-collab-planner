# AI Collab Planner

> **A local-first macOS desktop workspace built for the "AI waiting gap"** — capture stray ideas while AI agents run, attach on-demand context modules without bloating system prompts, organize multi-tool sessions (Claude Code / Codex / Antigravity), and track focus energy.

🌐 **Product Story, Philosophy & Workflow Essays**: [https://weiping.cv/ai-collab-planner/](https://weiping.cv/ai-collab-planner/)  
📖 **中文导览与产品故事**: [https://weiping.cv/zh/](https://weiping.cv/zh/)

---

## Why I Built This (Non-Technical Vibe Coding Story)

I am a content strategist and product operator — not a full-time software engineer. While working heavily with AI coding and writing agents every day, I noticed the real productivity bottleneck was no longer how fast models generate output. It was the **2-minute waiting gap**:

- While waiting for an agent to finish, you switch apps and lose your train of thought.
- Running 3–5 concurrent sessions makes it painful to remember what each window was doing.
- Stuffing every temporary constraint into a massive system prompt bloats context and causes instruction conflicts.
- Without strict guardrails, AI edits easily break unrelated UI or silently drift away from your standards.

So I built **AI Collab Planner** for my own daily work and iterated it through **209 iterations (`v0.42.3`)**, backed by **225 automated unit & Electron E2E tests** and a dual-agent blind UX review loop.

---

## Core Capabilities

| Workspace Preview | What It Solves |
| --- | --- |
| ![AI Collab Planner Drafts Studio with On-Demand Active Context Modules](media/screenshots/ai-collab-planner-drafts-context-modules.webp) | **Drafts Studio & On-Demand Context Modules**: Capture ideas during AI waiting gaps, attach reusable "Active Modules" (context patches + file paths + conflict-check headers) on demand, and copy a ready-to-paste prompt in one click without bloating global rules. |
| ![AI Collab Planner Multi-Session Board](media/screenshots/ai-collab-planner-sessions-board.webp) | **Multi-Session Organizer & Focus Energy**: Track active/pending/archived sessions across Antigravity, Claude Code, and Codex, organize long threads before archiving, and monitor daily focus energy with anti-burnout reminders. |

### What It Deliberately Does NOT Do
- **Not another Notion / Obsidian**: Designed for high-frequency capture and prompt assembly inside the 90-second waiting gap, not heavy long-term note hierarchies.
- **Not a wrapper chat client**: Respects your native Claude Code / Cursor / Antigravity tools and never sits between you and your API keys.
- **100% Local-First**: All task data and backups stay locally in `~/.ai-collab-planner/` with zero accounts, zero cloud sync, and zero telemetry.

---

## Download & Run (macOS Apple Silicon)

> **Current scope note**: Built primarily for **macOS (Apple Silicon)** with a **Chinese UI** (`MIT License`). Windows/Linux builds and English UI localization are intentionally deferred while the workflow design continues evolving.

### Option 1: Download Prebuilt macOS App (GitHub Releases)
1. Download the latest `.zip` from [GitHub Releases](https://github.com/weiping-ruan/ai-collab-planner/releases/latest) and unzip `AI Collab Planner.app` into `/Applications`.
2. Because this is an independent open-source release without a paid Apple Developer notarization certificate, macOS Gatekeeper may show a warning on first launch. Run this single command in Terminal to allow it:
   ```bash
   xattr -cr "/Applications/AI Collab Planner.app"
   ```
3. Open `AI Collab Planner.app` normally.

### Option 2: Run from Source
```bash
git clone https://github.com/weiping-ruan/ai-collab-planner.git
cd ai-collab-planner
npm install
npm run app
```

### Run Automated Tests (Isolated Temp Home — Never Touches Your Real Data)
```bash
ACP_HEADLESS_TEST=1 npm run check
```

### Build Local `.app` Package
```bash
npm run build:mac
```

---

## 中文简要说明

**AI Collab Planner** 是一款面向人机协作「等待间隙」的纯本地 macOS 桌面工作台，帮助你把等待 AI 输出的碎片时间留在当前任务场景内，完成草稿暂存、按需挂载「活动模块（上下文补丁 + 关联文件 + 冲突确认复制头）」、多对话 Session 整理与归档、以及精力统计与防上头预警。

- **当前版本**：`v0.42.3`（累计 **209 轮迭代**、**225 条单元测试与 Electron 端到端自动测试**，MIT 开源协议）。
- **官网与完整故事**：[https://weiping.cv/ai-collab-planner/](https://weiping.cv/ai-collab-planner/) ｜ [中文 30 秒速览](https://weiping.cv/zh/)

---

## License

[MIT](./LICENSE)
