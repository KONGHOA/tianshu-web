<script setup lang="ts">
import { computed, h, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  type DataTableColumns,
  type DataTableProps,
  type DataTableRowKey,
  type DropdownOption,
  NAlert,
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NInput,
  NModal,
  NPagination,
  NPopover,
  NSelect,
  NSkeleton,
  NSwitch,
  NTooltip
} from 'naive-ui';
import {
  fetchAssignIntJobTags,
  fetchDeleteIntJob,
  fetchIntJobDetail,
  fetchIntJobGroupTree,
  fetchIntJobOwnerOptions,
  fetchIntJobPage,
  fetchIntJobShapeCounts,
  fetchIntJobSummary,
  fetchIntJobTags,
  fetchOfflineIntJob,
  fetchPublishIntJob,
  fetchRunIntJob
} from '@/service/api/integration';
import { extractRequestErrorMessage, isRequestErrorNotified } from '@/service/request/shared';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import IntCreateSceneModal, { type CreateScenePayload } from '../components/int-create-scene-modal.vue';
import IntPipelineBadge from '../components/int-pipeline-badge.vue';
import IntTermHelp from '../components/int-term-help.vue';
import { PIPELINE_STAGE_OPTIONS, RUN_STATUS_TAG, SCHEDULE_STATUS_LABEL } from '../components/int-constants';
import IntVirtualTableDrawer from '../components/virtual-table-drawer.vue';
import PublicColumnTemplateModal from '../components/public-column-template-modal.vue';
import JobBatchImportModal from './modules/job-batch-import-modal.vue';
import JobGroupTreePanel from './modules/job-group-tree-panel.vue';
import JobMoveGroupModal from './modules/job-move-group-modal.vue';
import JobOwnerHandoverModal from './modules/job-owner-handover-modal.vue';
import JobQuickSearchModal from './modules/job-quick-search-modal.vue';
import JobTagGovernanceModal from './modules/job-tag-governance-modal.vue';

defineOptions({ name: 'IntegrationJobs' });

const route = useRoute();
const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const canAddJob = computed(() => hasAuth('integration:job:add'));
const canEditJob = computed(() => hasAuth('integration:job:edit'));
const canPublishJob = computed(() => hasAuth('integration:job:publish'));
const canRunJob = computed(() => hasAuth('integration:job:run'));
const canRemoveJob = computed(() => hasAuth('integration:job:remove'));
const canManageGroups = computed(() => hasAuth('integration:job:group:manage'));
const canManageTags = computed(() => hasAuth('integration:job:tag:manage'));
const canHandoverOwners = computed(() => hasAuth('integration:job:owner:handover'));
const canBatchImport = computed(() => hasAuth('integration:job:batch:import'));

const MAX_SAFE_PAGINATION_ITEMS = 10_000;

const loading = ref(false);
const treeLoading = ref(false);
const initialized = ref(false);
const fetchError = ref('');
const runningJobId = ref<CommonType.IdType | null>(null);
const rows = ref<Api.Integration.JobDefinition[]>([]);
const total = ref(0);

const groupTree = ref<Api.Integration.JobGroupNode[]>([]);
const treeTotalJobs = ref(0);
const treeFailedJobs = ref(0);
const tags = ref<Api.Integration.JobTag[]>([]);
const owners = ref<Api.Integration.JobOwnerOption[]>([]);
const TREE_COLLAPSED_KEY = 'tianshu_int_jobs_tree_collapsed_v1';
function loadInitialTreeCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(TREE_COLLAPSED_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    // ignore storage restriction
  }
  return window.innerWidth < 1440;
}

const treeCollapsed = ref(loadInitialTreeCollapsed());
const mobileTreeDrawerShow = ref(false);
const tagPopoverShow = ref(false);
const pubColTplModalShow = ref(false);

function toggleTreeCollapsed() {
  treeCollapsed.value = !treeCollapsed.value;
  try {
    window.localStorage.setItem(TREE_COLLAPSED_KEY, treeCollapsed.value ? '1' : '0');
  } catch {
    // ignore storage restriction
  }
}

const scopeMeta = ref<Api.Integration.JobScopeMeta>({
  effectiveScope: 'ALL',
  maxAllowedScope: 'ALL',
  defaultScope: 'ALL',
  superAdmin: true
});

const summary = ref<Api.Integration.JobSummary>({
  totalJobs: 0,
  publishedJobs: 0,
  draftJobs: 0,
  offlineJobs: 0,
  failedJobs: 0,
  runningJobs: 0,
  dsManagedJobs: 0,
  zetaStreamJobs: 0,
  todayRows: 0,
  todayDirtyRows: 0
});

const query = reactive({
  viewScope: '' as '' | 'MINE' | 'DEPT' | 'ALL',
  groupId: null as CommonType.IdType | null,
  tagId: null as CommonType.IdType | null,
  runShape: 'ALL' as Api.Integration.RunShapeKey,
  keyword: '',
  jobMode: null as string | null,
  pipelineStage: null as string | null,
  publishStatus: null as string | null,
  submitChannel: null as string | null,
  lastRunStatus: null as string | null,
  onlyFailed: false,
  importBatchId: null as CommonType.IdType | null,
  pageNum: 1,
  pageSize: 20
});

const shapeCounts = ref<Api.Integration.JobShapeCounts>({
  ALL: 0,
  ONCE: 0,
  FULL: 0,
  INCREMENT: 0,
  REALTIME: 0,
  source: 'PRE_AGGREGATED'
});

const RUN_SHAPE_TABS: Array<{ key: Api.Integration.RunShapeKey; label: string }> = [
  { key: 'ALL', label: '全部' },
  { key: 'ONCE', label: '一次性' },
  { key: 'FULL', label: '全量' },
  { key: 'INCREMENT', label: '增量' },
  { key: 'REALTIME', label: '实时' }
];

