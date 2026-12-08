<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { h } from 'vue';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';
import { fetchGetDqcMetricPage } from '@/service/api/governance';

defineOptions({ name: 'QualityOverviewTab' });

const props = defineProps<{
  overview: Api.GovernanceQuality.Overview | null;
  days: number;
}>();

const emit = defineEmits<{
  (e: 'update:days', val: number): void;
  (e: 'inspectTable', tableId: CommonType.IdType): void;
}>();

const themeStore = useThemeStore();

const metricLoading = ref(false);
const metricTrack = ref<string | null>(null);
const metricTableType = ref<string | null>(null);
const metricRows = ref<Api.GovernanceQuality.MetricHistory[]>([]);
const metricPage = ref(1);
const metricTotal = ref(0);

const trackOptions = [
  { label: '全部轨道', value: '' },
  { label: '实时过程检核', value: 'REALTIME_PROCESS' },
  { label: '离线周期检核', value: 'OFFLINE_STORAGE' }
];

const gaTableTypeOptions = [
  { label: '表2 记录完整性', value: 'RECORD_COMPLETENESS' },
  { label: '表3 属性完整性', value: 'ATTR_COMPLETENESS' },
  { label: '表4 格式有效性', value: 'FORMAT_VALIDITY' },
  { label: '表5 值域有效性', value: 'RANGE_VALIDITY' },
  { label: '表6 逻辑合理性', value: 'LOGIC_VALIDITY' },
  { label: '表7 接入及时性', value: 'INGEST_TIMELINESS' },
  { label: '表8 更新及时性', value: 'UPDATE_TIMELINESS' },
  { label: '表9 主键唯一性', value: 'PK_UNIQUENESS' },
  { label: '表10 数据唯一性', value: 'DATA_UNIQUENESS' },
  { label: '关系完整性', value: 'RELATION_COMPLETENESS' },
  { label: '业务合理性', value: 'BIZ_LOGIC' }
];

const gaTableLabelMap: Record<string, string> = Object.fromEntries(gaTableTypeOptions.map(o => [o.value, o.label]));

const dimensionBars = computed(() => {
  const list = props.overview?.dimensionScores || [];
  return list.map(d => ({
    ...d,
    pct: d.score === null || d.score === undefined ? 0 : Math.max(0, Math.min(100, Number(d.score))),
    tone:
      d.score === null || d.score === undefined
        ? 'neutral'
        : Number(d.score) < 80
          ? 'danger'
          : Number(d.score) < 90
            ? 'warn'
            : 'ok'
  }));
});

function buildTrendOption(): ECOption {
  const isDark = themeStore.darkMode;
  const trend = props.overview?.dailyTrend || [];
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const splitColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(226, 232, 240, 0.9)';

  return {
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['综合质量分', '错误记录数'],
      bottom: 0,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      textStyle: { color: axisColor, fontSize: 12 }
    },
    grid: { left: 42, right: 48, top: 18, bottom: 34 },
    xAxis: {
      type: 'category',
      data: trend.map(t => t.date.slice(5)),
      axisLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: axisColor, fontSize: 11 }
    },
    yAxis: [
      {
        type: 'value',
        min: 0,
        max: 100,
        axisLabel: { color: axisColor, fontSize: 11, formatter: '{value}' },
        splitLine: { lineStyle: { color: splitColor, type: 'dashed' } }
      },
      {
        type: 'value',
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: '综合质量分',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        itemStyle: { color: '#3b82f6' },
        lineStyle: { width: 2.2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(59, 130, 246, 0.22)' },
              { offset: 1, color: 'rgba(59, 130, 246, 0.0)' }
            ]
          }
        },
        data: trend.map(t => Number(t.score))
      },
      {
        name: '错误记录数',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 18,
        itemStyle: { color: 'rgba(244, 63, 94, 0.65)', borderRadius: [4, 4, 0, 0] },
        data: trend.map(t => Number(t.errorRows || 0))
      }
    ]
  };
}

const { domRef: trendRef, updateOptions } = useEcharts(() => buildTrendOption());

watch([() => props.overview, () => themeStore.darkMode], () => {
  updateOptions(() => buildTrendOption());
});

async function loadMetrics() {
  metricLoading.value = true;
  try {
    const { data, error } = await fetchGetDqcMetricPage({
      trackType: metricTrack.value || undefined,
      gaTableType: metricTableType.value || undefined,
      pageNum: metricPage.value,
      pageSize: 8
    });
    if (!error && data) {
      metricRows.value = data.rows || [];
      metricTotal.value = Number(data.total || 0);
    }
  } finally {
    metricLoading.value = false;
  }
}

