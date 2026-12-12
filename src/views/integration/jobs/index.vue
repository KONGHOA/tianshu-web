<script setup lang="ts">
import { computed, h, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  type DataTableColumns,
  type DataTableProps,
  type DropdownOption,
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
import { fetchGetDatasourceList } from '@/service/api/metadata';
import {
  fetchDeleteIntJob,
  fetchIntJobPage,
  fetchIntJobSummary,
  fetchOfflineIntJob,
  fetchPublishIntJob,
  fetchRunIntJob
} from '@/service/api/integration';
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import IntCreateSceneModal, { type CreateScenePayload } from '../components/int-create-scene-modal.vue';
import IntPipelineBadge from '../components/int-pipeline-badge.vue';
import IntTermHelp from '../components/int-term-help.vue';
import { PIPELINE_STAGE_OPTIONS, RUN_STATUS_TAG, SCHEDULE_STATUS_LABEL } from '../components/int-constants';
import IntVirtualTableDrawer from '../components/virtual-table-drawer.vue';

defineOptions({ name: 'IntegrationJobs' });

const route = useRoute();
const router = useRouter();
const themeStore = useThemeStore();

const loading = ref(false);
const initialized = ref(false);
const fetchError = ref('');
const runningJobId = ref<CommonType.IdType | null>(null);
const rows = ref<Api.Integration.JobDefinition[]>([]);
const total = ref(0);
const datasources = ref<Api.Metadata.Datasource[]>([]);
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
  keyword: '',
  jobMode: null as string | null,
  pipelineStage: null as string | null,
  publishStatus: null as string | null,
  submitChannel: null as string | null,
  lastRunStatus: null as string | null,
  mineOnly: false,
  pageNum: 1,
  pageSize: 20
});

const createSceneShow = ref(false);
const vtableDrawerShow = ref(false);
const filterPopoverShow = ref(false);
const inspectDrawerShow = ref(false);
const inspectedJob = ref<Api.Integration.JobDefinition | null>(null);

const publishModalShow = ref(false);
const publishTarget = ref<Api.Integration.JobDefinition | null>(null);
const publishOpts = reactive({
  syncToDolphin: true,
  onlineSchedule: false
});
const publishing = ref(false);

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

const dsTypeMap = computed<Record<string, string>>(() => {
  const m: Record<string, string> = {};
  datasources.value.forEach(d => {
    m[String(d.dsId)] = (d.dsType || 'postgresql').toLowerCase();
  });
  return m;
});

const dsNameMap = computed<Record<string, string>>(() => {
  const m: Record<string, string> = {};
  datasources.value.forEach(d => {
    if (d.dsName) {
      m[String(d.dsId)] = d.dsName;
    }
  });
  return m;
});

function inferSourceDsName(job: Api.Integration.JobDefinition): string {
  if (job.sourceDsId && dsNameMap.value[String(job.sourceDsId)]) {
    return dsNameMap.value[String(job.sourceDsId)];
  }
  return '';
}

function inferTargetDsName(job: Api.Integration.JobDefinition): string {
  if (job.targetDsId && dsNameMap.value[String(job.targetDsId)]) {
    return dsNameMap.value[String(job.targetDsId)];
  }
  return '';
}

function inferSourceType(job: Api.Integration.JobDefinition): string {
  if (job.sourceDsId && dsTypeMap.value[String(job.sourceDsId)]) {
    return dsTypeMap.value[String(job.sourceDsId)];
  }
  const s = (job.sourceTableName || '').toLowerCase();
  if (s.includes('kafka')) return 'kafka';
  if (s.includes('s3') || s.includes('minio')) return 's3';
  if (job.sourceVtableId) return 'generic';
  return 'postgresql';
}

function inferTargetType(job: Api.Integration.JobDefinition): string {
  if (job.targetDsId && dsTypeMap.value[String(job.targetDsId)]) {
    return dsTypeMap.value[String(job.targetDsId)];
  }
  const t = (job.targetTableName || '').toLowerCase();
  if (t.includes('doris') || t.includes('ods_') || t.includes('dwd_')) return 'doris';
  return 'postgresql';
}

function syncModeShort(job: Api.Integration.JobDefinition): string {
  if (job.jobMode === 'MULTI_TABLE') return '整库多表';
  if (job.jobMode === 'STREAMING' || job.syncType === 'CDC') return '实时流（CDC）';
  if (job.syncType === 'FULL') return '全量同步';
  return '增量水位';
}

const totalFailedJobs = computed(() => {
  if (summary.value.failedJobs !== undefined) return Number(summary.value.failedJobs);
  return rows.value.filter(r => r.lastRunStatus === 'FAILED').length;
});

