<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchPreviewTableSample } from '@/service/api/metadata';

defineOptions({ name: 'TableSampleTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const NUMERIC_TYPES = new Set(['INTEGER', 'BIGINT', 'DECIMAL', 'INT', 'FLOAT', 'DOUBLE', 'NUMERIC']);

const loading = ref(false);
const limit = ref(20);
const filterCol = ref<string | null>(null);
const filterOp = ref<Api.Metadata.FilterOperator>('EQ');
const filterVal = ref('');
const colKeyword = ref('');
const onlyMaskedCols = ref(false);
const sampleResult = ref<Api.Metadata.SamplePreviewResult | null>(null);

const operatorOptions = [
  { label: '等于 (=)', value: 'EQ' },
  { label: '包含 (LIKE)', value: 'LIKE' },
  { label: '大于等于 (>=)', value: 'GTE' },
  { label: '小于等于 (<=)', value: 'LTE' }
];

const tableColMap = computed(() => {
  const map = new Map<string, Api.Metadata.MetaColumn>();
  for (const col of props.tableDetail.columns || []) {
    map.set(col.columnName, col);
  }
  return map;
});

function resolveColumnComment(col: { columnName: string; displayComment?: string; displayName?: string }) {
  const fromTable = tableColMap.value.get(col.columnName);
  const candidates = [
    col.displayComment,
    fromTable?.displayComment,
    fromTable?.businessComment,
    fromTable?.sourceComment,
    col.displayName,
    fromTable?.displayName
  ];
  for (const item of candidates) {
    const trimmed = (item || '').trim();
    if (trimmed) return trimmed;
  }
  return '';
}

const columnOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => {
    const comment = resolveColumnComment(c);
    return {
      label: comment ? `${comment} (${c.columnName})` : c.columnName,
      value: c.columnName
    };
  })
);

const visibleSampleColumns = computed(() => {
  const list = sampleResult.value?.columns || [];
  const kw = colKeyword.value.trim().toLowerCase();
  return list.filter(col => {
    if (onlyMaskedCols.value && !col.masked) return false;
    if (!kw) return true;
    const comment = resolveColumnComment(col).toLowerCase();
    return col.columnName.toLowerCase().includes(kw) || comment.includes(kw);
  });
});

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
  colKeyword.value = '';
  onlyMaskedCols.value = false;
  loadSample();
}

function renderLockIcon() {
  return (
    <svg class="h-11px w-11px shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </svg>
  );
}

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const indexCol: DataTableColumns<Record<string, any>>[number] = {
    key: '__row_index__',
    title: '#',
    width: 52,
    align: 'center',
    fixed: 'left',
    render: (_row, rowIndex) => (
      <span class="text-11px text-slate-400 font-500 tabular-nums">{rowIndex + 1}</span>
    )
  };

  const dataCols: DataTableColumns<Record<string, any>> = visibleSampleColumns.value.map(col => {
    const comment = resolveColumnComment(col);
    const hasComment = Boolean(comment);
    const isNumeric = !col.masked && NUMERIC_TYPES.has((col.dataType || '').toUpperCase());

    return {
      key: col.columnName,
      minWidth: 168,
      align: isNumeric ? 'right' : 'left',
      ellipsis: { tooltip: true },
      title: () => (
        <div class={['flex items-center gap-6px min-w-0', isNumeric ? 'justify-end' : 'justify-start']}>
          {hasComment ? (
            <NTooltip trigger="hover" placement="top">
              {{
                trigger: () => (
                  <span class="max-w-150px cursor-help truncate text-13px text-slate-800 font-600 underline decoration-slate-300 decoration-dotted underline-offset-4 dark:text-slate-100 dark:decoration-slate-500">
                    {comment}
                  </span>
                ),
                default: () => (
                  <div class="flex flex-col gap-2px text-12px">
                    <div class="flex items-center gap-6px">
                      <span class="text-slate-400">字段名</span>
                      <span class="font-600 font-mono">{col.columnName}</span>
                    </div>
                    <div class="flex items-center gap-6px">
                      <span class="text-slate-400">类型</span>
                      <span class="text-11px font-mono">{col.dataType}</span>
                    </div>
                  </div>
                )
              }}
            </NTooltip>
          ) : (
            <NTooltip trigger="hover" placement="top">
              {{
                trigger: () => (
                  <span class="max-w-150px truncate text-12.5px text-slate-700 font-600 font-mono dark:text-slate-200">
                    {col.columnName}
                  </span>
                ),
                default: () => (
                  <div class="text-12px">
                    <span class="font-600 font-mono">{col.columnName}</span>
                    <span class="ml-6px text-11px text-slate-400">{col.dataType}</span>
                  </div>
                )
              }}
            </NTooltip>
          )}

          {col.masked && (
            <NTooltip trigger="hover" placement="top">
              {{
                trigger: () => (
                  <span class="inline-flex shrink-0 cursor-help items-center gap-2px rd-full bg-amber-500/12 px-6px py-1px text-10px text-amber-700 font-600 dark:bg-amber-400/15 dark:text-amber-300">
                    {renderLockIcon()}
                    <span>脱敏</span>
                  </span>
                ),
                default: () => col.maskReason || '敏感数据已实时脱敏保护'
              }}
            </NTooltip>
          )}
        </div>
      ),
      render: row => {
        const val = row[col.columnName];
        if (val === null || val === undefined) {
          return (
            <span class="inline-block rd-4px bg-slate-100/90 px-6px py-1px text-11px text-slate-400 font-mono italic dark:bg-white/6">
              NULL
            </span>
          );
        }
        if (val === '') {
          return (
            <span class="inline-block rd-4px bg-slate-100/90 px-6px py-1px text-11px text-slate-400 italic dark:bg-white/6">
              空串
            </span>
          );
        }
        if (col.masked) {
          return (
            <span class="inline-block max-w-full truncate rd-4px bg-amber-500/8 px-6px py-1px text-12px text-amber-800 font-mono dark:bg-amber-400/12 dark:text-amber-200">
              {String(val)}
            </span>
          );
        }
        return (
          <span
            class={[
              'text-12.5px text-slate-700 dark:text-slate-200',
              isNumeric ? 'font-mono tabular-nums' : 'font-mono'
            ]}
          >
            {String(val)}
          </span>
        );
      }
    };
  });

  return [indexCol, ...dataCols];
});