const SHAPE_BADGE_META: Record<string, { label: string; cls: string }> = {
  ONCE: { label: '一次性任务', cls: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300' },
  FULL: { label: '全量任务', cls: 'bg-primary/10 text-primary dark:bg-primary/22 dark:text-sky-300' },
  INCREMENT: { label: '增量任务', cls: 'bg-violet-500/12 text-violet-700 dark:bg-violet-500/22 dark:text-violet-300' },
  REALTIME: { label: '实时任务', cls: 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300' }
};

function resolveShapeBadge(shape?: string) {
  return SHAPE_BADGE_META[(shape || 'FULL').toUpperCase()] || SHAPE_BADGE_META.FULL;
}

// 勾选与跨页全选状态
const checkedRowKeys = ref<DataTableRowKey[]>([]);
const selectAllMatching = ref(false);

// 弹窗与抽屉状态
const createSceneShow = ref(false);
const vtableDrawerShow = ref(false);
const filterPopoverShow = ref(false);
const inspectDrawerShow = ref(false);
const inspectedJob = ref<Api.Integration.JobDefinition | null>(null);
const quickSearchShow = ref(false);
const batchImportShow = ref(false);
const tagGovModalShow = ref(false);

const handoverModalShow = ref(false);
const handoverMode = ref<'SELECTED' | 'BY_FILTER' | 'BY_GROUP'>('SELECTED');
const handoverTargetIds = ref<CommonType.IdType[]>([]);
const handoverGroupTarget = ref<Api.Integration.JobGroupNode | null>(null);

const moveGroupModalShow = ref(false);
const moveGroupMode = ref<'SELECTED' | 'BY_FILTER' | 'BY_BATCH'>('SELECTED');
const moveGroupTargetIds = ref<CommonType.IdType[]>([]);

const tagModalShow = ref(false);
const tagTargetJobIds = ref<CommonType.IdType[]>([]);
const tagSelectedIds = ref<string[]>([]);
const tagAssignMode = ref<'REPLACE' | 'ADD' | 'REMOVE'>('REPLACE');
const savingTags = ref(false);

const publishModalShow = ref(false);
const publishTarget = ref<Api.Integration.JobDefinition | null>(null);
const publishOpts = reactive({
  syncToDolphin: true,
  onlineSchedule: false
});
const publishing = ref(false);
const publishErrorMsg = ref('');

let requestSeq = 0;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const jobModeOptions = [
  { label: '离线批同步', value: 'BATCH' },
  { label: '实时流同步（CDC）', value: 'STREAMING' },
  { label: '整库多表同步', value: 'MULTI_TABLE' }
];

const publishStatusOptions = [
  { label: '已发布', value: 'PUBLISHED' },
  { label: '草稿', value: 'DRAFT' },
  { label: '已下线', value: 'OFFLINE' }
];

const channelFilterOptions = [
  { label: '定时编排 + 集群执行', value: 'DOLPHIN_ZETA_REST' },
  { label: '调度托管执行', value: 'DOLPHIN_NATIVE_SEATUNNEL' },
  { label: '实时常驻引擎', value: 'ZETA_DIRECT' },
  { label: '平台内置执行器', value: 'LOCAL_FALLBACK' }
];

const STAGE_SHORT: Record<string, string> = {
  INGEST_ODS: '贴源汇聚',
  STREAM_FUSED: '流式落标',
  STD_PROCESS: '标准落标'
};

const CHANNEL_SHORT: Record<string, string> = {
  DOLPHIN_ZETA_REST: '集群定时',
  DOLPHIN_NATIVE_SEATUNNEL: '调度托管',
  ZETA_DIRECT: '常驻引擎',
  LOCAL_FALLBACK: '内置执行'
};

const CHANNEL_FULL: Record<string, string> = {
  DOLPHIN_ZETA_REST: '定时编排 + 集群执行',
  DOLPHIN_NATIVE_SEATUNNEL: '调度托管执行',
  ZETA_DIRECT: '实时常驻引擎',
  LOCAL_FALLBACK: '平台内置执行器'
};

const TAG_TONE_CLS: Record<string, string> = {
  red: 'bg-[#C81E2B]/10 text-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300',
  blue: 'bg-primary/10 text-primary dark:bg-primary/22 dark:text-sky-300',
  purple: 'bg-violet-500/12 text-violet-700 dark:bg-violet-500/22 dark:text-violet-300',
  amber: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300',
  emerald: 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300',
  slate: 'bg-[#F1F5F9] text-[#475569] dark:bg-white/10 dark:text-slate-300'
};

const effectiveScope = computed<'MINE' | 'DEPT' | 'ALL'>(() => {
  const max = (scopeMeta.value.maxAllowedScope || 'ALL').toUpperCase();
  const val = (query.viewScope || scopeMeta.value.effectiveScope || 'ALL').toUpperCase();
  if (val === 'MINE') return 'MINE';
  if (val === 'DEPT') return max === 'ALL' ? 'ALL' : 'DEPT';
  if (val === 'ALL') return max === 'DEPT' ? 'DEPT' : 'ALL';
  return max === 'DEPT' ? 'DEPT' : max === 'MINE' ? 'MINE' : 'ALL';
});

const scopeOptions = computed(() => {
  const max = (scopeMeta.value.maxAllowedScope || 'MINE').toUpperCase();
  const list: Array<{ value: 'MINE' | 'DEPT' | 'ALL'; label: string }> = [{ value: 'MINE', label: '我负责的' }];
  if (max === 'ALL') {
    list.push({ value: 'ALL', label: '全部任务' });
  } else if (max === 'DEPT') {
    list.push({ value: 'DEPT', label: '全部任务' });
  }
  return list;
});

const selectedGroupBreadcrumb = computed(() => {
  if (!query.groupId) return '';
  const targetKey = String(query.groupId);
  const findPath = (nodes: Api.Integration.JobGroupNode[], trail: string[]): string[] | null => {
    for (const n of nodes) {
      const next = [...trail, n.groupName];
      if (String(n.groupId) === targetKey) return next;
      if (n.children?.length) {
        const hit = findPath(n.children, next);
        if (hit) return hit;
      }
    }
    return null;
  };
  const parts = findPath(groupTree.value, []);
  return parts ? parts.join(' / ') : '';
});

const activeTags = computed(() => tags.value.filter(t => (t.status || 'ACTIVE') === 'ACTIVE'));
const selectedTagObj = computed(() => activeTags.value.find(t => String(t.tagId) === String(query.tagId)) || null);

const governanceToolOptions = computed<DropdownOption[]>(() => {
  const items: DropdownOption[] = [];
  if (canBatchImport.value) {
    items.push({ label: '整库批量接入', key: 'batch-import' });
  }
  items.push({ label: '公共管理列模板', key: 'pub-col-templates' });
  items.push({ label: '虚拟表结构管理', key: 'virtual-tables' });
  items.push({ label: canManageTags.value ? '运营标签治理' : '标签配额与审计', key: 'tag-governance' });
  return items;
});

function handleGovernanceToolSelect(key: string) {
  if (key === 'batch-import') batchImportShow.value = true;
  else if (key === 'pub-col-templates') pubColTplModalShow.value = true;
  else if (key === 'virtual-tables') vtableDrawerShow.value = true;
  else if (key === 'tag-governance') tagGovModalShow.value = true;
}

const currentFilterCriteria = computed<Api.Integration.JobFilterCriteria>(() => ({
  viewScope: effectiveScope.value,
  groupId: query.groupId || undefined,
  tagId: query.tagId || undefined,
  runShape: query.runShape !== 'ALL' ? query.runShape : undefined,
  keyword: query.keyword.trim() || undefined,
  jobMode: query.jobMode || undefined,
  pipelineStage: query.pipelineStage || undefined,
  publishStatus: query.publishStatus || undefined,
  submitChannel: query.submitChannel || undefined,
  lastRunStatus: query.lastRunStatus || undefined,
  onlyFailed: query.onlyFailed || undefined,
  importBatchId: query.importBatchId || undefined
}));

const safePaginationItemCount = computed(() => Math.min(total.value, MAX_SAFE_PAGINATION_ITEMS));
const isDeepPaginationCapped = computed(() => total.value > MAX_SAFE_PAGINATION_ITEMS);

function inferSourceDsName(job: Api.Integration.JobDefinition): string {
  return job.sourceDsName || '';
}

function inferTargetDsName(job: Api.Integration.JobDefinition): string {
  return job.targetDsName || '';
}

function inferSourceType(job: Api.Integration.JobDefinition): string {
  if (job.sourceDsType) return job.sourceDsType.toLowerCase();
  const s = (job.sourceTableName || '').toLowerCase();
  if (s.includes('kafka')) return 'kafka';
  if (s.includes('s3') || s.includes('minio')) return 's3';
  if (job.sourceVtableId) return 'generic';
  return 'postgresql';
}

function inferTargetType(job: Api.Integration.JobDefinition): string {
  if (job.targetDsType) return job.targetDsType.toLowerCase();
  const t = (job.targetTableName || '').toLowerCase();
  if (t.includes('doris') || t.includes('ods_') || t.includes('dwd_')) return 'doris';
  return 'postgresql';
}

function syncModeShort(job: Api.Integration.JobDefinition): string {
  if (job.jobMode === 'MULTI_TABLE') return '整库多表';
  if (job.jobMode === 'STREAMING' || job.syncType === 'CDC') return '实时任务';
  if (job.executionMode === 'ONCE') return '一次性任务';
  if (job.syncType === 'FULL') return '全量任务';
  return '增量任务';
}

const totalFailedJobs = computed(() => {
  if (summary.value.failedJobs !== undefined) return Number(summary.value.failedJobs);
  return rows.value.filter(r => r.lastRunStatus === 'FAILED').length;
});

const activeTelemetrySlot = computed<'PUBLISHED' | 'FAILED' | null>(() => {
  if (query.onlyFailed || query.lastRunStatus === 'FAILED') return 'FAILED';
  if (query.publishStatus === 'PUBLISHED') return 'PUBLISHED';
  return null;
});

const advancedFilterChips = computed(() => {
  const chips: Array<{ key: 'jobMode' | 'publishStatus' | 'pipelineStage' | 'submitChannel'; label: string }> = [];
  if (query.jobMode) {
    const label = jobModeOptions.find(o => o.value === query.jobMode)?.label || query.jobMode;
    chips.push({ key: 'jobMode', label: `模式：${label}` });
  }
  if (query.publishStatus) {
    const label = publishStatusOptions.find(o => o.value === query.publishStatus)?.label || query.publishStatus;
    chips.push({ key: 'publishStatus', label: `发布：${label}` });
  }
  if (query.pipelineStage) {
    const label = STAGE_SHORT[query.pipelineStage] || query.pipelineStage;
    chips.push({ key: 'pipelineStage', label: `分层：${label}` });
  }
  if (query.submitChannel) {
    const label = CHANNEL_SHORT[query.submitChannel] || query.submitChannel;
    chips.push({ key: 'submitChannel', label: `通道：${label}` });
  }
  return chips;
});

const hasActiveFilters = computed(
  () =>
    Boolean(query.groupId) ||
    Boolean(query.tagId) ||
    query.runShape !== 'ALL' ||
    query.onlyFailed ||
    Boolean(query.lastRunStatus) ||
    Boolean(query.keyword.trim()) ||
    Boolean(query.importBatchId) ||
    advancedFilterChips.value.length > 0
);

const isStale = computed(() => initialized.value && loading.value);

const tableThemeOverrides = computed<DataTableProps['themeOverrides']>(() =>
  themeStore.darkMode
    ? {
        thColor: '#202125',
        thTextColor: '#98a2b3',
        thFontWeight: '500',
        thPaddingSmall: '7px 14px',
        thPaddingMedium: '9px 14px',
        tdColor: '#1c1c1e',
        tdColorHover: '#24252a',
        tdPaddingSmall: '8px 14px',
        tdPaddingMedium: '10px 14px',
        borderColor: 'rgba(255, 255, 255, 0.07)'
      }
    : {
        thColor: '#fafbfc',
        thTextColor: '#526074',
        thFontWeight: '500',
        thPaddingSmall: '7px 14px',
        thPaddingMedium: '9px 14px',
        tdColor: '#ffffff',
        tdColorHover: '#f8fafc',
        tdPaddingSmall: '8px 14px',
        tdPaddingMedium: '10px 14px',
        borderColor: 'rgba(15, 23, 42, 0.06)'
      }
);

function formatCompactRows(n?: number | null): string {
  const val = Number(n ?? 0);
  if (val >= 100_000_000) return `${(val / 100_000_000).toFixed(2)}亿`;
  if (val >= 10_000) return `${(val / 10_000).toFixed(1)}万`;
  return val.toLocaleString('zh-CN');
}

function formatFullTime(raw?: string | null): string {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ');
  return s.length >= 19 ? s.slice(0, 19) : s;
}

function formatDateMinute(raw?: string | null): string {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ');
  return s.length >= 16 ? s.slice(5, 16) : s;
}

function isTodayTime(raw?: string | null): boolean {
  if (!raw) return false;
  const s = String(raw).replace('T', ' ');
  const now = new Date();
  const todayPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return s.startsWith(todayPrefix);
}

function formatShortRunTime(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).replace('T', ' ');
  if (isTodayTime(s) && s.length >= 16) {
    return `今日 ${s.slice(11, 16)}`;
  }
  return s.length >= 16 ? s.slice(5, 16) : s;
}

function resolveOwnerName(row: Api.Integration.JobDefinition): string {
  if (row.ownerName && row.ownerName.trim() && row.ownerName !== 'system') return row.ownerName.trim();
  if (row.createByName && row.createByName.trim()) return row.createByName.trim();
  return '系统内置';
}

function publishText(status: string): string {
  if (status === 'PUBLISHED') return '已发布';
  if (status === 'OFFLINE') return '已下线';
  return '草稿';
}

function rowClassName(row: Api.Integration.JobDefinition): string {
  if (inspectDrawerShow.value && inspectedJob.value && String(inspectedJob.value.jobId) === String(row.jobId)) {
    return 'int-row-selected';
  }
  return '';
}

function clearSelection() {
  checkedRowKeys.value = [];
  selectAllMatching.value = false;
}

async function loadTreeAndMeta() {
  treeLoading.value = true;
  try {
    const [treeRes, tagsRes] = await Promise.all([
      fetchIntJobGroupTree({
        viewScope: query.viewScope || undefined,
        includeEmpty: true
      }),
      fetchIntJobTags()
    ]);
    if (!treeRes.error && treeRes.data) {
      groupTree.value = treeRes.data.tree || [];
      treeTotalJobs.value = treeRes.data.totalJobs || 0;
      treeFailedJobs.value = treeRes.data.failedJobs || 0;
      if (treeRes.data.scope) {
        scopeMeta.value = treeRes.data.scope;
        if (!query.viewScope) {
          const eff = (treeRes.data.scope.effectiveScope || 'ALL').toUpperCase();
          const max = (treeRes.data.scope.maxAllowedScope || 'ALL').toUpperCase();
          query.viewScope = eff === 'MINE' ? 'MINE' : max === 'ALL' ? 'ALL' : (eff as 'MINE' | 'DEPT' | 'ALL');
        }
      }
    }
    if (!tagsRes.error && tagsRes.data) {
      tags.value = tagsRes.data;
    }
  } finally {
    treeLoading.value = false;
  }
}

async function loadOwners() {
  const { data, error } = await fetchIntJobOwnerOptions();
  if (!error && data) {
    owners.value = data;
  }
}

function syncQueryToUrl() {
  if (route.path !== '/integration/jobs') return;
  const nextQuery: Record<string, string> = {};
  if (query.viewScope) nextQuery.scope = query.viewScope;
  if (query.groupId) nextQuery.groupId = String(query.groupId);
  if (query.runShape && query.runShape !== 'ALL') nextQuery.shape = query.runShape;
  if (query.tagId) nextQuery.tagId = String(query.tagId);
  if (query.onlyFailed) nextQuery.onlyFailed = '1';
  if (query.keyword.trim()) nextQuery.keyword = query.keyword.trim();
  if (query.pageNum > 1) nextQuery.page = String(query.pageNum);
  if (query.pageSize !== 20) nextQuery.size = String(query.pageSize);

  const curKeys = ['scope', 'groupId', 'shape', 'tagId', 'onlyFailed', 'keyword', 'page', 'size'];
  const same = curKeys.every(k => String(route.query[k] ?? '') === String(nextQuery[k] ?? ''));
  if (!same) {
    router.replace({ path: route.path, query: nextQuery });
  }
}

function hydrateQueryFromRoute() {
  const q = route.query;
  const sc = String(q.scope || '').toUpperCase();
  if (sc === 'MINE' || sc === 'DEPT' || sc === 'ALL') {
    query.viewScope = sc;
  }
  const gid = String(q.groupId || '').trim();
  query.groupId = gid || null;
  const sh = String(q.shape || '').toUpperCase();
  query.runShape = sh === 'ONCE' || sh === 'FULL' || sh === 'INCREMENT' || sh === 'REALTIME' ? sh : 'ALL';
  const tid = String(q.tagId || '').trim();
  query.tagId = tid || null;
  query.onlyFailed = q.onlyFailed === '1' || q.onlyFailed === 'true';
  query.keyword = String(q.keyword || '');
  const p = Number(q.page);
  query.pageNum = Number.isInteger(p) && p >= 1 ? p : 1;
  const ps = Number(q.size);
  query.pageSize = ps === 50 || ps === 100 ? ps : 20;
}

async function loadData() {
  const seq = ++requestSeq;
  loading.value = true;
  fetchError.value = '';
  try {
    const reqScope = query.viewScope || undefined;
    const baseFilter = {
      viewScope: reqScope,
      groupId: query.groupId || undefined,
      tagId: query.tagId || undefined,
      keyword: query.keyword.trim() || undefined,
      jobMode: query.jobMode || undefined,
      pipelineStage: query.pipelineStage || undefined,
      publishStatus: query.publishStatus || undefined,
      submitChannel: query.submitChannel || undefined,
      lastRunStatus: query.lastRunStatus || undefined,
      onlyFailed: query.onlyFailed || undefined,
      importBatchId: query.importBatchId || undefined
    };
    const [pageRes, sumRes, shapeRes] = await Promise.all([
      fetchIntJobPage({
        ...baseFilter,
        runShape: query.runShape !== 'ALL' ? query.runShape : undefined,
        pageNum: query.pageNum,
        pageSize: query.pageSize
      }),
      fetchIntJobSummary({
        viewScope: reqScope,
        groupId: query.groupId || undefined
      }),
      fetchIntJobShapeCounts(baseFilter)
    ]);
    if (seq !== requestSeq) return;
    if (!pageRes.error && pageRes.data) {
      rows.value = pageRes.data.rows || [];
      total.value = pageRes.data.total || 0;
      initialized.value = true;
      if (inspectedJob.value) {
        const refreshed = rows.value.find(r => String(r.jobId) === String(inspectedJob.value?.jobId));
        if (refreshed) inspectedJob.value = refreshed;
      }
    } else {
      fetchError.value = '同步任务列表加载失败，请点击重试';
    }
    if (!sumRes.error && sumRes.data) {
      summary.value = sumRes.data;
      if (sumRes.data.scope) {
        scopeMeta.value = sumRes.data.scope;
      }
    }
    if (!shapeRes.error && shapeRes.data) {
      shapeCounts.value = shapeRes.data;
    }
  } catch {
    if (seq === requestSeq) {
      fetchError.value = '同步任务列表加载失败，请点击重试';
    }
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
    }
  }
}

