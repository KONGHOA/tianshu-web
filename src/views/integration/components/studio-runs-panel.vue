<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import { type DropdownOption, NButton, NDropdown, NSpace, NTag } from 'naive-ui';
import {
  fetchIntInstanceDetail,
  fetchIntInstanceLog,
  fetchIntInstancePage,
  fetchIntRerunInstance,
  fetchIntSavepointPause,
  fetchIntSavepointResume,
  fetchIntStopInstance
} from '@/service/api/integration';
import { RUN_STATUS_TAG, SUBMIT_CHANNEL_SHORT, TRIGGER_TYPE_LABEL } from './int-constants';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'StudioRunsPanel' });

const props = defineProps<{
  jobId: CommonType.IdType | null;
}>();

const loading = ref(false);
const instances = ref<Api.Integration.JobInstance[]>([]);
const selectedInst = ref<Api.Integration.JobInstance | null>(null);
const metrics = ref<Api.Integration.JobMetricsHistory[]>([]);
const logText = ref('');
const logSource = ref('');
const logLineNum = ref(0);
const logKeyword = ref('');
const logExpanded = ref(false);
const autoFollowLog = ref(true);
const logPreEl = ref<HTMLElement | null>(null);
const detailLoading = ref(false);
const chartEl = ref<HTMLElement | null>(null);
let chart: echarts.ECharts | null = null;
let chartResizeObserver: ResizeObserver | null = null;
let pollTimer: number | null = null;

const LOG_SOURCE_LABEL: Record<string, string> = {
  TIANSHU_LOCAL: '平台执行日志',
  ZETA_REST: '计算集群实时日志',
  SEATUNNEL_ZETA: '计算集群实时日志',
  DOLPHIN: '调度引擎日志',
  DOLPHINSCHEDULER: '调度引擎日志'
};

const logSourceLabel = computed(() => LOG_SOURCE_LABEL[logSource.value] || logSource.value || '');

const filteredLogText = computed(() => {
  const kw = logKeyword.value.trim().toLowerCase();
  if (!kw) return logText.value;
  const matched = logText.value.split('\n').filter(line => line.toLowerCase().includes(kw));
  return matched.length ? matched.join('\n') : `未匹配到包含「${logKeyword.value.trim()}」的日志行`;
});

function formatDuration(ms?: number | null): string {
  const v = Number(ms || 0);
  if (v < 1000) return `${v} ms`;
  if (v < 60_000) return `${(v / 1000).toFixed(1)} s`;
  const min = Math.floor(v / 60_000);
  const sec = Math.round((v % 60_000) / 1000);
  return `${min}m ${sec}s`;
}

function stopPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

function scrollLogToBottom() {
  if (!autoFollowLog.value) return;
  nextTick(() => {
    if (logPreEl.value) {
      logPreEl.value.scrollTop = logPreEl.value.scrollHeight;
    }
  });
}

function copyLog(content: string, label: string) {
  if (!content) return;
  navigator.clipboard?.writeText(content);
  window.$message?.success(`已复制${label}`);
}

