<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { type DataTableColumns, NButton, NPopconfirm, NSpace, NTag } from 'naive-ui';
import {
  fetchDeleteIntReconcileRule,
  fetchExecuteIntReconcile,
  fetchGa213StandardBill,
  fetchGa213StandardExceptions,
  fetchGa213StandardProviderReport,
  fetchGa213StandardStats,
  fetchIntJobPage,
  fetchIntReconcileBillPage,
  fetchIntReconcileDiffLogs,
  fetchIntReconcileRules,
  fetchIntReconcileSummary,
  fetchResendIntReconcileBill,
  fetchSaveIntReconcileRule,
  fetchWriteOffIntReconcileBill
} from '@/service/api/integration';
import IntKpiStrip, { type IntKpiCardItem } from '../components/int-kpi-strip.vue';
import IntTermHelp from '../components/int-term-help.vue';
import { DIFF_CATEGORY_LABEL, RECONCILE_STATUS_TAG } from '../components/int-constants';

defineOptions({ name: 'IntegrationReconcile' });

const router = useRouter();
const activeTab = ref<'INGEST' | 'STANDARD' | 'RULES'>('INGEST');
const loading = ref(false);
const summary = ref<Api.Integration.ReconcileSummary>({
  totalBills: 0,
  matchedCount: 0,
  writtenOffCount: 0,
  failedCount: 0,
  supersededCount: 0,
  passRate: 100,
  avgLatencyMs: 0,
  totalProviderRows: 0,
  totalAccepterRows: 0
});

const jobs = ref<Api.Integration.JobDefinition[]>([]);
const bills = ref<Api.Integration.ReconcileBill[]>([]);
const billTotal = ref(0);
const rules = ref<Api.Integration.ReconcileRule[]>([]);

const query = reactive({
  keyword: '',
  billStatus: null as string | null,
  jobId: null as CommonType.IdType | null,
  pageNum: 1,
  pageSize: 15
});

const execModalShow = ref(false);
const executing = ref(false);
const execForm = reactive({
  jobId: null as CommonType.IdType | null,
  stage: 'INGEST',
  method: 'IMMEDIATE',
  condition: '',
  dedupCount: 0,
  problemCount: 0
});

const ruleModalShow = ref(false);
const savingRule = ref(false);
const ruleForm = reactive<Partial<Api.Integration.ReconcileRule>>({
  ruleId: undefined,
  jobId: undefined,
  ruleName: '',
  reconcileStage: 'INGEST',
  reconcileMethod: 'IMMEDIATE',
  checkCount: '1',
  checkSize: '1',
  checkFingerprint: '0',
  fingerprintAlgo: 'MD5',
  fingerprintColumns: '',
  pkColumn: 'id',
  dedupTableName: '',
  problemTableName: 'tianshu_dqc.dqc_problem_records',
  toleranceCount: 0,
  toleranceRatio: 0,
  autoWriteOff: '1',
  autoResendEnabled: '0',
  maxResendTimes: 3,
  providerAdmin: '',
  providerPhone: '',
  accepterAdmin: '',
  accepterPhone: '',
  enabled: '1',
  remark: ''
});

const detailDrawerShow = ref(false);
const selectedBill = ref<Api.Integration.ReconcileBill | null>(null);
const diffLogs = ref<Api.Integration.ReconcileDiffLog[]>([]);
const logsLoading = ref(false);

const resendModalShow = ref(false);
const resendReason = ref('差异账单核查触发补采重发');
const resending = ref(false);
const resendingBillId = ref<string | null>(null);

const writeOffModalShow = ref(false);
const writeOffOpinion = ref('差异已核实并确认销账闭环');
const writingOff = ref(false);

// GA/DSJ 213 §5.5 五大标准接口报文查看与调试台
const stdApiDrawerShow = ref(false);
const stdApiFormat = ref<'json' | 'xml'>('json');
const stdApiBillNo = ref('');
const stdApiOutput = ref('');
const stdApiLoading = ref(false);
const stdReportJson = ref(
  JSON.stringify(
    {
      SJZYBH: 'R-430000000000-00000001',
      SJTS: 1000,
      SJDX: 1.25,
      JRSJ: '2026-12-02 12:00:00',
      JLMGJBDM: '05'
    },
    null,
    2
  )
);

async function openStandardBillViewer(billNo?: string) {
  stdApiDrawerShow.value = true;
  if (billNo) {
    stdApiBillNo.value = billNo;
    await queryStandardBill();
  }
}

async function queryStandardBill() {
  if (!stdApiBillNo.value.trim()) {
    window.$message?.warning('请输入 40 位 GA/DSJ 213 对账单号');
    return;
  }
  stdApiLoading.value = true;
  try {
    const { data, error } = await fetchGa213StandardBill(stdApiBillNo.value.trim(), stdApiFormat.value);
    if (!error) {
      stdApiOutput.value = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }
  } finally {
    stdApiLoading.value = false;
  }
}

async function queryStandardStats() {
  stdApiLoading.value = true;
  try {
    const { data, error } = await fetchGa213StandardStats(
      activeTab.value === 'RULES' ? undefined : activeTab.value,
      stdApiFormat.value
    );
    if (!error) {
      stdApiOutput.value = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }
  } finally {
    stdApiLoading.value = false;
  }
}

async function queryStandardExceptions() {
  stdApiLoading.value = true;
  try {
    const { data, error } = await fetchGa213StandardExceptions(50, stdApiFormat.value);
    if (!error) {
      stdApiOutput.value = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }
  } finally {
    stdApiLoading.value = false;
  }
}