async function refreshAll() {
  clearSelection();
  await Promise.all([loadTreeAndMeta(), loadData()]);
}

function handleSearch() {
  query.pageNum = 1;
  clearSelection();
  syncQueryToUrl();
  loadData();
}

function handleKeywordInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    handleSearch();
  }, 240);
}

function handleScopeChange(nextScope: 'MINE' | 'DEPT' | 'ALL') {
  if (query.viewScope === nextScope) return;
  query.viewScope = nextScope;
  query.pageNum = 1;
  clearSelection();
  syncQueryToUrl();
  Promise.all([loadTreeAndMeta(), loadData()]);
}

function handleSelectGroup(groupId: CommonType.IdType | null) {
  query.groupId = groupId;
  query.pageNum = 1;
  mobileTreeDrawerShow.value = false;
  clearSelection();
  syncQueryToUrl();
  loadData();
}

function handleSelectShape(nextShape: Api.Integration.RunShapeKey) {
  if (query.runShape === nextShape) return;
  query.runShape = nextShape;
  handleSearch();
}

function handleToggleTag(tagId: CommonType.IdType) {
  query.tagId = String(query.tagId) === String(tagId) ? null : tagId;
  handleSearch();
}

function handleToggleFailedOnly() {
  query.onlyFailed = !query.onlyFailed;
  query.lastRunStatus = null;
  handleSearch();
}

function handleSummaryShortcut(kind: 'ALL' | 'PUBLISHED' | 'FAILED' | 'STREAM') {
  if (kind === 'ALL') {
    handleReset();
    return;
  }
  if (kind === 'PUBLISHED') {
    query.onlyFailed = false;
    query.lastRunStatus = null;
    query.publishStatus = query.publishStatus === 'PUBLISHED' ? null : 'PUBLISHED';
  } else if (kind === 'FAILED') {
    query.onlyFailed = !query.onlyFailed;
    query.lastRunStatus = null;
  } else if (kind === 'STREAM') {
    query.runShape = query.runShape === 'REALTIME' ? 'ALL' : 'REALTIME';
  }
  handleSearch();
}

function clearAdvancedChip(key: 'jobMode' | 'publishStatus' | 'pipelineStage' | 'submitChannel') {
  query[key] = null;
  handleSearch();
}

function clearAdvancedFilters() {
  query.jobMode = null;
  query.publishStatus = null;
  query.pipelineStage = null;
  query.submitChannel = null;
  handleSearch();
}

function handleReset() {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
  query.groupId = null;
  query.tagId = null;
  query.runShape = 'ALL';
  query.keyword = '';
  query.jobMode = null;
  query.pipelineStage = null;
  query.publishStatus = null;
  query.submitChannel = null;
  query.lastRunStatus = null;
  query.onlyFailed = false;
  query.importBatchId = null;
  query.pageNum = 1;
  clearSelection();
  syncQueryToUrl();
  loadData();
}

async function handleQuickSelect(item: Api.Integration.JobQuickSearchItem) {
  const inCurrent = rows.value.find(r => String(r.jobId) === String(item.jobId));
  if (inCurrent) {
    openInspect(inCurrent);
    return;
  }
  const { data, error } = await fetchIntJobDetail(item.jobId);
  if (!error && data?.job) {
    openInspect(data.job);
  }
}

function openBatchHandover() {
  handoverMode.value = selectAllMatching.value ? 'BY_FILTER' : 'SELECTED';
  handoverTargetIds.value = checkedRowKeys.value.map(k => String(k));
  handoverGroupTarget.value = null;
  handoverModalShow.value = true;
}

function openSingleHandover(job: Api.Integration.JobDefinition) {
  handoverMode.value = 'SELECTED';
  handoverTargetIds.value = [job.jobId];
  handoverGroupTarget.value = null;
  handoverModalShow.value = true;
}

function openGroupHandover(group: Api.Integration.JobGroupNode) {
  handoverMode.value = 'BY_GROUP';
  handoverTargetIds.value = [];
  handoverGroupTarget.value = group;
  handoverModalShow.value = true;
}

function openBatchMoveGroup() {
  moveGroupMode.value = selectAllMatching.value ? 'BY_FILTER' : 'SELECTED';
  moveGroupTargetIds.value = checkedRowKeys.value.map(k => String(k));
  moveGroupModalShow.value = true;
}

function openSingleMoveGroup(job: Api.Integration.JobDefinition) {
  moveGroupMode.value = 'SELECTED';
  moveGroupTargetIds.value = [job.jobId];
  moveGroupModalShow.value = true;
}

function openAssignTagsModal(jobIds: CommonType.IdType[], currentTagIds: CommonType.IdType[] = []) {
  tagTargetJobIds.value = jobIds;
  tagSelectedIds.value = currentTagIds.map(id => String(id));
  tagAssignMode.value = jobIds.length > 1 ? 'ADD' : 'REPLACE';
  tagModalShow.value = true;
}

async function submitAssignTags() {
  if (tagSelectedIds.value.length > 5) {
    window.$message?.warning('单任务最多绑定 5 个运营标签');
    return;
  }
  savingTags.value = true;
  try {
    const { error } = await fetchAssignIntJobTags({
      jobIds: tagTargetJobIds.value,
      tagIds: tagSelectedIds.value,
      mode: tagAssignMode.value
    });
    if (!error) {
      window.$message?.success('运营标签已更新');
      tagModalShow.value = false;
      await refreshAll();
    }
  } finally {
    savingTags.value = false;
  }
}

function handleBatchImportDone(result: Api.Integration.JobBatchImportResult) {
  if (result.groupId) {
    query.groupId = result.groupId;
  }
  query.importBatchId = result.importBatchId;
  query.pageNum = 1;
  refreshAll();
}

function openStudio(
  jobId: CommonType.IdType,
  tab?: 'editor' | 'runs' | 'reconcile' | 'versions',
  mode?: 'form' | 'canvas' | 'code'
) {
  router.push({
    path: '/integration/canvas',
    query: {
      jobId: String(jobId),
      ...(tab ? { tab } : {}),
      ...(mode ? { editorMode: mode } : {})
    }
  });
}

function openInspect(job: Api.Integration.JobDefinition) {
  inspectedJob.value = job;
  inspectDrawerShow.value = true;
}

function handleSceneLaunch(payload: CreateScenePayload) {
  router.push({
    path: '/integration/canvas',
    query: {
      action: 'create',
      scene: payload.scene,
      ...(payload.jobName ? { jobName: payload.jobName } : {}),
      ...(payload.templateCode ? { templateCode: payload.templateCode } : {})
    }
  });
}

function getRunDisabledReason(publishStatus?: string | null): string | undefined {
  if (publishStatus === 'PUBLISHED') return undefined;
  if (publishStatus === 'OFFLINE') {
    return '任务已下线停用，请先重新发布上线（可关闭定时调度仅作人工补数）';
  }
  return '草稿任务尚未发布，请先发布上线后再运行（开发验证请进工作台使用「试运行」）';
}

async function handleRunNow(job: Api.Integration.JobDefinition) {
  if (runningJobId.value !== null) return;
  const blockedReason = getRunDisabledReason(job.publishStatus);
  if (blockedReason) {
    window.$message?.warning(blockedReason);
    return;
  }
  runningJobId.value = job.jobId;
  try {
    const { data, error } = await fetchRunIntJob(job.jobId);
    if (!error && data) {
      window.$message?.success(`已触发执行「${job.jobName}」，批次号：${data.batchNo}`);
      await refreshAll();
    }
  } finally {
    runningJobId.value = null;
  }
}

function openPublishModal(job: Api.Integration.JobDefinition) {
  publishTarget.value = job;
  publishOpts.syncToDolphin = job.submitChannel.startsWith('DOLPHIN');
  publishOpts.onlineSchedule = Boolean(job.cronExpr && job.submitChannel.startsWith('DOLPHIN'));
  publishErrorMsg.value = '';
  publishModalShow.value = true;
}

function handlePublishModalToggle(show: boolean) {
  publishModalShow.value = show;
  if (!show) {
    publishErrorMsg.value = '';
  }
}

function openPublishTargetInStudio() {
  if (!publishTarget.value) return;
  const targetId = publishTarget.value.jobId;
  publishModalShow.value = false;
  publishErrorMsg.value = '';
  openStudio(targetId);
}

async function confirmPublish() {
  if (!publishTarget.value || publishing.value) return;
  publishing.value = true;
  publishErrorMsg.value = '';
  try {
    const { data, error } = await fetchPublishIntJob(
      publishTarget.value.jobId,
      publishOpts.syncToDolphin,
      publishOpts.onlineSchedule
    );
    if (!error && data) {
      if (data.publishDegraded) {
        window.$message?.warning(data.publishMessage || '任务已发布，但远端调度同步降级', { duration: 6000 });
      } else {
        window.$message?.success(data.publishMessage || '同步任务已发布上线');
      }
      publishModalShow.value = false;
      publishErrorMsg.value = '';
      refreshAll();
    } else {
      const errMsg = extractRequestErrorMessage(error, '同步任务发布失败，请检查任务配置或定时调度引擎状态');
      publishErrorMsg.value = errMsg;
      if (!isRequestErrorNotified(error)) {
        window.$message?.error(errMsg, {
          duration: 6000,
          closable: true,
          keepAliveOnHover: true
        });
      }
    }
  } finally {
    publishing.value = false;
  }
}

function handleOffline(job: Api.Integration.JobDefinition) {
  window.$dialog?.warning({
    title: '下线同步任务',
    content: `确定下线「${job.jobName}」（${job.jobCode}）并暂停其关联调度吗？`,
    positiveText: '下线任务',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchOfflineIntJob(job.jobId);
      if (!error) {
        window.$message?.success(`同步任务「${job.jobName}」已下线`);
        refreshAll();
      }
    }
  });
}

function handleDelete(job: Api.Integration.JobDefinition) {
  window.$dialog?.warning({
    title: '删除同步任务',
    content: `删除后无法恢复草稿配置，确定删除「${job.jobName}」（${job.jobCode}）吗？`,
    positiveText: '删除任务',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchDeleteIntJob(job.jobId);
      if (!error) {
        window.$message?.success('同步任务已删除');
        if (String(inspectedJob.value?.jobId) === String(job.jobId)) {
          inspectDrawerShow.value = false;
        }
        refreshAll();
      }
    }
  });
}

function getMoreOptions(job: Api.Integration.JobDefinition): DropdownOption[] {
  const opts: DropdownOption[] = [
    { label: '进入工作台', key: 'studio' },
    { label: '数据对账', key: 'reconcile' },
    { label: '运行实例与日志', key: 'runs' },
    { label: '增量水位与版本', key: 'versions' }
  ];
  if (canEditJob.value || canHandoverOwners.value) {
    opts.push({ type: 'divider', key: 'd-gov' });
    if (canEditJob.value) {
      opts.push({ label: '调整目录归属', key: 'move-group' });
      opts.push({ label: '配置运营标签', key: 'assign-tags' });
    }
    if (canHandoverOwners.value) {
      opts.push({ label: '转交责任人', key: 'handover' });
    }
  }
  if (canPublishJob.value) {
    opts.push({ type: 'divider', key: 'd1' });
    opts.push(
      job.publishStatus === 'PUBLISHED' ? { label: '下线任务', key: 'offline' } : { label: '发布上线', key: 'publish' }
    );
  }
  if (canRemoveJob.value && job.publishStatus !== 'PUBLISHED') {
    opts.push({
      label: '删除任务',
      key: 'delete',
      props: { style: { color: '#C81E2B' } }
    });
  }
  return opts;
}

