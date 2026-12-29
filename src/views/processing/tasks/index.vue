<script setup lang="tsx">
import { computed, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NInput,
  NPagination,
  NPopover,
  NSelect,
  NTooltip
} from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import {
  fetchBatchDeleteProcTasks,
  fetchBatchScheduleProcTasks,
  fetchChainRunProcTask,
  fetchDeleteProcTask,
  fetchGetProcAlignMetrics,
  fetchGetProcMirrorTree,
  fetchGetProcShapeCounts,
  fetchGetProcTaskDetail,
  fetchGetProcTasks,
  fetchRunProcTaskNow,
  fetchSyncProcTaskLineage,
  fetchToggleProcSchedule
} from '@/service/api/processing';
import ProcTaskTranscodeReportDrawer from '../components/task-transcode-report-drawer.vue';
import { createProcTableThemeOverrides, formatRunStatus } from '../utils/proc-copy';
import '../styles/processing-studio.css';
import StdMirrorTreePanel from './modules/std-mirror-tree-panel.vue';
import StdUnstandardizedTab from './modules/std-unstandardized-tab.vue';
import ProcTaskInspectorDrawer from './modules/proc-task-inspector-drawer.vue';
import ProcQuickSearchModal from './modules/proc-quick-search-modal.vue';
import ProcOwnerHandoverModal from './modules/proc-owner-handover-modal.vue';
import ProcKnowledgeVersionDrawers from './modules/proc-knowledge-version-drawers.vue';

defineOptions({ name: 'ProcessingTasksPage' });

const TREE_STORAGE_KEY = 'tianshu.proc.std.tree.collapsed';
const router = useRouter();
const route = useRoute();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const canAdd = computed(() => hasAuth('processing:task:add'));
const canRemove = computed(() => hasAuth('processing:task:remove'));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const canRun = computed(() => hasAuth('processing:task:run'));
const canOpsControl = computed(() => hasAuth('processing:ops:control'));
const canBatchCreate = computed(() => hasAuth('processing:task:batch:create'));
const canHandover = computed(() => hasAuth('processing:task:owner:handover'));
const canManageDep = computed(() => hasAuth('processing:task:dependency:manage'));

const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

// 顶层视图状态（双向同步 URL Query）
const activeMainTab = ref<'tasks' | 'unstandardized'>('tasks');
const viewScope = ref<'MINE' | 'ALL'>('ALL');
const selectedGroupId = ref<CommonType.IdType | null>(null);
const dependencyModeFilter = ref<string>('ALL');
const statusFilter = ref<string | null>(null);
const onlyAbnormal = ref(false);
const keyword = ref('');
const pageNum = ref(1);
const pageSize = ref(20);

// 左侧目录树折叠与移动端抽屉
const treeCollapsed = ref(false);
const mobileTreeShow = ref(false);

// 核心列表与聚合状态
const loading = ref(false);
const treeLoading = ref(false);
const taskList = ref<Api.Processing.ProcTask[]>([]);
const total = ref(0);
const checkedRowKeys = ref<CommonType.IdType[]>([]);
const mirrorTree = ref<Api.Processing.MirrorTreeNode[]>([]);
const totalStdCount = ref(0);
const totalUnstandardizedCount = ref(0);
const shapeCounts = ref<Api.Processing.ProcShapeCounts>({
  all: 0,
  eventAfterSuccess: 0,
  watermarkMicroBatch: 0,
  cron: 0,
  manual: 0,
  onlineTasks: 0,
  abnormalTasks: 0,
  unstandardizedCount: 0,
  todayTargetRows: 0,
  maxAllowedScope: 'ALL'
});
const alignMetrics = ref<Record<string, any>>({});

// 操作态
const runningTaskId = ref<CommonType.IdType | null>(null);
const chainRunningTaskId = ref<CommonType.IdType | null>(null);
const syncingLineageTaskId = ref<CommonType.IdType | null>(null);
const batchOperating = ref(false);

// 抽屉与弹窗状态
const inspectorShow = ref(false);
const inspectedTask = ref<Api.Processing.ProcTask | null>(null);
const quickSearchShow = ref(false);
const handoverShow = ref(false);
const handoverInitialTab = ref<'handover' | 'logs'>('handover');
const kbDrawerShow = ref(false);
const versionDrawerShow = ref(false);
const versionTaskId = ref<CommonType.IdType | null>(null);
const versionTaskName = ref('');
const transcodeDrawerShow = ref(false);
const transcodeTaskId = ref<CommonType.IdType | null>(null);
const transcodeTaskName = ref('');
const unstdTabRef = ref<InstanceType<typeof StdUnstandardizedTab> | null>(null);

let searchTimer: number | null = null;
let syncingUrl = false;

const statusOptions = [
  { label: '草稿编辑中', value: 'DRAFT' },
  { label: '待审标准', value: 'DRAFT_WAITING_STD' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '调度上线', value: 'ONLINE' },
  { label: '已下线', value: 'OFFLINE' }
];

const depShapeSegments = computed(() => [
  { label: '全部', value: 'ALL', count: shapeCounts.value.all },
  { label: '随同步联动', value: 'EVENT_AFTER_SUCCESS', count: shapeCounts.value.eventAfterSuccess },
  { label: '水位微批', value: 'WATERMARK_MICRO_BATCH', count: shapeCounts.value.watermarkMicroBatch },
  { label: '定时调度', value: 'CRON', count: shapeCounts.value.cron },
  { label: '仅手动', value: 'MANUAL', count: shapeCounts.value.manual }
]);

const canSwitchAllScope = computed(() => shapeCounts.value.maxAllowedScope !== 'MINE');
const candidateSynonymCount = computed(() => Number(alignMetrics.value.autoLearnedCandidateCount ?? 0));

