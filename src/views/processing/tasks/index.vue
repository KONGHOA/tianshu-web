<script setup lang="tsx">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NSwitch, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import {
  fetchApproveProcSynonym,
  fetchDeleteProcTask,
  fetchGetProcAlignMetrics,
  fetchGetProcOpsOverview,
  fetchGetProcTaskDetail,
  fetchGetProcTasks,
  fetchListProcConsensus,
  fetchListProcSynonyms,
  fetchRebuildProcConsensus,
  fetchRunProcTaskNow,
  fetchSyncProcTaskLineage,
  fetchToggleProcSchedule
} from '@/service/api/processing';

defineOptions({ name: 'ProcessingTasksPage' });

const router = useRouter();
const { hasAuth } = useAuth();
const canAdd = computed(() => hasAuth('processing:task:add'));
const canRemove = computed(() => hasAuth('processing:task:remove'));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const canRun = computed(() => hasAuth('processing:task:run'));
const canOpsControl = computed(() => hasAuth('processing:ops:control'));
const loading = ref(false);
const runningTaskId = ref<CommonType.IdType | null>(null);
const syncingLineageTaskId = ref<CommonType.IdType | null>(null);

const keyword = ref('');
const statusFilter = ref<string | null>(null);
const taskModeFilter = ref<string | null>(null);
const pageNum = ref(1);
const pageSize = ref(15);
const total = ref(0);
const taskList = ref<Api.Processing.ProcTask[]>([]);

const opsOverview = ref<Record<string, any>>({});
const alignMetrics = ref<Record<string, any>>({});

// 语义词林与生效群体共识库管理抽屉
const synonymDrawerShow = ref(false);
const knowledgeDrawerTab = ref<'consensus' | 'synonyms'>('consensus');
const synonymLoading = ref(false);
const synonymKeyword = ref('');
const synonymStatus = ref<string | null>(null);
const synonymList = ref<Array<Record<string, any>>>([]);

const consensusLoading = ref(false);
const consensusRebuilding = ref(false);
const consensusKeyword = ref('');
const consensusTypeFilter = ref<string | null>(null);
const consensusList = ref<Api.Processing.AlignConsensusItem[]>([]);

// 版本历史抽屉
const versionDrawerShow = ref(false);
const versionLoading = ref(false);
const versionTaskName = ref('');
const versionList = ref<Api.Processing.ProcTaskVersion[]>([]);
const activeVersionSql = ref('');

const taskModeOptions = [
  { label: '全部模式', value: '' },
  { label: '单表标准化', value: 'SINGLE_STD' },
  { label: '多表融合建模', value: 'FUSION_MATRIX' }
];

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '草稿编辑中', value: 'DRAFT' },
  { label: '待标准审批', value: 'DRAFT_WAITING_STD' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '调度上线', value: 'ONLINE' },
  { label: '调度下线', value: 'OFFLINE' }
];

