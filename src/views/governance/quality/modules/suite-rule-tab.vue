<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { NButton, NPopconfirm, NSpace, NSwitch, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchBatchCommitDeriveDqcRules,
  fetchCommitDeriveDqcRules,
  fetchDeleteDqcRule,
  fetchDeleteDqcSuite,
  fetchDryRunDqcRule,
  fetchGetDqcRulePage,
  fetchGetDqcSuiteDetail,
  fetchGetDqcSuitePage,
  fetchPreviewDeriveDqcRules,
  fetchRunDqcSuiteNow,
  fetchSaveDqcRule,
  fetchSaveDqcSuite,
  fetchToggleDqcRule,
  fetchToggleDqcSuiteSchedule
} from '@/service/api/governance';
import { fetchCatalogTables, fetchGetTableDetail } from '@/service/api/metadata';

defineOptions({ name: 'SuiteRuleTab' });

const props = defineProps<{
  datasources: Api.Metadata.CatalogTreeNode[];
  templates: Api.GovernanceQuality.RuleTemplate[];
  canEdit: boolean;
  canRun: boolean;
  canDerive: boolean;
  canRemove: boolean;
  initialTableId?: CommonType.IdType | null;
}>();

const emit = defineEmits<{
  (e: 'changed'): void;
  (e: 'viewExecution', execId: CommonType.IdType): void;
}>();

const dimLabels: Record<string, string> = {
  COMPLETENESS: '完整性',
  VALIDITY: '有效性',
  ACCURACY: '正确性',
  UNIQUENESS: '唯一性',
  TIMELINESS: '及时性',
  BUSINESS_LOGIC: '业务合理性'
};

// ==================== 1. 检查集列表 ====================
const subMode = ref<'suites' | 'rules'>('suites');
const suiteLoading = ref(false);
const suiteTypeFilter = ref<string | null>(null);
const suiteDsFilter = ref<CommonType.IdType | null>(null);
const suiteKeyword = ref('');
const suiteRows = ref<Api.GovernanceQuality.Suite[]>([]);
const suitePage = ref(1);
const suiteTotal = ref(0);
const runningSuiteId = ref<CommonType.IdType | null>(null);

const selectedSuite = ref<Api.GovernanceQuality.Suite | null>(null);
const suiteDetailDrawer = ref(false);
const suiteDetailLoading = ref(false);

// ==================== 2. 全部规则列表 ====================
const ruleLoading = ref(false);
const ruleDsFilter = ref<CommonType.IdType | null>(null);
const ruleTableFilter = ref<CommonType.IdType | null>(null);
const ruleDimFilter = ref<string | null>(null);
const ruleKeyword = ref('');
const ruleRows = ref<Api.GovernanceQuality.Rule[]>([]);
const rulePage = ref(1);
const ruleTotal = ref(0);

// ==================== 3. 新建/编辑检查集三步向导 ====================
const suiteModalVisible = ref(false);
const suiteSaving = ref(false);
const suiteStep = ref(1);
const suiteTables = ref<Array<{ label: string; value: CommonType.IdType }>>([]);
const suiteForm = ref<Api.GovernanceQuality.SuiteSaveParams>({
  suiteName: '',
  suiteType: 'BASIC',
  dsId: null,
  tableId: null,
  sampleMode: 'FULL',
  sampleLimit: 100000,
  sampleRatio: 100,
  sampleTimeCol: '',
  sampleWindowHours: 24,
  cronExpr: '0 0 2 * * ?',
  scheduleEnabled: '0',
  sampleRetentionDays: 7,
  alertEnabled: '1',
  alertChannels: 'PAGE',
  alertReceivers: '',
  remark: '',
  ruleIds: []
});
const allSelectableRules = ref<Array<{ label: string; value: CommonType.IdType }>>([]);

// ==================== 4. 新建/编辑规则弹窗 + 动态参数表单 + 在线试运行 ====================
const ruleModalVisible = ref(false);
const ruleSaving = ref(false);
const ruleTables = ref<Array<{ label: string; value: CommonType.IdType }>>([]);
const ruleCols = ref<Array<{ label: string; value: string; columnId: CommonType.IdType }>>([]);
const ruleParamValues = ref<Record<string, any>>({});
const ruleForm = ref<Api.GovernanceQuality.RuleSaveParams>({
  suiteId: null,
  templateCode: 'COL_NOT_BLANK',
  dsId: '',
  tableId: '',
  columnId: null,
  columnName: '',
  ruleName: '',
  dimensionColumn: '',
  expectedType: 'TABLE_TOTAL_ROWS',
  expectedValue: null,
  formulaType: 'PERCENTAGE',
  operatorType: 'LTE',
  warnThreshold: 1,
  failThreshold: 5,
  alertMode: 'ON_EXCEED',
  weight: 10,
  autoCloseIncident: '1',
  enabled: '1',
  errDescription: '',
  fixSuggestion: ''
});

const dryRunning = ref(false);
const dryRunResult = ref<Api.GovernanceQuality.DryRunResult | null>(null);

// ==================== 5. 一键从数据标准与目录派生规则弹窗 ====================
const deriveModalVisible = ref(false);
const deriveDsId = ref<CommonType.IdType | null>(null);
const deriveTableId = ref<CommonType.IdType | null>(null);
const deriveTables = ref<Array<{ label: string; value: CommonType.IdType }>>([]);
const derivePreviewLoading = ref(false);
const deriveCommitting = ref(false);
const batchDerivingAll = ref(false);
const deriveCandidates = ref<Api.GovernanceQuality.DerivePreviewItem[]>([]);
const deriveCheckedKeys = ref<string[]>([]);

const dsOptions = computed(() =>
  props.datasources.map(d => ({
    label: `${d.label} (${d.dsType || 'JDBC'})`,
    value: d.id
  }))
);

const activeTemplate = computed(
  () => props.templates.find(t => t.templateCode === ruleForm.value.templateCode) || null
);

