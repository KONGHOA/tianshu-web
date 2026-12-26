<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NTag, useMessage } from 'naive-ui';
import type { DropdownOption, SelectOption, TreeOption } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import jsonLang from 'highlight.js/lib/languages/json';
import sqlLang from 'highlight.js/lib/languages/sql';
import IconLucideBraces from '~icons/lucide/braces';
import IconLucideChevronDown from '~icons/lucide/chevron-down';
import IconLucideChevronUp from '~icons/lucide/chevron-up';
import IconLucideCompass from '~icons/lucide/compass';
import IconLucideCopy from '~icons/lucide/copy';
import IconLucideFileCode2 from '~icons/lucide/file-code-2';
import IconLucideHistory from '~icons/lucide/history';
import IconLucideLocateFixed from '~icons/lucide/locate-fixed';
import IconLucideMaximize2 from '~icons/lucide/maximize-2';
import IconLucidePanelLeftClose from '~icons/lucide/panel-left-close';
import IconLucidePanelLeftOpen from '~icons/lucide/panel-left-open';
import IconLucidePin from '~icons/lucide/pin';
import IconLucidePlay from '~icons/lucide/play';
import IconLucidePlus from '~icons/lucide/plus';
import IconLucideRefreshCw from '~icons/lucide/refresh-cw';
import IconLucideRoute from '~icons/lucide/route';
import IconLucideSave from '~icons/lucide/save';
import IconLucideSearch from '~icons/lucide/search';
import IconLucideSettings from '~icons/lucide/settings';
import IconLucideSlidersHorizontal from '~icons/lucide/sliders-horizontal';
import IconLucideSparkles from '~icons/lucide/sparkles';
import IconLucideSquare from '~icons/lucide/square';
import IconLucideTable2 from '~icons/lucide/table-2';
import IconLucideWandSparkles from '~icons/lucide/wand-sparkles';
import IconLucideWaypoints from '~icons/lucide/waypoints';
import IconLucideWrench from '~icons/lucide/wrench';
import IconLucideX from '~icons/lucide/x';
import {
  fetchGetTableDdl,
  fetchTreeDatabases,
  fetchTreeDatasources,
  fetchTreeSchemas,
  fetchTreeTables
} from '@/service/api/metadata';
import {
  downloadWorkbenchExportFile,
  fetchDeleteWorkbenchFolder,
  fetchDeleteWorkbenchScript,
  fetchSaveWorkbenchFolder,
  fetchSaveWorkbenchScript,
  fetchToggleWorkbenchPin,
  fetchWorkbenchCancelQuery,
  fetchWorkbenchExecuteSql,
  fetchWorkbenchExplainSql,
  fetchWorkbenchFolders,
  fetchWorkbenchFormatSql,
  fetchWorkbenchHistory,
  fetchWorkbenchPins,
  fetchWorkbenchSchemaContext,
  fetchWorkbenchScripts,
  fetchWorkbenchSubjectProfile
} from '@/service/api/workbench';
import { useAuthStore } from '@/store/modules/auth';
import { useAuth } from '@/hooks/business/auth';
import SqlCodeEditor, { SQL_EDITOR_THEME_OPTIONS } from '@/components/custom/sql-code-editor.vue';
import type { SqlCursorMetrics, SqlEditorThemeKey, SqlSchemaTableMeta } from '@/components/custom/sql-code-editor.vue';
import DbBrandIcon from './components/db-brand-icon.vue';
import type { DbIconKind } from './components/db-brand-icon.vue';
import WorkbenchResultPanel from './modules/workbench-result-panel.vue';
import type { RowInspectPayload } from './modules/workbench-result-panel.vue';
import WorkbenchAiDrawer from './modules/workbench-ai-drawer.vue';
import {
  WORKBENCH_DRAFT_STORAGE_KEY,
  loadWorkbenchResultSnapshots,
  pruneWorkbenchTabSnapshots,
  saveWorkbenchTabSnapshot
} from './result-snapshot';
import {
  getTabContextLabel,
  getTabTooltip,
  isSameOverviewTarget,
  isSameTableDataTarget,
  matchesPinnedTableScope,
  nextConsoleTabTitle
} from './tab-naming';

defineOptions({
  name: 'WorkbenchSqlStudio'
});

hljs.registerLanguage('sql', sqlLang);
hljs.registerLanguage('json', jsonLang);

type TabKind = 'SQL' | 'TABLE_DATA' | 'TABLE_OVERVIEW';
type RightPanelType = 'none' | 'ai' | 'inspector' | 'ddl' | 'history';

interface ConsoleTabState {
  id: string;
  kind: TabKind;
  title: string;
  pinned?: boolean;
  scriptId?: CommonType.IdType | null;
  dsId: CommonType.IdType | null;
  dbName: string;
  schemaName: string;
  tableName?: string;
  tableId?: CommonType.IdType | null;
  whereClause?: string;
  orderByClause?: string;
  sql: string;
  dirty: boolean;
  pageSize: number;
  codeMode: Api.Workbench.CodeMode;
  results: Api.Workbench.StatementResult[];
  snapshotRestoredAt?: number | null;
  snapshotSkippedLevel?: string;
}

const DRAFT_STORAGE_KEY = WORKBENCH_DRAFT_STORAGE_KEY;

const route = useRoute();
const router = useRouter();
const message = useMessage();
const authStore = useAuthStore();
const { hasAuth } = useAuth();

function getSnapshotIdentity() {
  return {
    tenantId: authStore.userInfo.user?.tenantId ?? '000000',
    userId: authStore.userInfo.user?.userId ?? 'anon'
  };
}

const canExecute = computed(() => hasAuth('workbench:sql:execute'));
const canCancel = computed(() => hasAuth('workbench:sql:cancel'));
const canManageScript = computed(() => hasAuth('workbench:script:manage'));
const canExportPerm = computed(() => hasAuth('workbench:sql:export'));
const canExploreMetadata = computed(() => hasAuth('metadata:catalog:list'));
const canDesignDdl = computed(() => hasAuth('workbench:ddl:view'));
const canViewEr = computed(() => hasAuth('workbench:er:view'));
const canViewBi = computed(() => hasAuth('workbench:bi:view'));
const canViewLineage = computed(() => hasAuth('governance:lineage:list'));
const canManageAiModel = computed(() => hasAuth('workbench:ai:model:manage'));

const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1366);
function handleWindowResize() {
  viewportWidth.value = window.innerWidth;
}

// 左侧栏状态（独立像素宽度 + 拖拽调宽）
const leftVisible = ref(true);
const leftPanelWidth = ref(typeof window !== 'undefined' && window.innerWidth < 1480 ? 224 : 268);
const resizingLeft = ref(false);
const leftPanel = ref<'assets' | 'scripts' | 'history'>('assets');
const treeSearchOpen = ref(false);
const treeSearch = ref('');
const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);
const subjectProfile = ref<Api.Workbench.SubjectBrief | null>(null);
const canUseAi = computed(() => hasAuth('workbench:ai:chat') && !subjectProfile.value?.vendorRestricted);
const canInlineEdit = computed(() => hasAuth('workbench:dml:submit') && !subjectProfile.value?.vendorRestricted);

const treeData = ref<TreeOption[]>([]);
const treeExpandedKeys = ref<string[]>([]);
const treeSelectedKeys = ref<string[]>([]);
const treeLoading = ref(false);

const pins = ref<Api.Workbench.PinnedAsset[]>([]);
const folders = ref<Api.Workbench.ScriptFolder[]>([]);
const scripts = ref<Api.Workbench.ScriptItem[]>([]);
const scriptScope = ref<string>('ALL');
const scriptKeyword = ref('');
const scriptLoading = ref(false);
const historyRows = ref<Api.Workbench.SqlAuditLog[]>([]);
const historyLoading = ref(false);
const historyKeyword = ref('');
const schemaCache = ref<Record<string, Api.Workbench.SchemaContextResp>>({});

// 多标签工作区
const tabs = ref<ConsoleTabState[]>([]);
const closedTabStack = ref<ConsoleTabState[]>([]);
const activeTabId = ref('');
const renamingTabId = ref('');
const renamingTitle = ref('');
const tabSearchKeyword = ref('');
const editorRef = ref<InstanceType<typeof SqlCodeEditor> | null>(null);
const aiPanelRef = ref<InstanceType<typeof WorkbenchAiDrawer> | null>(null);

const running = ref(false);
const activeQueryId = ref('');
const formatting = ref(false);
const exporting = ref(false);
const cursorMetrics = ref<SqlCursorMetrics>({ line: 1, col: 1, selectedChars: 0, totalLines: 1 });

const EDITOR_THEME_STORAGE_KEY = 'tianshu_wb_sql_editor_theme_v1';
const TREE_DISPLAY_STORAGE_KEY = 'tianshu_wb_sql_tree_display_v1';

interface TreeDisplayPrefs {
  showTableComment: boolean;
  showColumnComment: boolean;
  showColumnType: boolean;
}

function loadSavedTreeDisplayPrefs(): TreeDisplayPrefs {
  const defaults: TreeDisplayPrefs = {
    showTableComment: true,
    showColumnComment: true,
    showColumnType: false
  };
  try {
    const raw = window.localStorage.getItem(TREE_DISPLAY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TreeDisplayPrefs>;
      return {
        showTableComment: typeof parsed.showTableComment === 'boolean' ? parsed.showTableComment : true,
        showColumnComment: typeof parsed.showColumnComment === 'boolean' ? parsed.showColumnComment : true,
        showColumnType: typeof parsed.showColumnType === 'boolean' ? parsed.showColumnType : false
      };
    }
  } catch {}
  return defaults;
}

const treeDisplayPrefs = ref<TreeDisplayPrefs>(loadSavedTreeDisplayPrefs());

function updateTreeDisplayPref(key: keyof TreeDisplayPrefs, val: boolean) {
  treeDisplayPrefs.value = { ...treeDisplayPrefs.value, [key]: val };
  try {
    window.localStorage.setItem(TREE_DISPLAY_STORAGE_KEY, JSON.stringify(treeDisplayPrefs.value));
  } catch {}
}

function loadSavedEditorTheme(): SqlEditorThemeKey {
  try {
    const saved = window.localStorage.getItem(EDITOR_THEME_STORAGE_KEY);
    if (saved === 'catppuccin' || saved === 'tokyo-night' || saved === 'one-dark' || saved === 'classic') {
      return saved;
    }
  } catch {}
  return 'catppuccin';
}

const editorTheme = ref<SqlEditorThemeKey>(loadSavedEditorTheme());

function handleEditorThemeChange(val: SqlEditorThemeKey) {
  editorTheme.value = val;
  try {
    window.localStorage.setItem(EDITOR_THEME_STORAGE_KEY, val);
  } catch {}
}

const resultPaneOpen = ref(false);
const verticalSplitSize = ref(0.48);
const overviewKeyword = ref('');

// 右侧内嵌停靠面板
const rightPanel = ref<RightPanelType>('none');
const rightPanelWidth = ref(typeof window !== 'undefined' && window.innerWidth < 1480 ? 328 : 364);
const resizingRight = ref(false);

const inspectedPayload = ref<RowInspectPayload | null>(null);
const inspectorModalOpen = ref(false);

const ddlLoading = ref(false);
const ddlTitle = ref('');
const ddlContent = ref('');

const treeMenuShow = ref(false);
const treeMenuX = ref(0);
const treeMenuY = ref(0);
const treeMenuNode = ref<TreeOption | null>(null);

const tabMenuShow = ref(false);
const tabMenuX = ref(0);
const tabMenuY = ref(0);
const tabMenuTargetId = ref('');

const saveModalVisible = ref(false);
const savingScript = ref(false);
const saveForm = ref({
  scriptName: '',
  folderId: 0 as CommonType.IdType,
  scopeType: 'PERSONAL' as Api.Workbench.ScopeType,
  description: ''
});

const folderModalVisible = ref(false);
const savingFolder = ref(false);
const folderForm = ref({
  folderName: '',
  scopeType: 'PERSONAL' as Api.Workbench.ScopeType
});

// ==================== 辅助工具 ====================

function getDatasourceTypeById(dsId: CommonType.IdType | null | undefined): string {
  if (!dsId) return 'postgresql';
  const cached = schemaCache.value[String(dsId)];
  if (cached?.dsType) return cached.dsType;
  const hit = datasources.value.find(d => String(d.id) === String(dsId));
  return hit?.dsType || 'postgresql';
}

function getDatasourceNameById(dsId: CommonType.IdType | null | undefined): string {
  if (!dsId) return '';
  const hit = datasources.value.find(d => String(d.id) === String(dsId));
  return hit?.label || '';
}

function getTabContextText(tab: ConsoleTabState): string {
  return getTabContextLabel(tab, tabs.value, getDatasourceNameById);
}

function getTabTooltipText(tab: ConsoleTabState): string {
  return getTabTooltip(tab, getDatasourceNameById);
}

function isTablePinned(
  dsId: CommonType.IdType | null | undefined,
  tableName: string,
  dbName?: string,
  schemaName?: string
): boolean {
  return matchesPinnedTableScope(pins.value, dsId, tableName, dbName, schemaName);
}

const activeTab = computed(() => tabs.value.find(t => t.id === activeTabId.value) || tabs.value[0] || null);

const activeDatasourceMeta = computed(() => {
  const dsId = activeTab.value?.dsId;
  if (!dsId) return null;
  return datasources.value.find(d => String(d.id) === String(dsId)) || null;
});

const activeSchemaTables = computed<SqlSchemaTableMeta[]>(() => {
  const dsId = activeTab.value?.dsId;
  if (!dsId) return [];
  const ctx = schemaCache.value[String(dsId)];
  return ctx?.tables || [];
});

const activeSchemaOptions = computed(() => {
  const dsId = activeTab.value?.dsId;
  if (!dsId) return [];
  const ctx = schemaCache.value[String(dsId)];
  const uniq = Array.from(new Set((ctx?.tables || []).map(t => t.schemaName).filter(Boolean)));
  return uniq.map(s => ({ label: s, value: s }));
});

const datasourceSelectOptions = computed(() =>
  datasources.value.map(d => ({
    label: d.label,
    value: d.id,
    dsType: d.dsType || 'postgresql'
  }))
);

function renderDatasourceSelectLabel(option: SelectOption) {
  const dsType = String((option as { dsType?: string }).dsType || 'postgresql');
  return h('div', { class: 'flex min-w-0 items-center gap-6px' }, [
    h(DbBrandIcon, { kind: 'datasource', dsType, size: 16 }),
    h('span', { class: 'truncate' }, String(option.label || ''))
  ]);
}

const activeDialect = computed(() => getDatasourceTypeById(activeTab.value?.dsId));

const latestStatementError = computed(() => {
  const results = activeTab.value?.results || [];
  const errItem = results.find(r => r.status === 'FAILED' || r.status === 'BLOCKED');
  return errItem?.message || '';
});

const effectiveCanExport = computed(
  () => canExportPerm.value && (subjectProfile.value ? subjectProfile.value.canExport : true)
);

const pageSizeOptions = computed(() => {
  const max = subjectProfile.value?.maxPageSize || 1000;
  return [50, 200, 500, 1000].filter(v => v <= max).map(v => ({ label: `${v} 行/页`, value: v }));
});

