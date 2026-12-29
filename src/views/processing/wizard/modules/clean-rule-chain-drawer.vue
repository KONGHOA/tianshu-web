<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { fetchRunStdRuleSandbox, fetchStdUdfRules } from '@/service/api/governance';
import { useThemeStore } from '@/store/modules/theme';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';

defineOptions({ name: 'ProcCleanRuleChainDrawer' });

interface Props {
  column: Api.Processing.ProcTaskColumn | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

const emit = defineEmits<{
  (e: 'save', rules: Api.Processing.CleanRuleStep[]): void;
}>();

const themeStore = useThemeStore();
const loadingRules = ref(false);
const allUdfRules = ref<Api.GovernanceStandard.StdUdfRule[]>([]);
const ruleSteps = ref<Api.Processing.CleanRuleStep[]>([]);
const selectedAddRuleCode = ref<string | null>(null);

// 沙盒在线试算
const sandboxInput = ref('');
const sandboxLoading = ref(false);
const sandboxResult = ref<Api.GovernanceStandard.RuleSandboxResponse | null>(null);

const ruleOptions = computed(() =>
  allUdfRules.value.map(r => ({
    label: `${r.ruleName} (${r.ruleCode})`,
    value: r.ruleCode
  }))
);

const stageOptions = [
  { label: '转码前清洗', value: 'PRE_TRANSCODE' },
  { label: '转码后校验', value: 'POST_VALIDATE' },
  { label: '输出脱敏处理', value: 'EXPORT_MASK' }
];

const errorPolicyOptions = [
  { label: '转入问题库', value: 'QUARANTINE' },
  { label: '保留原值继续流转', value: 'KEEP_RAW' },
  { label: '置空并通过', value: 'NULLIFY' }
];

async function loadRuleLibrary() {
  loadingRules.value = true;
  try {
    const res = await fetchStdUdfRules({ enabled: '1' });
    if (!res.error && res.data) allUdfRules.value = res.data;
  } finally {
    loadingRules.value = false;
  }
}

function handleAddRule() {
  if (!selectedAddRuleCode.value) return;
  const hit = allUdfRules.value.find(r => r.ruleCode === selectedAddRuleCode.value);
  if (!hit) return;
  ruleSteps.value.push({
    ruleId: hit.ruleId,
    ruleCode: hit.ruleCode,
    ruleName: hit.ruleName,
    triggerStage: 'PRE_TRANSCODE',
    onErrorPolicy: 'QUARANTINE',
    params: {}
  });
  selectedAddRuleCode.value = null;
}

function moveStep(idx: number, delta: number) {
  const next = idx + delta;
  if (next < 0 || next >= ruleSteps.value.length) return;
  const arr = [...ruleSteps.value];
  const [item] = arr.splice(idx, 1);
  arr.splice(next, 0, item);
  ruleSteps.value = arr;
}

function removeStep(idx: number) {
  ruleSteps.value.splice(idx, 1);
}

async function runSandboxTest() {
  if (!props.column) return;
  sandboxLoading.value = true;
  sandboxResult.value = null;
  try {
    const res = await fetchRunStdRuleSandbox({
      dialect: 'doris',
      columnName: props.column.sourceColName,
      rawValue: sandboxInput.value,
      deId: props.column.deId || undefined,
      ruleBindings: ruleSteps.value.map((s, idx) => ({
        ruleId: s.ruleId ?? 0,
        ruleCode: s.ruleCode,
        ruleName: s.ruleName,
        triggerStage: s.triggerStage,
        onErrorPolicy: s.onErrorPolicy,
        sortOrder: idx + 1,
        params: s.params || {}
      }))
    });
    if (!res.error && res.data) {
      sandboxResult.value = res.data;
    }
  } finally {
    sandboxLoading.value = false;
  }
}

function handleConfirm() {
  emit('save', JSON.parse(JSON.stringify(ruleSteps.value)));
  show.value = false;
}

watch(
  () => [show.value, props.column],
  ([visible]) => {
    if (visible && props.column) {
      ruleSteps.value = JSON.parse(JSON.stringify(props.column.cleanRulesJson || []));
      sandboxResult.value = null;
    }
  }
);

onMounted(() => {
  loadRuleLibrary();
});
</script>

<template>
  <NDrawer v-model:show="show" width="min(660px, 94vw)" placement="right">
    <NDrawerContent :title="`字段清洗规则链 · ${column?.sourceColName || ''}`" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-4" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 追加规则栏 -->
        <div class="flex items-center gap-2">
          <NSelect
            v-model:value="selectedAddRuleCode"
            size="small"
            filterable
            clearable
            :loading="loadingRules"
            :options="ruleOptions"
            placeholder="从标准清洗规则库选择规则追加至流水线"
            class="min-w-0 flex-1"
          />
          <button type="button" class="proc-primary-btn" :disabled="!selectedAddRuleCode" @click="handleAddRule">
            <icon-carbon-add class="text-14px" />
            <span>追加</span>
          </button>
        </div>

