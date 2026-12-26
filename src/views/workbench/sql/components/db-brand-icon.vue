<script setup lang="ts">
import { computed } from 'vue';
import IconLucideBinary from '~icons/lucide/binary';
import IconLucideBraces from '~icons/lucide/braces';
import IconLucideCalendarClock from '~icons/lucide/calendar-clock';
import IconLucideCircleDot from '~icons/lucide/circle-dot';
import IconLucideDatabase from '~icons/lucide/database';
import IconLucideFileTerminal from '~icons/lucide/file-terminal';
import IconLucideFolder from '~icons/lucide/folder';
import IconLucideFolderOpen from '~icons/lucide/folder-open';
import IconLucideHash from '~icons/lucide/hash';
import IconLucideKeyRound from '~icons/lucide/key-round';
import IconLucideLayoutGrid from '~icons/lucide/layout-grid';
import IconLucidePin from '~icons/lucide/pin';
import IconLucideTable2 from '~icons/lucide/table-2';
import IconLucideToggleLeft from '~icons/lucide/toggle-left';
import IconLucideType from '~icons/lucide/type';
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
  colType?: string;
  size?: number;
}

const props = withDefaults(defineProps<Props>(), {
  kind: 'datasource',
  dsType: 'postgresql',
  colType: '',
  size: 15
});

type ColumnSemanticKind = 'number' | 'date' | 'bool' | 'json' | 'binary' | 'text' | 'other';

const columnSemantic = computed<ColumnSemanticKind>(() => {
  const t = (props.colType || '').trim().toLowerCase();
  if (!t) return 'other';
  if (/int|num|dec|float|double|real|serial|money|fixed|long|short/.test(t)) return 'number';
  if (/date|time|year|interval/.test(t)) return 'date';
  if (/bool|bit/.test(t)) return 'bool';
  if (/json|xml|array|map|struct|object/.test(t)) return 'json';
  if (/blob|bytea|binary|raw|image/.test(t)) return 'binary';
  if (/char|text|clob|str|uuid|enum/.test(t)) return 'text';
  return 'other';
});
</script>

<template>
  <!-- 数据源类型图标：统一复用数据源管理 DatasourceTypeIcon，小尺寸透明无底框直出 -->
  <DatasourceTypeIcon v-if="kind === 'datasource'" :type="dsType" :size="Math.max(17, size + 1)" :framed="false" />

  <!-- 对象树与标签语义图标：100% 统一使用圆润现代 Lucide 线性图标，表意直观无歧义 -->
  <IconLucideDatabase
    v-else-if="kind === 'database'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-slate-500 dark:text-slate-400"
  />
  <IconLucideFolder
    v-else-if="kind === 'schema' || kind === 'folder'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-amber-600/80 dark:text-amber-400/80"
  />
  <IconLucideFolderOpen
    v-else-if="kind === 'folder-open'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-amber-600/85 dark:text-amber-400/85"
  />
  <IconLucidePin
    v-else-if="kind === 'table-pin'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-amber-500 dark:text-amber-400"
  />
  <IconLucideTable2
    v-else-if="kind === 'table'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-blue-600/85 dark:text-sky-400/90"
  />
  <IconLucideTable2
    v-else-if="kind === 'table-data'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-blue-600 dark:text-sky-400"
  />
  <IconLucideLayoutGrid
    v-else-if="kind === 'overview'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-indigo-500 dark:text-indigo-400"
  />
  <IconLucideKeyRound
    v-else-if="kind === 'pk'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-amber-500 dark:text-amber-400"
  />

  <!-- 按列数据类型智能区分字段图标（数值 # / 日期时间 / 文本 T / 布尔 / JSON / 二进制） -->
  <template v-else-if="kind === 'column'">
    <IconLucideHash
      v-if="columnSemantic === 'number'"
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-indigo-500/85 dark:text-indigo-400/85"
    />
    <IconLucideCalendarClock
      v-else-if="columnSemantic === 'date'"
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-teal-600/85 dark:text-teal-400/85"
    />
    <IconLucideToggleLeft
      v-else-if="columnSemantic === 'bool'"
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-violet-500/85 dark:text-violet-400/85"
    />
    <IconLucideBraces
      v-else-if="columnSemantic === 'json'"
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-amber-600/85 dark:text-amber-400/85"
    />
    <IconLucideBinary
      v-else-if="columnSemantic === 'binary'"
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-slate-500 dark:text-slate-400"
    />
    <IconLucideType
      v-else-if="columnSemantic === 'text'"
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-slate-500/90 dark:text-slate-400"
    />
    <IconLucideCircleDot
      v-else
      :style="{ width: `${size}px`, height: `${size}px` }"
      class="shrink-0 text-slate-400 dark:text-slate-500"
    />
  </template>

  <IconLucideFileTerminal
    v-else
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-blue-600 dark:text-sky-400"
  />
</template>
