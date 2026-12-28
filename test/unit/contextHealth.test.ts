import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  classifyContextLoadLevel,
  formatContextTokensShort,
  getContextCacheCooldownMs,
  parseDialogLogLines
} from '../../src/dialogLogReader';
import {
  buildInstructionAdviceCliPrompt,
  buildLocalInstructionAdvice
} from '../../src/aiCommandAdvisor';
import {
  createEmptyTask,
  createNode,
  type PlannerState,
  type PlanDialog,
  type PlannerTask
} from '../../src/store';
import { splitDraftNodeToNewDialog } from '../../src/plannerCore';

describe('对话上下文水位解析与分级', () => {
  it('classifyContextLoadLevel 按 45K / 95K 阈值分级，并对缺失值安全退化', () => {
    assert.equal(classifyContextLoadLevel(undefined), undefined);
    assert.equal(classifyContextLoadLevel(0), undefined);
    assert.equal(classifyContextLoadLevel(44999), 'light');
    assert.equal(classifyContextLoadLevel(45000), 'warm');
    assert.equal(classifyContextLoadLevel(94999), 'warm');
    assert.equal(classifyContextLoadLevel(95000), 'heavy');
    assert.equal(formatContextTokensShort(68000), '68K');
    assert.equal(formatContextTokensShort(116400), '116K');
  });

  it('getContextCacheCooldownMs 按工具返回差异化冷却线', () => {
    assert.equal(getContextCacheCooldownMs('Codex'), 30 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs('OpenAI'), 30 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs('Antigravity'), 8 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs('Antigravity CLI'), 8 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs('Claude Code'), 8 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs('Cursor'), 10 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs('Gemini CLI'), 10 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs(''), 10 * 60 * 1000);
    assert.equal(getContextCacheCooldownMs(undefined), 10 * 60 * 1000);
  });

  it('Antigravity transcript 取最新 PLANNER_RESPONSE 的 input + cache_read，并记录最大 step_index', () => {
    const raw = [
      JSON.stringify({ step_index: 1, type: 'USER_INPUT', content: '第一轮需求' }),
      JSON.stringify({ step_index: 2, type: 'PLANNER_RESPONSE', content: '先做了一部分', input_tokens: 30000, cache_read_tokens: 38000 }),
      JSON.stringify({ step_index: 265, type: 'PLANNER_RESPONSE', content: '最新一轮已较重', input_tokens: 50000, cache_read_tokens: 66000 })
    ].join('\n');
    const parsed = parseDialogLogLines(raw, 'Antigravity');
    assert.equal(parsed.format, 'antigravity');
    assert.equal(parsed.contextTokens, 116000);
    assert.equal(parsed.backendStepCount, 265);
    assert.ok(Math.abs((parsed.lastCacheHitRatio ?? 0) - 66000 / 116000) < 1e-9);
    assert.equal(classifyContextLoadLevel(parsed.contextTokens), 'heavy');
  });

  it('Antigravity 缺少 token 字段时安全退化为 undefined', () => {
    const raw = JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '没有用量字段' });
    const parsed = parseDialogLogLines(raw, 'Antigravity');
    assert.equal(parsed.contextTokens, undefined);
    assert.equal(parsed.lastCacheHitRatio, undefined);
  });

  it('Antigravity 分母为 0 时缓存命中率安全退化为 undefined', () => {
    const raw = JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '空用量', input_tokens: 0, cache_read_tokens: 0 });
    const parsed = parseDialogLogLines(raw, 'Antigravity');
    assert.equal(parsed.lastCacheHitRatio, undefined);
  });

  it('Claude Code 取最新 assistant message.usage 三项之和，并统计非 meta 消息/工具步数', () => {
    const raw = [
      JSON.stringify({ type: 'user', isMeta: true, message: { content: 'meta 噪音' } }),
      JSON.stringify({ type: 'user', message: { content: '开始写' } }),
      JSON.stringify({
        type: 'assistant',
        message: {
          model: 'claude',
          content: [
            { type: 'text', text: '先读文件' },
            { type: 'tool_use', name: 'Read', input: { file_path: '/tmp/a.ts' } }
          ],
          usage: { input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 65000 }
        }
      }),
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [{ type: 'text', text: '已完成' }],
          usage: { input_tokens: 2000, cache_creation_input_tokens: 3000, cache_read_input_tokens: 111000 }
        }
      })
    ].join('\n');
    const parsed = parseDialogLogLines(raw, 'Claude Code');
    assert.equal(parsed.format, 'claude');
    assert.equal(parsed.contextTokens, 116000);
    assert.equal(parsed.backendStepCount, 4);
    assert.ok(Math.abs((parsed.lastCacheHitRatio ?? 0) - 111000 / 116000) < 1e-9);
    assert.equal(classifyContextLoadLevel(parsed.contextTokens), 'heavy');
  });

  it('Codex 有 token_count 事件时提取 total_tokens，缺失时不影响对话解析', () => {
    const withTokens = [
      JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 116000 } } } }),
      JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '继续' }] } })
    ].join('\n');
    const parsed = parseDialogLogLines(withTokens, 'Codex');
    assert.equal(parsed.format, 'codex');
    assert.equal(parsed.contextTokens, 116000);
    assert.equal(parsed.backendStepCount, 1);

    const noTokens = JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '你好' }] } });
    const degraded = parseDialogLogLines(noTokens, 'Codex');
    assert.equal(degraded.contextTokens, undefined);
    assert.equal(degraded.turns.length, 1);
  });
});