function renderChart() {
  if (!chartEl.value) return;
  if (!metrics.value.length) {
    chart?.dispose();
    chart = null;
    return;
  }
  if (!chart) {
    chart = echarts.init(chartEl.value);
    if (!chartResizeObserver && typeof ResizeObserver !== 'undefined') {
      chartResizeObserver = new ResizeObserver(() => chart?.resize());
      chartResizeObserver.observe(chartEl.value);
    }
  }
  const times = metrics.value.map(m => (m.sampleTime || '').slice(11, 19));
  const rQps = metrics.value.map(m => Number(m.readQps || 0));
  const wQps = metrics.value.map(m => Number(m.writeQps || 0));
  const bp = metrics.value.map(m => Number(m.bpRatio || 0));
  const busy = metrics.value.map(m => Number(m.transformBusyRatio || 0));

  chart.setOption({
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['读速率 (行/秒)', '写速率 (行/秒)', '背压比 (%)', '算子繁忙度 (%)'],
      top: 0,
      textStyle: { fontSize: 11.5, color: '#526074' }
    },
    grid: { left: 48, right: 44, top: 34, bottom: 22 },
    xAxis: {
      type: 'category',
      data: times,
      axisLabel: { color: '#526074', fontSize: 11 }
    },
    yAxis: [
      {
        type: 'value',
        name: '行/秒',
        nameTextStyle: { color: '#526074', fontSize: 11 },
        axisLabel: { color: '#526074', fontSize: 11 }
      },
      {
        type: 'value',
        name: '%',
        max: 100,
        nameTextStyle: { color: '#526074', fontSize: 11 },
        axisLabel: { color: '#526074', fontSize: 11 }
      }
    ],
    series: [
      {
        name: '读速率 (行/秒)',
        type: 'line',
        smooth: true,
        areaStyle: { color: 'rgba(37, 99, 235, 0.12)' },
        itemStyle: { color: '#2563EB' },
        data: rQps
      },
      {
        name: '写速率 (行/秒)',
        type: 'line',
        smooth: true,
        areaStyle: { color: 'rgba(4, 120, 87, 0.12)' },
        itemStyle: { color: '#047857' },
        data: wQps
      },
      {
        name: '背压比 (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        lineStyle: { type: 'dashed' },
        itemStyle: { color: '#B45309' },
        data: bp
      },
      {
        name: '算子繁忙度 (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        itemStyle: { color: '#C81E2B' },
        data: busy
      }
    ]
  });
}

async function inspectInstance(inst: Api.Integration.JobInstance, silent = false) {
  selectedInst.value = inst;
  if (!silent) {
    detailLoading.value = true;
    logLineNum.value = 0;
  }
  try {
    const [dRes, lRes] = await Promise.all([
      fetchIntInstanceDetail(inst.instanceId),
      fetchIntInstanceLog(inst.instanceId, 0, 1000)
    ]);
    if (!dRes.error && dRes.data) {
      selectedInst.value = dRes.data.instance || inst;
      metrics.value = dRes.data.metricsHistory || [];
    }
    if (!lRes.error && lRes.data) {
      logSource.value = lRes.data.source || 'TIANSHU_LOCAL';
      logLineNum.value = Number(lRes.data.lineNum || 0);
      logText.value = String(lRes.data.message || selectedInst.value?.execLogExcerpt || '暂无日志输出');
      scrollLogToBottom();
    }
    nextTick(() => renderChart());

    stopPolling();
    if (selectedInst.value?.runStatus === 'RUNNING') {
      pollTimer = window.setInterval(() => {
        if (selectedInst.value) inspectInstance(selectedInst.value, true);
      }, 4000);
    }
  } finally {
    detailLoading.value = false;
  }
}

async function loadRuns() {
  stopPolling();
  if (!props.jobId) {
    instances.value = [];
    selectedInst.value = null;
    return;
  }
  loading.value = true;
  try {
    const { data, error } = await fetchIntInstancePage({ jobId: props.jobId, pageNum: 1, pageSize: 30 });
    if (!error && data) {
      instances.value = data.rows || [];
      if (instances.value.length > 0) {
        const keep = selectedInst.value
          ? instances.value.find(i => String(i.instanceId) === String(selectedInst.value?.instanceId))
          : null;
        await inspectInstance(keep || instances.value[0]);
      } else {
        selectedInst.value = null;
      }
    }
  } finally {
    loading.value = false;
  }
}

async function handleAction(
  inst: Api.Integration.JobInstance,
  action: 'pause' | 'resume' | 'stop' | 'forceStop' | 'rerun' | 'recoverFail'
) {
  let err: unknown = null;
  if (action === 'pause') ({ error: err } = await fetchIntSavepointPause(inst.instanceId));
  else if (action === 'resume') ({ error: err } = await fetchIntSavepointResume(inst.instanceId));
  else if (action === 'stop') ({ error: err } = await fetchIntStopInstance(inst.instanceId, false));
  else if (action === 'forceStop') ({ error: err } = await fetchIntStopInstance(inst.instanceId, true));
  else if (action === 'recoverFail') ({ error: err } = await fetchIntRerunInstance(inst.instanceId, true));
  else ({ error: err } = await fetchIntRerunInstance(inst.instanceId, false));
  if (!err) {
    window.$message?.success('实例管控指令已下发');
    loadRuns();
  }
}

