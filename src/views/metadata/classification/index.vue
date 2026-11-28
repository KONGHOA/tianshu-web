<script setup lang="tsx">
import { computed, onMounted, reactive, ref } from 'vue';
import { NButton, NPopconfirm, NPopover, NProgress, NSwitch, NTag } from 'naive-ui';
import type { DataTableColumns, DataTableRowKey } from 'naive-ui';
import {
  fetchCancelClassificationExecution,
  fetchDeleteClassificationRule,
  fetchGetClassificationExecutions,
  fetchGetClassificationResults,
  fetchGetClassificationRuleList,
  fetchGetClassificationValidators,
  fetchReviewClassificationResults,
  fetchToggleClassificationRule,
  fetchTreeDatasources
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import BatchScanModal from './modules/batch-scan-modal.vue';
import RuleOperateDrawer from './modules/rule-operate-drawer.vue';
import RuleTesterModal from './modules/rule-tester-modal.vue';

defineOptions({ name: 'MetadataClassification' });

const { hasAuth } = useAuth();

const { options: categoryOptions } = useDict('meta_entity_category');
const { options: matchModeOptions } = useDict('meta_cls_match_mode');
const { options: reviewStatusOptions } = useDict('meta_cls_review_status');
useDict('meta_mask_strategy');
useDict('meta_ga_field_category');
useDict('meta_ga_sensitivity_category');

const activeTab = ref<'rules' | 'review' | 'executions'>('rules');
const datasourceList = ref<Api.Metadata.CatalogTreeNode[]>([]);
const validators = ref<Api.Metadata.EntityValidatorMeta[]>([]);

// ==================== Tab 1: 公安实体规则库 ====================
const ruleLoading = ref(false);
const ruleList = ref<Api.Metadata.ClassificationRule[]>([]);
const ruleQuery = reactive<Api.Metadata.ClassificationRuleQueryParams>({
  keyword: '',
  entityCategory: null,
  matchMode: null,
  enabled: null
});

const drawerVisible = ref(false);
const drawerOperateType = ref<'add' | 'edit'>('add');
const editingRule = ref<Api.Metadata.ClassificationRule | null>(null);

const testerVisible = ref(false);
const testingRule = ref<Api.Metadata.ClassificationRuleOperateParams | null>(null);

const builtinRuleCount = computed(() => ruleList.value.filter(r => r.isBuiltin === '1').length);
const customRuleCount = computed(() => ruleList.value.filter(r => r.isBuiltin !== '1').length);
const enabledRuleCount = computed(() => ruleList.value.filter(r => r.enabled === '1').length);

async function loadRules() {
  ruleLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationRuleList({
      keyword: ruleQuery.keyword?.trim() || undefined,
      entityCategory: ruleQuery.entityCategory || undefined,
      matchMode: ruleQuery.matchMode || undefined,
      enabled: ruleQuery.enabled || undefined
    });
    if (!error && data) {
      ruleList.value = data;
    }
  } finally {
    ruleLoading.value = false;
  }
}

function handleOpenAddRule() {
  drawerOperateType.value = 'add';
  editingRule.value = null;
  drawerVisible.value = true;
}

function handleOpenEditRule(row: Api.Metadata.ClassificationRule) {
  drawerOperateType.value = 'edit';
  editingRule.value = row;
  drawerVisible.value = true;
}

function handleOpenTestFromRow(row: Api.Metadata.ClassificationRule) {
  testingRule.value = {
    ruleId: row.ruleId,
    ruleCode: row.ruleCode,
    ruleName: row.ruleName,
    entityCategory: row.entityCategory,
    matchMode: row.matchMode,
    contentMatchType: row.contentMatchType,
    contentPattern: row.contentPattern || '',
    validatorCode: row.validatorCode || '',
    columnNamePattern: row.columnNamePattern || '',
    columnCommentPattern: row.columnCommentPattern || '',
    targetDataTypes: row.targetDataTypes || 'VARCHAR,TEXT,BIGINT',
    skipPk: row.skipPk,
    hitThreshold: Number(row.hitThreshold ?? 60),
    mixedAlertThreshold: Number(row.mixedAlertThreshold ?? 0),
    mixedMinHits: Number(row.mixedMinHits ?? 3),
    fieldCategoryCode: row.fieldCategoryCode || '',
    sensitivityCategoryCode: row.sensitivityCategoryCode || '',
    maskStrategy: row.maskStrategy || 'GENERIC',
    priority: row.priority,
    enabled: row.enabled,
    remark: row.remark || ''
  };
  testerVisible.value = true;
}

