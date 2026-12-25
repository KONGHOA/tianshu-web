<script setup lang="ts">
import { computed } from 'vue';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({
  name: 'StepTestPanel'
});

const themeStore = useThemeStore();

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

function getStatusMeta(status: string): { label: string; toneCls: string; badgeCls: string } {
  if (status === 'PASSED') {
    return {
      label: '通过',
      toneCls: 'text-[var(--ds-ok)]',
      badgeCls: 'bg-[var(--ds-ok-soft)] text-[var(--ds-ok)] border-[var(--ds-ok)]/25'
    };
  }
  if (status === 'WARNING') {
    return {
      label: '警告',
      toneCls: 'text-[var(--ds-warn)]',
      badgeCls: 'bg-[var(--ds-warn-soft)] text-[var(--ds-warn)] border-[var(--ds-warn)]/30'
    };
  }
  if (status === 'FAILED') {
    return {
      label: '失败',
      toneCls: 'text-[var(--ds-err)]',
      badgeCls: 'bg-[var(--ds-err-soft)] text-[var(--ds-err)] border-[var(--ds-err)]/25'
    };
  }
  if (status === 'RUNNING') {
    return {
      label: '探测中',
      toneCls: 'text-[var(--ds-accent)]',
      badgeCls: 'bg-[var(--ds-accent-soft)] text-[var(--ds-accent)] border-[var(--ds-accent)]/25'
    };
  }
  if (status === 'SKIPPED') {
    return {
      label: '已跳过',
      toneCls: 'text-[var(--ds-ink-tertiary)]',
      badgeCls: 'bg-[var(--ds-surface-subtle)] text-[var(--ds-ink-tertiary)] border-[var(--ds-border)]'
    };
  }
  return {
    label: '待检测',
    toneCls: 'text-[var(--ds-ink-tertiary)]',
    badgeCls: 'bg-[var(--ds-surface-subtle)] text-[var(--ds-ink-tertiary)] border-[var(--ds-border)]'
  };
}
</script>