const kpiCards = computed(() => [
  {
    label: '处理任务总数',
    value: opsOverview.value.totalTasks ?? total.value ?? 0,
    sub: `上线定时调度 ${opsOverview.value.onlineScheduleTasks ?? 0} 个`,
    tone: 'text-primary'
  },
  {
    label: '待标准审批任务',
    value: opsOverview.value.waitingApprovalTasks ?? 0,
    sub: '新申请数据元/限定词审批通过后自动解锁',
    tone: Number(opsOverview.value.waitingApprovalTasks ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'
  },
  {
    label: '今日离线执行',
    value: `${opsOverview.value.todaySuccessInstances ?? 0} / ${opsOverview.value.todayInstances ?? 0}`,
    sub: `熔断阻断 ${opsOverview.value.circuitBrokenInstances ?? 0} 次`,
    tone: 'text-sky-600'
  },
  {
    label: '智能对标 Top-1 采纳率',
    value: `${Number(alignMetrics.value.top1AcceptRate ?? 0).toFixed(1)}%`,
    sub: `历史共识一致率 ${Number(alignMetrics.value.consensusAdoptRate ?? 100).toFixed(1)}%`,
    tone: 'text-indigo-600'
  },
  {
    label: '对标共识知识库',
    value: alignMetrics.value.globalKbCount ?? 0,
    sub: `活跃词林 ${alignMetrics.value.activeSynonymCount ?? 0} · 待审候选 ${alignMetrics.value.autoLearnedCandidateCount ?? 0}`,
    tone: 'text-teal-600'
  }
]);

function renderTaskStatusTag(status?: string) {
  switch (status) {
    case 'ONLINE':
      return <NTag type="success" size="small" bordered={false}>调度上线</NTag>;
    case 'PUBLISHED':
      return <NTag type="info" size="small" bordered={false}>已发布</NTag>;
    case 'DRAFT_WAITING_STD':
      return <NTag type="warning" size="small" bordered={false}>待标准审批</NTag>;
    case 'OFFLINE':
      return <NTag type="default" size="small" bordered={false}>已下线</NTag>;
    default:
      return <NTag type="default" size="small" bordered={false}>草稿</NTag>;
  }
}

function renderRunStatusTag(status?: string) {
  if (!status) return <span class="text-xs text-neutral-400">未运行</span>;
  const map: Record<string, { type: 'success' | 'error' | 'warning' | 'info' | 'default'; label: string }> = {
    SUCCESS: { type: 'success', label: '成功' },
    FAILED: { type: 'error', label: '失败' },
    RUNNING: { type: 'info', label: '运行中' },
    CIRCUIT_BROKEN: { type: 'warning', label: '异常熔断' },
    PENDING: { type: 'default', label: '待执行' }
  };
  const cfg = map[status] || { type: 'default', label: status };
  return (
    <NTag type={cfg.type} size="small" bordered={false}>
      {cfg.label}
    </NTag>
  );
}

function renderReconcileTag(status?: string) {
  if (!status) return <span class="text-xs text-neutral-400">-</span>;
  const map: Record<string, { type: 'success' | 'error' | 'warning' | 'default'; label: string }> = {
    PASSED: { type: 'success', label: '守恒平账' },
    FAILED: { type: 'error', label: '对账差异' },
    WRITTEN_OFF: { type: 'warning', label: '已人工核销' }
  };
  const cfg = map[status] || { type: 'default', label: status };
  return (
    <NTag type={cfg.type} size="small" bordered={false}>
      {cfg.label}
    </NTag>
  );
}

const columns = computed<DataTableColumns<Api.Processing.ProcTask>>(() => [
  {
    title: '任务名称 / 编码',
    key: 'taskName',
    minWidth: 230,
    render: row => (
      <div class="flex flex-col gap-0.5">
        <div class="flex items-center gap-1.5">
          <NTag
            size="tiny"
            bordered={false}
            type={row.taskMode === 'FUSION_MATRIX' ? 'primary' : 'default'}
          >
            {row.taskMode === 'FUSION_MATRIX' ? '多表融合' : '单表标化'}
          </NTag>
          <span
            class="cursor-pointer font-medium text-primary hover:underline"
            onClick={() => openTaskEditor(row)}
          >
            {row.taskName}
          </span>
        </div>
        <span class="text-xs text-neutral-400">{row.taskCode || '-'}</span>
      </div>
    )
  },
  {
    title: '源表 → 目标标准表',
    key: 'tables',
    minWidth: 260,
    render: row => (
      <div class="flex flex-col gap-0.5 text-xs">
        <div class="flex items-center gap-1.5 truncate text-neutral-600 dark:text-neutral-300">
          <span class="truncate">
            源：{row.sourceDbName ? `${row.sourceDbName}.` : ''}
            {row.sourceTableName || '-'}
          </span>
          {row.sourceDsDeleted && (
            <NTag size="tiny" bordered={false} type="error">
              源已删除
            </NTag>
          )}
        </div>
        <div class="flex items-center gap-1.5 truncate text-emerald-700 dark:text-emerald-400">
          <span class="truncate">
            标：{row.targetDbName ? `${row.targetDbName}.` : ''}
            {row.targetTableName || '待建模'}
          </span>
          {row.targetDsDeleted && (
            <NTag size="tiny" bordered={false} type="error">
              目标源已删除
            </NTag>
          )}
          {row.targetTableName && (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <NTag size="tiny" bordered={false} type={row.targetTableId ? 'success' : 'warning'}>
                    {row.targetTableId ? '血缘就绪' : '待注册'}
                  </NTag>
                ),
                default: () =>
                  row.targetTableId
                    ? `目标标准表已注册元数据(ID: ${row.targetTableId})`
                    : '目标表尚未在元数据目录关联，建表/发布或点击「补报血缘」可自动注册并补链'
              }}
            </NTooltip>
          )}
        </div>
      </div>
    )
  },
  {
    title: '加工模式',
    key: 'processMode',
    width: 110,
    render: row => (
      <NTag size="small" bordered={false} type={row.processMode === 'REALTIME' ? 'info' : 'default'}>
        {row.processMode === 'REALTIME' ? '实时流式' : '离线批量'}
      </NTag>
    )
  },
  {
    title: '状态 / 版本',
    key: 'status',
    width: 135,
    render: row => (
      <NSpace size={6} align="center">
        {renderTaskStatusTag(row.status)}
        <span class="text-xs text-neutral-500">v{row.currentVersion || 0}</span>
      </NSpace>
    )
  },
  {
    title: '定时调度',
    key: 'scheduleStatus',
    width: 150,
    render: row => (
      <div class="flex flex-col gap-1">
        <div class="flex items-center gap-2">
          <NSwitch
            size="small"
            value={row.scheduleStatus === 'ONLINE'}
            disabled={!canPublish.value || !row.currentVersion || row.status === 'DRAFT' || row.status === 'DRAFT_WAITING_STD'}
            onUpdateValue={val => handleToggleSchedule(row, val)}
          />
          <span class="text-xs text-neutral-500">{row.triggerMode === 'CRON' ? row.cronExpr || '-' : '仅手动'}</span>
        </div>
      </div>
    )
  },
  {
    title: '最近运行 / 对账',
    key: 'lastRun',
    width: 175,
    render: row => (
      <div class="flex flex-col gap-1">
        <NSpace size={4}>
          {renderRunStatusTag(row.lastRunStatus)}
          {renderReconcileTag(row.lastReconcileStatus)}
        </NSpace>
        <span class="text-[11px] text-neutral-400">{row.lastRunTime || '暂无运行记录'}</span>
      </div>
    )
  },
  {
    title: '操作',
    key: 'actions',
    width: 330,
    fixed: 'right',
    render: row => (
      <NSpace size={4} wrap={false}>
        <NButton size="tiny" type="primary" quaternary onClick={() => openTaskEditor(row)}>
          {row.taskMode === 'FUSION_MATRIX' ? '融合设计器' : '配置向导'}
        </NButton>
        {canRun.value && (
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <NButton
                  size="tiny"
                  type="success"
                  quaternary
                  loading={runningTaskId.value === row.taskId}
                  disabled={!row.currentVersion || row.status === 'DRAFT_WAITING_STD'}
                  onClick={() => handleRunNow(row)}
                >
                  立即运行
                </NButton>
              ),
              default: () =>
                !row.currentVersion
                  ? '请先在五步向导中发布任务后再执行'
                  : row.status === 'DRAFT_WAITING_STD'
                    ? '存在待管理员审批的新数据元/限定词，审批通过后自动解锁'
                    : '立即触发一次离线标化加工并自动对账'
            }}
          </NTooltip>
        )}
        {canOpsControl.value && row.targetTableName && (
          <NButton
            size="tiny"
            type="warning"
            quaternary
            loading={syncingLineageTaskId.value === row.taskId}
            onClick={() => handleSyncLineage(row)}
          >
            补报血缘
          </NButton>
        )}
        <NButton size="tiny" quaternary onClick={() => openVersions(row)}>
          版本
        </NButton>
        {canRemove.value && (
          <NPopconfirm onPositiveClick={() => handleDelete(row)}>
            {{
              trigger: () => (
                <NButton size="tiny" type="error" quaternary>
                  删除
                </NButton>
              ),
              default: () =>
                `确认删除数据处理任务「${row.taskName}」？删除后不可恢复，该任务已沉淀的对标共识将同步回收。`
            }}
          </NPopconfirm>
        )}
      </NSpace>
    )
  }
]);

