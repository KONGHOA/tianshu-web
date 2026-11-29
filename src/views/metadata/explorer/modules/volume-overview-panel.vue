<script setup lang="tsx">
import { computed, nextTick, ref, watch } from 'vue';
import { NButton } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchGetDatasourceVolume } from '@/service/api/metadata';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatBytes, formatBytesDelta, formatCount, formatDelta } from '../utils';

defineOptions({ name: 'VolumeOverviewPanel' });

interface Props {
  dsId: CommonType.IdType;
  dbId?: CommonType.IdType | null;
  dbName?: string;
  refreshTrigger?: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'drillTable', tableId: CommonType.IdType): void;
  (e: 'triggerSync'): void;
}>();

const themeStore = useThemeStore();

const loading = ref(false);
const days = ref<number>(30);
const metricMode = ref<'rows' | 'storage'>('rows');
const rankTab = ref<'top' | 'anomaly'>('top');
const trend = ref<Api.Metadata.DatasourceVolumeTrend | null>(null);

const dayOptions = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 }
];

const dailySeries = computed(() => trend.value?.dailySeries || []);
const hasDailySeries = computed(() => dailySeries.value.length > 0);
const topDeltaTables = computed(() => trend.value?.topDeltaTables || []);
const anomalyTables = computed(() => trend.value?.anomalyTables || []);
const activeRankRows = computed(() => (rankTab.value === 'top' ? topDeltaTables.value : anomalyTables.value));

interface TooltipItem {
  axisValue?: string;
  marker?: string;
  seriesName?: string;
  value?: number | { value?: number };
}