function handleMoreAction(key: string, job: Api.Integration.JobDefinition) {
  if (key === 'studio') openStudio(job.jobId);
  else if (key === 'reconcile') openStudio(job.jobId, 'reconcile');
  else if (key === 'runs') openStudio(job.jobId, 'runs');
  else if (key === 'versions') openStudio(job.jobId, 'versions');
  else if (key === 'move-group') openSingleMoveGroup(job);
  else if (key === 'assign-tags')
    openAssignTagsModal(
      [job.jobId],
      (job.tags || []).map(t => t.tagId)
    );
  else if (key === 'handover') openSingleHandover(job);
  else if (key === 'publish') openPublishModal(job);
  else if (key === 'offline') handleOffline(job);
  else if (key === 'delete') handleDelete(job);
}

function runStatusRank(status?: string) {
  if (status === 'FAILED') return 0;
  if (status === 'RUNNING') return 1;
  if (status === 'SUCCESS') return 2;
  return 3;
}

function renderRunLine(row: Api.Integration.JobDefinition) {
  const status = row.lastRunStatus;

  if (status === 'FAILED') {
    return h(
      'button',
      {
        type: 'button',
        title: '点击查看失败运行日志',
        class:
          'inline-flex h-22px cursor-pointer items-center gap-5px border-0 rd-6px bg-[#C81E2B]/10 px-7px text-12px font-600 text-[#C81E2B] transition-colors hover:bg-[#C81E2B]/16 focus-visible:outline-2 focus-visible:outline-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300 dark:hover:bg-rose-500/28',
        onClick: () => openStudio(row.jobId, 'runs')
      },
      [
        h('span', { class: 'h-6px w-6px shrink-0 rd-full bg-[#C81E2B] dark:bg-rose-400', 'aria-hidden': 'true' }),
        '执行失败'
      ]
    );
  }
  if (status === 'SUCCESS') {
    return h(
      'span',
      {
        class:
          'inline-flex items-center gap-5px whitespace-nowrap text-12.5px font-500 text-[#0F8A43] dark:text-emerald-400'
      },
      [
        h('span', { class: 'h-6px w-6px shrink-0 rd-full bg-[#0F8A43] dark:bg-emerald-400', 'aria-hidden': 'true' }),
        '最近成功'
      ]
    );
  }
  if (status === 'RUNNING') {
    return h(
      'span',
      { class: 'inline-flex items-center gap-5px whitespace-nowrap text-12.5px font-500 text-primary' },
      [h('span', { class: 'int-live-dot h-6px w-6px shrink-0 rd-full bg-primary', 'aria-hidden': 'true' }), '运行中']
    );
  }
  return h(
    'span',
    { class: 'inline-flex items-center gap-5px whitespace-nowrap text-12.5px text-[#526074] dark:text-[#98A2B3]' },
    [
      h('span', { class: 'h-6px w-6px shrink-0 rd-full bg-[#CBD5E1] dark:bg-white/25', 'aria-hidden': 'true' }),
      '尚未运行'
    ]
  );
}

function renderMoreDotsSvg() {
  return h(
    'svg',
    {
      class: 'h-15px w-15px',
      viewBox: '0 0 24 24',
      fill: 'currentColor',
      'aria-hidden': 'true'
    },
    [
      h('circle', { cx: '6', cy: '12', r: '1.75' }),
      h('circle', { cx: '12', cy: '12', r: '1.75' }),
      h('circle', { cx: '18', cy: '12', r: '1.75' })
    ]
  );
}

const tableColumns = computed<DataTableColumns<Api.Integration.JobDefinition>>(() => {
  const cols: DataTableColumns<Api.Integration.JobDefinition> = [];
  if (canEditJob.value || canHandoverOwners.value) {
    cols.push({
      type: 'selection',
      width: 38,
      fixed: 'left'
    });
  }
  cols.push(
    {
      title: '任务名称',
      key: 'jobName',
      minWidth: 196,
      width: 218,
      sorter: (a, b) => a.jobName.localeCompare(b.jobName, 'zh-CN'),
      render: row => {
        const shapeBadge = resolveShapeBadge(row.runShape);
        const jobTags = (row.tags || []).slice(0, 2);
        return h('div', { class: 'flex min-w-0 flex-col gap-3px' }, [
          h(
            'button',
            {
              type: 'button',
              title: row.jobName,
              class:
                'min-w-0 w-fit max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-13px font-600 leading-18px text-[#0F172A] transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary dark:text-slate-100',
              onClick: () => openStudio(row.jobId)
            },
            row.jobName
          ),
          h(
            'div',
            { class: 'flex min-w-0 flex-wrap items-center gap-5px text-11.5px text-[#526074] dark:text-[#98A2B3]' },
            [
              h('span', { class: 'truncate font-mono tabular-nums' }, row.jobCode),
              h(
                'span',
                { class: `shrink-0 rd-4px px-5px py-0.5px text-10.5px font-500 leading-15px ${shapeBadge.cls}` },
                shapeBadge.label
              ),
              ...jobTags.map(t =>
                h(
                  'span',
                  {
                    class: `shrink-0 rd-4px px-5px py-0.5px text-10.5px font-500 leading-15px ${TAG_TONE_CLS[t.colorToken] || TAG_TONE_CLS.blue}`
                  },
                  t.tagName
                )
              )
            ]
          )
        ]);
      }
    },
    {
      title: '数据链路（源端 → 目标端）',
      key: 'pipeline',
      minWidth: 240,
      render: row =>
        h(IntPipelineBadge, {
          sourceType: inferSourceType(row),
          sourceDsName: inferSourceDsName(row),
          sourceName: row.sourceTableName,
          targetType: inferTargetType(row),
          targetDsName: inferTargetDsName(row),
          targetName: row.targetTableName,
          syncType: row.syncType,
          jobMode: row.jobMode
        })
    },
    {
      title: '运行与今日入库',
      key: 'status',
      width: 168,
      sorter: (a, b) => runStatusRank(a.lastRunStatus) - runStatusRank(b.lastRunStatus),
      render: row => {
        const runTime = formatShortRunTime(row.lastRunTime);
        const rowsVal = Number(row.todayRows || 0);
        const dirtyVal = Number(row.todayDirtyRows || 0);
        const ranToday = isTodayTime(row.lastRunTime) || rowsVal > 0 || dirtyVal > 0;
        const hasHistoryRun = Boolean(row.lastRunTime);
        return h('div', { class: 'flex min-w-0 flex-col gap-3px tabular-nums' }, [
          h('div', { class: 'flex items-center gap-6px whitespace-nowrap' }, [
            renderRunLine(row),
            ranToday
              ? h(
                  'span',
                  { class: 'font-mono text-12px font-600 text-[#0F172A] dark:text-slate-100' },
                  `${formatCompactRows(rowsVal)} 行`
                )
              : null
          ]),
          h(
            'div',
            {
              class: 'flex items-center gap-5px whitespace-nowrap text-11.5px text-[#526074] dark:text-[#98A2B3]',
              title: row.lastRunTime ? `最近运行：${formatFullTime(row.lastRunTime)}` : '等待首次触发'
            },
            hasHistoryRun || ranToday
              ? [
                  h('span', { class: 'font-mono' }, runTime || '今日'),
                  dirtyVal > 0
                    ? h(
                        'span',
                        {
                          class:
                            'rd-4px bg-[#B45309]/10 px-4px py-0.5px text-10.5px font-500 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300'
                        },
                        `脏 ${formatCompactRows(dirtyVal)}`
                      )
                    : h('span', { class: 'opacity-85' }, ranToday ? '· 今日入库' : '· 今日未运行')
                ]
              : [h('span', { class: 'opacity-80' }, '等待首次触发')]
          )
        ]);
      }
    },
    {
      title: '发布与责任',
      key: 'createTime',
      width: 124,
      sorter: (a, b) => String(a.createTime || '').localeCompare(String(b.createTime || '')),
      render: row => {
        const owner = resolveOwnerName(row);
        const updater = row.updateByName || owner;
        const channelLabel = CHANNEL_SHORT[row.submitChannel] || row.submitChannel;
        const scheduleShort = row.cronExpr ? '定时' : row.jobMode === 'STREAMING' ? '常驻' : '手动';
        const pubBadgeCls =
          row.publishStatus === 'PUBLISHED'
            ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
            : row.publishStatus === 'OFFLINE'
              ? 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/18 dark:text-amber-300'
              : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]';
        return h(
          NTooltip,
          { placement: 'top', delay: 160 },
          {
            trigger: () =>
              h('div', { class: 'flex flex-col gap-3px whitespace-nowrap' }, [
                h('div', { class: 'flex items-center gap-5px' }, [
                  h(
                    'span',
                    { class: `w-fit rd-4px px-5.5px py-0.5px text-11px font-500 leading-15px ${pubBadgeCls}` },
                    publishText(row.publishStatus)
                  ),
                  h('span', { class: 'text-11.5px text-[#526074] dark:text-[#98A2B3]' }, scheduleShort)
                ]),
                h('span', { class: 'truncate text-11.5px text-[#526074] tabular-nums dark:text-[#98A2B3]' }, [
                  owner,
                  row.createTime ? ` · ${formatDateMinute(row.createTime).slice(0, 5)}` : ''
                ])
              ]),
            default: () =>
              h('div', { class: 'text-12px leading-relaxed tabular-nums' }, [
                h('div', {}, `执行通道：${CHANNEL_FULL[row.submitChannel] || channelLabel}`),
                h(
                  'div',
                  {},
                  `调度策略：${row.cronExpr ? `${row.cronExpr}（${SCHEDULE_STATUS_LABEL[row.scheduleStatus] || row.scheduleStatus}）` : row.jobMode === 'STREAMING' ? '实时常驻' : '手动触发'}`
                ),
                h('div', {}, `数据分层：${STAGE_SHORT[row.pipelineStage] || row.pipelineStage}`),
                h('div', {}, `责任人：${owner}${row.createDeptName ? ` · ${row.createDeptName}` : ''}`),
                row.groupBreadcrumb ? h('div', {}, `归属目录：${row.groupBreadcrumb}`) : null,
                h('div', {}, `最近更新：${updater} · ${formatFullTime(row.updateTime)}`)
              ])
          }
        );
      }
    },
    {
      title: '操作',
      key: 'actions',
      width: 138,
      align: 'right',
      fixed: 'right',
      render: row =>
        h('div', { class: 'inline-flex items-center justify-end gap-4px whitespace-nowrap' }, [
          canRunJob.value
            ? row.publishStatus !== 'PUBLISHED'
              ? h(
                  NTooltip,
                  { placement: 'top', delay: 150 },
                  {
                    trigger: () =>
                      h(
                        NButton,
                        {
                          size: 'tiny',
                          quaternary: true,
                          class: 'int-row-run-btn is-disabled !h-26px !rd-6px !px-9px !text-12px',
                          disabled: true
                        },
                        () => '运行'
                      ),
                    default: () => getRunDisabledReason(row.publishStatus)
                  }
                )
              : h(
                  NButton,
                  {
                    size: 'tiny',
                    secondary: true,
                    type: 'primary',
                    class: 'int-row-run-btn !h-26px !rd-6px !px-9px !text-12px !font-500',
                    loading: String(runningJobId.value) === String(row.jobId),
                    onClick: () => handleRunNow(row)
                  },
                  () => '运行'
                )
            : null,
          h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              class: 'int-row-detail-btn !h-26px !rd-6px !px-7px !text-12px',
              onClick: () => openInspect(row)
            },
            () => '详情'
          ),
          h(
            NDropdown,
            {
              trigger: 'click',
              placement: 'bottom-end',
              options: getMoreOptions(row),
              onSelect: (k: string) => handleMoreAction(k, row)
            },
            {
              default: () =>
                h(
                  NButton,
                  {
                    size: 'tiny',
                    quaternary: true,
                    class: 'int-row-more-btn !h-26px !w-26px !rd-6px !px-0',
                    'aria-label': `更多操作：${row.jobName}`
                  },
                  () => renderMoreDotsSvg()
                )
            }
          )
        ])
    }
  );
  return cols;
});

function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    quickSearchShow.value = true;
    return;
  }
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase() || '';
    if (tag !== 'input' && tag !== 'textarea' && !target?.isContentEditable) {
      e.preventDefault();
      quickSearchShow.value = true;
    }
  }
}

function checkCrossModuleRedirect(): boolean {
  if (route.query.action === 'create') {
    router.replace({
      path: '/integration/canvas',
      query: { ...route.query }
    });
    return true;
  }
  return false;
}

watch(
  () => route.fullPath,
  () => {
    if (route.path === '/integration/jobs') {
      checkCrossModuleRedirect();
    }
  }
);

