<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import {
  fetchAutoMapFusionBranch,
  fetchCheckFusionCompliance,
  fetchCompileFusionSql,
  fetchDryRunFusion,
  fetchGetFusionDetail,
  fetchGetProcTasks,
  fetchListFusionTables,
  fetchListProcDorisDatabases,
  fetchRunFusionTaskNow,
  fetchSaveFusionDraft
} from '@/service/api/processing';
import { fetchGetDatasourceList } from '@/service/api/metadata/datasource';
import { formatAcquireMode, formatRunStatus, formatSensitivityLevel } from '../utils/proc-copy';
import '../styles/processing-studio.css';
import FusionHeaderBar from './modules/fusion-header-bar.vue';
import FusionCanvasToolbar from './modules/fusion-canvas-toolbar.vue';
import FusionMatrixGrid from './modules/fusion-matrix-grid.vue';
import FusionTargetFieldPickerDrawer from './modules/target-field-picker-drawer.vue';
import FusionBranchJoinDrawer from './modules/branch-join-drawer.vue';
import FusionCellMappingModal from './modules/cell-mapping-modal.vue';
import FusionPreviewDrawer from './modules/fusion-preview-drawer.vue';
import FusionDdlPublishDrawer from './modules/fusion-ddl-publish-drawer.vue';
import FusionDagCanvas from './modules/fusion-dag-canvas.vue';
import FusionScheduleDrawer from './modules/fusion-schedule-drawer.vue';
import ThemeElementDiscoveryDrawer from './modules/theme-element-discovery-drawer.vue';

defineOptions({ name: 'ProcessingFusionDesignerPage' });

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
let prevSiderCollapse: boolean | null = null;
const canAdd = computed(() => hasAuth('processing:task:add'));
const canEdit = computed(() => hasAuth('processing:task:edit'));
const canSave = computed(() => hasAuth(['processing:task:add', 'processing:task:edit']));
const canDryRun = computed(() => hasAuth(['processing:task:edit', 'processing:task:run']));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const canRun = computed(() => hasAuth('processing:task:run'));

const loading = ref(false);
const saving = ref(false);
const runningNow = ref(false);
const autoMappingBranchCode = ref<string | null>(null);
const dryRunningBranchCode = ref<string | null>(null);

const fusionTaskOptions = ref<Array<{ label: string; value: string }>>([]);
const availableTables = ref<Api.Processing.FusionSelectableTable[]>([]);
const warehouseDatasources = ref<Api.Metadata.Datasource[]>([]);
const targetDatabases = ref<string[]>([]);

const task = ref<Api.Processing.ProcTask>(createEmptyFusionTask());
const targetColumns = ref<Api.Processing.ProcTaskColumn[]>([]);
const branches = ref<Api.Processing.ProcFusionBranch[]>([]);
const cells = ref<Api.Processing.ProcFusionCell[]>([]);
const ddlCfg = ref<Api.Processing.ProcTaskTargetDdl>(createEmptyDdl());
const compliance = ref<Api.Processing.FusionCompliance | null>(null);

const filterMode = ref<'ALL' | 'UNMAPPED' | 'WARN'>('ALL');
const studioViewMode = ref<'DAG' | 'MATRIX' | 'LIST'>('MATRIX');
const discoveryDrawerShow = ref(false);
const listSearchKeyword = ref('');

// 抽屉与弹窗状态
const fieldPickerShow = ref(false);
const fieldPickerTab = ref<'table' | 'model' | 'element'>('table');

const addBranchModalShow = ref(false);
const addBranchTableId = ref<string | null>(null);
const addBranchName = ref('');
const addBranchAutoMap = ref(true);

const branchDrawerShow = ref(false);
const branchDrawerTab = ref<'join' | 'where' | 'basic'>('join');
const activeBranchForDrawer = ref<Api.Processing.ProcFusionBranch | null>(null);

const cellModalShow = ref(false);
const activeCellTargetCol = ref<Api.Processing.ProcTaskColumn | null>(null);
const activeCellBranch = ref<Api.Processing.ProcFusionBranch | null>(null);
const activeCellObj = ref<Api.Processing.ProcFusionCell | null>(null);

const previewDrawerShow = ref(false);
const previewDrawerTab = ref<'dryrun' | 'sql'>('dryrun');
const dryRunResult = ref<Api.Processing.DryRunResult | null>(null);
const compiledSql = ref<Api.Processing.CompiledSqlResult | null>(null);
const loadingDryRun = ref(false);
const loadingSql = ref(false);

const ddlPublishDrawerShow = ref(false);
const ddlPublishTab = ref<'ddl' | 'publish'>('ddl');
const scheduleDrawerShow = ref(false);
const ddlReady = computed(() => ddlCfg.value.executeStatus === 'SUCCESS' || ddlCfg.value.executeStatus === 'ALTERED');

const targetMetaModalShow = ref(false);
const complianceModalShow = ref(false);

const typePresets = [
  { label: 'VARCHAR(18)', value: 'VARCHAR(18)' },
  { label: 'VARCHAR(32)', value: 'VARCHAR(32)' },
  { label: 'VARCHAR(64)', value: 'VARCHAR(64)' },
  { label: 'VARCHAR(90)', value: 'VARCHAR(90)' },
  { label: 'VARCHAR(128)', value: 'VARCHAR(128)' },
  { label: 'VARCHAR(255)', value: 'VARCHAR(255)' },
  { label: 'VARCHAR(500)', value: 'VARCHAR(500)' },
  { label: 'STRING', value: 'STRING' },
  { label: 'INT', value: 'INT' },
  { label: 'BIGINT', value: 'BIGINT' },
  { label: 'DECIMAL(18, 2)', value: 'DECIMAL(18, 2)' },
  { label: 'DATE', value: 'DATE' },
  { label: 'DATETIME', value: 'DATETIME' }
];

const sensitivityOptions = [
  { label: '极高敏感 (01级)', value: '01' },
  { label: '高度敏感 (02级)', value: '02' },
  { label: '中度敏感 (03级)', value: '03' },
  { label: '低度敏感 (04级)', value: '04' }
];

const acquireModeOptions = [
  { label: '侦控采集', value: '01' },
  { label: '管控采集', value: '02' },
  { label: '管理采集', value: '03' },
  { label: '公开采集', value: '04' }
];

const writeModeOptions = [
  { label: '按分区覆盖写入', value: 'PARTITION_OVERWRITE' },
  { label: '全量覆盖重刷', value: 'FULL_OVERWRITE' },
  { label: '增量水位追加写入', value: 'INCREMENTAL_APPEND' }
];

const sixPublicCols = [
  { name: 'zjlid', comment: '主记录标识（唯一主键）', type: 'VARCHAR(64)', expr: '实体/分支哈希主键' },
  { name: 'sjlyxtfldm', comment: '来源系统分类代码', type: 'VARCHAR(32)', expr: '自动回填来源分支标识' },
  { name: 'cjd', comment: '采集地行政区划代码', type: 'VARCHAR(12)', expr: '当前机构行政区划' },
  { name: 'xxrksj', comment: '信息入库时间', type: 'DATETIME', expr: '入库当前时间' },
  { name: 'sjmgjb', comment: '记录敏感级别', type: 'VARCHAR(8)', expr: '按安全就高原则同步' },
  { name: 'bz', comment: '备注说明', type: 'VARCHAR(500)', expr: '空字符串' }
];