const codeModeOptions = [
  { label: '原码', value: '0' },
  { label: '中文名', value: '1' },
  { label: '原码/中文', value: '2' }
];

const useEmbeddedRightPanel = computed(() => viewportWidth.value >= 1180);

const aiShowProp = computed({
  get: () => rightPanel.value === 'ai',
  set: val => {
    rightPanel.value = val ? 'ai' : 'none';
  }
});

const formattedInspectorVal = computed(() => {
  const raw = inspectedPayload.value?.cellValue;
  if (raw === null || raw === undefined) return 'NULL';
  const str = String(raw);
  const trimmed = str.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return str;
    }
  }
  return str;
});

const isInspectorJson = computed(() => {
  const raw = inspectedPayload.value?.cellValue;
  if (raw === null || raw === undefined) return false;
  const trimmed = String(raw).trim();
  if (!((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
    return false;
  }
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
});

const overviewTables = computed(() => {
  const tab = activeTab.value;
  if (!tab || tab.kind !== 'TABLE_OVERVIEW' || !tab.dsId) return [];
  const ctx = schemaCache.value[String(tab.dsId)];
  const list = ctx?.tables || [];
  const kw = overviewKeyword.value.trim().toLowerCase();
  return list.filter(t => {
    if (tab.schemaName && t.schemaName && t.schemaName.toLowerCase() !== tab.schemaName.toLowerCase()) {
      return false;
    }
    if (!kw) return true;
    return t.tableName.toLowerCase().includes(kw) || (t.displayName || '').toLowerCase().includes(kw);
  });
});

// ==================== 草稿与标签管理 ====================

function persistDrafts() {
  try {
    const slim = tabs.value.slice(0, 16).map(t => ({
      id: t.id,
      kind: t.kind,
      title: t.title,
      pinned: Boolean(t.pinned),
      scriptId: t.scriptId || null,
      dsId: t.dsId,
      dbName: t.dbName,
      schemaName: t.schemaName,
      tableName: t.tableName || '',
      tableId: t.tableId || null,
      whereClause: t.whereClause || '',
      orderByClause: t.orderByClause || '',
      sql: t.sql,
      dirty: t.dirty,
      pageSize: t.pageSize,
      codeMode: t.codeMode
    }));
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ activeTabId: activeTabId.value, tabs: slim }));
    const { tenantId, userId } = getSnapshotIdentity();
    pruneWorkbenchTabSnapshots(
      tenantId,
      userId,
      slim.map(t => t.id)
    );
  } catch {
    // ignore storage errors
  }
}

function handleActiveDatasourceChange(nextDsId: CommonType.IdType | null) {
  const tab = activeTab.value;
  if (!tab) return;
  tab.dsId = nextDsId;
  tab.dbName = '';
  tab.schemaName = '';
  persistDrafts();
}

async function ensureSchemaLoaded(dsId: CommonType.IdType | null) {
  if (!dsId) return null;
  const key = String(dsId);
  if (schemaCache.value[key]) return schemaCache.value[key];
  const { data, error } = await fetchWorkbenchSchemaContext(dsId);
  if (!error && data) {
    schemaCache.value = { ...schemaCache.value, [key]: data };
    return data;
  }
  return null;
}

