export const STD_STATUS_TAG_MAP: Record<string, 'default' | 'info' | 'warning' | 'primary' | 'success' | 'error'> = {
  原始: 'default',
  草案: 'info',
  征求意见: 'warning',
  报批: 'primary',
  标准: 'success',
  未批准: 'error',
  废止: 'default'
};

export const ORDER_STATUS_TAG_MAP: Record<string, 'default' | 'info' | 'warning' | 'primary' | 'success' | 'error'> = {
  PENDING: 'warning',
  RETURNED: 'error',
  APPROVED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default'
};

export const ORDER_STATUS_LABEL_MAP: Record<string, string> = {
  PENDING: '审批中',
  RETURNED: '退回修改',
  APPROVED: '已批准生效',
  REJECTED: '否决归档',
  WITHDRAWN: '已撤回'
};

export const GA_ROLE_REVIEW_LABEL_MAP: Record<string, string> = {
  'A2.1': '待形式审查',
  'A2.2': '待技术评审',
  A1: '待终审批准',
  A3: '待提交人修改'
};

export const GA_ROLE_FULL_NAME_MAP: Record<string, string> = {
  'A2.1': '形式审查（注册员）',
  'A2.2': '技术评审（专家组）',
  A1: '终审批准（管理机构）',
  A3: '提交机构'
};

export function formatPendingReviewLabel(role?: string | null, stage?: string | null): string {
  if (role && GA_ROLE_REVIEW_LABEL_MAP[role]) {
    return GA_ROLE_REVIEW_LABEL_MAP[role];
  }
  return stage ? `审批中 · ${stage}` : '审批中';
}

export interface LifecycleBucket {
  key: 'published' | 'reviewing' | 'draft' | 'rejected' | 'deprecated';
  label: string;
  count: number;
  dotClass: string;
}

/**
 * 将标准实体列表按互斥生命周期拆分为完备集合，确保各分项之和恒等于列表总数
 */
export function buildLifecycleSummary(
  rows: Array<{ status?: string | null; activeOrderId?: CommonType.IdType | null }>
): { buckets: LifecycleBucket[]; publishedChanging: number } {
  let published = 0;
  let publishedChanging = 0;
  let reviewing = 0;
  let draft = 0;
  let rejected = 0;
  let deprecated = 0;

  for (const r of rows) {
    const st = r.status || '';
    if (st === '标准') {
      published += 1;
      if (r.activeOrderId) publishedChanging += 1;
    } else if (st === '废止') {
      deprecated += 1;
    } else if (st === '未批准') {
      rejected += 1;
    } else if (r.activeOrderId || st === '草案' || st === '征求意见' || st === '报批') {
      reviewing += 1;
    } else {
      draft += 1;
    }
  }

  const buckets: LifecycleBucket[] = [
    { key: 'published', label: '已发布', count: published, dotClass: 'bg-emerald-500' },
    { key: 'reviewing', label: '审批中', count: reviewing, dotClass: 'bg-amber-500' },
    { key: 'draft', label: '草稿', count: draft, dotClass: 'bg-slate-400' },
    { key: 'rejected', label: '未批准', count: rejected, dotClass: 'bg-rose-500' },
    { key: 'deprecated', label: '已废止', count: deprecated, dotClass: 'bg-slate-300 dark:bg-slate-500' }
  ];

  return {
    buckets: buckets.filter(item => item.count > 0),
    publishedChanging
  };
}

export const ACTION_TYPE_LABEL_MAP: Record<string, string> = {
  CREATE: '新增注册',
  CHANGE: '标准变更',
  DEPRECATE: '标准废止'
};

export const TARGET_TYPE_LABEL_MAP: Record<string, string> = {
  DE: '数据元 (DE)',
  DQ: '限定词 (DQ)',
  CODE_SET: '代码集 (CS)'
};

