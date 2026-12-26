<script setup lang="ts">
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';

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

withDefaults(defineProps<Props>(), {
  kind: 'datasource',
  dsType: 'postgresql',
  size: 16
});
</script>

<template>
  <!-- 1. 数据源类型图标：直接复用数据源管理唯一真相源 DatasourceTypeIcon（离线官方品牌图，全平台风格一致） -->
  <DatasourceTypeIcon v-if="kind === 'datasource'" :type="dsType" :size="Math.max(18, size + 2)" framed />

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