const consensusColumns = computed<DataTableColumns<Api.Processing.AlignConsensusItem>>(() => [
  {
    title: '源字段(归一化)',
    key: 'sourceColNorm',
    width: 150,
    render: row => (
      <div class="leading-tight">
        <div class="font-mono text-xs font-medium">{row.sourceColNorm}</div>
        {row.sourceCommentNorm && <div class="truncate text-[11px] text-neutral-400">{row.sourceCommentNorm}</div>}
      </div>
    )
  },
  {
    title: '共识目标数据元与限定词',
    key: 'targetDeName',
    minWidth: 210,
    render: row => (
      <div class="flex flex-wrap items-center gap-1">
        <span class="font-medium text-neutral-800 dark:text-neutral-100">{row.targetDeName}</span>
        {row.targetDeCode && <span class="font-mono text-[11px] text-neutral-400">{row.targetDeCode}</span>}
        {(row.targetDqNamesJson || []).map(dq => (
          <NTag key={dq} size="tiny" type="info" bordered={false}>
            {dq}
          </NTag>
        ))}
      </div>
    )
  },
  {
    title: '类型',
    key: 'isContextException',
    width: 92,
    render: row => (
      <NTag size="small" bordered={false} type={row.isContextException === '1' ? 'warning' : 'success'}>
        {row.isContextException === '1' ? '业务特例' : '全局共识'}
      </NTag>
    )
  },
  {
    title: '支撑任务 / 人数',
    key: 'confirmCount',
    width: 120,
    render: row => (
      <span class="text-xs">
        {row.confirmCount} 个任务 · {row.distinctUserCount} 人
      </span>
    )
  },
  {
    title: '支撑源表',
    key: 'confirmedTableNamesJson',
    minWidth: 160,
    ellipsis: { tooltip: true },
    render: row => {
      const tables = row.confirmedTableNamesJson?.length
        ? row.confirmedTableNamesJson.join('、')
        : row.lastConfirmTableName || '-';
      return <span class="font-mono text-xs text-neutral-600 dark:text-neutral-300">{tables}</span>;
    }
  },
  {
    title: '信任分',
    key: 'trustScore',
    width: 82,
    render: row => <span class="font-mono text-xs">{`${(Number(row.trustScore || 0) * 100).toFixed(0)}%`}</span>
  }
]);