function handleOpenTestFromDrawer(payload: Api.Metadata.ClassificationRuleOperateParams) {
  testingRule.value = payload;
  testerVisible.value = true;
}

async function handleToggleEnabled(row: Api.Metadata.ClassificationRule, val: boolean) {
  const target: '0' | '1' = val ? '1' : '0';
  const { error } = await fetchToggleClassificationRule(row.ruleId, target);
  if (!error) {
    row.enabled = target;
    window.$message?.success(val ? `已启用规则「${row.ruleName}」` : `已停用规则「${row.ruleName}」`);
  }
}

async function handleDeleteRule(row: Api.Metadata.ClassificationRule) {
  const { error } = await fetchDeleteClassificationRule(row.ruleId);
  if (!error) {
    window.$message?.success(`已删除自定义规则「${row.ruleName}」`);
    await loadRules();
  }
}

const ruleColumns = computed<DataTableColumns<Api.Metadata.ClassificationRule>>(() => [
  {
    key: 'priority',
    title: '优先级',
    width: 72,
    align: 'center',
    render: row => <span class="text-12px text-slate-500 tabular-nums">{row.priority}</span>
  },
  {
    key: 'ruleName',
    title: '规则名称 / 编码',
    width: 215,
    fixed: 'left',
    render: row => (
      <div class="min-w-0">
        <div class="flex items-center gap-6px">
          <span class="truncate text-13px font-600">{row.ruleName}</span>
          {row.isBuiltin === '1' ? (
            <NTag size="tiny" bordered={false} type="info">
              预置
            </NTag>
          ) : (
            <NTag size="tiny" bordered={false} type="success">
              自定义
            </NTag>
          )}
        </div>
        <div class="truncate text-11px text-slate-400 font-mono">{row.ruleCode}</div>
      </div>
    )
  },
  {
    key: 'entityCategory',
    title: '实体分组',
    width: 118,
    render: row => <DictTag size="small" value={row.entityCategory} dictCode="meta_entity_category" />
  },
  {
    key: 'matchMode',
    title: '匹配模式 / 算法',
    width: 210,
    render: row => (
      <div class="flex flex-col gap-3px">
        <DictTag size="small" value={row.matchMode} dictCode="meta_cls_match_mode" />
        <span class="truncate text-11px text-slate-400 font-mono">
          {row.matchMode === 'META_ONLY'
            ? '仅列名/注释语义'
            : row.contentMatchType === 'BUILTIN_VALIDATOR'
              ? `真校验: ${row.validatorCode}`
              : `${row.contentMatchType}`}
        </span>
      </div>
    )
  },
  {
    key: 'thresholds',
    title: '双阈值 (主/混杂)',
    width: 135,
    align: 'center',
    render: row => (
      <div class="text-12px tabular-nums">
        <span>{row.hitThreshold}%</span>
        <span class="mx-4px text-slate-300">/</span>
        <span class={Number(row.mixedAlertThreshold) > 0 ? 'text-rose-500 font-500' : 'text-slate-400'}>
          {Number(row.mixedAlertThreshold) > 0 ? `${row.mixedAlertThreshold}%` : '关'}
        </span>
      </div>
    )
  },
  {
    key: 'ga231',
    title: '推荐 231 分级',
    width: 175,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        {row.fieldCategoryCode && <DictTag size="small" value={row.fieldCategoryCode} dictCode="meta_ga_field_category" />}
        {row.sensitivityCategoryCode && (
          <DictTag size="small" value={row.sensitivityCategoryCode} dictCode="meta_ga_sensitivity_category" />
        )}
      </div>
    )
  },
  {
    key: 'maskStrategy',
    title: '联动脱敏',
    width: 112,
    align: 'center',
    render: row => <DictTag size="small" value={row.maskStrategy} dictCode="meta_mask_strategy" />
  },
  {
    key: 'enabled',
    title: '启停',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.enabled === '1'}
        disabled={!hasAuth('metadata:classification:rule:manage')}
        onUpdateValue={(v: boolean) => handleToggleEnabled(row, v)}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 165,
    align: 'center',
    fixed: 'right',
    render: row => (
      <div class="flex items-center justify-center gap-8px">
        {hasAuth('metadata:classification:rule:manage') && (
          <NButton text size="tiny" type="info" onClick={() => handleOpenTestFromRow(row)}>
            沙箱测试
          </NButton>
        )}
        {hasAuth('metadata:classification:rule:manage') && (
          <NButton text size="tiny" type="primary" onClick={() => handleOpenEditRule(row)}>
            编辑
          </NButton>
        )}
        {hasAuth('metadata:classification:rule:manage') && row.isBuiltin !== '1' && (
          <NPopconfirm onPositiveClick={() => handleDeleteRule(row)}>
            {{
              trigger: () => (
                <NButton text size="tiny" type="error">
                  删除
                </NButton>
              ),
              default: () => `确认删除自定义规则「${row.ruleName}」吗？`
            }}
          </NPopconfirm>
        )}
      </div>
    )
  }
]);

