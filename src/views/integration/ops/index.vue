<script setup lang="ts">
import { computed, h, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import * as echarts from 'echarts';
import { type DataTableColumns, NButton, NPopconfirm, NSpace, NSwitch, NTag } from 'naive-ui';
import {
  fetchDeleteIntAlertRule,
  fetchDeleteIntCluster,
  fetchHandleIntAlertEvent,
  fetchHandleIntGateEvent,
  fetchIntAlertEventPage,
  fetchIntAlertRules,
  fetchIntClusterList,
  fetchIntComplement,
  fetchIntDsResources,
  fetchIntGateEvents,
  fetchIntInstanceDetail,
  fetchIntInstanceLog,
  fetchIntInstancePage,
  fetchIntJobPage,
  fetchIntPreviewCron,
  fetchIntProbeLogs,
  fetchIntRerunInstance,
  fetchIntSavepointPause,
  fetchIntSavepointResume,
  fetchIntStopInstance,
  fetchIntToggleSchedule,
  fetchIntWatermarks,
  fetchIntZetaRuntime,
  fetchResetIntWatermark,
  fetchRunIntProbeNow,
  fetchSaveIntAlertRule,
  fetchSaveIntCluster,
  fetchTestIntCluster
} from '@/service/api/integration';
import IntKpiStrip, { type IntKpiCardItem } from '../components/int-kpi-strip.vue';
import IntTermHelp from '../components/int-term-help.vue';
import {
  ALERT_CATEGORY_LABEL,
  ALERT_SEVERITY_TAG,
  ENGINE_TYPE_LABEL,
  HEALTH_STATUS_LABEL,
  JOB_MODE_LABEL,
  MISSED_FIRE_LABEL,
  MISSED_FIRE_OPTIONS,
  RECONCILE_STATUS_TAG,
  RUN_STATUS_TAG,
  SCHEDULE_STATUS_LABEL,
  SUBMIT_CHANNEL_SHORT,
  TRIGGER_TYPE_LABEL
} from '../components/int-constants';

defineOptions({ name: 'IntegrationOps' });

const route = useRoute();
const router = useRouter();
const activeTab = ref<'instances' | 'schedules' | 'alerts' | 'clusters'>('instances');
const loading = ref(false);

const jobs = ref<Api.Integration.JobDefinition[]>([]);
const instances = ref<Api.Integration.JobInstance[]>([]);
const instTotal = ref(0);
const instQuery = reactive({
  keyword: '',
  jobId: null as CommonType.IdType | null,
  runStatus: null as string | null,
  pageNum: 1,
  pageSize: 15
});

// 实例详情与增量滚动日志
const instDrawerShow = ref(false);
const instDetail = ref<Api.Integration.JobInstance | null>(null);
const instDetailPayload = ref<Api.Integration.JobInstanceDetail | null>(null);
const instMetrics = ref<Api.Integration.JobMetricsHistory[]>([]);
const instLogText = ref('');
const instLogSource = ref('');
const instLogLineNum = ref(0);
const instLogLoading = ref(false);
const instLogAutoFollow = ref(true);
const instLogPreEl = ref<HTMLElement | null>(null);
const metricsChartEl = ref<HTMLElement | null>(null);
let metricsChart: echarts.ECharts | null = null;
let logPollTimer: number | null = null;

// 历史补数弹窗
const compModalShow = ref(false);
const compSubmitting = ref(false);
const compDateRange = ref<[string, string] | null>(null);
const compForm = reactive({
  jobId: null as CommonType.IdType | null,
  discreteDates: '',
  parallel: false,
  parallelism: 2
});

// 调度与水位
const watermarks = ref<Api.Integration.JobWatermark[]>([]);
const cronModalShow = ref(false);
const cronTargetJob = ref<Api.Integration.JobDefinition | null>(null);
const cronForm = reactive({ online: true, cronExpr: '0 0 2 * * ?', missedFirePolicy: 'SKIP_MISSED' });
const cronPreviewList = ref<string[]>([]);

const wmResetModalShow = ref(false);
const wmTarget = ref<Api.Integration.JobWatermark | null>(null);
const wmResetForm = reactive({ cursorValue: '', reason: '' });

// 212 门禁、通道探活与 233 告警
const gateEvents = ref<Api.Integration.SchemaGateEvent[]>([]);
const gateDetailModalShow = ref(false);
const gateDetailTarget = ref<Api.Integration.SchemaGateEvent | null>(null);
const gateHandleOpinion = ref('');
const probeLogs = ref<Api.Integration.ChannelProbeLog[]>([]);
const probing = ref(false);
const alertRules = ref<Api.Integration.AlertRule[]>([]);
const alertEvents = ref<Api.Integration.AlertEvent[]>([]);
const alertEventTotal = ref(0);
const alertEventQuery = reactive({
  handleStatus: null as string | null,
  severity: null as string | null,
  alertCategory: null as string | null,
  pageNum: 1,
  pageSize: 10
});

const alertHandleModalShow = ref(false);
const alertHandleTarget = ref<Api.Integration.AlertEvent | null>(null);
const alertHandleStatus = ref<'ACKED' | 'SILENCED' | 'RESOLVED'>('RESOLVED');
const alertHandleOpinion = ref('');

const alertRuleModalShow = ref(false);
const alertRuleNotifyList = ref<string[]>(['IN_APP']);
const alertRuleThreshold = ref<number>(1);
const alertRuleForm = reactive<Partial<Api.Integration.AlertRule>>({
  ruleId: undefined,
  ruleName: '',
  alertCategory: 'BATCH_DELAY',
  severity: 'WARN',
  scopeJobId: null,
  notifyChannels: 'IN_APP',
  silenceMinutes: 15,
  enabled: '1',
  conditionJson: { threshold: 1 },
  remark: ''
});

// 引擎集群
const clusters = ref<Api.Integration.EngineCluster[]>([]);
const zetaRuntime = ref<Record<string, any> | null>(null);
const dsResources = ref<Record<string, any> | null>(null);
const dsResourceFetching = ref(false);
const clusterModalShow = ref(false);
const clusterForm = reactive({
  clusterId: null as CommonType.IdType | null,
  clusterCode: '',
  clusterName: '',
  engineType: 'SEATUNNEL_ZETA',
  endpointUrl: '',
  token: '',
  username: '',
  password: '',
  shadeIdentifier: 'sm4',
  zetaClusterName: 'tianshu-zeta',
  projectName: 'tianshu_integration',
  projectCode: '',
  workerGroup: 'default',
  tenantCode: 'default',
  environmentCode: '',
  warningGroupId: '',
  rawExtraConfig: {} as Record<string, any>,
  isDefault: '0' as '0' | '1',
  status: '1' as '0' | '1',
  remark: ''
});

const GATE_STATUS_META: Record<string, { label: string; type: 'error' | 'info' | 'success' | 'default' }> = {
  OPEN: { label: '待处置', type: 'error' },
  PROBED: { label: '已重探', type: 'info' },
  RESOLVED: { label: '已放行', type: 'success' },
  IGNORED: { label: '已忽略', type: 'default' }
};

const ALERT_STATUS_META: Record<string, { label: string; type: 'error' | 'warning' | 'info' | 'success' | 'default' }> =
  {
    OPEN: { label: '未处置', type: 'error' },
    ACKED: { label: '已认领', type: 'warning' },
    SILENCED: { label: '已静默', type: 'info' },
    RESOLVED: { label: '已解决', type: 'success' }
  };

const NOTIFY_CHANNEL_OPTIONS = [
  { label: '站内实时推送', value: 'IN_APP' },
  { label: 'Webhook 回调通知', value: 'WEBHOOK' },
  { label: '邮件通知', value: 'EMAIL' }
];

const dsTenantOptions = computed(() => {
  const list = Array.isArray(dsResources.value?.tenants) ? dsResources.value!.tenants : [];
  return list.map((t: any) => ({
    label: `${t.tenantCode || t.code || t}${t.description ? ` (${t.description})` : ''}`,
    value: String(t.tenantCode || t.code || t)
  }));
});

const dsWorkerGroupOptions = computed(() => {
  const list = Array.isArray(dsResources.value?.workerGroups) ? dsResources.value!.workerGroups : [];
  return list.map((w: any) => {
    const val = typeof w === 'string' ? w : w.name || w.workerGroup || String(w);
    return { label: val, value: val };
  });
});

const dsProjectOptions = computed(() => {
  const list = Array.isArray(dsResources.value?.projects) ? dsResources.value!.projects : [];
  return list.map((p: any) => ({
    label: `${p.name} (${p.code})`,
    value: String(p.name),
    code: String(p.code || '')
  }));
});

const dsAlertGroupOptions = computed(() => {
  const list = Array.isArray(dsResources.value?.alertGroups) ? dsResources.value!.alertGroups : [];
  return list.map((g: any) => ({
    label: `${g.groupName || g.name} (#${g.id})`,
    value: String(g.id)
  }));
});

const kpiItems = computed<IntKpiCardItem[]>(() => {
  const runningCnt = instances.value.filter(i => i.runStatus === 'RUNNING').length;
  const openGates = gateEvents.value.filter(g => g.handleStatus === 'OPEN').length;
  const openAlerts = alertEvents.value.filter(a => a.handleStatus === 'OPEN').length;
  const onlineClusters = clusters.value.filter(c => c.healthStatus === 'ONLINE').length;
  return [
    {
      key: 'instances',
      label: '全局作业实例',
      value: instTotal.value,
      unit: '批',
      badgeText: `运行中 ${runningCnt}`,
      badgeTone: runningCnt > 0 ? 'primary' : 'muted',
      tone: 'primary',
      icon: 'tasks',
      clickable: true,
      active: activeTab.value === 'instances'
    },
    {
      key: 'schedules',
      label: '定时调度 / 增量水位',
      term: 'watermark',
      value: watermarks.value.length,
      unit: '条',
      subLabel: `覆盖同步任务 ${jobs.value.length} 项`,
      tone: 'primary',
      icon: 'speed',
      clickable: true,
      active: activeTab.value === 'schedules'
    },
    {
      key: 'alerts',
      label: '待处告警 / 212 门禁',
      term: 'schema_gate',
      value: openAlerts + openGates,
      unit: '项',
      badgeText: `212 门禁 ${openGates}`,
      badgeTone: openGates > 0 ? 'warning' : 'muted',
      tone: openAlerts + openGates > 0 ? 'error' : 'success',
      icon: 'alert',
      clickable: true,
      active: activeTab.value === 'alerts'
    },
    {
      key: 'clusters',
      label: '双引擎计算与调度集群',
      value: clusters.value.length,
      unit: '套',
      badgeText: `在线 ${onlineClusters}`,
      badgeTone: onlineClusters > 0 ? 'success' : 'warning',
      subLabel: 'SeaTunnel Zeta + DolphinScheduler 3.4.3',
      tone: 'success',
      icon: 'stream',
      clickable: true,
      active: activeTab.value === 'clusters'
    }
  ];
});

const jobOptions = computed(() => jobs.value.map(j => ({ label: `${j.jobCode} · ${j.jobName}`, value: j.jobId })));

async function loadJobs() {
  const { data, error } = await fetchIntJobPage({ pageNum: 1, pageSize: 200 });
  if (!error && data) jobs.value = data.rows || [];
}

async function loadInstances() {
  loading.value = true;
  try {
    const { data, error } = await fetchIntInstancePage({
      keyword: instQuery.keyword || undefined,
      jobId: instQuery.jobId || undefined,
      runStatus: instQuery.runStatus || undefined,
      pageNum: instQuery.pageNum,
      pageSize: instQuery.pageSize
    });
    if (!error && data) {
      instances.value = data.rows || [];
      instTotal.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function loadSchedulesAndWatermarks() {
  loading.value = true;
  try {
    const [jRes, wRes] = await Promise.all([fetchIntJobPage({ pageNum: 1, pageSize: 200 }), fetchIntWatermarks()]);
    if (!jRes.error && jRes.data) jobs.value = jRes.data.rows || [];
    if (!wRes.error && wRes.data) watermarks.value = wRes.data || [];
  } finally {
    loading.value = false;
  }
}

async function loadAlertEventPage() {
  const { data, error } = await fetchIntAlertEventPage({
    handleStatus: alertEventQuery.handleStatus || undefined,
    severity: alertEventQuery.severity || undefined,
    alertCategory: alertEventQuery.alertCategory || undefined,
    pageNum: alertEventQuery.pageNum,
    pageSize: alertEventQuery.pageSize
  });
  if (!error && data) {
    alertEvents.value = data.rows || [];
    alertEventTotal.value = data.total || 0;
  }
}

async function loadAlertsAndProbes() {
  loading.value = true;
  try {
    const [gRes, pRes, rRes] = await Promise.all([
      fetchIntGateEvents(),
      fetchIntProbeLogs(undefined, 30),
      fetchIntAlertRules(),
      loadAlertEventPage()
    ]);
    if (!gRes.error && gRes.data) gateEvents.value = gRes.data;
    if (!pRes.error && pRes.data) probeLogs.value = pRes.data;
    if (!rRes.error && rRes.data) alertRules.value = rRes.data;
  } finally {
    loading.value = false;
  }
}

async function loadClusters() {
  loading.value = true;
  try {
    const [cRes, zRes, dRes] = await Promise.all([fetchIntClusterList(), fetchIntZetaRuntime(), fetchIntDsResources()]);
    if (!cRes.error && cRes.data) clusters.value = cRes.data;
    if (!zRes.error && zRes.data) zetaRuntime.value = zRes.data;
    if (!dRes.error && dRes.data) dsResources.value = dRes.data;
  } finally {
    loading.value = false;
  }
}

function handleTabChange(tab: 'instances' | 'schedules' | 'alerts' | 'clusters') {
  activeTab.value = tab;
  if (tab === 'instances') loadInstances();
  else if (tab === 'schedules') loadSchedulesAndWatermarks();
  else if (tab === 'alerts') loadAlertsAndProbes();
  else loadClusters();
}

function stopLogPolling() {
  if (logPollTimer !== null) {
    window.clearInterval(logPollTimer);
    logPollTimer = null;
  }
}

function renderMetricsChart() {
  if (!metricsChartEl.value) return;
  if (!metricsChart) metricsChart = echarts.init(metricsChartEl.value);
  const times = instMetrics.value.map(m => (m.sampleTime || '').slice(11, 19));
  const hasData = instMetrics.value.length > 0;
  metricsChart.setOption({
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['读速率 (行/秒)', '写速率 (行/秒)', '背压比 (%)', '算子繁忙度 (%)'],
      top: 0,
      textStyle: { fontSize: 11 }
    },
    grid: { left: 52, right: 48, top: 34, bottom: 24 },
    xAxis: { type: 'category', data: hasData ? times : ['当前'] },
    yAxis: [
      { type: 'value', name: '行/秒', splitLine: { lineStyle: { type: 'dashed', opacity: 0.3 } } },
      { type: 'value', name: '%', min: 0, max: 100, splitLine: { show: false } }
    ],
    series: [
      {
        name: '读速率 (行/秒)',
        type: 'line',
        smooth: true,
        yAxisIndex: 0,
        itemStyle: { color: '#0e42d2' },
        data: hasData ? instMetrics.value.map(m => Number(m.readQps || 0)) : [0]
      },
      {
        name: '写速率 (行/秒)',
        type: 'line',
        smooth: true,
        yAxisIndex: 0,
        itemStyle: { color: '#10b981' },
        data: hasData ? instMetrics.value.map(m => Number(m.writeQps || 0)) : [0]
      },
      {
        name: '背压比 (%)',
        type: 'line',
        smooth: true,
        yAxisIndex: 1,
        itemStyle: { color: '#f59e0b' },
        data: hasData ? instMetrics.value.map(m => Number(((m.bpRatio || 0) * 100).toFixed(1))) : [0]
      },
      {
        name: '算子繁忙度 (%)',
        type: 'line',
        smooth: true,
        yAxisIndex: 1,
        itemStyle: { color: '#ef4444' },
        data: hasData ? instMetrics.value.map(m => Number(((m.transformBusyRatio || 0) * 100).toFixed(1))) : [0]
      }
    ]
  });
}

function handleChartResize() {
  metricsChart?.resize();
}

async function fetchIncrementalLog(instanceId: CommonType.IdType, reset = false) {
  const skip = reset ? 0 : instLogLineNum.value;
  const { data, error } = await fetchIntInstanceLog(instanceId, skip, 500);
  if (!error && data) {
    instLogSource.value = data.source || '';
    const chunk = String(data.message || '');
    if (reset) {
      instLogText.value = chunk || instDetail.value?.execLogExcerpt || '暂无引擎日志';
    } else if (chunk && chunk !== instLogText.value) {
      instLogText.value = instLogText.value ? `${instLogText.value}\n${chunk}` : chunk;
    }
    if (typeof data.lineNum === 'number' && data.lineNum > instLogLineNum.value) {
      instLogLineNum.value = data.lineNum;
    }
    if (instLogAutoFollow.value) {
      nextTick(() => {
        if (instLogPreEl.value) instLogPreEl.value.scrollTop = instLogPreEl.value.scrollHeight;
      });
    }
  }
}

async function refreshCurrentInstanceDetail(resetLog = false) {
  if (!instDetail.value) return;
  const id = instDetail.value.instanceId;
  const [dRes] = await Promise.all([fetchIntInstanceDetail(id), fetchIncrementalLog(id, resetLog)]);
  if (!dRes.error && dRes.data) {
    instDetailPayload.value = dRes.data;
    instDetail.value = dRes.data.instance || instDetail.value;
    instMetrics.value = dRes.data.metricsHistory || [];
    nextTick(() => renderMetricsChart());
    if (instDetail.value?.runStatus !== 'RUNNING') {
      stopLogPolling();
    }
  }
}

async function openInstanceDetail(inst: Api.Integration.JobInstance) {
  stopLogPolling();
  instDrawerShow.value = true;
  instDetail.value = inst;
  instDetailPayload.value = null;
  instMetrics.value = [];
  instLogLineNum.value = 0;
  instLogSource.value = '';
  instLogText.value = inst.execLogExcerpt || '正在拉取实时监控与日志...';
  instLogLoading.value = true;
  try {
    await refreshCurrentInstanceDetail(true);
    if (instDetail.value?.runStatus === 'RUNNING') {
      logPollTimer = window.setInterval(() => {
        if (instDrawerShow.value && instDetail.value?.runStatus === 'RUNNING') {
          refreshCurrentInstanceDetail(false);
        } else {
          stopLogPolling();
        }
      }, 3000);
    }
  } finally {
    instLogLoading.value = false;
  }
}

watch(instDrawerShow, visible => {
  if (!visible) stopLogPolling();
});

async function handleSavepointPause(inst: Api.Integration.JobInstance) {
  const { error } = await fetchIntSavepointPause(inst.instanceId);
  if (!error) {
    window.$message?.success(`实例 ${inst.batchNo} 已断点存档暂停（Savepoint）`);
    loadInstances();
  }
}

async function handleSavepointResume(inst: Api.Integration.JobInstance) {
  const { error } = await fetchIntSavepointResume(inst.instanceId);
  if (!error) {
    window.$message?.success(`实例 ${inst.batchNo} 已恢复运行`);
    loadInstances();
  }
}

async function handleStopInstance(inst: Api.Integration.JobInstance, force = false) {
  const { error } = await fetchIntStopInstance(inst.instanceId, force);
  if (!error) {
    window.$message?.success(`实例 ${inst.batchNo} 已${force ? '强制终止' : '优雅停止'}`);
    loadInstances();
  }
}

async function handleRerunInstance(inst: Api.Integration.JobInstance, recoverFailureOnly = false) {
  const { error } = await fetchIntRerunInstance(inst.instanceId, recoverFailureOnly);
  if (!error) {
    window.$message?.success(recoverFailureOnly ? '已触发失败节点续跑恢复' : '已触发全量重跑');
    loadInstances();
  }
}

function openComplementModal() {
  const today = new Date().toISOString().slice(0, 10);
  compForm.jobId = jobs.value[0]?.jobId ?? null;
  compDateRange.value = [today, today];
  compForm.discreteDates = '';
  compForm.parallel = false;
  compForm.parallelism = 2;
  compModalShow.value = true;
}

async function submitComplement() {
  if (!compForm.jobId) {
    window.$message?.warning('请选择需要补数的作业');
    return;
  }
  const [startDate, endDate] = compDateRange.value || ['', ''];
  if (!startDate && !compForm.discreteDates.trim()) {
    window.$message?.warning('请选择补数日期区间或填写离散日期');
    return;
  }
  compSubmitting.value = true;
  try {
    const { data, error } = await fetchIntComplement(compForm.jobId, {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      discreteDates: compForm.discreteDates.trim() || undefined,
      parallel: compForm.parallel,
      parallelism: compForm.parallelism
    });
    if (!error) {
      window.$message?.success(String(data?.message || '历史补数任务已提交至 DolphinScheduler 3.4.3'));
      compModalShow.value = false;
      loadInstances();
    }
  } finally {
    compSubmitting.value = false;
  }
}

function openCronModal(job: Api.Integration.JobDefinition) {
  cronTargetJob.value = job;
  cronForm.online = job.scheduleStatus !== 'ONLINE';
  cronForm.cronExpr = job.cronExpr || '0 0 2 * * ?';
  cronForm.missedFirePolicy = job.missedFirePolicy || 'SKIP_MISSED';
  cronPreviewList.value = [];
  cronModalShow.value = true;
}

async function previewScheduleCron() {
  if (!cronForm.cronExpr) return;
  const { data, error } = await fetchIntPreviewCron(cronForm.cronExpr);
  if (!error && data) cronPreviewList.value = data;
}

async function submitToggleSchedule() {
  if (!cronTargetJob.value) return;
  const { data, error } = await fetchIntToggleSchedule(cronTargetJob.value.jobId, {
    online: cronForm.online,
    cronExpr: cronForm.cronExpr,
    missedFirePolicy: cronForm.missedFirePolicy
  });
  if (!error) {
    window.$message?.success(String(data?.message || '定时调度状态已更新'));
    cronModalShow.value = false;
    loadSchedulesAndWatermarks();
  }
}

function openWmReset(wm: Api.Integration.JobWatermark) {
  wmTarget.value = wm;
  wmResetForm.cursorValue = wm.cursorValue;
  wmResetForm.reason = '';
  wmResetModalShow.value = true;
}

async function submitWmReset() {
  if (!wmTarget.value || !wmResetForm.cursorValue.trim() || !wmResetForm.reason.trim()) {
    window.$message?.warning('请填写新水位值及审计变更原因');
    return;
  }
  const { error } = await fetchResetIntWatermark(
    wmTarget.value.watermarkId,
    wmResetForm.cursorValue.trim(),
    wmResetForm.reason.trim()
  );
  if (!error) {
    window.$message?.success('增量水位线已重置并留存审计轨迹');
    wmResetModalShow.value = false;
    loadSchedulesAndWatermarks();
  }
}

function openGateDetail(ev: Api.Integration.SchemaGateEvent) {
  gateDetailTarget.value = ev;
  gateHandleOpinion.value = ev.handleOpinion || '';
  gateDetailModalShow.value = true;
}

async function handleGateAction(
  ev: Api.Integration.SchemaGateEvent,
  status: 'PROBED' | 'RESOLVED' | 'IGNORED',
  opinion?: string
) {
  const text = opinion?.trim() || `运维台人工处置：${status}`;
  const { error } = await fetchHandleIntGateEvent(ev.eventId, status, text);
  if (!error) {
    window.$message?.success(`212 门禁事件已处置为 ${GATE_STATUS_META[status]?.label || status}`);
    gateDetailModalShow.value = false;
    loadAlertsAndProbes();
  }
}

async function handleRunProbeNow() {
  probing.value = true;
  try {
    const { data, error } = await fetchRunIntProbeNow();
    if (!error) {
      window.$message?.success(`通道探活完成，共采集 ${data?.length ?? 0} 条探活快照`);
      loadAlertsAndProbes();
    }
  } finally {
    probing.value = false;
  }
}

function openAlertHandleModal(ev: Api.Integration.AlertEvent, status: 'ACKED' | 'SILENCED' | 'RESOLVED') {
  alertHandleTarget.value = ev;
  alertHandleStatus.value = status;
  alertHandleOpinion.value = ev.handleOpinion || '';
  alertHandleModalShow.value = true;
}

async function submitAlertHandle() {
  if (!alertHandleTarget.value) return;
  const opinion = alertHandleOpinion.value.trim() || `运维台人工操作：${alertHandleStatus.value}`;
  const { error } = await fetchHandleIntAlertEvent(alertHandleTarget.value.eventId, alertHandleStatus.value, opinion);
  if (!error) {
    window.$message?.success('告警事件状态已闭环更新');
    alertHandleModalShow.value = false;
    loadAlertEventPage();
  }
}

function openAddAlertRule() {
  Object.assign(alertRuleForm, {
    ruleId: undefined,
    ruleName: '',
    alertCategory: 'BATCH_DELAY',
    severity: 'WARN',
    scopeJobId: null,
    notifyChannels: 'IN_APP',
    silenceMinutes: 15,
    enabled: '1',
    conditionJson: { threshold: 1 },
    remark: ''
  });
  alertRuleNotifyList.value = ['IN_APP'];
  alertRuleThreshold.value = 1;
  alertRuleModalShow.value = true;
}

function openEditAlertRule(rule: Api.Integration.AlertRule) {
  Object.assign(alertRuleForm, {
    ruleId: rule.ruleId,
    ruleName: rule.ruleName,
    alertCategory: rule.alertCategory,
    severity: rule.severity,
    scopeJobId: rule.scopeJobId ?? null,
    notifyChannels: rule.notifyChannels || 'IN_APP',
    silenceMinutes: rule.silenceMinutes ?? 15,
    enabled: rule.enabled || '1',
    conditionJson: { ...rule.conditionJson },
    remark: rule.remark || ''
  });
  alertRuleNotifyList.value = (rule.notifyChannels || 'IN_APP')
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(Boolean);
  const cond = rule.conditionJson || {};
  alertRuleThreshold.value = Number(
    cond.threshold ?? cond.delayMinutes ?? cond.backlogThreshold ?? cond.dirtyRatioPercent ?? 1
  );
  alertRuleModalShow.value = true;
}

async function toggleAlertRuleEnabled(rule: Api.Integration.AlertRule, nextVal: '0' | '1') {
  const { error } = await fetchSaveIntAlertRule({ ...rule, enabled: nextVal });
  if (!error) {
    rule.enabled = nextVal;
    window.$message?.success(`规则「${rule.ruleName}」已${nextVal === '1' ? '启用' : '停用'}`);
  }
}

async function saveAlertRule() {
  if (!alertRuleForm.ruleName?.trim()) {
    window.$message?.warning('请输入告警规则名称');
    return;
  }
  const cat = alertRuleForm.alertCategory || 'BATCH_DELAY';
  const cond: Record<string, any> = { threshold: alertRuleThreshold.value };
  if (cat === 'BATCH_DELAY') cond.delayMinutes = alertRuleThreshold.value;
  else if (cat === 'BACKLOG_HIGH') cond.backlogThreshold = alertRuleThreshold.value;
  else if (cat === 'QUALITY_BREACH') cond.dirtyRatioPercent = alertRuleThreshold.value;

  const { error } = await fetchSaveIntAlertRule({
    ...alertRuleForm,
    notifyChannels: alertRuleNotifyList.value.length ? alertRuleNotifyList.value.join(',') : 'IN_APP',
    conditionJson: cond
  });
  if (!error) {
    window.$message?.success('告警规则已保存');
    alertRuleModalShow.value = false;
    loadAlertsAndProbes();
  }
}

async function deleteAlertRule(id: CommonType.IdType) {
  const { error } = await fetchDeleteIntAlertRule(id);
  if (!error) {
    window.$message?.success('告警规则已删除');
    loadAlertsAndProbes();
  }
}

function openClusterModal(row?: Api.Integration.EngineCluster) {
  if (row) {
    const extra = { ...row.extraConfigJson };
    Object.assign(clusterForm, {
      clusterId: row.clusterId,
      clusterCode: row.clusterCode,
      clusterName: row.clusterName,
      engineType: row.engineType,
      endpointUrl: row.endpointUrl,
      token: '',
      username: String(row.authConfig?.username || ''),
      password: '',
      shadeIdentifier: String(extra.shadeIdentifier || 'sm4'),
      zetaClusterName: String(extra.clusterName || 'tianshu-zeta'),
      projectName: String(extra.projectName || 'tianshu_integration'),
      projectCode: extra.projectCode ? String(extra.projectCode) : '',
      workerGroup: String(extra.workerGroup || 'default'),
      tenantCode: String(extra.tenantCode || 'default'),
      environmentCode: extra.environmentCode ? String(extra.environmentCode) : '',
      warningGroupId: extra.warningGroupId ? String(extra.warningGroupId) : '',
      rawExtraConfig: extra,
      isDefault: row.isDefault,
      status: row.status,
      remark: row.remark || ''
    });
  } else {
    Object.assign(clusterForm, {
      clusterId: null,
      clusterCode: '',
      clusterName: '',
      engineType: 'SEATUNNEL_ZETA',
      endpointUrl: 'http://localhost:8081',
      token: '',
      username: '',
      password: '',
      shadeIdentifier: 'sm4',
      zetaClusterName: 'tianshu-zeta',
      projectName: 'tianshu_integration',
      projectCode: '',
      workerGroup: 'default',
      tenantCode: 'default',
      environmentCode: '',
      warningGroupId: '',
      rawExtraConfig: {},
      isDefault: '0',
      status: '1',
      remark: ''
    });
  }
  clusterModalShow.value = true;
}

async function fetchDsResourcesForModal() {
  dsResourceFetching.value = true;
  try {
    const { data, error } = await fetchIntDsResources(clusterForm.clusterId);
    if (!error && data) {
      dsResources.value = data;
      const tenants = Array.isArray(data.tenants) ? data.tenants : [];
      const workers = Array.isArray(data.workerGroups) ? data.workerGroups : [];
      const projects = Array.isArray(data.projects) ? data.projects : [];
      const alertGroups = Array.isArray(data.alertGroups) ? data.alertGroups : [];
      if (tenants.length && !clusterForm.tenantCode) {
        clusterForm.tenantCode = String(tenants[0].tenantCode || tenants[0]);
      }
      if (workers.length && !clusterForm.workerGroup) {
        clusterForm.workerGroup = typeof workers[0] === 'string' ? workers[0] : String(workers[0].name || 'default');
      }
      if (projects.length) {
        const hit = projects.find((p: any) => p.name === clusterForm.projectName) || projects[0];
        if (hit) {
          clusterForm.projectName = String(hit.name);
          clusterForm.projectCode = String(hit.code || '');
        }
      }
      if (alertGroups.length && !clusterForm.warningGroupId) {
        clusterForm.warningGroupId = String(alertGroups[0].id || '');
      }
      window.$message?.success(
        `已拉取 DS 元资源：租户 ${tenants.length} / 分组 ${workers.length} / 项目 ${projects.length}`
      );
    }
  } finally {
    dsResourceFetching.value = false;
  }
}

async function saveCluster() {
  if (!clusterForm.clusterCode.trim() || !clusterForm.clusterName.trim() || !clusterForm.endpointUrl.trim()) {
    window.$message?.warning('请填写集群编码、名称和接入地址');
    return;
  }
  const authConfig: Record<string, any> = {};
  if (clusterForm.engineType === 'DOLPHINSCHEDULER') {
    if (clusterForm.token.trim()) authConfig.token = clusterForm.token.trim();
  } else {
    if (clusterForm.username.trim()) authConfig.username = clusterForm.username.trim();
    if (clusterForm.password.trim()) authConfig.password = clusterForm.password.trim();
  }

  const extraConfigJson: Record<string, any> = { ...clusterForm.rawExtraConfig };
  if (clusterForm.engineType === 'DOLPHINSCHEDULER') {
    extraConfigJson.projectName = clusterForm.projectName.trim() || 'tianshu_integration';
    if (clusterForm.projectCode.trim()) extraConfigJson.projectCode = clusterForm.projectCode.trim();
    extraConfigJson.workerGroup = clusterForm.workerGroup.trim() || 'default';
    extraConfigJson.tenantCode = clusterForm.tenantCode.trim() || 'default';
    if (clusterForm.environmentCode.trim()) extraConfigJson.environmentCode = clusterForm.environmentCode.trim();
    if (clusterForm.warningGroupId.trim()) extraConfigJson.warningGroupId = clusterForm.warningGroupId.trim();
  } else {
    extraConfigJson.shadeIdentifier = clusterForm.shadeIdentifier || 'sm4';
    extraConfigJson.clusterName = clusterForm.zetaClusterName.trim() || 'tianshu-zeta';
  }

  const { error } = await fetchSaveIntCluster({
    clusterId: clusterForm.clusterId,
    clusterCode: clusterForm.clusterCode.trim(),
    clusterName: clusterForm.clusterName.trim(),
    engineType: clusterForm.engineType,
    endpointUrl: clusterForm.endpointUrl.trim(),
    authConfig: Object.keys(authConfig).length ? authConfig : undefined,
    extraConfigJson,
    isDefault: clusterForm.isDefault,
    status: clusterForm.status,
    remark: clusterForm.remark
  });
  if (!error) {
    window.$message?.success('引擎集群配置已 SM4 加密保存');
    clusterModalShow.value = false;
    loadClusters();
  }
}

async function testCluster(c: Api.Integration.EngineCluster) {
  const { data, error } = await fetchTestIntCluster(c.clusterId);
  if (!error && data) {
    if (data.connected) window.$message?.success(`连通正常：${data.message || c.endpointUrl}`);
    else window.$message?.warning(`未连通：${data.message || '请确认容器是否已启动'}`);
    loadClusters();
  }
}

async function removeCluster(id: CommonType.IdType) {
  const { error } = await fetchDeleteIntCluster(id);
  if (!error) {
    window.$message?.success('引擎集群已删除');
    loadClusters();
  }
}

// 统一使用 NDataTable 列定义
const instanceColumns: DataTableColumns<Api.Integration.JobInstance> = [
  {
    title: '批次号 / 同步任务',
    key: 'batchNo',
    minWidth: 230,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h(
          'button',
          {
            type: 'button',
            class:
              'cursor-pointer border-0 bg-transparent p-0 text-left font-600 text-12.5px text-slate-800 hover:text-[#0e42d2] dark:text-slate-100 dark:hover:text-blue-300',
            onClick: () =>
              router.push({ path: '/integration/canvas', query: { jobId: String(row.jobId), tab: 'runs' } })
          },
          `${row.jobName} (${row.jobCode})`
        ),
        h(
          'span',
          { class: 'font-mono text-11px text-slate-400' },
          `${row.batchNo} · V${row.jobVersion} · ${TRIGGER_TYPE_LABEL[row.triggerType] || row.triggerType}`
        )
      ])
  },
  {
    title: '通道 / 引擎实例',
    key: 'submitChannel',
    width: 175,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px text-11px' }, [
        h(
          NTag,
          { size: 'tiny', type: 'info', bordered: false },
          () => SUBMIT_CHANNEL_SHORT[row.submitChannel] || row.submitChannel
        ),
        h(
          'span',
          { class: 'font-mono text-slate-400 truncate' },
          row.zetaJobId ? `Zeta: ${row.zetaJobId}` : row.dsWorkflowInstanceId ? `DS: ${row.dsWorkflowInstanceId}` : '-'
        )
      ])
  },
  {
    title: '状态',
    key: 'runStatus',
    width: 108,
    render: row => {
      const st = RUN_STATUS_TAG[row.runStatus] || { label: row.runStatus, type: 'default' as const };
      return h(NTag, { size: 'small', type: st.type, bordered: false }, () => st.label);
    }
  },
  {
    title: '读 / 写 / 脏行',
    key: 'rows',
    width: 168,
    render: row =>
      h(
        'span',
        { class: 'font-mono text-11.5px tabular-nums' },
        `${row.readRows} / ${row.writeRows} / 脏 ${row.dirtyRows}`
      )
  },
  {
    title: '开始时间 / 耗时',
    key: 'startTime',
    width: 165,
    render: row =>
      h('div', { class: 'text-11px text-slate-500' }, [
        h('div', {}, row.startTime || '-'),
        h('div', { class: 'font-mono' }, `${row.durationMs || 0} ms`)
      ])
  },
  {
    title: '操作',
    key: 'actions',
    width: 285,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 4, wrap: false }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', secondary: true, onClick: () => openInstanceDetail(row) },
          () => '监控/日志'
        ),
        row.runStatus === 'RUNNING'
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'warning',
                quaternary: true,
                title: '断点存档（Savepoint）暂停',
                onClick: () => handleSavepointPause(row)
              },
              () => '断点暂停'
            )
          : null,
        row.runStatus === 'PAUSED_SAVEPOINT'
          ? h(
              NButton,
              { size: 'tiny', type: 'success', quaternary: true, onClick: () => handleSavepointResume(row) },
              () => '恢复'
            )
          : null,
        row.runStatus === 'RUNNING'
          ? h(
              NButton,
              { size: 'tiny', type: 'error', quaternary: true, onClick: () => handleStopInstance(row, false) },
              () => '停止'
            )
          : null,
        row.runStatus === 'RUNNING'
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handleStopInstance(row, true) },
              {
                trigger: () => h(NButton, { size: 'tiny', type: 'error', text: true }, () => '强杀'),
                default: () => '强制终止可能丢失未提交状态，确认强杀？'
              }
            )
          : null,
        row.runStatus === 'FAILED'
          ? h(
              NButton,
              { size: 'tiny', type: 'warning', quaternary: true, onClick: () => handleRerunInstance(row, true) },
              () => '失败恢复'
            )
          : null,
        row.runStatus !== 'RUNNING'
          ? h(NButton, { size: 'tiny', quaternary: true, onClick: () => handleRerunInstance(row, false) }, () => '重跑')
          : null
      ])
  }
];

