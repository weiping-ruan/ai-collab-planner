export interface StoreMementoLike {
  get<T>(key: string, defaultValue?: T): T | undefined;
  update(key: string, value: unknown): PromiseLike<void> | void;
}

export interface StoreContextLike {
  workspaceState?: StoreMementoLike;
  globalState?: StoreMementoLike;
}

export interface StoreDisposableLike {
  dispose(): void;
}

export type DialogMode = 'inherit' | 'new';

export type GroupKind = 'dialog' | 'topic';

export type NodeStatus = 'draft' | 'waiting' | 'reviewing' | 'done';

export type GrowthKind = 'main' | 'deepen' | 'bundle' | 'unexpected';

export type UnexpectedImpact = 'none' | 'later' | 'blocking';

export type AttachmentScope = 'prompt' | 'waiting';

export type AttachmentKind = 'image' | 'file';

export type ContextPreferenceTag = 'with_context' | 'no_context';

export type TagCategoryId = 'nature' | 'followup';

export type TagSelectMode = 'single' | 'multi';

export interface TagSchemaOption {
  id: string;
  label: string;
  /** 收起态摘要短称（未填时单选显示「键: 值」，多选直接显示值） */
  summaryLabel?: string;
}

export interface TagSchemaKey {
  id: string;
  category: TagCategoryId;
  label: string;
  mode: TagSelectMode;
  options: TagSchemaOption[];
}

export interface PlanAttachment {
  id: string;
  name: string;
  path: string;
  kind: AttachmentKind;
  scope: AttachmentScope;
  createdAt: number;
}

export interface CriterionItem {
  id: string;
  text: string;
  done: boolean;
}

export interface CustomMetaItem {
  key: string;
  value: string;
}

export interface TaskProjectLink {
  id: string;
  title?: string;
  path: string;
  /**
   * 目录在主题中的身份：
   * - 'ai'：唯一主槽位「AI 库」（启动 AI 客户端 / 读取自定义指令的主目录）
   * - 'related'：自由扩展的「相关库」
   * 老数据缺省时会按备注中的「ai 库」或首个有效目录推导。
   */
  role?: 'ai' | 'related';
  /** 是否参与 AI 配置扫描；缺省或 true 表示参与，false 表示跳过 */
  scanEnabled?: boolean;
}

/**
 * 主题下的「活动模块」：把常用上下文文件夹/路径收成一组，写草稿时可一键挂上，
 * 复制草稿时自动把这些路径拼到末尾供终端 AI 读取。
 */
export interface TopicActiveModule {
  id: string;
  name: string;
  description: string;
  /** 模块说明（支持 Markdown，复制草稿时自动发给 AI，限长 4000 字） */
  contextNote?: string;
  keywords?: string[];
  paths: string[];
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
  /** 累计被草稿关联使用的次数（便于识别高频沉淀为正式规范；旧数据缺省） */
  useCount?: number;
}

export type AiToolConfigKind = 'claude' | 'antigravity' | 'codex' | 'cursor';

/**
 * 本机只读扫描出的 Antigravity 项目。
 * - id 对应 Antigravity 原生 project_id（与 conversation_summaries.project_id 一一对应）
 * - folderPaths 为该项目的挂载目录（纯对话项目可能为空）
 * - discoveredOnly 表示只在对话库里发现、没有对应的项目配置文件
 */
export interface AntigravityProjectInfo {
  id: string;
  name: string;
  folderPaths: string[];
  discoveredOnly?: boolean;
  conversationCount?: number;
}

export interface AiConfigSkillItem {
  key: string;
  tool: AiToolConfigKind;
  toolLabel: string;
  scope: 'project' | 'global';
  name: string;
  description: string;
  triggerHint: string;
  slashCommand?: string;
  filePath: string;
  sourcePath: string;
  sourceTitle?: string;
  kind: 'skill' | 'command' | 'agent';
  status: 'active' | 'shelved';
  shelvedReason?: string;
}

