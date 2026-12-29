<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NButton, NDrawer, NDrawerContent, NInput, NInputNumber, NSelect, NSpin, NSwitch } from 'naive-ui';
import { fetchPreviewProcCron, fetchUpdateFusionSchedule } from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'FusionScheduleDrawer', inheritAttrs: false });

interface Props {
  show: boolean;
  task: Api.Processing.ProcTask | null;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'saved', task: Api.Processing.ProcTask): void;
}>();

const themeStore = useThemeStore();
const saving = ref(false);
const loadingCron = ref(false);
const nextFireTimes = ref<string[]>([]);
const cronError = ref('');

// 表单状态
const triggerMode = ref<'MANUAL' | 'CRON'>('MANUAL');
const cronExpr = ref('0 0 2 * * ?');
const retryTimes = ref(2);
const missedFirePolicy = ref<'SKIP' | 'FIRE_ONCE'>('SKIP');
const scheduleOnline = ref(false);

const barrierPolicy = ref<'ALL_SUCCESS' | 'PARTIAL_ALLOW' | 'EVENT_INCREMENTAL'>('ALL_SUCCESS');
const maxParallelBranches = ref(6);
const maxPerDatasource = ref(2);

const writeMode = ref<'PARTITION_OVERWRITE' | 'FULL_OVERWRITE' | 'INCREMENTAL_APPEND'>('PARTITION_OVERWRITE');
const targetPartitionMode = ref<'AUTO_ROUTE' | 'AUTO_DYNAMIC' | 'EXPLICIT'>('AUTO_ROUTE');
const targetPartitionExpr = ref('p${biz_date_compact}');

const isPublished = computed(() => Boolean(props.task?.currentVersion && props.task.currentVersion > 0));

const cronPresets = [
  { label: '每日 02:00', value: '0 0 2 * * ?' },
  { label: '每日 04:00', value: '0 0 4 * * ?' },
  { label: '每小时整点', value: '0 0 * * * ?' },
  { label: '每周一 03:00', value: '0 0 3 ? * MON' }
];

const barrierOptions = [
  { label: '上游事件驱动单源增量局部合并（推荐大主题）', value: 'EVENT_INCREMENTAL' },
  { label: '严控全成功汇聚（全部上游齐备后全量汇聚）', value: 'ALL_SUCCESS' },
  { label: '允许局部容错汇聚（单表失败不阻断其余源表）', value: 'PARTIAL_ALLOW' }
];

const missedFireOptions = [
  { label: '跳过错过的周期（仅按下次正常触发）', value: 'SKIP' },
  { label: '开机/恢复后自动补跑一次', value: 'FIRE_ONCE' }
];

const writeModeOptions = [
  { label: '按分区覆盖写入（支持动态/指定分区覆写）', value: 'PARTITION_OVERWRITE' },
  { label: '全量覆盖重刷（INSERT OVERWRITE TABLE）', value: 'FULL_OVERWRITE' },
  { label: '增量追加 / 主键自动合并（INSERT INTO）', value: 'INCREMENTAL_APPEND' }
];

const partitionModeOptions = [
  { label: '按分区列自动路由 / Unique 主键更新（非分区表通用）', value: 'AUTO_ROUTE' },
  { label: '动态按数据覆写涉及分区 PARTITION(*)（Doris 2.1+）', value: 'AUTO_DYNAMIC' },
  { label: '指定单分区覆写 PARTITION(表达式)（如按天补数）', value: 'EXPLICIT' }
];

let previewTimer: number | null = null;

async function previewCronNow() {
  if (triggerMode.value !== 'CRON' || !cronExpr.value.trim()) {
    nextFireTimes.value = [];
    cronError.value = '';
    return;
  }
  loadingCron.value = true;
  cronError.value = '';
  try {
    const res = await fetchPreviewProcCron(cronExpr.value.trim(), 5);
    if (!res.error && res.data) {
      nextFireTimes.value = res.data;
    } else {
      nextFireTimes.value = [];
      cronError.value = 'Cron 表达式格式不合法，请输入 6 位表达式（如 0 0 2 * * ?）';
    }
  } finally {
    loadingCron.value = false;
  }
}