const scheduleColumns: DataTableColumns<Api.Integration.JobDefinition> = [
  {
    title: '同步任务',
    key: 'jobName',
    minWidth: 210,
    render: j =>
      h(
        'button',
        {
          type: 'button',
          class:
            'cursor-pointer border-0 bg-transparent p-0 text-left font-600 text-slate-800 hover:text-[#0e42d2] dark:text-slate-100',
          onClick: () => router.push({ path: '/integration/canvas', query: { jobId: String(j.jobId) } })
        },
        `${j.jobName} (${j.jobCode})`
      )
  },
  {
    title: '模式 / 通道',
    key: 'jobMode',
    width: 210,
    render: j =>
      `${JOB_MODE_LABEL[j.jobMode] || j.jobMode} · ${SUBMIT_CHANNEL_SHORT[j.submitChannel] || j.submitChannel}`
  },
  {
    title: () => h(IntTermHelp, { term: 'cron', label: '定时表达式（Cron）' }),
    key: 'cronExpr',
    width: 175,
    render: j => h('span', { class: 'font-mono text-12px' }, j.cronExpr || '未配置')
  },
  {
    title: () => h(IntTermHelp, { term: 'missed_fire', label: '失火补偿' }),
    key: 'missedFirePolicy',
    width: 135,
    render: j =>
      h(
        'span',
        { class: 'text-11.5px text-slate-500' },
        MISSED_FIRE_LABEL[j.missedFirePolicy || 'SKIP_MISSED'] || j.missedFirePolicy || '跳过过期批次'
      )
  },
  {
    title: '调度状态',
    key: 'scheduleStatus',
    width: 105,
    render: j =>
      h(
        NTag,
        { size: 'tiny', type: j.scheduleStatus === 'ONLINE' ? 'success' : 'default', bordered: false },
        () => SCHEDULE_STATUS_LABEL[j.scheduleStatus] || j.scheduleStatus
      )
  },
  {
    title: '操作',
    key: 'act',
    width: 125,
    render: j =>
      h(
        NButton,
        { size: 'tiny', type: 'primary', secondary: true, onClick: () => openCronModal(j) },
        () => '启停 / 定时'
      )
  }
];

