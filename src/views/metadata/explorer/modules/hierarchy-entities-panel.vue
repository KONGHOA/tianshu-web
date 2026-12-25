<script setup lang="tsx">
import { computed, h, onBeforeUnmount, ref, watch } from 'vue';
import { NButton, NCheckbox, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import IconCarbonDataBase from '~icons/carbon/data-base';
import IconCarbonFolder from '~icons/carbon/folder';
import IconCarbonTableSplit from '~icons/carbon/table-split';
import IconCarbonView from '~icons/carbon/view';
import {
  fetchCatalogDatabases,
  fetchCatalogSchemas,
  fetchCatalogTables,
  fetchUpdateSchemaOrgCategory
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useOrgCategoryTree } from '@/hooks/business/org-category';
import OrgCategoryBadge from '@/components/custom/org-category-badge.vue';
import OrgCategorySelect from '@/components/custom/org-category-select.vue';
import { formatBytes, formatCount, formatDelta } from '../utils';
import ColumnCommentImportModal from './column-comment-import-modal.vue';
import CommentInlineCell from './comment-inline-cell.vue';

defineOptions({ name: 'HierarchyEntitiesPanel' });

interface Props {
  mode: 'databases' | 'schemas' | 'tables';
  dsId: CommonType.IdType;
  dsType?: string;
  dbId?: CommonType.IdType | null;
  schemaId?: CommonType.IdType | null;
  schemaName?: string;
  refreshTrigger?: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'drillDatabase', db: Api.Metadata.MetaDatabaseItem): void;
  (e: 'drillSchema', schema: Api.Metadata.MetaSchemaItem): void;
  (e: 'drillTable', tableId: CommonType.IdType): void;
}>();

const { hasAuth } = useAuth();
const { refresh: refreshGlobalOrgTree } = useOrgCategoryTree(true);

const canEditOrgLayer = computed(() => hasAuth('governance:lineage:edit') || hasAuth('metadata:catalog:edit'));
const savingSchemaLayerId = ref<string | null>(null);

async function applySchemaOrgCategory(row: Api.Metadata.MetaSchemaItem, nextCode: string, resetManualChildren: boolean) {
  savingSchemaLayerId.value = String(row.schemaId);
  try {
    const { data, error } = await fetchUpdateSchemaOrgCategory(row.schemaId, {
      categoryCode: nextCode || undefined,
      resetToInherit: !nextCode,
      resetManualChildren,
      dryRun: false
    });
    if (!error && data) {
      row.orgLayerCode = data.targetCategoryCode || nextCode;
      row.effectiveOrgCatId = data.targetCategoryId ?? null;
      row.explicitOrgCatId = nextCode ? (data.targetCategoryId ?? null) : null;
      row.orgCategoryName = data.targetCategoryName || '';
      row.orgCatSource = data.effectiveSource || (nextCode ? 'SCHEMA_MANUAL' : 'AUTO');
      if (nextCode) {
        window.$message?.success(
          `已将 Schema「${row.schemaName}」标注为「${data.targetCategoryName || nextCode}」，已更新 ${data.totalAffectedTables} 张表，保留 ${data.preservedManualTables} 张人工覆写表`
        );
      } else {
        window.$message?.success(
          `已清除 Schema「${row.schemaName}」显式覆写，恢复继承「${data.targetCategoryName || '自动归类'}」`
        );
      }
      await refreshGlobalOrgTree();
    }
  } finally {
    savingSchemaLayerId.value = null;
  }
}

