<script setup lang="ts">
import { computed, h, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  type DataTableColumns,
  type DataTableProps,
  type DropdownOption,
  NAlert,
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NPagination,
  NPopover,
  NSelect,
  NSkeleton,
  NSpace,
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
  { label: '实时流同步（变更数据捕获 CDC）', value: 'STREAMING' },
  { label: '整库多表同步', value: 'MULTI_TABLE' }
];

const publishStatusOptions = [
  { label: '已发布', value: 'PUBLISHED' },
  { label: '草稿', value: 'DRAFT' },
  { label: '已下线', value: 'OFFLINE' }
];

const channelFilterOptions = [
  { label: 'DS 3.4.3 + Zeta', value: 'DOLPHIN_ZETA_REST' },
  { label: 'DS 原生插件', value: 'DOLPHIN_NATIVE_SEATUNNEL' },
  { label: 'Zeta 常驻直连', value: 'ZETA_DIRECT' },
  { label: '本地单机执行', value: 'LOCAL_FALLBACK' }
];

const STAGE_SHORT: Record<string, string> = {
  INGEST_ODS: 'ODS 贴源',
  STREAM_FUSED: '流式落标',
  STD_PROCESS: '240 标化'
};

const CHANNEL_SHORT: Record<string, string> = {
  DOLPHIN_ZETA_REST: 'DS 3.4.3',
  DOLPHIN_NATIVE_SEATUNNEL: 'DS 原生',
  ZETA_DIRECT: 'Zeta',
  LOCAL_FALLBACK: '本地'
};

const CHANNEL_FULL: Record<string, string> = {
  DOLPHIN_ZETA_REST: 'DS 3.4.3 + Zeta REST',
  DOLPHIN_NATIVE_SEATUNNEL: 'DS 3.4.3 原生 SeaTunnel 插件',
  ZETA_DIRECT: 'SeaTunnel Zeta 常驻直连',
  LOCAL_FALLBACK: '本地轻量执行器'
};

const dsTypeMap = computed<Record<string, string>>(() => {
  const m: Record<string, string> = {};
  datasources.value.forEach(d => {
    m[String(d.dsId)] = (d.dsType || 'postgresql').toLowerCase();
  });
  return m;
});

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
  if (job.jobMode === 'MULTI_TABLE') return '整库';
  if (job.jobMode === 'STREAMING' || job.syncType === 'CDC') return 'CDC';
  if (job.syncType === 'FULL') return '全量';
  return '增量';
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
        thColor: '#22252d',
        thTextColor: '#94a3b8',
        thFontWeight: '500',
        tdColor: '#1c1c1c',
        tdColorHover: '#23262f',
        borderColor: 'rgba(255, 255, 255, 0.07)'
      }
    : {
        thColor: '#f8fafc',
        thTextColor: '#64748b',
        thFontWeight: '500',
        tdColor: '#ffffff',
        tdColorHover: '#f8fafc',
        borderColor: '#f1f5f9'
      }
);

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

