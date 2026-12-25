<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';

defineOptions({
  name: 'QualityTrend'
});

const props = defineProps<{
  trendData: Api.HomeDashboard.HomeResp['qualityTrend'] | null;
}>();

const themeStore = useThemeStore();
const range = ref<'7d' | '30d'>('7d');

const activeSeries = computed<Api.HomeDashboard.TrendWindowData>(() => {
  const cur = props.trendData?.[range.value];
  if (cur) return cur;
  return { labels: [], dirtyIntercept: [], problemIntercept: [], dedupIntercept: [] };
});

function buildOption(): ECOption {
  const isDark = themeStore.darkMode;
  const cur = activeSeries.value;
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const splitColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(226, 232, 240, 0.9)';

  return {
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['接入脏行/质量失败', '清洗问题隔离', '去重拦截'],
      bottom: 0,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      textStyle: { color: axisColor, fontSize: 12 }
    },
    grid: { left: '2%', right: '3%', bottom: '16%', top: '8%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: cur.labels,
      axisLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: axisColor }
    },
    yAxis: {
      type: 'value',
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: splitColor, type: 'dashed' as const } },
      axisLabel: { color: axisColor }
    },
    series: [
      {
        name: '接入脏行/质量失败',
        type: 'line' as const,
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        showSymbol: false,
        itemStyle: { color: '#3B82F6' },
        areaStyle: {
          color: {
            type: 'linear' as const,
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(59, 130, 246, 0.28)' },
              { offset: 1, color: 'rgba(59, 130, 246, 0.0)' }
            ]
          }
        },
        data: cur.dirtyIntercept
      },
      {
        name: '清洗问题隔离',
        type: 'line' as const,
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        showSymbol: false,
        itemStyle: { color: '#EF4444' },
        areaStyle: {
          color: {
            type: 'linear' as const,
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(239, 68, 68, 0.24)' },
              { offset: 1, color: 'rgba(239, 68, 68, 0.0)' }
            ]
          }
        },
        data: cur.problemIntercept
      },
      {
        name: '去重拦截',
        type: 'line' as const,
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        showSymbol: false,
        itemStyle: { color: '#10B981' },
        areaStyle: {
          color: {
            type: 'linear' as const,
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(16, 185, 129, 0.24)' },
              { offset: 1, color: 'rgba(16, 185, 129, 0.0)' }
            ]
          }
        },
        data: cur.dedupIntercept
      }
    ]
  };
}

const { domRef, updateOptions } = useEcharts(() => buildOption());

watch([() => themeStore.darkMode, range, activeSeries], () => {
  updateOptions(() => buildOption());
});
</script>

<template>
  <div class="h-full min-h-290px flex flex-col">
    <div class="mb-10px flex items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-rose-500/12 text-rose-500">
          <SvgIcon icon="ph:chart-line-up-duotone" class="text-18px" />
        </div>
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">质量检核与清洗拦截趋势</span>
      </div>
      <div class="flex items-center gap-4px rd-6px bg-slate-100 p-2px text-12px dark:bg-white/6">
        <button
          type="button"
          class="cursor-pointer rd-4px border-none px-8px py-2px transition-colors"
          :class="
            range === '7d'
              ? 'bg-white text-blue-600 font-600 shadow-xs dark:bg-blue-500/25 dark:text-sky-300'
              : 'bg-transparent text-slate-500 dark:text-slate-400'
          "
          @click="range = '7d'"
        >
          近7天
        </button>
        <button
          type="button"
          class="cursor-pointer rd-4px border-none px-8px py-2px transition-colors"
          :class="
            range === '30d'
              ? 'bg-white text-blue-600 font-600 shadow-xs dark:bg-blue-500/25 dark:text-sky-300'
              : 'bg-transparent text-slate-500 dark:text-slate-400'
          "
          @click="range = '30d'"
        >
          近30天
        </button>
      </div>
    </div>

    <div ref="domRef" class="min-h-230px w-full flex-1"></div>
  </div>
</template>
