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
  fetchDeleteProcTask,
  fetchGetProcFusionOrgTree,
  fetchGetProcShapeCounts,
  fetchGetProcTasks,
  fetchRunProcTaskNow,
  fetchSyncProcTaskLineage,
  fetchToggleProcSchedule
} from '@/service/api/processing';
import ProcTaskTranscodeReportDrawer from '../components/task-transcode-report-drawer.vue';
import FusionScheduleDrawer from '../fusion/modules/fusion-schedule-drawer.vue';
import ThemeElementDiscoveryDrawer from '../fusion/modules/theme-element-discovery-drawer.vue';
import { createProcTableThemeOverrides, formatRunStatus } from '../utils/proc-copy';
import '../styles/processing-studio.css';
import ProcTaskInspectorDrawer from '../tasks/modules/proc-task-inspector-drawer.vue';
import ProcQuickSearchModal from '../tasks/modules/proc-quick-search-modal.vue';
import ProcOwnerHandoverModal from '../tasks/modules/proc-owner-handover-modal.vue';
import ProcKnowledgeVersionDrawers from '../tasks/modules/proc-knowledge-version-drawers.vue';

defineOptions({ name: 'ProcessingFusionTasksPage' });

const TREE_STORAGE_KEY = 'tianshu.proc.fusion.tree.collapsed';
const router = useRouter();
const route = useRoute();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const canAdd = computed(() => hasAuth('processing:task:add'));
const canRemove = computed(() => hasAuth('processing:task:remove'));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const canRun = computed(() => hasAuth('processing:task:run'));
const canOpsControl = computed(() => hasAuth('processing:ops:control'));
const canHandover = computed(() => hasAuth('processing:task:owner:handover'));

const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

const viewScope = ref<'MINE' | 'ALL'>('ALL');
const selectedCategoryId = ref<CommonType.IdType | null>(null);
const statusFilter = ref<string | null>(null);
const onlyAbnormal = ref(false);
const keyword = ref('');
const treeFilterText = ref('');
const pageNum = ref(1);
const pageSize = ref(20);

const treeCollapsed = ref(false);
const mobileTreeShow = ref(false);

const loading = ref(false);
const treeLoading = ref(false);
const taskList = ref<Api.Processing.ProcTask[]>([]);
const total = ref(0);
const checkedRowKeys = ref<CommonType.IdType[]>([]);
const orgTree = ref<Api.Processing.FusionOrgTreeNode[]>([]);
const orgTreeTotal = ref(0);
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

const runningTaskId = ref<CommonType.IdType | null>(null);
const batchOperating = ref(false);
const inspectorShow = ref(false);
const inspectedTask = ref<Api.Processing.ProcTask | null>(null);
const quickSearchShow = ref(false);
const handoverShow = ref(false);
const handoverInitialTab = ref<'handover' | 'logs'>('handover');
const versionDrawerShow = ref(false);
const versionTaskId = ref<CommonType.IdType | null>(null);
const versionTaskName = ref('');
const transcodeDrawerShow = ref(false);
const transcodeTaskId = ref<CommonType.IdType | null>(null);
const transcodeTaskName = ref('');
const discoveryDrawerShow = ref(false);
const scheduleDrawerShow = ref(false);
const scheduleTargetTask = ref<Api.Processing.ProcTask | null>(null);

let searchTimer: number | null = null;

const statusOptions = [
  { label: '草稿编辑中', value: 'DRAFT' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '调度上线', value: 'ONLINE' },
  { label: '已下线', value: 'OFFLINE' }
];

const canSwitchAllScope = computed(() => shapeCounts.value.maxAllowedScope !== 'MINE');
const hasActiveFilter = computed(() =>
  Boolean(keyword.value.trim() || statusFilter.value || onlyAbnormal.value || selectedCategoryId.value !== null)
);

const expandedOrgIds = ref<Set<string>>(new Set());

watch(
  orgTree,
  nodes => {
    if (!nodes.length || expandedOrgIds.value.size > 0) return;
    const next = new Set<string>();
    const walk = (list: Api.Processing.FusionOrgTreeNode[]) => {
      for (const n of list) {
        if (n.children?.length) {
          next.add(String(n.categoryId));
          walk(n.children);
        }
      }
    };
    walk(nodes);
    expandedOrgIds.value = next;
  },
  { immediate: true }
);