const dynamicParamSchema = computed<Api.GovernanceQuality.ParamSchemaField[]>(() => {
  if (!activeTemplate.value?.paramSchemaJson) return [];
  try {
    const parsed = JSON.parse(activeTemplate.value.paramSchemaJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});

const templateOptions = computed(() =>
  props.templates.map(t => ({
    label: `[${dimLabels[t.dimensionCode] || t.dimensionCode}] ${t.templateName}`,
    value: t.templateCode
  }))
);

const dryRunSampleColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const rows = dryRunResult.value?.samples || [];
  if (!rows.length) return [];
  const metaMap = new Map((dryRunResult.value?.columns || []).map(c => [c.columnName.toLowerCase(), c.columnComment]));
  return Object.keys(rows[0]).map(colKey => ({
    key: colKey,
    minWidth: 130,
    ellipsis: { tooltip: true },
    title: () =>
      h('div', { class: 'leading-tight' }, [
        h('div', { class: 'text-12px font-600' }, colKey),
        metaMap.get(colKey.toLowerCase())
          ? h('div', { class: 'text-11px text-slate-400 font-400' }, metaMap.get(colKey.toLowerCase()))
          : null
      ])
  }));
});

async function loadTablesByDs(dsId: CommonType.IdType | null | undefined, target: 'suite' | 'rule' | 'derive') {
  if (!dsId) {
    if (target === 'suite') suiteTables.value = [];
    if (target === 'rule') ruleTables.value = [];
    if (target === 'derive') deriveTables.value = [];
    return;
  }
  const { data, error } = await fetchCatalogTables({ dsId, pageNum: 1, pageSize: 200 });
  const opts =
    !error && data?.rows
      ? data.rows.map(t => ({
          label: `${t.tableName}${t.businessComment ? ` (${t.businessComment})` : ''}`,
          value: t.tableId
        }))
      : [];
  if (target === 'suite') suiteTables.value = opts;
  if (target === 'rule') ruleTables.value = opts;
  if (target === 'derive') deriveTables.value = opts;
}

async function loadColumnsByTable(tableId: CommonType.IdType | null | undefined) {
  if (!tableId) {
    ruleCols.value = [];
    return;
  }
  const { data, error } = await fetchGetTableDetail(tableId);
  if (!error && data?.columns) {
    ruleCols.value = data.columns.map(c => ({
      label: `${c.columnName}${c.businessComment || c.sourceComment ? ` · ${c.businessComment || c.sourceComment}` : ''}`,
      value: c.columnName,
      columnId: c.columnId
    }));
  } else {
    ruleCols.value = [];
  }
}

async function loadSuites() {
  suiteLoading.value = true;
  try {
    const { data, error } = await fetchGetDqcSuitePage({
      suiteType: suiteTypeFilter.value || undefined,
      dsId: suiteDsFilter.value || undefined,
      keyword: suiteKeyword.value || undefined,
      pageNum: suitePage.value,
      pageSize: 10
    });
    if (!error && data) {
      suiteRows.value = data.rows || [];
      suiteTotal.value = Number(data.total || 0);
    }
  } finally {
    suiteLoading.value = false;
  }
}

async function loadRules() {
  ruleLoading.value = true;
  try {
    const { data, error } = await fetchGetDqcRulePage({
      dsId: ruleDsFilter.value || undefined,
      tableId: ruleTableFilter.value || undefined,
      dimensionCode: ruleDimFilter.value || undefined,
      keyword: ruleKeyword.value || undefined,
      pageNum: rulePage.value,
      pageSize: 12
    });
    if (!error && data) {
      ruleRows.value = data.rows || [];
      ruleTotal.value = Number(data.total || 0);
    }
  } finally {
    ruleLoading.value = false;
  }
}

async function openSuiteDetail(suiteId: CommonType.IdType) {
  suiteDetailDrawer.value = true;
  suiteDetailLoading.value = true;
  try {
    const { data, error } = await fetchGetDqcSuiteDetail(suiteId);
    if (!error && data) {
      selectedSuite.value = data;
    }
  } finally {
    suiteDetailLoading.value = false;
  }
}

async function handleRunSuite(suiteId: CommonType.IdType) {
  runningSuiteId.value = suiteId;
  try {
    const { data, error } = await fetchRunDqcSuiteNow(suiteId);
    if (!error && data) {
      window.$message?.success(
        `检核完成：得分 ${Number(data.execution.score).toFixed(1)} · ${data.pushdownCompressionDesc}`
      );
      await loadSuites();
      emit('changed');
      emit('viewExecution', data.execution.execId);
    }
  } finally {
    runningSuiteId.value = null;
  }
}

async function handleToggleSuiteSchedule(row: Api.GovernanceQuality.Suite, val: boolean) {
  const { error } = await fetchToggleDqcSuiteSchedule(row.suiteId, val ? '1' : '0');
  if (!error) {
    window.$message?.success(val ? '定时周期调度已开启' : '定时调度已暂停');
    loadSuites();
    emit('changed');
  }
}

async function handleDeleteSuite(suiteId: CommonType.IdType) {
  const { error } = await fetchDeleteDqcSuite(suiteId);
  if (!error) {
    window.$message?.success('检查集已删除');
    loadSuites();
    emit('changed');
  }
}

async function openCreateSuite(editRow?: Api.GovernanceQuality.Suite) {
  suiteStep.value = 1;
  if (editRow) {
    const { data } = await fetchGetDqcSuiteDetail(editRow.suiteId);
    const src = data || editRow;
    suiteForm.value = {
      suiteId: src.suiteId,
      suiteCode: src.suiteCode,
      suiteName: src.suiteName,
      suiteType: src.suiteType,
      dsId: src.dsId || null,
      tableId: src.tableId || null,
      sampleMode: src.sampleMode || 'FULL',
      sampleLimit: src.sampleLimit || 100000,
      sampleRatio: src.sampleRatio || 100,
      sampleTimeCol: src.sampleTimeCol || '',
      sampleWindowHours: src.sampleWindowHours || 24,
      cronExpr: src.cronExpr || '0 0 2 * * ?',
      scheduleEnabled: src.scheduleEnabled || '0',
      sampleRetentionDays: src.sampleRetentionDays || 7,
      alertEnabled: src.alertEnabled || '1',
      alertChannels: src.alertChannels || 'PAGE',
      alertReceivers: src.alertReceivers || '',
      remark: src.remark || '',
      ruleIds: (src.rules || []).map(r => r.ruleId)
    };
    if (src.dsId) await loadTablesByDs(src.dsId, 'suite');
  } else {
    suiteForm.value = {
      suiteId: null,
      suiteName: '',
      suiteType: 'BASIC',
      dsId: props.datasources[0]?.id || null,
      tableId: null,
      sampleMode: 'FULL',
      sampleLimit: 100000,
      sampleRatio: 100,
      sampleTimeCol: '',
      sampleWindowHours: 24,
      cronExpr: '0 0 2 * * ?',
      scheduleEnabled: '0',
      sampleRetentionDays: 7,
      alertEnabled: '1',
      alertChannels: 'PAGE',
      alertReceivers: '',
      remark: '',
      ruleIds: []
    };
    if (suiteForm.value.dsId) await loadTablesByDs(suiteForm.value.dsId, 'suite');
  }
  const { data: rData } = await fetchGetDqcRulePage({ pageNum: 1, pageSize: 200 });
  allSelectableRules.value = (rData?.rows || []).map(r => ({
    label: `[${r.tableName}${r.columnName ? `.${r.columnName}` : ''}] ${r.ruleName}`,
    value: r.ruleId
  }));
  suiteModalVisible.value = true;
}

