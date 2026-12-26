<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NTag, useMessage } from 'naive-ui';
import type { TreeOption } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import sqlLang from 'highlight.js/lib/languages/sql';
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
import { useAuth } from '@/hooks/business/auth';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';
import type { SqlSchemaTableMeta } from '@/components/custom/sql-code-editor.vue';
import WorkbenchResultPanel from './modules/workbench-result-panel.vue';
import WorkbenchAiDrawer from './modules/workbench-ai-drawer.vue';

defineOptions({
  name: 'WorkbenchSqlStudio'
});

hljs.registerLanguage('sql', sqlLang);

interface ConsoleTabState {
  id: string;
  title: string;
  scriptId?: CommonType.IdType | null;
  dsId: CommonType.IdType | null;
  dbName: string;
  schemaName: string;
  sql: string;
  dirty: boolean;
  pageSize: number;
  codeMode: Api.Workbench.CodeMode;
  results: Api.Workbench.StatementResult[];
}

const DRAFT_STORAGE_KEY = 'tianshu_workbench_sql_tabs_v1';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const { hasAuth } = useAuth();

const canExecute = computed(() => hasAuth('workbench:sql:execute'));
const canCancel = computed(() => hasAuth('workbench:sql:cancel'));
const canManageScript = computed(() => hasAuth('workbench:script:manage'));
const canExportPerm = computed(() => hasAuth('workbench:sql:export'));
const canExploreMetadata = computed(() => hasAuth('metadata:catalog:list'));
const canManageAiModel = computed(() => hasAuth('workbench:ai:model:manage'));
const aiDrawerVisible = ref(false);

// 左侧导航与状态
const leftVisible = ref(true);
const leftPanel = ref<'assets' | 'scripts' | 'history'>('assets');
const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);
const subjectProfile = ref<Api.Workbench.SubjectBrief | null>(null);
const canUseAi = computed(() => hasAuth('workbench:ai:chat') && !subjectProfile.value?.vendorRestricted);
const canInlineEdit = computed(() => hasAuth('workbench:dml:submit') && !subjectProfile.value?.vendorRestricted);
const treeData = ref<TreeOption[]>([]);
const treeLoading = ref(false);
const treeSearch = ref('');

// 置顶资产
const pins = ref<Api.Workbench.PinnedAsset[]>([]);

// 脚本与目录
const folders = ref<Api.Workbench.ScriptFolder[]>([]);
const scripts = ref<Api.Workbench.ScriptItem[]>([]);
const scriptScope = ref<string>('ALL');
const scriptKeyword = ref('');
const scriptLoading = ref(false);

// 个人执行历史
const historyRows = ref<Api.Workbench.SqlAuditLog[]>([]);
const historyLoading = ref(false);
const historyKeyword = ref('');

// Schema 离线补全缓存（按 dsId）
const schemaCache = ref<Record<string, Api.Workbench.SchemaContextResp>>({});

// 多标签控制台
const tabs = ref<ConsoleTabState[]>([]);
const activeTabId = ref('');
const editorRef = ref<InstanceType<typeof SqlCodeEditor> | null>(null);
const running = ref(false);
const activeQueryId = ref('');
const formatting = ref(false);
const exporting = ref(false);

// 保存脚本弹窗 & 目录弹窗 & DDL 抽屉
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

const ddlDrawerVisible = ref(false);
const ddlLoading = ref(false);
const ddlTitle = ref('');
const ddlContent = ref('');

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

const activeDialect = computed(() => {
  const dsId = activeTab.value?.dsId;
  if (dsId && schemaCache.value[String(dsId)]?.dsType) {
    return schemaCache.value[String(dsId)].dsType;
  }
  return activeDatasourceMeta.value?.dsType || 'postgresql';
});

const latestStatementError = computed(() => {
  const results = activeTab.value?.results || [];
  const errItem = results.find(r => r.status === 'FAILED' || r.status === 'BLOCKED');
  return errItem?.message || '';
});

function handleApplyAiSql(sql: string) {
  const tab = activeTab.value;
  if (!tab || !sql.trim()) return;
  tab.sql = sql;
  tab.dirty = true;
  persistDrafts();
  message.success('已回填候选 SQL 至编辑器，请人工核对后再点击「执行查询」');
}