watch(checkedRowKeys, keys => {
  if (keys.length === 0) {
    selectAllMatching.value = false;
  }
});

onMounted(async () => {
  window.addEventListener('keydown', handleGlobalKeydown);
  if (checkCrossModuleRedirect()) return;
  hydrateQueryFromRoute();
  await Promise.all([loadTreeAndMeta(), loadData(), loadOwners()]);
});

onActivated(async () => {
  if (checkCrossModuleRedirect()) return;
  await Promise.all([loadTreeAndMeta(), loadData()]);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
});
</script>

<template>
  <div
    class="int-jobs-page min-h-520px w-full flex-col-stretch gap-8px overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 1. 顶部极简单层命令栏（46px）：标题 + 视角 + 轻量内联态势胶囊 + 统一搜索 + 治理工具 + 新建任务 -->
    <header class="int-shell flex shrink-0 flex-wrap items-center justify-between gap-x-10px gap-y-6px px-14px py-7px">
      <div class="flex min-w-0 flex-wrap items-center gap-10px">
        <h1 class="m-0 text-15.5px text-[#0F172A] font-600 leading-22px tracking-[-0.01em] dark:text-slate-100">
          同步任务
        </h1>

        <!-- 双段责任视角切换器（我负责的 / 全部任务） -->
        <div class="int-segmented" role="tablist" aria-label="责任视角切换">
          <button
            v-for="opt in scopeOptions"
            :key="opt.value"
            type="button"
            role="tab"
            :aria-selected="effectiveScope === opt.value"
            class="int-seg-btn focus-visible:outline-2 focus-visible:outline-primary"
            :class="{ 'is-selected': effectiveScope === opt.value }"
            @click="handleScopeChange(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>

        <!-- 轻量内联可穿透态势摘要（替代 4 格重复大卡片，零垂直浪费） -->
        <div
          class="hidden flex-wrap items-center gap-4px border-l border-[#0F172A]/[0.08] pl-10px text-12px tabular-nums xl:flex dark:border-white/10"
        >
          <button
            type="button"
            class="int-metric-pill"
            title="点击重置筛选查看当前视角全部任务"
            @click="handleSummaryShortcut('ALL')"
          >
            <span class="text-[#64748B] dark:text-[#98A2B3]">全部</span>
            <span class="font-mono text-[#0F172A] font-600 dark:text-slate-100">
              {{ summary.totalJobs.toLocaleString('zh-CN') }}
            </span>
          </button>
          <span class="text-[#CBD5E1] dark:text-white/15">·</span>
          <button
            type="button"
            class="int-metric-pill"
            :class="{ 'is-active': activeTelemetrySlot === 'PUBLISHED' }"
            title="点击直筛已发布上线任务"
            @click="handleSummaryShortcut('PUBLISHED')"
          >
            <span class="h-6px w-6px rd-full bg-[#0F8A43] dark:bg-emerald-400" aria-hidden="true" />
            <span class="text-[#64748B] dark:text-[#98A2B3]">已上线</span>
            <span class="font-mono text-[#0F172A] font-600 dark:text-slate-100">
              {{ summary.publishedJobs.toLocaleString('zh-CN') }}
            </span>
          </button>
          <span class="text-[#CBD5E1] dark:text-white/15">·</span>
          <button
            type="button"
            class="int-metric-pill"
            :class="{
              'is-danger': totalFailedJobs > 0,
              'is-danger-active': activeTelemetrySlot === 'FAILED'
            }"
            title="点击直筛最近执行失败任务"
            @click="handleSummaryShortcut('FAILED')"
          >
            <span
              class="h-6px w-6px rd-full"
              :class="totalFailedJobs > 0 ? 'bg-[#C81E2B] dark:bg-rose-400' : 'bg-[#CBD5E1] dark:bg-white/25'"
              aria-hidden="true"
            />
            <span>失败</span>
            <span class="font-mono font-600">{{ totalFailedJobs }}</span>
          </button>
          <span class="text-[#CBD5E1] dark:text-white/15">·</span>
          <button
            type="button"
            class="int-metric-pill"
            title="点击前往数据对账中心核验今日入库"
            @click="router.push({ path: '/governance/reconcile', query: { domain: 'INTEGRATION' } })"
          >
            <span class="text-[#64748B] dark:text-[#98A2B3]">今日</span>
            <span class="font-mono text-[#0F172A] font-600 dark:text-slate-100">
              {{ formatCompactRows(summary.todayRows) }} 行
            </span>
            <span
              v-if="summary.todayDirtyRows > 0"
              class="rd-full bg-[#B45309]/12 px-5px py-0.5px text-10.5px text-[#B45309] font-600 dark:bg-amber-500/20 dark:text-amber-300"
            >
              脏 {{ formatCompactRows(summary.todayDirtyRows) }}
            </span>
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <!-- 统一搜索框（集成本地实时过滤 + Ctrl+K 全局毫秒直达触发） -->
        <NInput
          v-model:value="query.keyword"
          size="small"
          clearable
          placeholder="搜索任务、表名或责任人"
          class="!w-210px xl:!w-248px"
          @input="handleKeywordInput"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        >
          <template #prefix>
            <icon-carbon-search class="text-14px text-[#526074] dark:text-[#98A2B3]" />
          </template>
          <template #suffix>
            <button
              type="button"
              title="打开全局快速定位（Ctrl+K 或 /）"
              class="int-kbd cursor-pointer transition-colors hover:border-primary/40 hover:text-primary"
              @click.stop="quickSearchShow = true"
            >
              Ctrl K
            </button>
          </template>
        </NInput>

        <!-- 治理工具统一收纳菜单（零功能删减：批量接入 / 公共管理列模板 / 虚拟表 / 标签治理） -->
        <NDropdown
          trigger="click"
          placement="bottom-end"
          :options="governanceToolOptions"
          @select="(k: string) => handleGovernanceToolSelect(k)"
        >
          <NButton size="small" secondary>
            <template #icon>
              <icon-carbon-settings class="text-14px" />
            </template>
            治理工具
            <icon-carbon-chevron-down class="ml-3px text-12px opacity-75" />
          </NButton>
        </NDropdown>

        <NButton v-if="canAddJob" size="small" type="primary" round @click="createSceneShow = true">
          <template #icon>
            <icon-carbon-add />
          </template>
          新建任务
        </NButton>
      </div>
    </header>

    <!-- 页级错误提示 -->
    <div
      v-if="fetchError"
      role="alert"
      class="flex shrink-0 items-center justify-between gap-10px rd-10px border border-[#C81E2B]/28 bg-[#C81E2B]/[0.06] px-14px py-9px text-12.5px text-[#C81E2B] dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
    >
      <span class="inline-flex items-center gap-6px">
        <icon-carbon-warning-alt class="shrink-0 text-15px" />
        {{ fetchError }}
      </span>
      <NButton size="tiny" type="error" secondary @click="loadData">重试</NButton>
    </div>

    <!-- 2. 左树右表一体化工作区（min-h-0 弹性视口锁定：表头吸顶内部滚动、分页栏常驻吸底、杜绝末行被淹没裁切） -->
    <section class="int-panel min-h-0 min-w-0 w-full flex flex-1 overflow-hidden">
      <!-- 左侧受控 3 层资产目录树（桌面 224px 舒展侧栏，独立滚动，可折叠，窄屏抽屉化） -->
      <div
        v-show="!treeCollapsed"
        class="hidden min-h-0 w-224px shrink-0 overflow-hidden rd-l-12px lg:flex lg:flex-col"
      >
        <JobGroupTreePanel
          :tree="groupTree"
          :selected-group-id="query.groupId"
          :total-jobs="treeTotalJobs"
          :failed-jobs="treeFailedJobs"
          :loading="treeLoading"
          :can-manage="canManageGroups"
          :can-handover="canHandoverOwners"
          :owners="owners"
          @select="handleSelectGroup"
          @refresh="refreshAll"
          @handover-group="openGroupHandover"
        />
      </div>

      <!-- 右侧任务表格与批量治理主工作区 -->
      <div class="min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden">
        <!-- 单层极简表头筛选条（42px）：目录折叠 + 5 态运行形态 + 仅看失败 + 标签浮层 + 高级筛选 + 刷新 -->
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-b border-[#0F172A]/[0.06] px-14px py-7px dark:border-white/8"
        >
          <div class="flex min-w-0 flex-wrap items-center gap-8px">
            <!-- 桌面折叠目录树（自动记忆偏好） -->
            <button
              type="button"
              class="int-icon-btn hidden lg:inline-flex"
              :title="treeCollapsed ? '展开资产目录树' : '收起资产目录树'"
              @click="toggleTreeCollapsed"
            >
              <icon-carbon-side-panel-open v-if="treeCollapsed" class="text-14px" />
              <icon-carbon-side-panel-close v-else class="text-14px" />
            </button>
            <!-- 窄屏打开目录抽屉 -->
            <NButton size="tiny" secondary class="lg:!hidden" @click="mobileTreeDrawerShow = true">
              <template #icon>
                <icon-carbon-folders />
              </template>
              目录
            </NButton>

            <!-- 5 态严格互斥运行形态快速视图 -->
            <div class="int-segmented" role="tablist" aria-label="运行形态快速视图">
              <button
                v-for="tab in RUN_SHAPE_TABS"
                :key="tab.key"
                type="button"
                role="tab"
                :aria-selected="query.runShape === tab.key"
                class="int-seg-btn tabular-nums focus-visible:outline-2 focus-visible:outline-primary"
                :class="{ 'is-selected': query.runShape === tab.key }"
                @click="handleSelectShape(tab.key)"
              >
                <span>{{ tab.label }}</span>
                <span class="ml-4px font-mono text-11px opacity-70">
                  {{ (shapeCounts[tab.key] ?? 0).toLocaleString('zh-CN') }}
                </span>
              </button>
            </div>

            <!-- 正交异常状态开关 -->
            <button
              type="button"
              class="int-tag-chip"
              :class="{ 'is-danger-active': query.onlyFailed }"
              @click="handleToggleFailedOnly"
            >
              <span>仅看失败</span>
              <span v-if="totalFailedJobs > 0" class="ml-3px font-mono text-10.5px font-600">
                {{ totalFailedJobs }}
              </span>
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-6px">
            <!-- 运营标签按需浮层（替代常驻 12 个标签排，点击即筛） -->
            <NPopover v-model:show="tagPopoverShow" trigger="click" placement="bottom-end" :width="320">
              <template #trigger>
                <NButton size="small" :type="selectedTagObj ? 'primary' : 'default'" secondary>
                  <template #icon>
                    <icon-carbon-tag-group class="text-14px" />
                  </template>
                  <span>{{ selectedTagObj ? selectedTagObj.tagName : '标签' }}</span>
                  <span v-if="!selectedTagObj && activeTags.length" class="ml-4px font-mono text-11px opacity-70">
                    {{ activeTags.length }}
                  </span>
                </NButton>
              </template>
              <div class="flex flex-col gap-10px p-4px">
                <div
                  class="flex items-center justify-between border-b border-[#0F172A]/[0.07] pb-8px dark:border-white/8"
                >
                  <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">按运营标签筛选</span>
                  <div class="flex items-center gap-6px">
                    <NButton
                      v-if="query.tagId"
                      size="tiny"
                      text
                      type="primary"
                      @click="
                        query.tagId = null;
                        handleSearch();
                      "
                    >
                      清除
                    </NButton>
                    <NButton
                      size="tiny"
                      text
                      @click="
                        tagPopoverShow = false;
                        tagGovModalShow = true;
                      "
                    >
                      {{ canManageTags ? '标签治理' : '配额审计' }}
                    </NButton>
                  </div>
                </div>
                <div v-if="activeTags.length" class="flex flex-wrap gap-6px">
                  <button
                    v-for="tag in activeTags"
                    :key="String(tag.tagId)"
                    type="button"
                    class="int-tag-chip"
                    :class="{ 'is-active': String(query.tagId) === String(tag.tagId) }"
                    @click="
                      handleToggleTag(tag.tagId);
                      tagPopoverShow = false;
                    "
                  >
                    <span>{{ tag.tagName }}</span>
                    <span v-if="tag.jobCount" class="ml-4px font-mono text-10.5px opacity-70">
                      {{ tag.jobCount }}
                    </span>
                  </button>
                </div>
                <div v-else class="py-10px text-center text-12px text-[#64748B]">暂无可用运营标签</div>
              </div>
            </NPopover>

            <NPopover v-model:show="filterPopoverShow" trigger="click" placement="bottom-end" :width="308">
              <template #trigger>
                <NButton size="small" :type="advancedFilterChips.length ? 'primary' : 'default'" secondary>
                  <template #icon>
                    <icon-carbon-filter />
                  </template>
                  筛选
                  <span
                    v-if="advancedFilterChips.length"
                    class="ml-4px inline-flex h-16px min-w-16px items-center justify-center rd-full bg-primary px-4px text-10.5px text-white font-600 leading-none tabular-nums"
                  >
                    {{ advancedFilterChips.length }}
                  </span>
                </NButton>
              </template>

              <div class="flex flex-col gap-12px p-4px">
                <div
                  class="flex items-center justify-between border-b border-[#0F172A]/[0.07] pb-8px dark:border-white/8"
                >
                  <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">筛选条件</span>
                  <NButton
                    v-if="advancedFilterChips.length"
                    size="tiny"
                    text
                    type="primary"
                    @click="clearAdvancedFilters"
                  >
                    清空全部
                  </NButton>
                </div>

                <div class="flex flex-col gap-4px">
                  <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
                    <IntTermHelp term="sync_mode" label="同步模式" />
                  </span>
                  <NSelect
                    v-model:value="query.jobMode"
                    :options="jobModeOptions"
                    size="small"
                    clearable
                    placeholder="全部模式"
                    @update:value="handleSearch"
                  />
                </div>

                <div class="flex flex-col gap-4px">
                  <span class="text-12px text-[#526074] dark:text-[#98A2B3]">发布状态</span>
                  <NSelect
                    v-model:value="query.publishStatus"
                    :options="publishStatusOptions"
                    size="small"
                    clearable
                    placeholder="全部状态"
                    @update:value="handleSearch"
                  />
                </div>

                <div class="flex flex-col gap-4px">
                  <span class="text-12px text-[#526074] dark:text-[#98A2B3]">数据分层</span>
                  <NSelect
                    v-model:value="query.pipelineStage"
                    :options="PIPELINE_STAGE_OPTIONS"
                    size="small"
                    clearable
                    placeholder="全部分层"
                    @update:value="handleSearch"
                  />
                </div>

                <div class="flex flex-col gap-4px">
                  <span class="text-12px text-[#526074] dark:text-[#98A2B3]">执行通道</span>
                  <NSelect
                    v-model:value="query.submitChannel"
                    :options="channelFilterOptions"
                    size="small"
                    clearable
                    placeholder="全部通道"
                    @update:value="handleSearch"
                  />
                </div>
              </div>
            </NPopover>

            <NTooltip trigger="hover">
              <template #trigger>
                <button
                  type="button"
                  class="int-icon-btn focus-visible:outline-2 focus-visible:outline-primary"
                  aria-label="刷新同步任务列表与目录树"
                  :disabled="loading"
                  @click="refreshAll"
                >
                  <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
                </button>
              </template>
              刷新目录树与任务统计
            </NTooltip>
          </div>
        </div>

        <!-- 跨页全选与批量治理浮条（仅勾选时出现） -->
        <div
          v-if="checkedRowKeys.length > 0"
          class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-b border-primary/20 bg-primary/[0.06] px-14px py-8px text-12.5px dark:border-primary/30 dark:bg-primary/14"
        >
          <div class="flex flex-wrap items-center gap-8px text-[#0F172A] dark:text-slate-100">
            <span class="font-600 tabular-nums">
              {{
                selectAllMatching
                  ? `已跨页全选当前筛选全部 ${total.toLocaleString('zh-CN')} 条任务`
                  : `已勾选当前页 ${checkedRowKeys.length} 条任务`
              }}
            </span>
            <NButton
              v-if="!selectAllMatching && total > checkedRowKeys.length"
              size="tiny"
              text
              type="primary"
              @click="selectAllMatching = true"
            >
              全选当前筛选全部 {{ total.toLocaleString('zh-CN') }} 条
            </NButton>
            <NButton v-else-if="selectAllMatching" size="tiny" text type="primary" @click="selectAllMatching = false">
              仅作用于当前页 {{ checkedRowKeys.length }} 条
            </NButton>
          </div>

          <div class="flex flex-wrap items-center gap-6px">
            <NButton v-if="canHandoverOwners" size="tiny" type="primary" secondary @click="openBatchHandover">
              转交责任人
            </NButton>
            <NButton v-if="canEditJob" size="tiny" secondary @click="openBatchMoveGroup">调整归属目录</NButton>
            <NButton
              v-if="canEditJob && !selectAllMatching"
              size="tiny"
              secondary
              @click="openAssignTagsModal(checkedRowKeys.map(k => String(k)))"
            >
              批量打标
            </NButton>
            <NButton size="tiny" quaternary @click="clearSelection">取消</NButton>
          </div>
        </div>

        <!-- 条件活跃筛选芯片条（仅当目录/标签/批次/高级筛选生效时按需出现，平时 0px 占位） -->
        <div
          v-if="selectedGroupBreadcrumb || selectedTagObj || query.importBatchId || advancedFilterChips.length"
          class="flex shrink-0 flex-wrap items-center gap-6px border-b border-[#0F172A]/[0.07] bg-[#FAFBFD] px-14px py-6px dark:border-white/8 dark:bg-white/[0.02]"
        >
          <span
            v-if="selectedGroupBreadcrumb"
            class="inline-flex h-23px items-center gap-5px rd-full bg-primary/10 px-9px text-12px text-primary font-500"
          >
            <span class="max-w-240px truncate">目录：{{ selectedGroupBreadcrumb }}</span>
            <button
              type="button"
              class="inline-flex cursor-pointer border-0 bg-transparent p-0 text-primary hover:opacity-75"
              aria-label="清除目录筛选"
              @click="handleSelectGroup(null)"
            >
              <icon-carbon-close class="text-12px" />
            </button>
          </span>

          <span
            v-if="selectedTagObj"
            class="inline-flex h-23px items-center gap-5px rd-full bg-primary/10 px-9px text-12px text-primary font-500"
          >
            <span>标签：{{ selectedTagObj.tagName }}</span>
            <button
              type="button"
              class="inline-flex cursor-pointer border-0 bg-transparent p-0 text-primary hover:opacity-75"
              aria-label="清除标签筛选"
              @click="
                query.tagId = null;
                handleSearch();
              "
            >
              <icon-carbon-close class="text-12px" />
            </button>
          </span>

          <span
            v-if="query.importBatchId"
            class="inline-flex h-23px items-center gap-5px rd-full bg-violet-500/12 px-9px text-12px text-violet-700 font-500 dark:bg-violet-500/20 dark:text-violet-300"
          >
            <span>导入批次</span>
            <button
              type="button"
              class="inline-flex cursor-pointer border-0 bg-transparent p-0 text-current hover:opacity-75"
              @click="
                query.importBatchId = null;
                handleSearch();
              "
            >
              <icon-carbon-close class="text-12px" />
            </button>
          </span>

          <button
            v-for="chip in advancedFilterChips"
            :key="chip.key"
            type="button"
            class="inline-flex h-23px cursor-pointer items-center gap-5px border border-primary/28 rd-full bg-primary/[0.07] px-9px text-12px text-primary font-500 transition-colors hover:bg-primary/14"
            @click="clearAdvancedChip(chip.key)"
          >
            <span>{{ chip.label }}</span>
            <icon-carbon-close class="text-12px" aria-hidden="true" />
          </button>

          <NButton size="tiny" text type="primary" @click="handleReset">重置全部</NButton>
        </div>

        <!-- 表格主体（flex-height 表头吸顶内部滚动，确保 20/50/100 行全部完整可达、零底部裁切死区） -->
        <div class="min-h-0 flex flex-1 flex-col overflow-hidden">
          <div v-if="!initialized && loading" class="flex flex-1 flex-col gap-10px overflow-y-auto p-16px">
            <NSkeleton v-for="n in 6" :key="n" height="52px" :sharp="false" />
          </div>

          <div
            v-else-if="!rows.length"
            class="flex flex-1 flex-col items-center justify-center gap-10px overflow-y-auto px-16px py-40px text-center"
          >
            <span
              class="inline-flex h-44px w-44px items-center justify-center rd-12px bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.06] dark:text-[#98A2B3]"
            >
              <icon-carbon-flow-data class="text-22px" />
            </span>
            <template v-if="hasActiveFilters">
              <div class="text-14px text-[#0F172A] font-600 dark:text-slate-100">没有匹配的同步任务</div>
              <div class="text-12.5px text-[#526074] dark:text-[#98A2B3]">
                尝试放宽搜索关键词、切换目录或清除当前筛选条件
              </div>
              <NButton size="small" secondary class="mt-2px" @click="handleReset">清空筛选</NButton>
            </template>
            <template v-else>
              <div class="text-14px text-[#0F172A] font-600 dark:text-slate-100">当前视角下暂无同步任务</div>
              <div class="text-12.5px text-[#526074] dark:text-[#98A2B3]">
                可新建单表链路或使用「批量接入」从源数据源一键拆表创建并自动归位
              </div>
              <div class="mt-2px flex items-center gap-8px">
                <NButton v-if="canBatchImport" size="small" secondary @click="batchImportShow = true">
                  整库批量接入
                </NButton>
                <NButton v-if="canAddJob" size="small" type="primary" @click="createSceneShow = true">
                  新建同步任务
                </NButton>
              </div>
            </template>
          </div>

          <div
            v-else
            class="int-table-box min-h-0 min-w-0 w-full flex flex-1 flex-col overflow-hidden transition-opacity duration-160"
            :class="{ 'pointer-events-none opacity-45': isStale }"
          >
            <NDataTable
              v-model:checked-row-keys="checkedRowKeys"
              size="small"
              :bordered="false"
              :single-line="true"
              :flex-height="true"
              :theme-overrides="tableThemeOverrides"
              :columns="tableColumns"
              :data="rows"
              :row-key="r => r.jobId"
              :row-class-name="rowClassName"
              :scroll-x="926"
              class="int-data-table h-full"
            />
          </div>
        </div>

        <!-- 受控标准分页栏（常驻吸底，封顶 10,000 OFFSET 安全护栏） -->
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-[#0F172A]/[0.06] bg-[#FAFBFD] px-16px py-8px rd-br-12px dark:border-white/8 dark:bg-white/[0.02]"
        >
          <div class="flex flex-wrap items-center gap-8px text-12px text-[#526074] tabular-nums dark:text-[#98A2B3]">
            <span>共 {{ total.toLocaleString('zh-CN') }} 条同步任务</span>
            <span
              v-if="isDeepPaginationCapped"
              class="rd-5px bg-[#B45309]/10 px-6px py-1px text-11px text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300"
            >
              标准翻页仅展示前 10,000 条，请用左侧目录树下钻或 Ctrl+K 瞬时直达
            </span>
          </div>
          <NPagination
            size="small"
            :page="query.pageNum"
            :page-size="query.pageSize"
            :item-count="safePaginationItemCount"
            show-size-picker
            :page-sizes="[20, 50, 100]"
            @update:page="
              p => {
                query.pageNum = p;
                clearSelection();
                syncQueryToUrl();
                loadData();
              }
            "
            @update:page-size="
              ps => {
                query.pageSize = ps;
                query.pageNum = 1;
                clearSelection();
                syncQueryToUrl();
                loadData();
              }
            "
          />
        </div>
      </div>
    </section>

    <!-- 窄屏左侧目录树抽屉 -->
    <NDrawer v-model:show="mobileTreeDrawerShow" placement="left" :width="276">
      <NDrawerContent title="资产目录树" closable body-content-style="padding: 0">
        <JobGroupTreePanel
          :tree="groupTree"
          :selected-group-id="query.groupId"
          :total-jobs="treeTotalJobs"
          :failed-jobs="treeFailedJobs"
          :loading="treeLoading"
          :can-manage="canManageGroups"
          :can-handover="canHandoverOwners"
          :owners="owners"
          @select="handleSelectGroup"
          @refresh="refreshAll"
          @handover-group="openGroupHandover"
        />
      </NDrawerContent>
    </NDrawer>

    <!-- 3. Apple Inspector 风格侧滑「任务速览」抽屉 -->
    <NDrawer v-model:show="inspectDrawerShow" width="min(460px, 92vw)">
      <NDrawerContent v-if="inspectedJob" :title="inspectedJob.jobName" closable :native-scrollbar="false">
        <div class="flex flex-col gap-14px">
          <!-- 顶部身份与双状态摘要 -->
          <div class="flex flex-wrap items-center gap-6px text-12px tabular-nums">
            <span
              class="rd-6px bg-[#F1F5F9] px-7px py-2px font-mono text-[#334155] dark:bg-white/[0.08] dark:text-slate-200"
            >
              {{ inspectedJob.jobCode }}
            </span>
            <span
              class="rd-6px bg-[#F1F5F9] px-7px py-2px font-mono text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]"
            >
              V{{ inspectedJob.publishedVersion || inspectedJob.draftVersion }}
            </span>
            <span
              class="rd-6px px-7px py-2px font-500"
              :class="
                inspectedJob.publishStatus === 'PUBLISHED'
                  ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
                  : inspectedJob.publishStatus === 'OFFLINE'
                    ? 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/18 dark:text-amber-300'
                    : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]'
              "
            >
              {{ publishText(inspectedJob.publishStatus) }}
            </span>
            <span
              class="rd-6px px-7px py-2px font-500"
              :class="
                inspectedJob.lastRunStatus === 'FAILED'
                  ? 'bg-[#C81E2B]/10 text-[#C81E2B] dark:bg-rose-500/18 dark:text-rose-300'
                  : inspectedJob.lastRunStatus === 'SUCCESS'
                    ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
                    : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]'
              "
            >
              {{
                inspectedJob.lastRunStatus
                  ? RUN_STATUS_TAG[inspectedJob.lastRunStatus]?.label || inspectedJob.lastRunStatus
                  : '尚未运行'
              }}
            </span>
          </div>

          <!-- 资产归属目录与运营标签卡 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="flex items-center justify-between gap-8px text-12px">
              <span class="text-[#526074] font-600 dark:text-[#98A2B3]">目录归属与运营标签</span>
              <span class="rd-full bg-primary/10 px-7px py-1px text-10.5px text-primary font-500">
                {{ inspectedJob.groupAssignMode === 'PINNED' ? '人工锁定' : '自动归位' }}
              </span>
            </div>
            <div class="text-12.5px text-[#0F172A] font-500 dark:text-slate-100">
              {{ inspectedJob.groupBreadcrumb || inspectedJob.groupName || '待自动归位' }}
            </div>
            <div class="flex flex-wrap items-center gap-6px">
              <span
                v-for="t in inspectedJob.tags || []"
                :key="String(t.tagId)"
                class="rd-5px px-7px py-2px text-11.5px font-500"
                :class="TAG_TONE_CLS[t.colorToken] || TAG_TONE_CLS.blue"
              >
                {{ t.tagName }}
              </span>
              <span v-if="!(inspectedJob.tags && inspectedJob.tags.length)" class="text-11.5px text-[#64748B]">
                未绑定运营标签
              </span>
            </div>
            <div v-if="canEditJob || canHandoverOwners" class="flex flex-wrap items-center gap-6px pt-2px">
              <NButton v-if="canEditJob" size="tiny" secondary @click="openSingleMoveGroup(inspectedJob)">
                调整目录
              </NButton>
              <NButton
                v-if="canEditJob"
                size="tiny"
                secondary
                @click="
                  openAssignTagsModal(
                    [inspectedJob.jobId],
                    (inspectedJob.tags || []).map(t => t.tagId)
                  )
                "
              >
                配置标签
              </NButton>
              <NButton v-if="canHandoverOwners" size="tiny" secondary @click="openSingleHandover(inspectedJob)">
                转交责任人
              </NButton>
            </div>
          </div>

          <!-- 纵向数据链路拓扑卡 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="flex items-center justify-between text-12px">
              <span class="text-[#526074] font-600 dark:text-[#98A2B3]">数据链路拓扑</span>
              <div class="flex items-center gap-6px">
                <span
                  class="rd-full px-8px py-1px text-11px font-500"
                  :class="resolveShapeBadge(inspectedJob.runShape).cls"
                >
                  {{ resolveShapeBadge(inspectedJob.runShape).label }}
                </span>
                <span
                  class="rd-full bg-[#F1F5F9] px-8px py-1px text-11px text-[#526074] font-500 dark:bg-white/10 dark:text-slate-300"
                >
                  {{ syncModeShort(inspectedJob) }}
                </span>
              </div>
            </div>

            <div class="flex items-start gap-10px">
              <span class="int-drawer-ds-icon mt-1px shrink-0">
                <DatasourceTypeIcon :type="inferSourceType(inspectedJob)" :size="17" :framed="false" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">
                  源端表（{{ inferSourceDsName(inspectedJob) || inferSourceType(inspectedJob) }}）
                </div>
                <div class="mt-2px break-all font-mono text-12.5px text-[#0F172A] font-500 dark:text-slate-100">
                  {{ inspectedJob.sourceTableName || '未绑定' }}
                </div>
              </div>
            </div>

            <div class="ml-13px h-14px w-1px bg-[#CBD5E1] dark:bg-white/20" aria-hidden="true" />

            <div class="flex items-start gap-10px">
              <span class="int-drawer-ds-icon mt-1px shrink-0">
                <DatasourceTypeIcon :type="inferTargetType(inspectedJob)" :size="17" :framed="false" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">
                  目标表（{{ inferTargetDsName(inspectedJob) || inferTargetType(inspectedJob) }}）
                </div>
                <div class="mt-2px break-all font-mono text-12.5px text-[#0F172A] font-500 dark:text-slate-100">
                  {{ inspectedJob.targetTableName || '未绑定' }}
                </div>
              </div>
            </div>
          </div>

          <!-- 今日产出 2 格数字带 -->
          <div class="int-inspector-card grid grid-cols-2 divide-x divide-[#0F172A]/[0.07] dark:divide-white/8">
            <div class="px-14px py-11px">
              <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">今日入库行数</div>
              <div class="mt-4px font-mono text-18px text-[#0F172A] font-600 tabular-nums dark:text-slate-100">
                {{ Number(inspectedJob.todayRows || 0).toLocaleString('zh-CN') }}
              </div>
            </div>
            <div class="px-14px py-11px">
              <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">异常脏数据</div>
              <div
                class="mt-4px font-mono text-18px font-600 tabular-nums"
                :class="
                  Number(inspectedJob.todayDirtyRows || 0) > 0
                    ? 'text-[#B45309] dark:text-amber-300'
                    : 'text-[#0F172A] dark:text-slate-100'
                "
              >
                {{ Number(inspectedJob.todayDirtyRows || 0).toLocaleString('zh-CN') }}
              </div>
            </div>
          </div>

          <!-- 引擎与调度配置 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="text-12px text-[#526074] font-600 dark:text-[#98A2B3]">引擎与调度配置</div>
            <div class="grid grid-cols-[84px_1fr] gap-y-9px text-13px">
              <span class="text-[#526074] dark:text-[#98A2B3]">执行通道</span>
              <span class="text-[#0F172A] dark:text-slate-100">
                {{ CHANNEL_FULL[inspectedJob.submitChannel] || inspectedJob.submitChannel }}
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">数据分层</span>
              <span class="text-[#0F172A] dark:text-slate-100">
                {{ STAGE_SHORT[inspectedJob.pipelineStage] || inspectedJob.pipelineStage }}
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">
                <IntTermHelp term="cron" label="调度策略" />
              </span>
              <span class="font-mono text-12.5px text-[#0F172A] tabular-nums dark:text-slate-100">
                {{
                  inspectedJob.cronExpr
                    ? `${inspectedJob.cronExpr}（${SCHEDULE_STATUS_LABEL[inspectedJob.scheduleStatus] || inspectedJob.scheduleStatus}）`
                    : inspectedJob.jobMode === 'STREAMING'
                      ? '常驻实时流'
                      : '手动触发'
                }}
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">最近运行</span>
              <span class="font-mono text-12.5px text-[#0F172A] tabular-nums dark:text-slate-100">
                {{ formatFullTime(inspectedJob.lastRunTime) }}
              </span>
            </div>
          </div>

          <!-- 协作审计 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="text-12px text-[#526074] font-600 dark:text-[#98A2B3]">责任与审计记录</div>
            <div class="grid grid-cols-[84px_1fr] gap-y-8px text-12.5px tabular-nums">
              <span class="text-[#526074] dark:text-[#98A2B3]">责任人</span>
              <span class="text-[#0F172A] dark:text-slate-100">
                {{ resolveOwnerName(inspectedJob) }}
                <span v-if="inspectedJob.createDeptName" class="text-[#526074] dark:text-[#98A2B3]">
                  · {{ inspectedJob.createDeptName }}
                </span>
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">创建时间</span>
              <span class="font-mono text-[#0F172A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.createTime) }}
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">更新时间</span>
              <span class="font-mono text-[#0F172A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.updateTime) }}
              </span>
            </div>
          </div>

          <!-- 下游单表标准化衔接 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="flex items-center justify-between">
              <span class="text-12px text-[#526074] font-600 dark:text-[#98A2B3]">下游单表标准化</span>
              <span
                class="rounded-full px-8px py-2px text-11px font-500"
                :class="
                  (inspectedJob.downstreamStdCount ?? 0) > 0
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                "
              >
                {{
                  (inspectedJob.downstreamStdCount ?? 0) > 0
                    ? `已衔接 ${inspectedJob.downstreamStdCount} 个任务`
                    : '尚未标准化'
                }}
              </span>
            </div>
            <div class="flex items-center justify-between gap-8px text-12px text-[#526074] dark:text-[#98A2B3]">
              <span>
                {{
                  (inspectedJob.downstreamStdCount ?? 0) > 0
                    ? inspectedJob.downstreamStdMode === 'WATERMARK_MICRO_BATCH'
                      ? '已配置实时水位微批联动'
                      : '已配置同步完成自动触发标准化'
                    : '同步落地贴源表后，可前往单表标准化一键纳管并自动绑定依赖'
                }}
              </span>
              <NButton
                v-if="inspectedJob.downstreamStdTaskId"
                size="tiny"
                secondary
                type="primary"
                @click="
                  router.push({
                    path: '/processing/tasks',
                    query: { taskId: String(inspectedJob.downstreamStdTaskId) }
                  })
                "
              >
                查看标准化
              </NButton>
              <NButton
                v-else
                size="tiny"
                secondary
                type="warning"
                @click="
                  router.push({
                    path: '/processing/tasks',
                    query: { tab: 'unstandardized', keyword: inspectedJob.jobCode }
                  })
                "
              >
                去建标准化
              </NButton>
            </div>
          </div>
        </div>

        <template #footer>
          <div class="w-full flex flex-wrap items-center justify-between gap-8px">
            <div class="flex items-center gap-6px">
              <NButton size="small" secondary @click="openStudio(inspectedJob.jobId, 'runs')">运行日志</NButton>
              <NButton size="small" secondary @click="openStudio(inspectedJob.jobId, 'reconcile')">数据对账</NButton>
            </div>
            <div class="flex items-center gap-6px">
              <NButton
                v-if="canRunJob"
                size="small"
                secondary
                :disabled="inspectedJob.publishStatus !== 'PUBLISHED'"
                :title="getRunDisabledReason(inspectedJob.publishStatus)"
                :loading="String(runningJobId) === String(inspectedJob.jobId)"
                @click="handleRunNow(inspectedJob)"
              >
                <template #icon>
                  <icon-carbon-play />
                </template>
                立即运行
              </NButton>
              <NButton size="small" type="primary" @click="openStudio(inspectedJob.jobId)">进入工作台</NButton>
            </div>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 弹窗集群 -->
    <JobQuickSearchModal v-model:show="quickSearchShow" :view-scope="effectiveScope" @select="handleQuickSelect" />

    <JobOwnerHandoverModal
      v-model:show="handoverModalShow"
      :mode="handoverMode"
      :selected-job-ids="handoverTargetIds"
      :group-id="handoverGroupTarget?.groupId"
      :group-name="handoverGroupTarget?.groupName"
      :filter="currentFilterCriteria"
      :total-matching-count="total"
      :owners="owners"
      @done="refreshAll"
    />

    <JobMoveGroupModal
      v-model:show="moveGroupModalShow"
      :mode="moveGroupMode"
      :selected-job-ids="moveGroupTargetIds"
      :import-batch-id="query.importBatchId"
      :filter="currentFilterCriteria"
      :total-matching-count="total"
      :tree="groupTree"
      @done="refreshAll"
    />

    <JobBatchImportModal
      v-model:show="batchImportShow"
      :tree="groupTree"
      :tags="activeTags"
      :owners="owners"
      @done="handleBatchImportDone"
    />

    <JobTagGovernanceModal v-model:show="tagGovModalShow" :can-manage="canManageTags" @changed="refreshAll" />

    <!-- 公共管理列模板治理弹窗 -->
    <PublicColumnTemplateModal v-model:show="pubColTplModalShow" :can-manage="canEditJob" />

    <!-- 配置任务运营标签弹窗 -->
    <NModal v-model:show="tagModalShow" preset="card" title="配置任务运营标签" style="width: 440px; max-width: 92vw">
      <div class="flex flex-col gap-12px">
        <div class="text-12px text-[#526074] dark:text-[#98A2B3]">
          单任务硬上限 5 个运营标签，用于跨目录标记核心 SLA、专项专班或夜间错峰策略（仅展示在用状态标签）。
        </div>
        <NSelect
          v-model:value="tagSelectedIds"
          multiple
          :options="activeTags.map(t => ({ label: t.tagName, value: String(t.tagId) }))"
          placeholder="选择需要绑定的运营标签（最多 5 个）"
        />
        <NSelect
          v-if="tagTargetJobIds.length > 1"
          v-model:value="tagAssignMode"
          size="small"
          :options="[
            { label: '追加选中标签到勾选任务', value: 'ADD' },
            { label: '全量覆盖勾选任务的标签', value: 'REPLACE' },
            { label: '从勾选任务移除选中标签', value: 'REMOVE' }
          ]"
        />
      </div>
      <template #footer>
        <div class="flex items-center justify-end gap-8px">
          <NButton size="small" @click="tagModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingTags" @click="submitAssignTags">保存标签</NButton>
        </div>
      </template>
    </NModal>

    <!-- 5 场景新建引导弹窗 -->
    <IntCreateSceneModal v-model:show="createSceneShow" @launch="handleSceneLaunch" />

    <!-- 虚拟表 Schema 注册抽屉 -->
    <IntVirtualTableDrawer v-model:show="vtableDrawerShow" />

    <!-- 发布上线确认弹窗 -->
    <NModal
      :show="publishModalShow"
      preset="card"
      title="发布同步任务"
      style="width: 480px; max-width: 92vw"
      @update:show="handlePublishModalToggle"
    >
      <div v-if="publishTarget" class="flex flex-col gap-14px">
        <NAlert
          v-if="publishErrorMsg"
          type="error"
          title="发布失败"
          closable
          data-testid="publish-error-alert"
          @close="publishErrorMsg = ''"
        >
          <div class="flex flex-col gap-8px text-12.5px leading-19px">
            <span class="break-words">{{ publishErrorMsg }}</span>
            <div>
              <NButton size="tiny" type="error" secondary @click="openPublishTargetInStudio">
                前往工作台检查配置
              </NButton>
            </div>
          </div>
        </NAlert>

        <div class="int-inspector-card flex flex-col gap-4px p-12px">
          <div class="flex items-center justify-between gap-8px">
            <span class="truncate text-13.5px text-[#0F172A] font-600 dark:text-slate-100">
              {{ publishTarget.jobName }}
            </span>
            <span class="shrink-0 font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">
              {{ publishTarget.jobCode }}
            </span>
          </div>
          <div class="text-12px text-[#526074] dark:text-[#98A2B3]">
            执行通道：{{ CHANNEL_FULL[publishTarget.submitChannel] || publishTarget.submitChannel }} ·
            发布后将生成正式版本快照
          </div>
        </div>

        <div class="int-inspector-card divide-y divide-[#0F172A]/[0.07] dark:divide-white/8">
          <div class="flex items-center justify-between gap-12px px-14px py-11px">
            <div class="min-w-0 flex flex-col gap-2px">
              <span class="text-13px text-[#0F172A] font-500 dark:text-slate-100">同步到定时调度引擎</span>
              <span class="text-11.5px text-[#526074] dark:text-[#98A2B3]">
                将作业定义注册至调度编排系统，供定时与依赖触发
              </span>
            </div>
            <NSwitch
              v-model:value="publishOpts.syncToDolphin"
              :disabled="!publishTarget.submitChannel.startsWith('DOLPHIN')"
            />
          </div>

          <div class="flex items-center justify-between gap-12px px-14px py-11px">
            <div class="min-w-0 flex flex-col gap-2px">
              <span class="text-13px text-[#0F172A] font-500 dark:text-slate-100">
                <IntTermHelp term="cron" label="立即上线定时调度" />
              </span>
              <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">
                {{
                  publishTarget.cronExpr
                    ? `周期表达式：${publishTarget.cronExpr}`
                    : '未配置定时表达式，发布后按手动触发'
                }}
              </span>
            </div>
            <NSwitch
              v-model:value="publishOpts.onlineSchedule"
              :disabled="!publishOpts.syncToDolphin || !publishTarget.cronExpr"
            />
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-end gap-8px">
          <NButton :disabled="publishing" @click="handlePublishModalToggle(false)">取消</NButton>
          <NButton type="primary" :loading="publishing" :disabled="publishing" @click="confirmPublish">
            发布上线
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.int-shell,
.int-panel {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.int-jobs-page.is-dark .int-shell,
.int-jobs-page.is-dark .int-panel {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.int-metric-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 7px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: #475569;
  font-size: 12px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}

.int-metric-pill:hover {
  background-color: #f1f5f9;
  color: #0f172a;
}

.int-metric-pill.is-active {
  border-color: rgba(var(--primary-color), 0.3);
  background-color: rgba(var(--primary-color), 0.08);
  color: rgb(var(--primary-color));
}

.int-metric-pill.is-danger {
  color: #c81e2b;
}

.int-metric-pill.is-danger-active {
  border-color: rgba(200, 30, 43, 0.35);
  background-color: rgba(200, 30, 43, 0.1);
  color: #c81e2b;
  font-weight: 600;
}

.int-jobs-page.is-dark .int-metric-pill {
  color: #98a2b3;
}

.int-jobs-page.is-dark .int-metric-pill:hover {
  background-color: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
}

.int-jobs-page.is-dark .int-metric-pill.is-active {
  background-color: rgba(var(--primary-color), 0.2);
  color: #93c5fd;
}

.int-jobs-page.is-dark .int-metric-pill.is-danger {
  color: #fda4af;
}

.int-jobs-page.is-dark .int-metric-pill.is-danger-active {
  border-color: rgba(244, 63, 94, 0.4);
  background-color: rgba(244, 63, 94, 0.2);
  color: #fda4af;
}

.int-kbd {
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background-color: #ffffff;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  color: #64748b;
}

.int-jobs-page.is-dark .int-kbd {
  border-color: rgba(255, 255, 255, 0.14);
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.int-tag-chip {
  display: inline-flex;
  align-items: center;
  height: 23px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background-color: #ffffff;
  color: #475569;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.int-tag-chip:hover {
  border-color: rgba(var(--primary-color), 0.32);
  background-color: rgba(var(--primary-color), 0.05);
  color: rgb(var(--primary-color));
}

.int-tag-chip.is-active {
  border-color: rgba(var(--primary-color), 0.35);
  background-color: rgba(var(--primary-color), 0.1);
  color: rgb(var(--primary-color));
  font-weight: 600;
}

.int-tag-chip.is-danger-active {
  border-color: rgba(200, 30, 43, 0.35);
  background-color: rgba(200, 30, 43, 0.1);
  color: #c81e2b;
  font-weight: 600;
}

.int-jobs-page.is-dark .int-tag-chip {
  border-color: rgba(255, 255, 255, 0.1);
  background-color: rgba(255, 255, 255, 0.04);
  color: #cbd5e1;
}

.int-jobs-page.is-dark .int-tag-chip.is-active {
  background-color: rgba(var(--primary-color), 0.22);
  color: #93c5fd;
}

.int-jobs-page.is-dark .int-tag-chip.is-danger-active {
  background-color: rgba(244, 63, 94, 0.22);
  color: #fda4af;
}

.int-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background-color: #ffffff;
  color: #475569;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    border-color 0.15s ease;
}

.int-icon-btn:hover:not(:disabled) {
  background-color: #f8fafc;
  color: #0f172a;
  border-color: rgba(15, 23, 42, 0.18);
}

.int-icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.int-jobs-page.is-dark .int-icon-btn {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.05);
  color: #cbd5e1;
}

