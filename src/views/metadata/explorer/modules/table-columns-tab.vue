<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import {
  fetchGetTableClassificationResults,
  fetchStdTableColumnCompliance,
  fetchTriggerClassificationScan
} from '@/service/api/governance';
import {
  fetchAckColumnSourceComment,
  fetchResetColumnComment,
  fetchUpdateColumnBusinessMeaning,
  fetchUpdateColumnComment,
  fetchUpdateColumnGovernance
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { formatColumnType } from '../utils';
import BusinessMeaningCell from './business-meaning-cell.vue';
import ColumnCommentImportModal from './column-comment-import-modal.vue';
import CommentInlineCell from './comment-inline-cell.vue';

defineOptions({ name: 'TableColumnsTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const router = useRouter();
const { hasAuth } = useAuth();
const { options: fieldCategoryOptions, record: fieldCategoryRecord } = useDict('meta_ga_field_category', true);
const { options: sensitivityCategoryOptions, record: sensitivityCategoryRecord } = useDict(
  'meta_ga_sensitivity_category',
  true
);

type ColumnFilterMode = 'ALL' | 'MODIFIED' | 'EMPTY' | 'DRIFT';

const keyword = ref('');
const filterMode = ref<ColumnFilterMode>('ALL');
const savingColId = ref<string | null>(null);
const savingMeaningColId = ref<string | null>(null);
const scanningTable = ref(false);
const importModalVisible = ref(false);
const complianceMap = ref<Record<string, Api.GovernanceStandard.StdColumnComplianceVo>>({});
const recognitionMap = ref<Record<string, Api.Metadata.ClassificationResult>>({});

const govModalVisible = ref(false);
const govSaving = ref(false);
const govForm = reactive<{
  columnId: CommonType.IdType | null;
  columnName: string;
  fieldCategoryCode: string | null;
  sensitivityCategoryCode: string | null;
}>({
  columnId: null,
  columnName: '',
  fieldCategoryCode: null,
  sensitivityCategoryCode: null
});

async function loadStdCompliance() {
  const tableId = props.tableDetail?.tableId;
  if (!tableId) {
    complianceMap.value = {};
    recognitionMap.value = {};
    return;
  }
  const [compRes, recRes] = await Promise.allSettled([
    fetchStdTableColumnCompliance(tableId),
    fetchGetTableClassificationResults(tableId)
  ]);

  if (compRes.status === 'fulfilled' && !compRes.value.error && compRes.value.data) {
    const next: Record<string, Api.GovernanceStandard.StdColumnComplianceVo> = {};
    for (const item of compRes.value.data) {
      next[String(item.columnId)] = item;
    }
    complianceMap.value = next;
  } else {
    complianceMap.value = {};
  }

  if (recRes.status === 'fulfilled' && !recRes.value.error && recRes.value.data) {
    const nextRec: Record<string, Api.Metadata.ClassificationResult> = {};
    for (const item of recRes.value.data) {
      const key = String(item.columnId);
      // 优先展示待审核项，其次最新识别项
      if (!nextRec[key] || (nextRec[key].reviewStatus !== 'PENDING' && item.reviewStatus === 'PENDING')) {
        nextRec[key] = item;
      }
    }
    recognitionMap.value = nextRec;
  } else {
    recognitionMap.value = {};
  }
}

watch(
  () => props.tableDetail.tableId,
  () => {
    loadStdCompliance();
  }
);

onMounted(loadStdCompliance);

function openStandardCompliance(tab: 'compliance' | 'quarantine' = 'compliance') {
  router.push({
    path: '/standard/compliance',
    query: {
      tab,
      tableId: String(props.tableDetail.tableId)
    }
  });
}

function openClassificationCenter(tab: 'ledger' | 'review' = 'review') {
  router.push({
    path: '/governance/classification',
    query: { tab }
  });
}

function openGovModal(col: Api.Metadata.MetaColumn) {
  const comp = complianceMap.value[String(col.columnId)];
  govForm.columnId = col.columnId;
  govForm.columnName = col.columnName;
  govForm.fieldCategoryCode = col.fieldCategoryCode || null;
  govForm.sensitivityCategoryCode = comp?.sensitivityCategoryCode || col.sensitivityCategoryCode || null;
  govModalVisible.value = true;
}

async function handleSaveColumnGov() {
  if (!govForm.columnId) return;
  govSaving.value = true;
  try {
    const { error } = await fetchUpdateColumnGovernance(govForm.columnId, {
      fieldCategoryCode: govForm.fieldCategoryCode || '',
      sensitivityCategoryCode: govForm.sensitivityCategoryCode || ''
    });
    if (!error) {
      window.$message?.success(`字段「${govForm.columnName}」分类分级已更新`);
      govModalVisible.value = false;
      emit('updated');
      loadStdCompliance();
    }
  } finally {
    govSaving.value = false;
  }
}

async function handleScanCurrentTable() {
  if (!props.tableDetail.tableId || !props.tableDetail.dsId) return;
  scanningTable.value = true;
  try {
    const { error } = await fetchTriggerClassificationScan({
      scopeType: 'TABLE',
      dsId: props.tableDetail.dsId,
      tableId: props.tableDetail.tableId,
      scanMode: 'SAMPLE',
      sampleRowsLimit: 2000,
      async: false
    });
    if (!error) {
      window.$message?.success('已完成该表敏感字段识别，可点击待审标签前往审核');
      await loadStdCompliance();
    }
  } finally {
    scanningTable.value = false;
  }
}

const allColumns = computed(() => props.tableDetail.columns || []);

const modifiedCount = computed(() => allColumns.value.filter(c => Boolean(c.commentModified)).length);
const emptyCommentCount = computed(() => allColumns.value.filter(c => !(c.displayComment || '').trim()).length);
const commentedCount = computed(() => allColumns.value.length - emptyCommentCount.value);
const meaningCount = computed(() => allColumns.value.filter(c => Boolean((c.businessMeaning || '').trim())).length);
const driftCount = computed(() => allColumns.value.filter(c => c.sourceCommentChanged === '1').length);
const stdConfirmedCount = computed(
  () =>
    allColumns.value.filter(c => {
      const comp = complianceMap.value[String(c.columnId)];
      return comp?.confirmStatus === 'CONFIRMED' || Boolean(c.stdDeCode);
    }).length
);
const totalOpenDirtyCount = computed(() =>
  Object.values(complianceMap.value).reduce((sum, item) => sum + (item.openDirtyCount || 0), 0)
);

const filteredColumns = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return allColumns.value.filter(col => {
    if (filterMode.value === 'MODIFIED' && !col.commentModified) return false;
    if (filterMode.value === 'EMPTY' && (col.displayComment || '').trim()) return false;
    if (filterMode.value === 'DRIFT' && col.sourceCommentChanged !== '1') return false;
    if (!kw) return true;
    return (
      col.columnName.toLowerCase().includes(kw) ||
      (col.displayComment || '').toLowerCase().includes(kw) ||
      (col.sourceComment || '').toLowerCase().includes(kw) ||
      (col.businessMeaning || '').toLowerCase().includes(kw) ||
      formatColumnType(col).toLowerCase().includes(kw)
    );
  });
});

async function handleSaveColumnComment(col: Api.Metadata.MetaColumn, comment: string) {
  savingColId.value = String(col.columnId);
  try {
    const { error } = await fetchUpdateColumnComment(col.columnId, comment);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」注释已更新`);
      emit('updated');
    }
  } finally {
    savingColId.value = null;
  }
}

async function handleResetColumnComment(col: Api.Metadata.MetaColumn) {
  savingColId.value = String(col.columnId);
  try {
    const { error } = await fetchResetColumnComment(col.columnId);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」已还原为物理原注释`);
      emit('updated');
    }
  } finally {
    savingColId.value = null;
  }
}