function createEmptyFusionTask(): Api.Processing.ProcTask {
  return {
    taskName: '未命名多表融合任务',
    taskMode: 'FUSION_MATRIX',
    processMode: 'OFFLINE',
    engineType: 'DORIS_ELT',
    sourceTableId: null,
    targetDsId: null,
    targetDbName: '',
    targetTableName: '',
    stdDisplayName: '',
    stdOrgLayerCode: 'TOPIC',
    stdSensitivityLevel: '03',
    stdAcquireModeCode: '03',
    stdShareType: 'CONDITIONAL',
    stdRetentionPeriod: 'PERMANENT',
    includePublicCols: '1',
    includeDualTrackCols: '0',
    writeMode: 'FULL_OVERWRITE',
    triggerMode: 'MANUAL',
    fusionConfigJson: {
      fusionStrategy: 'UNION_ALL_ONLY',
      dedupKeyCols: [],
      dedupOrderCol: '',
      dedupOrderDir: 'DESC',
      filterNullEntityKeys: true,
      treatBlankAsNull: true
    }
  };
}

function createEmptyDdl(): Api.Processing.ProcTaskTargetDdl {
  return {
    dialect: 'doris',
    tableModel: 'UNIQUE',
    enableMow: '1',
    keyColumnsJson: [],
    bucketColumnsJson: [],
    bucketNum: 0,
    replicationNum: 1,
    indexConfigJson: [],
    partitionConfigJson: { enabled: false }
  };
}

const activeBizColumns = computed(() => targetColumns.value.filter(c => c.included !== '0' && c.isPublicCol !== '1'));

const survivorshipPolicyOptions: Array<{ label: string; value: Api.Processing.SurvivorshipPolicy }> = [
  { label: '权威源优先', value: 'SOURCE_PRIORITY' },
  { label: '最新非空优先', value: 'LATEST_NON_NULL' },
  { label: '最早非空优先', value: 'EARLIEST_NON_NULL' },
  { label: '密级就高优先', value: 'HIGHEST_SECURITY' },
  { label: '最长完整值', value: 'LONGEST_NON_NULL' },
  { label: '最大值 / 最晚', value: 'AGG_MAX' },
  { label: '最小值 / 最早', value: 'AGG_MIN' },
  { label: '数值求和', value: 'AGG_SUM' },
  { label: '有效计数', value: 'AGG_COUNT' },
  { label: '去重计数', value: 'AGG_COUNT_DISTINCT' },
  { label: '多源去重拼接', value: 'AGG_CONCAT_DISTINCT' }
];

const fusionStrategy = computed<string>({
  get: () => task.value.fusionConfigJson?.fusionStrategy || 'UNION_ALL_ONLY',
  set: val => {
    const nextCfg: Record<string, any> = { ...task.value.fusionConfigJson, fusionStrategy: val };
    if (val === 'FIELD_SURVIVORSHIP') {
      if (!Array.isArray(nextCfg.dedupKeyCols) || !nextCfg.dedupKeyCols.length) {
        const keyNames = activeBizColumns.value.filter(c => c.isKeyCol === '1').map(c => c.targetColName);
        if (keyNames.length) nextCfg.dedupKeyCols = keyNames;
      }
      if (nextCfg.filterNullEntityKeys === undefined) nextCfg.filterNullEntityKeys = true;
      if (nextCfg.treatBlankAsNull === undefined) nextCfg.treatBlankAsNull = true;
      for (const col of activeBizColumns.value) {
        if (!col.survivorshipPolicy) {
          col.survivorshipPolicy = inferDefaultSurvivorshipPolicy(col);
        }
      }
    }
    task.value.fusionConfigJson = nextCfg;
  }
});

const isFieldSurvivorship = computed(() => fusionStrategy.value === 'FIELD_SURVIVORSHIP');

const filterNullEntityKeys = computed<boolean>({
  get: () => task.value.fusionConfigJson?.filterNullEntityKeys !== false,
  set: val => {
    task.value.fusionConfigJson = { ...task.value.fusionConfigJson, filterNullEntityKeys: val };
  }
});

const dedupKeyCols = computed<string[]>({
  get: () => (Array.isArray(task.value.fusionConfigJson?.dedupKeyCols) ? task.value.fusionConfigJson.dedupKeyCols : []),
  set: val => {
    task.value.fusionConfigJson = { ...task.value.fusionConfigJson, dedupKeyCols: val };
  }
});

const entityKeyLowerSet = computed(() => new Set(dedupKeyCols.value.map(k => k.toLowerCase())));

const dedupOrderCol = computed<string | null>({
  get: () => task.value.fusionConfigJson?.dedupOrderCol || null,
  set: val => {
    task.value.fusionConfigJson = { ...task.value.fusionConfigJson, dedupOrderCol: val || '' };
  }
});

const dedupOrderDir = computed<string>({
  get: () => task.value.fusionConfigJson?.dedupOrderDir || 'DESC',
  set: val => {
    task.value.fusionConfigJson = { ...task.value.fusionConfigJson, dedupOrderDir: val };
  }
});

const existingTargetColNames = computed(() => activeBizColumns.value.map(c => c.targetColName));

const targetColSelectOptions = computed(() =>
  activeBizColumns.value.map(c => ({
    label: `${c.targetColName} (${c.deCnName || c.targetColComment || ''})`,
    value: c.targetColName
  }))
);

const warehouseDsSelectOptions = computed(() =>
  warehouseDatasources.value.map(d => ({ label: d.dsName, value: d.dsId }))
);

const targetDbSelectOptions = computed(() => targetDatabases.value.map(db => ({ label: db, value: db })));

const addBranchTableOptions = computed(() =>
  availableTables.value.map(t => ({
    label: `${t.sameDorisAsTarget ? '[同库直连]' : '[跨源桥接]'} ${t.dbName ? `${t.dbName}.` : ''}${t.tableName}${t.displayName ? ` · ${t.displayName}` : ''}${t.approvedStdColCount ? ` (${t.approvedStdColCount}标列)` : ''}`,
    value: String(t.tableId)
  }))
);

function inferDefaultSurvivorshipPolicy(col: Api.Processing.ProcTaskColumn): Api.Processing.SurvivorshipPolicy {
  const name = (col.targetColName || '').toLowerCase();
  const cn = col.deCnName || col.targetColComment || '';
  if (name === 'sjmgjb' || name.includes('mgjb') || cn.includes('敏感级别') || cn.includes('密级')) {
    return 'HIGHEST_SECURITY';
  }
  return 'SOURCE_PRIORITY';
}

function isOrderAwarePolicy(policy?: string | null): boolean {
  const p = (policy || 'SOURCE_PRIORITY').toUpperCase();
  return p === 'SOURCE_PRIORITY' || p === 'LATEST_NON_NULL' || p === 'EARLIEST_NON_NULL';
}

function applyBatchSurvivorshipPolicy(policy: string) {
  if (!policy) return;
  let updated = 0;
  for (const col of activeBizColumns.value) {
    if (entityKeyLowerSet.value.has((col.targetColName || '').toLowerCase())) continue;
    col.survivorshipPolicy = policy;
    updated++;
  }
  if (updated > 0) {
    window.$message?.success(`已为 ${updated} 个非主键字段批量应用多源字段取值规则`);
  }
}

function hasPreDedupJoin(br: Api.Processing.ProcFusionBranch): boolean {
  return (br.joinsJson || []).some(j => Boolean(j.preDedupEnabled));
}

