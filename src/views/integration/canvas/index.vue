<script setup lang="ts">
import { computed, markRaw, nextTick, onActivated, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { graphlib, layout as dagreLayout } from '@dagrejs/dagre';
import hljs from 'highlight.js/lib/core';
import iniLang from 'highlight.js/lib/languages/ini';
import jsonLang from 'highlight.js/lib/languages/json';
import { type Connection, type Edge, MarkerType, type Node, VueFlow, useVueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';
import '@vue-flow/minimap/dist/style.css';
import { fetchCatalogTables, fetchGetDatasourceList, fetchGetTableDetail } from '@/service/api/metadata';
import {
  fetchStdCodeSetPage,
  fetchStdDataElementPage,
  fetchStdLogicalModelDetail,
  fetchStdLogicalModelPage
} from '@/service/api/governance';
import {
  fetchCreateTargetFromModel,
  fetchDryRunIntJob,
  fetchIntJobDetail,
  fetchIntJobTemplates,
  fetchIntPreviewCron,
  fetchIntVirtualTableList,
  fetchIntZetaOptionRules,
  fetchOfflineIntJob,
  fetchPreviewIntCompile,
  fetchPublishIntJob,
  fetchRunIntJob,
  fetchSaveIntJob
} from '@/service/api/integration';
import { fetchSelectableEngineClusters } from '@/service/api/monitor/engine';
import { extractRequestErrorMessage, isRequestErrorNotified } from '@/service/request/shared';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import {
  DIRTY_POLICY_OPTIONS,
  FORMAT_TYPE_OPTIONS,
  JOB_MODE_LABEL,
  JOB_MODE_OPTIONS,
  MISSED_FIRE_OPTIONS,
  PIPELINE_STAGE_OPTIONS,
  type PaletteOperator,
  SCHEMA_GATE_OPTIONS,
  SEATUNNEL_OPERATOR_GROUPS,
  SUBMIT_CHANNEL_OPTIONS,
  SYNC_TYPE_OPTIONS,
  formatOrgLayerLabel,
  getOperatorLabel
} from '../components/int-constants';
import IntTermHelp from '../components/int-term-help.vue';
import StFlowNode, { type StNodeCardData } from '../components/st-flow-node.vue';
import StudioReconcilePanel from '../components/studio-reconcile-panel.vue';
import StudioRunsPanel from '../components/studio-runs-panel.vue';
import StudioVersionsPanel from '../components/studio-versions-panel.vue';

hljs.registerLanguage('ini', iniLang);
hljs.registerLanguage('json', jsonLang);

defineOptions({ name: 'IntegrationCanvas' });

const route = useRoute();
const router = useRouter();
const { fitView, screenToFlowCoordinate } = useVueFlow();

const nodeTypes = {
  stNode: markRaw(StFlowNode) as any
};

// 工作台顶层 360° 生命周期 Tab
const activeTab = ref<'editor' | 'runs' | 'reconcile' | 'versions'>('editor');
// 编排开发三态：表单向导 ↔ 拓扑画布 ↔ HOCON/DS 脚本
const editorMode = ref<'form' | 'canvas' | 'code'>('form');
// DataWorks 风格右侧垂直抽屉（窄屏默认收起防止挤压画布）
const rightDrawer = ref<'node' | 'schedule' | 'governance' | 'schema' | null>(
  typeof window !== 'undefined' && window.innerWidth >= 1380 ? 'schedule' : null
);

const loading = ref(false);
const saving = ref(false);
const compiling = ref(false);
const runningNow = ref(false);
const dryRunning = ref(false);
const sourceTablesLoading = ref(false);
let sourceTableSearchTimer: ReturnType<typeof setTimeout> | null = null;
const dryRunDrawerShow = ref(false);
const dryRunResult = ref<Api.Integration.DryRunPreviewResult | null>(null);
const paletteKeyword = ref('');
const tplModalShow = ref(false);
const publishModalShow = ref(false);
const publishErrorMsg = ref('');
const publishing = ref(false);
const publishOpts = reactive({ syncToDolphin: true, onlineSchedule: false });

// Zeta /option-rules 动态高级参数
const optionRulesLoading = ref(false);
const dynamicOptionRules = ref<
  Array<{ key: string; type: string; required: boolean; defaultValue: any; description: string }>
>([]);
const dynamicOptionSource = ref('');

const runsRef = ref<InstanceType<typeof StudioRunsPanel> | null>(null);
const reconcileRef = ref<InstanceType<typeof StudioReconcilePanel> | null>(null);
const versionsRef = ref<InstanceType<typeof StudioVersionsPanel> | null>(null);

// 基础引用数据
const templates = ref<Api.Integration.JobTemplate[]>([]);
const datasources = ref<Api.Metadata.Datasource[]>([]);
const virtualTables = ref<Api.Integration.VirtualTable[]>([]);
const logicalModels = ref<Api.GovernanceStandard.StdLogicalModel[]>([]);
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const dataElements = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const zetaClusters = ref<Api.MonitorEngine.SelectableEngineCluster[]>([]);
const dsClusters = ref<Api.MonitorEngine.SelectableEngineCluster[]>([]);
const tablesByDs = ref<Record<string, Api.Metadata.MetaTableListItem[]>>({});
const referencesLoaded = ref(false);
let lastRouteInitKey = '';

// 表单态辅助状态
const sourceMode = ref<'TABLE' | 'VTABLE'>('TABLE');
const loadingCols = ref(false);
const ddlLoading = ref(false);
const ddlPreview = ref<Record<string, any> | null>(null);
const targetSchemaInput = ref('public');
const includeDualTrack = ref(false);
const cronPreviewTimes = ref<string[]>([]);
const cronPreviewLoading = ref(false);

interface FieldMappingRow {
  sourceField: string;
  sourceType: string;
  targetField: string;
  targetType: string;
  transformExpr: string;
  comment: string;
}

// 统一作业状态（SSOT：表单、画布、脚本共享同一模型）
const form = reactive({
  jobId: null as CommonType.IdType | null,
  jobCode: '',
  jobName: '新建数据同步任务',
  jobDesc: '',
  jobMode: 'BATCH',
  executionMode: 'PERIODIC' as 'PERIODIC' | 'ONCE' | 'REALTIME',
  pipelineStage: 'INGEST_ODS',
  creationMode: 'WIZARD',
  submitChannel: 'DOLPHIN_ZETA_REST',
  sourceDsId: null as CommonType.IdType | null,
  sourceTableId: null as CommonType.IdType | null,
  sourceVtableId: null as CommonType.IdType | null,
  sourceTableName: '',
  targetDsId: null as CommonType.IdType | null,
  targetTableName: '',
  logicalModelId: null as CommonType.IdType | null,
  resourceCode: '',
  syncType: 'INCREMENT',
  incrementColumn: 'update_time',
  incrementType: 'TIMESTAMP',
  whereCondition: '',
  splitSize: 8096,
  fetchSize: 1024,
  partitionColumn: '',
  partitionNum: 0,
  cdcStartupMode: 'initial',
  cdcSlotName: 'tianshu_cdc_slot',
  cdcDecodingPlugin: 'pgoutput',
  cdcServerId: 5601,
  cdcDatabaseNames: '',
  cdcSchemaNames: '',
  ignoreTmpFile: true,
  schemaGatePolicy: 'GATE_STOP',
  parallelism: 2,
  checkpointIntervalMs: 30000,
  readLimitRps: 0,
  readLimitBps: 0,
  dirtyPolicy: 'ROUTE_TO_TABLE',
  dirtyMaxRows: 1000,
  injectGa240Cols: '1' as '0' | '1',
  zetaClusterId: null as CommonType.IdType | null,
  dsClusterId: null as CommonType.IdType | null,
  cronExpr: '0 0 2 * * ?',
  missedFirePolicy: 'SKIP_MISSED',
  reconcileEnabled: '1' as '0' | '1',
  lineageEnabled: '1' as '0' | '1',
  publishStatus: 'DRAFT',
  publishedVersion: 0,
  draftVersion: 1,
  changeRemark: ''
});

const fieldMappings = ref<FieldMappingRow[]>([]);
const dagNodes = ref<Api.Integration.DagNode[]>([]);
const dagEdges = ref<Api.Integration.DagEdge[]>([]);
const selectedNodeId = ref<string | null>(null);
const compileResult = ref<Api.Integration.CompilePreviewResult | null>(null);

// FieldMapper / Copy 辅助编辑态
const mapperAddSrc = ref('');
const mapperAddTarget = ref('');

let nodeSeq = 20;

const ADVANCED_OP_TYPES = new Set([
  'DataValidator',
  'GaDictMap',
  'GaNorm201',
  'FieldEncrypt',
  'Calcite',
  'FilterRowKind',
  'ProblemSink',
  'Replace',
  'Sql',
  'Copy',
  'Split',
  'RegexExtract',
  'JsonPath',
  'TableRename',
  'TableMerge',
  'DorisSource',
  'OpenSearch',
  'NebulaGraph',
  'FtpFileSink',
  'SftpFileSink',
  'HttpSink'
]);

const isAdvancedTopology = computed(() => {
  if (dagEdges.value.some(e => e.portType === 'error')) return true;
  if (dagNodes.value.length > 4) return true;
  return dagNodes.value.some(n => ADVANCED_OP_TYPES.has(n.type));
});

const hasStreamCronConflict = computed(
  () =>
    (form.jobMode === 'STREAMING' || form.jobMode === 'MULTI_TABLE') &&
    form.submitChannel.startsWith('DOLPHIN') &&
    Boolean(form.cronExpr?.trim())
);

const dsOptions = computed(() => datasources.value.map(d => ({ label: `${d.dsName} (${d.dsType})`, value: d.dsId })));

const dsTypeMap = computed<Record<string, string>>(() => {
  const m: Record<string, string> = {};
  datasources.value.forEach(d => {
    m[String(d.dsId)] = (d.dsType || 'postgresql').toLowerCase();
  });
  return m;
});

const selectedVtableObj = computed(
  () => virtualTables.value.find(v => String(v.vtableId) === String(form.sourceVtableId)) || null
);

const sourceEngineType = computed(() => {
  if (sourceMode.value === 'VTABLE') {
    const vt = selectedVtableObj.value;
    return vt?.connectorType === 'KAFKA' ? 'kafka' : vt?.connectorType === 'S3' ? 's3' : 'generic';
  }
  return form.sourceDsId ? dsTypeMap.value[String(form.sourceDsId)] || 'postgresql' : 'postgresql';
});

const targetEngineType = computed(() =>
  form.targetDsId ? dsTypeMap.value[String(form.targetDsId)] || 'doris' : 'doris'
);

const virtualTableOptions = computed(() =>
  virtualTables.value.map(v => ({
    label: `[${v.connectorType}] ${v.virtualDb}.${v.virtualTableName}${v.displayName ? ` (${v.displayName})` : ''}`,
    value: v.vtableId
  }))
);

const modelOptions = computed(() =>
  logicalModels.value.map(m => ({
    label: `${m.modelCode} · ${m.modelName} (${formatOrgLayerLabel(m.orgLayerCode)})`,
    value: m.modelId
  }))
);

const codeSetOptions = computed(() =>
  codeSets.value.map(cs => ({ label: `${cs.codeSetCode} · ${cs.codeSetName}`, value: cs.codeSetCode }))
);

const dataElementOptions = computed(() =>
  dataElements.value.map(de => ({
    label: `${de.internalId} · ${de.cnName} (${de.identifier})`,
    value: String(de.deId)
  }))
);

const zetaOptions = computed(() =>
  zetaClusters.value.map(c => ({ label: `${c.clusterName} [${c.healthStatus}]`, value: c.clusterId }))
);

const dsClusterOptions = computed(() =>
  dsClusters.value.map(c => ({ label: `${c.clusterName} [${c.healthStatus}]`, value: c.clusterId }))
);

const ROLE_MAP: Record<string, StNodeCardData['role']> = {};
SEATUNNEL_OPERATOR_GROUPS.forEach(g => {
  g.items.forEach(item => {
    ROLE_MAP[item.type] = item.role;
  });
});

function inferRole(type: string): StNodeCardData['role'] {
  if (ROLE_MAP[type]) return ROLE_MAP[type];
  if (type === 'DataValidator') return 'validator';
  if (type.startsWith('Ga') || type === 'FieldEncrypt' || type === 'FilterRowKind') return 'police';
  if (type.endsWith('Sink') || ['Doris', 'OpenSearch', 'NebulaGraph'].includes(type)) return 'sink';
  if (['Jdbc', 'DorisSource', 'CDC', 'Kafka', 'SftpFile', 'FtpFile', 'Http'].includes(type)) return 'source';
  return 'transform';
}

function summarizeNodeConfig(n: Api.Integration.DagNode): string {
  const c = n.config || {};
  if (c.tableName) return String(c.tableName);
  if (c.topic) return `topic: ${c.topic}`;
  if (c.index) return `index: ${c.index}`;
  if (c.spaceName) return `space: ${c.spaceName}/${c.tagName || ''}`;
  if (c.path) return String(c.path);
  if (c.url) return String(c.url).slice(0, 32);
  if (c.codeSetCode) return `${c.sourceColumn || ''} -> ${c.codeSetCode}`;
  if (c.normRule) return `${c.sourceColumn || ''} [${c.normRule}]`;
  if (c.pkColumns) return `PK: ${c.pkColumns}`;
  if (c.error_table) return `脏表: ${c.error_table}`;
  if (c.target_table) return `合并至: ${c.target_table}`;
  if (c.prefix || c.suffix) return `${c.prefix || ''}*${c.suffix || ''}`;
  if (c.query) return String(c.query).slice(0, 32);
  return '';
}

const flowNodes = computed<Node<StNodeCardData>[]>(() =>
  dagNodes.value.map(n => {
    const schema = compileResult.value?.schemas?.[n.id];
    return {
      id: n.id,
      type: 'stNode',
      position: { x: n.x ?? 100, y: n.y ?? 120 },
      data: {
        type: n.type,
        label: n.label || n.type,
        role: inferRole(n.type),
        summary: summarizeNodeConfig(n),
        outColCount: schema?.outputColumns?.length ?? 0,
        errColCount: schema?.errorOutputColumns?.length ?? 0,
        selected: selectedNodeId.value === n.id
      }
    };
  })
);

const flowEdges = computed<Edge[]>(() =>
  dagEdges.value.map(e => {
    const isErr = e.portType === 'error';
    return {
      id: e.id,
      source: e.from,
      target: e.to,
      sourceHandle: isErr ? 'error' : 'main',
      targetHandle: 'in',
      animated: isErr,
      label: isErr ? '异常脏数据旁路' : undefined,
      labelStyle: isErr ? { fill: '#e11d48', fontSize: '10px', fontWeight: 700 } : undefined,
      style: isErr
        ? { stroke: '#f43f5e', strokeWidth: 2.2, strokeDasharray: '6 4' }
        : { stroke: '#0e42d2', strokeWidth: 2 },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isErr ? '#f43f5e' : '#0e42d2'
      }
    };
  })
);

const selectedNode = computed<Api.Integration.DagNode | null>(
  () => dagNodes.value.find(n => n.id === selectedNodeId.value) || null
);

const selectedNodeSchema = computed<Api.Integration.NodeSchemaState | null>(() => {
  if (!selectedNodeId.value || !compileResult.value?.schemas) return null;
  return compileResult.value.schemas[selectedNodeId.value] || null;
});

const selectedNodeSnippet = computed<string>(() => {
  if (!selectedNodeId.value || !compileResult.value?.nodeSnippets) return '';
  return compileResult.value.nodeSnippets[selectedNodeId.value] || '';
});

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const highlightedHoconHtml = computed(() => {
  const code = compileResult.value?.hocon || '# 尚未编译，请点击顶栏「校验编译」';
  try {
    return hljs.highlight(code, { language: 'ini' }).value;
  } catch {
    return escapeHtml(code);
  }
});

const highlightedDsJsonHtml = computed(() => {
  const code = compileResult.value?.dsPayload ? JSON.stringify(compileResult.value.dsPayload, null, 2) : '// 尚未编译';
  try {
    return hljs.highlight(code, { language: 'json' }).value;
  } catch {
    return escapeHtml(code);
  }
});

const filteredPaletteGroups = computed(() => {
  const kw = paletteKeyword.value.trim().toLowerCase();
  if (!kw) return SEATUNNEL_OPERATOR_GROUPS;
  return SEATUNNEL_OPERATOR_GROUPS.map(g => ({
    ...g,
    items: g.items.filter(
      it =>
        it.label.toLowerCase().includes(kw) || it.type.toLowerCase().includes(kw) || it.desc.toLowerCase().includes(kw)
    )
  })).filter(g => g.items.length > 0);
});

function originTagColor(tag: string): 'default' | 'info' | 'success' | 'warning' | 'error' {
  if (tag === 'GA240') return 'warning';
  if (tag === 'GA_DICT' || tag === 'GA201') return 'success';
  if (tag === 'DIRTY_META') return 'error';
  if (tag === 'SOURCE') return 'info';
  return 'default';
}

async function ensureTablesForDs(dsId: CommonType.IdType | null | undefined, keyword = '', forceRefresh = false) {
  if (!dsId) return;
  const key = String(dsId);
  const kw = keyword.trim();
  if (!forceRefresh && !kw && tablesByDs.value[key]) return;
  sourceTablesLoading.value = true;
  try {
    const { data, error } = await fetchCatalogTables({
      dsId,
      keyword: kw || undefined,
      pageNum: 1,
      pageSize: 100
    });
    if (!error && data) {
      tablesByDs.value[key] = data.rows || [];
    }
  } finally {
    sourceTablesLoading.value = false;
  }
}

function handleSourceDsChange(val: CommonType.IdType | null) {
  form.sourceTableId = null;
  form.sourceTableName = '';
  fieldMappings.value = [];
  if (val) {
    ensureTablesForDs(val, '', true);
  }
}

function handleSourceTableSearch(keyword: string) {
  if (!form.sourceDsId) return;
  if (sourceTableSearchTimer) {
    clearTimeout(sourceTableSearchTimer);
  }
  sourceTableSearchTimer = setTimeout(() => {
    ensureTablesForDs(form.sourceDsId, keyword, true);
  }, 250);
}

function getTableOptionsForDs(dsId: CommonType.IdType | null | undefined) {
  if (!dsId) return [];
  return (tablesByDs.value[String(dsId)] || []).map(t => ({
    label: `${t.schemaName ? `${t.schemaName}.` : ''}${t.tableName}${t.displayComment ? ` — ${t.displayComment}` : ''}`,
    value: t.tableId,
    fullName: t.schemaName ? `${t.schemaName}.${t.tableName}` : t.tableName,
    tableNameOnly: t.tableName
  }));
}

async function handleSourceTableSelect(tableId: CommonType.IdType | null, keepMappings = false) {
  if (!tableId) return;
  const opts = getTableOptionsForDs(form.sourceDsId);
  const hit = opts.find(o => String(o.value) === String(tableId));
  if (hit) {
    form.sourceTableName = hit.fullName;
    if (!form.targetTableName) form.targetTableName = `ods_${hit.tableNameOnly}`;
    if (!form.jobId && (!form.jobName || form.jobName === '新建数据同步任务')) {
      form.jobName = `${hit.tableNameOnly} 数据同步`;
    }
  }
  if (keepMappings && fieldMappings.value.length > 0) return;

  loadingCols.value = true;
  try {
    const { data, error } = await fetchGetTableDetail(tableId);
    if (!error && data?.columns?.length) {
      form.sourceTableName = data.schemaName ? `${data.schemaName}.${data.tableName}` : data.tableName;
      fieldMappings.value = data.columns.map(col => ({
        sourceField: col.columnName,
        sourceType: col.dataType || col.rawDataType || 'VARCHAR',
        targetField: col.columnName,
        targetType: col.dataType || col.rawDataType || 'VARCHAR',
        transformExpr: '',
        comment: col.displayComment || col.sourceComment || ''
      }));
      const tsCol = data.columns.find(c => /update_time|modify_time|gxsj|cjsj|updated_at/i.test(c.columnName));
      if (form.syncType === 'INCREMENT') {
        form.incrementColumn = tsCol ? tsCol.columnName : '';
      } else {
        form.incrementColumn = '';
      }
    }
  } finally {
    loadingCols.value = false;
  }
}

function handleVirtualTableSelect(vtableId: CommonType.IdType | null) {
  const hit = virtualTables.value.find(v => String(v.vtableId) === String(vtableId));
  if (!hit) return;
  form.sourceTableName = `${hit.virtualDb}.${hit.virtualTableName}`;
  if (!form.targetTableName) form.targetTableName = `ods_${hit.virtualTableName}`;
  if (!form.jobId && (!form.jobName || form.jobName === '新建数据同步任务')) {
    form.jobName = `${hit.displayName || hit.virtualTableName} 非关系源接入`;
  }
  if (hit.connectorType === 'KAFKA') {
    form.jobMode = 'STREAMING';
    form.syncType = 'CDC';
    form.submitChannel = 'ZETA_DIRECT';
    form.cronExpr = '';
  }
  fieldMappings.value = (hit.fieldsJson || []).map(f => ({
    sourceField: f.name,
    sourceType: f.type || 'STRING',
    targetField: f.name,
    targetType: f.type || 'STRING',
    transformExpr: '',
    comment: f.comment || ''
  }));
}

function handleNodeVtableSelect(vtableId: CommonType.IdType | null) {
  if (!selectedNode.value || !vtableId) return;
  const hit = virtualTables.value.find(v => String(v.vtableId) === String(vtableId));
  if (!hit) return;
  const props = hit.connectorPropsJson || {};
  if (selectedNode.value.type === 'Kafka' || selectedNode.value.type === 'KafkaSink') {
    if (props.topic) selectedNode.value.config.topic = String(props.topic);
    if (props.consumerGroup) selectedNode.value.config.consumerGroup = String(props.consumerGroup);
    if (hit.formatType) selectedNode.value.config.format = hit.formatType;
  } else if (['SftpFile', 'FtpFile', 'SftpFileSink', 'FtpFileSink'].includes(selectedNode.value.type)) {
    if (props.path) selectedNode.value.config.path = String(props.path);
    if (props.fieldDelimiter) selectedNode.value.config.fieldDelimiter = String(props.fieldDelimiter);
    if (hit.formatType) selectedNode.value.config.fileFormat = hit.formatType;
  } else if (['Http', 'HttpSink'].includes(selectedNode.value.type)) {
    if (props.url) selectedNode.value.config.url = String(props.url);
    if (props.method) selectedNode.value.config.method = String(props.method);
    if (hit.formatType) selectedNode.value.config.format = hit.formatType;
  }
}

async function handleModelDdl(executeDdl: boolean, prefillModelFields = false) {
  if (!form.logicalModelId) {
    window.$message?.warning('请先选择数据标准逻辑模型');
    return;
  }
  if (executeDdl && !form.targetDsId) {
    window.$message?.warning('执行建表前请先选择目标数据源');
    return;
  }
  ddlLoading.value = true;
  try {
    const tasks: Array<Promise<any>> = [
      fetchCreateTargetFromModel({
        modelId: form.logicalModelId,
        targetDsId: form.targetDsId,
        targetSchema: targetSchemaInput.value,
        includeGa240: form.injectGa240Cols === '1',
        includeDualTrack: includeDualTrack.value,
        executeDdl
      })
    ];
    if (prefillModelFields) {
      tasks.push(fetchStdLogicalModelDetail(form.logicalModelId));
    }
    const [ddlRes, detailRes] = await Promise.all(tasks);
    if (!ddlRes.error && ddlRes.data) {
      ddlPreview.value = ddlRes.data;
      if (ddlRes.data.fullTableName) form.targetTableName = String(ddlRes.data.fullTableName);
      window.$message?.success(String(ddlRes.data.message || (executeDdl ? '标准表创建成功' : '四方言 DDL 已编译')));
    }
    if (detailRes && !detailRes.error && detailRes.data) {
      const m = detailRes.data.model;
      if (m && (!form.jobName || form.jobName === '新建数据同步任务')) {
        form.jobName = `${m.modelName} 标化入库任务`;
      }
      if (!fieldMappings.value.length && Array.isArray(detailRes.data.fields) && detailRes.data.fields.length) {
        fieldMappings.value = detailRes.data.fields.map((ef: Api.GovernanceStandard.EnrichedModelField) => ({
          sourceField: ef.field.itemIdent,
          sourceType: ef.dataType || 'VARCHAR',
          targetField: ef.field.itemIdent,
          targetType: ef.dataType || 'VARCHAR',
          transformExpr: '',
          comment: ef.field.itemName || ef.deCnName || ''
        }));
      }
    }
  } finally {
    ddlLoading.value = false;
  }
}

async function handlePreviewCron() {
  if (!form.cronExpr?.trim()) return;
  cronPreviewLoading.value = true;
  try {
    const { data, error } = await fetchIntPreviewCron(form.cronExpr.trim(), form.dsClusterId);
    if (!error && data) cronPreviewTimes.value = data;
  } finally {
    cronPreviewLoading.value = false;
  }
}

async function loadReferences() {
  if (referencesLoaded.value) return;
  const [tplRes, dsRes, vtRes, modelRes, csRes, deRes, zRes, dRes] = await Promise.all([
    fetchIntJobTemplates(),
    fetchGetDatasourceList({ pageNum: 1, pageSize: 200 }),
    fetchIntVirtualTableList(),
    fetchStdLogicalModelPage({ pageNum: 1, pageSize: 100 }),
    fetchStdCodeSetPage({ pageNum: 1, pageSize: 100 }),
    fetchStdDataElementPage({ pageNum: 1, pageSize: 100 }),
    fetchSelectableEngineClusters('SEATUNNEL_ZETA'),
    fetchSelectableEngineClusters('DOLPHINSCHEDULER')
  ]);
  if (!tplRes.error && tplRes.data) templates.value = tplRes.data || [];
  if (!dsRes.error && dsRes.data) datasources.value = dsRes.data.rows || [];
  if (!vtRes.error && vtRes.data) virtualTables.value = vtRes.data || [];
  if (!modelRes.error && modelRes.data) logicalModels.value = modelRes.data.rows || [];
  if (!csRes.error && csRes.data) codeSets.value = csRes.data.rows || [];
  if (!deRes.error && deRes.data) dataElements.value = deRes.data.rows || [];
  if (!zRes.error && zRes.data) zetaClusters.value = zRes.data || [];
  if (!dRes.error && dRes.data) dsClusters.value = dRes.data || [];
  referencesLoaded.value = true;
}

function syncEndpointsFromDag() {
  if (!dagNodes.value.length) return;
  const src = dagNodes.value.find(n => inferRole(n.type) === 'source');
  const sink = dagNodes.value.find(n => inferRole(n.type) === 'sink' && n.type !== 'ProblemSink');
  if (src) {
    if (src.config?.dsId) form.sourceDsId = src.config.dsId;
    if (src.config?.tableName) form.sourceTableName = String(src.config.tableName);
    else if (src.config?.topic) form.sourceTableName = `kafka.${src.config.topic}`;
    else if (src.config?.path) form.sourceTableName = String(src.config.path);
  }
  if (sink) {
    if (sink.config?.dsId) form.targetDsId = sink.config.dsId;
    if (sink.config?.tableName) form.targetTableName = String(sink.config.tableName);
    else if (sink.config?.topic) form.targetTableName = `kafka.${sink.config.topic}`;
    else if (sink.config?.index) form.targetTableName = `opensearch.${sink.config.index}`;
  }
}

function buildPayload(forceSynthesizeFromForm = false) {
  const useCanvasDag =
    !forceSynthesizeFromForm &&
    (editorMode.value === 'canvas' || isAdvancedTopology.value) &&
    dagNodes.value.length > 0;
  if (useCanvasDag) {
    syncEndpointsFromDag();
  }
  return {
    jobId: form.jobId,
    jobCode: form.jobCode || undefined,
    jobName: form.jobName.trim() || '未命名同步任务',
    jobDesc: form.jobDesc,
    jobMode: form.jobMode,
    executionMode: form.jobMode === 'STREAMING' || form.syncType === 'CDC' ? 'REALTIME' : form.executionMode,
    pipelineStage: form.pipelineStage,
    creationMode: useCanvasDag ? 'CANVAS' : 'WIZARD',
    submitChannel: form.submitChannel,
    sourceDsId: sourceMode.value === 'TABLE' ? form.sourceDsId : null,
    sourceTableId: sourceMode.value === 'TABLE' ? form.sourceTableId : null,
    sourceVtableId: sourceMode.value === 'VTABLE' ? form.sourceVtableId : null,
    sourceTableName: form.sourceTableName || 'public.source_table',
    targetDsId: form.targetDsId,
    targetTableName: form.targetTableName || 'public.ods_target_table',
    logicalModelId: form.logicalModelId,
    resourceCode: form.resourceCode,
    syncType: form.syncType,
    incrementColumn: form.syncType === 'INCREMENT' ? form.incrementColumn : '',
    incrementType: form.incrementType,
    ga211ReadStrategyJson: {
      splitSize: form.splitSize,
      fetchSize: form.fetchSize,
      partitionColumn: form.partitionColumn || undefined,
      partitionNum: form.partitionNum || undefined,
      ignoreTmpFile: form.ignoreTmpFile,
      whereCondition: form.whereCondition,
      ...(form.syncType === 'CDC'
        ? {
            startupMode: form.cdcStartupMode,
            slotName: form.cdcSlotName,
            decodingPluginName: form.cdcDecodingPlugin,
            serverId: form.cdcServerId,
            databaseNames: form.cdcDatabaseNames || undefined,
            schemaNames: form.cdcSchemaNames || undefined
          }
        : {})
    },
    schemaGatePolicy: form.schemaGatePolicy,
    parallelism: form.parallelism,
    checkpointIntervalMs: form.checkpointIntervalMs,
    readLimitRps: form.readLimitRps,
    readLimitBps: form.readLimitBps,
    dirtyPolicy: form.dirtyPolicy,
    dirtyMaxRows: form.dirtyMaxRows,
    injectGa240Cols: form.injectGa240Cols,
    zetaClusterId: form.zetaClusterId,
    dsClusterId: form.dsClusterId,
    cronExpr: form.submitChannel === 'ZETA_DIRECT' || form.executionMode === 'ONCE' ? '' : form.cronExpr,
    missedFirePolicy: form.missedFirePolicy,
    reconcileEnabled: form.reconcileEnabled,
    lineageEnabled: form.lineageEnabled,
    changeRemark: form.changeRemark || (useCanvasDag ? '通过一体化工作台(画布)保存' : '通过一体化工作台(表单向导)保存'),
    wizardConfigJson: {
      sourceMode: sourceMode.value,
      whereCondition: form.whereCondition,
      splitSize: form.splitSize,
      fetchSize: form.fetchSize,
      partitionColumn: form.partitionColumn,
      partitionNum: form.partitionNum,
      cdcStartupMode: form.cdcStartupMode,
      cdcSlotName: form.cdcSlotName,
      cdcDecodingPlugin: form.cdcDecodingPlugin,
      cdcServerId: form.cdcServerId,
      cdcDatabaseNames: form.cdcDatabaseNames,
      cdcSchemaNames: form.cdcSchemaNames,
      ignoreTmpFile: form.ignoreTmpFile
    },
    fieldMappingsJson: fieldMappings.value.filter(f => f.sourceField.trim()),
    dagNodesJson: useCanvasDag ? dagNodes.value : [],
    dagEdgesJson: useCanvasDag ? dagEdges.value : []
  };
}

async function runPreviewCompile(silent = false, forceSynthesize = false) {
  compiling.value = true;
  try {
    const { data, error } = await fetchPreviewIntCompile(buildPayload(forceSynthesize));
    if (!error && data) {
      compileResult.value = data;
      if (forceSynthesize || !dagNodes.value.length) {
        dagNodes.value = JSON.parse(JSON.stringify(data.synthesizedNodes || []));
        dagEdges.value = JSON.parse(JSON.stringify(data.synthesizedEdges || []));
        if (!selectedNodeId.value && dagNodes.value.length) {
          selectedNodeId.value = dagNodes.value[0].id;
        }
      }
      if (!silent) {
        if (data.validation.valid) {
          window.$message?.success('拓扑与同步作业脚本编译校验通过');
        } else {
          window.$message?.warning(`发现 ${data.validation.errors.length} 项校验错误，已打开右侧诊断面板`);
          rightDrawer.value = 'schema';
        }
      }
    }
  } finally {
    compiling.value = false;
  }
}

async function handleSwitchEditorMode(nextMode: 'form' | 'canvas' | 'code') {
  const prev = editorMode.value;
  if (prev === nextMode) return;
  if (prev === 'form' && (nextMode === 'canvas' || nextMode === 'code') && !isAdvancedTopology.value) {
    await runPreviewCompile(true, true);
  } else if (nextMode === 'code') {
    await runPreviewCompile(true, false);
  } else if (prev === 'canvas' && nextMode === 'form' && !isAdvancedTopology.value) {
    syncEndpointsFromDag();
  }
  editorMode.value = nextMode;
  if (nextMode === 'canvas') {
    autoLayout();
    if (selectedNodeId.value && window.innerWidth >= 1380) {
      rightDrawer.value = 'node';
    } else if (window.innerWidth < 1380) {
      rightDrawer.value = null;
    }
  }
}

function autoLayout() {
  if (!dagNodes.value.length) return;
  const g = new graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'LR', nodesep: 64, ranksep: 100 });
  dagNodes.value.forEach(n => g.setNode(n.id, { width: 235, height: 112 }));
  dagEdges.value.forEach(e => g.setEdge(e.from, e.to));
  dagreLayout(g);
  dagNodes.value.forEach(n => {
    const pos = g.node(n.id);
    if (pos) {
      n.x = Math.round(pos.x - 117);
      n.y = Math.round(pos.y - 56);
    }
  });
  nextTick(() => fitView({ padding: 0.22 }));
}