<template>
  <section
    aria-label="分步连接诊断"
    class="ds-diag-panel rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] p-14px"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <div class="mb-10px flex flex-wrap items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <span class="text-13px text-[var(--ds-ink-primary)] font-600">分步连接诊断</span>
        <span
          v-if="result"
          class="inline-flex items-center gap-4px rd-full border px-8px py-2px text-12px font-600"
          :class="
            result.passed
              ? 'border-[var(--ds-ok)]/30 bg-[var(--ds-ok-soft)] text-[var(--ds-ok)]'
              : 'border-[var(--ds-err)]/30 bg-[var(--ds-err-soft)] text-[var(--ds-err)]'
          "
        >
          <icon-carbon-checkmark-filled v-if="result.passed" class="text-12px" />
          <icon-carbon-misuse-outline v-else class="text-12px" />
          <span>{{ result.passed ? '探测通过' : '探测失败' }}</span>
        </span>
      </div>
      <span v-if="result" class="text-12px text-[var(--ds-ink-tertiary)] font-mono tabular-nums">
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
      <div class="flex flex-wrap items-center gap-6px text-12.5px">
        <span>{{ result.message }}</span>
        <span v-if="result.serverVersion" class="rd-4px bg-black/5 px-6px py-1px text-12px font-mono dark:bg-white/10">
          {{ result.serverVersion }}
        </span>
      </div>
    </NAlert>

    <ol class="m-0 flex flex-col list-none gap-8px p-0">
      <li
        v-for="(step, idx) in displaySteps"
        :key="step.code"
        class="rd-8px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-12px py-10px"
      >
        <div class="flex items-center justify-between gap-8px">
          <div class="min-w-0 flex items-center gap-8px">
            <span
              class="h-22px w-22px inline-flex shrink-0 items-center justify-center rd-full text-12px font-600 font-mono tabular-nums"
              :class="
                step.status === 'PASSED'
                  ? 'bg-[var(--ds-ok-soft)] text-[var(--ds-ok)]'
                  : step.status === 'FAILED'
                    ? 'bg-[var(--ds-err-soft)] text-[var(--ds-err)]'
                    : step.status === 'WARNING'
                      ? 'bg-[var(--ds-warn-soft)] text-[var(--ds-warn)]'
                      : 'bg-[var(--ds-surface-subtle)] text-[var(--ds-ink-secondary)]'
              "
            >
              <icon-carbon-checkmark v-if="step.status === 'PASSED'" class="text-13px" />
              <icon-carbon-close v-else-if="step.status === 'FAILED'" class="text-13px" />
              <span v-else>{{ idx + 1 }}</span>
            </span>

            <span class="truncate text-13px text-[var(--ds-ink-primary)] font-600">{{ step.name }}</span>
            <span
              class="shrink-0 rd-4px border border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] px-6px py-1px text-11.5px text-[var(--ds-ink-secondary)] font-500 leading-none"
            >
              {{ step.category === 'GATE' ? '门禁' : step.mandatory ? '必选' : '可选' }}
            </span>
          </div>

          <div class="flex shrink-0 items-center gap-8px">
            <span
              v-if="step.durationMs !== undefined && step.status !== 'IDLE'"
              class="text-12px text-[var(--ds-ink-tertiary)] font-mono tabular-nums"
            >
              {{ step.durationMs }} ms
            </span>
            <span
              class="inline-flex items-center gap-4px rd-6px border px-7px py-2px text-12px font-500"
              :class="getStatusMeta(step.status).badgeCls"
            >
              <icon-carbon-checkmark-filled v-if="step.status === 'PASSED'" class="text-12px" />
              <icon-carbon-warning-alt v-else-if="step.status === 'WARNING'" class="text-12px" />
              <icon-carbon-misuse-outline v-else-if="step.status === 'FAILED'" class="text-12px" />
              <icon-carbon-time v-else class="text-12px" />
              <span>{{ getStatusMeta(step.status).label }}</span>
            </span>
          </div>
        </div>

        <div v-if="step.summary" class="mt-5px pl-30px text-12px text-[var(--ds-ink-tertiary)] leading-relaxed">
          {{ step.summary }}
        </div>
        <div v-if="step.errorMessage" class="mt-5px pl-30px text-12px text-[var(--ds-err)] leading-relaxed">
          原因：{{ step.errorMessage }}
        </div>
        <div v-if="step.remediation" class="mt-4px pl-30px text-12px text-[var(--ds-warn)] leading-relaxed">
          排障建议：{{ step.remediation }}
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
/* 独立兜底 Token，确保在详情抽屉与新建向导两种宿主下均通过 WCAG AA */
.ds-diag-panel {
  --ds-surface: #ffffff;
  --ds-surface-subtle: #f8f9fb;
  --ds-border: #e5e7eb;
  --ds-ink-primary: #111827;
  --ds-ink-secondary: #4b5563;
  --ds-ink-tertiary: #596373;
  --ds-accent: #1d4ed8;
  --ds-accent-soft: #eff4ff;
  --ds-ok: #047857;
  --ds-ok-soft: #ecfdf5;
  --ds-warn: #b45309;
  --ds-warn-soft: #fffbeb;
  --ds-err: #be123c;
  --ds-err-soft: #fff1f2;
}

.ds-diag-panel.is-dark {
  --ds-surface: #181b22;
  --ds-surface-subtle: #14171e;
  --ds-border: rgb(255 255 255 / 9%);
  --ds-ink-primary: #f1f5f9;
  --ds-ink-secondary: #a1adbf;
  --ds-ink-tertiary: #8b97ab;
  --ds-accent: #60a5fa;
  --ds-accent-soft: rgb(59 130 246 / 16%);
  --ds-ok: #34d399;
  --ds-ok-soft: rgb(16 185 129 / 14%);
  --ds-warn: #fbbf24;
  --ds-warn-soft: rgb(245 158 11 / 14%);
  --ds-err: #fb7185;
  --ds-err-soft: rgb(244 63 94 / 15%);
}
</style>
