<script setup lang="tsx">
import { computed } from 'vue';
import { NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';

defineOptions({ name: 'ProcDryRunPreviewDrawer' });

interface Props {
  result: Api.Processing.DryRunResult | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const cols = props.result?.outputColumns || [];
  return cols.map(c => ({
    title: c,
    key: c,
    minWidth: c === '判定状态' ? 105 : 140,
    ellipsis: { tooltip: true },
    render: row => {
      if (c === '判定状态') {
        const v = String(row[c] || '');
        const type = v.includes('合规') ? 'success' : v.includes('隔离') ? 'error' : 'warning';
        return (
          <NTag size="small" type={type} bordered={false}>
            {v}
          </NTag>
        );
      }
      return <span class="font-mono text-xs">{row[c] ?? ''}</span>;
    }
  }));
});
</script>

<template>
  <NDrawer v-model:show="show" :width="960" placement="right">
    <NDrawerContent title="清洗标化试跑预览（最多 20 条，零落表安全探验）" closable>
      <template v-if="result">
        <div class="mb-3 grid grid-cols-4 gap-2">
          <NCard size="small">
            <div class="text-xs text-neutral-500">执行模式</div>
            <div class="mt-0.5 text-sm font-semibold">
              {{ result.executionMode === 'LIVE_QUERY' ? '实时数仓试跑' : '离线规则模拟' }}
            </div>
          </NCard>
          <NCard size="small">
            <div class="text-xs text-neutral-500">抽样条数</div>
            <div class="mt-0.5 text-sm font-semibold text-primary">{{ result.sampleCount }}</div>
          </NCard>
          <NCard size="small">
            <div class="text-xs text-neutral-500">预计合规入库</div>
            <div class="mt-0.5 text-sm font-semibold text-emerald-600">{{ result.validCount }}</div>
          </NCard>
          <NCard size="small">
            <div class="text-xs text-neutral-500">预计隔离问题行</div>
            <div class="mt-0.5 text-sm font-semibold text-rose-600">{{ result.dirtyCount }}</div>
          </NCard>
        </div>

        <NAlert :type="result.success ? 'success' : 'warning'" :bordered="false" class="mb-3 text-xs">
          {{ result.message }}（耗时 {{ result.durationMs }} ms）
        </NAlert>

        <NDataTable
          :columns="tableColumns"
          :data="result.rows || []"
          :scroll-x="Math.max(880, (result.outputColumns?.length || 1) * 145)"
          :max-height="420"
          size="small"
        />

        <NCard size="small" title="本次试跑 SQL 语句" class="mt-3">
          <pre
            class="max-h-52 overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-2.5 font-mono text-[11px] text-emerald-300"
            >{{ result.previewSql }}</pre
          >
        </NCard>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