function wouldCreateCycle(fromId: string, toId: string): boolean {
  if (fromId === toId) return true;
  const visited = new Set<string>();
  const stack = [toId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const edge of dagEdges.value) {
      if (edge.from === cur && !visited.has(edge.to)) {
        stack.push(edge.to);
      }
    }
  }
  return false;
}

function addOperatorToCanvas(op: PaletteOperator, dropPos?: { x: number; y: number }) {
  nodeSeq += 1;
  const newId = `n_${nodeSeq}`;
  const prev = selectedNode.value || dagNodes.value[dagNodes.value.length - 1] || null;
  const x = dropPos ? Math.round(dropPos.x) : prev ? (prev.x ?? 80) + 290 : 80;
  const y = dropPos ? Math.round(dropPos.y) : prev ? (prev.y ?? 140) + (op.type === 'ProblemSink' ? 130 : 0) : 140;

  dagNodes.value.push({
    id: newId,
    type: op.type,
    label: op.label,
    x,
    y,
    config: JSON.parse(JSON.stringify(op.defaultConfig || {}))
  });

  if (!dropPos && prev && op.role !== 'source' && inferRole(prev.type) !== 'sink') {
    const portType = prev.type === 'DataValidator' && op.type === 'ProblemSink' ? 'error' : 'main';
    dagEdges.value.push({
      id: `e_${prev.id}_${newId}_${Date.now()}`,
      from: prev.id,
      to: newId,
      portType
    });
  }
  selectedNodeId.value = newId;
  rightDrawer.value = 'node';
  dynamicOptionRules.value = [];
  runPreviewCompile(true);
}

