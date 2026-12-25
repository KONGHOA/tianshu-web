<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useLoading } from '@sa/hooks';
import { fetchGetMonitorCacheInfo } from '@/service/api/monitor/cache';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';

defineOptions({
  name: 'MonitorCache'
});

const appStore = useAppStore();
const themeStore = useThemeStore();
const { loading, startLoading, endLoading } = useLoading();

const cacheInfo = ref<Api.Monitor.CacheInfo>();
const fetchError = ref<string | null>(null);
const autoRefresh = ref(false);
const refreshInterval = ref(30);
let refreshTimer: ReturnType<typeof setInterval> | null = null;

const refreshIntervalOptions = [
  { label: '15 秒', value: 15 },
  { label: '30 秒', value: 30 },
  { label: '60 秒', value: 60 }
];

const colorPalette = [
  '#2563eb',
  '#0891b2',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0284c7',
  '#65a30d',
  '#ea580c',
  '#4f46e5',
  '#64748b'
];

const info = computed(() => cacheInfo.value?.info);
const runModeLabel = computed(() => {
  const mode = info.value?.redis_mode;
  if (!mode) return '-';
  return mode === 'standalone' ? '单机模式' : '集群模式';
});

const cpuSecondsText = computed(() => {
  const raw = info.value?.used_cpu_user_children;
  if (!raw) return '-';
  const num = Number.parseFloat(String(raw));
  return Number.isNaN(num) ? '-' : `${num.toFixed(2)} s`;
});

const maxMemoryHuman = computed(() => {
  const raw = info.value?.maxmemory_human;
  if (raw === undefined || raw === null || String(raw).trim() === '' || String(raw).trim() === '0B') {
    return '未限制';
  }
  return String(raw);
});

const memoryMetrics = computed(() => {
  const rawInfo = info.value as Record<string, unknown> | undefined;
  const usedHuman = String(rawInfo?.used_memory_human || '0B');
  const maxHuman = String(rawInfo?.maxmemory_human || '0B');
  const usedBytes = parseMemoryBytes(usedHuman);
  const maxBytes = parseMemoryBytes(maxHuman);
  const sysTotalBytes = Number(rawInfo?.total_system_memory || 0);

  if (maxBytes > 0) {
    return {
      usedHuman,
      capLabel: `配额上限 ${maxHuman}`,
      percent: Math.min(100, Number(((usedBytes / maxBytes) * 100).toFixed(1))),
      hasRatio: true
    };
  }
  if (Number.isFinite(sysTotalBytes) && sysTotalBytes > 0) {
    return {
      usedHuman,
      capLabel: `宿主机总内存 ${formatBytes(sysTotalBytes)}（未设上限）`,
      percent: Math.min(100, Number(((usedBytes / sysTotalBytes) * 100).toFixed(2))),
      hasRatio: true
    };
  }
  return {
    usedHuman,
    capLabel: '未配置最大内存上限',
    percent: 0,
    hasRatio: false
  };
});