async function handleSchemaLayerChange(row: Api.Metadata.MetaSchemaItem, val: CommonType.IdType | null) {
  const nextCode = val ? String(val) : '';
  savingSchemaLayerId.value = String(row.schemaId);
  let preview: Api.Metadata.OrgCategoryDryRun | null = null;
  try {
    const { data, error } = await fetchUpdateSchemaOrgCategory(row.schemaId, {
      categoryCode: nextCode || undefined,
      resetToInherit: !nextCode,
      dryRun: true
    });
    if (error) return;
    preview = data || null;
  } finally {
    savingSchemaLayerId.value = null;
  }

  if (preview && preview.preservedManualTables > 0 && window.$dialog) {
    const resetManual = ref(false);
    window.$dialog.info({
      title: '确认调整 Schema 数据组织分类',
      content: () =>
        h('div', { class: 'flex flex-col gap-10px text-13px' }, [
          h(
            'div',
            {},
            `将更新 ${preview!.affectedInheritedTables} 张继承表为「${preview!.targetCategoryName || nextCode}」，并默认保护 ${preview!.preservedManualTables} 张已人工覆写的表不被覆盖。`
          ),
          h(
            NCheckbox,
            {
              checked: resetManual.value,
              'onUpdate:checked': (checked: boolean) => {
                resetManual.value = checked;
              }
            },
            { default: () => `同时重置这 ${preview!.preservedManualTables} 张人工覆写表，使其统一继承本库分类` }
          )
        ]),
      positiveText: '确认执行',
      negativeText: '取消',
      onPositiveClick: async () => {
        await applySchemaOrgCategory(row, nextCode, resetManual.value);
      }
    });
    return;
  }

  await applySchemaOrgCategory(row, nextCode, false);
}

const loading = ref(false);
const importModalVisible = ref(false);
const keyword = ref('');
const objectType = ref<string | null>(null);
const onlyCommentChanged = ref(false);
const sortBy = ref<'tableName' | 'rowCount' | 'storageBytes' | 'columnCount' | 'lastSyncTime'>('tableName');
const sortOrder = ref<'asc' | 'desc'>('asc');

const pageNum = ref(1);
const pageSize = ref(20);
const total = ref(0);

const databases = ref<Api.Metadata.MetaDatabaseItem[]>([]);
const schemas = ref<Api.Metadata.MetaSchemaItem[]>([]);
const tables = ref<Api.Metadata.MetaTableListItem[]>([]);

const objectTypeOptions = [
  { label: '数据表', value: 'TABLE' },
  { label: '视图', value: 'VIEW' },
  { label: '物化视图', value: 'MATERIALIZED_VIEW' }
];

const sortOptions = [
  { label: '按表名 A-Z', value: 'tableName:asc' },
  { label: '按行数从高到低', value: 'rowCount:desc' },
  { label: '按存储容量从高到低', value: 'storageBytes:desc' },
  { label: '按列数从多到少', value: 'columnCount:desc' },
  { label: '按最近同步时间', value: 'lastSyncTime:desc' }
];

const sortCombo = computed({
  get: () => `${sortBy.value}:${sortOrder.value}`,
  set: (val: string) => {
    const [field, order] = val.split(':');
    sortBy.value = field as typeof sortBy.value;
    sortOrder.value = (order as 'asc' | 'desc') || 'asc';
    pageNum.value = 1;
    loadData();
  }
});

async function loadData() {
  if (!props.dsId) return;
  loading.value = true;
  try {
    if (props.mode === 'databases') {
      const { data, error } = await fetchCatalogDatabases(props.dsId, keyword.value.trim());
      if (!error && data) {
        databases.value = data;
        total.value = data.length;
      }
    } else if (props.mode === 'schemas') {
      const { data, error } = await fetchCatalogSchemas({
        dsId: props.dsId,
        dbId: props.dbId || null,
        keyword: keyword.value.trim()
      });
      if (!error && data) {
        schemas.value = data;
        total.value = data.length;
      }
    } else {
      const { data, error } = await fetchCatalogTables({
        dsId: props.dsId,
        dbId: props.dbId || null,
        schemaId: props.schemaId || null,
        keyword: keyword.value.trim() || null,
        objectType: objectType.value,
        onlyCommentChanged: onlyCommentChanged.value ? '1' : null,
        sortBy: sortBy.value,
        sortOrder: sortOrder.value,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      });
      if (!error && data) {
        tables.value = data.rows || [];
        total.value = data.total || 0;
      }
    }
  } finally {
    loading.value = false;
  }
}

let keywordTimer: ReturnType<typeof setTimeout> | null = null;