// ==================== Tab 2: 231 分级建议审核台 ====================
const resultLoading = ref(false);
const reviewing = ref(false);
const resultList = ref<Api.Metadata.ClassificationResult[]>([]);
const resultTotal = ref(0);
const checkedResultKeys = ref<DataTableRowKey[]>([]);
const batchScanVisible = ref(false);

const resultQuery = reactive({
  dsId: null as string | null,
  matchLevel: null as Api.Metadata.ClassificationMatchLevel | null,
  reviewStatus: 'PENDING' as Api.Metadata.ClassificationReviewStatus | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const dsFilterOptions = computed(() =>
  datasourceList.value.map(ds => ({
    label: ds.label,
    value: String(ds.id)
  }))
);

const matchLevelOptions = [
  { label: '主命中 (DETECTED)', value: 'DETECTED' },
  { label: '混杂预警 (MIXED_RISK)', value: 'MIXED_RISK' },
  { label: '列名初判 (META_SUGGESTED)', value: 'META_SUGGESTED' }
];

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
      checkedResultKeys.value = [];
    }
  } finally {
    resultLoading.value = false;
  }
}

async function handleBatchReview(resultIds: CommonType.IdType[], action: 'ACCEPT' | 'IGNORE' | 'RESET') {
  if (resultIds.length === 0) {
    window.$message?.warning('请先勾选待审核建议');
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
      window.$message?.success(`已处理 ${data ?? 0} 条分级建议`);
      await loadResults();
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
    title: '命中实体规则',
    width: 175,
    render: row => (
      <div>
        <div class="text-13px font-600">{row.ruleName}</div>
        <div class="text-11px text-slate-400 font-mono">{row.ruleCode}</div>
      </div>
    )
  },
  {
    key: 'matchLevel',
    title: '命中级别',
    width: 105,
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
          {row.sampleSize > 0 ? `${row.hitRate}% (${row.hitCount}/${row.sampleSize})` : '零扫表初判'}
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
    key: 'suggested231',
    title: '推荐 231 分级',
    width: 185,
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
    width: 96,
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
      if (!hasAuth('metadata:classification:review')) return <span class="text-slate-400">-</span>;
      return (
        <div class="flex items-center justify-center gap-8px">
          {row.reviewStatus !== 'ACCEPTED' && (
            <NButton text size="tiny" type="primary" onClick={() => handleBatchReview([row.resultId], 'ACCEPT')}>
              采纳
            </NButton>
          )}
          {row.reviewStatus !== 'IGNORED' && (
            <NButton text size="tiny" type="warning" onClick={() => handleBatchReview([row.resultId], 'IGNORE')}>
              忽略
            </NButton>
          )}
          {row.reviewStatus !== 'PENDING' && (
            <NButton text size="tiny" onClick={() => handleBatchReview([row.resultId], 'RESET')}>
              重置
            </NButton>
          )}
        </div>
      );
    }
  }
]);

// ==================== Tab 3: 扫描执行流水 ====================
const execLoading = ref(false);
const execList = ref<Api.Metadata.ClassificationExecution[]>([]);
const execTotal = ref(0);
const execQuery = reactive({
  dsId: null as string | null,
  pageNum: 1,
  pageSize: 15
});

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
        <div class="text-11px text-slate-400">
          {row.scopeType}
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
      return <NTag size="small" bordered={false} type={type}>{row.status}</NTag>;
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
      (row.status === 'QUEUED' || row.status === 'RUNNING') && hasAuth('metadata:classification:scan') ? (
        <NButton text size="tiny" type="error" onClick={() => handleCancelExec(row.execId)}>
          中止
        </NButton>
      ) : (
        <span class="text-slate-400">-</span>
      )
  }
]);