function toggleOrgExpand(categoryId: CommonType.IdType) {
  const key = String(categoryId);
  const next = new Set(expandedOrgIds.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedOrgIds.value = next;
}

function orgNodeDotColor(node: Api.Processing.FusionOrgTreeNode, depth: number): string {
  if (depth >= 2) return 'bg-sky-500';
  if (node.rootCode === 'SPECIAL') return 'bg-violet-500';
  if (node.rootCode === 'KNOWLEDGE') return 'bg-emerald-500';
  return 'bg-primary';
}

const totalOrgAbnormalCount = computed(() => orgTree.value.reduce((sum, n) => sum + Number(n.abnormalCount || 0), 0));

const flatOrgNodes = computed(() => {
  const kw = treeFilterText.value.trim().toLowerCase();
  const out: Array<{
    node: Api.Processing.FusionOrgTreeNode;
    depth: number;
    hasChildren: boolean;
    expanded: boolean;
  }> = [];
  const walk = (list: Api.Processing.FusionOrgTreeNode[], depth: number) => {
    for (const n of list) {
      const ch = n.children || [];
      const hasChildren = ch.length > 0;
      const selfHit = !kw || n.categoryName.toLowerCase().includes(kw);
      const childHit = ch.some(c => c.categoryName.toLowerCase().includes(kw));
      if (selfHit || childHit) {
        const isExpanded = Boolean(kw) || expandedOrgIds.value.has(String(n.categoryId));
        out.push({ node: n, depth, hasChildren, expanded: isExpanded });
        if (hasChildren && isExpanded) walk(ch, depth + 1);
      }
    }
  };
  walk(orgTree.value, 1);
  return out;
});

function initTreePreference() {
  try {
    const saved = window.localStorage.getItem(TREE_STORAGE_KEY);
    if (saved === '1' || saved === '0') {
      treeCollapsed.value = saved === '1';
      return;
    }
  } catch {
    // ignore
  }
  treeCollapsed.value = window.innerWidth < 1440;
}

function toggleTreeCollapsed() {
  treeCollapsed.value = !treeCollapsed.value;
  try {
    window.localStorage.setItem(TREE_STORAGE_KEY, treeCollapsed.value ? '1' : '0');
  } catch {
    // ignore
  }
}

function handleTreeToggleClick() {
  if (window.innerWidth < 1024) {
    mobileTreeShow.value = true;
  } else {
    toggleTreeCollapsed();
  }
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => triggerReload(false), 260);
}

function hydrateFromRoute() {
  const q = route.query;
  if (q.scope === 'MINE' || q.scope === 'ALL') viewScope.value = q.scope;
  if (q.catId) selectedCategoryId.value = String(q.catId);
  if (typeof q.status === 'string' && q.status) statusFilter.value = q.status;
  if (q.onlyAbnormal === '1') onlyAbnormal.value = true;
  if (typeof q.keyword === 'string') keyword.value = q.keyword;
  if (q.page) {
    const p = Number(q.page);
    if (!Number.isNaN(p) && p > 0) pageNum.value = p;
  }
}

function syncRoute() {
  const query: Record<string, string> = {};
  if (viewScope.value !== 'ALL') query.scope = viewScope.value;
  if (selectedCategoryId.value !== null) query.catId = String(selectedCategoryId.value);
  if (statusFilter.value) query.status = statusFilter.value;
  if (onlyAbnormal.value) query.onlyAbnormal = '1';
  if (keyword.value.trim()) query.keyword = keyword.value.trim();
  if (pageNum.value > 1) query.page = String(pageNum.value);
  router.replace({ query });
}

async function loadTree() {
  treeLoading.value = true;
  try {
    const res = await fetchGetProcFusionOrgTree({ viewScope: viewScope.value });
    if (!res.error && res.data) {
      orgTree.value = res.data.tree || [];
      orgTreeTotal.value = res.data.totalCount || 0;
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
        taskMode: 'FUSION_MATRIX',
        viewScope: viewScope.value,
        orgCategoryId: selectedCategoryId.value ?? undefined,
        status: statusFilter.value || undefined,
        onlyAbnormal: onlyAbnormal.value || undefined,
        keyword: keyword.value.trim() || undefined,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      }),
      fetchGetProcShapeCounts({
        taskMode: 'FUSION_MATRIX',
        viewScope: viewScope.value,
        orgCategoryId: selectedCategoryId.value ?? undefined,
        keyword: keyword.value.trim() || undefined,
        status: statusFilter.value || undefined,
        onlyAbnormal: onlyAbnormal.value || undefined
      })
    ];
    if (refreshTree) calls.push(loadTree());
    const [taskRes, countRes] = await Promise.all(calls);
    if (!taskRes.error && taskRes.data) {
      taskList.value = taskRes.data.rows || [];
      total.value = Number(taskRes.data.total || 0);
    }
    if (!countRes.error && countRes.data) {
      shapeCounts.value = countRes.data;
    }
  } finally {
    loading.value = false;
  }
}