.int-jobs-page.is-dark .int-icon-btn:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.int-kpi-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 6px 16px 7px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease;
}

.int-kpi-cell:hover {
  background-color: #f8fafc;
}

.int-jobs-page.is-dark .int-kpi-cell:hover {
  background-color: rgba(255, 255, 255, 0.03);
}

.int-kpi-cell.is-active {
  background-color: rgba(var(--primary-color), 0.04);
}

.int-kpi-cell.is-active::after {
  content: '';
  position: absolute;
  right: 16px;
  bottom: 0;
  left: 16px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background-color: rgb(var(--primary-color));
}

.int-kpi-cell.is-active.is-danger {
  background-color: rgba(200, 30, 43, 0.05);
}

.int-kpi-cell.is-active.is-danger::after {
  background-color: #c81e2b;
}

.int-jobs-page.is-dark .int-kpi-cell.is-active {
  background-color: rgba(var(--primary-color), 0.12);
}

.int-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 28px;
  border-radius: 8px;
  background-color: #eef2f6;
}

.int-jobs-page.is-dark .int-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.int-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.int-jobs-page.is-dark .int-seg-btn {
  color: #b0bac9;
}

.int-seg-btn:hover:not(.is-selected) {
  color: #0f172a;
}

.int-jobs-page.is-dark .int-seg-btn:hover:not(.is-selected) {
  color: #f8fafc;
}

