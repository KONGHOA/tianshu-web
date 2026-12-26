export interface IntTermEntry {
  title: string;
  desc: string;
}

/** 数据接入中心统一专业术语词典（纯业务通俗风格：是什么 / 解决什么问题 / 什么时候用，≤ 3 行） */
export const INT_TERM_GLOSSARY = {
  full_sync: {
    title: '全量同步',
    desc: '每次执行都把源表全部数据搬到目标表，适合小表或首次初始化装载。'
  },
  watermark: {
    title: '增量水位',
    desc: '记录「已同步到哪」的时间戳或序号标记，下次只搬新数据，实现断点续传。'
  },
  cdc: {
    title: '变更数据捕获（CDC）',
    desc: '订阅数据库变更日志，增删改一发生就秒级捕获，比定时增量更实时。'
  },
  sync_mode: {
    title: '同步方式',
    desc: '全量适合小表初始化；增量水位只搬新数据支持断点续传；变更数据捕获（CDC）监听日志实现秒级同步。'
  },
  missed_fire: {
    title: '失火补偿',
    desc: '定时任务错过的批次如何处理：「跳过过期批次」不补跑、直接跑下一周期；「立即补跑一次」会先补执行一次。'
  },
  partition_parallel: {
    title: '分片并行',
    desc: '把大表按分片列切成多块多线程同时读，提速用；分片列建议选分布均匀的数值主键。'
  },
  fetch_size: {
    title: '拉取批大小',
    desc: '一次网络传输从源库拉取的行数，批量搬运远快于逐行读取；设得过大则会增加内存占用。'
  },
  savepoint: {
    title: '断点存档',
    desc: '流作业暂停时保存当前处理进度，恢复后从存档点继续运行，不丢不重。'
  },
  checkpoint: {
    title: '自动检查点',
    desc: '流作业按固定间隔（默认 30 秒）自动存档，故障后自动回到最近存档点续跑。'
  },
  backpressure: {
    title: '背压',
    desc: '下游处理不过来时压力向上游传导的现象，持续偏高说明需要扩资源或调高并行度。'
  },
  schema_gate: {
    title: '表结构变更门禁',
    desc: '源表结构变了（加删列、改类型）时作业的处理策略：严格阻断、自动加列演化或忽略继续。'
  },
  ga240_cols: {
    title: '公共管理列注入（可自定义）',
    desc: '按所选模板自动追加审计与溯源管理列（如主记录ID、入库时间、密级、备注），支持任意增删改与源列同名冲突智能处置。'
  },
  dirty_policy: {
    title: '异常脏数据处置',
    desc: '不达标数据的去向：旁路写入问题数据隔离库人工处置、静默跳过，或遇到异常数据立即报错停作业。'
  },
  upsert: {
    title: '存在即更新（UPSERT）',
    desc: '按主键判断有则更新、无则插入，重复执行不会报主键冲突（具备幂等性）。'
  },
  scsbdh: {
    title: '原失败对账单号',
    desc: '对账失败发起补采重发时，新账单自动携带的原失败对账单号，用于串联补采溯源链。'
  },
  hocon: {
    title: '同步作业脚本',
    desc: '平台自动编译生成的作业执行脚本，表单向导与拓扑画布最终都会编译成它下发同步引擎执行。'
  },
  cron: {
    title: '定时表达式（Cron）',
    desc: '用 6~7 段字符定义周期运行时间的规则（如 0 0 2 * * ? 为每天凌晨 2 点），点击「预览」可查看未来 5 次执行时刻。'
  },
  parallelism: {
    title: '并发并行度',
    desc: '作业同时启动的处理线程数；调高可加快同步，但会同步增加源库与目标库的读写压力。'
  },
  read_limit_rps: {
    title: '读取限流（行/秒）',
    desc: '限制每秒从源库最多读取的行数（0 表示不限速），用于防止同步作业打满线上业务库。'
  },
  two_pc: {
    title: '两阶段提交（精确一次）',
    desc: '先预写数据再统一确认提交的事务机制，可确保异常重跑时数据不丢不重。'
  },
  virtual_table: {
    title: '虚拟表',
    desc: 'Kafka、SFTP/FTP、HTTP 接口等无固定表结构，通过虚拟表登记字段与类型后即可像库表一样配置同步。'
  },
  reconcile_213: {
    title: '数据对账',
    desc: '核对供方发出与接方入库的条数、大小及指纹是否一致；一致自动或人工销账，有差异可一键补采。'
  },
  conservation_213: {
    title: '加工守恒核账',
    desc: '核验二次加工过程数据不丢失：贴源输入总数 = 标化入库数 + 主键去重数 + 问题数据隔离库拦截数。'
  },
  schema_deduce: {
    title: '字段结构推演',
    desc: '运行前沿链路自动推算每个节点的输出列，提前发现断链、环路或缺失必填配置。'
  },
  dry_run: {
    title: '试运行样本对比',
    desc: '仅抽样源表少量数据在内存演练清洗与质检分流，绝不写入目标库，适合上线前核验。'
  },
  ga201_dual_track: {
    title: '双轨数据归一化',
    desc: '保留原始字段值不变，同时生成标准化衍生列（如 18 位身份证、规范手机号），兼顾溯源与比对。'
  },
  config_shade: {
    title: '国密 SM4 配置脱敏',
    desc: '编译作业脚本时自动使用国密 SM4 加密密码与密钥，页面预览与日志均不暴露明文。'
  },
  complement: {
    title: '历史补数',
    desc: '按指定历史日期批量回跑定时任务，用于新任务回溯历史数据或补齐漏跑批次。'
  },
  p75_latency: {
    title: '通道健康检测延迟',
    desc: '周期性检测源库与引擎连通耗时；P75 表示 75% 的检测耗时低于该值，更能反映常态响应速度。'
  },
  lob_to_oss: {
    title: '大字段转存对象存储',
    desc: '将源表 BLOB/CLOB/二进制大字段自动上传至对象存储并按 SHA-256 去重，仅把解耦链接回写至目标库，批同步与实时流统一生效。'
  }
} as const satisfies Record<string, IntTermEntry>;

