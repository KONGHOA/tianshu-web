<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts/core';
import { BarChart, FunnelChart, LineChart, PieChart, ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { useElementSize } from '@vueuse/core';
import type { DataTableColumns } from 'naive-ui';
import { fetchQueryWorkbenchBiChart } from '@/service/api/workbench';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({
  name: 'BiChartCard'
});

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
  FunnelChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer
]);

interface Props {
  chart: Api.Workbench.BiChart;
  canManage: boolean;
  refreshTick: number;
  previewData?: Api.Workbench.BiChartQueryResp | null;
}

const props = withDefaults(defineProps<Props>(), {
  previewData: null
});

const emit = defineEmits<{
  (e: 'edit', chart: Api.Workbench.BiChart): void;
  (e: 'delete', chartId: CommonType.IdType): void;
}>();

const themeStore = useThemeStore();
const chartDomRef = ref<HTMLElement | null>(null);
const { width, height } = useElementSize(chartDomRef);
let instance: echarts.ECharts | null = null;

const loading = ref(false);
const queryResp = ref<Api.Workbench.BiChartQueryResp | null>(null);

const activeResp = computed(() => props.previewData || queryResp.value);

const yFields = computed<string[]>(() => {
  try {
    const arr = JSON.parse(props.chart.yFieldsJson || '[]');
    if (Array.isArray(arr) && arr.length) return arr.map(String);
  } catch {
    // ignore
  }
  const cols = activeResp.value?.columns || [];
  if (cols.length >= 2) return [cols[1].name];
  if (cols.length === 1) return [cols[0].name];
  return [];
});

const effectiveXField = computed(() => {
  if (props.chart.xField) return props.chart.xField;
  return activeResp.value?.columns?.[0]?.name || '';
});

const kpiMetric = computed(() => {
  const resp = activeResp.value;
  if (!resp || !resp.allowed || !resp.rows?.length) return null;
  const firstRow = resp.rows[0];
  const metricField = yFields.value[0] || effectiveXField.value;
  const val = firstRow[metricField];
  return {
    label: metricField,
    value: val === null || val === undefined ? '—' : String(val)
  };
});

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const cols = activeResp.value?.columns || [];
  return cols.map(c => ({
    title: c.masked ? `${c.name} [脱敏]` : c.name,
    key: c.name,
    minWidth: 110,
    ellipsis: { tooltip: true }
  }));
});

/** 严格 HTML 转义防止 ECharts Tooltip XSS */
function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toSafeNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function buildOption(): Record<string, any> | null {
  const resp = activeResp.value;
  if (!resp || !resp.allowed || !resp.rows?.length) return null;

  const ct = (props.chart.chartType || 'BAR').toUpperCase();
  if (ct === 'KPI' || ct === 'TABLE') return null;

  const isDark = themeStore.darkMode;
  const textColor = isDark ? '#cbd5e1' : '#334155';
  const splitColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  const xKey = effectiveXField.value;
  const yKeys = yFields.value.length ? yFields.value : [xKey];
  const xLabels = resp.rows.map(r => String(r[xKey] ?? '—'));

  const safeTooltip = {
    trigger: ct === 'PIE' || ct === 'DONUT' || ct === 'FUNNEL' || ct === 'SCATTER' ? 'item' : 'axis',
    formatter: (params: any) => {
      const list = Array.isArray(params) ? params : [params];
      if (!list.length) return '';
      const header = escapeHtml(list[0].axisValueLabel || list[0].name || '');
      const lines = list.map(
        p =>
          `<div>${escapeHtml(p.seriesName || p.name)}：<b>${escapeHtml(
            Array.isArray(p.value) ? p.value.join(', ') : p.value
          )}</b></div>`
      );
      return `<div style="font-size:12px;"><div style="font-weight:600;margin-bottom:4px;">${header}</div>${lines.join('')}</div>`;
    }
  };

  if (ct === 'PIE' || ct === 'DONUT') {
    const valKey = yKeys[0];
    return {
      tooltip: safeTooltip,
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          name: props.chart.title,
          type: 'pie',
          radius: ct === 'DONUT' ? ['44%', '70%'] : '68%',
          center: ['50%', '45%'],
          label: { color: textColor, fontSize: 11 },
          data: resp.rows.map(r => ({
            name: String(r[xKey] ?? '—'),
            value: toSafeNum(r[valKey])
          }))
        }
      ]
    };
  }

  if (ct === 'FUNNEL') {
    const valKey = yKeys[0];
    return {
      tooltip: safeTooltip,
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          name: props.chart.title,
          type: 'funnel',
          left: '12%',
          top: 16,
          bottom: 36,
          width: '76%',
          label: { color: textColor },
          data: resp.rows.map(r => ({
            name: String(r[xKey] ?? '—'),
            value: toSafeNum(r[valKey])
          }))
        }
      ]
    };
  }

  if (ct === 'SCATTER') {
    const valKey = yKeys[0];
    return {
      tooltip: safeTooltip,
      grid: { top: 20, right: 20, bottom: 32, left: 48, containLabel: true },
      xAxis: { type: 'category', data: xLabels, axisLabel: { color: textColor } },
      yAxis: { type: 'value', axisLabel: { color: textColor }, splitLine: { lineStyle: { color: splitColor } } },
      series: [
        {
          name: valKey,
          type: 'scatter',
          symbolSize: 11,
          data: resp.rows.map(r => [String(r[xKey] ?? '—'), toSafeNum(r[valKey])])
        }
      ]
    };
  }

  const isHoriz = ct === 'HORIZONTAL_BAR';
  const baseType = ct === 'LINE' || ct === 'AREA' ? 'line' : 'bar';
  const catAxis = {
    type: 'category',
    data: xLabels,
    axisLabel: { color: textColor, fontSize: 11 }
  };
  const valAxis = {
    type: 'value',
    axisLabel: { color: textColor, fontSize: 11 },
    splitLine: { lineStyle: { color: splitColor } }
  };

  return {
    tooltip: safeTooltip,
    legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
    grid: { top: 32, right: 28, bottom: 26, left: 16, containLabel: true },
    xAxis: isHoriz ? valAxis : catAxis,
    yAxis: isHoriz ? catAxis : valAxis,
    series: yKeys.map(yk => ({
      name: yk,
      type: baseType,
      smooth: baseType === 'line',
      areaStyle: ct === 'AREA' ? { opacity: 0.22 } : undefined,
      barMaxWidth: 34,
      data: resp.rows.map(r => toSafeNum(r[yk]))
    }))
  };
}