async function handleSaveSuite() {
  if (!suiteForm.value.suiteName?.trim()) {
    window.$message?.warning('请输入检查集名称');
    return;
  }
  suiteSaving.value = true;
  try {
    const { error } = await fetchSaveDqcSuite(suiteForm.value);
    if (!error) {
      window.$message?.success('检查集保存成功');
      suiteModalVisible.value = false;
      loadSuites();
      emit('changed');
    }
  } finally {
    suiteSaving.value = false;
  }
}

async function openCreateRule(options?: {
  suite?: Api.GovernanceQuality.Suite;
  editRule?: Api.GovernanceQuality.Rule;
}) {
  dryRunResult.value = null;
  if (options?.editRule) {
    const r = options.editRule;
    ruleForm.value = {
      ruleId: r.ruleId,
      suiteId: options?.suite?.suiteId || null,
      ruleCode: r.ruleCode,
      ruleName: r.ruleName,
      templateCode: r.templateCode,
      dsId: r.dsId,
      tableId: r.tableId,
      columnId: r.columnId || null,
      columnName: r.columnName || '',
      dimensionColumn: r.dimensionColumn || '',
      expectedType: r.expectedType,
      expectedValue: r.expectedValue ?? null,
      formulaType: r.formulaType,
      operatorType: r.operatorType,
      warnThreshold: r.warnThreshold ?? null,
      failThreshold: r.failThreshold,
      alertMode: r.alertMode || 'ON_EXCEED',
      weight: r.weight || 10,
      autoCloseIncident: r.autoCloseIncident || '1',
      enabled: r.enabled || '1',
      errDescription: r.errDescription || '',
      fixSuggestion: r.fixSuggestion || ''
    };
    try {
      ruleParamValues.value = JSON.parse(r.paramsJson || '{}');
    } catch {
      ruleParamValues.value = {};
    }
    await loadTablesByDs(r.dsId, 'rule');
    await loadColumnsByTable(r.tableId);
  } else {
    const initDs = options?.suite?.dsId || props.datasources[0]?.id || '';
    const initTable = options?.suite?.tableId || '';
    ruleForm.value = {
      ruleId: null,
      suiteId: options?.suite?.suiteId || null,
      templateCode: 'COL_NOT_BLANK',
      dsId: initDs,
      tableId: initTable,
      columnId: null,
      columnName: '',
      ruleName: '',
      dimensionColumn: '',
      expectedType: 'TABLE_TOTAL_ROWS',
      expectedValue: null,
      formulaType: 'PERCENTAGE',
      operatorType: 'LTE',
      warnThreshold: 1,
      failThreshold: 5,
      alertMode: 'ON_EXCEED',
      weight: 10,
      autoCloseIncident: '1',
      enabled: '1',
      errDescription: '',
      fixSuggestion: ''
    };
    ruleParamValues.value = {};
    if (initDs) await loadTablesByDs(initDs, 'rule');
    if (initTable) await loadColumnsByTable(initTable);
  }
  ruleModalVisible.value = true;
}

function handleTemplateChanged(tplCode: string) {
  const tpl = props.templates.find(t => t.templateCode === tplCode);
  if (!tpl) return;
  ruleForm.value.expectedType = tpl.defaultExpectedType;
  ruleForm.value.formulaType = tpl.defaultFormulaType;
  ruleForm.value.operatorType = tpl.defaultOperator;
  ruleForm.value.warnThreshold = tpl.defaultWarnThreshold ?? null;
  ruleForm.value.failThreshold = tpl.defaultFailThreshold;
  ruleParamValues.value = {};
  dryRunResult.value = null;
}

async function handleDryRunRule() {
  if (!ruleForm.value.dsId || !ruleForm.value.tableId) {
    window.$message?.warning('请先选择目标数据源与物理表');
    return;
  }
  dryRunning.value = true;
  try {
    const { data, error } = await fetchDryRunDqcRule({
      dsId: ruleForm.value.dsId,
      tableId: ruleForm.value.tableId,
      templateCode: ruleForm.value.templateCode,
      columnName: ruleForm.value.columnName,
      paramsJson: JSON.stringify(ruleParamValues.value || {}),
      dimensionColumn: ruleForm.value.dimensionColumn,
      expectedType: ruleForm.value.expectedType,
      expectedValue: ruleForm.value.expectedValue,
      formulaType: ruleForm.value.formulaType,
      operatorType: ruleForm.value.operatorType,
      warnThreshold: ruleForm.value.warnThreshold,
      failThreshold: ruleForm.value.failThreshold,
      alertMode: ruleForm.value.alertMode,
      sampleLimit: 50000
    });
    if (!error && data) {
      dryRunResult.value = data;
    }
  } finally {
    dryRunning.value = false;
  }
}