function handleKeywordInput() {
  if (keywordTimer) clearTimeout(keywordTimer);
  keywordTimer = setTimeout(() => {
    handleSearch();
  }, 280);
}

onBeforeUnmount(() => {
  if (keywordTimer) clearTimeout(keywordTimer);
});

const hasActiveFilters = computed(
  () =>
    Boolean(keyword.value.trim()) ||
    Boolean(objectType.value) ||
    onlyCommentChanged.value ||
    sortCombo.value !== 'tableName:asc'
);

const pageRangeText = computed(() => {
  if (total.value <= 0) return '共 0 条记录';
  const start = (pageNum.value - 1) * pageSize.value + 1;
  const end = Math.min(pageNum.value * pageSize.value, total.value);
  return `显示第 ${start}–${end} 条，共 ${total.value} 条`;
});

function handleSearch() {
  if (keywordTimer) clearTimeout(keywordTimer);
  pageNum.value = 1;
  loadData();
}

function handleReset() {
  if (keywordTimer) clearTimeout(keywordTimer);
  keyword.value = '';
  objectType.value = null;
  onlyCommentChanged.value = false;
  sortBy.value = 'tableName';
  sortOrder.value = 'asc';
  pageNum.value = 1;
  loadData();
}

function resolveDbLayerBadge(row: Api.Metadata.MetaDatabaseItem): { label: string; type: 'info' | 'primary' | 'default' } | null {
  const t = (props.dsType || '').toLowerCase();
  if (row.isDefault === '1') {
    return { label: '默认逻辑库', type: 'default' };
  }
  if (t === 'oracle') return { label: '实例/PDB', type: 'primary' };
  if (t === 'dm' || t === 'dm8') return { label: '实例库', type: 'primary' };
  if (t === 'doris') return { label: 'Catalog', type: 'info' };
  if (t === 'mysql') return { label: '自定义逻辑库', type: 'info' };
  return { label: '数据库', type: 'default' };
}

const databaseColumns = computed<DataTableColumns<Api.Metadata.MetaDatabaseItem>>(() => [
  {
    key: 'dbName',
    title: '数据库 / 实例名称',
    minWidth: 220,
    render: row => {
      const badge = resolveDbLayerBadge(row);
      return (
        <div class="flex items-center gap-8px">
          <IconCarbonDataBase class="shrink-0 text-16px text-blue-500" />
          <NButton text type="primary" onClick={() => emit('drillDatabase', row)}>
            <span class="text-13px font-600">{row.dbName}</span>
          </NButton>
          {badge && (
            <NTag size="tiny" bordered={false} type={badge.type}>
              {badge.label}
            </NTag>
          )}
        </div>
      );
    }
  },
  {
    key: 'displayComment',
    title: '业务 / 物理说明',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => row.displayComment || <span class="explorer-muted">暂无说明</span>
  },
  {
    key: 'schemaCount',
    title: 'Schema 数',
    width: 100,
    align: 'right',
    render: row => <span class="font-600 tabular-nums">{row.schemaCount}</span>
  },
  {
    key: 'tableCount',
    title: '表 / 视图数',
    width: 120,
    align: 'right',
    render: row => (
      <span class="tabular-nums">
        <strong>{row.tableCount}</strong>
        {row.viewCount > 0 && <span class="explorer-muted ml-4px text-12px">/ {row.viewCount} 视图</span>}
      </span>
    )
  },
  {
    key: 'totalRows',
    title: '总行数估算',
    width: 120,
    align: 'right',
    render: row => <span class="tabular-nums">{formatCount(row.totalRows)}</span>
  },
  {
    key: 'totalStorageBytes',
    title: '总存储容量',
    width: 112,
    align: 'right',
    render: row => <span class="tabular-nums">{formatBytes(row.totalStorageBytes)}</span>
  },
  {
    key: 'lastSyncTime',
    title: '最近同步时间',
    width: 162,
    render: row => row.lastSyncTime || '-'
  },
  {
    key: 'operate',
    title: '操作',
    width: 104,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NButton text size="tiny" type="primary" onClick={() => emit('drillDatabase', row)}>
        进入查看 →
      </NButton>
    )
  }
]);

