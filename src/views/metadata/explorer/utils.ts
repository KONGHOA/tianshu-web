/**
 * 元数据工作台通用格式化工具与常量
 */

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[idx]}`;
}

export function formatCount(num?: number | null): string {
  if (num === undefined || num === null) return '0';
  const abs = Math.abs(num);
  if (abs >= 100_000_000) return `${(num / 100_000_000).toFixed(2)} 亿`;
  if (abs >= 10_000) return `${(num / 10_000).toFixed(2)} 万`;
  return num.toLocaleString('zh-CN');
}

export function formatDelta(delta?: number | null): string {
  if (!delta) return '0';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${formatCount(delta)}`;
}

export function formatBytesDelta(delta?: number | null): string {
  if (!delta) return '0 B';
  const sign = delta > 0 ? '+' : '-';
  return `${sign}${formatBytes(Math.abs(delta))}`;
}

export function formatColumnType(col: {
  dataType?: string;
  rawDataType?: string;
  dataLength?: number | null;
  dataPrecision?: number | null;
  dataScale?: number | null;
}): string {
  const base = col.rawDataType || col.dataType || 'UNKNOWN';
  if (col.dataPrecision && col.dataScale !== null && col.dataScale !== undefined) {
    return `${base}(${col.dataPrecision},${col.dataScale})`;
  }
  if (col.dataLength && col.dataLength > 0 && col.dataLength < 10_000_000) {
    return `${base}(${col.dataLength})`;
  }
  return base;
}

export const CRON_PRESETS = [
  { label: '每日凌晨 02:00（推荐）', cron: '0 0 2 * * ?' },
  { label: '每日凌晨 04:00', cron: '0 0 4 * * ?' },
  { label: '每 6 小时同步一次', cron: '0 0 */6 * * ?' },
  { label: '每小时同步一次', cron: '0 0 * * * ?' },
  { label: '每周一凌晨 02:00', cron: '0 0 2 ? * MON' }
] as const;
