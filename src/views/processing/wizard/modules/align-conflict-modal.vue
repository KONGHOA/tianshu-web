<script setup lang="ts">
import { computed, ref, watch } from 'vue';

defineOptions({ name: 'ProcAlignConflictModal' });

interface Props {
  conflict: Api.Processing.ConflictCheckResult | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

const emit = defineEmits<{
  (e: 'adoptConsensus', consensus: Api.Processing.PriorConsensusItem): void;
  (e: 'confirmException', reason: string): void;
  (e: 'ignore'): void;
}>();

const exceptionReason = ref('');
const showReasonInput = ref(false);

const topConsensus = computed(() => props.conflict?.priorConsensuses?.[0] || null);

const confirmedTablesText = computed(
  () =>
    (topConsensus.value?.confirmedTableNames || []).slice(0, 3).join('、') ||
    topConsensus.value?.lastConfirmTableName ||
    '—'
);

const fingerprintRows = computed(() => {
  const prior = topConsensus.value?.priorProfileFingerprint || {};
  const curr = props.conflict?.currentProfileFingerprint || {};
  const keys: Array<{ key: string; label: string; suffix?: string }> = [
    { key: 'dataType', label: '数据类型' },
    { key: 'minLen', label: '最小长度' },
    { key: 'maxLen', label: '最大长度' },
    { key: 'nullRate', label: '空值率', suffix: '%' },
    { key: 'distinctRate', label: '唯一率', suffix: '%' },
    { key: 'pattern', label: '值域特征' }
  ];
  return keys.map(k => {
    const priorVal = prior[k.key] !== undefined && prior[k.key] !== null ? `${prior[k.key]}${k.suffix || ''}` : '—';
    const currVal = curr[k.key] !== undefined && curr[k.key] !== null ? `${curr[k.key]}${k.suffix || ''}` : '—';
    return {
      label: k.label,
      priorVal,
      currVal,
      differs: priorVal !== '—' && currVal !== '—' && priorVal !== currVal
    };
  });
});

function handleAdopt() {
  if (!topConsensus.value) return;
  emit('adoptConsensus', topConsensus.value);
  show.value = false;
}

function handleConfirmException() {
  if (!showReasonInput.value) {
    showReasonInput.value = true;
    return;
  }
  if (!exceptionReason.value.trim()) {
    window.$message?.warning('请填写业务特例差异理由（该记录将标注为表级特例，不污染全局对标共识）');
    return;
  }
  emit('confirmException', exceptionReason.value.trim());
  show.value = false;
}

function handleIgnore() {
  emit('ignore');
  show.value = false;
}

watch(show, val => {
  if (val) {
    exceptionReason.value = '';
    showReasonInput.value = false;
  }
});
</script>

<template>
  <NModal v-model:show="show" preset="card" title="群体对标共识一致性提醒" class="max-w-[94vw] w-[680px]">
    <template v-if="conflict && topConsensus">
      <div
        class="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
      >
        <icon-carbon-warning-alt class="mt-0.5 shrink-0 text-15px text-amber-600 dark:text-amber-400" />
        <div class="leading-relaxed">{{ conflict.warningMessage }}</div>
      </div>

      <!-- 对比双栏：历史群体共识 vs 当前选择 -->
      <div class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          class="rounded-xl border border-emerald-200/90 bg-emerald-50/35 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20"
        >
          <div class="mb-1.5 flex items-center justify-between text-[11px]">
            <span class="text-emerald-700 font-semibold dark:text-emerald-400">历史群体共识</span>
            <span
              class="rounded bg-emerald-100/80 px-1.5 py-0.5 text-[10px] text-emerald-700 font-medium dark:bg-emerald-950 dark:text-emerald-300"
            >
              推荐
            </span>
          </div>
          <div class="text-sm text-slate-900 font-semibold dark:text-neutral-100">
            {{ topConsensus.priorDeName }}
            <span v-if="topConsensus.priorDeCode" class="ml-1 text-xs text-slate-400 font-normal font-mono">
              {{ topConsensus.priorDeCode }}
            </span>
          </div>
          <div v-if="topConsensus.priorDqNames?.length" class="mt-1.5 flex flex-wrap gap-1">
            <span
              v-for="dq in topConsensus.priorDqNames"
              :key="dq"
              class="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 ring-1 ring-slate-200/80 dark:bg-neutral-900 dark:text-neutral-300 dark:ring-neutral-700"
            >
              限定词 · {{ dq }}
            </span>
          </div>
          <div class="mt-2.5 space-y-1 text-xs text-slate-500 tabular-nums dark:text-neutral-400">
            <div>历史确认：{{ topConsensus.confirmCount }} 次（{{ topConsensus.distinctUserCount }} 位成员）</div>
            <div>最近确认人：{{ topConsensus.lastConfirmUserName || '—' }}</div>
            <div class="truncate">涉及数据表：{{ confirmedTablesText }}</div>
            <div v-if="topConsensus.lastConfirmTime" class="font-mono text-[11px] text-slate-400">
              {{ topConsensus.lastConfirmTime }}
            </div>
          </div>
        </div>

