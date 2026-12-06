<script setup lang="tsx">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NPopconfirm, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteCatalogDraft,
  fetchGetAssetTagList,
  fetchGetCatalogWorkbenchList,
  fetchGetCatalogWorkbenchSummary,
  fetchGetDataCategoryTree,
  fetchGetSecurityLevelList,
  fetchRefreshCatalogHealth,
  fetchSubmitCatalogOrder
} from '@/service/api/governance';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import CatalogExcelBatchModal from '../components/excel-batch-modal.vue';
import CatalogPreCatalogModal from '../components/pre-catalog-modal.vue';
import CatalogResourceDetailDrawer from '../components/resource-detail-drawer.vue';
import CatalogResourceEditDrawer from '../components/resource-edit-drawer.vue';

defineOptions({ name: 'CatalogWorkbench' });

const router = useRouter();
const { hasAuth } = useAuth();

const { options: orgL1Options } = useDict('gov_catalog_org_l1');
useDict('gov_catalog_lifecycle', true);
useDict('gov_catalog_cert_level', true);
useDict('meta_share_type', true);

const loading = ref(false);
const refreshingHealth = ref(false);
const summary = ref<Api.GovernanceCatalog.WorkbenchSummary>({
  totalActiveTables: 0,
  catalogedTables: 0,
  uncatalogedTables: 0,
  coverageRate: 0,
  totalResources: 0,
  enabledCount: 0,
  draftOrRejectedCount: 0,
  disabledCount: 0,
  pendingOrderCount: 0,
  driftCount: 0
});