function buildContinuingTask(): { task: PlannerTask; dialog: PlanDialog } {
  const task = createEmptyTask('上下文健康度测试主题', 'dialog');
  const dialog = (task.dialogs || [])[0];
  dialog.sessionId = 'sess-context-health';
  task.rootSessionId = dialog.sessionId;
  const node = task.nodes[0];
  node.dialogId = dialog.id;
  node.sessionId = dialog.sessionId;
  node.dialogMode = 'inherit';
  node.promptText = '继续把右栏的提示条调顺一点';
  node.title = '调顺提示条';
  return { task, dialog };
}

describe('指令参谋的上下文健康度注入', () => {
  const buildPrompt = (extra: Record<string, unknown>) => {
    const { task, dialog } = buildContinuingTask();
    const node = task.nodes[0];
    const input = {
      task,
      dialog,
      node,
      promptDraft: node.promptText,
      recentDialogSteps: [{ promptText: '上一步：搭建提示条' }],
      recentLogTurns: [{ role: 'assistant' as const, text: '上一轮已把基础样式搭好' }],
      ...extra
    };
    const baseline = buildLocalInstructionAdvice(input);
    return buildInstructionAdviceCliPrompt(input, baseline);
  };

  it('续聊 heavy 时透传防滑坡护栏水位与「不以轮数少劝凑满」纪律，不再劝压缩前文', () => {
    const prompt = buildPrompt({
      dialogContextTokens: 116000,
      dialogBackendStepCount: 265,
      dialogIdleMinutes: 3,
      dialogContextLoadLevel: 'heavy',
      dialogCacheHitRatio: 0.57,
      dialogCacheCold: false
    });
    assert.ok(prompt.includes('续聊防滑坡护栏'));
    assert.ok(prompt.includes('负载=过重'));
    assert.ok(prompt.includes('116K'));
    assert.ok(prompt.includes('后台已执行≈265 步'));
    assert.ok(prompt.includes('绝对不要把「旧对话轮数还少」'));
    assert.ok(prompt.includes('一需求一新对话'));
    assert.equal(prompt.includes('先精简前文再继续'), false);
  });

  it('偏重时统一按防滑坡护栏提醒新需求改用新对话，并注入大白话红线', () => {
    const warmPrompt = buildPrompt({
      dialogContextTokens: 68000,
      dialogBackendStepCount: 40,
      dialogIdleMinutes: 2,
      dialogContextLoadLevel: 'warm',
      dialogCacheHitRatio: 0.96,
      dialogCacheCold: false
    });
    assert.ok(warmPrompt.includes('续聊防滑坡护栏'));
    assert.ok(warmPrompt.includes('负载=偏重'));
    assert.ok(warmPrompt.includes('明确建议改用新对话'));
    assert.ok(warmPrompt.includes('严禁把其中术语或数字原样写进给用户的文案'));
    assert.ok(warmPrompt.includes('严禁出现 token、K、Prompt Cache、TTL、步数、/compact'));
    assert.equal(warmPrompt.includes('直接接着聊最省事'), false);
  });

  it('清爽上下文不注入防滑坡护栏噪音', () => {
    const light = buildPrompt({
      dialogContextTokens: 12000,
      dialogBackendStepCount: 8,
      dialogIdleMinutes: 200,
      dialogContextLoadLevel: 'light',
      dialogCacheHitRatio: 0.8,
      dialogCacheCold: true
    });
    assert.equal(light.includes('续聊防滑坡护栏'), false);
  });
});

describe('一键改新开：草稿无损迁移到干净 Session', () => {
  it('保留正文、标题与附件，仅切换归属并清空 sessionId', () => {
    const { task, dialog } = buildContinuingTask();
    task.dialogs = [dialog];
    const node = createNode({
      title: '迁移后仍保留的标题',
      status: 'draft',
      promptText: '这条草稿要无损搬进新 Session',
      dialogId: dialog.id,
      dialogMode: 'inherit',
      sessionId: dialog.sessionId,
      attachments: [
        { id: 'att-1', name: '截图.png', path: '/tmp/shot.png', kind: 'image', scope: 'prompt', createdAt: 1 }
      ]
    });
    task.nodes = [node];
    const state: PlannerState = { version: 2, activeTaskId: task.id, tasks: [task] };

    const result = splitDraftNodeToNewDialog(state, node.id);
    assert.ok(result);
    assert.notEqual(result!.dialogId, dialog.id);
    const newDialog = (task.dialogs || []).find((d) => d.id === result!.dialogId);
    assert.ok(newDialog);
    assert.equal(newDialog!.sessionId, '');
    assert.equal(newDialog!.kind, 'dialog');
    assert.equal(node.dialogId, result!.dialogId);
    assert.equal(node.sessionId, '');
    assert.equal(node.dialogMode, 'new');
    assert.equal(node.title, '迁移后仍保留的标题');
    assert.equal(node.promptText, '这条草稿要无损搬进新 Session');
    assert.equal(node.attachments?.length, 1);
    assert.equal(node.attachments?.[0].path, '/tmp/shot.png');
  });

  it('已完成或未绑定 Session 的节点不迁移', () => {
    const { task, dialog } = buildContinuingTask();
    const doneNode = createNode({
      status: 'done',
      promptText: '已完成',
      dialogId: dialog.id,
      sessionId: dialog.sessionId
    });
    task.nodes = [doneNode];
    const state: PlannerState = { version: 2, activeTaskId: task.id, tasks: [task] };
    assert.equal(splitDraftNodeToNewDialog(state, doneNode.id), null);

    const topicTask = createEmptyTask('待办主题', 'topic');
    const topicNode = topicTask.nodes[0];
    const topicState: PlannerState = { version: 2, activeTaskId: topicTask.id, tasks: [topicTask] };
    assert.equal(splitDraftNodeToNewDialog(topicState, topicNode.id), null);
  });
});
