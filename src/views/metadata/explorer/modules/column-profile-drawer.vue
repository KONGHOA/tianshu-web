<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetColumnProfileHistory } from '@/service/api/metadata';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import { formatCount } from '../utils';

defineOptions({ name: 'ColumnProfileDrawer' });

interface Props {
  column: Api.Metadata.ColumnProfile | null;
}

const props = defineProps<Props>();

const visible = defineModel<boolean>('visible', { default: false });

const themeStore = useThemeStore();
const historyLoading = ref(false);
const historyPoints = ref<Api.Metadata.ColumnHistoryPoint[]>([]);

const drawerTitle = computed(() => {
  if (!props.column) return '字段画像分布详情';
  const cmt = (props.column.displayComment || props.column.displayName || '').trim();
  return cmt
    ? `字段画像分布详情 — ${cmt} (${props.column.columnName})`
    : `字段画像分布详情 — ${props.column.columnName}`;
});

const hasTopN = computed(() => Boolean(props.column?.topNValues && props.column.topNValues.length > 0));
const hasHistogram = computed(() => Boolean(props.column?.histogram && props.column.histogram.length > 0));
const hasQuantiles = computed(() => Boolean(props.column?.quantiles && Object.keys(props.column.quantiles).length > 0));

function buildTopNOption(): ECOption {
  const isDark = themeStore.darkMode;
  const list = [...(props.column?.topNValues || [])].reverse();
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 110, right: 36, top: 14, bottom: 24 },
    xAxis: {
      type: 'value',
      axisLabel: { color: textColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitColor } }
    },
    yAxis: {
      type: 'category',
      data: list.map(i => (i.value.length > 16 ? `${i.value.slice(0, 16)}…` : i.value || '(空)')),
      axisLabel: { color: textColor, fontSize: 11 }
    },
    series: [
      {
        name: '出现频次',
        type: 'bar',
        barMaxWidth: 16,
        data: list.map(i => i.count),
        itemStyle: { color: '#0E42D2', borderRadius: [0, 4, 4, 0] }
      }
    ]
  };
}

function buildHistogramOption(): ECOption {
  const isDark = themeStore.darkMode;
  const buckets = props.column?.histogram || [];
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 46, right: 20, top: 18, bottom: 44 },
    xAxis: {
      type: 'category',
      data: buckets.map(b => b.label),
      axisLabel: { color: textColor, fontSize: 10, rotate: 24 }
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: textColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitColor } }
    },
    series: [
      {
        name: '样本频数',
        type: 'bar',
        barMaxWidth: 26,
        data: buckets.map(b => b.count),
        itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] }
      }
    ]
  };
}

function buildHistoryOption(): ECOption {
  const isDark = themeStore.darkMode;
  const pts = historyPoints.value;
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  return {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, textStyle: { color: textColor } },
    grid: { left: 46, right: 20, top: 32, bottom: 26 },
    xAxis: {
      type: 'category',
      data: pts.map(p => p.dataDate),
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      max: 100,
      axisLabel: { color: textColor, fontSize: 11, formatter: '{value}%' },
      splitLine: { lineStyle: { color: splitColor } }
    },
    series: [
      {
        name: '空值率(%)',
        type: 'line',
        smooth: true,
        data: pts.map(p => p.nullRate),
        lineStyle: { width: 2, color: '#f43f5e' },
        itemStyle: { color: '#f43f5e' }
      },
      {
        name: '唯一率(%)',
        type: 'line',
        smooth: true,
        data: pts.map(p => p.distinctRate),
        lineStyle: { width: 2, color: '#0E42D2' },
        itemStyle: { color: '#0E42D2' }
      }
    ]
  };
}

const { domRef: topNRef, updateOptions: updateTopN } = useEcharts(buildTopNOption);
const { domRef: histRef, updateOptions: updateHist } = useEcharts(buildHistogramOption);
const { domRef: historyRef, updateOptions: updateHistory } = useEcharts(buildHistoryOption);

async function loadHistory() {
  if (!props.column?.columnId) return;
  historyLoading.value = true;
  try {
    const { data, error } = await fetchGetColumnProfileHistory(props.column.columnId, 30);
    if (!error && data) {
      historyPoints.value = data;
      await updateHistory(() => buildHistoryOption());
    }
  } finally {
    historyLoading.value = false;
  }
}