function parseMemoryBytes(memoryStr: string): number {
  const match = memoryStr.trim().match(/^([\d.]+)\s*([KMGTP]?B)?$/i);
  if (!match) return 0;
  const val = Number.parseFloat(match[1]);
  if (Number.isNaN(val)) return 0;
  const unit = (match[2] || 'B').toUpperCase();
  const idx = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'].indexOf(unit);
  return idx >= 0 ? val * 1024 ** idx : val;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(1)} ${units[idx]}`;
}

function chartPalette() {
  const dark = themeStore.darkMode;
  return {
    textPrimary: dark ? '#f3f4f6' : '#0f172a',
    textSecondary: dark ? '#9ca3af' : '#64748b',
    border: dark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
    tooltipBg: dark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)',
    cardBg: dark ? '#1c1c1e' : '#ffffff',
    trackBg: dark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'
  };
}

const { domRef: commandChartRef, updateOptions: updateCommandChart } = useEcharts<ECOption>(() => ({
  tooltip: { trigger: 'item' },
  legend: { type: 'scroll', orient: 'vertical', right: 8, top: 12, bottom: 12 },
  series: [
    {
      name: '命令统计',
      type: 'pie',
      radius: ['42%', '74%'],
      center: ['36%', '50%'],
      data: [] as Array<{ name: string; value: number }>
    }
  ]
}));

const { domRef: memoryGaugeRef, updateOptions: updateMemoryGauge } = useEcharts<ECOption>(
  () => ({
    tooltip: { trigger: 'item' },
    series: [{ name: '内存占比', type: 'gauge', min: 0, max: 100, data: [{ value: 0, name: '内存占用' }] }]
  }),
  {
    onRender: chart => chart.hideLoading(),
    onUpdated: chart => chart.hideLoading()
  }
);

function parseCommandStats(): Array<{ name: string; value: number }> {
  const stats = cacheInfo.value?.commandStats || [];
  const parsed: Array<{ name: string; value: number }> = [];
  for (const item of stats) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if ('name' in rec && 'value' in rec) {
      const value = Number.parseInt(String(rec.value), 10);
      if (!Number.isNaN(value) && value > 0) {
        parsed.push({ name: String(rec.name), value });
      }
    } else {
      const key = Object.keys(rec)[0];
      if (!key) continue;
      const value = Number.parseInt(String(rec[key]), 10);
      if (!Number.isNaN(value) && value > 0) {
        parsed.push({ name: key, value });
      }
    }
  }
  parsed.sort((a, b) => b.value - a.value);
  if (parsed.length <= 10) return parsed;
  const top10 = parsed.slice(0, 10);
  const othersTotal = parsed.slice(10).reduce((acc, cur) => acc + cur.value, 0);
  return [...top10, { name: '其他命令', value: othersTotal }];
}

function renderCharts() {
  if (!cacheInfo.value) return;
  const theme = chartPalette();
  const pieData = parseCommandStats();

  updateCommandChart(opts => {
    opts.tooltip = {
      trigger: 'item',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      borderWidth: 1,
      textStyle: { color: theme.textPrimary, fontSize: 12 },
      formatter(params: unknown) {
        const p = params as { name?: string; value?: number; percent?: number };
        const val = typeof p.value === 'number' ? p.value.toLocaleString() : '0';
        const pct = typeof p.percent === 'number' ? p.percent.toFixed(2) : '0.00';
        return `<div style="font-weight:600;margin-bottom:4px">${p.name || '-'}</div><div>调用次数：<b>${val}</b>（${pct}%）</div>`;
      }
    };
    opts.legend = {
      type: 'scroll',
      orient: 'vertical',
      right: 8,
      top: 12,
      bottom: 12,
      textStyle: { color: theme.textSecondary, fontSize: 12 },
      pageTextStyle: { color: theme.textSecondary }
    };
    opts.color = colorPalette;
    opts.series = [
      {
        name: '命令统计',
        type: 'pie',
        radius: ['44%', '74%'],
        center: ['36%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 6, borderColor: theme.cardBg, borderWidth: 2 },
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 13, fontWeight: 600, color: theme.textPrimary } },
        data: pieData
      }
    ];
    return opts;
  });

  const mem = memoryMetrics.value;
  updateMemoryGauge(opts => {
    opts.tooltip = {
      backgroundColor: theme.tooltipBg,
      borderColor: theme.border,
      borderWidth: 1,
      textStyle: { color: theme.textPrimary, fontSize: 12 },
      formatter: () => `已用内存：<b>${mem.usedHuman}</b><br/>${mem.capLabel}`
    };
    opts.series = [
      {
        name: '内存占用',
        type: 'gauge',
        min: 0,
        max: 100,
        startAngle: 210,
        endAngle: -30,
        progress: { show: true, width: 10, roundCap: true },
        axisLine: { roundCap: true, lineStyle: { width: 10, color: [[1, theme.trackBg]] } },
        pointer: { show: false },
        axisTick: { show: false },
        splitLine: { length: 6, lineStyle: { width: 1.5, color: theme.border } },
        axisLabel: { distance: 16, color: theme.textSecondary, fontSize: 11 },
        title: { offsetCenter: [0, '42%'], fontSize: 12, color: theme.textSecondary },
        detail: {
          valueAnimation: true,
          offsetCenter: [0, '6%'],
          fontSize: 22,
          fontWeight: 600,
          color: theme.textPrimary,
          formatter: () => (mem.hasRatio ? `${mem.percent}%` : mem.usedHuman)
        },
        itemStyle: {
          color: mem.percent >= 80 ? '#ef4444' : mem.percent >= 60 ? '#f59e0b' : '#2563eb'
        },
        data: [{ value: mem.hasRatio ? mem.percent : 0, name: mem.hasRatio ? `已用 ${mem.usedHuman}` : '未设内存配额' }]
      }
    ];
    return opts;
  });
}

async function getCacheInfo() {
  startLoading();
  fetchError.value = null;
  try {
    const { error, data } = await fetchGetMonitorCacheInfo();
    if (!error && data) {
      cacheInfo.value = data;
      await nextTick();
      renderCharts();
    } else {
      fetchError.value = '获取缓存运行监控指标失败，请确认缓存服务在线后重试';
    }
  } catch {
    fetchError.value = '获取缓存运行监控指标异常，请稍后重试';
  } finally {
    endLoading();
  }
}

function stopAutoRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

function syncAutoRefresh() {
  stopAutoRefresh();
  if (autoRefresh.value) {
    refreshTimer = setInterval(() => {
      getCacheInfo();
    }, refreshInterval.value * 1000);
  }
}

watch(
  () => themeStore.darkMode,
  async () => {
    await nextTick();
    await nextTick();
    renderCharts();
  },
  { flush: 'post' }
);

onMounted(() => {
  getCacheInfo();
});

onUnmounted(() => {
  stopAutoRefresh();
});
</script>

<template>
  <WorkspaceShell>
    <template #leading>
      <div class="flex items-center gap-10px">
        <span class="text-14px text-[var(--rbac-ink-primary)] font-600">缓存运行监控</span>
        <span
          class="inline-flex items-center gap-6px rd-full border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] px-10px py-3px text-12px text-[var(--rbac-ink-secondary)]"
        >
          <span class="h-6px w-6px rd-full" :class="fetchError ? 'bg-[var(--rbac-err)]' : 'bg-[var(--rbac-ok-bar)]'" />
          <span>{{ fetchError ? '采集异常' : runModeLabel }}</span>
          <span v-if="info?.redis_version" class="text-[var(--rbac-ink-tertiary)] font-mono tabular-nums">
            v{{ info.redis_version }}
          </span>
        </span>
      </div>
    </template>

    <template #actions>
      <div class="flex items-center gap-8px text-12.5px text-[var(--rbac-ink-secondary)]">
        <span class="whitespace-nowrap">自动刷新</span>
        <NSwitch v-model:value="autoRefresh" size="small" @update:value="syncAutoRefresh" />
        <NSelect
          v-if="autoRefresh"
          v-model:value="refreshInterval"
          size="small"
          class="w-84px"
          :options="refreshIntervalOptions"
          @update:value="syncAutoRefresh"
        />
      </div>

      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新缓存监控数据"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getCacheInfo"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新监控数据
      </NTooltip>
    </template>

    <NScrollbar class="h-full" content-class="p-16px">
      <NAlert v-if="fetchError" type="error" closable class="mb-14px">
        {{ fetchError }}
      </NAlert>

      <NSpin :show="loading && !cacheInfo">
        <!-- 1. 顶部核心运行指标 -->
        <div class="grid grid-cols-2 gap-12px lg:grid-cols-4">
          <div class="cache-kpi-card">
            <div class="cache-kpi-label">已用内存</div>
            <div class="cache-kpi-value font-mono">{{ info?.used_memory_human || '-' }}</div>
            <div class="cache-kpi-sub">配额上限：{{ maxMemoryHuman }}</div>
          </div>

          <div class="cache-kpi-card">
            <div class="cache-kpi-label">缓存键总量</div>
            <div class="cache-kpi-value font-mono">{{ (cacheInfo?.dbSize ?? 0).toLocaleString() }}</div>
            <div class="cache-kpi-sub">监听端口：{{ info?.tcp_port || '-' }}</div>
          </div>

          <div class="cache-kpi-card">
            <div class="cache-kpi-label">当前连接客户端</div>
            <div class="cache-kpi-value font-mono">{{ info?.connected_clients ?? '-' }}</div>
            <div class="cache-kpi-sub">连续运行：{{ info?.uptime_in_days ?? 0 }} 天</div>
          </div>

          <div class="cache-kpi-card">
            <div class="cache-kpi-label">实时网络吞吐 (入 / 出)</div>
            <div class="cache-kpi-value font-mono text-17px">
              {{ info?.instantaneous_input_kbps ?? 0 }} / {{ info?.instantaneous_output_kbps ?? 0 }}
              <span class="text-12px text-[var(--rbac-ink-tertiary)] font-normal">KB/s</span>
            </div>
            <div class="cache-kpi-sub">累计 CPU：{{ cpuSecondsText }}</div>
          </div>
        </div>

        <!-- 2. 命令分布与内存占用态势 -->
        <div class="mt-14px grid grid-cols-1 gap-14px lg:grid-cols-12">
          <div class="cache-panel lg:col-span-7">
            <div class="cache-panel-head">
              <span class="cache-panel-title">命令调用分布（Top 10）</span>
              <span class="text-12px text-[var(--rbac-ink-tertiary)]">
                共 {{ cacheInfo?.commandStats?.length ?? 0 }} 类指令
              </span>
            </div>
            <div ref="commandChartRef" class="h-280px w-full" />
          </div>

          <div class="cache-panel flex flex-col lg:col-span-5">
            <div class="cache-panel-head">
              <span class="cache-panel-title">内存占用与持久化状态</span>
              <span class="text-12px text-[var(--rbac-ink-tertiary)]">{{ memoryMetrics.capLabel }}</span>
            </div>
            <div ref="memoryGaugeRef" class="h-228px w-full flex-1" />
            <div
              class="mt-6px flex flex-wrap items-center justify-between gap-8px border-t border-[var(--rbac-border)] pt-10px text-12px"
            >
              <div class="flex items-center gap-6px">
                <span class="text-[var(--rbac-ink-tertiary)]">AOF 持久化</span>
                <NTag size="small" :bordered="false" :type="info?.aof_enabled === '1' ? 'success' : 'default'">
                  {{ info?.aof_enabled === '1' ? '已开启' : '未开启' }}
                </NTag>
              </div>
              <div class="flex items-center gap-6px">
                <span class="text-[var(--rbac-ink-tertiary)]">RDB 快照</span>
                <NTag
                  size="small"
                  :bordered="false"
                  :type="info?.rdb_last_bgsave_status === 'ok' ? 'success' : 'warning'"
                >
                  {{ info?.rdb_last_bgsave_status === 'ok' ? '正常' : info?.rdb_last_bgsave_status || '-' }}
                </NTag>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. 运行参数明细 -->
        <div class="cache-panel mt-14px">
          <div class="cache-panel-head mb-10px">
            <span class="cache-panel-title">实例运行参数明细</span>
          </div>
          <NDescriptions
            :column="appStore.isMobile ? 1 : 3"
            size="small"
            bordered
            label-placement="left"
            label-class="w-116px"
          >
            <NDescriptionsItem label="引擎版本">
              <span class="font-mono text-12.5px">{{ info?.redis_version || '-' }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="运行模式">{{ runModeLabel }}</NDescriptionsItem>
            <NDescriptionsItem label="监听端口">
              <span class="font-mono tabular-nums">{{ info?.tcp_port || '-' }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="已用内存">
              <span class="font-mono">{{ info?.used_memory_human || '-' }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="内存配额">
              <span class="font-mono">{{ maxMemoryHuman }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="累计 CPU">
              <span class="font-mono tabular-nums">{{ cpuSecondsText }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="客户端数">
              <span class="font-mono tabular-nums">{{ info?.connected_clients ?? '-' }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="运行时长">
              <span class="tabular-nums">{{ info?.uptime_in_days ?? 0 }} 天</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="缓存键总量">
              <span class="font-mono tabular-nums">{{ (cacheInfo?.dbSize ?? 0).toLocaleString() }}</span>
            </NDescriptionsItem>
          </NDescriptions>
        </div>
      </NSpin>
    </NScrollbar>
  </WorkspaceShell>
</template>

<style scoped>
.cache-kpi-card {
  border-radius: 10px;
  border: 1px solid var(--rbac-border);
  background: var(--rbac-surface-subtle);
  padding: 12px 14px;
}

.cache-kpi-label {
  font-size: 12px;
  color: var(--rbac-ink-tertiary);
}

.cache-kpi-value {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--rbac-ink-primary);
  font-variant-numeric: tabular-nums;
}

.cache-kpi-sub {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--rbac-ink-tertiary);
}

.cache-panel {
  border-radius: 10px;
  border: 1px solid var(--rbac-border);
  background: var(--rbac-surface);
  padding: 14px 16px;
}

.cache-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cache-panel-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--rbac-ink-primary);
}
</style>
