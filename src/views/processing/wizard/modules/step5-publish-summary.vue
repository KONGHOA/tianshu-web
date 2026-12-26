<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { fetchPublishProcTask, fetchRunProcTaskNow } from '@/service/api/processing';
import { useAuth } from '@/hooks/business/auth';
import ProcTaskTranscodeReportDrawer from '../../components/task-transcode-report-drawer.vue';

defineOptions({ name: 'ProcStep5PublishSummary' });

interface Props {
  task: Api.Processing.ProcTask;
  columns: Api.Processing.ProcTaskColumn[];
  ddlCfg: Api.Processing.ProcTaskTargetDdl;
  pendingApprovalCount: number;
  lastDryRun?: Api.Processing.DryRunResult | null;
}

const props = withDefaults(defineProps<Props>(), {
  lastDryRun: null
});
const emit = defineEmits<{
  (e: 'published', version: Api.Processing.ProcTaskVersion): void;
  (e: 'goStep', step: number): void;
}>();

const router = useRouter();
const { hasAuth } = useAuth();
const canPublishAuth = computed(() => hasAuth('processing:task:publish'));
const canRunAuth = computed(() => hasAuth('processing:task:run'));
const publishRemark = ref('');
const enableScheduleImmediately = ref(props.task.triggerMode === 'CRON');
const publishing = ref(false);
const running = ref(false);
const publishedVersion = ref<Api.Processing.ProcTaskVersion | null>(null);
const lastRunInstance = ref<Api.Processing.ProcTaskInstance | null>(null);
const transcodeReportShow = ref(false);

const codeColCount = computed(
  () => props.columns.filter(c => c.included !== '0' && c.isPublicCol !== '1' && c.codeSetId != null).length
);

const checklist = computed(() => {
  const bizCols = props.columns.filter(c => c.included !== '0' && c.isPublicCol !== '1');
  const alignedCount = bizCols.filter(c => c.deId != null && c.stdApprovalStatus === 'APPROVED').length;
  const ddlReady = props.ddlCfg.executeStatus === 'SUCCESS' || props.ddlCfg.executeStatus === 'ALTERED';
  const sqlCompiled = Boolean(props.task.compiledMainSql?.trim());
  const dryRunFailed = props.lastDryRun != null && !props.lastDryRun.success;
  return [
    {
      title: '数据元与限定词审批门禁',
      passed: props.pendingApprovalCount === 0,
      blocking: true,
      targetStep: 2,
      detail:
        props.pendingApprovalCount === 0
          ? '所有业务字段引用的数据元及限定词均已审批生效'
          : `仍有 ${props.pendingApprovalCount} 个字段处于待审批或已退回状态`
    },
    {
      title: '目标 Doris 标准表就绪状态',
      passed: ddlReady,
      blocking: true,
      targetStep: 3,
      detail: ddlReady
        ? `目标表 ${props.ddlCfg.targetDbName}.${props.ddlCfg.targetTableName} 已物理创建完成`
        : `目标表 ${props.ddlCfg.targetDbName || '-'}.${props.ddlCfg.targetTableName || '-'} 尚未执行建表`
    },
    {
      title: '清洗标化 SQL 编译与试跑验证',
      passed: sqlCompiled && !dryRunFailed,
      blocking: true,
      targetStep: 4,
      detail: !sqlCompiled
        ? '尚未生成清洗标化 SQL'
        : dryRunFailed
          ? `最近一次试跑失败：${props.lastDryRun?.message || '请修正后重新试跑'}`
          : props.lastDryRun?.success
            ? `清洗 SQL 就绪且试跑通过（抽样 ${props.lastDryRun.sampleCount} 行，合规 ${props.lastDryRun.validCount} 行）`
            : '主清洗、问题隔离与守恒统计 SQL 已就绪（建议先试跑 20 条预览）'
    },
    {
      title: '全字段标准化对标门禁',
      passed: bizCols.length > 0 && alignedCount === bizCols.length,
      blocking: true,
      targetStep: 2,
      detail:
        bizCols.length === 0
          ? '请至少保留 1 个参与标准化的业务字段并完成数据元对标'
          : alignedCount === bizCols.length
            ? `全部 ${alignedCount} / ${bizCols.length} 个入标字段均已对标（100%）；公共管理列：${props.task.includePublicCols === '0' ? '关闭' : '已开启'}`
            : `已对标 ${alignedCount} / ${bizCols.length} 个入标字段，仍有 ${bizCols.length - alignedCount} 个未完成`
    },
    {
      title: '表级标准化属性与分级分类回写',
      passed: Boolean(props.task.stdDisplayName && props.task.stdAcquireModeCode),
      blocking: false,
      targetStep: 1,
      detail: `采集手段：${props.task.stdAcquireModeCode || '未填'} · 共享类型：${props.task.stdShareType || '未填'} · 保存期限：${props.task.stdRetentionPeriod || '永久'}`
    }
  ];
});