function onPaletteDragStart(ev: DragEvent, op: PaletteOperator) {
  ev.dataTransfer?.setData('application/tianshu-op', JSON.stringify(op));
  if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'copy';
}

function onCanvasDrop(ev: DragEvent) {
  const raw = ev.dataTransfer?.getData('application/tianshu-op');
  if (!raw) return;
  try {
    const op = JSON.parse(raw) as PaletteOperator;
    const pos = screenToFlowCoordinate({ x: ev.clientX, y: ev.clientY });
    addOperatorToCanvas(op, pos);
  } catch {
    // ignore malformed drag payload
  }
}

function handleConnect(conn: Connection) {
  if (!conn.source || !conn.target || conn.source === conn.target) return;
  if (wouldCreateCycle(conn.source, conn.target)) {
    window.$message?.error('DAG 环检测拦截：该连线会形成闭环，请检查数据流方向');
    return;
  }
  const portType: 'main' | 'error' = conn.sourceHandle === 'error' ? 'error' : 'main';
  if (dagEdges.value.some(e => e.from === conn.source && e.to === conn.target && (e.portType || 'main') === portType))
    return;
  dagEdges.value.push({
    id: `e_${conn.source}_${conn.target}_${Date.now()}`,
    from: conn.source,
    to: conn.target,
    portType
  });
  runPreviewCompile(true);
}

function handleNodeClick(ev: { node: Node }) {
  selectedNodeId.value = ev.node.id;
  rightDrawer.value = 'node';
  dynamicOptionRules.value = [];
}

function handleNodeDragStop(ev: { node: Node }) {
  const hit = dagNodes.value.find(n => n.id === ev.node.id);
  if (hit) {
    hit.x = Math.round(ev.node.position.x);
    hit.y = Math.round(ev.node.position.y);
  }
}

function handleEdgeClick(ev: { edge: Edge }) {
  window.$dialog?.warning({
    title: '删除算子连线',
    content: `确定移除连线 ${ev.edge.source} → ${ev.edge.target} 吗？`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: () => {
      dagEdges.value = dagEdges.value.filter(e => e.id !== ev.edge.id);
      window.$message?.info('已移除连线');
      runPreviewCompile(true);
    }
  });
}

function removeSelectedNode() {
  if (!selectedNodeId.value) return;
  const id = selectedNodeId.value;
  dagNodes.value = dagNodes.value.filter(n => n.id !== id);
  dagEdges.value = dagEdges.value.filter(e => e.from !== id && e.to !== id);
  selectedNodeId.value = dagNodes.value[0]?.id || null;
  runPreviewCompile(true);
}

// Zeta /option-rules 动态探测当前算子高级参数
async function loadZetaOptionRulesForSelectedNode() {
  if (!selectedNode.value) return;
  const role = inferRole(selectedNode.value.type);
  const pluginType = role === 'source' ? 'source' : role === 'sink' ? 'sink' : 'transform';
  const pluginMap: Record<string, string> = {
    Jdbc: 'Jdbc',
    JdbcSink: 'Jdbc',
    ProblemSink: 'Jdbc',
    DorisSource: 'Doris',
    Doris: 'Doris',
    Kafka: 'Kafka',
    KafkaSink: 'Kafka',
    CDC: 'Postgres-CDC',
    SftpFile: 'SftpFile',
    SftpFileSink: 'SftpFile',
    FtpFile: 'FtpFile',
    FtpFileSink: 'FtpFile',
    Http: 'Http',
    HttpSink: 'Http'
  };
  const pluginName = pluginMap[selectedNode.value.type] || selectedNode.value.type;
  optionRulesLoading.value = true;
  try {
    const { data, error } = await fetchIntZetaOptionRules({
      clusterId: form.zetaClusterId,
      pluginType,
      pluginName
    });
    if (!error && data) {
      dynamicOptionRules.value = data.options || [];
      dynamicOptionSource.value = data.source || 'BUILTIN';
      if (!selectedNode.value.config.extraOptions) {
        selectedNode.value.config.extraOptions = {};
      }
      if (!dynamicOptionRules.value.length) {
        window.$message?.info(`插件 ${pluginName} 暂无额外扩展参数规则`);
      }
    }
  } finally {
    optionRulesLoading.value = false;
  }
}

function setNodeExtraOption(key: string, val: any) {
  if (!selectedNode.value) return;
  const current = { ...selectedNode.value.config.extraOptions };
  if (val === '' || val === null || val === undefined) {
    selectedNode.value.config.extraOptions = Object.fromEntries(Object.entries(current).filter(([k]) => k !== key));
  } else {
    selectedNode.value.config.extraOptions = { ...current, [key]: val };
  }
}

function addMapEntry(propKey: 'field_mapper' | 'fields') {
  if (!selectedNode.value || !mapperAddSrc.value.trim() || !mapperAddTarget.value.trim()) return;
  if (!selectedNode.value.config[propKey] || typeof selectedNode.value.config[propKey] !== 'object') {
    selectedNode.value.config[propKey] = {};
  }
  selectedNode.value.config[propKey][mapperAddSrc.value.trim()] = mapperAddTarget.value.trim();
  mapperAddSrc.value = '';
  mapperAddTarget.value = '';
}

function removeMapEntry(propKey: 'field_mapper' | 'fields', key: string) {
  if (!selectedNode.value?.config?.[propKey]) return;
  const current = selectedNode.value.config[propKey] as Record<string, any>;
  selectedNode.value.config[propKey] = Object.fromEntries(Object.entries(current).filter(([k]) => k !== key));
}

function addJsonPathColumn() {
  if (!selectedNode.value) return;
  if (!Array.isArray(selectedNode.value.config.columns)) {
    selectedNode.value.config.columns = [];
  }
  selectedNode.value.config.columns.push({
    src_field: 'payload',
    path: '$.id',
    dest_field: 'ext_id',
    dest_type: 'string'
  });
}

function loadTemplateIntoStudio(tpl: Api.Integration.JobTemplate, customName?: string) {
  form.jobName = customName || tpl.name;
  form.jobDesc = tpl.desc;
  form.jobMode = tpl.jobMode;
  form.pipelineStage = tpl.pipelineStage;
  form.submitChannel = tpl.submitChannel;
  form.syncType = tpl.jobMode === 'BATCH' ? 'INCREMENT' : 'CDC';
  form.cronExpr = tpl.jobMode === 'BATCH' ? '0 0 2 * * ?' : '';
  dagNodes.value = JSON.parse(JSON.stringify(tpl.nodes));
  dagEdges.value = JSON.parse(JSON.stringify(tpl.edges));
  selectedNodeId.value = dagNodes.value[0]?.id || null;
  tplModalShow.value = false;
  editorMode.value = 'canvas';
  rightDrawer.value = window.innerWidth >= 1380 ? 'node' : null;
  autoLayout();
  runPreviewCompile(true);
}

function resetNewJobForm() {
  Object.assign(form, {
    jobId: null,
    jobCode: '',
    jobName: '新建数据同步任务',
    jobDesc: '',
    jobMode: 'BATCH',
    executionMode: 'PERIODIC',
    pipelineStage: 'INGEST_ODS',
    creationMode: 'WIZARD',
    submitChannel: 'DOLPHIN_ZETA_REST',
    sourceDsId: null,
    sourceTableId: null,
    sourceVtableId: null,
    sourceTableName: '',
    targetDsId: null,
    targetTableName: '',
    logicalModelId: null,
    resourceCode: '',
    syncType: 'INCREMENT',
    incrementColumn: 'update_time',
    incrementType: 'TIMESTAMP',
    whereCondition: '',
    splitSize: 8096,
    fetchSize: 1024,
    partitionColumn: '',
    partitionNum: 0,
    cdcStartupMode: 'initial',
    cdcSlotName: 'tianshu_cdc_slot',
    cdcDecodingPlugin: 'pgoutput',
    cdcServerId: 5601,
    cdcDatabaseNames: '',
    cdcSchemaNames: '',
    ignoreTmpFile: true,
    schemaGatePolicy: 'GATE_STOP',
    parallelism: 2,
    checkpointIntervalMs: 30000,
    readLimitRps: 0,
    readLimitBps: 0,
    dirtyPolicy: 'ROUTE_TO_TABLE',
    dirtyMaxRows: 1000,
    injectGa240Cols: '1',
    zetaClusterId: zetaClusters.value.find(c => c.isDefault === '1')?.clusterId ?? null,
    dsClusterId: dsClusters.value.find(c => c.isDefault === '1')?.clusterId ?? null,
    cronExpr: '0 0 2 * * ?',
    missedFirePolicy: 'SKIP_MISSED',
    reconcileEnabled: '1',
    lineageEnabled: '1',
    publishStatus: 'DRAFT',
    publishedVersion: 0,
    draftVersion: 1,
    changeRemark: ''
  });
  sourceMode.value = 'TABLE';
  ddlPreview.value = null;
  fieldMappings.value = [];
  dagNodes.value = [];
  dagEdges.value = [];
  selectedNodeId.value = null;
  compileResult.value = null;
}

async function loadExistingJob(jobId: CommonType.IdType) {
  loading.value = true;
  try {
    const { data, error } = await fetchIntJobDetail(jobId);
    if (error || !data?.job) return;
    const j = data.job;
    Object.assign(form, {
      jobId: j.jobId,
      jobCode: j.jobCode,
      jobName: j.jobName,
      jobDesc: j.jobDesc || '',
      jobMode: j.jobMode || 'BATCH',
      executionMode: (j.executionMode ||
        (j.jobMode === 'STREAMING' || j.syncType === 'CDC' ? 'REALTIME' : 'PERIODIC')) as
        | 'PERIODIC'
        | 'ONCE'
        | 'REALTIME',
      pipelineStage: j.pipelineStage || 'INGEST_ODS',
      creationMode: j.creationMode || 'WIZARD',
      submitChannel: j.submitChannel || 'DOLPHIN_ZETA_REST',
      sourceDsId: j.sourceDsId ?? null,
      sourceTableId: j.sourceTableId ?? null,
      sourceVtableId: j.sourceVtableId ?? null,
      sourceTableName: j.sourceTableName || '',
      targetDsId: j.targetDsId ?? null,
      targetTableName: j.targetTableName || '',
      logicalModelId: j.logicalModelId ?? null,
      resourceCode: j.resourceCode || '',
      syncType: j.syncType || 'INCREMENT',
      incrementColumn: j.incrementColumn || '',
      incrementType: j.incrementType || 'TIMESTAMP',
      schemaGatePolicy: j.schemaGatePolicy || 'GATE_STOP',
      parallelism: j.parallelism ?? 2,
      checkpointIntervalMs: j.checkpointIntervalMs ?? 30000,
      readLimitRps: j.readLimitRps ?? 0,
      readLimitBps: j.readLimitBps ?? 0,
      dirtyPolicy: j.dirtyPolicy || 'ROUTE_TO_TABLE',
      dirtyMaxRows: j.dirtyMaxRows ?? 1000,
      injectGa240Cols: (j.injectGa240Cols || '1') as '0' | '1',
      zetaClusterId: j.zetaClusterId ?? null,
      dsClusterId: j.dsClusterId ?? null,
      cronExpr: j.cronExpr || '',
      missedFirePolicy: j.missedFirePolicy || 'SKIP_MISSED',
      reconcileEnabled: (j.reconcileEnabled || '1') as '0' | '1',
      lineageEnabled: (j.lineageEnabled || '1') as '0' | '1',
      publishStatus: j.publishStatus || 'DRAFT',
      publishedVersion: j.publishedVersion ?? 0,
      draftVersion: j.draftVersion ?? 1
    });
    sourceMode.value = j.sourceVtableId ? 'VTABLE' : 'TABLE';
    const wiz = data.latestVersion?.wizardConfigJson || {};
    const strategy = j.ga211ReadStrategyJson || {};
    form.whereCondition = String(wiz.whereCondition ?? strategy.whereCondition ?? '');
    form.splitSize = Number(wiz.splitSize ?? strategy.splitSize ?? 8096);
    form.fetchSize = Number(wiz.fetchSize ?? strategy.fetchSize ?? 1024);
    form.partitionColumn = String(wiz.partitionColumn ?? strategy.partitionColumn ?? '');
    form.partitionNum = Number(wiz.partitionNum ?? strategy.partitionNum ?? 0);
    form.cdcStartupMode = String(wiz.cdcStartupMode ?? strategy.startupMode ?? 'initial');
    form.cdcSlotName = String(wiz.cdcSlotName ?? strategy.slotName ?? 'tianshu_cdc_slot');
    form.cdcDecodingPlugin = String(wiz.cdcDecodingPlugin ?? strategy.decodingPluginName ?? 'pgoutput');
    form.cdcServerId = Number(wiz.cdcServerId ?? strategy.serverId ?? 5601);
    form.cdcDatabaseNames = String(wiz.cdcDatabaseNames ?? strategy.databaseNames ?? '');
    form.cdcSchemaNames = String(wiz.cdcSchemaNames ?? strategy.schemaNames ?? '');
    form.ignoreTmpFile = wiz.ignoreTmpFile !== false;

    fieldMappings.value = (data.latestVersion?.fieldMappingsJson || []).map(item => ({
      sourceField: String(item.sourceField || ''),
      sourceType: String(item.sourceType || 'VARCHAR'),
      targetField: String(item.targetField || item.sourceField || ''),
      targetType: String(item.targetType || item.sourceType || 'VARCHAR'),
      transformExpr: String(item.transformExpr || ''),
      comment: String(item.comment || '')
    }));
    dagNodes.value = JSON.parse(JSON.stringify(data.latestVersion?.dagNodesJson || []));
    dagEdges.value = JSON.parse(JSON.stringify(data.latestVersion?.dagEdgesJson || []));
    selectedNodeId.value = dagNodes.value[0]?.id || null;

    if (form.sourceDsId) await ensureTablesForDs(form.sourceDsId);
    for (const n of dagNodes.value) {
      if (n.config?.dsId) ensureTablesForDs(n.config.dsId);
    }

    const qMode = route.query.editorMode ? String(route.query.editorMode) : '';
    if (qMode === 'canvas' || qMode === 'form' || qMode === 'code') {
      editorMode.value = qMode;
    } else {
      editorMode.value = isAdvancedTopology.value || j.creationMode === 'CANVAS' ? 'canvas' : 'form';
    }
    await runPreviewCompile(true, false);
    if (editorMode.value === 'canvas') {
      nextTick(() => fitView({ padding: 0.22 }));
    }
  } finally {
    loading.value = false;
  }
}

function validateFormEndpoints(strictForPublish = false): boolean {
  if (!form.jobName.trim()) {
    window.$message?.warning('请输入同步任务名称');
    return false;
  }
  if (hasStreamCronConflict.value) {
    window.$message?.error('防呆拦截：实时流/整库多表模式不能同时启用定时表达式（Cron）');
    rightDrawer.value = 'schedule';
    return false;
  }
  if (editorMode.value === 'form' && !isAdvancedTopology.value) {
    if (sourceMode.value === 'TABLE' && !form.sourceDsId) {
      window.$message?.warning('请先在左侧「1. 数据来源」中选择源数据源');
      return false;
    }
    if (sourceMode.value === 'VTABLE' && !form.sourceVtableId) {
      window.$message?.warning('请先在左侧「1. 数据来源」中选择虚拟表');
      return false;
    }
    if (!form.targetDsId && strictForPublish) {
      window.$message?.warning('请先在右侧「2. 目标去向」中选择目标数据源，否则无法生成输出连接凭据');
      return false;
    }
    if (!form.targetDsId && !strictForPublish) {
      window.$message?.warning('尚未选择目标数据源，保存前请先在右侧「2. 目标去向」选择目标库');
      return false;
    }
  }
  return true;
}

