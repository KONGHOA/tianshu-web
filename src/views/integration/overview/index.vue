<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NSkeleton, NTooltip } from 'naive-ui';
import {
  fetchExportIntAppendixA,
  fetchHandleIntAlertEvent,
  fetchIntOverview,
  fetchIntRerunInstance,
  fetchResendIntReconcileBill,
  fetchRunIntProbeNow
} from '@/service/api/integration';
import { fetchTestMonitorEngine } from '@/service/api/monitor/engine';
import { useAuth } from '@/hooks/business/auth';
import OverviewAppendixDrawer from '../components/overview-appendix-drawer.vue';
import OverviewTrendChart from '../components/overview-trend-chart.vue';
import OverviewUptimeBars from '../components/overview-uptime-bars.vue';
import IntTermHelp from '../components/int-term-help.vue';

defineOptions({ name: 'IntegrationOverview' });

const router = useRouter();
const { hasAuth } = useAuth();
const canViewEngineMonitor = computed(() => hasAuth('monitor:engine:list') || hasAuth('integration:cluster:manage'));
const canProbeEngine = computed(
  () => hasAuth('monitor:engine:probe') || hasAuth('monitor:engine:manage') || hasAuth('integration:cluster:manage')
);
const canIntOpsAlert = computed(() => hasAuth('integration:ops:alert'));
const canIntOpsControl = computed(() => hasAuth('integration:ops:control'));
const canIntReconcileWriteOff = computed(
  () => hasAuth('integration:reconcile:writeoff') || hasAuth('governance:reconcile:writeoff')
);

function canExecuteAttentionAction(actionType?: string): boolean {
  if (actionType === 'RERUN_INSTANCE') return canIntOpsControl.value;
  if (actionType === 'RESEND_BILL') return canIntReconcileWriteOff.value;
  if (actionType === 'RESOLVE_ALERT' || actionType === 'PROBE_NOW') return canIntOpsAlert.value;
  return true;
}

const activeRange = ref<Api.Integration.OverviewRange>('today');
const loading = ref(false);
const probing = ref(false);
const exporting = ref(false);
const fetchError = ref('');
const showAppendixDrawer = ref(false);
const actingItemId = ref<string | null>(null);
const testingClusterId = ref<CommonType.IdType | null>(null);
const overview = ref<Api.Integration.OverviewDashboard | null>(null);
const nowTick = ref(Date.now());

let requestSeq = 0;
let tickTimer: ReturnType<typeof setInterval> | null = null;

const rangeOptions: Array<{ value: Api.Integration.OverviewRange; label: string }> = [
  { value: 'today', label: '今日' },
  { value: '6h', label: '近 6h' },
  { value: '1h', label: '近 1h' }
];

const kpi = computed(() => overview.value?.kpi);
const attentionItems = computed(() => overview.value?.attentionItems || []);
const channelUptime = computed(() => overview.value?.channelUptime || []);
const clusters = computed(() => overview.value?.clusters || []);
const pipelineNodes = computed(() => overview.value?.pipelineNodes || []);
const heartbeatSeries = computed(() => overview.value?.heartbeatSeries || []);
const topJobs = computed(() => overview.value?.topJobs || []);
const appendixRows = computed(() => overview.value?.appendixAKpis || []);

const isEmptyAccount = computed(() => Boolean(kpi.value && Number(kpi.value.totalJobs || 0) === 0));
const isStale = computed(() => Boolean(overview.value && loading.value));

