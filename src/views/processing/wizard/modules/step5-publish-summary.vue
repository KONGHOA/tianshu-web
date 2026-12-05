<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { fetchPublishProcTask, fetchRunProcTaskNow } from '@/service/api/processing';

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
}>();

const router = useRouter();
const publishRemark = ref('');
const enableScheduleImmediately = ref(props.task.triggerMode === 'CRON');
const publishing = ref(false);
const running = ref(false);
const publishedVersion = ref<Api.Processing.ProcTaskVersion | null>(null);

const checklist = computed(() => {
  const bizCols = props.columns.filter(c => c.included !== '0' && c.isPublicCol !== '1');
  const alignedCount = bizCols.filter(c => c.deId != null && c.stdApprovalStatus === 'APPROVED').length;
  const ddlReady = props.ddlCfg.executeStatus === 'SUCCESS' || props.ddlCfg.executeStatus === 'ALTERED';
  const sqlCompiled = Boolean(props.task.compiledMainSql?.trim());
  const dryRunFailed = props.lastDryRun != null && !props.lastDryRun.success;
  return [
    {
      title: '数据元与限定词管理员审批门禁',
      passed: props.pendingApprovalCount === 0,
      blocking: true,
      detail:
        props.pendingApprovalCount === 0
          ? '所有业务字段引用的数据元及限定词均已审批生效'
          : `仍有 ${props.pendingApprovalCount} 个字段处于待审批或已退回状态，不可发布上线`
    },
    {
      title: '目标 Doris 标准表就绪状态',
      passed: ddlReady,
      blocking: true,
      detail: ddlReady
        ? `目标表 ${props.ddlCfg.targetDbName}.${props.ddlCfg.targetTableName} 已在 Doris 物理创建完成`
        : `目标表 ${props.ddlCfg.targetDbName || '-'}.${props.ddlCfg.targetTableName || '-'} 尚未执行一键建表，请先返回第 3 步完成 Doris 建表`
    },
    {
      title: '清洗标化 SQL 编译与试跑验证',
      passed: sqlCompiled && !dryRunFailed,
      blocking: true,
      detail: !sqlCompiled
        ? '请先在第 4 步生成清洗标化 SQL'
        : dryRunFailed
          ? `最近一次试跑失败，已阻断发布：${props.lastDryRun?.message || '请返回第 4 步修正后重新试跑'}`
          : props.lastDryRun?.success
            ? `清洗 SQL 就绪且试跑通过（抽样 ${props.lastDryRun.sampleCount} 行，合规 ${props.lastDryRun.validCount} 行）`
            : '主清洗入库、问题隔离与守恒统计 SQL 已就绪（建议在第 4 步试跑 20 条预览后再发布）'
    },
    {
      title: '全字段标准化对标门禁（100% 必达）',
      passed: bizCols.length > 0 && alignedCount === bizCols.length,
      blocking: true,
      detail:
        bizCols.length === 0
          ? '请至少保留 1 个参与标准化的业务字段并完成数据元对标'
          : alignedCount === bizCols.length
            ? `全部 ${alignedCount} / ${bizCols.length} 个参与落表的业务字段均已完成数据元标准化（100%）；公共管理列：${props.task.includePublicCols === '0' ? '关闭' : '已开启'}`
            : `已对标 ${alignedCount} / ${bizCols.length} 个参与字段，仍有 ${bizCols.length - alignedCount} 个字段未标准化，请返回第 2 步补齐对标或取消「入标」剔除后再发布`
    },
    {
      title: '表级标准化属性与分级分类回写',
      passed: Boolean(props.task.stdDisplayName && props.task.stdAcquireModeCode),
      blocking: false,
      detail: `采集手段：${props.task.stdAcquireModeCode || '未填'} · 共享类型：${props.task.stdShareType || '未填'} · 保存期限：${props.task.stdRetentionPeriod || '永久'}`
    }
  ];
});

const canPublish = computed(() => checklist.value.every(item => !item.blocking || item.passed));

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
      window.$message?.success(`手动执行完成（批次 ${res.data.batchNo}），状态：${res.data.status}`);
    }
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-4xl">
    <NCard size="small" title="发布前合规体检与上线确认" :bordered="true" class="rounded-lg">
      <!-- 五项合规体检清单 -->
      <div class="mb-4 flex flex-col gap-2.5">
        <div
          v-for="item in checklist"
          :key="item.title"
          class="flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5"
          :class="
            item.passed
              ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20'
              : item.blocking
                ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/20'
                : 'border-amber-200 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20'
          "
        >
          <div>
            <div class="text-sm font-medium">{{ item.title }}</div>
            <div class="mt-0.5 text-xs text-neutral-500">{{ item.detail }}</div>
          </div>
          <NTag size="small" :bordered="false" :type="item.passed ? 'success' : item.blocking ? 'error' : 'warning'">
            {{ item.passed ? '通过' : item.blocking ? '阻塞项' : '建议完善' }}
          </NTag>
        </div>
      </div>

      <NDivider />

      <NForm label-placement="left" label-width="140" size="small">
        <NFormItem label="版本发布说明">
          <NInput v-model:value="publishRemark" placeholder="如：完成首次全字段对标与清洗规则配置上线" />
        </NFormItem>
        <NFormItem v-if="task.triggerMode === 'CRON'" label="发布后立即上线调度">
          <div class="flex items-center gap-3">
            <NSwitch v-model:value="enableScheduleImmediately" />
            <span class="text-xs text-neutral-500">开启后按 {{ task.cronExpr }} 自动执行周期加工并写入守恒对账单</span>
          </div>
        </NFormItem>
      </NForm>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <NButton size="small" quaternary @click="router.push({ name: 'processing_tasks' })">返回任务清单</NButton>
        <NSpace>
          <NButton size="medium" type="primary" :loading="publishing" :disabled="!canPublish" @click="handlePublish">
            确认并发布正式版本
          </NButton>
        </NSpace>
      </div>

      <!-- 发布成功后快捷入口 -->
      <NAlert v-if="publishedVersion" type="success" title="任务发布成功" class="mt-4">
        <div class="mb-2 text-xs">
          已固化版本快照
          <strong>v{{ publishedVersion.versionNo }}</strong>
          ，表级治理属性与字段级血缘已准备就绪。
        </div>
        <NSpace>
          <NButton size="tiny" type="primary" :loading="running" @click="handleRunNow">立即手动运行一次</NButton>
          <NButton size="tiny" secondary @click="router.push({ name: 'processing_reconcile' })">
            前往数据处理对账
          </NButton>
          <NButton size="tiny" secondary @click="router.push({ name: 'processing_ops' })">前往任务运维监控</NButton>
        </NSpace>
      </NAlert>
    </NCard>
  </div>
</template>
