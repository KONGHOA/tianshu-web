<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import * as echarts from 'echarts';
import { type DataTableColumns, NTag } from 'naive-ui';
import { fetchExportIntAppendixA, fetchIntOverview, fetchRunIntProbeNow } from '@/service/api/integration';
import IntKpiStrip, { type IntKpiCardItem } from '../components/int-kpi-strip.vue';

defineOptions({ name: 'IntegrationOverview' });

const router = useRouter();
const loading = ref(false);
const probing = ref(false);
const exporting = ref(false);
const overview = ref<Api.Integration.OverviewDashboard | null>(null);
const heartbeatChartEl = ref<HTMLElement | null>(null);
let heartbeatChart: echarts.ECharts | null = null;

// 修复 BUG-1：严格对齐后端 IntOverviewService & Ga213ReconcileService 真实字段名
const kpiItems = computed<IntKpiCardItem[]>(() => {
  const kpi = overview.value?.kpi;
  const rec = overview.value?.reconcileSummary;
  const openAlerts = Number(kpi?.openAlertCount ?? 0);
  const openGates = Number(kpi?.openGateCount ?? 0);
  const failedBills = Number(rec?.failedCount ?? 0);
  const writtenOff = Number(rec?.writtenOffCount ?? 0);
  const totalBills = Number(rec?.totalBills ?? 0);
  const todayWriteRows = Number(kpi?.todayWriteRows ?? 0);
  const todayDirtyRows = Number(kpi?.todayDirtyRows ?? 0);

  return [
    {
      key: 'jobs',
      label: '同步任务总数',
      value: kpi?.totalJobs ?? 0,
      unit: '项',
      badgeText: `已发布 ${kpi?.publishedJobs ?? 0}`,
      badgeTone: 'success',
      subLabel: `当前运行中实例：${kpi?.runningInstances ?? 0}`,
      tone: 'primary',
      icon: 'tasks',
      clickable: true
    },
    {
      key: 'rows',
      label: '今日累计入库量',
      value: todayWriteRows.toLocaleString(),
      unit: '行',
      badgeText: `脏行 ${todayDirtyRows.toLocaleString()}`,
      badgeTone: todayDirtyRows > 0 ? 'warning' : 'muted',
      subLabel: `今日读取 ${Number(kpi?.todayReadRows ?? 0).toLocaleString()} 行 · 积压 ${Number(kpi?.backlogRows ?? 0).toLocaleString()}`,
      tone: 'primary',
      icon: 'rows',
      clickable: true
    },
    {
      key: 'reconcile',
      label: '213 对账一致性达标率',
      value: `${Number(rec?.passRate ?? 100).toFixed(2)}%`,
      badgeText: failedBills > 0 ? `失败 ${failedBills}` : '零差异',
      badgeTone: failedBills > 0 ? 'error' : 'success',
      subLabel: `已销账 ${writtenOff} / 总账单 ${totalBills}`,
      tone: failedBills > 0 ? 'error' : 'success',
      icon: 'check',
      clickable: true
    },
    {
      key: 'alerts',
      label: '待处置 233 告警',
      value: openAlerts,
      unit: '条',
      badgeText: `212 门禁 ${openGates}`,
      badgeTone: openGates > 0 ? 'warning' : 'muted',
      subLabel: '点击直达全局运维与门禁处置台',
      tone: openAlerts > 0 ? 'error' : 'warning',
      icon: 'alert',
      clickable: true
    }
  ];
});

function handleKpiClick(key: string) {
  if (key === 'jobs') router.push('/integration/jobs');
  else if (key === 'reconcile') router.push('/integration/reconcile');
  else if (key === 'alerts') router.push({ path: '/integration/ops', query: { tab: 'alerts' } });
  else router.push('/integration/ops');
}

function loadLevelStyle(level: string) {
  if (level === 'RED') {
    return {
      card: 'border-rose-300/80 bg-rose-50/70 dark:border-rose-500/35 dark:bg-rose-950/30',
      dot: 'bg-rose-500 animate-pulse',
      text: 'text-rose-700 dark:text-rose-300'
    };
  }
  if (level === 'ORANGE') {
    return {
      card: 'border-amber-300/80 bg-amber-50/70 dark:border-amber-500/35 dark:bg-amber-950/30',
      dot: 'bg-amber-500 animate-pulse',
      text: 'text-amber-700 dark:text-amber-300'
    };
  }
  return {
    card: 'border-slate-200/90 bg-slate-50/60 hover:border-[#0e42d2]/45 dark:border-white/10 dark:bg-white/[0.03]',
    dot: 'bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-300'
  };
}

