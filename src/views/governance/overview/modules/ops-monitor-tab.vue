<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NTag, useMessage } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';
import { fetchCollectOpsHeartbeat, fetchGetOpsMonitor } from '@/service/api/governance';

defineOptions({
  name: 'OpsMonitorTab'
});

const router = useRouter();
const message = useMessage();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const canCollectHeartbeat = computed(() => hasAuth('governance:overview:heartbeat'));
const canViewOpsInstances = computed(() => hasAuth('ops:task:list'));

const STAGE_ROUTE_MAP: Record<number, { path: string; perm: string }> = {
  1: { path: '/integration/jobs', perm: 'integration:job:list' },
  2: { path: '/standard/data-element', perm: 'standard:element:list' },
  3: { path: '/processing/tasks', perm: 'processing:task:list' },
  4: { path: '/metadata/explorer', perm: 'metadata:catalog:list' },
  5: { path: '/governance/classification', perm: 'governance:classification:list' },
  6: { path: '/governance/quality', perm: 'governance:quality:list' },
  7: { path: '/service/studio', perm: 'service:api:list' },
  8: { path: '/governance/lifecycle', perm: 'governance:lifecycle:list' },
  9: { path: '/ops/instances', perm: 'ops:task:list' }
};

function canNavigateStage(order: number): boolean {
  const target = STAGE_ROUTE_MAP[order];
  return Boolean(target && hasAuth(target.perm));
}

function handleStageClick(order: number) {
  const target = STAGE_ROUTE_MAP[order];
  if (target && hasAuth(target.perm)) {
    router.push(target.path);
  }
}

const probeColumns = [
  { title: '通道目标', key: 'targetName', ellipsis: { tooltip: true } },
  {
    title: '状态',
    key: 'status',
    width: 76,
    render: (row: any) =>
      h(NTag, { size: 'tiny', bordered: false, type: row.status === 'UP' ? 'success' : 'error' }, () =>
        row.status === 'UP' ? '正常' : '断连'
      )
  },
  { title: '延迟ms', key: 'latencyMs', width: 72, align: 'right' as const },
  { title: '积压行', key: 'backlogRows', width: 76, align: 'right' as const },
  {
    title: '负载',
    key: 'loadLevel',
    width: 72,
    render: (row: any) => {
      const lv = String(row.loadLevel || 'GREEN').toUpperCase();
      const type = lv === 'RED' ? 'error' : lv === 'ORANGE' ? 'warning' : 'success';
      const label = lv === 'RED' ? '高积压' : lv === 'ORANGE' ? '预警' : '正常';
      return h(NTag, { size: 'tiny', bordered: false, type }, () => label);
    }
  }
];

const loading = ref(false);
const collecting = ref(false);
const recentHours = ref(24);
const monitor = ref<Api.GovernanceOverview.OpsMonitorResp | null>(null);

const latestHb = computed(() => monitor.value?.latestHeartbeat || null);

const loadMeta = computed(() => {
  const lv = latestHb.value?.loadLevel || 'GREEN';
  if (lv === 'RED') return { label: '红色高积压 (>5000)', type: 'error' as const, color: '#DC2626' };
  if (lv === 'ORANGE') return { label: '橙色预警 (1000~5000)', type: 'warning' as const, color: '#D97706' };
  return { label: '绿色正常 (<1000)', type: 'success' as const, color: '#10B981' };
});

const totalBacklog = computed(() => {
  const hb = latestHb.value;
  if (!hb) return 0;
  return Number(hb.ingestBacklogRows || 0) + Number(hb.processBacklogRows || 0) + Number(hb.storageBacklogRows || 0);
});

const reconcilePassRate = computed(() => {
  const rs = monitor.value?.reconcileStats;
  if (!rs || !rs.totalBills) return '—';
  return `${((rs.passedBills * 100) / rs.totalBills).toFixed(1)}%`;
});