function handleLocateBranchJoinFromPreview(branchCode: string) {
  const targetBr = branches.value.find(b => b.branchCode === branchCode);
  if (!targetBr) return;
  previewDrawerShow.value = false;
  openBranchDrawer(targetBr, 'join');
}

function getCell(
  col: Api.Processing.ProcTaskColumn,
  br: Api.Processing.ProcFusionBranch
): Api.Processing.ProcFusionCell | null {
  return (
    cells.value.find(
      c =>
        (col.taskColId != null &&
          br.branchId != null &&
          String(c.taskColId) === String(col.taskColId) &&
          String(c.branchId) === String(br.branchId)) ||
        ((c.targetColName || '').toLowerCase() === (col.targetColName || '').toLowerCase() &&
          (c.branchCode || '').toUpperCase() === (br.branchCode || '').toUpperCase())
    ) || null
  );
}

function upsertLocalCell(newCell: Api.Processing.ProcFusionCell) {
  const idx = cells.value.findIndex(
    c =>
      (newCell.taskColId != null &&
        newCell.branchId != null &&
        String(c.taskColId) === String(newCell.taskColId) &&
        String(c.branchId) === String(newCell.branchId)) ||
      ((c.targetColName || '').toLowerCase() === (newCell.targetColName || '').toLowerCase() &&
        (c.branchCode || '').toUpperCase() === (newCell.branchCode || '').toUpperCase())
  );
  if (idx >= 0) {
    cells.value[idx] = { ...cells.value[idx], ...newCell };
  } else {
    cells.value.push(newCell);
  }
}

const unmappedRowCount = computed(() => {
  if (!branches.value.length) return 0;
  return activeBizColumns.value.filter(col =>
    branches.value.some(br => {
      if (br.enabled === '0') return false;
      const cell = getCell(col, br);
      return !cell || cell.mappingMode === 'UNMAPPED';
    })
  ).length;
});

const warnRowCount = computed(() => {
  if (!branches.value.length) return 0;
  return activeBizColumns.value.filter(col =>
    branches.value.some(br => {
      if (br.enabled === '0') return false;
      const cell = getCell(col, br);
      return cell && (cell.validationStatus === 'WARN' || cell.validationStatus === 'ERROR');
    })
  ).length;
});

const warnCellCount = computed(() => {
  if (!branches.value.length) return 0;
  let count = 0;
  for (const col of activeBizColumns.value) {
    for (const br of branches.value) {
      if (br.enabled === '0') continue;
      const cell = getCell(col, br);
      if (cell && (cell.validationStatus === 'WARN' || cell.validationStatus === 'ERROR')) {
        count += 1;
      }
    }
  }
  return count;
});

const visibleBizColumns = computed(() => {
  if (filterMode.value === 'ALL') return activeBizColumns.value;
  if (filterMode.value === 'UNMAPPED') {
    return activeBizColumns.value.filter(col =>
      branches.value.some(br => {
        if (br.enabled === '0') return false;
        const cell = getCell(col, br);
        return !cell || cell.mappingMode === 'UNMAPPED';
      })
    );
  }
  return activeBizColumns.value.filter(col =>
    branches.value.some(br => {
      if (br.enabled === '0') return false;
      const cell = getCell(col, br);
      return cell && (cell.validationStatus === 'WARN' || cell.validationStatus === 'ERROR');
    })
  );
});

function getBranchCoverage(br: Api.Processing.ProcFusionBranch) {
  const total = activeBizColumns.value.length;
  if (!total) return { mapped: 0, total: 0, pct: 0 };
  const mapped = activeBizColumns.value.filter(col => {
    const c = getCell(col, br);
    return c && c.mappingMode && c.mappingMode !== 'UNMAPPED';
  }).length;
  return { mapped, total, pct: Math.round((mapped / total) * 100) };
}

function isBranchSameWarehouse(br: Api.Processing.ProcFusionBranch): boolean {
  const found = availableTables.value.find(t => String(t.tableId) === String(br.mainTableId));
  if (found) return Boolean(found.sameDorisAsTarget);
  if (typeof br.sameDorisAsTarget === 'boolean') return br.sameDorisAsTarget;
  return Boolean(br.mainDsId && task.value.targetDsId && String(br.mainDsId) === String(task.value.targetDsId));
}

async function loadMetaBootstrap() {
  const [dsRes, taskListRes] = await Promise.all([
    fetchGetDatasourceList({ pageNum: 1, pageSize: 100 }),
    fetchGetProcTasks({ taskMode: 'FUSION_MATRIX', pageNum: 1, pageSize: 50 })
  ]);
  if (!dsRes.error && dsRes.data?.rows) {
    warehouseDatasources.value = dsRes.data.rows.filter(d => (d.dsType || '').toUpperCase().includes('DORIS'));
    if (!task.value.targetDsId && warehouseDatasources.value.length) {
      const preferred =
        warehouseDatasources.value.find(d => d.dsName.toUpperCase().includes('DWD')) || warehouseDatasources.value[0];
      task.value.targetDsId = preferred.dsId;
      ddlCfg.value.targetDsId = preferred.dsId;
    }
  }
  if (!taskListRes.error && taskListRes.data?.rows) {
    fusionTaskOptions.value = taskListRes.data.rows.map(t => ({
      label: `${t.taskName} (${t.targetTableName || '未建表'})`,
      value: String(t.taskId)
    }));
  }
  if (task.value.targetDsId) {
    await loadTargetDatabases(task.value.targetDsId);
  }
  await loadAvailableTables();
}

async function loadTargetDatabases(dsId?: CommonType.IdType | null) {
  if (!dsId) return;
  const res = await fetchListProcDorisDatabases(dsId);
  if (!res.error && res.data) {
    targetDatabases.value = res.data;
    if (!task.value.targetDbName && res.data.length) {
      const preferred =
        res.data.find(d => d.toLowerCase().includes('dws') || d.toLowerCase().includes('dwd')) || res.data[0];
      task.value.targetDbName = preferred;
      ddlCfg.value.targetDbName = preferred;
    }
  }
}

async function loadAvailableTables() {
  const res = await fetchListFusionTables({ targetDsId: task.value.targetDsId, onlyStandardized: false });
  if (!res.error && res.data) {
    availableTables.value = res.data;
  }
}

async function handleTargetDsChange(val: CommonType.IdType | null) {
  ddlCfg.value.targetDsId = val;
  branches.value = branches.value.map(b => ({ ...b, sameDorisAsTarget: undefined }));
  await Promise.all([val ? loadTargetDatabases(val) : Promise.resolve(), loadAvailableTables()]);
}

async function loadFusionTask(taskId: CommonType.IdType) {
  loading.value = true;
  try {
    const res = await fetchGetFusionDetail(taskId);
    if (!res.error && res.data) {
      task.value = {
        ...createEmptyFusionTask(),
        ...res.data.task,
        fusionConfigJson: {
          fusionStrategy: 'UNION_ALL_ONLY',
          dedupKeyCols: [],
          dedupOrderCol: '',
          dedupOrderDir: 'DESC',
          ...res.data.task.fusionConfigJson
        }
      };
      targetColumns.value = (res.data.targetColumns || []).filter(c => c.isPublicCol !== '1');
      branches.value = (res.data.branches || []).map(b => ({
        ...b,
        joinsJson: b.joinsJson || [],
        whereConditionsJson: b.whereConditionsJson || []
      }));
      cells.value = res.data.cells || [];
      ddlCfg.value = res.data.latestDdl
        ? { ...createEmptyDdl(), ...res.data.latestDdl }
        : {
            ...createEmptyDdl(),
            targetDsId: task.value.targetDsId,
            targetDbName: task.value.targetDbName,
            targetTableName: task.value.targetTableName
          };
      compliance.value = res.data.compliance || null;
      if (task.value.targetDsId) {
        await loadTargetDatabases(task.value.targetDsId);
      }
      await loadAvailableTables();
      if (route.query.view === 'dag' || task.value.executionMode === 'DAG_PARTITIONED' || branches.value.length >= 6) {
        studioViewMode.value = 'DAG';
      } else if (route.query.view === 'matrix') {
        studioViewMode.value = 'MATRIX';
      }
      if (route.query.discover === '1') {
        discoveryDrawerShow.value = true;
      }
    }
  } finally {
    loading.value = false;
  }
}

