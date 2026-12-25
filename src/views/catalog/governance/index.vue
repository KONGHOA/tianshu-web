<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { NButton, NPopconfirm, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchApproveCatalogApply,
  fetchApproveCatalogOrder,
  fetchGetCatalogApplies,
  fetchGetCatalogApplyDetail,
  fetchGetCatalogOrderDetail,
  fetchGetCatalogOrders,
  fetchRejectCatalogApply,
  fetchRejectCatalogOrder,
  fetchRevokeCatalogApply,
  fetchWithdrawCatalogOrder
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useAuthStore } from '@/store/modules/auth';
import CatalogResourceDetailDrawer from '../components/resource-detail-drawer.vue';
import CatalogServiceBindingPanel from '../components/service-binding-panel.vue';
import CatalogSyncLinkagePanel from '../components/sync-linkage-panel.vue';

defineOptions({ name: 'CatalogGovernanceCenter' });

const route = useRoute();
const { hasAuth } = useAuth();
const authStore = useAuthStore();

function resolveInitialModule(): 'orders' | 'applies' | 'sync' | 'services' {
  const q = String(route.query.tab || '');
  if (q === 'applies' || q === 'sync' || q === 'services') return q;
  return 'orders';
}

const activeModule = ref<'orders' | 'applies' | 'sync' | 'services'>(resolveInitialModule());

// ==================== 1. 编目变更审核状态 ====================
const loading = ref(false);
const rows = ref<Api.GovernanceCatalog.CatalogChangeOrder[]>([]);
const total = ref(0);

