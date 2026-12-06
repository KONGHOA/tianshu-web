<script setup lang="tsx">
import { computed } from 'vue';
import type { DataTableColumns } from 'naive-ui';

defineOptions({ name: 'ProcDryRunPreviewDrawer' });

interface Props {
  result: Api.Processing.DryRunResult | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

async function copyPreviewSql() {
  const sql = props.result?.previewSql?.trim();
  if (!sql) return;
  try {
    await navigator.clipboard.writeText(sql);
    window.$message?.success('已复制试跑 SQL 到剪贴板');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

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
        const cls = isOk
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
          : isBad
            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
        const dot = isOk ? 'bg-emerald-500' : isBad ? 'bg-rose-500' : 'bg-amber-500';
        return (
          <span class={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${cls}`}>
            <span class={`h-1.5 w-1.5 rounded-full ${dot}`} />
            {v}
          </span>
        );
      }
      return <span class="text-xs text-slate-700 font-mono dark:text-neutral-200">{row[c] ?? ''}</span>;
    }
  }));
});
</script>

<template>
  <NDrawer v-model:show="show" :width="960" placement="right">
    <NDrawerContent title="清洗标化试跑预览（零落表安全抽样）" closable :native-scrollbar="false">
      <template v-if="result">
        <!-- 4 项克制摘要条 -->
        <div class="mb-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">执行模式</div>
            <div class="mt-0.5 text-sm text-slate-900 font-semibold dark:text-neutral-100">
              {{ result.executionMode === 'LIVE_QUERY' ? '实时数仓试跑' : '离线规则模拟' }}
            </div>
          </div>

          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">抽样条数</div>
            <div class="mt-0.5 text-lg text-slate-900 font-semibold tabular-nums dark:text-neutral-100">
              {{ result.sampleCount }}
            </div>
          </div>

          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">预计合规入库</div>
            <div class="mt-0.5 text-lg text-emerald-700 font-semibold tabular-nums dark:text-emerald-400">
              {{ result.validCount }}
            </div>
          </div>

          <div
            class="rounded-lg border px-3.5 py-2.5"
            :class="
              Number(result.dirtyCount || 0) > 0
                ? 'border-rose-200/90 bg-rose-50/50 dark:border-rose-900/60 dark:bg-rose-950/25'
                : 'border-slate-200/80 bg-slate-50/70 dark:border-neutral-800 dark:bg-neutral-900/60'
            "
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">预计隔离问题行</div>
            <div
              class="mt-0.5 text-lg font-semibold tabular-nums"
              :class="
                Number(result.dirtyCount || 0) > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-neutral-100'
              "
            >
              {{ result.dirtyCount }}
            </div>
          </div>
        </div>

        <!-- 状态结论条 -->
        <div
          class="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs"
          :class="
            result.success
              ? 'border-emerald-200/80 bg-emerald-50/55 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-emerald-300'
              : 'border-amber-200/80 bg-amber-50/55 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-300'
          "
        >
          <div class="flex items-center gap-2">
            <icon-carbon-checkmark-filled v-if="result.success" class="shrink-0 text-14px text-emerald-600" />
            <icon-carbon-warning-alt v-else class="shrink-0 text-14px text-amber-600" />
            <span>{{ result.message }}</span>
          </div>
          <span class="font-mono text-[11px] tabular-nums opacity-75">耗时 {{ result.durationMs }} ms</span>
        </div>

        <!-- 抽样数据表 -->
        <div class="overflow-hidden rounded-lg border border-slate-200/80 dark:border-neutral-800">
          <NDataTable
            :columns="tableColumns"
            :data="result.rows || []"
            :bordered="false"
            :scroll-x="Math.max(880, (result.outputColumns?.length || 1) * 145)"
            :max-height="420"
            size="small"
          />
        </div>

        <!-- 试跑 SQL 面板 -->
        <div v-if="result.previewSql" class="mt-4 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900">
          <div class="flex items-center justify-between border-b border-slate-700/70 bg-slate-800/90 px-3.5 py-2">
            <span class="text-[11px] text-slate-200 font-medium font-mono">试跑实际执行 SQL</span>
            <NButton size="tiny" quaternary class="!text-slate-300 hover:!text-white" @click="copyPreviewSql">
              <template #icon>
                <icon-carbon-copy />
              </template>
              复制 SQL
            </NButton>
          </div>
          <pre class="proc-dryrun-sql">{{ result.previewSql }}</pre>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.proc-dryrun-sql {
  margin: 0;
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  padding: 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.6;
  color: rgb(110 231 183);
}
</style>