const filteredBranchesForList = computed(() => {
  const kw = listSearchKeyword.value.trim().toLowerCase();
  if (!kw) return branches.value;
  return branches.value.filter(
    b =>
      (b.branchName || '').toLowerCase().includes(kw) ||
      (b.mainTableName || '').toLowerCase().includes(kw) ||
      (b.sourceDomainLabel || '').toLowerCase().includes(kw) ||
      (b.roleDqLabel || '').toLowerCase().includes(kw)
  );
});

async function handleThemeSourcesGenerated(detail: Api.Processing.ProcFusionDetail) {
  if (detail.task?.taskId) {
    await loadFusionTask(detail.task.taskId);
    studioViewMode.value = 'DAG';
    router.replace({ name: 'processing_fusion', query: { taskId: String(detail.task.taskId), view: 'dag' } });
  }
}

function resetNewFusionTask() {
  const defaultDsId = warehouseDatasources.value[0]?.dsId || null;
  const defaultDb =
    targetDatabases.value.find(d => d.toLowerCase().includes('dws') || d.toLowerCase().includes('dwd')) ||
    targetDatabases.value[0] ||
    '';
  task.value = {
    ...createEmptyFusionTask(),
    targetDsId: defaultDsId,
    targetDbName: defaultDb,
    targetTableName: `dws_fusion_${Date.now().toString().slice(-4)}`
  };
  targetColumns.value = [];
  branches.value = [];
  cells.value = [];
  ddlCfg.value = {
    ...createEmptyDdl(),
    targetDsId: defaultDsId,
    targetDbName: defaultDb,
    targetTableName: task.value.targetTableName
  };
  compliance.value = null;
  dryRunResult.value = null;
  compiledSql.value = null;
  router.replace({ name: 'processing_fusion', query: { mode: 'new' } });
}

function handleSwitchFusionTask(taskIdStr: string) {
  if (!taskIdStr) return;
  router.push({ name: 'processing_fusion', query: { taskId: taskIdStr } });
}

function openFieldPicker(tab: 'table' | 'model' | 'element') {
  fieldPickerTab.value = tab;
  fieldPickerShow.value = true;
}

function handleAddTargetColumns(newCols: Api.Processing.ProcTaskColumn[]) {
  const existing = new Set(existingTargetColNames.value.map(n => n.toLowerCase()));
  let added = 0;
  for (const col of newCols) {
    const name = col.targetColName.trim().toLowerCase();
    if (existing.has(name)) continue;
    existing.add(name);
    col.targetColName = name;
    col.sourceColName = name;
    col.sortOrder = targetColumns.value.length + 1;
    if (isFieldSurvivorship.value && !col.survivorshipPolicy) {
      col.survivorshipPolicy = inferDefaultSurvivorshipPolicy(col);
    }
    targetColumns.value.push(col);
    added++;
  }
  if (added > 0) {
    window.$message?.success(`已添加 ${added} 个已审批标准目标字段`);
    refreshComplianceDebounced();
  }
}

function toggleKeyCol(col: Api.Processing.ProcTaskColumn) {
  col.isKeyCol = col.isKeyCol === '1' ? '0' : '1';
  const keys = activeBizColumns.value.filter(c => c.isKeyCol === '1').map(c => c.targetColName);
  ddlCfg.value.keyColumnsJson = [...keys];
  if (!ddlCfg.value.bucketColumnsJson?.length && keys.length) {
    ddlCfg.value.bucketColumnsJson = [keys[0]];
  }
}

function moveTargetColByObj(col: Api.Processing.ProcTaskColumn, delta: number) {
  const idx = targetColumns.value.indexOf(col);
  if (idx < 0) return;
  const target = idx + delta;
  if (target < 0 || target >= targetColumns.value.length) return;
  const list = [...targetColumns.value];
  const [item] = list.splice(idx, 1);
  list.splice(target, 0, item);
  list.forEach((c, i) => {
    c.sortOrder = i + 1;
  });
  targetColumns.value = list;
}

function removeTargetColByObj(col: Api.Processing.ProcTaskColumn) {
  const idx = targetColumns.value.indexOf(col);
  if (idx < 0) return;
  targetColumns.value.splice(idx, 1);
  cells.value = cells.value.filter(
    c =>
      !(col.taskColId != null && String(c.taskColId) === String(col.taskColId)) &&
      (c.targetColName || '').toLowerCase() !== col.targetColName.toLowerCase()
  );
  refreshComplianceDebounced();
}

function openStandardCenterNewTab() {
  const resolved = router.resolve({ name: 'standard_assets' });
  window.open(resolved.href, '_blank', 'noopener,noreferrer');
}

function openAddBranchModal() {
  addBranchTableId.value = null;
  addBranchName.value = '';
  addBranchAutoMap.value = true;
  addBranchModalShow.value = true;
}

function handleAddBranchTableSelect(val: string) {
  addBranchTableId.value = val;
  const t = availableTables.value.find(item => String(item.tableId) === val);
  if (t && !addBranchName.value.trim()) {
    addBranchName.value = t.displayName || t.tableName;
  }
}

async function confirmAddBranch() {
  if (!addBranchTableId.value) {
    window.$message?.warning('请选择来源主物理表');
    return;
  }
  const found = availableTables.value.find(t => String(t.tableId) === addBranchTableId.value);
  if (!found) return;
  const nextNum = branches.value.length + 1;
  let code = `B${nextNum}`;
  while (branches.value.some(b => b.branchCode.toUpperCase() === code)) {
    code = `B${nextNum}_${Date.now().toString().slice(-2)}`;
  }
  const newBranch: Api.Processing.ProcFusionBranch = {
    taskId: task.value.taskId,
    branchCode: code,
    branchName: addBranchName.value.trim() || found.displayName || found.tableName,
    priorityOrder: nextNum,
    enabled: '1',
    mainDsId: found.dsId,
    mainDsName: found.dsName,
    mainDbName: found.dbName,
    mainSchemaName: found.schemaName,
    mainTableId: found.tableId,
    mainTableName: found.tableName,
    mainTableAlias: 't0',
    joinsJson: [],
    whereConditionsJson: [],
    sourceTagValue: (addBranchName.value.trim() || found.tableName).slice(0, 10)
  };
  branches.value.push(newBranch);
  addBranchModalShow.value = false;
  refreshComplianceDebounced();

  if (addBranchAutoMap.value && activeBizColumns.value.length > 0) {
    await handleAutoMapBranch(newBranch, true);
  }
}

