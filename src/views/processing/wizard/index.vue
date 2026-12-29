<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchGetProcTaskDetail, fetchSaveProcTaskDraft } from '@/service/api/processing';
import { fetchGetTableDetail } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { formatScheduleSummary } from '../utils/proc-copy';
import '../styles/processing-studio.css';
import ProcStep1SourceAttr from './modules/step1-source-attr.vue';
import ProcStep2DataAlign from './modules/step2-data-align.vue';
import ProcStep3DorisDdl from './modules/step3-doris-ddl.vue';
import ProcStep4SqlSchedule from './modules/step4-sql-schedule.vue';
import ProcStep5PublishSummary from './modules/step5-publish-summary.vue';

defineOptions({ name: 'ProcessingWizardPage' });

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const canSave = computed(() => hasAuth('processing:task:add') || hasAuth('processing:task:edit'));
let priorSiderCollapse: boolean | null = null;

const wizardSteps = [
  { step: 1, title: '来源表与属性', shortTitle: '源表', hint: '选择来源表与表级目录属性' },
  { step: 2, title: '数据元对标', shortTitle: '对标', hint: '标准数据项对标与清洗规则' },
  { step: 3, title: '建标准表', shortTitle: '建表', hint: '目标标准表建模与建表校验' },
  { step: 4, title: '处理与调度', shortTitle: '调度', hint: '脚本生成、抽样试运行与定时调度' },
  { step: 5, title: '核验发布', shortTitle: '发布', hint: '标准化核验与正式版本发布' }
] as const;

const currentStep = ref(1);
const loading = ref(false);
const saving = ref(false);
const lastSavedAt = ref('');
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
  stdOrgLayerCode: 'RESOURCE',
  stdShareType: 'CONDITIONAL',
  stdRetentionPeriod: 'PERMANENT',
  stdUpdateCycleCode: 'T',
  includePublicCols: '1',
  includeDualTrackCols: '1',
  writeMode: 'PARTITION_OVERWRITE',
  dedupEnabled: '0',
  dirtyCircuitThreshold: 20,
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

const includedBizCols = computed(() => columns.value.filter(c => c.included !== '0' && c.isPublicCol !== '1'));

const pendingApprovalCount = computed(
  () => includedBizCols.value.filter(c => c.stdApprovalStatus && c.stdApprovalStatus !== 'APPROVED').length
);

const alignedBizCount = computed(
  () =>
    includedBizCols.value.filter(c => c.deId != null && (!c.stdApprovalStatus || c.stdApprovalStatus === 'APPROVED'))
      .length
);

const unalignedBizCount = computed(() => Math.max(0, includedBizCols.value.length - alignedBizCount.value));

/** 顶栏底缘 2px 细进度线百分比（仅 Step 2 展示，零独立高度占用） */
const alignProgressPct = computed(() => {
  const total = includedBizCols.value.length;
  if (!total) return 0;
  return Math.round((alignedBizCount.value / total) * 100);
});

const isStageUnlocked = (step: number) => {
  if (step === 1) return true;
  if (task.value.taskId) return true;
  return Boolean(task.value.sourceTableId);
};

function getStageStatus(step: number): 'done' | 'warn' | 'idle' {
  if (step === 1) {
    if (!task.value.sourceTableId || !task.value.taskName?.trim() || !task.value.stdDisplayName?.trim()) return 'idle';
    return 'done';
  }
  if (step === 2) {
    if (!includedBizCols.value.length) return 'idle';
    if (pendingApprovalCount.value > 0 || unalignedBizCount.value > 0) return 'warn';
    return 'done';
  }
  if (step === 3) {
    return ddlCfg.value.executeStatus === 'SUCCESS' || ddlCfg.value.executeStatus === 'ALTERED' ? 'done' : 'idle';
  }
  if (step === 4) {
    return lastDryRun.value?.success ? 'done' : task.value.taskId ? 'idle' : 'idle';
  }
  return (task.value.currentVersion ?? 0) > 0 ? 'done' : 'idle';
}

