<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAppStore } from '@/store/modules/app';

defineOptions({
  name: 'GlobalMetrics'
});

const props = defineProps<{
  metrics: Api.HomeDashboard.GlobalMetricsData | null;
}>();

const router = useRouter();
const appStore = useAppStore();
const gap = computed(() => (appStore.isMobile ? 0 : 16));

interface MetricCard {
  id: string;
  title: string;
  displayVal: string;
  unit: string;
  badge: string;
  subLabel: string;
  accent: string;
  accentEnd: string;
  icon: string;
  route: string;
  spark: string;
}

function formatBytes(bytes: number): { val: string; unit: string } {
  if (!bytes || bytes <= 0) return { val: '0', unit: 'MB' };
  const tb = bytes / 1024 ** 4;
  if (tb >= 1) return { val: tb.toFixed(2), unit: 'TB' };
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return { val: gb.toFixed(2), unit: 'GB' };
  const mb = bytes / 1024 ** 2;
  if (mb >= 0.01) return { val: mb.toFixed(2), unit: 'MB' };
  return { val: (bytes / 1024).toFixed(1), unit: 'KB' };
}

function formatNum(val: number): string {
  if (val >= 100_000_000) return `${(val / 100_000_000).toFixed(2)}亿`;
  if (val >= 10_000) return `${(val / 10_000).toFixed(1)}万`;
  return val.toLocaleString();
}

const cards = computed<MetricCard[]>(() => {
  const m = props.metrics;
  const cap = formatBytes(m?.totalStorageBytes || 0);
  const totalTables = m ? m.totalTables : null;
  const ingestVal = m ? (m.todayIngestRows > 0 ? m.todayIngestRows : m.totalIngestWriteRows) : null;
  const ingestTitle = m && m.todayIngestRows > 0 ? '今日接入写入' : '累计接入写入';
  const healthVal = m?.healthScore != null ? Number(m.healthScore).toFixed(1) : '—';

  return [
    {
      id: 'total-asset',
      title: '纳管数据资产',
      displayVal: totalTables != null ? totalTables.toLocaleString() : '—',
      unit: '张表',
      badge: m ? `${cap.val} ${cap.unit}` : '—',
      subLabel: m ? `${formatNum(m.totalRows)} 行 · 编目 ${m.catalogCount}` : '加载中',
      accent: '#2563EB',
      accentEnd: '#38BDF8',
      icon: 'ph:database-duotone',
      route: '/metadata/catalog',
      spark: 'M 2 22 C 16 20 24 15 38 14 C 52 13 62 7 78 4'
    },
    {
      id: 'today-ingest',
      title: ingestTitle,
      displayVal: ingestVal != null ? formatNum(ingestVal) : '—',
      unit: '条',
      badge: m?.reconcilePassRate != null ? `对账 ${m.reconcilePassRate}%` : '暂无对账',
      subLabel: m?.ingestSuccessRate != null ? `近30日成功率 ${m.ingestSuccessRate}%` : '等待任务运行',
      accent: '#10B981',
      accentEnd: '#34D399',
      icon: 'ph:arrows-down-up-duotone',
      route: '/integration/job',
      spark: 'M 2 20 C 14 14 26 18 40 11 C 54 4 64 10 78 3'
    },
    {
      id: 'health-score',
      title: '五维治理健康分',
      displayVal: healthVal,
      unit: m?.healthScore != null ? '分' : '',
      badge: m?.dcmmLabel || '待评估',
      subLabel: m ? `规则 ${m.dqcRuleCount} 条 · 工单 ${m.openIncidentCount}` : '加载中',
      accent: m && m.healthScore != null && m.healthScore < 75 ? '#D97706' : '#2563EB',
      accentEnd: '#60A5FA',
      icon: 'ph:shield-check-duotone',
      route: '/governance/overview',
      spark: 'M 2 18 C 18 16 30 12 46 11 C 60 10 68 6 78 5'
    },
    {
      id: 'service-calls',
      title: '开放服务调用总数',
      displayVal: m ? formatNum(m.totalServiceCalls) : '—',
      unit: '次',
      badge: m?.serviceSuccessRate != null ? `可用率 ${m.serviceSuccessRate}%` : '暂无调用',
      subLabel: m ? `已发布接口 ${m.publishedServices} 个 · 今日 ${m.todayServiceCalls}` : '加载中',
      accent: '#06B6D4',
      accentEnd: '#22D3EE',
      icon: 'ph:activity-duotone',
      route: '/service/develop',
      spark: 'M 2 21 C 16 19 28 11 42 13 C 56 15 66 6 78 2'
    }
  ];
});
</script>

<template>
  <NGrid :x-gap="gap" :y-gap="16" responsive="screen" item-responsive>
    <NGi v-for="item in cards" :key="item.id" span="24 s:12 m:6">
      <div
        class="metric-card group relative cursor-pointer overflow-hidden rd-12px border border-slate-200/75 bg-white p-18px shadow-xs transition-all duration-300 dark:border-white/8 dark:bg-[#1c1c1e] hover:shadow-md hover:-translate-y-2px"
        @click="router.push(item.route)"
      >
        <div
          class="pointer-events-none absolute right-0 top-0 h-26 w-26 translate-x-1/3 rd-full opacity-12 transition-opacity duration-300 -translate-y-1/3 group-hover:opacity-20"
          :style="{ background: `linear-gradient(135deg, ${item.accent} 0%, ${item.accentEnd} 100%)` }"
        ></div>

        <div class="relative z-1 flex items-start justify-between gap-12px">
          <div class="min-w-0 flex-1">
            <div class="text-13px text-slate-500 font-500 dark:text-slate-400">{{ item.title }}</div>
            <div class="mt-8px flex items-baseline gap-6px">
              <span class="text-28px font-700 leading-none tracking-tight tabular-nums" :style="{ color: item.accent }">
                {{ item.displayVal }}
              </span>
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
          <div class="min-w-0 flex items-center gap-6px text-12px">
            <span
              class="shrink-0 rd-full px-7px py-1px font-600 tabular-nums"
              :style="{ backgroundColor: `${item.accent}18`, color: item.accent }"
            >
              {{ item.badge }}
            </span>
            <span class="truncate text-slate-400 tabular-nums dark:text-slate-400/85">{{ item.subLabel }}</span>
          </div>

          <svg viewBox="0 0 80 26" class="h-22px w-62px shrink-0 overflow-visible">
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