const metricColumns: DataTableColumns<Api.GovernanceQuality.MetricHistory> = [
  {
    title: '采集轨道',
    key: 'trackType',
    width: 118,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.trackType === 'REALTIME_PROCESS' ? 'info' : 'default' },
        { default: () => (row.trackType === 'REALTIME_PROCESS' ? '实时过程轨' : '离线存储轨') }
      )
  },
  {
    title: '质量指标分类',
    key: 'gaTableType',
    width: 150,
    render: row => gaTableLabelMap[row.gaTableType] || row.gaTableType
  },
  { title: '环节', key: 'processStage', width: 92 },
  {
    title: '资源标识 (SJZYBSF)',
    key: 'catalogBsf',
    minWidth: 140,
    ellipsis: { tooltip: true },
    render: row => row.catalogBsf || '—'
  },
  {
    title: '检测条数 (JCSJTS)',
    key: 'checkedRows',
    width: 120,
    align: 'right',
    render: row => (row.checkedRows ?? 0).toLocaleString()
  },
  {
    title: '错误条数 (CWSJTS)',
    key: 'errorRows',
    width: 120,
    align: 'right',
    render: row =>
      h(
        'span',
        { class: (row.errorRows || 0) > 0 ? 'text-rose-600 font-600 tabular-nums' : 'text-slate-500 tabular-nums' },
        (row.errorRows ?? 0).toLocaleString()
      )
  },
  {
    title: '折算质量分',
    key: 'metricScore',
    width: 96,
    align: 'right',
    render: row =>
      row.metricScore !== null && row.metricScore !== undefined ? `${Number(row.metricScore).toFixed(1)}` : '—'
  },
  { title: '采集时间', key: 'metricTime', width: 168 }
];

onMounted(() => {
  loadMetrics();
});
</script>