const watermarkColumns: DataTableColumns<Api.Integration.JobWatermark> = [
  { title: '源表标识', key: 'tableKey', minWidth: 160 },
  {
    title: '增量水位列',
    key: 'cursorColumn',
    width: 155,
    render: w => `${w.cursorColumn} (${w.cursorType === 'NUMERIC_ID' ? '自增数字' : '时间戳'})`
  },
  {
    title: () => h(IntTermHelp, { term: 'watermark', label: '当前增量水位' }),
    key: 'cursorValue',
    minWidth: 170,
    render: w => h('span', { class: 'font-mono font-600 text-[#0e42d2] dark:text-blue-300' }, w.cursorValue)
  },
  { title: '上次增量水位', key: 'prevCursorValue', width: 160 },
  { title: '最近行数', key: 'lastSyncRows', width: 100 },
  { title: '重置原因', key: 'resetReason', minWidth: 140 },
  {
    title: '操作',
    key: 'act',
    width: 96,
    render: w =>
      h(NButton, { size: 'tiny', type: 'warning', secondary: true, onClick: () => openWmReset(w) }, () => '重置')
  }
];

const gateColumns: DataTableColumns<Api.Integration.SchemaGateEvent> = [
  { title: '源表', key: 'sourceTableName', minWidth: 165 },
  {
    title: () => h(IntTermHelp, { term: 'schema_gate', label: '212 Schema 变更摘要' }),
    key: 'changeSummary',
    minWidth: 240
  },
  {
    title: '已执行动作',
    key: 'actionTaken',
    width: 130,
    render: e => h(NTag, { size: 'tiny', type: 'warning', bordered: false }, () => e.actionTaken)
  },
  {
    title: '状态',
    key: 'handleStatus',
    width: 135,
    render: e => {
      const m = GATE_STATUS_META[e.handleStatus] || { label: e.handleStatus, type: 'default' as const };
      return h(NTag, { size: 'tiny', type: m.type, bordered: false }, () => m.label);
    }
  },
  {
    title: '处置',
    key: 'act',
    width: 225,
    render: e =>
      h(NSpace, { size: 4, wrap: false }, () => [
        h(NButton, { size: 'tiny', secondary: true, onClick: () => openGateDetail(e) }, () => '差异'),
        e.handleStatus === 'OPEN'
          ? h(
              NButton,
              { size: 'tiny', type: 'info', quaternary: true, onClick: () => handleGateAction(e, 'PROBED') },
              () => '210重探'
            )
          : null,
        e.handleStatus === 'OPEN' || e.handleStatus === 'PROBED'
          ? h(
              NButton,
              { size: 'tiny', type: 'success', quaternary: true, onClick: () => handleGateAction(e, 'RESOLVED') },
              () => '放行'
            )
          : null,
        e.handleStatus === 'OPEN' || e.handleStatus === 'PROBED'
          ? h(NButton, { size: 'tiny', quaternary: true, onClick: () => handleGateAction(e, 'IGNORED') }, () => '忽略')
          : h('span', { class: 'text-11px text-slate-400' }, e.handledBy || '-')
      ])
  }
];