const query = reactive({
  orderStatus: 'PENDING_REVIEW' as string,
  actionType: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const inspectorVisible = ref(false);
const inspectorLoading = ref(false);
const activeOrder = ref<Api.GovernanceCatalog.CatalogChangeOrder | null>(null);
const reviewComment = ref('');
const actionSubmitting = ref(false);

// ==================== 2. 共享申请审批状态 ====================
const applyLoading = ref(false);
const applyRows = ref<Api.GovernanceCatalog.CatalogApply[]>([]);
const applyTotal = ref(0);

const applyQuery = reactive({
  applyStatus: 'PENDING' as string,
  accessChannel: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const applyInspectorVisible = ref(false);
const applyInspectorLoading = ref(false);
const activeApply = ref<Api.GovernanceCatalog.CatalogApply | null>(null);
const applyReviewComment = ref('');
const applyMaskInput = ref('');
const applySubmitting = ref(false);

// 共用目录详情抽屉（与审核抽屉互斥，避免堆叠）
const resourceDetailVisible = ref(false);
const previewResourceId = ref<CommonType.IdType | null>(null);

const statusTabs: Array<{ value: string; label: string }> = [
  { value: 'PENDING_REVIEW', label: '待评审' },
  { value: 'ALL', label: '全部审批单' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'WITHDRAWN', label: '已撤回' }
];

const applyStatusTabs: Array<{ value: string; label: string }> = [
  { value: 'PENDING', label: '待审批' },
  { value: 'ALL', label: '全部申请' },
  { value: 'APPROVED', label: '已授权' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'REVOKED', label: '已收回/撤回' }
];

const actionTypeOptions = [
  { label: '首次注册', value: 'REGISTER' },
  { label: '变更更新', value: 'UPDATE' },
  { label: '申请停用', value: 'DISABLE' },
  { label: '申请启用', value: 'ENABLE' },
  { label: '申请注销', value: 'REVOKE' }
];

const channelOptions = [
  { label: 'API 服务调用', value: 'API' },
  { label: '在线受控预览', value: 'PREVIEW' },
  { label: '库表受控查询', value: 'DB_QUERY' },
  { label: '脱敏批量导出', value: 'MASK_EXPORT' }
];

const canReview = computed(() => hasAuth(['governance:catalog:review', 'governance:catalog:verify']));
const canReviewApply = computed(() => hasAuth(['governance:catalog:apply:review', 'governance:catalog:review']));
const canWithdrawPerm = computed(() => hasAuth(['governance:catalog:submit', 'governance:catalog:edit']));

const currentUserId = computed(() => String(authStore.userInfo.user?.userId ?? ''));
const isSuperAdmin = computed(() => {
  const { roles, permissions } = authStore.userInfo;
  return roles.includes('superadmin') || roles.includes('admin') || permissions.includes('*:*:*');
});

function isPendingStatus(status?: string) {
  return status === 'PENDING_REVIEW' || status === 'PENDING_LOCAL_VERIFY' || status === 'PENDING_SUPERIOR';
}

const isSelfSubmittedOrder = computed(() => {
  if (!activeOrder.value?.submitterId || !currentUserId.value) return false;
  return String(activeOrder.value.submitterId) === currentUserId.value;
});

const blockedByMakerChecker = computed(
  () => Boolean(activeOrder.value && isPendingStatus(activeOrder.value.orderStatus) && isSelfSubmittedOrder.value && !isSuperAdmin.value)
);

const blockedByVerifyErrors = computed(() => {
  if (!activeOrder.value) return false;
  const isCheckAction = activeOrder.value.actionType === 'REGISTER' || activeOrder.value.actionType === 'UPDATE';
  return isCheckAction && (activeOrder.value.verifyReport?.errorCount || 0) > 0;
});

const isSelfApply = computed(() => {
  if (!activeApply.value?.applicantUserId || !currentUserId.value) return false;
  return String(activeApply.value.applicantUserId) === currentUserId.value;
});

const applyBlockedByMakerChecker = computed(
  () => Boolean(activeApply.value && activeApply.value.applyStatus === 'PENDING' && isSelfApply.value && !isSuperAdmin.value)
);

function actionMeta(action?: string) {
  switch (action) {
    case 'REGISTER':
      return { label: '首次注册', type: 'info' as const };
    case 'UPDATE':
      return { label: '变更更新', type: 'primary' as const };
    case 'DISABLE':
      return { label: '申请停用', type: 'warning' as const };
    case 'ENABLE':
      return { label: '重新启用', type: 'success' as const };
    case 'REVOKE':
      return { label: '永久注销', type: 'error' as const };
    default:
      return { label: action || '-', type: 'default' as const };
  }
}

function orderStatusMeta(status?: string) {
  switch (status) {
    case 'PENDING_REVIEW':
      return { label: '待评审', color: '#D97706' };
    case 'PENDING_LOCAL_VERIFY':
      return { label: '待本地核验', color: '#2563EB' };
    case 'PENDING_SUPERIOR':
      return { label: '待上级核验', color: '#2563EB' };
    case 'APPROVED':
      return { label: '已通过生效', color: '#059669' };
    case 'REJECTED':
      return { label: '已驳回', color: '#DC2626' };
    case 'WITHDRAWN':
      return { label: '已撤回', color: '#64748B' };
    default:
      return { label: status || '-', color: '#64748B' };
  }
}

function applyStatusMeta(status?: string) {
  switch (status) {
    case 'PENDING':
      return { label: '待审批', color: '#D97706' };
    case 'APPROVED':
      return { label: '已授权', color: '#059669' };
    case 'REJECTED':
      return { label: '已驳回', color: '#DC2626' };
    case 'REVOKED':
      return { label: '已收回/撤回', color: '#64748B' };
    default:
      return { label: status || '-', color: '#64748B' };
  }
}

function channelLabel(ch?: string) {
  if (ch === 'API') return 'API 服务调用';
  if (ch === 'PREVIEW') return '在线受控预览';
  if (ch === 'DB_QUERY') return '库表受控查询';
  if (ch === 'MASK_EXPORT') return '脱敏批量导出';
  return ch || '-';
}

// ==================== 数据加载与审批操作 ====================
async function loadOrders() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetCatalogOrders({
      orderStatus: query.orderStatus === 'ALL' ? undefined : query.orderStatus,
      actionType: query.actionType || undefined,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function loadApplies() {
  applyLoading.value = true;
  try {
    const { data, error } = await fetchGetCatalogApplies({
      applyStatus: applyQuery.applyStatus === 'ALL' ? undefined : applyQuery.applyStatus,
      accessChannel: applyQuery.accessChannel || undefined,
      mineOnly: false,
      keyword: applyQuery.keyword.trim() || undefined,
      pageNum: applyQuery.pageNum,
      pageSize: applyQuery.pageSize
    });
    if (!error && data) {
      applyRows.value = data.rows || [];
      applyTotal.value = data.total || 0;
    }
  } finally {
    applyLoading.value = false;
  }
}

function refreshCurrentTab() {
  if (activeModule.value === 'orders') {
    loadOrders();
  } else if (activeModule.value === 'applies') {
    loadApplies();
  }
}

function handleSearch() {
  query.pageNum = 1;
  loadOrders();
}

function handleApplySearch() {
  applyQuery.pageNum = 1;
  loadApplies();
}

async function openInspector(row: Api.GovernanceCatalog.CatalogChangeOrder) {
  resourceDetailVisible.value = false;
  applyInspectorVisible.value = false;
  inspectorVisible.value = true;
  inspectorLoading.value = true;
  reviewComment.value = '';
  activeOrder.value = row;
  try {
    const { data, error } = await fetchGetCatalogOrderDetail(row.orderId);
    if (!error && data) {
      activeOrder.value = data;
    }
  } finally {
    inspectorLoading.value = false;
  }
}

async function openApplyInspector(row: Api.GovernanceCatalog.CatalogApply) {
  resourceDetailVisible.value = false;
  inspectorVisible.value = false;
  applyInspectorVisible.value = true;
  applyInspectorLoading.value = true;
  applyReviewComment.value = '';
  applyMaskInput.value = row.maskRequirement || '';
  activeApply.value = row;
  try {
    const { data, error } = await fetchGetCatalogApplyDetail(row.applyId);
    if (!error && data) {
      activeApply.value = data;
      applyMaskInput.value = data.maskRequirement || '';
    }
  } finally {
    applyInspectorLoading.value = false;
  }
}

function openResourceDetail(resourceId?: CommonType.IdType | null) {
  if (!resourceId) return;
  previewResourceId.value = resourceId;
  inspectorVisible.value = false;
  applyInspectorVisible.value = false;
  resourceDetailVisible.value = true;
}

async function handleApprove() {
  if (!activeOrder.value) return;
  actionSubmitting.value = true;
  try {
    const { error } = await fetchApproveCatalogOrder(activeOrder.value.orderId, reviewComment.value.trim());
    if (!error) {
      window.$message?.success('审批已通过，目录状态与新版本已生效');
      inspectorVisible.value = false;
      await loadOrders();
    }
  } finally {
    actionSubmitting.value = false;
  }
}

async function handleReject() {
  if (!activeOrder.value) return;
  if (!reviewComment.value.trim()) {
    window.$message?.warning('驳回审批单时请填写明确的整改意见');
    return;
  }
  actionSubmitting.value = true;
  try {
    const { error } = await fetchRejectCatalogOrder(activeOrder.value.orderId, reviewComment.value.trim());
    if (!error) {
      window.$message?.success('已驳回审批单并退回注册员修改');
      inspectorVisible.value = false;
      await loadOrders();
    }
  } finally {
    actionSubmitting.value = false;
  }
}

async function handleWithdraw(orderId: CommonType.IdType) {
  actionSubmitting.value = true;
  try {
    const { error } = await fetchWithdrawCatalogOrder(orderId);
    if (!error) {
      window.$message?.success('已撤回该审批单');
      if (activeOrder.value && String(activeOrder.value.orderId) === String(orderId)) {
        inspectorVisible.value = false;
      }
      await loadOrders();
    }
  } finally {
    actionSubmitting.value = false;
  }
}

async function handleApproveApply() {
  if (!activeApply.value) return;
  applySubmitting.value = true;
  try {
    const { error } = await fetchApproveCatalogApply(activeApply.value.applyId, {
      comment: applyReviewComment.value.trim() || undefined,
      maskRequirement: applyMaskInput.value.trim() || undefined
    });
    if (!error) {
      window.$message?.success('共享使用申请已批准授权');
      applyInspectorVisible.value = false;
      await loadApplies();
    }
  } finally {
    applySubmitting.value = false;
  }
}

async function handleRejectApply() {
  if (!activeApply.value) return;
  if (!applyReviewComment.value.trim()) {
    window.$message?.warning('驳回共享申请时请填写驳回原因');
    return;
  }
  applySubmitting.value = true;
  try {
    const { error } = await fetchRejectCatalogApply(activeApply.value.applyId, {
      comment: applyReviewComment.value.trim()
    });
    if (!error) {
      window.$message?.success('已驳回该共享使用申请');
      applyInspectorVisible.value = false;
      await loadApplies();
    }
  } finally {
    applySubmitting.value = false;
  }
}

async function handleRevokeApply(applyId: CommonType.IdType) {
  applySubmitting.value = true;
  try {
    const { error } = await fetchRevokeCatalogApply(applyId, applyReviewComment.value.trim() || '管理员收回共享使用授权');
    if (!error) {
      window.$message?.success('已收回共享使用授权');
      applyInspectorVisible.value = false;
      await loadApplies();
    }
  } finally {
    applySubmitting.value = false;
  }
}

const columns = computed<DataTableColumns<Api.GovernanceCatalog.CatalogChangeOrder>>(() => [
  {
    key: 'orderNo',
    title: '审批单号与动作',
    width: 230,
    render: row => {
      const meta = actionMeta(row.actionType);
      return (
        <div class="flex items-center gap-8px">
          <NTag size="small" type={meta.type} bordered={false}>
            {meta.label}
          </NTag>
          <span class="text-12px font-600 font-mono text-slate-800 dark:text-slate-200">{row.orderNo}</span>
        </div>
      );
    }
  },
  {
    key: 'resourceName',
    title: '目标目录资源',
    minWidth: 230,
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">{row.resourceName}</div>
        <div class="truncate text-12px font-mono text-slate-500 dark:text-slate-400">{row.resourceBsf}</div>
      </div>
    )
  },
  {
    key: 'version',
    title: '版本演进',
    width: 115,
    render: row => (
      <span class="text-12px font-mono text-slate-600 tabular-nums dark:text-slate-300">
        v{row.baseVersion ?? 0} → v{row.proposedVersion ?? 0}
      </span>
    )
  },
  {
    key: 'verifyReport',
    title: '标准化核验',
    width: 135,
    render: row => {
      const rep = row.verifyReport;
      if (!rep) return <span class="text-12px text-slate-400">-</span>;
      return rep.passed ? (
        <span class="inline-flex items-center gap-5px text-12px font-600 text-emerald-600 tabular-nums dark:text-emerald-400">
          <span class="h-6px w-6px rounded-full bg-emerald-500" />
          通过 ({rep.score}分)
        </span>
      ) : (
        <span class="inline-flex items-center gap-5px text-12px font-600 text-rose-600 tabular-nums dark:text-rose-400">
          <span class="h-6px w-6px rounded-full bg-rose-500" />
          {rep.errorCount} 项阻断
        </span>
      );
    }
  },
  {
    key: 'submitterName',
    title: '提交人与机构',
    width: 175,
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px text-slate-800 dark:text-slate-200">{row.submitterName || '-'}</div>
        <div class="truncate text-12px text-slate-500 dark:text-slate-400">{row.submitOrgName || row.submittedTime || '-'}</div>
      </div>
    )
  },
  {
    key: 'orderStatus',
    title: '审批状态',
    width: 120,
    render: row => {
      const st = orderStatusMeta(row.orderStatus);
      return (
        <span class="inline-flex items-center gap-6px text-12px font-600" style={{ color: st.color }}>
          <span class="h-6px w-6px rounded-full" style={{ backgroundColor: st.color }} />
          {st.label}
        </span>
      );
    }
  },
  {
    key: 'actions',
    title: '操作',
    width: 155,
    fixed: 'right',
    render: row => {
      const pending = isPendingStatus(row.orderStatus);
      const isMine = row.submitterId && String(row.submitterId) === currentUserId.value;
      return (
        <div class="flex items-center gap-6px">
          <NButton size="tiny" quaternary type="primary" onClick={() => openInspector(row)}>
            {pending && canReview.value ? '评审' : '查看'}
          </NButton>
          {pending && (isMine || isSuperAdmin.value) && canWithdrawPerm.value && (
            <NPopconfirm onPositiveClick={() => handleWithdraw(row.orderId)}>
              {{
                trigger: () => (
                  <NButton size="tiny" quaternary type="warning">
                    撤回
                  </NButton>
                ),
                default: () => '确认撤回该在途审批单？'
              }}
            </NPopconfirm>
          )}
        </div>
      );
    }
  }
]);

const applyColumns = computed<DataTableColumns<Api.GovernanceCatalog.CatalogApply>>(() => [
  {
    key: 'applyNo',
    title: '申请单号与通道',
    width: 225,
    render: row => (
      <div class="min-w-0">
        <div class="text-12px font-600 font-mono text-slate-800 dark:text-slate-200">{row.applyNo}</div>
        <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">{channelLabel(row.accessChannel)}</div>
      </div>
    )
  },
  {
    key: 'resourceName',
    title: '申请数据资源',
    minWidth: 230,
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">{row.resourceName}</div>
        <div class="truncate text-12px font-mono text-slate-500 dark:text-slate-400">{row.resourceBsf}</div>
      </div>
    )
  },
  {
    key: 'applicantName',
    title: '申请人与部门',
    width: 175,
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px text-slate-800 dark:text-slate-200">{row.applicantName || '-'}</div>
        <div class="truncate text-12px text-slate-500 dark:text-slate-400">{row.applicantDeptName || '-'}</div>
      </div>
    )
  },
  {
    key: 'applyScene',
    title: '业务使用场景',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => <span class="text-12px text-slate-600 dark:text-slate-300">{row.applyScene}</span>
  },
  {
    key: 'expireDate',
    title: '有效期至',
    width: 115,
    render: row => <span class="text-12px font-mono text-slate-600 tabular-nums dark:text-slate-300">{row.expireDate || '年度周期'}</span>
  },
  {
    key: 'applyStatus',
    title: '审批状态',
    width: 115,
    render: row => {
      const st = applyStatusMeta(row.applyStatus);
      return (
        <span class="inline-flex items-center gap-6px text-12px font-600" style={{ color: st.color }}>
          <span class="h-6px w-6px rounded-full" style={{ backgroundColor: st.color }} />
          {st.label}
        </span>
      );
    }
  },
  {
    key: 'actions',
    title: '操作',
    width: 120,
    fixed: 'right',
    render: row => (
      <NButton size="tiny" quaternary type="primary" onClick={() => openApplyInspector(row)}>
        {row.applyStatus === 'PENDING' && canReviewApply.value ? '审批' : '查看'}
      </NButton>
    )
  }
]);

const diffColumns: DataTableColumns<Api.GovernanceCatalog.DiffItem> = [
  { key: 'label', title: '变更属性', width: 150 },
  {
    key: 'beforeVal',
    title: '变更前（线上主档）',
    render: row => (
      <span class="break-all text-12px text-slate-500 dark:text-slate-400">{row.beforeVal || '（空）'}</span>
    )
  },
  {
    key: 'afterVal',
    title: '变更后（本次申报）',
    render: row => (
      <span class="break-all rounded-6px bg-primary/8 px-6px py-2px text-12px font-500 text-primary">
        {row.afterVal || '（空）'}
      </span>
    )
  }
];

watch(activeModule, tab => {
  if (tab === 'orders') {
    loadOrders();
  } else if (tab === 'applies') {
    loadApplies();
  }
});

onMounted(() => {
  if (activeModule.value === 'orders') {
    loadOrders();
  } else if (activeModule.value === 'applies') {
    loadApplies();
  }
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-16px p-16px">
    <!-- Clean Apple HIG Header with Top Segmented Switcher -->
    <div class="flex flex-wrap items-center justify-between gap-12px">
      <div>
        <h1 class="text-22px font-700 tracking-tight text-slate-900 dark:text-slate-100">目录审核中心</h1>
        <p class="mt-3px text-13px text-slate-500 dark:text-slate-400">
          统一承载目录六态变更审批与资源超市共享授权评审，严格执行审提分离、零脏写快照与合规门禁
        </p>
      </div>
      <div class="flex items-center gap-10px">
        <div class="inline-flex rounded-10px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
          <button
            type="button"
            class="cursor-pointer rounded-8px px-14px py-6px text-13px font-600 transition-all"
            :class="
              activeModule === 'orders'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            "
            @click="activeModule = 'orders'"
          >
            编目变更审核
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-8px px-14px py-6px text-13px font-600 transition-all"
            :class="
              activeModule === 'applies'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            "
            @click="activeModule = 'applies'"
          >
            共享申请审批
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-8px px-14px py-6px text-13px font-600 transition-all"
            :class="
              activeModule === 'sync'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            "
            @click="activeModule = 'sync'"
          >
            上下级联动
          </button>
          <button
            type="button"
            class="cursor-pointer rounded-8px px-14px py-6px text-13px font-600 transition-all"
            :class="
              activeModule === 'services'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            "
            @click="activeModule = 'services'"
          >
            服务绑定
          </button>
        </div>
        <NButton
          v-if="activeModule === 'orders' || activeModule === 'applies'"
          secondary
          round
          @click="refreshCurrentTab"
        >
          刷新
        </NButton>
      </div>
    </div>

    <!-- Tab 1: Catalog Lifecycle Change Orders -->
    <div
      v-if="activeModule === 'orders'"
      class="flex flex-1 flex-col gap-14px rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
    >
      <div class="flex flex-wrap items-center justify-between gap-12px">
        <div class="inline-flex flex-wrap rounded-10px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
          <button
            v-for="tab in statusTabs"
            :key="tab.value"
            type="button"
            class="cursor-pointer rounded-8px px-12px py-5px text-12px font-500 transition-all"
            :class="
              query.orderStatus === tab.value
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="
              query.orderStatus = tab.value;
              handleSearch();
            "
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="query.actionType"
            clearable
            size="small"
            class="w-135px"
            placeholder="变更类型"
            :options="actionTypeOptions"
            @update:value="handleSearch"
          />
          <NInput
            v-model:value="query.keyword"
            clearable
            size="small"
            class="w-240px"
            placeholder="审批单号 / 资源名 / 提交人"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          />
          <NButton size="small" type="primary" @click="handleSearch">查询</NButton>
        </div>
      </div>

      <NDataTable
        :loading="loading"
        :columns="columns"
        :data="rows"
        :row-key="row => String(row.orderId)"
        :bordered="false"
        :scroll-x="1140"
        size="small"
      />

      <div class="flex items-center justify-between pt-4px">
        <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">共 {{ total }} 条变更审批单</span>
        <NPagination
          v-model:page="query.pageNum"
          v-model:page-size="query.pageSize"
          :item-count="total"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          @update:page="loadOrders"
          @update:page-size="
            query.pageNum = 1;
            loadOrders();
          "
        />
      </div>
    </div>

    <!-- Tab 2: Marketplace Share Apply Reviews -->
    <div
      v-else-if="activeModule === 'applies'"
      class="flex flex-1 flex-col gap-14px rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
    >
      <div class="flex flex-wrap items-center justify-between gap-12px">
        <div class="inline-flex flex-wrap rounded-10px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
          <button
            v-for="tab in applyStatusTabs"
            :key="tab.value"
            type="button"
            class="cursor-pointer rounded-8px px-12px py-5px text-12px font-500 transition-all"
            :class="
              applyQuery.applyStatus === tab.value
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="
              applyQuery.applyStatus = tab.value;
              handleApplySearch();
            "
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="applyQuery.accessChannel"
            clearable
            size="small"
            class="w-150px"
            placeholder="期望使用通道"
            :options="channelOptions"
            @update:value="handleApplySearch"
          />
          <NInput
            v-model:value="applyQuery.keyword"
            clearable
            size="small"
            class="w-240px"
            placeholder="申请单号 / 资源名 / 申请人"
            @keyup.enter="handleApplySearch"
            @clear="handleApplySearch"
          />
          <NButton size="small" type="primary" @click="handleApplySearch">查询</NButton>
        </div>
      </div>

      <NDataTable
        :loading="applyLoading"
        :columns="applyColumns"
        :data="applyRows"
        :row-key="row => String(row.applyId)"
        :bordered="false"
        :scroll-x="1140"
        size="small"
      />

      <div class="flex items-center justify-between pt-4px">
        <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
          共 {{ applyTotal }} 条共享使用申请单
        </span>
        <NPagination
          v-model:page="applyQuery.pageNum"
          v-model:page-size="applyQuery.pageSize"
          :item-count="applyTotal"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          @update:page="loadApplies"
          @update:page-size="
            applyQuery.pageNum = 1;
            loadApplies();
          "
        />
      </div>
    </div>

    <!-- Tab 3: Multi-level Convergence & Offline Sync -->
    <div
      v-else-if="activeModule === 'sync'"
      class="flex flex-1 flex-col rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
    >
      <CatalogSyncLinkagePanel />
    </div>

    <!-- Tab 4: M:N Data Service Binding Management -->
    <div
      v-else
      class="flex flex-1 flex-col rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
    >
      <CatalogServiceBindingPanel />
    </div>

    <!-- Drawer 1: Catalog Order Review Inspector -->
    <NDrawer v-model:show="inspectorVisible" :width="880" placement="right" class="max-w-92vw">
      <NDrawerContent :native-scrollbar="false" closable>
        <template #header>
          <div v-if="activeOrder" class="flex flex-wrap items-center gap-10px">
            <NTag size="small" :type="actionMeta(activeOrder.actionType).type" :bordered="false">
              {{ actionMeta(activeOrder.actionType).label }}
            </NTag>
            <span class="text-16px font-700 text-slate-900 dark:text-slate-100">{{ activeOrder.resourceName }}</span>
            <span class="text-12px font-mono text-slate-500">{{ activeOrder.orderNo }}</span>
          </div>
          <span v-else>审批单详情</span>
        </template>

        <NSpin :show="inspectorLoading">
          <div v-if="activeOrder" class="flex flex-col gap-16px">
            <NAlert v-if="blockedByMakerChecker" type="warning" :bordered="false" title="审提分离提醒">
              当前登录账号为该审批单提交人，依据审提分离规范，非系统管理员不可审批本人提交的变更申请。请交由其他审核员评审，或由本人撤回申请。
            </NAlert>

            <NAlert
              v-if="blockedByVerifyErrors && isPendingStatus(activeOrder.orderStatus)"
              type="error"
              :bordered="false"
              title="标准化核验未通过"
            >
              本审批单存在
              {{ activeOrder.verifyReport?.errorCount }}
              项阻断级合规问题，系统已自动拦截通过操作。请驳回退回注册员修正后重新提交。
            </NAlert>

            <div class="rounded-12px bg-[#f5f6f8] p-14px dark:bg-white/[0.04]">
              <div class="flex flex-wrap items-center justify-between gap-10px">
                <div class="flex flex-wrap items-center gap-14px text-13px">
                  <div>
                    <span class="text-slate-500">统一标识符：</span>
                    <span class="font-600 font-mono text-slate-900 dark:text-slate-100">
                      {{ activeOrder.resourceBsf }}
                    </span>
                  </div>
                  <div>
                    <span class="text-slate-500">版本演进：</span>
                    <span class="font-600 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      v{{ activeOrder.baseVersion ?? 0 }} → v{{ activeOrder.proposedVersion ?? 0 }}
                    </span>
                  </div>
                  <div>
                    <span class="text-slate-500">审批状态：</span>
                    <span class="font-600" :style="{ color: orderStatusMeta(activeOrder.orderStatus).color }">
                      {{ orderStatusMeta(activeOrder.orderStatus).label }}
                    </span>
                  </div>
                </div>
                <NButton size="tiny" secondary round @click="openResourceDetail(activeOrder.resourceId)">
                  查看目录主档详情
                </NButton>
              </div>

              <div
                class="mt-10px grid grid-cols-1 gap-8px border-t border-slate-200/70 pt-10px text-12px text-slate-600 sm:grid-cols-3 dark:border-white/8 dark:text-slate-300"
              >
                <div>提交人：{{ activeOrder.submitterName || '-' }}</div>
                <div>提交机构：{{ activeOrder.submitOrgName || '-' }}</div>
                <div class="tabular-nums">提交时间：{{ activeOrder.submittedTime || '-' }}</div>
              </div>
              <div v-if="activeOrder.changeReason" class="mt-8px text-13px text-slate-700 dark:text-slate-200">
                <span class="font-600 text-slate-500 dark:text-slate-400">申请理由：</span>
                {{ activeOrder.changeReason }}
              </div>
            </div>

            <section>
              <div class="mb-8px flex items-center justify-between">
                <h3 class="text-14px font-600 text-slate-900 dark:text-slate-100">变更差异比对</h3>
                <span class="text-12px text-slate-500 tabular-nums">{{ activeOrder.diffOps?.length || 0 }} 项变更</span>
              </div>
              <NDataTable
                v-if="activeOrder.diffOps?.length"
                :columns="diffColumns"
                :data="activeOrder.diffOps"
                :bordered="false"
                size="small"
              />
              <div
                v-else
                class="rounded-10px border border-slate-200/80 px-14px py-16px text-center text-12px text-slate-500 dark:border-white/10 dark:text-slate-400"
              >
                本次为目录状态切换或初始注册操作，无主档字段差异变更项。
              </div>
            </section>

            <section v-if="activeOrder.verifyReport">
              <div class="mb-8px flex items-center justify-between">
                <h3 class="text-14px font-600 text-slate-900 dark:text-slate-100">标准化核验报告</h3>
                <div class="flex items-center gap-8px text-12px tabular-nums">
                  <span
                    class="rounded-full px-8px py-2px font-600"
                    :class="
                      activeOrder.verifyReport.passed
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    "
                  >
                    {{ activeOrder.verifyReport.passed ? '核验通过' : '存在阻断项' }} ·
                    {{ activeOrder.verifyReport.score }} 分
                  </span>
                  <span class="text-slate-500">
                    阻断 {{ activeOrder.verifyReport.errorCount }} · 提示 {{ activeOrder.verifyReport.warnCount }}
                  </span>
                </div>
              </div>

              <div
                v-if="activeOrder.verifyReport.issues?.length"
                class="flex flex-col gap-6px rounded-12px border border-slate-200/80 p-10px dark:border-white/10"
              >
                <div
                  v-for="(issue, idx) in activeOrder.verifyReport.issues"
                  :key="idx"
                  class="flex items-start gap-8px rounded-8px px-10px py-7px text-12px"
                  :class="
                    issue.severity === 'ERROR'
                      ? 'bg-rose-50/80 text-rose-800 dark:bg-rose-500/12 dark:text-rose-200'
                      : 'bg-amber-50/70 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200'
                  "
                >
                  <NTag size="tiny" :type="issue.severity === 'ERROR' ? 'error' : 'warning'" :bordered="false">
                    {{ issue.severity === 'ERROR' ? '阻断' : '建议' }}
                  </NTag>
                  <div class="min-w-0 flex-1">
                    <span class="font-600">[{{ issue.category }}]</span>
                    <span class="ml-6px">{{ issue.message }}</span>
                  </div>
                </div>
              </div>
              <div
                v-else
                class="rounded-10px bg-emerald-50/70 px-14px py-12px text-13px font-500 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
              >
                全部必填目录属性、机构编码校验位、安全共享一致性与数据项契约核验均已通过。
              </div>
            </section>

            <section>
              <h3 class="mb-10px text-14px font-600 text-slate-900 dark:text-slate-100">审理流转记录</h3>
              <div class="flex flex-col gap-10px">
                <div
                  v-for="(log, idx) in activeOrder.auditLogs || []"
                  :key="idx"
                  class="flex items-start gap-10px rounded-10px bg-[#f5f6f8] px-12px py-9px dark:bg-white/[0.04]"
                >
                  <span class="mt-5px h-7px w-7px shrink-0 rounded-full bg-primary" />
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center justify-between gap-6px text-13px">
                      <span class="font-600 text-slate-900 dark:text-slate-100">
                        {{ log.stage }} · {{ log.action }}
                      </span>
                      <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
                        {{ log.operatorName || '-' }} · {{ log.operateTime || '' }}
                      </span>
                    </div>
                    <div v-if="log.comment" class="mt-4px text-12px text-slate-600 dark:text-slate-300">
                      {{ log.comment }}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section v-if="isPendingStatus(activeOrder.orderStatus) && canReview">
              <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">审核意见</div>
              <NInput
                v-model:value="reviewComment"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-count
                placeholder="填写审核结论；驳回退回时请写明具体整改项..."
              />
            </section>
          </div>
        </NSpin>

        <template #footer>
          <div v-if="activeOrder" class="flex w-full items-center justify-between gap-10px">
            <div>
              <NPopconfirm
                v-if="
                  isPendingStatus(activeOrder.orderStatus) && (isSelfSubmittedOrder || isSuperAdmin) && canWithdrawPerm
                "
                @positive-click="handleWithdraw(activeOrder.orderId)"
              >
                <template #trigger>
                  <NButton type="warning" quaternary :loading="actionSubmitting">撤回申请</NButton>
                </template>
                确认撤回当前在途审批单？
              </NPopconfirm>
            </div>

            <div class="flex items-center gap-8px">
              <NButton @click="inspectorVisible = false">关闭</NButton>
              <template v-if="isPendingStatus(activeOrder.orderStatus) && canReview">
                <NButton
                  type="error"
                  secondary
                  :loading="actionSubmitting"
                  :disabled="blockedByMakerChecker"
                  @click="handleReject"
                >
                  驳回退回
                </NButton>
                <NButton
                  type="primary"
                  :loading="actionSubmitting"
                  :disabled="blockedByMakerChecker || blockedByVerifyErrors"
                  @click="handleApprove"
                >
                  通过并生效
                </NButton>
              </template>
            </div>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- Drawer 2: Share Apply Review Inspector -->
    <NDrawer v-model:show="applyInspectorVisible" :width="680" placement="right" class="max-w-92vw">
      <NDrawerContent :native-scrollbar="false" closable>
        <template #header>
          <div v-if="activeApply" class="flex flex-wrap items-center gap-10px">
            <span class="text-16px font-700 text-slate-900 dark:text-slate-100">共享使用申请评审</span>
            <span class="text-12px font-mono text-slate-500">{{ activeApply.applyNo }}</span>
          </div>
          <span v-else>共享使用申请详情</span>
        </template>

        <NSpin :show="applyInspectorLoading">
          <div v-if="activeApply" class="flex flex-col gap-16px">
            <NAlert v-if="applyBlockedByMakerChecker" type="warning" :bordered="false" title="审提分离提醒">
              当前登录账号为本共享申请提交人，依据审提分离机制禁止自行批准，请由其他审核员审批。
            </NAlert>

            <div class="rounded-12px bg-[#f5f6f8] p-14px dark:bg-white/[0.04]">
              <div class="flex items-start justify-between gap-10px">
                <div class="min-w-0 flex-1">
                  <div class="text-15px font-700 text-slate-900 dark:text-slate-100">
                    {{ activeApply.resourceName }}
                  </div>
                  <div class="mt-2px text-12px font-mono text-slate-500">{{ activeApply.resourceBsf }}</div>
                </div>
                <NButton size="tiny" secondary round @click="openResourceDetail(activeApply.resourceId)">
                  查看资源详情
                </NButton>
              </div>

              <div
                class="mt-10px grid grid-cols-2 gap-8px border-t border-slate-200/70 pt-10px text-12px text-slate-600 dark:border-white/8 dark:text-slate-300"
              >
                <div>申请人：{{ activeApply.applicantName || '-' }}</div>
                <div>申请部门：{{ activeApply.applicantDeptName || '-' }}</div>
                <div>期望通道：{{ channelLabel(activeApply.accessChannel) }}</div>
                <div class="tabular-nums">有效期至：{{ activeApply.expireDate || '按年度周期' }}</div>
                <div>
                  消费方应用：
                  <span class="font-600 text-slate-800 dark:text-slate-100">
                    {{
                      activeApply.consumerAppCode ||
                      (activeApply.consumerAppId ? `ID:${activeApply.consumerAppId}` : '-')
                    }}
                  </span>
                </div>
                <div>
                  联动服务授权：
                  <span v-if="activeApply.linkedGrantId" class="font-600 font-mono text-emerald-600">
                    已开通 #{{ activeApply.linkedGrantId }}
                  </span>
                  <span v-else class="text-slate-400">待审批开通</span>
                </div>
                <div class="tabular-nums">申请时间：{{ activeApply.createTime || '-' }}</div>
                <div>
                  当前状态：
                  <span class="font-600" :style="{ color: applyStatusMeta(activeApply.applyStatus).color }">
                    {{ applyStatusMeta(activeApply.applyStatus).label }}
                  </span>
                </div>
              </div>
            </div>

            <div class="rounded-12px border border-slate-200/80 p-14px dark:border-white/10">
              <div class="mb-6px text-12px font-600 text-slate-500 dark:text-slate-400">业务使用场景与用途说明</div>
              <div class="whitespace-pre-wrap text-13px leading-relaxed text-slate-800 dark:text-slate-200">
                {{ activeApply.applyScene }}
              </div>
            </div>

            <div v-if="activeApply.applyStatus === 'PENDING' && canReviewApply" class="flex flex-col gap-12px">
              <div>
                <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">
                  脱敏与安全防护约束（审核员可补充完善）
                </div>
                <NInput
                  v-model:value="applyMaskInput"
                  type="textarea"
                  :rows="2"
                  maxlength="500"
                  show-count
                  placeholder="补充需强制脱敏的字段、调用限流或内网审计要求..."
                />
              </div>

              <div>
                <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">审批意见</div>
                <NInput
                  v-model:value="applyReviewComment"
                  type="textarea"
                  :rows="3"
                  maxlength="500"
                  show-count
                  placeholder="填写批准说明或明确驳回理由（驳回必填）..."
                />
              </div>
            </div>

            <div v-else class="rounded-12px border border-slate-200/80 p-14px text-13px dark:border-white/10">
              <div class="text-12px font-600 text-slate-500 dark:text-slate-400">脱敏防护与审批结论</div>
              <div class="mt-6px text-slate-700 dark:text-slate-200">
                <span class="text-slate-400">脱敏约束：</span>
                {{ activeApply.maskRequirement || '按资源默认脱敏策略执行' }}
              </div>
              <div v-if="activeApply.reviewerName" class="mt-6px text-slate-700 dark:text-slate-200">
                <span class="text-slate-400">审批人：</span>
                {{ activeApply.reviewerName }}（{{ activeApply.reviewTime || '-' }}）
              </div>
              <div v-if="activeApply.reviewComment" class="mt-6px text-slate-700 dark:text-slate-200">
                <span class="text-slate-400">审批意见：</span>
                {{ activeApply.reviewComment }}
              </div>
            </div>
          </div>
        </NSpin>

        <template #footer>
          <div v-if="activeApply" class="flex w-full items-center justify-between gap-10px">
            <div>
              <NPopconfirm
                v-if="activeApply.applyStatus === 'APPROVED' && canReviewApply"
                @positive-click="handleRevokeApply(activeApply.applyId)"
              >
                <template #trigger>
                  <NButton type="error" quaternary :loading="applySubmitting">收回共享授权</NButton>
                </template>
                确认立即收回该申请单的数据资源访问授权？
              </NPopconfirm>
            </div>
            <div class="flex items-center gap-8px">
              <NButton @click="applyInspectorVisible = false">关闭</NButton>
              <template v-if="activeApply.applyStatus === 'PENDING' && canReviewApply">
                <NButton
                  type="error"
                  secondary
                  :loading="applySubmitting"
                  :disabled="applyBlockedByMakerChecker"
                  @click="handleRejectApply"
                >
                  驳回
                </NButton>
                <NButton
                  type="primary"
                  :loading="applySubmitting"
                  :disabled="applyBlockedByMakerChecker"
                  @click="handleApproveApply"
                >
                  批准授权
                </NButton>
              </template>
            </div>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- Resource Detail Inspector (Mutually Exclusive) -->
    <CatalogResourceDetailDrawer v-model:visible="resourceDetailVisible" :resource-id="previewResourceId" />
  </div>
</template>
