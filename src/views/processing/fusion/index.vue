<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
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
import FusionTargetFieldPickerDrawer from './modules/target-field-picker-drawer.vue';
import FusionBranchJoinDrawer from './modules/branch-join-drawer.vue';
import FusionCellMappingModal from './modules/cell-mapping-modal.vue';
import FusionPreviewDrawer from './modules/fusion-preview-drawer.vue';
import FusionDdlPublishDrawer from './modules/fusion-ddl-publish-drawer.vue';

defineOptions({ name: 'ProcessingFusionDesignerPage' });

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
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

// 现有融合任务快捷列表（从左侧菜单直达时可快速切换或新建）
const fusionTaskOptions = ref<Array<{ label: string; value: string }>>([]);
const availableTables = ref<Api.Processing.FusionSelectableTable[]>([]);
const dorisDatasources = ref<Api.Metadata.Datasource[]>([]);
const dorisDatabases = ref<string[]>([]);

// 核心融合状态
const task = ref<Api.Processing.ProcTask>(createEmptyFusionTask());
const targetColumns = ref<Api.Processing.ProcTaskColumn[]>([]);
const branches = ref<Api.Processing.ProcFusionBranch[]>([]);
const cells = ref<Api.Processing.ProcFusionCell[]>([]);
const ddlCfg = ref<Api.Processing.ProcTaskTargetDdl>(createEmptyDdl());
const compliance = ref<Api.Processing.FusionCompliance | null>(null);

// 视图筛选与控制
const filterMode = ref<'ALL' | 'UNMAPPED' | 'WARN'>('ALL');
const showPublicFooter = ref(false);

const FUSION_STATUS_LABEL_MAP: Record<string, string> = {
  PUBLISHED: '已发布',
  ONLINE: '调度中',
  OFFLINE: '已下线',
  DRAFT: '草稿',
  DRAFT_WAITING_STD: '待标准审批'
};

function getFusionStatusLabel(status?: string) {
  if (!status) return '';
  return FUSION_STATUS_LABEL_MAP[status] || status;
}

// 弹窗与抽屉状态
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

const targetMetaModalShow = ref(false);
const complianceModalShow = ref(false);

const dorisTypePresets = [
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
  { label: '01 极高敏感 (绝密/核心)', value: '01' },
  { label: '02 高度敏感 (敏感)', value: '02' },
  { label: '03 中度敏感 (内部管理)', value: '03' },
  { label: '04 低度敏感 (公开)', value: '04' }
];

const acquireModeOptions = [
  { label: '01 侦控手段', value: '01' },
  { label: '02 管控手段', value: '02' },
  { label: '03 行政管理', value: '03' },
  { label: '04 社会公开', value: '04' }
];

const writeModeOptions = [
  { label: '按分区/追加写入 (INSERT INTO)', value: 'PARTITION_OVERWRITE' },
  { label: '全量覆盖写入 (INSERT OVERWRITE)', value: 'FULL_OVERWRITE' },
  { label: '增量水位追加 (INCREMENTAL)', value: 'INCREMENTAL_APPEND' }
];

const sixPublicCols = [
  { name: 'zjlid', comment: '主记录标识（唯一主键）', type: 'VARCHAR(64)', expr: 'MD5 实体/分支主键' },
  { name: 'sjlyxtfldm', comment: '来源系统分类代码', type: 'VARCHAR(32)', expr: '自动回填来源分支标识' },
  { name: 'cjd', comment: '采集地行政区划代码', type: 'VARCHAR(12)', expr: "'430000'" },
  { name: 'xxrksj', comment: '信息入库时间', type: 'DATETIME', expr: 'NOW()' },
  { name: 'sjmgjb', comment: '记录敏感级别', type: 'VARCHAR(8)', expr: '按安全就高原则同步' },
  { name: 'bz', comment: '备注说明', type: 'VARCHAR(500)', expr: "''" }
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
  { label: '权威源优先 (非空)', value: 'SOURCE_PRIORITY' },
  { label: '最新非空优先', value: 'LATEST_NON_NULL' },
  { label: '最早非空优先', value: 'EARLIEST_NON_NULL' },
  { label: '公安密级就高', value: 'HIGHEST_SECURITY' },
  { label: '最长完整值', value: 'LONGEST_NON_NULL' },
  { label: '最大值 / 最晚', value: 'AGG_MAX' },
  { label: '最小值 / 最早', value: 'AGG_MIN' },
  { label: '数值求和 (SUM)', value: 'AGG_SUM' },
  { label: '有效计数 (COUNT)', value: 'AGG_COUNT' },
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
    window.$message?.success(`已为 ${updated} 个非主键字段批量套用裁决策略`);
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

const dorisDsSelectOptions = computed(() =>
  dorisDatasources.value.map(d => ({ label: `${d.dsName} (${d.dsType})`, value: d.dsId }))
);

const dorisDbSelectOptions = computed(() => dorisDatabases.value.map(db => ({ label: db, value: db })));

const addBranchTableOptions = computed(() =>
  availableTables.value.map(t => ({
    label: `${t.sameDorisAsTarget ? '[同库下推]' : '[跨源暂存]'} ${t.dbName ? `${t.dbName}.` : ''}${t.tableName}${t.displayName ? ` · ${t.displayName}` : ''}${t.approvedStdColCount ? ` (${t.approvedStdColCount}标列)` : ''}`,
    value: String(t.tableId)
  }))
);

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

function isBranchSameDoris(br: Api.Processing.ProcFusionBranch): boolean {
  const found = availableTables.value.find(t => String(t.tableId) === String(br.mainTableId));
  if (found) return Boolean(found.sameDorisAsTarget);
  if (typeof br.sameDorisAsTarget === 'boolean') return br.sameDorisAsTarget;
  return Boolean(br.mainDsId && task.value.targetDsId && String(br.mainDsId) === String(task.value.targetDsId));
}

// ==================== 数据加载与初始化 ====================

async function loadMetaBootstrap() {
  const [dsRes, taskListRes] = await Promise.all([
    fetchGetDatasourceList({ pageNum: 1, pageSize: 100 }),
    fetchGetProcTasks({ taskMode: 'FUSION_MATRIX', pageNum: 1, pageSize: 50 })
  ]);
  if (!dsRes.error && dsRes.data?.rows) {
    dorisDatasources.value = dsRes.data.rows.filter(d => (d.dsType || '').toUpperCase().includes('DORIS'));
    if (!task.value.targetDsId && dorisDatasources.value.length) {
      // 优先挑选带 DWD/DWS 或主 Doris 数仓
      const preferred =
        dorisDatasources.value.find(d => d.dsName.toUpperCase().includes('DWD')) || dorisDatasources.value[0];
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
    await loadDorisDatabases(task.value.targetDsId);
  }
  await loadAvailableTables();
}

async function loadDorisDatabases(dsId?: CommonType.IdType | null) {
  if (!dsId) return;
  const res = await fetchListProcDorisDatabases(dsId);
  if (!res.error && res.data) {
    dorisDatabases.value = res.data;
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
  // 切换目标数据源后清除旧的分支同库快照，待新表列表刷新后按目标实例重新判定
  branches.value = branches.value.map(b => ({ ...b, sameDorisAsTarget: undefined }));
  await Promise.all([val ? loadDorisDatabases(val) : Promise.resolve(), loadAvailableTables()]);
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
        await loadDorisDatabases(task.value.targetDsId);
      }
      await loadAvailableTables();
    }
  } finally {
    loading.value = false;
  }
}