const schemaColumns = computed<DataTableColumns<Api.Metadata.MetaSchemaItem>>(() => [
  {
    key: 'schemaName',
    title: 'Schema 名称',
    minWidth: 190,
    render: row => (
      <div class="flex items-center gap-8px">
        <IconCarbonFolder class="shrink-0 text-16px text-amber-500" />
        <NButton text type="primary" onClick={() => emit('drillSchema', row)}>
          <span class="text-13px font-600">{row.schemaName}</span>
        </NButton>
      </div>
    )
  },
  {
    key: 'dbName',
    title: '所属库',
    width: 120,
    render: row => <span class="explorer-muted text-12px font-mono">{row.dbName}</span>
  },
  {
    key: 'orgLayerCode',
    title: '数据组织分类',
    width: 220,
    render: row =>
      canEditOrgLayer.value ? (
        <div class="flex items-center gap-6px">
          <OrgCategorySelect
            size="small"
            valueField="code"
            clearable
            value={row.orgLayerCode || null}
            disabled={savingSchemaLayerId.value === String(row.schemaId)}
            placeholder="跟随数据源 / 规则"
            class="flex-1"
            onUpdate:value={(val: CommonType.IdType | null) => handleSchemaLayerChange(row, val)}
          />
          {row.explicitOrgCatId ? (
            <NTag size="tiny" bordered={false} type="primary">
              覆写
            </NTag>
          ) : (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <NTag size="tiny" bordered={false}>
                    继承
                  </NTag>
                ),
                default: () => row.orgCatSourceLabel || '继承自数据源或自动规则'
              }}
            </NTooltip>
          )}
        </div>
      ) : (
        <OrgCategoryBadge
          size="xs"
          categoryId={row.effectiveOrgCatId}
          code={row.orgLayerCode}
          name={row.orgCategoryName}
          colorToken={row.orgColorToken}
          source={row.orgCatSource}
          sourceLabel={row.orgCatSourceLabel}
          showSource
        />
      )
  },
  {
    key: 'displayComment',
    title: '业务 / 物理说明',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => row.displayComment || <span class="explorer-muted">暂无说明</span>
  },
  {
    key: 'tableCount',
    title: '物理表数',
    width: 96,
    align: 'right',
    render: row => <span class="font-600 tabular-nums">{row.tableCount}</span>
  },
  {
    key: 'viewCount',
    title: '视图数',
    width: 82,
    align: 'right',
    render: row => <span class="tabular-nums">{row.viewCount}</span>
  },
  {
    key: 'totalRows',
    title: '总行数估算',
    width: 120,
    align: 'right',
    render: row => <span class="tabular-nums">{formatCount(row.totalRows)}</span>
  },
  {
    key: 'totalStorageBytes',
    title: '总存储容量',
    width: 112,
    align: 'right',
    render: row => <span class="tabular-nums">{formatBytes(row.totalStorageBytes)}</span>
  },
  {
    key: 'lastSyncTime',
    title: '最近同步时间',
    width: 162,
    render: row => row.lastSyncTime || '-'
  },
  {
    key: 'operate',
    title: '操作',
    width: 108,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NButton text size="tiny" type="primary" onClick={() => emit('drillSchema', row)}>
        浏览全部表 →
      </NButton>
    )
  }
]);

