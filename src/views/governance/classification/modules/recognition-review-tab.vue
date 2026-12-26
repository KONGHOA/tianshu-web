<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { NButton, NPopconfirm, NPopover, NProgress, NTag } from 'naive-ui';
import type { DataTableColumns, DataTableRowKey } from 'naive-ui';
import {
  fetchCancelClassificationExecution,
  fetchGetClassificationExceptions,
  fetchGetClassificationExecutions,
  fetchGetClassificationResults,
  fetchRemoveClassificationException,
  fetchReviewClassificationResults
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'RecognitionReviewTab' });

interface Props {
  datasourceList: Api.Metadata.CatalogTreeNode[];
  refreshTick: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'changed'): void;
  (e: 'openScan'): void;
}>();

const { hasAuth } = useAuth();
const { options: reviewStatusOptions } = useDict('meta_cls_review_status');
useDict('meta_ga_field_category');
useDict('meta_ga_sensitivity_category');

const canReview = computed(
  () =>
    hasAuth('governance:classification:grade') ||
    hasAuth('governance:classification:manage') ||
    hasAuth('metadata:classification:review')
);
const canScan = computed(
  () => hasAuth('governance:classification:manage') || hasAuth('metadata:classification:scan')
);
const canRemoveException = computed(
  () =>
    hasAuth('governance:classification:grade') ||
    hasAuth('governance:classification:manage') ||
    hasAuth('metadata:classification:review')
);

const EXEC_STATUS_LABEL: Record<string, string> = {
  QUEUED: '排队中',
  RUNNING: '扫描中',
  SUCCESS: '已完成',
  PARTIAL_SUCCESS: '部分成功',
  FAILED: '执行失败',
  CANCELLED: '已中止'
};

const SCOPE_TYPE_LABEL: Record<string, string> = {
  DATASOURCE: '全数据源',
  DATABASE: '指定库',
  SCHEMA: '指定模式',
  TABLE: '单表'
};

const MATCH_LEVEL_LABEL: Record<string, string> = {
  DETECTED: '主命中',
  MIXED_RISK: '混杂预警',
  META_SUGGESTED: '列名初判'
};

const subTab = ref<'results' | 'executions' | 'exceptions'>('results');

const dsFilterOptions = computed(() =>
  props.datasourceList.map(ds => ({ label: ds.label, value: String(ds.id) }))
);

const matchLevelOptions = [
  { label: '主命中', value: 'DETECTED' },
  { label: '混杂预警', value: 'MIXED_RISK' },
  { label: '列名初判', value: 'META_SUGGESTED' }
];

// ==================== 1. 敏感识别建议审核 ====================
const resultLoading = ref(false);
const reviewing = ref(false);
const resultList = ref<Api.Metadata.ClassificationResult[]>([]);
const resultTotal = ref(0);
const checkedKeys = ref<DataTableRowKey[]>([]);

