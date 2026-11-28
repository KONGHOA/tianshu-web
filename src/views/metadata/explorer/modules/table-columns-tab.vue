<script setup lang="tsx">
import { computed, ref } from 'vue';
import { NButton, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchAdoptColumnSourceComment, fetchUpdateColumnGovernance } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatColumnType } from '../utils';

defineOptions({ name: 'TableColumnsTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const { options: fieldCategoryOptions } = useDict('meta_ga_field_category');
const { options: sensitivityCategoryOptions } = useDict('meta_ga_sensitivity_category');

const keyword = ref('');
const onlyCommentChanged = ref(false);
const onlyUngoverned = ref(false);

const editModalVisible = ref(false);
const savingCol = ref(false);
const editingCol = ref<Api.Metadata.MetaColumn | null>(null);
const colForm = ref<Api.Metadata.ColumnGovernanceOperateParams>({});

const compareModalVisible = ref(false);
const comparingCol = ref<Api.Metadata.MetaColumn | null>(null);
const adoptingCol = ref(false);

const filteredColumns = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return (props.tableDetail.columns || []).filter(col => {
    if (onlyCommentChanged.value && col.sourceCommentChanged !== '1') return false;
    if (onlyUngoverned.value && col.commentOrigin === 'GOVERNED' && col.fieldCategoryCode) return false;
    if (!kw) return true;
    return (
      col.columnName.toLowerCase().includes(kw) ||
      (col.displayName || '').toLowerCase().includes(kw) ||
      (col.displayComment || '').toLowerCase().includes(kw) ||
      (col.stdDeCode || '').toLowerCase().includes(kw)
    );
  });
});

const governedCount = computed(
  () =>
    (props.tableDetail.columns || []).filter(
      c => c.commentOrigin === 'GOVERNED' || Boolean(c.fieldCategoryCode) || Boolean(c.stdDeCode)
    ).length
);

const commentChangedCount = computed(
  () => (props.tableDetail.columns || []).filter(c => c.sourceCommentChanged === '1').length
);

function openEditModal(col: Api.Metadata.MetaColumn) {
  editingCol.value = col;
  colForm.value = {
    displayName: col.displayName || '',
    businessComment: col.businessComment || '',
    fieldCategoryCode: col.fieldCategoryCode || '',
    sensitivityCategoryCode: col.sensitivityCategoryCode || '',
    stdDeCode: col.stdDeCode || '',
    stdDqCode: col.stdDqCode || '',
    sjxbh: col.sjxbh || ''
  };
  editModalVisible.value = true;
}

function openCompareModal(col: Api.Metadata.MetaColumn) {
  comparingCol.value = col;
  compareModalVisible.value = true;
}

async function handleSaveColumnGovernance() {
  if (!editingCol.value) return;
  savingCol.value = true;
  try {
    const { error } = await fetchUpdateColumnGovernance(editingCol.value.columnId, colForm.value);
    if (!error) {
      window.$message?.success(`字段「${editingCol.value.columnName}」双轨治理信息已保存`);
      editModalVisible.value = false;
      emit('updated');
    }
  } finally {
    savingCol.value = false;
  }
}

async function handleAdoptColumnComment() {
  if (!comparingCol.value) return;
  adoptingCol.value = true;
  try {
    const { error } = await fetchAdoptColumnSourceComment(comparingCol.value.columnId);
    if (!error) {
      window.$message?.success(`字段「${comparingCol.value.columnName}」已采纳最新物理注释`);
      compareModalVisible.value = false;
      emit('updated');
    }
  } finally {
    adoptingCol.value = false;
  }
}

async function handleKeepGovernedComment() {
  if (!comparingCol.value) return;
  adoptingCol.value = true;
  try {
    const { error } = await fetchUpdateColumnGovernance(comparingCol.value.columnId, {
      businessComment: comparingCol.value.businessComment || ''
    });
    if (!error) {
      window.$message?.success('已确认保留人工业务说明并清除变更提示');
      compareModalVisible.value = false;
      emit('updated');
    }
  } finally {
    adoptingCol.value = false;
  }
}

