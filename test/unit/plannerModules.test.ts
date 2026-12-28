import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  createEmptyTask,
  createNode,
  getNodeActiveModuleIds,
  moveActiveModuleToTask,
  normalizeTaskActiveModules,
  reconcileState,
  removeActiveModuleFromTask,
  type PlannerState,
  type TopicActiveModule
} from '../../src/store';
import {
  buildLocalModuleSyncProposals,
  buildModuleSyncPrompt,
  checkTaskModulesHealthAsync,
  collectModuleSyncContextAsync,
  collectModuleSyncProposalsAsync,
  collectShallowDirectoryTreeAsync,
  formatModuleContextNoteBlock,
  formatModuleContextNotesBlock,
  isModuleStale,
  mergeCopyAttachmentPaths,
  normalizeModuleContextNote,
  parseModuleSyncProposals,
  pickSuggestedModule,
  resolveModuleContextNoteForCopy,
  resolveModuleContextNotesForCopy,
  scanRecentModuleFilesAsync,
  scoreModuleRelevance,
  sortActiveModulesForText,
  splitActiveAndStaleModules,
  splitRecentStaleAndArchivedModules,
  type ModuleSyncInput
} from '../../src/plannerModules';

const DAY_MS = 24 * 60 * 60 * 1000;
const tempDirs: string[] = [];

function makeTempDir(prefix = 'acp-mod-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function makeModule(partial: Partial<TopicActiveModule> & { id: string; name: string }): TopicActiveModule {
  const now = Date.now();
  return {
    description: '',
    paths: [],
    status: 'active',
    createdAt: iso(now),
    updatedAt: iso(now),
    ...partial
  };
}

