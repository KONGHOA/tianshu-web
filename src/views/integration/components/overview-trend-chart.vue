<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'OverviewTrendChart' });

type TrendMetricKey = 'deltaRows' | 'backlogRows' | 'latencyMs';

const props = defineProps<{
  series: Api.Integration.OverviewTrendPoint[];
  range: Api.Integration.OverviewRange;
}>();

const themeStore = useThemeStore();
const activeMetric = ref<TrendMetricKey>('deltaRows');

const metricTabs: Array<{ key: TrendMetricKey; label: string }> = [
  { key: 'deltaRows', label: '入库增量' },
  { key: 'backlogRows', label: '积压量' },
  { key: 'latencyMs', label: '探活延迟' }
];

const rangeLabel = computed(() => {
  if (props.range === '1h') return '近 1 小时';
  if (props.range === '6h') return '近 6 小时';
  return '今日';
});

const prevRangeLabel = computed(() => {
  if (props.range === '1h') return '前 1 小时';
  if (props.range === '6h') return '前 6 小时';
  return '昨日同时段';
});

/** 整数友好刻度（0 基线，1 / 2 / 2.5 / 5 × 10^n） */
function computeNiceAxis(maxVal: number, count = 4): { max: number; interval: number } {
  if (!(maxVal > 0)) {
    return { max: 4, interval: 1 };
  }
  const raw = maxVal / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) ?? 10 * pow;
  const top = Math.ceil(maxVal / step) * step;
  return { max: top, interval: step };
}

function formatCompact(v: number) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(v));
}

const stats = computed(() => {
  const list = props.series || [];
  if (activeMetric.value === 'deltaRows') {
    const total = list.reduce((s, p) => s + Number(p.deltaRows || 0), 0);
    const prevTotal = list.reduce((s, p) => s + Number(p.prevDeltaRows || 0), 0);
    let peak = { val: 0, time: '' };
    for (const p of list) {
      const v = Number(p.deltaRows || 0);
      if (v > peak.val) peak = { val: v, time: p.time };
    }
    return {
      titleLabel: `${rangeLabel.value}有效入库`,
      headline: `${total.toLocaleString()} 行`,
      chips: [
        { label: '峰值桶', value: peak.val > 0 ? `${peak.val.toLocaleString()} 行 (${peak.time})` : '—' },
        { label: prevRangeLabel.value, value: `${prevTotal.toLocaleString()} 行` }
      ]
    };
  }
  if (activeMetric.value === 'backlogRows') {
    let maxVal = 0;
    let maxTime = '';
    const latest = list.length ? Number(list[list.length - 1].backlogRows || 0) : 0;
    for (const p of list) {
      const v = Number(p.backlogRows || 0);
      if (v > maxVal) {
        maxVal = v;
        maxTime = p.time;
      }
    }
    return {
      titleLabel: `${rangeLabel.value}最新积压`,
      headline: `${latest.toLocaleString()} 行`,
      chips: [
        { label: '窗口峰值', value: maxVal > 0 ? `${maxVal.toLocaleString()} 行 (${maxTime})` : '0 行' },
        { label: '警戒线', value: '1,000 行' }
      ]
    };
  }
  const validLat = list.filter(p => p.latencyMs !== null && p.latencyMs !== undefined);
  const avg = validLat.length
    ? Math.round(validLat.reduce((s, p) => s + Number(p.latencyMs || 0), 0) / validLat.length)
    : null;
  const maxLat = validLat.length ? Math.max(...validLat.map(p => Number(p.latencyMs || 0))) : null;
  return {
    titleLabel: `${rangeLabel.value}平均探活耗时`,
    headline: avg !== null ? `${avg} ms` : '—',
    chips: [
      { label: '峰值延迟', value: maxLat !== null ? `${maxLat} ms` : '—' },
      { label: '预警阈值', value: '500 ms' }
    ]
  };
});

const chartAriaLabel = computed(
  () => `${stats.value.titleLabel} ${stats.value.headline}，共 ${props.series.length} 个时间桶`
);

