<script setup lang="ts">
import { ref, watch } from 'vue';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';

defineOptions({
  name: 'QualityTrend'
});

const themeStore = useThemeStore();
const range = ref<'7d' | '30d'>('7d');

const dataset = {
  '7d': {
    labels: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
    nullRate: [120, 132, 101, 134, 90, 210, 186],
    formatErr: [220, 182, 191, 234, 260, 290, 248],
    dedup: [150, 232, 201, 154, 190, 310, 368]
  },
  '30d': {
    labels: ['第1周', '第2周', '第3周', '第4周'],
    nullRate: [780, 690, 620, 540],
    formatErr: [1340, 1180, 1020, 890],
    dedup: [1560, 1740, 1920, 2180]
  }
};

function buildOption(): ECOption {
  const isDark = themeStore.darkMode;
  const cur = dataset[range.value];
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const splitColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(226, 232, 240, 0.9)';

  return {
    tooltip: {
      trigger: 'axis'
    },
    legend: {
      data: ['空值拦截', '规范性异常', '去重拦截'],
      bottom: 0,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      textStyle: {
        color: axisColor,
        fontSize: 12
      }
    },
    grid: {
      left: '2%',
      right: '3%',
      bottom: '16%',
      top: '8%',
      containLabel: true
    },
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
        name: '空值拦截',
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
              { offset: 0, color: 'rgba(59, 130, 246, 0.32)' },
              { offset: 1, color: 'rgba(59, 130, 246, 0.0)' }
            ]
          }
        },
        data: cur.nullRate
      },
      {
        name: '规范性异常',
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
              { offset: 0, color: 'rgba(239, 68, 68, 0.28)' },
              { offset: 1, color: 'rgba(239, 68, 68, 0.0)' }
            ]
          }
        },
        data: cur.formatErr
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
              { offset: 0, color: 'rgba(16, 185, 129, 0.28)' },
              { offset: 1, color: 'rgba(16, 185, 129, 0.0)' }
            ]
          }
        },
        data: cur.dedup
      }
    ]
  };
}

const { domRef, updateOptions } = useEcharts(() => buildOption());

watch([() => themeStore.darkMode, range], () => {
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
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">质量检核拦截趋势</span>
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

<style scoped></style>
