<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { NButton, NPopconfirm, NSwitch, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteClassificationTask,
  fetchGetClassificationDrifts,
  fetchGetClassificationTasks,
  fetchHandleClassificationDrift,
  fetchRunClassificationTask,
  fetchSaveClassificationTask,
  fetchToggleClassificationTask
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'ScheduleDriftTab' });

interface Props {
  datasourceList: Api.Metadata.CatalogTreeNode[];
  refreshTick: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const { hasAuth } = useAuth();
const { options: driftTypeOptions } = useDict('gov_drift_type');

const canManage = computed(
  () => hasAuth('governance:classification:manage') || hasAuth('metadata:classification:scan')
);
const canHandleDrift = computed(
  () =>
    hasAuth('governance:classification:grade') ||
    hasAuth('governance:classification:manage') ||
    hasAuth('metadata:classification:review')
);

const RUN_STATUS_META: Record<string, { label: string; type: 'success' | 'error' | 'warning' | 'info' | 'default' }> = {
  SUCCESS: { label: '成功', type: 'success' },
  SKIPPED_NO_CHANGE: { label: '无变更跳过', type: 'info' },
  PARTIAL_SUCCESS: { label: '部分成功', type: 'warning' },
  RUNNING: { label: '执行中', type: 'info' },
  QUEUED: { label: '排队中', type: 'info' },
  FAILED: { label: '失败', type: 'error' },
  CANCELLED: { label: '已中止', type: 'warning' }
};

const dsOptions = computed(() =>
  props.datasourceList.map(ds => ({ label: ds.label, value: String(ds.id) }))
);

const cronPresets = [
  { label: '每日凌晨 3:00', value: '0 0 3 * * ?' },
  { label: '每周一凌晨 2:00', value: '0 0 2 ? * MON' },
  { label: '每 6 小时一次', value: '0 0 */6 * * ?' }
];

// ==================== 1. 定时巡检任务 ====================
const taskLoading = ref(false);
const tasks = ref<Api.GovernanceClassification.ClassificationTask[]>([]);
const taskModalVisible = ref(false);
const taskSaving = ref(false);
const taskForm = reactive<Api.GovernanceClassification.ClassificationTask>({
  taskId: null,
  taskName: '',
  dsId: null,
  scopeType: 'DATASOURCE',
  scanMode: 'SAMPLE',
  incrementalOnly: '1',
  sampleRowsLimit: 1000,
  cronExpr: '0 0 3 * * ?',
  autoGradeTable: '1',
  enabled: '1',
  remark: ''
});

async function loadTasks() {
  taskLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationTasks();
    if (!error && data) tasks.value = data;
  } finally {
    taskLoading.value = false;
  }
}

function openTaskModal(row?: Api.GovernanceClassification.ClassificationTask) {
  if (row) {
    Object.assign(taskForm, {
      ...row,
      taskId: row.taskId ? String(row.taskId) : null,
      dsId: row.dsId ? String(row.dsId) : null
    });
  } else {
    Object.assign(taskForm, {
      taskId: null,
      taskName: '',
      dsId: dsOptions.value[0]?.value || null,
      scopeType: 'DATASOURCE',
      scanMode: 'SAMPLE',
      incrementalOnly: '1',
      sampleRowsLimit: 1000,
      cronExpr: '0 0 3 * * ?',
      autoGradeTable: '1',
      enabled: '1',
      remark: ''
    });
  }
  taskModalVisible.value = true;
}

async function saveTask() {
  if (!taskForm.taskName.trim() || !taskForm.dsId) {
    window.$message?.warning('请填写任务名称并选择目标数据源');
    return;
  }
  taskSaving.value = true;
  try {
    const { error } = await fetchSaveClassificationTask({ ...taskForm });
    if (!error) {
      window.$message?.success('定时巡检任务已保存');
      taskModalVisible.value = false;
      await loadTasks();
      emit('changed');
    }
  } finally {
    taskSaving.value = false;
  }
}

async function runTaskNow(row: Api.GovernanceClassification.ClassificationTask) {
  if (!row.taskId) return;
  const { data, error } = await fetchRunClassificationTask(row.taskId);
  if (!error) {
    if (data?.status === 'SKIPPED_NO_CHANGE') {
      window.$message?.info(data.message || '暂无新增或变更资产表，跳过本次扫描');
    } else {
      window.$message?.success(`已触发巡检任务「${row.taskName}」后台执行`);
    }
    await loadTasks();
  }
}