const synonymColumns = computed<DataTableColumns<Record<string, any>>>(() => [
  { title: '同义词簇', key: 'clusterCode', width: 140 },
  { title: '规范词簇名', key: 'clusterName', width: 130 },
  { title: '同义 / 简称 / 缩写', key: 'termRaw', width: 150 },
  {
    title: '角色',
    key: 'termRole',
    width: 90,
    render: row => (
      <NTag size="small" bordered={false}>
        {row.termRole === 'MODIFIER' ? '限定修饰' : row.termRole === 'ABBR' ? '拼音缩写' : '核心词'}
      </NTag>
    )
  },
  { title: '权重', key: 'weight', width: 70 },
  {
    title: '状态',
    key: 'status',
    width: 95,
    render: row => (
      <NTag size="small" bordered={false} type={row.status === 'ACTIVE' ? 'success' : 'warning'}>
        {row.status === 'ACTIVE' ? '已生效' : '候选待审'}
      </NTag>
    )
  },
  {
    title: '操作',
    key: 'action',
    width: 90,
    render: row =>
      row.status === 'CANDIDATE' ? (
        <NButton size="tiny" type="primary" onClick={() => handleApproveSynonym(row.synonymId)}>
          审核生效
        </NButton>
      ) : (
        <span class="text-xs text-neutral-400">已启用</span>
      )
  }
]);