describe('活动模块纯逻辑、异步 IO 与 AI 同步提案测试', () => {
  it('TopicActiveModule 旧数据兼容：缺省字段不被改写，新字段清洗后 reconcile 幂等', () => {
    const legacyTask = createEmptyTask('旧数据主题', 'topic');
    legacyTask.nodes[0].promptText = '旧草稿正文';
    const legacyState: PlannerState = { version: 2, activeTaskId: legacyTask.id, tasks: [legacyTask] };
    reconcileState(legacyState);
    assert.equal(reconcileState(legacyState), false, '旧数据首次归一后再次 reconcile 应保持幂等');
    assert.equal(legacyTask.activeModules, undefined);
    assert.equal(legacyTask.recentFilesEnabled, undefined);
    assert.equal(legacyTask.recentFilesDir, undefined);
    assert.equal(legacyTask.lastUsedModuleId, undefined);
    assert.equal(legacyTask.nodes[0].activeModuleId, undefined);
    assert.equal(legacyTask.nodes[0].excludedModulePaths, undefined);

    const rawNormalized = normalizeTaskActiveModules([
      {
        name: ' 支付回调 ',
        description: ' 支付相关 ',
        keywords: ['支付', '支付', ' ', '幂等'],
        paths: [' /p/a ', '/p/a', ''],
        status: 'archived',
        createdAt: '2026-01-02T03:04:05Z',
        updatedAt: '2026-01-03T03:04:05Z',
        lastUsedAt: 1767409445000
      },
      { id: 'dup', name: '重名一' },
      { id: 'dup', name: '重名二' },
      { name: '   ' }
    ]);
    assert.ok(rawNormalized && rawNormalized.length === 3);
    assert.equal(rawNormalized[0].name, '支付回调');
    assert.equal(rawNormalized[0].description, '支付相关');
    assert.deepEqual(rawNormalized[0].keywords, ['支付', '幂等']);
    assert.deepEqual(rawNormalized[0].paths, ['/p/a']);
    assert.equal(rawNormalized[0].status, 'archived');
    assert.equal(rawNormalized[0].lastUsedAt, '2026-01-03T03:04:05.000Z');
    assert.notEqual(rawNormalized[1].id, rawNormalized[2].id, '重复 id 必须自动重排避免覆盖');

    const task = createEmptyTask('新字段主题', 'topic');
    task.activeModules = rawNormalized;
    task.recentFilesEnabled = false;
    task.recentFilesDir = ' ~/Downloads ';
    task.lastUsedModuleId = ' m1 ';
    const node = task.nodes[0];
    node.activeModuleId = ' m1 ';
    node.excludedModulePaths = ['/p/a', '/p/a', '  '];
    const state: PlannerState = { version: 2, activeTaskId: task.id, tasks: [task] };
    assert.equal(reconcileState(state), true);
    assert.equal(task.recentFilesEnabled, false);
    assert.equal(task.recentFilesDir, '~/Downloads');
    assert.equal(task.lastUsedModuleId, 'm1');
    assert.equal(node.activeModuleId, 'm1');
    assert.deepEqual(node.excludedModulePaths, ['/p/a']);
    assert.equal(reconcileState(state), false, '清洗后再次 reconcile 必须保持幂等');

    const created = createNode({ activeModuleId: 'm9', excludedModulePaths: ['/x', '/x'] });
    assert.equal(created.activeModuleId, 'm9');
    assert.deepEqual(created.excludedModulePaths, ['/x']);
  });

  it('30 天未用自动沉底：仅活跃且超过 30 天未使用的模块归入已归档/未用组', () => {
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);
    const fresh = makeModule({ id: 'fresh', name: '新鲜模块', lastUsedAt: iso(now - 10 * DAY_MS), createdAt: iso(now - 40 * DAY_MS) });
    const stale = makeModule({ id: 'stale', name: '陈旧模块', lastUsedAt: iso(now - 31 * DAY_MS), createdAt: iso(now - 60 * DAY_MS) });
    const noLast = makeModule({ id: 'no_last', name: '从未使用', createdAt: iso(now - 31 * DAY_MS), updatedAt: iso(now - 31 * DAY_MS) });
    const archived = makeModule({ id: 'archived', name: '已归档', status: 'archived', lastUsedAt: iso(now) });

    assert.equal(isModuleStale(fresh, now), false);
    assert.equal(isModuleStale(stale, now), true);
    assert.equal(isModuleStale(noLast, now), true);
    assert.equal(isModuleStale(archived, now), false);

    const split = splitActiveAndStaleModules([fresh, stale, noLast, archived], now);
    assert.deepEqual(split.active.map((m) => m.id), ['fresh']);
    assert.deepEqual(split.archivedOrStale.map((m) => m.id).sort(), ['archived', 'no_last', 'stale']);
  });

  it('正文关键词匹配打分：名称/关键词命中优先，同分按最近使用时间排序，空白不误命中', () => {
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);
    const pay = makeModule({ id: 'pay', name: '支付回调', keywords: ['支付', '回调', '幂等'], lastUsedAt: iso(now - 5000) });
    const ui = makeModule({ id: 'ui', name: '界面按钮', keywords: ['按钮', '间距'], lastUsedAt: iso(now - 1000) });
    const stale = makeModule({ id: 'stale', name: '支付旧模块', keywords: ['支付'], lastUsedAt: iso(now - 40 * DAY_MS) });

    assert.ok(scoreModuleRelevance(pay, '请帮我检查支付回调幂等') > scoreModuleRelevance(ui, '请帮我检查支付回调幂等'));
    assert.equal(scoreModuleRelevance(pay, '周末采购清单'), 0);
    assert.equal(scoreModuleRelevance(pay, '   '), 0);
    assert.equal(pickSuggestedModule([pay, ui], '   '), null);
    assert.equal(pickSuggestedModule([pay, ui, stale], '支付回调重试')?.module.id, 'pay', '陈旧模块不参与联想');

    const sorted = sortActiveModulesForText([ui, pay, stale], '支付回调', now);
    assert.deepEqual(sorted.map((m) => m.id), ['pay', 'ui'], '相关度优先且过滤陈旧模块');

    const a = makeModule({ id: 'a', name: '甲', keywords: ['关键字'], lastUsedAt: iso(now - 3000) });
    const b = makeModule({ id: 'b', name: '乙', keywords: ['关键字'], lastUsedAt: iso(now - 1000) });
    assert.deepEqual(sortActiveModulesForText([a, b], '关键字', now).map((m) => m.id), ['b', 'a'], '相关度相同按最近使用时间倒序');
  });

  it('路径健康体检：异步探测存在/失效路径，并发现未纳入模块的新目录与 skills 子目录', async () => {
    const root = makeTempDir('acp-mod-health-');
    const payDir = path.join(root, 'pay');
    fs.mkdirSync(payDir);
    fs.mkdirSync(path.join(root, 'new-area'));
    fs.mkdirSync(path.join(root, 'skills', 'writer'), { recursive: true });
    const missing = path.join(root, 'gone');

    const task = createEmptyTask('健康体检主题', 'topic');
    task.projectPath = root;
    task.projectLinks = [{ id: 'ai', role: 'ai', path: root }];
    task.activeModules = [makeModule({ id: 'm_pay', name: '支付回调', paths: [payDir, missing] })];

    const health = await checkTaskModulesHealthAsync(task, undefined, Date.now());
    assert.equal(health.hasChanges, true);
    assert.equal(health.moduleHealth.m_pay.total, 2);
    assert.deepEqual(health.moduleHealth.m_pay.missingPaths, [missing]);
    assert.equal(health.moduleHealth.m_pay.allMissing, false);
    assert.ok(health.missingPaths.some((x) => x.moduleId === 'm_pay' && x.path === missing));
    assert.ok(health.newDirs.some((d) => d.name === 'new-area' && d.kind === 'dir'));
    assert.ok(health.newDirs.some((d) => d.name === 'writer' && d.kind === 'skill'));
    assert.ok(!health.newDirs.some((d) => d.name === 'pay'), '已被模块覆盖的文件夹不应再算新目录');

    const cleanRoot = makeTempDir('acp-mod-health-clean-');
    fs.mkdirSync(path.join(cleanRoot, 'pay'));
    fs.mkdirSync(path.join(cleanRoot, 'untracked-docs'));
    const cleanTask = createEmptyTask('干净主题', 'topic');
    cleanTask.projectPath = cleanRoot;
    cleanTask.projectLinks = [{ id: 'ai', role: 'ai', path: cleanRoot }];
    cleanTask.activeModules = [makeModule({ id: 'm_clean', name: '支付', paths: [path.join(cleanRoot, 'pay')] })];
    const cleanHealth = await checkTaskModulesHealthAsync(cleanTask, undefined, Date.now());
    assert.ok(cleanHealth.newDirs.some((d) => d.name === 'untracked-docs'), '仍会扫描未纳入文件夹供 AI 整理参考');
    assert.equal(cleanHealth.hasChanges, false, 'IT-201：仅有未纳入文件夹、无失效路径时不应亮灯提醒');
    assert.equal(cleanHealth.moduleHealth.m_clean.allMissing, false);
  });

  it('近期文件异步扫描：只取 15 分钟内前 3 个非隐藏文件，并命中 5 秒短缓存', async () => {
    const dir = makeTempDir('acp-mod-recent-');
    const now = Date.now();
    const mk = (name: string, ageMs: number): string => {
      const p = path.join(dir, name);
      fs.writeFileSync(p, 'x');
      const t = new Date(now - ageMs);
      fs.utimesSync(p, t, t);
      return p;
    };
    const oldFile = mk('old.pdf', 20 * 60 * 1000);
    mk('.hidden.pdf', 1000);
    mk('a.pdf', 1000);
    mk('b.pdf', 2 * 60 * 1000);
    mk('c.pdf', 3 * 60 * 1000);

    const first = await scanRecentModuleFilesAsync(dir, now);
    assert.deepEqual(first.files.map((f) => f.name), ['a.pdf', 'b.pdf', 'c.pdf']);
    assert.ok(!first.files.some((f) => f.path === oldFile), '超过 15 分钟的文件不应出现');
    assert.ok(!first.files.some((f) => f.name.startsWith('.')), '隐藏文件不应出现');

    // 5 秒缓存窗口内新增文件不触发重新扫盘
    mk('d.pdf', 500);
    const cached = await scanRecentModuleFilesAsync(dir, now + 1000);
    assert.deepEqual(cached.files.map((f) => f.name), ['a.pdf', 'b.pdf', 'c.pdf']);
    assert.equal(cached.scannedAt, first.scannedAt);

    // 超过 5 秒缓存后重新扫描，新文件排到最前
    const refreshed = await scanRecentModuleFilesAsync(dir, now + 6000);
    assert.equal(refreshed.files[0].name, 'd.pdf');
    assert.equal(refreshed.files.length, 3);

    await assert.rejects(() => scanRecentModuleFilesAsync(path.join(dir, 'missing-dir'), now + 6000), /文件夹不存在/);
  });

  it('复制草稿路径合并：合并有效且未排除的模块路径与手动附件，自动去重并保持单次排除', () => {
    const pay = makeModule({ id: 'm_pay', name: '支付回调', paths: ['/p/a', '/p/b', '/p/c'] });
    const task = createEmptyTask('复制合并主题', 'topic');
    task.activeModules = [pay];
    const node = createNode({
      activeModuleId: 'm_pay',
      excludedModulePaths: ['/p/b'],
      attachments: [
        { id: 'a1', name: 'a', path: '/p/a', kind: 'file', scope: 'prompt', createdAt: 1 },
        { id: 'a2', name: 'm', path: '/manual.md', kind: 'file', scope: 'prompt', createdAt: 1 },
        { id: 'a3', name: 'w', path: '/wait.txt', kind: 'file', scope: 'waiting', createdAt: 1 }
      ]
    });
    const merged = mergeCopyAttachmentPaths({
      task,
      node,
      scope: 'prompt',
      missingPaths: ['/p/c']
    });
    assert.deepEqual(merged, ['/p/a', '/manual.md'], '排除项与失效路径被跳过，手动重复路径自动去重');
    const waiting = mergeCopyAttachmentPaths({ task, node, scope: 'waiting' });
    assert.deepEqual(waiting, ['/wait.txt'], '等待备注只合并 waiting 范围的手动附件');

    // 不关联模块时只保留手动附件
    const plainNode = createNode({
      attachments: [{ id: 'a4', name: 'm', path: '/manual.md', kind: 'file', scope: 'prompt', createdAt: 1 }]
    });
    assert.deepEqual(mergeCopyAttachmentPaths({ task, node: plainNode, scope: 'prompt' }), ['/manual.md']);
  });

  it('AI 同步提案：Prompt 带模块与目录信息，JSON 解析过滤编造路径，本地启发式可兜底', async () => {
    const root = makeTempDir('acp-mod-sync-');
    const payDir = path.join(root, 'pay');
    const extraDir = path.join(root, 'extra');
    const newDir = path.join(root, 'newdir');
    fs.mkdirSync(payDir);
    fs.mkdirSync(extraDir);
    fs.mkdirSync(newDir);
    fs.mkdirSync(path.join(root, 'skills', 'writer'), { recursive: true });
    const now = Date.now();
    const missingGone = path.join(root, 'gone');
    const oldPlaceNewDir = path.join(root, 'old-place', 'newdir');

    const payMod = makeModule({ id: 'm_pay', name: '支付回调', keywords: ['支付'], paths: [payDir, missingGone] });
    const repairMod = makeModule({ id: 'm_repair', name: '待修复模块', paths: [oldPlaceNewDir] });
    const staleMod = makeModule({
      id: 'm_stale',
      name: '陈旧模块',
      lastUsedAt: iso(now - 40 * DAY_MS),
      createdAt: iso(now - 60 * DAY_MS),
      paths: [payDir]
    });

    const task = createEmptyTask('活动模块同步主题', 'topic');
    task.projectPath = root;
    task.projectLinks = [{ id: 'ai', role: 'ai', path: root }];
    task.activeModules = [payMod, repairMod, staleMod];

    const dirs = await collectShallowDirectoryTreeAsync([{ path: root, role: 'ai' }]);
    const health = await checkTaskModulesHealthAsync(task, undefined, now);
    const input: ModuleSyncInput = {
      taskTitle: task.title,
      roots: [{ path: root, role: 'ai' }],
      dirs,
      modules: task.activeModules,
      health,
      now
    };

    const prompt = buildModuleSyncPrompt(input);
    assert.ok(prompt.includes('m_pay') && prompt.includes('支付回调'), 'Prompt 必须携带现有模块 id 与名称');
    assert.ok(prompt.includes(payDir) && prompt.includes(extraDir), 'Prompt 必须携带浅层目录绝对路径');
    assert.ok(prompt.includes('失效路径'), 'Prompt 必须携带路径失效信息');

    const rawJson = JSON.stringify({
      summary: '整理出 3 条建议',
      proposals: [
        { kind: 'add', name: '新增区域', description: '整理新文件夹', keywords: ['新增'], paths: [extraDir, '/not/allowed'], reason: '发现新目录' },
        { kind: 'update', moduleId: 'm_pay', paths: [payDir], reason: '移除失效路径' },
        { kind: 'archive', moduleId: 'm_stale', reason: '超过 30 天未用' },
        { kind: 'archive', moduleId: 'm_unknown', reason: '不存在的模块应被忽略' }
      ]
    });
    const parsed = parseModuleSyncProposals('```json\n' + rawJson + '\n```', input, 'Claude Code CLI');
    assert.ok(parsed);
    assert.equal(parsed.source, 'cli');
    assert.equal(parsed.engineLabel, 'Claude Code CLI');
    assert.equal(parsed.summary, '整理出 3 条建议');
    assert.equal(parsed.proposals.length, 3);
    const addProp = parsed.proposals.find((p) => p.kind === 'add');
    assert.deepEqual(addProp?.paths, [extraDir], '不在目录清单里的编造路径必须被过滤');
    assert.ok(parsed.proposals.some((p) => p.kind === 'update' && p.moduleId === 'm_pay' && p.paths?.[0] === payDir));
    assert.ok(parsed.proposals.some((p) => p.kind === 'archive' && p.moduleId === 'm_stale'));
    assert.equal(parseModuleSyncProposals('这不是 JSON', input, 'x'), null);

    const local = buildLocalModuleSyncProposals(input);
    assert.equal(local.source, 'local');
    const payUpdate = local.proposals.find((p) => p.kind === 'update' && p.moduleId === 'm_pay');
    assert.deepEqual(payUpdate?.paths, [payDir], '部分失效路径应生成移除失效路径的更新建议');
    const repairUpdate = local.proposals.find((p) => p.kind === 'update' && p.moduleId === 'm_repair');
    assert.deepEqual(repairUpdate?.paths, [newDir], '同名文件夹应自动修复失效路径');
    assert.ok(local.proposals.some((p) => p.kind === 'archive' && p.moduleId === 'm_stale'), '超过 30 天未用应建议归档');
    assert.ok(local.proposals.some((p) => p.kind === 'add' && p.paths?.includes(extraDir)), '未纳入模块的新目录应建议新增');
    assert.ok(local.proposals.some((p) => p.kind === 'add' && p.name === 'writer'), '未纳入模块的技能目录应建议新增');
    const writerAdd = local.proposals.find((p) => p.kind === 'add' && p.name === 'writer');
    assert.equal(writerAdd?.description, undefined, '本地新增提案不再用 description 重复文件夹名');
    assert.ok(writerAdd?.reason.includes('新子文件夹「writer」'), '本地新增提案理由应只写一句通顺大白话');
    const extraAdd = local.proposals.find((p) => p.kind === 'add' && p.paths?.includes(extraDir));
    assert.equal(extraAdd?.description, undefined);
    assert.ok(extraAdd?.reason.includes('主工作文件夹里发现新文件夹「extra」'));
    assert.ok(!local.proposals.some((p) => p.kind === 'add' && p.paths?.includes(newDir)), '已被修复建议认领的目录不应重复新增');

    const asyncResult = await collectModuleSyncProposalsAsync({
      task,
      engine: 'claude',
      skipCli: true,
      now
    });
    assert.equal(asyncResult.source, 'local');
    assert.ok(asyncResult.proposals.length > 0, '无 CLI 时应走本地启发式兜底并正常返回提案');
  });

  it('IT-194: 轻路标字段归一化幂等且旧数据 100% 兼容', () => {
    const legacyTask = createEmptyTask('旧数据轻路标', 'topic');
    const legacyState: PlannerState = { version: 2, activeTaskId: legacyTask.id, tasks: [legacyTask] };
    reconcileState(legacyState);
    assert.equal(legacyTask.modulesLastSyncedAt, undefined);
    assert.equal(legacyTask.modulesLastSyncedCommit, undefined);
    assert.equal(legacyTask.nodes[0].excludeModuleContextNote, undefined);

    const norm = normalizeTaskActiveModules([
      { name: '机制', contextNote: '  先确认再执行  ', paths: [] },
      { name: '空约定', contextNote: '   ', paths: [] },
      { name: '超长约定', contextNote: 'a'.repeat(4500), paths: [] }
    ]);
    assert.ok(norm && norm.length === 3);
    assert.equal(norm[0].contextNote, '先确认再执行');
    assert.equal(norm[1].contextNote, undefined, 'trim 后为空串的约定不落盘');
    assert.equal(norm[2].contextNote?.length, 4000, '模块说明限长 4000 字');

    const task = createEmptyTask('新字段归一', 'topic');
    task.activeModules = norm;
    task.modulesLastSyncedAt = ' 2026-12-25T08:00:00.000Z ';
    task.modulesLastSyncedCommit = ' abc1234 ';
    const node = task.nodes[0];
    node.excludeModuleContextNote = true;
    const state: PlannerState = { version: 2, activeTaskId: task.id, tasks: [task] };
    assert.equal(reconcileState(state), true);
    assert.equal(task.modulesLastSyncedAt, '2026-12-25T08:00:00.000Z');
    assert.equal(task.modulesLastSyncedCommit, 'abc1234');
    assert.equal(node.excludeModuleContextNote, true);
    assert.equal(reconcileState(state), false, '清洗后再次 reconcile 必须幂等');

    task.modulesLastSyncedAt = 'not-a-date';
    task.modulesLastSyncedCommit = '   ';
    node.excludeModuleContextNote = false;
    assert.equal(reconcileState(state), true);
    assert.equal(task.modulesLastSyncedAt, undefined);
    assert.equal(task.modulesLastSyncedCommit, undefined);
    assert.equal(node.excludeModuleContextNote, undefined);
    assert.equal(reconcileState(state), false);

    const created = createNode({ excludeModuleContextNote: true });
    assert.equal(created.excludeModuleContextNote, true);
  });

  it('IT-194: 复制草稿拼装关联模块说明，正文去重、单次排除并支持 0 路径纯机制模块', () => {
    const mod = makeModule({
      id: 'm_note',
      name: '发布流程',
      contextNote: '先确认变更清单，再统一发布。',
      paths: []
    });
    const task = createEmptyTask('模块说明主题', 'topic');
    task.activeModules = [mod];
    const node = createNode({ activeModuleId: 'm_note' });

    const info = resolveModuleContextNoteForCopy({ task, node, scope: 'prompt', bodyText: '' });
    assert.ok(info);
    assert.equal(info.moduleName, '发布流程');
    assert.equal(info.note, '先确认变更清单，再统一发布。');
    assert.equal(
      formatModuleContextNoteBlock(info),
      '[补充背景参考（来自活动模块「发布流程」；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]\n先确认变更清单，再统一发布。'
    );
    assert.deepEqual(
      mergeCopyAttachmentPaths({ task, node, scope: 'prompt' }),
      [],
      '0 路径纯机制模块不产生附件路径，但模块说明仍由复制逻辑附带'
    );
    assert.equal(
      resolveModuleContextNoteForCopy({ task, node, scope: 'prompt', bodyText: '先确认变更清单，再统一发布。' }),
      null,
      '正文已包含该段约定时不再重复附带'
    );
    assert.equal(
      resolveModuleContextNoteForCopy({
        task,
        node: { ...node, excludeModuleContextNote: true },
        scope: 'prompt',
        bodyText: ''
      }),
      null,
      '单次排除后不再附带'
    );
    assert.equal(
      resolveModuleContextNoteForCopy({ task, node, scope: 'waiting', bodyText: '' }),
      null,
      '备注等待区不附带模块背景'
    );

    const plain = makeModule({ id: 'm_plain', name: '无约定模块', paths: ['/p/a'] });
    task.activeModules.push(plain);
    assert.equal(
      resolveModuleContextNoteForCopy({
        task,
        node: { ...node, activeModuleId: 'm_plain' },
        scope: 'prompt',
        bodyText: ''
      }),
      null
    );
    assert.equal(normalizeModuleContextNote(' 第一行\r\n第二行 '), '第一行\n第二行');
  });

  it('IT-194: 高视野同步上下文采集关键文件、限长文档摘要、git 日志与近期对话', async () => {
    const root = makeTempDir('acp-it194-ctx-');
    fs.mkdirSync(path.join(root, 'src', 'webview'), { recursive: true });
    fs.mkdirSync(path.join(root, 'node_modules', 'x'), { recursive: true });
    fs.mkdirSync(path.join(root, 'out'), { recursive: true });
    fs.writeFileSync(path.join(root, 'README.md'), '# 项目说明\n' + '甲'.repeat(4000));
    fs.writeFileSync(path.join(root, 'DESKTOP_APP_GUIDE.md'), '桌面指南');
    fs.writeFileSync(path.join(root, 'package-lock.json'), '{}');
    fs.writeFileSync(path.join(root, 'logo.png'), 'bin');
    fs.writeFileSync(path.join(root, 'src', 'webview', 'a.ts'), 'export const a = 1;');
    fs.writeFileSync(path.join(root, 'src', 'webview', 'b.ts'), 'export const b = 2;');
    fs.writeFileSync(path.join(root, 'node_modules', 'x', 'index.js'), 'x');
    fs.writeFileSync(path.join(root, 'out', 'compiled.js'), 'x');
    fs.writeFileSync(
      path.join(root, 'ITERATION_LOG.md'),
      ['### IT-190 · 旧', '旧内容', '### IT-193 · 今日', '锁定引擎', '### IT-194 · 今日', '轻路标卡片升级'].join('\n')
    );
    const commit = (msg: string) => {
      execFileSync('git', ['-C', root, 'add', '-A']);
      execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', msg]);
    };
    execFileSync('git', ['-C', root, 'init', '-q']);
    commit('初始提交');
    fs.writeFileSync(path.join(root, 'src', 'webview', 'b.ts'), 'export const b = 3;');
    commit('调整写作助手');

    const dirs = await collectShallowDirectoryTreeAsync([{ path: root, role: 'ai' }]);
    const fileNames = dirs.filter((d) => d.kind === 'file').map((d) => d.name);
    assert.ok(fileNames.includes('README.md') && fileNames.includes('a.ts') && fileNames.includes('b.ts'));
    assert.ok(!fileNames.includes('package-lock.json'), '锁文件应被过滤');
    assert.ok(!fileNames.includes('logo.png'), '二进制文件应被过滤');
    assert.ok(!dirs.some((d) => d.path.includes('node_modules') || d.path.includes(`${path.sep}out${path.sep}`)));

    const dialogs = Array.from({ length: 16 }, (_, i) => ({
      id: `d${i}`,
      title: `对话${i}`,
      contextSummary: `摘要${i}`,
      archived: i % 2 === 0,
      lastActiveAt: 1000 + i,
      kind: 'dialog' as const,
      sessionId: `s${i}`
    }));
    const ctx = await collectModuleSyncContextAsync([{ path: root, role: 'ai' }], { dialogs });
    assert.ok(ctx.docSummaries.some((d) => d.name === 'README.md'));
    assert.ok(ctx.docSummaries.some((d) => d.name === 'DESKTOP_APP_GUIDE.md'));
    assert.ok(
      ctx.docSummaries.some(
        (d) => d.name.includes('ITERATION_LOG.md') && d.text.includes('IT-194') && d.text.includes('轻路标卡片升级')
      ),
      '迭代日志应读取末尾最近几条'
    );
    const totalDocChars = ctx.docSummaries.reduce((n, d) => n + d.text.length, 0);
    assert.ok(totalDocChars <= 2400, `文档摘要总字数应控制在 2400 字以内，实得 ${totalDocChars}`);
    assert.ok(ctx.gitLog.includes('调整写作助手') && ctx.gitLog.includes('初始提交'));
    assert.equal(ctx.recentDialogs.length, 12, '近期对话最多 12 条');
    assert.equal(ctx.recentDialogs[0].title, '对话15');
    assert.equal(ctx.recentDialogs[0].archived, false);
    assert.equal(ctx.recentDialogs[1].archived, true);

    const nonGit = makeTempDir('acp-it194-nongit-');
    const nonGitCtx = await collectModuleSyncContextAsync([{ path: nonGit, role: 'ai' }], { dialogs: [] });
    assert.equal(nonGitCtx.gitLog, '', '非 git 目录应静默降级');
    assert.equal(nonGitCtx.recentDialogs.length, 0);
  });

  it('IT-194: 同步提示含文件/文档/git/对话，解析器放行具体文件路径并兼容 contextNote 与 0 路径提案', async () => {
    const root = makeTempDir('acp-it194-parse-');
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    const filePath = path.join(root, 'src', 'app.ts');
    fs.writeFileSync(filePath, 'export {};');
    const dirs = await collectShallowDirectoryTreeAsync([{ path: root, role: 'ai' }]);
    const task = createEmptyTask('解析主题', 'topic');
    const health = await checkTaskModulesHealthAsync(task);
    const m1 = makeModule({ id: 'm1', name: '模块一', paths: [filePath] });
    const m2 = makeModule({ id: 'm2', name: '模块二', paths: [filePath] });
    const input: ModuleSyncInput = {
      taskTitle: task.title,
      roots: [{ path: root, role: 'ai' }],
      dirs,
      modules: [m1, m2],
      health,
      now: Date.now(),
      docSummaries: [{ name: 'README.md', text: '项目说明摘要' }],
      gitLog: 'abc1234 最近一次提交',
      recentDialogs: [{ title: '近期对话', summary: '对话摘要', archived: false }]
    };
    const prompt = buildModuleSyncPrompt(input);
    assert.ok(prompt.includes('[文件]') && prompt.includes(filePath), 'Prompt 应展示具体文件路径');
    assert.ok(prompt.includes('项目说明摘要') && prompt.includes('abc1234 最近一次提交') && prompt.includes('近期对话'));
    assert.ok(prompt.includes('contextNote'), 'Prompt 应引导输出模块说明字段');

    const parsed = parseModuleSyncProposals(
      JSON.stringify({
        summary: '给出 3 条建议',
        proposals: [
          { kind: 'add', name: '具体文件模块', contextNote: '只改这个入口文件', paths: [filePath], reason: '新功能' },
          { kind: 'add', name: '纯机制模块', contextNote: '先确认再执行', paths: [], reason: '机制说明' },
          { kind: 'add', name: '无路径无约定', paths: [], reason: '应被忽略' },
          { kind: 'update', moduleId: 'm1', contextNote: '补充约定', paths: [], reason: '补约定' },
          { kind: 'update', moduleId: 'm2', paths: [], reason: '无约定空路径应被忽略' }
        ]
      }),
      input,
      'Claude Code CLI'
    );
    assert.ok(parsed);
    assert.equal(parsed.proposals.length, 3);
    const fileProp = parsed.proposals.find((p) => p.name === '具体文件模块');
    assert.deepEqual(fileProp?.paths, [filePath], '具体文件路径应被放行');
    assert.equal(fileProp?.contextNote, '只改这个入口文件');
    const pure = parsed.proposals.find((p) => p.name === '纯机制模块');
    assert.deepEqual(pure?.paths, [], '带 contextNote 的提案允许 0 路径');
    assert.equal(pure?.contextNote, '先确认再执行');
    const upd = parsed.proposals.find((p) => p.kind === 'update' && p.moduleId === 'm1');
    assert.equal(upd?.contextNote, '补充约定');
    assert.deepEqual(upd?.paths, []);
    assert.ok(!parsed.proposals.some((p) => p.kind === 'update' && p.moduleId === 'm2'));
  });

  it('IT-194: 体检统计同步后新增提交与归档对话，非 git 目录安全降级', async () => {
    const root = makeTempDir('acp-it194-health-');
    fs.mkdirSync(path.join(root, 'pay'));
    const git = (args: string[]) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    const commit = (i: number) => {
      fs.writeFileSync(path.join(root, 'log.txt'), `v${i}`);
      git(['add', '-A']);
      execFileSync('git', [
        '-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', `提交 ${i}`
      ]);
    };
    git(['init', '-q']);
    commit(0);
    const baseHead = git(['rev-parse', '--short', 'HEAD']).trim();
    for (let i = 1; i <= 5; i += 1) commit(i);
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);
    const payDir = path.join(root, 'pay');

    const task = createEmptyTask('体检增强', 'topic');
    task.projectPath = root;
    task.projectLinks = [{ id: 'ai', role: 'ai', path: root }];
    task.activeModules = [makeModule({ id: 'm_pay', name: '支付', paths: [payDir] })];
    task.modulesLastSyncedCommit = baseHead;
    task.modulesLastSyncedAt = iso(now - 10 * DAY_MS);
    task.dialogs = [
      { id: 'd1', sessionId: '', kind: 'dialog', archived: true, archivedAt: now - 5 * DAY_MS },
      { id: 'd2', sessionId: '', kind: 'dialog', archived: true, archivedAt: now - 4 * DAY_MS },
      { id: 'd3', sessionId: '', kind: 'dialog', archived: true, archivedAt: now - 3 * DAY_MS },
      { id: 'd4', sessionId: '', kind: 'dialog', archived: true, archivedAt: now - 20 * DAY_MS }
    ];
    const health = await checkTaskModulesHealthAsync(task, undefined, now);
    assert.equal(health.commitsSinceSync, 5);
    assert.equal(health.archivedDialogsSinceSync, 3);
    assert.equal(health.hasChanges, false, 'IT-201：仅新增提交与归档对话、无模块路径失效时不应主动亮灯提醒');
    assert.ok(health.currentHead && health.currentHead !== baseHead);

    const belowTask = createEmptyTask('体检阈值下', 'topic');
    belowTask.projectPath = root;
    belowTask.projectLinks = [{ id: 'ai', role: 'ai', path: root }];
    belowTask.activeModules = [makeModule({ id: 'm_pay2', name: '支付二', paths: [payDir] })];
    belowTask.modulesLastSyncedCommit = git(['rev-parse', '--short', 'HEAD~4']).trim();
    belowTask.modulesLastSyncedAt = iso(now - 10 * DAY_MS);
    belowTask.dialogs = [
      { id: 'b1', sessionId: '', kind: 'dialog', archived: true, archivedAt: now - 5 * DAY_MS },
      { id: 'b2', sessionId: '', kind: 'dialog', archived: true, archivedAt: now - 4 * DAY_MS }
    ];
    const belowHealth = await checkTaskModulesHealthAsync(belowTask, undefined, now);
    assert.equal(belowHealth.commitsSinceSync, 4);
    assert.equal(belowHealth.archivedDialogsSinceSync, 2);
    assert.equal(belowHealth.hasChanges, false, '无失效路径时不触发提醒');

    const nonGit = makeTempDir('acp-it194-health-nongit-');
    fs.mkdirSync(path.join(nonGit, 'pay'));
    const nonGitTask = createEmptyTask('非 git 体检', 'topic');
    nonGitTask.projectPath = nonGit;
    nonGitTask.projectLinks = [{ id: 'ai', role: 'ai', path: nonGit }];
    nonGitTask.activeModules = [makeModule({ id: 'm_ng', name: '支付', paths: [path.join(nonGit, 'pay')] })];
    nonGitTask.modulesLastSyncedCommit = 'abcdef1';
    nonGitTask.modulesLastSyncedAt = iso(now - DAY_MS);
    const nonGitHealth = await checkTaskModulesHealthAsync(nonGitTask, undefined, now);
    assert.equal(nonGitHealth.commitsSinceSync, undefined);
    assert.equal(nonGitHealth.currentHead, undefined);
    assert.equal(nonGitHealth.hasChanges, false, '非 git 目录应静默降级不报错');
  });

  it('IT-194: 近期常用、近期少用与已归档三态分离', () => {
    const now = Date.UTC(2026, 11, 25, 12, 0, 0);
    const recent = makeModule({ id: 'recent', name: '常用', lastUsedAt: iso(now - 5 * DAY_MS) });
    const stale = makeModule({ id: 'stale', name: '少用', lastUsedAt: iso(now - 31 * DAY_MS) });
    const archived = makeModule({
      id: 'arch',
      name: '归档',
      status: 'archived',
      lastUsedAt: iso(now - 1 * DAY_MS)
    });
    const split = splitRecentStaleAndArchivedModules([recent, stale, archived], now);
    assert.deepEqual(split.recent.map((m) => m.id), ['recent']);
    assert.deepEqual(split.stale.map((m) => m.id), ['stale'], '30 天未用但未归档应归入近期少用');
    assert.deepEqual(split.archived.map((m) => m.id), ['arch'], '真正归档的模块不混入近期少用');
  });

  it('IT-195: 不填手动关键词时，按模块名、模块说明、说明与路径基名自动联想', () => {
    const mod = makeModule({
      id: 'm_auto',
      name: '支付回调',
      description: '处理回调幂等校验，避免重复通知',
      contextNote: '先确认，再执行',
      paths: ['/proj/pay/callback-route.ts']
    });
    assert.ok(scoreModuleRelevance(mod, '请修改 callback-route 的校验逻辑') > 0, '路径基名应参与本地联想');
    assert.ok(scoreModuleRelevance(mod, '请按先确认的要求处理') > 0, '模块说明应参与本地联想');
    assert.ok(scoreModuleRelevance(mod, '帮我看看回调幂等校验') > 0, '说明应参与本地联想');
    assert.ok(scoreModuleRelevance(mod, '支付回调') > scoreModuleRelevance(mod, 'callback-route'), '模块名命中仍优先于路径命中');
    assert.equal(scoreModuleRelevance(mod, '周末采购清单'), 0);
  });

  it('IT-197: 永久删除活动模块并同步清理本主题所有节点的悬空引用与 lastUsedModuleId', () => {
    const task = createEmptyTask('删除模块清理', 'topic');
    const keep = makeModule({ id: 'm_keep', name: '保留模块' });
    const drop = makeModule({ id: 'm_drop', name: '待删模块' });
    task.activeModules = [keep, drop];
    task.lastUsedModuleId = 'm_drop';
    const rootNode = task.nodes[0];
    rootNode.activeModuleId = 'm_drop';
    rootNode.excludedModulePaths = ['/p/a'];
    rootNode.excludeModuleContextNote = true;
    const childNode = createNode({
      parentId: rootNode.id,
      activeModuleId: 'm_drop',
      excludedModulePaths: ['/p/child'],
      excludeModuleContextNote: true
    });
    rootNode.children = [childNode];
    const otherNode = createNode({
      activeModuleId: 'm_keep',
      excludedModulePaths: ['/p/keep'],
      excludeModuleContextNote: true
    });
    task.nodes.push(otherNode);

    const result = removeActiveModuleFromTask(task, 'm_drop');
    assert.equal(result.removed, true);
    assert.equal(result.moduleName, '待删模块');
    assert.equal(result.clearedNodeCount, 2, '父子节点中指向被删模块的引用都应清理');
    assert.deepEqual(task.activeModules?.map((m) => m.id), ['m_keep']);
    assert.equal(task.lastUsedModuleId, undefined, 'lastUsedModuleId 指向被删模块时应一并清空');
    assert.equal(rootNode.activeModuleId, undefined);
    assert.equal(rootNode.excludedModulePaths, undefined);
    assert.equal(rootNode.excludeModuleContextNote, undefined);
    assert.equal(childNode.activeModuleId, undefined);
    assert.equal(childNode.excludedModulePaths, undefined);
    assert.equal(childNode.excludeModuleContextNote, undefined);
    assert.equal(otherNode.activeModuleId, 'm_keep', '指向其他模块的关联不应被误清');
    assert.deepEqual(otherNode.excludedModulePaths, ['/p/keep']);
    assert.equal(otherNode.excludeModuleContextNote, true);

    assert.equal(removeActiveModuleFromTask(task, 'm_missing').removed, false, '删除不存在的模块应安全忽略');
    removeActiveModuleFromTask(task, 'm_keep');
    assert.equal(task.activeModules, undefined, '最后一个模块删除后应清空 activeModules');
  });

  it('IT-208: 多模块关联、冲突确认复制头、单模块独立排除、累计使用次数与删除保留剩余模块', () => {
    const task = createEmptyTask('多模块测试', 'topic');
    const norm = normalizeTaskActiveModules([
      makeModule({ id: 'm1', name: '开发理念', contextNote: '先用最小改动验证，再推广。', paths: ['/p/a'], useCount: 3.9 }),
      makeModule({ id: 'm2', name: '跨文件暗线', contextNote: '改动协议需同步更新前后端。', paths: ['/p/b', '/p/a'], useCount: 0 })
    ]);
    assert.ok(norm);
    assert.equal(norm[0].useCount, 3, 'useCount 应向下取整保留正整数');
    assert.equal(norm[1].useCount, undefined, '非正数 useCount 应清理为缺省');
    task.activeModules = norm;

    const multiNode = createNode({ activeModuleIds: ['m1', 'm2', 'm1'] });
    assert.equal(multiNode.activeModuleId, 'm1');
    assert.deepEqual(multiNode.activeModuleIds, ['m1', 'm2']);
    assert.deepEqual(getNodeActiveModuleIds(multiNode), ['m1', 'm2']);

    const notes = resolveModuleContextNotesForCopy({ task, node: multiNode, scope: 'prompt', bodyText: '请帮我优化' });
    assert.equal(notes.length, 2);
    const block = formatModuleContextNotesBlock(notes);
    assert.ok(
      block.startsWith('[补充背景参考（来自活动模块「开发理念」「跨文件暗线」；不冲突处直接吸收，若与上方本次需求存在实质细节冲突，请先简短指出差异向我确认，不要擅自忽略任何一方）]\n'),
      '多模块应共用一条带冲突确认护栏的引导头'
    );
    assert.ok(block.includes('【开发理念】\n先用最小改动验证，再推广。'));
    assert.ok(block.includes('【跨文件暗线】\n改动协议需同步更新前后端。'));

    const paths = mergeCopyAttachmentPaths({ task, node: multiNode, scope: 'prompt' });
    assert.deepEqual(paths, ['/p/a', '/p/b'], '多模块路径合并应保序去重');

    const oneExcluded = resolveModuleContextNotesForCopy({
      task,
      node: { ...multiNode, excludedModuleNoteIds: ['m1'] },
      scope: 'prompt',
      bodyText: ''
    });
    assert.deepEqual(oneExcluded.map((n) => n.moduleId), ['m2'], '应支持仅排除其中一个模块的说明');

    task.nodes = [multiNode];
    removeActiveModuleFromTask(task, 'm1');
    assert.equal(multiNode.activeModuleId, 'm2', '删除其中一个模块后应保留节点上剩余的另一个模块');
    assert.equal(multiNode.activeModuleIds, undefined, '仅剩一个模块时应收敛回单字段 activeModuleId');
  });

  it('IT-209: 活动模块跨主题自由移动（保留完整配置与使用次数、多模块草稿保余去旧、同名自动加序号与归档态保留）', () => {
    const srcTask = createEmptyTask('源主题', 'topic');
    const dstTask = createEmptyTask('目标主题', 'topic');
    srcTask.activeModules = [
      makeModule({
        id: 'mod_move',
        name: '草稿箱',
        description: '起草与自动保存逻辑',
        contextNote: '## 关键边界\n输入法组词期间禁止重建输入框。',
        keywords: ['草稿', '自动保存'],
        paths: ['/repo/src/draft.ts', '/repo/src/editor.ts'],
        status: 'active',
        lastUsedAt: '2026-12-20T08:00:00.000Z',
        useCount: 7
      }),
      makeModule({
        id: 'mod_stay',
        name: '保留模块',
        contextNote: '留在源主题',
        paths: ['/repo/src/keep.ts']
      }),
      makeModule({
        id: 'mod_arch',
        name: '历史归档模块',
        contextNote: '已归档但也要可移动',
        paths: ['/repo/src/old.ts'],
        status: 'archived'
      })
    ];
    srcTask.lastUsedModuleId = 'mod_move';

    const singleNode = createNode({
      activeModuleId: 'mod_move',
      excludedModulePaths: ['/repo/src/draft.ts'],
      excludeModuleContextNote: true
    });
    const multiNode = createNode({
      activeModuleIds: ['mod_move', 'mod_stay'],
      excludedModuleNoteIds: ['mod_move', 'mod_stay']
    });
    srcTask.nodes = [singleNode, multiNode];

    // 目标主题已有同名模块「草稿箱」，移动时应自动避让重名且不覆盖原目标模块
    dstTask.activeModules = [
      makeModule({ id: 'mod_dst_existing', name: '草稿箱', contextNote: '目标主题原有草稿箱' })
    ];

    const res = moveActiveModuleToTask(srcTask, dstTask, 'mod_move');
    assert.equal(res.moved, true);
    assert.equal(res.moduleName, '草稿箱');
    assert.equal(res.finalName, '草稿箱（2）');
    assert.equal(res.renamedOnConflict, true);
    assert.equal(res.clearedNodeCount, 2);

    assert.deepEqual(
      srcTask.activeModules?.map((m) => m.id),
      ['mod_stay', 'mod_arch'],
      '源主题应移出已移动模块，保留其余模块'
    );
    assert.equal(srcTask.lastUsedModuleId, undefined, '源主题 lastUsedModuleId 指向已移走模块时应清空');
    assert.equal(singleNode.activeModuleId, undefined, '仅挂该模块的源草稿应清空关联');
    assert.equal(singleNode.excludedModulePaths, undefined, '仅挂该模块的源草稿应清空排除路径');
    assert.equal(singleNode.excludeModuleContextNote, undefined, '仅挂该模块的源草稿应清空说明排除标记');
    assert.equal(multiNode.activeModuleId, 'mod_stay', '多模块源草稿移走其一后应保留剩余模块');
    assert.equal(multiNode.activeModuleIds, undefined);
    assert.equal(multiNode.excludeModuleContextNote, true, '剩余单模块若原本被排除说明，应正确收敛到单字段');

    assert.equal(dstTask.activeModules?.length, 2, '目标主题应新增移入的模块且不覆盖原有同名模块');
    const landed = dstTask.activeModules![0];
    assert.equal(landed.id, 'mod_move', '无 ID 冲突时保留原 ID');
    assert.equal(landed.name, '草稿箱（2）');
    assert.equal(landed.contextNote, '## 关键边界\n输入法组词期间禁止重建输入框。');
    assert.deepEqual(landed.paths, ['/repo/src/draft.ts', '/repo/src/editor.ts']);
    assert.deepEqual(landed.keywords, ['草稿', '自动保存']);
    assert.equal(landed.useCount, 7, '累计使用次数应原样保留');
    assert.equal(landed.lastUsedAt, '2026-12-20T08:00:00.000Z');
    assert.equal(landed.status, 'active');

    // 已归档模块同样可自由移动到目标主题，并保持已归档状态
    const archRes = moveActiveModuleToTask(srcTask, dstTask, 'mod_arch');
    assert.equal(archRes.moved, true);
    assert.equal(archRes.renamedOnConflict, false);
    assert.equal(archRes.finalName, '历史归档模块');
    const landedArch = dstTask.activeModules!.find((m) => m.id === 'mod_arch');
    assert.ok(landedArch && landedArch.status === 'archived', '已归档模块移入后应保持 archived 状态');

    // 边界保护：移到自身或移动不存在模块均安全无副作用
    assert.equal(moveActiveModuleToTask(srcTask, srcTask, 'mod_stay').moved, false);
    assert.equal(moveActiveModuleToTask(srcTask, dstTask, 'mod_missing').moved, false);
  });
});