const taskColumns = computed<DataTableColumns<Api.GovernanceClassification.ClassificationTask>>(() => [
  { key: 'taskName', title: '巡检任务名称', width: 200 },
  { key: 'dsName', title: '目标数据源', width: 150 },
  {
    key: 'mode',
    title: '巡检策略',
    width: 195,
    render: row => (
      <div class="flex flex-wrap gap-4px">
        <NTag size="tiny" bordered={false} type="info">
          {row.scanMode === 'META_ONLY' ? '零扫表语义' : `抽样 ${row.sampleRowsLimit} 行`}
        </NTag>
        <NTag size="tiny" bordered={false} type={row.incrementalOnly === '1' ? 'success' : 'warning'}>
          {row.incrementalOnly === '1' ? '增量变更表' : '全量表'}
        </NTag>
      </div>
    )
  },
  {
    key: 'cronExpr',
    title: '定时周期 / 下次执行',
    width: 185,
    render: row => (
      <div>
        <div class="text-12px font-mono">{row.cronExpr}</div>
        <div class="text-11px text-slate-400 tabular-nums">{row.nextRunTime || '未启用调度'}</div>
      </div>
    )
  },
  {
    key: 'lastRun',
    title: '最近执行与漂移',
    width: 180,
    render: row => {
      const st = row.lastRunStatus ? RUN_STATUS_META[row.lastRunStatus] : null;
      return (
        <div class="text-12px">
          <div class="flex items-center gap-6px">
            {st ? (
              <NTag size="tiny" bordered={false} type={st.type}>
                {st.label}
              </NTag>
            ) : (
              <span class="text-slate-500 dark:text-slate-400">{row.lastRunStatus || '尚未运行'}</span>
            )}
            {(row.lastDriftCount ?? 0) > 0 && <span class="text-rose-500 font-600">漂移 {row.lastDriftCount}</span>}
          </div>
          <div class="text-11px text-slate-500 tabular-nums dark:text-slate-400">{row.lastRunTime || '-'}</div>
        </div>
      );
    }
  },
  {
    key: 'enabled',
    title: '启用',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.enabled === '1'}
        disabled={!canManage.value}
        onUpdateValue={async v => {
          if (!row.taskId) return;
          const { error } = await fetchToggleClassificationTask(row.taskId, v ? '1' : '0');
          if (!error) {
            await loadTasks();
            emit('changed');
          }
        }}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 160,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="info" onClick={() => runTaskNow(row)}>
            立即巡检
          </NButton>
          <NButton text size="tiny" type="primary" onClick={() => openTaskModal(row)}>
            编辑
          </NButton>
          <NPopconfirm
            onPositiveClick={async () => {
              if (!row.taskId) return;
              const { error } = await fetchDeleteClassificationTask(row.taskId);
              if (!error) {
                await loadTasks();
                emit('changed');
              }
            }}
          >
            {{
              trigger: () => (
                <NButton text size="tiny" type="error">
                  删除
                </NButton>
              ),
              default: () => `确认删除定时巡检任务「${row.taskName}」？`
            }}
          </NPopconfirm>
        </div>
      ) : (
        '-'
      )
  }
]);

// ==================== 2. 敏感资产漂移监测告警 ====================
const driftLoading = ref(false);
const drifts = ref<Api.GovernanceClassification.ClassificationDrift[]>([]);
const driftTotal = ref(0);
const driftQuery = reactive({
  dsId: null as string | null,
  driftType: null as string | null,
  handleStatus: 'OPEN' as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 12
});

const handleStatusOptions = [
  { label: '待处置', value: 'OPEN' },
  { label: '已确认处置', value: 'RESOLVED' },
  { label: '已忽略', value: 'IGNORED' }
];

async function loadDrifts(resetPage = false) {
  if (resetPage) driftQuery.pageNum = 1;
  driftLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationDrifts({
      dsId: driftQuery.dsId || undefined,
      driftType: driftQuery.driftType || undefined,
      handleStatus: driftQuery.handleStatus || undefined,
      keyword: driftQuery.keyword.trim() || undefined,
      pageNum: driftQuery.pageNum,
      pageSize: driftQuery.pageSize
    });
    if (!error && data) {
      drifts.value = data.rows || [];
      driftTotal.value = Number(data.total || 0);
    }
  } finally {
    driftLoading.value = false;
  }
}

