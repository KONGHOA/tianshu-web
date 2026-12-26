<script setup lang="ts">
import { computed, ref } from 'vue';
import { Handle, Position } from '@vue-flow/core';
import { NTag } from 'naive-ui';

export interface ErNodeCardData {
  table: Api.Workbench.ErTableNode;
  dsId: CommonType.IdType;
  onOpenSql?: (tableName: string, schemaName: string) => void;
}

const props = defineProps<{
  data: ErNodeCardData;
}>();

const expanded = ref(false);

const visibleColumns = computed(() => {
  const cols = props.data.table.columns || [];
  return expanded.value ? cols : cols.slice(0, 10);
});

const hiddenCount = computed(() => Math.max(0, (props.data.table.columns?.length || 0) - 10));
</script>

<template>
  <div
    class="w-268px overflow-hidden rd-10px border border-slate-200/90 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-white/14 dark:bg-[#1e2025]"
  >
    <Handle type="target" :position="Position.Left" class="!h-8px !w-8px !bg-blue-500" />
    <Handle type="source" :position="Position.Right" class="!h-8px !w-8px !bg-emerald-500" />

    <!-- 表头 -->
    <div
      class="flex items-center justify-between gap-6px border-b border-slate-200/80 bg-slate-50/90 px-10px py-7px dark:border-white/10 dark:bg-white/5"
    >
      <div class="min-w-0">
        <div class="truncate text-12px text-slate-900 font-700 font-mono dark:text-slate-100">
          {{ data.table.tableName }}
        </div>
        <div v-if="data.table.displayName" class="truncate text-10px text-slate-500 dark:text-slate-400">
          {{ data.table.displayName }}
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-4px">
        <NTag v-if="data.table.sensitivityLevel" size="tiny" :bordered="false" type="warning">
          {{ data.table.sensitivityLevel }}
        </NTag>
        <button
          v-if="data.onOpenSql"
          type="button"
          class="cursor-pointer rd-4px border border-blue-500/30 bg-blue-50 px-5px py-1px text-10px text-blue-600 transition-colors hover:bg-blue-100 dark:bg-sky-500/15 dark:text-sky-300"
          title="在 SQL 工作台打开查询"
          @click.stop="data.onOpenSql(data.table.tableName, data.table.schemaName || '')"
        >
          SQL
        </button>
      </div>
    </div>

    <!-- 字段列表 -->
    <div class="divide-y divide-slate-100 dark:divide-white/6">
      <div
        v-for="col in visibleColumns"
        :key="col.columnName"
        class="flex items-center justify-between gap-6px px-10px py-4px text-11px"
      >
        <div class="min-w-0 flex items-center gap-4px">
          <span v-if="col.primaryKey" class="shrink-0 text-amber-500" title="主键">🔑</span>
          <span v-else-if="col.foreignKey" class="shrink-0 text-blue-500" title="外键">🔗</span>
          <span class="truncate text-slate-800 font-mono dark:text-slate-200">{{ col.columnName }}</span>
        </div>
        <span class="shrink-0 text-10px text-slate-400 font-mono dark:text-slate-500">
          {{ col.dataType }}{{ col.dataLength ? `(${col.dataLength})` : '' }}
        </span>
      </div>
    </div>

    <!-- 展开/折叠尾栏 -->
    <div
      v-if="hiddenCount > 0"
      class="cursor-pointer border-t border-slate-100 bg-slate-50/50 py-4px text-center text-10px text-blue-600 hover:bg-slate-100/70 dark:border-white/8 dark:bg-white/3 dark:text-sky-400"
      @click.stop="expanded = !expanded"
    >
      {{ expanded ? '收起多余字段' : `展开其余 ${hiddenCount} 列...` }}
    </div>
  </div>
</template>