const probeColumns: DataTableColumns<Api.Integration.ChannelProbeLog> = [
  { title: '探活目标', key: 'targetName', minWidth: 170 },
  {
    title: '类型',
    key: 'probeType',
    width: 115,
    render: p => h(NTag, { size: 'tiny', bordered: false }, () => p.probeType)
  },
  {
    title: '状态 / 红绿灯',
    key: 'loadLevel',
    width: 135,
    render: p =>
      h(
        NTag,
        {
          size: 'tiny',
          bordered: false,
          type: p.loadLevel === 'RED' ? 'error' : p.loadLevel === 'ORANGE' ? 'warning' : 'success'
        },
        () => `${p.status} · ${p.loadLevel}`
      )
  },
  {
    title: '延迟 / 积压',
    key: 'latencyMs',
    width: 155,
    render: p => h('span', { class: 'font-mono text-11.5px' }, `${p.latencyMs}ms / 积压 ${p.backlogRows}`)
  },
  { title: '探活时间', key: 'probeTime', width: 160 }
];

const alertEventColumns: DataTableColumns<Api.Integration.AlertEvent> = [
  {
    title: '级别 / 告警标题与内容',
    key: 'title',
    minWidth: 230,
    render: a =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h('div', { class: 'flex items-center gap-6px' }, [
          h(
            NTag,
            { size: 'tiny', type: ALERT_SEVERITY_TAG[a.severity]?.type || 'warning', bordered: false },
            () => ALERT_SEVERITY_TAG[a.severity]?.label || a.severity
          ),
          h('span', { class: 'font-600 text-12px' }, a.title)
        ]),
        h('span', { class: 'text-11px text-slate-400' }, a.content),
        a.handleOpinion
          ? h('span', { class: 'text-10.5px text-emerald-600 dark:text-emerald-300' }, `处置意见：${a.handleOpinion}`)
          : null
      ])
  },
  {
    title: '状态',
    key: 'handleStatus',
    width: 82,
    render: a => {
      const m = ALERT_STATUS_META[a.handleStatus] || { label: a.handleStatus, type: 'default' as const };
      return h(NTag, { size: 'tiny', type: m.type, bordered: false }, () => m.label);
    }
  },
  {
    title: '操作',
    key: 'act',
    width: 155,
    render: a =>
      a.handleStatus === 'OPEN' || a.handleStatus === 'ACKED'
        ? h(NSpace, { size: 4, wrap: false }, () => [
            a.handleStatus === 'OPEN'
              ? h(
                  NButton,
                  { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openAlertHandleModal(a, 'ACKED') },
                  () => '认领'
                )
              : null,
            h(
              NButton,
              { size: 'tiny', type: 'warning', quaternary: true, onClick: () => openAlertHandleModal(a, 'SILENCED') },
              () => '静默'
            ),
            h(
              NButton,
              { size: 'tiny', type: 'success', quaternary: true, onClick: () => openAlertHandleModal(a, 'RESOLVED') },
              () => '解决'
            )
          ])
        : h('span', { class: 'text-11px text-slate-400' }, a.handledBy || '-')
  }
];

