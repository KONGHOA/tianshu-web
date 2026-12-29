<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { fetchExtractColumnToSourceCodeSet } from '@/service/api/governance';
import {
  fetchGetProcTaskTranscodeReport,
  fetchRunProcTaskNow,
  fetchSampleProcTaskTranscodeReport
} from '@/service/api/processing';
import { useAuth } from '@/hooks/business/auth';
import CodeMappingWorkbenchDrawer from '@/views/governance/standard/components/code-mapping-workbench-drawer.vue';
import '@/views/standard/components/standard-workspace.css';
import { formatRunStatus } from '../utils/proc-copy';

defineOptions({ name: 'ProcTaskTranscodeReportDrawer' });

interface Props {
  taskId: CommonType.IdType | null;
  taskName?: string;
}

const props = withDefaults(defineProps<Props>(), {
  taskName: ''
});

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const router = useRouter();
const { hasAuth } = useAuth();
const canRun = computed(() => hasAuth('processing:task:run'));
const canSample = computed(
  () => hasAuth('processing:task:run') || hasAuth('processing:task:edit') || hasAuth('processing:ops:control')
);
const canMapping = computed(() => hasAuth('governance:standard:mapping'));
const canSaveSource = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:add']));

const loading = ref(false);
const sampling = ref(false);
const rerunning = ref(false);
const extractingColKey = ref<string | null>(null);
const filterMode = ref<'ALL' | 'UNTRANSLATED'>('ALL');
const expandedKeys = ref<string[]>([]);
const report = ref<Api.Processing.ProcTaskTranscodeReport | null>(null);

// 原地补码抽屉（复用统一码值映射工作台，保存后立即重算刷新本任务翻译率）
const fixDrawerShow = ref(false);
const fixCodeSetId = ref<CommonType.IdType | null>(null);
const fixColumnId = ref<CommonType.IdType | null>(null);
const fixColumnLabel = ref('');
const fixSourceSystem = ref('*');

const METRIC_SOURCE_META: Record<string, { label: string; cls: string }> = {
  ELT_RUNTIME: {
    label: '加工运行实测',
    cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
  },
  LIVE_CHECK: {
    label: '抽样快检实测',
    cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
  },
  PROFILE_ESTIMATE: {
    label: '画像估算',
    cls: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
  },
  UNMEASURED: {
    label: '待运行统计',
    cls: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
  }
};

function colKeyOf(col: Api.Processing.TaskCodeColumnMetric) {
  return `${String(col.taskColId ?? col.targetColName)}:${String(col.codeSetId)}`;
}

const filteredColumns = computed(() => {
  const cols = report.value?.columns || [];
  if (filterMode.value === 'UNTRANSLATED') {
    return cols.filter(c => c.untranslatedRows > 0);
  }
  return cols;
});

function formatCompactCount(n?: number | null) {
  const val = Number(n ?? 0);
  if (val >= 100_000_000) return `${(val / 100_000_000).toFixed(2)}亿`;
  if (val >= 10_000) return `${(val / 10_000).toFixed(1)}万`;
  return val.toLocaleString('zh-CN');
}

function formatRate(rate?: number | null) {
  if (rate === null || rate === undefined) return '—';
  if (rate > 0 && rate < 0.1) return '<0.1%';
  return `${Number(rate).toFixed(1)}%`;
}