async function loadData() {
  loading.value = true;
  try {
    const [taskRes, opsRes, metricRes] = await Promise.all([
      fetchGetProcTasks({
        keyword: keyword.value || undefined,
        status: statusFilter.value || undefined,
        taskMode: taskModeFilter.value || undefined,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      }),
      fetchGetProcOpsOverview(),
      fetchGetProcAlignMetrics()
    ]);
    if (!taskRes.error && taskRes.data) {
      taskList.value = taskRes.data.rows || [];
      total.value = Number(taskRes.data.total || 0);
    }
    if (!opsRes.error && opsRes.data) opsOverview.value = opsRes.data;
    if (!metricRes.error && metricRes.data) alignMetrics.value = metricRes.data;
  } finally {
    loading.value = false;
  }
}

function openWizard(taskId?: CommonType.IdType | null) {
  if (taskId) {
    router.push({ name: 'processing_wizard', query: { taskId: String(taskId) } });
  } else {
    router.push({ name: 'processing_wizard' });
  }
}

function openFusionDesigner(taskId?: CommonType.IdType | null) {
  if (taskId) {
    router.push({ name: 'processing_fusion', query: { taskId: String(taskId) } });
  } else {
    router.push({ name: 'processing_fusion', query: { mode: 'new' } });
  }
}

function openTaskEditor(row: Api.Processing.ProcTask) {
  if (row.taskMode === 'FUSION_MATRIX') {
    openFusionDesigner(row.taskId);
  } else {
    openWizard(row.taskId);
  }
}

async function handleToggleSchedule(row: Api.Processing.ProcTask, online: boolean) {
  if (!row.taskId) return;
  const res = await fetchToggleProcSchedule(row.taskId, online);
  if (!res.error) {
    window.$message?.success(online ? '定时调度已上线生效' : '定时调度已下线暂停');
    await loadData();
  }
}

async function handleRunNow(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  runningTaskId.value = row.taskId;
  try {
    const res = await fetchRunProcTaskNow(row.taskId);
    if (!res.error && res.data) {
      window.$message?.success(`批次 ${res.data.batchNo} 执行完成，状态：${res.data.status}`);
      await loadData();
    }
  } finally {
    runningTaskId.value = null;
  }
}

async function handleDelete(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  const res = await fetchDeleteProcTask(row.taskId);
  if (!res.error) {
    window.$message?.success('任务已删除');
    await loadData();
  }
}

async function openVersions(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  versionTaskName.value = row.taskName;
  versionDrawerShow.value = true;
  versionLoading.value = true;
  activeVersionSql.value = '';
  try {
    const res = await fetchGetProcTaskDetail(row.taskId);
    if (!res.error && res.data) {
      versionList.value = res.data.versions || [];
      activeVersionSql.value = versionList.value[0]?.mainSql || '';
    }
  } finally {
    versionLoading.value = false;
  }
}

async function openSynonymDrawer() {
  synonymDrawerShow.value = true;
  await Promise.all([loadConsensus(), loadSynonyms()]);
}

async function loadConsensus() {
  consensusLoading.value = true;
  try {
    const res = await fetchListProcConsensus({
      keyword: consensusKeyword.value || undefined,
      isContextException: consensusTypeFilter.value || undefined
    });
    if (!res.error && res.data) consensusList.value = res.data;
  } finally {
    consensusLoading.value = false;
  }
}

async function handleRebuildConsensus() {
  consensusRebuilding.value = true;
  try {
    const res = await fetchRebuildProcConsensus();
    if (!res.error && res.data) {
      window.$message?.success(
        `共识库校准完成：已基于 ${res.data.activePublishedTaskCount} 个生效任务更新 ${res.data.upsertedCount} 条共识，清理失效/误标记录 ${res.data.removedCount} 条`
      );
      await Promise.all([loadConsensus(), loadData()]);
    }
  } finally {
    consensusRebuilding.value = false;
  }
}