export const GA_ROLES = [
  { value: 'A3', label: 'A3 提交机构', desc: '起草注册、变更/废止申请、处理退回单' },
  { value: 'A2.1', label: 'A2.1 注册员', desc: '形式审查（原始 → 草案）' },
  { value: 'A2.2', label: 'A2.2 技术评审组', desc: '技术评审与征求意见（草案 → 征求意见 → 报批 / 废止技术审查）' },
  { value: 'A1', label: 'A1 数据元管理机构', desc: '终审批准发布与永久归档（报批 → 标准 / 批准废止）' }
] as const;

export const GA_DATA_TYPE_OPTIONS = [
  {
    label: '字符型 (string)',
    value: 'string',
    formats: ['c1', 'c2', 'c6', 'c18', 'c..50', 'c..100', 'c..200', '..ul']
  },
  { label: '数值型 (numeric)', value: 'numeric', formats: ['n..8', 'n..12', 'n..14,2', 'n..5,2', 'n..6,4'] },
  { label: '日期型 (date)', value: 'date', formats: ['d8', 'd6', 'd4'] },
  { label: '日期时间型 (datetime)', value: 'datetime', formats: ['d14', 'd12', 'd10'] },
  { label: '时间戳型 (timestamp)', value: 'timestamp', formats: ['ts3', 'ts6', 'ts9'] },
  { label: '时间型 (time)', value: 'time', formats: ['t6', 't4', 't2'] },
  { label: '布尔型 (boolean)', value: 'boolean', formats: ['bl'] },
  { label: '二进制型 (binary)', value: 'binary', formats: ['bn', 'bn(JPEG)', 'bn(PNG)', 'bn(PDF)'] }
];

export const GA_REP_TERM_OPTIONS = [
  { label: '代码', value: '代码', defaultType: 'string', defaultFormat: 'c..10', unit: '' },
  { label: '名称', value: '名称', defaultType: 'string', defaultFormat: 'c..100', unit: '' },
  { label: '号码', value: '号码', defaultType: 'string', defaultFormat: 'c..32', unit: '' },
  { label: '描述', value: '描述', defaultType: 'string', defaultFormat: 'c..500', unit: '' },
  { label: '日期', value: '日期', defaultType: 'date', defaultFormat: 'd8', unit: '' },
  { label: '日期时间', value: '日期时间', defaultType: 'datetime', defaultFormat: 'd14', unit: '' },
  { label: '金额', value: '金额', defaultType: 'numeric', defaultFormat: 'n..14,2', unit: '元' },
  { label: '量', value: '量', defaultType: 'numeric', defaultFormat: 'n..12,2', unit: '' },
  { label: '百分比', value: '百分比', defaultType: 'numeric', defaultFormat: 'n..5,2', unit: '%' },
  { label: '比率', value: '比率', defaultType: 'numeric', defaultFormat: 'n..6,4', unit: '' },
  { label: '指示符', value: '指示符', defaultType: 'boolean', defaultFormat: 'bl', unit: '' }
];

export const VALUE_DOMAIN_TYPE_OPTIONS = [
  { label: '标准代码集 (CODE_SET)', value: 'CODE_SET' },
  { label: '参考资料文号 (REFERENCE)', value: 'REFERENCE' },
  { label: '直接枚举列举 (INLINE_ENUM)', value: 'INLINE_ENUM' },
  { label: '区间/正则规则 (RULE_EXPR)', value: 'RULE_EXPR' },
  { label: '无特殊值域要求 (NONE)', value: 'NONE' }
];

export const NORM_RULE_OPTIONS = [
  { label: '身份证18位转15位兼容归一化 (ID18_TO_15)', value: 'ID18_TO_15', sample: '43010219900101123X' },
  { label: 'MAC地址去分隔符12位小写 (MAC_12)', value: 'MAC_12', sample: 'AA-BB:CC-11:22-33' },
  { label: '手机号提取后11位纯数字 (MOBILE_11)', value: 'MOBILE_11', sample: '+86 138-0013-8000' },
  { label: '虚拟身份账号全小写去空白 (VIRTUAL_LOWER)', value: 'VIRTUAL_LOWER', sample: '  WX_Police_001 ' },
  { label: 'URL去协议头与www.保留www1. (URL_NORM)', value: 'URL_NORM', sample: 'https://www.hnga.gov.cn/case' }
];

