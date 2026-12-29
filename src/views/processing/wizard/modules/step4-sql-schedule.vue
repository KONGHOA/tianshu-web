<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { fetchCompileProcSql, fetchDryRunProcTask, fetchPreviewProcCron } from '@/service/api/processing';
import { useAuth } from '@/hooks/business/auth';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';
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
const qualityExpanded = ref(false);
const customScheduleExpanded = ref(false);
const activePanel = ref<'SQL' | 'SCHEDULE'>('SQL');
const dryRunLogExpanded = ref(false);
const activeSqlTab = ref<'main' | 'quarantine' | 'reconcile' | 'crosswalk'>('main');
const compileResult = ref<Api.Processing.CompiledSqlResult | null>(null);
const cronPreviewTimes = ref<string[]>([]);

// 可视化周期调度器（按天 / 按周 / 按月 / 每小时 / 每30分 + 时分，与 cronExpr 双向联动）
type VisualFreq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'HOURLY' | 'HALF_HOUR';
const visualFreq = ref<VisualFreq>('DAILY');
const visualHour = ref<number>(2);
const visualMinute = ref<number>(0);
const visualWeekday = ref<string>('MON');
const visualMonthDay = ref<number>(1);

const freqOptions = [
  { label: '每天', value: 'DAILY' },
  { label: '每周', value: 'WEEKLY' },
  { label: '每月', value: 'MONTHLY' },
  { label: '每小时', value: 'HOURLY' },
  { label: '每 30 分钟', value: 'HALF_HOUR' }
] as const;

const weekdayOptions = [
  { label: '周一', value: 'MON' },
  { label: '周二', value: 'TUE' },
  { label: '周三', value: 'WED' },
  { label: '周四', value: 'THU' },
  { label: '周五', value: 'FRI' },
  { label: '周六', value: 'SAT' },
  { label: '周日', value: 'SUN' }
];

const hourOptions = Array.from({ length: 24 }, (_, i) => ({ label: `${String(i).padStart(2, '0')} 时`, value: i }));
const minuteOptions = Array.from({ length: 12 }, (_, i) => ({
  label: `${String(i * 5).padStart(2, '0')} 分`,
  value: i * 5
}));
const monthDayOptions = Array.from({ length: 28 }, (_, i) => ({ label: `每月 ${i + 1} 日`, value: i + 1 }));

function syncCronFromVisual() {
  if (visualFreq.value === 'HALF_HOUR') {
    task.value.cronExpr = '0 0/30 * * * ?';
  } else if (visualFreq.value === 'HOURLY') {
    task.value.cronExpr = `0 ${visualMinute.value} * * * ?`;
  } else if (visualFreq.value === 'WEEKLY') {
    task.value.cronExpr = `0 ${visualMinute.value} ${visualHour.value} ? * ${visualWeekday.value}`;
  } else if (visualFreq.value === 'MONTHLY') {
    task.value.cronExpr = `0 ${visualMinute.value} ${visualHour.value} ${visualMonthDay.value} * ?`;
  } else {
    task.value.cronExpr = `0 ${visualMinute.value} ${visualHour.value} * * ?`;
  }
}

function hydrateVisualFromCron(expr?: string | null) {
  const raw = (expr || '').trim();
  if (!raw) return;
  const parts = raw.split(/\s+/);
  if (parts.length < 6) return;
  const [, minPart, hourPart, domPart, , dowPart] = parts;
  if (minPart === '0/30' && hourPart === '*') {
    visualFreq.value = 'HALF_HOUR';
    return;
  }
  const parsedMin = Number(minPart);
  const parsedHour = Number(hourPart);
  if (!Number.isNaN(parsedMin)) visualMinute.value = Math.min(55, Math.max(0, Math.round(parsedMin / 5) * 5));
  if (!Number.isNaN(parsedHour)) visualHour.value = Math.min(23, Math.max(0, parsedHour));
  if (hourPart === '*') {
    visualFreq.value = 'HOURLY';
  } else if (dowPart && dowPart !== '?' && dowPart !== '*') {
    visualFreq.value = 'WEEKLY';
    visualWeekday.value = dowPart.toUpperCase();
  } else if (domPart && domPart !== '*' && domPart !== '?') {
    visualFreq.value = 'MONTHLY';
    const d = Number(domPart);
    if (!Number.isNaN(d)) visualMonthDay.value = Math.min(28, Math.max(1, d));
  } else {
    visualFreq.value = 'DAILY';
  }
}

