<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchGetProcTaskDetail, fetchSaveProcTaskDraft } from '@/service/api/processing';
import { fetchGetTableDetail } from '@/service/api/metadata';
import ProcStep1SourceAttr from './modules/step1-source-attr.vue';
import ProcStep2DataAlign from './modules/step2-data-align.vue';
import ProcStep3DorisDdl from './modules/step3-doris-ddl.vue';
import ProcStep4SqlSchedule from './modules/step4-sql-schedule.vue';
import ProcStep5PublishSummary from './modules/step5-publish-summary.vue';

defineOptions({ name: 'ProcessingWizardPage' });

const route = useRoute();
const router = useRouter();

const currentStep = ref(1);
const loading = ref(false);
const saving = ref(false);
const lastDryRun = ref<Api.Processing.DryRunResult | null>(null);
const sourceDsDeleted = ref(false);
const targetDsDeleted = ref(false);
const sourceDsStatusMsg = ref('');
const targetDsStatusMsg = ref('');

const task = ref<Api.Processing.ProcTask>({
  taskName: '',
  processMode: 'OFFLINE',
  engineType: 'DORIS_ELT',
  sourceTableId: null,
  stdOrgLayerCode: 'DWD',
  stdShareType: 'CONDITIONAL',
  stdRetentionPeriod: 'PERMANENT',
  stdUpdateCycleCode: 'DAILY',
  includePublicCols: '1',
  includeDualTrackCols: '1',
  writeMode: 'PARTITION_OVERWRITE',
  dedupEnabled: '0',
  dirtyCircuitThreshold: 5,
  maxErrorRowsPerBatch: 5000,
  customSqlOverride: '0',
  triggerMode: 'CRON',
  cronExpr: '0 0 2 * * ?',
  retryTimes: 1,
  timeoutMinutes: 60,
  missedFirePolicy: 'RUN_LATEST',
  currentStep: 1,
  status: 'DRAFT'
});

const columns = ref<Api.Processing.ProcTaskColumn[]>([]);

const ddlCfg = ref<Api.Processing.ProcTaskTargetDdl>({
  dialect: 'doris',
  tableModel: 'UNIQUE',
  enableMow: '1',
  keyColumnsJson: ['zjlid'],
  bucketColumnsJson: ['zjlid'],
  bucketNum: 0,
  replicationNum: 1,
  partitionConfigJson: { enabled: false },
  indexConfigJson: []
});

const pendingApprovalCount = computed(
  () =>
    columns.value.filter(
      c => c.included !== '0' && c.isPublicCol !== '1' && c.stdApprovalStatus && c.stdApprovalStatus !== 'APPROVED'
    ).length
);

async function loadExistingTask(taskId: CommonType.IdType) {
  loading.value = true;
  try {
    const res = await fetchGetProcTaskDetail(taskId);
    if (!res.error && res.data) {
      task.value = { ...task.value, ...res.data.task };
      columns.value = res.data.columns || [];
      sourceDsDeleted.value = Boolean(res.data.sourceDsDeleted);
      targetDsDeleted.value = Boolean(res.data.targetDsDeleted);
      sourceDsStatusMsg.value = res.data.sourceDsStatusMsg || '';
      targetDsStatusMsg.value = res.data.targetDsStatusMsg || '';
      if (res.data.latestDdl) {
        ddlCfg.value = { ...ddlCfg.value, ...res.data.latestDdl };
      } else {
        ddlCfg.value.targetDsId = task.value.targetDsId ?? null;
        ddlCfg.value.targetDbName =
          task.value.targetDbName && task.value.targetDbName !== 'default' ? task.value.targetDbName : '';
        ddlCfg.value.targetTableName = task.value.targetTableName || '';
      }
      if (ddlCfg.value.targetDbName === 'default') {
        ddlCfg.value.targetDbName = '';
      }
      currentStep.value = Math.max(1, Math.min(5, Number(task.value.currentStep || 1)));
    }
  } finally {
    loading.value = false;
  }
}