export interface AiConfigArtifactItem {
  key: string;
  tool: AiToolConfigKind;
  toolLabel: string;
  scope: 'project' | 'global';
  category: 'rule' | 'settings' | 'hook' | 'mcp' | 'plugin';
  name: string;
  summary: string;
  filePath: string;
  sourcePath: string;
  sourceTitle?: string;
  status: 'active' | 'shelved';
  shelvedReason?: string;
}

export interface AiConfigDirDetection {
  path: string;
  title?: string;
  scope: 'project' | 'global';
  exists: boolean;
  detectedTools: AiToolConfigKind[];
  skillCount: number;
  ruleCount: number;
  shelvedCount: number;
  mcpCount: number;
  hookCount: number;
}

export interface AiConfigToolSummary {
  tool: AiToolConfigKind;
  label: string;
  configured: boolean;
  scopes: Array<'project' | 'global'>;
  activeRuleCount: number;
  activeSkillCount: number;
  activeHookCount: number;
  activeMcpCount: number;
  shelvedCount: number;
}

export interface AiConfigProjectHighlight {
  title: string;
  detail: string;
  tool: AiToolConfigKind;
  toolLabel: string;
  filePath?: string;
}

export interface AiConfigScanSnapshot {
  scannedAt: number;
  includeGlobal: boolean;
  scannedPaths: string[];
  /** 从项目 README / package.json 提取的一句话产品定位概述 */
  projectOverview?: string;
  dirDetections: AiConfigDirDetection[];
  tools: AiConfigToolSummary[];
  skills: AiConfigSkillItem[];
  artifacts: AiConfigArtifactItem[];
  projectHighlights: AiConfigProjectHighlight[];
}

export interface ProductBuiltinAiFeatureItem {
  id: string;
  name: string;
  scenario: string;
  promptOrConfig: string;
  filePath?: string;
  /** 若该内置 AI 功能已升级为独立「子主题」调教，记录对应子主题 ID */
  linkedTaskId?: string;
}

export interface TaskAiConfigProfile {
  /** 是否附带扫描本机全局 AI 配置（~/.claude、~/.gemini 等），缺省或 true 表示开启 */
  includeGlobal?: boolean;
  /** 用户手动补充的「此项目下用 AI 必看备忘」 */
  manualNotes?: string;
  /** 用户在本主题下标记忽略/移出的条目 key 列表（仅影响本主题展示与写作助手，不影响外部 AI 工具实际配置） */
  shelvedKeys?: string[];
  /** 用户在「写作助手设置」里标星设为常用的动作指令 key 列表（优先展示在「未用 AI」快捷区） */
  quickKeys?: string[];
  /** 用户在「写作助手设置」里折进「不常用」抽屉的条目 key 列表（仅方便浏览管理，不影响任何 AI 推荐或功能） */
  collapsedBrowseKeys?: string[];
  /** 用户是否已手动调整过「常用快捷指令」（开启后内置模式也完全按 quickKeys 展示，允许取消默认保留项） */
  quickCustomized?: boolean;
  /** 已明确纳入本主题供写作助手使用的全局 Skill key 列表（全局 Skill 默认不自动混入本主题） */
  enabledGlobalSkillKeys?: string[];
  /** 用户针对单个 Skill 自定义的大白话使用场景说明（key -> 适用场景描述） */
  skillUsageNotes?: Record<string, string>;
  /** 所开发的产品自身是否开启「产品内置 AI 功能」盘点模块（纯脚本/无 AI 产品默认不开启） */
  hasProductBuiltinAi?: boolean;
  /** 人机协同整理的产品内置 AI 功能清单（人告知 AI -> AI 填 -> 人排版） */
  productBuiltinAiFeatures?: ProductBuiltinAiFeatureItem[];
  /** 上次盘点或修改产品内置 AI 功能的时间戳 */
  productBuiltinAiUpdatedAt?: number;
  /** 最近一次一键扫描的完整快照 */
  snapshot?: AiConfigScanSnapshot;
}

export interface PlanDialogSection {
  id: string;
  title: string;
  collapsed?: boolean;
}

