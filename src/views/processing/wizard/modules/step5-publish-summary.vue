<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { fetchPublishProcTask, fetchRunProcTaskNow } from '@/service/api/processing';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import ProcTaskTranscodeReportDrawer from '../../components/task-transcode-report-drawer.vue';
import {
  formatAcquireMode,
  formatOrgLayer,
  formatRetentionPeriod,
  formatRunStatus,
  formatScheduleSummary,
  formatShareType,
  formatTableModel,
  formatWriteMode
} from '../../utils/proc-copy';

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

const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const { options: retentionOptions } = useDict('meta_retention_period');

const publishRemark = ref('');
const enableScheduleImmediately = ref(props.task.triggerMode === 'CRON');
const publishing = ref(false);
const running = ref(false);
const publishedVersion = ref<Api.Processing.ProcTaskVersion | null>(null);
const lastRunInstance = ref<Api.Processing.ProcTaskInstance | null>(null);
const transcodeReportShow = ref(false);

const bizCols = computed(() => props.columns.filter(c => c.included !== '0' && c.isPublicCol !== '1'));
const alignedCount = computed(
  () => bizCols.value.filter(c => c.deId != null && c.stdApprovalStatus === 'APPROVED').length
);

const codeColCount = computed(() => bizCols.value.filter(c => c.codeSetId != null).length);

const checklist = computed(() => {
  const ddlReady = props.ddlCfg.executeStatus === 'SUCCESS' || props.ddlCfg.executeStatus === 'ALTERED';
  const sqlCompiled = Boolean(props.task.compiledMainSql?.trim());
  const dryRunFailed = props.lastDryRun != null && !props.lastDryRun.success;
  const acquireLabel = formatAcquireMode(props.task.stdAcquireModeCode, acquireModeOptions.value);
  const shareLabel = formatShareType(props.task.stdShareType);
  const retentionLabel = formatRetentionPeriod(props.task.stdRetentionPeriod, retentionOptions.value);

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
      title: '目标标准表物理就绪状态',
      passed: ddlReady,
      blocking: true,
      targetStep: 3,
      detail: ddlReady
        ? `目标表 ${props.ddlCfg.targetDbName}.${props.ddlCfg.targetTableName} 已物理创建完成`
        : `目标表 ${props.ddlCfg.targetDbName || '-'}.${props.ddlCfg.targetTableName || '-'} 尚未执行建表`
    },
    {
      title: '标准化处理脚本生成与试运行验证',
      passed: sqlCompiled && !dryRunFailed,
      blocking: true,
      targetStep: 4,
      detail: !sqlCompiled
        ? '尚未生成标准化处理脚本'
        : dryRunFailed
          ? `最近一次试运行失败：${props.lastDryRun?.message || '请修正后重新试运行'}`
          : props.lastDryRun?.success
            ? `处理脚本就绪且试运行通过（抽样 ${props.lastDryRun.sampleCount} 行，合规 ${props.lastDryRun.validCount} 行）`
            : '主处理、问题库分流与对账统计脚本已就绪（建议先抽样试运行 20 条预览）'
    },
    {
      title: '全字段数据元对标核验',
      passed: bizCols.value.length > 0 && alignedCount.value === bizCols.value.length,
      blocking: true,
      targetStep: 2,
      detail:
        bizCols.value.length === 0
          ? '请至少保留 1 个参与标准化的业务字段并完成数据元对标'
          : alignedCount.value === bizCols.value.length
            ? `全部 ${alignedCount.value}/${bizCols.value.length} 个参与字段均已对标（100%）；公共数据项：${props.task.includePublicCols === '0' ? '关闭' : '已开启'}`
            : `已对标 ${alignedCount.value}/${bizCols.value.length} 个参与字段，仍有 ${bizCols.value.length - alignedCount.value} 个未完成`
    },
    {
      title: '表级目录属性与安全定级回写',
      passed: Boolean(props.task.stdDisplayName && props.task.stdAcquireModeCode),
      blocking: false,
      targetStep: 1,
      detail: `获取方式：${acquireLabel} · 共享类型：${shareLabel} · 存储周期：${retentionLabel}`
    }
  ];
});

const blockingFailCount = computed(() => checklist.value.filter(item => item.blocking && !item.passed).length);
const canPublish = computed(() => blockingFailCount.value === 0);

