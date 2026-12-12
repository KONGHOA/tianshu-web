<script setup lang="tsx">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NSpace, NSwitch, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import {
  fetchBackfillProcTask,
  fetchGetProcInstanceDetail,
  fetchGetProcInstances,
  fetchGetProcOpsOverview,
  fetchGetProcTasks,
  fetchResetProcWatermark,
  fetchSyncProcTaskLineage,
  fetchToggleProcSchedule
} from '@/service/api/processing';

defineOptions({ name: 'ProcessingOpsPage' });

const router = useRouter();
const { hasAuth } = useAuth();
const canOpsControl = computed(() => hasAuth('processing:ops:control'));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const syncingInstId = ref<CommonType.IdType | null>(null);

const activeTab = ref<'instances' | 'schedules' | 'realtime'>('instances');
const overview = ref<Record<string, any>>({});

// Tab 1: 离线执行实例
const instLoading = ref(false);
const instTaskFilter = ref<CommonType.IdType | null>(null);
const instStatusFilter = ref<string | null>(null);
const instPageNum = ref(1);
const instPageSize = ref(15);
const instTotal = ref(0);
const instList = ref<Api.Processing.ProcTaskInstance[]>([]);

// 实例详情与日志抽屉
const logDrawerShow = ref(false);
const logLoading = ref(false);
const activeInstance = ref<Api.Processing.ProcTaskInstance | null>(null);

// 历史补数弹窗
const backfillShow = ref(false);
const backfillSubmitting = ref(false);
const backfillErrorMsg = ref('');
const backfillTaskId = ref<CommonType.IdType | null>(null);
const backfillTaskName = ref('');
const backfillWriteMode = ref('');
const backfillForm = ref({
  watermarkStart: '',
  watermarkEnd: '',
  partitionSpec: ''
});
const backfillWatermarkStartPlaceholder = computed(() =>
  backfillWriteMode.value === 'FULL_OVERWRITE'
    ? '如：2026-01-01 00:00:00（留空按默认全量水位）'
    : '如：2026-01-01 00:00:00（留空按默认增量）'
);

// Tab 2: 调度与水位管理
const taskLoading = ref(false);
const taskList = ref<Api.Processing.ProcTask[]>([]);
const taskOptions = computed(() =>
  taskList.value
    .filter(t => t.taskId != null)
    .map(t => ({ label: `${t.taskName} (${t.taskCode || ''})`, value: t.taskId! }))
);

// 水位重置弹窗
const wmModalShow = ref(false);
const wmSubmitting = ref(false);
const wmTask = ref<Api.Processing.ProcTask | null>(null);
const wmValue = ref('');

const kpiCards = computed(() => [
  { label: '处理任务总数', value: overview.value.totalTasks ?? 0, tone: 'text-primary' },
  { label: '调度上线任务', value: overview.value.onlineScheduleTasks ?? 0, tone: 'text-emerald-600' },
  { label: '今日执行批次', value: overview.value.todayInstances ?? 0, tone: 'text-sky-600' },
  { label: '今日成功批次', value: overview.value.todaySuccessInstances ?? 0, tone: 'text-teal-600' },
  {
    label: '异常熔断次数',
    value: overview.value.circuitBrokenInstances ?? 0,
    tone: Number(overview.value.circuitBrokenInstances ?? 0) > 0 ? 'text-rose-600' : 'text-neutral-600'
  }
]);

function renderStatusTag(status?: string) {
  const m: Record<string, { type: 'success' | 'error' | 'warning' | 'info' | 'default'; label: string }> = {
    SUCCESS: { type: 'success', label: '执行成功' },
    FAILED: { type: 'error', label: '执行失败' },
    RUNNING: { type: 'info', label: '运行中' },
    CIRCUIT_BROKEN: { type: 'warning', label: '异常熔断' },
    STOPPED: { type: 'default', label: '已停止' },
    PENDING: { type: 'default', label: '排队中' }
  };
  const cfg = m[status || ''] || { type: 'default', label: status || '-' };
  return (
    <NTag size="small" bordered={false} type={cfg.type}>
      {cfg.label}
    </NTag>
  );
}