const alertRuleColumns: DataTableColumns<Api.Integration.AlertRule> = [
  {
    title: '规则名称',
    key: 'ruleName',
    minWidth: 150,
    render: r =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h('span', { class: 'font-600 text-12px' }, r.ruleName),
        h(
          'span',
          { class: 'text-10.5px text-slate-400' },
          `通道：${r.notifyChannels || 'IN_APP'} · 阈值 ${JSON.stringify(r.conditionJson || {})}`
        )
      ])
  },
  {
    title: '分类 / 级别',
    key: 'alertCategory',
    width: 160,
    render: r =>
      h(NSpace, { size: 4 }, () => [
        h(NTag, { size: 'tiny', bordered: false }, () => ALERT_CATEGORY_LABEL[r.alertCategory] || r.alertCategory),
        h(
          NTag,
          { size: 'tiny', type: ALERT_SEVERITY_TAG[r.severity]?.type || 'warning', bordered: false },
          () => ALERT_SEVERITY_TAG[r.severity]?.label || r.severity
        )
      ])
  },
  {
    title: '启用',
    key: 'enabled',
    width: 68,
    render: r =>
      h(NSwitch, {
        size: 'small',
        value: r.enabled === '1',
        onUpdateValue: (val: boolean) => toggleAlertRuleEnabled(r, val ? '1' : '0')
      })
  },
  {
    title: '操作',
    key: 'act',
    width: 105,
    render: r =>
      h(NSpace, { size: 4, wrap: false }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openEditAlertRule(r) },
          () => '编辑'
        ),
        r.ruleId
          ? h(
              NPopconfirm,
              { onPositiveClick: () => deleteAlertRule(r.ruleId!) },
              {
                trigger: () => h(NButton, { size: 'tiny', type: 'error', quaternary: true }, () => '删'),
                default: () => '确定删除该告警规则？'
              }
            )
          : null
      ])
  }
];

function applyRouteTabAndLoad() {
  const qTab = route.query.tab ? String(route.query.tab) : '';
  if (qTab === 'schedules' || qTab === 'alerts' || qTab === 'clusters' || qTab === 'instances') {
    activeTab.value = qTab;
  }
  return Promise.all([
    loadJobs(),
    loadInstances(),
    loadClusters(),
    loadAlertsAndProbes(),
    loadSchedulesAndWatermarks()
  ]);
}

watch(
  () => route.query.tab,
  tab => {
    const t = tab ? String(tab) : '';
    if (t === 'schedules' || t === 'alerts' || t === 'clusters' || t === 'instances') {
      handleTabChange(t);
    }
  }
);

onMounted(async () => {
  window.addEventListener('resize', handleChartResize);
  await applyRouteTabAndLoad();
});

onActivated(() => {
  applyRouteTabAndLoad();
});

onBeforeUnmount(() => {
  stopLogPolling();
  window.removeEventListener('resize', handleChartResize);
  metricsChart?.dispose();
  metricsChart = null;
});
</script>