const tableColumns = computed<DataTableColumns<Api.Metadata.MetaTableListItem>>(() => [
  {
    key: 'tableName',
    title: '表 / 视图名称',
    minWidth: 230,
    fixed: 'left',
    render: row => (
      <div class="min-w-0 flex items-start gap-8px">
        {row.objectType === 'MATERIALIZED_VIEW' ? (
          <IconCarbonView class="mt-2px shrink-0 text-15px text-cyan-600 dark:text-cyan-400" />
        ) : row.objectType === 'VIEW' ? (
          <IconCarbonView class="mt-2px shrink-0 text-15px text-purple-500" />
        ) : (
          <IconCarbonTableSplit class="mt-2px shrink-0 text-15px text-emerald-600 dark:text-emerald-400" />
        )}
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-6px">
            <NButton text type="primary" onClick={() => emit('drillTable', row.tableId)}>
              <span class="text-13px font-600 font-mono">{row.tableName}</span>
            </NButton>
            <NTag size="tiny" bordered={false} type="primary">
              v{row.versionLabel}
            </NTag>
            {row.objectType === 'VIEW' && (
              <NTag size="tiny" bordered={false} type="info">
                视图
              </NTag>
            )}
            {row.objectType === 'MATERIALIZED_VIEW' && (
              <NTag size="tiny" bordered={false} type="warning">
                物化视图
              </NTag>
            )}
            {(row.sourceCommentChanged === '1' || row.hasColCommentChanged) && (
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <NTag size="tiny" bordered={false} type="warning">
                      源注释已变
                    </NTag>
                  ),
                  default: () => '检测到源库表或列物理注释发生变化，进入表详情悬停注释可对比并一键同步'
                }}
              </NTooltip>
            )}
          </div>
        </div>
      </div>
    )
  },
  ...(!props.schemaId
    ? [
        {
          key: 'namespace',
          title: '所属库 / Schema',
          width: 155,
          ellipsis: { tooltip: true },
          render: (row: Api.Metadata.MetaTableListItem) => (
            <span class="text-12px font-mono opacity-80">
              {row.dbName}.{row.schemaName}
            </span>
          )
        }
      ]
    : []),
  {
    key: 'orgCategory',
    title: '数据组织分类',
    width: 146,
    render: row => (
      <OrgCategoryBadge
        size="xs"
        categoryId={row.effectiveOrgCatId}
        code={row.orgLayerCode}
        name={row.orgCategoryName}
        colorToken={row.orgColorToken}
        source={row.orgCatSource}
        sourceLabel={row.orgCatSourceLabel}
        showSource
      />
    )
  },
  {
    key: 'displayComment',
    title: '表注释',
    minWidth: 200,
    render: row => (
      <CommentInlineCell
        displayComment={row.displayComment || row.displayName || ''}
        sourceComment={row.sourceComment || ''}
        commentModified={Boolean(row.commentModified)}
        sourceCommentChanged={row.sourceCommentChanged}
        updatedByName={row.commentUpdatedByName || ''}
        updatedTime={row.commentUpdatedTime || ''}
        editable={false}
        placeholder="暂无注释"
      />
    )
  },
  {
    key: 'businessMeaning',
    title: '业务含义',
    minWidth: 180,
    ellipsis: { tooltip: true },
    render: row =>
      row.businessMeaning ? (
        <span class="text-12px">{row.businessMeaning}</span>
      ) : (
        <span class="explorer-muted text-12px">-</span>
      )
  },
  {
    key: 'columnCount',
    title: '列数',
    width: 68,
    align: 'right',
    render: row => <span class="tabular-nums">{row.columnCount ?? 0}</span>
  },
  {
    key: 'rowCount',
    title: '行数 / 日净增',
    width: 138,
    align: 'right',
    render: row => (
      <div class="tabular-nums">
        <div class="font-600">{formatCount(row.rowCount)}</div>
        <div
          class={[
            'text-11.5px',
            (row.latestRowDelta ?? 0) > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : (row.latestRowDelta ?? 0) < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'explorer-muted'
          ]}
        >
          日 {formatDelta(row.latestRowDelta)}
        </div>
      </div>
    )
  },
  {
    key: 'storageBytes',
    title: '存储容量',
    width: 102,
    align: 'right',
    render: row => <span class="tabular-nums">{formatBytes(row.storageBytes)}</span>
  },
  {
    key: 'latestAnomalyFlag',
    title: '数据波动',
    width: 92,
    align: 'center',
    render: row => <DictTag size="small" value={row.latestAnomalyFlag || 'NORMAL'} dictCode="meta_volume_anomaly" />
  },
  {
    key: 'lastSyncTime',
    title: '最近同步时间',
    width: 158,
    render: row => <span class="explorer-muted text-12px tabular-nums">{row.lastSyncTime || '-'}</span>
  },
  {
    key: 'operate',
    title: '操作',
    width: 84,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NButton text size="tiny" type="primary" onClick={() => emit('drillTable', row.tableId)}>
        详情 →
      </NButton>
    )
  }
]);