function buildHeartbeatOption(): ECOption {
  const isDark = themeStore.darkMode;
  const list = monitor.value?.heartbeats || [];
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const splitColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(226,232,240,0.85)';

  return {
    tooltip: { trigger: 'axis' },
    legend: {
      bottom: 0,
      textStyle: { color: axisColor, fontSize: 12 },
      data: ['接入增量(行)', '处理产出(行)', '服务调用(次)']
    },
    grid: { left: 10, right: 16, top: 14, bottom: 32, containLabel: true },
    xAxis: {
      type: 'category',
      data: list.map(i => (i.bucketTime ? i.bucketTime.slice(11, 16) : '')),
      axisLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: axisColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: axisColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitColor, type: 'dashed' as const } }
    },
    series: [
      {
        name: '接入增量(行)',
        type: 'line' as const,
        smooth: true,
        itemStyle: { color: '#2563EB' },
        data: list.map(i => i.ingestDeltaRows)
      },
      {
        name: '处理产出(行)',
        type: 'line' as const,
        smooth: true,
        itemStyle: { color: '#06B6D4' },
        data: list.map(i => i.processDeltaRows)
      },
      {
        name: '服务调用(次)',
        type: 'bar' as const,
        barMaxWidth: 16,
        itemStyle: { color: 'rgba(99,102,241,0.45)', borderRadius: [4, 4, 0, 0] },
        data: list.map(i => i.serviceCallCount)
      }
    ]
  };
}

const { domRef: hbChartRef, updateOptions: updateHbChart } = useEcharts(() => buildHeartbeatOption());

watch([() => themeStore.darkMode, monitor], () => {
  updateHbChart(() => buildHeartbeatOption());
});