async function testStandardProviderReport() {
  let payload: Record<string, any>;
  try {
    payload = JSON.parse(stdReportJson.value);
  } catch {
    window.$message?.error('报账 JSON 格式不合法');
    return;
  }
  stdApiLoading.value = true;
  try {
    const { data, error } = await fetchGa213StandardProviderReport(payload);
    if (!error) {
      window.$message?.success('已通过 213 标准接口 1 接收提供方报账单');
      stdApiOutput.value = JSON.stringify(data, null, 2);
    }
  } finally {
    stdApiLoading.value = false;
  }
}

function drillDownPrevFailBill(billNo?: string) {
  if (!billNo) return;
  const hit = bills.value.find(b => b.providerBillNo === billNo || b.accepterBillNo === billNo);
  if (hit) {
    openBillDetail(hit);
  } else {
    openStandardBillViewer(billNo);
  }
}

// 修复 BUG-2：读取后端真实字段 writtenOffCount / failedCount
const kpiItems = computed<IntKpiCardItem[]>(() => {
  const passRate = Number(summary.value.passRate ?? 100);
  const failed = Number(summary.value.failedCount ?? 0);
  const writtenOff = Number(summary.value.writtenOffCount ?? 0);
  return [
    {
      key: 'total',
      label: '213 对账单总数',
      term: 'reconcile_213',
      value: summary.value.totalBills ?? 0,
      unit: '份',
      badgeText: `已销账 ${writtenOff}`,
      badgeTone: 'success',
      subLabel: `已重发替代 ${summary.value.supersededCount ?? 0} · 供方总条数 ${(summary.value.totalProviderRows ?? 0).toLocaleString()}`,
      tone: 'primary',
      icon: 'tasks',
      clickable: true
    },
    {
      key: 'rate',
      label: '对账一致性达标率',
      value: `${passRate.toFixed(2)}%`,
      badgeText: passRate >= 99 ? '部标达标' : '低于 99%',
      badgeTone: passRate >= 99 ? 'success' : 'error',
      subLabel: 'GA/DSJ 213 考核红线 ≥ 99%',
      tone: passRate >= 99 ? 'success' : 'error',
      icon: 'check'
    },
    {
      key: 'failed',
      label: '待处置异常失败账单',
      value: failed,
      unit: '份',
      subLabel: '点击快速筛选对账失败账单排查补采',
      tone: failed > 0 ? 'error' : 'warning',
      icon: 'alert',
      clickable: true,
      active: query.billStatus === 'FAILED'
    },
    {
      key: 'latency',
      label: '平均对账核验耗时',
      value: summary.value.avgLatencyMs ?? 0,
      unit: 'ms',
      badgeText: 'Redis 热索引',
      badgeTone: 'primary',
      subLabel: '支持 40 位单号毫秒级溯源',
      tone: 'primary',
      icon: 'speed'
    }
  ];
});

const jobOptions = computed(() => jobs.value.map(j => ({ label: `${j.jobCode} · ${j.jobName}`, value: j.jobId })));

const jobNameMap = computed(() => {
  const m: Record<string, string> = {};
  jobs.value.forEach(j => {
    m[String(j.jobId)] = `${j.jobName} (${j.jobCode})`;
  });
  return m;
});

const BILL_STATUS_PILLS = [
  { label: '全部', value: null },
  { label: '未对账', value: 'UNRECONCILED' },
  { label: '已销账', value: 'WRITTEN_OFF' },
  { label: '待销账', value: 'MATCHED' },
  { label: '对账失败', value: 'FAILED' },
  { label: '已重发替代', value: 'SUPERSEDED' }
];

const METHOD_LABEL: Record<string, string> = {
  IMMEDIATE: '即时对账',
  SCHEDULED: '定时对账',
  INVENTORY: '盘点对账'
};

async function loadJobs() {
  const { data, error } = await fetchIntJobPage({ pageNum: 1, pageSize: 200 });
  if (!error && data) jobs.value = data.rows || [];
}