async function handleDrift(row: Api.GovernanceClassification.ClassificationDrift, status: 'RESOLVED' | 'IGNORED') {
  const { error } = await fetchHandleClassificationDrift(
    row.driftId,
    status,
    status === 'RESOLVED' ? '已核查并确认分类分级状态' : '业务确认无风险予以忽略'
  );
  if (!error) {
    window.$message?.success(status === 'RESOLVED' ? '漂移告警已标记处置完成' : '漂移告警已忽略');
    await loadDrifts();
    emit('changed');
  }
}

const driftColumns = computed<DataTableColumns<Api.GovernanceClassification.ClassificationDrift>>(() => [
  {
    key: 'driftType',
    title: '漂移类型 / 严重度',
    width: 175,
    render: row => (
      <div class="flex items-center gap-4px">
        <DictTag size="small" value={row.driftType} dictCode="gov_drift_type" />
        <NTag size="tiny" bordered={false} type={row.severity === 'HIGH' ? 'error' : 'warning'}>
          {row.severity === 'HIGH' ? '高' : '中'}
        </NTag>
      </div>
    )
  },
  {
    key: 'asset',
    title: '涉及资产',
    width: 210,
    render: row => (
      <div>
        <div class="text-13px font-600 font-mono">
          {row.tableName}
          {row.columnName ? `.${row.columnName}` : ''}
        </div>
        <div class="text-11px text-slate-400">{row.dsName || row.dsId}</div>
      </div>
    )
  },
  {
    key: 'change',
    title: '变更前后对比',
    width: 210,
    render: row => (
      <div class="flex items-center gap-6px text-12px">
        <span class="text-slate-400">{row.beforeValue || '无'}</span>
        <span>→</span>
        <span class="text-rose-600 font-500">{row.afterValue || '-'}</span>
      </div>
    )
  },
  { key: 'driftSummary', title: '告警详情摘要', minWidth: 240, ellipsis: { tooltip: true } },
  {
    key: 'handleStatus',
    title: '状态',
    width: 90,
    align: 'center',
    render: row => (
      <NTag
        size="small"
        bordered={false}
        type={row.handleStatus === 'OPEN' ? 'error' : row.handleStatus === 'RESOLVED' ? 'success' : 'default'}
      >
        {row.handleStatus === 'OPEN' ? '待处置' : row.handleStatus === 'RESOLVED' ? '已处置' : '已忽略'}
      </NTag>
    )
  },
  { key: 'createTime', title: '发现时间', width: 160 },
  {
    key: 'operate',
    title: '操作',
    width: 120,
    align: 'center',
    fixed: 'right',
    render: row =>
      row.handleStatus === 'OPEN' && canHandleDrift.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NPopconfirm onPositiveClick={() => handleDrift(row, 'RESOLVED')}>
            {{
              trigger: () => (
                <NButton text size="tiny" type="primary">
                  确认处置
                </NButton>
              ),
              default: () => '确认已核查并处置该敏感漂移告警？'
            }}
          </NPopconfirm>
          <NPopconfirm onPositiveClick={() => handleDrift(row, 'IGNORED')}>
            {{
              trigger: () => (
                <NButton text size="tiny" type="warning">
                  忽略
                </NButton>
              ),
              default: () => '确认忽略该漂移告警？忽略后不再计入待处置数。'
            }}
          </NPopconfirm>
        </div>
      ) : (
        <span class="text-slate-500 dark:text-slate-400">-</span>
      )
  }
]);

watch(
  () => props.refreshTick,
  () => {
    loadTasks();
    loadDrifts();
  }
);

onMounted(() => {
  loadTasks();
  loadDrifts();
});
</script>