async function handleSourceSelected(src: Api.Processing.SelectableSourceTable) {
  sourceDsDeleted.value = false;
  sourceDsStatusMsg.value = '';
  // 切换源表时自动拉取源表列初始化对标清单
  const detailRes = await fetchGetTableDetail(src.tableId);
  if (!detailRes.error && detailRes.data?.columns?.length) {
    columns.value = detailRes.data.columns.map((c, idx) => ({
      sourceColumnId: c.columnId,
      sourceColName: c.columnName,
      sourceColComment: c.displayComment || c.businessComment || c.sourceComment || '',
      sourceDataType: c.dataType || 'VARCHAR',
      sourceDataLength: c.dataLength ?? null,
      included: '1',
      isPublicCol: '0',
      isDerivedNameCol: '0',
      dqIdsJson: [],
      dqNamesJson: [],
      stdApprovalStatus: 'APPROVED',
      cleanRulesJson: [],
      keepRawCompanion: '0',
      targetColName: c.columnName.toLowerCase(),
      targetColComment: c.displayComment || c.businessComment || c.sourceComment || '',
      targetDataType: mapSourceTypeToDoris(c.dataType, c.dataLength),
      targetNullable: c.isNullable === '0' ? '0' : '1',
      sortOrder: idx + 1
    }));
  }
  // 仅当源表本身为 Doris 且库名有效时才默认复用，绝不将 MySQL/PG 源及 'default' 占位库继承给目标 Doris
  if ((src.dsType || '').toLowerCase() === 'doris') {
    if (!ddlCfg.value.targetDsId) ddlCfg.value.targetDsId = src.dsId;
    if (!ddlCfg.value.targetDbName && src.dbName && src.dbName !== 'default') {
      ddlCfg.value.targetDbName = src.dbName;
    }
  }
  if (!ddlCfg.value.targetTableName)
    ddlCfg.value.targetTableName = task.value.targetTableName || `dwd_std_${src.tableName}`;
}

function mapSourceTypeToDoris(srcType?: string, len?: number | null): string {
  const t = (srcType || '').toUpperCase();
  if (t.includes('BIGINT') || t.includes('INT8')) return 'BIGINT';
  if (t.includes('INT')) return 'INT';
  if (t.includes('DEC') || t.includes('NUM')) return 'DECIMAL(18,4)';
  if (t.includes('TIMESTAMP') || t.includes('DATETIME')) return 'DATETIME';
  if (t === 'DATE') return 'DATE';
  const safeLen = len && len > 0 ? Math.min(2048, Math.max(64, len * 3)) : 128;
  return `VARCHAR(${safeLen})`;
}

async function saveDraft(silent = false): Promise<boolean> {
  if (!task.value.sourceTableId) {
    window.$message?.warning('请先在第 1 步选择贴源数据表');
    return false;
  }
  if (!task.value.taskName?.trim()) {
    window.$message?.warning('请填写数据处理任务名称');
    return false;
  }
  saving.value = true;
  try {
    task.value.currentStep = currentStep.value;
    task.value.targetDsId = ddlCfg.value.targetDsId ?? task.value.targetDsId;
    task.value.targetDbName = ddlCfg.value.targetDbName || task.value.targetDbName;
    task.value.targetTableName = ddlCfg.value.targetTableName || task.value.targetTableName;
    const hasTargetDdlReady = Boolean(
      ddlCfg.value.targetDsId && ddlCfg.value.targetDbName?.trim() && ddlCfg.value.targetTableName?.trim()
    );
    const res = await fetchSaveProcTaskDraft({
      task: task.value,
      columns: columns.value,
      targetDdl: hasTargetDdlReady ? ddlCfg.value : undefined,
      syncMetaTableGovernance: true
    });
    if (!res.error && res.data) {
      task.value = { ...task.value, ...res.data.task };
      if (res.data.columns?.length) columns.value = res.data.columns;
      if (res.data.latestDdl) ddlCfg.value = { ...ddlCfg.value, ...res.data.latestDdl };
      if (!route.query.taskId && task.value.taskId) {
        router.replace({ name: 'processing_wizard', query: { taskId: String(task.value.taskId) } });
      }
      if (!silent) {
        window.$message?.success(
          pendingApprovalCount.value > 0
            ? '草稿已暂存（含待管理员审批项，审批通过后将自动回填解锁）'
            : '数据处理任务草稿已保存'
        );
      }
      return true;
    }
    return false;
  } finally {
    saving.value = false;
  }
}

async function handleNextStep() {
  if (currentStep.value === 1) {
    if (!task.value.sourceTableId) {
      window.$message?.warning('请先选择一张待加工的贴源表');
      return;
    }
    if (!task.value.taskName?.trim() || !task.value.stdDisplayName?.trim()) {
      window.$message?.warning('请填写任务名称和标准表业务中文名');
      return;
    }
  }
  if (currentStep.value === 2) {
    const includedBizCols = columns.value.filter(c => c.included !== '0' && c.isPublicCol !== '1');
    if (includedBizCols.length === 0) {
      window.$message?.warning('请至少勾选保留 1 个参与标准化的源字段后再进入下一步');
      return;
    }
    const unalignedCols = includedBizCols.filter(
      c => c.deId == null || (c.stdApprovalStatus && c.stdApprovalStatus !== 'APPROVED')
    );
    if (unalignedCols.length > 0) {
      await saveDraft(true);
      const previewNames = unalignedCols
        .slice(0, 4)
        .map(c => c.sourceColName)
        .join('、');
      const more = unalignedCols.length > 4 ? ` 等 ${unalignedCols.length} 列` : '';
      window.$message?.warning(
        `仍有 ${unalignedCols.length} 个勾选「入标」的字段未完成有效数据元对标（${previewNames}${more}），必须全部标准化（或取消左侧「入标」剔除）后才可进入第 3 步；当前配置已为您自动暂存草稿。`
      );
      return;
    }
  }
  const ok = await saveDraft(true);
  if (!ok) return;
  if (currentStep.value < 5) {
    currentStep.value += 1;
  }
}