const hasActiveFilter = computed(() =>
  Boolean(
    keyword.value.trim() ||
      statusFilter.value ||
      dependencyModeFilter.value !== 'ALL' ||
      onlyAbnormal.value ||
      selectedGroupId.value !== null
  )
);

const governanceToolOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [];
  if (canBatchCreate.value) {
    opts.push({
      label: `批量纳管待标贴源表 (${shapeCounts.value.unstandardizedCount || 0})`,
      key: 'unstandardized'
    });
  }
  if (canPublish.value) {
    opts.push({
      label: `对标知识库与同义词 (${alignMetrics.value.globalKbCount ?? 0})`,
      key: 'kb'
    });
  }
  if (canHandover.value) {
    opts.push({ label: '责任人交接审计台账', key: 'handoverLogs' });
  }
  opts.push({ label: '前往多表融合中心', key: 'gotoFusionTasks' });
  return opts;
});

function initTreePreference() {
  try {
    const saved = window.localStorage.getItem(TREE_STORAGE_KEY);
    if (saved === '1' || saved === '0') {
      treeCollapsed.value = saved === '1';
      return;
    }
  } catch {
    // ignore storage errors
  }
  treeCollapsed.value = window.innerWidth < 1440;
}

function handleTreeToggleClick() {
  if (window.innerWidth < 1024) {
    mobileTreeShow.value = true;
  } else {
    toggleTreeCollapsed();
  }
}

function toggleTreeCollapsed() {
  treeCollapsed.value = !treeCollapsed.value;
  try {
    window.localStorage.setItem(TREE_STORAGE_KEY, treeCollapsed.value ? '1' : '0');
  } catch {
    // ignore
  }
}

function hydrateFromRouteQuery() {
  const q = route.query;
  if (q.tab === 'unstandardized') activeMainTab.value = 'unstandardized';
  else activeMainTab.value = 'tasks';
  if (q.scope === 'MINE' || q.scope === 'ALL') viewScope.value = q.scope;
  if (q.groupId) selectedGroupId.value = String(q.groupId);
  if (typeof q.depMode === 'string' && q.depMode) dependencyModeFilter.value = q.depMode;
  if (typeof q.status === 'string' && q.status) statusFilter.value = q.status;
  if (q.onlyAbnormal === '1') onlyAbnormal.value = true;
  if (typeof q.keyword === 'string') keyword.value = q.keyword;
  if (q.page) {
    const p = Number(q.page);
    if (!Number.isNaN(p) && p > 0) pageNum.value = p;
  }
  if (q.size) {
    const s = Number(q.size);
    if (!Number.isNaN(s) && s > 0) pageSize.value = s;
  }
}

function syncRouteQuery() {
  if (syncingUrl) return;
  syncingUrl = true;
  const query: Record<string, string> = {};
  if (activeMainTab.value !== 'tasks') query.tab = activeMainTab.value;
  if (viewScope.value !== 'ALL') query.scope = viewScope.value;
  if (selectedGroupId.value !== null) query.groupId = String(selectedGroupId.value);
  if (dependencyModeFilter.value !== 'ALL') query.depMode = dependencyModeFilter.value;
  if (statusFilter.value) query.status = statusFilter.value;
  if (onlyAbnormal.value) query.onlyAbnormal = '1';
  if (keyword.value.trim()) query.keyword = keyword.value.trim();
  if (pageNum.value > 1) query.page = String(pageNum.value);
  if (pageSize.value !== 20) query.size = String(pageSize.value);
  router.replace({ query }).finally(() => {
    syncingUrl = false;
  });
}

async function handleDeepLinkTaskId() {
  const rawId = route.query.taskId;
  if (!rawId || Array.isArray(rawId)) return;
  const hit = taskList.value.find(t => String(t.taskId) === String(rawId));
  if (hit) {
    openInspector(hit);
    return;
  }
  const detailRes = await fetchGetProcTaskDetail(rawId);
  if (!detailRes.error && detailRes.data?.task) {
    openInspector(detailRes.data.task);
  }
}

async function loadTree() {
  treeLoading.value = true;
  try {
    const res = await fetchGetProcMirrorTree({ viewScope: viewScope.value });
    if (!res.error && res.data) {
      mirrorTree.value = res.data.tree || [];
      totalStdCount.value = res.data.totalStdCount || 0;
      totalUnstandardizedCount.value = res.data.totalUnstandardizedCount || 0;
    }
  } finally {
    treeLoading.value = false;
  }
}

async function loadData(refreshTree = false) {
  loading.value = true;
  try {
    const calls: Promise<any>[] = [
      fetchGetProcTasks({
        taskMode: 'SINGLE_STD',
        viewScope: viewScope.value,
        groupId: selectedGroupId.value ?? undefined,
        dependencyMode: dependencyModeFilter.value === 'ALL' ? undefined : dependencyModeFilter.value,
        status: statusFilter.value || undefined,
        onlyAbnormal: onlyAbnormal.value || undefined,
        keyword: keyword.value.trim() || undefined,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      }),
      fetchGetProcShapeCounts({
        taskMode: 'SINGLE_STD',
        viewScope: viewScope.value,
        groupId: selectedGroupId.value ?? undefined,
        keyword: keyword.value.trim() || undefined,
        status: statusFilter.value || undefined,
        onlyAbnormal: onlyAbnormal.value || undefined
      }),
      fetchGetProcAlignMetrics()
    ];
    if (refreshTree) calls.push(loadTree());

    const [taskRes, countRes, metricRes] = await Promise.all(calls);
    if (!taskRes.error && taskRes.data) {
      taskList.value = taskRes.data.rows || [];
      total.value = Number(taskRes.data.total || 0);
    }
    if (!countRes.error && countRes.data) {
      shapeCounts.value = countRes.data;
    }
    if (!metricRes.error && metricRes.data) {
      alignMetrics.value = metricRes.data;
    }
  } finally {
    loading.value = false;
  }
}