async function handleSaveDraft(): Promise<CommonType.IdType | null> {
  if (!validateFormEndpoints(false)) {
    return null;
  }
  saving.value = true;
  try {
    const forceForm = editorMode.value === 'form' && !isAdvancedTopology.value;
    const { data, error } = await fetchSaveIntJob(buildPayload(forceForm));
    if (!error && data?.job) {
      form.jobId = data.job.jobId;
      form.jobCode = data.job.jobCode;
      form.publishStatus = data.job.publishStatus;
      form.draftVersion = data.job.draftVersion;
      if (data.latestVersion?.dagNodesJson?.length) {
        dagNodes.value = JSON.parse(JSON.stringify(data.latestVersion.dagNodesJson));
        dagEdges.value = JSON.parse(JSON.stringify(data.latestVersion.dagEdgesJson || []));
      }
      window.$message?.success(`任务「${data.job.jobName}」已保存（${data.job.jobCode} · V${data.job.draftVersion}）`);
      lastRouteInitKey = `/integration/canvas?jobId=${String(data.job.jobId)}`;
      router.replace({ path: '/integration/canvas', query: { jobId: String(data.job.jobId) } });
      await runPreviewCompile(true, false);
      return data.job.jobId;
    }
    return null;
  } finally {
    saving.value = false;
  }
}

function openPublishModal() {
  if (!validateFormEndpoints(true)) {
    return;
  }
  publishOpts.syncToDolphin = form.submitChannel.startsWith('DOLPHIN');
  publishOpts.onlineSchedule = Boolean(form.cronExpr && form.submitChannel.startsWith('DOLPHIN'));
  publishErrorMsg.value = '';
  publishModalShow.value = true;
}

function handlePublishModalToggle(show: boolean) {
  publishModalShow.value = show;
  if (!show) {
    publishErrorMsg.value = '';
  }
}

async function confirmPublish() {
  if (publishing.value) return;
  publishErrorMsg.value = '';
  const id = (await handleSaveDraft()) || form.jobId;
  if (!id) {
    publishErrorMsg.value = '保存草稿未完成，请先补齐必填配置后重试发布';
    return;
  }
  publishing.value = true;
  try {
    const { data, error } = await fetchPublishIntJob(id, publishOpts.syncToDolphin, publishOpts.onlineSchedule);
    if (!error && data) {
      form.publishStatus = data.job?.publishStatus || 'PUBLISHED';
      form.publishedVersion = data.job?.publishedVersion ?? form.draftVersion;
      if (data.publishDegraded) {
        window.$message?.warning(data.publishMessage || '任务已发布，但远端调度同步降级', { duration: 6000 });
      } else {
        window.$message?.success(data.publishMessage || '任务已发布上线');
      }
      publishModalShow.value = false;
      publishErrorMsg.value = '';
    } else {
      const errMsg = extractRequestErrorMessage(error, '任务发布失败，请检查 DAG 配置或定时调度引擎状态');
      publishErrorMsg.value = errMsg;
      if (!isRequestErrorNotified(error)) {
        window.$message?.error(errMsg, {
          duration: 6000,
          closable: true,
          keepAliveOnHover: true
        });
      }
    }
  } finally {
    publishing.value = false;
  }
}

async function handleOffline() {
  if (!form.jobId) return;
  const { error } = await fetchOfflineIntJob(form.jobId);
  if (!error) {
    form.publishStatus = 'OFFLINE';
    window.$message?.success('任务与调度已下线');
  }
}

function getCanvasRunDisabledReason(): string | undefined {
  if (form.publishStatus === 'PUBLISHED') return undefined;
  if (form.publishStatus === 'OFFLINE') {
    return '任务已下线停用，请先重新发布上线（可关闭定时调度仅作人工补数）';
  }
  return '草稿任务尚未发布，开发调试请使用「试运行样本对比」，正式执行请先发布上线';
}

async function handleRunNow() {
  if (runningNow.value) return;
  const blockedReason = getCanvasRunDisabledReason();
  if (blockedReason) {
    window.$message?.warning(blockedReason);
    return;
  }
  if (!form.jobId) return;
  runningNow.value = true;
  try {
    const { data, error } = await fetchRunIntJob(form.jobId);
    if (!error && data) {
      window.$message?.success(`已触发执行，批次号 ${data.batchNo}，正在切至运行与日志视图`);
      activeTab.value = 'runs';
      nextTick(() => runsRef.value?.reload());
    }
  } finally {
    runningNow.value = false;
  }
}

function copyText(txt: string, label: string) {
  if (!txt) return;
  navigator.clipboard?.writeText(txt);
  window.$message?.success(`已复制 ${label} 到剪贴板`);
}

async function handleDryRunSample() {
  dryRunning.value = true;
  try {
    const forceForm = editorMode.value === 'form' && !isAdvancedTopology.value;
    const { data, error } = await fetchDryRunIntJob({
      ...buildPayload(forceForm),
      sampleLimit: 10
    });
    if (!error && data) {
      dryRunResult.value = data;
      dryRunDrawerShow.value = true;
    }
  } finally {
    dryRunning.value = false;
  }
}

function addFieldRow() {
  fieldMappings.value.push({
    sourceField: '',
    sourceType: 'VARCHAR',
    targetField: '',
    targetType: 'VARCHAR',
    transformExpr: '',
    comment: ''
  });
}

function addValidatorRule() {
  if (!selectedNode.value) return;
  if (!Array.isArray(selectedNode.value.config.field_rules)) {
    selectedNode.value.config.field_rules = [];
  }
  selectedNode.value.config.field_rules.push({ field_name: '', rule_type: 'NOT_NULL' });
}

function toggleRightDrawer(tab: 'node' | 'schedule' | 'governance' | 'schema') {
  rightDrawer.value = rightDrawer.value === tab ? null : tab;
}

watch(
  () => form.jobMode,
  mode => {
    if (mode === 'STREAMING' || mode === 'MULTI_TABLE') {
      form.syncType = 'CDC';
      if (form.submitChannel.startsWith('DOLPHIN')) {
        form.submitChannel = 'ZETA_DIRECT';
      }
      form.cronExpr = '';
    }
  }
);

watch(
  () => selectedNode.value?.config?.dsId,
  dsId => {
    if (dsId) ensureTablesForDs(dsId);
  }
);

async function initFromRoute(force = false) {
  if (route.path !== '/integration/canvas') return;
  const routeKey = route.fullPath;
  if (!force && routeKey === lastRouteInitKey) return;
  lastRouteInitKey = routeKey;

  await loadReferences();

  const qTab = route.query.tab ? String(route.query.tab) : '';
  if (qTab === 'runs' || qTab === 'reconcile' || qTab === 'versions' || qTab === 'editor') {
    activeTab.value = qTab;
  } else {
    activeTab.value = 'editor';
  }

  const qJobId = route.query.jobId ? String(route.query.jobId) : null;
  if (qJobId) {
    await loadExistingJob(qJobId);
    return;
  }

  // 新建场景初始化
  resetNewJobForm();
  const scene = route.query.scene ? String(route.query.scene) : 'BATCH_SINGLE';
  const qName = route.query.jobName ? String(route.query.jobName) : '';
  if (qName) form.jobName = qName;

  if (scene === 'TEMPLATE') {
    const tplCode = route.query.templateCode ? String(route.query.templateCode) : '';
    const hit = templates.value.find(t => t.templateCode === tplCode) || templates.value[0];
    if (hit) {
      loadTemplateIntoStudio(hit, qName || undefined);
      return;
    }
  } else if (scene === 'MULTI_TABLE') {
    const hit = templates.value.find(t => t.templateCode === 'TPL_MULTI_TABLE_ANTI_DELETE');
    if (hit) {
      loadTemplateIntoStudio(hit, qName || '整库多表实时同步（防物理删留痕）');
      return;
    }
  } else if (scene === 'STREAM_CDC') {
    form.jobMode = 'STREAMING';
    form.syncType = 'CDC';
    form.submitChannel = 'ZETA_DIRECT';
    form.cronExpr = '';
    form.pipelineStage = 'STREAM_FUSED';
  } else if (scene === 'VIRTUAL_SOURCE') {
    sourceMode.value = 'VTABLE';
  }

  // 跨模块参数（元数据表 / 逻辑模型一键发起）
  if (route.query.targetDsId) form.targetDsId = String(route.query.targetDsId);
  if (route.query.sourceDsId) {
    form.sourceDsId = String(route.query.sourceDsId);
    await ensureTablesForDs(form.sourceDsId);
    if (route.query.sourceTableId) {
      form.sourceTableId = String(route.query.sourceTableId);
      await handleSourceTableSelect(form.sourceTableId);
    }
  }
  if (route.query.sourceTableName && !form.sourceTableName) {
    form.sourceTableName = String(route.query.sourceTableName);
  }
  if (route.query.modelId) {
    form.logicalModelId = String(route.query.modelId);
    form.pipelineStage = 'STD_PROCESS';
    await handleModelDdl(false, true);
  }
  editorMode.value = 'form';
}

watch(
  () => route.fullPath,
  () => {
    if (route.path === '/integration/canvas') {
      initFromRoute(false);
    }
  }
);

onMounted(() => {
  initFromRoute(true);
});

onActivated(() => {
  initFromRoute(false);
});
</script>