export const FUSION_ORG_OPTIONS = [
  { label: '01 网安部门', value: '01' },
  { label: '02 技侦部门', value: '02' },
  { label: '03 政法委协同', value: '03' },
  { label: '04 检察监督', value: '04' },
  { label: '05 法院执行', value: '05' }
];

export const RELATION_TYPE_OPTIONS = [
  { label: '派生自 (Derive-from)', value: 'Derive-from' },
  { label: '由...组成 (Compose-of)', value: 'Compose-of' },
  { label: '替代 (Replace-of)', value: 'Replace-of' },
  { label: '强关联配对 (Link-with)', value: 'Link-with' }
];

export const RULE_CATEGORY_OPTIONS = [
  { label: '清洗与归一化 (CLEAN)', value: 'CLEAN' },
  { label: '质量真校验器 (VALIDATE)', value: 'VALIDATE' },
  { label: '安全脱敏算子 (MASK)', value: 'MASK' },
  { label: '多引擎自定义UDF (CUSTOM_UDF)', value: 'CUSTOM_UDF' }
];

export const IMPL_TYPE_OPTIONS = [
  { label: '内置跨方言算子 (BUILTIN_OP)', value: 'BUILTIN_OP' },
  { label: '参数化SQL模板 (SQL_EXPR)', value: 'SQL_EXPR' },
  { label: '外部引擎自定义UDF (ENGINE_UDF)', value: 'ENGINE_UDF' }
];

export const TRIGGER_STAGE_OPTIONS = [
  { label: '转码前预清洗 (PRE_TRANSCODE)', value: 'PRE_TRANSCODE' },
  { label: '转码后质量复核 (POST_VALIDATE)', value: 'POST_VALIDATE' },
  { label: '出库共享脱敏 (EXPORT_MASK)', value: 'EXPORT_MASK' }
];

export const ON_ERROR_POLICY_OPTIONS = [
  { label: '旁路送 232 脏码隔离 (ROUTE_232_QUARANTINE)', value: 'ROUTE_232_QUARANTINE' },
  { label: '原值暂留待查 (KEEP_RAW)', value: 'KEEP_RAW' },
  { label: '异常置空 (SET_NULL)', value: 'SET_NULL' },
  { label: '阻断报错 (ABORT)', value: 'ABORT' }
];

export const SECURITY_DERIVE_POLICY_OPTIONS = [
  { label: '仅补填空值（保护人工标注）', value: 'AUTO_FILL_EMPTY' },
  { label: '强制同步覆盖物理列安全标签', value: 'FORCE_OVERRIDE' },
  { label: '仅生成安全建议待人工复核', value: 'MANUAL_REVIEW' }
];

export const DIALECT_OPTIONS = [
  { label: 'Apache Doris', value: 'doris' },
  { label: 'PostgreSQL 16', value: 'postgres' },
  { label: '达梦 DM8', value: 'dm8' },
  { label: 'MySQL', value: 'mysql' },
  { label: 'Spark SQL', value: 'spark' },
  { label: 'SeaTunnel', value: 'seatunnel' }
];

export const DQ_CATEGORY_OPTIONS = [
  { label: '时间', value: '时间' },
  { label: '地点', value: '地点' },
  { label: '角色', value: '角色' },
  { label: '主体', value: '主体' },
  { label: '状态', value: '状态' },
  { label: '方式', value: '方式' },
  { label: '业务', value: '业务' }
];

export const QUICK_APPROVAL_OPINIONS = [
  '符合 GA/DSJ 201-2019 与 GA/T 541 规范要求，同意流转下一节点。',
  '前置形式审查与编码规则校验通过，同意进入技术评审。',
  '技术口径、值域代码集及安全分级规则绑定完整，同意发布为现行标准。',
  '中文名称/说明口径不够清晰或缺失值域约束，请按规范补充后重提。'
];

