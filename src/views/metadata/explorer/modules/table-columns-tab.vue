<script setup lang="tsx">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchStdTableColumnCompliance } from '@/service/api/governance';
import {
  fetchAckColumnSourceComment,
  fetchResetColumnComment,
  fetchUpdateColumnBusinessMeaning,
  fetchUpdateColumnComment
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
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

type ColumnFilterMode = 'ALL' | 'MODIFIED' | 'EMPTY' | 'DRIFT';

const keyword = ref('');
const filterMode = ref<ColumnFilterMode>('ALL');
const savingColId = ref<string | null>(null);
const savingMeaningColId = ref<string | null>(null);
const importModalVisible = ref(false);
const complianceMap = ref<Record<string, Api.GovernanceStandard.StdColumnComplianceVo>>({});

const SENSITIVITY_LABELS: Record<string, string> = {
  '01': '01 非敏感',
  '02': '02 身份敏感',
  '03': '03 地址敏感',
  '04': '04 群组内容',
  '05': '05 行为轨迹',
  '06': '06 精准轨迹',
  '07': '07 生物识别',
  '08': '08 极高隐私'
};

async function loadStdCompliance() {
  const tableId = props.tableDetail?.tableId;
  if (!tableId) {
    complianceMap.value = {};
    return;
  }
  try {
    const res = await fetchStdTableColumnCompliance(tableId);
    if (!res.error && res.data) {
      const next: Record<string, Api.GovernanceStandard.StdColumnComplianceVo> = {};
      for (const item of res.data) {
        next[String(item.columnId)] = item;
      }
      complianceMap.value = next;
    }
  } catch {
    complianceMap.value = {};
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
        <span class="text-12px text-slate-400">是</span>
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
        <span class="text-12px text-slate-400">-</span>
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
    title: '标准贯标 / 231安全 / 232红点',
    minWidth: 240,
    render: row => {
      const comp = complianceMap.value[String(row.columnId)];
      const deCode = comp?.deInternalId || row.stdDeCode || '';
      const dqCode = comp?.dqInternalId || row.stdDqCode || '';
      const sjxbh = comp?.sjxbh || row.sjxbh || '';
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
                    {sjxbh && <div>SJXBH：{sjxbh}</div>}
                    {comp?.matchReason && <div>来源：{comp.matchReason}</div>}
                  </div>
                )
              }}
            </NTooltip>
          ) : (
            <span
              class="cursor-pointer text-11px text-slate-400 hover:text-primary"
              onClick={() => openStandardCompliance('compliance')}
            >
              未贯标
            </span>
          )}
          {comp?.codeSetCode && (
            <NTag size="tiny" bordered={false} type="success">
              {comp.codeSetCode}
            </NTag>
          )}
          {sensCode && (
            <NTag size="tiny" bordered={false} type={sensCode === '01' ? 'default' : 'error'}>
              {SENSITIVITY_LABELS[sensCode] || `231:${sensCode}`}
            </NTag>
          )}
          {dirtyCount > 0 && (
            <span class="inline-flex cursor-pointer" onClick={() => openStandardCompliance('quarantine')}>
              <NTag size="tiny" round type="error">
                232脏码 {dirtyCount}
              </NTag>
            </span>
          )}
        </div>
      );
    }
  }
]);
</script>

<template>
  <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px !p-14px">
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <!-- 左侧：标题 + 轻胶囊覆盖率统计 -->
      <div class="flex flex-wrap items-center gap-8px">
        <span class="text-14px text-slate-800 font-600 dark:text-slate-100">字段结构明细</span>
        <span
          class="inline-flex items-center rd-full bg-slate-100 px-8px py-2px text-11px text-slate-600 tabular-nums dark:bg-white/8 dark:text-slate-300"
        >
          注释 {{ commentedCount }}/{{ allColumns.length }}
        </span>
        <span
          class="inline-flex items-center rd-full bg-slate-100 px-8px py-2px text-11px text-slate-500 tabular-nums dark:bg-white/8 dark:text-slate-400"
        >
          业务含义 {{ meaningCount }}/{{ allColumns.length }}
        </span>
        <span
          class="inline-flex cursor-pointer items-center rd-full bg-primary/10 px-8px py-2px text-11px text-primary font-500 tabular-nums hover:bg-primary/15"
          title="点击前往数据标准中心执行一键贯标与231安全派生"
          @click="openStandardCompliance('compliance')"
        >
          标准贯标 {{ stdConfirmedCount }}/{{ allColumns.length }}
        </span>
        <span
          v-if="totalOpenDirtyCount > 0"
          class="inline-flex cursor-pointer items-center gap-4px rd-full bg-rose-500/12 px-8px py-2px text-11px text-rose-600 font-600 tabular-nums"
          title="存在待处置的 GA/DSJ 232 脏码隔离或原值暂留项，点击前往处置"
          @click="openStandardCompliance('quarantine')"
        >
          <span class="h-6px w-6px rd-full bg-rose-500" />
          232 脏码 {{ totalOpenDirtyCount }}
        </span>
        <span
          v-if="modifiedCount > 0"
          class="inline-flex items-center gap-5px rd-full bg-amber-500/12 px-8px py-2px text-11px text-amber-700 font-500 tabular-nums dark:bg-amber-400/15 dark:text-amber-300"
          title="悬停单元格可溯源物理原注释"
        >
          <span class="h-6px w-6px rd-full bg-amber-500" />
          已修订 {{ modifiedCount }} 列
        </span>
      </div>

      <!-- 右侧：状态快筛 + 固定宽度搜索框 -->
      <div class="flex flex-wrap items-center gap-8px">
        <NRadioGroup v-model:value="filterMode" size="small" class="shrink-0">
          <NRadioButton value="ALL">全部 ({{ allColumns.length }})</NRadioButton>
          <NRadioButton value="MODIFIED">已修订 ({{ modifiedCount }})</NRadioButton>
          <NRadioButton value="EMPTY">暂无注释 ({{ emptyCommentCount }})</NRadioButton>
          <NRadioButton v-if="driftCount > 0" value="DRIFT">源已变 ({{ driftCount }})</NRadioButton>
        </NRadioGroup>
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索字段名 / 类型 / 注释..."
          class="shrink-0 !w-240px"
        >
          <template #prefix>
            <icon-carbon-search class="text-13px text-slate-400" />
          </template>
        </NInput>
        <NButton size="small" type="info" ghost class="shrink-0" @click="openStandardCompliance('compliance')">
          智能贯标
        </NButton>
        <NButton v-if="canEdit" size="small" type="primary" ghost class="shrink-0" @click="importModalVisible = true">
          <template #icon>
            <icon-carbon-upload class="text-14px" />
          </template>
          导入注释
        </NButton>
      </div>
    </div>

    <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :single-line="false"
        :columns="columns"
        :data="filteredColumns"
        :row-key="r => r.columnId"
        :scroll-x="1400"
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
  </NCard>
</template>