function getStageMeta(step: number): string {
  if (step === 1) return task.value.sourceTableName || '待选择来源表';
  if (step === 2) {
    if (!includedBizCols.value.length) return '待拉取源表字段';
    if (pendingApprovalCount.value > 0) return `${pendingApprovalCount.value} 项新标准待审`;
    if (unalignedBizCount.value > 0)
      return `${alignedBizCount.value}/${includedBizCols.value.length} · ${unalignedBizCount.value} 待对标`;
    return `${alignedBizCount.value}/${includedBizCols.value.length} 全部完成`;
  }
  if (step === 3) {
    const ready = ddlCfg.value.executeStatus === 'SUCCESS' || ddlCfg.value.executeStatus === 'ALTERED';
    return ready ? ddlCfg.value.targetTableName || '标准表已就绪' : '待创建标准表';
  }
  if (step === 4) {
    return `${formatScheduleSummary(task.value)}${lastDryRun.value?.success ? ' · 已试运行' : ''}`;
  }
  return (task.value.currentVersion ?? 0) > 0 ? `v${task.value.currentVersion} 已发布` : '待标准化核验';
}

/** 顶栏实时核验状态徽章（健康态低调中性，异常/阻塞态才亮起琥珀或警示红） */
const complianceSeal = computed(() => {
  if (sourceDsDeleted.value || targetDsDeleted.value) {
    return { tone: 'is-err', label: '数据源异常', targetStep: 1 };
  }
  if (pendingApprovalCount.value > 0) {
    return { tone: 'is-warn', label: `新标准待审 ${pendingApprovalCount.value}`, targetStep: 2 };
  }
  if (includedBizCols.value.length > 0 && unalignedBizCount.value > 0) {
    return { tone: 'is-warn', label: `待对标 ${unalignedBizCount.value} 列`, targetStep: 2 };
  }
  if (
    (ddlCfg.value.executeStatus === 'SUCCESS' || ddlCfg.value.executeStatus === 'ALTERED') &&
    alignedBizCount.value === includedBizCols.value.length &&
    includedBizCols.value.length > 0
  ) {
    return { tone: 'is-ok', label: '核验就绪', targetStep: 5 };
  }
  return { tone: '', label: '配置中', targetStep: 5 };
});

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
      targetDataType: mapSourceTypeToStandard(c.dataType, c.dataLength),
      targetNullable: c.isNullable === '0' ? '0' : '1',
      sortOrder: idx + 1
    }));
  }
  if ((src.dsType || '').toLowerCase() === 'doris') {
    if (!ddlCfg.value.targetDsId) ddlCfg.value.targetDsId = src.dsId;
    const candidateDb = (src.dbName || '').trim();
    if (!ddlCfg.value.targetDbName && candidateDb && !['default', 'internal'].includes(candidateDb.toLowerCase())) {
      ddlCfg.value.targetDbName = candidateDb;
    }
  }
  if (!ddlCfg.value.targetTableName) {
    ddlCfg.value.targetTableName = task.value.targetTableName || `dwd_std_${src.tableName}`;
  }
}