const columns = computed<DataTableColumns<Api.Metadata.MetaColumn>>(() => [
  {
    key: 'ordinalPosition',
    title: '#',
    width: 48,
    align: 'center'
  },
  {
    key: 'columnName',
    title: '物理字段名',
    minWidth: 165,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        <span class="text-13px font-600 font-mono">{row.columnName}</span>
        {row.isPk === '1' && (
          <NTag size="tiny" bordered={false} type="warning">
            PK
          </NTag>
        )}
        {row.isNullable === '0' && (
          <NTag size="tiny" bordered={false} type="error">
            NN
          </NTag>
        )}
      </div>
    )
  },
  {
    key: 'dataType',
    title: '物理类型',
    width: 148,
    render: row => (
      <div class="min-w-0">
        <div class="text-12px font-mono">{formatColumnType(row)}</div>
        <div class="text-11px text-slate-400">{row.dataType}</div>
      </div>
    )
  },
  {
    key: 'displayName',
    title: '业务中文名',
    width: 130,
    ellipsis: { tooltip: true },
    render: row => row.displayName || <span class="text-slate-400">-</span>
  },
  {
    key: 'displayComment',
    title: '双轨业务说明 / 物理注释',
    minWidth: 230,
    render: row => (
      <div class="flex flex-col gap-4px">
        <div class="flex items-center gap-6px">
          <NTag
            size="tiny"
            bordered={false}
            type={row.commentOrigin === 'GOVERNED' ? 'primary' : 'default'}
          >
            {row.commentOrigin === 'GOVERNED' ? '人工核定' : row.commentOrigin === 'SOURCE' ? '物理注释' : '空'}
          </NTag>
          {row.sourceCommentChanged === '1' && (
            <NButton
              size="tiny"
              type="warning"
              secondary
              onClick={() => openCompareModal(row)}
            >
              源注释已变 · 比对
            </NButton>
          )}
        </div>
        <div class="line-clamp-2 text-12px text-slate-600 dark:text-slate-300" title={row.displayComment || ''}>
          {row.displayComment || <span class="text-slate-400">暂无说明</span>}
        </div>
      </div>
    )
  },
  {
    key: 'fieldCategoryCode',
    title: '231 字段分类(17类)',
    width: 152,
    render: row =>
      row.fieldCategoryCode ? (
        <DictTag size="small" value={row.fieldCategoryCode} dictCode="meta_ga_field_category" />
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  },
  {
    key: 'sensitivityCategoryCode',
    title: '231 敏感度(8类)',
    width: 138,
    render: row =>
      row.sensitivityCategoryCode ? (
        <DictTag size="small" value={row.sensitivityCategoryCode} dictCode="meta_ga_sensitivity_category" />
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  },
  {
    key: 'stdDeCode',
    title: '201 数据元(DE/DQ)',
    width: 132,
    render: row =>
      row.stdDeCode || row.stdDqCode ? (
        <div class="text-11px font-mono">
          {row.stdDeCode && <div class="text-primary">{row.stdDeCode}</div>}
          {row.stdDqCode && <div class="text-slate-400">{row.stdDqCode}</div>}
        </div>
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  },
  {
    key: 'operate',
    title: '操作',
    width: 82,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NSpace justify="center" size={4}>
        {hasAuth('metadata:catalog:edit') && (
          <NButton text size="tiny" type="primary" onClick={() => openEditModal(row)}>
            治理
          </NButton>
        )}
      </NSpace>
    )
  }
]);
</script>

<template>
  <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-10px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索字段名 / 中文名 / 注释 / DE编码..."
          class="w-240px"
        />
        <NCheckbox v-model:checked="onlyCommentChanged">仅看源注释已变 ({{ commentChangedCount }})</NCheckbox>
        <NCheckbox v-model:checked="onlyUngoverned">仅看待治理字段</NCheckbox>
      </div>
      <div class="flex items-center gap-8px text-12px text-slate-500 dark:text-slate-400">
        <span>共 {{ tableDetail.columns.length }} 列</span>
        <NTag size="small" :bordered="false" type="primary">已治理 {{ governedCount }} 列</NTag>
      </div>
    </div>

    <NDataTable
      size="small"
      :columns="columns"
      :data="filteredColumns"
      :row-key="r => r.columnId"
      :scroll-x="1180"
      :max-height="520"
    />

    <!-- 字段双轨治理编辑弹窗 -->
    <NModal
      v-model:show="editModalVisible"
      preset="card"
      :title="`字段双轨治理与 GA 贯标 — ${editingCol?.columnName || ''}`"
      class="w-560px max-w-95vw"
    >
      <div v-if="editingCol" class="mb-12px rd-6px bg-slate-50 p-10px text-12px dark:bg-white/5">
        <div class="flex flex-wrap items-center gap-10px">
          <span>
            物理类型：
            <strong class="font-mono">{{ formatColumnType(editingCol) }}</strong>
          </span>
          <span>
            物理原注释：
            <strong>{{ editingCol.sourceComment || '（无）' }}</strong>
          </span>
        </div>
        <div class="mt-4px text-11px text-slate-400">
          双轨保护承诺：保存后的业务中文名、业务说明与 GA 231/201
          贯标属性在后续元数据同步及列改类型时自动继承，绝不覆盖。
        </div>
      </div>

      <NForm label-placement="left" label-width="110" size="small">
        <NFormItem label="业务中文名">
          <NInput v-model:value="colForm.displayName" placeholder="如：公民身份号码" />
        </NFormItem>
        <NFormItem label="业务口径说明">
          <NInput
            v-model:value="colForm.businessComment"
            type="textarea"
            :rows="3"
            placeholder="人工核定口径（非空时优先于源库物理注释展示）"
          />
        </NFormItem>
        <NFormItem label="231 字段分类">
          <NSelect
            v-model:value="colForm.fieldCategoryCode"
            :options="fieldCategoryOptions"
            clearable
            filterable
            placeholder="选择 GADSJ 231 17类字段分类"
          />
        </NFormItem>
        <NFormItem label="231 敏感度分类">
          <NSelect
            v-model:value="colForm.sensitivityCategoryCode"
            :options="sensitivityCategoryOptions"
            clearable
            filterable
            placeholder="选择 GADSJ 231 8类敏感度"
          />
        </NFormItem>
        <NGrid :cols="2" :x-gap="10">
          <NGridItem>
            <NFormItem label="201 数据元(DE)">
              <NInput v-model:value="colForm.stdDeCode" placeholder="如 DE00001" />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="限定词(DQ)">
              <NInput v-model:value="colForm.stdDqCode" placeholder="如 DQ00001" />
            </NFormItem>
          </NGridItem>
        </NGrid>
        <NFormItem label="230 数据项编号">
          <NInput v-model:value="colForm.sjxbh" placeholder="GADSJ 230 不可变数据项编号(SJXBH)" />
        </NFormItem>
      </NForm>

      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="editModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingCol" @click="handleSaveColumnGovernance">
            保存治理信息
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 源注释变动比对与一键采纳弹窗 -->
    <NModal
      v-model:show="compareModalVisible"
      preset="card"
      :title="`物理注释变更比对 — ${comparingCol?.columnName || ''}`"
      class="w-540px max-w-95vw"
    >
      <div v-if="comparingCol" class="flex flex-col gap-12px">
        <NAlert type="warning" :show-icon="true">
          源库该列物理注释已更新，因存在人工核定业务说明，系统已自动保留人工说明并提醒您决策。
        </NAlert>
        <div class="rd-8px border border-blue-200 bg-blue-50/50 p-12px dark:border-blue-500/30 dark:bg-blue-950/20">
          <div class="mb-4px text-12px text-blue-600 font-600 dark:text-blue-400">当前人工核定业务说明</div>
          <div class="text-13px">{{ comparingCol.businessComment || '（空）' }}</div>
        </div>
        <div class="rd-8px border border-amber-200 bg-amber-50/50 p-12px dark:border-amber-500/30 dark:bg-amber-950/20">
          <div class="mb-4px text-12px text-amber-700 font-600 dark:text-amber-300">源库最新物理注释</div>
          <div class="text-13px">{{ comparingCol.sourceComment || '（空）' }}</div>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="compareModalVisible = false">暂不处理</NButton>
          <NButton size="small" secondary :loading="adoptingCol" @click="handleKeepGovernedComment">
            保留人工说明并消除提醒
          </NButton>
          <NButton size="small" type="warning" :loading="adoptingCol" @click="handleAdoptColumnComment">
            一键采纳最新物理注释
          </NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
