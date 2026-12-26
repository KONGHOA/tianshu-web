<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useAuth } from '@/hooks/business/auth';
import { fetchPublishFusionTask, fetchRunFusionTaskNow } from '@/service/api/processing';
import ProcStep3DorisDdl from '@/views/processing/wizard/modules/step3-doris-ddl.vue';

defineOptions({ name: 'FusionDdlPublishDrawer' });

interface Props {
  show: boolean;
  initialTab?: 'ddl' | 'publish';
  task: Api.Processing.ProcTask;
  columns: Api.Processing.ProcTaskColumn[];
  ddlCfg: Api.Processing.ProcTaskTargetDdl;
  compliance: Api.Processing.FusionCompliance | null;
}

const props = withDefaults(defineProps<Props>(), {
  initialTab: 'ddl'
});

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'update:ddlCfg', val: Api.Processing.ProcTaskTargetDdl): void;
  (e: 'updateSchedule', payload: { triggerMode: string; cronExpr: string }): void;
  (e: 'ddlExecuted', result: Api.Processing.ProcTaskTargetDdl): void;
  (e: 'published', version: Api.Processing.ProcTaskVersion): void;
}>();

const activeTab = ref<'ddl' | 'publish'>('ddl');
const publishRemark = ref('');
const localTriggerMode = ref('MANUAL');
const localCronExpr = ref('');
const enableSchedule = ref(false);
const publishing = ref(false);
const running = ref(false);
const publishedVer = ref<Api.Processing.ProcTaskVersion | null>(null);
const publishErrorMsg = ref('');

const { hasAuth } = useAuth();
const canPublishAuth = computed(() => hasAuth('processing:task:publish'));
const canRunAuth = computed(() => hasAuth('processing:task:run'));

const localDdlCfg = computed({
  get: () => props.ddlCfg,
  set: val => emit('update:ddlCfg', val)
});

const ddlReady = computed(() => props.ddlCfg.executeStatus === 'SUCCESS' || props.ddlCfg.executeStatus === 'ALTERED');

const canPublish = computed(
  () => canPublishAuth.value && Boolean(props.task.taskId) && props.columns.length > 0 && ddlReady.value
);

async function handlePublish() {
  publishErrorMsg.value = '';
  if (!canPublishAuth.value) {
    const msg = '没有访问权限，请联系管理员授权';
    publishErrorMsg.value = msg;
    window.$message?.error(msg);
    return;
  }
  if (!props.task.taskId) {
    window.$message?.warning('请先保存融合矩阵草稿');
    return;
  }
  if (!ddlReady.value) {
    window.$message?.warning('请先在「目标 Doris 建表」页签执行一键创建标准表后再发布');
    activeTab.value = 'ddl';
    return;
  }
  publishing.value = true;
  try {
    const res = await fetchPublishFusionTask(
      props.task.taskId,
      publishRemark.value.trim() || '多表融合矩阵设计完成发布',
      enableSchedule.value
    );
    if (!res.error && res.data) {
      publishedVer.value = res.data;
      window.$message?.success(`多表融合任务已正式发布为版本 v${res.data.versionNo}，N→1 血缘已同步上报！`);
      emit('published', res.data);
    } else if (res.error) {
      const errData = res.error.response?.data as { msg?: string } | undefined;
      publishErrorMsg.value = errData?.msg || '发布失败，请检查权限或任务配置后重试';
    }
  } finally {
    publishing.value = false;
  }
}

async function handleRunNow() {
  if (!canRunAuth.value) {
    window.$message?.error('没有访问权限，请联系管理员授权');
    return;
  }
  if (!props.task.taskId) return;
  running.value = true;
  try {
    const res = await fetchRunFusionTaskNow(props.task.taskId);
    if (!res.error && res.data) {
      const statusLabelMap: Record<string, string> = {
        SUCCESS: '成功',
        FAILED: '失败',
        RUNNING: '运行中',
        CIRCUIT_BROKEN: '脏率熔断',
        CANCELLED: '已中止'
      };
      const stLabel = statusLabelMap[res.data.status || ''] || res.data.status || '已完成';
      window.$message?.success(`融合任务执行完成（批次 ${res.data.batchNo}），状态：${stLabel}`);
    }
  } finally {
    running.value = false;
  }
}

watch(
  () => [props.show, props.initialTab] as const,
  ([visible, tab]) => {
    if (visible) {
      activeTab.value = tab;
      publishErrorMsg.value = '';
      localTriggerMode.value = props.task.triggerMode || 'MANUAL';
      localCronExpr.value = props.task.cronExpr || '';
      enableSchedule.value = localTriggerMode.value === 'CRON' && Boolean(localCronExpr.value);
    }
  }
);

watch([localTriggerMode, localCronExpr], ([tm, ce]) => {
  emit('updateSchedule', { triggerMode: tm, cronExpr: ce });
});
</script>

