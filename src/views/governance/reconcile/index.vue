<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NEmpty,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NPagination,
  NPopconfirm,
  NSelect,
  NSkeleton,
  NSpace,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  NTimeline,
  NTimelineItem,
  NTooltip,
  type DataTableColumns,
  type DataTableProps,
  type DropdownOption
} from 'naive-ui';
import {
  exportUnifiedReconcileFile,
  fetchDeleteUnifiedReconcileRule,
  fetchExecuteUnifiedReconcile,
  fetchResendUnifiedReconcileBill,
  fetchSaveUnifiedReconcileRule,
  fetchUnifiedReconcileBillPage,
  fetchUnifiedReconcileChain,
  fetchUnifiedReconcileLogs,
  fetchUnifiedReconcileOwners,
  fetchUnifiedReconcileProblems,
  fetchUnifiedReconcileRules,
  fetchUnifiedReconcileSummary,
  fetchWriteOffUnifiedReconcileBill
} from '@/service/api/governance/reconcile';
import {
  fetchGa213StandardBill,
  fetchGa213StandardExceptions,
  fetchGa213StandardProviderReport,
  fetchGa213StandardStats,
  fetchGa213StandardWriteOff
} from '@/service/api/integration';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'GovernanceReconcile' });

type ViewMode = 'ALL' | 'INTEGRATION' | 'PROCESSING' | 'RULES';

const route = useRoute();
const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const canReconcileConfig = computed(
  () => hasAuth('governance:reconcile:config') || hasAuth('integration:reconcile:config')
);
const canReconcileRun = computed(
  () =>
    hasAuth('governance:reconcile:run') || hasAuth('integration:reconcile:run') || hasAuth('processing:reconcile:run')
);
const canReconcileWriteOff = computed(
  () =>
    hasAuth('governance:reconcile:writeoff') ||
    hasAuth('integration:reconcile:writeoff') ||
    hasAuth('processing:reconcile:run')
);
const canReconcileExport = computed(
  () =>
    hasAuth('governance:reconcile:export') ||
    hasAuth('governance:reconcile:list') ||
    hasAuth('integration:reconcile:list')
);
const pendingOpenBillId = ref<string | null>(null);

const viewMode = ref<ViewMode>('ALL');
const loading = ref(false);
const initialized = ref(false);
const exporting = ref(false);
const fetchError = ref('');

const summary = ref<Api.GovernanceReconcile.UnifiedSummary>({
  totalBills: 0,
  writtenOffCount: 0,
  matchedCount: 0,
  failedCount: 0,
  supersededCount: 0,
  unreconciledCount: 0,
  passRate: 100,
  avgLatencyMs: 0,
  totalProviderRows: 0,
  totalAccepterRows: 0,
  totalDedupRows: 0,
  totalProblemRows: 0,
  totalFilteredRows: 0,
  integrationBills: 0,
  processingBills: 0,
  integrationFailedCount: 0,
  processingFailedCount: 0
});

const owners = ref<Api.GovernanceReconcile.OwnerOption[]>([]);
const bills = ref<Api.GovernanceReconcile.ReconcileBill[]>([]);
const billTotal = ref(0);
const rules = ref<Api.GovernanceReconcile.ReconcileRule[]>([]);

const query = reactive({
  keyword: '',
  billStatus: null as string | null,
  ownerId: null as CommonType.IdType | null,
  upstreamBillNo: '',
  ruleDomain: 'ALL' as Api.GovernanceReconcile.BizDomain,
  pageNum: 1,
  pageSize: 12
});

let searchTimer: ReturnType<typeof setTimeout> | null = null;

// 手工核账弹窗
const execModalShow = ref(false);
const executing = ref(false);
const execForm = reactive({
  bizDomain: 'INTEGRATION' as 'INTEGRATION' | 'PROCESSING',
  ownerId: null as CommonType.IdType | null,
  stage: 'INGEST',
  method: 'IMMEDIATE',
  condition: '',
  dedupCount: null as number | null,
  problemCount: null as number | null
});

// 策略规则弹窗
const ruleModalShow = ref(false);
const savingRule = ref(false);
const ruleForm = reactive({
  ruleId: undefined as CommonType.IdType | undefined,
  bizDomain: 'INTEGRATION' as 'INTEGRATION' | 'PROCESSING',
  ownerId: null as CommonType.IdType | null,
  ruleName: '',
  reconcileStage: 'INGEST',
  reconcileMethod: 'IMMEDIATE',
  checkCount: '1',
  checkSize: '1',
  checkFingerprint: '1',
  fingerprintAlgo: 'MD5',
  fingerprintColumns: '',
  pkColumn: 'id',
  dedupTableName: '',
  problemTableName: 'dqc_problem_records',
  toleranceCount: 0,
  toleranceRatioPct: 0,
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

// 诊断抽屉
const detailDrawerShow = ref(false);
const detailTab = ref<'overview' | 'problems'>('overview');
const detailLoading = ref(false);
const currentBill = ref<Api.GovernanceReconcile.ReconcileBill | null>(null);
const currentLogs = ref<Api.GovernanceReconcile.ReconcileDiffLog[]>([]);
const currentChain = ref<Api.GovernanceReconcile.BillChain | null>(null);
const hasChainRelations = computed(() => {
  const c = currentChain.value;
  if (!c) return false;
  return Boolean(c.upstreamBill || c.downstreamBills.length || c.resendHistory.length || c.supersededBy.length);
});

// 物理问题明细
const problemLoading = ref(false);
const problemPage = reactive({ pageNum: 1, pageSize: 15 });
const problemData = ref<Api.GovernanceReconcile.ProblemRecordsPage>({
  rows: [],
  total: 0,
  supported: false
});

// 人工核销弹窗
const writeOffModalShow = ref(false);
const writeOffLoading = ref(false);
const writeOffTarget = ref<Api.GovernanceReconcile.ReconcileBill | null>(null);
const writeOffOpinion = ref('');

// 补采/重跑弹窗
const resendModalShow = ref(false);
const resendLoading = ref(false);
const resendTarget = ref<Api.GovernanceReconcile.ReconcileBill | null>(null);
const resendReason = ref('');

// 对外标准对账报文调试抽屉
const stdDrawerShow = ref(false);
const stdApiType = ref<'bill' | 'stats' | 'exceptions' | 'report' | 'writeoff'>('stats');
const stdFormat = ref<'json' | 'xml'>('json');
const stdBillNo = ref('');
const stdOpinion = ref('对外标准接口核账确认销账');
const stdPayloadText = ref('');
const stdLoading = ref(false);
const stdReportBody = ref(
  JSON.stringify(
    {
      DZDBH: 'DZT-430000000000-00001-20261211-00000001',
      SJTGFBH: 'DP-430000000000-00001',
      SJZYBH: 'R-430000000000-00000001',
      SJLYMC: '外部业务库表报送示例',
      SJLYLX: '数据库',
      SJTS: 1000,
      SJDX: 1.25,
      SJZW: 'd41d8cd98f00b204e9800998ecf8427e',
      SJZWLX: 'MD5',
      DZFF: '即时对账'
    },
    null,
    2
  )
);

const STATUS_META: Record<string, { label: string; cls: string }> = {
  WRITTEN_OFF: {
    label: '已销账',
    cls: 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
  },
  MATCHED: {
    label: '待销账',
    cls: 'bg-[#0284C7]/10 text-[#0284C7] dark:bg-sky-500/18 dark:text-sky-300'
  },
  FAILED: {
    label: '对账失败',
    cls: 'bg-[#C81E2B]/10 text-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300'
  },
  UNRECONCILED: {
    label: '未对账',
    cls: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300'
  },
  SUPERSEDED: {
    label: '已重发替代',
    cls: 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]'
  }
};

const METHOD_LABEL: Record<string, string> = {
  IMMEDIATE: '即时对账',
  SCHEDULED: '定时对账',
  INVENTORY: '盘点对账',
  即时对账: '即时对账',
  定时对账: '定时对账',
  盘点对账: '盘点对账'
};

const DIFF_CAT_LABEL: Record<string, string> = {
  COUNT_MISMATCH: '条数差异',
  SIZE_MISMATCH: '体积差异',
  FINGERPRINT_MISMATCH: '摘要指纹差异',
  RANGE_MISMATCH: '起止范围差异',
  TIMEOUT_MISSING: '超时未达'
};

const statusOptions = [
  { label: '已销账', value: 'WRITTEN_OFF' },
  { label: '待销账', value: 'MATCHED' },
  { label: '对账失败', value: 'FAILED' },
  { label: '未对账', value: 'UNRECONCILED' },
  { label: '已重发替代', value: 'SUPERSEDED' }
];

const exportDropdownOptions: DropdownOption[] = [
  { label: '导出对账台账 (CSV)', key: 'csv' },
  { label: '导出标准报文 (JSON)', key: 'json' },
  { label: '导出标准报文 (XML)', key: 'xml' }
];

const activeBizDomain = computed<Api.GovernanceReconcile.BizDomain>(() => {
  if (viewMode.value === 'INTEGRATION') return 'INTEGRATION';
  if (viewMode.value === 'PROCESSING') return 'PROCESSING';
  if (viewMode.value === 'RULES') return query.ruleDomain;
  return 'ALL';
});

const ownerSelectOptions = computed(() => {
  const dom = viewMode.value === 'RULES' ? query.ruleDomain : activeBizDomain.value;
  return owners.value
    .filter(o => dom === 'ALL' || o.bizDomain === dom)
    .map(o => ({
      label: `${o.bizDomain === 'PROCESSING' ? '[加工] ' : '[接入] '}${o.ownerName}${o.ownerCode ? ` (${o.ownerCode})` : ''}`,
      value: String(o.ownerId)
    }));
});

const execOwnerOptions = computed(() =>
  owners.value
    .filter(o => o.bizDomain === execForm.bizDomain)
    .map(o => ({
      label: `${o.ownerName}${o.sourceTable ? ` · ${o.sourceTable}` : ''}`,
      value: String(o.ownerId)
    }))
);

const ruleOwnerOptions = computed(() =>
  owners.value
    .filter(o => o.bizDomain === ruleForm.bizDomain)
    .map(o => ({
      label: `${o.ownerName}${o.ownerCode ? ` (${o.ownerCode})` : ''}`,
      value: String(o.ownerId)
    }))
);

const activeOwnerLabel = computed(() => {
  if (!query.ownerId) return '';
  const hit = owners.value.find(o => String(o.ownerId) === String(query.ownerId));
  return hit ? hit.ownerName : `任务 #${query.ownerId}`;
});

const totalInterceptedRows = computed(
  () =>
    Number(summary.value.totalDedupRows || 0) +
    Number(summary.value.totalProblemRows || 0) +
    Number(summary.value.totalFilteredRows || 0)
);

const tableThemeOverrides = computed<DataTableProps['themeOverrides']>(() =>
  themeStore.darkMode
    ? {
        thColor: '#232327',
        thTextColor: '#98a2b3',
        thFontWeight: '500',
        thPaddingSmall: '9px 14px',
        tdPaddingSmall: '10px 14px',
        tdColor: '#1c1c1e',
        tdColorHover: '#24252a',
        borderColor: 'rgba(255, 255, 255, 0.08)'
      }
    : {
        thColor: '#f8fafc',
        thTextColor: '#526074',
        thFontWeight: '500',
        thPaddingSmall: '9px 14px',
        tdPaddingSmall: '10px 14px',
        tdColor: '#ffffff',
        tdColorHover: '#f8fafc',
        borderColor: 'rgba(15, 23, 42, 0.07)'
      }
);

/** Apple HIG 居中省略 40 位单号：保留前缀、月日与末 4 位流水号，确保同行瞬间可辨 */
function formatCompactBillNo(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '—';
  const parts = s.split('-');
  if (parts.length >= 5) {
    const prefix = parts[0];
    const datePart = parts[parts.length - 2];
    const seqPart = parts[parts.length - 1];
    const mmdd = datePart.length === 8 ? datePart.slice(4) : datePart;
    const shortSeq = seqPart.length > 4 ? seqPart.slice(-4) : seqPart;
    return `${prefix} · ${mmdd}-${shortSeq}`;
  }
  if (s.length > 18) {
    return `${s.slice(0, 6)}…${s.slice(-6)}`;
  }
  return s;
}

function formatCompact(n?: number | null): string {
  const val = Number(n ?? 0);
  if (val >= 100_000_000) return `${(val / 100_000_000).toFixed(2)}亿`;
  if (val >= 10_000) return `${(val / 10_000).toFixed(1)}万`;
  return val.toLocaleString('zh-CN');
}

function formatTime(raw?: string | null): string {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ');
  return s.length >= 19 ? s.slice(0, 19) : s;
}

function formatShortTime(raw?: string | null): string {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ');
  return s.length >= 16 ? s.slice(5, 16) : s;
}

function methodLabel(m?: string | null): string {
  if (!m) return '即时对账';
  return METHOD_LABEL[m] || METHOD_LABEL[m.toUpperCase()] || m;
}

function applyRouteQuery() {
  const domain = String(route.query.domain || route.query.bizDomain || '').toUpperCase();
  const tab = String(route.query.tab || '').toUpperCase();
  if (tab === 'RULES') {
    viewMode.value = 'RULES';
    if (domain === 'INTEGRATION' || domain === 'PROCESSING') {
      query.ruleDomain = domain;
    }
  } else if (domain === 'INTEGRATION' || domain === 'PROCESSING') {
    viewMode.value = domain;
  } else {
    viewMode.value = 'ALL';
  }
  const ownerId = route.query.ownerId || route.query.jobId || route.query.taskId;
  query.ownerId = ownerId ? String(ownerId) : null;
  query.keyword = route.query.keyword ? String(route.query.keyword) : '';
  query.billStatus = route.query.billStatus ? String(route.query.billStatus).toUpperCase() : null;
  query.upstreamBillNo = route.query.upstreamBillNo ? String(route.query.upstreamBillNo) : '';
  pendingOpenBillId.value = route.query.billId ? String(route.query.billId) : null;
  query.pageNum = 1;
}

async function loadOwners() {
  const { data, error } = await fetchUnifiedReconcileOwners('ALL');
  if (!error && data) {
    owners.value = data;
  }
}

async function loadAll() {
  loading.value = true;
  fetchError.value = '';
  try {
    const sumDomain: Api.GovernanceReconcile.BizDomain =
      viewMode.value === 'INTEGRATION' || viewMode.value === 'PROCESSING' ? viewMode.value : 'ALL';
    if (viewMode.value === 'RULES') {
      const [sumRes, ruleRes] = await Promise.all([
        fetchUnifiedReconcileSummary({ bizDomain: 'ALL' }),
        fetchUnifiedReconcileRules({
          bizDomain: query.ruleDomain,
          ownerId: query.ownerId ?? undefined
        })
      ]);
      if (!sumRes.error && sumRes.data) summary.value = sumRes.data;
      if (!ruleRes.error && ruleRes.data) rules.value = ruleRes.data;
      initialized.value = true;
    } else {
      const [sumRes, billRes] = await Promise.all([
        fetchUnifiedReconcileSummary({ bizDomain: sumDomain }),
        fetchUnifiedReconcileBillPage({
          bizDomain: sumDomain,
          billStatus: query.billStatus || undefined,
          ownerId: query.ownerId ?? undefined,
          keyword: query.keyword.trim() || undefined,
          upstreamBillNo: query.upstreamBillNo || undefined,
          pageNum: query.pageNum,
          pageSize: query.pageSize
        })
      ]);
      if (!sumRes.error && sumRes.data) summary.value = sumRes.data;
      if (!billRes.error && billRes.data) {
        bills.value = billRes.data.rows || [];
        billTotal.value = billRes.data.total || 0;
        initialized.value = true;
        if (pendingOpenBillId.value) {
          const targetId = pendingOpenBillId.value;
          pendingOpenBillId.value = null;
          const hitBill = bills.value.find(b => String(b.billId) === targetId);
          if (hitBill) {
            openBillDiagnostic(hitBill);
          }
        }
      } else {
        fetchError.value = '对账台账加载失败，请重试';
      }
    }
  } catch {
    fetchError.value = '对账台账加载失败，请重试';
  } finally {
    loading.value = false;
  }
}

function handleSwitchView(mode: ViewMode) {
  if (viewMode.value === mode) return;
  viewMode.value = mode;
  query.pageNum = 1;
  // 若当前选中任务不属于目标域则自动清空
  if (query.ownerId && (mode === 'INTEGRATION' || mode === 'PROCESSING')) {
    const hit = owners.value.find(o => String(o.ownerId) === String(query.ownerId));
    if (hit && hit.bizDomain !== mode) {
      query.ownerId = null;
    }
  }
  loadAll();
}

function handleKeywordInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    query.pageNum = 1;
    loadAll();
  }, 260);
}