async function handleAckColumnSourceComment(col: Api.Metadata.MetaColumn) {
  savingColId.value = String(col.columnId);
  try {
    const { error } = await fetchAckColumnSourceComment(col.columnId);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」已保留当前注释`);
      emit('updated');
    }
  } finally {
    savingColId.value = null;
  }
}

async function handleSaveColumnMeaning(col: Api.Metadata.MetaColumn, meaning: string) {
  savingMeaningColId.value = String(col.columnId);
  try {
    const { error } = await fetchUpdateColumnBusinessMeaning(col.columnId, meaning);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」业务含义已更新`);
      emit('updated');
    }
  } finally {
    savingMeaningColId.value = null;
  }
}

const canEdit = computed(() => hasAuth('metadata:catalog:edit'));

const columns = computed<DataTableColumns<Api.Metadata.MetaColumn>>(() => [
  {
    key: 'ordinalPosition',
    title: '#',
    width: 50,
    align: 'center'
  },
  {
    key: 'columnName',
    title: '字段名',
    minWidth: 195,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        <span class="text-13px font-600 font-mono">{row.columnName}</span>
        {row.isPk === '1' && (
          <span class="inline-flex shrink-0" title="主键约束 (PRIMARY KEY)">
            <NTag size="tiny" bordered={false} type="warning">
              PK
            </NTag>
          </span>
        )}
        {row.isNullable === '0' && (
          <span class="inline-flex shrink-0" title="非空约束 (NOT NULL)">
            <NTag size="tiny" bordered={false} type="info">
              NN
            </NTag>
          </span>
        )}
      </div>
    )
  },
  {
    key: 'dataType',
    title: '字段类型',
    width: 155,
    render: row => (
      <NTooltip trigger="hover">
        {{
          trigger: () => <span class="text-12px text-slate-600 font-mono dark:text-slate-300">{formatColumnType(row)}</span>,
          default: () => `规范类型：${row.dataType}`
        }}
      </NTooltip>
    )
  },
  {
    key: 'isNullable',
    title: '是否可空',
    width: 86,
    align: 'center',
    render: row =>
      row.isNullable === '0' ? (
        <span class="text-12px text-slate-700 font-600 dark:text-slate-200">否</span>
      ) : (
        <span class="explorer-muted text-12px">是</span>
      )
  },
  {
    key: 'defaultValue',
    title: '默认值',
    width: 130,
    ellipsis: { tooltip: true },
    render: row =>
      row.defaultValue ? (
        <span class="text-12px font-mono opacity-80">{row.defaultValue}</span>
      ) : (
        <span class="explorer-muted text-12px">-</span>
      )
  },
  {
    key: 'displayComment',
    title: '字段注释',
    minWidth: 210,
    render: row => (
      <CommentInlineCell
        displayComment={row.displayComment || row.displayName || ''}
        sourceComment={row.sourceComment || ''}
        commentModified={Boolean(row.commentModified)}
        sourceCommentChanged={row.sourceCommentChanged}
        updatedByName={row.commentUpdatedByName || ''}
        updatedTime={row.commentUpdatedTime || ''}
        editable={canEdit.value}
        saving={savingColId.value === String(row.columnId)}
        placeholder="暂无注释"
        onSave={(val: string) => handleSaveColumnComment(row, val)}
        onReset={() => handleResetColumnComment(row)}
        onAckSourceChange={() => handleAckColumnSourceComment(row)}
      />
    )
  },
  {
    key: 'businessMeaning',
    title: '业务含义',
    minWidth: 220,
    render: row => (
      <BusinessMeaningCell
        value={row.businessMeaning || ''}
        editable={canEdit.value}
        saving={savingMeaningColId.value === String(row.columnId)}
        placeholder="点击补充业务理解..."
        onSave={(val: string) => handleSaveColumnMeaning(row, val)}
      />
    )
  },
  {
    key: 'stdCompliance',
    title: '标准贯标 / 分类分级 / 异常码值',
    minWidth: 270,
    render: row => {
      const comp = complianceMap.value[String(row.columnId)];
      const rec = recognitionMap.value[String(row.columnId)];
      const deCode = comp?.deInternalId || row.stdDeCode || '';
      const dqCode = comp?.dqInternalId || row.stdDqCode || '';
      const sjxbh = comp?.sjxbh || row.sjxbh || '';
      const fieldCatCode = row.fieldCategoryCode || '';
      const sensCode = comp?.sensitivityCategoryCode || row.sensitivityCategoryCode || '';
      const dirtyCount = comp?.openDirtyCount || 0;
      const isSuggested = comp?.confirmStatus === 'SUGGESTED';
      return (
        <div class="flex flex-wrap items-center gap-4px">
          {deCode ? (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <span class="inline-flex cursor-pointer" onClick={() => openStandardCompliance('compliance')}>
                    <NTag size="tiny" bordered={false} type={isSuggested ? 'warning' : 'primary'}>
                      {isSuggested ? `待审:${deCode}` : deCode}
                      {comp?.deCnName ? ` ${comp.deCnName}` : ''}
                    </NTag>
                  </span>
                ),
                default: () => (
                  <div class="text-12px">
                    <div>
                      数据元：{deCode} {comp?.deCnName || ''}
                    </div>
                    {dqCode && (
                      <div>
                        限定词：{dqCode} {comp?.dqCnName || ''}
                      </div>
                    )}
                    {comp?.codeSetCode && <div>代码集：{comp.codeSetCode}</div>}
                    {sjxbh && <div>数据项编码：{sjxbh}</div>}
                    {comp?.matchReason && <div>来源：{comp.matchReason}</div>}
                  </div>
                )
              }}
            </NTooltip>
          ) : (
            <button
              type="button"
              class="explorer-focusable explorer-muted cursor-pointer border-0 bg-transparent p-0 text-12px hover:text-primary"
              onClick={() => openStandardCompliance('compliance')}
            >
              未贯标
            </button>
          )}
          {comp?.codeSetCode && (
            <NTag size="tiny" bordered={false} type="success">
              {comp.codeSetCode}
            </NTag>
          )}
          {fieldCatCode && (
            <NTag size="tiny" bordered={false} type="info">
              {fieldCategoryRecord.value[fieldCatCode] || `分类:${fieldCatCode}`}
            </NTag>
          )}
          {sensCode && (
            <NTag size="tiny" bordered={false} type={sensCode === '01' ? 'default' : 'error'}>
              {sensitivityCategoryRecord.value[sensCode] || `敏感:${sensCode}`}
            </NTag>
          )}
          {rec?.reviewStatus === 'PENDING' && (
            <span class="inline-flex cursor-pointer" onClick={() => openClassificationCenter('review')}>
              <NTag size="tiny" bordered={false} type="warning">
                待审识别:{rec.ruleName || rec.ruleCode}
              </NTag>
            </span>
          )}
          {dirtyCount > 0 && (
            <span class="inline-flex cursor-pointer" onClick={() => openStandardCompliance('quarantine')}>
              <NTag size="tiny" round type="error">
                异常码值 {dirtyCount}
              </NTag>
            </span>
          )}
          {canEdit.value && (
            <NButton text size="tiny" type="primary" onClick={() => openGovModal(row)}>
              标注
            </NButton>
          )}
        </div>
      );
    }
  }
]);