function renderHeartbeatChart() {
  if (!heartbeatChartEl.value || !overview.value) return;
  if (!heartbeatChart) {
    heartbeatChart = echarts.init(heartbeatChartEl.value);
  }
  const series = overview.value.heartbeatSeries || [];
  heartbeatChart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['5分钟接入增量(行)', '通道积压量(行)', '通道探活耗时(ms)'], top: 0 },
    grid: { left: 52, right: 48, top: 34, bottom: 26 },
    xAxis: { type: 'category', data: series.map(s => s.time) },
    yAxis: [
      { type: 'value', name: '行数' },
      { type: 'value', name: '耗时(ms)' }
    ],
    series: [
      {
        name: '5分钟接入增量(行)',
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: { color: '#0e42d2', borderRadius: [4, 4, 0, 0] },
        data: series.map(s => s.deltaRows)
      },
      {
        name: '通道积压量(行)',
        type: 'line',
        smooth: true,
        areaStyle: { color: 'rgba(245, 158, 11, 0.12)' },
        itemStyle: { color: '#f59e0b' },
        data: series.map(s => s.backlogRows)
      },
      {
        name: '通道探活耗时(ms)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        lineStyle: { type: 'dashed' },
        itemStyle: { color: '#10b981' },
        data: series.map(s => s.latencyMs ?? 0)
      }
    ]
  });
}

function handleResize() {
  heartbeatChart?.resize();
}

async function loadOverview() {
  loading.value = true;
  try {
    const { data, error } = await fetchIntOverview();
    if (!error && data) {
      overview.value = data;
      nextTick(() => renderHeartbeatChart());
    }
  } finally {
    loading.value = false;
  }
}

