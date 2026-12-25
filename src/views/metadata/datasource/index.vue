<script setup lang="tsx">
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDropdown, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption, InputInst } from 'naive-ui';
import IconCarbonCheckmark from '~icons/carbon/checkmark';
import IconCarbonCopy from '~icons/carbon/copy';
import IconCarbonEdit from '~icons/carbon/edit';
import IconCarbonMisuseOutline from '~icons/carbon/misuse-outline';
import IconCarbonOverflowMenuHorizontal from '~icons/carbon/overflow-menu-horizontal';
import IconCarbonPauseOutline from '~icons/carbon/pause-outline';
import IconCarbonPlayOutline from '~icons/carbon/play-outline';
import IconCarbonPlug from '~icons/carbon/plug';
import IconCarbonTime from '~icons/carbon/time';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
import IconCarbonView from '~icons/carbon/view';
import IconCarbonWarningAlt from '~icons/carbon/warning-alt';
import {
  fetchBatchDeleteDatasource,
  fetchChangeDatasourceStatus,
  fetchGetDatasourceCategoryTree,
  fetchGetDatasourceList,
  fetchGetDatasourceStats,
  fetchGetDatasourceTypes,
  fetchInspectDatasourceReferences,
  fetchListDatasourceRecycleBin,
  fetchListOrphanTableAudit,
  fetchProbeAllDatasources,
  fetchRestoreDatasource,
  fetchTestDatasourceConnection
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { getOrgCategoryColorStyle } from '@/hooks/business/org-category';
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '../components/datasource-type-icon.vue';
import SyncScheduleDrawer from '../explorer/modules/sync-schedule-drawer.vue';
import CategoryTreePanel from './modules/category-tree-panel.vue';
import DatasourceDetailDrawer from './modules/datasource-detail-drawer.vue';
import DatasourceWizardDrawer from './modules/datasource-wizard-drawer.vue';

defineOptions({
  name: 'MetadataDatasource'
});

useDict('meta_connect_status');
useDict('meta_ga_source_type');
useDict('meta_ga_acquire_mode');
useDict('sys_normal_disable');

const router = useRouter();
const { hasAuth } = useAuth();
const themeStore = useThemeStore();
const { options: sourceCategoryOptions } = useDict('meta_source_category');

const VIEW_MODE_STORAGE_KEY = 'tianshu:meta-datasource:view-mode';

function readSavedViewMode(): 'table' | 'card' {
  try {
    const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (saved === 'card' || saved === 'table') return saved;
  } catch {}
  return 'table';
}

const loading = ref(false);
const catLoading = ref(false);
const catLoadError = ref('');
const viewMode = ref<'card' | 'table'>(readSavedViewMode());
const sidebarCollapsed = ref(false);
const mobileSidebarVisible = ref(false);
const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
const testingIds = ref<Set<string>>(new Set());
const probingAll = ref(false);
const copiedDsId = ref<string | null>(null);
let searchTimer: number | null = null;
let autoRefreshTimer: number | null = null;
let lastSilentRefreshAt = 0;

const typeMetas = ref<Api.Metadata.DatasourceTypeMeta[]>([]);
const categories = ref<Api.Metadata.DatasourceCategory[]>([]);
const stats = ref<Api.Metadata.DatasourceStats>({
  totalCount: 0,
  onlineCount: 0,
  offlineCount: 0,
  untestedCount: 0,
  disabledCount: 0,
  avgGaCompleteness: 0,
  totalTableCount: 0,
  categoryDistribution: {},
  typeDistribution: {}
});
const rows = ref<Api.Metadata.Datasource[]>([]);
const total = ref(0);

const searchParams = ref<Api.Metadata.DatasourceSearchParams>({
  pageNum: 1,
  pageSize: 12,
  categoryId: null,
  sourceCategory: null,
  dsType: null,
  connectStatus: null,
  status: null,
  keyword: ''
});

const wizardVisible = ref(false);
const wizardType = ref<NaiveUI.TableOperateType>('add');
const editingDsId = ref<CommonType.IdType | null>(null);

const detailVisible = ref(false);
const detailDsId = ref<CommonType.IdType | null>(null);

const syncDrawerVisible = ref(false);
const syncDrawerDs = ref<Api.Metadata.Datasource | null>(null);
const deleteModalVisible = ref(false);

const ENGINE_SHORT_MAP: Record<string, string> = {
  postgresql: 'PGSQL',
  postgres: 'PGSQL',
  dm: 'DM8',
  dameng: 'DM8',
  kingbase: 'KINGBASE',
  oracle: 'ORACLE',
  mysql: 'MYSQL',
  doris: 'DORIS',
  clickhouse: 'CK',
  opensearch: 'SEARCH',
  elasticsearch: 'ES',
  kafka: 'KAFKA',
  s3: 'S3/OBJ',
  minio: 'S3/OBJ',
  mongodb: 'MONGO'
};

function getEngineShortLabel(dsType?: string): string {
  const key = (dsType || '').toLowerCase();
  return ENGINE_SHORT_MAP[key] || (dsType || 'DB').toUpperCase().slice(0, 8);
}

const activeTypeCount = computed(
  () => Object.values(stats.value.typeDistribution || {}).filter(count => count > 0).length
);

const dsTypeFilterOptions = computed(() =>
  typeMetas.value
    .filter(t => t.supported)
    .map(t => ({
      label: t.displayName,
      value: t.dsType
    }))
);

const previewEngineTypes = computed(() => {
  const supported = typeMetas.value.filter(t => t.supported).map(t => t.dsType);
  return supported.length > 0 ? supported.slice(0, 5) : ['postgresql', 'mysql', 'dm', 'kingbase', 'doris'];
});

const sourceCategoryFacets = computed(() => {
  const fallback = [
    { label: '数据库', value: 'DATABASE' },
    { label: '搜索引擎', value: 'SEARCH' },
    { label: '消息队列', value: 'MESSAGING' },
    { label: '对象存储', value: 'STORAGE' },
    { label: 'NoSQL', value: 'NOSQL' }
  ];
  const base = sourceCategoryOptions.value.length > 0 ? sourceCategoryOptions.value : fallback;
  return base.map(opt => ({
    label: opt.label,
    value: opt.value,
    count: stats.value.categoryDistribution?.[opt.value] || 0
  }));
});

const selectedCategoryName = computed(() => {
  if (!searchParams.value.categoryId) return '全部数据源';
  const target = String(searchParams.value.categoryId);
  const findName = (list: Api.Metadata.DatasourceCategory[]): string => {
    for (const item of list) {
      if (String(item.categoryId) === target) return item.categoryName;
      if (item.children?.length) {
        const hit = findName(item.children);
        if (hit) return hit;
      }
    }
    return '';
  };
  return findName(categories.value) || '全部数据源';
});

const selectedSourceCategoryLabel = computed(() => {
  if (!searchParams.value.sourceCategory) return '';
  return (
    sourceCategoryFacets.value.find(f => f.value === searchParams.value.sourceCategory)?.label ||
    searchParams.value.sourceCategory
  );
});

const selectedDsTypeLabel = computed(() => {
  if (!searchParams.value.dsType) return '';
  return (
    dsTypeFilterOptions.value.find(opt => opt.value === searchParams.value.dsType)?.label || searchParams.value.dsType
  );
});

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.sourceCategory) count += 1;
  if (searchParams.value.dsType) count += 1;
  return count;
});

const hasActiveFilters = computed(() =>
  Boolean(
    searchParams.value.keyword?.trim() ||
      searchParams.value.dsType ||
      searchParams.value.sourceCategory ||
      searchParams.value.connectStatus ||
      searchParams.value.status ||
      searchParams.value.categoryId
  )
);

const showGhostAddCard = computed(
  () =>
    hasAuth('metadata:datasource:add') &&
    searchParams.value.pageNum === 1 &&
    !hasActiveFilters.value &&
    rows.value.length > 0 &&
    rows.value.length <= 2
);

type HealthPillTone = 'all' | 'ok' | 'warn' | 'err' | 'muted';

interface HealthPillItem {
  label: string;
  connectStatus: Api.Metadata.ConnectStatus | null;
  status: Api.Common.EnableStatus | null;
  count: number;
  tone: HealthPillTone;
}

const statusPills = computed<HealthPillItem[]>(() => [
  { label: '全部', connectStatus: null, status: null, count: stats.value.totalCount, tone: 'all' },
  { label: '在线', connectStatus: '1', status: null, count: stats.value.onlineCount, tone: 'ok' },
  { label: '待检测', connectStatus: '0', status: null, count: stats.value.untestedCount, tone: 'warn' },
  { label: '离线', connectStatus: '2', status: null, count: stats.value.offlineCount, tone: 'err' },
  { label: '已停用', connectStatus: null, status: '1', count: stats.value.disabledCount || 0, tone: 'muted' }
]);

/** 仅展示核心状态与非零态，消除“待检测 0 / 已停用 0”空占位噪音 */
const visibleStatusPills = computed<HealthPillItem[]>(() =>
  statusPills.value.filter(
    pill => pill.tone === 'all' || pill.tone === 'ok' || pill.tone === 'err' || pill.count > 0 || isHealthPillActive(pill)
  )
);

function isHealthPillActive(pill: HealthPillItem) {
  return (searchParams.value.connectStatus ?? null) === pill.connectStatus && (searchParams.value.status ?? null) === pill.status;
}

function getCategoryDisplayName(row: Api.Metadata.Datasource) {
  if (row.orgScopeMode === 'MULTI') return '综合数仓（多库）';
  return row.categoryName || row.categoryCode || '未归类';
}

function getCategoryDotColor(row: Api.Metadata.Datasource) {
  if (row.orgScopeMode === 'MULTI') return getOrgCategoryColorStyle('cyan').dot;
  return getOrgCategoryColorStyle(row.categoryColorToken || 'slate').dot;
}

type StatusKind = 'disabled' | 'online' | 'offline' | 'untested';

