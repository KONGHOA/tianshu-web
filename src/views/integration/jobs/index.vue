<script setup lang="ts">
import { computed, h, onActivated, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { type DataTableColumns, NButton, NDropdown, NSpace, NTag } from 'naive-ui';
import { fetchGetDatasourceList } from '@/service/api/metadata';
import {
  fetchDeleteIntJob,
  fetchIntJobPage,
  fetchIntJobSummary,
  fetchOfflineIntJob,
  fetchPublishIntJob,
  fetchRunIntJob
} from '@/service/api/integration';
import IntCreateSceneModal, { type CreateScenePayload } from '../components/int-create-scene-modal.vue';
import IntKpiStrip, { type IntKpiCardItem } from '../components/int-kpi-strip.vue';
import IntPipelineBadge from '../components/int-pipeline-badge.vue';
import { RUN_STATUS_TAG, SUBMIT_CHANNEL_OPTIONS } from '../components/int-constants';
import IntVirtualTableDrawer from '../components/virtual-table-drawer.vue';

defineOptions({ name: 'IntegrationJobs' });

const route = useRoute();
const router = useRouter();

const loading = ref(false);
const viewMode = ref<'card' | 'table'>('card');
const rows = ref<Api.Integration.JobDefinition[]>([]);
const total = ref(0);
const datasources = ref<Api.Metadata.Datasource[]>([]);
const summary = ref<Api.Integration.JobSummary>({
  totalJobs: 0,
  publishedJobs: 0,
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
  pageNum: 1,
  pageSize: 12
});

const activeTreeKey = ref('ALL');
const createSceneShow = ref(false);
const vtableDrawerShow = ref(false);

const publishModalShow = ref(false);
const publishTarget = ref<Api.Integration.JobDefinition | null>(null);
const publishOpts = reactive({
  syncToDolphin: true,
  onlineSchedule: false
});
const publishing = ref(false);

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

const STAGE_META: Record<string, { label: string; cls: string }> = {
  INGEST_ODS: {
    label: 'ODS 贴源层',
    cls: 'border-[#0e42d2]/25 bg-[#0e42d2]/8 text-[#0e42d2] dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-300'
  },
  STREAM_FUSED: {
    label: '流式落标',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
  },
  STD_PROCESS: {
    label: '240 标化层',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  }
};

const PUBLISH_META: Record<string, { label: string; dot: string; cls: string }> = {
  PUBLISHED: {
    label: '已发布上线',
    dot: 'bg-emerald-500',
    cls: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  },
  DRAFT: {
    label: '草稿态',
    dot: 'bg-slate-400',
    cls: 'border-slate-300/70 bg-slate-100 text-slate-600 dark:border-white/12 dark:bg-white/6 dark:text-slate-300'
  },
  OFFLINE: {
    label: '已下线',
    dot: 'bg-amber-500',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }
};

const CHANNEL_SHORT: Record<string, string> = {
  DOLPHIN_ZETA_REST: 'DS 3.4.3 + Zeta',
  DOLPHIN_NATIVE_SEATUNNEL: 'DS 原生插件',
  ZETA_DIRECT: 'Zeta 常驻直连',
  LOCAL_FALLBACK: '本地单机执行'
};

const kpiItems = computed<IntKpiCardItem[]>(() => [
  {
    key: 'ALL',
    label: '同步任务总数',
    value: summary.value.totalJobs,
    unit: '项',
    badgeText: `已发布 ${summary.value.publishedJobs}`,
    badgeTone: 'success',
    tone: 'primary',
    icon: 'tasks',
    clickable: true,
    active: activeTreeKey.value === 'ALL' && !query.publishStatus
  },
  {
    key: 'DS',
    label: 'DS 3.4.3 离线编排',
    value: summary.value.dsManagedJobs,
    unit: '项',
    subLabel: '定时 Cron / 补数 / 213-① 核账',
    tone: 'primary',
    icon: 'speed',
    clickable: true,
    active: query.submitChannel === 'DOLPHIN_ZETA_REST'
  },
  {
    key: 'STREAM',
    label: 'Zeta 实时流 / CDC',
    value: summary.value.zetaStreamJobs,
    unit: '项',
    subLabel: '秒级捕获 · Savepoint 保态恢复',
    tone: 'warning',
    icon: 'stream',
    clickable: true,
    active: query.jobMode === 'STREAMING'
  },
  {
    key: 'ROWS',
    label: '今日累计接入量',
    value: Number(summary.value.todayRows || 0).toLocaleString(),
    unit: '行',
    badgeText: `232 脏行 ${Number(summary.value.todayDirtyRows || 0).toLocaleString()}`,
    badgeTone: summary.value.todayDirtyRows > 0 ? 'warning' : 'muted',
    tone: 'success',
    icon: 'rows'
  }
]);

const treeGroups = [
  {
    title: '按同步模式',
    items: [
      { key: 'MODE:BATCH', label: '离线批同步 (BATCH)', badge: '批' },
      { key: 'MODE:STREAMING', label: '实时流同步 (CDC)', badge: '流' },
      { key: 'MODE:MULTI_TABLE', label: '整库多表同步', badge: '整库' }
    ]
  },
  {
    title: '按数仓分层',
    items: [
      { key: 'STAGE:INGEST_ODS', label: 'ODS 贴源接入层', badge: 'ODS' },
      { key: 'STAGE:STREAM_FUSED', label: '流式融合落标层', badge: '融合' },
      { key: 'STAGE:STD_PROCESS', label: 'GA/DSJ 240 标化层', badge: '240' }
    ]
  }
];

const statusPills = [
  { label: '全部状态', value: null },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '草稿', value: 'DRAFT' },
  { label: '已下线', value: 'OFFLINE' }
];