async function handleSaveRule() {
  if (!ruleForm.value.dsId || !ruleForm.value.tableId) {
    window.$message?.warning('请先选择数据源与物理表');
    return;
  }
  const matchedCol = ruleCols.value.find(c => c.value === ruleForm.value.columnName);
  ruleForm.value.columnId = matchedCol?.columnId || null;
  ruleForm.value.paramsJson = JSON.stringify(ruleParamValues.value || {});
  ruleSaving.value = true;
  try {
    const { error } = await fetchSaveDqcRule(ruleForm.value);
    if (!error) {
      window.$message?.success('质量规则保存成功');
      ruleModalVisible.value = false;
      loadRules();
      loadSuites();
      if (selectedSuite.value && suiteDetailDrawer.value) {
        openSuiteDetail(selectedSuite.value.suiteId);
      }
      emit('changed');
    }
  } finally {
    ruleSaving.value = false;
  }
}

async function handleToggleRule(row: Api.GovernanceQuality.Rule, val: boolean) {
  const { error } = await fetchToggleDqcRule(row.ruleId, val ? '1' : '0');
  if (!error) {
    loadRules();
    emit('changed');
  }
}

async function handleDeleteRule(ruleId: CommonType.IdType) {
  const { error } = await fetchDeleteDqcRule(ruleId);
  if (!error) {
    window.$message?.success('规则已删除');
    loadRules();
    loadSuites();
    if (selectedSuite.value && suiteDetailDrawer.value) {
      openSuiteDetail(selectedSuite.value.suiteId);
    }
    emit('changed');
  }
}

// ==================== 一键派生向导 ====================
async function openDeriveModal() {
  deriveCandidates.value = [];
  deriveCheckedKeys.value = [];
  deriveDsId.value = props.datasources[0]?.id || null;
  deriveTableId.value = null;
  if (deriveDsId.value) await loadTablesByDs(deriveDsId.value, 'derive');
  deriveModalVisible.value = true;
}

async function handlePreviewDerive() {
  if (!deriveTableId.value) {
    window.$message?.warning('请选择需要派生质量规则的物理表');
    return;
  }
  derivePreviewLoading.value = true;
  try {
    const { data, error } = await fetchPreviewDeriveDqcRules({
      dsId: deriveDsId.value,
      tableId: deriveTableId.value,
      includeCatalogRequired: true,
      includePkUnique: true
    });
    if (!error && data) {
      deriveCandidates.value = data;
      deriveCheckedKeys.value = data.filter(i => !i.alreadyExists).map(i => i.candidateKey);
    }
  } finally {
    derivePreviewLoading.value = false;
  }
}

async function handleBatchDeriveCatalogs() {
  batchDerivingAll.value = true;
  try {
    const { data, error } = await fetchBatchCommitDeriveDqcRules({});
    if (!error && data) {
      if (data.processedTables === 0) {
        window.$message?.info(data.message || '全部已上架目录表均已配置基础检查集');
      } else {
        window.$message?.success(
          `目录级批量派生完成：覆盖 ${data.processedTables} 张表，新增 ${data.createdRules} 条质量规则`
        );
      }
      deriveModalVisible.value = false;
      loadSuites();
      loadRules();
      emit('changed');
    }
  } finally {
    batchDerivingAll.value = false;
  }
}

async function handleCommitDerive() {
  if (!deriveTableId.value || !deriveCheckedKeys.value.length) {
    window.$message?.warning('请至少勾选一条待派生规则');
    return;
  }
  deriveCommitting.value = true;
  try {
    const { data, error } = await fetchCommitDeriveDqcRules({
      dsId: deriveDsId.value,
      tableId: deriveTableId.value,
      includeCatalogRequired: true,
      includePkUnique: true,
      selectedKeys: deriveCheckedKeys.value
    });
    if (!error && data) {
      window.$message?.success(`一键派生成功：新增 ${data.createdCount} 条质量规则并自动绑定检查集`);
      deriveModalVisible.value = false;
      loadSuites();
      loadRules();
      emit('changed');
    }
  } finally {
    deriveCommitting.value = false;
  }
}

const suiteColumns: DataTableColumns<Api.GovernanceQuality.Suite> = [
  {
    title: '检查集名称',
    key: 'suiteName',
    minWidth: 200,
    render: row =>
      h('div', {}, [
        h(
          'button',
          {
            type: 'button',
            class:
              'cursor-pointer border-none bg-transparent p-0 text-left text-13px font-600 text-blue-600 hover:underline dark:text-sky-400',
            onClick: () => openSuiteDetail(row.suiteId)
          },
          row.suiteName
        ),
        h('div', { class: 'text-11px text-slate-400' }, `${row.suiteCode}${row.tableName ? ` · ${row.tableName}` : ''}`)
      ])
  },
  {
    title: '模式',
    key: 'suiteType',
    width: 112,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.suiteType === 'LOGICAL' ? 'warning' : 'info' },
        { default: () => (row.suiteType === 'LOGICAL' ? '跨表考核集' : '表级基础集') }
      )
  },
  {
    title: '规则数',
    key: 'ruleCount',
    width: 90,
    align: 'right',
    render: row => `${row.enabledRuleCount ?? 0} / ${row.ruleCount ?? 0}`
  },
  {
    title: '采样与销毁',
    key: 'sampleMode',
    width: 145,
    render: row => `${row.sampleMode} · 样例留存 ${row.sampleRetentionDays}天`
  },
  {
    title: '最近质量分',
    key: 'lastScore',
    width: 105,
    align: 'right',
    render: row =>
      row.lastScore !== null && row.lastScore !== undefined
        ? h(
            'span',
            {
              class:
                Number(row.lastScore) < 80
                  ? 'text-rose-600 font-700 tabular-nums'
                  : Number(row.lastScore) < 90
                    ? 'text-amber-600 font-700 tabular-nums'
                    : 'text-emerald-600 font-700 tabular-nums'
            },
            `${Number(row.lastScore).toFixed(1)}`
          )
        : '—'
  },
  {
    title: '定时调度',
    key: 'scheduleEnabled',
    width: 95,
    render: row =>
      h(NSwitch, {
        size: 'small',
        value: row.scheduleEnabled === '1',
        disabled: !props.canEdit,
        'onUpdate:value': (v: boolean) => handleToggleSuiteSchedule(row, v)
      })
  },
  {
    title: '操作',
    key: 'actions',
    width: 220,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 6 }, () => [
        props.canRun
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'primary',
                loading: runningSuiteId.value === row.suiteId,
                onClick: () => handleRunSuite(row.suiteId)
              },
              { default: () => '立即执行' }
            )
          : null,
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openSuiteDetail(row.suiteId) },
          { default: () => '规则' }
        ),
        props.canEdit
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, onClick: () => openCreateSuite(row) },
              { default: () => '编辑' }
            )
          : null,
        props.canRemove
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handleDeleteSuite(row.suiteId) },
              {
                trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
                default: () => '确认删除该检查集吗？'
              }
            )
          : null
      ])
  }
];