function triggerReload(refreshTree = false) {
  pageNum.value = 1;
  checkedRowKeys.value = [];
  syncRoute();
  loadData(refreshTree);
}

function openFusionDesigner(taskId?: CommonType.IdType | null, extraQuery?: Record<string, string>) {
  if (taskId) {
    router.push({ name: 'processing_fusion', query: { taskId: String(taskId), ...extraQuery } });
  } else {
    router.push({ name: 'processing_fusion', query: { mode: 'new', ...extraQuery } });
  }
}

function handleThemeAutoGenerated(detail: Api.Processing.ProcFusionDetail) {
  loadData(true);
  if (detail.task?.taskId) {
    openFusionDesigner(detail.task.taskId, { view: 'dag' });
  }
}

function isPublished(row: Api.Processing.ProcTask) {
  return (row.currentVersion ?? 0) > 0 || ['PUBLISHED', 'ONLINE', 'OFFLINE'].includes(String(row.status || ''));
}

async function handleRunNow(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  runningTaskId.value = row.taskId;
  try {
    const res = await fetchRunProcTaskNow(row.taskId);
    if (!res.error && res.data) {
      window.$message?.success(`融合批次 ${res.data.batchNo} ${formatRunStatus(res.data.status)}`);
      await loadData(false);
    }
  } finally {
    runningTaskId.value = null;
  }
}

async function handleToggleSchedule(row: Api.Processing.ProcTask, online: boolean) {
  if (!row.taskId) return;
  const res = await fetchToggleProcSchedule(row.taskId, online);
  if (!res.error) {
    window.$message?.success(online ? '融合定时调度已上线' : '融合定时调度已下线');
    await loadData(false);
  }
}

async function handleDelete(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  window.$dialog?.warning({
    title: '确认删除多表融合任务',
    content: `删除「${row.taskName}」将同时清理其多源分支映射与依赖关系（不影响物理表数据），确定继续？`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      const res = await fetchDeleteProcTask(row.taskId!);
      if (!res.error) {
        window.$message?.success('融合任务已删除');
        await loadData(true);
      }
    }
  });
}

async function handleBatchSchedule(online: boolean) {
  if (!checkedRowKeys.value.length) return;
  batchOperating.value = true;
  try {
    const res = await fetchBatchScheduleProcTasks({ taskIds: checkedRowKeys.value, enabled: online });
    if (!res.error && res.data) {
      window.$message?.success(`批量${online ? '上线' : '下线'}成功 ${res.data.successCount} 个任务`);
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
    title: '批量删除多表融合任务',
    content: `确定删除已勾选的 ${checkedRowKeys.value.length} 个多表融合任务？`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      batchOperating.value = true;
      try {
        const res = await fetchBatchDeleteProcTasks({ taskIds: checkedRowKeys.value });
        if (!res.error && res.data) {
          window.$message?.success(`已删除 ${res.data.successCount} 个融合任务`);
          checkedRowKeys.value = [];
          await loadData(true);
        }
      } finally {
        batchOperating.value = false;
      }
    }
  });
}

function buildMoreOptions(row: Api.Processing.ProcTask): DropdownOption[] {
  const pub = isPublished(row);
  const opts: DropdownOption[] = [
    { label: '进入融合 DAG / 矩阵工作室', key: 'edit' },
    { label: '调度与分区写入配置', key: 'scheduleConfig' },
    { label: `版本快照 (v${row.currentVersion ?? 0})`, key: 'versions', disabled: !pub }
  ];
  if (canOpsControl.value || canPublish.value) {
    const isOnline = row.scheduleStatus === 'ONLINE';
    opts.push({
      label: isOnline ? '下线定时调度' : '上线定时调度',
      key: isOnline ? 'offline' : 'online',
      disabled: !pub
    });
  }
  opts.push({ label: '同步多源血缘', key: 'lineage' });
  opts.push({ label: '运行实例与日志', key: 'logs' });
  if (canRemove.value) {
    opts.push({ type: 'divider', key: 'd1' });
    opts.push({ label: '删除融合任务', key: 'delete' });
  }
  return opts;
}