watch(
  () => [props.mode, props.dsId, props.dbId, props.schemaId, props.refreshTrigger],
  () => {
    pageNum.value = 1;
    loadData();
  },
  { immediate: true }
);
</script>

<template>
  <section class="explorer-panel flex-col-stretch gap-12px p-16px">
    <!-- 顶部检索、筛选与排序工具栏（防抖实时检索，去除冗余查询按钮） -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          :placeholder="
            mode === 'databases'
              ? '搜索数据库名称...'
              : mode === 'schemas'
                ? '搜索 Schema 名称...'
                : '搜索表名 / 表注释 / 业务含义...'
          "
          class="shrink-0 !w-260px"
          @input="handleKeywordInput"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        >
          <template #prefix>
            <icon-carbon-search class="explorer-muted text-13px" />
          </template>
        </NInput>
        <template v-if="mode === 'tables'">
          <NSelect
            v-model:value="objectType"
            size="small"
            clearable
            :options="objectTypeOptions"
            placeholder="对象类型"
            class="w-120px"
            @update:value="handleSearch"
          />
          <NSelect v-model:value="sortCombo" size="small" :options="sortOptions" class="w-156px" />
          <NCheckbox v-model:checked="onlyCommentChanged" @update:checked="handleSearch">仅看源注释已变</NCheckbox>
        </template>
        <NButton v-if="hasActiveFilters" size="small" quaternary @click="handleReset">重置</NButton>
      </div>

      <div class="flex items-center gap-8px text-12px">
        <span class="explorer-pill tabular-nums">
          共 {{ total }} {{ mode === 'databases' ? '个数据库' : mode === 'schemas' ? '个 Schema' : '张表 / 视图' }}
        </span>
        <NButton
          v-if="mode === 'tables' && schemaId && hasAuth('metadata:catalog:edit')"
          size="small"
          secondary
          @click="importModalVisible = true"
        >
          <template #icon>
            <icon-carbon-upload class="text-14px" />
          </template>
          批量导入注释
        </NButton>
      </div>
    </div>

    <!-- 全量分层实体表格（统一圆角轻框 + 斑马纹节奏） -->
    <div v-if="mode === 'databases'" class="explorer-table-wrap">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :single-line="false"
        :loading="loading"
        :columns="databaseColumns"
        :data="databases"
        :row-key="r => r.dbId"
        :scroll-x="960"
      />
    </div>

    <div v-else-if="mode === 'schemas'" class="explorer-table-wrap">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :single-line="false"
        :loading="loading"
        :columns="schemaColumns"
        :data="schemas"
        :row-key="r => r.schemaId"
        :scroll-x="960"
      />
    </div>

    <template v-else>
      <div class="explorer-table-wrap">
        <NDataTable
          size="small"
          striped
          :bordered="false"
          :single-line="false"
          :loading="loading"
          :columns="tableColumns"
          :data="tables"
          :row-key="r => r.tableId"
          :scroll-x="1180"
        />
      </div>
      <div class="flex flex-wrap items-center justify-between gap-8px pt-2px">
        <span class="explorer-muted text-12px tabular-nums">{{ pageRangeText }}</span>
        <NPagination
          v-model:page="pageNum"
          v-model:page-size="pageSize"
          :item-count="total"
          :page-sizes="[20, 50, 100]"
          show-size-picker
          size="small"
          @update:page="loadData"
          @update:page-size="
            () => {
              pageNum = 1;
              loadData();
            }
          "
        />
      </div>
    </template>

    <ColumnCommentImportModal
      v-if="mode === 'tables' && schemaId"
      v-model:visible="importModalVisible"
      scope="schema"
      :schema-id="schemaId"
      :target-name="schemaName"
      @imported="loadData"
    />
  </section>
</template>
