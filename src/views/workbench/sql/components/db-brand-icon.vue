<script setup lang="ts">
import { computed } from 'vue';

defineOptions({
  name: 'DbBrandIcon'
});

export type DbIconKind =
  | 'datasource'
  | 'database'
  | 'schema'
  | 'folder'
  | 'folder-open'
  | 'table'
  | 'table-pin'
  | 'column'
  | 'pk'
  | 'sql'
  | 'table-data'
  | 'overview';

interface Props {
  kind?: DbIconKind;
  dsType?: string;
  size?: number;
}

const props = withDefaults(defineProps<Props>(), {
  kind: 'datasource',
  dsType: 'postgresql',
  size: 16
});

const normalizedType = computed(() => (props.dsType || 'postgresql').trim().toLowerCase());

const brandBadge = computed(() => {
  const t = normalizedType.value;
  if (t.includes('postgre') || t === 'pg') {
    return { key: 'pg', bg: '#336791', accent: '#60a5fa', label: 'PG' };
  }
  if (t.includes('mysql') || t.includes('mariadb')) {
    return { key: 'mysql', bg: '#00758f', accent: '#f29111', label: 'My' };
  }
  if (t.includes('oracle')) {
    return { key: 'oracle', bg: '#dc2626', accent: '#fca5a5', label: 'OR' };
  }
  if (t.includes('doris') || t.includes('starrocks')) {
    return { key: 'doris', bg: '#059669', accent: '#34d399', label: 'Dr' };
  }
  if (t === 'dm' || t.includes('dameng')) {
    return { key: 'dm', bg: '#2563eb', accent: '#f43f5e', label: 'DM' };
  }
  if (t.includes('kingbase')) {
    return { key: 'kingbase', bg: '#b91c1c', accent: '#fbbf24', label: 'KB' };
  }
  if (t.includes('opengauss') || t.includes('gauss')) {
    return { key: 'gauss', bg: '#4f46e5', accent: '#38bdf8', label: 'OG' };
  }
  if (t.includes('clickhouse')) {
    return { key: 'ck', bg: '#d97706', accent: '#ef4444', label: 'CK' };
  }
  if (t.includes('redis')) {
    return { key: 'redis', bg: '#dc2626', accent: '#fecaca', label: 'Rd' };
  }
  if (t.includes('sqlserver') || t.includes('mssql')) {
    return { key: 'mssql', bg: '#0284c7', accent: '#f87171', label: 'MS' };
  }
  return { key: 'generic', bg: '#475569', accent: '#94a3b8', label: 'DB' };
});
</script>