function moveBranchPriority(idx: number, delta: number) {
  const target = idx + delta;
  if (target < 0 || target >= branches.value.length) return;
  const list = [...branches.value];
  const [item] = list.splice(idx, 1);
  list.splice(target, 0, item);
  list.forEach((b, i) => {
    b.priorityOrder = i + 1;
  });
  branches.value = list;
}

function toggleBranchEnabled(br: Api.Processing.ProcFusionBranch) {
  br.enabled = br.enabled === '0' ? '1' : '0';
  refreshComplianceDebounced();
}

function removeBranch(idx: number) {
  const br = branches.value[idx];
  if (!br) return;
  branches.value.splice(idx, 1);
  branches.value.forEach((b, i) => {
    b.priorityOrder = i + 1;
  });
  cells.value = cells.value.filter(
    c =>
      !(br.branchId != null && String(c.branchId) === String(br.branchId)) &&
      (c.branchCode || '').toUpperCase() !== br.branchCode.toUpperCase()
  );
  refreshComplianceDebounced();
}

function openBranchDrawer(br: Api.Processing.ProcFusionBranch, tab: 'join' | 'where' | 'basic') {
  activeBranchForDrawer.value = br;
  branchDrawerTab.value = tab;
  branchDrawerShow.value = true;
}

function handleSaveBranchConfig(updated: Api.Processing.ProcFusionBranch) {
  const idx = branches.value.findIndex(b => b.branchCode === updated.branchCode);
  if (idx >= 0) {
    branches.value[idx] = updated;
    refreshComplianceDebounced();
  }
}

async function handleAutoMapBranch(br: Api.Processing.ProcFusionBranch, overwrite = true) {
  if (!activeBizColumns.value.length) {
    window.$message?.warning('请先在左侧目标表结构中添加已审批标准字段');
    return;
  }
  autoMappingBranchCode.value = br.branchCode;
  try {
    const existingForBranch = cells.value.filter(
      c => (c.branchCode || '').toUpperCase() === br.branchCode.toUpperCase()
    );
    const res = await fetchAutoMapFusionBranch({
      targetColumns: activeBizColumns.value,
      branch: br,
      existingCells: existingForBranch,
      overwriteExisting: overwrite
    });
    if (!res.error && res.data) {
      let matched = 0;
      for (const item of res.data) {
        item.branchCode = br.branchCode;
        upsertLocalCell(item);
        if (item.mappingMode === 'MAIN_COL' || item.mappingMode === 'JOIN_COL') matched++;
      }
      window.$message?.success(
        `分支「${br.branchName}」智能映射完成：命中 ${matched} / ${activeBizColumns.value.length} 列`
      );
    }
  } finally {
    autoMappingBranchCode.value = null;
  }
}

function openCellEditor(col: Api.Processing.ProcTaskColumn, br: Api.Processing.ProcFusionBranch) {
  activeCellTargetCol.value = col;
  activeCellBranch.value = br;
  activeCellObj.value = getCell(col, br);
  cellModalShow.value = true;
}

// 实时合表安全风控评估
let complianceTimer: ReturnType<typeof setTimeout> | null = null;

function refreshComplianceDebounced() {
  if (complianceTimer) clearTimeout(complianceTimer);
  complianceTimer = setTimeout(() => {
    refreshComplianceNow();
  }, 350);
}

async function refreshComplianceNow() {
  if (!branches.value.length) {
    compliance.value = null;
    return;
  }
  const res = await fetchCheckFusionCompliance({
    task: task.value,
    targetColumns: activeBizColumns.value,
    branches: branches.value
  });
  if (!res.error && res.data) {
    compliance.value = res.data;
  }
}

function applyRecommendedSecurity() {
  if (!compliance.value) return;
  if (compliance.value.recommendedSensitivityLevel) {
    task.value.stdSensitivityLevel = compliance.value.recommendedSensitivityLevel;
  }
  if (compliance.value.recommendedAcquireMode) {
    task.value.stdAcquireModeCode = compliance.value.recommendedAcquireMode;
  }
  window.$message?.success('已按安全就高原则同步目标表密级与获取方式');
  refreshComplianceNow();
}

async function saveDraftInternal(silent = false): Promise<boolean> {
  if (!task.value.taskName?.trim()) {
    window.$message?.warning('请输入多表融合任务名称');
    return false;
  }
  saving.value = true;
  try {
    ddlCfg.value.targetDsId = task.value.targetDsId;
    ddlCfg.value.targetDbName = task.value.targetDbName;
    ddlCfg.value.targetTableName = task.value.targetTableName;

    const res = await fetchSaveFusionDraft({
      task: task.value,
      targetColumns: activeBizColumns.value,
      branches: branches.value,
      cells: cells.value,
      targetDdl:
        ddlCfg.value.targetDsId && ddlCfg.value.targetDbName && ddlCfg.value.targetTableName ? ddlCfg.value : null
    });
    if (!res.error && res.data) {
      const isFirstSave = !task.value.taskId && Boolean(res.data.task.taskId);
      task.value = {
        ...task.value,
        ...res.data.task,
        fusionConfigJson: {
          ...task.value.fusionConfigJson,
          ...res.data.task.fusionConfigJson
        }
      };
      targetColumns.value = (res.data.targetColumns || []).filter(c => c.isPublicCol !== '1');
      branches.value = (res.data.branches || []).map(b => ({
        ...b,
        joinsJson: b.joinsJson || [],
        whereConditionsJson: b.whereConditionsJson || []
      }));
      cells.value = res.data.cells || [];
      if (res.data.latestDdl) {
        ddlCfg.value = { ...ddlCfg.value, ...res.data.latestDdl };
      }
      compliance.value = res.data.compliance || compliance.value;
      if (isFirstSave && task.value.taskId) {
        router.replace({ name: 'processing_fusion', query: { taskId: String(task.value.taskId) } });
      }
      if (!silent) window.$message?.success('多表融合配置草稿已保存（全部目标字段已完成标准化核验）');
      return true;
    }
    return false;
  } finally {
    saving.value = false;
  }
}

async function handleCompileSqlPreview() {
  const ok = await saveDraftInternal(true);
  if (!ok || !task.value.taskId) return;
  previewDrawerTab.value = 'sql';
  previewDrawerShow.value = true;
  loadingSql.value = true;
  try {
    const res = await fetchCompileFusionSql(task.value.taskId);
    if (!res.error && res.data) {
      compiledSql.value = res.data;
    }
  } finally {
    loadingSql.value = false;
  }
}

async function handleDryRun(br?: Api.Processing.ProcFusionBranch) {
  const ok = await saveDraftInternal(true);
  if (!ok || !task.value.taskId) return;
  const targetBr = br ? branches.value.find(b => b.branchCode === br.branchCode) : null;
  previewDrawerTab.value = 'dryrun';
  previewDrawerShow.value = true;
  loadingDryRun.value = true;
  if (targetBr) dryRunningBranchCode.value = targetBr.branchCode;
  try {
    const [dryRes, sqlRes] = await Promise.all([
      fetchDryRunFusion(task.value.taskId, targetBr?.branchId ?? null),
      fetchCompileFusionSql(task.value.taskId)
    ]);
    if (!dryRes.error && dryRes.data) dryRunResult.value = dryRes.data;
    if (!sqlRes.error && sqlRes.data) compiledSql.value = sqlRes.data;
  } finally {
    loadingDryRun.value = false;
    dryRunningBranchCode.value = null;
  }
}