const ruleColumns: DataTableColumns<Api.GovernanceQuality.Rule> = [
  {
    title: '规则名称',
    key: 'ruleName',
    minWidth: 210,
    render: row =>
      h('div', {}, [
        h('div', { class: 'text-13px font-500 text-slate-800 dark:text-slate-100' }, row.ruleName),
        h(
          'div',
          { class: 'text-11px text-slate-400' },
          `${row.tableName}${row.columnName ? `.${row.columnName}` : ''} · ${row.templateCode}`
        )
      ])
  },
  {
    title: '质量维度',
    key: 'dimensionCode',
    width: 96,
    render: row =>
      h(NTag, { size: 'small', bordered: false }, { default: () => dimLabels[row.dimensionCode] || row.dimensionCode })
  },
  {
    title: '来源',
    key: 'sourceOrigin',
    width: 100,
    render: row =>
      h(
        NTag,
        {
          size: 'small',
          bordered: false,
          type: row.sourceOrigin === 'MANUAL' ? 'default' : 'success'
        },
        {
          default: () =>
            row.sourceOrigin === 'STD_DERIVED'
              ? '标准派生'
              : row.sourceOrigin === 'CATALOG_DERIVED'
                ? '目录派生'
                : '手工创建'
        }
      )
  },
  {
    title: '判定口径 (警告/失败)',
    key: 'failThreshold',
    width: 170,
    render: row => `${row.formulaType} ${row.operatorType} (${row.warnThreshold ?? '—'} / ${row.failThreshold})`
  },
  {
    title: '告警条件',
    key: 'alertMode',
    width: 112,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.alertMode === 'ON_APPEAR' ? 'error' : 'warning' },
        { default: () => (row.alertMode === 'ON_APPEAR' ? '出现即告警' : '超阈值告警') }
      )
  },
  {
    title: '启用',
    key: 'enabled',
    width: 72,
    render: row =>
      h(NSwitch, {
        size: 'small',
        value: row.enabled === '1',
        disabled: !props.canEdit,
        'onUpdate:value': (v: boolean) => handleToggleRule(row, v)
      })
  },
  {
    title: '操作',
    key: 'actions',
    width: 120,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 6 }, () => [
        props.canEdit
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, onClick: () => openCreateRule({ editRule: row }) },
              { default: () => '编辑' }
            )
          : null,
        props.canRemove
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handleDeleteRule(row.ruleId) },
              {
                trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
                default: () => '确认删除该规则？'
              }
            )
          : null
      ])
  }
];

const deriveColumns: DataTableColumns<Api.GovernanceQuality.DerivePreviewItem> = [
  { type: 'selection', disabled: row => row.alreadyExists },
  {
    title: '字段',
    key: 'columnName',
    width: 140,
    render: row => row.columnName || '(表级)'
  },
  { title: '派生规则模板', key: 'templateName', width: 155 },
  {
    title: '维度',
    key: 'dimensionCode',
    width: 85,
    render: row => dimLabels[row.dimensionCode] || row.dimensionCode
  },
  { title: '派生依据（标准/目录/约束）', key: 'sourceBasis', minWidth: 210, ellipsis: { tooltip: true } },
  {
    title: '状态',
    key: 'alreadyExists',
    width: 88,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.alreadyExists ? 'default' : 'success' },
        { default: () => (row.alreadyExists ? '已存在' : '可新增') }
      )
  }
];

watch(
  () => props.initialTableId,
  val => {
    if (val) {
      subMode.value = 'rules';
      ruleTableFilter.value = val;
      rulePage.value = 1;
      loadRules();
    }
  }
);

defineExpose({
  openCreateSuite,
  openDeriveModal,
  reload: () => {
    loadSuites();
    loadRules();
  }
});

onMounted(() => {
  loadSuites();
  loadRules();
});
</script>