function handlePrevStep() {
  if (currentStep.value > 1) {
    currentStep.value -= 1;
  }
}

function handleDdlExecuted(result: Api.Processing.ProcTaskTargetDdl) {
  ddlCfg.value = { ...ddlCfg.value, ...result };
  task.value.targetDsId = result.targetDsId ?? task.value.targetDsId;
  task.value.targetDbName = result.targetDbName || task.value.targetDbName;
  task.value.targetTableName = result.targetTableName || task.value.targetTableName;
}

async function handlePublished() {
  if (task.value.taskId) {
    await loadExistingTask(task.value.taskId);
  }
}

onMounted(() => {
  const id = route.query.taskId;
  if (id && typeof id === 'string') {
    loadExistingTask(id);
  }
});
</script>

<template>
  <div class="flex flex-col gap-4 p-4">
    <!-- 顶部向导步骤条与操作栏 -->
    <NCard size="small" :bordered="true" class="rounded-lg">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <NButton size="small" quaternary @click="router.push({ name: 'processing_tasks' })">← 返回任务列表</NButton>
          <span class="text-base font-semibold">{{ task.taskName || '新建数据处理任务向导' }}</span>
          <NTag v-if="task.taskCode" size="small" :bordered="false">{{ task.taskCode }}</NTag>
          <NTag v-if="pendingApprovalCount > 0" size="small" type="warning" :bordered="false">
            ⏳ {{ pendingApprovalCount }} 项新标准待审批
          </NTag>
        </div>
        <NSpace>
          <NButton size="small" secondary :loading="saving" @click="saveDraft(false)">暂存草稿</NButton>
          <NButton size="small" :disabled="currentStep <= 1" @click="handlePrevStep">上一步</NButton>
          <NButton v-if="currentStep < 5" size="small" type="primary" :loading="saving" @click="handleNextStep">
            保存并下一步
          </NButton>
        </NSpace>
      </div>

      <NSteps :current="currentStep" size="small">
        <NStep title="选表与标准属性" description="选取贴源表并完善表级警务属性" />
        <NStep title="智能数据对标" description="语义推荐、共识防冲突与探查辅助" />
        <NStep title="可视化建标准表" description="Doris 模型约束校验与一键建表" />
        <NStep title="清洗 SQL 与调度" description="自动生成脚本、20 条试跑与 Cron" />
        <NStep title="体检与发布上线" description="门禁核验、版本固化与血缘回写" />
      </NSteps>

      <NAlert v-if="sourceDsDeleted" type="error" title="绑定的源数据源已被删除" class="mt-3">
        <div class="text-xs">{{ sourceDsStatusMsg }}</div>
      </NAlert>
      <NAlert v-if="targetDsDeleted" type="error" title="绑定的目标数据源已被删除" class="mt-3">
        <div class="text-xs">{{ targetDsStatusMsg }}</div>
      </NAlert>
    </NCard>

    <!-- 步骤主体 -->
    <NSpin :show="loading">
      <ProcStep1SourceAttr v-if="currentStep === 1" v-model:task="task" @source-selected="handleSourceSelected" />
      <ProcStep2DataAlign
        v-else-if="currentStep === 2"
        v-model:columns="columns"
        :task="task"
        @request-save-draft="saveDraft(true)"
      />
      <ProcStep3DorisDdl
        v-else-if="currentStep === 3"
        v-model:ddl-cfg="ddlCfg"
        :task="task"
        :columns="columns"
        :pending-approval-count="pendingApprovalCount"
        @ddl-executed="handleDdlExecuted"
      />
      <ProcStep4SqlSchedule
        v-else-if="currentStep === 4"
        v-model:task="task"
        :columns="columns"
        @dry-run-done="res => (lastDryRun = res)"
      />
      <ProcStep5PublishSummary
        v-else
        :task="task"
        :columns="columns"
        :ddl-cfg="ddlCfg"
        :pending-approval-count="pendingApprovalCount"
        :last-dry-run="lastDryRun"
        @published="handlePublished"
      />
    </NSpin>
  </div>
</template>
