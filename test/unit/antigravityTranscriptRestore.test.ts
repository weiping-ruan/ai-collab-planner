import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-agy-trunc-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeLongRequest(tag: string): string {
  const paragraphs: string[] = [];
  for (let i = 0; i < 120; i += 1) {
    paragraphs.push(
      `第 ${i + 1} 段（${tag}）：请完整保留这段需求描述，不要截断，也不要省略任何细节。` +
        '这里是一段较长的说明文字，用来模拟真实用户输入的超长多段落需求指令。'
    );
  }
  return paragraphs.join('\n\n');
}

function makeCompactContent(fullRequest: string, keepHead: number, keepTail: number): string {
  const removedBytes = Buffer.byteLength(fullRequest, 'utf8') - keepHead - keepTail;
  return (
    '<USER_REQUEST>\n' +
    fullRequest.slice(0, keepHead) +
    `\n<truncated ${Math.max(1, removedBytes)} bytes>\n` +
    fullRequest.slice(fullRequest.length - keepTail) +
    '\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: 2026-12-15T00:00:00+08:00.\n</ADDITIONAL_METADATA>'
  );
}

function writeLogs(dir: string, opts: { compact?: string[]; full?: string[] }): {
  logsDir: string;
  compactPath: string;
  fullPath: string;
} {
  const logsDir = path.join(dir, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  const compactPath = path.join(logsDir, 'transcript.jsonl');
  const fullPath = path.join(logsDir, 'transcript_full.jsonl');
  if (opts.compact) fs.writeFileSync(compactPath, opts.compact.join('\n') + '\n', 'utf8');
  if (opts.full) fs.writeFileSync(fullPath, opts.full.join('\n') + '\n', 'utf8');
  return { logsDir, compactPath, fullPath };
}

describe('Antigravity 截断日志无损还原完整用户指令', () => {
  it('transcript.jsonl 含 truncated_fields 的长 USER_INPUT 能从 transcript_full.jsonl 完整还原', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const fullRequest = makeLongRequest('完整需求');
    assert.ok(fullRequest.length > 5000, '测试样本应超过 5000 字');
    const compactContent = makeCompactContent(fullRequest, 1200, 800);

    const compactRecords = [
      { step_index: 0, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: compactContent, truncated_fields: ['content'] },
      { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '收到，我会完整处理。' }
    ];
    const fullRecords = [
      { step_index: 0, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: `<USER_REQUEST>\n${fullRequest}\n</USER_REQUEST>` },
      { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '收到，我会完整处理。' }
    ];
    const { compactPath } = writeLogs(makeTempDir(), {
      compact: compactRecords.map((r) => JSON.stringify(r)),
      full: fullRecords.map((r) => JSON.stringify(r))
    });

    const parsed = reader.parseDialogLogFile(compactPath, 'Antigravity');
    const userTurns = parsed.turns.filter((t) => t.role === 'user');
    assert.equal(userTurns.length, 1);
    assert.equal(userTurns[0].text, fullRequest, 'parseDialogLogFile 应还原一字不差的完整用户指令');

    const candidates = reader.extractSyncableUserPromptsFromLog(parsed, []);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].promptText, fullRequest, '导入/同步候选指令应完整无截断');
  });

  it('transcript_full.jsonl 不存在时优雅降级不报错', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const fullRequest = makeLongRequest('降级');
    const compactContent = makeCompactContent(fullRequest, 1000, 500);
    const { compactPath } = writeLogs(makeTempDir(), {
      compact: [
        JSON.stringify({
          step_index: 0,
          source: 'USER',
          type: 'USER_INPUT',
          status: 'DONE',
          content: compactContent,
          truncated_fields: ['content']
        })
      ]
    });

    const parsed = reader.parseDialogLogFile(compactPath, 'Antigravity');
    const userTurns = parsed.turns.filter((t) => t.role === 'user');
    assert.equal(userTurns.length, 1);
    assert.ok(userTurns[0].text.length > 0, '缺少完整日志时应正常解析紧凑日志');
  });

  it('多条截断 USER_INPUT 及 rewind 重复 step_index 能准确匹配各自完整内容', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const reqA = makeLongRequest('第一轮A');
    const reqB = makeLongRequest('被回滚的B');
    const reqC = makeLongRequest('rewind后的C');
    const compactA = makeCompactContent(reqA, 900, 600);
    const compactB = makeCompactContent(reqB, 700, 400);
    const compactC = makeCompactContent(reqC, 800, 500);

    const compactRecords = [
      { step_index: 1, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: compactA, truncated_fields: ['content'] },
      { step_index: 2, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '回复A' },
      { step_index: 5, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: compactB, truncated_fields: ['content'] },
      { step_index: 6, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '回复B' },
      // rewind 后重新提交同一 step_index=5 的指令 C
      { step_index: 5, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: compactC, truncated_fields: ['content'] },
      { step_index: 6, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '回复C' },
      { step_index: 8, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: '<USER_REQUEST>\n确认\n</USER_REQUEST>' },
      { step_index: 9, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '已完成' }
    ];
    const fullRecords = [
      { step_index: 1, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: `<USER_REQUEST>\n${reqA}\n</USER_REQUEST>` },
      { step_index: 2, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '回复A' },
      { step_index: 5, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: `<USER_REQUEST>\n${reqB}\n</USER_REQUEST>` },
      { step_index: 6, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '回复B' },
      { step_index: 5, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: `<USER_REQUEST>\n${reqC}\n</USER_REQUEST>` },
      { step_index: 6, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '回复C' },
      { step_index: 8, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: '<USER_REQUEST>\n确认\n</USER_REQUEST>' },
      { step_index: 9, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: '已完成' }
    ];
    const { compactPath } = writeLogs(makeTempDir(), {
      compact: compactRecords.map((r) => JSON.stringify(r)),
      full: fullRecords.map((r) => JSON.stringify(r))
    });

    const parsed = reader.parseDialogLogFile(compactPath, 'Antigravity');
    const candidates = reader.extractSyncableUserPromptsFromLog(parsed, []);
    const prompts = candidates.map((c) => c.promptText);
    assert.ok(prompts.includes(reqA), '第一条长指令应完整还原');
    assert.ok(!prompts.includes(reqB), 'rewind 覆盖的旧指令不应残留');
    assert.ok(prompts.includes(reqC), 'rewind 后同 step_index 的新指令必须匹配到自己的完整内容');
    assert.ok(prompts.includes('确认'), '普通短指令不受影响');
    assert.equal(candidates[0].promptText, reqA);
  });

  it('仅存在 transcript_full.jsonl 时也能作为兜底被识别并解析', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const home = makeTempDir();
    const sid = 'sid-full-only';
    const req = makeLongRequest('仅完整日志');
    const logsDir = path.join(home, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    fs.writeFileSync(
      path.join(logsDir, 'transcript_full.jsonl'),
      JSON.stringify({
        step_index: 0,
        source: 'USER',
        type: 'USER_INPUT',
        status: 'DONE',
        content: `<USER_REQUEST>\n${req}\n</USER_REQUEST>`
      }) + '\n',
      'utf8'
    );

    const sessions = reader.listAntigravitySessionsForImport([], {
      homeDir: home,
      limit: 20,
      includeAllProjects: true
    });
    const hit = sessions.find((s) => s.sessionId === sid);
    assert.ok(hit, '缺少 transcript.jsonl 时仍应识别 transcript_full.jsonl 会话');
    assert.ok(hit?.logFilePath?.endsWith('transcript_full.jsonl'));
    const parsed = reader.parseDialogLogFile(hit!.logFilePath!, 'Antigravity');
    const candidates = reader.extractSyncableUserPromptsFromLog(parsed, []);
    assert.equal(candidates[0]?.promptText, req);
  });

  it('PLANNER_RESPONSE 的 content 被截断时能从 transcript_full.jsonl 完整还原，且只回填 content', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const fullContent =
      '开头：我先检查了现有实现。\n' +
      '中间详细过程。'.repeat(400) +
      '\n最终结论：已完成全部改动并补齐验证。';
    const compactContent = `${fullContent.slice(0, 1200)}\n<truncated 4321 bytes>\n${fullContent.slice(-800)}`;
    const compactThinking = '<truncated 999 bytes>';
    const fullThinking = '完整思考内容'.repeat(200);
    const compactToolCalls = [{ name: 'read_file', args: { path: '/tmp/a' }, result: '<truncated 888 bytes>' }];
    const fullToolCalls = [{ name: 'read_file', args: { path: '/tmp/a' }, result: '完整工具输出'.repeat(100) }];

    const compactRecords = [
      { step_index: 0, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: '<USER_REQUEST>\n请帮我分析这个问题\n</USER_REQUEST>' },
      {
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        content: compactContent,
        thinking: compactThinking,
        tool_calls: compactToolCalls,
        truncated_fields: ['content', 'thinking', 'tool_calls']
      }
    ];
    const fullRecords = [
      { step_index: 0, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: '<USER_REQUEST>\n请帮我分析这个问题\n</USER_REQUEST>' },
      {
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        content: fullContent,
        thinking: fullThinking,
        tool_calls: fullToolCalls
      }
    ];
    const { compactPath } = writeLogs(makeTempDir(), {
      compact: compactRecords.map((r) => JSON.stringify(r)),
      full: fullRecords.map((r) => JSON.stringify(r))
    });

    const parsed = reader.parseDialogLogFile(compactPath, 'Antigravity');
    const aiTurns = parsed.turns.filter((t) => t.role === 'assistant');
    assert.equal(aiTurns.length, 1);
    assert.equal(aiTurns[0].text, fullContent.trim(), 'AI 回复正文必须完整还原');
    assert.equal(aiTurns[0].thinking, compactThinking, 'thinking 不应被回填，避免撑爆内存');
    assert.equal(parsed.transcriptRestoreErrors, undefined, '完整还原后不应产生告警');
  });

  it('PLANNER_RESPONSE 仅 thinking/tool_calls 被截断而 content 完整时不触发 transcriptRestoreErrors', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const { compactPath } = writeLogs(makeTempDir(), {
      compact: [
        JSON.stringify({ step_index: 0, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: '<USER_REQUEST>\n请问下一步怎么做\n</USER_REQUEST>' }),
        JSON.stringify({
          step_index: 1,
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          content: '正文完整，无需回填。',
          thinking: '<truncated 2000 bytes>',
          tool_calls: [{ name: 'grep', args: {}, result: '<truncated 3000 bytes>' }],
          truncated_fields: ['thinking', 'tool_calls']
        })
      ]
    });

    const parsed = reader.parseDialogLogFile(compactPath, 'Antigravity');
    assert.equal(parsed.turns.find((t) => t.role === 'assistant')?.text, '正文完整，无需回填。');
    assert.equal(parsed.transcriptRestoreErrors, undefined, 'content 完整时不应报错');
  });

  it('紧凑日志含截断记录但 transcript_full.jsonl 缺失或无法匹配时不抛错但记录 transcriptRestoreErrors', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const fullRequest = makeLongRequest('缺失完整版');
    const compactUser = {
      step_index: 0,
      source: 'USER',
      type: 'USER_INPUT',
      status: 'DONE',
      content: makeCompactContent(fullRequest, 1000, 500),
      truncated_fields: ['content']
    };
    const compactAi = {
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      content: '开头内容\n<truncated 5000 bytes>\n结尾结论',
      truncated_fields: ['content']
    };

    // 1) 缺少 transcript_full.jsonl
    const missingDir = makeTempDir();
    const missingLogs = writeLogs(missingDir, {
      compact: [compactUser, compactAi].map((r) => JSON.stringify(r))
    });
    const missingParsed = reader.parseDialogLogFile(missingLogs.compactPath, 'Antigravity');
    assert.ok(Array.isArray(missingParsed.transcriptRestoreErrors) && missingParsed.transcriptRestoreErrors.length > 0);
    assert.ok(missingParsed.transcriptRestoreErrors!.join('；').includes('缺少完整日志'));
    assert.ok(missingParsed.transcriptRestoreErrors!.join('；').includes('用户指令 1 条'));
    assert.ok(missingParsed.transcriptRestoreErrors!.join('；').includes('AI 回复正文 1 条'));

    // 2) transcript_full.jsonl 存在但对应记录无法匹配
    const mismatchDir = makeTempDir();
    const mismatchLogs = writeLogs(mismatchDir, {
      compact: [JSON.stringify(compactUser)],
      full: [JSON.stringify({ step_index: 99, source: 'USER', type: 'USER_INPUT', status: 'DONE', content: '<USER_REQUEST>\n别的对话\n</USER_REQUEST>' })]
    });
    const mismatchParsed = reader.parseDialogLogFile(mismatchLogs.compactPath, 'Antigravity');
    assert.ok(Array.isArray(mismatchParsed.transcriptRestoreErrors) && mismatchParsed.transcriptRestoreErrors.length > 0);
    assert.ok(mismatchParsed.transcriptRestoreErrors!.join('；').includes('未能在完整日志'));
    assert.ok(mismatchParsed.transcriptRestoreErrors!.join('；').includes('用户指令 1 条'));
  });

  it('IT-183: 首轮完成后再次出现 step_index === 0 的撤回重发，旧首轮应被弹掉并仅保留新首轮及后续轮次', () => {
    const reader = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const records = [
      { step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: '2026-12-14T09:25:06Z', content: '<USER_REQUEST>\n第一轮：讲清不弹窗原因（后被撤回）\n</USER_REQUEST>' },
      { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-14T09:26:00Z', content: '已讲清不弹窗原因' },
      // 首轮完成后，在 Antigravity 中撤回第 1 轮并重新发送，新首轮 step_index 重新从 0 开始
      { step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: '2026-12-15T03:34:56Z', content: '<USER_REQUEST>\n新首轮：新增 session id 复制\n</USER_REQUEST>' },
      { step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-15T03:39:01Z', content: '已完成 session id 复制' },
      { step_index: 2, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: '2026-12-19T02:43:05Z', content: '<USER_REQUEST>\n第二轮：有新对话是啥意思\n</USER_REQUEST>' },
      { step_index: 3, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-19T02:43:23Z', content: '解释有新对话含义' }
    ];
    const dir = makeTempDir();
    const { compactPath } = writeLogs(dir, { compact: records.map((r) => JSON.stringify(r)) });
    const parsed = reader.parseDialogLogFile(compactPath, 'Antigravity');
    const userTurns = parsed.turns.filter((t) => t.role === 'user');
    assert.deepEqual(
      userTurns.map((t) => t.text),
      ['新首轮：新增 session id 复制', '第二轮：有新对话是啥意思'],
      '撤回重发的新首轮应替换旧首轮，旧首轮不得残留'
    );
    const candidates = reader.extractSyncableUserPromptsFromLog(parsed, []);
    assert.deepEqual(
      candidates.map((c) => c.promptText),
      ['新首轮：新增 session id 复制', '第二轮：有新对话是啥意思']
    );
  });
});