watch(
  () => props.tableDetail?.tableId,
  () => {
    filterCol.value = null;
    filterVal.value = '';
    colKeyword.value = '';
    onlyMaskedCols.value = false;
    loadSample();
  },
  { immediate: true }
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-12px !p-14px">
      <!-- 顶部主操作栏：行数切换 + 结构化筛选 + 实时状态胶囊 -->
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <NRadioGroup v-model:value="limit" size="small" @update:value="loadSample">
            <NRadioButton :value="20">20 行</NRadioButton>
            <NRadioButton :value="50">50 行</NRadioButton>
          </NRadioGroup>

          <div
            class="flex flex-wrap items-center gap-6px rd-8px border border-slate-200/80 bg-slate-50/80 px-8px py-4px dark:border-white/10 dark:bg-white/4"
          >
            <NSelect
              v-model:value="filterCol"
              size="small"
              clearable
              filterable
              :options="columnOptions"
              placeholder="选择筛选字段"
              class="w-190px"
            />
            <NSelect v-model:value="filterOp" size="small" :options="operatorOptions" class="w-118px" />
            <NInput
              v-model:value="filterVal"
              size="small"
              clearable
              placeholder="输入筛选条件值（回车）"
              class="w-170px"
              @keyup.enter="loadSample"
            />
          </div>

          <NButton size="small" type="primary" :loading="loading" @click="loadSample">查询</NButton>
          <NButton size="small" quaternary @click="handleResetFilter">重置</NButton>
        </div>

        <div v-if="sampleResult" class="flex flex-wrap items-center gap-6px">
          <span
            class="inline-flex items-center gap-4px rd-full bg-primary/10 px-10px py-3px text-12px text-primary font-600 tabular-nums"
          >
            返回 {{ sampleResult.returnedRows }} 行
          </span>
          <span
            v-if="sampleResult.maskedColumnCount > 0"
            class="inline-flex items-center gap-4px rd-full bg-amber-500/12 px-10px py-3px text-12px text-amber-700 font-600 tabular-nums dark:bg-amber-400/15 dark:text-amber-300"
          >
            已脱敏 {{ sampleResult.maskedColumnCount }} 列
          </span>
          <span
            class="inline-flex items-center rd-full bg-slate-100 px-9px py-3px text-11px text-slate-500 tabular-nums dark:bg-white/8 dark:text-slate-400"
          >
            {{ sampleResult.durationMs }} ms
          </span>
        </div>
      </div>

      <!-- 次级条栏：精简审计提示 + 列快搜与仅看脱敏列 -->
      <div
        class="flex flex-wrap items-center justify-between gap-10px border-y border-slate-100 py-8px dark:border-white/8"
      >
        <div
          class="inline-flex items-center gap-6px rd-6px bg-slate-50 px-10px py-4px text-12px text-slate-500 dark:bg-white/5 dark:text-slate-400"
        >
          <svg
            class="h-14px w-14px shrink-0 text-primary"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
            <path d="M9.5 12.2l1.8 1.8 3.5-3.8" />
          </svg>
          <span>当前样例查询行为将记入系统操作审计日志</span>
        </div>

        <div class="flex flex-wrap items-center gap-10px">
          <NCheckbox v-if="(sampleResult?.maskedColumnCount || 0) > 0" v-model:checked="onlyMaskedCols" size="small">
            仅看脱敏列
          </NCheckbox>
          <NInput
            v-model:value="colKeyword"
            size="small"
            clearable
            placeholder="快搜列注释 / 字段名..."
            class="w-180px"
          />
        </div>
      </div>

      <!-- 数据预览主表 -->
      <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
        <NDataTable
          size="small"
          striped
          :bordered="false"
          :single-line="false"
          :loading="loading"
          :columns="tableColumns"
          :data="sampleResult?.rows || []"
          :scroll-x="Math.max(820, visibleSampleColumns.length * 172 + 52)"
          :max-height="500"
        >
          <template #empty>
            <NEmpty description="当前条件下暂无可预览的样例数据" class="py-48px" />
          </template>
        </NDataTable>
      </div>
    </NCard>
  </div>
</template>
