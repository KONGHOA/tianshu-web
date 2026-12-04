<script setup lang="ts">
import { computed, onActivated, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  fetchCatalogDatabases,
  fetchCatalogSchemas,
  fetchGetTableDetail,
  fetchSearchCatalogTables,
  fetchTreeDatasources,
  fetchTriggerMetadataSync
} from '@/service/api/metadata';
import { fetchUpdateSchemaOrgLayer } from '@/service/api/governance';
import { useTabStore } from '@/store/modules/tab';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DatasourceTypeIcon from '../components/datasource-type-icon.vue';
import HierarchyEntitiesPanel from './modules/hierarchy-entities-panel.vue';
import SyncScheduleDrawer from './modules/sync-schedule-drawer.vue';
import TableColumnsTab from './modules/table-columns-tab.vue';
import TableDdlTab from './modules/table-ddl-tab.vue';
import TableLineageTab from './modules/table-lineage-tab.vue';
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
useDict('meta_profile_status');
const { options: orgLayerDictOptions } = useDict('gov_org_layer');
useDict('gov_lineage_source');
useDict('gov_lineage_transform');
useDict('gov_lineage_risk_type');

const route = useRoute();
const router = useRouter();
const tabStore = useTabStore();
const { hasAuth } = useAuth();

type ViewLevel = 'DATASOURCE' | 'DATABASE' | 'SCHEMA' | 'TABLE';

interface HierarchyContext {
  dsId?: CommonType.IdType | null;
  dsName?: string;
  dsType?: string;
  dsSummary?: string;
  dbId?: CommonType.IdType | null;
  dbName?: string;
  schemaId?: CommonType.IdType | null;
  schemaName?: string;
  schemaOrgLayerCode?: string;
  tableId?: CommonType.IdType | null;
  tableName?: string;
}

const EXPLORER_PATH = '/metadata/explorer';

const initializing = ref(true);
const dsLoading = ref(false);
const datasourceList = ref<Api.Metadata.CatalogTreeNode[]>([]);
const viewLevel = ref<ViewLevel>('DATASOURCE');
const ctx = ref<HierarchyContext>({});

const dsTab = ref<'databases' | 'tables' | 'volume'>('databases');
const dbTab = ref<'schemas' | 'tables' | 'volume'>('schemas');
const schemaTab = ref<'tables' | 'volume'>('tables');
const tableTab = ref<'overview' | 'columns' | 'ddl' | 'lineage' | 'profile' | 'sample' | 'versions'>('overview');
const syncDrawerVisible = ref(false);

const tableLoading = ref(false);
const syncing = ref(false);
const syncMenuShow = ref(false);
const savingSchemaLayer = ref(false);
const tableDetail = ref<Api.Metadata.MetaTableDetail | null>(null);
const refreshTick = ref(0);