export const COMMON_OBJECT_CLASSES = [
  '人员',
  '公民',
  '警情',
  '案件',
  '车辆',
  '单位',
  '地址',
  '物品',
  '证件',
  '移动电话'
];
export const COMMON_PROPERTY_TERMS = [
  '身份',
  '姓名',
  '性别',
  '民族',
  '婚姻状况',
  '编号',
  '编码',
  '通信号码',
  '详细描述',
  '时间'
];
export const COMMON_UNITS = [
  '元',
  '万元',
  '人',
  '件',
  '辆',
  '米',
  '千米',
  '平方米',
  '千克',
  '%',
  '秒',
  '分钟',
  '小时',
  '天'
];

export function formatDeVersion(de: Partial<Api.GovernanceStandard.StdDataElement>): string {
  const base = `${de.majorVer ?? 1}.${de.minorVer ?? 0}`;
  return de.dictVer ? `${base}.(${de.dictVer})` : base;
}

export function computeReversedNormCode(internalId?: string): string {
  if (!internalId) return '';
  const up = internalId.trim().toUpperCase();
  if (up.startsWith('DE') && up.length > 2) {
    return `${up.slice(2).split('').reverse().join('')}DE`;
  }
  return up.split('').reverse().join('');
}

export const ORG_LAYER_OPTIONS = [
  { label: 'ODS 贴源原始层', value: 'ODS' },
  { label: '240 原始库 (ORIGINAL_240)', value: 'ORIGINAL_240' },
  { label: '241 资源库 (RESOURCE_241)', value: 'RESOURCE_241' },
  { label: '242 主题库 (TOPIC_242)', value: 'TOPIC_242' },
  { label: '04 知识库 (KNOWLEDGE_04)', value: 'KNOWLEDGE_04' },
  { label: '05 业务库 (BUSINESS_05)', value: 'BUSINESS_05' },
  { label: '243 索引库 (INDEX_243)', value: 'INDEX_243' }
];

export const MODEL_STATUS_OPTIONS = [
  { label: '草稿 (DRAFT)', value: 'DRAFT' },
  { label: '已发布 (PUBLISHED)', value: 'PUBLISHED' },
  { label: '已废止 (DEPRECATED)', value: 'DEPRECATED' }
];

export const MATCH_MODE_OPTIONS = [
  { label: '01 等值精确匹配', value: '01' },
  { label: '02 模糊包含匹配', value: '02' },
  { label: '03 区间范围匹配', value: '03' },
  { label: '04 前缀匹配', value: '04' },
  { label: '05 样本特征比对', value: '05' }
];

export const MODEL_DDL_DIALECT_OPTIONS = [
  { label: 'PostgreSQL 16', value: 'postgres' },
  { label: 'Apache Doris', value: 'doris' },
  { label: '达梦 DM8', value: 'dm8' },
  { label: 'MySQL 8', value: 'mysql' }
];

export const COMPLIANCE_STATUS_MAP: Record<
  string,
  { label: string; type: 'default' | 'success' | 'warning' | 'error' | 'info' }
> = {
  COMPLIANT: { label: '合规', type: 'success' },
  WARN: { label: '长度偏短', type: 'warning' },
  NON_COMPLIANT: { label: '类型不符', type: 'error' },
  PENDING: { label: '待检', type: 'default' }
};

export const CONFIRM_STATUS_MAP: Record<
  string,
  { label: string; type: 'default' | 'success' | 'warning' | 'error' | 'info' }
> = {
  CONFIRMED: { label: '已落标', type: 'success' },
  SUGGESTED: { label: '待审推荐', type: 'warning' },
  EXEMPTED: { label: '误报豁免', type: 'default' },
  UNMAPPED: { label: '未贯标', type: 'default' }
};

export const MAPPING_SOURCE_LABEL_MAP: Record<string, string> = {
  CLASSIFICATION_LINK: '210 识别反推',
  AUTO_RECOMMEND: '智能推荐',
  MODEL_INHERIT: '模型继承',
  MANUAL: '人工落标'
};

export const SENSITIVITY_CATEGORY_LABEL_MAP: Record<string, string> = {
  '01': '01 非敏感',
  '02': '02 身份敏感',
  '03': '03 地址敏感',
  '04': '04 群组内容',
  '05': '05 行为轨迹',
  '06': '06 精准轨迹',
  '07': '07 生物识别',
  '08': '08 极高隐私'
};