const dryRunDrawerShow = ref(false);
const dryRunResult = ref<Api.Processing.DryRunResult | null>(null);

const schedulePresets = [
  { label: '每日 02:00', value: '0 0 2 * * ?' },
  { label: '每小时整点', value: '0 0 * * * ?' },
  { label: '每 30 分钟', value: '0 0/30 * * * ?' },
  { label: '每周一 03:00', value: '0 0 3 ? * MON' }
];

const sqlTabs = [
  { key: 'main', label: '主处理脚本' },
  { key: 'quarantine', label: '问题库分流' },
  { key: 'reconcile', label: '对账统计' },
  { key: 'crosswalk', label: '代码对照表' }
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

const qualitySummaryText = computed(() => {
  const dedup = task.value.dedupEnabled === '1' ? '主键去重开启' : '去重关闭';
  const threshold = task.value.dirtyCircuitThreshold ?? 20;
  const maxErr = task.value.maxErrorRowsPerBatch ?? 5000;
  const retry = task.value.retryTimes ?? 1;
  return `${dedup} · 阻断阈值 ${threshold}% · 问题库上限 ${maxErr} 行 · 重试 ${retry} 次`;
});

const isExpertEditingMain = computed(() => activeSqlTab.value === 'main' && task.value.customSqlOverride === '1');

const activeSqlContent = computed({
  get() {
    switch (activeSqlTab.value) {
      case 'quarantine':
        return task.value.compiledQuarantineSql || '-- 暂无问题库分流脚本';
      case 'reconcile':
        return task.value.compiledReconcileSql || '-- 暂无对账统计脚本';
      case 'crosswalk':
        return task.value.compiledCrosswalkSql || '-- 未涉及代码对照表生成';
      default:
        return task.value.compiledMainSql || '-- 点击「重新生成」自动编译标准化处理脚本';
    }
  },
  set(val: string) {
    if (activeSqlTab.value === 'main' && task.value.customSqlOverride === '1') {
      task.value.compiledMainSql = val;
    }
  }
});

async function handleCompileSql() {
  if (!task.value.taskId) {
    window.$message?.warning('请先暂存当前向导草稿后再编译清洗脚本');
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
      window.$message?.success('标准处理脚本、问题库分流与数据对账脚本已重新生成');
    }
  } finally {
    compiling.value = false;
  }
}

async function handleDryRun() {
  if (!task.value.taskId) {
    window.$message?.warning('请先暂存草稿后再抽样试运行');
    return;
  }
  dryRunning.value = true;
  try {
    const res = await fetchDryRunProcTask(task.value.taskId);
    if (!res.error && res.data) {
      dryRunResult.value = res.data;
      dryRunLogExpanded.value = true;
      dryRunDrawerShow.value = true;
      emit('dryRunDone', res.data);
    }
  } finally {
    dryRunning.value = false;
  }
}

async function handlePreviewSchedule() {
  if (!task.value.cronExpr?.trim()) {
    window.$message?.warning('请先选择或输入定时规则表达式');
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
  hydrateVisualFromCron(task.value.cronExpr);
  if (task.value.taskId && !task.value.compiledMainSql) {
    handleCompileSql();
  }
});
</script>