function getStatusMeta(item: Api.Metadata.Datasource): {
  kind: StatusKind;
  label: string;
  colorCls: string;
} {
  if (item.status === '1') {
    return {
      kind: 'disabled',
      label: '已停用',
      colorCls: 'text-[var(--ds-ink-tertiary)]'
    };
  }
  if (item.connectStatus === '1') {
    return {
      kind: 'online',
      label: '在线',
      colorCls: 'text-[var(--ds-ok)]'
    };
  }
  if (item.connectStatus === '2') {
    return {
      kind: 'offline',
      label: '离线',
      colorCls: 'text-[var(--ds-err)]'
    };
  }
  return {
    kind: 'untested',
    label: '待检测',
    colorCls: 'text-[var(--ds-warn)]'
  };
}

function getSyncMeta(item: Api.Metadata.Datasource): {
  text: string;
  toneCls: string;
  scheduled: boolean;
} {
  const scheduled = item.syncEnabled === '1';
  if (!item.lastSyncTime) {
    return {
      text: scheduled ? '已开定时 · 待首采' : '未同步',
      toneCls: 'text-[var(--ds-ink-tertiary)]',
      scheduled
    };
  }
  const shortTime = formatShortTime(item.lastSyncTime);
  if (item.lastSyncStatus === 'FAILED') {
    return { text: `同步失败 · ${shortTime}`, toneCls: 'text-[var(--ds-err)]', scheduled };
  }
  if (item.lastSyncStatus === 'PARTIAL_SUCCESS') {
    return { text: `部分成功 · ${shortTime}`, toneCls: 'text-[var(--ds-warn)]', scheduled };
  }
  if (item.lastSyncStatus === 'RUNNING') {
    return { text: '同步中…', toneCls: 'text-[var(--ds-accent)]', scheduled };
  }
  return { text: `同步 ${shortTime}`, toneCls: 'text-[var(--ds-ink-tertiary)]', scheduled };
}

function getOwnershipLabel(item: Api.Metadata.Datasource): string {
  return item.appName || item.ownerOrgName || item.manageOrgName || '';
}

function getOnlineLatencyLabel(item: Api.Metadata.Datasource): string {
  if (getStatusMeta(item).kind !== 'online') return '';
  if (item.lastProbeLatencyMs === undefined || item.lastProbeLatencyMs === null) return '';
  return `${item.lastProbeLatencyMs}ms`;
}

function formatShortTime(raw?: string) {
  if (!raw) return '—';
  if (raw.length >= 16) return raw.slice(5, 16);
  return raw;
}

async function loadMetaContext() {
  catLoading.value = true;
  catLoadError.value = '';
  try {
    const [typeRes, catRes, statsRes] = await Promise.all([
      fetchGetDatasourceTypes(),
      fetchGetDatasourceCategoryTree(),
      fetchGetDatasourceStats()
    ]);
    if (!typeRes.error && typeRes.data) typeMetas.value = typeRes.data;
    if (!catRes.error && catRes.data) {
      categories.value = catRes.data;
    } else if (catRes.error) {
      catLoadError.value = catRes.error.response?.data?.msg || '分类树加载失败，请点击重试';
    }
    if (!statsRes.error && statsRes.data) stats.value = statsRes.data;
  } finally {
    catLoading.value = false;
  }
}

async function loadList(silent = false) {
  if (!silent) {
    loading.value = true;
  }
  try {
    const { data, error } = await fetchGetDatasourceList(searchParams.value);
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    if (!silent) {
      loading.value = false;
    }
  }
}

async function refreshAll() {
  await Promise.all([loadMetaContext(), loadList()]);
}

async function silentRefreshStatus() {
  if (
    document.hidden ||
    loading.value ||
    probingAll.value ||
    wizardVisible.value ||
    detailVisible.value ||
    deleteModalVisible.value
  ) {
    return;
  }
  lastSilentRefreshAt = Date.now();
  const [statsRes] = await Promise.all([fetchGetDatasourceStats(), loadList(true)]);
  if (!statsRes.error && statsRes.data) {
    stats.value = statsRes.data;
  }
}

function handleVisibilityRefresh() {
  if (!document.hidden && Date.now() - lastSilentRefreshAt >= 30_000) {
    silentRefreshStatus();
  }
}

async function handleProbeAll() {
  probingAll.value = true;
  try {
    const { data, error } = await fetchProbeAllDatasources();
    if (!error && data) {
      const msg = `全量探活完成：在线 ${data.online} / 离线 ${data.offline}（耗时 ${data.durationMs}ms）`;
      window.$message?.[data.offline > 0 ? 'warning' : 'success'](msg);
      await refreshAll();
    }
  } finally {
    probingAll.value = false;
  }
}

function handleSearch() {
  searchParams.value.pageNum = 1;
  loadList();
}

function handleKeywordInput() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
  }
  searchTimer = window.setTimeout(() => {
    handleSearch();
  }, 300);
}

function handleSelectHealthPill(pill: HealthPillItem) {
  searchParams.value.connectStatus = pill.connectStatus;
  searchParams.value.status = pill.status;
  handleSearch();
}

function toggleSourceCategory(code: string) {
  const typed = code as Api.Metadata.SourceCategory;
  searchParams.value.sourceCategory = searchParams.value.sourceCategory === typed ? null : typed;
  handleSearch();
}

function clearPopoverFilters() {
  searchParams.value.sourceCategory = null;
  searchParams.value.dsType = null;
  handleSearch();
}

function handleReset() {
  searchParams.value = {
    pageNum: 1,
    pageSize: searchParams.value.pageSize,
    categoryId: null,
    sourceCategory: null,
    dsType: null,
    connectStatus: null,
    status: null,
    keyword: ''
  };
  loadList();
}

function handleAdd() {
  wizardType.value = 'add';
  editingDsId.value = null;
  wizardVisible.value = true;
}

function handleEdit(row: Api.Metadata.Datasource) {
  wizardType.value = 'edit';
  editingDsId.value = row.dsId;
  wizardVisible.value = true;
}

function handleDetail(row: Api.Metadata.Datasource) {
  detailDsId.value = row.dsId;
  detailVisible.value = true;
}

function handleOpenSyncSchedule(row: Api.Metadata.Datasource) {
  syncDrawerDs.value = row;
  syncDrawerVisible.value = true;
}

function handleOpenExplorer(row: Api.Metadata.Datasource) {
  router.push({
    path: '/metadata/explorer',
    query: { dsId: String(row.dsId) }
  });
}

async function handleCopyConn(row: Api.Metadata.Datasource) {
  if (!row.connSummary) return;
  try {
    await navigator.clipboard.writeText(row.connSummary);
    copiedDsId.value = String(row.dsId);
    window.$message?.success('已复制连接地址');
    window.setTimeout(() => {
      if (copiedDsId.value === String(row.dsId)) {
        copiedDsId.value = null;
      }
    }, 1800);
  } catch {
    window.$message?.warning('剪贴板受限，请手动复制');
  }
}

async function handleCopyDsId(row: Api.Metadata.Datasource) {
  try {
    await navigator.clipboard.writeText(String(row.dsId));
    window.$message?.success(`已复制数据源 ID：${row.dsId}`);
  } catch {
    window.$message?.warning('剪贴板受限，请手动复制');
  }
}

async function handleQuickTest(row: Api.Metadata.Datasource) {
  const key = String(row.dsId);
  testingIds.value.add(key);
  try {
    const { data, error } = await fetchTestDatasourceConnection({
      dsId: row.dsId,
      dsType: row.dsType
    });
    if (!error && data) {
      window.$message?.[data.passed ? 'success' : 'error'](`[${row.dsName}] ${data.message}`);
      await refreshAll();
    }
  } finally {
    testingIds.value.delete(key);
  }
}

async function handleToggleStatus(row: Api.Metadata.Datasource, enabled: boolean) {
  const nextStatus: Api.Common.EnableStatus = enabled ? '0' : '1';
  const { error } = await fetchChangeDatasourceStatus(row.dsId, nextStatus);
  if (!error) {
    row.status = nextStatus;
    if (syncDrawerDs.value && String(syncDrawerDs.value.dsId) === String(row.dsId)) {
      syncDrawerDs.value = { ...syncDrawerDs.value, status: nextStatus };
    }
    window.$message?.success(enabled ? '数据源已启用并恢复调度' : '数据源已停用并清理连接池');
    await refreshAll();
  }
}

// 删除前全域引用预检与二次确认防呆弹窗
const deleteRefLoading = ref(false);
const deleteSubmitting = ref(false);
const deleteTargetDs = ref<Api.Metadata.Datasource | null>(null);
const deleteRefSummary = ref<Api.Metadata.DatasourceReferenceSummary | null>(null);
const deleteConfirmNameInput = ref('');

const canConfirmForceDelete = computed(() => {
  if (!deleteTargetDs.value || !deleteRefSummary.value) return false;
  if (!deleteRefSummary.value.blocked) return true;
  return deleteConfirmNameInput.value.trim() === deleteTargetDs.value.dsName.trim();
});

// 回收站与孤儿元数据巡检抽屉
const recycleDrawerVisible = ref(false);
const recycleDrawerTab = ref<'recycle' | 'orphan'>('recycle');
const recycleLoading = ref(false);
const orphanLoading = ref(false);
const restoringDsId = ref<CommonType.IdType | null>(null);
const recycleBinList = ref<Api.Metadata.Datasource[]>([]);
const orphanAuditList = ref<Api.Metadata.OrphanTableAuditItem[]>([]);
const recycleBadgeLoaded = ref(false);

const recycleTotalBadge = computed(() =>
  recycleBadgeLoaded.value ? recycleBinList.value.length + orphanAuditList.value.length : 0
);

async function openRecycleDrawer(defaultTab: 'recycle' | 'orphan' = 'recycle') {
  recycleDrawerTab.value = defaultTab;
  recycleDrawerVisible.value = true;
  await Promise.all([loadRecycleBin(), loadOrphanAudit()]);
  recycleBadgeLoaded.value = true;
}

async function loadRecycleBin() {
  recycleLoading.value = true;
  try {
    const { data, error } = await fetchListDatasourceRecycleBin();
    if (!error && data) {
      recycleBinList.value = data;
    }
  } finally {
    recycleLoading.value = false;
  }
}

