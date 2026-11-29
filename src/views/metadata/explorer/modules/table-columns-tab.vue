<script setup lang="tsx">
import { computed, ref } from 'vue';
import { NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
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

const { hasAuth } = useAuth();

type ColumnFilterMode = 'ALL' | 'MODIFIED' | 'EMPTY' | 'DRIFT';

const keyword = ref('');
const filterMode = ref<ColumnFilterMode>('ALL');
const savingColId = ref<string | null>(null);
const savingMeaningColId = ref<string | null>(null);
const importModalVisible = ref(false);

const allColumns = computed(() => props.tableDetail.columns || []);

const modifiedCount = computed(() => allColumns.value.filter(c => Boolean(c.commentModified)).length);
const emptyCommentCount = computed(() => allColumns.value.filter(c => !(c.displayComment || '').trim()).length);
const commentedCount = computed(() => allColumns.value.length - emptyCommentCount.value);
const meaningCount = computed(() => allColumns.value.filter(c => Boolean((c.businessMeaning || '').trim())).length);
const driftCount = computed(() => allColumns.value.filter(c => c.sourceCommentChanged === '1').length);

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
    minWidth: 250,
    render: row => (
      <BusinessMeaningCell
        value={row.businessMeaning || ''}
        editable={canEdit.value}
        saving={savingMeaningColId.value === String(row.columnId)}
        placeholder="点击补充业务理解..."
        onSave={(val: string) => handleSaveColumnMeaning(row, val)}
      />
    )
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
            <span class="i-carbon-search text-13px text-slate-400" />
          </template>
        </NInput>
        <NButton v-if="canEdit" size="small" type="primary" ghost class="shrink-0" @click="importModalVisible = true">
          <template #icon>
            <span class="i-carbon-upload text-13px" />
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
        :scroll-x="1160"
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