async function loadSummaryAndBills() {
  loading.value = true;
  try {
    const stage = activeTab.value === 'RULES' ? undefined : activeTab.value;
    const [sumRes, billRes] = await Promise.all([
      fetchIntReconcileSummary(stage),
      activeTab.value !== 'RULES'
        ? fetchIntReconcileBillPage({
            stage,
            billStatus: query.billStatus || undefined,
            jobId: query.jobId || undefined,
            keyword: query.keyword || undefined,
            pageNum: query.pageNum,
            pageSize: query.pageSize
          })
        : Promise.resolve({ error: null, data: null })
    ]);
    if (!sumRes.error && sumRes.data) summary.value = sumRes.data;
    if (!billRes.error && billRes.data) {
      bills.value = billRes.data.rows || [];
      billTotal.value = billRes.data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function loadRules() {
  loading.value = true;
  try {
    const { data, error } = await fetchIntReconcileRules();
    if (!error && data) rules.value = data;
  } finally {
    loading.value = false;
  }
}

function handleTabChange(val: 'INGEST' | 'STANDARD' | 'RULES') {
  activeTab.value = val;
  query.pageNum = 1;
  if (val === 'RULES') loadRules();
  else loadSummaryAndBills();
}

function handleKpiClick(key: string) {
  if (key === 'failed') {
    if (activeTab.value === 'RULES') activeTab.value = 'INGEST';
    query.billStatus = 'FAILED';
    query.pageNum = 1;
    loadSummaryAndBills();
  } else if (key === 'total') {
    query.billStatus = null;
    query.pageNum = 1;
    loadSummaryAndBills();
  }
}

function handleSearch() {
  query.pageNum = 1;
  loadSummaryAndBills();
}

function openExecuteModal() {
  execForm.jobId = jobs.value[0]?.jobId ?? null;
  execForm.stage = activeTab.value === 'STANDARD' ? 'STANDARD' : 'INGEST';
  execForm.method = 'IMMEDIATE';
  execForm.condition = '';
  execForm.dedupCount = 0;
  execForm.problemCount = 0;
  execModalShow.value = true;
}

async function handleExecuteReconcile() {
  if (!execForm.jobId) {
    window.$message?.warning('请选择待对账作业');
    return;
  }
  executing.value = true;
  try {
    const { data, error } = await fetchExecuteIntReconcile({
      jobId: execForm.jobId,
      stage: execForm.stage,
      method: execForm.method,
      condition: execForm.condition || undefined,
      dedupCount: execForm.stage === 'STANDARD' ? execForm.dedupCount : undefined,
      problemCount: execForm.stage === 'STANDARD' ? execForm.problemCount : undefined
    });
    if (!error && data) {
      window.$message?.success(`对账单 ${data.providerBillNo} 已生成（${data.billStatus}）`);
      execModalShow.value = false;
      loadSummaryAndBills();
    }
  } finally {
    executing.value = false;
  }
}

async function openBillDetail(bill: Api.Integration.ReconcileBill) {
  selectedBill.value = bill;
  detailDrawerShow.value = true;
  logsLoading.value = true;
  try {
    const { data, error } = await fetchIntReconcileDiffLogs(bill.billId);
    if (!error && data) diffLogs.value = data;
  } finally {
    logsLoading.value = false;
  }
}

function openResendModal(bill: Api.Integration.ReconcileBill) {
  selectedBill.value = bill;
  resendReason.value = `账单 ${bill.providerBillNo} 存在差异（差值 ${bill.diffCount}），触发补采重发`;
  resendModalShow.value = true;
}

async function handleQuickResend(bill: Api.Integration.ReconcileBill) {
  const key = String(bill.billId);
  if (resendingBillId.value) return;
  resendingBillId.value = key;
  try {
    const reason = `账单 ${bill.providerBillNo} 存在差异（差值 ${bill.diffCount}），触发补采重发`;
    const { data, error } = await fetchResendIntReconcileBill(bill.billId, reason);
    if (!error) {
      const instId = data?.instanceId ? `（补采实例 #${data.instanceId}）` : '';
      window.$message?.success(`已触发补采重发${instId}，新批次将留存原失败账单 SCSBDH`);
      await loadSummaryAndBills();
    }
  } finally {
    resendingBillId.value = null;
  }
}

async function confirmResend() {
  if (!selectedBill.value) return;
  const reason = resendReason.value.trim();
  if (!reason) {
    window.$message?.warning('请填写补采重发原因');
    return;
  }
  resending.value = true;
  try {
    const { data, error } = await fetchResendIntReconcileBill(selectedBill.value.billId, reason);
    if (!error) {
      const instId = data?.instanceId ? `（补采实例 #${data.instanceId}）` : '';
      window.$message?.success(`已触发补采重发${instId}，新批次将留存原失败账单 SCSBDH`);
      resendModalShow.value = false;
      detailDrawerShow.value = false;
      await loadSummaryAndBills();
    }
  } finally {
    resending.value = false;
  }
}

function openWriteOffModal(bill: Api.Integration.ReconcileBill) {
  selectedBill.value = bill;
  writeOffOpinion.value =
    bill.billStatus === 'FAILED' ? '差异已由人工核查确认并审批核销' : '条数与校验指纹一致，核账销账闭环';
  writeOffModalShow.value = true;
}

async function confirmWriteOff() {
  if (!selectedBill.value) return;
  writingOff.value = true;
  try {
    const { data, error } = await fetchWriteOffIntReconcileBill(selectedBill.value.billId, writeOffOpinion.value);
    if (!error && data) {
      window.$message?.success(`账单 ${data.providerBillNo} 已完成销账`);
      writeOffModalShow.value = false;
      selectedBill.value = data;
      if (detailDrawerShow.value) {
        const logRes = await fetchIntReconcileDiffLogs(data.billId);
        if (!logRes.error && logRes.data) diffLogs.value = logRes.data;
      }
      loadSummaryAndBills();
    }
  } finally {
    writingOff.value = false;
  }
}

function openCreateRule() {
  Object.assign(ruleForm, {
    ruleId: undefined,
    jobId: jobs.value[0]?.jobId ?? undefined,
    ruleName: '',
    reconcileStage: 'INGEST',
    reconcileMethod: 'IMMEDIATE',
    checkCount: '1',
    checkSize: '1',
    checkFingerprint: '0',
    fingerprintAlgo: 'MD5',
    fingerprintColumns: '',
    pkColumn: 'id',
    dedupTableName: '',
    problemTableName: 'tianshu_dqc.dqc_problem_records',
    toleranceCount: 0,
    toleranceRatio: 0,
    autoWriteOff: '1',
    autoResendEnabled: '0',
    maxResendTimes: 3,
    inventoryCron: '',
    providerAdmin: '',
    providerPhone: '',
    accepterAdmin: '',
    accepterPhone: '',
    enabled: '1',
    remark: ''
  });
  ruleModalShow.value = true;
}

function openEditRule(rule: Api.Integration.ReconcileRule) {
  Object.assign(ruleForm, { ...rule });
  ruleModalShow.value = true;
}

async function handleSaveRule() {
  if (!ruleForm.jobId || !ruleForm.ruleName?.trim()) {
    window.$message?.warning('请选择关联作业并填写规则名称');
    return;
  }
  savingRule.value = true;
  try {
    const { error } = await fetchSaveIntReconcileRule(ruleForm);
    if (!error) {
      window.$message?.success('对账策略规则已保存');
      ruleModalShow.value = false;
      loadRules();
    }
  } finally {
    savingRule.value = false;
  }
}

async function handleDeleteRule(ruleId: CommonType.IdType) {
  const { error } = await fetchDeleteIntReconcileRule(ruleId);
  if (!error) {
    window.$message?.success('对账规则已删除');
    loadRules();
  }
}

const ingestColumns: DataTableColumns<Api.Integration.ReconcileBill> = [
  {
    title: () => h(IntTermHelp, { term: 'scsbdh', label: 'GA/DSJ 213 对账单号' }),
    key: 'providerBillNo',
    minWidth: 230,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px font-mono text-11.5px' }, [
        h('span', { class: 'font-600 text-slate-800 dark:text-slate-100' }, row.providerBillNo),
        h('span', { class: 'text-slate-400' }, row.accepterBillNo),
        row.prevFailBillNo ? h('span', { class: 'text-amber-600' }, `原失败单号(SCSBDH): ${row.prevFailBillNo}`) : null
      ])
  },
  {
    title: '同步任务 / 资源对象',
    key: 'sourceName',
    minWidth: 165,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px text-12px' }, [
        h(
          'button',
          {
            type: 'button',
            class:
              'cursor-pointer border-0 bg-transparent p-0 text-left font-600 text-slate-800 hover:text-[#0e42d2] dark:text-slate-100 dark:hover:text-blue-300',
            onClick: () =>
              router.push({ path: '/integration/canvas', query: { jobId: String(row.jobId), tab: 'reconcile' } })
          },
          jobNameMap.value[String(row.jobId)] || `作业 #${row.jobId}`
        ),
        h('span', { class: 'font-mono text-11px text-slate-400' }, row.sourceName || row.resourceCode || '-')
      ])
  },
  {
    title: '供方 vs 接方条数 / 差值',
    key: 'counts',
    width: 155,
    render: row =>
      h('div', { class: 'font-mono text-12px tabular-nums' }, [
        h('div', {}, `供 ${row.providerCount.toLocaleString()} / 接 ${row.accepterCount.toLocaleString()}`),
        h(
          'div',
          { class: row.diffCount === 0 ? 'text-emerald-600 font-600' : 'text-rose-600 font-700' },
          row.diffCount === 0 ? 'Δ = 0（一致）' : `差异 ${row.diffCount > 0 ? `+${row.diffCount}` : row.diffCount} 条`
        )
      ])
  },
  {
    title: '方式 / 耗时',
    key: 'method',
    width: 115,
    render: row =>
      h('div', { class: 'flex flex-col gap-3px' }, [
        h(
          NTag,
          { size: 'tiny', type: 'info', bordered: false },
          () => METHOD_LABEL[row.reconcileMethod || ''] || row.reconcileMethod || '-'
        ),
        row.diffCategory
          ? h('span', { class: 'text-11px text-rose-600' }, DIFF_CATEGORY_LABEL[row.diffCategory] || row.diffCategory)
          : h('span', { class: 'font-mono text-11px text-slate-400' }, `${row.reconcileLatencyMs} ms`)
      ])
  },
  {
    title: '状态',
    key: 'billStatus',
    width: 100,
    render: row => {
      const st = RECONCILE_STATUS_TAG[row.billStatus] || { label: row.billStatus, type: 'default' as const };
      return h(NTag, { size: 'small', type: st.type, bordered: false }, () => st.label);
    }
  },
  { title: '对账时间', key: 'reconcileTime', width: 145 },
  {
    title: '操作',
    key: 'actions',
    width: 165,
    render: row =>
      h(NSpace, { size: 'small', wrap: false }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', secondary: true, onClick: () => openBillDetail(row) },
          () => '诊断'
        ),
        row.billStatus === 'FAILED'
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'warning',
                secondary: true,
                loading: resendingBillId.value === String(row.billId),
                disabled: Boolean(resendingBillId.value),
                'data-testid': 'btn-resend-bill',
                onClick: (e: MouseEvent) => {
                  e.stopPropagation();
                  handleQuickResend(row);
                }
              },
              () => '补采'
            )
          : null,
        row.billStatus === 'MATCHED' || row.billStatus === 'FAILED'
          ? h(
              NButton,
              { size: 'tiny', type: 'success', quaternary: true, onClick: () => openWriteOffModal(row) },
              () => '销账'
            )
          : null
      ])
  }
];

