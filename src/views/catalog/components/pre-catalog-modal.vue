<script setup lang="tsx">
import { computed, reactive, ref, watch } from 'vue';
import { NTag } from 'naive-ui';
import type { DataTableColumns, DataTableRowKey } from 'naive-ui';
import { fetchGetUncatalogedTables, fetchPreCatalogFromTables } from '@/service/api/governance';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'CatalogPreCatalogModal' });

interface Props {
  datasourceList: Api.Metadata.CatalogTreeNode[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'created', ids: CommonType.IdType[]): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const { options: orgLayerOptions } = useDict('gov_org_layer');

const loading = ref(false);
const submitting = ref(false);
const rows = ref<Api.GovernanceCatalog.UncatalogedTableItem[]>([]);
const total = ref(0);
const checkedKeys = ref<DataTableRowKey[]>([]);

const query = reactive({
  dsId: null as string | null,
  orgLayerCode: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 10
});

const dsOptions = computed(() =>
  props.datasourceList.map(ds => ({
    label: `${ds.label} (${ds.dsType || '-'})`,
    value: String(ds.id)
  }))
);

const columns: DataTableColumns<Api.GovernanceCatalog.UncatalogedTableItem> = [
  { type: 'selection', width: 42 },
  {
    key: 'tableName',
    title: '物理表资产',
    minWidth: 230,
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-600 font-mono text-slate-900 dark:text-slate-100">{row.tableName}</div>
        <div class="truncate text-12px text-slate-500 dark:text-slate-400">
          {row.dsName || '-'}
          {row.dbName ? ` / ${row.dbName}` : ''}
          {row.tableComment ? ` · ${row.tableComment}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'orgLayerCode',
    title: '数仓组织层',
    width: 115,
    render: row =>
      row.orgLayerCode ? (
        <DictTag size="small" bordered={false} value={row.orgLayerCode} dictCode="gov_org_layer" />
      ) : (
        <span class="text-12px text-slate-400">待归层</span>
      )
  },
  {
    key: 'levelCode',
    title: '有效安全级别',
    width: 130,
    render: row =>
      row.levelCode ? (
        <span class="inline-flex items-center gap-5px text-12px font-600" style={{ color: row.levelColor || undefined }}>
          <span class="h-7px w-7px rd-full" style={{ backgroundColor: row.levelColor || '#64748b' }} />
          {row.levelCode} {row.levelName}
        </span>
      ) : (
        <span class="text-12px text-slate-400">未定级</span>
      )
  },
  {
    key: 'stats',
    title: '字段 / 落标 / 行规模',
    width: 180,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px text-12px tabular-nums">
        <NTag size="tiny" bordered={false} type="info">
          {row.columnCount ?? 0} 列
        </NTag>
        <NTag size="tiny" bordered={false} type={(row.mappedColumnCount ?? 0) > 0 ? 'success' : 'default'}>
          已落标 {row.mappedColumnCount ?? 0}
        </NTag>
        {row.rowCount !== undefined && row.rowCount !== null && (
          <span class="text-slate-500">{Number(row.rowCount).toLocaleString()} 行</span>
        )}
      </div>
    )
  }
];

async function loadTables(resetPage = false) {
  if (resetPage) query.pageNum = 1;
  loading.value = true;
  try {
    const { data, error } = await fetchGetUncatalogedTables({
      dsId: query.dsId || undefined,
      orgLayerCode: query.orgLayerCode || undefined,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
      checkedKeys.value = [];
    }
  } finally {
    loading.value = false;
  }
}

async function handleConfirm() {
  if (checkedKeys.value.length === 0) {
    window.$message?.warning('请至少勾选一张待编目的物理表');
    return;
  }
  submitting.value = true;
  try {
    const { data, error } = await fetchPreCatalogFromTables(checkedKeys.value.map(k => String(k)));
    if (!error && data) {
      window.$message?.success(
        `已完成 ${data.createdCount} 张表的一键智能预编目${data.skippedCount > 0 ? `（跳过 ${data.skippedCount} 张已编目表）` : ''}`
      );
      visible.value = false;
      emit('created', data.createdIds || []);
    }
  } finally {
    submitting.value = false;
  }
}

watch(visible, show => {
  if (show) {
    loadTables(true);
  }
});
</script>

<template>
  <NModal v-model:show="visible" preset="card" title="从元数据表一键智能预编目" class="w-860px max-w-92vw">
    <div class="flex-col-stretch gap-12px">
      <div
        class="flex items-center gap-8px rd-8px bg-[#f5f6f8] px-12px py-9px text-12.5px text-slate-700 dark:bg-white/[0.04] dark:text-slate-300"
      >
        <SvgIcon icon="carbon:magic-wand-filled" class="text-16px text-[#0E42D2] dark:text-[#6694ff]" />
        <span>
          系统将自动聚合数据源、来源应用、安全分级、标准数据元落标及探查规模，自动签发资源唯一标识与数据项编号并生成高完整度草稿。
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <NSelect
          v-model:value="query.dsId"
          :options="dsOptions"
          size="small"
          clearable
          filterable
          placeholder="筛选数据源"
          class="!w-210px"
          @update:value="() => loadTables(true)"
        />
        <NSelect
          v-model:value="query.orgLayerCode"
          :options="orgLayerOptions"
          size="small"
          clearable
          placeholder="数仓组织层"
          class="!w-145px"
          @update:value="() => loadTables(true)"
        />
        <NInput
          v-model:value="query.keyword"
          size="small"
          clearable
          placeholder="搜索表名或业务注释..."
          class="!w-220px"
          @keyup.enter="() => loadTables(true)"
        />
        <NButton size="small" secondary @click="() => loadTables(true)">查询</NButton>
      </div>

      <NDataTable
        v-model:checked-row-keys="checkedKeys"
        size="small"
        striped
        :loading="loading"
        :columns="columns"
        :data="rows"
        :row-key="r => String(r.tableId)"
        :max-height="360"
      />

      <div class="flex items-center justify-between pt-4px">
        <NPagination
          v-model:page="query.pageNum"
          v-model:page-size="query.pageSize"
          :item-count="total"
          size="small"
          @update:page="() => loadTables()"
        />
        <div class="flex items-center gap-8px">
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton
            size="small"
            type="primary"
            :disabled="checkedKeys.length === 0"
            :loading="submitting"
            @click="handleConfirm"
          >
            一键生成目录草稿 ({{ checkedKeys.length }})
          </NButton>
        </div>
      </div>
    </div>
  </NModal>
</template>