const canEditOrgLayer = computed(() => hasAuth('governance:lineage:edit') || hasAuth('metadata:catalog:edit'));
const schemaOrgLayerOptions = computed(() =>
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

async function handleHeaderSchemaLayerChange(val: string | null) {
  if (!ctx.value.schemaId) return;
  const nextCode = val || '';
  savingSchemaLayer.value = true;
  try {
    const { data, error } = await fetchUpdateSchemaOrgLayer(ctx.value.schemaId, nextCode);
    if (!error) {
      ctx.value = {
        ...ctx.value,
        schemaOrgLayerCode: nextCode
      };
      const count = data?.affectedTables ?? 0;
      if (nextCode) {
        const hit = schemaOrgLayerOptions.value.find(o => o.value === nextCode);
        window.$message?.success(
          `已将 Schema「${ctx.value.schemaName}」标注为「${hit?.label || nextCode}」，库内 ${count} 张表及后续新增表将自动继承`
        );
      } else {
        window.$message?.success(`已清除 Schema「${ctx.value.schemaName}」库层标注，恢复按命名规则自动推断`);
      }
    }
  } finally {
    savingSchemaLayer.value = false;
  }
}

// 顶栏数据源平级快捷切换状态（不可清空，始终保持绑定某个数据源）
const dsSwitcherShow = ref(false);
const dsFilterKeyword = ref('');

// 顶栏当前数据源表快搜状态
const quickKeyword = ref('');
const quickSearching = ref(false);
const quickResults = ref<Api.Metadata.CatalogTreeNode[]>([]);
const searchPopoverShow = ref(false);

let internalRouteSync = false;
let redirectingToCenter = false;
let lastHydratedFullPath = '';

const activeDsId = computed<CommonType.IdType | null>(() => {
  if (tableDetail.value) return tableDetail.value.dsId;
  return ctx.value.dsId || null;
});

const activeDsIdStr = computed<string | null>(() => (activeDsId.value ? String(activeDsId.value) : null));

const activeDsType = computed(() => {
  if (tableDetail.value?.dsType) return tableDetail.value.dsType;
  return ctx.value.dsType || 'postgresql';
});

const activeDsName = computed(() => tableDetail.value?.dsName || ctx.value.dsName || '');

const activeDsDisabled = computed(() => findDatasourceNode(activeDsId.value)?.status === 'OFFLINE');

const colCommentChangedCount = computed(
  () => (tableDetail.value?.columns || []).filter(c => c.sourceCommentChanged === '1').length
);

const filteredDatasourceList = computed(() => {
  const kw = dsFilterKeyword.value.trim().toLowerCase();
  if (!kw) return datasourceList.value;
  return datasourceList.value.filter(
    ds =>
      ds.label.toLowerCase().includes(kw) ||
      (ds.subLabel || '').toLowerCase().includes(kw) ||
      (ds.dsType || '').toLowerCase().includes(kw)
  );
});

function normalizeQueryId(val: unknown): string {
  if (Array.isArray(val)) {
    return val[0] ? String(val[0]).trim() : '';
  }
  return val ? String(val).trim() : '';
}

function findDatasourceNode(dsId: CommonType.IdType | string | null | undefined) {
  if (!dsId) return undefined;
  const target = String(dsId);
  return datasourceList.value.find(d => String(d.id) === target);
}

function syncExplorerTabMeta(dsName?: string) {
  if (route.name !== 'metadata_explorer') return;
  const labelName = dsName || activeDsName.value;
  if (labelName) {
    tabStore.setTabLabel(`${labelName} · 元数据`, EXPLORER_PATH);
  }
  const tab = tabStore.tabs.find(t => t.id === EXPLORER_PATH);
  if (tab) {
    tab.fullPath = route.fullPath;
  }
}

async function syncRouteQuery(next: {
  dsId: CommonType.IdType;
  dbId?: CommonType.IdType | null;
  schemaId?: CommonType.IdType | null;
  tableId?: CommonType.IdType | null;
}) {
  if (route.name !== 'metadata_explorer') return;

  const query: Record<string, string> = {
    dsId: String(next.dsId)
  };
  if (next.dbId) query.dbId = String(next.dbId);
  if (next.schemaId) query.schemaId = String(next.schemaId);
  if (next.tableId) query.tableId = String(next.tableId);

  const same =
    normalizeQueryId(route.query.dsId) === (query.dsId || '') &&
    normalizeQueryId(route.query.dbId) === (query.dbId || '') &&
    normalizeQueryId(route.query.schemaId) === (query.schemaId || '') &&
    normalizeQueryId(route.query.tableId) === (query.tableId || '');

  if (!same) {
    internalRouteSync = true;
    try {
      await router.replace({ path: EXPLORER_PATH, query });
    } finally {
      internalRouteSync = false;
    }
  }

  lastHydratedFullPath = route.fullPath;
  syncExplorerTabMeta(ctx.value.dsName);
}

async function redirectMissingDatasource(reason: string) {
  if (redirectingToCenter) return;
  redirectingToCenter = true;
  try {
    window.$message?.warning(reason);
    await router.replace('/metadata/datasource');
    await tabStore.removeTabByRouteName('metadata_explorer');
  } finally {
    redirectingToCenter = false;
  }
}

async function loadDatasources() {
  dsLoading.value = true;
  try {
    const { data, error } = await fetchTreeDatasources();
    if (!error && data) {
      datasourceList.value = data;
    }
  } finally {
    dsLoading.value = false;
  }
}

function applyDatasourceContext(ds: Api.Metadata.CatalogTreeNode, resetTab = true) {
  viewLevel.value = 'DATASOURCE';
  tableDetail.value = null;
  ctx.value = {
    dsId: ds.id,
    dsName: ds.label,
    dsType: ds.dsType || 'postgresql',
    dsSummary: ds.subLabel || ''
  };
  if (resetTab) {
    dsTab.value = 'databases';
  }
}

async function enterDatasource(ds: Api.Metadata.CatalogTreeNode, updateUrl = true) {
  applyDatasourceContext(ds, true);
  quickKeyword.value = '';
  quickResults.value = [];
  searchPopoverShow.value = false;
  if (updateUrl) {
    await syncRouteQuery({ dsId: ds.id });
  } else {
    lastHydratedFullPath = route.fullPath;
    syncExplorerTabMeta(ds.label);
  }
}

async function handleSwitchDatasource(ds: Api.Metadata.CatalogTreeNode) {
  dsSwitcherShow.value = false;
  dsFilterKeyword.value = '';
  if (String(ds.id) === activeDsIdStr.value && viewLevel.value === 'DATASOURCE') {
    return;
  }
  await enterDatasource(ds, true);
}

function handleBackToDatasourceCenter() {
  router.push('/metadata/datasource');
}

function handleGoDatasourceCenterFromPopover() {
  dsSwitcherShow.value = false;
  dsFilterKeyword.value = '';
  router.push('/metadata/datasource');
}

async function handleDrillDatabase(db: Api.Metadata.MetaDatabaseItem) {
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
  await syncRouteQuery({ dsId: db.dsId, dbId: db.dbId });
}

async function handleDrillSchema(schema: Api.Metadata.MetaSchemaItem) {
  viewLevel.value = 'SCHEMA';
  tableDetail.value = null;
  ctx.value = {
    ...ctx.value,
    dsId: schema.dsId,
    dbId: schema.dbId,
    dbName: schema.dbName || ctx.value.dbName,
    schemaId: schema.schemaId,
    schemaName: schema.schemaName,
    schemaOrgLayerCode: schema.orgLayerCode || '',
    tableId: null,
    tableName: ''
  };
  schemaTab.value = 'tables';
  await syncRouteQuery({
    dsId: schema.dsId,
    dbId: schema.dbId,
    schemaId: schema.schemaId
  });
}

async function loadTableDetail(
  tableId: CommonType.IdType,
  syncUrl = false
): Promise<Api.Metadata.MetaTableDetail | null> {
  tableLoading.value = true;
  try {
    const { data, error } = await fetchGetTableDetail(tableId);
    if (!error && data) {
      const dsNode = findDatasourceNode(data.dsId);
      tableDetail.value = data;
      ctx.value = {
        dsId: data.dsId,
        dsName: data.dsName || dsNode?.label,
        dsType: data.dsType || dsNode?.dsType,
        dsSummary: dsNode?.subLabel || ctx.value.dsSummary || '',
        dbId: data.dbId,
        dbName: data.dbName,
        schemaId: data.schemaId,
        schemaName: data.schemaName,
        schemaOrgLayerCode: data.schemaOrgLayerCode || '',
        tableId: data.tableId,
        tableName: data.tableName
      };
      if (syncUrl) {
        await syncRouteQuery({
          dsId: data.dsId,
          dbId: data.dbId,
          schemaId: data.schemaId,
          tableId: data.tableId
        });
      } else {
        lastHydratedFullPath = route.fullPath;
        syncExplorerTabMeta(ctx.value.dsName);
      }
      return data;
    }
    return null;
  } finally {
    tableLoading.value = false;
  }
}

async function handleDrillTable(tableId: CommonType.IdType) {
  viewLevel.value = 'TABLE';
  tableTab.value = 'overview';
  searchPopoverShow.value = false;
  await loadTableDetail(tableId, true);
}

async function jumpToDatasource() {
  if (!activeDsId.value) return;
  const hit = findDatasourceNode(activeDsId.value);
  if (hit) {
    await enterDatasource(hit, true);
    return;
  }
  viewLevel.value = 'DATASOURCE';
  tableDetail.value = null;
  ctx.value = {
    dsId: activeDsId.value,
    dsName: ctx.value.dsName,
    dsType: activeDsType.value,
    dsSummary: ctx.value.dsSummary || ''
  };
  dsTab.value = 'databases';
  await syncRouteQuery({ dsId: activeDsId.value });
}

async function jumpToDatabase() {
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
  await syncRouteQuery({ dsId: activeDsId.value, dbId: ctx.value.dbId });
}

async function jumpToSchema() {
  if (!activeDsId.value || !ctx.value.dbId || !ctx.value.schemaId) return;
  viewLevel.value = 'SCHEMA';
  tableDetail.value = null;
  ctx.value = {
    ...ctx.value,
    tableId: null,
    tableName: ''
  };
  schemaTab.value = 'tables';
  await syncRouteQuery({
    dsId: activeDsId.value,
    dbId: ctx.value.dbId,
    schemaId: ctx.value.schemaId
  });
}

async function hydrateFromRoute(force = false) {
  if (route.name !== 'metadata_explorer') return;

  const queryDsId = normalizeQueryId(route.query.dsId);
  const queryDbId = normalizeQueryId(route.query.dbId);
  const querySchemaId = normalizeQueryId(route.query.schemaId);
  const queryTableId = normalizeQueryId(route.query.tableId);

  if (!queryDsId) {
    await redirectMissingDatasource('请先从数据源中心选择要浏览的数据源');
    return;
  }

  if (!force && lastHydratedFullPath === route.fullPath && activeDsIdStr.value === queryDsId) {
    syncExplorerTabMeta();
    return;
  }

  initializing.value = true;
  try {
    if (datasourceList.value.length === 0 || !findDatasourceNode(queryDsId)) {
      await loadDatasources();
    }

    const dsHit = findDatasourceNode(queryDsId);
    if (!dsHit) {
      await redirectMissingDatasource(
        `数据源(ID: ${queryDsId})不存在、已停用或已被删除移入回收站，已返回数据源中心（可在「回收站」中查看或还原）`
      );
      return;
    }

    // 优先还原表级
    if (queryTableId) {
      viewLevel.value = 'TABLE';
      const queryTab = normalizeQueryId(route.query.tab);
      if (['overview', 'columns', 'ddl', 'lineage', 'profile', 'sample', 'versions'].includes(queryTab)) {
        tableTab.value = queryTab as typeof tableTab.value;
      }
      tableDetail.value = null;
      ctx.value = {
        dsId: dsHit.id,
        dsName: dsHit.label,
        dsType: dsHit.dsType || 'postgresql',
        dsSummary: dsHit.subLabel || ''
      };
      const detail = await loadTableDetail(queryTableId, false);
      if (detail) {
        if (String(detail.dsId) !== queryDsId) {
          await syncRouteQuery({
            dsId: detail.dsId,
            dbId: detail.dbId,
            schemaId: detail.schemaId,
            tableId: detail.tableId
          });
        }
        return;
      }
      await enterDatasource(dsHit, true);
      return;
    }

    // 其次还原 Schema 级
    if (querySchemaId) {
      applyDatasourceContext(dsHit, false);
      const { data, error } = await fetchCatalogSchemas({
        dsId: dsHit.id,
        dbId: queryDbId || null
      });
      const schemaHit = !error && data ? data.find(s => String(s.schemaId) === querySchemaId) : undefined;
      if (schemaHit) {
        viewLevel.value = 'SCHEMA';
        ctx.value = {
          ...ctx.value,
          dbId: schemaHit.dbId,
          dbName: schemaHit.dbName,
          schemaId: schemaHit.schemaId,
          schemaName: schemaHit.schemaName,
          schemaOrgLayerCode: schemaHit.orgLayerCode || ''
        };
        schemaTab.value = 'tables';
        lastHydratedFullPath = route.fullPath;
        syncExplorerTabMeta(dsHit.label);
        return;
      }
    }

    // 再次还原数据库级
    if (queryDbId) {
      applyDatasourceContext(dsHit, false);
      const { data, error } = await fetchCatalogDatabases(dsHit.id);
      const dbHit = !error && data ? data.find(d => String(d.dbId) === queryDbId) : undefined;
      if (dbHit) {
        viewLevel.value = 'DATABASE';
        ctx.value = {
          ...ctx.value,
          dbId: dbHit.dbId,
          dbName: dbHit.dbName
        };
        dbTab.value = 'schemas';
        lastHydratedFullPath = route.fullPath;
        syncExplorerTabMeta(dsHit.label);
        return;
      }
    }

    // 默认落到绑定的数据源根级
    await enterDatasource(dsHit, Boolean(queryDbId || querySchemaId || queryTableId));
  } finally {
    initializing.value = false;
  }
}

async function handleQuickSearch() {
  const kw = quickKeyword.value.trim();
  if (!kw || !activeDsId.value) {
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

interface QuickSyncOptions {
  dsId: CommonType.IdType;
  dsName?: string;
  syncMode?: Api.Metadata.SyncMode;
  collectStats?: boolean;
  dbName?: string;
  schemaName?: string;
  actionDesc?: string;
}

async function handleQuickSync(opts: QuickSyncOptions) {
  syncMenuShow.value = false;
  if (activeDsDisabled.value) {
    window.$message?.warning(
      `数据源「${opts.dsName || activeDsName.value}」已停用，请先前往数据源中心启用后再执行同步`
    );
    return;
  }
  syncing.value = true;
  const syncMode = opts.syncMode || 'NEW_TABLES_ONLY';
  const collectStats = opts.collectStats ?? false;
  try {
    const { data, error } = await fetchTriggerMetadataSync({
      dsId: opts.dsId,
      syncMode,
      collectStats,
      dbName: opts.dbName || undefined,
      schemaName: opts.schemaName || undefined,
      async: true
    });
    if (!error && data) {
      const targetLabel = [opts.dsName || String(opts.dsId), opts.dbName, opts.schemaName].filter(Boolean).join(' / ');
      const desc =
        opts.actionDesc ||
        (syncMode === 'NEW_TABLES_ONLY'
          ? collectStats
            ? '仅新增表同步与日数据量快采'
            : '仅新增表极速同步'
          : collectStats
            ? '全量同步与日数据量快采'
            : '全量同步');
      window.$message?.success(`已触发 [${targetLabel}] ${desc}`);
      syncDrawerVisible.value = true;
      setTimeout(() => {
        loadDatasources();
        refreshTick.value += 1;
      }, 2500);
    }
  } finally {
    syncing.value = false;
  }
}

async function handleDirectQuickSync() {
  if (!activeDsId.value) return;
  if (viewLevel.value === 'SCHEMA' && ctx.value.schemaName) {
    await handleQuickSync({
      dsId: activeDsId.value,
      dsName: activeDsName.value,
      syncMode: 'NEW_TABLES_ONLY',
      collectStats: false,
      dbName: ctx.value.dbName,
      schemaName: ctx.value.schemaName,
      actionDesc: '当前 Schema 仅新增表极速同步'
    });
    return;
  }
  if (viewLevel.value === 'DATABASE' && ctx.value.dbName) {
    await handleQuickSync({
      dsId: activeDsId.value,
      dsName: activeDsName.value,
      syncMode: 'NEW_TABLES_ONLY',
      collectStats: false,
      dbName: ctx.value.dbName,
      actionDesc: '当前库仅新增表极速同步'
    });
    return;
  }
  const isEmptyDs = (findDatasourceNode(activeDsId.value)?.childCount ?? 0) === 0;
  await handleQuickSync({
    dsId: activeDsId.value,
    dsName: activeDsName.value,
    syncMode: isEmptyDs ? 'FULL' : 'NEW_TABLES_ONLY',
    collectStats: isEmptyDs,
    actionDesc: isEmptyDs ? '首次全量同步与日数据量快采' : '仅新增表极速同步'
  });
}

async function handleSyncCurrentTable() {
  if (!tableDetail.value) return;
  if (activeDsDisabled.value) {
    window.$message?.warning(`数据源「${activeDsName.value}」已停用，请先前往数据源中心启用后再执行同步`);
    return;
  }
  syncing.value = true;
  try {
    const { error } = await fetchTriggerMetadataSync({
      dsId: tableDetail.value.dsId,
      syncMode: 'TABLE_SCOPED',
      dbName: tableDetail.value.dbName,
      schemaName: tableDetail.value.schemaName,
      tableName: tableDetail.value.tableName,
      collectStats: true,
      async: false
    });
    if (!error) {
      window.$message?.success(`表「${tableDetail.value.tableName}」已同步刷新完成`);
      await loadTableDetail(tableDetail.value.tableId, false);
      refreshTick.value += 1;
    }
  } finally {
    syncing.value = false;
  }
}

function handleAfterSynced() {
  loadDatasources();
  refreshTick.value += 1;
  if (tableDetail.value) {
    loadTableDetail(tableDetail.value.tableId, false);
  }
}

watch(
  () => route.fullPath,
  () => {
    if (route.name === 'metadata_explorer' && !internalRouteSync) {
      hydrateFromRoute();
    }
  }
);

onMounted(() => {
  hydrateFromRoute(true);
});

onActivated(() => {
  hydrateFromRoute(false);
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 单卡片上下文顶栏：返回数据源中心 | 合并式可点击面包屑（含不可清空平级数据源切换） | 库内快搜与同步操作 -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="!px-14px !py-10px">
      <!-- 主行：左侧返回 + 身份路径，右侧检索 + 操作 -->
      <div class="min-h-32px flex flex-wrap items-center justify-between gap-x-12px gap-y-8px">
        <!-- 左侧：返回 + 分隔线 + 合并面包屑 -->
        <div class="min-w-0 flex flex-1 items-center gap-6px">
          <NTooltip trigger="hover">
            <template #trigger>
              <NButton
                size="small"
                quaternary
                circle
                class="shrink-0"
                aria-label="返回数据源中心"
                @click="handleBackToDatasourceCenter"
              >
                <template #icon>
                  <icon-carbon-arrow-left class="text-16px" />
                </template>
              </NButton>
            </template>
            返回数据源中心
          </NTooltip>

          <NDivider vertical class="shrink-0 !mx-2px" />

          <div class="min-w-0 flex flex-wrap items-center gap-4px">
            <!-- 锚点 1：已绑定数据源（深层点击名称回数据源根级；右侧 ▾ 始终可平级切库且不可清空） -->
            <button
              v-if="viewLevel !== 'DATASOURCE' && activeDsId"
              type="button"
              class="inline-flex max-w-220px cursor-pointer items-center gap-6px rd-6px border-0 bg-transparent px-4px py-2px text-13px text-slate-600 font-500 transition-colors hover:bg-slate-100 hover:text-primary dark:text-slate-300 dark:hover:bg-white/8"
              @click="jumpToDatasource"
            >
              <DatasourceTypeIcon :type="activeDsType" :size="20" class="shrink-0" />
              <span class="truncate">{{ activeDsName }}</span>
            </button>

            <NPopover
              v-model:show="dsSwitcherShow"
              trigger="click"
              placement="bottom-start"
              :width="310"
              @update:show="
                show => {
                  if (!show) dsFilterKeyword = '';
                }
              "
            >
              <template #trigger>
                <button
                  v-if="viewLevel === 'DATASOURCE'"
                  type="button"
                  class="inline-flex max-w-280px cursor-pointer items-center gap-6px rd-6px border-0 bg-transparent px-6px py-3px text-15px text-slate-800 font-700 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/8"
                  title="点击切换已接入数据源"
                >
                  <DatasourceTypeIcon :type="activeDsType" :size="22" class="shrink-0" />
                  <span class="truncate">{{ activeDsName || '加载中...' }}</span>
                  <icon-carbon-chevron-down class="shrink-0 text-14px text-slate-400" />
                </button>
                <button
                  v-else
                  type="button"
                  class="inline-flex cursor-pointer items-center justify-center rd-4px border-0 bg-transparent p-3px text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                  title="切换其他数据源"
                  aria-label="切换其他数据源"
                >
                  <icon-carbon-chevron-down class="text-13px" />
                </button>
              </template>

              <div class="flex flex-col gap-8px">
                <NInput v-model:value="dsFilterKeyword" size="small" clearable placeholder="筛选数据源名称 / 地址...">
                  <template #prefix>
                    <icon-carbon-search class="text-13px text-slate-400" />
                  </template>
                </NInput>

                <NSpin :show="dsLoading">
                  <div class="max-h-260px flex flex-col gap-4px overflow-y-auto">
                    <NEmpty
                      v-if="!dsLoading && filteredDatasourceList.length === 0"
                      description="无匹配数据源"
                      size="small"
                      class="py-16px"
                    />
                    <div
                      v-for="ds in filteredDatasourceList"
                      :key="String(ds.id)"
                      class="flex cursor-pointer items-center justify-between gap-8px rd-6px px-8px py-6px transition-colors"
                      :class="
                        String(ds.id) === activeDsIdStr
                          ? 'bg-primary/10 text-primary'
                          : 'hover:bg-slate-100 dark:hover:bg-white/8'
                      "
                      @click="handleSwitchDatasource(ds)"
                    >
                      <div class="min-w-0 flex items-center gap-8px">
                        <DatasourceTypeIcon :type="ds.dsType || 'postgresql'" :size="22" class="shrink-0" />
                        <div class="min-w-0">
                          <div class="truncate text-13px font-600">{{ ds.label }}</div>
                          <div v-if="ds.subLabel" class="truncate text-11px text-slate-400 font-mono">
                            {{ ds.subLabel }}
                          </div>
                        </div>
                      </div>
                      <div class="flex shrink-0 items-center gap-6px">
                        <NTag v-if="ds.status === 'OFFLINE'" size="tiny" :bordered="false" type="warning">停用</NTag>
                        <span class="text-11px text-slate-400 tabular-nums">{{ ds.childCount ?? 0 }} 表</span>
                        <icon-carbon-checkmark v-if="String(ds.id) === activeDsIdStr" class="text-14px text-primary" />
                      </div>
                    </div>
                  </div>
                </NSpin>

                <div class="border-t border-slate-100 pt-6px text-right dark:border-white/8">
                  <NButton text size="tiny" type="primary" @click="handleGoDatasourceCenterFromPopover">
                    前往数据源中心管理 →
                  </NButton>
                </div>
              </div>
            </NPopover>

            <!-- 数据源停用状态徽标 -->
            <NTag v-if="activeDsDisabled" size="tiny" :bordered="false" type="warning" class="ml-2px shrink-0">
              已停用
            </NTag>

            <!-- Level 1 轻元信息：连接摘要 -->
            <span
              v-if="viewLevel === 'DATASOURCE' && ctx.dsSummary"
              class="ml-4px hidden max-w-260px truncate text-12px text-slate-400 font-mono xl:inline-block"
              :title="ctx.dsSummary"
            >
              {{ ctx.dsSummary }}
            </span>

            <!-- 锚点 2：数据库 -->
            <template v-if="ctx.dbId">
              <span class="select-none px-2px text-slate-300 dark:text-slate-600">/</span>
              <template v-if="viewLevel === 'DATABASE'">
                <span class="max-w-220px truncate text-15px text-slate-800 font-700 dark:text-slate-100">
                  {{ ctx.dbName }}
                </span>
                <NTag size="tiny" :bordered="false" type="primary" class="ml-4px shrink-0">数据库</NTag>
              </template>
              <button
                v-else
                type="button"
                class="max-w-180px cursor-pointer truncate rd-4px border-0 bg-transparent px-4px py-2px text-13px text-slate-600 transition-colors hover:bg-slate-100 hover:text-primary dark:text-slate-300 dark:hover:bg-white/8"
                @click="jumpToDatabase"
              >
                {{ ctx.dbName }}
              </button>
            </template>

            <!-- 锚点 3：Schema -->
            <template v-if="ctx.schemaId">
              <span class="select-none px-2px text-slate-300 dark:text-slate-600">/</span>
              <template v-if="viewLevel === 'SCHEMA'">
                <span class="max-w-220px truncate text-15px text-slate-800 font-700 dark:text-slate-100">
                  {{ ctx.schemaName }}
                </span>
                <NTag size="tiny" :bordered="false" type="info" class="ml-4px shrink-0">Schema</NTag>
                <NTooltip v-if="ctx.schemaId" trigger="hover">
                  <template #trigger>
                    <NSelect
                      :value="ctx.schemaOrgLayerCode || null"
                      size="tiny"
                      clearable
                      :disabled="!canEditOrgLayer"
                      :loading="savingSchemaLayer"
                      :options="schemaOrgLayerOptions"
                      placeholder="整库标注六库层级..."
                      class="ml-6px shrink-0 !w-152px"
                      @update:value="handleHeaderSchemaLayerChange"
                    />
                  </template>
                  按整个 Schema 标注公安六库层级：库内全部表与后续新增表自动继承（表级可单独覆写）
                </NTooltip>
              </template>
              <button
                v-else
                type="button"
                class="max-w-180px cursor-pointer truncate rd-4px border-0 bg-transparent px-4px py-2px text-13px text-slate-600 transition-colors hover:bg-slate-100 hover:text-primary dark:text-slate-300 dark:hover:bg-white/8"
                @click="jumpToSchema"
              >
                {{ ctx.schemaName }}
              </button>
            </template>

            <!-- 锚点 4：表（末级加粗等宽展示 + 轻量化对象类型与可点击版本号，与库/Schema 级保持单行一致） -->
            <template v-if="viewLevel === 'TABLE' && tableDetail">
              <span class="select-none px-2px text-slate-300 dark:text-slate-600">/</span>
              <span
                class="max-w-320px truncate text-15px text-slate-900 font-700 font-mono dark:text-slate-50"
                :title="tableDetail.tableName"
              >
                {{ tableDetail.tableName }}
              </span>
              <NTag
                size="tiny"
                :bordered="false"
                :type="tableDetail.objectType === 'MATERIALIZED_VIEW' ? 'warning' : 'info'"
                class="ml-4px shrink-0"
              >
                {{ tableDetail.objectType === 'MATERIALIZED_VIEW' ? '物化视图 (MV)' : tableDetail.objectType }}
              </NTag>
              <NTooltip trigger="hover">
                <template #trigger>
                  <NTag
                    size="tiny"
                    :bordered="false"
                    type="primary"
                    class="shrink-0 cursor-pointer"
                    @click="tableTab = 'versions'"
                  >
                    v{{ tableDetail.versionLabel }}
                  </NTag>
                </template>
                查看结构变更历史
              </NTooltip>
            </template>
          </div>
        </div>

        <!-- 右侧：当前数据源表快搜 + 同步调度 + 同步主操作 -->
        <div class="flex shrink-0 items-center gap-8px">
          <NPopover
            v-model:show="searchPopoverShow"
            trigger="manual"
            placement="bottom-end"
            :width="420"
            @clickoutside="searchPopoverShow = false"
          >
            <template #trigger>
              <NInput
                v-model:value="quickKeyword"
                size="small"
                clearable
                placeholder="当前库搜表名 / 注释..."
                class="shrink-0 !w-220px"
                @keyup.enter="handleQuickSearch"
                @clear="
                  () => {
                    quickResults = [];
                    searchPopoverShow = false;
                  }
                "
              >
                <template #prefix>
                  <icon-carbon-search class="text-14px text-slate-400" />
                </template>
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
                  description="当前数据源下未匹配到相关表资产"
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

          <NButton v-if="activeDsId" size="small" secondary @click="syncDrawerVisible = true">
            <template #icon>
              <icon-carbon-time class="text-14px" />
            </template>
            同步调度
          </NButton>

          <NButton
            v-if="viewLevel === 'TABLE' && tableDetail"
            size="small"
            type="success"
            secondary
            @click="
              router.push({
                path: '/integration/jobs',
                query: {
                  action: 'create',
                  sourceDsId: String(tableDetail.dsId),
                  sourceTableId: String(tableDetail.tableId),
                  sourceTableName: tableDetail.schemaName
                    ? `${tableDetail.schemaName}.${tableDetail.tableName}`
                    : tableDetail.tableName,
                  jobName: `${tableDetail.tableName} 贴源接入`
                }
              })
            "
          >
            一键配置贴源接入
          </NButton>

          <NTooltip v-if="viewLevel === 'TABLE' && tableDetail" trigger="hover">
            <template #trigger>
              <NButton
                size="small"
                secondary
                aria-label="刷新表详情"
                @click="loadTableDetail(tableDetail.tableId, false)"
              >
                <template #icon>
                  <icon-carbon-reset class="text-14px" />
                </template>
              </NButton>
            </template>
            刷新表详情
          </NTooltip>

          <NTooltip
            v-if="viewLevel === 'TABLE' && tableDetail && hasAuth('metadata:sync:execute')"
            trigger="hover"
            :disabled="!activeDsDisabled"
          >
            <template #trigger>
              <NButton
                size="small"
                type="primary"
                :disabled="activeDsDisabled"
                :loading="syncing"
                @click="handleSyncCurrentTable"
              >
                <template #icon>
                  <icon-carbon-renew class="text-14px" />
                </template>
                同步此表
              </NButton>
            </template>
            数据源已停用，请先前往数据源中心启用后再执行同步
          </NTooltip>

          <NTooltip v-else-if="activeDsId && hasAuth('metadata:sync:execute') && activeDsDisabled" trigger="hover">
            <template #trigger>
              <NButton size="small" type="primary" disabled>
                <template #icon>
                  <icon-carbon-renew class="text-14px" />
                </template>
                立即同步
              </NButton>
            </template>
            数据源已停用，请先前往数据源中心启用后再执行同步
          </NTooltip>

          <NButtonGroup v-else-if="activeDsId && hasAuth('metadata:sync:execute')" size="small">
            <NButton size="small" type="primary" :loading="syncing" @click="handleDirectQuickSync">
              <template #icon>
                <icon-carbon-renew class="text-14px" />
              </template>
              立即同步
            </NButton>
            <NPopover
              v-model:show="syncMenuShow"
              trigger="click"
              placement="bottom-end"
              :width="320"
              content-class="!p-6px"
            >
              <template #trigger>
                <NButton
                  size="small"
                  type="primary"
                  :disabled="syncing"
                  aria-label="选择同步策略"
                  title="选择同步策略（仅新增表 / 全量 / 采集数据量）"
                  class="!px-6px"
                >
                  <icon-carbon-chevron-down class="text-13px opacity-90" />
                </NButton>
              </template>

              <div class="flex flex-col gap-2px">
                <!-- 当前数据库 / Schema 局部作用域快捷项 -->
                <template v-if="(viewLevel === 'DATABASE' && ctx.dbName) || (viewLevel === 'SCHEMA' && ctx.schemaName)">
                  <div class="px-8px pb-2px pt-4px text-11px text-slate-400 font-600">
                    {{ viewLevel === 'SCHEMA' ? `当前 Schema（${ctx.schemaName}）` : `当前数据库（${ctx.dbName}）` }}
                  </div>

                  <button
                    type="button"
                    class="flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
                    @click="
                      handleQuickSync({
                        dsId: activeDsId,
                        dsName: activeDsName,
                        syncMode: 'NEW_TABLES_ONLY',
                        collectStats: false,
                        dbName: ctx.dbName,
                        schemaName: viewLevel === 'SCHEMA' ? ctx.schemaName : undefined,
                        actionDesc: viewLevel === 'SCHEMA' ? '当前 Schema 仅新增表极速同步' : '当前库仅新增表极速同步'
                      })
                    "
                  >
                    <icon-carbon-flash class="mt-2px shrink-0 text-15px text-emerald-500" />
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-6px">
                        <span class="text-13px text-slate-800 font-600 dark:text-slate-100">
                          仅同步当前{{ viewLevel === 'SCHEMA' ? ' Schema ' : '库' }}新增表
                        </span>
                        <NTag size="tiny" :bordered="false" type="success">极速</NTag>
                      </div>
                      <div class="mt-2px text-11px text-slate-400 leading-snug">
                        仅扫描本范围新增表，跳过存量老表与统计
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    class="flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
                    @click="
                      handleQuickSync({
                        dsId: activeDsId,
                        dsName: activeDsName,
                        syncMode: 'FULL',
                        collectStats: false,
                        dbName: ctx.dbName,
                        schemaName: viewLevel === 'SCHEMA' ? ctx.schemaName : undefined,
                        actionDesc: viewLevel === 'SCHEMA' ? '当前 Schema 全量同步' : '当前库全量同步'
                      })
                    "
                  >
                    <icon-carbon-renew class="mt-2px shrink-0 text-15px text-primary" />
                    <div class="min-w-0 flex-1">
                      <div class="text-13px text-slate-800 font-600 dark:text-slate-100">
                        全量同步当前{{ viewLevel === 'SCHEMA' ? ' Schema' : '库' }}
                      </div>
                      <div class="mt-2px text-11px text-slate-400 leading-snug">
                        对比本范围结构变更与下线，不波及外围库/Schema
                      </div>
                    </div>
                  </button>

                  <div class="my-4px border-t border-slate-100 dark:border-white/8" />
                </template>

                <!-- 整数据源同步选项 -->
                <div class="px-8px pb-2px pt-4px text-11px text-slate-400 font-600">整数据源</div>

                <button
                  type="button"
                  class="flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
                  @click="
                    handleQuickSync({
                      dsId: activeDsId,
                      dsName: activeDsName,
                      syncMode: 'NEW_TABLES_ONLY',
                      collectStats: false,
                      actionDesc: '仅新增表极速同步（跳过存量表与统计）'
                    })
                  "
                >
                  <icon-carbon-flash class="mt-2px shrink-0 text-15px text-emerald-500" />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-6px">
                      <span class="text-13px text-slate-800 font-600 dark:text-slate-100">仅同步新增表（极速）</span>
                      <NTag size="tiny" :bordered="false" type="success">推荐</NTag>
                    </div>
                    <div class="mt-2px text-11px text-slate-400 leading-snug">
                      跳过存量老表拉列与统计，适合 Hive / 大库秒级拉新表
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  class="flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
                  @click="
                    handleQuickSync({
                      dsId: activeDsId,
                      dsName: activeDsName,
                      syncMode: 'NEW_TABLES_ONLY',
                      collectStats: true,
                      actionDesc: '仅新增表同步与日数据量快采'
                    })
                  "
                >
                  <icon-carbon-chart-line class="mt-2px shrink-0 text-15px text-blue-500" />
                  <div class="min-w-0 flex-1">
                    <div class="text-13px text-slate-800 font-600 dark:text-slate-100">仅同步新增表 + 采集数据量</div>
                    <div class="mt-2px text-11px text-slate-400 leading-snug">
                      仅拉取新表结构，同时刷新全库每日行数与容量趋势
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  class="flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
                  @click="
                    handleQuickSync({
                      dsId: activeDsId,
                      dsName: activeDsName,
                      syncMode: 'FULL',
                      collectStats: true,
                      actionDesc: '全量同步与日数据量快采'
                    })
                  "
                >
                  <icon-carbon-renew class="mt-2px shrink-0 text-15px text-slate-500 dark:text-slate-300" />
                  <div class="min-w-0 flex-1">
                    <div class="text-13px text-slate-800 font-600 dark:text-slate-100">全量同步 + 采集数据量</div>
                    <div class="mt-2px text-11px text-slate-400 leading-snug">
                      全库结构对比、下线检测与日数据量采集（大库耗时较长）
                    </div>
                  </div>
                </button>
              </div>
            </NPopover>
          </NButtonGroup>
        </div>
      </div>
    </NCard>

    <!-- 停用数据源只读提示横幅 -->
    <NAlert v-if="activeDsDisabled && activeDsId" type="warning" :bordered="false" class="rd-8px">
      <div class="flex flex-wrap items-center justify-between gap-8px text-12.5px">
        <span>
          当前数据源「{{ activeDsName }}」已停用，仅支持只读浏览已同步的历史元数据；手动同步与定时采集已自动禁用。
        </span>
        <NButton size="tiny" type="warning" secondary @click="handleBackToDatasourceCenter">前往数据源中心启用</NButton>
      </div>
    </NAlert>

    <!-- 内容区：初始化或实体切换时统一加载态 -->
    <NSpin v-if="initializing && !activeDsId" show class="py-120px" />

    <!-- Level 4: 表详情 7 大核心页签 -->
    <NSpin v-else-if="viewLevel === 'TABLE'" :show="tableLoading">
      <NTabs v-if="tableDetail" v-model:value="tableTab" type="line" animated>
        <NTabPane name="overview" tab="表概览">
          <TableOverviewTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId, false)" />
        </NTabPane>
        <NTabPane name="columns">
          <template #tab>
            <div class="flex items-center gap-6px">
              <span>字段结构 ({{ tableDetail.columns.length }})</span>
              <NTag v-if="colCommentChangedCount > 0" size="tiny" :bordered="false" type="warning">
                {{ colCommentChangedCount }} 源已变
              </NTag>
            </div>
          </template>
          <TableColumnsTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId, false)" />
        </NTabPane>
        <NTabPane name="ddl" tab="DDL 语句">
          <TableDdlTab :table-detail="tableDetail" />
        </NTabPane>
        <NTabPane v-if="hasAuth('governance:lineage:view')" name="lineage" tab="数据血缘">
          <TableLineageTab
            :table-detail="tableDetail"
            @drill-table="handleDrillTable"
            @updated="loadTableDetail(tableDetail.tableId, false)"
          />
        </NTabPane>
        <NTabPane name="profile" tab="数据画像">
          <TableProfileTab :table-detail="tableDetail" @updated="loadTableDetail(tableDetail.tableId, false)" />
        </NTabPane>
        <NTabPane v-if="hasAuth('metadata:sample:preview')" name="sample" tab="数据预览">
          <TableSampleTab :table-detail="tableDetail" />
        </NTabPane>
        <NTabPane name="versions" tab="变更历史">
          <TableVersionDiffTab :table-id="tableDetail.tableId" />
        </NTabPane>
      </NTabs>
    </NSpin>

    <!-- Level 1: 数据源级（数据库列表 + 全部表与视图 + 整库每日数据量态势） -->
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
          @trigger-sync="
            handleQuickSync({
              dsId: activeDsId,
              dsName: activeDsName,
              syncMode: 'FULL',
              collectStats: true
            })
          "
        />
      </NTabPane>
    </NTabs>

    <!-- Level 2: 数据库级（Schema 列表 + 库内全部表 + 每日数据量态势） -->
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
          @trigger-sync="
            handleQuickSync({
              dsId: activeDsId,
              dsName: activeDsName,
              syncMode: 'FULL',
              collectStats: true
            })
          "
        />
      </NTabPane>
    </NTabs>

    <!-- Level 3: Schema 级（全部表与视图 + 每日数据量态势） -->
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
          :schema-name="ctx.schemaName"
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
          @trigger-sync="
            handleQuickSync({
              dsId: activeDsId,
              dsName: activeDsName,
              syncMode: 'FULL',
              collectStats: true
            })
          "
        />
      </NTabPane>
    </NTabs>

    <!-- 全局右侧抽屉：数据源同步调度与执行流水 -->
    <SyncScheduleDrawer
      v-model:show="syncDrawerVisible"
      :ds-id="activeDsId"
      :ds-name="activeDsName"
      :ds-disabled="activeDsDisabled"
      @synced="handleAfterSynced"
    />
  </div>
</template>