const query = reactive({
  lifecycleStatus: 'ALL' as string,
  orgL1Code: null as string | null,
  driftOnly: false,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const rows = ref<Api.GovernanceCatalog.CatalogResourceListItem[]>([]);
const total = ref(0);

// 辅助参考数据（供预编目弹窗与编辑抽屉复用）
const datasourceList = ref<Api.Metadata.CatalogTreeNode[]>([]);
const securityLevels = ref<Api.GovernanceClassification.SecurityLevel[]>([]);
const categoryTree = ref<Api.GovernanceClassification.DataCategoryTreeNode[]>([]);
const tags = ref<Api.GovernanceClassification.AssetTag[]>([]);

// 抽屉与弹窗状态（严格单层，避免堆叠）
const preCatalogVisible = ref(false);
const excelBatchVisible = ref(false);
const editVisible = ref(false);
const editResourceId = ref<CommonType.IdType | null>(null);
const editMode = ref<'editDraft' | 'submitUpdate'>('editDraft');
const detailVisible = ref(false);
const detailResourceId = ref<CommonType.IdType | null>(null);

// 生命周期操作确认弹窗（注册 / 停用 / 重新启用 / 注销）
const actionModalVisible = ref(false);
const actionSubmitting = ref(false);
const actionTarget = ref<Api.GovernanceCatalog.CatalogResourceListItem | null>(null);
const actionType = ref<Api.GovernanceCatalog.ActionType>('REGISTER');
const actionReason = ref('');

const lifecycleTabs: Array<{ value: string; label: string }> = [
  { value: 'ALL', label: '全部目录' },
  { value: 'DRAFT', label: '草稿' },
  { value: 'SUBMITTED', label: '审批中' },
  { value: 'ENABLED', label: '已上架启用' },
  { value: 'DISABLED', label: '已停用' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'REVOKED', label: '已注销' }
];

const canEdit = computed(() => hasAuth('governance:catalog:edit'));
const canBatch = computed(() => hasAuth(['governance:catalog:batch', 'governance:catalog:edit']));
const canSubmit = computed(() => hasAuth(['governance:catalog:submit', 'governance:catalog:edit']));
const canChangeStatus = computed(() => hasAuth(['governance:catalog:status', 'governance:catalog:edit']));
const canRevoke = computed(() => hasAuth(['governance:catalog:revoke', 'governance:catalog:edit']));

const actionModalMeta = computed(() => {
  switch (actionType.value) {
    case 'REGISTER':
      return {
        title: '提交首次目录注册申请',
        desc: '系统将自动执行完整标准化核验并生成注册审批单，审核通过后目录正式上架至数据资源超市。',
        reasonRequired: false,
        placeholder: '选填：补充资源业务背景、数据范围或共享建议...',
        btnText: '确认提交注册',
        btnType: 'primary' as const
      };
    case 'DISABLE':
      return {
        title: '申请停用已上架目录',
        desc: '审批通过后该目录将从数据资源超市下架停用，保留目录主档与标识符，后续可按需申请重新启用。',
        reasonRequired: true,
        placeholder: '必填：请说明停用原因（如源系统维护、数据口径调整等）...',
        btnText: '提交停用申请',
        btnType: 'warning' as const
      };
    case 'ENABLE':
      return {
        title: '申请重新启用目录',
        desc: '审批通过后将重新校验标准合规性并恢复上架至数据资源超市。',
        reasonRequired: false,
        placeholder: '选填：说明恢复启用的依据或变更完成情况...',
        btnText: '提交启用申请',
        btnType: 'primary' as const
      };
    case 'REVOKE':
      return {
        title: '申请永久注销数据资源目录',
        desc: '重要提示：目录注销经审批生效后为不可逆终态，原统一资源标识符与目录编号将永久保留归档且不可复用。',
        reasonRequired: true,
        placeholder: '必填：请说明永久注销的正式原因与依据...',
        btnText: '确认提交注销申请',
        btnType: 'error' as const
      };
    default:
      return {
        title: '提交目录变更申请',
        desc: '',
        reasonRequired: false,
        placeholder: '',
        btnText: '确认提交',
        btnType: 'primary' as const
      };
  }
});

async function loadRefs() {
  const [dsRes, lvRes, catRes, tagRes] = await Promise.allSettled([
    fetchTreeDatasources(),
    fetchGetSecurityLevelList('1'),
    fetchGetDataCategoryTree(),
    fetchGetAssetTagList()
  ]);
  if (dsRes.status === 'fulfilled' && !dsRes.value.error && dsRes.value.data) {
    datasourceList.value = dsRes.value.data;
  }
  if (lvRes.status === 'fulfilled' && !lvRes.value.error && lvRes.value.data) {
    securityLevels.value = lvRes.value.data;
  }
  if (catRes.status === 'fulfilled' && !catRes.value.error && catRes.value.data) {
    categoryTree.value = catRes.value.data;
  }
  if (tagRes.status === 'fulfilled' && !tagRes.value.error && tagRes.value.data) {
    tags.value = tagRes.value.data;
  }
}

async function loadSummary() {
  const { data, error } = await fetchGetCatalogWorkbenchSummary();
  if (!error && data) {
    summary.value = data;
  }
}

async function loadList() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetCatalogWorkbenchList({
      lifecycleStatus: query.lifecycleStatus === 'ALL' ? undefined : query.lifecycleStatus,
      orgL1Code: query.orgL1Code || undefined,
      driftOnly: query.driftOnly ? '1' : undefined,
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

async function reloadAll() {
  await Promise.all([loadSummary(), loadList()]);
}

async function handleRefreshHealth() {
  refreshingHealth.value = true;
  try {
    const { data, error } = await fetchRefreshCatalogHealth();
    if (!error && data) {
      window.$message?.success(
        `巡检完成：核查 ${data.checkedCount} 项目录，刷新 ${data.updatedCount} 项，识别结构漂移 ${data.driftCount} 项`
      );
      await reloadAll();
    }
  } finally {
    refreshingHealth.value = false;
  }
}

function handleSearch() {
  query.pageNum = 1;
  loadList();
}

function openCreateManual() {
  editResourceId.value = null;
  editMode.value = 'editDraft';
  editVisible.value = true;
}

function openEditDraft(row: Api.GovernanceCatalog.CatalogResourceListItem) {
  editResourceId.value = row.resourceId;
  editMode.value = 'editDraft';
  editVisible.value = true;
}

function openSubmitUpdate(row: Api.GovernanceCatalog.CatalogResourceListItem) {
  editResourceId.value = row.resourceId;
  editMode.value = 'submitUpdate';
  editVisible.value = true;
}

function openDetail(row: Api.GovernanceCatalog.CatalogResourceListItem) {
  detailResourceId.value = row.resourceId;
  detailVisible.value = true;
}

function openLifecycleAction(row: Api.GovernanceCatalog.CatalogResourceListItem, type: Api.GovernanceCatalog.ActionType) {
  actionTarget.value = row;
  actionType.value = type;
  actionReason.value = '';
  actionModalVisible.value = true;
}

async function confirmLifecycleAction() {
  if (!actionTarget.value) return;
  if (actionModalMeta.value.reasonRequired && !actionReason.value.trim()) {
    window.$message?.warning('请填写操作原因后再提交');
    return;
  }
  actionSubmitting.value = true;
  try {
    const { error } = await fetchSubmitCatalogOrder({
      resourceId: actionTarget.value.resourceId,
      actionType: actionType.value,
      changeReason: actionReason.value.trim() || undefined
    });
    if (!error) {
      window.$message?.success('已生成目录变更审批单，请前往审核中心跟进审批');
      actionModalVisible.value = false;
      await reloadAll();
    }
  } finally {
    actionSubmitting.value = false;
  }
}

async function handleDeleteDraft(row: Api.GovernanceCatalog.CatalogResourceListItem) {
  const { error } = await fetchDeleteCatalogDraft(row.resourceId);
  if (!error) {
    window.$message?.success('草稿目录已删除');
    await reloadAll();
  }
}

function handlePreCatalogCreated(createdIds: CommonType.IdType[]) {
  reloadAll();
  if (createdIds.length === 1) {
    editResourceId.value = createdIds[0];
    editMode.value = 'editDraft';
    editVisible.value = true;
  }
}

function goGovernanceCenter() {
  router.push('/catalog/governance');
}

const columns = computed<DataTableColumns<Api.GovernanceCatalog.CatalogResourceListItem>>(() => [
  {
    key: 'resourceName',
    title: '目录资源与统一标识符',
    minWidth: 260,
    render: row => (
      <div class="min-w-0 py-2px">
        <div class="flex items-center gap-6px">
          <button
            type="button"
            class="cursor-pointer truncate text-left text-13px font-600 text-slate-900 hover:text-primary dark:text-slate-100"
            onClick={() => openDetail(row)}
          >
            {row.resourceName}
          </button>
          {row.upstreamDriftFlag === '1' && (
            <NTag size="tiny" type="warning" bordered={false}>
              结构漂移
            </NTag>
          )}
          {row.inFlightOrderId && (
            <NTag size="tiny" type="info" bordered={false}>
              在途审批
            </NTag>
          )}
        </div>
        <div class="mt-2px truncate text-12px font-mono text-slate-500 dark:text-slate-400">
          {row.resourceBsf}
          {row.catalogNo ? ` · ${row.catalogNo}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'tableName',
    title: '关联物理表',
    width: 190,
    render: row =>
      row.tableName ? (
        <div class="min-w-0">
          <div class="truncate text-12px font-600 font-mono text-slate-800 dark:text-slate-200">{row.tableName}</div>
          <div class="truncate text-12px text-slate-500 dark:text-slate-400">{row.dsName || '-'}</div>
        </div>
      ) : (
        <span class="text-12px text-slate-400">手动编目</span>
      )
  },
  {
    key: 'orgL1Code',
    title: '分类与共享',
    width: 170,
    render: row => (
      <div class="flex flex-wrap items-center gap-5px">
        {row.orgL1Code ? (
          <DictTag size="small" bordered={false} value={row.orgL1Code} dictCode="gov_catalog_org_l1" />
        ) : (
          <span class="text-12px text-slate-400">-</span>
        )}
        {row.shareType && <DictTag size="small" bordered={false} value={row.shareType} dictCode="meta_share_type" />}
      </div>
    )
  },
  {
    key: 'levelCode',
    title: '有效安全分级',
    width: 125,
    render: row =>
      row.levelCode ? (
        <span class="inline-flex items-center gap-5px text-12px font-600" style={{ color: row.levelColor || undefined }}>
          <span class="h-6px w-6px rounded-full" style={{ backgroundColor: row.levelColor || '#64748b' }} />
          {row.levelCode} {row.levelName}
        </span>
      ) : (
        <span class="text-12px text-slate-400">未定级</span>
      )
  },
  {
    key: 'lifecycleStatus',
    title: '生命周期与版本',
    width: 140,
    render: row => (
      <div class="flex items-center gap-6px">
        <DictTag size="small" bordered={false} value={row.lifecycleStatus} dictCode="gov_catalog_lifecycle" />
        <span class="text-12px font-mono text-slate-500 tabular-nums dark:text-slate-400">v{row.currentVersion || 0}</span>
      </div>
    )
  },
  {
    key: 'trustScore',
    title: '数据项 / 可信度',
    width: 145,
    render: row => (
      <div class="text-12px tabular-nums">
        <div class="font-600 text-slate-800 dark:text-slate-200">{row.trustScore ?? 0} 分</div>
        <div class="text-slate-500 dark:text-slate-400">
          {row.validItemCount || 0} 项 · 落标 {row.mappedItemCount || 0}
        </div>
      </div>
    )
  },
  {
    key: 'actions',
    title: '操作',
    width: 240,
    fixed: 'right',
    render: row => {
      const status = row.lifecycleStatus;
      const lockedByOrder = Boolean(row.inFlightOrderId);
      const isEditable = status === 'DRAFT' || status === 'REJECTED';
      return (
        <div class="flex flex-wrap items-center gap-6px">
          <NButton size="tiny" quaternary onClick={() => openDetail(row)}>
            详情
          </NButton>

          {isEditable && canEdit.value && (
            <NButton size="tiny" quaternary type="primary" disabled={lockedByOrder} onClick={() => openEditDraft(row)}>
              编辑
            </NButton>
          )}
          {isEditable && canSubmit.value && (
            <NButton
              size="tiny"
              quaternary
              type="success"
              disabled={lockedByOrder}
              onClick={() => openLifecycleAction(row, 'REGISTER')}
            >
              提交注册
            </NButton>
          )}
          {isEditable && canEdit.value && (
            <NPopconfirm onPositiveClick={() => handleDeleteDraft(row)}>
              {{
                trigger: () => (
                  <NButton size="tiny" quaternary type="error" disabled={lockedByOrder}>
                    删除
                  </NButton>
                ),
                default: () => '确认删除该草稿目录及其数据项明细？'
              }}
            </NPopconfirm>
          )}

          {status === 'ENABLED' && canSubmit.value && (
            <NButton
              size="tiny"
              quaternary
              type="primary"
              disabled={lockedByOrder}
              onClick={() => openSubmitUpdate(row)}
            >
              变更更新
            </NButton>
          )}
          {status === 'ENABLED' && canChangeStatus.value && (
            <NButton
              size="tiny"
              quaternary
              type="warning"
              disabled={lockedByOrder}
              onClick={() => openLifecycleAction(row, 'DISABLE')}
            >
              停用
            </NButton>
          )}

          {status === 'DISABLED' && canChangeStatus.value && (
            <NButton
              size="tiny"
              quaternary
              type="success"
              disabled={lockedByOrder}
              onClick={() => openLifecycleAction(row, 'ENABLE')}
            >
              重新启用
            </NButton>
          )}
          {status === 'DISABLED' && canRevoke.value && (
            <NButton
              size="tiny"
              quaternary
              type="error"
              disabled={lockedByOrder}
              onClick={() => openLifecycleAction(row, 'REVOKE')}
            >
              注销
            </NButton>
          )}

          {status === 'SUBMITTED' && (
            <NButton size="tiny" quaternary type="info" onClick={goGovernanceCenter}>
              查看审批
            </NButton>
          )}
        </div>
      );
    }
  }
]);

onMounted(async () => {
  await Promise.allSettled([loadRefs(), reloadAll()]);
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-16px p-16px">
    <!-- Clean Apple HIG Header -->
    <div class="flex flex-wrap items-center justify-between gap-12px">
      <div>
        <h1 class="text-22px font-700 tracking-tight text-slate-900 dark:text-slate-100">目录编目工作台</h1>
        <p class="mt-3px text-13px text-slate-500 dark:text-slate-400">
          自动汇聚元数据、数据标准与分类分级底座，支持一键预编目、即时合规核验与全生命周期变更治理
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-10px">
        <NButton v-if="canEdit" secondary round :loading="refreshingHealth" @click="handleRefreshHealth">
          巡检漂移与健康度
        </NButton>
        <NButton v-if="canBatch" secondary round @click="excelBatchVisible = true">Excel 批量编目</NButton>
        <NButton v-if="canEdit" secondary round @click="openCreateManual">手动新建草稿</NButton>
        <NButton v-if="canEdit" type="primary" round @click="preCatalogVisible = true">
          <template #icon>
            <span class="i-carbon-magic-wand text-15px" />
          </template>
          从物理表一键预编目
        </NButton>
      </div>
    </div>

    <!-- 4-Card KPI Summary Strip -->
    <div class="grid grid-cols-1 gap-12px sm:grid-cols-2 lg:grid-cols-4">
      <div
        class="rounded-14px border border-slate-200/80 bg-white px-16px py-14px dark:border-white/10 dark:bg-[#171a21]"
      >
        <div class="text-12px font-500 text-slate-500 dark:text-slate-400">活跃物理表编目覆盖率</div>
        <div class="mt-6px flex items-baseline gap-8px">
          <span class="text-26px font-700 text-slate-900 tabular-nums dark:text-slate-100">
            {{ summary.coverageRate }}%
          </span>
          <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
            已编目 {{ summary.catalogedTables }} / {{ summary.totalActiveTables }} 表
          </span>
        </div>
        <div class="mt-8px h-5px overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
          <div
            class="h-full rounded-full bg-primary transition-all duration-300"
            :style="{ width: `${Math.min(100, Math.max(0, summary.coverageRate))}%` }"
          />
        </div>
      </div>

      <button
        type="button"
        class="cursor-pointer rounded-14px border border-slate-200/80 bg-white px-16px py-14px text-left transition-colors hover:border-emerald-300 dark:border-white/10 dark:bg-[#171a21] dark:hover:border-emerald-500/40"
        @click="
          query.lifecycleStatus = 'ENABLED';
          query.driftOnly = false;
          handleSearch();
        "
      >
        <div class="text-12px font-500 text-slate-500 dark:text-slate-400">已上架启用目录</div>
        <div class="mt-6px flex items-baseline gap-8px">
          <span class="text-26px font-700 text-emerald-600 tabular-nums dark:text-emerald-400">
            {{ summary.enabledCount }}
          </span>
          <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
            总台账 {{ summary.totalResources }} 项 · 停用 {{ summary.disabledCount }}
          </span>
        </div>
        <div class="mt-6px text-12px text-slate-400">点击筛选所有已上架资源</div>
      </button>

      <button
        type="button"
        class="cursor-pointer rounded-14px border border-slate-200/80 bg-white px-16px py-14px text-left transition-colors hover:border-amber-300 dark:border-white/10 dark:bg-[#171a21] dark:hover:border-amber-500/40"
        @click="
          query.lifecycleStatus = 'DRAFT';
          query.driftOnly = false;
          handleSearch();
        "
      >
        <div class="text-12px font-500 text-slate-500 dark:text-slate-400">草稿与驳回待完善</div>
        <div class="mt-6px flex items-baseline gap-8px">
          <span class="text-26px font-700 text-amber-600 tabular-nums dark:text-amber-400">
            {{ summary.draftOrRejectedCount }}
          </span>
          <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
            待预编目物理表 {{ summary.uncatalogedTables }} 张
          </span>
        </div>
        <div class="mt-6px text-12px text-slate-400">点击快速进入草稿编目列表</div>
      </button>

      <div
        class="rounded-14px border border-slate-200/80 bg-white px-16px py-14px dark:border-white/10 dark:bg-[#171a21]"
      >
        <div class="text-12px font-500 text-slate-500 dark:text-slate-400">在途审批单与上游漂移</div>
        <div class="mt-6px flex items-baseline gap-12px">
          <button
            type="button"
            class="cursor-pointer text-26px font-700 text-primary tabular-nums hover:underline"
            @click="goGovernanceCenter"
          >
            {{ summary.pendingOrderCount }}
          </button>
          <span class="text-12px text-slate-500 dark:text-slate-400">单待评审</span>
          <button
            type="button"
            class="ml-auto cursor-pointer rounded-full px-8px py-2px text-12px font-600 tabular-nums transition-colors"
            :class="
              summary.driftCount > 0
                ? 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300'
                : 'bg-slate-100 text-slate-500 dark:bg-white/8 dark:text-slate-400'
            "
            @click="
              query.driftOnly = !query.driftOnly;
              handleSearch();
            "
          >
            漂移 {{ summary.driftCount }}
          </button>
        </div>
        <div class="mt-6px text-12px text-slate-400">点击待审数直达目录审核中心</div>
      </div>
    </div>

    <!-- Main Workbench Ledger Surface -->
    <div
      class="flex flex-1 flex-col gap-14px rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
    >
      <!-- Segmented Lifecycle Filter + Search -->
      <div class="flex flex-wrap items-center justify-between gap-12px">
        <div class="inline-flex flex-wrap rounded-10px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
          <button
            v-for="tab in lifecycleTabs"
            :key="tab.value"
            type="button"
            class="cursor-pointer rounded-8px px-11px py-5px text-12px font-500 transition-all"
            :class="
              query.lifecycleStatus === tab.value
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            "
            @click="
              query.lifecycleStatus = tab.value;
              handleSearch();
            "
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="query.orgL1Code"
            clearable
            size="small"
            class="w-150px"
            placeholder="资源组织大类"
            :options="orgL1Options"
            @update:value="handleSearch"
          />
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-5px rounded-8px border px-10px py-4px text-12px font-500 transition-colors"
            :class="
              query.driftOnly
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-white/12 dark:text-slate-300'
            "
            @click="
              query.driftOnly = !query.driftOnly;
              handleSearch();
            "
          >
            <span>仅看结构漂移</span>
          </button>
          <NInput
            v-model:value="query.keyword"
            clearable
            size="small"
            class="w-240px"
            placeholder="资源名称 / 标识符 / 目录编号"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          />
          <NButton size="small" type="primary" @click="handleSearch">查询</NButton>
          <NButton size="small" quaternary @click="reloadAll">刷新</NButton>
        </div>
      </div>

      <!-- Ledger Table -->
      <NDataTable
        :loading="loading"
        :columns="columns"
        :data="rows"
        :row-key="row => String(row.resourceId)"
        :bordered="false"
        :scroll-x="1280"
        size="small"
      />

      <div class="flex items-center justify-between pt-4px">
        <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">共 {{ total }} 条目录台账记录</span>
        <NPagination
          v-model:page="query.pageNum"
          v-model:page-size="query.pageSize"
          :item-count="total"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          @update:page="loadList"
          @update:page-size="
            query.pageNum = 1;
            loadList();
          "
        />
      </div>
    </div>

    <!-- Lightweight Lifecycle Action Confirmation Modal -->
    <NModal
      v-model:show="actionModalVisible"
      preset="card"
      :title="actionModalMeta.title"
      class="w-520px max-w-92vw"
      :bordered="false"
      :mask-closable="false"
    >
      <div class="flex flex-col gap-12px">
        <div v-if="actionTarget" class="rounded-10px bg-[#f5f6f8] px-12px py-10px dark:bg-white/[0.04]">
          <div class="text-14px font-600 text-slate-900 dark:text-slate-100">{{ actionTarget.resourceName }}</div>
          <div class="mt-2px text-12px font-mono text-slate-500 dark:text-slate-400">
            {{ actionTarget.resourceBsf }}
          </div>
        </div>

        <NAlert
          :type="actionType === 'REVOKE' ? 'error' : actionType === 'DISABLE' ? 'warning' : 'info'"
          :bordered="false"
        >
          {{ actionModalMeta.desc }}
        </NAlert>

        <div>
          <div class="mb-6px text-13px font-500 text-slate-700 dark:text-slate-200">
            变更申请说明
            <span v-if="actionModalMeta.reasonRequired" class="text-rose-500">*</span>
          </div>
          <NInput
            v-model:value="actionReason"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-count
            :placeholder="actionModalMeta.placeholder"
          />
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton @click="actionModalVisible = false">取消</NButton>
          <NButton :type="actionModalMeta.btnType" :loading="actionSubmitting" @click="confirmLifecycleAction">
            {{ actionModalMeta.btnText }}
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- Batch Pre-Catalog Modal -->
    <CatalogPreCatalogModal
      v-model:visible="preCatalogVisible"
      :datasource-list="datasourceList"
      @created="handlePreCatalogCreated"
    />

    <!-- Excel Batch Import & Export Modal -->
    <CatalogExcelBatchModal v-model:visible="excelBatchVisible" @imported="reloadAll" />

    <!-- Structured Resource Editor / Staging Update Drawer -->
    <CatalogResourceEditDrawer
      v-model:visible="editVisible"
      :resource-id="editResourceId"
      :mode="editMode"
      :security-levels="securityLevels"
      :category-tree="categoryTree"
      :tags="tags"
      @saved="reloadAll"
    />

    <!-- Detail Inspector Drawer -->
    <CatalogResourceDetailDrawer v-model:visible="detailVisible" :resource-id="detailResourceId" @updated="reloadAll" />
  </div>
</template>