<template>
  <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
    <!-- 顶部切换与过滤栏 -->
    <div class="mb-14px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex items-center gap-10px">
        <NRadioGroup v-model:value="subMode" size="small">
          <NRadioButton value="suites">质量检查集 (Basic / Logical)</NRadioButton>
          <NRadioButton value="rules">可执行规则库</NRadioButton>
        </NRadioGroup>

        <template v-if="subMode === 'suites'">
          <NSelect
            v-model:value="suiteTypeFilter"
            size="small"
            clearable
            placeholder="检查集模式"
            :options="[
              { label: '表级基础检查集', value: 'BASIC' },
              { label: '跨表专项考核集', value: 'LOGICAL' }
            ]"
            class="w-150px"
            @update:value="
              suitePage = 1;
              loadSuites();
            "
          />
          <NInput
            v-model:value="suiteKeyword"
            size="small"
            clearable
            placeholder="搜索检查集/表名..."
            class="w-200px"
            @keyup.enter="
              suitePage = 1;
              loadSuites();
            "
          />
        </template>
        <template v-else>
          <NSelect
            v-model:value="ruleDimFilter"
            size="small"
            clearable
            placeholder="六大维度"
            :options="Object.entries(dimLabels).map(([value, label]) => ({ label, value }))"
            class="w-130px"
            @update:value="
              rulePage = 1;
              loadRules();
            "
          />
          <NInput
            v-model:value="ruleKeyword"
            size="small"
            clearable
            placeholder="搜索规则/表名/列名..."
            class="w-210px"
            @keyup.enter="
              rulePage = 1;
              loadRules();
            "
          />
        </template>
      </div>

      <NSpace :size="8">
        <NButton v-if="canDerive" size="small" type="info" secondary @click="openDeriveModal">
          一键标准/目录派生
        </NButton>
        <NButton v-if="canEdit && subMode === 'suites'" size="small" type="primary" @click="openCreateSuite()">
          新建检查集
        </NButton>
        <NButton v-if="canEdit && subMode === 'rules'" size="small" type="primary" @click="openCreateRule()">
          新建规则
        </NButton>
      </NSpace>
    </div>

    <!-- 检查集列表 -->
    <template v-if="subMode === 'suites'">
      <NDataTable
        size="small"
        :loading="suiteLoading"
        :columns="suiteColumns"
        :data="suiteRows"
        :scroll-x="960"
        :bordered="false"
        striped
      />
      <div class="mt-12px flex justify-end">
        <NPagination
          v-model:page="suitePage"
          :item-count="suiteTotal"
          :page-size="10"
          size="small"
          @update:page="loadSuites"
        />
      </div>
    </template>

    <!-- 规则列表 -->
    <template v-else>
      <NDataTable
        size="small"
        :loading="ruleLoading"
        :columns="ruleColumns"
        :data="ruleRows"
        :scroll-x="960"
        :bordered="false"
        striped
      />
      <div class="mt-12px flex justify-end">
        <NPagination
          v-model:page="rulePage"
          :item-count="ruleTotal"
          :page-size="12"
          size="small"
          @update:page="loadRules"
        />
      </div>
    </template>

    <!-- 检查集规则明细抽屉 -->
    <NDrawer v-model:show="suiteDetailDrawer" :width="760">
      <NDrawerContent :title="selectedSuite ? `${selectedSuite.suiteName} · 绑定规则清单` : '检查集详情'" closable>
        <NSpin :show="suiteDetailLoading">
          <div v-if="selectedSuite" class="flex flex-col gap-12px">
            <div
              class="flex flex-wrap items-center justify-between gap-8px rd-8px bg-slate-50 px-14px py-10px dark:bg-white/4"
            >
              <div class="text-12px text-slate-600 dark:text-slate-300">
                表名：
                <strong>{{ selectedSuite.tableName || '跨表逻辑检查集' }}</strong>
                <span class="mx-8px">|</span>
                采样模式：
                <strong>{{ selectedSuite.sampleMode }}</strong>
                <span class="mx-8px">|</span>
                样例留存：
                <strong>{{ selectedSuite.sampleRetentionDays }} 天</strong>
              </div>
              <NSpace :size="8">
                <NButton
                  v-if="canEdit"
                  size="tiny"
                  type="primary"
                  secondary
                  @click="openCreateRule({ suite: selectedSuite })"
                >
                  添加新规则
                </NButton>
                <NButton
                  v-if="canRun"
                  size="tiny"
                  type="primary"
                  :loading="runningSuiteId === selectedSuite.suiteId"
                  @click="handleRunSuite(selectedSuite.suiteId)"
                >
                  立即下推执行
                </NButton>
              </NSpace>
            </div>
            <NDataTable
              size="small"
              :columns="ruleColumns"
              :data="selectedSuite.rules || []"
              :bordered="false"
              striped
            />
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 新建/编辑检查集三步向导 -->
    <NModal
      v-model:show="suiteModalVisible"
      preset="card"
      :title="suiteForm.suiteId ? '编辑质量检查集' : '新建质量检查集（三步向导）'"
      class="w-680px"
    >
      <NSteps :current="suiteStep" size="small" class="mb-20px">
        <NStep title="基础与目标对象" />
        <NStep title="采样策略与调度" />
        <NStep title="告警、销毁与反馈" />
      </NSteps>

      <NForm label-placement="left" label-width="115" size="small">
        <template v-if="suiteStep === 1">
          <NFormItem label="检查集名称" required>
            <NInput
              v-model:value="suiteForm.suiteName"
              placeholder="例如：警情主表基础质量检查集 / 省厅一标三实专项考核集"
            />
          </NFormItem>
          <NFormItem label="检查集模式">
            <NRadioGroup v-model:value="suiteForm.suiteType">
              <NRadio value="BASIC">表级基础检查集 (Basic 1:1)</NRadio>
              <NRadio value="LOGICAL">跨表专项考核集 (Logical)</NRadio>
            </NRadioGroup>
          </NFormItem>
          <template v-if="suiteForm.suiteType === 'BASIC'">
            <NFormItem label="绑定数据源" required>
              <NSelect
                v-model:value="suiteForm.dsId"
                :options="dsOptions"
                placeholder="选择数据源"
                @update:value="
                  suiteForm.tableId = null;
                  loadTablesByDs($event, 'suite');
                "
              />
            </NFormItem>
            <NFormItem label="绑定物理表" required>
              <NSelect
                v-model:value="suiteForm.tableId"
                filterable
                :options="suiteTables"
                placeholder="选择目标物理表"
              />
            </NFormItem>
          </template>
          <template v-else>
            <NFormItem label="纳管跨表规则">
              <NSelect
                v-model:value="suiteForm.ruleIds"
                multiple
                filterable
                :options="allSelectableRules"
                placeholder="自由勾选来自任意库表的可执行规则组合成专项考核集"
              />
            </NFormItem>
          </template>
          <NFormItem label="事权管理单位">
            <NInput
              v-model:value="suiteForm.manageOrgName"
              placeholder="例如：湖南省公安厅情指中心（用于单位维度评分汇总）"
            />
          </NFormItem>
        </template>

        <template v-else-if="suiteStep === 2">
          <NFormItem label="采集采样方式">
            <NRadioGroup v-model:value="suiteForm.sampleMode">
              <NRadio value="FULL">全量核检</NRadio>
              <NRadio value="LIMIT">限量抽样</NRadio>
              <NRadio value="RATIO">按比例抽样</NRadio>
              <NRadio value="TIME_WINDOW">时间窗抽样</NRadio>
            </NRadioGroup>
          </NFormItem>
          <NFormItem v-if="suiteForm.sampleMode === 'LIMIT'" label="最大抽样行数">
            <NInputNumber v-model:value="suiteForm.sampleLimit" :min="100" :max="2000000" class="w-full" />
          </NFormItem>
          <NFormItem v-if="suiteForm.sampleMode === 'RATIO'" label="抽样百分比 (%)">
            <NInputNumber v-model:value="suiteForm.sampleRatio" :min="0.1" :max="100" :precision="2" class="w-full" />
          </NFormItem>
          <template v-if="suiteForm.sampleMode === 'TIME_WINDOW'">
            <NFormItem label="时间基准列名">
              <NInput v-model:value="suiteForm.sampleTimeCol" placeholder="如 update_time / create_time" />
            </NFormItem>
            <NFormItem label="回溯小时数">
              <NInputNumber v-model:value="suiteForm.sampleWindowHours" :min="1" :max="720" class="w-full" />
            </NFormItem>
          </template>
          <NFormItem label="开启定时调度">
            <NSwitch
              :value="suiteForm.scheduleEnabled === '1'"
              @update:value="v => (suiteForm.scheduleEnabled = v ? '1' : '0')"
            />
          </NFormItem>
          <NFormItem v-if="suiteForm.scheduleEnabled === '1'" label="Cron 表达式">
            <NInput v-model:value="suiteForm.cronExpr" placeholder="6位 Spring Cron，如 0 0 2 * * ?（每日凌晨2点）" />
          </NFormItem>
        </template>

        <template v-else>
          <NFormItem label="样例留存天数">
            <NInputNumber v-model:value="suiteForm.sampleRetentionDays" :min="1" :max="90" class="w-180px" />
            <span class="ml-10px text-12px text-slate-400">到期自动销毁脱敏样例</span>
          </NFormItem>
          <NFormItem label="开启质量告警">
            <NSwitch
              :value="suiteForm.alertEnabled === '1'"
              @update:value="v => (suiteForm.alertEnabled = v ? '1' : '0')"
            />
          </NFormItem>
          <NFormItem label="告警通知通道">
            <NInput v-model:value="suiteForm.alertChannels" placeholder="PAGE,MESSAGE,EMAIL" />
          </NFormItem>
          <NFormItem label="告警接收人">
            <NInput v-model:value="suiteForm.alertReceivers" placeholder="数据提供方/处理方/使用方运维人员" />
          </NFormItem>
          <NFormItem label="备注说明">
            <NInput v-model:value="suiteForm.remark" type="textarea" :rows="2" />
          </NFormItem>
        </template>
      </NForm>

      <template #footer>
        <div class="flex justify-between">
          <NButton size="small" :disabled="suiteStep === 1" @click="suiteStep--">上一步</NButton>
          <NSpace :size="8">
            <NButton size="small" @click="suiteModalVisible = false">取消</NButton>
            <NButton v-if="suiteStep < 3" size="small" type="primary" @click="suiteStep++">下一步</NButton>
            <NButton v-else size="small" type="primary" :loading="suiteSaving" @click="handleSaveSuite">
              保存检查集
            </NButton>
          </NSpace>
        </div>
      </template>
    </NModal>

    <!-- 新建/编辑规则弹窗（含动态参数表单 + 在线抽检试运行） -->
    <NModal
      v-model:show="ruleModalVisible"
      preset="card"
      :title="ruleForm.ruleId ? '编辑质量规则' : '新建质量规则与在线试运行'"
      class="w-860px"
    >
      <NForm label-placement="left" label-width="110" size="small">
        <NGrid :x-gap="14" :cols="2">
          <NGi>
            <NFormItem label="规则模板" required>
              <NSelect
                v-model:value="ruleForm.templateCode"
                filterable
                :options="templateOptions"
                @update:value="handleTemplateChanged"
              />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="规则名称">
              <NInput v-model:value="ruleForm.ruleName" placeholder="留空自动按「表.列-模板名」生成" />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="数据源" required>
              <NSelect
                v-model:value="ruleForm.dsId"
                :options="dsOptions"
                @update:value="
                  ruleForm.tableId = '';
                  ruleForm.columnName = '';
                  loadTablesByDs($event, 'rule');
                "
              />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="目标物理表" required>
              <NSelect
                v-model:value="ruleForm.tableId"
                filterable
                :options="ruleTables"
                @update:value="
                  ruleForm.columnName = '';
                  loadColumnsByTable($event);
                "
              />
            </NFormItem>
          </NGi>
          <NGi v-if="activeTemplate?.metricLevel === 'COLUMN' || activeTemplate?.metricLevel === 'CROSS_TABLE'">
            <NFormItem label="核查字段" required>
              <NSelect v-model:value="ruleForm.columnName" filterable :options="ruleCols" placeholder="选择目标列" />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="维度拆解列">
              <NSelect
                v-model:value="ruleForm.dimensionColumn"
                clearable
                filterable
                :options="ruleCols"
                placeholder="可选：按地市/单位列拆解重灾区"
              />
            </NFormItem>
          </NGi>
        </NGrid>

        <!-- 动态参数表单（由模板 paramSchemaJson 驱动） -->
        <div v-if="dynamicParamSchema.length" class="mb-14px rd-8px bg-slate-50 p-12px dark:bg-white/4">
          <div class="mb-8px text-12px text-slate-500 font-600">模板专属参数配置</div>
          <NFormItem
            v-for="field in dynamicParamSchema"
            :key="field.key"
            :label="field.label"
            :required="field.required"
          >
            <NSelect
              v-if="field.type === 'column'"
              v-model:value="ruleParamValues[field.key]"
              filterable
              :options="ruleCols"
              :placeholder="field.placeholder"
            />
            <NSelect
              v-else-if="field.type === 'select'"
              v-model:value="ruleParamValues[field.key]"
              :options="field.options || []"
            />
            <NInputNumber
              v-else-if="field.type === 'number'"
              v-model:value="ruleParamValues[field.key]"
              class="w-full"
              :placeholder="field.placeholder"
            />
            <NInput
              v-else
              v-model:value="ruleParamValues[field.key]"
              :type="field.type === 'textarea' ? 'textarea' : 'text'"
              :rows="field.type === 'textarea' ? 2 : 1"
              :placeholder="field.placeholder"
            />
          </NFormItem>
        </div>

        <!-- DataVines 三元解耦阈值 + GA/DSJ 232 双告警 -->
        <NGrid :x-gap="12" :cols="4">
          <NGi>
            <NFormItem label="期望基线" label-width="76">
              <NSelect
                v-model:value="ruleForm.expectedType"
                :options="[
                  { label: '本表总行数', value: 'TABLE_TOTAL_ROWS' },
                  { label: '固定值', value: 'FIX_VALUE' },
                  { label: '近7日均值', value: 'LAST_7D_AVG' },
                  { label: '近30日均值', value: 'LAST_30D_AVG' }
                ]"
              />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="公式" label-width="50">
              <NSelect
                v-model:value="ruleForm.formulaType"
                :options="[
                  { label: '占比(%)', value: 'PERCENTAGE' },
                  { label: '计数值', value: 'COUNT' },
                  { label: '波动率(%)', value: 'DIFF_PERCENTAGE' },
                  { label: '绝对差', value: 'ABS_DIFF' }
                ]"
              />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="算子" label-width="50">
              <NSelect
                v-model:value="ruleForm.operatorType"
                :options="[
                  { label: '<= (不高于)', value: 'LTE' },
                  { label: '>= (不低于)', value: 'GTE' },
                  { label: '= (等于)', value: 'EQ' },
                  { label: '< (小于)', value: 'LT' }
                ]"
              />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="告警" label-width="50">
              <NSelect
                v-model:value="ruleForm.alertMode"
                :options="[
                  { label: '超阈值告警', value: 'ON_EXCEED' },
                  { label: '出现即告警', value: 'ON_APPEAR' }
                ]"
              />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="警告阈值" label-width="76">
              <NInputNumber v-model:value="ruleForm.warnThreshold" :precision="2" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="失败阈值" label-width="76">
              <NInputNumber v-model:value="ruleForm.failThreshold" :precision="2" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="评分权重" label-width="76">
              <NInputNumber v-model:value="ruleForm.weight" :min="1" :max="100" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi v-if="ruleForm.expectedType === 'FIX_VALUE'">
            <NFormItem label="固定期望" label-width="76">
              <NInputNumber v-model:value="ruleForm.expectedValue" class="w-full" />
            </NFormItem>
          </NGi>
        </NGrid>

        <!-- 在线抽检试运行结果面板 -->
        <div v-if="dryRunResult" class="mt-8px rd-8px border border-slate-200 p-12px dark:border-white/10">
          <div class="mb-8px flex flex-wrap items-center justify-between gap-8px">
            <div class="flex items-center gap-8px">
              <NTag
                size="small"
                :type="
                  dryRunResult.resultStatus === 'PASS'
                    ? 'success'
                    : dryRunResult.resultStatus === 'WARN'
                      ? 'warning'
                      : 'error'
                "
              >
                {{ dryRunResult.resultStatus }}
              </NTag>
              <span class="text-13px font-600 tabular-nums">得分 {{ Number(dryRunResult.score).toFixed(1) }}</span>
              <span class="text-12px text-slate-500 tabular-nums">
                抽检 {{ dryRunResult.totalRows }} 行 · 实测 {{ dryRunResult.actualValue ?? '—' }} · 计算值
                {{ dryRunResult.calculatedValue ?? '—' }} · {{ dryRunResult.durationMs }}ms
              </span>
            </div>
            <NTag v-if="dryRunResult.alertTriggered" size="small" type="error" :bordered="false">将触发告警</NTag>
          </div>
          <div v-if="dryRunResult.errorMsg" class="mb-8px text-12px text-rose-600">{{ dryRunResult.errorMsg }}</div>
          <NDataTable
            v-if="dryRunResult.samples?.length"
            size="small"
            :max-height="210"
            :columns="dryRunSampleColumns"
            :data="dryRunResult.samples"
            :scroll-x="780"
          />
          <div v-else class="text-12px text-emerald-600">试运行未发现违反本规则的异常样例行。</div>
        </div>
      </NForm>

      <template #footer>
        <div class="flex justify-between">
          <NButton v-if="canRun" size="small" type="info" secondary :loading="dryRunning" @click="handleDryRunRule">
            在线抽检试运行 (只读)
          </NButton>
          <NSpace :size="8">
            <NButton size="small" @click="ruleModalVisible = false">取消</NButton>
            <NButton size="small" type="primary" :loading="ruleSaving" @click="handleSaveRule">保存规则</NButton>
          </NSpace>
        </div>
      </template>
    </NModal>

    <!-- 一键从数据标准与目录派生质量规则弹窗 -->
    <NModal v-model:show="deriveModalVisible" preset="card" title="一键从数据标准与目录派生质量规则" class="w-860px">
      <div class="mb-14px flex flex-wrap items-center gap-10px">
        <NSelect
          v-model:value="deriveDsId"
          size="small"
          :options="dsOptions"
          placeholder="选择数据源"
          class="w-220px"
          @update:value="
            deriveTableId = null;
            deriveCandidates = [];
            loadTablesByDs($event, 'derive');
          "
        />
        <NSelect
          v-model:value="deriveTableId"
          size="small"
          filterable
          :options="deriveTables"
          placeholder="选择已纳管物理表"
          class="w-260px"
        />
        <NButton size="small" type="primary" secondary :loading="derivePreviewLoading" @click="handlePreviewDerive">
          扫描标准/目录派生预览
        </NButton>
        <NPopconfirm @positive-click="handleBatchDeriveCatalogs">
          <template #trigger>
            <NButton size="small" type="info" secondary :loading="batchDerivingAll">一键补齐全部未设防目录表</NButton>
          </template>
          自动扫描所有已上架且尚未建立基础检查集的目录表，一次性生成表级检查集与标准派生规则，是否继续？
        </NPopconfirm>
      </div>

      <NDataTable
        v-model:checked-row-keys="deriveCheckedKeys"
        size="small"
        :max-height="340"
        :row-key="row => row.candidateKey"
        :columns="deriveColumns"
        :data="deriveCandidates"
        :bordered="false"
        striped
      />

      <template #footer>
        <div class="flex items-center justify-between">
          <span class="text-12px text-slate-400">
            已勾选 {{ deriveCheckedKeys.length }} 条新规则（将自动归入该表基础检查集）
          </span>
          <NSpace :size="8">
            <NButton size="small" @click="deriveModalVisible = false">取消</NButton>
            <NButton
              size="small"
              type="primary"
              :disabled="!deriveCheckedKeys.length"
              :loading="deriveCommitting"
              @click="handleCommitDerive"
            >
              确认批量生成规则
            </NButton>
          </NSpace>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