<template>
  <!-- 1. 数据源专属彩色品牌图标（纯离线内联 SVG，零外链） -->
  <svg
    v-if="kind === 'datasource'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0"
    aria-hidden="true"
  >
    <rect x="1.5" y="1.5" width="17" height="17" rx="4.5" :fill="brandBadge.bg" />
    <!-- PostgreSQL 几何大象轮廓 -->
    <template v-if="brandBadge.key === 'pg'">
      <path
        d="M6.2 7.4C6.2 5.7 7.8 4.6 10 4.6C12.3 4.6 14 5.8 14 7.7C14 9.5 13.1 10.6 12.6 12.2C12.3 13.2 12.4 14.7 11.4 14.9C10.5 15.1 10.2 14.1 10.3 13.1C10.3 12.4 10.5 11.9 9.7 11.9C8.2 11.9 6.2 10.6 6.2 7.4Z"
        fill="#ffffff"
        fill-opacity="0.94"
      />
      <circle cx="8.6" cy="7.5" r="0.95" :fill="brandBadge.bg" />
      <path d="M13.6 7.4C14.8 7.5 15.4 8.5 15.1 9.8" stroke="#93c5fd" stroke-width="1.3" stroke-linecap="round" />
    </template>
    <!-- MySQL 双波海豚曲线 -->
    <template v-else-if="brandBadge.key === 'mysql'">
      <path
        d="M4.8 12.4C6.2 8.2 9.4 5.6 12.6 6.2C14.1 6.5 14.9 7.5 15.1 8.5C13.6 8.3 12.7 9.1 12.2 10.4C11.5 12.2 13.3 13.2 14.7 13.6C12.6 14.6 10.2 13.7 9.4 12.1C8.6 10.6 7 11.5 5.4 13.4Z"
        fill="#ffffff"
        fill-opacity="0.95"
      />
      <circle cx="12.2" cy="7.5" r="0.85" :fill="brandBadge.accent" />
    </template>
    <!-- Oracle 胶囊环标 -->
    <template v-else-if="brandBadge.key === 'oracle'">
      <rect x="4.2" y="6.8" width="11.6" height="6.4" rx="3.2" stroke="#ffffff" stroke-width="2" />
    </template>
    <!-- Doris 极速飞翼棱镜 -->
    <template v-else-if="brandBadge.key === 'doris'">
      <path d="M5 13.8L9.6 5.2L15.2 9.2L10.4 14.8L5 13.8Z" fill="#ffffff" fill-opacity="0.94" />
      <path d="M9.6 5.2L10.4 14.8" :stroke="brandBadge.bg" stroke-width="1.2" />
    </template>
    <!-- 达梦 DM 双色菱盾 -->
    <template v-else-if="brandBadge.key === 'dm'">
      <path d="M10 4L15.6 10L10 16L4.4 10L10 4Z" fill="#ffffff" fill-opacity="0.94" />
      <path d="M10 6.6L13 10L10 13.4L7 10L10 6.6Z" :fill="brandBadge.accent" />
    </template>
    <!-- ClickHouse 竖柱 -->
    <template v-else-if="brandBadge.key === 'ck'">
      <rect x="4.5" y="5.5" width="2" height="9" rx="0.8" fill="#ffffff" />
      <rect x="7.8" y="5.5" width="2" height="9" rx="0.8" fill="#ffffff" />
      <rect x="11.1" y="5.5" width="2" height="9" rx="0.8" fill="#ffffff" />
      <rect x="14.4" y="8" width="1.8" height="4.2" rx="0.8" fill="#fef08a" />
    </template>
    <!-- Redis 多层立方 -->
    <template v-else-if="brandBadge.key === 'redis'">
      <path d="M10 4.8L15.2 7.5L10 10.2L4.8 7.5L10 4.8Z" fill="#ffffff" />
      <path d="M4.8 10.4L10 13.1L15.2 10.4" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" />
      <path d="M4.8 13.1L10 15.6L15.2 13.1" stroke="#fecaca" stroke-width="1.4" stroke-linecap="round" />
    </template>
    <!-- 其他数据库统一标识圆柱 -->
    <template v-else>
      <ellipse cx="10" cy="6.6" rx="4.8" ry="1.9" fill="#ffffff" fill-opacity="0.95" />
      <path
        d="M5.2 6.6V13.2C5.2 14.3 7.3 15.1 10 15.1C12.7 15.1 14.8 14.3 14.8 13.2V6.6"
        stroke="#ffffff"
        stroke-width="1.5"
      />
      <path d="M5.2 10C5.2 11 7.3 11.8 10 11.8C12.7 11.8 14.8 11 14.8 10" stroke="#ffffff" stroke-width="1.2" />
    </template>
  </svg>

  <!-- 2. 数据库实例节点 -->
  <svg
    v-else-if="kind === 'database'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0 text-sky-600 dark:text-sky-400"
    aria-hidden="true"
  >
    <ellipse
      cx="10"
      cy="5.5"
      rx="6"
      ry="2.4"
      stroke="currentColor"
      stroke-width="1.5"
      fill="currentColor"
      fill-opacity="0.16"
    />
    <path
      d="M4 5.5V14.2C4 15.6 6.7 16.6 10 16.6C13.3 16.6 16 15.6 16 14.2V5.5"
      stroke="currentColor"
      stroke-width="1.5"
    />
    <path d="M4 9.8C4 11.1 6.7 12.1 10 12.1C13.3 12.1 16 11.1 16 9.8" stroke="currentColor" stroke-width="1.3" />
  </svg>

  <!-- 3. Schema 模式节点 -->
  <svg
    v-else-if="kind === 'schema'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0 text-indigo-500 dark:text-indigo-400"
    aria-hidden="true"
  >
    <path
      d="M10 3.2L16.5 6.8L10 10.4L3.5 6.8L10 3.2Z"
      fill="currentColor"
      fill-opacity="0.18"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M3.5 10.4L10 14L16.5 10.4"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      d="M3.5 13.6L10 17.2L16.5 13.6"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>

  <!-- 4. 闭合 / 展开文件夹 -->
  <svg
    v-else-if="kind === 'folder' || kind === 'folder-open'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0 text-amber-500 dark:text-amber-400"
    aria-hidden="true"
  >
    <path
      v-if="kind === 'folder'"
      d="M2.8 5.2C2.8 4.4 3.5 3.8 4.3 3.8H8L9.6 5.5H15.7C16.5 5.5 17.2 6.2 17.2 7V14.8C17.2 15.6 16.5 16.2 15.7 16.2H4.3C3.5 16.2 2.8 15.6 2.8 14.8V5.2Z"
      fill="currentColor"
      fill-opacity="0.22"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <template v-else>
      <path
        d="M2.8 5.4C2.8 4.6 3.5 4 4.3 4H7.9L9.4 5.6H15.2C16 5.6 16.6 6.2 16.6 7V8.2H4.6L2.8 14.8V5.4Z"
        stroke="currentColor"
        stroke-width="1.35"
        stroke-linejoin="round"
      />
      <path
        d="M4.3 8.2H17.2L15.4 15.2C15.2 15.8 14.7 16.2 14.1 16.2H3.8C3.1 16.2 2.6 15.5 2.8 14.8L4.3 8.2Z"
        fill="currentColor"
        fill-opacity="0.24"
        stroke="currentColor"
        stroke-width="1.35"
        stroke-linejoin="round"
      />
    </template>
  </svg>

  <!-- 5. 表 / 置顶表 / 表数据 Tab -->
  <svg
    v-else-if="kind === 'table' || kind === 'table-pin' || kind === 'table-data' || kind === 'overview'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0"
    :class="
      kind === 'table-pin'
        ? 'text-amber-500 dark:text-amber-400'
        : kind === 'overview'
          ? 'text-indigo-500 dark:text-indigo-400'
          : 'text-blue-600 dark:text-sky-400'
    "
    aria-hidden="true"
  >
    <rect x="2.6" y="3.4" width="14.8" height="13.2" rx="2" stroke="currentColor" stroke-width="1.45" />
    <path d="M2.6 7.4H17.4" stroke="currentColor" stroke-width="1.45" />
    <path d="M2.6 11.8H17.4" stroke="currentColor" stroke-width="1.15" stroke-opacity="0.65" />
    <path d="M7.8 7.4V16.6" stroke="currentColor" stroke-width="1.15" stroke-opacity="0.65" />
    <rect x="3.3" y="4.1" width="13.4" height="2.7" fill="currentColor" fill-opacity="0.2" />
    <circle v-if="kind === 'table-pin'" cx="15.8" cy="4.2" r="2.6" fill="#f59e0b" stroke="#ffffff" stroke-width="0.9" />
  </svg>

  <!-- 6. 主键钥匙 -->
  <svg
    v-else-if="kind === 'pk'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0 text-amber-500 dark:text-amber-400"
    aria-hidden="true"
  >
    <circle cx="7.4" cy="10" r="3.4" stroke="currentColor" stroke-width="1.6" fill="currentColor" fill-opacity="0.16" />
    <path d="M10.8 10H16.8M14.2 10V12.8M16.5 10V12.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
  </svg>

  <!-- 7. 普通字段列 -->
  <svg
    v-else-if="kind === 'column'"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0 text-slate-400 dark:text-slate-500"
    aria-hidden="true"
  >
    <rect x="3.5" y="4" width="13" height="12" rx="2" stroke="currentColor" stroke-width="1.35" />
    <path d="M7 8H13M7 12H11.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
  </svg>

  <!-- 8. SQL 控制台脚本 -->
  <svg
    v-else
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    class="shrink-0 text-emerald-600 dark:text-emerald-400"
    aria-hidden="true"
  >
    <rect
      x="2.8"
      y="3.4"
      width="14.4"
      height="13.2"
      rx="2.4"
      fill="currentColor"
      fill-opacity="0.14"
      stroke="currentColor"
      stroke-width="1.4"
    />
    <path
      d="M6.4 8L8.8 10L6.4 12"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path d="M10.5 12.2H13.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
  </svg>
</template>
