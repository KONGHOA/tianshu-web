<script setup lang="tsx">
import { computed, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchRerunTaskOpsInstance,
  fetchSavepointPauseTaskOpsInstance,
  fetchSavepointResumeTaskOpsInstance,
  fetchStopTaskOpsInstance,
  fetchSyncProcInstanceLineage,
  fetchTaskOpsInstanceChain,
  fetchTaskOpsInstanceDetail,
  fetchTaskOpsInstanceLogs,
  fetchTaskOpsInstances,
  fetchTaskOpsSummary
} from '@/service/api/ops/task';
import ProcTaskTranscodeReportDrawer from '@/views/processing/components/task-transcode-report-drawer.vue';
import {
  formatOpsCount,
  formatOpsDateTime,
  formatOpsDuration,
  formatOpsShortTime,
  getInstanceStatusMeta,
  getTriggerLabel,
  useOpsPermissions,
  useOpsViewScope
} from '../composables/use-ops-view-scope';

defineOptions({ name: 'TaskOpsInstancesPage' });

const route = useRoute();
const router = useRouter();
const { viewScope, maxAllowedScope, scopeOptions, setViewScope, syncScopeFromServer } = useOpsViewScope();
const { canControlDomain } = useOpsPermissions();

// ==================== 筛选状态（默认今日智能窗口） ====================
const bizDomain = ref<Api.TaskOps.BizDomain>('ALL');
const timePreset = ref<Api.TaskOps.TimePreset>('TODAY');
const customDateRange = ref<[number, number] | null>(null);
const subType = ref<Api.TaskOps.SubType | null>(null);
const statusFilter = ref<string | null>(null);
const keyword = ref('');
const pinnedTaskId = ref<CommonType.IdType | null>(null);
const pinnedTaskName = ref('');

const pageNum = ref(1);
const pageSize = ref(15);
const total = ref(0);
const loading = ref(false);
const rows = ref<Api.TaskOps.UnifiedInstance[]>([]);
const summary = ref<Api.TaskOps.UnifiedSummary | null>(null);
const actingId = ref<CommonType.IdType | null>(null);

// 右侧统一详情 / 日志 / 链路抽屉
const drawerShow = ref(false);
const drawerTab = ref<'overview' | 'logs' | 'code'>('overview');
const drawerLoading = ref(false);
const activeRow = ref<Api.TaskOps.UnifiedInstance | null>(null);
const activeDetail = ref<Api.TaskOps.InstanceDetailResp | null>(null);
const activeChain = ref<Api.TaskOps.InstanceChainResp | null>(null);
const activeLogs = ref<Api.TaskOps.InstanceLogResp | null>(null);
const logAutoPoll = ref(false);
let logPollTimer: ReturnType<typeof setInterval> | null = null;
let searchDebounce: ReturnType<typeof setTimeout> | null = null;

// 加工代码翻译率明细抽屉复用
const transcodeDrawerShow = ref(false);
const transcodeTaskId = ref<CommonType.IdType | null>(null);
const transcodeTaskName = ref('');

const subTypeOptions = computed(() => {
  const all = [
    { label: '贴源离线同步', value: 'OFFLINE_SYNC', domain: 'INTEGRATION' },
    { label: '贴源实时流', value: 'STREAMING_SYNC', domain: 'INTEGRATION' },
    { label: '单表清洗标化', value: 'SINGLE_STD', domain: 'PROCESSING' },
    { label: '多表融合建模', value: 'FUSION_MATRIX', domain: 'PROCESSING' }
  ];
  if (bizDomain.value === 'ALL') return all;
  return all.filter(item => item.domain === bizDomain.value);
});

const statusOptions = [
  { label: '运行中 / 排队', value: 'ACTIVE' },
  { label: '执行成功', value: 'SUCCESS' },
  { label: '异常 / 熔断', value: 'ABNORMAL' },
  { label: '执行失败', value: 'FAILED' },
  { label: '异常熔断', value: 'CIRCUIT_BROKEN' },
  { label: '断点暂停', value: 'PAUSED_SAVEPOINT' },
  { label: '已停止', value: 'STOPPED' },
  { label: '已取消', value: 'CANCELLED' }
];

function applyRouteQuery() {
  const qDomain = String(route.query.domain || '').toUpperCase();
  if (qDomain === 'INTEGRATION' || qDomain === 'PROCESSING' || qDomain === 'ALL') {
    bizDomain.value = qDomain as Api.TaskOps.BizDomain;
  }
  const qTaskId = route.query.taskId || route.query.jobId;
  if (qTaskId) {
    pinnedTaskId.value = String(qTaskId);
    pinnedTaskName.value = route.query.taskName ? String(route.query.taskName) : '';
    // 从具体任务下钻看历史记录时默认给近 7 天，避免今天还没跑过看到空态
    if (!route.query.timePreset) {
      timePreset.value = 'LAST_7D';
    }
  }
  const qStatus = String(route.query.status || '').toUpperCase();
  if (qStatus) {
    statusFilter.value = qStatus;
  }
  const qPreset = String(route.query.timePreset || '').toUpperCase();
  if (['TODAY', 'LAST_7D', 'LAST_30D', 'ALL', 'CUSTOM'].includes(qPreset)) {
    timePreset.value = qPreset as Api.TaskOps.TimePreset;
  }
}

async function loadSummary() {
  const { data, error } = await fetchTaskOpsSummary({
    bizDomain: bizDomain.value,
    viewScope: viewScope.value
  });
  if (!error && data) {
    summary.value = data;
    syncScopeFromServer(data);
  }
}