        <!-- 规则流水线 -->
        <div v-if="!ruleSteps.length" class="proc-recessed border-dashed py-8">
          <NEmpty description="暂未绑定清洗规则，可从上方规则库追加或采纳探查建议" />
        </div>

        <div v-else class="flex flex-col gap-2.5">
          <div v-for="(step, idx) in ruleSteps" :key="`${step.ruleCode}-${idx}`" class="proc-recessed p-3">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0 flex items-center gap-2">
                <span
                  class="h-5 w-5 inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--proc-accent-soft)] font-mono text-[11px] font-semibold text-[var(--proc-accent)] proc-tabular"
                >
                  {{ idx + 1 }}
                </span>
                <span class="truncate text-xs font-semibold proc-ink-1">{{ step.ruleName }}</span>
                <span class="truncate font-mono text-[11px] proc-ink-3">{{ step.ruleCode }}</span>
              </div>

              <div class="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  class="proc-row-icon-btn"
                  aria-label="上移规则"
                  :disabled="idx === 0"
                  @click="moveStep(idx, -1)"
                >
                  <icon-carbon-arrow-up class="text-14px" />
                </button>
                <button
                  type="button"
                  class="proc-row-icon-btn"
                  aria-label="下移规则"
                  :disabled="idx === ruleSteps.length - 1"
                  @click="moveStep(idx, 1)"
                >
                  <icon-carbon-arrow-down class="text-14px" />
                </button>
                <button
                  type="button"
                  class="proc-row-icon-btn is-danger"
                  aria-label="移除规则"
                  @click="removeStep(idx)"
                >
                  <icon-carbon-trash-can class="text-14px" />
                </button>
              </div>
            </div>

            <div class="mt-2.5 grid grid-cols-2 gap-2">
              <NSelect v-model:value="step.triggerStage" size="tiny" :options="stageOptions" />
              <NSelect v-model:value="step.onErrorPolicy" size="tiny" :options="errorPolicyOptions" />
            </div>
          </div>
        </div>

        <!-- 实时样本试算 -->
        <div class="border-t border-[var(--proc-border)] pt-4">
          <div class="mb-2.5 flex items-center justify-between">
            <span class="text-xs font-semibold proc-ink-1">规则链即时试算验证</span>
            <span class="text-xs proc-ink-3">实时预览清洗结果与转换表达式</span>
          </div>

          <div class="flex gap-2">
            <NInput
              v-model:value="sandboxInput"
              size="small"
              placeholder="输入样本值，如：'  43010219900101123x  ' 或 '2026/05/01'"
              class="flex-1"
              @keyup.enter="runSandboxTest"
            />
            <button type="button" class="proc-tool-btn" :disabled="sandboxLoading" @click="runSandboxTest">
              <icon-carbon-play class="text-14px" />
              <span>{{ sandboxLoading ? '试算中...' : '试算' }}</span>
            </button>
          </div>

          <div v-if="sandboxResult" class="mt-3 flex flex-col gap-2.5">
            <div class="proc-recessed flex items-center gap-2 px-3 py-2 text-xs">
              <span class="proc-ink-2">试算结果</span>
              <span class="proc-pill proc-pill-ok font-mono font-semibold">
                {{ sandboxResult.sandboxResult?.cleanedValue ?? sandboxResult.normalizedValue ?? '(空)' }}
              </span>
            </div>
            <ProcSqlViewer
              v-if="sandboxResult.compiledChain?.compiledSelectSql"
              :model-value="sandboxResult.compiledChain.compiledSelectSql"
              title="清洗转换表达式"
              min-height="90px"
              max-height="180px"
            />
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" class="proc-tool-btn" @click="show = false">取消</button>
          <button type="button" class="proc-primary-btn" @click="handleConfirm">应用规则链</button>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
