export const JOB_MODE_OPTIONS = [
  { label: '离线批同步 (BATCH)', value: 'BATCH' },
  { label: '实时流同步 (STREAMING)', value: 'STREAMING' },
  { label: '整库多表 (MULTI_TABLE)', value: 'MULTI_TABLE' }
];

export const PIPELINE_STAGE_OPTIONS = [
  { label: 'ODS 贴源接入', value: 'INGEST_ODS' },
  { label: '流式融合落标', value: 'STREAM_FUSED' },
  { label: '240 标化加工', value: 'STD_PROCESS' }
];

export const SUBMIT_CHANNEL_OPTIONS = [
  { label: 'DS 3.4.3 编排 + Zeta REST（推荐）', value: 'DOLPHIN_ZETA_REST' },
  { label: 'DS 3.4.3 原生 SeaTunnel 插件', value: 'DOLPHIN_NATIVE_SEATUNNEL' },
  { label: 'SeaTunnel Zeta 常驻直连', value: 'ZETA_DIRECT' },
  { label: '本地轻量执行器（单机兜底）', value: 'LOCAL_FALLBACK' }
];

export const SYNC_TYPE_OPTIONS = [
  { label: '全量同步 (FULL)', value: 'FULL' },
  { label: '增量水位同步 (INCREMENT)', value: 'INCREMENT' },
  { label: '实时日志捕获 (CDC)', value: 'CDC' }
];

export const SCHEMA_GATE_OPTIONS = [
  { label: '严格门禁阻断 (GATE_STOP)', value: 'GATE_STOP' },
  { label: '自动加列演化 (EVOLVE)', value: 'EVOLVE' },
  { label: '忽略结构变更 (IGNORE)', value: 'IGNORE' }
];

export const DIRTY_POLICY_OPTIONS = [
  { label: '旁路写入 232 问题库 (ROUTE_TO_TABLE)', value: 'ROUTE_TO_TABLE' },
  { label: '静默跳过脏行 (SKIP)', value: 'SKIP' },
  { label: '遇到脏行立即熔断 (FAIL)', value: 'FAIL' }
];

export const CONNECTOR_TYPE_OPTIONS = [
  { label: 'Apache Kafka', value: 'KAFKA' },
  { label: 'FTP 文件服务', value: 'FTP' },
  { label: 'SFTP 安全传输包', value: 'SFTP' },
  { label: 'HTTP / REST 接口', value: 'HTTP' },
  { label: 'S3 对象存储', value: 'S3' }
];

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
  PAUSED_SAVEPOINT: { label: '保态暂停', type: 'warning' },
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
  RECONCILE_FAIL: '213 对账失败',
  QUALITY_BREACH: '232 脏码超阈',
  BACKLOG_HIGH: '233 积压红线'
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

