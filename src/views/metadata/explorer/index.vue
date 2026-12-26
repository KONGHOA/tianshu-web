<script setup lang="ts">
import { computed, h, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { type DropdownOption, NCheckbox } from 'naive-ui';
import {
  fetchCatalogDatabases,
  fetchCatalogSchemas,
  fetchGetTableDetail,
  fetchSearchCatalogTables,
  fetchTreeDatasources,
  fetchTriggerMetadataSync,
  fetchUpdateSchemaOrgCategory
} from '@/service/api/metadata';
import { useTabStore } from '@/store/modules/tab';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { useOrgCategoryTree } from '@/hooks/business/org-category';
import DatasourceTypeIcon from '../components/datasource-type-icon.vue';
import { formatCount } from './utils';
import './explorer.css';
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
useDict('gov_org_layer');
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
  dbIsDefault?: string;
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
const canViewLineage = computed(
  () => hasAuth('governance:lineage:query') || hasAuth('governance:lineage:list') || hasAuth('metadata:catalog:list')
);
const canViewVolume = computed(() => hasAuth('metadata:volume:query'));
const canViewChanges = computed(() => hasAuth('metadata:change:list'));
const canOpenSyncDrawer = computed(() => hasAuth('metadata:sync:schedule') || hasAuth('metadata:sync:execute'));
const canConfigIngestion = computed(
  () => hasAuth('integration:job:add') || hasAuth('integration:job:edit') || hasAuth('integration:job:list')
);
const canOpenWorkbenchSql = computed(() => hasAuth('workbench:sql:query'));

function resolveAllowedTableTab(
  rawTab: string,
  fallback: 'overview' | 'columns' = 'overview'
): 'overview' | 'columns' | 'ddl' | 'lineage' | 'profile' | 'sample' | 'versions' {
  if (rawTab === 'lineage') return canViewLineage.value ? 'lineage' : fallback;
  if (rawTab === 'sample') return hasAuth('metadata:sample:preview') ? 'sample' : fallback;
  if (rawTab === 'versions') return canViewChanges.value ? 'versions' : fallback;
  if (['overview', 'columns', 'ddl', 'profile'].includes(rawTab)) {
    return rawTab as 'overview' | 'columns' | 'ddl' | 'profile';
  }
  return fallback;
}

const { refresh: refreshOrgCategoryTree } = useOrgCategoryTree(false);

async function applyHeaderSchemaOrgCategory(nextCode: string, resetManualChildren: boolean) {
  if (!ctx.value.schemaId) return;
  savingSchemaLayer.value = true;
  try {
    const { data, error } = await fetchUpdateSchemaOrgCategory(ctx.value.schemaId, {
      categoryCode: nextCode || undefined,
      resetToInherit: !nextCode,
      resetManualChildren,
      dryRun: false
    });
    if (!error && data) {
      ctx.value = {
        ...ctx.value,
        schemaOrgLayerCode: data.targetCategoryCode || nextCode
      };
      if (nextCode) {
        window.$message?.success(
          `已将 Schema「${ctx.value.schemaName}」标注为「${data.targetCategoryName || nextCode}」，已同步 ${data.totalAffectedTables} 张表，保留 ${data.preservedManualTables} 张人工覆写表`
        );
      } else {
        window.$message?.success(
          `已恢复 Schema「${ctx.value.schemaName}」继承上级分类「${data.targetCategoryName || '自动归类'}」`
        );
      }
      refreshTick.value += 1;
      await refreshOrgCategoryTree();
    }
  } finally {
    savingSchemaLayer.value = false;
  }
}

async function handleHeaderSchemaLayerChange(val: CommonType.IdType | null) {
  if (!ctx.value.schemaId) return;
  const nextCode = val ? String(val) : '';
  savingSchemaLayer.value = true;
  let preview: Api.Metadata.OrgCategoryDryRun | null = null;
  try {
    const { data, error } = await fetchUpdateSchemaOrgCategory(ctx.value.schemaId, {
      categoryCode: nextCode || undefined,
      resetToInherit: !nextCode,
      dryRun: true
    });
    if (error) return;
    preview = data || null;
  } finally {
    savingSchemaLayer.value = false;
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
            `将同步更新 ${preview!.affectedInheritedTables} 张继承表为「${preview!.targetCategoryName || nextCode}」，默认保护 ${preview!.preservedManualTables} 张人工覆写表不被覆盖。`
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
        await applyHeaderSchemaOrgCategory(nextCode, resetManual.value);
      }
    });
    return;
  }

  await applyHeaderSchemaOrgCategory(nextCode, false);
}

// 顶栏数据源平级快捷切换状态（不可清空，始终保持绑定某个数据源）
const dsSwitcherShow = ref(false);
const dsFilterKeyword = ref('');

// 顶栏当前数据源表快搜状态
const quickKeyword = ref('');
const quickSearching = ref(false);
const quickFocused = ref(false);
const quickResults = ref<Api.Metadata.CatalogTreeNode[]>([]);
const searchPopoverShow = ref(false);
let quickSearchTimer: ReturnType<typeof setTimeout> | null = null;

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

const isVirtualDefaultDb = computed(
  () => ctx.value.dbIsDefault === '1' && (ctx.value.dbName || '').toLowerCase() === 'default'
);

const isRootBreadcrumbMode = computed(
  () => viewLevel.value === 'DATASOURCE' || (viewLevel.value === 'DATABASE' && isVirtualDefaultDb.value)
);

const l2SemanticBadge = computed(() => {
  const t = activeDsType.value.toLowerCase();
  if (t === 'oracle') return '实例/PDB';
  if (t === 'dm' || t === 'dm8') return '实例库';
  if (t === 'doris') return 'Catalog';
  if (t === 'mysql') return ctx.value.dbIsDefault === '1' ? '默认逻辑库' : '逻辑库';
  return '数据库';
});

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