const currentDirectoryLabel = computed(() => {
  if (activeTreeKey.value === 'ALL') return '全部同步任务';
  for (const g of treeGroups) {
    const hit = g.items.find(i => i.key === activeTreeKey.value);
    if (hit) return hit.label;
  }
  return '全部同步任务';
});

const hasActiveFilters = computed(
  () =>
    Boolean(query.keyword) ||
    Boolean(query.jobMode) ||
    Boolean(query.pipelineStage) ||
    Boolean(query.publishStatus) ||
    Boolean(query.submitChannel)
);

async function loadData() {
  loading.value = true;
  try {
    const [pageRes, sumRes] = await Promise.all([
      fetchIntJobPage({
        keyword: query.keyword || undefined,
        jobMode: query.jobMode || undefined,
        pipelineStage: query.pipelineStage || undefined,
        publishStatus: query.publishStatus || undefined,
        submitChannel: query.submitChannel || undefined,
        pageNum: query.pageNum,
        pageSize: query.pageSize
      }),
      fetchIntJobSummary()
    ]);
    if (!pageRes.error && pageRes.data) {
      rows.value = pageRes.data.rows || [];
      total.value = pageRes.data.total || 0;
    }
    if (!sumRes.error && sumRes.data) {
      summary.value = sumRes.data;
    }
  } finally {
    loading.value = false;
  }
}

async function loadDatasources() {
  const { data, error } = await fetchGetDatasourceList({ pageNum: 1, pageSize: 200 });
  if (!error && data) {
    datasources.value = data.rows || [];
  }
}

function handleSelectTree(key: string) {
  activeTreeKey.value = key;
  query.jobMode = null;
  query.pipelineStage = null;
  if (key.startsWith('MODE:')) {
    query.jobMode = key.slice(5);
  } else if (key.startsWith('STAGE:')) {
    query.pipelineStage = key.slice(6);
  }
  query.pageNum = 1;
  loadData();
}

function handleKpiClick(key: string) {
  if (key === 'ALL') {
    handleReset();
  } else if (key === 'DS') {
    activeTreeKey.value = 'ALL';
    query.jobMode = null;
    query.pipelineStage = null;
    query.submitChannel = 'DOLPHIN_ZETA_REST';
    query.pageNum = 1;
    loadData();
  } else if (key === 'STREAM') {
    handleSelectTree('MODE:STREAMING');
  }
}

function handleSearch() {
  query.pageNum = 1;
  loadData();
}