function buildOption(): ECOption {
  const dark = themeStore.darkMode;
  const list = props.series || [];
  const xLabels = list.map(p => p.time);
  const axisLabelColor = dark ? '#8c8c95' : '#66666d';
  const splitLineColor = dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.065)';
  const accent = dark ? '#5b82ff' : '#0E42D2';
  const accentSoft = dark ? 'rgba(91,130,255,0.26)' : 'rgba(14,66,210,0.18)';
  const warn = dark ? '#f59e0b' : '#D25F00';
  const warnSoft = dark ? 'rgba(245,158,11,0.28)' : 'rgba(210,95,0,0.18)';
  const prevStroke = dark ? 'rgba(255,255,255,0.32)' : 'rgba(23,23,26,0.28)';

  const unit = activeMetric.value === 'latencyMs' ? 'ms' : '行';
  const rawValues: number[] = [];
  for (const p of list) {
    if (activeMetric.value === 'deltaRows') {
      rawValues.push(Number(p.deltaRows || 0), Number(p.prevDeltaRows || 0));
    } else if (activeMetric.value === 'backlogRows') {
      rawValues.push(Number(p.backlogRows || 0));
    } else if (p.latencyMs !== null && p.latencyMs !== undefined) {
      rawValues.push(Number(p.latencyMs));
    }
  }
  const maxVal = rawValues.length ? Math.max(...rawValues) : 0;
  const { max: yMax, interval: yInterval } = computeNiceAxis(maxVal, 4);

  const tooltip: ECOption['tooltip'] = {
    trigger: 'axis',
    backgroundColor: '#1f2530',
    borderWidth: 0,
    padding: [10, 12],
    textStyle: { color: '#f8fafc', fontSize: 12 },
    axisPointer: {
      type: 'line',
      lineStyle: { color: dark ? 'rgba(255,255,255,0.2)' : 'rgba(15,23,42,0.18)', width: 1, type: 'solid' }
    },
    formatter: (params: unknown) => {
      const items = Array.isArray(params) ? params : [params];
      const first = items[0] as { dataIndex?: number } | undefined;
      const idx = first?.dataIndex ?? 0;
      const pt = list[idx];
      if (!pt) return '';
      const partialTag = pt.isPartial ? ' · 进行中' : '';
      if (activeMetric.value === 'deltaRows') {
        const cur = Number(pt.deltaRows || 0);
        const prev = Number(pt.prevDeltaRows || 0);
        return `
          <div style="font-variant-numeric:tabular-nums">
            <div style="font-size:17px;font-weight:600;line-height:1.2">${cur.toLocaleString()} 行</div>
            <div style="margin-top:3px;color:#94a3b8;font-size:11.5px">${pt.time}${partialTag}</div>
            <div style="margin-top:6px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.12);color:#cbd5e1;font-size:11.5px">
              ${prevRangeLabel.value}：${prev.toLocaleString()} 行
            </div>
          </div>`;
      }
      if (activeMetric.value === 'backlogRows') {
        const cur = Number(pt.backlogRows || 0);
        return `
          <div style="font-variant-numeric:tabular-nums">
            <div style="font-size:17px;font-weight:600;line-height:1.2">${cur.toLocaleString()} 行</div>
            <div style="margin-top:3px;color:#94a3b8;font-size:11.5px">${pt.time} 积压量${partialTag}</div>
          </div>`;
      }
      const lat = pt.latencyMs;
      return `
        <div style="font-variant-numeric:tabular-nums">
          <div style="font-size:17px;font-weight:600;line-height:1.2">${lat !== null && lat !== undefined ? `${lat} ms` : '无采样'}</div>
          <div style="margin-top:3px;color:#94a3b8;font-size:11.5px">${pt.time} 平均探活耗时${partialTag}</div>
        </div>`;
    }
  };

  let seriesConfig: ECOption['series'];
  if (activeMetric.value === 'deltaRows') {
    seriesConfig = [
      {
        name: rangeLabel.value,
        type: 'bar',
        barMaxWidth: 32,
        data: list.map(p => ({
          value: Number(p.deltaRows || 0),
          itemStyle: p.isPartial
            ? {
                color: dark ? 'rgba(91,130,255,0.10)' : 'rgba(14,66,210,0.08)',
                borderColor: accent,
                borderWidth: 1.2,
                borderType: 'dashed',
                borderRadius: [5, 5, 0, 0]
              }
            : {
                color: accentSoft,
                borderColor: accent,
                borderWidth: 1.5,
                borderRadius: [5, 5, 0, 0]
              }
        }))
      },
      {
        name: prevRangeLabel.value,
        type: 'line',
        symbol: 'none',
        smooth: false,
        lineStyle: { color: prevStroke, width: 1.5, type: 'dashed' },
        itemStyle: { color: prevStroke },
        data: list.map(p => Number(p.prevDeltaRows || 0))
      }
    ];
  } else if (activeMetric.value === 'backlogRows') {
    seriesConfig = [
      {
        name: '积压量',
        type: 'bar',
        barMaxWidth: 32,
        data: list.map(p => {
          const v = Number(p.backlogRows || 0);
          const hot = v >= 1000;
          return {
            value: v,
            itemStyle: {
              color: hot ? warnSoft : accentSoft,
              borderColor: hot ? warn : accent,
              borderWidth: 1.4,
              borderType: p.isPartial ? 'dashed' : 'solid',
              borderRadius: [5, 5, 0, 0]
            }
          };
        })
      }
    ];
  } else {
    seriesConfig = [
      {
        name: '探活延迟',
        type: 'line',
        smooth: 0.25,
        showSymbol: false,
        symbolSize: 6,
        connectNulls: true,
        lineStyle: { color: accent, width: 2 },
        itemStyle: { color: accent },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: dark ? 'rgba(91,130,255,0.18)' : 'rgba(14,66,210,0.14)' },
              { offset: 1, color: 'rgba(14,66,210,0)' }
            ]
          }
        },
        data: list.map(p => (p.latencyMs !== null && p.latencyMs !== undefined ? Number(p.latencyMs) : null))
      }
    ];
  }

  return {
    animationDuration: 260,
    tooltip,
    grid: { left: 10, right: 44, top: 14, bottom: 24, containLabel: false },
    xAxis: {
      type: 'category',
      data: xLabels,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: axisLabelColor,
        fontSize: 11,
        interval: xLabels.length > 8 ? Math.floor(xLabels.length / 6) : 0
      }
    },
    yAxis: {
      type: 'value',
      position: 'right',
      min: 0,
      max: yMax,
      interval: yInterval,
      splitLine: { lineStyle: { color: splitLineColor } },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: axisLabelColor,
        fontSize: 11,
        formatter: (val: number) => `${formatCompact(val)}${val === 0 ? '' : unit === 'ms' ? 'ms' : ''}`
      }
    },
    series: seriesConfig
  };
}

