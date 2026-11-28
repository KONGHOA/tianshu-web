<script setup lang="tsx">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchGetSyncExecutions,
  fetchGetSyncTask,
  fetchSaveSyncTask,
  fetchTriggerMetadataSync
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import DictTag from '@/components/custom/dict-tag.vue';
import { CRON_PRESETS } from '../utils';

defineOptions({ name: 'SyncScheduleTab' });

interface Props {
  dsId: CommonType.IdType;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'synced'): void;
}>();

const { hasAuth } = useAuth();

const taskLoading = ref(false);
const savingTask = ref(false);
const triggering = ref(false);
const execLoading = ref(false);

const taskForm = ref<Api.Metadata.SyncTaskOperateParams>({
  dsId: props.dsId,
  taskName: '',
  syncMode: 'FULL',
  cronExpr: '0 0 2 * * ?',
  collectStats: '1',
  enabled: '0',
  remark: ''
});
const taskMeta = ref<Api.Metadata.SyncTask | null>(null);

const execRows = ref<Api.Metadata.SyncExecution[]>([]);
const execTotal = ref(0);
const pageNum = ref(1);
const pageSize = ref(10);
let pollTimer: number | null = null;

const syncModeOptions = [
  { label: '全量同步（含下线检测与版本Diff）', value: 'FULL' },
  { label: '仅同步新增表（保护存量）', value: 'NEW_TABLES_ONLY' }
];

function stopPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function loadTask() {
  if (!props.dsId) return;
  taskLoading.value = true;
  try {
    const { data, error } = await fetchGetSyncTask(props.dsId);
    if (!error && data) {
      taskMeta.value = data;
      taskForm.value = {
        dsId: props.dsId,
        taskName: data.taskName,
        syncMode: data.syncMode || 'FULL',
        cronExpr: data.cronExpr || '0 0 2 * * ?',
        collectStats: data.collectStats || '1',
        enabled: data.enabled || '0',
        remark: data.remark || ''
      };
    }
  } finally {
    taskLoading.value = false;
  }
}

async function loadExecutions(silent = false) {
  if (!props.dsId) return;
  if (!silent) execLoading.value = true;
  try {
    const { data, error } = await fetchGetSyncExecutions({
      dsId: props.dsId,
      pageNum: pageNum.value,
      pageSize: pageSize.value
    });
    if (!error && data) {
      execRows.value = data.rows || [];
      execTotal.value = data.total || 0;
      const hasRunning = execRows.value.some(r => r.status === 'QUEUED' || r.status === 'RUNNING');
      if (hasRunning && pollTimer === null) {
        pollTimer = window.setInterval(async () => {
          await loadExecutions(true);
          const stillRunning = execRows.value.some(r => r.status === 'QUEUED' || r.status === 'RUNNING');
          if (!stillRunning) {
            stopPolling();
            await loadTask();
            emit('synced');
          }
        }, 2000);
      } else if (!hasRunning && pollTimer !== null) {
        stopPolling();
      }
    }
  } finally {
    if (!silent) execLoading.value = false;
  }
}

async function handleSaveTask() {
  savingTask.value = true;
  try {
    const { data, error } = await fetchSaveSyncTask({
      ...taskForm.value,
      dsId: props.dsId
    });
    if (!error && data) {
      taskMeta.value = data;
      window.$message?.success(
        data.enabled === '1' ? '定时同步已启用并注册至调度器' : '定时同步配置已保存（当前停用）'
      );
    }
  } finally {
    savingTask.value = false;
  }
}

async function handleTriggerNow() {
  triggering.value = true;
  try {
    const { data, error } = await fetchTriggerMetadataSync({
      dsId: props.dsId,
      syncMode: taskForm.value.syncMode,
      collectStats: taskForm.value.collectStats === '1',
      async: true
    });
    if (!error && data) {
      window.$message?.success('已提交后台元数据同步任务，正在实时刷新进度');
      pageNum.value = 1;
      await loadExecutions();
    }
  } finally {
    triggering.value = false;
  }
}