function handleReset() {
  activeTreeKey.value = 'ALL';
  query.keyword = '';
  query.jobMode = null;
  query.pipelineStage = null;
  query.publishStatus = null;
  query.submitChannel = null;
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
  const { data, error } = await fetchRunIntJob(job.jobId);
  if (!error && data) {
    window.$message?.success(`任务已触发执行，批次号：${data.batchNo}（可在工作台查看实时日志）`);
    loadData();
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

async function handleOffline(job: Api.Integration.JobDefinition) {
  const { error } = await fetchOfflineIntJob(job.jobId);
  if (!error) {
    window.$message?.success(`同步任务「${job.jobName}」已下线`);
    loadData();
  }
}

async function handleDelete(job: Api.Integration.JobDefinition) {
  window.$dialog?.warning({
    title: '确认删除同步任务',
    content: `删除后将无法恢复草稿配置，确定删除「${job.jobName}」(${job.jobCode}) 吗？`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchDeleteIntJob(job.jobId);
      if (!error) {
        window.$message?.success('同步任务已删除');
        loadData();
      }
    }
  });
}

function getMoreOptions(job: Api.Integration.JobDefinition) {
  const opts: Array<{ label: string; key: string; disabled?: boolean }> = [
    { label: '在拓扑画布中打开', key: 'canvas' },
    { label: '查看运行实例与日志', key: 'runs' },
    { label: '查看水位线与历史版本', key: 'versions' },
    job.publishStatus === 'PUBLISHED'
      ? { label: '下线任务与调度', key: 'offline' }
      : { label: '发布上线', key: 'publish' }
  ];
  if (job.publishStatus !== 'PUBLISHED') {
    opts.push({ label: '删除任务', key: 'delete' });
  }
  return opts;
}

function handleMoreAction(key: string, job: Api.Integration.JobDefinition) {
  if (key === 'canvas') openStudio(job.jobId, 'editor', 'canvas');
  else if (key === 'runs') openStudio(job.jobId, 'runs');
  else if (key === 'versions') openStudio(job.jobId, 'versions');
  else if (key === 'publish') openPublishModal(job);
  else if (key === 'offline') handleOffline(job);
  else if (key === 'delete') handleDelete(job);
}

const tableColumns: DataTableColumns<Api.Integration.JobDefinition> = [
  {
    title: '同步任务',
    key: 'jobName',
    minWidth: 220,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h(
          'button',
          {
            type: 'button',
            class:
              'cursor-pointer border-0 bg-transparent p-0 text-left text-13px font-600 text-slate-800 hover:text-[#0e42d2] dark:text-slate-100 dark:hover:text-blue-300',
            onClick: () => openStudio(row.jobId)
          },
          row.jobName
        ),
        h('div', { class: 'flex items-center gap-6px text-11px text-slate-400 font-mono' }, [
          h('span', {}, row.jobCode),
          h('span', {}, `· V${row.publishedVersion || row.draftVersion}`),
          h('span', {}, `· ${STAGE_META[row.pipelineStage]?.label || row.pipelineStage}`)
        ])
      ])
  },
  {
    title: '数据同步链路（源端 ──▶ 目标端）',
    key: 'pipeline',
    minWidth: 340,
    render: row =>
      h(IntPipelineBadge, {
        compact: true,
        sourceType: inferSourceType(row),
        sourceName: row.sourceTableName,
        targetType: inferTargetType(row),
        targetName: row.targetTableName,
        syncType: row.syncType,
        jobMode: row.jobMode
      })
  },
  {
    title: '通道 / 调度',
    key: 'channel',
    width: 165,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px text-11.5px' }, [
        h(
          'span',
          { class: 'font-500 text-slate-700 dark:text-slate-200' },
          CHANNEL_SHORT[row.submitChannel] || row.submitChannel
        ),
        h(
          'span',
          { class: 'font-mono text-11px text-slate-400' },
          row.cronExpr ? `${row.cronExpr} (${row.scheduleStatus})` : '手动 / 常驻'
        )
      ])
  },
  {
    title: '发布态 / 最近运行',
    key: 'status',
    width: 160,
    render: row => {
      const pub = PUBLISH_META[row.publishStatus] || PUBLISH_META.DRAFT;
      const rs = row.lastRunStatus ? RUN_STATUS_TAG[row.lastRunStatus] : null;
      return h('div', { class: 'flex flex-col gap-4px' }, [
        h(
          'span',
          {
            class: `inline-flex w-fit items-center gap-4px rd-full border px-7px py-1px text-10.5px font-600 ${pub.cls}`
          },
          [h('span', { class: `h-6px w-6px rd-full ${pub.dot}` }), pub.label]
        ),
        rs
          ? h(NTag, { size: 'tiny', type: rs.type, bordered: false }, () => `最近: ${rs.label}`)
          : h('span', { class: 'text-11px text-slate-400' }, '尚未运行')
      ]);
    }
  },
  {
    title: '今日入库 / 232 脏行',
    key: 'todayRows',
    width: 145,
    render: row =>
      h('div', { class: 'font-mono text-12px tabular-nums' }, [
        h(
          'div',
          { class: 'font-600 text-slate-700 dark:text-slate-200' },
          `${Number(row.todayRows || 0).toLocaleString()} 行`
        ),
        h(
          'div',
          { class: row.todayDirtyRows > 0 ? 'text-11px text-amber-600' : 'text-11px text-slate-400' },
          `脏行 ${Number(row.todayDirtyRows || 0).toLocaleString()}`
        )
      ])
  },
  {
    title: '操作',
    key: 'actions',
    width: 215,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 'small', wrap: false }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', secondary: true, onClick: () => openStudio(row.jobId) },
          () => '进入工作台'
        ),
        h(NButton, { size: 'tiny', quaternary: true, type: 'info', onClick: () => handleRunNow(row) }, () => '运行'),
        h(
          NDropdown,
          {
            trigger: 'click',
            options: getMoreOptions(row),
            onSelect: (k: string) => handleMoreAction(k, row)
          },
          {
            default: () => h(NButton, { size: 'tiny', quaternary: true }, () => '更多 ▾')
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
</script>

<template>
  <div class="h-full flex flex-col gap-14px overflow-auto p-12px">
    <!-- 1. 统一动效水印 KPI 条 -->
    <IntKpiStrip :items="kpiItems" @select="handleKpiClick" />

    <!-- 2. 左目录树 + 右管道工作区（1:1 对齐天枢数据源中心架构） -->
    <section class="min-h-520px flex flex-1 flex-col items-stretch gap-14px lg:flex-row">
      <!-- 左侧独立白卡：任务分组目录树 + 辅助资产入口 -->
      <aside
        class="w-full flex shrink-0 flex-col justify-between gap-12px rd-12px border border-slate-200/90 bg-white p-14px shadow-sm lg:w-244px dark:border-white/10 dark:bg-[#181b22]"
      >
        <div class="flex flex-col gap-12px">
          <div class="flex items-center justify-between border-b border-slate-100 pb-8px dark:border-white/8">
            <span class="text-13px text-slate-800 font-700 dark:text-slate-100">同步任务目录</span>
            <span
              class="rd-full bg-slate-100 px-7px py-1px font-mono text-11px text-slate-500 dark:bg-white/8 dark:text-slate-300"
            >
              {{ summary.totalJobs }}
            </span>
          </div>

          <button
            type="button"
            class="flex cursor-pointer items-center justify-between rd-8px border-0 px-10px py-7px text-left text-12.5px font-600 transition-colors"
            :class="
              activeTreeKey === 'ALL'
                ? 'bg-[#0e42d2]/10 text-[#0e42d2] dark:bg-blue-500/18 dark:text-blue-300'
                : 'bg-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/6'
            "
            @click="handleSelectTree('ALL')"
          >
            <span>全部同步任务</span>
            <span class="font-mono text-11px opacity-75">{{ summary.totalJobs }}</span>
          </button>

          <div v-for="grp in treeGroups" :key="grp.title" class="flex flex-col gap-4px">
            <div class="px-8px text-11px text-slate-400 font-600">{{ grp.title }}</div>
            <button
              v-for="item in grp.items"
              :key="item.key"
              type="button"
              class="flex cursor-pointer items-center justify-between rd-8px border-0 px-10px py-6px text-left text-12px transition-colors"
              :class="
                activeTreeKey === item.key
                  ? 'bg-[#0e42d2]/10 text-[#0e42d2] font-600 dark:bg-blue-500/18 dark:text-blue-300'
                  : 'bg-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/6'
              "
              @click="handleSelectTree(item.key)"
            >
              <span class="truncate">{{ item.label }}</span>
              <span
                class="rd-4px bg-slate-100 px-5px py-1px text-10px text-slate-500 dark:bg-white/8 dark:text-slate-400"
              >
                {{ item.badge }}
              </span>
            </button>
          </div>
        </div>

        <!-- 底部辅助资产快捷入口 -->
        <div class="flex flex-col gap-6px border-t border-slate-100 pt-10px dark:border-white/8">
          <div class="px-6px text-11px text-slate-400 font-600">接入底座与资产</div>
          <NButton size="small" secondary block @click="vtableDrawerShow = true">
            虚拟表 Schema 注册 (Kafka/SFTP)
          </NButton>
          <NButton
            size="small"
            quaternary
            block
            @click="router.push({ path: '/integration/ops', query: { tab: 'clusters' } })"
          >
            查看双引擎集群态势 →
          </NButton>
        </div>
      </aside>

      <!-- 右侧独立白卡：顶部胶囊搜索 + 状态筛选带 + 管道卡片/列表双视图 + 分页 -->
      <div
        class="min-w-0 flex flex-1 flex-col gap-12px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
      >
        <!-- 工具栏 -->
        <div class="flex flex-wrap items-center justify-between gap-10px">
          <div class="flex flex-wrap items-center gap-8px">
            <NInput
              v-model:value="query.keyword"
              round
              size="small"
              clearable
              placeholder="搜索任务名 / 编码 / 源表 / 目标表..."
              class="!w-260px"
              @keyup.enter="handleSearch"
              @clear="handleSearch"
            />
            <NSelect
              v-model:value="query.submitChannel"
              :options="SUBMIT_CHANNEL_OPTIONS"
              size="small"
              clearable
              placeholder="执行通道"
              class="!w-170px"
              @update:value="handleSearch"
            />
            <NButton size="small" type="primary" ghost @click="handleSearch">搜索</NButton>
            <NButton size="small" ghost :disabled="!hasActiveFilters" @click="handleReset">重置</NButton>
          </div>

          <div class="flex items-center gap-8px">
            <!-- 管道卡片 / 高密度表格切换 -->
            <div class="inline-flex items-center rd-8px bg-slate-100 p-2px dark:bg-white/6">
              <button
                type="button"
                class="cursor-pointer rd-6px border-0 px-9px py-3px text-11.5px font-600 transition-all"
                :class="
                  viewMode === 'card'
                    ? 'bg-white text-[#0e42d2] shadow-xs dark:bg-[#2b2f38] dark:text-blue-300'
                    : 'bg-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
                "
                @click="viewMode = 'card'"
              >
                管道卡片
              </button>
              <button
                type="button"
                class="cursor-pointer rd-6px border-0 px-9px py-3px text-11.5px font-600 transition-all"
                :class="
                  viewMode === 'table'
                    ? 'bg-white text-[#0e42d2] shadow-xs dark:bg-[#2b2f38] dark:text-blue-300'
                    : 'bg-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
                "
                @click="viewMode = 'table'"
              >
                列表视图
              </button>
            </div>

            <NButton size="small" secondary :loading="loading" @click="loadData">刷新</NButton>
            <NButton size="small" type="primary" class="px-14px shadow-xs" @click="createSceneShow = true">
              + 新建同步任务
            </NButton>
          </div>
        </div>

        <!-- 浅灰信息带：当前目录 + 发布态胶囊筛选 -->
        <div
          class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-slate-200/80 bg-slate-50/90 px-12px py-7px text-12px dark:border-white/8 dark:bg-white/[0.03]"
        >
          <div class="flex flex-wrap items-center gap-8px text-slate-500">
            <span>
              当前视图：
              <b class="text-slate-800 dark:text-slate-100">{{ currentDirectoryLabel }}</b>
            </span>
            <span class="text-slate-300 dark:text-white/15">|</span>
            <div class="inline-flex flex-wrap items-center gap-4px">
              <button
                v-for="pill in statusPills"
                :key="String(pill.value)"
                type="button"
                class="cursor-pointer rd-full border px-9px py-2px text-11.5px transition-colors"
                :class="
                  query.publishStatus === pill.value
                    ? 'border-[#0e42d2]/25 bg-[#0e42d2]/10 text-[#0e42d2] font-600 dark:border-blue-400/30 dark:bg-blue-500/18 dark:text-blue-300'
                    : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/8'
                "
                @click="
                  query.publishStatus = pill.value;
                  handleSearch();
                "
              >
                {{ pill.label }}
              </button>
            </div>
          </div>
          <span class="text-11.5px text-slate-400">共 {{ total }} 项同步任务 · 点击任一任务即进入全屏一体化工作台</span>
        </div>

        <!-- 视图 1：管道卡片视图（默认） -->
        <NSpin :show="loading" class="flex-1">
          <template v-if="viewMode === 'card'">
            <div v-if="!rows.length && !loading" class="py-48px">
              <NEmpty description="当前目录下暂无数据同步任务">
                <template #extra>
                  <NButton type="primary" size="small" @click="createSceneShow = true">+ 立即创建首个同步任务</NButton>
                </template>
              </NEmpty>
            </div>
            <div v-else class="grid grid-cols-1 gap-12px xl:grid-cols-2">
              <div
                v-for="job in rows"
                :key="job.jobId"
                class="flex flex-col justify-between gap-10px rd-12px border border-slate-200/90 bg-white p-14px transition-all duration-200 hover:-translate-y-2px hover:border-[#0e42d2]/50 hover:shadow-md dark:border-white/10 dark:bg-[#1e222b] dark:hover:border-blue-400/45"
              >
                <!-- 卡片头：任务名称 + 分层 + 发布状态 -->
                <div class="flex items-start justify-between gap-8px">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-6px">
                      <button
                        type="button"
                        class="max-w-260px cursor-pointer truncate border-0 bg-transparent p-0 text-left text-14px text-slate-800 font-700 hover:text-[#0e42d2] dark:text-slate-100 dark:hover:text-blue-300"
                        @click="openStudio(job.jobId)"
                      >
                        {{ job.jobName }}
                      </button>
                      <span
                        class="rd-full border px-7px py-1px text-10.5px font-600"
                        :class="STAGE_META[job.pipelineStage]?.cls || STAGE_META.INGEST_ODS.cls"
                      >
                        {{ STAGE_META[job.pipelineStage]?.label || job.pipelineStage }}
                      </span>
                    </div>
                    <div class="mt-3px flex flex-wrap items-center gap-8px font-mono text-11px text-slate-400">
                      <span>{{ job.jobCode }}</span>
                      <span>· V{{ job.publishedVersion || job.draftVersion }}</span>
                      <span>· {{ CHANNEL_SHORT[job.submitChannel] || job.submitChannel }}</span>
                      <span v-if="job.cronExpr">· {{ job.cronExpr }}</span>
                    </div>
                  </div>

                  <span
                    class="inline-flex shrink-0 items-center gap-5px rd-full border px-8px py-2px text-11px font-600"
                    :class="(PUBLISH_META[job.publishStatus] || PUBLISH_META.DRAFT).cls"
                  >
                    <span
                      class="h-6px w-6px rd-full"
                      :class="[
                        (PUBLISH_META[job.publishStatus] || PUBLISH_META.DRAFT).dot,
                        job.lastRunStatus === 'RUNNING' ? 'animate-pulse' : ''
                      ]"
                    />
                    {{ (PUBLISH_META[job.publishStatus] || PUBLISH_META.DRAFT).label }}
                  </span>
                </div>

                <!-- 卡片中：双引擎管道流 -->
                <IntPipelineBadge
                  :source-type="inferSourceType(job)"
                  :source-name="job.sourceTableName"
                  :target-type="inferTargetType(job)"
                  :target-name="job.targetTableName"
                  :sync-type="job.syncType"
                  :job-mode="job.jobMode"
                />

                <!-- 卡片底：运行态指标 + 快捷行动 -->
                <div
                  class="flex flex-wrap items-center justify-between gap-8px border-t border-slate-100 pt-8px dark:border-white/8"
                >
                  <div class="flex flex-wrap items-center gap-8px text-11.5px text-slate-500">
                    <NTag
                      v-if="job.lastRunStatus"
                      size="tiny"
                      :bordered="false"
                      :type="RUN_STATUS_TAG[job.lastRunStatus]?.type || 'default'"
                    >
                      {{ RUN_STATUS_TAG[job.lastRunStatus]?.label || job.lastRunStatus }}
                    </NTag>
                    <span v-else class="text-slate-400">尚未运行</span>
                    <span class="font-mono tabular-nums">
                      今日
                      <b class="text-slate-700 dark:text-slate-200">
                        {{ Number(job.todayRows || 0).toLocaleString() }}
                      </b>
                      行
                    </span>
                    <span v-if="job.todayDirtyRows > 0" class="font-mono text-amber-600 tabular-nums">
                      脏行 {{ Number(job.todayDirtyRows).toLocaleString() }}
                    </span>
                  </div>

                  <NSpace size="small">
                    <NButton size="tiny" type="primary" secondary @click="openStudio(job.jobId)">进入工作台</NButton>
                    <NButton size="tiny" quaternary type="info" @click="handleRunNow(job)">运行</NButton>
                    <NButton size="tiny" quaternary @click="openStudio(job.jobId, 'reconcile')">213对账</NButton>
                    <NDropdown
                      trigger="click"
                      :options="getMoreOptions(job)"
                      @select="k => handleMoreAction(String(k), job)"
                    >
                      <NButton size="tiny" quaternary>更多 ▾</NButton>
                    </NDropdown>
                  </NSpace>
                </div>
              </div>
            </div>
          </template>

          <!-- 视图 2：高密度表格视图 -->
          <NDataTable
            v-else
            size="small"
            :columns="tableColumns"
            :data="rows"
            :row-key="r => r.jobId"
            :scroll-x="1160"
          />
        </NSpin>

        <!-- 贴底分页 -->
        <div class="flex items-center justify-end border-t border-slate-100 pt-10px dark:border-white/8">
          <NPagination
            :page="query.pageNum"
            :page-size="query.pageSize"
            :item-count="total"
            show-size-picker
            :page-sizes="[12, 24, 48]"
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
      </div>
    </section>

    <!-- DataWorks 风格 5 场景新建引导弹窗 -->
    <IntCreateSceneModal v-model:show="createSceneShow" @launch="handleSceneLaunch" />

    <!-- 虚拟表抽屉 -->
    <IntVirtualTableDrawer v-model:show="vtableDrawerShow" />

    <!-- 发布上线弹窗 -->
    <NModal v-model:show="publishModalShow" preset="card" title="发布同步任务上线" style="width: 480px">
      <div v-if="publishTarget" class="flex flex-col gap-12px">
        <NAlert type="info" size="small">
          作业「{{ publishTarget.jobName }}」({{ publishTarget.jobCode }}) 当前通道为
          <b>{{ CHANNEL_SHORT[publishTarget.submitChannel] || publishTarget.submitChannel }}</b>
          ，发布后将生成正式版本快照。
        </NAlert>
        <NForm label-placement="left" :label-width="148" size="small">
          <NFormItem label="同步到 DS 3.4.3 编排">
            <NSwitch
              v-model:value="publishOpts.syncToDolphin"
              :disabled="!publishTarget.submitChannel.startsWith('DOLPHIN')"
            />
          </NFormItem>
          <NFormItem label="立即上线 Cron 定时">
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
          <NButton type="primary" :loading="publishing" @click="confirmPublish">确认发布上线</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
