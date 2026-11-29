<script setup lang="tsx">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { NButton, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchCancelProfileExecution,
  fetchGetProfileExecution,
  fetchGetTableProfile,
  fetchTriggerTableProfile
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { formatCount } from '../utils';
import ColumnProfileDrawer from './column-profile-drawer.vue';
import ProfileHistoryDrawer from './profile-history-drawer.vue';
import ProfileScheduleModal from './profile-schedule-modal.vue';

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
const submitting = ref(false);
const overview = ref<Api.Metadata.TableProfileOverview | null>(null);

// 选列探查 + 分区裁剪（默认全表扫描）
const selectedColIds = ref<string[]>([]);
const showPartitionFilter = ref(false);
const filterCol = ref<string | null>(null);
const filterOp = ref<Api.Metadata.FilterOperator>('EQ');
const filterVal = ref('');
const filterValEnd = ref('');

// 异步执行状态与轮询进度
const activeExec = ref<Api.Metadata.ProfileExecution | null>(null);
const elapsedSec = ref(0);
let pollTimer: ReturnType<typeof setInterval> | null = null;
let elapsedTimer: ReturnType<typeof setInterval> | null = null;

// 明细列表快筛
const colKeyword = ref('');
const onlyAbnormal = ref(false);

// 子抽屉与弹窗
const drawerVisible = ref(false);
const activeCol = ref<Api.Metadata.ColumnProfile | null>(null);
const historyVisible = ref(false);
const scheduleVisible = ref(false);

const operatorOptions = [
  { label: '等于 (=)', value: 'EQ' },
  { label: '大于等于 (>=)', value: 'GTE' },
  { label: '小于等于 (<=)', value: 'LTE' },
  { label: '区间 (BETWEEN)', value: 'BETWEEN' },
  { label: '包含 (LIKE)', value: 'LIKE' },
  { label: '多值 (IN)', value: 'IN' }
];

const columnIdOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: c.displayComment ? `${c.displayComment} (${c.columnName})` : c.columnName,
    value: String(c.columnId)
  }))
);

const columnNameOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: c.displayComment ? `${c.displayComment} (${c.columnName})` : `${c.columnName} (${c.dataType})`,
    value: c.columnName
  }))
);

const tableColMap = computed(() => {
  const map = new Map<string, Api.Metadata.MetaColumn>();
  for (const col of props.tableDetail.columns || []) {
    map.set(col.columnName, col);
  }
  return map;
});

function isColumnNotNull(col: Api.Metadata.ColumnProfile) {
  return (col.isNullable ?? tableColMap.value.get(col.columnName)?.isNullable) === '0';
}

const hasActivePartitionFilter = computed(() => Boolean(filterCol.value && filterVal.value.trim()));

const activePartitionPreview = computed(() => {
  if (!hasActivePartitionFilter.value || !filterCol.value) return '';
  if (filterOp.value === 'BETWEEN') {
    return `${filterCol.value} ∈ [${filterVal.value.trim()} ~ ${filterValEnd.value.trim()}]`;
  }
  const opLabelMap: Record<Api.Metadata.FilterOperator, string> = {
    EQ: '=',
    NE: '!=',
    GT: '>',
    GTE: '>=',
    LT: '<',
    LTE: '<=',
    BETWEEN: '∈',
    IN: 'IN',
    LIKE: '包含',
    IS_NULL: 'IS NULL',
    IS_NOT_NULL: 'IS NOT NULL'
  };
  return `${filterCol.value} ${opLabelMap[filterOp.value] || filterOp.value} ${filterVal.value.trim()}`;
});

const isRunningExec = computed(
  () => activeExec.value?.status === 'QUEUED' || activeExec.value?.status === 'RUNNING'
);