const execColumns = computed<DataTableColumns<Api.Metadata.SyncExecution>>(() => [
  {
    key: 'status',
    title: '状态',
    width: 94,
    align: 'center',
    render: row => <DictTag size="small" value={row.status} dictCode="meta_sync_status" />
  },
  {
    key: 'triggerType',
    title: '触发方式',
    width: 90,
    align: 'center',
    render: row => (
      <NTag size="small" bordered={false} type={row.triggerType === 'MANUAL' ? 'primary' : 'info'}>
        {row.triggerType === 'MANUAL' ? '手动' : row.triggerType === 'SCHEDULE' ? '定时' : '集群'}
      </NTag>
    )
  },
  {
    key: 'stats',
    title: '表处理统计（总 / 增 / 改 / 复活 / 下线 / 跳过）',
    minWidth: 260,
    render: row => (
      <div class="flex flex-wrap items-center gap-6px text-12px tabular-nums">
        <span>总 {row.totalTables ?? 0}</span>
        <span class="text-emerald-600 dark:text-emerald-400">+{row.addedTables ?? 0}</span>
        <span class="text-blue-500">~{row.updatedTables ?? 0}</span>
        {(row.reactivatedTables ?? 0) > 0 && <span class="text-purple-500">复活 {row.reactivatedTables}</span>}
        {(row.offlineTables ?? 0) > 0 && <span class="text-rose-500">下线 {row.offlineTables}</span>}
        <span class="text-slate-400">跳过 {row.skippedTables ?? 0}</span>
        {(row.breakingChanges ?? 0) > 0 && (
          <NTag size="tiny" bordered={false} type="error">
            破坏性 {row.breakingChanges}
          </NTag>
        )}
      </div>
    )
  },
  {
    key: 'failure',
    title: '失败定位',
    minWidth: 180,
    render: row => {
      if (!row.errorMessage && !row.failedTable) return <span class="text-slate-400">-</span>;
      const loc = [row.failedStage, row.failedSchema, row.failedTable].filter(Boolean).join(' / ');
      return (
        <NTooltip trigger="hover">
          {{
            trigger: () => (
              <span class="block max-w-220px truncate text-12px text-rose-500">
                {loc ? `[${loc}] ` : ''}
                {row.errorMessage}
              </span>
            ),
            default: () => (
              <div class="max-w-360px break-all text-12px">
                {loc && <div class="mb-4px font-600">位置：{loc}</div>}
                <div>{row.errorMessage}</div>
              </div>
            )
          }}
        </NTooltip>
      );
    }
  },
  {
    key: 'durationMs',
    title: '耗时',
    width: 84,
    align: 'right',
    render: row => <span class="tabular-nums">{row.durationMs ? `${(row.durationMs / 1000).toFixed(2)}s` : '-'}</span>
  },
  {
    key: 'startTime',
    title: '开始时间',
    width: 162,
    render: row => row.startTime || row.createTime || '-'
  }
]);