watch(
  () => [visible.value, props.column?.columnId],
  async ([show]) => {
    if (show && props.column) {
      await Promise.all([updateTopN(() => buildTopNOption()), updateHist(() => buildHistogramOption()), loadHistory()]);
    }
  }
);

watch(
  () => themeStore.darkMode,
  () => {
    if (!visible.value) return;
    updateTopN(() => buildTopNOption());
    updateHist(() => buildHistogramOption());
    updateHistory(() => buildHistoryOption());
  }
);
</script>

<template>
  <NDrawer v-model:show="visible" :width="720" display-directive="show">
    <NDrawerContent :title="drawerTitle" closable body-content-class="flex-col-stretch gap-14px">
      <template v-if="column">
        <!-- 字段基础统计摘要（每项指标独立展示不合并） -->
        <NDescriptions label-placement="left" :column="3" size="small" bordered>
          <NDescriptionsItem label="字段名">
            <span class="font-600 font-mono">{{ column.columnName }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="字段注释">
            {{ column.displayComment || column.displayName || '-' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="是否主键">{{ column.isPk === '1' ? '是' : '否' }}</NDescriptionsItem>
          <NDescriptionsItem label="物理类型">
            <span class="font-mono">{{ column.rawDataType || column.dataType }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="扫描行数">{{ formatCount(column.scannedRows) }}</NDescriptionsItem>
          <NDescriptionsItem label="有效行数">{{ formatCount(column.validCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="空串数量">{{ formatCount(column.blankCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="空串率">{{ column.blankRate ?? 0 }}%</NDescriptionsItem>
          <NDescriptionsItem label="空值数量">{{ formatCount(column.nullCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="空值率">{{ column.nullRate ?? 0 }}%</NDescriptionsItem>
          <NDescriptionsItem label="去重数量">{{ formatCount(column.distinctCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="唯一率">{{ column.distinctRate ?? 0 }}%</NDescriptionsItem>
          <NDescriptionsItem label="最小值">{{ column.minVal || '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="最大值">{{ column.maxVal || '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="最小长度">{{ column.minLen ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="最大长度">{{ column.maxLen ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="平均长度">{{ column.avgLen ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="均值">{{ column.avgVal ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="标准差">{{ column.stddevVal ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="零值数量">{{ column.zeroCount ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="负值数量">{{ column.negativeCount ?? '-' }}</NDescriptionsItem>
        </NDescriptions>

        <!-- 数值分位数卡片 -->
        <NCard v-if="hasQuantiles && column.quantiles" size="small" title="数值分位数统计（P25 / P50 / P75 / P95）">
          <div class="grid grid-cols-3 gap-8px text-center sm:grid-cols-6">
            <div
              v-for="k in ['min', 'p25', 'p50', 'p75', 'p95', 'max']"
              :key="k"
              class="rd-6px bg-slate-50 p-8px dark:bg-white/5"
            >
              <div class="text-11px text-slate-400 uppercase">{{ k }}</div>
              <div class="mt-2px text-13px font-700 tabular-nums">{{ column.quantiles[k] ?? '-' }}</div>
            </div>
          </div>
        </NCard>

        <!-- ECharts 6: TopN 高频值 -->
        <NCard size="small" title="TopN 高频值分布">
          <NEmpty v-if="!hasTopN" description="主键、超高基数列或基础档探查已自动跳过 TopN 聚合" class="py-20px" />
          <div v-else ref="topNRef" class="h-240px w-full" />
        </NCard>

        <!-- ECharts 6: 数值 10 桶直方图 -->
        <NCard v-if="hasHistogram" size="small" title="数值 10 桶分布直方图">
          <div ref="histRef" class="h-220px w-full" />
        </NCard>

        <!-- ECharts 6: 近 30 日历史空值率与唯一率趋势 -->
        <NCard size="small" title="近 30 日历史空值率与唯一率趋势">
          <NSpin :show="historyLoading">
            <NEmpty
              v-if="!historyLoading && historyPoints.length === 0"
              description="暂无历史探查记录"
              class="py-20px"
            />
            <div v-else ref="historyRef" class="h-210px w-full" />
          </NSpin>
        </NCard>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