async function handleQuickProbe() {
  probing.value = true;
  try {
    const { error } = await fetchRunIntProbeNow();
    if (!error) {
      window.$message?.success('GA/DSJ 233 全链路通道与双引擎集群探活已刷新');
      await loadOverview();
    }
  } finally {
    probing.value = false;
  }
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
      a.download = `tianshu_ga233_appendix_a_25kpis_${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      window.$message?.success(`已导出 GA/DSJ 233 附录 A 全部 25 项指标（.${format}）`);
    }
  } finally {
    exporting.value = false;
  }
}

const appendixColumns: DataTableColumns<Api.Integration.OverviewAppendixAKpi> = [
  {
    title: '编码',
    key: 'code',
    width: 78,
    render: r => h('span', { class: 'font-mono text-12px text-slate-600 dark:text-slate-300' }, r.code)
  },
  { title: 'GA/DSJ 233 表 A.1 考核指标', key: 'name', width: 200, ellipsis: { tooltip: true } },
  {
    title: '指标计算说明',
    key: 'description',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: r => h('span', { class: 'text-12px text-slate-500' }, r.description || '-')
  },
  {
    title: '当前实测值',
    key: 'currentValue',
    width: 150,
    ellipsis: { tooltip: true },
    render: r =>
      h('span', { class: 'font-mono font-700 text-[#0e42d2] dark:text-blue-300 tabular-nums' }, r.currentValue)
  },
  {
    title: '部标目标值',
    key: 'targetValue',
    width: 120,
    render: r => h('span', { class: 'text-12px text-slate-500' }, r.targetValue)
  },
  {
    title: '合规结论',
    key: 'status',
    width: 96,
    fixed: 'right',
    render: r => {
      const ok = r.status === 'COMPLIANT' || r.status === 'PASS';
      return h(NTag, { size: 'tiny', type: ok ? 'success' : 'warning' }, () => (ok ? '达标' : '需关注'));
    }
  }
];

onMounted(() => {
  loadOverview();
  window.addEventListener('resize', handleResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  heartbeatChart?.dispose();
  heartbeatChart = null;
});
</script>

<template>
  <div class="h-full flex flex-col gap-14px overflow-auto p-12px">
    <NSpin :show="loading">
      <div class="flex flex-col gap-14px">
        <!-- 顶部品牌行动条 -->
        <div
          class="flex flex-wrap items-center justify-between gap-10px rd-12px border border-slate-200/90 bg-white px-16px py-12px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
        >
          <div>
            <div class="text-15.5px text-slate-800 font-700 dark:text-slate-100">
              数据接入中心总览与 GA/DSJ 233 实时运维态势
            </div>
            <div class="mt-2px text-12px text-slate-400">
              Apache SeaTunnel Zeta 计算引擎 × Apache DolphinScheduler 3.4.3 调度编排 · 全链路落实 GA/DSJ 211 / 212 /
              213 / 233 / 240
            </div>
          </div>
          <NSpace size="small">
            <NButton size="small" type="primary" @click="router.push('/integration/jobs')">进入同步任务</NButton>
            <NButton size="small" secondary @click="router.push('/integration/reconcile')">213 数据对账</NButton>
            <NButton size="small" secondary @click="router.push('/integration/ops')">运维与引擎</NButton>
            <NButton size="small" type="warning" secondary :loading="probing" @click="handleQuickProbe">
              立即全量探活
            </NButton>
          </NSpace>
        </div>

        <!-- 4 枚统一动效水印 KPI 卡 -->
        <IntKpiStrip :items="kpiItems" @select="handleKpiClick" />

        <!-- GA/DSJ 233 九环节链路水平泳道流 -->
        <section
          class="rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
        >
          <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
            <span class="text-13.5px text-slate-800 font-700 dark:text-slate-100">
              GA/DSJ 233 九环节数据接入链路红绿灯监测
            </span>
            <div class="flex items-center gap-12px text-11.5px text-slate-500">
              <span class="inline-flex items-center gap-4px">
                <i class="h-7px w-7px inline-block rd-full bg-emerald-500" />
                正常
              </span>
              <span class="inline-flex items-center gap-4px">
                <i class="h-7px w-7px inline-block rd-full bg-amber-500" />
                负载预警
              </span>
              <span class="inline-flex items-center gap-4px">
                <i class="h-7px w-7px inline-block rd-full bg-rose-500" />
                拥堵阻断
              </span>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-8px lg:grid-cols-9">
            <div
              v-for="node in overview?.pipelineNodes || []"
              :key="node.seq"
              class="rd-10px border p-10px transition-colors"
              :class="loadLevelStyle(node.loadLevel).card"
            >
              <div class="flex items-center justify-between">
                <span class="font-mono text-10.5px text-slate-400 font-700">0{{ node.seq }}</span>
                <span class="h-8px w-8px rd-full" :class="loadLevelStyle(node.loadLevel).dot" />
              </div>
              <div class="mt-5px text-12.5px text-slate-800 font-700 dark:text-slate-100">{{ node.name }}</div>
              <div class="mt-6px font-mono text-11px tabular-nums" :class="loadLevelStyle(node.loadLevel).text">
                {{ node.qps }} 行/s
              </div>
              <div class="font-mono text-10.5px text-slate-400 tabular-nums">积压 {{ node.backlog }}</div>
            </div>
          </div>
        </section>

        <!-- 中部双栏：心跳图 + 双引擎健康卡 -->
        <div class="grid grid-cols-1 gap-14px lg:grid-cols-12">
          <div
            class="rd-12px border border-slate-200/90 bg-white p-16px shadow-sm lg:col-span-8 dark:border-white/10 dark:bg-[#181b22]"
          >
            <div class="mb-8px text-13.5px text-slate-800 font-700 dark:text-slate-100">
              近 60 分钟 · 每 5 分钟心跳速率、积压与通道延迟监测（GA/DSJ 233）
            </div>
            <div ref="heartbeatChartEl" class="h-245px w-full" />
          </div>

          <div
            class="flex flex-col gap-10px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm lg:col-span-4 dark:border-white/10 dark:bg-[#181b22]"
          >
            <div class="flex items-center justify-between">
              <span class="text-13.5px text-slate-800 font-700 dark:text-slate-100">计算与调度引擎健康</span>
              <NButton
                size="tiny"
                text
                type="primary"
                @click="router.push({ path: '/integration/ops', query: { tab: 'clusters' } })"
              >
                管理集群 →
              </NButton>
            </div>
            <div class="flex flex-1 flex-col gap-10px">
              <div
                v-for="c in overview?.clusters || []"
                :key="c.clusterId"
                class="rd-10px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/8 dark:bg-white/[0.03]"
              >
                <div class="flex flex-wrap items-center justify-between gap-6px">
                  <span class="text-13px text-slate-800 font-700 dark:text-slate-100">{{ c.clusterName }}</span>
                  <NTag
                    size="tiny"
                    :type="c.healthStatus === 'ONLINE' ? 'success' : c.healthStatus === 'OFFLINE' ? 'error' : 'warning'"
                  >
                    {{ c.healthStatus }}
                  </NTag>
                </div>
                <div class="mt-4px truncate font-mono text-11.5px text-[#0e42d2] dark:text-blue-300">
                  {{ c.endpointUrl }}
                </div>
                <div class="mt-3px text-11px text-slate-400">
                  {{ c.engineType }} · {{ c.lastCheckMsg || '等待探活' }}
                </div>
              </div>
              <NEmpty v-if="!overview?.clusters?.length" size="small" description="暂未注册计算/调度集群" />
            </div>
          </div>
        </div>

        <!-- 底部：GA/DSJ 233-2019 附录 A 全部 25 项官方考核指标台账 -->
        <section
          class="rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
        >
          <div class="mb-10px flex flex-wrap items-center justify-between gap-8px">
            <div class="flex items-center gap-8px">
              <span class="text-13.5px text-slate-800 font-700 dark:text-slate-100">
                GA/DSJ 233-2019 附录 A 表 A.1 数据接入监控 25 项官方考核指标
              </span>
              <NTag size="tiny" type="info" :bordered="false">共 {{ overview?.appendixAKpis?.length || 0 }} 项</NTag>
            </div>
            <NSpace size="small">
              <NButton size="tiny" type="primary" :loading="exporting" @click="handleExportAppendixA('xlsx')">
                导出 Excel (.xlsx)
              </NButton>
              <NButton size="tiny" secondary :loading="exporting" @click="handleExportAppendixA('csv')">
                导出 CSV
              </NButton>
            </NSpace>
          </div>
          <NDataTable
            size="small"
            :columns="appendixColumns"
            :data="overview?.appendixAKpis || []"
            :row-key="r => r.code"
            :scroll-x="860"
            :pagination="{ pageSize: 10 }"
          />
        </section>
      </div>
    </NSpin>
  </div>
</template>