async function loadOrphanAudit() {
  orphanLoading.value = true;
  try {
    const { data, error } = await fetchListOrphanTableAudit();
    if (!error && data) {
      orphanAuditList.value = data;
    }
  } finally {
    orphanLoading.value = false;
  }
}

async function handleRestoreDatasource(row: Api.Metadata.Datasource) {
  restoringDsId.value = row.dsId;
  try {
    const { error } = await fetchRestoreDatasource(row.dsId);
    if (!error) {
      window.$message?.success(`数据源「${row.dsName}」已还原，关联元数据与血缘已恢复`);
      await Promise.all([loadRecycleBin(), loadOrphanAudit(), refreshAll()]);
    }
  } finally {
    restoringDsId.value = null;
  }
}

async function confirmDeleteDatasource(row: Api.Metadata.Datasource) {
  deleteTargetDs.value = row;
  deleteRefSummary.value = null;
  deleteConfirmNameInput.value = '';
  deleteModalVisible.value = true;
  deleteRefLoading.value = true;
  try {
    const { data, error } = await fetchInspectDatasourceReferences(row.dsId);
    if (!error && data) {
      deleteRefSummary.value = data;
    }
  } finally {
    deleteRefLoading.value = false;
  }
}

async function handleSwitchDeleteToDisable() {
  const row = deleteTargetDs.value;
  if (!row) return;
  deleteModalVisible.value = false;
  await handleToggleStatus(row, false);
}

async function handleConfirmDeleteSubmit() {
  const row = deleteTargetDs.value;
  const refSum = deleteRefSummary.value;
  if (!row || !refSum) return;
  deleteSubmitting.value = true;
  try {
    const params = refSum.blocked ? { force: true, confirmName: deleteConfirmNameInput.value.trim() } : undefined;
    const { error } = await fetchBatchDeleteDatasource([row.dsId], params);
    if (!error) {
      window.$message?.success(
        refSum.blocked
          ? `数据源「${row.dsName}」已删除并移入回收站，关联元数据与血缘已级联下线、调度已停用`
          : `数据源「${row.dsName}」已删除并移入回收站`
      );
      deleteModalVisible.value = false;
      await refreshAll();
    }
  } finally {
    deleteSubmitting.value = false;
  }
}

const canQueryDetail = computed(() => hasAuth('metadata:datasource:query'));
const canOpenSyncDrawer = computed(() => hasAuth('metadata:sync:schedule') || hasAuth('metadata:sync:execute'));
const canOpenExplorer = computed(() => hasAuth('metadata:catalog:list'));

function getRowOverflowOptions(row: Api.Metadata.Datasource): DropdownOption[] {
  const opts: DropdownOption[] = [];
  if (canQueryDetail.value) {
    opts.push({
      label: '查看资产详情',
      key: 'detail',
      icon: () => h(IconCarbonView, { class: 'text-14px' })
    });
  }
  if (canOpenSyncDrawer.value) {
    opts.push({
      label: '同步调度配置',
      key: 'schedule',
      icon: () => h(IconCarbonTime, { class: 'text-14px' })
    });
  }
  opts.push({
    label: '复制数据源 ID',
    key: 'copy-id',
    icon: () => h(IconCarbonCopy, { class: 'text-14px' })
  });
  if (hasAuth('metadata:datasource:edit')) {
    opts.push(
      {
        label: '编辑连接配置',
        key: 'edit',
        icon: () => h(IconCarbonEdit, { class: 'text-14px' })
      },
      {
        label: row.status === '1' ? '启用数据源' : '停用数据源（可逆）',
        key: 'toggle-status',
        icon: () => h(row.status === '1' ? IconCarbonPlayOutline : IconCarbonPauseOutline, { class: 'text-14px' })
      }
    );
  }
  if (hasAuth('metadata:datasource:remove')) {
    opts.push(
      { type: 'divider', key: 'd-del' },
      {
        label: '删除数据源',
        key: 'delete',
        icon: () => h(IconCarbonTrashCan, { class: 'text-14px text-[#BE123C] dark:text-[#FB7185]' }),
        props: { class: '!text-[#BE123C] dark:!text-[#FB7185]' }
      }
    );
  }
  return opts;
}

function handleMoreAction(key: string, row: Api.Metadata.Datasource) {
  if (key === 'detail') {
    handleDetail(row);
  } else if (key === 'schedule') {
    handleOpenSyncSchedule(row);
  } else if (key === 'copy-id') {
    handleCopyDsId(row);
  } else if (key === 'edit') {
    handleEdit(row);
  } else if (key === 'toggle-status') {
    handleToggleStatus(row, row.status === '1');
  } else if (key === 'delete') {
    confirmDeleteDatasource(row);
  }
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }
  e.preventDefault();
  searchInputRef.value?.focus();
}

watch(
  () => searchParams.value.categoryId,
  () => {
    searchParams.value.pageNum = 1;
    loadList();
  }
);

watch(viewMode, mode => {
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {}
});

function renderStatusBadge(row: Api.Metadata.Datasource) {
  const meta = getStatusMeta(row);
  const latencyText =
    meta.kind === 'online' && row.lastProbeLatencyMs !== undefined && row.lastProbeLatencyMs !== null
      ? `${row.lastProbeLatencyMs}ms`
      : '';
  const probeHint = row.lastTestTime ? `最近探活：${row.lastTestTime}` : '尚未执行探活检测';
  const tooltipText =
    meta.kind === 'offline' && row.lastProbeError
      ? `离线原因：${row.lastProbeError}（${probeHint}）`
      : probeHint;

  return (
    <NTooltip trigger="hover" style="max-width: 340px">
      {{
        trigger: () => (
          <span
            class={`inline-flex cursor-default items-center gap-5px text-12.5px font-500 ${meta.colorCls}`}
          >
            {meta.kind === 'online' && <span class="ds-live-dot h-6px w-6px shrink-0 rd-full bg-[var(--ds-ok-bar)]" />}
            {meta.kind === 'untested' && <IconCarbonWarningAlt class="shrink-0 text-13px" />}
            {meta.kind === 'offline' && <IconCarbonMisuseOutline class="shrink-0 text-13px" />}
            {meta.kind === 'disabled' && <IconCarbonPauseOutline class="shrink-0 text-13px" />}
            <span>{meta.label}</span>
            {latencyText && (
              <span class="text-11.5px text-[var(--ds-ink-tertiary)] font-mono tabular-nums">{latencyText}</span>
            )}
          </span>
        ),
        default: () => tooltipText
      }}
    </NTooltip>
  );
}

