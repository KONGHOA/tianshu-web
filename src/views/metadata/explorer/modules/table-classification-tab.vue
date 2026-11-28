<script setup lang="tsx">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NPopover, NTag } from 'naive-ui';
import type { DataTableColumns, DataTableRowKey } from 'naive-ui';
import {
  fetchCancelClassificationExecution,
  fetchGetClassificationExecution,
  fetchGetTableClassificationResults,
  fetchReviewClassificationResults,
  fetchTriggerClassificationScan
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatCount } from '../utils';

defineOptions({ name: 'TableClassificationTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const router = useRouter();
const { hasAuth } = useAuth();

const loading = ref(false);
const scanning = ref(false);
const reviewing = ref(false);
const results = ref<Api.Metadata.ClassificationResult[]>([]);
const checkedRowKeys = ref<DataTableRowKey[]>([]);

const scanMode = ref<Api.Metadata.ClassificationScanMode>('SAMPLE');
const sampleRowsLimit = ref(2000);
const currentExec = ref<Api.Metadata.ClassificationExecution | null>(null);
let pollTimer: ReturnType<typeof setInterval> | null = null;

const scanModeOptions = [
  { label: '智能抽样识别（内容真校验 + 列名语义，默认 2000 行）', value: 'SAMPLE' },
  { label: '仅列名/注释识别（零扫表，毫秒级初判）', value: 'META_ONLY' }
];

const detectedCount = computed(() => results.value.filter(r => r.matchLevel !== 'MIXED_RISK').length);
const mixedRiskCount = computed(() => results.value.filter(r => r.matchLevel === 'MIXED_RISK').length);
const pendingCount = computed(() => results.value.filter(r => r.reviewStatus === 'PENDING').length);
const isRunningExec = computed(
  () => currentExec.value?.status === 'QUEUED' || currentExec.value?.status === 'RUNNING'
);

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function loadResults() {
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetTableClassificationResults(props.tableDetail.tableId);
    if (!error && data) {
      results.value = data;
      checkedRowKeys.value = [];
    }
  } finally {
    loading.value = false;
  }
}

async function handleRunScan() {
  if (!props.tableDetail?.tableId) return;
  scanning.value = true;
  stopPolling();
  try {
    const { data, error } = await fetchTriggerClassificationScan({
      scopeType: 'TABLE',
      dsId: props.tableDetail.dsId,
      tableId: props.tableDetail.tableId,
      scanMode: scanMode.value,
      sampleRowsLimit: scanMode.value === 'SAMPLE' ? sampleRowsLimit.value : 2000,
      async: true
    });
    if (!error && data) {
      currentExec.value = data;
      if (data.status === 'QUEUED' || data.status === 'RUNNING') {
        startPolling(data.execId);
      } else {
        scanning.value = false;
        await finishExecNotice(data);
      }
    } else {
      scanning.value = false;
    }
  } catch {
    scanning.value = false;
  }
}

function startPolling(execId: CommonType.IdType) {
  stopPolling();
  pollTimer = setInterval(async () => {
    const { data, error } = await fetchGetClassificationExecution(execId);
    if (error || !data) {
      stopPolling();
      scanning.value = false;
      return;
    }
    currentExec.value = data;
    if (data.status !== 'QUEUED' && data.status !== 'RUNNING') {
      stopPolling();
      scanning.value = false;
      await finishExecNotice(data);
    }
  }, 1200);
}

async function finishExecNotice(exec: Api.Metadata.ClassificationExecution) {
  if (exec.status === 'SUCCESS') {
    window.$message?.success(
      `实体识别完成：扫描 ${formatCount(exec.scannedRows)} 行，命中 ${exec.detectedColumns} 列，混杂预警 ${exec.mixedRiskColumns} 列`
    );
  } else if (exec.status === 'CANCELLED') {
    window.$message?.warning('实体识别扫描已中止');
  } else {
    window.$message?.error(exec.errorMessage || '实体识别扫描失败');
  }
  await loadResults();
  emit('updated');
}

async function handleCancelScan() {
  if (!currentExec.value?.execId) return;
  await fetchCancelClassificationExecution(currentExec.value.execId);
  stopPolling();
  scanning.value = false;
  window.$message?.warning('已发送中止指令');
  const { data } = await fetchGetClassificationExecution(currentExec.value.execId);
  if (data) currentExec.value = data;
}

async function handleReview(resultIds: CommonType.IdType[], action: 'ACCEPT' | 'IGNORE' | 'RESET') {
  if (resultIds.length === 0) {
    window.$message?.warning('请先勾选需要审核的识别结果');
    return;
  }
  reviewing.value = true;
  try {
    const { data, error } = await fetchReviewClassificationResults({
      resultIds,
      action,
      overwriteExisting: false
    });
    if (!error) {
      const label = action === 'ACCEPT' ? '采纳写入 231' : action === 'IGNORE' ? '标记忽略误报' : '重置为待审核';
      window.$message?.success(`已完成 ${data ?? 0} 条记录的「${label}」处理`);
      await loadResults();
      emit('updated');
    }
  } finally {
    reviewing.value = false;
  }
}

function renderMatchLevelTag(level: Api.Metadata.ClassificationMatchLevel) {
  if (level === 'DETECTED') return <NTag size="small" bordered={false} type="success">主命中</NTag>;
  if (level === 'MIXED_RISK') return <NTag size="small" bordered={false} type="error">混杂预警</NTag>;
  if (level === 'META_SUGGESTED') return <NTag size="small" bordered={false} type="warning">列名初判</NTag>;
  return <NTag size="small" bordered={false}>未命中</NTag>;
}

function renderMatchSourceText(src: string) {
  if (src === 'CONTENT_AND_META') return '内容+列名';
  if (src === 'CONTENT') return '内容校验';
  if (src === 'META') return '列名/注释';
  return src || '-';
}

const columns = computed<DataTableColumns<Api.Metadata.ClassificationResult>>(() => [
  { type: 'selection', width: 42 },
  {
    key: 'columnName',
    title: '物理列 / 类型',
    width: 175,
    fixed: 'left',
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-600 font-mono">{row.columnName}</div>
        <div class="truncate text-11px text-slate-400">
          {row.columnDisplayName ? `${row.columnDisplayName} · ` : ''}
          <span class="font-mono">{row.columnDataType}</span>
        </div>
      </div>
    )
  },
  {
    key: 'ruleName',
    title: '命中 210 实体规则',
    width: 190,
    render: row => (
      <div class="flex flex-col gap-3px">
        <div class="flex items-center gap-6px">
          <span class="text-13px font-600">{row.ruleName}</span>
        </div>
        <div class="flex items-center gap-4px">
          <span class="text-11px text-slate-400 font-mono">{row.ruleCode}</span>
          {row.entityCategory && <DictTag size="small" value={row.entityCategory} dictCode="meta_entity_category" />}
        </div>
      </div>
    )
  },
  {
    key: 'matchLevel',
    title: '识别级别 / 来源',
    width: 130,
    render: row => (
      <div class="flex flex-col gap-3px">
        <div>{renderMatchLevelTag(row.matchLevel)}</div>
        <span class="text-11px text-slate-400">{renderMatchSourceText(row.matchSource)}</span>
      </div>
    )
  },
  {
    key: 'hitRate',
    title: '命中率 / 脱敏样例证据',
    width: 210,
    render: row => (
      <div class="flex flex-col gap-4px">
        <div class="text-12px tabular-nums">
          {row.sampleSize > 0 ? (
            <>
              <strong class="text-primary">{row.hitRate}%</strong>
              <span class="ml-4px text-11px text-slate-400">
                ({row.hitCount}/{row.sampleSize})
              </span>
            </>
          ) : (
            <span class="text-11px text-slate-400">零扫表语义匹配</span>
          )}
        </div>
        {row.maskedSamples && row.maskedSamples.length > 0 && (
          <NPopover trigger="hover" placement="top">
            {{
              trigger: () => (
                <div class="cursor-pointer truncate text-11px text-slate-500 font-mono dark:text-slate-400">
                  样例: {row.maskedSamples![0]}
                  {row.maskedSamples!.length > 1 ? ` (+${row.maskedSamples!.length - 1})` : ''}
                </div>
              ),
              default: () => (
                <div class="flex flex-col gap-4px">
                  <div class="text-11px text-slate-400">已脱敏命中样例（绝不暴露明文）：</div>
                  {row.maskedSamples!.map((s, idx) => (
                    <div key={idx} class="text-12px font-mono">
                      {s}
                    </div>
                  ))}
                </div>
              )
            }}
          </NPopover>
        )}
      </div>
    )
  },
  {
    key: 'suggested231',
    title: '231 分级建议 / 联动脱敏',
    width: 210,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        {row.suggestedFieldCategoryCode && (
          <DictTag size="small" value={row.suggestedFieldCategoryCode} dictCode="meta_ga_field_category" />
        )}
        {row.suggestedSensitivityCategoryCode && (
          <DictTag size="small" value={row.suggestedSensitivityCategoryCode} dictCode="meta_ga_sensitivity_category" />
        )}
        {row.suggestedMaskStrategy && row.suggestedMaskStrategy !== 'NONE' && (
          <DictTag size="small" value={row.suggestedMaskStrategy} dictCode="meta_mask_strategy" />
        )}
      </div>
    )
  },
  {
    key: 'reviewStatus',
    title: '审核状态',
    width: 100,
    align: 'center',
    render: row => <DictTag size="small" value={row.reviewStatus} dictCode="meta_cls_review_status" />
  },
  {
    key: 'operate',
    title: '审核操作',
    width: 155,
    align: 'center',
    fixed: 'right',
    render: row => {
      if (!hasAuth('metadata:classification:review')) return <span class="text-slate-400">-</span>;
      return (
        <div class="flex items-center justify-center gap-8px">
          {row.reviewStatus !== 'ACCEPTED' && (
            <NButton
              text
              size="tiny"
              type="primary"
              loading={reviewing.value}
              onClick={() => handleReview([row.resultId], 'ACCEPT')}
            >
              采纳 231
            </NButton>
          )}
          {row.reviewStatus !== 'IGNORED' && (
            <NButton
              text
              size="tiny"
              type="warning"
              loading={reviewing.value}
              onClick={() => handleReview([row.resultId], 'IGNORE')}
            >
              忽略误报
            </NButton>
          )}
          {row.reviewStatus !== 'PENDING' && (
            <NButton
              text
              size="tiny"
              type="default"
              loading={reviewing.value}
              onClick={() => handleReview([row.resultId], 'RESET')}
            >
              重置
            </NButton>
          )}
        </div>
      );
    }
  }
]);