const effectiveCanExport = computed(
  () => canExportPerm.value && (subjectProfile.value ? subjectProfile.value.canExport : true)
);

const pageSizeOptions = computed(() => {
  const max = subjectProfile.value?.maxPageSize || 1000;
  return [50, 200, 500, 1000].filter(v => v <= max).map(v => ({ label: `${v} 行/页`, value: v }));
});

const codeModeOptions = [
  { label: '码值：原码', value: '0' },
  { label: '码值：中文名', value: '1' },
  { label: '码值：原码/中文', value: '2' }
];

function persistDrafts() {
  try {
    const slim = tabs.value.slice(0, 12).map(t => ({
      id: t.id,
      title: t.title,
      scriptId: t.scriptId || null,
      dsId: t.dsId,
      dbName: t.dbName,
      schemaName: t.schemaName,
      sql: t.sql,
      dirty: t.dirty,
      pageSize: t.pageSize,
      codeMode: t.codeMode
    }));
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ activeTabId: activeTabId.value, tabs: slim }));
  } catch {
    // ignore quota errors
  }
}

function restoreDrafts() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.tabs) && parsed.tabs.length > 0) {
      tabs.value = parsed.tabs.map((item: any) => ({
        ...item,
        results: []
      }));
      activeTabId.value = parsed.activeTabId || tabs.value[0].id;
      return true;
    }
  } catch {
    // ignore corrupt draft
  }
  return false;
}

function createTab(init?: Partial<ConsoleTabState>) {
  const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const defaultDs = init?.dsId ?? activeTab.value?.dsId ?? datasources.value[0]?.id ?? null;
  const nextIdx = tabs.value.length + 1;
  const tab: ConsoleTabState = {
    id,
    title: init?.title || `查询 ${nextIdx}`,
    scriptId: init?.scriptId ?? null,
    dsId: defaultDs,
    dbName: init?.dbName || '',
    schemaName: init?.schemaName || '',
    sql: init?.sql ?? '-- 请输入只读 SELECT 查询，按 Ctrl/Cmd + Enter 执行\n',
    dirty: Boolean(init?.dirty),
    pageSize: init?.pageSize || Math.min(200, subjectProfile.value?.maxPageSize || 200),
    codeMode: init?.codeMode || '0',
    results: []
  };
  tabs.value.push(tab);
  activeTabId.value = id;
  if (tab.dsId) ensureSchemaLoaded(tab.dsId);
  persistDrafts();
  return tab;
}

function closeTab(tabId: string) {
  if (tabs.value.length <= 1) {
    message.info('至少保留一个查询标签页');
    return;
  }
  const idx = tabs.value.findIndex(t => t.id === tabId);
  if (idx < 0) return;
  tabs.value.splice(idx, 1);
  if (activeTabId.value === tabId) {
    activeTabId.value = tabs.value[Math.max(0, idx - 1)].id;
  }
  persistDrafts();
}

async function ensureSchemaLoaded(dsId: CommonType.IdType | null) {
  if (!dsId) return;
  const key = String(dsId);
  if (schemaCache.value[key]) return;
  const { data, error } = await fetchWorkbenchSchemaContext(dsId);
  if (!error && data) {
    schemaCache.value = { ...schemaCache.value, [key]: data };
  }
}

// ==================== 左侧元数据 4 级懒加载树 ====================