const execProgressPct = computed(() => {
  if (!activeExec.value) return 0;
  if (activeExec.value.status === 'SUCCESS') return 100;
  const total = activeExec.value.totalColumns || 0;
  const done = activeExec.value.completedColumns || 0;
  if (total <= 0) return activeExec.value.status === 'RUNNING' ? 15 : 5;
  return Math.min(96, Math.max(8, Math.round((done * 100) / total)));
});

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

const objectiveSummary = computed(() => {
  const cols = overview.value?.columns || [];
  const profiled = cols.filter(c => Boolean(c.dataDate));
  const emptyTable = Boolean(overview.value?.emptyTable);
  const pkCols = cols.filter(c => c.isPk === '1');
  const profiledPkCols = profiled.filter(c => c.isPk === '1');

  let fillSum = 0;
  let nonNullSum = 0;
  let highNullCols = 0;
  let emptyCols = 0;
  let blankCols = 0;
  let totalBlankCells = 0;

  for (const col of profiled) {
    const nullRate = Number(col.nullRate ?? 0);
    const blankRate = Number(col.blankRate ?? 0);
    const blankCnt = Number(col.blankCount ?? 0);
    nonNullSum += Math.max(0, 100 - nullRate);
    fillSum += Math.max(0, 100 - nullRate - blankRate);
    if (nullRate >= 50) highNullCols += 1;
    if (nullRate >= 99.99) emptyCols += 1;
    if (blankCnt > 0) {
      blankCols += 1;
      totalBlankCells += blankCnt;
    }
  }

  const count = profiled.length;
  const avgFillRate = !emptyTable && count > 0 ? Number((fillSum / count).toFixed(2)) : 0;
  const avgNonNullRate = !emptyTable && count > 0 ? Number((nonNullSum / count).toFixed(2)) : 0;
  const pkUniquenessRate =
    !emptyTable && profiledPkCols.length > 0
      ? Number(
          (
            profiledPkCols.reduce((sum, c) => sum + Number(c.distinctRate ?? 0), 0) / profiledPkCols.length
          ).toFixed(2)
        )
      : null;

  return {
    emptyTable,
    hasPrimaryKey: pkCols.length > 0,
    pkColumnCount: pkCols.length,
    pkUniquenessRate,
    avgFillRate,
    avgNonNullRate,
    highNullCols,
    emptyCols,
    blankCols,
    totalBlankCells
  };
});

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (elapsedTimer) {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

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

function clearPartitionFilter() {
  filterCol.value = null;
  filterOp.value = 'EQ';
  filterVal.value = '';
  filterValEnd.value = '';
}

async function handleRunProfile() {
  if (!props.tableDetail?.tableId) return;
  submitting.value = true;
  stopPolling();
  try {
    const partitionFilter: Api.Metadata.PartitionFilterParams | null =
      hasActivePartitionFilter.value && filterCol.value
        ? {
            columnName: filterCol.value,
            operator: filterOp.value,
            value: filterVal.value.trim(),
            valueEnd: filterOp.value === 'BETWEEN' ? filterValEnd.value.trim() : null
          }
        : null;

    const { data, error } = await fetchTriggerTableProfile({
      tableId: props.tableDetail.tableId,
      profileMode: 'FULL',
      samplePolicy: 'FULL',
      async: true,
      includeColumnIds: selectedColIds.value.length > 0 ? selectedColIds.value : null,
      partitionFilter
    });
    if (!error && data) {
      activeExec.value = data;
      elapsedSec.value = 0;
      if (data.status === 'QUEUED' || data.status === 'RUNNING') {
        startPolling(data.execId);
      } else {
        await handleExecFinished(data);
      }
    }
  } finally {
    submitting.value = false;
  }
}

function startPolling(execId: CommonType.IdType) {
  stopPolling();
  elapsedTimer = setInterval(() => {
    elapsedSec.value += 1;
  }, 1000);

  pollTimer = setInterval(async () => {
    const { data, error } = await fetchGetProfileExecution(execId);
    if (error || !data) {
      stopPolling();
      return;
    }
    activeExec.value = data;
    if (data.status !== 'QUEUED' && data.status !== 'RUNNING') {
      stopPolling();
      await handleExecFinished(data);
    }
  }, 1200);
}

async function handleExecFinished(exec: Api.Metadata.ProfileExecution) {
  if (exec.status === 'SUCCESS') {
    const suffix =
      exec.scannedRows > 0 && exec.qualityScore !== undefined && exec.qualityScore !== null
        ? `，平均填充率 ${exec.qualityScore}%`
        : '（空表）';
    window.$message?.success(
      `数据探查完成：扫描 ${formatCount(exec.scannedRows)} 行（${exec.totalColumns} 列）${suffix}`
    );
    await loadProfile();
    emit('updated');
  } else if (exec.status === 'CANCELLED') {
    window.$message?.warning('探查任务已中止');
  } else {
    window.$message?.error(exec.errorMessage || '数据探查执行失败');
  }
}

async function handleCancelExec() {
  if (!activeExec.value?.execId) return;
  await fetchCancelProfileExecution(activeExec.value.execId);
  stopPolling();
  const { data } = await fetchGetProfileExecution(activeExec.value.execId);
  if (data) activeExec.value = data;
  window.$message?.warning('已发送探查中止指令');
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
  activeCol.value = {
    ...col,
    isNullable: col.isNullable ?? tableColMap.value.get(col.columnName)?.isNullable
  };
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
    width: 196,
    fixed: 'left',
    ellipsis: { tooltip: true },
    render: row => (
      <div class="min-w-0 flex items-center gap-4px">
        <span class="truncate text-13px font-600 font-mono">{row.columnName}</span>
        {row.isPk === '1' && (
          <span class="inline-flex shrink-0" title="主键约束 (PRIMARY KEY)">
            <NTag size="tiny" bordered={false} type="warning">
              PK
            </NTag>
          </span>
        )}
        {isColumnNotNull(row) && (
          <span class="inline-flex shrink-0" title="非空约束 (NOT NULL)">
            <NTag size="tiny" bordered={false} type="info">
              NN
            </NTag>
          </span>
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
      return <span class={['text-12.5px', text === '-' ? 'text-slate-400' : '']}>{text}</span>;
    }
  },
  {
    key: 'rawDataType',
    title: '字段类型',
    width: 128,
    ellipsis: { tooltip: true },
    render: row => <span class="text-12px font-mono opacity-80">{row.rawDataType || row.dataType}</span>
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
            Number(row.blankCount ?? 0) > 0
              ? 'text-amber-600 font-600 dark:text-amber-400'
              : 'text-slate-600 dark:text-slate-300'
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
            Number(row.blankRate ?? 0) > 0
              ? 'text-amber-600 font-600 dark:text-amber-400'
              : 'text-slate-600 dark:text-slate-300'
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
      return <span class="text-12px font-mono">{row.minVal}</span>;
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
      return <span class="text-12px font-mono">{row.maxVal}</span>;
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
    stopPolling();
    activeExec.value = null;
    selectedColIds.value = [];
    clearPartitionFilter();
    showPartitionFilter.value = false;
    colKeyword.value = '';
    onlyAbnormal.value = false;
    loadProfile();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  stopPolling();
});
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 极简全表探查操作栏（默认全表精确扫描，按需展开分区裁剪与实时进度条） -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px !p-14px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <!-- 当前探查范围实时状态胶囊 -->
          <span
            class="inline-flex items-center gap-6px rd-full px-10px py-4px text-12px font-600"
            :class="[
              hasActivePartitionFilter
                ? 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
                : 'bg-primary/10 text-primary'
            ]"
          >
            <span class="h-6px w-6px rd-full" :class="[hasActivePartitionFilter ? 'bg-sky-500' : 'bg-primary']" />
            <span>{{ hasActivePartitionFilter ? '分区裁剪扫描' : '全表精确扫描' }}</span>
          </span>

          <span
            v-if="hasActivePartitionFilter"
            class="max-w-220px truncate rd-6px bg-slate-100 px-8px py-3px text-11px text-slate-600 font-mono dark:bg-white/8 dark:text-slate-300"
            :title="activePartitionPreview"
          >
            {{ activePartitionPreview }}
          </span>

          <NSelect
            v-model:value="selectedColIds"
            size="small"
            multiple
            filterable
            clearable
            max-tag-count="responsive"
            :options="columnIdOptions"
            placeholder="指定探查列（默认全列）"
            class="w-220px"
          />

          <NButton
            size="small"
            :type="showPartitionFilter || hasActivePartitionFilter ? 'info' : 'default'"
            :secondary="showPartitionFilter || hasActivePartitionFilter"
            @click="showPartitionFilter = !showPartitionFilter"
          >
            <span class="flex items-center gap-4px">
              <span>分区裁剪</span>
              <span v-if="hasActivePartitionFilter" class="h-6px w-6px rd-full bg-sky-500" />
            </span>
          </NButton>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NButton size="small" quaternary @click="historyVisible = true">执行历史</NButton>
          <NButton v-if="hasAuth('metadata:profile:execute')" size="small" quaternary @click="scheduleVisible = true">
            定时探查
          </NButton>
          <NButton
            v-if="hasAuth('metadata:profile:export') && overview?.hasProfile"
            size="small"
            secondary
            @click="handleExportExcel"
          >
            导出 (.xlsx)
          </NButton>
          <NButton
            v-if="hasAuth('metadata:profile:execute')"
            size="small"
            type="primary"
            :loading="submitting || isRunningExec"
            @click="handleRunProfile"
          >
            开始探查
          </NButton>
        </div>
      </div>

      <!-- 可展开结构化防注入分区裁剪条 -->
      <div
        v-if="showPartitionFilter"
        class="flex flex-wrap items-center gap-8px rd-8px border border-slate-200/80 bg-slate-50/80 px-10px py-8px dark:border-white/10 dark:bg-white/4"
      >
        <span class="text-12px text-slate-500 font-600">范围过滤：</span>
        <NSelect
          v-model:value="filterCol"
          size="small"
          clearable
          filterable
          :options="columnNameOptions"
          placeholder="选择分区/时间字段"
          class="w-210px"
        />
        <NSelect v-model:value="filterOp" size="small" :options="operatorOptions" class="shrink-0 !w-130px" />
        <NInput v-model:value="filterVal" size="small" clearable placeholder="条件值" class="shrink-0 !w-170px" />
        <NInput
          v-if="filterOp === 'BETWEEN'"
          v-model:value="filterValEnd"
          size="small"
          clearable
          placeholder="结束值"
          class="shrink-0 !w-150px"
        />
        <NButton v-if="hasActivePartitionFilter" size="tiny" quaternary @click="clearPartitionFilter">清空条件</NButton>
      </div>

      <!-- 异步探查实时进度与中止条 -->
      <div
        v-if="activeExec && (isRunningExec || activeExec.status === 'FAILED' || activeExec.status === 'CANCELLED')"
        class="flex flex-wrap items-center justify-between gap-12px rd-8px border border-slate-200/80 bg-slate-50/80 px-12px py-8px dark:border-white/10 dark:bg-white/4"
      >
        <div class="min-w-260px flex flex-1 flex-col gap-4px">
          <div class="flex items-center justify-between text-12px">
            <span class="font-600">
              <template v-if="isRunningExec">
                {{ activeExec.stageMessage || '正在执行全表数据探查...' }}
                <span class="ml-6px text-11px text-slate-400 font-400 tabular-nums">已耗时 {{ elapsedSec }}s</span>
              </template>
              <template v-else-if="activeExec.status === 'CANCELLED'">
                <span class="text-amber-600 dark:text-amber-400">探查任务已人工中止</span>
              </template>
              <template v-else>
                <span class="text-rose-500">探查执行失败：{{ activeExec.errorMessage || '未知异常' }}</span>
              </template>
            </span>
            <span v-if="isRunningExec" class="text-11px text-slate-400 tabular-nums">
              {{ activeExec.completedColumns ?? 0 }} / {{ activeExec.totalColumns }} 列
            </span>
          </div>
          <NProgress
            v-if="isRunningExec"
            type="line"
            :height="6"
            :percentage="execProgressPct"
            :processing="true"
            :show-indicator="false"
          />
        </div>

        <NButton
          v-if="isRunningExec && hasAuth('metadata:profile:execute')"
          size="tiny"
          type="error"
          secondary
          @click="handleCancelExec"
        >
          中止任务
        </NButton>
        <NButton v-else size="tiny" quaternary @click="activeExec = null">关闭提示</NButton>
      </div>
    </NCard>

    <NSpin :show="loading">
      <!-- 未探查空态 -->
      <NCard v-if="!loading && (!overview || !overview.hasProfile)" size="small" :bordered="false" class="card-wrapper">
        <NEmpty description="该表尚未执行数据探查，点击「开始探查」执行全表精确统计" class="py-52px">
          <template #extra>
            <NButton
              v-if="hasAuth('metadata:profile:execute')"
              size="small"
              type="primary"
              :loading="submitting || isRunningExec"
              @click="handleRunProfile"
            >
              立即执行全表探查
            </NButton>
          </template>
        </NEmpty>
      </NCard>

      <div v-else-if="overview" class="flex-col-stretch gap-12px">
        <!-- 6 张客观物理摸底指标卡片（无主观加权分、无无主键经验估算） -->
        <NGrid :cols="6" :x-gap="10" :y-gap="10" responsive="screen" item-responsive>
          <!-- 1. 扫描行数 -->
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center justify-between text-12px text-slate-500 dark:text-slate-400">
                <span>扫描行数</span>
                <NTag v-if="objectiveSummary.emptyTable" size="tiny" :bordered="false">空表</NTag>
              </div>
              <div class="mt-6px text-22px text-primary font-700 tabular-nums">
                {{ formatCount(overview.sampleRows) }}
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">共 {{ overview.columnCount }} 个字段</div>
            </NCard>
          </NGridItem>

          <!-- 2. 平均填充率（客观有效非空比例） -->
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center gap-4px text-12px text-slate-500 dark:text-slate-400">
                <span>平均填充率</span>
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
                    <div class="font-600">统计口径</div>
                    <div>全表各已探查列 (100% - 空值率 - 空串率) 的算术均值。</div>
                    <div class="text-11px opacity-80">客观反映表中非 NULL 且非空串有效内容的整体填充比例。</div>
                  </div>
                </NTooltip>
              </div>
              <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                {{ objectiveSummary.emptyTable ? '-' : `${objectiveSummary.avgFillRate}%` }}
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">
                {{
                  objectiveSummary.emptyTable ? '空表无填充统计' : `非 NULL 均值 ${objectiveSummary.avgNonNullRate}%`
                }}
              </div>
            </NCard>
          </NGridItem>

          <!-- 3. 高空值 / 全空列 -->
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center gap-4px text-12px text-slate-500 dark:text-slate-400">
                <span>高空值列</span>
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
                    <div class="font-600">统计口径</div>
                    <div>统计空值率 ≥ 50% 的字段个数，便于快速识别疑似废弃或缺失采集字段。</div>
                  </div>
                </NTooltip>
              </div>
              <div
                class="mt-6px text-22px font-700 tabular-nums"
                :class="
                  objectiveSummary.highNullCols > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                "
              >
                {{ objectiveSummary.highNullCols }}
                <span class="text-12px text-slate-400 font-normal">列</span>
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">
                其中全空列 {{ objectiveSummary.emptyCols }} 列
              </div>
            </NCard>
          </NGridItem>

          <!-- 4. 含空串列 -->
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center gap-4px text-12px text-slate-500 dark:text-slate-400">
                <span>含空串列</span>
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
                    <div class="font-600">统计口径</div>
                    <div>统计存在空字符串 "" 或纯空格（TRIM 后为空）的文本列数量。</div>
                  </div>
                </NTooltip>
              </div>
              <div
                class="mt-6px text-22px font-700 tabular-nums"
                :class="
                  objectiveSummary.blankCols > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                "
              >
                {{ objectiveSummary.blankCols }}
                <span class="text-12px text-slate-400 font-normal">列</span>
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">
                累计 {{ formatCount(objectiveSummary.totalBlankCells) }} 个空串值
              </div>
            </NCard>
          </NGridItem>

          <!-- 5. 主键唯一性 -->
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="flex items-center justify-between text-12px text-slate-500 dark:text-slate-400">
                <div class="flex items-center gap-4px">
                  <span>主键唯一性</span>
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
                      <div class="font-600">统计口径</div>
                      <div>有物理主键时统计主键列唯一率均值；无主键表直接标示「无主键」，不做估算。</div>
                    </div>
                  </NTooltip>
                </div>
                <NTag
                  v-if="objectiveSummary.pkUniquenessRate !== null && objectiveSummary.pkUniquenessRate < 100"
                  size="tiny"
                  :bordered="false"
                  type="error"
                >
                  存在重复
                </NTag>
              </div>
              <div class="mt-6px">
                <template v-if="!objectiveSummary.hasPrimaryKey">
                  <span class="text-18px text-slate-400 font-600">无主键</span>
                </template>
                <template v-else-if="objectiveSummary.emptyTable || objectiveSummary.pkUniquenessRate === null">
                  <span class="text-22px text-slate-400 font-700">-</span>
                </template>
                <template v-else>
                  <span
                    class="text-22px font-700 tabular-nums"
                    :class="
                      objectiveSummary.pkUniquenessRate < 100
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    "
                  >
                    {{ objectiveSummary.pkUniquenessRate }}%
                  </span>
                </template>
              </div>
              <div class="mt-4px text-11px text-slate-400 tabular-nums">
                {{ objectiveSummary.hasPrimaryKey ? `${objectiveSummary.pkColumnCount} 个主键列` : '未检测到物理主键' }}
              </div>
            </NCard>
          </NGridItem>

          <!-- 6. 探查范围 -->
          <NGridItem span="3 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
              <div class="text-12px text-slate-500 dark:text-slate-400">探查范围</div>
              <div class="mt-8px flex items-center gap-6px">
                <NTooltip v-if="overview.partitionFiltered && overview.scopeSummary" trigger="hover" placement="top">
                  <template #trigger>
                    <NTag size="small" :bordered="false" type="info" class="cursor-help">分区裁剪</NTag>
                  </template>
                  <span class="text-12px font-mono">{{ overview.scopeSummary }}</span>
                </NTooltip>
                <NTag v-else size="small" :bordered="false" type="primary">全表扫描</NTag>
              </div>
              <div class="mt-6px truncate text-11px text-slate-400 tabular-nums">
                {{ overview.latestDataDate || '-' }}
              </div>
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
                class="shrink-0 !w-220px"
              >
                <template #prefix>
                  <span class="i-carbon-search text-13px text-slate-400" />
                </template>
              </NInput>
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
              :scroll-x="1666"
            />
          </div>
        </NCard>
      </div>
    </NSpin>

    <ColumnProfileDrawer v-model:visible="drawerVisible" :column="activeCol" />
    <ProfileHistoryDrawer
      v-model:visible="historyVisible"
      :table-id="tableDetail.tableId"
      :table-name="tableDetail.tableName"
      @cancelled="loadProfile"
    />
    <ProfileScheduleModal v-model:visible="scheduleVisible" :table-detail="tableDetail" />
  </div>
</template>