<template>
  <NSpace vertical :size="16">
    <!-- 第一行：六大维度评分条（目标线 85 分） + 每日质量趋势图 -->
    <NGrid :x-gap="16" :y-gap="16" responsive="screen" item-responsive>
      <NGi span="24 m:10">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-14px flex items-center justify-between">
            <span class="text-15px text-slate-800 font-600 dark:text-slate-100">六大质量维度评估</span>
            <span class="text-12px text-slate-400">达标线 85 分</span>
          </div>
          <div class="flex flex-col gap-14px">
            <div v-for="dim in dimensionBars" :key="dim.dimensionCode" class="flex flex-col gap-5px">
              <div class="flex items-center justify-between text-13px">
                <span class="text-slate-700 font-500 dark:text-slate-200">{{ dim.label }}</span>
                <span
                  class="tabular-nums font-600"
                  :class="
                    dim.tone === 'danger'
                      ? 'text-rose-600'
                      : dim.tone === 'warn'
                        ? 'text-amber-600'
                        : dim.tone === 'ok'
                          ? 'text-slate-800 dark:text-slate-100'
                          : 'text-slate-400'
                  "
                >
                  {{ dim.score !== null && dim.score !== undefined ? `${Number(dim.score).toFixed(1)} 分` : '—' }}
                </span>
              </div>
              <div class="relative h-7px w-full overflow-hidden rd-full bg-slate-100 dark:bg-white/8">
                <div
                  class="h-full rd-full transition-all duration-300"
                  :style="{ width: `${dim.pct}%` }"
                  :class="dim.tone === 'danger' ? 'bg-rose-500' : dim.tone === 'warn' ? 'bg-amber-500' : 'bg-blue-500'"
                ></div>
                <!-- 85分达标基线刻度 -->
                <div
                  class="pointer-events-none absolute top-0 bottom-0 w-1.5px bg-slate-400/70 dark:bg-slate-300/60"
                  style="left: 85%"
                ></div>
              </div>
            </div>
          </div>

          <NDivider class="my-14px!" />

          <!-- 轨道一 24h 实时过程概览 -->
          <div class="flex items-center justify-between text-12px">
            <span class="text-slate-500">轨道一（实时过程 24h 上报）</span>
            <div class="flex items-center gap-12px tabular-nums">
              <span>
                上报
                <strong class="text-slate-800 dark:text-slate-100">
                  {{ overview?.realtimeSummary?.reportCount24h ?? 0 }}
                </strong>
                批
              </span>
              <span>
                合格率
                <strong class="text-blue-600 dark:text-sky-400">
                  {{
                    overview?.realtimeSummary?.passRate24h !== null &&
                    overview?.realtimeSummary?.passRate24h !== undefined
                      ? `${overview.realtimeSummary.passRate24h}%`
                      : '—'
                  }}
                </strong>
              </span>
            </div>
          </div>
        </NCard>
      </NGi>

      <NGi span="24 m:14">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-8px flex items-center justify-between">
            <span class="text-15px text-slate-800 font-600 dark:text-slate-100">质量评分与异常记录趋势</span>
            <div class="flex items-center gap-4px rd-6px bg-slate-100 p-2px text-12px dark:bg-white/6">
              <button
                v-for="opt in [7, 14, 30]"
                :key="opt"
                type="button"
                class="cursor-pointer rd-4px border-none px-8px py-2px transition-colors"
                :class="
                  days === opt
                    ? 'bg-white text-blue-600 font-600 shadow-xs dark:bg-blue-500/25 dark:text-sky-300'
                    : 'bg-transparent text-slate-500 dark:text-slate-400'
                "
                @click="emit('update:days', opt)"
              >
                近{{ opt }}天
              </button>
            </div>
          </div>
          <div v-if="(overview?.dailyTrend?.length || 0) === 0" class="flex-center h-240px">
            <NEmpty description="暂无历史检核趋势，运行任意质量检查集后自动生成日趋势曲线" />
          </div>
          <div v-else ref="trendRef" class="h-245px w-full"></div>
        </NCard>
      </NGi>
    </NGrid>

    <!-- 第二行：质量短板表 TOP10 + GA/DSJ 232 双轨 9 表时序指标台账 -->
    <NGrid :x-gap="16" :y-gap="16" responsive="screen" item-responsive>
      <NGi span="24 m:9">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-12px flex items-center justify-between">
            <span class="text-15px text-slate-800 font-600 dark:text-slate-100">质量短板物理表 TOP 10</span>
            <span class="text-12px text-slate-400">按最新综合分升序</span>
          </div>
          <NEmpty v-if="!overview?.lowScoreTables?.length" description="暂无表级质量评分快照" class="py-36px" />
          <div v-else class="flex flex-col gap-8px">
            <div
              v-for="(item, idx) in overview.lowScoreTables"
              :key="String(item.tableId)"
              class="flex items-center justify-between gap-8px rd-8px border border-slate-100 px-12px py-8px transition-colors hover:bg-slate-50 dark:border-white/6 dark:hover:bg-white/4"
            >
              <div class="min-w-0 flex items-center gap-10px">
                <span
                  class="flex-center h-20px w-20px shrink-0 rd-6px text-11px font-700 tabular-nums"
                  :class="idx < 3 ? 'bg-rose-500/12 text-rose-600' : 'bg-slate-100 text-slate-500 dark:bg-white/8'"
                >
                  {{ idx + 1 }}
                </span>
                <div class="min-w-0">
                  <div class="truncate text-13px text-slate-800 font-500 dark:text-slate-100">{{ item.tableName }}</div>
                  <div class="text-11px text-slate-400 tabular-nums">
                    失败 {{ item.failedRules }}/{{ item.checkedRules }} 规则 · 异常
                    {{ Number(item.totalErrorRows || 0).toLocaleString() }} 行
                  </div>
                </div>
              </div>
              <div class="flex shrink-0 items-center gap-8px">
                <span
                  class="text-14px font-700 tabular-nums"
                  :class="
                    Number(item.score) < 80
                      ? 'text-rose-600'
                      : Number(item.score) < 90
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                  "
                >
                  {{ Number(item.score).toFixed(1) }}
                </span>
                <NButton size="tiny" quaternary type="primary" @click="emit('inspectTable', item.tableId)">
                  规则
                </NButton>
              </div>
            </div>
          </div>
        </NCard>
      </NGi>

      <NGi span="24 m:15">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
            <span class="text-15px text-slate-800 font-600 dark:text-slate-100">质量双轨时序指标台账</span>
            <div class="flex flex-wrap items-center gap-8px">
              <NSelect
                v-model:value="metricTrack"
                size="small"
                clearable
                placeholder="筛选双轨"
                :options="trackOptions"
                class="w-150px"
                @update:value="
                  metricPage = 1;
                  loadMetrics();
                "
              />
              <NSelect
                v-model:value="metricTableType"
                size="small"
                clearable
                placeholder="筛选指标分类"
                :options="gaTableTypeOptions"
                class="w-165px"
                @update:value="
                  metricPage = 1;
                  loadMetrics();
                "
              />
              <NButton size="small" quaternary @click="loadMetrics">刷新</NButton>
            </div>
          </div>

          <NDataTable
            size="small"
            :loading="metricLoading"
            :columns="metricColumns"
            :data="metricRows"
            :scroll-x="880"
            :bordered="false"
            striped
          />
          <div class="mt-12px flex justify-end">
            <NPagination
              v-model:page="metricPage"
              :item-count="metricTotal"
              :page-size="8"
              size="small"
              @update:page="loadMetrics"
            />
          </div>
        </NCard>
      </NGi>
    </NGrid>
  </NSpace>
</template>