function syncExplorerTabMeta(_dsName?: string) {
  if (route.name !== 'metadata_explorer') return;
  tabStore.setTabLabel('元数据探索', EXPLORER_PATH);
  const tab = tabStore.tabs.find(t => t.id === EXPLORER_PATH);
  if (tab) {
    tab.fullPath = route.fullPath;
  }
}

async function syncRouteQuery(
  next: {
    dsId: CommonType.IdType;
    dbId?: CommonType.IdType | null;
    schemaId?: CommonType.IdType | null;
    tableId?: CommonType.IdType | null;
    tab?: string;
  },
  historyMode: 'push' | 'replace' = 'push'
) {
  if (route.name !== 'metadata_explorer') return;

  const query: Record<string, string> = {
    dsId: String(next.dsId)
  };
  if (next.dbId) query.dbId = String(next.dbId);
  if (next.schemaId) query.schemaId = String(next.schemaId);
  if (next.tableId) query.tableId = String(next.tableId);
  if (next.tab) query.tab = next.tab;

  const same =
    normalizeQueryId(route.query.dsId) === (query.dsId || '') &&
    normalizeQueryId(route.query.dbId) === (query.dbId || '') &&
    normalizeQueryId(route.query.schemaId) === (query.schemaId || '') &&
    normalizeQueryId(route.query.tableId) === (query.tableId || '') &&
    (!next.tab || normalizeQueryId(route.query.tab) === next.tab);

  if (!same) {
    internalRouteSync = true;
    try {
      if (historyMode === 'replace') {
        await router.replace({ path: EXPLORER_PATH, query });
      } else {
        await router.push({ path: EXPLORER_PATH, query });
      }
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

async function enterDatasource(
  ds: Api.Metadata.CatalogTreeNode,
  updateUrl = true,
  historyMode: 'push' | 'replace' = 'push'
) {
  applyDatasourceContext(ds, true);
  quickKeyword.value = '';
  quickResults.value = [];
  searchPopoverShow.value = false;

  // MySQL 等单虚拟 default 逻辑库数据源自动透传，直接进入 Schema/业务库列表层
  const { data: dbs, error } = await fetchCatalogDatabases(ds.id);
  if (
    !error &&
    dbs &&
    dbs.length === 1 &&
    dbs[0].isDefault === '1' &&
    (dbs[0].dbName || '').toLowerCase() === 'default'
  ) {
    const virtualDb = dbs[0];
    viewLevel.value = 'DATABASE';
    ctx.value = {
      ...ctx.value,
      dbId: virtualDb.dbId,
      dbName: virtualDb.dbName,
      dbIsDefault: '1',
      schemaId: null,
      schemaName: '',
      tableId: null,
      tableName: ''
    };
    dbTab.value = 'schemas';
    if (updateUrl) {
      await syncRouteQuery({ dsId: ds.id, dbId: virtualDb.dbId }, historyMode);
    } else {
      lastHydratedFullPath = route.fullPath;
      syncExplorerTabMeta(ds.label);
    }
    return;
  }

  if (updateUrl) {
    await syncRouteQuery({ dsId: ds.id }, historyMode);
  } else {
    lastHydratedFullPath = route.fullPath;
    syncExplorerTabMeta(ds.label);
  }
}

async function handleSwitchDatasource(ds: Api.Metadata.CatalogTreeNode) {
  dsSwitcherShow.value = false;
  dsFilterKeyword.value = '';
  if (String(ds.id) === activeDsIdStr.value && isRootBreadcrumbMode.value) {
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
    dbIsDefault: db.isDefault || '0',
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
      const dsTypeResolved = data.dsType || dsNode?.dsType || '';
      ctx.value = {
        dsId: data.dsId,
        dsName: data.dsName || dsNode?.label,
        dsType: dsTypeResolved,
        dsSummary: dsNode?.subLabel || ctx.value.dsSummary || '',
        dbId: data.dbId,
        dbName: data.dbName,
        dbIsDefault:
          (data.dbName || '').toLowerCase() === 'default' && dsTypeResolved.toLowerCase() === 'mysql' ? '1' : '0',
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

  if (!queryDsId && queryTableId) {
    initializing.value = true;
    try {
      if (datasourceList.value.length === 0) {
        await loadDatasources();
      }
      viewLevel.value = 'TABLE';
      const queryTab = normalizeQueryId(route.query.tab);
      tableTab.value = resolveAllowedTableTab(queryTab, 'columns');
      tableDetail.value = null;
      const detail = await loadTableDetail(queryTableId, false);
      if (detail) {
        await syncRouteQuery(
          {
            dsId: detail.dsId,
            dbId: detail.dbId,
            schemaId: detail.schemaId,
            tableId: detail.tableId,
            tab: tableTab.value
          },
          'replace'
        );
        return;
      }
      await redirectMissingDatasource('目标物理表不存在或已删除，已返回数据源管理');
      return;
    } finally {
      initializing.value = false;
    }
  }

  if (!queryDsId) {
    await redirectMissingDatasource('请先从数据源管理选择要浏览的数据源');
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
        `数据源(ID: ${queryDsId})不存在、已停用或已被删除移入回收站，已返回数据源管理（可在「回收站」中查看或还原）`
      );
      return;
    }

    // 优先还原表级
    if (queryTableId) {
      viewLevel.value = 'TABLE';
      const queryTab = normalizeQueryId(route.query.tab);
      if (queryTab) {
        tableTab.value = resolveAllowedTableTab(queryTab, 'overview');
      } else {
        tableTab.value = resolveAllowedTableTab(tableTab.value, 'overview');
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
          await syncRouteQuery(
            {
              dsId: detail.dsId,
              dbId: detail.dbId,
              schemaId: detail.schemaId,
              tableId: detail.tableId
            },
            'replace'
          );
        }
        return;
      }
      await enterDatasource(dsHit, true, 'replace');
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
          dbIsDefault:
            (schemaHit.dbName || '').toLowerCase() === 'default' && (dsHit.dsType || '').toLowerCase() === 'mysql'
              ? '1'
              : '0',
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
          dbName: dbHit.dbName,
          dbIsDefault: dbHit.isDefault || '0'
        };
        dbTab.value = 'schemas';
        lastHydratedFullPath = route.fullPath;
        syncExplorerTabMeta(dsHit.label);
        return;
      }
    }

    // 默认落到绑定的数据源根级
    await enterDatasource(dsHit, Boolean(queryDbId || querySchemaId || queryTableId), 'replace');
  } finally {
    initializing.value = false;
  }
}