const { domRef, updateOptions } = useEcharts(buildOption);

watch(
  () => [props.series, props.range, activeMetric.value, themeStore.darkMode],
  () => {
    updateOptions(() => buildOption());
  },
  { deep: true }
);
</script>

<template>
  <section
    class="flex flex-col rd-12px border border-slate-900/[0.08] bg-white p-16px shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/[0.09] dark:bg-[#1c1c1c]"
  >
    <div class="mb-10px flex flex-wrap items-start justify-between gap-10px">
      <div>
        <div class="text-12px text-slate-500 dark:text-slate-400">{{ stats.titleLabel }}</div>
        <div
          class="mt-2px text-22px text-slate-900 font-600 leading-tight tracking-tight tabular-nums dark:text-slate-50"
        >
          {{ stats.headline }}
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-10px">
        <div
          v-if="activeMetric === 'deltaRows'"
          class="hidden items-center gap-10px text-11.5px text-slate-500 sm:inline-flex dark:text-slate-400"
        >
          <span class="inline-flex items-center gap-5px">
            <i class="h-8px w-8px inline-block rd-2px border border-[#0E42D2] bg-[#0E42D2]/20" />
            {{ rangeLabel }}
          </span>
          <span class="inline-flex items-center gap-5px">
            <i class="w-12px inline-block border-t-1.5px border-slate-400 border-dashed" />
            {{ prevRangeLabel }}
          </span>
        </div>

        <div
          class="inline-flex rd-8px bg-slate-900/[0.045] p-2px dark:bg-white/[0.06]"
          role="tablist"
          aria-label="趋势指标切换"
        >
          <button
            v-for="tab in metricTabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="activeMetric === tab.key"
            class="cursor-pointer truncate border-0 rd-6px px-10px py-4px text-12px transition-colors"
            :class="
              activeMetric === tab.key
                ? 'bg-white text-slate-900 font-500 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#2a2c34] dark:text-slate-100'
                : 'bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="activeMetric = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>
    </div>

    <div ref="domRef" class="h-220px w-full touch-pan-y" role="img" :aria-label="chartAriaLabel" />

    <div
      class="mt-8px flex flex-wrap items-center gap-16px border-t border-slate-900/[0.06] pt-8px text-12px dark:border-white/[0.07]"
    >
      <div v-for="chip in stats.chips" :key="chip.label" class="inline-flex items-baseline gap-6px">
        <span class="text-slate-400">{{ chip.label }}</span>
        <span class="text-slate-700 font-500 tabular-nums dark:text-slate-200">{{ chip.value }}</span>
      </div>
    </div>
  </section>
</template>