.int-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.09),
    0 0 0 0.5px rgba(15, 23, 42, 0.05);
}

.int-jobs-page.is-dark .int-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.int-inspector-card {
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #f8fafc;
}

.int-jobs-page.is-dark .int-inspector-card {
  border-color: rgba(255, 255, 255, 0.09);
  background-color: rgba(255, 255, 255, 0.03);
}

.int-drawer-ds-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.int-jobs-page.is-dark .int-drawer-ds-icon {
  background-color: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
}

:deep(.int-row-selected td) {
  background-color: rgba(var(--primary-color), 0.055) !important;
}

.int-jobs-page.is-dark :deep(.int-row-selected td) {
  background-color: rgba(var(--primary-color), 0.14) !important;
}

/* flex-height 表格防御性 min-height:0 约束 + Apple HIG 表头字级与滚动分离质感 */
.int-table-box :deep(.n-data-table-wrapper),
.int-table-box :deep(.n-data-table-base-table) {
  min-height: 0;
}

.int-data-table :deep(.n-data-table-th) {
  font-size: 12px;
  letter-spacing: 0.01em;
}

.int-data-table :deep(.n-data-table-thead) {
  box-shadow: inset 0 -1px 0 rgba(15, 23, 42, 0.06);
}

.int-jobs-page.is-dark .int-data-table :deep(.n-data-table-thead) {
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.08);
}