function handleQuickKeywordInput() {
  if (quickSearchTimer) clearTimeout(quickSearchTimer);
  if (!quickKeyword.value.trim()) {
    quickResults.value = [];
    searchPopoverShow.value = false;
    return;
  }
  quickSearchTimer = setTimeout(() => {
    handleQuickSearch();
  }, 280);
}

function handleClearQuickSearch() {
  if (quickSearchTimer) clearTimeout(quickSearchTimer);
  quickKeyword.value = '';
  quickResults.value = [];
  searchPopoverShow.value = false;
}

async function handleQuickSearch() {
  if (quickSearchTimer) clearTimeout(quickSearchTimer);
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
      `数据源「${opts.dsName || activeDsName.value}」已停用，请先前往数据源管理启用后再执行同步`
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
      if (data.status === 'FAILED') {
        window.$message?.error(data.errorMessage || '触发元数据同步失败');
        return;
      }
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
      if (data.status === 'PARTIAL_SUCCESS') {
        window.$message?.warning(data.errorMessage || `[${targetLabel}] ${desc}部分成功，请在执行流水中查看失败明细`);
      } else {
        window.$message?.success(`已触发 [${targetLabel}] ${desc}`);
      }
      if (canOpenSyncDrawer.value) {
        syncDrawerVisible.value = true;
      }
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
    window.$message?.warning(`数据源「${activeDsName.value}」已停用，请先前往数据源管理启用后再执行同步`);
    return;
  }
  syncing.value = true;
  try {
    const { data, error } = await fetchTriggerMetadataSync({
      dsId: tableDetail.value.dsId,
      syncMode: 'TABLE_SCOPED',
      dbName: tableDetail.value.dbName,
      schemaName: tableDetail.value.schemaName,
      tableName: tableDetail.value.tableName,
      collectStats: true,
      async: false
    });
    if (!error) {
      if (data?.status === 'FAILED') {
        window.$message?.error(data.errorMessage || `表「${tableDetail.value.tableName}」同步失败`);
        return;
      }
      if (data?.status === 'PARTIAL_SUCCESS') {
        window.$message?.warning(
          data.errorMessage || `表「${tableDetail.value.tableName}」同步部分完成，请在同步流水中查看告警明细`
        );
      } else {
        window.$message?.success(`表「${tableDetail.value.tableName}」已同步刷新完成`);
      }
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

const tableObjectTypeLabel = computed(() => {
  const t = tableDetail.value?.objectType;
  if (t === 'MATERIALIZED_VIEW') return '物化视图';
  if (t === 'VIEW') return '视图';
  return '数据表';
});

const tableSubtitle = computed(() =>
  (tableDetail.value?.displayComment || tableDetail.value?.displayName || '').trim()
);

const showEntityRibbon = computed(
  () =>
    (viewLevel.value === 'DATABASE' && Boolean(ctx.value.dbId) && !isVirtualDefaultDb.value) ||
    (viewLevel.value === 'SCHEMA' && Boolean(ctx.value.schemaId)) ||
    (viewLevel.value === 'TABLE' && Boolean(tableDetail.value))
);

const showTabBar = computed(() =>
  Boolean(
    (viewLevel.value === 'TABLE' && tableDetail.value) ||
    (viewLevel.value === 'DATASOURCE' && activeDsId.value) ||
    (viewLevel.value === 'DATABASE' && activeDsId.value && ctx.value.dbId) ||
    (viewLevel.value === 'SCHEMA' && activeDsId.value && ctx.value.schemaId)
  )
);

const tableMoreOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [];
  if (canConfigIngestion.value) {
    opts.push({ key: 'ingestion', label: '一键配置贴源接入' });
  }
  if (hasAuth('processing:task:add') || hasAuth('processing:task:edit')) {
    opts.push({ key: 'processing', label: '发起标准化加工' });
  }
  if (canOpenSyncDrawer.value) {
    opts.push({ key: 'schedule', label: '同步调度与执行流水' });
  }
  opts.push({ key: 'refresh', label: '刷新表详情' });
  return opts;
});

function handleOpenInWorkbenchSql() {
  if (!tableDetail.value) return;
  const query: Record<string, string> = {
    dsId: String(tableDetail.value.dsId),
    tableName: tableDetail.value.tableName,
    autoRun: '1'
  };
  if (tableDetail.value.dbName) query.dbName = tableDetail.value.dbName;
  if (tableDetail.value.schemaName) query.schemaName = tableDetail.value.schemaName;
  router.push({ path: '/workbench/sql', query });
}

