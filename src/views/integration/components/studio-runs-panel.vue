<script setup lang="ts">
import { h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import { type DataTableColumns, NButton, NSpace, NTag } from 'naive-ui';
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
const autoFollowLog = ref(true);
const logPreEl = ref<HTMLElement | null>(null);
const detailLoading = ref(false);
const chartEl = ref<HTMLElement | null>(null);
let chart: echarts.ECharts | null = null;
let pollTimer: number | null = null;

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

function renderChart() {
  if (!chartEl.value) return;
  if (!chart) chart = echarts.init(chartEl.value);
  const times = metrics.value.map(m => (m.sampleTime || '').slice(11, 19));
  const rQps = metrics.value.map(m => Number(m.readQps || 0));
  const wQps = metrics.value.map(m => Number(m.writeQps || 0));
  const bp = metrics.value.map(m => Number(m.bpRatio || 0));
  const busy = metrics.value.map(m => Number(m.transformBusyRatio || 0));

  chart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['读速率 (行/秒)', '写速率 (行/秒)', '背压比 (%)', '算子繁忙度 (%)'], top: 0 },
    grid: { left: 46, right: 44, top: 32, bottom: 24 },
    xAxis: { type: 'category', data: times.length ? times : ['当前'] },
    yAxis: [
      { type: 'value', name: '行/秒' },
      { type: 'value', name: '%', max: 100 }
    ],
    series: [
      {
        name: '读速率 (行/秒)',
        type: 'line',
        smooth: true,
        areaStyle: { color: 'rgba(14, 66, 210, 0.12)' },
        itemStyle: { color: '#0e42d2' },
        data: rQps.length ? rQps : [0]
      },
      {
        name: '写速率 (行/秒)',
        type: 'line',
        smooth: true,
        areaStyle: { color: 'rgba(16, 185, 129, 0.12)' },
        itemStyle: { color: '#10b981' },
        data: wQps.length ? wQps : [0]
      },
      {
        name: '背压比 (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        lineStyle: { type: 'dashed' },
        itemStyle: { color: '#f59e0b' },
        data: bp.length ? bp : [0]
      },
      {
        name: '算子繁忙度 (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        itemStyle: { color: '#ef4444' },
        data: busy.length ? busy : [0]
      }
    ]
  });
}

// 修复 BUG-3：读取后端真实字段 metricsHistory 与 message，并支持 RUNNING 态增量续拉日志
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

const columns: DataTableColumns<Api.Integration.JobInstance> = [
  {
    title: '批次号 / 触发方式',
    key: 'batchNo',
    minWidth: 180,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h('span', { class: 'font-mono text-12px font-600 text-slate-800 dark:text-slate-100' }, row.batchNo),
        h(
          'span',
          { class: 'text-11px text-slate-400' },
          `V${row.jobVersion} · ${TRIGGER_TYPE_LABEL[row.triggerType] || row.triggerType} · ${SUBMIT_CHANNEL_SHORT[row.submitChannel] || row.submitChannel}`
        )
      ])
  },
  {
    title: '状态',
    key: 'runStatus',
    width: 98,
    render: row => {
      const st = RUN_STATUS_TAG[row.runStatus] || { label: row.runStatus, type: 'default' as const };
      return h(NTag, { size: 'tiny', type: st.type }, () => st.label);
    }
  },
  {
    title: '读 / 写 / 脏行',
    key: 'rows',
    width: 145,
    render: row =>
      h(
        'span',
        { class: 'font-mono text-11.5px tabular-nums' },
        `${row.readRows} / ${row.writeRows} / 脏 ${row.dirtyRows}`
      )
  },
  {
    title: '耗时 / 开始时间',
    key: 'startTime',
    width: 155,
    render: row =>
      h('div', { class: 'text-11px text-slate-500' }, [
        h('div', {}, row.startTime || '-'),
        h('div', { class: 'font-mono' }, `${row.durationMs || 0} ms`)
      ])
  },
  {
    title: '管控',
    key: 'actions',
    width: 215,
    render: row =>
      h(NSpace, { size: 4, wrap: false }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', quaternary: true, onClick: () => inspectInstance(row) },
          () => '日志'
        ),
        row.runStatus === 'RUNNING'
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'warning',
                quaternary: true,
                title: '断点存档（Savepoint）暂停',
                onClick: () => handleAction(row, 'pause')
              },
              () => '断点暂停'
            )
          : null,
        row.runStatus === 'PAUSED_SAVEPOINT'
          ? h(
              NButton,
              { size: 'tiny', type: 'success', quaternary: true, onClick: () => handleAction(row, 'resume') },
              () => '恢复'
            )
          : null,
        row.runStatus === 'RUNNING'
          ? h(
              NButton,
              { size: 'tiny', type: 'error', quaternary: true, onClick: () => handleAction(row, 'forceStop') },
              () => '强停'
            )
          : null,
        row.runStatus === 'FAILED'
          ? h(
              NButton,
              { size: 'tiny', type: 'warning', quaternary: true, onClick: () => handleAction(row, 'recoverFail') },
              () => '失败恢复'
            )
          : null,
        row.runStatus !== 'RUNNING'
          ? h(NButton, { size: 'tiny', quaternary: true, onClick: () => handleAction(row, 'rerun') }, () => '重跑')
          : null
      ])
  }
];

