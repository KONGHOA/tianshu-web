export interface WorkbenchTabNamingItem {
  id: string;
  kind: 'SQL' | 'TABLE_DATA' | 'TABLE_OVERVIEW';
  title: string;
  dsId: string | number | null;
  dbName: string;
  schemaName: string;
  tableName?: string;
}

export interface WorkbenchPinScopeItem {
  dsId: string | number | null | undefined;
  dbName?: string | null;
  schemaName?: string | null;
  tableName?: string | null;
}

export function normalizeScopePart(val: string | null | undefined): string {
  return (val || '').trim().toLowerCase();
}

function toDsKey(dsId: string | number | null | undefined): string {
  return dsId === null || dsId === undefined ? '' : String(dsId);
}

/** 按数据源独立分配 DataGrip 风格不重复控制台名称：console、console_2、console_3... */
export function nextConsoleTabTitle(tabs: WorkbenchTabNamingItem[], dsId: string | number | null): string {
  const dsKey = toDsKey(dsId);
  const used = new Set(
    tabs.filter(t => t.kind === 'SQL' && toDsKey(t.dsId) === dsKey).map(t => t.title.trim().toLowerCase())
  );
  if (!used.has('console')) return 'console';
  let seq = 2;
  while (used.has(`console_${seq}`)) {
    seq += 1;
  }
  return `console_${seq}`;
}

/** 四元组精确匹配表数据页签（数据源 + 数据库 + Schema + 表名），杜绝跨库同名表撞车 */
export function isSameTableDataTarget(
  tab: WorkbenchTabNamingItem,
  dsId: string | number,
  dbName: string,
  schemaName: string,
  tableName: string
): boolean {
  return (
    tab.kind === 'TABLE_DATA' &&
    toDsKey(tab.dsId) === toDsKey(dsId) &&
    normalizeScopePart(tab.dbName) === normalizeScopePart(dbName) &&
    normalizeScopePart(tab.schemaName) === normalizeScopePart(schemaName) &&
    normalizeScopePart(tab.tableName) === normalizeScopePart(tableName)
  );
}

/** 三元组精确匹配表总览页签（数据源 + 数据库 + Schema） */
export function isSameOverviewTarget(
  tab: WorkbenchTabNamingItem,
  dsId: string | number,
  dbName: string,
  schemaName: string
): boolean {
  return (
    tab.kind === 'TABLE_OVERVIEW' &&
    toDsKey(tab.dsId) === toDsKey(dsId) &&
    normalizeScopePart(tab.dbName) === normalizeScopePart(dbName) &&
    normalizeScopePart(tab.schemaName) === normalizeScopePart(schemaName)
  );
}

/** 置顶表精确作用域匹配（兼容历史未存 dbName/schemaName 的旧记录） */
export function matchesPinnedTableScope(
  pins: WorkbenchPinScopeItem[],
  dsId: string | number | null | undefined,
  tableName: string,
  dbName?: string,
  schemaName?: string
): boolean {
  if (!dsId || !tableName) return false;
  const targetDs = toDsKey(dsId);
  const targetTable = normalizeScopePart(tableName);
  const targetDb = normalizeScopePart(dbName);
  const targetSchema = normalizeScopePart(schemaName);

  return pins.some(p => {
    if (toDsKey(p.dsId) !== targetDs || normalizeScopePart(p.tableName) !== targetTable) {
      return false;
    }
    const pinDb = normalizeScopePart(p.dbName);
    const pinSchema = normalizeScopePart(p.schemaName);
    if (targetDb && pinDb && pinDb !== targetDb) return false;
    if (targetSchema && pinSchema && pinSchema !== targetSchema) return false;
    return true;
  });
}

function buildScopeSegment(db: string, schema: string): string {
  if (db && schema && db.toLowerCase() !== schema.toLowerCase()) {
    return `${db}.${schema}`;
  }
  return schema || db;
}

/**
 * 计算 DataGrip 风格动态来源后缀：
 * - 常规显示 `[数据源名]`；
 * - 同一数据源下存在跨库/跨 Schema 重名页签时，自动细化为 `[schema · 数据源]` 或 `[db.schema · 数据源]`。
 */
export function getTabContextLabel(
  tab: WorkbenchTabNamingItem,
  allTabs: WorkbenchTabNamingItem[],
  resolveDatasourceName: (dsId: string | number | null | undefined) => string
): string {
  const dsName = resolveDatasourceName(tab.dsId).trim();
  const db = (tab.dbName || '').trim();
  const schema = (tab.schemaName || '').trim();
  const scopePath = buildScopeSegment(db, schema);

  if (!dsName) return scopePath;

  const dsKey = toDsKey(tab.dsId);
  const titleKey = tab.title.trim().toLowerCase();
  const siblings = allTabs.filter(
    other =>
      other.id !== tab.id &&
      other.kind === tab.kind &&
      toDsKey(other.dsId) === dsKey &&
      other.title.trim().toLowerCase() === titleKey
  );

  if (siblings.length > 0 && scopePath) {
    const dbDiffers = siblings.some(other => normalizeScopePart(other.dbName) !== normalizeScopePart(tab.dbName));
    const schemaDiffers = siblings.some(
      other => normalizeScopePart(other.schemaName) !== normalizeScopePart(tab.schemaName)
    );

    let disambiguator = scopePath;
    if (dbDiffers && db) {
      disambiguator = buildScopeSegment(db, schema);
    } else if (schemaDiffers && schema) {
      disambiguator = schema;
    }
    return `${disambiguator} · ${dsName}`;
  }

  return dsName;
}

/** 构造页签完整路径悬浮提示（数据源 / 数据库 / Schema / 表名） */
export function getTabTooltip(
  tab: WorkbenchTabNamingItem,
  resolveDatasourceName: (dsId: string | number | null | undefined) => string
): string {
  const dsName = resolveDatasourceName(tab.dsId).trim();
  const db = (tab.dbName || '').trim();
  const schema = (tab.schemaName || '').trim();
  const pathParts: string[] = [];
  if (dsName) pathParts.push(dsName);
  if (db) pathParts.push(db);
  if (schema && schema.toLowerCase() !== db.toLowerCase()) pathParts.push(schema);
  if (tab.kind === 'TABLE_DATA' && tab.tableName?.trim()) {
    pathParts.push(tab.tableName.trim());
  }
  const fullPath = pathParts.join(' / ');
  return fullPath ? `${tab.title} — ${fullPath}` : tab.title;
}
