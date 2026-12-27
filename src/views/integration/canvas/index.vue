<script setup lang="ts">
import { computed, markRaw, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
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
import { type DropdownOption } from 'naive-ui';
import {
  fetchCreateTargetFromModel,
  fetchDryRunIntJob,
  fetchIntJobDetail,
  fetchIntJobTemplates,
  fetchIntOssConfigs,
  fetchIntPreviewCron,
  fetchIntPublicColumnTemplates,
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
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import {
  DEFAULT_STD_RAW_6_COLUMNS,
  DIRTY_POLICY_OPTIONS,
  FORMAT_TYPE_OPTIONS,
  JOB_MODE_LABEL,
  JOB_MODE_OPTIONS,
  LOB_KEY_STRATEGY_OPTIONS,
  LOB_LINK_FORMAT_OPTIONS,
  LOB_OVERSIZE_POLICY_OPTIONS,
  LOB_TOAST_POLICY_OPTIONS,
  MISSED_FIRE_OPTIONS,
  PIPELINE_STAGE_OPTIONS,
  type PaletteOperator,
  SCHEMA_GATE_OPTIONS,
  SEATUNNEL_OPERATOR_GROUPS,
  SUBMIT_CHANNEL_OPTIONS,
  SUBMIT_CHANNEL_SHORT,
  SYNC_TYPE_OPTIONS,
  createDefaultPublicColumnsConfig,
  formatOrgLayerLabel,
  getOperatorLabel,
  isLikelyLobType,
  resolvePublicColumnConflicts
} from '../components/int-constants';
import IntTermHelp from '../components/int-term-help.vue';
import PublicColumnsEditor from '../components/public-columns-editor.vue';
import StFlowNode, { type StNodeCardData } from '../components/st-flow-node.vue';
import StudioFinalSchemaPreview from '../components/studio-final-schema-preview.vue';
import StudioReconcilePanel from '../components/studio-reconcile-panel.vue';
import StudioRunsPanel from '../components/studio-runs-panel.vue';
import StudioScheduleCard from '../components/studio-schedule-card.vue';
import StudioVersionsPanel from '../components/studio-versions-panel.vue';

hljs.registerLanguage('ini', iniLang);
hljs.registerLanguage('json', jsonLang);

defineOptions({ name: 'IntegrationCanvas' });

const route = useRoute();
const router = useRouter();
const themeStore = useThemeStore();
const { fitView, screenToFlowCoordinate } = useVueFlow();

const nodeTypes = {
  stNode: markRaw(StFlowNode) as any
};

// 工作台顶层 360° 生命周期 Tab
const activeTab = ref<'editor' | 'runs' | 'reconcile' | 'versions'>('editor');
// 编排开发三态：表单向导 ↔ 拓扑画布 ↔ HOCON/DS 脚本
const editorMode = ref<'form' | 'canvas' | 'code'>('form');
// 右侧检视器抽屉：表单态默认收起，释放 100% 舒展宽度（防挤压截断）；按需点击摘要条或右工具条滑出
const rightDrawer = ref<'node' | 'schedule' | 'governance' | 'schema' | null>(null);
const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1600);
const isOverlayInspector = computed(() => viewportWidth.value < 1440);
function handleViewportResize() {
  viewportWidth.value = window.innerWidth;
}

// 顶栏文档化标题内联编辑
const editingTitle = ref(false);
const titleInputRef = ref<{ focus?: () => void } | null>(null);
function startEditTitle() {
  editingTitle.value = true;
  nextTick(() => titleInputRef.value?.focus?.());
}

// 渐进披露与四步专注流状态
const showAdvancedRead = ref(false);
const showModelDdl = ref(false);
const showLobAdvanced = ref(false);
const showGovernancePanel = ref(false);
const activeWizardStep = ref<'endpoints' | 'schema' | 'schedule' | 'governance'>('endpoints');
const schemaSubTab = ref<'mapping' | 'pubcol' | 'lob' | 'preview'>('mapping');
const wizardScrollRef = ref<HTMLElement | null>(null);
const paletteOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 1360);
const showCanvasHints = ref(false);
const codeSplitMode = ref<'split' | 'hocon' | 'ds'>('split');
const codeWrap = ref(false);
const showOptionRules = ref(false);
const dryRunDiffOnly = ref(false);