const standardColumns: DataTableColumns<Api.Integration.ReconcileBill> = [
  ingestColumns[0],
  ingestColumns[1],
  {
    title: () =>
      h(IntTermHelp, { term: 'conservation_213', label: '213-② 守恒核账明细（ODS = 240 + 去重 + 232问题）' }),
    key: 'conservation',
    minWidth: 270,
    render: row =>
      h('div', { class: 'font-mono text-11.5px flex flex-col gap-2px tabular-nums' }, [
        h(
          'div',
          {},
          `ODS=${row.providerCount} | 240=${row.accepterCount} | 去重=${row.dedupCount} | 问题=${row.problemCount}`
        ),
        h(
          'div',
          { class: row.diffCount === 0 ? 'text-emerald-600 font-700' : 'text-rose-600 font-700' },
          row.diffCount === 0 ? '✓ 守恒公式完全平衡 (Δ=0)' : `✗ 守恒失衡 Δ=${row.diffCount}`
        )
      ])
  },
  ingestColumns[4],
  ingestColumns[5],
  ingestColumns[6]
];

const ruleColumns: DataTableColumns<Api.Integration.ReconcileRule> = [
  { title: '规则名称', key: 'ruleName', minWidth: 180 },
  {
    title: '关联同步任务',
    key: 'jobId',
    minWidth: 180,
    render: r => jobNameMap.value[String(r.jobId)] || `#${r.jobId}`
  },
  {
    title: '对账阶段 / 方式',
    key: 'reconcileStage',
    width: 170,
    render: r =>
      h(NSpace, { size: 4 }, () => [
        h(NTag, { size: 'tiny', type: r.reconcileStage === 'STANDARD' ? 'warning' : 'info', bordered: false }, () =>
          r.reconcileStage === 'STANDARD' ? '213-② 守恒' : '213-① 贴源'
        ),
        h(NTag, { size: 'tiny', bordered: false }, () => METHOD_LABEL[r.reconcileMethod] || r.reconcileMethod)
      ])
  },
  {
    title: '核验要素',
    key: 'checks',
    width: 170,
    render: r =>
      h(NSpace, { size: 4 }, () => [
        r.checkCount === '1' ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, () => '条数') : null,
        r.checkSize === '1' ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, () => '大小') : null,
        r.checkFingerprint === '1'
          ? h(NTag, { size: 'tiny', type: 'primary', bordered: false }, () => r.fingerprintAlgo)
          : null
      ])
  },
  {
    title: '销账策略 / 容差',
    key: 'autoWriteOff',
    width: 135,
    render: r => `${r.autoWriteOff === '1' ? '自动销账' : '人工销账'} · ±${r.toleranceCount}`
  },
  {
    title: '操作',
    key: 'actions',
    width: 140,
    render: r =>
      h(NSpace, { size: 'small' }, () => [
        h(NButton, { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openEditRule(r) }, () => '编辑'),
        r.ruleId
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handleDeleteRule(r.ruleId!) },
              {
                trigger: () => h(NButton, { size: 'tiny', type: 'error', quaternary: true }, () => '删除'),
                default: () => '确定删除该对账策略规则？'
              }
            )
          : null
      ])
  }
];