export type IntTermKey = keyof typeof INT_TERM_GLOSSARY;

export const JOB_MODE_OPTIONS = [
  { label: '离线批同步', value: 'BATCH' },
  { label: '实时流同步（变更数据捕获 CDC）', value: 'STREAMING' },
  { label: '整库多表同步', value: 'MULTI_TABLE' }
];

export const JOB_MODE_LABEL: Record<string, string> = {
  BATCH: '离线批同步',
  STREAMING: '实时流（CDC）',
  MULTI_TABLE: '整库多表'
};

export const PIPELINE_STAGE_OPTIONS = [
  { label: 'ODS 贴源接入', value: 'INGEST_ODS' },
  { label: '流式融合落标', value: 'STREAM_FUSED' },
  { label: '标准落标加工', value: 'STD_PROCESS' }
];

export const SUBMIT_CHANNEL_OPTIONS = [
  { label: '定时编排 + 集群执行（推荐）', value: 'DOLPHIN_ZETA_REST' },
  { label: '调度托管执行', value: 'DOLPHIN_NATIVE_SEATUNNEL' },
  { label: '实时常驻引擎', value: 'ZETA_DIRECT' },
  { label: '平台内置执行器（单机轻量）', value: 'LOCAL_FALLBACK' }
];

export const SUBMIT_CHANNEL_SHORT: Record<string, string> = {
  DOLPHIN_ZETA_REST: '集群定时',
  DOLPHIN_NATIVE_SEATUNNEL: '调度托管',
  ZETA_DIRECT: '常驻引擎',
  LOCAL_FALLBACK: '内置执行'
};

export const SYNC_TYPE_OPTIONS = [
  { label: '全量同步', value: 'FULL' },
  { label: '增量水位同步', value: 'INCREMENT' },
  { label: '变更数据捕获（CDC）', value: 'CDC' }
];

export const SCHEMA_GATE_OPTIONS = [
  { label: '严格阻断并告警', value: 'GATE_STOP' },
  { label: '自动加列演化', value: 'EVOLVE' },
  { label: '忽略结构变更', value: 'IGNORE' }
];

export const DIRTY_POLICY_OPTIONS = [
  { label: '旁路写入问题数据隔离库', value: 'ROUTE_TO_TABLE' },
  { label: '静默跳过异常行', value: 'SKIP' },
  { label: '立即报错停作业', value: 'FAIL' }
];

export const MISSED_FIRE_OPTIONS = [
  { label: '跳过过期批次', value: 'SKIP_MISSED' },
  { label: '立即补跑一次', value: 'FIRE_MISSED' }
];

export const MISSED_FIRE_LABEL: Record<string, string> = {
  SKIP_MISSED: '跳过过期批次',
  FIRE_MISSED: '立即补跑一次'
};

export const SCHEDULE_STATUS_LABEL: Record<string, string> = {
  ONLINE: '已上线',
  OFFLINE: '已下线',
  NONE: '未启用'
};

export const TRIGGER_TYPE_LABEL: Record<string, string> = {
  MANUAL: '手动触发',
  SCHEDULE: '定时触发',
  CRON: '定时触发',
  COMPLEMENT: '历史补数',
  RESEND: '对账补采',
  RERUN: '手动重跑',
  API: '接口触发'
};

export const HEALTH_STATUS_LABEL: Record<string, string> = {
  ONLINE: '在线',
  OFFLINE: '离线',
  DEGRADED: '降级',
  UNKNOWN: '待检测'
};