function triggerReload(refreshTree = false) {
  pageNum.value = 1;
  checkedRowKeys.value = [];
  syncRouteQuery();
  loadData(refreshTree);
}

function handleTreeSelect(groupId: CommonType.IdType | null) {
  selectedGroupId.value = groupId;
  mobileTreeShow.value = false;
  triggerReload(false);
}

function handleOpenUnstandardized(groupId: CommonType.IdType | null) {
  selectedGroupId.value = groupId;
  activeMainTab.value = 'unstandardized';
  mobileTreeShow.value = false;
  syncRouteQuery();
}

function handleScopeChange(scope: 'MINE' | 'ALL') {
  if (scope === 'ALL' && !canSwitchAllScope.value) return;
  viewScope.value = scope;
  triggerReload(true);
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => triggerReload(false), 260);
}

function handleResetFilters() {
  keyword.value = '';
  statusFilter.value = null;
  dependencyModeFilter.value = 'ALL';
  onlyAbnormal.value = false;
  selectedGroupId.value = null;
  triggerReload(false);
}

function openWizard(taskId?: CommonType.IdType | null, sourceTableId?: CommonType.IdType | null) {
  const query: Record<string, string> = {};
  if (taskId) query.taskId = String(taskId);
  if (sourceTableId) query.sourceTableId = String(sourceTableId);
  router.push({ name: 'processing_wizard', query });
}

function openSyncJob(jobId: CommonType.IdType) {
  router.push({ path: '/integration/jobs', query: { keyword: String(jobId) } });
}

function openInspector(row: Api.Processing.ProcTask) {
  inspectedTask.value = row;
  inspectorShow.value = true;
}

function openVersions(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  versionTaskId.value = row.taskId;
  versionTaskName.value = row.taskName;
  versionDrawerShow.value = true;
}

function openTranscodeReport(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  transcodeTaskId.value = row.taskId;
  transcodeTaskName.value = row.taskName;
  transcodeDrawerShow.value = true;
}

function openLogs(row: Api.Processing.ProcTask) {
  router.push({
    path: '/ops/instances',
    query: { domain: 'PROCESSING', keyword: row.taskCode || row.taskName }
  });
}

function handleGovernanceToolSelect(key: string) {
  if (key === 'unstandardized') {
    activeMainTab.value = 'unstandardized';
    syncRouteQuery();
  } else if (key === 'kb') {
    kbDrawerShow.value = true;
  } else if (key === 'handoverLogs') {
    handoverInitialTab.value = 'logs';
    handoverShow.value = true;
  } else if (key === 'gotoFusionTasks') {
    router.push('/processing/fusion-tasks');
  }
}

function isPublishedTask(row: Api.Processing.ProcTask) {
  return (row.currentVersion ?? 0) > 0 || ['PUBLISHED', 'ONLINE', 'OFFLINE'].includes(String(row.status || ''));
}

function isBatchBackedTask(row: Api.Processing.ProcTask) {
  return Boolean(
    row.upstreamIntJobId &&
      row.upstreamRunShape !== 'REALTIME' &&
      row.upstreamSyncType !== 'CDC'
  );
}

async function handleRunNow(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  runningTaskId.value = row.taskId;
  try {
    const res = await fetchRunProcTaskNow(row.taskId);
    if (!res.error && res.data) {
      window.$message?.success(`批次 ${res.data.batchNo} ${formatRunStatus(res.data.status)}`);
      await loadData(true);
    }
  } finally {
    runningTaskId.value = null;
  }
}

async function handleChainRun(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  chainRunningTaskId.value = row.taskId;
  try {
    const res = await fetchChainRunProcTask(row.taskId);
    if (!res.error && res.data) {
      window.$message?.success(res.data.message || '已发起同步→标准化一键联跑');
      await loadData(false);
    }
  } finally {
    chainRunningTaskId.value = null;
  }
}

async function handleToggleSchedule(row: Api.Processing.ProcTask, online: boolean) {
  if (!row.taskId) return;
  const res = await fetchToggleProcSchedule(row.taskId, online);
  if (!res.error) {
    window.$message?.success(online ? '任务调度已上线生效' : '任务调度已下线暂停');
    await loadData(false);
  }
}

async function handleDelete(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  window.$dialog?.warning({
    title: '确认删除单表标准化任务',
    content: `删除「${row.taskName}」将同时清理其上下游依赖边与历史运行台账（不影响物理表数据），确定继续？`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      const res = await fetchDeleteProcTask(row.taskId!);
      if (!res.error) {
        window.$message?.success('任务已删除');
        await loadData(true);
      }
    }
  });
}

async function handleSyncLineage(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  syncingLineageTaskId.value = row.taskId;
  try {
    const res = await fetchSyncProcTaskLineage(row.taskId);
    if (!res.error && res.data) {
      if (res.data.synced) window.$message?.success(res.data.message || '血缘同步成功');
      else window.$message?.warning(res.data.message || '目标表尚未就绪，暂未生成血缘');
      await loadData(false);
    }
  } finally {
    syncingLineageTaskId.value = null;
  }
}

async function handleBatchSchedule(online: boolean) {
  if (!checkedRowKeys.value.length) return;
  batchOperating.value = true;
  try {
    const res = await fetchBatchScheduleProcTasks({ taskIds: checkedRowKeys.value, enabled: online });
    if (!res.error && res.data) {
      window.$message?.success(
        `批量${online ? '上线' : '下线'}完成：成功 ${res.data.successCount} 个${res.data.failedCount ? `，失败 ${res.data.failedCount} 个` : ''}`
      );
      checkedRowKeys.value = [];
      await loadData(false);
    }
  } finally {
    batchOperating.value = false;
  }
}

