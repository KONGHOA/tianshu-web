<script setup lang="ts">
import IconCarbonColumn from '~icons/carbon/column';
import IconCarbonDataBase from '~icons/carbon/data-base';
import IconCarbonDataTable from '~icons/carbon/data-table';
import IconCarbonFolder from '~icons/carbon/folder';
import IconCarbonFolderOpen from '~icons/carbon/folder-open';
import IconCarbonGrid from '~icons/carbon/grid';
import IconCarbonLayers from '~icons/carbon/layers';
import IconCarbonPassword from '~icons/carbon/password';
import IconCarbonPinFilled from '~icons/carbon/pin-filled';
import IconCarbonSql from '~icons/carbon/sql';
import IconCarbonTable from '~icons/carbon/table';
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
  size: 15
});
</script>

<template>
  <!-- 数据源类型图标：统一复用数据源管理 DatasourceTypeIcon，小尺寸透明无底框直出 -->
  <DatasourceTypeIcon v-if="kind === 'datasource'" :type="dsType" :size="Math.max(17, size + 1)" :framed="false" />

  <!-- 对象树与标签语义图标：100% 统一使用全站 Carbon 线性矢量图标，字重与描边一致 -->
  <IconCarbonDataBase
    v-else-if="kind === 'database'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-slate-500 dark:text-slate-400"
  />
  <IconCarbonLayers
    v-else-if="kind === 'schema'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-slate-500 dark:text-slate-400"
  />
  <IconCarbonFolder
    v-else-if="kind === 'folder'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-slate-500 dark:text-slate-400"
  />
  <IconCarbonFolderOpen
    v-else-if="kind === 'folder-open'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-slate-500 dark:text-slate-400"
  />
  <IconCarbonPinFilled
    v-else-if="kind === 'table-pin'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-amber-500 dark:text-amber-400"
  />
  <IconCarbonDataTable
    v-else-if="kind === 'table'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-blue-600/85 dark:text-sky-400/90"
  />
  <IconCarbonTable
    v-else-if="kind === 'table-data'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-blue-600 dark:text-sky-400"
  />
  <IconCarbonGrid
    v-else-if="kind === 'overview'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-indigo-500 dark:text-indigo-400"
  />
  <IconCarbonPassword
    v-else-if="kind === 'pk'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-amber-500 dark:text-amber-400"
  />
  <IconCarbonColumn
    v-else-if="kind === 'column'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-slate-400 dark:text-slate-500"
  />
  <IconCarbonSql
    v-else
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="shrink-0 text-blue-600 dark:text-sky-400"
  />
</template>