function scrollToWizardStep(step: 'endpoints' | 'schema' | 'schedule' | 'governance') {
  activeWizardStep.value = step;
  nextTick(() => {
    const el = document.getElementById(`ts-step-${step}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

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
const ossConfigs = ref<Api.Integration.OssConfigOption[]>([]);
const publicColumnTemplates = ref<Api.Integration.PublicColumnTemplate[]>([]);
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
const publicColumnsConfig = ref<Api.Integration.PublicColumnsConfig>(createDefaultPublicColumnsConfig(true));
const lobOffloadForm = reactive({
  enabled: false,
  ossConfigId: null as CommonType.IdType | null,
  ossConfigKey: '',
  bucket: '',
  prefix: 'tianshu-lob',
  fields: [] as string[],
  linkFormat: 'OSS_URI',
  keyStrategy: 'CAS_HASH',
  pkField: '',
  minBytes: 0,
  maxBytes: 52428800,
  oversizePolicy: 'FAIL',
  compressClob: false,
  decodeBase64: false,
  checkRemoteHead: false,
  emitSizeCol: false,
  emitHashCol: false,
  emitMimeCol: false,
  toastUnchangedPolicy: 'KEEP_NULL'
});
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

const ossConfigOptions = computed(() =>
  ossConfigs.value.map(c => ({
    label: `${c.configKey} · ${c.bucketName} (${c.endpoint})${c.isDefault ? ' [默认]' : ''}`,
    value: c.ossConfigId
  }))
);

const detectedWizardLobFields = computed(() =>
  fieldMappings.value.filter(f => f.sourceField.trim() && isLikelyLobType(f.sourceType)).map(f => f.sourceField.trim())
);

const wizardFieldSelectOptions = computed(() =>
  fieldMappings.value
    .filter(f => f.sourceField.trim())
    .map(f => ({
      label: f.sourceType ? `${f.sourceField} (${f.sourceType})` : f.sourceField,
      value: f.sourceField.trim()
    }))
);

const publicColumnUpstreamNames = computed(() =>
  fieldMappings.value.filter(f => f.sourceField.trim()).map(f => (f.targetField || f.sourceField).trim())
);

const publicColumnResolution = computed(() =>
  resolvePublicColumnConflicts(publicColumnUpstreamNames.value, publicColumnsConfig.value)
);

const activePublicColCount = computed(() => {
  if (publicColumnsConfig.value.enabled === false) return 0;
  return (publicColumnsConfig.value.columns || []).filter(c => c.enabled !== false && c.columnName?.trim()).length;
});

const finalTargetColCount = computed(() => {
  const baseCount = publicColumnUpstreamNames.value.length;
  let lobMeta = 0;
  if (lobOffloadForm.enabled) {
    const lobCount = lobOffloadForm.fields.length || detectedWizardLobFields.value.length;
    const perField =
      (lobOffloadForm.emitSizeCol ? 1 : 0) +
      (lobOffloadForm.emitHashCol ? 1 : 0) +
      (lobOffloadForm.emitMimeCol ? 1 : 0);
    lobMeta = lobCount * perField;
  }
  const addedManaged = publicColumnResolution.value.entries.filter(
    e => e.action === 'ADD' || e.action === 'RENAME_MANAGED'
  ).length;
  return baseCount + lobMeta + addedManaged;
});

const headerMoreOptions = computed<DropdownOption[]>(() => {
  const list: DropdownOption[] = [
    { label: '校验拓扑与编译脚本', key: 'compile' },
    { label: '字段推演与诊断面板', key: 'schema' },
    { label: '套用场景模板', key: 'template' }
  ];
  if (form.publishStatus === 'PUBLISHED') {
    list.push({ type: 'divider', key: 'd-pub' });
    list.push({
      label: '下线任务与调度',
      key: 'offline',
      props: { style: { color: '#B45309' } }
    });
  }
  return list;
});

function handleHeaderMoreSelect(key: string) {
  if (key === 'compile') {
    runPreviewCompile(false, editorMode.value === 'form' && !isAdvancedTopology.value);
  } else if (key === 'schema') {
    rightDrawer.value = 'schema';
    if (!compileResult.value) {
      runPreviewCompile(true, editorMode.value === 'form' && !isAdvancedTopology.value);
    }
  } else if (key === 'template') {
    tplModalShow.value = true;
  } else if (key === 'offline') {
    handleOffline();
  }
}

const scheduleShortBadge = computed(() => {
  if (form.jobMode === 'STREAMING' || form.syncType === 'CDC') return '实时常驻';
  if (form.executionMode === 'ONCE') return '仅跑一次';
  const c = (form.cronExpr || '').trim();
  if (c === '0 0 2 * * ?') return '每天 02:00';
  if (c === '0 0 * * * ?') return '每小时';
  if (c === '0 0/15 * * * ?') return '每 15 分钟';
  return c ? '定时周期' : '手动触发';
});

const governanceCompactSummary = computed(() => {
  const gate = SCHEMA_GATE_OPTIONS.find(o => o.value === form.schemaGatePolicy)?.label || '结构变更阻断';
  const dirty = DIRTY_POLICY_OPTIONS.find(o => o.value === form.dirtyPolicy)?.label || '问题隔离库';
  const parts = [`并发 ${form.parallelism}`, gate, dirty];
  if (form.reconcileEnabled === '1') parts.push('自动对账 ✓');
  if (form.lineageEnabled === '1') parts.push('自动血缘 ✓');
  return parts.join(' · ');
});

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
  if (n.type === 'PublicColumns' || (n.type === 'GaPublic240' && Array.isArray(c.columns))) {
    const activeCnt = Array.isArray(c.columns) ? c.columns.filter((r: any) => r?.enabled !== false).length : 6;
    const policyMap: Record<string, string> = {
      RENAME_MANAGED: '冲突改名',
      KEEP_SOURCE: '保留源列',
      OVERWRITE_SOURCE: '覆写源列',
      FAIL_FAST: '冲突阻断'
    };
    const pText = policyMap[String(c.defaultConflictPolicy || 'RENAME_MANAGED')] || '冲突改名';
    return `${c.templateCode || '自定义'} · ${activeCnt}列 [${pText}]`;
  }
  if (n.type === 'LobToOss') {
    const fList = Array.isArray(c.fields) ? c.fields.filter(Boolean) : [];
    const targetTag = c.ossConfigKey || c.bucket || '对象存储';
    return `${targetTag} · ${fList.length ? `${fList.length}列` : '自动识别'} [${c.linkFormat || 'OSS_URI'}]`;
  }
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
      labelStyle: isErr ? { fill: '#c81e2b', fontSize: '11.5px', fontWeight: 600 } : undefined,
      style: isErr
        ? { stroke: '#e11d48', strokeWidth: 2, strokeDasharray: '6 4' }
        : { stroke: '#2563eb', strokeWidth: 2 },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isErr ? '#e11d48' : '#2563eb'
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

const selectedNodePublicColumnsConfig = computed<Api.Integration.PublicColumnsConfig>({
  get() {
    const n = selectedNode.value;
    if (!n) return createDefaultPublicColumnsConfig(true);
    const c = n.config || {};
    if (Array.isArray(c.columns)) {
      return {
        enabled: c.enabled !== false,
        templateCode: String(c.templateCode || ''),
        defaultConflictPolicy: String(c.defaultConflictPolicy || 'RENAME_MANAGED'),
        conflictRenamePrefix: String(c.conflictRenamePrefix || 'ts_'),
        columns: c.columns
      };
    }
    return {
      enabled: true,
      templateCode: 'STD_RAW_6',
      defaultConflictPolicy: String(c.defaultConflictPolicy || 'RENAME_MANAGED'),
      conflictRenamePrefix: String(c.conflictRenamePrefix || 'ts_'),
      columns: DEFAULT_STD_RAW_6_COLUMNS.map(col => {
        if (col.columnName === 'zjlid' && c.pkColumns) return { ...col, pkColumns: String(c.pkColumns) };
        if (col.columnName === 'sjlyxtfldm' && c.sjlyxtfldm) return { ...col, constValue: String(c.sjlyxtfldm) };
        if (col.columnName === 'cjd' && c.cjd) return { ...col, fallbackValue: String(c.cjd) };
        if (col.columnName === 'sjmgjb' && c.sjmgjb) return { ...col, fallbackValue: String(c.sjmgjb) };
        if (col.columnName === 'bz' && c.bz !== undefined) return { ...col, fallbackValue: String(c.bz) };
        return { ...col };
      })
    };
  },
  set(val) {
    if (!selectedNode.value) return;
    selectedNode.value.config = {
      ...selectedNode.value.config,
      enabled: val.enabled,
      templateCode: val.templateCode,
      defaultConflictPolicy: val.defaultConflictPolicy,
      conflictRenamePrefix: val.conflictRenamePrefix,
      columns: val.columns
    };
  }
});

const selectedNodeUpstreamNames = computed(() => {
  const cols = selectedNodeSchema.value?.inputColumns || [];
  if (cols.length) return cols.map(c => c.name);
  return publicColumnUpstreamNames.value;
});

const selectedLobUpstreamFieldOptions = computed(() => {
  const cols = selectedNodeSchema.value?.inputColumns || [];
  if (cols.length) {
    return cols.map(c => ({ label: `${c.name} (${c.type})`, value: c.name }));
  }
  return wizardFieldSelectOptions.value;
});

function handleWizardOssConfigSelect(ossConfigId: CommonType.IdType | null) {
  lobOffloadForm.ossConfigId = ossConfigId;
  const hit = ossConfigs.value.find(c => String(c.ossConfigId) === String(ossConfigId));
  if (hit) {
    lobOffloadForm.ossConfigKey = hit.configKey;
    lobOffloadForm.bucket = hit.bucketName;
    if (hit.prefix) lobOffloadForm.prefix = hit.prefix;
  }
}

function handleWizardLobToggle(val: boolean) {
  lobOffloadForm.enabled = val;
  if (val && !lobOffloadForm.ossConfigId && ossConfigs.value.length) {
    const def = ossConfigs.value.find(c => c.isDefault) || ossConfigs.value[0];
    if (def) handleWizardOssConfigSelect(def.ossConfigId);
  }
  if (val && !lobOffloadForm.fields.length && detectedWizardLobFields.value.length) {
    lobOffloadForm.fields = [...detectedWizardLobFields.value];
  }
}

function autoDetectWizardLobFields() {
  if (!detectedWizardLobFields.value.length) {
    window.$message?.info('当前源表未检测到 BLOB/CLOB/二进制类型列，可手工下拉勾选任意文本/大字段');
    return;
  }
  lobOffloadForm.fields = [...detectedWizardLobFields.value];
  handleWizardLobToggle(true);
  window.$message?.success(`已自动勾选 ${detectedWizardLobFields.value.length} 个大字段并启用对象存储转存`);
}

function handleNodeOssConfigSelect(ossConfigId: CommonType.IdType | null) {
  if (!selectedNode.value) return;
  selectedNode.value.config.ossConfigId = ossConfigId;
  const hit = ossConfigs.value.find(c => String(c.ossConfigId) === String(ossConfigId));
  if (hit) {
    selectedNode.value.config.ossConfigKey = hit.configKey;
    selectedNode.value.config.bucket = hit.bucketName;
    if (hit.prefix) selectedNode.value.config.prefix = hit.prefix;
  }
}

function autoDetectNodeLobFields() {
  if (!selectedNode.value) return;
  const cols = selectedNodeSchema.value?.inputColumns || [];
  const detected = cols.length
    ? cols.filter(c => isLikelyLobType(c.type)).map(c => c.name)
    : detectedWizardLobFields.value;
  if (!detected.length) {
    window.$message?.info('上游列中未检测到 BLOB/CLOB/二进制列，可手动添加或留空由运行时自动识别');
    return;
  }
  selectedNode.value.config.fields = [...detected];
  window.$message?.success(`已自动识别并填入 ${detected.length} 个大字段`);
}

const selectedNodeSnippet = computed<string>(() => {
  if (!selectedNodeId.value || !compileResult.value?.nodeSnippets) return '';
  return compileResult.value.nodeSnippets[selectedNodeId.value] || '';
});

const hoconCodeText = computed(() => compileResult.value?.hocon || '# 尚未编译，请点击顶栏「校验编译」');

const dsJsonCodeText = computed(() =>
  compileResult.value?.dsPayload ? JSON.stringify(compileResult.value.dsPayload, null, 2) : '// 尚未编译'
);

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
  if (tag === 'GA240' || tag === 'OFFLOADED' || tag === 'PUBLIC_RENAMED' || tag === 'PUBLIC_OVERWRITTEN') {
    return 'warning';
  }
  if (tag === 'GA_DICT' || tag === 'GA201' || tag === 'ADDED' || tag === 'TRANSCODED') return 'success';
  if (tag === 'DIRTY_META' || tag === 'DIRTY') return 'error';
  if (tag === 'SOURCE' || tag === 'ENCRYPTED' || tag === 'MASKED') return 'info';
  return 'default';
}

function originTagLabel(tag: string): string {
  const map: Record<string, string> = {
    SOURCE: '源表透传',
    INHERITED: '上游继承',
    ADDED: '新增管理/衍生列',
    RENAMED: '映射改名',
    CLEANED: '清洗列',
    ENCRYPTED: '加密列',
    MASKED: '脱敏列',
    TRANSCODED: '标准落码',
    OFFLOADED: '对象存储外链',
    GA240: '管理公共列',
    PUBLIC_RENAMED: '冲突自动改名',
    PUBLIC_OVERWRITTEN: '公共列覆写源列',
    GA201: '双轨归一化',
    GA_DICT: '标准落码',
    DIRTY_META: '异常诊断列',
    DIRTY: '异常诊断列',
    TRANSFORM: '变换衍生',
    VIRTUAL: '虚拟表定义'
  };
  return map[tag] || tag;
}

function formatPaletteGroupTitle(title: string): string {
  return title.replace(/^[①-⑩\d.]+\s*/, '');
}

const pipelineModeLabel = computed(() => {
  if (form.syncType === 'FULL') return '全量同步';
  if (form.syncType === 'CDC') return '实时 CDC';
  return '增量水位';
});

const sourcePipelineText = computed(() => {
  if (sourceMode.value === 'VTABLE') {
    return selectedVtableObj.value?.virtualTableName || '未选择虚拟表';
  }
  return form.sourceTableName || '待选源表';
});

const targetPipelineText = computed(() => form.targetTableName || '待填目标表');

const hasCustomAdvancedRead = computed(
  () =>
    Boolean(form.partitionColumn?.trim()) ||
    Number(form.partitionNum || 0) > 0 ||
    Number(form.splitSize || 8096) !== 8096 ||
    Number(form.fetchSize || 1024) !== 1024 ||
    Boolean(form.whereCondition?.trim())
);

const advancedReadSummary = computed(() => {
  const parts: string[] = [];
  if (form.syncType !== 'CDC') {
    parts.push(form.partitionColumn?.trim() ? `分片列 ${form.partitionColumn.trim()}` : '默认单分片');
    if (Number(form.partitionNum || 0) > 0) parts.push(`${form.partitionNum} 并行`);
  }
  parts.push(`分片 ${form.splitSize || 8096} 行`);
  parts.push(`批大小 ${form.fetchSize || 1024}`);
  if (form.whereCondition?.trim()) parts.push('含 WHERE 过滤');
  return parts.join(' · ');
});

const scheduleSummaryLabel = computed(() => {
  const mode = JOB_MODE_LABEL[form.jobMode] || form.jobMode;
  const channel = SUBMIT_CHANNEL_SHORT[form.submitChannel] || form.submitChannel;
  const cronText =
    form.jobMode === 'STREAMING' || form.syncType === 'CDC'
      ? '实时常驻'
      : form.executionMode === 'ONCE'
        ? '一次性手动'
        : form.cronExpr?.trim()
          ? `定时 ${form.cronExpr.trim()}`
          : '手动触发';
  return `${mode} · ${channel} · ${cronText}`;
});

const hoconLineCount = computed(() => {
  const code = compileResult.value?.hocon || '';
  return code ? code.split('\n').length : 0;
});

const dsJsonLineCount = computed(() => {
  const code = compileResult.value?.dsPayload ? JSON.stringify(compileResult.value.dsPayload, null, 2) : '';
  return code ? code.split('\n').length : 0;
});

const filteredDryRunAfterColumns = computed(() => {
  const res = dryRunResult.value;
  if (!res) return [];
  if (!dryRunDiffOnly.value) return res.afterColumns;
  const beforeSet = new Set(res.beforeColumns);
  const changed = res.afterColumns.filter(col => {
    if (!beforeSet.has(col)) return true;
    return res.afterRows.some((row, idx) => String(row?.[col] ?? '') !== String(res.beforeRows[idx]?.[col] ?? ''));
  });
  return changed.length ? changed : res.afterColumns;
});

function getTemplatePipelineSteps(tpl: Api.Integration.JobTemplate): string[] {
  return (tpl.nodes || []).map(n => n.label || getOperatorLabel(n.type)).slice(0, 5);
}

const rightRailItems = computed(() => {
  const base: Array<{ key: 'node' | 'schedule' | 'governance' | 'schema'; label: string }> = [
    { key: 'schedule', label: '调度' },
    { key: 'governance', label: '门禁' },
    { key: 'schema', label: '推演' }
  ];
  if (editorMode.value === 'canvas') {
    return [{ key: 'node' as const, label: '算子' }, ...base];
  }
  return base;
});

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

async function reloadPublicColumnTemplates() {
  const { data, error } = await fetchIntPublicColumnTemplates();
  if (!error && data) {
    publicColumnTemplates.value = data || [];
  }
}

async function loadReferences() {
  if (referencesLoaded.value) return;
  const [tplRes, dsRes, vtRes, modelRes, csRes, deRes, zRes, dRes, ossRes, pubTplRes] = await Promise.all([
    fetchIntJobTemplates(),
    fetchGetDatasourceList({ pageNum: 1, pageSize: 200 }),
    fetchIntVirtualTableList(),
    fetchStdLogicalModelPage({ pageNum: 1, pageSize: 100 }),
    fetchStdCodeSetPage({ pageNum: 1, pageSize: 100 }),
    fetchStdDataElementPage({ pageNum: 1, pageSize: 100 }),
    fetchSelectableEngineClusters('SEATUNNEL_ZETA'),
    fetchSelectableEngineClusters('DOLPHINSCHEDULER'),
    fetchIntOssConfigs(),
    fetchIntPublicColumnTemplates()
  ]);
  if (!tplRes.error && tplRes.data) templates.value = tplRes.data || [];
  if (!dsRes.error && dsRes.data) datasources.value = dsRes.data.rows || [];
  if (!vtRes.error && vtRes.data) virtualTables.value = vtRes.data || [];
  if (!modelRes.error && modelRes.data) logicalModels.value = modelRes.data.rows || [];
  if (!csRes.error && csRes.data) codeSets.value = csRes.data.rows || [];
  if (!deRes.error && deRes.data) dataElements.value = deRes.data.rows || [];
  if (!zRes.error && zRes.data) zetaClusters.value = zRes.data || [];
  if (!dRes.error && dRes.data) dsClusters.value = dRes.data || [];
  if (!ossRes.error && ossRes.data) ossConfigs.value = ossRes.data || [];
  if (!pubTplRes.error && pubTplRes.data) publicColumnTemplates.value = pubTplRes.data || [];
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
    injectGa240Cols: publicColumnsConfig.value.enabled && activePublicColCount.value > 0 ? '1' : '0',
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
      ignoreTmpFile: form.ignoreTmpFile,
      publicColumns: JSON.parse(JSON.stringify(publicColumnsConfig.value)),
      ...(lobOffloadForm.enabled ? { lobOffload: { ...lobOffloadForm, fields: [...lobOffloadForm.fields] } } : {})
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
  if (nextMode === 'form' && rightDrawer.value === 'node') {
    rightDrawer.value = null;
  }
  if (nextMode === 'canvas') {
    autoLayout();
    if (selectedNodeId.value && window.innerWidth >= 1440) {
      rightDrawer.value = 'node';
    } else if (window.innerWidth < 1440) {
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
  const defTpl = publicColumnTemplates.value.find(t => t.isDefault === '1');
  if (defTpl) {
    publicColumnsConfig.value = {
      enabled: (defTpl.columnsJson || []).length > 0,
      templateCode: defTpl.templateCode,
      defaultConflictPolicy: defTpl.defaultConflictPolicy || 'RENAME_MANAGED',
      conflictRenamePrefix: defTpl.conflictRenamePrefix || 'ts_',
      columns: (defTpl.columnsJson || []).map(c => ({ ...c, enabled: c.enabled !== false }))
    };
    form.injectGa240Cols = publicColumnsConfig.value.enabled ? '1' : '0';
  } else {
    publicColumnsConfig.value = createDefaultPublicColumnsConfig(true);
    form.injectGa240Cols = '1';
  }
  schemaSubTab.value = 'mapping';
  activeWizardStep.value = 'endpoints';
  showGovernancePanel.value = false;
  Object.assign(lobOffloadForm, {
    enabled: false,
    ossConfigId: null,
    ossConfigKey: '',
    bucket: '',
    prefix: 'tianshu-lob',
    fields: [],
    linkFormat: 'OSS_URI',
    keyStrategy: 'CAS_HASH',
    pkField: '',
    minBytes: 0,
    maxBytes: 52428800,
    oversizePolicy: 'FAIL',
    compressClob: false,
    decodeBase64: false,
    checkRemoteHead: false,
    emitSizeCol: false,
    emitHashCol: false,
    emitMimeCol: false,
    toastUnchangedPolicy: 'KEEP_NULL'
  });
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
    const savedPub = wiz.publicColumns as Partial<Api.Integration.PublicColumnsConfig> | undefined;
    if (savedPub && (Array.isArray(savedPub.columns) || savedPub.enabled !== undefined)) {
      publicColumnsConfig.value = {
        enabled: savedPub.enabled !== false,
        templateCode: String(savedPub.templateCode || ''),
        defaultConflictPolicy: String(savedPub.defaultConflictPolicy || 'RENAME_MANAGED'),
        conflictRenamePrefix: String(savedPub.conflictRenamePrefix || 'ts_'),
        columns: Array.isArray(savedPub.columns) ? savedPub.columns.map(c => ({ ...c })) : []
      };
    } else if (j.injectGa240Cols === '0') {
      publicColumnsConfig.value = {
        enabled: false,
        templateCode: 'NONE',
        defaultConflictPolicy: 'RENAME_MANAGED',
        conflictRenamePrefix: 'ts_',
        columns: []
      };
    } else {
      publicColumnsConfig.value = createDefaultPublicColumnsConfig(true);
    }
    const savedLob = wiz.lobOffload as Record<string, any> | undefined;
    Object.assign(lobOffloadForm, {
      enabled: Boolean(savedLob?.enabled),
      ossConfigId: savedLob?.ossConfigId ?? null,
      ossConfigKey: String(savedLob?.ossConfigKey || ''),
      bucket: String(savedLob?.bucket || ''),
      prefix: String(savedLob?.prefix || 'tianshu-lob'),
      fields: Array.isArray(savedLob?.fields) ? savedLob.fields.map(String) : [],
      linkFormat: String(savedLob?.linkFormat || 'OSS_URI'),
      keyStrategy: String(savedLob?.keyStrategy || 'CAS_HASH'),
      pkField: String(savedLob?.pkField || ''),
      minBytes: Number(savedLob?.minBytes ?? 0),
      maxBytes: Number(savedLob?.maxBytes ?? 52428800),
      oversizePolicy: String(savedLob?.oversizePolicy || 'FAIL'),
      compressClob: Boolean(savedLob?.compressClob),
      decodeBase64: Boolean(savedLob?.decodeBase64),
      checkRemoteHead: Boolean(savedLob?.checkRemoteHead),
      emitSizeCol: Boolean(savedLob?.emitSizeCol),
      emitHashCol: Boolean(savedLob?.emitHashCol),
      emitMimeCol: Boolean(savedLob?.emitMimeCol),
      toastUnchangedPolicy: String(savedLob?.toastUnchangedPolicy || 'KEEP_NULL')
    });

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
    if (editorMode.value === 'form') scrollToWizardStep('schedule');
    else rightDrawer.value = 'schedule';
    return false;
  }
  if (editorMode.value === 'form' && !isAdvancedTopology.value) {
    if (sourceMode.value === 'TABLE' && !form.sourceDsId) {
      window.$message?.warning('请先在「① 来源与目标」中选择源数据源');
      scrollToWizardStep('endpoints');
      return false;
    }
    if (sourceMode.value === 'VTABLE' && !form.sourceVtableId) {
      window.$message?.warning('请先在「① 来源与目标」中选择虚拟表');
      scrollToWizardStep('endpoints');
      return false;
    }
    if (!form.targetDsId) {
      window.$message?.warning(
        strictForPublish
          ? '请先在「① 来源与目标」中选择目标数据源，否则无法生成输出连接凭据'
          : '尚未选择目标数据源，保存前请先在「① 来源与目标」选择目标库'
      );
      scrollToWizardStep('endpoints');
      return false;
    }
    if (publicColumnResolution.value.errors.length > 0) {
      window.$message?.error(publicColumnResolution.value.errors[0]);
      schemaSubTab.value = 'pubcol';
      scrollToWizardStep('schema');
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
    showModelDdl.value = true;
    await handleModelDdl(false, true);
  }
  editorMode.value = 'form';
}

watch(
  () => [paletteOpen.value, rightDrawer.value],
  () => {
    if (editorMode.value === 'canvas') {
      nextTick(() => fitView({ padding: 0.24 }));
    }
  }
);

watch(
  () => dynamicOptionRules.value.length,
  len => {
    if (len > 0) showOptionRules.value = true;
  }
);

watch(
  () => ddlPreview.value,
  val => {
    if (val) showModelDdl.value = true;
  }
);

watch(
  () => route.fullPath,
  () => {
    if (route.path === '/integration/canvas') {
      initFromRoute(false);
    }
  }
);

onMounted(() => {
  window.addEventListener('resize', handleViewportResize);
  initFromRoute(true);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleViewportResize);
});

onActivated(() => {
  initFromRoute(false);
});
</script>

<template>
  <div
    class="ts-studio-shell h-full flex flex-col gap-10px overflow-hidden bg-[#F5F7FA] p-10px dark:bg-[#0F1218]"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 1. 顶部一体化工作台导航条（Apple HIG 单轴层级：1366px 零重叠零裁剪） -->
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-x-8px gap-y-6px rd-12px border border-[#0F172A]/[0.08] bg-white/95 px-12px py-7px shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md dark:border-white/10 dark:bg-[#161922]/95"
    >
      <!-- 左：返回 + 双引擎图标(超宽屏) + 文档化原地编辑标题 + 状态胶囊 -->
      <div class="flex min-w-0 flex-1 items-center gap-6px overflow-hidden">
        <NTooltip placement="bottom">
          <template #trigger>
            <button
              type="button"
              aria-label="返回同步任务列表"
              class="ts-icon-btn inline-flex h-28px w-28px shrink-0 cursor-pointer items-center justify-center rd-7px border border-transparent bg-transparent text-[#526074] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#98A2B3] dark:hover:bg-white/8 dark:hover:text-white"
              @click="router.push('/integration/jobs')"
            >
              <icon-carbon-arrow-left class="text-16px" />
            </button>
          </template>
          返回同步任务列表
        </NTooltip>

        <div class="hidden h-16px w-1px shrink-0 bg-[#0F172A]/[0.08] 2xl:block dark:bg-white/12" />

        <div class="hidden shrink-0 items-center gap-4px 2xl:flex">
          <DatasourceTypeIcon :type="sourceEngineType" :size="19" :framed="false" />
          <icon-carbon-arrow-right class="text-11px text-[#526074] dark:text-[#98A2B3]" />
          <DatasourceTypeIcon :type="targetEngineType" :size="19" :framed="false" />
        </div>

        <!-- macOS 文档标题栏风格：常态无边框，点击原地编辑 -->
        <div class="min-w-0 flex items-center gap-6px">
          <NInput
            v-if="editingTitle"
            ref="titleInputRef"
            v-model:value="form.jobName"
            size="small"
            placeholder="输入同步任务名称"
            class="!w-180px font-600"
            @blur="editingTitle = false"
            @keyup.enter="editingTitle = false"
          />
          <button
            v-else
            type="button"
            title="点击修改同步任务名称"
            class="group max-w-150px inline-flex min-w-0 cursor-text items-center gap-4px rd-6px border border-transparent bg-transparent px-5px py-3px text-left transition-colors xl:max-w-180px 2xl:max-w-240px hover:border-[#0F172A]/[0.1] hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:hover:border-white/14 dark:hover:bg-white/[0.04]"
            @click="startEditTitle"
          >
            <span class="truncate text-14px text-[#0F172A] font-600 leading-tight dark:text-[#F1F5F9]">
              {{ form.jobName || '未命名同步任务' }}
            </span>
            <icon-carbon-edit
              class="shrink-0 text-12px text-[#526074] opacity-0 transition-opacity group-hover:opacity-100 dark:text-[#98A2B3]"
            />
          </button>

          <span
            class="inline-flex shrink-0 items-center gap-4px rd-full px-7px py-2px text-11.5px font-600 leading-none"
            :class="
              form.publishStatus === 'PUBLISHED'
                ? 'bg-[#ECFDF5] text-[#047857] dark:bg-emerald-500/18 dark:text-emerald-300'
                : form.publishStatus === 'OFFLINE'
                  ? 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-500/18 dark:text-amber-300'
                  : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/10 dark:text-[#98A2B3]'
            "
          >
            <span
              class="h-6px w-6px rd-full"
              :class="
                form.publishStatus === 'PUBLISHED'
                  ? 'bg-[#047857] dark:bg-emerald-400'
                  : form.publishStatus === 'OFFLINE'
                    ? 'bg-[#B45309] dark:bg-amber-400'
                    : 'bg-[#64748B]'
              "
            />
            <span>
              {{
                form.publishStatus === 'PUBLISHED'
                  ? `V${form.publishedVersion} 已上线`
                  : `V${form.draftVersion} ${form.publishStatus === 'OFFLINE' ? '已下线' : '草稿'}`
              }}
            </span>
          </span>

          <span
            v-if="form.jobCode"
            class="hidden shrink-0 font-mono text-11.5px text-[#526074] 2xl:inline dark:text-[#98A2B3]"
          >
            {{ form.jobCode }}
          </span>
        </div>
      </div>

      <!-- 中：唯一顶层生命周期下划线导航 -->
      <nav aria-label="任务生命周期视图" class="flex shrink-0 items-center gap-2px">
        <button
          v-for="tab in [
            { key: 'editor', label: '编排开发' },
            { key: 'runs', label: '运行与日志' },
            { key: 'reconcile', label: '数据对账' },
            { key: 'versions', label: '水位与版本' }
          ]"
          :key="tab.key"
          type="button"
          class="relative shrink-0 whitespace-nowrap cursor-pointer rd-6px border-0 bg-transparent px-9px py-6px text-12.5px transition-colors xl:px-12px xl:text-13px focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          :class="
            activeTab === tab.key
              ? 'text-[#2563EB] font-600 dark:text-blue-400'
              : 'text-[#526074] font-500 hover:bg-[#F1F5F9]/80 hover:text-[#0F172A] dark:text-[#98A2B3] dark:hover:bg-white/6 dark:hover:text-white'
          "
          @click="activeTab = tab.key as any"
        >
          {{ tab.label }}
          <span
            v-if="activeTab === tab.key"
            class="absolute bottom-0 left-8px right-8px h-2px rd-full bg-[#2563EB] dark:bg-blue-400"
          />
        </button>
      </nav>

      <!-- 右：收敛主行动组（试运行 -> 保存草稿 -> 唯一实心主行动 -> ⋯ 更多收纳次级操作） -->
      <div class="flex shrink-0 items-center gap-5px xl:gap-6px">
        <NButton size="small" quaternary class="!px-8px" :loading="dryRunning" @click="handleDryRunSample">
          <template #icon><icon-carbon-chemistry class="text-14px" /></template>
          试运行
        </NButton>

        <NButton size="small" secondary class="!px-9px" :loading="saving" @click="handleSaveDraft">
          <template #icon><icon-carbon-save class="text-14px" /></template>
          保存草稿
        </NButton>

        <template v-if="form.publishStatus === 'PUBLISHED'">
          <NButton
            size="small"
            type="primary"
            class="!px-10px"
            :loading="runningNow"
            :disabled="runningNow"
            @click="handleRunNow"
          >
            <template #icon><icon-carbon-play-filled-alt class="text-13px" /></template>
            立即运行
          </NButton>
        </template>

        <template v-else>
          <NButton
            size="small"
            quaternary
            :disabled="true"
            :title="getCanvasRunDisabledReason()"
            class="!hidden !cursor-not-allowed !px-7px !opacity-60 xl:!inline-flex"
            @click="handleRunNow"
          >
            <template #icon><icon-carbon-play-filled-alt class="text-13px" /></template>
            运行
          </NButton>
          <NButton size="small" type="primary" class="!px-10px" @click="openPublishModal">
            <template #icon><icon-carbon-rocket class="text-14px" /></template>
            发布上线
          </NButton>
        </template>

        <NDropdown
          trigger="click"
          placement="bottom-end"
          :options="headerMoreOptions"
          @select="(k: string) => handleHeaderMoreSelect(k)"
        >
          <NButton size="small" quaternary class="!w-28px !px-0" aria-label="更多工作台操作">
            <template #icon><icon-carbon-overflow-menu-horizontal class="text-16px" /></template>
          </NButton>
        </NDropdown>
      </div>
    </header>

    <!-- 2. 主体内容区 -->
    <div class="min-h-0 flex flex-1 flex-col overflow-hidden">
      <!-- ==================== Tab 1: 编排开发（左专注导轨 + 四步流 / 全幅画布 / 脚本 + 按需检视器） ==================== -->
      <template v-if="activeTab === 'editor'">
        <!-- 主区 + 按需右侧检视器（彻底移除常驻 52px 右侧空图标条） -->
        <div class="relative min-h-0 flex flex-1 gap-8px overflow-hidden">
          <!-- 左/中主编辑视口 -->
          <div class="min-w-0 flex flex-1 overflow-hidden">
            <NSpin :show="loading" class="h-full w-full" content-class="h-full w-full flex flex-col">
              <!-- ===== 视图 ①：左专注步骤轨 + 中央四步垂直专注流 ===== -->
              <div
                v-if="editorMode === 'form'"
                class="min-h-0 h-full flex flex-col gap-10px overflow-hidden lg:flex-row"
              >
                <!-- 窄屏(<lg)顶部紧凑模式与步骤栏 -->
                <div
                  class="flex shrink-0 flex-wrap items-center justify-between gap-8px rd-10px border border-[#0F172A]/[0.08] bg-white px-10px py-6px lg:hidden dark:border-white/10 dark:bg-[#161922]"
                >
                  <div class="ts-segmented" role="tablist" aria-label="编排视图切换">
                    <button
                      v-for="m in [
                        { key: 'form', label: '向导' },
                        { key: 'canvas', label: '画布' },
                        { key: 'code', label: '脚本' }
                      ]"
                      :key="m.key"
                      type="button"
                      role="tab"
                      :aria-selected="editorMode === m.key"
                      class="ts-seg-btn"
                      :class="{ 'is-selected': editorMode === m.key }"
                      @click="handleSwitchEditorMode(m.key as any)"
                    >
                      {{ m.label }}
                    </button>
                  </div>
                  <div class="flex flex-wrap items-center gap-4px">
                    <button
                      v-for="st in [
                        { key: 'endpoints', label: '① 来源目标' },
                        { key: 'schema', label: '② 字段加工' },
                        { key: 'schedule', label: '③ 频率通道' },
                        { key: 'governance', label: '④ 门禁治理' }
                      ]"
                      :key="st.key"
                      type="button"
                      class="cursor-pointer rd-6px border-0 px-7px py-3px text-12px font-500 transition-colors"
                      :class="
                        activeWizardStep === st.key
                          ? 'bg-primary/12 text-primary font-600'
                          : 'bg-transparent text-[#526074] hover:bg-[#F1F5F9] dark:text-[#98A2B3] dark:hover:bg-white/8'
                      "
                      @click="scrollToWizardStep(st.key as any)"
                    >
                      {{ st.label }}
                    </button>
                  </div>
                </div>

                <!-- 桌面左侧 196px 专注步骤导轨 -->
                <aside
                  class="hidden w-196px shrink-0 flex-col justify-between overflow-hidden rd-12px border border-[#0F172A]/[0.08] bg-white p-10px shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:flex dark:border-white/10 dark:bg-[#161922]"
                >
                  <div class="flex flex-col gap-12px">
                    <!-- 三态切换器（向导 | 画布 | 脚本） -->
                    <div class="ts-segmented w-full justify-between" role="tablist" aria-label="编排视图切换">
                      <button
                        v-for="m in [
                          { key: 'form', label: '向导' },
                          { key: 'canvas', label: '画布' },
                          { key: 'code', label: '脚本' }
                        ]"
                        :key="m.key"
                        type="button"
                        role="tab"
                        :aria-selected="editorMode === m.key"
                        class="ts-seg-btn flex-1 justify-center !px-6px"
                        :class="{ 'is-selected': editorMode === m.key }"
                        @click="handleSwitchEditorMode(m.key as any)"
                      >
                        {{ m.label }}
                      </button>
                    </div>

                    <!-- 4 步可点击锚点导览 -->
                    <nav aria-label="向导配置步骤" class="flex flex-col gap-4px">
                      <button
                        type="button"
                        class="ts-step-nav-btn"
                        :class="{ 'is-active': activeWizardStep === 'endpoints' }"
                        @click="scrollToWizardStep('endpoints')"
                      >
                        <span class="ts-step-num">1</span>
                        <div class="min-w-0 flex flex-1 flex-col">
                          <span class="text-12.5px font-600 leading-tight">来源与目标</span>
                          <span class="mt-2px truncate font-mono text-11px opacity-75">
                            {{ form.sourceTableName ? sourcePipelineText : '待选源表' }}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        class="ts-step-nav-btn"
                        :class="{ 'is-active': activeWizardStep === 'schema' }"
                        @click="scrollToWizardStep('schema')"
                      >
                        <span class="ts-step-num">2</span>
                        <div class="min-w-0 flex flex-1 flex-col">
                          <div class="flex items-center justify-between gap-4px">
                            <span class="text-12.5px font-600 leading-tight">字段与加工</span>
                            <span
                              v-if="publicColumnResolution.errors.length"
                              class="h-7px w-7px shrink-0 rd-full bg-[#C81E2B]"
                              title="存在阻断性公共列冲突"
                            />
                            <span
                              v-else-if="publicColumnResolution.conflictCount > 0"
                              class="h-7px w-7px shrink-0 rd-full bg-[#D97706]"
                              title="已自动化解公共列同名冲突"
                            />
                          </div>
                          <span class="mt-2px truncate text-11px opacity-75 tabular-nums">
                            落库 {{ finalTargetColCount }} 列 · 公共 {{ activePublicColCount }} 列
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        class="ts-step-nav-btn"
                        :class="{ 'is-active': activeWizardStep === 'schedule' }"
                        @click="scrollToWizardStep('schedule')"
                      >
                        <span class="ts-step-num">3</span>
                        <div class="min-w-0 flex flex-1 flex-col">
                          <span class="text-12.5px font-600 leading-tight">频率与通道</span>
                          <span class="mt-2px truncate text-11px opacity-75">{{ scheduleShortBadge }}</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        class="ts-step-nav-btn"
                        :class="{ 'is-active': activeWizardStep === 'governance' }"
                        @click="scrollToWizardStep('governance')"
                      >
                        <span class="ts-step-num">4</span>
                        <div class="min-w-0 flex flex-1 flex-col">
                          <span class="text-12.5px font-600 leading-tight">门禁与治理</span>
                          <span class="mt-2px truncate text-11px opacity-75">
                            并发 {{ form.parallelism }} · {{ form.reconcileEnabled === '1' ? '自动对账' : '不对账' }}
                          </span>
                        </div>
                      </button>
                    </nav>
                  </div>

                  <!-- 导轨底部紧凑链路与编译状态摘要 -->
                  <div class="flex flex-col gap-8px border-t border-[#0F172A]/[0.06] pt-10px dark:border-white/8">
                    <div class="flex items-center gap-5px text-11.5px text-[#526074] dark:text-[#98A2B3]">
                      <DatasourceTypeIcon :type="sourceEngineType" :size="14" :framed="false" />
                      <icon-carbon-arrow-right class="text-11px opacity-70" />
                      <DatasourceTypeIcon :type="targetEngineType" :size="14" :framed="false" />
                      <span class="truncate font-500">{{ pipelineModeLabel }}</span>
                    </div>

                    <button
                      type="button"
                      class="w-full flex cursor-pointer items-center justify-between rd-7px border border-[#0F172A]/[0.08] bg-[#F8FAFC] px-8px py-6px text-11.5px transition-colors hover:border-primary/40 hover:text-primary dark:border-white/10 dark:bg-white/[0.03] dark:text-[#CBD5E1]"
                      @click="runPreviewCompile(false, !isAdvancedTopology)"
                    >
                      <span class="inline-flex items-center gap-5px font-500">
                        <icon-carbon-checkmark-filled
                          v-if="compileResult?.validation.valid"
                          class="text-13px text-[#047857] dark:text-emerald-400"
                        />
                        <icon-carbon-warning-alt
                          v-else-if="compileResult && !compileResult.validation.valid"
                          class="text-13px text-[#C81E2B] dark:text-rose-400"
                        />
                        <icon-carbon-checkmark-outline v-else class="text-13px" />
                        <span>
                          {{
                            compileResult
                              ? compileResult.validation.valid
                                ? '编译校验通过'
                                : `${compileResult.validation.errors.length} 项校验错误`
                              : '校验与编译'
                          }}
                        </span>
                      </span>
                      <icon-carbon-chevron-right class="text-12px opacity-60" />
                    </button>

                    <button
                      type="button"
                      class="w-full flex cursor-pointer items-center justify-between rd-7px border-0 bg-transparent px-8px py-4px text-11.5px text-[#526074] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#98A2B3] dark:hover:bg-white/6 dark:hover:text-white"
                      @click="tplModalShow = true"
                    >
                      <span class="inline-flex items-center gap-5px">
                        <icon-carbon-template class="text-13px" />
                        套用场景模板
                      </span>
                    </button>
                  </div>
                </aside>

                <!-- 中央四步垂直专注主区 -->
                <div
                  ref="wizardScrollRef"
                  class="ts-studio-form-container ts-thin-scroll min-w-0 flex-1 overflow-y-auto pr-4px"
                >
                  <div class="mx-auto max-w-1160px w-full flex flex-col gap-12px pb-20px">
                    <NAlert
                      v-if="isAdvancedTopology"
                      type="warning"
                      title="当前任务包含高级拓扑算子（如标准落标、SQL 清洗或异常数据双端口分流）"
                    >
                      <div class="flex flex-wrap items-center justify-between gap-8px">
                        <span class="text-12.5px">
                          为避免表单简化覆盖您自定义的多分支或标准算子连线，请在「拓扑画布」中编辑节点；下方步骤③与④仍可直接调整频率与门禁。
                        </span>
                        <NButton size="small" type="primary" @click="handleSwitchEditorMode('canvas')">
                          切换至拓扑画布编辑
                        </NButton>
                      </div>
                    </NAlert>

                    <!-- ===== STEP ①：来源与目标 ===== -->
                    <section
                      id="ts-step-endpoints"
                      class="flex flex-col gap-8px"
                      @click="activeWizardStep = 'endpoints'"
                    >
                      <div class="flex items-center justify-between px-2px">
                        <div class="flex items-center gap-7px">
                          <span class="ts-step-badge">1</span>
                          <span class="text-13.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">来源与目标</span>
                          <span class="text-12px text-[#64748B] dark:text-[#98A2B3]">
                            指定源端资产、同步方式与目标落库表
                          </span>
                        </div>
                        <span
                          v-if="form.sourceTableName && form.targetTableName"
                          class="hidden font-mono text-11.5px text-[#64748B] md:inline dark:text-[#98A2B3]"
                        >
                          {{ sourcePipelineText }} → {{ targetPipelineText }}
                        </span>
                      </div>

                      <!-- 源端 ↔ 目标端容器自适应双塔卡片（容器 >= 860px 并排，否则自然单列零挤压） -->
                      <div class="ts-endpoints-grid">
                        <!-- 左卡：数据来源 -->
                        <section class="ts-card flex flex-col">
                          <div class="ts-card-header">
                            <div class="flex items-center gap-8px">
                              <DatasourceTypeIcon :type="sourceEngineType" :size="22" />
                              <div>
                                <h3 class="m-0 text-14px text-[#0F172A] font-600 leading-tight dark:text-[#F1F5F9]">
                                  数据来源
                                </h3>
                              </div>
                            </div>
                            <div class="flex items-center gap-6px">
                              <div class="ts-segmented" role="radiogroup" aria-label="源端资产类型">
                                <button
                                  type="button"
                                  class="ts-seg-btn"
                                  :class="{ 'is-selected': sourceMode === 'TABLE' }"
                                  :disabled="isAdvancedTopology"
                                  @click="sourceMode = 'TABLE'"
                                >
                                  关系库表
                                </button>
                                <button
                                  type="button"
                                  class="ts-seg-btn"
                                  :class="{ 'is-selected': sourceMode === 'VTABLE' }"
                                  :disabled="isAdvancedTopology"
                                  @click="sourceMode = 'VTABLE'"
                                >
                                  虚拟表
                                </button>
                              </div>
                              <IntTermHelp term="virtual_table" />
                            </div>
                          </div>

                          <div class="flex flex-1 flex-col p-16px">
                            <NForm
                              label-placement="top"
                              size="small"
                              :disabled="isAdvancedTopology"
                              class="ts-studio-form"
                            >
                              <template v-if="sourceMode === 'TABLE'">
                                <NGrid :cols="2" :x-gap="14" :y-gap="2">
                                  <NFormItemGi label="源数据源" required>
                                    <NSelect
                                      v-model:value="form.sourceDsId"
                                      data-testid="source-ds-select"
                                      :options="dsOptions"
                                      filterable
                                      clearable
                                      placeholder="选择源端数据源"
                                      @update:value="handleSourceDsChange"
                                    />
                                  </NFormItemGi>
                                  <NFormItemGi label="源物理表">
                                    <NSelect
                                      v-model:value="form.sourceTableId"
                                      data-testid="source-table-select"
                                      :options="getTableOptionsForDs(form.sourceDsId)"
                                      filterable
                                      remote
                                      clearable
                                      :loading="sourceTablesLoading"
                                      :virtual-scroll="false"
                                      placeholder="搜索并选表（自动带出列映射）"
                                      @search="handleSourceTableSearch"
                                      @update:value="val => handleSourceTableSelect(val)"
                                    />
                                  </NFormItemGi>
                                </NGrid>
                              </template>
                              <template v-else>
                                <NFormItem label="选择虚拟表（Kafka / SFTP / FTP / HTTP）">
                                  <NSelect
                                    v-model:value="form.sourceVtableId"
                                    :options="virtualTableOptions"
                                    filterable
                                    clearable
                                    placeholder="选择已登记的虚拟表"
                                    @update:value="handleVirtualTableSelect"
                                  />
                                </NFormItem>
                                <div
                                  v-if="selectedVtableObj"
                                  class="mb-12px rd-8px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-10px py-7px text-12px text-[#526074] dark:border-white/10 dark:bg-white/[0.03] dark:text-[#98A2B3]"
                                >
                                  <div class="font-500 text-[#0F172A] dark:text-[#F1F5F9]">
                                    {{ selectedVtableObj.connectorType }} · 格式 {{ selectedVtableObj.formatType }} ·
                                    字段 {{ selectedVtableObj.fieldsJson?.length || 0 }} 列
                                  </div>
                                  <div class="mt-2px truncate font-mono text-11.5px">
                                    {{ JSON.stringify(selectedVtableObj.connectorPropsJson || {}) }}
                                  </div>
                                </div>
                              </template>

                              <NFormItem label="源表全限定名" required>
                                <NInput
                                  v-model:value="form.sourceTableName"
                                  class="font-mono"
                                  placeholder="如 public.t_hotel_checkin"
                                />
                              </NFormItem>

                              <NGrid :cols="2" :x-gap="14" :y-gap="2">
                                <NFormItemGi label="同步方式">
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

                                <NFormItemGi v-if="form.syncType === 'INCREMENT'" :span="2">
                                  <template #label>
                                    <IntTermHelp term="watermark" label="增量水位列" />
                                  </template>
                                  <NInput
                                    v-model:value="form.incrementColumn"
                                    class="font-mono"
                                    placeholder="如 update_time 或自增主键 id"
                                  />
                                </NFormItemGi>
                              </NGrid>

                              <!-- CDC 专属参数面板 -->
                              <div
                                v-if="form.syncType === 'CDC'"
                                class="mb-12px rd-8px border border-[#B45309]/25 bg-[#FFFBEB]/70 p-12px dark:border-amber-500/30 dark:bg-amber-500/8"
                              >
                                <div
                                  class="mb-8px flex items-center gap-6px text-12px text-[#B45309] font-600 dark:text-amber-300"
                                >
                                  <IntTermHelp term="cdc" label="变更数据捕获（CDC）参数" />
                                  <span class="font-400">PG / MySQL / Oracle</span>
                                </div>
                                <NGrid :cols="2" :x-gap="12" :y-gap="2">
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
                                        { label: 'pgoutput（推荐）', value: 'pgoutput' },
                                        { label: 'decoderbufs', value: 'decoderbufs' }
                                      ]"
                                    />
                                  </NFormItemGi>
                                  <NFormItemGi label="MySQL ServerId">
                                    <NInputNumber v-model:value="form.cdcServerId" :min="1" class="w-full" />
                                  </NFormItemGi>
                                  <NFormItemGi label="库名列表">
                                    <NInput v-model:value="form.cdcDatabaseNames" placeholder="选填，逗号分隔" />
                                  </NFormItemGi>
                                  <NFormItemGi label="Schema 列表">
                                    <NInput v-model:value="form.cdcSchemaNames" placeholder="选填，PG/Oracle Schema" />
                                  </NFormItemGi>
                                </NGrid>
                              </div>

                              <!-- 渐进披露：高级读取与并发调优（折叠态一行回显关键参数） -->
                              <div
                                class="mt-auto rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] dark:border-white/10 dark:bg-white/[0.025]"
                              >
                                <button
                                  type="button"
                                  class="w-full flex cursor-pointer items-center justify-between gap-8px border-0 bg-transparent px-12px py-9px text-left transition-colors hover:bg-[#0F172A]/[0.02] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:hover:bg-white/[0.03]"
                                  @click="showAdvancedRead = !showAdvancedRead"
                                >
                                  <div class="min-w-0 flex items-center gap-6px">
                                    <icon-carbon-chevron-down
                                      v-if="showAdvancedRead"
                                      class="shrink-0 text-14px text-[#526074] dark:text-[#98A2B3]"
                                    />
                                    <icon-carbon-chevron-right
                                      v-else
                                      class="shrink-0 text-14px text-[#526074] dark:text-[#98A2B3]"
                                    />
                                    <span class="shrink-0 text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                                      高级读取与并发调优
                                    </span>
                                    <span
                                      v-if="hasCustomAdvancedRead"
                                      class="shrink-0 rd-full bg-[#EFF6FF] px-6px py-1px text-11px text-[#1D4ED8] font-600 dark:bg-blue-500/20 dark:text-blue-300"
                                    >
                                      已自定义
                                    </span>
                                  </div>
                                  <span
                                    v-if="!showAdvancedRead"
                                    class="truncate text-11.5px text-[#526074] dark:text-[#98A2B3]"
                                  >
                                    {{ advancedReadSummary }}
                                  </span>
                                </button>

                                <div
                                  v-if="showAdvancedRead"
                                  class="border-t border-[#0F172A]/[0.06] px-12px pb-6px pt-12px dark:border-white/8"
                                >
                                  <NGrid :cols="2" :x-gap="14" :y-gap="2">
                                    <NFormItemGi v-if="form.syncType !== 'CDC'">
                                      <template #label>
                                        <IntTermHelp term="partition_parallel" label="分片列" />
                                      </template>
                                      <NInput
                                        v-model:value="form.partitionColumn"
                                        class="font-mono"
                                        placeholder="选填，数值主键列如 id"
                                      />
                                    </NFormItemGi>
                                    <NFormItemGi v-if="form.syncType !== 'CDC'" label="分片并行数">
                                      <NInputNumber
                                        v-model:value="form.partitionNum"
                                        :min="0"
                                        :max="64"
                                        class="w-full"
                                      />
                                    </NFormItemGi>
                                    <NFormItemGi label="分片行数">
                                      <NInputNumber
                                        v-model:value="form.splitSize"
                                        :min="500"
                                        :step="1000"
                                        class="w-full"
                                      />
                                    </NFormItemGi>
                                    <NFormItemGi label="拉取批大小">
                                      <NInputNumber
                                        v-model:value="form.fetchSize"
                                        :min="100"
                                        :step="256"
                                        class="w-full"
                                      />
                                    </NFormItemGi>
                                    <NFormItemGi :span="2" label="WHERE 过滤条件">
                                      <NInput
                                        v-model:value="form.whereCondition"
                                        class="font-mono"
                                        placeholder="选填（不含 WHERE），如 del_flag = '0'"
                                      />
                                    </NFormItemGi>
                                  </NGrid>
                                </div>
                              </div>
                            </NForm>
                          </div>
                        </section>

                        <!-- 右卡：目标去向 -->
                        <section class="ts-card flex flex-col">
                          <div class="ts-card-header">
                            <div class="flex items-center gap-8px">
                              <DatasourceTypeIcon :type="targetEngineType" :size="22" />
                              <h3 class="m-0 text-14px text-[#0F172A] font-600 leading-tight dark:text-[#F1F5F9]">
                                目标去向
                              </h3>
                            </div>
                            <button
                              type="button"
                              class="inline-flex cursor-pointer items-center gap-5px rd-full border border-[#0F172A]/[0.08] bg-[#F8FAFC] px-8px py-2px text-11.5px text-[#526074] font-500 transition-colors hover:border-primary/40 hover:text-primary dark:border-white/10 dark:bg-white/[0.04] dark:text-[#CBD5E1]"
                              @click="
                                schemaSubTab = 'pubcol';
                                scrollToWizardStep('schema');
                              "
                            >
                              <span>公共列：{{ activePublicColCount ? `${activePublicColCount} 列` : '关闭' }}</span>
                              <span
                                v-if="publicColumnResolution.conflictCount > 0"
                                class="rd-full bg-[#D97706]/15 px-5px py-0.5px text-10.5px text-[#B45309] font-600 dark:bg-amber-500/20 dark:text-amber-300"
                              >
                                冲突 {{ publicColumnResolution.conflictCount }}
                              </span>
                            </button>
                          </div>

                          <div class="flex flex-1 flex-col p-16px">
                            <NForm
                              label-placement="top"
                              size="small"
                              :disabled="isAdvancedTopology"
                              class="ts-studio-form flex flex-1 flex-col"
                            >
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
                                <NInput
                                  v-model:value="form.targetTableName"
                                  class="font-mono"
                                  placeholder="如 ods_hotel_checkin 或 public.ods_hotel_checkin"
                                />
                              </NFormItem>
                              <NFormItem label="任务业务说明">
                                <NInput v-model:value="form.jobDesc" placeholder="描述所属警种业务或目标标准库主题" />
                              </NFormItem>

                              <!-- 渐进披露：联动标准中心逻辑模型一键建表（自然紧随表单项，消除展开高级区后的中部空洞） -->
                              <div
                                class="mt-4px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] dark:border-white/10 dark:bg-white/[0.025]"
                              >
                                <button
                                  type="button"
                                  class="w-full flex cursor-pointer items-center justify-between gap-8px border-0 bg-transparent px-12px py-9px text-left transition-colors hover:bg-[#0F172A]/[0.02] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:hover:bg-white/[0.03]"
                                  @click="showModelDdl = !showModelDdl"
                                >
                                  <div class="min-w-0 flex items-center gap-6px">
                                    <icon-carbon-chevron-down
                                      v-if="showModelDdl"
                                      class="shrink-0 text-14px text-[#526074] dark:text-[#98A2B3]"
                                    />
                                    <icon-carbon-chevron-right
                                      v-else
                                      class="shrink-0 text-14px text-[#526074] dark:text-[#98A2B3]"
                                    />
                                    <span class="truncate text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                                      联动标准中心：逻辑模型一键建表
                                    </span>
                                  </div>
                                  <span class="shrink-0 text-11.5px text-[#526074] dark:text-[#98A2B3]">
                                    {{ form.logicalModelId ? '已关联模型' : '可选 · 多方言 DDL' }}
                                  </span>
                                </button>

                                <div
                                  v-if="showModelDdl"
                                  class="border-t border-[#0F172A]/[0.06] p-12px dark:border-white/8"
                                >
                                  <NGrid :cols="3" :x-gap="10" :y-gap="2">
                                    <NFormItemGi :span="2" label="逻辑模型">
                                      <NSelect
                                        v-model:value="form.logicalModelId"
                                        :options="modelOptions"
                                        filterable
                                        clearable
                                        size="small"
                                        placeholder="选择标准逻辑模型（可选）"
                                      />
                                    </NFormItemGi>
                                    <NFormItemGi label="目标 Schema">
                                      <NInput
                                        v-model:value="targetSchemaInput"
                                        size="small"
                                        class="font-mono"
                                        placeholder="public"
                                      />
                                    </NFormItemGi>
                                  </NGrid>
                                  <div class="flex flex-wrap items-center justify-between gap-8px">
                                    <span
                                      class="inline-flex items-center gap-4px text-12px text-[#526074] dark:text-[#98A2B3]"
                                    >
                                      <NCheckbox v-model:checked="includeDualTrack">含双轨数据归一化列</NCheckbox>
                                      <IntTermHelp term="ga201_dual_track" />
                                    </span>
                                    <div class="flex items-center gap-6px">
                                      <NButton
                                        size="tiny"
                                        secondary
                                        :loading="ddlLoading"
                                        @click="handleModelDdl(false, true)"
                                      >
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
                                    </div>
                                  </div>
                                  <pre
                                    v-if="ddlPreview"
                                    class="ts-thin-scroll mt-10px max-h-140px overflow-auto rd-8px bg-[#0F172A] p-10px font-mono text-11.5px text-[#E2E8F0]"
                                    >{{ ddlPreview.ddlSql }}</pre
                                  >
                                </div>
                              </div>
                            </NForm>
                          </div>
                        </section>
                      </div>
                    </section>

                    <!-- ===== STEP ②：字段与加工（统一 Schema 视图：映射 + 公共管理列冲突器 + 大字段转存 + 最终落库预览） ===== -->
                    <section id="ts-step-schema" class="flex flex-col gap-8px" @click="activeWizardStep = 'schema'">
                      <div class="flex flex-wrap items-center justify-between gap-8px px-2px">
                        <div class="flex items-center gap-7px">
                          <span class="ts-step-badge">2</span>
                          <span class="text-13.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">字段与加工</span>
                          <span class="text-12px text-[#64748B] dark:text-[#98A2B3]">
                            统一编排源列映射、可自定义公共管理列与大字段转存，所见即最终落库结构
                          </span>
                        </div>
                        <NButton size="tiny" quaternary type="primary" @click="handleSwitchEditorMode('canvas')">
                          <template #icon><icon-carbon-flow-data class="text-13px" /></template>
                          画布精调多分支算子
                        </NButton>
                      </div>

                      <div class="ts-card flex flex-col">
                        <!-- 4 段统一 Schema 子页签 -->
                        <div class="ts-card-header">
                          <div class="ts-segmented flex-wrap" role="tablist" aria-label="字段与加工视图">
                            <button
                              type="button"
                              role="tab"
                              :aria-selected="schemaSubTab === 'mapping'"
                              class="ts-seg-btn tabular-nums"
                              :class="{ 'is-selected': schemaSubTab === 'mapping' }"
                              @click="schemaSubTab = 'mapping'"
                            >
                              <span>字段映射</span>
                              <span class="ml-4px font-mono text-11px opacity-75">{{ fieldMappings.length }}</span>
                            </button>

                            <button
                              type="button"
                              role="tab"
                              :aria-selected="schemaSubTab === 'pubcol'"
                              class="ts-seg-btn tabular-nums"
                              :class="{ 'is-selected': schemaSubTab === 'pubcol' }"
                              @click="schemaSubTab = 'pubcol'"
                            >
                              <span>公共管理列</span>
                              <span class="ml-4px font-mono text-11px opacity-75">{{ activePublicColCount }}</span>
                              <span
                                v-if="publicColumnResolution.errors.length"
                                class="ml-4px rd-full bg-[#C81E2B]/15 px-5px text-10.5px text-[#C81E2B] font-600 dark:bg-rose-500/25 dark:text-rose-300"
                              >
                                阻断 {{ publicColumnResolution.errors.length }}
                              </span>
                              <span
                                v-else-if="publicColumnResolution.conflictCount > 0"
                                class="ml-4px rd-full bg-[#D97706]/15 px-5px text-10.5px text-[#B45309] font-600 dark:bg-amber-500/25 dark:text-amber-300"
                              >
                                冲突 {{ publicColumnResolution.conflictCount }}
                              </span>
                            </button>

                            <button
                              type="button"
                              role="tab"
                              :aria-selected="schemaSubTab === 'lob'"
                              class="ts-seg-btn tabular-nums"
                              :class="{ 'is-selected': schemaSubTab === 'lob' }"
                              @click="schemaSubTab = 'lob'"
                            >
                              <span>大字段转存</span>
                              <span
                                v-if="lobOffloadForm.enabled"
                                class="ml-4px rd-full bg-[#0F8A43]/14 px-5px text-10.5px text-[#0F8A43] font-600 dark:bg-emerald-500/25 dark:text-emerald-300"
                              >
                                开
                              </span>
                              <span
                                v-else-if="detectedWizardLobFields.length"
                                class="ml-4px rd-full bg-[#D97706]/15 px-5px text-10.5px text-[#B45309] font-600 dark:bg-amber-500/25 dark:text-amber-300"
                              >
                                检出 {{ detectedWizardLobFields.length }}
                              </span>
                            </button>

                            <button
                              type="button"
                              role="tab"
                              :aria-selected="schemaSubTab === 'preview'"
                              class="ts-seg-btn tabular-nums"
                              :class="{ 'is-selected': schemaSubTab === 'preview' }"
                              @click="schemaSubTab = 'preview'"
                            >
                              <span>最终落库预览</span>
                              <span class="ml-4px font-mono text-11px opacity-75">{{ finalTargetColCount }}</span>
                            </button>
                          </div>

                          <!-- 右侧情景动作按钮 -->
                          <div v-if="schemaSubTab === 'mapping'" class="flex flex-wrap items-center gap-6px">
                            <NButton
                              v-if="sourceMode === 'TABLE' && form.sourceTableId"
                              size="tiny"
                              quaternary
                              :loading="loadingCols"
                              :disabled="isAdvancedTopology"
                              @click="handleSourceTableSelect(form.sourceTableId, false)"
                            >
                              <template #icon><icon-carbon-renew class="text-13px" /></template>
                              重新读取源列
                            </NButton>
                            <NButton size="tiny" secondary :disabled="isAdvancedTopology" @click="addFieldRow">
                              <template #icon><icon-carbon-add class="text-13px" /></template>
                              添加映射行
                            </NButton>
                          </div>
                          <div v-else-if="schemaSubTab === 'lob'" class="flex items-center gap-8px">
                            <NButton
                              v-if="detectedWizardLobFields.length && !lobOffloadForm.enabled"
                              size="tiny"
                              type="primary"
                              secondary
                              :disabled="isAdvancedTopology"
                              @click="autoDetectWizardLobFields"
                            >
                              一键开启并勾选
                            </NButton>
                            <NSwitch
                              :value="lobOffloadForm.enabled"
                              size="small"
                              :disabled="isAdvancedTopology"
                              @update:value="handleWizardLobToggle"
                            />
                          </div>
                        </div>

                        <!-- 子页签 1：字段映射与行内变换 -->
                        <div v-if="schemaSubTab === 'mapping'" class="p-14px">
                          <div
                            v-if="!fieldMappings.length"
                            class="rd-8px border border-dashed border-[#0F172A]/[0.12] bg-[#F8FAFC] py-22px text-center text-12.5px text-[#526074] dark:border-white/14 dark:bg-white/[0.02] dark:text-[#98A2B3]"
                          >
                            未配置显式列映射，同步引擎将按源表全列无损透传（SELECT *），并按「公共管理列」规则追加管理列
                          </div>

                          <div
                            v-else
                            class="overflow-hidden rd-8px border border-[#0F172A]/[0.07] dark:border-white/10"
                          >
                            <div
                              class="grid grid-cols-12 items-center gap-10px border-b border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-7px text-12px text-[#526074] font-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-[#98A2B3]"
                            >
                              <span class="col-span-3">源字段名</span>
                              <span class="col-span-2">源类型</span>
                              <span class="col-span-3">目标字段名</span>
                              <span class="col-span-3">行内清洗/转换表达式</span>
                              <span class="col-span-1 text-right">操作</span>
                            </div>
                            <div class="divide-y divide-[#0F172A]/[0.05] dark:divide-white/[0.06]">
                              <div
                                v-for="(row, idx) in fieldMappings"
                                :key="idx"
                                class="ts-mapping-row grid grid-cols-12 items-center gap-10px px-12px py-5px transition-colors hover:bg-[#F8FAFC]/80 dark:hover:bg-white/[0.025]"
                              >
                                <NInput
                                  v-model:value="row.sourceField"
                                  size="small"
                                  class="ts-cell-input col-span-3 font-mono"
                                  placeholder="源字段名"
                                  :disabled="isAdvancedTopology"
                                />
                                <NInput
                                  v-model:value="row.sourceType"
                                  size="small"
                                  class="ts-cell-input ts-cell-type col-span-2 font-mono"
                                  placeholder="VARCHAR"
                                  :disabled="isAdvancedTopology"
                                />
                                <NInput
                                  v-model:value="row.targetField"
                                  size="small"
                                  class="ts-cell-input col-span-3 font-mono"
                                  placeholder="目标字段名"
                                  :disabled="isAdvancedTopology"
                                />
                                <NInput
                                  v-model:value="row.transformExpr"
                                  size="small"
                                  placeholder="选填，如 TRIM(col)"
                                  class="ts-cell-input col-span-3 font-mono"
                                  :disabled="isAdvancedTopology"
                                />
                                <div class="col-span-1 flex justify-end">
                                  <button
                                    type="button"
                                    aria-label="删除映射行"
                                    title="删除此映射行"
                                    :disabled="isAdvancedTopology"
                                    class="inline-flex h-26px w-26px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[#526074] transition-colors disabled:cursor-not-allowed hover:bg-[#FEF2F2] hover:text-[#C81E2B] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#98A2B3] dark:hover:bg-rose-500/18 dark:hover:text-rose-300"
                                    @click="fieldMappings.splice(idx, 1)"
                                  >
                                    <icon-carbon-trash-can class="text-14px" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <!-- 子页签 2：可自定义公共管理列与实时冲突处置器 -->
                        <div v-else-if="schemaSubTab === 'pubcol'" class="p-14px">
                          <PublicColumnsEditor
                            v-model="publicColumnsConfig"
                            :upstream-columns="publicColumnUpstreamNames"
                            :templates="publicColumnTemplates"
                            :disabled="isAdvancedTopology"
                            @templates-changed="reloadPublicColumnTemplates"
                          />
                        </div>

                        <!-- 子页签 3：大字段转存对象存储 -->
                        <div v-else-if="schemaSubTab === 'lob'" class="p-14px">
                          <div
                            v-if="!lobOffloadForm.enabled"
                            class="rd-8px border border-dashed border-[#0F172A]/[0.12] bg-[#F8FAFC] py-22px text-center text-12.5px text-[#526074] dark:border-white/14 dark:bg-white/[0.02] dark:text-[#98A2B3]"
                          >
                            未开启大字段转存对象存储。若源表包含
                            BLOB/CLOB/二进制附件，打开右上角开关即可自动上传至对象存储并按 SHA-256 去重回写链接。
                          </div>
                          <NForm v-else label-placement="top" size="small" :show-feedback="false">
                            <NGrid :cols="2" :x-gap="14" :y-gap="10">
                              <NFormItemGi label="目标对象存储配置">
                                <NSelect
                                  :value="lobOffloadForm.ossConfigId"
                                  :options="ossConfigOptions"
                                  clearable
                                  filterable
                                  :disabled="isAdvancedTopology"
                                  placeholder="选择平台已登记的对象存储（MinIO / S3 / OSS）"
                                  @update:value="handleWizardOssConfigSelect"
                                />
                              </NFormItemGi>
                              <NFormItemGi label="待转存大字段（留空自动识别二进制列）">
                                <div class="w-full flex items-center gap-6px">
                                  <NSelect
                                    v-model:value="lobOffloadForm.fields"
                                    multiple
                                    filterable
                                    tag
                                    clearable
                                    :disabled="isAdvancedTopology"
                                    :options="wizardFieldSelectOptions"
                                    placeholder="勾选或输入 BLOB/CLOB 列名"
                                    class="flex-1"
                                  />
                                  <NButton
                                    size="small"
                                    secondary
                                    :disabled="isAdvancedTopology"
                                    @click="autoDetectWizardLobFields"
                                  >
                                    自动识别
                                  </NButton>
                                </div>
                              </NFormItemGi>
                              <NFormItemGi label="回写数据库链接格式">
                                <NSelect
                                  v-model:value="lobOffloadForm.linkFormat"
                                  :disabled="isAdvancedTopology"
                                  :options="LOB_LINK_FORMAT_OPTIONS"
                                />
                              </NFormItemGi>
                              <NFormItemGi label="对象路径命名与去重策略">
                                <NSelect
                                  v-model:value="lobOffloadForm.keyStrategy"
                                  :disabled="isAdvancedTopology"
                                  :options="LOB_KEY_STRATEGY_OPTIONS"
                                />
                              </NFormItemGi>
                            </NGrid>

                            <div class="mt-10px flex flex-wrap items-center justify-between gap-10px">
                              <div
                                class="flex flex-wrap items-center gap-14px text-12.5px text-[#334155] dark:text-[#CBD5E1]"
                              >
                                <span class="text-12px text-[#64748B] font-600 dark:text-[#94A3B8]">
                                  伴生元数据列：
                                </span>
                                <NCheckbox v-model:checked="lobOffloadForm.emitSizeCol" :disabled="isAdvancedTopology">
                                  文件大小（_size）
                                </NCheckbox>
                                <NCheckbox v-model:checked="lobOffloadForm.emitHashCol" :disabled="isAdvancedTopology">
                                  SHA-256 指纹（_hash）
                                </NCheckbox>
                                <NCheckbox v-model:checked="lobOffloadForm.emitMimeCol" :disabled="isAdvancedTopology">
                                  媒体类型（_mime）
                                </NCheckbox>
                              </div>
                              <NButton size="tiny" quaternary @click="showLobAdvanced = !showLobAdvanced">
                                {{ showLobAdvanced ? '收起高级阈值与流式选项' : '展开高级阈值与流式选项' }}
                              </NButton>
                            </div>

                            <div
                              v-if="showLobAdvanced"
                              class="mt-10px rd-8px border border-[#0F172A]/[0.07] bg-[#F8FAFC] p-12px dark:border-white/10 dark:bg-white/[0.02]"
                            >
                              <NGrid :cols="3" :x-gap="12" :y-gap="10">
                                <NFormItemGi label="目标存储桶（可选覆盖）">
                                  <NInput
                                    v-model:value="lobOffloadForm.bucket"
                                    :disabled="isAdvancedTopology"
                                    placeholder="默认沿用对象存储配置"
                                  />
                                </NFormItemGi>
                                <NFormItemGi label="路径根前缀">
                                  <NInput
                                    v-model:value="lobOffloadForm.prefix"
                                    :disabled="isAdvancedTopology"
                                    placeholder="tianshu-lob"
                                  />
                                </NFormItemGi>
                                <NFormItemGi label="超限处理策略">
                                  <NSelect
                                    v-model:value="lobOffloadForm.oversizePolicy"
                                    :disabled="isAdvancedTopology"
                                    :options="LOB_OVERSIZE_POLICY_OPTIONS"
                                  />
                                </NFormItemGi>
                                <NFormItemGi label="最小转存阈值（字节）">
                                  <NInputNumber
                                    v-model:value="lobOffloadForm.minBytes"
                                    :min="0"
                                    :step="1024"
                                    :disabled="isAdvancedTopology"
                                    class="w-full"
                                  />
                                </NFormItemGi>
                                <NFormItemGi label="单对象上限（字节）">
                                  <NInputNumber
                                    v-model:value="lobOffloadForm.maxBytes"
                                    :min="1024"
                                    :step="1048576"
                                    :disabled="isAdvancedTopology"
                                    class="w-full"
                                  />
                                </NFormItemGi>
                                <NFormItemGi label="实时流未变更大字段保护">
                                  <NSelect
                                    v-model:value="lobOffloadForm.toastUnchangedPolicy"
                                    :disabled="isAdvancedTopology"
                                    :options="LOB_TOAST_POLICY_OPTIONS"
                                  />
                                </NFormItemGi>
                              </NGrid>
                              <div class="mt-8px flex flex-wrap items-center gap-16px">
                                <NCheckbox v-model:checked="lobOffloadForm.compressClob" :disabled="isAdvancedTopology">
                                  CLOB 大文本先 GZIP 压缩
                                </NCheckbox>
                                <NCheckbox v-model:checked="lobOffloadForm.decodeBase64" :disabled="isAdvancedTopology">
                                  Base64 字符串解码后上传
                                </NCheckbox>
                                <NCheckbox
                                  v-model:checked="lobOffloadForm.checkRemoteHead"
                                  :disabled="isAdvancedTopology"
                                >
                                  跨批次远端 HEAD 去重
                                </NCheckbox>
                              </div>
                            </div>
                          </NForm>
                        </div>

                        <!-- 子页签 4：最终落库表统一实时预览 -->
                        <div v-else class="p-14px">
                          <StudioFinalSchemaPreview
                            :field-mappings="fieldMappings"
                            :public-columns="publicColumnsConfig"
                            :lob-offload="lobOffloadForm"
                            :target-table-name="form.targetTableName"
                          />
                        </div>
                      </div>
                    </section>

                    <!-- ===== STEP ③：执行频率与通道 ===== -->
                    <section id="ts-step-schedule" class="flex flex-col gap-8px" @click="activeWizardStep = 'schedule'">
                      <div class="flex items-center justify-between px-2px">
                        <div class="flex items-center gap-7px">
                          <span class="ts-step-badge">3</span>
                          <span class="text-13.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">执行频率与通道</span>
                          <span class="text-12px text-[#64748B] dark:text-[#98A2B3]">
                            选择运行节奏，平台自动对齐批/流通道避免冲突
                          </span>
                        </div>
                        <span class="text-12px text-primary font-500">{{ scheduleShortBadge }}</span>
                      </div>
                      <div class="ts-card p-14px">
                        <StudioScheduleCard
                          :form="form"
                          :zeta-options="zetaOptions"
                          :ds-cluster-options="dsClusterOptions"
                          :cron-preview-times="cronPreviewTimes"
                          :cron-preview-loading="cronPreviewLoading"
                          :has-stream-cron-conflict="hasStreamCronConflict"
                          @preview-cron="handlePreviewCron"
                          @patch="partial => Object.assign(form, partial)"
                        />
                      </div>
                    </section>

                    <!-- ===== STEP ④：质量门禁与治理（默认折叠单行摘要卡，按需展开调优） ===== -->
                    <section
                      id="ts-step-governance"
                      class="flex flex-col gap-8px"
                      @click="activeWizardStep = 'governance'"
                    >
                      <div class="ts-card overflow-hidden">
                        <button
                          type="button"
                          class="w-full flex cursor-pointer flex-wrap items-center justify-between gap-10px border-0 bg-transparent px-16px py-11px text-left transition-colors hover:bg-[#F8FAFC] dark:hover:bg-white/[0.025]"
                          @click="showGovernancePanel = !showGovernancePanel"
                        >
                          <div class="flex flex-wrap items-center gap-8px">
                            <span class="ts-step-badge">4</span>
                            <span class="text-13.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                              质量门禁、并发限流与治理
                            </span>
                            <span class="text-12px text-[#64748B] dark:text-[#98A2B3]">
                              {{ governanceCompactSummary }}
                            </span>
                          </div>
                          <span class="inline-flex items-center gap-4px text-12px text-primary font-500">
                            <span>{{ showGovernancePanel ? '收起高级参数' : '展开调优' }}</span>
                            <icon-carbon-chevron-down v-if="showGovernancePanel" class="text-14px" />
                            <icon-carbon-chevron-right v-else class="text-14px" />
                          </span>
                        </button>

                        <div
                          v-if="showGovernancePanel"
                          class="border-t border-[#0F172A]/[0.06] p-16px dark:border-white/8"
                        >
                          <NForm label-placement="top" size="small" class="ts-studio-form">
                            <NGrid :cols="4" :x-gap="12" :y-gap="4">
                              <NFormItemGi>
                                <template #label>
                                  <IntTermHelp term="parallelism" label="并发并行度" />
                                </template>
                                <NInputNumber v-model:value="form.parallelism" :min="1" :max="64" class="w-full" />
                              </NFormItemGi>
                              <NFormItemGi label="检查点间隔（ms）">
                                <NInputNumber
                                  v-model:value="form.checkpointIntervalMs"
                                  :min="5000"
                                  :step="5000"
                                  class="w-full"
                                />
                              </NFormItemGi>
                              <NFormItemGi label="读取限流（行/秒）">
                                <NInputNumber v-model:value="form.readLimitRps" :min="0" :step="1000" class="w-full" />
                              </NFormItemGi>
                              <NFormItemGi label="最大脏行阈值">
                                <NInputNumber v-model:value="form.dirtyMaxRows" :min="0" :step="100" class="w-full" />
                              </NFormItemGi>
                              <NFormItemGi :span="2">
                                <template #label>
                                  <IntTermHelp term="schema_gate" label="表结构变更门禁" />
                                </template>
                                <NSelect v-model:value="form.schemaGatePolicy" :options="SCHEMA_GATE_OPTIONS" />
                              </NFormItemGi>
                              <NFormItemGi :span="2">
                                <template #label>
                                  <IntTermHelp term="dirty_policy" label="异常脏数据处置" />
                                </template>
                                <NSelect v-model:value="form.dirtyPolicy" :options="DIRTY_POLICY_OPTIONS" />
                              </NFormItemGi>
                              <NFormItemGi :span="2" label="数据资源编码">
                                <NInput
                                  v-model:value="form.resourceCode"
                                  class="font-mono"
                                  placeholder="选填，如 RES_430000_001"
                                />
                              </NFormItemGi>
                              <NFormItemGi :span="2" label="本次版本变更备注">
                                <NInput v-model:value="form.changeRemark" placeholder="记录本次修改意图以便审计追溯" />
                              </NFormItemGi>
                            </NGrid>

                            <div
                              class="mt-6px flex flex-wrap items-center gap-x-20px gap-y-8px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-14px py-10px text-12.5px text-[#0F172A] dark:border-white/10 dark:bg-white/[0.03] dark:text-[#F1F5F9]"
                            >
                              <div class="flex items-center gap-8px">
                                <IntTermHelp term="reconcile_213" label="接入完毕自动对账" />
                                <NSwitch
                                  v-model:value="form.reconcileEnabled"
                                  checked-value="1"
                                  unchecked-value="0"
                                  size="small"
                                />
                              </div>
                              <div class="flex items-center gap-8px">
                                <span>自动回写血缘与安全传播</span>
                                <NSwitch
                                  v-model:value="form.lineageEnabled"
                                  checked-value="1"
                                  unchecked-value="0"
                                  size="small"
                                />
                              </div>
                              <div class="flex items-center gap-8px">
                                <span>文件源自动忽略 .tmp 临时文件</span>
                                <NSwitch v-model:value="form.ignoreTmpFile" size="small" />
                              </div>
                            </div>
                          </NForm>
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              </div>

              <!-- ===== 视图 ②：全幅沉浸式拓扑画布（可折叠停靠算子库 + 缩放控件固定左下角，永不压盖节点） ===== -->
              <div v-else-if="editorMode === 'canvas'" class="h-full flex gap-8px overflow-hidden">
                <!-- 左侧可折叠算子库（顶部内嵌三态切换器，收起即释放 100% 画布宽度） -->
                <div
                  v-if="paletteOpen"
                  class="w-228px flex shrink-0 flex-col overflow-hidden rd-12px border border-[#0F172A]/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
                >
                  <div class="flex flex-col gap-8px border-b border-[#0F172A]/[0.06] p-10px dark:border-white/8">
                    <div class="ts-segmented w-full justify-between" role="tablist" aria-label="编排视图切换">
                      <button
                        v-for="m in [
                          { key: 'form', label: '向导' },
                          { key: 'canvas', label: '画布' },
                          { key: 'code', label: '脚本' }
                        ]"
                        :key="m.key"
                        type="button"
                        role="tab"
                        :aria-selected="editorMode === m.key"
                        class="ts-seg-btn flex-1 justify-center !px-6px"
                        :class="{ 'is-selected': editorMode === m.key }"
                        @click="handleSwitchEditorMode(m.key as any)"
                      >
                        {{ m.label }}
                      </button>
                    </div>
                    <div class="flex items-center justify-between">
                      <span class="text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">同步与治理算子</span>
                      <button
                        type="button"
                        title="收起算子库"
                        aria-label="收起算子库"
                        class="inline-flex h-22px w-22px cursor-pointer items-center justify-center rd-5px border-0 bg-transparent text-[#526074] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:text-[#98A2B3] dark:hover:bg-white/10 dark:hover:text-white"
                        @click="paletteOpen = false"
                      >
                        <icon-carbon-side-panel-close class="text-14px" />
                      </button>
                    </div>
                    <NInput
                      v-model:value="paletteKeyword"
                      size="tiny"
                      round
                      clearable
                      placeholder="搜索算子（Doris / 公共列 / 门禁）"
                    >
                      <template #prefix>
                        <icon-carbon-search class="text-12px text-[#526074]" />
                      </template>
                    </NInput>
                  </div>

                  <div class="ts-thin-scroll flex-1 overflow-y-auto p-8px">
                    <div v-for="group in filteredPaletteGroups" :key="group.key" class="mb-12px last:mb-0">
                      <div class="mb-5px px-4px text-11.5px text-[#526074] font-600 dark:text-[#98A2B3]">
                        {{ formatPaletteGroupTitle(group.title) }}
                      </div>
                      <div class="flex flex-col gap-4px">
                        <div
                          v-for="op in group.items"
                          :key="op.type"
                          draggable="true"
                          class="group cursor-grab rd-8px border border-[#0F172A]/[0.07] bg-white px-9px py-7px transition-all active:cursor-grabbing hover:border-[#2563EB]/45 hover:bg-[#EFF6FF]/50 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-blue-400/45 dark:hover:bg-blue-500/10"
                          @dragstart="onPaletteDragStart($event, op)"
                          @click="addOperatorToCanvas(op)"
                        >
                          <div class="flex items-center justify-between gap-6px">
                            <span class="truncate text-12.5px text-[#0F172A] font-500 dark:text-[#F1F5F9]">
                              {{ op.label }}
                            </span>
                            <icon-carbon-add
                              class="shrink-0 text-14px text-[#2563EB] opacity-0 transition-opacity group-hover:opacity-100 dark:text-blue-400"
                            />
                          </div>
                          <div class="mt-2px line-clamp-2 text-11.5px text-[#526074] leading-snug dark:text-[#98A2B3]">
                            {{ op.desc }}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- 中央全高画布 -->
                <div
                  class="relative min-w-0 flex-1 overflow-hidden rd-12px border border-[#0F172A]/[0.08] bg-[#F8FAFC] dark:border-white/10 dark:bg-[#0D1117]"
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
                    <Background pattern-color="#CBD5E1" :gap="20" />
                    <Controls position="bottom-left" />
                    <MiniMap position="bottom-right" pannable zoomable />
                  </VueFlow>

                  <!-- 画布收起算子库时左上角浮窗（模式切换 + 展开算子库） -->
                  <div v-if="!paletteOpen" class="absolute left-10px top-10px z-10 flex items-center gap-6px">
                    <div class="ts-segmented shadow-xs backdrop-blur-sm" role="tablist" aria-label="编排视图切换">
                      <button
                        v-for="m in [
                          { key: 'form', label: '向导' },
                          { key: 'canvas', label: '画布' },
                          { key: 'code', label: '脚本' }
                        ]"
                        :key="m.key"
                        type="button"
                        role="tab"
                        :aria-selected="editorMode === m.key"
                        class="ts-seg-btn"
                        :class="{ 'is-selected': editorMode === m.key }"
                        @click="handleSwitchEditorMode(m.key as any)"
                      >
                        {{ m.label }}
                      </button>
                    </div>
                    <button
                      type="button"
                      class="inline-flex h-28px cursor-pointer items-center gap-5px rd-8px border border-[#0F172A]/[0.09] bg-white/92 px-9px text-12px text-[#0F172A] font-500 shadow-xs backdrop-blur-sm transition-colors hover:border-primary/40 hover:text-primary dark:border-white/12 dark:bg-[#161922]/92 dark:text-[#F1F5F9]"
                      @click="paletteOpen = true"
                    >
                      <icon-carbon-side-panel-open class="text-14px" />
                      <span>算子库</span>
                    </button>
                  </div>

                  <!-- 画布右上角悬浮工具（自动排版 + 属性/推演抽屉 + 操作说明） -->
                  <div class="absolute right-10px top-10px z-10 flex items-center gap-6px">
                    <button
                      type="button"
                      class="inline-flex h-28px cursor-pointer items-center gap-5px rd-8px border border-[#0F172A]/[0.09] bg-white/92 px-9px text-12px text-[#526074] font-500 shadow-xs backdrop-blur-sm transition-colors hover:text-[#0F172A] dark:border-white/12 dark:bg-[#161922]/92 dark:text-[#98A2B3] dark:hover:text-white"
                      @click="autoLayout"
                    >
                      <icon-carbon-magic-wand class="text-13px" />
                      <span>自动排版</span>
                    </button>
                    <button
                      type="button"
                      class="inline-flex h-28px cursor-pointer items-center gap-5px rd-8px border border-[#0F172A]/[0.09] bg-white/92 px-9px text-12px text-[#526074] font-500 shadow-xs backdrop-blur-sm transition-colors hover:text-primary dark:border-white/12 dark:bg-[#161922]/92 dark:text-[#98A2B3] dark:hover:text-sky-300"
                      @click="toggleRightDrawer(selectedNode ? 'node' : 'schema')"
                    >
                      <icon-carbon-settings class="text-13px" />
                      <span>{{ rightDrawer ? '收起检视器' : '节点与诊断' }}</span>
                    </button>
                    <NPopover v-model:show="showCanvasHints" trigger="click" placement="bottom-end">
                      <template #trigger>
                        <button
                          type="button"
                          aria-label="查看画布操作说明"
                          class="inline-flex h-28px w-28px cursor-pointer items-center justify-center rd-8px border border-[#0F172A]/[0.09] bg-white/92 text-[#526074] shadow-xs backdrop-blur-sm transition-colors hover:text-[#0F172A] dark:border-white/12 dark:bg-[#161922]/92 dark:text-[#98A2B3] dark:hover:text-white"
                        >
                          <icon-carbon-information class="text-14px" />
                        </button>
                      </template>
                      <div
                        class="max-w-260px flex flex-col gap-5px text-12px text-[#526074] leading-relaxed dark:text-[#98A2B3]"
                      >
                        <div class="text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">拓扑画布快捷操作</div>
                        <div>· 点击或拖拽左侧算子卡即可加入画布</div>
                        <div>· 点击节点弹出右侧检视器精调算子属性</div>
                        <div>· 拖拽节点左右圆点连线，点击连线可确认移除</div>
                        <div>· 红色虚线代表异常脏数据隔离旁路</div>
                      </div>
                    </NPopover>
                  </div>
                </div>
              </div>

              <!-- ===== 视图 ③：一体化暗色 IDE 作业脚本视图 ===== -->
              <div v-else class="h-full flex flex-col gap-8px overflow-hidden">
                <div class="flex shrink-0 flex-wrap items-center justify-between gap-8px px-2px">
                  <div class="flex flex-wrap items-center gap-8px">
                    <div class="ts-segmented" role="tablist" aria-label="编排视图切换">
                      <button
                        v-for="m in [
                          { key: 'form', label: '向导' },
                          { key: 'canvas', label: '画布' },
                          { key: 'code', label: '脚本' }
                        ]"
                        :key="m.key"
                        type="button"
                        role="tab"
                        :aria-selected="editorMode === m.key"
                        class="ts-seg-btn"
                        :class="{ 'is-selected': editorMode === m.key }"
                        @click="handleSwitchEditorMode(m.key as any)"
                      >
                        {{ m.label }}
                      </button>
                    </div>
                    <div class="ts-segmented" role="radiogroup" aria-label="脚本分栏视图">
                      <button
                        type="button"
                        class="ts-seg-btn"
                        :class="{ 'is-selected': codeSplitMode === 'split' }"
                        @click="codeSplitMode = 'split'"
                      >
                        双栏对照
                      </button>
                      <button
                        type="button"
                        class="ts-seg-btn"
                        :class="{ 'is-selected': codeSplitMode === 'hocon' }"
                        @click="codeSplitMode = 'hocon'"
                      >
                        仅看作业脚本
                      </button>
                      <button
                        type="button"
                        class="ts-seg-btn"
                        :class="{ 'is-selected': codeSplitMode === 'ds' }"
                        @click="codeSplitMode = 'ds'"
                      >
                        仅看调度配置
                      </button>
                    </div>
                  </div>
                  <div class="flex items-center gap-8px">
                    <NButton size="tiny" quaternary :loading="compiling" @click="runPreviewCompile(false, false)">
                      <template #icon><icon-carbon-renew class="text-13px" /></template>
                      重新编译
                    </NButton>
                    <NButton size="tiny" quaternary @click="codeWrap = !codeWrap">
                      <template #icon><icon-carbon-text-wrap class="text-13px" /></template>
                      {{ codeWrap ? '关闭自动换行' : '开启自动换行' }}
                    </NButton>
                  </div>
                </div>

                <div
                  class="grid min-h-0 flex-1 gap-12px overflow-hidden"
                  :class="codeSplitMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'"
                >
                  <!-- 同步作业脚本（一体暗色 IDE 面板） -->
                  <div
                    v-if="codeSplitMode === 'split' || codeSplitMode === 'hocon'"
                    class="flex flex-col overflow-hidden rd-12px border border-slate-700/70 bg-[#0F172A] shadow-sm"
                  >
                    <div
                      class="flex items-center justify-between gap-8px border-b border-white/10 bg-[#1E293B] px-14px py-8px"
                    >
                      <div class="flex flex-wrap items-center gap-8px">
                        <icon-carbon-code class="text-15px text-sky-300" />
                        <span class="text-13px text-slate-100 font-600">同步作业脚本</span>
                        <span class="rd-full bg-white/10 px-7px py-1px font-mono text-11px text-slate-300 tabular-nums">
                          {{ hoconLineCount }} 行
                        </span>
                        <span
                          class="inline-flex items-center gap-4px rd-full bg-emerald-500/18 px-7px py-1px text-11px text-emerald-300 font-500"
                        >
                          <icon-carbon-security class="text-11.5px" />
                          国密 SM4 已脱敏
                        </span>
                      </div>
                      <NButton
                        size="tiny"
                        quaternary
                        class="!text-slate-200 hover:!bg-white/10"
                        @click="copyText(compileResult?.hocon || '', '同步作业脚本')"
                      >
                        <template #icon><icon-carbon-copy class="text-13px" /></template>
                        复制脚本
                      </NButton>
                    </div>
                    <div class="ts-code-block ts-thin-scroll flex-1 overflow-auto bg-[#0F172A] p-14px text-[#E2E8F0]">
                      <NCode :code="hoconCodeText" :hljs="hljs" language="ini" :word-wrap="codeWrap" />
                    </div>
                  </div>

                  <!-- 调度编排配置 -->
                  <div
                    v-if="codeSplitMode === 'split' || codeSplitMode === 'ds'"
                    class="flex flex-col overflow-hidden rd-12px border border-slate-700/70 bg-[#0F172A] shadow-sm"
                  >
                    <div
                      class="flex items-center justify-between gap-8px border-b border-white/10 bg-[#1E293B] px-14px py-8px"
                    >
                      <div class="flex items-center gap-8px">
                        <icon-carbon-document-tasks class="text-15px text-amber-300" />
                        <span class="text-13px text-slate-100 font-600">调度编排配置</span>
                        <span class="rd-full bg-white/10 px-7px py-1px font-mono text-11px text-slate-300 tabular-nums">
                          {{ dsJsonLineCount }} 行
                        </span>
                      </div>
                      <NButton
                        size="tiny"
                        quaternary
                        class="!text-slate-200 hover:!bg-white/10"
                        @click="
                          copyText(
                            compileResult?.dsPayload ? JSON.stringify(compileResult.dsPayload, null, 2) : '',
                            '调度编排配置'
                          )
                        "
                      >
                        <template #icon><icon-carbon-copy class="text-13px" /></template>
                        复制 JSON
                      </NButton>
                    </div>
                    <div class="ts-code-block ts-thin-scroll flex-1 overflow-auto bg-[#0F172A] p-14px text-[#E2E8F0]">
                      <NCode :code="dsJsonCodeText" :hljs="hljs" language="json" :word-wrap="codeWrap" />
                    </div>
                  </div>
                </div>
              </div>
            </NSpin>
          </div>

          <!-- 窄屏(<1440px) 检视器浮层遮罩：点击空白即收起，永不挤压表单与画布 -->
          <div
            v-if="rightDrawer && isOverlayInspector"
            class="absolute inset-0 z-20 rd-12px bg-[#0F172A]/20 backdrop-blur-[1px]"
            @click="rightDrawer = null"
          />

          <!-- 右侧按需滑出式检视器面板（仅点击节点或诊断时出现，绝无常驻 52px 空条占宽） -->
          <aside
            v-if="rightDrawer"
            class="ts-inspector-pane w-368px flex shrink-0 flex-col overflow-hidden rd-12px border border-[#0F172A]/[0.09] bg-white dark:border-white/12 dark:bg-[#161922]"
            :class="
              isOverlayInspector
                ? 'absolute bottom-0 right-0 top-0 z-30 shadow-[0_12px_32px_rgba(15,23,42,0.18)]'
                : 'shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
            "
          >
            <div
              class="flex shrink-0 items-center justify-between gap-6px border-b border-[#0F172A]/[0.06] px-10px py-8px dark:border-white/8"
            >
              <div class="ts-segmented" role="tablist" aria-label="检视器切换">
                <button
                  v-for="rail in rightRailItems"
                  :key="rail.key"
                  type="button"
                  role="tab"
                  :aria-selected="rightDrawer === rail.key"
                  class="ts-seg-btn !px-8px !text-12px"
                  :class="{ 'is-selected': rightDrawer === rail.key }"
                  @click="rightDrawer = rail.key"
                >
                  {{ rail.label }}
                </button>
              </div>
              <button
                type="button"
                aria-label="收起检视器"
                title="收起检视器"
                class="inline-flex h-24px w-24px shrink-0 cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[#526074] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#98A2B3] dark:hover:bg-white/10 dark:hover:text-white"
                @click="rightDrawer = null"
              >
                <icon-carbon-close class="text-15px" />
              </button>
            </div>

            <div class="ts-thin-scroll flex-1 overflow-y-auto p-14px">
              <!-- Drawer 1: 算子节点属性 -->
              <template v-if="rightDrawer === 'node'">
                <div v-if="selectedNode" class="flex flex-col gap-10px">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-6px">
                      <NTag size="tiny" type="info" :bordered="false">{{ getOperatorLabel(selectedNode.type) }}</NTag>
                      <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">
                        {{ selectedNode.id }}
                      </span>
                    </div>
                    <NButton size="tiny" type="error" quaternary @click="removeSelectedNode">
                      <template #icon><icon-carbon-trash-can class="text-13px" /></template>
                      删除节点
                    </NButton>
                  </div>

                  <NForm label-placement="top" size="small" class="ts-studio-form">
                    <NFormItem label="节点显示名称">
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
                      <NFormItem label="物理表全限定名">
                        <NInput
                          v-model:value="selectedNode.config.tableName"
                          class="font-mono"
                          placeholder="如 public.table_name"
                        />
                      </NFormItem>

                      <template v-if="selectedNode.type === 'Jdbc'">
                        <NGrid :cols="2" :x-gap="10">
                          <NFormItemGi>
                            <template #label>
                              <IntTermHelp term="partition_parallel" label="分片列" />
                            </template>
                            <NInput v-model:value="selectedNode.config.partitionColumn" placeholder="选填" />
                          </NFormItemGi>
                          <NFormItemGi label="分片并行数">
                            <NInputNumber v-model:value="selectedNode.config.partitionNum" :min="0" class="w-full" />
                          </NFormItemGi>
                          <NFormItemGi label="分片行数">
                            <NInputNumber v-model:value="selectedNode.config.splitSize" :min="500" class="w-full" />
                          </NFormItemGi>
                          <NFormItemGi label="拉取批大小">
                            <NInputNumber v-model:value="selectedNode.config.fetchSize" :min="100" class="w-full" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem label="WHERE 过滤条件">
                          <NInput
                            v-model:value="selectedNode.config.whereCondition"
                            class="font-mono"
                            placeholder="选填（不含 WHERE）"
                          />
                        </NFormItem>
                      </template>

                      <template v-if="selectedNode.type === 'DorisSource'">
                        <NFormItem label="读取字段清单">
                          <NInput v-model:value="selectedNode.config.readFields" placeholder="逗号分隔，留空读取全列" />
                        </NFormItem>
                        <NFormItem label="源表过滤条件">
                          <NInput
                            v-model:value="selectedNode.config.queryFilter"
                            class="font-mono"
                            placeholder="选填过滤条件"
                          />
                        </NFormItem>
                      </template>

                      <template v-if="selectedNode.type === 'CDC'">
                        <NGrid :cols="2" :x-gap="10">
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
                        <NFormItem label="监听库名列表">
                          <NInput
                            v-model:value="selectedNode.config.databaseNames"
                            placeholder="逗号分隔，留空自动解析"
                          />
                        </NFormItem>
                        <NFormItem label="监听 Schema 列表">
                          <NInput v-model:value="selectedNode.config.schemaNames" placeholder="PG/Oracle Schema" />
                        </NFormItem>
                      </template>

                      <template v-if="selectedNode.type === 'JdbcSink'">
                        <NGrid :cols="2" :x-gap="10">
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
                        <div
                          class="mb-10px flex items-center justify-between rd-8px bg-[#F8FAFC] px-10px py-8px dark:bg-white/[0.03]"
                        >
                          <span class="text-12px text-[#0F172A] dark:text-[#F1F5F9]">
                            <IntTermHelp term="two_pc" label="两阶段提交（精确一次）" />
                          </span>
                          <NSwitch v-model:value="selectedNode.config.enable2pc" size="small" />
                        </div>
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
                          <IntTermHelp term="virtual_table" label="关联虚拟表" />
                        </template>
                        <NSelect
                          v-model:value="selectedNode.config.vtableId"
                          :options="virtualTableOptions"
                          filterable
                          clearable
                          placeholder="选中自动带出连接属性"
                          @update:value="handleNodeVtableSelect"
                        />
                      </NFormItem>
                      <template v-if="selectedNode.type === 'Kafka' || selectedNode.type === 'KafkaSink'">
                        <NFormItem label="消息主题（Topic）">
                          <NInput v-model:value="selectedNode.config.topic" />
                        </NFormItem>
                        <NGrid :cols="2" :x-gap="10">
                          <NFormItemGi label="数据格式">
                            <NSelect v-model:value="selectedNode.config.format" :options="FORMAT_TYPE_OPTIONS" />
                          </NFormItemGi>
                          <NFormItemGi v-if="selectedNode.type === 'Kafka'" label="消费组">
                            <NInput v-model:value="selectedNode.config.consumerGroup" />
                          </NFormItemGi>
                          <NFormItemGi v-else label="投递语义">
                            <NSelect
                              v-model:value="selectedNode.config.semantics"
                              :options="[
                                { label: '精确一次', value: 'EXACTLY_ONCE' },
                                { label: '至少一次', value: 'AT_LEAST_ONCE' }
                              ]"
                            />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem v-if="selectedNode.type === 'KafkaSink'" label="事务前缀">
                          <NInput v-model:value="selectedNode.config.transaction_prefix" placeholder="tianshu_tx_" />
                        </NFormItem>
                      </template>

                      <template
                        v-if="['SftpFile', 'FtpFile', 'SftpFileSink', 'FtpFileSink'].includes(selectedNode.type)"
                      >
                        <NFormItem label="远程目录路径">
                          <NInput v-model:value="selectedNode.config.path" class="font-mono" />
                        </NFormItem>
                        <NGrid :cols="2" :x-gap="10">
                          <NFormItemGi label="文件格式">
                            <NSelect v-model:value="selectedNode.config.fileFormat" :options="FORMAT_TYPE_OPTIONS" />
                          </NFormItemGi>
                          <NFormItemGi label="列分隔符">
                            <NInput v-model:value="selectedNode.config.fieldDelimiter" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem v-if="['SftpFile', 'FtpFile'].includes(selectedNode.type)" label="文件过滤正则">
                          <NInput
                            v-model:value="selectedNode.config.fileFilterPattern"
                            placeholder="默认忽略 .tmp 未写完文件"
                          />
                        </NFormItem>
                      </template>

                      <template v-if="['Http', 'HttpSink'].includes(selectedNode.type)">
                        <NFormItem label="接口地址（URL）">
                          <NInput v-model:value="selectedNode.config.url" />
                        </NFormItem>
                        <NGrid v-if="selectedNode.type === 'Http'" :cols="2" :x-gap="10">
                          <NFormItemGi label="请求方法">
                            <NSelect
                              v-model:value="selectedNode.config.method"
                              :options="[
                                { label: 'GET', value: 'GET' },
                                { label: 'POST', value: 'POST' }
                              ]"
                            />
                          </NFormItemGi>
                          <NFormItemGi label="轮询间隔（ms）">
                            <NInputNumber v-model:value="selectedNode.config.pollIntervalMs" :min="0" class="w-full" />
                          </NFormItemGi>
                        </NGrid>
                        <NFormItem v-if="selectedNode.type === 'Http'" label="响应数据根路径">
                          <NInput
                            v-model:value="selectedNode.config.contentField"
                            class="font-mono"
                            placeholder="如 $.data.records"
                          />
                        </NFormItem>
                        <NFormItem v-if="selectedNode.type === 'HttpSink'" label="失败重试次数">
                          <NInputNumber v-model:value="selectedNode.config.retry" :min="0" :max="10" class="w-full" />
                        </NFormItem>
                      </template>
                    </template>

                    <!-- OpenSearch / NebulaGraph -->
                    <template v-if="selectedNode.type === 'OpenSearch'">
                      <NFormItem label="集群节点地址">
                        <NInput v-model:value="selectedNode.config.hosts" placeholder="http://localhost:9200" />
                      </NFormItem>
                      <NFormItem label="目标索引名"><NInput v-model:value="selectedNode.config.index" /></NFormItem>
                      <NFormItem label="文档主键列">
                        <NInput v-model:value="selectedNode.config.primaryKeys" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'NebulaGraph'">
                      <NFormItem label="图服务地址">
                        <NInput v-model:value="selectedNode.config.graphAddress" placeholder="127.0.0.1:9669" />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi label="图空间">
                          <NInput v-model:value="selectedNode.config.spaceName" />
                        </NFormItemGi>
                        <NFormItemGi label="图元素类型">
                          <NSelect
                            v-model:value="selectedNode.config.dataType"
                            :options="[
                              { label: '顶点', value: 'VERTEX' },
                              { label: '边关系', value: 'EDGE' }
                            ]"
                          />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem label="顶点 / 边名称">
                        <NInput v-model:value="selectedNode.config.tagName" />
                      </NFormItem>
                    </template>

                    <!-- 字段映射 / 复制 -->
                    <template v-if="selectedNode.type === 'FieldMapper' || selectedNode.type === 'Copy'">
                      <div class="mb-6px text-12px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                        {{
                          selectedNode.type === 'FieldMapper'
                            ? '字段改名映射（源列 → 目标列）'
                            : '字段复制（新列名 ← 源列）'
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
                          <template #icon><icon-carbon-add class="text-13px" /></template>
                        </NButton>
                      </div>
                      <div
                        v-for="(val, key) in (selectedNode.type === 'FieldMapper'
                          ? selectedNode.config.field_mapper
                          : selectedNode.config.fields) || {}"
                        :key="String(key)"
                        class="mb-4px flex items-center justify-between rd-6px bg-[#F8FAFC] px-8px py-4px font-mono text-11.5px dark:bg-white/[0.03]"
                      >
                        <span>{{ key }} → {{ val }}</span>
                        <button
                          type="button"
                          aria-label="删除映射项"
                          class="inline-flex h-20px w-20px cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-[#526074] hover:text-[#C81E2B]"
                          @click="
                            removeMapEntry(selectedNode.type === 'FieldMapper' ? 'field_mapper' : 'fields', String(key))
                          "
                        >
                          <icon-carbon-trash-can class="text-12px" />
                        </button>
                      </div>
                    </template>

                    <!-- Filter / Replace / Split / RegexExtract / JsonPath / TableRename / TableMerge -->
                    <template v-if="selectedNode.type === 'Filter'">
                      <NFormItem label="仅保留字段清单">
                        <NDynamicTags v-model:value="selectedNode.config.include_fields" />
                      </NFormItem>
                      <NFormItem label="排除字段清单">
                        <NDynamicTags v-model:value="selectedNode.config.exclude_fields" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'Replace'">
                      <NFormItem label="目标字段">
                        <NInput v-model:value="selectedNode.config.replace_field" />
                      </NFormItem>
                      <NFormItem label="匹配内容或正则">
                        <NInput v-model:value="selectedNode.config.pattern" />
                      </NFormItem>
                      <NFormItem label="替换为"><NInput v-model:value="selectedNode.config.replacement" /></NFormItem>
                      <div
                        class="mb-10px flex items-center justify-between rd-8px bg-[#F8FAFC] px-10px py-7px dark:bg-white/[0.03]"
                      >
                        <span class="text-12px">启用正则表达式匹配</span>
                        <NSwitch v-model:value="selectedNode.config.is_regex" size="small" />
                      </div>
                    </template>

                    <template v-if="selectedNode.type === 'Split'">
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi label="待拆分字段">
                          <NInput v-model:value="selectedNode.config.split_field" />
                        </NFormItemGi>
                        <NFormItemGi label="分隔符">
                          <NInput v-model:value="selectedNode.config.separator" />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem label="拆分输出字段列表">
                        <NDynamicTags v-model:value="selectedNode.config.output_fields" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'RegexExtract'">
                      <NFormItem label="源文本字段">
                        <NInput v-model:value="selectedNode.config.source_field" />
                      </NFormItem>
                      <NFormItem label="捕获组正则">
                        <NInput v-model:value="selectedNode.config.regex_pattern" class="font-mono" />
                      </NFormItem>
                      <NFormItem label="输出字段列表">
                        <NDynamicTags v-model:value="selectedNode.config.output_fields" />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'JsonPath'">
                      <div class="mb-6px flex items-center justify-between">
                        <span class="text-12px text-[#0F172A] font-600 dark:text-[#F1F5F9]">JSON 路径抽取列</span>
                        <NButton size="tiny" secondary @click="addJsonPathColumn">
                          <template #icon><icon-carbon-add class="text-12px" /></template>
                          添加列
                        </NButton>
                      </div>
                      <div
                        v-for="(c, idx) in selectedNode.config.columns || []"
                        :key="idx"
                        class="mb-6px rd-8px border border-[#0F172A]/[0.07] bg-[#F8FAFC] p-8px dark:border-white/10 dark:bg-white/[0.03]"
                      >
                        <div class="mb-5px flex gap-5px">
                          <NInput v-model:value="c.src_field" size="tiny" placeholder="源列" />
                          <NInput v-model:value="c.path" size="tiny" class="font-mono" placeholder="$.a.b" />
                        </div>
                        <div class="flex items-center gap-5px">
                          <NInput v-model:value="c.dest_field" size="tiny" placeholder="目标列" />
                          <NInput v-model:value="c.dest_type" size="tiny" placeholder="string" class="w-84px" />
                          <button
                            type="button"
                            aria-label="删除抽取列"
                            class="inline-flex h-22px w-22px shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-[#526074] hover:text-[#C81E2B]"
                            @click="selectedNode.config.columns.splice(Number(idx), 1)"
                          >
                            <icon-carbon-trash-can class="text-13px" />
                          </button>
                        </div>
                      </div>
                    </template>

                    <template v-if="selectedNode.type === 'TableRename'">
                      <NFormItem label="表名大小写转换">
                        <NSelect
                          v-model:value="selectedNode.config.convert_case"
                          :options="[
                            { label: '全部转小写', value: 'LOWER' },
                            { label: '全部转大写', value: 'UPPER' },
                            { label: '保持原样', value: 'NONE' }
                          ]"
                        />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="10">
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
                        <NInput v-model:value="selectedNode.config.target_table" class="font-mono" />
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
                      <NFormItem label="标准代码集">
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
                            { label: '保留原值', value: 'KEEP_RAW' },
                            { label: '置为空值', value: 'NULL' },
                            { label: '标记未落标异常', value: 'MARK_DIRTY' }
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
                            { label: '日期时间标准化', value: 'DATETIME_STD' }
                          ]"
                        />
                      </NFormItem>
                      <NFormItem label="双轨衍生列名">
                        <NInput v-model:value="selectedNode.config.normColumn" />
                      </NFormItem>
                      <NFormItem label="关联标准数据元">
                        <NSelect
                          v-model:value="selectedNode.config.deId"
                          :options="dataElementOptions"
                          filterable
                          clearable
                          placeholder="选填，自动复用标准清洗链"
                        />
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'PublicColumns' || selectedNode.type === 'GaPublic240'">
                      <div class="mb-8px text-12px text-[#526074] font-600 dark:text-[#98A2B3]">
                        <IntTermHelp term="ga240_cols" label="公共管理列（自定义模板与同名冲突处置）" />
                      </div>
                      <PublicColumnsEditor
                        v-model="selectedNodePublicColumnsConfig"
                        :upstream-columns="selectedNodeUpstreamNames"
                        :templates="publicColumnTemplates"
                        :compact="true"
                        @templates-changed="reloadPublicColumnTemplates"
                      />
                    </template>

                    <template v-if="selectedNode.type === 'LobToOss'">
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="lob_to_oss" label="目标对象存储配置" />
                        </template>
                        <NSelect
                          :value="selectedNode.config.ossConfigId"
                          :options="ossConfigOptions"
                          clearable
                          filterable
                          placeholder="选择已登记对象存储（MinIO / S3 / OSS）"
                          @update:value="handleNodeOssConfigSelect"
                        />
                      </NFormItem>
                      <NFormItem label="待转存大字段（留空自动识别二进制列）">
                        <div class="w-full flex items-center gap-6px">
                          <NSelect
                            v-model:value="selectedNode.config.fields"
                            multiple
                            filterable
                            tag
                            clearable
                            :options="selectedLobUpstreamFieldOptions"
                            placeholder="勾选或输入 BLOB/CLOB 列名"
                            class="flex-1"
                          />
                          <NButton size="small" secondary @click="autoDetectNodeLobFields">自动识别</NButton>
                        </div>
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi label="存储桶（可选覆盖）">
                          <NInput v-model:value="selectedNode.config.bucket" placeholder="沿用对象存储默认桶" />
                        </NFormItemGi>
                        <NFormItemGi label="对象路径前缀">
                          <NInput v-model:value="selectedNode.config.prefix" placeholder="tianshu-lob" />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem label="回写数据库链接格式">
                        <NSelect v-model:value="selectedNode.config.linkFormat" :options="LOB_LINK_FORMAT_OPTIONS" />
                      </NFormItem>
                      <NFormItem label="对象 Key 命名与去重策略">
                        <NSelect v-model:value="selectedNode.config.keyStrategy" :options="LOB_KEY_STRATEGY_OPTIONS" />
                      </NFormItem>
                      <NFormItem v-if="selectedNode.config.keyStrategy === 'PK_BASED'" label="主键列名（留空自动提取）">
                        <NInput v-model:value="selectedNode.config.pkField" placeholder="如 id" />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi label="最小转存阈值（字节）">
                          <NInputNumber
                            v-model:value="selectedNode.config.minBytes"
                            :min="0"
                            :step="1024"
                            class="w-full"
                          />
                        </NFormItemGi>
                        <NFormItemGi label="单对象上限（字节）">
                          <NInputNumber
                            v-model:value="selectedNode.config.maxBytes"
                            :min="1024"
                            :step="1048576"
                            class="w-full"
                          />
                        </NFormItemGi>
                      </NGrid>
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi label="超限处理策略">
                          <NSelect
                            v-model:value="selectedNode.config.oversizePolicy"
                            :options="LOB_OVERSIZE_POLICY_OPTIONS"
                          />
                        </NFormItemGi>
                        <NFormItemGi label="行内并发上传线程">
                          <NInputNumber
                            v-model:value="selectedNode.config.uploadThreads"
                            :min="1"
                            :max="16"
                            class="w-full"
                          />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem label="实时流未变更大字段保护">
                        <NSelect
                          v-model:value="selectedNode.config.toastUnchangedPolicy"
                          :options="LOB_TOAST_POLICY_OPTIONS"
                        />
                      </NFormItem>
                      <NFormItem label="伴生元数据与处理选项">
                        <div class="flex flex-col gap-6px">
                          <div class="flex flex-wrap gap-10px">
                            <NCheckbox v-model:checked="selectedNode.config.emitSizeCol">文件大小 (_size)</NCheckbox>
                            <NCheckbox v-model:checked="selectedNode.config.emitHashCol">内容指纹 (_hash)</NCheckbox>
                            <NCheckbox v-model:checked="selectedNode.config.emitMimeCol">媒体类型 (_mime)</NCheckbox>
                          </div>
                          <div class="flex flex-wrap gap-10px">
                            <NCheckbox v-model:checked="selectedNode.config.compressClob">CLOB GZIP 压缩</NCheckbox>
                            <NCheckbox v-model:checked="selectedNode.config.decodeBase64">Base64 解码上传</NCheckbox>
                            <NCheckbox v-model:checked="selectedNode.config.checkRemoteHead">远端 HEAD 去重</NCheckbox>
                          </div>
                        </div>
                      </NFormItem>
                    </template>

                    <template v-if="selectedNode.type === 'FieldEncrypt'">
                      <NFormItem label="加解密字段列表">
                        <NDynamicTags v-model:value="selectedNode.config.fields" />
                      </NFormItem>
                      <NGrid :cols="2" :x-gap="10">
                        <NFormItemGi label="加密算法">
                          <NSelect
                            v-model:value="selectedNode.config.algorithm"
                            :options="[
                              { label: '国密 SM4_CBC', value: 'SM4_CBC' },
                              { label: 'AES_GCM', value: 'AES_GCM' }
                            ]"
                          />
                        </NFormItemGi>
                        <NFormItemGi label="处理方向">
                          <NSelect
                            v-model:value="selectedNode.config.mode"
                            :options="[
                              { label: '加密', value: 'encrypt' },
                              { label: '解密', value: 'decrypt' }
                            ]"
                          />
                        </NFormItemGi>
                      </NGrid>
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="config_shade" label="加密密钥" />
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
                      <NFormItem label="拦截变更操作类型">
                        <NSelect
                          v-model:value="selectedNode.config.exclude_kinds"
                          multiple
                          :options="[
                            { label: '物理删除（防删除留痕）', value: 'DELETE' },
                            { label: '更新前镜像', value: 'UPDATE_BEFORE' },
                            { label: '更新后镜像', value: 'UPDATE_AFTER' },
                            { label: '新增写入', value: 'INSERT' }
                          ]"
                        />
                      </NFormItem>
                    </template>

                    <template v-if="['Sql', 'Calcite'].includes(selectedNode.type)">
                      <NFormItem label="清洗转换 SQL">
                        <NInput v-model:value="selectedNode.config.query" type="textarea" :rows="5" class="font-mono" />
                      </NFormItem>
                      <NFormItem v-if="selectedNode.type === 'Calcite'" label="脱敏输出字段标记">
                        <NDynamicTags v-model:value="selectedNode.config.mask_fields" />
                      </NFormItem>
                    </template>

                    <!-- DataValidator 质量规则参数 -->
                    <template v-if="selectedNode.type === 'DataValidator'">
                      <NFormItem>
                        <template #label>
                          <IntTermHelp term="dirty_policy" label="异常脏数据处置" />
                        </template>
                        <NSelect
                          v-model:value="selectedNode.config.row_error_handle_way"
                          :options="DIRTY_POLICY_OPTIONS"
                        />
                      </NFormItem>
                      <NFormItem label="问题隔离表名">
                        <NInput v-model:value="selectedNode.config.error_table" class="font-mono" />
                      </NFormItem>
                      <div class="mb-6px flex items-center justify-between">
                        <span class="text-12px text-[#0F172A] font-600 dark:text-[#F1F5F9]">字段质量校验规则</span>
                        <NButton size="tiny" secondary @click="addValidatorRule">
                          <template #icon><icon-carbon-add class="text-12px" /></template>
                          添加规则
                        </NButton>
                      </div>
                      <div
                        v-for="(rule, idx) in selectedNode.config.field_rules || []"
                        :key="idx"
                        class="mb-8px flex flex-col gap-6px rd-8px border border-[#0F172A]/[0.07] bg-[#F8FAFC] p-8px dark:border-white/10 dark:bg-white/[0.03]"
                      >
                        <div class="flex items-center gap-6px">
                          <NInput
                            v-model:value="rule.field_name"
                            size="tiny"
                            placeholder="字段名"
                            class="w-108px font-mono"
                          />
                          <NSelect
                            v-model:value="rule.rule_type"
                            size="tiny"
                            :options="[
                              { label: '非空校验', value: 'NOT_NULL' },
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
                          <button
                            type="button"
                            aria-label="删除质量规则"
                            class="inline-flex h-22px w-22px shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-[#526074] hover:text-[#C81E2B]"
                            @click="selectedNode.config.field_rules.splice(Number(idx), 1)"
                          >
                            <icon-carbon-trash-can class="text-13px" />
                          </button>
                        </div>
                        <NInput
                          v-if="rule.rule_type === 'REGEX'"
                          v-model:value="rule.pattern"
                          size="tiny"
                          class="font-mono"
                          placeholder="正则表达式，如 ^[A-Z0-9]+$"
                        />
                        <div v-if="rule.rule_type === 'RANGE'" class="flex gap-6px">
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
                          placeholder="允许枚举值（逗号分隔），如 1,2,9"
                        />
                        <div v-if="rule.rule_type === 'LENGTH'" class="flex gap-6px">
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

                  <!-- 可折叠高级引擎扩展参数 -->
                  <div
                    class="rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] dark:border-white/10 dark:bg-white/[0.025]"
                  >
                    <div class="flex items-center justify-between gap-6px px-10px py-8px">
                      <button
                        type="button"
                        class="flex flex-1 cursor-pointer items-center gap-5px border-0 bg-transparent p-0 text-left text-12px text-[#0F172A] font-600 dark:text-[#F1F5F9]"
                        @click="showOptionRules = !showOptionRules"
                      >
                        <icon-carbon-chevron-down v-if="showOptionRules" class="text-13px text-[#526074]" />
                        <icon-carbon-chevron-right v-else class="text-13px text-[#526074]" />
                        <span>高级引擎扩展参数</span>
                      </button>
                      <NButton
                        size="tiny"
                        quaternary
                        type="primary"
                        :loading="optionRulesLoading"
                        @click="loadZetaOptionRulesForSelectedNode"
                      >
                        探测参数
                      </NButton>
                    </div>
                    <div
                      v-if="showOptionRules"
                      class="border-t border-[#0F172A]/[0.06] px-10px py-8px dark:border-white/8"
                    >
                      <div v-if="!dynamicOptionRules.length" class="text-11.5px text-[#526074] dark:text-[#98A2B3]">
                        点击右上角「探测参数」按当前算子自动加载计算集群支持的可选参数。
                      </div>
                      <div v-else class="flex flex-col gap-8px">
                        <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">
                          参数来源：{{ dynamicOptionSource }}
                        </div>
                        <div v-for="opt in dynamicOptionRules" :key="opt.key" class="flex flex-col gap-3px">
                          <div class="flex items-center justify-between text-11.5px">
                            <span class="font-mono text-[#0F172A] font-600 dark:text-[#F1F5F9]">{{ opt.key }}</span>
                            <span class="text-11px text-[#526074] dark:text-[#98A2B3]">
                              {{ opt.type }}{{ opt.required ? ' *' : '' }}
                            </span>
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
                  </div>

                  <NButton size="small" type="primary" secondary block @click="runPreviewCompile(false)">
                    <template #icon><icon-carbon-renew class="text-13px" /></template>
                    刷新字段推演与脚本编译
                  </NButton>

                  <!-- 单节点脚本片段实时预览 -->
                  <div
                    v-if="selectedNodeSnippet"
                    class="mt-2px overflow-hidden rd-8px border border-slate-700/70 bg-[#0F172A]"
                  >
                    <div class="flex items-center justify-between border-b border-white/10 bg-[#1E293B] px-10px py-5px">
                      <span class="text-11.5px text-slate-200 font-600">当前节点脚本片段</span>
                      <NButton
                        size="tiny"
                        quaternary
                        class="!text-slate-300 hover:!bg-white/10"
                        @click="copyText(selectedNodeSnippet, '节点作业脚本')"
                      >
                        <template #icon><icon-carbon-copy class="text-12px" /></template>
                        复制
                      </NButton>
                    </div>
                    <pre
                      class="ts-thin-scroll m-0 max-h-180px overflow-auto p-10px font-mono text-11.5px text-emerald-300 leading-5"
                      >{{ selectedNodeSnippet }}</pre
                    >
                  </div>
                </div>
                <NEmpty v-else size="small" description="在拓扑画布中点击任意算子节点查看并编辑属性" />
              </template>

              <!-- Drawer 2: 调度与通道 -->
              <template v-else-if="rightDrawer === 'schedule'">
                <NAlert v-if="hasStreamCronConflict" type="error" size="small" class="mb-10px">
                  防呆提醒：实时流/整库多表模式不可同时配置定时表达式，请改用实时常驻引擎或清空定时表达式。
                </NAlert>
                <NForm label-placement="top" size="small" class="ts-studio-form">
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
                        { label: '一次性临时接入（禁止配置定时）', value: 'ONCE' }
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
                        class="font-mono"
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
                  <div v-if="cronPreviewTimes.length" class="mb-12px flex flex-wrap gap-4px">
                    <NTag v-for="t in cronPreviewTimes" :key="t" size="tiny" type="info" :bordered="false">
                      {{ t }}
                    </NTag>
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
                <NForm label-placement="top" size="small" class="ts-studio-form">
                  <NGrid :cols="2" :x-gap="10">
                    <NFormItemGi>
                      <template #label>
                        <IntTermHelp term="parallelism" label="并发并行度" />
                      </template>
                      <NInputNumber v-model:value="form.parallelism" :min="1" :max="64" class="w-full" />
                    </NFormItemGi>
                    <NFormItemGi label="检查点间隔（ms）">
                      <NInputNumber v-model:value="form.checkpointIntervalMs" :min="5000" :step="5000" class="w-full" />
                    </NFormItemGi>
                    <NFormItemGi label="读取限流（行/秒）">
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
                    <NInput v-model:value="form.resourceCode" class="font-mono" placeholder="选填，如 RES_430000_001" />
                  </NFormItem>
                  <div
                    class="flex flex-col gap-9px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] p-10px dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div class="flex items-center justify-between text-12.5px text-[#0F172A] dark:text-[#F1F5F9]">
                      <IntTermHelp term="reconcile_213" label="接入完毕自动触发数据对账" />
                      <NSwitch
                        v-model:value="form.reconcileEnabled"
                        checked-value="1"
                        unchecked-value="0"
                        size="small"
                      />
                    </div>
                    <div class="flex items-center justify-between text-12.5px text-[#0F172A] dark:text-[#F1F5F9]">
                      <span>自动回写血缘与安全传播扫描</span>
                      <NSwitch v-model:value="form.lineageEnabled" checked-value="1" unchecked-value="0" size="small" />
                    </div>
                    <div class="flex items-center justify-between text-12.5px text-[#0F172A] dark:text-[#F1F5F9]">
                      <span>文件源自动忽略 .tmp 临时文件</span>
                      <NSwitch v-model:value="form.ignoreTmpFile" size="small" />
                    </div>
                  </div>
                  <NFormItem label="本次版本变更备注" class="mt-12px">
                    <NInput v-model:value="form.changeRemark" placeholder="记录本次修改意图以便审计追溯" />
                  </NFormItem>
                </NForm>
              </template>

              <!-- Drawer 4: 字段结构推演与诊断 -->
              <template v-else>
                <div v-if="compileResult" class="flex flex-col gap-10px">
                  <div class="flex flex-wrap items-center justify-between gap-6px">
                    <NTag :type="compileResult.validation.valid ? 'success' : 'error'" size="small" :bordered="false">
                      {{ compileResult.validation.valid ? '拓扑与脚本校验通过' : '存在阻塞校验错误' }}
                    </NTag>
                    <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">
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
                      <span class="text-12px text-[#526074]">
                        上游输入列 ({{ selectedNodeSchema.inputColumns.length }})
                      </span>
                    </NDivider>
                    <div v-if="selectedNodeSchema.inputColumns?.length" class="flex flex-col gap-4px">
                      <div
                        v-for="col in selectedNodeSchema.inputColumns"
                        :key="`in_${col.name}`"
                        class="flex items-center justify-between rd-6px bg-[#F8FAFC] px-8px py-4px text-12px dark:bg-white/[0.03]"
                      >
                        <span class="font-mono text-[#0F172A] dark:text-[#F1F5F9]">{{ col.name }}</span>
                        <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">{{ col.type }}</span>
                      </div>
                    </div>

                    <NDivider title-placement="left" class="!my-6px">
                      <span class="text-12px text-[#526074]">
                        节点「{{ selectedNodeSchema.label }}」合规输出 ({{ selectedNodeSchema.outputColumns.length }})
                      </span>
                    </NDivider>
                    <div class="flex flex-col gap-4px">
                      <div
                        v-for="col in selectedNodeSchema.outputColumns"
                        :key="col.name"
                        class="flex items-center justify-between gap-6px rd-6px bg-[#F8FAFC] px-8px py-5px text-12px dark:bg-white/[0.03]"
                      >
                        <span class="truncate font-mono text-[#0F172A] font-500 dark:text-[#F1F5F9]">
                          {{ col.name }}
                        </span>
                        <div class="flex shrink-0 items-center gap-5px">
                          <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">{{ col.type }}</span>
                          <NTag size="tiny" :bordered="false" :type="originTagColor(col.originTag)">
                            {{ originTagLabel(col.originTag) }}
                          </NTag>
                        </div>
                      </div>
                    </div>

                    <template v-if="selectedNodeSchema.errorOutputColumns?.length">
                      <NDivider title-placement="left" class="!my-6px">
                        <span class="text-12px text-[#C81E2B]">
                          异常脏数据旁路 ({{ selectedNodeSchema.errorOutputColumns.length }} 列)
                        </span>
                      </NDivider>
                      <div class="flex flex-col gap-4px">
                        <div
                          v-for="col in selectedNodeSchema.errorOutputColumns"
                          :key="`err_${col.name}`"
                          class="flex items-center justify-between gap-6px rd-6px border border-[#C81E2B]/20 bg-[#FEF2F2]/70 px-8px py-5px text-12px dark:border-rose-500/25 dark:bg-rose-500/10"
                        >
                          <span class="truncate font-mono text-[#C81E2B] font-600 dark:text-rose-300">
                            {{ col.name }}
                          </span>
                          <div class="flex shrink-0 items-center gap-5px">
                            <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">{{ col.type }}</span>
                            <NTag size="tiny" :bordered="false" type="error">{{ originTagLabel(col.originTag) }}</NTag>
                          </div>
                        </div>
                      </div>
                    </template>
                  </template>
                </div>
                <NEmpty v-else size="small" description="点击顶栏「校验编译」查看动态字段推演与诊断结论" />
              </template>
            </div>
          </aside>
        </div>
      </template>

      <!-- ==================== Tab 2: 本任务运行实例与实时日志 ==================== -->
      <StudioRunsPanel v-else-if="activeTab === 'runs'" ref="runsRef" :job-id="form.jobId" />

      <!-- ==================== Tab 3: 本任务数据对账账单 ==================== -->
      <StudioReconcilePanel v-else-if="activeTab === 'reconcile'" ref="reconcileRef" :job-id="form.jobId" />

      <!-- ==================== Tab 4: 本任务增量水位与版本回滚 ==================== -->
      <StudioVersionsPanel
        v-else
        ref="versionsRef"
        :job-id="form.jobId"
        :sync-type="form.syncType"
        @rolled-back="form.jobId && loadExistingJob(form.jobId)"
      />
    </div>

    <!-- 政法标准场景模板弹窗（附链路微缩流程条） -->
    <NModal
      v-model:show="tplModalShow"
      preset="card"
      title="载入政法标准场景模板到工作台"
      style="width: min(760px, 94vw)"
    >
      <div class="grid grid-cols-1 gap-12px sm:grid-cols-2">
        <div
          v-for="tpl in templates"
          :key="tpl.templateCode"
          class="flex flex-col justify-between gap-10px rd-10px border border-[#0F172A]/[0.08] bg-white p-14px transition-all hover:border-[#2563EB]/45 hover:shadow-[0_4px_12px_rgba(37,99,235,0.08)] dark:border-white/10 dark:bg-[#161922]"
        >
          <div>
            <div class="flex items-center justify-between gap-8px">
              <span class="text-13.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">{{ tpl.name }}</span>
              <NTag size="tiny" type="info" :bordered="false">{{ JOB_MODE_LABEL[tpl.jobMode] || tpl.jobMode }}</NTag>
            </div>
            <p class="mt-5px text-12px text-[#526074] leading-relaxed dark:text-[#98A2B3]">{{ tpl.desc }}</p>
            <div
              v-if="getTemplatePipelineSteps(tpl).length"
              class="mt-8px flex flex-wrap items-center gap-4px rd-7px bg-[#F8FAFC] px-8px py-6px dark:bg-white/[0.03]"
            >
              <template v-for="(step, idx) in getTemplatePipelineSteps(tpl)" :key="`${tpl.templateCode}_${idx}`">
                <span
                  class="rd-4px bg-white px-6px py-1.5px text-11px text-[#0F172A] font-500 shadow-[0_0_0_1px_rgba(15,23,42,0.07)] dark:bg-white/10 dark:text-[#F1F5F9]"
                >
                  {{ step }}
                </span>
                <icon-carbon-arrow-right
                  v-if="idx < getTemplatePipelineSteps(tpl).length - 1"
                  class="text-11px text-[#526074] dark:text-[#98A2B3]"
                />
              </template>
            </div>
          </div>
          <div class="flex justify-end">
            <NButton size="small" type="primary" secondary @click="loadTemplateIntoStudio(tpl)">
              <template #icon><icon-carbon-flow-data class="text-13px" /></template>
              载入并切换画布
            </NButton>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 发布确认弹窗（增加上线前核对摘要卡 + 保留 D-35 持久错误反馈） -->
    <NModal
      :show="publishModalShow"
      preset="card"
      title="发布当前同步任务上线"
      style="width: min(490px, 92vw)"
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

      <!-- 上线前核对摘要 -->
      <div
        class="mb-12px flex flex-col gap-6px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] p-12px text-12px dark:border-white/10 dark:bg-white/[0.03]"
      >
        <div class="flex items-center justify-between gap-8px">
          <span class="text-[#526074] dark:text-[#98A2B3]">发布版本</span>
          <span class="font-mono text-[#0F172A] font-600 dark:text-[#F1F5F9]">
            V{{ form.draftVersion }} 草稿 → 线上生效版
          </span>
        </div>
        <div class="flex items-center justify-between gap-8px">
          <span class="text-[#526074] dark:text-[#98A2B3]">数据链路</span>
          <span class="max-w-300px truncate font-mono text-[#0F172A] dark:text-[#F1F5F9]">
            {{ sourcePipelineText }} → {{ targetPipelineText }}
          </span>
        </div>
        <div class="flex items-center justify-between gap-8px">
          <span class="text-[#526074] dark:text-[#98A2B3]">调度与通道</span>
          <span class="text-[#0F172A] dark:text-[#F1F5F9]">{{ scheduleSummaryLabel }}</span>
        </div>
      </div>

      <div class="flex flex-col gap-8px">
        <div
          class="flex items-center justify-between gap-12px rd-9px border border-[#0F172A]/[0.07] px-12px py-10px dark:border-white/10"
        >
          <div>
            <div class="text-13px text-[#0F172A] font-500 dark:text-[#F1F5F9]">同步到定时调度引擎</div>
            <div class="mt-2px text-11.5px text-[#526074] dark:text-[#98A2B3]">
              将当前拓扑注册至调度编排集群以托管周期执行
            </div>
          </div>
          <NSwitch v-model:value="publishOpts.syncToDolphin" :disabled="!form.submitChannel.startsWith('DOLPHIN')" />
        </div>

        <div
          class="flex items-center justify-between gap-12px rd-9px border border-[#0F172A]/[0.07] px-12px py-10px dark:border-white/10"
        >
          <div>
            <div class="text-13px text-[#0F172A] font-500 dark:text-[#F1F5F9]">
              <IntTermHelp term="cron" label="立即上线定时调度" />
            </div>
            <div class="mt-2px text-11.5px text-[#526074] dark:text-[#98A2B3]">
              {{ form.cronExpr ? `上线后将按「${form.cronExpr}」自动周期调度` : '未配置定时表达式，仅作人工触发补数' }}
            </div>
          </div>
          <NSwitch
            v-model:value="publishOpts.onlineSchedule"
            :disabled="!publishOpts.syncToDolphin || !form.cronExpr"
          />
        </div>
      </div>

      <template #footer>
        <NSpace justify="end">
          <NButton :disabled="publishing" @click="handlePublishModalToggle(false)">取消</NButton>
          <NButton type="primary" :loading="publishing" :disabled="publishing" @click="confirmPublish">
            <template #icon><icon-carbon-rocket class="text-14px" /></template>
            保存并发布上线
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 试运行前后样本对比抽屉（4 格摘要卡 + 变更列过滤 + 中文拦截原因） -->
    <NDrawer v-model:show="dryRunDrawerShow" width="min(980px, 92vw)">
      <NDrawerContent title="试运行样本对比（内存演练 · 零目标库写入）" closable>
        <template v-if="dryRunResult">
          <!-- 4 格摘要 KPI 条 -->
          <div class="mb-12px grid grid-cols-2 gap-10px sm:grid-cols-4">
            <div
              class="rd-10px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-9px dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">抽样来源</div>
              <div class="mt-4px flex items-center gap-6px">
                <NTag
                  size="tiny"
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
                        ? '真实源表空表'
                        : '演练模拟样本'
                  }}
                </NTag>
                <span class="font-mono text-13px text-[#0F172A] font-600 tabular-nums dark:text-[#F1F5F9]">
                  {{ dryRunResult.beforeRows.length }} 行
                </span>
              </div>
            </div>
            <div
              class="rd-10px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-9px dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">合规输出</div>
              <div
                class="mt-3px font-mono text-18px text-[#047857] font-600 leading-none tabular-nums dark:text-emerald-400"
              >
                {{ dryRunResult.afterRows.length }}
                <span class="text-12px text-[#526074] font-400">行</span>
              </div>
            </div>
            <div
              class="rd-10px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-9px dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">异常脏行拦截</div>
              <div
                class="mt-3px font-mono text-18px font-600 leading-none tabular-nums"
                :class="
                  dryRunResult.dirtyRows.length > 0
                    ? 'text-[#C81E2B] dark:text-rose-400'
                    : 'text-[#0F172A] dark:text-[#F1F5F9]'
                "
              >
                {{ dryRunResult.dirtyRows.length }}
                <span class="text-12px text-[#526074] font-400">行</span>
              </div>
            </div>
            <div
              class="rd-10px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-9px dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">演练耗时</div>
              <div
                class="mt-3px font-mono text-18px text-[#0F172A] font-600 leading-none tabular-nums dark:text-[#F1F5F9]"
              >
                {{ dryRunResult.elapsedMs }}
                <span class="text-12px text-[#526074] font-400">ms</span>
              </div>
            </div>
          </div>

          <div class="mb-10px text-12.5px text-[#526074] dark:text-[#98A2B3]">
            {{ dryRunResult.summary }}
          </div>

          <NAlert
            v-if="dryRunResult.publicColumnErrors?.length"
            type="error"
            class="mb-10px"
            title="公共管理列同名阻断冲突"
          >
            <div v-for="err in dryRunResult.publicColumnErrors" :key="err" class="text-12px">{{ err }}</div>
          </NAlert>

          <NAlert
            v-if="dryRunResult.publicColumnWarnings?.length"
            type="warning"
            class="mb-10px"
            title="公共管理列同名冲突已按策略自动化解"
          >
            <div v-for="w in dryRunResult.publicColumnWarnings" :key="w" class="text-12px">{{ w }}</div>
          </NAlert>

          <NAlert
            v-if="dryRunResult.fallbackReason"
            type="warning"
            class="mb-12px"
            title="已自动回退演练模拟样本（真实源库抽样未命中）"
          >
            {{ dryRunResult.fallbackReason }}
          </NAlert>

          <NTabs type="line" size="small">
            <template #suffix>
              <NCheckbox v-model:checked="dryRunDiffOnly" size="small">仅看新增/变化列</NCheckbox>
            </template>
            <NTabPane name="after" :tab="`转换后合规输出 (${dryRunResult.afterRows.length} 行)`">
              <NDataTable
                size="small"
                :columns="
                  filteredDryRunAfterColumns.map(col => ({
                    title: col,
                    key: col,
                    minWidth: 120,
                    ellipsis: { tooltip: true }
                  }))
                "
                :data="dryRunResult.afterRows"
                :scroll-x="Math.max(760, filteredDryRunAfterColumns.length * 130)"
                :max-height="460"
              />
            </NTabPane>
            <NTabPane name="dirty" :tab="`异常脏数据拦截 (${dryRunResult.dirtyRows.length} 行)`">
              <NEmpty
                v-if="!dryRunResult.dirtyRows.length"
                description="本次抽样无违反数据质量规则的异常脏行"
                class="py-36px"
              />
              <NDataTable
                v-else
                size="small"
                :columns="[
                  { title: '拦截原因', key: '_error_reason', minWidth: 210, ellipsis: { tooltip: true } },
                  ...dryRunResult.beforeColumns.map(col => ({
                    title: col,
                    key: col,
                    minWidth: 115,
                    ellipsis: { tooltip: true }
                  }))
                ]"
                :data="dryRunResult.dirtyRows"
                :scroll-x="Math.max(760, (dryRunResult.beforeColumns.length + 1) * 125)"
                :max-height="460"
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
                :max-height="460"
              />
            </NTabPane>
          </NTabs>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
/* 1. 表单主区容器查询：根据实际可用宽度决定 1 列或 2 列，杜绝挤压截断 */
.ts-studio-form-container {
  container-type: inline-size;
}

.ts-endpoints-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}

@container (min-width: 900px) {
  .ts-endpoints-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 2. 统一卡片与分层微描边（对齐同步任务列表页 Apple HIG 视觉语言） */
.ts-card {
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}

.ts-studio-shell.is-dark .ts-card {
  border-color: rgba(255, 255, 255, 0.09);
  background-color: #161922;
}

.ts-card-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 16px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
}

.ts-studio-shell.is-dark .ts-card-header {
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

/* 3. 上置表单紧凑排版与统一标签色 */
.ts-studio-form :deep(.n-form-item-label) {
  padding-bottom: 4px !important;
  font-size: 12px !important;
  font-weight: 500;
  color: #526074;
  line-height: 1.35;
}

.ts-studio-shell.is-dark .ts-studio-form :deep(.n-form-item-label) {
  color: #98a2b3;
}

.ts-studio-form :deep(.n-form-item-feedback-wrapper) {
  min-height: 12px;
}

/* 4. 统一 Segmented Control（与 jobs/index.vue 同款 Apple 质感） */
.ts-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 28px;
  border-radius: 8px;
  background-color: #eef2f6;
}

.ts-studio-shell.is-dark .ts-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.ts-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 11px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #526074;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.ts-studio-shell.is-dark .ts-seg-btn {
  color: #b0bac9;
}

.ts-seg-btn:hover:not(.is-selected):not(:disabled) {
  color: #0f172a;
}

.ts-studio-shell.is-dark .ts-seg-btn:hover:not(.is-selected):not(:disabled) {
  color: #f8fafc;
}

.ts-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.09),
    0 0 0 0.5px rgba(15, 23, 42, 0.05);
}

.ts-studio-shell.is-dark .ts-seg-btn.is-selected {
  background-color: #2b303c;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.ts-seg-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* 5. 字段映射无框聚焦态单元格（常态安静，悬停/聚焦显轻盈边框） */
.ts-cell-input :deep(.n-input-wrapper) {
  padding-left: 8px;
  padding-right: 8px;
}

.ts-cell-input :deep(.n-input__border) {
  border-color: transparent !important;
  transition: border-color 0.15s ease;
}

.ts-cell-input :deep(.n-input) {
  background-color: transparent !important;
}

.ts-mapping-row:hover .ts-cell-input :deep(.n-input__border) {
  border-color: rgba(15, 23, 42, 0.12) !important;
}

.ts-studio-shell.is-dark .ts-mapping-row:hover .ts-cell-input :deep(.n-input__border) {
  border-color: rgba(255, 255, 255, 0.14) !important;
}

.ts-cell-input:focus-within :deep(.n-input) {
  background-color: #ffffff !important;
}

.ts-studio-shell.is-dark .ts-cell-input:focus-within :deep(.n-input) {
  background-color: #1e2330 !important;
}

.ts-cell-type :deep(.n-input__input-el) {
  color: #526074;
  font-size: 12px;
}

.ts-studio-shell.is-dark .ts-cell-type :deep(.n-input__input-el) {
  color: #98a2b3;
}

/* 6. 极细柔和自定义滚动条 */
.ts-thin-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}

.ts-thin-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.ts-thin-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background-color: rgba(100, 116, 139, 0.28);
}

.ts-thin-scroll::-webkit-scrollbar-thumb:hover {
  background-color: rgba(100, 116, 139, 0.48);
}

/* 7. 高亮代码语法色（注释对比度 6.96:1，达标 WCAG AA） */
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
  color: #94a3b8;
  font-style: italic;
}

.ts-inspector-pane {
  animation: ts-fade-in 0.16s cubic-bezier(0.2, 0, 0, 1);
}

/* 8. 左侧专注导轨步骤按钮与序号徽章 */
.ts-step-nav-btn {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  padding: 8px 9px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: #475569;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}

.ts-step-nav-btn:hover {
  background-color: #f8fafc;
  color: #0f172a;
}

.ts-step-nav-btn.is-active {
  border-color: rgba(37, 99, 235, 0.25);
  background-color: rgba(37, 99, 235, 0.07);
  color: #1d4ed8;
}

.ts-studio-shell.is-dark .ts-step-nav-btn {
  color: #98a2b3;
}

.ts-studio-shell.is-dark .ts-step-nav-btn:hover {
  background-color: rgba(255, 255, 255, 0.05);
  color: #f8fafc;
}

.ts-studio-shell.is-dark .ts-step-nav-btn.is-active {
  border-color: rgba(96, 165, 250, 0.35);
  background-color: rgba(59, 130, 246, 0.16);
  color: #93c5fd;
}

.ts-step-num,
.ts-step-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border-radius: 999px;
  background-color: #eef2f6;
  color: #475569;
  font-size: 11px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.ts-step-nav-btn.is-active .ts-step-num,
.ts-step-badge {
  background-color: rgba(37, 99, 235, 0.12);
  color: #2563eb;
}

.ts-studio-shell.is-dark .ts-step-num {
  background-color: rgba(255, 255, 255, 0.09);
  color: #cbd5e1;
}

.ts-studio-shell.is-dark .ts-step-nav-btn.is-active .ts-step-num,
.ts-studio-shell.is-dark .ts-step-badge {
  background-color: rgba(59, 130, 246, 0.24);
  color: #93c5fd;
}

/* 9. 修复 VueFlow 深色模式下 Controls 与 MiniMap 亮白底色泛白问题 */
.ts-studio-shell.is-dark :deep(.vue-flow__controls) {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}

.ts-studio-shell.is-dark :deep(.vue-flow__controls-button) {
  background-color: #161922;
  border-bottom-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
  fill: #cbd5e1;
}

.ts-studio-shell.is-dark :deep(.vue-flow__controls-button:hover) {
  background-color: #222736;
  color: #ffffff;
  fill: #ffffff;
}

.ts-studio-shell.is-dark :deep(.vue-flow__minimap) {
  background-color: #161922;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
}

.ts-studio-shell.is-dark :deep(.vue-flow__minimap-mask) {
  fill: rgba(15, 18, 24, 0.68);
}

.ts-studio-shell.is-dark :deep(.vue-flow__minimap-node) {
  fill: #334155;
  stroke: #64748b;
}

@keyframes ts-fade-in {
  from {
    opacity: 0;
    transform: translateX(8px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ts-inspector-pane {
    animation: none;
  }
}
</style>
