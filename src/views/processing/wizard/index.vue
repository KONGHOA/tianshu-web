<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchGetProcTaskDetail, fetchSaveProcTaskDraft } from '@/service/api/processing';
import { fetchGetTableDetail } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import ProcStep1SourceAttr from './modules/step1-source-attr.vue';
import ProcStep2DataAlign from './modules/step2-data-align.vue';
import ProcStep3DorisDdl from './modules/step3-doris-ddl.vue';
import ProcStep4SqlSchedule from './modules/step4-sql-schedule.vue';
import ProcStep5PublishSummary from './modules/step5-publish-summary.vue';

defineOptions({ name: 'ProcessingWizardPage' });

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const canSave = computed(() => hasAuth('processing:task:add') || hasAuth('processing:task:edit'));

const wizardSteps = [
  { step: 1, title: '选表与属性', hint: '贴源表与表级标准属性' },
  { step: 2, title: '智能对标', hint: '数据元对标与清洗规则' },
  { step: 3, title: '建标准表', hint: 'Doris 模型校验与建表' },
  { step: 4, title: 'SQL 与调度', hint: '脚本编译、试跑与周期调度' },
  { step: 5, title: '体检发布', hint: '合规核验与版本上线' }
] as const;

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
  stdUpdateCycleCode: 'T',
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
        const rawTargetDb = (task.value.targetDbName || '').trim();
        ddlCfg.value.targetDbName =
          rawTargetDb && rawTargetDb.toLowerCase() !== 'default' && rawTargetDb.toLowerCase() !== 'internal'
            ? rawTargetDb
            : '';
        ddlCfg.value.targetTableName = task.value.targetTableName || '';
      }
      if (['default', 'internal'].includes((ddlCfg.value.targetDbName || '').trim().toLowerCase())) {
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
  // 仅当源表本身为 Doris 且库名有效时才默认复用，绝不将 MySQL/PG 源及 'default'/'internal' 占位库继承给目标 Doris
  if ((src.dsType || '').toLowerCase() === 'doris') {
    if (!ddlCfg.value.targetDsId) ddlCfg.value.targetDsId = src.dsId;
    const candidateDb = (src.dbName || '').trim();
    if (!ddlCfg.value.targetDbName && candidateDb && !['default', 'internal'].includes(candidateDb.toLowerCase())) {
      ddlCfg.value.targetDbName = candidateDb;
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

function handleJumpStep(targetStep: number) {
  if (targetStep < currentStep.value) {
    currentStep.value = targetStep;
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
    return;
  }
  const sourceTableId = route.query.sourceTableId;
  if (sourceTableId && typeof sourceTableId === 'string') {
    task.value.sourceTableId = sourceTableId;
  }
});
</script>

<template>
  <div class="flex flex-col gap-3.5 p-4">
    <!-- 顶部统一向导工具栏与紧凑步骤条 -->
    <header
      class="shrink-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <!-- 第一排：返回 · 任务标题与状态 · 操作组 -->
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 dark:border-neutral-800/80"
      >
        <div class="min-w-0 flex items-center gap-2.5">
          <NButton size="small" quaternary @click="router.push({ name: 'processing_tasks' })">
            <template #icon>
              <icon-carbon-arrow-left />
            </template>
            任务清单
          </NButton>
          <div class="h-4 w-px shrink-0 bg-slate-200 dark:bg-neutral-700" />
          <h1
            class="m-0 min-w-0 truncate text-[15px] text-slate-900 font-semibold tracking-tight dark:text-neutral-100"
            :title="task.taskName || '新建单表标准化任务'"
          >
            {{ task.taskName || '新建单表标准化任务' }}
          </h1>
          <span
            v-if="task.taskCode"
            class="hidden shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 font-mono sm:inline-block dark:bg-neutral-800 dark:text-neutral-400"
          >
            {{ task.taskCode }}
          </span>
          <span
            v-if="pendingApprovalCount > 0"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] text-amber-700 font-medium dark:bg-amber-950/60 dark:text-amber-300"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
            待审标准 {{ pendingApprovalCount }} 项
          </span>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <NButton v-if="canSave" size="small" quaternary :loading="saving" @click="saveDraft(false)">暂存草稿</NButton>
          <div v-if="canSave" class="h-4 w-px bg-slate-200 dark:bg-neutral-700" />
          <NButton size="small" secondary :disabled="currentStep <= 1" @click="handlePrevStep">上一步</NButton>
          <NButton
            v-if="currentStep < 5 && canSave"
            size="small"
            type="primary"
            :loading="saving"
            @click="handleNextStep"
          >
            保存并下一步
            <template #icon>
              <icon-carbon-arrow-right />
            </template>
          </NButton>
          <NButton v-else-if="currentStep < 5" size="small" secondary @click="currentStep++">
            下一步
            <template #icon>
              <icon-carbon-arrow-right />
            </template>
          </NButton>
        </div>
      </div>

      <!-- 第二排：轻量紧凑 5 步导航条（支持点击已过步骤回退） -->
      <nav
        aria-label="标准化向导步骤"
        class="flex items-center gap-1 overflow-x-auto bg-slate-50/55 px-4 py-2 dark:bg-neutral-900/40"
      >
        <template v-for="(item, idx) in wizardSteps" :key="item.step">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-2 rounded-lg border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  item.step === currentStep
                    ? 'cursor-default bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-slate-200/90 dark:bg-neutral-800 dark:text-neutral-100 dark:ring-neutral-700'
                    : item.step < currentStep
                      ? 'cursor-pointer bg-transparent text-slate-700 hover:bg-slate-200/60 dark:text-neutral-300 dark:hover:bg-neutral-800/70'
                      : 'cursor-default bg-transparent text-slate-400 dark:text-neutral-500'
                "
                :disabled="item.step > currentStep"
                @click="handleJumpStep(item.step)"
              >
                <span
                  class="h-4.5 w-4.5 inline-flex items-center justify-center rounded-full text-[11px] font-mono tabular-nums"
                  :class="
                    item.step < currentStep
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : item.step === currentStep
                        ? 'bg-primary text-white font-semibold'
                        : 'bg-slate-200/80 text-slate-500 dark:bg-neutral-800 dark:text-neutral-500'
                  "
                >
                  <icon-carbon-checkmark v-if="item.step < currentStep" class="text-12px" />
                  <template v-else>{{ item.step }}</template>
                </span>
                <span>{{ item.title }}</span>
              </button>
            </template>
            {{ item.hint }}{{ item.step < currentStep ? '（点击返回此步）' : '' }}
          </NTooltip>
          <icon-carbon-chevron-right
            v-if="idx < wizardSteps.length - 1"
            class="shrink-0 text-13px text-slate-300 dark:text-neutral-700"
          />
        </template>
      </nav>

      <!-- 数据源异常提示条（仅异常时出现） -->
      <div
        v-if="sourceDsDeleted || targetDsDeleted"
        class="flex flex-col gap-2 border-t border-rose-100 bg-rose-50/50 px-4 py-2.5 dark:border-rose-900/40 dark:bg-rose-950/20"
      >
        <div v-if="sourceDsDeleted" class="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            <strong>源数据源已删除：</strong>
            {{ sourceDsStatusMsg }}
          </span>
        </div>
        <div v-if="targetDsDeleted" class="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            <strong>目标数据源已删除：</strong>
            {{ targetDsStatusMsg }}
          </span>
        </div>
      </div>
    </header>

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
        @go-step="step => (currentStep = step)"
      />
    </NSpin>
  </div>
</template>
