<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { DataTableColumns } from 'naive-ui';
import { useThemeStore } from '@/store/modules/theme';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';
import { createProcTableThemeOverrides, formatExecutionMode } from '../../utils/proc-copy';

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

const themeStore = useThemeStore();
const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));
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

watch(
  () => [props.show, props.initialTab] as const,
  ([visible, tab]) => {
    if (visible) activeTab.value = tab;
  }
);
</script>

<template>
  <NDrawer :show="show" width="min(960px, 94vw)" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent title="多表融合抽样试运行与脚本预览" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <div class="proc-segmented self-start">
          <button
            type="button"
            class="proc-seg-btn"
            :class="{ 'is-selected': activeTab === 'dryrun' }"
            @click="activeTab = 'dryrun'"
          >
            抽样试运行结果
          </button>
          <button
            type="button"
            class="proc-seg-btn"
            :class="{ 'is-selected': activeTab === 'sql' }"
            @click="activeTab = 'sql'"
          >
            自动生成的治理脚本
          </button>
        </div>

        <div v-if="activeTab === 'dryrun'">
          <NSpin :show="loadingDryRun">
            <NEmpty
              v-if="!dryRunResult && !loadingDryRun"
              description="点击顶部工具栏「抽样试运行」或分支菜单「单路分支试运行」查看抽样结果"
              class="py-12"
            />
            <div v-else-if="dryRunResult" class="flex flex-col gap-3.5">
              <div
                class="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs"
                :class="
                  dryRunResult.success
                    ? 'border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] text-emerald-800 dark:text-emerald-300'
                    : 'border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] text-rose-700 dark:text-rose-300'
                "
              >
                <span>{{ dryRunResult.message }}</span>
                <span class="font-mono text-[11.5px] proc-tabular">
                  耗时 {{ dryRunResult.durationMs }} ms · {{ formatExecutionMode(dryRunResult.executionMode) }}
                </span>
              </div>

              <!-- 分支行数守恒与一对多关联膨胀诊断 -->
              <div v-if="dryRunResult.branchStats?.length" class="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <div
                  v-for="bs in dryRunResult.branchStats"
                  :key="bs.branchCode"
                  class="proc-recessed px-3 py-2.5 text-xs"
                  :class="bs.inflationAlert ? '!border-[var(--proc-warn-border)] !bg-[var(--proc-warn-soft)]' : ''"
                >
                  <div class="flex items-center justify-between gap-1">
                    <span class="truncate font-semibold proc-ink-1" :title="bs.branchName">{{ bs.branchName }}</span>
                    <span class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[10.5px] font-mono">
                      {{ bs.branchCode }}
                    </span>
                  </div>
                  <div class="mt-1 font-mono text-sm font-semibold text-[var(--proc-accent)] proc-tabular">
                    {{ bs.keptCount }}
                    <span class="ml-1 font-sans text-[11.5px] font-normal proc-ink-3">
                      {{ fusionStrategy === 'FIELD_SURVIVORSHIP' ? '覆盖实体' : '保留' }} / 输入 {{ bs.rawCount }} 行
                    </span>
                  </div>
                  <div
                    v-if="bs.inflationAlert"
                    class="mt-1.5 flex items-center justify-between gap-1 border-t border-[var(--proc-warn-border)] pt-1.5 text-[11.5px] text-amber-800 dark:text-amber-300"
                  >
                    <span class="inline-flex items-center gap-1">
                      <icon-carbon-warning-alt class="shrink-0 text-13px" />
                      记录发散 {{ bs.inflationRatio }}× ({{ bs.mainRawCount }}→{{ bs.rawCount }})
                    </span>
                    <button
                      type="button"
                      class="cursor-pointer border-0 bg-transparent text-[11.5px] font-semibold text-amber-800 underline dark:text-amber-300"
                      @click="emit('locateBranchJoin', bs.branchCode)"
                    >
                      配置关联去重
                    </button>
                  </div>
                </div>
              </div>

              <div v-if="dryRunResult.success" class="overflow-hidden rounded-lg border border-[var(--proc-border)]">
                <NDataTable
                  :columns="tableColumns"
                  :data="dryRunResult.rows || []"
                  :bordered="false"
                  :theme-overrides="tableThemeOverrides"
                  size="small"
                  :max-height="440"
                  :scroll-x="Math.max(820, tableColumns.length * 145)"
                />
              </div>

              <ProcSqlViewer
                v-if="dryRunResult.previewSql"
                :model-value="dryRunResult.previewSql"
                title="本次试运行实际执行脚本"
                min-height="140px"
                max-height="240px"
              />
            </div>
          </NSpin>
        </div>

        <div v-else>
          <NSpin :show="loadingSql">
            <div class="flex flex-col gap-3">
              <div v-if="compiledSql?.warnings?.length" class="space-y-1.5">
                <div
                  v-for="(w, i) in compiledSql.warnings"
                  :key="i"
                  class="flex items-start gap-2 rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
                >
                  <icon-carbon-warning-alt class="mt-0.5 shrink-0 text-14px" />
                  <span>{{ w }}</span>
                </div>
              </div>

              <ProcSqlViewer
                :model-value="compiledSql?.mainSql || '-- 请先保存融合草稿并点击预览脚本'"
                title="多表融合加工主脚本"
                min-height="320px"
                max-height="460px"
              />

              <ProcSqlViewer
                v-if="compiledSql?.reconcileSql"
                :model-value="compiledSql.reconcileSql"
                title="数据对账统计脚本"
                min-height="140px"
                max-height="220px"
              />
            </div>
          </NSpin>
        </div>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