/* 行内操作三级层次：主动作轻强调、已下线中性灰禁用、详情中性克制、更多静息微隐 */
:deep(.int-row-run-btn.is-disabled) {
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  background-color: #f1f5f9 !important;
  color: #94a3b8 !important;
  opacity: 0.78 !important;
  cursor: not-allowed !important;
}

.int-jobs-page.is-dark :deep(.int-row-run-btn.is-disabled) {
  border-color: rgba(255, 255, 255, 0.08) !important;
  background-color: rgba(255, 255, 255, 0.05) !important;
  color: #64748b !important;
}

:deep(.int-row-detail-btn) {
  color: #475569;
}

:deep(.int-row-detail-btn:hover) {
  color: #0f172a;
}

:deep(.int-row-more-btn) {
  color: #64748b;
}

:deep(.int-row-more-btn:hover) {
  color: #0f172a;
}

.int-jobs-page.is-dark :deep(.int-row-detail-btn),
.int-jobs-page.is-dark :deep(.int-row-more-btn) {
  color: #98a2b3;
}

.int-jobs-page.is-dark :deep(.int-row-detail-btn:hover),
.int-jobs-page.is-dark :deep(.int-row-more-btn:hover) {
  color: #f8fafc;
}

.int-live-dot {
  animation: int-pulse 2.2s ease-in-out infinite;
}

@keyframes int-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}

@media (prefers-reduced-motion: reduce) {
  .int-live-dot {
    animation: none;
  }
}
</style>