/** 净朗 5 列架构：撤除高噪启停蓝开关列、裸敏感级别码与重复探活时间戳，还给表格清晰焦点与呼吸感 */
const tableColumns = computed<DataTableColumns<Api.Metadata.Datasource>>(() => [
  {
    key: 'dsName',
    title: '数据源',
    minWidth: 280,
    render: row => (
      <div class="group flex items-center gap-10px">
        <DatasourceTypeIcon type={row.dsType} size={28} class={row.status === '1' ? 'opacity-55' : ''} />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-6px">
            <button
              type="button"
              disabled={!canQueryDetail.value}
              class={`ds-focus-ring inline-flex max-w-full items-center border-0 bg-transparent p-0 text-left text-13.5px text-[var(--ds-ink-primary)] font-600 transition-colors ${
                canQueryDetail.value ? 'cursor-pointer hover:text-[var(--ds-accent)]' : 'cursor-default'
              }`}
              onClick={() => canQueryDetail.value && handleDetail(row)}
            >
              <span class="truncate" title={row.dsName}>
                {row.dsName}
              </span>
            </button>
            {row.status === '1' && (
              <NTag size="tiny" bordered={false} class="shrink-0">
                已停用
              </NTag>
            )}
          </div>
          <div class="mt-3px flex items-center gap-5px">
            <span class="ds-engine-badge inline-flex shrink-0 items-center rd-4px border px-4px py-1px text-10px font-600 font-mono leading-none">
              {getEngineShortLabel(row.dsType)}
            </span>
            <span
              class="truncate text-11.5px text-[var(--ds-ink-tertiary)] font-mono"
              title={row.connSummary || '未配置连接地址'}
            >
              {row.connSummary || '未配置连接地址'}
            </span>
            {row.connSummary && (
              <button
                type="button"
                aria-label={`复制 ${row.dsName} 连接地址`}
                title="复制连接地址"
                class="ds-focus-ring h-18px w-18px inline-flex shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-[var(--ds-ink-tertiary)] opacity-0 transition-opacity group-focus-within:opacity-100 hover:bg-black/6 hover:text-[var(--ds-ink-primary)] group-hover:opacity-100 dark:hover:bg-white/10"
                onClick={() => handleCopyConn(row)}
              >
                {copiedDsId.value === String(row.dsId) ? (
                  <IconCarbonCheckmark class="text-11.5px text-[var(--ds-ok)]" />
                ) : (
                  <IconCarbonCopy class="text-11px" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  },
  {
    key: 'category',
    title: '数据组织分类',
    width: 148,
    render: row => (
      <span class="inline-flex max-w-full items-center gap-6px text-12.5px text-[var(--ds-ink-secondary)] font-500">
        <span
          class="h-6px w-6px shrink-0 rd-full"
          style={{ backgroundColor: getCategoryDotColor(row) }}
        />
        <span class="truncate" title={getCategoryDisplayName(row)}>
          {getCategoryDisplayName(row)}
        </span>
      </span>
    )
  },
  {
    key: 'ownership',
    title: '归属应用 / 单位',
    minWidth: 184,
    render: row => {
      const owner = getOwnershipLabel(row);
      if (!owner) {
        return <span class="text-12px text-[var(--ds-ink-tertiary)]">—</span>;
      }
      return (
        <span class="block truncate text-12.5px text-[var(--ds-ink-secondary)]" title={owner}>
          {owner}
        </span>
      );
    }
  },
  {
    key: 'healthAndSync',
    title: '状态与同步',
    width: 196,
    render: row => {
      const sync = getSyncMeta(row);
      return (
        <div class="flex flex-col gap-3px">
          <div class="flex items-center gap-6px">
            {renderStatusBadge(row)}
          </div>
          <div class="flex items-center gap-6px text-11.5px font-mono tabular-nums">
            <button
              type="button"
              disabled={(row.tableCount || 0) > 0 ? !canOpenExplorer.value : !canOpenSyncDrawer.value}
              class={`ds-focus-ring shrink-0 border-0 bg-transparent p-0 text-left transition-colors ${
                ((row.tableCount || 0) > 0 ? canOpenExplorer.value : canOpenSyncDrawer.value)
                  ? 'cursor-pointer hover:text-[var(--ds-accent)]'
                  : 'cursor-default'
              } ${
                (row.tableCount || 0) > 0
                  ? 'text-[var(--ds-ink-secondary)] font-600'
                  : 'text-[var(--ds-ink-tertiary)] font-400'
              }`}
              onClick={() => {
                if ((row.tableCount || 0) > 0) {
                  if (canOpenExplorer.value) handleOpenExplorer(row);
                } else if (canOpenSyncDrawer.value) {
                  handleOpenSyncSchedule(row);
                }
              }}
            >
              {(row.tableCount || 0) > 0 ? `${row.tableCount} 张表` : '待同步'}
            </button>
            {sync.scheduled && (
              <span class="inline-flex shrink-0 items-center rd-4px bg-[var(--ds-surface-subtle)] px-4px py-1px text-10px text-[var(--ds-ink-secondary)] font-500 font-sans leading-none">
                定时
              </span>
            )}
            <span
              class={`truncate ${sync.toneCls}`}
              title={row.lastSyncTime ? `最近同步：${row.lastSyncTime}` : '暂无元数据同步记录'}
            >
              {sync.text}
            </span>
          </div>
        </div>
      );
    }
  },
  {
    key: 'operate',
    title: '操作',
    width: 146,
    align: 'right',
    fixed: 'right',
    render: row => {
      const isInactive = row.status === '1' || row.connectStatus === '2';
      return (
        <div class="inline-flex items-center justify-end gap-4px">
          {hasAuth('metadata:catalog:list') && (
            <button
              type="button"
              class={`ds-focus-ring ds-row-action-btn inline-flex h-26px cursor-pointer items-center rd-6px px-9px text-12px font-500 ${
                isInactive ? 'is-muted' : ''
              }`}
              onClick={() => handleOpenExplorer(row)}
            >
              {row.status === '1' ? '只读浏览' : '元数据'}
            </button>
          )}
          {hasAuth('metadata:datasource:test') && (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <NButton
                    size="small"
                    quaternary
                    circle
                    aria-label={`测试 ${row.dsName} 连通性`}
                    loading={testingIds.value.has(String(row.dsId))}
                    onClick={() => handleQuickTest(row)}
                  >
                    {{ icon: () => <IconCarbonPlug class="text-14px text-[var(--ds-ink-tertiary)]" /> }}
                  </NButton>
                ),
                default: () => '一键探活'
              }}
            </NTooltip>
          )}
          <NDropdown
            trigger="click"
            placement="bottom-end"
            options={getRowOverflowOptions(row)}
            onSelect={key => handleMoreAction(String(key), row)}
          >
            <NButton size="small" quaternary circle aria-label={`更多操作：${row.dsName}`}>
              {{ icon: () => <IconCarbonOverflowMenuHorizontal class="text-14px text-[var(--ds-ink-tertiary)]" /> }}
            </NButton>
          </NDropdown>
        </div>
      );
    }
  }
]);

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
  document.addEventListener('visibilitychange', handleVisibilityRefresh);
  refreshAll();
  lastSilentRefreshAt = Date.now();
  autoRefreshTimer = window.setInterval(() => {
    silentRefreshStatus();
  }, 60_000);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  document.removeEventListener('visibilitychange', handleVisibilityRefresh);
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
  }
  if (autoRefreshTimer !== null) {
    window.clearInterval(autoRefreshTimer);
  }
});
</script>

