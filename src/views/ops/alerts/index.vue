<script setup lang="tsx">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NSwitch, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteTaskOpsAlertRule,
  fetchHandleTaskOpsAlertEvent,
  fetchHandleTaskOpsSchemaGate,
  fetchRunTaskOpsProbesNow,
  fetchSaveTaskOpsAlertRule,
  fetchTaskOpsAlertEvents,
  fetchTaskOpsAlertRules,
  fetchTaskOpsLatestProbes,
  fetchTaskOpsSchemaGates,
  fetchTaskOpsSummary
} from '@/service/api/ops/task';
import {
  formatOpsDateTime,
  formatOpsShortTime,
  useOpsPermissions,
  useOpsViewScope
} from '../composables/use-ops-view-scope';

defineOptions({ name: 'TaskOpsAlertsPage' });

const route = useRoute();
const router = useRouter();
const { viewScope, scopeOptions, setViewScope, syncScopeFromServer } = useOpsViewScope();
const { canIntAlert, canProcControl, canHandleAlertDomain, canViewMonitorEngine } = useOpsPermissions();

const activeTab = ref<'events' | 'rules' | 'gates'>('events');

// ==================== Tab 1: 运行告警事件 ====================
const evDomain = ref<Api.TaskOps.BizDomain>('ALL');
const evStatus = ref<string | null>('OPEN');
const evSeverity = ref<string | null>(null);
const evKeyword = ref('');
const evPageNum = ref(1);
const evPageSize = ref(15);
const evTotal = ref(0);
const evLoading = ref(false);
const evRows = ref<Api.TaskOps.AlertEvent[]>([]);

const handleModalShow = ref(false);
const handleTarget = ref<Api.TaskOps.AlertEvent | null>(null);
const handleAction = ref<'ACK' | 'SILENCED' | 'RESOLVED'>('RESOLVED');
const handleOpinion = ref('');
const handleSaving = ref(false);

// ==================== Tab 2: 告警策略规则 ====================
const ruleDomain = ref<Api.TaskOps.BizDomain>('ALL');
const ruleLoading = ref(false);
const ruleRows = ref<Api.TaskOps.AlertRule[]>([]);

const ruleModalShow = ref(false);
const ruleSaving = ref(false);
const ruleForm = ref<Api.TaskOps.AlertRule>({
  ruleName: '',
  bizDomain: 'INTEGRATION',
  alertCategory: 'STREAM_ANOMALY',
  severity: 'WARN',
  notifyChannels: 'IN_APP',
  silenceMinutes: 15,
  enabled: '1',
  remark: ''
});

const alertCategoryOptions = [
  { label: '通道连续探活失败', value: 'CHANNEL_DOWN', domain: 'INTEGRATION' },
  { label: '实时流断流 / 低流量', value: 'STREAM_ANOMALY', domain: 'INTEGRATION' },
  { label: '同步数据积压超限', value: 'BACKLOG_HIGH', domain: 'INTEGRATION' },
  { label: '批处理运行超时', value: 'BATCH_DELAY', domain: 'INTEGRATION' },
  { label: '异常脏数据超阈值', value: 'QUALITY_BREACH', domain: 'INTEGRATION' },
  { label: '数据对账不平', value: 'RECONCILE_FAIL', domain: 'INTEGRATION' },
  { label: '加工任务失败或异常熔断', value: 'PROC_TASK_FAILED', domain: 'PROCESSING' }
];

const categoryLabelMap = Object.fromEntries(alertCategoryOptions.map(o => [o.value, o.label]));

// ==================== Tab 3: 源端表结构门禁 & 通道探活 ====================
const gateStatus = ref<string | null>('OPEN');
const gateLoading = ref(false);
const gateRows = ref<Api.TaskOps.SchemaGateEvent[]>([]);
const probeLoading = ref(false);
const probeRunning = ref(false);
const probeRows = ref<Api.TaskOps.ChannelProbeLog[]>([]);