onMounted(async () => {
  await loadJobs();
  await loadSummaryAndBills();
});
</script>

<template>
  <div class="h-full flex flex-col gap-14px overflow-auto p-12px">
    <!-- 统一动效水印 KPI 条 -->
    <IntKpiStrip :items="kpiItems" @select="handleKpiClick" />

    <!-- 主白卡 -->
    <div
      class="flex flex-1 flex-col gap-12px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
    >
      <!-- 顶部 Segmented 阶段切换 + 立即发起核验 -->
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="inline-flex items-center rd-9px bg-slate-100 p-3px dark:bg-white/6">
          <button
            v-for="tab in [
              { key: 'INGEST', label: '213-① 贴源接入对账' },
              { key: 'STANDARD', label: '213-② 二次分发守恒销账' },
              { key: 'RULES', label: '对账策略规则' }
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

        <NSpace size="small">
          <NButton size="small" secondary @click="openStandardBillViewer()">213 标准服务报文 (JSON/XML)</NButton>
          <NButton v-if="activeTab !== 'RULES'" size="small" type="primary" @click="openExecuteModal">
            + 发起 213 数据核账
          </NButton>
          <NButton v-else size="small" type="primary" @click="openCreateRule">+ 新增对账策略规则</NButton>
        </NSpace>
      </div>

      <!-- 213-② 可视化守恒公式带 -->
      <div
        v-if="activeTab === 'STANDARD'"
        class="flex flex-wrap items-center justify-between gap-8px rd-10px border border-[#0e42d2]/20 bg-[#0e42d2]/[0.04] px-14px py-10px dark:border-blue-400/25 dark:bg-blue-500/10"
      >
        <div class="flex flex-wrap items-center gap-6px text-12.5px">
          <span class="rd-6px bg-[#0e42d2] px-8px py-2px text-11px text-white font-700">213-② 守恒定律</span>
          <span class="font-mono text-slate-800 font-700 dark:text-slate-100">
            ODS 贴源输入总数 = 240 标准入库数 + 主键去重数 + 232 问题库拦截数
          </span>
          <IntTermHelp term="conservation_213" />
        </div>
        <span class="text-11.5px text-slate-500">差值 Δ ≠ 0 时自动阻断销账并支持一键差异下钻与补采</span>
      </div>

      <!-- 检索与状态胶囊带 -->
      <div
        v-if="activeTab !== 'RULES'"
        class="flex flex-wrap items-center justify-between gap-10px rd-8px border border-slate-200/80 bg-slate-50/90 px-12px py-7px dark:border-white/8 dark:bg-white/[0.03]"
      >
        <div class="flex flex-wrap items-center gap-8px">
          <NInput
            v-model:value="query.keyword"
            round
            size="small"
            clearable
            placeholder="40位单号 / 资源名 / 原失败单号(SCSBDH)..."
            class="!w-230px"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          />
          <NSelect
            v-model:value="query.jobId"
            :options="jobOptions"
            size="small"
            filterable
            clearable
            placeholder="按同步任务筛选"
            class="!w-200px"
            @update:value="handleSearch"
          />
          <div class="inline-flex flex-wrap items-center gap-4px">
            <button
              v-for="pill in BILL_STATUS_PILLS"
              :key="String(pill.value)"
              type="button"
              class="cursor-pointer rd-full border px-9px py-2px text-11.5px transition-colors"
              :class="
                query.billStatus === pill.value
                  ? 'border-[#0e42d2]/25 bg-[#0e42d2]/10 text-[#0e42d2] font-600 dark:border-blue-400/30 dark:bg-blue-500/18 dark:text-blue-300'
                  : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-200/60 dark:text-slate-300'
              "
              @click="
                query.billStatus = pill.value;
                handleSearch();
              "
            >
              {{ pill.label }}
            </button>
          </div>
        </div>
        <NButton size="small" secondary :loading="loading" @click="loadSummaryAndBills">刷新</NButton>
      </div>

      <NDataTable
        v-if="activeTab !== 'RULES'"
        remote
        size="small"
        :loading="loading"
        :columns="activeTab === 'STANDARD' ? standardColumns : ingestColumns"
        :data="bills"
        :row-key="r => r.billId"
        :scroll-x="1020"
        :pagination="{
          page: query.pageNum,
          pageSize: query.pageSize,
          itemCount: billTotal,
          showSizePicker: true,
          pageSizes: [10, 15, 30, 50],
          onUpdatePage: p => {
            query.pageNum = p;
            loadSummaryAndBills();
          },
          onUpdatePageSize: ps => {
            query.pageSize = ps;
            query.pageNum = 1;
            loadSummaryAndBills();
          }
        }"
      />
      <NDataTable
        v-else
        size="small"
        :loading="loading"
        :columns="ruleColumns"
        :data="rules"
        :row-key="r => r.ruleId || r.ruleName"
      />
    </div>

    <!-- 手动触发对账弹窗 -->
    <NModal v-model:show="execModalShow" preset="card" title="手动发起 GA/DSJ 213 数据核账" style="width: 520px">
      <NForm label-placement="left" :label-width="118" size="small">
        <NFormItem label="目标同步任务" required>
          <NSelect v-model:value="execForm.jobId" :options="jobOptions" filterable />
        </NFormItem>
        <NFormItem label="对账阶段">
          <NRadioGroup v-model:value="execForm.stage" size="small">
            <NRadioButton value="INGEST">213-① 贴源对账</NRadioButton>
            <NRadioButton value="STANDARD">213-② 守恒销账</NRadioButton>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="对账方式">
          <NSelect
            v-model:value="execForm.method"
            :options="[
              { label: '即时对账', value: 'IMMEDIATE' },
              { label: '定时对账', value: 'SCHEDULED' },
              { label: '盘点对账', value: 'INVENTORY' }
            ]"
          />
        </NFormItem>
        <NFormItem label="范围条件">
          <NInput v-model:value="execForm.condition" placeholder="如 biz_date='2026-12-01'（选填）" />
        </NFormItem>
        <template v-if="execForm.stage === 'STANDARD'">
          <NFormItem label="主键去重条数">
            <NInputNumber v-model:value="execForm.dedupCount" :min="0" class="w-full" />
          </NFormItem>
          <NFormItem label="232 问题库条数">
            <NInputNumber v-model:value="execForm.problemCount" :min="0" class="w-full" />
          </NFormItem>
        </template>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="execModalShow = false">取消</NButton>
          <NButton type="primary" :loading="executing" @click="handleExecuteReconcile">立即核账</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 规则编辑弹窗（补齐全部 GA/DSJ 213 策略参数） -->
    <NModal
      v-model:show="ruleModalShow"
      preset="card"
      :title="ruleForm.ruleId ? '编辑对账规则' : '新增对账策略规则'"
      style="width: min(760px, 94vw)"
    >
      <NForm label-placement="left" :label-width="116" size="small">
        <NGrid :cols="2" :x-gap="12">
          <NFormItemGi label="关联任务" required>
            <NSelect v-model:value="ruleForm.jobId" :options="jobOptions" filterable />
          </NFormItemGi>
          <NFormItemGi label="规则名称" required><NInput v-model:value="ruleForm.ruleName" /></NFormItemGi>
          <NFormItemGi label="对账阶段">
            <NSelect
              v-model:value="ruleForm.reconcileStage"
              :options="[
                { label: '213-① 贴源接入对账', value: 'INGEST' },
                { label: '213-② 二次守恒销账', value: 'STANDARD' }
              ]"
            />
          </NFormItemGi>
          <NFormItemGi label="对账方式">
            <NSelect
              v-model:value="ruleForm.reconcileMethod"
              :options="[
                { label: '即时对账', value: 'IMMEDIATE' },
                { label: '定时对账', value: 'SCHEDULED' },
                { label: '盘点对账', value: 'INVENTORY' }
              ]"
            />
          </NFormItemGi>
          <NFormItemGi label="核验要素">
            <NSpace>
              <NCheckbox
                :checked="ruleForm.checkCount === '1'"
                @update:checked="v => (ruleForm.checkCount = v ? '1' : '0')"
              >
                条数
              </NCheckbox>
              <NCheckbox
                :checked="ruleForm.checkSize === '1'"
                @update:checked="v => (ruleForm.checkSize = v ? '1' : '0')"
              >
                大小
              </NCheckbox>
              <NCheckbox
                :checked="ruleForm.checkFingerprint === '1'"
                @update:checked="v => (ruleForm.checkFingerprint = v ? '1' : '0')"
              >
                指纹
              </NCheckbox>
            </NSpace>
          </NFormItemGi>
          <NFormItemGi label="指纹算法">
            <NSelect
              v-model:value="ruleForm.fingerprintAlgo"
              :options="[
                { label: 'MD5', value: 'MD5' },
                { label: 'SHA1', value: 'SHA1' }
              ]"
            />
          </NFormItemGi>
          <NFormItemGi label="主键列名"><NInput v-model:value="ruleForm.pkColumn" placeholder="如 id" /></NFormItemGi>
          <NFormItemGi label="指纹参与列">
            <NInput v-model:value="ruleForm.fingerprintColumns" placeholder="留空按主键，逗号分隔" />
          </NFormItemGi>
          <NFormItemGi label="容差条数">
            <NInputNumber v-model:value="ruleForm.toleranceCount" :min="0" class="w-full" />
          </NFormItemGi>
          <NFormItemGi label="容差比率 (0~1)">
            <NInputNumber v-model:value="ruleForm.toleranceRatio" :min="0" :max="1" :step="0.001" class="w-full" />
          </NFormItemGi>
          <NFormItemGi>
            <template #label>
              <IntTermHelp term="cron" label="定时盘点表达式（Cron）" />
            </template>
            <NInput v-model:value="ruleForm.inventoryCron" placeholder="如 0 30 2 * * ?（选填）" />
          </NFormItemGi>
          <NFormItemGi label="自动补采重发">
            <NSpace align="center">
              <NSwitch v-model:value="ruleForm.autoResendEnabled" checked-value="1" unchecked-value="0" />
              <span class="text-11.5px text-slate-400">最大次数</span>
              <NInputNumber v-model:value="ruleForm.maxResendTimes" :min="1" :max="10" size="tiny" class="!w-72px" />
            </NSpace>
          </NFormItemGi>
          <template v-if="ruleForm.reconcileStage === 'STANDARD'">
            <NFormItemGi label="213-② 去重表名">
              <NInput v-model:value="ruleForm.dedupTableName" placeholder="选填，如 dwd_dedup_log" />
            </NFormItemGi>
            <NFormItemGi label="213-② 问题表名">
              <NInput v-model:value="ruleForm.problemTableName" placeholder="如 tianshu_dqc.dqc_problem_records" />
            </NFormItemGi>
          </template>
          <NFormItemGi label="自动销账">
            <NSwitch v-model:value="ruleForm.autoWriteOff" checked-value="1" unchecked-value="0" />
          </NFormItemGi>
          <NFormItemGi label="规则启用">
            <NSwitch v-model:value="ruleForm.enabled" checked-value="1" unchecked-value="0" />
          </NFormItemGi>
          <NFormItemGi label="供方责任人"><NInput v-model:value="ruleForm.providerAdmin" /></NFormItemGi>
          <NFormItemGi label="供方联系电话"><NInput v-model:value="ruleForm.providerPhone" /></NFormItemGi>
          <NFormItemGi label="接方责任人"><NInput v-model:value="ruleForm.accepterAdmin" /></NFormItemGi>
          <NFormItemGi label="接方联系电话"><NInput v-model:value="ruleForm.accepterPhone" /></NFormItemGi>
        </NGrid>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="ruleModalShow = false">取消</NButton>
          <NButton type="primary" :loading="savingRule" @click="handleSaveRule">保存规则</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 213 差异诊断抽屉 -->
    <NDrawer v-model:show="detailDrawerShow" width="min(780px, 92vw)">
      <NDrawerContent :title="`GA/DSJ 213 对账单诊断与销账 · ${selectedBill?.providerBillNo || ''}`" closable>
        <template v-if="selectedBill">
          <div
            class="mb-12px flex flex-wrap items-center justify-between gap-8px rd-10px bg-slate-50 p-10px dark:bg-white/[0.04]"
          >
            <div class="flex items-center gap-8px">
              <NTag :type="RECONCILE_STATUS_TAG[selectedBill.billStatus]?.type || 'default'" size="medium">
                {{ RECONCILE_STATUS_TAG[selectedBill.billStatus]?.label || selectedBill.billStatus }}
              </NTag>
              <span class="text-12px text-slate-600 dark:text-slate-300">{{ selectedBill.resultDesc }}</span>
            </div>
            <NSpace size="small">
              <NButton size="small" secondary @click="openStandardBillViewer(selectedBill.providerBillNo)">
                查看 213 标准报文
              </NButton>
              <NButton
                size="small"
                secondary
                @click="
                  router.push({
                    path: '/integration/canvas',
                    query: { jobId: String(selectedBill.jobId), tab: 'runs' }
                  })
                "
              >
                进入任务工作台 →
              </NButton>
              <NButton
                v-if="selectedBill.billStatus === 'FAILED'"
                size="small"
                type="warning"
                @click="openResendModal(selectedBill)"
              >
                触发补采重发
              </NButton>
              <NButton
                v-if="selectedBill.billStatus === 'MATCHED' || selectedBill.billStatus === 'FAILED'"
                size="small"
                type="success"
                @click="openWriteOffModal(selectedBill)"
              >
                核账销账
              </NButton>
            </NSpace>
          </div>

          <NDescriptions bordered size="small" :column="2" label-placement="left">
            <NDescriptionsItem label="供方 40 位单号">{{ selectedBill.providerBillNo }}</NDescriptionsItem>
            <NDescriptionsItem label="接方 40 位单号">{{ selectedBill.accepterBillNo }}</NDescriptionsItem>
            <NDescriptionsItem label="供方/接方编码">
              {{ selectedBill.providerCode }} → {{ selectedBill.accepterCode }}
            </NDescriptionsItem>
            <NDescriptionsItem label="资源/数据名">
              {{ selectedBill.resourceCode || '-' }} / {{ selectedBill.sourceName || '-' }}
            </NDescriptionsItem>
            <NDescriptionsItem label="供方条数">{{ selectedBill.providerCount.toLocaleString() }}</NDescriptionsItem>
            <NDescriptionsItem label="接方条数">{{ selectedBill.accepterCount.toLocaleString() }}</NDescriptionsItem>
            <NDescriptionsItem label="去重 / 232问题">
              {{ selectedBill.dedupCount }} / {{ selectedBill.problemCount }}
            </NDescriptionsItem>
            <NDescriptionsItem label="差异条数">
              <span :class="selectedBill.diffCount === 0 ? 'text-emerald-600 font-700' : 'text-rose-600 font-700'">
                {{ selectedBill.diffCount }}
              </span>
            </NDescriptionsItem>
            <NDescriptionsItem label="供/接大小(MB)">
              {{ selectedBill.providerSizeMb }} / {{ selectedBill.accepterSizeMb }}
            </NDescriptionsItem>
            <NDescriptionsItem label="对账耗时">{{ selectedBill.reconcileLatencyMs }} ms</NDescriptionsItem>
            <NDescriptionsItem label="供方指纹">{{ selectedBill.providerFingerprint || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="接方指纹">{{ selectedBill.accepterFingerprint || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="起止记录 ID">
              {{ selectedBill.startRecordId || '-' }} ~ {{ selectedBill.endRecordId || '-' }}
            </NDescriptionsItem>
            <NDescriptionsItem>
              <template #label>
                <IntTermHelp term="scsbdh" label="补采原失败单号（SCSBDH）" />
              </template>
              <NButton
                v-if="selectedBill.prevFailBillNo"
                size="tiny"
                text
                type="warning"
                @click="drillDownPrevFailBill(selectedBill.prevFailBillNo)"
              >
                {{ selectedBill.prevFailBillNo }} (点击追溯 →)
              </NButton>
              <span v-else>无</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="重发 / 异常 / 销账">
              {{ selectedBill.resendCount }} / {{ selectedBill.exceptionCount }} / {{ selectedBill.writeOffCount }}
            </NDescriptionsItem>
            <NDescriptionsItem label="销账人 / 时间">
              {{ selectedBill.writeOffBy || '-' }} · {{ selectedBill.writeOffTime || '-' }}
            </NDescriptionsItem>
          </NDescriptions>

          <NDivider title-placement="left">差异定位、补采重发与销账审计日志</NDivider>
          <NSpin :show="logsLoading">
            <NEmpty v-if="!diffLogs.length" size="small" description="暂无差异处置记录" />
            <NTimeline v-else>
              <NTimelineItem
                v-for="lg in diffLogs"
                :key="lg.logId"
                :type="lg.logType === 'WRITE_OFF' ? 'success' : lg.logType === 'RESEND' ? 'warning' : 'error'"
                :title="`${lg.logType} · ${lg.diffKeySummary || ''}`"
                :time="`${lg.occurTime} (${lg.operatorName || 'system'})`"
              >
                <div class="text-12px text-slate-600">{{ lg.detailMsg }}</div>
                <div v-if="lg.sampleDiffPksJson?.length" class="mt-6px flex flex-wrap gap-4px">
                  <span class="text-11px text-slate-400">差异主键采样：</span>
                  <NTag v-for="pk in lg.sampleDiffPksJson" :key="pk" size="tiny" type="error">{{ pk }}</NTag>
                </div>
              </NTimelineItem>
            </NTimeline>
          </NSpin>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- GA/DSJ 213 §5.5 五大标准对外服务报文调试台 -->
    <NDrawer v-model:show="stdApiDrawerShow" width="min(760px, 92vw)">
      <NDrawerContent title="GA/DSJ 213-2019 §5.5 五大标准对外接口调试台（JSON / XML 双协议）" closable>
        <div class="flex flex-col gap-12px">
          <div class="flex flex-wrap items-center gap-8px">
            <NRadioGroup v-model:value="stdApiFormat" size="small">
              <NRadioButton value="json">JSON 协议</NRadioButton>
              <NRadioButton value="xml">XML 协议</NRadioButton>
            </NRadioGroup>
            <NInput
              v-model:value="stdApiBillNo"
              size="small"
              class="min-w-280px flex-1 font-mono"
              placeholder="输入 40 位对账单号 (DZT-/DZJ-/DZF-...)"
            />
            <NButton size="small" type="primary" :loading="stdApiLoading" @click="queryStandardBill">
              查 23 项标准账单
            </NButton>
          </div>
          <NSpace size="small">
            <NButton size="tiny" secondary :loading="stdApiLoading" @click="queryStandardStats">
              接口3：查 213 标准统计报文
            </NButton>
            <NButton size="tiny" secondary :loading="stdApiLoading" @click="queryStandardExceptions">
              接口4：查异常账单标准清单
            </NButton>
          </NSpace>
          <NCollapse>
            <NCollapseItem
              title="接口1：测试数据提供方报账接收 (POST /standard/provider-report，支持勘误双别名)"
              name="report"
            >
              <NInput v-model:value="stdReportJson" type="textarea" :rows="5" class="font-mono text-12px" />
              <div class="mt-8px flex justify-end">
                <NButton size="tiny" type="warning" :loading="stdApiLoading" @click="testStandardProviderReport">
                  发送模拟报账报文
                </NButton>
              </div>
            </NCollapseItem>
          </NCollapse>
          <div class="text-12px text-slate-500 font-600">
            接口实时响应报文（含 FSSJ/JRSJ、SCSBDH/SCSBZDH、SJMGJB/JLMGJBDM 双别名）
          </div>
          <pre
            class="h-360px overflow-auto rd-8px bg-[#0f172a] p-12px font-mono text-11.5px text-emerald-300 whitespace-pre-wrap"
            >{{ stdApiOutput || '// 点击上方按钮查询或调试 GA/DSJ 213 标准服务报文' }}</pre
          >
        </div>
      </NDrawerContent>
    </NDrawer>

    <NModal v-model:show="resendModalShow" preset="card" title="确认触发补采重发" style="width: min(500px, 92vw)">
      <div
        v-if="selectedBill"
        class="mb-10px rd-8px border border-amber-300/70 bg-amber-50/70 px-12px py-8px text-12px text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
      >
        <div class="inline-flex items-center gap-4px font-mono font-600">
          <IntTermHelp term="scsbdh" label="补采原失败单号（SCSBDH）" />
          <span>：{{ selectedBill.providerBillNo }}</span>
        </div>
        <div class="mt-2px text-11.5px">
          供方 {{ selectedBill.providerCount }} 条 / 接方 {{ selectedBill.accepterCount }} 条（差异 Δ={{
            selectedBill.diffCount
          }}）。确认后原单将置为「已重发替代」并立即触发补采实例重跑。
        </div>
      </div>
      <NInput
        v-model:value="resendReason"
        type="textarea"
        :rows="3"
        placeholder="请填写补采重发原因（留存 GA/DSJ 213 审计日志）"
      />
      <template #footer>
        <NSpace justify="end">
          <NButton @click="resendModalShow = false">取消</NButton>
          <NButton type="warning" data-testid="btn-confirm-resend" :loading="resending" @click="confirmResend">
            确认补采
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <NModal v-model:show="writeOffModalShow" preset="card" title="确认核账销账" style="width: 460px">
      <NInput v-model:value="writeOffOpinion" type="textarea" :rows="3" />
      <template #footer>
        <NSpace justify="end">
          <NButton @click="writeOffModalShow = false">取消</NButton>
          <NButton type="success" :loading="writingOff" @click="confirmWriteOff">确认销账</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