async function initPage() {
  const [dsRes, valRes] = await Promise.all([fetchTreeDatasources(), fetchGetClassificationValidators()]);
  if (!dsRes.error && dsRes.data) datasourceList.value = dsRes.data;
  if (!valRes.error && valRes.data) validators.value = valRes.data;
  await Promise.all([loadRules(), loadResults(), loadExecutions()]);
}

function handleAfterBatchScan() {
  loadResults(true);
  loadExecutions(true);
}

onMounted(() => {
  initPage();
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 顶部标题与全局动作栏 -->
    <NCard size="small" :bordered="false" class="card-wrapper">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div>
          <div class="text-16px font-700">210 公安实体识别与 231 分级规则中心</div>
          <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
            独立于数据探查运行：支持 16 类公安实体预置规则 +
            自定义扩展规则、在线沙箱试算、智能抽样/零扫表识别与动态样例脱敏联动
          </div>
        </div>
        <div class="flex items-center gap-8px">
          <NButton
            v-if="hasAuth('metadata:classification:scan')"
            size="small"
            type="info"
            secondary
            @click="batchScanVisible = true"
          >
            发起批量实体扫描
          </NButton>
          <NButton
            v-if="hasAuth('metadata:classification:rule:manage')"
            size="small"
            type="primary"
            @click="handleOpenAddRule"
          >
            新建自定义规则
          </NButton>
        </div>
      </div>
    </NCard>

    <NTabs v-model:value="activeTab" type="line" animated>
      <!-- Tab 1: 公安实体规则库 -->
      <NTabPane name="rules" tab="公安实体规则库">
        <div class="flex-col-stretch gap-12px">
          <NGrid :cols="4" :x-gap="12" :y-gap="10" responsive="screen" item-responsive>
            <NGridItem span="4 m:2 l:1">
              <NCard size="small" :bordered="false" class="card-wrapper">
                <div class="text-12px text-slate-500">系统预置公安规则</div>
                <div class="mt-4px text-22px text-primary font-700 tabular-nums">{{ builtinRuleCount }} 类</div>
              </NCard>
            </NGridItem>
            <NGridItem span="4 m:2 l:1">
              <NCard size="small" :bordered="false" class="card-wrapper">
                <div class="text-12px text-slate-500">自定义扩展规则</div>
                <div class="mt-4px text-22px text-emerald-600 font-700 tabular-nums dark:text-emerald-400">
                  {{ customRuleCount }} 类
                </div>
              </NCard>
            </NGridItem>
            <NGridItem span="4 m:2 l:1">
              <NCard size="small" :bordered="false" class="card-wrapper">
                <div class="text-12px text-slate-500">当前已启用规则</div>
                <div class="mt-4px text-22px font-700 tabular-nums">{{ enabledRuleCount }} / {{ ruleList.length }}</div>
              </NCard>
            </NGridItem>
            <NGridItem span="4 m:2 l:1">
              <NCard size="small" :bordered="false" class="card-wrapper">
                <div class="text-12px text-slate-500">内置国标真校验器插件</div>
                <div class="mt-4px text-22px text-amber-600 font-700 tabular-nums dark:text-amber-400">
                  {{ validators.length }} 个
                </div>
              </NCard>
            </NGridItem>
          </NGrid>

          <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex flex-wrap items-center gap-8px">
                <NInput
                  v-model:value="ruleQuery.keyword"
                  size="small"
                  clearable
                  placeholder="搜索规则名称 / 编码 / 备注"
                  class="w-220px"
                  @keyup.enter="loadRules"
                />
                <NSelect
                  v-model:value="ruleQuery.entityCategory"
                  size="small"
                  clearable
                  :options="categoryOptions"
                  placeholder="实体分组"
                  class="w-150px"
                  @update:value="loadRules"
                />
                <NSelect
                  v-model:value="ruleQuery.matchMode"
                  size="small"
                  clearable
                  :options="matchModeOptions"
                  placeholder="匹配模式"
                  class="w-165px"
                  @update:value="loadRules"
                />
                <NButton size="small" type="primary" secondary @click="loadRules">查询</NButton>
              </div>
              <NButton size="small" quaternary @click="loadRules">刷新</NButton>
            </div>

            <NDataTable
              size="small"
              :loading="ruleLoading"
              :columns="ruleColumns"
              :data="ruleList"
              :row-key="r => r.ruleId"
              :scroll-x="1300"
            />
          </NCard>
        </div>
      </NTabPane>

      <!-- Tab 2: 231 分级建议审核台 -->
      <NTabPane name="review" tab="231 分级建议审核台">
        <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
          <div class="flex flex-wrap items-center justify-between gap-8px">
            <div class="flex flex-wrap items-center gap-8px">
              <NSelect
                v-model:value="resultQuery.dsId"
                size="small"
                clearable
                filterable
                :options="dsFilterOptions"
                placeholder="按数据源筛选"
                class="w-190px"
                @update:value="loadResults(true)"
              />
              <NSelect
                v-model:value="resultQuery.matchLevel"
                size="small"
                clearable
                :options="matchLevelOptions"
                placeholder="命中级别"
                class="w-165px"
                @update:value="loadResults(true)"
              />
              <NSelect
                v-model:value="resultQuery.reviewStatus"
                size="small"
                clearable
                :options="reviewStatusOptions"
                placeholder="审核状态"
                class="w-135px"
                @update:value="loadResults(true)"
              />
              <NInput
                v-model:value="resultQuery.keyword"
                size="small"
                clearable
                placeholder="搜索表名 / 列名 / 规则名"
                class="w-200px"
                @keyup.enter="loadResults(true)"
              />
              <NButton size="small" type="primary" secondary @click="loadResults(true)">查询</NButton>
            </div>

            <div v-if="hasAuth('metadata:classification:review')" class="flex items-center gap-8px">
              <NButton
                size="small"
                type="primary"
                secondary
                :disabled="checkedResultKeys.length === 0"
                :loading="reviewing"
                @click="handleBatchReview(checkedResultKeys, 'ACCEPT')"
              >
                批量采纳 231 ({{ checkedResultKeys.length }})
              </NButton>
              <NButton
                size="small"
                type="warning"
                secondary
                :disabled="checkedResultKeys.length === 0"
                :loading="reviewing"
                @click="handleBatchReview(checkedResultKeys, 'IGNORE')"
              >
                批量忽略误报
              </NButton>
            </div>
          </div>

          <NDataTable
            v-model:checked-row-keys="checkedResultKeys"
            size="small"
            :loading="resultLoading"
            :columns="reviewColumns"
            :data="resultList"
            :row-key="r => r.resultId"
            :scroll-x="1280"
          />

          <div class="flex justify-end">
            <NPagination
              v-model:page="resultQuery.pageNum"
              v-model:page-size="resultQuery.pageSize"
              :item-count="resultTotal"
              show-size-picker
              :page-sizes="[15, 30, 50]"
              size="small"
              @update:page="loadResults(false)"
              @update:page-size="loadResults(true)"
            />
          </div>
        </NCard>
      </NTabPane>

      <!-- Tab 3: 扫描执行流水 -->
      <NTabPane name="executions" tab="扫描执行流水">
        <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
          <div class="flex items-center justify-between gap-8px">
            <NSelect
              v-model:value="execQuery.dsId"
              size="small"
              clearable
              filterable
              :options="dsFilterOptions"
              placeholder="按数据源筛选执行记录"
              class="w-220px"
              @update:value="loadExecutions(true)"
            />
            <NButton size="small" quaternary @click="loadExecutions(false)">刷新</NButton>
          </div>

          <NDataTable
            size="small"
            :loading="execLoading"
            :columns="execColumns"
            :data="execList"
            :row-key="r => r.execId"
            :scroll-x="1100"
          />

          <div class="flex justify-end">
            <NPagination
              v-model:page="execQuery.pageNum"
              v-model:page-size="execQuery.pageSize"
              :item-count="execTotal"
              show-size-picker
              :page-sizes="[15, 30, 50]"
              size="small"
              @update:page="loadExecutions(false)"
              @update:page-size="loadExecutions(true)"
            />
          </div>
        </NCard>
      </NTabPane>
    </NTabs>

    <RuleOperateDrawer
      v-model:visible="drawerVisible"
      :operate-type="drawerOperateType"
      :row-data="editingRule"
      :validators="validators"
      @submitted="loadRules"
      @open-test="handleOpenTestFromDrawer"
    />

    <RuleTesterModal v-model:visible="testerVisible" :rule="testingRule" />

    <BatchScanModal
      v-model:visible="batchScanVisible"
      :datasource-list="datasourceList"
      @scanned="handleAfterBatchScan"
    />
  </div>
</template>
