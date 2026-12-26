<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { fetchCompileProcSql, fetchDryRunProcTask, fetchPreviewProcCron } from '@/service/api/processing';
import { useAuth } from '@/hooks/business/auth';
import ProcDryRunPreviewDrawer from './dry-run-preview-drawer.vue';

defineOptions({ name: 'ProcStep4SqlSchedule' });

interface Props {
  columns: Api.Processing.ProcTaskColumn[];
}

const props = defineProps<Props>();
const task = defineModel<Api.Processing.ProcTask>('task', { required: true });
const emit = defineEmits<{
  (e: 'dryRunDone', result: Api.Processing.DryRunResult): void;
}>();

const { hasAuth } = useAuth();
const canEditAuth = computed(() => hasAuth('processing:task:edit'));
const canDryRunAuth = computed(() => hasAuth('processing:task:edit') || hasAuth('processing:task:run'));
const compiling = ref(false);
const dryRunning = ref(false);
const previewingCron = ref(false);
const activeSqlTab = ref<'main' | 'quarantine' | 'reconcile' | 'crosswalk'>('main');
const compileResult = ref<Api.Processing.CompiledSqlResult | null>(null);
const cronPreviewTimes = ref<string[]>([]);

const dryRunDrawerShow = ref(false);
const dryRunResult = ref<Api.Processing.DryRunResult | null>(null);

const cronPresets = [
  { label: '每日 02:00', value: '0 0 2 * * ?' },
  { label: '每小时整点', value: '0 0 * * * ?' },
  { label: '每 30 分钟', value: '0 0/30 * * * ?' },
  { label: '每周一 03:00', value: '0 0 3 ? * MON' }
];

const sqlTabs = [
  { key: 'main', label: '主清洗 SQL' },
  { key: 'quarantine', label: '问题隔离' },
  { key: 'reconcile', label: '守恒统计' },
  { key: 'crosswalk', label: '大码表对照' }
] as const;

const sourceColOptions = computed(() =>
  props.columns
    .filter(c => c.included !== '0' && c.isPublicCol !== '1')
    .map(c => ({
      label: `${c.sourceColName} (${c.sourceColComment || c.sourceDataType || ''})`,
      value: c.sourceColName
    }))
);

const targetColOptions = computed(() =>
  props.columns
    .filter(c => c.included !== '0' && c.isPublicCol !== '1')
    .map(c => ({ label: `${c.targetColName} (${c.targetColComment || ''})`, value: c.targetColName }))
);

const dedupPartitionCols = computed<string[]>({
  get() {
    const raw = task.value.dedupConfigJson?.partitionCols;
    return Array.isArray(raw) ? raw.map(String) : [];
  },
  set(val) {
    task.value.dedupConfigJson = {
      ...task.value.dedupConfigJson,
      partitionCols: val
    };
  }
});

const dedupOrderCol = computed<string | null>({
  get() {
    return (task.value.dedupConfigJson?.orderCol as string) || null;
  },
  set(val) {
    task.value.dedupConfigJson = {
      ...task.value.dedupConfigJson,
      orderCol: val || ''
    };
  }
});

const activeSqlMeta = computed(() => {
  switch (activeSqlTab.value) {
    case 'quarantine':
      return {
        toneClass: 'text-amber-200',
        content: task.value.compiledQuarantineSql || '-- 暂无隔离分流脚本'
      };
    case 'reconcile':
      return {
        toneClass: 'text-sky-200',
        content: task.value.compiledReconcileSql || '-- 暂无守恒统计脚本'
      };
    case 'crosswalk':
      return {
        toneClass: 'text-violet-200',
        content: task.value.compiledCrosswalkSql || '-- 未涉及大码表对照物化'
      };
    default:
      return {
        toneClass: 'text-emerald-300',
        content: task.value.compiledMainSql || '-- 点击「重新编译」自动生成清洗标化脚本'
      };
  }
});

