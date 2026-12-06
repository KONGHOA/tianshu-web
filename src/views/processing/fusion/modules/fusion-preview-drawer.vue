<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { DataTableColumns } from 'naive-ui';

defineOptions({ name: 'FusionPreviewDrawer' });

interface Props {
  show: boolean;
  initialTab?: 'dryrun' | 'sql';
  fusionStrategy?: string;
  dryRunResult: Api.Processing.DryRunResult | null;
  compiledSql: Api.Processing.CompiledSqlResult | null;
  loadingDryRun: boolean;
  loadingSql: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  initialTab: 'dryrun',
  fusionStrategy: 'UNION_ALL_ONLY'
});

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'locateBranchJoin', branchCode: string): void;
}>();

const activeTab = ref<'dryrun' | 'sql'>('dryrun');

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const cols = props.dryRunResult?.outputColumns || [];
  return cols.map(c => ({
    title: c,
    key: c,
    minWidth: c === '来源分支' || c === '判定状态' ? 110 : 140,
    ellipsis: { tooltip: true }
  }));
});

async function copySql(sql?: string) {
  if (!sql?.trim()) return;
  try {
    await navigator.clipboard.writeText(sql);
    window.$message?.success('已复制治理 SQL 到剪贴板');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

watch(
  () => [props.show, props.initialTab] as const,
  ([visible, tab]) => {
    if (visible) activeTab.value = tab;
  }
);
</script>

<template>
  <NDrawer :show="show" :width="960" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent title="多表融合试跑抽样与治理 SQL 预览" closable>
      <NTabs v-model:value="activeTab" type="line" size="small" class="mb-3">
        <NTabPane name="dryrun" tab="试跑抽样结果" />
        <NTabPane name="sql" tab="自动生成的治理 SQL" />
      </NTabs>

      <div v-if="activeTab === 'dryrun'">
        <NSpin :show="loadingDryRun">
          <NEmpty
            v-if="!dryRunResult && !loadingDryRun"
            description="点击顶部工具栏「试跑」或分支列头「试跑」查看真实抽样数据"
          />
          <template v-else-if="dryRunResult">
            <NAlert :type="dryRunResult.success ? 'success' : 'error'" :bordered="false" class="mb-3 text-xs">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span>{{ dryRunResult.message }}</span>
                <span class="font-mono text-[11px] opacity-80">
                  耗时 {{ dryRunResult.durationMs }} ms · {{ dryRunResult.executionMode }}
                </span>
              </div>
            </NAlert>

            <!-- 分支行数守恒与 1:N JOIN 膨胀诊断统计条 -->
            <div v-if="dryRunResult.branchStats?.length" class="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
              <div
                v-for="bs in dryRunResult.branchStats"
                :key="bs.branchCode"
                class="rounded-lg border px-3 py-2 text-xs"
                :class="
                  bs.inflationAlert
                    ? 'border-amber-300 bg-amber-50/70 dark:border-amber-700/60 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-slate-50/70 dark:border-neutral-800 dark:bg-neutral-900'
                "
              >
                <div class="flex items-center justify-between gap-1">
                  <span class="truncate font-medium" :title="bs.branchName">{{ bs.branchName }}</span>
                  <NTag size="tiny" type="info" :bordered="false">{{ bs.branchCode }}</NTag>
                </div>
                <div class="mt-1 font-mono text-sm font-semibold text-primary">
                  {{ bs.keptCount }}
                  <span class="text-[11px] font-normal text-neutral-400">
                    {{ fusionStrategy === 'FIELD_SURVIVORSHIP' ? '覆盖实体' : '保留' }} / 输入 {{ bs.rawCount }} 行
                  </span>
                </div>
                <div
                  v-if="bs.inflationAlert"
                  class="mt-1.5 flex items-center justify-between gap-1 border-t border-amber-200/80 pt-1 text-[11px] text-amber-700 dark:border-amber-800/60 dark:text-amber-300"
                >
                  <span>⚠ 膨胀 {{ bs.inflationRatio }}× ({{ bs.mainRawCount }}→{{ bs.rawCount }})</span>
                  <NButton size="tiny" text type="warning" @click="emit('locateBranchJoin', bs.branchCode)">
                    防膨胀→
                  </NButton>
                </div>
              </div>
            </div>

            <NDataTable
              v-if="dryRunResult.success"
              :columns="tableColumns"
              :data="dryRunResult.rows || []"
              size="small"
              :max-height="460"
              :scroll-x="Math.max(820, tableColumns.length * 145)"
            />

            <NCollapse v-if="dryRunResult.previewSql" class="mt-3">
              <NCollapseItem title="查看本次试跑实际执行的 SQL" name="preview-sql">
                <pre class="max-h-56 overflow-auto rounded bg-slate-900 p-3 font-mono text-xs text-emerald-300">{{
                  dryRunResult.previewSql
                }}</pre>
              </NCollapseItem>
            </NCollapse>
          </template>
        </NSpin>
      </div>

      <div v-else>
        <NSpin :show="loadingSql">
          <div v-if="compiledSql?.warnings?.length" class="mb-3 space-y-1.5">
            <NAlert v-for="(w, i) in compiledSql.warnings" :key="i" type="warning" :bordered="false" class="text-xs">
              {{ w }}
            </NAlert>
          </div>
          <div class="overflow-hidden rounded-lg border border-slate-700 bg-slate-900">
            <div class="flex items-center justify-between border-b border-slate-700 bg-slate-800 px-3.5 py-2">
              <span class="font-mono text-xs text-slate-200">Apache Doris 3.x · 分层 CTE 融合主 SQL</span>
              <NButton size="tiny" quaternary class="!text-slate-200" @click="copySql(compiledSql?.mainSql)">
                复制 SQL
              </NButton>
            </div>
            <pre class="max-h-120 overflow-auto whitespace-pre-wrap p-4 font-mono text-xs leading-6 text-emerald-300">{{
              compiledSql?.mainSql || '-- 请先保存融合草稿并点击编译 SQL'
            }}</pre>
          </div>

          <NCollapse v-if="compiledSql?.reconcileSql" class="mt-3">
            <NCollapseItem title="守恒对账统计 SQL（GA/DSJ 213 联动）" name="reconcile-sql">
              <pre class="max-h-48 overflow-auto rounded bg-slate-900 p-3 font-mono text-xs text-sky-300">{{
                compiledSql.reconcileSql
              }}</pre>
            </NCollapseItem>
          </NCollapse>
        </NSpin>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