<template>
  <div class="flex-col-stretch gap-14px">
    <!-- 上半区：定时巡检调度任务 -->
    <div class="flex-col-stretch gap-8px">
      <div class="flex items-center justify-between">
        <span class="text-14px font-600">分类分级定时巡检任务</span>
        <NButton v-if="canManage" size="small" type="primary" @click="openTaskModal()">+ 新建定时巡检</NButton>
      </div>
      <NDataTable
        size="small"
        striped
        :loading="taskLoading"
        :columns="taskColumns"
        :data="tasks"
        :row-key="r => String(r.taskId)"
        :scroll-x="1020"
      />
    </div>

    <!-- 下半区：敏感资产漂移监测告警 -->
    <div class="flex-col-stretch gap-8px">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <span class="text-14px font-600">敏感资产漂移监测告警</span>
        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="driftQuery.dsId"
            :options="dsOptions"
            size="small"
            clearable
            filterable
            placeholder="数据源"
            class="!w-150px"
            @update:value="() => loadDrifts(true)"
          />
          <NSelect
            v-model:value="driftQuery.driftType"
            :options="driftTypeOptions"
            size="small"
            clearable
            placeholder="漂移类型"
            class="!w-150px"
            @update:value="() => loadDrifts(true)"
          />
          <NSelect
            v-model:value="driftQuery.handleStatus"
            :options="handleStatusOptions"
            size="small"
            clearable
            placeholder="处置状态"
            class="!w-120px"
            @update:value="() => loadDrifts(true)"
          />
          <NInput
            v-model:value="driftQuery.keyword"
            size="small"
            clearable
            placeholder="搜索摘要关键词..."
            class="!w-180px"
            @keyup.enter="() => loadDrifts(true)"
          />
          <NButton size="small" @click="() => loadDrifts(true)">查询</NButton>
        </div>
      </div>

      <NDataTable
        size="small"
        striped
        :loading="driftLoading"
        :columns="driftColumns"
        :data="drifts"
        :row-key="r => String(r.driftId)"
        :scroll-x="1160"
      />
      <div class="flex justify-end">
        <NPagination
          v-model:page="driftQuery.pageNum"
          v-model:page-size="driftQuery.pageSize"
          :item-count="driftTotal"
          :page-sizes="[12, 24, 50]"
          show-size-picker
          size="small"
          @update:page="() => loadDrifts()"
          @update:page-size="() => loadDrifts(true)"
        />
      </div>
    </div>

    <!-- 定时巡检任务弹窗 -->
    <NModal v-model:show="taskModalVisible" preset="card" title="配置分类分级定时巡检任务" class="w-520px">
      <NForm label-placement="left" :label-width="115" size="small">
        <NFormItem label="巡检任务名称" required>
          <NInput v-model:value="taskForm.taskName" placeholder="如 核心业务库每日凌晨增量敏感巡检" />
        </NFormItem>
        <NFormItem label="目标数据源" required>
          <NSelect v-model:value="taskForm.dsId" :options="dsOptions" filterable />
        </NFormItem>
        <NFormItem label="扫描模式">
          <NRadioGroup v-model:value="taskForm.scanMode">
            <NRadioButton value="SAMPLE">智能抽样</NRadioButton>
            <NRadioButton value="META_ONLY">仅元数据零扫表</NRadioButton>
          </NRadioGroup>
        </NFormItem>
        <NFormItem v-if="taskForm.scanMode === 'SAMPLE'" label="单表抽样行数">
          <NInputNumber v-model:value="taskForm.sampleRowsLimit" :min="200" :max="20000" :step="500" class="w-full" />
        </NFormItem>
        <NFormItem label="增量巡检模式">
          <div class="flex items-center gap-8px">
            <NSwitch
              :value="taskForm.incrementalOnly === '1'"
              @update:value="v => (taskForm.incrementalOnly = v ? '1' : '0')"
            />
            <span class="text-12px text-slate-400">仅扫描上次巡检后新增或发生结构变更的表</span>
          </div>
        </NFormItem>
        <NFormItem label="自动表级定级">
          <div class="flex items-center gap-8px">
            <NSwitch
              :value="taskForm.autoGradeTable === '1'"
              @update:value="v => (taskForm.autoGradeTable = v ? '1' : '0')"
            />
            <span class="text-12px text-slate-400">巡检结束后自动执行表级定级与跃升比对</span>
          </div>
        </NFormItem>
        <NFormItem label="快捷周期选择">
          <div class="flex flex-wrap gap-6px">
            <NButton v-for="p in cronPresets" :key="p.value" size="tiny" secondary @click="taskForm.cronExpr = p.value">
              {{ p.label }}
            </NButton>
          </div>
        </NFormItem>
        <NFormItem label="定时表达式" required>
          <NInput v-model:value="taskForm.cronExpr" class="font-mono" placeholder="6位定时表达式，如 0 0 3 * * ?" />
        </NFormItem>
        <NFormItem label="备注">
          <NInput v-model:value="taskForm.remark" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="taskModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="taskSaving" @click="saveTask">保存任务</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
