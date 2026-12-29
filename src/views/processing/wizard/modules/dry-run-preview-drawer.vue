<script setup lang="tsx">
import { computed } from 'vue';
import type { DataTableColumns } from 'naive-ui';
import { useThemeStore } from '@/store/modules/theme';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';
import { createProcTableThemeOverrides, formatExecutionMode } from '../../utils/proc-copy';

defineOptions({ name: 'ProcDryRunPreviewDrawer' });

interface Props {
  result: Api.Processing.DryRunResult | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

const themeStore = useThemeStore();
const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const cols = props.result?.outputColumns || [];
  return cols.map(c => ({
    title: c,
    key: c,
    minWidth: c === '判定状态' ? 110 : 140,
    ellipsis: { tooltip: true },
    render: row => {
      if (c === '判定状态') {
        const v = String(row[c] || '');
        const isOk = v.includes('合规');
        const isBad = v.includes('隔离');
        const cls = isOk ? 'proc-pill-ok' : isBad ? 'proc-pill-err' : 'proc-pill-warn';
        const dot = isOk
          ? 'bg-emerald-600 dark:bg-emerald-400'
          : isBad
            ? 'bg-rose-600 dark:bg-rose-400'
            : 'bg-amber-600 dark:bg-amber-400';
        return (
          <span class={`proc-pill !text-[11px] ${cls}`}>
            <span class={`h-1.5 w-1.5 rounded-full ${dot}`} />
            {v}
          </span>
        );
      }
      return <span class="text-xs font-mono proc-ink-1">{row[c] ?? ''}</span>;
    }
  }));
});
</script>

<template>
  <NDrawer v-model:show="show" width="min(960px, 94vw)" placement="right">
    <NDrawerContent title="标准化抽样试运行预览（不落库抽样）" closable :native-scrollbar="false">
      <div v-if="result" class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 4 项克制摘要条 -->
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div class="proc-recessed px-3.5 py-2.5">
            <div class="text-xs proc-ink-2">执行模式</div>
            <div class="mt-0.5 text-sm font-semibold proc-ink-1">
              {{ formatExecutionMode(result.executionMode) }}
            </div>
          </div>

          <div class="proc-recessed px-3.5 py-2.5">
            <div class="text-xs proc-ink-2">抽样条数</div>
            <div class="mt-0.5 text-lg font-semibold proc-ink-1 proc-tabular">{{ result.sampleCount }}</div>
          </div>

          <div class="proc-recessed px-3.5 py-2.5">
            <div class="text-xs proc-ink-2">预计合规入库</div>
            <div class="mt-0.5 text-lg font-semibold text-emerald-700 proc-tabular dark:text-emerald-400">
              {{ result.validCount }}
            </div>
          </div>

          <div
            class="proc-recessed px-3.5 py-2.5"
            :class="
              Number(result.dirtyCount || 0) > 0 ? '!border-[var(--proc-err-border)] !bg-[var(--proc-err-soft)]' : ''
            "
          >
            <div class="text-xs proc-ink-2">预计转入问题库行数</div>
            <div
              class="mt-0.5 text-lg font-semibold proc-tabular"
              :class="Number(result.dirtyCount || 0) > 0 ? 'text-rose-700 dark:text-rose-400' : 'proc-ink-1'"
            >
              {{ result.dirtyCount }}
            </div>
          </div>
        </div>

        <!-- 状态结论条 -->
        <div
          class="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs"
          :class="
            result.success
              ? 'border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] text-emerald-800 dark:text-emerald-300'
              : 'border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] text-amber-800 dark:text-amber-300'
          "
        >
          <div class="flex items-center gap-2">
            <icon-carbon-checkmark-filled v-if="result.success" class="shrink-0 text-14px" />
            <icon-carbon-warning-alt v-else class="shrink-0 text-14px" />
            <span>{{ result.message }}</span>
          </div>
          <span class="font-mono text-[11.5px] proc-tabular">耗时 {{ result.durationMs }} ms</span>
        </div>

        <!-- 抽样数据表 -->
        <div class="overflow-hidden rounded-lg border border-[var(--proc-border)]">
          <NDataTable
            :columns="tableColumns"
            :data="result.rows || []"
            :bordered="false"
            :scroll-x="Math.max(880, (result.outputColumns?.length || 1) * 145)"
            :max-height="420"
            :theme-overrides="tableThemeOverrides"
            size="small"
          />
        </div>

        <!-- 双主题试运行 SQL 面板 -->
        <ProcSqlViewer
          v-if="result.previewSql"
          :model-value="result.previewSql"
          title="本次试运行实际执行脚本"
          min-height="160px"
          max-height="260px"
        />
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