<template>
  <NDrawer :show="show" :width="1120" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent title="目标 Doris 主题标准表建表与发布上线" closable>
      <NTabs v-model:value="activeTab" type="line" size="small" class="mb-3">
        <NTabPane name="ddl" tab="1. 一键创建 / 演进 Doris 主题表" />
        <NTabPane name="publish" tab="2. 发布固化版本与 N→1 血缘上线" />
      </NTabs>

      <ProcStep3DorisDdl
        v-if="activeTab === 'ddl'"
        v-model:ddl-cfg="localDdlCfg"
        :task="task"
        :columns="columns"
        :pending-approval-count="0"
        @ddl-executed="emit('ddlExecuted', $event)"
      />

      <div v-else class="mx-auto max-w-3xl space-y-4">
        <NCard size="small" title="多表融合发布前门禁核验" :bordered="true" class="rounded-lg">
          <div class="space-y-2.5 text-xs">
            <div
              class="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50/40 px-3 py-2 dark:border-emerald-800/60 dark:bg-emerald-950/35"
            >
              <div>
                <div class="font-medium">目标字段 100% 已审批标准数据元门禁（零提前占位）</div>
                <div class="text-neutral-500 dark:text-neutral-400">
                  共 {{ columns.length }} 个目标业务列，发布时服务端将二次复核标准态
                </div>
              </div>
              <NTag size="small" :bordered="false" :type="columns.length > 0 ? 'success' : 'error'">
                {{ columns.length > 0 ? '已就绪' : '缺少列' }}
              </NTag>
            </div>

            <div
              class="flex items-center justify-between rounded border px-3 py-2"
              :class="
                ddlReady
                  ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/35'
                  : 'border-rose-200 bg-rose-50/40 dark:border-rose-800/60 dark:bg-rose-950/35'
              "
            >
              <div>
                <div class="font-medium">目标 Doris 物理表结构对齐</div>
                <div class="text-neutral-500 dark:text-neutral-400">
                  {{
                    ddlReady
                      ? `目标表 ${ddlCfg.targetDbName}.${ddlCfg.targetTableName} 已物理创建完成`
                      : '请先在左侧页签完成目标 Doris 标准表一键创建'
                  }}
                </div>
              </div>
              <NTag size="small" :bordered="false" :type="ddlReady ? 'success' : 'error'">
                {{ ddlReady ? '已建表' : '阻塞项' }}
              </NTag>
            </div>

            <div
              class="flex items-center justify-between rounded border px-3 py-2"
              :class="
                compliance?.hasBlockingRisk
                  ? 'border-amber-200 bg-amber-50/40 dark:border-amber-800/60 dark:bg-amber-950/35'
                  : 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/35'
              "
            >
              <div>
                <div class="font-medium">合表安全合规提示</div>
                <div class="text-neutral-500 dark:text-neutral-400">
                  参与源表 {{ compliance?.sourceTableCount || 0 }} 张 · 建议密级
                  {{ compliance?.recommendedSensitivityLevel || '04' }} · 预警
                  {{ compliance?.findings?.length || 0 }} 项
                </div>
              </div>
              <NTag size="small" :bordered="false" :type="compliance?.hasBlockingRisk ? 'warning' : 'success'">
                {{ compliance?.hasBlockingRisk ? '建议复核密级' : '合规通过' }}
              </NTag>
            </div>
          </div>

          <NDivider />

          <NForm label-placement="left" label-width="130" size="small">
            <NFormItem label="版本发布说明">
              <NInput v-model:value="publishRemark" placeholder="如：完成旅馆+交通多路轨迹融合建模上线" />
            </NFormItem>
            <NFormItem label="调度触发方式">
              <NRadioGroup v-model:value="localTriggerMode" size="small">
                <NRadioButton value="MANUAL">手动触发</NRadioButton>
                <NRadioButton value="CRON">定时调度 (Cron)</NRadioButton>
              </NRadioGroup>
            </NFormItem>
            <NFormItem v-if="localTriggerMode === 'CRON'" label="Cron 表达式">
              <NInput v-model:value="localCronExpr" placeholder="如：0 0 2 * * ?（每日凌晨2点）" />
            </NFormItem>
            <NFormItem v-if="localTriggerMode === 'CRON'" label="发布后立即上线">
              <NSwitch v-model:value="enableSchedule" />
            </NFormItem>
          </NForm>

          <NAlert v-if="publishErrorMsg" type="error" :bordered="false" class="mt-3 text-xs">
            {{ publishErrorMsg }}
          </NAlert>

          <div class="mt-4 flex items-center justify-end gap-2">
            <span v-if="!canPublishAuth" class="mr-auto text-xs text-amber-600">
              当前账号缺少「发布任务」权限，仅支持预览核验
            </span>
            <NButton size="small" @click="activeTab = 'ddl'">返回建表配置</NButton>
            <NButton
              v-if="canPublishAuth"
              size="small"
              type="primary"
              :loading="publishing"
              :disabled="!canPublish"
              @click="handlePublish"
            >
              确认发布正式版本
            </NButton>
          </div>

          <NAlert v-if="publishedVer" type="success" class="mt-4 text-xs" title="发布成功">
            <div class="mb-2">
              版本
              <strong>v{{ publishedVer.versionNo }}</strong>
              已固化，N→1 多源表级与列级血缘已自动同步至血缘中心。
            </div>
            <NButton v-if="canRunAuth" size="tiny" type="primary" :loading="running" @click="handleRunNow">
              立即运行一次
            </NButton>
          </NAlert>
        </NCard>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