function applyRouteQuery() {
  const qTab = String(route.query.tab || '').toLowerCase();
  if (qTab === 'gates' || qTab === 'probes') activeTab.value = 'gates';
  else if (qTab === 'rules') activeTab.value = 'rules';
  else if (qTab === 'alerts' || qTab === 'events') activeTab.value = 'events';
}

async function syncScopeCaps() {
  const { data, error } = await fetchTaskOpsSummary({ bizDomain: evDomain.value, viewScope: viewScope.value });
  if (!error && data) syncScopeFromServer(data);
}

async function loadEvents() {
  evLoading.value = true;
  try {
    const { data, error } = await fetchTaskOpsAlertEvents({
      bizDomain: evDomain.value,
      viewScope: viewScope.value,
      handleStatus: evStatus.value || undefined,
      severity: evSeverity.value || undefined,
      keyword: evKeyword.value.trim() || undefined,
      pageNum: evPageNum.value,
      pageSize: evPageSize.value
    });
    if (!error && data) {
      evRows.value = data.rows || [];
      evTotal.value = Number(data.total || 0);
    }
  } finally {
    evLoading.value = false;
  }
}

async function loadRules() {
  ruleLoading.value = true;
  try {
    const { data, error } = await fetchTaskOpsAlertRules({ bizDomain: ruleDomain.value });
    if (!error && data) ruleRows.value = data;
  } finally {
    ruleLoading.value = false;
  }
}

async function loadGatesAndProbes() {
  gateLoading.value = true;
  probeLoading.value = true;
  try {
    const [gRes, pRes] = await Promise.all([
      fetchTaskOpsSchemaGates({ handleStatus: gateStatus.value || undefined }),
      fetchTaskOpsLatestProbes()
    ]);
    if (!gRes.error && gRes.data) gateRows.value = gRes.data;
    if (!pRes.error && pRes.data) probeRows.value = pRes.data;
  } finally {
    gateLoading.value = false;
    probeLoading.value = false;
  }
}

async function loadCurrentTab() {
  if (activeTab.value === 'events') {
    await syncScopeCaps();
    await loadEvents();
  } else if (activeTab.value === 'rules') {
    await loadRules();
  } else {
    await loadGatesAndProbes();
  }
}

function handleScopeChange(val: Api.TaskOps.ViewScope) {
  setViewScope(val);
  evPageNum.value = 1;
  loadEvents();
}

const openAlertCount = computed(() => evRows.value.filter(e => e.handleStatus === 'OPEN').length);
const openGateCount = computed(() => gateRows.value.filter(g => g.handleStatus === 'OPEN').length);

async function quickAckEvent(row: Api.TaskOps.AlertEvent) {
  const { error } = await fetchHandleTaskOpsAlertEvent(row.eventId, {
    handleStatus: 'ACK',
    opinion: '已一键确认知悉'
  });
  if (!error) {
    window.$message?.success('已确认该运行告警');
    await loadEvents();
  }
}

function openHandleModal(row: Api.TaskOps.AlertEvent, action: 'ACK' | 'SILENCED' | 'RESOLVED') {
  handleTarget.value = row;
  handleAction.value = action;
  handleOpinion.value = action === 'RESOLVED' ? '已排查确认并恢复' : '';
  handleModalShow.value = true;
}

async function submitHandleEvent() {
  if (!handleTarget.value) return;
  handleSaving.value = true;
  try {
    const { error } = await fetchHandleTaskOpsAlertEvent(handleTarget.value.eventId, {
      handleStatus: handleAction.value,
      opinion: handleOpinion.value.trim()
    });
    if (!error) {
      window.$message?.success('告警事件处置状态已更新');
      handleModalShow.value = false;
      await loadEvents();
    }
  } finally {
    handleSaving.value = false;
  }
}

// 规则管理
const canCreateAnyRule = computed(() => canIntAlert.value || canProcControl.value);