const blockingFailCount = computed(() => checklist.value.filter(item => item.blocking && !item.passed).length);
const canPublish = computed(() => blockingFailCount.value === 0);

async function handlePublish() {
  if (!props.task.taskId) {
    window.$message?.warning('请先保存草稿后再发布');
    return;
  }
  if (!canPublish.value) {
    window.$message?.warning('请先处理阻塞项体检问题后再发布');
    return;
  }
  publishing.value = true;
  try {
    const res = await fetchPublishProcTask(
      props.task.taskId,
      publishRemark.value.trim() || '向导配置完成发布',
      enableScheduleImmediately.value
    );
    if (!res.error && res.data) {
      publishedVersion.value = res.data;
      window.$message?.success(`任务已正式发布为版本 v${res.data.versionNo}！`);
      emit('published', res.data);
    }
  } finally {
    publishing.value = false;
  }
}

async function handleRunNow() {
  if (!props.task.taskId) return;
  running.value = true;
  try {
    const res = await fetchRunProcTaskNow(props.task.taskId);
    if (!res.error && res.data) {
      lastRunInstance.value = res.data;
      window.$message?.success(`手动执行完成（批次 ${res.data.batchNo}），状态：${res.data.status}`);
    }
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-[880px] w-full flex flex-col gap-3.5">
    <section
      class="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <!-- 顶部状态摘要 -->
      <header
        class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">发布前合规体检</span>
        <span
          class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
          :class="
            canPublish
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
          "
        >
          <span class="h-1.5 w-1.5 rounded-full" :class="canPublish ? 'bg-emerald-500' : 'bg-rose-500'" />
          {{ canPublish ? '体检通过 · 可发布上线' : `${blockingFailCount} 项阻塞待处理` }}
        </span>
      </header>

      <!-- 扁平发丝线体检清单（告别 5 块彩虹卡片堆砌） -->
      <div class="divide-y divide-slate-100 dark:divide-neutral-800/80">
        <div v-for="item in checklist" :key="item.title" class="flex items-start justify-between gap-4 px-4 py-3">
          <div class="min-w-0 flex items-start gap-2.5">
            <icon-carbon-checkmark-filled v-if="item.passed" class="mt-0.5 shrink-0 text-16px text-emerald-500" />
            <icon-carbon-misuse-outline v-else-if="item.blocking" class="mt-0.5 shrink-0 text-16px text-rose-500" />
            <icon-carbon-warning-alt v-else class="mt-0.5 shrink-0 text-16px text-amber-500" />
            <div class="min-w-0">
              <div class="text-[13px] text-slate-900 font-medium dark:text-neutral-100">{{ item.title }}</div>
              <div class="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">{{ item.detail }}</div>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <span
              class="text-xs font-medium"
              :class="
                item.passed
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : item.blocking
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400'
              "
            >
              {{ item.passed ? '通过' : item.blocking ? '阻塞项' : '建议完善' }}
            </span>
            <NButton v-if="!item.passed" size="tiny" quaternary type="primary" @click="emit('goStep', item.targetStep)">
              去处理
            </NButton>
          </div>
        </div>
      </div>

      <!-- 发布参数配置 -->
      <div class="border-t border-slate-100 bg-slate-50/45 p-4 dark:border-neutral-800/80 dark:bg-neutral-900/35">
        <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3">
          <NFormItem label="版本发布说明">
            <NInput v-model:value="publishRemark" placeholder="如：完成首次全字段对标与清洗规则配置上线" />
          </NFormItem>

          <div
            v-if="task.triggerMode === 'CRON'"
            class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-950"
          >
            <div>
              <div class="text-xs text-slate-800 font-medium dark:text-neutral-200">发布后立即上线定时调度</div>
              <div class="mt-0.5 text-[11px] text-slate-400">
                按
                <span class="font-mono text-slate-600 dark:text-neutral-300">{{ task.cronExpr }}</span>
                自动执行周期加工并写入守恒对账单
              </div>
            </div>
            <NSwitch v-model:value="enableScheduleImmediately" size="small" />
          </div>
        </NForm>
      </div>

      <!-- 统一底部操作栏（等尺寸按钮，单一主操作） -->
      <footer
        class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <NButton size="small" quaternary @click="router.push({ name: 'processing_tasks' })">
          <template #icon>
            <icon-carbon-arrow-left />
          </template>
          返回任务清单
        </NButton>
        <NButton
          v-if="canPublishAuth"
          size="small"
          type="primary"
          :loading="publishing"
          :disabled="!canPublish"
          @click="handlePublish"
        >
          确认并发布正式版本
        </NButton>
      </footer>
    </section>

    <!-- 发布成功后快捷操作面板 -->
    <section
      v-if="publishedVersion"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/90 bg-emerald-50/55 px-4 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25"
    >
      <div class="flex items-start gap-2.5">
        <icon-carbon-checkmark-filled class="mt-0.5 shrink-0 text-18px text-emerald-600 dark:text-emerald-400" />
        <div>
          <div class="text-sm text-emerald-900 font-semibold dark:text-emerald-200">
            任务已正式发布为版本
            <span class="ml-1 font-mono">v{{ publishedVersion.versionNo }}</span>
          </div>
          <div class="mt-0.5 text-xs text-emerald-700/85 dark:text-emerald-300/80">
            版本快照已固化，表级治理属性与字段级血缘已准备就绪。
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <NButton v-if="canRunAuth" size="small" type="primary" :loading="running" @click="handleRunNow">
          <template #icon>
            <icon-carbon-play />
          </template>
          立即运行一次
        </NButton>
        <NButton
          v-if="codeColCount > 0 && task.taskId"
          size="small"
          secondary
          type="primary"
          @click="transcodeReportShow = true"
        >
          查看代码字段翻译率{{
            lastRunInstance?.transcodeMetricsJson?.overallRate != null
              ? ` (${Number(lastRunInstance.transcodeMetricsJson.overallRate).toFixed(1)}%)`
              : ''
          }}
        </NButton>
        <NButton
          size="small"
          secondary
          @click="
            router.push({
              path: '/governance/reconcile',
              query: { domain: 'PROCESSING', ...(task.taskId ? { ownerId: String(task.taskId) } : {}) }
            })
          "
        >
          查看对账台账
        </NButton>
        <NButton
          size="small"
          secondary
          @click="
            router.push({
              path: '/ops/instances',
              query: {
                domain: 'PROCESSING',
                ...(task.taskId ? { taskId: String(task.taskId), taskName: task.taskName || '' } : {}),
                timePreset: 'LAST_7D'
              }
            })
          "
        >
          任务运维监控
        </NButton>
      </div>
    </section>

    <ProcTaskTranscodeReportDrawer
      v-model:show="transcodeReportShow"
      :task-id="task.taskId ?? null"
      :task-name="task.taskName"
    />
  </div>
</template>