function hydrateFromTask() {
  const t = props.task;
  if (!t) return;
  triggerMode.value = t.triggerMode === 'CRON' ? 'CRON' : 'MANUAL';
  cronExpr.value = t.cronExpr?.trim() || '0 0 2 * * ?';
  retryTimes.value = Number(t.retryTimes ?? 2);
  missedFirePolicy.value = t.missedFirePolicy === 'FIRE_ONCE' ? 'FIRE_ONCE' : 'SKIP';
  scheduleOnline.value = t.scheduleStatus === 'ONLINE';

  const layout = t.dagLayoutJson || {};
  if (layout.barrierPolicy === 'EVENT_INCREMENTAL' || layout.barrierPolicy === 'PARTIAL_ALLOW') {
    barrierPolicy.value = layout.barrierPolicy;
  } else {
    barrierPolicy.value = 'ALL_SUCCESS';
  }
  maxParallelBranches.value = Number(layout.maxParallelBranches || 6);
  maxPerDatasource.value = Number(layout.maxPerDatasource || 2);

  if (t.writeMode === 'FULL_OVERWRITE' || t.writeMode === 'INCREMENTAL_APPEND') {
    writeMode.value = t.writeMode;
  } else {
    writeMode.value = 'PARTITION_OVERWRITE';
  }
  const fcfg = t.fusionConfigJson || {};
  if (fcfg.targetPartitionMode === 'AUTO_DYNAMIC' || fcfg.targetPartitionMode === 'EXPLICIT') {
    targetPartitionMode.value = fcfg.targetPartitionMode;
  } else {
    targetPartitionMode.value = 'AUTO_ROUTE';
  }
  targetPartitionExpr.value = fcfg.targetPartitionExpr ? String(fcfg.targetPartitionExpr) : 'p${biz_date_compact}';

  if (triggerMode.value === 'CRON') {
    previewCronNow();
  } else {
    nextFireTimes.value = [];
    cronError.value = '';
  }
}

async function handleSave() {
  if (!props.task?.taskId) {
    window.$message?.warning('请先保存融合任务草稿后再配置调度');
    return;
  }
  if (triggerMode.value === 'CRON' && !cronExpr.value.trim()) {
    window.$message?.warning('请填写合法的定时 Cron 表达式');
    return;
  }
  saving.value = true;
  try {
    const res = await fetchUpdateFusionSchedule(props.task.taskId, {
      triggerMode: triggerMode.value,
      cronExpr: triggerMode.value === 'CRON' ? cronExpr.value.trim() : '',
      retryTimes: retryTimes.value,
      missedFirePolicy: missedFirePolicy.value,
      scheduleOnline: triggerMode.value === 'CRON' && isPublished.value ? scheduleOnline.value : false,
      barrierPolicy: barrierPolicy.value,
      maxParallelBranches: maxParallelBranches.value,
      maxPerDatasource: maxPerDatasource.value,
      writeMode: writeMode.value,
      targetPartitionMode: targetPartitionMode.value,
      targetPartitionExpr: targetPartitionExpr.value.trim()
    });
    if (!res.error && res.data?.task) {
      window.$message?.success(
        res.data.task.scheduleStatus === 'ONLINE'
          ? '调度与分区写入配置已保存，周期定时调度已实时生效'
          : '调度、联动与分区写入配置已保存'
      );
      emit('saved', res.data.task);
      emit('update:show', false);
    }
  } finally {
    saving.value = false;
  }
}

watch(
  () => props.show,
  visible => {
    if (visible) hydrateFromTask();
  }
);

watch([triggerMode, cronExpr], () => {
  if (!props.show) return;
  if (previewTimer !== null) window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(previewCronNow, 320);
});
</script>