function handleTableMoreSelect(key: string | number) {
  if (key === 'schedule') {
    syncDrawerVisible.value = true;
    return;
  }
  if (!tableDetail.value) return;
  if (key === 'refresh') {
    loadTableDetail(tableDetail.value.tableId, false);
    return;
  }
  if (key === 'processing') {
    router.push({
      path: '/processing/wizard',
      query: { sourceTableId: String(tableDetail.value.tableId) }
    });
    return;
  }
  if (key === 'ingestion') {
    router.push({
      path: '/integration/jobs',
      query: {
        action: 'create',
        sourceDsId: String(tableDetail.value.dsId),
        sourceTableId: String(tableDetail.value.tableId),
        sourceTableName: tableDetail.value.schemaName
          ? `${tableDetail.value.schemaName}.${tableDetail.value.tableName}`
          : tableDetail.value.tableName,
        jobName: `${tableDetail.value.tableName} 贴源接入`
      }
    });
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

onBeforeUnmount(() => {
  if (quickSearchTimer) clearTimeout(quickSearchTimer);
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 一体化文档命令头：第 1 行路径与主操作 | 第 2 行实体语义条（按需） | 第 3 行无缝页签栏 -->
    <header class="explorer-shell shrink-0 overflow-hidden">
      <!-- 第 1 行：极简工具栏（返回 + 纯净面包屑路径 | 库内快搜 + 单一主按钮 + 溢出菜单） -->
      <div class="min-h-52px flex flex-wrap items-center justify-between gap-x-14px gap-y-8px px-16px py-10px">
        <!-- 左侧：返回 + 细竖线 + 纯净层级面包屑 -->
        <div class="min-w-0 flex flex-1 items-center gap-6px">
          <NTooltip trigger="hover">
            <template #trigger>
              <NButton
                size="small"
                quaternary
                circle
                class="shrink-0"
                aria-label="返回数据源管理"
                @click="handleBackToDatasourceCenter"
              >
                <template #icon>
                  <icon-carbon-arrow-left class="text-16px" />
                </template>
              </NButton>
            </template>
            返回数据源管理
          </NTooltip>

          <span class="mx-2px h-16px w-1px shrink-0 bg-slate-200 dark:bg-white/12" aria-hidden="true" />

          <nav aria-label="元数据层级路径" class="min-w-0 flex flex-wrap items-center gap-4px">
            <!-- 锚点 1：已绑定数据源（深层点击名称回数据源根级；右侧 ▾ 始终可平级切库且不可清空） -->
            <button
              v-if="!isRootBreadcrumbMode && activeDsId"
              type="button"
              class="explorer-focusable inline-flex max-w-220px cursor-pointer items-center gap-6px rd-6px border-0 bg-transparent px-6px py-3px text-13px text-slate-600 font-500 transition-colors hover:bg-slate-100 hover:text-primary dark:text-slate-300 dark:hover:bg-white/8"
              @click="jumpToDatasource"
            >
              <DatasourceTypeIcon :type="activeDsType" :size="20" class="shrink-0" />
              <span class="truncate">{{ activeDsName }}</span>
            </button>

            <NPopover
              v-model:show="dsSwitcherShow"
              trigger="click"
              placement="bottom-start"
              :width="320"
              @update:show="
                show => {
                  if (!show) dsFilterKeyword = '';
                }
              "
            >
              <template #trigger>
                <button
                  v-if="isRootBreadcrumbMode"
                  type="button"
                  class="explorer-focusable inline-flex max-w-280px cursor-pointer items-center gap-6px rd-6px border-0 bg-transparent px-6px py-3px text-15px text-slate-900 font-700 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/8"
                  title="点击切换已接入数据源"
                >
                  <DatasourceTypeIcon :type="activeDsType" :size="22" class="shrink-0" />
                  <span class="truncate">{{ activeDsName || '加载中...' }}</span>
                  <icon-carbon-chevron-down class="explorer-muted shrink-0 text-14px" />
                </button>
                <button
                  v-else
                  type="button"
                  class="explorer-focusable explorer-muted inline-flex cursor-pointer items-center justify-center rd-4px border-0 bg-transparent p-4px transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-slate-100"
                  title="切换其他数据源"
                  aria-label="切换其他数据源"
                >
                  <icon-carbon-chevron-down class="text-13px" />
                </button>
              </template>

              <div class="flex flex-col gap-8px">
                <NInput v-model:value="dsFilterKeyword" size="small" clearable placeholder="筛选数据源名称 / 地址...">
                  <template #prefix>
                    <icon-carbon-search class="explorer-muted text-13px" />
                  </template>
                </NInput>

                <NSpin :show="dsLoading">
                  <NScrollbar style="max-height: 260px">
                    <div class="flex flex-col gap-3px pr-4px">
                      <NEmpty
                        v-if="!dsLoading && filteredDatasourceList.length === 0"
                        description="无匹配数据源"
                        size="small"
                        class="py-16px"
                      />
                      <button
                        v-for="ds in filteredDatasourceList"
                        :key="String(ds.id)"
                        type="button"
                        class="explorer-focusable w-full flex cursor-pointer items-center justify-between gap-8px rd-6px border-0 px-8px py-7px text-left transition-colors"
                        :class="
                          String(ds.id) === activeDsIdStr
                            ? 'bg-primary/10 text-primary'
                            : 'bg-transparent hover:bg-slate-100 dark:hover:bg-white/8'
                        "
                        @click="handleSwitchDatasource(ds)"
                      >
                        <div class="min-w-0 flex items-center gap-8px">
                          <DatasourceTypeIcon :type="ds.dsType || 'postgresql'" :size="22" class="shrink-0" />
                          <div class="min-w-0">
                            <div class="truncate text-13px font-600">{{ ds.label }}</div>
                            <div v-if="ds.subLabel" class="explorer-muted truncate text-11.5px font-mono">
                              {{ ds.subLabel }}
                            </div>
                          </div>
                        </div>
                        <div class="flex shrink-0 items-center gap-6px">
                          <NTag v-if="ds.status === 'OFFLINE'" size="tiny" :bordered="false" type="warning">停用</NTag>
                          <span class="explorer-muted text-12px tabular-nums">{{ ds.childCount ?? 0 }} 表</span>
                          <icon-carbon-checkmark
                            v-if="String(ds.id) === activeDsIdStr"
                            class="text-14px text-primary"
                          />
                        </div>
                      </button>
                    </div>
                  </NScrollbar>
                </NSpin>

                <div class="border-t border-slate-100 pt-6px text-right dark:border-white/8">
                  <NButton text size="tiny" type="primary" @click="handleGoDatasourceCenterFromPopover">
                    前往数据源管理 →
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
              v-if="isRootBreadcrumbMode && ctx.dsSummary"
              class="explorer-muted ml-4px hidden max-w-260px truncate text-12px font-mono xl:inline-block"
              :title="ctx.dsSummary"
            >
              {{ ctx.dsSummary }}
            </span>

            <!-- 锚点 2：数据库（虚拟 default 逻辑库自动隐藏） -->
            <template v-if="ctx.dbId && !isVirtualDefaultDb">
              <icon-carbon-chevron-right class="explorer-muted shrink-0 text-13px opacity-60" aria-hidden="true" />
              <span
                v-if="viewLevel === 'DATABASE'"
                class="max-w-240px truncate text-15px text-slate-900 font-700 dark:text-slate-100"
              >
                {{ ctx.dbName }}
              </span>
              <button
                v-else
                type="button"
                class="explorer-focusable max-w-180px cursor-pointer truncate rd-5px border-0 bg-transparent px-5px py-2px text-13px text-slate-600 transition-colors hover:bg-slate-100 hover:text-primary dark:text-slate-300 dark:hover:bg-white/8"
                @click="jumpToDatabase"
              >
                {{ ctx.dbName }}
              </button>
            </template>

            <!-- 锚点 3：Schema（纯净路径，不内嵌编辑控件） -->
            <template v-if="ctx.schemaId">
              <icon-carbon-chevron-right class="explorer-muted shrink-0 text-13px opacity-60" aria-hidden="true" />
              <span
                v-if="viewLevel === 'SCHEMA'"
                class="max-w-240px truncate text-15px text-slate-900 font-700 dark:text-slate-100"
              >
                {{ ctx.schemaName }}
              </span>
              <button
                v-else
                type="button"
                class="explorer-focusable max-w-180px cursor-pointer truncate rd-5px border-0 bg-transparent px-5px py-2px text-13px text-slate-600 transition-colors hover:bg-slate-100 hover:text-primary dark:text-slate-300 dark:hover:bg-white/8"
                @click="jumpToSchema"
              >
                {{ ctx.schemaName }}
              </button>
            </template>

            <!-- 锚点 4：表（纯净等宽末级名称，属性收纳到下方实体身份条） -->
            <template v-if="viewLevel === 'TABLE' && tableDetail">
              <icon-carbon-chevron-right class="explorer-muted shrink-0 text-13px opacity-60" aria-hidden="true" />
              <span
                class="max-w-360px truncate text-15px text-slate-900 font-700 font-mono dark:text-slate-50"
                :title="tableDetail.tableName"
              >
                {{ tableDetail.tableName }}
              </span>
            </template>
          </nav>
        </div>

        <!-- 右侧：内嵌式快搜框 | 精密次级操作/溢出菜单 + 唯一主操作（全控件 30px 等高 8px 圆角对齐） -->
        <div class="flex shrink-0 items-center gap-8px">
          <NPopover
            v-model:show="searchPopoverShow"
            trigger="manual"
            placement="bottom-end"
            :width="430"
            @clickoutside="searchPopoverShow = false"
          >
            <template #trigger>
              <div class="explorer-search-field" :class="{ 'is-focused': quickFocused }">
                <icon-carbon-search class="explorer-muted shrink-0 text-14px" />
                <input
                  v-model="quickKeyword"
                  type="text"
                  class="explorer-search-input"
                  placeholder="搜当前库表名 / 注释"
                  aria-label="搜索当前数据源下的表名或注释"
                  @focus="quickFocused = true"
                  @blur="quickFocused = false"
                  @input="handleQuickKeywordInput"
                  @keyup.enter="handleQuickSearch"
                  @keyup.esc="searchPopoverShow = false"
                />
                <NSpin v-if="quickSearching" :size="12" class="shrink-0" />
                <button
                  v-else-if="quickKeyword"
                  type="button"
                  class="explorer-focusable explorer-muted inline-flex shrink-0 cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-2px transition-colors hover:bg-slate-200/80 hover:text-slate-800 dark:hover:bg-white/12 dark:hover:text-slate-100"
                  aria-label="清空搜索"
                  @click="handleClearQuickSearch"
                >
                  <icon-carbon-close class="text-12px" />
                </button>
              </div>
            </template>

            <NSpin :show="quickSearching">
              <NScrollbar style="max-height: 340px">
                <div class="pr-4px">
                  <NEmpty
                    v-if="!quickSearching && quickResults.length === 0"
                    description="当前数据源下未匹配到相关表资产"
                    class="py-20px"
                  />
                  <div v-else class="flex flex-col gap-6px">
                    <button
                      v-for="item in quickResults"
                      :key="item.key"
                      type="button"
                      class="explorer-focusable w-full cursor-pointer rd-8px border border-slate-200/80 bg-transparent px-10px py-8px text-left transition-colors hover:border-primary/60 hover:bg-primary/5 dark:border-white/10"
                      @click="handleDrillTable(item.id)"
                    >
                      <div class="flex items-center justify-between gap-6px">
                        <span class="truncate text-13px text-slate-900 font-600 font-mono dark:text-slate-100">
                          {{ item.label }}
                        </span>
                        <NTag size="tiny" :bordered="false" type="primary">v{{ item.versionLabel }}</NTag>
                      </div>
                      <div v-if="item.subLabel" class="mt-2px truncate text-12px text-slate-700 dark:text-slate-300">
                        {{ item.subLabel }}
                      </div>
                      <div class="explorer-muted mt-2px truncate text-11.5px font-mono">{{ item.fqn }}</div>
                    </button>
                  </div>
                </div>
              </NScrollbar>
            </NSpin>
          </NPopover>

          <span v-if="activeDsId" class="h-16px w-1px shrink-0 bg-slate-200/90 dark:bg-white/12" aria-hidden="true" />

          <!-- 表级：直达 SQL 工作台快捷入口 -->
          <button
            v-if="viewLevel === 'TABLE' && tableDetail && canOpenWorkbenchSql"
            type="button"
            class="explorer-action-btn explorer-focusable"
            title="在 SQL 查询工作台打开并自动预览前 100 行"
            @click="handleOpenInWorkbenchSql"
          >
            <icon-carbon-code class="text-14px" />
            <span>SQL 查询</span>
          </button>

          <!-- 表级：纯图标 ··· 溢出菜单（去冗余“更多”文字，克制对齐） -->
          <NDropdown
            v-if="viewLevel === 'TABLE' && tableDetail"
            trigger="click"
            placement="bottom-end"
            :options="tableMoreOptions"
            @select="handleTableMoreSelect"
          >
            <button
              type="button"
              class="explorer-action-icon explorer-focusable"
              aria-label="更多表操作"
              title="更多操作（贴源接入 / 同步调度 / 刷新详情）"
            >
              <icon-carbon-overflow-menu-horizontal class="text-15px" />
            </button>
          </NDropdown>

          <!-- 数据源 / 数据库 / Schema 级：同步调度次级入口 -->
          <button
            v-else-if="activeDsId && canOpenSyncDrawer"
            type="button"
            class="explorer-action-btn explorer-focusable"
            @click="syncDrawerVisible = true"
          >
            <icon-carbon-time class="text-14px" />
            <span>同步调度</span>
          </button>

          <!-- 唯一主操作按钮（右侧末尾） -->
          <NTooltip
            v-if="viewLevel === 'TABLE' && tableDetail && hasAuth('metadata:sync:execute')"
            trigger="hover"
            :disabled="!activeDsDisabled"
          >
            <template #trigger>
              <button
                type="button"
                class="explorer-primary-btn explorer-focusable"
                :disabled="activeDsDisabled || syncing"
                @click="handleSyncCurrentTable"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': syncing }" />
                <span>{{ syncing ? '同步中...' : '同步此表' }}</span>
              </button>
            </template>
            数据源已停用，请先前往数据源管理启用后再执行同步
          </NTooltip>

          <NTooltip v-else-if="activeDsId && hasAuth('metadata:sync:execute') && activeDsDisabled" trigger="hover">
            <template #trigger>
              <button type="button" class="explorer-primary-btn" disabled>
                <icon-carbon-renew class="text-14px" />
                <span>立即同步</span>
              </button>
            </template>
            数据源已停用，请先前往数据源管理启用后再执行同步
          </NTooltip>

          <div v-else-if="activeDsId && hasAuth('metadata:sync:execute')" class="explorer-split-primary">
            <button type="button" class="explorer-focusable px-11px" :disabled="syncing" @click="handleDirectQuickSync">
              <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': syncing }" />
              <span>{{ syncing ? '同步中...' : '立即同步' }}</span>
            </button>
            <span class="explorer-split-divider" aria-hidden="true" />
            <NPopover
              v-model:show="syncMenuShow"
              trigger="click"
              placement="bottom-end"
              :width="328"
              content-class="!p-6px"
            >
              <template #trigger>
                <button
                  type="button"
                  class="explorer-focusable px-7px"
                  :disabled="syncing"
                  aria-label="选择同步策略"
                  title="选择同步策略（仅新增表 / 全量 / 采集数据量）"
                >
                  <icon-carbon-chevron-down class="text-13px opacity-90" />
                </button>
              </template>

              <div class="flex flex-col gap-2px">
                <!-- 当前数据库 / Schema 局部作用域快捷项 -->
                <template v-if="(viewLevel === 'DATABASE' && ctx.dbName) || (viewLevel === 'SCHEMA' && ctx.schemaName)">
                  <div class="explorer-muted px-8px pb-2px pt-4px text-11.5px font-600">
                    {{ viewLevel === 'SCHEMA' ? `当前 Schema（${ctx.schemaName}）` : `当前数据库（${ctx.dbName}）` }}
                  </div>

                  <button
                    type="button"
                    class="explorer-focusable flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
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
                      <div class="explorer-muted mt-2px text-11.5px leading-snug">
                        仅扫描本范围新增表，跳过存量老表与统计
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    class="explorer-focusable flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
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
                      <div class="explorer-muted mt-2px text-11.5px leading-snug">
                        对比本范围结构变更与下线，不波及外围库/Schema
                      </div>
                    </div>
                  </button>

                  <div class="my-4px border-t border-slate-100 dark:border-white/8" />
                </template>

                <!-- 整数据源同步选项 -->
                <div class="explorer-muted px-8px pb-2px pt-4px text-11.5px font-600">整数据源</div>

                <button
                  type="button"
                  class="explorer-focusable flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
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
                    <div class="explorer-muted mt-2px text-11.5px leading-snug">
                      跳过存量老表拉列与统计，适合大库秒级拉新表
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  class="explorer-focusable flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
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
                    <div class="explorer-muted mt-2px text-11.5px leading-snug">
                      仅拉取新表结构，同时刷新全库每日行数与容量趋势
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  class="explorer-focusable flex w-full cursor-pointer items-start gap-8px rd-6px border-0 bg-transparent px-8px py-7px text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/8"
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
                  <icon-carbon-renew class="mt-2px shrink-0 text-15px text-slate-600 dark:text-slate-300" />
                  <div class="min-w-0 flex-1">
                    <div class="text-13px text-slate-800 font-600 dark:text-slate-100">全量同步 + 采集数据量</div>
                    <div class="explorer-muted mt-2px text-11.5px leading-snug">
                      全库结构对比、下线检测与日数据量采集（大库耗时较长）
                    </div>
                  </div>
                </button>
              </div>
            </NPopover>
          </div>
        </div>
      </div>

      <!-- 第 2 行：上下文实体语义条（与路径解耦，清晰承接数据库/Schema/表的身份与内联配置） -->
      <div
        v-if="showEntityRibbon"
        class="explorer-ribbon flex flex-wrap items-center justify-between gap-x-12px gap-y-6px px-16px py-8px"
      >
        <!-- 数据库级语义条 -->
        <template v-if="viewLevel === 'DATABASE'">
          <div class="flex items-center gap-8px">
            <NTag size="tiny" :bordered="false" type="primary">{{ l2SemanticBadge }}</NTag>
            <span class="explorer-muted text-12px">已定位至当前数据库层级，可继续下钻 Schema 或浏览全库数据表</span>
          </div>
        </template>

        <!-- Schema 级语义条（整库组织分类配置从路径中请出，独立呈现） -->
        <template v-else-if="viewLevel === 'SCHEMA'">
          <div class="flex items-center gap-8px">
            <NTag size="tiny" :bordered="false" type="info">Schema</NTag>
            <span class="explorer-muted text-12px">库内未单独覆写的表与后续新增表自动继承本层级数据组织分类</span>
          </div>
          <div class="flex items-center gap-8px">
            <span class="explorer-muted shrink-0 text-12px font-500">整库数据组织分类</span>
            <NTooltip trigger="hover">
              <template #trigger>
                <OrgCategorySelect
                  :value="ctx.schemaOrgLayerCode || null"
                  value-field="code"
                  size="small"
                  clearable
                  :disabled="!canEditOrgLayer || savingSchemaLayer"
                  placeholder="继承数据源或自动归类..."
                  class="shrink-0 !w-184px"
                  @update:value="handleHeaderSchemaLayerChange"
                />
              </template>
              按整个 Schema 标注数据组织分类：库内未覆写的表与后续新增表自动继承（清空即恢复继承数据源）
            </NTooltip>
          </div>
        </template>

        <!-- 表级语义条（中文对象类型 + 可聚焦版本按钮 + 数据组织分类 + 表中文说明 + 体量摘要） -->
        <template v-else-if="viewLevel === 'TABLE' && tableDetail">
          <div class="min-w-0 flex flex-1 flex-wrap items-center gap-8px">
            <NTag
              size="tiny"
              :bordered="false"
              :type="tableDetail.objectType === 'MATERIALIZED_VIEW' ? 'warning' : 'info'"
              class="shrink-0"
            >
              {{ tableObjectTypeLabel }}
            </NTag>
            <NTooltip trigger="hover">
              <template #trigger>
                <button
                  type="button"
                  class="explorer-focusable inline-flex cursor-pointer items-center rd-4px border-0 bg-primary/10 px-6px py-1px text-11.5px text-primary font-600 tabular-nums transition-colors hover:bg-primary/16"
                  @click="tableTab = 'versions'"
                >
                  v{{ tableDetail.versionLabel }}
                </button>
              </template>
              查看结构变更历史
            </NTooltip>
            <OrgCategoryBadge
              size="xs"
              :category-id="tableDetail.effectiveOrgCatId"
              :code="tableDetail.orgLayerCode"
              :name="tableDetail.orgCategoryName"
              :color-token="tableDetail.orgColorToken"
              :source="tableDetail.orgCatSource"
              :source-label="tableDetail.orgCatSourceLabel"
              show-source
              class="shrink-0"
            />
            <span v-if="tableSubtitle" class="explorer-muted min-w-0 truncate text-12.5px" :title="tableSubtitle">
              {{ tableSubtitle }}
            </span>
          </div>
          <div class="explorer-muted shrink-0 text-12px tabular-nums">
            {{ formatCount(tableDetail.rowCount) }} 行 · {{ tableDetail.columns.length }} 列
          </div>
        </template>
      </div>

      <!-- 第 3 行：无缝一体化页签栏（融入顶栏白底壳体，告别灰背景裸飘页签） -->
      <div v-if="showTabBar" class="explorer-tabbar px-16px">
        <!-- Level 4: 表级 7 页签 -->
        <div
          v-if="viewLevel === 'TABLE' && tableDetail"
          role="tablist"
          class="explorer-tablist-scroll flex items-center gap-22px"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="tableTab === 'overview'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'overview' }"
            @click="tableTab = 'overview'"
          >
            表概览
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tableTab === 'columns'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'columns' }"
            @click="tableTab = 'columns'"
          >
            <span>字段结构</span>
            <span class="explorer-pill !px-6px !py-0 !text-11px tabular-nums">{{ tableDetail.columns.length }}</span>
            <NTag v-if="colCommentChangedCount > 0" size="tiny" :bordered="false" type="warning">
              {{ colCommentChangedCount }} 源已变
            </NTag>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tableTab === 'ddl'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'ddl' }"
            @click="tableTab = 'ddl'"
          >
            DDL 语句
          </button>
          <button
            v-if="canViewLineage"
            type="button"
            role="tab"
            :aria-selected="tableTab === 'lineage'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'lineage' }"
            @click="tableTab = 'lineage'"
          >
            数据血缘
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tableTab === 'profile'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'profile' }"
            @click="tableTab = 'profile'"
          >
            数据画像
          </button>
          <button
            v-if="hasAuth('metadata:sample:preview')"
            type="button"
            role="tab"
            :aria-selected="tableTab === 'sample'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'sample' }"
            @click="tableTab = 'sample'"
          >
            数据预览
          </button>
          <button
            v-if="canViewChanges"
            type="button"
            role="tab"
            :aria-selected="tableTab === 'versions'"
            class="explorer-tab-btn"
            :class="{ 'is-active': tableTab === 'versions' }"
            @click="tableTab = 'versions'"
          >
            变更历史
          </button>
        </div>

        <!-- Level 1: 数据源级页签 -->
        <div
          v-else-if="viewLevel === 'DATASOURCE' && activeDsId"
          role="tablist"
          class="explorer-tablist-scroll flex items-center gap-22px"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="dsTab === 'databases'"
            class="explorer-tab-btn"
            :class="{ 'is-active': dsTab === 'databases' }"
            @click="dsTab = 'databases'"
          >
            数据库列表
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="dsTab === 'tables'"
            class="explorer-tab-btn"
            :class="{ 'is-active': dsTab === 'tables' }"
            @click="dsTab = 'tables'"
          >
            全部表与视图
          </button>
          <button
            v-if="canViewVolume"
            type="button"
            role="tab"
            :aria-selected="dsTab === 'volume'"
            class="explorer-tab-btn"
            :class="{ 'is-active': dsTab === 'volume' }"
            @click="dsTab = 'volume'"
          >
            整库每日数据量态势
          </button>
        </div>

        <!-- Level 2: 数据库级页签 -->
        <div
          v-else-if="viewLevel === 'DATABASE' && activeDsId && ctx.dbId"
          role="tablist"
          class="explorer-tablist-scroll flex items-center gap-22px"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="dbTab === 'schemas'"
            class="explorer-tab-btn"
            :class="{ 'is-active': dbTab === 'schemas' }"
            @click="dbTab = 'schemas'"
          >
            {{ isVirtualDefaultDb ? '数据库列表' : 'Schema 列表' }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="dbTab === 'tables'"
            class="explorer-tab-btn"
            :class="{ 'is-active': dbTab === 'tables' }"
            @click="dbTab = 'tables'"
          >
            库内全部表与视图
          </button>
          <button
            v-if="canViewVolume"
            type="button"
            role="tab"
            :aria-selected="dbTab === 'volume'"
            class="explorer-tab-btn"
            :class="{ 'is-active': dbTab === 'volume' }"
            @click="dbTab = 'volume'"
          >
            整库每日数据量态势
          </button>
        </div>

        <!-- Level 3: Schema 级页签 -->
        <div
          v-else-if="viewLevel === 'SCHEMA' && activeDsId && ctx.schemaId"
          role="tablist"
          class="explorer-tablist-scroll flex items-center gap-22px"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="schemaTab === 'tables'"
            class="explorer-tab-btn"
            :class="{ 'is-active': schemaTab === 'tables' }"
            @click="schemaTab = 'tables'"
          >
            表与视图列表
          </button>
          <button
            v-if="canViewVolume"
            type="button"
            role="tab"
            :aria-selected="schemaTab === 'volume'"
            class="explorer-tab-btn"
            :class="{ 'is-active': schemaTab === 'volume' }"
            @click="schemaTab = 'volume'"
          >
            整库每日数据量态势
          </button>
        </div>
      </div>
    </header>

    <!-- 停用数据源只读提示横幅 -->
    <NAlert v-if="activeDsDisabled && activeDsId" type="warning" :bordered="false" class="rd-10px">
      <div class="flex flex-wrap items-center justify-between gap-8px text-12.5px">
        <span>
          当前数据源「{{ activeDsName }}」已停用，仅支持只读浏览已同步的历史元数据；手动同步与定时采集已自动禁用。
        </span>
        <NButton size="tiny" type="warning" secondary @click="handleBackToDatasourceCenter">前往数据源管理启用</NButton>
      </div>
    </NAlert>

    <!-- 内容区：初始化或实体切换时统一加载态 -->
    <NSpin v-if="initializing && !activeDsId" show class="py-120px" />

    <!-- Level 4: 表详情内容面板 -->
    <NSpin v-else-if="viewLevel === 'TABLE'" :show="tableLoading">
      <template v-if="tableDetail">
        <TableOverviewTab
          v-if="tableTab === 'overview'"
          :table-detail="tableDetail"
          @updated="loadTableDetail(tableDetail.tableId, false)"
        />
        <TableColumnsTab
          v-else-if="tableTab === 'columns'"
          :table-detail="tableDetail"
          @updated="loadTableDetail(tableDetail.tableId, false)"
        />
        <TableDdlTab v-else-if="tableTab === 'ddl'" :table-detail="tableDetail" />
        <TableLineageTab
          v-else-if="tableTab === 'lineage' && canViewLineage"
          :table-detail="tableDetail"
          @drill-table="handleDrillTable"
          @updated="loadTableDetail(tableDetail.tableId, false)"
        />
        <TableProfileTab
          v-else-if="tableTab === 'profile'"
          :table-detail="tableDetail"
          @updated="loadTableDetail(tableDetail.tableId, false)"
        />
        <TableSampleTab
          v-else-if="tableTab === 'sample' && hasAuth('metadata:sample:preview')"
          :table-detail="tableDetail"
        />
        <TableVersionDiffTab v-else-if="tableTab === 'versions' && canViewChanges" :table-id="tableDetail.tableId" />
      </template>
    </NSpin>

    <!-- Level 1: 数据源级内容面板 -->
    <template v-else-if="viewLevel === 'DATASOURCE' && activeDsId">
      <HierarchyEntitiesPanel
        v-if="dsTab === 'databases'"
        mode="databases"
        :ds-id="activeDsId"
        :ds-type="activeDsType"
        :refresh-trigger="refreshTick"
        @drill-database="handleDrillDatabase"
      />
      <HierarchyEntitiesPanel
        v-else-if="dsTab === 'tables'"
        mode="tables"
        :ds-id="activeDsId"
        :refresh-trigger="refreshTick"
        @drill-table="handleDrillTable"
      />
      <VolumeOverviewPanel
        v-else-if="dsTab === 'volume' && canViewVolume"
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
    </template>

    <!-- Level 2: 数据库级内容面板 -->
    <template v-else-if="viewLevel === 'DATABASE' && activeDsId && ctx.dbId">
      <HierarchyEntitiesPanel
        v-if="dbTab === 'schemas'"
        mode="schemas"
        :ds-id="activeDsId"
        :db-id="ctx.dbId"
        :refresh-trigger="refreshTick"
        @drill-schema="handleDrillSchema"
      />
      <HierarchyEntitiesPanel
        v-else-if="dbTab === 'tables'"
        mode="tables"
        :ds-id="activeDsId"
        :db-id="ctx.dbId"
        :refresh-trigger="refreshTick"
        @drill-table="handleDrillTable"
      />
      <VolumeOverviewPanel
        v-else-if="dbTab === 'volume' && canViewVolume"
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
    </template>

    <!-- Level 3: Schema 级内容面板 -->
    <template v-else-if="viewLevel === 'SCHEMA' && activeDsId && ctx.schemaId">
      <HierarchyEntitiesPanel
        v-if="schemaTab === 'tables'"
        mode="tables"
        :ds-id="activeDsId"
        :db-id="ctx.dbId"
        :schema-id="ctx.schemaId"
        :schema-name="ctx.schemaName"
        :refresh-trigger="refreshTick"
        @drill-table="handleDrillTable"
      />
      <VolumeOverviewPanel
        v-else-if="schemaTab === 'volume' && canViewVolume"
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
    </template>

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