watch(
  () => props.dsId,
  () => {
    stopPolling();
    pageNum.value = 1;
    loadTask();
    loadExecutions();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  stopPolling();
});
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 定时同步调度配置卡 -->
    <NCard size="small" :bordered="false" class="card-wrapper">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex items-center gap-8px text-14px font-600">
            <span>定时同步与每日数据量采集调度</span>
            <NTag size="small" :bordered="false" type="info">
              引擎: {{ taskMeta?.schedulerMode === 'SNAILJOB' ? 'SnailJob 集群调度' : '内置 TaskScheduler + Lock4j' }}
            </NTag>
          </div>
          <div class="flex items-center gap-8px">
            <NButton
              v-if="hasAuth('metadata:sync:execute')"
              size="small"
              type="primary"
              :loading="triggering"
              @click="handleTriggerNow"
            >
              立即执行一次同步
            </NButton>
          </div>
        </div>
      </template>

      <NSpin :show="taskLoading">
        <NForm label-placement="left" label-width="115" size="small">
          <NGrid :cols="2" :x-gap="16" responsive="screen" item-responsive>
            <NGridItem span="2 l:1">
              <NFormItem label="启用自动调度">
                <NSwitch
                  :value="taskForm.enabled === '1'"
                  :disabled="!hasAuth('metadata:sync:schedule')"
                  @update:value="v => (taskForm.enabled = v ? '1' : '0')"
                />
                <span class="ml-10px text-12px text-slate-400">
                  {{ taskForm.enabled === '1' ? '已启用定时自动采集' : '当前已停用（可随时手动触发）' }}
                </span>
              </NFormItem>
            </NGridItem>
            <NGridItem span="2 l:1">
              <NFormItem label="同步模式">
                <NSelect
                  v-model:value="taskForm.syncMode"
                  :options="syncModeOptions"
                  :disabled="!hasAuth('metadata:sync:schedule')"
                />
              </NFormItem>
            </NGridItem>
            <NGridItem span="2 l:1">
              <NFormItem label="Cron 表达式">
                <NInput
                  v-model:value="taskForm.cronExpr"
                  placeholder="6 位 Spring Cron，如 0 0 2 * * ?"
                  :disabled="!hasAuth('metadata:sync:schedule')"
                />
              </NFormItem>
            </NGridItem>
            <NGridItem span="2 l:1">
              <NFormItem label="1-SQL 日统计快采">
                <NSwitch
                  :value="taskForm.collectStats === '1'"
                  :disabled="!hasAuth('metadata:sync:schedule')"
                  @update:value="v => (taskForm.collectStats = v ? '1' : '0')"
                />
                <span class="ml-10px text-12px text-slate-400">同步落盘单表与整库每日行数、容量与异常标记</span>
              </NFormItem>
            </NGridItem>
          </NGrid>

          <div class="mb-10px flex flex-wrap items-center gap-6px pl-115px">
            <span class="text-12px text-slate-400">快捷预设：</span>
            <NButton
              v-for="preset in CRON_PRESETS"
              :key="preset.cron"
              size="tiny"
              quaternary
              type="primary"
              :disabled="!hasAuth('metadata:sync:schedule')"
              @click="taskForm.cronExpr = preset.cron"
            >
              {{ preset.label }}
            </NButton>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-8px pl-115px">
            <div class="text-12px text-slate-500 dark:text-slate-400">
              <span v-if="taskMeta?.nextRunTime">下次预计触发：{{ taskMeta.nextRunTime }}</span>
              <span v-else>下次预计触发：未启用调度</span>
              <span v-if="taskMeta?.lastRunTime" class="ml-16px">上次执行：{{ taskMeta.lastRunTime }}</span>
            </div>
            <NButton
              v-if="hasAuth('metadata:sync:schedule')"
              size="small"
              type="primary"
              secondary
              :loading="savingTask"
              @click="handleSaveTask"
            >
              保存调度配置
            </NButton>
          </div>
        </NForm>
      </NSpin>
    </NCard>

    <!-- 同步执行流水表 -->
    <NCard size="small" :bordered="false" class="card-wrapper">
      <template #header>
        <div class="flex items-center justify-between">
          <span class="text-14px font-600">同步执行流水与失败定位</span>
          <NButton text size="tiny" type="primary" :loading="execLoading" @click="loadExecutions()">刷新流水</NButton>
        </div>
      </template>

      <NDataTable
        size="small"
        :loading="execLoading"
        :columns="execColumns"
        :data="execRows"
        :row-key="r => r.execId"
        :scroll-x="860"
      />

      <div class="mt-10px flex justify-end">
        <NPagination
          v-model:page="pageNum"
          v-model:page-size="pageSize"
          :item-count="execTotal"
          :page-sizes="[10, 20, 50]"
          show-size-picker
          size="small"
          @update:page="() => loadExecutions()"
          @update:page-size="
            () => {
              pageNum = 1;
              loadExecutions();
            }
          "
        />
      </div>
    </NCard>
  </div>
</template>