<template>
  <div
    class="ds-workspace ds-theme-scope min-h-500px flex-col-stretch overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 主容器：冷静精密仪器风双栏工作区 -->
    <section
      class="min-h-0 flex flex-1 flex-col overflow-hidden rd-12px border border-[var(--ds-border)] bg-[var(--ds-surface)] shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.28)]"
    >
      <!-- 1. 统一单层精密顶栏（合并状态筛选与工具栏，拆掉第二层冗余横栏、消除重复标题） -->
      <header
        class="ds-toolbar flex shrink-0 flex-wrap items-center justify-between gap-10px border-b border-[var(--ds-border)] px-16px py-10px"
      >
        <!-- Leading：侧栏切换 + 精简状态分段筛选（仅展示核心态与非零态） -->
        <div class="min-w-0 flex flex-wrap items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                :aria-label="sidebarCollapsed ? '展开分类目录' : '收起分类目录'"
                :aria-expanded="!sidebarCollapsed"
                class="ds-focus-ring ds-tool-btn hidden h-30px w-30px shrink-0 cursor-pointer items-center justify-center rd-8px lg:inline-flex"
                @click="sidebarCollapsed = !sidebarCollapsed"
              >
                <icon-carbon-side-panel-open v-if="sidebarCollapsed" class="text-15px" />
                <icon-carbon-side-panel-close v-else class="text-15px" />
              </button>
            </template>
            {{ sidebarCollapsed ? '展开分类目录' : '收起分类目录' }}
          </NTooltip>

          <button
            type="button"
            aria-label="打开分类目录"
            class="ds-focus-ring ds-tool-btn inline-flex h-30px shrink-0 cursor-pointer items-center gap-5px rd-8px px-10px text-12.5px lg:hidden"
            @click="mobileSidebarVisible = true"
          >
            <icon-carbon-side-panel-open class="text-14px" />
            <span>分类</span>
          </button>

          <div
            role="group"
            aria-label="按连通状态筛选"
            class="ds-segmented inline-flex h-30px items-center gap-2px rd-8px p-2px"
          >
            <button
              v-for="pill in visibleStatusPills"
              :key="pill.label"
              type="button"
              :aria-pressed="isHealthPillActive(pill)"
              class="ds-focus-ring ds-seg-btn inline-flex h-26px cursor-pointer items-center gap-5px rd-6px border-0 px-9px text-12px"
              :class="isHealthPillActive(pill) ? 'is-selected' : ''"
              @click="handleSelectHealthPill(pill)"
            >
              <span v-if="pill.tone === 'ok'" class="h-6px w-6px shrink-0 rd-full bg-[var(--ds-ok-bar)]" />
              <span v-else-if="pill.tone === 'err'" class="h-6px w-6px shrink-0 rd-full bg-[var(--ds-err-bar)]" />
              <span v-else-if="pill.tone === 'warn'" class="h-6px w-6px shrink-0 rd-full bg-[var(--ds-warn-bar)]" />
              <span v-else-if="pill.tone === 'muted'" class="h-6px w-6px shrink-0 rd-full bg-[var(--ds-muted-bar)]" />
              <span>{{ pill.label }}</span>
              <span class="text-11px font-mono tabular-nums opacity-75">{{ pill.count }}</span>
            </button>
          </div>
        </div>

        <!-- Center：Spotlight 风格搜索 + 筛选 Popover + 分段视图切换 -->
        <div class="flex flex-1 flex-wrap items-center justify-start gap-8px xl:justify-center">
          <NInput
            ref="searchInputRef"
            v-model:value="searchParams.keyword"
            size="small"
            placeholder="搜索名称、主机或来源应用…"
            clearable
            aria-label="搜索数据源"
            class="ds-search-input max-w-290px min-w-180px flex-1"
            @update:value="handleKeywordInput"
            @keyup.enter="handleSearch"
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-[var(--ds-ink-tertiary)]" />
            </template>
            <template v-if="!searchParams.keyword" #suffix>
              <kbd
                class="hidden rd-4px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-5px py-1px text-10.5px text-[var(--ds-ink-tertiary)] font-mono leading-none sm:inline-block"
              >
                /
              </kbd>
            </template>
          </NInput>

          <!-- 筛选 Popover（合并连接大类 + 引擎类型） -->
          <NPopover
            v-model:show="filterPopoverVisible"
            trigger="click"
            placement="bottom-start"
            :show-arrow="false"
            content-style="padding: 12px 14px;"
          >
            <template #trigger>
              <button
                type="button"
                aria-label="按连接大类与引擎类型筛选"
                :aria-expanded="filterPopoverVisible"
                class="ds-focus-ring ds-tool-btn inline-flex h-30px cursor-pointer items-center gap-5px rd-8px px-10px text-12.5px"
                :class="activePopoverFilterCount > 0 ? 'is-active' : ''"
              >
                <icon-carbon-filter class="text-13.5px" />
                <span>筛选</span>
                <span
                  v-if="activePopoverFilterCount > 0"
                  class="inline-flex h-16px min-w-16px items-center justify-center rd-full bg-[var(--ds-accent)] px-4px text-10.5px text-white font-600 font-mono tabular-nums"
                >
                  {{ activePopoverFilterCount }}
                </span>
              </button>
            </template>

            <div class="ds-theme-scope w-296px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
              <div>
                <div class="mb-6px flex items-center justify-between">
                  <span class="text-12px text-[var(--ds-ink-secondary)] font-600">连接大类</span>
                  <button
                    v-if="searchParams.sourceCategory"
                    type="button"
                    class="cursor-pointer border-0 bg-transparent p-0 text-12px text-[var(--ds-accent)] hover:underline"
                    @click="
                      searchParams.sourceCategory = null;
                      handleSearch();
                    "
                  >
                    清除
                  </button>
                </div>
                <div class="flex flex-wrap gap-6px">
                  <button
                    v-for="facet in sourceCategoryFacets"
                    :key="facet.value"
                    type="button"
                    class="ds-focus-ring inline-flex h-28px cursor-pointer items-center gap-5px rd-6px border px-9px text-12px transition-colors"
                    :class="
                      searchParams.sourceCategory === facet.value
                        ? 'border-[var(--ds-accent)] bg-[var(--ds-accent-soft)] text-[var(--ds-accent)] font-600'
                        : 'border-[var(--ds-border)] bg-[var(--ds-surface)] text-[var(--ds-ink-secondary)] hover:bg-[var(--ds-surface-hover)] hover:text-[var(--ds-ink-primary)]'
                    "
                    @click="toggleSourceCategory(facet.value)"
                  >
                    <span>{{ facet.label }}</span>
                    <span class="font-mono text-11.5px opacity-80 tabular-nums">{{ facet.count }}</span>
                  </button>
                </div>
              </div>

              <div>
                <div class="mb-6px text-12px text-[var(--ds-ink-secondary)] font-600">引擎类型</div>
                <NSelect
                  v-model:value="searchParams.dsType"
                  size="small"
                  clearable
                  filterable
                  placeholder="全部引擎类型"
                  :options="dsTypeFilterOptions"
                  @update:value="handleSearch"
                />
              </div>

              <div
                v-if="activePopoverFilterCount > 0"
                class="flex justify-end border-t border-[var(--ds-border)] pt-8px"
              >
                <NButton size="tiny" quaternary @click="clearPopoverFilters">重置筛选条件</NButton>
              </div>
            </div>
          </NPopover>

          <!-- 分段视图切换器（Apple 风格分段器，统一 30px 高度） -->
          <div
            role="group"
            aria-label="切换数据源展示视图"
            class="ds-segmented inline-flex h-30px items-center rd-8px p-2px"
          >
            <button
              type="button"
              :aria-pressed="viewMode === 'table'"
              aria-label="列表视图"
              class="ds-focus-ring ds-seg-btn inline-flex h-26px cursor-pointer items-center gap-5px rd-6px border-0 px-10px text-12px"
              :class="viewMode === 'table' ? 'is-selected' : ''"
              @click="viewMode = 'table'"
            >
              <icon-carbon-list class="text-13.5px" />
              <span>列表</span>
            </button>
            <button
              type="button"
              :aria-pressed="viewMode === 'card'"
              aria-label="卡片视图"
              class="ds-focus-ring ds-seg-btn inline-flex h-26px cursor-pointer items-center gap-5px rd-6px border-0 px-10px text-12px"
              :class="viewMode === 'card' ? 'is-selected' : ''"
              @click="viewMode = 'card'"
            >
              <icon-carbon-grid class="text-13.5px" />
              <span>卡片</span>
            </button>
          </div>
        </div>

        <!-- Trailing：轻质次要操作 + 唯一突出主 CTA（严格 30px 对齐） -->
        <div class="flex shrink-0 items-center gap-7px">
          <NTooltip v-if="hasAuth('metadata:datasource:test')" trigger="hover">
            <template #trigger>
              <button
                type="button"
                :disabled="probingAll"
                class="ds-focus-ring ds-tool-btn inline-flex h-30px cursor-pointer items-center gap-5px rd-8px px-10px text-12.5px disabled:cursor-not-allowed disabled:opacity-60"
                @click="handleProbeAll"
              >
                <icon-carbon-plug class="text-13.5px" :class="probingAll ? 'animate-pulse' : ''" />
                <span>{{ probingAll ? '探活中…' : '全部探活' }}</span>
              </button>
            </template>
            立即并发检测全部启用数据源连通状态（后台每 5 分钟自动巡检）
          </NTooltip>

          <NTooltip v-if="hasAuth('metadata:datasource:remove') || hasAuth('metadata:datasource:edit')" trigger="hover">
            <template #trigger>
              <button
                type="button"
                aria-label="打开数据源回收站与孤儿元数据巡检"
                class="ds-focus-ring ds-tool-btn inline-flex h-30px cursor-pointer items-center gap-5px rd-8px px-10px text-12.5px"
                @click="openRecycleDrawer('recycle')"
              >
                <icon-carbon-trash-can class="text-13.5px" />
                <span>回收站</span>
                <span
                  v-if="recycleTotalBadge > 0"
                  class="rd-full bg-[var(--ds-warn-soft)] px-5px py-1px text-10.5px text-[var(--ds-warn)] font-600 font-mono leading-none tabular-nums"
                >
                  {{ recycleTotalBadge }}
                </span>
              </button>
            </template>
            数据源回收站与孤儿元数据巡检
          </NTooltip>

          <button
            v-if="hasAuth('metadata:datasource:add')"
            type="button"
            class="ds-focus-ring ds-primary-btn inline-flex h-30px cursor-pointer items-center gap-5px rd-8px px-12px text-12.5px font-500"
            @click="handleAdd"
          >
            <icon-carbon-add class="text-15px" />
            <span>新建数据源</span>
          </button>
        </div>
      </header>

      <!-- 2. 按需活跃筛选条（仅在选中分类/大类/引擎筛选时出现，默认零占位） -->
      <div
        v-if="selectedSourceCategoryLabel || selectedDsTypeLabel || searchParams.categoryId"
        class="flex shrink-0 flex-wrap items-center gap-6px border-b border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] px-16px py-7px text-12px"
      >
        <span class="text-[var(--ds-ink-tertiary)]">已筛选：</span>
        <span
          v-if="searchParams.categoryId"
          class="inline-flex h-24px items-center gap-4px rd-full border border-[var(--ds-border)] bg-[var(--ds-surface)] px-9px text-[var(--ds-ink-secondary)]"
        >
          <span>组织分类：{{ selectedCategoryName }}</span>
          <button
            type="button"
            aria-label="清除分类筛选"
            class="ds-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--ds-ink-tertiary)] hover:text-[var(--ds-ink-primary)]"
            @click="searchParams.categoryId = null"
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span
          v-if="selectedSourceCategoryLabel"
          class="inline-flex h-24px items-center gap-4px rd-full border border-[var(--ds-border)] bg-[var(--ds-surface)] px-9px text-[var(--ds-ink-secondary)]"
        >
          <span>大类：{{ selectedSourceCategoryLabel }}</span>
          <button
            type="button"
            aria-label="清除连接大类筛选"
            class="ds-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--ds-ink-tertiary)] hover:text-[var(--ds-ink-primary)]"
            @click="
              searchParams.sourceCategory = null;
              handleSearch();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span
          v-if="selectedDsTypeLabel"
          class="inline-flex h-24px items-center gap-4px rd-full border border-[var(--ds-border)] bg-[var(--ds-surface)] px-9px text-[var(--ds-ink-secondary)]"
        >
          <span>引擎：{{ selectedDsTypeLabel }}</span>
          <button
            type="button"
            aria-label="清除引擎类型筛选"
            class="ds-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--ds-ink-tertiary)] hover:text-[var(--ds-ink-primary)]"
            @click="
              searchParams.dsType = null;
              handleSearch();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <button
          type="button"
          class="ds-focus-ring cursor-pointer border-0 bg-transparent px-4px text-12px text-[var(--ds-accent)] font-500 hover:underline"
          @click="handleReset"
        >
          重置全部
        </button>
      </div>

      <!-- 3. 主体双栏：轻盈可折叠左侧分类目录 + 宽敞右侧资产画布 -->
      <div class="min-h-0 flex flex-1 overflow-hidden">
        <!-- 桌面端可折叠分类目录（收紧至 208px，减轻与系统主菜单的双侧栏挤压感） -->
        <aside
          v-show="!sidebarCollapsed"
          class="hidden min-h-0 w-208px shrink-0 overflow-hidden border-r border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] lg:block"
        >
          <CategoryTreePanel
            v-model:selected-id="searchParams.categoryId"
            :categories="categories"
            :total-count="stats.totalCount"
            :loading="catLoading"
            :load-error="catLoadError"
            embedded
            @refresh="refreshAll"
          />
        </aside>

        <!-- 主内容区（表格无缝贴边、卡片柔和底布，内容独立滚动、分页栏常驻吸底） -->
        <main
          class="min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden"
          :class="
            viewMode === 'table' && (rows.length > 0 || loading) ? 'bg-[var(--ds-surface)]' : 'bg-[var(--ds-canvas)]'
          "
        >
          <NSpin
            :show="loading"
            class="min-h-0 flex flex-1 flex-col overflow-hidden"
            content-class="min-h-0 flex flex-1 flex-col overflow-hidden"
          >
            <!-- 空态 -->
            <div v-if="!loading && rows.length === 0" class="min-h-0 flex-1 overflow-hidden">
              <NScrollbar class="h-full" content-class="p-16px">
                <div
                  class="min-h-360px flex flex-col items-center justify-center gap-12px rd-12px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-24px py-40px text-center"
                >
                  <div
                    class="h-48px w-48px flex items-center justify-center rd-12px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] text-[var(--ds-ink-tertiary)]"
                  >
                    <icon-carbon-data-base class="text-24px" />
                  </div>
                  <div class="text-15px text-[var(--ds-ink-primary)] font-600">
                    {{ hasActiveFilters ? '当前筛选条件下暂无数据源' : '尚未纳管任何数据源' }}
                  </div>
                  <div class="max-w-420px text-13px text-[var(--ds-ink-tertiary)] leading-relaxed">
                    {{
                      hasActiveFilters
                        ? '可调整搜索关键词、连通状态或连接大类筛选，或一键重置恢复全部列表。'
                        : '点击右上角「新建数据源」，通过连接向导完成测试连通并自动同步元数据表结构。'
                    }}
                  </div>
                  <div class="mt-4px flex items-center gap-8px">
                    <NButton v-if="hasActiveFilters" size="small" @click="handleReset">重置筛选</NButton>
                    <NButton v-if="hasAuth('metadata:datasource:add')" type="primary" size="small" @click="handleAdd">
                      <template #icon>
                        <icon-carbon-add />
                      </template>
                      新建数据源
                    </NButton>
                  </div>
                </div>
              </NScrollbar>
            </div>

            <!-- 紧凑卡片视图（统一使用 NScrollbar 悬浮细滚动条） -->
            <div v-else-if="viewMode === 'card'" class="min-h-0 flex-1 overflow-hidden">
              <NScrollbar class="h-full" content-class="p-16px">
                <div class="grid grid-cols-1 gap-12px sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  <article
                    v-for="row in rows"
                    :key="String(row.dsId)"
                    class="ds-card group flex flex-col justify-between gap-10px rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] p-12px"
                    :class="row.status === '1' ? 'ds-card-disabled' : ''"
                  >
                    <!-- 头部：28px 图标 + 单行名称 + 右上连通状态 + 更多菜单 -->
                    <div class="flex items-start gap-9px">
                      <DatasourceTypeIcon
                        :type="row.dsType"
                        :size="28"
                        class="mt-1px shrink-0"
                        :class="row.status === '1' ? 'opacity-60' : ''"
                      />

                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-6px">
                          <button
                            type="button"
                            :title="row.dsName"
                            :disabled="!canQueryDetail"
                            class="ds-focus-ring min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-13.5px text-[var(--ds-ink-primary)] font-600 leading-18px transition-colors"
                            :class="canQueryDetail ? 'cursor-pointer hover:text-[var(--ds-accent)]' : 'cursor-default'"
                            @click="canQueryDetail && handleDetail(row)"
                          >
                            {{ row.dsName }}
                          </button>

                          <NTooltip
                            v-if="getStatusMeta(row).kind === 'offline' && row.lastProbeError"
                            trigger="hover"
                            style="max-width: 320px"
                          >
                            <template #trigger>
                              <span
                                class="inline-flex shrink-0 cursor-help items-center gap-4px text-11.5px font-500"
                                :class="getStatusMeta(row).colorCls"
                              >
                                <icon-carbon-misuse-outline class="shrink-0 text-12px" />
                                <span>{{ getStatusMeta(row).label }}</span>
                              </span>
                            </template>
                            离线原因：{{ row.lastProbeError }}
                          </NTooltip>
                          <span
                            v-else
                            class="inline-flex shrink-0 items-center gap-4px text-11.5px font-500"
                            :class="getStatusMeta(row).colorCls"
                          >
                            <span
                              v-if="getStatusMeta(row).kind === 'online'"
                              class="ds-live-dot h-6px w-6px shrink-0 rd-full bg-[var(--ds-ok-bar)]"
                            />
                            <icon-carbon-warning-alt
                              v-else-if="getStatusMeta(row).kind === 'untested'"
                              class="shrink-0 text-12px"
                            />
                            <icon-carbon-misuse-outline
                              v-else-if="getStatusMeta(row).kind === 'offline'"
                              class="shrink-0 text-12px"
                            />
                            <icon-carbon-pause-outline v-else class="shrink-0 text-12px" />
                            <span>{{ getStatusMeta(row).label }}</span>
                            <span
                              v-if="getOnlineLatencyLabel(row)"
                              class="text-10.5px text-[var(--ds-ink-tertiary)] font-mono tabular-nums"
                            >
                              {{ getOnlineLatencyLabel(row) }}
                            </span>
                          </span>

                          <NDropdown
                            trigger="click"
                            placement="bottom-end"
                            :options="getRowOverflowOptions(row)"
                            @select="key => handleMoreAction(String(key), row)"
                          >
                            <button
                              type="button"
                              :aria-label="`更多操作：${row.dsName}`"
                              title="更多操作"
                              class="ds-focus-ring h-22px w-22px flex shrink-0 cursor-pointer items-center justify-center rd-5px border-0 bg-transparent text-[var(--ds-ink-tertiary)] transition-colors hover:bg-[var(--ds-surface-hover)] hover:text-[var(--ds-ink-primary)]"
                            >
                              <icon-carbon-overflow-menu-horizontal class="text-14px" />
                            </button>
                          </NDropdown>
                        </div>

                        <!-- 引擎 + 克制分类圆点 + 归属 -->
                        <div
                          class="mt-4px flex flex-wrap items-center gap-x-6px gap-y-2px text-11.5px text-[var(--ds-ink-tertiary)]"
                        >
                          <span
                            class="ds-engine-badge inline-flex items-center rd-4px border px-4px py-1px text-10px font-600 font-mono leading-none"
                          >
                            {{ getEngineShortLabel(row.dsType) }}
                          </span>
                          <span class="inline-flex items-center gap-4px text-[var(--ds-ink-secondary)]">
                            <span
                              class="h-5px w-5px shrink-0 rd-full"
                              :style="{ backgroundColor: getCategoryDotColor(row) }"
                            />
                            <span class="max-w-100px truncate">{{ getCategoryDisplayName(row) }}</span>
                          </span>
                          <template v-if="getOwnershipLabel(row)">
                            <span aria-hidden="true">·</span>
                            <span class="max-w-120px truncate" :title="getOwnershipLabel(row)">
                              {{ getOwnershipLabel(row) }}
                            </span>
                          </template>
                        </div>
                      </div>
                    </div>

                    <!-- 精简连接地址行（无外框，悬停即复制） -->
                    <div
                      class="flex items-center justify-between gap-4px rd-6px bg-[var(--ds-surface-subtle)] px-8px py-4px"
                    >
                      <span
                        class="min-w-0 flex-1 truncate text-11.5px text-[var(--ds-ink-tertiary)] font-mono"
                        :title="row.connSummary || '未配置连接地址'"
                      >
                        {{ row.connSummary || '未配置连接地址' }}
                      </span>
                      <button
                        v-if="row.connSummary"
                        type="button"
                        :aria-label="
                          copiedDsId === String(row.dsId)
                            ? `已复制 ${row.dsName} 连接地址`
                            : `复制 ${row.dsName} 连接地址`
                        "
                        title="复制连接地址"
                        class="ds-focus-ring h-20px w-20px flex shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-[var(--ds-ink-tertiary)] transition-colors hover:bg-[var(--ds-surface-hover)] hover:text-[var(--ds-ink-primary)]"
                        @click="handleCopyConn(row)"
                      >
                        <icon-carbon-checkmark
                          v-if="copiedDsId === String(row.dsId)"
                          class="text-12.5px text-[var(--ds-ok)]"
                        />
                        <icon-carbon-copy v-else class="text-12px" />
                      </button>
                    </div>

                    <!-- 极简底栏：纳管表数与同步态 + 探活/元数据浏览双捷径 -->
                    <footer class="flex items-center justify-between gap-6px border-t border-[var(--ds-border)] pt-8px">
                      <div class="min-w-0 flex items-center gap-6px text-11.5px font-mono tabular-nums">
                        <button
                          type="button"
                          :disabled="(row.tableCount || 0) > 0 ? !canOpenExplorer : !canOpenSyncDrawer"
                          class="ds-focus-ring shrink-0 border-0 bg-transparent p-0 transition-colors"
                          :class="[
                            (row.tableCount || 0) > 0
                              ? 'text-[var(--ds-ink-primary)] font-600'
                              : 'text-[var(--ds-ink-tertiary)]',
                            ((row.tableCount || 0) > 0 ? canOpenExplorer : canOpenSyncDrawer)
                              ? 'cursor-pointer hover:text-[var(--ds-accent)]'
                              : 'cursor-default'
                          ]"
                          @click="
                            (row.tableCount || 0) > 0
                              ? canOpenExplorer && handleOpenExplorer(row)
                              : canOpenSyncDrawer && handleOpenSyncSchedule(row)
                          "
                        >
                          {{ (row.tableCount || 0) > 0 ? `${row.tableCount} 表` : '待同步' }}
                        </button>
                        <span
                          v-if="row.syncEnabled === '1'"
                          class="shrink-0 rd-4px bg-[var(--ds-accent-soft)] px-4px py-1px text-10px text-[var(--ds-accent)] font-500 font-sans leading-none"
                        >
                          定时
                        </span>
                        <span
                          class="truncate"
                          :class="getSyncMeta(row).toneCls"
                          :title="
                            row.lastSyncTime
                              ? `最近同步：${row.lastSyncTime}`
                              : row.lastTestTime
                                ? `最近探活：${row.lastTestTime}`
                                : ''
                          "
                        >
                          {{
                            row.lastSyncTime
                              ? getSyncMeta(row).text
                              : row.lastTestTime
                                ? `探活 ${formatShortTime(row.lastTestTime)}`
                                : '未同步'
                          }}
                        </span>
                      </div>

                      <div class="flex shrink-0 items-center gap-4px">
                        <NTooltip v-if="hasAuth('metadata:datasource:test')" trigger="hover">
                          <template #trigger>
                            <NButton
                              size="tiny"
                              quaternary
                              :loading="testingIds.has(String(row.dsId))"
                              @click="handleQuickTest(row)"
                            >
                              <template #icon>
                                <icon-carbon-plug class="text-13px" />
                              </template>
                              探活
                            </NButton>
                          </template>
                          一键测试连接
                        </NTooltip>
                        <button
                          v-if="hasAuth('metadata:catalog:list')"
                          type="button"
                          class="ds-focus-ring ds-row-action-btn inline-flex h-24px cursor-pointer items-center rd-6px px-8px text-11.5px font-500"
                          :class="row.status === '1' || row.connectStatus === '2' ? 'is-muted' : ''"
                          @click="handleOpenExplorer(row)"
                        >
                          {{ row.status === '1' ? '只读浏览' : '元数据' }}
                        </button>
                      </div>
                    </footer>
                  </article>

                  <!-- 紧凑幽灵新增引导卡 -->
                  <button
                    v-if="showGhostAddCard"
                    type="button"
                    class="ds-focus-ring min-h-138px flex cursor-pointer flex-col items-center justify-center gap-6px rd-10px border border-[var(--ds-border-strong)] border-dashed bg-[var(--ds-surface)] p-16px text-center transition-colors hover:border-[var(--ds-accent)] hover:bg-[var(--ds-accent-soft)]"
                    @click="handleAdd"
                  >
                    <span
                      class="h-32px w-32px flex items-center justify-center rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] text-[var(--ds-accent)]"
                    >
                      <icon-carbon-add class="text-16px" />
                    </span>
                    <span class="text-13px text-[var(--ds-ink-primary)] font-600">接入新的数据源</span>
                    <div class="flex items-center gap-6px">
                      <DatasourceTypeIcon v-for="eng in previewEngineTypes" :key="eng" :type="eng" :size="18" />
                    </div>
                  </button>
                </div>
              </NScrollbar>
            </div>

            <!-- 专业表格视图（默认视图：净朗 5 列、无缝贴边、flex-height 表头吸顶内部滚动） -->
            <div v-else class="ds-table-box min-h-0 flex flex-1 flex-col overflow-hidden bg-[var(--ds-surface)]">
              <NDataTable
                :columns="tableColumns"
                :data="rows"
                :row-key="row => String(row.dsId)"
                :bordered="false"
                :flex-height="true"
                :scroll-x="956"
                size="small"
                class="ds-data-table h-full"
              />
            </div>
          </NSpin>

          <!-- 精简分页与全盘遥测底栏（常驻吸底，列表/卡片双视图随时可达） -->
          <footer
            v-if="total > 0"
            class="flex shrink-0 flex-wrap items-center justify-between gap-12px border-t border-[var(--ds-border)] bg-[var(--ds-surface)] px-16px py-9px"
          >
            <span class="text-12px text-[var(--ds-ink-tertiary)] font-mono tabular-nums">
              共 {{ total }} 个数据源 · {{ activeTypeCount }} 类引擎 · {{ stats.totalTableCount || 0 }} 张表
            </span>
            <NPagination
              v-model:page="searchParams.pageNum"
              v-model:page-size="searchParams.pageSize"
              :item-count="total"
              :page-sizes="[12, 24, 48]"
              show-size-picker
              size="small"
              @update:page="() => loadList()"
              @update:page-size="handleSearch"
            />
          </footer>
        </main>
      </div>
    </section>

    <!-- 紧凑视口左侧分类抽屉（<1024px） -->
    <NDrawer v-model:show="mobileSidebarVisible" :width="280" placement="left">
      <NDrawerContent title="数据源分类目录" closable body-content-style="padding: 0;">
        <div class="ds-theme-scope h-full">
          <CategoryTreePanel
            v-model:selected-id="searchParams.categoryId"
            :categories="categories"
            :total-count="stats.totalCount"
            :loading="catLoading"
            :load-error="catLoadError"
            embedded
            @refresh="refreshAll"
            @selected="mobileSidebarVisible = false"
          />
        </div>
      </NDrawerContent>
    </NDrawer>

    <DatasourceWizardDrawer
      v-model:visible="wizardVisible"
      :operate-type="wizardType"
      :ds-id="editingDsId"
      :initial-category-id="searchParams.categoryId"
      :type-metas="typeMetas"
      :categories="categories"
      @submitted="refreshAll"
    />

    <DatasourceDetailDrawer
      v-model:visible="detailVisible"
      :ds-id="detailDsId"
      :type-metas="typeMetas"
      @tested="refreshAll"
      @open-explorer="handleOpenExplorer"
    />

    <SyncScheduleDrawer
      v-model:show="syncDrawerVisible"
      :ds-id="syncDrawerDs?.dsId ?? null"
      :ds-name="syncDrawerDs?.dsName || ''"
      :ds-disabled="syncDrawerDs?.status === '1'"
      @synced="refreshAll"
    />

    <!-- 删除前全域引用影响披露与强删二次确认弹窗 -->
    <NModal v-model:show="deleteModalVisible" preset="card" title="删除数据源风险预检" class="w-620px">
      <NSpin :show="deleteRefLoading" class="ds-theme-scope">
        <template v-if="deleteTargetDs && deleteRefSummary">
          <NAlert
            :type="deleteRefSummary.blocked ? 'error' : 'info'"
            :title="
              deleteRefSummary.blocked
                ? `检测到「${deleteTargetDs.dsName}」存在 ${deleteRefSummary.totalReferences} 项活跃引用`
                : `「${deleteTargetDs.dsName}」当前无活跃下游引用`
            "
            class="mb-14px"
          >
            <div class="text-12.5px leading-relaxed">{{ deleteRefSummary.warningMessage }}</div>
          </NAlert>

          <div v-if="deleteRefSummary.blocked" class="mb-14px grid grid-cols-5 gap-8px text-center">
            <div class="rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] p-10px">
              <div class="text-18px text-[var(--ds-ink-primary)] font-700 font-mono tabular-nums">
                {{ deleteRefSummary.tableCount }}
              </div>
              <div class="mt-2px text-12px text-[var(--ds-ink-tertiary)]">元数据表</div>
            </div>
            <div class="rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] p-10px">
              <div class="text-18px text-[var(--ds-ink-primary)] font-700 font-mono tabular-nums">
                {{ deleteRefSummary.lineageEdgeCount }}
              </div>
              <div class="mt-2px text-12px text-[var(--ds-ink-tertiary)]">数据血缘边</div>
            </div>
            <div class="rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] p-10px">
              <div class="text-18px text-[var(--ds-ink-primary)] font-700 font-mono tabular-nums">
                {{ deleteRefSummary.procTaskCount }}
              </div>
              <div class="mt-2px text-12px text-[var(--ds-ink-tertiary)]">处理任务</div>
            </div>
            <div class="rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] p-10px">
              <div class="text-18px text-[var(--ds-ink-primary)] font-700 font-mono tabular-nums">
                {{ deleteRefSummary.intJobCount }}
              </div>
              <div class="mt-2px text-12px text-[var(--ds-ink-tertiary)]">接入作业</div>
            </div>
            <div class="rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] p-10px">
              <div class="text-18px text-[var(--ds-ink-primary)] font-700 font-mono tabular-nums">
                {{ deleteRefSummary.scheduleCount }}
              </div>
              <div class="mt-2px text-12px text-[var(--ds-ink-tertiary)]">定时调度</div>
            </div>
          </div>

          <div
            v-if="deleteRefSummary.items.length"
            class="mb-14px space-y-6px rd-8px border border-[var(--ds-border)] p-12px text-12.5px"
          >
            <div
              v-for="item in deleteRefSummary.items"
              :key="item.category + item.label"
              class="flex items-start justify-between gap-10px"
            >
              <span class="shrink-0 text-[var(--ds-ink-primary)] font-500">{{ item.label }}（{{ item.count }}）</span>
              <span class="truncate text-right text-[var(--ds-ink-tertiary)]">
                {{ item.samples.length ? item.samples.join('、') : '-' }}
              </span>
            </div>
          </div>

          <div v-if="deleteRefSummary.blocked" class="mb-6px">
            <div class="mb-6px text-12.5px text-[var(--ds-ink-secondary)]">
              如确需强制删除，请输入完整数据源名称
              <strong class="mx-4px text-[var(--ds-err)] font-mono">{{ deleteTargetDs.dsName }}</strong>
              完成二次确认（删除后可前往回收站还原）：
            </div>
            <NInput
              v-model:value="deleteConfirmNameInput"
              size="small"
              :placeholder="`请输入：${deleteTargetDs.dsName}`"
              clearable
            />
          </div>
        </template>
      </NSpin>

      <template #footer>
        <div class="flex items-center justify-between gap-8px">
          <NButton
            v-if="deleteRefSummary?.blocked && deleteTargetDs?.status !== '1'"
            size="small"
            type="warning"
            secondary
            @click="handleSwitchDeleteToDisable"
          >
            推荐：改为停用数据源（可逆）
          </NButton>
          <span v-else />
          <NSpace>
            <NButton size="small" @click="deleteModalVisible = false">取消</NButton>
            <NButton
              size="small"
              type="error"
              :loading="deleteSubmitting"
              :disabled="!canConfirmForceDelete || deleteRefLoading"
              @click="handleConfirmDeleteSubmit"
            >
              {{ deleteRefSummary?.blocked ? '确认强制删除并级联下线' : '确认删除（移入回收站）' }}
            </NButton>
          </NSpace>
        </div>
      </template>
    </NModal>

    <!-- 数据源回收站与孤儿元数据巡检抽屉 -->
    <NDrawer v-model:show="recycleDrawerVisible" :width="860" placement="right">
      <NDrawerContent title="数据源回收站与孤儿元数据巡检" closable>
        <NTabs v-model:value="recycleDrawerTab" type="line" animated class="ds-theme-scope">
          <NTabPane name="recycle" :tab="`已删除数据源回收站 (${recycleBinList.length})`">
            <NAlert type="info" :bordered="false" class="mb-12px text-12.5px">
              软删除的数据源保留原 ID 与历史元数据映射；点击「一键还原」即可恢复原 ID
              及其下线元数据表与血缘边，避免同名重建造成资产重复与血缘断链。
            </NAlert>
            <NSpin :show="recycleLoading">
              <NEmpty v-if="!recycleBinList.length" description="回收站当前为空" class="py-40px" />
              <div v-else class="space-y-10px">
                <div
                  v-for="item in recycleBinList"
                  :key="item.dsId"
                  class="flex items-center justify-between gap-12px rd-10px border border-[var(--ds-border)] p-12px"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-8px">
                      <span class="truncate text-13.5px text-[var(--ds-ink-primary)] font-600">{{ item.dsName }}</span>
                      <NTag size="tiny" :bordered="false">{{ item.dsTypeLabel || item.dsType }}</NTag>
                      <NTag size="tiny" type="warning" :bordered="false">留存 {{ item.tableCount || 0 }} 表</NTag>
                    </div>
                    <div class="mt-4px truncate text-12px text-[var(--ds-ink-tertiary)] font-mono">
                      ID: {{ item.dsId }} · {{ item.connSummary || '-' }}
                    </div>
                  </div>
                  <NPopconfirm @positive-click="handleRestoreDatasource(item)">
                    <template #trigger>
                      <NButton
                        v-if="hasAuth('metadata:datasource:edit') || hasAuth('metadata:datasource:remove')"
                        size="small"
                        type="primary"
                        secondary
                        :loading="restoringDsId === item.dsId"
                      >
                        一键还原
                      </NButton>
                    </template>
                    确认从回收站还原数据源「{{ item.dsName }}」并恢复其关联的元数据表与血缘？
                  </NPopconfirm>
                </div>
              </div>
            </NSpin>
          </NTabPane>

          <NTabPane name="orphan" :tab="`孤儿元数据巡检 (${orphanAuditList.length})`">
            <div class="mb-12px flex items-center justify-between gap-8px">
              <span class="text-12.5px text-[var(--ds-ink-secondary)]">
                巡检范围：所属数据源已删除但仍留存在元数据目录中的历史表资产（只读巡检，便于审计与定向处置）。
              </span>
              <NButton size="small" secondary :loading="orphanLoading" @click="loadOrphanAudit">重新巡检</NButton>
            </div>
            <NSpin :show="orphanLoading">
              <NEmpty v-if="!orphanAuditList.length" description="当前全库无孤儿元数据表" class="py-40px" />
              <div v-else class="space-y-10px">
                <div
                  v-for="item in orphanAuditList"
                  :key="item.dsId"
                  class="rd-10px border border-[var(--ds-border)] p-12px"
                >
                  <div class="flex items-center justify-between gap-8px">
                    <div class="flex flex-wrap items-center gap-8px">
                      <span class="text-13.5px text-[var(--ds-ink-primary)] font-600">{{ item.dsName }}</span>
                      <NTag size="tiny" type="error" :bordered="false">源已删除</NTag>
                      <NTag v-if="item.activeTableCount > 0" size="tiny" type="warning" :bordered="false">
                        在用孤儿表 {{ item.activeTableCount }} 张
                      </NTag>
                      <NTag v-if="item.offlineTableCount > 0" size="tiny" :bordered="false">
                        已下线 {{ item.offlineTableCount }} 张
                      </NTag>
                    </div>
                    <NButton
                      v-if="item.inRecycleBin"
                      size="small"
                      quaternary
                      type="primary"
                      @click="recycleDrawerTab = 'recycle'"
                    >
                      前往回收站查看
                    </NButton>
                  </div>
                  <div class="mt-4px text-12px text-[var(--ds-ink-tertiary)] font-mono">
                    死源 ID: {{ item.dsId }} · 示例表：{{ item.sampleTables.join('、') || '-' }}
                  </div>
                </div>
              </div>
            </NSpin>
          </NTabPane>
        </NTabs>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