const activePrimaryTab = computed<'ALL' | 'MINE' | 'FAILED'>(() => {
  if (query.lastRunStatus === 'FAILED') return 'FAILED';
  if (query.mineOnly) return 'MINE';
  return 'ALL';
});

const activeTelemetrySlot = computed<'PUBLISHED' | 'FAILED' | null>(() => {
  if (query.lastRunStatus === 'FAILED') return 'FAILED';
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
    query.mineOnly ||
    Boolean(query.lastRunStatus) ||
    Boolean(query.keyword.trim()) ||
    advancedFilterChips.value.length > 0
);

const isStale = computed(() => initialized.value && loading.value);

const tableThemeOverrides = computed<DataTableProps['themeOverrides']>(() =>
  themeStore.darkMode
    ? {
        thColor: '#232327',
        thTextColor: '#98a2b3',
        thFontWeight: '500',
        tdColor: '#1c1c1e',
        tdColorHover: '#24252a',
        borderColor: 'rgba(255, 255, 255, 0.08)'
      }
    : {
        thColor: '#f8fafc',
        thTextColor: '#526074',
        thFontWeight: '500',
        tdColor: '#ffffff',
        tdColorHover: '#f8fafc',
        borderColor: 'rgba(15, 23, 42, 0.07)'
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

function resolveCreatorName(row: Api.Integration.JobDefinition): string {
  if (row.createByName && row.createByName.trim()) return row.createByName.trim();
  if (row.ownerName && row.ownerName.trim() && row.ownerName !== 'system') return row.ownerName.trim();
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

async function loadData() {
  const seq = ++requestSeq;
  loading.value = true;
  fetchError.value = '';
  try {
    const [pageRes, sumRes] = await Promise.all([
      fetchIntJobPage({
        keyword: query.keyword.trim() || undefined,
        jobMode: query.jobMode || undefined,
        pipelineStage: query.pipelineStage || undefined,
        publishStatus: query.publishStatus || undefined,
        submitChannel: query.submitChannel || undefined,
        lastRunStatus: query.lastRunStatus || undefined,
        mineOnly: query.mineOnly || undefined,
        pageNum: query.pageNum,
        pageSize: query.pageSize
      }),
      fetchIntJobSummary()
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

async function loadDatasources() {
  const { data, error } = await fetchGetDatasourceList({ pageNum: 1, pageSize: 200 });
  if (!error && data) {
    datasources.value = data.rows || [];
  }
}

function handleSearch() {
  query.pageNum = 1;
  loadData();
}

function handleKeywordInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    handleSearch();
  }, 280);
}

function handlePrimaryTab(tab: 'ALL' | 'MINE' | 'FAILED') {
  if (tab === 'ALL') {
    query.mineOnly = false;
    query.lastRunStatus = null;
  } else if (tab === 'MINE') {
    query.mineOnly = true;
    query.lastRunStatus = null;
  } else {
    query.mineOnly = false;
    query.lastRunStatus = 'FAILED';
  }
  handleSearch();
}

function handleSummaryShortcut(kind: 'ALL' | 'PUBLISHED' | 'FAILED' | 'STREAM') {
  if (kind === 'ALL') {
    handleReset();
    return;
  }
  if (kind === 'PUBLISHED') {
    query.lastRunStatus = null;
    query.publishStatus = query.publishStatus === 'PUBLISHED' ? null : 'PUBLISHED';
  } else if (kind === 'FAILED') {
    query.mineOnly = false;
    query.lastRunStatus = query.lastRunStatus === 'FAILED' ? null : 'FAILED';
  } else if (kind === 'STREAM') {
    query.jobMode = query.jobMode === 'STREAMING' ? null : 'STREAMING';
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
  query.keyword = '';
  query.jobMode = null;
  query.pipelineStage = null;
  query.publishStatus = null;
  query.submitChannel = null;
  query.lastRunStatus = null;
  query.mineOnly = false;
  query.pageNum = 1;
  loadData();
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

async function handleRunNow(job: Api.Integration.JobDefinition) {
  if (runningJobId.value !== null) return;
  runningJobId.value = job.jobId;
  try {
    const { data, error } = await fetchRunIntJob(job.jobId);
    if (!error && data) {
      window.$message?.success(`已触发执行「${job.jobName}」，批次号：${data.batchNo}`);
      await loadData();
    }
  } finally {
    runningJobId.value = null;
  }
}

function openPublishModal(job: Api.Integration.JobDefinition) {
  publishTarget.value = job;
  publishOpts.syncToDolphin = job.submitChannel.startsWith('DOLPHIN');
  publishOpts.onlineSchedule = Boolean(job.cronExpr && job.submitChannel.startsWith('DOLPHIN'));
  publishModalShow.value = true;
}

async function confirmPublish() {
  if (!publishTarget.value) return;
  publishing.value = true;
  try {
    const { data, error } = await fetchPublishIntJob(
      publishTarget.value.jobId,
      publishOpts.syncToDolphin,
      publishOpts.onlineSchedule
    );
    if (!error && data) {
      window.$message?.success(data.publishMessage || '同步任务已发布上线');
      publishModalShow.value = false;
      loadData();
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
        loadData();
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
        loadData();
      }
    }
  });
}

function getMoreOptions(job: Api.Integration.JobDefinition): DropdownOption[] {
  const opts: DropdownOption[] = [
    { label: '进入工作台', key: 'studio' },
    { label: '数据对账', key: 'reconcile' },
    { label: '运行实例与日志', key: 'runs' },
    { label: '增量水位与版本', key: 'versions' },
    { type: 'divider', key: 'd1' },
    job.publishStatus === 'PUBLISHED' ? { label: '下线任务', key: 'offline' } : { label: '发布上线', key: 'publish' }
  ];
  if (job.publishStatus !== 'PUBLISHED') {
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

/** 宽屏均衡 7 列布局：消除宽列空白荒漠，管道紧凑相连、指标与状态各司其职 */
const tableColumns: DataTableColumns<Api.Integration.JobDefinition> = [
  {
    title: '任务名称',
    key: 'jobName',
    minWidth: 205,
    sorter: (a, b) => a.jobName.localeCompare(b.jobName, 'zh-CN'),
    render: row => {
      const stageLabel = STAGE_SHORT[row.pipelineStage] || row.pipelineStage;
      return h('div', { class: 'flex min-w-0 flex-col gap-4px py-3px' }, [
        h(
          'button',
          {
            type: 'button',
            title: row.jobName,
            class:
              'min-w-0 w-fit max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-13.5px font-600 text-[#0F172A] transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary dark:text-slate-100',
            onClick: () => openStudio(row.jobId)
          },
          row.jobName
        ),
        h('div', { class: 'flex min-w-0 items-center gap-6px text-11.5px text-[#526074] dark:text-[#98A2B3]' }, [
          h('span', { class: 'truncate font-mono tabular-nums' }, row.jobCode),
          stageLabel
            ? h(
                'span',
                {
                  class:
                    'shrink-0 rd-4px bg-[#F1F5F9] px-5px py-0.5px text-11px text-[#475569] font-500 dark:bg-white/[0.08] dark:text-slate-300'
                },
                stageLabel
              )
            : null
        ])
      ]);
    }
  },
  {
    title: '数据链路（源端 → 目标端）',
    key: 'pipeline',
    minWidth: 380,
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
    title: '调度与通道',
    key: 'scheduleChannel',
    width: 152,
    render: row => {
      const channelLabel = CHANNEL_SHORT[row.submitChannel] || row.submitChannel;
      const scheduleText = row.cronExpr
        ? `${row.cronExpr} · ${SCHEDULE_STATUS_LABEL[row.scheduleStatus] || row.scheduleStatus}`
        : row.jobMode === 'STREAMING'
          ? '实时常驻'
          : '手动触发';
      return h('div', { class: 'flex min-w-0 flex-col gap-4px py-2px' }, [
        h('span', { class: 'truncate text-12.5px text-[#0F172A] font-500 dark:text-slate-100' }, channelLabel),
        h(
          'span',
          {
            class: 'truncate font-mono text-11.5px text-[#526074] tabular-nums dark:text-[#98A2B3]',
            title: scheduleText
          },
          scheduleText
        )
      ]);
    }
  },
  {
    title: '最近运行',
    key: 'status',
    width: 148,
    sorter: (a, b) => runStatusRank(a.lastRunStatus) - runStatusRank(b.lastRunStatus),
    render: row => {
      const runTime = formatShortRunTime(row.lastRunTime);
      return h('div', { class: 'flex flex-col gap-4px py-2px' }, [
        renderRunLine(row),
        h(
          'span',
          {
            class: 'whitespace-nowrap font-mono text-11.5px text-[#526074] tabular-nums dark:text-[#98A2B3]',
            title: row.lastRunTime ? `最近运行：${formatFullTime(row.lastRunTime)}` : '尚未执行'
          },
          runTime || '—'
        )
      ]);
    }
  },
  {
    title: '今日入库',
    key: 'todayRows',
    width: 112,
    align: 'right',
    sorter: (a, b) => Number(a.todayRows || 0) - Number(b.todayRows || 0),
    render: row => {
      const rowsVal = Number(row.todayRows || 0);
      const dirtyVal = Number(row.todayDirtyRows || 0);
      const ranToday = isTodayTime(row.lastRunTime) || rowsVal > 0 || dirtyVal > 0;
      const idleTip = row.lastRunTime
        ? `今日暂无运行记录，最近运行于 ${formatFullTime(row.lastRunTime)}`
        : '尚未执行过同步';
      if (!ranToday) {
        return h('div', { class: 'flex flex-col items-end gap-3px py-2px tabular-nums', title: idleTip }, [
          h('span', { class: 'font-mono text-12.5px text-[#94A3B8] dark:text-slate-500' }, '—'),
          h('span', { class: 'text-11px text-[#64748B] dark:text-[#98A2B3]' }, '今日未运行')
        ]);
      }
      return h('div', { class: 'flex flex-col items-end gap-3px py-2px tabular-nums' }, [
        h(
          'span',
          {
            class:
              rowsVal > 0
                ? 'font-mono text-13px font-600 text-[#0F172A] dark:text-slate-100'
                : 'font-mono text-12.5px text-[#64748B] dark:text-[#98A2B3]'
          },
          `${rowsVal.toLocaleString('zh-CN')} 行`
        ),
        dirtyVal > 0
          ? h(
              'span',
              {
                class:
                  'rd-4px bg-[#B45309]/10 px-5px py-0.5px text-11px font-500 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300'
              },
              `脏 ${formatCompactRows(dirtyVal)}`
            )
          : h(
              'span',
              { class: 'text-11px text-[#526074] dark:text-[#98A2B3]' },
              row.reconcileEnabled === '1' ? '自动对账' : '无异常'
            )
      ]);
    }
  },
  {
    title: '发布 / 责任人',
    key: 'createTime',
    width: 138,
    sorter: (a, b) => String(a.createTime || '').localeCompare(String(b.createTime || '')),
    render: row => {
      const creator = resolveCreatorName(row);
      const updater = row.updateByName || creator;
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
            h('div', { class: 'flex flex-col gap-4px whitespace-nowrap py-2px' }, [
              h(
                'span',
                { class: `w-fit rd-5px px-6px py-1px text-11.5px font-500 ${pubBadgeCls}` },
                publishText(row.publishStatus)
              ),
              h('span', { class: 'truncate text-11.5px text-[#526074] tabular-nums dark:text-[#98A2B3]' }, [
                creator,
                row.createTime ? ` · ${formatDateMinute(row.createTime).slice(0, 5)}` : ''
              ])
            ]),
          default: () =>
            h('div', { class: 'text-12px leading-relaxed tabular-nums' }, [
              h('div', {}, `创建人：${creator}${row.createDeptName ? ` · ${row.createDeptName}` : ''}`),
              h('div', {}, `创建时间：${formatFullTime(row.createTime)}`),
              h('div', {}, `最近更新：${updater} · ${formatFullTime(row.updateTime)}`)
            ])
        }
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 146,
    align: 'right',
    render: row =>
      h('div', { class: 'inline-flex items-center justify-end gap-2px whitespace-nowrap' }, [
        h(
          NButton,
          {
            size: 'small',
            quaternary: true,
            type: 'primary',
            loading: String(runningJobId.value) === String(row.jobId),
            onClick: () => handleRunNow(row)
          },
          () => '运行'
        ),
        h(
          NButton,
          {
            size: 'small',
            quaternary: true,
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
                  size: 'small',
                  quaternary: true,
                  class: '!w-28px !px-0',
                  'aria-label': `更多操作：${row.jobName}`
                },
                () => renderMoreDotsSvg()
              )
          }
        )
      ])
  }
];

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

onMounted(async () => {
  if (checkCrossModuleRedirect()) return;
  await Promise.all([loadDatasources(), loadData()]);
});

onActivated(async () => {
  if (checkCrossModuleRedirect()) return;
  await loadData();
});

onBeforeUnmount(() => {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
});
</script>

<template>
  <div class="int-jobs-page min-h-full w-full flex flex-col gap-12px">
    <!-- 1. 顶部一体化全景壳体：命令顶栏 + 4 列紧凑发丝线态势带 -->
    <section class="int-shell shrink-0 overflow-hidden">
      <header
        class="flex flex-wrap items-center justify-between gap-12px border-b border-[#0F172A]/[0.07] px-18px py-12px dark:border-white/8"
      >
        <div class="flex flex-wrap items-center gap-10px">
          <h1 class="m-0 text-16px text-[#0F172A] font-600 leading-22px tracking-[-0.01em] dark:text-slate-100">
            同步任务
          </h1>
          <span class="int-count-pill tabular-nums">共 {{ summary.totalJobs }} 条</span>
          <button
            v-if="summary.zetaStreamJobs > 0"
            type="button"
            class="int-stream-pill tabular-nums focus-visible:outline-2 focus-visible:outline-primary"
            :class="{ 'is-active': query.jobMode === 'STREAMING' }"
            @click="handleSummaryShortcut('STREAM')"
          >
            <span class="int-live-dot h-6px w-6px rd-full bg-[#0F8A43] dark:bg-emerald-400" aria-hidden="true" />
            <span>实时流 {{ summary.zetaStreamJobs }}</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <NButton size="small" secondary @click="vtableDrawerShow = true">
                <template #icon>
                  <icon-carbon-grid />
                </template>
                虚拟表管理
              </NButton>
            </template>
            登记 Kafka、SFTP/FTP、HTTP 等非关系源字段结构，使其可像常规库表一样配置同步
          </NTooltip>

          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="int-icon-btn focus-visible:outline-2 focus-visible:outline-primary"
                aria-label="刷新同步任务列表"
                :disabled="loading"
                @click="loadData"
              >
                <icon-carbon-renew class="text-15px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新任务列表与统计
          </NTooltip>

          <NButton size="small" type="primary" @click="createSceneShow = true">
            <template #icon>
              <icon-carbon-add />
            </template>
            新建同步任务
          </NButton>
        </div>
      </header>

      <!-- 4 格发丝线可穿透态势带（视觉重心统一靠左紧聚，告别右侧漂浮空图标与默认长蓝线） -->
      <div
        class="grid grid-cols-2 divide-y divide-[#0F172A]/[0.07] lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-white/8"
      >
        <!-- 格 1：全部任务 -->
        <button
          type="button"
          class="int-kpi-cell focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          @click="handleSummaryShortcut('ALL')"
        >
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-flow-data class="text-13px opacity-75" />
            <span>全部同步任务</span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span class="text-22px text-[#0F172A] font-600 leading-none tracking-[-0.02em] dark:text-slate-100">
              {{ summary.totalJobs }}
            </span>
            <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
              草稿 {{ summary.draftJobs }} · 下线 {{ summary.offlineJobs }}
            </span>
          </div>
        </button>

        <!-- 格 2：已发布上线 -->
        <button
          type="button"
          class="int-kpi-cell focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          :class="{ 'is-active': activeTelemetrySlot === 'PUBLISHED' }"
          @click="handleSummaryShortcut('PUBLISHED')"
        >
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-checkmark-filled class="text-13px text-[#0F8A43] dark:text-emerald-400" />
            <span>已发布上线</span>
            <span
              v-if="activeTelemetrySlot === 'PUBLISHED'"
              class="rd-full bg-primary/12 px-6px py-0.5px text-10.5px text-primary font-600"
            >
              筛选中
            </span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span class="text-22px text-[#0F172A] font-600 leading-none tracking-[-0.02em] dark:text-slate-100">
              {{ summary.publishedJobs }}
            </span>
            <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
              调度托管 {{ summary.dsManagedJobs }} · 实时流 {{ summary.zetaStreamJobs }}
            </span>
          </div>
        </button>

        <!-- 格 3：执行异常 -->
        <button
          type="button"
          class="int-kpi-cell focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          :class="{
            'is-active': activeTelemetrySlot === 'FAILED',
            'is-danger': totalFailedJobs > 0
          }"
          @click="handleSummaryShortcut('FAILED')"
        >
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-warning-alt
              class="text-13px"
              :class="totalFailedJobs > 0 ? 'text-[#C81E2B] dark:text-rose-400' : 'opacity-70'"
            />
            <span>最近执行失败</span>
            <span
              v-if="activeTelemetrySlot === 'FAILED'"
              class="rd-full bg-[#C81E2B]/12 px-6px py-0.5px text-10.5px text-[#C81E2B] font-600 dark:bg-rose-500/20 dark:text-rose-300"
            >
              筛选中
            </span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span
              class="text-22px font-600 leading-none tracking-[-0.02em]"
              :class="totalFailedJobs > 0 ? 'text-[#C81E2B] dark:text-rose-400' : 'text-[#0F172A] dark:text-slate-100'"
            >
              {{ totalFailedJobs }}
            </span>
            <span
              class="text-12px"
              :class="
                totalFailedJobs > 0
                  ? 'text-[#C81E2B] font-500 dark:text-rose-300'
                  : 'text-[#0F8A43] dark:text-emerald-400'
              "
            >
              {{ totalFailedJobs > 0 ? '点击直筛排障' : '全部平稳运行' }}
            </span>
          </div>
        </button>

        <!-- 格 4：今日入库量（紧聚排布 + 紧凑外链） -->
        <button
          type="button"
          class="int-kpi-cell group focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
          @click="router.push({ path: '/governance/reconcile', query: { domain: 'INTEGRATION' } })"
        >
          <div class="flex items-center gap-6px text-12px text-[#526074] dark:text-[#98A2B3]">
            <icon-carbon-chart-line class="text-13px opacity-75" />
            <span>今日入库行数</span>
          </div>
          <div class="mt-6px flex flex-wrap items-baseline gap-x-8px gap-y-2px tabular-nums">
            <span class="text-22px text-[#0F172A] font-600 leading-none tracking-[-0.02em] dark:text-slate-100">
              {{ formatCompactRows(summary.todayRows) }}
            </span>
            <span
              v-if="summary.todayDirtyRows > 0"
              class="rd-full bg-[#B45309]/10 px-7px py-1px text-11px text-[#B45309] font-600 dark:bg-amber-500/20 dark:text-amber-300"
            >
              脏数据 {{ formatCompactRows(summary.todayDirtyRows) }}
            </span>
            <span
              v-else
              class="inline-flex items-center gap-2px text-12px text-[#526074] transition-colors group-hover:text-primary dark:text-[#98A2B3]"
            >
              查看对账
              <icon-carbon-arrow-up-right class="text-12px" />
            </span>
          </div>
        </button>
      </div>
    </section>

    <!-- 页级错误提示 -->
    <div
      v-if="fetchError"
      role="alert"
      class="flex shrink-0 items-center justify-between gap-10px rd-10px border border-[#C81E2B]/28 bg-[#C81E2B]/[0.06] px-14px py-9px text-12.5px text-[#C81E2B] dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
    >
      <span class="inline-flex items-center gap-6px">
        <icon-carbon-warning-alt class="text-15px shrink-0" />
        {{ fetchError }}
      </span>
      <NButton size="tiny" type="error" secondary @click="loadData">重试</NButton>
    </div>

    <!-- 2. 主任务清单工作区（flex-1 撑满剩余视口，分页条稳稳贴底） -->
    <section class="int-panel min-h-0 flex flex-1 flex-col overflow-hidden">
      <!-- 清爽工具栏：左 macOS 风格三段视图切换 · 右搜索框 + 收纳筛选 -->
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-10px border-b border-[#0F172A]/[0.07] px-16px py-11px dark:border-white/8"
      >
        <div class="int-segmented" role="tablist" aria-label="任务视图切换">
          <button
            type="button"
            role="tab"
            :aria-selected="activePrimaryTab === 'ALL'"
            class="int-seg-btn focus-visible:outline-2 focus-visible:outline-primary"
            :class="{ 'is-selected': activePrimaryTab === 'ALL' }"
            @click="handlePrimaryTab('ALL')"
          >
            全部
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activePrimaryTab === 'MINE'"
            class="int-seg-btn focus-visible:outline-2 focus-visible:outline-primary"
            :class="{ 'is-selected': activePrimaryTab === 'MINE' }"
            @click="handlePrimaryTab('MINE')"
          >
            我创建的
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activePrimaryTab === 'FAILED'"
            class="int-seg-btn focus-visible:outline-2 focus-visible:outline-primary"
            :class="{
              'is-selected': activePrimaryTab === 'FAILED',
              'is-danger': activePrimaryTab === 'FAILED'
            }"
            @click="handlePrimaryTab('FAILED')"
          >
            <span>执行失败</span>
            <span
              v-if="totalFailedJobs > 0"
              class="ml-4px rd-full bg-[#C81E2B]/12 px-5px py-1px text-10.5px text-[#C81E2B] font-600 leading-none tabular-nums dark:bg-rose-500/24 dark:text-rose-300"
            >
              {{ totalFailedJobs }}
            </span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NInput
            v-model:value="query.keyword"
            size="small"
            clearable
            placeholder="搜索任务名、编码、表名或责任人"
            class="!w-240px sm:!w-290px"
            @input="handleKeywordInput"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-[#526074] dark:text-[#98A2B3]" />
            </template>
          </NInput>

          <!-- 收纳式高级筛选弹出层 -->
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
        </div>
      </div>

      <!-- 活跃高级筛选芯片行 -->
      <div
        v-if="advancedFilterChips.length"
        class="flex shrink-0 flex-wrap items-center gap-6px border-b border-[#0F172A]/[0.07] bg-[#FAFBFD] px-16px py-8px dark:border-white/8 dark:bg-white/[0.02]"
      >
        <button
          v-for="chip in advancedFilterChips"
          :key="chip.key"
          type="button"
          class="inline-flex h-24px cursor-pointer items-center gap-5px border border-primary/28 rd-full bg-primary/[0.07] px-9px text-12px text-primary font-500 transition-colors hover:bg-primary/14 focus-visible:outline-2 focus-visible:outline-primary"
          @click="clearAdvancedChip(chip.key)"
        >
          <span>{{ chip.label }}</span>
          <icon-carbon-close class="text-12px" aria-hidden="true" />
        </button>
        <NButton size="tiny" text type="primary" @click="clearAdvancedFilters">清空条件</NButton>
      </div>

      <!-- 表格主体（撑满卡片剩余高度，横向宽表优雅滚动） -->
      <div class="min-h-0 flex flex-1 flex-col">
        <div v-if="!initialized && loading" class="flex flex-col gap-10px p-16px">
          <NSkeleton v-for="n in 7" :key="n" height="54px" :sharp="false" />
        </div>

        <div
          v-else-if="!rows.length"
          class="flex flex-1 flex-col items-center justify-center gap-10px px-16px py-64px text-center"
        >
          <span
            class="inline-flex h-44px w-44px items-center justify-center rd-12px bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.06] dark:text-[#98A2B3]"
          >
            <icon-carbon-flow-data class="text-22px" />
          </span>
          <template v-if="hasActiveFilters">
            <div class="text-14px text-[#0F172A] font-600 dark:text-slate-100">没有匹配的同步任务</div>
            <div class="text-12.5px text-[#526074] dark:text-[#98A2B3]">尝试放宽搜索关键词或清除当前筛选条件</div>
            <NButton size="small" secondary class="mt-2px" @click="handleReset">清空筛选</NButton>
          </template>
          <template v-else>
            <div class="text-14px text-[#0F172A] font-600 dark:text-slate-100">尚未创建同步任务</div>
            <div class="text-12.5px text-[#526074] dark:text-[#98A2B3]">
              创建首条接入链路以配置源表抽取、数据落标与自动对账
            </div>
            <NButton size="small" type="primary" class="mt-2px" @click="createSceneShow = true">
              <template #icon>
                <icon-carbon-add />
              </template>
              新建同步任务
            </NButton>
          </template>
        </div>

        <div v-else class="transition-opacity duration-160" :class="{ 'pointer-events-none opacity-45': isStale }">
          <NDataTable
            size="medium"
            :bordered="false"
            :single-line="true"
            :theme-overrides="tableThemeOverrides"
            :columns="tableColumns"
            :data="rows"
            :row-key="r => r.jobId"
            :row-class-name="rowClassName"
            :scroll-x="1265"
          />
        </div>
      </div>

      <!-- 贴底分页栏 -->
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-[#0F172A]/[0.07] bg-[#FAFBFD] px-16px py-10px dark:border-white/8 dark:bg-white/[0.02]"
      >
        <span class="text-12px text-[#526074] tabular-nums dark:text-[#98A2B3]">共 {{ total }} 条同步任务</span>
        <NPagination
          size="small"
          :page="query.pageNum"
          :page-size="query.pageSize"
          :item-count="total"
          show-size-picker
          :page-sizes="[12, 20, 50]"
          @update:page="
            p => {
              query.pageNum = p;
              loadData();
            }
          "
          @update:page-size="
            ps => {
              query.pageSize = ps;
              query.pageNum = 1;
              loadData();
            }
          "
        />
      </div>
    </section>

    <!-- 3. Apple Inspector 风格侧滑「任务速览」抽屉 -->
    <NDrawer v-model:show="inspectDrawerShow" width="min(460px, 92vw)">
      <NDrawerContent v-if="inspectedJob" :title="inspectedJob.jobName" closable :native-scrollbar="false">
        <div class="flex flex-col gap-16px">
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

          <!-- 纵向数据链路拓扑卡 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="flex items-center justify-between text-12px">
              <span class="text-[#526074] font-600 dark:text-[#98A2B3]">数据链路拓扑</span>
              <span class="rd-full bg-primary/10 px-8px py-1px text-11px text-primary font-500">
                {{ syncModeShort(inspectedJob) }}
              </span>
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

          <!-- 治理与合规保障 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="text-12px text-[#526074] font-600 dark:text-[#98A2B3]">治理与合规保障</div>
            <div class="flex flex-wrap gap-8px">
              <span
                class="inline-flex items-center gap-4px rd-6px px-8px py-4px text-12px font-500"
                :class="
                  inspectedJob.injectGa240Cols === '1'
                    ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
                    : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.07] dark:text-[#98A2B3]'
                "
              >
                <span>标准管理公共列 {{ inspectedJob.injectGa240Cols === '1' ? '已启' : '关闭' }}</span>
                <IntTermHelp term="ga240_cols" />
              </span>
              <span
                class="inline-flex items-center gap-4px rd-6px px-8px py-4px text-12px font-500"
                :class="
                  inspectedJob.reconcileEnabled === '1'
                    ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
                    : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.07] dark:text-[#98A2B3]'
                "
              >
                <span>数据对账 {{ inspectedJob.reconcileEnabled === '1' ? '已启' : '关闭' }}</span>
                <IntTermHelp term="reconcile_213" />
              </span>
              <span
                class="inline-flex items-center rd-6px px-8px py-4px text-12px font-500"
                :class="
                  inspectedJob.lineageEnabled === '1'
                    ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
                    : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.07] dark:text-[#98A2B3]'
                "
              >
                血缘上报 {{ inspectedJob.lineageEnabled === '1' ? '已启' : '关闭' }}
              </span>
            </div>
          </div>

          <!-- 多人协作审计 -->
          <div class="int-inspector-card flex flex-col gap-10px p-14px">
            <div class="text-12px text-[#526074] font-600 dark:text-[#98A2B3]">协作审计记录</div>
            <div class="grid grid-cols-[84px_1fr] gap-y-8px text-12.5px tabular-nums">
              <span class="text-[#526074] dark:text-[#98A2B3]">创建人</span>
              <span class="text-[#0F172A] dark:text-slate-100">
                {{ resolveCreatorName(inspectedJob) }}
                <span v-if="inspectedJob.createDeptName" class="text-[#526074] dark:text-[#98A2B3]">
                  · {{ inspectedJob.createDeptName }}
                </span>
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">创建时间</span>
              <span class="font-mono text-[#0F172A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.createTime) }}
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">最近修改</span>
              <span class="text-[#0F172A] dark:text-slate-100">
                {{ inspectedJob.updateByName || resolveCreatorName(inspectedJob) }}
              </span>

              <span class="text-[#526074] dark:text-[#98A2B3]">更新时间</span>
              <span class="font-mono text-[#0F172A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.updateTime) }}
              </span>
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
                size="small"
                secondary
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

    <!-- 5 场景新建引导弹窗 -->
    <IntCreateSceneModal v-model:show="createSceneShow" @launch="handleSceneLaunch" />

    <!-- 虚拟表 Schema 注册抽屉 -->
    <IntVirtualTableDrawer v-model:show="vtableDrawerShow" />

    <!-- 发布上线确认弹窗（Apple Settings 行风格） -->
    <NModal v-model:show="publishModalShow" preset="card" title="发布同步任务" style="width: 480px; max-width: 92vw">
      <div v-if="publishTarget" class="flex flex-col gap-14px">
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
          <NButton @click="publishModalShow = false">取消</NButton>
          <NButton type="primary" :loading="publishing" @click="confirmPublish">发布上线</NButton>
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

:global(.dark) .int-shell,
:global(.dark) .int-panel {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.int-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  background-color: #f1f5f9;
  color: #526074;
  font-size: 12px;
  font-weight: 500;
}

:global(.dark) .int-count-pill {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.int-stream-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border: 1px solid rgba(15, 138, 67, 0.25);
  border-radius: 999px;
  background-color: rgba(15, 138, 67, 0.07);
  color: #0f8a43;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease;
}

.int-stream-pill:hover,
.int-stream-pill.is-active {
  background-color: rgba(15, 138, 67, 0.15);
  border-color: rgba(15, 138, 67, 0.45);
}

:global(.dark) .int-stream-pill {
  border-color: rgba(52, 211, 153, 0.3);
  background-color: rgba(16, 185, 129, 0.14);
  color: #6ee7b7;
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

:global(.dark) .int-icon-btn {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.05);
  color: #cbd5e1;
}

:global(.dark) .int-icon-btn:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.int-kpi-cell {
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

.int-kpi-cell:hover {
  background-color: #f8fafc;
}

:global(.dark) .int-kpi-cell:hover {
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

:global(.dark) .int-kpi-cell.is-active {
  background-color: rgba(var(--primary-color), 0.12);
}

.int-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 30px;
  border-radius: 8px;
  background-color: #eef2f6;
}

:global(.dark) .int-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.int-seg-btn {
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

:global(.dark) .int-seg-btn {
  color: #b0bac9;
}

.int-seg-btn:hover:not(.is-selected) {
  color: #0f172a;
}

:global(.dark) .int-seg-btn:hover:not(.is-selected) {
  color: #f8fafc;
}

.int-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.int-seg-btn.is-selected.is-danger {
  color: #c81e2b;
}

:global(.dark) .int-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

:global(.dark) .int-seg-btn.is-selected.is-danger {
  color: #fda4af;
}

.int-inspector-card {
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #f8fafc;
}

:global(.dark) .int-inspector-card {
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

:global(.dark) .int-drawer-ds-icon {
  background-color: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
}

:deep(.int-row-selected td) {
  background-color: rgba(var(--primary-color), 0.055) !important;
}

:global(.dark) :deep(.int-row-selected td) {
  background-color: rgba(var(--primary-color), 0.14) !important;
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