async function handleBatchDelete() {
  if (!checkedRowKeys.value.length) return;
  window.$dialog?.warning({
    title: '批量删除单表标准化任务',
    content: `即将删除已勾选的 ${checkedRowKeys.value.length} 个任务（运行中或调度上线中的任务将自动跳过保护），确定继续？`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      batchOperating.value = true;
      try {
        const res = await fetchBatchDeleteProcTasks({ taskIds: checkedRowKeys.value });
        if (!res.error && res.data) {
          window.$message?.success(
            `已删除 ${res.data.successCount} 个任务${res.data.failedCount ? `，跳过受保护任务 ${res.data.failedCount} 个` : ''}`
          );
          checkedRowKeys.value = [];
          await loadData(true);
        }
      } finally {
        batchOperating.value = false;
      }
    }
  });
}

function renderDepBadge(row: Api.Processing.ProcTask) {
  const modeLabel: Record<string, string> = {
    EVENT_AFTER_SUCCESS: '随同步联动',
    WATERMARK_MICRO_BATCH: `微批 ${row.microBatchIntervalMin || 15}m`,
    CRON: '定时调度',
    MANUAL: '仅手动'
  };
  const statusMap: Record<string, { dot: string; cls: string; label: string }> = {
    READY: { dot: 'bg-emerald-500', cls: 'text-emerald-700 dark:text-emerald-400', label: '上游就绪' },
    CDC_HEALTHY: { dot: 'bg-emerald-500', cls: 'text-emerald-700 dark:text-emerald-400', label: '实时流正常' },
    WAITING: { dot: 'bg-amber-500', cls: 'text-amber-700 dark:text-amber-400', label: '等待上游' },
    BLOCKED: { dot: 'bg-rose-500', cls: 'text-rose-700 dark:text-rose-400', label: '上游失败阻断' },
    CDC_ALERT: { dot: 'bg-rose-500', cls: 'text-rose-700 dark:text-rose-400', label: '实时流异常' },
    RECONCILE_DIFF: { dot: 'bg-amber-600', cls: 'text-amber-700 dark:text-amber-400', label: '对账差异阻断' },
    UNBOUND: { dot: 'bg-slate-400', cls: 'proc-ink-3', label: '未关联上游' }
  };
  const st = statusMap[row.lastDependencyStatus || 'UNBOUND'] || statusMap.UNBOUND;
  const isCdc = row.upstreamRunShape === 'REALTIME' || row.upstreamSyncType === 'CDC';

  return (
    <div class="flex flex-col gap-0.5 py-0.5">
      <div class="flex items-center gap-1.5">
        {row.upstreamJobName ? (
          <>
            <span
              class={`proc-pill !px-1.5 !py-0 !text-[10px] ${isCdc ? 'proc-pill-ok' : 'proc-pill-accent'}`}
            >
              {isCdc ? '实时' : '批'}
            </span>
            <button
              type="button"
              class="cursor-pointer truncate border-0 bg-transparent p-0 text-left text-xs font-medium proc-ink-1 hover:text-[var(--proc-accent)]"
              title={row.upstreamJobName}
              onClick={e => {
                e.stopPropagation();
                if (row.upstreamIntJobId) openSyncJob(row.upstreamIntJobId);
              }}
            >
              {row.upstreamJobName}
            </button>
          </>
        ) : (
          <span class="text-xs proc-ink-3">独立表（无上游同步）</span>
        )}
      </div>
      <div class="flex items-center gap-1.5 text-[11px]">
        <span class={`inline-flex items-center gap-1 font-medium ${st.cls}`}>
          <span class={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dot}`} />
          {st.label}
        </span>
        <span class="proc-ink-3">·</span>
        <span class="proc-ink-3">{modeLabel[row.dependencyMode || 'MANUAL'] || '仅手动'}</span>
      </div>
    </div>
  );
}

function buildRowMoreOptions(row: Api.Processing.ProcTask): DropdownOption[] {
  const pub = isPublishedTask(row);
  const opts: DropdownOption[] = [
    { label: '编辑标准化向导', key: 'edit' },
    { label: `版本快照 (v${row.currentVersion ?? 0})`, key: 'versions', disabled: !pub }
  ];
  if (canRun.value && pub && isBatchBackedTask(row)) {
    opts.push({ label: '一键联跑（先同步再标化）', key: 'chainRun' });
  }
  if (canOpsControl.value || canPublish.value) {
    const isOnline = row.scheduleStatus === 'ONLINE';
    opts.push({
      label: isOnline ? '下线定时/微批调度' : '上线定时/微批调度',
      key: isOnline ? 'offlineSchedule' : 'onlineSchedule',
      disabled: !pub
    });
  }
  if ((row.codeColCount ?? 0) > 0) {
    opts.push({ label: '查看代码转换率详情', key: 'transcode' });
  }
  opts.push({ label: '同步字段级血缘', key: 'lineage' });
  opts.push({ label: '运行实例与日志', key: 'logs' });
  if (canRemove.value) {
    opts.push({ type: 'divider', key: 'd1' });
    opts.push({ label: '删除任务', key: 'delete' });
  }
  return opts;
}

function handleMoreAction(key: string, row: Api.Processing.ProcTask) {
  if (key === 'edit') openWizard(row.taskId);
  else if (key === 'versions') openVersions(row);
  else if (key === 'chainRun') handleChainRun(row);
  else if (key === 'onlineSchedule') handleToggleSchedule(row, true);
  else if (key === 'offlineSchedule') handleToggleSchedule(row, false);
  else if (key === 'transcode') openTranscodeReport(row);
  else if (key === 'lineage') handleSyncLineage(row);
  else if (key === 'logs') openLogs(row);
  else if (key === 'delete') handleDelete(row);
}

const columns = computed<DataTableColumns<Api.Processing.ProcTask>>(() => [
  { type: 'selection', width: 40 },
  {
    title: '标准化任务',
    key: 'taskName',
    minWidth: 196,
    render: row => (
      <div class="flex flex-col gap-0.5 py-0.5">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[13px] font-semibold proc-ink-1 hover:text-[var(--proc-accent)]"
            title={row.taskName}
            onClick={e => {
              e.stopPropagation();
              openWizard(row.taskId);
            }}
          >
            {row.taskName}
          </button>
          <span class="shrink-0 whitespace-nowrap rounded border border-[var(--proc-border)] px-1 font-mono text-[10.5px] proc-ink-3">
            v{row.currentVersion ?? 0}
          </span>
        </div>
        <span class="truncate font-mono text-[11px] proc-ink-3">{row.taskCode}</span>
      </div>
    )
  },
  {
    title: '上游同步与依赖',
    key: 'dependency',
    minWidth: 195,
    render: row => renderDepBadge(row)
  },
  {
    title: '贴源 → 标准表',
    key: 'lineage',
    minWidth: 210,
    render: row => {
      const src = row.sourceDbName ? `${row.sourceDbName}.${row.sourceTableName}` : row.sourceTableName || '—';
      const tgt = row.targetDbName ? `${row.targetDbName}.${row.targetTableName}` : row.targetTableName || '待建表';
      return (
        <div class="flex flex-col gap-0.5 font-mono text-[11.5px]">
          <div class="flex items-center gap-1.5">
            <DatasourceTypeIcon type={row.sourceDsType || 'DORIS'} size={13} />
            <span class="truncate proc-ink-2" title={src}>
              {src}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <DatasourceTypeIcon type={row.targetDsType || 'DORIS'} size={13} />
            <span class="truncate font-medium proc-ink-1" title={tgt}>
              {tgt}
            </span>
          </div>
        </div>
      );
    }
  },
  {
    title: '最近运行与码转',
    key: 'runAndTranscode',
    width: 158,
    render: row => {
      const st = row.lastRunStatus;
      const isBad = st === 'FAILED' || st === 'CIRCUIT_BROKEN' || st === 'BLOCKED_BY_UPSTREAM' || st === 'BLOCKED_BY_RECONCILE';
      const hasCode = (row.codeColCount ?? 0) > 0;
      return (
        <div class="flex flex-col gap-0.5 text-xs proc-tabular">
          <div class="flex items-center gap-1.5">
            {isBad ? (
              <button
                type="button"
                class="cursor-pointer rounded-full border-0 bg-rose-500/12 px-2 py-0 text-[11px] font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                onClick={e => {
                  e.stopPropagation();
                  openLogs(row);
                }}
              >
                {formatRunStatus(st)}
              </button>
            ) : (
              <span class={st === 'SUCCESS' ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'proc-ink-3'}>
                {st ? formatRunStatus(st) : '未执行'}
              </span>
            )}
            <span class="font-mono text-[11px] proc-ink-3">
              {row.todayTargetRows ? `${row.todayTargetRows.toLocaleString()}行` : ''}
            </span>
          </div>
          {hasCode ? (
            <button
              type="button"
              class="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-[11px] text-[var(--proc-accent)] hover:underline"
              onClick={e => {
                e.stopPropagation();
                openTranscodeReport(row);
              }}
            >
              <span>
                码转{' '}
                {row.codeTranslationRate !== null && row.codeTranslationRate !== undefined
                  ? `${Number(row.codeTranslationRate).toFixed(1)}%`
                  : '待统计'}
              </span>
              <span class="proc-ink-3">{row.codeColCount}列</span>
            </button>
          ) : (
            <span class="text-[11px] proc-ink-3">无代码列</span>
          )}
        </div>
      );
    }
  },
  {
    title: '发布与责任',
    key: 'statusOwner',
    width: 112,
    render: row => {
      const labelMap: Record<string, { cls: string; label: string }> = {
        ONLINE: { cls: 'proc-pill-ok', label: '已上线' },
        PUBLISHED: { cls: 'proc-pill-accent', label: '已发布' },
        DRAFT_WAITING_STD: { cls: 'proc-pill-warn', label: '待审标准' },
        OFFLINE: { cls: 'proc-pill-neutral', label: '已下线' },
        DRAFT: { cls: 'proc-pill-neutral', label: '草稿' }
      };
      const cfg = labelMap[row.status || 'DRAFT'] || labelMap.DRAFT;
      return (
        <div class="flex flex-col gap-0.5">
          <span class={`proc-pill w-fit whitespace-nowrap !text-[11px] ${cfg.cls}`}>{cfg.label}</span>
          <span class="truncate text-[11px] proc-ink-3">{row.ownerName || '未指定'}</span>
        </div>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 142,
    align: 'right',
    render: row => {
      const pub = isPublishedTask(row);
      const batchBacked = isBatchBackedTask(row);
      return (
        <div class="flex items-center justify-end gap-1 whitespace-nowrap">
          {canRun.value && (
            <NTooltip
              trigger="hover"
              v-slots={{
                trigger: () => (
                  <span>
                    <NButton
                      size="tiny"
                      secondary
                      type={batchBacked && pub ? 'info' : 'primary'}
                      disabled={!pub}
                      loading={
                        String(runningTaskId.value) === String(row.taskId) ||
                        String(chainRunningTaskId.value) === String(row.taskId)
                      }
                      onClick={(e: MouseEvent) => {
                        e.stopPropagation();
                        if (batchBacked) handleChainRun(row);
                        else handleRunNow(row);
                      }}
                    >
                      {batchBacked ? '联跑' : '运行'}
                    </NButton>
                  </span>
                ),
                default: () =>
                  !pub
                    ? '草稿态任务请先在向导中发布版本后再运行'
                    : batchBacked
                      ? '先执行上游批同步，成功后自动拉起本标准化任务'
                      : '按当前最新贴源数据立即运行一次单表标准化'
              }}
            />
          )}
          <NButton
            size="tiny"
            quaternary
            onClick={e => {
              e.stopPropagation();
              openInspector(row);
            }}
          >
            详情
          </NButton>
          <NDropdown
            trigger="click"
            placement="bottom-end"
            options={buildRowMoreOptions(row)}
            onSelect={k => handleMoreAction(String(k), row)}
          >
            <button
              type="button"
              class="proc-ghost-btn is-icon !h-[26px] !w-[26px]"
              aria-label="更多操作"
              onClick={e => e.stopPropagation()}
            >
              <icon-carbon-overflow-menu-horizontal class="text-14px" />
            </button>
          </NDropdown>
        </div>
      );
    }
  }
]);

function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    quickSearchShow.value = true;
  }
}

watch(activeMainTab, () => {
  syncRouteQuery();
});

onMounted(async () => {
  initTreePreference();
  hydrateFromRouteQuery();
  window.addEventListener('keydown', handleGlobalKeydown);
  await loadData(true);
  await handleDeepLinkTaskId();
});

onActivated(() => {
  loadData(true);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (searchTimer !== null) window.clearTimeout(searchTimer);
});
</script>

<template>
  <div
    class="proc-studio-scope min-h-520px w-full flex-col-stretch gap-8px overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 1. 浮空圆角单层命令栏（与同步任务 100% 同源：12px 圆角浮空卡 + 凹槽视角分段器 + 胶囊主 CTA） -->
    <header
      class="proc-floating-shell flex shrink-0 flex-wrap items-center justify-between gap-x-10px gap-y-6px px-14px py-7px"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-2.5">
        <div class="flex shrink-0 items-center gap-2">
          <h1 class="m-0 whitespace-nowrap text-[15px] font-semibold tracking-tight proc-ink-1">单表标准化</h1>
          <div class="proc-seg-track">
            <button
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': viewScope === 'MINE' }"
              @click="handleScopeChange('MINE')"
            >
              我负责的
            </button>
            <button
              v-if="canSwitchAllScope"
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': viewScope === 'ALL' }"
              @click="handleScopeChange('ALL')"
            >
              全部任务
            </button>
          </div>
        </div>

        <span class="hidden h-4 w-px bg-[var(--proc-border-strong)] lg:inline-block" />

        <!-- 可穿透内联运行态势指标 -->
        <div class="hidden items-center gap-1.5 text-xs proc-tabular lg:flex">
          <button
            type="button"
            class="proc-metric-btn"
            @click="
              activeMainTab = 'tasks';
              onlyAbnormal = false;
              statusFilter = null;
              triggerReload(false);
            "
          >
            <span class="proc-ink-3">全部</span>
            <span class="font-mono font-semibold proc-ink-1">{{ shapeCounts.all }}</span>
          </button>

          <span class="proc-ink-3 opacity-45">·</span>

          <button
            type="button"
            class="proc-metric-btn"
            :class="{ 'is-active': statusFilter === 'ONLINE' }"
            @click="
              activeMainTab = 'tasks';
              statusFilter = statusFilter === 'ONLINE' ? null : 'ONLINE';
              triggerReload(false);
            "
          >
            <span class="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span class="proc-ink-3">已上线</span>
            <span class="font-mono font-semibold proc-ink-1">{{ shapeCounts.onlineTasks }}</span>
          </button>

          <template v-if="shapeCounts.unstandardizedCount > 0">
            <span class="proc-ink-3 opacity-45">·</span>
            <button type="button" class="proc-metric-btn is-warn" @click="activeMainTab = 'unstandardized'">
              <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
              <span>待建标贴源表</span>
              <span class="font-mono font-semibold">{{ shapeCounts.unstandardizedCount }}</span>
            </button>
          </template>

          <template v-if="shapeCounts.abnormalTasks > 0">
            <span class="proc-ink-3 opacity-45">·</span>
            <button
              type="button"
              class="proc-metric-btn"
              :class="onlyAbnormal ? 'is-danger-active' : 'is-danger'"
              @click="
                activeMainTab = 'tasks';
                onlyAbnormal = !onlyAbnormal;
                triggerReload(false);
              "
            >
              <span class="h-1.5 w-1.5 rounded-full bg-rose-500" />
              <span>阻断/失败</span>
              <span class="font-mono font-semibold">{{ shapeCounts.abnormalTasks }}</span>
            </button>
          </template>

          <span class="hidden proc-ink-3 opacity-45 2xl:inline">·</span>
          <span class="hidden text-xs proc-ink-3 2xl:inline">
            今日
            <strong class="ml-0.5 font-mono font-semibold proc-ink-1">
              {{ (shapeCounts.todayTargetRows ?? 0).toLocaleString() }}
            </strong>
            行
          </span>
        </div>
      </div>

      <!-- 右区：统一 NInput 搜索框 + 治理工具 + 胶囊主 CTA -->
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索任务、贴源表或标准表"
          class="!w-[216px] xl:!w-[244px]"
          @input="handleKeywordInput"
          @keyup.enter="triggerReload(false)"
          @clear="triggerReload(false)"
        >
          <template #prefix>
            <icon-carbon-search class="text-14px proc-ink-3" />
          </template>
          <template #suffix>
            <button
              type="button"
              class="proc-kbd cursor-pointer transition-colors hover:text-[var(--proc-accent)]"
              title="打开毫秒快搜 (Ctrl+K)"
              @click.stop="quickSearchShow = true"
            >
              Ctrl K
            </button>
          </template>
        </NInput>

        <NDropdown
          trigger="click"
          placement="bottom-end"
          :options="governanceToolOptions"
          @select="k => handleGovernanceToolSelect(String(k))"
        >
          <NButton size="small" secondary>
            <template #icon>
              <icon-carbon-settings class="text-14px" />
            </template>
            <span>治理工具</span>
            <span v-if="candidateSynonymCount > 0" class="ml-1 h-1.5 w-1.5 rounded-full bg-amber-500" />
            <icon-carbon-chevron-down class="ml-1 text-12px opacity-75" />
          </NButton>
        </NDropdown>

        <NButton v-if="canAdd" size="small" type="primary" round @click="openWizard()">
          <template #icon>
            <icon-carbon-add />
          </template>
          新建标准化
        </NButton>
      </div>
    </header>

    <!-- 2. 一体化浮空圆角左树右表分栏容器（单一 12px 容器 + 内部 1px 竖线分隔，告别割裂灰沟） -->
    <section class="proc-floating-panel flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <!-- 左侧 224px 同步镜像目录树 -->
      <div
        v-show="!treeCollapsed"
        class="hidden min-h-0 w-[224px] shrink-0 overflow-hidden rd-l-12px lg:flex lg:flex-col"
      >
        <StdMirrorTreePanel
          :tree="mirrorTree"
          :selected-group-id="selectedGroupId"
          :total-std-count="totalStdCount"
          :total-unstandardized-count="totalUnstandardizedCount"
          :loading="treeLoading"
          @select="handleTreeSelect"
          @open-unstandardized="handleOpenUnstandardized"
        />
      </div>

      <!-- 右侧双页签主工作区 -->
      <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <!-- 双页签切换栏 -->
        <div class="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--proc-border)] px-3.5">
          <div class="flex items-center gap-4">
            <button
              type="button"
              class="proc-icon-square-btn"
              :title="treeCollapsed ? '展开同步目录树' : '收起同步目录树'"
              @click="handleTreeToggleClick"
            >
              <icon-carbon-side-panel-open v-if="treeCollapsed" class="text-14px" />
              <icon-carbon-side-panel-close v-else class="text-14px" />
            </button>

            <button
              type="button"
              class="proc-queue-tab !py-2"
              :class="{ 'is-active': activeMainTab === 'tasks' }"
              @click="activeMainTab = 'tasks'"
            >
              <span>已建标任务</span>
              <span class="font-mono text-[11px] proc-ink-3 proc-tabular">{{ shapeCounts.all }}</span>
            </button>

            <button
              type="button"
              class="proc-queue-tab !py-2"
              :class="{ 'is-active': activeMainTab === 'unstandardized' }"
              @click="activeMainTab = 'unstandardized'"
            >
              <span>待标准化贴源表</span>
              <span
                class="rounded-full px-1.5 font-mono text-[11px] proc-tabular"
                :class="
                  shapeCounts.unstandardizedCount > 0
                    ? 'bg-amber-500/15 font-semibold text-amber-700 dark:text-amber-300'
                    : 'proc-ink-3'
                "
              >
                {{ shapeCounts.unstandardizedCount }}
              </span>
            </button>
          </div>

          <button v-if="hasActiveFilter" type="button" class="proc-chip-btn" @click="handleResetFilters">
            <icon-carbon-reset class="text-12px" />
            <span>重置全部</span>
          </button>
        </div>

        <!-- Tab 1：已建标任务 -->
        <div v-if="activeMainTab === 'tasks'" class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <!-- 单行筛选条：与同步任务一致的凹槽分段器 + 异常胶囊 + 筛选按钮 + 刷新按钮 -->
          <div
            class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-3.5 py-2"
          >
            <div class="flex flex-wrap items-center gap-2">
              <div class="proc-seg-track" role="tablist" aria-label="依赖触发形态筛选">
                <button
                  v-for="seg in depShapeSegments"
                  :key="seg.value"
                  type="button"
                  role="tab"
                  :aria-selected="dependencyModeFilter === seg.value"
                  class="proc-seg-item proc-tabular"
                  :class="{ 'is-selected': dependencyModeFilter === seg.value }"
                  @click="
                    dependencyModeFilter = seg.value;
                    triggerReload(false);
                  "
                >
                  <span>{{ seg.label }}</span>
                  <span class="ml-1 font-mono text-[11px] opacity-70">{{ seg.count }}</span>
                </button>
              </div>

              <button
                type="button"
                class="proc-chip-btn"
                :class="{ 'is-danger-active': onlyAbnormal }"
                @click="
                  onlyAbnormal = !onlyAbnormal;
                  triggerReload(false);
                "
              >
                <span>仅看异常/阻断</span>
                <span v-if="shapeCounts.abnormalTasks > 0" class="font-mono text-[10.5px] font-semibold">
                  {{ shapeCounts.abnormalTasks }}
                </span>
              </button>
            </div>

            <div class="flex items-center gap-1.5">
              <NPopover trigger="click" placement="bottom-end">
                <template #trigger>
                  <NButton size="small" :type="statusFilter ? 'primary' : 'default'" secondary>
                    <template #icon>
                      <icon-carbon-filter class="text-14px" />
                    </template>
                    <span>筛选</span>
                    <span v-if="statusFilter" class="ml-1 font-mono text-[11px]">1</span>
                  </NButton>
                </template>
                <div class="flex w-[200px] flex-col gap-2 p-1">
                  <div class="text-xs font-medium proc-ink-2">生命周期状态</div>
                  <NSelect
                    v-model:value="statusFilter"
                    size="small"
                    clearable
                    placeholder="全部状态"
                    :options="statusOptions"
                    @update:value="() => triggerReload(false)"
                  />
                </div>
              </NPopover>

              <NTooltip trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="proc-icon-square-btn"
                    aria-label="刷新任务列表"
                    :disabled="loading"
                    @click="loadData(true)"
                  >
                    <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
                  </button>
                </template>
                刷新任务与目录树
              </NTooltip>
            </div>
          </div>

          <!-- 勾选后按需浮现的批量治理条（静息 0px 占位） -->
          <div
            v-if="checkedRowKeys.length > 0"
            class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] px-3.5 py-1.5 text-xs"
          >
            <span class="font-medium text-[var(--proc-accent)] proc-tabular">
              已选择 {{ checkedRowKeys.length }} 个单表标准化任务
            </span>
            <div class="flex flex-wrap items-center gap-1.5">
              <NButton
                v-if="canHandover"
                size="tiny"
                type="primary"
                secondary
                @click="
                  handoverInitialTab = 'handover';
                  handoverShow = true;
                "
              >
                转交责任人
              </NButton>
              <NButton
                v-if="canOpsControl || canPublish"
                size="tiny"
                secondary
                :loading="batchOperating"
                @click="handleBatchSchedule(true)"
              >
                批量上线调度
              </NButton>
              <NButton
                v-if="canOpsControl || canPublish"
                size="tiny"
                secondary
                :loading="batchOperating"
                @click="handleBatchSchedule(false)"
              >
                批量下线调度
              </NButton>
              <NButton
                v-if="canRemove"
                size="tiny"
                type="error"
                secondary
                :loading="batchOperating"
                @click="handleBatchDelete"
              >
                批量删除
              </NButton>
              <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消</NButton>
            </div>
          </div>

          <!-- 6 列自适应任务表（1366 零溢出） -->
          <div class="min-h-0 flex-1 overflow-hidden">
            <NDataTable
              v-model:checked-row-keys="checkedRowKeys"
              :loading="loading"
              :columns="columns"
              :data="taskList"
              :row-key="row => row.taskId!"
              :row-props="
                row => ({
                  style: 'cursor: pointer;',
                  onClick: () => openInspector(row)
                })
              "
              :bordered="false"
              :flex-height="true"
              :scroll-x="1040"
              :theme-overrides="tableThemeOverrides"
              size="small"
              class="h-full"
            />
          </div>

          <!-- 受控底部分页栏 -->
          <footer
            class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-[var(--proc-border)] bg-[#FAFBFD] px-16px py-8px rd-br-12px dark:bg-white/[0.02]"
          >
            <span class="text-xs proc-ink-3 proc-tabular">共 {{ total }} 个单表标准化任务</span>
            <NPagination
              v-model:page="pageNum"
              v-model:page-size="pageSize"
              size="small"
              :item-count="total"
              show-size-picker
              :page-sizes="[20, 50, 100]"
              @update:page="
                () => {
                  syncRouteQuery();
                  loadData(false);
                }
              "
              @update:page-size="() => triggerReload(false)"
            />
          </footer>
        </div>

        <!-- Tab 2：待标准化贴源表发现与一键批量建标 -->
        <StdUnstandardizedTab
          v-else
          ref="unstdTabRef"
          :view-scope="viewScope"
          :group-id="selectedGroupId"
          :keyword="keyword"
          :can-batch-create="canBatchCreate"
          :can-add="canAdd"
          @created="
            () => {
              activeMainTab = 'tasks';
              loadData(true);
            }
          "
          @open-wizard-with-table="item => openWizard(null, item.targetTableId)"
          @open-sync-job="openSyncJob"
        />
      </div>
    </section>

    <!-- 窄屏左侧目录树抽屉 -->
    <NDrawer v-model:show="mobileTreeShow" placement="left" :width="276">
      <NDrawerContent title="同步来源目录" closable body-content-style="padding: 0">
        <StdMirrorTreePanel
          :tree="mirrorTree"
          :selected-group-id="selectedGroupId"
          :total-std-count="totalStdCount"
          :total-unstandardized-count="totalUnstandardizedCount"
          :loading="treeLoading"
          @select="handleTreeSelect"
          @open-unstandardized="handleOpenUnstandardized"
        />
      </NDrawerContent>
    </NDrawer>

    <!-- 460px Apple 速览与 1 跳依赖链路抽屉 -->
    <ProcTaskInspectorDrawer
      v-model:show="inspectorShow"
      :task="inspectedTask"
      :can-manage-dep="canManageDep"
      :can-run="canRun"
      :running-task-id="runningTaskId"
      :chain-running-task-id="chainRunningTaskId"
      @updated="loadData(true)"
      @open-editor="t => openWizard(t.taskId)"
      @open-versions="openVersions"
      @open-transcode="openTranscodeReport"
      @open-logs="openLogs"
      @run-now="handleRunNow"
      @chain-run="handleChainRun"
      @open-sync-job="openSyncJob"
      @open-downstream-task="
        dn =>
          dn.taskMode === 'FUSION_MATRIX'
            ? router.push({ name: 'processing_fusion', query: { taskId: String(dn.taskId) } })
            : openWizard(dn.taskId)
      "
    />

    <!-- Ctrl+K 毫秒快搜弹窗 -->
    <ProcQuickSearchModal
      v-model:show="quickSearchShow"
      task-mode="SINGLE_STD"
      :view-scope="viewScope"
      @select="openInspector"
      @open-editor="t => openWizard(t.taskId)"
    />

    <!-- 责任人批量交接弹窗 -->
    <ProcOwnerHandoverModal
      v-model:show="handoverShow"
      task-mode="SINGLE_STD"
      :task-ids="checkedRowKeys"
      :initial-tab="handoverInitialTab"
      @done="
        () => {
          checkedRowKeys = [];
          loadData(false);
        }
      "
    />

    <!-- 对标知识库 & 版本快照抽屉 -->
    <ProcKnowledgeVersionDrawers
      v-model:kb-show="kbDrawerShow"
      v-model:version-show="versionDrawerShow"
      :align-metrics="alignMetrics"
      :version-task-id="versionTaskId"
      :version-task-name="versionTaskName"
      @kb-updated="loadData(false)"
    />

    <!-- 代码转换率详细抽屉 -->
    <ProcTaskTranscodeReportDrawer
      v-model:show="transcodeDrawerShow"
      :task-id="transcodeTaskId"
      :task-name="transcodeTaskName"
      @changed="loadData(false)"
    />
  </div>
</template>
