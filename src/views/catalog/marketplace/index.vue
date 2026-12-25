<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag } from 'naive-ui';
import type { DataTableColumns, TreeOption } from 'naive-ui';
import {
  fetchGetCatalogApplies,
  fetchGetDataCategoryTree,
  fetchRevokeCatalogApply,
  fetchSearchCatalogMarketplace,
  fetchToggleCatalogFavorite
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import CatalogResourceDetailDrawer from '../components/resource-detail-drawer.vue';

defineOptions({ name: 'CatalogMarketplace' });

const router = useRouter();
const { hasAuth } = useAuth();

useDict('gov_catalog_org_l1', true);
useDict('gov_catalog_cert_level', true);
useDict('meta_share_type', true);
useDict('meta_ga_acquire_mode', true);
useDict('meta_ga_update_cycle', true);

const sidebarVisible = ref(true);
const viewMode = ref<'card' | 'table'>('card');
const loading = ref(false);
const categoryPerspective = ref<'POLICE_DOMAIN' | 'RESOURCE_LIB' | 'ELEMENT_TAG'>('POLICE_DOMAIN');
const categoryTree = ref<Api.GovernanceClassification.DataCategoryTreeNode[]>([]);
const selectedCategoryName = ref('');

const query = reactive<Api.GovernanceCatalog.MarketplaceQueryParams>({
  keyword: '',
  categoryId: null,
  orgL1Code: null,
  securityLevelId: null,
  shareType: null,
  acquireModeCode: null,
  certLevel: null,
  onlyFavorite: false,
  sortBy: 'trust'
});

const pagination = reactive({
  pageNum: 1,
  pageSize: 12
});

const rows = ref<Api.GovernanceCatalog.CatalogResourceListItem[]>([]);
const total = ref(0);
const facets = ref<Record<string, Api.GovernanceCatalog.FacetBucket[]>>({});
const subjectProfile = ref<Api.GovernanceCatalog.SubjectSecurityProfile | null>(null);
const favLoadingMap = ref<Record<string, boolean>>({});

const detailVisible = ref(false);
const activeResourceId = ref<CommonType.IdType | null>(null);

const myAppliesVisible = ref(false);
const myAppliesLoading = ref(false);
const myApplies = ref<Api.GovernanceCatalog.CatalogApply[]>([]);
const myAppliesStatus = ref<string>('ALL');

function applyStatusMeta(status?: string) {
  switch (status) {
    case 'PENDING':
      return { label: '待审批', color: '#D97706' };
    case 'APPROVED':
      return { label: '已授权', color: '#059669' };
    case 'REJECTED':
      return { label: '已驳回', color: '#DC2626' };
    case 'REVOKED':
      return { label: '已撤回/收回', color: '#64748B' };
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

const ACQUIRE_MODE_SHORT: Record<string, string> = {
  '01': '侦控',
  '02': '管控',
  '03': '管理',
  '04': '公开'
};

function formatSubjectProfileLabel(profile: Api.GovernanceCatalog.SubjectSecurityProfile) {
  const modeText =
    profile.allowedAcquireModes?.length === 4
      ? '全获取方式'
      : (profile.allowedAcquireModes || []).map(m => ACQUIRE_MODE_SHORT[m] || m).join('/') || '公开';
  const prefix = profile.vendorRestricted ? '驻场受限' : '当前许可';
  const expiry = profile.validUntil ? ` · 至 ${profile.validUntil}` : '';
  return `${prefix}：${profile.clearanceLevel} · ${modeText}${expiry}`;
}

function accessHintMeta(hint?: string) {
  switch (hint) {
    case 'PREVIEW_OK':
      return {
        label: '可脱敏预览',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
      };
    case 'NEED_APPLY':
      return {
        label: '受控预览 · 需申领',
        cls: 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30'
      };
    case 'BLOCKED_CLEARANCE':
      return {
        label: '超出许可级',
        cls: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
      };
    case 'BLOCKED_ACQUIRE_MODE':
      return {
        label: '获取方式受限',
        cls: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
      };
    case 'BLOCKED_CORE':
      return {
        label: '核心受控',
        cls: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
      };
    case 'BLOCKED_NO_SHARE':
      return {
        label: '不予共享',
        cls: 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-white/8 dark:text-slate-300 dark:border-white/12'
      };
    case 'BLOCKED_INACTIVE':
      return {
        label: '账号已失效',
        cls: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
      };
    default:
      return null;
  }
}

async function loadMyApplies() {
  myAppliesLoading.value = true;
  try {
    const { data, error } = await fetchGetCatalogApplies({
      mineOnly: true,
      applyStatus: myAppliesStatus.value === 'ALL' ? undefined : myAppliesStatus.value,
      pageNum: 1,
      pageSize: 50
    });
    if (!error && data) {
      myApplies.value = data.rows || [];
    }
  } finally {
    myAppliesLoading.value = false;
  }
}

function openMyAppliesDrawer() {
  detailVisible.value = false;
  myAppliesVisible.value = true;
  loadMyApplies();
}

async function handleWithdrawMyApply(applyId: CommonType.IdType) {
  const { error } = await fetchRevokeCatalogApply(applyId, '申请人主动撤回');
  if (!error) {
    window.$message?.success('已撤回该共享申请');
    await loadMyApplies();
  }
}

const perspectiveOptions: Array<{ value: 'POLICE_DOMAIN' | 'RESOURCE_LIB' | 'ELEMENT_TAG'; label: string }> = [
  { value: 'POLICE_DOMAIN', label: '业务域' },
  { value: 'RESOURCE_LIB', label: '资源库' },
  { value: 'ELEMENT_TAG', label: '要素' }
];

const sortOptions: Array<{ value: 'trust' | 'hot' | 'latest'; label: string }> = [
  { value: 'trust', label: '综合可信' },
  { value: 'hot', label: '热度优先' },
  { value: 'latest', label: '最近更新' }
];

function mapTreeNodes(nodes: Api.GovernanceClassification.DataCategoryTreeNode[]): TreeOption[] {
  return nodes.map(node => ({
    key: String(node.categoryId),
    label: node.categoryName,
    raw: node,
    children: node.children?.length ? mapTreeNodes(node.children) : undefined
  }));
}

const treeOptions = computed<TreeOption[]>(() => mapTreeNodes(categoryTree.value));

const selectedTreeKeys = computed(() => (query.categoryId ? [String(query.categoryId)] : []));

interface FacetGroupDef {
  key: 'orgL1' | 'securityLevel' | 'shareType' | 'acquireMode' | 'certLevel';
  title: string;
  queryField: 'orgL1Code' | 'securityLevelId' | 'shareType' | 'acquireModeCode' | 'certLevel';
}

const facetGroups: FacetGroupDef[] = [
  { key: 'orgL1', title: '资源组织大类', queryField: 'orgL1Code' },
  { key: 'securityLevel', title: '安全分级', queryField: 'securityLevelId' },
  { key: 'shareType', title: '共享属性', queryField: 'shareType' },
  { key: 'acquireMode', title: '获取方式', queryField: 'acquireModeCode' },
  { key: 'certLevel', title: '可信认证等级', queryField: 'certLevel' }
];

function findFacetLabel(groupKey: string, val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === '') return '';
  const list = facets.value[groupKey] || [];
  const hit = list.find(b => String(b.value) === String(val));
  return hit?.label || String(val);
}

const activeFilterChips = computed(() => {
  const chips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (query.categoryId) {
    chips.push({
      key: 'category',
      label: `分类：${selectedCategoryName.value || query.categoryId}`,
      clear: () => {
        query.categoryId = null;
        selectedCategoryName.value = '';
        triggerSearch();
      }
    });
  }
  if (query.orgL1Code) {
    chips.push({
      key: 'orgL1',
      label: `组织大类：${findFacetLabel('orgL1', query.orgL1Code)}`,
      clear: () => {
        query.orgL1Code = null;
        triggerSearch();
      }
    });
  }
  if (query.securityLevelId) {
    chips.push({
      key: 'securityLevel',
      label: `安全级别：${findFacetLabel('securityLevel', query.securityLevelId)}`,
      clear: () => {
        query.securityLevelId = null;
        triggerSearch();
      }
    });
  }
  if (query.shareType) {
    chips.push({
      key: 'shareType',
      label: `共享属性：${findFacetLabel('shareType', query.shareType)}`,
      clear: () => {
        query.shareType = null;
        triggerSearch();
      }
    });
  }
  if (query.acquireModeCode) {
    chips.push({
      key: 'acquireMode',
      label: `获取方式：${findFacetLabel('acquireMode', query.acquireModeCode)}`,
      clear: () => {
        query.acquireModeCode = null;
        triggerSearch();
      }
    });
  }
  if (query.certLevel) {
    chips.push({
      key: 'certLevel',
      label: `认证等级：${findFacetLabel('certLevel', query.certLevel)}`,
      clear: () => {
        query.certLevel = null;
        triggerSearch();
      }
    });
  }
  if (query.onlyFavorite) {
    chips.push({
      key: 'onlyFavorite',
      label: '仅看我的收藏',
      clear: () => {
        query.onlyFavorite = false;
        triggerSearch();
      }
    });
  }
  return chips;
});

function certMeta(certLevel?: string) {
  if (certLevel === 'GOLDEN') {
    return {
      label: '黄金认证',
      dotClass: 'bg-amber-500',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
    };
  }
  if (certLevel === 'VERIFIED') {
    return {
      label: '已核验',
      dotClass: 'bg-emerald-500',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
    };
  }
  return {
    label: '基础编目',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-white/8 dark:text-slate-300 dark:border-white/10'
  };
}

function trustBadgeClass(score: number) {
  if (score >= 85) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30';
  }
  if (score >= 65) {
    return 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30';
  }
  return 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30';
}

function shareMeta(shareType?: string) {
  if (shareType === 'UNCONDITIONAL') return { label: '无条件共享', color: '#059669' };
  if (shareType === 'CONDITIONAL') return { label: '有条件共享', color: '#2563EB' };
  if (shareType === 'NO_SHARE') return { label: '不予共享', color: '#DC2626' };
  return { label: '待定共享', color: '#64748B' };
}

async function loadCategoryTree() {
  const { data, error } = await fetchGetDataCategoryTree(categoryPerspective.value);
  if (!error && data) {
    categoryTree.value = data;
  }
}

async function loadMarketplace() {
  loading.value = true;
  try {
    const payload: Api.GovernanceCatalog.MarketplaceQueryParams = {
      keyword: query.keyword?.trim() || undefined,
      categoryId: query.categoryId || undefined,
      orgL1Code: query.orgL1Code || undefined,
      securityLevelId: query.securityLevelId || undefined,
      shareType: query.shareType || undefined,
      acquireModeCode: query.acquireModeCode || undefined,
      certLevel: query.certLevel || undefined,
      onlyFavorite: query.onlyFavorite || undefined,
      sortBy: query.sortBy || 'trust'
    };
    const { data, error } = await fetchSearchCatalogMarketplace(payload, {
      pageNum: pagination.pageNum,
      pageSize: pagination.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
      facets.value = data.facets || {};
      subjectProfile.value = data.subjectProfile || null;
    }
  } finally {
    loading.value = false;
  }
}

function triggerSearch() {
  pagination.pageNum = 1;
  loadMarketplace();
}

function handleResetAll() {
  query.keyword = '';
  query.categoryId = null;
  query.orgL1Code = null;
  query.securityLevelId = null;
  query.shareType = null;
  query.acquireModeCode = null;
  query.certLevel = null;
  query.onlyFavorite = false;
  selectedCategoryName.value = '';
  triggerSearch();
}

function handleTreeSelect(keys: Array<string | number>, options: Array<TreeOption | null>) {
  if (!keys.length) {
    query.categoryId = null;
    selectedCategoryName.value = '';
  } else {
    const chosenKey = String(keys[0]);
    if (String(query.categoryId || '') === chosenKey) {
      query.categoryId = null;
      selectedCategoryName.value = '';
    } else {
      query.categoryId = chosenKey;
      selectedCategoryName.value = String(options[0]?.label || '');
    }
  }
  triggerSearch();
}

function toggleFacet(field: FacetGroupDef['queryField'], value: string) {
  const current = query[field];
  if (String(current || '') === String(value)) {
    query[field] = null;
  } else {
    query[field] = value as never;
  }
  triggerSearch();
}

function isFacetSelected(field: FacetGroupDef['queryField'], value: string) {
  return String(query[field] || '') === String(value);
}

function openDetail(item: Api.GovernanceCatalog.CatalogResourceListItem) {
  activeResourceId.value = item.resourceId;
  detailVisible.value = true;
}

async function handleToggleFavorite(item: Api.GovernanceCatalog.CatalogResourceListItem, ev?: Event) {
  ev?.stopPropagation();
  const key = String(item.resourceId);
  if (favLoadingMap.value[key]) return;
  favLoadingMap.value[key] = true;
  try {
    const { data, error } = await fetchToggleCatalogFavorite(item.resourceId);
    if (!error && data) {
      item.favorited = data.favorited;
      item.favCount = data.favCount;
      window.$message?.success(data.favorited ? '已加入我的收藏' : '已取消收藏');
      if (query.onlyFavorite && !data.favorited) {
        loadMarketplace();
      }
    }
  } finally {
    favLoadingMap.value[key] = false;
  }
}

function goWorkbench() {
  router.push('/catalog/workbench');
}

const tableColumns = computed<DataTableColumns<Api.GovernanceCatalog.CatalogResourceListItem>>(() => [
  {
    key: 'resourceName',
    title: '数据资源名称',
    minWidth: 250,
    render: row => (
      <div class="min-w-0 py-2px">
        <div class="flex items-center gap-6px">
          <span class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">{row.resourceName}</span>
          {row.upstreamDriftFlag === '1' && (
            <NTag size="tiny" type="warning" bordered={false}>
              结构漂移
            </NTag>
          )}
        </div>
        <div class="mt-2px truncate text-12px font-mono text-slate-500 dark:text-slate-400">
          {row.resourceBsf}
          {row.tableName ? ` · ${row.tableName}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'orgL1Code',
    title: '组织大类',
    width: 120,
    render: row =>
      row.orgL1Code ? (
        <DictTag size="small" bordered={false} value={row.orgL1Code} dictCode="gov_catalog_org_l1" />
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  },
  {
    key: 'levelCode',
    title: '安全分级',
    width: 125,
    render: row =>
      row.levelCode ? (
        <span class="inline-flex items-center gap-6px text-12px font-600" style={{ color: row.levelColor || undefined }}>
          <span class="h-6px w-6px rounded-full" style={{ backgroundColor: row.levelColor || '#64748b' }} />
          {row.levelCode} {row.levelName}
        </span>
      ) : (
        <span class="text-12px text-slate-400">未定级</span>
      )
  },
  {
    key: 'shareType',
    title: '共享属性',
    width: 115,
    render: row => {
      const meta = shareMeta(row.shareType);
      return (
        <span class="inline-flex items-center gap-6px text-12px font-500 text-slate-700 dark:text-slate-200">
          <span class="h-6px w-6px rounded-full" style={{ backgroundColor: meta.color }} />
          {meta.label}
        </span>
      );
    }
  },
  {
    key: 'trustScore',
    title: '可信度与认证',
    width: 150,
    render: row => {
      const cert = certMeta(row.certLevel);
      return (
        <div class="flex items-center gap-6px">
          <span class={`inline-flex items-center rounded-full border px-8px py-1px text-12px font-600 tabular-nums ${trustBadgeClass(row.trustScore || 0)}`}>
            {row.trustScore ?? 0} 分
          </span>
          <span class="text-12px text-slate-500 dark:text-slate-400">{cert.label}</span>
        </div>
      );
    }
  },
  {
    key: 'ownerOrgName',
    title: '所属机构',
    width: 150,
    ellipsis: { tooltip: true },
    render: row => <span class="text-13px text-slate-700 dark:text-slate-300">{row.ownerOrgName || '-'}</span>
  },
  {
    key: 'metrics',
    title: '数据项 / 热度',
    width: 145,
    render: row => (
      <div class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
        {row.validItemCount || 0} 项 · 浏览 {row.viewCount || 0} · 收藏 {row.favCount || 0}
      </div>
    )
  },
  {
    key: 'actions',
    title: '操作',
    width: 120,
    fixed: 'right',
    render: row => (
      <div class="flex items-center gap-6px">
        <NButton size="tiny" quaternary type="primary" onClick={() => openDetail(row)}>
          详情
        </NButton>
        {hasAuth('governance:catalog:interact') && (
          <NButton
            size="tiny"
            quaternary
            type={row.favorited ? 'warning' : 'default'}
            loading={Boolean(favLoadingMap.value[String(row.resourceId)])}
            onClick={e => handleToggleFavorite(row, e)}
          >
            {row.favorited ? '已收藏' : '收藏'}
          </NButton>
        )}
      </div>
    )
  }
]);

watch(categoryPerspective, () => {
  loadCategoryTree();
});

onMounted(async () => {
  await Promise.allSettled([loadCategoryTree(), loadMarketplace()]);
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-16px p-16px">
    <!-- Apple HIG Sticky Translucent Spotlight Search & Scope Bar -->
    <div
      class="sticky top-0 z-10 rounded-16px border border-slate-200/80 bg-white/88 px-18px py-14px shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-[#171a21]/88"
    >
      <div class="flex flex-wrap items-center justify-between gap-12px">
        <div class="flex items-center gap-12px">
          <div>
            <div class="flex flex-wrap items-center gap-8px">
              <h1 class="text-20px font-700 tracking-tight text-slate-900 dark:text-slate-100">数据资源超市</h1>
              <span
                class="rounded-full bg-slate-100 px-9px py-2px text-12px font-600 text-slate-600 tabular-nums dark:bg-white/8 dark:text-slate-300"
              >
                {{ total }} 项可用资源
              </span>
              <span
                v-if="subjectProfile"
                class="inline-flex items-center gap-5px rounded-full border px-9px py-2px text-11.5px font-500 tabular-nums"
                :class="
                  !subjectProfile.effectiveNow
                    ? 'border-rose-300/80 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                    : subjectProfile.vendorRestricted
                      ? 'border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                      : 'border-primary/25 bg-primary/8 text-primary dark:border-primary/35 dark:bg-primary/15'
                "
              >
                <span
                  class="h-6px w-6px rounded-full"
                  :class="
                    !subjectProfile.effectiveNow
                      ? 'bg-rose-500'
                      : subjectProfile.vendorRestricted
                        ? 'bg-amber-500'
                        : 'bg-primary'
                  "
                />
                {{ formatSubjectProfileLabel(subjectProfile) }}
              </span>
            </div>
            <p class="mt-2px text-12px text-slate-500 dark:text-slate-400">
              面向业务实战的统一数据资源发现门户 · 仅展示经标准化核验并上架启用的目录资产
            </p>
          </div>
        </div>

        <div class="flex flex-1 flex-wrap items-center justify-end gap-10px">
          <div class="min-w-280px max-w-520px flex-1">
            <NInput
              v-model:value="query.keyword"
              round
              clearable
              size="medium"
              placeholder="搜索资源名称、统一标识符、目录编号、物理表名或字段名称..."
              @keyup.enter="triggerSearch"
              @clear="triggerSearch"
            >
              <template #prefix>
                <span class="i-carbon-search text-15px text-slate-400" />
              </template>
            </NInput>
          </div>
          <NButton type="primary" round @click="triggerSearch">检索资源</NButton>
          <NButton secondary round @click="openMyAppliesDrawer">我的申请</NButton>
          <NButton v-if="hasAuth('governance:catalog:edit')" secondary round @click="goWorkbench">编目工作台</NButton>
        </div>
      </div>

      <!-- Scope & View Controls Row -->
      <div
        class="mt-12px flex flex-wrap items-center justify-between gap-10px border-t border-slate-200/70 pt-10px dark:border-white/8"
      >
        <div class="flex flex-wrap items-center gap-8px">
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-6px rounded-8px border px-10px py-4px text-12px font-500 transition-colors"
            :class="
              sidebarVisible
                ? 'border-primary/30 bg-primary/8 text-primary'
                : 'border-slate-200 bg-transparent text-slate-600 hover:bg-slate-100 dark:border-white/12 dark:text-slate-300 dark:hover:bg-white/6'
            "
            @click="sidebarVisible = !sidebarVisible"
          >
            <span class="i-carbon-side-panel-open text-14px" />
            <span>{{ sidebarVisible ? '收起筛选栏' : '展开筛选栏' }}</span>
          </button>

          <template v-if="activeFilterChips.length">
            <span class="h-14px w-1px bg-slate-200 dark:bg-white/12" />
            <span
              v-for="chip in activeFilterChips"
              :key="chip.key"
              class="inline-flex items-center gap-5px rounded-full border border-primary/25 bg-primary/8 px-10px py-3px text-12px font-500 text-primary"
            >
              <span>{{ chip.label }}</span>
              <button
                type="button"
                class="ml-2px inline-flex h-15px w-15px cursor-pointer items-center justify-center rounded-full hover:bg-primary/15"
                :aria-label="`清除${chip.label}`"
                @click="chip.clear()"
              >
                ×
              </button>
            </span>
            <button
              type="button"
              class="cursor-pointer text-12px font-500 text-slate-500 hover:text-primary dark:text-slate-400"
              @click="handleResetAll"
            >
              清空全部
            </button>
          </template>
          <span v-else class="text-12px text-slate-400">支持按分类目录树与左侧实时分面组合筛选</span>
        </div>

        <div class="flex flex-wrap items-center gap-10px">
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-5px rounded-8px border px-10px py-4px text-12px font-500 transition-colors"
            :class="
              query.onlyFavorite
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-white/12 dark:text-slate-300 dark:hover:bg-white/6'
            "
            @click="
              query.onlyFavorite = !query.onlyFavorite;
              triggerSearch();
            "
          >
            <span :class="query.onlyFavorite ? 'i-carbon-star-filled text-amber-500' : 'i-carbon-star'" />
            <span>仅看收藏</span>
          </button>

          <!-- Apple Segmented Sort Control -->
          <div class="inline-flex rounded-9px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
            <button
              v-for="opt in sortOptions"
              :key="opt.value"
              type="button"
              class="cursor-pointer rounded-7px px-10px py-3px text-12px font-500 transition-all"
              :class="
                query.sortBy === opt.value
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              "
              @click="
                query.sortBy = opt.value;
                triggerSearch();
              "
            >
              {{ opt.label }}
            </button>
          </div>

          <!-- View Switcher -->
          <div class="inline-flex rounded-9px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-4px rounded-7px px-9px py-3px text-12px font-500 transition-all"
              :class="
                viewMode === 'card'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              "
              @click="viewMode = 'card'"
            >
              <span class="i-carbon-grid text-13px" />
              <span>卡片</span>
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-4px rounded-7px px-9px py-3px text-12px font-500 transition-all"
              :class="
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              "
              @click="viewMode = 'table'"
            >
              <span class="i-carbon-list text-13px" />
              <span>列表</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Split View: Faceted Apple Sidebar + Resource Showcase -->
    <div class="flex flex-1 items-start gap-16px">
      <!-- Left Collapsible Sidebar -->
      <aside
        v-show="sidebarVisible"
        class="w-268px shrink-0 rounded-14px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#171a21]"
      >
        <!-- Multi-Perspective Category Tree -->
        <div>
          <div class="mb-8px flex items-center justify-between">
            <span class="text-12px font-600 tracking-wide text-slate-500 dark:text-slate-400">多视角分类目录</span>
            <button
              v-if="query.categoryId"
              type="button"
              class="cursor-pointer text-12px text-primary hover:underline"
              @click="
                query.categoryId = null;
                selectedCategoryName = '';
                triggerSearch();
              "
            >
              全部
            </button>
          </div>

          <div class="mb-10px grid grid-cols-3 rounded-8px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
            <button
              v-for="p in perspectiveOptions"
              :key="p.value"
              type="button"
              class="cursor-pointer rounded-6px py-4px text-center text-12px font-500 transition-all"
              :class="
                categoryPerspective === p.value
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              "
              @click="categoryPerspective = p.value"
            >
              {{ p.label }}
            </button>
          </div>

          <div class="max-h-240px overflow-y-auto pr-4px">
            <NTree
              v-if="treeOptions.length"
              block-line
              selectable
              :data="treeOptions"
              :selected-keys="selectedTreeKeys"
              :default-expand-all="false"
              @update:selected-keys="handleTreeSelect"
            />
            <div v-else class="py-16px text-center text-12px text-slate-400">当前视角暂无分类节点</div>
          </div>
        </div>

        <!-- Real-Time Facet Buckets -->
        <div
          v-for="group in facetGroups"
          :key="group.key"
          class="mt-14px border-t border-slate-200/70 pt-12px dark:border-white/8"
        >
          <div class="mb-6px flex items-center justify-between">
            <span class="text-12px font-600 tracking-wide text-slate-500 dark:text-slate-400">{{ group.title }}</span>
            <button
              v-if="query[group.queryField]"
              type="button"
              class="cursor-pointer text-11px text-primary hover:underline"
              @click="
                query[group.queryField] = null;
                triggerSearch();
              "
            >
              不限
            </button>
          </div>
          <div v-if="(facets[group.key] || []).length" class="flex flex-col gap-3px">
            <button
              v-for="bucket in facets[group.key]"
              :key="bucket.value"
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rounded-8px px-9px py-5px text-left text-13px transition-colors"
              :class="
                isFacetSelected(group.queryField, bucket.value)
                  ? 'bg-primary/10 font-600 text-primary'
                  : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/[0.05]'
              "
              @click="toggleFacet(group.queryField, bucket.value)"
            >
              <span class="truncate">{{ bucket.label }}</span>
              <span
                class="ml-8px shrink-0 rounded-full px-7px py-1px text-11px font-600 tabular-nums"
                :class="
                  isFacetSelected(group.queryField, bucket.value)
                    ? 'bg-primary/15 text-primary'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/8 dark:text-slate-400'
                "
              >
                {{ bucket.count }}
              </span>
            </button>
          </div>
          <div v-else class="px-6px py-4px text-12px text-slate-400">当前结果无此分面数据</div>
        </div>
      </aside>

      <!-- Main Results Canvas -->
      <main class="min-w-0 flex-1 flex flex-col gap-14px">
        <NSpin :show="loading">
          <!-- Serene Apple Empty State -->
          <div
            v-if="!loading && !rows.length"
            class="flex flex-col items-center justify-center rounded-16px border border-slate-200/80 bg-white px-24px py-64px text-center dark:border-white/10 dark:bg-[#171a21]"
          >
            <div
              class="mb-14px flex h-52px w-52px items-center justify-center rounded-14px bg-[#f5f6f8] dark:bg-white/[0.06]"
            >
              <span class="i-carbon-catalog text-26px text-slate-400" />
            </div>
            <div class="text-16px font-600 text-slate-900 dark:text-slate-100">
              {{ activeFilterChips.length || query.keyword ? '未找到匹配的数据资源' : '资源超市暂无已上架目录' }}
            </div>
            <p class="mt-6px max-w-420px text-13px leading-relaxed text-slate-500 dark:text-slate-400">
              {{
                activeFilterChips.length || query.keyword
                  ? '可尝试放宽关键词或清除部分左侧分面筛选条件后重新检索。'
                  : '在编目工作台对活跃物理表执行一键预编目，并完成审核上架后，数据资源将自动呈现在此供全警发现与申请。'
              }}
            </p>
            <div class="mt-18px flex items-center gap-10px">
              <NButton v-if="activeFilterChips.length || query.keyword" secondary round @click="handleResetAll">
                清空筛选条件
              </NButton>
              <NButton v-if="hasAuth('governance:catalog:edit')" type="primary" round @click="goWorkbench">
                前往编目工作台
              </NButton>
            </div>
          </div>

          <!-- Card Grid View -->
          <div v-else-if="viewMode === 'card'" class="grid grid-cols-1 gap-14px xl:grid-cols-2 2xl:grid-cols-3">
            <article
              v-for="item in rows"
              :key="String(item.resourceId)"
              class="group flex cursor-pointer flex-col justify-between gap-12px rounded-14px border border-slate-200/80 bg-white p-16px transition-all duration-150 hover:border-primary/45 hover:shadow-md dark:border-white/10 dark:bg-[#171a21] dark:hover:border-primary/50"
              @click="openDetail(item)"
            >
              <div>
                <!-- Header row -->
                <div class="flex items-start justify-between gap-10px">
                  <div class="min-w-0 flex-1">
                    <div class="mb-6px flex flex-wrap items-center gap-6px">
                      <span
                        class="inline-flex items-center gap-5px rounded-full border px-8px py-1px text-11px font-600"
                        :class="certMeta(item.certLevel).badgeClass"
                      >
                        <span class="h-5px w-5px rounded-full" :class="certMeta(item.certLevel).dotClass" />
                        {{ certMeta(item.certLevel).label }}
                      </span>
                      <span
                        v-if="item.upstreamDriftFlag === '1'"
                        class="inline-flex items-center gap-4px rounded-full bg-amber-50 px-7px py-1px text-11px font-600 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                      >
                        <span class="i-carbon-warning-alt text-12px" />
                        结构漂移
                      </span>
                    </div>
                    <h2
                      class="truncate text-15px font-600 text-slate-900 transition-colors group-hover:text-primary dark:text-slate-100"
                      :title="item.resourceName"
                    >
                      {{ item.resourceName }}
                    </h2>
                    <div class="mt-3px truncate text-12px font-mono text-slate-500 dark:text-slate-400">
                      {{ item.resourceBsf }}
                    </div>
                  </div>

                  <div class="flex shrink-0 items-center gap-6px">
                    <span
                      class="inline-flex items-center rounded-full border px-9px py-2px text-12px font-700 tabular-nums"
                      :class="trustBadgeClass(item.trustScore || 0)"
                      title="目录综合可信度评分"
                    >
                      {{ item.trustScore ?? 0 }}分
                    </span>
                    <button
                      v-if="hasAuth('governance:catalog:interact')"
                      type="button"
                      class="inline-flex h-28px w-28px cursor-pointer items-center justify-center rounded-full border border-slate-200/80 text-slate-500 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-600 dark:border-white/12 dark:text-slate-400 dark:hover:bg-amber-500/15"
                      :class="item.favorited ? 'border-amber-300 bg-amber-50 text-amber-500 dark:bg-amber-500/15' : ''"
                      :title="item.favorited ? '取消收藏' : '收藏此资源'"
                      @click="handleToggleFavorite(item, $event)"
                    >
                      <span :class="item.favorited ? 'i-carbon-star-filled text-14px' : 'i-carbon-star text-14px'" />
                    </button>
                  </div>
                </div>

                <!-- Summary description -->
                <p class="mt-10px line-clamp-2 min-h-38px text-13px leading-relaxed text-slate-600 dark:text-slate-300">
                  {{ item.resourceDesc || '暂无资源摘要说明，点击查看完整数据项契约与脱敏样例。' }}
                </p>

                <!-- Governance semantic pill strip (dot + text, accessible) -->
                <div class="mt-12px flex flex-wrap items-center gap-8px">
                  <span
                    class="inline-flex items-center gap-5px rounded-7px bg-[#f5f6f8] px-8px py-3px text-12px font-600 dark:bg-white/[0.05]"
                    :style="{ color: item.levelColor || undefined }"
                  >
                    <span class="h-6px w-6px rounded-full" :style="{ backgroundColor: item.levelColor || '#94a3b8' }" />
                    {{ item.levelCode ? `${item.levelCode} ${item.levelName}` : '未定级' }}
                  </span>

                  <span
                    class="inline-flex items-center gap-5px rounded-7px bg-[#f5f6f8] px-8px py-3px text-12px font-500 text-slate-700 dark:bg-white/[0.05] dark:text-slate-300"
                  >
                    <span
                      class="h-6px w-6px rounded-full"
                      :style="{ backgroundColor: shareMeta(item.shareType).color }"
                    />
                    {{ shareMeta(item.shareType).label }}
                  </span>

                  <DictTag
                    v-if="item.orgL1Code"
                    size="small"
                    :bordered="false"
                    :value="item.orgL1Code"
                    dict-code="gov_catalog_org_l1"
                  />

                  <span
                    v-if="accessHintMeta(item.accessHint)"
                    class="inline-flex items-center rounded-7px border px-8px py-2px text-11.5px font-500"
                    :class="accessHintMeta(item.accessHint)?.cls"
                    :title="item.accessHintReason || ''"
                  >
                    {{ accessHintMeta(item.accessHint)?.label }}
                  </span>
                </div>
              </div>

              <!-- Card Footer Metadata -->
              <div
                class="flex items-center justify-between gap-10px border-t border-slate-200/70 pt-10px text-12px text-slate-500 dark:border-white/8 dark:text-slate-400"
              >
                <div class="min-w-0 truncate">
                  <span class="font-500 text-slate-700 dark:text-slate-300">
                    {{ item.ownerOrgName || '未标注机构' }}
                  </span>
                  <span v-if="item.tableName" class="ml-6px font-mono text-slate-400">· {{ item.tableName }}</span>
                </div>
                <div class="flex shrink-0 items-center gap-10px tabular-nums">
                  <span title="有效数据项数">{{ item.validItemCount || 0 }} 项</span>
                  <span class="inline-flex items-center gap-3px" title="累计浏览">
                    <span class="i-carbon-view text-13px" />
                    {{ item.viewCount || 0 }}
                  </span>
                  <span class="inline-flex items-center gap-3px" title="累计收藏">
                    <span class="i-carbon-star text-13px" />
                    {{ item.favCount || 0 }}
                  </span>
                </div>
              </div>
            </article>
          </div>

          <!-- Table View -->
          <div
            v-else
            class="overflow-hidden rounded-14px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#171a21]"
          >
            <NDataTable
              :columns="tableColumns"
              :data="rows"
              :row-key="row => String(row.resourceId)"
              :bordered="false"
              :scroll-x="1100"
              size="small"
            />
          </div>
        </NSpin>

        <!-- Pagination -->
        <div v-if="total > 0" class="flex items-center justify-between px-4px">
          <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">共 {{ total }} 项已上架数据资源</span>
          <NPagination
            v-model:page="pagination.pageNum"
            v-model:page-size="pagination.pageSize"
            :item-count="total"
            :page-sizes="[12, 24, 48]"
            show-size-picker
            @update:page="loadMarketplace"
            @update:page-size="
              pagination.pageNum = 1;
              loadMarketplace();
            "
          />
        </div>
      </main>
    </div>

    <!-- Panoramic Asset Inspector Drawer -->
    <CatalogResourceDetailDrawer
      v-model:visible="detailVisible"
      :resource-id="activeResourceId"
      :track-view="true"
      @updated="loadMarketplace"
    />

    <!-- My Share Applies Drawer -->
    <NDrawer v-model:show="myAppliesVisible" :width="640" placement="right" class="max-w-92vw">
      <NDrawerContent title="我的共享使用申请" :native-scrollbar="false" closable>
        <div class="mb-14px flex items-center justify-between gap-10px">
          <div class="inline-flex rounded-9px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
            <button
              v-for="st in [
                { value: 'ALL', label: '全部' },
                { value: 'PENDING', label: '待审批' },
                { value: 'APPROVED', label: '已授权' },
                { value: 'REJECTED', label: '已驳回' }
              ]"
              :key="st.value"
              type="button"
              class="cursor-pointer rounded-7px px-10px py-4px text-12px font-500 transition-all"
              :class="
                myAppliesStatus === st.value
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              "
              @click="
                myAppliesStatus = st.value;
                loadMyApplies();
              "
            >
              {{ st.label }}
            </button>
          </div>
          <NButton size="tiny" quaternary @click="loadMyApplies">刷新</NButton>
        </div>

        <NSpin :show="myAppliesLoading">
          <div v-if="!myAppliesLoading && !myApplies.length" class="py-48px text-center text-13px text-slate-400">
            暂无共享使用申请记录，可在任意已上架资源详情页发起申请
          </div>
          <div v-else class="flex flex-col gap-10px">
            <div
              v-for="ap in myApplies"
              :key="String(ap.applyId)"
              class="rounded-12px border border-slate-200/80 bg-[#f5f6f8]/60 p-12px dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div class="flex items-start justify-between gap-8px">
                <div class="min-w-0 flex-1">
                  <div class="truncate text-14px font-600 text-slate-900 dark:text-slate-100">
                    {{ ap.resourceName }}
                  </div>
                  <div class="mt-2px text-12px font-mono text-slate-500 dark:text-slate-400">
                    {{ ap.applyNo }} · {{ ap.resourceBsf }}
                  </div>
                </div>
                <span
                  class="inline-flex shrink-0 items-center gap-5px text-12px font-600"
                  :style="{ color: applyStatusMeta(ap.applyStatus).color }"
                >
                  <span
                    class="h-6px w-6px rounded-full"
                    :style="{ backgroundColor: applyStatusMeta(ap.applyStatus).color }"
                  />
                  {{ applyStatusMeta(ap.applyStatus).label }}
                </span>
              </div>

              <div class="mt-8px flex flex-wrap items-center gap-10px text-12px text-slate-600 dark:text-slate-300">
                <span>通道：{{ channelLabel(ap.accessChannel) }}</span>
                <span v-if="ap.expireDate" class="tabular-nums">有效期至：{{ ap.expireDate }}</span>
                <span class="tabular-nums text-slate-400">{{ ap.createTime }}</span>
              </div>

              <div class="mt-6px text-12px text-slate-600 dark:text-slate-300">
                <span class="text-slate-400">使用场景：</span>
                {{ ap.applyScene }}
              </div>
              <div
                v-if="ap.reviewComment"
                class="mt-6px rounded-8px bg-white px-10px py-6px text-12px text-slate-700 dark:bg-white/[0.05] dark:text-slate-200"
              >
                <span class="font-600 text-slate-500">审批意见（{{ ap.reviewerName || '-' }}）：</span>
                {{ ap.reviewComment }}
              </div>

              <div v-if="ap.applyStatus === 'PENDING'" class="mt-8px flex justify-end">
                <NPopconfirm @positive-click="handleWithdrawMyApply(ap.applyId)">
                  <template #trigger>
                    <NButton size="tiny" quaternary type="warning">撤回申请</NButton>
                  </template>
                  确认撤回该共享使用申请单？
                </NPopconfirm>
              </div>
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
