<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import { fetchPublishFusionTask, fetchRunFusionTaskNow } from '@/service/api/processing';
import ProcStep3DorisDdl from '@/views/processing/wizard/modules/step3-doris-ddl.vue';
import { formatRunStatus, formatSensitivityLevel } from '../../utils/proc-copy';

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

const themeStore = useThemeStore();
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

const schedulePresets = [
  { label: '每日 02:00', value: '0 0 2 * * ?' },
  { label: '每小时整点', value: '0 0 * * * ?' },
  { label: '每周一 03:00', value: '0 0 3 ? * MON' }
];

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
    window.$message?.warning('请先在「创建 / 演进标准表」页签执行一键创建标准表后再发布');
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
      window.$message?.success(`多表融合任务已正式发布为版本 v${res.data.versionNo}，多源血缘已同步上报`);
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
      window.$message?.success(`融合任务执行完成（批次 ${res.data.batchNo}）：${formatRunStatus(res.data.status)}`);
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
  <NDrawer :show="show" width="min(1120px, 95vw)" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent title="目标主题标准表建表与发布上线" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <div class="proc-segmented self-start">
          <button
            type="button"
            class="proc-seg-btn"
            :class="{ 'is-selected': activeTab === 'ddl' }"
            @click="activeTab = 'ddl'"
          >
            1. 创建 / 演进标准表
          </button>
          <button
            type="button"
            class="proc-seg-btn"
            :class="{ 'is-selected': activeTab === 'publish' }"
            @click="activeTab = 'publish'"
          >
            2. 合规核验与版本发布
          </button>
        </div>

        <ProcStep3DorisDdl
          v-if="activeTab === 'ddl'"
          v-model:ddl-cfg="localDdlCfg"
          :task="task"
          :columns="columns"
          :pending-approval-count="0"
          :prominent-action="true"
          @ddl-executed="emit('ddlExecuted', $event)"
        />

        <div v-else class="mx-auto max-w-3xl w-full flex flex-col gap-3.5">
          <!-- 发丝线发布前核验清单 -->
          <section class="proc-card overflow-hidden">
            <header class="flex items-center justify-between border-b border-[var(--proc-border)] px-4 py-3">
              <span class="text-[13.5px] font-semibold proc-ink-1">多表融合发布前标准化核验</span>
              <span class="proc-pill !text-xs" :class="canPublish ? 'proc-pill-ok' : 'proc-pill-err'">
                {{ canPublish ? '全部通过 · 可发布' : '存在阻塞项' }}
              </span>
            </header>

            <div class="divide-y divide-[var(--proc-border)] text-xs">
              <div class="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div class="font-semibold proc-ink-1">目标字段 100% 已审批标准数据元核验</div>
                  <div class="mt-0.5 proc-ink-2">
                    共 {{ columns.length }} 个目标业务列，发布时服务端将复核标准化状态
                  </div>
                </div>
                <span class="proc-pill" :class="columns.length > 0 ? 'proc-pill-ok' : 'proc-pill-err'">
                  {{ columns.length > 0 ? '已就绪' : '缺少列' }}
                </span>
              </div>

              <div class="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div class="font-semibold proc-ink-1">目标标准物理表就绪</div>
                  <div class="mt-0.5 proc-ink-2">
                    {{
                      ddlReady
                        ? `目标表 ${ddlCfg.targetDbName}.${ddlCfg.targetTableName} 已物理创建完成`
                        : '请先在左侧页签完成目标标准表一键创建'
                    }}
                  </div>
                </div>
                <span class="proc-pill" :class="ddlReady ? 'proc-pill-ok' : 'proc-pill-err'">
                  {{ ddlReady ? '已建表' : '阻塞项' }}
                </span>
              </div>

              <div class="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div class="font-semibold proc-ink-1">合表安全分级与衍生合规</div>
                  <div class="mt-0.5 proc-ink-2">
                    参与源表 {{ compliance?.sourceTableCount || 0 }} 张 · 建议密级
                    {{ formatSensitivityLevel(compliance?.recommendedSensitivityLevel || '04') }} · 提醒
                    {{ compliance?.findings?.length || 0 }} 项
                  </div>
                </div>
                <span class="proc-pill" :class="compliance?.hasBlockingRisk ? 'proc-pill-warn' : 'proc-pill-ok'">
                  {{ compliance?.hasBlockingRisk ? '建议复核密级' : '合规通过' }}
                </span>
              </div>
            </div>

            <!-- 发布配置 -->
            <div class="border-t border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] p-4">
              <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3.5">
                <NFormItem label="版本发布说明">
                  <NInput v-model:value="publishRemark" placeholder="如：完成旅馆+交通多路轨迹融合建模上线" />
                </NFormItem>

                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-medium proc-ink-2">调度触发方式</span>
                  <div class="proc-segmented">
                    <button
                      type="button"
                      class="proc-seg-btn"
                      :class="{ 'is-selected': localTriggerMode !== 'CRON' }"
                      @click="localTriggerMode = 'MANUAL'"
                    >
                      仅手动触发
                    </button>
                    <button
                      type="button"
                      class="proc-seg-btn"
                      :class="{ 'is-selected': localTriggerMode === 'CRON' }"
                      @click="localTriggerMode = 'CRON'"
                    >
                      周期定时执行
                    </button>
                  </div>
                </div>

                <template v-if="localTriggerMode === 'CRON'">
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="p in schedulePresets"
                      :key="p.value"
                      type="button"
                      class="proc-tool-btn !h-7 !px-2.5 !text-xs"
                      :class="{ 'is-active': localCronExpr === p.value }"
                      @click="localCronExpr = p.value"
                    >
                      {{ p.label }}
                    </button>
                  </div>

                  <NFormItem label="定时规则表达式">
                    <NInput
                      v-model:value="localCronExpr"
                      class="font-mono"
                      placeholder="如：0 0 2 * * ?（每日凌晨2点）"
                    />
                  </NFormItem>

                  <div
                    class="flex items-center justify-between rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-3 py-2 text-xs"
                  >
                    <span class="font-medium proc-ink-1">发布后立即上线周期调度</span>
                    <NSwitch v-model:value="enableSchedule" size="small" />
                  </div>
                </template>
              </NForm>
            </div>

            <div
              v-if="publishErrorMsg"
              class="mx-4 mt-3 rounded-lg border border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              {{ publishErrorMsg }}
            </div>

            <footer class="flex items-center justify-end gap-2 border-t border-[var(--proc-border)] px-4 py-3">
              <span v-if="!canPublishAuth" class="mr-auto text-xs text-amber-700 dark:text-amber-400">
                当前账号缺少「发布任务」权限，仅支持预览核验
              </span>
              <button type="button" class="proc-tool-btn" @click="activeTab = 'ddl'">返回建表配置</button>
              <button
                v-if="canPublishAuth"
                type="button"
                :class="publishedVer ? 'proc-tool-btn' : 'proc-primary-btn'"
                :disabled="publishing || !canPublish"
                @click="handlePublish"
              >
                {{ publishing ? '发布中...' : publishedVer ? '重新发布新版本' : '确认发布正式版本' }}
              </button>
            </footer>
          </section>

          <div
            v-if="publishedVer"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] px-4 py-3 text-xs"
          >
            <div class="text-emerald-900 dark:text-emerald-200">
              版本
              <strong class="font-mono">v{{ publishedVer.versionNo }}</strong>
              已固化，多源表级与列级血缘已自动同步至血缘中心。
            </div>
            <button v-if="canRunAuth" type="button" class="proc-primary-btn" :disabled="running" @click="handleRunNow">
              <icon-carbon-play class="text-14px" />
              <span>{{ running ? '运行中...' : '立即运行一次' }}</span>
            </button>
          </div>
        </div>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