function handleQuickFilterFailed() {
  if (viewMode.value === 'RULES') {
    viewMode.value = 'ALL';
  }
  query.billStatus = query.billStatus === 'FAILED' ? null : 'FAILED';
  query.pageNum = 1;
  loadAll();
}

function handleResetFilters() {
  query.keyword = '';
  query.billStatus = null;
  query.ownerId = null;
  query.upstreamBillNo = '';
  query.pageNum = 1;
  loadAll();
}

function navigateToOwner(row: Api.GovernanceReconcile.ReconcileBill) {
  if (!row.routePath) return;
  router.push({
    path: row.routePath,
    query: row.routeQuery || {}
  });
}

async function openBillDiagnostic(
  row: Api.GovernanceReconcile.ReconcileBill,
  initialTab: 'overview' | 'problems' = 'overview'
) {
  currentBill.value = row;
  detailTab.value = initialTab;
  detailDrawerShow.value = true;
  detailLoading.value = true;
  currentLogs.value = [];
  currentChain.value = null;
  problemData.value = { rows: [], total: 0, supported: row.bizDomain === 'PROCESSING' };
  problemPage.pageNum = 1;
  try {
    const [logsRes, chainRes] = await Promise.all([
      fetchUnifiedReconcileLogs(row.billId),
      fetchUnifiedReconcileChain(row.billId)
    ]);
    if (!logsRes.error && logsRes.data) currentLogs.value = logsRes.data;
    if (!chainRes.error && chainRes.data) {
      currentChain.value = chainRes.data;
      if (chainRes.data.current) currentBill.value = chainRes.data.current;
    }
  } finally {
    detailLoading.value = false;
  }
  if (initialTab === 'problems' && row.bizDomain === 'PROCESSING') {
    await loadProblemRecords();
  }
}

async function loadProblemRecords() {
  if (!currentBill.value || currentBill.value.bizDomain !== 'PROCESSING') return;
  problemLoading.value = true;
  try {
    const { data, error } = await fetchUnifiedReconcileProblems(currentBill.value.billId, {
      pageNum: problemPage.pageNum,
      pageSize: problemPage.pageSize
    });
    if (!error && data) {
      problemData.value = data;
    }
  } finally {
    problemLoading.value = false;
  }
}

watch(detailTab, val => {
  if (val === 'problems' && currentBill.value?.bizDomain === 'PROCESSING' && !problemData.value.rows.length) {
    loadProblemRecords();
  }
});

// 手工核账
function openExecuteModal() {
  const selectedOwner = query.ownerId ? owners.value.find(o => String(o.ownerId) === String(query.ownerId)) : undefined;
  execForm.bizDomain = selectedOwner?.bizDomain || (viewMode.value === 'PROCESSING' ? 'PROCESSING' : 'INTEGRATION');
  execForm.ownerId = selectedOwner ? String(selectedOwner.ownerId) : null;
  execForm.stage = execForm.bizDomain === 'PROCESSING' ? 'STANDARD' : 'INGEST';
  execForm.method = 'IMMEDIATE';
  execForm.condition = '';
  execForm.dedupCount = null;
  execForm.problemCount = null;
  execModalShow.value = true;
}

watch(
  () => execForm.bizDomain,
  dom => {
    execForm.ownerId = null;
    execForm.stage = dom === 'PROCESSING' ? 'STANDARD' : 'INGEST';
  }
);

async function submitExecute() {
  if (!execForm.ownerId) {
    window.$message?.warning('请选择需要核账的任务');
    return;
  }
  executing.value = true;
  try {
    const { data, error } = await fetchExecuteUnifiedReconcile({
      bizDomain: execForm.bizDomain,
      ownerId: execForm.ownerId,
      stage: execForm.stage,
      method: execForm.method,
      condition: execForm.condition.trim() || undefined,
      dedupCount: execForm.stage === 'STANDARD' ? execForm.dedupCount : undefined,
      problemCount: execForm.stage === 'STANDARD' ? execForm.problemCount : undefined
    });
    if (!error && data) {
      window.$message?.success(`核账完成：${data.resultDesc || data.providerBillNo}`);
      execModalShow.value = false;
      if (viewMode.value === 'RULES') viewMode.value = 'ALL';
      await loadAll();
    }
  } finally {
    executing.value = false;
  }
}

// 补采 / 重跑
function openResendModal(row: Api.GovernanceReconcile.ReconcileBill) {
  resendTarget.value = row;
  resendReason.value = row.bizDomain === 'PROCESSING' ? '加工守恒差异触发任务重跑补数' : '对账差异触发源表补采重发';
  resendModalShow.value = true;
}

async function submitResend() {
  if (!resendTarget.value) return;
  resendLoading.value = true;
  try {
    const { data, error } = await fetchResendUnifiedReconcileBill(resendTarget.value.billId, resendReason.value.trim());
    if (!error && data) {
      window.$message?.success(data.message || '已触发补采重跑');
      resendModalShow.value = false;
      detailDrawerShow.value = false;
      await loadAll();
    }
  } finally {
    resendLoading.value = false;
  }
}

// 人工核销 / 确认销账
function openWriteOffModal(row: Api.GovernanceReconcile.ReconcileBill) {
  writeOffTarget.value = row;
  writeOffOpinion.value = row.billStatus === 'FAILED' ? '' : '核账一致，确认完成销账';
  writeOffModalShow.value = true;
}

async function submitWriteOff() {
  if (!writeOffTarget.value) return;
  if (writeOffTarget.value.billStatus === 'FAILED' && !writeOffOpinion.value.trim()) {
    window.$message?.warning('对账失败单执行人工核销必须填写审批理由');
    return;
  }
  writeOffLoading.value = true;
  try {
    const { data, error } = await fetchWriteOffUnifiedReconcileBill(
      writeOffTarget.value.billId,
      writeOffOpinion.value.trim()
    );
    if (!error && data) {
      window.$message?.success('核销完成，已同步更新关联任务与实例对账状态');
      writeOffModalShow.value = false;
      if (currentBill.value && String(currentBill.value.billId) === String(data.billId)) {
        await openBillDiagnostic(data, detailTab.value);
      }
      await loadAll();
    }
  } finally {
    writeOffLoading.value = false;
  }
}