export const ENGINE_TYPE_LABEL: Record<string, string> = {
  SEATUNNEL_ZETA: '同步计算集群',
  DOLPHINSCHEDULER: '定时调度集群'
};

export const CONNECTOR_TYPE_OPTIONS = [
  { label: 'Kafka 消息流', value: 'KAFKA' },
  { label: 'FTP 文件服务', value: 'FTP' },
  { label: 'SFTP 安全传输包', value: 'SFTP' },
  { label: 'HTTP / REST 接口', value: 'HTTP' },
  { label: 'S3 对象存储', value: 'S3' }
];

export const LOB_LINK_FORMAT_OPTIONS = [
  { label: '标准解耦链接（oss://配置/桶/路径，推荐）', value: 'OSS_URI' },
  { label: '仅对象相对路径（ObjectKey）', value: 'OBJECT_KEY' },
  { label: '完整 HTTP 访问地址', value: 'HTTP_URL' }
];

export const LOB_KEY_STRATEGY_OPTIONS = [
  { label: '内容指纹去重（SHA-256 两级散列，推荐）', value: 'CAS_HASH' },
  { label: '主键分层路径（按主键目录归档）', value: 'PK_BASED' }
];

export const LOB_OVERSIZE_POLICY_OPTIONS = [
  { label: '超限报错阻断（FAIL）', value: 'FAIL' },
  { label: '跳过卸载保留原值（SKIP）', value: 'SKIP' },
  { label: '超限置空继续（NULL）', value: 'NULL' }
];

export const LOB_TOAST_POLICY_OPTIONS = [
  { label: '未变更大字段置空防误传（推荐）', value: 'KEEP_NULL' },
  { label: '透传原始占位符', value: 'PASSTHROUGH' }
];

export const PUBLIC_COL_VALUE_MODE_OPTIONS = [
  { label: '主键指纹哈希（自动按主键生成）', value: 'PK_HASH' },
  { label: '随机唯一标识（UUID）', value: 'UUID' },
  { label: '入库秒级时间戳（10位整数）', value: 'UNIX_SECONDS' },
  { label: '当前时间戳（TIMESTAMP）', value: 'NOW_TIMESTAMP' },
  { label: '当前时间14位串（yyyyMMddHHmmss）', value: 'NOW_DATETIME14' },
  { label: '固定常量值', value: 'CONST' },
  { label: '作业上下文变量', value: 'SYSTEM_VAR' },
  { label: '自定义 SQL 表达式', value: 'SQL_EXPR' }
];

export const PUBLIC_COL_DATA_TYPE_OPTIONS = [
  { label: 'VARCHAR(16)', value: 'VARCHAR(16)' },
  { label: 'VARCHAR(64)', value: 'VARCHAR(64)' },
  { label: 'VARCHAR(128)', value: 'VARCHAR(128)' },
  { label: 'VARCHAR(256)', value: 'VARCHAR(256)' },
  { label: 'BIGINT', value: 'BIGINT' },
  { label: 'INT', value: 'INT' },
  { label: 'TIMESTAMP', value: 'TIMESTAMP' },
  { label: 'DATE', value: 'DATE' }
];

export const PUBLIC_COL_CONFLICT_POLICY_OPTIONS = [
  { label: '保留源列，管理列自动加前缀改名（推荐）', value: 'RENAME_MANAGED' },
  { label: '保留源列，跳过注入该管理列', value: 'KEEP_SOURCE' },
  { label: '以管理列覆写同名源列', value: 'OVERWRITE_SOURCE' },
  { label: '发现同名立即阻断并提示修复', value: 'FAIL_FAST' }
];

export const PUBLIC_COL_ROW_CONFLICT_OPTIONS = [
  { label: '跟随全局策略', value: 'INHERIT' },
  { label: '管理列改名', value: 'RENAME_MANAGED' },
  { label: '保留源列跳过', value: 'KEEP_SOURCE' },
  { label: '覆写源列', value: 'OVERWRITE_SOURCE' },
  { label: '阻断报错', value: 'FAIL_FAST' }
];

export const PUBLIC_COL_SYSTEM_VAR_OPTIONS = [
  { label: 'collect_region（采集地行政区划）', value: 'collect_region' },
  { label: 'sensitivity_level（数据敏感级别）', value: 'sensitivity_level' },
  { label: 'job_code（作业编码）', value: 'job_code' },
  { label: 'job_name（作业名称）', value: 'job_name' },
  { label: 'batch_no（同步批次号）', value: 'batch_no' },
  { label: 'source_table（来源物理表）', value: 'source_table' },
  { label: 'source_ds_name（源数据源名）', value: 'source_ds_name' },
  { label: 'tenant_id（租户编号）', value: 'tenant_id' }
];

