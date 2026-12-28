import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { consumeOpenRequest, resolveOpenTarget } from '../../src/openRequest';
import { PlannerTask } from '../../src/storeTypes';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeTasks(): PlannerTask[] {
  return [
    {
      id: 'task_old',
      title: '旧主题',
      archived: true,
      projectPath: '/tmp/demo-proj',
      dialogs: [{ id: 'dlg_old', kind: 'dialog', sessionId: 'abc-123' }],
      nodes: []
    },
    {
      id: 'task_live',
      title: '活跃主题',
      projectPath: '/tmp/demo-proj/',
      dialogs: [
        { id: 'dlg_live', kind: 'dialog', sessionId: 'abc-123' },
        { id: 'dlg_log', kind: 'dialog', sessionId: 'other-1', logFilePath: '/tmp/logs/x.jsonl' },
        { id: 'dlg_topic', kind: 'topic', sessionId: '' }
      ],
      nodes: []
    }
  ] as unknown as PlannerTask[];
}

describe('外部软件请求定位到 Session（open-request）', () => {
  it('能按编号（忽略 agy:/claude: 前缀与大小写）优先定位到活跃主题里的对话', () => {
    const tasks = makeTasks();
    assert.deepEqual(resolveOpenTarget(tasks, { sessionId: 'agy:ABC-123', requestedAt: 1 }), {
      kind: 'dialog',
      taskId: 'task_live',
      dialogId: 'dlg_live'
    });
  });

  it('编号对不上时用原始对话文件路径兜底，仍找不到则退到同项目主题，再不行返回 none', () => {
    const tasks = makeTasks();
    assert.deepEqual(
      resolveOpenTarget(tasks, { sessionId: 'nope', logFilePath: '/tmp/logs/x.jsonl', requestedAt: 1 }),
      { kind: 'dialog', taskId: 'task_live', dialogId: 'dlg_log' }
    );
    assert.deepEqual(
      resolveOpenTarget(tasks, { sessionId: 'nope', projectDir: '/tmp/demo-proj', requestedAt: 1 }),
      { kind: 'project', taskId: 'task_live' }
    );
    assert.deepEqual(resolveOpenTarget(tasks, { sessionId: 'nope', projectDir: '/tmp/else', requestedAt: 1 }), {
      kind: 'none'
    });
  });

  it('consumeOpenRequest 只响应一次：读完即删，过期或损坏的请求直接忽略', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-open-req-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'open-request.json');
    const now = Date.now();

    fs.writeFileSync(file, JSON.stringify({ sessionId: ' s1 ', projectDir: '/p', requestedAt: now }), 'utf8');
    assert.deepEqual(consumeOpenRequest(file, now + 1000), { sessionId: 's1', projectDir: '/p', requestedAt: now });
    assert.equal(fs.existsSync(file), false, '读取后必须删除');
    assert.equal(consumeOpenRequest(file, now), null, '文件已不存在');

    fs.writeFileSync(file, JSON.stringify({ sessionId: 's1', requestedAt: now - 10 * 60 * 1000 }), 'utf8');
    assert.equal(consumeOpenRequest(file, now), null, '过期请求不应触发跳转');
    assert.equal(fs.existsSync(file), false, '过期请求也要清掉');

    fs.writeFileSync(file, '{坏掉的 json', 'utf8');
    assert.equal(consumeOpenRequest(file, now), null);
    assert.equal(fs.existsSync(file), false);
  });
});
