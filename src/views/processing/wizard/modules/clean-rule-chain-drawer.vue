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
  <NDrawer v-model:show="show" :width="680" placement="right">
    <NDrawerContent :title="`字段清洗规则链 · ${column?.sourceColName || ''}`" closable>
      <div class="mb-3 flex items-center gap-2">
        <NSelect
          v-model:value="selectedAddRuleCode"
          size="small"
          filterable
          clearable
          :loading="loadingRules"
          :options="ruleOptions"
          placeholder="从标准清洗规则库选择规则追加至流水线"
          class="flex-1"
        />
        <NButton size="small" type="primary" :disabled="!selectedAddRuleCode" @click="handleAddRule">追加规则</NButton>
      </div>

      <NEmpty
        v-if="!ruleSteps.length"
        description="暂未绑定清洗规则，可从上方规则库追加或在对标页一键采纳探查建议"
        class="my-6"
      />

      <div v-else class="flex flex-col gap-2.5">
        <NCard v-for="(step, idx) in ruleSteps" :key="`${step.ruleCode}-${idx}`" size="small" :bordered="true">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <NTag size="small" type="primary" :bordered="false">#{{ idx + 1 }}</NTag>
              <span class="text-sm font-medium">{{ step.ruleName }}</span>
              <span class="font-mono text-xs text-neutral-400">{{ step.ruleCode }}</span>
            </div>
            <NSpace :size="4">
              <NButton size="tiny" quaternary :disabled="idx === 0" @click="moveStep(idx, -1)">上移</NButton>
              <NButton size="tiny" quaternary :disabled="idx === ruleSteps.length - 1" @click="moveStep(idx, 1)">
                下移
              </NButton>
              <NButton size="tiny" type="error" quaternary @click="removeStep(idx)">移除</NButton>
            </NSpace>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-2">
            <NSelect v-model:value="step.triggerStage" size="tiny" :options="stageOptions" />
            <NSelect v-model:value="step.onErrorPolicy" size="tiny" :options="errorPolicyOptions" />
          </div>
        </NCard>
      </div>

      <NDivider />

      <!-- 实时沙盒试算 -->
      <NCard size="small" title="清洗规则链实时沙盒试算（生成标准 SQL 表达式）">
        <div class="flex gap-2">
          <NInput
            v-model:value="sandboxInput"
            size="small"
            placeholder="输入测试样本值，如：'  43010219900101123x  ' 或 '2026/05/01'"
          />
          <NButton size="small" type="info" secondary :loading="sandboxLoading" @click="runSandboxTest">
            试算验证
          </NButton>
        </div>
        <div v-if="sandboxResult" class="mt-3 space-y-2 text-xs">
          <div>
            <span class="text-neutral-500">试算输出：</span>
            <NTag type="success" size="small" :bordered="false">
              {{ sandboxResult.sandboxResult?.cleanedValue ?? sandboxResult.normalizedValue ?? '(空)' }}
            </NTag>
          </div>
          <div v-if="sandboxResult.compiledChain?.compiledSelectSql">
            <div class="mb-1 text-neutral-500">编译生成表达式：</div>
            <pre
              class="overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-2 font-mono text-[11px] text-emerald-300"
              >{{ sandboxResult.compiledChain.compiledSelectSql }}</pre
            >
          </div>
        </div>
      </NCard>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="show = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleConfirm">应用清洗规则链</NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
