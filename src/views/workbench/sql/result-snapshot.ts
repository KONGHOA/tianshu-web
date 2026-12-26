export interface WorkbenchSnapshotStatement {
  index: number;
  sql: string;
  executedSql?: string;
  status: string;
  message?: string;
  explain?: boolean;
  durationMs: number;
  pageNum: number;
  pageSize: number;
  returnedRows: number;
  hasMore: boolean;
  maxSensitivityLevel?: string;
  hitTables?: string[];
  prunedColumns?: string[];
  maskedColumns?: string[];
  watermarkApplied?: boolean;
  columns?: any[];
  rows?: Record<string, any>[];
  warnings?: string[];
}

export interface TabResultSnapshotEntry<T extends WorkbenchSnapshotStatement = WorkbenchSnapshotStatement> {
  tabId: string;
  savedAt: number;
  skippedHighSensitivity?: boolean;
  maxSensitivityLevel?: string;
  results: T[];
}

export interface StorageLike {
  length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const WORKBENCH_SNAPSHOT_KEY_PREFIX = 'tianshu_wb_res_snap_v1:';
export const WORKBENCH_DRAFT_STORAGE_KEY = 'tianshu_workbench_sql_tabs_v1';
export const WORKBENCH_SNAPSHOT_TTL_MS = 30 * 60 * 1000;
export const WORKBENCH_SNAPSHOT_MAX_BYTES = 2_500_000;
export const WORKBENCH_SNAPSHOT_MAX_ROWS_PER_STMT = 1000;

const BLOCKED_SENSITIVITY_LEVELS = new Set(['L4', 'L5']);

function getDefaultSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function getDefaultLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function buildSnapshotStorageKey(
  tenantId: string | number | null | undefined,
  userId: string | number | null | undefined
): string {
  const t = tenantId !== null && tenantId !== undefined && String(tenantId).trim() ? String(tenantId).trim() : '000000';
  const u = userId !== null && userId !== undefined && String(userId).trim() ? String(userId).trim() : 'anon';
  return `${WORKBENCH_SNAPSHOT_KEY_PREFIX}${t}:${u}`;
}

export function findBlockedSensitivityLevel(results: WorkbenchSnapshotStatement[]): string | null {
  for (const stmt of results) {
    const level = (stmt.maxSensitivityLevel || '').trim().toUpperCase();
    if (BLOCKED_SENSITIVITY_LEVELS.has(level)) {
      return level;
    }
  }
  return null;
}

function sanitizeResultsForSnapshot<T extends WorkbenchSnapshotStatement>(results: T[]): T[] {
  return results.map(stmt => {
    if (!Array.isArray(stmt.rows) || stmt.rows.length <= WORKBENCH_SNAPSHOT_MAX_ROWS_PER_STMT) {
      return stmt;
    }
    return {
      ...stmt,
      rows: stmt.rows.slice(0, WORKBENCH_SNAPSHOT_MAX_ROWS_PER_STMT)
    };
  });
}

function estimateByteLength(str: string): number {
  return str.length * 2;
}

function readRawMap<T extends WorkbenchSnapshotStatement>(
  key: string,
  storage: StorageLike | null,
  now: number
): Record<string, TabResultSnapshotEntry<T>> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const valid: Record<string, TabResultSnapshotEntry<T>> = {};
    for (const [tabId, entry] of Object.entries(parsed as Record<string, TabResultSnapshotEntry<T>>)) {
      if (!entry || typeof entry.savedAt !== 'number') continue;
      if (now - entry.savedAt > WORKBENCH_SNAPSHOT_TTL_MS) continue;
      valid[tabId] = entry;
    }
    return valid;
  } catch {
    return {};
  }
}

function writeMapWithLru<T extends WorkbenchSnapshotStatement>(
  key: string,
  map: Record<string, TabResultSnapshotEntry<T>>,
  protectedTabId: string | null,
  storage: StorageLike | null,
  maxBytes = WORKBENCH_SNAPSHOT_MAX_BYTES
): boolean {
  if (!storage) return false;
  const working = new Map<string, TabResultSnapshotEntry<T>>(Object.entries(map));

  while (true) {
    const serialized = JSON.stringify(Object.fromEntries(working.entries()));
    if (estimateByteLength(serialized) <= maxBytes) {
      try {
        if (working.size === 0) {
          storage.removeItem(key);
        } else {
          storage.setItem(key, serialized);
        }
        return true;
      } catch {
        // QuotaExceededError：继续淘汰最老条目
      }
    }

    const candidates = Array.from(working.values())
      .filter(e => e.tabId !== protectedTabId)
      .sort((a, b) => a.savedAt - b.savedAt);

    if (candidates.length > 0) {
      working.delete(candidates[0].tabId);
      continue;
    }

    // 仅剩当前页签仍超限：跳过本次结果写入，绝不影响草稿或报错
    if (protectedTabId && working.has(protectedTabId)) {
      working.delete(protectedTabId);
      try {
        if (working.size === 0) storage.removeItem(key);
        else storage.setItem(key, JSON.stringify(Object.fromEntries(working.entries())));
      } catch {
        // ignore
      }
    }
    return false;
  }
}