async function copySql(text: string) {
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
    window.$message?.success('已复制当前 SQL 脚本到剪贴板');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

async function handleCompileSql() {
  if (!task.value.taskId) {
    window.$message?.warning('请先保存当前向导草稿后再编译清洗 SQL');
    return;
  }
  compiling.value = true;
  try {
    const res = await fetchCompileProcSql(task.value.taskId);
    if (!res.error && res.data) {
      compileResult.value = res.data;
      task.value.compiledMainSql = res.data.mainSql;
      task.value.compiledQuarantineSql = res.data.quarantineSql;
      task.value.compiledReconcileSql = res.data.reconcileSql;
      task.value.compiledCrosswalkSql = res.data.crosswalkSql;
      window.$message?.success('标准清洗标化 SQL 及旁路隔离、守恒对账脚本已重新生成');
    }
  } finally {
    compiling.value = false;
  }
}

async function handleDryRun() {
  if (!task.value.taskId) {
    window.$message?.warning('请先保存草稿后再试跑预览');
    return;
  }
  dryRunning.value = true;
  try {
    const res = await fetchDryRunProcTask(task.value.taskId);
    if (!res.error && res.data) {
      dryRunResult.value = res.data;
      dryRunDrawerShow.value = true;
      emit('dryRunDone', res.data);
    }
  } finally {
    dryRunning.value = false;
  }
}

async function handlePreviewCron() {
  if (!task.value.cronExpr?.trim()) {
    window.$message?.warning('请先输入定时表达式');
    return;
  }
  previewingCron.value = true;
  try {
    const res = await fetchPreviewProcCron(task.value.cronExpr, 5);
    if (!res.error && res.data) {
      cronPreviewTimes.value = res.data;
    }
  } finally {
    previewingCron.value = false;
  }
}

onMounted(() => {
  if (task.value.taskId && !task.value.compiledMainSql) {
    handleCompileSql();
  }
});
</script>

<template>
  <div class="grid grid-cols-1 items-stretch gap-3.5 xl:grid-cols-12">
    <!-- 左栏：执行、质量熔断与离线调度配置（扁平发丝线分组） -->
    <section
      class="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] xl:col-span-5 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <header class="border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80">
        <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">执行策略与定时调度</span>
      </header>

      <NForm
        label-placement="top"
        size="small"
        :show-feedback="false"
        class="divide-y divide-slate-100 dark:divide-neutral-800/80"
      >
        <!-- 分组 1：执行与写入 -->
        <div class="space-y-3 p-4">
          <div class="text-xs text-slate-500 font-semibold dark:text-neutral-400">执行与写入</div>

          <NFormItem label="加工模式">
            <NRadioGroup v-model:value="task.processMode" size="small" class="w-full !flex">
              <NRadioButton value="OFFLINE" class="flex-1 text-center">离线批量</NRadioButton>
              <NRadioButton value="REALTIME" disabled class="flex-1 text-center">实时流式 · 二期</NRadioButton>
            </NRadioGroup>
          </NFormItem>

          <div class="grid grid-cols-1 gap-3" :class="task.writeMode === 'INCREMENTAL_APPEND' ? 'md:grid-cols-2' : ''">
            <NFormItem label="数据写入方式">
              <NSelect
                v-model:value="task.writeMode"
                :options="[
                  { label: '分区覆盖写 (PARTITION_OVERWRITE)', value: 'PARTITION_OVERWRITE' },
                  { label: '增量水位追加 (INCREMENTAL_APPEND)', value: 'INCREMENTAL_APPEND' },
                  { label: '全量覆写 (FULL_OVERWRITE)', value: 'FULL_OVERWRITE' }
                ]"
              />
            </NFormItem>
            <NFormItem v-if="task.writeMode === 'INCREMENTAL_APPEND'" label="增量水位时间列">
              <NSelect
                v-model:value="task.incrementalCol"
                clearable
                filterable
                tag
                :options="sourceColOptions"
                placeholder="如 update_time / rksj"
              />
            </NFormItem>
          </div>
        </div>

        <!-- 分组 2：去重与质量保护红线 -->
        <div class="space-y-3 p-4">
          <div class="text-xs text-slate-500 font-semibold dark:text-neutral-400">去重与质量熔断</div>

          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/45 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex flex-col">
                <span class="text-xs text-slate-800 font-medium dark:text-neutral-200">窗口主键去重 (ROW_NUMBER)</span>
                <span class="text-[11px] text-slate-400">按业务主键分组保新，自动剔除重复行</span>
              </div>
              <NSwitch v-model:value="task.dedupEnabled" checked-value="1" unchecked-value="0" size="small" />
            </div>

            <div
              v-if="task.dedupEnabled === '1'"
              class="mt-3 grid grid-cols-1 gap-2.5 border-t border-slate-200/70 pt-3 sm:grid-cols-2 dark:border-neutral-800"
            >
              <NFormItem label="去重主键列">
                <NSelect
                  v-model:value="dedupPartitionCols"
                  multiple
                  filterable
                  :options="targetColOptions"
                  placeholder="选择去重列"
                />
              </NFormItem>
              <NFormItem label="保新排序列">
                <NSelect
                  v-model:value="dedupOrderCol"
                  clearable
                  filterable
                  :options="targetColOptions"
                  placeholder="默认按最新保留"
                />
              </NFormItem>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <NFormItem label="脏数据熔断阈值 (%)">
              <NInputNumber
                v-model:value="task.dirtyCircuitThreshold"
                :min="1"
                :max="100"
                :step="1"
                placeholder="默认 20%"
                class="w-full"
              />
            </NFormItem>
            <NFormItem label="单批隔离上限 (行)">
              <NInputNumber
                v-model:value="task.maxErrorRowsPerBatch"
                :min="100"
                :max="100000"
                :step="500"
                placeholder="默认 5000"
                class="w-full"
              />
            </NFormItem>
          </div>
        </div>

        <!-- 分组 3：定时调度策略 -->
        <div class="space-y-3 p-4">
          <div class="text-xs text-slate-500 font-semibold dark:text-neutral-400">定时调度</div>

          <NRadioGroup v-model:value="task.triggerMode" size="small" class="w-full !flex">
            <NRadioButton value="CRON" class="flex-1 text-center">Cron 周期调度</NRadioButton>
            <NRadioButton value="MANUAL" class="flex-1 text-center">仅手动触发</NRadioButton>
          </NRadioGroup>

          <div
            v-if="task.triggerMode !== 'CRON'"
            class="rounded-lg bg-slate-50/70 px-3 py-2 text-xs text-slate-500 dark:bg-neutral-900/60 dark:text-neutral-400"
          >
            发布后可在「数据处理任务」或「任务运维」页随时按需执行与补数。
          </div>

          <template v-else>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="p in cronPresets"
                :key="p.value"
                type="button"
                class="cursor-pointer rounded-md border px-2 py-0.5 text-[11px] transition-colors"
                :class="
                  task.cronExpr === p.value
                    ? 'border-primary/40 bg-primary/8 text-primary font-medium'
                    : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400'
                "
                @click="task.cronExpr = p.value"
              >
                {{ p.label }}
              </button>
            </div>

            <NFormItem label="Cron 表达式">
              <div class="w-full flex gap-2">
                <NInput v-model:value="task.cronExpr" placeholder="如：0 0 2 * * ?" class="flex-1 font-mono" />
                <NButton size="small" secondary :loading="previewingCron" @click="handlePreviewCron">
                  预览近 5 次
                </NButton>
              </div>
            </NFormItem>

            <div
              v-if="cronPreviewTimes.length"
              class="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
            >
              <div class="mb-1.5 text-[11px] text-slate-500 font-medium dark:text-neutral-400">预计最近 5 次触发</div>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="t in cronPreviewTimes"
                  :key="t"
                  class="rounded bg-white px-2 py-0.5 text-[11px] text-slate-700 font-mono tabular-nums ring-1 ring-slate-200/80 dark:bg-neutral-800 dark:text-neutral-300 dark:ring-neutral-700"
                >
                  {{ t }}
                </span>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2.5">
              <NFormItem label="失败重试">
                <NInputNumber v-model:value="task.retryTimes" :min="0" :max="5" class="w-full" />
              </NFormItem>
              <NFormItem label="超时 (分)">
                <NInputNumber v-model:value="task.timeoutMinutes" :min="5" :max="720" class="w-full" />
              </NFormItem>
              <NFormItem label="漏跑策略">
                <NSelect
                  v-model:value="task.missedFirePolicy"
                  :options="[
                    { label: '仅跑最新', value: 'RUN_LATEST' },
                    { label: '跳过漏跑', value: 'SKIP' },
                    { label: '全部补跑', value: 'CATCH_UP' }
                  ]"
                />
              </NFormItem>
            </div>
          </template>
        </div>
      </NForm>
    </section>

    <!-- 右栏：一体化 SQL 编辑器与安全试跑预览（精简为双层标题+暗色代码框） -->
    <section
      class="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] xl:col-span-7 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <header
        class="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">清洗标化 SQL</span>
          <span v-if="compileResult" class="text-xs text-slate-400 tabular-nums dark:text-neutral-500">
            清洗 {{ compileResult.cleanRuleColumnCount }} 列 · 内联 {{ compileResult.inlineCodeSetCount }} · 广播
            {{ compileResult.lookupCodeSetCount }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="dryRunResult"
            type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 py-1 text-xs font-medium transition-colors"
            :class="
              dryRunResult.success
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300'
            "
            @click="dryRunDrawerShow = true"
          >
            <span class="h-1.5 w-1.5 rounded-full" :class="dryRunResult.success ? 'bg-emerald-500' : 'bg-rose-500'" />
            {{ dryRunResult.success ? `试跑报告 (${dryRunResult.sampleCount} 行)` : '试跑异常' }}
          </button>
          <NButton v-if="canEditAuth" size="small" secondary :loading="compiling" @click="handleCompileSql">
            <template #icon>
              <icon-carbon-renew />
            </template>
            重新编译
          </NButton>
          <NButton v-if="canDryRunAuth" size="small" type="primary" :loading="dryRunning" @click="handleDryRun">
            <template #icon>
              <icon-carbon-play />
            </template>
            试跑 20 条
          </NButton>
        </div>
      </header>

      <div class="flex flex-1 flex-col p-4">
        <!-- 统一 IDE 暗色代码框（顶部集成脚本切换 + 专家覆盖开关 + 复制） -->
        <div class="flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900">
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/70 bg-slate-800/95 px-3 py-2"
          >
            <div class="flex flex-wrap items-center gap-1">
              <button
                v-for="tab in sqlTabs"
                :key="tab.key"
                type="button"
                class="cursor-pointer rounded border-0 px-2.5 py-1 text-xs transition-colors"
                :class="
                  activeSqlTab === tab.key
                    ? 'bg-slate-700 text-white font-medium'
                    : 'bg-transparent text-slate-400 hover:text-slate-200'
                "
                @click="activeSqlTab = tab.key"
              >
                {{ tab.label }}
              </button>
            </div>

            <div class="flex items-center gap-3">
              <NTooltip v-if="activeSqlTab === 'main'" trigger="hover">
                <template #trigger>
                  <div class="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <span :class="task.customSqlOverride === '1' ? 'text-amber-300 font-medium' : ''">专家编辑</span>
                    <NSwitch
                      v-model:value="task.customSqlOverride"
                      checked-value="1"
                      unchecked-value="0"
                      size="small"
                    />
                  </div>
                </template>
                开启后可手工微调主清洗 SQL，发布与执行将以手工编辑内容为准
              </NTooltip>
              <NButton
                size="tiny"
                quaternary
                class="!text-slate-300 hover:!text-white"
                @click="copySql(activeSqlMeta.content)"
              >
                <template #icon>
                  <icon-carbon-copy />
                </template>
                复制
              </NButton>
            </div>
          </div>

          <div
            v-if="activeSqlTab === 'main' && task.customSqlOverride === '1'"
            class="flex-1 bg-white p-2.5 dark:bg-neutral-950"
          >
            <NInput
              v-model:value="task.compiledMainSql"
              type="textarea"
              :autosize="{ minRows: 20, maxRows: 26 }"
              class="text-xs font-mono"
            />
          </div>
          <pre v-else class="proc-sql-code-viewer" :class="activeSqlMeta.toneClass">{{ activeSqlMeta.content }}</pre>
        </div>
      </div>
    </section>

    <ProcDryRunPreviewDrawer v-model:show="dryRunDrawerShow" :result="dryRunResult" />
  </div>
</template>

<style scoped>
.proc-sql-code-viewer {
  margin: 0;
  flex: 1;
  min-height: 440px;
  max-height: 560px;
  overflow: auto;
  white-space: pre-wrap;
  padding: 16px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.65;
}
</style>
