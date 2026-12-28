import { afterEach, describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { StoreContextLike, StoreMementoLike } from '../../src/store';

function createMockMemento(): StoreMementoLike & { update(key: string, value: unknown): Promise<void> } {
  const map = new Map<string, unknown>();
  return {
    get<T>(key: string, defaultValue?: T): T | undefined {
      return map.has(key) ? (map.get(key) as T) : defaultValue;
    },
    async update(key: string, value: unknown): Promise<void> {
      if (value === undefined) {
        map.delete(key);
      } else {
        map.set(key, value);
      }
    }
  };
}

function createMockExtensionContext(): Required<StoreContextLike> & {
  workspaceState: ReturnType<typeof createMockMemento>;
  globalState: ReturnType<typeof createMockMemento>;
} {
  return {
    workspaceState: createMockMemento(),
    globalState: createMockMemento()
  };
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const storeMod = require('../../src/store') as typeof import('../../src/store');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const aiScannerMod = require('../../src/aiConfigScanner') as typeof import('../../src/aiConfigScanner');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const aiAdvisorMod = require('../../src/aiCommandAdvisor') as typeof import('../../src/aiCommandAdvisor');

const tempDirs: string[] = [];

function makeTempDir(prefix = 'acp-store-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('store.ts 纯状态逻辑与持久化测试', () => {
  it('resolveGroupKind 与 getGroupDisplayIcon 能正确识别二态分组和历史兜底（兼容旧 clean 迁移）', () => {
    assert.equal(storeMod.resolveGroupKind({ kind: 'topic', title: '任意主题' }), 'topic');
    assert.equal(storeMod.resolveGroupKind({ kind: 'clean' as unknown as import('../../src/store').GroupKind, isNew: false }), 'dialog');
    assert.equal(storeMod.resolveGroupKind({ kind: 'dialog', isNew: true }), 'dialog');

    // 兼容历史未带 kind 字段的待办池/待办主题
    assert.equal(storeMod.resolveGroupKind({ title: '待办池', sessionId: '', isNew: false }), 'topic');
    assert.equal(storeMod.resolveGroupKind({ title: '待办主题 2', sessionId: '', isNew: false }), 'topic');
    assert.equal(storeMod.resolveGroupKind({ isNew: true }), 'dialog');
    assert.equal(storeMod.resolveGroupKind({ isNew: false }), 'dialog');

    assert.equal(storeMod.getGroupDisplayIcon({ kind: 'topic', title: '待办池' }), '📥');
    assert.equal(storeMod.getGroupDisplayIcon({ kind: 'topic', title: '架构讨论' }), '🗂');
    assert.equal(storeMod.getGroupDisplayIcon({ kind: 'clean' as unknown as import('../../src/store').GroupKind }), '💬');
    assert.equal(storeMod.getGroupDisplayIcon({ kind: 'dialog' }), '💬');
  });

  it('reconcileState 保持严格幂等，且能打断环引用与修复非法状态', () => {
    const n1 = storeMod.createNode({
      id: 'n1',
      title: '节点 1',
      status: 'retry' as unknown as 'reviewing',
      parentId: 'n2',
      dependsOnId: 'n2'
    });
    const n2 = storeMod.createNode({
      id: 'n2',
      title: '节点 2',
      status: 'paused' as unknown as 'draft',
      parentId: 'n1',
      dependsOnId: 'n1',
      waitingStartedAt: 123456
    });
    const task = storeMod.createEmptyTask('环测试任务', 'dialog');
    task.nodes = [n1, n2];
    const state = {
      version: 2 as const,
      activeTaskId: task.id,
      tasks: [task]
    };

    const firstRun = storeMod.reconcileState(state);
    assert.equal(firstRun, true);
    assert.equal(n1.status, 'reviewing');
    assert.equal(n2.status, 'draft');
    assert.equal(n2.waitingStartedAt, undefined);
    // 环已被打断
    assert.ok(!n1.parentId || !n2.parentId);
    assert.ok(!n1.dependsOnId || !n2.dependsOnId);

    // 关键不变式：第二次调用必须返回 false（不会触发重复广播与落盘循环）
    const secondRun = storeMod.reconcileState(state);
    assert.equal(secondRun, false);
  });

  it('moveNodesToTask 会连带子树迁移、保留内部父子关系并剥离跨任务悬空引用', () => {
    const srcTask = storeMod.createEmptyTask('源任务', 'dialog');
    const dstTask = storeMod.createEmptyTask('目标任务', 'topic');
    const srcDlgId = srcTask.dialogs![0].id;
    const stayNode = storeMod.createNode({ id: 'stay', title: '保留项', dialogId: srcDlgId });
    const parentNode = storeMod.createNode({ id: 'p1', title: '待移动父节点', dialogId: srcDlgId });
    const childNode = storeMod.createNode({
      id: 'c1',
      title: '待移动子节点',
      parentId: 'p1',
      dependsOnId: 'stay',
      dialogId: srcDlgId
    });
    srcTask.nodes = [stayNode, parentNode, childNode];
    dstTask.nodes = [];

    const res = storeMod.moveNodesToTask(srcTask, dstTask, ['p1', 'c1']);
    assert.equal(res.movedCount, 2);
    assert.equal(srcTask.nodes.map((n) => n.id).join(','), 'stay');
    assert.equal(dstTask.nodes.map((n) => n.id).join(','), 'p1,c1');
    // 内部父子保留，外部依赖清空
    assert.equal(childNode.parentId, 'p1');
    assert.equal(childNode.dependsOnId, '');
    // 移入待办池后 sessionId 被清空
    assert.equal(parentNode.sessionId, '');
    assert.equal(childNode.sessionId, '');
  });

  it('moveGroupToTask 会完整迁移分组与所属节点：Session 去标题并保留分段，待办主题去重名', () => {
    const srcTask = storeMod.createEmptyTask('源任务', 'dialog');
    const dstTask = storeMod.createEmptyTask('目标任务', 'dialog');
    const extraDlg = {
      id: 'dlg_move',
      title: '不应保留的旧Session标题',
      sessionId: 'sess-move-123',
      isNew: true,
      kind: 'clean' as unknown as import('../../src/store').GroupKind,
      sections: [{ id: 'sec_1', title: '基础地基' }]
    };
    srcTask.dialogs!.push(extraDlg);
    const movedNode = storeMod.createNode({
      id: 'mn1',
      title: '跟随分组迁出',
      dialogId: 'dlg_move',
      sectionId: 'sec_1',
      sessionId: 'sess-move-123',
      dialogMode: 'new'
    });
    srcTask.nodes.push(movedNode);

    const { movedCount, movedGroup } = storeMod.moveGroupToTask(srcTask, dstTask, 'dlg_move');
    assert.equal(movedCount, 1);
    assert.ok(movedGroup);
    assert.equal(movedGroup.title, '不应保留的旧Session标题', 'Session 分组若显式命名则迁移后保留 title');
    assert.equal(movedGroup.sections?.[0]?.title, '基础地基');
    assert.equal(movedNode.sectionId, 'sec_1');
    assert.equal(srcTask.dialogs!.some((d) => d.id === 'dlg_move'), false);
    assert.equal(dstTask.dialogs!.some((d) => d.id === 'dlg_move'), true);
    assert.equal(dstTask.nodes.some((n) => n.id === 'mn1'), true);

    // 验证 topic 待办分组同名时仍做去重命名
    dstTask.dialogs!.push({ id: 'dst_topic', title: '架构讨论', sessionId: '', kind: 'topic' });
    srcTask.dialogs!.push({ id: 'src_topic', title: '架构讨论', sessionId: '', kind: 'topic' });
    srcTask.nodes.push(
      storeMod.createNode({ id: 'mt1', title: '待办点子', dialogId: 'src_topic', sessionId: '' })
    );
    const topicRes = storeMod.moveGroupToTask(srcTask, dstTask, 'src_topic');
    assert.equal(topicRes.movedCount, 1);
    assert.ok(topicRes.movedGroup?.title && topicRes.movedGroup.title !== '架构讨论');
  });

  it('PlannerStore 读取磁盘旧版状态时保留 archived 与双段字段，且不破坏损坏文件', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'planner-state.json');

    // 1. 写入含 archived: true、waitingNotes、isSentLocked 的数据
    const legacyRaw = {
      version: 2,
      activeTaskId: 't_1',
      tasks: [
        {
          id: 't_1',
          title: '测试归档保留',
          dialogs: [
            { id: 'd_topic', title: '待办池', sessionId: 'should-be-cleared', kind: 'topic' },
            { id: 'd_arch', title: '已完结旧对话', sessionId: 'sid-old', kind: 'dialog', archived: true },
            { id: 'd_act', title: '当前主对话', sessionId: 'sid-active', kind: 'dialog' }
          ],
          nodes: [
            {
              id: 'n_arch',
              title: '旧步骤',
              dialogId: 'd_arch',
              status: 'done',
              promptText: '已发指令原文',
              isSentLocked: true,
              waitingNotes: '等待期补充笔记'
            }
          ]
        }
      ]
    };
    fs.writeFileSync(filePath, JSON.stringify(legacyRaw), 'utf8');

    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, filePath);
    try {
      const loaded = store.getState();
      const task = loaded.tasks[0];
      const archivedDlg = task.dialogs!.find((d) => d.id === 'd_arch');
      const topicDlg = task.dialogs!.find((d) => d.id === 'd_topic');
      assert.ok(archivedDlg, '应保留已归档分组');
      assert.equal(archivedDlg.archived, true);
      assert.equal(topicDlg?.sessionId, '', '待办主题绝不能保留脏 sessionId');
      assert.equal(task.rootSessionId, 'sid-active', '主绑定应优先选择未归档的常规对话');
      assert.equal(task.nodes[0].isSentLocked, true);
      assert.equal(task.nodes[0].waitingNotes, '等待期补充笔记');
    } finally {
      store.dispose();
    }

    // 2. 损坏文件保护：JSON 损坏时返回 starter，但绝不覆盖原文件
    const corruptFile = path.join(dir, 'corrupt.json');
    fs.writeFileSync(corruptFile, '{ broken json !!!', 'utf8');
    const corruptStore = new storeMod.PlannerStore(ctx, corruptFile);
    try {
      const fallback = corruptStore.getState();
      assert.ok(fallback.tasks.length >= 1);
      assert.equal(fs.readFileSync(corruptFile, 'utf8'), '{ broken json !!!');
    } finally {
      corruptStore.dispose();
    }
  });

  it('PlannerStore 支持 setState 落盘触发事件、动态切换 storagePath 与 Memento 迁移', async () => {
    const dir = makeTempDir();
    const initialPath = path.join(dir, 'a', 'planner-state.json');
    const switchedPath = path.join(dir, 'b', 'planner-state.json');

    const ctx = createMockExtensionContext();
    await ctx.globalState.update('aiCollabPlanner.state.v2', {
      version: 2,
      activeTaskId: 't_mem',
      tasks: [
        {
          id: 't_mem',
          title: '来自 Memento 的旧规划',
          dialogs: [{ id: 'd_mem', title: '待办池', sessionId: '', kind: 'topic' }],
          nodes: [{ id: 'n_mem', title: '从 Memento 迁出', dialogId: 'd_mem', status: 'draft' }]
        }
      ]
    });

    const store = new storeMod.PlannerStore(ctx, initialPath);
    const changes: string[] = [];
    const sub = store.onDidChange((st) => changes.push(st.activeTaskId));

    try {
      const migrated = store.getState();
      assert.equal(migrated.activeTaskId, 't_mem');
      assert.equal(fs.existsSync(initialPath), true);

      // 切换配置路径应自动把非示例数据搬迁到新路径
      store.setStorageFilePath(switchedPath);
      assert.equal(fs.existsSync(switchedPath), true);
      assert.ok(changes.includes('t_mem'));

      const md = storeMod.taskToMarkdown(migrated.tasks[0]);
      assert.match(md, /来自 Memento 的旧规划/);
      assert.match(md, /`草稿`/);
      assert.doesNotMatch(md, /⚠️ 待填 ID/);
    } finally {
      sub.dispose();
      store.dispose();
    }
  });

  it('PlannerStore 禁止将路径字符串误传为首个参数，并在覆写前自动生成 .bak 与 backups 快照', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'nested', 'planner-state.json');
    const ctx = createMockExtensionContext();

    assert.throws(
      () => new storeMod.PlannerStore(filePath as unknown as StoreContextLike),
      /expects \(context, overrideFilePath\)/
    );

    const store = new storeMod.PlannerStore(ctx, filePath);
    try {
      const t1 = storeMod.createEmptyTask('真实工作区');
      t1.nodes = Array.from({ length: 6 }, (_, i) => storeMod.createNode({
        id: `n_${i}`,
        title: `条目 ${i}`,
        promptText: `内容 ${i}`,
        growthKind: 'main',
        status: 'draft',
        dialogId: t1.dialogs![0].id,
        dialogMode: 'inherit'
      }));
      await store.setState({ version: 2, activeTaskId: t1.id, tasks: [t1] });

      const t2 = storeMod.createEmptyTask('缩水测试');
      t2.nodes = [storeMod.createNode({
        id: 'n_only',
        title: '单条',
        promptText: '单条内容',
        growthKind: 'main',
        status: 'draft',
        dialogId: t2.dialogs![0].id,
        dialogMode: 'inherit'
      })];
      await store.setState({ version: 2, activeTaskId: t2.id, tasks: [t2] });

      assert.equal(fs.existsSync(`${filePath}.bak`), true, '应保留上一版非空状态 .bak');
      const bak = JSON.parse(fs.readFileSync(`${filePath}.bak`, 'utf8'));
      assert.equal(bak.tasks[0].title, '真实工作区');

      const backupDir = path.join(path.dirname(filePath), 'backups');
      const entries = fs.readdirSync(backupDir);
      assert.ok(entries.some((f) => /^planner-state-\d{8}-\d{2}\.json$/.test(f)), '应生成按小时快照');
      assert.ok(entries.some((f) => /^planner-state-pre-shrink-\d+\.json$/.test(f)), '条目骤减时应生成 pre-shrink 快照');
    } finally {
      store.dispose();
    }
  });

  it('exportBackupBundle 与 importBackupText (replace/merge) 可 100% 完整还原字段及内嵌附件', async () => {
    const dirA = makeTempDir('acp-bak-a-');
    const dirB = makeTempDir('acp-bak-b-');
    const attSrcDir = path.join(dirA, 'attachments');
    const attRestoreDir = path.join(dirB, 'restored-attachments');
    fs.mkdirSync(attSrcDir, { recursive: true });

    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5]);
    const imgPath = path.join(attSrcDir, 'shot-spec.png');
    fs.writeFileSync(imgPath, pngBytes);

    const fileA = path.join(dirA, 'planner-state.json');
    const fileB = path.join(dirB, 'planner-state.json');
    const ctx = createMockExtensionContext();
    const storeA = new storeMod.PlannerStore(ctx, fileA);
    const storeB = new storeMod.PlannerStore(ctx, fileB);

    try {
      const fullState: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: 't_2',
        tasks: [
          {
            id: 't_1',
            title: '主题一：日常运维',
            rootSessionId: '',
            firstPrompt: '',
            updatedAt: 1700000000000,
            dialogs: [
              {
                id: 'd_1_arch',
                title: '已完结对话',
                sessionId: 'sess-arch-1',
                aiTool: 'Claude Code',
                kind: 'dialog',
                archived: true,
                contextSummary: '上下文总结 A',
                realNeed: '真实需求 A',
                assetValue: '资产沉淀 A'
              },
              {
                id: 'd_1_pool',
                title: '待办需求池',
                sessionId: '',
                kind: 'topic',
                archived: false
              }
            ],
            nodes: [
              storeMod.createNode({
                id: 'n_1',
                title: '主条目 1',
                promptText: '完整需求提示词\n多行内容',
                isSentLocked: true,
                sentCardCollapsed: true,
                waitingNotes: '等待期补充说明',
                extraNotes: '额外备注信息',
                dialogId: 'd_1_arch',
                dialogMode: 'inherit',
                sessionId: 'sess-arch-1',
                dependsOnId: '',
                aiTool: 'Claude Code',
                customMeta: [{ key: '优先级', value: 'P0' }],
                attachments: [
                  {
                    id: 'att_1',
                    name: 'shot-spec.png',
                    path: imgPath,
                    kind: 'image',
                    scope: 'waiting',
                    createdAt: 1700000100000
                  }
                ],
                criteria: [{ id: 'c_1', text: '全部通过', done: true }],
                status: 'waiting'
              }),
              storeMod.createNode({
                id: 'n_2',
                title: '子follow-up',
                promptText: '子步骤内容',
                parentId: 'n_1',
                dependsOnId: 'n_1',
                dialogId: 'd_1_arch',
                dialogMode: 'inherit',
                status: 'draft'
              })
            ],
            unexpectedItems: [
              {
                id: 'u_1',
                content: '突发事项',
                sourceNodeId: 'n_1',
                impact: 'later',
                requiresMainRerun: false,
                resolved: false,
                linkedNodeId: '',
                createdAt: 1700000200000
              }
            ]
          },
          {
            id: 't_2',
            title: '主题二：架构重构',
            rootSessionId: '',
            firstPrompt: '',
            updatedAt: 1700000300000,
            dialogs: [
              {
                id: 'd_2_main',
                title: '架构对话',
                sessionId: 'sess-arch-2',
                aiTool: 'Codex',
                kind: 'dialog',
                archived: false,
                contextSummary: '设计核心接口'
              }
            ],
            nodes: [
              storeMod.createNode({
                id: 'n_3',
                title: '新主题首条',
                promptText: '设计文档',
                dialogId: 'd_2_main',
                dialogMode: 'inherit',
                sessionId: 'sess-arch-2',
                status: 'draft'
              })
            ],
            unexpectedItems: []
          }
        ]
      };

      await storeA.setState(fullState);
      const bundle = storeA.exportBackupBundle();
      assert.equal(bundle.bundleFormat, 'ai-collab-planner-backup');
      assert.equal(Object.keys(bundle.embeddedAttachments).length, 1);
      assert.equal(bundle.summary.taskCount, 2);
      assert.equal(bundle.summary.dialogCount, 3);
      assert.equal(bundle.summary.archivedDialogCount, 1);
      assert.equal(bundle.summary.nodeCount, 3);
      assert.equal(bundle.summary.attachmentCount, 1);

      // 删除原图片目录，模拟跨设备或本地附件目录丢失
      fs.rmSync(attSrcDir, { recursive: true, force: true });
      assert.equal(fs.existsSync(imgPath), false);

      // 在 storeB 中先写入一段会被覆盖的当前状态，验证 replace 会先保留 pre-restore 快照
      const curTask = storeMod.createEmptyTask('将被替换的现有任务');
      curTask.nodes = [storeMod.createNode({ id: 'n_cur', title: '当前保留项', dialogId: curTask.dialogs![0].id, status: 'draft' })];
      await storeB.setState({ version: 2, activeTaskId: curTask.id, tasks: [curTask] });

      const bundleJson = JSON.stringify(bundle);
      const replaceRes = await storeB.importBackupText(bundleJson, 'replace', attRestoreDir);
      assert.equal(replaceRes.mode, 'replace');
      assert.equal(replaceRes.restoredAttachments, 1);
      assert.ok(replaceRes.preRestoreBackupPath && fs.existsSync(replaceRes.preRestoreBackupPath));

      const restored = storeB.getState();
      assert.equal(restored.activeTaskId, 't_2');
      assert.equal(restored.tasks.length, 2);
      assert.equal(restored.tasks[0].title, '主题一：日常运维');
      assert.equal(restored.tasks[1].title, '主题二：架构重构');
      assert.equal(restored.tasks[0].dialogs?.[0].archived, true);
      assert.equal(restored.tasks[0].dialogs?.[0].aiTool, 'Claude Code');
      assert.equal(restored.tasks[0].dialogs?.[0].contextSummary, '上下文总结 A');
      assert.equal(restored.tasks[0].dialogs?.[0].realNeed, '真实需求 A');
      assert.equal(restored.tasks[0].dialogs?.[0].assetValue, '资产沉淀 A');
      assert.equal(restored.tasks[0].unexpectedItems?.[0].content, '突发事项');

      const restoredN1 = restored.tasks[0].nodes.find((n) => n.id === 'n_1');
      assert.ok(restoredN1);
      assert.equal(restoredN1.isSentLocked, true);
      assert.equal(restoredN1.sentCardCollapsed, true);
      assert.equal(restoredN1.waitingNotes, '等待期补充说明');
      assert.equal(restoredN1.extraNotes, '额外备注信息');
      assert.deepEqual(restoredN1.customMeta, [{ key: '优先级', value: 'P0' }]);
      assert.equal(restoredN1.criteria?.[0].done, true);
      const restoredAttPath = restoredN1.attachments?.[0].path || '';
      assert.ok(restoredAttPath.startsWith(attRestoreDir));
      assert.deepEqual(fs.readFileSync(restoredAttPath), pngBytes);

      const restoredN2 = restored.tasks[0].nodes.find((n) => n.id === 'n_2');
      assert.equal(restoredN2?.parentId, 'n_1');
      assert.equal(restoredN2?.dependsOnId, 'n_1');

      // 再测试 merge 模式：删掉 t_2 后用 bundle merge，应该补回 t_2 且保留 n_added
      const modded = storeMod.applyImportedState(restored, restored, 'replace');
      modded.tasks = modded.tasks.filter((t) => t.id !== 't_2');
      modded.tasks[0].nodes.push(
        storeMod.createNode({
          id: 'n_added',
          title: '合并期间新增条目',
          dialogId: 'd_1_pool',
          status: 'draft'
        })
      );
      modded.activeTaskId = 't_1';
      await storeB.setState(modded);

      const mergeRes = await storeB.importBackupText(bundleJson, 'merge', attRestoreDir);
      assert.equal(mergeRes.mode, 'merge');
      const afterMerge = storeB.getState();
      assert.equal(afterMerge.tasks.length, 2);
      assert.ok(afterMerge.tasks.some((t) => t.id === 't_2'));
      assert.ok(afterMerge.tasks[0].nodes.some((n) => n.id === 'n_added'));
      assert.equal(afterMerge.activeTaskId, 't_1');
    } finally {
      storeA.dispose();
      storeB.dispose();
    }
  });

  it('启动加载时生成小时快照，且外部篡改/缩水/写坏文件时自动触发紧急备份与事件通知', async () => {
    const dir = makeTempDir('acp-ext-watch-');
    const storageFile = path.join(dir, 'planner-state.json');

    const richTask = storeMod.createEmptyTask('重要项目数据');
    richTask.nodes = Array.from({ length: 4 }, (_, i) =>
      storeMod.createNode({
        id: `n_rich_${i}`,
        title: `需求 ${i}`,
        dialogId: richTask.dialogs![0].id,
        status: 'draft'
      })
    );
    fs.writeFileSync(
      storageFile,
      JSON.stringify({ version: 2, activeTaskId: richTask.id, tasks: [richTask] }, null, 2),
      'utf8'
    );

    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storageFile);
    const events: import('../../src/store').ExternalOverwriteEvent[] = [];
    const sub = store.onDidDetectExternalOverwrite((e) => events.push(e));

    try {
      store.getState();
      const backupsDir = path.join(dir, 'backups');
      assert.ok(
        fs.readdirSync(backupsDir).some((n) => /^planner-state-\d{8}-\d{2}\.json$/.test(n)),
        '非空状态首次启动读取即应补写当年当月当日当小时快照'
      );

      // 模拟外部进程意外写坏 JSON
      fs.writeFileSync(storageFile, '{ invalid json', 'utf8');
      store.inspectExternalFileChange();
      assert.equal(events.length, 1);
      assert.equal(events[0].reason, 'corrupt');
      assert.ok(events[0].backupPath && fs.existsSync(events[0].backupPath));

      const available = store.listAvailableBackups();
      assert.ok(available.some((b) => b.sourceKind === 'pre-external'));
      assert.ok(available.some((b) => b.sourceKind === 'hourly'));

      // 模拟外部脚本直接覆盖回示例 starter（tasks 数组形式）
      fs.writeFileSync(
        storageFile,
        JSON.stringify({
          version: 2,
          activeTaskId: 'starter',
          tasks: [{ id: 'starter', title: '示例：重构鉴权中间件（示例）', nodes: [] }]
        }),
        'utf8'
      );
      store.inspectExternalFileChange();
      assert.equal(events.length, 2);
      assert.equal(events[1].reason, 'starter');
    } finally {
      sub.dispose();
      store.dispose();
    }
  });

  it('PlanDialog.logFilePath 支持引号清理、严格幂等、Markdown 导出及备份包无损往返', async () => {
    const dir = makeTempDir('acp-logpath-');
    const storageFile = path.join(dir, 'planner-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storageFile);

    try {
      const task = storeMod.createEmptyTask('本地对话文件基准测试');
      task.dialogs![0].aiTool = 'Claude Code';
      task.dialogs![0].sessionId = 'sess-log-1';
      task.dialogs![0].logFilePath = ' "/Users/demo/.claude/projects/chat-01.jsonl" ';

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };
      assert.equal(storeMod.reconcileState(state), true, '带引号/空白的 logFilePath 首次归一化应标记变更');
      assert.equal(task.dialogs![0].logFilePath, '/Users/demo/.claude/projects/chat-01.jsonl');
      assert.equal(storeMod.reconcileState(state), false, '归一化后第二次 reconcile 必须严格幂等');

      await store.setState(state);
      const md = storeMod.taskToMarkdown(store.getState().tasks[0]);
      assert.match(md, /本地对话文件（真实上下文基准）/);
      assert.match(md, /\/Users\/demo\/\.claude\/projects\/chat-01\.jsonl/);

      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      assert.equal(
        reparsed.state.tasks[0].dialogs?.[0].logFilePath,
        '/Users/demo/.claude/projects/chat-01.jsonl'
      );
    } finally {
      store.dispose();
    }
  });

  it('多窗口各自独立保持 activeTaskId，共享 tasks 同步不互相抢切当前任务', async () => {
    const dir = makeTempDir('acp-multi-win-');
    const storageFile = path.join(dir, 'planner-state.json');

    const t1 = storeMod.createEmptyTask('窗口A专注任务');
    t1.nodes[0].id = 'n_win_1';
    t1.nodes[0].title = '任务1步骤';
    const t2 = storeMod.createEmptyTask('窗口B专注任务');
    t2.nodes[0].id = 'n_win_2';
    t2.nodes[0].title = '任务2步骤';

    fs.writeFileSync(
      storageFile,
      JSON.stringify({ version: 2, activeTaskId: t1.id, tasks: [t1, t2] }, null, 2),
      'utf8'
    );

    const ctxA = createMockExtensionContext();
    const ctxB = createMockExtensionContext();
    const storeA = new storeMod.PlannerStore(ctxA, storageFile);
    const storeB = new storeMod.PlannerStore(ctxB, storageFile);
    const bChangedActiveIds: string[] = [];
    const subB = storeB.onDidChange((st) => bChangedActiveIds.push(st.activeTaskId));

    try {
      assert.equal(storeA.getState().activeTaskId, t1.id);
      assert.equal(storeB.getState().activeTaskId, t1.id);

      // 1. 窗口 A 切换到任务2：窗口 A 切换成功，共享磁盘 activeTaskId 与窗口 B 均不受干扰
      const afterSwitchA = storeA.setWindowActiveTask(t2.id);
      assert.equal(afterSwitchA.activeTaskId, t2.id);
      assert.equal(storeA.getState().activeTaskId, t2.id);
      assert.equal(storeB.getState().activeTaskId, t1.id);

      // 2. 窗口 A 修改任务2 并写盘（磁盘 activeTaskId 为 t2.id）：窗口 B 同步最新内容但仍保持在 t1.id
      const editedT2 = JSON.parse(JSON.stringify(t2)) as import('../../src/store').PlannerTask;
      editedT2.nodes[0].promptText = '窗口A更新的内容';
      await storeA.setState({ version: 2, activeTaskId: t2.id, tasks: [t1, editedT2] });

      storeB.inspectExternalFileChange();
      assert.deepEqual(bChangedActiveIds, [t1.id]);
      const stateB = storeB.getState();
      assert.equal(stateB.activeTaskId, t1.id, '窗口 B 绝不能被窗口 A 抢切任务');
      assert.equal(
        stateB.tasks.find((t) => t.id === t2.id)?.nodes[0].promptText,
        '窗口A更新的内容',
        '窗口 B 应同步到窗口 A 对任务内容的修改'
      );

      // 3. 窗口 B 重载后仍应恢复自己的 t1.id，而非读取磁盘上窗口 A 的 t2.id
      const storeBReloaded = new storeMod.PlannerStore(ctxB, storageFile);
      try {
        assert.equal(storeBReloaded.getState().activeTaskId, t1.id);
      } finally {
        storeBReloaded.dispose();
      }

      // 4. 若窗口 A 确实删除了 t1，窗口 B 应安全回落到剩余任务 t2.id
      await storeA.setState({ version: 2, activeTaskId: t2.id, tasks: [editedT2] });
      storeB.inspectExternalFileChange();
      assert.equal(storeB.getState().activeTaskId, t2.id);
    } finally {
      subB.dispose();
      storeA.dispose();
      storeB.dispose();
    }
  });

  it('需求标签（类型/高收益/怎么实现/上下文偏好/worktree/自由标签）归一化、旧版迁移、幂等性、Markdown 导出及备份往返', async () => {
    const dir = makeTempDir('acp-tags-');
    const storageFile = path.join(dir, 'planner-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storageFile);

    try {
      const task = storeMod.createEmptyTask('标签持久化测试');
      const node = task.nodes[0];
      (node as unknown as Record<string, unknown>).perspectiveTag = 'tech';
      node.highYield = true;
      node.howToImplement = true;
      node.contextPreference = 'with_context';
      node.useWorktree = true;
      node.tags = [' #架构 ', 'UI', '架构', '  '];

      const legacyNode = storeMod.createNode({
        id: 'n_legacy_tag',
        title: '旧版标签迁移',
        dialogId: task.dialogs![0].id,
        status: 'draft'
      });
      (legacyNode as unknown as Record<string, unknown>).readinessTag = 'how_to_implement';
      task.nodes.push(legacyNode);

      const badNode = storeMod.createNode({
        id: 'n_bad_tag',
        title: '非法标签清理',
        dialogId: task.dialogs![0].id,
        status: 'draft'
      });
      (badNode as unknown as Record<string, unknown>).readinessTag = 'actionable';
      (badNode as unknown as Record<string, unknown>).perspectiveTag = 'other';
      (badNode as unknown as Record<string, unknown>).contextPreference = 'bad_ctx';
      badNode.highYield = false;
      badNode.howToImplement = false;
      badNode.useWorktree = false;
      badNode.tags = ['  ', '#'];
      task.nodes.push(badNode);

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };

      assert.equal(storeMod.reconcileState(state), true, '带脏标签与旧版标签时首次 reconcile 应规范化');
      assert.ok(Array.isArray(state.tagSchema) && state.tagSchema.length === 3, '应自动补全默认键/值标签体系');
      assert.deepEqual(node.tagValues, {
        nature_other: ['high_yield', 'how_to_implement'],
        context_pref: ['with_context'],
        followup_other: ['use_worktree']
      });
      assert.deepEqual(node.tags, ['架构', 'UI']);
      assert.deepEqual(legacyNode.tagValues, { nature_other: ['how_to_implement'] }, '旧版 readinessTag=how_to_implement 应迁移为 tagValues');
      assert.equal((legacyNode as unknown as Record<string, unknown>).readinessTag, undefined);
      assert.equal((badNode as unknown as Record<string, unknown>).readinessTag, undefined);
      assert.equal((node as unknown as Record<string, unknown>).perspectiveTag, undefined);
      assert.equal((badNode as unknown as Record<string, unknown>).perspectiveTag, undefined);
      assert.equal(badNode.highYield, undefined);
      assert.equal(badNode.howToImplement, undefined);
      assert.equal(badNode.contextPreference, undefined);
      assert.equal(badNode.useWorktree, undefined);
      assert.equal(badNode.tagValues, undefined);
      assert.equal(badNode.tags, undefined);
      assert.equal(storeMod.reconcileState(state), false, '规范化后第二次 reconcile 必须严格幂等');

      await store.setState(state);
      const savedState = store.getState();
      const md = storeMod.taskToMarkdown(savedState.tasks[0], savedState.tagSchema);
      // 旧标签体系数据仍兼容保留与归一化，但剪报导出不再输出旧标签块
      assert.doesNotMatch(md, /🛠 技术/);
      assert.doesNotMatch(md, /💎 高收益/);
      assert.doesNotMatch(md, /💭 怎么实现/);
      assert.doesNotMatch(md, /💬 有上下文/);
      assert.doesNotMatch(md, /🌿 开worktree处理/);
      assert.doesNotMatch(md, /#架构/);
      assert.doesNotMatch(md, /#UI/);
      assert.match(md, /标签持久化测试/);

      // 自定义键/值标签体系持久化与裁剪
      savedState.tagSchema = [
        ...(savedState.tagSchema || []),
        {
          id: 'priority_key',
          category: 'followup',
          label: '优先级',
          mode: 'single',
          options: [{ id: 'p0', label: '🔥 P0' }]
        }
      ];
      savedState.tasks[0].nodes[0].tagValues = {
        ...(savedState.tasks[0].nodes[0].tagValues || {}),
        priority_key: ['p0']
      };
      await store.setState(savedState);
      const customMd = storeMod.taskToMarkdown(store.getState().tasks[0], store.getState().tagSchema);
      assert.doesNotMatch(customMd, /优先级: 🔥 P0/);

      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restoredNode = reparsed.state.tasks[0].nodes[0];
      assert.equal((restoredNode as unknown as Record<string, unknown>).perspectiveTag, undefined);
      assert.deepEqual(restoredNode.tagValues, {
        nature_other: ['high_yield', 'how_to_implement'],
        context_pref: ['with_context'],
        followup_other: ['use_worktree'],
        priority_key: ['p0']
      });
      assert.ok(reparsed.state.tagSchema?.some((k) => k.id === 'priority_key' && k.label === '优先级'));
      assert.deepEqual(restoredNode.tags, ['架构', 'UI']);
    } finally {
      store.dispose();
    }
  });

  it('统一工作区无损清理遗留 taskKind/isTechPool/perspectiveTag 并严格幂等，且多窗口各自记忆活动任务', async () => {
    const dir = makeTempDir();
    const storagePath = path.join(dir, 'unified-workspace-migration.json');
    const ctx1 = createMockExtensionContext();
    const ctx2 = createMockExtensionContext();
    const store1 = new storeMod.PlannerStore(ctx1, storagePath);
    const store2 = new storeMod.PlannerStore(ctx2, storagePath);

    try {
      const projTask = storeMod.createEmptyTask('项目交付任务');
      const techTask = storeMod.createEmptyTask('技术研究任务');
      (techTask as unknown as Record<string, unknown>).taskKind = 'tech';
      (techTask.nodes[0] as unknown as Record<string, unknown>).perspectiveTag = 'tech';
      techTask.nodes[0].title = '保留的技术笔记';
      const techPoolTask = storeMod.createEmptyTask('技术待办', 'topic');
      (techPoolTask as unknown as Record<string, unknown>).taskKind = 'tech';
      (techPoolTask as unknown as Record<string, unknown>).isTechPool = true;
      const dirtyTask = storeMod.createEmptyTask('脏类型任务');
      (dirtyTask as unknown as Record<string, unknown>).taskKind = 'unknown_kind';

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: projTask.id,
        tasks: [projTask, techTask, techPoolTask, dirtyTask]
      };

      assert.equal(storeMod.reconcileState(state), true, '首次 reconcile 应无损剥离遗留 taskKind/isTechPool/perspectiveTag');
      assert.equal(state.tasks.length, 4, '不得丢弃原技术任务或技术待办池');
      assert.equal((projTask as unknown as Record<string, unknown>).taskKind, undefined);
      assert.equal((techTask as unknown as Record<string, unknown>).taskKind, undefined);
      assert.equal((techTask.nodes[0] as unknown as Record<string, unknown>).perspectiveTag, undefined);
      assert.equal(techTask.nodes[0].title, '保留的技术笔记');
      assert.equal((techPoolTask as unknown as Record<string, unknown>).taskKind, undefined);
      assert.equal((techPoolTask as unknown as Record<string, unknown>).isTechPool, undefined);
      assert.equal((dirtyTask as unknown as Record<string, unknown>).taskKind, undefined);
      assert.equal(storeMod.reconcileState(state), false, '第二次 reconcile 必须严格幂等');

      await store1.setState(state);
      assert.match(storeMod.taskToMarkdown(techTask), /^# 技术研究任务/);

      // 两窗口各自切换并独立记忆活动任务
      store1.setWindowActiveTask(techTask.id);
      store2.setWindowActiveTask(projTask.id);
      assert.equal(store1.getState().activeTaskId, techTask.id);
      assert.equal(store2.getState().activeTaskId, projTask.id);

      const store1Reloaded = new storeMod.PlannerStore(ctx1, storagePath);
      try {
        assert.equal(store1Reloaded.getState().activeTaskId, techTask.id);
      } finally {
        store1Reloaded.dispose();
      }
    } finally {
      store1.dispose();
      store2.dispose();
    }
  });

  it('Session 自动清理历史 title、待办主题保留 title，且遗留未标 kind 的待办池兼容迁移', () => {
    const legacyTask: import('../../src/store').PlannerTask = {
      id: 't_mig',
      title: '迁移验证任务',
      rootSessionId: '',
      firstPrompt: '',
      unexpectedItems: [],
      updatedAt: Date.now(),
      dialogs: [
        { id: 'd_old_dlg', title: '主对话框', sessionId: 'sess-abc1234', kind: 'dialog' },
        { id: 'd_old_clean', title: '   ', sessionId: '', isNew: true, kind: 'clean' as unknown as import('../../src/store').GroupKind },
        { id: 'd_legacy_pool', title: '待办池', sessionId: '', isNew: false },
        { id: 'd_legacy_topic', title: '待办主题 2', sessionId: '', isNew: false },
        { id: 'd_dirty_topic', title: '灵感主题', sessionId: 'dirty-sid', kind: 'topic' }
      ],
      nodes: [
        storeMod.createNode({ id: 'n_1', title: '一步', dialogId: 'd_old_dlg', sessionId: 'sess-abc1234' }),
        storeMod.createNode({ id: 'n_2', title: '待办条', dialogId: 'd_legacy_pool', sessionId: '' })
      ]
    };
    const state: import('../../src/store').PlannerState = {
      version: 2,
      activeTaskId: 't_mig',
      tasks: [legacyTask]
    };

    assert.equal(storeMod.reconcileState(state), true);
    const dialogs = legacyTask.dialogs!;
    const dlgMain = dialogs.find((d) => d.id === 'd_old_dlg')!;
    const dlgClean = dialogs.find((d) => d.id === 'd_old_clean')!;
    const dlgPool = dialogs.find((d) => d.id === 'd_legacy_pool')!;
    const dlgTopic2 = dialogs.find((d) => d.id === 'd_legacy_topic')!;
    const dlgDirtyTopic = dialogs.find((d) => d.id === 'd_dirty_topic')!;

    assert.equal(dlgMain.title, '主对话框', '显式命名的 Session 应保留 title');
    assert.equal(dlgClean.kind, 'dialog', '历史 clean 分组应自动归一化为 dialog');
    assert.equal(dlgClean.isNew, false, '归一化后不再保留 isNew=true');
    assert.equal(dlgClean.title, undefined, '未命名或空白 title 的 Session 不强制生成 title');
    assert.equal(dlgPool.kind, 'topic', '遗留未标 kind 的「待办池」必须先识别为 topic 再决定是否保留 title');
    assert.equal(dlgPool.title, '待办池');
    assert.equal(dlgPool.sessionId, '');
    assert.equal(dlgTopic2.kind, 'topic');
    assert.equal(dlgTopic2.title, '待办主题 2');
    assert.equal(dlgDirtyTopic.title, '灵感主题');
    assert.equal(dlgDirtyTopic.sessionId, '', '显式 topic 分组应清空多余 sessionId');

    assert.equal(storeMod.getDialogDisplayLabel(dlgMain), '主对话框');
    assert.equal(storeMod.getDialogDisplayLabel(dlgClean), '对话（未绑编号）');
    assert.equal(storeMod.getDialogDisplayLabel(dlgPool), '待办池');

    assert.equal(storeMod.reconcileState(state), false, '迁移完成后第二次 reconcile 必须严格幂等');
  });

  it('PlanDialog.sections 需求分段标准化、连续排序、跨任务清理、严格幂等、Markdown 与备份往返', async () => {
    const dir = makeTempDir('acp-sections-');
    const storagePath = path.join(dir, 'sections-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const task = storeMod.createEmptyTask('分段需求任务', 'dialog');
      const dlgId = task.dialogs![0].id;
      task.dialogs![0].sessionId = 'sess-sec-99';
      task.dialogs![0].sections = [
        { id: 'sec_1', title: '阶段一：地基', collapsed: false },
        { id: 'sec_2', title: '阶段二：扩展', collapsed: true },
        { id: 'sec_2', title: '重复ID应忽略' },
        { id: '   ', title: '   ' }
      ];
      // 故意交错节点顺序与脏 sectionId，验证稳定连续排布及子随父
      const nSec2 = storeMod.createNode({
        id: 'n_s2',
        title: '上层后续项',
        dialogId: dlgId,
        sectionId: 'sec_2',
        sessionId: 'sess-sec-99'
      });
      const nSec1 = storeMod.createNode({
        id: 'n_s1',
        title: '地基项',
        dialogId: dlgId,
        sectionId: 'sec_1',
        sessionId: 'sess-sec-99'
      });
      const nSec1Child = storeMod.createNode({
        id: 'n_s1_child',
        title: '地基子项',
        parentId: 'n_s1',
        dialogId: dlgId,
        sectionId: 'sec_2',
        sessionId: 'sess-sec-99'
      });
      const nInvalidSec = storeMod.createNode({
        id: 'n_bad',
        title: '野指针分段项',
        dialogId: dlgId,
        sectionId: 'non_existent',
        sessionId: 'sess-sec-99'
      });
      task.nodes = [nSec2, nSec1, nSec1Child, nInvalidSec];

      const dstTask = storeMod.createEmptyTask('另一个待办任务', 'topic');
      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task, dstTask]
      };

      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(task.dialogs![0].sections?.length, 2);
      assert.equal(task.dialogs![0].sections?.[0].collapsed, undefined, 'collapsed=false 应省略以维持归一化最小形态');
      assert.equal(task.dialogs![0].sections?.[1].collapsed, true);
      assert.equal(nSec1Child.sectionId, 'sec_1', '子节点 sectionId 必须强制继承根节点');
      assert.equal(nInvalidSec.sectionId, undefined, '无效或未分组的节点应保持在末尾顺延区（不强行归入首段）');

      // 根节点在分段内应保持按 section 顺序连续聚集（sec_1 -> sec_2 -> 末尾顺延区）
      const orderAfter = task.nodes.map((n) => n.id);
      assert.deepEqual(orderAfter, ['n_s1', 'n_s1_child', 'n_s2', 'n_bad']);
      assert.equal(storeMod.reconcileState(state), false, '规范化后第二次 reconcile 必须严格幂等');

      await store.setState(state);
      const md = storeMod.taskToMarkdown(store.getState().tasks[0]);
      assert.match(md, /对话 · `sess-sec-99`/);
      assert.doesNotMatch(md, /主对话框/);
      assert.match(md, /#### 📂 需求分段：阶段一：地基/);
      assert.match(md, /#### 📂 需求分段：阶段二：扩展/);
      assert.match(md, /#### ↳ 独立需求条（未分组）/);

      // 备份往返验证保留 sections 与 sectionId
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      assert.equal(reparsed.state.tasks[0].dialogs?.[0].sections?.length, 2);
      assert.equal(reparsed.state.tasks[0].nodes.find((n) => n.id === 'n_s2')?.sectionId, 'sec_2');
      assert.equal(storeMod.reconcileState(reparsed.state), false, '导入后状态必须保持幂等');

      // 跨任务迁出后应清理源 sectionId
      storeMod.moveNodesToTask(store.getState().tasks[0], store.getState().tasks[1], ['n_s2']);
      assert.equal(store.getState().tasks[1].nodes.find((n) => n.id === 'n_s2')?.sectionId, undefined);
    } finally {
      store.dispose();
    }
  });

  it('磁盘遗留的旧版技术任务、技术待办池与 originContext 在读盘加载时全量无损统一且状态标签完整', async () => {
    const dir = makeTempDir();
    const storagePath = path.join(dir, 'legacy-tech-unification.json');
    const ctx = createMockExtensionContext();

    const legacyRaw = {
      version: 2,
      activeTaskId: 't_proj',
      tasks: [
        {
          id: 't_proj',
          title: '核心交付项目',
          taskKind: 'project',
          rootSessionId: '',
          firstPrompt: '',
          dialogs: [{ id: 'd_1', sessionId: 'sess-proj-001', isNew: false, kind: 'dialog' }],
          nodes: [
            {
              id: 'n_sent_proj',
              title: '已发出的支付修复',
              growthKind: 'main',
              status: 'waiting',
              promptText: '',
              isSentLocked: true,
              waitingNotes: '',
              attachments: [],
              criteria: [],
              extraNotes: '',
              parentId: '',
              dialogId: 'd_1',
              dialogMode: 'inherit',
              sessionId: 'sess-proj-001',
              dependsOnId: '',
              collapsed: false,
              children: [],
              updatedAt: 1000
            }
          ]
        },
        {
          id: 't_pool',
          title: '技术待办',
          taskKind: 'tech',
          isTechPool: true,
          rootSessionId: '',
          firstPrompt: '',
          dialogs: [{ id: 'd_pool', title: '待办池', sessionId: '', isNew: false, kind: 'topic' }],
          nodes: [
            {
              id: 'n_draft_idea',
              title: '抽取通用重试框架',
              growthKind: 'main',
              status: 'reviewing',
              promptText: '整理通用重试逻辑',
              isSentLocked: false,
              waitingNotes: '',
              attachments: [],
              criteria: [],
              extraNotes: '',
              parentId: '',
              dialogId: 'd_pool',
              dialogMode: 'inherit',
              sessionId: '',
              dependsOnId: '',
              collapsed: false,
              children: [],
              perspectiveTag: 'tech',
              originContext: {
                taskId: 't_proj',
                taskTitle: '核心交付项目',
                capturedAt: 1000
              },
              updatedAt: 1000
            }
          ]
        }
      ]
    };
    fs.writeFileSync(storagePath, JSON.stringify(legacyRaw, null, 2), 'utf8');

    const store = new storeMod.PlannerStore(ctx, storagePath);
    try {
      const loaded = store.getState();
      assert.equal(loaded.tasks.length, 2, '原技术待办池任务必须无损保留');
      const poolTask = loaded.tasks.find((t) => t.id === 't_pool')!;
      assert.equal((poolTask as unknown as Record<string, unknown>).taskKind, undefined);
      assert.equal((poolTask as unknown as Record<string, unknown>).isTechPool, undefined);
      const poolNode = poolTask.nodes.find((n) => n.id === 'n_draft_idea')!;
      assert.equal((poolNode as unknown as Record<string, unknown>).perspectiveTag, undefined);
      assert.equal(poolNode.originContext?.taskId, 't_proj');
      assert.equal(poolNode.originContext?.taskTitle, '核心交付项目');
      assert.match(storeMod.taskToMarkdown(poolTask), /◷ 排队中/);
      assert.doesNotMatch(storeMod.taskToMarkdown(poolTask), /待审阅|引用需求/);
      poolNode.status = 'draft';
      assert.match(storeMod.taskToMarkdown(poolTask), /○ 待撰写/);
      assert.doesNotMatch(storeMod.taskToMarkdown(poolTask), /○ 待发/);

      assert.equal(storeMod.reconcileState(loaded), false, '加载后应已规范化且严格幂等');
    } finally {
      store.dispose();
    }
  });

  it('独立需求条与需求分组允许自由并列混排，解散下方分组不并入上一组且顺序位置不变', () => {
    const task = storeMod.createEmptyTask('混排与原位解散测试', 'dialog');
    const dlg = task.dialogs![0];
    dlg.sessionId = 'sess-mix-1';
    dlg.sections = [
      { id: 'sec_a', title: '需求组 A' },
      { id: 'sec_b', title: '需求组 B' }
    ];
    task.nodes = [
      storeMod.createNode({ id: 'n0', title: '顶部独立条', dialogId: dlg.id, sessionId: dlg.sessionId }),
      storeMod.createNode({ id: 'n1', title: '组A-1', dialogId: dlg.id, sectionId: 'sec_a', sessionId: dlg.sessionId }),
      storeMod.createNode({ id: 'n2', title: '组A-2', dialogId: dlg.id, sectionId: 'sec_a', sessionId: dlg.sessionId }),
      storeMod.createNode({ id: 'n3', title: '中间独立条', dialogId: dlg.id, sessionId: dlg.sessionId }),
      storeMod.createNode({ id: 'n4', title: '组B-1', dialogId: dlg.id, sectionId: 'sec_b', sessionId: dlg.sessionId }),
      storeMod.createNode({ id: 'n5', title: '底部独立条', dialogId: dlg.id, sessionId: dlg.sessionId })
    ];
    const state: import('../../src/store').PlannerState = {
      version: 2,
      activeTaskId: task.id,
      tasks: [task]
    };

    // 先完成初始字段归一化，之后混排布局再调 reconcile 应保持严格幂等与零变动
    storeMod.reconcileState(state);
    assert.equal(storeMod.reconcileState(state), false);
    assert.deepEqual(
      task.nodes.map((n) => n.id),
      ['n0', 'n1', 'n2', 'n3', 'n4', 'n5']
    );

    // 2. 解散下方需求组 B：只剥离 sec_b，n4 变为独立条且不并入组 A，位置与顺序丝毫不变
    dlg.sections = dlg.sections.filter((s) => s.id !== 'sec_b');
    for (const n of task.nodes) {
      if (n.sectionId === 'sec_b') delete n.sectionId;
    }
    assert.equal(storeMod.reconcileState(state), false);
    assert.deepEqual(
      task.nodes.map((n) => ({ id: n.id, sectionId: n.sectionId })),
      [
        { id: 'n0', sectionId: undefined },
        { id: 'n1', sectionId: 'sec_a' },
        { id: 'n2', sectionId: 'sec_a' },
        { id: 'n3', sectionId: undefined },
        { id: 'n4', sectionId: undefined },
        { id: 'n5', sectionId: undefined }
      ]
    );

    // 3. 当调换 sections 数组顺序（[sec_b, sec_a]）时，仅交换分组槽位，独立条仍在原间隙中
    dlg.sections = [
      { id: 'sec_b', title: '需求组 B' },
      { id: 'sec_a', title: '需求组 A' }
    ];
    task.nodes.find((n) => n.id === 'n4')!.sectionId = 'sec_b';
    assert.equal(storeMod.reconcileState(state), true);
    assert.deepEqual(
      task.nodes.map((n) => n.id),
      ['n0', 'n4', 'n3', 'n1', 'n2', 'n5']
    );
    assert.equal(storeMod.reconcileState(state), false);
  });

  it('IT-174: 旧版收益评分与投票字段自动清理、PlanDialog.lastActiveAt 标准化与严格幂等', async () => {
    const dir = makeTempDir('acp-it174-store-');
    const storagePath = path.join(dir, 'it174-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const task = storeMod.createEmptyTask('旧版评分清理与活跃时间测试', 'topic');
      const poolDlg = task.dialogs![0];
      (poolDlg as unknown as Record<string, unknown>).lastActiveAt = 1700000000000;
      const secDlgId = storeMod.uid('dlg');
      task.dialogs!.push({
        id: secDlgId,
        sessionId: 'sess-sec-1',
        isNew: false,
        kind: 'dialog',
        lastActiveAt: 1700000050000,
        sections: [
          { id: 'sec_a', title: '阶段 A' },
          { id: 'sec_b', title: '阶段 B' }
        ]
      });

      const regNode = storeMod.createNode({ id: 'reg_low', title: '常规节点', dialogId: poolDlg.id });
      task.nodes = [regNode];

      // 注入旧版 votes / dailyVoteRecord / benefitScore 验证自动清理
      (regNode as unknown as Record<string, unknown>).votes = 4;
      (regNode as unknown as Record<string, unknown>).benefitScore = 9;
      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };
      (state as unknown as Record<string, unknown>).dailyVoteRecord = { date: '2026-11-24', nodeId: 'reg_low' };

      assert.equal(storeMod.reconcileState(state), true);
      assert.equal((state as unknown as Record<string, unknown>).dailyVoteRecord, undefined);
      assert.equal((regNode as unknown as Record<string, unknown>).votes, undefined);
      assert.equal((regNode as unknown as Record<string, unknown>).benefitScore, undefined);
      assert.equal((poolDlg as unknown as Record<string, unknown>).lastActiveAt, undefined, 'topic dialog must strip lastActiveAt');
      assert.equal(task.dialogs!.find((d) => d.id === secDlgId)?.lastActiveAt, 1700000050000);
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 必须严格幂等');

      // Markdown 导出不含旧收益评分，且 lastActiveAt 支持备份往返
      const md = storeMod.taskToMarkdown(task);
      assert.doesNotMatch(md, /收益 \d/);
      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restored = storeMod.applyImportedState(state, reparsed.state, 'replace');
      const restoredTask = restored.tasks.find((t) => t.id === task.id);
      assert.equal(restoredTask?.dialogs?.find((d) => d.id === secDlgId)?.lastActiveAt, 1700000050000);
      assert.equal((restoredTask?.nodes.find((n) => n.id === 'reg_low') as unknown as Record<string, unknown>)?.benefitScore, undefined);
    } finally {
      store.dispose();
    }
  });

  it('PlannerTask.projectPath 与 description 标准化、严格幂等、Markdown 导出及备份往返', async () => {
    const dir = makeTempDir('acp-task-meta-');
    const storagePath = path.join(dir, 'task-meta-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const task = storeMod.createEmptyTask('关联项目任务', 'dialog');
      task.projectPath = '  "/Users/demo/repo-a"  ';
      task.description = '  核心结算服务重构\n注意幂等性  ';
      const emptyTask = storeMod.createEmptyTask('空白可选字段任务', 'dialog');
      emptyTask.projectPath = '   ';
      emptyTask.description = '   ';

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task, emptyTask]
      };
      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(task.projectPath, '/Users/demo/repo-a');
      assert.equal(task.description, '核心结算服务重构\n注意幂等性');
      assert.equal(emptyTask.projectPath, undefined);
      assert.equal(emptyTask.description, undefined);
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 必须严格幂等');

      const md = storeMod.taskToMarkdown(task);
      assert.match(md, /关联项目库.*\/Users\/demo\/repo-a/);
      assert.match(md, /任务说明/);
      assert.match(md, /核心结算服务重构/);

      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restored = storeMod.applyImportedState(state, reparsed.state, 'replace');
      const restoredTask = restored.tasks.find((t) => t.id === task.id);
      assert.equal(restoredTask?.projectPath, '/Users/demo/repo-a');
      assert.equal(restoredTask?.description, '核心结算服务重构\n注意幂等性');
    } finally {
      store.dispose();
    }
  });

  it('PlannerTask.archived 支持任务归档标准化、窗口默认跳过已归档与备份往返', async () => {
    const dir = makeTempDir('acp-task-archive-');
    const storagePath = path.join(dir, 'task-archive-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const tArch = storeMod.createEmptyTask('已完结项目', 'dialog');
      tArch.archived = true;
      const tAct = storeMod.createEmptyTask('进行中项目', 'dialog');
      const tLegacyArch = storeMod.createEmptyTask('旧技术探索', 'dialog');
      tLegacyArch.archived = true;
      tLegacyArch.nodes[0].status = 'reviewing';

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: tArch.id,
        tasks: [tArch, tAct, tLegacyArch]
      };
      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(tArch.archived, true);
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 必须严格幂等');

      // Markdown 导出应带已归档标记
      assert.match(storeMod.taskToMarkdown(tArch), /^# \[📦 已归档\] 已完结项目/);

      // 落盘后默认窗口活动任务应跳过已归档项目并选中 tAct
      await store.setState(state);
      const loaded = store.getState();
      assert.equal(loaded.activeTaskId, tAct.id);

      // 备份往返保留 archived 字段
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      assert.equal(reparsed.state.tasks.find((t) => t.id === tArch.id)?.archived, true);
      assert.equal(reparsed.state.tasks.find((t) => t.id === tAct.id)?.archived, undefined);
    } finally {
      store.dispose();
    }
  });

  it('PlannerTask.goalSummary、constraintsNotes 与 customMeta 支持标准化、幂等性、Markdown 导出及备份往返', async () => {
    const dir = makeTempDir('acp-task-detail-fields-');
    const storagePath = path.join(dir, 'task-detail-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const task = storeMod.createEmptyTask('主题详情扩展字段验证', 'topic');
      task.description = '  项目背景说明  ';
      task.goalSummary = '  完成独立任务详情页\n支持后续功能联动  ';
      task.constraintsNotes = '  不得破坏已有 JSON 兼容  ';
      task.customMeta = [
        { key: 'Git 分支', value: 'feat/task-detail' },
        { key: '   ', value: '  ' }
      ];

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };
      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(task.description, '项目背景说明');
      assert.equal(task.goalSummary, '完成独立任务详情页\n支持后续功能联动');
      assert.equal(task.constraintsNotes, '不得破坏已有 JSON 兼容');
      assert.equal(task.customMeta?.length, 2); // empty entry stays until client commit or migrateLegacyState cleans it
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 必须严格幂等');

      const md = storeMod.taskToMarkdown(task);
      assert.match(md, /核心目标与完成标准/);
      assert.match(md, /完成独立任务详情页/);
      assert.match(md, /关键约束与备忘/);
      assert.match(md, /不得破坏已有 JSON 兼容/);
      assert.match(md, /任务扩展信息.*Git 分支: feat\/task-detail/);

      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restoredTask = reparsed.state.tasks.find((t) => t.id === task.id);
      assert.equal(restoredTask?.goalSummary, '完成独立任务详情页\n支持后续功能联动');
      assert.equal(restoredTask?.constraintsNotes, '不得破坏已有 JSON 兼容');
      assert.deepEqual(restoredTask?.customMeta, [{ key: 'Git 分支', value: 'feat/task-detail' }]);
    } finally {
      store.dispose();
    }
  });

  it('PlannerTask.projectLinks 支持多目录与可选自定义标题、主路径同步、幂等性、Markdown 导出及备份往返', async () => {
    const dir = makeTempDir('acp-task-links-');
    const storagePath = path.join(dir, 'task-links-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const task = storeMod.createEmptyTask('多目录关联测试', 'topic');
      task.projectLinks = [
        { id: 'l1', title: '  源代码  ', path: '  "/tmp/repo-src"  ' },
        { id: 'l2', title: '   ', path: '/tmp/repo-specs' },
        { id: 'l3', title: '', path: '   ' }
      ];

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };
      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(task.projectLinks?.length, 2);
      assert.equal(task.projectLinks?.[0].title, '源代码');
      assert.equal(task.projectLinks?.[0].path, '/tmp/repo-src');
      assert.equal(task.projectLinks?.[1].title, undefined);
      assert.equal(task.projectLinks?.[1].path, '/tmp/repo-specs');
      assert.equal(task.projectPath, '/tmp/repo-src');
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 必须严格幂等');

      const md = storeMod.taskToMarkdown(task);
      assert.match(md, /源代码: `\/tmp\/repo-src`/);
      assert.match(md, /`\/tmp\/repo-specs`/);

      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restored = reparsed.state.tasks.find((t) => t.id === task.id);
      assert.equal(restored?.projectLinks?.length, 2);
      assert.equal(restored?.projectLinks?.[0].title, '源代码');
      assert.equal(restored?.projectLinks?.[1].path, '/tmp/repo-specs');
    } finally {
      store.dispose();
    }
  });

  it('IT-156: projectLinks 角色推导兼容 ai库 老备注、显式清空 AI 库与子主题继承', () => {
    // 老数据：备注含「ai库」的条目自动成为 AI 库，其余归相关库
    const legacyNamedLinks = [
      { id: 'l1', title: '源代码；ai库', path: '/tmp/legacy-ai' },
      { id: 'l2', title: '规格文档', path: '/tmp/legacy-specs' }
    ];
    const legacyNamed = storeMod.splitTaskProjectLinksByRole({ projectLinks: legacyNamedLinks });
    assert.equal(legacyNamed.aiLink?.path, '/tmp/legacy-ai');
    assert.deepEqual(legacyNamed.relatedLinks.map((l) => l.path), ['/tmp/legacy-specs']);
    assert.equal(storeMod.getTaskAiProjectPath({ projectLinks: legacyNamedLinks }), '/tmp/legacy-ai');

    // 无「ai库」标记的纯老数据：第 1 条有效目录自动承接为 AI 库
    const legacyFirst = storeMod.splitTaskProjectLinksByRole({
      projectLinks: [
        { id: 'a', path: '/tmp/first' },
        { id: 'b', title: '文档', path: '/tmp/second' }
      ]
    });
    assert.equal(legacyFirst.aiLink?.path, '/tmp/first');
    assert.deepEqual(legacyFirst.relatedLinks.map((l) => l.path), ['/tmp/second']);

    // 显式 role:'related' 且无 role:'ai'：用户已清空 AI 库，不把相关库误当成 AI 库打开
    const clearedAiTask = {
      projectPath: '/tmp/related-a',
      projectLinks: [
        { id: 'r1', path: '/tmp/related-a', role: 'related' as const },
        { id: 'r2', title: '文档', path: '/tmp/related-b', role: 'related' as const }
      ]
    };
    assert.equal(storeMod.getTaskAiProjectPath(clearedAiTask), undefined);
    const clearedState = {
      version: 2 as const,
      activeTaskId: 'task_cleared',
      tasks: [
        {
          ...storeMod.createEmptyTask('显式清空 AI 库'),
          id: 'task_cleared',
          projectPath: '/tmp/related-a',
          projectLinks: clearedAiTask.projectLinks
        }
      ]
    };
    assert.equal(storeMod.reconcileState(clearedState), true);
    assert.equal(clearedState.tasks[0].projectPath, undefined, '显式清空 AI 库时 projectPath 必须同步清空');

    // 子主题未设置 AI 库时继承主主题的 AI 库路径
    const parent = storeMod.createEmptyTask('主主题 AI 库');
    parent.projectLinks = [{ id: 'p_ai', path: '/tmp/parent-ai', role: 'ai' }];
    const child = storeMod.createEmptyTask('子主题无目录');
    child.parentTaskId = parent.id;
    const resolvedParent = storeMod.getInheritedParentTask(child, [parent, child]);
    assert.equal(resolvedParent?.id, parent.id);
    assert.equal(storeMod.getEffectiveTaskAiProjectPath(child, resolvedParent), '/tmp/parent-ai');
  });

  it('IT-157: agyProjectIds 支持 undefined 继承、[] 显式清空、自有数组覆盖，并在 reconcileState 中清洗', () => {
    const parent = storeMod.createEmptyTask('主主题项目绑定');
    parent.agyProjectIds = ['proj-parent'];
    const inheritChild = storeMod.createEmptyTask('继承子主题');
    delete inheritChild.agyProjectIds;
    const clearedChild = storeMod.createEmptyTask('显式清空子主题');
    clearedChild.agyProjectIds = [];
    const ownChild = storeMod.createEmptyTask('自有绑定子主题');
    ownChild.agyProjectIds = ['proj-own'];

    assert.deepEqual(
      storeMod.getEffectiveTaskAgyProjectIds(inheritChild, parent),
      ['proj-parent'],
      'undefined 必须继承主主题的绑定'
    );
    assert.deepEqual(
      storeMod.getEffectiveTaskAgyProjectIds(clearedChild, parent),
      [],
      '显式 [] 必须阻止继承并保持清空'
    );
    assert.deepEqual(
      storeMod.getEffectiveTaskAgyProjectIds(ownChild, parent),
      ['proj-own'],
      '自有数组必须覆盖主主题绑定'
    );
    assert.deepEqual(
      storeMod.getEffectiveTaskAgyProjectIds(inheritChild, undefined),
      [],
      '无父主题且未设置时返回空数组'
    );

    const dirtyTask = storeMod.createEmptyTask('脏数据清洗');
    dirtyTask.agyProjectIds = [' proj-a ', 'proj-a', '', 42 as unknown as string];
    const dirtyState = { version: 2 as const, activeTaskId: dirtyTask.id, tasks: [dirtyTask] };
    storeMod.reconcileState(dirtyState);
    assert.deepEqual(dirtyTask.agyProjectIds, ['proj-a'], 'reconcileState 必须 trim 并去重');

    const invalidTask = storeMod.createEmptyTask('非法类型清洗');
    (invalidTask as unknown as { agyProjectIds?: unknown }).agyProjectIds = 'oops';
    const invalidState = { version: 2 as const, activeTaskId: invalidTask.id, tasks: [invalidTask] };
    storeMod.reconcileState(invalidState);
    assert.equal(invalidTask.agyProjectIds, undefined, '非数组的 agyProjectIds 必须被删除');

    const emptyStateTask = storeMod.createEmptyTask('空数组保持');
    emptyStateTask.agyProjectIds = [];
    const emptyState = { version: 2 as const, activeTaskId: emptyStateTask.id, tasks: [emptyStateTask] };
    storeMod.reconcileState(emptyState);
    assert.deepEqual(emptyStateTask.agyProjectIds, [], '显式空数组必须保留');
  });

  it('已下线旧字段（sharedSnippets / snippets / insightInbox / modules / snippetIds / feedbackSource / module / rules）在 reconcileState 时静默清理且严格幂等', async () => {
    const dir = makeTempDir('acp-deprecated-cleanup-');
    const storagePath = path.join(dir, 'deprecated-cleanup-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const task = storeMod.createEmptyTask('旧字段清理测试', 'dialog');
      const rawTask = task as unknown as Record<string, unknown>;
      rawTask.rules = [{ id: 'r1', text: 'old rule' }];
      rawTask.snippets = [{ id: 's1', text: 'old snippet' }];
      rawTask.insightInbox = [{ id: 'ins1', text: 'old inbox' }];
      rawTask.modules = [{ id: 'm1', name: 'old mod' }];
      rawTask.productMap = 'old map';
      const rawNode = task.nodes[0] as unknown as Record<string, unknown>;
      rawNode.snippetIds = ['s1'];
      rawNode.feedbackSource = { dialogId: 'd1', dialogLabel: 'S1' };
      rawNode.module = '写作助手';

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };
      const rawState = state as unknown as Record<string, unknown>;
      rawState.sharedSnippets = [{ id: 'sh1', text: 'shared snippet' }];
      rawState.userPreferences = 'old pref';

      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(rawState.sharedSnippets, undefined);
      assert.equal(rawState.userPreferences, undefined);
      assert.equal(rawTask.rules, undefined);
      assert.equal(rawTask.snippets, undefined);
      assert.equal(rawTask.insightInbox, undefined);
      assert.equal(rawTask.modules, undefined);
      assert.equal(rawTask.productMap, undefined);
      assert.equal(rawNode.snippetIds, undefined);
      assert.equal(rawNode.feedbackSource, undefined);
      assert.equal(rawNode.module, undefined);
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 清理已下线字段后必须严格幂等');

      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      assert.equal(reparsed.state.tasks.length, 1);
      assert.equal(reparsed.state.tasks[0].nodes.length, 1);
    } finally {
      store.dispose();
    }
  });

  it('PlanNode.refs 支持跨需求/跨任务关联引用、自引用/悬空清理、严格幂等、Markdown 导出及备份往返', async () => {
    const dir = makeTempDir('acp-node-refs-');
    const storagePath = path.join(dir, 'node-refs-state.json');
    const ctx = createMockExtensionContext();
    const store = new storeMod.PlannerStore(ctx, storagePath);

    try {
      const taskA = storeMod.createEmptyTask('主任务 A', 'dialog');
      const node1 = taskA.nodes[0];
      node1.title = '登录态同步方案';
      node1.promptText = '详细说明登录态同步';

      const taskB = storeMod.createEmptyTask('跨任务 B', 'topic');
      const node2 = taskB.nodes[0];
      node2.title = '独立鉴权规范需求';

      node1.refs = [
        { nodeId: `  ${node2.id}  `, taskId: 'wrong_task_id', scope: 'prompt', token: '「🔗独立鉴权规范…」' },
        { nodeId: node2.id, scope: 'prompt' }, // duplicate in same scope -> must dedupe
        { nodeId: node2.id, scope: 'waiting' }, // distinct scope -> keep
        { nodeId: node1.id, scope: 'prompt' }, // self-ref -> must drop
        { nodeId: 'node_missing_999', scope: 'prompt' } // dangling -> must drop
      ];

      const state: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: taskA.id,
        tasks: [taskA, taskB]
      };

      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(node1.refs?.length, 2);
      assert.deepEqual(node1.refs?.[0], { nodeId: node2.id, taskId: taskB.id, scope: 'prompt', token: '「🔗独立鉴权规范…」' });
      assert.deepEqual(node1.refs?.[1], { nodeId: node2.id, taskId: taskB.id, scope: 'waiting' });
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 对 refs 必须严格幂等');

      const md = storeMod.taskToMarkdown(taskA);
      assert.match(md, /🔗 关联记录/);
      assert.doesNotMatch(md, /等待期关联需求/);

      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restoredA = reparsed.state.tasks.find((t) => t.id === taskA.id);
      assert.equal(restoredA?.nodes[0].refs?.length, 2);
      assert.equal(restoredA?.nodes[0].refs?.[0].nodeId, node2.id);
      assert.equal(restoredA?.nodes[0].refs?.[0].taskId, taskB.id);
      assert.equal(restoredA?.nodes[0].refs?.[0].token, '「🔗独立鉴权规范…」');
    } finally {
      store.dispose();
    }
  });

  it('AI 工具配置扫描（Claude Code / Antigravity / Codex）、搁置状态、目录 scanEnabled 开关及 reconcileState 幂等性', async () => {
    const tmpDir = makeTempDir('planner-ai-config-');
    const mockHome = path.join(tmpDir, 'mock-home');
    const projMain = path.join(tmpDir, 'proj-main');
    const projSkipped = path.join(tmpDir, 'proj-skipped');
    const storeFile = path.join(tmpDir, 'planner-state.json');

    fs.mkdirSync(path.join(projMain, '.claude', 'skills', 'code-review'), { recursive: true });
    fs.mkdirSync(path.join(projMain, '.claude', 'rules'), { recursive: true });
    fs.mkdirSync(path.join(projMain, '.agents', 'skills', 'ui-rules'), { recursive: true });
    fs.mkdirSync(path.join(projMain, '.agents', 'rules'), { recursive: true });
    fs.mkdirSync(path.join(projSkipped, '.agents'), { recursive: true });
    fs.mkdirSync(path.join(mockHome, '.gemini', 'antigravity', 'skills', 'agy-global'), { recursive: true });

    fs.writeFileSync(
      path.join(projMain, 'CLAUDE.md'),
      '# 协作规范\n\n- 禁止直接删除用户真实数据目录。\n- 每次改码后必须运行 npm run check。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(projMain, '.claude', 'skills', 'code-review', 'SKILL.md'),
      '---\nname: code-review\ndescription: 审查代码风险与边界用例\ndisable-model-invocation: true\n---\n使用 /review 手动触发代码审查。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(projMain, '.agents', 'rules', 'deprecated.md.disabled'),
      '# 旧规范\n已停用。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(projMain, '.agents', 'settings.json'),
      JSON.stringify({
        hooks: {
          PreToolUse: [{ matcher: 'Bash' }],
          Stop: [{ matcher: '*' }]
        },
        mcpServers: {
          github: { command: 'npx', args: ['-y', '@mcp/github'] },
          oldDb: { command: 'npx', disabled: true }
        },
        enabledPlugins: { 'legacy-helper': false }
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(projMain, 'GEMINI.md'),
      '---\ntrigger: always_on\n---\n- 必须保护核心配置文件。\n- 禁止绕过权限检查。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(projMain, '.agents', 'skills', 'ui-rules', 'SKILL.md'),
      '---\nname: ui-design-rules\ndescription: 极简交互设计规则\n---\n仅在用户手动输入 /ui-design-rules 时激活。\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(projMain, '.agents', 'hooks.json'),
      JSON.stringify({ hooks: { PreInvocation: [{ script: 'sync.sh' }] } }),
      'utf8'
    );
    fs.writeFileSync(path.join(projSkipped, 'GEMINI.md'), '# Should not be scanned\n', 'utf8');
    fs.writeFileSync(
      path.join(mockHome, '.gemini', 'antigravity', 'skills', 'agy-global', 'SKILL.md'),
      '---\nname: agy-global-helper\ndescription: 全局 Antigravity 辅助技能\n---\n',
      'utf8'
    );

    const store = new storeMod.PlannerStore(createMockExtensionContext(), storeFile);
    try {
      const state = store.getState();
      const task = state.tasks[0];
      task.projectLinks = [
        { id: 'lnk_1', title: '主工程', path: projMain },
        { id: 'lnk_2', title: '纯文档跳过', path: projSkipped, scanEnabled: false }
      ];
      const snap1 = aiScannerMod.scanTaskAiConfig(task, { includeGlobal: true, homeDir: mockHome, now: 1732500000000 });
      assert.ok(snap1.scannedPaths.includes(projMain));
      assert.ok(!snap1.scannedPaths.includes(projSkipped), 'scanEnabled=false 目录必须跳过扫描');
      assert.equal(snap1.projectHighlights.filter((h) => (h.filePath || '').endsWith('GEMINI.md')).length, 1, '同一规则文件在必看要点中只保留一条合并卡片');
      assert.equal(snap1.projectHighlights.filter((h) => (h.filePath || '').endsWith('settings.json')).length, 1, '同一 settings.json 多个 Hook 在必看要点中只显示一条');

      assert.equal(snap1.tools.length, 1, '全仓聚焦 Antigravity，仅扫描 Antigravity 工具配置');
      const agySummary = snap1.tools.find((t) => t.tool === 'antigravity')!;
      assert.equal(agySummary.configured, true);
      assert.equal(agySummary.activeSkillCount, 2, '项目 1 个 + 全局 1 个');
      assert.ok(agySummary.shelvedCount >= 3, '包含 disabled rule + disabled MCP + enabledPlugins=false');
      assert.equal(snap1.skills.some((s) => s.tool !== 'antigravity'), false, '不再扫描其他 AI 客户端的 Skill');

      const uiSkill = snap1.skills.find((s) => s.name === 'ui-design-rules')!;
      assert.equal(uiSkill.slashCommand, '/ui-design-rules');
      assert.match(uiSkill.triggerHint, /手动/);

      // Manual shelve key persists across rescan & reconcileState stays strict idempotent
      task.aiConfig = {
        manualNotes: '  上线前务必二次确认备份  ',
        shelvedKeys: [uiSkill.key, uiSkill.key],
        snapshot: aiScannerMod.scanTaskAiConfig(
          { ...task, aiConfig: { shelvedKeys: [uiSkill.key] } },
          { includeGlobal: true, homeDir: mockHome, now: 1732500000001 }
        )
      };
      const rescannedUi = task.aiConfig.snapshot!.skills.find((s) => s.key === uiSkill.key)!;
      assert.equal(rescannedUi.status, 'shelved');
      assert.equal(rescannedUi.shelvedReason, '仅本主题已忽略（原工具照常生效）');

      assert.equal(storeMod.reconcileState(state), true);
      assert.equal(task.aiConfig.manualNotes, '上线前务必二次确认备份');
      assert.deepEqual(task.aiConfig.shelvedKeys, [uiSkill.key]);
      assert.equal(task.projectLinks[1].scanEnabled, false);
      assert.equal(storeMod.reconcileState(state), false, 'reconcileState 对 aiConfig 与 scanEnabled 必须严格幂等');

      const md = storeMod.taskToMarkdown(task);
      assert.match(md, /AI 工具配置概览/);
      assert.match(md, /上线前务必二次确认备份/);

      await store.setState(state);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      const restored = reparsed.state.tasks.find((t) => t.id === task.id);
      assert.equal(restored?.projectLinks?.[1].scanEnabled, false);
      assert.equal(restored?.aiConfig?.manualNotes, '上线前务必二次确认备份');
      assert.ok((restored?.aiConfig?.snapshot?.skills.length || 0) >= 2);
    } finally {
      store.dispose();
    }
  });

  it('aiCommandAdvisor 聚焦按需求语义 + Antigravity 目标客户端 + 主题背景匹配实用 Skill（并识别已搁置命令与 CLI 筛选）', () => {
    const task = storeMod.createEmptyTask('前端列表与交互优化', 'dialog');
    const dlg = task.dialogs![0];
    dlg.aiTool = 'Antigravity';
    dlg.title = '工作台卡片排版重构';
    const node = task.nodes[0];
    task.aiConfig = {
      snapshot: {
        scannedAt: 1732600000000,
        includeGlobal: true,
        scannedPaths: ['/tmp/repo-a'],
        dirDetections: [],
        tools: [
          {
            tool: 'antigravity',
            label: 'Antigravity (agy)',
            configured: true,
            scopes: ['project'],
            activeRuleCount: 0,
            activeSkillCount: 2,
            activeHookCount: 0,
            activeMcpCount: 0,
            shelvedCount: 1
          }
        ],
        skills: [
          {
            key: 'antigravity:skill:/tmp/repo-a/.agents/skills/ui/SKILL.md',
            tool: 'antigravity',
            toolLabel: 'Antigravity (agy)',
            scope: 'project',
            name: 'ui-design-rules',
            description: '极简界面布局、间距与交互规范，避免列表与按钮拥挤混乱',
            triggerHint: '手动输入 /ui-design-rules 触发',
            slashCommand: '/ui-design-rules',
            filePath: '/tmp/repo-a/.agents/skills/ui/SKILL.md',
            sourcePath: '/tmp/repo-a',
            kind: 'skill',
            status: 'active'
          },
          {
            key: 'antigravity:skill:/tmp/repo-a/.agents/skills/perf/SKILL.md',
            tool: 'antigravity',
            toolLabel: 'Antigravity (agy)',
            scope: 'global',
            name: 'lcp-debugger',
            description: 'Chrome DevTools 性能与首屏 LCP 排查',
            triggerHint: '网页性能排查时自动加载',
            filePath: '/tmp/repo-a/.agents/skills/perf/SKILL.md',
            sourcePath: '/tmp/repo-a',
            kind: 'skill',
            status: 'active'
          },
          {
            key: 'antigravity:skill:/tmp/repo-a/.agents/skills/old/SKILL.md',
            tool: 'antigravity',
            toolLabel: 'Antigravity (agy)',
            scope: 'project',
            name: 'old-deploy',
            description: '旧版发布部署检查',
            triggerHint: '输入 /old-deploy 触发',
            slashCommand: '/old-deploy',
            filePath: '/tmp/repo-a/.agents/skills/old/SKILL.md',
            sourcePath: '/tmp/repo-a',
            kind: 'skill',
            status: 'shelved',
            shelvedReason: '手动标记搁置'
          }
        ],
        artifacts: [],
        projectHighlights: []
      }
    };

    const uiAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task,
      dialog: dlg,
      node,
      promptDraft: '帮我把列表页的空状态改一下，弹窗按钮和间距看着不太舒服。'
    });

    assert.equal(uiAdvice.targetClientKind, 'antigravity');
    assert.equal(uiAdvice.recommendedSkills.length, 0, '未用 AI 模式不做本地关键词盲猜推荐 Skill');
    assert.equal(uiAdvice.clarityTips.length, 0, '未用 AI 模式不出关键词清晰度盘问卡');
    assert.ok(uiAdvice.catalogCommands?.some((c) => c.id === 'plan' && c.insertText.trim() === '[/plan](slashCommand;plan)'), '未用 AI 模式应分类列出 Antigravity 模式指令');
    assert.ok(uiAdvice.catalogSkills?.some((s) => s.skillName === 'ui-design-rules' && s.insertText === '[ui-design-rules](slashCommand;ui-design-rules) '), '未用 AI 模式应按分类列出可用 Skill 与 Antigravity 插入格式');
    assert.equal(uiAdvice.warnings.length, 0);

    // 验证不会推荐 Antigravity 系统内部配置类内置 skill（且 Frontmatter `>-` 折叠语法已被正确去除）
    // 且全局 Skill 默认不混入当前主题（如 feishu-cli），只有纳入 enabledGlobalSkillKeys 的才参与供料与推荐
    const taskWithInternalSkill = JSON.parse(JSON.stringify(task)) as typeof task;
    taskWithInternalSkill.aiConfig!.enabledGlobalSkillKeys = [
      'antigravity:skill:/tmp/repo-a/.agents/skills/perf/SKILL.md',
      'antigravity:global:permissioned-github',
      'agy:builtin:agy-customizations'
    ];
    taskWithInternalSkill.aiConfig!.skillUsageNotes = {
      'antigravity:skill:/tmp/repo-a/.agents/skills/perf/SKILL.md': '打开页面觉得慢或者卡顿掉帧时用来查性能'
    };
    taskWithInternalSkill.aiConfig!.snapshot!.skills.push({
      key: 'agy:builtin:agy-customizations',
      tool: 'antigravity',
      toolLabel: 'Antigravity (agy)',
      scope: 'global',
      name: 'agy-customizations (内置)',
      description: '>- Comprehensive guide and reference for customization',
      triggerHint: '对话匹配描述加载',
      filePath: '/mock/.gemini/antigravity/builtin/skills/agy-customizations/SKILL.md',
      sourcePath: '/mock/.gemini/antigravity',
      kind: 'skill',
      status: 'active'
    });
    taskWithInternalSkill.aiConfig!.snapshot!.skills.push({
      key: 'antigravity:global:permissioned-github',
      name: 'permissioned-github',
      tool: 'antigravity',
      toolLabel: 'Antigravity (agy)',
      scope: 'global',
      description: 'Guidelines for interacting with GitHub and request permissions from the user',
      triggerHint: '对话匹配描述加载',
      filePath: '/mock/.gemini/config/skills/permissioned-github/SKILL.md',
      sourcePath: '/mock/.gemini/config',
      kind: 'skill',
      status: 'active'
    });
    taskWithInternalSkill.aiConfig!.snapshot!.skills.push({
      key: 'antigravity:global:feishu-cli',
      name: 'feishu-cli',
      tool: 'antigravity',
      toolLabel: 'Antigravity (agy)',
      scope: 'global',
      description: '飞书文档、表格与群消息命令行操作',
      triggerHint: '输入 /feishu-cli 触发',
      slashCommand: '/feishu-cli',
      filePath: '/mock/.gemini/config/skills/feishu-cli/SKILL.md',
      sourcePath: '/mock/.gemini/config',
      kind: 'skill',
      status: 'active'
    });
    const emptyPrepAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: taskWithInternalSkill,
      dialog: dlg,
      node,
      promptDraft: '',
      recentDialogSteps: [{ title: '上一轮', promptText: '把列表页改美观一点' }]
    });
    assert.equal(emptyPrepAdvice.isDraftEmpty, true);
    assert.equal(emptyPrepAdvice.recommendedSkills.length, 0);
    const lcpCatalogItem = emptyPrepAdvice.catalogSkills?.find((s) => s.skillName === 'lcp-debugger');
    assert.ok(lcpCatalogItem && lcpCatalogItem.hasCustomNote, '用户填过中文说明的技术 Skill 应升格进主清单并排在前面');
    assert.equal(lcpCatalogItem?.skillDescription, '打开页面觉得慢或者卡顿掉帧时用来查性能');
    assert.equal(emptyPrepAdvice.catalogSkills?.[0]?.skillName, 'lcp-debugger', '有自定义适用说明的 Skill 应优先排在分类清单首位');
    assert.ok(
      emptyPrepAdvice.extraCatalogSkills?.some((s) => s.skillName === 'permissioned-github'),
      '无自定义说明的英文长说明全局 Skill 应默认归入冷门折叠清单'
    );
    assert.ok(
      ![...(emptyPrepAdvice.catalogSkills || []), ...(emptyPrepAdvice.extraCatalogSkills || [])].some(
        (s) => s.skillName === 'feishu-cli'
      ),
      '未纳入本主题的全局 Skill（如 feishu-cli）绝不能混入写作助手清单'
    );
    assert.ok(
      ![...(emptyPrepAdvice.catalogSkills || []), ...(emptyPrepAdvice.extraCatalogSkills || [])].some(
        (s) => s.skillName.includes('agy-customizations')
      ),
      '不应把系统内部配置说明 Skill 混入默认清单'
    );

    // 验证 task.aiConfig 中的 enabledGlobalSkillKeys 与 skillUsageNotes 严格幂等
    const aiPersistState: import('../../src/store').PlannerState = {
      version: 2,
      activeTaskId: taskWithInternalSkill.id,
      tasks: [JSON.parse(JSON.stringify(taskWithInternalSkill))]
    };
    storeMod.reconcileState(aiPersistState);
    assert.equal(storeMod.reconcileState(aiPersistState), false, '合法的 enabledGlobalSkillKeys 与 skillUsageNotes 应保持严格幂等');
    assert.deepEqual(
      aiPersistState.tasks[0].aiConfig?.enabledGlobalSkillKeys,
      ['antigravity:skill:/tmp/repo-a/.agents/skills/perf/SKILL.md', 'antigravity:global:permissioned-github', 'agy:builtin:agy-customizations']
    );
    assert.equal(
      aiPersistState.tasks[0].aiConfig?.skillUsageNotes?.['antigravity:skill:/tmp/repo-a/.agents/skills/perf/SKILL.md'],
      '打开页面觉得慢或者卡顿掉帧时用来查性能'
    );

    const contradictoryAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task,
      dialog: dlg,
      node,
      promptDraft: '这次只改文案，不要改样式也不要改布局 /ui-design-rules'
    });
    assert.ok(
      contradictoryAdvice.warnings.some((c) => c.severity === 'medium' && c.title.includes('打架')),
      '正文同时写不改样式与 UI 触发词时提醒前后说法打架'
    );

    const shelvedTypedAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task,
      dialog: dlg,
      node,
      promptDraft: '用 /old-deploy 检查一下'
    });
    assert.ok(shelvedTypedAdvice.warnings.some((c) => c.severity === 'high' && c.title.includes('/old-deploy')), '正文显式输入已搁置命令必须警告');

    const cliPrompt = aiAdvisorMod.buildInstructionAdviceCliPrompt({ task, dialog: dlg, node }, uiAdvice);
    assert.match(cliPrompt, /表达盲区与工具搭配检查员/);
    assert.match(cliPrompt, /绝对不要谈论代码文件/);

    const parsedCli = aiAdvisorMod.parseCliInstructionAdviceOutput(
      '```json\n{"summary":"先定好这次界面改动的范围，做出更贴合手感的列表","clarityTips":[{"targetQuote":"「列表页的空状态」","title":"明确界面改动幅度","whyItMatters":"避免 AI 一下子加太多杂乱按钮","options":[{"label":"只调间距不加按钮","insertText":"注：只调现有间距，不要额外加按钮。"}]},{"targetQuote":"原文里根本没有的幻觉原话","title":"补一个参考示例","whyItMatters":"减少来回修改","options":[]}],"recommendedSkills":[{"skillName":"ui-design-rules","plainDesc":"写界面前先对齐极简排版，防止画面越改越乱","reason":"能让空状态和按钮排版更清爽","insertText":"/ui-design-rules"}],"warnings":[]}\n```',
      'Claude Code CLI',
      uiAdvice,
      task.aiConfig.snapshot!.skills,
      '帮我把列表页的空状态和弹窗交互优化一下'
    );
    assert.equal(parsedCli.source, 'cli');
    assert.equal(parsedCli.clarityTips.length, 2);
    assert.equal(parsedCli.clarityTips[0].targetQuote, '列表页的空状态', '应自动剥离引号并精确命中原文片段');
    assert.equal(parsedCli.clarityTips[1].targetQuote, undefined, '原文不存在的幻觉引用必须被丢弃');
    assert.equal(parsedCli.clarityTips[0].options[0].label, '只调间距不加按钮');
    assert.equal(parsedCli.recommendedSkills.length, 1);
    assert.equal(parsedCli.recommendedSkills[0].skillDescription, '写界面前先对齐极简排版，防止画面越改越乱');

    // 验证 getDialogNodesInSidebarOrder 严格按左栏树序 + 分段排列
    const orderTask = storeMod.createEmptyTask('排序验证', 'dialog');
    const secDlg = orderTask.dialogs![0];
    secDlg.sections = [
      { id: 'sec_a', title: '阶段 A' },
      { id: 'sec_b', title: '阶段 B' }
    ];
    orderTask.nodes = [
      storeMod.createNode({ id: 'n_tail', promptText: '组外末尾', dialogId: secDlg.id, sectionId: '' }),
      storeMod.createNode({ id: 'n_b1', promptText: 'B段条目', dialogId: secDlg.id, sectionId: 'sec_b' }),
      storeMod.createNode({ id: 'n_a1', promptText: 'A段父条目', dialogId: secDlg.id, sectionId: 'sec_a' }),
      storeMod.createNode({ id: 'n_a1_child', promptText: 'A段子条目', parentId: 'n_a1', dialogId: secDlg.id, sectionId: 'sec_a' }),
      storeMod.createNode({ id: 'n_a2', promptText: 'A段第二条目', dialogId: secDlg.id, sectionId: 'sec_a' })
    ];
    const orderedIds = aiAdvisorMod.getDialogNodesInSidebarOrder(orderTask, secDlg.id).map((n) => n.id);
    assert.deepEqual(
      orderedIds,
      ['n_tail', 'n_a1', 'n_a1_child', 'n_a2', 'n_b1'],
      'getDialogNodesInSidebarOrder 必须还原左栏组外/分段与父子树序'
    );
  });

  it('respects target-AI dialog context boundary and log turn injection in advisor', () => {
    const task = storeMod.createEmptyTask('产品工作台梳理', 'dialog');
    task.description = '桌面端 AI 需求协同工作台';
    const baseState: import('../../src/store').PlannerState = {
      version: 2,
      activeTaskId: task.id,
      tasks: [task]
    };

    assert.equal(storeMod.reconcileState(baseState), true);
    assert.equal(storeMod.reconcileState(baseState), false, 'reconcileState 必须保持严格幂等');

    const inputWithContext = {
      task: baseState.tasks[0],
      dialog: baseState.tasks[0].dialogs![0],
      node: baseState.tasks[0].nodes[0],
      promptDraft: '把详情页底部的按钮排整齐一点',
      includeDialogContext: true,
      recentLogTurns: [
        { role: 'user' as const, text: '上一轮我说过不要增加弹窗，只调间距' },
        { role: 'assistant' as const, text: '好的，已经先梳理了现有按钮区域位置' }
      ]
    };
    const localAdvice = aiAdvisorMod.buildLocalInstructionAdvice(inputWithContext);
    assert.equal(localAdvice.prepContext?.isContinuingSession, true);
    assert.equal(localAdvice.includeDialogContext, true);

    const cliPromptWithCtx = aiAdvisorMod.buildInstructionAdviceCliPrompt(inputWithContext, localAdvice);
    assert.match(cliPromptWithCtx, /这是一条「续聊 Session」里的后续指令/);
    assert.match(cliPromptWithCtx, /这个对话刚才外部真实发生的最新进展/);
    assert.match(cliPromptWithCtx, /上一轮我说过不要增加弹窗/);

    const cliPromptNoCtx = aiAdvisorMod.buildInstructionAdviceCliPrompt(
      { ...inputWithContext, includeDialogContext: false },
      localAdvice
    );
    assert.doesNotMatch(cliPromptNoCtx, /上一轮我说过不要增加弹窗/);
    assert.match(cliPromptNoCtx, /暂不参考刚才上文/);

    const parsedCli = aiAdvisorMod.parseCliInstructionAdviceOutput(
      JSON.stringify({
        summary: '建议先确认按钮范围',
        executionTip: { modeLabel: '建议先开 Plan 模式', reason: '涉及多处排版先对齐方案' },
        clarityTips: [],
        recommendedSkills: [],
        warnings: []
      }),
      'Claude',
      localAdvice,
      [],
      inputWithContext.promptDraft
    );
    assert.equal(parsedCli.executionTip?.modeLabel, '建议先开 Plan 模式');

    // 验证非 AI 模式下不再按关键词盲猜 clarityTips；而在 AI Prompt 中会如实告知附件图片
    const exploratoryAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: baseState.tasks[0],
      dialog: null,
      node: baseState.tasks[0].nodes[0],
      promptDraft: '任务主题详情页的扫描配置这么多，怎么规划设计才更实用？'
    });
    assert.equal(exploratoryAdvice.clarityTips.length, 0);

    const danglingNoImg = aiAdvisorMod.buildLocalInstructionAdvice({
      task: baseState.tasks[0],
      dialog: null,
      node: baseState.tasks[0].nodes[0],
      promptDraft: '帮我把这块稍微调一下'
    });
    assert.equal(danglingNoImg.clarityTips.length, 0, '非 AI 模式不做易误判的本地关键词清晰度盘问卡');

    const danglingWithImg = aiAdvisorMod.buildLocalInstructionAdvice({
      task: baseState.tasks[0],
      dialog: null,
      node: baseState.tasks[0].nodes[0],
      promptDraft: '帮我把这块稍微调一下',
      attachmentNames: ['shot-20261127.jpg']
    });
    assert.equal(danglingWithImg.clarityTips.length, 0);
    const cliPromptWithImg = aiAdvisorMod.buildInstructionAdviceCliPrompt(
      {
        task: baseState.tasks[0],
        dialog: null,
        node: baseState.tasks[0].nodes[0],
        promptDraft: '帮我把这块稍微调一下',
        attachmentNames: ['shot-20261127.jpg']
      },
      danglingWithImg
    );
    assert.match(cliPromptWithImg, /shot-20261127\.jpg/);
    assert.match(cliPromptWithImg, /目标 AI 看得到图/);

    // 验证跨工具同款 Skill（如 Antigravity 里有 ui-design-rules 但未显式写 slashCommand）输入 /ui-design-rules 不误报「只能在 Claude Code 里使用」
    const agyTask = storeMod.createEmptyTask('跨工具技能识别', 'dialog');
    const agyDlg = agyTask.dialogs![0];
    agyDlg.aiTool = 'Antigravity (agy)';
    agyTask.aiConfig = {
      enabledGlobalSkillKeys: ['antigravity:skill:ui-design-rules'],
      snapshot: {
        scannedAt: Date.now(),
        includeGlobal: true,
        scannedPaths: ['/tmp/repo-agy'],
        dirDetections: [],
        tools: [
          {
            tool: 'claude',
            label: 'Claude Code',
            configured: true,
            scopes: ['global'],
            activeRuleCount: 0,
            activeSkillCount: 2,
            activeHookCount: 0,
            activeMcpCount: 0,
            shelvedCount: 0
          },
          {
            tool: 'antigravity',
            label: 'Antigravity (agy)',
            configured: true,
            scopes: ['global'],
            activeRuleCount: 0,
            activeSkillCount: 1,
            activeHookCount: 0,
            activeMcpCount: 0,
            shelvedCount: 0
          }
        ],
        skills: [
          {
            key: 'claude:skill:ui-design-rules',
            tool: 'claude',
            toolLabel: 'Claude Code',
            name: 'ui-design-rules',
            description: '极简设计规范',
            triggerHint: '输入 /ui-design-rules',
            slashCommand: '/ui-design-rules',
            filePath: '/tmp/.claude/skills/ui-design-rules/SKILL.md',
            kind: 'skill',
            scope: 'global',
            sourcePath: '/tmp/.claude',
            status: 'active'
          },
          {
            key: 'claude:command:claude-only',
            tool: 'claude',
            toolLabel: 'Claude Code',
            name: 'claude-only',
            description: 'Claude 专属命令',
            triggerHint: '输入 /claude-only',
            slashCommand: '/claude-only',
            filePath: '/tmp/.claude/commands/claude-only.md',
            kind: 'command',
            scope: 'global',
            sourcePath: '/tmp/.claude',
            status: 'active'
          },
          {
            key: 'antigravity:skill:ui-design-rules',
            tool: 'antigravity',
            toolLabel: 'Antigravity (agy)',
            name: 'ui-design-rules',
            description: 'Antigravity 极简设计规范',
            triggerHint: '按描述自动匹配',
            filePath: '/tmp/.gemini/config/skills/ui-design-rules/SKILL.md',
            kind: 'skill',
            scope: 'global',
            sourcePath: '/tmp/.gemini/config',
            status: 'active'
          }
        ],
        artifacts: [],
        projectHighlights: []
      }
    };
    const agySharedCmdAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      promptDraft: '/ui-design-rules 帮我理清界面排布'
    });
    assert.equal(
      agySharedCmdAdvice.warnings.some((w) => w.title.includes('/ui-design-rules')),
      false,
      'Antigravity 自己已有同名 Skill 时绝不能误报只能在 Claude Code 里使用'
    );
    const agyExclusiveCmdAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      promptDraft: '/claude-only 帮我检查一下'
    });
    assert.ok(
      agyExclusiveCmdAdvice.warnings.some((w) => w.title.includes('只能在 Claude Code 里使用')),
      '仅 Claude Code 独有命令在 Antigravity 会话下仍应提醒'
    );

    // 验证 Antigravity 下内置命令用 [/cmd](slashCommand;cmd)、Skill 用 [name](slashCommand;name)，而 Claude Code 等仍保持纯文本 /cmd
    const skillWithoutCmdAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      promptDraft: '帮我做一版极简设计规范的整体架构重构规划'
    });
    const catalogAgySkill = skillWithoutCmdAdvice.catalogSkills?.find((s) => s.skillName === 'ui-design-rules');
    assert.equal(catalogAgySkill?.insertText.trim(), '[ui-design-rules](slashCommand;ui-design-rules)');
    assert.equal(
      skillWithoutCmdAdvice.catalogCommands?.find((c) => c.id === 'plan')?.insertText.trim(),
      '[/plan](slashCommand;plan)'
    );

    // 验证正文中直接写 [ui-design-rules](slashCommand;ui-design-rules) 时能被正常识别且不误报
    const agySkillChipAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      promptDraft: '[ui-design-rules](slashCommand;ui-design-rules) 帮我重新排一下页面结构'
    });
    assert.equal(agySkillChipAdvice.warnings.length, 0);

    // Antigravity 下若手写了纯文本 /plan，应提示会只被当成普通文本并给出替换建议
    const barePlanWarnAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      promptDraft: '/plan 你理解我的需求，做好规划。'
    });
    assert.ok(
      barePlanWarnAdvice.warnings.some((w) => w.title.includes('/plan')),
      'Antigravity 下直接写纯文本 /plan 应提醒需转为 [/plan](slashCommand;plan)'
    );
    assert.equal(barePlanWarnAdvice.executionTip?.insertText?.trim(), '[/plan](slashCommand;plan)');

    // 已经使用了 [/plan](slashCommand;plan) 格式时不重复警告也不重复推荐
    const validAgyPlanAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      promptDraft: '[/plan](slashCommand;plan) 你理解我的需求，做好规划。'
    });
    assert.equal(validAgyPlanAdvice.warnings.some((w) => w.title.includes('/plan')), false);
    assert.equal(validAgyPlanAdvice.executionTip, undefined);

    const normalizedCliAgy = aiAdvisorMod.parseCliInstructionAdviceOutput(
      JSON.stringify({
        summary: '目标 AI 能看懂',
        executionTip: { modeLabel: '建议先开 Plan 模式', command: '/plan', reason: '复杂修改先规划' },
        clarityTips: [],
        recommendedSkills: [{ skillName: 'ui-design-rules', plainDesc: '极简设计规范', reason: '合适', insertText: '请参考这个规范来做' }],
        warnings: []
      }),
      'Claude Code CLI',
      skillWithoutCmdAdvice,
      agyTask.aiConfig!.snapshot!.skills,
      '帮我做一版极简设计规范的布局调整'
    );
    assert.equal(normalizedCliAgy.recommendedSkills[0].insertText.trim(), '[ui-design-rules](slashCommand;ui-design-rules)');
    assert.equal(normalizedCliAgy.executionTip?.insertText?.trim(), '[/plan](slashCommand;plan)');

    // 全软件聚焦 Antigravity 对话：即便传入旧 targetAiToolOverride，仍统一保持 Antigravity slashCommand 胶囊格式
    const overrideBaseline = aiAdvisorMod.buildLocalInstructionAdvice({
      task: agyTask,
      dialog: agyDlg,
      node: agyTask.nodes[0],
      targetAiToolOverride: 'claude',
      promptDraft: '帮我做一版极简设计规范的整体重构规划'
    });
    assert.equal(overrideBaseline.targetClientKind, 'antigravity');
    assert.equal(overrideBaseline.catalogCommands?.find((c) => c.id === 'plan')?.insertText.trim(), '[/plan](slashCommand;plan)');
  });

  it('按绑定 Antigravity 项目精准列出最近对话，并将该文件夹 AI 的红线规矩自动注入写作助手把关', () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-folder-ai-'));
    tempDirs.push(tmpHome);
    const repoA = path.join(tmpHome, 'workspace', 'alpha-app');
    const repoB = path.join(tmpHome, 'workspace', 'beta-other');
    fs.mkdirSync(repoA, { recursive: true });
    fs.mkdirSync(repoB, { recursive: true });

    const { execFileSync } = require('child_process') as typeof import('child_process');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    fs.mkdirSync(agyDir, { recursive: true });
    const sidA = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const sidB = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    for (const [sid, text] of [[sidA, '帮我把顶部栏按钮精简到只保留两个'], [sidB, '这是另一个仓库的数据库迁移会话']] as const) {
      const logDir = path.join(agyDir, 'brain', sid, '.system_generated', 'logs');
      fs.mkdirSync(logDir, { recursive: true });
      fs.writeFileSync(
        path.join(logDir, 'transcript.jsonl'),
        [
          JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>` }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '已处理' })
        ].join('\n'),
        'utf8'
      );
    }
    const nowIso = new Date().toISOString();
    const sql = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidA}', '顶部栏按钮精简', '顶部栏按钮精简', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-alpha');`,
      `INSERT INTO conversation_summaries VALUES ('${sidB}', '数据库迁移', '数据库迁移', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-beta');`
    ].join('\n');
    execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], { input: sql, encoding: 'utf8' });

    const dialogReaderMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const sessions = dialogReaderMod.listRecentAntigravitySessionsForProjects(['proj-alpha'], {
      homeDir: tmpHome,
      limit: 10
    });
    assert.equal(sessions.length, 1, '只返回当前绑定 Antigravity 项目的对话，不混入其它项目');
    assert.equal(sessions[0].sessionId, sidA);
    assert.equal(sessions[0].matchesTaskDir, true);
    assert.match(sessions[0].titlePreview, /顶部栏按钮精简/);

    // 验证文件夹红线自动带入写作助手把关
    const aiAdvisorMod = require('../../src/aiCommandAdvisor') as typeof import('../../src/aiCommandAdvisor');
    const task = storeMod.createEmptyTask('Alpha 体验优化', 'dialog');
    task.projectPath = repoA;
    task.aiConfig = {
      manualNotes: '非必要不要执行全量打包',
      shelvedKeys: ['claude:rule:ignored-file'],
      snapshot: {
        scannedAt: Date.now(),
        includeGlobal: false,
        scannedPaths: [repoA],
        dirDetections: [],
        tools: [],
        skills: [],
        artifacts: [
          {
            key: 'claude:rule:active-file',
            tool: 'claude',
            toolLabel: 'Claude Code',
            scope: 'project',
            category: 'rule',
            name: 'CLAUDE.md',
            summary: '修改前先确认',
            filePath: path.join(repoA, 'CLAUDE.md'),
            sourcePath: repoA,
            status: 'active'
          },
          {
            key: 'claude:rule:ignored-file',
            tool: 'claude',
            toolLabel: 'Claude Code',
            scope: 'project',
            category: 'rule',
            name: 'IGNORE.md',
            summary: '忽略测试',
            filePath: path.join(repoA, 'IGNORE.md'),
            sourcePath: repoA,
            status: 'shelved'
          }
        ],
        projectHighlights: [
          {
            tool: 'claude',
            toolLabel: 'Claude Code',
            title: '核心规矩',
            detail: '未授权不要运行打包命令 npm run build:mac',
            filePath: path.join(repoA, 'CLAUDE.md')
          },
          {
            tool: 'claude',
            toolLabel: 'Claude Code',
            title: '已忽略规矩',
            detail: '这条已被本主题忽略不应传入',
            filePath: path.join(repoA, 'IGNORE.md')
          }
        ]
      }
    };

    const guardrails = aiAdvisorMod.extractActiveFolderGuardrails(task);
    assert.ok(guardrails.some((g) => g.includes('非必要不要执行全量打包')));
    assert.ok(guardrails.some((g) => g.includes('未授权不要运行打包命令')));
    assert.ok(!guardrails.some((g) => g.includes('这条已被本主题忽略')), '本主题已忽略的规则文件不能混入把关红线');

    const localAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task,
      dialog: task.dialogs![0],
      node: task.nodes[0],
      promptDraft: '把首页按钮改好顺便直接打包一版看看'
    });
    assert.equal(localAdvice.prepContext?.boundFolderName, 'alpha-app');
    assert.ok(localAdvice.warnings.some((w) => w.title.includes('alpha-app') && w.detail.includes('打包')));

    const cliPrompt = aiAdvisorMod.buildInstructionAdviceCliPrompt(
      { task, dialog: task.dialogs![0], node: task.nodes[0], promptDraft: '把首页按钮改好顺便打包' },
      localAdvice
    );
    assert.match(cliPrompt, /本主题对应的 AI 文件夹：alpha-app/);
    assert.match(cliPrompt, /这个文件夹里 AI 的必看规矩与禁忌/);
    assert.match(cliPrompt, /未授权不要运行打包命令/);
  });

  it('IT-037: WindowPlannerStore 实现单文件多窗口独立任务焦点与共享同步', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-win-view-'));
    tempDirs.push(tmpDir);
    const storagePath = path.join(tmpDir, 'planner-state.json');

    const rootStore = new storeMod.PlannerStore(createMockExtensionContext(), storagePath);
    try {
      const taskA = storeMod.createEmptyTask('窗口主题A');
      const taskB = storeMod.createEmptyTask('窗口主题B');
      await rootStore.setState({
        version: 2,
        activeTaskId: taskA.id,
        tasks: [taskA, taskB]
      });

      const winA = rootStore.createWindowView(taskA.id);
      const winB = rootStore.createWindowView(taskB.id);
      const winAEvents: string[] = [];
      const winBEvents: string[] = [];
      const subA = winA.onDidChange((st) => winAEvents.push(st.activeTaskId));
      const subB = winB.onDidChange((st) => winBEvents.push(st.activeTaskId));

      assert.equal(winA.getState().activeTaskId, taskA.id);
      assert.equal(winB.getState().activeTaskId, taskB.id);

      // Mutate shared state in winB (add a node to taskB): winA must receive update while keeping taskA active!
      const stB = winB.getState();
      const targetB = stB.tasks.find((t) => t.id === taskB.id)!;
      targetB.nodes.push(storeMod.createNode({ promptText: '来自窗口B的新待办', dialogId: taskB.dialogs![0].id }));
      await winB.setState(stB);

      const refreshedA = winA.getState();
      assert.equal(refreshedA.activeTaskId, taskA.id, 'winA must preserve its own active task after winB write');
      assert.equal(
        refreshedA.tasks.find((t) => t.id === taskB.id)?.nodes.some((n) => n.promptText === '来自窗口B的新待办'),
        true,
        'winA must immediately see shared edits written by winB'
      );
      assert.ok(winAEvents.every((id) => id === taskA.id));
      assert.ok(winBEvents.every((id) => id === taskB.id));

      subA.dispose();
      subB.dispose();
      winA.dispose();
      winB.dispose();
    } finally {
      rootStore.dispose();
    }
  });

  it('scanTaskAiConfig 与 aiCommandAdvisor 优先读取软件 2 的 library-index.json 并可优雅回退', () => {
    const tmpHome = makeTempDir('acp-studio-idx-');
    const prevHome = process.env.HOME;
    try {
      process.env.HOME = tmpHome;
      const projDir = path.join(tmpHome, 'proj');
      const extraDocDir = path.join(tmpHome, 'extra-docs');
      fs.mkdirSync(projDir, { recursive: true });
      fs.mkdirSync(path.join(extraDocDir, '.agents', 'skills', 'studio-helper'), { recursive: true });
      const extraRuleFile = path.join(extraDocDir, 'GEMINI.md');
      fs.writeFileSync(extraRuleFile, '# 外挂目录规则\n\n- 严禁覆盖用户原稿\n', 'utf8');
      const studioSkillFile = path.join(extraDocDir, '.agents', 'skills', 'studio-helper', 'SKILL.md');
      fs.writeFileSync(
        studioSkillFile,
        '---\nname: studio-helper\ndescription: "布局与配色微调"\n---\n\n# Studio Helper\n',
        'utf8'
      );

      const globalSkillFile = path.join(tmpHome, '.gemini', 'antigravity', 'skills', 'global-opt', 'SKILL.md');
      fs.mkdirSync(path.dirname(globalSkillFile), { recursive: true });
      fs.writeFileSync(
        globalSkillFile,
        '---\nname: global-opt\ndescription: "全局写作优化"\n---\n\n# Global Opt\n',
        'utf8'
      );

      const task = storeMod.createEmptyTask('炼金台协同主题');
      task.projectPath = projDir;

      // Without library-index.json, graceful fallback still works
      const snapNoIdx = aiScannerMod.scanTaskAiConfig(task, { homeDir: tmpHome, includeGlobal: true });
      assert.equal(snapNoIdx.skills.some((s) => s.name === 'studio-helper'), false);

      // Write ~/.ai-library-studio/library-index.json as Software 2 would
      const studioDir = path.join(tmpHome, '.ai-library-studio');
      fs.mkdirSync(studioDir, { recursive: true });
      fs.writeFileSync(
        path.join(studioDir, 'library-index.json'),
        JSON.stringify({
          version: 1,
          updatedAt: Date.now(),
          skillUsageNotes: {
            [`skill:antigravity:global:global-opt:${globalSkillFile}`]: '润色最终结构时优先用'
          },
          topicEnabledSkillKeys: {
            [task.id]: [
              `skill:antigravity:project:studio-helper:${studioSkillFile}`,
              `skill:antigravity:global:global-opt:${globalSkillFile}`
            ]
          },
          topicExtraDirs: {
            [task.id]: [extraDocDir]
          },
          topicRuleHighlights: {
            [task.id]: ['先备份原稿再改段落顺序']
          }
        }),
        'utf8'
      );

      const snapWithIdx = aiScannerMod.scanTaskAiConfig(task, { homeDir: tmpHome, includeGlobal: true });
      assert.ok(snapWithIdx.skills.some((s) => s.name === 'studio-helper'), 'must scan topicExtraDirs skill');
      assert.ok(snapWithIdx.projectHighlights.some((h) => h.detail.includes('先备份原稿再改段落顺序')));
      task.aiConfig = { snapshot: snapWithIdx };

      const guardrails = aiAdvisorMod.extractActiveFolderGuardrails(task);
      assert.ok(guardrails.some((g) => g.includes('先备份原稿再改段落顺序')));

      const node = storeMod.createNode({ promptText: '帮我做终稿结构润色并检查配色与布局' });
      const advice = aiAdvisorMod.buildLocalInstructionAdvice({ task, node });
      const recGlobal = [...(advice.catalogSkills || []), ...(advice.extraCatalogSkills || [])].find(
        (s) => s.skillName === 'global-opt'
      );
      assert.ok(recGlobal, 'global-opt enabled via library-index.json must be available to advisor');
      assert.ok(recGlobal?.skillDescription.includes('润色最终结构时优先用'), 'must use Studio skillUsageNote');

      // 验证可选的「产品自身内置 AI 功能」清单与时间戳归一化及严格幂等性
      task.aiConfig = {
        ...task.aiConfig,
        hasProductBuiltinAi: true,
        productBuiltinAiUpdatedAt: 1732780000000,
        productBuiltinAiFeatures: [
          {
            id: 'pbf_1',
            name: ' 智能摘要 ',
            scenario: ' 长文本自动总结 ',
            promptOrConfig: ' prompts/summary.md ',
            filePath: ' src/summary.ts '
          },
          {
            id: 'pbf_empty',
            name: '   ',
            scenario: '',
            promptOrConfig: ''
          }
        ]
      };
      const pbfState: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task]
      };
      assert.equal(storeMod.reconcileState(pbfState), true);
      assert.equal(storeMod.reconcileState(pbfState), false, 'productBuiltinAiFeatures 必须严格幂等');
      assert.equal(pbfState.tasks[0].aiConfig?.productBuiltinAiFeatures?.length, 1);
      assert.equal(pbfState.tasks[0].aiConfig?.productBuiltinAiFeatures?.[0].name, '智能摘要');
      assert.equal(pbfState.tasks[0].aiConfig?.productBuiltinAiUpdatedAt, 1732780000000);

      // 验证最多两级主子主题层级归一化、目录/规则/Skill 继承
      const rootTask = storeMod.createEmptyTask('主产品：桌面工作台', 'topic');
      rootTask.projectLinks = [{ id: 'p_root', title: '源码', path: projDir }];
      rootTask.aiConfig = {
        includeGlobal: true,
        hasProductBuiltinAi: true,
        productBuiltinAiFeatures: [
          { id: 'f_1', name: '智能润色', scenario: '优化指令', promptOrConfig: 'advisor.ts', linkedTaskId: 'missing_child_id' }
        ],
        snapshot: snapWithIdx
      };
      const childTask = storeMod.createEmptyTask('智能润色', 'topic');
      childTask.parentTaskId = rootTask.id;
      const grandChild = storeMod.createEmptyTask('三级嵌套测试', 'topic');
      grandChild.parentTaskId = childTask.id; // must flatten to rootTask (max 2 levels)
      const selfRefTask = storeMod.createEmptyTask('自指向', 'topic');
      selfRefTask.parentTaskId = selfRefTask.id;

      const hierState: import('../../src/store').PlannerState = {
        version: 2,
        activeTaskId: rootTask.id,
        tasks: [rootTask, childTask, grandChild, selfRefTask]
      };
      assert.equal(storeMod.reconcileState(hierState), true);
      assert.equal(storeMod.reconcileState(hierState), false, 'reconcileState 必须严格幂等');
      assert.equal(childTask.parentTaskId, rootTask.id, '合法二级子主题应保留 parentTaskId');
      assert.equal(grandChild.parentTaskId, rootTask.id, '超过两级应自动压平挂到一级主主题');
      assert.equal(selfRefTask.parentTaskId, undefined, '自指向 parentTaskId 必须清理');
      assert.equal(rootTask.aiConfig?.productBuiltinAiFeatures?.[0].linkedTaskId, undefined, '悬空 linkedTaskId 应清理');

      const resolvedParent = storeMod.getInheritedParentTask(childTask, hierState.tasks);
      assert.equal(resolvedParent?.id, rootTask.id);
      const inheritedLinks = storeMod.getEffectiveTaskProjectLinks(childTask, resolvedParent);
      assert.equal(inheritedLinks.length, 1);
      assert.equal(inheritedLinks[0].path, projDir, '子主题无自有目录时应自动继承上级目录');

      const childSnap = aiScannerMod.scanTaskAiConfig(childTask, {
        homeDir: tmpHome,
        includeGlobal: true,
        parentTask: resolvedParent
      });
      childTask.aiConfig = { snapshot: childSnap };
      const childGuardrails = aiAdvisorMod.extractActiveFolderGuardrails(childTask, resolvedParent);
      assert.ok(childGuardrails.some((g) => g.includes('先备份原稿再改段落顺序')), '子主题应继承上级炼金台规范要点');

      const md = storeMod.taskToMarkdown(childTask, undefined, hierState.tasks);
      assert.ok(md.includes('隶属主主题') && md.includes('主产品：桌面工作台'), 'Markdown 导出应标注隶属主主题');

      // Verify advisor uses task.description / task.goalSummary cleanly
      const childTaskWithDesc = {
        ...childTask,
        goalSummary: '专为非技术用户打造的双应用协同工作台',
        description: '界面保持极简，输入法组词过程不能被打断'
      };
      const childAdvisorWithDesc = aiAdvisorMod.buildLocalInstructionAdvice({
        task: childTaskWithDesc,
        parentTask: resolvedParent,
        node: storeMod.createNode({ promptText: '帮我优化写作助手里的长句判断逻辑' }),
        targetAiToolOverride: 'claude'
      });
      assert.ok(
        childAdvisorWithDesc.prepContext?.productLine?.includes('双应用协同工作台'),
        '子主题写作助手备料台应读取 task.goalSummary / task.description'
      );
      const cliPromptWithDesc = aiAdvisorMod.buildInstructionAdviceCliPrompt(
        {
          task: childTaskWithDesc,
          parentTask: resolvedParent,
          node: storeMod.createNode({ promptText: '帮我优化写作助手里的长句判断逻辑' }),
          targetAiToolOverride: 'claude'
        },
        childAdvisorWithDesc
      );
      assert.ok(cliPromptWithDesc.includes('专为非技术用户打造的双应用协同工作台'));
    } finally {
      process.env.HOME = prevHome;
    }
  });

  it('IT-064: Antigravity Session workspacePaths 标准化、幂等、备份往返与写作助手独立目录视野', () => {
    const task = storeMod.createEmptyTask('Antigravity 多目录任务');
    task.projectLinks = [
      { id: 'lnk_1', title: '主库', path: '/tmp/ws-alpha' },
      { id: 'lnk_2', title: '附库', path: '/tmp/ws-beta' }
    ];
    task.projectPath = '/tmp/ws-alpha';
    const agyDlg = {
      id: 'dlg_agy_1',
      sessionId: 'agy-sess-1',
      kind: 'dialog' as const,
      aiTool: 'Antigravity',
      workspacePaths: [' "/tmp/ws-alpha" ', '/tmp/ws-beta/', '/tmp/ws-alpha', '   ']
    };
    const topicDlg = {
      id: 'dlg_topic_1',
      title: '待办池',
      sessionId: '',
      kind: 'topic' as const,
      workspacePaths: ['/tmp/should-strip']
    };
    task.dialogs = [agyDlg, topicDlg];
    const step = storeMod.createNode({
      promptText: '请检查这两个仓库里的同步逻辑是否一致',
      dialogId: agyDlg.id,
      sessionId: agyDlg.sessionId
    });
    task.nodes = [step];

    const st: import('../../src/store').PlannerState = { version: 2, activeTaskId: task.id, tasks: [task] };
    assert.equal(storeMod.reconcileState(st), true);
    assert.equal(storeMod.reconcileState(st), false, 'workspacePaths reconciliation must be idempotent');
    assert.deepEqual(agyDlg.workspacePaths, ['/tmp/ws-alpha', '/tmp/ws-beta/']);
    assert.equal((topicDlg as { workspacePaths?: string[] }).workspacePaths, undefined, 'topic group must strip workspacePaths');

    // Later change task to only 1 folder -> Antigravity dialog keeps its frozen 2 folders!
    task.projectLinks = [{ id: 'lnk_1', title: '主库', path: '/tmp/ws-alpha' }];
    assert.deepEqual(storeMod.getEffectiveDialogWorkspacePaths(task, agyDlg), ['/tmp/ws-alpha', '/tmp/ws-beta/']);

    const localAdvice = aiAdvisorMod.buildLocalInstructionAdvice({
      task,
      dialog: agyDlg,
      node: step
    });
    assert.equal(localAdvice.prepContext?.boundFolderName, 'ws-alpha · ws-beta');

    const cliPrompt = aiAdvisorMod.buildInstructionAdviceCliPrompt({
      task,
      dialog: agyDlg,
      node: step
    }, localAdvice);
    assert.ok(cliPrompt.includes('本 Antigravity 对话创建时固化的权限目录：/tmp/ws-alpha、/tmp/ws-beta/'));
    assert.ok(cliPrompt.includes('与当前主题目录不同'));

    const md = storeMod.taskToMarkdown(task);
    assert.ok(md.includes('本对话权限目录（快照）'));
    assert.ok(md.includes('/tmp/ws-beta/'));

    const bundle = storeMod.createPortableBackupBundle(st);
    const parsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
    const restoredDlg = parsed.state.tasks[0].dialogs?.find((d) => d.id === agyDlg.id);
    assert.deepEqual(restoredDlg?.workspacePaths, ['/tmp/ws-alpha', '/tmp/ws-beta/']);
  });

  it('IT-066: extractSyncableUserPromptsFromLog 支持三大格式提取、自动去重、碎话标弱与附件路径分离', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const jsonl = [
      JSON.stringify({ type: 'user', message: { content: '帮我把首页顶栏的搜索按钮改成点击展开\n\n[附件路径（可直接供终端 AI 读取）]\n/tmp/existing.png' } }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '好的，已完成修改。' }] } }),
      JSON.stringify({ type: 'user', message: { content: '可以' } }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '已提交。' }] } }),
      JSON.stringify({ type: 'user', message: { content: '把右栏模块卡片的大段说明改成单行省略\n\n[附件路径（可直接供终端 AI 读取）]\n/tmp/card-shot.png' } }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '已改成单行省略。' }] } }),
      JSON.stringify({ type: 'user', message: { content: '顺手把深色主题下的边框对比度调柔和一点' } })
    ].join('\n');

    const parsed = logMod.parseDialogLogLines(jsonl, 'Claude Code');
    const cands = logMod.extractSyncableUserPromptsFromLog(parsed, [
      { id: 'node_existing_1', promptText: '帮我把首页顶栏的搜索按钮改成点击展开' }
    ]);
    assert.equal(cands.length, 4);

    assert.equal(cands[0].alreadyExists, true, '已有指令即使原文件带附件尾巴也应精准判重');
    assert.equal(cands[0].matchedNodeId, 'node_existing_1', '命中的已有指令应回传 matchedNodeId 供按真实时序锚定插回');
    assert.equal(cands[0].defaultSelected, false);

    assert.equal(cands[1].alreadyExists, false);
    assert.equal(cands[1].isTrivialReply, true, '极短口头确认应标记为短指令');
    assert.equal(cands[1].defaultSelected, true, '短指令同样承载后续分段与定论概括，应默认勾选补录');

    assert.equal(cands[2].alreadyExists, false);
    assert.equal(cands[2].isTrivialReply, false);
    assert.equal(cands[2].defaultSelected, true);
    assert.equal(cands[2].promptText, '把右栏模块卡片的大段说明改成单行省略');
    assert.deepEqual(cands[2].attachmentPaths, ['/tmp/card-shot.png']);
    assert.equal(cands[2].isAwaitingReply, false);

    assert.equal(cands[3].isAwaitingReply, true, '原文件末轮尚无 AI 回复时应标记 awaiting');
    assert.equal(cands[3].defaultSelected, true);

    // IT-068: order mismatch detection & slightly edited text diff matching
    const outOfOrderCands = logMod.extractSyncableUserPromptsFromLog(parsed, [
      { id: 'n_3', promptText: '把右栏模块卡片的大段说明改成单行省略' },
      { id: 'n_1', promptText: '帮我把首页顶栏的搜索按钮改成点击展开并去掉阴影' }
    ]);
    assert.equal(outOfOrderCands[0].alreadyExists, true);
    assert.equal(outOfOrderCands[0].matchedNodeId, 'n_1');
    assert.equal(outOfOrderCands[0].textDiffers, true, '略微改写过的已有指令应识别出 textDiffers');
    assert.equal(outOfOrderCands[2].matchedNodeId, 'n_3');
    assert.equal(outOfOrderCands[2].textDiffers, undefined, '完全一致的指令不应标为 textDiffers');
    assert.equal(
      logMod.detectDialogOrderMismatch(outOfOrderCands, ['n_3', 'n_1']),
      true,
      '软件顺序与原对话顺序相反时应检出乱序'
    );
    assert.equal(
      logMod.detectDialogOrderMismatch(outOfOrderCands, ['n_1', 'n_3']),
      false,
      '软件顺序与原对话一致时不应误报乱序'
    );
  });

  it('IT-069: AI 自动分段与缩进支持原文件语境解指代、强制最多2层缩进与窄左栏字数护栏', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const jsonl = [
      JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n内置AI功能清单现在很乱，重新定位一下\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '好的，我先把内置AI清单做成顶部常驻卡片，方案如下。' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 3, content: '<USER_REQUEST>\n[/plan](slashCommand;plan) 先按这个思路出方案\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '已生成内置AI清单改造方案，中间栏保留了常驻面板。' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 5, content: '<USER_REQUEST>\n这个也不用常驻吧，太占地方了\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 6, content: '收到，已取消中间栏常驻面板。' })
    ].join('\n');

    const parsed = logMod.parseDialogLogLines(jsonl, 'Antigravity');
    const inputs = [
      { id: 'n1', orderIndex: 1, currentTitle: '内置AI功能清单…', promptText: '内置AI功能清单现在很乱，重新定位一下', status: 'done', isSentLocked: true },
      { id: 'n2', orderIndex: 2, currentTitle: '[/plan](slashCommand;plan)…', promptText: '[/plan](slashCommand;plan) 先按这个思路出方案', status: 'done', isSentLocked: true },
      { id: 'n3', orderIndex: 3, currentTitle: '这个也不用常驻吧…', promptText: '这个也不用常驻吧，太占地方了', status: 'done', isSentLocked: true }
    ];

    const enriched = logMod.enrichOutlineNodesWithLogContext(inputs, parsed);
    assert.equal(enriched.usedLogContext, true);
    assert.ok(enriched.nodes[2].prevAssistantHint?.includes('中间栏保留了常驻面板'), '应带入前文 AI 回复以解开“这个”指代');

    const prompt = logMod.buildSessionOutlineCliPrompt({
      taskTitle: 'AI 协作规划',
      dialogLabel: '#8c0c47',
      aiTool: 'Antigravity',
      nodes: enriched.nodes
    });
    assert.ok(prompt.includes('严格最多 2 层缩进') && prompt.includes('中间栏保留了常驻面板'));

    // Simulate AI returning 3-level nesting (n3 -> n2 -> n1) and raw slashCommand markup: parser must flatten to depth 2 & sanitize
    const aiRaw = JSON.stringify({
      summary: '内置AI清单定位与降噪改造',
      sections: [{ title: '内置AI清单改版', nodeIds: ['n1', 'n2', 'n3'] }],
      items: [
        { id: 'n1', title: '重定内置AI清单定位', parentId: '' },
        { id: 'n2', title: '[/plan](slashCommand;plan) 制定改造方案', parentId: 'n1' },
        { id: 'n3', title: '取消中间栏常驻面板', parentId: 'n2' }
      ]
    });

    const plan = logMod.parseSessionOutlineAiOutput(aiRaw, enriched.nodes, { usedLogContext: true, engineLabel: 'Claude Code CLI' });
    assert.equal(plan.sections.length, 1);
    assert.equal(plan.sections[0].title, '内置AI清单改版');
    assert.equal(plan.nodes[0].parentNodeId, undefined);
    assert.equal(plan.nodes[1].parentNodeId, 'n1');
    assert.ok(!plan.nodes[1].suggestedTitle.includes('slashCommand;'), '短标题必须清洗 Antigravity slashCommand 原始标记');
    assert.equal(plan.nodes[2].parentNodeId, 'n1', '3 层嵌套必须自动压平回第 1 层父节点，严格保持最多 2 层缩进');
  });

  it('IT-071: 外送 AI 接力剪贴板智能识别可排除原 Prompt 自身并准确识别三类外部回复', () => {
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const promptSample = '【输出格式（严格只输出 1 个 JSON 对象，不要解释）】\n{"sections":[],"items":[]}';
    const hash = logMod.computeRelayPromptFingerprint(promptSample);
    assert.ok(hash.length >= 12);

    // Must NOT misidentify the prompt itself as a reply
    assert.equal(logMod.looksLikeExternalAiReply('outline', promptSample, hash), false);
    // Must detect valid outline JSON reply
    const validOutlineReply = '```json\n{"summary":"测试","sections":[{"title":"阶段一","nodeIds":["n1","n2"]}],"items":[{"id":"n1","title":"标题一","parentId":""}]}\n```';
    assert.equal(logMod.looksLikeExternalAiReply('outline', validOutlineReply, hash), true);
    assert.equal(logMod.looksLikeExternalAiReply('outline', '随便复制的一句普通文字', hash), false);

    // Writing advice reply
    assert.equal(logMod.looksLikeExternalAiReply('writing_advice', '{"summary":"指令清晰，可直接发送"}', hash), true);
  });

  it('IT-072: 目录整理补全确认轮后续交付上下文、支持短前缀定位日志并解析结果注记 outcomeNote', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const coreMod = require('../../src/plannerCore') as typeof import('../../src/plannerCore');

    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-outline-ctx-'));
    try {
      const agyLogsDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', 'e7b6f14d-50ff-4bf0-b1d8-9d59c253c048', '.system_generated', 'logs');
      fs.mkdirSync(agyLogsDir, { recursive: true });
      const transcriptPath = path.join(agyLogsDir, 'transcript.jsonl');
      const jsonl = [
        JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n这个分类会不会太严格反而影响体验？\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '会。边界写死会导致日常微调卡顿。建议改成主责分明 + 跨界弹性软边界。' }),
        JSON.stringify({ type: 'USER_INPUT', step_index: 3, content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '已按主责隔离 + 跨界弹性配置好 AGENTS.md 与两个角色文件。' })
      ].join('\n');
      fs.writeFileSync(transcriptPath, jsonl, 'utf8');

      // 6-char short prefix should locate the full UUID Antigravity transcript
      const matched = coreMod.findLocalDialogLogFile('e7b6f1', 'Antigravity', tmpHome, true);
      assert.ok(matched && matched.filePath === transcriptPath, '6 位前缀应能定位 Antigravity 原对话文件');

      const parsed = logMod.parseDialogLogLines(jsonl, 'Antigravity');
      const enriched = logMod.enrichOutlineNodesWithLogContext(
        [
          {
            id: 'n1',
            orderIndex: 1,
            currentTitle: '这个分类会不会太严格…',
            promptText: '这个分类会不会太严格反而影响体验？',
            status: 'done',
            isSentLocked: true
          }
        ],
        parsed
      );
      assert.equal(enriched.usedLogContext, true);
      assert.ok(enriched.nodes[0].followUpOutcomeHint?.includes('AGENTS.md'), '跳过确认轮“可以”后的最终交付结果必须透传给目录整理');
      assert.ok(enriched.logDigest?.includes('AGENTS.md'), '应生成压缩实录 logDigest 补全全局脉络');

      const prompt = logMod.buildSessionOutlineCliPrompt({
        taskTitle: '求职审阅工具',
        dialogLabel: '#e7b6f1',
        aiTool: 'Antigravity',
        nodes: enriched.nodes,
        logDigest: enriched.logDigest,
        existingContextSummary: '已接入简历阶段并完成双 Agent 软边界拆分'
      });
      assert.ok(
        prompt.includes('完整对话压缩实录') &&
          prompt.includes('确认后最终落地结果') &&
          prompt.includes('由指令从 AI 与资料中引出的信息/定论概括') &&
          prompt.includes('已接入简历阶段')
      );

      const plan = logMod.parseSessionOutlineAiOutput(
        JSON.stringify({
          summary: '接入简历阶段并建双Agent配置',
          sections: [{ title: '双AI角色分工', nodeIds: ['n1'] }],
          items: [
            {
              id: 'n1',
              title: '改用软边界并建双Agent配置',
              outcomeNote: '已生成 AGENTS.md 与双角色文件，支持 @ 临时跨界',
              parentId: ''
            }
          ]
        }),
        enriched.nodes,
        { usedLogContext: true, engineLabel: 'Claude Code CLI' }
      );
      assert.equal(plan.summary, '接入简历阶段并建双Agent配置');
      assert.equal(plan.nodes[0].suggestedTitle, '改用软边界并建双Agent配置');
      assert.equal(plan.nodes[0].outcomeNote, '已生成 AGENTS.md 与双角色文件，支持 @ 临时跨界');
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-077: 一级待办上限默认3个、有归属子项与已完结/Session不计入且设置项可无损持久化', async () => {
    const dir = makeTempDir('acp-todolimit-');
    const storagePath = path.join(dir, 'planner-state.json');
    const t = storeMod.createEmptyTask('防囤积待办测试', 'topic');
    const poolDlg = t.dialogs![0];
    const sessDlg = { id: storeMod.uid('dlg'), sessionId: 's-1', isNew: false, kind: 'dialog' as const };
    const archivedTopicDlg = { id: storeMod.uid('dlg'), title: '已归档待办', sessionId: '', isNew: false, kind: 'topic' as const, archived: true };
    t.dialogs!.push(sessDlg, archivedTopicDlg);

    const n1 = t.nodes[0]; // active level-1 todo #1
    const n2 = storeMod.createNode({ title: '一级待办2', dialogId: poolDlg.id, status: 'draft' });
    const n3 = storeMod.createNode({ title: '一级待办3', dialogId: poolDlg.id, status: 'waiting' });
    const n1Child = storeMod.createNode({ title: '子待办1.1', dialogId: poolDlg.id, parentId: n1.id, status: 'draft' });
    const nDone = storeMod.createNode({ title: '已完结一级待办', dialogId: poolDlg.id, status: 'done' });
    const nSess = storeMod.createNode({ title: 'Session内指令', dialogId: sessDlg.id, sessionId: 's-1', status: 'draft' });
    const nArchived = storeMod.createNode({ title: '归档分组内待办', dialogId: archivedTopicDlg.id, status: 'draft' });
    t.nodes.push(n2, n3, n1Child, nDone, nSess, nArchived);

    const state: import('../../src/store').PlannerState = { version: 2, activeTaskId: t.id, tasks: [t] };
    assert.equal(storeMod.resolveMaxTopLevelTodos(state), 3);

    const statusAt3 = storeMod.getTopLevelTodoLimitStatus(t, state, 1);
    assert.equal(statusAt3.count, 3);
    assert.equal(statusAt3.isAtLimit, true);
    assert.equal(statusAt3.wouldExceed, true);
    assert.deepEqual(
      statusAt3.activeTopLevelNodes.map((n) => n.id).sort(),
      [n1.id, n2.id, n3.id].sort(),
      '只有未归档待办池内未完成的一级待办计入上限，子待办/已完结/Session/已归档均不计入'
    );

    // Completing 1 active todo immediately frees a slot
    n2.status = 'done';
    const statusAt2 = storeMod.getTopLevelTodoLimitStatus(t, state, 1);
    assert.equal(statusAt2.count, 2);
    assert.equal(statusAt2.isAtLimit, false);
    assert.equal(statusAt2.wouldExceed, false);

    // Custom setting (0 = unlimited, 5 = custom) survives setState, reconcileState & backup roundtrip
    state.maxTopLevelTodos = 5;
    storeMod.reconcileState(state);
    assert.equal(storeMod.resolveMaxTopLevelTodos(state), 5);
    const storeA = new storeMod.PlannerStore(createMockExtensionContext(), storagePath);
    await storeA.setState(state);
    assert.equal(storeA.getState().maxTopLevelTodos, 5);
    const bundle = storeA.exportBackupBundle();
    const storeB = new storeMod.PlannerStore(createMockExtensionContext(), path.join(dir, 'restore.json'));
    const imported = await storeB.importBackupText(JSON.stringify(bundle), 'replace');
    assert.equal(imported.summary.taskCount, 1);
    assert.equal(storeB.getState().maxTopLevelTodos, 5);

    state.maxTopLevelTodos = 0;
    assert.equal(storeMod.resolveMaxTopLevelTodos(state), 0);
    assert.equal(storeMod.getTopLevelTodoLimitStatus(t, state, 1).wouldExceed, false);
  });

  it('IT-080: reconcileState clears cross-group parentId leftovers and export omits explicit origin note', () => {
    const t = storeMod.createEmptyTask('跨组父节点清理测试', 'topic');
    const poolDlg = t.dialogs![0];
    const sessDlg = { id: storeMod.uid('dlg'), title: '来源Session', sessionId: 'sess-src', isNew: false, kind: 'dialog' as const };
    t.dialogs!.push(sessDlg);

    const sessParent = storeMod.createNode({ id: 'n_sess_parent', title: 'Session父节点', dialogId: sessDlg.id, sessionId: 'sess-src' });
    const sessChild = storeMod.createNode({ id: 'n_sess_child', title: 'Session同组子节点', dialogId: sessDlg.id, sessionId: 'sess-src', parentId: sessParent.id });
    const movedTodo = storeMod.createNode({ id: 'n_moved_todo', title: '移入待办池的原子节点', dialogId: poolDlg.id, parentId: sessParent.id });
    t.nodes = [movedTodo, sessParent, sessChild];

    const state: import('../../src/store').PlannerState = { version: 2, activeTaskId: t.id, tasks: [t] };
    const mutated = storeMod.reconcileState(state);
    assert.equal(mutated, true);
    assert.equal(movedTodo.parentId, '', 'cross-group parentId should be cleared on reconcile');
    assert.equal(sessChild.parentId, sessParent.id, 'same-group parentId must remain intact');

    const md = storeMod.taskToMarkdown(t, undefined, [t]);
    assert.ok(!md.includes('⤴ 源自：'), 'exported markdown should no longer include legacy cross-origin note');
    assert.ok(!md.includes('来源引用'), 'exported markdown should no longer include legacy origin reference line');
  });

  it('IT-085: listRecentAntigravitySessionsForProjects reads Antigravity sessionName from annotations/*.pbtxt', () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-agy-name-'));
    try {
      const repoDir = path.join(tmpHome, 'workspace', 'demo-app');
      fs.mkdirSync(repoDir, { recursive: true });
      const sid = '14677a5e-9083-4e08-af89-708128d43c67';
      const transcriptDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs');
      fs.mkdirSync(transcriptDir, { recursive: true });
      fs.writeFileSync(
        path.join(transcriptDir, 'transcript.jsonl'),
        [
          JSON.stringify({ type: 'user', content: `Active Workspaces:\n- ${repoDir}\n\n请帮我排查这个界面问题` }),
          JSON.stringify({ type: 'assistant', content: '好的，我来排查。' })
        ].join('\n'),
        'utf8'
      );
      const annDir = path.join(tmpHome, '.gemini', 'antigravity', 'annotations');
      fs.mkdirSync(annDir, { recursive: true });
      fs.writeFileSync(
        path.join(annDir, `${sid}.pbtxt`),
        'title:"AI Collab Planner 待办提醒残留"  last_user_view_time:{seconds:1796351823  nanos:141000000}\n',
        'utf8'
      );
      const { execFileSync } = require('child_process') as typeof import('child_process');
      const nowIso = new Date().toISOString();
      const sql = [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
        'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
        `INSERT INTO conversation_summaries VALUES ('${sid}', '', '', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '', '${nowIso}', 'proj-demo');`
      ].join('\n');
      execFileSync('sqlite3', [path.join(tmpHome, '.gemini', 'antigravity', 'conversation_summaries.db')], {
        input: sql,
        encoding: 'utf8'
      });

      const dialogReaderMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
      const sessions = dialogReaderMod.listRecentAntigravitySessionsForProjects(['proj-demo'], {
        homeDir: tmpHome,
        limit: 10
      });
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].aiTool, 'Antigravity');
      assert.equal(sessions[0].sessionId, sid);
      assert.equal(sessions[0].sessionName, 'AI Collab Planner 待办提醒残留');
      assert.equal(sessions[0].matchesTaskDir, true);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-152: listRecentAntigravitySessionsForProjects filters archived/side-chat/CLI sessions and exposes runState/roundCount', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { execFileSync } = require('child_process') as typeof import('child_process');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const dialogReaderMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-it152-'));
    try {
      const repoDir = path.join(tmpHome, 'workspace', 'demo-app');
      fs.mkdirSync(repoDir, { recursive: true });
      const now = Date.now();

      const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
      const annDir = path.join(agyDir, 'annotations');
      fs.mkdirSync(annDir, { recursive: true });
      const sidActive = '11111111-1111-4111-8111-111111111111';
      const sidArchived = '22222222-2222-4222-8222-222222222222';
      const sidSideChat = '33333333-3333-4333-8333-333333333333';
      const sidChild = '44444444-4444-4444-8444-444444444444';
      const sidCli = '55555555-5555-4555-8555-555555555555';
      const sidAutoBg = '66666666-6666-4666-8666-666666666666';
      const agyRows: Array<[string, string, string, number, string, string, string]> = [
        // sid, title, preview, stepCount, status, source, projectId
        [sidActive, '活跃 Antigravity 会话', '活跃首句', 4, 'CASCADE_RUN_STATUS_RUNNING', '', 'proj-demo'],
        [sidArchived, '已归档 Antigravity 会话', '归档首句', 2, 'CASCADE_RUN_STATUS_IDLE', '', 'proj-demo'],
        [sidSideChat, '侧边提问', '侧边首句', 1, 'CASCADE_RUN_STATUS_IDLE', '', 'proj-demo'],
        [sidChild, '子对话', '子对话首句', 1, 'CASCADE_RUN_STATUS_IDLE', '', 'proj-demo'],
        [sidCli, 'CLI 批跑', 'CLI 首句', 3, 'CASCADE_RUN_STATUS_IDLE', 'CORTEX_TRAJECTORY_SOURCE_CLI', 'proj-demo'],
        [sidAutoBg, '', '', 1, 'CASCADE_RUN_STATUS_IDLE', '', 'proj-demo']
      ];
      for (const [sid, title] of agyRows) {
        const logDir = path.join(agyDir, 'brain', sid, '.system_generated', 'logs');
        fs.mkdirSync(logDir, { recursive: true });
        fs.writeFileSync(
          path.join(logDir, 'transcript.jsonl'),
          [
            JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: `<USER_REQUEST>\nActive Workspaces:\n- ${repoDir}\n\n${title || '自动后台'}\n</USER_REQUEST>` }),
            JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '已处理' })
          ].join('\n'),
          'utf8'
        );
        // 归档会话不写 pbtxt，走 conversations_fts 的归档判定；自动后台会话也不写，便于按无标题识别
        if (title && sid !== sidArchived) fs.writeFileSync(path.join(annDir, `${sid}.pbtxt`), `title:"${title}"\n`, 'utf8');
      }

      const repoUriJson = JSON.stringify([`file://${repoDir}`]);
      const dbSql = [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL, project_id text NOT NULL DEFAULT "");',
        'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
        'CREATE TABLE conversation_parents (conversation_id text PRIMARY KEY, parent_id text NOT NULL);',
        ...agyRows.map(([sid, title, preview, step, status, source, projectId], idx) => {
          const ts = new Date(now - 1000 * (idx + 1)).toISOString();
          const parent = sid === sidChild ? sidActive : '';
          return `INSERT INTO conversation_summaries VALUES ('${sid}', '${title}', '${preview}', ${step}, '${ts}', '${repoUriJson}', '${status}', '${source}', '${parent}', '${ts}', '${projectId}');`;
        }),
        `INSERT INTO conversations_fts VALUES ('${sidArchived}', 1);`,
        `INSERT INTO conversations_fts VALUES ('${sidActive}', 0);`,
        `INSERT INTO conversation_parents VALUES ('${sidSideChat}', '${sidActive}');`
      ].join('\n');
      execFileSync('sqlite3', [path.join(agyDir, 'conversation_summaries.db')], { input: dbSql, encoding: 'utf8' });

      const sessions = dialogReaderMod.listRecentAntigravitySessionsForProjects(['proj-demo'], {
        homeDir: tmpHome,
        limit: 50
      });
      const bySid = new Map(sessions.map((s) => [s.sessionId, s]));
      for (const excluded of [sidArchived, sidSideChat, sidChild, sidCli, sidAutoBg]) {
        assert.equal(bySid.has(excluded), false, `session ${excluded} must be excluded from recommendations`);
      }
      assert.equal(bySid.get(sidActive)?.clientRunState, 'running');
      assert.equal(bySid.get(sidActive)?.roundCount, 4);
      assert.equal(sessions.every((s) => s.matchesTaskDir), true, 'all recommendations belong to the bound project');
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-088: readClientSessionLiveStatus returns sessionName, archive state, active time & unsynced prompt count', () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-live-status-'));
    try {
      const dialogReaderMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');

      // 1. Antigravity session with pbtxt title + 2 user prompts (1 already synced)
      const agySid = '99887766-1122-4433-8899-aabbccddeeff';
      const agyDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', agySid, '.system_generated', 'logs');
      fs.mkdirSync(agyDir, { recursive: true });
      fs.writeFileSync(
        path.join(agyDir, 'transcript.jsonl'),
        [
          JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n第一轮已收录的指令内容\n</USER_REQUEST>' }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '收到，已完成第一轮。' }),
          JSON.stringify({ type: 'USER_INPUT', step_index: 3, content: '<USER_REQUEST>\n第二轮尚未补录的新指令内容\n</USER_REQUEST>' }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '好的，已完成第二轮。' })
        ].join('\n'),
        'utf8'
      );
      const annDir = path.join(tmpHome, '.gemini', 'antigravity', 'annotations');
      fs.mkdirSync(annDir, { recursive: true });
      fs.writeFileSync(path.join(annDir, `${agySid}.pbtxt`), 'title:"实时状态检测测试"\n', 'utf8');

      const agyRes = dialogReaderMod.readClientSessionLiveStatus({
        sessionId: agySid,
        aiTool: 'Antigravity',
        existingPromptTexts: ['第一轮已收录的指令内容'],
        homeDir: tmpHome
      });
      assert.equal(agyRes.found, true);
      assert.equal(agyRes.sessionName, '实时状态检测测试');
      assert.ok((agyRes.lastActiveAtMs || 0) > 0);
      assert.equal(agyRes.unsyncedPromptCount, 1);

      // 2. Codex session in archived_sessions -> clientArchived = true
      const codexSid = 'codex-arch-001';
      const codexArchDir = path.join(tmpHome, '.codex', 'archived_sessions');
      fs.mkdirSync(codexArchDir, { recursive: true });
      const codexFile = path.join(codexArchDir, `rollout-2026-12-04-${codexSid}.jsonl`);
      fs.writeFileSync(
        codexFile,
        [
          JSON.stringify({ type: 'session_meta', payload: { id: codexSid, cwd: '/tmp/repo' } }),
          JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '归档会话的第一条指令' }] } })
        ].join('\n'),
        'utf8'
      );
      const codexRes = dialogReaderMod.readClientSessionLiveStatus({
        sessionId: codexSid,
        aiTool: 'Codex',
        logFilePath: codexFile,
        existingPromptTexts: ['归档会话的第一条指令'],
        homeDir: tmpHome
      });
      assert.equal(codexRes.found, true);
      assert.equal(codexRes.clientArchived, true);
      assert.equal(codexRes.unsyncedPromptCount, 0);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-093: globalSkillUsageNotes 归一化严格幂等，且 deep-study prompt 与 parseSkillDeepStudyOutput 正常工作', () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-unit-it093-'));
    try {
      const task = storeMod.createEmptyTask('规则测试主题');
      task.aiConfig = {
        skillUsageNotes: {
          'builtin:plan': '本主题专属规划规定'
        }
      };
      const st: any = {
        version: 2,
        activeTaskId: task.id,
        tasks: [task],
        globalSkillUsageNotes: {
          'builtin:plan': '通用规划规定',
          'builtin:grill-me': '需求边界拿不准时用它；简单微调不用'
        }
      };
      const mutated1 = storeMod.reconcileState(st);
      // first pass sets tagSchema if missing; second pass must be strictly idempotent
      const mutated2 = storeMod.reconcileState(st);
      assert.equal(mutated2, false, 'globalSkillUsageNotes must remain strictly idempotent');
      assert.equal(st.globalSkillUsageNotes['builtin:grill-me'], '需求边界拿不准时用它；简单微调不用');

      const node = storeMod.createNode({ promptText: '帮我加个新功能' });
      const advice = aiAdvisorMod.buildLocalInstructionAdvice({
        task,
        node,
        targetAiToolOverride: 'antigravity',
        globalSkillUsageNotes: st.globalSkillUsageNotes
      });
      const planCmd = (advice.catalogCommands || []).find((c: any) => c.id === 'plan');
      const grillCmd = (advice.catalogCommands || []).find((c: any) => c.id === 'grill-me');
      assert.equal(planCmd?.usageNote, '本主题专属规划规定', 'topic note must override global note');
      assert.equal(planCmd?.usageNoteSource, 'custom');
      assert.equal(grillCmd?.usageNote, '需求边界拿不准时用它；简单微调不用', 'builtin without topic note must inherit global note');
      assert.equal(grillCmd?.usageNoteSource, 'global');

      const studyPrompt = aiAdvisorMod.buildSkillDeepStudyPrompt({
        itemKey: 'skill:agy:global:my-rule:/tmp/SKILL.md',
        itemName: 'my-rule',
        trigger: '/my-rule',
        rawContent: 'Use when designing a new UI layout from scratch.'
      });
      assert.ok(studyPrompt.includes('Use when designing a new UI layout from scratch.'));
      const parsed = aiAdvisorMod.parseSkillDeepStudyOutput(
        '```json\n{"usageNote":"新建页面拿不准排版时点它；只改文字别点；用前写清目标用户"}\n```'
      );
      assert.equal(parsed.usageNote, '新建页面拿不准排版时点它；只改文字别点；用前写清目标用户');
      assert.equal(typeof mutated1, 'boolean');
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-094: extractSyncableUserPromptsFromLog 严格一对一匹配不复用节点、合并 AGY 重试同 step_index，并支持短确认轮第三人称目录 Prompt', () => {
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const jsonl = [
      JSON.stringify({ type: 'USER_INPUT', step_index: 1, created_at: '2026-12-03T07:10:00Z', content: '<USER_REQUEST>\n帮我梳理事实库提纯方案\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '建议拆成手稿区与事实库两层。' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 3, created_at: '2026-12-03T07:12:00Z', content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 4, content: '已落地事实库两层目录与索引脚本。' }),
      // AGY error retry at identical step_index=5 without assistant output in between
      JSON.stringify({ type: 'USER_INPUT', step_index: 5, created_at: '2026-12-03T07:15:00Z', content: '<USER_REQUEST>\n再看看批注审阅逻辑\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'ERROR_MESSAGE', step_index: 6, content: 'network error' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 5, created_at: '2026-12-03T07:15:30Z', content: '<USER_REQUEST>\n再看看批注审阅逻辑\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 7, content: '建议改为 AI 直读批注并生成修改方案。' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 8, created_at: '2026-12-03T07:18:00Z', content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 9, content: '已取消 workbench 角色并改为直读批注。' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 10, created_at: '2026-12-03T07:20:00Z', content: '<USER_REQUEST>\n可以\n</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 11, content: '已完成时间线视图优化。' })
    ].join('\n');

    const parsed = logMod.parseDialogLogLines(jsonl, 'Antigravity');
    const userTurns = parsed.turns.filter((t) => t.role === 'user');
    assert.equal(userTurns.length, 5, 'AGY error retry with same step_index must collapse to 5 real user turns');

    // Only 1 of the 3 "可以" turns exists in sidebar (turn #2), plus turns #1 and #3
    const existing = [
      { id: 'n_1', promptText: '帮我梳理事实库提纯方案' },
      { id: 'n_2', promptText: '可以' },
      { id: 'n_3', promptText: '再看看批注审阅逻辑' }
    ];
    const cands = logMod.extractSyncableUserPromptsFromLog(parsed, existing);
    assert.equal(cands.length, 5);
    assert.equal(cands[0].matchedNodeId, 'n_1');
    assert.equal(cands[1].matchedNodeId, 'n_2');
    assert.equal(cands[2].matchedNodeId, 'n_3');
    assert.equal(cands[3].alreadyExists, false, 'second "可以" must NOT reuse n_2');
    assert.equal(cands[3].matchedNodeId, undefined);
    assert.equal(cands[3].isTrivialReply, true);
    assert.equal(cands[4].alreadyExists, false, 'third "可以" must NOT reuse n_2');
    assert.equal(cands[4].matchedNodeId, undefined);
    assert.equal(
      logMod.detectDialogOrderMismatch(cands, ['n_1', 'n_2', 'n_3']),
      false,
      '1-to-1 matching must NOT falsely trigger order mismatch on repeated short replies'
    );

    // When "可以" IS included in outline inputs, prompt highlights short-confirmation & third-person narrative framing
    const enriched = logMod.enrichOutlineNodesWithLogContext(
      [
        { id: 'n_1', orderIndex: 1, currentTitle: '事实库提纯', promptText: '帮我梳理事实库提纯方案', status: 'done', isSentLocked: true },
        { id: 'n_2', orderIndex: 2, currentTitle: '可以', promptText: '可以', status: 'done', isSentLocked: true }
      ],
      parsed
    );
    assert.equal(enriched.nodes[0].followUpOutcomeHint, undefined, 'when "可以" has its own outline node, its outcome belongs to n_2 rather than duplicating onto n_1');
    assert.ok(enriched.nodes[1].prevAssistantHint?.includes('两层'));
    assert.ok(enriched.nodes[1].nextAssistantHint?.includes('索引脚本'));
    const prompt = logMod.buildSessionOutlineCliPrompt({
      taskTitle: '事实库整理',
      dialogLabel: '#35557a',
      aiTool: 'Antigravity',
      nodes: enriched.nodes
    });
    assert.ok(prompt.includes('不在现场的第三者') && prompt.includes('短确认/衔接轮'));

    // Verify file:// URI noise collapsing & 28k digest budget preserves mid-conversation turns
    const longMidTurns = Array.from({ length: 16 }, (_, idx) => [
      JSON.stringify({ type: 'USER_INPUT', step_index: idx * 2 + 1, content: `<USER_REQUEST>\n第 ${idx + 1} 轮需求：调整 [规则${idx + 1}.md](file:///Users/demo/very/long/workspace/path/to/rule-${idx + 1}.md)\n</USER_REQUEST>` }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: idx * 2 + 2, content: `第 ${idx + 1} 轮已更新 [规则${idx + 1}.md](file:///Users/demo/very/long/workspace/path/to/rule-${idx + 1}.md)：` + '补充了清晰的三人称说明与边界规则。'.repeat(20) })
    ]).flat().join('\n');
    const parsedLong = logMod.parseDialogLogLines(longMidTurns, 'Antigravity');
    const longInputs = parsedLong.turns
      .filter((t) => t.role === 'user')
      .map((t, i) => ({ id: `ln_${i + 1}`, orderIndex: i + 1, currentTitle: t.text.slice(0, 12), promptText: t.text, status: 'done' as const, isSentLocked: true }));
    const enrichedLong = logMod.enrichOutlineNodesWithLogContext(longInputs, parsedLong);
    assert.ok(enrichedLong.nodes[0].nextAssistantHint?.includes('规则1.md') && !enrichedLong.nodes[0].nextAssistantHint?.includes('file:///'), 'hint must collapse long file:// URIs to clean labels');
    assert.ok(enrichedLong.logDigest && !enrichedLong.logDigest.includes('中间共省略'), '16-turn conversation must NOT drop middle turns under 28k digest budget');
  });

  it('IT-111: 自动目录 Prompt 引导自然大白话、原样保留专名、小对话默认不分段且放宽校验截断上限', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const nodes = [
      { id: 'n1', orderIndex: 1, currentTitle: '排查 ui-design-rules', promptText: 'ui-design-rules 这个 skill 用了这么多次到底有没有用？', status: 'done', isSentLocked: true },
      { id: 'n2', orderIndex: 2, currentTitle: '按你的建议来', promptText: '按你的建议来', status: 'done', isSentLocked: true },
      { id: 'n3', orderIndex: 3, currentTitle: '全局也一起改', promptText: '全局也一起改', status: 'done', isSentLocked: true }
    ];

    const prompt = logMod.buildSessionOutlineCliPrompt({
      taskTitle: 'ai-collab-planner',
      dialogLabel: 'ui-design-rules 效果排查',
      aiTool: 'Antigravity',
      nodes
    });

    assert.ok(prompt.includes('空数组 `[]`'), '3 条以内小对话必须引导默认不分段');
    assert.ok(prompt.includes('原样保留') && prompt.includes('严禁公文电报体'), '必须明确原样保留用户专名并禁用公文电报体');

    const aiRaw = JSON.stringify({
      summary: '排查 ui-design-rules 效果并补全项目与全局规范',
      sections: [],
      items: [
        {
          id: 'n1',
          title: '分析 ui-design-rules 效果：仅局部减法管用',
          outcomeNote: '对比历史记录发现局部减法有效，但平时新增入口缺少防乱把关',
          parentId: ''
        },
        {
          id: 'n2',
          title: '按建议先补全项目 GEMINI.md 规范',
          outcomeNote: '补充新建入口前先查重，以及大改主流程前先用大白话对齐两项要求',
          parentId: 'n1'
        },
        {
          id: 'n3',
          title: '同步补全全局 ui-design-rules 规范',
          outcomeNote: '区分从零新建与已有产品改版、加查重防呆，并禁止汇报夹带代码细节',
          parentId: 'n1'
        }
      ]
    });

    const plan = logMod.parseSessionOutlineAiOutput(aiRaw, nodes, {
      usedLogContext: true,
      engineLabel: 'Claude Code CLI'
    });
    assert.equal(plan.sections.length, 0);
    assert.equal(plan.summary, '排查 ui-design-rules 效果并补全项目与全局规范');
    assert.equal(plan.nodes[0].suggestedTitle, '分析 ui-design-rules 效果：仅局部减法管用');
    assert.equal(plan.nodes[0].sectionIndex, -1);
    assert.equal(plan.nodes[1].parentNodeId, 'n1');
    assert.equal(plan.nodes[2].suggestedTitle, '同步补全全局 ui-design-rules 规范');
    assert.ok(plan.nodes[2].outcomeNote && !plan.nodes[2].outcomeNote.endsWith('…'));

    // Pure-Chinese >24 chars must clamp cleanly at 24 CJK widths
    const longCjkRaw = JSON.stringify({
      summary: '一二三四五六七八九十一二三四五六七八九十一二三四五六七八',
      sections: [],
      items: [
        { id: 'n1', title: '一二三四五六七八九十一二三四五六七八九十一二三四五六', parentId: '' }
      ]
    });
    const clampedPlan = logMod.parseSessionOutlineAiOutput(longCjkRaw, [nodes[0]], {
      usedLogContext: false,
      engineLabel: 'Claude Code CLI'
    });
    assert.equal(clampedPlan.summary, '一二三四五六七八九十一二三四五六七八九十一二三四…');
    assert.equal(clampedPlan.nodes[0].suggestedTitle, '一二三四五六七八九十一二三四五六七八九十一二三四…');

    // Leading quantities like "8 份对话..." must NOT be stripped, while actual list prefixes "1. " still strip cleanly
    const numRaw = JSON.stringify({
      summary: '8 份对话核对后更新规矩',
      sections: [],
      items: [
        { id: 'n1', title: '8 份对话核对完，拟定 3 条 GEMINI 新规矩', parentId: '' },
        { id: 'n2', title: '1. 保留列表序号清洗能力', parentId: 'n1' }
      ]
    });
    const numPlan = logMod.parseSessionOutlineAiOutput(numRaw, [nodes[0], nodes[1]], {
      usedLogContext: false,
      engineLabel: 'Claude Code CLI'
    });
    assert.equal(numPlan.summary, '8 份对话核对后更新规矩');
    assert.equal(numPlan.nodes[0].suggestedTitle, '8 份对话核对完，拟定 3 条 GEMINI 新规矩');
    assert.equal(numPlan.nodes[1].suggestedTitle, '保留列表序号清洗能力');
  });

  it('IT-116: resolveAdvisorTargetClient cleanly honors node.aiTool on topic todos, avoids silent claude hijack on multi-tool snapshots, and detects unique project tools', () => {
    const storeMod = require('../../src/store') as typeof import('../../src/store');
    const aiAdvisorMod = require('../../src/aiCommandAdvisor') as typeof import('../../src/aiCommandAdvisor');

    const task = storeMod.createEmptyTask('多客户端客户端隔离验证', 'topic');
    const multiSnap: import('../../src/store').AiConfigScanSnapshot = {
      scannedAt: Date.now(),
      includeGlobal: true,
      scannedPaths: ['/tmp/repo-multi'],
      dirDetections: [],
      tools: [
        {
          tool: 'claude',
          label: 'Claude Code',
          configured: true,
          scopes: ['project', 'global'],
          activeRuleCount: 1,
          activeSkillCount: 1,
          activeHookCount: 0,
          activeMcpCount: 0,
          shelvedCount: 0
        },
        {
          tool: 'antigravity',
          label: 'Antigravity (agy)',
          configured: true,
          scopes: ['project', 'global'],
          activeRuleCount: 1,
          activeSkillCount: 1,
          activeHookCount: 0,
          activeMcpCount: 0,
          shelvedCount: 0
        }
      ],
      skills: [
        {
          key: 'claude:skill:c1',
          tool: 'claude',
          toolLabel: 'Claude Code',
          scope: 'project',
          name: 'claude-only-skill',
          description: 'Claude 专属调试技能',
          triggerHint: '输入 /claude-only-skill 触发',
          slashCommand: '/claude-only-skill',
          filePath: '/tmp/repo-multi/.claude/skills/c1/SKILL.md',
          sourcePath: '/tmp/repo-multi',
          kind: 'skill',
          status: 'active'
        },
        {
          key: 'agy:skill:a1',
          tool: 'antigravity',
          toolLabel: 'Antigravity (agy)',
          scope: 'project',
          name: 'agy-only-skill',
          description: 'Antigravity 专属设计技能',
          triggerHint: '输入 [agy-only-skill](slashCommand;agy-only-skill) 触发',
          slashCommand: '/agy-only-skill',
          filePath: '/tmp/repo-multi/.agents/skills/a1/SKILL.md',
          sourcePath: '/tmp/repo-multi',
          kind: 'skill',
          status: 'active'
        }
      ],
      artifacts: [],
      projectHighlights: []
    };
    task.aiConfig = { snapshot: multiSnap };
    const topicDlg: import('../../src/store').PlanDialog = { id: 'dlg_topic', title: '待办池', kind: 'topic', sessionId: '' };
    const unassignedTodo = storeMod.createNode({ promptText: '帮我梳理多页面优化计划', dialogId: topicDlg.id });

    // 1. 全软件聚焦 Antigravity：旧多客户端快照下也统一解析为 antigravity，并过滤掉其他客户端 Skill
    const agyRes = aiAdvisorMod.resolveAdvisorTargetClient(task, topicDlg, unassignedTodo);
    assert.equal(agyRes.kind, 'antigravity');
    const agyAdvice = aiAdvisorMod.buildLocalInstructionAdvice({ task, dialog: topicDlg, node: unassignedTodo });
    assert.equal(agyAdvice.targetClientKind, 'antigravity');
    const skillNames = (agyAdvice.catalogSkills || []).map((s) => s.skillName);
    assert.ok(skillNames.includes('agy-only-skill'), 'must include Antigravity skill');
    assert.ok(!skillNames.includes('claude-only-skill'), 'must exclude non-Antigravity skills even on legacy snapshots');

    // 2. Legacy node.aiTool or explicit override still resolves cleanly to Antigravity
    const legacyTodo = storeMod.createNode({ promptText: '整理登录页排版', dialogId: topicDlg.id, aiTool: 'Claude Code' });
    const legacyAdvice = aiAdvisorMod.buildLocalInstructionAdvice({ task, dialog: topicDlg, node: legacyTodo, targetAiToolOverride: 'codex' });
    assert.equal(legacyAdvice.targetClientKind, 'antigravity');
    assert.ok(legacyAdvice.catalogSkills?.some((s) => s.skillName === 'agy-only-skill'));
    assert.ok(!legacyAdvice.catalogSkills?.some((s) => s.skillName === 'claude-only-skill'));

    // 3. Child task inherits parentTask snapshot when child lacks own snapshot
    const singleProjTask = storeMod.createEmptyTask('纯 Antigravity 项目', 'topic');
    singleProjTask.aiConfig = { snapshot: multiSnap };
    const childTask = storeMod.createEmptyTask('子主题', 'topic');
    childTask.parentTaskId = singleProjTask.id;
    const childRes = aiAdvisorMod.resolveAdvisorTargetClient(childTask, topicDlg, unassignedTodo, undefined, singleProjTask);
    assert.equal(childRes.kind, 'antigravity');
  });

  it('IT-117: readSidebarDialogsLiveMeta 批量读取 Session 活跃态、未补录数与各需求条最近 AI 回复时间戳', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-sidebar-meta-'));
    try {
      const sid = 'sess-117-demo';
      const logDir = path.join(tmpHome, '.gemini', 'antigravity', 'brain', sid, '.system_generated', 'logs');
      fs.mkdirSync(logDir, { recursive: true });
      const t1User = '2026-12-06T06:00:00Z';
      const t1Reply = '2026-12-06T06:05:00Z';
      const t2User = '2026-12-06T07:00:00Z';
      const t2Reply = '2026-12-06T07:10:00Z';
      const t3Unsynced = '2026-12-06T08:00:00Z';
      const logPath = path.join(logDir, 'transcript.jsonl');
      fs.writeFileSync(
        logPath,
        [
          JSON.stringify({ type: 'USER_INPUT', step_index: 0, created_at: t1User, content: '<USER_REQUEST>\n排查登录态丢失\n</USER_REQUEST>' }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 1, created_at: t1Reply, content: '已修复 Cookie 过期逻辑。' }),
          JSON.stringify({ type: 'USER_INPUT', step_index: 2, created_at: t2User, content: '<USER_REQUEST>\n按你的建议来\n</USER_REQUEST>' }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 3, created_at: t2Reply, content: '已补充测试并落地。' }),
          JSON.stringify({ type: 'USER_INPUT', step_index: 4, created_at: t3Unsynced, content: '<USER_REQUEST>\n再顺便看下日志报错\n</USER_REQUEST>' })
        ].join('\n'),
        'utf8'
      );

      const metaMap = logMod.readSidebarDialogsLiveMeta({
        homeDir: tmpHome,
        dialogs: [
          {
            dialogId: 'dlg_117',
            sessionId: sid,
            aiTool: 'Antigravity',
            logFilePath: logPath,
            nodes: [
              { id: 'n_1', promptText: '排查登录态丢失', title: '修复 Cookie 过期' }
            ]
          }
        ]
      });

      const meta = metaMap.dlg_117;
      assert.ok(meta && meta.found, 'should find local transcript');
      assert.equal(meta.unsyncedPromptCount, 2, 'should detect 2 unsynced user turns (t2User + t3Unsynced)');
      assert.equal(meta.lastUserPrompt, '再顺便看下日志报错', 'should extract latest user instruction for sidebar preview');
      assert.equal(
        meta.nodeReplyTimes?.n_1,
        Date.parse(t2Reply),
        'follow-up confirmation assistant reply timestamp should roll onto n_1 when confirmation is not a separate node'
      );
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-118: parseDialogLogLines prunes rewound Antigravity step branches and abandoned Claude Code parentUuid branches', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const agyLines = [
      JSON.stringify({ type: 'USER_INPUT', step_index: 0, created_at: '2026-12-06T01:00:00.000Z', content: '第一版误发指令' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 1, created_at: '2026-12-06T01:00:05.000Z', content: '第一版回复' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 2, created_at: '2026-12-06T01:01:00.000Z', content: '第一版追问' }),
      JSON.stringify({ type: 'ERROR_MESSAGE', step_index: 3, created_at: '2026-12-06T01:01:05.000Z', content: 'cancelled' }),
      // Rewind back to step 0 and edit/resend
      JSON.stringify({ type: 'USER_INPUT', step_index: 0, created_at: '2026-12-06T01:02:00.000Z', content: '编辑后重新发出的第一轮' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 1, created_at: '2026-12-06T01:02:10.000Z', content: '正式第一轮回复' }),
      JSON.stringify({ type: 'USER_INPUT', step_index: 2, created_at: '2026-12-06T01:03:00.000Z', content: '第二轮临时提问' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 3, created_at: '2026-12-06T01:03:10.000Z', content: '第二轮临时回复' }),
      // Non-monotonic SYSTEM_MESSAGE should not prune step 2
      JSON.stringify({ type: 'SYSTEM_MESSAGE', step_index: 1, created_at: '2026-12-06T01:03:15.000Z', content: 'Plugin refreshed' }),
      // Rewind back to step 2 and resend
      JSON.stringify({ type: 'USER_INPUT', step_index: 2, created_at: '2026-12-06T01:04:00.000Z', content: '编辑后重发的第二轮' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 3, created_at: '2026-12-06T01:04:12.000Z', content: '正式第二轮回复' }),
    ].join('\n');

    const agyParsed = logMod.parseDialogLogLines(agyLines, 'antigravity');
    assert.deepEqual(
      agyParsed.turns.map((t) => ({ id: t.id, role: t.role, text: t.text })),
      [
        { id: 'turn-1', role: 'user', text: '编辑后重新发出的第一轮' },
        { id: 'turn-2', role: 'assistant', text: '正式第一轮回复' },
        { id: 'turn-3', role: 'user', text: '编辑后重发的第二轮' },
        { id: 'turn-4', role: 'assistant', text: '正式第二轮回复' },
      ]
    );

    // Claude Code tree with abandoned branch + user interrupt markers + parallel tool_result
    const claudeLines = [
      JSON.stringify({
        type: 'user',
        uuid: 'u1-old',
        parentUuid: null,
        timestamp: '2026-12-06T02:00:00.000Z',
        message: { role: 'user', content: '被撤回的初始需求' },
      }),
      JSON.stringify({
        type: 'assistant',
        uuid: 'a1-old',
        parentUuid: 'u1-old',
        timestamp: '2026-12-06T02:00:05.000Z',
        message: { role: 'assistant', content: [{ type: 'text', text: '被放弃分支回复' }] },
      }),
      JSON.stringify({
        type: 'user',
        uuid: 'u1-interrupt',
        parentUuid: 'a1-old',
        timestamp: '2026-12-06T02:00:08.000Z',
        message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] },
      }),
      // User restarted from root (parentUuid: null)
      JSON.stringify({
        type: 'user',
        uuid: 'u1-live',
        parentUuid: null,
        timestamp: '2026-12-06T02:01:00.000Z',
        message: { role: 'user', content: '重新编辑后的正式第一轮' },
      }),
      JSON.stringify({
        type: 'assistant',
        uuid: 'a1-tool',
        parentUuid: 'u1-live',
        timestamp: '2026-12-06T02:01:02.000Z',
        message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tool_1', name: 'Read', input: {} }] },
      }),
      JSON.stringify({
        type: 'user',
        uuid: 'u1-tool-res',
        parentUuid: 'a1-tool',
        timestamp: '2026-12-06T02:01:03.000Z',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool_1', content: 'ok' }] },
      }),
      JSON.stringify({
        type: 'assistant',
        uuid: 'a1-live',
        parentUuid: 'u1-tool-res',
        timestamp: '2026-12-06T02:01:06.000Z',
        message: { role: 'assistant', content: [{ type: 'text', text: '正式第一轮回复' }] },
      }),
      // Branch 2: tried something, rewound to a1-live
      JSON.stringify({
        type: 'user',
        uuid: 'u2-abandoned',
        parentUuid: 'a1-live',
        timestamp: '2026-12-06T02:02:00.000Z',
        message: { role: 'user', content: '后来撤销的第二轮' },
      }),
      JSON.stringify({
        type: 'assistant',
        uuid: 'a2-abandoned',
        parentUuid: 'u2-abandoned',
        timestamp: '2026-12-06T02:02:05.000Z',
        message: { role: 'assistant', content: [{ type: 'text', text: '撤销分支的回复' }] },
      }),
      // Rewound back to a1-live and sent edited turn 2, plus an interrupt inside active chain
      JSON.stringify({
        type: 'user',
        uuid: 'u2-live',
        parentUuid: 'a1-live',
        timestamp: '2026-12-06T02:03:00.000Z',
        message: { role: 'user', content: '最终保留的第二轮指令' },
      }),
      JSON.stringify({
        type: 'user',
        uuid: 'u2-live-interrupt',
        parentUuid: 'u2-live',
        timestamp: '2026-12-06T02:03:02.000Z',
        message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] },
      }),
      JSON.stringify({
        type: 'assistant',
        uuid: 'a2-live',
        parentUuid: 'u2-live-interrupt',
        timestamp: '2026-12-06T02:03:08.000Z',
        message: { role: 'assistant', content: [{ type: 'text', text: '最终第二轮回复' }] },
      }),
    ].join('\n');

    const claudeParsed = logMod.parseDialogLogLines(claudeLines, 'claude_code');
    assert.deepEqual(
      claudeParsed.turns.map((t) => ({ id: t.id, role: t.role, text: t.text })),
      [
        { id: 'turn-1', role: 'user', text: '重新编辑后的正式第一轮' },
        { id: 'turn-2', role: 'assistant', text: '正式第一轮回复' },
        { id: 'turn-3', role: 'user', text: '最终保留的第二轮指令' },
        { id: 'turn-4', role: 'assistant', text: '最终第二轮回复' },
      ]
    );
    const extracted = logMod.extractSyncableUserPromptsFromLog(claudeParsed, []);
    assert.deepEqual(
      extracted.map((x) => x.promptText),
      ['重新编辑后的正式第一轮', '最终保留的第二轮指令']
    );
  });

  it('IT-119: readSidebarDialogsLiveMeta detects Antigravity clientArchived status from conversation_summaries DB even without transcript file', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { execFileSync } = require('child_process') as typeof import('child_process');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-agy-arch-meta-'));
    try {
      const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
      fs.mkdirSync(agyDir, { recursive: true });
      const dbPath = path.join(agyDir, 'conversation_summaries.db');
      const sidArchExplicit = '11111111-1111-4111-8111-111111111111';
      const sidArchUntagged = '22222222-2222-4222-8222-222222222222';
      const sidActive = '33333333-3333-4333-8333-333333333333';
      const nowIso = new Date().toISOString();
      const sql = [
        'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
        'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
        `INSERT INTO conversation_summaries VALUES ('${sidArchExplicit}', '已归档对话A', '', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
        `INSERT INTO conversation_summaries VALUES ('${sidArchUntagged}', '无标签已归档B', '', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
        `INSERT INTO conversation_summaries VALUES ('${sidActive}', '仍在活跃C', '', 3, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
        `INSERT INTO conversations_fts VALUES ('${sidArchExplicit}', 1);`,
        `INSERT INTO conversations_fts VALUES ('${sidArchUntagged}', 1);`,
        `INSERT INTO conversations_fts VALUES ('${sidActive}', 0);`,
      ].join('\n');
      execFileSync('sqlite3', [dbPath], { input: sql, encoding: 'utf8' });

      const metaMap = logMod.readSidebarDialogsLiveMeta({
        homeDir: tmpHome,
        dialogs: [
          { dialogId: 'dlg_explicit', sessionId: sidArchExplicit, aiTool: 'Antigravity', nodes: [] },
          { dialogId: 'dlg_untagged', sessionId: sidArchUntagged, aiTool: '', nodes: [] },
          { dialogId: 'dlg_active', sessionId: sidActive, aiTool: 'Antigravity', nodes: [] },
          { dialogId: 'dlg_claude', sessionId: sidArchUntagged, aiTool: 'Claude Code', nodes: [] },
        ]
      });

      assert.equal(metaMap.dlg_explicit?.found, true);
      assert.equal(metaMap.dlg_explicit?.clientArchived, true);
      assert.equal(metaMap.dlg_untagged?.found, true);
      assert.equal(metaMap.dlg_untagged?.clientArchived, true);
      assert.equal(metaMap.dlg_active?.found, true);
      assert.equal(metaMap.dlg_active?.clientArchived, false);
      assert.equal(metaMap.dlg_claude?.clientArchived, undefined);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it('IT-139: Antigravity import candidates expose the client project name (non-empty FTS chunk wins, child inherits, old DB without project column is safe)', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { execFileSync } = require('child_process') as typeof import('child_process');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const nowIso = new Date().toISOString();
    const sidNamed = '11111111-1111-4111-8111-111111111111';
    const sidChild = '22222222-2222-4222-8222-222222222222';
    const sidNoProject = '33333333-3333-4333-8333-333333333333';
    const summaryDdl = 'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);';
    const summaryRows = [
      `INSERT INTO conversation_summaries VALUES ('${sidNamed}', '有项目的会话', 'p1', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidChild}', '子任务', 'p2', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '${sidNamed}', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidNoProject}', '无项目会话', 'p3', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`
    ];

    const tmpNew = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-agy-proj-new-'));
    const tmpOld = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-agy-proj-old-'));
    try {
      const newDir = path.join(tmpNew, '.gemini', 'antigravity');
      fs.mkdirSync(newDir, { recursive: true });
      execFileSync('sqlite3', [path.join(newDir, 'conversation_summaries.db')], {
        input: [
          summaryDdl,
          'CREATE TABLE conversations_fts (conversation_id text, archived integer, project text);',
          ...summaryRows,
          // 同一会话被拆成多个搜索片段，其中一个片段的项目名为空
          `INSERT INTO conversations_fts VALUES ('${sidNamed}', 0, '');`,
          `INSERT INTO conversations_fts VALUES ('${sidNamed}', 0, 'ai collab planner');`,
          `INSERT INTO conversations_fts VALUES ('${sidNoProject}', 0, '');`
        ].join('\n'),
        encoding: 'utf8'
      });
      const list = logMod.listAntigravitySessionsForImport([], { homeDir: tmpNew, limit: 50 });
      const byId = new Map(list.map((c) => [c.sessionId, c]));
      assert.equal(byId.get(sidNamed)?.projectName, 'ai collab planner');
      assert.equal(byId.get(sidChild)?.projectName, 'ai collab planner');
      assert.equal(byId.get(sidNoProject)?.projectName, undefined);

      const oldDir = path.join(tmpOld, '.gemini', 'antigravity');
      fs.mkdirSync(oldDir, { recursive: true });
      execFileSync('sqlite3', [path.join(oldDir, 'conversation_summaries.db')], {
        input: [summaryDdl, 'CREATE TABLE conversations_fts (conversation_id text, archived integer);', ...summaryRows].join('\n'),
        encoding: 'utf8'
      });
      const oldList = logMod.listAntigravitySessionsForImport([], { homeDir: tmpOld, limit: 50 });
      assert.equal(oldList.length >= 3, true);
      assert.equal(oldList.every((c) => c.projectName === undefined), true);
    } finally {
      fs.rmSync(tmpNew, { recursive: true, force: true });
      fs.rmSync(tmpOld, { recursive: true, force: true });
    }
  });

  it('IT-120: TaskAiConfigProfile.collapsedBrowseKeys normalizes idempotently, survives backup roundtrip, and does not affect AI advisor recommendations', async () => {
    const tmpDir = makeTempDir('acp-it120-');
    const fileA = path.join(tmpDir, 'state-a.json');
    const fileB = path.join(tmpDir, 'state-b.json');
    const storeA = new storeMod.PlannerStore(createMockExtensionContext(), fileA);
    const storeB = new storeMod.PlannerStore(createMockExtensionContext(), fileB);

    const task = storeMod.createEmptyTask('写作助手折叠不常用验证', 'dialog');
    task.aiConfig = {
      collapsedBrowseKeys: [' builtin:compact ', 'builtin:compact', '', 'claude:skill:alpha'],
      snapshot: {
        scannedAt: Date.now(),
        includeGlobal: true,
        scannedPaths: ['/tmp/repo-fold'],
        dirDetections: [],
        tools: [],
        skills: [
          {
            key: 'claude:skill:alpha',
            tool: 'claude',
            toolLabel: 'Claude Code',
            scope: 'global',
            name: 'alpha-review',
            description: '数据库索引性能排查',
            triggerHint: '/alpha-review',
            slashCommand: '/alpha-review',
            filePath: '/tmp/.claude/skills/alpha/SKILL.md',
            sourcePath: '/tmp',
            kind: 'skill',
            status: 'active'
          }
        ],
        artifacts: [],
        projectHighlights: []
      }
    };
    const state = { version: 2 as const, activeTaskId: task.id, tasks: [task] };
    await storeA.setState(state);
    const saved = storeA.getState();
    assert.deepEqual(saved.tasks[0].aiConfig?.collapsedBrowseKeys, ['builtin:compact', 'claude:skill:alpha']);

    // Backup export + import roundtrip preserves collapsedBrowseKeys
    const bundle = storeA.exportBackupBundle();
    await storeB.importBackupText(JSON.stringify(bundle), 'replace');
    assert.deepEqual(storeB.getState().tasks[0].aiConfig?.collapsedBrowseKeys, ['builtin:compact', 'claude:skill:alpha']);

    // Empty array cleans up neatly
    const emptyCleaned = storeMod.normalizeTaskAiConfig({ collapsedBrowseKeys: ['  ', ''] });
    assert.equal(emptyCleaned, undefined);

    // Folding for browse convenience MUST NOT block or alter AI advisor analysis
    const dlg: import('../../src/store').PlanDialog = {
      id: 'dlg_fold',
      title: '主对话',
      kind: 'dialog',
      sessionId: 'sid-fold',
      aiTool: 'Claude Code'
    };
    const node = storeMod.createNode({ promptText: '做一次数据库索引性能排查并对比前后差距', dialogId: dlg.id });
    const withFoldAdvice = aiAdvisorMod.buildLocalInstructionAdvice({ task: saved.tasks[0], dialog: dlg, node });
    const taskWithoutFold = {
      ...saved.tasks[0],
      aiConfig: { ...(saved.tasks[0].aiConfig || {}), collapsedBrowseKeys: undefined }
    };
    const withoutFoldAdvice = aiAdvisorMod.buildLocalInstructionAdvice({ task: taskWithoutFold, dialog: dlg, node });
    assert.deepEqual(
      { ...withFoldAdvice, analyzedAt: 0 },
      { ...withoutFoldAdvice, analyzedAt: 0 },
      'collapsedBrowseKeys must have zero effect on AI advisor output'
    );
  });

  it('IT-123: 解析 Antigravity / Claude Code / Codex 原生图片与文件附件，并精准识别已有指令缺失附件', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-log-att-unit-'));
    try {
      const agyImg = path.join(tmpDir, 'agy-shot.png');
      const extraDoc = path.join(tmpDir, 'spec.json');
      const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
      const pngB64 = pngBytes.toString('base64');
      const png2B64 = Buffer.from('fake-second-png-bytes-for-hash-diff').toString('base64');
      fs.writeFileSync(agyImg, pngBytes);
      fs.writeFileSync(extraDoc, '{"ok":true}', 'utf8');

      // 1. Antigravity: USER_INPUT.media + image-only turn
      const agyJsonl = [
        JSON.stringify({
          type: 'USER_INPUT',
          step_index: 1,
          content: '<USER_REQUEST>\n看下这张排版截图哪里拥挤\n</USER_REQUEST>',
          media: [{ mime_type: 'image/png', uri: agyImg }]
        }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '建议减少边框。' }),
        JSON.stringify({
          type: 'USER_INPUT',
          step_index: 3,
          content: '<USER_REQUEST>\n\n</USER_REQUEST>',
          media: [{ mime_type: 'image/png', uri: `file://${agyImg}` }]
        })
      ].join('\n');
      const agyParsed = logMod.parseDialogLogLines(agyJsonl, 'Antigravity', { includeInlineAttachmentData: true });
      assert.equal(agyParsed.turns.length, 3, 'image-only AGY turn must be kept');
      assert.deepEqual(agyParsed.turns[0].attachmentPaths, [agyImg]);
      assert.deepEqual(agyParsed.turns[2].attachmentPaths, [agyImg]);

      const agyCands = logMod.extractSyncableUserPromptsFromLog(agyParsed, [
        { id: 'n_agy_1', promptText: '看下这张排版截图哪里拥挤', attachments: [] }
      ]);
      assert.equal(agyCands.length, 2);
      assert.equal(agyCands[0].alreadyExists, true);
      assert.equal(agyCands[0].defaultSelected, false);
      assert.equal(agyCands[0].missingAttachmentCount, 1);
      assert.equal(agyCands[0].defaultSyncAttachments, true);
      assert.equal(agyCands[1].alreadyExists, false);
      assert.equal(agyCands[1].promptText, '（附带参考附件）');
      assert.equal(agyCands[1].attachmentCount, 1);

      // Re-encoded image on existing node (1 existing image vs 1 log image) must NOT false-alarm
      const agyNoFalsePositive = logMod.extractSyncableUserPromptsFromLog(agyParsed, [
        {
          id: 'n_agy_1',
          promptText: '看下这张排版截图哪里拥挤',
          attachments: [{ name: 'shot-local.jpg', path: path.join(tmpDir, 'reencoded.jpg'), kind: 'image' }]
        }
      ]);
      assert.equal(agyNoFalsePositive[0].missingAttachmentCount ?? 0, 0);

      // 2. Claude Code: base64 image block + [Image #1] + standalone real file path
      const claudeJsonl = [
        JSON.stringify({
          type: 'user',
          message: {
            role: 'user',
            content: [
              { type: 'text', text: `请对照这个配置[Image #1]\n\n${extraDoc}` },
              { type: 'image', source: { type: 'base64', media_type: 'image/png', data: pngB64 } }
            ]
          }
        }),
        JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '已核对。' }] } }),
        JSON.stringify({
          type: 'user',
          message: {
            role: 'user',
            content: [
              { type: 'text', text: '再补第二张对比图' },
              { type: 'image', source: { type: 'base64', media_type: 'image/png', data: pngB64 } },
              { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png2B64 } }
            ]
          }
        })
      ].join('\n');
      const claudeParsed = logMod.parseDialogLogLines(claudeJsonl, 'Claude Code', { includeInlineAttachmentData: true });
      const claudeCands = logMod.extractSyncableUserPromptsFromLog(claudeParsed, [
        { id: 'n_cl_1', promptText: '请对照这个配置', attachments: [] },
        {
          id: 'n_cl_2',
          promptText: '再补第二张对比图',
          attachments: [{ name: 'first.png', path: agyImg, kind: 'image' }]
        }
      ]);
      assert.equal(claudeCands[0].alreadyExists, true, '[Image #1] placeholder must still match planner prompt');
      assert.equal(Boolean(claudeCands[0].textDiffers), false);
      assert.equal(claudeCands[0].attachmentCount, 2, '1 standalone file + 1 inline base64 image');
      assert.equal(claudeCands[0].missingAttachmentCount, 2);
      assert.ok(claudeCands[0].inlineAttachments?.[0]?.dataBase64);
      assert.equal(claudeCands[1].missingAttachmentCount, 1, '1 matched by sha1, 1 missing');

      // Lightweight cached mode strips raw base64 payload while keeping sha1
      const claudeLight = logMod.parseDialogLogLines(claudeJsonl, 'Claude Code');
      assert.equal(claudeLight.turns[0].inlineAttachments?.length, 1);
      assert.ok(claudeLight.turns[0].inlineAttachments?.[0]?.sha1);
      assert.equal(claudeLight.turns[0].inlineAttachments?.[0]?.dataBase64, undefined);

      // 3. Codex: input_image data URL + event_msg local_images
      const codexJsonl = [
        JSON.stringify({ type: 'session_meta', payload: { session_id: 'codex-att-1' } }),
        JSON.stringify({
          type: 'event_msg',
          payload: { type: 'user_message', message: '看图定位问题', local_images: [agyImg] }
        }),
        JSON.stringify({
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [
              { type: 'input_text', text: '看图定位问题' },
              { type: 'input_image', image_url: `data:image/png;base64,${png2B64}` }
            ]
          }
        })
      ].join('\n');
      const codexParsed = logMod.parseDialogLogLines(codexJsonl, 'Codex', { includeInlineAttachmentData: true });
      const codexCands = logMod.extractSyncableUserPromptsFromLog(codexParsed, []);
      assert.equal(codexCands.length, 1);
      assert.deepEqual(codexCands[0].attachmentPaths, [agyImg]);
      assert.equal(codexCands[0].inlineAttachments?.length, 1);
      assert.equal(codexCands[0].attachmentCount, 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('IT-124: findDuplicateDialogSessionOwner 与 reconcileState 强制全软件范围 Session ID 全局唯一', () => {
    const sharedSid = 'Sess-Global-Dup-01';
    const taskActive = storeMod.createEmptyTask('主主题A');
    taskActive.id = 't_active';
    taskActive.dialogs = [
      { id: 'd_act_1', title: '主会话', sessionId: sharedSid, kind: 'dialog', aiTool: 'Claude Code' }
    ];
    taskActive.nodes = [
      storeMod.createNode({ id: 'n_act_1', title: '步骤1', dialogId: 'd_act_1', sessionId: sharedSid })
    ];

    const taskSecond = storeMod.createEmptyTask('主题B');
    taskSecond.id = 't_second';
    taskSecond.dialogs = [
      { id: 'd_sec_1', title: '重复会话', sessionId: sharedSid.toLowerCase(), kind: 'dialog', aiTool: 'Claude Code' }
    ];
    taskSecond.nodes = [
      storeMod.createNode({ id: 'n_sec_1', title: '步骤B', dialogId: 'd_sec_1', sessionId: sharedSid.toLowerCase() })
    ];

    const taskArchived = storeMod.createEmptyTask('已归档主题');
    taskArchived.id = 't_arch';
    taskArchived.archived = true;
    taskArchived.dialogs = [
      { id: 'd_arch_1', title: '归档会话', sessionId: 'Arch-Only-Sid', kind: 'dialog', aiTool: 'Codex' }
    ];

    const owner = storeMod.findDuplicateDialogSessionOwner([taskActive, taskArchived], 'sess-global-dup-01', 'd_other');
    assert.ok(owner);
    assert.equal(owner.taskId, 't_active');
    assert.equal(owner.dialogId, 'd_act_1');
    assert.equal(storeMod.findDuplicateDialogSessionOwner([taskActive, taskArchived], sharedSid, 'd_act_1'), null, 'excluding self must return null');

    const archOwner = storeMod.findDuplicateDialogSessionOwner([taskActive, taskArchived], 'arch-only-sid', 'd_other');
    assert.ok(archOwner);
    assert.equal(archOwner.taskArchived, true);

    const state: import('../../src/store').PlannerState = {
      version: 2,
      activeTaskId: 't_active',
      tasks: [taskArchived, taskActive, taskSecond]
    };
    const mutated = storeMod.reconcileState(state);
    assert.equal(mutated, true);
    assert.equal(taskActive.dialogs[0].sessionId, sharedSid, 'earlier active task/dialog must keep the sessionId');
    assert.equal(taskSecond.dialogs[0].sessionId, '', 'duplicate sessionId on second task must be cleared');
    assert.equal(taskSecond.nodes[0].sessionId, '', 'nodes inside deduplicated dialog must clear sessionId too');
    assert.equal(storeMod.reconcileState(state), false, 'reconcileState after global dedup must be strictly idempotent');
  });

  it('IT-127: detects Antigravity clientArchived from annotations/*.pbtxt and parent side_question inheritance across import and live meta', () => {
    const { execFileSync } = require('child_process') as typeof import('child_process');
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');

    const tmpHome = makeTempDir('acp-it123-unit-');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const annDir = path.join(agyDir, 'annotations');
    const brainDir = path.join(agyDir, 'brain');
    fs.mkdirSync(annDir, { recursive: true });
    fs.mkdirSync(brainDir, { recursive: true });

    const projDir = path.join(tmpHome, 'demo-proj-123');
    fs.mkdirSync(projDir, { recursive: true });

    const sidWalArchived = '1111aaaa-1111-4111-8111-111111111111';
    const sidParentArchived = '2222bbbb-2222-4222-8222-222222222222';
    const sidChildSq = '3333cccc-3333-4333-8333-333333333333';
    const sidChildActiveParent = '4444dddd-4444-4444-8444-444444444444';
    const sidParentActive = '5555eeee-5555-4555-8555-555555555555';

    // Child side-question has transcript on disk, NO row in conversation_summaries, and NO own .pbtxt
    const childLogDir = path.join(brainDir, sidChildSq, '.system_generated', 'logs');
    fs.mkdirSync(childLogDir, { recursive: true });
    fs.writeFileSync(
      path.join(childLogDir, 'transcript.jsonl'),
      JSON.stringify({ type: 'USER_INPUT', step_index: 0, timestamp: '2026-12-01T10:00:00Z', content: '对了，分了2个角色能互相配合吗' }) + '\n',
      'utf8'
    );

    const activeChildLogDir = path.join(brainDir, sidChildActiveParent, '.system_generated', 'logs');
    fs.mkdirSync(activeChildLogDir, { recursive: true });
    fs.writeFileSync(
      path.join(activeChildLogDir, 'transcript.jsonl'),
      JSON.stringify({ type: 'USER_INPUT', step_index: 0, timestamp: '2026-12-02T10:00:00Z', content: '活跃父对话的子提问' }) + '\n',
      'utf8'
    );

    // Annotations: sidWalArchived has archived:true even though DB fts says 0;
    // sidParentArchived has archived:true and links sidChildSq via side_question_cascade_ids + side_question_titles;
    // sidParentActive is NOT archived and links sidChildActiveParent.
    fs.writeFileSync(
      path.join(annDir, `${sidWalArchived}.pbtxt`),
      `title:"刚归档未落库对话" archived:true\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(annDir, `${sidParentArchived}.pbtxt`),
      `title:"父对话已归档" archived:true side_question_cascade_ids:"${sidChildSq}" side_question_titles:{key:"${sidChildSq}" value:"AI的角色协作与限制"}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(annDir, `${sidParentActive}.pbtxt`),
      `title:"活跃父对话" side_question_cascade_ids:"${sidChildActiveParent}" side_question_titles:{key:"${sidChildActiveParent}" value:"活跃子提问"}\n`,
      'utf8'
    );

    const nowIso = new Date().toISOString();
    const wsJson = JSON.stringify([`file://${projDir}`]).replace(/'/g, "''");
    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sql = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      'CREATE TABLE conversation_parents (conversation_id text PRIMARY KEY, parent_id text NOT NULL);',
      `INSERT INTO conversation_summaries VALUES ('${sidWalArchived}', 'DB旧标题', 'preview', 2, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidParentArchived}', '父对话已归档', 'parent preview', 4, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidParentActive}', '活跃父对话', 'active preview', 2, '${nowIso}', '${wsJson}', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversations_fts VALUES ('${sidWalArchived}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidParentArchived}', 1);`,
      `INSERT INTO conversations_fts VALUES ('${sidChildSq}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidParentActive}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidChildActiveParent}', 0);`,
      `INSERT INTO conversation_parents VALUES ('${sidChildSq}', '${sidParentArchived}');`,
      `INSERT INTO conversation_parents VALUES ('${sidChildActiveParent}', '${sidParentActive}');`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sql, encoding: 'utf8' });

    const candidates = logMod.listAntigravitySessionsForImport([projDir], { homeDir: tmpHome, limit: 100 });
    const walCand = candidates.find((c) => c.sessionId === sidWalArchived);
    const childArchCand = candidates.find((c) => c.sessionId === sidChildSq);
    const childLiveCand = candidates.find((c) => c.sessionId === sidChildActiveParent);

    assert.ok(walCand, 'WAL-lagging session should be in import list');
    assert.equal(walCand!.clientArchived, true, 'annotations archived:true must override stale DB archived=0');
    assert.equal(childArchCand, undefined, 'side-question (sidechat) sessions must never appear in the import list');
    assert.equal(childLiveCand, undefined, 'side-question of an active parent must not appear in the import list either');
    assert.ok(candidates.find((c) => c.sessionId === sidParentArchived), 'main sessions stay in the import list');

    const liveMap = logMod.readSidebarDialogsLiveMeta({
      homeDir: tmpHome,
      dialogs: [
        { dialogId: 'd_wal', sessionId: sidWalArchived, aiTool: 'Antigravity', nodes: [] },
        { dialogId: 'd_sq', sessionId: sidChildSq, aiTool: 'Antigravity', nodes: [] },
        { dialogId: 'd_live', sessionId: sidChildActiveParent, aiTool: 'Antigravity', nodes: [] }
      ]
    });
    assert.equal(liveMap['d_wal']?.clientArchived, true);
    assert.equal(liveMap['d_sq']?.found, true);
    assert.equal(liveMap['d_sq']?.clientArchived, true);
    assert.equal(liveMap['d_sq']?.isSideChat, true, 'already imported side-question must be flagged so the sidebar can tag it');
    assert.equal(liveMap['d_live']?.clientArchived, false);
    assert.equal(liveMap['d_live']?.isSideChat, true);
    assert.equal(liveMap['d_wal']?.isSideChat, undefined, 'normal main session must not be flagged');

    const singleStatus = logMod.readClientSessionLiveStatus({
      homeDir: tmpHome,
      sessionId: sidChildSq,
      aiTool: 'Antigravity'
    });
    assert.equal(singleStatus.found, true);
    assert.equal(singleStatus.clientArchived, true);
    assert.equal(singleStatus.sessionName, 'AI的角色协作与限制');
  });

  it('IT-130 plannerAiJobs: supports queued status FIFO sorting, abort capability, and higher persistence cap', async () => {
    const jobsMod = await import('../../src/plannerAiJobs');
    const now = Date.now();
    const emptyClip = new Set<string>();
    const sample = Array.from({ length: 24 }, (_, idx) => ({
      jobKey: `outline::t1::d_${idx}`,
      kind: 'outline' as const,
      taskId: 't1',
      dialogId: `d_${idx}`,
      title: `对话 ${idx}`,
      kindLabel: '左栏目录整理',
      status: (idx === 0 ? 'running' : (idx <= 2 ? 'queued' : 'ready')) as 'running' | 'queued' | 'ready',
      engineLabel: 'Claude Code CLI',
      startedAt: now - 1000,
      ...(idx <= 2 ? { queuedAt: now + idx * 10 } : { finishedAt: now + idx })
    }));

    const sorted = jobsMod.getSortedAiJobSummaries(sample, emptyClip);
    assert.equal(sorted[0]?.status, 'running');
    assert.equal(sorted[1]?.dialogId, 'd_1');
    assert.equal(sorted[1]?.status, 'queued');
    assert.equal(sorted[1]?.canAbort, true, 'queued job should be abortable/removable');
    assert.equal(sorted[2]?.dialogId, 'd_2');
    assert.equal(sorted[3]?.status, 'ready');

    const persisted = jobsMod.collectPersistableAiJobs(sample);
    assert.equal(persisted.length, 21, 'all 21 ready jobs must persist (beyond legacy 16 limit)');
  });

  it('IT-133: readSidebarDialogsLiveMeta exposes live Antigravity sessionName prioritizing annotations/*.pbtxt', () => {
    const { execFileSync } = require('child_process') as typeof import('child_process');
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');

    const tmpHome = makeTempDir('acp-it133-unit-');
    const agyDir = path.join(tmpHome, '.gemini', 'antigravity');
    const annDir = path.join(agyDir, 'annotations');
    fs.mkdirSync(annDir, { recursive: true });

    const sidPb = 'aaaa1330-1111-4111-8111-111111111111';
    const sidDbOnly = 'bbbb1330-2222-4222-8222-222222222222';
    fs.writeFileSync(path.join(annDir, `${sidPb}.pbtxt`), `title:"Antigravity最新名字" archived:true\n`, 'utf8');

    const nowIso = new Date().toISOString();
    const dbPath = path.join(agyDir, 'conversation_summaries.db');
    const sql = [
      'CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "", step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL, status text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "", last_user_input_time datetime NOT NULL);',
      'CREATE TABLE conversations_fts (conversation_id text, archived integer);',
      `INSERT INTO conversation_summaries VALUES ('${sidPb}', '数据库旧标题', 'preview', 2, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversation_summaries VALUES ('${sidDbOnly}', '库内实际标题', 'preview2', 1, '${nowIso}', '[]', 'CASCADE_RUN_STATUS_IDLE', '', '${nowIso}');`,
      `INSERT INTO conversations_fts VALUES ('${sidPb}', 0);`,
      `INSERT INTO conversations_fts VALUES ('${sidDbOnly}', 0);`
    ].join('\n');
    execFileSync('sqlite3', [dbPath], { input: sql, encoding: 'utf8' });

    const liveMap = logMod.readSidebarDialogsLiveMeta({
      homeDir: tmpHome,
      dialogs: [
        { dialogId: 'd_pb', sessionId: sidPb, aiTool: 'Antigravity', nodes: [] },
        { dialogId: 'd_db', sessionId: sidDbOnly, aiTool: 'Antigravity', nodes: [] }
      ]
    });
    assert.equal(liveMap['d_pb']?.sessionName, 'Antigravity最新名字');
    assert.equal(liveMap['d_pb']?.clientArchived, true);
    assert.equal(liveMap['d_db']?.sessionName, '库内实际标题');
    assert.equal(liveMap['d_db']?.clientArchived, false);
  });

  it('IT-136: PlanDialog.outlineAppliedAt/outlineNodeCount 标准化与备份往返无损，且 liveMeta 精确统计未补录轮数', async () => {
    const tmpHome = makeTempDir('acp-it136-unit-');
    const ledgerPath = path.join(tmpHome, 'ledger.json');
    const store = new storeMod.PlannerStore(createMockExtensionContext(), ledgerPath);
    try {
      const task = storeMod.createEmptyTask('分段与补录测试');
      const now = Date.now();
      task.dialogs = [
        {
          id: 'd_topic',
          title: '待办池',
          sessionId: '',
          kind: 'topic',
          outlineAppliedAt: now,
          outlineNodeCount: 2
        } as any,
        {
          id: 'd_sess',
          title: '已整理单主题会话',
          sessionId: 'sess-it136-001',
          kind: 'dialog',
          aiTool: 'Claude Code',
          outlineAppliedAt: now,
          outlineNodeCount: 3.8
        }
      ];
      task.nodes = [
        storeMod.createNode({ id: 'n_1', dialogId: 'd_sess', promptText: '第一轮需求：搭骨架' }),
        storeMod.createNode({ id: 'n_2', dialogId: 'd_sess', promptText: '第二轮需求：加测试' })
      ];
      const st = { version: 2, activeTaskId: task.id, tasks: [task] };
      assert.equal(storeMod.reconcileState(st as any), true);
      assert.equal((st.tasks[0].dialogs?.[0] as any).outlineAppliedAt, undefined, 'topic group must strip outlineAppliedAt');
      assert.equal(st.tasks[0].dialogs?.[1].outlineAppliedAt, now);
      assert.equal(st.tasks[0].dialogs?.[1].outlineNodeCount, 3);
      assert.equal(storeMod.reconcileState(st as any), false, 'reconcile must be idempotent after normalizing outline markers');

      await store.setState(st as any);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      assert.equal(reparsed.state.tasks[0].dialogs?.[1].outlineAppliedAt, now);
      assert.equal(reparsed.state.tasks[0].dialogs?.[1].outlineNodeCount, 3);

      // Verify unsyncedPromptCount before and after matching log prompt
      const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
      const logPath = path.join(tmpHome, 'claude-session.jsonl');
      fs.writeFileSync(
        logPath,
        [
          JSON.stringify({ type: 'user', timestamp: '2026-12-12T08:00:00Z', message: { role: 'user', content: '第一轮需求：搭骨架' } }),
          JSON.stringify({ type: 'assistant', timestamp: '2026-12-12T08:00:05Z', message: { role: 'assistant', content: '好的' } }),
          JSON.stringify({ type: 'user', timestamp: '2026-12-12T08:01:00Z', message: { role: 'user', content: '第二轮需求：加测试' } }),
          JSON.stringify({ type: 'assistant', timestamp: '2026-12-12T08:01:05Z', message: { role: 'assistant', content: '完成' } }),
          JSON.stringify({ type: 'user', timestamp: '2026-12-12T08:02:00Z', message: { role: 'user', content: '第三轮需求：补录检测' } })
        ].join('\n'),
        'utf8'
      );
      const beforeMap = logMod.readSidebarDialogsLiveMeta({
        homeDir: tmpHome,
        dialogs: [
          {
            dialogId: 'd_sess',
            sessionId: 'sess-it136-001',
            aiTool: 'Claude Code',
            logFilePath: logPath,
            nodes: task.nodes.map((n) => ({ id: n.id, promptText: n.promptText, title: n.title }))
          }
        ]
      });
      assert.equal(beforeMap['d_sess']?.unsyncedPromptCount, 1);

      const afterMap = logMod.readSidebarDialogsLiveMeta({
        homeDir: tmpHome,
        dialogs: [
          {
            dialogId: 'd_sess',
            sessionId: 'sess-it136-001',
            aiTool: 'Claude Code',
            logFilePath: logPath,
            nodes: [
              ...task.nodes.map((n) => ({ id: n.id, promptText: n.promptText, title: n.title })),
              { id: 'n_3', promptText: '第三轮需求：补录检测', title: '' }
            ]
          }
        ]
      });
      assert.equal(afterMap['d_sess']?.unsyncedPromptCount, 0);
    } finally {
      store.dispose();
    }
  });

  it('IT-144: DEFAULT_CLI_ANALYSIS_TIMEOUT_MS 默认放宽为 3 分钟 (180000ms)', () => {
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    assert.equal(logMod.DEFAULT_CLI_ANALYSIS_TIMEOUT_MS, 180_000);
  });

  it('IT-167 / IT-171: isUnorganizedSessionDialog 去掉 ≥3 轮限制，整理后新增 ≥1 轮/删旧增新/未补录新指令即重新标为未整理', () => {
    const typesMod = require('../../src/plannerTypes') as typeof import('../../src/plannerTypes');
    const isUnorg = typesMod.isUnorganizedSessionDialog;
    const now = Date.now();
    assert.equal(isUnorg(null, 3), false);
    assert.equal(isUnorg({ id: 't1', kind: 'topic', title: '待办池', sessionId: '' }, 5), false);
    assert.equal(isUnorg({ id: 'd0', kind: 'dialog', title: '空对话', sessionId: 's0' }, 0), false);
    assert.equal(isUnorg({ id: 'd0_u', kind: 'dialog', title: '空对话但原日志有新轮', sessionId: 's0' }, 0, { unsyncedPromptCount: 1 }), true);
    assert.equal(isUnorg({ id: 'd1', kind: 'dialog', title: 'Chat History Search UI Analysis', sessionId: 's1' }, 1), true);
    assert.equal(isUnorg({ id: 'd2', kind: 'dialog', title: '两轮对话', sessionId: 's2' }, 2), true);
    assert.equal(isUnorg({ id: 'd3', kind: 'dialog', title: '三轮对话', sessionId: 's3' }, 3), true);
    assert.equal(
      isUnorg({ id: 'd_org1', kind: 'dialog', title: '已整理单轮', sessionId: 's4', outlineAppliedAt: now, outlineNodeCount: 1, outlineNodeIds: ['n1'] }, 1, { nodeIds: ['n1'] }),
      false
    );
    assert.equal(
      isUnorg({ id: 'd_org1', kind: 'dialog', title: '已整理单轮加1轮', sessionId: 's4', outlineAppliedAt: now, outlineNodeCount: 1 }, 2),
      true,
      'IT-171: 整理后哪怕只新增 1 轮需求指令，也必须不再算已整理'
    );
    assert.equal(
      isUnorg({ id: 'd_org1', kind: 'dialog', title: '已整理删旧增新总数不变', sessionId: 's4', outlineAppliedAt: now, outlineNodeCount: 1, outlineNodeIds: ['n1'] }, 1, { nodeIds: ['n2'] }),
      true,
      'IT-171: 删旧增新导致总数不变时，通过 outlineNodeIds 仍须识别为未整理'
    );
    assert.equal(
      isUnorg({ id: 'd_org1', kind: 'dialog', title: '已整理但原日志又有1轮未补录', sessionId: 's4', outlineAppliedAt: now, outlineNodeCount: 1, outlineNodeIds: ['n1'] }, 1, { nodeIds: ['n1'], unsyncedPromptCount: 1 }),
      true,
      'IT-171: 整理后原对话又续聊 1 轮尚未补录时，也不再算已整理'
    );
    assert.equal(
      isUnorg({ id: 'd_org1', kind: 'dialog', title: '已整理单轮加2轮', sessionId: 's4', outlineAppliedAt: now, outlineNodeCount: 1 }, 3),
      true
    );
    assert.equal(
      isUnorg(
        {
          id: 'd_sec_more',
          kind: 'dialog',
          title: '已有分段且整理后新增1轮',
          sessionId: 's5',
          sections: [{ id: 'sec1', title: '第一段' }],
          outlineAppliedAt: now,
          outlineNodeCount: 3
        },
        4
      ),
      true
    );
    assert.equal(
      isUnorg(
        {
          id: 'd_legacy_sec',
          kind: 'dialog',
          title: '老版本已分段无时间戳',
          sessionId: 's6',
          sections: [{ id: 'sec1', title: '旧段' }]
        },
        4
      ),
      false
    );
    assert.equal(
      isUnorg(
        {
          id: 'd_legacy_sec_unsync',
          kind: 'dialog',
          title: '老版本已分段但原日志有新轮',
          sessionId: 's6',
          sections: [{ id: 'sec1', title: '旧段' }]
        },
        4,
        { unsyncedPromptCount: 1 }
      ),
      true
    );
    assert.equal(
      isUnorg(
        {
          id: 'd_legacy_sec_added',
          kind: 'dialog',
          title: '老版本已分段新增节点基线记录',
          sessionId: 's6',
          sections: [{ id: 'sec1', title: '旧段' }],
          outlineNodeCount: 4
        },
        5
      ),
      true
    );
  });

  it('IT-168: Session 整理提示词与解析器提取并清洗 realNeed 与 contextSummary（兼容旧版缺省 JSON）', () => {
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const nodes = [
      {
        id: 'n168_1',
        orderIndex: 1,
        currentTitle: '梳理 Session 整理重心',
        promptText: '梳理 Session 整理怎么保留现场语境给炼金台分析',
        status: 'done' as const,
        isSentLocked: true
      },
      {
        id: 'n168_2',
        orderIndex: 2,
        currentTitle: '可以，按建议来',
        promptText: '按你的建议来',
        status: 'done' as const,
        isSentLocked: true
      }
    ];

    const prompt = logMod.buildSessionOutlineCliPrompt({
      taskTitle: 'AI Collab Planner',
      dialogLabel: '工作流重构',
      aiTool: 'Antigravity',
      nodes
    });
    assert.ok(prompt.includes('"realNeed"'), '整理提示词应要求输出 realNeed');
    assert.ok(prompt.includes('"contextSummary"'), '整理提示词应要求输出 contextSummary');
    assert.ok(prompt.includes('现场语境摘要'), '整理提示词开头应明确语境保真定位');
    assert.ok(prompt.includes('最终以哪条为准、哪条早期方案已作废'), '整理提示词应显式要求标注中途反转与已作废方案');

    const richRaw = JSON.stringify({
      summary: '聚焦写指令与语境复盘台',
      realNeed: '日常已改为一需求一新对话，需让软件聚焦起草需求并为炼金台提供高保真语境',
      contextSummary: '- 拍板与取舍：保留负载护栏，不做重型分析，由炼金台承接深度复盘\n* 实际落地：总览页升级为语境复盘台，自动沉淀 realNeed 与 contextSummary',
      sections: [],
      items: [
        { id: 'n168_1', title: '对齐双软件分工与新重心', outcomeNote: '明确本软件聚焦写指令与一阶整理', parentId: '' },
        { id: 'n168_2', title: '落地语境复盘台与动线瘦身', outcomeNote: '同步沉淀摘要供单项目整理读取', parentId: 'n168_1' }
      ]
    });
    const parsed = logMod.parseSessionOutlineAiOutput(richRaw, nodes, {
      usedLogContext: true,
      engineLabel: 'Claude Code CLI'
    });
    assert.equal(parsed.summary, '聚焦写指令与语境复盘台');
    assert.equal(parsed.realNeed, '日常已改为一需求一新对话，需让软件聚焦起草需求并为炼金台提供高保真语境');
    assert.ok(parsed.contextSummary?.includes('• 拍板与取舍：'), '多行列表应规范为圆点前缀');
    assert.ok(parsed.contextSummary?.includes('• 实际落地：'), '保留多行结构便于阅读');

    const legacyRaw = JSON.stringify({
      summary: '兼容旧格式',
      sections: [],
      items: [
        { id: 'n168_1', title: '旧格式标题1', parentId: '' },
        { id: 'n168_2', title: '旧格式标题2', parentId: 'n168_1' }
      ]
    });
    const parsedLegacy = logMod.parseSessionOutlineAiOutput(legacyRaw, nodes, {
      usedLogContext: false,
      engineLabel: '外部 AI'
    });
    assert.equal(parsedLegacy.realNeed, undefined);
    assert.equal(parsedLegacy.contextSummary, undefined);
  });

  it('IT-171: outlineNodeIds 标准化与备份往返无损，且移入节点到旧版已分段 Session 时记录基线', async () => {
    const storeMod = require('../../src/store') as typeof import('../../src/store');
    const typesMod = require('../../src/plannerTypes') as typeof import('../../src/plannerTypes');
    const now = Date.now();
    const state: any = {
      version: 2,
      activeTaskId: 't_171',
      tasks: [
        {
          id: 't_171',
          title: '主题A',
          firstPrompt: '首轮',
          dialogs: [
            { id: 'dlg_topic', title: '待办池', kind: 'topic', sessionId: '', outlineNodeIds: ['x1'] },
            {
              id: 'dlg_org',
              title: '已整理会话',
              kind: 'dialog',
              sessionId: 'sid_171',
              outlineAppliedAt: now,
              outlineNodeCount: 2,
              outlineNodeIds: ['n1', ' n2 ', '', 'n1']
            }
          ],
          nodes: [
            storeMod.createNode({ id: 'n1', dialogId: 'dlg_org', title: '第一轮', promptText: '第一轮' }),
            storeMod.createNode({ id: 'n2', dialogId: 'dlg_org', title: '第二轮', promptText: '第二轮' }),
            storeMod.createNode({ id: 'n_src', dialogId: 'dlg_topic', title: '待移入指令', promptText: '待移入指令' })
          ],
          unexpectedItems: [],
          updatedAt: now
        },
        {
          id: 't_171_target',
          title: '主题B',
          firstPrompt: '首轮',
          dialogs: [
            {
              id: 'dlg_legacy',
              title: '旧版已分段会话',
              kind: 'dialog',
              sessionId: 'sid_legacy',
              sections: [{ id: 'sec_1', title: '阶段一' }]
            }
          ],
          nodes: [
            storeMod.createNode({ id: 'l1', dialogId: 'dlg_legacy', sectionId: 'sec_1', title: '旧轮一', promptText: '旧轮一' }),
            storeMod.createNode({ id: 'l2', dialogId: 'dlg_legacy', sectionId: 'sec_1', title: '旧轮二', promptText: '旧轮二' })
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };

    const tmpFile = path.join(os.tmpdir(), `acp-it171-${Date.now()}.json`);
    try {
      fs.writeFileSync(tmpFile, JSON.stringify(state), 'utf8');
      const store = new storeMod.PlannerStore(undefined, tmpFile);
      const st = store.getState();
      assert.equal((st.tasks[0].dialogs?.[0] as any).outlineNodeIds, undefined, 'topic group must strip outlineNodeIds');
      assert.deepEqual(st.tasks[0].dialogs?.[1].outlineNodeIds, ['n1', 'n2']);
      const bundle = store.exportBackupBundle();
      const reparsed = storeMod.parsePortableBackupPayload(JSON.stringify(bundle));
      assert.ok(reparsed);
      assert.deepEqual(reparsed.state.tasks[0].dialogs?.[1].outlineNodeIds, ['n1', 'n2']);

      // Moving 1 node into a legacy sectioned dialog snapshots baseline count=2 so count=3 becomes unorganized
      const moveRes = storeMod.moveNodesToTask(st.tasks[0], st.tasks[1], ['n_src'], 'dlg_legacy');
      assert.equal(moveRes.movedCount, 1);
      const legacyDlg = st.tasks[1].dialogs?.[0]!;
      assert.equal(legacyDlg.outlineNodeCount, 2);
      const afterCnt = st.tasks[1].nodes.filter((n) => n.dialogId === 'dlg_legacy').length;
      assert.equal(afterCnt, 3);
      assert.equal(typesMod.isUnorganizedSessionDialog(legacyDlg, afterCnt), true);
    } finally {
      try { fs.unlinkSync(tmpFile); } catch {}
    }
  });

  it('IT-172: 整理实录保留超长 AI 回复头尾、提示词含防脑补约束，且日志异常/缺失时明确报错不静默降级', () => {
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const flowsMod = require('../../src/plannerOutlineFlows') as typeof import('../../src/plannerOutlineFlows');

    // 1) 单轮超长 AI 回复留头 + 留尾（AI 40% 头 + 60% 尾）
    const longAiText =
      '开头标记：这是分析的起点。' +
      '中间细节内容。'.repeat(1000) +
      '结尾结论标记：最终已交付并完成验证。';
    const parsedLongAi = logMod.parseDialogLogLines(
      [
        JSON.stringify({ type: 'USER_INPUT', step_index: 1, content: '<USER_REQUEST>\n请帮我完成这次改造\n</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: longAiText })
      ].join('\n'),
      'Antigravity'
    );
    const digest = logMod.formatParsedLogDigest(parsedLongAi, 80000);
    assert.ok(digest.includes('开头标记：这是分析的起点。'), '单轮超长 AI 回复必须保留开头');
    assert.ok(digest.includes('结尾结论标记：最终已交付并完成验证。'), '单轮超长 AI 回复必须保留结尾结论');
    assert.ok(digest.includes('本条中间已略去') && digest.includes('请勿脑补省略部分'));

    // 2) Session 整理提示词含防脑补硬约束
    const prompt = logMod.buildSessionOutlineCliPrompt({
      taskTitle: '测试主题',
      dialogLabel: '测试对话',
      aiTool: 'Antigravity',
      nodes: [
        { id: 'n1', orderIndex: 1, currentTitle: '请帮我完成改造', promptText: '请帮我完成这次改造', status: 'done', isSentLocked: true }
      ],
      logDigest: digest
    });
    assert.ok(prompt.includes('严禁脑补或编造'), '提示词必须明确防脑补约束');
    assert.ok(prompt.includes('严禁猜测、补全或编造具体改动、文件名或原因'));
    assert.ok(prompt.includes('未展示的工具输出') && prompt.includes('被略去的中间段落'));

    // 3) prepareSessionOutlineContext 遇到异常/缺失日志明确返回 errorText
    const callPrep = (task: unknown, dlg: unknown, msg: Record<string, unknown>) =>
      (flowsMod.PlannerOutlineFlowsBase.prototype as any).prepareSessionOutlineContext.call({}, task, dlg, msg);

    const makeTask = (dlg: Record<string, unknown>) => ({
      id: 't_172',
      title: '整理报错测试',
      firstPrompt: '',
      dialogs: [dlg],
      nodes: [
        {
          id: 'n_172',
          title: '请帮我完成改造',
          promptText: '请帮我完成这次改造',
          status: 'done',
          isSentLocked: true,
          dialogId: dlg.id,
          sessionId: dlg.sessionId || '',
          parentId: ''
        }
      ],
      unexpectedItems: []
    });

    const tmpDir = makeTempDir('acp-it172-');
    try {
      // 3a) 损坏日志（路径指向目录，读取必然抛错）
      const brokenPath = path.join(tmpDir, 'broken-log.jsonl');
      fs.mkdirSync(brokenPath, { recursive: true });
      const brokenDlg = { id: 'dlg_broken', title: '损坏日志对话', kind: 'dialog', sessionId: '', logFilePath: brokenPath };
      const brokenRes = callPrep(makeTask(brokenDlg), brokenDlg, { type: 'autoOrganizeSessionOutline' });
      assert.ok('errorText' in brokenRes && !('promptText' in brokenRes), '损坏日志不得静默降级');
      assert.ok(String(brokenRes.errorText).includes('读取对话日志时出错'));
      assert.ok(String(brokenRes.errorText).includes('原因') && String(brokenRes.errorText).includes('解决办法'));

      // 3b) 截断记录未能从完整日志还原 -> 停止整理
      const restoreDir = path.join(tmpDir, 'truncated');
      fs.mkdirSync(restoreDir, { recursive: true });
      const compactPath = path.join(restoreDir, 'transcript.jsonl');
      fs.writeFileSync(
        compactPath,
        [
          JSON.stringify({
            type: 'USER_INPUT',
            step_index: 1,
            content: '<USER_REQUEST>\n开头<truncated 9000 bytes>结尾\n</USER_REQUEST>',
            truncated_fields: ['content']
          }),
          JSON.stringify({ type: 'PLANNER_RESPONSE', step_index: 2, content: '收到' })
        ].join('\n'),
        'utf8'
      );
      const truncDlg = { id: 'dlg_trunc', title: '截断日志对话', kind: 'dialog', sessionId: '', logFilePath: compactPath };
      const truncRes = callPrep(makeTask(truncDlg), truncDlg, { type: 'autoOrganizeSessionOutline' });
      assert.ok('errorText' in truncRes && !('promptText' in truncRes), '截断未还原不得静默降级');
      assert.ok(String(truncRes.errorText).includes('已停止本次整理'));
      assert.ok(String(truncRes.errorText).includes('残缺日志') && String(truncRes.errorText).includes('transcript_full.jsonl'));

      // 3c) 显式指定日志路径但文件不存在 -> 明确报错
      const missingPath = path.join(tmpDir, 'not-exist.jsonl');
      const missingDlg = { id: 'dlg_missing', title: '缺失日志对话', kind: 'dialog', sessionId: '', logFilePath: missingPath };
      const missingRes = callPrep(makeTask(missingDlg), missingDlg, { type: 'autoOrganizeSessionOutline' });
      assert.ok('errorText' in missingRes && !('promptText' in missingRes), '缺失显式日志路径不得静默降级');
      assert.ok(String(missingRes.errorText).includes('找不到指定的对话日志文件'));
      assert.ok(String(missingRes.errorText).includes('解决办法'));

      // 3d) 纯手动创建（既无 logFilePath 也无 sessionId）仍允许无日志整理
      const manualDlg = { id: 'dlg_manual', title: '纯手动对话', kind: 'dialog', sessionId: '' };
      const manualRes = callPrep(makeTask(manualDlg), manualDlg, { type: 'autoOrganizeSessionOutline' });
      assert.ok('promptText' in manualRes && !('errorText' in manualRes), '纯手动对话应允许无日志整理');
      assert.ok(String(manualRes.promptText).includes('n_172'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('IT-173: findUnmatchedLocalSentNodes detects rolled-back & sent-elsewhere orphan records while preserving unsent drafts and respecting truncatedBytes', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');

    // Simulate Antigravity transcript where step 0 was rolled back/edited-in-place
    const agyLines = [
      JSON.stringify({
        step_index: 0,
        type: 'USER_INPUT',
        created_at: '2026-12-14T09:25:06Z',
        content: '<USER_REQUEST>\n我的antigravity任务做完经常不弹窗了\n</USER_REQUEST>'
      }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '原因如下' }),
      JSON.stringify({
        step_index: 0,
        type: 'USER_INPUT',
        created_at: '2026-12-15T03:34:56Z',
        content: '<USER_REQUEST>\n软件里的session对话应该展示session id，点一下自动复制\n</USER_REQUEST>'
      }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: '已加上 session id' }),
      JSON.stringify({
        step_index: 2,
        type: 'USER_INPUT',
        created_at: '2026-12-19T02:43:05Z',
        content: '<USER_REQUEST>\n有新对话是啥意思\n</USER_REQUEST>'
      }),
      JSON.stringify({ step_index: 3, type: 'PLANNER_RESPONSE', content: '解释如下' })
    ];

    const parsed = logMod.parseDialogLogLines(agyLines.join('\n'), 'Antigravity');
    const existingNodes = [
      {
        id: 'n_rolled_back',
        title: 'Antigravity 不弹窗原因',
        promptText: '我的antigravity任务做完经常不弹窗了',
        isSentLocked: true,
        status: 'done',
        attachments: []
      },
      {
        id: 'n_matched',
        title: '会话加 session id 标签',
        promptText: '软件里的session对话应该展示session id，点一下自动复制',
        isSentLocked: true,
        status: 'done',
        attachments: []
      },
      {
        id: 'n_sent_elsewhere',
        title: '「单项目整理」两功能讲清用途',
        promptText: '[/compact](slashCommand;compact) 「单项目整理」里界面上这2个功能有啥用',
        isSentLocked: true,
        status: 'done',
        attachments: [{ name: 'shot.png', path: '/tmp/shot.png', kind: 'image' }]
      },
      {
        id: 'n_unsent_draft',
        title: '还没发的草稿',
        promptText: '等会儿再发的新想法草稿',
        isSentLocked: false,
        status: 'draft',
        attachments: []
      }
    ];

    const candidates = logMod.extractSyncableUserPromptsFromLog(parsed, existingNodes);
    const unmatched = logMod.findUnmatchedLocalSentNodes(parsed, existingNodes, candidates);
    assert.deepEqual(
      unmatched.map((u) => ({ nodeId: u.nodeId, orderIndex: u.orderIndex, attachmentCount: u.attachmentCount })),
      [
        { nodeId: 'n_rolled_back', orderIndex: 1, attachmentCount: 0 },
        { nodeId: 'n_sent_elsewhere', orderIndex: 3, attachmentCount: 1 }
      ],
      'must flag rolled-back and sent-elsewhere sent nodes, while excluding matched nodes and unsent drafts'
    );

    // Safety: truncated logs must never falsely flag early local nodes as unmatched
    const truncatedParsed = { ...parsed, truncatedBytes: true };
    assert.deepEqual(
      logMod.findUnmatchedLocalSentNodes(truncatedParsed, existingNodes, candidates),
      [],
      'truncated log must skip unmatched detection to avoid false positives'
    );
  });

  it('IT-175: PlannerStore 内存缓存命中避免重复读盘，patchNodeText 轻量增量落盘且不触发全量 onDidChange 广播', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-it175-store-'));
    const storagePath = path.join(tmpDir, 'planner-state.json');
    const store = new storeMod.PlannerStore(undefined, storagePath);
    try {
      const state = storeMod.createStarterState();
      const task = state.tasks[0];
      const targetNode = task.nodes[0];
      const initialCount = task.nodes.length;
      // 写入较大初始数据
      for (let i = 0; i < 40; i += 1) {
        task.nodes.push({
          ...targetNode,
          id: `node_bulk_${i}`,
          title: `历史记录 ${i}`,
          promptText: `第 ${i} 条长内容\n`.repeat(10),
          updatedAt: Date.now() - i * 1000
        });
      }
      await store.setState(state);

      const readsAfterSet = store.getDiskReadCount();
      for (let i = 0; i < 20; i += 1) {
        const snap = store.getState();
        assert.equal(snap.tasks[0].nodes.length, initialCount + 40);
      }
      assert.equal(
        store.getDiskReadCount(),
        readsAfterSet,
        'repeated getState() calls must hit in-memory cache without re-reading disk'
      );

      // 验证外部直接改磁盘文件能被 stat 校验立刻感知（不因缓存漏读）
      const extState = store.getState();
      extState.tasks[0].title = '外部进程改后的任务标题（用于校验缓存失效）';
      fs.writeFileSync(storagePath, `${JSON.stringify(extState, null, 2)}\n`, 'utf8');
      const reloaded = store.getState();
      assert.equal(reloaded.tasks[0].title, '外部进程改后的任务标题（用于校验缓存失效）');
      assert.equal(store.getDiskReadCount(), readsAfterSet + 1, 'external disk write must invalidate cache immediately');

      // 验证 patchNodeText 轻量增量写盘：不触发 onDidChange，触发 onDidPatchNodeText，且跨 WindowPlannerStore 实时送达
      let fullChangeCount = 0;
      const rootPatches: string[] = [];
      const winPatches: string[] = [];
      const winStore = store.createWindowView(task.id);
      const subChange = store.onDidChange(() => {
        fullChangeCount += 1;
      });
      const subWinChange = winStore.onDidChange(() => {
        fullChangeCount += 1;
      });
      const subPatch = store.onDidPatchNodeText((p) => {
        rootPatches.push(`${p.nodeId}:${p.field}:${p.value}`);
      });
      const subWinPatch = winStore.onDidPatchNodeText((p) => {
        winPatches.push(`${p.nodeId}:${p.field}:${p.value}`);
      });

      const readsBeforePatch = store.getDiskReadCount();
      for (let i = 1; i <= 5; i += 1) {
        const ok = await store.patchNodeText({
          taskId: task.id,
          nodeId: targetNode.id,
          field: 'promptText',
          value: `增量打字第 ${i} 轮\n正文保留不变`,
          hasRefsPatch: i === 5,
          refs: i === 5 ? [{ nodeId: 'node_bulk_1', taskId: task.id, scope: 'prompt', token: '「🔗历史记录 1」' }] : undefined,
          updatedAt: Date.now() + i
        });
        assert.equal(ok, true);
      }

      assert.equal(fullChangeCount, 0, 'patchNodeText must never fire full onDidChange broadcast');
      assert.equal(rootPatches.length, 5, 'root store must emit 5 lightweight patch events');
      assert.equal(winPatches.length, 5, 'WindowPlannerStore must forward all 5 lightweight patch events');
      assert.equal(store.getDiskReadCount(), readsBeforePatch, 'patchNodeText must not re-read disk synchronously');

      // 校验磁盘文件已持久化最终文本与 refs
      const diskJson = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
      const diskNode = diskJson.tasks[0].nodes.find((n: { id: string }) => n.id === targetNode.id);
      assert.equal(diskNode.promptText, '增量打字第 5 轮\n正文保留不变');
      assert.equal(diskNode.refs?.length, 1);
      assert.equal(diskNode.refs[0].nodeId, 'node_bulk_1');

      subChange.dispose();
      subWinChange.dispose();
      subPatch.dispose();
      subWinPatch.dispose();
      winStore.dispose();
    } finally {
      store.dispose();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('IT-183: 整理方案只标记真实覆盖节点，过期方案/漏项/自动归档全拦截，旧版分段基线不误抬高', async () => {
    const typesMod = require('../../src/plannerTypes') as typeof import('../../src/plannerTypes');
    const logMod = require('../../src/dialogLogReader') as typeof import('../../src/dialogLogReader');
    const coreMod = require('../../src/plannerCore') as typeof import('../../src/plannerCore');
    const now = Date.now();

    // 1) AI 漏项区分：显式返回但保持原标题算已覆盖；压根没返回的节点必须标为未覆盖
    const inputNodes = [
      { id: 'p1', orderIndex: 1, currentTitle: '原一', promptText: '一', status: 'done' as const, isSentLocked: true },
      { id: 'p2', orderIndex: 2, currentTitle: '原二', promptText: '二', status: 'done' as const, isSentLocked: true }
    ];
    const omittedPlan = logMod.parseSessionOutlineAiOutput(
      JSON.stringify({ summary: '标题', sections: [], items: [{ id: 'p1', title: '整理后一', parentId: '' }] }),
      inputNodes,
      { usedLogContext: false, engineLabel: '测试引擎' }
    );
    assert.equal(omittedPlan.nodes[0].aiCovered, true);
    assert.equal(omittedPlan.nodes[1].aiCovered, false, 'AI 漏掉的节点必须标记为未覆盖');
    const sameTitlePlan = logMod.parseSessionOutlineAiOutput(
      JSON.stringify({
        summary: '标题',
        sections: [],
        items: [
          { id: 'p1', title: '原一', parentId: '' },
          { id: 'p2', title: '原二', parentId: '' }
        ]
      }),
      inputNodes,
      { usedLogContext: false, engineLabel: '测试引擎' }
    );
    assert.equal(sameTitlePlan.nodes[0].aiCovered, true);
    assert.equal(sameTitlePlan.nodes[1].aiCovered, true, 'AI 显式返回但保持原标题属于正常覆盖');

    const tmpDir = makeTempDir('acp-it183-');
    const stateFile = path.join(tmpDir, 'planner-state.json');
    const seed: any = {
      version: 2,
      activeTaskId: 't_183',
      tasks: [
        {
          id: 't_183',
          title: 'IT-183 整理覆盖范围',
          firstPrompt: '测试',
          dialogs: [
            { id: 'd_partial', title: '部分覆盖会话', kind: 'dialog', sessionId: 's183p' },
            { id: 'd_zero', title: '毫无交集会话', kind: 'dialog', sessionId: 's183z' },
            { id: 'd_fresh', title: '新鲜方案会话', kind: 'dialog', sessionId: 's183f' },
            { id: 'd_stale', title: '过期方案会话', kind: 'dialog', sessionId: 's183s' },
            { id: 'd_auto', title: '自动归档会话', kind: 'dialog', sessionId: 's183a' }
          ],
          nodes: [
            storeMod.createNode({ id: 'p1', dialogId: 'd_partial', title: '原一', promptText: '一', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 'p2', dialogId: 'd_partial', title: '原二', promptText: '二', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 'z1', dialogId: 'd_zero', title: '零一', promptText: '零一', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 'f1', dialogId: 'd_fresh', title: '新一', promptText: '新一', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 's1', dialogId: 'd_stale', title: '过一', promptText: '过一', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 's2', dialogId: 'd_stale', title: '过二', promptText: '过二', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 'a1', dialogId: 'd_auto', title: '自一', promptText: '自一', status: 'done', isSentLocked: true }),
            storeMod.createNode({ id: 'a2', dialogId: 'd_auto', title: '自二', promptText: '自二', status: 'done', isSentLocked: true })
          ],
          unexpectedItems: [],
          updatedAt: now
        },
        {
          id: 't_183_src',
          title: '源主题',
          firstPrompt: '测试',
          dialogs: [],
          nodes: [storeMod.createNode({ id: 'm_src', dialogId: '', title: '移入节点', promptText: '移入节点' })],
          unexpectedItems: [],
          updatedAt: now
        },
        {
          id: 't_183_legacy',
          title: '旧版分段主题',
          firstPrompt: '测试',
          dialogs: [
            {
              id: 'd_legacy',
              title: '旧版已分段会话',
              kind: 'dialog',
              sessionId: 's183leg',
              sections: [{ id: 'sec_leg', title: '旧段' }]
            }
          ],
          nodes: [
            storeMod.createNode({ id: 'l1', dialogId: 'd_legacy', sectionId: 'sec_leg', title: '旧轮一', promptText: '旧轮一' }),
            storeMod.createNode({ id: 'l2', dialogId: 'd_legacy', title: '混入裸节点', promptText: '混入裸节点' })
          ],
          unexpectedItems: [],
          updatedAt: now
        }
      ]
    };
    fs.writeFileSync(stateFile, JSON.stringify(seed), 'utf8');
    const store = new storeMod.PlannerStore(undefined, stateFile);
    const posted: any[] = [];
    const fakeWv = {
      cspSource: "'self' acp:",
      postMessage(msg: unknown) {
        posted.push(msg);
        return true;
      }
    };
    const host = {
      getGlobalPref() {
        return undefined;
      },
      setGlobalPref() {},
      showConfirmModal() {
        return undefined;
      },
      updateAiJobs() {},
      updateOutlineJobs() {},
      notifyAiJobDone() {},
      clipboardReadText() {
        return '';
      },
      clipboardWriteText() {}
    } as any;
    const messenger = new coreMod.PlannerMessenger(store, host);
    messenger.registerWebview('sidebar', fakeWv);
    (messenger as any).ensureAiJobsLoaded();

    // 2) 部分覆盖 + AI 漏项：只把真实覆盖节点写入 outlineNodeIds/Count，新增/漏项节点不得被盖章
    let task = store.getState().tasks.find((t) => t.id === 't_183')!;
    let partialDlg = task.dialogs!.find((d) => d.id === 'd_partial')!;
    const partialRes = (messenger as any).applyOutlinePlanToDialog(task, partialDlg, omittedPlan, {
      applyTitles: true,
      applySections: false,
      applyIndent: false,
      applyDialogTitle: true
    });
    assert.equal(partialRes.applied, true);
    assert.equal(partialRes.coveredNodeCount, 1);
    assert.equal(partialDlg.title, '标题');
    assert.deepEqual(partialDlg.outlineNodeIds, ['p1']);
    assert.equal(partialDlg.outlineNodeCount, 1);
    const p2Node = task.nodes.find((n) => n.id === 'p2')!;
    assert.equal(p2Node.title, '原二', '未覆盖节点标题不得被改动');
    assert.equal(
      typesMod.isUnorganizedSessionDialog(partialDlg, 2, { nodeIds: ['p1', 'p2'] }),
      true,
      '部分覆盖后仍应保持未整理'
    );

    // 3) 方案与当前对话毫无交集：不得写入已整理标记，也不得改标题
    const zeroDlg = task.dialogs!.find((d) => d.id === 'd_zero')!;
    const zeroRes = (messenger as any).applyOutlinePlanToDialog(task, zeroDlg, omittedPlan, {
      applyTitles: true,
      applySections: false,
      applyIndent: false,
      applyDialogTitle: true
    });
    assert.equal(zeroRes.applied, false);
    assert.equal(zeroDlg.outlineAppliedAt, undefined);
    assert.equal(zeroDlg.title, '毫无交集会话');

    // 4) 一键应用全部：过期方案必须跳过并提示，新鲜方案正常应用
    const freshPlan = logMod.parseSessionOutlineAiOutput(
      JSON.stringify({ summary: '新鲜标题', sections: [], items: [{ id: 'f1', title: '新一整理', parentId: '' }] }),
      [{ id: 'f1', orderIndex: 1, currentTitle: '新一', promptText: '新一', status: 'done', isSentLocked: true }],
      { usedLogContext: false, engineLabel: '测试引擎' }
    );
    const stalePlan = logMod.parseSessionOutlineAiOutput(
      JSON.stringify({ summary: '过期标题', sections: [], items: [{ id: 's1', title: '过一整理', parentId: '' }] }),
      [{ id: 's1', orderIndex: 1, currentTitle: '过一', promptText: '过一', status: 'done', isSentLocked: true }],
      { usedLogContext: false, engineLabel: '测试引擎' }
    );
    const freshKey = (messenger as any).getAiJobKey('outline', 't_183', 'd_fresh');
    const staleKey = (messenger as any).getAiJobKey('outline', 't_183', 'd_stale');
    const baseJob = {
      kind: 'outline' as const,
      taskId: 't_183',
      status: 'ready' as const,
      engineLabel: '测试引擎',
      usedLogContext: false,
      startedAt: now - 1000,
      finishedAt: now,
      promptPreview: ''
    };
    (messenger as any).aiJobs.set(freshKey, { ...baseJob, jobKey: freshKey, dialogId: 'd_fresh', title: '新鲜方案会话', kindLabel: 'Session 整理', outlinePlan: freshPlan });
    (messenger as any).aiJobs.set(staleKey, { ...baseJob, jobKey: staleKey, dialogId: 'd_stale', title: '过期方案会话', kindLabel: 'Session 整理', outlinePlan: stalePlan });
    posted.length = 0;
    await (messenger as any).applyAllReadyOutlinePlans(fakeWv);
    task = store.getState().tasks.find((t) => t.id === 't_183')!;
    const freshDlg = task.dialogs!.find((d) => d.id === 'd_fresh')!;
    const staleDlg = task.dialogs!.find((d) => d.id === 'd_stale')!;
    assert.deepEqual(freshDlg.outlineNodeIds, ['f1']);
    assert.equal(freshDlg.title, '新鲜标题');
    assert.equal(staleDlg.outlineAppliedAt, undefined, '过期方案不得静默盖章');
    assert.ok((messenger as any).aiJobs.has(staleKey), '过期方案应保留待用户重新整理');
    assert.ok(
      posted.some(
        (m) => m && m.type === 'toastMessage' && String(m.text || '').includes('已跳过') && String(m.text || '').includes('1 个对话')
      ),
      '应明确提示跳过了过期方案'
    );

    // 5) 自动归档完成时发现对话新增节点：取消自动归档，不得置 archived
    const autoPlan = logMod.parseSessionOutlineAiOutput(
      JSON.stringify({ summary: '自动标题', sections: [], items: [{ id: 'a1', title: '自一整理', parentId: '' }] }),
      [{ id: 'a1', orderIndex: 1, currentTitle: '自一', promptText: '自一', status: 'done', isSentLocked: true }],
      { usedLogContext: false, engineLabel: '测试引擎' }
    );
    const autoKey = (messenger as any).getAiJobKey('outline', 't_183', 'd_auto');
    const autoRunId = 'run-auto-183';
    (messenger as any).aiJobs.set(autoKey, {
      jobKey: autoKey,
      kind: 'outline',
      taskId: 't_183',
      dialogId: 'd_auto',
      title: '自动归档会话',
      kindLabel: 'Session 整理并归档',
      status: 'running',
      runId: autoRunId,
      engineLabel: '测试引擎',
      usedLogContext: false,
      startedAt: now,
      autoArchiveOnComplete: true,
      promptPreview: ''
    });
    posted.length = 0;
    await (messenger as any).runSessionOutlineJob({
      jobKey: autoKey,
      runId: autoRunId,
      taskId: 't_183',
      dialogId: 'd_auto',
      dialogLabel: '自动归档会话',
      engineLabel: '测试引擎',
      usedLogContext: false,
      promptText: '',
      enrichedInputs: [{ id: 'a1', orderIndex: 1, currentTitle: '自一', promptText: '自一', status: 'done', isSentLocked: true }],
      mockJson: JSON.stringify({ summary: '自动标题', sections: [], items: [{ id: 'a1', title: '自一整理', parentId: '' }] })
    });
    task = store.getState().tasks.find((t) => t.id === 't_183')!;
    const autoDlg = task.dialogs!.find((d) => d.id === 'd_auto')!;
    assert.equal(autoDlg.archived, undefined, '后台整理期间新增节点时严禁自动归档');
    assert.equal(autoDlg.outlineAppliedAt, undefined, '过期方案不得被自动应用');
    const autoJob = (messenger as any).aiJobs.get(autoKey);
    assert.equal(autoJob?.status, 'ready');
    assert.ok(!autoJob?.autoArchiveOnComplete, '应取消自动归档标记并保留为待预览');
    assert.ok(
      posted.some((m) => m && m.type === 'toastMessage' && String(m.text || '').includes('取消自动归档')),
      '应给出取消自动归档的大白话提示'
    );
    assert.ok(autoPlan.nodes[0].aiCovered);

    // 6) 旧版已分段基线：全部节点已分段仍算已整理；混入未分段裸节点必须判为未整理，且移动节点时基线只计已分段节点
    const legacyDlgForCheck = {
      id: 'd_legacy_chk',
      kind: 'dialog' as const,
      sessionId: 's183chk',
      sections: [{ id: 'sec_leg', title: '旧段' }]
    };
    assert.equal(
      typesMod.isUnorganizedSessionDialog(legacyDlgForCheck, 2, {
        nodeIds: ['l1', 'l2'],
        sectionedNodeIds: ['l1', 'l2']
      }),
      false,
      '所有节点都已分段的历史老对话不应被误判未整理'
    );
    assert.equal(
      typesMod.isUnorganizedSessionDialog(legacyDlgForCheck, 2, {
        nodeIds: ['l1', 'l2'],
        sectionedNodeIds: ['l1']
      }),
      true,
      '混入未分段裸节点后必须判为未整理'
    );
    const srcTask = store.getState().tasks.find((t) => t.id === 't_183_src')!;
    const legacyTask = store.getState().tasks.find((t) => t.id === 't_183_legacy')!;
    const moveRes = storeMod.moveNodesToTask(srcTask, legacyTask, ['m_src'], 'd_legacy');
    assert.equal(moveRes.movedCount, 1);
    const legacyDlg = legacyTask.dialogs!.find((d) => d.id === 'd_legacy')!;
    assert.equal(legacyDlg.outlineNodeCount, 1, '旧版分段基线只应计入已归属旧分段的节点，不得把裸节点抬高进基线');
    assert.equal(
      typesMod.isUnorganizedSessionDialog(legacyDlg, 3, {
        nodeIds: ['l1', 'l2', 'm_src'],
        sectionedNodeIds: ['l1']
      }),
      true
    );
    store.dispose();
  });

  it('IT-185: 全量写盘对 .bak 复用 30 秒节流，主状态仍逐次安全落盘', async () => {
    const dir = makeTempDir('acp-it185-bak-');
    const filePath = path.join(dir, 'planner-state.json');
    const store = new storeMod.PlannerStore(createMockExtensionContext(), filePath);
    const makeStateWith = (title: string) => {
      const task = storeMod.createEmptyTask(title);
      task.nodes = [storeMod.createNode({
        id: 'n_' + title,
        title,
        promptText: title,
        growthKind: 'main',
        status: 'draft',
        dialogId: task.dialogs![0].id,
        dialogMode: 'inherit'
      })];
      return { version: 2 as const, activeTaskId: task.id, tasks: [task] };
    };
    try {
      await store.setState(makeStateWith('第一版'));
      await store.setState(makeStateWith('第二版'));
      const bak1 = fs.readFileSync(`${filePath}.bak`, 'utf8');
      assert.ok(bak1.includes('第一版'), '首次覆写应生成上一版 .bak');

      await store.setState(makeStateWith('第三版'));
      const bak2 = fs.readFileSync(`${filePath}.bak`, 'utf8');
      assert.equal(bak2, bak1, '30 秒节流窗口内连续写盘不得反复同步重写 .bak');
      const current = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      assert.equal(current.tasks[0].title, '第三版', '主状态文件仍必须逐次落盘');

      (store as unknown as { lastBakWrittenAt: number }).lastBakWrittenAt = Date.now() - 31_000;
      await store.setState(makeStateWith('第四版'));
      const bak3 = fs.readFileSync(`${filePath}.bak`, 'utf8');
      assert.ok(bak3.includes('第三版'), '超过 30 秒窗口后应恢复写入最新上一版 .bak');
      const current4 = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      assert.equal(current4.tasks[0].title, '第四版');
    } finally {
      store.dispose();
    }
  });
});
