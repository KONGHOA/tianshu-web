<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { fetchRunStdRuleSandbox, fetchStdUdfRules } from '@/service/api/governance';

defineOptions({ name: 'ProcCleanRuleChainDrawer' });

interface Props {
  column: Api.Processing.ProcTaskColumn | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

const emit = defineEmits<{
  (e: 'save', rules: Api.Processing.CleanRuleStep[]): void;
}>();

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
  { label: '转码前清洗 (PRE_TRANSCODE)', value: 'PRE_TRANSCODE' },
  { label: '转码后校验 (POST_VALIDATE)', value: 'POST_VALIDATE' },
  { label: '输出脱敏 (EXPORT_MASK)', value: 'EXPORT_MASK' }
];

const errorPolicyOptions = [
  { label: '隔离问题库 (QUARANTINE)', value: 'QUARANTINE' },
  { label: '保留原值 (KEEP_RAW)', value: 'KEEP_RAW' },
  { label: '置空通过 (NULLIFY)', value: 'NULLIFY' }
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
  <NDrawer v-model:show="show" :width="660" placement="right">
    <NDrawerContent :title="`字段清洗规则链 · ${column?.sourceColName || ''}`" closable :native-scrollbar="false">
      <!-- 追加规则栏 -->
      <div class="mb-4 flex items-center gap-2">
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
        <NButton size="small" type="primary" :disabled="!selectedAddRuleCode" @click="handleAddRule">
          <template #icon>
            <icon-carbon-add />
          </template>
          追加
        </NButton>
      </div>

      <!-- 规则流水线 -->
      <div
        v-if="!ruleSteps.length"
        class="my-4 rounded-xl border border-slate-200/80 border-dashed py-8 dark:border-neutral-800"
      >
        <NEmpty description="暂未绑定清洗规则，可从上方规则库追加或采纳探查建议" />
      </div>

      <div v-else class="flex flex-col gap-2.5">
        <div
          v-for="(step, idx) in ruleSteps"
          :key="`${step.ruleCode}-${idx}`"
          class="rounded-xl border border-slate-200/90 bg-slate-50/45 p-3 dark:border-neutral-800 dark:bg-neutral-900/45"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0 flex items-center gap-2">
              <span
                class="h-5 w-5 inline-flex shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] text-white font-mono font-semibold dark:bg-neutral-100 dark:text-neutral-900"
              >
                {{ idx + 1 }}
              </span>
              <span class="truncate text-xs text-slate-900 font-semibold dark:text-neutral-100">
                {{ step.ruleName }}
              </span>
              <span class="truncate text-[11px] text-slate-400 font-mono">{{ step.ruleCode }}</span>
            </div>

            <div class="flex shrink-0 items-center gap-0.5">
              <NButton size="tiny" quaternary circle aria-label="上移" :disabled="idx === 0" @click="moveStep(idx, -1)">
                <template #icon>
                  <icon-mdi-arrow-up-thin class="text-15px" />
                </template>
              </NButton>
              <NButton
                size="tiny"
                quaternary
                circle
                aria-label="下移"
                :disabled="idx === ruleSteps.length - 1"
                @click="moveStep(idx, 1)"
              >
                <template #icon>
                  <icon-mdi-arrow-down-thin class="text-15px" />
                </template>
              </NButton>
              <NButton size="tiny" quaternary circle aria-label="移除规则" @click="removeStep(idx)">
                <template #icon>
                  <icon-carbon-trash-can class="text-14px text-slate-400 hover:text-rose-500" />
                </template>
              </NButton>
            </div>
          </div>

          <div class="mt-2.5 grid grid-cols-2 gap-2">
            <NSelect v-model:value="step.triggerStage" size="tiny" :options="stageOptions" />
            <NSelect v-model:value="step.onErrorPolicy" size="tiny" :options="errorPolicyOptions" />
          </div>
        </div>
      </div>

      <!-- 实时沙盒试算 -->
      <div class="mt-5 border-t border-slate-100 pt-4 dark:border-neutral-800/80">
        <div class="mb-2.5 flex items-center justify-between">
          <span class="text-xs text-slate-700 font-semibold dark:text-neutral-200">规则链实时沙盒试算</span>
          <span class="text-[11px] text-slate-400">即时预览清洗输出与编译 SQL</span>
        </div>

        <div class="flex gap-2">
          <NInput
            v-model:value="sandboxInput"
            size="small"
            placeholder="输入样本值，如：'  43010219900101123x  ' 或 '2026/05/01'"
            class="flex-1"
            @keyup.enter="runSandboxTest"
          />
          <NButton size="small" secondary :loading="sandboxLoading" @click="runSandboxTest">
            <template #icon>
              <icon-carbon-play />
            </template>
            试算
          </NButton>
        </div>

        <div
          v-if="sandboxResult"
          class="mt-3 flex flex-col gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/50"
        >
          <div class="flex items-center gap-2">
            <span class="text-slate-500">试算结果</span>
            <span
              class="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 font-semibold font-mono dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              {{ sandboxResult.sandboxResult?.cleanedValue ?? sandboxResult.normalizedValue ?? '(空)' }}
            </span>
          </div>
          <div v-if="sandboxResult.compiledChain?.compiledSelectSql">
            <div class="mb-1 text-[11px] text-slate-400">编译表达式</div>
            <pre class="proc-sandbox-sql">{{ sandboxResult.compiledChain.compiledSelectSql }}</pre>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" quaternary @click="show = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleConfirm">应用规则链</NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.proc-sandbox-sql {
  margin: 0;
  overflow: auto;
  white-space: pre-wrap;
  border-radius: 6px;
  background-color: rgb(15 23 42);
  padding: 10px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  line-height: 1.55;
  color: rgb(110 231 183);
}
</style>