const columnToolOptions = computed<DropdownOption[]>(() => [
  {
    key: 'scan',
    label: scanningTable.value ? '敏感字段识别中...' : '敏感字段识别',
    disabled: scanningTable.value
  },
  { key: 'compliance', label: '前往智能贯标' }
]);

function handleColumnToolSelect(key: string | number) {
  if (key === 'scan') {
    handleScanCurrentTable();
  } else if (key === 'compliance') {
    openStandardCompliance('compliance');
  }
}
</script>

<template>
  <section class="explorer-panel flex-col-stretch gap-12px p-16px">
    <!-- 第 1 行：标题 + 纯净覆盖摘要 + 克制右侧操作 -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-10px">
        <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">字段结构明细</h3>
        <span class="explorer-muted text-12px tabular-nums">
          注释 {{ commentedCount }}/{{ allColumns.length }} · 业务含义 {{ meaningCount }}/{{ allColumns.length }}
        </span>
        <button
          type="button"
          class="explorer-focusable inline-flex cursor-pointer items-center rd-full border-0 bg-primary/10 px-8px py-2px text-12px text-primary font-500 tabular-nums transition-colors hover:bg-primary/16"
          title="点击前往数据标准中心执行一键贯标与安全分级派生"
          @click="openStandardCompliance('compliance')"
        >
          标准贯标 {{ stdConfirmedCount }}/{{ allColumns.length }}
        </button>
        <button
          v-if="totalOpenDirtyCount > 0"
          type="button"
          class="explorer-focusable inline-flex cursor-pointer items-center gap-4px rd-full border-0 bg-rose-500/12 px-8px py-2px text-12px text-rose-600 font-600 tabular-nums transition-colors hover:bg-rose-500/18 dark:text-rose-400"
          title="存在待处置的异常码值隔离或原值暂留项，点击前往处置"
          @click="openStandardCompliance('quarantine')"
        >
          <span class="h-6px w-6px rd-full bg-rose-500" />
          异常码值 {{ totalOpenDirtyCount }}
        </button>
        <span
          v-if="modifiedCount > 0"
          class="inline-flex items-center gap-5px rd-full bg-amber-500/12 px-8px py-2px text-12px text-amber-700 font-500 tabular-nums dark:bg-amber-400/15 dark:text-amber-300"
          title="悬停单元格可溯源物理原注释"
        >
          <span class="h-6px w-6px rd-full bg-amber-500" />
          已修订 {{ modifiedCount }} 列
        </span>
      </div>

      <div class="flex items-center gap-8px">
        <NButton v-if="canEdit" size="small" secondary @click="importModalVisible = true">
          <template #icon>
            <icon-carbon-upload class="text-14px" />
          </template>
          导入注释
        </NButton>
        <NDropdown trigger="click" placement="bottom-end" :options="columnToolOptions" @select="handleColumnToolSelect">
          <NButton size="small" secondary :loading="scanningTable">
            治理工具
            <icon-carbon-chevron-down class="ml-4px text-13px" />
          </NButton>
        </NDropdown>
      </div>
    </div>

    <!-- 第 2 行：状态分段快筛 + 搜索框（宽窄屏均规整不折行） -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="explorer-segmented" role="group" aria-label="字段状态筛选">
        <button
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'ALL' }"
          @click="filterMode = 'ALL'"
        >
          全部 ({{ allColumns.length }})
        </button>
        <button
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'MODIFIED' }"
          @click="filterMode = 'MODIFIED'"
        >
          已修订 ({{ modifiedCount }})
        </button>
        <button
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'EMPTY' }"
          @click="filterMode = 'EMPTY'"
        >
          暂无注释 ({{ emptyCommentCount }})
        </button>
        <button
          v-if="driftCount > 0"
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'DRIFT' }"
          @click="filterMode = 'DRIFT'"
        >
          源已变 ({{ driftCount }})
        </button>
      </div>

      <NInput
        v-model:value="keyword"
        size="small"
        clearable
        placeholder="搜索字段名 / 类型 / 注释..."
        class="shrink-0 !w-240px"
      >
        <template #prefix>
          <icon-carbon-search class="explorer-muted text-13px" />
        </template>
      </NInput>
    </div>

    <div class="explorer-table-wrap">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :single-line="false"
        :columns="columns"
        :data="filteredColumns"
        :row-key="r => r.columnId"
        :scroll-x="1460"
        :max-height="560"
      />
    </div>

    <ColumnCommentImportModal
      v-model:visible="importModalVisible"
      scope="table"
      :table-id="tableDetail.tableId"
      :target-name="tableDetail.tableName"
      @imported="emit('updated')"
    />

    <NModal
      v-model:show="govModalVisible"
      preset="card"
      :title="`标注字段分类分级 · ${govForm.columnName}`"
      class="w-480px"
    >
      <NForm label-placement="left" :label-width="104" size="small">
        <NFormItem label="字段类别">
          <NSelect
            v-model:value="govForm.fieldCategoryCode"
            clearable
            filterable
            :options="fieldCategoryOptions"
            placeholder="请选择字段类别"
          />
        </NFormItem>
        <NFormItem label="敏感分类">
          <NSelect
            v-model:value="govForm.sensitivityCategoryCode"
            clearable
            filterable
            :options="sensitivityCategoryOptions"
            placeholder="请选择敏感分类"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="govModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="govSaving" @click="handleSaveColumnGov">保存标注</NButton>
        </div>
      </template>
    </NModal>
  </section>
</template>