const resultQuery = reactive({
  dsId: null as string | null,
  matchLevel: null as Api.Metadata.ClassificationMatchLevel | null,
  reviewStatus: 'PENDING' as Api.Metadata.ClassificationReviewStatus | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const reviewModalVisible = ref(false);
const reviewModalForm = reactive({
  resultIds: [] as CommonType.IdType[],
  action: 'ACCEPT' as 'ACCEPT' | 'IGNORE' | 'RESET',
  overwriteExisting: false,
  addToException: false,
  reviewRemark: ''
});

async function loadResults(resetPage = false) {
  if (resetPage) resultQuery.pageNum = 1;
  resultLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationResults({
      dsId: resultQuery.dsId || undefined,
      matchLevel: resultQuery.matchLevel || undefined,
      reviewStatus: resultQuery.reviewStatus || undefined,
      keyword: resultQuery.keyword.trim() || undefined,
      pageNum: resultQuery.pageNum,
      pageSize: resultQuery.pageSize
    });
    if (!error && data) {
      resultList.value = data.rows || [];
      resultTotal.value = Number(data.total || 0);
      checkedKeys.value = [];
    }
  } finally {
    resultLoading.value = false;
  }
}

function openReviewModal(ids: CommonType.IdType[], action: 'ACCEPT' | 'IGNORE' | 'RESET') {
  if (ids.length === 0) {
    window.$message?.warning('请先勾选待审核的敏感识别建议');
    return;
  }
  reviewModalForm.resultIds = ids;
  reviewModalForm.action = action;
  reviewModalForm.overwriteExisting = false;
  reviewModalForm.addToException = action === 'IGNORE';
  reviewModalForm.reviewRemark = '';
  reviewModalVisible.value = true;
}

async function quickAcceptSingle(row: Api.Metadata.ClassificationResult) {
  reviewing.value = true;
  try {
    const { data, error } = await fetchReviewClassificationResults({
      resultIds: [row.resultId],
      action: 'ACCEPT',
      overwriteExisting: false,
      addToException: false
    });
    if (!error) {
      window.$message?.success(`已快速采纳 ${data ?? 1} 条敏感识别建议`);
      await Promise.all([loadResults(), loadExceptions()]);
      emit('changed');
    }
  } finally {
    reviewing.value = false;
  }
}

async function submitReview() {
  reviewing.value = true;
  try {
    const { data, error } = await fetchReviewClassificationResults({
      resultIds: reviewModalForm.resultIds,
      action: reviewModalForm.action,
      overwriteExisting: reviewModalForm.overwriteExisting,
      addToException: reviewModalForm.action === 'IGNORE' ? reviewModalForm.addToException : false,
      reviewRemark: reviewModalForm.reviewRemark.trim() || undefined
    });
    if (!error) {
      window.$message?.success(`已审核处理 ${data ?? 0} 条敏感识别建议`);
      reviewModalVisible.value = false;
      await Promise.all([loadResults(), loadExceptions()]);
      emit('changed');
    }
  } finally {
    reviewing.value = false;
  }
}

const reviewColumns = computed<DataTableColumns<Api.Metadata.ClassificationResult>>(() => [
  { type: 'selection', width: 42 },
  {
    key: 'target',
    title: '数据源 / 表 / 字段',
    width: 240,
    fixed: 'left',
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-600 font-mono">
          {row.tableName}.{row.columnName}
        </div>
        <div class="truncate text-11px text-slate-400">
          {row.dsName} · {row.columnDisplayName || row.columnDataType}
        </div>
      </div>
    )
  },
  {
    key: 'ruleName',
    title: '命中实体规则 / 复合风险',
    width: 215,
    render: row => {
      const details = row.hitDetails || [];
      return (
        <div class="flex flex-col gap-3px">
          <div class="flex items-center gap-6px">
            <span class="text-13px font-600">{row.ruleName}</span>
            {details.length > 1 && (
              <NPopover trigger="hover">
                {{
                  trigger: () => (
                    <NTag size="tiny" bordered={false} type="error" class="cursor-pointer">
                      含 {details.length} 项复合敏感
                    </NTag>
                  ),
                  default: () => (
                    <div class="flex flex-col gap-4px text-12px">
                      <div class="font-600">同一字段检出多类敏感特征：</div>
                      {details.map((d, idx) => (
                        <div key={idx} class="flex items-center justify-between gap-12px">
                          <span>{d.ruleName || d.ruleCode}</span>
                          <span class="text-slate-500 tabular-nums dark:text-slate-400">
                            {MATCH_LEVEL_LABEL[d.matchLevel || ''] || d.matchLevel} · {d.hitRate ?? 0}% ({d.hitCount ?? 0})
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                }}
              </NPopover>
            )}
          </div>
          <div class="text-11px text-slate-400 font-mono">{row.ruleCode}</div>
        </div>
      );
    }
  },
  {
    key: 'matchLevel',
    title: '命中级别',
    width: 100,
    align: 'center',
    render: row => {
      if (row.matchLevel === 'DETECTED') {
        return <NTag size="small" bordered={false} type="success">主命中</NTag>;
      }
      if (row.matchLevel === 'MIXED_RISK') {
        return <NTag size="small" bordered={false} type="error">混杂预警</NTag>;
      }
      return <NTag size="small" bordered={false} type="warning">列名初判</NTag>;
    }
  },
  {
    key: 'hitRate',
    title: '命中率与脱敏证据',
    width: 205,
    render: row => (
      <div class="flex flex-col gap-3px">
        <span class="text-12px tabular-nums">
          {row.sampleSize > 0 ? `${row.hitRate}% (${row.hitCount}/${row.sampleSize})` : '零扫表语义初判'}
        </span>
        {row.maskedSamples && row.maskedSamples.length > 0 && (
          <NPopover trigger="hover">
            {{
              trigger: () => (
                <span class="cursor-pointer truncate text-11px text-slate-500 font-mono dark:text-slate-400">
                  {row.maskedSamples![0]}
                </span>
              ),
              default: () => (
                <div class="flex flex-col gap-3px text-12px font-mono">
                  {row.maskedSamples!.map((s, idx) => (
                    <div key={idx}>{s}</div>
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
    key: 'suggested',
    title: '推荐字段分类与敏感度',
    width: 190,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        {row.suggestedFieldCategoryCode && (
          <DictTag size="small" value={row.suggestedFieldCategoryCode} dictCode="meta_ga_field_category" />
        )}
        {row.suggestedSensitivityCategoryCode && (
          <DictTag size="small" value={row.suggestedSensitivityCategoryCode} dictCode="meta_ga_sensitivity_category" />
        )}
      </div>
    )
  },
  {
    key: 'reviewStatus',
    title: '审核状态',
    width: 92,
    align: 'center',
    render: row => <DictTag size="small" value={row.reviewStatus} dictCode="meta_cls_review_status" />
  },
  {
    key: 'operate',
    title: '操作',
    width: 150,
    align: 'center',
    fixed: 'right',
    render: row => {
      if (!canReview.value) return <span class="text-slate-500 dark:text-slate-400">-</span>;
      return (
        <div class="flex items-center justify-center gap-8px">
          {row.reviewStatus !== 'ACCEPTED' && (
            <NButton text size="tiny" type="primary" loading={reviewing.value} onClick={() => quickAcceptSingle(row)}>
              采纳
            </NButton>
          )}
          {row.reviewStatus !== 'IGNORED' && (
            <NButton text size="tiny" type="warning" onClick={() => openReviewModal([row.resultId], 'IGNORE')}>
              忽略
            </NButton>
          )}
          {row.reviewStatus !== 'PENDING' && (
            <NButton text size="tiny" onClick={() => openReviewModal([row.resultId], 'RESET')}>
              重置
            </NButton>
          )}
        </div>
      );
    }
  }
]);

// ==================== 2. 扫描执行流水 ====================
const execLoading = ref(false);
const execList = ref<Api.Metadata.ClassificationExecution[]>([]);
const execTotal = ref(0);
const execQuery = reactive({ dsId: null as string | null, pageNum: 1, pageSize: 15 });

async function loadExecutions(resetPage = false) {
  if (resetPage) execQuery.pageNum = 1;
  execLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationExecutions({
      dsId: execQuery.dsId || undefined,
      pageNum: execQuery.pageNum,
      pageSize: execQuery.pageSize
    });
    if (!error && data) {
      execList.value = data.rows || [];
      execTotal.value = Number(data.total || 0);
    }
  } finally {
    execLoading.value = false;
  }
}

async function handleCancelExec(execId: CommonType.IdType) {
  await fetchCancelClassificationExecution(execId);
  window.$message?.warning('已请求中止该扫描任务');
  await loadExecutions();
}

const execColumns = computed<DataTableColumns<Api.Metadata.ClassificationExecution>>(() => [
  {
    key: 'scope',
    title: '扫描范围 / 目标',
    width: 220,
    render: row => (
      <div>
        <div class="text-13px font-600">{row.dsName || row.dsId}</div>
        <div class="text-11px text-slate-500 dark:text-slate-400">
          {SCOPE_TYPE_LABEL[row.scopeType] || row.scopeType}
          {row.tableName ? ` · ${row.tableName}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'scanMode',
    title: '模式',
    width: 140,
    render: row => (
      <NTag size="small" bordered={false} type={row.scanMode === 'META_ONLY' ? 'info' : 'primary'}>
        {row.scanMode === 'META_ONLY' ? '仅列名(零扫表)' : `抽样 ${row.sampleRowsLimit} 行`}
      </NTag>
    )
  },
  {
    key: 'progress',
    title: '表进度',
    width: 150,
    render: row => {
      const pct = row.totalTables > 0 ? Math.round((row.completedTables * 100) / row.totalTables) : 0;
      return (
        <div class="flex flex-col gap-2px">
          <NProgress type="line" percentage={pct} showIndicator={false} />
          <span class="text-11px text-slate-400 tabular-nums">
            {row.completedTables} / {row.totalTables} 表
          </span>
        </div>
      );
    }
  },
  {
    key: 'stats',
    title: '命中统计',
    width: 180,
    render: row => (
      <div class="text-12px tabular-nums">
        <span>主命中 {row.detectedColumns}</span>
        <span class="mx-6px text-slate-300">|</span>
        <span class="text-rose-500">混杂 {row.mixedRiskColumns}</span>
        <div class="text-11px text-slate-400">抽样 {row.scannedRows} 行</div>
      </div>
    )
  },
  {
    key: 'status',
    title: '状态',
    width: 110,
    align: 'center',
    render: row => {
      const type =
        row.status === 'SUCCESS'
          ? 'success'
          : row.status === 'FAILED'
            ? 'error'
            : row.status === 'CANCELLED' || row.status === 'PARTIAL_SUCCESS'
              ? 'warning'
              : 'info';
      return (
        <NTag size="small" bordered={false} type={type}>
          {EXEC_STATUS_LABEL[row.status] || row.status}
        </NTag>
      );
    }
  },
  {
    key: 'durationMs',
    title: '耗时',
    width: 90,
    align: 'right',
    render: row => <span class="text-12px tabular-nums">{row.durationMs !== undefined ? `${row.durationMs}ms` : '-'}</span>
  },
  {
    key: 'startTime',
    title: '开始时间',
    width: 165,
    render: row => <span class="text-12px text-slate-500 tabular-nums">{row.startTime || row.createTime || '-'}</span>
  },
  {
    key: 'operate',
    title: '操作',
    width: 90,
    align: 'center',
    fixed: 'right',
    render: row =>
      (row.status === 'QUEUED' || row.status === 'RUNNING') && canScan.value ? (
        <NPopconfirm onPositiveClick={() => handleCancelExec(row.execId)}>
          {{
            trigger: () => (
              <NButton text size="tiny" type="error">
                中止
              </NButton>
            ),
            default: () => '确认中止该扫描任务？'
          }}
        </NPopconfirm>
      ) : (
        <span class="text-slate-500 dark:text-slate-400">-</span>
      )
  }
]);

// ==================== 3. 误报例外名单 ====================
const excLoading = ref(false);
const excList = ref<Api.GovernanceClassification.ClassificationException[]>([]);
const excTotal = ref(0);
const excQuery = reactive({ dsId: null as string | null, keyword: '', pageNum: 1, pageSize: 15 });

async function loadExceptions(resetPage = false) {
  if (resetPage) excQuery.pageNum = 1;
  excLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationExceptions({
      dsId: excQuery.dsId || undefined,
      keyword: excQuery.keyword.trim() || undefined,
      pageNum: excQuery.pageNum,
      pageSize: excQuery.pageSize
    });
    if (!error && data) {
      excList.value = data.rows || [];
      excTotal.value = Number(data.total || 0);
    }
  } finally {
    excLoading.value = false;
  }
}

async function handleRemoveException(row: Api.GovernanceClassification.ClassificationException) {
  const { error } = await fetchRemoveClassificationException(row.exceptionId);
  if (!error) {
    window.$message?.success('已移出误报例外名单，后续重扫将重新识别该字段');
    await loadExceptions();
    emit('changed');
  }
}

const excColumns = computed<DataTableColumns<Api.GovernanceClassification.ClassificationException>>(() => [
  {
    key: 'target',
    title: '数据源 / 表 / 字段',
    width: 250,
    render: row => (
      <div>
        <div class="text-13px font-600 font-mono">
          {row.tableName}.{row.columnName}
        </div>
        <div class="text-11px text-slate-400">{row.dsName || row.dsId}</div>
      </div>
    )
  },
  {
    key: 'ruleName',
    title: '屏蔽规则',
    width: 190,
    render: row => (
      <div>
        <div class="text-13px font-500">{row.ruleName || row.ruleCode}</div>
        <div class="text-11px text-slate-400 font-mono">{row.ruleCode}</div>
      </div>
    )
  },
  { key: 'reason', title: '加入原因', minWidth: 220, ellipsis: { tooltip: true } },
  { key: 'createdByName', title: '操作人', width: 100 },
  { key: 'createTime', title: '加入时间', width: 165 },
  {
    key: 'operate',
    title: '操作',
    width: 110,
    align: 'center',
    render: row =>
      canRemoveException.value ? (
        <NPopconfirm onPositiveClick={() => handleRemoveException(row)}>
          {{
            trigger: () => (
              <NButton text size="tiny" type="error">
                移出例外
              </NButton>
            ),
            default: () => '确认移出例外名单？下次扫描将恢复对该字段的规则识别。'
          }}
        </NPopconfirm>
      ) : (
        <span class="text-slate-500 dark:text-slate-400">-</span>
      )
  }
]);

watch(
  () => props.refreshTick,
  () => {
    loadResults();
    loadExecutions();
    loadExceptions();
  }
);

onMounted(() => {
  loadResults();
  loadExecutions();
  loadExceptions();
});
</script>

<template>
  <div class="flex-col-stretch gap-10px">
    <div class="flex flex-wrap items-center justify-between gap-8px">
      <NRadioGroup v-model:value="subTab" size="small">
        <NRadioButton value="results">待审敏感建议 ({{ resultTotal }})</NRadioButton>
        <NRadioButton value="executions">识别执行流水 ({{ execTotal }})</NRadioButton>
        <NRadioButton value="exceptions">误报例外名单 ({{ excTotal }})</NRadioButton>
      </NRadioGroup>

      <NButton v-if="canScan" size="small" type="primary" secondary @click="emit('openScan')">发起新识别扫描</NButton>
    </div>

    <!-- 1. 敏感识别建议 -->
    <template v-if="subTab === 'results'">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="resultQuery.dsId"
            :options="dsFilterOptions"
            size="small"
            clearable
            filterable
            placeholder="数据源"
            class="!w-160px"
            @update:value="() => loadResults(true)"
          />
          <NSelect
            v-model:value="resultQuery.matchLevel"
            :options="matchLevelOptions"
            size="small"
            clearable
            placeholder="命中级别"
            class="!w-130px"
            @update:value="() => loadResults(true)"
          />
          <NSelect
            v-model:value="resultQuery.reviewStatus"
            :options="reviewStatusOptions"
            size="small"
            clearable
            placeholder="审核状态"
            class="!w-120px"
            @update:value="() => loadResults(true)"
          />
          <NInput
            v-model:value="resultQuery.keyword"
            size="small"
            clearable
            placeholder="搜索表名 / 字段名 / 规则..."
            class="!w-200px"
            @keyup.enter="() => loadResults(true)"
          />
          <NButton size="small" @click="() => loadResults(true)">查询</NButton>
        </div>

        <div v-if="canReview" class="flex items-center gap-8px">
          <NButton
            size="small"
            type="primary"
            :disabled="checkedKeys.length === 0"
            @click="openReviewModal(checkedKeys.map(String), 'ACCEPT')"
          >
            批量采纳 ({{ checkedKeys.length }})
          </NButton>
          <NButton
            size="small"
            type="warning"
            secondary
            :disabled="checkedKeys.length === 0"
            @click="openReviewModal(checkedKeys.map(String), 'IGNORE')"
          >
            批量忽略
          </NButton>
        </div>
      </div>

      <NDataTable
        v-model:checked-row-keys="checkedKeys"
        size="small"
        striped
        :loading="resultLoading"
        :columns="reviewColumns"
        :data="resultList"
        :row-key="r => String(r.resultId)"
        :scroll-x="1220"
      />
      <div class="flex justify-end">
        <NPagination
          v-model:page="resultQuery.pageNum"
          v-model:page-size="resultQuery.pageSize"
          :item-count="resultTotal"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          size="small"
          @update:page="() => loadResults()"
          @update:page-size="() => loadResults(true)"
        />
      </div>
    </template>

    <!-- 2. 扫描执行流水 -->
    <template v-else-if="subTab === 'executions'">
      <div class="flex items-center gap-8px">
        <NSelect
          v-model:value="execQuery.dsId"
          :options="dsFilterOptions"
          size="small"
          clearable
          filterable
          placeholder="按数据源筛选"
          class="!w-180px"
          @update:value="() => loadExecutions(true)"
        />
        <NButton size="small" @click="() => loadExecutions(true)">刷新流水</NButton>
      </div>
      <NDataTable
        size="small"
        striped
        :loading="execLoading"
        :columns="execColumns"
        :data="execList"
        :row-key="r => String(r.execId)"
        :scroll-x="1100"
      />
      <div class="flex justify-end">
        <NPagination
          v-model:page="execQuery.pageNum"
          v-model:page-size="execQuery.pageSize"
          :item-count="execTotal"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          size="small"
          @update:page="() => loadExecutions()"
          @update:page-size="() => loadExecutions(true)"
        />
      </div>
    </template>

    <!-- 3. 误报例外名单 -->
    <template v-else>
      <div class="flex items-center gap-8px">
        <NSelect
          v-model:value="excQuery.dsId"
          :options="dsFilterOptions"
          size="small"
          clearable
          filterable
          placeholder="按数据源筛选"
          class="!w-170px"
          @update:value="() => loadExceptions(true)"
        />
        <NInput
          v-model:value="excQuery.keyword"
          size="small"
          clearable
          placeholder="搜索规则 / 例外原因..."
          class="!w-220px"
          @keyup.enter="() => loadExceptions(true)"
        />
        <NButton size="small" @click="() => loadExceptions(true)">查询</NButton>
      </div>
      <NDataTable
        size="small"
        striped
        :loading="excLoading"
        :columns="excColumns"
        :data="excList"
        :row-key="r => String(r.exceptionId)"
        :scroll-x="960"
      />
      <div class="flex justify-end">
        <NPagination
          v-model:page="excQuery.pageNum"
          v-model:page-size="excQuery.pageSize"
          :item-count="excTotal"
          :page-sizes="[15, 30, 50]"
          show-size-picker
          size="small"
          @update:page="() => loadExceptions()"
          @update:page-size="() => loadExceptions(true)"
        />
      </div>
    </template>

    <!-- 审核确认弹窗（补全覆盖已有标注、审核意见、沉淀误报例外名单） -->
    <NModal
      v-model:show="reviewModalVisible"
      preset="card"
      :title="
        reviewModalForm.action === 'ACCEPT'
          ? '采纳敏感识别建议'
          : reviewModalForm.action === 'IGNORE'
            ? '忽略敏感识别建议'
            : '重置待审状态'
      "
      class="w-480px"
    >
      <NForm label-placement="left" :label-width="115" size="small">
        <NFormItem label="本次处理条数">
          <span class="font-600">{{ reviewModalForm.resultIds.length }} 条</span>
        </NFormItem>
        <NFormItem v-if="reviewModalForm.action === 'ACCEPT'" label="覆盖已有标注">
          <div class="flex items-center gap-8px">
            <NSwitch v-model:value="reviewModalForm.overwriteExisting" />
            <span class="text-12px text-slate-400">关闭时保留人工已打标字段</span>
          </div>
        </NFormItem>
        <NFormItem v-if="reviewModalForm.action === 'IGNORE'" label="加入误报例外">
          <div class="flex items-center gap-8px">
            <NSwitch v-model:value="reviewModalForm.addToException" />
            <span class="text-12px text-slate-400">开启后重扫自动跳过该字段与规则组合</span>
          </div>
        </NFormItem>
        <NFormItem label="审核意见">
          <NInput
            v-model:value="reviewModalForm.reviewRemark"
            type="textarea"
            :rows="2"
            placeholder="可选：填写采纳或误报排除依据..."
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="reviewModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="reviewing" @click="submitReview">确认执行</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
