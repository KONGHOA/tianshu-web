export type ColumnSortDirection = 'asc' | 'desc';

export interface ColumnSortRule {
  col: string;
  dir: ColumnSortDirection;
}

export type ColumnFilterOperator =
  | 'contains'
  | 'eq'
  | 'neq'
  | 'starts_with'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'is_null'
  | 'is_not_null'
  | 'in';

export interface ColumnFilterRule {
  col: string;
  operator: ColumnFilterOperator;
  value?: string;
  valueTo?: string;
  values?: (string | null)[];
  dataType?: string;
}

export interface DistinctValueOption {
  value: string | null;
  label: string;
  count: number;
}

export type FilterOperatorOption = {
  label: string;
  value: ColumnFilterOperator;
};

export function isNumericDataType(dataType?: string): boolean {
  const t = (dataType || '').trim().toLowerCase();
  return /int|num|dec|float|double|real|serial|money|fixed|long|short/.test(t);
}

export function isDateDataType(dataType?: string): boolean {
  const t = (dataType || '').trim().toLowerCase();
  return /date|time|year|interval/.test(t);
}

export function getFilterOperatorsForType(dataType?: string): FilterOperatorOption[] {
  if (isNumericDataType(dataType) || isDateDataType(dataType)) {
    return [
      { label: '等于 (=)', value: 'eq' },
      { label: '不等于 (!=)', value: 'neq' },
      { label: '大于 (>)', value: 'gt' },
      { label: '大于等于 (>=)', value: 'gte' },
      { label: '小于 (<)', value: 'lt' },
      { label: '小于等于 (<=)', value: 'lte' },
      { label: '介于 (BETWEEN)', value: 'between' },
      { label: '包含关键字', value: 'contains' },
      { label: '为空 (IS NULL)', value: 'is_null' },
      { label: '非空 (IS NOT NULL)', value: 'is_not_null' }
    ];
  }
  return [
    { label: '包含 (LIKE)', value: 'contains' },
    { label: '等于 (=)', value: 'eq' },
    { label: '不等于 (!=)', value: 'neq' },
    { label: '开头是', value: 'starts_with' },
    { label: '大于 (>)', value: 'gt' },
    { label: '小于 (<)', value: 'lt' },
    { label: '为空 (IS NULL)', value: 'is_null' },
    { label: '非空 (IS NOT NULL)', value: 'is_not_null' }
  ];
}

export function getDefaultFilterOperator(dataType?: string): ColumnFilterOperator {
  if (isNumericDataType(dataType) || isDateDataType(dataType)) {
    return 'eq';
  }
  return 'contains';
}

export function quoteSqlIdent(name: string, dialect = 'postgresql'): string {
  if (/^[a-zA-Z_][a-zA-Z0-9_$]*$/.test(name)) {
    return name;
  }
  const d = dialect.trim().toLowerCase();
  if (/mysql|doris|starrocks|mariadb|clickhouse|tidb/.test(d)) {
    return `\`${name.replace(/`/g, '``')}\``;
  }
  return `"${name.replace(/"/g, '""')}"`;
}

export function formatSqlLiteral(raw: string | number | boolean | null | undefined, dataType?: string): string {
  if (raw === null || raw === undefined) return 'NULL';
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  const str = String(raw);
  const trimmed = str.trim();
  if (isNumericDataType(dataType) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed;
  }
  return `'${str.replace(/'/g, "''")}'`;
}