/** 读取当前账号的未过期会话级查询结果快照（F5 刷新瞬时恢复） */
export function loadWorkbenchResultSnapshots<T extends WorkbenchSnapshotStatement>(
  tenantId: string | number | null | undefined,
  userId: string | number | null | undefined,
  options?: { storage?: StorageLike | null; now?: number }
): Record<string, TabResultSnapshotEntry<T>> {
  const storage = options?.storage !== undefined ? options.storage : getDefaultSessionStorage();
  const now = options?.now ?? Date.now();
  const key = buildSnapshotStorageKey(tenantId, userId);
  return readRawMap<T>(key, storage, now);
}

/** 写入单个页签的会话级查询结果快照（自动执行 L4/L5 高敏不落本地与 LRU 预算淘汰） */
export function saveWorkbenchTabSnapshot<T extends WorkbenchSnapshotStatement>(
  tenantId: string | number | null | undefined,
  userId: string | number | null | undefined,
  tabId: string,
  results: T[],
  options?: { storage?: StorageLike | null; now?: number; maxBytes?: number }
): { stored: boolean; skippedHighSensitivity: boolean; blockedLevel?: string } {
  const storage = options?.storage !== undefined ? options.storage : getDefaultSessionStorage();
  const now = options?.now ?? Date.now();
  const maxBytes = options?.maxBytes ?? WORKBENCH_SNAPSHOT_MAX_BYTES;
  const key = buildSnapshotStorageKey(tenantId, userId);
  const map = readRawMap<T>(key, storage, now);

  if (!results || results.length === 0) {
    const filtered = Object.fromEntries(Object.entries(map).filter(([id]) => id !== tabId));
    writeMapWithLru(key, filtered, null, storage, maxBytes);
    return { stored: false, skippedHighSensitivity: false };
  }

  const blockedLevel = findBlockedSensitivityLevel(results);
  if (blockedLevel) {
    map[tabId] = {
      tabId,
      savedAt: now,
      skippedHighSensitivity: true,
      maxSensitivityLevel: blockedLevel,
      results: []
    };
    writeMapWithLru(key, map, tabId, storage, maxBytes);
    return { stored: false, skippedHighSensitivity: true, blockedLevel };
  }

  map[tabId] = {
    tabId,
    savedAt: now,
    skippedHighSensitivity: false,
    results: sanitizeResultsForSnapshot(results)
  };
  const stored = writeMapWithLru(key, map, tabId, storage, maxBytes);
  return { stored, skippedHighSensitivity: false };
}

/** 关闭页签时同步裁剪会话快照，避免无效数据占用配额 */
export function pruneWorkbenchTabSnapshots(
  tenantId: string | number | null | undefined,
  userId: string | number | null | undefined,
  aliveTabIds: string[],
  options?: { storage?: StorageLike | null; now?: number }
): void {
  const storage = options?.storage !== undefined ? options.storage : getDefaultSessionStorage();
  const now = options?.now ?? Date.now();
  const key = buildSnapshotStorageKey(tenantId, userId);
  const map = readRawMap(key, storage, now);
  const aliveSet = new Set(aliveTabIds);
  const keptEntries = Object.entries(map).filter(([tabId]) => aliveSet.has(tabId));
  if (keptEntries.length !== Object.keys(map).length) {
    writeMapWithLru(key, Object.fromEntries(keptEntries), null, storage);
  }
}

/** 登出 / 401 过期 / 切换账号时强制清空工作台会话结果快照（切账号时一并清空本地 SQL 草稿） */
export function clearWorkbenchSessionSnapshots(
  clearDraftsToo = false,
  options?: { session?: StorageLike | null; local?: StorageLike | null }
): void {
  const session = options?.session !== undefined ? options.session : getDefaultSessionStorage();
  const local = options?.local !== undefined ? options.local : getDefaultLocalStorage();

  if (session) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < session.length; i += 1) {
        const k = session.key(i);
        if (k && k.startsWith(WORKBENCH_SNAPSHOT_KEY_PREFIX)) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        session.removeItem(k);
      }
    } catch {
      // ignore storage errors
    }
  }

  if (clearDraftsToo && local) {
    try {
      local.removeItem(WORKBENCH_DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
}

export function formatSnapshotClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