function buildChartOption(): ECOption {
  const isDark = themeStore.darkMode;
  const seriesData = dailySeries.value;
  const dates = seriesData.map(p => p.dataDate);
  const isRows = metricMode.value === 'rows';
  const totals = seriesData.map(p => (isRows ? p.totalRows : Number((p.totalStorageBytes / 1024 / 1024).toFixed(2))));
  const deltas = seriesData.map(p => (isRows ? p.totalRowDelta : Number((p.totalStorageDelta / 1024 / 1024).toFixed(2))));
  const unitLabel = isRows ? '行' : 'MB';

  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitLineColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  const totalColor = isDark ? '#60a5fa' : '#0E42D2';
  const deltaColor = '#f97316';

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line' },
      formatter: (params: unknown) => {
        const items = (Array.isArray(params) ? params : [params]) as TooltipItem[];
        const lines = items.map(item => {
          const rawVal = typeof item.value === 'object' && item.value !== null ? item.value.value : item.value;
          const num = Number(rawVal ?? 0);
          const prefix = item.seriesName?.includes('净增') && num > 0 ? '+' : '';
          return `${item.marker ?? ''}${item.seriesName ?? ''}：<b>${prefix}${num.toLocaleString('zh-CN')}</b> ${unitLabel}`;
        });
        return [items[0]?.axisValue ?? '', ...lines].join('<br/>');
      }
    },
    legend: {
      top: 0,
      textStyle: { color: textColor }
    },
    grid: { left: 56, right: 24, top: 38, bottom: 28 },
    xAxis: {
      type: 'category',
      boundaryGap: dates.length <= 1,
      data: dates,
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      name: isRows ? '行数' : '容量(MB)',
      nameTextStyle: { color: textColor },
      axisLabel: {
        color: textColor,
        fontSize: 11,
        formatter: (v: number) =>
          isRows && Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(v % 10000 === 0 ? 0 : 1)}万` : String(v)
      },
      splitLine: { lineStyle: { color: splitLineColor } }
    },
    series: [
      {
        name: isRows ? '整库总行数' : '整库总存储(MB)',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        data: totals,
        lineStyle: { width: 2.5, color: totalColor },
        itemStyle: { color: totalColor },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: isDark ? 'rgba(96, 165, 250, 0.22)' : 'rgba(14, 66, 210, 0.16)' },
              { offset: 1, color: isDark ? 'rgba(96, 165, 250, 0.01)' : 'rgba(14, 66, 210, 0.01)' }
            ]
          }
        }
      },
      {
        name: isRows ? '日净增行数' : '日净增存储(MB)',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: deltaColor, type: 'dashed' },
        itemStyle: { color: deltaColor },
        data: deltas.map(v => ({
          value: v,
          itemStyle: { color: v < 0 ? '#f43f5e' : deltaColor }
        }))
      }
    ]
  };
}

const { domRef: chartRef, updateOptions } = useEcharts(buildChartOption);

async function refreshVolumeChart() {
  if (!hasDailySeries.value) return;
  await nextTick();
  await updateOptions(() => buildChartOption());
}

async function loadVolume() {
  if (!props.dsId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetDatasourceVolume(props.dsId, {
      dbId: props.dbId || undefined,
      days: days.value
    });
    if (!error && data) {
      trend.value = data;
      await refreshVolumeChart();
    }
  } finally {
    loading.value = false;
  }
}

const rankColumns = computed<DataTableColumns<Api.Metadata.TableVolumeRankItem>>(() => [
  {
    key: '__rank__',
    title: '#',
    width: 52,
    align: 'center',
    render: (_row, idx) => <span class="text-12px text-slate-400 tabular-nums">{idx + 1}</span>
  },
  {
    key: 'tableName',
    title: '表名',
    minWidth: 190,
    render: row => (
      <div class="min-w-0 truncate" title={row.fqn || row.tableName}>
        <NButton text type="primary" size="tiny" onClick={() => emit('drillTable', row.tableId)}>
          <span class="text-12.5px font-600 font-mono">{row.tableName}</span>
        </NButton>
      </div>
    )
  },
  {
    key: 'displayName',
    title: '表注释',
    minWidth: 160,
    ellipsis: { tooltip: true },
    render: row =>
      row.displayName ? (
        <span class="text-12.5px">{row.displayName}</span>
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  },
  {
    key: 'rowCount',
    title: '当前行数',
    width: 112,
    align: 'right',
    render: row => <span class="text-12.5px font-500 font-mono tabular-nums">{formatCount(row.rowCount)}</span>
  },
  {
    key: 'rowDelta',
    title: '日净增',
    width: 112,
    align: 'right',
    render: row => (
      <span
        class={[
          'text-12.5px font-mono tabular-nums font-600',
          row.rowDelta > 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : row.rowDelta < 0
              ? 'text-rose-500'
              : 'text-slate-400'
        ]}
      >
        {formatDelta(row.rowDelta)}
      </span>
    )
  },
  {
    key: 'rowDeltaRate',
    title: '日环比',
    width: 96,
    align: 'right',
    render: row => <span class="text-12px font-mono tabular-nums">{row.rowDeltaRate ?? 0}%</span>
  },
  {
    key: 'storageBytes',
    title: '存储容量',
    width: 108,
    align: 'right',
    render: row => <span class="text-12px font-mono tabular-nums">{formatBytes(row.storageBytes)}</span>
  },
  {
    key: 'storageDelta',
    title: '容量日变',
    width: 108,
    align: 'right',
    render: row => <span class="text-12px text-slate-500 font-mono tabular-nums">{formatBytesDelta(row.storageDelta)}</span>
  },
  {
    key: 'anomalyFlag',
    title: '波动状态',
    width: 104,
    align: 'center',
    render: row => <DictTag size="small" value={row.anomalyFlag} dictCode="meta_volume_anomaly" />
  }
]);

watch(
  () => [props.dsId, props.dbId, props.refreshTrigger, days.value],
  () => {
    loadVolume();
  },
  { immediate: true }
);

watch(
  () => [metricMode.value, themeStore.darkMode],
  () => {
    refreshVolumeChart();
  }
);
</script>

<template>
  <NSpin :show="loading">
    <div class="flex-col-stretch gap-12px">
      <!-- 第 1 层：顶部 5 项 KPI 态势卡（三行等高垂直排布，彻底杜绝同行挤压与栅格断档） -->
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-2 lg:grid-cols-5">
        <!-- 1. 在用活跃表 -->
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="text-12px text-slate-500 dark:text-slate-400">在用活跃表</div>
          <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ trend?.activeTableCount ?? 0 }}
            <span class="text-12px text-slate-400 font-normal">张</span>
          </div>
          <div class="mt-4px text-11px text-slate-400 tabular-nums">
            {{ trend?.latestDate ? `最近统计 ${trend.latestDate}` : '尚未采集日快照' }}
          </div>
        </NCard>

        <!-- 2. 整库总行数 -->
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="text-12px text-slate-500 dark:text-slate-400">整库总行数</div>
          <div class="mt-6px text-22px text-primary font-700 tabular-nums">
            {{ formatCount(trend?.totalRows) }}
          </div>
          <div class="mt-4px text-11px tabular-nums">
            <span class="text-slate-400">最近日净增</span>
            <span
              class="font-600"
              :class="
                (trend?.totalRowDelta ?? 0) > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : (trend?.totalRowDelta ?? 0) < 0
                    ? 'text-rose-500'
                    : 'text-slate-400'
              "
            >
              {{ formatDelta(trend?.totalRowDelta) }}
            </span>
          </div>
        </NCard>

        <!-- 3. 整库存储容量 -->
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="text-12px text-slate-500 dark:text-slate-400">整库存储容量</div>
          <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ formatBytes(trend?.totalStorageBytes) }}
          </div>
          <div class="mt-4px text-11px text-slate-400 tabular-nums">
            容量日变 {{ formatBytesDelta(trend?.totalStorageDelta) }}
          </div>
        </NCard>

        <!-- 4. 今日活表率 -->
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="text-12px text-slate-500 dark:text-slate-400">今日活表率</div>
          <div class="mt-6px text-22px text-emerald-600 font-700 tabular-nums dark:text-emerald-400">
            {{ trend?.activeRate ?? 0 }}%
          </div>
          <div class="mt-4px text-11px text-slate-400 tabular-nums">
            当日发生更新 {{ trend?.updatedTableCount ?? 0 }} 张
          </div>
        </NCard>

        <!-- 5. 波动异常预警表 -->
        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper h-full"
          :class="(trend?.anomalyTableCount ?? 0) > 0 ? 'cursor-pointer' : ''"
          content-class="!p-12px"
          @click="(trend?.anomalyTableCount ?? 0) > 0 && (rankTab = 'anomaly')"
        >
          <div class="flex items-center justify-between gap-4px text-12px text-slate-500 dark:text-slate-400">
            <span>波动异常预警表</span>
            <NTag size="tiny" :bordered="false" :type="(trend?.anomalyTableCount ?? 0) > 0 ? 'error' : 'success'">
              {{ (trend?.anomalyTableCount ?? 0) > 0 ? '需关注' : '全部平稳' }}
            </NTag>
          </div>
          <div
            class="mt-6px text-22px font-700 tabular-nums"
            :class="(trend?.anomalyTableCount ?? 0) > 0 ? 'text-rose-500' : 'text-slate-800 dark:text-slate-100'"
          >
            {{ trend?.anomalyTableCount ?? 0 }}
            <span class="text-12px text-slate-400 font-normal">张</span>
          </div>
          <div class="mt-4px text-11px text-slate-400">归零 / 骤降 / 突增 / 停更</div>
        </NCard>
      </div>

      <!-- 第 2 层：整库每日数据量变化 ECharts 6 趋势图（v-show 保活容器防空白） -->
      <NCard size="small" :bordered="false" class="card-wrapper" content-class="!p-14px">
        <template #header>
          <div class="flex flex-wrap items-center justify-between gap-8px">
            <div class="flex items-center gap-8px text-14px font-600">
              <span>整库每日数据量变化态势</span>
              <NTag v-if="dbName" size="small" :bordered="false" type="info">库：{{ dbName }}</NTag>
            </div>
            <div class="flex flex-wrap items-center gap-8px">
              <NRadioGroup v-model:value="metricMode" size="small">
                <NRadioButton value="rows">行数</NRadioButton>
                <NRadioButton value="storage">存储容量</NRadioButton>
              </NRadioGroup>
              <NRadioGroup v-model:value="days" size="small">
                <NRadioButton v-for="opt in dayOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </NRadioButton>
              </NRadioGroup>
            </div>
          </div>
        </template>

        <NEmpty
          v-if="!loading && !hasDailySeries"
          description="尚无每日数据量快照，请先执行一次元数据同步"
          class="py-40px"
        >
          <template #extra>
            <NButton size="small" type="primary" @click="emit('triggerSync')">立即同步采集</NButton>
          </template>
        </NEmpty>
        <div v-show="hasDailySeries" ref="chartRef" class="h-280px w-full" />
      </NCard>

      <!-- 第 3 层：全宽双页签榜单（活跃增长 TOP10 ｜ 波动异常预警表，彻底告别双列挤压） -->
      <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px !p-14px">
        <div class="flex flex-wrap items-center justify-between gap-10px">
          <div class="flex flex-wrap items-center gap-8px">
            <NRadioGroup v-model:value="rankTab" size="small">
              <NRadioButton value="top">活跃增长 / 规模 TOP10 ({{ topDeltaTables.length }})</NRadioButton>
              <NRadioButton value="anomaly">波动异常预警表 ({{ anomalyTables.length }})</NRadioButton>
            </NRadioGroup>
            <NTag
              v-if="rankTab === 'top' && anomalyTables.length > 0"
              size="small"
              :bordered="false"
              type="error"
              class="cursor-pointer"
              @click="rankTab = 'anomaly'"
            >
              有 {{ anomalyTables.length }} 张异常表待关注
            </NTag>
          </div>
          <span class="text-12px text-slate-400">点击表名可直接进入表详情查看字段结构与数据画像</span>
        </div>

        <NEmpty
          v-if="!loading && activeRankRows.length === 0"
          :description="
            rankTab === 'top' ? '暂无活跃表数据量榜单，请先执行元数据同步' : '全部活跃表数据量变化平稳，无异常告警'
          "
          class="py-36px"
        />
        <div v-else class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
          <NDataTable
            size="small"
            striped
            :bordered="false"
            :single-line="false"
            :columns="rankColumns"
            :data="activeRankRows"
            :row-key="r => r.tableId"
            :scroll-x="1040"
            :max-height="360"
          />
        </div>
      </NCard>
    </div>
  </NSpin>
</template>