function openCreateRule() {
  const defaultDom: Api.TaskOps.BizDomain = canIntAlert.value ? 'INTEGRATION' : 'PROCESSING';
  ruleForm.value = {
    ruleName: '',
    bizDomain: defaultDom,
    alertCategory: defaultDom === 'PROCESSING' ? 'PROC_TASK_FAILED' : 'STREAM_ANOMALY',
    severity: defaultDom === 'PROCESSING' ? 'CRITICAL' : 'WARN',
    notifyChannels: 'IN_APP',
    silenceMinutes: 15,
    enabled: '1',
    remark: ''
  };
  ruleModalShow.value = true;
}

function openEditRule(row: Api.TaskOps.AlertRule) {
  ruleForm.value = { ...row };
  ruleModalShow.value = true;
}

async function submitSaveRule() {
  if (!ruleForm.value.ruleName?.trim()) {
    window.$message?.warning('请填写规则名称');
    return;
  }
  ruleSaving.value = true;
  try {
    const { error } = await fetchSaveTaskOpsAlertRule(ruleForm.value);
    if (!error) {
      window.$message?.success('告警规则已保存');
      ruleModalShow.value = false;
      await loadRules();
    }
  } finally {
    ruleSaving.value = false;
  }
}

async function toggleRuleEnabled(row: Api.TaskOps.AlertRule, enabled: boolean) {
  const { error } = await fetchSaveTaskOpsAlertRule({ ...row, enabled: enabled ? '1' : '0' });
  if (!error) {
    window.$message?.success(enabled ? '告警规则已启用' : '告警规则已停用');
    await loadRules();
  }
}

async function deleteRule(row: Api.TaskOps.AlertRule) {
  if (!row.ruleId) return;
  const { error } = await fetchDeleteTaskOpsAlertRule(row.ruleId);
  if (!error) {
    window.$message?.success('告警规则已删除');
    await loadRules();
  }
}

// 门禁 & 探活
async function handleGateAction(row: Api.TaskOps.SchemaGateEvent, status: 'PROBED' | 'RESOLVED' | 'IGNORED') {
  const opinionMap = {
    PROBED: '已重探刷新源表元数据基线并放行',
    RESOLVED: '确认源表结构变更兼容并放行',
    IGNORED: '已核查忽略本次结构漂移'
  };
  const { error } = await fetchHandleTaskOpsSchemaGate(row.eventId, {
    handleStatus: status,
    opinion: opinionMap[status]
  });
  if (!error) {
    window.$message?.success('源表结构门禁事件已处置');
    await loadGatesAndProbes();
  }
}

async function handleRunProbesNow() {
  probeRunning.value = true;
  try {
    const { error } = await fetchRunTaskOpsProbesNow();
    if (!error) {
      window.$message?.success('全量源端通道健康探活完成');
      await loadGatesAndProbes();
    }
  } finally {
    probeRunning.value = false;
  }
}

function goAlertTaskInstances(row: Api.TaskOps.AlertEvent) {
  if (!row.taskId) return;
  router.push({
    path: '/ops/instances',
    query: {
      domain: row.bizDomain,
      taskId: String(row.taskId),
      taskName: row.taskName || '',
      timePreset: 'LAST_7D'
    }
  });
}

// ==================== 表格列定义 ====================

