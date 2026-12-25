export interface HighlightSegment {
  text: string;
  hit: boolean;
}

export function tokenizeKeyword(keyword?: string | null): string[] {
  const raw = (keyword || '').trim();
  if (!raw) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of raw.split(/\s+/)) {
    const t = part.trim();
    if (!t) continue;
    const low = t.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      tokens.push(t);
      if (tokens.length >= 6) break;
    }
  }
  return tokens;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 安全高亮分词（纯文本切片，无 v-html XSS 风险） */
export function splitHighlightSegments(text: string | null | undefined, tokens: string[]): HighlightSegment[] {
  const value = text || '';
  if (!value || !tokens.length) {
    return value ? [{ text: value, hit: false }] : [];
  }
  const sorted = [...tokens].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const regex = new RegExp(`(${sorted.join('|')})`, 'gi');
  const parts = value.split(regex);
  const lowerTokens = new Set(tokens.map(t => t.toLowerCase()));
  return parts
    .filter(p => p.length > 0)
    .map(part => ({
      text: part,
      hit: lowerTokens.has(part.toLowerCase())
    }));
}

/** 生成简洁资产路径段（自动隐藏 MySQL 等虚拟 default 逻辑库） */
export function buildTablePathSegments(item: {
  dsName?: string | null;
  dbName?: string | null;
  dbIsDefault?: string | null;
  schemaName?: string | null;
}): string[] {
  const segments: string[] = [];
  if (item.dsName) segments.push(item.dsName);
  const isVirtualDefault = item.dbIsDefault === '1' && (item.dbName || '').toLowerCase() === 'default';
  if (item.dbName && !isVirtualDefault) {
    segments.push(item.dbName);
  }
  if (item.schemaName) segments.push(item.schemaName);
  return segments;
}

export const MATCH_AREA_LABELS: Record<string, string> = {
  TABLE_NAME: '表名命中',
  DISPLAY_NAME: '展示名命中',
  FQN: '路径命中',
  COMMENT: '注释命中',
  COLUMN: '字段命中'
};

export const OBJECT_TYPE_LABELS: Record<string, string> = {
  TABLE: '数据表',
  VIEW: '视图',
  MATERIALIZED_VIEW: '物化视图',
  INDEX: '索引',
  COLLECTION: '集合'
};

export const GOVERNANCE_STATUS_LABELS: Record<string, string> = {
  CATALOGED: '已编目',
  UNCATALOGED: '未编目',
  PROFILED: '已探查',
  UNPROFILED: '未探查',
  HAS_LINEAGE: '有血缘',
  NO_LINEAGE: '无血缘',
  MISSING_COMMENT: '缺注释',
  HAS_COMMENT: '有注释'
};

export const CATALOG_STATUS_LABELS: Record<string, string> = {
  PUBLISHED: '已发布编目',
  DRAFT: '编目草稿',
  PENDING_AUDIT: '编目待审',
  OFFLINE: '目录已下线'
};

export const NATIONAL_TIER_LABELS: Record<string, string> = {
  GENERAL: '一般数据',
  IMPORTANT: '重要数据',
  CORE: '核心数据'
};