async function openDdlOrPublish(tab: 'ddl' | 'publish') {
  if (!canPublish.value) {
    window.$message?.error('没有访问权限，请联系管理员授权');
    return;
  }
  if (!activeBizColumns.value.length) {
    window.$message?.warning('请先在左侧添加至少 1 个已审批标准字段');
    return;
  }
  const matrixKeys = activeBizColumns.value.filter(c => c.isKeyCol === '1').map(c => c.targetColName);
  if (matrixKeys.length > 0) {
    if (!ddlCfg.value.keyColumnsJson?.length) ddlCfg.value.keyColumnsJson = [...matrixKeys];
    if (!ddlCfg.value.bucketColumnsJson?.length) ddlCfg.value.bucketColumnsJson = [matrixKeys[0]];
  }
  const ok = await saveDraftInternal(true);
  if (!ok) return;
  ddlPublishTab.value = tab;
  ddlPublishDrawerShow.value = true;
}

async function handleDdlExecuted(result: Api.Processing.ProcTaskTargetDdl) {
  ddlCfg.value = { ...ddlCfg.value, ...result };
  task.value.targetDsId = result.targetDsId;
  task.value.targetDbName = result.targetDbName;
  task.value.targetTableName = result.targetTableName;
  if (task.value.taskId) {
    await loadFusionTask(task.value.taskId);
  }
}

async function handlePublished() {
  if (task.value.taskId) {
    await loadFusionTask(task.value.taskId);
  }
}

async function handleRunTaskNow() {
  if (!canRun.value) {
    window.$message?.error('没有访问权限，请联系管理员授权');
    return;
  }
  if (!task.value.taskId) {
    window.$message?.warning('请先保存、建表并发布后再执行');
    return;
  }
  runningNow.value = true;
  try {
    const res = await fetchRunFusionTaskNow(task.value.taskId);
    if (!res.error && res.data) {
      window.$message?.success(
        `批次 ${res.data.batchNo} ${formatRunStatus(res.data.status)}：写入 ${res.data.targetRowCount} 行`
      );
      await loadFusionTask(task.value.taskId);
    }
  } finally {
    runningNow.value = false;
  }
}

function openOpsInstances() {
  if (!task.value.taskId) return;
  router.push({
    path: '/ops/instances',
    query: {
      domain: 'PROCESSING',
      taskId: String(task.value.taskId),
      taskName: task.value.taskName || '',
      timePreset: 'LAST_7D'
    }
  });
}

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (canSave.value && !saving.value) {
      saveDraftInternal(false);
    }
  }
}

watch(
  () => route.query.taskId,
  async newTaskId => {
    if (newTaskId) {
      await loadFusionTask(String(newTaskId));
    } else if (route.query.mode === 'new') {
      resetNewFusionTask();
    }
  }
);

onMounted(async () => {
  prevSiderCollapse = appStore.siderCollapse;
  if (!appStore.siderCollapse) {
    appStore.setSiderCollapse(true);
  }
  window.addEventListener('keydown', handleKeydown);
  await loadMetaBootstrap();
  if (route.query.taskId) {
    await loadFusionTask(String(route.query.taskId));
  } else if (route.query.mode !== 'new' && fusionTaskOptions.value.length > 0) {
    await loadFusionTask(fusionTaskOptions.value[0].value);
  } else {
    resetNewFusionTask();
  }
});

onBeforeUnmount(() => {
  if (prevSiderCollapse !== null && appStore.siderCollapse !== prevSiderCollapse) {
    appStore.setSiderCollapse(prevSiderCollapse);
  }
  window.removeEventListener('keydown', handleKeydown);
  if (complianceTimer) clearTimeout(complianceTimer);
});
</script>