function rateToneClass(rate?: number | null) {
  if (rate === null || rate === undefined) return 'text-slate-600 dark:text-slate-300';
  if (rate < 85) return 'text-rose-700 dark:text-rose-400';
  if (rate < 98) return 'text-amber-700 dark:text-amber-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

function barToneClass(rate?: number | null) {
  if (rate === null || rate === undefined) return 'bg-slate-300 dark:bg-slate-600';
  if (rate < 85) return 'bg-rose-500';
  if (rate < 98) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function isExpanded(col: Api.Processing.TaskCodeColumnMetric) {
  return expandedKeys.value.includes(colKeyOf(col));
}

function toggleExpand(col: Api.Processing.TaskCodeColumnMetric) {
  const k = colKeyOf(col);
  if (expandedKeys.value.includes(k)) {
    expandedKeys.value = expandedKeys.value.filter(x => x !== k);
  } else {
    expandedKeys.value = [...expandedKeys.value, k];
  }
}

async function loadReport() {
  if (!props.taskId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetProcTaskTranscodeReport(props.taskId);
    if (!error && data) {
      report.value = data;
      // 默认自动展开第 1 个存在未翻译值的列，减少点击
      const firstUntr = (data.columns || []).find(c => c.untranslatedRows > 0 && c.topUntranslatedValues?.length > 0);
      expandedKeys.value = firstUntr ? [colKeyOf(firstUntr)] : [];
    }
  } finally {
    loading.value = false;
  }
}

async function handleSampleCheck() {
  if (!props.taskId) return;
  sampling.value = true;
  try {
    const { data, error } = await fetchSampleProcTaskTranscodeReport(props.taskId);
    if (!error && data) {
      report.value = data;
      window.$message?.success('已完成本任务代码字段受控抽样快检');
      emit('changed');
    }
  } finally {
    sampling.value = false;
  }
}

async function handleRerunTask() {
  if (!props.taskId) return;
  rerunning.value = true;
  try {
    const { data, error } = await fetchRunProcTaskNow(props.taskId);
    if (!error && data) {
      window.$message?.success(
        `批次 ${data.batchNo} 执行完成（状态：${formatRunStatus(data.status)}），已刷新代码字段翻译率`
      );
      await loadReport();
      emit('changed');
    }
  } finally {
    rerunning.value = false;
  }
}

function openInlineFix(col: Api.Processing.TaskCodeColumnMetric) {
  const isFusion = report.value?.taskMode === 'FUSION_MATRIX';
  const tbl = isFusion ? report.value?.targetTableName || '' : report.value?.sourceTableName || '';
  const colNm = isFusion ? col.targetColName : col.sourceColName || col.targetColName;
  fixCodeSetId.value = col.codeSetId;
  fixColumnId.value = col.sourceColumnId ?? null;
  fixColumnLabel.value = `${tbl}.${colNm}`;
  fixSourceSystem.value = report.value?.sourceSystemCode || '*';
  fixDrawerShow.value = true;
}

async function handleInlineFixSaved() {
  await loadReport();
  emit('changed');
}

async function handleExtractToSourceTable(col: Api.Processing.TaskCodeColumnMetric) {
  if (!col.sourceColumnId) return;
  const k = colKeyOf(col);
  extractingColKey.value = k;
  try {
    const { data, error } = await fetchExtractColumnToSourceCodeSet({
      columnId: col.sourceColumnId,
      suggestedCodeSetId: col.codeSetId,
      forceLiveSample: false
    });
    if (!error && data?.sourceSetId) {
      window.$message?.success(`已将「${col.sourceColName || col.targetColName}」码值收入非标码表，前往维护标准映射`);
      show.value = false;
      router.push({
        path: '/standard/compliance',
        query: {
          tab: 'source',
          sourceSetId: String(data.sourceSetId),
          codeSetId: String(col.codeSetId)
        }
      });
    }
  } finally {
    extractingColKey.value = null;
  }
}

watch(
  () => [show.value, props.taskId] as const,
  ([visible, id]) => {
    if (visible && id) {
      filterMode.value = 'ALL';
      loadReport();
    }
  }
);
</script>

<template>
  <div>
    <NDrawer v-model:show="show" width="min(960px, 94vw)" placement="right">
      <NDrawerContent
        :title="`代码字段翻译率 · ${report?.taskName || taskName || ''}`"
        closable
        :native-scrollbar="false"
      >
        <NSpin :show="loading">
          <div v-if="report" class="flex flex-col gap-14px">
            <!-- 顶部上下文与快捷动作条 -->
            <div class="dict-panel overflow-hidden">
              <div class="dict-bar-strip flex flex-wrap items-center justify-between gap-10px">
                <div class="min-w-0 flex flex-col gap-4px">
                  <div class="flex flex-wrap items-center gap-8px">
                    <span class="font-mono text-13px font-600 text-slate-900 dark:text-slate-100">
                      {{ report.taskMode === 'FUSION_MATRIX' ? '多表融合' : report.sourceTableName || '-' }} →
                      {{ report.targetDbName ? `${report.targetDbName}.` : '' }}{{ report.targetTableName || '-' }}
                    </span>
                    <span
                      v-if="report.currentVersion"
                      class="rounded bg-slate-100 px-6px py-1px font-mono text-11.5px text-slate-600 dark:bg-white/10 dark:text-slate-300"
                    >
                      v{{ report.currentVersion }}
                    </span>
                    <span
                      class="rounded px-7px py-1px text-11.5px font-medium"
                      :class="METRIC_SOURCE_META[report.metricSource]?.cls || METRIC_SOURCE_META.UNMEASURED.cls"
                    >
                      {{ METRIC_SOURCE_META[report.metricSource]?.label || report.metricSource }}
                    </span>
                  </div>
                  <div class="dict-muted flex flex-wrap items-center gap-8px text-12px">
                    <span>
                      来源系统
                      <strong class="font-mono text-slate-700 dark:text-slate-200">
                        {{ report.sourceSystemCode || '*' }}
                      </strong>
                    </span>
                    <span v-if="report.latestBatchNo" class="font-mono">· 批次 {{ report.latestBatchNo }}</span>
                    <span v-if="report.latestMeasuredTime" class="font-mono">
                      · 更新 {{ report.latestMeasuredTime }}
                    </span>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-8px">
                  <NTooltip v-if="canSample" trigger="hover">
                    <template #trigger>
                      <NButton size="small" secondary :loading="sampling" @click="handleSampleCheck">抽样快检</NButton>
                    </template>
                    对本任务所有代码字段执行受控抽样快检（保护源库并发），适合刚发布未运行或补码后快速复核
                  </NTooltip>
                  <NButton
                    v-if="canRun && report.currentVersion && report.status !== 'DRAFT_WAITING_STD'"
                    size="small"
                    type="primary"
                    :loading="rerunning"
                    @click="handleRerunTask"
                  >
                    重跑验证
                  </NButton>
                </div>
              </div>

              <!-- 4 格发丝线任务代码翻译摘要带 -->
              <div
                class="grid grid-cols-2 divide-y divide-slate-200/75 md:grid-cols-4 md:divide-x md:divide-y-0 dark:divide-white/8"
              >
                <div class="px-16px py-14px">
                  <div class="dict-muted flex items-center justify-between text-12px">
                    <span>任务综合代码转换率</span>
                    <span class="font-mono">红线 {{ report.targetRate }}%</span>
                  </div>
                  <div class="mt-6px flex items-baseline gap-6px tabular-nums">
                    <span
                      class="font-mono text-26px font-700 leading-none tracking-[-0.02em]"
                      :class="rateToneClass(report.overallTranslationRate)"
                    >
                      {{ formatRate(report.overallTranslationRate) }}
                    </span>
                  </div>
                  <div class="mt-8px h-4px w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                    <div
                      class="h-full rounded-full transition-all"
                      :class="barToneClass(report.overallTranslationRate)"
                      :style="{ width: `${Math.min(100, Math.max(0, report.overallTranslationRate ?? 0))}%` }"
                    />
                  </div>
                </div>

                <div class="px-16px py-14px">
                  <div class="dict-muted text-12px">代码字段达标情况</div>
                  <div class="mt-6px flex items-baseline gap-5px tabular-nums">
                    <span class="font-mono text-24px font-700 leading-none text-slate-900 dark:text-slate-100">
                      {{ report.compliantColCount }}
                    </span>
                    <span class="dict-muted text-12.5px">/ {{ report.codeColCount }} 个代码列</span>
                  </div>
                  <div class="dict-muted mt-8px text-12px tabular-nums">
                    已检测 {{ report.measuredColCount }} 列 · 待补码 {{ report.untranslatedColCount }} 列
                  </div>
                </div>

                <div class="px-16px py-14px">
                  <div class="dict-muted text-12px">未翻译代码行数</div>
                  <div class="mt-6px flex items-baseline gap-5px tabular-nums">
                    <span
                      class="font-mono text-24px font-700 leading-none"
                      :class="
                        report.totalUntranslatedRows > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                      "
                    >
                      {{ formatCompactCount(report.totalUntranslatedRows) }}
                    </span>
                    <span class="dict-muted text-12px">行</span>
                  </div>
                  <div class="dict-muted mt-8px text-12px tabular-nums">
                    涉及 {{ report.totalUntranslatedDistinctCnt }} 种未翻译原值
                  </div>
                </div>

                <div class="px-16px py-14px">
                  <div class="dict-muted text-12px">检测有效非空行</div>
                  <div class="mt-6px flex items-baseline gap-5px tabular-nums">
                    <span class="font-mono text-24px font-700 leading-none text-slate-900 dark:text-slate-100">
                      {{ formatCompactCount(report.totalNonNullRows) }}
                    </span>
                    <span class="dict-muted text-12px">行</span>
                  </div>
                  <div class="dict-muted mt-8px text-12px tabular-nums">
                    已翻译 {{ formatCompactCount(report.totalTranslatedRows) }} 行（自动排除空值）
                  </div>
                </div>
              </div>
            </div>

            <!-- 逐列代码字段翻译率明细 -->
            <section class="dict-panel overflow-hidden">
              <div class="dict-split-header">
                <div class="flex items-center gap-8px">
                  <h3 class="m-0 text-13.5px font-600 text-slate-900 dark:text-slate-100">代码字段逐列翻译率</h3>
                  <span class="dict-count-pill tabular-nums">{{ report.codeColCount }} 列</span>
                </div>
                <div class="dict-segmented" role="group" aria-label="按翻译情况筛选代码列">
                  <button
                    type="button"
                    :aria-pressed="filterMode === 'ALL'"
                    class="dict-seg-btn"
                    :class="{ 'is-selected': filterMode === 'ALL' }"
                    @click="filterMode = 'ALL'"
                  >
                    全部代码列 ({{ report.codeColCount }})
                  </button>
                  <button
                    type="button"
                    :aria-pressed="filterMode === 'UNTRANSLATED'"
                    class="dict-seg-btn"
                    :class="{ 'is-selected': filterMode === 'UNTRANSLATED' }"
                    @click="filterMode = 'UNTRANSLATED'"
                  >
                    仅看未满 100% ({{ report.untranslatedColCount }})
                  </button>
                </div>
              </div>

              <div v-if="filteredColumns.length > 0" class="divide-y divide-slate-200/70 dark:divide-white/8">
                <div v-for="col in filteredColumns" :key="colKeyOf(col)" class="px-16px py-14px">
                  <div class="flex flex-wrap items-start justify-between gap-12px">
                    <!-- 左：字段信息 + 绑定标准代码集 -->
                    <div class="min-w-220px flex-1">
                      <div class="flex flex-wrap items-center gap-6px">
                        <span class="font-mono text-13.5px font-600 text-slate-900 dark:text-slate-100">
                          {{ col.targetColName }}
                        </span>
                        <span v-if="col.targetColComment" class="text-12.5px text-slate-700 dark:text-slate-200">
                          {{ col.targetColComment }}
                        </span>
                        <span
                          class="rounded px-6px py-1px text-11px font-medium"
                          :class="METRIC_SOURCE_META[col.metricSource]?.cls || METRIC_SOURCE_META.UNMEASURED.cls"
                        >
                          {{ METRIC_SOURCE_META[col.metricSource]?.label || col.metricSource }}
                        </span>
                      </div>
                      <div class="dict-muted mt-4px flex flex-wrap items-center gap-6px text-12px">
                        <span v-if="col.sourceColName && col.sourceColName !== col.targetColName" class="font-mono">
                          源列 {{ col.sourceColName }} → {{ col.targetColName }}
                        </span>
                        <span v-else-if="!col.sourceColumnId">衍生/表达式列</span>
                        <span
                          v-if="(col.sourceColName && col.sourceColName !== col.targetColName) || !col.sourceColumnId"
                        >
                          ·
                        </span>
                        <span>
                          标准代码集：
                          <strong class="text-slate-700 dark:text-slate-200">{{ col.codeSetName || '—' }}</strong>
                          <span v-if="col.codeSetCode" class="ml-4px font-mono">{{ col.codeSetCode }}</span>
                        </span>
                      </div>
                    </div>

                    <!-- 中：翻译率大数 + 进度条 + 行数 -->
                    <div class="w-180px shrink-0 tabular-nums">
                      <div class="flex items-baseline justify-between gap-6px">
                        <span class="font-mono text-16px font-700" :class="rateToneClass(col.translationRate)">
                          {{ formatRate(col.translationRate) }}
                        </span>
                        <span class="dict-muted text-11.5px">
                          <template v-if="col.metricSource === 'UNMEASURED'">待运行统计</template>
                          <template v-else>
                            已译 {{ formatCompactCount(col.translatedRows) }} /
                            {{ formatCompactCount(col.nonNullRows) }}
                          </template>
                        </span>
                      </div>
                      <div class="mt-5px h-4px w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                        <div
                          class="h-full rounded-full transition-all"
                          :class="barToneClass(col.translationRate)"
                          :style="{ width: `${Math.min(100, Math.max(0, col.translationRate ?? 0))}%` }"
                        />
                      </div>
                      <div v-if="col.untranslatedRows > 0" class="mt-4px text-11.5px text-rose-600 dark:text-rose-400">
                        未翻译 {{ formatCompactCount(col.untranslatedRows) }} 行 ·
                        {{ col.untranslatedDistinctCnt }} 种原值
                      </div>
                    </div>

                    <!-- 右：原地补码 / 达标标识 -->
                    <div class="flex shrink-0 items-center gap-6px">
                      <template v-if="col.untranslatedRows > 0">
                        <NButton v-if="canMapping" size="small" type="primary" secondary @click="openInlineFix(col)">
                          原地补码
                        </NButton>
                        <NButton
                          v-if="canSaveSource && col.sourceColumnId"
                          size="small"
                          quaternary
                          :loading="extractingColKey === colKeyOf(col)"
                          @click="handleExtractToSourceTable(col)"
                        >
                          转非标码表
                        </NButton>
                      </template>
                      <span
                        v-else-if="col.metricSource !== 'UNMEASURED' && col.nonNullRows > 0"
                        class="inline-flex items-center gap-5px rounded-full bg-emerald-50 px-9px py-3px text-12px font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        <span class="h-6px w-6px rounded-full bg-emerald-500" />
                        已全部翻译
                      </span>
                      <span v-else class="dict-muted text-12px">待执行 / 抽样</span>
                    </div>
                  </div>

                  <!-- 行内未翻译原值预览与折叠展开明细 -->
                  <div v-if="col.topUntranslatedValues?.length" class="mt-10px">
                    <div class="flex flex-wrap items-center gap-6px">
                      <span class="dict-muted text-12px">高频未翻译原值：</span>
                      <span
                        v-for="(uv, idx) in col.topUntranslatedValues.slice(0, 4)"
                        :key="`${uv.rawValue}-${idx}`"
                        class="rounded bg-rose-50 px-7px py-2px font-mono text-12px text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                      >
                        {{ uv.rawValue }}
                        <span class="opacity-80">({{ formatCompactCount(uv.count) }})</span>
                      </span>
                      <button
                        type="button"
                        class="dict-focusable ml-auto cursor-pointer border-0 bg-transparent p-0 text-12px font-medium text-primary hover:underline"
                        @click="toggleExpand(col)"
                      >
                        {{ isExpanded(col) ? '收起原值明细' : `展开明细 (${col.topUntranslatedValues.length})` }}
                      </button>
                    </div>

                    <div v-if="isExpanded(col)" class="dict-table-wrap dict-clean-table mt-8px">
                      <NTable size="small" :bordered="false" :single-line="false">
                        <thead>
                          <tr>
                            <th>未翻译原始码值</th>
                            <th class="w-120px text-right">出现行数</th>
                            <th class="w-96px text-right">占该列比例</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="(uv, i) in col.topUntranslatedValues" :key="`${uv.rawValue}-${i}`">
                            <td class="font-mono text-12.5px font-600 text-rose-700 dark:text-rose-300">
                              {{ uv.rawValue }}
                            </td>
                            <td class="text-right font-mono text-12.5px tabular-nums">
                              {{ uv.count.toLocaleString('zh-CN') }}
                            </td>
                            <td class="dict-muted text-right font-mono text-12px tabular-nums">
                              {{ (Number(uv.ratio ?? 0) * 100).toFixed(1) }}%
                            </td>
                          </tr>
                        </tbody>
                      </NTable>
                    </div>
                  </div>
                </div>
              </div>

              <NEmpty
                v-else
                :description="
                  report.codeColCount === 0 ? '当前任务未配置代码转码字段' : '所有代码字段均已 100% 翻译，暂无待补码列'
                "
                class="py-42px"
              />
            </section>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 原地补码工作台抽屉：保存后立即触发本任务翻译率重算刷新 -->
    <CodeMappingWorkbenchDrawer
      v-model:show="fixDrawerShow"
      :default-code-set-id="fixCodeSetId"
      :default-column-id="fixColumnId"
      :default-column-label="fixColumnLabel"
      :default-source-system-code="fixSourceSystem"
      :auto-sniff="Boolean(fixCodeSetId && fixColumnId)"
      @saved="handleInlineFixSaved"
    />
  </div>
</template>
