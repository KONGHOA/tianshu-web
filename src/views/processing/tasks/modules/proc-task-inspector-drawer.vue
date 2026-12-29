<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { NButton, NDrawer, NDrawerContent, NInput, NSelect, NSpin, NSwitch } from 'naive-ui';
import { useThemeStore } from '@/store/modules/theme';
import { fetchGetProcTaskPipeline, fetchUpdateProcTaskDependency } from '@/service/api/processing';
import { formatRunStatus } from '../../utils/proc-copy';

defineOptions({ name: 'ProcTaskInspectorDrawer' });

const props = defineProps<{
  show: boolean;
  task: Api.Processing.ProcTask | null;
  canManageDep?: boolean;
  canRun?: boolean;
  runningTaskId?: CommonType.IdType | null;
  chainRunningTaskId?: CommonType.IdType | null;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'updated'): void;
  (e: 'openEditor', task: Api.Processing.ProcTask): void;
  (e: 'openVersions', task: Api.Processing.ProcTask): void;
  (e: 'openTranscode', task: Api.Processing.ProcTask): void;
  (e: 'openLogs', task: Api.Processing.ProcTask): void;
  (e: 'runNow', task: Api.Processing.ProcTask): void;
  (e: 'chainRun', task: Api.Processing.ProcTask): void;
  (e: 'openSyncJob', jobId: CommonType.IdType): void;
  (e: 'openDownstreamTask', node: Api.Processing.ProcPipelineNode): void;
}>();

const themeStore = useThemeStore();
const loading = ref(false);
const savingPolicy = ref(false);
const pipeline = ref<Api.Processing.ProcPipelineStrip | null>(null);

const policyForm = reactive({
  dependencyMode: 'MANUAL',
  microBatchIntervalMin: 15,
  onUpstreamFailed: 'WAIT_RETRY_WINDOW',
  failureWaitMinutes: 30,
  requireReconcilePass: true,
  skipIfZeroRows: true,
  enabled: true,
  cronExpr: ''
});

const isSingleStd = computed(() => (props.task?.taskMode || 'SINGLE_STD') === 'SINGLE_STD');
const primaryUpstream = computed(() => pipeline.value?.upstreams?.[0] || null);
const isUpstreamCdc = computed(() => Boolean(primaryUpstream.value?.isRealtime));
const isPublished = computed(() => {
  const t = props.task;
  if (!t) return false;
  return (t.currentVersion ?? 0) > 0 || ['PUBLISHED', 'ONLINE', 'OFFLINE'].includes(String(t.status || ''));
});

const canTriggerChainRun = computed(() =>
  Boolean(props.canRun && isSingleStd.value && isPublished.value && primaryUpstream.value && !isUpstreamCdc.value)
);

const modeOptions = computed(() => {
  if (!primaryUpstream.value) {
    return [
      { label: '独立定时调度', value: 'CRON' },
      { label: '仅手动触发', value: 'MANUAL' }
    ];
  }
  if (isUpstreamCdc.value) {
    return [
      { label: '实时水位微批（推荐）', value: 'WATERMARK_MICRO_BATCH' },
      { label: '独立定时调度', value: 'CRON' },
      { label: '仅手动触发', value: 'MANUAL' }
    ];
  }
  return [
    { label: '批同步完成后自动触发（推荐）', value: 'EVENT_AFTER_SUCCESS' },
    { label: '独立定时调度', value: 'CRON' },
    { label: '仅手动触发', value: 'MANUAL' }
  ];
});

const failPolicyOptions = [
  { label: '等待上游重试窗口', value: 'WAIT_RETRY_WINDOW' },
  { label: '立即阻断并告警', value: 'BLOCK_IMMEDIATELY' }
];

const intervalOptions = [
  { label: '每 5 分钟', value: 5 },
  { label: '每 15 分钟', value: 15 },
  { label: '每 30 分钟', value: 30 },
  { label: '每 60 分钟', value: 60 }
];

