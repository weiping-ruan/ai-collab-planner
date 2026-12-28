/** 项目用时与精力占比统计（Antigravity 对话日志只读统计） */
export type EnergyGranularity = 'day' | 'week' | 'total';

export type EnergyColorToken = 'ok' | 'warn' | 'primary' | 'purple' | 'teal' | 'rose';

export interface EnergyCategory {
  id: string;
  name: string;
  colorToken: EnergyColorToken;
  builtIn?: boolean;
}

export interface EnergyCategoryInput {
  id?: string;
  name: string;
  colorToken?: string;
}

export interface EnergySettingsInput {
  idleThresholdMinutes?: 10 | 15 | 30;
  alertWindowDays?: number;
  alertMinActiveMinutes?: number;
  alertToolMaxRatio?: number;
  alertLeadGapRatio?: number;
}

export interface EnergyProfile {
  version: 1;
  idleThresholdMinutes: 10 | 15 | 30;
  categories: EnergyCategory[];
  projectCategories: Record<string, string>;
  projectAliases: Record<string, string>;
  mergedInto: Record<string, string>;
  hiddenProjects: string[];
  /** 防上头常驻预警：滚动统计近 N 天（含今天），默认 7 天 */
  alertWindowDays: number;
  /** 防上头常驻预警：近 N 天有效活跃总时长不足该分钟数时静默不误报，默认 30 分钟 */
  alertMinActiveMinutes: number;
  /** 防上头常驻预警：工具开发占比达到该比例即预警，默认 0.55 */
  alertToolMaxRatio: number;
  /** 防上头常驻预警：工具开发占比领先业务推进达到该差值即预警，默认 0.15 */
  alertLeadGapRatio: number;
}

export interface EnergyStatsQuery {
  granularity: EnergyGranularity;
  /** 本地 YYYY-MM-DD，省略默认今天 */
  anchorDate?: string;
  forceRefresh?: boolean;
}

export type EnergyAlertLevel = 'normal' | 'warning' | 'unclassified' | 'empty';

/** 顶栏「防上头常驻预警」轻量状态：不可手动消除，只有真实数据恢复才自动消除 */
export interface EnergyAlertStatus {
  level: EnergyAlertLevel;
  windowDays: number;
  totalSeconds: number;
  businessSeconds: number;
  businessRatio: number;
  toolingSeconds: number;
  toolingRatio: number;
  uncategorizedSeconds: number;
  uncategorizedRatio: number;
  headline: string;
  detailHint: string;
  dismissible: false;
  lastUpdatedIso: string;
}

export interface EnergyCategoryBreakdown {
  categoryId: string;
  name: string;
  colorToken: string;
  activeSeconds: number;
  ratio: number;
  projectCount: number;
}

export interface EnergyTrendBucket {
  key: string;
  label: string;
  subLabel?: string;
  anchorDate: string;
  drillGranularity?: 'day' | 'week';
  totalSeconds: number;
  byCategory: Record<string, number>;
}

export interface EnergySessionDetail {
  conversationId: string;
  title: string;
  startIso: string;
  endIso: string;
  timeRangeLabel: string;
  activeSeconds: number;
  turnCount: number;
  includesBackgroundWork?: boolean;
}

export interface EnergyProjectRow {
  canonicalKey: string;
  displayName: string;
  rawName: string;
  categoryId: string;
  categoryName: string;
  colorToken: string;
  activeSeconds: number;
  ratio: number;
  sessionCount: number;
  mergedSources: Array<{ canonicalKey: string; displayName: string }>;
  connectedLibraryId?: string;
  sessions: EnergySessionDetail[];
}

export interface EnergyDiagnostics {
  excludedArchivedProjects: number;
  excludedArchivedConversations: number;
  excludedSubagents: number;
  excludedCli: number;
  skippedEmptyLogs: number;
  scannedTotal: number;
  cacheHits: number;
  lastUpdatedIso: string;
}

export interface EnergyAlertSettings {
  alertWindowDays: number;
  alertMinActiveMinutes: number;
  alertToolMaxRatio: number;
  alertLeadGapRatio: number;
}

export interface EnergyStatsPayload {
  granularity: EnergyGranularity;
  anchorDate: string;
  periodLabel: string;
  prevAnchorDate: string;
  nextAnchorDate: string;
  canGoNext: boolean;
  totalActiveSeconds: number;
  dedupedOnlineSeconds: number;
  showParallelHint: boolean;
  totalProjects: number;
  totalSessions: number;
  idleThresholdMinutes: 10 | 15 | 30;
  categories: EnergyCategory[];
  breakdown: EnergyCategoryBreakdown[];
  balanceHint: string;
  trendBuckets: EnergyTrendBucket[];
  projects: EnergyProjectRow[];
  hiddenProjectList: Array<{ canonicalKey: string; displayName: string }>;
  diagnostics: EnergyDiagnostics;
  alertStatus: EnergyAlertStatus;
  alertSettings: EnergyAlertSettings;
}

/** 由 Planner 主题/文件夹关联而来的项目名称映射 */
export interface EnergyConnectedProject {
  name: string;
  dirs: string[];
  /** 对应外部库索引 ID（若有） */
  libraryId?: string;
  /** 对应 Antigravity project_id（可选，用于按项目 ID 映射主题名） */
  agyProjectIds?: string[];
}