<template>
  <NDrawer :show="show" width="min(560px, 95vw)" placement="right" @update:show="val => emit('update:show', val)">
    <NDrawerContent title="多表融合 · 调度触发与分区写入配置" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3.5 text-xs" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 1. 周期定时调度 -->
        <section class="rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-3.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-[13px] font-semibold proc-ink-1">1. 周期定时调度（CRON）</div>
              <div class="mt-0.5 text-[11px] proc-ink-3">定时拉起时自动走两阶段源分区 DAG 并发引擎与守恒对账</div>
            </div>
            <div class="proc-seg-track">
              <button
                type="button"
                class="proc-seg-item"
                :class="{ 'is-selected': triggerMode === 'MANUAL' }"
                @click="triggerMode = 'MANUAL'"
              >
                手动 / 事件
              </button>
              <button
                type="button"
                class="proc-seg-item"
                :class="{ 'is-selected': triggerMode === 'CRON' }"
                @click="triggerMode = 'CRON'"
              >
                周期定时
              </button>
            </div>
          </div>

          <div v-if="triggerMode === 'CRON'" class="mt-3 space-y-2.5 border-t border-[var(--proc-border)] pt-3">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="p in cronPresets"
                :key="p.value"
                type="button"
                class="proc-chip-btn"
                :class="{ '!border-[var(--proc-accent-border)] !text-[var(--proc-accent)]': cronExpr === p.value }"
                @click="cronExpr = p.value"
              >
                {{ p.label }}
              </button>
            </div>

            <div>
              <div class="mb-1 font-medium proc-ink-2">Cron 表达式（6 位：秒 分 时 日 月 周）</div>
              <NInput v-model:value="cronExpr" size="small" class="font-mono" placeholder="0 0 2 * * ?" />
              <div v-if="cronError" class="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{{ cronError }}</div>
            </div>

            <div class="rounded-lg bg-[var(--proc-bg-recessed)] p-2.5">
              <div class="mb-1 flex items-center justify-between text-[11px] proc-ink-2">
                <span>未来 5 次预计触发时间</span>
                <NSpin v-if="loadingCron" :size="12" />
              </div>
              <div v-if="nextFireTimes.length > 0" class="flex flex-wrap gap-1.5 font-mono text-[11px] proc-ink-1">
                <span
                  v-for="tm in nextFireTimes"
                  :key="tm"
                  class="rounded border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-1.5 py-0.5"
                >
                  {{ tm }}
                </span>
              </div>
              <div v-else class="text-[11px] proc-ink-3">输入合法 Cron 表达式后自动预演触发时间</div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <div class="mb-1 font-medium proc-ink-2">失败自动退避重试（次）</div>
                <NInputNumber v-model:value="retryTimes" size="small" :min="0" :max="3" />
              </div>
              <div>
                <div class="mb-1 font-medium proc-ink-2">失火补偿策略</div>
                <NSelect v-model:value="missedFirePolicy" size="small" :options="missedFireOptions" />
              </div>
            </div>

            <div
              class="flex items-center justify-between rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3 py-2"
            >
              <div>
                <div class="font-medium proc-ink-1">周期调度在线状态</div>
                <div class="text-[11px] proc-ink-3">
                  {{
                    isPublished
                      ? '已发布版本，打开即可在线生效无需重新发版'
                      : '当前为草稿态，发布正式版本后即可上线定时调度'
                  }}
                </div>
              </div>
              <NSwitch v-model:value="scheduleOnline" size="small" :disabled="!isPublished" />
            </div>
          </div>
        </section>

        <!-- 2. 上游事件联动与双级并发池 -->
        <section class="rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-3.5 space-y-2.5">
          <div>
            <div class="text-[13px] font-semibold proc-ink-1">2. 上游标准表事件联动与并发控制</div>
            <div class="mt-0.5 text-[11px] proc-ink-3">
              上游任意单表标准化完成后，自动按下列策略触发本主题抽取与汇聚
            </div>
          </div>

          <div>
            <div class="mb-1 font-medium proc-ink-2">上游联动与 Stage 2 汇聚栅栏策略</div>
            <NSelect v-model:value="barrierPolicy" size="small" :options="barrierOptions" />
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <div class="mb-1 font-medium proc-ink-2">主题总并发槽位上限 (1~32)</div>
              <NInputNumber v-model:value="maxParallelBranches" size="small" :min="1" :max="32" />
            </div>
            <div>
              <div class="mb-1 font-medium proc-ink-2">同源库防打爆并发上限 (1~8)</div>
              <NInputNumber v-model:value="maxPerDatasource" size="small" :min="1" :max="8" />
            </div>
          </div>
        </section>

        <!-- 3. 目标表写入与分区覆盖策略 -->
        <section class="rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-3.5 space-y-2.5">
          <div>
            <div class="text-[13px] font-semibold proc-ink-1">3. Stage 2 目标主题表写入与分区策略</div>
            <div class="mt-0.5 text-[11px] proc-ink-3">
              源表节点只需专注业务 SELECT，此处统一控制最终落入目标主题表的 INSERT / PARTITION 行为
            </div>
          </div>

          <div>
            <div class="mb-1 font-medium proc-ink-2">目标表写入模式</div>
            <NSelect v-model:value="writeMode" size="small" :options="writeModeOptions" />
          </div>

          <template v-if="writeMode === 'PARTITION_OVERWRITE'">
            <div>
              <div class="mb-1 font-medium proc-ink-2">目标分区覆写方式</div>
              <NSelect v-model:value="targetPartitionMode" size="small" :options="partitionModeOptions" />
            </div>

            <div v-if="targetPartitionMode === 'EXPLICIT'" class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-medium proc-ink-2">目标分区名称模板</span>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="proc-chip-btn !h-5.5 !px-1.5 font-mono !text-[10px]"
                    @click="targetPartitionExpr = 'p${biz_date_compact}'"
                  >
                    按日 p${biz_date_compact}
                  </button>
                  <button
                    type="button"
                    class="proc-chip-btn !h-5.5 !px-1.5 font-mono !text-[10px]"
                    @click="targetPartitionExpr = 'p${biz_month}'"
                  >
                    按月 p${biz_month}
                  </button>
                </div>
              </div>
              <NInput
                v-model:value="targetPartitionExpr"
                size="small"
                class="font-mono"
                placeholder="如 p${biz_date_compact}（运行时自动替换为 p20261229）"
              />
            </div>
          </template>
        </section>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="emit('update:show', false)">取消</NButton>
          <NButton size="small" type="primary" round :loading="saving" @click="handleSave">保存调度与写入配置</NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