const freshnessLabel = computed(() => {
  const ts = overview.value?.generatedEpochMs;
  if (!ts) return '未刷新';
  const sec = Math.max(0, Math.floor((nowTick.value - ts) / 1000));
  if (sec < 30) return '刚更新';
  if (sec < 60) return `${sec} 秒前`;
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min} 分钟前` : `${Math.floor(min / 60)} 小时前`;
});

/** 昨日同时段同比（基数 < 5 仅灰字展示原值，杜绝小基数红字 -100%） */
const writeDelta = computed(() => {
  const cur = Number(kpi.value?.todayWriteRows ?? 0);
  const prev = Number(kpi.value?.yesterdaySameTimeWriteRows ?? 0);
  if (prev === 0 && cur === 0) return { text: '—', tone: 'muted' as const };
  if (prev === 0 && cur > 0) return { text: '昨日 0', tone: 'muted' as const };
  if (prev < 5) return { text: `昨日 ${prev.toLocaleString()}`, tone: 'muted' as const };
  const pct = ((cur - prev) / prev) * 100;
  const rounded = Math.round(pct);
  if (rounded === 0) return { text: '±0% 较昨日', tone: 'muted' as const };
  if (Math.abs(pct) > 999) {
    return { text: pct > 0 ? '10×+ 较昨日' : '−99% 较昨日', tone: pct > 0 ? ('up' as const) : ('down' as const) };
  }
  return {
    text: `${pct > 0 ? '▲' : '▼'} ${Math.abs(rounded)}% 较昨日`,
    tone: pct > 0 ? ('up' as const) : ('down' as const)
  };
});

const successRateDisplay = computed(() => {
  const finished = Number(kpi.value?.finishedInstances ?? 0);
  if (finished === 0) return { value: '—', badge: '未运行', tone: 'muted' as const };
  const rate = Number(kpi.value?.todaySuccessRate ?? 0);
  const failed = Number(kpi.value?.failedInstances ?? 0);
  return {
    value: `${rate >= 100 ? '100' : rate.toFixed(1)}%`,
    badge: failed > 0 ? `▲ 失败 ${failed}` : '目标 ≥99.9%',
    tone: failed > 0 ? ('down' as const) : ('muted' as const)
  };
});

const reconcileRateDisplay = computed(() => {
  const reconciled = Number(kpi.value?.reconciledBills ?? 0);
  const failed = Number(kpi.value?.failedBills ?? 0);
  const unreconciled = Number(kpi.value?.unreconciledBills ?? 0);
  if (reconciled === 0) {
    return {
      value: '—',
      badge: unreconciled > 0 ? `待核 ${unreconciled}` : '暂无已核',
      tone: 'muted' as const
    };
  }
  const rate = Number(kpi.value?.reconcilePassRate ?? 0);
  return {
    value: `${rate >= 100 ? '100' : rate.toFixed(1)}%`,
    badge: failed > 0 ? `▲ 失败 ${failed}` : unreconciled > 0 ? `待核 ${unreconciled}` : `已核 ${reconciled}`,
    tone: failed > 0 ? ('down' as const) : ('muted' as const)
  };
});

const channelOnlineDisplay = computed(() => {
  const online = Number(kpi.value?.onlineChannels ?? 0);
  const total = Number(kpi.value?.totalChannels ?? 0);
  const down = Math.max(0, total - online);
  const p75 = kpi.value?.p75ProbeLatencyMs;
  if (total === 0) return { value: '—', badge: '未配置', tone: 'muted' as const };
  return {
    value: `${online} / ${total}`,
    badge: down > 0 ? `▲ ${down} 异常` : p75 !== null && p75 !== undefined ? `P75 ${p75} ms` : '待探活',
    tone: down > 0 ? ('down' as const) : ('muted' as const)
  };
});

const attentionBreakdown = computed(() => {
  const counts = new Map<string, number>();
  for (const item of attentionItems.value) {
    counts.set(item.badge, (counts.get(item.badge) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([label, count]) => `${count} ${label}`);
});

const maxTopJobRows = computed(() => Math.max(1, ...topJobs.value.map(j => Number(j.todayRows || 0))));

const appendixPct = computed(() => {
  const total = Number(kpi.value?.appendixTotalCount ?? 0);
  const ok = Number(kpi.value?.appendixCompliantCount ?? 0);
  return total > 0 ? Math.round((ok * 100) / total) : 0;
});

function formatShare(pct: number) {
  if (!pct || pct <= 0) return '—';
  if (pct < 0.1) return '<0.1%';
  return pct < 1 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
}

function shortTime(ts?: string) {
  if (!ts) return '';
  return ts.length >= 16 ? ts.slice(11, 16) : ts;
}

function severityPillClass(sev: string) {
  if (sev === 'P0') return 'bg-[#CB2634]/12 text-[#CB2634] font-600 dark:bg-rose-500/20 dark:text-rose-300';
  if (sev === 'P1') return 'bg-[#D25F00]/12 text-[#D25F00] font-600 dark:bg-amber-500/20 dark:text-amber-300';
  return 'bg-slate-900/[0.06] text-slate-600 font-500 dark:bg-white/[0.08] dark:text-slate-300';
}

function actionLabel(type: string) {
  switch (type) {
    case 'RERUN_INSTANCE':
      return '重跑';
    case 'RESEND_BILL':
      return '补采';
    case 'TEST_CLUSTER':
    case 'PROBE_NOW':
      return '探活';
    case 'OPEN_GATE':
      return '去放行';
    case 'RESOLVE_ALERT':
      return '闭环';
    default:
      return '查看';
  }
}

function pipelineNodeClass(level: string) {
  if (level === 'RED') {
    return 'border-[#CB2634]/45 bg-[#CB2634]/[0.07] text-[#CB2634] dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300';
  }
  if (level === 'ORANGE') {
    return 'border-[#D25F00]/40 bg-[#D25F00]/[0.07] text-[#D25F00] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300';
  }
  return 'border-slate-900/[0.07] bg-slate-900/[0.02] text-slate-600 hover:border-slate-900/[0.14] dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-300';
}

async function loadOverview(range: Api.Integration.OverviewRange = activeRange.value) {
  const seq = ++requestSeq;
  loading.value = true;
  fetchError.value = '';
  try {
    const { data, error } = await fetchIntOverview(range);
    if (seq !== requestSeq) return;
    if (!error && data) {
      overview.value = data;
      nowTick.value = Date.now();
    } else {
      fetchError.value = '态势数据刷新失败，当前保留上次加载结果';
    }
  } catch {
    if (seq === requestSeq) {
      fetchError.value = '态势数据刷新失败，当前保留上次加载结果';
    }
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
    }
  }
}

function handleRangeChange(nextRange: Api.Integration.OverviewRange) {
  if (activeRange.value === nextRange) return;
  activeRange.value = nextRange;
  loadOverview(nextRange);
}

async function handleQuickProbe() {
  probing.value = true;
  try {
    const { error } = await fetchRunIntProbeNow();
    if (!error) {
      window.$message?.success('全链路通道探活已更新');
      await loadOverview();
    }
  } finally {
    probing.value = false;
  }
}

async function handleTestCluster(clusterId: CommonType.IdType) {
  if (!canProbeEngine.value) {
    window.$message?.warning('仅平台管理员可执行引擎集群探活');
    return;
  }
  testingClusterId.value = clusterId;
  try {
    const { error } = await fetchTestMonitorEngine(clusterId);
    if (!error) {
      window.$message?.success('引擎集群探活完成');
      await loadOverview();
    }
  } finally {
    testingClusterId.value = null;
  }
}

async function handleAttentionAction(item: Api.Integration.OverviewAttentionItem) {
  if (item.actionType === 'OPEN_GATE') {
    router.push({ path: '/ops/alerts', query: { tab: 'gates' } });
    return;
  }
  if (item.actionType === 'OPEN_JOB') {
    router.push(
      item.jobId ? { path: '/integration/canvas', query: { jobId: String(item.jobId) } } : '/integration/jobs'
    );
    return;
  }
  actingItemId.value = item.id;
  try {
    if (item.actionType === 'RERUN_INSTANCE' && item.refId) {
      const { error } = await fetchIntRerunInstance(item.refId, false);
      if (!error) {
        window.$message?.success(`已触发重跑：${item.targetName}`);
        await loadOverview();
      }
    } else if (item.actionType === 'RESEND_BILL' && item.refId) {
      const { error } = await fetchResendIntReconcileBill(item.refId, '接入总览快速补采');
      if (!error) {
        window.$message?.success(`已发起补采：${item.targetName}`);
        await loadOverview();
      }
    } else if (item.actionType === 'TEST_CLUSTER' && item.refId) {
      if (!canProbeEngine.value) {
        window.$message?.warning('引擎集群探活需管理员权限，请联系平台管理员');
        return;
      }
      const { error } = await fetchTestMonitorEngine(item.refId);
      if (!error) {
        window.$message?.success(`集群探活完成：${item.targetName}`);
        await loadOverview();
      }
    } else if (item.actionType === 'PROBE_NOW') {
      const { error } = await fetchRunIntProbeNow();
      if (!error) {
        window.$message?.success('数据源通道已重新探活');
        await loadOverview();
      }
    } else if (item.actionType === 'RESOLVE_ALERT' && item.refId) {
      const { error } = await fetchHandleIntAlertEvent(item.refId, 'RESOLVED', '总览快速闭环');
      if (!error) {
        window.$message?.success(`告警已闭环：${item.targetName}`);
        await loadOverview();
      }
    }
  } finally {
    actingItemId.value = null;
  }
}

function handleAttentionSecondary(item: Api.Integration.OverviewAttentionItem) {
  if (item.category === 'RECONCILE_FAILED') {
    router.push({ path: '/governance/reconcile', query: { domain: 'INTEGRATION' } });
  } else if (item.jobId) {
    router.push({ path: '/integration/canvas', query: { jobId: String(item.jobId) } });
  } else {
    router.push({ path: '/ops/instances', query: { domain: 'INTEGRATION' } });
  }
}

function handlePipelineClick(node: Api.Integration.OverviewPipelineNode) {
  if (node.seq === 2) router.push({ path: '/ops/alerts', query: { tab: 'gates' } });
  else if (node.seq === 8) router.push({ path: '/governance/reconcile', query: { domain: 'INTEGRATION' } });
  else if (node.seq === 1) router.push('/metadata/datasource');
  else router.push('/integration/jobs');
}

async function handleExportAppendixA(format: 'xlsx' | 'csv') {
  exporting.value = true;
  try {
    const { data, error } = await fetchExportIntAppendixA(format);
    if (!error && data) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tianshu_integration_kpi_25_${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      window.$message?.success(`已导出数据接入运行考核指标（.${format}）`);
    }
  } finally {
    exporting.value = false;
  }
}

onMounted(() => {
  loadOverview();
  tickTimer = setInterval(() => {
    nowTick.value = Date.now();
  }, 15_000);
});

onBeforeUnmount(() => {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
});
</script>

<template>
  <div class="h-full w-full overflow-auto p-12px">
    <div class="w-full flex flex-col gap-12px">
      <!-- 顶部精简工具栏（零宣传副标题、零重复侧栏导航） -->
      <header class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-10px">
          <h1 class="m-0 text-17px text-slate-900 font-600 tracking-tight dark:text-slate-100">接入总览</h1>
          <NTooltip placement="bottom">
            <template #trigger>
              <span
                class="inline-flex items-center gap-6px rd-full border border-slate-900/[0.08] bg-white px-9px py-3px text-12px text-slate-600 tabular-nums dark:border-white/[0.1] dark:bg-[#1c1c1c] dark:text-slate-300"
              >
                <span class="h-6px w-6px rd-full bg-[#12a150]" :class="{ 'animate-pulse': loading || probing }" />
                <span>{{ freshnessLabel }}</span>
              </span>
            </template>
            <div class="text-12px tabular-nums">
              <div>采样时刻：{{ overview?.generatedAt || '—' }}</div>
              <div class="mt-2px opacity-80">自动巡检：通道 1 分钟探活 · 心跳 5 分钟采集</div>
            </div>
          </NTooltip>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <div
            class="inline-flex rd-8px border border-slate-900/[0.08] bg-white p-2px dark:border-white/[0.1] dark:bg-[#1c1c1c]"
            role="tablist"
            aria-label="统计时间窗口"
          >
            <button
              v-for="opt in rangeOptions"
              :key="opt.value"
              type="button"
              role="tab"
              :aria-selected="activeRange === opt.value"
              class="cursor-pointer border-0 rd-6px px-10px py-4px text-12px transition-colors"
              :class="
                activeRange === opt.value
                  ? 'bg-[#0E42D2]/10 text-[#0E42D2] font-600 dark:bg-blue-500/20 dark:text-blue-300'
                  : 'bg-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              "
              @click="handleRangeChange(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>

          <NButton size="small" secondary :loading="loading" @click="loadOverview()">刷新</NButton>
          <NButton v-if="canIntOpsAlert" size="small" type="primary" :loading="probing" @click="handleQuickProbe">
            立即探活
          </NButton>
        </div>
      </header>

      <!-- 页级单一错误条（刷新失败时保留旧数，不清空归零） -->
      <div
        v-if="fetchError"
        role="alert"
        class="flex flex-wrap items-center justify-between gap-8px rd-10px border border-[#CB2634]/30 bg-[#CB2634]/[0.06] px-14px py-8px text-12.5px text-[#CB2634] dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
      >
        <span>▲ {{ fetchError }}</span>
        <NButton size="tiny" type="error" secondary @click="loadOverview()">重试</NButton>
      </div>

      <!-- 首次加载等高骨架屏 -->
      <template v-if="!overview && loading">
        <NSkeleton height="44px" :sharp="false" />
        <NSkeleton height="88px" :sharp="false" />
        <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
          <NSkeleton class="lg:col-span-6" height="270px" :sharp="false" />
          <NSkeleton class="lg:col-span-6" height="270px" :sharp="false" />
        </div>
        <NSkeleton height="56px" :sharp="false" />
      </template>

      <!-- 真实内容区（切换窗口刷新时柔和降透明度，绝不闪零） -->
      <div
        v-else-if="overview"
        class="flex flex-col gap-12px transition-opacity duration-200"
        :class="{ 'pointer-events-none opacity-45': isStale }"
      >
        <!-- 1. 全局状态横幅 + GA/DSJ 233 附录 A 25 项达标入口 -->
        <section
          class="flex flex-wrap items-center justify-between gap-10px rd-12px border px-16px py-10px"
          :class="
            isEmptyAccount
              ? 'border-slate-900/[0.08] bg-white dark:border-white/[0.09] dark:bg-[#1c1c1c]'
              : Number(kpi?.attentionP0Count ?? 0) > 0
                ? 'border-[#CB2634]/35 bg-[#CB2634]/[0.05] dark:border-rose-500/35 dark:bg-rose-950/30'
                : Number(kpi?.attentionTotalCount ?? 0) > 0
                  ? 'border-[#D25F00]/35 bg-[#D25F00]/[0.06] dark:border-amber-500/35 dark:bg-amber-950/30'
                  : 'border-[#009A29]/25 bg-white dark:border-emerald-500/25 dark:bg-[#1c1c1c]'
          "
        >
          <div class="flex flex-wrap items-center gap-10px">
            <template v-if="isEmptyAccount">
              <span class="text-13.5px text-slate-800 font-600 dark:text-slate-100">尚未配置同步任务</span>
              <NButton size="tiny" type="primary" @click="router.push('/integration/jobs')">新建同步任务</NButton>
            </template>

            <template v-else-if="Number(kpi?.attentionTotalCount ?? 0) > 0">
              <span
                class="inline-flex items-center gap-6px text-13.5px font-600 tabular-nums"
                :class="
                  Number(kpi?.attentionP0Count ?? 0) > 0
                    ? 'text-[#CB2634] dark:text-rose-300'
                    : 'text-[#D25F00] dark:text-amber-300'
                "
              >
                <span aria-hidden="true">▲</span>
                <span>{{ kpi?.attentionTotalCount }} 项需处置</span>
              </span>
              <span class="hidden text-12px text-slate-500 sm:inline dark:text-slate-400">
                {{ attentionBreakdown.join(' · ') }}
              </span>
            </template>

            <template v-else>
              <span class="inline-flex items-center gap-6px text-13.5px text-[#009A29] font-600 dark:text-emerald-300">
                <span aria-hidden="true">✓</span>
                <span>全链路运行正常</span>
              </span>
              <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
                已发布 {{ kpi?.publishedJobs ?? 0 }} / {{ kpi?.totalJobs ?? 0 }} 项 · 运行中
                {{ kpi?.runningInstances ?? 0 }}
              </span>
            </template>
          </div>

          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-8px border-0 rd-8px bg-slate-900/[0.04] px-10px py-5px text-12px text-slate-700 transition-colors hover:bg-slate-900/[0.08] dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.11]"
            @click="showAppendixDrawer = true"
          >
            <span class="text-slate-500 dark:text-slate-400">运行考核指标</span>
            <span class="font-600 tabular-nums">
              {{ kpi?.appendixCompliantCount ?? 0 }}/{{ kpi?.appendixTotalCount ?? 25 }} 达标
            </span>
            <span
              class="hidden h-5px w-48px overflow-hidden rd-full bg-slate-900/[0.1] sm:inline-block dark:bg-white/[0.14]"
            >
              <span
                class="block h-full rd-full"
                :class="appendixPct >= 100 ? 'bg-[#009A29]' : 'bg-[#D25F00]'"
                :style="{ width: `${appendixPct}%` }"
              />
            </span>
            <span class="text-[#0E42D2] font-500 dark:text-blue-300">查看 / 导出 ▸</span>
          </button>
        </section>

        <!-- 2. 核心 4 枚 KPI（单卡细线分隔、单色 16px 图标、零解释长句、明细全部收进暗色 Tooltip） -->
        <section
          class="grid grid-cols-2 overflow-hidden rd-12px border border-slate-900/[0.08] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:grid-cols-4 divide-x divide-y divide-slate-900/[0.07] lg:divide-y-0 dark:border-white/[0.09] dark:bg-[#1c1c1c] dark:divide-white/[0.08]"
        >
          <!-- KPI 1: 今日有效入库 -->
          <NTooltip placement="bottom">
            <template #trigger>
              <button
                type="button"
                class="cursor-pointer border-0 bg-transparent px-16px py-14px text-left transition-colors hover:bg-slate-900/[0.025] focus-visible:outline-2 focus-visible:outline-[#0E42D2] focus-visible:-outline-offset-2 dark:hover:bg-white/[0.03]"
                @click="router.push('/integration/jobs')"
              >
                <div class="flex items-center justify-between gap-6px text-12.5px text-slate-500 dark:text-slate-400">
                  <span>今日有效入库</span>
                  <svg
                    class="h-16px w-16px shrink-0 opacity-60"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.4"
                  >
                    <ellipse cx="12" cy="5" rx="8" ry="3" />
                    <path d="M20 12c0 1.66-3.58 3-8 3s-8-1.34-8-3" />
                    <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
                  </svg>
                </div>
                <div class="mt-6px flex flex-wrap items-baseline gap-8px">
                  <span
                    class="text-26px text-slate-900 font-600 leading-none tracking-tight tabular-nums dark:text-slate-50"
                  >
                    {{ Number(kpi?.todayWriteRows ?? 0).toLocaleString() }}
                  </span>
                  <span class="text-12px text-slate-400">行</span>
                  <span
                    class="text-12px font-500 tabular-nums"
                    :class="
                      writeDelta.tone === 'up'
                        ? 'text-[#009A29] dark:text-emerald-400'
                        : writeDelta.tone === 'down'
                          ? 'text-[#CB2634] dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    "
                  >
                    {{ writeDelta.text }}
                  </span>
                </div>
              </button>
            </template>
            <div class="text-12px leading-relaxed tabular-nums">
              <div>今日读取：{{ Number(kpi?.todayReadRows ?? 0).toLocaleString() }} 行</div>
              <div>
                今日脏行：{{ Number(kpi?.todayDirtyRows ?? 0).toLocaleString() }} 行 · 积压：{{
                  Number(kpi?.backlogRows ?? 0).toLocaleString()
                }}
                行
              </div>
              <div>昨日同时段入库：{{ Number(kpi?.yesterdaySameTimeWriteRows ?? 0).toLocaleString() }} 行</div>
            </div>
          </NTooltip>

          <!-- KPI 2: 作业执行成功率 -->
          <NTooltip placement="bottom">
            <template #trigger>
              <button
                type="button"
                class="cursor-pointer border-0 bg-transparent px-16px py-14px text-left transition-colors hover:bg-slate-900/[0.025] focus-visible:outline-2 focus-visible:outline-[#0E42D2] focus-visible:-outline-offset-2 dark:hover:bg-white/[0.03]"
                @click="router.push({ path: '/ops/instances', query: { domain: 'INTEGRATION' } })"
              >
                <div class="flex items-center justify-between gap-6px text-12.5px text-slate-500 dark:text-slate-400">
                  <span>作业执行成功率</span>
                  <svg
                    class="h-16px w-16px shrink-0 opacity-60"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.4"
                  >
                    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                  </svg>
                </div>
                <div class="mt-6px flex flex-wrap items-baseline gap-8px">
                  <span
                    class="text-26px text-slate-900 font-600 leading-none tracking-tight tabular-nums dark:text-slate-50"
                  >
                    {{ successRateDisplay.value }}
                  </span>
                  <span
                    class="text-12px tabular-nums"
                    :class="
                      successRateDisplay.tone === 'down'
                        ? 'text-[#CB2634] font-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    "
                  >
                    {{ successRateDisplay.badge }}
                  </span>
                </div>
              </button>
            </template>
            <div class="text-12px leading-relaxed tabular-nums">
              <div>
                今日终态实例：{{ kpi?.finishedInstances ?? 0 }} 次（成功 {{ kpi?.successInstances ?? 0 }} / 失败
                {{ kpi?.failedInstances ?? 0 }}）
              </div>
              <div>
                当前运行中：{{ kpi?.runningInstances ?? 0 }} · 已发布任务：{{ kpi?.publishedJobs ?? 0 }} /
                {{ kpi?.totalJobs ?? 0 }}
              </div>
            </div>
          </NTooltip>

          <!-- KPI 3: 213 对账达标率 -->
          <NTooltip placement="bottom">
            <template #trigger>
              <button
                type="button"
                class="cursor-pointer border-0 bg-transparent px-16px py-14px text-left transition-colors hover:bg-slate-900/[0.025] focus-visible:outline-2 focus-visible:outline-[#0E42D2] focus-visible:-outline-offset-2 dark:hover:bg-white/[0.03]"
                @click="router.push({ path: '/governance/reconcile', query: { domain: 'INTEGRATION' } })"
              >
                <div class="flex items-center justify-between gap-6px text-12.5px text-slate-500 dark:text-slate-400">
                  <IntTermHelp term="reconcile_213" label="数据对账一致率" />
                  <svg
                    class="h-16px w-16px shrink-0 opacity-60"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.4"
                  >
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                </div>
                <div class="mt-6px flex flex-wrap items-baseline gap-8px">
                  <span
                    class="text-26px text-slate-900 font-600 leading-none tracking-tight tabular-nums dark:text-slate-50"
                  >
                    {{ reconcileRateDisplay.value }}
                  </span>
                  <span
                    class="text-12px tabular-nums"
                    :class="
                      reconcileRateDisplay.tone === 'down'
                        ? 'text-[#CB2634] font-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    "
                  >
                    {{ reconcileRateDisplay.badge }}
                  </span>
                </div>
              </button>
            </template>
            <div class="text-12px leading-relaxed tabular-nums">
              <div>
                已销账：{{ overview.reconcileSummary.writtenOffCount }} · 一致：{{
                  overview.reconcileSummary.matchedCount
                }}
                · 失败：{{ overview.reconcileSummary.failedCount }}
              </div>
              <div>
                待对账（未计入分母）：{{ kpi?.unreconciledBills ?? 0 }} · 均耗时：{{
                  overview.reconcileSummary.avgLatencyMs
                }}
                ms
              </div>
            </div>
          </NTooltip>

          <!-- KPI 4: 引擎与通道在线 -->
          <NTooltip placement="bottom">
            <template #trigger>
              <button
                type="button"
                class="cursor-pointer border-0 bg-transparent px-16px py-14px text-left transition-colors hover:bg-slate-900/[0.025] focus-visible:outline-2 focus-visible:outline-[#0E42D2] focus-visible:-outline-offset-2 dark:hover:bg-white/[0.03]"
                @click="
                  canViewEngineMonitor
                    ? router.push('/monitor/engine')
                    : router.push({ path: '/ops/alerts', query: { tab: 'events' } })
                "
              >
                <div class="flex items-center justify-between gap-6px text-12.5px text-slate-500 dark:text-slate-400">
                  <IntTermHelp term="p75_latency" label="引擎与通道在线" />
                  <svg
                    class="h-16px w-16px shrink-0 opacity-60"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.4"
                  >
                    <rect x="2" y="3" width="20" height="7" rx="2" />
                    <rect x="2" y="14" width="20" height="7" rx="2" />
                    <line x1="6" y1="6.5" x2="6.01" y2="6.5" />
                    <line x1="6" y1="17.5" x2="6.01" y2="17.5" />
                  </svg>
                </div>
                <div class="mt-6px flex flex-wrap items-baseline gap-8px">
                  <span
                    class="text-26px text-slate-900 font-600 leading-none tracking-tight tabular-nums dark:text-slate-50"
                  >
                    {{ channelOnlineDisplay.value }}
                  </span>
                  <span
                    class="text-12px tabular-nums"
                    :class="
                      channelOnlineDisplay.tone === 'down'
                        ? 'text-[#CB2634] font-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    "
                  >
                    {{ channelOnlineDisplay.badge }}
                  </span>
                </div>
              </button>
            </template>
            <div class="text-12px leading-relaxed tabular-nums">
              <div>启用集群与数据源共 {{ kpi?.totalChannels ?? 0 }} 路，当前在线 {{ kpi?.onlineChannels ?? 0 }} 路</div>
              <div>
                通道平均延迟：{{ kpi?.avgProbeLatencyMs ?? '—' }} ms · P75：{{ kpi?.p75ProbeLatencyMs ?? '—' }} ms
              </div>
            </div>
          </NTooltip>
        </section>

        <!-- 3. 首屏双栏主监测区：左「需立即处置（原地 1-Click 闭环）」 · 右「引擎与通道 Uptime Bars」 -->
        <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
          <!-- 左栏：需立即处置队列 -->
          <section
            class="flex flex-col rd-12px border border-slate-900/[0.08] bg-white p-16px shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:col-span-6 dark:border-white/[0.09] dark:bg-[#1c1c1c]"
          >
            <div class="mb-10px flex items-center justify-between gap-8px">
              <div class="flex items-center gap-8px">
                <h2 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">需立即处置</h2>
                <span
                  v-if="attentionItems.length"
                  class="rd-full px-7px py-1px text-11.5px font-600 tabular-nums"
                  :class="
                    Number(kpi?.attentionP0Count ?? 0) > 0
                      ? 'bg-[#CB2634]/12 text-[#CB2634] dark:bg-rose-500/20 dark:text-rose-300'
                      : 'bg-[#D25F00]/12 text-[#D25F00] dark:bg-amber-500/20 dark:text-amber-300'
                  "
                >
                  {{ attentionItems.length }}
                </span>
              </div>
              <NButton
                size="tiny"
                text
                type="primary"
                @click="router.push({ path: '/ops/alerts', query: { tab: 'events' } })"
              >
                全部运维记录 →
              </NButton>
            </div>

            <div
              v-if="attentionItems.length"
              class="flex flex-1 flex-col divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]"
            >
              <div
                v-for="item in attentionItems"
                :key="item.id"
                class="flex items-center justify-between gap-10px py-9px first:pt-2px"
              >
                <div class="min-w-0 flex flex-1 items-center gap-8px">
                  <span
                    class="inline-flex shrink-0 items-center gap-3px rd-6px px-7px py-2px text-11.5px leading-tight"
                    :class="severityPillClass(item.severity)"
                  >
                    <span aria-hidden="true">{{ item.severity === 'P2' ? '●' : '▲' }}</span>
                    <span>{{ item.badge }}</span>
                  </span>

                  <div class="min-w-0 flex-1">
                    <NTooltip placement="top">
                      <template #trigger>
                        <div class="truncate text-13px text-slate-900 font-500 dark:text-slate-100">
                          {{ item.targetName }}
                        </div>
                      </template>
                      <div class="max-w-320px text-12px leading-relaxed">
                        <div class="font-600">{{ item.targetName }}</div>
                        <div v-if="item.detail" class="mt-3px break-all opacity-85">{{ item.detail }}</div>
                        <div v-if="item.occurredAt" class="mt-3px opacity-70 tabular-nums">{{ item.occurredAt }}</div>
                      </div>
                    </NTooltip>
                    <div
                      class="mt-2px flex items-center gap-8px text-11.5px text-slate-500 tabular-nums dark:text-slate-400"
                    >
                      <span v-if="item.targetCode" class="hidden font-mono sm:inline">{{ item.targetCode }}</span>
                      <span>{{ item.metricFact }}</span>
                      <span v-if="item.occurredAt">{{ shortTime(item.occurredAt) }}</span>
                    </div>
                  </div>
                </div>

                <div class="flex shrink-0 items-center gap-4px">
                  <NButton
                    v-if="canExecuteAttentionAction(item.actionType)"
                    size="tiny"
                    :type="item.severity === 'P0' ? 'error' : 'warning'"
                    secondary
                    :loading="actingItemId === item.id"
                    @click="handleAttentionAction(item)"
                  >
                    {{ actionLabel(item.actionType) }}
                  </NButton>
                  <NButton
                    v-if="item.category === 'JOB_FAILED' || item.category === 'RECONCILE_FAILED'"
                    size="tiny"
                    quaternary
                    @click="handleAttentionSecondary(item)"
                  >
                    {{ item.category === 'RECONCILE_FAILED' ? '账单' : '画布' }}
                  </NButton>
                </div>
              </div>
            </div>

            <!-- 空态区分：无任务引导 vs 真正全绿健康 -->
            <div
              v-else-if="isEmptyAccount"
              class="flex flex-1 flex-col items-start justify-center gap-10px rd-10px bg-slate-900/[0.025] p-16px dark:bg-white/[0.03]"
            >
              <div class="text-13.5px text-slate-800 font-500 dark:text-slate-100">
                完成数据源注册并发布首个同步任务后，此处自动汇聚失败任务、对账差异单与通道断连
              </div>
              <div class="flex flex-wrap gap-8px">
                <NButton size="small" type="primary" @click="router.push('/integration/jobs')">新建同步任务</NButton>
                <NButton size="small" secondary @click="router.push('/metadata/datasource')">数据源管理</NButton>
              </div>
            </div>

            <div
              v-else
              class="flex flex-1 flex-col items-center justify-center gap-8px rd-10px bg-slate-900/[0.02] py-28px text-center dark:bg-white/[0.025]"
            >
              <span class="text-14px text-[#009A29] font-600 dark:text-emerald-400">✓ 当前无待处置异常</span>
              <div class="flex gap-8px">
                <NButton size="tiny" secondary @click="router.push('/integration/jobs')">同步任务</NButton>
                <NButton
                  size="tiny"
                  secondary
                  @click="router.push({ path: '/governance/reconcile', query: { domain: 'INTEGRATION' } })"
                >
                  数据对账
                </NButton>
              </div>
            </div>
          </section>

          <!-- 右栏：引擎与数据源通道 Uptime Bars -->
          <OverviewUptimeBars
            class="lg:col-span-6"
            :clusters="clusters"
            :channels="channelUptime"
            :testing-cluster-id="testingClusterId"
            :can-manage="canViewEngineMonitor"
            :can-probe="canProbeEngine"
            @test-cluster="handleTestCluster"
            @manage-clusters="router.push('/monitor/engine')"
            @open-datasources="router.push('/metadata/datasource')"
          />
        </div>

        <!-- 4. 数据接入全链路状态条（平时静默，仅真实异常节点高亮） -->
        <section
          class="rd-12px border border-slate-900/[0.08] bg-white px-14px py-10px shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/[0.09] dark:bg-[#1c1c1c]"
        >
          <div class="mb-8px flex items-center justify-between gap-8px">
            <span class="text-12.5px text-slate-600 font-600 dark:text-slate-300">数据接入全链路监控</span>
            <span class="inline-flex items-center gap-10px text-11.5px text-slate-400">
              <span>正常</span>
              <span class="text-[#D25F00] dark:text-amber-300">▲ 预警</span>
              <span class="text-[#CB2634] dark:text-rose-300">▲ 阻断</span>
            </span>
          </div>
          <div class="grid grid-cols-3 gap-6px sm:grid-cols-5 lg:grid-cols-9">
            <button
              v-for="node in pipelineNodes"
              :key="node.seq"
              type="button"
              class="flex cursor-pointer flex-col items-start gap-2px rd-8px border px-8px py-6px text-left transition-colors"
              :class="pipelineNodeClass(node.loadLevel)"
              @click="handlePipelineClick(node)"
            >
              <div class="w-full flex items-center justify-between gap-4px">
                <span class="font-mono text-10.5px opacity-60 tabular-nums">0{{ node.seq }}</span>
                <span v-if="node.loadLevel !== 'GREEN'" class="text-10.5px font-600" aria-hidden="true">▲</span>
              </div>
              <div class="w-full truncate text-12px font-500">{{ node.name }}</div>
              <div class="w-full truncate text-11px opacity-75 tabular-nums">
                {{ node.metricLabel || `${node.qps} 行` }}
              </div>
            </button>
          </div>
        </section>

        <!-- 5. 次屏双栏：左「单指标趋势图（可切增量/积压/延迟）」 · 右「今日活跃同步任务 Top 5（3px 底部占比条）」 -->
        <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
          <OverviewTrendChart class="lg:col-span-7" :series="heartbeatSeries" :range="activeRange" />

          <section
            class="flex flex-col rd-12px border border-slate-900/[0.08] bg-white p-16px shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:col-span-5 dark:border-white/[0.09] dark:bg-[#1c1c1c]"
          >
            <div class="mb-10px flex items-center justify-between gap-8px">
              <h2 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">今日活跃任务 Top 5</h2>
              <NButton size="tiny" text type="primary" @click="router.push('/integration/jobs')">全部任务 →</NButton>
            </div>

            <div class="mb-4px flex items-center justify-between px-8px text-11.5px text-slate-400">
              <span>同步任务</span>
              <span>今日入库 · 占比</span>
            </div>

            <div v-if="topJobs.length" class="flex flex-1 flex-col gap-2px">
              <button
                v-for="job in topJobs"
                :key="String(job.jobId)"
                type="button"
                class="group relative h-44px w-full flex cursor-pointer items-center gap-8px border-0 rd-8px bg-transparent px-8px pb-4px text-left transition-colors hover:bg-slate-900/[0.035] dark:hover:bg-white/[0.04]"
                @click="router.push({ path: '/integration/canvas', query: { jobId: String(job.jobId) } })"
              >
                <!-- 3px 贴底占比条（dashboard-design 规范，无整行色块） -->
                <span
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-x-8px bottom-4px h-3px overflow-hidden rd-full bg-slate-900/[0.07] dark:bg-white/[0.08]"
                >
                  <span
                    class="block h-full rd-full transition-opacity"
                    :class="
                      job.lastRunStatus === 'FAILED'
                        ? 'bg-[#CB2634]/80 group-hover:bg-[#CB2634]'
                        : 'bg-[#0E42D2]/70 group-hover:bg-[#0E42D2] dark:bg-blue-400/75'
                    "
                    :style="{
                      width: `${job.todayRows > 0 ? Math.max(3, Math.round((job.todayRows * 100) / maxTopJobRows)) : 0}%`
                    }"
                  />
                </span>

                <span
                  class="shrink-0 rd-4px bg-slate-900/[0.05] px-5px py-1px text-10.5px text-slate-500 dark:bg-white/[0.08] dark:text-slate-400"
                >
                  {{ job.jobMode === 'STREAMING' ? '流' : job.jobMode === 'MULTI_TABLE' ? '整库' : '批' }}
                </span>

                <span class="min-w-0 flex flex-1 items-center gap-5px">
                  <span
                    v-if="job.lastRunStatus === 'FAILED'"
                    class="shrink-0 text-11px text-[#CB2634] font-600 dark:text-rose-400"
                    title="最近一次执行失败"
                  >
                    ▲
                  </span>
                  <span class="truncate text-13px text-slate-800 font-500 dark:text-slate-100">{{ job.jobName }}</span>
                </span>

                <span class="shrink-0 text-13px text-slate-900 font-500 tabular-nums dark:text-slate-100">
                  {{ Number(job.todayRows || 0).toLocaleString() }}
                </span>
                <span class="w-42px shrink-0 text-right text-12px text-slate-500 tabular-nums dark:text-slate-400">
                  {{ formatShare(job.sharePct) }}
                </span>
              </button>
            </div>

            <div
              v-else
              class="flex flex-1 flex-col items-center justify-center gap-8px py-24px text-12.5px text-slate-400"
            >
              <span>暂未创建同步任务</span>
              <NButton size="tiny" type="primary" secondary @click="router.push('/integration/jobs')">新建任务</NButton>
            </div>
          </section>
        </div>
      </div>

      <!-- GA/DSJ 233-2019 附录 A 25 项指标台账抽屉 -->
      <OverviewAppendixDrawer
        v-model:show="showAppendixDrawer"
        :rows="appendixRows"
        :compliant-count="Number(kpi?.appendixCompliantCount ?? 0)"
        :exporting="exporting"
        @export="handleExportAppendixA"
      />
    </div>
  </div>
</template>