function restoreDrafts() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.tabs) && parsed.tabs.length > 0) {
      const { tenantId, userId } = getSnapshotIdentity();
      const snapshots = loadWorkbenchResultSnapshots<Api.Workbench.StatementResult>(tenantId, userId);
      tabs.value = parsed.tabs.map((item: any) => {
        const snap = item?.id ? snapshots[String(item.id)] : undefined;
        const restoredResults = snap && !snap.skippedHighSensitivity && Array.isArray(snap.results) ? snap.results : [];
        return {
          ...item,
          kind: item.kind || 'SQL',
          results: restoredResults,
          snapshotRestoredAt: restoredResults.length > 0 && snap ? snap.savedAt : null,
          snapshotSkippedLevel: snap?.skippedHighSensitivity ? snap.maxSensitivityLevel || 'L4' : ''
        };
      });
      activeTabId.value = parsed.activeTabId || tabs.value[0].id;
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function createTab(init?: Partial<ConsoleTabState>) {
  const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const kind: TabKind = init?.kind || 'SQL';
  const inheritedActive = init?.dsId === undefined && activeTab.value ? activeTab.value : null;
  const defaultDs = init?.dsId ?? inheritedActive?.dsId ?? datasources.value[0]?.id ?? null;
  const defaultDb = init?.dbName !== undefined ? init.dbName : inheritedActive?.dbName || '';
  const defaultSchema = init?.schemaName !== undefined ? init.schemaName : inheritedActive?.schemaName || '';
  const defaultTitle =
    init?.title || (kind === 'SQL' ? nextConsoleTabTitle(tabs.value, defaultDs) : init?.tableName || '表数据');
  const tab: ConsoleTabState = {
    id,
    kind,
    title: defaultTitle,
    pinned: Boolean(init?.pinned),
    scriptId: init?.scriptId ?? null,
    dsId: defaultDs,
    dbName: defaultDb,
    schemaName: defaultSchema,
    tableName: init?.tableName || '',
    tableId: init?.tableId ?? null,
    whereClause: init?.whereClause || '',
    orderByClause: init?.orderByClause || '',
    sql: init?.sql ?? '-- 输入只读 SELECT 查询，按 Ctrl/Cmd + Enter 执行\n',
    dirty: Boolean(init?.dirty),
    pageSize: init?.pageSize || Math.min(200, subjectProfile.value?.maxPageSize || 200),
    codeMode: init?.codeMode || '0',
    results: []
  };
  tabs.value.push(tab);
  activeTabId.value = id;
  if (tab.dsId) ensureSchemaLoaded(tab.dsId);
  if (kind === 'SQL') {
    resultPaneOpen.value = false;
  }
  persistDrafts();
  return tab;
}

function closeTab(tabId: string) {
  const idx = tabs.value.findIndex(t => t.id === tabId);
  if (idx < 0) return;
  const target = tabs.value[idx];
  if (target.pinned) {
    message.info('该标签页已固定，请先取消固定后再关闭');
    return;
  }
  if (tabs.value.length <= 1) {
    message.info('至少保留一个工作区标签页');
    return;
  }
  closedTabStack.value = [{ ...target, results: [] }, ...closedTabStack.value].slice(0, 15);
  tabs.value.splice(idx, 1);
  if (activeTabId.value === tabId) {
    activeTabId.value = tabs.value[Math.max(0, idx - 1)].id;
  }
  persistDrafts();
}

function reopenLastClosedTab() {
  const last = closedTabStack.value.shift();
  if (!last) {
    message.info('暂无最近关闭的标签页');
    return;
  }
  const restored = { ...last, id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}` };
  tabs.value.push(restored);
  activeTabId.value = restored.id;
  persistDrafts();
}

function startRenameTab(tab: ConsoleTabState) {
  if (tab.kind !== 'SQL') return;
  renamingTabId.value = tab.id;
  renamingTitle.value = tab.title;
}

function commitRenameTab() {
  const tab = tabs.value.find(t => t.id === renamingTabId.value);
  if (tab && renamingTitle.value.trim()) {
    tab.title = renamingTitle.value.trim();
    persistDrafts();
  }
  renamingTabId.value = '';
}

function openTabContextMenu(e: MouseEvent, tabId: string) {
  e.preventDefault();
  tabMenuTargetId.value = tabId;
  tabMenuX.value = e.clientX;
  tabMenuY.value = e.clientY;
  tabMenuShow.value = true;
}

const tabContextOptions = computed<DropdownOption[]>(() => {
  const target = tabs.value.find(t => t.id === tabMenuTargetId.value);
  const opts: DropdownOption[] = [];
  if (target?.kind === 'SQL') {
    opts.push({ label: '重命名标签页', key: 'rename' });
  }
  opts.push(
    { label: target?.pinned ? '取消固定标签页' : '固定标签页 (Pin)', key: 'toggle_pin' },
    { label: '复制标签页', key: 'duplicate' },
    { type: 'divider', key: 'd1' },
    { label: '关闭当前', key: 'close_self', disabled: Boolean(target?.pinned) },
    { label: '关闭其他未固定标签', key: 'close_others' },
    { label: '关闭左侧未固定标签', key: 'close_left' },
    { label: '关闭右侧未固定标签', key: 'close_right' },
    { type: 'divider', key: 'd2' },
    {
      label: `重新打开最近关闭 (${closedTabStack.value.length})`,
      key: 'reopen',
      disabled: closedTabStack.value.length === 0
    }
  );
  return opts;
});

function handleTabMenuSelect(key: string) {
  tabMenuShow.value = false;
  const idx = tabs.value.findIndex(t => t.id === tabMenuTargetId.value);
  const target = idx >= 0 ? tabs.value[idx] : null;
  if (key === 'reopen') {
    reopenLastClosedTab();
    return;
  }
  if (!target) return;
  if (key === 'rename') {
    startRenameTab(target);
  } else if (key === 'toggle_pin') {
    target.pinned = !target.pinned;
    tabs.value = [...tabs.value.filter(t => t.pinned), ...tabs.value.filter(t => !t.pinned)];
    persistDrafts();
  } else if (key === 'duplicate') {
    createTab({ ...target, title: `${target.title} 副本`, pinned: false, scriptId: null });
  } else if (key === 'close_self') {
    closeTab(target.id);
  } else if (key === 'close_others') {
    tabs.value = tabs.value.filter(t => t.id === target.id || t.pinned);
    activeTabId.value = target.id;
    persistDrafts();
  } else if (key === 'close_left') {
    tabs.value = tabs.value.filter((t, i) => i >= idx || t.pinned);
    persistDrafts();
  } else if (key === 'close_right') {
    tabs.value = tabs.value.filter((t, i) => i <= idx || t.pinned);
    persistDrafts();
  }
}

const filteredAllTabs = computed(() => {
  const kw = tabSearchKeyword.value.trim().toLowerCase();
  if (!kw) return tabs.value;
  return tabs.value.filter(t =>
    [t.title, t.tableName || '', t.dbName || '', t.schemaName || '', getTabContextText(t)]
      .join(' ')
      .toLowerCase()
      .includes(kw)
  );
});

// ==================== SQL 执行、表数据直看、格式化与导出 ====================

function buildQuickSelectSql(tableName: string, schemaName?: string, limit = 50) {
  const qualified = schemaName && schemaName !== 'default' ? `${schemaName}.${tableName}` : tableName;
  return `SELECT *\nFROM ${qualified}\nLIMIT ${limit};`;
}

function buildTableDataSql(tableName: string, schemaName = '', whereClause = '', orderByClause = '') {
  const qualified = schemaName && schemaName !== 'default' ? `${schemaName}.${tableName}` : tableName;
  const parts = [`SELECT * FROM ${qualified}`];
  if (whereClause.trim()) parts.push(`WHERE ${whereClause.trim()}`);
  if (orderByClause.trim()) parts.push(`ORDER BY ${orderByClause.trim()}`);
  return parts.join(' ');
}

async function runSql(customSql?: string, explainOnly = false, pageNum = 1, targetTab?: ConsoleTabState) {
  const tab = targetTab || activeTab.value;
  if (!tab) return;
  if (!tab.dsId) {
    message.warning('请先选择目标数据源');
    return;
  }
  const sqlToRun = (
    customSql ??
    (tab.kind === 'SQL' ? editorRef.value?.getStatementAtCursor() : tab.sql) ??
    tab.sql
  ).trim();
  if (!sqlToRun) {
    message.warning('请输入可执行的 SQL 语句');
    return;
  }
  const qid = `wbq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  activeQueryId.value = qid;
  running.value = true;
  if (tab.kind === 'SQL') {
    resultPaneOpen.value = true;
  }
  try {
    const payload: Api.Workbench.SqlExecuteParams = {
      dsId: tab.dsId,
      dbName: tab.dbName || undefined,
      schemaName: tab.schemaName || undefined,
      sql: sqlToRun,
      queryId: qid,
      pageNum,
      pageSize: tab.pageSize,
      codeMode: tab.codeMode,
      explainOnly
    };
    const { data, error } = explainOnly
      ? await fetchWorkbenchExplainSql(payload)
      : await fetchWorkbenchExecuteSql(payload);
    if (!error && data) {
      tab.results = data.results || [];
      tab.snapshotRestoredAt = null;
      tab.snapshotSkippedLevel = '';
      const { tenantId, userId } = getSnapshotIdentity();
      saveWorkbenchTabSnapshot(tenantId, userId, tab.id, tab.results);
      if (data.subjectBrief) subjectProfile.value = data.subjectBrief;
      const blocked = tab.results.find(r => r.status === 'BLOCKED');
      if (blocked) {
        message.warning(blocked.message);
      }
      if (leftPanel.value === 'history' || rightPanel.value === 'history') {
        loadHistory();
      }
    }
  } finally {
    running.value = false;
    activeQueryId.value = '';
  }
}

function openTableDataTab(
  dsId: CommonType.IdType,
  tableName: string,
  dbName = '',
  schemaName = '',
  tableId?: CommonType.IdType | null
) {
  const existing = tabs.value.find(t => isSameTableDataTarget(t, dsId, dbName, schemaName, tableName));
  if (existing) {
    activeTabId.value = existing.id;
    if (!existing.results.length && canExecute.value) {
      runSql(
        buildTableDataSql(tableName, schemaName, existing.whereClause, existing.orderByClause),
        false,
        1,
        existing
      );
    }
    return;
  }
  const sqlText = buildTableDataSql(tableName, schemaName);
  const tab = createTab({
    kind: 'TABLE_DATA',
    title: tableName,
    dsId,
    dbName,
    schemaName,
    tableName,
    tableId: tableId ?? null,
    whereClause: '',
    orderByClause: '',
    sql: sqlText,
    dirty: false
  });
  if (canExecute.value) {
    runSql(sqlText, false, 1, tab);
  }
}

async function openTableOverviewTab(dsId: CommonType.IdType, schemaName = '', dbName = '') {
  await ensureSchemaLoaded(dsId);
  const title = schemaName ? `表总览 · ${schemaName}` : `表总览 · ${dbName || '全部'}`;
  const existing = tabs.value.find(t => isSameOverviewTarget(t, dsId, dbName, schemaName));
  if (existing) {
    activeTabId.value = existing.id;
    return;
  }
  overviewKeyword.value = '';
  createTab({
    kind: 'TABLE_OVERVIEW',
    title,
    dsId,
    dbName,
    schemaName,
    sql: '',
    dirty: false
  });
}

function openTableQuery(dsId: CommonType.IdType, tableName: string, dbName = '', schemaName = '', autoRun = false) {
  const sqlText = buildQuickSelectSql(tableName, schemaName, 50);
  const tab = createTab({
    kind: 'SQL',
    title: `${tableName}.sql`,
    dsId,
    dbName,
    schemaName,
    sql: sqlText,
    dirty: false
  });
  if (autoRun && canExecute.value) {
    setTimeout(() => runSql(sqlText, false, 1, tab), 80);
  }
}

function handleTableRefresh(whereClause: string, orderByClause: string, pageNum: number) {
  const tab = activeTab.value;
  if (!tab || tab.kind !== 'TABLE_DATA' || !tab.tableName) return;
  tab.whereClause = whereClause;
  tab.orderByClause = orderByClause;
  tab.sql = buildTableDataSql(tab.tableName, tab.schemaName, whereClause, orderByClause);
  persistDrafts();
  runSql(tab.sql, false, pageNum, tab);
}

function handleSqlQueryOptionChange() {
  persistDrafts();
  const tab = activeTab.value;
  if (tab && tab.kind === 'SQL' && tab.results.length > 0 && canExecute.value && !running.value) {
    runSql(undefined, false, 1, tab);
  }
}

function handleConvertTableToSql(sql: string) {
  const tab = activeTab.value;
  if (!tab) return;
  createTab({
    kind: 'SQL',
    title: tab.tableName ? `${tab.tableName}.sql` : nextConsoleTabTitle(tabs.value, tab.dsId),
    dsId: tab.dsId,
    dbName: tab.dbName,
    schemaName: tab.schemaName,
    sql: sql.endsWith(';') ? sql : `${sql};`,
    dirty: false
  });
}

async function handleCancelRunning() {
  if (!activeQueryId.value) return;
  const { data, error } = await fetchWorkbenchCancelQuery(activeQueryId.value);
  if (!error) {
    message.warning(data ? '已发送查询中止信号' : '当前查询已结束');
  }
}

async function handleFormatSql() {
  const tab = activeTab.value;
  if (!tab || tab.kind !== 'SQL' || !tab.sql.trim()) return;
  formatting.value = true;
  try {
    const { data, error } = await fetchWorkbenchFormatSql({
      dsType: activeDialect.value,
      sql: tab.sql
    });
    if (!error && typeof data === 'string') {
      tab.sql = data;
      tab.dirty = true;
      persistDrafts();
      message.success('SQL 已格式化');
    }
  } finally {
    formatting.value = false;
  }
}

async function handlePasteInClause() {
  try {
    const count = await editorRef.value?.pasteAsInClause();
    if (count && count > 0) {
      message.success(`已转换并插入 ${count} 项 IN 条件值`);
    } else {
      message.warning('剪贴板为空或未授予读取权限');
    }
  } catch {
    message.warning('无法读取剪贴板内容，请检查浏览器权限');
  }
}

async function handleExportStatement(statement: Api.Workbench.StatementResult, format: Api.Workbench.ExportFormat) {
  const tab = activeTab.value;
  if (!tab || !tab.dsId) return;
  exporting.value = true;
  try {
    await downloadWorkbenchExportFile({
      dsId: tab.dsId,
      dbName: tab.dbName || undefined,
      schemaName: tab.schemaName || undefined,
      sql: statement.sql,
      format,
      codeMode: tab.codeMode,
      maxRows: Math.min(5000, Math.max(tab.pageSize, 1000)),
      fileName: tab.title
    });
    message.success(`已触发 ${format} 安全离线导出（已自动脱敏并嵌入防伪水印）`);
  } catch (e: any) {
    message.error(e?.message || '离线导出失败');
  } finally {
    exporting.value = false;
  }
}

function handleChangeResultPage(statementIndex: number, nextPage: number) {
  const tab = activeTab.value;
  if (!tab) return;
  const target = tab.results.find(r => r.index === statementIndex);
  if (target?.sql) {
    runSql(target.sql, false, nextPage, tab);
  }
}

// ==================== 右侧停靠面板 ====================

function toggleRightPanel(panel: Exclude<RightPanelType, 'none'>) {
  if (rightPanel.value === panel) {
    rightPanel.value = 'none';
    return;
  }
  rightPanel.value = panel;
  if (panel === 'history') {
    loadHistory();
  }
}

async function openTableDdl(tableId: CommonType.IdType, tableName: string) {
  ddlTitle.value = `${tableName} · 建表 DDL`;
  ddlContent.value = '';
  rightPanel.value = 'ddl';
  ddlLoading.value = true;
  try {
    const { data, error } = await fetchGetTableDdl(tableId, 'GOVERNED');
    if (!error && data) {
      ddlContent.value = data.ddl || '-- 暂无 DDL 快照';
    }
  } finally {
    ddlLoading.value = false;
  }
}

function handleInspectRow(payload: RowInspectPayload) {
  inspectedPayload.value = payload;
  if (useEmbeddedRightPanel.value) {
    rightPanel.value = 'inspector';
  } else {
    inspectorModalOpen.value = true;
  }
}

function handleApplyAiSql(sql: string) {
  const tab = activeTab.value;
  if (!sql.trim()) return;
  if (!tab || tab.kind !== 'SQL') {
    createTab({
      kind: 'SQL',
      title: 'AI 候选查询',
      dsId: tab?.dsId ?? datasources.value[0]?.id ?? null,
      dbName: tab?.dbName || '',
      schemaName: tab?.schemaName || '',
      sql,
      dirty: true
    });
    message.success('已新开标签页并填入候选 SQL，请人工核对后再点击执行');
    return;
  }
  tab.sql = sql;
  tab.dirty = true;
  persistDrafts();
  message.success('已回填候选 SQL 至编辑器，请人工核对后再点击「运行」');
}

function handleOpenAiSqlTab(sql: string, title?: string) {
  const tab = activeTab.value;
  createTab({
    kind: 'SQL',
    title: title || 'AI 候选查询',
    dsId: tab?.dsId ?? datasources.value[0]?.id ?? null,
    dbName: tab?.dbName || '',
    schemaName: tab?.schemaName || '',
    sql,
    dirty: true
  });
  message.success('已在新标签页填入候选 SQL，请核对后手动执行');
}

function handleOpenTableFromAi(qualifiedTable: string) {
  const tab = activeTab.value;
  if (!tab?.dsId) return;
  const parts = qualifiedTable.split('.');
  const tblName = parts.length > 1 ? parts[parts.length - 1] : qualifiedTable;
  const schName = parts.length > 1 ? parts[0] : tab.schemaName || '';
  openTableDataTab(tab.dsId, tblName, tab.dbName || '', schName);
}

async function handleAiDiagnose(sql: string, errorMsg: string) {
  if (!canUseAi.value) return;
  rightPanel.value = 'ai';
  await nextTick();
  aiPanelRef.value?.triggerQuickAction('FIX', sql, errorMsg);
}

async function handleAiOptimizeToolbar() {
  if (!canUseAi.value) return;
  const tab = activeTab.value;
  if (!tab || tab.kind !== 'SQL' || !tab.sql.trim()) {
    rightPanel.value = 'ai';
    return;
  }
  rightPanel.value = 'ai';
  await nextTick();
  aiPanelRef.value?.triggerQuickAction('OPTIMIZE', editorRef.value?.getStatementAtCursor() || tab.sql);
}

function handleOpenBiWithSql(sql: string) {
  if (!canViewBi.value) {
    message.warning('当前账号未授予自助 BI 看板访问权限');
    return;
  }
  const tab = activeTab.value;
  router.push({
    path: '/workbench/bi',
    query: {
      dsId: tab?.dsId ? String(tab.dsId) : undefined,
      sql: sql.slice(0, 1200)
    }
  });
}

function copyTextWithToast(text: string, label: string) {
  if (!text) return;
  window.navigator?.clipboard?.writeText(text);
  message.success(`已复制${label}`);
}

function startResizeLeft(e: MouseEvent) {
  e.preventDefault();
  resizingLeft.value = true;
  const startX = e.clientX;
  const startW = leftPanelWidth.value;
  const onMove = (mv: MouseEvent) => {
    const next = startW + (mv.clientX - startX);
    if (next < 110) {
      leftVisible.value = false;
      return;
    }
    leftPanelWidth.value = Math.min(440, Math.max(180, next));
  };
  const onUp = () => {
    resizingLeft.value = false;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

function startResizeRight(e: MouseEvent) {
  e.preventDefault();
  resizingRight.value = true;
  const startX = e.clientX;
  const startW = rightPanelWidth.value;
  const onMove = (mv: MouseEvent) => {
    const delta = startX - mv.clientX;
    rightPanelWidth.value = Math.min(560, Math.max(296, startW + delta));
  };
  const onUp = () => {
    resizingRight.value = false;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
}

// ==================== 左侧对象树 ====================

interface TreeNodeMeta {
  dsId?: CommonType.IdType;
  dsName?: string;
  dsType?: string;
  dbName?: string;
  schemaName?: string;
  tableName?: string;
  tableComment?: string;
  tableId?: CommonType.IdType;
  colType?: string;
  colComment?: string;
  isPk?: boolean;
}

function toTreeOption(node: Api.Metadata.CatalogTreeNode, parentMeta?: TreeNodeMeta): TreeOption {
  const isTable = node.nodeType === 'TABLE';
  const dsType = node.nodeType === 'DATASOURCE' ? node.dsType || 'postgresql' : parentMeta?.dsType || 'postgresql';
  const meta: TreeNodeMeta = {
    dsId: node.nodeType === 'DATASOURCE' ? node.id : (node.dsId ?? parentMeta?.dsId),
    dsName: node.nodeType === 'DATASOURCE' ? node.label : parentMeta?.dsName,
    dsType,
    dbName: node.nodeType === 'DATABASE' ? node.label : parentMeta?.dbName,
    schemaName: node.nodeType === 'SCHEMA' ? node.label : parentMeta?.schemaName,
    tableName: isTable ? node.label : parentMeta?.tableName,
    tableComment: isTable ? node.subLabel || '' : parentMeta?.tableComment,
    tableId: isTable ? node.id : parentMeta?.tableId
  };
  return {
    key: `${node.nodeType}:${node.id}`,
    label: node.label,
    isLeaf: false,
    raw: node,
    meta
  };
}

async function loadDatasourcesAndTree() {
  treeLoading.value = true;
  try {
    const [dsRes, profileRes, pinRes] = await Promise.all([
      fetchTreeDatasources(),
      fetchWorkbenchSubjectProfile(),
      fetchWorkbenchPins()
    ]);
    if (!dsRes.error && dsRes.data) {
      datasources.value = dsRes.data;
      treeData.value = dsRes.data.map(d => toTreeOption(d));
    }
    if (!profileRes.error && profileRes.data) {
      subjectProfile.value = profileRes.data;
    }
    if (!pinRes.error && pinRes.data) {
      pins.value = pinRes.data;
    }
  } finally {
    treeLoading.value = false;
  }
}

async function handleTreeLoad(option: TreeOption) {
  const raw = option.raw as Api.Metadata.CatalogTreeNode | undefined;
  const meta = option.meta as TreeNodeMeta | undefined;
  if (!raw) return;

  if (raw.nodeType === 'DATASOURCE') {
    const { data, error } = await fetchTreeDatabases(raw.id);
    option.children = !error && data ? data.map(item => toTreeOption(item, meta)) : [];
    ensureSchemaLoaded(raw.id);
  } else if (raw.nodeType === 'DATABASE') {
    const { data, error } = await fetchTreeSchemas(raw.id);
    option.children = !error && data ? data.map(item => toTreeOption(item, meta)) : [];
  } else if (raw.nodeType === 'SCHEMA') {
    const { data, error } = await fetchTreeTables(raw.id);
    const list = !error && data ? data : [];
    const sorted = [...list].sort((a, b) => {
      const aPin = isTablePinned(meta?.dsId, a.label, meta?.dbName, meta?.schemaName) ? 0 : 1;
      const bPin = isTablePinned(meta?.dsId, b.label, meta?.dbName, meta?.schemaName) ? 0 : 1;
      if (aPin !== bPin) return aPin - bPin;
      return a.label.localeCompare(b.label);
    });
    option.children = sorted.map(item => toTreeOption(item, meta));
  } else if (raw.nodeType === 'TABLE' && meta?.dsId) {
    const ctx = await ensureSchemaLoaded(meta.dsId);
    const tbl = ctx?.tables.find(
      t => String(t.tableId) === String(raw.id) || t.tableName.toLowerCase() === raw.label.toLowerCase()
    );
    option.children = (tbl?.columns || []).map((c, idx) => ({
      key: `COLUMN:${raw.id}:${c.name}:${idx}`,
      label: c.name,
      isLeaf: true,
      raw: { nodeType: 'COLUMN', id: `${raw.id}_${c.name}`, label: c.name },
      meta: {
        ...meta,
        colType: c.dataType,
        colComment: c.comment,
        isPk: c.pk
      }
    }));
  }
}

async function handleTogglePin(payload: {
  dsId: CommonType.IdType;
  dsName?: string;
  dbName?: string;
  schemaName?: string;
  tableName: string;
  tableId?: CommonType.IdType | null;
}) {
  const { data, error } = await fetchToggleWorkbenchPin({
    ...payload,
    assetType: 'TABLE'
  });
  if (!error) {
    message.success(data ? `已置顶表 ${payload.tableName}` : `已取消置顶 ${payload.tableName}`);
    const pinRes = await fetchWorkbenchPins();
    if (!pinRes.error && pinRes.data) pins.value = pinRes.data;
  }
}

function locateActiveTabInTree() {
  const tab = activeTab.value;
  if (!tab?.dsId) {
    message.info('当前标签页未绑定数据源');
    return;
  }
  leftPanel.value = 'assets';
  const dsKey = `DATASOURCE:${tab.dsId}`;
  treeSelectedKeys.value = [dsKey];
  if (!treeExpandedKeys.value.includes(dsKey)) {
    treeExpandedKeys.value = [...treeExpandedKeys.value, dsKey];
  }
  message.success(`已定位数据源：${activeDatasourceMeta.value?.label || tab.dsId}`);
}

/** 极简克制树图标：数据源沿用 DatasourceTypeIcon，库/模式/表/列统一 Lucide 圆润线性图标并按列数据类型智能区分 */
function renderTreePrefix({ option }: { option: TreeOption }) {
  const raw = option.raw as { nodeType?: string } | undefined;
  const meta = option.meta as TreeNodeMeta | undefined;
  const nt = raw?.nodeType || '';

  let iconKind: DbIconKind = 'folder';
  if (nt === 'DATASOURCE') iconKind = 'datasource';
  else if (nt === 'DATABASE') iconKind = 'database';
  else if (nt === 'SCHEMA') {
    iconKind = treeExpandedKeys.value.includes(String(option.key || '')) ? 'folder-open' : 'schema';
  } else if (nt === 'TABLE') {
    iconKind = isTablePinned(meta?.dsId, String(option.label || ''), meta?.dbName, meta?.schemaName)
      ? 'table-pin'
      : 'table';
  } else if (nt === 'COLUMN') {
    iconKind = meta?.isPk ? 'pk' : 'column';
  }

  return h(DbBrandIcon, {
    kind: iconKind,
    dsType: meta?.dsType || 'postgresql',
    colType: meta?.colType || '',
    size: nt === 'COLUMN' ? 14 : 15
  });
}

function renderTreeLabel({ option }: { option: TreeOption }) {
  const raw = option.raw as Api.Metadata.CatalogTreeNode | { nodeType?: string; subLabel?: string } | undefined;
  const meta = option.meta as TreeNodeMeta | undefined;
  const nt = raw?.nodeType || '';
  const count = Array.isArray(option.children) ? option.children.length : null;
  const prefs = treeDisplayPrefs.value;

  if (nt === 'COLUMN') {
    const colLabel = String(option.label || '');
    const colComment = (meta?.colComment || '').trim();
    const showComment = prefs.showColumnComment && Boolean(colComment);
    const showType = prefs.showColumnType && Boolean(meta?.colType);
    const colTitle = [colLabel, meta?.colType ? `(${meta.colType})` : '', colComment].filter(Boolean).join(' · ');
    return h('div', { class: 'flex min-w-0 w-full items-center gap-6px text-12px', title: colTitle }, [
      h(
        'span',
        {
          class:
            showComment || showType
              ? 'shrink-0 max-w-132px truncate font-mono text-slate-700 dark:text-slate-200'
              : 'min-w-0 flex-1 truncate font-mono text-slate-700 dark:text-slate-200'
        },
        colLabel
      ),
      showComment
        ? h('span', { class: 'min-w-0 flex-1 truncate text-11.5px text-slate-500 dark:text-slate-400' }, colComment)
        : null,
      showType
        ? h(
            'span',
            {
              class: `${showComment ? 'shrink-0' : 'ml-auto shrink-0'} max-w-68px truncate text-11px text-slate-500 uppercase font-mono dark:text-slate-400`
            },
            meta?.colType
          )
        : null
    ]);
  }

  if (nt === 'TABLE') {
    const tblLabel = String(option.label || '');
    const tblComment = (meta?.tableComment || raw?.subLabel || '').trim();
    const showComment = prefs.showTableComment && Boolean(tblComment) && tblComment !== tblLabel;
    const tblTitle = [tblLabel, tblComment && tblComment !== tblLabel ? tblComment : ''].filter(Boolean).join(' · ');
    return h('div', { class: 'flex min-w-0 w-full items-center gap-6px text-12.5px', title: tblTitle }, [
      h(
        'span',
        {
          class: showComment
            ? 'shrink-0 max-w-132px truncate text-slate-700 dark:text-slate-200'
            : 'min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200'
        },
        tblLabel
      ),
      showComment
        ? h('span', { class: 'min-w-0 flex-1 truncate text-11.5px text-slate-500 dark:text-slate-400' }, tblComment)
        : null,
      count !== null
        ? h('span', { class: 'shrink-0 text-11px text-slate-500 tabular-nums dark:text-slate-400' }, String(count))
        : null
    ]);
  }

  return h('div', { class: 'flex min-w-0 items-center gap-5px text-12.5px' }, [
    h(
      'span',
      {
        class: `truncate ${nt === 'DATASOURCE' ? 'font-600 text-slate-800 dark:text-slate-100' : 'text-slate-700 dark:text-slate-200'}`
      },
      String(option.label || '')
    ),
    count !== null && nt !== 'COLUMN'
      ? h('span', { class: 'shrink-0 text-11px text-slate-500 tabular-nums dark:text-slate-400' }, String(count))
      : null
  ]);
}

function renderTreeSuffix({ option }: { option: TreeOption }) {
  const raw = option.raw as Api.Metadata.CatalogTreeNode | undefined;
  const meta = option.meta as TreeNodeMeta | undefined;
  if (!raw || raw.nodeType !== 'TABLE' || !meta?.dsId) return null;
  const pinned = isTablePinned(meta.dsId, raw.label, meta.dbName, meta.schemaName);

  return h(
    'div',
    {
      class: 'wb-tree-hover-actions flex items-center gap-2px',
      onClick: (e: MouseEvent) => e.stopPropagation()
    },
    [
      h(
        'button',
        {
          type: 'button',
          class: 'wb-mini-action',
          title: '打开表数据（直看/直编）',
          onClick: () => openTableDataTab(meta.dsId!, raw.label, meta.dbName || '', meta.schemaName || '', raw.id)
        },
        [h(IconLucideTable2, { class: 'h-13px w-13px' })]
      ),
      h(
        'button',
        {
          type: 'button',
          class: `wb-mini-action ${pinned ? 'text-amber-500' : ''}`,
          title: pinned ? '取消置顶' : '置顶表',
          onClick: () =>
            handleTogglePin({
              dsId: meta.dsId!,
              dsName: meta.dsName,
              dbName: meta.dbName,
              schemaName: meta.schemaName,
              tableName: raw.label,
              tableId: raw.id
            })
        },
        [h(IconLucidePin, { class: pinned ? 'h-13px w-13px fill-amber-500/25' : 'h-13px w-13px' })]
      )
    ]
  );
}

function createTreeNodeProps({ option }: { option: TreeOption }) {
  return {
    onClick() {
      const raw = option.raw as Api.Metadata.CatalogTreeNode | undefined;
      if (raw?.nodeType === 'TABLE' && rightPanel.value === 'ddl') {
        openTableDdl(raw.id, raw.label);
      }
    },
    onDblclick(e: MouseEvent) {
      e.stopPropagation();
      const raw = option.raw as Api.Metadata.CatalogTreeNode | undefined;
      const meta = option.meta as TreeNodeMeta | undefined;
      if (!raw || !meta?.dsId) return;
      if (raw.nodeType === 'TABLE') {
        openTableDataTab(meta.dsId, raw.label, meta.dbName || '', meta.schemaName || '', raw.id);
      } else if (raw.nodeType === 'SCHEMA') {
        openTableOverviewTab(meta.dsId, raw.label, meta.dbName || '');
      }
    },
    onContextmenu(e: MouseEvent) {
      e.preventDefault();
      e.stopPropagation();
      treeMenuNode.value = option;
      treeMenuX.value = e.clientX;
      treeMenuY.value = e.clientY;
      treeMenuShow.value = true;
    }
  };
}

const treeContextOptions = computed<DropdownOption[]>(() => {
  const opt = treeMenuNode.value;
  if (!opt) return [];
  const raw = opt.raw as { nodeType?: string; label?: string } | undefined;
  const meta = opt.meta as TreeNodeMeta | undefined;
  const nt = raw?.nodeType || '';

  if (nt === 'TABLE') {
    const pinned = isTablePinned(meta?.dsId, String(opt.label || ''), meta?.dbName, meta?.schemaName);
    const list: DropdownOption[] = [
      { label: '打开表数据（直看/直编）', key: 'open_table_data' },
      { label: '新建 SQL 查询标签', key: 'new_sql_table' },
      { label: '查看表 DDL（右侧）', key: 'view_ddl' },
      { label: pinned ? '取消置顶表' : '置顶常用表 (Pin)', key: 'toggle_pin' },
      { type: 'divider', key: 'd1' },
      { label: '复制表名', key: 'copy_name' },
      { label: '复制全限定表名', key: 'copy_fqn' }
    ];
    const extra: DropdownOption[] = [];
    if (canDesignDdl.value) extra.push({ label: '贯标改表 / 质检导入', key: 'goto_designer' });
    if (canViewLineage.value) extra.push({ label: '查看血缘影响图谱', key: 'goto_lineage' });
    if (canExploreMetadata.value) extra.push({ label: '前往元数据探索', key: 'goto_explorer' });
    if (extra.length) list.push({ type: 'divider', key: 'd2' }, ...extra);
    return list;
  }

  if (nt === 'SCHEMA' || nt === 'DATABASE') {
    const list: DropdownOption[] = [
      { label: '查看所有表总览', key: 'open_overview' },
      { label: '新建 SQL 查询标签', key: 'new_sql_scope' },
      { label: '复制名称', key: 'copy_name' }
    ];
    if (canViewEr.value) list.push({ label: '查看 ER 实体关系图', key: 'goto_er' });
    if (canDesignDdl.value) list.push({ label: 'Schema 结构比对', key: 'goto_designer' });
    return list;
  }

  if (nt === 'DATASOURCE') {
    const list: DropdownOption[] = [
      { label: '新建 SQL 查询标签', key: 'new_sql_scope' },
      { label: '查看所有表总览', key: 'open_overview' },
      { label: '复制数据源名称', key: 'copy_name' },
      { label: '刷新资产树', key: 'refresh_tree' }
    ];
    if (canViewEr.value) list.push({ label: '查看 ER 实体关系图', key: 'goto_er' });
    if (canExploreMetadata.value) list.push({ label: '前往元数据探索', key: 'goto_explorer' });
    return list;
  }

  return [{ label: '复制列名', key: 'copy_name' }];
});

function handleTreeMenuSelect(key: string) {
  treeMenuShow.value = false;
  const opt = treeMenuNode.value;
  if (!opt) return;
  const raw = opt.raw as Api.Metadata.CatalogTreeNode | undefined;
  const meta = opt.meta as TreeNodeMeta | undefined;
  const label = String(opt.label || '');

  if (key === 'open_table_data' && meta?.dsId) {
    openTableDataTab(meta.dsId, label, meta.dbName || '', meta.schemaName || '', raw?.id);
  } else if (key === 'new_sql_table' && meta?.dsId) {
    openTableQuery(meta.dsId, label, meta.dbName || '', meta.schemaName || '', false);
  } else if (key === 'view_ddl' && raw?.id) {
    openTableDdl(raw.id, label);
  } else if (key === 'toggle_pin' && meta?.dsId) {
    handleTogglePin({
      dsId: meta.dsId,
      dsName: meta.dsName,
      dbName: meta.dbName,
      schemaName: meta.schemaName,
      tableName: label,
      tableId: raw?.id
    });
  } else if (key === 'copy_name') {
    copyTextWithToast(label, '对象名称');
  } else if (key === 'copy_fqn') {
    const fqn = meta?.schemaName && meta.schemaName !== 'default' ? `${meta.schemaName}.${label}` : label;
    copyTextWithToast(fqn, '全限定名');
  } else if (key === 'open_overview' && meta?.dsId) {
    openTableOverviewTab(meta.dsId, raw?.nodeType === 'SCHEMA' ? label : '', meta.dbName || '');
  } else if (key === 'new_sql_scope' && meta?.dsId) {
    createTab({
      kind: 'SQL',
      dsId: meta.dsId,
      dbName: meta.dbName || '',
      schemaName: raw?.nodeType === 'SCHEMA' ? label : meta.schemaName || ''
    });
  } else if (key === 'refresh_tree') {
    loadDatasourcesAndTree();
  } else if (key === 'goto_er' && meta?.dsId) {
    router.push({
      path: '/workbench/er',
      query: { dsId: String(meta.dsId), schemaName: meta.schemaName || undefined }
    });
  } else if (key === 'goto_designer' && meta?.dsId) {
    router.push({
      path: '/workbench/designer',
      query: { dsId: String(meta.dsId), tableName: raw?.nodeType === 'TABLE' ? label : undefined }
    });
  } else if (key === 'goto_lineage' && raw?.id) {
    router.push({ path: '/governance/lineage', query: { tableId: String(raw.id) } });
  } else if (key === 'goto_explorer' && meta?.dsId) {
    router.push({ path: '/metadata/explorer', query: { dsId: String(meta.dsId) } });
  }
}

const filteredTreeState = computed(() => {
  const kw = treeSearch.value.trim().toLowerCase();
  if (!kw) return { nodes: treeData.value, hits: 0 };
  let hits = 0;
  const filterNodes = (nodes: TreeOption[]): TreeOption[] => {
    const out: TreeOption[] = [];
    for (const n of nodes) {
      const children = Array.isArray(n.children) ? filterNodes(n.children) : undefined;
      const meta = n.meta as TreeNodeMeta | undefined;
      const raw = n.raw as { subLabel?: string } | undefined;
      const hit = [n.label, meta?.tableComment, meta?.colComment, raw?.subLabel]
        .filter(Boolean)
        .some(text => String(text).toLowerCase().includes(kw));
      if (hit) hits += 1;
      if (hit || (children && children.length > 0)) {
        out.push({ ...n, children });
      }
    }
    return out;
  };
  return { nodes: filterNodes(treeData.value), hits };
});

const leftPanelDropdownOptions: DropdownOption[] = [
  { label: '数据源对象', key: 'assets' },
  { label: '已保存脚本', key: 'scripts' },
  { label: '执行历史', key: 'history' }
];

const sqlEditToolsOptions: DropdownOption[] = [
  { label: '切换大小写 (Ctrl + Shift + U)', key: 'toggle_case' },
  { label: '注释 / 取消注释行 (Ctrl + /)', key: 'toggle_comment' },
  { label: '剪贴板多行粘贴为 SQL IN (...)', key: 'paste_in' }
];

function handleSqlEditToolSelect(key: string) {
  if (key === 'toggle_case') editorRef.value?.toggleCase();
  else if (key === 'toggle_comment') editorRef.value?.toggleComment();
  else if (key === 'paste_in') handlePasteInClause();
}

const leftPanelLabel = computed(() => {
  if (leftPanel.value === 'scripts') return '已保存脚本';
  if (leftPanel.value === 'history') return '执行历史';
  return '数据源对象';
});

// ==================== 脚本库 & 历史 ====================

async function loadScriptsAndFolders() {
  scriptLoading.value = true;
  try {
    const scopeParam = scriptScope.value === 'ALL' ? undefined : scriptScope.value;
    const [fRes, sRes] = await Promise.all([
      fetchWorkbenchFolders(scopeParam),
      fetchWorkbenchScripts({
        scopeType: scopeParam,
        keyword: scriptKeyword.value.trim() || undefined
      })
    ]);
    if (!fRes.error && fRes.data) folders.value = fRes.data;
    if (!sRes.error && sRes.data) scripts.value = sRes.data;
  } finally {
    scriptLoading.value = false;
  }
}

async function loadHistory() {
  historyLoading.value = true;
  try {
    const { data, error } = await fetchWorkbenchHistory({
      keyword: historyKeyword.value.trim() || undefined,
      pageNum: 1,
      pageSize: 30
    });
    if (!error && data) {
      historyRows.value = data.rows || [];
    }
  } finally {
    historyLoading.value = false;
  }
}

function openSavedScript(item: Api.Workbench.ScriptItem) {
  const existing = tabs.value.find(t => t.scriptId && String(t.scriptId) === String(item.scriptId));
  if (existing) {
    activeTabId.value = existing.id;
    return;
  }
  createTab({
    kind: 'SQL',
    title: item.scriptName,
    scriptId: item.scriptId,
    dsId: item.dsId ?? datasources.value[0]?.id ?? null,
    dbName: item.dbName || '',
    schemaName: item.schemaName || '',
    sql: item.sqlContent || '',
    dirty: false
  });
}

async function quickSaveCurrentScript(tab: ConsoleTabState) {
  savingScript.value = true;
  try {
    const { data, error } = await fetchSaveWorkbenchScript({
      scriptId: tab.scriptId,
      scriptName: tab.title,
      dsId: tab.dsId,
      dbName: tab.dbName,
      schemaName: tab.schemaName,
      sqlContent: tab.sql
    });
    if (!error && data) {
      tab.dirty = false;
      persistDrafts();
      message.success(`脚本「${data.scriptName}」已保存`);
      loadScriptsAndFolders();
    }
  } finally {
    savingScript.value = false;
  }
}

function openSaveModal() {
  const tab = activeTab.value;
  if (!tab || tab.kind !== 'SQL') return;
  if (tab.scriptId) {
    quickSaveCurrentScript(tab);
    return;
  }
  saveForm.value = {
    scriptName: tab.title,
    folderId: 0,
    scopeType: 'PERSONAL',
    description: ''
  };
  saveModalVisible.value = true;
}

async function submitSaveScript() {
  const tab = activeTab.value;
  if (!tab || !saveForm.value.scriptName.trim()) {
    message.warning('请输入脚本名称');
    return;
  }
  savingScript.value = true;
  try {
    const { data, error } = await fetchSaveWorkbenchScript({
      scriptId: tab.scriptId || undefined,
      folderId: saveForm.value.folderId,
      scriptName: saveForm.value.scriptName.trim(),
      dsId: tab.dsId,
      dbName: tab.dbName,
      schemaName: tab.schemaName,
      sqlContent: tab.sql,
      scopeType: saveForm.value.scopeType,
      description: saveForm.value.description.trim()
    });
    if (!error && data) {
      tab.scriptId = data.scriptId;
      tab.title = data.scriptName;
      tab.dirty = false;
      saveModalVisible.value = false;
      persistDrafts();
      message.success(`脚本「${data.scriptName}」已保存`);
      loadScriptsAndFolders();
    }
  } finally {
    savingScript.value = false;
  }
}

async function submitSaveFolder() {
  if (!folderForm.value.folderName.trim()) {
    message.warning('请输入目录名称');
    return;
  }
  savingFolder.value = true;
  try {
    const { error } = await fetchSaveWorkbenchFolder({
      folderName: folderForm.value.folderName.trim(),
      scopeType: folderForm.value.scopeType
    });
    if (!error) {
      folderModalVisible.value = false;
      folderForm.value.folderName = '';
      message.success('脚本目录已创建');
      loadScriptsAndFolders();
    }
  } finally {
    savingFolder.value = false;
  }
}

async function handleDeleteScript(scriptId: CommonType.IdType) {
  const { error } = await fetchDeleteWorkbenchScript(scriptId);
  if (!error) {
    message.success('已删除脚本');
    loadScriptsAndFolders();
  }
}

async function handleDeleteFolder(folderId: CommonType.IdType) {
  const { error } = await fetchDeleteWorkbenchFolder(folderId);
  if (!error) {
    message.success('已删除目录');
    loadScriptsAndFolders();
  }
}

// ==================== 监听与挂载 ====================

watch(
  () => activeTab.value?.dsId,
  dsId => {
    if (dsId) ensureSchemaLoaded(dsId);
  }
);

watch(
  () => activeTab.value?.id,
  () => {
    const tab = activeTab.value;
    if (!tab) return;
    if (tab.kind === 'SQL') {
      resultPaneOpen.value = (tab.results?.length || 0) > 0 || Boolean(tab.snapshotSkippedLevel);
    } else if (
      tab.kind === 'TABLE_DATA' &&
      tab.results.length === 0 &&
      !tab.snapshotSkippedLevel &&
      tab.tableName &&
      tab.dsId &&
      canExecute.value &&
      !running.value
    ) {
      runSql(buildTableDataSql(tab.tableName, tab.schemaName, tab.whereClause, tab.orderByClause), false, 1, tab);
    }
  }
);

watch(leftPanel, val => {
  if (val === 'scripts') loadScriptsAndFolders();
  else if (val === 'history') loadHistory();
});

watch(
  () =>
    [route.query.dsId, route.query.tableName, route.query.schemaName, route.query.dbName, route.query.autoRun] as const,
  ([qDsId, qTbl, qSchema, qDb, qAutoRun]) => {
    if (typeof qDsId === 'string' && qDsId && typeof qTbl === 'string' && qTbl) {
      openTableQuery(
        qDsId,
        qTbl,
        typeof qDb === 'string' ? qDb : '',
        typeof qSchema === 'string' ? qSchema : '',
        qAutoRun === '1'
      );
    }
  }
);

onMounted(async () => {
  window.addEventListener('resize', handleWindowResize);
  await loadDatasourcesAndTree();
  const restored = restoreDrafts();
  if (!restored) {
    createTab({ kind: 'SQL' });
  } else if (activeTab.value) {
    if (activeTab.value.dsId) {
      ensureSchemaLoaded(activeTab.value.dsId);
    }
    if (activeTab.value.kind === 'SQL') {
      resultPaneOpen.value =
        (activeTab.value.results?.length || 0) > 0 || Boolean(activeTab.value.snapshotSkippedLevel);
    } else if (
      activeTab.value.kind === 'TABLE_DATA' &&
      activeTab.value.results.length === 0 &&
      !activeTab.value.snapshotSkippedLevel &&
      activeTab.value.tableName &&
      activeTab.value.dsId &&
      canExecute.value
    ) {
      runSql(
        buildTableDataSql(
          activeTab.value.tableName,
          activeTab.value.schemaName,
          activeTab.value.whereClause,
          activeTab.value.orderByClause
        ),
        false,
        1,
        activeTab.value
      );
    }
  }
  if (typeof route.query.dsId === 'string' && typeof route.query.tableName === 'string') {
    openTableQuery(
      route.query.dsId,
      route.query.tableName,
      typeof route.query.dbName === 'string' ? route.query.dbName : '',
      typeof route.query.schemaName === 'string' ? route.query.schemaName : '',
      route.query.autoRun === '1'
    );
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleWindowResize);
});
</script>

<template>
  <div
    class="wb-ide-page h-[calc(100vh-100px)] min-h-560px flex flex-col !p-12px"
    :class="resizingRight || resizingLeft ? 'select-none' : ''"
  >
    <div
      class="min-h-0 flex-1 flex overflow-hidden rd-12px border border-slate-200/80 bg-white shadow-xs dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <!-- ==================== 左侧：独立像素宽对象树 / 脚本 / 历史 ==================== -->
      <template v-if="leftVisible">
        <div
          class="h-full shrink-0 flex flex-col border-r border-slate-200/75 bg-slate-50/55 dark:border-white/8 dark:bg-[#18191d]"
          :style="{ width: `${leftPanelWidth}px` }"
        >
          <!-- 40px 水平齐平顶栏 -->
          <div
            class="h-40px flex shrink-0 items-center justify-between gap-4px border-b border-slate-200/75 px-10px dark:border-white/8"
          >
            <NDropdown
              v-if="!treeSearchOpen"
              trigger="click"
              :options="leftPanelDropdownOptions"
              @select="k => (leftPanel = k as 'assets' | 'scripts' | 'history')"
            >
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-4px rd-6px border-none bg-transparent px-4px py-3px text-13px text-slate-800 font-600 transition-colors hover:bg-black/5 dark:text-slate-100 dark:hover:bg-white/6"
              >
                <span>{{ leftPanelLabel }}</span>
                <IconLucideChevronDown class="h-13px w-13px text-slate-400" />
              </button>
            </NDropdown>

            <div v-else class="min-w-0 flex flex-1 items-center gap-4px">
              <NInput
                v-model:value="treeSearch"
                size="tiny"
                autofocus
                clearable
                placeholder="搜索库 / 表 / 列..."
                class="flex-1"
              />
              <span v-if="treeSearch.trim()" class="shrink-0 text-10.5px text-slate-400 tabular-nums">
                {{ filteredTreeState.hits }}
              </span>
            </div>

            <div class="flex shrink-0 items-center gap-2px">
              <button
                v-if="leftPanel === 'assets'"
                type="button"
                class="wb-icon-btn"
                :title="treeSearchOpen ? '收起搜索' : '搜索对象树'"
                :aria-label="treeSearchOpen ? '收起搜索' : '搜索对象树'"
                @click="
                  treeSearchOpen = !treeSearchOpen;
                  if (!treeSearchOpen) treeSearch = '';
                "
              >
                <IconLucideX v-if="treeSearchOpen" class="h-15px w-15px" />
                <IconLucideSearch v-else class="h-15px w-15px" />
              </button>
              <button
                type="button"
                class="wb-icon-btn"
                title="收起左侧栏"
                aria-label="收起左侧栏"
                @click="leftVisible = false"
              >
                <IconLucidePanelLeftClose class="h-15px w-15px" />
              </button>
            </div>
          </div>

          <!-- 34px 极简工具条 -->
          <div
            class="h-34px flex shrink-0 items-center justify-between border-b border-slate-200/65 px-8px dark:border-white/6"
          >
            <div class="flex items-center gap-2px">
              <NTooltip v-if="leftPanel === 'assets'" trigger="hover">
                <template #trigger>
                  <button type="button" class="wb-icon-btn" aria-label="刷新对象树" @click="loadDatasourcesAndTree">
                    <IconLucideRefreshCw class="h-14px w-14px" />
                  </button>
                </template>
                刷新数据源与对象树
              </NTooltip>
              <NTooltip v-if="leftPanel === 'assets'" trigger="hover">
                <template #trigger>
                  <button type="button" class="wb-icon-btn" aria-label="定位当前数据源" @click="locateActiveTabInTree">
                    <IconLucideLocateFixed class="h-14px w-14px" />
                  </button>
                </template>
                定位当前激活标签页所属数据源
              </NTooltip>
              <NPopover v-if="leftPanel === 'assets'" trigger="click" placement="bottom-start">
                <template #trigger>
                  <button
                    type="button"
                    class="wb-icon-btn"
                    title="树结构显示设置（表注释 / 字段注释 / 字段类型）"
                    aria-label="树结构显示设置"
                  >
                    <IconLucideSlidersHorizontal class="h-14px w-14px" />
                  </button>
                </template>
                <div class="w-184px flex flex-col gap-8px text-12px">
                  <div class="text-12px text-slate-800 font-600 dark:text-slate-100">树结构显示设置</div>
                  <NCheckbox
                    :checked="treeDisplayPrefs.showTableComment"
                    @update:checked="v => updateTreeDisplayPref('showTableComment', v)"
                  >
                    显示表注释
                  </NCheckbox>
                  <NCheckbox
                    :checked="treeDisplayPrefs.showColumnComment"
                    @update:checked="v => updateTreeDisplayPref('showColumnComment', v)"
                  >
                    显示字段注释
                  </NCheckbox>
                  <NCheckbox
                    :checked="treeDisplayPrefs.showColumnType"
                    @update:checked="v => updateTreeDisplayPref('showColumnType', v)"
                  >
                    显示字段类型
                  </NCheckbox>
                  <div
                    class="border-t border-slate-200/75 pt-6px text-11px text-slate-500 dark:border-white/8 dark:text-slate-400"
                  >
                    支持拖拽右侧边界加宽对象树
                  </div>
                </div>
              </NPopover>
              <NButton
                v-if="leftPanel === 'scripts' && canManageScript"
                size="tiny"
                quaternary
                type="primary"
                @click="folderModalVisible = true"
              >
                <template #icon>
                  <IconLucidePlus class="h-13px w-13px" />
                </template>
                新建目录
              </NButton>
              <NButton v-if="leftPanel === 'history'" size="tiny" quaternary @click="loadHistory">
                <template #icon>
                  <IconLucideRefreshCw class="h-13px w-13px" />
                </template>
                刷新
              </NButton>
            </div>

            <div class="flex items-center gap-2px text-11px text-slate-500 dark:text-slate-400">
              <span v-if="leftPanel === 'assets'" class="tabular-nums">{{ datasources.length }} 个数据源</span>
              <NSelect
                v-else-if="leftPanel === 'scripts'"
                v-model:value="scriptScope"
                size="tiny"
                :bordered="false"
                class="!w-78px"
                :options="[
                  { label: '全部', value: 'ALL' },
                  { label: '个人', value: 'PERSONAL' },
                  { label: '团队', value: 'TEAM' }
                ]"
                @update:value="loadScriptsAndFolders"
              />
            </div>
          </div>

          <!-- 1. 数据源对象树 -->
          <div v-if="leftPanel === 'assets'" class="min-h-0 flex-1 flex flex-col overflow-hidden">
            <div
              v-if="pins.length > 0"
              class="shrink-0 border-b border-slate-200/70 bg-amber-50/40 px-10px py-7px dark:border-white/6 dark:bg-amber-500/8"
            >
              <div
                class="mb-4px flex items-center justify-between text-11px text-slate-500 font-500 dark:text-slate-400"
              >
                <span>置顶常用表</span>
                <span class="tabular-nums">{{ pins.length }}</span>
              </div>
              <div class="flex flex-wrap gap-4px">
                <NTag
                  v-for="p in pins"
                  :key="String(p.pinId)"
                  size="tiny"
                  closable
                  class="cursor-pointer"
                  :title="[p.dsName, p.dbName, p.schemaName, p.tableName].filter(Boolean).join(' / ')"
                  @click="openTableDataTab(p.dsId, p.tableName, p.dbName, p.schemaName, p.tableId)"
                  @close="
                    handleTogglePin({
                      dsId: p.dsId,
                      dsName: p.dsName,
                      dbName: p.dbName,
                      schemaName: p.schemaName,
                      tableName: p.tableName,
                      tableId: p.tableId
                    })
                  "
                >
                  <template #icon>
                    <DbBrandIcon kind="table-pin" :size="11" />
                  </template>
                  {{ p.tableName }}
                </NTag>
              </div>
            </div>

            <div class="wb-ide-tree wb-ide-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-6px py-6px">
              <NSpin :show="treeLoading">
                <NTree
                  v-model:expanded-keys="treeExpandedKeys"
                  v-model:selected-keys="treeSelectedKeys"
                  block-line
                  :indent="14"
                  :data="filteredTreeState.nodes"
                  :on-load="handleTreeLoad"
                  :render-prefix="renderTreePrefix"
                  :render-label="renderTreeLabel"
                  :render-suffix="renderTreeSuffix"
                  :node-props="createTreeNodeProps"
                />
              </NSpin>
            </div>
          </div>

          <!-- 2. 脚本库 -->
          <div v-else-if="leftPanel === 'scripts'" class="min-h-0 flex-1 flex flex-col gap-6px p-8px">
            <NInput
              v-model:value="scriptKeyword"
              size="tiny"
              clearable
              placeholder="搜索脚本名或用途..."
              @keyup.enter="loadScriptsAndFolders"
            />
            <div class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto">
              <NSpin :show="scriptLoading">
                <div v-if="folders.length > 0" class="mb-6px flex flex-col gap-4px">
                  <div
                    v-for="f in folders"
                    :key="String(f.folderId)"
                    class="flex items-center justify-between rd-6px bg-black/3 px-8px py-5px text-12px dark:bg-white/4"
                  >
                    <span class="flex items-center gap-6px truncate font-500">
                      <DbBrandIcon kind="folder" :size="14" />
                      <span class="truncate">{{ f.folderName }}</span>
                    </span>
                    <NPopconfirm v-if="canManageScript" @positive-click="handleDeleteFolder(f.folderId)">
                      <template #trigger>
                        <NButton text size="tiny" type="error">删</NButton>
                      </template>
                      确认删除空目录「{{ f.folderName }}」？
                    </NPopconfirm>
                  </div>
                </div>
                <NEmpty v-if="scripts.length === 0" description="暂无已保存脚本" class="py-24px" />
                <div v-else class="flex flex-col gap-5px">
                  <div
                    v-for="s in scripts"
                    :key="String(s.scriptId)"
                    class="cursor-pointer rd-8px border border-slate-200/75 bg-white px-9px py-7px transition-colors hover:border-blue-500/50 dark:border-white/8 dark:bg-[#1c1c1e]"
                    @click="openSavedScript(s)"
                  >
                    <div class="flex items-center justify-between gap-4px">
                      <span class="flex items-center gap-5px truncate text-12px font-600">
                        <DbBrandIcon kind="sql" :size="14" />
                        <span class="truncate">{{ s.scriptName }}</span>
                      </span>
                      <div class="flex shrink-0 items-center gap-4px" @click.stop>
                        <NTag size="tiny" :bordered="false" :type="s.scopeType === 'TEAM' ? 'info' : 'default'">
                          {{ s.scopeType === 'TEAM' ? '团队' : '个人' }}
                        </NTag>
                        <NPopconfirm v-if="canManageScript" @positive-click="handleDeleteScript(s.scriptId)">
                          <template #trigger>
                            <NButton text size="tiny" type="error">删</NButton>
                          </template>
                          确认删除脚本「{{ s.scriptName }}」？
                        </NPopconfirm>
                      </div>
                    </div>
                    <div class="mt-2px truncate text-11px text-slate-400">
                      {{ s.description || s.sqlContent.slice(0, 60) }}
                    </div>
                  </div>
                </div>
              </NSpin>
            </div>
          </div>

          <!-- 3. 个人执行历史 -->
          <div v-else class="min-h-0 flex-1 flex flex-col gap-6px p-8px">
            <NInput
              v-model:value="historyKeyword"
              size="tiny"
              clearable
              placeholder="搜索历史 SQL / 表名..."
              @keyup.enter="loadHistory"
            />
            <div class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto">
              <NSpin :show="historyLoading">
                <NEmpty v-if="historyRows.length === 0" description="暂无执行历史" class="py-24px" />
                <div v-else class="flex flex-col gap-5px">
                  <div
                    v-for="hRow in historyRows"
                    :key="String(hRow.auditId)"
                    class="cursor-pointer rd-8px border border-slate-200/75 bg-white p-8px hover:border-blue-500/50 dark:border-white/8 dark:bg-[#1c1c1e]"
                    @click="
                      createTab({
                        kind: 'SQL',
                        title: `历史_${hRow.dsName || 'SQL'}`,
                        dsId: hRow.dsId ?? null,
                        dbName: hRow.dbName || '',
                        schemaName: hRow.schemaName || '',
                        sql: hRow.sqlText || ''
                      })
                    "
                  >
                    <div class="flex items-center justify-between text-10.5px">
                      <NTag
                        size="tiny"
                        :bordered="false"
                        :type="
                          hRow.execStatus === 'SUCCESS'
                            ? 'success'
                            : hRow.execStatus === 'BLOCKED'
                              ? 'error'
                              : 'warning'
                        "
                      >
                        {{
                          hRow.execStatus === 'SUCCESS'
                            ? '成功'
                            : hRow.execStatus === 'BLOCKED'
                              ? '安全拦截'
                              : hRow.execStatus === 'CANCELLED'
                                ? '已取消'
                                : '失败'
                        }}
                      </NTag>
                      <span class="text-slate-400 tabular-nums">{{ hRow.rowCount }}行 · {{ hRow.durationMs }}ms</span>
                    </div>
                    <div class="mt-3px line-clamp-2 text-11px text-slate-700 font-mono dark:text-slate-300">
                      {{ hRow.sqlText }}
                    </div>
                    <div class="mt-2px text-10px text-slate-400 tabular-nums">
                      {{ hRow.dsName }} · {{ hRow.execTime }}
                    </div>
                  </div>
                </div>
              </NSpin>
            </div>
          </div>
        </div>

        <!-- 5px 拖拽调宽隐形热区 -->
        <div
          class="wb-right-resizer w-5px shrink-0 cursor-col-resize -mx-2px"
          title="拖拽调整左侧对象树宽度"
          @mousedown="startResizeLeft"
        />
      </template>

      <!-- ==================== 中央工作区：40px 融合标签栏 + 38px 工具栏 + 满铺编辑器/结果 ==================== -->
      <div v-if="activeTab" class="h-full min-w-0 flex-1 flex flex-col overflow-hidden bg-white dark:bg-[#1c1c1e]">
        <!-- 40px 多标签 Tab 栏 -->
        <div
          class="h-40px flex shrink-0 items-center justify-between border-b border-slate-200/75 bg-slate-50/70 dark:border-white/8 dark:bg-[#18191d]"
        >
          <div class="wb-ide-scroll h-full min-w-0 flex flex-1 items-center overflow-x-auto overflow-y-hidden">
            <button
              v-if="!leftVisible"
              type="button"
              class="wb-icon-btn mx-4px shrink-0"
              title="展开左侧对象树"
              aria-label="展开左侧对象树"
              @click="leftVisible = true"
            >
              <IconLucidePanelLeftOpen class="h-15px w-15px" />
            </button>

            <div
              v-for="tab in tabs"
              :key="tab.id"
              :title="getTabTooltipText(tab)"
              class="relative h-full inline-flex shrink-0 cursor-pointer items-center gap-6px border-r border-slate-200/75 border-t-2px px-12px text-12.5px transition-colors dark:border-r-white/8"
              :class="
                tab.id === activeTabId
                  ? 'border-t-[#0e42d2] bg-white text-slate-900 font-600 dark:border-t-sky-400 dark:bg-[#1c1c1e] dark:text-slate-100'
                  : 'border-t-transparent bg-transparent text-slate-500 hover:bg-black/3 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/4 dark:hover:text-slate-200'
              "
              @click="activeTabId = tab.id"
              @auxclick="e => e.button === 1 && closeTab(tab.id)"
              @dblclick="startRenameTab(tab)"
              @contextmenu="e => openTabContextMenu(e, tab.id)"
            >
              <DbBrandIcon
                :kind="
                  tab.kind === 'TABLE_DATA' ? 'table-data' : tab.kind === 'TABLE_OVERVIEW' ? 'overview' : 'datasource'
                "
                :ds-type="getDatasourceTypeById(tab.dsId)"
                :size="14"
              />
              <IconLucidePin v-if="tab.pinned" class="h-12px w-12px fill-amber-500/25 text-amber-500" />
              <input
                v-if="renamingTabId === tab.id"
                v-model="renamingTitle"
                class="h-22px w-110px rd-4px border border-blue-500 bg-transparent px-4px text-12px outline-none"
                @click.stop
                @blur="commitRenameTab"
                @keyup.enter="commitRenameTab"
                @keyup.esc="renamingTabId = ''"
              />
              <span v-else class="min-w-0 flex items-baseline gap-4px">
                <span class="max-w-132px truncate">{{ tab.title }}</span>
                <span
                  v-if="getTabContextText(tab)"
                  class="max-w-120px truncate text-11px text-slate-500 font-400 dark:text-slate-400"
                >
                  [{{ getTabContextText(tab) }}]
                </span>
              </span>
              <span v-if="tab.dirty" class="h-5px w-5px shrink-0 rd-full bg-amber-500" />
              <button
                v-if="!tab.pinned"
                type="button"
                class="ml-2px inline-flex h-18px w-18px cursor-pointer items-center justify-center rd-4px border-none bg-transparent p-0 text-slate-400 hover:bg-black/6 hover:text-rose-500 dark:hover:bg-white/10"
                title="关闭标签页 (中键)"
                aria-label="关闭标签页"
                @click.stop="closeTab(tab.id)"
              >
                <IconLucideX class="h-12px w-12px" />
              </button>
              <span
                v-if="tab.id === activeTabId"
                class="pointer-events-none absolute inset-x-0 bottom-0 h-1px bg-white dark:bg-[#1c1c1e]"
              />
            </div>

            <button
              type="button"
              class="h-full w-34px flex shrink-0 cursor-pointer items-center justify-center border-r border-slate-200/75 border-none bg-transparent text-slate-500 hover:bg-black/4 hover:text-slate-900 dark:border-r-white/8 dark:text-slate-400 dark:hover:bg-white/6 dark:hover:text-slate-100"
              title="新建 SQL 查询标签"
              aria-label="新建 SQL 查询标签"
              @click="createTab({ kind: 'SQL' })"
            >
              <IconLucidePlus class="h-15px w-15px" />
            </button>
          </div>

          <NPopover trigger="click" placement="bottom-end">
            <template #trigger>
              <button
                type="button"
                class="h-full w-34px flex shrink-0 cursor-pointer items-center justify-center border-l border-slate-200/75 border-b-0 border-r-0 border-t-0 bg-transparent text-slate-500 hover:bg-black/4 dark:border-l-white/8 dark:text-slate-400 dark:hover:bg-white/6"
                title="搜索全部已打开标签页"
                aria-label="搜索全部已打开标签页"
              >
                <IconLucideChevronDown class="h-14px w-14px" />
              </button>
            </template>
            <div class="w-272px flex flex-col gap-6px">
              <NInput v-model:value="tabSearchKeyword" size="tiny" clearable placeholder="快速检索标签页 / 数据源..." />
              <div class="max-h-240px flex flex-col gap-2px overflow-y-auto">
                <div
                  v-for="t in filteredAllTabs"
                  :key="t.id"
                  :title="getTabTooltipText(t)"
                  class="flex cursor-pointer items-center justify-between gap-6px rd-6px px-8px py-5px text-12px hover:bg-slate-100 dark:hover:bg-white/8"
                  :class="
                    t.id === activeTabId ? 'bg-blue-50 text-blue-700 font-600 dark:bg-sky-500/15 dark:text-sky-300' : ''
                  "
                  @click="activeTabId = t.id"
                >
                  <span class="min-w-0 flex items-baseline gap-4px truncate">
                    <span class="truncate">{{ t.title }}</span>
                    <span
                      v-if="getTabContextText(t)"
                      class="shrink-0 text-11px text-slate-500 font-400 dark:text-slate-400"
                    >
                      [{{ getTabContextText(t) }}]
                    </span>
                  </span>
                  <button
                    v-if="!t.pinned"
                    type="button"
                    class="inline-flex cursor-pointer border-none bg-transparent p-0 text-slate-400 hover:text-rose-500"
                    @click.stop="closeTab(t.id)"
                  >
                    <IconLucideX class="h-12px w-12px" />
                  </button>
                </div>
              </div>
            </div>
          </NPopover>
        </div>

        <!-- ==================== A. SQL 控制台模式 ==================== -->
        <template v-if="activeTab.kind === 'SQL'">
          <!-- 38px 工具栏（遵循 Apple HIG：至多 3 组逻辑分组 + 单一突出主动作 + 28×28 舒适点按热区） -->
          <div
            class="h-38px flex shrink-0 items-center justify-between gap-8px border-b border-slate-200/75 bg-white px-10px dark:border-white/8 dark:bg-[#1c1c1e]"
          >
            <!-- 左侧：执行 + 编辑工具组（统一 Lucide 圆润线性图标） -->
            <div class="flex shrink-0 items-center gap-3px">
              <NTooltip v-if="canExecute && !running" trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="h-26px inline-flex cursor-pointer items-center gap-5px rd-6px border-none bg-[#0e42d2] px-10px text-12px text-white font-500 transition-opacity hover:opacity-90 dark:bg-[#2563eb]"
                    @click="runSql(undefined, false, 1)"
                  >
                    <IconLucidePlay class="h-12px w-12px fill-current" />
                    <span>运行</span>
                  </button>
                </template>
                执行当前语句或选中 SQL (Ctrl/Cmd + Enter)
              </NTooltip>

              <NTooltip v-else-if="running && canCancel" trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="h-26px inline-flex cursor-pointer items-center gap-5px rd-6px border-none bg-rose-600 px-10px text-12px text-white font-500 hover:opacity-90"
                    @click="handleCancelRunning"
                  >
                    <IconLucideSquare class="h-11px w-11px fill-current" />
                    <span>中止</span>
                  </button>
                </template>
                立即向数据库发送取消指令
              </NTooltip>

              <NTooltip v-if="canExecute" trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="wb-icon-btn"
                    :disabled="running"
                    aria-label="执行计划"
                    @click="runSql(undefined, true, 1)"
                  >
                    <IconLucideRoute class="h-15px w-15px" />
                  </button>
                </template>
                查看执行计划 (EXPLAIN)
              </NTooltip>

              <span class="mx-4px h-14px w-1px bg-slate-200 dark:bg-white/10" />

              <NTooltip trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="wb-icon-btn"
                    :disabled="formatting"
                    aria-label="格式化 SQL"
                    @click="handleFormatSql"
                  >
                    <IconLucideWandSparkles class="h-15px w-15px" />
                  </button>
                </template>
                格式化 SQL (Ctrl + Shift + F)
              </NTooltip>

              <NDropdown trigger="click" :options="sqlEditToolsOptions" @select="handleSqlEditToolSelect">
                <button
                  type="button"
                  class="wb-icon-btn"
                  title="代码辅助（大小写切换 / 行注释 / 粘贴 IN 列表）"
                  aria-label="代码辅助工具"
                >
                  <IconLucideWrench class="h-15px w-15px" />
                </button>
              </NDropdown>

              <NTooltip v-if="canManageScript" trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="wb-icon-btn"
                    :disabled="savingScript"
                    aria-label="保存脚本"
                    @click="openSaveModal"
                  >
                    <IconLucideSave class="h-15px w-15px" />
                  </button>
                </template>
                保存脚本至云端脚本库 (Ctrl + S)
              </NTooltip>

              <template v-if="canUseAi">
                <span class="mx-4px h-14px w-1px bg-slate-200 dark:bg-white/10" />
                <NTooltip trigger="hover">
                  <template #trigger>
                    <button
                      type="button"
                      class="wb-icon-btn text-blue-600 dark:text-sky-400"
                      aria-label="AI 副驾分析"
                      @click="handleAiOptimizeToolbar"
                    >
                      <IconLucideSparkles class="h-15px w-15px" />
                    </button>
                  </template>
                  唤起右侧内网 AI 副驾分析或优化当前 SQL（0 样本外泄）
                </NTooltip>
              </template>
            </div>

            <!-- 右侧：数据源上下文选择（响应式宽度：1366 三栏 0 裁切，1920 宽屏完整显示库名） -->
            <div class="min-w-0 flex items-center gap-3px">
              <NSelect
                :value="activeTab.dsId"
                size="tiny"
                :bordered="false"
                :consistent-menu-width="false"
                filterable
                placeholder="选择数据源"
                class="!min-w-108px !w-132px 2xl:!w-216px"
                :options="datasourceSelectOptions"
                :render-label="renderDatasourceSelectLabel"
                @update:value="handleActiveDatasourceChange"
              />
              <span class="shrink-0 text-11px text-slate-400 dark:text-slate-500">/</span>
              <NSelect
                v-if="activeSchemaOptions.length > 0"
                v-model:value="activeTab.schemaName"
                size="tiny"
                :bordered="false"
                :consistent-menu-width="false"
                clearable
                filterable
                tag
                placeholder="Schema"
                class="!w-76px 2xl:!w-104px"
                :options="activeSchemaOptions"
                @update:value="persistDrafts"
              />
              <NInput
                v-else
                v-model:value="activeTab.schemaName"
                size="tiny"
                :bordered="false"
                clearable
                placeholder="Schema"
                class="!w-74px 2xl:!w-98px"
                @update:value="persistDrafts"
              />
              <NPopover trigger="click" placement="bottom-end">
                <template #trigger>
                  <button
                    type="button"
                    class="wb-icon-btn shrink-0"
                    :title="`查询设置：${activeTab.pageSize}行 · ${codeModeOptions.find(o => o.value === activeTab.codeMode)?.label || '原码'}`"
                    aria-label="查询每页上限与码值设置"
                  >
                    <IconLucideSettings class="h-15px w-15px" />
                  </button>
                </template>
                <div class="w-236px flex flex-col gap-8px text-12px">
                  <div class="flex items-center justify-between gap-8px">
                    <span class="shrink-0 text-slate-500">每页上限</span>
                    <NSelect
                      v-model:value="activeTab.pageSize"
                      size="tiny"
                      class="!w-148px"
                      :options="pageSizeOptions"
                      @update:value="handleSqlQueryOptionChange"
                    />
                  </div>
                  <div class="flex items-center justify-between gap-8px">
                    <span class="shrink-0 text-slate-500">码值显示</span>
                    <NSelect
                      v-model:value="activeTab.codeMode"
                      size="tiny"
                      class="!w-148px"
                      :options="codeModeOptions"
                      @update:value="handleSqlQueryOptionChange"
                    />
                  </div>
                  <div class="flex items-center justify-between gap-8px">
                    <span class="shrink-0 text-slate-500">代码配色</span>
                    <NSelect
                      :value="editorTheme"
                      size="tiny"
                      :consistent-menu-width="false"
                      class="!w-148px"
                      :options="SQL_EDITOR_THEME_OPTIONS"
                      @update:value="handleEditorThemeChange"
                    />
                  </div>
                </div>
              </NPopover>
            </div>
          </div>

          <!-- 编辑器 + 自动折叠结果区 -->
          <div class="min-h-0 flex-1 overflow-hidden">
            <NSplit
              v-if="resultPaneOpen"
              v-model:size="verticalSplitSize"
              direction="vertical"
              :min="0.18"
              :max="0.82"
              class="h-full"
            >
              <template #1>
                <div class="h-full flex flex-col overflow-hidden">
                  <div class="min-h-0 flex-1 overflow-hidden">
                    <SqlCodeEditor
                      ref="editorRef"
                      v-model="activeTab.sql"
                      borderless
                      :theme="editorTheme"
                      :dialect="activeDialect"
                      :tables="activeSchemaTables"
                      @update:model-value="
                        activeTab.dirty = true;
                        persistDrafts();
                      "
                      @execute="sqlStr => canExecute && runSql(sqlStr, false, 1)"
                      @format="handleFormatSql"
                      @save="canManageScript && openSaveModal()"
                      @cursor-change="m => (cursorMetrics = m)"
                    />
                  </div>
                  <div
                    class="h-26px flex shrink-0 items-center justify-between border-t border-slate-200/75 bg-slate-50/70 px-12px text-11px text-slate-500 tabular-nums dark:border-white/8 dark:bg-[#18191d] dark:text-slate-400"
                  >
                    <div class="flex items-center gap-10px">
                      <span>Ln {{ cursorMetrics.line }}, Col {{ cursorMetrics.col }}</span>
                      <span v-if="cursorMetrics.selectedChars > 0">已选 {{ cursorMetrics.selectedChars }} 字符</span>
                      <span class="uppercase">{{ activeDialect }}</span>
                    </div>
                    <button
                      type="button"
                      class="inline-flex cursor-pointer items-center gap-4px rd-6px border border-slate-200/80 bg-white px-8px py-1px text-11px text-slate-500 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-white/10 dark:bg-[#232428] dark:text-slate-300 dark:hover:text-sky-400"
                      title="收起结果面板，让 SQL 编辑器全高显示"
                      @click="resultPaneOpen = false"
                    >
                      <IconLucideChevronDown class="h-12px w-12px" />
                      <span>收起结果</span>
                    </button>
                    <div class="flex items-center gap-8px">
                      <span class="text-emerald-700 dark:text-emerald-400">只读安全模式</span>
                      <span v-if="subjectProfile">
                        许可 {{ subjectProfile.clearanceLevel }} · 上限 {{ subjectProfile.maxPageSize }} 行
                      </span>
                      <span v-if="subjectProfile?.vendorRestricted" class="text-amber-600 dark:text-amber-400">
                        外协受限
                      </span>
                    </div>
                  </div>
                </div>
              </template>
              <template #2>
                <WorkbenchResultPanel
                  :key="activeTab.id"
                  mode="sql"
                  :results="activeTab.results"
                  :loading="running"
                  :can-execute="canExecute"
                  :can-export="effectiveCanExport"
                  :exporting="exporting"
                  :can-edit="canInlineEdit"
                  :can-use-ai="canUseAi"
                  :ds-id="activeTab.dsId"
                  :db-name="activeTab.dbName"
                  :schema-name="activeTab.schemaName"
                  :dialect="activeDialect"
                  :snapshot-restored-at="activeTab.snapshotRestoredAt"
                  :snapshot-skipped-level="activeTab.snapshotSkippedLevel"
                  @run-current="runSql(undefined, false, 1)"
                  @change-page="handleChangeResultPage"
                  @export="handleExportStatement"
                  @open-changes="router.push('/workbench/changes')"
                  @inspect-row="handleInspectRow"
                  @ai-diagnose="handleAiDiagnose"
                  @open-bi="handleOpenBiWithSql"
                />
              </template>
            </NSplit>

            <!-- 无结果折叠态：编辑器全高铺满 -->
            <div v-else class="h-full flex flex-col overflow-hidden">
              <div class="min-h-0 flex-1 overflow-hidden">
                <SqlCodeEditor
                  ref="editorRef"
                  v-model="activeTab.sql"
                  borderless
                  :theme="editorTheme"
                  :dialect="activeDialect"
                  :tables="activeSchemaTables"
                  @update:model-value="
                    activeTab.dirty = true;
                    persistDrafts();
                  "
                  @execute="sqlStr => canExecute && runSql(sqlStr, false, 1)"
                  @format="handleFormatSql"
                  @save="canManageScript && openSaveModal()"
                  @cursor-change="m => (cursorMetrics = m)"
                />
              </div>
              <div
                class="h-26px flex shrink-0 items-center justify-between border-t border-slate-200/75 bg-slate-50/70 px-12px text-11px text-slate-500 tabular-nums dark:border-white/8 dark:bg-[#18191d] dark:text-slate-400"
              >
                <div class="flex items-center gap-10px">
                  <span>Ln {{ cursorMetrics.line }}, Col {{ cursorMetrics.col }}</span>
                  <span v-if="cursorMetrics.selectedChars > 0">已选 {{ cursorMetrics.selectedChars }} 字符</span>
                  <span class="uppercase">{{ activeDialect }}</span>
                </div>
                <button
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-4px rd-6px border border-slate-200/80 bg-white px-8px py-1px text-11px text-slate-500 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-white/10 dark:bg-[#232428] dark:text-slate-300 dark:hover:text-sky-400"
                  title="展开结果面板"
                  @click="resultPaneOpen = true"
                >
                  <IconLucideChevronUp class="h-12px w-12px" />
                  <span>展开结果面板{{ activeTab.results.length ? ` (${activeTab.results.length})` : '' }}</span>
                </button>
                <div class="flex items-center gap-8px">
                  <span class="text-emerald-700 dark:text-emerald-400">只读安全模式</span>
                  <span v-if="subjectProfile">
                    许可 {{ subjectProfile.clearanceLevel }} · 上限 {{ subjectProfile.maxPageSize }} 行
                  </span>
                  <span v-if="subjectProfile?.vendorRestricted" class="text-amber-600 dark:text-amber-400">
                    外协受限·禁导出
                  </span>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ==================== B. 表数据直看标签页 ==================== -->
        <WorkbenchResultPanel
          v-else-if="activeTab.kind === 'TABLE_DATA'"
          :key="activeTab.id"
          mode="table"
          :results="activeTab.results"
          :loading="running"
          :can-export="effectiveCanExport"
          :exporting="exporting"
          :can-edit="canInlineEdit"
          :can-use-ai="canUseAi"
          :ds-id="activeTab.dsId"
          :db-name="activeTab.dbName"
          :schema-name="activeTab.schemaName"
          :table-name="activeTab.tableName"
          :dialect="activeDialect"
          :where-clause="activeTab.whereClause"
          :order-by-clause="activeTab.orderByClause"
          :page-size="activeTab.pageSize"
          :page-size-options="pageSizeOptions"
          :code-mode="activeTab.codeMode"
          :snapshot-restored-at="activeTab.snapshotRestoredAt"
          :snapshot-skipped-level="activeTab.snapshotSkippedLevel"
          @change-page="handleChangeResultPage"
          @export="handleExportStatement"
          @open-changes="router.push('/workbench/changes')"
          @inspect-row="handleInspectRow"
          @ai-diagnose="handleAiDiagnose"
          @open-bi="handleOpenBiWithSql"
          @refresh-table="handleTableRefresh"
          @convert-table-to-sql="handleConvertTableToSql"
          @update:page-size="
            v => {
              activeTab.pageSize = v;
              handleTableRefresh(activeTab.whereClause || '', activeTab.orderByClause || '', 1);
            }
          "
          @update:code-mode="
            v => {
              activeTab.codeMode = v;
              handleTableRefresh(activeTab.whereClause || '', activeTab.orderByClause || '', 1);
            }
          "
        />

        <!-- ==================== C. 表总览标签页 ==================== -->
        <div v-else class="min-h-0 flex-1 flex flex-col overflow-hidden bg-white dark:bg-[#1c1c1e]">
          <div
            class="h-38px flex shrink-0 items-center justify-between gap-8px border-b border-slate-200/75 px-12px dark:border-white/8"
          >
            <div class="flex items-center gap-8px">
              <span class="text-13px font-600">物理表元数据总览</span>
              <NTag size="tiny" :bordered="false" type="info">{{ overviewTables.length }} 张表</NTag>
            </div>
            <div class="flex items-center gap-6px">
              <NInput
                v-model:value="overviewKeyword"
                size="tiny"
                clearable
                placeholder="过滤表名或中文名..."
                class="!w-180px"
              />
              <NButton
                v-if="canViewEr && activeTab.dsId"
                size="tiny"
                secondary
                type="primary"
                @click="
                  router.push({
                    path: '/workbench/er',
                    query: { dsId: String(activeTab.dsId), schemaName: activeTab.schemaName || undefined }
                  })
                "
              >
                <template #icon>
                  <IconLucideWaypoints class="h-13px w-13px" />
                </template>
                查看 ER 图
              </NButton>
            </div>
          </div>
          <div class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto p-12px">
            <div class="grid grid-cols-1 gap-10px md:grid-cols-2 xl:grid-cols-3">
              <div
                v-for="tbl in overviewTables"
                :key="String(tbl.tableId)"
                class="cursor-pointer rd-10px border border-slate-200/75 bg-slate-50/60 p-12px transition-colors hover:border-blue-500/50 dark:border-white/8 dark:bg-[#18191d]"
                @dblclick="
                  activeTab.dsId &&
                  openTableDataTab(activeTab.dsId, tbl.tableName, tbl.dbName, tbl.schemaName, tbl.tableId)
                "
              >
                <div class="flex items-center justify-between gap-6px">
                  <div class="min-w-0 flex items-center gap-6px">
                    <DbBrandIcon kind="table" :size="15" />
                    <span class="truncate text-12.5px font-600 font-mono">{{ tbl.tableName }}</span>
                  </div>
                  <NTag v-if="tbl.sensitivityLevel" size="tiny" :bordered="false" type="info">
                    {{ tbl.sensitivityLevel }}
                  </NTag>
                </div>
                <div class="mt-4px truncate text-11.5px text-slate-500 dark:text-slate-400">
                  {{ tbl.displayName || '暂无中文业务名' }} · {{ tbl.columns?.length || 0 }} 列
                </div>
                <div class="mt-8px flex items-center gap-6px">
                  <NButton
                    size="tiny"
                    type="primary"
                    quaternary
                    @click="
                      activeTab.dsId &&
                      openTableDataTab(activeTab.dsId, tbl.tableName, tbl.dbName, tbl.schemaName, tbl.tableId)
                    "
                  >
                    看数据
                  </NButton>
                  <NButton
                    size="tiny"
                    quaternary
                    @click="
                      activeTab.dsId && openTableQuery(activeTab.dsId, tbl.tableName, tbl.dbName, tbl.schemaName, true)
                    "
                  >
                    查 SQL
                  </NButton>
                  <NButton size="tiny" quaternary @click="openTableDdl(tbl.tableId, tbl.tableName)">DDL</NButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== 右侧内嵌可拖拽停靠面板 ==================== -->
      <template v-if="useEmbeddedRightPanel && rightPanel !== 'none'">
        <div
          class="wb-right-resizer w-5px shrink-0 cursor-col-resize -mx-2px"
          title="拖拽调整右侧面板宽度"
          @mousedown="startResizeRight"
        />
        <div
          class="h-full shrink-0 overflow-hidden border-l border-slate-200/75 bg-white dark:border-white/8 dark:bg-[#1c1c1e]"
          :style="{ width: `${rightPanelWidth}px` }"
        >
          <WorkbenchAiDrawer
            v-show="rightPanel === 'ai'"
            ref="aiPanelRef"
            v-model:show="aiShowProp"
            embedded
            :ds-id="activeTab?.dsId ?? null"
            :ds-name="activeDatasourceMeta?.label || ''"
            :db-name="activeTab?.dbName || ''"
            :schema-name="activeTab?.schemaName || ''"
            :dialect="activeDialect"
            :current-sql="activeTab?.sql || ''"
            :last-error="latestStatementError"
            @apply-sql="handleApplyAiSql"
            @open-sql-tab="handleOpenAiSqlTab"
            @open-table="handleOpenTableFromAi"
          />

          <!-- 内嵌行详情检查器 -->
          <div v-if="rightPanel === 'inspector'" class="h-full flex flex-col overflow-hidden">
            <div
              class="h-40px flex shrink-0 items-center justify-between border-b border-slate-200/75 bg-slate-50/70 px-12px dark:border-white/8 dark:bg-[#18191d]"
            >
              <div class="min-w-0 flex items-center gap-6px">
                <IconLucideBraces class="h-15px w-15px shrink-0 text-slate-500 dark:text-slate-400" />
                <span class="truncate text-13px font-600">
                  行详情检视{{ inspectedPayload ? ` · ${inspectedPayload.colName}` : '' }}
                </span>
              </div>
              <div class="flex shrink-0 items-center gap-2px">
                <button
                  v-if="inspectedPayload"
                  type="button"
                  class="wb-icon-btn"
                  title="弹窗放大查看"
                  aria-label="弹窗放大查看"
                  @click="inspectorModalOpen = true"
                >
                  <IconLucideMaximize2 class="h-14px w-14px" />
                </button>
                <button type="button" class="wb-icon-btn" aria-label="收起行详情" @click="rightPanel = 'none'">
                  <IconLucideX class="h-15px w-15px" />
                </button>
              </div>
            </div>
            <div class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto p-12px">
              <NEmpty v-if="!inspectedPayload" description="双击任意结果单元格即可在此检视详情" class="py-32px" />
              <div v-else class="flex flex-col gap-12px">
                <div>
                  <div class="mb-6px flex items-center justify-between text-12px font-600">
                    <span>当前字段值（{{ inspectedPayload.colName }}）</span>
                    <NButton size="tiny" quaternary @click="copyTextWithToast(formattedInspectorVal, '字段值')">
                      <template #icon>
                        <IconLucideCopy class="h-12px w-12px" />
                      </template>
                      复制
                    </NButton>
                  </div>
                  <div
                    class="max-h-220px overflow-auto rd-8px border border-slate-200/75 bg-slate-50/70 p-10px text-11.5px dark:border-white/10 dark:bg-[#18191d]"
                  >
                    <NCode
                      :code="formattedInspectorVal"
                      :language="isInspectorJson ? 'json' : 'text'"
                      :hljs="hljs"
                      word-wrap
                    />
                  </div>
                </div>
                <div>
                  <div class="mb-6px text-12px font-600">整行记录（第 {{ inspectedPayload.rowIndex + 1 }} 行）</div>
                  <div
                    class="flex flex-col divide-y divide-slate-200/70 rd-8px border border-slate-200/75 dark:divide-white/6 dark:border-white/8"
                  >
                    <div
                      v-for="(val, key) in inspectedPayload.row"
                      :key="String(key)"
                      class="flex flex-col gap-2px px-10px py-7px text-11.5px"
                    >
                      <span class="text-slate-400 font-500 font-mono">{{ key }}</span>
                      <span class="break-all text-slate-800 font-mono dark:text-slate-200">
                        {{ val === null || val === undefined ? 'NULL' : val }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 内嵌对象 DDL 速览 -->
          <div v-if="rightPanel === 'ddl'" class="h-full flex flex-col overflow-hidden">
            <div
              class="h-40px flex shrink-0 items-center justify-between border-b border-slate-200/75 bg-slate-50/70 px-12px dark:border-white/8 dark:bg-[#18191d]"
            >
              <div class="min-w-0 flex items-center gap-6px">
                <IconLucideFileCode2 class="h-15px w-15px shrink-0 text-slate-500 dark:text-slate-400" />
                <span class="truncate text-13px font-600">{{ ddlTitle || '对象 DDL 速览' }}</span>
              </div>
              <div class="flex shrink-0 items-center gap-2px">
                <button
                  v-if="ddlContent"
                  type="button"
                  class="wb-icon-btn"
                  title="复制 DDL"
                  aria-label="复制 DDL"
                  @click="copyTextWithToast(ddlContent, 'DDL')"
                >
                  <IconLucideCopy class="h-14px w-14px" />
                </button>
                <button type="button" class="wb-icon-btn" aria-label="收起 DDL" @click="rightPanel = 'none'">
                  <IconLucideX class="h-15px w-15px" />
                </button>
              </div>
            </div>
            <div class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto p-12px">
              <NSpin :show="ddlLoading">
                <NEmpty
                  v-if="!ddlContent && !ddlLoading"
                  description="在左侧单击或右键任意表即可查看 DDL"
                  class="py-32px"
                />
                <div
                  v-else
                  class="rd-8px border border-slate-200/75 bg-slate-50/70 p-10px text-11.5px dark:border-white/10 dark:bg-[#18191d]"
                >
                  <NCode :code="ddlContent" language="sql" :hljs="hljs" word-wrap />
                </div>
              </NSpin>
            </div>
          </div>

          <!-- 内嵌执行历史 -->
          <div v-if="rightPanel === 'history'" class="h-full flex flex-col overflow-hidden">
            <div
              class="h-40px flex shrink-0 items-center justify-between border-b border-slate-200/75 bg-slate-50/70 px-12px dark:border-white/8 dark:bg-[#18191d]"
            >
              <div class="flex items-center gap-6px">
                <IconLucideHistory class="h-15px w-15px text-slate-500 dark:text-slate-400" />
                <span class="text-13px font-600">最近执行历史</span>
              </div>
              <div class="flex items-center gap-2px">
                <button type="button" class="wb-icon-btn" title="刷新历史" aria-label="刷新历史" @click="loadHistory">
                  <IconLucideRefreshCw class="h-14px w-14px" />
                </button>
                <button type="button" class="wb-icon-btn" aria-label="收起历史" @click="rightPanel = 'none'">
                  <IconLucideX class="h-15px w-15px" />
                </button>
              </div>
            </div>
            <div class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto p-10px">
              <NSpin :show="historyLoading">
                <NEmpty v-if="historyRows.length === 0" description="暂无历史记录" class="py-28px" />
                <div v-else class="flex flex-col gap-6px">
                  <div
                    v-for="hRow in historyRows"
                    :key="String(hRow.auditId)"
                    class="cursor-pointer rd-8px border border-slate-200/75 p-9px transition-colors hover:border-blue-500/50 dark:border-white/8"
                    @click="
                      createTab({
                        kind: 'SQL',
                        title: `历史_${hRow.dsName || 'SQL'}`,
                        dsId: hRow.dsId ?? null,
                        dbName: hRow.dbName || '',
                        schemaName: hRow.schemaName || '',
                        sql: hRow.sqlText || ''
                      })
                    "
                  >
                    <div class="flex items-center justify-between text-10.5px">
                      <NTag size="tiny" :bordered="false" :type="hRow.execStatus === 'SUCCESS' ? 'success' : 'error'">
                        {{ hRow.execStatus === 'SUCCESS' ? '成功' : '拦截/失败' }}
                      </NTag>
                      <span class="text-slate-400 tabular-nums">{{ hRow.durationMs }}ms</span>
                    </div>
                    <div class="mt-4px line-clamp-2 text-11px font-mono">{{ hRow.sqlText }}</div>
                  </div>
                </div>
              </NSpin>
            </div>
          </div>
        </div>
      </template>

      <!-- 窄屏兜底 AI 抽屉 -->
      <WorkbenchAiDrawer
        v-if="!useEmbeddedRightPanel"
        ref="aiPanelRef"
        v-model:show="aiShowProp"
        :embedded="false"
        :ds-id="activeTab?.dsId ?? null"
        :ds-name="activeDatasourceMeta?.label || ''"
        :db-name="activeTab?.dbName || ''"
        :schema-name="activeTab?.schemaName || ''"
        :dialect="activeDialect"
        :current-sql="activeTab?.sql || ''"
        :last-error="latestStatementError"
        @apply-sql="handleApplyAiSql"
        @open-sql-tab="handleOpenAiSqlTab"
        @open-table="handleOpenTableFromAi"
      />

      <!-- ==================== 最右 40px 竖向停靠栏（统一 Lucide 圆润线性图标 + 28×28 舒适热区） ==================== -->
      <div
        class="w-40px flex shrink-0 flex-col items-center gap-6px border-l border-slate-200/75 bg-slate-50/70 py-8px dark:border-white/8 dark:bg-[#18191d]"
      >
        <NTooltip v-if="canUseAi || canManageAiModel" trigger="hover" placement="left">
          <template #trigger>
            <button
              type="button"
              class="wb-rail-btn"
              :class="rightPanel === 'ai' ? 'is-active' : ''"
              aria-label="纯内网 AI SQL 副驾"
              @click="toggleRightPanel('ai')"
            >
              <IconLucideSparkles class="h-16px w-16px" />
            </button>
          </template>
          纯内网 AI SQL 副驾
        </NTooltip>

        <NTooltip trigger="hover" placement="left">
          <template #trigger>
            <button
              type="button"
              class="wb-rail-btn"
              :class="rightPanel === 'inspector' ? 'is-active' : ''"
              aria-label="行详情检视器"
              @click="toggleRightPanel('inspector')"
            >
              <IconLucideBraces class="h-16px w-16px" />
            </button>
          </template>
          行详情 / JSON 检视器
        </NTooltip>

        <NTooltip trigger="hover" placement="left">
          <template #trigger>
            <button
              type="button"
              class="wb-rail-btn"
              :class="rightPanel === 'ddl' ? 'is-active' : ''"
              aria-label="对象 DDL 速览"
              @click="toggleRightPanel('ddl')"
            >
              <IconLucideFileCode2 class="h-16px w-16px" />
            </button>
          </template>
          对象 DDL 速览
        </NTooltip>

        <NTooltip trigger="hover" placement="left">
          <template #trigger>
            <button
              type="button"
              class="wb-rail-btn"
              :class="rightPanel === 'history' ? 'is-active' : ''"
              aria-label="个人执行历史"
              @click="toggleRightPanel('history')"
            >
              <IconLucideHistory class="h-16px w-16px" />
            </button>
          </template>
          个人执行历史
        </NTooltip>

        <span
          v-if="(canViewEr || canExploreMetadata) && activeTab?.dsId"
          class="my-2px h-1px w-18px bg-slate-200/90 dark:bg-white/10"
        />

        <NTooltip v-if="canViewEr && activeTab?.dsId" trigger="hover" placement="left">
          <template #trigger>
            <button
              type="button"
              class="wb-rail-btn"
              aria-label="ER 实体关系图"
              @click="
                router.push({
                  path: '/workbench/er',
                  query: { dsId: String(activeTab.dsId), schemaName: activeTab.schemaName || undefined }
                })
              "
            >
              <IconLucideWaypoints class="h-16px w-16px" />
            </button>
          </template>
          打开当前数据源 ER 实体关系图
        </NTooltip>

        <NTooltip v-if="canExploreMetadata && activeTab?.dsId" trigger="hover" placement="left">
          <template #trigger>
            <button
              type="button"
              class="wb-rail-btn"
              aria-label="前往元数据探索"
              @click="router.push({ path: '/metadata/explorer', query: { dsId: String(activeTab.dsId) } })"
            >
              <IconLucideCompass class="h-16px w-16px" />
            </button>
          </template>
          前往元数据探索
        </NTooltip>
      </div>
    </div>

    <!-- 右键菜单 -->
    <NDropdown
      placement="bottom-start"
      trigger="manual"
      :x="treeMenuX"
      :y="treeMenuY"
      :options="treeContextOptions"
      :show="treeMenuShow"
      :on-clickoutside="() => (treeMenuShow = false)"
      @select="handleTreeMenuSelect"
    />

    <NDropdown
      placement="bottom-start"
      trigger="manual"
      :x="tabMenuX"
      :y="tabMenuY"
      :options="tabContextOptions"
      :show="tabMenuShow"
      :on-clickoutside="() => (tabMenuShow = false)"
      @select="handleTabMenuSelect"
    />

    <!-- 行详情放大弹窗 -->
    <NModal v-model:show="inspectorModalOpen" preset="card" title="单元格与整行详情检视" class="w-720px max-w-[92vw]">
      <div v-if="inspectedPayload" class="flex flex-col gap-12px">
        <div class="flex items-center justify-between text-12px font-600">
          <span>当前字段（{{ inspectedPayload.colName }}）</span>
          <NButton size="tiny" quaternary @click="copyTextWithToast(formattedInspectorVal, '字段值')">
            <template #icon>
              <IconLucideCopy class="h-12px w-12px" />
            </template>
            复制
          </NButton>
        </div>
        <div class="max-h-240px overflow-auto rd-8px border border-slate-200/80 p-10px dark:border-white/10">
          <NCode :code="formattedInspectorVal" :language="isInspectorJson ? 'json' : 'text'" :hljs="hljs" word-wrap />
        </div>
        <NDescriptions :column="1" label-placement="left" bordered size="small">
          <NDescriptionsItem v-for="(val, key) in inspectedPayload.row" :key="String(key)" :label="String(key)">
            <span class="break-all text-12px font-mono">{{ val === null || val === undefined ? 'NULL' : val }}</span>
          </NDescriptionsItem>
        </NDescriptions>
      </div>
    </NModal>

    <!-- 保存脚本弹窗 -->
    <NModal v-model:show="saveModalVisible" preset="card" title="保存 SQL 脚本" class="w-480px">
      <NForm label-placement="left" label-width="86" size="small">
        <NFormItem label="脚本名称" required>
          <NInput v-model:value="saveForm.scriptName" placeholder="例如：高频预警人员核查模板" />
        </NFormItem>
        <NFormItem label="所属目录">
          <NSelect
            v-model:value="saveForm.folderId"
            :options="[
              { label: '根目录（未分组）', value: 0 },
              ...folders.map(f => ({ label: f.folderName, value: f.folderId }))
            ]"
          />
        </NFormItem>
        <NFormItem label="可见范围">
          <NRadioGroup v-model:value="saveForm.scopeType">
            <NRadio value="PERSONAL">个人私有</NRadio>
            <NRadio value="TEAM">团队共享</NRadio>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="业务用途">
          <NInput v-model:value="saveForm.description" type="textarea" :rows="2" placeholder="可选：记录查询口径说明" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="saveModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingScript" @click="submitSaveScript">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 新建目录弹窗 -->
    <NModal v-model:show="folderModalVisible" preset="card" title="新建脚本目录" class="w-420px">
      <NForm label-placement="left" label-width="86" size="small">
        <NFormItem label="目录名称" required>
          <NInput v-model:value="folderForm.folderName" placeholder="例如：日常治理核查" />
        </NFormItem>
        <NFormItem label="可见范围">
          <NRadioGroup v-model:value="folderForm.scopeType">
            <NRadio value="PERSONAL">个人目录</NRadio>
            <NRadio value="TEAM">团队共享目录</NRadio>
          </NRadioGroup>
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="folderModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingFolder" @click="submitSaveFolder">创建</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.wb-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.wb-icon-btn:hover:not(:disabled) {
  background-color: rgba(148, 163, 184, 0.16);
  color: #0e42d2;
}

.wb-icon-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.wb-mini-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition: all 0.12s ease;
}

.wb-mini-action:hover {
  background-color: rgba(148, 163, 184, 0.18);
  color: #0e42d2;
}

.wb-rail-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.wb-rail-btn:hover {
  background-color: rgba(148, 163, 184, 0.18);
  color: #3b82f6;
}

.wb-rail-btn.is-active {
  background-color: rgba(59, 130, 246, 0.16);
  color: #3b82f6;
}

.wb-right-resizer {
  position: relative;
  z-index: 20;
}

.wb-right-resizer:hover {
  background-color: rgba(14, 66, 210, 0.22);
}

.wb-ide-tree :deep(.n-tree-node-wrapper) {
  padding: 1px 0;
}

.wb-ide-tree :deep(.n-tree-node) {
  height: 28px;
  border-radius: 6px;
}

.wb-ide-tree :deep(.n-tree-node-content) {
  min-height: 28px;
  min-width: 0;
  padding: 0 5px;
}

.wb-ide-tree :deep(.n-tree-node-content__text) {
  min-width: 0;
  overflow: hidden;
}

.wb-ide-tree :deep(.wb-tree-hover-actions) {
  opacity: 0;
  transition: opacity 0.12s ease;
}

.wb-ide-tree :deep(.n-tree-node:hover .wb-tree-hover-actions) {
  opacity: 1;
}

.wb-ide-scroll {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.wb-ide-scroll:hover {
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}

.wb-ide-scroll::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}

.wb-ide-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.wb-ide-scroll::-webkit-scrollbar-thumb {
  background: transparent;
  border-radius: 999px;
}

.wb-ide-scroll:hover::-webkit-scrollbar-thumb {
  background: rgba(100, 116, 139, 0.28);
}
</style>