export const SCHEDULE_PRESET_OPTIONS = [
  { key: 'ONCE', label: '仅跑一次', desc: '手动触发单次搬运', cron: '', executionMode: 'ONCE', jobMode: 'BATCH' },
  {
    key: 'DAILY_02',
    label: '每天凌晨 02:00',
    desc: '常规 T+1 离线夜间入仓',
    cron: '0 0 2 * * ?',
    executionMode: 'PERIODIC',
    jobMode: 'BATCH'
  },
  {
    key: 'HOURLY',
    label: '每小时整点',
    desc: '小时级增量近实时追平',
    cron: '0 0 * * * ?',
    executionMode: 'PERIODIC',
    jobMode: 'BATCH'
  },
  {
    key: 'EVERY_15M',
    label: '每 15 分钟',
    desc: '高频业务表准实时轮询',
    cron: '0 0/15 * * * ?',
    executionMode: 'PERIODIC',
    jobMode: 'BATCH'
  },
  {
    key: 'REALTIME',
    label: '实时常驻（CDC）',
    desc: '秒级监听数据库变更日志',
    cron: '',
    executionMode: 'REALTIME',
    jobMode: 'STREAMING'
  },
  {
    key: 'CUSTOM',
    label: '自定义周期（Cron）',
    desc: '精细设置秒/分/时/周定时表达式',
    cron: '0 0 2 * * ?',
    executionMode: 'PERIODIC',
    jobMode: 'BATCH'
  }
] as const;

export const DEFAULT_STD_RAW_6_COLUMNS: Api.Integration.PublicColumnRule[] = [
  {
    colKey: 'zjlid',
    columnName: 'zjlid',
    displayName: '主记录唯一标识',
    enabled: true,
    dataType: 'VARCHAR(128)',
    valueMode: 'PK_HASH',
    pkColumns: '',
    algorithm: 'MURMUR64',
    conflictPolicy: 'INHERIT',
    conflictAlias: ''
  },
  {
    colKey: 'sjlyxtfldm',
    columnName: 'sjlyxtfldm',
    displayName: '数据来源系统分类代码',
    enabled: true,
    dataType: 'VARCHAR(16)',
    valueMode: 'CONST',
    constValue: '01',
    conflictPolicy: 'INHERIT',
    conflictAlias: ''
  },
  {
    colKey: 'cjd',
    columnName: 'cjd',
    displayName: '采集地行政区划',
    enabled: true,
    dataType: 'VARCHAR(16)',
    valueMode: 'SYSTEM_VAR',
    varName: 'collect_region',
    fallbackValue: '430000',
    conflictPolicy: 'INHERIT',
    conflictAlias: ''
  },
  {
    colKey: 'xxrksj',
    columnName: 'xxrksj',
    displayName: '信息入库时间(Unix秒)',
    enabled: true,
    dataType: 'BIGINT',
    valueMode: 'UNIX_SECONDS',
    conflictPolicy: 'INHERIT',
    conflictAlias: ''
  },
  {
    colKey: 'sjmgjb',
    columnName: 'sjmgjb',
    displayName: '数据记录敏感级别',
    enabled: true,
    dataType: 'VARCHAR(16)',
    valueMode: 'SYSTEM_VAR',
    varName: 'sensitivity_level',
    fallbackValue: '05',
    conflictPolicy: 'INHERIT',
    conflictAlias: ''
  },
  {
    colKey: 'bz',
    columnName: 'bz',
    displayName: '入库备注（选填）',
    enabled: true,
    dataType: 'VARCHAR(128)',
    valueMode: 'SYSTEM_VAR',
    varName: 'job_code',
    fallbackValue: 'tianshu-ingest',
    conflictPolicy: 'INHERIT',
    conflictAlias: ''
  }
];

export function createDefaultPublicColumnsConfig(enabled = true): Api.Integration.PublicColumnsConfig {
  return {
    enabled,
    templateCode: enabled ? 'STD_RAW_6' : 'NONE',
    defaultConflictPolicy: 'RENAME_MANAGED',
    conflictRenamePrefix: 'ts_',
    columns: DEFAULT_STD_RAW_6_COLUMNS.map(col => ({ ...col }))
  };
}

export interface PublicColumnConflictEntry {
  ruleName: string;
  finalName: string;
  collided: boolean;
  action: 'ADD' | 'RENAME_MANAGED' | 'KEEP_SOURCE' | 'OVERWRITE_SOURCE' | 'FAIL_FAST' | 'DISABLED';
  message: string;
}

export interface PublicColumnResolutionPreview {
  entries: PublicColumnConflictEntry[];
  warnings: string[];
  errors: string[];
  conflictCount: number;
  activeInjectCount: number;
}

