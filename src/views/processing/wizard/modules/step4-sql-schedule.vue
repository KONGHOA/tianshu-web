<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { fetchCompileProcSql, fetchDryRunProcTask, fetchPreviewProcCron } from '@/service/api/processing';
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

const compiling = ref(false);
const dryRunning = ref(false);
const previewingCron = ref(false);
const activeSqlTab = ref<'main' | 'quarantine' | 'reconcile' | 'crosswalk'>('main');
const compileResult = ref<Api.Processing.CompiledSqlResult | null>(null);
const cronPreviewTimes = ref<string[]>([]);

const dryRunDrawerShow = ref(false);
const dryRunResult = ref<Api.Processing.DryRunResult | null>(null);

const cronPresets = [
  { label: '每日凌晨 2:00 (T+1)', value: '0 0 2 * * ?' },
  { label: '每小时整点', value: '0 0 * * * ?' },
  { label: '每 30 分钟', value: '0 0/30 * * * ?' },
  { label: '每周一凌晨 3:00', value: '0 0 3 ? * MON' }
];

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
        title: 'QUARANTINE · 问题数据旁路隔离 SQL',
        dotClass: 'bg-amber-400',
        textClass: 'text-amber-200',
        content: task.value.compiledQuarantineSql || '-- 暂无隔离分流脚本'
      };
    case 'reconcile':
      return {
        title: 'RECONCILE · 标化守恒统计 SQL',
        dotClass: 'bg-sky-400',
        textClass: 'text-sky-200',
        content: task.value.compiledReconcileSql || '-- 暂无守恒统计脚本'
      };
    case 'crosswalk':
      return {
        title: 'CROSSWALK · 大码表对照脚本',
        dotClass: 'bg-violet-400',
        textClass: 'text-violet-200',
        content: task.value.compiledCrosswalkSql || '-- 未涉及大码表对照物化'
      };
    default:
      return {
        title: 'MAIN ELT · 主清洗入库 SQL',
        dotClass: 'bg-emerald-400',
        textClass: 'text-emerald-300/95',
        content: task.value.compiledMainSql || '-- 点击「重新生成 SQL」自动编译清洗标化脚本'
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
  <div class="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
    <!-- 左栏：加工模式、写入策略、质量熔断与离线调度配置 -->
    <div class="xl:col-span-5">
      <NCard size="small" title="加工执行策略与离线定时调度" :bordered="true" class="h-full rounded-xl">
        <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3.5">
          <!-- 分组 1：执行模式与写入策略 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="mb-2.5 text-xs font-semibold text-slate-700 dark:text-neutral-200">执行模式与写入方式</div>

            <div class="space-y-3">
              <NFormItem label="数据处理执行模式">
                <div class="flex w-full flex-col gap-1.5">
                  <NRadioGroup v-model:value="task.processMode" size="small" class="!flex w-full">
                    <NRadioButton value="OFFLINE" class="flex-1 text-center">离线批量处理</NRadioButton>
                    <NRadioButton value="REALTIME" disabled class="flex-1 text-center">
                      实时流式（二期开放）
                    </NRadioButton>
                  </NRadioGroup>
                  <span class="text-[11px] leading-4 text-slate-400">
                    一期聚焦标准数仓原生离线批量加工闭环，实时流式将于二期接入流计算集群后开放
                  </span>
                </div>
              </NFormItem>

              <div
                class="grid grid-cols-1 gap-3"
                :class="task.writeMode === 'INCREMENTAL_APPEND' ? 'md:grid-cols-2' : ''"
              >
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
          </div>

          <!-- 分组 2：去重策略与质量熔断保护 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="mb-2.5 text-xs font-semibold text-slate-700 dark:text-neutral-200">去重与质量保护红线</div>

            <div class="space-y-3">
              <div
                class="rounded-md border px-3 py-2.5 transition-colors"
                :class="
                  task.dedupEnabled === '1'
                    ? 'border-blue-100 bg-blue-50/50 dark:border-blue-900/40 dark:bg-blue-950/25'
                    : 'border-slate-200/70 bg-white/70 dark:border-neutral-800 dark:bg-neutral-900/60'
                "
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex flex-col">
                    <span class="text-xs font-medium text-slate-700 dark:text-neutral-200">
                      启用窗口主键去重 (ROW_NUMBER)
                    </span>
                    <span class="text-[11px] text-slate-400">按业务主键分组保新，自动剔除重复记录</span>
                  </div>
                  <NSwitch v-model:value="task.dedupEnabled" checked-value="1" unchecked-value="0" size="small" />
                </div>

                <div
                  v-if="task.dedupEnabled === '1'"
                  class="mt-3 grid grid-cols-1 gap-3 border-t border-blue-100/80 pt-3 sm:grid-cols-2 dark:border-blue-900/40"
                >
                  <NFormItem label="去重业务主键列">
                    <NSelect
                      v-model:value="dedupPartitionCols"
                      multiple
                      filterable
                      :options="targetColOptions"
                      placeholder="选择去重列"
                    />
                  </NFormItem>
                  <NFormItem label="保新排序时间列">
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
                <NFormItem label="脏数据率熔断阈值 (%)">
                  <NInputNumber
                    v-model:value="task.dirtyCircuitThreshold"
                    :min="1"
                    :max="100"
                    :step="1"
                    placeholder="默认 20%"
                    class="w-full"
                  />
                </NFormItem>
                <NFormItem label="单批问题隔离上限 (行)">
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
          </div>

          <!-- 分组 3：离线定时调度策略 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="mb-2.5 text-xs font-semibold text-slate-700 dark:text-neutral-200">离线定时调度策略</div>

            <div class="space-y-3">
              <NFormItem label="触发模式">
                <NRadioGroup v-model:value="task.triggerMode" size="small" class="!flex w-full">
                  <NRadioButton value="CRON" class="flex-1 text-center">按 Cron 定时周期调度</NRadioButton>
                  <NRadioButton value="MANUAL" class="flex-1 text-center">仅人工手动触发</NRadioButton>
                </NRadioGroup>
              </NFormItem>

              <div
                v-if="task.triggerMode !== 'CRON'"
                class="rounded-md bg-white/80 px-3 py-2 text-[11px] leading-5 text-slate-500 dark:bg-neutral-900/70 dark:text-neutral-400"
              >
                当前为人工触发模式，任务发布后可在「数据处理任务」或「任务运维」页随时按需执行与历史补数。
              </div>

              <template v-else>
                <div class="flex flex-wrap gap-1.5">
                  <NTag
                    v-for="p in cronPresets"
                    :key="p.value"
                    size="small"
                    :bordered="false"
                    :type="task.cronExpr === p.value ? 'primary' : 'default'"
                    class="cursor-pointer"
                    @click="task.cronExpr = p.value"
                  >
                    {{ p.label }}
                  </NTag>
                </div>

                <NFormItem label="Cron 定时表达式">
                  <div class="flex w-full gap-2">
                    <NInput v-model:value="task.cronExpr" placeholder="如：0 0 2 * * ?" class="flex-1 font-mono" />
                    <NButton size="small" secondary :loading="previewingCron" @click="handlePreviewCron">
                      预览近 5 次
                    </NButton>
                  </div>
                </NFormItem>

                <div
                  v-if="cronPreviewTimes.length"
                  class="rounded-md border border-sky-100 bg-sky-50/50 p-2.5 text-xs dark:border-sky-900/40 dark:bg-sky-950/25"
                >
                  <div class="mb-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                    预计最近 5 次触发时间：
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <NTag v-for="t in cronPreviewTimes" :key="t" size="tiny" type="info" :bordered="false">
                      {{ t }}
                    </NTag>
                  </div>
                </div>

                <div class="grid grid-cols-3 gap-2.5">
                  <NFormItem label="失败重试次数">
                    <NInputNumber v-model:value="task.retryTimes" :min="0" :max="5" class="w-full" />
                  </NFormItem>
                  <NFormItem label="超时阈值(分)">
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
          </div>
        </NForm>
      </NCard>
    </div>

    <!-- 右栏：自动生成 4 合 1 清洗 SQL 与 20 条零落表试跑 -->
    <div class="xl:col-span-7">
      <NCard
        size="small"
        title="自动生成清洗标化 SQL 与安全试跑验证"
        :bordered="true"
        class="h-full rounded-xl"
        content-class="flex h-full flex-col"
      >
        <template #header-extra>
          <NSpace :size="8">
            <NButton size="small" secondary :loading="compiling" @click="handleCompileSql">重新生成 SQL</NButton>
            <NButton size="small" type="success" :loading="dryRunning" @click="handleDryRun">试跑 20 条预览</NButton>
          </NSpace>
        </template>

        <!-- 编译统计与上次试跑快捷条 -->
        <div v-if="compileResult || dryRunResult" class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div v-if="compileResult" class="flex flex-wrap gap-1.5">
            <NTag size="small" type="info" :bordered="false">
              清洗规则字段 {{ compileResult.cleanRuleColumnCount }} 个
            </NTag>
            <NTag size="small" type="success" :bordered="false">
              内联轻量转码 {{ compileResult.inlineCodeSetCount }} 个
            </NTag>
            <NTag size="small" type="warning" :bordered="false">
              大码表广播关联 {{ compileResult.lookupCodeSetCount }} 个
            </NTag>
          </div>
          <NButton
            v-if="dryRunResult"
            size="tiny"
            secondary
            :type="dryRunResult.success ? 'success' : 'error'"
            @click="dryRunDrawerShow = true"
          >
            {{ dryRunResult.success ? `查看试跑报告（${dryRunResult.sampleCount} 行）` : '查看试跑异常' }}
          </NButton>
        </div>

        <NTabs v-model:value="activeSqlTab" size="small" type="line" class="mb-2">
          <NTabPane name="main" tab="主清洗入库 SQL" />
          <NTabPane name="quarantine" tab="问题数据旁路隔离 SQL" />
          <NTabPane name="reconcile" tab="标化守恒统计 SQL" />
          <NTabPane name="crosswalk" tab="大码表对照脚本" />
        </NTabs>

        <!-- 专家编辑工具条（仅主清洗 SQL 显示） -->
        <div
          v-if="activeSqlTab === 'main'"
          class="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-1.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
        >
          <div class="flex items-center gap-2">
            <NTag size="tiny" :bordered="false" :type="task.customSqlOverride === '1' ? 'warning' : 'info'">
              {{ task.customSqlOverride === '1' ? '自定义覆盖已开启' : '系统自动编译' }}
            </NTag>
            <span class="text-slate-500 dark:text-neutral-400">
              {{
                task.customSqlOverride === '1'
                  ? '发布与执行将以当前手工编辑的 SQL 为准'
                  : '支持开启专家模式对主清洗 SQL 手工微调'
              }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-slate-600 dark:text-neutral-300">专家模式编辑</span>
            <NSwitch v-model:value="task.customSqlOverride" checked-value="1" unchecked-value="0" size="small" />
          </div>
        </div>

        <!-- 统一 IDE 风格代码预览 / 编辑容器 -->
        <div class="flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900">
          <div class="flex items-center justify-between border-b border-slate-700/70 bg-slate-800/90 px-3.5 py-2">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-full" :class="activeSqlMeta.dotClass" />
              <span class="font-mono text-[11px] font-medium text-slate-200">{{ activeSqlMeta.title }}</span>
            </div>
            <NButton
              size="tiny"
              quaternary
              class="!text-slate-300 hover:!text-white"
              @click="copySql(activeSqlMeta.content)"
            >
              复制 SQL
            </NButton>
          </div>

          <div
            v-if="activeSqlTab === 'main' && task.customSqlOverride === '1'"
            class="flex-1 bg-white p-2 dark:bg-neutral-950"
          >
            <NInput
              v-model:value="task.compiledMainSql"
              type="textarea"
              :autosize="{ minRows: 18, maxRows: 24 }"
              class="font-mono text-xs"
            />
          </div>
          <pre
            v-else
            class="min-h-[400px] max-h-[520px] flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-[12.5px] leading-6"
            :class="activeSqlMeta.textClass"
            >{{ activeSqlMeta.content }}</pre
          >
        </div>
      </NCard>
    </div>

    <ProcDryRunPreviewDrawer v-model:show="dryRunDrawerShow" :result="dryRunResult" />
  </div>
</template>