export interface PlanDialog {
  id: string;
  /** 仅 'topic' 待办分组默认使用标题；'dialog' Session 对话框可选命名 */
  title?: string;
  sessionId: string;
  isNew?: boolean;
  /** 'topic' = 待办（未确定对话框的需求指令，无 Session ID）；'dialog' = Session 对话框（已安排对话框的需求指令） */
  kind?: GroupKind;
  /** Session 下按时间轴从上到下划分的需求条分段（体现上下文从基础到演进的跨度） */
  sections?: PlanDialogSection[];
  /** true = 已归档的沉寂对话/已完成主题（从主视线收进底部抽屉，可随时还原） */
  archived?: boolean;
  /** 归档时间（毫秒时间戳，用于判断上次模块同步后是否有新归档对话；旧数据缺省） */
  archivedAt?: number;
  /** 对话使用的 AI 产品（如 Claude Code、Antigravity、Codex 等） */
  aiTool?: string;
  /** Antigravity 等创建时冻结工作区权限的 Session：独立记录本对话实际有权限的文件夹目录（不随主题后续改目录自动覆写） */
  workspacePaths?: string[];
  /** 手动填写或选定的本地原始对话文件路径（分析上下文、还原实际对话全貌时以此文件为准） */
  logFilePath?: string;
  /** 对话线性分段地图、表述落点与末端续接判断摘要（可人工填写或由 AI 结合本地 Log 总结） */
  contextSummary?: string;
  /** 纵向多轮交互中显影出的真实需求与隐性约束 */
  realNeed?: string;
  /** 高价值洞察评估与可复用资产/个人成就沉淀笔记 */
  assetValue?: string;
  /** 最近一次应用 Session 整理的时间戳（用于区分“尚未整理”与“已完成 Session 整理”） */
  outlineAppliedAt?: number;
  /** 最近一次应用 Session 整理时该 Session 的节点数量（此后只要新增 ≥1 条需求指令即重新视为未整理） */
  outlineNodeCount?: number;
  /** 最近一次应用 Session 整理时已覆盖的节点 ID 列表（用于识别删旧增新后总数不变的新增需求指令） */
  outlineNodeIds?: string[];
  /** Session 最近活跃时间戳（毫秒，导入或新建时记录，默认按最近活跃降序排列） */
  lastActiveAt?: number;
}

export interface NodeOriginContext {
  taskId?: string;
  taskTitle: string;
  dialogId?: string;
  dialogTitle?: string;
  linkedNodeId?: string;
  linkedNodeTitle?: string;
  contextNote?: string;
  capturedAt: number;
}

export interface NodeReference {
  nodeId: string;
  taskId?: string;
  scope?: AttachmentScope;
  /** 正文中的内联引用短标记（例如「🔗登录态同…」），用于在编辑框内原位高亮/超链并展开给 AI */
  token?: string;
}

export interface PlanNode {
  id: string;
  title: string;
  growthKind: GrowthKind;
  status: NodeStatus;
  promptText: string;
  /** 方案2：已发出指令后锁定上文为只读对照，并在下方书写等待期补充说明 */
  isSentLocked?: boolean;
  sentCardCollapsed?: boolean;
  waitingNotes?: string;
  attachments?: PlanAttachment[];
  /** 关联的其他需求指令引用（按 prompt / waiting 区块存储，支持跨任务引用与超链跳转/分屏） */
  refs?: NodeReference[];
  criteria: CriterionItem[];
  extraNotes: string;
  parentId?: string;
  dialogId?: string;
  /** 所属 Session 下的需求条分组 ID */
  sectionId?: string;
  dialogMode: DialogMode;
  sessionId: string;
  dependsOnId: string;
  collapsed: boolean;
  children: PlanNode[];
  waitingStartedAt?: number;
  /** 待办池/待办主题阶段的可选意向 AI 产品，转入物理对话时自动带入对话框 */
  aiTool?: string;
  /** 底部属性区填写的可扩展自定义附加信息（键值对） */
  customMeta?: CustomMetaItem[];
  /** 可配置键/值标签体系选中值：keyId -> optionId[] */
  tagValues?: Record<string, string[]>;
  /** 兼容旧版字段（reconcileState 会迁移到 tagValues） */
  highYield?: boolean;
  howToImplement?: boolean;
  contextPreference?: ContextPreferenceTag;
  useWorktree?: boolean;
  /** 自由标签列表（多选短标签） */
  tags?: string[];
  /** 当前草稿关联的首个活动模块 id（兼容单模块与旧数据；多选时与 activeModuleIds[0] 保持同步） */
  activeModuleId?: string;
  /** 当前草稿关联的多个活动模块 id 列表（按挂入顺序去重；仅 1 个时可缺省而只保留 activeModuleId） */
  activeModuleIds?: string[];
  /** 仅本次复制排除的模块路径（不改模块定义，旧数据缺省） */
  excludedModulePaths?: string[];
  /** 仅本次复制排除关联模块的模块说明（单模块兼容字段，旧数据缺省） */
  excludeModuleContextNote?: boolean;
  /** 多模块场景下按模块 id 单独排除的模块说明列表（不改模块定义，旧数据缺省） */
  excludedModuleNoteIds?: string[];
  /** 从项目对话/待办剥离移入「技术待办」时自动凝固的轻量来源上下文（不绑 Session ID） */
  originContext?: NodeOriginContext;
  /** Session 整理提炼的一句话定论/结果注记，供左栏悬停预览与长期回溯使用 */
  outcomeNote?: string;
  updatedAt: number;
}