const instanceColumns = computed<DataTableColumns<Api.Processing.ProcTaskInstance>>(() => [
  {
    title: '批次号 / 任务',
    key: 'batchNo',
    minWidth: 220,
    render: row => (
      <div class="flex flex-col">
        <span class="font-mono text-xs font-medium">{row.batchNo}</span>
        <span class="text-xs text-neutral-500">
          {row.taskName || row.taskCode || row.taskId} · v{row.versionNo}
        </span>
      </div>
    )
  },
  {
    title: '触发方式',
    key: 'triggerType',
    width: 95,
    render: row => {
      const m: Record<string, string> = { MANUAL: '手动触发', SCHEDULE: '定时调度', BACKFILL: '历史补数' };
      return <NTag size="small" bordered={false}>{m[row.triggerType] || row.triggerType}</NTag>;
    }
  },
  {
    title: '状态',
    key: 'status',
    width: 105,
    render: row => renderStatusTag(row.status)
  },
  {
    title: '血缘状态',
    key: 'lineageSynced',
    width: 100,
    render: row => {
      const synced = row.lineageSynced === '1';
      const tip =
        row.lineageMessage ||
        (synced ? '已同步字段级血缘至数据血缘中心' : '血缘未生成（目标表未注册或历史批次未上报，可点击「补报血缘」补偿）');
      return (
        <NTooltip trigger="hover">
          {{
            trigger: () => (
              <NTag size="small" bordered={false} type={synced ? 'success' : 'warning'}>
                {synced ? '已上报' : '未生成'}
              </NTag>
            ),
            default: () => tip
          }}
        </NTooltip>
      );
    }
  },
  {
    title: '吞吐指标（源 / 入库 / 去重 / 隔离）',
    key: 'metrics',
    minWidth: 240,
    render: row => (
      <div class="flex flex-wrap gap-1 text-xs">
        <span>源 {Number(row.srcRowCount || 0).toLocaleString('zh-CN')}</span>
        <span>/</span>
        <span class="text-emerald-600">入 {Number(row.targetRowCount || 0).toLocaleString('zh-CN')}</span>
        <span>/</span>
        <span class="text-sky-600">去 {Number(row.dedupRowCount || 0).toLocaleString('zh-CN')}</span>
        <span>/</span>
        <span class="text-amber-600">隔 {Number(row.problemRowCount || 0).toLocaleString('zh-CN')}</span>
      </div>
    )
  },
  {
    title: '脏数据率',
    key: 'dirtyRate',
    width: 90,
    render: row => (
      <span class={Number(row.dirtyRate || 0) >= 5 ? 'font-semibold text-rose-600' : 'text-neutral-600'}>
        {Number(row.dirtyRate || 0).toFixed(2)}%
      </span>
    )
  },
  {
    title: '对账态',
    key: 'reconcileStatus',
    width: 96,
    render: row => {
      const st = row.reconcileStatus || 'UNRECONCILED';
      const label =
        st === 'WRITTEN_OFF'
          ? '已销账'
          : st === 'MATCHED'
            ? '待销账'
            : st === 'FAILED'
              ? '对账失败'
              : st === 'SUPERSEDED'
                ? '已重发'
                : '未对账';
      const cls =
        st === 'WRITTEN_OFF' || st === 'MATCHED'
          ? 'text-emerald-600 dark:text-emerald-400'
          : st === 'FAILED'
            ? 'font-semibold text-rose-600 dark:text-rose-400'
            : 'text-neutral-400';
      return (
        <button
          type="button"
          title="点击进入统一数据对账中心查看该任务账单"
          class={`cursor-pointer border-0 bg-transparent p-0 text-xs hover:underline ${cls}`}
          onClick={() =>
            router.push({
              path: '/governance/reconcile',
              query: { domain: 'PROCESSING', ownerId: String(row.taskId) }
            })
          }
        >
          {label}
        </button>
      );
    }
  },
  {
    title: '代码翻译率',
    key: 'codeTranslationRate',
    width: 118,
    render: row => {
      const snap = row.transcodeMetricsJson;
      if (!snap || !snap.codeColCount) {
        return <span class="text-xs text-neutral-400">—</span>;
      }
      if (snap.overallRate === null || snap.overallRate === undefined) {
        return <span class="text-xs text-neutral-400">无有效行</span>;
      }
      const r = Number(snap.overallRate);
      const cls = r < 85 ? 'text-rose-600' : r < 98 ? 'text-amber-600' : 'text-emerald-600';
      return (
        <button
          type="button"
          class="cursor-pointer border-0 bg-transparent p-0 text-left font-mono text-xs tabular-nums hover:underline"
          onClick={() => openInstanceDetail(row.instanceId)}
        >
          <div class={`font-semibold ${cls}`}>{r.toFixed(1)}%</div>
          <div class="text-[11px] text-neutral-500">
            {snap.codeColCount}列{snap.untranslatedColCount > 0 ? ` · ${snap.untranslatedColCount}列未满` : ''}
          </div>
        </button>
      );
    }
  },
  {
    title: '耗时 / 开始时间',
    key: 'time',
    width: 175,
    render: row => (
      <div class="text-xs">
        <div>{row.durationMs ? `${(row.durationMs / 1000).toFixed(2)}s` : '-'}</div>
        <div class="text-[11px] text-neutral-400">{row.startTime || row.createTime || '-'}</div>
      </div>
    )
  },
  {
    title: '操作',
    key: 'actions',
    width: 230,
    fixed: 'right',
    render: row => (
      <NSpace size={4}>
        <NButton size="tiny" type="primary" quaternary onClick={() => openInstanceDetail(row.instanceId)}>
          日志与 SQL
        </NButton>
        {canOpsControl.value && row.lineageSynced !== '1' && (
          <NButton
            size="tiny"
            type="warning"
            quaternary
            loading={syncingInstId.value === row.instanceId}
            onClick={() => handleSyncInstanceLineage(row)}
          >
            补报血缘
          </NButton>
        )}
        {canOpsControl.value && (
          <NButton
            size="tiny"
            type="info"
            quaternary
            onClick={() => openBackfill(row.taskId, row.taskName || String(row.taskId))}
          >
            补数重跑
          </NButton>
        )}
      </NSpace>
    )
  }
]);