function resetNewFusionTask() {
  const defaultDsId = dorisDatasources.value[0]?.dsId || null;
  const defaultDb =
    dorisDatabases.value.find(d => d.toLowerCase().includes('dws') || d.toLowerCase().includes('dwd')) ||
    dorisDatabases.value[0] ||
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

// ==================== 左侧目标标准表列操作 ====================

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

function moveTargetCol(idx: number, delta: number) {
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

function removeTargetCol(idx: number) {
  const col = targetColumns.value[idx];
  if (!col) return;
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

// ==================== 右侧 UNION 来源分支列操作 ====================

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

// ==================== 实时 GA/DSJ 231 合表风控 ====================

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

// ==================== 保存、编译、试跑、建表、发布、运行 ====================

async function saveDraftInternal(silent = false): Promise<boolean> {
  if (!task.value.taskName?.trim()) {
    window.$message?.warning('请输入多表融合任务名称');
    return false;
  }
  saving.value = true;
  try {
    // 同步目标库表信息至 ddlCfg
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
      if (!silent) window.$message?.success('多表融合矩阵草稿已保存（全部目标列已通过标准态复核）');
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
  // 重新定位保存后的最新 branchId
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
    if (!ddlCfg.value.keyColumnsJson?.length) {
      ddlCfg.value.keyColumnsJson = [...matrixKeys];
    }
    if (!ddlCfg.value.bucketColumnsJson?.length) {
      ddlCfg.value.bucketColumnsJson = [matrixKeys[0]];
    }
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
        `批次 ${res.data.batchNo} 执行完成：写入 ${res.data.targetRowCount} 行（状态：${res.data.status}）`
      );
      await loadFusionTask(task.value.taskId);
    }
  } finally {
    runningNow.value = false;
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
  await loadMetaBootstrap();
  if (route.query.taskId) {
    await loadFusionTask(String(route.query.taskId));
  } else if (route.query.mode !== 'new' && fusionTaskOptions.value.length > 0) {
    // 从左侧菜单直接进入：若已有融合任务则默认加载最近一条，随时可切新建
    await loadFusionTask(fusionTaskOptions.value[0].value);
  } else {
    resetNewFusionTask();
  }
});
</script>

<template>
  <div class="fusion-studio flex flex-col gap-3 p-3.5">
    <!-- 顶部文档与主操作栏（Apple macOS Window Toolbar 架构：左侧文档身份 · 右侧克制操作 + 单一主 CTA） -->
    <div
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-900"
    >
      <!-- 左侧：返回、紧凑任务切换弹出列表与行内可编辑文档标题 -->
      <div class="flex items-center gap-1.5 min-w-0">
        <NTooltip trigger="hover">
          <template #trigger>
            <NButton
              size="small"
              quaternary
              circle
              aria-label="返回任务清单"
              @click="router.push({ name: 'processing_tasks' })"
            >
              <template #icon>
                <icon-carbon-arrow-left />
              </template>
            </NButton>
          </template>
          返回数据处理任务清单
        </NTooltip>

        <NPopover v-if="fusionTaskOptions.length" trigger="click" placement="bottom-start">
          <template #trigger>
            <NButton size="small" quaternary aria-label="切换已有融合任务">
              <template #icon>
                <icon-carbon-list />
              </template>
              切换
            </NButton>
          </template>
          <div class="w-64 space-y-1.5 text-xs">
            <div class="font-medium text-slate-600 dark:text-neutral-300">切换多表融合任务</div>
            <NSelect
              :value="task.taskId ? String(task.taskId) : null"
              size="small"
              filterable
              :options="fusionTaskOptions"
              placeholder="搜索或选择融合任务"
              @update:value="val => handleSwitchFusionTask(String(val))"
            />
          </div>
        </NPopover>

        <NTooltip v-if="canAdd" trigger="hover">
          <template #trigger>
            <NButton size="small" quaternary aria-label="新建多表融合任务" @click="resetNewFusionTask">
              <template #icon>
                <icon-carbon-add />
              </template>
              新建
            </NButton>
          </template>
          新建空白多表融合建模任务
        </NTooltip>

        <div class="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-neutral-700" />

        <!-- 行内文档标题（静默无框，悬停/聚焦显式编辑） -->
        <NInput
          v-model:value="task.taskName"
          size="small"
          placeholder="输入多表融合任务名称"
          class="fusion-doc-title shrink-0"
          :style="{ width: '204px' }"
        />

        <!-- 目标物理表胶囊按钮 -->
        <NTooltip trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="inline-flex h-7 max-w-[210px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200/80 bg-slate-50/90 px-2 font-mono text-[12px] text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-300 dark:hover:border-neutral-600"
              @click="targetMetaModalShow = true"
            >
              <icon-carbon-data-base class="shrink-0 text-[13px] text-slate-400" />
              <span class="truncate">
                {{ task.targetDbName ? `${task.targetDbName}.` : '' }}{{ task.targetTableName || '待配置目标表' }}
              </span>
              <icon-carbon-edit class="shrink-0 text-[11px] text-slate-400" />
            </button>
          </template>
          点击配置目标 Doris 库表名、业务分层、安全密级与写入模式
        </NTooltip>

        <NTag v-if="task.currentVersion && task.currentVersion > 0" size="small" type="success" :bordered="false">
          v{{ task.currentVersion }} · {{ getFusionStatusLabel(task.status) }}
        </NTag>
      </div>

      <!-- 右侧：静默合规指示 + 统一小号单色工具按钮 + 唯一高权重主操作 CTA -->
      <div class="flex shrink-0 items-center gap-1">
        <!-- 实时 GA/DSJ 231 合表风控状态胶囊（微点+克制中性底，仅存在风险时亮暖琥珀） -->
        <NTooltip trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[12px] font-medium transition"
              :class="
                compliance?.hasBlockingRisk
                  ? 'border-amber-200 bg-amber-50/90 text-amber-800 hover:bg-amber-100/80 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-200/90 bg-slate-50/80 text-slate-600 hover:bg-slate-100 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-300'
              "
              @click="complianceModalShow = true"
            >
              <span
                class="h-1.5 w-1.5 shrink-0 rounded-full"
                :class="!compliance ? 'bg-slate-300' : compliance.hasBlockingRisk ? 'bg-amber-500' : 'bg-emerald-500'"
              />
              <span>
                {{
                  !compliance
                    ? '安全待检'
                    : compliance.hasBlockingRisk
                      ? `安全提醒(${compliance.findings.length})·${compliance.recommendedSensitivityLevel}`
                      : `安全合规·${compliance.recommendedSensitivityLevel}`
                }}
              </span>
            </button>
          </template>
          点击查看设计态实时合表安全推导与就高定级详情
        </NTooltip>

        <div class="mx-1 h-4 w-px bg-slate-200 dark:bg-neutral-700" />

        <NTooltip v-if="task.taskId" trigger="hover">
          <template #trigger>
            <NButton
              size="small"
              quaternary
              @click="
                router.push({
                  path: '/ops/instances',
                  query: {
                    domain: 'PROCESSING',
                    taskId: String(task.taskId),
                    taskName: task.taskName || '',
                    timePreset: 'LAST_7D'
                  }
                })
              "
            >
              <template #icon>
                <icon-carbon-activity />
              </template>
              运行记录
            </NButton>
          </template>
          前往任务运维中心查看本融合任务的历史运行批次、翻译率与日志
        </NTooltip>
        <NTooltip v-if="canDryRun" trigger="hover">
          <template #trigger>
            <NButton size="small" quaternary :loading="loadingDryRun" @click="handleDryRun()">
              <template #icon>
                <icon-carbon-play />
              </template>
              试跑
            </NButton>
          </template>
          全量多表融合真库试跑（50 行抽样与分支守恒）
        </NTooltip>
        <NTooltip v-if="canEdit" trigger="hover">
          <template #trigger>
            <NButton size="small" quaternary :loading="loadingSql" @click="handleCompileSqlPreview">
              <template #icon>
                <icon-carbon-code />
              </template>
              SQL
            </NButton>
          </template>
          预览自动编译的 Apache Doris 3.x 分层 CTE 治理 SQL
        </NTooltip>
        <NTooltip v-if="canPublish" trigger="hover">
          <template #trigger>
            <NButton size="small" quaternary @click="openDdlOrPublish('ddl')">
              <template #icon>
                <icon-carbon-table-split />
              </template>
              建表
            </NButton>
          </template>
          一键建表或演进目标 Doris 标准表 DDL
        </NTooltip>
        <NButton v-if="canSave" size="small" secondary :loading="saving" @click="saveDraftInternal(false)">
          保存
        </NButton>
        <NButton v-if="canPublish" size="small" type="primary" @click="openDdlOrPublish('publish')">发布上线</NButton>
        <NButton
          v-if="canRun && task.currentVersion && task.currentVersion > 0"
          size="small"
          secondary
          type="success"
          :loading="runningNow"
          @click="handleRunTaskNow"
        >
          <template #icon>
            <icon-carbon-play />
          </template>
          运行
        </NButton>
      </div>
    </div>

    <!-- 统一工作区画布容器：顶部融合模式/工具条 + 条件参数条 + 冻结目标列 × 多分支融合矩阵 -->
    <div
      class="shrink-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <!-- 工具条第一排：左侧融合收敛分段控件 · 右侧目标表操作与视图筛选 -->
      <div
        class="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="text-[12px] font-medium text-slate-500 dark:text-neutral-400">收敛模式</span>
          <NRadioGroup v-model:value="fusionStrategy" size="small">
            <NRadioButton value="UNION_ALL_ONLY">事件汇聚</NRadioButton>
            <NRadioButton value="ROW_PRIORITY_DEDUP">行级去重</NRadioButton>
            <NRadioButton value="FIELD_SURVIVORSHIP">字段级黄金记录</NRadioButton>
          </NRadioGroup>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- 左侧目标表准入三入口（中性克制，统一尺寸） -->
          <div class="flex items-center gap-1">
            <NButton size="small" secondary @click="openFieldPicker('table')">
              <template #icon>
                <icon-carbon-add />
              </template>
              已标化表
            </NButton>
            <NButton size="small" quaternary @click="openFieldPicker('model')">逻辑模型</NButton>
            <NButton size="small" quaternary @click="openFieldPicker('element')">数据元库</NButton>
          </div>

          <div class="h-4 w-px bg-slate-200 dark:bg-neutral-700" />

          <div class="flex items-center gap-1.5 text-[12px] text-slate-600 dark:text-neutral-400">
            <span>公共列</span>
            <NSwitch v-model:value="task.includePublicCols" size="small" checked-value="1" unchecked-value="0" />
          </div>

          <div class="h-4 w-px bg-slate-200 dark:bg-neutral-700" />

          <NRadioGroup v-model:value="filterMode" size="small">
            <NRadioButton value="ALL">全部 {{ activeBizColumns.length }}</NRadioButton>
            <NRadioButton value="UNMAPPED">未映射 {{ unmappedRowCount }}</NRadioButton>
            <NRadioButton value="WARN">
              <NTooltip trigger="hover">
                <template #trigger>
                  <span>告警 {{ warnCellCount }}</span>
                </template>
                共 {{ warnCellCount }} 处分支级告警（涉及 {{ warnRowCount }} 个目标列），点击仅展示含告警的目标行
              </NTooltip>
            </NRadioButton>
          </NRadioGroup>
        </div>
      </div>

      <!-- 渐进式披露参数条：仅行级去重或字段级黄金记录模式展开（显式锁定宽度杜绝 Naive UI 100% 撑爆） -->
      <div
        v-if="fusionStrategy === 'ROW_PRIORITY_DEDUP' || isFieldSurvivorship"
        class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/35 px-3.5 py-2 dark:border-neutral-800 dark:bg-neutral-900/35"
      >
        <div class="flex flex-wrap items-center gap-3">
          <div class="flex items-center gap-1.5">
            <span class="whitespace-nowrap text-[12px] font-medium text-slate-500 dark:text-neutral-400">
              {{ isFieldSurvivorship ? '实体主键 (GROUP BY)' : '去重主键' }}
            </span>
            <NSelect
              v-model:value="dedupKeyCols"
              size="small"
              multiple
              filterable
              max-tag-count="responsive"
              :options="targetColSelectOptions"
              placeholder="选择实体主键列"
              :style="{ width: '240px' }"
            />
          </div>

          <div class="flex items-center gap-1.5">
            <span class="whitespace-nowrap text-[12px] text-slate-500 dark:text-neutral-400">
              {{ isFieldSurvivorship ? '默认排序列' : '同级排序列' }}
            </span>
            <NSelect
              v-model:value="dedupOrderCol"
              size="small"
              clearable
              :options="targetColSelectOptions"
              placeholder="默认分支事件时间"
              :style="{ width: '172px' }"
            />
          </div>

          <NSelect
            v-if="fusionStrategy === 'ROW_PRIORITY_DEDUP'"
            v-model:value="dedupOrderDir"
            size="small"
            :style="{ width: '104px' }"
            :options="[
              { label: '最新优先', value: 'DESC' },
              { label: '最早优先', value: 'ASC' }
            ]"
          />

          <NTooltip v-if="isFieldSurvivorship" trigger="hover">
            <template #trigger>
              <div class="flex items-center gap-1.5 text-[12px] text-slate-600 dark:text-neutral-400">
                <span>滤空主键</span>
                <NSwitch v-model:value="filterNullEntityKeys" size="small" />
              </div>
            </template>
            开启后自动剔除实体主键为空/空串的脏行（并计入守恒对账过滤数），避免无证记录被 GROUP BY 错误合为 1 条幽灵主档
          </NTooltip>
        </div>

        <div v-if="isFieldSurvivorship" class="flex items-center gap-1.5">
          <span class="whitespace-nowrap text-[12px] text-slate-500 dark:text-neutral-400">批量裁决</span>
          <NSelect
            :value="null"
            size="small"
            :options="survivorshipPolicyOptions"
            placeholder="套用至全部非主键列"
            :style="{ width: '164px' }"
            @update:value="val => applyBatchSurvivorshipPolicy(String(val))"
          />
        </div>
      </div>

      <!-- 核心可视化融合矩阵工作区：左列目标标准表 × 右侧多列 UNION 来源分支（每列可挂 JOIN） -->
      <NSpin :show="loading">
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-[12.5px]">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-50/95 dark:border-neutral-800 dark:bg-neutral-900">
                <!-- 左上角冻结表头：目标标准表（带细腻横向滚动阴影分割） -->
                <th
                  class="sticky left-0 z-20 border-r border-slate-200/90 bg-slate-50 px-3.5 py-3 text-left align-top shadow-[6px_0_12px_-8px_rgba(15,23,42,0.12)] dark:border-neutral-700 dark:bg-neutral-900"
                  :class="isFieldSurvivorship ? 'min-w-[608px] w-[608px]' : 'min-w-[436px] w-[436px]'"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div
                        class="flex items-center gap-2 text-[13px] font-semibold text-slate-800 dark:text-neutral-100"
                      >
                        <span>目标标准表结构</span>
                        <span
                          class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          <icon-carbon-checkmark-filled class="text-[11px]" />
                          100% 已审批 DE
                        </span>
                      </div>
                      <div class="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-neutral-400">
                        {{ task.targetDbName ? `${task.targetDbName}.` : ''
                        }}{{ task.targetTableName || '待设置表名' }} · {{ activeBizColumns.length }} 业务列
                      </div>
                    </div>
                    <NTooltip trigger="hover">
                      <template #trigger>
                        <button
                          type="button"
                          class="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-200/60 hover:text-primary dark:text-neutral-400 dark:hover:bg-neutral-800"
                          @click="openStandardCenterNewTab"
                        >
                          <span>注册新DE</span>
                          <icon-carbon-arrow-up-right class="text-[11px]" />
                        </button>
                      </template>
                      未在标准中心审批通过的字段严禁选用或提前占位，点击前往标准中心注册审批
                    </NTooltip>
                  </div>
                  <div
                    class="mt-3 grid items-center gap-2 border-t border-slate-200/70 pt-2 text-[11px] font-medium tracking-wide text-slate-400 dark:border-neutral-800"
                    :class="isFieldSurvivorship ? 'grid-cols-[142px_98px_124px_166px_32px]' : 'grid-cols-12'"
                  >
                    <span :class="isFieldSurvivorship ? '' : 'col-span-4'">主键 / 字段名</span>
                    <span :class="isFieldSurvivorship ? '' : 'col-span-3'">已审批数据元</span>
                    <span :class="isFieldSurvivorship ? '' : 'col-span-4'">Doris 类型</span>
                    <span v-if="isFieldSurvivorship">字段裁决策略</span>
                    <span class="text-right" :class="isFieldSurvivorship ? '' : 'col-span-1'">序</span>
                  </div>
                </th>

                <!-- 右侧各列：每一列是一张 UNION 来源分支表，3 层清晰架构 -->
                <th
                  v-for="(br, bIdx) in branches"
                  :key="br.branchCode"
                  class="group min-w-[292px] w-[292px] border-r border-slate-200/80 px-3 py-2.5 text-left align-top transition dark:border-neutral-800"
                  :class="br.enabled === '0' ? 'bg-slate-100/80 opacity-60 dark:bg-neutral-950' : ''"
                >
                  <!-- 第 1 层：优先级 + 分支标题 + 静默排序/启停/移除控件 -->
                  <div class="flex items-center justify-between gap-1.5">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="inline-flex h-5 shrink-0 items-center rounded bg-slate-800 px-1.5 font-mono text-[11px] font-semibold text-white dark:bg-neutral-200 dark:text-neutral-900"
                      >
                        P{{ br.priorityOrder }}
                      </span>
                      <span
                        class="truncate text-[13px] font-semibold text-slate-800 dark:text-neutral-100"
                        :title="br.branchName"
                      >
                        {{ br.branchName }}
                      </span>
                      <span
                        v-if="bIdx > 0"
                        class="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        UNION
                      </span>
                    </div>
                    <div class="flex shrink-0 items-center gap-0.5">
                      <NButton
                        size="tiny"
                        quaternary
                        aria-label="提高分支优先级"
                        :disabled="bIdx === 0"
                        @click="moveBranchPriority(bIdx, -1)"
                      >
                        <template #icon>
                          <icon-carbon-arrow-left />
                        </template>
                      </NButton>
                      <NButton
                        size="tiny"
                        quaternary
                        aria-label="降低分支优先级"
                        :disabled="bIdx === branches.length - 1"
                        @click="moveBranchPriority(bIdx, 1)"
                      >
                        <template #icon>
                          <icon-carbon-arrow-right />
                        </template>
                      </NButton>
                      <NSwitch
                        v-model:value="br.enabled"
                        size="small"
                        checked-value="1"
                        unchecked-value="0"
                        class="mx-0.5"
                        @update:value="refreshComplianceDebounced"
                      />
                      <NPopconfirm @positive-click="removeBranch(bIdx)">
                        <template #trigger>
                          <NButton size="tiny" quaternary aria-label="移除来源分支">
                            <template #icon>
                              <icon-carbon-close class="text-slate-400 hover:text-rose-500" />
                            </template>
                          </NButton>
                        </template>
                        移除来源分支「{{ br.branchName }}」及其映射格？
                      </NPopconfirm>
                    </div>
                  </div>

                  <!-- 第 2 层：主源表路径 + 克制圆点态（同库/跨源） -->
                  <div
                    class="mt-2 flex items-center justify-between gap-2 rounded-md bg-white px-2.5 py-1 ring-1 ring-slate-200/70 dark:bg-neutral-800/70 dark:ring-neutral-700/70"
                  >
                    <span
                      class="truncate font-mono text-[11px] text-slate-600 dark:text-neutral-300"
                      :title="`${br.mainDbName}.${br.mainTableName}`"
                    >
                      t0 · {{ br.mainDbName ? `${br.mainDbName}.` : '' }}{{ br.mainTableName }}
                    </span>
                    <span
                      class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium"
                      :class="
                        isBranchSameDoris(br)
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      "
                    >
                      <span
                        class="h-1.5 w-1.5 rounded-full"
                        :class="isBranchSameDoris(br) ? 'bg-emerald-500' : 'bg-amber-500'"
                      />
                      {{ isBranchSameDoris(br) ? '同库' : '跨源' }}
                    </span>
                  </div>

                  <!-- 第 3 层：分支拓扑胶囊（JOIN / 防膨胀 + WHERE 过滤，独占一行防挤压折行） -->
                  <div class="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      class="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition"
                      :class="
                        br.joinsJson.length > 0
                          ? 'border-sky-200 bg-sky-50/90 text-sky-700 hover:bg-sky-100/80 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                      "
                      @click="openBranchDrawer(br, 'join')"
                    >
                      <icon-carbon-flow-data class="shrink-0 text-[12px]" />
                      <span>{{ br.joinsJson.length > 0 ? `JOIN ${br.joinsJson.length}` : '+ 挂载 JOIN' }}</span>
                      <span
                        v-if="hasPreDedupJoin(br)"
                        class="ml-0.5 inline-flex items-center gap-0.5 border-l border-sky-200/90 pl-1.5 text-emerald-600 dark:border-sky-800 dark:text-emerald-400"
                        title="已开启 1:N 关联前去重防膨胀"
                      >
                        <icon-carbon-security class="shrink-0 text-[11px]" />
                        <span>防膨胀</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      class="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition"
                      :class="
                        br.whereConditionsJson.length > 0 || br.whereClause
                          ? 'border-amber-200 bg-amber-50/90 text-amber-700 hover:bg-amber-100/80 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                      "
                      @click="openBranchDrawer(br, 'where')"
                    >
                      <icon-carbon-filter class="shrink-0 text-[12px]" />
                      <span>过滤 {{ br.whereConditionsJson.length + (br.whereClause ? 1 : 0) }}</span>
                    </button>
                  </div>

                  <!-- 第 4 层：快捷操作（智能映射 / 单路试跑）+ 等宽覆盖率 -->
                  <div class="mt-1.5 flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1">
                      <NTooltip v-if="canEdit" trigger="hover">
                        <template #trigger>
                          <NButton
                            size="tiny"
                            quaternary
                            :loading="autoMappingBranchCode === br.branchCode"
                            @click="handleAutoMapBranch(br, true)"
                          >
                            <template #icon>
                              <icon-carbon-flash class="text-slate-600 dark:text-neutral-300" />
                            </template>
                            智能映射
                          </NButton>
                        </template>
                        基于 DE 与语义一键智能映射本分支全列
                      </NTooltip>
                      <NTooltip v-if="canDryRun" trigger="hover">
                        <template #trigger>
                          <NButton
                            size="tiny"
                            quaternary
                            :loading="dryRunningBranchCode === br.branchCode"
                            @click="handleDryRun(br)"
                          >
                            <template #icon>
                              <icon-carbon-play class="text-slate-600 dark:text-neutral-300" />
                            </template>
                            试跑
                          </NButton>
                        </template>
                        单独试跑本分支（20 行抽样并检测 JOIN 膨胀）
                      </NTooltip>
                    </div>
                    <span
                      class="shrink-0 whitespace-nowrap font-mono text-[11px] font-medium tabular-nums"
                      :class="
                        getBranchCoverage(br).total > 0 && getBranchCoverage(br).mapped === getBranchCoverage(br).total
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      "
                      title="本分支已映射目标字段比例"
                    >
                      {{ getBranchCoverage(br).mapped }}/{{ getBranchCoverage(br).total }}
                    </span>
                  </div>
                </th>

                <!-- 最右侧：纵向结构清晰的新增 UNION 分支虚线卡片 -->
                <th
                  class="min-w-[176px] w-[176px] bg-slate-50/40 p-2.5 text-center align-middle dark:bg-neutral-900/50"
                >
                  <button
                    type="button"
                    class="flex h-[116px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white/70 px-3 text-slate-600 transition hover:border-primary hover:bg-primary/5 hover:text-primary dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-300 dark:hover:border-primary"
                    @click="openAddBranchModal"
                  >
                    <span
                      class="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300"
                    >
                      <icon-carbon-add class="text-sm" />
                    </span>
                    <span class="text-[13px] font-semibold">新增来源表</span>
                    <span class="text-[11px] font-normal text-slate-400">纵向 UNION ALL 分支</span>
                  </button>
                </th>
              </tr>
            </thead>

            <tbody>
              <!-- 空目标字段引导行 -->
              <tr v-if="!visibleBizColumns.length">
                <td :colspan="branches.length + 2" class="py-14 text-center text-slate-400">
                  <div class="mb-3 text-[13px] font-medium text-slate-600 dark:text-neutral-300">
                    {{
                      activeBizColumns.length === 0
                        ? '第一步：从已审批标准表、逻辑模型或数据元库构建左侧目标标准表结构'
                        : '当前筛选条件下无匹配目标字段'
                    }}
                  </div>
                  <NSpace v-if="activeBizColumns.length === 0" justify="center" :size="8">
                    <NButton size="small" type="primary" @click="openFieldPicker('table')">+ 从已标化表选字段</NButton>
                    <NButton size="small" secondary @click="openFieldPicker('model')">+ 从逻辑模型导入</NButton>
                    <NButton size="small" secondary @click="openFieldPicker('element')">+ 从已审批数据元库选择</NButton>
                  </NSpace>
                </td>
              </tr>

              <!-- 矩阵数据行：柔和斑马纹提升跨列追踪可读性 -->
              <tr
                v-for="(col, cIdx) in visibleBizColumns"
                :key="`${col.targetColName}-${cIdx}`"
                class="border-b border-slate-100/90 transition-colors even:bg-slate-50/40 hover:bg-slate-100/50 dark:border-neutral-800/80 dark:even:bg-neutral-900/25 dark:hover:bg-neutral-800/40"
              >
                <!-- 左侧冻结目标列定义 -->
                <td
                  class="sticky left-0 z-10 border-r border-slate-200/90 bg-white px-3.5 py-2.5 shadow-[6px_0_12px_-8px_rgba(15,23,42,0.1)] dark:border-neutral-700 dark:bg-neutral-950"
                >
                  <div
                    class="grid items-center gap-2"
                    :class="isFieldSurvivorship ? 'grid-cols-[142px_98px_124px_166px_32px]' : 'grid-cols-12'"
                  >
                    <div class="flex items-center gap-1.5 min-w-0" :class="isFieldSurvivorship ? '' : 'col-span-4'">
                      <NTooltip trigger="hover">
                        <template #trigger>
                          <button
                            type="button"
                            :aria-label="col.isKeyCol === '1' ? '取消 Doris 主键' : '设为 Doris 排序主键'"
                            class="inline-flex h-5 shrink-0 cursor-pointer items-center justify-center rounded px-1.5 font-mono text-[10px] font-semibold tracking-tight transition"
                            :class="
                              col.isKeyCol === '1'
                                ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300/70 dark:bg-amber-900/40 dark:text-amber-300 dark:ring-amber-700/60'
                                : 'border border-slate-200 text-slate-300 hover:border-slate-300 hover:text-slate-500 dark:border-neutral-700 dark:text-neutral-600'
                            "
                            @click="toggleKeyCol(col)"
                          >
                            PK
                          </button>
                        </template>
                        {{ col.isKeyCol === '1' ? '已设为 Doris 排序主键 (Key)' : '点击设为 Doris 排序主键' }}
                      </NTooltip>
                      <NInput
                        v-model:value="col.targetColName"
                        size="tiny"
                        class="fusion-inline-input font-mono text-[12px]"
                        placeholder="列名"
                      />
                    </div>

                    <div class="min-w-0" :class="isFieldSurvivorship ? '' : 'col-span-3'">
                      <div
                        class="truncate text-[12.5px] font-medium text-slate-700 dark:text-neutral-200"
                        :title="col.deCnName || col.targetColComment"
                      >
                        {{ col.deCnName || col.targetColComment || '-' }}
                      </div>
                      <div
                        class="mt-0.5 flex items-center gap-0.5 truncate font-mono text-[11px] text-emerald-600 dark:text-emerald-400"
                      >
                        <icon-carbon-checkmark-filled class="shrink-0 text-[10px]" />
                        <span class="truncate">{{ col.deInternalId || `DE#${col.deId}` }}</span>
                      </div>
                    </div>

                    <div :class="isFieldSurvivorship ? '' : 'col-span-4'">
                      <NSelect
                        v-model:value="col.targetDataType"
                        size="tiny"
                        filterable
                        tag
                        :options="dorisTypePresets"
                      />
                    </div>

                    <!-- 二期：逐列黄金记录裁决策略（仅 FIELD_SURVIVORSHIP 显示） -->
                    <div v-if="isFieldSurvivorship" class="flex items-center gap-1 min-w-0">
                      <span
                        v-if="entityKeyLowerSet.has((col.targetColName || '').toLowerCase())"
                        class="inline-flex h-6 w-full items-center justify-center gap-1 rounded-md bg-amber-50 px-2 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-800/60"
                      >
                        <span class="font-mono text-[10px] font-bold">PK</span>
                        <span>实体主键 (GROUP BY)</span>
                      </span>
                      <template v-else>
                        <NSelect
                          :value="col.survivorshipPolicy || 'SOURCE_PRIORITY'"
                          size="tiny"
                          :options="survivorshipPolicyOptions"
                          class="flex-1 min-w-0"
                          @update:value="val => (col.survivorshipPolicy = String(val))"
                        />
                        <NPopover v-if="isOrderAwarePolicy(col.survivorshipPolicy)" trigger="click" placement="bottom">
                          <template #trigger>
                            <button
                              type="button"
                              aria-label="配置列级时间排序列"
                              class="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded transition"
                              :class="
                                col.survivorshipOrderCol
                                  ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
                                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-neutral-800'
                              "
                              :title="
                                col.survivorshipOrderCol
                                  ? `列专属排序列: ${col.survivorshipOrderCol}`
                                  : '可选：指定该列专属时间排序列'
                              "
                            >
                              <icon-carbon-time class="text-[13px]" />
                            </button>
                          </template>
                          <div class="w-56 space-y-1.5 text-xs">
                            <div class="font-medium text-slate-700 dark:text-neutral-200">
                              列级时间排序列覆写（可选）
                            </div>
                            <div class="text-[11px] text-neutral-400">留空则沿用全局排序列或各分支业务事件时间列</div>
                            <NSelect
                              :value="col.survivorshipOrderCol || null"
                              size="tiny"
                              clearable
                              filterable
                              :options="targetColSelectOptions"
                              placeholder="选择本表时间/版本列"
                              @update:value="val => (col.survivorshipOrderCol = val ? String(val) : '')"
                            />
                          </div>
                        </NPopover>
                      </template>
                    </div>

                    <div class="flex items-center justify-end gap-0.5" :class="isFieldSurvivorship ? '' : 'col-span-1'">
                      <button
                        type="button"
                        aria-label="上移字段"
                        class="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-neutral-800"
                        title="上移"
                        @click="moveTargetCol(cIdx, -1)"
                      >
                        <icon-mdi-arrow-up-thin class="text-sm" />
                      </button>
                      <button
                        type="button"
                        aria-label="移除字段"
                        class="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40"
                        title="移除字段"
                        @click="removeTargetCol(cIdx)"
                      >
                        <icon-carbon-close class="text-xs" />
                      </button>
                    </div>
                  </div>
                </td>

                <!-- 右侧各分支交叉单元格 -->
                <td
                  v-for="br in branches"
                  :key="`${col.targetColName}-${br.branchCode}`"
                  class="cursor-pointer border-r border-slate-100/90 px-3 py-2.5 align-middle transition hover:bg-primary/[0.04] dark:border-neutral-800/80"
                  :class="br.enabled === '0' ? 'opacity-45' : ''"
                  @click="openCellEditor(col, br)"
                >
                  <template v-if="getCell(col, br)">
                    <div class="flex items-center justify-between gap-2">
                      <!-- MAIN_COL -->
                      <div
                        v-if="getCell(col, br)?.mappingMode === 'MAIN_COL'"
                        class="flex items-center gap-1.5 min-w-0"
                      >
                        <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span class="truncate font-mono text-[12.5px] font-medium text-slate-800 dark:text-neutral-200">
                          {{ getCell(col, br)?.sourceTableAlias || 't0' }}.{{ getCell(col, br)?.sourceColName }}
                        </span>
                      </div>

                      <!-- JOIN_COL -->
                      <div
                        v-else-if="getCell(col, br)?.mappingMode === 'JOIN_COL'"
                        class="flex items-center gap-1.5 min-w-0"
                      >
                        <span
                          class="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/80 dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-800/60"
                        >
                          {{ getCell(col, br)?.sourceTableAlias }}
                        </span>
                        <span class="truncate font-mono text-[12.5px] font-medium text-sky-900 dark:text-sky-200">
                          {{ getCell(col, br)?.sourceColName }}
                        </span>
                      </div>

                      <!-- CONSTANT -->
                      <div
                        v-else-if="getCell(col, br)?.mappingMode === 'CONSTANT'"
                        class="flex items-center gap-1.5 min-w-0"
                      >
                        <span
                          class="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                        >
                          常量
                        </span>
                        <span class="truncate font-mono text-[12px] text-indigo-800 dark:text-indigo-300">
                          '{{ getCell(col, br)?.constantValue }}'
                        </span>
                      </div>

                      <!-- EXPRESSION -->
                      <div
                        v-else-if="getCell(col, br)?.mappingMode === 'EXPRESSION'"
                        class="flex items-center gap-1.5 min-w-0"
                      >
                        <span
                          class="shrink-0 rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 dark:bg-purple-950/50 dark:text-purple-300"
                        >
                          表达式
                        </span>
                        <span class="truncate font-mono text-[11.5px] text-purple-800 dark:text-purple-300">
                          {{ getCell(col, br)?.expressionSql }}
                        </span>
                      </div>

                      <!-- NULL_VAL -->
                      <div
                        v-else-if="getCell(col, br)?.mappingMode === 'NULL_VAL'"
                        class="flex items-center gap-1.5 text-[12px] text-slate-400 italic"
                      >
                        <span class="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-neutral-600" />
                        <span>NULL (置空)</span>
                      </div>

                      <!-- UNMAPPED -->
                      <div
                        v-else
                        class="w-full rounded-md border border-dashed border-slate-200 px-2 py-1 text-center text-[11px] text-slate-400 transition hover:border-primary/60 hover:text-primary dark:border-neutral-700"
                      >
                        + 配置映射
                      </div>

                      <!-- 类型转换 / 预警角标（克制轻提示） -->
                      <div class="flex shrink-0 items-center gap-1">
                        <NTooltip
                          v-if="['WARN', 'ERROR'].includes(getCell(col, br)?.validationStatus || '')"
                          trigger="hover"
                        >
                          <template #trigger>
                            <span
                              class="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium"
                              :class="
                                getCell(col, br)?.validationStatus === 'ERROR'
                                  ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300'
                                  : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300'
                              "
                            >
                              <icon-carbon-warning-alt class="text-[10px]" />
                              {{ getCell(col, br)?.validationStatus === 'ERROR' ? '冲突' : 'CAST' }}
                            </span>
                          </template>
                          {{ getCell(col, br)?.validationMsg }}
                        </NTooltip>
                        <span
                          v-else-if="getCell(col, br)?.castNeeded === '1'"
                          class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-neutral-800 dark:text-neutral-400"
                        >
                          CAST
                        </span>
                      </div>
                    </div>
                  </template>

                  <div
                    v-else
                    class="w-full rounded-md border border-dashed border-slate-200 px-2 py-1 text-center text-[11px] text-slate-400 transition hover:border-primary/60 hover:text-primary dark:border-neutral-700"
                  >
                    + 点击映射
                  </div>
                </td>

                <!-- 占位末列 -->
                <td class="bg-slate-50/25 dark:bg-neutral-900/25" />
              </tr>

              <!-- 可展开的 GA/DSJ 240 六大系统公共列托管行 -->
              <tr v-if="task.includePublicCols !== '0'" class="bg-slate-50/75 dark:bg-neutral-900/50">
                <td
                  :colspan="branches.length + 2"
                  class="cursor-pointer px-3.5 py-2 text-[11.5px] text-slate-500 transition hover:text-slate-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                  @click="showPublicFooter = !showPublicFooter"
                >
                  <div class="flex items-center gap-1.5">
                    <icon-carbon-chevron-down v-if="showPublicFooter" class="text-xs" />
                    <icon-carbon-chevron-right v-else class="text-xs" />
                    <span>公共管理列</span>
                  </div>
                </td>
              </tr>
              <template v-if="task.includePublicCols !== '0' && showPublicFooter">
                <tr
                  v-for="pub in sixPublicCols"
                  :key="pub.name"
                  class="border-t border-slate-100 bg-slate-50/40 text-[11.5px] text-slate-500 dark:border-neutral-800 dark:bg-neutral-900/30 dark:text-neutral-400"
                >
                  <td
                    class="sticky left-0 z-10 border-r border-slate-200/90 bg-slate-50 px-3.5 py-1.5 font-mono shadow-[6px_0_12px_-8px_rgba(15,23,42,0.08)] dark:border-neutral-700 dark:bg-neutral-900"
                  >
                    <span class="font-semibold text-slate-700 dark:text-neutral-200">{{ pub.name }}</span>
                    · {{ pub.comment }} ({{ pub.type }})
                  </td>
                  <td :colspan="branches.length + 1" class="px-3.5 py-1.5 italic text-slate-400">
                    系统自动生成：{{ pub.expr }}
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </NSpin>
    </div>

    <!-- 弹窗 1：新增右侧 UNION 来源分支表 -->
    <NModal
      v-model:show="addBranchModalShow"
      preset="card"
      title="新增来源分支表 (UNION ALL)"
      :style="{ width: '560px' }"
    >
      <NForm label-placement="top" size="small">
        <NFormItem label="选择来源主表（优先展示同实例 Doris 标准化表，也支持跨源桥接）" required>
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
        <NFormItem label="添加后立即按 DE 自动智能映射整列">
          <NSwitch v-model:value="addBranchAutoMap" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="addBranchModalShow = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmAddBranch">确认新增分支</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 弹窗 2：目标融合表基础与安全属性配置 -->
    <NModal
      v-model:show="targetMetaModalShow"
      preset="card"
      title="目标主题标准表与公安治理属性"
      :style="{ width: '640px' }"
    >
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-2 gap-3">
          <NFormItem label="目标 Doris 数据源" required>
            <NSelect
              v-model:value="task.targetDsId"
              filterable
              :options="dorisDsSelectOptions"
              @update:value="handleTargetDsChange"
            />
          </NFormItem>
          <NFormItem label="目标 Doris 数据库" required>
            <NSelect v-model:value="task.targetDbName" filterable tag :options="dorisDbSelectOptions" />
          </NFormItem>
          <NFormItem label="目标物理表名 (snake_case)" required>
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
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" type="primary" @click="targetMetaModalShow = false">完成配置</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 弹窗 3：合表安全风控详情 -->
    <NModal
      v-model:show="complianceModalShow"
      preset="card"
      title="设计态实时多表合表安全风控报告"
      :style="{ width: '680px' }"
    >
      <div v-if="compliance" class="space-y-3 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 dark:bg-neutral-900">
          <div class="space-y-1">
            <div>
              参与融合上游源表数：
              <strong>{{ compliance.sourceTableCount }}</strong>
              张
            </div>
            <div>
              按就高原则推荐最低密级：
              <NTag size="tiny" type="warning">{{ compliance.recommendedSensitivityLevel }}</NTag>
              · 推荐获取方式：
              <NTag size="tiny" type="info">{{ compliance.recommendedAcquireMode }}</NTag>
            </div>
          </div>
          <NButton size="small" type="primary" secondary @click="applyRecommendedSecurity">
            一键采用推荐就高密级与获取方式
          </NButton>
        </div>

        <NAlert v-if="!compliance.findings.length" type="success" :bordered="false">
          当前多表融合方案满足敏感级别就高继承、侦控手段防外溢及合表 18 项关联推导安全校验！
        </NAlert>
        <div v-else class="space-y-2">
          <NAlert
            v-for="(f, idx) in compliance.findings"
            :key="idx"
            :type="f.riskLevel === 'HIGH' ? 'error' : 'warning'"
            :title="f.riskTitle"
            :bordered="false"
          >
            {{ f.riskSummary }}
          </NAlert>
        </div>
      </div>
      <NEmpty v-else description="请先在右侧新增至少 1 条来源分支表以触发实时合表安全评估" />
    </NModal>

    <!-- 4 个按需滑出抽屉/弹窗组件 -->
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
  </div>
</template>

<style scoped>
/* 苹果桌面文档标题与矩阵单元格静默无框编辑态（悬停/聚焦显式浮出边框） */
.fusion-doc-title :deep(.n-input__input-el) {
  font-size: 14px;
  font-weight: 600;
}
.fusion-doc-title :deep(.n-input__border),
.fusion-inline-input :deep(.n-input__border) {
  border-color: transparent;
}
.fusion-doc-title:hover :deep(.n-input__border),
.fusion-inline-input:hover :deep(.n-input__border) {
  border-color: rgba(148, 163, 184, 0.45);
}
.fusion-doc-title :deep(.n-input-wrapper),
.fusion-inline-input :deep(.n-input-wrapper) {
  padding-left: 6px;
  padding-right: 6px;
}
</style>
