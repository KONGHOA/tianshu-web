<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NButton, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchGetTableProfile, fetchTriggerTableProfile } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { formatCount } from '../utils';
import ColumnProfileDrawer from './column-profile-drawer.vue';

defineOptions({ name: 'TableProfileTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const { download } = useDownload();

const loading = ref(false);
const profiling = ref(false);
const overview = ref<Api.Metadata.TableProfileOverview | null>(null);

const profileMode = ref<Api.Metadata.ProfileMode>('DEEP');
const samplePolicy = ref<Api.Metadata.SamplePolicy>('AUTO_DYNAMIC');
const showPartitionFilter = ref(false);
const filterCol = ref<string | null>(null);
const filterOp = ref<Api.Metadata.FilterOperator>('EQ');
const filterVal = ref('');
const filterValEnd = ref('');

const colKeyword = ref('');
const onlyAbnormal = ref(false);

const drawerVisible = ref(false);
const activeCol = ref<Api.Metadata.ColumnProfile | null>(null);

const samplePolicyOptions = [
  { label: '智能动态采样（≤10万全量）', value: 'AUTO_DYNAMIC' },
  { label: '全量精确扫描', value: 'FULL' },
  { label: '固定抽样 10 万行', value: 'STATIC_ROWS' }
];

const operatorOptions = [
  { label: '等于 (=)', value: 'EQ' },
  { label: '大于等于 (>=)', value: 'GTE' },
  { label: '小于等于 (<=)', value: 'LTE' },
  { label: '区间 (BETWEEN)', value: 'BETWEEN' },
  { label: '模糊 (LIKE)', value: 'LIKE' },
  { label: '多值 (IN)', value: 'IN' }
];

const columnSelectOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: c.displayComment ? `${c.displayComment} (${c.columnName})` : `${c.columnName} (${c.dataType})`,
    value: c.columnName
  }))
);

const filteredColumnRows = computed(() => {
  const list = overview.value?.columns || [];
  const kw = colKeyword.value.trim().toLowerCase();
  return list.filter(col => {
    if (onlyAbnormal.value) {
      const hasIssue = Number(col.nullRate ?? 0) >= 20 || Number(col.blankCount ?? 0) > 0;
      if (!hasIssue) return false;
    }
    if (!kw) return true;
    return (
      col.columnName.toLowerCase().includes(kw) ||
      (col.displayComment || '').toLowerCase().includes(kw) ||
      (col.displayName || '').toLowerCase().includes(kw)
    );
  });
});

const qualityLevelMeta = computed(() => {
  const score = Number(overview.value?.qualityScore ?? 0);
  if (score >= 85) return { label: '优良', status: 'success' as const, colorClass: 'text-emerald-600 dark:text-emerald-400' };
  if (score >= 60) return { label: '一般', status: 'warning' as const, colorClass: 'text-amber-600 dark:text-amber-400' };
  return { label: '待治理', status: 'error' as const, colorClass: 'text-rose-600 dark:text-rose-400' };
});