async function handleMoreSelect(key: string, row: Api.Processing.ProcTask) {
  if (key === 'edit') openFusionDesigner(row.taskId);
  else if (key === 'scheduleConfig') {
    scheduleTargetTask.value = row;
    scheduleDrawerShow.value = true;
  } else if (key === 'versions') {
    versionTaskId.value = row.taskId ?? null;
    versionTaskName.value = row.taskName;
    versionDrawerShow.value = true;
  } else if (key === 'online') handleToggleSchedule(row, true);
  else if (key === 'offline') handleToggleSchedule(row, false);
  else if (key === 'lineage' && row.taskId) {
    const res = await fetchSyncProcTaskLineage(row.taskId);
    if (!res.error && res.data) window.$message?.success(res.data.message || '血缘同步完成');
  } else if (key === 'logs') {
    router.push({ path: '/ops/instances', query: { domain: 'PROCESSING', keyword: row.taskCode || row.taskName } });
  } else if (key === 'delete') handleDelete(row);
}

const columns = computed<DataTableColumns<Api.Processing.ProcTask>>(() => [
  { type: 'selection', width: 40 },
  {
    title: '多表融合任务',
    key: 'taskName',
    minWidth: 205,
    render: row => (
      <div class="flex flex-col gap-0.5 py-0.5">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[13px] font-semibold proc-ink-1 hover:text-[var(--proc-accent)]"
            title={row.taskName}
            onClick={e => {
              e.stopPropagation();
              openFusionDesigner(row.taskId);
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
    title: '多源分支 → 目标主题/要素表',
    key: 'fusionTopology',
    minWidth: 235,
    render: row => {
      const tgt = row.targetDbName ? `${row.targetDbName}.${row.targetTableName}` : row.targetTableName || '待建目标表';
      return (
        <div class="flex flex-col gap-0.5 text-xs">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[10.5px]">
              {row.fusionBranchCount ?? 1} 路来源
            </span>
            {row.executionMode === 'DAG_PARTITIONED' && (
              <span class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10px]">
                DAG {row.dagSuccessBranchCount ?? 0}/{row.dagTotalBranchCount ?? row.fusionBranchCount ?? 0}
              </span>
            )}
            {(row.newCandidateSourceCount ?? 0) > 0 && (
              <button
                type="button"
                class="cursor-pointer rounded-full border-0 bg-amber-500/15 px-1.5 py-0 font-mono text-[10px] font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                onClick={e => {
                  e.stopPropagation();
                  openFusionDesigner(row.taskId, { view: 'dag', discover: '1' });
                }}
              >
                发现 +{row.newCandidateSourceCount} 新表
              </button>
            )}
            <span class="truncate font-mono text-[11.5px] proc-ink-2" title={row.sourceTableName}>
              {row.sourceTableName || '未配置分支'}
            </span>
          </div>
          <div class="flex items-center gap-1.5 font-mono text-[11.5px]">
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
    title: '上游汇聚依赖',
    key: 'upstreams',
    width: 148,
    render: row => {
      const tot = row.fusionTotalUpstreamCount ?? 0;
      const rdy = row.fusionReadyUpstreamCount ?? 0;
      if (tot === 0) return <span class="text-xs proc-ink-3">独立调度</span>;
      const allOk = rdy >= tot;
      return (
        <div class="flex flex-col gap-0.5 text-xs proc-tabular">
          <span class={allOk ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
            {rdy}/{tot} 路就绪
          </span>
          <span class="text-[11px] proc-ink-3">{allOk ? '上游齐备可融合' : '等待上游表更新'}</span>
        </div>
      );
    }
  },
  {
    title: '最近运行与产出',
    key: 'runStatus',
    width: 152,
    render: row => (
      <div class="flex flex-col gap-0.5 text-xs proc-tabular">
        <span
          class={
            row.lastRunStatus === 'SUCCESS'
              ? 'font-medium text-emerald-700 dark:text-emerald-400'
              : row.lastRunStatus === 'FAILED' || row.lastRunStatus === 'CIRCUIT_BROKEN'
                ? 'font-medium text-rose-700 dark:text-rose-400'
                : 'proc-ink-3'
          }
        >
          {row.lastRunStatus ? formatRunStatus(row.lastRunStatus) : '未执行'}
        </span>
        <span class="font-mono text-[11px] proc-ink-3">
          {row.todayTargetRows ? `今日 ${row.todayTargetRows.toLocaleString()} 行` : row.cronExpr || '手动触发'}
        </span>
      </div>
    )
  },
  {
    title: '发布与责任',
    key: 'statusOwner',
    width: 112,
    render: row => {
      const map: Record<string, { cls: string; label: string }> = {
        ONLINE: { cls: 'proc-pill-ok', label: '已上线' },
        PUBLISHED: { cls: 'proc-pill-accent', label: '已发布' },
        OFFLINE: { cls: 'proc-pill-neutral', label: '已下线' },
        DRAFT: { cls: 'proc-pill-neutral', label: '草稿' }
      };
      const cfg = map[row.status || 'DRAFT'] || map.DRAFT;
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
    width: 146,
    align: 'right',
    render: row => {
      const pub = isPublished(row);
      return (
        <div class="flex items-center justify-end gap-1 whitespace-nowrap">
          {canRun.value && (
            <NButton
              size="tiny"
              secondary
              type="primary"
              disabled={!pub}
              loading={String(runningTaskId.value) === String(row.taskId)}
              onClick={e => {
                e.stopPropagation();
                handleRunNow(row);
              }}
            >
              运行
            </NButton>
          )}
          <NButton
            size="tiny"
            quaternary
            onClick={e => {
              e.stopPropagation();
              inspectedTask.value = row;
              inspectorShow.value = true;
            }}
          >
            详情
          </NButton>
          <NDropdown
            trigger="click"
            placement="bottom-end"
            options={buildMoreOptions(row)}
            onSelect={k => handleMoreSelect(String(k), row)}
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

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    quickSearchShow.value = true;
  }
}

onMounted(async () => {
  initTreePreference();
  hydrateFromRoute();
  window.addEventListener('keydown', handleKeydown);
  await loadData(true);
});

onActivated(() => {
  loadData(true);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  if (searchTimer !== null) window.clearTimeout(searchTimer);
});
</script>

<template>
  <div
    class="proc-studio-scope min-h-520px w-full flex-col-stretch gap-8px overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 1. 浮空圆角单层命令栏（与同步任务 / 单表标准化 100% 同源） -->
    <header
      class="proc-floating-shell flex shrink-0 flex-wrap items-center justify-between gap-x-10px gap-y-6px px-14px py-7px"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-2.5">
        <div class="flex shrink-0 items-center gap-2">
          <h1 class="m-0 whitespace-nowrap text-[15px] font-semibold tracking-tight proc-ink-1">多表融合</h1>
          <div class="proc-seg-track">
            <button
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': viewScope === 'MINE' }"
              @click="
                viewScope = 'MINE';
                triggerReload(true);
              "
            >
              我负责的
            </button>
            <button
              v-if="canSwitchAllScope"
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': viewScope === 'ALL' }"
              @click="
                viewScope = 'ALL';
                triggerReload(true);
              "
            >
              全部任务
            </button>
          </div>
        </div>

        <span class="hidden h-4 w-px bg-[var(--proc-border-strong)] lg:inline-block" />

        <div class="hidden items-center gap-1.5 text-xs proc-tabular lg:flex">
          <button
            type="button"
            class="proc-metric-btn"
            @click="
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
              statusFilter = statusFilter === 'ONLINE' ? null : 'ONLINE';
              triggerReload(false);
            "
          >
            <span class="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span class="proc-ink-3">已上线</span>
            <span class="font-mono font-semibold proc-ink-1">{{ shapeCounts.onlineTasks }}</span>
          </button>

          <template v-if="shapeCounts.abnormalTasks > 0">
            <span class="proc-ink-3 opacity-45">·</span>
            <button
              type="button"
              class="proc-metric-btn"
              :class="onlyAbnormal ? 'is-danger-active' : 'is-danger'"
              @click="
                onlyAbnormal = !onlyAbnormal;
                triggerReload(false);
              "
            >
              <span class="h-1.5 w-1.5 rounded-full bg-rose-500" />
              <span>异常</span>
              <span class="font-mono font-semibold">{{ shapeCounts.abnormalTasks }}</span>
            </button>
          </template>
        </div>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索融合任务或目标主题表"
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

        <NButton v-if="canAdd" size="small" secondary @click="discoveryDrawerShow = true">
          <template #icon>
            <icon-carbon-radar class="text-14px" />
          </template>
          要素发现建主题
        </NButton>

        <NButton size="small" secondary @click="router.push('/processing/tasks')">
          <template #icon>
            <icon-carbon-clean class="text-14px" />
          </template>
          单表标准化
        </NButton>

        <NButton v-if="canAdd" size="small" type="primary" round @click="openFusionDesigner()">
          <template #icon>
            <icon-carbon-add />
          </template>
          新建多表融合
        </NButton>
      </div>
    </header>

    <!-- 2. 一体化浮空圆角左树右表分栏容器 -->
    <section class="proc-floating-panel flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <aside
        v-show="!treeCollapsed"
        class="proc-tree-panel hidden min-h-0 w-[224px] shrink-0 flex-col overflow-hidden rd-l-12px border-r border-[#0F172A]/[0.07] lg:flex dark:border-white/8"
      >
        <!-- 顶部栏（与同步任务 / 单表标准化 100% 同构） -->
        <div class="flex shrink-0 items-center justify-between gap-6px px-12px pb-8px pt-11px">
          <div class="flex items-center gap-5px">
            <span class="text-12.5px text-[#0F172A] font-600 dark:text-slate-100">目标组织分层</span>
            <NTooltip trigger="hover">
              <template #trigger>
                <icon-carbon-information class="cursor-help text-13px text-[#64748B] dark:text-[#98A2B3]" />
              </template>
              按数据组织分层（资源库 / 主题库 / 知识库 / 业务·专题库 / 业务要素索引库）归类多表融合模型。
            </NTooltip>
          </div>
        </div>

        <!-- 本地即时树过滤 -->
        <div class="shrink-0 px-10px pb-8px">
          <NInput v-model:value="treeFilterText" size="tiny" clearable placeholder="筛选分层或主题域…">
            <template #prefix>
              <icon-carbon-search class="text-12px text-[#64748B] dark:text-[#98A2B3]" />
            </template>
          </NInput>
        </div>

        <!-- 全部融合主题汇总入口 -->
        <div class="shrink-0 px-8px pb-4px">
          <button
            type="button"
            class="proc-tree-row w-full"
            :class="{ 'is-selected': selectedCategoryId === null }"
            @click="
              selectedCategoryId = null;
              triggerReload(false);
            "
          >
            <span class="min-w-0 flex flex-1 items-center gap-6px">
              <icon-carbon-folders class="shrink-0 text-14px text-primary" />
              <span class="truncate text-12.5px font-500">全部融合主题</span>
            </span>
            <span class="flex shrink-0 items-center gap-4px tabular-nums">
              <span
                v-if="totalOrgAbnormalCount > 0"
                class="rd-full bg-[#C81E2B]/12 px-5px py-0.5px font-mono text-10.5px text-[#C81E2B] font-600 leading-tight dark:bg-rose-500/22 dark:text-rose-300"
              >
                {{ totalOrgAbnormalCount }}
              </span>
              <span class="font-mono text-11.5px text-[#64748B] dark:text-[#98A2B3]">{{ orgTreeTotal }}</span>
            </span>
          </button>
        </div>

        <!-- 目录树主体 -->
        <div class="proc-tree-scroll min-h-0 flex-1 overflow-y-auto px-8px pb-10px">
          <div
            v-if="flatOrgNodes.length === 0"
            class="px-8px py-24px text-center text-12px text-[#64748B] dark:text-[#98A2B3]"
          >
            {{ treeFilterText.trim() ? '无匹配目录节点' : '暂无目标组织分层' }}
          </div>

          <div v-else class="flex flex-col gap-1px">
            <div
              v-for="item in flatOrgNodes"
              :key="String(item.node.categoryId)"
              class="proc-tree-row group"
              :class="{
                'is-selected': String(selectedCategoryId) === String(item.node.categoryId),
                'is-empty-node':
                  orgTreeTotal > 0 &&
                  item.node.taskCount === 0 &&
                  String(selectedCategoryId) !== String(item.node.categoryId)
              }"
              :style="{ paddingLeft: `${(item.depth - 1) * 12 + 6}px` }"
              :title="item.node.categoryName"
              @click="
                selectedCategoryId = item.node.categoryId;
                triggerReload(false);
              "
            >
              <button
                v-if="item.hasChildren"
                type="button"
                class="inline-flex h-16px w-16px shrink-0 items-center justify-center border-0 rd-4px bg-transparent p-0 text-[#64748B] hover:bg-[#0F172A]/[0.06] dark:text-[#98A2B3] dark:hover:bg-white/10"
                :aria-label="item.expanded ? '收起子目录' : '展开子目录'"
                @click.stop="toggleOrgExpand(item.node.categoryId)"
              >
                <icon-carbon-chevron-right
                  class="text-11px transition-transform duration-150"
                  :class="{ 'rotate-90': item.expanded }"
                />
              </button>
              <span v-else class="inline-block h-16px w-16px shrink-0" />

              <span
                class="h-6px w-6px shrink-0 rd-full"
                :class="orgNodeDotColor(item.node, item.depth)"
                aria-hidden="true"
              />

              <span class="min-w-0 flex-1 truncate text-12.5px">{{ item.node.categoryName }}</span>

              <span class="flex shrink-0 items-center gap-4px pr-2px tabular-nums">
                <span
                  v-if="item.node.abnormalCount > 0"
                  class="rd-full bg-[#C81E2B]/12 px-4.5px py-0.5px font-mono text-10px text-[#C81E2B] font-600 leading-tight dark:bg-rose-500/22 dark:text-rose-300"
                >
                  {{ item.node.abnormalCount }}
                </span>
                <span
                  class="font-mono text-11px"
                  :class="
                    item.node.taskCount > 0
                      ? 'text-[#475569] font-500 dark:text-slate-300'
                      : 'text-[#94A3B8] dark:text-slate-500'
                  "
                >
                  {{ item.node.taskCount }}
                </span>
              </span>
            </div>
          </div>
        </div>
      </aside>

      <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <!-- 筛选条 -->
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-3.5 py-2"
        >
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="proc-icon-square-btn"
              :title="treeCollapsed ? '展开组织分层树' : '收起组织分层树'"
              @click="handleTreeToggleClick"
            >
              <icon-carbon-side-panel-open v-if="treeCollapsed" class="text-14px" />
              <icon-carbon-side-panel-close v-else class="text-14px" />
            </button>

            <NSelect
              v-model:value="statusFilter"
              size="small"
              clearable
              placeholder="全部状态"
              :options="statusOptions"
              style="width: 128px"
              @update:value="() => triggerReload(false)"
            />

            <button
              type="button"
              class="proc-chip-btn"
              :class="{ 'is-danger-active': onlyAbnormal }"
              @click="
                onlyAbnormal = !onlyAbnormal;
                triggerReload(false);
              "
            >
              <span>仅看异常</span>
              <span v-if="shapeCounts.abnormalTasks > 0" class="font-mono text-[10.5px] font-semibold">
                {{ shapeCounts.abnormalTasks }}
              </span>
            </button>

            <button
              v-if="hasActiveFilter"
              type="button"
              class="proc-chip-btn"
              @click="
                keyword = '';
                statusFilter = null;
                onlyAbnormal = false;
                selectedCategoryId = null;
                triggerReload(false);
              "
            >
              重置全部
            </button>
          </div>

          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="proc-icon-square-btn"
                aria-label="刷新融合任务"
                :disabled="loading"
                @click="loadData(true)"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新多表融合列表
          </NTooltip>
        </div>

        <!-- 批量治理浮条 -->
        <div
          v-if="checkedRowKeys.length > 0"
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] px-3.5 py-1.5 text-xs"
        >
          <span class="font-medium text-[var(--proc-accent)]">已选择 {{ checkedRowKeys.length }} 个多表融合任务</span>
          <div class="flex items-center gap-1.5">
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
              批量上线
            </NButton>
            <NButton
              v-if="canOpsControl || canPublish"
              size="tiny"
              secondary
              :loading="batchOperating"
              @click="handleBatchSchedule(false)"
            >
              批量下线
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

        <!-- 多表融合主表格 -->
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
                onClick: () => {
                  inspectedTask = row;
                  inspectorShow = true;
                }
              })
            "
            :bordered="false"
            :flex-height="true"
            :scroll-x="1020"
            :theme-overrides="tableThemeOverrides"
            size="small"
            class="h-full"
          />
        </div>

        <footer
          class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-[var(--proc-border)] bg-[#FAFBFD] px-16px py-8px rd-br-12px dark:bg-white/[0.02]"
        >
          <span class="text-xs proc-ink-3 proc-tabular">共 {{ total }} 个多表融合任务</span>
          <NPagination
            v-model:page="pageNum"
            v-model:page-size="pageSize"
            size="small"
            :item-count="total"
            show-size-picker
            :page-sizes="[20, 50, 100]"
            @update:page="
              () => {
                syncRoute();
                loadData(false);
              }
            "
            @update:page-size="() => triggerReload(false)"
          />
        </footer>
      </div>
    </section>

    <NDrawer v-model:show="mobileTreeShow" placement="left" :width="268">
      <NDrawerContent title="目标组织分层" closable>
        <div class="flex flex-col gap-1px">
          <button
            type="button"
            class="proc-tree-row w-full"
            :class="{ 'is-selected': selectedCategoryId === null }"
            @click="
              selectedCategoryId = null;
              mobileTreeShow = false;
              triggerReload(false);
            "
          >
            <span class="min-w-0 flex flex-1 items-center gap-6px">
              <icon-carbon-folders class="shrink-0 text-14px text-primary" />
              <span class="truncate text-12.5px font-500">全部融合主题</span>
            </span>
            <span class="font-mono text-11.5px text-[#64748B] dark:text-[#98A2B3]">{{ orgTreeTotal }}</span>
          </button>
          <div
            v-for="item in flatOrgNodes"
            :key="String(item.node.categoryId)"
            class="proc-tree-row"
            :class="{ 'is-selected': String(selectedCategoryId) === String(item.node.categoryId) }"
            :style="{ paddingLeft: `${(item.depth - 1) * 12 + 6}px` }"
            @click="
              selectedCategoryId = item.node.categoryId;
              mobileTreeShow = false;
              triggerReload(false);
            "
          >
            <span
              class="h-6px w-6px shrink-0 rd-full"
              :class="orgNodeDotColor(item.node, item.depth)"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate text-12.5px">{{ item.node.categoryName }}</span>
            <span class="font-mono text-11px text-[#94A3B8]">{{ item.node.taskCount }}</span>
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <ProcTaskInspectorDrawer
      v-model:show="inspectorShow"
      :task="inspectedTask"
      :can-manage-dep="false"
      :can-run="canRun"
      :running-task-id="runningTaskId"
      @updated="loadData(false)"
      @open-editor="t => openFusionDesigner(t.taskId)"
      @open-versions="
        t => {
          versionTaskId = t.taskId ?? null;
          versionTaskName = t.taskName;
          versionDrawerShow = true;
        }
      "
      @open-transcode="
        t => {
          transcodeTaskId = t.taskId ?? null;
          transcodeTaskName = t.taskName;
          transcodeDrawerShow = true;
        }
      "
      @open-logs="
        t => router.push({ path: '/ops/instances', query: { domain: 'PROCESSING', keyword: t.taskCode || t.taskName } })
      "
      @run-now="handleRunNow"
      @open-sync-job="id => router.push({ path: '/integration/jobs', query: { keyword: String(id) } })"
      @open-downstream-task="dn => router.push({ name: 'processing_wizard', query: { taskId: String(dn.taskId) } })"
    />

    <ProcQuickSearchModal
      v-model:show="quickSearchShow"
      task-mode="FUSION_MATRIX"
      :view-scope="viewScope"
      @select="
        t => {
          inspectedTask = t;
          inspectorShow = true;
        }
      "
      @open-editor="t => openFusionDesigner(t.taskId)"
    />

    <ProcOwnerHandoverModal
      v-model:show="handoverShow"
      task-mode="FUSION_MATRIX"
      :task-ids="checkedRowKeys"
      :initial-tab="handoverInitialTab"
      @done="
        () => {
          checkedRowKeys = [];
          loadData(false);
        }
      "
    />

    <ProcKnowledgeVersionDrawers
      v-model:version-show="versionDrawerShow"
      :kb-show="false"
      :version-task-id="versionTaskId"
      :version-task-name="versionTaskName"
    />

    <ProcTaskTranscodeReportDrawer
      v-model:show="transcodeDrawerShow"
      :task-id="transcodeTaskId"
      :task-name="transcodeTaskName"
      @changed="loadData(false)"
    />

    <FusionScheduleDrawer v-model:show="scheduleDrawerShow" :task="scheduleTargetTask" @saved="() => loadData(false)" />

    <ThemeElementDiscoveryDrawer v-model:show="discoveryDrawerShow" @generated="handleThemeAutoGenerated" />
  </div>
</template>
