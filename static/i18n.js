/**
 * Lightweight bilingual (Chinese / English) i18n helper for Antigravity Viewer.
 */

const STORAGE_KEY = 'agy-viewer-lang';

export const MESSAGES = {
  zh: {
    // Topbar & Shell
    tabReplay: '对话回放',
    tabTelemetry: 'Token 遥测',
    tabExecution: '执行分析',
    tabCodebase: '代码演化',
    searchPlaceholder: '全局搜索内容、命令、路径... (/)',
    sessionSelectTitle: '切换本地会话',
    sessionRefreshTitle: '刷新会话列表',
    themeToggleTitle: '切换亮/暗主题',
    langToggleTitle: '切换中文 / English',
    langToggleButton: 'EN',
    noLocalSessions: '未发现本地会话',
    switchingSession: '切换会话中...',
    switchFailed: '切换失败: {msg}',
    initFailed: '初始化失败: {msg}',

    // Search
    searchNoMatch: '未找到 "{query}" 的匹配结果',
    searchSummary: '匹配 {total} 处（显示前 {shown} 条）',
    searchClickHint: '点击跳转',

    // Empty State
    emptyTitle: '未检测到 Antigravity CLI 对话日志',
    emptyScannedDir: '已扫描目录：',
    emptyHint: '你可以通过以下方式加载日志：',

    // Lightbox
    lightboxPrev: '← 上一张',
    lightboxNext: '下一张 →',
    lightboxClose: '关闭 (Esc)',

    // Markdown & Diff
    copy: '复制',
    copied: '已复制',
    diffNoChange: '（无文本变更）',
    diffOmitted: '··· 省略 {count} 行未修改上下文 ···',

    // Replay View
    chaptersTitle: '章节目录 ({count})',
    chapterFilterPlaceholder: '筛选章节标题...',
    toggleSidebarBtn: '☰ 目录',
    toggleSidebarTitle: '折叠/展开目录',
    filterAll: '全部',
    filterChat: '仅对话',
    filterThinking: '含思考',
    filterMedia: '含图片',
    filterError: '含错误',
    allTools: '全部工具',
    allModels: '全部模型',
    showSystemMsgs: '显示系统消息',
    expandThinking: '展开思考链',
    expandToolOutputs: '展开工具输出',
    noMatchingChapters: '无匹配章节',
    loadingChapter: '正在加载章节数据...',
    loadChapterFailed: '加载章节 #{id} 失败',
    chapterInitial: 'Chapter 0 (Initial)',
    chapterNum: 'Chapter {id}',
    prevChapter: '← 上一章',
    nextChapter: '下一章 →',
    noMatchingTurns: '当前筛选条件下没有匹配的 Turn。',
    extraMetadata: '附加元数据 ({keys})',
    missingLocalFile: '未找到本地文件',
    missingLocalFileTitle: '本地文件不存在或位于外部目录',
    hasImageTitle: '含图片',
    hasErrorTitle: '含错误',
    planExitLabel: '🔀 规划 → 执行交接 (exit_plan_mode)',
    planEnterLabel: '🔁 返回规划模式 (enter_plan_mode)',
    moreLines: '... (还有 {count} 行)',
    expandAllOutput: '展开全部输出 ({count} 行)',
    sidebarChapters: '章节',
    sidebarTurns: '本页提问',
    modeReader: '阅读模式',
    modeTrace: '轨迹模式',
    filtersBtn: '筛选',
    resetFilters: '重置筛选',
    viewCheckpointSummary: '📌 查看压缩摘要',
    metaToggle: '元数据',
    processWorked: '已思考并执行 {ops}',
    processThoughtOnly: '已思考（{chars} 字符）',
    processOpsCount: '{count} 项操作',
    processItemCmd: '{count} 次命令',
    processItemRead: '读取 {count} 次',
    processItemEdit: '编辑 {count} 次',
    processItemWrite: '新建 {count} 次',
    processItemSearch: '搜索 {count} 次',
    processItemSteps: '更新进度 {count} 次',
    processItemPlan: '规划切换 {count} 次',
    processItemOther: '其他 {count} 次',

    // Telemetry View
    loadingTelemetry: '正在加载遥测数据...',
    kpiStepsTurns: '总步骤 / 对话轮次',
    kpiActiveDaysSub: '{turns} Turns · {days} 活跃天',
    kpiCacheRead: '缓存读取 Token (Cache Read)',
    kpiCacheHitRate: '缓存命中率 {rate}%',
    kpiInputOutput: '新增输入 / 输出 Token',
    kpiTotalOutput: '总计 {count} output',
    kpiPeakCtx: '单步上下文峰值 / 压缩次数',
    kpiCompactions: '{count} 次 Checkpoint 压缩',
    sawtoothTitle: '上下文膨胀与压缩锯齿图 (Input + Cache Read)',
    sawtoothSubtitle: '悬停查看单步详情，点击任意采样点直接跳转到对话回放对应步骤；紫色虚线为 Checkpoint 压缩',
    rangeStepLabel: '范围 Step:',
    applyRange: '应用区间',
    resetRange: '重置',
    noModelCallsInRange: '该区间内无模型调用数据',
    legendTotalCtx: 'Total Context (Input + Cache)',
    legendCacheRead: 'Cache Read',
    legendCheckpoint: 'Checkpoint Compaction (C1–C{count})',
    clickToJumpStep: '点击跳转到此步骤',
    modelBreakdownTitle: '双模型对比 (Planner vs Execution)',
    thinkingRateLabel: 'Thinking 占比: {rate}%',
    dailyChartTitle: '每日活跃与 Token 消耗',
    noDailyStats: '无每日统计',

    // Execution View
    loadingExecution: '正在加载执行分析...',
    heatmapTitle: '活跃时间热力图 (日期 × 24 小时)',
    heatmapSubtitle: '按本地时区统计每小时产出的 Step 密度',
    noActivityData: '无活跃数据',
    heatmapDayTotal: '当日合计 {total}',
    toolsStatsTitle: '工具调用频次与耗时统计',
    colToolName: '工具名',
    colCalls: '调用次数',
    colDistribution: '频次分布',
    colErrors: '错误',
    colBackground: '后台任务',
    colP50: 'P50 耗时',
    colP95: 'P95 耗时',
    colMax: '最大耗时',
    colTotalTime: '累计耗时',
    anomaliesTitle: '异常、错误与中断记录 ({count})',
    allTypes: '全部类型',
    noAnomalies: '无匹配异常记录',
    colChapter: '章节',
    colType: '类型',
    colTool: '工具',
    colTime: '时间',
    colSummary: '摘要',

    // Codebase View
    loadingCodebase: '正在分析代码库操作记录...',
    kpiUniqueFiles: '涉及唯一文件数',
    kpiDirsCount: '{count} 个目录',
    kpiFileOps: '读取 / 编辑 / 新建次数',
    kpiTotalFileOps: '总文件操作 {count} 次',
    kpiLineChurn: '累计代码行数变更',
    kpiLineChurnSub: '基于 edit_file 与 write_file 参数统计',
    topDirsTitle: '高频目录分布 (Top 12)',
    clearDirFilter: '清除目录筛选: {dir}',
    fileHotspotsTitle: '文件操作热点列表',
    searchFilesPlaceholder: '搜索文件名或路径...',
    colFile: '文件',
    colTotalOps: '总操作',
    colLineDelta: '+/- 行',
    colLastStep: '最后 Step',
    truncatedFilesNote: '仅显示前 200 项（共 {total} 项），请通过搜索或目录缩小范围。',
    selectFilePrompt: '点击左侧文件查看演化轨迹',
    timelineEvents: '时间轴事件 ({count})',
  },

  en: {
    // Topbar & Shell
    tabReplay: 'Replay',
    tabTelemetry: 'Telemetry',
    tabExecution: 'Execution',
    tabCodebase: 'Codebase',
    searchPlaceholder: 'Search content, commands, paths... (/)',
    sessionSelectTitle: 'Switch local session',
    sessionRefreshTitle: 'Refresh session list',
    themeToggleTitle: 'Toggle light / dark theme',
    langToggleTitle: 'Switch 中文 / English',
    langToggleButton: '中',
    noLocalSessions: 'No local sessions found',
    switchingSession: 'Switching session...',
    switchFailed: 'Switch failed: {msg}',
    initFailed: 'Initialization failed: {msg}',

    // Search
    searchNoMatch: 'No matches found for "{query}"',
    searchSummary: '{total} matches (showing first {shown})',
    searchClickHint: 'Click to jump',

    // Empty State
    emptyTitle: 'No Antigravity CLI transcripts found',
    emptyScannedDir: 'Scanned directory:',
    emptyHint: 'You can load a transcript using one of the commands below:',

    // Lightbox
    lightboxPrev: '← Prev',
    lightboxNext: 'Next →',
    lightboxClose: 'Close (Esc)',

    // Markdown & Diff
    copy: 'Copy',
    copied: 'Copied',
    diffNoChange: '(No text changes)',
    diffOmitted: '··· {count} unchanged context lines omitted ···',

    // Replay View
    chaptersTitle: 'Chapters ({count})',
    chapterFilterPlaceholder: 'Filter chapter titles...',
    toggleSidebarBtn: '☰ Outline',
    toggleSidebarTitle: 'Collapse / expand outline',
    filterAll: 'All',
    filterChat: 'Chat Only',
    filterThinking: 'Thinking',
    filterMedia: 'Images',
    filterError: 'Errors',
    allTools: 'All Tools',
    allModels: 'All Models',
    showSystemMsgs: 'System messages',
    expandThinking: 'Expand thinking',
    expandToolOutputs: 'Expand tool outputs',
    noMatchingChapters: 'No matching chapters',
    loadingChapter: 'Loading chapter data...',
    loadChapterFailed: 'Failed to load chapter #{id}',
    chapterInitial: 'Chapter 0 (Initial)',
    chapterNum: 'Chapter {id}',
    prevChapter: '← Prev',
    nextChapter: 'Next →',
    noMatchingTurns: 'No turns match the current filters.',
    extraMetadata: 'Extra Metadata ({keys})',
    missingLocalFile: 'Local file not found',
    missingLocalFileTitle: 'File missing locally or outside allowed directories',
    hasImageTitle: 'Has image',
    hasErrorTitle: 'Has error',
    planExitLabel: '🔀 Plan → Execution Handoff (exit_plan_mode)',
    planEnterLabel: '🔁 Return to Plan Mode (enter_plan_mode)',
    moreLines: '... ({count} more lines)',
    expandAllOutput: 'Show all output ({count} lines)',
    sidebarChapters: 'Chapters',
    sidebarTurns: 'Turns',
    modeReader: 'Reader',
    modeTrace: 'Trace',
    filtersBtn: 'Filters',
    resetFilters: 'Reset filters',
    viewCheckpointSummary: '📌 Checkpoint Summary',
    metaToggle: 'Metadata',
    processWorked: 'Thought & ran {ops}',
    processThoughtOnly: 'Thought ({chars} chars)',
    processOpsCount: '{count} ops',
    processItemCmd: '{count} cmd',
    processItemRead: '{count} read',
    processItemEdit: '{count} edit',
    processItemWrite: '{count} write',
    processItemSearch: '{count} search',
    processItemSteps: '{count} steps',
    processItemPlan: '{count} plan',
    processItemOther: '{count} other',

    // Telemetry View
    loadingTelemetry: 'Loading telemetry data...',
    kpiStepsTurns: 'Total Steps / Turns',
    kpiActiveDaysSub: '{turns} Turns · {days} active days',
    kpiCacheRead: 'Cache Read Tokens',
    kpiCacheHitRate: 'Cache hit rate {rate}%',
    kpiInputOutput: 'New Input / Output Tokens',
    kpiTotalOutput: 'Total {count} output',
    kpiPeakCtx: 'Peak Context / Compactions',
    kpiCompactions: '{count} Checkpoint compactions',
    sawtoothTitle: 'Context Growth & Compaction Sawtooth (Input + Cache Read)',
    sawtoothSubtitle: 'Hover for step details; click any point to jump to Replay. Dashed purple lines mark checkpoints.',
    rangeStepLabel: 'Step range:',
    applyRange: 'Apply',
    resetRange: 'Reset',
    noModelCallsInRange: 'No model calls in this range',
    legendTotalCtx: 'Total Context (Input + Cache)',
    legendCacheRead: 'Cache Read',
    legendCheckpoint: 'Checkpoint Compaction (C1–C{count})',
    clickToJumpStep: 'Click to jump to this step',
    modelBreakdownTitle: 'Model Breakdown (Planner vs Execution)',
    thinkingRateLabel: 'Thinking rate: {rate}%',
    dailyChartTitle: 'Daily Activity & Token Usage',
    noDailyStats: 'No daily statistics',

    // Execution View
    loadingExecution: 'Loading execution analytics...',
    heatmapTitle: 'Activity Heatmap (Date × 24 Hours)',
    heatmapSubtitle: 'Hourly step density in local display timezone',
    noActivityData: 'No activity data',
    heatmapDayTotal: 'Day total {total}',
    toolsStatsTitle: 'Tool Call Frequency & Latency',
    colToolName: 'Tool',
    colCalls: 'Calls',
    colDistribution: 'Distribution',
    colErrors: 'Errors',
    colBackground: 'Background',
    colP50: 'P50 Latency',
    colP95: 'P95 Latency',
    colMax: 'Max Latency',
    colTotalTime: 'Total Time',
    anomaliesTitle: 'Errors & Interruptions ({count})',
    allTypes: 'All Types',
    noAnomalies: 'No matching anomalies',
    colChapter: 'Chapter',
    colType: 'Type',
    colTool: 'Tool',
    colTime: 'Time',
    colSummary: 'Summary',

    // Codebase View
    loadingCodebase: 'Analyzing codebase operations...',
    kpiUniqueFiles: 'Unique Files Touched',
    kpiDirsCount: '{count} directories',
    kpiFileOps: 'Reads / Edits / Writes',
    kpiTotalFileOps: 'Total {count} file operations',
    kpiLineChurn: 'Cumulative Line Churn',
    kpiLineChurnSub: 'Estimated from edit_file & write_file args',
    topDirsTitle: 'Top Directories (Top 12)',
    clearDirFilter: 'Clear directory filter: {dir}',
    fileHotspotsTitle: 'File Hotspots',
    searchFilesPlaceholder: 'Filter by filename or path...',
    colFile: 'File',
    colTotalOps: 'Total',
    colLineDelta: '+/- Lines',
    colLastStep: 'Last Step',
    truncatedFilesNote: 'Showing top 200 of {total} files. Refine search or directory filter to narrow down.',
    selectFilePrompt: 'Select a file on the left to view its timeline',
    timelineEvents: 'Timeline Events ({count})',
  },
};

function detectInitialLang() {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  const navLang = globalThis.navigator?.language || 'zh-CN';
  return /^zh/i.test(navLang) ? 'zh' : 'en';
}

let currentLang = detectInitialLang();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'zh';
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, currentLang);
  } catch {
    // ignore
  }
  return currentLang;
}

export function toggleLang() {
  return setLang(currentLang === 'zh' ? 'en' : 'zh');
}

export function t(key, vars = {}) {
  const dict = MESSAGES[currentLang] || MESSAGES.zh;
  let str = dict[key];
  if (str === undefined) {
    str = MESSAGES.zh[key] ?? key;
  }
  return String(str).replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`
  );
}

export function applyStaticI18n(root = document) {
  if (root === document && document.documentElement) {
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  }
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
}