export interface UnexpectedItem {
  id: string;
  content: string;
  sourceNodeId: string;
  impact: UnexpectedImpact;
  requiresMainRerun: boolean;
  resolved: boolean;
  linkedNodeId: string;
  createdAt: number;
}

export interface PlannerTask {
  id: string;
  title: string;
  /** True when archived (hidden from active task switcher, restorable anytime). */
  archived?: boolean;
  /** Optional parent root theme task ID (strictly max 2 levels: parent -> child). */
  parentTaskId?: string;
  /** Optional linked local folder or .code-workspace path for quick Explorer jump (primary fallback). */
  projectPath?: string;
  /** Optional multiple linked folders/files with optional custom titles (e.g. 源代码, 规范). */
  projectLinks?: TaskProjectLink[];
  /** Optional task background notes / description. */
  description?: string;
  /** Optional core goal & definition-of-done for this task. */
  goalSummary?: string;
  /** Optional key constraints, tech boundaries, or pitfalls to watch out for. */
  constraintsNotes?: string;
  /** Extensible custom key-value metadata for future feature cooperation. */
  customMeta?: CustomMetaItem[];
  /** 本主题关联目录与本机 AI 工具配置扫描档案 */
  aiConfig?: TaskAiConfigProfile;
  /** 本主题的活动模块列表（可选，旧数据缺省） */
  activeModules?: TopicActiveModule[];
  /** 写作助手里是否显示「近期现场素材」（默认关闭，兼容隔离测试环境） */
  recentFilesEnabled?: boolean;
  /** 近期现场素材目录（缺省按 ~/Downloads 处理） */
  recentFilesDir?: string;
  /** 同主题上次刚用过的活动模块 id（用于新建草稿时提示沿用） */
  lastUsedModuleId?: string;
  /** 上次应用或确认模块同步的时间（ISO 时间戳） */
  modulesLastSyncedAt?: string;
  /** 上次应用或确认模块同步时的 git HEAD（短哈希，失败则缺省） */
  modulesLastSyncedCommit?: string;
  /**
   * 本主题绑定的 Antigravity 项目 ID（严格按 project_id 1:1 同步对话）。
   * - 缺省（undefined）：继承主主题的 agyProjectIds
   * - 显式数组（含 []）：表示主题自身的绑定设置（[] = 明确不绑定）
   */
  agyProjectIds?: string[];
  rootSessionId: string;
  firstPrompt: string;
  dialogs?: PlanDialog[];
  nodes: PlanNode[];
  unexpectedItems: UnexpectedItem[];
  updatedAt: number;
}

export interface TodoLimitModalItem {
  nodeId: string;
  title: string;
  groupLabel: string;
  status: NodeStatus;
  childCount: number;
}

export interface TodoLimitModalPayload {
  taskId: string;
  taskTitle: string;
  limit: number;
  currentCount: number;
  intentLabel: string;
  canAttachAsChild: boolean;
  items: TodoLimitModalItem[];
}