const eventColumns = computed<DataTableColumns<Api.TaskOps.AlertEvent>>(() => [
  {
    title: '级别 / 归属',
    key: 'severity',
    width: 146,
    render: row => (
      <div class="flex items-center gap-6px">
        <NTag size="tiny" bordered={false} type={row.severity === 'CRITICAL' ? 'error' : 'warning'}>
          {row.severity === 'CRITICAL' ? '严重' : '预警'}
        </NTag>
        <NTag size="tiny" bordered={false} type={row.bizDomain === 'PROCESSING' ? 'primary' : 'info'}>
          {row.bizDomain === 'PROCESSING' ? '数据加工' : '贴源同步'}
        </NTag>
      </div>
    )
  },
  {
    title: '告警标题与详情',
    key: 'title',
    minWidth: 280,
    render: row => (
      <div class="flex flex-col gap-3px py-2px">
        <span class="text-13px font-medium text-slate-800 dark:text-slate-100">{row.title}</span>
        <span class="line-clamp-2 text-12px text-slate-500 dark:text-slate-400">{row.content || '-'}</span>
      </div>
    )
  },
  {
    title: '关联任务 / 责任人',
    key: 'taskName',
    width: 180,
    render: row => (
      <div class="flex flex-col gap-2px text-12px">
        {row.taskId ? (
          <NButton text size="tiny" type="primary" onClick={() => goAlertTaskInstances(row)}>
            {row.taskName || `#${row.taskId}`} ↗
          </NButton>
        ) : (
          <span class="text-slate-400">数据源通道级</span>
        )}
        <span class="text-11.5px text-slate-400">
          {categoryLabelMap[row.alertCategory] || row.alertCategory}
          {row.ownerName ? ` · ${row.ownerName}` : ''}
        </span>
      </div>
    )
  },
  {
    title: '触发时间',
    key: 'firedTime',
    width: 132,
    render: row => <span class="font-mono text-12px text-slate-600 dark:text-slate-300">{formatOpsShortTime(row.firedTime)}</span>
  },
  {
    title: '处置状态',
    key: 'handleStatus',
    width: 112,
    render: row => {
      const m: Record<string, { type: 'error' | 'warning' | 'success' | 'default'; label: string }> = {
        OPEN: { type: 'error', label: '待处置' },
        ACK: { type: 'warning', label: '已确认' },
        SILENCED: { type: 'default', label: '已静默' },
        RESOLVED: { type: 'success', label: '已闭环' }
      };
      const cfg = m[row.handleStatus] || { type: 'default', label: row.handleStatus };
      return (
        <div class="flex flex-col gap-2px">
          <div>
            <NTag size="small" bordered={false} type={cfg.type}>
              {cfg.label}
            </NTag>
          </div>
          {row.handledBy ? <span class="text-11px text-slate-400">{row.handledBy}</span> : null}
        </div>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 162,
    align: 'right',
    fixed: 'right',
    render: row => {
      const canHandle = canHandleAlertDomain(row.bizDomain);
      if (!canHandle || row.handleStatus === 'RESOLVED') {
        return <span class="text-12px text-slate-400">{row.handleStatus === 'RESOLVED' ? '已闭环' : '只读'}</span>;
      }
      return (
        <NSpace justify="end" size={4} wrap={false}>
          {row.handleStatus === 'OPEN' ? (
            <NButton size="tiny" quaternary type="warning" onClick={() => quickAckEvent(row)}>
              确认
            </NButton>
          ) : null}
          <NButton size="tiny" quaternary type="success" onClick={() => openHandleModal(row, 'RESOLVED')}>
            闭环
          </NButton>
          <NButton size="tiny" quaternary onClick={() => openHandleModal(row, 'SILENCED')}>
            静默
          </NButton>
        </NSpace>
      );
    }
  }
]);

const ruleColumns = computed<DataTableColumns<Api.TaskOps.AlertRule>>(() => [
  {
    title: '规则名称',
    key: 'ruleName',
    minWidth: 210,
    render: row => (
      <div class="flex flex-col gap-2px">
        <span class="text-13px font-medium text-slate-800 dark:text-slate-100">{row.ruleName}</span>
        {row.remark ? <span class="text-11.5px text-slate-400">{row.remark}</span> : null}
      </div>
    )
  },
  {
    title: '适用域与类型',
    key: 'bizDomain',
    width: 196,
    render: row => (
      <div class="flex items-center gap-6px">
        <NTag size="tiny" bordered={false} type={row.bizDomain === 'PROCESSING' ? 'primary' : 'info'}>
          {row.bizDomain === 'PROCESSING' ? '数据加工' : row.bizDomain === 'ALL' ? '全域' : '贴源同步'}
        </NTag>
        <span class="text-12px text-slate-600 dark:text-slate-300">
          {categoryLabelMap[row.alertCategory] || row.alertCategory}
        </span>
      </div>
    )
  },
  {
    title: '级别 / 静默期',
    key: 'severity',
    width: 130,
    render: row => (
      <div class="flex items-center gap-6px text-12px">
        <NTag size="tiny" bordered={false} type={row.severity === 'CRITICAL' ? 'error' : 'warning'}>
          {row.severity === 'CRITICAL' ? '严重' : '预警'}
        </NTag>
        <span class="text-slate-500">{row.silenceMinutes ?? 15} 分钟</span>
      </div>
    )
  },
  {
    title: '通知渠道',
    key: 'notifyChannels',
    width: 120,
    render: row => <span class="font-mono text-12px text-slate-600 dark:text-slate-300">{row.notifyChannels || 'IN_APP'}</span>
  },
  {
    title: '启停',
    key: 'enabled',
    width: 84,
    render: row => (
      <NSwitch
        size="small"
        value={row.enabled === '1'}
        disabled={!canHandleAlertDomain(row.bizDomain)}
        onUpdateValue={val => toggleRuleEnabled(row, val)}
      />
    )
  },
  {
    title: '操作',
    key: 'actions',
    width: 128,
    align: 'right',
    render: row => {
      if (!canHandleAlertDomain(row.bizDomain)) {
        return <span class="text-12px text-slate-400">只读</span>;
      }
      return (
        <NSpace justify="end" size={6}>
          <NButton size="tiny" quaternary type="primary" onClick={() => openEditRule(row)}>
            编辑
          </NButton>
          <NPopconfirm onPositiveClick={() => deleteRule(row)}>
            {{
              default: () => `确认删除告警规则「${row.ruleName}」？`,
              trigger: () => (
                <NButton size="tiny" quaternary type="error">
                  删除
                </NButton>
              )
            }}
          </NPopconfirm>
        </NSpace>
      );
    }
  }
]);

const gateColumns = computed<DataTableColumns<Api.TaskOps.SchemaGateEvent>>(() => [
  {
    title: '源表与变更摘要',
    key: 'sourceTableName',
    minWidth: 260,
    render: row => (
      <div class="flex flex-col gap-2px">
        <span class="font-mono text-12.5px font-medium text-slate-800 dark:text-slate-100">
          {row.sourceTableName || '-'}
        </span>
        <span class="text-12px text-slate-500">{row.changeSummary || '-'}</span>
      </div>
    )
  },
  {
    title: '门禁动作',
    key: 'actionTaken',
    width: 130,
    render: row => (
      <NTag size="small" bordered={false} type={row.actionTaken === 'AUTO_EVOLVED' ? 'info' : 'error'}>
        {row.actionTaken === 'SAVEPOINT_PAUSED'
          ? '断点暂停熔断'
          : row.actionTaken === 'BLOCKED'
            ? '严格阻断'
            : row.actionTaken || '-'}
      </NTag>
    )
  },
  {
    title: '状态',
    key: 'handleStatus',
    width: 100,
    render: row => (
      <NTag size="small" bordered={false} type={row.handleStatus === 'OPEN' ? 'error' : 'success'}>
        {row.handleStatus === 'OPEN' ? '待审核' : '已放行'}
      </NTag>
    )
  },
  {
    title: '检出时间',
    key: 'createTime',
    width: 140,
    render: row => <span class="font-mono text-12px text-slate-500">{formatOpsShortTime(row.createTime)}</span>
  },
  {
    title: '操作',
    key: 'actions',
    width: 196,
    align: 'right',
    render: row => {
      if (!canIntAlert.value || row.handleStatus !== 'OPEN') {
        return <span class="text-12px text-slate-400">{row.handledBy || '只读'}</span>;
      }
      return (
        <NSpace justify="end" size={4} wrap={false}>
          <NButton size="tiny" quaternary type="primary" onClick={() => handleGateAction(row, 'PROBED')}>
            重探放行
          </NButton>
          <NButton size="tiny" quaternary type="success" onClick={() => handleGateAction(row, 'RESOLVED')}>
            直接放行
          </NButton>
          <NButton size="tiny" quaternary onClick={() => handleGateAction(row, 'IGNORED')}>
            忽略
          </NButton>
        </NSpace>
      );
    }
  }
]);

const probeColumns: DataTableColumns<Api.TaskOps.ChannelProbeLog> = [
  {
    title: '数据源通道',
    key: 'targetName',
    minWidth: 200,
    render: row => <span class="font-medium text-slate-800 dark:text-slate-100">{row.targetName || `数据源 #${row.dsId}`}</span>
  },
  {
    title: '健康状态',
    key: 'status',
    width: 112,
    render: row => (
      <NTag size="small" bordered={false} type={row.status === 'UP' ? 'success' : 'error'}>
        {row.status === 'UP' ? '通道畅通' : `断连(${row.consecutiveFailCount || 1}次)`}
      </NTag>
    )
  },
  {
    title: '探测延迟',
    key: 'latencyMs',
    width: 110,
    render: row => <span class="font-mono text-12px">{row.latencyMs ?? 0} ms</span>
  },
  {
    title: '探测详情',
    key: 'detailMsg',
    minWidth: 240,
    ellipsis: { tooltip: true },
    render: row => <span class="text-12px text-slate-500">{row.detailMsg || '-'}</span>
  },
  {
    title: '最近探活时间',
    key: 'probeTime',
    width: 156,
    render: row => <span class="font-mono text-12px text-slate-500">{formatOpsDateTime(row.probeTime)}</span>
  }
];

let firstMountHandled = false;
onMounted(() => {
  firstMountHandled = true;
  applyRouteQuery();
  loadCurrentTab();
});

onActivated(() => {
  if (firstMountHandled) {
    firstMountHandled = false;
    return;
  }
  applyRouteQuery();
  loadCurrentTab();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-12px">
    <!-- 顶部栏 -->
    <section
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/80 bg-white px-18px py-12px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <div class="flex flex-col gap-2px">
        <h2 class="m-0 text-16px font-semibold text-slate-900 dark:text-slate-100">门禁探活与告警</h2>
        <span class="text-12px text-slate-500 dark:text-slate-400">
          统一处置贴源同步与数据加工运行告警、配置告警策略规则，并审核源表结构变更门禁与通道健康状态
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-10px">
        <NRadioGroup
          :value="activeTab"
          size="small"
          @update:value="
            val => {
              activeTab = val;
              loadCurrentTab();
            }
          "
        >
          <NRadioButton value="events">运行告警事件{{ openAlertCount > 0 ? ` (${openAlertCount})` : '' }}</NRadioButton>
          <NRadioButton value="rules">告警策略规则</NRadioButton>
          <NRadioButton value="gates">结构门禁与探活{{ openGateCount > 0 ? ` (${openGateCount})` : '' }}</NRadioButton>
        </NRadioGroup>
        <NButton v-if="canViewMonitorEngine" size="small" secondary @click="router.push('/monitor/engine')">
          计算与调度引擎 ↗
        </NButton>
      </div>
    </section>

    <!-- Tab 1: 运行告警事件 -->
    <section
      v-if="activeTab === 'events'"
      class="flex flex-col gap-12px rd-12px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <NRadioGroup :value="viewScope" size="small" @update:value="handleScopeChange">
            <NRadioButton v-for="opt in scopeOptions" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </NRadioButton>
          </NRadioGroup>
          <NRadioGroup
            :value="evDomain"
            size="small"
            @update:value="
              val => {
                evDomain = val;
                evPageNum = 1;
                loadEvents();
              }
            "
          >
            <NRadioButton value="ALL">全部域</NRadioButton>
            <NRadioButton value="INTEGRATION">贴源同步</NRadioButton>
            <NRadioButton value="PROCESSING">数据加工</NRadioButton>
          </NRadioGroup>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="evStatus"
            size="small"
            clearable
            placeholder="处置状态"
            :options="[
              { label: '待处置', value: 'OPEN' },
              { label: '已确认', value: 'ACK' },
              { label: '已静默', value: 'SILENCED' },
              { label: '已闭环', value: 'RESOLVED' }
            ]"
            class="w-116px"
            @update:value="
              () => {
                evPageNum = 1;
                loadEvents();
              }
            "
          />
          <NSelect
            v-model:value="evSeverity"
            size="small"
            clearable
            placeholder="告警级别"
            :options="[
              { label: '严重 (CRITICAL)', value: 'CRITICAL' },
              { label: '预警 (WARN)', value: 'WARN' }
            ]"
            class="w-140px"
            @update:value="
              () => {
                evPageNum = 1;
                loadEvents();
              }
            "
          />
          <NInput
            v-model:value="evKeyword"
            size="small"
            clearable
            placeholder="搜索告警标题或内容"
            class="w-190px"
            @keyup.enter="
              () => {
                evPageNum = 1;
                loadEvents();
              }
            "
            @clear="
              () => {
                evPageNum = 1;
                loadEvents();
              }
            "
          />
          <NButton size="small" :loading="evLoading" @click="loadEvents">刷新</NButton>
        </div>
      </div>

      <NDataTable
        :columns="eventColumns"
        :data="evRows"
        :loading="evLoading"
        :row-key="r => r.eventId"
        :scroll-x="1040"
        :bordered="false"
        size="small"
      />

      <div class="flex items-center justify-between pt-4px text-12px text-slate-500">
        <span>共 {{ evTotal }} 条告警事件</span>
        <NPagination
          v-model:page="evPageNum"
          v-model:page-size="evPageSize"
          :item-count="evTotal"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          size="small"
          @update:page="loadEvents"
          @update:page-size="
            () => {
              evPageNum = 1;
              loadEvents();
            }
          "
        />
      </div>
    </section>

    <!-- Tab 2: 告警策略规则 -->
    <section
      v-else-if="activeTab === 'rules'"
      class="flex flex-col gap-12px rd-12px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <NRadioGroup
          :value="ruleDomain"
          size="small"
          @update:value="
            val => {
              ruleDomain = val;
              loadRules();
            }
          "
        >
          <NRadioButton value="ALL">全部规则</NRadioButton>
          <NRadioButton value="INTEGRATION">贴源同步规则</NRadioButton>
          <NRadioButton value="PROCESSING">数据加工规则</NRadioButton>
        </NRadioGroup>
        <NSpace :size="8">
          <NButton size="small" :loading="ruleLoading" @click="loadRules">刷新</NButton>
          <NButton v-if="canCreateAnyRule" size="small" type="primary" @click="openCreateRule">新建告警规则</NButton>
        </NSpace>
      </div>

      <NDataTable
        :columns="ruleColumns"
        :data="ruleRows"
        :loading="ruleLoading"
        :row-key="r => r.ruleId ?? r.ruleName"
        :scroll-x="920"
        :bordered="false"
        size="small"
      />
    </section>

    <!-- Tab 3: 源表结构变更门禁 & 通道健康探活 -->
    <div v-else class="flex flex-col gap-12px">
      <section
        class="flex flex-col gap-10px rd-12px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#1c1c1e]"
      >
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="text-14px font-semibold text-slate-800 dark:text-slate-100">源端表结构变更门禁审核</div>
          <NSpace :size="8">
            <NSelect
              v-model:value="gateStatus"
              size="small"
              clearable
              placeholder="审核状态"
              :options="[
                { label: '待审核', value: 'OPEN' },
                { label: '已放行', value: 'RESOLVED' },
                { label: '已忽略', value: 'IGNORED' }
              ]"
              class="w-116px"
              @update:value="loadGatesAndProbes"
            />
            <NButton size="small" :loading="gateLoading" @click="loadGatesAndProbes">刷新</NButton>
          </NSpace>
        </div>
        <NDataTable
          :columns="gateColumns"
          :data="gateRows"
          :loading="gateLoading"
          :row-key="r => r.eventId"
          :scroll-x="880"
          :bordered="false"
          size="small"
        />
      </section>

      <section
        class="flex flex-col gap-10px rd-12px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#1c1c1e]"
      >
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="text-14px font-semibold text-slate-800 dark:text-slate-100">数据源通道最新探活态势</div>
          <NSpace :size="8">
            <NButton
              v-if="canIntAlert"
              size="small"
              type="primary"
              secondary
              :loading="probeRunning"
              @click="handleRunProbesNow"
            >
              立即全量探活
            </NButton>
          </NSpace>
        </div>
        <NDataTable
          :columns="probeColumns"
          :data="probeRows"
          :loading="probeLoading"
          :row-key="r => r.dsId ?? r.probeId ?? r.targetName"
          :scroll-x="880"
          :bordered="false"
          size="small"
        />
      </section>
    </div>

    <!-- 弹窗：处置告警事件 -->
    <NModal v-model:show="handleModalShow" preset="card" title="处置告警事件" style="width: 480px">
      <div v-if="handleTarget" class="flex flex-col gap-12px">
        <div class="text-13px font-medium text-slate-800 dark:text-slate-100">{{ handleTarget.title }}</div>
        <NForm label-placement="top" size="small">
          <NFormItem label="处置动作">
            <NRadioGroup v-model:value="handleAction">
              <NRadio value="ACK">确认知悉</NRadio>
              <NRadio value="RESOLVED">闭环解决</NRadio>
              <NRadio value="SILENCED">静默抑制</NRadio>
            </NRadioGroup>
          </NFormItem>
          <NFormItem label="处置说明">
            <NInput v-model:value="handleOpinion" type="textarea" :rows="3" placeholder="记录根因分析或处置措施" />
          </NFormItem>
        </NForm>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="handleModalShow = false">取消</NButton>
          <NButton type="primary" :loading="handleSaving" @click="submitHandleEvent">确认提交</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 弹窗：新增/编辑告警规则 -->
    <NModal
      v-model:show="ruleModalShow"
      preset="card"
      :title="ruleForm.ruleId ? '编辑告警策略规则' : '新建告警策略规则'"
      style="width: 520px"
    >
      <NForm label-placement="top" size="small">
        <NFormItem label="规则名称" required>
          <NInput v-model:value="ruleForm.ruleName" placeholder="例如：核心人口清洗失败即时告警" />
        </NFormItem>
        <div class="grid grid-cols-2 gap-10px">
          <NFormItem label="归属业务域">
            <NSelect
              v-model:value="ruleForm.bizDomain"
              :options="[
                ...(canIntAlert ? [{ label: '贴源同步', value: 'INTEGRATION' }] : []),
                ...(canProcControl ? [{ label: '数据加工', value: 'PROCESSING' }] : [])
              ]"
            />
          </NFormItem>
          <NFormItem label="告警大类">
            <NSelect
              v-model:value="ruleForm.alertCategory"
              :options="
                alertCategoryOptions.filter(
                  o => !ruleForm.bizDomain || ruleForm.bizDomain === 'ALL' || o.domain === ruleForm.bizDomain
                )
              "
            />
          </NFormItem>
        </div>
        <div class="grid grid-cols-3 gap-10px">
          <NFormItem label="级别">
            <NSelect
              v-model:value="ruleForm.severity"
              :options="[
                { label: '严重 (CRITICAL)', value: 'CRITICAL' },
                { label: '预警 (WARN)', value: 'WARN' }
              ]"
            />
          </NFormItem>
          <NFormItem label="静默期（分钟）">
            <NInputNumber v-model:value="ruleForm.silenceMinutes" :min="1" :max="1440" />
          </NFormItem>
          <NFormItem label="通知渠道">
            <NInput v-model:value="ruleForm.notifyChannels" placeholder="IN_APP / WEBHOOK / EMAIL" />
          </NFormItem>
        </div>
        <NFormItem label="规则说明">
          <NInput v-model:value="ruleForm.remark" type="textarea" :rows="2" placeholder="可选说明" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="ruleModalShow = false">取消</NButton>
          <NButton type="primary" :loading="ruleSaving" @click="submitSaveRule">保存规则</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