const scheduleColumns = computed<DataTableColumns<Api.Processing.ProcTask>>(() => [
  { title: '任务名称', key: 'taskName', minWidth: 190 },
  {
    title: '写入策略',
    key: 'writeMode',
    width: 130,
    render: row => {
      const m: Record<string, string> = {
        PARTITION_OVERWRITE: '分区覆盖写',
        INCREMENTAL_APPEND: '增量水位追加',
        FULL_OVERWRITE: '全量覆写'
      };
      return <NTag size="small" bordered={false}>{m[row.writeMode || ''] || row.writeMode || '-'}</NTag>;
    }
  },
  {
    title: '定时表达式',
    key: 'cronExpr',
    width: 150,
    render: row => <span class="font-mono text-xs">{row.triggerMode === 'CRON' ? row.cronExpr || '-' : '手动触发'}</span>
  },
  {
    title: '当前增量水位',
    key: 'lastWatermarkValue',
    minWidth: 170,
    render: row => (
      <span class="font-mono text-xs text-sky-700 dark:text-sky-400">
        {row.incrementalCol ? `${row.incrementalCol} > ${row.lastWatermarkValue || '未初始化'}` : '未启用水位列'}
      </span>
    )
  },
  {
    title: '调度开关',
    key: 'scheduleStatus',
    width: 100,
    render: row => (
      <NSwitch
        size="small"
        value={row.scheduleStatus === 'ONLINE'}
        disabled={!canPublish.value || !row.currentVersion || row.status === 'DRAFT_WAITING_STD'}
        onUpdateValue={val => handleToggleSchedule(row, val)}
      />
    )
  },
  {
    title: '运维操作',
    key: 'actions',
    width: 190,
    fixed: 'right',
    render: row => (
      <NSpace size={4}>
        {canOpsControl.value && (
          <NButton
            size="tiny"
            type="primary"
            quaternary
            disabled={!row.currentVersion}
            onClick={() => openBackfill(row.taskId!, row.taskName, row.writeMode)}
          >
            历史补数
          </NButton>
        )}
        {canOpsControl.value && (
          <NButton size="tiny" type="warning" quaternary onClick={() => openWatermarkModal(row)}>
            重置水位
          </NButton>
        )}
        {!canOpsControl.value && <span class="text-xs text-neutral-400">仅查看</span>}
      </NSpace>
    )
  }
]);