async function loadSynonyms() {
  synonymLoading.value = true;
  try {
    const res = await fetchListProcSynonyms({
      status: synonymStatus.value || undefined,
      keyword: synonymKeyword.value || undefined
    });
    if (!res.error && res.data) synonymList.value = res.data;
  } finally {
    synonymLoading.value = false;
  }
}

async function handleApproveSynonym(synonymId: CommonType.IdType) {
  const res = await fetchApproveProcSynonym(synonymId);
  if (!res.error) {
    window.$message?.success('候选同义词已审核并入活跃词林');
    await loadSynonyms();
    await loadData();
  }
}

async function handleSyncLineage(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  syncingLineageTaskId.value = row.taskId;
  try {
    const res = await fetchSyncProcTaskLineage(row.taskId);
    if (!res.error && res.data) {
      if (res.data.synced) {
        const extra = res.data.backfilledInstances > 0 ? `，同步回补 ${res.data.backfilledInstances} 个历史批次` : '';
        window.$message?.success(`${res.data.message}${extra}`);
      } else {
        window.$message?.warning(res.data.message || '目标标准表尚未就绪，暂未生成血缘');
      }
      await loadData();
    }
  } finally {
    syncingLineageTaskId.value = null;
  }
}

function handleSearch() {
  pageNum.value = 1;
  loadData();
}

onMounted(() => {
  loadData();
});