<template>
  <div class="mx-auto flex max-w-[1360px] flex-col gap-3">
    <!-- 顶部浮空子导航：全宽脚本画布 ⇄ 可视化调度与执行策略（彻底解耦左右挤压） -->
    <div class="flex flex-wrap items-center justify-between gap-3 px-0.5">
      <div class="flex items-center gap-5" role="tablist" aria-label="处理与调度视图切换">
        <button
          type="button"
          role="tab"
          :aria-selected="activePanel === 'SQL'"
          class="proc-queue-tab"
          :class="{ 'is-active': activePanel === 'SQL' }"
          @click="activePanel = 'SQL'"
        >
          <icon-carbon-code class="text-14px" />
          <span>标准化脚本与试运行</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activePanel === 'SCHEDULE'"
          class="proc-queue-tab"
          :class="{ 'is-active': activePanel === 'SCHEDULE' }"
          @click="activePanel = 'SCHEDULE'"
        >
          <icon-carbon-time class="text-14px" />
          <span>调度计划与执行策略</span>
          <span class="proc-pill proc-pill-neutral !px-1.5 !py-0 !text-[10.5px]">
            {{ task.triggerMode === 'CRON' ? '周期定时' : '手动触发' }}
          </span>
        </button>
      </div>

      <span class="text-xs text-emerald-700 dark:text-emerald-400">（更改处理脚本或调度参数不会触发物理重建表）</span>
    </div>

    <!-- 面板 1：100% 全宽标准化脚本工作室 + 底部可折叠试运行日志条 -->
    <section v-if="activePanel === 'SQL'" class="proc-elevated-sheet flex flex-col overflow-hidden">
      <header
        class="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--proc-border)] px-5 py-3.5"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <h2 class="proc-section-title">标准化处理脚本</h2>
          <span v-if="compileResult" class="text-xs proc-ink-3 proc-tabular">
            清洗 {{ compileResult.cleanRuleColumnCount }} 列 · 规则直译 {{ compileResult.inlineCodeSetCount }} ·
            字典关联 {{ compileResult.lookupCodeSetCount }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="dryRunResult"
            type="button"
            class="proc-seal"
            :class="dryRunResult.success ? 'is-ok' : 'is-err'"
            @click="dryRunDrawerShow = true"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="dryRunResult.success ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-rose-600 dark:bg-rose-400'"
            />
            <span>{{ dryRunResult.success ? `试运行通过 (${dryRunResult.sampleCount} 行)` : '试运行异常' }}</span>
          </button>

          <button
            v-if="canEditAuth"
            type="button"
            class="proc-ghost-btn !h-8 !text-xs"
            :disabled="compiling"
            @click="handleCompileSql"
          >
            <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': compiling }" />
            <span>重新生成</span>
          </button>

          <button
            v-if="canDryRunAuth"
            type="button"
            class="proc-tool-btn is-active !h-8 !rounded-full !px-3.5 !text-xs"
            :disabled="dryRunning"
            @click="handleDryRun"
          >
            <icon-carbon-play class="text-13px" />
            <span>{{ dryRunning ? '试运行中...' : '抽样试运行 (20 条)' }}</span>
          </button>
        </div>
      </header>

      <div class="flex flex-1 flex-col p-5">
        <ProcSqlViewer
          v-model="activeSqlContent"
          :readonly="!isExpertEditingMain"
          :tone="isExpertEditingMain ? 'override' : 'default'"
          min-height="440px"
          max-height="580px"
        >
          <template #header-left>
            <div class="proc-segmented !h-6.5">
              <button
                v-for="tab in sqlTabs"
                :key="tab.key"
                type="button"
                class="proc-seg-btn !h-5.5 !px-2.5 !text-[11.5px]"
                :class="{ 'is-selected': activeSqlTab === tab.key }"
                @click="activeSqlTab = tab.key"
              >
                {{ tab.label }}
              </button>
            </div>
            <span v-if="isExpertEditingMain" class="proc-pill proc-pill-warn !py-0 !text-[11px]">已手工修改脚本</span>
          </template>

          <template #header-right>
            <NTooltip v-if="activeSqlTab === 'main'" trigger="hover">
              <template #trigger>
                <div class="flex items-center gap-1.5 text-xs proc-ink-2">
                  <span
                    :class="task.customSqlOverride === '1' ? 'font-semibold text-amber-700 dark:text-amber-400' : ''"
                  >
                    专家编辑
                  </span>
                  <NSwitch v-model:value="task.customSqlOverride" checked-value="1" unchecked-value="0" size="small" />
                </div>
              </template>
              开启后可直接在当前编辑器手工微调主清洗脚本，发布与执行将以手工编辑内容为准
            </NTooltip>
          </template>
        </ProcSqlViewer>
      </div>

      <!-- 底部可折叠试运行日志条（对标 IDE 运行日志抽屉） -->
      <div class="border-t border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-5 py-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-medium proc-ink-2 hover:proc-ink-1"
            @click="dryRunLogExpanded = !dryRunLogExpanded"
          >
            <icon-carbon-terminal class="text-14px" />
            <span>运行日志与试跑结果</span>
            <span v-if="dryRunResult" class="font-mono text-[11px] proc-ink-3 proc-tabular">
              · 抽样 {{ dryRunResult.sampleCount }} 行 · 合规 {{ dryRunResult.validCount }} 行 · 问题
              {{ dryRunResult.dirtyCount }} 行
            </span>
            <span v-else class="text-[11px] proc-ink-3">（点击右上角「抽样试运行」即时检验转换效果）</span>
          </button>

          <div class="flex items-center gap-2">
            <button
              v-if="dryRunResult"
              type="button"
              class="cursor-pointer border-0 bg-transparent text-xs font-medium text-[var(--proc-accent)] hover:underline"
              @click="dryRunDrawerShow = true"
            >
              查看 20 条样例对比
            </button>
            <button
              type="button"
              class="proc-ghost-btn !h-6 !px-2 !text-[11.5px]"
              @click="dryRunLogExpanded = !dryRunLogExpanded"
            >
              <span>{{ dryRunLogExpanded ? '收起' : '展开' }}</span>
              <icon-carbon-chevron-down
                class="text-12px transition-transform"
                :class="{ 'rotate-180': dryRunLogExpanded }"
              />
            </button>
          </div>
        </div>

        <div
          v-if="dryRunLogExpanded"
          class="mt-2.5 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-3.5 py-2.5 font-mono text-[11.5px] proc-ink-2"
        >
          <template v-if="dryRunResult">
            <div>
              [{{ dryRunResult.success ? 'PASS' : 'FAIL' }}] 耗时 {{ dryRunResult.durationMs ?? 0 }} ms · 抽样
              {{ dryRunResult.sampleCount }} 行，合规 {{ dryRunResult.validCount }} 行，问题隔离
              {{ dryRunResult.dirtyCount }} 行
            </div>
            <div v-if="dryRunResult.message" class="mt-1 proc-ink-3">{{ dryRunResult.message }}</div>
          </template>
          <div v-else class="proc-ink-3">暂无本次会话试运行记录，可点击上方「抽样试运行 (20 条)」执行非落库校验。</div>
        </div>
      </div>
    </section>

    <!-- 面板 2：可视化调度与执行策略单画布（按天/周/月 + 时分直观配置） -->
    <div v-else class="proc-elevated-sheet divide-y divide-[var(--proc-border)] overflow-hidden">
      <!-- 分节 1：写入策略 -->
      <section class="p-5">
        <div class="mb-4 flex items-center justify-between gap-2">
          <h2 class="proc-section-title">数据写入方式</h2>
          <span class="proc-pill proc-pill-neutral !py-0 !text-[11px]">离线批量模式</span>
        </div>

        <NForm label-placement="top" size="small" :show-feedback="false">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <NFormItem label="目标表写入策略">
              <NSelect
                v-model:value="task.writeMode"
                :options="[
                  { label: '按分区覆盖更新', value: 'PARTITION_OVERWRITE' },
                  { label: '按增量水位追加写入', value: 'INCREMENTAL_APPEND' },
                  { label: '全量覆盖重刷', value: 'FULL_OVERWRITE' }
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
        </NForm>
      </section>

      <!-- 分节 2：上游依赖与触发调度配置 -->
      <section class="p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 class="proc-section-title">上游依赖与触发调度</h2>
          <div class="proc-segmented">
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': task.triggerMode === 'UPSTREAM_EVENT' }"
              @click="
                task.triggerMode = 'UPSTREAM_EVENT';
                task.dependencyMode = 'EVENT_AFTER_SUCCESS';
              "
            >
              随同步自动触发
            </button>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': task.triggerMode === 'WATERMARK_MICRO_BATCH' }"
              @click="
                task.triggerMode = 'WATERMARK_MICRO_BATCH';
                task.dependencyMode = 'WATERMARK_MICRO_BATCH';
                task.microBatchIntervalMin = task.microBatchIntervalMin || 15;
              "
            >
              实时水位微批
            </button>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': task.triggerMode === 'CRON' }"
              @click="
                task.triggerMode = 'CRON';
                task.dependencyMode = 'CRON';
              "
            >
              周期定时
            </button>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{
                'is-selected':
                  task.triggerMode !== 'CRON' &&
                  task.triggerMode !== 'UPSTREAM_EVENT' &&
                  task.triggerMode !== 'WATERMARK_MICRO_BATCH'
              }"
              @click="
                task.triggerMode = 'MANUAL';
                task.dependencyMode = 'MANUAL';
              "
            >
              仅手动触发
            </button>
          </div>
        </div>

        <div
          v-if="task.triggerMode === 'UPSTREAM_EVENT'"
          class="proc-recessed flex flex-col gap-1.5 px-4 py-3 text-xs proc-ink-2"
        >
          <div class="font-medium proc-ink-1">批同步完成即自动衔接标准化（推荐）</div>
          <div>
            上游批同步任务成功写入贴源表后，系统将在秒级自动拉起本单表标准化任务；默认开启 0
            行增量自动跳过与上游对账差异阻断，可在单表标准化速览抽屉中随时调整精细策略。
          </div>
        </div>

        <div
          v-else-if="task.triggerMode === 'WATERMARK_MICRO_BATCH'"
          class="proc-recessed flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs proc-ink-2"
        >
          <div class="flex flex-col gap-1">
            <div class="font-medium proc-ink-1">适配实时常驻流上游（按高水位微批增量处理）</div>
            <div>按设定周期轻量探查贴源表高水位，无新增变更时零算力跳过，有新数据时幂等拉起增量标准化。</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="proc-ink-3">微批巡检周期</span>
            <NSelect
              v-model:value="task.microBatchIntervalMin"
              size="small"
              style="width: 128px"
              :options="[
                { label: '每 5 分钟', value: 5 },
                { label: '每 15 分钟', value: 15 },
                { label: '每 30 分钟', value: 30 },
                { label: '每 60 分钟', value: 60 }
              ]"
            />
          </div>
        </div>

        <div v-else-if="task.triggerMode !== 'CRON'" class="proc-recessed px-4 py-3 text-xs proc-ink-2">
          发布后可在「单表标准化」或「任务运维」页随时按需触发执行、一键联跑与历史补数。
        </div>

        <div v-else class="flex flex-col gap-4">
          <!-- 直观可视周期选择器（每天/每周/每月 + 时分） -->
          <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <NFormItem label="调度周期" label-placement="top" size="small" :show-feedback="false">
              <NSelect v-model:value="visualFreq" :options="[...freqOptions]" @update:value="syncCronFromVisual" />
            </NFormItem>

            <NFormItem
              v-if="visualFreq === 'WEEKLY'"
              label="执行星期"
              label-placement="top"
              size="small"
              :show-feedback="false"
            >
              <NSelect v-model:value="visualWeekday" :options="weekdayOptions" @update:value="syncCronFromVisual" />
            </NFormItem>

            <NFormItem
              v-if="visualFreq === 'MONTHLY'"
              label="执行日期"
              label-placement="top"
              size="small"
              :show-feedback="false"
            >
              <NSelect v-model:value="visualMonthDay" :options="monthDayOptions" @update:value="syncCronFromVisual" />
            </NFormItem>

            <NFormItem
              v-if="visualFreq === 'DAILY' || visualFreq === 'WEEKLY' || visualFreq === 'MONTHLY'"
              label="执行小时"
              label-placement="top"
              size="small"
              :show-feedback="false"
            >
              <NSelect v-model:value="visualHour" :options="hourOptions" @update:value="syncCronFromVisual" />
            </NFormItem>

            <NFormItem
              v-if="visualFreq !== 'HALF_HOUR'"
              label="执行分钟"
              label-placement="top"
              size="small"
              :show-feedback="false"
            >
              <NSelect v-model:value="visualMinute" :options="minuteOptions" @update:value="syncCronFromVisual" />
            </NFormItem>
          </div>

          <!-- 快捷预设与 Cron 校验 -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs proc-ink-3">常用预设：</span>
              <button
                v-for="p in schedulePresets"
                :key="p.value"
                type="button"
                class="proc-tool-btn !h-7 !px-2.5 !text-xs"
                :class="{ 'is-active': task.cronExpr === p.value }"
                @click="
                  task.cronExpr = p.value;
                  hydrateVisualFromCron(p.value);
                "
              >
                {{ p.label }}
              </button>
              <button
                type="button"
                class="proc-ghost-btn !h-7 !text-xs"
                :class="{ 'is-active': customScheduleExpanded }"
                @click="customScheduleExpanded = !customScheduleExpanded"
              >
                高级 Cron
              </button>
            </div>

            <button
              type="button"
              class="cursor-pointer border-0 bg-transparent text-xs font-medium text-[var(--proc-accent)] hover:underline"
              :disabled="previewingCron"
              @click="handlePreviewSchedule"
            >
              {{ previewingCron ? '计算中...' : '预览最近 5 次触发时间' }}
            </button>
          </div>

          <div v-if="customScheduleExpanded" class="flex items-center gap-2">
            <NInput
              v-model:value="task.cronExpr"
              size="small"
              placeholder="如：0 0 2 * * ?"
              class="max-w-[320px] font-mono"
              @blur="hydrateVisualFromCron(task.cronExpr)"
            />
            <span class="text-xs proc-ink-3">当前表达式：{{ task.cronExpr }}</span>
          </div>

          <div v-if="cronPreviewTimes.length" class="proc-recessed p-3 text-xs">
            <div class="mb-1.5 text-[11.5px] font-medium proc-ink-2">预计最近 5 次触发</div>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="t in cronPreviewTimes"
                :key="t"
                class="proc-pill proc-pill-neutral !py-0 !text-[11px] font-mono proc-tabular"
              >
                {{ t }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <!-- 分节 3：去重、质量阻断与容错设置 -->
      <section class="p-5">
        <div class="proc-disclosure">
          <button
            type="button"
            class="proc-disclosure-trigger"
            :aria-expanded="qualityExpanded"
            @click="qualityExpanded = !qualityExpanded"
          >
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-semibold proc-ink-1">去重、质量阻断与容错设置</div>
              <div class="mt-0.5 truncate text-xs proc-ink-3">{{ qualitySummaryText }}</div>
            </div>
            <icon-carbon-chevron-down
              class="shrink-0 text-15px proc-ink-2 transition-transform"
              :class="{ 'rotate-180': qualityExpanded }"
            />
          </button>

          <NForm
            v-if="qualityExpanded"
            label-placement="top"
            size="small"
            :show-feedback="false"
            class="flex flex-col gap-4 border-t border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-4"
          >
            <div class="proc-recessed px-3.5 py-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex flex-col">
                  <span class="text-xs font-semibold proc-ink-1">按业务主键窗口去重</span>
                  <span class="text-[11.5px] proc-ink-3">按业务主键分组保留最新记录，自动剔除重复行</span>
                </div>
                <NSwitch v-model:value="task.dedupEnabled" checked-value="1" unchecked-value="0" size="small" />
              </div>

              <div
                v-if="task.dedupEnabled === '1'"
                class="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--proc-border)] pt-3 sm:grid-cols-2"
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

            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              <NFormItem label="问题数据阻断阈值 (%)">
                <NInputNumber
                  v-model:value="task.dirtyCircuitThreshold"
                  :min="1"
                  :max="100"
                  :step="1"
                  placeholder="默认 20%"
                  class="w-full"
                />
              </NFormItem>
              <NFormItem label="单批问题库上限 (行)">
                <NInputNumber
                  v-model:value="task.maxErrorRowsPerBatch"
                  :min="100"
                  :max="100000"
                  :step="500"
                  placeholder="默认 5000"
                  class="w-full"
                />
              </NFormItem>
              <NFormItem v-if="task.triggerMode === 'CRON'" label="失败重试次数">
                <NInputNumber v-model:value="task.retryTimes" :min="0" :max="5" class="w-full" />
              </NFormItem>
              <NFormItem v-if="task.triggerMode === 'CRON'" label="超时阈值 (分)">
                <NInputNumber v-model:value="task.timeoutMinutes" :min="5" :max="720" class="w-full" />
              </NFormItem>
              <NFormItem v-if="task.triggerMode === 'CRON'" label="漏执行补偿策略">
                <NSelect
                  v-model:value="task.missedFirePolicy"
                  :options="[
                    { label: '仅执行最新周期', value: 'RUN_LATEST' },
                    { label: '跳过漏执行周期', value: 'SKIP' },
                    { label: '按序补算', value: 'CATCH_UP' }
                  ]"
                />
              </NFormItem>
            </div>
          </NForm>
        </div>
      </section>
    </div>

    <ProcDryRunPreviewDrawer v-model:show="dryRunDrawerShow" :result="dryRunResult" />
  </div>
</template>