<template>
  <div class="proc-studio-scope proc-page-shell" :class="{ 'is-dark': themeStore.darkMode }">
    <div class="proc-studio-frame">
      <!-- 单行 48px 工作室顶栏 -->
      <FusionHeaderBar
        v-model:view-mode="studioViewMode"
        :task="task"
        :fusion-task-options="fusionTaskOptions"
        :compliance="compliance"
        :branch-count="branches.length"
        :ddl-ready="ddlReady"
        :new-candidate-count="task.newCandidateSourceCount"
        :can-add="canAdd"
        :can-edit="canEdit"
        :can-save="canSave"
        :can-dry-run="canDryRun"
        :can-publish="canPublish"
        :can-run="canRun"
        :saving="saving"
        :loading-dry-run="loadingDryRun"
        :running-now="runningNow"
        @back="router.push('/processing/fusion-tasks')"
        @switch-task="handleSwitchFusionTask"
        @new-task="resetNewFusionTask"
        @update-task-name="val => (task.taskName = val)"
        @open-discover="discoveryDrawerShow = true"
        @open-target-meta="targetMetaModalShow = true"
        @open-compliance="complianceModalShow = true"
        @open-schedule="scheduleDrawerShow = true"
        @dry-run="handleDryRun()"
        @compile-sql="handleCompileSqlPreview"
        @open-ddl="openDdlOrPublish('ddl')"
        @save="saveDraftInternal(false)"
        @publish="openDdlOrPublish('publish')"
        @run-now="handleRunTaskNow"
        @open-ops="openOpsInstances"
      />

      <!-- 视图 1：大规模主题 DAG 编排工作室（50~300 源表：6列总线 / 按域折叠 / 并发池 / 双击节点编辑 SQL） -->
      <FusionDagCanvas
        v-if="studioViewMode === 'DAG'"
        :task="task"
        :target-columns="activeBizColumns"
        :branches="branches"
        :cells="cells"
        :ddl-ready="ddlReady"
        :can-edit="canEdit"
        :can-run="canRun"
        @open-discover="discoveryDrawerShow = true"
        @open-ddl="openDdlOrPublish('ddl')"
        @open-schedule="scheduleDrawerShow = true"
        @edit-branch-in-matrix="
          () => {
            studioViewMode = 'MATRIX';
          }
        "
        @open-branch-join="br => openBranchDrawer(br, 'join')"
        @remove-branch="
          br => {
            const idx = branches.findIndex(b => b.branchCode === br.branchCode);
            if (idx >= 0) removeBranch(idx);
          }
        "
        @refresh-task="() => (task.taskId ? loadFusionTask(task.taskId) : undefined)"
      />

      <!-- 视图 2：二维字段矩阵工作室（精细调整字段级表达式与 11 种黄金记录裁决策略） -->
      <template v-else-if="studioViewMode === 'MATRIX'">
        <FusionCanvasToolbar
          v-model:fusion-strategy="fusionStrategy"
          v-model:dedup-key-cols="dedupKeyCols"
          v-model:dedup-order-col="dedupOrderCol"
          v-model:dedup-order-dir="dedupOrderDir"
          v-model:filter-null-entity-keys="filterNullEntityKeys"
          v-model:filter-mode="filterMode"
          :include-public-cols="task.includePublicCols || '1'"
          :total-col-count="activeBizColumns.length"
          :unmapped-row-count="unmappedRowCount"
          :warn-cell-count="warnCellCount"
          :warn-row-count="warnRowCount"
          :target-col-select-options="targetColSelectOptions"
          :survivorship-policy-options="survivorshipPolicyOptions"
          @update:include-public-cols="val => (task.includePublicCols = val)"
          @apply-batch-policy="applyBatchSurvivorshipPolicy"
          @open-field-picker="openFieldPicker"
          @open-standard-center="openStandardCenterNewTab"
          @open-add-branch="openAddBranchModal"
        />

        <FusionMatrixGrid
          :loading="loading"
          :task="task"
          :visible-biz-columns="visibleBizColumns"
          :active-biz-count="activeBizColumns.length"
          :branches="branches"
          :is-field-survivorship="isFieldSurvivorship"
          :entity-key-lower-set="entityKeyLowerSet"
          :type-presets="typePresets"
          :survivorship-policy-options="survivorshipPolicyOptions"
          :target-col-select-options="targetColSelectOptions"
          :six-public-cols="sixPublicCols"
          :can-edit="canEdit"
          :can-dry-run="canDryRun"
          :auto-mapping-branch-code="autoMappingBranchCode"
          :dry-running-branch-code="dryRunningBranchCode"
          :get-cell="getCell"
          :get-branch-coverage="getBranchCoverage"
          :is-branch-same-warehouse="isBranchSameWarehouse"
          :has-pre-dedup-join="hasPreDedupJoin"
          :is-order-aware-policy="isOrderAwarePolicy"
          @toggle-key-col="toggleKeyCol"
          @move-target-col="moveTargetColByObj"
          @remove-target-col="removeTargetColByObj"
          @open-cell-editor="openCellEditor"
          @open-field-picker="openFieldPicker"
          @open-add-branch="openAddBranchModal"
          @move-branch="moveBranchPriority"
          @toggle-branch-enabled="toggleBranchEnabled"
          @remove-branch="removeBranch"
          @open-branch-drawer="openBranchDrawer"
          @auto-map-branch="br => handleAutoMapBranch(br, true)"
          @dry-run-branch="br => handleDryRun(br)"
        />
      </template>

      <!-- 视图 3：大规模源表批量管理清单（百表快速检索、启停、权威度与覆盖率巡检） -->
      <div v-else class="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--proc-bg-surface)]">
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-4 py-2.5"
        >
          <div class="flex items-center gap-2 text-xs">
            <span class="font-semibold proc-ink-1">主题来源表清单（共 {{ branches.length }} 路）</span>
            <NInput
              v-model:value="listSearchKeyword"
              size="small"
              clearable
              placeholder="搜索源表名、来源域或角色..."
              style="width: 240px"
            />
          </div>
          <div class="flex items-center gap-2">
            <NButton v-if="canEdit" size="small" secondary @click="discoveryDrawerShow = true">
              按要素发现新源表
            </NButton>
            <NButton v-if="canEdit" size="small" secondary @click="openAddBranchModal">手动添加分支</NButton>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-auto p-3">
          <NEmpty v-if="filteredBranchesForList.length === 0" description="暂无匹配的来源表分支" class="py-16" />
          <table v-else class="w-full border-collapse text-xs">
            <thead>
              <tr class="border-b border-[var(--proc-border)] text-left proc-ink-3">
                <th class="px-3 py-2 font-medium">编码 / 源表</th>
                <th class="px-3 py-2 font-medium">来源域</th>
                <th class="px-3 py-2 font-medium">表内角色槽位</th>
                <th class="px-3 py-2 font-medium">字段映射率</th>
                <th class="px-3 py-2 font-medium">权威度</th>
                <th class="px-3 py-2 font-medium">最近 DAG 状态</th>
                <th class="px-3 py-2 font-medium">启用</th>
                <th class="px-3 py-2 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="br in filteredBranchesForList"
                :key="br.branchCode"
                class="border-b border-[var(--proc-border)] hover:bg-[var(--proc-bg-hover)]"
              >
                <td class="px-3 py-2.5">
                  <div class="font-semibold proc-ink-1">{{ br.branchName || br.mainTableName }}</div>
                  <div class="font-mono text-[11px] proc-ink-3">
                    {{ br.branchCode }} · {{ br.mainDbName ? `${br.mainDbName}.` : '' }}{{ br.mainTableName }}
                  </div>
                </td>
                <td class="px-3 py-2.5 proc-ink-2">{{ br.sourceDomainLabel || br.mainDsName || '标准来源域' }}</td>
                <td class="px-3 py-2.5">
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px]"
                    :class="
                      Array.isArray(br.roleSlotsJson) && br.roleSlotsJson.length > 1
                        ? 'bg-amber-500/12 font-medium text-amber-700 dark:text-amber-300'
                        : 'bg-slate-500/10 proc-ink-2'
                    "
                  >
                    {{ br.roleDqLabel || '主实体' }}
                  </span>
                </td>
                <td class="px-3 py-2.5 font-mono proc-tabular">
                  {{ getBranchCoverage(br).mapped }}/{{ getBranchCoverage(br).total }} ({{
                    getBranchCoverage(br).pct
                  }}%)
                </td>
                <td class="px-3 py-2.5 font-mono proc-tabular">{{ br.authorityWeight ?? 60 }}</td>
                <td class="px-3 py-2.5 font-mono text-[11px] proc-tabular">
                  <span
                    :class="
                      br.lastRunStatus === 'FAILED'
                        ? 'text-rose-600'
                        : br.lastRunStatus === 'SUCCESS'
                          ? 'text-emerald-600'
                          : 'proc-ink-3'
                    "
                  >
                    {{ br.lastRunStatus ? formatRunStatus(br.lastRunStatus) : '未执行' }}
                  </span>
                  <span v-if="br.lastRunRows" class="ml-1.5 proc-ink-3">{{ br.lastRunRows.toLocaleString() }}行</span>
                </td>
                <td class="px-3 py-2.5">
                  <NSwitch
                    :value="br.enabled !== '0'"
                    size="small"
                    :disabled="!canEdit"
                    @update:value="() => toggleBranchEnabled(br)"
                  />
                </td>
                <td class="px-3 py-2.5 text-right">
                  <div class="inline-flex items-center gap-1.5">
                    <NButton size="tiny" quaternary @click="openBranchDrawer(br, 'join')">配置</NButton>
                    <NButton size="tiny" quaternary @click="studioViewMode = 'MATRIX'">矩阵</NButton>
                    <NButton size="tiny" quaternary @click="studioViewMode = 'DAG'">DAG 定位</NButton>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- 弹窗 1：新增来源分支表 -->
    <NModal v-model:show="addBranchModalShow" preset="card" title="新增多路汇聚来源分支" class="max-w-[94vw] w-[560px]">
      <div class="proc-studio-scope" :class="{ 'is-dark': themeStore.darkMode }">
        <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3.5">
          <NFormItem label="选择来源主表（优先展示同数仓标准化表，亦支持跨源桥接）" required>
            <NSelect
              :value="addBranchTableId"
              filterable
              :options="addBranchTableOptions"
              placeholder="检索并选择主源表"
              @update:value="val => handleAddBranchTableSelect(String(val))"
            />
          </NFormItem>
          <NFormItem label="分支业务名称">
            <NInput v-model:value="addBranchName" placeholder="如：旅馆住宿分支 / 交通违法分支" />
          </NFormItem>
          <div class="proc-recessed flex items-center justify-between px-3 py-2 text-xs">
            <span class="font-medium proc-ink-1">添加后立即按标准数据元自动智能映射整列</span>
            <NSwitch v-model:value="addBranchAutoMap" size="small" />
          </div>
        </NForm>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" class="proc-tool-btn" @click="addBranchModalShow = false">取消</button>
          <button type="button" class="proc-primary-btn" @click="confirmAddBranch">确认新增分支</button>
        </div>
      </template>
    </NModal>

    <!-- 弹窗 2：目标融合表基础与安全属性配置 -->
    <NModal
      v-model:show="targetMetaModalShow"
      preset="card"
      title="目标主题标准表与治理属性"
      class="max-w-[94vw] w-[640px]"
    >
      <div class="proc-studio-scope" :class="{ 'is-dark': themeStore.darkMode }">
        <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3.5">
          <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <NFormItem label="目标数仓数据源" required>
              <NSelect
                v-model:value="task.targetDsId"
                filterable
                :options="warehouseDsSelectOptions"
                @update:value="handleTargetDsChange"
              />
            </NFormItem>
            <NFormItem label="目标数据库" required>
              <NSelect v-model:value="task.targetDbName" filterable tag :options="targetDbSelectOptions" />
            </NFormItem>
            <NFormItem label="目标物理表名（英文下划线命名）" required>
              <NInput v-model:value="task.targetTableName" class="font-mono" placeholder="如：dws_ry_gj_fusion" />
            </NFormItem>
            <NFormItem label="标准表中文业务名">
              <NInput v-model:value="task.stdDisplayName" placeholder="如：人员全时空轨迹主题融合表" />
            </NFormItem>
            <NFormItem label="写入策略">
              <NSelect v-model:value="task.writeMode" :options="writeModeOptions" />
            </NFormItem>
            <NFormItem label="数据组织分类">
              <OrgCategorySelect
                v-model:value="task.stdOrgLayerCode"
                value-field="code"
                :clearable="false"
                placeholder="选择数据组织分类"
              />
            </NFormItem>
            <NFormItem label="目标记录敏感级别">
              <NSelect
                v-model:value="task.stdSensitivityLevel"
                :options="sensitivityOptions"
                @update:value="refreshComplianceDebounced"
              />
            </NFormItem>
            <NFormItem label="目标获取方式">
              <NSelect
                v-model:value="task.stdAcquireModeCode"
                :options="acquireModeOptions"
                @update:value="refreshComplianceDebounced"
              />
            </NFormItem>
          </div>
          <NFormItem label="业务含义与口径说明">
            <NInput
              v-model:value="task.stdBusinessMeaning"
              type="textarea"
              :rows="2"
              placeholder="说明融合主题表的业务边界与统计口径"
            />
          </NFormItem>
        </NForm>
      </div>
      <template #footer>
        <div class="flex justify-end">
          <button type="button" class="proc-primary-btn" @click="targetMetaModalShow = false">完成配置</button>
        </div>
      </template>
    </NModal>

    <!-- 弹窗 3：合表安全风控详情 -->
    <NModal
      v-model:show="complianceModalShow"
      preset="card"
      title="多表合表安全风控实时评估"
      class="max-w-[94vw] w-[680px]"
    >
      <div class="proc-studio-scope" :class="{ 'is-dark': themeStore.darkMode }">
        <div v-if="compliance" class="flex flex-col gap-3 text-xs">
          <div class="proc-recessed flex flex-wrap items-center justify-between gap-2.5 p-3.5">
            <div class="space-y-1.5">
              <div class="proc-ink-2">
                参与融合上游源表：
                <strong class="proc-ink-1 proc-tabular">{{ compliance.sourceTableCount }}</strong>
                张
              </div>
              <div class="flex flex-wrap items-center gap-1.5 proc-ink-2">
                <span>就高推荐最低密级：</span>
                <span class="proc-pill proc-pill-warn !py-0 !text-[11px]">
                  {{ formatSensitivityLevel(compliance.recommendedSensitivityLevel) }}
                </span>
                <span>· 推荐获取方式：</span>
                <span class="proc-pill proc-pill-accent !py-0 !text-[11px]">
                  {{ formatAcquireMode(compliance.recommendedAcquireMode) }}
                </span>
              </div>
            </div>
            <button type="button" class="proc-tool-btn is-active !h-7.5 !text-xs" @click="applyRecommendedSecurity">
              一键采用推荐就高密级
            </button>
          </div>

          <div
            v-if="!compliance.findings.length"
            class="flex items-center gap-2 rounded-lg border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] px-3.5 py-2.5 text-emerald-800 dark:text-emerald-300"
          >
            <icon-carbon-checkmark-filled class="shrink-0 text-15px" />
            <span>当前多表融合方案满足敏感级别就高继承、采集手段防外溢及跨类字段关联衍生安全校验。</span>
          </div>

          <div v-else class="flex flex-col gap-2">
            <div
              v-for="(f, idx) in compliance.findings"
              :key="idx"
              class="rounded-lg border px-3.5 py-2.5"
              :class="
                f.riskLevel === 'HIGH'
                  ? 'border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] text-rose-800 dark:text-rose-300'
                  : 'border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] text-amber-800 dark:text-amber-300'
              "
            >
              <div class="font-semibold">{{ f.riskTitle }}</div>
              <div class="mt-0.5 leading-relaxed opacity-90">{{ f.riskSummary }}</div>
            </div>
          </div>
        </div>
        <NEmpty v-else description="请先新增至少 1 条来源分支表以触发实时合表安全评估" class="py-8" />
      </div>
    </NModal>

    <!-- 5 个按需滑出抽屉/弹窗组件 -->
    <FusionTargetFieldPickerDrawer
      v-model:show="fieldPickerShow"
      :initial-tab="fieldPickerTab"
      :target-ds-id="task.targetDsId"
      :existing-col-names="existingTargetColNames"
      @add-columns="handleAddTargetColumns"
    />

    <FusionBranchJoinDrawer
      v-model:show="branchDrawerShow"
      :branch="activeBranchForDrawer"
      :available-tables="availableTables"
      :target-ds-id="task.targetDsId"
      :initial-tab="branchDrawerTab"
      @save="handleSaveBranchConfig"
    />

    <FusionCellMappingModal
      v-model:show="cellModalShow"
      :target-col="activeCellTargetCol"
      :branch="activeCellBranch"
      :cell="activeCellObj"
      :target-ds-id="task.targetDsId"
      @save="upsertLocalCell"
    />

    <FusionPreviewDrawer
      v-model:show="previewDrawerShow"
      :initial-tab="previewDrawerTab"
      :fusion-strategy="fusionStrategy"
      :dry-run-result="dryRunResult"
      :compiled-sql="compiledSql"
      :loading-dry-run="loadingDryRun"
      :loading-sql="loadingSql"
      @locate-branch-join="handleLocateBranchJoinFromPreview"
    />

    <FusionDdlPublishDrawer
      v-model:show="ddlPublishDrawerShow"
      v-model:ddl-cfg="ddlCfg"
      :initial-tab="ddlPublishTab"
      :task="task"
      :columns="activeBizColumns"
      :compliance="compliance"
      @update-schedule="
        payload => {
          task.triggerMode = payload.triggerMode;
          task.cronExpr = payload.cronExpr;
        }
      "
      @ddl-executed="handleDdlExecuted"
      @published="handlePublished"
    />

    <!-- 统一调度触发与分区写入策略抽屉 -->
    <FusionScheduleDrawer
      v-model:show="scheduleDrawerShow"
      :task="task"
      @saved="
        updated => {
          task = { ...task, ...updated };
        }
      "
    />

    <!-- 按标准要素倒排反查源表并一键生成/追加主题 DAG 抽屉 -->
    <ThemeElementDiscoveryDrawer
      v-model:show="discoveryDrawerShow"
      :task-id="task.taskId ?? null"
      :task="task"
      :existing-target-columns="activeBizColumns"
      :target-ds-id="task.targetDsId ?? null"
      @generated="handleThemeSourcesGenerated"
    />
  </div>
</template>