onActivated(() => {
  loadData();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-4">
    <!-- KPI 概览条 -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <NCard v-for="card in kpiCards" :key="card.label" size="small" :bordered="true" class="rounded-lg">
        <div class="text-xs text-neutral-500">{{ card.label }}</div>
        <div class="mt-1 text-2xl font-semibold" :class="card.tone">{{ card.value }}</div>
        <div class="mt-1 truncate text-[11px] text-neutral-400">{{ card.sub }}</div>
      </NCard>
    </div>

    <!-- 任务清单主卡 -->
    <NCard title="数据处理任务" :bordered="true" size="small" class="rounded-lg">
      <template #header-extra>
        <NSpace>
          <NButton v-if="canPublish" size="small" secondary @click="openSynonymDrawer">语义词林与共识库管理</NButton>
          <NButton v-if="canAdd" size="small" type="info" secondary @click="openFusionDesigner()">
            新建多表融合建模
          </NButton>
          <NButton v-if="canAdd" size="small" type="primary" @click="openWizard()">新建单表标准化任务</NButton>
        </NSpace>
      </template>

      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <NSpace>
          <NInput
            v-model:value="keyword"
            size="small"
            clearable
            placeholder="搜索任务名、编码、源表或目标表"
            class="w-64"
            @keyup.enter="handleSearch"
          />
          <NSelect
            v-model:value="taskModeFilter"
            size="small"
            clearable
            placeholder="任务模式"
            :options="taskModeOptions"
            class="w-36"
            @update:value="handleSearch"
          />
          <NSelect
            v-model:value="statusFilter"
            size="small"
            clearable
            placeholder="任务状态"
            :options="statusOptions"
            class="w-40"
            @update:value="handleSearch"
          />
          <NButton size="small" type="primary" secondary @click="handleSearch">查询</NButton>
        </NSpace>
        <NButton size="small" quaternary @click="loadData">刷新</NButton>
      </div>

      <NDataTable
        :loading="loading"
        :columns="columns"
        :data="taskList"
        :row-key="row => row.taskId"
        :scroll-x="1280"
        size="small"
      />

      <div class="mt-3 flex justify-end">
        <NPagination
          v-model:page="pageNum"
          v-model:page-size="pageSize"
          :item-count="total"
          show-size-picker
          :page-sizes="[10, 15, 30, 50]"
          @update:page="loadData"
          @update:page-size="handleSearch"
        />
      </div>
    </NCard>

    <!-- 语义词林与生效共识库管理抽屉 -->
    <NDrawer v-model:show="synonymDrawerShow" :width="920" placement="right">
      <NDrawerContent title="全局对标共识库与行业语义同义词林" closable>
        <NTabs v-model:value="knowledgeDrawerTab" type="line" animated>
          <NTabPane name="consensus" tab="生效群体共识库">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <NInput
                  v-model:value="consensusKeyword"
                  size="small"
                  clearable
                  placeholder="搜索字段名、注释、数据元或支撑表"
                  class="w-64"
                  @keyup.enter="loadConsensus"
                />
                <NSelect
                  v-model:value="consensusTypeFilter"
                  size="small"
                  clearable
                  placeholder="全部类型"
                  class="w-32"
                  :options="[
                    { label: '全局共识', value: '0' },
                    { label: '业务特例', value: '1' }
                  ]"
                  @update:value="loadConsensus"
                />
                <NButton size="small" type="primary" secondary @click="loadConsensus">查询</NButton>
              </div>
              <NPopconfirm @positive-click="handleRebuildConsensus">
                <template #trigger>
                  <NButton size="small" type="warning" secondary :loading="consensusRebuilding">
                    按已发布任务重建共识
                  </NButton>
                </template>
                将基于当前所有未删除的已发布数据处理任务全量校准共识库，自动清理草稿残留或已删除任务的失效共识，是否继续？
              </NPopconfirm>
            </div>
            <NAlert type="info" :bordered="false" class="mb-3 text-xs">
              全局共识以「现存已发布数据处理任务」为单一真相源：草稿阶段改标不污染全局；任务纠错重发或删除后，支撑数归零的旧共识会自动清除，多人共享共识仅扣减当前任务
              1 票。
            </NAlert>
            <NDataTable
              :loading="consensusLoading"
              :columns="consensusColumns"
              :data="consensusList"
              :row-key="row => row.kbId"
              size="small"
              :max-height="540"
            />
          </NTabPane>

          <NTabPane name="synonyms" tab="行业语义同义词林">
            <div class="mb-3 flex items-center gap-2">
              <NInput
                v-model:value="synonymKeyword"
                size="small"
                clearable
                placeholder="搜索规范词、简称、拼音缩写或词簇"
                class="w-64"
                @keyup.enter="loadSynonyms"
              />
              <NSelect
                v-model:value="synonymStatus"
                size="small"
                clearable
                placeholder="全部状态"
                class="w-36"
                :options="[
                  { label: '候选待审', value: 'CANDIDATE' },
                  { label: '已生效', value: 'ACTIVE' }
                ]"
                @update:value="loadSynonyms"
              />
              <NButton size="small" type="primary" secondary @click="loadSynonyms">查询</NButton>
            </div>
            <NAlert type="info" :bordered="false" class="mb-3 text-xs">
              系统仅在多名治理员的已发布任务形成一致共识时，才会自动提炼同义字段进入候选词池；管理员审核生效后将立即提升全库语义召回精度。
            </NAlert>
            <NDataTable
              :loading="synonymLoading"
              :columns="synonymColumns"
              :data="synonymList"
              :row-key="row => row.synonymId"
              size="small"
              :max-height="540"
            />
          </NTabPane>
        </NTabs>
      </NDrawerContent>
    </NDrawer>

    <!-- 版本历史抽屉 -->
    <NDrawer v-model:show="versionDrawerShow" :width="760" placement="right">
      <NDrawerContent :title="`发布版本快照 · ${versionTaskName}`" closable>
        <NSpin :show="versionLoading">
          <NEmpty v-if="!versionList.length" description="当前任务尚未发布正式版本" />
          <div v-else class="flex flex-col gap-3">
            <div class="flex flex-wrap gap-2">
              <NButton
                v-for="v in versionList"
                :key="v.versionId"
                size="small"
                :type="activeVersionSql === (v.mainSql || '') ? 'primary' : 'default'"
                secondary
                @click="activeVersionSql = v.mainSql || ''"
              >
                v{{ v.versionNo }} · {{ v.publishedByName || '系统' }} ({{ v.createTime || '' }})
              </NButton>
            </div>
            <NCard size="small" title="清洗标化 SQL 快照">
              <div
                class="max-h-[480px] overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-3 text-xs text-emerald-300 font-mono"
              >
                {{ activeVersionSql || '-- 无 SQL 内容' }}
              </div>
            </NCard>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
