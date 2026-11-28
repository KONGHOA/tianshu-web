<script setup lang="ts">
import { computed } from 'vue';
import { useAppStore } from '@/store/modules/app';

defineOptions({
  name: 'GlobalMetrics'
});

const appStore = useAppStore();
const gap = computed(() => (appStore.isMobile ? 0 : 16));

interface MetricItem {
  id: string;
  title: string;
  value: number;
  unit: string;
  trend: string;
  trendLabel: string;
  accent: string;
  accentEnd: string;
  icon: string;
  spark: string;
}

const metrics: MetricItem[] = [
  {
    id: 'total-asset',
    title: '数据总资产',
    value: 125,
    unit: 'PB',
    trend: '+6.4%',
    trendLabel: '月环比增长',
    accent: '#2563EB',
    accentEnd: '#38BDF8',
    icon: 'ph:database-duotone',
    spark: 'M 2 22 C 16 20 24 15 38 14 C 52 13 62 7 78 4'
  },
  {
    id: 'today-ingest',
    title: '今日接入量',
    value: 368294,
    unit: '条',
    trend: '+12.8%',
    trendLabel: '实时流 99.6%',
    accent: '#10B981',
    accentEnd: '#34D399',
    icon: 'ph:arrows-down-up-duotone',
    spark: 'M 2 20 C 14 14 26 18 40 11 C 54 4 64 10 78 3'
  },
  {
    id: 'quality-score',
    title: '数据质量健康分',
    value: 98,
    unit: '分',
    trend: '+1.2分',
    trendLabel: '核查规则 312 项',
    accent: '#F59E0B',
    accentEnd: '#FBBF24',
    icon: 'ph:shield-check-duotone',
    spark: 'M 2 18 C 18 16 30 12 46 11 C 60 10 68 6 78 5'
  },
  {
    id: 'service-calls',
    title: '服务调用总数',
    value: 1948520,
    unit: '次',
    trend: '+18.5%',
    trendLabel: '开放接口 86 个',
    accent: '#06B6D4',
    accentEnd: '#22D3EE',
    icon: 'ph:activity-duotone',
    spark: 'M 2 21 C 16 19 28 11 42 13 C 56 15 66 6 78 2'
  }
];
</script>

<template>
  <NGrid :x-gap="gap" :y-gap="16" responsive="screen" item-responsive>
    <NGi v-for="item in metrics" :key="item.id" span="24 s:12 m:6">
      <div
        class="metric-card group relative overflow-hidden rd-12px border border-slate-200/75 bg-white p-18px shadow-xs transition-all duration-300 dark:border-white/8 dark:bg-[#1c1c1e] hover:shadow-md hover:-translate-y-2px"
      >
        <!-- 右上柔光装饰弧 -->
        <div
          class="pointer-events-none absolute right-0 top-0 h-26 w-26 translate-x-1/3 rd-full opacity-12 transition-opacity duration-300 -translate-y-1/3 group-hover:opacity-20"
          :style="{ background: `linear-gradient(135deg, ${item.accent} 0%, ${item.accentEnd} 100%)` }"
        ></div>

        <div class="relative z-1 flex items-start justify-between gap-12px">
          <div class="min-w-0 flex-1">
            <div class="text-13px text-slate-500 font-500 dark:text-slate-400">{{ item.title }}</div>
            <div class="mt-8px flex items-baseline gap-6px">
              <CountTo
                :start-value="0"
                :end-value="item.value"
                class="text-28px font-700 leading-none tracking-tight tabular-nums"
                :style="{ color: item.accent }"
              />
              <span class="text-13px text-slate-500 font-500 dark:text-slate-400">{{ item.unit }}</span>
            </div>
          </div>

          <div
            class="flex-center h-42px w-42px shrink-0 rd-10px"
            :style="{ background: `linear-gradient(135deg, ${item.accent}1f 0%, ${item.accentEnd}28 100%)` }"
          >
            <SvgIcon :icon="item.icon" class="text-22px" :style="{ color: item.accent }" />
          </div>
        </div>

        <div
          class="relative z-1 mt-12px flex items-center justify-between gap-8px border-t border-slate-100 pt-10px dark:border-white/6"
        >
          <div class="flex items-center gap-6px text-12px">
            <span
              class="rd-full px-7px py-1px font-600"
              :style="{ backgroundColor: `${item.accent}18`, color: item.accent }"
            >
              {{ item.trend }}
            </span>
            <span class="truncate text-slate-400 dark:text-slate-400/85">{{ item.trendLabel }}</span>
          </div>

          <svg viewBox="0 0 80 26" class="h-22px w-68px shrink-0 overflow-visible">
            <path
              :d="item.spark"
              fill="none"
              :stroke="item.accent"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-opacity="0.82"
            />
          </svg>
        </div>
      </div>
    </NGi>
  </NGrid>
</template>

<style scoped></style>