function renderChart() {
  const opt = buildOption();
  if (!opt || !chartDomRef.value) {
    if (instance) {
      instance.dispose();
      instance = null;
    }
    return;
  }
  if (!instance || instance.isDisposed()) {
    instance = echarts.init(chartDomRef.value);
  }
  instance.setOption(opt, true);
}

async function runSavedQuery() {
  if (props.previewData || !props.chart.chartId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchQueryWorkbenchBiChart(props.chart.chartId);
    if (!error && data) {
      queryResp.value = data;
      await nextTick();
      renderChart();
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.previewData, props.chart.chartType, props.chart.xField, props.chart.yFieldsJson, themeStore.darkMode],
  async () => {
    await nextTick();
    renderChart();
  }
);

watch(
  () => props.refreshTick,
  () => {
    runSavedQuery();
  }
);

watch([width, height], () => {
  instance?.resize();
});

onMounted(() => {
  if (props.previewData) {
    nextTick(renderChart);
  } else {
    runSavedQuery();
  }
});

onBeforeUnmount(() => {
  if (instance && !instance.isDisposed()) {
    instance.dispose();
  }
  instance = null;
});
</script>

<template>
  <div
    class="flex flex-col overflow-hidden rd-10px border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#18191c]"
  >
    <!-- 卡片头 -->
    <div class="flex items-center justify-between gap-8px border-b border-slate-100 px-12px py-8px dark:border-white/8">
      <div class="min-w-0 flex items-center gap-6px">
        <span class="truncate text-13px text-slate-900 font-600 dark:text-slate-100">{{ chart.title }}</span>
        <NTag size="tiny" :bordered="false" type="info">{{ chart.chartType }}</NTag>
      </div>
      <div v-if="!previewData" class="flex shrink-0 items-center gap-4px">
        <NButton size="tiny" quaternary :loading="loading" @click="runSavedQuery">刷新</NButton>
        <NButton v-if="canManage" size="tiny" quaternary @click="emit('edit', chart)">编辑</NButton>
        <NPopconfirm v-if="canManage" @positive-click="emit('delete', chart.chartId)">
          <template #trigger>
            <NButton size="tiny" quaternary type="error">删</NButton>
          </template>
          确认删除图表「{{ chart.title }}」？
        </NPopconfirm>
      </div>
    </div>

    <!-- 主可视化体 -->
    <NSpin :show="loading" class="flex-1" content-class="h-full">
      <div :style="{ height: `${chart.heightPx || 320}px` }" class="p-10px">
        <div v-if="activeResp && !activeResp.allowed" class="flex-center h-full">
          <NAlert type="error" title="观者安全门禁拦截">{{ activeResp.message }}</NAlert>
        </div>
        <div v-else-if="!activeResp || !activeResp.rows?.length" class="flex-center h-full text-12px text-slate-400">
          暂无可视化数据
        </div>
        <div v-else-if="chart.chartType === 'KPI' && kpiMetric" class="flex-center h-full flex-col gap-6px">
          <div class="text-12px text-slate-500 dark:text-slate-400">{{ kpiMetric.label }}</div>
          <div class="text-40px text-blue-600 font-700 tabular-nums dark:text-sky-400">{{ kpiMetric.value }}</div>
          <div class="text-11px text-slate-400">共 {{ activeResp.returnedRows }} 条记录</div>
        </div>
        <div v-else-if="chart.chartType === 'TABLE'" class="h-full overflow-hidden">
          <NDataTable
            size="small"
            :bordered="false"
            :columns="tableColumns"
            :data="activeResp.rows"
            :max-height="(chart.heightPx || 320) - 56"
            :scroll-x="620"
          />
        </div>
        <div v-else ref="chartDomRef" class="h-full w-full" />
      </div>
    </NSpin>

    <!-- 观者防泄密水印与安全状态尾栏 -->
    <div
      v-if="activeResp"
      class="flex flex-wrap items-center justify-between gap-6px border-t border-slate-100 bg-slate-50/70 px-10px py-4px text-10px text-slate-500 tabular-nums dark:border-white/6 dark:bg-white/3 dark:text-slate-400"
    >
      <div class="flex items-center gap-6px">
        <span>观者水印：{{ activeResp.viewerWatermark }}</span>
        <NTag v-if="activeResp.maskedColumns?.length" size="tiny" :bordered="false" type="warning">
          脱敏 {{ activeResp.maskedColumns.length }} 列
        </NTag>
      </div>
      <span>{{ activeResp.durationMs }}ms · {{ activeResp.returnedRows }}行</span>
    </div>
  </div>
</template>
