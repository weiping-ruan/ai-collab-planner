import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { EnergyProfileStore } from '../../src/energyProfileStore';
import {
  cleanupE2eResources,
  firstPlannerWindow,
  launchPlannerApp,
  tempDirs,
  waitForPlannerReady
} from './e2eHelpers';

afterEach(cleanupE2eResources);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localDateIso(base: Date, dayOffset: number, h: number, mi: number): string {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, h, mi, 0, 0).toISOString();
}

function localDateMs(base: Date, dayOffset: number, h: number, mi: number): number {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, h, mi, 0, 0).getTime();
}

function writeActiveTranscript(tmpHome: string, convId: string, startMs: number, durationMinutes: number): void {
  const dir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', convId, '.system_generated', 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const records: unknown[] = [
    {
      type: 'USER_INPUT',
      source: 'USER_EXPLICIT',
      created_at: new Date(startMs).toISOString(),
      content: '<USER_REQUEST>开始处理这件事</USER_REQUEST>'
    }
  ];
  for (let m = 5; m <= durationMinutes; m += 5) {
    records.push({
      type: 'PLANNER_RESPONSE',
      created_at: new Date(startMs + m * 60000).toISOString(),
      content: '好的，继续推进'
    });
  }
  if (durationMinutes % 5 !== 0) {
    records.push({
      type: 'PLANNER_RESPONSE',
      created_at: new Date(startMs + durationMinutes * 60000).toISOString(),
      content: '完成了'
    });
  }
  fs.writeFileSync(path.join(dir, 'transcript.jsonl'), records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
}

interface EnergySessionFixture {
  id: string;
  title: string;
  projectId: string;
  dir: string;
  dayOffset: number;
  hour: number;
  minute: number;
  durationMinutes: number;
}

function seedEnergyFixture(tmpHome: string): { dirTool: string; dirBiz: string; dirUncat: string } {
  const plannerDir = path.join(tmpHome, '.ai-collab-planner');
  const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
  fs.mkdirSync(plannerDir, { recursive: true });
  fs.mkdirSync(agyDir, { recursive: true });

  const dirTool = path.join(tmpHome, 'work', 'tool-workshop');
  const dirBiz = path.join(tmpHome, 'work', 'client-biz');
  const dirUncat = path.join(tmpHome, 'work', 'misc-notes');
  fs.mkdirSync(dirTool, { recursive: true });
  fs.mkdirSync(dirBiz, { recursive: true });
  fs.mkdirSync(dirUncat, { recursive: true });

  const now = new Date();
  const nowIso = now.toISOString();
  const sessions: EnergySessionFixture[] = [
    // 工具开发 285 分钟（含一段跨午夜记录，今天也有足够样本，保证周视图可见）
    { id: 'e2e-tool-night', title: '跨午夜脚本攻坚', projectId: 'p-tool', dir: dirTool, dayOffset: -1, hour: 23, minute: 45, durationMinutes: 35 },
    { id: 'e2e-tool-a', title: '自动化脚本流程重构', projectId: 'p-tool', dir: dirTool, dayOffset: 0, hour: 0, minute: 30, durationMinutes: 100 },
    { id: 'e2e-tool-b', title: '批量处理工具优化', projectId: 'p-tool', dir: dirTool, dayOffset: 0, hour: 2, minute: 30, durationMinutes: 90 },
    { id: 'e2e-tool-c', title: '命令行小工具打磨', projectId: 'p-tool', dir: dirTool, dayOffset: 0, hour: 4, minute: 30, durationMinutes: 60 },
    // 业务推进 100 分钟
    { id: 'e2e-biz-a', title: '客户方案推进讨论', projectId: 'p-biz', dir: dirBiz, dayOffset: 0, hour: 6, minute: 0, durationMinutes: 50 },
    { id: 'e2e-biz-b', title: '需求评审与排期确认', projectId: 'p-biz', dir: dirBiz, dayOffset: 0, hour: 7, minute: 0, durationMinutes: 50 },
    // 未分类 30 分钟
    { id: 'e2e-uncat', title: '临时零散对话记录', projectId: 'p-uncat', dir: dirUncat, dayOffset: 0, hour: 8, minute: 0, durationMinutes: 30 }
  ];

  const esc = (v: string) => String(v || '').replace(/'/g, "''");
  const sql: string[] = [
    'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "", app_data_dir text NOT NULL DEFAULT "");',
    'CREATE TABLE conversations_fts (conversation_id text, archived integer);'
  ];
  sessions.forEach((s) => {
    const startMs = localDateMs(now, s.dayOffset, s.hour, s.minute);
    writeActiveTranscript(tmpHome, s.id, startMs, s.durationMinutes);
    const ws = JSON.stringify([`file://${encodeURI(s.dir)}`]);
    sql.push(
      `INSERT INTO conversation_summaries (conversation_id, title, preview, workspace_uris, parent_conversation_id, project_id, app_data_dir, last_modified_time, last_user_input_time, step_count, status, source) VALUES ('${esc(s.id)}', '${esc(s.title)}', '${esc(s.title)}', '${esc(ws)}', '', '${esc(s.projectId)}', '', '${nowIso}', '${nowIso}', 3, 'CASCADE_RUN_STATUS_IDLE', '');`
    );
    sql.push(`INSERT INTO conversations_fts (conversation_id, archived) VALUES ('${esc(s.id)}', 0);`);
  });
  execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], { input: sql.join('\n'), encoding: 'utf8' });

  // 预置 Planner 主题与项目分类：工具项目=工具开发，业务项目=业务推进，零散项目保持未分类
  const profileStore = new EnergyProfileStore({ baseDir: plannerDir });
  profileStore.setProjectCategory('agy:p-tool', 'tooling');
  profileStore.setProjectCategory('agy:p-biz', 'business');

  const nowMs = now.getTime();
  const seedState = {
    version: 2,
    activeTaskId: 'task_energy_biz',
    tasks: [
      {
        id: 'task_energy_biz',
        title: '客户业务主线',
        projectPath: dirBiz,
        agyProjectIds: ['p-biz'],
        firstPrompt: '推进业务',
        dialogs: [{ id: 'dlg_energy_topic', title: '待办池', kind: 'topic' }],
        nodes: [
          {
            id: 'node_energy_1',
            title: '整理客户方案',
            promptText: '整理客户方案',
            status: 'todo',
            dialogId: 'dlg_energy_topic',
            sessionId: '',
            parentId: '',
            growthKind: 'main',
            updatedAt: nowMs
          }
        ],
        unexpectedItems: [],
        updatedAt: nowMs
      },
      {
        id: 'task_energy_tool',
        title: '工具实验工坊',
        projectPath: dirTool,
        agyProjectIds: ['p-tool'],
        firstPrompt: '打磨工具',
        dialogs: [],
        nodes: [],
        unexpectedItems: [],
        updatedAt: nowMs
      }
    ]
  };
  fs.writeFileSync(path.join(plannerDir, 'planner-state.json'), JSON.stringify(seedState, null, 2), 'utf8');
  return { dirTool, dirBiz, dirUncat };
}

