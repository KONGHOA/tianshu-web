<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useThemeStore } from '@/store/modules/theme';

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

const themeStore = useThemeStore();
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
    { key: 'distinctRate', label: '唯一性占比', suffix: '%' },
    { key: 'pattern', label: '内容格式特征' }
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
    window.$message?.warning('请填写业务特例说明（仅作用于当前表，不影响其他表的自动对标）');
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
  <NModal v-model:show="show" preset="card" title="历史对标一致性提醒" class="max-w-[94vw] w-[680px]">
    <div v-if="conflict && topConsensus" class="proc-studio-scope" :class="{ 'is-dark': themeStore.darkMode }">
      <div
        class="mb-4 flex items-start gap-2.5 rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300"
      >
        <icon-carbon-warning-alt class="mt-0.5 shrink-0 text-15px" />
        <div class="leading-relaxed">{{ conflict.warningMessage }}</div>
      </div>

      <!-- 对比双栏：历史群体共识 vs 当前选择 -->
      <div class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div class="rounded-xl border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] p-3.5">
          <div class="mb-1.5 flex items-center justify-between text-xs">
            <span class="font-semibold text-emerald-700 dark:text-emerald-400">历史对标记录</span>
            <span class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px]">推荐沿用</span>
          </div>
          <div class="text-sm font-semibold proc-ink-1">
            {{ topConsensus.priorDeName }}
            <span v-if="topConsensus.priorDeCode" class="ml-1 text-xs font-normal font-mono proc-ink-3">
              {{ topConsensus.priorDeCode }}
            </span>
          </div>
          <div v-if="topConsensus.priorDqNames?.length" class="mt-1.5 flex flex-wrap gap-1">
            <span
              v-for="dq in topConsensus.priorDqNames"
              :key="dq"
              class="proc-pill proc-pill-neutral !py-0 !text-[11px]"
            >
              限定词 · {{ dq }}
            </span>
          </div>
          <div class="mt-2.5 space-y-1 text-xs proc-ink-2 proc-tabular">
            <div>历史确认：{{ topConsensus.confirmCount }} 次（{{ topConsensus.distinctUserCount }} 位成员）</div>
            <div>最近确认人：{{ topConsensus.lastConfirmUserName || '—' }}</div>
            <div class="truncate">涉及数据表：{{ confirmedTablesText }}</div>
            <div v-if="topConsensus.lastConfirmTime" class="font-mono text-[11.5px] proc-ink-3">
              {{ topConsensus.lastConfirmTime }}
            </div>
          </div>
        </div>

        <div class="proc-recessed p-3.5">
          <div class="mb-1.5 text-xs font-semibold proc-ink-2">当前准备选择</div>
          <div class="text-sm font-semibold text-amber-700 dark:text-amber-400">
            {{ conflict.chosenDeName }}
          </div>
          <div class="mt-2.5 space-y-1 text-xs proc-ink-2">
            <div>
              源字段名：
              <span class="font-mono proc-ink-1">{{ conflict.sourceColName }}</span>
            </div>
            <div>源字段注释：{{ conflict.sourceColComment || '—' }}</div>
            <div>
              匹配依据：{{
                topConsensus.matchDimension === 'EXACT_COL' || topConsensus.matchDimension === 'COL_NAME'
                  ? '历史同名字段记录'
                  : topConsensus.matchDimension === 'EXACT_COMMENT'
                    ? '历史同注释字段记录'
                    : '历史同类字段记录'
              }}
            </div>
          </div>
        </div>
      </div>

      <!-- 数据画像特征比对表 -->
      <div class="mb-4 overflow-hidden rounded-xl border border-[var(--proc-border)]">
        <div
          class="grid grid-cols-3 border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3.5 py-2 text-xs font-semibold proc-ink-2"
        >
          <div>探查指标</div>
          <div>历史字段特征</div>
          <div>当前字段特征</div>
        </div>
        <div class="divide-y divide-[var(--proc-border)]">
          <div
            v-for="row in fingerprintRows"
            :key="row.label"
            class="grid grid-cols-3 px-3.5 py-1.5 text-xs"
            :class="row.differs ? 'bg-[var(--proc-warn-soft)]' : ''"
          >
            <div class="proc-ink-2">{{ row.label }}</div>
            <div class="font-mono proc-ink-1 proc-tabular">{{ row.priorVal }}</div>
            <div
              class="font-mono proc-tabular"
              :class="row.differs ? 'font-semibold text-amber-700 dark:text-amber-400' : 'proc-ink-1'"
            >
              {{ row.currVal }}
            </div>
          </div>
        </div>
      </div>

      <!-- 业务特例差异理由输入框 -->
      <div v-if="showReasonInput" class="mb-1">
        <div class="mb-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          业务特例说明（仅作用于当前表，不影响其他表的自动对标结果）
        </div>
        <NInput
          v-model:value="exceptionReason"
          type="textarea"
          :rows="2"
          placeholder="例如：本表中 lxdh 实际登记的是单位固定座机号而非个人手机号"
        />
      </div>
    </div>

    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <button type="button" class="proc-tool-btn" @click="handleIgnore">仅忽略本次</button>
        <div class="flex items-center gap-2">
          <button type="button" class="proc-tool-btn" @click="handleConfirmException">
            {{ showReasonInput ? '提交业务特例' : '确认为业务特例' }}
          </button>
          <button type="button" class="proc-primary-btn" @click="handleAdopt">
            沿用历史对标 ({{ topConsensus?.priorDeName || '推荐项' }})
          </button>
        </div>
      </div>
    </template>
  </NModal>
</template>