/** Q4 全量 7 组 SeaTunnel + 政法增强算子库 */
export const SEATUNNEL_OPERATOR_GROUPS: PaletteGroup[] = [
  {
    key: 'source_db',
    title: '① 关系库与 CDC 输入源',
    items: [
      {
        type: 'Jdbc',
        label: '关系库 JDBC',
        role: 'source',
        desc: 'PG / MySQL / Oracle / DM8 分片并发读',
        defaultConfig: { splitSize: 8096, fetchSize: 1024, partitionColumn: '', partitionNum: 0 }
      },
      {
        type: 'DorisSource',
        label: 'Apache Doris 读取',
        role: 'source',
        desc: 'Arrow Flight / FE 8030 原生高吞吐读',
        defaultConfig: { tableName: '', queryFilter: '', readFields: '' }
      },
      {
        type: 'CDC',
        label: '实时日志 CDC',
        role: 'source',
        desc: 'PG / MySQL / Oracle 全增量实时捕获',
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
        desc: '关联虚拟表消费 Topic 流 (JSON/CSV)',
        defaultConfig: { startMode: 'group_offsets', format: 'json', consumerGroup: 'tianshu_cg' }
      },
      {
        type: 'SftpFile',
        label: 'SFTP 传输包',
        role: 'source',
        desc: '自动忽略 .tmp 临时文件（212 合规）',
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
        desc: 'REST API 分页与轮询拉取',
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
        desc: 'include_fields / exclude_fields',
        defaultConfig: { include_fields: [], exclude_fields: [] }
      },
      {
        type: 'Replace',
        label: '正则替换清洗',
        role: 'transform',
        desc: '字符串/正则内容替换',
        defaultConfig: { replace_field: '', pattern: '', replacement: '', is_regex: true }
      },
      {
        type: 'Copy',
        label: '字段复制 (Copy)',
        role: 'transform',
        desc: '复制原列生成冗余/备份字段',
        defaultConfig: { fields: {} }
      },
      {
        type: 'Split',
        label: '字段拆分 (Split)',
        role: 'transform',
        desc: '按分隔符拆分为多列',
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
        label: 'JSONPath 展平',
        role: 'transform',
        desc: '从 JSON 报文抽取嵌套属性列',
        defaultConfig: { columns: [] }
      }
    ]
  },
  {
    key: 'police',
    title: '④ 政法落标与安全合规 (GA)',
    items: [
      {
        type: 'GaDictMap',
        label: 'GA 标准码表落码',
        role: 'police',
        desc: '联动标准中心 306 套代码集与对照表',
        defaultConfig: {
          sourceColumn: 'xb',
          targetColumn: 'xb_dm',
          codeSetCode: 'DM00001',
          unmatchedPolicy: 'KEEP_RAW'
        }
      },
      {
        type: 'GaNorm201',
        label: '201 双轨归一化',
        role: 'police',
        desc: '保原值 + 身份证/手机/MAC 归一化列',
        defaultConfig: { sourceColumn: 'sfzh', normRule: 'ID18_TO_15', normColumn: 'sfzh_norm', deId: '' }
      },
      {
        type: 'GaPublic240',
        label: '240 六大公共列',
        role: 'police',
        desc: '自动注入 zjlid/sjlyxtfldm/cjd/xxrksj/sjmgjb/bz',
        defaultConfig: { pkColumns: 'id', sjlyxtfldm: '01', cjd: '430000', sjmgjb: '05', bz: 'tianshu-ingest' }
      },
      {
        type: 'FieldEncrypt',
        label: '敏感字段加解密',
        role: 'police',
        desc: '国密 SM4_CBC / AES_GCM 字段级加解密',
        defaultConfig: { fields: ['sfzh'], algorithm: 'SM4_CBC', mode: 'encrypt', key: '' }
      },
      {
        type: 'FilterRowKind',
        label: '防物理删留痕',
        role: 'police',
        desc: '拦截 CDC DELETE 仅留增量留痕',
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
        label: '232 质量门禁 (双端口)',
        role: 'validator',
        desc: '红线脏数据旁路自动分流至问题库',
        defaultConfig: {
          row_error_handle_way: 'ROUTE_TO_TABLE',
          error_table: 'dqc_problem_records',
          field_rules: [{ field_name: 'id', rule_type: 'NOT_NULL' }]
        }
      },
      {
        type: 'Sql',
        label: 'SeaTunnel SQL',
        role: 'transform',
        desc: 'SQL 表达式清洗、衍生与行级过滤',
        defaultConfig: { query: 'SELECT * FROM dual' }
      },
      {
        type: 'Calcite',
        label: 'Calcite 脱敏 SQL',
        role: 'transform',
        desc: '内置 MASK / MASK_HASH 脱敏函数',
        defaultConfig: {
          query: "SELECT *, MASK(phone, 3, 7, '*') AS phone_mask FROM dual",
          mask_fields: ['phone_mask']
        }
      },
      {
        type: 'TableRename',
        label: '多表名映射改名',
        role: 'transform',
        desc: '整库同步表名前缀/后缀改名',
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
    title: '⑥ 关系库与数仓输出 (Sink)',
    items: [
      {
        type: 'Doris',
        label: 'Apache Doris',
        role: 'sink',
        desc: 'StreamLoad 8030 + 2PC 精确一次写入',
        defaultConfig: { schemaSaveMode: 'CREATE_SCHEMA_WHEN_NOT_EXIST', dataSaveMode: 'APPEND_DATA', enable2pc: true }
      },
      {
        type: 'JdbcSink',
        label: '关系库批写',
        role: 'sink',
        desc: 'PG / DM8 / MySQL / Oracle Upsert',
        defaultConfig: {
          batchSize: 2000,
          writeMode: 'UPSERT',
          schemaSaveMode: 'CREATE_SCHEMA_WHEN_NOT_EXIST',
          dataSaveMode: 'APPEND_DATA'
        }
      },
      {
        type: 'ProblemSink',
        label: '232 脏数据问题库',
        role: 'sink',
        desc: '承接 DataValidator 红色旁路脏行',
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
        desc: 'EXACTLY_ONCE 写入下游主题',
        defaultConfig: { topic: 'tianshu_out_topic', format: 'json', semantics: 'EXACTLY_ONCE' }
      },
      {
        type: 'OpenSearch',
        label: 'OpenSearch 检索库',
        role: 'sink',
        desc: '全文索引与公安情报高速检索写入',
        defaultConfig: { hosts: 'http://localhost:9200', index: 'tianshu_idx', primaryKeys: 'id' }
      },
      {
        type: 'NebulaGraph',
        label: 'NebulaGraph 图谱',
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
        label: 'HTTP Webhook 推送',
        role: 'sink',
        desc: '逐条或批量推送至下游 REST 接口',
        defaultConfig: { url: 'http://localhost:8080/webhook', retry: 3 }
      }
    ]
  }
];