describe('桌面端精力统计与防上头常驻预警 E2E 测试', () => {
  it('顶栏预警胶囊不可关闭、统计弹窗完整交互与打标恢复后自动消除', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-e2e-energy-'));
    tempDirs.push(tmpHome);
    seedEnergyFixture(tmpHome);

    const captureEnabled = process.env.ACP_CAPTURE_UX_BLIND === '1';
    const captureDir = path.join(process.cwd(), '.tmp-ux-blind');

    const app = await launchPlannerApp(tmpHome);
    const win = await firstPlannerWindow(app);
    const pageErrors: string[] = [];
    win.on('pageerror', (err) => pageErrors.push(err.message));
    const snap = async (fileName: string) => {
      if (!captureEnabled) return;
      fs.mkdirSync(captureDir, { recursive: true });
      await win.screenshot({ path: path.join(captureDir, fileName) });
    };

    await waitForPlannerReady(win);

    // 断言 1：启动后顶栏右侧亮起不可关闭的预警胶囊
    await win.waitForFunction(
      () => {
        const pill = document.getElementById('btn-energy-status');
        if (!pill) return false;
        const text = pill.textContent || '';
        return pill.classList.contains('is-warning') && text.includes('工具') && text.includes('该推业务了');
      },
      undefined,
      { timeout: 12000 }
    );
    const warningPillText = (await win.locator('#btn-energy-status').innerText()).trim();
    assert.ok(warningPillText.includes('该推业务了'), `顶栏应显示该推业务了，实际：${warningPillText}`);
    assert.ok(/工具.*%/.test(warningPillText), `顶栏应展示工具占比，实际：${warningPillText}`);
    assert.equal(await win.locator('#btn-energy-status button').count(), 0, '预警胶囊内严禁出现关闭/忽略按钮');
    assert.ok(!/关闭|忽略|不再提醒/.test(warningPillText), '预警胶囊文案不得包含关闭/忽略/不再提醒');
    const pillTitle = await win.locator('#btn-energy-status').getAttribute('title');
    assert.ok(pillTitle && pillTitle.includes('自动消除'), `预警胶囊悬停说明应写清自动消除，实际：${pillTitle}`);
    await win.waitForTimeout(200);
    await snap('01-topbar-warning-state.png');

    // 断言 2：点击预警胶囊打开完整精力统计面板
    await win.locator('#btn-energy-status').click();
    await win.locator('#modal-energy').waitFor({ state: 'visible' });
    await win.waitForFunction(
      () => document.querySelectorAll('#energy-trend-bars .energy-bar-col').length === 7,
      undefined,
      { timeout: 10000 }
    );
    assert.equal(await win.locator('#energy-alert-banner').isVisible(), true, '弹窗顶部应显示预警横幅');
    const bannerText = await win.locator('#energy-alert-banner').innerText();
    assert.ok(bannerText.includes('近 7 天精力失衡预警'), `预警横幅标题应写明范围：${bannerText}`);
    assert.ok(bannerText.includes('工具开发') && bannerText.includes('顶部预警才会自动消除'), `预警横幅文案不完整：${bannerText}`);
    assert.ok(bannerText.includes('修正下方错分项目'), `预警横幅应提示可修正下方错分项目：${bannerText}`);
    assert.equal(await win.locator('#energy-alert-banner button').count(), 0, '预警横幅不可关闭');
    assert.equal(await win.locator('#energy-balance-hint').count(), 0, '顶部预警显示时，总用时卡片不应再重复显示黄色平衡提示胶囊');
    assert.ok((await win.locator('#energy-stack-bar .energy-stack-seg').count()) >= 2, '占比条应正常渲染');
    assert.ok((await win.locator('#energy-project-list .energy-proj-row').count()) >= 3, '项目排行应包含工具/业务/未分类项目');
    const modalText = await win.locator('#energy-modal-root').innerText();
    assert.ok(modalText.includes('仅统计 Antigravity 正在用的项目，已归档项目自动跳过'), '弹窗副标题应注明仅统计正在用的项目');
    assert.ok(modalText.includes('查看未分类项 ›'), '图例旁应提供「查看未分类项 ›」');
    assert.ok(!/[0-9]+[hm]\b/.test(modalText), `趋势标签不得使用英文 h/m 缩写：${modalText}`);
    const uncatRow = win.locator('#energy-project-list .energy-proj-row').filter({ hasText: 'misc-notes' }).first();
    assert.ok((await uncatRow.locator('.energy-tag-pill').innerText()).includes('+ 选分类'), '未分类项目按钮应为「+ 选分类」');
    for (const banned of ['子智能体', '阈值', '下钻', '缓存命中', '摘要记录', '清除标签', '打标签']) {
      assert.ok(!modalText.includes(banned), `弹窗不得出现技术黑话或旧文案：${banned}`);
    }
    await win.waitForTimeout(150);
    await snap('02-energy-modal-warning-overview.png');

    // 展开工具项目对话明细 + 打开一键打标下拉浮层，校验紧贴触发按钮不漂移
    const toolRow = win.locator('#energy-project-list .energy-proj-row').filter({ hasText: '工具实验工坊' }).first();
    await toolRow.waitFor({ state: 'visible' });
    await toolRow.locator('.energy-proj-name').click();
    await win.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('#energy-project-list .energy-proj-row')).some(
          (row) =>
            (row.textContent || '').includes('工具实验工坊') &&
            Boolean(row.querySelector('.energy-sessions-panel .energy-session-row'))
        ),
      undefined,
      { timeout: 5000 }
    );
    const expandedToolRow = win.locator('#energy-project-list .energy-proj-row.is-expanded').filter({ hasText: '工具实验工坊' }).first();
    await expandedToolRow.scrollIntoViewIfNeeded();
    const tagBtn = expandedToolRow.locator('.energy-tag-pill').first();
    await tagBtn.click();
    await win.locator('#energy-tag-pop').waitFor({ state: 'visible' });
    const popGeo = await win.evaluate(() => {
      const btn = document.querySelector('#energy-project-list .energy-proj-row.is-expanded .energy-tag-pill');
      const pop = document.getElementById('energy-tag-pop');
      if (!btn || !pop) return null;
      const b = btn.getBoundingClientRect();
      const p = pop.getBoundingClientRect();
      return { btnLeft: b.left, btnBottom: b.bottom, popLeft: p.left, popTop: p.top, popWidth: p.width, popHeight: p.height };
    });
    assert.ok(popGeo, '应能获取打标浮层与按钮位置');
    const popGap = popGeo!.popTop - popGeo!.btnBottom;
    assert.ok(popGap >= 4 && popGap <= 12, `下拉浮层应紧贴按钮正下方 6px，实际间距 ${popGap}px`);
    assert.ok(Math.abs(popGeo!.popLeft - popGeo!.btnLeft) <= 2, `下拉浮层应与触发按钮左对齐，实际差值 ${popGeo!.popLeft - popGeo!.btnLeft}px`);
    await win.waitForTimeout(120);
    await snap('03-energy-modal-tag-and-expand.png');

    // 滚动弹窗内容时浮层自动关闭，绝不漂移遮挡
    await win.locator('#energy-modal-body').evaluate((el) => {
      el.scrollTop = Math.max(0, el.scrollTop - 40);
      el.dispatchEvent(new Event('scroll'));
    });
    await win.locator('#energy-tag-pop').waitFor({ state: 'hidden' });

    // 切到总计视图：隐藏周期翻页，展示近 12 周趋势
    await win.locator('[data-energy-granularity="total"]').click();
    await win.waitForFunction(
      () => document.querySelectorAll('#energy-trend-bars .energy-bar-col').length === 12,
      undefined,
      { timeout: 10000 }
    );
    assert.equal(await win.locator('#energy-period-nav').count(), 0, '总计视图应隐藏周期翻页');

    // 打开统计规则与分类子视图
    await win.locator('[data-energy-open-settings]').click();
    await win.locator('#energy-settings-overlay').waitFor({ state: 'visible' });
    const settingsText = await win.locator('#energy-settings-modal').innerText();
    assert.ok(settingsText.includes('停顿多久暂停计时'), '规则弹层应包含停顿计时设置');
    assert.ok(settingsText.includes('防上头预警提醒'), '规则弹层应包含预警提醒规则');
    assert.ok(settingsText.includes('已归档项目会自动跳过'), '规则弹层应注明已归档项目自动跳过');
    assert.ok(settingsText.includes('按 Antigravity 里的项目分开统计'), '规则弹层应注明按 Antigravity 项目分开统计');
    assert.ok(settingsText.includes('个已归档项目'), '诊断小字应列出已归档项目数');
    assert.ok(settingsText.includes('不可手动关闭'), '规则弹层应注明不可手动关闭');
    assert.equal(await win.locator('#energy-settings-modal [data-energy-threshold]').count(), 3, '应提供 10/15/30 分钟三档');
    for (const banned of ['子智能体', '阈值', '下钻', '缓存命中', '摘要记录']) {
      assert.ok(!settingsText.includes(banned), `规则弹层不得出现技术黑话：${banned}`);
    }
    await win.locator('[data-energy-close-settings]').click();
    await win.locator('#energy-settings-overlay').waitFor({ state: 'hidden' });

    // 断言 3：把工具大头项目改归类为业务推进，预警横幅与顶栏胶囊同步自动消除
    await win.locator('[data-energy-granularity="week"]').click();
    await win.waitForFunction(
      () => document.querySelectorAll('#energy-trend-bars .energy-bar-col').length === 7,
      undefined,
      { timeout: 10000 }
    );
    const toolRowForTag = win.locator('#energy-project-list .energy-proj-row').filter({ hasText: '工具实验工坊' }).first();
    await toolRowForTag.locator('.energy-tag-pill').first().click();
    await win.locator('#energy-tag-pop').waitFor({ state: 'visible' });
    await win.locator('#energy-tag-pop [data-category-id="business"]').click();
    await win.waitForFunction(
      () => {
        const banner = document.getElementById('energy-alert-banner');
        const pill = document.getElementById('btn-energy-status');
        return Boolean(banner && banner.classList.contains('hidden') && pill && pill.classList.contains('is-normal'));
      },
      undefined,
      { timeout: 10000 }
    );
    assert.equal(await win.locator('#energy-alert-banner').isVisible(), false, '恢复正常后弹窗预警横幅应消失');
    assert.equal(await win.locator('#energy-balance-hint').count(), 1, '无预警横幅后总用时卡片应恢复柔和平衡提示胶囊');
    const normalPillText = (await win.locator('#btn-energy-status').innerText()).trim();
    assert.ok(normalPillText.includes('业务') && normalPillText.includes('工具'), `恢复后顶栏应显示业务/工具占比，实际：${normalPillText}`);
    assert.ok(!normalPillText.includes('该推业务了'), '恢复后顶栏不应再显示预警文案');
    assert.equal(await win.locator('#btn-energy-status button').count(), 0, '正常态胶囊同样不应有关闭按钮');

    await win.locator('#energy-modal-close').click();
    await win.locator('#modal-energy').waitFor({ state: 'hidden' });
    await win.waitForTimeout(180);
    assert.equal(
      await win.locator('#btn-energy-status').evaluate((el) => el.classList.contains('is-normal')),
      true,
      '关闭弹窗后顶栏应保持冷静正常态'
    );
    await snap('04-topbar-normal-recovered.png');

    assert.deepEqual(pageErrors, [], `页面不应有未捕获脚本错误：${pageErrors.join(' | ')}`);
  });
});
