<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NPopover, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import IconCarbonLocked from '~icons/carbon/locked';
import { fetchPreviewTableSample } from '@/service/api/metadata';

defineOptions({ name: 'TableSampleTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const PREVIEW_LIMIT = 20;
const NUMERIC_TYPES = new Set(['INTEGER', 'BIGINT', 'DECIMAL', 'INT', 'FLOAT', 'DOUBLE', 'NUMERIC']);

const loading = ref(false);
const sampleResult = ref<Api.Metadata.SamplePreviewResult | null>(null);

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

function resolveColumnMeaning(col: Api.Metadata.SampleColumnMeta) {
  return (col.businessMeaning || tableColMap.value.get(col.columnName)?.businessMeaning || '').trim();
}

function isColumnPk(col: Api.Metadata.SampleColumnMeta) {
  return col.isPk === '1' || tableColMap.value.get(col.columnName)?.isPk === '1';
}

function isColumnNotNull(col: Api.Metadata.SampleColumnMeta) {
  return (col.isNullable ?? tableColMap.value.get(col.columnName)?.isNullable) === '0';
}

function formatCellDisplay(val: unknown) {
  if (typeof val === 'object' && val !== null) {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

async function loadSample() {
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchPreviewTableSample(props.tableDetail.tableId, {
      limit: PREVIEW_LIMIT
    });
    if (!error && data) {
      sampleResult.value = data;
    }
  } finally {
    loading.value = false;
  }
}

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const indexCol: DataTableColumns<Record<string, any>>[number] = {
    key: '__row_index__',
    title: '#',
    width: 48,
    align: 'center',
    fixed: 'left',
    render: (_row, rowIndex) => <span class="text-11px text-slate-400 tabular-nums">{rowIndex + 1}</span>
  };

  const dataCols: DataTableColumns<Record<string, any>> = (sampleResult.value?.columns || []).map(col => {
    const comment = resolveColumnComment(col);
    const meaning = resolveColumnMeaning(col);
    const isPk = isColumnPk(col);
    const isNotNull = isColumnNotNull(col);
    const isNumeric = !col.masked && NUMERIC_TYPES.has((col.dataType || '').toUpperCase());

    return {
      key: col.columnName,
      minWidth: 176,
      maxWidth: 260,
      align: 'left',
      title: () => (
        <NPopover trigger="hover" placement="top" delay={240}>
          {{
            trigger: () => (
              <div class="min-w-0 flex flex-col gap-2px py-1px">
                {/* 第一行：物理字段名 + PK / NN / 脱敏图标 */}
                <div class="min-w-0 flex items-center justify-start gap-4px">
                  <span class="truncate text-12.5px text-slate-800 font-600 font-mono dark:text-slate-100">
                    {col.columnName}
                  </span>
                  {isPk && (
                    <span class="inline-flex shrink-0" title="主键约束 (PRIMARY KEY)">
                      <NTag size="tiny" bordered={false} type="warning">
                        PK
                      </NTag>
                    </span>
                  )}
                  {isNotNull && (
                    <span class="inline-flex shrink-0" title="非空约束 (NOT NULL)">
                      <NTag size="tiny" bordered={false} type="info">
                        NN
                      </NTag>
                    </span>
                  )}
                  {col.masked && (
                    <span
                      class="inline-flex shrink-0 text-11px text-amber-600 dark:text-amber-400"
                      title={col.maskReason || '已实时脱敏'}
                    >
                      <IconCarbonLocked />
                    </span>
                  )}
                </div>

                {/* 第二行：中文注释 + 紧凑数据类型 */}
                <div class="min-w-0 flex items-center justify-between gap-6px text-11px font-normal">
                  <span class="truncate text-slate-500 dark:text-slate-400">{comment || '-'}</span>
                  <span class="shrink-0 text-10px text-slate-400 font-mono lowercase">
                    {col.rawDataType || col.dataType}
                  </span>
                </div>
              </div>
            ),
            default: () => (
              <div class="max-w-300px flex flex-col gap-4px text-12px">
                <div class="flex flex-wrap items-center gap-6px">
                  <span class="text-slate-800 font-600 font-mono dark:text-slate-100">{col.columnName}</span>
                  {isPk && (
                    <NTag size="tiny" bordered={false} type="warning">
                      PK
                    </NTag>
                  )}
                  {isNotNull && (
                    <NTag size="tiny" bordered={false} type="info">
                      NN
                    </NTag>
                  )}
                  <span class="text-11px text-slate-400 font-mono">{col.rawDataType || col.dataType}</span>
                </div>
                {comment && <div class="text-slate-600 dark:text-slate-300">注释：{comment}</div>}
                {meaning && <div class="text-11px text-slate-500 dark:text-slate-400">业务含义：{meaning}</div>}
                {col.masked && (
                  <div class="text-11px text-amber-700 dark:text-amber-300">
                    {col.maskReason || '敏感数据已实时脱敏保护'}
                  </div>
                )}
              </div>
            )
          }}
        </NPopover>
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

        const displayText = formatCellDisplay(val);
        const cellNode = col.masked ? (
          <span class="block max-w-236px truncate rd-4px bg-amber-500/8 px-6px py-1px text-12px text-amber-800 font-mono dark:bg-amber-400/12 dark:text-amber-200">
            {displayText}
          </span>
        ) : (
          <span
            class={[
              'block max-w-236px truncate text-12.5px text-slate-700 dark:text-slate-200 font-mono',
              isNumeric ? 'tabular-nums' : ''
            ]}
          >
            {displayText}
          </span>
        );

        if (displayText.length <= 12) {
          return cellNode;
        }

        return (
          <NPopover trigger="hover" placement="top-start" delay={180}>
            {{
              trigger: () => cellNode,
              default: () => (
                <div class="max-h-240px max-w-440px overflow-y-auto whitespace-pre-wrap break-all text-12px leading-relaxed font-mono">
                  <span
                    class={
                      col.masked ? 'text-amber-800 dark:text-amber-200' : 'text-slate-700 dark:text-slate-200'
                    }
                  >
                    {displayText}
                  </span>
                </div>
              )
            }}
          </NPopover>
        );
      }
    };
  });

  return [indexCol, ...dataCols];
});

const previewRows = computed(() =>
  (sampleResult.value?.rows || []).map((row, idx) => ({
    ...row,
    __rowKey: idx
  }))
);

const tableScrollX = computed(() => Math.max(820, (sampleResult.value?.columns?.length || 4) * 176 + 56));

watch(
  () => props.tableDetail?.tableId,
  () => {
    loadSample();
  },
  { immediate: true }
);
</script>

<template>
  <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px !p-14px">
    <!-- 极简顶栏：只读样例说明 + 精简状态 + 刷新 -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex items-center gap-8px">
        <span class="text-14px text-slate-800 font-600 dark:text-slate-100">样例数据预览</span>
        <span class="text-12px text-slate-400">仅展示前 20 条脱敏样例，用于了解表数据形态</span>
      </div>

      <div class="flex items-center gap-6px text-12px">
        <span
          v-if="sampleResult"
          class="inline-flex items-center rd-full bg-slate-100 px-8px py-2px text-11px text-slate-600 tabular-nums dark:bg-white/8 dark:text-slate-300"
        >
          {{ sampleResult.returnedRows }} / 20 条
        </span>
        <span
          v-if="sampleResult && sampleResult.maskedColumnCount > 0"
          class="inline-flex items-center gap-3px rd-full bg-amber-500/12 px-8px py-2px text-11px text-amber-700 font-500 tabular-nums dark:bg-amber-400/15 dark:text-amber-300"
        >
          <icon-carbon-locked class="text-11px" />
          已脱敏 {{ sampleResult.maskedColumnCount }} 列
        </span>
        <span
          v-if="sampleResult"
          class="inline-flex items-center rd-full bg-slate-100 px-8px py-2px text-11px text-slate-500 tabular-nums dark:bg-white/8 dark:text-slate-400"
        >
          {{ sampleResult.durationMs }} ms
        </span>
        <NTooltip trigger="hover">
          <template #trigger>
            <icon-carbon-security class="cursor-help text-14px text-primary" />
          </template>
          <span>实时动态脱敏保护，不支持条件查询，预览行为已记入审计日志</span>
        </NTooltip>
        <NButton size="tiny" secondary :loading="loading" @click="loadSample">刷新</NButton>
      </div>
    </div>

    <!-- 列表主体：与「数据画像」保持完全一致的清爽边框表格样式 -->
    <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :single-line="false"
        :loading="loading"
        :columns="tableColumns"
        :data="previewRows"
        :row-key="row => row.__rowKey"
        :scroll-x="tableScrollX"
        :max-height="560"
      />
    </div>
  </NCard>
</template>