<template>
  <div class="h-full flex flex-col gap-10px overflow-hidden p-10px">
    <!-- 1. 顶部一体化工作台导航条（DataWorks + Airbyte 风格） -->
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-10px rd-12px border border-slate-200/90 bg-white px-14px py-8px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
    >
      <!-- 左：返回 + 双引擎图标 + 内联任务名 + 状态 -->
      <div class="flex min-w-0 items-center gap-10px">
        <NButton size="small" quaternary @click="router.push('/integration/jobs')">← 同步任务</NButton>
        <div class="h-18px w-1px bg-slate-200 dark:bg-white/12" />
        <div class="flex items-center gap-4px">
          <DatasourceTypeIcon :type="sourceEngineType" :size="22" :framed="false" />
          <span class="text-11px text-slate-400">→</span>
          <DatasourceTypeIcon :type="targetEngineType" :size="22" :framed="false" />
        </div>
        <NInput v-model:value="form.jobName" size="small" placeholder="输入同步任务名称" class="!w-210px font-600" />
        <span v-if="form.jobCode" class="hidden font-mono text-11px text-slate-400 xl:inline">
          {{ form.jobCode }}
        </span>
        <NTag
          size="small"
          :type="
            form.publishStatus === 'PUBLISHED' ? 'success' : form.publishStatus === 'OFFLINE' ? 'warning' : 'default'
          "
          :bordered="false"
        >
          {{
            form.publishStatus === 'PUBLISHED'
              ? `V${form.publishedVersion} 已上线`
              : `V${form.draftVersion} ${form.publishStatus === 'OFFLINE' ? '已下线' : '草稿'}`
          }}
        </NTag>
      </div>

      <!-- 中：单任务 360° 生命周期页签 -->
      <div class="inline-flex items-center rd-9px bg-slate-100 p-3px dark:bg-white/6">
        <button
          v-for="tab in [
            { key: 'editor', label: '编排开发' },
            { key: 'runs', label: '运行与日志' },
            { key: 'reconcile', label: '数据对账' },
            { key: 'versions', label: '增量水位与版本' }
          ]"
          :key="tab.key"
          type="button"
          class="cursor-pointer rd-7px border-0 px-12px py-4px text-12px font-600 transition-all"
          :class="
            activeTab === tab.key
              ? 'bg-white text-[#0e42d2] shadow-xs dark:bg-[#2b2f38] dark:text-blue-300'
              : 'bg-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300'
          "
          @click="activeTab = tab.key as any"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- 右：主行动按钮组 -->
      <NSpace size="small">
        <NButton
          size="small"
          secondary
          :loading="compiling"
          @click="runPreviewCompile(false, editorMode === 'form' && !isAdvancedTopology)"
        >
          校验编译
        </NButton>
        <NButton size="small" type="primary" secondary :loading="saving" @click="handleSaveDraft">保存草稿</NButton>
        <NButton v-if="form.publishStatus === 'PUBLISHED'" size="small" type="warning" secondary @click="handleOffline">
          下线
        </NButton>
        <NButton v-else size="small" type="success" secondary @click="openPublishModal">发布上线</NButton>
        <NButton
          size="small"
          type="primary"
          :loading="runningNow"
          :disabled="runningNow || form.publishStatus !== 'PUBLISHED'"
          :title="getCanvasRunDisabledReason()"
          @click="handleRunNow"
        >
          ▶ 立即运行
        </NButton>
      </NSpace>
    </header>

    <!-- 2. 主体内容区 -->
    <div class="min-h-0 flex flex-1 flex-col overflow-hidden">
      <!-- ==================== Tab 1: 编排开发（三态互通 + 右侧垂直抽屉） ==================== -->
      <template v-if="activeTab === 'editor'">
        <!-- 子工具栏：DataWorks 三态无缝切换器 -->
        <div
          class="mb-8px flex shrink-0 flex-wrap items-center justify-between gap-8px rd-10px border border-slate-200/80 bg-white/95 px-12px py-6px dark:border-white/10 dark:bg-[#181b22]"
        >
          <div class="flex flex-wrap items-center gap-10px">
            <span class="text-11.5px text-slate-400 font-600">编排视图</span>
            <div class="inline-flex items-center rd-8px bg-slate-100 p-2px dark:bg-white/6">
              <button
                v-for="m in [
                  { key: 'form', label: '表单向导' },
                  { key: 'canvas', label: '拓扑画布' },
                  { key: 'code', label: '作业脚本' }
                ]"
                :key="m.key"
                type="button"
                class="cursor-pointer rd-6px border-0 px-10px py-3px text-12px font-600 transition-all"
                :class="
                  editorMode === m.key
                    ? 'bg-white text-[#0e42d2] shadow-xs dark:bg-[#2b2f38] dark:text-blue-300'
                    : 'bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-300'
                "
                @click="handleSwitchEditorMode(m.key as any)"
              >
                {{ m.label }}
              </button>
            </div>
            <IntTermHelp term="hocon" />
            <NTag v-if="isAdvancedTopology" size="tiny" type="warning" :bordered="false">
              高级拓扑态（含政法算子/双端口）
            </NTag>
            <NTag
              v-if="compileResult"
              size="tiny"
              :type="compileResult.validation.valid ? 'success' : 'error'"
              :bordered="false"
            >
              {{ compileResult.validation.valid ? '编译校验通过' : `${compileResult.validation.errors.length} 项错误` }}
            </NTag>
          </div>

          <NSpace size="small" align="center">
            <span class="inline-flex items-center gap-4px">
              <NButton size="tiny" type="info" secondary :loading="dryRunning" @click="handleDryRunSample">
                试运行样本对比
              </NButton>
              <IntTermHelp term="dry_run" />
            </span>
            <NButton size="tiny" secondary @click="tplModalShow = true">套用政法模板</NButton>
            <NButton v-if="editorMode === 'canvas'" size="tiny" secondary @click="autoLayout">自动排版</NButton>
            <NButton
              v-if="editorMode === 'code' && compileResult?.hocon"
              size="tiny"
              type="primary"
              secondary
              @click="copyText(compileResult.hocon, '作业脚本')"
            >
              复制作业脚本
            </NButton>
          </NSpace>
        </div>

        <!-- 主区 + 右侧 DataWorks 垂直工具条 -->
        <div class="min-h-0 flex flex-1 gap-8px overflow-hidden">
          <!-- 左/中主编辑视口 -->
          <div class="min-w-0 flex flex-1 overflow-hidden">
            <NSpin :show="loading" class="h-full w-full" content-class="h-full w-full flex flex-col">
              <!-- ===== 视图 ①：全宽流畅表单向导 ===== -->
              <div v-if="editorMode === 'form'" class="h-full flex flex-col gap-12px overflow-auto pr-4px">
                <NAlert
                  v-if="isAdvancedTopology"
                  type="warning"
                  title="当前任务已包含高级拓扑算子（如标准落标、SQL 清洗或异常数据双端口分流）"
                >
                  <div class="flex flex-wrap items-center justify-between gap-8px">
                    <span>
                      为避免表单简化覆盖您自定义的多分支或标准算子连线，请在「拓扑画布」中编辑节点；右侧栏仍可直接配置调度、通道与门禁策略。
                    </span>
                    <NButton size="small" type="primary" @click="handleSwitchEditorMode('canvas')">
                      切换至拓扑画布编辑 →
                    </NButton>
                  </div>
                </NAlert>

                <!-- 源端 ↔ 目标端左右双卡对照 -->
                <div class="grid grid-cols-1 gap-12px xl:grid-cols-2">
                  <!-- 左卡：源端数据资产与 211 读取策略 -->
                  <div
                    class="flex flex-col gap-10px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
                  >
                    <div class="flex items-center justify-between border-b border-slate-100 pb-8px dark:border-white/8">
                      <div class="flex items-center gap-8px">
                        <DatasourceTypeIcon :type="sourceEngineType" :size="24" />
                        <span class="text-14px text-slate-800 font-700 dark:text-slate-100">1. 数据来源</span>
                      </div>
                      <div class="flex items-center gap-6px">
                        <NRadioGroup v-model:value="sourceMode" size="small">
                          <NRadioButton value="TABLE">关系库表</NRadioButton>
                          <NRadioButton value="VTABLE">虚拟表（Kafka/SFTP）</NRadioButton>
                        </NRadioGroup>
                        <IntTermHelp term="virtual_table" />
                      </div>
                    </div>

                    <NForm label-placement="left" :label-width="108" size="small" :disabled="isAdvancedTopology">
                      <template v-if="sourceMode === 'TABLE'">
                        <NFormItem label="源数据源" required>
                          <NSelect
                            v-model:value="form.sourceDsId"
                            data-testid="source-ds-select"
                            :options="dsOptions"
                            filterable
                            clearable
                            placeholder="选择源端数据源（左侧源库）"
                            @update:value="handleSourceDsChange"
                          />
                        </NFormItem>
                        <NFormItem label="源物理表">
                          <NSelect
                            v-model:value="form.sourceTableId"
                            data-testid="source-table-select"
                            :options="getTableOptionsForDs(form.sourceDsId)"
                            filterable
                            remote
                            clearable
                            :loading="sourceTablesLoading"
                            :virtual-scroll="false"
                            placeholder="输入表名关键词搜索或选择物理表（自动带出列映射）"
                            @search="handleSourceTableSearch"
                            @update:value="val => handleSourceTableSelect(val)"
                          />
                        </NFormItem>
                      </template>
                      <template v-else>
                        <NFormItem label="选择虚拟表">
                          <NSelect
                            v-model:value="form.sourceVtableId"
                            :options="virtualTableOptions"
                            filterable
                            clearable
                            placeholder="选择 Kafka / SFTP / FTP / HTTP 虚拟表"
                            @update:value="handleVirtualTableSelect"
                          />
                        </NFormItem>
                        <div
                          v-if="selectedVtableObj"
                          class="mb-8px ml-108px rd-8px border border-slate-200/80 bg-slate-50/80 px-10px py-6px text-11px text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                        >
                          <div>
                            <b>{{ selectedVtableObj.connectorType }}</b>
                            · 格式 {{ selectedVtableObj.formatType }} · 字段
                            {{ selectedVtableObj.fieldsJson?.length || 0 }} 列
                          </div>
                          <div class="mt-2px truncate font-mono text-10.5px text-slate-400">
                            {{ JSON.stringify(selectedVtableObj.connectorPropsJson || {}) }}
                          </div>
                        </div>
                      </template>

                      <NFormItem label="源表全限定名" required>
                        <NInput v-model:value="form.sourceTableName" placeholder="如 public.t_hotel_checkin" />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi>
                          <template #label>
                            <IntTermHelp
                              :term="
                                form.syncType === 'FULL' ? 'full_sync' : form.syncType === 'CDC' ? 'cdc' : 'sync_mode'
                              "
                              label="同步方式"
                            />
                          </template>
                          <NSelect v-model:value="form.syncType" :options="SYNC_TYPE_OPTIONS" />
                        </NFormItemGi>
                        <NFormItemGi v-if="form.syncType === 'INCREMENT'" label="水位类型">
                          <NSelect
                            v-model:value="form.incrementType"
                            :options="[
                              { label: '时间戳', value: 'TIMESTAMP' },
                              { label: '自增数字', value: 'NUMERIC_ID' }
                            ]"
                          />
                        </NFormItemGi>
                        <NFormItemGi v-if="form.syncType === 'INCREMENT'">
                          <template #label>
                            <IntTermHelp term="watermark" label="增量水位列" />
                          </template>
                          <NInput v-model:value="form.incrementColumn" placeholder="update_time" />
                        </NFormItemGi>
                        <NFormItemGi v-if="form.syncType !== 'CDC'">
                          <template #label>
                            <IntTermHelp term="partition_parallel" label="分片列(选填)" />
                          </template>
                          <NInput v-model:value="form.partitionColumn" placeholder="数值主键列如 id" />
                        </NFormItemGi>
                        <NFormItemGi v-if="form.syncType !== 'CDC'">
                          <template #label>
                            <IntTermHelp term="partition_parallel" label="分片并行数" />
                          </template>
                          <NInputNumber v-model:value="form.partitionNum" :min="0" :max="64" class="w-full" />
                        </NFormItemGi>
                        <NFormItemGi label="分片行数">
                          <NInputNumber v-model:value="form.splitSize" :min="500" :step="1000" class="w-full" />
                        </NFormItemGi>
                        <NFormItemGi>
                          <template #label>
                            <IntTermHelp term="fetch_size" label="拉取批大小" />
                          </template>
                          <NInputNumber v-model:value="form.fetchSize" :min="100" :step="256" class="w-full" />
                        </NFormItemGi>
                      </NGrid>

                      <!-- Q4 CDC 专属参数面板 -->
                      <div
                        v-if="form.syncType === 'CDC'"
                        class="mb-8px rd-8px border border-amber-300/60 bg-amber-50/50 p-10px dark:border-amber-500/30 dark:bg-amber-500/5"
                      >
                        <div
                          class="mb-6px flex items-center gap-4px text-11.5px text-amber-700 font-600 dark:text-amber-300"
                        >
                          <IntTermHelp term="cdc" label="变更数据捕获（CDC）参数" />
                          <span>（PG / MySQL / Oracle）</span>
                        </div>
                        <NGrid :cols="2" :x-gap="10">
                          <NFormItemGi label="启动模式">
                            <NSelect
                              v-model:value="form.cdcStartupMode"
                              :options="[
                                { label: '全量+增量 (initial)', value: 'initial' },
                                { label: '仅最新增量 (latest)', value: 'latest' },
                                { label: '最早位点 (earliest)', value: 'earliest' }
                              ]"
                            />
                          </NFormItemGi>
                          <NFormItemGi label="PG 复制槽">
                            <NInput v-model:value="form.cdcSlotName" placeholder="tianshu_cdc_slot" />
                          </NFormItemGi>
                          <NFormItemGi label="解码插件">
                            <NSelect
                              v-model:value="form.cdcDecodingPlugin"
                              :options="[
                                { label: 'pgoutput (推荐)', value: 'pgoutput' },
                                { label: 'decoderbufs', value: 'decoderbufs' }
                              ]"
                            />
                          </NFormItemGi>
                          <NFormItemGi label="MySQL ServerId">
                            <NInputNumber v-model:value="form.cdcServerId" :min="1" class="w-full" />
                          </NFormItemGi>
                          <NFormItemGi label="库名列表(选填)">
                            <NInput v-model:value="form.cdcDatabaseNames" placeholder="逗号分隔，留空自动解析" />
                          </NFormItemGi>
                          <NFormItemGi label="Schema(选填)">
                            <NInput v-model:value="form.cdcSchemaNames" placeholder="PG/Oracle Schema" />
                          </NFormItemGi>
                        </NGrid>
                      </div>

                      <NFormItem label="WHERE 过滤">
                        <NInput
                          v-model:value="form.whereCondition"
                          placeholder="选填（不含 WHERE），如 del_flag = '0'"
                        />
                      </NFormItem>
                    </NForm>
                  </div>

                  <!-- 右卡：目标落库与 GA/DSJ 240 逻辑模型一键建表 -->
                  <div
                    class="flex flex-col gap-10px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
                  >
                    <div class="flex items-center justify-between border-b border-slate-100 pb-8px dark:border-white/8">
                      <div class="flex items-center gap-8px">
                        <DatasourceTypeIcon :type="targetEngineType" :size="24" />
                        <span class="text-14px text-slate-800 font-700 dark:text-slate-100">2. 目标去向</span>
                      </div>
                      <div class="flex items-center gap-6px">
                        <span class="text-11.5px text-slate-500">
                          <IntTermHelp term="ga240_cols" label="标准管理公共列（6 列）" />
                        </span>
                        <NSwitch
                          v-model:value="form.injectGa240Cols"
                          checked-value="1"
                          unchecked-value="0"
                          size="small"
                          :disabled="isAdvancedTopology"
                        />
                      </div>
                    </div>

                    <NForm label-placement="left" :label-width="108" size="small" :disabled="isAdvancedTopology">
                      <NFormItem label="目标数据源" required>
                        <NSelect
                          v-model:value="form.targetDsId"
                          data-testid="target-ds-select"
                          :options="dsOptions"
                          filterable
                          clearable
                          placeholder="选择目标库（Doris / PG / DM8 / MySQL / Oracle）"
                        />
                      </NFormItem>
                      <NFormItem label="目标物理表名" required>
                        <NInput v-model:value="form.targetTableName" placeholder="如 public.ods_hotel_checkin" />
                      </NFormItem>
                      <NFormItem label="任务业务说明">
                        <NInput v-model:value="form.jobDesc" placeholder="描述所属警种业务或目标标准库主题" />
                      </NFormItem>
                    </NForm>

                    <!-- 内嵌标准中心逻辑模型一键建表 -->
                    <div
                      class="rd-10px border border-slate-200/80 bg-slate-50/70 p-10px dark:border-white/8 dark:bg-white/[0.03]"
                    >
                      <div class="mb-8px flex items-center justify-between">
                        <span class="text-12px text-slate-700 font-600 dark:text-slate-200">
                          联动标准中心：基于逻辑模型一键建标准目标表
                        </span>
                        <NTag size="tiny" type="info" :bordered="false">多方言 DDL</NTag>
                      </div>
                      <div class="grid grid-cols-1 gap-8px sm:grid-cols-3">
                        <NSelect
                          v-model:value="form.logicalModelId"
                          :options="modelOptions"
                          filterable
                          clearable
                          size="small"
                          placeholder="选择逻辑模型（可选）"
                          class="sm:col-span-2"
                        />
                        <NInput v-model:value="targetSchemaInput" size="small" placeholder="目标 Schema" />
                      </div>
                      <div class="mt-8px flex flex-wrap items-center justify-between gap-6px">
                        <span class="inline-flex items-center gap-4px">
                          <NCheckbox v-model:checked="includeDualTrack">含双轨数据归一化列</NCheckbox>
                          <IntTermHelp term="ga201_dual_track" />
                        </span>
                        <NSpace size="small">
                          <NButton size="tiny" :loading="ddlLoading" @click="handleModelDdl(false, true)">
                            预览 DDL 并填列
                          </NButton>
                          <NButton
                            size="tiny"
                            type="primary"
                            :loading="ddlLoading"
                            @click="handleModelDdl(true, false)"
                          >
                            一键执行建表
                          </NButton>
                        </NSpace>
                      </div>
                      <pre
                        v-if="ddlPreview"
                        class="mt-8px max-h-140px overflow-auto rd-6px bg-[#0f172a] p-8px font-mono text-11px text-slate-200"
                        >{{ ddlPreview.ddlSql }}</pre
                      >
                    </div>
                  </div>
                </div>

                <!-- 全宽字段映射矩阵 -->
                <div
                  class="rd-12px border border-slate-200/90 bg-white p-16px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
                >
                  <div class="mb-10px flex flex-wrap items-center justify-between gap-8px">
                    <div class="flex items-center gap-8px">
                      <span class="text-14px text-slate-800 font-700 dark:text-slate-100">
                        3. 字段映射与行内变换（共 {{ fieldMappings.length }} 列）
                      </span>
                      <span class="text-11.5px text-slate-400">
                        如需追加标准码表落码、双轨归一化或异常数据分流，点击顶栏「拓扑画布」无缝精调
                      </span>
                    </div>
                    <NSpace size="small">
                      <NButton
                        v-if="sourceMode === 'TABLE' && form.sourceTableId"
                        size="tiny"
                        secondary
                        :loading="loadingCols"
                        :disabled="isAdvancedTopology"
                        @click="handleSourceTableSelect(form.sourceTableId, false)"
                      >
                        重新读取源表列
                      </NButton>
                      <NButton size="tiny" type="primary" dashed :disabled="isAdvancedTopology" @click="addFieldRow">
                        + 添加映射行
                      </NButton>
                      <NButton size="tiny" type="info" secondary @click="handleSwitchEditorMode('canvas')">
                        转入拓扑画布追加政法算子 →
                      </NButton>
                    </NSpace>
                  </div>

                  <div
                    v-if="!fieldMappings.length"
                    class="rd-8px border border-dashed border-slate-200 py-20px text-center text-12px text-slate-400 dark:border-white/12"
                  >
                    未配置显式列映射，同步引擎将按源表全列无损透传（SELECT *），并自动追加标准管理公共列（若开启）
                  </div>
                  <div v-else class="flex flex-col gap-6px">
                    <div class="grid grid-cols-12 gap-8px px-6px text-11px text-slate-400 font-600">
                      <span class="col-span-3">源字段名</span>
                      <span class="col-span-2">源类型</span>
                      <span class="col-span-3">目标字段名</span>
                      <span class="col-span-3">行内清洗/转换表达式（选填）</span>
                      <span class="col-span-1 text-right">操作</span>
                    </div>
                    <div
                      v-for="(row, idx) in fieldMappings"
                      :key="idx"
                      class="grid grid-cols-12 items-center gap-8px rd-6px bg-slate-50/70 px-6px py-4px dark:bg-white/[0.02]"
                    >
                      <NInput
                        v-model:value="row.sourceField"
                        size="tiny"
                        class="col-span-3 font-mono"
                        :disabled="isAdvancedTopology"
                      />
                      <NInput
                        v-model:value="row.sourceType"
                        size="tiny"
                        class="col-span-2 font-mono"
                        :disabled="isAdvancedTopology"
                      />
                      <NInput
                        v-model:value="row.targetField"
                        size="tiny"
                        class="col-span-3 font-mono"
                        :disabled="isAdvancedTopology"
                      />
                      <NInput
                        v-model:value="row.transformExpr"
                        size="tiny"
                        placeholder="如 TRIM(col)"
                        class="col-span-3 font-mono"
                        :disabled="isAdvancedTopology"
                      />
                      <div class="col-span-1 text-right">
                        <NButton
                          size="tiny"
                          text
                          type="error"
                          :disabled="isAdvancedTopology"
                          @click="fieldMappings.splice(idx, 1)"
                        >
                          删
                        </NButton>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- ===== 视图 ②：全高沉浸式 VueFlow 拓扑画布 ===== -->
              <div v-else-if="editorMode === 'canvas'" class="h-full flex gap-8px overflow-hidden">
                <!-- 左算子库（7 组全量算子 + 支持点击与拖拽入布） -->
                <div
                  class="w-236px flex shrink-0 flex-col overflow-hidden rd-12px border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#181b22]"
                >
                  <div class="border-b border-slate-100 p-10px dark:border-white/8">
                    <div class="mb-6px flex items-center justify-between">
                      <span class="text-12px text-slate-800 font-700 dark:text-slate-100">数据同步与治理算子库</span>
                      <NTag size="tiny" type="info" :bordered="false">7 组</NTag>
                    </div>
                    <NInput
                      v-model:value="paletteKeyword"
                      size="tiny"
                      round
                      clearable
                      placeholder="搜索 Doris / SM4 / 公共列 / 门禁..."
                    />
                  </div>
                  <div class="flex-1 overflow-auto p-8px">
                    <div v-for="group in filteredPaletteGroups" :key="group.key" class="mb-10px">
                      <div class="mb-4px px-4px text-10.5px text-slate-400 font-700">{{ group.title }}</div>
                      <div class="flex flex-col gap-4px">
                        <div
                          v-for="op in group.items"
                          :key="op.type"
                          draggable="true"
                          class="cursor-grab rd-8px border border-slate-200/80 px-8px py-6px transition-all active:cursor-grabbing hover:border-[#0e42d2]/50 hover:bg-[#0e42d2]/[0.04] dark:border-white/10 dark:hover:bg-white/[0.04]"
                          @dragstart="onPaletteDragStart($event, op)"
                          @click="addOperatorToCanvas(op)"
                        >
                          <div class="flex items-center justify-between gap-4px">
                            <span class="truncate text-12px text-slate-700 font-600 dark:text-slate-100">
                              {{ op.label }}
                            </span>
                            <span class="shrink-0 font-mono text-10px text-[#0e42d2] dark:text-blue-300">+ 添加</span>
                          </div>
                          <div class="mt-2px text-10px text-slate-400 leading-tight">{{ op.desc }}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 中央全高画布（支持 HTML5 Drop 自由投放） -->
                <div
                  class="relative min-w-0 flex-1 overflow-hidden rd-12px border border-slate-200/90 bg-slate-50 shadow-sm dark:border-white/10 dark:bg-[#0d1117]"
                  @dragover.prevent
                  @drop="onCanvasDrop"
                >
                  <VueFlow
                    :nodes="flowNodes"
                    :edges="flowEdges"
                    :node-types="nodeTypes"
                    :default-zoom="0.95"
                    :min-zoom="0.3"
                    :max-zoom="1.8"
                    class="h-full w-full"
                    @connect="handleConnect"
                    @node-click="handleNodeClick"
                    @node-drag-stop="handleNodeDragStop"
                    @edge-click="handleEdgeClick"
                  >
                    <Background pattern-color="#cbd5e1" :gap="18" />
                    <Controls position="top-left" />
                    <MiniMap position="bottom-right" pannable zoomable />
                  </VueFlow>
                  <div
                    class="pointer-events-none absolute right-10px top-10px max-w-[calc(100%-64px)] truncate rd-8px border border-slate-200/80 bg-white/92 px-10px py-4px text-11px text-slate-500 shadow-xs dark:border-white/10 dark:bg-[#181b22]/92 dark:text-slate-300"
                  >
                    点击或拖拽左侧算子入布 · 点击节点展开属性 · 点击连线确认删除 · 红色虚线为异常数据旁路
                  </div>
                </div>
              </div>

              <!-- ===== 视图 ③：作业脚本 / 调度编排 双栏高亮脚本视图 ===== -->
              <div v-else class="grid h-full grid-cols-1 gap-12px overflow-hidden xl:grid-cols-2">
                <div
                  class="flex flex-col overflow-hidden rd-12px border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#181b22]"
                >
                  <div
                    class="flex items-center justify-between border-b border-slate-100 px-12px py-8px dark:border-white/8"
                  >
                    <span
                      class="inline-flex items-center gap-6px text-13px text-slate-800 font-700 dark:text-slate-100"
                    >
                      <IntTermHelp term="hocon" label="同步作业脚本" />
                      <span class="text-11.5px text-slate-400 font-500">
                        <IntTermHelp term="config_shade" label="国密 SM4 脱敏" />
                      </span>
                    </span>
                    <NButton size="tiny" secondary @click="copyText(compileResult?.hocon || '', '同步作业脚本')">
                      复制脚本
                    </NButton>
                  </div>
                  <pre
                    class="ts-code-block m-0 flex-1 overflow-auto bg-[#0f172a] p-14px font-mono text-12px text-slate-200 leading-relaxed"
                  ><!-- eslint-disable-next-line vue/no-v-html --><code v-html="highlightedHoconHtml" /></pre>
                </div>

                <div
                  class="flex flex-col overflow-hidden rd-12px border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#181b22]"
                >
                  <div
                    class="flex items-center justify-between border-b border-slate-100 px-12px py-8px dark:border-white/8"
                  >
                    <span class="text-13px text-slate-800 font-700 dark:text-slate-100">调度编排配置</span>
                    <NButton
                      size="tiny"
                      secondary
                      @click="
                        copyText(
                          compileResult?.dsPayload ? JSON.stringify(compileResult.dsPayload, null, 2) : '',
                          '调度编排配置'
                        )
                      "
                    >
                      复制 JSON
                    </NButton>
                  </div>
                  <pre
                    class="ts-code-block m-0 flex-1 overflow-auto bg-[#0f172a] p-14px font-mono text-11.5px text-slate-200 leading-relaxed"
                  ><!-- eslint-disable-next-line vue/no-v-html --><code v-html="highlightedDsJsonHtml" /></pre>
                </div>
              </div>
            </NSpin>
          </div>

          <!-- 右侧滑出式配置面板 -->
          <aside
            v-if="rightDrawer"
            class="w-360px flex shrink-0 flex-col overflow-hidden rd-12px border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#181b22]"
          >
            <div class="flex items-center justify-between border-b border-slate-100 px-12px py-9px dark:border-white/8">
              <span class="inline-flex items-center gap-4px text-13px text-slate-800 font-700 dark:text-slate-100">
                <template v-if="rightDrawer === 'node'">算子节点配置</template>
                <template v-else-if="rightDrawer === 'schedule'">调度周期与执行通道</template>
                <template v-else-if="rightDrawer === 'governance'">并发限流与治理门禁策略</template>
                <IntTermHelp v-else term="schema_deduce" label="字段结构推演与诊断" />
              </span>
              <NButton size="tiny" quaternary @click="rightDrawer = null">收起 ✕</NButton>
            </div>

            <div class="flex-1 overflow-auto p-12px">
              <!-- Drawer 1: 全量 7 组算子属性 -->
              <template v-if="rightDrawer === 'node'">
                <div v-if="selectedNode" class="flex flex-col gap-10px">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-6px">
                      <NTag size="tiny" type="info">{{ getOperatorLabel(selectedNode.type) }}</NTag>
                      <span class="font-mono text-11px text-slate-400">{{ selectedNode.id }}</span>
                    </div>
                    <NButton size="tiny" type="error" quaternary @click="removeSelectedNode">删除节点</NButton>
                  </div>

                  <NForm label-placement="top" size="small">
                    <NFormItem label="节点显示名">
                      <NInput v-model:value="selectedNode.label" />
                    </NFormItem>

                    <!-- 关系库 / Doris / CDC 节点 -->
                    <template
                      v-if="
                        ['Jdbc', 'DorisSource', 'CDC', 'Doris', 'JdbcSink', 'ProblemSink'].includes(selectedNode.type)
                      "
                    >
                      <NFormItem label="绑定数据源">
                        <NSelect v-model:value="selectedNode.config.dsId" :options="dsOptions" filterable clearable />
                      </NFormItem>
                      <NFormItem v-if="selectedNode.config.dsId" label="快速选表">
                        <NSelect
                          :options="getTableOptionsForDs(selectedNode.config.dsId)"
                          filterable
                          clearable
                          placeholder="选中自动填入表名"
                          @update:value="
                            (_v, opt: any) => opt?.fullName && (selectedNode!.config.tableName = opt.fullName)
                          "
                        />
                      </NFormItem>
                      <NFormItem label="物理表名 (schema.table)">
                        <NInput v-model:value="selectedNode.config.tableName" />
                      </NFormItem>

                      <template v-if="selectedNode.type === 'Jdbc'">
                        <NGrid :cols="2" :x-gap="8">
                          <NFormItemGi>
                            <template #label>
                              <IntTermHelp term="partition_parallel" label="分片列" />
                            </template>
                            <NInput v-model:value="selectedNode.config.partitionColumn" placeholder="选填" />
                          </NFormItemGi>
                          <NFormItemGi>
                            <template #label>
                              <IntTermHelp term="partition_parallel" label="分片并行数" />
                            </template>
                            <NInputNumber v-model:value="selectedNode.config.partitionNum" :min="0" class="w-full" />
                          </NFormItemGi>
                          <NFormItemGi label="分片行数">
                            <NInputNumber v-model:value="selectedNode.config.splitSize" :min="500" class="w-full" />
                          </NFormItemGi>
                          <NFormItemGi>
                            <template #label>
                              <IntTermHelp term="fetch_size" label="拉取批大小" />
                            </template>
                            <NInputNumber v-model:value="selectedNode.config.fetchSize" :min="100" class="w-full" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem label="WHERE 过滤">
                          <NInput v-model:value="selectedNode.config.whereCondition" placeholder="不含 WHERE" />
                        </NFormItem>
                      </template>

                      <template v-if="selectedNode.type === 'DorisSource'">
                        <NFormItem label="读取字段 (逗号分隔，留空全列)">
                          <NInput v-model:value="selectedNode.config.readFields" />
                        </NFormItem>
                        <NFormItem label="Doris 过滤条件 (doris.filter.query)">
                          <NInput v-model:value="selectedNode.config.queryFilter" />
                        </NFormItem>
                      </template>

                      <template v-if="selectedNode.type === 'CDC'">
                        <NGrid :cols="2" :x-gap="8">
                          <NFormItemGi>
                            <template #label>
                              <IntTermHelp term="cdc" label="启动模式" />
                            </template>
                            <NSelect
                              v-model:value="selectedNode.config.startupMode"
                              :options="[
                                { label: '全量+增量 (initial)', value: 'initial' },
                                { label: '仅最新增量 (latest)', value: 'latest' },
                                { label: '最早位点 (earliest)', value: 'earliest' }
                              ]"
                            />
                          </NFormItemGi>
                          <NFormItemGi label="MySQL ServerId">
                            <NInputNumber v-model:value="selectedNode.config.serverId" :min="1" class="w-full" />
                          </NFormItemGi>
                          <NFormItemGi label="PG 复制槽">
                            <NInput v-model:value="selectedNode.config.slotName" />
                          </NFormItemGi>
                          <NFormItemGi label="解码插件">
                            <NInput v-model:value="selectedNode.config.decodingPluginName" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem label="库名 (database-names)">
                          <NInput v-model:value="selectedNode.config.databaseNames" placeholder="逗号分隔" />
                        </NFormItem>
                        <NFormItem label="Schema (schema-names)">
                          <NInput v-model:value="selectedNode.config.schemaNames" placeholder="PG/Oracle Schema" />
                        </NFormItem>
                      </template>

                      <template v-if="selectedNode.type === 'JdbcSink'">
                        <NGrid :cols="2" :x-gap="8">
                          <NFormItemGi>
                            <template #label>
                              <IntTermHelp term="upsert" label="写入模式" />
                            </template>
                            <NSelect
                              v-model:value="selectedNode.config.writeMode"
                              :options="[
                                { label: '存在即更新（UPSERT）', value: 'UPSERT' },
                                { label: '仅追加写入（INSERT）', value: 'INSERT' },
                                { label: '清空后重写', value: 'TRUNCATE_INSERT' }
                              ]"
                            />
                          </NFormItemGi>
                          <NFormItemGi label="写入批大小">
                            <NInputNumber v-model:value="selectedNode.config.batchSize" :min="100" class="w-full" />
                          </NFormItemGi>
                        </NGrid>
                      </template>

                      <template v-if="selectedNode.type === 'Doris'">
                        <NFormItem>
                          <template #label>
                            <IntTermHelp term="two_pc" label="开启两阶段提交（2PC 精确一次）" />
                          </template>
                          <NSwitch v-model:value="selectedNode.config.enable2pc" />
                        </NFormItem>
                      </template>
                    </template>

                    <!-- 非关系源与文件/HTTP/Kafka 输出 -->
                    <template
                      v-if="
                        [
                          'Kafka',
                          'KafkaSink',
                          'SftpFile',
                          'FtpFile',
                          'SftpFileSink',
                          'FtpFileSink',
                          'Http',
                          'HttpSink'
                        ].includes(selectedNode.type)
                      "
                    >
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="virtual_table" label="关联虚拟表（自动带出连接属性）" />
                        </template>
                        <NSelect
                          v-model:value="selectedNode.config.vtableId"
                          :options="virtualTableOptions"
                          filterable
                          clearable
                          @update:value="handleNodeVtableSelect"
                        />
                      </NFormItem>
                      <template v-if="selectedNode.type === 'Kafka' || selectedNode.type === 'KafkaSink'">
                        <NFormItem label="Kafka Topic"><NInput v-model:value="selectedNode.config.topic" /></NFormItem>
                        <NGrid :cols="2" :x-gap="8">
                          <NFormItemGi label="格式">
                            <NSelect v-model:value="selectedNode.config.format" :options="FORMAT_TYPE_OPTIONS" />
                          </NFormItemGi>
                          <NFormItemGi v-if="selectedNode.type === 'Kafka'" label="消费组">
                            <NInput v-model:value="selectedNode.config.consumerGroup" />
                          </NFormItemGi>
                          <NFormItemGi v-else label="投递语义">
                            <NSelect
                              v-model:value="selectedNode.config.semantics"
                              :options="[
                                { label: '精确一次 (EXACTLY_ONCE)', value: 'EXACTLY_ONCE' },
                                { label: '至少一次 (AT_LEAST_ONCE)', value: 'AT_LEAST_ONCE' }
                              ]"
                            />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem v-if="selectedNode.type === 'KafkaSink'" label="事务前缀 (transaction_prefix)">
                          <NInput v-model:value="selectedNode.config.transaction_prefix" placeholder="tianshu_tx_" />
                        </NFormItem>
                      </template>

                      <template
                        v-if="['SftpFile', 'FtpFile', 'SftpFileSink', 'FtpFileSink'].includes(selectedNode.type)"
                      >
                        <NFormItem label="目录路径 (path)">
                          <NInput v-model:value="selectedNode.config.path" />
                        </NFormItem>
                        <NGrid :cols="2" :x-gap="8">
                          <NFormItemGi label="文件格式">
                            <NSelect v-model:value="selectedNode.config.fileFormat" :options="FORMAT_TYPE_OPTIONS" />
                          </NFormItemGi>
                          <NFormItemGi label="分隔符">
                            <NInput v-model:value="selectedNode.config.fieldDelimiter" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem
                          v-if="['SftpFile', 'FtpFile'].includes(selectedNode.type)"
                          label="过滤正则（忽略 .tmp）"
                        >
                          <NInput v-model:value="selectedNode.config.fileFilterPattern" />
                        </NFormItem>
                      </template>

                      <template v-if="['Http', 'HttpSink'].includes(selectedNode.type)">
                        <NFormItem label="HTTP URL"><NInput v-model:value="selectedNode.config.url" /></NFormItem>
                        <NGrid v-if="selectedNode.type === 'Http'" :cols="2" :x-gap="8">
                          <NFormItemGi label="请求方法">
                            <NSelect
                              v-model:value="selectedNode.config.method"
                              :options="[
                                { label: 'GET', value: 'GET' },
                                { label: 'POST', value: 'POST' }
                              ]"
                            />
                          </NFormItemGi>
                          <NFormItemGi label="轮询间隔(ms)">
                            <NInputNumber v-model:value="selectedNode.config.pollIntervalMs" :min="0" class="w-full" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem v-if="selectedNode.type === 'Http'" label="数据根路径 (content_field)">
                          <NInput v-model:value="selectedNode.config.contentField" placeholder="如 $.data.records" />
                        </NFormItem>
                        <NFormItem v-if="selectedNode.type === 'HttpSink'" label="失败重试次数">
                          <NInputNumber v-model:value="selectedNode.config.retry" :min="0" :max="10" class="w-full" />
                        </NFormItem>
                      </template>
                    </template>

                    <!-- OpenSearch / NebulaGraph -->
                    <template v-if="selectedNode.type === 'OpenSearch'">
                      <NFormItem label="节点地址 (hosts)">
                        <NInput v-model:value="selectedNode.config.hosts" placeholder="http://localhost:9200" />
                      </NFormItem>
                      <NFormItem label="索引名 (index)"><NInput v-model:value="selectedNode.config.index" /></NFormItem>
                      <NFormItem label="文档主键列 (primary_keys)">
                        <NInput v-model:value="selectedNode.config.primaryKeys" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'NebulaGraph'">
                      <NFormItem label="GraphD 地址">
                        <NInput v-model:value="selectedNode.config.graphAddress" placeholder="127.0.0.1:9669" />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="8">
                        <NFormItemGi label="图空间">
                          <NInput v-model:value="selectedNode.config.spaceName" />
                        </NFormItemGi>
                        <NFormItemGi label="类型">
                          <NSelect
                            v-model:value="selectedNode.config.dataType"
                            :options="[
                              { label: '顶点 VERTEX', value: 'VERTEX' },
                              { label: '边 EDGE', value: 'EDGE' }
                            ]"
                          />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem label="Tag / Edge 名称">
                        <NInput v-model:value="selectedNode.config.tagName" />
                      </NFormItem>
                    </template>

                    <!-- 字段映射 / 复制 -->
                    <template v-if="selectedNode.type === 'FieldMapper' || selectedNode.type === 'Copy'">
                      <div class="mb-6px text-12px font-600">
                        {{
                          selectedNode.type === 'FieldMapper'
                            ? '字段改名映射 (源列 → 目标列)'
                            : '字段复制 (新列名 ← 源列)'
                        }}
                      </div>
                      <div class="mb-6px flex gap-4px">
                        <NInput
                          v-model:value="mapperAddSrc"
                          size="tiny"
                          :placeholder="selectedNode.type === 'FieldMapper' ? '源列名' : '新列名'"
                        />
                        <NInput
                          v-model:value="mapperAddTarget"
                          size="tiny"
                          :placeholder="selectedNode.type === 'FieldMapper' ? '目标列名' : '源列名'"
                        />
                        <NButton
                          size="tiny"
                          type="primary"
                          @click="addMapEntry(selectedNode.type === 'FieldMapper' ? 'field_mapper' : 'fields')"
                        >
                          +
                        </NButton>
                      </div>
                      <div
                        v-for="(val, key) in (selectedNode.type === 'FieldMapper'
                          ? selectedNode.config.field_mapper
                          : selectedNode.config.fields) || {}"
                        :key="String(key)"
                        class="mb-4px flex items-center justify-between rd-6px bg-slate-50 px-8px py-3px font-mono text-11px dark:bg-white/[0.03]"
                      >
                        <span>{{ key }} → {{ val }}</span>
                        <NButton
                          size="tiny"
                          text
                          type="error"
                          @click="
                            removeMapEntry(selectedNode.type === 'FieldMapper' ? 'field_mapper' : 'fields', String(key))
                          "
                        >
                          删
                        </NButton>
                      </div>
                    </template>

                    <!-- Filter / Replace / Split / RegexExtract / JsonPath / TableRename / TableMerge -->
                    <template v-if="selectedNode.type === 'Filter'">
                      <NFormItem label="仅保留字段 (include_fields)">
                        <NDynamicTags v-model:value="selectedNode.config.include_fields" />
                      </NFormItem>
                      <NFormItem label="排除字段 (exclude_fields)">
                        <NDynamicTags v-model:value="selectedNode.config.exclude_fields" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'Replace'">
                      <NFormItem label="目标字段">
                        <NInput v-model:value="selectedNode.config.replace_field" />
                      </NFormItem>
                      <NFormItem label="匹配正则/模式">
                        <NInput v-model:value="selectedNode.config.pattern" />
                      </NFormItem>
                      <NFormItem label="替换为"><NInput v-model:value="selectedNode.config.replacement" /></NFormItem>
                      <NFormItem label="启用正则"><NSwitch v-model:value="selectedNode.config.is_regex" /></NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'Split'">
                      <NGrid :cols="2" :x-gap="8">
                        <NFormItemGi label="待拆分字段">
                          <NInput v-model:value="selectedNode.config.split_field" />
                        </NFormItemGi>
                        <NFormItemGi label="分隔符">
                          <NInput v-model:value="selectedNode.config.separator" />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem label="输出目标列 (output_fields)">
                        <NDynamicTags v-model:value="selectedNode.config.output_fields" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'RegexExtract'">
                      <NFormItem label="源文本字段">
                        <NInput v-model:value="selectedNode.config.source_field" />
                      </NFormItem>
                      <NFormItem label="捕获组正则">
                        <NInput v-model:value="selectedNode.config.regex_pattern" />
                      </NFormItem>
                      <NFormItem label="输出字段列表">
                        <NDynamicTags v-model:value="selectedNode.config.output_fields" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'JsonPath'">
                      <div class="mb-6px flex items-center justify-between">
                        <span class="text-12px font-600">JSONPath 抽取列</span>
                        <NButton size="tiny" type="primary" dashed @click="addJsonPathColumn">+ 列</NButton>
                      </div>
                      <div
                        v-for="(c, idx) in selectedNode.config.columns || []"
                        :key="idx"
                        class="mb-6px rd-6px bg-slate-50 p-6px dark:bg-white/[0.03]"
                      >
                        <div class="mb-4px flex gap-4px">
                          <NInput v-model:value="c.src_field" size="tiny" placeholder="源列" />
                          <NInput v-model:value="c.path" size="tiny" placeholder="$.a.b" />
                        </div>
                        <div class="flex items-center gap-4px">
                          <NInput v-model:value="c.dest_field" size="tiny" placeholder="目标列" />
                          <NInput v-model:value="c.dest_type" size="tiny" placeholder="string" class="w-80px" />
                          <NButton
                            size="tiny"
                            text
                            type="error"
                            @click="selectedNode.config.columns.splice(Number(idx), 1)"
                          >
                            删
                          </NButton>
                        </div>
                      </div>
                    </template>

                    <template v-if="selectedNode.type === 'TableRename'">
                      <NFormItem label="大小写转换">
                        <NSelect
                          v-model:value="selectedNode.config.convert_case"
                          :options="[
                            { label: '转小写 (LOWER)', value: 'LOWER' },
                            { label: '转大写 (UPPER)', value: 'UPPER' },
                            { label: '保持不变', value: 'NONE' }
                          ]"
                        />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="8">
                        <NFormItemGi label="表名前缀">
                          <NInput v-model:value="selectedNode.config.prefix" />
                        </NFormItemGi>
                        <NFormItemGi label="表名后缀">
                          <NInput v-model:value="selectedNode.config.suffix" />
                        </NFormItemGi>
                      </NGrid>
                    </template>

                    <template v-if="selectedNode.type === 'TableMerge'">
                      <NFormItem label="合并目标表名">
                        <NInput v-model:value="selectedNode.config.target_table" />
                      </NFormItem>
                    </template>

                    <!-- 政法落标与安全合规 -->
                    <template v-if="selectedNode.type === 'GaDictMap'">
                      <NFormItem label="源字段名">
                        <NInput v-model:value="selectedNode.config.sourceColumn" />
                      </NFormItem>
                      <NFormItem label="目标国标码字段">
                        <NInput v-model:value="selectedNode.config.targetColumn" />
                      </NFormItem>
                      <NFormItem label="公安标准代码集">
                        <NSelect
                          v-model:value="selectedNode.config.codeSetCode"
                          :options="codeSetOptions"
                          filterable
                          tag
                        />
                      </NFormItem>
                      <NFormItem label="未命中码值策略">
                        <NSelect
                          v-model:value="selectedNode.config.unmatchedPolicy"
                          :options="[
                            { label: '保留原值 (KEEP_RAW)', value: 'KEEP_RAW' },
                            { label: '置空 (NULL)', value: 'NULL' },
                            { label: '标记未落标 (MARK_DIRTY)', value: 'MARK_DIRTY' }
                          ]"
                        />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'GaNorm201'">
                      <NFormItem label="源字段"><NInput v-model:value="selectedNode.config.sourceColumn" /></NFormItem>
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="ga201_dual_track" label="双轨数据归一化规则" />
                        </template>
                        <NSelect
                          v-model:value="selectedNode.config.normRule"
                          :options="[
                            { label: '身份证 18/15 位标准化', value: 'ID18_TO_15' },
                            { label: '手机号去前缀清洗', value: 'PHONE_CLEAN' },
                            { label: 'MAC 地址标准化', value: 'MAC_NORM' },
                            { label: '日期时间 ISO8601', value: 'DATETIME_STD' }
                          ]"
                        />
                      </NFormItem>
                      <NFormItem label="双轨衍生列名">
                        <NInput v-model:value="selectedNode.config.normColumn" />
                      </NFormItem>
                      <NFormItem label="关联标准数据元 (可选，复用清洗链)">
                        <NSelect
                          v-model:value="selectedNode.config.deId"
                          :options="dataElementOptions"
                          filterable
                          clearable
                        />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'GaPublic240'">
                      <div class="mb-6px text-12px text-slate-600 font-600 dark:text-slate-300">
                        <IntTermHelp term="ga240_cols" label="标准管理公共列（6 列）参数" />
                      </div>
                      <NFormItem label="主键生成列(ZJLID)">
                        <NInput v-model:value="selectedNode.config.pkColumns" />
                      </NFormItem>
                      <NFormItem label="来源系统分类(SJLYXTFLDM)">
                        <NInput v-model:value="selectedNode.config.sjlyxtfldm" />
                      </NFormItem>
                      <NFormItem label="采集地编码(CJD)"><NInput v-model:value="selectedNode.config.cjd" /></NFormItem>
                      <NFormItem label="敏感级别(SJMGJB)">
                        <NInput v-model:value="selectedNode.config.sjmgjb" />
                      </NFormItem>
                      <NFormItem label="备注标识(BZ)"><NInput v-model:value="selectedNode.config.bz" /></NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'FieldEncrypt'">
                      <NFormItem label="加解密字段列表">
                        <NDynamicTags v-model:value="selectedNode.config.fields" />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="8">
                        <NFormItemGi label="算法">
                          <NSelect
                            v-model:value="selectedNode.config.algorithm"
                            :options="[
                              { label: '国密 SM4_CBC', value: 'SM4_CBC' },
                              { label: 'AES_GCM', value: 'AES_GCM' }
                            ]"
                          />
                        </NFormItemGi>
                        <NFormItemGi label="方向">
                          <NSelect
                            v-model:value="selectedNode.config.mode"
                            :options="[
                              { label: '加密 (encrypt)', value: 'encrypt' },
                              { label: '解密 (decrypt)', value: 'decrypt' }
                            ]"
                          />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="config_shade" label="密钥（编译期自动 SM4 脱敏）" />
                        </template>
                        <NInput
                          v-model:value="selectedNode.config.key"
                          type="password"
                          show-password-on="click"
                          placeholder="留空使用平台默认国密密钥"
                        />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'FilterRowKind'">
                      <NFormItem label="拦截行操作类型 (exclude_kinds)">
                        <NSelect
                          v-model:value="selectedNode.config.exclude_kinds"
                          multiple
                          :options="[
                            { label: 'DELETE (防物理删)', value: 'DELETE' },
                            { label: 'UPDATE_BEFORE', value: 'UPDATE_BEFORE' },
                            { label: 'UPDATE_AFTER', value: 'UPDATE_AFTER' },
                            { label: 'INSERT', value: 'INSERT' }
                          ]"
                        />
                      </NFormItem>
                    </template>

                    <template v-if="['Sql', 'Calcite'].includes(selectedNode.type)">
                      <NFormItem label="清洗转换 SQL">
                        <NInput v-model:value="selectedNode.config.query" type="textarea" :rows="5" />
                      </NFormItem>
                      <NFormItem v-if="selectedNode.type === 'Calcite'" label="脱敏输出列标记 (mask_fields)">
                        <NDynamicTags v-model:value="selectedNode.config.mask_fields" />
                      </NFormItem>
                    </template>

                    <!-- DataValidator 完整质量规则参数 -->
                    <template v-if="selectedNode.type === 'DataValidator'">
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="dirty_policy" label="脏数据处置" />
                        </template>
                        <NSelect
                          v-model:value="selectedNode.config.row_error_handle_way"
                          :options="DIRTY_POLICY_OPTIONS"
                        />
                      </NFormItem>
                      <NFormItem label="问题库表名">
                        <NInput v-model:value="selectedNode.config.error_table" />
                      </NFormItem>
                      <div class="mb-6px flex items-center justify-between">
                        <span class="text-12px font-600">字段质量校验规则</span>
                        <NButton size="tiny" type="primary" dashed @click="addValidatorRule">+ 规则</NButton>
                      </div>
                      <div
                        v-for="(rule, idx) in selectedNode.config.field_rules || []"
                        :key="idx"
                        class="mb-6px flex flex-col gap-4px rd-6px bg-slate-50 p-6px dark:bg-white/[0.03]"
                      >
                        <div class="flex items-center gap-4px">
                          <NInput v-model:value="rule.field_name" size="tiny" placeholder="字段名" class="w-100px" />
                          <NSelect
                            v-model:value="rule.rule_type"
                            size="tiny"
                            :options="[
                              { label: '非空', value: 'NOT_NULL' },
                              { label: '身份证18位', value: 'REGEX_ID18' },
                              { label: '手机号', value: 'REGEX_PHONE' },
                              { label: '自定义正则', value: 'REGEX' },
                              { label: '数值区间', value: 'RANGE' },
                              { label: '枚举值集', value: 'ENUM' },
                              { label: '长度校验', value: 'LENGTH' },
                              { label: '类型校验', value: 'TYPE_CHECK' }
                            ]"
                            class="flex-1"
                          />
                          <NButton
                            size="tiny"
                            text
                            type="error"
                            @click="selectedNode.config.field_rules.splice(Number(idx), 1)"
                          >
                            删
                          </NButton>
                        </div>
                        <NInput
                          v-if="rule.rule_type === 'REGEX'"
                          v-model:value="rule.pattern"
                          size="tiny"
                          placeholder="正则表达式，如 ^[A-Z0-9]+$"
                        />
                        <div v-if="rule.rule_type === 'RANGE'" class="flex gap-4px">
                          <NInputNumber
                            v-model:value="rule.min_value"
                            size="tiny"
                            placeholder="最小值"
                            class="flex-1"
                          />
                          <NInputNumber
                            v-model:value="rule.max_value"
                            size="tiny"
                            placeholder="最大值"
                            class="flex-1"
                          />
                        </div>
                        <NInput
                          v-if="rule.rule_type === 'ENUM'"
                          v-model:value="rule.allowed_values"
                          size="tiny"
                          placeholder="允许枚举值(逗号分隔)，如 1,2,9"
                        />
                        <div v-if="rule.rule_type === 'LENGTH'" class="flex gap-4px">
                          <NInputNumber
                            v-model:value="rule.min_length"
                            size="tiny"
                            :min="0"
                            placeholder="最小长度"
                            class="flex-1"
                          />
                          <NInputNumber
                            v-model:value="rule.max_length"
                            size="tiny"
                            :min="1"
                            placeholder="最大长度"
                            class="flex-1"
                          />
                        </div>
                        <NInput
                          v-if="rule.rule_type === 'TYPE_CHECK'"
                          v-model:value="rule.expected_type"
                          size="tiny"
                          placeholder="期望类型，如 STRING / INT / DOUBLE"
                        />
                      </div>
                    </template>
                  </NForm>

                  <!-- Zeta /option-rules 动态高级参数面板 -->
                  <div
                    class="rd-8px border border-slate-200/80 bg-slate-50/70 p-8px dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div class="flex items-center justify-between gap-6px">
                      <span class="text-11.5px text-slate-700 font-600 dark:text-slate-200">
                        引擎动态参数 (/option-rules)
                      </span>
                      <NButton
                        size="tiny"
                        secondary
                        :loading="optionRulesLoading"
                        @click="loadZetaOptionRulesForSelectedNode"
                      >
                        拉取参数清单
                      </NButton>
                    </div>
                    <div v-if="dynamicOptionRules.length" class="mt-8px flex flex-col gap-6px">
                      <div class="text-10px text-slate-400">来源：{{ dynamicOptionSource }}</div>
                      <div v-for="opt in dynamicOptionRules" :key="opt.key" class="flex flex-col gap-2px">
                        <div class="flex items-center justify-between text-11px">
                          <span class="font-mono font-600">{{ opt.key }}</span>
                          <span class="text-10px text-slate-400">{{ opt.type }}{{ opt.required ? ' *' : '' }}</span>
                        </div>
                        <NInput
                          size="tiny"
                          :value="String(selectedNode.config.extraOptions?.[opt.key] ?? '')"
                          :placeholder="
                            opt.description || (opt.defaultValue !== undefined ? `默认: ${opt.defaultValue}` : '选填')
                          "
                          @update:value="v => setNodeExtraOption(opt.key, v)"
                        />
                      </div>
                    </div>
                  </div>

                  <NButton size="small" type="primary" secondary block @click="runPreviewCompile(false)">
                    刷新字段推演与脚本编译
                  </NButton>

                  <!-- 单节点脚本片段实时预览 -->
                  <div v-if="selectedNodeSnippet" class="mt-4px">
                    <div class="mb-4px flex items-center justify-between">
                      <span class="text-11.5px text-slate-600 font-600 dark:text-slate-300">
                        <IntTermHelp term="hocon" label="当前节点作业脚本片段" />
                      </span>
                      <NButton size="tiny" quaternary @click="copyText(selectedNodeSnippet, '节点作业脚本')">
                        复制
                      </NButton>
                    </div>
                    <pre
                      class="m-0 max-h-180px overflow-auto rd-8px bg-[#0f172a] p-8px font-mono text-11px text-emerald-300"
                      >{{ selectedNodeSnippet }}</pre
                    >
                  </div>
                </div>
                <NEmpty v-else size="small" description="切至「拓扑画布」并点击任意算子节点进行精细配置" />
              </template>

              <!-- Drawer 2: 调度与通道 -->
              <template v-else-if="rightDrawer === 'schedule'">
                <NAlert v-if="hasStreamCronConflict" type="error" size="small" class="mb-10px">
                  防呆提醒：实时流/整库多表模式不可同时配置定时表达式（Cron），请改用实时常驻引擎或清空定时表达式。
                </NAlert>
                <NForm label-placement="top" size="small">
                  <NFormItem label="作业运行模式">
                    <NSelect v-model:value="form.jobMode" :options="JOB_MODE_OPTIONS" />
                  </NFormItem>
                  <NFormItem
                    v-if="form.jobMode !== 'STREAMING' && form.syncType !== 'CDC'"
                    label="执行意图（运行形态归位）"
                  >
                    <NSelect
                      v-model:value="form.executionMode"
                      :options="[
                        { label: '周期同步（归入全量/增量周期视图）', value: 'PERIODIC' },
                        { label: '一次性临时接入（禁止配置 Cron）', value: 'ONCE' }
                      ]"
                      @update:value="
                        val => {
                          if (val === 'ONCE') {
                            form.cronExpr = '';
                          }
                        }
                      "
                    />
                  </NFormItem>
                  <NFormItem label="数仓分层阶段">
                    <NSelect v-model:value="form.pipelineStage" :options="PIPELINE_STAGE_OPTIONS" />
                  </NFormItem>
                  <NFormItem label="底层执行与编排通道">
                    <NSelect v-model:value="form.submitChannel" :options="SUBMIT_CHANNEL_OPTIONS" />
                  </NFormItem>
                  <NFormItem label="同步计算集群">
                    <NSelect
                      v-model:value="form.zetaClusterId"
                      :options="zetaOptions"
                      clearable
                      placeholder="默认同步计算集群"
                    />
                  </NFormItem>
                  <NFormItem label="定时调度集群">
                    <NSelect
                      v-model:value="form.dsClusterId"
                      :options="dsClusterOptions"
                      clearable
                      placeholder="默认定时调度集群"
                    />
                  </NFormItem>
                  <NFormItem>
                    <template #label>
                      <IntTermHelp term="cron" label="定时表达式（Cron）" />
                    </template>
                    <NInputGroup>
                      <NInput
                        v-model:value="form.cronExpr"
                        :disabled="form.submitChannel === 'ZETA_DIRECT' || form.executionMode === 'ONCE'"
                        :placeholder="form.executionMode === 'ONCE' ? '一次性任务禁止配置定时表达式' : '0 0 2 * * ?'"
                      />
                      <NButton
                        :disabled="
                          !form.cronExpr || form.submitChannel === 'ZETA_DIRECT' || form.executionMode === 'ONCE'
                        "
                        :loading="cronPreviewLoading"
                        @click="handlePreviewCron"
                      >
                        预览
                      </NButton>
                    </NInputGroup>
                  </NFormItem>
                  <div v-if="cronPreviewTimes.length" class="mb-10px flex flex-wrap gap-4px">
                    <NTag v-for="t in cronPreviewTimes" :key="t" size="tiny" type="info">{{ t }}</NTag>
                  </div>
                  <NFormItem>
                    <template #label>
                      <IntTermHelp term="missed_fire" label="失火补偿" />
                    </template>
                    <NSelect v-model:value="form.missedFirePolicy" :options="MISSED_FIRE_OPTIONS" />
                  </NFormItem>
                </NForm>
              </template>

              <!-- Drawer 3: 门禁、限流与对账 -->
              <template v-else-if="rightDrawer === 'governance'">
                <NForm label-placement="top" size="small">
                  <NGrid :cols="2" :x-gap="10">
                    <NFormItemGi>
                      <template #label>
                        <IntTermHelp term="parallelism" label="并发并行度" />
                      </template>
                      <NInputNumber v-model:value="form.parallelism" :min="1" :max="64" class="w-full" />
                    </NFormItemGi>
                    <NFormItemGi>
                      <template #label>
                        <IntTermHelp term="checkpoint" label="检查点间隔（ms）" />
                      </template>
                      <NInputNumber v-model:value="form.checkpointIntervalMs" :min="5000" :step="5000" class="w-full" />
                    </NFormItemGi>
                    <NFormItemGi>
                      <template #label>
                        <IntTermHelp term="read_limit_rps" label="读取限流（行/秒）" />
                      </template>
                      <NInputNumber v-model:value="form.readLimitRps" :min="0" :step="1000" class="w-full" />
                    </NFormItemGi>
                    <NFormItemGi label="最大脏行阈值">
                      <NInputNumber v-model:value="form.dirtyMaxRows" :min="0" :step="100" class="w-full" />
                    </NFormItemGi>
                  </NGrid>
                  <NFormItem>
                    <template #label>
                      <IntTermHelp term="schema_gate" label="表结构变更门禁" />
                    </template>
                    <NSelect v-model:value="form.schemaGatePolicy" :options="SCHEMA_GATE_OPTIONS" />
                  </NFormItem>
                  <NFormItem>
                    <template #label>
                      <IntTermHelp term="dirty_policy" label="异常脏数据处置" />
                    </template>
                    <NSelect v-model:value="form.dirtyPolicy" :options="DIRTY_POLICY_OPTIONS" />
                  </NFormItem>
                  <NFormItem label="数据资源编码">
                    <NInput v-model:value="form.resourceCode" placeholder="选填，如 RES_430000_001" />
                  </NFormItem>
                  <div class="flex flex-col gap-8px rd-8px bg-slate-50 p-10px dark:bg-white/[0.03]">
                    <div class="flex items-center justify-between text-12px">
                      <IntTermHelp term="reconcile_213" label="接入完毕自动触发数据对账" />
                      <NSwitch
                        v-model:value="form.reconcileEnabled"
                        checked-value="1"
                        unchecked-value="0"
                        size="small"
                      />
                    </div>
                    <div class="flex items-center justify-between text-12px">
                      <span>自动回写数据血缘与安全传播扫描</span>
                      <NSwitch v-model:value="form.lineageEnabled" checked-value="1" unchecked-value="0" size="small" />
                    </div>
                    <div class="flex items-center justify-between text-12px">
                      <span>文件源自动过滤 .tmp 临时未写完文件</span>
                      <NSwitch v-model:value="form.ignoreTmpFile" size="small" />
                    </div>
                  </div>
                  <NFormItem label="本次版本变更备注" class="mt-10px">
                    <NInput v-model:value="form.changeRemark" placeholder="记录本次修改意图以便审计追溯" />
                  </NFormItem>
                </NForm>
              </template>

              <!-- Drawer 4: Schema 推演与诊断（含输入/输出/232 脏旁路五列） -->
              <template v-else>
                <div v-if="compileResult" class="flex flex-col gap-10px">
                  <div class="flex flex-wrap items-center justify-between gap-6px">
                    <NTag :type="compileResult.validation.valid ? 'success' : 'error'" size="small">
                      {{ compileResult.validation.valid ? 'DAG 拓扑校验通过' : '存在阻塞错误' }}
                    </NTag>
                    <span class="font-mono text-11px text-slate-400">
                      {{ compileResult.validation.topoOrder.join(' → ') }}
                    </span>
                  </div>
                  <NAlert
                    v-for="err in compileResult.validation.errors"
                    :key="err"
                    type="error"
                    size="small"
                    :show-icon="false"
                  >
                    {{ err }}
                  </NAlert>
                  <NAlert
                    v-for="w in compileResult.validation.warnings"
                    :key="w"
                    type="warning"
                    size="small"
                    :show-icon="false"
                  >
                    {{ w }}
                  </NAlert>

                  <template v-if="selectedNodeSchema">
                    <NDivider v-if="selectedNodeSchema.inputColumns?.length" title-placement="left" class="!my-4px">
                      上游输入列 ({{ selectedNodeSchema.inputColumns.length }})
                    </NDivider>
                    <div v-if="selectedNodeSchema.inputColumns?.length" class="flex flex-col gap-3px">
                      <div
                        v-for="col in selectedNodeSchema.inputColumns"
                        :key="`in_${col.name}`"
                        class="flex items-center justify-between rd-6px bg-slate-50/70 px-8px py-3px text-11px dark:bg-white/[0.02]"
                      >
                        <span class="font-mono text-slate-600 dark:text-slate-300">{{ col.name }}</span>
                        <span class="text-10px text-slate-400">{{ col.type }}</span>
                      </div>
                    </div>

                    <NDivider title-placement="left" class="!my-6px">
                      节点「{{ selectedNodeSchema.label }}」合规输出列 ({{ selectedNodeSchema.outputColumns.length }})
                    </NDivider>
                    <div class="flex flex-col gap-4px">
                      <div
                        v-for="col in selectedNodeSchema.outputColumns"
                        :key="col.name"
                        class="flex items-center justify-between rd-6px bg-slate-50 px-8px py-4px text-11.5px dark:bg-white/[0.03]"
                      >
                        <span class="font-mono font-600">{{ col.name }}</span>
                        <div class="flex items-center gap-4px">
                          <span class="text-10.5px text-slate-400">{{ col.type }}</span>
                          <NTag size="tiny" :type="originTagColor(col.originTag)">{{ col.originTag }}</NTag>
                        </div>
                      </div>
                    </div>

                    <template v-if="selectedNodeSchema.errorOutputColumns?.length">
                      <NDivider title-placement="left" class="!my-6px">
                        异常脏数据旁路端口 ({{ selectedNodeSchema.errorOutputColumns.length }} 列)
                      </NDivider>
                      <div class="flex flex-col gap-4px">
                        <div
                          v-for="col in selectedNodeSchema.errorOutputColumns"
                          :key="`err_${col.name}`"
                          class="flex items-center justify-between rd-6px border border-rose-200/80 bg-rose-50/60 px-8px py-4px text-11.5px dark:border-rose-500/25 dark:bg-rose-500/10"
                        >
                          <span class="font-mono text-rose-700 font-600 dark:text-rose-300">{{ col.name }}</span>
                          <div class="flex items-center gap-4px">
                            <span class="text-10.5px text-slate-400">{{ col.type }}</span>
                            <NTag size="tiny" type="error">{{ col.originTag }}</NTag>
                          </div>
                        </div>
                      </div>
                    </template>
                  </template>
                </div>
                <NEmpty v-else size="small" description="点击顶栏「校验编译」查看动态 Schema 推演与诊断结论" />
              </template>
            </div>
          </aside>

          <!-- DataWorks 风格最右侧 42px 垂直工具标签栏 -->
          <div
            class="w-42px flex shrink-0 flex-col items-center gap-6px rd-12px border border-slate-200/90 bg-white py-10px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
          >
            <button
              v-for="rail in [
                { key: 'node', label: '算子' },
                { key: 'schedule', label: '调度' },
                { key: 'governance', label: '门禁' },
                { key: 'schema', label: '推演' }
              ]"
              :key="rail.key"
              type="button"
              class="w-32px cursor-pointer rd-8px border-0 py-8px text-center text-11px font-600 leading-tight transition-colors"
              :class="
                rightDrawer === rail.key
                  ? 'bg-[#0e42d2] text-white shadow-xs dark:bg-blue-500'
                  : 'bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/8'
              "
              @click="toggleRightDrawer(rail.key as any)"
            >
              {{ rail.label }}
            </button>
          </div>
        </div>
      </template>

      <!-- ==================== Tab 2: 本任务运行实例与实时日志 ==================== -->
      <StudioRunsPanel v-else-if="activeTab === 'runs'" ref="runsRef" :job-id="form.jobId" />

      <!-- ==================== Tab 3: 本任务 GA/DSJ 213 对账账单 ==================== -->
      <StudioReconcilePanel v-else-if="activeTab === 'reconcile'" ref="reconcileRef" :job-id="form.jobId" />

      <!-- ==================== Tab 4: 本任务水位游标与版本回滚 ==================== -->
      <StudioVersionsPanel
        v-else
        ref="versionsRef"
        :job-id="form.jobId"
        @rolled-back="form.jobId && loadExistingJob(form.jobId)"
      />
    </div>

    <!-- 政法模板弹窗 -->
    <NModal v-model:show="tplModalShow" preset="card" title="载入政法标准场景模板到工作台" style="width: 720px">
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-2">
        <div
          v-for="tpl in templates"
          :key="tpl.templateCode"
          class="flex flex-col justify-between gap-8px rd-10px border border-slate-200/90 p-12px transition-colors hover:border-[#0e42d2]/50 dark:border-white/10"
        >
          <div>
            <div class="flex items-center justify-between gap-6px">
              <span class="text-13px font-700">{{ tpl.name }}</span>
              <NTag size="tiny" type="info">{{ JOB_MODE_LABEL[tpl.jobMode] || tpl.jobMode }}</NTag>
            </div>
            <p class="mt-4px text-12px text-slate-500">{{ tpl.desc }}</p>
          </div>
          <div class="flex justify-end">
            <NButton size="tiny" type="primary" @click="loadTemplateIntoStudio(tpl)">载入并切换画布</NButton>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 发布确认弹窗 -->
    <NModal
      :show="publishModalShow"
      preset="card"
      title="发布当前同步任务上线"
      style="width: 460px"
      @update:show="handlePublishModalToggle"
    >
      <NAlert
        v-if="publishErrorMsg"
        type="error"
        title="发布失败"
        closable
        class="mb-12px"
        data-testid="canvas-publish-error-alert"
        @close="publishErrorMsg = ''"
      >
        <span class="break-words text-12.5px leading-19px">{{ publishErrorMsg }}</span>
      </NAlert>
      <NForm label-placement="left" :label-width="150" size="small">
        <NFormItem label="同步到定时调度引擎">
          <NSwitch v-model:value="publishOpts.syncToDolphin" :disabled="!form.submitChannel.startsWith('DOLPHIN')" />
        </NFormItem>
        <NFormItem>
          <template #label>
            <IntTermHelp term="cron" label="立即上线定时调度" />
          </template>
          <NSwitch
            v-model:value="publishOpts.onlineSchedule"
            :disabled="!publishOpts.syncToDolphin || !form.cronExpr"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton :disabled="publishing" @click="handlePublishModalToggle(false)">取消</NButton>
          <NButton type="primary" :loading="publishing" :disabled="publishing" @click="confirmPublish">
            保存并发布上线
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 试运行前后样本对比抽屉（Dry-Run 响应式宽度，防窄屏裁切） -->
    <NDrawer v-model:show="dryRunDrawerShow" width="min(960px, 92vw)">
      <NDrawerContent title="试运行样本对比（内存演练 · 零目标库写入）" closable>
        <template v-if="dryRunResult">
          <div
            class="mb-12px flex flex-wrap items-center justify-between gap-8px rd-10px border border-[#0e42d2]/20 bg-[#0e42d2]/[0.04] px-12px py-9px dark:border-blue-400/25 dark:bg-blue-500/10"
          >
            <div class="flex items-center gap-8px text-12.5px">
              <NTag
                size="small"
                :type="
                  dryRunResult.sampleOrigin === 'LIVE_JDBC'
                    ? 'success'
                    : dryRunResult.sampleOrigin === 'LIVE_JDBC_EMPTY'
                      ? 'warning'
                      : 'info'
                "
                :bordered="false"
              >
                {{
                  dryRunResult.sampleOrigin === 'LIVE_JDBC'
                    ? '真实源表抽样'
                    : dryRunResult.sampleOrigin === 'LIVE_JDBC_EMPTY'
                      ? '真实源表（0 行空表）'
                      : '演练模拟回退'
                }}
              </NTag>
              <span class="font-600 text-slate-700 dark:text-slate-100">{{ dryRunResult.summary }}</span>
            </div>
            <span class="font-mono text-11.5px text-slate-400">耗时 {{ dryRunResult.elapsedMs }} ms</span>
          </div>

          <NAlert
            v-if="dryRunResult.fallbackReason"
            type="warning"
            class="mb-12px"
            title="已自动回退演练模拟样本（真实源库抽样未命中）"
          >
            {{ dryRunResult.fallbackReason }}
          </NAlert>

          <NTabs type="line" size="small">
            <NTabPane name="after" :tab="`转换后合规输出 (${dryRunResult.afterRows.length} 行)`">
              <NDataTable
                size="small"
                :columns="
                  dryRunResult.afterColumns.map(col => ({
                    title: col,
                    key: col,
                    minWidth: 120,
                    ellipsis: { tooltip: true }
                  }))
                "
                :data="dryRunResult.afterRows"
                :scroll-x="Math.max(760, dryRunResult.afterColumns.length * 130)"
                :max-height="420"
              />
            </NTabPane>
            <NTabPane name="dirty" :tab="`异常脏数据拦截 (${dryRunResult.dirtyRows.length} 行)`">
              <NEmpty
                v-if="!dryRunResult.dirtyRows.length"
                description="本次抽样无违反数据质量规则的异常脏行"
                class="py-32px"
              />
              <NDataTable
                v-else
                size="small"
                :columns="[
                  { title: '拦截原因 (_error_reason)', key: '_error_reason', minWidth: 200 },
                  ...dryRunResult.beforeColumns.map(col => ({
                    title: col,
                    key: col,
                    minWidth: 115,
                    ellipsis: { tooltip: true }
                  }))
                ]"
                :data="dryRunResult.dirtyRows"
                :scroll-x="Math.max(760, (dryRunResult.beforeColumns.length + 1) * 125)"
                :max-height="420"
              />
            </NTabPane>
            <NTabPane name="before" :tab="`源端原始样本 (${dryRunResult.beforeRows.length} 行)`">
              <NDataTable
                size="small"
                :columns="
                  dryRunResult.beforeColumns.map(col => ({
                    title: col,
                    key: col,
                    minWidth: 120,
                    ellipsis: { tooltip: true }
                  }))
                "
                :data="dryRunResult.beforeRows"
                :scroll-x="Math.max(760, dryRunResult.beforeColumns.length * 130)"
                :max-height="420"
              />
            </NTabPane>
          </NTabs>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
.ts-code-block :deep(.hljs-section),
.ts-code-block :deep(.hljs-attr) {
  color: #7dd3fc;
}
.ts-code-block :deep(.hljs-string) {
  color: #86efac;
}
.ts-code-block :deep(.hljs-number),
.ts-code-block :deep(.hljs-literal) {
  color: #fbbf24;
}
.ts-code-block :deep(.hljs-comment) {
  color: #64748b;
  font-style: italic;
}
</style>