export interface TodoLimitModalResult {
  action: 'markDone' | 'deleteTodo' | 'attachAsChild' | 'openSettings' | 'cancel';
  targetNodeId?: string;
}

export interface PlannerState {
  version: 2;
  activeTaskId: string;
  tasks: PlannerTask[];
  /** 可配置的键/值标签体系（分「需求类型与性质」「后续处理」两大类） */
  tagSchema?: TagSchemaKey[];
  /** 防囤积限定：当前主题「待办池 / 待办分组」未完成一级待办上限（默认 3，设为 0 表示不限制） */
  maxTopLevelTodos?: number;
  /** 跨主题通用「适用场景规定」（builtin:<id> 或全局 Skill/Workflow key -> 大白话何时点它/忌用/前提规定） */
  globalSkillUsageNotes?: Record<string, string>;
}

export interface PlannerStateSummary {
  taskCount: number;
  dialogCount: number;
  archivedDialogCount: number;
  nodeCount: number;
  attachmentCount: number;
}

export interface EmbeddedAttachmentAsset {
  name: string;
  mimeType?: string;
  kind?: AttachmentKind;
  originalPath: string;
  base64: string;
}

export interface PlannerBackupBundle {
  bundleFormat: 'ai-collab-planner-backup';
  bundleVersion: 1;
  exportedAt: string;
  summary: PlannerStateSummary;
  state: PlannerState;
  embeddedAttachments: Record<string, EmbeddedAttachmentAsset>;
  skippedAttachments?: string[];
}

export type BackupImportMode = 'replace' | 'merge';

export interface BackupSnapshotInfo {
  filePath: string;
  fileName: string;
  sourceKind: 'bak' | 'hourly' | 'pre-shrink' | 'pre-external' | 'pre-restore' | 'other';
  mtimeMs: number;
  summary: PlannerStateSummary;
}

export interface ImportBackupResult {
  mode: BackupImportMode;
  restoredAttachments: number;
  preRestoreBackupPath?: string;
  summary: PlannerStateSummary;
}

export interface ExternalOverwriteEvent {
  backupPath?: string;
  prevSummary: PlannerStateSummary;
  nextSummary?: PlannerStateSummary;
  reason: 'corrupt' | 'starter' | 'shrink';
}

export interface ParsedBackupPayload {
  isBundle: boolean;
  exportedAt?: string;
  state: PlannerState;
  embeddedAttachments: Record<string, EmbeddedAttachmentAsset>;
}

export interface NodeTextPatchPayload {
  taskId: string;
  nodeId: string;
  field: 'promptText' | 'waitingNotes';
  value: string;
  refs?: NodeReference[];
  hasRefsPatch?: boolean;
  updatedAt: number;
}

export interface PlannerStoreLike extends StoreDisposableLike {
  readonly onDidChange: (listener: (e: PlannerState) => unknown) => StoreDisposableLike;
  readonly onDidPatchNodeText?: (listener: (e: NodeTextPatchPayload) => unknown) => StoreDisposableLike;
  readonly onDidDetectExternalOverwrite: (listener: (e: ExternalOverwriteEvent) => unknown) => StoreDisposableLike;
  setStorageFilePath(explicitPath?: string): string;
  getStorageFilePath(): string;
  clearWindowActiveTask(): void;
  setWindowActiveTask(taskId: string): PlannerState;
  getState(): PlannerState;
  getActiveTask(): PlannerTask;
  setState(nextState: PlannerState): Promise<boolean>;
  patchNodeText?(patch: NodeTextPatchPayload): Promise<boolean>;
  listAvailableBackups(): BackupSnapshotInfo[];
  exportBackupBundle(options?: { maxAttachmentBytes?: number }): PlannerBackupBundle;
  restoreFromBackupFile(
    filePath: string,
    mode: BackupImportMode,
    attachmentTargetDir?: string
  ): Promise<ImportBackupResult>;
  importBackupText(
    rawText: string,
    mode: BackupImportMode,
    attachmentTargetDir?: string
  ): Promise<ImportBackupResult>;
}
