import type { DataTableProps } from 'naive-ui';

export interface DictOptionItem {
  value: string;
  label: string;
}

/** 统一 Naive UI 表格双主题覆写（与 #FFFFFF / #18191E 浮空工作室纸面无缝融合） */
export function createProcTableThemeOverrides(isDark: boolean): DataTableProps['themeOverrides'] {
  return isDark
    ? {
        thColor: '#14151a',
        thTextColor: '#9aa5b8',
        thFontWeight: '600',
        thPaddingSmall: '10px 16px',
        thPaddingMedium: '11px 16px',
        tdColor: '#18191e',
        tdColorStriped: '#1b1d23',
        tdColorHover: '#20232d',
        tdPaddingSmall: '13px 16px',
        tdPaddingMedium: '14px 16px',
        borderColor: 'rgba(255, 255, 255, 0.06)',
        tdTextColor: '#f3f5f8'
      }
    : {
        thColor: '#fafbfc',
        thTextColor: '#64748b',
        thFontWeight: '600',
        thPaddingSmall: '10px 16px',
        thPaddingMedium: '11px 16px',
        tdColor: '#ffffff',
        tdColorStriped: '#fbfcfd',
        tdColorHover: '#f6f9fe',
        tdPaddingSmall: '13px 16px',
        tdPaddingMedium: '14px 16px',
        borderColor: 'rgba(15, 23, 42, 0.055)',
        tdTextColor: '#0f172a'
      };
}

export function formatRunStatus(status?: string | null): string {
  const map: Record<string, string> = {
    SUCCESS: '执行成功',
    FAILED: '执行失败',
    CIRCUIT_BROKEN: '异常熔断',
    RUNNING: '执行中',
    PENDING: '等待调度',
    CANCELLED: '已取消'
  };
  if (!status) return '待执行';
  return map[status.toUpperCase()] || status;
}

export function formatEngineType(engineType?: string | null): string {
  const map: Record<string, string> = {
    DORIS_ELT: '离线批量引擎',
    FLINK_STREAM: '实时流式引擎',
    SQL_BATCH: '离线批量引擎'
  };
  if (!engineType) return '离线批量引擎';
  return map[engineType.toUpperCase()] || '标准加工引擎';
}

export function formatExecutionMode(mode?: string | null): string {
  const map: Record<string, string> = {
    LIVE_QUERY: '真实库抽样试运行',
    SIMULATION: '离线语法校验',
    DRY_RUN: '不落库抽样预览'
  };
  if (!mode) return '抽样试运行';
  return map[mode.toUpperCase()] || '抽样试运行';
}

export function formatShareType(code?: string | null): string {
  const map: Record<string, string> = {
    UNCONDITIONAL: '无条件共享',
    CONDITIONAL: '有条件共享',
    NO_SHARE: '不予共享'
  };
  if (!code) return '未设置';
  return map[code.toUpperCase()] || code;
}

export function formatRetentionPeriod(code?: string | null, dictOptions?: DictOptionItem[]): string {
  if (!code) return '未设置';
  const matched = dictOptions?.find(opt => opt.value === code);
  if (matched?.label) return matched.label;
  const fallback: Record<string, string> = {
    PERMANENT: '永久保存',
    '10Y': '保存 10 年',
    '5Y': '保存 5 年',
    '3Y': '保存 3 年',
    '1Y': '保存 1 年',
    '6M': '保存 6 个月',
    '1M': '保存 1 个月',
    '1W': '保存 1 周'
  };
  return fallback[code.toUpperCase()] || code;
}

export function formatAcquireMode(code?: string | null, dictOptions?: DictOptionItem[]): string {
  if (!code) return '未设置';
  const matched = dictOptions?.find(opt => opt.value === code);
  if (matched?.label) return matched.label;
  const fallback: Record<string, string> = {
    '01': '侦控采集',
    '02': '管控采集',
    '03': '管理采集',
    '04': '公开采集'
  };
  return fallback[code] || code;
}