// 策略规则管理
function openCreateRule() {
  const dom: 'INTEGRATION' | 'PROCESSING' =
    viewMode.value === 'PROCESSING' || query.ruleDomain === 'PROCESSING' ? 'PROCESSING' : 'INTEGRATION';
  Object.assign(ruleForm, {
    ruleId: undefined,
    bizDomain: dom,
    ownerId: null,
    ruleName: '',
    reconcileStage: dom === 'PROCESSING' ? 'STANDARD' : 'INGEST',
    reconcileMethod: 'IMMEDIATE',
    checkCount: '1',
    checkSize: dom === 'INTEGRATION' ? '1' : '0',
    checkFingerprint: dom === 'INTEGRATION' ? '1' : '0',
    fingerprintAlgo: 'MD5',
    fingerprintColumns: '',
    pkColumn: 'id',
    dedupTableName: '',
    problemTableName: 'dqc_problem_records',
    toleranceCount: 0,
    toleranceRatioPct: 0,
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

function openEditRule(r: Api.GovernanceReconcile.ReconcileRule) {
  const dom: 'INTEGRATION' | 'PROCESSING' = r.bizDomain === 'PROCESSING' ? 'PROCESSING' : 'INTEGRATION';
  const rawRatio = Number(r.toleranceRatio || 0);
  const pct = rawRatio > 1 ? rawRatio : Number((rawRatio * 100).toFixed(4));
  Object.assign(ruleForm, {
    ruleId: r.ruleId,
    bizDomain: dom,
    ownerId: r.ownerId ? String(r.ownerId) : dom === 'PROCESSING' ? String(r.procTaskId || '') : String(r.jobId || ''),
    ruleName: r.ruleName || '',
    reconcileStage: r.reconcileStage || (dom === 'PROCESSING' ? 'STANDARD' : 'INGEST'),
    reconcileMethod: r.reconcileMethod || 'IMMEDIATE',
    checkCount: r.checkCount || '1',
    checkSize: r.checkSize || '0',
    checkFingerprint: r.checkFingerprint || '0',
    fingerprintAlgo: r.fingerprintAlgo || 'MD5',
    fingerprintColumns: r.fingerprintColumns || '',
    pkColumn: r.pkColumn || 'id',
    dedupTableName: r.dedupTableName || '',
    problemTableName: r.problemTableName || 'dqc_problem_records',
    toleranceCount: Number(r.toleranceCount || 0),
    toleranceRatioPct: pct,
    autoWriteOff: r.autoWriteOff || '1',
    autoResendEnabled: r.autoResendEnabled || '0',
    maxResendTimes: Number(r.maxResendTimes ?? 3),
    inventoryCron: r.inventoryCron || '',
    providerAdmin: r.providerAdmin || '',
    providerPhone: r.providerPhone || '',
    accepterAdmin: r.accepterAdmin || '',
    accepterPhone: r.accepterPhone || '',
    enabled: r.enabled || '1',
    remark: r.remark || ''
  });
  ruleModalShow.value = true;
}

async function submitSaveRule() {
  if (!ruleForm.ownerId) {
    window.$message?.warning('请选择规则绑定的任务');
    return;
  }
  savingRule.value = true;
  try {
    const ratioDecimal = Number(((ruleForm.toleranceRatioPct || 0) / 100).toFixed(6));
    const payload: Partial<Api.GovernanceReconcile.ReconcileRule> = {
      ruleId: ruleForm.ruleId,
      bizDomain: ruleForm.bizDomain,
      ownerId: ruleForm.ownerId,
      jobId: ruleForm.bizDomain === 'INTEGRATION' ? ruleForm.ownerId : 0,
      procTaskId: ruleForm.bizDomain === 'PROCESSING' ? ruleForm.ownerId : undefined,
      ruleName: ruleForm.ruleName.trim(),
      reconcileStage: ruleForm.bizDomain === 'PROCESSING' ? 'STANDARD' : ruleForm.reconcileStage,
      reconcileMethod: ruleForm.reconcileMethod,
      checkCount: ruleForm.checkCount,
      checkSize: ruleForm.bizDomain === 'INTEGRATION' ? ruleForm.checkSize : '0',
      checkFingerprint: ruleForm.bizDomain === 'INTEGRATION' ? ruleForm.checkFingerprint : '0',
      fingerprintAlgo: ruleForm.fingerprintAlgo,
      fingerprintColumns: ruleForm.fingerprintColumns.trim(),
      pkColumn: ruleForm.pkColumn.trim(),
      dedupTableName: ruleForm.dedupTableName.trim(),
      problemTableName: ruleForm.problemTableName.trim(),
      toleranceCount: ruleForm.toleranceCount,
      toleranceRatio: ratioDecimal,
      autoWriteOff: ruleForm.autoWriteOff,
      autoResendEnabled: ruleForm.bizDomain === 'INTEGRATION' ? ruleForm.autoResendEnabled : '0',
      maxResendTimes: ruleForm.maxResendTimes,
      inventoryCron: ruleForm.bizDomain === 'INTEGRATION' ? ruleForm.inventoryCron.trim() : '',
      providerAdmin: ruleForm.providerAdmin.trim(),
      providerPhone: ruleForm.providerPhone.trim(),
      accepterAdmin: ruleForm.accepterAdmin.trim(),
      accepterPhone: ruleForm.accepterPhone.trim(),
      enabled: ruleForm.enabled,
      remark: ruleForm.remark.trim()
    };
    const { error } = await fetchSaveUnifiedReconcileRule(payload);
    if (!error) {
      window.$message?.success('对账策略规则已保存');
      ruleModalShow.value = false;
      await loadAll();
    }
  } finally {
    savingRule.value = false;
  }
}

async function handleDeleteRule(ruleId?: CommonType.IdType) {
  if (!ruleId) return;
  const { error } = await fetchDeleteUnifiedReconcileRule(ruleId);
  if (!error) {
    window.$message?.success('对账策略规则已删除');
    await loadAll();
  }
}

// 导出
async function handleExport(key: string) {
  const fmt = key === 'xml' || key === 'json' ? key : 'csv';
  exporting.value = true;
  try {
    await exportUnifiedReconcileFile(
      {
        bizDomain: activeBizDomain.value,
        billStatus: query.billStatus || undefined,
        ownerId: query.ownerId ?? undefined,
        keyword: query.keyword.trim() || undefined
      },
      fmt
    );
    window.$message?.success(`已导出 ${fmt.toUpperCase()} 对账文件`);
  } catch (e: any) {
    window.$message?.error(e?.message || '导出失败');
  } finally {
    exporting.value = false;
  }
}

// 对外标准对账报文调试
function openStdDrawer(billNo?: string) {
  if (billNo) {
    stdBillNo.value = billNo;
    stdApiType.value = 'bill';
  }
  stdDrawerShow.value = true;
  runStdPreview();
}

async function runStdPreview() {
  stdLoading.value = true;
  try {
    let res: { data: any; error: any };
    if (stdApiType.value === 'bill') {
      if (!stdBillNo.value.trim()) {
        stdPayloadText.value = '请先输入 40 位对账单号';
        return;
      }
      res = await fetchGa213StandardBill(stdBillNo.value.trim(), stdFormat.value);
    } else if (stdApiType.value === 'exceptions') {
      res = await fetchGa213StandardExceptions(50, stdFormat.value);
    } else if (stdApiType.value === 'report') {
      const parsed = JSON.parse(stdReportBody.value);
      res = await fetchGa213StandardProviderReport(parsed);
    } else if (stdApiType.value === 'writeoff') {
      if (!stdBillNo.value.trim()) {
        stdPayloadText.value = '请先输入待销账的 40 位对账单号';
        return;
      }
      res = await fetchGa213StandardWriteOff(stdBillNo.value.trim(), stdOpinion.value.trim());
      if (!res.error) await loadAll();
    } else {
      res = await fetchGa213StandardStats(undefined, stdFormat.value);
    }
    if (res.error) {
      stdPayloadText.value = String(res.error?.message || '报文查询失败');
    } else {
      stdPayloadText.value = typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2);
    }
  } catch (e: any) {
    stdPayloadText.value = `请求异常：${e?.message || e}`;
  } finally {
    stdLoading.value = false;
  }
}

async function copyStdPayload() {
  if (!stdPayloadText.value) return;
  try {
    await navigator.clipboard.writeText(stdPayloadText.value);
    window.$message?.success('已复制标准报文内容');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

function downloadStdPayload() {
  if (!stdPayloadText.value) return;
  const ext = stdFormat.value === 'xml' ? 'xml' : 'json';
  const blob = new Blob([stdPayloadText.value], {
    type: ext === 'xml' ? 'application/xml;charset=utf-8' : 'application/json;charset=utf-8'
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `标准对账报文_${stdApiType.value}_${Date.now()}.${ext}`;
  a.click();
  window.URL.revokeObjectURL(url);
}

function renderBillStatusCell(status: string) {
  if (status === 'FAILED') {
    return h(
      'span',
      {
        class:
          'inline-flex w-fit items-center gap-5px rd-6px bg-[#C81E2B]/10 px-7px py-1.5px text-12px font-600 text-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300'
      },
      [
        h('span', { class: 'h-6px w-6px shrink-0 rd-full bg-[#C81E2B] dark:bg-rose-400', 'aria-hidden': 'true' }),
        '对账失败'
      ]
    );
  }
  const dotMap: Record<string, { label: string; dot: string; text: string }> = {
    WRITTEN_OFF: {
      label: '已销账',
      dot: 'bg-[#0F8A43] dark:bg-emerald-400',
      text: 'text-[#0F8A43] font-500 dark:text-emerald-400'
    },
    MATCHED: {
      label: '待销账',
      dot: 'bg-[#0284C7] dark:bg-sky-400',
      text: 'text-[#0284C7] font-500 dark:text-sky-400'
    },
    UNRECONCILED: {
      label: '未对账',
      dot: 'bg-[#B45309] dark:bg-amber-400',
      text: 'text-[#B45309] font-500 dark:text-amber-300'
    },
    SUPERSEDED: {
      label: '已重发',
      dot: 'bg-[#94A3B8] dark:bg-slate-500',
      text: 'text-[#526074] dark:text-[#98A2B3]'
    }
  };
  const cfg = dotMap[status] || {
    label: status || '—',
    dot: 'bg-[#CBD5E1]',
    text: 'text-[#526074]'
  };
  return h('span', { class: `inline-flex items-center gap-5px whitespace-nowrap text-12.5px ${cfg.text}` }, [
    h('span', { class: `h-6px w-6px shrink-0 rd-full ${cfg.dot}`, 'aria-hidden': 'true' }),
    cfg.label
  ]);
}

// 统一账单列表列定义（7 列均衡比例，横向双胶囊展示源端→目标端，宽屏无留白断层，操作列右固定）
const billColumns: DataTableColumns<Api.GovernanceReconcile.ReconcileBill> = [
  {
    title: '归属任务 / 对账单号',
    key: 'ownerName',
    minWidth: 220,
    render: row => {
      const isProc = row.bizDomain === 'PROCESSING';
      return h('div', { class: 'flex min-w-0 flex-col gap-4px py-1px' }, [
        h('div', { class: 'flex min-w-0 items-center gap-6px' }, [
          h(
            'span',
            {
              class: `shrink-0 rd-4px px-5px py-1.5px text-10.5px font-600 leading-none ${
                isProc
                  ? 'bg-[#6D28D9]/[0.09] text-[#6D28D9] dark:bg-violet-500/20 dark:text-violet-300'
                  : 'bg-[#0284C7]/[0.09] text-[#0284C7] dark:bg-sky-500/20 dark:text-sky-300'
              }`
            },
            isProc ? '加工' : '接入'
          ),
          row.routePath
            ? h(
                'button',
                {
                  type: 'button',
                  title: `${row.ownerName || '未绑定任务'}（点击进入任务工作台）`,
                  class:
                    'min-w-0 truncate border-0 bg-transparent p-0 text-left text-13px font-600 text-[#0F172A] cursor-pointer transition-colors hover:text-primary dark:text-slate-100',
                  onClick: () => navigateToOwner(row)
                },
                row.ownerName || '未绑定任务'
              )
            : h(
                'span',
                { class: 'min-w-0 truncate text-13px font-600 text-[#0F172A] dark:text-slate-100' },
                row.ownerName || '外部报送单'
              )
        ]),
        h('div', { class: 'flex min-w-0 items-center gap-6px text-11.5px text-[#526074] dark:text-[#98A2B3]' }, [
          h(
            'button',
            {
              type: 'button',
              title: `完整单号：${row.providerBillNo}（点击打开诊断详情）`,
              class:
                'shrink-0 border-0 bg-transparent p-0 font-mono text-11.5px text-[#526074] tabular-nums cursor-pointer transition-colors hover:text-primary dark:text-[#98A2B3]',
              onClick: () => openBillDiagnostic(row)
            },
            formatCompactBillNo(row.providerBillNo)
          ),
          row.prevFailBillNo
            ? h(
                'span',
                {
                  class:
                    'shrink-0 rd-4px bg-[#B45309]/10 px-4px py-0.5px text-10.5px text-[#B45309] dark:text-amber-300',
                  title: `原失败单：${row.prevFailBillNo}`
                },
                '重发'
              )
            : null
        ])
      ]);
    }
  },
  {
    title: '源端 → 目标端',
    key: 'locations',
    minWidth: 280,
    render: row => {
      const src = row.sourceLocation || row.sourceName || '—';
      const tgt = row.targetLocation || '—';
      return h(
        NTooltip,
        { placement: 'top', delay: 160 },
        {
          trigger: () =>
            h('div', { class: 'flex min-w-0 items-center gap-6px py-2px' }, [
              h('span', { class: 'rec-tbl-pill max-w-170px truncate' }, src),
              h(
                'svg',
                {
                  width: 13,
                  height: 13,
                  viewBox: '0 0 16 16',
                  fill: 'none',
                  class: 'shrink-0 text-[#94A3B8] dark:text-slate-500',
                  'aria-hidden': 'true'
                },
                [
                  h('path', {
                    d: 'M3 8h10M9.5 4.5 13 8l-3.5 3.5',
                    stroke: 'currentColor',
                    'stroke-width': 1.6,
                    'stroke-linecap': 'round',
                    'stroke-linejoin': 'round'
                  })
                ]
              ),
              h('span', { class: 'rec-tbl-pill rec-tbl-pill--target max-w-210px truncate' }, tgt)
            ]),
          default: () =>
            h('div', { class: 'font-mono text-12px leading-relaxed' }, [
              h('div', {}, `源端：${src}`),
              h('div', {}, `目标：${tgt}`)
            ])
        }
      );
    }
  },
  {
    title: '核验数据与守恒',
    key: 'counts',
    width: 188,
    render: row => {
      const isProc = row.bizDomain === 'PROCESSING';
      const diff = Number(row.diffCount || 0);
      const dedup = Number(row.dedupCount || 0);
      const prob = Number(row.problemCount || 0);
      const flt = Number(row.filteredCount || 0);
      const hasBreakdown = dedup > 0 || prob > 0 || flt > 0;
      const breakdownParts: ReturnType<typeof h>[] = [];
      if (dedup > 0) breakdownParts.push(h('span', {}, `去重 ${formatCompact(dedup)}`));
      if (prob > 0) {
        breakdownParts.push(
          h(
            'button',
            {
              type: 'button',
              title: '点击下钻查看物理问题隔离明细',
              class:
                'border-0 bg-transparent p-0 text-11px text-[#B45309] font-600 cursor-pointer hover:underline dark:text-amber-300',
              onClick: () => openBillDiagnostic(row, 'problems')
            },
            `问题 ${formatCompact(prob)} ↗`
          )
        );
      }
      if (flt > 0) breakdownParts.push(h('span', {}, `滤除 ${formatCompact(flt)}`));
      return h('div', { class: 'flex flex-col gap-3px py-1px tabular-nums' }, [
        h('div', { class: 'flex items-center gap-7px whitespace-nowrap text-12.5px' }, [
          h(
            'span',
            { class: 'font-mono text-[#0F172A] font-500 dark:text-slate-100' },
            `${formatCompact(row.providerCount)} → ${formatCompact(row.accepterCount)}`
          ),
          diff === 0
            ? h('span', { class: 'text-11.5px text-[#0F8A43] font-500 dark:text-emerald-400' }, '平账')
            : h(
                'span',
                {
                  class:
                    'rd-4px bg-[#C81E2B]/10 px-5px py-0.5px font-mono text-11px font-600 text-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300'
                },
                `Δ ${diff > 0 ? `+${diff}` : diff}`
              )
        ]),
        isProc
          ? h(
              'div',
              { class: 'flex flex-wrap items-center gap-x-7px gap-y-2px text-11px text-[#526074] dark:text-[#98A2B3]' },
              hasBreakdown ? breakdownParts : [h('span', {}, '全量合规无剔除')]
            )
          : h('div', { class: 'flex items-center gap-6px text-11px text-[#526074] dark:text-[#98A2B3]' }, [
              h('span', {}, row.fingerprintType ? `${row.fingerprintType} 摘要已核` : '条数核验'),
              row.diffCategory && DIFF_CAT_LABEL[row.diffCategory]
                ? h('span', { class: 'text-[#C81E2B] dark:text-rose-300' }, `· ${DIFF_CAT_LABEL[row.diffCategory]}`)
                : null
            ])
      ]);
    }
  },
  {
    title: '批次 / 上游关联',
    key: 'batchAndUpstream',
    width: 184,
    render: row => {
      const batch = (row.reconcileCondition || '').trim();
      const upBillNo = (row.upstreamBillNo || '').trim();
      const isInt = row.bizDomain === 'INTEGRATION';
      return h('div', { class: 'flex min-w-0 flex-col gap-3px py-1px tabular-nums' }, [
        h(
          'span',
          {
            class: batch
              ? 'truncate font-mono text-12px text-[#0F172A] dark:text-slate-200'
              : 'truncate text-12px text-[#526074] dark:text-[#98A2B3]',
            title: batch || '全量核验'
          },
          batch || '全量核验'
        ),
        upBillNo
          ? h(
              'button',
              {
                type: 'button',
                title: `上游贴源对账单：${upBillNo}（点击查看端到端链路）`,
                class:
                  'w-fit max-w-full truncate border-0 bg-transparent p-0 font-mono text-11px text-[#526074] cursor-pointer transition-colors hover:text-primary dark:text-[#98A2B3]',
                onClick: () => openBillDiagnostic(row)
              },
              `上游 ${formatCompactBillNo(upBillNo)} ↗`
            )
          : h(
              'span',
              { class: 'truncate text-11px text-[#94A3B8] dark:text-slate-500' },
              isInt ? '贴源起点账单' : '未关联上游账'
            )
      ]);
    }
  },
  {
    title: '状态与方式',
    key: 'billStatus',
    width: 112,
    render: row =>
      h('div', { class: 'flex flex-col gap-3px py-1px whitespace-nowrap' }, [
        renderBillStatusCell(row.billStatus),
        h('span', { class: 'text-11.5px text-[#526074] dark:text-[#98A2B3]' }, methodLabel(row.reconcileMethod))
      ])
  },
  {
    title: '核验时间',
    key: 'reconcileTime',
    width: 116,
    render: row =>
      h('div', { class: 'flex flex-col gap-3px py-1px font-mono text-11.5px tabular-nums whitespace-nowrap' }, [
        h(
          'span',
          { class: 'text-[#0F172A] dark:text-slate-200', title: formatTime(row.reconcileTime) },
          formatShortTime(row.reconcileTime)
        ),
        h(
          'span',
          { class: 'text-[#526074] dark:text-[#98A2B3]' },
          row.reconcileLatencyMs !== undefined && row.reconcileLatencyMs !== null
            ? `${Number(row.reconcileLatencyMs).toFixed(2)} ms`
            : '—'
        )
      ])
  },
  {
    title: '操作',
    key: 'actions',
    width: 116,
    align: 'right',
    fixed: 'right',
    render: row => {
      const canResend =
        canReconcileWriteOff.value && (row.billStatus === 'FAILED' || row.billStatus === 'UNRECONCILED');
      const canWriteOff = canReconcileWriteOff.value && (row.billStatus === 'MATCHED' || row.billStatus === 'FAILED');
      return h('div', { class: 'inline-flex items-center justify-end gap-2px whitespace-nowrap' }, [
        h(
          NButton,
          { size: 'small', quaternary: true, type: 'primary', onClick: () => openBillDiagnostic(row) },
          () => '诊断'
        ),
        canResend
          ? h(NButton, { size: 'small', quaternary: true, type: 'warning', onClick: () => openResendModal(row) }, () =>
              row.bizDomain === 'PROCESSING' ? '重跑' : '补采'
            )
          : null,
        canWriteOff
          ? h(NButton, { size: 'small', quaternary: true, onClick: () => openWriteOffModal(row) }, () => '销账')
          : null
      ]);
    }
  }
];

// 策略规则列表列定义
const ruleColumns: DataTableColumns<Api.GovernanceReconcile.ReconcileRule> = [
  {
    title: '策略名称 / 环节',
    key: 'ruleName',
    minWidth: 220,
    render: row => {
      const isProc = row.bizDomain === 'PROCESSING';
      return h('div', { class: 'flex flex-col gap-4px py-2px' }, [
        h('div', { class: 'flex items-center gap-6px' }, [
          h(
            'span',
            {
              class: `shrink-0 rd-4px px-5px py-1px text-10.5px font-600 leading-none ${
                isProc
                  ? 'bg-[#6D28D9]/10 text-[#6D28D9] dark:bg-violet-500/20 dark:text-violet-300'
                  : 'bg-[#0284C7]/10 text-[#0284C7] dark:bg-sky-500/20 dark:text-sky-300'
              }`
            },
            isProc ? '加工守恒' : '贴源接入'
          ),
          h('span', { class: 'truncate text-13px font-600 text-[#0F172A] dark:text-slate-100' }, row.ruleName)
        ]),
        h(
          'span',
          { class: 'truncate text-11.5px text-[#526074] dark:text-[#98A2B3]' },
          `${row.ownerName || '未关联任务'}${row.ownerCode ? ` · ${row.ownerCode}` : ''}`
        )
      ]);
    }
  },
  {
    title: '核验要素与方式',
    key: 'elements',
    minWidth: 210,
    render: row => {
      const isProc = row.bizDomain === 'PROCESSING';
      const checks: string[] = [];
      if (row.checkCount !== '0') checks.push(isProc ? '写后实数守恒' : '条数核验');
      if (!isProc && row.checkSize !== '0') checks.push('体积核验');
      if (!isProc && row.checkFingerprint !== '0') checks.push(`${row.fingerprintAlgo || 'MD5'} 抽样摘要`);
      return h('div', { class: 'flex flex-col gap-3px py-2px text-12px' }, [
        h('span', { class: 'text-[#0F172A] dark:text-slate-100' }, checks.join(' · ') || '条数核验'),
        h(
          'span',
          { class: 'font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]' },
          row.inventoryCron
            ? `${methodLabel(row.reconcileMethod)} · Cron ${row.inventoryCron}`
            : methodLabel(row.reconcileMethod)
        )
      ]);
    }
  },
  {
    title: '容差与闭环策略',
    key: 'tolerance',
    minWidth: 200,
    render: row => {
      const pct =
        Number(row.toleranceRatio || 0) > 1
          ? Number(row.toleranceRatio)
          : Number((Number(row.toleranceRatio || 0) * 100).toFixed(3));
      return h('div', { class: 'flex flex-col gap-3px py-2px text-12px tabular-nums' }, [
        h(
          'span',
          { class: 'font-mono text-[#0F172A] dark:text-slate-100' },
          `容差 ${row.toleranceCount ?? 0} 条${pct > 0 ? ` / ${pct}%` : ''}`
        ),
        h('span', { class: 'text-11.5px text-[#526074] dark:text-[#98A2B3]' }, [
          row.autoWriteOff !== '0' ? '自动销账' : '人工销账',
          row.bizDomain === 'INTEGRATION' && row.autoResendEnabled === '1'
            ? ` · 自动补采(≤${row.maxResendTimes ?? 3}次)`
            : ''
        ])
      ]);
    }
  },
  {
    title: '状态',
    key: 'enabled',
    width: 84,
    render: row =>
      h(
        'span',
        {
          class: `inline-flex items-center gap-5px text-12.5px whitespace-nowrap ${
            row.enabled === '1' ? 'text-[#0F8A43] font-500 dark:text-emerald-400' : 'text-[#526074] dark:text-[#98A2B3]'
          }`
        },
        [
          h('span', {
            class: `h-6px w-6px shrink-0 rd-full ${row.enabled === '1' ? 'bg-[#0F8A43] dark:bg-emerald-400' : 'bg-[#CBD5E1] dark:bg-white/25'}`,
            'aria-hidden': 'true'
          }),
          row.enabled === '1' ? '启用' : '停用'
        ]
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 116,
    align: 'right',
    fixed: 'right',
    render: row =>
      canReconcileConfig.value
        ? h('div', { class: 'inline-flex items-center justify-end gap-4px whitespace-nowrap' }, [
            h(
              NButton,
              { size: 'small', quaternary: true, type: 'primary', onClick: () => openEditRule(row) },
              () => '编辑'
            ),
            h(
              NPopconfirm,
              { onPositiveClick: () => handleDeleteRule(row.ruleId) },
              {
                trigger: () => h(NButton, { size: 'small', quaternary: true, type: 'error' }, () => '删除'),
                default: () => `确认删除策略「${row.ruleName}」？`
              }
            )
          ])
        : h('span', { class: 'text-12px text-[#526074] dark:text-[#98A2B3]' }, '只读')
  }
];

const problemColumns: DataTableColumns<Api.GovernanceReconcile.ProblemRecordRow> = [
  {
    title: '拦截时间',
    key: 'createTime',
    width: 156,
    render: row => h('span', { class: 'font-mono text-11.5px tabular-nums' }, row.createTime || '—')
  },
  {
    title: '校验失败原因',
    key: 'validationErrors',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row =>
      h('span', { class: 'text-12px text-[#C81E2B] dark:text-rose-300' }, row.validationErrors || '未记录原因')
  },
  {
    title: '原始行数据快照',
    key: 'originalData',
    minWidth: 260,
    ellipsis: { tooltip: true },
    render: row =>
      h('span', { class: 'font-mono text-11.5px text-[#334155] dark:text-slate-300' }, row.originalData || '—')
  }
];

watch(
  () => route.fullPath,
  () => {
    if (route.path === '/governance/reconcile') {
      applyRouteQuery();
      loadAll();
    }
  }
);

onMounted(async () => {
  applyRouteQuery();
  await Promise.all([loadOwners(), loadAll()]);
});

onBeforeUnmount(() => {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
});
</script>

<template>
  <div class="gov-reconcile-page w-full flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
    <!-- 1. 顶部一体化全景壳体：命令顶栏 + 4 格发丝线态势带 -->
    <section class="rec-shell shrink-0 overflow-hidden">
      <header
        class="flex flex-wrap items-center justify-between gap-12px border-b border-[#0F172A]/[0.07] px-18px py-12px dark:border-white/8"
      >
        <div class="flex flex-wrap items-center gap-10px">
          <h1 class="m-0 text-16px text-[#0F172A] font-600 leading-22px tracking-[-0.01em] dark:text-slate-100">
            数据对账
          </h1>
          <span class="rec-count-pill tabular-nums">共 {{ summary.totalBills }} 笔</span>
          <span
            v-if="viewMode === 'ALL' || viewMode === 'RULES'"
            class="text-12px text-[#526074] tabular-nums dark:text-[#98A2B3]"
          >
            贴源接入 {{ summary.integrationBills ?? 0 }} · 加工守恒 {{ summary.processingBills ?? 0 }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NButton v-if="canReconcileConfig || canReconcileRun" size="small" secondary @click="openStdDrawer()">
            <template #icon>
              <icon-carbon-code />
            </template>
            报文联调
          </NButton>

          <NDropdown v-if="canReconcileExport" trigger="click" :options="exportDropdownOptions" @select="handleExport">
            <NButton size="small" secondary :loading="exporting">
              <template #icon>
                <icon-carbon-download />
              </template>
              导出
            </NButton>
          </NDropdown>

          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="rec-icon-btn focus-visible:outline-2 focus-visible:outline-primary"
                aria-label="刷新对账台账"
                :disabled="loading"
                @click="loadAll"
              >
                <icon-carbon-renew class="text-15px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新台账与统计
          </NTooltip>

          <NButton
            v-if="viewMode === 'RULES' && canReconcileConfig"
            size="small"
            type="primary"
            @click="openCreateRule"
          >
            <template #icon>
              <icon-carbon-add />
            </template>
            新建策略规则
          </NButton>
          <NButton
            v-else-if="viewMode !== 'RULES' && canReconcileRun"
            size="small"
            type="primary"
            @click="openExecuteModal"
          >
            <template #icon>
              <icon-carbon-compare />
            </template>
            发起核账
          </NButton>
        </div>
      </header>

      <!-- 4 格发丝线态势带 -->
      <div
        class="grid grid-cols-2 divide-y divide-[#0F172A]/[0.07] lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-white/8"
      >
        <button
          type="button"
          class="rec-kpi-cell focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          @click="handleResetFilters"
        >
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-document class="text-13px opacity-75" />
            <span>对账单总数</span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span class="text-22px text-[#0F172A] font-600 leading-none tracking-[-0.02em] dark:text-slate-100">
              {{ summary.totalBills }}
            </span>
            <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
              已销账 {{ summary.writtenOffCount }} · 待销账 {{ summary.matchedCount }}
            </span>
          </div>
        </button>

        <div class="rec-kpi-cell cursor-default">
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-checkmark-filled class="text-13px text-[#0F8A43] dark:text-emerald-400" />
            <span>综合平账率</span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span
              class="text-22px font-600 leading-none tracking-[-0.02em]"
              :class="
                Number(summary.passRate) >= 99
                  ? 'text-[#0F8A43] dark:text-emerald-400'
                  : 'text-[#B45309] dark:text-amber-300'
              "
            >
              {{ Number(summary.passRate ?? 100).toFixed(1) }}%
            </span>
            <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
              实入库 {{ formatCompact(summary.totalAccepterRows) }} 行
            </span>
          </div>
        </div>

        <button
          type="button"
          class="rec-kpi-cell focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          :class="{
            'is-active': query.billStatus === 'FAILED',
            'is-danger': summary.failedCount > 0
          }"
          @click="handleQuickFilterFailed"
        >
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-warning-alt
              class="text-13px"
              :class="summary.failedCount > 0 ? 'text-[#C81E2B] dark:text-rose-400' : 'opacity-70'"
            />
            <span>异常待处置</span>
            <span
              v-if="query.billStatus === 'FAILED'"
              class="rd-full bg-[#C81E2B]/12 px-6px py-0.5px text-10.5px text-[#C81E2B] font-600 dark:bg-rose-500/20 dark:text-rose-300"
            >
              筛选中
            </span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span
              class="text-22px font-600 leading-none tracking-[-0.02em]"
              :class="
                summary.failedCount > 0 ? 'text-[#C81E2B] dark:text-rose-400' : 'text-[#0F172A] dark:text-slate-100'
              "
            >
              {{ summary.failedCount }}
            </span>
            <span
              class="text-12px"
              :class="
                summary.failedCount > 0
                  ? 'text-[#C81E2B] font-500 dark:text-rose-300'
                  : 'text-[#0F8A43] dark:text-emerald-400'
              "
            >
              {{ summary.failedCount > 0 ? '点击直筛补采或核销' : '全链路平账' }}
            </span>
          </div>
        </button>

        <div class="rec-kpi-cell cursor-default">
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-meter class="text-13px opacity-75" />
            <span>平均核验耗时 / 隔离</span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span
              class="font-mono text-22px text-[#0F172A] font-600 leading-none tracking-[-0.02em] dark:text-slate-100"
            >
              {{ Number(summary.avgLatencyMs ?? 0).toFixed(2) }}
              <span class="ml-2px text-12px font-400 opacity-70">ms</span>
            </span>
            <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
              去重与隔离 {{ formatCompact(totalInterceptedRows) }} 行
            </span>
          </div>
        </div>
      </div>
    </section>

    <div
      v-if="fetchError"
      role="alert"
      class="flex shrink-0 items-center justify-between gap-10px rd-10px border border-[#C81E2B]/28 bg-[#C81E2B]/[0.06] px-14px py-9px text-12.5px text-[#C81E2B] dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
    >
      <span>{{ fetchError }}</span>
      <NButton size="tiny" type="error" secondary @click="loadAll">重试</NButton>
    </div>

    <!-- 2. 主台账工作区（自然随数据行撑开，绝不截断分页或产生双滚动条） -->
    <section class="rec-panel flex flex-col overflow-hidden">
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-10px border-b border-[#0F172A]/[0.07] px-16px py-11px dark:border-white/8"
      >
        <!-- macOS 风格四段切换器 -->
        <div class="rec-segmented" role="tablist" aria-label="对账视图切换">
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'ALL'"
            class="rec-seg-btn"
            :class="{ 'is-selected': viewMode === 'ALL' }"
            @click="handleSwitchView('ALL')"
          >
            全部账单
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'INTEGRATION'"
            class="rec-seg-btn"
            :class="{ 'is-selected': viewMode === 'INTEGRATION' }"
            @click="handleSwitchView('INTEGRATION')"
          >
            贴源接入
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'PROCESSING'"
            class="rec-seg-btn"
            :class="{ 'is-selected': viewMode === 'PROCESSING' }"
            @click="handleSwitchView('PROCESSING')"
          >
            加工守恒
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'RULES'"
            class="rec-seg-btn"
            :class="{ 'is-selected': viewMode === 'RULES' }"
            @click="handleSwitchView('RULES')"
          >
            策略规则
          </button>
        </div>

        <!-- 右侧筛选栏 -->
        <div v-if="viewMode === 'RULES'" class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="query.ruleDomain"
            size="small"
            class="!w-132px"
            :options="[
              { label: '全部环节', value: 'ALL' },
              { label: '贴源接入', value: 'INTEGRATION' },
              { label: '加工守恒', value: 'PROCESSING' }
            ]"
            @update:value="loadAll"
          />
          <NSelect
            v-model:value="query.ownerId"
            size="small"
            clearable
            filterable
            placeholder="按归属任务筛选"
            class="!w-220px"
            :options="ownerSelectOptions"
            @update:value="loadAll"
          />
        </div>

        <div v-else class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="query.ownerId"
            size="small"
            clearable
            filterable
            placeholder="按归属任务筛选"
            class="!w-210px"
            :options="ownerSelectOptions"
            @update:value="
              () => {
                query.pageNum = 1;
                loadAll();
              }
            "
          />
          <NSelect
            v-model:value="query.billStatus"
            size="small"
            clearable
            placeholder="全部状态"
            class="!w-124px"
            :options="statusOptions"
            @update:value="
              () => {
                query.pageNum = 1;
                loadAll();
              }
            "
          />
          <NInput
            v-model:value="query.keyword"
            size="small"
            clearable
            placeholder="搜单号、任务、表名或上游单号"
            class="!w-230px sm:!w-250px"
            @input="handleKeywordInput"
            @keyup.enter="
              () => {
                query.pageNum = 1;
                loadAll();
              }
            "
            @clear="
              () => {
                query.pageNum = 1;
                loadAll();
              }
            "
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-[#526074] dark:text-[#98A2B3]" />
            </template>
          </NInput>
        </div>
      </div>

      <!-- 活跃上下文穿透筛选提示芯片 -->
      <div
        v-if="query.ownerId || query.upstreamBillNo || query.billStatus"
        class="flex shrink-0 flex-wrap items-center gap-6px border-b border-[#0F172A]/[0.07] bg-[#FAFBFD] px-16px py-7px text-12px dark:border-white/8 dark:bg-white/[0.02]"
      >
        <span v-if="query.ownerId" class="rec-chip">
          归属任务：{{ activeOwnerLabel }}
          <button
            type="button"
            class="ml-4px cursor-pointer border-0 bg-transparent p-0 text-inherit"
            @click="
              query.ownerId = null;
              query.pageNum = 1;
              loadAll();
            "
          >
            ×
          </button>
        </span>
        <span v-if="query.billStatus" class="rec-chip">
          状态：{{ STATUS_META[query.billStatus]?.label || query.billStatus }}
          <button
            type="button"
            class="ml-4px cursor-pointer border-0 bg-transparent p-0 text-inherit"
            @click="
              query.billStatus = null;
              query.pageNum = 1;
              loadAll();
            "
          >
            ×
          </button>
        </span>
        <span v-if="query.upstreamBillNo" class="rec-chip font-mono">
          上游关联单：{{ query.upstreamBillNo }}
          <button
            type="button"
            class="ml-4px cursor-pointer border-0 bg-transparent p-0 text-inherit"
            @click="
              query.upstreamBillNo = '';
              query.pageNum = 1;
              loadAll();
            "
          >
            ×
          </button>
        </span>
        <NButton size="tiny" text type="primary" @click="handleResetFilters">清空筛选</NButton>
      </div>

      <!-- 加工守恒说明条（仅加工守恒视图显示） -->
      <div
        v-if="viewMode === 'PROCESSING'"
        class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-b border-[#0F172A]/[0.07] bg-[#F8FAFC] px-16px py-8px text-12px text-[#526074] dark:border-white/8 dark:bg-white/[0.02] dark:text-[#98A2B3]"
      >
        <span>
          守恒公式：
          <strong class="text-[#0F172A] dark:text-slate-200">源读入行数</strong>
          = 写后实入库行数 + 主键去重吸收 + 问题表隔离 + 业务规则滤除
        </span>
        <span class="tabular-nums">
          累计去重 {{ formatCompact(summary.totalDedupRows) }} · 问题隔离
          {{ formatCompact(summary.totalProblemRows) }} · 规则滤除 {{ formatCompact(summary.totalFilteredRows) }}
        </span>
      </div>

      <!-- 主表格体 -->
      <div class="w-full">
        <div v-if="!initialized && loading" class="flex flex-col gap-10px p-16px">
          <NSkeleton v-for="n in 7" :key="n" height="48px" :sharp="false" />
        </div>

        <template v-else-if="viewMode === 'RULES'">
          <div v-if="!rules.length" class="flex flex-col items-center justify-center py-64px">
            <NEmpty description="尚未配置对账策略规则">
              <template #extra>
                <NButton size="small" type="primary" @click="openCreateRule">新建策略规则</NButton>
              </template>
            </NEmpty>
          </div>
          <NDataTable
            v-else
            size="small"
            :bordered="false"
            :single-line="true"
            :theme-overrides="tableThemeOverrides"
            :columns="ruleColumns"
            :data="rules"
            :row-key="r => r.ruleId"
            :scroll-x="880"
          />
        </template>

        <template v-else>
          <div v-if="!bills.length" class="flex flex-col items-center justify-center py-64px">
            <NEmpty description="暂无匹配的对账单记录">
              <template #extra>
                <NSpace>
                  <NButton
                    v-if="query.keyword || query.billStatus || query.ownerId"
                    size="small"
                    secondary
                    @click="handleResetFilters"
                  >
                    清空筛选
                  </NButton>
                  <NButton size="small" type="primary" @click="openExecuteModal">发起一次核账</NButton>
                </NSpace>
              </template>
            </NEmpty>
          </div>
          <NDataTable
            v-else
            size="small"
            :bordered="false"
            :single-line="true"
            :theme-overrides="tableThemeOverrides"
            :columns="billColumns"
            :data="bills"
            :row-key="r => r.billId"
            :scroll-x="1200"
          />
        </template>
      </div>

      <!-- 底部清晰分页栏 -->
      <div
        v-if="viewMode !== 'RULES'"
        class="flex flex-wrap items-center justify-between gap-8px border-t border-[#0F172A]/[0.07] bg-[#FAFBFD] px-16px py-10px dark:border-white/8 dark:bg-white/[0.02]"
      >
        <span class="text-12px text-[#526074] tabular-nums dark:text-[#98A2B3]">共 {{ billTotal }} 笔对账单</span>
        <NPagination
          size="small"
          :page="query.pageNum"
          :page-size="query.pageSize"
          :item-count="billTotal"
          show-size-picker
          :page-sizes="[12, 20, 50]"
          @update:page="
            p => {
              query.pageNum = p;
              loadAll();
            }
          "
          @update:page-size="
            ps => {
              query.pageSize = ps;
              query.pageNum = 1;
              loadAll();
            }
          "
        />
      </div>
    </section>

    <!-- 3. 统一 780px 诊断抽屉（核验详情 + 链路串联 + 审计流水 + 物理问题表下钻） -->
    <NDrawer v-model:show="detailDrawerShow" width="min(780px, 94vw)">
      <NDrawerContent v-if="currentBill" closable :native-scrollbar="false">
        <template #header>
          <div class="flex flex-wrap items-center gap-8px">
            <span class="text-15px font-600">对账诊断详情</span>
            <NTag size="small" :bordered="false" :type="currentBill.bizDomain === 'PROCESSING' ? 'info' : 'primary'">
              {{ currentBill.bizDomain === 'PROCESSING' ? '加工守恒' : '贴源接入' }}
            </NTag>
            <span
              class="rd-5px px-7px py-1px text-11.5px font-500"
              :class="
                STATUS_META[currentBill.billStatus]?.cls ||
                'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]'
              "
            >
              {{ STATUS_META[currentBill.billStatus]?.label || currentBill.billStatus }}
            </span>
          </div>
        </template>

        <div class="flex flex-col gap-14px">
          <!-- 顶部快捷处置条 -->
          <div
            class="flex flex-wrap items-center justify-between gap-10px rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] px-14px py-10px dark:border-white/10 dark:bg-white/[0.04]"
          >
            <div class="min-w-0 flex flex-col gap-2px">
              <span class="font-mono text-12.5px text-[#0F172A] font-600 dark:text-slate-100">
                {{ currentBill.providerBillNo }}
              </span>
              <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
                归属任务：{{ currentBill.ownerName || '未绑定' }} · {{ currentBill.sourceLocation || '—' }} →
                {{ currentBill.targetLocation || '—' }}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-6px">
              <NButton v-if="currentBill.routePath" size="tiny" secondary @click="navigateToOwner(currentBill)">
                进入工作台 →
              </NButton>
              <NButton
                v-if="canReconcileConfig || canReconcileRun"
                size="tiny"
                secondary
                @click="openStdDrawer(currentBill.providerBillNo)"
              >
                标准报文
              </NButton>
              <NButton
                v-if="
                  canReconcileWriteOff &&
                  (currentBill.billStatus === 'FAILED' || currentBill.billStatus === 'UNRECONCILED')
                "
                size="tiny"
                type="warning"
                @click="openResendModal(currentBill)"
              >
                {{ currentBill.bizDomain === 'PROCESSING' ? '重跑补数' : '触发补采' }}
              </NButton>
              <NButton
                v-if="
                  canReconcileWriteOff && (currentBill.billStatus === 'MATCHED' || currentBill.billStatus === 'FAILED')
                "
                size="tiny"
                type="primary"
                @click="openWriteOffModal(currentBill)"
              >
                人工核销
              </NButton>
            </div>
          </div>

          <NTabs v-model:value="detailTab" type="line" size="small">
            <!-- Tab A: 详情、链路串联与审计日志 -->
            <NTabPane name="overview" tab="核验明细与链路总账">
              <div class="mt-8px flex flex-col gap-14px">
                <!-- 核心数字守恒卡 -->
                <div
                  class="grid grid-cols-3 gap-10px rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-12px sm:grid-cols-6 tabular-nums dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div>
                    <div class="text-11px text-[#526074] dark:text-[#98A2B3]">源端条数</div>
                    <div class="mt-2px font-mono text-15px font-600">
                      {{ formatCompact(currentBill.providerCount) }}
                    </div>
                  </div>
                  <div>
                    <div class="text-11px text-[#526074] dark:text-[#98A2B3]">实入库条数</div>
                    <div class="mt-2px font-mono text-15px font-600">
                      {{ formatCompact(currentBill.accepterCount) }}
                    </div>
                  </div>
                  <div>
                    <div class="text-11px text-[#526074] dark:text-[#98A2B3]">去重吸收</div>
                    <div class="mt-2px font-mono text-15px font-600">{{ formatCompact(currentBill.dedupCount) }}</div>
                  </div>
                  <div>
                    <div class="text-11px text-[#526074] dark:text-[#98A2B3]">问题隔离</div>
                    <div class="mt-2px font-mono text-15px font-600">{{ formatCompact(currentBill.problemCount) }}</div>
                  </div>
                  <div>
                    <div class="text-11px text-[#526074] dark:text-[#98A2B3]">规则滤除</div>
                    <div class="mt-2px font-mono text-15px font-600">
                      {{ formatCompact(currentBill.filteredCount) }}
                    </div>
                  </div>
                  <div>
                    <div class="text-11px text-[#526074] dark:text-[#98A2B3]">核验差额</div>
                    <div
                      class="mt-2px font-mono text-15px font-600"
                      :class="Number(currentBill.diffCount) === 0 ? 'text-[#0F8A43]' : 'text-[#C81E2B]'"
                    >
                      {{ currentBill.diffCount }}
                    </div>
                  </div>
                </div>

                <!-- 结论说明 -->
                <div
                  class="rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-12px text-12.5px leading-relaxed dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div class="mb-6px text-12px text-[#526074] font-600 dark:text-[#98A2B3]">核验结论</div>
                  <div class="text-[#0F172A] dark:text-slate-100">{{ currentBill.resultDesc || '—' }}</div>
                  <div
                    class="mt-10px grid grid-cols-2 gap-x-16px gap-y-6px border-t border-[#0F172A]/[0.06] pt-10px text-12px dark:border-white/8"
                  >
                    <div>
                      <span class="text-[#526074]">接收单号：</span>
                      <span class="font-mono">{{ currentBill.accepterBillNo || '—' }}</span>
                    </div>
                    <div>
                      <span class="text-[#526074]">对账方式：</span>
                      {{ methodLabel(currentBill.reconcileMethod) }}
                    </div>
                    <div>
                      <span class="text-[#526074]">核验耗时：</span>
                      <span class="font-mono">{{ Number(currentBill.reconcileLatencyMs || 0).toFixed(3) }} ms</span>
                    </div>
                    <div>
                      <span class="text-[#526074]">对账时间：</span>
                      <span class="font-mono">{{ formatTime(currentBill.reconcileTime) }}</span>
                    </div>
                    <div v-if="currentBill.providerFingerprint" class="col-span-2 break-all">
                      <span class="text-[#526074]">{{ currentBill.fingerprintType || 'MD5' }} 摘要：</span>
                      <span class="font-mono text-11.5px">
                        源 {{ currentBill.providerFingerprint }} / 目 {{ currentBill.accepterFingerprint || '—' }}
                      </span>
                    </div>
                    <div v-if="currentBill.writeOffBy">
                      <span class="text-[#526074]">销账经办：</span>
                      {{ currentBill.writeOffBy }} · {{ formatTime(currentBill.writeOffTime) }}
                    </div>
                    <div v-if="currentBill.reconcileCondition">
                      <span class="text-[#526074]">对账批次/条件：</span>
                      <span class="font-mono">{{ currentBill.reconcileCondition }}</span>
                    </div>
                  </div>
                </div>

                <!-- 端到端链路总账关联（上游接入账 <-> 下游加工账 <-> 重发链） -->
                <div
                  v-if="hasChainRelations && currentChain"
                  class="flex flex-col gap-10px rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-12px dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div class="text-12px text-[#526074] font-600 dark:text-[#98A2B3]">端到端链路总账串联</div>

                  <div
                    v-if="currentChain.upstreamBill"
                    class="flex items-center justify-between gap-8px rd-8px border border-[#0284C7]/22 bg-[#0284C7]/[0.05] px-10px py-8px text-12px"
                  >
                    <div class="min-w-0">
                      <div class="font-600 text-[#0284C7] dark:text-sky-300">上游贴源接入对账单</div>
                      <div class="mt-2px truncate font-mono text-11.5px">
                        {{ currentChain.upstreamBill.providerBillNo }} · {{ currentChain.upstreamBill.ownerName }}（入库
                        {{ formatCompact(currentChain.upstreamBill.accepterCount) }} 行）
                      </div>
                    </div>
                    <NButton
                      size="tiny"
                      secondary
                      type="primary"
                      @click="openBillDiagnostic(currentChain.upstreamBill)"
                    >
                      查看上游账
                    </NButton>
                  </div>

                  <div v-if="currentChain.downstreamBills.length" class="flex flex-col gap-6px">
                    <div class="text-11.5px text-[#6D28D9] font-600 dark:text-violet-300">
                      关联下游加工守恒对账单（{{ currentChain.downstreamBills.length }} 笔）
                    </div>
                    <div
                      v-for="db in currentChain.downstreamBills"
                      :key="db.billId"
                      class="flex items-center justify-between gap-8px rd-8px border border-[#0F172A]/[0.07] bg-white px-10px py-7px text-12px dark:border-white/8 dark:bg-white/[0.03]"
                    >
                      <span class="truncate font-mono text-11.5px">
                        {{ db.providerBillNo }} · {{ db.ownerName }}（实入库 {{ formatCompact(db.accepterCount) }} / Δ{{
                          db.diffCount
                        }}）
                      </span>
                      <NButton size="tiny" quaternary type="primary" @click="openBillDiagnostic(db)">下钻</NButton>
                    </div>
                  </div>

                  <div
                    v-if="currentChain.resendHistory.length || currentChain.supersededBy.length"
                    class="flex flex-col gap-6px"
                  >
                    <div class="text-11.5px text-[#B45309] font-600 dark:text-amber-300">失败补采 / 重跑关联链</div>
                    <div
                      v-for="rb in [...currentChain.resendHistory, ...currentChain.supersededBy]"
                      :key="rb.billId"
                      class="flex items-center justify-between gap-8px rd-8px border border-[#0F172A]/[0.07] bg-white px-10px py-7px text-12px dark:border-white/8 dark:bg-white/[0.03]"
                    >
                      <span class="truncate font-mono text-11.5px">
                        {{ rb.providerBillNo }} · {{ STATUS_META[rb.billStatus]?.label || rb.billStatus }} ·
                        {{ formatShortTime(rb.reconcileTime) }}
                      </span>
                      <NButton size="tiny" quaternary type="primary" @click="openBillDiagnostic(rb)">查看</NButton>
                    </div>
                  </div>
                </div>

                <!-- 审计日志与差异主键抽样 -->
                <div
                  class="rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-12px dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div class="mb-10px text-12px text-[#526074] font-600 dark:text-[#98A2B3]">
                    核验与处置流水（{{ currentLogs.length }}）
                  </div>
                  <NSkeleton v-if="detailLoading" text :repeat="3" />
                  <NEmpty v-else-if="!currentLogs.length" size="small" description="暂无审计日志记录" />
                  <NTimeline v-else>
                    <NTimelineItem
                      v-for="lg in currentLogs"
                      :key="lg.logId"
                      :type="lg.logType === 'EXCEPTION' ? 'error' : lg.logType === 'RESEND' ? 'warning' : 'success'"
                      :title="lg.diffKeySummary || lg.logType"
                      :time="`${formatTime(lg.occurTime)} · ${lg.operatorName || '系统'}`"
                    >
                      <div class="text-12px text-[#526074] dark:text-[#98A2B3]">{{ lg.detailMsg }}</div>
                      <div
                        v-if="lg.sampleDiffPksJson && lg.sampleDiffPksJson.length"
                        class="mt-6px flex flex-wrap gap-4px"
                      >
                        <NTag v-for="pk in lg.sampleDiffPksJson" :key="pk" size="tiny" type="error" :bordered="false">
                          {{ pk }}
                        </NTag>
                      </div>
                    </NTimelineItem>
                  </NTimeline>
                </div>
              </div>
            </NTabPane>

            <!-- Tab B: 问题数据隔离明细下钻（仅加工账单） -->
            <NTabPane v-if="currentBill.bizDomain === 'PROCESSING'" name="problems" tab="物理问题数据明细">
              <div class="mt-8px flex flex-col gap-12px">
                <div
                  class="flex flex-wrap items-center justify-between gap-8px rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] px-12px py-9px text-12px dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div class="text-[#526074] dark:text-[#98A2B3]">
                    隔离表：
                    <span class="font-mono text-[#0F172A] dark:text-slate-100">
                      {{ problemData.problemTable || '问题数据隔离表' }}
                    </span>
                    · 共 {{ problemData.total }} 条留底明细
                  </div>
                  <NSpace size="small">
                    <NButton size="tiny" secondary @click="loadProblemRecords">刷新明细</NButton>
                    <NButton size="tiny" type="primary" secondary @click="router.push('/standard/compliance')">
                      前往码值转码治理 →
                    </NButton>
                  </NSpace>
                </div>

                <div
                  v-if="problemData.warning"
                  class="rd-8px border border-[#B45309]/25 bg-[#B45309]/[0.06] px-12px py-8px text-12px text-[#B45309]"
                >
                  {{ problemData.warning }}
                </div>

                <NDataTable
                  size="small"
                  :loading="problemLoading"
                  :bordered="false"
                  :single-line="true"
                  :columns="problemColumns"
                  :data="problemData.rows"
                  :scroll-x="640"
                />

                <div v-if="problemData.total > problemPage.pageSize" class="flex justify-end">
                  <NPagination
                    size="small"
                    :page="problemPage.pageNum"
                    :page-size="problemPage.pageSize"
                    :item-count="problemData.total"
                    @update:page="
                      p => {
                        problemPage.pageNum = p;
                        loadProblemRecords();
                      }
                    "
                  />
                </div>
              </div>
            </NTabPane>
          </NTabs>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 4. 手工发起核账弹窗 -->
    <NModal v-model:show="execModalShow" preset="card" title="手工发起数据核账" class="!w-520px">
      <NForm label-placement="top" size="small">
        <NFormItem label="对账业务环节">
          <NSelect
            v-model:value="execForm.bizDomain"
            :options="[
              { label: '贴源接入对账（源库 ↔ 目标贴源表实探）', value: 'INTEGRATION' },
              { label: '加工守恒复核（加工批次实落库守恒核验）', value: 'PROCESSING' }
            ]"
          />
        </NFormItem>
        <NFormItem label="选择任务">
          <NSelect
            v-model:value="execForm.ownerId"
            filterable
            placeholder="请选择要核账的任务"
            :options="execOwnerOptions"
          />
        </NFormItem>
        <template v-if="execForm.bizDomain === 'INTEGRATION'">
          <div class="grid grid-cols-2 gap-12px">
            <NFormItem label="核账阶段">
              <NSelect
                v-model:value="execForm.stage"
                :options="[
                  { label: '贴源接入对账', value: 'INGEST' },
                  { label: '二次分发核账', value: 'STANDARD' }
                ]"
              />
            </NFormItem>
            <NFormItem label="核账方式">
              <NSelect
                v-model:value="execForm.method"
                :options="[
                  { label: '即时对账', value: 'IMMEDIATE' },
                  { label: '定时对账', value: 'SCHEDULED' },
                  { label: '盘点对账', value: 'INVENTORY' }
                ]"
              />
            </NFormItem>
          </div>
          <NFormItem label="筛选条件（可选 WHERE 片段）">
            <NInput v-model:value="execForm.condition" placeholder="如：biz_date = '2026-12-11'（留空核验全表）" />
          </NFormItem>
        </template>
        <div
          v-else
          class="mb-12px rd-8px bg-[#F8FAFC] px-12px py-10px text-12px text-[#526074] leading-relaxed dark:bg-white/[0.04] dark:text-[#98A2B3]"
        >
          将自动获取所选加工任务的最新执行批次；对全量覆写模式会实时直连目标表核验物理行数，并自动串联最新上游接入对账单生成复核账单。
        </div>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="execModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="executing" @click="submitExecute">立即执行核账</NButton>
        </div>
      </template>
    </NModal>

    <!-- 5. 统一对账策略规则弹窗 -->
    <NModal
      v-model:show="ruleModalShow"
      preset="card"
      :title="ruleForm.ruleId ? '编辑对账策略规则' : '新建对账策略规则'"
      class="!w-640px"
    >
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-2 gap-12px">
          <NFormItem label="业务环节">
            <NSelect
              v-model:value="ruleForm.bizDomain"
              :disabled="Boolean(ruleForm.ruleId)"
              :options="[
                { label: '贴源接入对账', value: 'INTEGRATION' },
                { label: '加工守恒对账', value: 'PROCESSING' }
              ]"
              @update:value="
                dom => {
                  ruleForm.ownerId = null;
                  ruleForm.reconcileStage = dom === 'PROCESSING' ? 'STANDARD' : 'INGEST';
                }
              "
            />
          </NFormItem>
          <NFormItem label="绑定任务">
            <NSelect
              v-model:value="ruleForm.ownerId"
              filterable
              placeholder="选择绑定的任务"
              :options="ruleOwnerOptions"
            />
          </NFormItem>
        </div>

        <div class="grid grid-cols-2 gap-12px">
          <NFormItem label="策略名称">
            <NInput v-model:value="ruleForm.ruleName" placeholder="留空自动按任务名生成" />
          </NFormItem>
          <NFormItem label="核验方式">
            <NSelect
              v-model:value="ruleForm.reconcileMethod"
              :options="[
                { label: '即时对账', value: 'IMMEDIATE' },
                { label: '定时对账', value: 'SCHEDULED' },
                { label: '盘点对账', value: 'INVENTORY' }
              ]"
            />
          </NFormItem>
        </div>

        <div class="grid grid-cols-2 gap-12px">
          <NFormItem label="允许差异条数（容差）">
            <NInputNumber v-model:value="ruleForm.toleranceCount" :min="0" class="w-full" />
          </NFormItem>
          <NFormItem label="允许差异比率（%，0 表示严格按条数）">
            <NInputNumber v-model:value="ruleForm.toleranceRatioPct" :min="0" :max="100" :step="0.1" class="w-full" />
          </NFormItem>
        </div>

        <!-- 贴源接入专属项 -->
        <template v-if="ruleForm.bizDomain === 'INTEGRATION'">
          <div class="grid grid-cols-3 gap-12px">
            <NFormItem label="核验记录条数">
              <NSwitch v-model:value="ruleForm.checkCount" checked-value="1" unchecked-value="0" />
            </NFormItem>
            <NFormItem label="核验数据体积">
              <NSwitch v-model:value="ruleForm.checkSize" checked-value="1" unchecked-value="0" />
            </NFormItem>
            <NFormItem label="核验抽样摘要指纹">
              <NSwitch v-model:value="ruleForm.checkFingerprint" checked-value="1" unchecked-value="0" />
            </NFormItem>
          </div>
          <div class="grid grid-cols-3 gap-12px">
            <NFormItem label="摘要算法">
              <NSelect
                v-model:value="ruleForm.fingerprintAlgo"
                :options="[
                  { label: 'MD5', value: 'MD5' },
                  { label: 'SHA1', value: 'SHA1' }
                ]"
              />
            </NFormItem>
            <NFormItem label="主键下钻列">
              <NInput v-model:value="ruleForm.pkColumn" placeholder="如：id" />
            </NFormItem>
            <NFormItem label="定时盘点 Cron（可选）">
              <NInput v-model:value="ruleForm.inventoryCron" placeholder="如：0 0 2 * * ?" />
            </NFormItem>
          </div>
          <div class="grid grid-cols-2 gap-12px">
            <NFormItem label="失败自动触发补采重发">
              <NSwitch v-model:value="ruleForm.autoResendEnabled" checked-value="1" unchecked-value="0" />
            </NFormItem>
            <NFormItem label="最大自动补采次数">
              <NInputNumber v-model:value="ruleForm.maxResendTimes" :min="1" :max="10" class="w-full" />
            </NFormItem>
          </div>
        </template>

        <!-- 加工守恒专属说明 -->
        <div
          v-else
          class="mb-12px rd-8px bg-[#F8FAFC] px-12px py-9px text-12px text-[#526074] dark:bg-white/[0.04] dark:text-[#98A2B3]"
        >
          加工清洗过程会改写字段格式与码值，因此自动以「源读入 = 写后实入库 + 去重 + 问题隔离 +
          规则滤除」与上述双容差规则作为核验依据。
        </div>

        <div class="grid grid-cols-2 gap-12px">
          <NFormItem label="平账后自动销账">
            <NSwitch v-model:value="ruleForm.autoWriteOff" checked-value="1" unchecked-value="0" />
          </NFormItem>
          <NFormItem label="策略状态">
            <NSwitch v-model:value="ruleForm.enabled" checked-value="1" unchecked-value="0" />
          </NFormItem>
        </div>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="ruleModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingRule" @click="submitSaveRule">保存策略</NButton>
        </div>
      </template>
    </NModal>

    <!-- 6. 人工核销弹窗 -->
    <NModal v-model:show="writeOffModalShow" preset="card" title="对账单核销确认" class="!w-460px">
      <div v-if="writeOffTarget" class="flex flex-col gap-10px text-12.5px">
        <div class="font-mono text-[#0F172A] dark:text-slate-100">{{ writeOffTarget.providerBillNo }}</div>
        <div class="text-[#526074] dark:text-[#98A2B3]">
          {{
            writeOffTarget.billStatus === 'FAILED'
              ? '当前账单存在差异，执行人工例外核销必须填写审批理由；核销后将同步更新任务与批次对账态。'
              : '确认核账无误并完成销账留痕。'
          }}
        </div>
        <NInput
          v-model:value="writeOffOpinion"
          type="textarea"
          :rows="3"
          :placeholder="writeOffTarget.billStatus === 'FAILED' ? '请填写核销审批说明（必填）' : '可选填销账备注'"
        />
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="writeOffModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="writeOffLoading" @click="submitWriteOff">确认核销</NButton>
        </div>
      </template>
    </NModal>

    <!-- 7. 补采 / 重跑确认弹窗 -->
    <NModal
      v-model:show="resendModalShow"
      preset="card"
      :title="resendTarget?.bizDomain === 'PROCESSING' ? '触发加工任务重跑补数' : '触发源端同步补采重发'"
      class="!w-460px"
    >
      <div v-if="resendTarget" class="flex flex-col gap-10px text-12.5px">
        <div class="font-mono text-[#0F172A] dark:text-slate-100">{{ resendTarget.providerBillNo }}</div>
        <div class="text-[#526074] dark:text-[#98A2B3]">
          触发后原失败账单将自动标记为「已重发替代」，新批次执行完毕生成的新对账单会自动关联本单号形成审计闭环。
        </div>
        <NInput v-model:value="resendReason" type="textarea" :rows="2" placeholder="填写补采或重跑原因" />
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="resendModalShow = false">取消</NButton>
          <NButton size="small" type="warning" :loading="resendLoading" @click="submitResend">确认触发</NButton>
        </div>
      </template>
    </NModal>

    <!-- 8. 对外标准对账报文调试与下载抽屉 -->
    <NDrawer v-model:show="stdDrawerShow" width="min(680px, 92vw)">
      <NDrawerContent title="对外标准对账报文服务（JSON / XML）" closable :native-scrollbar="false">
        <div class="flex flex-col gap-12px">
          <div class="grid grid-cols-2 gap-10px">
            <NSelect
              v-model:value="stdApiType"
              size="small"
              :options="[
                { label: '对账统计汇总报文', value: 'stats' },
                { label: '按单号查标准对账单', value: 'bill' },
                { label: '异常对账单清单报文', value: 'exceptions' },
                { label: '接收外部提供方报账单', value: 'report' },
                { label: '按单号发起标准销账通知', value: 'writeoff' }
              ]"
              @update:value="runStdPreview"
            />
            <NSelect
              v-model:value="stdFormat"
              size="small"
              :disabled="stdApiType === 'report'"
              :options="[
                { label: 'JSON 协议格式', value: 'json' },
                { label: 'XML 协议格式', value: 'xml' }
              ]"
              @update:value="runStdPreview"
            />
          </div>

          <div v-if="stdApiType === 'bill' || stdApiType === 'writeoff'" class="flex flex-col gap-8px">
            <NInput v-model:value="stdBillNo" size="small" placeholder="输入 40 位标准对账单号（DZT-/DZF-/DZJ-）" />
            <NInput v-if="stdApiType === 'writeoff'" v-model:value="stdOpinion" size="small" placeholder="销账说明" />
          </div>

          <NInput
            v-if="stdApiType === 'report'"
            v-model:value="stdReportBody"
            type="textarea"
            :rows="7"
            class="font-mono text-12px"
          />

          <div class="flex flex-wrap items-center justify-between gap-8px">
            <NButton size="small" type="primary" :loading="stdLoading" @click="runStdPreview">调用获取报文</NButton>
            <NSpace size="small">
              <NButton size="small" secondary :disabled="!stdPayloadText" @click="copyStdPayload">复制报文</NButton>
              <NButton size="small" secondary :disabled="!stdPayloadText" @click="downloadStdPayload">下载文件</NButton>
            </NSpace>
          </div>

          <pre
            class="m-0 max-h-460px overflow-auto rd-8px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-12px font-mono text-11.5px text-[#0F172A] leading-relaxed dark:border-white/10 dark:bg-black/30 dark:text-slate-200"
            >{{ stdPayloadText || '点击上方按钮获取实时标准对账报文' }}</pre
          >
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
.rec-shell,
.rec-panel {
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #ffffff;
}

.gov-reconcile-page.is-dark .rec-shell,
.gov-reconcile-page.is-dark .rec-panel {
  border-color: rgba(255, 255, 255, 0.09);
  background-color: #1c1c1e;
}

.rec-count-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background-color: #f1f5f9;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
}

.gov-reconcile-page.is-dark .rec-count-pill {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.rec-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: transparent;
  color: #475569;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.rec-icon-btn:hover {
  background-color: #f1f5f9;
  color: #0f172a;
}

.gov-reconcile-page.is-dark .rec-icon-btn {
  border-color: rgba(255, 255, 255, 0.12);
  color: #cbd5e1;
}

.gov-reconcile-page.is-dark .rec-icon-btn:hover {
  background-color: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.rec-kpi-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 13px 18px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease;
}

button.rec-kpi-cell:hover {
  background-color: #f8fafc;
}

.gov-reconcile-page.is-dark button.rec-kpi-cell:hover {
  background-color: rgba(255, 255, 255, 0.03);
}

.rec-kpi-cell.is-active {
  background-color: rgba(var(--primary-color), 0.04);
}

.rec-kpi-cell.is-active::after {
  content: '';
  position: absolute;
  right: 16px;
  bottom: 0;
  left: 16px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background-color: rgb(var(--primary-color));
}

.rec-kpi-cell.is-active.is-danger {
  background-color: rgba(200, 30, 43, 0.05);
}

.rec-kpi-cell.is-active.is-danger::after {
  background-color: #c81e2b;
}

.rec-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 30px;
  border-radius: 8px;
  background-color: #eef2f6;
}

.gov-reconcile-page.is-dark .rec-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.rec-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #475569;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.gov-reconcile-page.is-dark .rec-seg-btn {
  color: #b0bac9;
}

.rec-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.gov-reconcile-page.is-dark .rec-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
}

.rec-chip {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid rgba(var(--primary-color), 0.25);
  background-color: rgba(var(--primary-color), 0.07);
  color: rgb(var(--primary-color));
  font-weight: 500;
}

.rec-tbl-pill {
  display: inline-block;
  padding: 2.5px 8px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.07);
  background-color: #f4f6f9;
  color: #334155;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.35;
}

.rec-tbl-pill--target {
  background-color: #eef2f7;
  color: #0f172a;
  font-weight: 500;
}

.gov-reconcile-page.is-dark .rec-tbl-pill {
  border-color: rgba(255, 255, 255, 0.09);
  background-color: rgba(255, 255, 255, 0.05);
  color: #cbd5e1;
}

.gov-reconcile-page.is-dark .rec-tbl-pill--target {
  background-color: rgba(255, 255, 255, 0.09);
  color: #f1f5f9;
}
</style>