function formatShortRunTime(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).replace('T', ' ');
  const now = new Date();
  const todayPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (s.startsWith(todayPrefix) && s.length >= 16) {
    return s.slice(11, 16);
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
      fetchError.value = '同步任务列表加载失败，请重试';
    }
    if (!sumRes.error && sumRes.data) {
      summary.value = sumRes.data;
    }
  } catch {
    if (seq === requestSeq) {
      fetchError.value = '同步任务列表加载失败，请重试';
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
    query.publishStatus = query.publishStatus === 'PUBLISHED' ? null : 'PUBLISHED';
  } else if (kind === 'FAILED') {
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
    content: `确定下线「${job.jobName}」(${job.jobCode}) 并暂停其关联调度吗？`,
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
    content: `删除后无法恢复草稿配置，确定删除「${job.jobName}」(${job.jobCode}) 吗？`,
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
    { label: '213 数据对账', key: 'reconcile' },
    { label: '运行实例与日志', key: 'runs' },
    { label: '增量水位与版本', key: 'versions' },
    { type: 'divider', key: 'd1' },
    job.publishStatus === 'PUBLISHED' ? { label: '下线任务', key: 'offline' } : { label: '发布上线', key: 'publish' }
  ];
  if (job.publishStatus !== 'PUBLISHED') {
    opts.push({
      label: '删除任务',
      key: 'delete',
      props: { style: { color: '#CB2634' } }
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
  const rowsSuffix =
    Number(row.todayRows || 0) > 0
      ? h(
          'span',
          { class: 'ml-6px text-12px font-500 text-[#475569] tabular-nums dark:text-slate-300' },
          `${Number(row.todayRows).toLocaleString()} 行`
        )
      : null;

  if (status === 'FAILED') {
    return h('div', { class: 'flex items-center whitespace-nowrap' }, [
      h(
        'button',
        {
          type: 'button',
          title: '点击查看失败运行日志',
          class:
            'inline-flex cursor-pointer items-center gap-4px border-0 rd-4px bg-[#CB2634]/10 px-6px py-1px text-12px font-600 text-[#CB2634] transition-colors hover:bg-[#CB2634]/18 dark:bg-rose-500/20 dark:text-rose-300',
          onClick: () => openStudio(row.jobId, 'runs')
        },
        '▲ 执行失败'
      ),
      rowsSuffix
    ]);
  }
  if (status === 'SUCCESS') {
    return h('div', { class: 'flex items-center whitespace-nowrap' }, [
      h('span', { class: 'text-12.5px font-500 text-[#009A29] dark:text-emerald-400' }, '✓ 成功'),
      rowsSuffix
    ]);
  }
  if (status === 'RUNNING') {
    return h('div', { class: 'flex items-center whitespace-nowrap' }, [
      h('span', { class: 'text-12.5px font-500 text-[#0E42D2] dark:text-blue-300' }, '● 运行中'),
      rowsSuffix
    ]);
  }
  return h('span', { class: 'whitespace-nowrap text-12.5px text-[#64748B] dark:text-slate-400' }, '未运行');
}

/** 黄金 5 列布局（总最小宽 966px：1280px~1920px 桌面零滚动、零折行、零遮挡） */
const tableColumns: DataTableColumns<Api.Integration.JobDefinition> = [
  {
    title: '任务',
    key: 'jobName',
    minWidth: 230,
    sorter: (a, b) => a.jobName.localeCompare(b.jobName, 'zh-CN'),
    render: row =>
      h('div', { class: 'flex min-w-0 flex-col gap-3px py-2px' }, [
        h(
          'button',
          {
            type: 'button',
            title: row.jobName,
            class:
              'w-fit max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-13.5px font-600 text-[#17171A] transition-colors hover:text-[#0E42D2] dark:text-slate-100 dark:hover:text-blue-300',
            onClick: () => openStudio(row.jobId)
          },
          row.jobName
        ),
        h(
          'div',
          { class: 'truncate font-mono text-12px text-[#64748B] tabular-nums dark:text-slate-400' },
          `${row.jobCode} · ${syncModeShort(row)} · ${CHANNEL_SHORT[row.submitChannel] || row.submitChannel}`
        )
      ])
  },
  {
    title: '数据链路',
    key: 'pipeline',
    minWidth: 300,
    render: row =>
      h(IntPipelineBadge, {
        sourceType: inferSourceType(row),
        sourceName: row.sourceTableName,
        targetType: inferTargetType(row),
        targetName: row.targetTableName,
        syncType: row.syncType,
        jobMode: row.jobMode
      })
  },
  {
    title: '状态',
    key: 'status',
    width: 158,
    sorter: (a, b) => runStatusRank(a.lastRunStatus) - runStatusRank(b.lastRunStatus),
    render: row => {
      const pubColor =
        row.publishStatus === 'PUBLISHED'
          ? 'text-[#009A29] dark:text-emerald-400'
          : row.publishStatus === 'OFFLINE'
            ? 'text-[#D25F00] dark:text-amber-300'
            : 'text-[#64748B] dark:text-slate-400';
      const runTime = formatShortRunTime(row.lastRunTime);
      return h('div', { class: 'flex flex-col gap-3px' }, [
        renderRunLine(row),
        h('div', { class: 'flex items-center gap-5px whitespace-nowrap text-12px tabular-nums' }, [
          h('span', { class: pubColor }, publishText(row.publishStatus)),
          runTime ? h('span', { class: 'text-[#94A3B8]' }, '·') : null,
          runTime
            ? h(
                'span',
                { class: 'text-[#64748B] dark:text-slate-400', title: `最近运行：${formatFullTime(row.lastRunTime)}` },
                runTime
              )
            : null
        ])
      ]);
    }
  },
  {
    title: '创建',
    key: 'createTime',
    width: 132,
    sorter: (a, b) => String(a.createTime || '').localeCompare(String(b.createTime || '')),
    render: row => {
      const creator = resolveCreatorName(row);
      const updater = row.updateByName || creator;
      return h(
        NTooltip,
        { placement: 'top', delay: 160 },
        {
          trigger: () =>
            h('div', { class: 'flex flex-col gap-3px whitespace-nowrap' }, [
              h('span', { class: 'truncate text-13px font-500 text-[#17171A] dark:text-slate-100' }, creator),
              h(
                'span',
                { class: 'font-mono text-12px text-[#64748B] tabular-nums dark:text-slate-400' },
                formatDateMinute(row.createTime)
              )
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
              h(NButton, { size: 'small', quaternary: true, 'aria-label': `更多操作：${row.jobName}` }, () => '⋯')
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
  <div class="h-full w-full flex flex-col gap-10px overflow-hidden p-12px">
    <!-- 1. 40px 轻盈状态汇总条 + 顶栏主操作（无重卡片、无 4 色进度条） -->
    <header class="flex shrink-0 flex-wrap items-center justify-between gap-10px px-2px">
      <div class="flex flex-wrap items-center gap-14px text-13px tabular-nums">
        <button
          type="button"
          class="inline-flex cursor-pointer items-baseline gap-5px border-0 bg-transparent p-0 text-left transition-colors hover:text-[#0E42D2]"
          @click="handleSummaryShortcut('ALL')"
        >
          <span class="text-[#64748B] dark:text-slate-400">全部</span>
          <span class="text-15px text-[#17171A] font-600 dark:text-slate-100">{{ summary.totalJobs }}</span>
        </button>

        <span class="h-12px w-1px bg-[#E2E8F0] dark:bg-white/12" aria-hidden="true" />

        <button
          type="button"
          class="inline-flex cursor-pointer items-baseline gap-5px border-0 bg-transparent p-0 text-left transition-colors hover:text-[#0E42D2]"
          @click="handleSummaryShortcut('PUBLISHED')"
        >
          <span class="text-[#64748B] dark:text-slate-400">已发布</span>
          <span class="text-14px text-[#17171A] font-600 dark:text-slate-100">{{ summary.publishedJobs }}</span>
        </button>

        <span class="h-12px w-1px bg-[#E2E8F0] dark:bg-white/12" aria-hidden="true" />

        <button
          type="button"
          class="inline-flex cursor-pointer items-baseline gap-5px border-0 bg-transparent p-0 text-left transition-opacity hover:opacity-80"
          @click="handleSummaryShortcut('FAILED')"
        >
          <span
            class="font-500"
            :class="totalFailedJobs > 0 ? 'text-[#CB2634] dark:text-rose-400' : 'text-[#64748B] dark:text-slate-400'"
          >
            {{ totalFailedJobs > 0 ? '▲ 失败' : '失败' }}
          </span>
          <span
            class="text-14px font-600"
            :class="totalFailedJobs > 0 ? 'text-[#CB2634] dark:text-rose-400' : 'text-[#17171A] dark:text-slate-100'"
          >
            {{ totalFailedJobs }}
          </span>
        </button>

        <span class="h-12px w-1px bg-[#E2E8F0] dark:bg-white/12" aria-hidden="true" />

        <button
          type="button"
          class="inline-flex cursor-pointer items-baseline gap-5px border-0 bg-transparent p-0 text-left transition-colors hover:text-[#0E42D2]"
          @click="handleSummaryShortcut('STREAM')"
        >
          <span class="text-[#64748B] dark:text-slate-400">实时流</span>
          <span class="text-14px text-[#17171A] font-600 dark:text-slate-100">{{ summary.zetaStreamJobs }}</span>
        </button>

        <span class="hidden h-12px w-1px bg-[#E2E8F0] sm:inline-block dark:bg-white/12" aria-hidden="true" />

        <button
          type="button"
          class="hidden cursor-pointer items-baseline gap-5px border-0 bg-transparent p-0 text-left transition-colors sm:inline-flex hover:text-[#0E42D2]"
          @click="router.push('/integration/reconcile')"
        >
          <span class="text-[#64748B] dark:text-slate-400">今日入库</span>
          <span class="text-14px text-[#17171A] font-600 dark:text-slate-100">
            {{ Number(summary.todayRows || 0).toLocaleString() }} 行
          </span>
          <span v-if="summary.todayDirtyRows > 0" class="text-12px text-[#D25F00] font-600 dark:text-amber-300">
            ▲ 脏 {{ summary.todayDirtyRows }}
          </span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <span class="inline-flex items-center gap-4px">
          <NButton size="small" secondary @click="vtableDrawerShow = true">虚拟表</NButton>
          <IntTermHelp term="virtual_table" />
        </span>
        <NButton size="small" secondary :loading="loading" @click="loadData">刷新</NButton>
        <NButton size="small" type="primary" @click="createSceneShow = true">+ 新建同步任务</NButton>
      </div>
    </header>

    <!-- 页级错误提示 -->
    <div
      v-if="fetchError"
      role="alert"
      class="flex shrink-0 items-center justify-between gap-8px rd-10px border border-[#CB2634]/30 bg-[#CB2634]/[0.06] px-14px py-8px text-12.5px text-[#CB2634] dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
    >
      <span>▲ {{ fetchError }}</span>
      <NButton size="tiny" type="error" secondary @click="loadData">重试</NButton>
    </div>

    <!-- 2. 全宽满高任务表卡片（仅 3 组干净工具控件 + 黄金 5 列宽裕列表） -->
    <section
      class="min-h-0 flex flex-1 flex-col overflow-hidden rd-10px border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#1c1c1c]"
    >
      <!-- 清爽工具栏：左 1 组主视图切换 · 右搜索框 + 1 个收纳筛选按钮 -->
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-10px border-b border-[#F1F5F9] px-16px py-10px dark:border-white/8"
      >
        <div
          class="inline-flex rd-8px bg-[#F1F5F9] p-2px dark:bg-white/[0.07]"
          role="tablist"
          aria-label="任务视图切换"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="activePrimaryTab === 'ALL'"
            class="cursor-pointer border-0 rd-6px px-12px py-4px text-12.5px transition-colors"
            :class="
              activePrimaryTab === 'ALL'
                ? 'bg-white text-[#17171A] font-600 shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2a2c34] dark:text-slate-100'
                : 'bg-transparent text-[#475569] hover:text-[#17171A] dark:text-slate-300'
            "
            @click="handlePrimaryTab('ALL')"
          >
            全部
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activePrimaryTab === 'MINE'"
            class="cursor-pointer border-0 rd-6px px-12px py-4px text-12.5px transition-colors"
            :class="
              activePrimaryTab === 'MINE'
                ? 'bg-white text-[#17171A] font-600 shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2a2c34] dark:text-slate-100'
                : 'bg-transparent text-[#475569] hover:text-[#17171A] dark:text-slate-300'
            "
            @click="handlePrimaryTab('MINE')"
          >
            我创建的
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activePrimaryTab === 'FAILED'"
            class="inline-flex cursor-pointer items-center gap-5px border-0 rd-6px px-12px py-4px text-12.5px transition-colors"
            :class="
              activePrimaryTab === 'FAILED'
                ? 'bg-white text-[#CB2634] font-600 shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2a2c34] dark:text-rose-300'
                : 'bg-transparent text-[#475569] hover:text-[#17171A] dark:text-slate-300'
            "
            @click="handlePrimaryTab('FAILED')"
          >
            <span>执行失败</span>
            <span
              v-if="totalFailedJobs > 0"
              class="rd-full bg-[#CB2634]/12 px-5px py-1px text-11px text-[#CB2634] font-600 leading-none tabular-nums dark:bg-rose-500/22 dark:text-rose-300"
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
              <svg
                class="h-14px w-14px text-[#64748B]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.35-4.35" />
              </svg>
            </template>
          </NInput>

          <!-- 收纳式高级筛选弹出层 -->
          <NPopover v-model:show="filterPopoverShow" trigger="click" placement="bottom-end" :width="300">
            <template #trigger>
              <NButton size="small" :type="advancedFilterChips.length ? 'primary' : 'default'" secondary>
                筛选{{ advancedFilterChips.length ? ` (${advancedFilterChips.length})` : '' }} ▾
              </NButton>
            </template>

            <div class="flex flex-col gap-10px p-4px">
              <div class="flex items-center justify-between">
                <span class="text-13px text-[#17171A] font-600 dark:text-slate-100">筛选条件</span>
                <NButton
                  v-if="advancedFilterChips.length"
                  size="tiny"
                  text
                  type="primary"
                  @click="clearAdvancedFilters"
                >
                  清空
                </NButton>
              </div>

              <div class="flex flex-col gap-4px">
                <span class="text-12px text-[#64748B]">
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
                <span class="text-12px text-[#64748B]">发布状态</span>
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
                <span class="text-12px text-[#64748B]">数仓分层</span>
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
                <span class="text-12px text-[#64748B]">执行通道</span>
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

      <!-- 仅在存在高级筛选条件时显示的可移除条件芯片行 -->
      <div
        v-if="advancedFilterChips.length"
        class="flex shrink-0 flex-wrap items-center gap-6px border-b border-[#F1F5F9] bg-[#FAFBFD] px-16px py-7px dark:border-white/8 dark:bg-white/[0.02]"
      >
        <button
          v-for="chip in advancedFilterChips"
          :key="chip.key"
          type="button"
          class="inline-flex cursor-pointer items-center gap-5px border border-[#0E42D2]/25 rd-full bg-[#0E42D2]/[0.06] px-9px py-2px text-12px text-[#0E42D2] transition-colors hover:bg-[#0E42D2]/12 dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-300"
          @click="clearAdvancedChip(chip.key)"
        >
          <span>{{ chip.label }}</span>
          <span aria-hidden="true">×</span>
        </button>
        <NButton size="tiny" text type="primary" @click="clearAdvancedFilters">清空条件</NButton>
      </div>

      <!-- 表格主体（flex-1 撑满剩余高度） -->
      <div class="min-h-0 flex flex-1 flex-col overflow-auto">
        <div v-if="!initialized && loading" class="flex flex-col gap-10px p-16px">
          <NSkeleton v-for="n in 8" :key="n" height="52px" :sharp="false" />
        </div>

        <div
          v-else-if="!rows.length"
          class="flex flex-1 flex-col items-center justify-center gap-10px px-16px py-48px text-center"
        >
          <template v-if="hasActiveFilters">
            <div class="text-14px text-[#17171A] font-500 dark:text-slate-100">没有匹配的同步任务</div>
            <NButton size="small" secondary @click="handleReset">清空筛选</NButton>
          </template>
          <template v-else>
            <div class="text-14px text-[#17171A] font-500 dark:text-slate-100">尚未创建同步任务</div>
            <div class="text-12.5px text-[#64748B] dark:text-slate-400">
              创建首条链路以配置源表抽取、GA/DSJ 240 标化与 213 对账
            </div>
            <NButton size="small" type="primary" @click="createSceneShow = true">+ 新建同步任务</NButton>
          </template>
        </div>

        <div
          v-else
          class="flex-1 transition-opacity duration-180"
          :class="{ 'pointer-events-none opacity-45': isStale }"
        >
          <NDataTable
            size="medium"
            :bordered="false"
            :single-line="true"
            :theme-overrides="tableThemeOverrides"
            :columns="tableColumns"
            :data="rows"
            :row-key="r => r.jobId"
            :scroll-x="966"
          />
        </div>
      </div>

      <!-- 贴底分页栏 -->
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-[#F1F5F9] bg-[#FAFBFD] px-16px py-9px dark:border-white/8 dark:bg-white/[0.02]"
      >
        <span class="text-12px text-[#64748B] tabular-nums dark:text-slate-400">共 {{ total }} 项</span>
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

    <!-- 3. 420px 侧滑「任务速览」抽屉（渐进披露完整路径、治理开关、调度与多人审计明细） -->
    <NDrawer v-model:show="inspectDrawerShow" :width="430" class="max-w-[92vw]">
      <NDrawerContent v-if="inspectedJob" :title="inspectedJob.jobName" closable>
        <div class="flex flex-col gap-18px">
          <!-- 基本标识 -->
          <div
            class="flex flex-wrap items-center gap-8px font-mono text-12px text-[#64748B] tabular-nums dark:text-slate-400"
          >
            <span>{{ inspectedJob.jobCode }}</span>
            <span>·</span>
            <span>V{{ inspectedJob.publishedVersion || inspectedJob.draftVersion }}</span>
            <span>·</span>
            <span>{{ publishText(inspectedJob.publishStatus) }}</span>
          </div>

          <!-- 完整源→目标数据链路 -->
          <div
            class="flex flex-col gap-8px rd-10px border border-[#E2E8F0] bg-[#F8FAFC] p-12px dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div class="text-12px text-[#64748B] font-500">数据链路（{{ syncModeShort(inspectedJob) }}）</div>
            <div class="flex items-start gap-8px">
              <DatasourceTypeIcon
                :type="inferSourceType(inspectedJob)"
                :size="18"
                :framed="false"
                class="mt-2px shrink-0"
              />
              <div class="min-w-0 flex-1">
                <div class="text-11.5px text-[#64748B]">源端表</div>
                <div class="break-all font-mono text-12.5px text-[#17171A] font-500 dark:text-slate-100">
                  {{ inspectedJob.sourceTableName || '未绑定' }}
                </div>
              </div>
            </div>
            <div class="pl-8px text-12px text-[#94A3B8]">↓</div>
            <div class="flex items-start gap-8px">
              <DatasourceTypeIcon
                :type="inferTargetType(inspectedJob)"
                :size="18"
                :framed="false"
                class="mt-2px shrink-0"
              />
              <div class="min-w-0 flex-1">
                <div class="text-11.5px text-[#64748B]">目标表</div>
                <div class="break-all font-mono text-12.5px text-[#17171A] font-500 dark:text-slate-100">
                  {{ inspectedJob.targetTableName || '未绑定' }}
                </div>
              </div>
            </div>
          </div>

          <!-- 执行与治理配置 -->
          <div class="flex flex-col gap-8px">
            <div class="text-12px text-[#64748B] font-600">引擎与治理配置</div>
            <div class="grid grid-cols-[88px_1fr] gap-y-8px text-13px">
              <span class="text-[#64748B]">执行通道</span>
              <span class="text-[#17171A] dark:text-slate-100">
                {{ CHANNEL_FULL[inspectedJob.submitChannel] || inspectedJob.submitChannel }}
              </span>

              <span class="text-[#64748B]">数仓分层</span>
              <span class="text-[#17171A] dark:text-slate-100">
                {{ STAGE_SHORT[inspectedJob.pipelineStage] || inspectedJob.pipelineStage }}
              </span>

              <span class="text-[#64748B]">
                <IntTermHelp term="cron" label="调度策略" />
              </span>
              <span class="font-mono text-12.5px text-[#17171A] tabular-nums dark:text-slate-100">
                {{
                  inspectedJob.cronExpr
                    ? `${inspectedJob.cronExpr}（${SCHEDULE_STATUS_LABEL[inspectedJob.scheduleStatus] || inspectedJob.scheduleStatus}）`
                    : inspectedJob.jobMode === 'STREAMING'
                      ? '常驻实时流'
                      : '手动触发'
                }}
              </span>

              <span class="text-[#64748B]">治理合规</span>
              <div class="flex flex-wrap gap-6px">
                <span
                  class="inline-flex items-center gap-3px rd-4px px-6px py-1px text-11.5px"
                  :class="
                    inspectedJob.injectGa240Cols === '1'
                      ? 'bg-[#009A29]/10 text-[#009A29] dark:bg-emerald-500/18 dark:text-emerald-300'
                      : 'bg-[#F1F5F9] text-[#64748B] dark:bg-white/8 dark:text-slate-400'
                  "
                >
                  <span>240 六大公共列 {{ inspectedJob.injectGa240Cols === '1' ? '已启' : '关闭' }}</span>
                  <IntTermHelp term="ga240_cols" />
                </span>
                <span
                  class="inline-flex items-center gap-3px rd-4px px-6px py-1px text-11.5px"
                  :class="
                    inspectedJob.reconcileEnabled === '1'
                      ? 'bg-[#009A29]/10 text-[#009A29] dark:bg-emerald-500/18 dark:text-emerald-300'
                      : 'bg-[#F1F5F9] text-[#64748B] dark:bg-white/8 dark:text-slate-400'
                  "
                >
                  <span>213 对账 {{ inspectedJob.reconcileEnabled === '1' ? '已启' : '关闭' }}</span>
                  <IntTermHelp term="reconcile_213" />
                </span>
                <span
                  class="rd-4px px-6px py-1px text-11.5px"
                  :class="
                    inspectedJob.lineageEnabled === '1'
                      ? 'bg-[#009A29]/10 text-[#009A29] dark:bg-emerald-500/18 dark:text-emerald-300'
                      : 'bg-[#F1F5F9] text-[#64748B] dark:bg-white/8 dark:text-slate-400'
                  "
                >
                  血缘上报 {{ inspectedJob.lineageEnabled === '1' ? '已启' : '关闭' }}
                </span>
              </div>
            </div>
          </div>

          <!-- 最近运行 -->
          <div class="flex flex-col gap-8px border-t border-[#F1F5F9] pt-14px dark:border-white/8">
            <div class="text-12px text-[#64748B] font-600">运行概况</div>
            <div class="grid grid-cols-[88px_1fr] gap-y-8px text-13px tabular-nums">
              <span class="text-[#64748B]">最近状态</span>
              <span
                :class="
                  inspectedJob.lastRunStatus === 'FAILED'
                    ? 'font-600 text-[#CB2634] dark:text-rose-400'
                    : inspectedJob.lastRunStatus === 'SUCCESS'
                      ? 'font-500 text-[#009A29] dark:text-emerald-400'
                      : 'text-[#17171A] dark:text-slate-100'
                "
              >
                {{
                  inspectedJob.lastRunStatus
                    ? RUN_STATUS_TAG[inspectedJob.lastRunStatus]?.label || inspectedJob.lastRunStatus
                    : '尚未运行'
                }}
              </span>

              <span class="text-[#64748B]">运行时间</span>
              <span class="font-mono text-12.5px text-[#17171A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.lastRunTime) }}
              </span>

              <span class="text-[#64748B]">今日产出</span>
              <span class="text-[#17171A] dark:text-slate-100">
                入库 {{ Number(inspectedJob.todayRows || 0).toLocaleString() }} 行 · 232 脏行
                {{ Number(inspectedJob.todayDirtyRows || 0).toLocaleString() }}
              </span>
            </div>
          </div>

          <!-- 多人协作审计轨迹 -->
          <div class="flex flex-col gap-8px border-t border-[#F1F5F9] pt-14px dark:border-white/8">
            <div class="text-12px text-[#64748B] font-600">多人协作审计</div>
            <div class="grid grid-cols-[88px_1fr] gap-y-8px text-13px tabular-nums">
              <span class="text-[#64748B]">创建人</span>
              <span class="text-[#17171A] dark:text-slate-100">
                {{ resolveCreatorName(inspectedJob) }}
                <span v-if="inspectedJob.createDeptName" class="text-[#64748B]">
                  · {{ inspectedJob.createDeptName }}
                </span>
              </span>

              <span class="text-[#64748B]">创建时间</span>
              <span class="font-mono text-12.5px text-[#17171A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.createTime) }}
              </span>

              <span class="text-[#64748B]">最近修改</span>
              <span class="text-[#17171A] dark:text-slate-100">
                {{ inspectedJob.updateByName || resolveCreatorName(inspectedJob) }}
              </span>

              <span class="text-[#64748B]">更新时间</span>
              <span class="font-mono text-12.5px text-[#17171A] dark:text-slate-100">
                {{ formatFullTime(inspectedJob.updateTime) }}
              </span>
            </div>
          </div>
        </div>

        <template #footer>
          <div class="w-full flex flex-wrap items-center justify-between gap-8px">
            <NSpace size="small">
              <NButton size="small" secondary @click="openStudio(inspectedJob.jobId, 'runs')">运行日志</NButton>
              <NButton size="small" secondary @click="openStudio(inspectedJob.jobId, 'reconcile')">213 对账</NButton>
            </NSpace>
            <NSpace size="small">
              <NButton
                size="small"
                secondary
                :loading="String(runningJobId) === String(inspectedJob.jobId)"
                @click="handleRunNow(inspectedJob)"
              >
                立即运行
              </NButton>
              <NButton size="small" type="primary" @click="openStudio(inspectedJob.jobId)">进入工作台</NButton>
            </NSpace>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 5 场景新建引导弹窗 -->
    <IntCreateSceneModal v-model:show="createSceneShow" @launch="handleSceneLaunch" />

    <!-- 虚拟表 Schema 注册抽屉 -->
    <IntVirtualTableDrawer v-model:show="vtableDrawerShow" />

    <!-- 发布上线确认弹窗 -->
    <NModal v-model:show="publishModalShow" preset="card" title="发布同步任务" style="width: 480px">
      <div v-if="publishTarget" class="flex flex-col gap-12px">
        <NAlert type="info" size="small">
          「{{ publishTarget.jobName }}」({{ publishTarget.jobCode }}) 通道为
          <b>{{ CHANNEL_FULL[publishTarget.submitChannel] || publishTarget.submitChannel }}</b>
          ，发布后将生成正式版本快照。
        </NAlert>
        <NForm label-placement="left" :label-width="148" size="small">
          <NFormItem label="同步到 DS 3.4.3 编排">
            <NSwitch
              v-model:value="publishOpts.syncToDolphin"
              :disabled="!publishTarget.submitChannel.startsWith('DOLPHIN')"
            />
          </NFormItem>
          <NFormItem>
            <template #label>
              <IntTermHelp term="cron" label="立即上线定时调度" />
            </template>
            <NSwitch
              v-model:value="publishOpts.onlineSchedule"
              :disabled="!publishOpts.syncToDolphin || !publishTarget.cronExpr"
            />
          </NFormItem>
        </NForm>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="publishModalShow = false">取消</NButton>
          <NButton type="primary" :loading="publishing" @click="confirmPublish">发布上线</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