/** 前端 0ms 实时冲突预演引擎（与后端 PublicColumnsEngine.resolveForTable 算法严格同源） */
export function resolvePublicColumnConflicts(
  upstreamColumnNames: string[],
  config: Partial<Api.Integration.PublicColumnsConfig> | null | undefined
): PublicColumnResolutionPreview {
  if (!config || config.enabled === false || !Array.isArray(config.columns) || !config.columns.length) {
    return { entries: [], warnings: [], errors: [], conflictCount: 0, activeInjectCount: 0 };
  }
  const normalizedPrefix = (config.conflictRenamePrefix || 'ts_').trim() || 'ts_';
  const globalPolicy = (config.defaultConflictPolicy || 'RENAME_MANAGED').toUpperCase();
  const occupied = new Set<string>(upstreamColumnNames.filter(Boolean).map(c => c.trim().toLowerCase()));
  const entries: PublicColumnConflictEntry[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  let conflictCount = 0;
  let activeInjectCount = 0;

  for (const rule of config.columns) {
    const rawName = (rule.columnName || '').trim();
    if (!rawName) continue;
    if (rule.enabled === false) {
      entries.push({
        ruleName: rawName,
        finalName: rawName,
        collided: false,
        action: 'DISABLED',
        message: '已关闭，不注入'
      });
      continue;
    }
    const lower = rawName.toLowerCase();
    if (!occupied.has(lower)) {
      occupied.add(lower);
      activeInjectCount += 1;
      entries.push({
        ruleName: rawName,
        finalName: rawName,
        collided: false,
        action: 'ADD',
        message: '无冲突，直接注入'
      });
      continue;
    }

    conflictCount += 1;
    const rowPolicy = (rule.conflictPolicy || 'INHERIT').toUpperCase();
    const effective = rowPolicy === 'INHERIT' || !rowPolicy ? globalPolicy : rowPolicy;

    if (effective === 'KEEP_SOURCE') {
      const msg = `源表已有「${rawName}」，保留源列并跳过注入管理列`;
      warnings.push(msg);
      entries.push({
        ruleName: rawName,
        finalName: rawName,
        collided: true,
        action: 'KEEP_SOURCE',
        message: msg
      });
    } else if (effective === 'OVERWRITE_SOURCE') {
      activeInjectCount += 1;
      const msg = `源表已有「${rawName}」，将使用管理列值覆写源列`;
      warnings.push(msg);
      entries.push({
        ruleName: rawName,
        finalName: rawName,
        collided: true,
        action: 'OVERWRITE_SOURCE',
        message: msg
      });
    } else if (effective === 'FAIL_FAST') {
      const msg = `源表已有同名列「${rawName}」，按阻断策略禁止保存/发布`;
      errors.push(msg);
      entries.push({
        ruleName: rawName,
        finalName: rawName,
        collided: true,
        action: 'FAIL_FAST',
        message: msg
      });
    } else {
      const baseCandidate = (rule.conflictAlias || '').trim() || `${normalizedPrefix}${rawName}`;
      let finalName = baseCandidate;
      let seq = 2;
      while (occupied.has(finalName.toLowerCase())) {
        finalName = `${baseCandidate}_${seq}`;
        seq += 1;
      }
      occupied.add(finalName.toLowerCase());
      activeInjectCount += 1;
      const msg = `与源列「${rawName}」同名，源列原样保留，管理列自动改名为「${finalName}」`;
      warnings.push(msg);
      entries.push({
        ruleName: rawName,
        finalName,
        collided: true,
        action: 'RENAME_MANAGED',
        message: msg
      });
    }
  }

  return { entries, warnings, errors, conflictCount, activeInjectCount };
}

const LIKELY_LOB_TYPE_RE =
  /(?:^|[^a-z])(blob|longblob|mediumblob|tinyblob|clob|nclob|bytea|binary|varbinary|longvarbinary|image|longtext|mediumtext|raw|bfile|bytes)(?:$|[^a-z])/i;

export function isLikelyLobType(dataType?: string): boolean {
  return Boolean(dataType && LIKELY_LOB_TYPE_RE.test(dataType.trim()));
}

export const FORMAT_TYPE_OPTIONS = [
  { label: 'JSON', value: 'json' },
  { label: 'CSV', value: 'csv' },
  { label: 'TEXT / BCP', value: 'text' },
  { label: 'XML', value: 'xml' },
  { label: 'Parquet', value: 'parquet' }
];

export const RUN_STATUS_TAG: Record<
  string,
  { label: string; type: 'default' | 'info' | 'success' | 'warning' | 'error' }
> = {
  PENDING: { label: '等待调度', type: 'default' },
  RUNNING: { label: '运行中', type: 'info' },
  PAUSED_SAVEPOINT: { label: '断点存档暂停', type: 'warning' },
  SUCCESS: { label: '执行成功', type: 'success' },
  FAILED: { label: '执行失败', type: 'error' },
  STOPPED: { label: '已停止', type: 'default' }
};

export const RECONCILE_STATUS_TAG: Record<
  string,
  { label: string; type: 'default' | 'info' | 'success' | 'warning' | 'error' }
> = {
  UNRECONCILED: { label: '未对账', type: 'default' },
  MATCHED: { label: '对账成功(待销账)', type: 'info' },
  FAILED: { label: '对账失败', type: 'error' },
  WRITTEN_OFF: { label: '已销账', type: 'success' },
  SUPERSEDED: { label: '已重发替代', type: 'warning' }
};

export const DIFF_CATEGORY_LABEL: Record<string, string> = {
  COUNT_MISMATCH: '条数差异',
  SIZE_MISMATCH: '大小差异',
  FINGERPRINT_MISMATCH: '指纹不一致',
  RANGE_MISMATCH: '起止ID断层',
  TIMEOUT_MISSING: '账单超时缺失'
};

export const ALERT_SEVERITY_TAG: Record<string, { label: string; type: 'info' | 'warning' | 'error' }> = {
  INFO: { label: '提示', type: 'info' },
  WARN: { label: '重要警告', type: 'warning' },
  CRITICAL: { label: '紧急严重', type: 'error' }
};

export const ALERT_CATEGORY_LABEL: Record<string, string> = {
  CHANNEL_DOWN: '通道断连',
  STREAM_ANOMALY: '实时流异常',
  BATCH_DELAY: '批处理异常',
  RECONCILE_FAIL: '数据对账失败',
  QUALITY_BREACH: '异常脏码超阈',
  BACKLOG_HIGH: '数据积压超阈'
};

export interface PaletteOperator {
  type: string;
  label: string;
  role: 'source' | 'transform' | 'police' | 'validator' | 'sink';
  desc: string;
  defaultConfig: Record<string, any>;
}

export interface PaletteGroup {
  key: string;
  title: string;
  items: PaletteOperator[];
}

/** 全量 7 组数据同步与治理算子库 */
export const SEATUNNEL_OPERATOR_GROUPS: PaletteGroup[] = [
  {
    key: 'source_db',
    title: '① 关系库与变更捕获（CDC）源',
    items: [
      {
        type: 'Jdbc',
        label: '关系数据库读取',
        role: 'source',
        desc: 'PG / MySQL / Oracle / 达梦 分片并行读取',
        defaultConfig: { splitSize: 8096, fetchSize: 1024, partitionColumn: '', partitionNum: 0 }
      },
      {
        type: 'DorisSource',
        label: '分析库 Doris 读取',
        role: 'source',
        desc: '高速列式高吞吐读取',
        defaultConfig: { tableName: '', queryFilter: '', readFields: '' }
      },
      {
        type: 'CDC',
        label: '变更数据捕获（CDC）',
        role: 'source',
        desc: 'PG / MySQL / Oracle 全增量实时日志捕获',
        defaultConfig: {
          startupMode: 'initial',
          slotName: 'tianshu_cdc_slot',
          decodingPluginName: 'pgoutput',
          serverId: 5601
        }
      }
    ]
  },
  {
    key: 'source_stream_file',
    title: '② 消息流 / 文件 / 接口源',
    items: [
      {
        type: 'Kafka',
        label: 'Kafka 消息流',
        role: 'source',
        desc: '关联虚拟表消费消息主题（JSON/CSV）',
        defaultConfig: { startMode: 'group_offsets', format: 'json', consumerGroup: 'tianshu_cg' }
      },
      {
        type: 'SftpFile',
        label: 'SFTP 传输包',
        role: 'source',
        desc: '自动忽略 .tmp 临时未写完文件',
        defaultConfig: {
          fileFormat: 'csv',
          fileFilterPattern: '^(?!.*\\.tmp$).*$',
          fieldDelimiter: ',',
          skipHeaderRowNumber: 1
        }
      },
      {
        type: 'FtpFile',
        label: 'FTP 文件',
        role: 'source',
        desc: 'FTP 目录批量文件接入（含 BCP/CSV）',
        defaultConfig: {
          fileFormat: 'csv',
          fileFilterPattern: '^(?!.*\\.tmp$).*$',
          fieldDelimiter: ',',
          skipHeaderRowNumber: 1
        }
      },
      {
        type: 'Http',
        label: 'HTTP / REST 接口',
        role: 'source',
        desc: 'REST 接口分页与定时轮询拉取',
        defaultConfig: { method: 'GET', format: 'json', pollIntervalMs: 0, contentField: '' }
      }
    ]
  },
  {
    key: 'transform_field',
    title: '③ 字段映射、清洗与解析',
    items: [
      {
        type: 'FieldMapper',
        label: '字段映射改名',
        role: 'transform',
        desc: '列改名、裁剪与重排序',
        defaultConfig: { field_mapper: {} }
      },
      {
        type: 'Filter',
        label: '字段保留 / 排除',
        role: 'transform',
        desc: '按白名单保留或黑名单排除指定字段',
        defaultConfig: { include_fields: [], exclude_fields: [] }
      },
      {
        type: 'Replace',
        label: '正则替换清洗',
        role: 'transform',
        desc: '字符串或正则表达式内容替换',
        defaultConfig: { replace_field: '', pattern: '', replacement: '', is_regex: true }
      },
      {
        type: 'Copy',
        label: '字段复制',
        role: 'transform',
        desc: '复制原列生成冗余或备份字段',
        defaultConfig: { fields: {} }
      },
      {
        type: 'Split',
        label: '字段拆分',
        role: 'transform',
        desc: '按分隔符将单列拆分为多列',
        defaultConfig: { separator: ',', split_field: '', output_fields: [] }
      },
      {
        type: 'RegexExtract',
        label: '正则提取',
        role: 'transform',
        desc: '从长文本按捕获组抽取结构化列',
        defaultConfig: { source_field: '', regex_pattern: '', output_fields: [] }
      },
      {
        type: 'JsonPath',
        label: 'JSON 路径展平',
        role: 'transform',
        desc: '从 JSON 报文抽取嵌套属性列',
        defaultConfig: { columns: [] }
      },
      {
        type: 'LobToOss',
        label: '大字段转存对象存储',
        role: 'transform',
        desc: 'BLOB/CLOB/二进制卸载至对象存储并回写链接（批流同源）',
        defaultConfig: {
          ossConfigId: null,
          ossConfigKey: '',
          bucket: '',
          prefix: 'tianshu-lob',
          fields: [],
          linkFormat: 'OSS_URI',
          keyStrategy: 'CAS_HASH',
          pkField: '',
          minBytes: 0,
          maxBytes: 52428800,
          oversizePolicy: 'FAIL',
          compressClob: false,
          decodeBase64: false,
          checkRemoteHead: false,
          uploadThreads: 4,
          emitSizeCol: false,
          emitHashCol: false,
          emitMimeCol: false,
          toastUnchangedPolicy: 'KEEP_NULL'
        }
      }
    ]
  },
  {
    key: 'police',
    title: '④ 标准落标与安全合规',
    items: [
      {
        type: 'GaDictMap',
        label: '标准码表落码',
        role: 'police',
        desc: '联动数据标准中心代码集与对照表自动转码',
        defaultConfig: {
          sourceColumn: 'xb',
          targetColumn: 'xb_dm',
          codeSetCode: 'DM00001',
          unmatchedPolicy: 'KEEP_RAW'
        }
      },
      {
        type: 'GaNorm201',
        label: '双轨数据归一化',
        role: 'police',
        desc: '保留原值并生成身份证/手机/MAC 标准化列',
        defaultConfig: { sourceColumn: 'sfzh', normRule: 'ID18_TO_15', normColumn: 'sfzh_norm', deId: '' }
      },
      {
        type: 'PublicColumns',
        label: '公共管理列（自定义模板）',
        role: 'police',
        desc: '按模板自由增删管理列并智能处置源列同名冲突',
        defaultConfig: {
          enabled: true,
          templateCode: 'STD_RAW_6',
          defaultConflictPolicy: 'RENAME_MANAGED',
          conflictRenamePrefix: 'ts_',
          columns: DEFAULT_STD_RAW_6_COLUMNS
        }
      },
      {
        type: 'GaPublic240',
        label: '标准管理公共列（兼容）',
        role: 'police',
        desc: '兼容旧任务公共列算子，支持升级为自定义冲突策略',
        defaultConfig: { pkColumns: 'id', sjlyxtfldm: '01', cjd: '430000', sjmgjb: '05', bz: 'tianshu-ingest' }
      },
      {
        type: 'FieldEncrypt',
        label: '敏感字段加解密',
        role: 'police',
        desc: '国密 SM4 / AES 字段级加解密',
        defaultConfig: { fields: ['sfzh'], algorithm: 'SM4_CBC', mode: 'encrypt', key: '' }
      },
      {
        type: 'FilterRowKind',
        label: '防物理删留痕',
        role: 'police',
        desc: '拦截变更捕获中的物理删除操作仅留痕',
        defaultConfig: { exclude_kinds: ['DELETE'] }
      }
    ]
  },
  {
    key: 'quality_sql',
    title: '⑤ SQL / 脱敏 / 质量门禁与多表',
    items: [
      {
        type: 'DataValidator',
        label: '数据质量门禁（双端口）',
        role: 'validator',
        desc: '不达标异常数据旁路自动分流至问题隔离库',
        defaultConfig: {
          row_error_handle_way: 'ROUTE_TO_TABLE',
          error_table: 'dqc_problem_records',
          field_rules: [{ field_name: 'id', rule_type: 'NOT_NULL' }]
        }
      },
      {
        type: 'Sql',
        label: 'SQL 清洗转换',
        role: 'transform',
        desc: 'SQL 表达式清洗、衍生与行级过滤',
        defaultConfig: { query: 'SELECT * FROM dual' }
      },
      {
        type: 'Calcite',
        label: '字段脱敏 SQL',
        role: 'transform',
        desc: '内置掩码与哈希脱敏函数',
        defaultConfig: {
          query: "SELECT *, MASK(phone, 3, 7, '*') AS phone_mask FROM dual",
          mask_fields: ['phone_mask']
        }
      },
      {
        type: 'TableRename',
        label: '多表名映射改名',
        role: 'transform',
        desc: '整库同步表名前缀/后缀统一改名',
        defaultConfig: { convert_case: 'LOWER', prefix: 'ods_', suffix: '' }
      },
      {
        type: 'TableMerge',
        label: '多表合并归集',
        role: 'transform',
        desc: '将分库分表路由合并写入统一目标表',
        defaultConfig: { target_table: 'ods_merged_table' }
      }
    ]
  },
  {
    key: 'sink_db',
    title: '⑥ 关系库与数仓输出',
    items: [
      {
        type: 'Doris',
        label: '分析库 Doris 写入',
        role: 'sink',
        desc: '高速批量写入 + 两阶段提交精确一次保障',
        defaultConfig: { schemaSaveMode: 'CREATE_SCHEMA_WHEN_NOT_EXIST', dataSaveMode: 'APPEND_DATA', enable2pc: true }
      },
      {
        type: 'JdbcSink',
        label: '关系库批量写入',
        role: 'sink',
        desc: 'PG / 达梦 / MySQL / Oracle 存在即更新（UPSERT）',
        defaultConfig: {
          batchSize: 2000,
          writeMode: 'UPSERT',
          schemaSaveMode: 'CREATE_SCHEMA_WHEN_NOT_EXIST',
          dataSaveMode: 'APPEND_DATA'
        }
      },
      {
        type: 'ProblemSink',
        label: '问题数据隔离库',
        role: 'sink',
        desc: '承接质量门禁红色旁路分流的异常数据',
        defaultConfig: { tableName: 'public.dqc_problem_records' }
      }
    ]
  },
  {
    key: 'sink_ext',
    title: '⑦ 消息 / 检索 / 图谱 / 文件输出',
    items: [
      {
        type: 'KafkaSink',
        label: 'Kafka 输出流',
        role: 'sink',
        desc: '精确一次语义写入下游消息主题',
        defaultConfig: { topic: 'tianshu_out_topic', format: 'json', semantics: 'EXACTLY_ONCE' }
      },
      {
        type: 'OpenSearch',
        label: '全文检索库写入',
        role: 'sink',
        desc: '全文索引与高速检索写入',
        defaultConfig: { hosts: 'http://localhost:9200', index: 'tianshu_idx', primaryKeys: 'id' }
      },
      {
        type: 'NebulaGraph',
        label: '知识图谱写入',
        role: 'sink',
        desc: '关系图谱顶点/边批量入图',
        defaultConfig: {
          graphAddress: '127.0.0.1:9669',
          spaceName: 'tianshu_kg',
          dataType: 'VERTEX',
          tagName: 'person'
        }
      },
      {
        type: 'SftpFileSink',
        label: 'SFTP 文件输出',
        role: 'sink',
        desc: '按目录落盘 CSV/JSON 交换包',
        defaultConfig: { path: '/data/export', fileFormat: 'csv', fieldDelimiter: ',' }
      },
      {
        type: 'FtpFileSink',
        label: 'FTP 文件输出',
        role: 'sink',
        desc: '按 FTP 路径落盘文本文件',
        defaultConfig: { path: '/data/export', fileFormat: 'csv', fieldDelimiter: ',' }
      },
      {
        type: 'HttpSink',
        label: 'HTTP 回调推送',
        role: 'sink',
        desc: '逐条或批量推送至下游 REST 接口',
        defaultConfig: { url: 'http://localhost:8080/webhook', retry: 3 }
      }
    ]
  }
];

const OPERATOR_LABEL_MAP: Record<string, string> = Object.fromEntries(
  SEATUNNEL_OPERATOR_GROUPS.flatMap(g => g.items.map(item => [item.type, item.label]))
);

export function getOperatorLabel(type?: string): string {
  if (!type) return '算子';
  return OPERATOR_LABEL_MAP[type] || type;
}

export const ORG_LAYER_SHORT_LABEL: Record<string, string> = {
  SOURCE: '来源业务库',
  CONVERGE: '汇聚库',
  ORIGINAL: '原始库',
  RESOURCE: '资源库',
  TOPIC: '主题库',
  KNOWLEDGE: '知识库',
  SPECIAL: '业务/专题库',
  ELEMENT_INDEX: '业务要素索引库'
};

export function formatOrgLayerLabel(code?: string): string {
  if (!code) return '资源库';
  return ORG_LAYER_SHORT_LABEL[code.trim().toUpperCase()] || code;
}