function mapSourceTypeToStandard(srcType?: string, len?: number | null): string {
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
    window.$message?.warning('请先在第 1 步选择来源表');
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
      const now = new Date();
      lastSavedAt.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (!route.query.taskId && task.value.taskId) {
        router.replace({ name: 'processing_wizard', query: { taskId: String(task.value.taskId) } });
      }
      if (!silent) {
        window.$message?.success(
          pendingApprovalCount.value > 0
            ? '草稿已暂存（含新标准待审项，审批通过后将自动生效）'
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
      window.$message?.warning('请先选择一张待处理的来源表');
      return;
    }
    if (!task.value.taskName?.trim() || !task.value.stdDisplayName?.trim()) {
      window.$message?.warning('请填写任务名称和标准表业务中文名');
      return;
    }
  }
  if (currentStep.value === 2) {
    if (includedBizCols.value.length === 0) {
      window.$message?.warning('请至少保留 1 个参与标准化的源字段后再进入下一步');
      return;
    }
    const unalignedCols = includedBizCols.value.filter(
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
        `仍有 ${unalignedCols.length} 个参与标准化的字段未完成有效数据元对标（${previewNames}${more}），请先完成对标或设为「不对标」后再进入第 3 步；当前配置已为您自动暂存草稿。`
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

/** 支持已保存任务或已选源表后自由跳转任意阶段查看（建表/发布硬门禁在执行态独立拦截） */
async function handleJumpStep(targetStep: number) {
  if (targetStep === currentStep.value || !isStageUnlocked(targetStep)) return;
  if (
    currentStep.value === 1 &&
    targetStep > 1 &&
    canSave.value &&
    task.value.sourceTableId &&
    task.value.taskName?.trim()
  ) {
    await saveDraft(true);
  }
  currentStep.value = targetStep;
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

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (canSave.value && !saving.value) {
      saveDraft(false);
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  // 进入多步向导自动收窄平台左侧导航至 64px 图标条，释放 +146px 专注视野，离开时恢复原状
  if (!appStore.isMobile && !appStore.siderCollapse) {
    priorSiderCollapse = false;
    appStore.setSiderCollapse(true);
  }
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

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  if (priorSiderCollapse === false && appStore.siderCollapse) {
    appStore.setSiderCollapse(false);
  }
});
</script>

<template>
  <div
    class="proc-studio-scope flex h-full min-h-0 flex-col overflow-hidden bg-[var(--proc-bg-canvas)]"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 52px 纯净导航顶栏（标题 + 居中 5 步胶囊 + 状态暂存，操作按钮自然归位至固定底栏） -->
    <header
      class="relative flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-4 xl:px-6"
    >
      <!-- 左侧：返回 · 专注宽屏切换 · 完整任务标题 · 源表→目标表微链路 -->
      <div class="min-w-0 flex flex-1 items-center gap-1.5">
        <NTooltip trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="proc-ghost-btn is-icon"
              aria-label="返回数据处理任务清单"
              @click="router.push({ name: 'processing_tasks' })"
            >
              <icon-carbon-arrow-left class="text-15px" />
            </button>
          </template>
          返回任务清单
        </NTooltip>

        <NTooltip trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="proc-ghost-btn is-icon"
              :class="{ 'is-active': appStore.siderCollapse }"
              aria-label="切换专注宽屏视野"
              @click="appStore.toggleSiderCollapse()"
            >
              <icon-carbon-side-panel-close v-if="!appStore.siderCollapse" class="text-15px" />
              <icon-carbon-side-panel-open v-else class="text-15px" />
            </button>
          </template>
          {{ appStore.siderCollapse ? '展开平台左侧菜单' : '收起平台左侧菜单进入专注宽屏' }}
        </NTooltip>

        <span class="mx-0.5 h-4 w-px shrink-0 bg-[var(--proc-border-strong)]" />

        <NTooltip trigger="hover">
          <template #trigger>
            <h1 class="m-0 min-w-0 truncate text-[14.5px] font-semibold tracking-tight proc-ink-1">
              {{ task.taskName || '新建单表标准化任务' }}
            </h1>
          </template>
          <div class="space-y-0.5 text-xs">
            <div class="font-semibold">{{ task.taskName || '新建单表标准化任务' }}</div>
            <div v-if="task.taskCode" class="font-mono opacity-80">任务编码：{{ task.taskCode }}</div>
            <div v-if="task.sourceTableName" class="font-mono opacity-80">来源表：{{ task.sourceTableName }}</div>
            <div v-if="ddlCfg.targetTableName" class="font-mono opacity-80">
              目标标准表：{{ ddlCfg.targetTableName }}
            </div>
            <div v-if="lastSavedAt" class="opacity-80">上次暂存：{{ lastSavedAt }}</div>
          </div>
        </NTooltip>

        <span
          v-if="task.sourceTableName"
          class="hidden max-w-[260px] shrink-0 items-center gap-1 rounded-full border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-2.5 py-0.5 font-mono text-[11px] proc-ink-3 2xl:inline-flex"
          :title="`${task.sourceTableName}${ddlCfg.targetTableName ? ` → ${ddlCfg.targetTableName}` : ''}`"
        >
          <span class="truncate">{{ task.sourceTableName }}</span>
          <template v-if="ddlCfg.targetTableName">
            <span class="opacity-60">→</span>
            <span class="truncate proc-ink-2">{{ ddlCfg.targetTableName }}</span>
          </template>
        </span>
      </div>

      <!-- 中部：居中一体化 5 步胶囊导航（底栏分流动作后，5 步完整标题舒展呈现） -->
      <nav aria-label="标准化阶段切换" class="proc-step-track shrink-0">
        <NTooltip v-for="item in wizardSteps" :key="item.step" trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="proc-step-pill"
              :class="{ 'is-active': item.step === currentStep }"
              :disabled="!isStageUnlocked(item.step)"
              @click="handleJumpStep(item.step)"
            >
              <span
                class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold proc-tabular"
                :class="
                  item.step === currentStep
                    ? 'bg-[#1d4ed8] text-white dark:bg-[#2563eb]'
                    : getStageStatus(item.step) === 'done'
                      ? 'bg-[var(--proc-ok-soft)] text-[var(--proc-ok)]'
                      : getStageStatus(item.step) === 'warn'
                        ? 'bg-[var(--proc-warn-soft)] text-[var(--proc-warn)]'
                        : 'bg-[var(--proc-bg-hover)] proc-ink-3'
                "
              >
                <icon-carbon-checkmark
                  v-if="getStageStatus(item.step) === 'done' && item.step !== currentStep"
                  class="text-10px"
                />
                <template v-else>{{ item.step }}</template>
              </span>
              <span class="hidden lg:inline">{{ item.title }}</span>
              <span class="lg:hidden">{{ item.shortTitle }}</span>
            </button>
          </template>
          <div class="space-y-0.5 text-xs">
            <div class="font-semibold">{{ item.step }}. {{ item.title }}</div>
            <div class="opacity-85">{{ getStageMeta(item.step) }}</div>
          </div>
        </NTooltip>
      </nav>

      <!-- 右侧：轻量核验印章与暂存状态 -->
      <div class="flex flex-1 shrink-0 items-center justify-end gap-2">
        <button
          type="button"
          class="proc-seal hidden md:inline-flex"
          :class="complianceSeal.tone"
          @click="handleJumpStep(complianceSeal.targetStep)"
        >
          <span
            class="h-1.5 w-1.5 rounded-full"
            :class="
              complianceSeal.tone === 'is-err'
                ? 'bg-rose-600 dark:bg-rose-400'
                : complianceSeal.tone === 'is-warn'
                  ? 'bg-amber-600 dark:bg-amber-400'
                  : complianceSeal.tone === 'is-ok'
                    ? 'bg-emerald-600 dark:bg-emerald-400'
                    : 'bg-slate-400'
            "
          />
          <span>{{ complianceSeal.label }}</span>
        </button>

        <button
          v-if="canSave"
          type="button"
          class="proc-ghost-btn"
          :disabled="saving"
          title="暂存草稿 (Ctrl+S)"
          @click="saveDraft(false)"
        >
          <icon-carbon-save class="text-14px" />
          <span>{{ saving ? '保存中...' : lastSavedAt ? `已存 ${lastSavedAt}` : '暂存草稿' }}</span>
        </button>
      </div>

      <!-- 标志性细节：贴合顶栏底缘的 2px 连续对标进度细线 -->
      <div
        v-if="currentStep === 2 && includedBizCols.length > 0"
        class="pointer-events-none absolute right-0 bottom-[-1px] left-0 h-[2px] bg-transparent"
      >
        <div
          class="h-full transition-all duration-300"
          :class="
            alignProgressPct === 100 ? 'bg-emerald-500/80 dark:bg-emerald-400/80' : 'bg-[#2563eb] dark:bg-[#60a5fa]'
          "
          :style="{ width: `${alignProgressPct}%` }"
        />
      </div>
    </header>

    <!-- 数据源异常提示条（仅异常时出现） -->
    <div
      v-if="sourceDsDeleted || targetDsDeleted"
      class="flex shrink-0 flex-wrap items-center gap-4 border-b border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] px-5 py-2 text-xs text-rose-700 dark:text-rose-300"
    >
      <div v-if="sourceDsDeleted" class="flex items-center gap-1.5">
        <icon-carbon-warning-alt class="shrink-0 text-14px" />
        <span>
          <strong>源数据源已删除：</strong>
          {{ sourceDsStatusMsg }}
        </span>
      </div>
      <div v-if="targetDsDeleted" class="flex items-center gap-1.5">
        <icon-carbon-warning-alt class="shrink-0 text-14px" />
        <span>
          <strong>目标数据源已删除：</strong>
          {{ targetDsStatusMsg }}
        </span>
      </div>
    </div>

    <!-- 单画布主体区域（无左二栏切分，1~5 步共享统一浮空纸面美学） -->
    <main class="min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden">
      <NSpin
        :show="loading"
        class="h-full min-h-0 flex flex-1 flex-col"
        content-class="h-full min-h-0 flex flex-1 flex-col"
      >
        <div v-if="currentStep === 2" class="h-full min-h-0 flex flex-1 flex-col overflow-hidden">
          <ProcStep2DataAlign
            v-model:columns="columns"
            :task="task"
            :ddl-ready="ddlCfg.executeStatus === 'SUCCESS' || ddlCfg.executeStatus === 'ALTERED'"
            @request-save-draft="saveDraft(true)"
          />
        </div>
        <div v-else class="min-h-0 flex-1 overflow-y-auto px-4 py-4 xl:px-6 xl:py-5">
          <div class="mx-auto w-full max-w-[1380px]">
            <ProcStep1SourceAttr v-if="currentStep === 1" v-model:task="task" @source-selected="handleSourceSelected" />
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
          </div>
        </div>
      </NSpin>
    </main>

    <!-- 统一稳态底部向导操作栏（填写浏览结束自然触达，单屏保持唯一突出主按钮） -->
    <footer class="proc-wizard-footer">
      <div class="flex min-w-0 items-center gap-2 text-xs proc-ink-3">
        <span class="shrink-0 font-mono proc-tabular">步骤 {{ currentStep }} / 5</span>
        <span>·</span>
        <span class="truncate">{{ wizardSteps[currentStep - 1]?.title }}</span>
        <span v-if="currentStep === 2" class="hidden md:inline">· 快捷键 E 换数据元 / Q 挂限定词 / \ 标准库</span>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <button type="button" class="proc-ghost-btn !h-8 !px-3" @click="router.push({ name: 'processing_tasks' })">
          返回列表
        </button>

        <button
          v-if="currentStep > 1"
          type="button"
          class="proc-tool-btn !h-8 !rounded-full !px-4"
          @click="handlePrevStep"
        >
          <icon-carbon-arrow-left class="text-13px" />
          <span>上一步</span>
        </button>

        <button
          v-if="currentStep < 5 && canSave"
          type="button"
          class="proc-primary-btn !h-8 !rounded-full !px-5 !text-[12.5px]"
          :disabled="saving"
          @click="handleNextStep"
        >
          <span>保存并下一步</span>
          <icon-carbon-arrow-right class="text-13px" />
        </button>

        <button
          v-else-if="currentStep < 5"
          type="button"
          class="proc-tool-btn is-active !h-8 !rounded-full !px-4"
          @click="currentStep++"
        >
          <span>下一步</span>
          <icon-carbon-arrow-right class="text-13px" />
        </button>
      </div>
    </footer>
  </div>
</template>