async function handlePublish() {
  if (!props.task.taskId) {
    window.$message?.warning('请先暂存草稿后再发布');
    return;
  }
  if (!canPublish.value) {
    window.$message?.warning('请先处理阻塞核验项后再发布');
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
      window.$message?.success(`任务已正式发布为版本 v${res.data.versionNo}`);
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
      window.$message?.success(`手动执行完成（批次 ${res.data.batchNo}）：${formatRunStatus(res.data.status)}`);
    }
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-[1180px] flex-col gap-4">
    <!-- 发布成功后闭环操作横幅（发布后跃升顶层，唯一主按钮「立即运行一次」） -->
    <section
      v-if="publishedVersion"
      class="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] px-5 py-4"
    >
      <div class="flex items-start gap-3">
        <icon-carbon-checkmark-filled class="mt-0.5 shrink-0 text-20px text-emerald-700 dark:text-emerald-400" />
        <div>
          <div class="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
            任务已正式发布为版本
            <span class="ml-1 font-mono proc-tabular">v{{ publishedVersion.versionNo }}</span>
          </div>
          <div class="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300">
            版本快照已固化，表级治理属性与字段级血缘链路已同步就绪；可随时点击上方步骤查看详情。
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          v-if="canRunAuth"
          type="button"
          class="proc-primary-btn !rounded-full !px-4"
          :disabled="running"
          @click="handleRunNow"
        >
          <icon-carbon-play class="text-14px" />
          <span>{{ running ? '运行中...' : '立即运行一次' }}</span>
        </button>
        <button
          v-if="codeColCount > 0 && task.taskId"
          type="button"
          class="proc-tool-btn !rounded-full"
          @click="transcodeReportShow = true"
        >
          代码转换率{{
            lastRunInstance?.transcodeMetricsJson?.overallRate != null
              ? ` (${Number(lastRunInstance.transcodeMetricsJson.overallRate).toFixed(1)}%)`
              : ''
          }}
        </button>
        <button
          type="button"
          class="proc-tool-btn !rounded-full"
          @click="
            router.push({
              path: '/governance/reconcile',
              query: { domain: 'PROCESSING', ...(task.taskId ? { ownerId: String(task.taskId) } : {}) }
            })
          "
        >
          对账台账
        </button>
        <button
          type="button"
          class="proc-tool-btn !rounded-full"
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
          运维监控
        </button>
      </div>
    </section>

    <!-- 区块 1：5 项发布前自动化标准化核验 -->
    <section class="proc-elevated-sheet overflow-hidden">
      <header
        class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-5 py-3.5"
      >
        <h2 class="proc-section-title">发布前标准化核验</h2>
        <span class="proc-pill !text-xs" :class="canPublish ? 'proc-pill-ok' : 'proc-pill-err'">
          <span
            class="h-1.5 w-1.5 rounded-full"
            :class="canPublish ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-rose-600 dark:bg-rose-400'"
          />
          {{ canPublish ? '核验通过 · 可正式发布' : `${blockingFailCount} 项阻塞待处理` }}
        </span>
      </header>

      <div class="divide-y divide-[var(--proc-border)]">
        <div v-for="item in checklist" :key="item.title" class="flex items-start justify-between gap-4 px-5 py-3.5">
          <div class="min-w-0 flex items-start gap-2.5">
            <icon-carbon-checkmark-filled
              v-if="item.passed"
              class="mt-0.5 shrink-0 text-16px text-emerald-700 dark:text-emerald-400"
            />
            <icon-carbon-misuse-outline
              v-else-if="item.blocking"
              class="mt-0.5 shrink-0 text-16px text-rose-700 dark:text-rose-400"
            />
            <icon-carbon-warning-alt v-else class="mt-0.5 shrink-0 text-16px text-amber-700 dark:text-amber-400" />
            <div class="min-w-0">
              <div class="text-[13px] font-semibold proc-ink-1">{{ item.title }}</div>
              <div class="mt-0.5 text-xs proc-ink-2">{{ item.detail }}</div>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <span
              class="proc-pill !text-[11.5px]"
              :class="item.passed ? 'proc-pill-ok' : item.blocking ? 'proc-pill-err' : 'proc-pill-warn'"
            >
              {{ item.passed ? '通过' : item.blocking ? '阻塞项' : '建议完善' }}
            </span>
            <button
              v-if="!item.passed"
              type="button"
              class="proc-tool-btn !h-6.5 !rounded-full !px-2.5 !text-xs"
              @click="emit('goStep', item.targetStep)"
            >
              去处理
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- 区块 2：标准化资产交付确认单与正式发布 -->
    <section class="proc-elevated-sheet overflow-hidden">
      <header class="flex items-center justify-between gap-2 border-b border-[var(--proc-border)] px-5 py-3.5">
        <h2 class="proc-section-title">标准化资产交付确认单</h2>
        <span v-if="task.currentVersion" class="proc-pill proc-pill-neutral !py-0 font-mono text-[11px] proc-tabular">
          当前已发布 v{{ task.currentVersion }}
        </span>
      </header>

      <div class="flex flex-col gap-5 p-5">
        <!-- 清晰规整的 2×4 规格确认表（参考交付清单式阅读节奏） -->
        <div class="overflow-hidden rounded-xl border border-[var(--proc-border)]">
          <dl class="m-0 grid grid-cols-1 divide-y divide-[var(--proc-border)] text-xs md:grid-cols-2 md:divide-y-0">
            <div
              class="flex items-center justify-between gap-3 border-b border-[var(--proc-border)] px-4 py-2.5 md:border-r"
            >
              <dt class="shrink-0 proc-ink-3">标准化任务名称</dt>
              <dd class="m-0 truncate font-medium proc-ink-1">{{ task.taskName || '—' }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3 border-b border-[var(--proc-border)] px-4 py-2.5">
              <dt class="shrink-0 proc-ink-3">任务编码</dt>
              <dd class="m-0 truncate font-mono proc-ink-2">{{ task.taskCode || '发布后自动生成' }}</dd>
            </div>
            <div
              class="flex items-center justify-between gap-3 border-b border-[var(--proc-border)] px-4 py-2.5 md:border-r"
            >
              <dt class="shrink-0 proc-ink-3">来源物理表</dt>
              <dd class="m-0 truncate font-mono proc-ink-1">
                {{ task.sourceDbName ? `${task.sourceDbName}.` : '' }}{{ task.sourceTableName || '—' }}
              </dd>
            </div>
            <div class="flex items-center justify-between gap-3 border-b border-[var(--proc-border)] px-4 py-2.5">
              <dt class="shrink-0 proc-ink-3">目标标准表</dt>
              <dd class="m-0 truncate font-mono font-semibold proc-ink-1">
                {{ ddlCfg.targetDbName ? `${ddlCfg.targetDbName}.` : '' }}{{ ddlCfg.targetTableName || '待建表' }}
              </dd>
            </div>
            <div
              class="flex items-center justify-between gap-3 border-b border-[var(--proc-border)] px-4 py-2.5 md:border-r"
            >
              <dt class="shrink-0 proc-ink-3">标准表中文名</dt>
              <dd class="m-0 truncate proc-ink-1">{{ task.stdDisplayName || '—' }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3 border-b border-[var(--proc-border)] px-4 py-2.5">
              <dt class="shrink-0 proc-ink-3">数据组织分类</dt>
              <dd class="m-0 font-medium proc-ink-1">{{ formatOrgLayer(task.stdOrgLayerCode) }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3 px-4 py-2.5 md:border-r">
              <dt class="shrink-0 proc-ink-3">对标覆盖 / 存储与写入</dt>
              <dd class="m-0 truncate proc-ink-1 proc-tabular">
                <span class="font-mono font-semibold">{{ alignedCount }}/{{ bizCols.length }} 列</span>
                <span class="mx-1.5 proc-ink-3">·</span>
                {{ formatTableModel(ddlCfg.tableModel) }} / {{ formatWriteMode(task.writeMode) }}
              </dd>
            </div>
            <div class="flex items-center justify-between gap-3 px-4 py-2.5">
              <dt class="shrink-0 proc-ink-3">定时执行计划</dt>
              <dd class="m-0 font-medium proc-ink-1">{{ formatScheduleSummary(task) }}</dd>
            </div>
          </dl>
        </div>

        <!-- 发布说明 + 定时上线开关 + 居中发布主按钮 -->
        <div class="grid grid-cols-1 items-end gap-4 md:grid-cols-3">
          <NFormItem
            label="版本发布说明"
            label-placement="top"
            size="small"
            :show-feedback="false"
            :class="task.triggerMode === 'CRON' ? 'md:col-span-2' : 'md:col-span-3'"
          >
            <NInput v-model:value="publishRemark" placeholder="如：完成首次全字段对标与清洗规则配置上线" />
          </NFormItem>

          <div
            v-if="task.triggerMode === 'CRON'"
            class="proc-recessed flex items-center justify-between gap-3 px-3.5 py-2"
          >
            <div class="min-w-0">
              <div class="text-xs font-semibold proc-ink-1">发布后立即上线调度</div>
              <div class="mt-0.5 truncate text-[11px] proc-ink-3">{{ formatScheduleSummary(task) }}</div>
            </div>
            <NSwitch v-model:value="enableScheduleImmediately" size="small" />
          </div>
        </div>

        <div class="flex items-center justify-center border-t border-[var(--proc-border)] pt-4">
          <button
            v-if="canPublishAuth"
            type="button"
            :class="
              publishedVersion
                ? 'proc-tool-btn !h-9 !rounded-full !px-7'
                : 'proc-primary-btn !h-9.5 !rounded-full !px-8 !text-[13px]'
            "
            :disabled="publishing || !canPublish"
            @click="handlePublish"
          >
            <icon-carbon-rocket class="text-15px" />
            <span>{{ publishing ? '发布中...' : publishedVersion ? '重新发布新版本' : '确认并发布正式版本' }}</span>
          </button>
        </div>
      </div>
    </section>

    <ProcTaskTranscodeReportDrawer
      v-model:show="transcodeReportShow"
      :task-id="task.taskId ?? null"
      :task-name="task.taskName"
    />
  </div>
</template>
