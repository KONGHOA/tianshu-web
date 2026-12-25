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

defineOptions({ name: 'SyncScheduleDrawer' });

interface Props {
  show: boolean;
  dsId?: CommonType.IdType | null;
  dsName?: string;
  dsDisabled?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  dsId: null,
  dsName: '',
  dsDisabled: false
});

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'synced'): void;
}>();

const { hasAuth } = useAuth();

const visible = computed({
  get: () => props.show,
  set: val => emit('update:show', val)
});

const taskLoading = ref(false);
const savingTask = ref(false);
const triggering = ref(false);
const execLoading = ref(false);

const taskForm = ref<Api.Metadata.SyncTaskOperateParams>({
  dsId: '',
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
  { label: '全量同步（含下线检测与版本对比）', value: 'FULL' },
  { label: '仅同步新增表（极速跳过存量，适合 Hive/大库）', value: 'NEW_TABLES_ONLY' }
];

function stopPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function loadTask() {
  if (!props.dsId || !hasAuth('metadata:sync:schedule')) return;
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
  if (!props.dsId || !hasAuth('metadata:sync:execute')) return;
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
      if (hasRunning && pollTimer === null && props.show) {
        pollTimer = window.setInterval(async () => {
          if (!props.show) {
            stopPolling();
            return;
          }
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
  if (!props.dsId) return;
  if (props.dsDisabled) {
    window.$message?.warning('当前数据源已停用，请先启用后再修改或启用定时同步');
    return;
  }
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
  if (!props.dsId) return;
  if (props.dsDisabled) {
    window.$message?.warning('当前数据源已停用，请先前往数据源管理启用后再执行同步');
    return;
  }
  triggering.value = true;
  try {
    const { data, error } = await fetchTriggerMetadataSync({
      dsId: props.dsId,
      syncMode: taskForm.value.syncMode,
      collectStats: taskForm.value.collectStats === '1',
      async: true
    });
    if (!error && data) {
      if (data.status === 'FAILED') {
        window.$message?.error(data.errorMessage || '触发元数据同步失败');
      } else {
        window.$message?.success('已提交后台元数据同步任务，正在实时刷新进度');
      }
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
    width: 88,
    align: 'center',
    render: row => <DictTag size="small" value={row.status} dictCode="meta_sync_status" />
  },
  {
    key: 'triggerType',
    title: '方式',
    width: 72,
    align: 'center',
    render: row => (
      <NTag size="small" bordered={false} type={row.triggerType === 'MANUAL' ? 'primary' : 'info'}>
        {row.triggerType === 'MANUAL' ? '手动' : row.triggerType === 'SCHEDULE' ? '定时' : '集群'}
      </NTag>
    )
  },
  {
    key: 'syncMode',
    title: '同步模式',
    width: 112,
    align: 'center',
    render: row => <DictTag size="small" value={row.syncMode} dictCode="meta_sync_mode" />
  },
  {
    key: 'stats',
    title: '表处理统计（总 / 增 / 改 / 下线 / 跳过）',
    minWidth: 230,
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
    minWidth: 160,
    render: row => {
      if (!row.errorMessage && !row.failedTable) return <span class="text-slate-400">-</span>;
      const loc = [row.failedStage, row.failedSchema, row.failedTable].filter(Boolean).join(' / ');
      return (
        <NTooltip trigger="hover">
          {{
            trigger: () => (
              <span class="block max-w-190px truncate text-12px text-rose-500">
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
    width: 78,
    align: 'right',
    render: row => <span class="tabular-nums">{row.durationMs ? `${(row.durationMs / 1000).toFixed(2)}s` : '-'}</span>
  },
  {
    key: 'startTime',
    title: '开始时间',
    width: 154,
    render: row => row.startTime || row.createTime || '-'
  }
]);

watch(
  () => [props.show, props.dsId] as const,
  ([isOpen, id]) => {
    stopPolling();
    if (isOpen && id) {
      pageNum.value = 1;
      loadTask();
      loadExecutions();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  stopPolling();
});
</script>

<template>
  <NDrawer v-model:show="visible" :width="880" placement="right" display-directive="show">
    <NDrawerContent closable :native-scrollbar="false">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-10px pr-16px">
          <div class="flex flex-wrap items-center gap-8px">
            <span class="text-15px font-700">同步调度与流水</span>
            <NTag v-if="dsName" size="small" :bordered="false" type="primary">{{ dsName }}</NTag>
            <NTag v-if="dsDisabled" size="small" :bordered="false" type="warning">已停用</NTag>
            <NTag size="small" :bordered="false" type="info">
              {{ taskMeta?.schedulerMode === 'SNAILJOB' ? 'SnailJob 集群调度' : '内置调度 + Lock4j' }}
            </NTag>
          </div>
          <NTooltip v-if="hasAuth('metadata:sync:execute')" trigger="hover" :disabled="!dsDisabled">
            <template #trigger>
              <NButton
                size="small"
                type="primary"
                :disabled="dsDisabled"
                :loading="triggering"
                @click="handleTriggerNow"
              >
                立即执行一次同步
              </NButton>
            </template>
            数据源已停用，请先启用后再执行同步
          </NTooltip>
        </div>
      </template>

      <div class="flex flex-col gap-14px">
        <NAlert v-if="dsDisabled" type="warning" :bordered="false" size="small">
          当前数据源已停用，手动触发同步与定时调度保存均已禁用；恢复启用后将自动恢复已开启的定时同步任务。
        </NAlert>

        <!-- 定时同步策略配置 -->
        <NCard
          v-if="hasAuth('metadata:sync:schedule')"
          size="small"
          embedded
          :bordered="false"
          title="定时同步与每日数据量采集策略"
        >
          <NSpin :show="taskLoading">
            <NForm label-placement="left" label-width="108" size="small">
              <NGrid :cols="2" :x-gap="14" responsive="screen" item-responsive>
                <NGridItem span="2 m:1">
                  <NFormItem label="启用自动调度">
                    <NSwitch
                      :value="taskForm.enabled === '1'"
                      :disabled="!hasAuth('metadata:sync:schedule')"
                      @update:value="v => (taskForm.enabled = v ? '1' : '0')"
                    />
                    <span class="ml-8px text-12px text-slate-400">
                      {{ taskForm.enabled === '1' ? '已启用定时自动采集' : '当前已停用' }}
                    </span>
                  </NFormItem>
                </NGridItem>
                <NGridItem span="2 m:1">
                  <NFormItem label="同步模式">
                    <NSelect
                      v-model:value="taskForm.syncMode"
                      :options="syncModeOptions"
                      :disabled="!hasAuth('metadata:sync:schedule')"
                    />
                  </NFormItem>
                </NGridItem>
                <NGridItem span="2 m:1">
                  <NFormItem label="Cron 表达式">
                    <NInput
                      v-model:value="taskForm.cronExpr"
                      placeholder="6 位 Spring Cron，如 0 0 2 * * ?"
                      :disabled="!hasAuth('metadata:sync:schedule')"
                    />
                  </NFormItem>
                </NGridItem>
                <NGridItem span="2 m:1">
                  <NFormItem label="日统计快采">
                    <NSwitch
                      :value="taskForm.collectStats === '1'"
                      :disabled="!hasAuth('metadata:sync:schedule')"
                      @update:value="v => (taskForm.collectStats = v ? '1' : '0')"
                    />
                    <span class="ml-8px text-12px text-slate-400">同步落盘每日行数、容量与异常</span>
                  </NFormItem>
                </NGridItem>
              </NGrid>

              <div class="mb-10px flex flex-wrap items-center gap-6px pl-108px">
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

              <div class="flex flex-wrap items-center justify-between gap-8px pl-108px">
                <div class="text-12px text-slate-500 dark:text-slate-400">
                  <span v-if="taskMeta?.nextRunTime">下次触发：{{ taskMeta.nextRunTime }}</span>
                  <span v-else>下次触发：未启用调度</span>
                  <span v-if="taskMeta?.lastRunTime" class="ml-14px">上次执行：{{ taskMeta.lastRunTime }}</span>
                </div>
                <NButton
                  v-if="hasAuth('metadata:sync:schedule')"
                  size="small"
                  type="primary"
                  secondary
                  :disabled="dsDisabled"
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
        <NCard v-if="hasAuth('metadata:sync:execute')" size="small" embedded :bordered="false">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="text-14px font-600">同步执行流水与失败定位</span>
              <NButton text size="tiny" type="primary" :loading="execLoading" @click="loadExecutions()">
                刷新流水
              </NButton>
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
    </NDrawerContent>
  </NDrawer>
</template>