/* Apple Design 语义色彩 Token（浅色/深色均通过 WCAG 2.1 AA 对比度校验，兼容 Teleport 浮层） */
:global(.ds-theme-scope) {
  --ds-canvas: #f5f6f8;
  --ds-surface: #ffffff;
  --ds-surface-subtle: #f8f9fb;
  --ds-surface-hover: #f3f5f8;
  --ds-border: #e5e7eb;
  --ds-border-strong: #d1d5db;
  --ds-ink-primary: #111827;
  --ds-ink-secondary: #374151;
  --ds-ink-tertiary: #525e70;
  --ds-accent: #1d4ed8;
  --ds-accent-soft: #eff4ff;
  --ds-ok: #047857;
  --ds-ok-soft: #ecfdf5;
  --ds-ok-bar: #059669;
  --ds-warn: #b45309;
  --ds-warn-soft: #fffbeb;
  --ds-warn-bar: #d97706;
  --ds-err: #be123c;
  --ds-err-soft: #fff1f2;
  --ds-err-bar: #e11d48;
  --ds-muted-soft: #eef1f5;
  --ds-muted-bar: #9ca3af;
}

.ds-theme-scope.is-dark {
  --ds-canvas: #111318;
  --ds-surface: #181b22;
  --ds-surface-subtle: #14171e;
  --ds-surface-hover: #1f242e;
  --ds-border: rgb(255 255 255 / 9%);
  --ds-border-strong: rgb(255 255 255 / 16%);
  --ds-ink-primary: #f1f5f9;
  --ds-ink-secondary: #a1adbf;
  --ds-ink-tertiary: #8b97ab;
  --ds-accent: #60a5fa;
  --ds-accent-soft: rgb(59 130 246 / 16%);
  --ds-ok: #34d399;
  --ds-ok-soft: rgb(16 185 129 / 14%);
  --ds-ok-bar: #10b981;
  --ds-warn: #fbbf24;
  --ds-warn-soft: rgb(245 158 11 / 14%);
  --ds-warn-bar: #f59e0b;
  --ds-err: #fb7185;
  --ds-err-soft: rgb(244 63 94 / 15%);
  --ds-err-bar: #f43f5e;
  --ds-muted-soft: rgb(255 255 255 / 8%);
  --ds-muted-bar: #4b5563;
}