async function loadMonitor() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetOpsMonitor(recentHours.value);
    if (!error && data) {
      monitor.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleCollectHeartbeat() {
  collecting.value = true;
  try {
    const { error } = await fetchCollectOpsHeartbeat();
    if (!error) {
      message.success('已采集最新 5 分钟心跳与三色积压负载快照');
      await loadMonitor();
    }
  } finally {
    collecting.value = false;
  }
}

onMounted(() => {
  loadMonitor();
});
</script>

<template>
  <NSpin :show="loading">
    <div class="flex flex-col gap-14px">
      <!-- 顶部 4 项核心态势卡 -->
      <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
        <NGi span="24 s:12 m:6">
          <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="flex items-center justify-between text-12px text-slate-600 dark:text-slate-400">
              <span>数据链路积压负载</span>
              <NTag size="tiny" :bordered="false" :type="loadMeta.type">{{ loadMeta.label }}</NTag>
            </div>
            <div class="mt-8px text-26px font-700 leading-none tabular-nums" :style="{ color: loadMeta.color }">
              {{ totalBacklog.toLocaleString() }}
              <span class="text-12px text-slate-500 font-400 dark:text-slate-400">行</span>
            </div>
            <div class="mt-10px flex justify-between text-11px text-slate-500 tabular-nums dark:text-slate-400">
              <span>接入 {{ latestHb?.ingestBacklogRows ?? 0 }}</span>
              <span>处理 {{ latestHb?.processBacklogRows ?? 0 }}</span>
              <span>差异 {{ latestHb?.storageBacklogRows ?? 0 }}</span>
            </div>
          </div>
        </NGi>

        <NGi span="24 s:12 m:6">
          <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">通道联通探活</div>
            <div class="mt-8px text-26px text-slate-900 font-700 leading-none tabular-nums dark:text-slate-100">
              {{ latestHb?.healthyChannels ?? 0 }}
              <span class="text-14px text-slate-500 font-500 dark:text-slate-400">
                / {{ latestHb?.activeChannels ?? 0 }}
              </span>
            </div>
            <div class="mt-10px text-11px text-slate-500 dark:text-slate-400">来源数据库与同步通道健康在线数</div>
          </div>
        </NGi>

        <NGi span="24 s:12 m:6">
          <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">数据对账平账率</div>
            <div class="mt-8px text-26px text-blue-600 font-700 leading-none tabular-nums dark:text-sky-400">
              {{ reconcilePassRate }}
            </div>
            <div class="mt-10px text-11px text-slate-500 tabular-nums dark:text-slate-400">
              失败 {{ monitor?.reconcileStats?.failedBills ?? 0 }} 单 · 差异
              {{ monitor?.reconcileStats?.totalDiffRows ?? 0 }} 行
            </div>
          </div>
        </NGi>

        <NGi span="24 s:12 m:6">
          <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">血缘波及异常任务</div>
            <div
              class="mt-8px text-26px font-700 leading-none tabular-nums"
              :class="
                (monitor?.lineageLinkedFaultTasks || 0) > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              "
            >
              {{ monitor?.lineageLinkedFaultTasks ?? 0 }}
              <span class="text-12px text-slate-500 font-400 dark:text-slate-400">项</span>
            </div>
            <div class="mt-10px text-11px text-slate-500 dark:text-slate-400">加工失败实例 + 血缘安全越权告警</div>
          </div>
        </NGi>
      </NGrid>

      <!-- 九大业务环节全链路状态矩阵 -->
      <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
        <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
          <span class="text-14px text-slate-800 font-600 dark:text-slate-100">全链路九环节运行态势</span>
          <div class="flex items-center gap-8px">
            <NButton v-if="canViewOpsInstances" size="tiny" secondary @click="router.push('/ops/instances')">
              任务运维中心 →
            </NButton>
            <NButton
              v-if="canCollectHeartbeat"
              size="tiny"
              type="primary"
              secondary
              :loading="collecting"
              @click="handleCollectHeartbeat"
            >
              立即采集心跳
            </NButton>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-10px sm:grid-cols-3 2xl:grid-cols-9">
          <div
            v-for="st in monitor?.stages || []"
            :key="st.order"
            class="flex flex-col justify-between rd-10px border p-10px transition-colors"
            :class="[
              canNavigateStage(st.order) ? 'cursor-pointer hover:border-blue-400/70' : '',
              st.status === 'ALERT'
                ? 'border-rose-300/80 bg-rose-50/45 dark:border-rose-500/35 dark:bg-rose-500/10'
                : st.status === 'WARN'
                  ? 'border-amber-300/80 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-500/8'
                  : 'border-slate-200/75 bg-slate-50/50 dark:border-white/6 dark:bg-white/2'
            ]"
            @click="handleStageClick(st.order)"
          >
            <div class="flex items-center justify-between">
              <span class="text-11px text-slate-500 tabular-nums dark:text-slate-400">0{{ st.order }}</span>
              <span
                class="h-7px w-7px rd-full"
                :class="
                  st.status === 'ALERT' ? 'bg-rose-500' : st.status === 'WARN' ? 'bg-amber-500' : 'bg-emerald-500'
                "
              ></span>
            </div>
            <div class="mt-6px text-13px text-slate-800 font-600 dark:text-slate-100">{{ st.name }}</div>
            <div class="mt-4px text-12px text-blue-600 font-600 tabular-nums dark:text-sky-400">{{ st.metric }}</div>
            <div class="mt-4px truncate text-11px text-slate-500 dark:text-slate-400" :title="st.sub">{{ st.sub }}</div>
          </div>
        </div>
      </NCard>

      <!-- 5分钟心跳图 + 通道探活台账 -->
      <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
        <NGi span="24 m:14">
          <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
            <div class="mb-8px flex items-center justify-between">
              <span class="text-14px text-slate-800 font-600 dark:text-slate-100">五分钟全链路增量心跳曲线</span>
              <NRadioGroup v-model:value="recentHours" size="small" @update:value="loadMonitor">
                <NRadioButton :value="6">近6小时</NRadioButton>
                <NRadioButton :value="24">近24小时</NRadioButton>
                <NRadioButton :value="72">近3天</NRadioButton>
              </NRadioGroup>
            </div>
            <div ref="hbChartRef" class="h-240px w-full"></div>
          </NCard>
        </NGi>

        <NGi span="24 m:10">
          <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
            <div class="mb-10px flex items-center justify-between">
              <span class="text-14px text-slate-800 font-600 dark:text-slate-100">来源通道最新探活明细</span>
              <span class="text-12px text-slate-400 tabular-nums">{{ monitor?.channelProbes?.length || 0 }} 通道</span>
            </div>
            <NDataTable
              size="small"
              :bordered="false"
              :max-height="220"
              :scroll-x="420"
              :data="monitor?.channelProbes || []"
              :columns="probeColumns"
            />
          </NCard>
        </NGi>
      </NGrid>
    </div>
  </NSpin>
</template>