async function loadProfile() {
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetTableProfile(props.tableDetail.tableId);
    if (!error && data) {
      overview.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleRunProfile() {
  profiling.value = true;
  try {
    const partitionFilter: Api.Metadata.PartitionFilterParams | null =
      showPartitionFilter.value && filterCol.value && filterVal.value.trim()
        ? {
            columnName: filterCol.value,
            operator: filterOp.value,
            value: filterVal.value.trim(),
            valueEnd: filterOp.value === 'BETWEEN' ? filterValEnd.value.trim() : null
          }
        : null;

    const { data, error } = await fetchTriggerTableProfile({
      tableId: props.tableDetail.tableId,
      profileMode: profileMode.value,
      samplePolicy: samplePolicy.value,
      sampleRowsLimit: 100000,
      async: false,
      partitionFilter
    });
    if (!error && data) {
      if (data.status === 'SUCCESS') {
        window.$message?.success(
          `数据探查完成：扫描 ${formatCount(data.scannedRows)} 行，综合质量分 ${data.qualityScore}`
        );
      } else {
        window.$message?.error(data.errorMessage || '数据探查执行失败');
      }
      await loadProfile();
      emit('updated');
    }
  } finally {
    profiling.value = false;
  }
}

async function handleExportExcel() {
  await download(
    `/metadata/profile/table/${props.tableDetail.tableId}/export`,
    {},
    `数据探查报告_${props.tableDetail.tableName}.xlsx`
  );
}

function openColDrawer(col: Api.Metadata.ColumnProfile) {
  if (!col.dataDate) return;
  activeCol.value = col;
  drawerVisible.value = true;
}

function formatNumVal(val: number | null | undefined, suffix = '') {
  if (val === null || val === undefined) return '-';
  return `${val}${suffix}`;
}

function resolveComment(row: Api.Metadata.ColumnProfile) {
  return (row.displayComment || row.displayName || '').trim() || '-';
}

const columns = computed<DataTableColumns<Api.Metadata.ColumnProfile>>(() => [
  {
    key: 'ordinalPosition',
    title: '序号',
    width: 56,
    align: 'center',
    fixed: 'left',
    render: row => <span class="text-12px text-slate-400 tabular-nums">{row.ordinalPosition}</span>
  },
  {
    key: 'columnName',
    title: '字段名',
    width: 172,
    fixed: 'left',
    ellipsis: { tooltip: true },
    render: row => (
      <div class="min-w-0 flex items-center gap-6px">
        <span class="truncate text-13px text-slate-800 font-600 font-mono dark:text-slate-100">{row.columnName}</span>
        {row.isPk === '1' && (
          <NTag size="tiny" bordered={false} type="warning" class="shrink-0">
            PK
          </NTag>
        )}
      </div>
    )
  },
  {
    key: 'displayComment',
    title: '字段注释',
    minWidth: 160,
    ellipsis: { tooltip: true },
    render: row => {
      const text = resolveComment(row);
      return (
        <span class={['text-12.5px', text === '-' ? 'text-slate-400' : 'text-slate-700 dark:text-slate-200']}>
          {text}
        </span>
      );
    }
  },
  {
    key: 'rawDataType',
    title: '字段类型',
    width: 128,
    ellipsis: { tooltip: true },
    render: row => (
      <span class="text-12px text-slate-500 font-mono dark:text-slate-400">{row.rawDataType || row.dataType}</span>
    )
  },
  {
    key: 'blankCount',
    title: '空串数量',
    width: 98,
    align: 'right',
    sorter: (a, b) => Number(a.blankCount ?? -1) - Number(b.blankCount ?? -1),
    render: row =>
      row.dataDate ? (
        <span
          class={[
            'text-12.5px font-mono tabular-nums',
            Number(row.blankCount ?? 0) > 0 ? 'text-amber-600 font-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'
          ]}
        >
          {formatCount(row.blankCount)}
        </span>
      ) : (
        <span class="text-slate-400">-</span>
      )
  },
  {
    key: 'blankRate',
    title: '空串率',
    width: 90,
    align: 'right',
    sorter: (a, b) => Number(a.blankRate ?? -1) - Number(b.blankRate ?? -1),
    render: row =>
      row.dataDate ? (
        <span
          class={[
            'text-12.5px font-mono tabular-nums',
            Number(row.blankRate ?? 0) > 0 ? 'text-amber-600 font-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'
          ]}
        >
          {formatNumVal(row.blankRate ?? 0, '%')}
        </span>
      ) : (
        <span class="text-slate-400">-</span>
      )
  },
  {
    key: 'nullCount',
    title: '空值数量',
    width: 98,
    align: 'right',
    sorter: (a, b) => Number(a.nullCount ?? -1) - Number(b.nullCount ?? -1),
    render: row =>
      row.dataDate ? (
        <span
          class={[
            'text-12.5px font-mono tabular-nums',
            Number(row.nullRate ?? 0) >= 50 ? 'text-rose-500 font-600' : 'text-slate-600 dark:text-slate-300'
          ]}
        >
          {formatCount(row.nullCount)}
        </span>
      ) : (
        <span class="text-slate-400">-</span>
      )
  },
  {
    key: 'nullRate',
    title: '空值率',
    width: 90,
    align: 'right',
    sorter: (a, b) => Number(a.nullRate ?? -1) - Number(b.nullRate ?? -1),
    render: row => {
      if (!row.dataDate) return <span class="text-slate-400">-</span>;
      const rate = Number(row.nullRate ?? 0);
      return (
        <span
          class={[
            'text-12.5px font-mono tabular-nums',
            rate >= 50
              ? 'text-rose-500 font-700'
              : rate >= 20
                ? 'text-amber-600 font-600 dark:text-amber-400'
                : 'text-slate-600 dark:text-slate-300'
          ]}
        >
          {rate}%
        </span>
      );
    }
  },
  {
    key: 'distinctCount',
    title: '去重数量',
    width: 98,
    align: 'right',
    sorter: (a, b) => Number(a.distinctCount ?? -1) - Number(b.distinctCount ?? -1),
    render: row =>
      row.dataDate ? (
        <span class="text-12.5px text-slate-700 font-600 font-mono tabular-nums dark:text-slate-200">
          {formatCount(row.distinctCount)}
        </span>
      ) : (
        <span class="text-slate-400">-</span>
      )
  },
  {
    key: 'distinctRate',
    title: '唯一率',
    width: 90,
    align: 'right',
    sorter: (a, b) => Number(a.distinctRate ?? -1) - Number(b.distinctRate ?? -1),
    render: row =>
      row.dataDate ? (
        <span class="text-12.5px text-primary font-600 font-mono tabular-nums">
          {formatNumVal(row.distinctRate ?? 0, '%')}
        </span>
      ) : (
        <span class="text-slate-400">-</span>
      )
  },
  {
    key: 'minVal',
    title: '最小值',
    minWidth: 140,
    ellipsis: { tooltip: true },
    render: row => {
      if (!row.dataDate || row.minVal === null || row.minVal === undefined || row.minVal === '') {
        return <span class="text-slate-400">-</span>;
      }
      return <span class="text-12px text-slate-700 font-mono dark:text-slate-200">{row.minVal}</span>;
    }
  },
  {
    key: 'maxVal',
    title: '最大值',
    minWidth: 140,
    ellipsis: { tooltip: true },
    render: row => {
      if (!row.dataDate || row.maxVal === null || row.maxVal === undefined || row.maxVal === '') {
        return <span class="text-slate-400">-</span>;
      }
      return <span class="text-12px text-slate-700 font-mono dark:text-slate-200">{row.maxVal}</span>;
    }
  },
  {
    key: 'minLen',
    title: '最小长度',
    width: 98,
    align: 'right',
    sorter: (a, b) => Number(a.minLen ?? -1) - Number(b.minLen ?? -1),
    render: row => (
      <span class="text-12.5px text-slate-600 font-mono tabular-nums dark:text-slate-300">
        {row.dataDate ? formatNumVal(row.minLen) : '-'}
      </span>
    )
  },
  {
    key: 'maxLen',
    title: '最大长度',
    width: 98,
    align: 'right',
    sorter: (a, b) => Number(a.maxLen ?? -1) - Number(b.maxLen ?? -1),
    render: row => (
      <span class="text-12.5px text-slate-600 font-mono tabular-nums dark:text-slate-300">
        {row.dataDate ? formatNumVal(row.maxLen) : '-'}
      </span>
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 86,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NButton text size="tiny" type="primary" disabled={!row.dataDate} onClick={() => openColDrawer(row)}>
        分布图 →
      </NButton>
    )
  }
]);

function rowProps(row: Api.Metadata.ColumnProfile) {
  return {
    class: row.dataDate ? 'cursor-pointer' : '',
    onDblclick: () => openColDrawer(row)
  };
}

watch(
  () => props.tableDetail?.tableId,
  () => {
    colKeyword.value = '';
    onlyAbnormal.value = false;
    loadProfile();
  },
  { immediate: true }
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 顶部探查控制卡（统一现代紧凑风格） -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px !p-14px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-10px">
          <NRadioGroup v-model:value="profileMode" size="small">
            <NRadioButton value="DEEP">深度探查</NRadioButton>
            <NRadioButton value="BASIC">基础极速</NRadioButton>
          </NRadioGroup>

          <NSelect v-model:value="samplePolicy" size="small" :options="samplePolicyOptions" class="w-195px" />
          <NCheckbox v-model:checked="showPartitionFilter" size="small">分区裁剪</NCheckbox>
        </div>

        <div class="flex items-center gap-8px">
          <NButton
            v-if="hasAuth('metadata:profile:export') && overview?.hasProfile"
            size="small"
            secondary
            @click="handleExportExcel"
          >
            导出报告 (.xlsx)
          </NButton>
          <NButton
            v-if="hasAuth('metadata:profile:execute')"
            size="small"
            type="primary"
            :loading="profiling"
            @click="handleRunProfile"
          >
            立即执行数据探查
          </NButton>
        </div>
      </div>

      <!-- 结构化防注入分区过滤条 -->
      <div
        v-if="showPartitionFilter"
        class="flex flex-wrap items-center gap-8px rd-8px border border-slate-200/80 bg-slate-50/80 px-10px py-8px dark:border-white/10 dark:bg-white/4"
      >
        <span class="text-12px text-slate-500 font-600">结构化安全过滤：</span>
        <NSelect
          v-model:value="filterCol"
          size="small"
          clearable
          filterable
          :options="columnSelectOptions"
          placeholder="选择过滤字段"
          class="w-210px"
        />
        <NSelect v-model:value="filterOp" size="small" :options="operatorOptions" class="w-135px" />
        <NInput v-model:value="filterVal" size="small" placeholder="条件值（参数化绑定）" class="w-170px" />
        <NInput
          v-if="filterOp === 'BETWEEN'"
          v-model:value="filterValEnd"
          size="small"
          placeholder="区间结束值"
          class="w-150px"
        />
      </div>
    </NCard>

    <NSpin :show="loading || profiling">
      <!-- 未探查空态 -->
      <NCard v-if="!loading && (!overview || !overview.hasProfile)" size="small" :bordered="false" class="card-wrapper">
        <NEmpty description="该表尚未执行数据探查，点击「立即执行数据探查」生成完整质量画像" class="py-52px">
          <template #extra>
            <NButton
              v-if="hasAuth('metadata:profile:execute')"
              size="small"
              type="primary"
              :loading="profiling"
              @click="handleRunProfile"
            >
              立即执行首次数据探查
            </NButton>
          </template>
        </NEmpty>
      </NCard>

      <div v-else-if="overview" class="flex-col-stretch gap-12px">
        <!-- 6 张独立单指标 KPI 卡片（全部分开不合并） -->
        <NGrid :cols="6" :x-gap="10" :y-gap="10" responsive="screen" item-responsive>
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center justify-between text-12px text-slate-500 dark:text-slate-400">
                <div class="flex items-center gap-4px">
                  <span>综合质量分</span>
                  <NTooltip trigger="hover" placement="top" :style="{ maxWidth: '300px' }">
                    <template #trigger>
                      <svg
                        class="h-14px w-14px shrink-0 cursor-help text-slate-400 transition-colors hover:text-primary"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                      >
                        <circle cx="12" cy="12" r="9.5" />
                        <path d="M9.5 9.2a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.9v.5" stroke-linecap="round" />
                        <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
                      </svg>
                    </template>
                    <div class="flex flex-col gap-4px text-12px leading-relaxed">
                      <div class="font-600">统计逻辑（满分 100 分）</div>
                      <div>综合质量分 = 完整性得分 × 45% + 规范性得分 × 35% + 唯一性得分 × 20%</div>
                      <div class="text-11px opacity-80">等级：≥ 85 优良 ｜ 60~84.99 一般 ｜ &lt; 60 待治理</div>
                    </div>
                  </NTooltip>
                </div>
                <NTag size="tiny" :bordered="false" :type="qualityLevelMeta.status">{{ qualityLevelMeta.label }}</NTag>
              </div>
              <div class="mt-6px flex items-baseline gap-6px">
                <span class="text-22px font-700 tabular-nums" :class="[qualityLevelMeta.colorClass]">
                  {{ overview.qualityScore }}
                </span>
                <span class="text-11px text-slate-400">/ 100</span>
              </div>
              <NProgress
                class="mt-6px"
                type="line"
                :height="4"
                :percentage="Number(overview.qualityScore || 0)"
                :show-indicator="false"
                :status="qualityLevelMeta.status"
              />
            </NCard>
          </NGridItem>

          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center gap-4px text-12px text-slate-500 dark:text-slate-400">
                <span>完整性得分</span>
                <NTooltip trigger="hover" placement="top" :style="{ maxWidth: '280px' }">
                  <template #trigger>
                    <svg
                      class="h-14px w-14px shrink-0 cursor-help text-slate-400 transition-colors hover:text-primary"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <circle cx="12" cy="12" r="9.5" />
                      <path d="M9.5 9.2a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.9v.5" stroke-linecap="round" />
                      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
                    </svg>
                  </template>
                  <div class="flex flex-col gap-4px text-12px leading-relaxed">
                    <div class="font-600">统计逻辑</div>
                    <div>取全表各已探查列 (100% - 空值率) 的算术平均值。</div>
                    <div class="text-11px opacity-80">衡量表中字段非 NULL 值的整体填充完整程度。</div>
                  </div>
                </NTooltip>
              </div>
              <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                {{ overview.completenessScore }}%
              </div>
              <NProgress
                class="mt-6px"
                type="line"
                :height="4"
                :percentage="Number(overview.completenessScore || 0)"
                :show-indicator="false"
                status="success"
              />
            </NCard>
          </NGridItem>

          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center gap-4px text-12px text-slate-500 dark:text-slate-400">
                <span>规范性得分</span>
                <NTooltip trigger="hover" placement="top" :style="{ maxWidth: '290px' }">
                  <template #trigger>
                    <svg
                      class="h-14px w-14px shrink-0 cursor-help text-slate-400 transition-colors hover:text-primary"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <circle cx="12" cy="12" r="9.5" />
                      <path d="M9.5 9.2a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.9v.5" stroke-linecap="round" />
                      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
                    </svg>
                  </template>
                  <div class="flex flex-col gap-4px text-12px leading-relaxed">
                    <div class="font-600">统计逻辑</div>
                    <div>取全表各已探查列 (100% - 空值率 - 空串率) 的算术平均值（下限 0%）。</div>
                    <div class="text-11px opacity-80">
                      在非 NULL 基础上，进一步扣除文本列空串与纯空格（TRIM 后为空）的占比。
                    </div>
                  </div>
                </NTooltip>
              </div>
              <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                {{ overview.validityScore }}%
              </div>
              <NProgress
                class="mt-6px"
                type="line"
                :height="4"
                :percentage="Number(overview.validityScore || 0)"
                :show-indicator="false"
                status="info"
              />
            </NCard>
          </NGridItem>

          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center gap-4px text-12px text-slate-500 dark:text-slate-400">
                <span>唯一性得分</span>
                <NTooltip trigger="hover" placement="top" :style="{ maxWidth: '300px' }">
                  <template #trigger>
                    <svg
                      class="h-14px w-14px shrink-0 cursor-help text-slate-400 transition-colors hover:text-primary"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                    >
                      <circle cx="12" cy="12" r="9.5" />
                      <path d="M9.5 9.2a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.9v.5" stroke-linecap="round" />
                      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
                    </svg>
                  </template>
                  <div class="flex flex-col gap-4px text-12px leading-relaxed">
                    <div class="font-600">统计逻辑</div>
                    <div>有主键列时：取全部主键列「唯一率（去重数量 ÷ 非空行数）」的平均值（空表计 100%）。</div>
                    <div class="text-11px opacity-80">
                      无主键列时：按 min(100%, 40% + 全表各列平均唯一率 × 0.6) 综合估算。
                    </div>
                  </div>
                </NTooltip>
              </div>
              <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                {{ overview.uniquenessScore }}%
              </div>
              <NProgress
                class="mt-6px"
                type="line"
                :height="4"
                :percentage="Number(overview.uniquenessScore || 0)"
                :show-indicator="false"
              />
            </NCard>
          </NGridItem>

          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="text-12px text-slate-500 dark:text-slate-400">扫描行数</div>
              <div class="mt-6px text-22px text-primary font-700 tabular-nums">
                {{ formatCount(overview.sampleRows) }}
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">共 {{ overview.columnCount }} 个字段</div>
            </NCard>
          </NGridItem>

          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="text-12px text-slate-500 dark:text-slate-400">采样覆盖率</div>
              <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                {{ overview.sampleRate }}%
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">{{ overview.latestDataDate || '-' }}</div>
            </NCard>
          </NGridItem>
        </NGrid>

        <!-- 列级数据探查指标明细表（全标准独立列，无合并、无右侧留白） -->
        <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px !p-14px">
          <div class="flex flex-wrap items-center justify-between gap-10px">
            <div class="flex items-center gap-8px">
              <span class="text-14px text-slate-800 font-600 dark:text-slate-100">列级数据探查指标明细</span>
              <span
                class="inline-flex items-center rd-full bg-slate-100 px-8px py-2px text-11px text-slate-500 tabular-nums dark:bg-white/8 dark:text-slate-400"
              >
                {{ filteredColumnRows.length }} / {{ overview.columns.length }} 列
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-10px">
              <NCheckbox v-model:checked="onlyAbnormal" size="small">仅看高空值/含空串</NCheckbox>
              <NInput
                v-model:value="colKeyword"
                size="small"
                clearable
                placeholder="搜索字段名 / 字段注释..."
                class="w-200px"
              />
            </div>
          </div>

          <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
            <NDataTable
              size="small"
              striped
              :bordered="false"
              :single-line="false"
              :columns="columns"
              :data="filteredColumnRows"
              :row-key="r => r.columnId"
              :row-props="rowProps"
              :scroll-x="1642"
            />
          </div>
        </NCard>
      </div>
    </NSpin>

    <ColumnProfileDrawer v-model:visible="drawerVisible" :column="activeCol" />
  </div>
</template>