.ds-engine-badge {
  background: var(--ds-surface-subtle);
  border-color: var(--ds-border);
  color: var(--ds-ink-secondary);
}

/* 工具栏 Apple 精密控件系统：统一 30px 高度、8px 圆角、柔和边框与焦环 */
.ds-search-input {
  --n-height: 30px;
  --n-border-radius: 8px;
  --n-color: rgba(15, 23, 42, 0.045);
  --n-color-focus: var(--ds-surface);
  --n-border: 1px solid transparent;
  --n-border-hover: 1px solid var(--ds-border-strong);
  --n-font-size: 12.5px;
}

.ds-theme-scope.is-dark .ds-search-input {
  --n-color: rgba(255, 255, 255, 0.07);
  --n-color-focus: #222630;
}

.ds-tool-btn {
  border: 1px solid rgba(15, 23, 42, 0.1);
  background-color: var(--ds-surface);
  color: var(--ds-ink-secondary);
  box-shadow: 0 1px 1.5px rgba(15, 23, 42, 0.035);
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.ds-tool-btn:hover:not(:disabled) {
  background-color: var(--ds-surface-hover);
  border-color: rgba(15, 23, 42, 0.18);
  color: var(--ds-ink-primary);
}

.ds-tool-btn.is-active {
  border-color: rgb(var(--primary-color) / 0.42);
  background-color: var(--ds-accent-soft);
  color: var(--ds-accent);
  font-weight: 500;
}

.ds-theme-scope.is-dark .ds-tool-btn {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.055);
  box-shadow: none;
}

