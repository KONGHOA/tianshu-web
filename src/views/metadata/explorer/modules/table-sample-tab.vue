<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchPreviewTableSample } from '@/service/api/metadata';

defineOptions({ name: 'TableSampleTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const loading = ref(false);
const limit = ref(20);
const filterCol = ref<string | null>(null);
const filterOp = ref<Api.Metadata.FilterOperator>('EQ');
const filterVal = ref('');
const sampleResult = ref<Api.Metadata.SamplePreviewResult | null>(null);

const limitOptions = [
  { label: '预览 20 行', value: 20 },
  { label: '预览 50 行（上限）', value: 50 }
];

const operatorOptions = [
  { label: '等于 (=)', value: 'EQ' },
  { label: '模糊 (LIKE)', value: 'LIKE' },
  { label: '大于等于 (>=)', value: 'GTE' },
  { label: '小于等于 (<=)', value: 'LTE' }
];

const columnOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: `${c.columnName}${c.displayName ? ` (${c.displayName})` : ''}`,
    value: c.columnName
  }))
);

async function loadSample() {
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const filter: Api.Metadata.PartitionFilterParams | null =
      filterCol.value && filterVal.value.trim()
        ? {
            columnName: filterCol.value,
            operator: filterOp.value,
            value: filterVal.value.trim()
          }
        : null;

    const { data, error } = await fetchPreviewTableSample(props.tableDetail.tableId, {
      limit: limit.value,
      filter
    });
    if (!error && data) {
      sampleResult.value = data;
    }
  } finally {
    loading.value = false;
  }
}

function handleResetFilter() {
  filterCol.value = null;
  filterOp.value = 'EQ';
  filterVal.value = '';
  loadSample();
}

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() =>
  (sampleResult.value?.columns || []).map(col => ({
    key: col.columnName,
    minWidth: 150,
    ellipsis: { tooltip: true },
    title: () => (
      <div class="flex items-center gap-4px">
        <span class="font-600 font-mono">{col.columnName}</span>
        {col.masked && (
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <NTag size="tiny" bordered={false} type="warning">
                  脱敏
                </NTag>
              ),
              default: () => col.maskReason || '敏感列实时脱敏保护'
            }}
          </NTooltip>
        )}
      </div>
    ),
    render: row => {
      const val = row[col.columnName];
      if (val === null || val === undefined) {
        return <span class="text-11px text-slate-400 italic">NULL</span>;
      }
      if (val === '') {
        return <span class="text-11px text-slate-400 italic">(空串)</span>;
      }
      return (
        <span class={['text-12px font-mono', col.masked ? 'text-amber-700 dark:text-amber-300' : '']}>
          {String(val)}
        </span>
      );
    }
  }))
);

watch(
  () => props.tableDetail?.tableId,
  () => {
    filterCol.value = null;
    filterVal.value = '';
    loadSample();
  },
  { immediate: true }
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <NAlert type="info" :show-icon="true">
      实时脱敏保护已强制生效：依据 GADSJ 231 敏感分级、210
      实体识别结果及敏感列名安全兜底规则实时掩码渲染，单次预览硬性上限 50 行，全部查询行为记入系统操作审计日志。
    </NAlert>

    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="limit"
            size="small"
            :options="limitOptions"
            class="w-150px"
            @update:value="loadSample"
          />
          <NSelect
            v-model:value="filterCol"
            size="small"
            clearable
            filterable
            :options="columnOptions"
            placeholder="结构化筛选列（可选）"
            class="w-180px"
          />
          <NSelect v-model:value="filterOp" size="small" :options="operatorOptions" class="w-125px" />
          <NInput
            v-model:value="filterVal"
            size="small"
            clearable
            placeholder="筛选值..."
            class="w-165px"
            @keyup.enter="loadSample"
          />
          <NButton size="small" type="primary" ghost :loading="loading" @click="loadSample">查询预览</NButton>
          <NButton size="small" @click="handleResetFilter">重置</NButton>
        </div>

        <div v-if="sampleResult" class="flex items-center gap-6px text-12px text-slate-500 dark:text-slate-400">
          <NTag size="small" :bordered="false" type="primary">返回 {{ sampleResult.returnedRows }} 行</NTag>
          <NTag v-if="sampleResult.maskedColumnCount > 0" size="small" :bordered="false" type="warning">
            已脱敏 {{ sampleResult.maskedColumnCount }} 列
          </NTag>
          <span>{{ sampleResult.durationMs }} ms</span>
        </div>
      </div>

      <NDataTable
        size="small"
        :loading="loading"
        :columns="tableColumns"
        :data="sampleResult?.rows || []"
        :scroll-x="Math.max(800, (sampleResult?.columns?.length || 5) * 165)"
        :max-height="460"
      />
    </NCard>
  </div>
</template>