function buildRowActions(inst: Api.Integration.JobInstance): DropdownOption[] {
  const opts: DropdownOption[] = [];
  if (inst.runStatus === 'RUNNING') {
    opts.push({ label: '断点存档暂停', key: 'pause' });
    opts.push({ label: '强制停止运行', key: 'forceStop' });
  }
  if (inst.runStatus === 'PAUSED_SAVEPOINT') {
    opts.push({ label: '从断点恢复', key: 'resume' });
  }
  if (inst.runStatus === 'FAILED') {
    opts.push({ label: '从失败处恢复', key: 'recoverFail' });
  }
  if (inst.runStatus !== 'RUNNING') {
    opts.push({ label: '重新执行此批次', key: 'rerun' });
  }
  return opts;
}

function isRowSelected(inst: Api.Integration.JobInstance): boolean {
  return Boolean(selectedInst.value && String(selectedInst.value.instanceId) === String(inst.instanceId));
}

watch(() => props.jobId, loadRuns);
onMounted(loadRuns);
onBeforeUnmount(() => {
  stopPolling();
  chartResizeObserver?.disconnect();
  chartResizeObserver = null;
  chart?.dispose();
  chart = null;
});

defineExpose({ reload: loadRuns });
</script>

<template>
  <div class="h-full flex flex-col gap-12px overflow-hidden">
    <div
      v-if="!jobId"
      class="flex flex-1 items-center justify-center rd-12px border border-[#0F172A]/[0.08] bg-white p-32px dark:border-white/10 dark:bg-[#161922]"
    >
      <NEmpty description="请先保存当前同步任务草稿，发布触发后即可在此实时观测运行日志与吞吐速率" />
    </div>

    <!-- 主从双栏（42% / 58%）：左侧零横滚可选中列表 + 右侧可观测工作区 -->
    <div v-else class="grid min-h-0 flex-1 grid-cols-1 gap-12px overflow-hidden xl:grid-cols-12">
      <!-- 左侧：本任务运行实例列表（持久化选中高亮，零横向裁切） -->
      <section
        class="min-h-0 flex flex-col overflow-hidden rd-12px border border-[#0F172A]/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] xl:col-span-5 dark:border-white/10 dark:bg-[#161922]"
      >
        <div
          class="flex shrink-0 items-center justify-between border-b border-[#0F172A]/[0.06] px-14px py-10px dark:border-white/8"
        >
          <div class="flex items-center gap-8px">
            <span class="text-14px text-[#0F172A] font-600 dark:text-[#F1F5F9]">运行实例记录</span>
            <span
              class="rd-full bg-[#F1F5F9] px-7px py-1px font-mono text-11.5px text-[#526074] font-600 tabular-nums dark:bg-white/10 dark:text-[#98A2B3]"
            >
              {{ instances.length }}
            </span>
          </div>
          <NButton size="tiny" quaternary :loading="loading" @click="loadRuns">
            <template #icon><icon-carbon-renew class="text-13px" /></template>
            刷新
          </NButton>
        </div>

        <NSpin :show="loading" class="min-h-0 flex-1" content-class="h-full flex flex-col">
          <div v-if="!instances.length" class="flex flex-1 items-center justify-center p-24px">
            <NEmpty size="small" description="暂无运行记录" />
          </div>
          <div
            v-else
            class="ts-thin-scroll flex-1 overflow-y-auto divide-y divide-[#0F172A]/[0.06] dark:divide-white/[0.06]"
          >
            <div
              v-for="row in instances"
              :key="row.instanceId"
              role="button"
              tabindex="0"
              class="relative cursor-pointer px-14px py-10px transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
              :class="
                isRowSelected(row)
                  ? 'bg-[#EFF6FF]/80 dark:bg-blue-500/14'
                  : 'hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03]'
              "
              @click="inspectInstance(row)"
              @keyup.enter="inspectInstance(row)"
            >
              <!-- 选中态左侧 3px 品牌指示条 -->
              <span
                v-if="isRowSelected(row)"
                class="absolute bottom-0 left-0 top-0 w-3px bg-[#2563EB] dark:bg-blue-400"
              />

              <div class="flex items-start justify-between gap-8px">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-6px">
                    <span class="truncate font-mono text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                      {{ row.batchNo }}
                    </span>
                    <NTag size="tiny" :bordered="false" :type="RUN_STATUS_TAG[row.runStatus]?.type || 'default'">
                      {{ RUN_STATUS_TAG[row.runStatus]?.label || row.runStatus }}
                    </NTag>
                  </div>
                  <div
                    class="mt-4px flex flex-wrap items-center gap-x-8px gap-y-2px text-11.5px text-[#526074] dark:text-[#98A2B3]"
                  >
                    <span>V{{ row.jobVersion }}</span>
                    <span>·</span>
                    <span>{{ TRIGGER_TYPE_LABEL[row.triggerType] || row.triggerType }}</span>
                    <span>·</span>
                    <span>{{ SUBMIT_CHANNEL_SHORT[row.submitChannel] || row.submitChannel }}</span>
                  </div>
                </div>

                <!-- 快捷管控菜单（告别横向溢出） -->
                <div class="shrink-0 flex items-center gap-2px" @click.stop>
                  <NButton
                    v-if="row.runStatus === 'FAILED'"
                    size="tiny"
                    quaternary
                    type="warning"
                    @click="handleAction(row, 'recoverFail')"
                  >
                    恢复
                  </NButton>
                  <NButton
                    v-else-if="row.runStatus === 'RUNNING'"
                    size="tiny"
                    quaternary
                    type="error"
                    @click="handleAction(row, 'forceStop')"
                  >
                    强停
                  </NButton>
                  <NDropdown
                    trigger="click"
                    placement="bottom-end"
                    :options="buildRowActions(row)"
                    @select="key => handleAction(row, key as any)"
                  >
                    <button
                      type="button"
                      aria-label="更多管控操作"
                      class="inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[#526074] transition-colors hover:bg-[#0F172A]/[0.06] hover:text-[#0F172A] dark:text-[#98A2B3] dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <icon-carbon-overflow-menu-horizontal class="text-15px" />
                    </button>
                  </NDropdown>
                </div>
              </div>

              <div
                class="mt-6px flex flex-wrap items-center justify-between gap-6px font-mono text-11.5px tabular-nums"
              >
                <div class="flex items-center gap-8px text-[#526074] dark:text-[#98A2B3]">
                  <span>读 {{ Number(row.readRows || 0).toLocaleString('zh-CN') }}</span>
                  <span>写 {{ Number(row.writeRows || 0).toLocaleString('zh-CN') }}</span>
                  <span v-if="Number(row.dirtyRows || 0) > 0" class="text-[#C81E2B] font-600 dark:text-rose-400">
                    脏 {{ Number(row.dirtyRows).toLocaleString('zh-CN') }}
                  </span>
                </div>
                <div class="flex items-center gap-8px text-[#526074] dark:text-[#98A2B3]">
                  <span>{{ formatDuration(row.durationMs) }}</span>
                  <span>{{ row.startTime || '-' }}</span>
                </div>
              </div>
            </div>
          </div>
        </NSpin>
      </section>

      <!-- 右侧：单实例 KPI + 自适应吞吐监控 + 全高日志终端 -->
      <section
        class="min-h-0 flex flex-col overflow-hidden rd-12px border border-[#0F172A]/[0.08] bg-white p-14px shadow-[0_1px_2px_rgba(15,23,42,0.03)] xl:col-span-7 dark:border-white/10 dark:bg-[#161922]"
      >
        <NSpin :show="detailLoading" class="min-h-0 flex-1" content-class="h-full flex flex-col">
          <template v-if="selectedInst">
            <!-- 标题与状态 -->
            <div
              class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-b border-[#0F172A]/[0.06] pb-10px dark:border-white/8"
            >
              <div class="flex flex-wrap items-center gap-8px">
                <span class="font-mono text-13.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                  {{ selectedInst.batchNo }}
                </span>
                <NTag size="tiny" :bordered="false" :type="RUN_STATUS_TAG[selectedInst.runStatus]?.type || 'default'">
                  {{ RUN_STATUS_TAG[selectedInst.runStatus]?.label || selectedInst.runStatus }}
                </NTag>
                <span
                  v-if="logSourceLabel"
                  class="rd-full bg-[#EFF6FF] px-7px py-1px text-11.5px text-[#1D4ED8] font-500 dark:bg-blue-500/18 dark:text-blue-300"
                >
                  {{ logSourceLabel }}
                </span>
              </div>
              <span
                v-if="selectedInst.watermarkStart || selectedInst.watermarkEnd"
                class="inline-flex items-center gap-5px font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]"
              >
                <IntTermHelp term="watermark" label="增量水位" />
                <span>{{ selectedInst.watermarkStart || '-' }} → {{ selectedInst.watermarkEnd || '-' }}</span>
              </span>
            </div>

            <!-- 4 格实例核心指标条 -->
            <div class="mt-10px grid shrink-0 grid-cols-2 gap-8px sm:grid-cols-4">
              <div
                class="rd-8px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-10px py-7px dark:border-white/8 dark:bg-white/[0.03]"
              >
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">读取行数</div>
                <div class="mt-2px font-mono text-16px text-[#0F172A] font-600 tabular-nums dark:text-[#F1F5F9]">
                  {{ Number(selectedInst.readRows || 0).toLocaleString('zh-CN') }}
                </div>
              </div>
              <div
                class="rd-8px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-10px py-7px dark:border-white/8 dark:bg-white/[0.03]"
              >
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">合规写入</div>
                <div class="mt-2px font-mono text-16px text-[#047857] font-600 tabular-nums dark:text-emerald-400">
                  {{ Number(selectedInst.writeRows || 0).toLocaleString('zh-CN') }}
                </div>
              </div>
              <div
                class="rd-8px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-10px py-7px dark:border-white/8 dark:bg-white/[0.03]"
              >
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">异常脏行</div>
                <div
                  class="mt-2px font-mono text-16px font-600 tabular-nums"
                  :class="
                    Number(selectedInst.dirtyRows || 0) > 0
                      ? 'text-[#C81E2B] dark:text-rose-400'
                      : 'text-[#0F172A] dark:text-[#F1F5F9]'
                  "
                >
                  {{ Number(selectedInst.dirtyRows || 0).toLocaleString('zh-CN') }}
                </div>
              </div>
              <div
                class="rd-8px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-10px py-7px dark:border-white/8 dark:bg-white/[0.03]"
              >
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">执行耗时</div>
                <div class="mt-2px font-mono text-16px text-[#0F172A] font-600 tabular-nums dark:text-[#F1F5F9]">
                  {{ formatDuration(selectedInst.durationMs) }}
                </div>
              </div>
            </div>

            <!-- 吞吐与背压监控区（有采样才绘折线图，否则轻提示不占高） -->
            <div class="mt-10px shrink-0">
              <div class="flex items-center justify-between text-12px text-[#526074] dark:text-[#98A2B3]">
                <span class="inline-flex items-center gap-5px font-500">
                  <span>读写速率与背压监控</span>
                  <IntTermHelp term="backpressure" />
                </span>
                <span
                  v-if="selectedInst.savepointPath"
                  class="inline-flex items-center gap-4px text-[#B45309] dark:text-amber-300"
                >
                  <IntTermHelp term="savepoint" label="已生成断点存档" />
                </span>
              </div>
              <div v-if="metrics.length" ref="chartEl" class="mt-6px h-165px w-full" />
              <div
                v-else
                class="mt-6px rd-8px border border-dashed border-[#0F172A]/[0.1] bg-[#F8FAFC] px-12px py-9px text-12px text-[#526074] dark:border-white/10 dark:bg-white/[0.02] dark:text-[#98A2B3]"
              >
                本次短耗时批次已完成，未产生多周期采样点（长周期批任务与流作业将自动绘制实时速率曲线）。
              </div>
            </div>

            <!-- 日志与作业脚本（自适应剩余全高） -->
            <NTabs
              type="line"
              size="small"
              class="mt-10px min-h-0 flex flex-1 flex-col"
              pane-class="min-h-0 flex-1 flex flex-col"
            >
              <NTabPane name="log" :tab="`实时执行日志 (${logLineNum} 行)`">
                <div class="mb-6px flex shrink-0 flex-wrap items-center justify-between gap-6px">
                  <div class="flex items-center gap-8px">
                    <NInput
                      v-model:value="logKeyword"
                      size="tiny"
                      clearable
                      placeholder="过滤日志关键词..."
                      class="!w-180px"
                    >
                      <template #prefix><icon-carbon-search class="text-12px text-[#526074]" /></template>
                    </NInput>
                    <span class="text-11.5px text-[#526074] dark:text-[#98A2B3]">
                      {{ selectedInst.runStatus === 'RUNNING' ? '运行中每 4 秒自动刷新' : '已达终态' }}
                    </span>
                  </div>
                  <NSpace size="small" align="center">
                    <NCheckbox v-model:checked="autoFollowLog" size="small">自动滚底</NCheckbox>
                    <NButton size="tiny" quaternary @click="copyLog(logText, '执行日志')">
                      <template #icon><icon-carbon-copy class="text-12px" /></template>
                      复制
                    </NButton>
                    <NButton size="tiny" quaternary @click="logExpanded = true">
                      <template #icon><icon-carbon-maximize class="text-12px" /></template>
                      全屏
                    </NButton>
                    <NButton size="tiny" quaternary @click="inspectInstance(selectedInst)">
                      <template #icon><icon-carbon-renew class="text-12px" /></template>
                    </NButton>
                  </NSpace>
                </div>
                <pre
                  ref="logPreEl"
                  class="ts-thin-scroll m-0 min-h-180px flex-1 overflow-auto rd-8px bg-[#0F172A] p-12px font-mono text-12px text-[#E2E8F0] leading-5 whitespace-pre-wrap break-words"
                  >{{ filteredLogText }}</pre
                >
              </NTabPane>

              <NTabPane name="hocon" tab="本次作业脚本">
                <div class="mb-6px flex shrink-0 items-center justify-between gap-8px">
                  <div class="flex items-center gap-8px text-12px text-[#526074] dark:text-[#98A2B3]">
                    <IntTermHelp term="hocon" label="执行快照脚本" />
                    <span
                      class="inline-flex items-center gap-4px rd-full bg-[#ECFDF5] px-7px py-1px text-11px text-[#047857] font-500 dark:bg-emerald-500/18 dark:text-emerald-300"
                    >
                      <icon-carbon-security class="text-11px" />
                      国密 SM4 已脱敏
                    </span>
                  </div>
                  <NButton
                    size="tiny"
                    quaternary
                    @click="copyLog(selectedInst.renderedHoconMasked || '', '作业脚本快照')"
                  >
                    <template #icon><icon-carbon-copy class="text-12px" /></template>
                    复制脚本
                  </NButton>
                </div>
                <pre
                  class="ts-thin-scroll m-0 min-h-180px flex-1 overflow-auto rd-8px bg-[#0F172A] p-12px font-mono text-12px text-emerald-300 leading-5"
                  >{{ selectedInst.renderedHoconMasked || '# 暂无作业脚本快照' }}</pre
                >
              </NTabPane>
            </NTabs>
          </template>
          <div v-else class="flex flex-1 items-center justify-center">
            <NEmpty description="暂无运行记录，请先发布上线后点击右上角「立即运行」" />
          </div>
        </NSpin>
      </section>
    </div>

    <!-- 日志全屏弹窗 -->
    <NModal
      v-model:show="logExpanded"
      preset="card"
      :title="`执行日志 · ${selectedInst?.batchNo || ''}`"
      style="width: min(1080px, 94vw)"
    >
      <div class="mb-8px flex items-center justify-between gap-8px">
        <NInput v-model:value="logKeyword" size="small" clearable placeholder="搜索过滤日志关键词..." class="!w-260px">
          <template #prefix><icon-carbon-search class="text-13px text-[#526074]" /></template>
        </NInput>
        <NButton size="small" secondary @click="copyLog(logText, '完整执行日志')">
          <template #icon><icon-carbon-copy class="text-13px" /></template>
          复制全部日志
        </NButton>
      </div>
      <pre
        class="ts-thin-scroll m-0 h-68vh overflow-auto rd-8px bg-[#0F172A] p-14px font-mono text-12.5px text-[#E2E8F0] leading-6 whitespace-pre-wrap break-words"
        >{{ filteredLogText }}</pre
      >
    </NModal>
  </div>
</template>

<style scoped>
.ts-thin-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}
.ts-thin-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.ts-thin-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background-color: rgba(100, 116, 139, 0.28);
}
</style>