export function formatUpdateCycle(code?: string | null, dictOptions?: DictOptionItem[]): string {
  if (!code) return '未设置';
  const matched = dictOptions?.find(opt => opt.value === code);
  if (matched?.label) return matched.label;
  const fallback: Record<string, string> = {
    R: '实时更新',
    H: '小时更新',
    T: '每日更新',
    W: '每周更新',
    M: '每月更新',
    Q: '每季更新',
    Y: '每年更新',
    O: '不定期更新'
  };
  return fallback[code.toUpperCase()] || code;
}

export function formatSensitivityLevel(code?: string | null): string {
  if (!code) return '未定级';
  const map: Record<string, string> = {
    '01': '极高敏感 (01级)',
    '02': '高敏感 (02级)',
    '03': '中敏感 (03级)',
    '04': '低敏感 (04级)',
    L1: '一级 (公开)',
    L2: '二级 (内部)',
    L3: '三级 (敏感)',
    L4: '四级 (高敏)',
    L5: '五级 (极高敏)'
  };
  return map[code.toUpperCase()] || `${code} 级`;
}

export function formatWriteMode(code?: string | null): string {
  const map: Record<string, string> = {
    PARTITION_OVERWRITE: '按分区覆盖更新',
    INCREMENTAL_APPEND: '增量追加写入',
    FULL_OVERWRITE: '全量覆盖重刷'
  };
  if (!code) return '按分区覆盖更新';
  return map[code.toUpperCase()] || code;
}

export function formatTableModel(code?: string | null): string {
  const map: Record<string, string> = {
    UNIQUE: '主键更新模型',
    DUPLICATE: '明细追加模型',
    AGGREGATE: '指标聚合模型'
  };
  if (!code) return '主键更新模型';
  return map[code.toUpperCase()] || code;
}

export function formatOrgLayer(code?: string | null): string {
  const map: Record<string, string> = {
    ORIGINAL: '原始库',
    RAW: '原始库',
    ODS: '原始库',
    RESOURCE: '资源库',
    DWD: '资源库',
    THEME: '主题库',
    TOPIC: '主题库',
    SUBJECT: '主题库',
    DWS: '主题库',
    INDEX: '业务要素索引库',
    ELEMENT: '要素索引库',
    ADS: '专题应用库'
  };
  if (!code) return '未指定';
  return map[code.toUpperCase()] || code;
}

export function formatScheduleSummary(task: { triggerMode?: string | null; cronExpr?: string | null }): string {
  if (task.triggerMode !== 'CRON') return '仅手动触发';
  const expr = (task.cronExpr || '').trim();
  const presets: Record<string, string> = {
    '0 0 2 * * ?': '每日 02:00',
    '0 0 * * * ?': '每小时整点',
    '0 */15 * * * ?': '每 15 分钟',
    '0 0 3 ? * MON': '每周一 03:00'
  };
  return presets[expr] || (expr ? `定时 (${expr})` : '周期定时');
}

/**
 * 净化历史数据库记录或旧引擎返回的对标依据文案：
 * - 彻底静音无信息量的历史迁移注记（“历史示范任务清洗修复：...”）及同义反复套话（“已完成标准映射...”“已人工确认对标...”），返回空串；
 * - 保留有实际决策价值的业务依据，并剥离内部语义簇编号（如 [SEM_...]）与生硬算法词。
 */
export function sanitizeAlignReason(reason?: string | null): string {
  const raw = (reason || '').trim();
  if (!raw) return '';
  if (
    /^历史示范任务清洗修复[：:]/.test(raw) ||
    /^已完成标准(数据项)?映射([（(].*[）)])?$/.test(raw) ||
    /^(已)?人工确认(对标|标准数据项|保留当前标准数据项)?$/.test(raw)
  ) {
    return '';
  }
  return raw
    .replace(/\[SEM_[A-Z0-9_]+\]/g, '')
    .replace(/警务语义词林同义\/近义识别命中/g, '字段名称命中业务同义词库')
    .replace(/警务词林同义/g, '同义名称匹配')
    .replace(/双模态互证/g, '内容与名称相吻合')
    .replace(/拆解成项/g, '限定词组合')
    .replace(/指纹/g, '格式')
    .replace(/历史同名列先验/g, '历史同名字段经验')
    .replace(/历史同义注释先验/g, '历史同注释字段经验')
    .replace(/历史语义簇先验/g, '历史同类字段经验')
    .replace(/采纳历史群体共识/g, '沿用历史对标记录')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