watch(
  () => props.tableDetail?.tableId,
  () => {
    stopPolling();
    currentExec.value = null;
    loadResults();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  stopPolling();
});
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 顶部独立扫描控制栏 -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <NSelect v-model:value="scanMode" size="small" :options="scanModeOptions" class="w-360px" />
          <div v-if="scanMode === 'SAMPLE'" class="flex items-center gap-6px">
            <span class="text-12px text-slate-500">抽样上限</span>
            <NInputNumber
              v-model:value="sampleRowsLimit"
              size="small"
              :min="200"
              :max="20000"
              :step="500"
              class="w-115px"
            />
            <span class="text-12px text-slate-400">行</span>
          </div>
        </div>

        <div class="flex items-center gap-8px">
          <NButton size="small" quaternary @click="router.push('/metadata/classification')">配置实体规则库 →</NButton>
          <NButton
            v-if="isRunningExec && hasAuth('metadata:classification:scan')"
            size="small"
            type="error"
            secondary
            @click="handleCancelScan"
          >
            中止扫描
          </NButton>
          <NButton
            v-if="hasAuth('metadata:classification:scan')"
            size="small"
            type="primary"
            :loading="scanning"
            @click="handleRunScan"
          >
            立即执行实体识别
          </NButton>
        </div>
      </div>

      <NAlert
        v-if="currentExec"
        :type="currentExec.status === 'FAILED' ? 'error' : currentExec.status === 'CANCELLED' ? 'warning' : 'info'"
        size="small"
      >
        <div class="flex flex-wrap items-center justify-between gap-8px text-12px">
          <span>
            最近任务状态：
            <strong>{{ currentExec.status }}</strong>
            · 模式
            {{
              currentExec.scanMode === 'META_ONLY'
                ? '仅列名/注释(零扫表)'
                : `智能抽样(${currentExec.sampleRowsLimit}行)`
            }}
            · 已扫 {{ formatCount(currentExec.scannedRows) }} 行 · 命中 {{ currentExec.detectedColumns }} 列 · 混杂预警
            {{ currentExec.mixedRiskColumns }} 列
          </span>
          <span v-if="currentExec.durationMs !== undefined" class="text-slate-400 tabular-nums">
            耗时 {{ currentExec.durationMs }} ms
          </span>
        </div>
      </NAlert>
    </NCard>

    <!-- 3 项汇总 KPI -->
    <NGrid :cols="3" :x-gap="12" :y-gap="10" responsive="screen" item-responsive>
      <NGridItem span="3 m:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">已识别 210 公安实体列</div>
          <div class="mt-6px text-22px text-primary font-700 tabular-nums">{{ detectedCount }} 列</div>
        </NCard>
      </NGridItem>
      <NGridItem span="3 m:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">自由文本混杂敏感预警</div>
          <div class="mt-6px text-22px text-rose-500 font-700 tabular-nums">{{ mixedRiskCount }} 列</div>
        </NCard>
      </NGridItem>
      <NGridItem span="3 m:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">待人工审核 231 建议</div>
          <div class="mt-6px flex items-center justify-between">
            <span class="text-22px text-amber-600 font-700 tabular-nums dark:text-amber-400">
              {{ pendingCount }} 项
            </span>
            <NTag v-if="pendingCount === 0 && results.length > 0" size="small" :bordered="false" type="success">
              全部已审核
            </NTag>
          </div>
        </NCard>
      </NGridItem>
    </NGrid>

    <!-- 识别结果与审核明细表 -->
    <NCard size="small" :bordered="false" title="字段实体识别结论与 231 分级建议" class="card-wrapper">
      <template #header-extra>
        <div v-if="hasAuth('metadata:classification:review')" class="flex items-center gap-8px">
          <NButton
            size="tiny"
            type="primary"
            secondary
            :disabled="checkedRowKeys.length === 0"
            :loading="reviewing"
            @click="handleReview(checkedRowKeys, 'ACCEPT')"
          >
            批量采纳 231 ({{ checkedRowKeys.length }})
          </NButton>
          <NButton
            size="tiny"
            type="warning"
            secondary
            :disabled="checkedRowKeys.length === 0"
            :loading="reviewing"
            @click="handleReview(checkedRowKeys, 'IGNORE')"
          >
            批量忽略误报
          </NButton>
          <NButton size="tiny" quaternary @click="loadResults">刷新</NButton>
        </div>
      </template>

      <NSpin :show="loading">
        <NEmpty
          v-if="!loading && results.length === 0"
          description="该表暂无敏感公安实体识别结论，点击上方「立即执行实体识别」按 16 类预置与自定义规则扫描"
          class="py-44px"
        />
        <NDataTable
          v-else
          v-model:checked-row-keys="checkedRowKeys"
          size="small"
          :columns="columns"
          :data="results"
          :row-key="r => r.resultId"
          :scroll-x="1220"
        />
      </NSpin>
    </NCard>
  </div>
</template>