watch(() => props.jobId, loadRuns);
onMounted(loadRuns);
onBeforeUnmount(() => {
  stopPolling();
  chart?.dispose();
  chart = null;
});

defineExpose({ reload: loadRuns });
</script>

<template>
  <div class="h-full flex flex-col gap-12px overflow-auto">
    <div
      v-if="!jobId"
      class="flex flex-1 items-center justify-center rd-12px border border-slate-200/90 bg-white p-32px dark:border-white/10 dark:bg-[#181b22]"
    >
      <NEmpty description="请先保存当前同步任务草稿，触发执行后即可在此实时观测本任务的运行日志与吞吐速率" />
    </div>

    <div v-else class="grid min-h-0 flex-1 grid-cols-1 gap-12px xl:grid-cols-12">
      <!-- 左侧：本任务执行历史 -->
      <div
        class="flex flex-col gap-10px rd-12px border border-slate-200/90 bg-white p-14px shadow-sm xl:col-span-6 dark:border-white/10 dark:bg-[#181b22]"
      >
        <div class="flex items-center justify-between">
          <span class="text-13.5px text-slate-800 font-700 dark:text-slate-100">本任务运行实例记录</span>
          <NButton size="tiny" secondary :loading="loading" @click="loadRuns">刷新记录</NButton>
        </div>
        <NDataTable
          size="small"
          :loading="loading"
          :columns="columns"
          :data="instances"
          :row-key="r => r.instanceId"
          :scroll-x="780"
          :max-height="460"
        />
      </div>

      <!-- 右侧：选中实例的多维 QPS/背压/忙碌率曲线 + 实时滚动日志 + 脱敏 HOCON -->
      <div
        class="flex flex-col gap-10px rd-12px border border-slate-200/90 bg-white p-14px shadow-sm xl:col-span-6 dark:border-white/10 dark:bg-[#181b22]"
      >
        <NSpin :show="detailLoading">
          <template v-if="selectedInst">
            <div
              class="flex flex-wrap items-center justify-between gap-6px border-b border-slate-100 pb-8px dark:border-white/8"
            >
              <div class="flex items-center gap-8px">
                <span class="font-mono text-13px font-700">{{ selectedInst.batchNo }}</span>
                <NTag size="tiny" :type="RUN_STATUS_TAG[selectedInst.runStatus]?.type || 'default'">
                  {{ RUN_STATUS_TAG[selectedInst.runStatus]?.label || selectedInst.runStatus }}
                </NTag>
                <NTag v-if="logSource" size="tiny" :bordered="false" type="info">{{ logSource }}</NTag>
              </div>
              <span class="inline-flex items-center gap-4px font-mono text-11px text-slate-400">
                <IntTermHelp term="watermark" label="增量水位" />
                <span>{{ selectedInst.watermarkStart || '-' }} → {{ selectedInst.watermarkEnd || '-' }}</span>
              </span>
            </div>

            <div class="mt-8px flex items-center justify-between text-11.5px text-slate-500 dark:text-slate-400">
              <span class="inline-flex items-center gap-6px font-500">
                <span>读写速率与背压监控</span>
                <IntTermHelp term="backpressure" />
              </span>
              <span
                v-if="selectedInst.savepointPath"
                class="inline-flex items-center gap-4px text-amber-600 dark:text-amber-300"
              >
                <IntTermHelp term="savepoint" label="已生成断点存档" />
              </span>
            </div>
            <div ref="chartEl" class="mt-4px h-175px w-full" />

            <NTabs type="line" size="small" class="mt-8px">
              <NTabPane name="log" :tab="`实时执行日志 (${logLineNum} 行)`">
                <div class="mb-6px flex items-center justify-between text-11px text-slate-400">
                  <span>{{ selectedInst.runStatus === 'RUNNING' ? '运行中每 4 秒自动刷新' : '已达终态' }}</span>
                  <NSpace size="small" align="center">
                    <NCheckbox v-model:checked="autoFollowLog" size="small">自动滚底</NCheckbox>
                    <NButton size="tiny" quaternary @click="inspectInstance(selectedInst)">手动刷新</NButton>
                  </NSpace>
                </div>
                <pre
                  ref="logPreEl"
                  class="h-210px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11.5px text-slate-200 whitespace-pre-wrap"
                  >{{ logText }}</pre
                >
              </NTabPane>
              <NTabPane name="hocon" tab="作业脚本（HOCON）">
                <div class="mb-6px flex items-center gap-8px text-11.5px text-slate-500 dark:text-slate-400">
                  <IntTermHelp term="hocon" label="本次执行作业脚本（HOCON）" />
                  <IntTermHelp term="config_shade" label="国密 SM4 脱敏" />
                </div>
                <pre class="h-215px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11.5px text-emerald-300">{{
                  selectedInst.renderedHoconMasked || '# 暂无作业脚本（HOCON）快照'
                }}</pre>
              </NTabPane>
            </NTabs>
          </template>
          <NEmpty v-else class="py-48px" description="暂无运行记录，点击右上角「立即运行」触发一次试跑" />
        </NSpin>
      </div>
    </div>
  </div>
</template>