function toTreeOption(
  node: Api.Metadata.CatalogTreeNode,
  parentMeta?: { dsId?: CommonType.IdType; dsName?: string; dbName?: string; schemaName?: string }
): TreeOption {
  const isTable = node.nodeType === 'TABLE';
  const meta = {
    dsId: node.nodeType === 'DATASOURCE' ? node.id : (node.dsId ?? parentMeta?.dsId),
    dsName: node.nodeType === 'DATASOURCE' ? node.label : parentMeta?.dsName,
    dbName: node.nodeType === 'DATABASE' ? node.label : parentMeta?.dbName,
    schemaName: node.nodeType === 'SCHEMA' ? node.label : parentMeta?.schemaName
  };
  return {
    key: `${node.nodeType}:${node.id}`,
    label: node.label,
    isLeaf: isTable,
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
  const meta = option.meta as
    | { dsId?: CommonType.IdType; dsName?: string; dbName?: string; schemaName?: string }
    | undefined;
  if (!raw) return;

  if (raw.nodeType === 'DATASOURCE') {
    const { data, error } = await fetchTreeDatabases(raw.id);
    option.children = !error && data ? data.map(item => toTreeOption(item, meta)) : [];
  } else if (raw.nodeType === 'DATABASE') {
    const { data, error } = await fetchTreeSchemas(raw.id);
    option.children = !error && data ? data.map(item => toTreeOption(item, meta)) : [];
  } else if (raw.nodeType === 'SCHEMA') {
    const { data, error } = await fetchTreeTables(raw.id);
    option.children = !error && data ? data.map(item => toTreeOption(item, meta)) : [];
  }
}

function buildQuickSelectSql(tableName: string, schemaName?: string, limit = 50) {
  const qualified = schemaName && schemaName !== 'default' ? `${schemaName}.${tableName}` : tableName;
  return `SELECT *\nFROM ${qualified}\nLIMIT ${limit};`;
}

function openTableQuery(dsId: CommonType.IdType, tableName: string, dbName = '', schemaName = '', autoRun = false) {
  const sqlText = buildQuickSelectSql(tableName, schemaName, 50);
  createTab({
    title: tableName,
    dsId,
    dbName,
    schemaName,
    sql: sqlText,
    dirty: false
  });
  if (autoRun && canExecute.value) {
    setTimeout(() => runSql(sqlText, false), 80);
  }
}

async function openTableDdl(tableId: CommonType.IdType, tableName: string) {
  ddlTitle.value = `${tableName} · 建表 DDL`;
  ddlContent.value = '';
  ddlDrawerVisible.value = true;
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

function copyDdlContent() {
  if (!ddlContent.value) return;
  window.navigator?.clipboard?.writeText(ddlContent.value);
  message.success('已复制 DDL');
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

function renderTreeSuffix({ option }: { option: TreeOption }) {
  const raw = option.raw as Api.Metadata.CatalogTreeNode | undefined;
  const meta = option.meta as
    | { dsId?: CommonType.IdType; dsName?: string; dbName?: string; schemaName?: string }
    | undefined;
  if (!raw || raw.nodeType !== 'TABLE' || !meta?.dsId) return null;

  return h('div', { class: 'flex items-center gap-4px', onClick: (e: MouseEvent) => e.stopPropagation() }, [
    h(
      NButton,
      {
        text: true,
        size: 'tiny',
        type: 'primary',
        onClick: () => openTableQuery(meta.dsId!, raw.label, meta.dbName || '', meta.schemaName || '', true)
      },
      () => '查'
    ),
    h(
      NButton,
      {
        text: true,
        size: 'tiny',
        onClick: () => openTableDdl(raw.id, raw.label)
      },
      () => 'DDL'
    ),
    h(
      NButton,
      {
        text: true,
        size: 'tiny',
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
      () => '顶'
    )
  ]);
}

const filteredTreeData = computed(() => {
  const kw = treeSearch.value.trim().toLowerCase();
  if (!kw) return treeData.value;
  const filterNodes = (nodes: TreeOption[]): TreeOption[] => {
    const out: TreeOption[] = [];
    for (const n of nodes) {
      const children = Array.isArray(n.children) ? filterNodes(n.children) : undefined;
      const hit = String(n.label || '')
        .toLowerCase()
        .includes(kw);
      if (hit || (children && children.length > 0)) {
        out.push({ ...n, children });
      }
    }
    return out;
  };
  return filterNodes(treeData.value);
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
    title: item.scriptName,
    scriptId: item.scriptId,
    dsId: item.dsId ?? datasources.value[0]?.id ?? null,
    dbName: item.dbName || '',
    schemaName: item.schemaName || '',
    sql: item.sqlContent || '',
    dirty: false
  });
}

function openSaveModal() {
  const tab = activeTab.value;
  if (!tab) return;
  if (tab.scriptId) {
    // 已关联脚本直接静默保存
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

// ==================== 核心 SQL 执行、取消、格式化与导出 ====================

async function runSql(customSql?: string, explainOnly = false, pageNum = 1) {
  const tab = activeTab.value;
  if (!tab) return;
  if (!tab.dsId) {
    message.warning('请先选择目标数据源');
    return;
  }
  const sqlToRun = (customSql ?? editorRef.value?.getStatementAtCursor() ?? tab.sql).trim();
  if (!sqlToRun) {
    message.warning('请输入可执行的 SQL 语句');
    return;
  }
  const qid = `wbq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  activeQueryId.value = qid;
  running.value = true;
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
      if (data.subjectBrief) subjectProfile.value = data.subjectBrief;
      const blocked = tab.results.find(r => r.status === 'BLOCKED');
      if (blocked) {
        message.warning(blocked.message);
      }
      if (leftPanel.value === 'history') loadHistory();
    }
  } finally {
    running.value = false;
    activeQueryId.value = '';
  }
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
  if (!tab || !tab.sql.trim()) return;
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
    runSql(target.sql, false, nextPage);
  }
}

watch(
  () => activeTab.value?.dsId,
  dsId => {
    if (dsId) ensureSchemaLoaded(dsId);
  }
);

watch(leftPanel, val => {
  if (val === 'scripts') loadScriptsAndFolders();
  else if (val === 'history') loadHistory();
});

// KeepAlive 路由深链：从元数据探索/血缘/工单跳入自动新建标签页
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
  await loadDatasourcesAndTree();
  const restored = restoreDrafts();
  if (!restored) {
    createTab({ title: '查询 1' });
  } else if (activeTab.value?.dsId) {
    ensureSchemaLoaded(activeTab.value.dsId);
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
</script>

<template>
  <div class="h-full min-h-620px flex flex-col gap-10px">
    <!-- 顶部克制安全态势栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-10px rd-12px border border-slate-200/80 bg-white px-14px py-8px dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div class="flex items-center gap-10px">
        <NButton size="tiny" quaternary @click="leftVisible = !leftVisible">
          {{ leftVisible ? '收起侧栏' : '展开侧栏' }}
        </NButton>
        <span class="text-15px text-slate-900 font-600 dark:text-slate-100">SQL 查询工作台</span>
        <NTag size="small" :bordered="false" type="info">只读安全模式</NTag>
        <NTag
          v-if="subjectProfile"
          size="small"
          :bordered="false"
          :type="subjectProfile.vendorRestricted ? 'warning' : 'success'"
        >
          安全许可 {{ subjectProfile.clearanceLevel }} · 单页上限 {{ subjectProfile.maxPageSize }} 行
        </NTag>
        <NTag v-if="subjectProfile?.vendorRestricted" size="small" :bordered="false" type="error">
          外协受限 · 禁止离线导出
        </NTag>
      </div>

      <div class="flex items-center gap-8px text-12px text-slate-500 dark:text-slate-400">
        <span>快捷键：Ctrl/Cmd+Enter 执行 · Ctrl+Shift+F 格式化 · Ctrl+S 保存</span>
      </div>
    </div>

    <!-- 主 IDE 拆分工作区 -->
    <div
      class="min-h-0 flex-1 overflow-hidden rd-12px border border-slate-200/80 bg-white dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <NSplit direction="horizontal" :default-size="leftVisible ? 0.23 : 0" :min="leftVisible ? 0.16 : 0" :max="0.4">
        <!-- 左侧：资产树 / 脚本库 / 执行历史 -->
        <template #1>
          <div v-if="leftVisible" class="h-full flex flex-col border-r border-slate-200/75 dark:border-white/8">
            <div class="border-b border-slate-200/75 p-10px dark:border-white/8">
              <NRadioGroup v-model:value="leftPanel" size="small" class="w-full">
                <NRadioButton value="assets" class="flex-1 text-center">资产树</NRadioButton>
                <NRadioButton value="scripts" class="flex-1 text-center">脚本库</NRadioButton>
                <NRadioButton value="history" class="flex-1 text-center">历史</NRadioButton>
              </NRadioGroup>
            </div>

            <!-- 1. 资产树 -->
            <div v-if="leftPanel === 'assets'" class="min-h-0 flex flex-1 flex-col gap-8px p-10px">
              <div class="flex items-center gap-6px">
                <NInput v-model:value="treeSearch" size="small" clearable placeholder="过滤数据源或已展开表..." />
                <NButton size="small" quaternary @click="loadDatasourcesAndTree">刷新</NButton>
              </div>

              <!-- 置顶表速达区 -->
              <div v-if="pins.length > 0" class="rd-8px bg-slate-50 p-8px dark:bg-white/4">
                <div class="mb-4px text-11px text-slate-500 font-600 dark:text-slate-400">置顶常用表</div>
                <div class="flex flex-wrap gap-5px">
                  <NTag
                    v-for="p in pins"
                    :key="String(p.pinId)"
                    size="small"
                    closable
                    class="cursor-pointer"
                    @click="openTableQuery(p.dsId, p.tableName, p.dbName, p.schemaName, true)"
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
                    {{ p.tableName }}
                  </NTag>
                </div>
              </div>

              <div class="min-h-0 flex-1 overflow-y-auto">
                <NSpin :show="treeLoading">
                  <NTree
                    block-line
                    :data="filteredTreeData"
                    :on-load="handleTreeLoad"
                    :render-suffix="renderTreeSuffix"
                  />
                </NSpin>
              </div>
            </div>

            <!-- 2. 脚本库 -->
            <div v-else-if="leftPanel === 'scripts'" class="min-h-0 flex flex-1 flex-col gap-8px p-10px">
              <div class="flex items-center justify-between gap-6px">
                <NSelect
                  v-model:value="scriptScope"
                  size="small"
                  class="w-100px"
                  :options="[
                    { label: '全部脚本', value: 'ALL' },
                    { label: '个人私有', value: 'PERSONAL' },
                    { label: '团队共享', value: 'TEAM' }
                  ]"
                  @update:value="loadScriptsAndFolders"
                />
                <NButton v-if="canManageScript" size="tiny" type="primary" secondary @click="folderModalVisible = true">
                  + 目录
                </NButton>
              </div>
              <NInput
                v-model:value="scriptKeyword"
                size="small"
                clearable
                placeholder="搜索脚本名或用途..."
                @keyup.enter="loadScriptsAndFolders"
              />

              <div class="min-h-0 flex-1 overflow-y-auto">
                <NSpin :show="scriptLoading">
                  <div v-if="folders.length > 0" class="mb-8px flex flex-col gap-4px">
                    <div
                      v-for="f in folders"
                      :key="String(f.folderId)"
                      class="flex items-center justify-between rd-6px bg-slate-50 px-8px py-5px text-12px dark:bg-white/4"
                    >
                      <span class="truncate font-500">📁 {{ f.folderName }}</span>
                      <NPopconfirm v-if="canManageScript" @positive-click="handleDeleteFolder(f.folderId)">
                        <template #trigger>
                          <NButton text size="tiny" type="error">删</NButton>
                        </template>
                        确认删除空目录「{{ f.folderName }}」？
                      </NPopconfirm>
                    </div>
                  </div>

                  <NEmpty v-if="scripts.length === 0" description="暂无已保存脚本" class="py-24px" />
                  <div v-else class="flex flex-col gap-6px">
                    <div
                      v-for="s in scripts"
                      :key="String(s.scriptId)"
                      class="cursor-pointer rd-8px border border-slate-200/75 p-8px transition-colors hover:border-blue-400/60 dark:border-white/8"
                      @click="openSavedScript(s)"
                    >
                      <div class="flex items-center justify-between gap-6px">
                        <span class="truncate text-12px font-600">{{ s.scriptName }}</span>
                        <div class="flex items-center gap-4px" @click.stop>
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
                      <div class="mt-3px truncate text-11px text-slate-500 dark:text-slate-400">
                        {{ s.description || s.sqlContent.slice(0, 60) }}
                      </div>
                    </div>
                  </div>
                </NSpin>
              </div>
            </div>

            <!-- 3. 个人执行历史 -->
            <div v-else class="min-h-0 flex flex-1 flex-col gap-8px p-10px">
              <div class="flex items-center gap-6px">
                <NInput
                  v-model:value="historyKeyword"
                  size="small"
                  clearable
                  placeholder="搜索历史 SQL / 表名..."
                  @keyup.enter="loadHistory"
                />
                <NButton size="small" quaternary @click="loadHistory">刷新</NButton>
              </div>
              <div class="min-h-0 flex-1 overflow-y-auto">
                <NSpin :show="historyLoading">
                  <NEmpty v-if="historyRows.length === 0" description="暂无执行历史" class="py-24px" />
                  <div v-else class="flex flex-col gap-6px">
                    <div
                      v-for="hRow in historyRows"
                      :key="String(hRow.auditId)"
                      class="cursor-pointer rd-8px border border-slate-200/75 p-8px hover:border-blue-400/60 dark:border-white/8"
                      @click="
                        createTab({
                          title: `历史_${hRow.dsName || 'SQL'}`,
                          dsId: hRow.dsId ?? null,
                          dbName: hRow.dbName || '',
                          schemaName: hRow.schemaName || '',
                          sql: hRow.sqlText || ''
                        })
                      "
                    >
                      <div class="flex items-center justify-between text-11px">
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
                        <span class="text-slate-500 tabular-nums dark:text-slate-400">
                          {{ hRow.rowCount }}行 · {{ hRow.durationMs }}ms
                        </span>
                      </div>
                      <div class="mt-4px line-clamp-2 text-11px text-slate-700 font-mono dark:text-slate-300">
                        {{ hRow.sqlText }}
                      </div>
                      <div class="mt-3px text-10px text-slate-500 tabular-nums dark:text-slate-400">
                        {{ hRow.dsName }} · {{ hRow.execTime }}
                      </div>
                    </div>
                  </div>
                </NSpin>
              </div>
            </div>
          </div>
        </template>

        <!-- 右侧：多标签 SQL 编辑器 + 上下可拖拽结果集 -->
        <template #2>
          <div v-if="activeTab" class="h-full flex flex-col">
            <!-- 标签页栏 -->
            <div
              class="flex items-center gap-6px overflow-x-auto border-b border-slate-200/75 bg-slate-50/70 px-10px py-6px dark:border-white/8 dark:bg-white/3"
            >
              <div
                v-for="tab in tabs"
                :key="tab.id"
                class="group inline-flex shrink-0 cursor-pointer items-center gap-6px rd-6px border px-10px py-4px text-12px transition-colors"
                :class="
                  tab.id === activeTabId
                    ? 'border-blue-500/50 bg-white text-blue-700 font-600 shadow-xs dark:border-sky-400/40 dark:bg-[#23252a] dark:text-sky-300'
                    : 'border-transparent text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/8'
                "
                @click="activeTabId = tab.id"
              >
                <span class="max-w-140px truncate">{{ tab.title }}</span>
                <span v-if="tab.dirty" class="text-amber-500">●</span>
                <button
                  type="button"
                  class="cursor-pointer border-none bg-transparent p-0 text-11px text-slate-400 hover:text-rose-500"
                  @click.stop="closeTab(tab.id)"
                >
                  ×
                </button>
              </div>
              <NButton size="tiny" quaternary @click="createTab()">+ 新建查询</NButton>
            </div>

            <!-- IDE 执行工具栏 -->
            <div
              class="flex flex-wrap items-center justify-between gap-8px border-b border-slate-200/75 px-12px py-7px dark:border-white/8"
            >
              <div class="flex flex-wrap items-center gap-8px">
                <NSelect
                  v-model:value="activeTab.dsId"
                  size="small"
                  filterable
                  placeholder="选择数据源"
                  class="!w-180px"
                  :options="datasources.map(d => ({ label: `${d.label} (${d.dsType || 'DB'})`, value: d.id }))"
                  @update:value="persistDrafts"
                />
                <NInput
                  v-model:value="activeTab.schemaName"
                  size="small"
                  clearable
                  placeholder="Schema/库(可选)"
                  class="!w-126px"
                  @update:value="persistDrafts"
                />

                <NButton v-if="canExecute && !running" size="small" type="primary" @click="runSql(undefined, false, 1)">
                  执行查询
                </NButton>
                <NButton v-else-if="running && canCancel" size="small" type="error" @click="handleCancelRunning">
                  中止查询
                </NButton>

                <NButton
                  v-if="canExecute"
                  size="small"
                  secondary
                  :disabled="running"
                  @click="runSql(undefined, true, 1)"
                >
                  执行计划
                </NButton>
                <NButton size="small" quaternary :loading="formatting" @click="handleFormatSql">格式化</NButton>
                <NButton size="small" quaternary @click="handlePasteInClause">粘贴为 IN</NButton>
                <NButton v-if="canManageScript" size="small" quaternary :loading="savingScript" @click="openSaveModal">
                  保存脚本
                </NButton>
                <NButton
                  v-if="canUseAi || canManageAiModel"
                  size="small"
                  type="info"
                  secondary
                  @click="aiDrawerVisible = true"
                >
                  内网 AI 副驾
                </NButton>
              </div>

              <div class="flex items-center gap-6px">
                <NSelect
                  v-model:value="activeTab.pageSize"
                  size="small"
                  class="!w-108px"
                  :options="pageSizeOptions"
                  @update:value="persistDrafts"
                />
                <NSelect
                  v-model:value="activeTab.codeMode"
                  size="small"
                  class="!w-126px"
                  :options="codeModeOptions"
                  @update:value="persistDrafts"
                />
                <NButton
                  v-if="canExploreMetadata && activeTab.dsId"
                  size="tiny"
                  quaternary
                  @click="router.push({ path: '/metadata/explorer', query: { dsId: String(activeTab.dsId) } })"
                >
                  元数据探索 →
                </NButton>
              </div>
            </div>

            <!-- 上编辑器 + 下结果面板 -->
            <div class="min-h-0 flex-1 overflow-hidden">
              <NSplit direction="vertical" :default-size="0.45" :min="0.2" :max="0.78">
                <template #1>
                  <div class="h-full p-8px">
                    <SqlCodeEditor
                      ref="editorRef"
                      v-model="activeTab.sql"
                      :dialect="activeDialect"
                      :tables="activeSchemaTables"
                      @update:model-value="
                        activeTab.dirty = true;
                        persistDrafts();
                      "
                      @execute="sqlStr => canExecute && runSql(sqlStr, false, 1)"
                      @format="handleFormatSql"
                      @save="canManageScript && openSaveModal()"
                    />
                  </div>
                </template>
                <template #2>
                  <WorkbenchResultPanel
                    :results="activeTab.results"
                    :loading="running"
                    :can-export="effectiveCanExport"
                    :exporting="exporting"
                    :can-edit="canInlineEdit"
                    :ds-id="activeTab.dsId"
                    :db-name="activeTab.dbName"
                    :schema-name="activeTab.schemaName"
                    :dialect="activeDialect"
                    @change-page="handleChangeResultPage"
                    @export="handleExportStatement"
                    @open-changes="router.push('/workbench/changes')"
                  />
                </template>
              </NSplit>
            </div>
          </div>
        </template>
      </NSplit>
    </div>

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

    <!-- 对象 DDL 速览抽屉 -->
    <NDrawer v-model:show="ddlDrawerVisible" width="min(720px, 92vw)">
      <NDrawerContent :title="ddlTitle" closable :native-scrollbar="false">
        <NSpin :show="ddlLoading">
          <div class="mb-8px flex justify-end">
            <NButton size="tiny" quaternary @click="copyDdlContent">复制 DDL</NButton>
          </div>
          <NCode :code="ddlContent" language="sql" :hljs="hljs" word-wrap />
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 纯内网 AI SQL 副驾抽屉（零公网外联、零样本外泄、人工确认回填） -->
    <WorkbenchAiDrawer
      v-model:show="aiDrawerVisible"
      :ds-id="activeTab?.dsId ?? null"
      :ds-name="activeDatasourceMeta?.label || ''"
      :db-name="activeTab?.dbName || ''"
      :schema-name="activeTab?.schemaName || ''"
      :dialect="activeDialect"
      :current-sql="activeTab?.sql || ''"
      :last-error="latestStatementError"
      @apply-sql="handleApplyAiSql"
    />
  </div>
</template>