.ds-theme-scope.is-dark .ds-tool-btn:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.2);
  background-color: rgba(255, 255, 255, 0.1);
}

.ds-segmented {
  background-color: rgba(15, 23, 42, 0.055);
}

.ds-theme-scope.is-dark .ds-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.ds-seg-btn {
  background: transparent;
  color: var(--ds-ink-secondary);
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.ds-seg-btn:hover:not(.is-selected) {
  color: var(--ds-ink-primary);
}

.ds-seg-btn.is-selected {
  background-color: var(--ds-surface);
  color: var(--ds-ink-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.ds-theme-scope.is-dark .ds-seg-btn.is-selected {
  background-color: #2c313d;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.ds-primary-btn {
  border: 0;
  background-color: rgb(var(--primary-color));
  color: #ffffff;
  box-shadow:
    0 1px 2px rgb(var(--primary-color) / 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.16);
  transition: filter 0.15s ease;
}

.ds-primary-btn:hover {
  filter: brightness(1.06);
}

.ds-primary-btn:active {
  filter: brightness(0.95);
}

/* 行内克制操作按钮：静息中性轻质感，悬停轻蓝反馈，消除表格右侧“蓝砖墙” */
:deep(.ds-row-action-btn) {
  border: 1px solid rgba(15, 23, 42, 0.11);
  background-color: var(--ds-surface);
  color: var(--ds-ink-primary);
  box-shadow: 0 1px 1px rgba(15, 23, 42, 0.03);
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

:deep(.ds-row-action-btn:hover) {
  border-color: rgb(var(--primary-color) / 0.35);
  background-color: var(--ds-accent-soft);
  color: var(--ds-accent);
}

:deep(.ds-row-action-btn.is-muted) {
  color: var(--ds-ink-tertiary);
  background-color: var(--ds-surface-subtle);
  box-shadow: none;
}

:deep(.ds-row-action-btn.is-muted:hover) {
  border-color: rgba(15, 23, 42, 0.2);
  background-color: var(--ds-surface);
  color: var(--ds-ink-primary);
}

.ds-theme-scope.is-dark :deep(.ds-row-action-btn) {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.055);
  box-shadow: none;
}

.ds-theme-scope.is-dark :deep(.ds-row-action-btn:hover) {
  border-color: rgb(var(--primary-color) / 0.45);
  background-color: var(--ds-accent-soft);
  color: var(--ds-accent);
}

/* :bordered="false" 时防御性兜底 + Apple 细腻表头与舒展行韵律 */
.ds-table-box :deep(.n-data-table-wrapper),
.ds-table-box :deep(.n-data-table-base-table) {
  min-height: 0;
}

.ds-data-table {
  --n-th-color: #fafbfc;
  --n-th-text-color: var(--ds-ink-tertiary);
  --n-th-font-weight: 500;
  --n-th-padding: 10px 16px;
  --n-td-padding: 12px 16px;
  --n-td-color: var(--ds-surface);
  --n-td-color-hover: #f8fafc;
  --n-border-color: rgba(15, 23, 42, 0.06);
}

.ds-theme-scope.is-dark .ds-data-table {
  --n-th-color: #161920;
  --n-td-color: var(--ds-surface);
  --n-td-color-hover: rgba(255, 255, 255, 0.035);
  --n-border-color: rgba(255, 255, 255, 0.07);
}

.ds-data-table :deep(.n-data-table-th) {
  font-size: 12px;
  letter-spacing: 0.01em;
}

.ds-card {
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.ds-card:hover {
  border-color: var(--ds-border-strong);
  box-shadow: 0 4px 16px -6px rgb(15 23 42 / 10%);
}

.ds-theme-scope.is-dark .ds-card:hover {
  box-shadow: 0 6px 20px -6px rgb(0 0 0 / 45%);
}

.ds-card-disabled {
  background: var(--ds-surface-subtle);
}

.ds-focus-ring:focus-visible {
  outline: 2px solid var(--ds-accent);
  outline-offset: 1px;
}

@keyframes pulseLive {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}

.ds-live-dot {
  animation: pulseLive 2.2s infinite ease-in-out;
}

@media (prefers-reduced-motion: reduce) {
  .ds-card,
  .ds-tool-btn,
  .ds-seg-btn,
  .ds-primary-btn,
  :deep(.ds-row-action-btn) {
    transition: none !important;
  }

  .ds-live-dot {
    animation: none !important;
  }
}
</style>