async function loadInstances() {
  loading.value = true;
  try {
    const params: Parameters<typeof fetchTaskOpsInstances>[0] = {
      bizDomain: bizDomain.value,
      viewScope: viewScope.value,
      timePreset: timePreset.value,
      subType: subType.value || undefined,
      status: statusFilter.value || undefined,
      keyword: keyword.value.trim() || undefined,
      taskId: pinnedTaskId.value || undefined,
      pageNum: pageNum.value,
      pageSize: pageSize.value
    };
    if (timePreset.value === 'CUSTOM' && customDateRange.value) {
      params.startTime = formatOpsDateTime(customDateRange.value[0]);
      params.endTime = formatOpsDateTime(customDateRange.value[1]);
    }
    const { data, error } = await fetchTaskOpsInstances(params);
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function refreshAll() {
  await loadSummary();
  await loadInstances();
}

function handleScopeChange(val: Api.TaskOps.ViewScope) {
  setViewScope(val);
  pageNum.value = 1;
  refreshAll();
}

function handleDomainChange(val: Api.TaskOps.BizDomain) {
  bizDomain.value = val;
  if (subType.value) {
    const stillValid = subTypeOptions.value.some(o => o.value === subType.value);
    if (!stillValid) subType.value = null;
  }
  pageNum.value = 1;
  refreshAll();
}

function handleTimePresetChange(val: Api.TaskOps.TimePreset) {
  timePreset.value = val;
  pageNum.value = 1;
  if (val !== 'CUSTOM') {
    loadInstances();
  } else if (customDateRange.value) {
    loadInstances();
  }
}

function handleCustomRangeConfirm() {
  if (customDateRange.value) {
    pageNum.value = 1;
    loadInstances();
  }
}

function handleKpiClick(targetStatus: string | null) {
  statusFilter.value = statusFilter.value === targetStatus ? null : targetStatus;
  if (targetStatus === 'SUCCESS' || targetStatus === 'ABNORMAL') {
    timePreset.value = 'TODAY';
  }
  pageNum.value = 1;
  loadInstances();
}

function clearPinnedTask() {
  pinnedTaskId.value = null;
  pinnedTaskName.value = '';
  pageNum.value = 1;
  loadInstances();
}

function handleKeywordInput() {
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => {
    pageNum.value = 1;
    loadInstances();
  }, 300);
}

// ==================== 实例运维操作 ====================

async function handleRerun(row: Api.TaskOps.UnifiedInstance, recoverFailureOnly = false) {
  actingId.value = row.instanceId;
  try {
    const { error } = await fetchRerunTaskOpsInstance(row.bizDomain, row.instanceId, recoverFailureOnly);
    if (!error) {
      window.$message?.success(`已触发「${row.taskName}」重新执行`);
      await refreshAll();
    }
  } finally {
    actingId.value = null;
  }
}

async function handleStop(row: Api.TaskOps.UnifiedInstance) {
  actingId.value = row.instanceId;
  try {
    const { error } = await fetchStopTaskOpsInstance(row.bizDomain, row.instanceId, false);
    if (!error) {
      window.$message?.success(`已中止运行实例 ${row.batchNo || row.instanceId}`);
      await refreshAll();
      if (drawerShow.value && activeRow.value?.instanceId === row.instanceId) {
        await openDrawer(row, drawerTab.value);
      }
    }
  } finally {
    actingId.value = null;
  }
}

async function handleSavepointPause(row: Api.TaskOps.UnifiedInstance) {
  actingId.value = row.instanceId;
  try {
    const { error } = await fetchSavepointPauseTaskOpsInstance(row.instanceId);
    if (!error) {
      window.$message?.success('已触发实时流断点存档暂停');
      await refreshAll();
    }
  } finally {
    actingId.value = null;
  }
}

async function handleSavepointResume(row: Api.TaskOps.UnifiedInstance) {
  actingId.value = row.instanceId;
  try {
    const { error } = await fetchSavepointResumeTaskOpsInstance(row.instanceId);
    if (!error) {
      window.$message?.success('已从断点位点恢复实时流运行');
      await refreshAll();
    }
  } finally {
    actingId.value = null;
  }
}

async function handleSyncLineage(row: Api.TaskOps.UnifiedInstance) {
  actingId.value = row.instanceId;
  try {
    const { data, error } = await fetchSyncProcInstanceLineage(row.instanceId);
    if (!error) {
      window.$message?.success(data?.message || '血缘补偿同步完成');
      await loadInstances();
      if (drawerShow.value && activeRow.value?.instanceId === row.instanceId) {
        await openDrawer(row, 'overview');
      }
    }
  } finally {
    actingId.value = null;
  }
}

// ==================== 详情 / 日志 / 链路抽屉 ====================

function stopLogPolling() {
  if (logPollTimer) {
    clearInterval(logPollTimer);
    logPollTimer = null;
  }
}

async function loadDrawerLogs(row: Api.TaskOps.UnifiedInstance) {
  const { data, error } = await fetchTaskOpsInstanceLogs(row.bizDomain, row.instanceId, {
    skipLineNum: 0,
    limit: 600
  });
  if (!error && data) {
    activeLogs.value = data;
  }
}

async function openDrawer(row: Api.TaskOps.UnifiedInstance, initialTab: 'overview' | 'logs' | 'code' = 'overview') {
  stopLogPolling();
  activeRow.value = row;
  drawerTab.value = initialTab;
  drawerShow.value = true;
  drawerLoading.value = true;
  activeDetail.value = null;
  activeChain.value = null;
  activeLogs.value = null;
  logAutoPoll.value = row.bizDomain === 'INTEGRATION' && (row.status === 'RUNNING' || row.status === 'PENDING');

  try {
    const [detailRes, chainRes, logRes] = await Promise.all([
      fetchTaskOpsInstanceDetail(row.bizDomain, row.instanceId),
      fetchTaskOpsInstanceChain(row.bizDomain, row.instanceId),
      fetchTaskOpsInstanceLogs(row.bizDomain, row.instanceId, { skipLineNum: 0, limit: 600 })
    ]);
    if (!detailRes.error && detailRes.data) activeDetail.value = detailRes.data;
    if (!chainRes.error && chainRes.data) activeChain.value = chainRes.data;
    if (!logRes.error && logRes.data) activeLogs.value = logRes.data;
  } finally {
    drawerLoading.value = false;
  }
}

watch([drawerShow, logAutoPoll], ([show, poll]) => {
  stopLogPolling();
  if (show && poll && activeRow.value) {
    const target = activeRow.value;
    logPollTimer = setInterval(() => {
      loadDrawerLogs(target);
    }, 3000);
  }
});

function openTranscodeReport(row: Api.TaskOps.UnifiedInstance) {
  transcodeTaskId.value = row.taskId;
  transcodeTaskName.value = row.taskName;
  transcodeDrawerShow.value = true;
}

const SUBMIT_CHANNEL_LABELS: Record<string, string> = {
  DOLPHIN_ZETA_REST: '定时调度 · 同步引擎',
  DOLPHIN_NATIVE_SEATUNNEL: '定时调度 · 原生算子',
  ZETA_REST: '同步计算集群直连',
  ZETA_DIRECT: '同步计算集群直连',
  LOCAL_FALLBACK: '本地安全直连执行'
};

const LOG_SOURCE_LABELS: Record<string, string> = {
  DOLPHINSCHEDULER: '定时调度引擎',
  SEATUNNEL_ZETA: '同步计算集群',
  ZETA_REST: '同步计算集群',
  TIANSHU_LOCAL: '平台运行日志'
};

function formatSubmitChannel(raw?: unknown): string {
  const key = String(raw || '').trim().toUpperCase();
  return SUBMIT_CHANNEL_LABELS[key] || (key ? '内置执行通道' : '内置执行');
}

function formatLogSource(raw?: string | null): string {
  const key = String(raw || '').trim().toUpperCase();
  return LOG_SOURCE_LABELS[key] || (key ? '平台日志' : '-');
}

function goReconcileBill(row: Api.TaskOps.UnifiedInstance) {
  drawerShow.value = false;
  router.push({
    path: '/governance/reconcile',
    query: {
      domain: row.bizDomain,
      ownerId: row.taskId ? String(row.taskId) : undefined,
      keyword: row.taskId ? undefined : row.taskCode || row.taskName,
      billId: row.reconcileBillId ? String(row.reconcileBillId) : undefined
    }
  });
}

// ==================== 7 列自适应实例表格 ====================

const columns = computed<DataTableColumns<Api.TaskOps.UnifiedInstance>>(() => [
  {
    title: '任务与类型',
    key: 'taskName',
    minWidth: 230,
    render: row => {
      const isInt = row.bizDomain === 'INTEGRATION';
      return (
        <div class="flex flex-col gap-3px py-2px">
          <div class="flex items-center gap-6px">
            <NTag size="tiny" bordered={false} type={isInt ? 'info' : 'primary'}>
              {row.subTypeLabel || (isInt ? '贴源同步' : '数据加工')}
            </NTag>
            <button
              type="button"
              class="truncate border-0 bg-transparent p-0 text-left text-13px font-medium text-slate-800 hover:text-primary dark:text-slate-100"
              onClick={() => openDrawer(row, 'overview')}
            >
              {row.taskName}
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-8px text-11.5px text-slate-500 dark:text-slate-400">
            <span class="font-mono">{row.batchNo || row.taskCode || `#${row.instanceId}`}</span>
            {row.ownerName ? <span>责任人：{row.ownerName}</span> : null}
          </div>
        </div>
      );
    }
  },
  {
    title: '触发与模式',
    key: 'triggerType',
    width: 120,
    render: row => (
      <div class="flex flex-col gap-2px text-12px">
        <span class="text-slate-700 dark:text-slate-200">{getTriggerLabel(row.triggerType)}</span>
        <span class="text-11.5px text-slate-400">{row.triggerBy || '系统调度'}</span>
      </div>
    )
  },
  {
    title: '执行状态',
    key: 'status',
    width: 112,
    render: row => {
      const meta = getInstanceStatusMeta(row.status);
      return (
        <div class="inline-flex items-center gap-6px">
          {meta.pulse ? <span class="h-7px w-7px animate-pulse rounded-full bg-sky-500" /> : null}
          <NTag size="small" bordered={false} type={meta.type}>
            {meta.label}
          </NTag>
        </div>
      );
    }
  },
  {
    title: '核心指标',
    key: 'domainMetrics',
    minWidth: 200,
    render: row => {
      const m = row.domainMetrics || {};
      if (row.bizDomain === 'INTEGRATION') {
        const dirty = Number(m.dirtyRows || 0);
        return (
          <div class="flex flex-col gap-2px text-12px tabular-nums">
            <div class="text-slate-700 dark:text-slate-200">
              读 <span class="font-mono font-medium">{formatOpsCount(m.readRows)}</span> → 写{' '}
              <span class="font-mono font-medium text-emerald-600 dark:text-emerald-400">
                {formatOpsCount(m.writeRows)}
              </span>
            </div>
            <div class="text-11.5px text-slate-400">
              {dirty > 0 ? <span class="text-amber-600">拦截脏行 {formatOpsCount(dirty)}</span> : '无脏数据拦截'}
              {row.targetTableName ? ` · ${row.targetTableName}` : ''}
            </div>
          </div>
        );
      }
      const prob = Number(m.problemRowCount || 0);
      const rate = m.transcodeOverallRate;
      const hasRate = rate !== undefined && rate !== null;
      return (
        <div class="flex flex-col gap-2px text-12px tabular-nums">
          <div class="flex flex-wrap items-center gap-6px text-slate-700 dark:text-slate-200">
            <span>
              输入 <span class="font-mono font-medium">{formatOpsCount(m.srcRowCount)}</span> → 产出{' '}
              <span class="font-mono font-medium text-emerald-600 dark:text-emerald-400">
                {formatOpsCount(m.targetRowCount)}
              </span>
            </span>
            {hasRate ? (
              <button
                type="button"
                class="cursor-pointer rounded bg-indigo-50 px-5px py-1px font-mono text-11px font-medium text-indigo-600 border-0 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                onClick={() => openTranscodeReport(row)}
              >
                译 {Number(rate).toFixed(1)}%
              </button>
            ) : null}
          </div>
          <div class="text-11.5px text-slate-400">
            {prob > 0 ? <span class="text-rose-500">隔离问题 {formatOpsCount(prob)} 行</span> : '守恒无问题行'}
            {row.targetTableName ? ` · ${row.targetTableName}` : ''}
          </div>
        </div>
      );
    }
  },
  {
    title: '对账与血缘',
    key: 'reconcileStatus',
    width: 132,
    render: row => {
      const recon = (row.reconcileStatus || '').toUpperCase();
      const reconTag =
        recon === 'WRITTEN_OFF' || recon === 'MATCHED'
          ? { type: 'success' as const, label: '已平账' }
          : recon === 'FAILED' || recon === 'DIFF'
            ? { type: 'error' as const, label: '存在差异' }
            : { type: 'default' as const, label: '未核账' };
      return (
        <div class="flex flex-col gap-3px">
          <div>
            {row.reconcileBillId ? (
              <NButton text size="tiny" type={reconTag.type === 'error' ? 'error' : 'primary'} onClick={() => goReconcileBill(row)}>
                {reconTag.label} ↗
              </NButton>
            ) : (
              <span class="text-11.5px text-slate-400">{reconTag.label}</span>
            )}
          </div>
          <span class="text-11px text-slate-400">
            血缘：{row.lineageSynced === '1' ? '已上报' : '待同步'}
          </span>
        </div>
      );
    }
  },
  {
    title: '运行时间与耗时',
    key: 'startTime',
    width: 158,
    render: row => (
      <div class="flex flex-col gap-2px text-12px tabular-nums">
        <span class="font-mono text-slate-700 dark:text-slate-200">{formatOpsShortTime(row.startTime)}</span>
        <span class="text-11.5px text-slate-400">
          {formatOpsDuration(row.durationMs)}
          {row.bizDate ? ` · 业务日 ${row.bizDate}` : ''}
        </span>
      </div>
    )
  },
  {
    title: '操作',
    key: 'actions',
    width: 196,
    align: 'right',
    fixed: 'right',
    render: row => {
      const canCtrl = canControlDomain(row.bizDomain);
      const isRunning = row.status === 'RUNNING' || row.status === 'PENDING';
      const isStream = row.subType === 'STREAMING_SYNC';
      const isPaused = row.status === 'PAUSED_SAVEPOINT';
      const busy = actingId.value === row.instanceId;

      return (
        <NSpace justify="end" size={6} wrap={false}>
          <NButton size="tiny" quaternary type="primary" onClick={() => openDrawer(row, 'overview')}>
            详情
          </NButton>
          <NButton size="tiny" quaternary onClick={() => openDrawer(row, 'logs')}>
            日志
          </NButton>
          {canCtrl && isRunning ? (
            <NPopconfirm onPositiveClick={() => handleStop(row)}>
              {{
                default: () => `确认中止「${row.taskName}」当前运行实例？`,
                trigger: () => (
                  <NButton size="tiny" quaternary type="error" loading={busy}>
                    中止
                  </NButton>
                )
              }}
            </NPopconfirm>
          ) : null}
          {canCtrl && isRunning && isStream ? (
            <NTooltip>
              {{
                default: () => '实时流断点存档暂停（Savepoint）',
                trigger: () => (
                  <NButton size="tiny" quaternary type="warning" loading={busy} onClick={() => handleSavepointPause(row)}>
                    断点暂停
                  </NButton>
                )
              }}
            </NTooltip>
          ) : null}
          {canCtrl && isPaused && row.bizDomain === 'INTEGRATION' ? (
            <NButton size="tiny" quaternary type="success" loading={busy} onClick={() => handleSavepointResume(row)}>
              恢复
            </NButton>
          ) : null}
          {canCtrl && !isRunning && !isPaused ? (
            <NPopconfirm onPositiveClick={() => handleRerun(row, false)}>
              {{
                default: () => `确认按同参数重新运行「${row.taskName}」？`,
                trigger: () => (
                  <NButton size="tiny" quaternary loading={busy}>
                    重跑
                  </NButton>
                )
              }}
            </NPopconfirm>
          ) : null}
        </NSpace>
      );
    }
  }
]);

const activeCodeBlock = computed(() => {
  if (!activeRow.value) return '';
  if (activeRow.value.bizDomain === 'PROCESSING') {
    return activeLogs.value?.executedSql || activeDetail.value?.detail?.instance?.executedSql || '-- 暂无下推 SQL 快照';
  }
  return activeDetail.value?.detail?.instance?.renderedHoconMasked || '# 暂无脱敏作业配置快照';
});

let firstMountHandled = false;
onMounted(() => {
  firstMountHandled = true;
  applyRouteQuery();
  refreshAll();
});

onActivated(() => {
  if (firstMountHandled) {
    firstMountHandled = false;
    return;
  }
  applyRouteQuery();
  refreshAll();
});

onBeforeUnmount(() => {
  stopLogPolling();
  if (searchDebounce) clearTimeout(searchDebounce);
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-12px">
    <!-- 顶部主栏：标题 + 多用户视角胶囊 -->
    <section
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/80 bg-white px-18px py-12px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <div class="flex flex-col gap-2px">
        <div class="flex items-center gap-8px">
          <h2 class="m-0 text-16px font-semibold text-slate-900 dark:text-slate-100">运行实例</h2>
          <NTag size="small" :bordered="false" type="info">贴源同步 · 数据加工</NTag>
        </div>
        <span class="text-12px text-slate-500 dark:text-slate-400">
          统一跟踪生产运行批次、实时日志、代码翻译率与上下游链路（默认展示今日运行及跨天在途实例）
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-10px">
        <NRadioGroup :value="viewScope" size="small" @update:value="handleScopeChange">
          <NRadioButton v-for="opt in scopeOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </NRadioButton>
        </NRadioGroup>
        <NButton size="small" secondary @click="router.push('/ops/schedules')">定时调度与水位</NButton>
        <NButton size="small" :loading="loading" @click="refreshAll">刷新</NButton>
      </div>
    </section>

    <!-- 4 格轻量化 KPI 条（随视角联动，点击一键反滤） -->
    <section class="grid grid-cols-2 gap-10px lg:grid-cols-4">
      <button
        type="button"
        class="flex flex-col gap-4px rd-12px border bg-white px-16px py-12px text-left transition-all hover:border-sky-300 dark:bg-[#1c1c1e]"
        :class="
          statusFilter === 'ACTIVE'
            ? 'border-sky-500 ring-2 ring-sky-500/15'
            : 'border-slate-200/80 dark:border-white/10'
        "
        @click="handleKpiClick('ACTIVE')"
      >
        <span class="text-12px text-slate-500 dark:text-slate-400">运行中实例</span>
        <div class="flex items-baseline gap-8px tabular-nums">
          <span class="text-24px font-semibold text-sky-600 dark:text-sky-400">
            {{ summary?.runningCount ?? 0 }}
          </span>
          <span class="text-11.5px text-slate-400">
            贴源 {{ summary?.intRunningCount ?? 0 }} · 加工 {{ summary?.procRunningCount ?? 0 }}
          </span>
        </div>
      </button>

      <button
        type="button"
        class="flex flex-col gap-4px rd-12px border bg-white px-16px py-12px text-left transition-all hover:border-emerald-300 dark:bg-[#1c1c1e]"
        :class="
          statusFilter === 'SUCCESS'
            ? 'border-emerald-500 ring-2 ring-emerald-500/15'
            : 'border-slate-200/80 dark:border-white/10'
        "
        @click="handleKpiClick('SUCCESS')"
      >
        <span class="text-12px text-slate-500 dark:text-slate-400">今日成功批次</span>
        <div class="flex items-baseline gap-8px tabular-nums">
          <span class="text-24px font-semibold text-emerald-600 dark:text-emerald-400">
            {{ summary?.todaySuccessCount ?? 0 }}
          </span>
          <span class="text-11.5px text-slate-400">成功率 {{ (summary?.todaySuccessRate ?? 100).toFixed(1) }}%</span>
        </div>
      </button>

      <button
        type="button"
        class="flex flex-col gap-4px rd-12px border px-16px py-12px text-left transition-all hover:border-rose-300"
        :class="[
          (summary?.todayFailedCount ?? 0) > 0 ? 'bg-rose-50/40 dark:bg-rose-950/20' : 'bg-white dark:bg-[#1c1c1e]',
          statusFilter === 'ABNORMAL'
            ? 'border-rose-500 ring-2 ring-rose-500/15'
            : 'border-slate-200/80 dark:border-white/10'
        ]"
        @click="handleKpiClick('ABNORMAL')"
      >
        <span class="text-12px text-slate-500 dark:text-slate-400">今日异常 / 熔断</span>
        <div class="flex items-baseline gap-8px tabular-nums">
          <span
            class="text-24px font-semibold"
            :class="
              (summary?.todayFailedCount ?? 0) > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-700 dark:text-slate-200'
            "
          >
            {{ summary?.todayFailedCount ?? 0 }}
          </span>
          <span class="text-11.5px text-slate-400">
            熔断 {{ summary?.todayCircuitBrokenCount ?? 0 }} · 待处理告警 {{ summary?.openAlertCount ?? 0 }}
          </span>
        </div>
      </button>

      <button
        type="button"
        class="flex flex-col gap-4px rd-12px border border-slate-200/80 bg-white px-16px py-12px text-left transition-all hover:border-slate-300 dark:border-white/10 dark:bg-[#1c1c1e]"
        @click="handleKpiClick(null)"
      >
        <span class="text-12px text-slate-500 dark:text-slate-400">今日处理总量（行）</span>
        <div class="flex items-baseline gap-8px tabular-nums">
          <span class="font-mono text-22px font-semibold text-slate-900 dark:text-slate-100">
            {{ formatOpsCount(summary?.todayProcessedRows ?? 0) }}
          </span>
          <span class="truncate text-11.5px text-slate-400">
            贴源 {{ formatOpsCount(summary?.intTodayRows ?? 0) }} · 加工
            {{ formatOpsCount(summary?.procTodayRows ?? 0) }}
          </span>
        </div>
      </button>
    </section>

    <!-- 筛选条 + 统一实例表 -->
    <section
      class="flex flex-col gap-12px rd-12px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <NRadioGroup :value="timePreset" size="small" @update:value="handleTimePresetChange">
            <NRadioButton value="TODAY">今日</NRadioButton>
            <NRadioButton value="LAST_7D">近 7 天</NRadioButton>
            <NRadioButton value="LAST_30D">近 30 天</NRadioButton>
            <NRadioButton value="ALL">全部</NRadioButton>
            <NRadioButton value="CUSTOM">自定义</NRadioButton>
          </NRadioGroup>

          <NDatePicker
            v-if="timePreset === 'CUSTOM'"
            v-model:value="customDateRange"
            type="datetimerange"
            size="small"
            clearable
            class="w-320px"
            @confirm="handleCustomRangeConfirm"
          />

          <NRadioGroup :value="bizDomain" size="small" @update:value="handleDomainChange">
            <NRadioButton value="ALL">全部域</NRadioButton>
            <NRadioButton value="INTEGRATION">贴源同步</NRadioButton>
            <NRadioButton value="PROCESSING">数据加工</NRadioButton>
          </NRadioGroup>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="subType"
            size="small"
            clearable
            placeholder="运行模式"
            :options="subTypeOptions"
            class="w-138px"
            @update:value="
              () => {
                pageNum = 1;
                loadInstances();
              }
            "
          />
          <NSelect
            v-model:value="statusFilter"
            size="small"
            clearable
            placeholder="执行状态"
            :options="statusOptions"
            class="w-128px"
            @update:value="
              () => {
                pageNum = 1;
                loadInstances();
              }
            "
          />
          <NInput
            v-model:value="keyword"
            size="small"
            clearable
            placeholder="搜索任务名 / 编码 / 批次号"
            class="w-210px"
            @update:value="handleKeywordInput"
          />
        </div>
      </div>

      <!-- 下钻任务固定筛选胶囊 -->
      <div v-if="pinnedTaskId" class="flex items-center gap-8px text-12px">
        <NTag size="small" closable type="info" @close="clearPinnedTask">
          已筛选任务：{{ pinnedTaskName || `#${pinnedTaskId}` }}
        </NTag>
      </div>

      <!-- 智能空态引导（今日无实例时永不冷冰冰发白） -->
      <div
        v-if="!loading && rows.length === 0 && timePreset === 'TODAY'"
        class="flex flex-col items-center justify-center gap-10px rd-10px border border-dashed border-slate-200 bg-slate-50/60 px-20px py-32px text-center dark:border-white/10 dark:bg-white/[0.02]"
      >
        <div class="text-14px font-medium text-slate-700 dark:text-slate-200">今日暂无已执行实例</div>
        <div class="text-12.5px text-slate-500 dark:text-slate-400">
          当前视角共有
          <span class="font-medium text-slate-700 dark:text-slate-200">{{ summary?.publishedTaskCount ?? 0 }}</span>
          个已发布任务
          <template v-if="summary?.lastActivityTime">
            ，最近一次运行于
            <span class="font-mono font-medium">{{ formatOpsShortTime(summary.lastActivityTime) }}</span>
          </template>
          <template v-else>，当前视角下尚未产生历史执行批次</template>
        </div>
        <NSpace :size="8">
          <NButton size="small" type="primary" secondary @click="handleTimePresetChange('LAST_7D')">
            查看近 7 天
          </NButton>
          <NButton size="small" secondary @click="handleTimePresetChange('ALL')">查看全部历史</NButton>
          <NButton
            v-if="viewScope === 'MINE' && maxAllowedScope !== 'MINE'"
            size="small"
            quaternary
            @click="handleScopeChange('DEPT')"
          >
            切换到本部门
          </NButton>
        </NSpace>
      </div>

      <template v-else>
        <NDataTable
          :columns="columns"
          :data="rows"
          :loading="loading"
          :row-key="r => `${r.bizDomain}-${r.instanceId}`"
          :scroll-x="1080"
          :bordered="false"
          size="small"
        />

        <div class="flex items-center justify-between pt-4px text-12px text-slate-500">
          <span>共 {{ total }} 条运行实例</span>
          <NPagination
            v-model:page="pageNum"
            v-model:page-size="pageSize"
            :item-count="total"
            :page-sizes="[15, 30, 50]"
            show-size-picker
            size="small"
            @update:page="loadInstances"
            @update:page-size="
              () => {
                pageNum = 1;
                loadInstances();
              }
            "
          />
        </div>
      </template>
    </section>

    <!-- 右侧统一实例详情、上下游链路与日志抽屉 -->
    <NDrawer v-model:show="drawerShow" :width="780" placement="right">
      <NDrawerContent v-if="activeRow" closable :native-scrollbar="false">
        <template #header>
          <div class="flex flex-wrap items-center gap-8px">
            <NTag size="small" :bordered="false" :type="activeRow.bizDomain === 'INTEGRATION' ? 'info' : 'primary'">
              {{ activeRow.subTypeLabel }}
            </NTag>
            <span class="text-15px font-semibold">{{ activeRow.taskName }}</span>
            <NTag size="small" :bordered="false" :type="getInstanceStatusMeta(activeRow.status).type">
              {{ getInstanceStatusMeta(activeRow.status).label }}
            </NTag>
          </div>
        </template>

        <NSpin :show="drawerLoading">
          <!-- 公共概览头 -->
          <div
            class="mb-12px grid grid-cols-2 gap-8px rd-10px bg-slate-50 p-12px text-12px sm:grid-cols-4 dark:bg-white/[0.03]"
          >
            <div>
              <div class="text-slate-400">批次号</div>
              <div class="mt-2px truncate font-mono font-medium">{{ activeRow.batchNo || '-' }}</div>
            </div>
            <div>
              <div class="text-slate-400">责任人 / 触发人</div>
              <div class="mt-2px font-medium">
                {{ activeRow.ownerName || '-' }}
                <span class="text-slate-400">/ {{ activeRow.triggerBy || '-' }}</span>
              </div>
            </div>
            <div>
              <div class="text-slate-400">开始时间</div>
              <div class="mt-2px font-mono">{{ formatOpsDateTime(activeRow.startTime) }}</div>
            </div>
            <div>
              <div class="text-slate-400">耗时 / 业务日</div>
              <div class="mt-2px font-mono">
                {{ formatOpsDuration(activeRow.durationMs) }} · {{ activeRow.bizDate || '-' }}
              </div>
            </div>
          </div>

          <NAlert v-if="activeRow.errorMsg" type="error" :bordered="false" class="mb-12px">
            {{ activeRow.errorMsg }}
          </NAlert>

          <NTabs v-model:value="drawerTab" type="line" animated>
            <!-- Tab 1: 领域指标与上下游链路 -->
            <NTabPane name="overview" tab="运行概览与上下游链路">
              <div class="flex flex-col gap-14px pt-4px">
                <!-- 领域专属指标卡片 -->
                <div v-if="activeRow.bizDomain === 'INTEGRATION'" class="grid grid-cols-2 gap-8px sm:grid-cols-4">
                  <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                    <div class="text-11.5px text-slate-400">源端读取</div>
                    <div class="mt-2px font-mono text-16px font-semibold">
                      {{ formatOpsCount(activeRow.domainMetrics?.readRows) }}
                    </div>
                  </div>
                  <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                    <div class="text-11.5px text-slate-400">目标写入</div>
                    <div class="mt-2px font-mono text-16px font-semibold text-emerald-600">
                      {{ formatOpsCount(activeRow.domainMetrics?.writeRows) }}
                    </div>
                  </div>
                  <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                    <div class="text-11.5px text-slate-400">脏数据拦截</div>
                    <div class="mt-2px font-mono text-16px font-semibold text-amber-600">
                      {{ formatOpsCount(activeRow.domainMetrics?.dirtyRows) }}
                    </div>
                  </div>
                  <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                    <div class="text-11.5px text-slate-400">执行通道</div>
                    <div class="mt-2px truncate text-13px font-medium">
                      {{ formatSubmitChannel(activeRow.domainMetrics?.submitChannel) }}
                    </div>
                  </div>
                </div>

                <div v-else class="flex flex-col gap-10px">
                  <div class="grid grid-cols-2 gap-8px sm:grid-cols-4">
                    <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                      <div class="text-11.5px text-slate-400">源输入行</div>
                      <div class="mt-2px font-mono text-16px font-semibold">
                        {{ formatOpsCount(activeRow.domainMetrics?.srcRowCount) }}
                      </div>
                    </div>
                    <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                      <div class="text-11.5px text-slate-400">合规产出行</div>
                      <div class="mt-2px font-mono text-16px font-semibold text-emerald-600">
                        {{ formatOpsCount(activeRow.domainMetrics?.targetRowCount) }}
                      </div>
                    </div>
                    <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                      <div class="text-11.5px text-slate-400">去重吸收</div>
                      <div class="mt-2px font-mono text-16px font-semibold text-sky-600">
                        {{ formatOpsCount(activeRow.domainMetrics?.dedupRowCount) }}
                      </div>
                    </div>
                    <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                      <div class="text-11.5px text-slate-400">隔离问题行</div>
                      <div class="mt-2px font-mono text-16px font-semibold text-rose-600">
                        {{ formatOpsCount(activeRow.domainMetrics?.problemRowCount) }}
                      </div>
                    </div>
                  </div>

                  <div
                    class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-slate-200/80 px-12px py-8px text-12.5px dark:border-white/10"
                  >
                    <div>
                      代码字段翻译率：
                      <span
                        v-if="
                          activeRow.domainMetrics?.transcodeOverallRate !== undefined &&
                          activeRow.domainMetrics?.transcodeOverallRate !== null
                        "
                        class="font-mono font-semibold text-indigo-600"
                      >
                        {{ Number(activeRow.domainMetrics.transcodeOverallRate).toFixed(1) }}%
                      </span>
                      <span v-else class="text-slate-400">无代码列快照</span>
                    </div>
                    <NSpace :size="8">
                      <NButton size="tiny" secondary type="primary" @click="openTranscodeReport(activeRow)">
                        查看翻译率与原地补码
                      </NButton>
                      <NButton
                        v-if="canControlDomain('PROCESSING') && activeRow.lineageSynced !== '1'"
                        size="tiny"
                        secondary
                        :loading="actingId === activeRow.instanceId"
                        @click="handleSyncLineage(activeRow)"
                      >
                        补偿上报血缘
                      </NButton>
                    </NSpace>
                  </div>
                </div>

                <!-- 上下游端到端运行链路 -->
                <div class="rd-10px border border-slate-200/80 p-12px dark:border-white/10">
                  <div class="mb-10px text-13px font-semibold text-slate-800 dark:text-slate-100">
                    上下游链路与数据对账关联
                  </div>
                  <div class="flex flex-col gap-8px text-12px">
                    <div
                      v-if="activeChain?.upstream"
                      class="flex items-center justify-between rd-8px bg-sky-50/70 px-12px py-8px dark:bg-sky-950/30"
                    >
                      <div>
                        <span class="mr-6px font-medium text-sky-700 dark:text-sky-300">上游贴源同步</span>
                        <span>{{ activeChain.upstream.jobName }}</span>
                        <span class="ml-6px font-mono text-11.5px text-slate-500">
                          → {{ activeChain.upstream.targetTableName }}
                        </span>
                      </div>
                      <NButton
                        v-if="activeChain.upstream.instance"
                        size="tiny"
                        text
                        type="primary"
                        @click="openDrawer(activeChain.upstream.instance, 'overview')"
                      >
                        查看最近同步批次 ↗
                      </NButton>
                    </div>

                    <div
                      class="flex items-center justify-between rd-8px bg-slate-50 px-12px py-8px dark:bg-white/[0.04]"
                    >
                      <div>
                        <span class="mr-6px font-medium text-slate-700 dark:text-slate-200">本批次对账单</span>
                        <template v-if="activeChain?.reconcileBill">
                          <span class="font-mono">{{ activeChain.reconcileBill.providerBillNo }}</span>
                          <span class="ml-8px text-slate-500">
                            {{ formatOpsCount(activeChain.reconcileBill.sourceCount) }} →
                            {{ formatOpsCount(activeChain.reconcileBill.targetCount) }}
                          </span>
                        </template>
                        <span v-else class="text-slate-400">暂无关联对账单</span>
                      </div>
                      <NButton
                        v-if="activeChain?.reconcileBill"
                        size="tiny"
                        text
                        type="primary"
                        @click="goReconcileBill(activeRow)"
                      >
                        前往对账中心 ↗
                      </NButton>
                    </div>

                    <div
                      v-if="activeChain?.downstream && activeChain.downstream.length > 0"
                      class="flex flex-col gap-6px"
                    >
                      <div class="text-11.5px font-medium text-slate-500">下游关联数据处理实例</div>
                      <div
                        v-for="item in activeChain.downstream"
                        :key="item.instance.instanceId"
                        class="flex items-center justify-between rd-8px bg-indigo-50/60 px-12px py-8px dark:bg-indigo-950/30"
                      >
                        <div class="flex items-center gap-8px">
                          <NTag size="tiny" :bordered="false" :type="getInstanceStatusMeta(item.instance.status).type">
                            {{ getInstanceStatusMeta(item.instance.status).label }}
                          </NTag>
                          <span>{{ item.instance.taskName }}</span>
                          <span class="font-mono text-11px text-slate-400">
                            {{ formatOpsShortTime(item.instance.startTime) }}
                          </span>
                        </div>
                        <NButton size="tiny" text type="primary" @click="openDrawer(item.instance, 'overview')">
                          下钻查看 ↗
                        </NButton>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </NTabPane>

            <!-- Tab 2: 运行日志 -->
            <NTabPane name="logs" tab="运行日志">
              <div class="mb-8px flex items-center justify-between text-12px">
                <span class="text-slate-500">
                  日志来源：{{ formatLogSource(activeLogs?.source) }} · 共 {{ activeLogs?.lineNum ?? 0 }} 行
                </span>
                <NSpace align="center" :size="10">
                  <span v-if="activeRow.bizDomain === 'INTEGRATION'" class="inline-flex items-center gap-6px">
                    <span class="text-slate-500">3s 增量拉流</span>
                    <NSwitch v-model:value="logAutoPoll" size="small" />
                  </span>
                  <NButton size="tiny" secondary @click="loadDrawerLogs(activeRow)">刷新日志</NButton>
                </NSpace>
              </div>
              <NScrollbar style="max-height: 460px" class="min-h-240px rd-8px bg-[#0f172a] p-14px">
                <pre class="m-0 whitespace-pre-wrap break-all font-mono text-12px leading-22px text-slate-100">{{
                  activeLogs?.message || '[暂无日志输出]'
                }}</pre>
              </NScrollbar>
            </NTabPane>

            <!-- Tab 3: 下推 SQL / 作业配置 -->
            <NTabPane name="code" :tab="activeRow.bizDomain === 'PROCESSING' ? '执行 SQL 快照' : '脱敏作业配置'">
              <NScrollbar style="max-height: 480px" class="min-h-240px rd-8px bg-[#0f172a] p-14px">
                <pre class="m-0 whitespace-pre-wrap break-all font-mono text-12px leading-22px text-emerald-200">{{
                  activeCodeBlock
                }}</pre>
              </NScrollbar>
            </NTabPane>
          </NTabs>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 复用加工代码字段翻译率与原地补码抽屉 -->
    <ProcTaskTranscodeReportDrawer
      v-model:show="transcodeDrawerShow"
      :task-id="transcodeTaskId"
      :task-name="transcodeTaskName"
    />
  </div>
</template>