        <div
          class="rounded-xl border border-slate-200/90 bg-slate-50/55 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/45"
        >
          <div class="mb-1.5 text-[11px] text-slate-500 font-semibold dark:text-neutral-400">当前准备选择</div>
          <div class="text-sm text-amber-700 font-semibold dark:text-amber-400">
            {{ conflict.chosenDeName }}
          </div>
          <div class="mt-2.5 space-y-1 text-xs text-slate-500 dark:text-neutral-400">
            <div>
              源字段名：
              <span class="text-slate-700 font-mono dark:text-neutral-200">{{ conflict.sourceColName }}</span>
            </div>
            <div>源字段注释：{{ conflict.sourceColComment || '—' }}</div>
            <div>
              触发维度：{{
                topConsensus.matchDimension === 'EXACT_COL' || topConsensus.matchDimension === 'COL_NAME'
                  ? '同名字段历史共识'
                  : topConsensus.matchDimension === 'EXACT_COMMENT'
                    ? '同义注释历史共识'
                    : '同义词簇历史共识'
              }}
            </div>
          </div>
        </div>
      </div>

      <!-- 数据画像特征比对表 -->
      <div class="mb-4 overflow-hidden rounded-xl border border-slate-200/80 dark:border-neutral-800">
        <div
          class="grid grid-cols-3 border-b border-slate-200/80 bg-slate-50/70 px-3.5 py-2 text-[11px] text-slate-500 font-semibold dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400"
        >
          <div>画像维度</div>
          <div>历史共识特征</div>
          <div>当前字段特征</div>
        </div>
        <div class="divide-y divide-slate-100 dark:divide-neutral-800/80">
          <div
            v-for="row in fingerprintRows"
            :key="row.label"
            class="grid grid-cols-3 px-3.5 py-1.5 text-xs"
            :class="row.differs ? 'bg-amber-50/35 dark:bg-amber-950/15' : ''"
          >
            <div class="text-slate-500 dark:text-neutral-400">{{ row.label }}</div>
            <div class="text-slate-700 font-mono tabular-nums dark:text-neutral-200">{{ row.priorVal }}</div>
            <div
              class="font-mono tabular-nums"
              :class="
                row.differs
                  ? 'text-amber-700 font-semibold dark:text-amber-400'
                  : 'text-slate-700 dark:text-neutral-200'
              "
            >
              {{ row.currVal }}
            </div>
          </div>
        </div>
      </div>

      <!-- 业务特例差异理由输入框 -->
      <div v-if="showReasonInput" class="mb-1">
        <div class="mb-1.5 text-xs text-amber-700 font-medium dark:text-amber-400">
          业务特例说明（仅作用于当前表，不污染全局共识权重）
        </div>
        <NInput
          v-model:value="exceptionReason"
          type="textarea"
          :rows="2"
          placeholder="例如：本表中 lxdh 实际登记的是单位固定座机号而非个人手机号"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <NButton size="small" quaternary @click="handleIgnore">仅忽略本次</NButton>
        <div class="flex items-center gap-2">
          <NButton size="small" secondary @click="handleConfirmException">
            {{ showReasonInput ? '提交业务特例' : '确认为业务特例' }}
          </NButton>
          <NButton size="small" type="primary" @click="handleAdopt">
            采纳历史共识 ({{ topConsensus?.priorDeName || '推荐项' }})
          </NButton>
        </div>
      </div>
    </template>
  </NModal>
</template>