async function loadAll() {
  const [ovRes, tRes] = await Promise.all([
    fetchGetProcOpsOverview(),
    fetchGetProcTasks({ pageNum: 1, pageSize: 200 })
  ]);
  if (!ovRes.error && ovRes.data) overview.value = ovRes.data;
  if (!tRes.error && tRes.data) taskList.value = tRes.data.rows || [];
  await loadInstances();
}

async function loadInstances() {
  instLoading.value = true;
  try {
    const res = await fetchGetProcInstances({
      taskId: instTaskFilter.value,
      status: instStatusFilter.value,
      pageNum: instPageNum.value,
      pageSize: instPageSize.value
    });
    if (!res.error && res.data) {
      instList.value = res.data.rows || [];
      instTotal.value = Number(res.data.total || 0);
    }
  } finally {
    instLoading.value = false;
  }
}

async function openInstanceDetail(instanceId: CommonType.IdType) {
  logDrawerShow.value = true;
  logLoading.value = true;
  try {
    const res = await fetchGetProcInstanceDetail(instanceId);
    if (!res.error && res.data) activeInstance.value = res.data;
  } finally {
    logLoading.value = false;
  }
}

function openBackfill(taskId: CommonType.IdType, taskName: string, writeMode?: string) {
  if (!canOpsControl.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  const matchedTask = taskList.value.find(t => String(t.taskId) === String(taskId));
  backfillErrorMsg.value = '';
  backfillTaskId.value = taskId;
  backfillTaskName.value = taskName;
  backfillWriteMode.value = writeMode || matchedTask?.writeMode || '';
  backfillForm.value = { watermarkStart: '', watermarkEnd: '', partitionSpec: '' };
  backfillShow.value = true;
}

async function submitBackfill() {
  backfillErrorMsg.value = '';
  if (!canOpsControl.value) {
    const msg = '没有访问权限，请联系管理员授权';
    backfillErrorMsg.value = msg;
    window.$message?.error(msg, { duration: 6000, closable: true, keepAliveOnHover: true });
    return;
  }
  if (!backfillTaskId.value) return;
  backfillSubmitting.value = true;
  try {
    const res = await fetchBackfillProcTask(backfillTaskId.value, {
      watermarkStart: backfillForm.value.watermarkStart || undefined,
      watermarkEnd: backfillForm.value.watermarkEnd || undefined,
      partitionSpec: backfillForm.value.partitionSpec || undefined
    });
    if (!res.error && res.data) {
      window.$message?.success(`补数批次 ${res.data.batchNo} 已触发完成，状态：${res.data.status}`);
      backfillShow.value = false;
      await loadAll();
    } else if (res.error) {
      const errData = res.error.response?.data as { msg?: string } | undefined;
      backfillErrorMsg.value = errData?.msg || '补数执行失败，请检查权限或参数后重试';
    }
  } finally {
    backfillSubmitting.value = false;
  }
}

async function handleToggleSchedule(row: Api.Processing.ProcTask, online: boolean) {
  if (!canPublish.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  if (!row.taskId) return;
  taskLoading.value = true;
  try {
    const res = await fetchToggleProcSchedule(row.taskId, online);
    if (!res.error) {
      window.$message?.success(online ? '定时调度已上线' : '定时调度已下线');
      await loadAll();
    }
  } finally {
    taskLoading.value = false;
  }
}

function openWatermarkModal(row: Api.Processing.ProcTask) {
  if (!canOpsControl.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  wmTask.value = row;
  wmValue.value = row.lastWatermarkValue || '';
  wmModalShow.value = true;
}

async function submitWatermarkReset() {
  if (!canOpsControl.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  if (!wmTask.value?.taskId) return;
  wmSubmitting.value = true;
  try {
    const res = await fetchResetProcWatermark(wmTask.value.taskId, wmValue.value.trim());
    if (!res.error) {
      window.$message?.success('增量水位已重置，下次执行将从新水位起算');
      wmModalShow.value = false;
      await loadAll();
    }
  } finally {
    wmSubmitting.value = false;
  }
}

async function handleSyncInstanceLineage(row: Api.Processing.ProcTaskInstance) {
  syncingInstId.value = row.instanceId;
  try {
    const res = await fetchSyncProcTaskLineage(row.taskId, row.instanceId);
    if (!res.error && res.data) {
      if (res.data.synced) {
        window.$message?.success(res.data.message || '血缘补报成功');
      } else {
        window.$message?.warning(res.data.message || '血缘暂未生成，请确认目标表已注册');
      }
      await loadInstances();
      if (activeInstance.value?.instanceId === row.instanceId) {
        await openInstanceDetail(row.instanceId);
      }
    }
  } finally {
    syncingInstId.value = null;
  }
}

onMounted(() => {
  loadAll();
});

onActivated(() => {
  loadAll();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-4">
    <!-- 顶部 KPI -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <NCard v-for="card in kpiCards" :key="card.label" size="small" :bordered="true" class="rounded-lg">
        <div class="text-xs text-neutral-500">{{ card.label }}</div>
        <div class="mt-1 text-2xl font-semibold" :class="card.tone">{{ card.value }}</div>
      </NCard>
    </div>

    <!-- 三标签主卡 -->
    <NCard size="small" :bordered="true" class="rounded-lg">
      <NTabs v-model:value="activeTab" type="line" animated>
        <NTabPane name="instances" tab="离线执行实例与日志">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <NSpace>
              <NSelect
                v-model:value="instTaskFilter"
                size="small"
                clearable
                filterable
                placeholder="按任务筛选"
                :options="taskOptions"
                class="w-64"
                @update:value="
                  () => {
                    instPageNum = 1;
                    loadInstances();
                  }
                "
              />
              <NSelect
                v-model:value="instStatusFilter"
                size="small"
                clearable
                placeholder="实例状态"
                class="w-36"
                :options="[
                  { label: '执行成功', value: 'SUCCESS' },
                  { label: '执行失败', value: 'FAILED' },
                  { label: '异常熔断', value: 'CIRCUIT_BROKEN' },
                  { label: '运行中', value: 'RUNNING' }
                ]"
                @update:value="
                  () => {
                    instPageNum = 1;
                    loadInstances();
                  }
                "
              />
              <NButton size="small" type="primary" secondary @click="loadInstances">查询</NButton>
            </NSpace>
            <NButton size="small" quaternary @click="loadAll">刷新</NButton>
          </div>

          <NDataTable
            :loading="instLoading"
            :columns="instanceColumns"
            :data="instList"
            :row-key="row => row.instanceId"
            :scroll-x="1180"
            size="small"
          />

          <div class="mt-3 flex justify-end">
            <NPagination
              v-model:page="instPageNum"
              v-model:page-size="instPageSize"
              :item-count="instTotal"
              show-size-picker
              :page-sizes="[10, 15, 30, 50]"
              @update:page="loadInstances"
              @update:page-size="
                () => {
                  instPageNum = 1;
                  loadInstances();
                }
              "
            />
          </div>
        </NTabPane>

        <NTabPane name="schedules" tab="调度与增量水位管理">
          <NDataTable
            :loading="taskLoading"
            :columns="scheduleColumns"
            :data="taskList"
            :row-key="row => row.taskId"
            :scroll-x="1020"
            size="small"
          />
        </NTabPane>

        <NTabPane name="realtime" tab="实时流式任务监控（二期）">
          <div class="py-12">
            <NEmpty description="实时流式处理集群将于二期规划接入启用，当前一期聚焦离线标化加工全链路稳定运行。">
              <template #extra>
                <NTag type="info" :bordered="false">已预留统一编译与执行扩展接口，二期无缝平滑接入</NTag>
              </template>
            </NEmpty>
          </div>
        </NTabPane>
      </NTabs>
    </NCard>

    <!-- 实例详情与 SQL 快照抽屉 -->
    <NDrawer v-model:show="logDrawerShow" :width="820" placement="right">
      <NDrawerContent :title="`执行实例详情 · ${activeInstance?.batchNo || ''}`" closable>
        <NSpin :show="logLoading">
          <template v-if="activeInstance">
            <NDescriptions bordered size="small" :column="2" class="mb-4">
              <NDescriptionsItem label="任务名称">
                {{ activeInstance.taskName || activeInstance.taskId }}
              </NDescriptionsItem>
              <NDescriptionsItem label="执行状态">{{ activeInstance.status }}</NDescriptionsItem>
              <NDescriptionsItem label="源读入 / 标准入库">
                {{ activeInstance.srcRowCount }} / {{ activeInstance.targetRowCount }}
              </NDescriptionsItem>
              <NDescriptionsItem label="去重 / 隔离 / 脏数据率">
                {{ activeInstance.dedupRowCount }} / {{ activeInstance.problemRowCount }} ({{
                  activeInstance.dirtyRate
                }}%)
              </NDescriptionsItem>
              <NDescriptionsItem label="时间区间 / 水位">
                {{ activeInstance.watermarkStart || '-' }} ~ {{ activeInstance.watermarkEnd || '-' }}
              </NDescriptionsItem>
              <NDescriptionsItem label="耗时">{{ activeInstance.durationMs }} ms</NDescriptionsItem>
              <NDescriptionsItem label="血缘同步状态" :span="2">
                <div class="flex flex-wrap items-center gap-2">
                  <NTag
                    size="small"
                    :bordered="false"
                    :type="activeInstance.lineageSynced === '1' ? 'success' : 'warning'"
                  >
                    {{ activeInstance.lineageSynced === '1' ? '已上报' : '未生成' }}
                  </NTag>
                  <span class="text-xs text-neutral-600 dark:text-neutral-300">
                    {{
                      activeInstance.lineageMessage ||
                      (activeInstance.lineageSynced === '1'
                        ? '已同步至数据血缘中心'
                        : '历史批次未上报或目标表当时尚未注册元数据')
                    }}
                  </span>
                  <NButton
                    v-if="canOpsControl && activeInstance.lineageSynced !== '1'"
                    size="tiny"
                    type="warning"
                    secondary
                    :loading="syncingInstId === activeInstance.instanceId"
                    @click="handleSyncInstanceLineage(activeInstance)"
                  >
                    重新上报血缘
                  </NButton>
                </div>
              </NDescriptionsItem>
            </NDescriptions>

            <NAlert v-if="activeInstance.errorMessage" type="error" title="异常/熔断说明" class="mb-4">
              {{ activeInstance.errorMessage }}
            </NAlert>

            <NCard v-if="activeInstance.transcodeMetricsJson?.columns?.length" size="small" class="mb-4">
              <template #header>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span>本批次代码字段翻译率快照</span>
                  <span class="font-mono text-xs tabular-nums">
                    综合：
                    <strong
                      :class="
                        activeInstance.transcodeMetricsJson.overallRate != null &&
                        activeInstance.transcodeMetricsJson.overallRate < 85
                          ? 'text-rose-600'
                          : activeInstance.transcodeMetricsJson.overallRate != null &&
                              activeInstance.transcodeMetricsJson.overallRate < 98
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                      "
                    >
                      {{
                        activeInstance.transcodeMetricsJson.overallRate != null
                          ? `${Number(activeInstance.transcodeMetricsJson.overallRate).toFixed(1)}%`
                          : '—'
                      }}
                    </strong>
                    （{{ activeInstance.transcodeMetricsJson.codeColCount }} 列）
                  </span>
                </div>
              </template>
              <NTable size="small" :bordered="false" :single-line="false">
                <thead>
                  <tr>
                    <th>代码字段</th>
                    <th>标准代码集</th>
                    <th class="w-110px text-right">已译 / 有效行</th>
                    <th class="w-86px text-right">翻译率</th>
                    <th>高频未翻译原值</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="col in activeInstance.transcodeMetricsJson.columns"
                    :key="`${col.targetColName}-${col.codeSetId}`"
                  >
                    <td>
                      <div class="font-mono text-xs font-semibold">{{ col.targetColName }}</div>
                      <div v-if="col.targetColComment" class="text-[11px] text-neutral-500">
                        {{ col.targetColComment }}
                      </div>
                    </td>
                    <td class="text-xs">
                      <div>{{ col.codeSetName || '—' }}</div>
                      <div v-if="col.codeSetCode" class="font-mono text-[11px] text-neutral-500">
                        {{ col.codeSetCode }}
                      </div>
                    </td>
                    <td class="text-right font-mono text-xs tabular-nums">
                      {{ Number(col.translatedRows || 0).toLocaleString('zh-CN') }} /
                      {{ Number(col.nonNullRows || 0).toLocaleString('zh-CN') }}
                    </td>
                    <td class="text-right font-mono text-xs font-semibold tabular-nums">
                      <span
                        :class="
                          col.translationRate == null
                            ? 'text-neutral-400'
                            : col.translationRate < 85
                              ? 'text-rose-600'
                              : col.translationRate < 98
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                        "
                      >
                        {{ col.translationRate != null ? `${Number(col.translationRate).toFixed(1)}%` : '—' }}
                      </span>
                    </td>
                    <td>
                      <div v-if="col.topUntranslatedValues?.length" class="flex flex-wrap gap-1">
                        <span
                          v-for="(uv, idx) in col.topUntranslatedValues.slice(0, 3)"
                          :key="`${uv.rawValue}-${idx}`"
                          class="rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[11px] text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                        >
                          {{ uv.rawValue }} ({{ uv.count }})
                        </span>
                      </div>
                      <span v-else class="text-xs text-emerald-600">全部翻译</span>
                    </td>
                  </tr>
                </tbody>
              </NTable>
            </NCard>

            <NCard size="small" title="执行日志摘要" class="mb-4">
              <pre
                class="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-neutral-900 p-3 font-mono text-xs text-neutral-200"
                >{{ activeInstance.logSummary || '无日志摘要' }}</pre
              >
            </NCard>

            <NCard size="small" title="实际执行 SQL 快照">
              <pre
                class="max-h-96 overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-3 font-mono text-xs text-emerald-300"
                >{{ activeInstance.executedSql || '-- 无 SQL 快照' }}</pre
              >
            </NCard>
          </template>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 历史补数弹窗 -->
    <NModal
      v-model:show="backfillShow"
      preset="card"
      :title="`历史补数 / 指定区间重跑 · ${backfillTaskName}`"
      class="w-[480px]"
    >
      <NForm label-placement="left" label-width="100" size="small">
        <NFormItem label="起始水位">
          <NInput v-model:value="backfillForm.watermarkStart" :placeholder="backfillWatermarkStartPlaceholder" />
        </NFormItem>
        <NFormItem label="结束水位">
          <NInput v-model:value="backfillForm.watermarkEnd" placeholder="如：2026-01-31 23:59:59（可选）" />
        </NFormItem>
        <NFormItem label="覆盖分区名">
          <NInput v-model:value="backfillForm.partitionSpec" placeholder="如：p202601（分区覆盖模式可选）" />
        </NFormItem>
      </NForm>
      <NAlert v-if="backfillErrorMsg" type="error" :bordered="false" class="mt-2 text-xs">
        {{ backfillErrorMsg }}
      </NAlert>
      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="backfillShow = false">取消</NButton>
          <NButton
            v-if="canOpsControl"
            size="small"
            type="primary"
            :loading="backfillSubmitting"
            @click="submitBackfill"
          >
            立即执行补数
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 重置水位弹窗 -->
    <NModal
      v-model:show="wmModalShow"
      preset="card"
      :title="`重置增量水位 · ${wmTask?.taskName || ''}`"
      class="w-[460px]"
    >
      <div class="mb-3 text-xs text-neutral-500">
        当前增量列：{{ wmTask?.incrementalCol || '未配置' }} · 当前水位：{{ wmTask?.lastWatermarkValue || '空' }}
      </div>
      <NInput v-model:value="wmValue" placeholder="输入新的起始水位值（留空则重置为全量重新同步）" />
      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="wmModalShow = false">取消</NButton>
          <NButton
            v-if="canOpsControl"
            size="small"
            type="warning"
            :loading="wmSubmitting"
            @click="submitWatermarkReset"
          >
            确认重置
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