<template>
  <div class="h-full flex flex-col gap-14px overflow-auto p-12px">
    <!-- 统一动效水印 KPI 条 -->
    <IntKpiStrip :items="kpiItems" @select="k => handleTabChange(k as any)" />

    <div
      class="flex flex-1 flex-col gap-12px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
    >
      <!-- 顶部 Segmented 切换 -->
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="inline-flex flex-wrap items-center rd-9px bg-slate-100 p-3px dark:bg-white/6">
          <button
            v-for="tab in [
              { key: 'instances', label: '运行实例与补数' },
              { key: 'schedules', label: '调度与增量水位' },
              { key: 'alerts', label: '212 门禁与 233 告警' },
              { key: 'clusters', label: '引擎集群与资源' }
            ]"
            :key="tab.key"
            type="button"
            class="cursor-pointer rd-7px border-0 px-12px py-4px text-12.5px font-600 transition-all"
            :class="
              activeTab === tab.key
                ? 'bg-white text-[#0e42d2] shadow-xs dark:bg-[#2b2f38] dark:text-blue-300'
                : 'bg-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300'
            "
            @click="handleTabChange(tab.key as any)"
          >
            {{ tab.label }}
          </button>
        </div>

        <NSpace size="small" align="center">
          <span v-if="activeTab === 'instances'" class="inline-flex items-center gap-4px">
            <NButton size="small" type="warning" secondary @click="openComplementModal">+ DS 3.4.3 历史补数</NButton>
            <IntTermHelp term="complement" />
          </span>
          <NButton
            v-if="activeTab === 'alerts'"
            size="small"
            type="primary"
            :loading="probing"
            @click="handleRunProbeNow"
          >
            立即全量通道探活
          </NButton>
          <NButton v-if="activeTab === 'clusters'" size="small" type="primary" @click="openClusterModal()">
            + 注册引擎集群
          </NButton>
        </NSpace>
      </div>

      <!-- Tab 1: 运行实例 -->
      <template v-if="activeTab === 'instances'">
        <div
          class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-slate-200/80 bg-slate-50/90 px-12px py-7px dark:border-white/8 dark:bg-white/[0.03]"
        >
          <div class="flex flex-wrap items-center gap-8px">
            <NInput
              v-model:value="instQuery.keyword"
              round
              size="small"
              clearable
              placeholder="批次号 / 作业名 / Zeta ID..."
              class="!w-220px"
              @keyup.enter="
                instQuery.pageNum = 1;
                loadInstances();
              "
            />
            <NSelect
              v-model:value="instQuery.jobId"
              :options="jobOptions"
              size="small"
              filterable
              clearable
              placeholder="按任务筛选"
              class="!w-200px"
              @update:value="
                instQuery.pageNum = 1;
                loadInstances();
              "
            />
            <NSelect
              v-model:value="instQuery.runStatus"
              size="small"
              clearable
              placeholder="运行状态"
              class="!w-135px"
              :options="[
                { label: '运行中', value: 'RUNNING' },
                { label: '执行成功', value: 'SUCCESS' },
                { label: '执行失败', value: 'FAILED' },
                { label: '断点存档暂停', value: 'PAUSED_SAVEPOINT' },
                { label: '已停止', value: 'STOPPED' }
              ]"
              @update:value="
                instQuery.pageNum = 1;
                loadInstances();
              "
            />
          </div>
          <NButton size="small" secondary :loading="loading" @click="loadInstances">刷新</NButton>
        </div>

        <NDataTable
          remote
          size="small"
          :loading="loading"
          :columns="instanceColumns"
          :data="instances"
          :row-key="r => r.instanceId"
          :scroll-x="1160"
          :pagination="{
            page: instQuery.pageNum,
            pageSize: instQuery.pageSize,
            itemCount: instTotal,
            onUpdatePage: p => {
              instQuery.pageNum = p;
              loadInstances();
            }
          }"
        />
      </template>

      <!-- Tab 2: 调度与水位 -->
      <div v-else-if="activeTab === 'schedules'" class="flex flex-col gap-14px">
        <div>
          <div class="mb-8px inline-flex items-center gap-4px text-13px text-slate-800 font-700 dark:text-slate-100">
            <span>DolphinScheduler 3.4.3 定时调度总表</span>
            <IntTermHelp term="cron" />
          </div>
          <NDataTable
            size="small"
            :loading="loading"
            :columns="scheduleColumns"
            :data="jobs"
            :row-key="r => r.jobId"
            :scroll-x="960"
          />
        </div>
        <div>
          <div class="mb-8px inline-flex items-center gap-4px text-13px text-slate-800 font-700 dark:text-slate-100">
            <IntTermHelp term="watermark" label="增量水位台账" />
            <span class="text-11.5px text-slate-400 font-400">（含乐观锁与重置审计）</span>
          </div>
          <NDataTable
            size="small"
            :loading="loading"
            :columns="watermarkColumns"
            :data="watermarks"
            :row-key="r => r.watermarkId"
            :scroll-x="960"
          />
        </div>
      </div>

      <!-- Tab 3: 212 门禁与 233 告警 -->
      <div v-else-if="activeTab === 'alerts'" class="flex flex-col gap-14px">
        <div>
          <div class="mb-8px inline-flex items-center gap-4px text-13px text-slate-800 font-700 dark:text-slate-100">
            <IntTermHelp term="schema_gate" label="GA/DSJ 212 Schema 门禁事件" />
          </div>
          <NDataTable
            size="small"
            :loading="loading"
            :columns="gateColumns"
            :data="gateEvents"
            :row-key="r => r.eventId"
            :scroll-x="920"
          />
        </div>
        <div>
          <div class="mb-8px text-13px text-slate-800 font-700 dark:text-slate-100">
            GA/DSJ 233 通道与双引擎健康探活快照
          </div>
          <NDataTable
            size="small"
            :loading="loading"
            :columns="probeColumns"
            :data="probeLogs"
            :row-key="r => r.probeId"
            :scroll-x="780"
          />
        </div>
        <div class="grid grid-cols-1 gap-12px lg:grid-cols-2">
          <div class="flex flex-col gap-8px">
            <div class="flex flex-wrap items-center justify-between gap-6px">
              <span class="text-13px text-slate-800 font-700 dark:text-slate-100">233 实时告警事件闭环</span>
              <NSpace size="small">
                <NSelect
                  v-model:value="alertEventQuery.handleStatus"
                  size="tiny"
                  clearable
                  placeholder="状态"
                  class="!w-95px"
                  :options="[
                    { label: '未处置', value: 'OPEN' },
                    { label: '已认领', value: 'ACKED' },
                    { label: '已静默', value: 'SILENCED' },
                    { label: '已解决', value: 'RESOLVED' }
                  ]"
                  @update:value="
                    alertEventQuery.pageNum = 1;
                    loadAlertEventPage();
                  "
                />
                <NSelect
                  v-model:value="alertEventQuery.severity"
                  size="tiny"
                  clearable
                  placeholder="级别"
                  class="!w-95px"
                  :options="[
                    { label: '紧急严重', value: 'CRITICAL' },
                    { label: '重要警告', value: 'WARN' },
                    { label: '提示', value: 'INFO' }
                  ]"
                  @update:value="
                    alertEventQuery.pageNum = 1;
                    loadAlertEventPage();
                  "
                />
              </NSpace>
            </div>
            <NDataTable
              remote
              size="small"
              :columns="alertEventColumns"
              :data="alertEvents"
              :row-key="r => r.eventId"
              :pagination="{
                page: alertEventQuery.pageNum,
                pageSize: alertEventQuery.pageSize,
                itemCount: alertEventTotal,
                onUpdatePage: p => {
                  alertEventQuery.pageNum = p;
                  loadAlertEventPage();
                }
              }"
            />
          </div>
          <div class="flex flex-col gap-8px">
            <div class="flex items-center justify-between">
              <span class="text-13px text-slate-800 font-700 dark:text-slate-100">GA/DSJ 233 告警规则</span>
              <NButton size="tiny" type="primary" secondary @click="openAddAlertRule">+ 新增规则</NButton>
            </div>
            <NDataTable
              size="small"
              :columns="alertRuleColumns"
              :data="alertRules"
              :row-key="r => r.ruleId || r.ruleName"
            />
          </div>
        </div>
      </div>

      <!-- Tab 4: 引擎集群 -->
      <div v-else class="flex flex-col gap-12px">
        <div class="grid grid-cols-1 gap-12px md:grid-cols-2">
          <div
            v-for="c in clusters"
            :key="c.clusterId"
            class="flex flex-col justify-between gap-8px rd-12px border border-slate-200/90 bg-slate-50/50 p-14px dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div>
              <div class="flex flex-wrap items-center justify-between gap-8px">
                <div class="flex min-w-0 flex-wrap items-center gap-6px">
                  <NTag :type="c.engineType === 'SEATUNNEL_ZETA' ? 'info' : 'primary'" size="small" :bordered="false">
                    {{ ENGINE_TYPE_LABEL[c.engineType] || c.engineType }}
                  </NTag>
                  <span class="truncate text-14px text-slate-800 font-700 dark:text-slate-100">
                    {{ c.clusterName }}
                  </span>
                  <NTag v-if="c.isDefault === '1'" size="tiny" type="success" :bordered="false">默认</NTag>
                </div>
                <NTag
                  class="shrink-0"
                  :type="c.healthStatus === 'ONLINE' ? 'success' : c.healthStatus === 'OFFLINE' ? 'error' : 'warning'"
                  size="small"
                >
                  {{ HEALTH_STATUS_LABEL[c.healthStatus] || c.healthStatus }}
                </NTag>
              </div>
              <div class="mt-6px break-all font-mono text-12px text-[#0e42d2] dark:text-blue-300">
                {{ c.endpointUrl }}
              </div>
              <div class="mt-4px text-11px text-slate-400">
                版本：{{ c.engineVersion || '-' }} · 最近探活：{{ c.lastCheckTime || '未探测' }} ·
                {{ c.lastCheckMsg || '-' }}
              </div>
            </div>
            <div class="flex justify-end gap-6px border-t border-slate-200/60 pt-8px dark:border-white/8">
              <NButton size="tiny" type="info" secondary @click="testCluster(c)">测试连通</NButton>
              <NButton size="tiny" secondary @click="openClusterModal(c)">编辑</NButton>
              <NPopconfirm @positive-click="removeCluster(c.clusterId)">
                <template #trigger>
                  <NButton size="tiny" type="error" quaternary>删除</NButton>
                </template>
                确定删除集群「{{ c.clusterName }}」？
              </NPopconfirm>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-12px md:grid-cols-2">
          <div class="rd-10px border border-slate-200/80 p-12px dark:border-white/10">
            <div class="mb-6px text-12.5px font-700">SeaTunnel Zeta REST API V2 运行时快照</div>
            <pre class="m-0 max-h-200px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11px text-slate-200">{{
              JSON.stringify(zetaRuntime, null, 2)
            }}</pre>
          </div>
          <div class="rd-10px border border-slate-200/80 p-12px dark:border-white/10">
            <div class="mb-6px text-12.5px font-700">DolphinScheduler 3.4.3 租户、项目与 Worker 分组快照</div>
            <pre class="m-0 max-h-200px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11px text-blue-300">{{
              JSON.stringify(dsResources, null, 2)
            }}</pre>
          </div>
        </div>
      </div>
    </div>

    <!-- 实例详情抽屉（响应式宽度 + 4 序列图 + 增量滚动日志 + 实时引擎快照） -->
    <NDrawer v-model:show="instDrawerShow" width="min(880px, 92vw)">
      <NDrawerContent :title="`作业实例监控与日志 · ${instDetail?.batchNo || ''}`" closable>
        <template v-if="instDetail">
          <NDescriptions bordered size="small" :column="3" label-placement="left" class="mb-12px">
            <NDescriptionsItem label="同步任务">{{ instDetail.jobName }}</NDescriptionsItem>
            <NDescriptionsItem label="运行状态">
              {{ RUN_STATUS_TAG[instDetail.runStatus]?.label || instDetail.runStatus }}
            </NDescriptionsItem>
            <NDescriptionsItem label="通道">
              {{ SUBMIT_CHANNEL_SHORT[instDetail.submitChannel] || instDetail.submitChannel }}
            </NDescriptionsItem>
            <NDescriptionsItem label="读 / 写行">
              {{ instDetail.readRows }} / {{ instDetail.writeRows }}
            </NDescriptionsItem>
            <NDescriptionsItem label="232 脏行">{{ instDetail.dirtyRows }}</NDescriptionsItem>
            <NDescriptionsItem label="耗时">{{ instDetail.durationMs }} ms</NDescriptionsItem>
            <NDescriptionsItem>
              <template #label>
                <IntTermHelp term="watermark" label="增量水位范围" />
              </template>
              {{ instDetail.watermarkStart || '-' }} → {{ instDetail.watermarkEnd || '-' }}
            </NDescriptionsItem>
            <NDescriptionsItem>
              <template #label>
                <IntTermHelp term="savepoint" label="断点存档（Savepoint）" />
              </template>
              {{ instDetail.savepointPath || '无' }}
            </NDescriptionsItem>
            <NDescriptionsItem label="213 对账态">
              {{
                instDetail.reconcileStatus
                  ? RECONCILE_STATUS_TAG[instDetail.reconcileStatus]?.label || instDetail.reconcileStatus
                  : '-'
              }}
            </NDescriptionsItem>
          </NDescriptions>

          <div class="mb-4px inline-flex items-center gap-4px text-12px text-slate-600 font-600 dark:text-slate-300">
            <span>吞吐速率与背压监控</span>
            <IntTermHelp term="backpressure" />
          </div>
          <div ref="metricsChartEl" class="mb-12px h-210px w-full" />

          <NTabs type="line" size="small">
            <NTabPane name="log" tab="引擎执行日志">
              <div class="mb-6px flex flex-wrap items-center justify-between gap-8px">
                <div class="flex items-center gap-8px text-11.5px text-slate-500">
                  <NTag v-if="instLogSource" size="tiny" type="info" :bordered="false">来源: {{ instLogSource }}</NTag>
                  <NCheckbox v-model:checked="instLogAutoFollow" size="small">自动跟随最新日志</NCheckbox>
                </div>
                <NButton size="tiny" secondary @click="refreshCurrentInstanceDetail(true)">手动刷新日志</NButton>
              </div>
              <NSpin :show="instLogLoading">
                <pre
                  ref="instLogPreEl"
                  class="m-0 max-h-300px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11.5px text-slate-200 leading-relaxed"
                  >{{ instLogText }}</pre
                >
              </NSpin>
            </NTabPane>

            <NTabPane name="snapshot" tab="实时引擎 / 检查点快照">
              <div class="flex flex-col gap-10px">
                <NAlert v-if="instDetailPayload?.zetaLiveError" type="warning" size="small">
                  Zeta 实时采集提示：{{ instDetailPayload.zetaLiveError }}
                </NAlert>
                <NAlert v-if="instDetailPayload?.dsLiveError" type="warning" size="small">
                  DolphinScheduler 实时采集提示：{{ instDetailPayload.dsLiveError }}
                </NAlert>
                <div class="grid grid-cols-1 gap-10px md:grid-cols-2">
                  <div>
                    <div class="mb-4px text-12px font-600">
                      <IntTermHelp term="checkpoint" label="检查点与引擎执行节点" />
                    </div>
                    <pre
                      class="m-0 max-h-220px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11px text-emerald-300"
                      >{{
                        JSON.stringify(
                          {
                            checkpoints: instDetailPayload?.checkpoints || null,
                            realtimeVertices: instDetailPayload?.realtimeVertices || null,
                            realtimeEdges: instDetailPayload?.realtimeEdges || null
                          },
                          null,
                          2
                        )
                      }}</pre
                    >
                  </div>
                  <div>
                    <div class="mb-4px text-12px font-600">DolphinScheduler 任务节点状态</div>
                    <pre
                      class="m-0 max-h-220px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11px text-blue-300"
                      >{{
                        JSON.stringify(instDetailPayload?.dsTasks || instDetailPayload?.zetaJobInfo || null, null, 2)
                      }}</pre
                    >
                  </div>
                </div>
              </div>
            </NTabPane>

            <NTabPane name="hocon" tab="作业脚本（HOCON）">
              <div class="mb-6px flex items-center gap-8px text-11.5px text-slate-500 dark:text-slate-400">
                <IntTermHelp term="hocon" label="本次执行作业脚本（HOCON）" />
                <IntTermHelp term="config_shade" label="国密 SM4 脱敏" />
              </div>
              <pre
                class="m-0 max-h-280px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11.5px text-emerald-300"
                >{{ instDetail.renderedHoconMasked || '# 暂无作业脚本（HOCON）记录' }}</pre
              >
            </NTabPane>
          </NTabs>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 212 结构变更门禁差异详情弹窗 -->
    <NModal v-model:show="gateDetailModalShow" preset="card" title="GA/DSJ 212 结构变更门禁详情" style="width: 640px">
      <template v-if="gateDetailTarget">
        <NDescriptions bordered size="small" :column="2" label-placement="left" class="mb-10px">
          <NDescriptionsItem label="源表">{{ gateDetailTarget.sourceTableName || '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="状态">
            {{ GATE_STATUS_META[gateDetailTarget.handleStatus]?.label || gateDetailTarget.handleStatus }}
          </NDescriptionsItem>
          <NDescriptionsItem label="执行动作">{{ gateDetailTarget.actionTaken }}</NDescriptionsItem>
          <NDescriptionsItem>
            <template #label>
              <IntTermHelp term="savepoint" label="断点存档（Savepoint）" />
            </template>
            {{ gateDetailTarget.savepointPath || '无' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="变更摘要" :span="2">{{ gateDetailTarget.changeSummary }}</NDescriptionsItem>
        </NDescriptions>
        <div class="mb-6px text-12px font-600">字段差异明细</div>
        <pre
          class="m-0 mb-10px max-h-180px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11px text-amber-200"
          >{{ JSON.stringify(gateDetailTarget.diffColumnsJson || [], null, 2) }}</pre
        >
        <NInput
          v-model:value="gateHandleOpinion"
          type="textarea"
          :rows="2"
          placeholder="填写处置意见（如已确认新增列无需入库 / 已触发210重探并更新目标表）"
        />
      </template>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="gateDetailModalShow = false">关闭</NButton>
          <NButton
            v-if="gateDetailTarget && gateDetailTarget.handleStatus === 'OPEN'"
            type="info"
            secondary
            @click="handleGateAction(gateDetailTarget, 'PROBED', gateHandleOpinion)"
          >
            210 重探并标记已重探
          </NButton>
          <NButton
            v-if="
              gateDetailTarget &&
              (gateDetailTarget.handleStatus === 'OPEN' || gateDetailTarget.handleStatus === 'PROBED')
            "
            type="success"
            @click="handleGateAction(gateDetailTarget, 'RESOLVED', gateHandleOpinion)"
          >
            确认放行
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 233 告警处置意见弹窗 -->
    <NModal
      v-model:show="alertHandleModalShow"
      preset="card"
      :title="`处置告警事件 · ${ALERT_STATUS_META[alertHandleStatus]?.label || alertHandleStatus}`"
      style="width: 480px"
    >
      <div v-if="alertHandleTarget" class="mb-10px text-12.5px text-slate-600 dark:text-slate-300">
        <b>{{ alertHandleTarget.title }}</b>
        ：{{ alertHandleTarget.content }}
      </div>
      <NInput v-model:value="alertHandleOpinion" type="textarea" :rows="3" placeholder="填写处置说明与根因归档意见" />
      <template #footer>
        <NSpace justify="end">
          <NButton @click="alertHandleModalShow = false">取消</NButton>
          <NButton type="primary" @click="submitAlertHandle">确认提交</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 补数弹窗（升级为标准日期区间选择器） -->
    <NModal v-model:show="compModalShow" preset="card" title="DolphinScheduler 3.4.3 历史补数" style="width: 540px">
      <NForm label-placement="left" :label-width="116" size="small">
        <NFormItem label="选择任务" required>
          <NSelect v-model:value="compForm.jobId" :options="jobOptions" filterable />
        </NFormItem>
        <NFormItem label="补数日期范围">
          <NDatePicker
            v-model:formatted-value="compDateRange"
            type="daterange"
            value-format="yyyy-MM-dd"
            clearable
            class="w-full"
          />
        </NFormItem>
        <NFormItem label="离散日期(选填)">
          <NInput v-model:value="compForm.discreteDates" placeholder="如 2026-11-01,2026-11-05" />
        </NFormItem>
        <NFormItem label="并行补数"><NSwitch v-model:value="compForm.parallel" /></NFormItem>
        <NFormItem>
          <template #label>
            <IntTermHelp term="parallelism" label="补数并行度" />
          </template>
          <NInputNumber v-model:value="compForm.parallelism" :min="1" :max="16" class="w-full" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="compModalShow = false">取消</NButton>
          <NButton type="warning" :loading="compSubmitting" @click="submitComplement">发起补数</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- Cron 调度配置弹窗（补齐失火策略） -->
    <NModal
      v-model:show="cronModalShow"
      preset="card"
      :title="`定时调度配置 · ${cronTargetJob?.jobName || ''}`"
      style="width: 540px"
    >
      <NForm label-placement="left" :label-width="136" size="small">
        <NFormItem label="目标状态">
          <NSwitch v-model:value="cronForm.online">
            <template #checked>上线定时</template>
            <template #unchecked>下线定时</template>
          </NSwitch>
        </NFormItem>
        <NFormItem>
          <template #label>
            <IntTermHelp term="cron" label="定时表达式（Cron）" />
          </template>
          <NInputGroup>
            <NInput v-model:value="cronForm.cronExpr" />
            <NButton @click="previewScheduleCron">预览未来5次</NButton>
          </NInputGroup>
        </NFormItem>
        <div v-if="cronPreviewList.length" class="mb-8px ml-136px flex flex-wrap gap-4px">
          <NTag v-for="t in cronPreviewList" :key="t" size="tiny" type="info">{{ t }}</NTag>
        </div>
        <NFormItem>
          <template #label>
            <IntTermHelp term="missed_fire" label="失火补偿" />
          </template>
          <NSelect v-model:value="cronForm.missedFirePolicy" :options="MISSED_FIRE_OPTIONS" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="cronModalShow = false">取消</NButton>
          <NButton type="primary" @click="submitToggleSchedule">应用变更</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 水位重置弹窗 -->
    <NModal v-model:show="wmResetModalShow" preset="card" title="重置增量水位（强制审计）" style="width: 480px">
      <NForm label-placement="left" :label-width="100" size="small">
        <NFormItem label="新水位值" required><NInput v-model:value="wmResetForm.cursorValue" /></NFormItem>
        <NFormItem label="审计原因" required>
          <NInput v-model:value="wmResetForm.reason" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="wmResetModalShow = false">取消</NButton>
          <NButton type="warning" @click="submitWmReset">确认重置</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 233 告警规则新增/编辑弹窗 -->
    <NModal
      v-model:show="alertRuleModalShow"
      preset="card"
      :title="alertRuleForm.ruleId ? '编辑 GA/DSJ 233 告警规则' : '新增 GA/DSJ 233 告警规则'"
      style="width: 560px"
    >
      <NForm label-placement="left" :label-width="115" size="small">
        <NFormItem label="规则名称" required><NInput v-model:value="alertRuleForm.ruleName" /></NFormItem>
        <NFormItem label="适用范围">
          <NSelect
            v-model:value="alertRuleForm.scopeJobId"
            :options="jobOptions"
            filterable
            clearable
            placeholder="留空表示全局生效"
          />
        </NFormItem>
        <NGrid :cols="2" :x-gap="10">
          <NFormItemGi label="告警分类">
            <NSelect
              v-model:value="alertRuleForm.alertCategory"
              :options="Object.entries(ALERT_CATEGORY_LABEL).map(([v, l]) => ({ label: l, value: v }))"
            />
          </NFormItemGi>
          <NFormItemGi label="严重级别">
            <NSelect
              v-model:value="alertRuleForm.severity"
              :options="[
                { label: '提示 (INFO)', value: 'INFO' },
                { label: '重要警告 (WARN)', value: 'WARN' },
                { label: '紧急严重 (CRITICAL)', value: 'CRITICAL' }
              ]"
            />
          </NFormItemGi>
        </NGrid>
        <NGrid :cols="2" :x-gap="10">
          <NFormItemGi label="触发阈值">
            <NInputNumber v-model:value="alertRuleThreshold" :min="0" class="w-full" />
          </NFormItemGi>
          <NFormItemGi label="静默窗口(分)">
            <NInputNumber v-model:value="alertRuleForm.silenceMinutes" :min="1" class="w-full" />
          </NFormItemGi>
        </NGrid>
        <NFormItem label="通知渠道">
          <NSelect v-model:value="alertRuleNotifyList" :options="NOTIFY_CHANNEL_OPTIONS" multiple />
        </NFormItem>
        <NFormItem label="规则备注"><NInput v-model:value="alertRuleForm.remark" placeholder="选填说明" /></NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="alertRuleModalShow = false">取消</NButton>
          <NButton type="primary" @click="saveAlertRule">保存规则</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 引擎集群弹窗（支持 Zeta BasicAuth + DS 元资源一键拉取回填） -->
    <NModal
      v-model:show="clusterModalShow"
      preset="card"
      :title="clusterForm.clusterId ? '编辑引擎集群' : '注册引擎集群'"
      style="width: 600px"
    >
      <NForm label-placement="left" :label-width="118" size="small">
        <NGrid :cols="2" :x-gap="10">
          <NFormItemGi label="集群编码" required>
            <NInput v-model:value="clusterForm.clusterCode" :disabled="Boolean(clusterForm.clusterId)" />
          </NFormItemGi>
          <NFormItemGi label="集群名称" required>
            <NInput v-model:value="clusterForm.clusterName" />
          </NFormItemGi>
        </NGrid>
        <NFormItem label="引擎类型">
          <NSelect
            v-model:value="clusterForm.engineType"
            :options="[
              { label: 'SeaTunnel Zeta Engine', value: 'SEATUNNEL_ZETA' },
              { label: 'DolphinScheduler 3.4.3', value: 'DOLPHINSCHEDULER' }
            ]"
          />
        </NFormItem>
        <NFormItem label="REST 地址" required><NInput v-model:value="clusterForm.endpointUrl" /></NFormItem>

        <template v-if="clusterForm.engineType === 'SEATUNNEL_ZETA'">
          <NGrid :cols="2" :x-gap="10">
            <NFormItemGi label="Zeta 集群名">
              <NInput v-model:value="clusterForm.zetaClusterName" placeholder="tianshu-zeta" />
            </NFormItemGi>
            <NFormItemGi>
              <template #label>
                <IntTermHelp term="config_shade" label="配置加密脱敏插件" />
              </template>
              <NSelect
                v-model:value="clusterForm.shadeIdentifier"
                :options="[
                  { label: '国密 SM4（推荐）', value: 'sm4' },
                  { label: '内置 Base64', value: 'base64' }
                ]"
              />
            </NFormItemGi>
            <NFormItemGi label="鉴权用户名">
              <NInput v-model:value="clusterForm.username" placeholder="选填（启用鉴权时填写）" />
            </NFormItemGi>
            <NFormItemGi label="鉴权密码">
              <NInput
                v-model:value="clusterForm.password"
                type="password"
                show-password-on="click"
                placeholder="留空不修改"
              />
            </NFormItemGi>
          </NGrid>
        </template>

        <template v-else>
          <NFormItem label="API Token(SM4)">
            <NInput
              v-model:value="clusterForm.token"
              type="password"
              show-password-on="click"
              placeholder="留空不修改既有密钥"
            />
          </NFormItem>
          <div class="mb-10px flex items-center justify-between rd-8px bg-slate-50 px-10px py-6px dark:bg-white/[0.03]">
            <span class="text-11.5px text-slate-500">可从已连通 DS 3.4.3 实时拉取项目、租户、Worker 分组与告警组</span>
            <NButton size="tiny" type="info" secondary :loading="dsResourceFetching" @click="fetchDsResourcesForModal">
              一键拉取 DS 元资源
            </NButton>
          </div>
          <NGrid :cols="2" :x-gap="10">
            <NFormItemGi label="DS 项目名称">
              <NSelect
                v-if="dsProjectOptions.length"
                v-model:value="clusterForm.projectName"
                :options="dsProjectOptions"
                filterable
                tag
                @update:value="(_v, opt: any) => opt?.code && (clusterForm.projectCode = opt.code)"
              />
              <NInput v-else v-model:value="clusterForm.projectName" />
            </NFormItemGi>
            <NFormItemGi label="DS 项目编码">
              <NInput v-model:value="clusterForm.projectCode" placeholder="保存/发布时自动补齐" />
            </NFormItemGi>
            <NFormItemGi label="DS 租户编码">
              <NSelect
                v-if="dsTenantOptions.length"
                v-model:value="clusterForm.tenantCode"
                :options="dsTenantOptions"
                filterable
                tag
              />
              <NInput v-else v-model:value="clusterForm.tenantCode" />
            </NFormItemGi>
            <NFormItemGi label="Worker 分组">
              <NSelect
                v-if="dsWorkerGroupOptions.length"
                v-model:value="clusterForm.workerGroup"
                :options="dsWorkerGroupOptions"
                filterable
                tag
              />
              <NInput v-else v-model:value="clusterForm.workerGroup" />
            </NFormItemGi>
            <NFormItemGi label="环境编码(选填)">
              <NInput v-model:value="clusterForm.environmentCode" placeholder="-1 或 DS 环境码" />
            </NFormItemGi>
            <NFormItemGi label="告警组 ID(选填)">
              <NSelect
                v-if="dsAlertGroupOptions.length"
                v-model:value="clusterForm.warningGroupId"
                :options="dsAlertGroupOptions"
                clearable
                filterable
              />
              <NInput v-else v-model:value="clusterForm.warningGroupId" placeholder="自动创建回调告警组" />
            </NFormItemGi>
          </NGrid>
        </template>

        <NFormItem label="设为默认">
          <NSwitch v-model:value="clusterForm.isDefault" checked-value="1" unchecked-value="0" />
        </NFormItem>
        <NFormItem label="备注"><NInput v-model:value="clusterForm.remark" placeholder="集群部署说明" /></NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="clusterModalShow = false">取消</NButton>
          <NButton type="primary" @click="saveCluster">SM4 加密保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
