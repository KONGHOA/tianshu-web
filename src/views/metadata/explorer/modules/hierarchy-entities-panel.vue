<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NButton, NSelect, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns, SelectOption } from 'naive-ui';
import IconCarbonDataBase from '~icons/carbon/data-base';
import IconCarbonFolder from '~icons/carbon/folder';
import IconCarbonTableSplit from '~icons/carbon/table-split';
import IconCarbonView from '~icons/carbon/view';
import { fetchCatalogDatabases, fetchCatalogSchemas, fetchCatalogTables } from '@/service/api/metadata';
import { fetchUpdateSchemaOrgLayer } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatBytes, formatCount, formatDelta } from '../utils';
import ColumnCommentImportModal from './column-comment-import-modal.vue';
import CommentInlineCell from './comment-inline-cell.vue';

defineOptions({ name: 'HierarchyEntitiesPanel' });

interface Props {
  mode: 'databases' | 'schemas' | 'tables';
  dsId: CommonType.IdType;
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
const { options: orgLayerDictOptions } = useDict('gov_org_layer');

const canEditOrgLayer = computed(() => hasAuth('governance:lineage:edit') || hasAuth('metadata:catalog:edit'));
const savingSchemaLayerId = ref<string | null>(null);

const orgLayerOptions = computed<SelectOption[]>(() =>
  orgLayerDictOptions.value.length > 0
    ? orgLayerDictOptions.value
    : [
        { label: '来源业务库', value: 'SOURCE' },
        { label: '贴源 ODS', value: 'ODS' },
        { label: '01 原始库(240)', value: 'ORIGINAL_240' },
        { label: '02 资源库(241)', value: 'RESOURCE_241' },
        { label: '03 主题库(242)', value: 'TOPIC_242' },
        { label: '04 知识库', value: 'KNOWLEDGE_04' },
        { label: '05 业务/专题库', value: 'BUSINESS_05' },
        { label: '06 要素索引库(243)', value: 'INDEX_243' }
      ]
);

async function handleSchemaLayerChange(row: Api.Metadata.MetaSchemaItem, val: string | null) {
  const nextCode = val || '';
  savingSchemaLayerId.value = String(row.schemaId);
  try {
    const { data, error } = await fetchUpdateSchemaOrgLayer(row.schemaId, nextCode);
    if (!error) {
      row.orgLayerCode = nextCode;
      const count = data?.affectedTables ?? row.tableCount + row.viewCount;
      if (nextCode) {
        const hit = orgLayerOptions.value.find(o => o.value === nextCode);
        window.$message?.success(
          `已将 Schema「${row.schemaName}」标注为「${hit?.label || nextCode}」，库内 ${count} 张表及后续新增表将自动继承`
        );
      } else {
        window.$message?.success(`已清除 Schema「${row.schemaName}」库层标注，恢复按命名规则自动推断`);
      }
    }
  } finally {
    savingSchemaLayerId.value = null;
  }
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
  { label: '物理表 (TABLE)', value: 'TABLE' },
  { label: '视图 (VIEW)', value: 'VIEW' },
  { label: '物化视图 (MATERIALIZED_VIEW)', value: 'MATERIALIZED_VIEW' }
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

function handleSearch() {
  pageNum.value = 1;
  loadData();
}

function handleReset() {
  keyword.value = '';
  objectType.value = null;
  onlyCommentChanged.value = false;
  sortBy.value = 'tableName';
  sortOrder.value = 'asc';
  pageNum.value = 1;
  loadData();
}

const databaseColumns = computed<DataTableColumns<Api.Metadata.MetaDatabaseItem>>(() => [
  {
    key: 'dbName',
    title: '数据库名称',
    minWidth: 200,
    render: row => (
      <div class="flex items-center gap-8px">
        <IconCarbonDataBase class="shrink-0 text-16px text-blue-500" />
        <NButton text type="primary" onClick={() => emit('drillDatabase', row)}>
          <span class="text-13px font-600">{row.dbName}</span>
        </NButton>
        {row.isDefault === '1' && (
          <NTag size="tiny" bordered={false} type="info">
            默认逻辑库
          </NTag>
        )}
      </div>
    )
  },
  {
    key: 'displayComment',
    title: '业务 / 物理说明',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => row.displayComment || <span class="text-slate-400">暂无说明</span>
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
        {row.viewCount > 0 && <span class="ml-4px text-11px text-slate-400">/ {row.viewCount} 视图</span>}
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
    render: row => <span class="text-12px text-slate-500 font-mono">{row.dbName}</span>
  },
  {
    key: 'orgLayerCode',
    title: '公安六库层级',
    width: 172,
    render: row =>
      canEditOrgLayer.value ? (
        <NSelect
          size="tiny"
          clearable
          value={row.orgLayerCode || null}
          loading={savingSchemaLayerId.value === String(row.schemaId)}
          options={orgLayerOptions.value}
          placeholder="跟随自动推断"
          onUpdateValue={(val: string | null) => handleSchemaLayerChange(row, val)}
        />
      ) : row.orgLayerCode ? (
        <DictTag size="small" value={row.orgLayerCode} dictCode="gov_org_layer" />
      ) : (
        <span class="text-12px text-slate-400">自动推断</span>
      )
  },
  {
    key: 'displayComment',
    title: '业务 / 物理说明',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => row.displayComment || <span class="text-slate-400">暂无说明</span>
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
                VIEW
              </NTag>
            )}
            {row.objectType === 'MATERIALIZED_VIEW' && (
              <NTag size="tiny" bordered={false} type="warning">
                MV · 物化视图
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
        <span class="text-12px text-slate-400">-</span>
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
            'text-11px',
            (row.latestRowDelta ?? 0) > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : (row.latestRowDelta ?? 0) < 0
                ? 'text-rose-500'
                : 'text-slate-400'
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
    render: row => <span class="text-12px text-slate-500">{row.lastSyncTime || '-'}</span>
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
  <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-12px">
    <!-- 顶部检索、筛选与排序工具栏 -->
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
          @keyup.enter="handleSearch"
        />
        <template v-if="mode === 'tables'">
          <NSelect
            v-model:value="objectType"
            size="small"
            clearable
            :options="objectTypeOptions"
            placeholder="对象类型"
            class="w-135px"
            @update:value="handleSearch"
          />
          <NSelect v-model:value="sortCombo" size="small" :options="sortOptions" class="w-160px" />
          <NCheckbox v-model:checked="onlyCommentChanged" @update:checked="handleSearch">仅看源注释已变</NCheckbox>
        </template>
        <NButton size="small" type="primary" ghost @click="handleSearch">查询</NButton>
        <NButton size="small" @click="handleReset">重置</NButton>
      </div>

      <div class="flex items-center gap-8px text-12px text-slate-500 dark:text-slate-400">
        <NTag size="small" :bordered="false" type="primary">
          共 {{ total }} {{ mode === 'databases' ? '个数据库' : mode === 'schemas' ? '个 Schema' : '张表 / 视图' }}
        </NTag>
        <NButton
          v-if="mode === 'tables' && schemaId && hasAuth('metadata:catalog:edit')"
          size="small"
          type="primary"
          ghost
          @click="importModalVisible = true"
        >
          <template #icon>
            <icon-carbon-upload class="text-14px" />
          </template>
          批量导入注释
        </NButton>
      </div>
    </div>

    <!-- 全量分层实体表格 -->
    <NDataTable
      v-if="mode === 'databases'"
      size="small"
      :loading="loading"
      :columns="databaseColumns"
      :data="databases"
      :row-key="r => r.dbId"
      :scroll-x="960"
    />

    <NDataTable
      v-else-if="mode === 'schemas'"
      size="small"
      :loading="loading"
      :columns="schemaColumns"
      :data="schemas"
      :row-key="r => r.schemaId"
      :scroll-x="960"
    />

    <template v-else>
      <NDataTable
        size="small"
        :loading="loading"
        :columns="tableColumns"
        :data="tables"
        :row-key="r => r.tableId"
        :scroll-x="1180"
      />
      <div class="flex items-center justify-between pt-4px">
        <span class="text-12px text-slate-400">
          支持全量分页浏览当前层级全部物理表与视图，点击表名查看字段结构、数据画像与数据预览
        </span>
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
  </NCard>
</template>