async function loadPipeline() {
  if (!props.show || !props.task?.taskId) return;
  loading.value = true;
  try {
    const res = await fetchGetProcTaskPipeline(props.task.taskId);
    if (!res.error && res.data) {
      pipeline.value = res.data;
      const p = res.data.policy;
      policyForm.dependencyMode = p.dependencyMode || 'MANUAL';
      policyForm.microBatchIntervalMin = p.microBatchIntervalMin || 15;
      policyForm.onUpstreamFailed = p.onUpstreamFailed || 'WAIT_RETRY_WINDOW';
      policyForm.failureWaitMinutes = p.failureWaitMinutes || 30;
      policyForm.requireReconcilePass = Boolean(p.requireReconcilePass);
      policyForm.skipIfZeroRows = Boolean(p.skipIfZeroRows);
      policyForm.enabled = Boolean(p.enabled);
      policyForm.cronExpr = p.cronExpr || '';
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.show, props.task?.taskId],
  () => {
    if (props.show && props.task?.taskId) {
      loadPipeline();
    }
  },
  { immediate: true }
);

async function savePolicy() {
  if (!props.task?.taskId) return;
  savingPolicy.value = true;
  try {
    const res = await fetchUpdateProcTaskDependency(props.task.taskId, {
      dependencyMode: policyForm.dependencyMode,
      microBatchIntervalMin: policyForm.microBatchIntervalMin,
      onUpstreamFailed: policyForm.onUpstreamFailed,
      failureWaitMinutes: policyForm.failureWaitMinutes,
      requireReconcilePass: policyForm.requireReconcilePass,
      skipIfZeroRows: policyForm.skipIfZeroRows,
      enabled: policyForm.enabled,
      cronExpr: policyForm.dependencyMode === 'CRON' ? policyForm.cronExpr : undefined
    });
    if (!res.error && res.data) {
      pipeline.value = res.data;
      window.$message?.success('上下游依赖联动策略已保存生效');
      emit('updated');
    }
  } finally {
    savingPolicy.value = false;
  }
}

function depStatusBadge(status?: string) {
  switch (status) {
    case 'READY':
      return { cls: 'proc-pill-ok', label: '上游已就绪' };
    case 'CDC_HEALTHY':
      return { cls: 'proc-pill-ok', label: '实时流正常' };
    case 'BLOCKED':
      return { cls: 'proc-pill-err', label: '上游失败阻断' };
    case 'CDC_ALERT':
      return { cls: 'proc-pill-err', label: '实时流异常' };
    case 'RECONCILE_DIFF':
      return { cls: 'proc-pill-warn', label: '对账差异阻断' };
    case 'WAITING':
      return { cls: 'proc-pill-neutral', label: '等待上游' };
    default:
      return { cls: 'proc-pill-neutral', label: '未关联上游' };
  }
}

function formatShortTime(ts?: string) {
  if (!ts) return '—';
  return ts.length >= 16 ? ts.slice(5, 16) : ts;
}
</script>

<template>
  <NDrawer :show="show" width="min(480px, 94vw)" placement="right" @update:show="v => emit('update:show', v)">
    <NDrawerContent v-if="task" :title="task.taskName" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 顶部编码与核心双态胶囊 -->
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="font-mono proc-ink-3">{{ task.taskCode }}</span>
          <span class="proc-pill proc-pill-neutral">v{{ task.currentVersion ?? 0 }}</span>
          <span
            class="proc-pill"
            :class="depStatusBadge(pipeline?.current?.lastDependencyStatus || task.lastDependencyStatus).cls"
          >
            {{ depStatusBadge(pipeline?.current?.lastDependencyStatus || task.lastDependencyStatus).label }}
          </span>
        </div>

        <NSpin :show="loading">
          <div class="flex flex-col gap-3.5">
            <!-- 1 跳迷你依赖链路条（无需画布、一眼看懂上下游） -->
            <section class="proc-recessed flex flex-col gap-2.5 p-3">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold proc-ink-1">上下游依赖链路（1 跳视图）</span>
                <span class="text-[11px] proc-ink-3">
                  {{ pipeline?.upstreams?.length || 0 }} 上游 · {{ pipeline?.downstreams?.length || 0 }} 下游
                </span>
              </div>

              <div class="grid grid-cols-1 gap-2">
                <!-- 上游区 -->
                <div class="rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-2.5">
                  <div class="mb-1.5 text-[11px] font-medium proc-ink-3">
                    {{ isSingleStd ? '上游同步任务' : '上游融合来源' }}
                  </div>
                  <div v-if="!pipeline?.upstreams?.length" class="text-xs proc-ink-3">
                    暂未绑定上游任务（可独立定时或手动运行）
                  </div>
                  <div v-else class="flex flex-col gap-1.5">
                    <div
                      v-for="up in pipeline.upstreams"
                      :key="`${up.domain}-${up.taskId}`"
                      class="flex items-center justify-between gap-2 text-xs"
                    >
                      <div class="flex min-w-0 items-center gap-1.5">
                        <span
                          class="proc-pill !px-1.5 !py-0 !text-[10.5px]"
                          :class="up.isRealtime ? 'proc-pill-ok' : 'proc-pill-accent'"
                        >
                          {{ up.domain === 'INTEGRATION' ? (up.isRealtime ? '实时' : '批同步') : '标准化' }}
                        </span>
                        <button
                          type="button"
                          class="cursor-pointer truncate border-0 bg-transparent p-0 text-left font-medium proc-ink-1 hover:text-[var(--proc-accent)]"
                          :title="up.taskName"
                          @click="
                            up.domain === 'INTEGRATION'
                              ? emit('openSyncJob', up.taskId)
                              : emit('openDownstreamTask', up)
                          "
                        >
                          {{ up.taskName }}
                        </button>
                      </div>
                      <span class="shrink-0 font-mono text-[11px] proc-ink-3 proc-tabular">
                        {{ formatRunStatus(up.lastRunStatus) }} · {{ formatShortTime(up.lastRunTime) }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- 流向连接线 -->
                <div class="flex items-center justify-center gap-2 text-[11px] proc-ink-3">
                  <icon-carbon-arrow-down class="text-13px text-[var(--proc-accent)]" />
                  <span class="truncate font-mono">
                    {{ pipeline?.current?.sourceTable || task.sourceTableName || '来源表' }}
                  </span>
                </div>

                <!-- 当前任务节点 -->
                <div
                  class="rounded-lg border border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] p-2.5 text-xs"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-[var(--proc-accent)]">
                      当前：{{ isSingleStd ? '单表标准化' : '多表融合' }}
                    </span>
                    <span class="font-mono text-[11px] proc-ink-2">
                      {{ formatRunStatus(task.lastRunStatus) }} · {{ formatShortTime(task.lastRunTime) }}
                    </span>
                  </div>
                  <div class="mt-1 truncate font-mono text-[11px] proc-ink-2">
                    目标表：{{ pipeline?.current?.targetTable || task.targetTableName || '待建表' }}
                  </div>
                </div>

                <!-- 下游消费区 -->
                <div
                  v-if="pipeline?.downstreams?.length"
                  class="flex items-center justify-center gap-2 text-[11px] proc-ink-3"
                >
                  <icon-carbon-arrow-down class="text-13px proc-ink-3" />
                  <span>被 {{ pipeline.downstreams.length }} 个下游任务消费</span>
                </div>
                <div
                  v-if="pipeline?.downstreams?.length"
                  class="rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-2.5"
                >
                  <div class="flex flex-col gap-1.5">
                    <div
                      v-for="dn in pipeline.downstreams.slice(0, 4)"
                      :key="String(dn.taskId)"
                      class="flex items-center justify-between gap-2 text-xs"
                    >
                      <button
                        type="button"
                        class="cursor-pointer truncate border-0 bg-transparent p-0 text-left font-medium proc-ink-1 hover:text-[var(--proc-accent)]"
                        @click="emit('openDownstreamTask', dn)"
                      >
                        {{ dn.taskName }}
                      </button>
                      <span class="proc-pill proc-pill-neutral !text-[10.5px]">
                        {{ dn.taskMode === 'FUSION_MATRIX' ? '多表融合' : '加工任务' }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- 最近一键联跑两段进度条 -->
            <section v-if="pipeline?.latestChainRun" class="proc-recessed flex flex-col gap-2 p-3 text-xs">
              <div class="flex items-center justify-between">
                <span class="font-semibold proc-ink-1">最近联跑进度</span>
                <span class="font-mono text-[11px] proc-ink-3">{{ pipeline.latestChainRun.chainRunId }}</span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div class="rounded-md border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2.5 py-2">
                  <div class="text-[11px] proc-ink-3">① 上游同步</div>
                  <div class="mt-0.5 font-medium proc-ink-1">
                    {{ formatRunStatus(pipeline.latestChainRun.syncStatus) }}
                    <span class="ml-1 font-mono text-[11px] proc-ink-3">
                      {{ (pipeline.latestChainRun.syncWriteRows ?? 0).toLocaleString() }} 行
                    </span>
                  </div>
                </div>
                <div class="rounded-md border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2.5 py-2">
                  <div class="text-[11px] proc-ink-3">② 本单表标准化</div>
                  <div class="mt-0.5 font-medium proc-ink-1">
                    {{ formatRunStatus(pipeline.latestChainRun.stdStatus) }}
                    <span class="ml-1 font-mono text-[11px] proc-ink-3">
                      {{ (pipeline.latestChainRun.stdTargetRows ?? 0).toLocaleString() }} 行
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <!-- 原地依赖联动策略配置（单表标准化专属） -->
            <section v-if="isSingleStd" class="proc-recessed flex flex-col gap-2.5 p-3 text-xs">
              <div class="flex items-center justify-between">
                <span class="font-semibold proc-ink-1">上游依赖与触发策略</span>
                <NSwitch
                  v-if="primaryUpstream"
                  v-model:value="policyForm.enabled"
                  size="small"
                  :disabled="!canManageDep"
                />
              </div>

              <div
                v-if="isUpstreamCdc"
                class="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11.5px] text-emerald-700 dark:text-emerald-300"
              >
                上游为常驻实时同步流，系统已自动引导采用「实时水位微批」，无新数据时零开销自动跳过。
              </div>

              <div class="grid grid-cols-[110px_1fr] items-center gap-y-2.5">
                <span class="proc-ink-2">触发模式</span>
                <NSelect
                  v-model:value="policyForm.dependencyMode"
                  size="small"
                  :disabled="!canManageDep"
                  :options="modeOptions"
                />

                <template v-if="policyForm.dependencyMode === 'WATERMARK_MICRO_BATCH'">
                  <span class="proc-ink-2">微批巡检间隔</span>
                  <NSelect
                    v-model:value="policyForm.microBatchIntervalMin"
                    size="small"
                    :disabled="!canManageDep"
                    :options="intervalOptions"
                  />
                </template>

                <template v-if="policyForm.dependencyMode === 'CRON'">
                  <span class="proc-ink-2">定时表达式</span>
                  <NInput
                    v-model:value="policyForm.cronExpr"
                    size="small"
                    :disabled="!canManageDep"
                    placeholder="如 0 0 2 * * ?"
                  />
                </template>

                <template v-if="primaryUpstream && policyForm.dependencyMode === 'EVENT_AFTER_SUCCESS'">
                  <span class="proc-ink-2">上游失败处置</span>
                  <NSelect
                    v-model:value="policyForm.onUpstreamFailed"
                    size="small"
                    :disabled="!canManageDep"
                    :options="failPolicyOptions"
                  />

                  <span class="proc-ink-2">对账差异硬阻断</span>
                  <NSwitch v-model:value="policyForm.requireReconcilePass" size="small" :disabled="!canManageDep" />

                  <span class="proc-ink-2">0 行增量跳过</span>
                  <NSwitch v-model:value="policyForm.skipIfZeroRows" size="small" :disabled="!canManageDep" />
                </template>
              </div>

              <div v-if="canManageDep" class="flex justify-end pt-1">
                <NButton size="tiny" type="primary" secondary :loading="savingPolicy" @click="savePolicy">
                  保存联动策略
                </NButton>
              </div>
            </section>

            <!-- 概览与审计信息 -->
            <section class="proc-recessed flex flex-col gap-2 p-3 text-xs">
              <div class="font-semibold proc-ink-1">治理属性与责任信息</div>
              <div class="grid grid-cols-[92px_1fr] gap-y-2 proc-tabular">
                <span class="proc-ink-3">责任人</span>
                <span class="proc-ink-1">{{ task.ownerName || '未指定' }}</span>

                <span class="proc-ink-3">今日产出</span>
                <span class="font-mono proc-ink-1">{{ (task.todayTargetRows ?? 0).toLocaleString() }} 行</span>

                <span class="proc-ink-3">代码转换率</span>
                <div>
                  <button
                    v-if="(task.codeColCount ?? 0) > 0"
                    type="button"
                    class="cursor-pointer border-0 bg-transparent p-0 text-xs text-[var(--proc-accent)] hover:underline"
                    @click="emit('openTranscode', task)"
                  >
                    {{
                      task.codeTranslationRate !== null && task.codeTranslationRate !== undefined
                        ? `${Number(task.codeTranslationRate).toFixed(1)}%（查看 ${task.codeColCount} 列详情）`
                        : `待统计（${task.codeColCount} 个代码列）`
                    }}
                  </button>
                  <span v-else class="proc-ink-3">无代码列</span>
                </div>

                <span class="proc-ink-3">归属目录</span>
                <span class="proc-ink-2">{{ task.upstreamGroupBreadcrumb || '—' }}</span>

                <span class="proc-ink-3">最近更新</span>
                <span class="font-mono proc-ink-2">{{ formatShortTime(task.updateTime) }}</span>
              </div>
            </section>
          </div>
        </NSpin>
      </div>

      <template #footer>
        <div class="flex w-full flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <NButton size="small" secondary @click="emit('openVersions', task)">版本快照</NButton>
            <NButton size="small" secondary @click="emit('openLogs', task)">运行日志</NButton>
          </div>
          <div class="flex items-center gap-1.5">
            <NButton
              v-if="canTriggerChainRun"
              size="small"
              secondary
              type="info"
              :loading="String(chainRunningTaskId) === String(task.taskId)"
              @click="emit('chainRun', task)"
            >
              一键联跑
            </NButton>
            <NButton
              v-else-if="canRun && isPublished"
              size="small"
              secondary
              :loading="String(runningTaskId) === String(task.taskId)"
              @click="emit('runNow', task)"
            >
              立即运行
            </NButton>
            <NButton size="small" type="primary" @click="emit('openEditor', task)">
              {{ isSingleStd ? '进入向导' : '进入矩阵' }}
            </NButton>
          </div>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
