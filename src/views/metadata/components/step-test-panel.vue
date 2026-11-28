<script setup lang="ts">
import { computed } from 'vue';

defineOptions({
  name: 'StepTestPanel'
});

interface Props {
  stepDefs: Api.Metadata.TestConnectionStepDef[];
  result?: Api.Metadata.TestConnectionResult | null;
  loading?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  result: null,
  loading: false
});

interface DisplayStep {
  code: string;
  name: string;
  category: string;
  mandatory: boolean;
  status: string;
  durationMs?: number;
  summary?: string;
  errorMessage?: string;
  remediation?: string;
}

const displaySteps = computed<DisplayStep[]>(() => {
  if (props.result?.steps?.length) {
    return props.result.steps;
  }
  return props.stepDefs.map(def => ({
    code: def.code,
    name: def.name,
    category: def.category,
    mandatory: def.mandatory,
    status: props.loading ? 'RUNNING' : 'IDLE',
    summary: def.description
  }));
});

function getStatusTagType(status: string): NaiveUI.ThemeColor {
  if (status === 'PASSED') return 'success';
  if (status === 'WARNING') return 'warning';
  if (status === 'FAILED') return 'error';
  if (status === 'RUNNING') return 'info';
  return 'default';
}

function getStatusLabel(status: string) {
  const map: Record<string, string> = {
    PASSED: '通过',
    WARNING: '警告',
    FAILED: '失败',
    SKIPPED: '已短路跳过',
    RUNNING: '探测中',
    IDLE: '待检测'
  };
  return map[status] || status;
}
</script>

<template>
  <div class="rd-10px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/10 dark:bg-white/3">
    <div class="mb-10px flex items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <span class="text-13px text-slate-700 font-600 dark:text-slate-200">分步短路连接诊断</span>
        <NTag v-if="result" size="small" :type="result.passed ? 'success' : 'error'" :bordered="false">
          {{ result.passed ? '探测通过' : '探测失败' }}
        </NTag>
      </div>
      <span v-if="result" class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
        总耗时 {{ result.totalDurationMs }} ms
      </span>
    </div>

    <NAlert
      v-if="result"
      :type="
        result.overallStatus === 'PASSED'
          ? 'success'
          : result.overallStatus === 'PASSED_WITH_WARNINGS'
            ? 'warning'
            : 'error'
      "
      :bordered="false"
      class="mb-10px"
    >
      <div class="text-12px">
        <span>{{ result.message }}</span>
        <span v-if="result.serverVersion" class="ml-8px opacity-80">({{ result.serverVersion }})</span>
      </div>
    </NAlert>

    <div class="flex flex-col gap-8px">
      <div
        v-for="(step, idx) in displaySteps"
        :key="step.code"
        class="rd-8px border border-slate-200/70 bg-white px-12px py-9px dark:border-white/8 dark:bg-#1c1c1c"
      >
        <div class="flex items-center justify-between gap-8px">
          <div class="flex items-center gap-8px">
            <span
              class="h-20px w-20px inline-flex items-center justify-center rd-full bg-primary/12 text-11px text-primary font-700 tabular-nums"
            >
              {{ idx + 1 }}
            </span>
            <span class="text-13px text-slate-800 font-600 dark:text-slate-100">{{ step.name }}</span>
            <NTag size="tiny" :bordered="false" :type="step.category === 'GATE' ? 'primary' : 'default'">
              {{ step.category === 'GATE' ? '门禁' : step.mandatory ? '必选' : '可选' }}
            </NTag>
          </div>
          <div class="flex items-center gap-8px">
            <span
              v-if="step.durationMs !== undefined && step.status !== 'IDLE'"
              class="text-11px text-slate-400 tabular-nums"
            >
              {{ step.durationMs }} ms
            </span>
            <NTag size="small" :type="getStatusTagType(step.status)" :bordered="false">
              {{ getStatusLabel(step.status) }}
            </NTag>
          </div>
        </div>

        <div v-if="step.summary" class="mt-4px pl-28px text-12px text-slate-500 dark:text-slate-400">
          {{ step.summary }}
        </div>
        <div v-if="step.errorMessage" class="mt-4px pl-28px text-12px text-error">原因：{{ step.errorMessage }}</div>
        <div v-if="step.remediation" class="mt-3px pl-28px text-12px text-amber-600 dark:text-amber-400">
          排障建议：{{ step.remediation }}
        </div>
      </div>
    </div>
  </div>
</template>