function escapeSqlStringContent(raw: string): string {
  return raw.replace(/'/g, "''");
}

/** DataGrip 风格三态列排序切换：无 -> ASC -> DESC -> 无（Shift 点击支持多列叠加排序） */
export function toggleSortRules(current: ColumnSortRule[], col: string, multi = false): ColumnSortRule[] {
  const existingIdx = current.findIndex(r => r.col.toLowerCase() === col.toLowerCase());
  const existing = existingIdx >= 0 ? current[existingIdx] : null;

  if (!multi) {
    if (!existing) return [{ col, dir: 'asc' }];
    if (existing.dir === 'asc') return [{ col: existing.col, dir: 'desc' }];
    return [];
  }

  if (!existing) {
    return [...current, { col, dir: 'asc' }];
  }
  if (existing.dir === 'asc') {
    return current.map((item, idx) => (idx === existingIdx ? { col: item.col, dir: 'desc' } : item));
  }
  return current.filter((_, idx) => idx !== existingIdx);
}

/** 将简单 ORDER BY 子句反向解析为列排序状态，便于双向同步列头箭头 */
export function parseOrderByClause(orderBy: string): ColumnSortRule[] {
  const trimmed = (orderBy || '').trim();
  if (!trimmed) return [];
  const parts = trimmed.split(',');
  const rules: ColumnSortRule[] = [];
  for (const part of parts) {
    const seg = part.trim();
    if (!seg) continue;
    const match = seg.match(/^([`"[\]]?)([^`"[\]\s(),]+)\1(?:\s+(ASC|DESC))?(?:\s+NULLS\s+(?:FIRST|LAST))?$/i);
    if (!match) return [];
    const col = match[2];
    const dir: ColumnSortDirection = match[3] && match[3].toLowerCase() === 'desc' ? 'desc' : 'asc';
    if (!rules.some(r => r.col.toLowerCase() === col.toLowerCase())) {
      rules.push({ col, dir });
    }
  }
  return rules;
}

export function serializeOrderByClause(rules: ColumnSortRule[], dialect = 'postgresql'): string {
  return rules.map(r => `${quoteSqlIdent(r.col, dialect)} ${r.dir.toUpperCase()}`).join(', ');
}

/** 将单列筛选规则转换为方言安全的 SQL 谓词 */
export function buildColumnFilterSql(rule: ColumnFilterRule, dialect = 'postgresql'): string {
  const colExpr = quoteSqlIdent(rule.col, dialect);
  const val = rule.value ?? '';
  const valTo = rule.valueTo ?? '';

  if (rule.operator === 'is_null') return `${colExpr} IS NULL`;
  if (rule.operator === 'is_not_null') return `${colExpr} IS NOT NULL`;

  if (rule.operator === 'in') {
    const selected = rule.values || [];
    if (selected.length === 0) return '';
    const hasNull = selected.some(v => v === null);
    const nonNulls = selected.filter((v): v is string => v !== null);
    if (nonNulls.length === 0 && hasNull) {
      return `${colExpr} IS NULL`;
    }
    const listExpr = nonNulls.map(v => formatSqlLiteral(v, rule.dataType)).join(', ');
    const inExpr = nonNulls.length === 1 ? `${colExpr} = ${listExpr}` : `${colExpr} IN (${listExpr})`;
    if (hasNull) {
      return `(${inExpr} OR ${colExpr} IS NULL)`;
    }
    return inExpr;
  }

  if (rule.operator === 'between') {
    const left = val.trim();
    const right = valTo.trim();
    if (left && right) {
      return `${colExpr} BETWEEN ${formatSqlLiteral(left, rule.dataType)} AND ${formatSqlLiteral(right, rule.dataType)}`;
    }
    if (left) return `${colExpr} >= ${formatSqlLiteral(left, rule.dataType)}`;
    if (right) return `${colExpr} <= ${formatSqlLiteral(right, rule.dataType)}`;
    return '';
  }

  if (!val.trim()) return '';
  const lit = formatSqlLiteral(val.trim(), rule.dataType);
  if (rule.operator === 'eq') return `${colExpr} = ${lit}`;
  if (rule.operator === 'neq') return `${colExpr} <> ${lit}`;
  if (rule.operator === 'gt') return `${colExpr} > ${lit}`;
  if (rule.operator === 'gte') return `${colExpr} >= ${lit}`;
  if (rule.operator === 'lt') return `${colExpr} < ${lit}`;
  if (rule.operator === 'lte') return `${colExpr} <= ${lit}`;
  if (rule.operator === 'contains') return `${colExpr} LIKE '%${escapeSqlStringContent(val.trim())}%'`;
  if (rule.operator === 'starts_with') return `${colExpr} LIKE '${escapeSqlStringContent(val.trim())}%'`;
  return '';
}

/** 将手写基准 WHERE 条件与多列结构化筛选规则安全合成为完整 WHERE 子句 */
export function composeWhereClause(baseManualWhere: string, rules: ColumnFilterRule[], dialect = 'postgresql'): string {
  const parts: string[] = [];
  const base = (baseManualWhere || '').trim();
  if (base) {
    parts.push(/\s+or\s+/i.test(base) && rules.length > 0 ? `(${base})` : base);
  }
  for (const rule of rules) {
    const expr = buildColumnFilterSql(rule, dialect);
    if (expr) parts.push(expr);
  }
  return parts.join(' AND ');
}

function toComparableNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function compareScalars(a: unknown, b: unknown, dataType?: string): number {
  const numericHint = isNumericDataType(dataType);
  const numA = toComparableNumber(a);
  const numB = toComparableNumber(b);
  if ((numericHint || (numA !== null && numB !== null)) && numA !== null && numB !== null) {
    return numA - numB;
  }
  return String(a).localeCompare(String(b), 'zh-CN', { numeric: true });
}

/** 内存级单列条件判断（供 SQL 控制台模式 0ms 即时筛选） */
export function matchesColumnFilter(rawVal: unknown, rule: ColumnFilterRule): boolean {
  const isNull = rawVal === null || rawVal === undefined;
  if (rule.operator === 'is_null') return isNull;
  if (rule.operator === 'is_not_null') return !isNull;

  if (rule.operator === 'in') {
    const selected = rule.values || [];
    if (selected.length === 0) return true;
    if (isNull) return selected.includes(null);
    const strVal = String(rawVal);
    return selected.some(v => v !== null && v === strVal);
  }

  if (isNull) return false;
  const cellStr = String(rawVal);
  const target = (rule.value ?? '').trim();

  if (rule.operator === 'between') {
    const left = target;
    const right = (rule.valueTo ?? '').trim();
    if (left && compareScalars(rawVal, left, rule.dataType) < 0) return false;
    if (right && compareScalars(rawVal, right, rule.dataType) > 0) return false;
    return true;
  }

  if (!target) return true;
  if (rule.operator === 'contains') return cellStr.toLowerCase().includes(target.toLowerCase());
  if (rule.operator === 'starts_with') return cellStr.toLowerCase().startsWith(target.toLowerCase());
  if (rule.operator === 'eq') {
    if (isNumericDataType(rule.dataType)) {
      return compareScalars(rawVal, target, rule.dataType) === 0;
    }
    return cellStr.toLowerCase() === target.toLowerCase();
  }
  if (rule.operator === 'neq') {
    if (isNumericDataType(rule.dataType)) {
      return compareScalars(rawVal, target, rule.dataType) !== 0;
    }
    return cellStr.toLowerCase() !== target.toLowerCase();
  }
  if (rule.operator === 'gt') return compareScalars(rawVal, target, rule.dataType) > 0;
  if (rule.operator === 'gte') return compareScalars(rawVal, target, rule.dataType) >= 0;
  if (rule.operator === 'lt') return compareScalars(rawVal, target, rule.dataType) < 0;
  if (rule.operator === 'lte') return compareScalars(rawVal, target, rule.dataType) <= 0;
  return true;
}

export function applyColumnFilters<T extends Record<string, any>>(rows: T[], rules: ColumnFilterRule[]): T[] {
  if (!rules.length) return rows;
  return rows.filter(row => rules.every(rule => matchesColumnFilter(row[rule.col], rule)));
}

/** 内存级多列自然排序（NULL 与空值永远置底，与 DataGrip 体验一致） */
export function sortResultRows<T extends Record<string, any>>(
  rows: T[],
  rules: ColumnSortRule[],
  colTypeMap: Record<string, string> = {}
): T[] {
  if (!rules.length || rows.length <= 1) return rows;
  return [...rows].sort((rowA, rowB) => {
    for (const rule of rules) {
      const a = rowA[rule.col];
      const b = rowB[rule.col];
      const emptyA = a === null || a === undefined || a === '';
      const emptyB = b === null || b === undefined || b === '';
      if (emptyA && emptyB) continue;
      if (emptyA) return 1;
      if (emptyB) return -1;
      const cmp = compareScalars(a, b, colTypeMap[rule.col]);
      if (cmp !== 0) {
        return rule.dir === 'asc' ? cmp : -cmp;
      }
    }
    return 0;
  });
}

/** 提取当前结果集中某列的去重候选项（含频次统计，上限 80 项） */
export function extractDistinctValues(rows: Record<string, any>[], col: string, limit = 80): DistinctValueOption[] {
  const counts = new Map<string | null, number>();
  for (const row of rows) {
    const raw = row[col];
    const key: string | null = raw === null || raw === undefined ? null : String(raw);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const items: DistinctValueOption[] = [];
  for (const [value, count] of counts.entries()) {
    items.push({
      value,
      label: value === null ? 'NULL' : value === '' ? '(空字符串)' : value,
      count
    });
  }
  items.sort((a, b) => {
    if (a.value === null) return 1;
    if (b.value === null) return -1;
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label, 'zh-CN', { numeric: true });
  });
  return items.slice(0, limit);
}

/** 生成用于展示的简要筛选描述文案 */
export function describeColumnFilter(rule: ColumnFilterRule): string {
  if (rule.operator === 'is_null') return `${rule.col} 为空`;
  if (rule.operator === 'is_not_null') return `${rule.col} 非空`;
  if (rule.operator === 'in') {
    const count = rule.values?.length || 0;
    return `${rule.col} 选中 ${count} 项`;
  }
  if (rule.operator === 'between') {
    return `${rule.col} 介于 ${rule.value || '-∞'} ~ ${rule.valueTo || '+∞'}`;
  }
  const opLabelMap: Record<string, string> = {
    contains: '包含',
    starts_with: '开头是',
    eq: '=',
    neq: '!=',
    gt: '>',
    gte: '>=',
    lt: '<',
    lte: '<='
  };
  return `${rule.col} ${opLabelMap[rule.operator] || rule.operator} ${rule.value || ''}`;
}

export type GridHeaderLabelMode = 'name' | 'comment' | 'both';

export interface GridHeaderDisplayPrefs {
  labelMode: GridHeaderLabelMode;
  showType: boolean;
}

export interface ResolvedColumnHeaderDisplay {
  primaryText: string;
  commentLine: string;
  typeLine: string;
  tooltip: string;
}

export const GRID_HEADER_PREFS_STORAGE_KEY = 'tianshu_workbench_grid_header_prefs_v1';

export const DEFAULT_GRID_HEADER_PREFS: GridHeaderDisplayPrefs = {
  labelMode: 'name',
  showType: true
};

export function loadGridHeaderPrefs(storage?: Pick<Storage, 'getItem'> | null): GridHeaderDisplayPrefs {
  const store =
    storage !== undefined ? storage : typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  if (!store) return { ...DEFAULT_GRID_HEADER_PREFS };
  try {
    const raw = store.getItem(GRID_HEADER_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GRID_HEADER_PREFS };
    const parsed = JSON.parse(raw);
    const labelMode: GridHeaderLabelMode =
      parsed?.labelMode === 'comment' || parsed?.labelMode === 'both' || parsed?.labelMode === 'name'
        ? parsed.labelMode
        : DEFAULT_GRID_HEADER_PREFS.labelMode;
    const showType = typeof parsed?.showType === 'boolean' ? parsed.showType : DEFAULT_GRID_HEADER_PREFS.showType;
    return { labelMode, showType };
  } catch {
    return { ...DEFAULT_GRID_HEADER_PREFS };
  }
}

export function saveGridHeaderPrefs(prefs: GridHeaderDisplayPrefs, storage?: Pick<Storage, 'setItem'> | null): void {
  const store =
    storage !== undefined ? storage : typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  if (!store) return;
  try {
    store.setItem(GRID_HEADER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

/** 根据用户选择的表头显示偏好计算单列表头主副文案与悬浮提示 */
export function resolveColumnHeaderDisplay(
  col: { name: string; comment?: string | null; dataType?: string | null },
  prefs: GridHeaderDisplayPrefs
): ResolvedColumnHeaderDisplay {
  const name = (col.name || '').trim();
  const comment = (col.comment || '').trim();
  const dataType = (col.dataType || '').trim();
  const typeLine = prefs.showType && dataType ? dataType : '';

  if (prefs.labelMode === 'comment') {
    const primaryText = comment || name;
    const tooltip = comment && comment !== name ? `${comment} (${name})` : name;
    return { primaryText, commentLine: '', typeLine, tooltip };
  }

  if (prefs.labelMode === 'both') {
    const commentLine = comment && comment !== name ? comment : '';
    const tooltip = commentLine ? `${name} · ${commentLine}` : name;
    return { primaryText: name, commentLine, typeLine, tooltip };
  }

  const tooltip = comment && comment !== name ? `${name} · ${comment}` : name;
  return { primaryText: name, commentLine: '', typeLine, tooltip };
}
