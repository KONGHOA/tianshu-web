<script setup lang="tsx">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NTag } from 'naive-ui';
import type { DataTableColumns, SelectRenderLabel } from 'naive-ui';
import {
  fetchGetTableDetail,
  fetchSearchCatalogTables,
  fetchTreeDatasources,
  fetchTriggerMetadataSync
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import DatasourceTypeIcon from '../components/datasource-type-icon.vue';
import HierarchyEntitiesPanel from './modules/hierarchy-entities-panel.vue';
import SyncScheduleTab from './modules/sync-schedule-tab.vue';
import TableClassificationTab from './modules/table-classification-tab.vue';
import TableColumnsTab from './modules/table-columns-tab.vue';
import TableOverviewTab from './modules/table-overview-tab.vue';
import TableProfileTab from './modules/table-profile-tab.vue';
import TableSampleTab from './modules/table-sample-tab.vue';
import TableVersionDiffTab from './modules/table-version-diff-tab.vue';
import VolumeOverviewPanel from './modules/volume-overview-panel.vue';

defineOptions({
  name: 'MetadataExplorer'
});

useDict('meta_connect_status');
useDict('meta_volume_anomaly');
useDict('meta_sync_status');
useDict('meta_sync_mode');
useDict('meta_change_type');
useDict('meta_ga_field_category');
useDict('meta_ga_sensitivity_category');
useDict('meta_ga_acquire_mode');
useDict('meta_profile_status');
useDict('meta_named_entity_type');
useDict('meta_entity_category');
useDict('meta_cls_match_mode');
useDict('meta_cls_review_status');
useDict('meta_mask_strategy');

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();

type ViewLevel = 'ROOT' | 'DATASOURCE' | 'DATABASE' | 'SCHEMA' | 'TABLE';

interface HierarchyContext {
  dsId?: CommonType.IdType | null;
  dsName?: string;
  dsType?: string;
  dsSummary?: string;
  dbId?: CommonType.IdType | null;
  dbName?: string;
  schemaId?: CommonType.IdType | null;
  schemaName?: string;
  tableId?: CommonType.IdType | null;
  tableName?: string;
}

const dsLoading = ref(false);
const datasourceList = ref<Api.Metadata.CatalogTreeNode[]>([]);
const viewLevel = ref<ViewLevel>('ROOT');
const ctx = ref<HierarchyContext>({});

const dsTab = ref<'databases' | 'tables' | 'volume' | 'schedule'>('databases');
const dbTab = ref<'schemas' | 'tables' | 'volume' | 'schedule'>('schemas');
const schemaTab = ref<'tables' | 'volume' | 'schedule'>('tables');
const tableTab = ref<'overview' | 'columns' | 'profile' | 'classification' | 'sample' | 'versions' | 'schedule'>(
  'overview'
);

const tableLoading = ref(false);
const syncing = ref(false);
const tableDetail = ref<Api.Metadata.MetaTableDetail | null>(null);
const refreshTick = ref(0);

// 顶栏全局快搜状态
const quickKeyword = ref('');
const quickSearching = ref(false);
const quickResults = ref<Api.Metadata.CatalogTreeNode[]>([]);
const searchPopoverShow = ref(false);

const activeDsId = computed<CommonType.IdType | null>(() => {
  if (tableDetail.value) return tableDetail.value.dsId;
  return ctx.value.dsId || null;
});

const activeDsIdStr = computed<string | null>(() => (activeDsId.value ? String(activeDsId.value) : null));

const activeDsType = computed(() => {
  if (tableDetail.value?.dsType) return tableDetail.value.dsType;
  return ctx.value.dsType || 'postgresql';
});

const colCommentChangedCount = computed(
  () => (tableDetail.value?.columns || []).filter(c => c.sourceCommentChanged === '1').length
);

const dsSelectOptions = computed(() =>
  datasourceList.value.map(ds => ({
    label: ds.label,
    value: String(ds.id),
    dsType: ds.dsType || 'postgresql',
    childCount: ds.childCount ?? 0
  }))
);

const renderDsSelectLabel: SelectRenderLabel = option =>
  h('div', { class: 'flex items-center justify-between gap-8px w-full' }, [
    h('div', { class: 'flex items-center gap-6px min-w-0' }, [
      h(DatasourceTypeIcon, { type: String(option.dsType || 'postgresql'), size: 18 }),
      h('span', { class: 'truncate text-13px font-500' }, String(option.label || ''))
    ]),
    h('span', { class: 'text-11px text-slate-400 tabular-nums shrink-0' }, `${option.childCount ?? 0} 表`)
  ]);

async function loadDatasources(initFromRoute = false) {
  dsLoading.value = true;
  try {
    const { data, error } = await fetchTreeDatasources();
    if (!error && data) {
      datasourceList.value = data;
      if (initFromRoute) {
        const queryDsId = route.query.dsId ? String(route.query.dsId) : '';
        const hit = queryDsId ? data.find(d => String(d.id) === queryDsId) : data[0];
        if (hit) {
          enterDatasource(hit);
        } else {
          viewLevel.value = 'ROOT';
        }
      }
    }
  } finally {
    dsLoading.value = false;
  }
}

function enterRoot() {
  viewLevel.value = 'ROOT';
  tableDetail.value = null;
  ctx.value = {};
}

function enterDatasource(ds: Api.Metadata.CatalogTreeNode) {
  viewLevel.value = 'DATASOURCE';
  tableDetail.value = null;
  ctx.value = {
    dsId: ds.id,
    dsName: ds.label,
    dsType: ds.dsType || 'postgresql',
    dsSummary: ds.subLabel || ''
  };
  dsTab.value = 'databases';
}

function handleSwitchDatasource(dsIdVal: string | null) {
  if (!dsIdVal) {
    enterRoot();
    return;
  }
  const hit = datasourceList.value.find(d => String(d.id) === dsIdVal);
  if (hit) {
    enterDatasource(hit);
  }
}

function handleDrillDatabase(db: Api.Metadata.MetaDatabaseItem) {
  viewLevel.value = 'DATABASE';
  tableDetail.value = null;
  ctx.value = {
    ...ctx.value,
    dsId: db.dsId,
    dbId: db.dbId,
    dbName: db.dbName,
    schemaId: null,
    schemaName: '',
    tableId: null,
    tableName: ''
  };
  dbTab.value = 'schemas';
}

function handleDrillSchema(schema: Api.Metadata.MetaSchemaItem) {
  viewLevel.value = 'SCHEMA';
  tableDetail.value = null;
  ctx.value = {
    ...ctx.value,
    dsId: schema.dsId,
    dbId: schema.dbId,
    dbName: schema.dbName || ctx.value.dbName,
    schemaId: schema.schemaId,
    schemaName: schema.schemaName,
    tableId: null,
    tableName: ''
  };
  schemaTab.value = 'tables';
}

async function loadTableDetail(tableId: CommonType.IdType) {
  tableLoading.value = true;
  try {
    const { data, error } = await fetchGetTableDetail(tableId);
    if (!error && data) {
      tableDetail.value = data;
      ctx.value = {
        dsId: data.dsId,
        dsName: data.dsName,
        dsType: data.dsType,
        dbId: data.dbId,
        dbName: data.dbName,
        schemaId: data.schemaId,
        schemaName: data.schemaName,
        tableId: data.tableId,
        tableName: data.tableName
      };
    }
  } finally {
    tableLoading.value = false;
  }
}

async function handleDrillTable(tableId: CommonType.IdType) {
  viewLevel.value = 'TABLE';
  tableTab.value = 'overview';
  searchPopoverShow.value = false;
  await loadTableDetail(tableId);
}

function jumpToDatasource() {
  if (!activeDsId.value) return;
  const hit = datasourceList.value.find(d => String(d.id) === String(activeDsId.value));
  if (hit) {
    enterDatasource(hit);
    return;
  }
  viewLevel.value = 'DATASOURCE';
  tableDetail.value = null;
  ctx.value = {
    dsId: activeDsId.value,
    dsName: ctx.value.dsName,
    dsType: activeDsType.value
  };
  dsTab.value = 'databases';
}

function jumpToDatabase() {
  if (!activeDsId.value || !ctx.value.dbId) return;
  viewLevel.value = 'DATABASE';
  tableDetail.value = null;
  ctx.value = {
    ...ctx.value,
    schemaId: null,
    schemaName: '',
    tableId: null,
    tableName: ''
  };
  dbTab.value = 'schemas';
}

function jumpToSchema() {
  if (!activeDsId.value || !ctx.value.dbId || !ctx.value.schemaId) return;
  viewLevel.value = 'SCHEMA';
  tableDetail.value = null;
  ctx.value = {
    ...ctx.value,
    tableId: null,
    tableName: ''
  };
  schemaTab.value = 'tables';
}

async function handleQuickSearch() {
  const kw = quickKeyword.value.trim();
  if (!kw) {
    quickResults.value = [];
    searchPopoverShow.value = false;
    return;
  }
  quickSearching.value = true;
  searchPopoverShow.value = true;
  try {
    const { data, error } = await fetchSearchCatalogTables(kw, activeDsId.value);
    if (!error && data) {
      quickResults.value = data;
    }
  } finally {
    quickSearching.value = false;
  }
}

async function handleQuickSync(dsId: CommonType.IdType, dsName?: string) {
  syncing.value = true;
  try {
    const { data, error } = await fetchTriggerMetadataSync({
      dsId,
      syncMode: 'FULL',
      collectStats: true,
      async: true
    });
    if (!error && data) {
      window.$message?.success(`已触发 [${dsName || dsId}] 元数据全量同步与日数据量快采`);
      if (viewLevel.value === 'DATASOURCE') dsTab.value = 'schedule';
      else if (viewLevel.value === 'DATABASE') dbTab.value = 'schedule';
      else if (viewLevel.value === 'SCHEMA') schemaTab.value = 'schedule';
      setTimeout(() => {
        loadDatasources(false);
        refreshTick.value += 1;
      }, 2500);
    }
  } finally {
    syncing.value = false;
  }
}

async function handleSyncCurrentTable() {
  if (!tableDetail.value) return;
  syncing.value = true;
  try {
    const { error } = await fetchTriggerMetadataSync({
      dsId: tableDetail.value.dsId,
      syncMode: 'TABLE_SCOPED',
      schemaName: tableDetail.value.schemaName,
      tableName: tableDetail.value.tableName,
      collectStats: true,
      async: false
    });
    if (!error) {
      window.$message?.success(`表「${tableDetail.value.tableName}」已同步刷新完成`);
      await loadTableDetail(tableDetail.value.tableId);
      refreshTick.value += 1;
    }
  } finally {
    syncing.value = false;
  }
}

function handleAfterSynced() {
  loadDatasources(false);
  refreshTick.value += 1;
  if (tableDetail.value) {
    loadTableDetail(tableDetail.value.tableId);
  }
}

const rootDsColumns = computed<DataTableColumns<Api.Metadata.CatalogTreeNode>>(() => [
  {
    key: 'label',
    title: '数据源名称',
    minWidth: 240,
    render: row => (
      <div class="flex items-center gap-10px">
        <DatasourceTypeIcon type={row.dsType || 'postgresql'} size={34} />
        <div class="min-w-0">
          <NButton text type="primary" onClick={() => enterDatasource(row)}>
            <span class="text-14px font-600">{row.label}</span>
          </NButton>
          {row.subLabel && <div class="truncate text-11px text-slate-400 font-mono">{row.subLabel}</div>}
        </div>
      </div>
    )
  },
  {
    key: 'dsType',
    title: '数据源类型',
    width: 130,
    render: row => <NTag size="small" bordered={false} type="primary">{row.dsType || '-'}</NTag>
  },
  {
    key: 'connectStatus',
    title: '连通状态',
    width: 110,
    align: 'center',
    render: row => <DictTag size="small" value={row.connectStatus || '0'} dictCode="meta_connect_status" />
  },
  {
    key: 'childCount',
    title: '已纳管活跃表数',
    width: 140,
    align: 'right',
    render: row => <span class="font-700 tabular-nums">{row.childCount ?? 0}</span>
  },
  {
    key: 'operate',
    title: '操作',
    width: 180,
    align: 'center',
    fixed: 'right',
    render: row => (
      <div class="flex items-center justify-center gap-12px">
        <NButton text size="tiny" type="primary" onClick={() => enterDatasource(row)}>
          浏览元数据 →
        </NButton>
        {hasAuth('metadata:sync:execute') && (
          <NButton text size="tiny" type="info" onClick={() => handleQuickSync(row.id, row.label)}>
            立即同步
          </NButton>
        )}
      </div>
    )
  }
]);

watch(
  () => route.query.dsId,
  newDsId => {
    if (newDsId) {
      const hit = datasourceList.value.find(d => String(d.id) === String(newDsId));
      if (hit) enterDatasource(hit);
    }
  }
);

onMounted(() => {
  loadDatasources(true);
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 顶部全宽导航栏：数据源切换 + 全局表快搜 + OpenMetadata 式可点击分层面包屑 -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-10px">
          <NSelect
            :value="activeDsIdStr"
            size="small"
            clearable
            filterable
            :loading="dsLoading"
            :options="dsSelectOptions"
            :render-label="renderDsSelectLabel"
            placeholder="切换数据源（清空看全部）"
            class="w-260px"
            @update:value="handleSwitchDatasource"
          />

          <NPopover
            v-model:show="searchPopoverShow"
            trigger="manual"
            placement="bottom-start"
            :width="420"
            @clickoutside="searchPopoverShow = false"
          >
            <template #trigger>
              <NInput
                v-model:value="quickKeyword"
                size="small"
                clearable
                placeholder="全局快搜表名 / 中文名 / 注释（回车）..."
                class="w-280px"
                @keyup.enter="handleQuickSearch"
                @clear="
                  () => {
                    quickResults = [];
                    searchPopoverShow = false;
                  }
                "
              >
                <template #suffix>
                  <NButton text size="tiny" type="primary" :loading="quickSearching" @click="handleQuickSearch">
                    搜表
                  </NButton>
                </template>
              </NInput>
            </template>

            <NSpin :show="quickSearching">
              <div class="max-h-340px overflow-y-auto">
                <NEmpty
                  v-if="!quickSearching && quickResults.length === 0"
                  description="未匹配到相关表资产"
                  class="py-20px"
                />
                <div v-else class="flex flex-col gap-6px">
                  <div
                    v-for="item in quickResults"
                    :key="item.key"
                    class="cursor-pointer rd-6px border border-slate-200/70 px-10px py-8px transition-colors hover:border-primary/60 hover:bg-primary/5 dark:border-white/10"
                    @click="handleDrillTable(item.id)"
                  >
                    <div class="flex items-center justify-between gap-6px">
                      <span class="truncate text-13px font-600 font-mono">{{ item.label }}</span>
                      <NTag size="tiny" :bordered="false" type="primary">v{{ item.versionLabel }}</NTag>
                    </div>
                    <div v-if="item.subLabel" class="mt-2px truncate text-11px text-slate-500">
                      {{ item.subLabel }}
                    </div>
                    <div class="mt-2px truncate text-10px text-slate-400 font-mono">{{ item.fqn }}</div>
                  </div>
                </div>
              </div>
            </NSpin>
          </NPopover>
        </div>

        <div class="flex items-center gap-8px">
          <NButton size="small" quaternary @click="router.push('/metadata/datasource')">数据源中心</NButton>
          <NButton
            v-if="viewLevel === 'TABLE' && tableDetail"
            size="small"
            @click="loadTableDetail(tableDetail.tableId)"
          >
            刷新
          </NButton>
          <NButton
            v-if="viewLevel === 'TABLE' && tableDetail && hasAuth('metadata:sync:execute')"
            size="small"
            type="primary"
            :loading="syncing"
            @click="handleSyncCurrentTable"
          >
            同步此表
          </NButton>
          <NButton
            v-else-if="activeDsId && hasAuth('metadata:sync:execute')"
            size="small"
            type="primary"
            :loading="syncing"
            @click="handleQuickSync(activeDsId, ctx.dsName)"
          >
            立即同步并采集日数据量
          </NButton>
        </div>
      </div>

      <!-- 底部整行：可点击分层实体头部与面包屑 -->
      <div
        class="flex flex-wrap items-center justify-between gap-10px border-t border-slate-100 pt-10px dark:border-white/8"
      >
        <div class="min-w-0 flex items-center gap-12px">
          <DatasourceTypeIcon v-if="viewLevel !== 'ROOT'" :type="activeDsType" :size="38" />
          <div class="min-w-0">
            <NBreadcrumb class="text-12px">
              <NBreadcrumbItem @click="enterRoot">全部数据源</NBreadcrumbItem>
              <NBreadcrumbItem v-if="ctx.dsId" @click="jumpToDatasource">{{ ctx.dsName }}</NBreadcrumbItem>
              <NBreadcrumbItem v-if="ctx.dbId" @click="jumpToDatabase">{{ ctx.dbName }}</NBreadcrumbItem>
              <NBreadcrumbItem v-if="ctx.schemaId" @click="jumpToSchema">{{ ctx.schemaName }}</NBreadcrumbItem>
              <NBreadcrumbItem v-if="viewLevel === 'TABLE' && tableDetail">{{ tableDetail.tableName }}</NBreadcrumbItem>
            </NBreadcrumb>

            <div class="mt-4px flex flex-wrap items-center gap-8px">
              <template v-if="viewLevel === 'ROOT'">
                <span class="text-16px font-700">全部数据源元数据资产</span>
                <NTag size="small" :bordered="false" type="primary">{{ datasourceList.length }} 个数据源</NTag>
              </template>
              <template v-else-if="viewLevel === 'TABLE' && tableDetail">
                <span class="text-16px font-700 font-mono">{{ tableDetail.tableName }}</span>
                <span v-if="tableDetail.displayName" class="text-13px text-slate-500 dark:text-slate-400">
                  ({{ tableDetail.displayName }})
                </span>
                <NTag size="small" :bordered="false" type="primary">v{{ tableDetail.versionLabel }}</NTag>
                <NTag size="small" :bordered="false" type="info">{{ tableDetail.objectType }}</NTag>
              </template>
              <template v-else>
                <span class="text-16px font-700">
                  {{ viewLevel === 'DATASOURCE' ? ctx.dsName : viewLevel === 'DATABASE' ? ctx.dbName : ctx.schemaName }}
                </span>
                <NTag size="small" :bordered="false" type="primary">
                  {{ viewLevel === 'DATASOURCE' ? '数据源服务' : viewLevel === 'DATABASE' ? '数据库' : 'Schema 模式' }}
                </NTag>
                <span v-if="ctx.dsSummary && viewLevel === 'DATASOURCE'" class="text-12px text-slate-400 font-mono">
                  {{ ctx.dsSummary }}
                </span>
              </template>
            </div>
          </div>
        </div>
      </div>
    </NCard>

    <!-- Level 0: 全部数据源总览列表 -->
    <NCard v-if="viewLevel === 'ROOT'" size="small" :bordered="false" class="card-wrapper">
      <NEmpty
        v-if="!dsLoading && datasourceList.length === 0"
        description="暂未接入任何数据源，请先前往数据源中心新建接入"
        class="py-80px"
      >
        <template #extra>
          <NButton size="small" type="primary" @click="router.push('/metadata/datasource')">前往数据源中心</NButton>
        </template>
      </NEmpty>
      <NDataTable
        v-else
        size="small"
        :loading="dsLoading"
        :columns="rootDsColumns"
        :data="datasourceList"
        :row-key="r => r.id"
        :scroll-x="860"
      />
    </NCard>

    <!-- Level 4: 表详情完整 6 大治理页签 -->
    <NSpin v-else-if="viewLevel === 'TABLE'" :show="tableLoading">
      <NTabs v-if="tableDetail" v-model:value="tableTab" type="line" animated>
        <NTabPane name="overview" tab="概览与每日数据量">
          <TableOverviewTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId)" />
        </NTabPane>
        <NTabPane name="columns">
          <template #tab>
            <div class="flex items-center gap-6px">
              <span>字段字典双轨治理 ({{ tableDetail.columns.length }})</span>
              <NTag v-if="colCommentChangedCount > 0" size="tiny" :bordered="false" type="warning">
                {{ colCommentChangedCount }} 注释已变
              </NTag>
            </div>
          </template>
          <TableColumnsTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId)" />
        </NTabPane>
        <NTabPane name="profile" tab="数据探查画像">
          <TableProfileTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId)" />
        </NTabPane>
        <NTabPane name="classification" tab="实体识别与 231 分级">
          <TableClassificationTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId)" />
        </NTabPane>
        <NTabPane v-if="hasAuth('metadata:sample:preview')" name="sample" tab="脱敏样例预览">
          <TableSampleTab :table-detail="tableDetail" />
        </NTabPane>
        <NTabPane name="versions" tab="版本历史与结构 Diff">
          <TableVersionDiffTab :table-id="tableDetail.tableId" />
        </NTabPane>
        <NTabPane name="schedule" tab="同步调度与流水">
          <SyncScheduleTab :ds-id="tableDetail.dsId" @synced="handleAfterSynced" />
        </NTabPane>
      </NTabs>
    </NSpin>

    <!-- Level 1: 数据源级（数据库列表 + 全部表与视图 + 整库每日数据量态势 + 同步调度） -->
    <NTabs v-else-if="viewLevel === 'DATASOURCE' && activeDsId" v-model:value="dsTab" type="line" animated>
      <NTabPane name="databases" tab="数据库列表">
        <HierarchyEntitiesPanel
          mode="databases"
          :ds-id="activeDsId"
          :refresh-trigger="refreshTick"
          @drill-database="handleDrillDatabase"
        />
      </NTabPane>
      <NTabPane name="tables" tab="全部表与视图">
        <HierarchyEntitiesPanel
          mode="tables"
          :ds-id="activeDsId"
          :refresh-trigger="refreshTick"
          @drill-table="handleDrillTable"
        />
      </NTabPane>
      <NTabPane name="volume" tab="整库每日数据量态势">
        <VolumeOverviewPanel
          :ds-id="activeDsId"
          :refresh-trigger="refreshTick"
          @drill-table="handleDrillTable"
          @trigger-sync="handleQuickSync(activeDsId, ctx.dsName)"
        />
      </NTabPane>
      <NTabPane name="schedule" tab="定时同步调度与流水">
        <SyncScheduleTab :ds-id="activeDsId" @synced="handleAfterSynced" />
      </NTabPane>
    </NTabs>

    <!-- Level 2: 数据库级（Schema 列表 + 库内全部表 + 每日数据量态势 + 同步调度） -->
    <NTabs v-else-if="viewLevel === 'DATABASE' && activeDsId && ctx.dbId" v-model:value="dbTab" type="line" animated>
      <NTabPane name="schemas" tab="Schema 列表">
        <HierarchyEntitiesPanel
          mode="schemas"
          :ds-id="activeDsId"
          :db-id="ctx.dbId"
          :refresh-trigger="refreshTick"
          @drill-schema="handleDrillSchema"
        />
      </NTabPane>
      <NTabPane name="tables" tab="库内全部表与视图">
        <HierarchyEntitiesPanel
          mode="tables"
          :ds-id="activeDsId"
          :db-id="ctx.dbId"
          :refresh-trigger="refreshTick"
          @drill-table="handleDrillTable"
        />
      </NTabPane>
      <NTabPane name="volume" tab="整库每日数据量态势">
        <VolumeOverviewPanel
          :ds-id="activeDsId"
          :db-id="ctx.dbId"
          :db-name="ctx.dbName || ''"
          :refresh-trigger="refreshTick"
          @drill-table="handleDrillTable"
          @trigger-sync="handleQuickSync(activeDsId, ctx.dsName)"
        />
      </NTabPane>
      <NTabPane name="schedule" tab="定时同步调度与流水">
        <SyncScheduleTab :ds-id="activeDsId" @synced="handleAfterSynced" />
      </NTabPane>
    </NTabs>

    <!-- Level 3: Schema 级（全部表与视图 + 每日数据量态势 + 同步调度） -->
    <NTabs
      v-else-if="viewLevel === 'SCHEMA' && activeDsId && ctx.schemaId"
      v-model:value="schemaTab"
      type="line"
      animated
    >
      <NTabPane name="tables" tab="表与视图列表">
        <HierarchyEntitiesPanel
          mode="tables"
          :ds-id="activeDsId"
          :db-id="ctx.dbId"
          :schema-id="ctx.schemaId"
          :refresh-trigger="refreshTick"
          @drill-table="handleDrillTable"
        />
      </NTabPane>
      <NTabPane name="volume" tab="整库每日数据量态势">
        <VolumeOverviewPanel
          :ds-id="activeDsId"
          :db-id="ctx.dbId"
          :db-name="ctx.dbName || ''"
          :refresh-trigger="refreshTick"
          @drill-table="handleDrillTable"
          @trigger-sync="handleQuickSync(activeDsId, ctx.dsName)"
        />
      </NTabPane>
      <NTabPane name="schedule" tab="定时同步调度与流水">
        <SyncScheduleTab :ds-id="activeDsId" @synced="handleAfterSynced" />
      </NTabPane>
    </NTabs>
  </div>
</template>
