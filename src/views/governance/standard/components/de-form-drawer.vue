<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchAutoFillDe,
  fetchExtractPhysicalColumn,
  fetchFormalCheckDe,
  fetchRunStdRuleSandbox,
  fetchSaveStdDataElement,
  fetchSearchPhysicalColumns,
  fetchStdClassificationRules,
  fetchStdCodeSets,
  fetchStdDataElementDetail,
  fetchStdDataElements,
  fetchStdDocuments,
  fetchStdUdfRules
} from '@/service/api/governance';
import { useAuthStore } from '@/store/modules/auth';
import {
  COMMON_OBJECT_CLASSES,
  COMMON_PROPERTY_TERMS,
  COMMON_UNITS,
  DIALECT_OPTIONS,
  FUSION_ORG_OPTIONS,
  GA_DATA_TYPE_OPTIONS,
  GA_REP_TERM_OPTIONS,
  NORM_RULE_OPTIONS,
  ON_ERROR_POLICY_OPTIONS,
  RELATION_TYPE_OPTIONS,
  SECURITY_DERIVE_POLICY_OPTIONS,
  STD_STATUS_TAG_MAP,
  TRIGGER_STAGE_OPTIONS,
  VALUE_DOMAIN_TYPE_OPTIONS,
  computeReversedNormCode,
  formatDeVersion
} from './std-constants';
import StdFieldLabel from './std-field-label.vue';

defineOptions({ name: 'StdDeFormDrawer' });

interface Props {
  deId?: CommonType.IdType | null;
  resubmitOrder?: Api.GovernanceStandard.StdChangeOrder | null;
  defaultColumnId?: CommonType.IdType | null;
}

const props = withDefaults(defineProps<Props>(), {
  deId: null,
  resubmitOrder: null,
  defaultColumnId: null
});

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ (e: 'saved', payload?: Record<string, any>): void }>();

const authStore = useAuthStore();

const activeTab = ref<'basic' | 'manage' | 'governance'>('basic');
const loading = ref(false);
const saving = ref(false);
const isStandardStatus = ref(false);
const origSnapshot = ref<Record<string, any> | null>(null);

// 全量 29 属性 + 平台执行治理绑定表单模型
const form = ref<Record<string, any>>({});
const ruleBindings = ref<Api.GovernanceStandard.RuleBindingItem[]>([]);
const charOptions = ref<Api.GovernanceStandard.PinyinCharOption[]>([]);
const autoFillTrace = ref('');
const formalReport = ref<Api.GovernanceStandard.FormalCheckReport | null>(null);

// 辅助下拉选项
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const udfRules = ref<Api.GovernanceStandard.StdUdfRule[]>([]);
const clsRules = ref<Api.GovernanceStandard.ClassificationRuleOption[]>([]);
const allDes = ref<Api.GovernanceStandard.StdDataElement[]>([]);

// 物理字段抽取弹窗
const extractModalShow = ref(false);
const physKeyword = ref('');
const physLoading = ref(false);
const physColumns = ref<Api.GovernanceStandard.PhysicalColumnOption[]>([]);

// 规则链多方言实时编译预览
const previewDialect = ref('doris');
const compiledSql = ref('');
const compileLoading = ref(false);

const MANDATORY_CHANGE_KEYS = new Set([
  'cnName',
  'identifier',
  'description',
  'objectClass',
  'propertyTerm',
  'repTerm',
  'dataType',
  'dataFormat',
  'valueDomainType',
  'codeSetId',
  'submitOrg'
]);

const COMPARE_KEYS: Array<{ key: string; label: string }> = [
  { key: 'cnName', label: '中文名称' },
  { key: 'enName', label: '英文名称' },
  { key: 'cnPinyin', label: '中文全拼' },
  { key: 'identifier', label: '标识符' },
  { key: 'contextDesc', label: '语境' },
  { key: 'synonyms', label: '同义名称' },
  { key: 'description', label: '业务说明' },
  { key: 'objectClass', label: '对象类词' },
  { key: 'propertyTerm', label: '特性词' },
  { key: 'appConstraint', label: '应用约束' },
  { key: 'classScheme', label: '分类方案' },
  { key: 'classValue', label: '分类方案值' },
  { key: 'repTerm', label: '表示词' },
  { key: 'dataType', label: '数据类型' },
  { key: 'dataFormat', label: '表示格式' },
  { key: 'valueDomainType', label: '值域方式' },
  { key: 'codeSetId', label: '绑定代码集' },
  { key: 'valueDomainDesc', label: '值域说明' },
  { key: 'normFlag', label: '归一化标识' },
  { key: 'normRuleType', label: '归一化算子' },
  { key: 'unit', label: '计量单位' },
  { key: 'submitOrg', label: '提交机构' },
  { key: 'remark', label: '备注' }
];

const changeVerPreview = computed(() => {
  if (!isStandardStatus.value || !origSnapshot.value) return null;
  const orig = origSnapshot.value;
  const changedLabels: string[] = [];
  let mandatoryChanged = false;
  for (const item of COMPARE_KEYS) {
    if (String(orig[item.key] ?? '') !== String(form.value[item.key] ?? '')) {
      changedLabels.push(item.label);
      if (MANDATORY_CHANGE_KEYS.has(item.key)) {
        mandatoryChanged = true;
      }
    }
  }
  if (JSON.stringify(orig.relationsJson || []) !== JSON.stringify(form.value.relationsJson || [])) {
    changedLabels.push('数据元关系');
  }
  if (JSON.stringify(orig.fusionsJson || []) !== JSON.stringify(form.value.fusionsJson || [])) {
    changedLabels.push('融合映射');
  }
  const major = Number(orig.majorVer ?? 1);
  const minor = Number(orig.minorVer ?? 0);
  const dictSuffix = form.value.dictVer ? `.(${form.value.dictVer})` : '';
  const nextVer =
    changedLabels.length === 0
      ? formatDeVersion(orig)
      : mandatoryChanged
        ? `${major + 1}.0${dictSuffix}`
        : `${major}.${minor + 1}${dictSuffix}`;
  return { origVer: formatDeVersion(orig), nextVer, changedLabels, mandatoryChanged };
});

const currentFormatPresets = computed(() => {
  const found = GA_DATA_TYPE_OPTIONS.find(t => t.value === form.value.dataType);
  return found ? found.formats : ['c..100'];
});

const isNumericType = computed(() => form.value.dataType === 'numeric');

const manageCount = computed(() => (form.value.relationsJson?.length || 0) + (form.value.fusionsJson?.length || 0));

const governanceCount = computed(
  () => ruleBindings.value.length + (form.value.classificationRuleId || form.value.defaultSensitivityCategory ? 1 : 0)
);

const codeSetOptions = computed(() =>
  codeSets.value.map(c => ({
    label: `${c.codeSetCode} · ${c.codeSetName} (V${c.majorVer}.${c.minorVer} · ${c.status})`,
    value: c.codeSetId
  }))
);

const docOptions = computed(() =>
  docs.value.map(d => ({
    label: `${d.docCode} · ${d.docName}`,
    value: d.docId
  }))
);

const clsRuleOptions = computed(() =>
  clsRules.value.map(r => ({
    label: `${r.ruleName} [${r.ruleCode}] (字段:${r.fieldCategoryCode || '-'} / 敏度:${r.sensitivityCategoryCode || '-'} / 脱敏:${r.maskStrategy || '-'})`,
    value: r.ruleId
  }))
);

const udfRuleOptions = computed(() =>
  udfRules.value
    .filter(r => r.enabled === '1')
    .map(r => ({
      label: `[${r.ruleCategory}/${r.implType}] ${r.ruleName} (${r.ruleCode})`,
      value: r.ruleId
    }))
);

const targetDeOptions = computed(() =>
  allDes.value
    .filter(d => String(d.deId) !== String(form.value.deId || ''))
    .map(d => ({
      label: `${d.internalId} · ${d.cnName} (${d.identifier})`,
      value: d.deId
    }))
);

function createEmptyForm() {
  const user = authStore.userInfo.user;
  const defaultDept = user?.deptName || '湖南省公安厅';
  const defaultDrafter = user?.nickName || user?.userName || '';
  return {
    deId: null as CommonType.IdType | null,
    internalId: '',
    legacyId: '',
    cnName: '',
    enName: '',
    cnPinyin: '',
    identifier: '',
    contextDesc: '政法大数据全行业通用',
    majorVer: 1,
    minorVer: 0,
    dictVer: '',
    synonyms: '',
    description: '',
    objectClass: '',
    propertyTerm: '',
    appConstraint: '',
    classScheme: 'GB/T 7027 公安基础分类',
    classValue: '',
    relationsJson: [] as Api.GovernanceStandard.DeRelationItem[],
    repTerm: '名称',
    dataType: 'string',
    dataFormat: 'c..100',
    valueDomainType: 'NONE',
    codeSetId: null as CommonType.IdType | null,
    valueDomainDesc: '',
    normFlag: '0',
    normRuleType: '',
    normCode: '',
    normRuleDesc: '',
    unit: '',
    status: '原始',
    submitOrg: defaultDept,
    registerOrg: '湖南省公安厅数据标准注册中心',
    drafter: defaultDrafter,
    approveDate: '',
    fusionsJson: [] as Api.GovernanceStandard.DeFusionItem[],
    remark: '',
    docId: null as CommonType.IdType | null,
    classificationRuleId: null as CommonType.IdType | null,
    defaultFieldCategory: '',
    defaultSensitivityCategory: '',
    defaultRecordSensitivity: '',
    defaultMaskStrategy: '',
    securityDerivePolicy: 'AUTO_FILL_EMPTY',
    changeReason: ''
  };
}

async function loadDropdowns() {
  const [dRes, csRes, rRes, clsRes, deRes] = await Promise.all([
    fetchStdDocuments(),
    fetchStdCodeSets(),
    fetchStdUdfRules({ enabled: '1' }),
    fetchStdClassificationRules(),
    fetchStdDataElements()
  ]);
  if (!dRes.error && dRes.data) docs.value = dRes.data;
  if (!csRes.error && csRes.data) codeSets.value = csRes.data;
  if (!rRes.error && rRes.data) udfRules.value = rRes.data;
  if (!clsRes.error && clsRes.data) clsRules.value = clsRes.data;
  if (!deRes.error && deRes.data) allDes.value = deRes.data;
}

async function runFormalCheck() {
  if (!form.value.cnName && !form.value.identifier) return;
  const { data, error } = await fetchFormalCheckDe(form.value);
  if (!error && data) {
    formalReport.value = data;
  }
}

async function initForm() {
  activeTab.value = 'basic';
  loading.value = true;
  compiledSql.value = '';
  charOptions.value = [];
  autoFillTrace.value = '';
  origSnapshot.value = null;
  try {
    await loadDropdowns();
    if (props.resubmitOrder?.snapshotAfter) {
      const snap = props.resubmitOrder.snapshotAfter;
      const ent = snap.entity || snap;
      form.value = { ...createEmptyForm(), ...ent, changeReason: props.resubmitOrder.changeReason || '' };
      ruleBindings.value = Array.isArray(snap.ruleBindings) ? [...snap.ruleBindings] : [];
      isStandardStatus.value = props.resubmitOrder.actionType === 'CHANGE';
      if (props.resubmitOrder.snapshotBefore) {
        origSnapshot.value = props.resubmitOrder.snapshotBefore.entity || props.resubmitOrder.snapshotBefore;
      }
    } else if (props.deId) {
      const { data, error } = await fetchStdDataElementDetail(props.deId, previewDialect.value);
      if (!error && data) {
        const merged = {
          ...createEmptyForm(),
          ...data.dataElement,
          relationsJson: data.dataElement.relationsJson ? [...data.dataElement.relationsJson] : [],
          fusionsJson: data.dataElement.fusionsJson ? [...data.dataElement.fusionsJson] : [],
          changeReason: ''
        };
        form.value = merged;
        origSnapshot.value = JSON.parse(JSON.stringify(merged));
        ruleBindings.value = data.ruleBindings ? data.ruleBindings.map(r => ({ ...r })) : [];
        isStandardStatus.value = data.dataElement.status === '标准';
        formalReport.value = data.formalCheckReport;
        if (data.compiledPreview) {
          compiledSql.value = data.compiledPreview.compiledSelectSql;
        }
      }
    } else {
      form.value = createEmptyForm();
      ruleBindings.value = [];
      isStandardStatus.value = false;
      formalReport.value = null;
    }
    await runFormalCheck();
  } finally {
    loading.value = false;
  }
}

async function handleAutoFillPinyin(selectedSyllables?: string[]) {
  const cn = (form.value.cnName || '').trim();
  if (!cn) return;
  const { data, error } = await fetchAutoFillDe({
    cnName: cn,
    selectedSyllables,
    excludeId: form.value.deId
  });
  if (!error && data) {
    charOptions.value = data.charOptions || [];
    form.value.cnPinyin = data.cnPinyin;
    form.value.identifier = data.identifier;
    autoFillTrace.value = data.trace || '';
    await runFormalCheck();
  }
}

function handleSelectPolyphone(idx: number, syl: string) {
  if (!charOptions.value[idx]) return;
  charOptions.value[idx].selected = syl;
  const selectedList = charOptions.value.map(o => o.selected);
  handleAutoFillPinyin(selectedList);
}

function handleComposeCnName() {
  const composed = `${form.value.objectClass || ''}${form.value.propertyTerm || ''}${form.value.repTerm || ''}`.trim();
  if (!composed) {
    window.$message?.warning('请先填写对象类词、特性词或选择表示词');
    return;
  }
  form.value.cnName = composed;
  handleAutoFillPinyin();
}

function handleRepTermChange(val: string) {
  const preset = GA_REP_TERM_OPTIONS.find(r => r.value === val);
  if (preset) {
    form.value.dataType = preset.defaultType;
    form.value.dataFormat = preset.defaultFormat;
    form.value.unit = preset.unit;
    if (val === '代码' && form.value.valueDomainType === 'NONE') {
      form.value.valueDomainType = 'CODE_SET';
    }
  }
  runFormalCheck();
}

function handleDataTypeChange(val: string) {
  const preset = GA_DATA_TYPE_OPTIONS.find(t => t.value === val);
  if (preset && preset.formats.length > 0) {
    form.value.dataFormat = preset.formats[0];
  }
  if (val !== 'numeric') {
    form.value.unit = '';
  }
  runFormalCheck();
}

function handleCodeSetSelected(csId: CommonType.IdType | null) {
  const found = codeSets.value.find(c => String(c.codeSetId) === String(csId));
  if (found) {
    form.value.dictVer = `${found.majorVer}.${found.minorVer}`;
    if (!form.value.valueDomainDesc) {
      form.value.valueDomainDesc = `引用标准代码集 ${found.stdRef || found.codeSetCode} ${found.codeSetName}`;
    }
    if (found.codeLengthRule && form.value.dataType === 'string') {
      form.value.dataFormat = found.codeLengthRule;
    }
  } else {
    form.value.dictVer = '';
  }
  runFormalCheck();
}

function handleClassificationRuleChange(ruleId: CommonType.IdType | null) {
  const found = clsRules.value.find(r => String(r.ruleId) === String(ruleId));
  if (found) {
    form.value.defaultFieldCategory = found.fieldCategoryCode || '';
    form.value.defaultSensitivityCategory = found.sensitivityCategoryCode || '';
    form.value.defaultRecordSensitivity = found.suggestedRecordSensitivity || '';
    form.value.defaultMaskStrategy = found.maskStrategy || '';
    window.$message?.success(`已按「${found.ruleName}」自动预填安全分级与脱敏属性`);
  }
}

function handleNormFlagChange(val: string) {
  if (val === '1') {
    if (!form.value.normRuleType) {
      form.value.normRuleType = 'ID18_TO_15';
    }
    form.value.normCode = form.value.internalId ? computeReversedNormCode(form.value.internalId) : '保存后自动生成';
  } else {
    form.value.normRuleType = '';
    form.value.normCode = '';
    form.value.normRuleDesc = '';
  }
  runFormalCheck();
}

function addRelationRow() {
  form.value.relationsJson.push({
    relationType: 'Link-with',
    targetDeId: null,
    targetInternalId: '',
    targetCnName: '',
    remark: ''
  });
}

function handleRelationTargetChange(row: Api.GovernanceStandard.DeRelationItem, deId: CommonType.IdType) {
  const found = allDes.value.find(d => String(d.deId) === String(deId));
  if (found) {
    row.targetDeId = found.deId;
    row.targetInternalId = found.internalId;
    row.targetCnName = found.cnName;
  }
}

function addFusionRow() {
  form.value.fusionsJson.push({ orgType: '01', orgLabel: '01 网安部门', code: '' });
}

function handleFusionOrgChange(row: Api.GovernanceStandard.DeFusionItem, val: string) {
  const found = FUSION_ORG_OPTIONS.find(o => o.value === val);
  row.orgLabel = found?.label || val;
}

function addRuleBindingRow() {
  const firstRule = udfRules.value.find(r => r.enabled === '1');
  if (!firstRule) {
    window.$message?.warning('暂无可用的清洗/UDF 规则');
    return;
  }
  ruleBindings.value.push({
    ruleId: firstRule.ruleId,
    ruleCode: firstRule.ruleCode,
    ruleName: firstRule.ruleName,
    triggerStage: 'PRE_TRANSCODE',
    sortOrder: ruleBindings.value.length + 1,
    paramsJson: {},
    onErrorPolicy: 'ROUTE_232_QUARANTINE',
    enabled: '1',
    remark: ''
  });
}

function moveRuleRow(idx: number, delta: number) {
  const target = idx + delta;
  if (target < 0 || target >= ruleBindings.value.length) return;
  const list = [...ruleBindings.value];
  const [item] = list.splice(idx, 1);
  list.splice(target, 0, item);
  list.forEach((r, i) => {
    r.sortOrder = i + 1;
  });
  ruleBindings.value = list;
}

async function previewCompiledRuleChain() {
  if (ruleBindings.value.length === 0) {
    compiledSql.value = '-- 当前未绑定清洗或 UDF 规则链';
    return;
  }
  compileLoading.value = true;
  try {
    const { data, error } = await fetchRunStdRuleSandbox({
      dialect: previewDialect.value,
      tableName: 'ods_biz_table',
      columnName: (form.value.identifier || 'src_col').toLowerCase(),
      rawValue: '',
      ruleBindings: ruleBindings.value
    });
    if (!error && data?.compiledChain) {
      compiledSql.value = data.compiledChain.compiledSelectSql;
    }
  } finally {
    compileLoading.value = false;
  }
}

async function searchPhysicalCols() {
  physLoading.value = true;
  try {
    const { data, error } = await fetchSearchPhysicalColumns(physKeyword.value || undefined);
    if (!error && data) {
      physColumns.value = data;
    }
  } finally {
    physLoading.value = false;
  }
}

async function openExtractModal() {
  extractModalShow.value = true;
  await searchPhysicalCols();
}

async function applyPhysicalColumnExtract(colId: CommonType.IdType, isAutoInit = false) {
  const { data, error } = await fetchExtractPhysicalColumn(colId);
  if (!error && data) {
    const mergeField = (key: string, extractedVal: any, defaultValues: any[] = ['', null, undefined]) => {
      if (extractedVal === null || extractedVal === undefined || extractedVal === '') return;
      if (isAutoInit || defaultValues.includes(form.value[key])) {
        form.value[key] = extractedVal;
      }
    };
    mergeField('cnName', data.cnName);
    mergeField('cnPinyin', data.cnPinyin);
    mergeField('identifier', data.identifier);
    mergeField('description', data.description);
    mergeField('objectClass', data.objectClass, ['', null, undefined, '业务对象']);
    mergeField('propertyTerm', data.propertyTerm);
    mergeField('repTerm', data.repTerm);
    mergeField('dataType', data.dataType, ['', null, undefined, '字符型']);
    mergeField('dataFormat', data.dataFormat, ['', null, undefined, 'c..100']);
    if (data.charOptions?.length) {
      charOptions.value = data.charOptions;
    }
    if (data.suggestedClassificationRuleId && !form.value.classificationRuleId) {
      form.value.classificationRuleId = data.suggestedClassificationRuleId;
    }
    mergeField('defaultFieldCategory', data.defaultFieldCategory);
    mergeField('defaultSensitivityCategory', data.defaultSensitivityCategory);
    mergeField('defaultRecordSensitivity', data.defaultRecordSensitivity);
    mergeField('defaultMaskStrategy', data.defaultMaskStrategy);
    extractModalShow.value = false;
    activeTab.value = 'basic';
    window.$message?.success(
      isAutoInit
        ? `已自动带出当前列 ${data.tableName}.${data.columnName} 元数据属性`
        : `已合并预填物理列 ${data.tableName}.${data.columnName} 属性（保留已手填内容）`
    );
    await runFormalCheck();
  }
}

async function handleSubmit(submitForApproval: boolean) {
  if (!form.value.cnName?.trim()) {
    activeTab.value = 'basic';
    window.$message?.warning('请填写中文名称');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      ...form.value,
      ruleBindings: ruleBindings.value.map((r, i) => ({
        ...r,
        sortOrder: i + 1
      })),
      submitForApproval,
      resubmitOrderId: props.resubmitOrder?.orderId || null
    };
    const { data, error } = await fetchSaveStdDataElement(payload);
    if (!error) {
      const mode = data?.mode;
      if (mode === 'STAGING_CHANGE_ORDER') {
        window.$message?.success('已提交变更审批单，审批期间原标准不受影响');
      } else if (mode === 'SUBMITTED') {
        window.$message?.success('数据元已保存并提交审批');
      } else {
        window.$message?.success('数据元草稿已保存');
      }
      show.value = false;
      emit('saved', { ...data, cnName: form.value.cnName });
    }
  } finally {
    saving.value = false;
  }
}

watch(show, async val => {
  if (val) {
    await initForm();
    if (!props.deId && !props.resubmitOrder && props.defaultColumnId) {
      await applyPhysicalColumnExtract(props.defaultColumnId, true);
    }
  }
});
</script>

<template>
  <div>
    <NDrawer v-model:show="show" :width="840" placement="right" :mask-closable="false">
      <NDrawerContent closable :native-scrollbar="false">
        <template #header>
          <div class="flex w-full flex-wrap items-center justify-between gap-10px pr-8px">
            <div class="flex flex-wrap items-center gap-8px">
              <span class="font-semibold text-16px">{{ deId ? '编辑数据元' : '注册数据元' }}</span>
              <StdFieldLabel
                label=""
                tip="涵盖七大类 29 项标准数据元属性；日常注册填完「基础属性」即可提交，其余页签按需补充"
              />
              <template v-if="form.internalId">
                <NTag size="small" type="primary" :bordered="false" class="font-mono">
                  {{ form.internalId }} · V{{ formatDeVersion(form) }}
                </NTag>
                <NTag size="small" :bordered="false" :type="STD_STATUS_TAG_MAP[form.status] || 'default'">
                  {{ form.status || '原始' }}
                </NTag>
              </template>
            </div>
            <NTooltip trigger="hover">
              <template #trigger>
                <NButton size="small" secondary type="primary" @click="openExtractModal">从物理列抽取</NButton>
              </template>
              从现网物理表字段一键智能识别并预填名称、类型与安全分级
            </NTooltip>
          </div>
        </template>

        <NSpin :show="loading">
          <div class="flex flex-col gap-16px pb-12px">
            <!-- 标准态变更 / 退回重提提示条（仅在变更或重提场景显示） -->
            <div v-if="isStandardStatus || resubmitOrder" class="flex flex-col gap-12px">
              <NAlert
                v-if="changeVerPreview"
                :type="
                  changeVerPreview.changedLabels.length === 0
                    ? 'info'
                    : changeVerPreview.mandatoryChanged
                      ? 'warning'
                      : 'success'
                "
                :bordered="false"
                :title="`变更版本预测：V${changeVerPreview.origVer} → V${changeVerPreview.nextVer}`"
              >
                <span v-if="changeVerPreview.changedLabels.length === 0" class="text-12px">
                  尚未修改属性；审批通过前原已发布标准不受影响。
                </span>
                <span v-else class="text-12px">
                  已变更 {{ changeVerPreview.changedLabels.length }} 项（{{
                    changeVerPreview.changedLabels.join('、')
                  }}），批准后将自动{{ changeVerPreview.mandatoryChanged ? '升级主版本' : '升级次版本' }}。
                </span>
              </NAlert>

              <NFormItem required :show-feedback="false">
                <template #label>
                  <StdFieldLabel label="变更原因" tip="说明本次修订或退回重提的具体依据，将记入审批记录与历史归档" />
                </template>
                <NInput v-model:value="form.changeReason" placeholder="请输入变更或修改原因..." />
              </NFormItem>
            </div>

            <!-- 清爽三页签分层填写 -->
            <NTabs v-model:value="activeTab" type="line" animated>
              <!-- 页签一：基础属性（标识 · 定义 · 表示与值域） -->
              <NTabPane name="basic" tab="基础属性">
                <div class="flex flex-col gap-24px pt-6px">
                  <!-- 分组 1：基础标识 -->
                  <section>
                    <div
                      class="mb-14px flex items-center justify-between border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <div class="flex items-center gap-8px">
                        <span class="h-14px w-3px rounded-full bg-primary" />
                        <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">基础标识</span>
                      </div>
                      <NTooltip trigger="hover">
                        <template #trigger>
                          <NButton size="tiny" quaternary type="primary" @click="handleComposeCnName">
                            按三词合成中文名
                          </NButton>
                        </template>
                        根据下方「对象类词 + 特性词 + 表示词」自动拼接标准中文名称
                      </NTooltip>
                    </div>

                    <div class="grid grid-cols-1 gap-x-18px gap-y-14px md:grid-cols-2">
                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="中文名称"
                            tip="第 2 项：建议按「对象类词 + 特性词 + 表示词」命名，失焦后自动生成全拼与标识符"
                          />
                        </template>
                        <NInput
                          v-model:value="form.cnName"
                          placeholder="如：公民身份号码"
                          @blur="handleAutoFillPinyin()"
                        />
                      </NFormItem>

                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="标识符"
                            tip="第 5 项：中文名拼音首字母大写，同库重名时自动追加 01~99 防重后缀"
                          />
                        </template>
                        <NInputGroup>
                          <NInput
                            v-model:value="form.identifier"
                            placeholder="如：GMSFHM"
                            class="font-mono"
                            @blur="runFormalCheck"
                          />
                          <NButton secondary @click="handleAutoFillPinyin()">生成</NButton>
                        </NInputGroup>
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="中文全拼"
                            tip="第 4 项：小写拼音以连字符分隔，由中文名称自动生成；遇多音字可点击下方音节校正"
                          />
                        </template>
                        <NInput
                          v-model:value="form.cnPinyin"
                          placeholder="如：gong-min-shen-fen-hao-ma"
                          class="font-mono"
                        />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="英文名称" tip="第 3 项：英文单词间以空格分隔，禁用特殊字符" />
                        </template>
                        <NInput
                          v-model:value="form.enName"
                          placeholder="如：Citizen Identity Number"
                          @blur="runFormalCheck"
                        />
                      </NFormItem>

                      <!-- 多音字校正条（仅存在多音字时轻柔浮现） -->
                      <div
                        v-if="charOptions.some(c => c.options.length > 1)"
                        class="flex flex-wrap items-center gap-8px rounded-6px bg-amber-50/70 px-12px py-8px text-12px md:col-span-2 dark:bg-amber-950/30"
                      >
                        <span class="font-medium text-amber-700 dark:text-amber-300">多音字校正：</span>
                        <template v-for="(opt, idx) in charOptions" :key="`${opt.ch}-${idx}`">
                          <span
                            v-if="opt.options.length > 1"
                            class="inline-flex items-center gap-4px rounded border border-amber-300/60 bg-white/70 px-6px py-2px dark:bg-slate-900/50"
                          >
                            <b>{{ opt.ch }}</b>
                            <NTag
                              v-for="syl in opt.options"
                              :key="syl"
                              size="tiny"
                              class="cursor-pointer"
                              :type="opt.selected === syl ? 'primary' : 'default'"
                              @click="handleSelectPolyphone(idx, syl)"
                            >
                              {{ syl }}
                            </NTag>
                          </span>
                        </template>
                        <span v-if="autoFillTrace" class="text-slate-500">{{ autoFillTrace }}</span>
                      </div>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="同义名称"
                            tip="第 8 项：多个业务别名用英文逗号分隔，将参与智能贯标推荐与查重匹配"
                          />
                        </template>
                        <NInput v-model:value="form.synonyms" placeholder="如：身份证号,身份证号码,证件号码" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="语境" tip="第 6 项：说明该数据元适用的业务场景与行业范围" />
                        </template>
                        <NInput v-model:value="form.contextDesc" placeholder="如：政法大数据全行业通用" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="内部标识符"
                            tip="第 1 项：保存/提交时系统自动生成 DE+8位 唯一编号（永不复用）；右侧可选填兼容旧 5 位编码"
                          />
                        </template>
                        <div class="grid w-full grid-cols-12 gap-8px">
                          <NInput
                            :value="form.internalId"
                            disabled
                            placeholder="保存后自动发号"
                            class="col-span-7 font-mono"
                          />
                          <NInput
                            v-model:value="form.legacyId"
                            placeholder="旧5位编号(选填)"
                            class="col-span-5 font-mono"
                          />
                        </div>
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="版本号"
                            tip="第 7 项（Vm.n.(x)）：主版本 m 为核心必选属性变更，次版本 n 为描述修订，括号 (x) 仅绑定代码集时展示并自动联动"
                          />
                        </template>
                        <NInput :value="`V${formatDeVersion(form)}`" disabled class="font-mono" />
                      </NFormItem>
                    </div>
                  </section>

                  <!-- 分组 2：业务定义 -->
                  <section>
                    <div
                      class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <span class="h-14px w-3px rounded-full bg-primary" />
                      <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">业务定义</span>
                    </div>

                    <div class="grid grid-cols-1 gap-x-18px gap-y-14px md:grid-cols-2">
                      <NFormItem required class="md:col-span-2" :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="业务说明" tip="第 9 项：清晰无歧义的权威业务语义定义与采集统计口径" />
                        </template>
                        <NInput
                          v-model:value="form.description"
                          type="textarea"
                          :rows="2"
                          placeholder="请输入清晰的业务语义定义..."
                          @blur="runFormalCheck"
                        />
                      </NFormItem>

                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="对象类词"
                            tip="第 10 项：标识现实或抽象的业务对象，如公民、警情、案件、车辆"
                          />
                        </template>
                        <NAutoComplete
                          v-model:value="form.objectClass"
                          :options="COMMON_OBJECT_CLASSES"
                          placeholder="如：公民 / 警情 / 案件"
                          @blur="runFormalCheck"
                        />
                      </NFormItem>

                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="特性词"
                            tip="第 11 项：描述对象类的某一具体属性特征，如身份、性别、编号、详细描述"
                          />
                        </template>
                        <NAutoComplete
                          v-model:value="form.propertyTerm"
                          :options="COMMON_PROPERTY_TERMS"
                          placeholder="如：身份 / 性别 / 编号"
                          @blur="runFormalCheck"
                        />
                      </NFormItem>

                      <NFormItem class="md:col-span-2" :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="应用约束"
                            tip="第 12 项：填写采集、校验或业务使用过程中的特殊约束要求"
                          />
                        </template>
                        <NInput
                          v-model:value="form.appConstraint"
                          placeholder="如：必填，入库前须执行 GB 11643 校验位检验，末位 X 须大写"
                        />
                      </NFormItem>
                    </div>
                  </section>

                  <!-- 分组 3：表示与值域 -->
                  <section>
                    <div
                      class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <span class="h-14px w-3px rounded-full bg-primary" />
                      <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">表示与值域</span>
                    </div>

                    <div class="grid grid-cols-1 items-start gap-x-18px gap-y-14px md:grid-cols-3">
                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="表示词" tip="第 16 项：切换表示词后自动联动推荐默认数据类型与格式" />
                        </template>
                        <NSelect
                          v-model:value="form.repTerm"
                          :options="GA_REP_TERM_OPTIONS"
                          @update:value="handleRepTermChange"
                        />
                      </NFormItem>

                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="数据类型" tip="第 17 项：遵循八大基础数据类型规范" />
                        </template>
                        <NSelect
                          v-model:value="form.dataType"
                          :options="GA_DATA_TYPE_OPTIONS"
                          @update:value="handleDataTypeChange"
                        />
                      </NFormItem>

                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="表示格式"
                            tip="第 18 项：如 c18（定长18字符）、c..100（变长）、n..14,2（数值）、d8（日期）；可点选下方常用格式快速填入"
                          />
                        </template>
                        <NInput
                          v-model:value="form.dataFormat"
                          placeholder="如：c18 / c..100"
                          class="font-mono"
                          @blur="runFormalCheck"
                        />
                      </NFormItem>

                      <div
                        v-if="currentFormatPresets.length > 0"
                        class="flex flex-wrap items-center justify-end gap-5px -mt-6px md:col-span-3"
                      >
                        <span class="text-11px text-slate-400">常用格式：</span>
                        <NTag
                          v-for="preset in currentFormatPresets"
                          :key="preset"
                          size="tiny"
                          :bordered="false"
                          class="cursor-pointer font-mono"
                          :type="form.dataFormat === preset ? 'primary' : 'default'"
                          @click="
                            form.dataFormat = preset;
                            runFormalCheck();
                          "
                        >
                          {{ preset }}
                        </NTag>
                      </div>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="值域方式"
                            tip="第 19 项：选择合法取值的约束方式；绑定标准代码集时会自动联动版本号 (x) 与长度"
                          />
                        </template>
                        <NSelect
                          v-model:value="form.valueDomainType"
                          :options="VALUE_DOMAIN_TYPE_OPTIONS"
                          @update:value="runFormalCheck"
                        />
                      </NFormItem>

                      <NFormItem
                        v-if="form.valueDomainType === 'CODE_SET'"
                        class="md:col-span-2"
                        :show-feedback="false"
                      >
                        <template #label>
                          <StdFieldLabel
                            label="绑定代码集"
                            tip="选中后自动填充码表版本号 (x) 及默认长度；后续码表升版时将自动级联同步"
                          />
                        </template>
                        <NSelect
                          v-model:value="form.codeSetId"
                          :options="codeSetOptions"
                          filterable
                          clearable
                          placeholder="选择平台标准代码集"
                          @update:value="handleCodeSetSelected"
                        />
                      </NFormItem>

                      <NFormItem v-else class="md:col-span-2" :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="值域说明" tip="填写参考标准文号、内联枚举列表或区间正则规则" />
                        </template>
                        <NInput v-model:value="form.valueDomainDesc" placeholder="参考标准文号、枚举值或正则约束" />
                      </NFormItem>

                      <!-- 仅数值型显示计量单位，避免非数值型出现大量灰显冗余行 -->
                      <NFormItem v-if="isNumericType" class="md:col-span-3" :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="计量单位" tip="第 21 项：仅数据类型为数值型（numeric）时适用" />
                        </template>
                        <NAutoComplete
                          v-model:value="form.unit"
                          :options="COMMON_UNITS"
                          placeholder="如：元 / 万元 / 人 / 千米 / %"
                          @blur="runFormalCheck"
                        />
                      </NFormItem>

                      <!-- 归一化双轨（默认折叠为单行清爽开关，开启后展开详情） -->
                      <div
                        class="rounded-8px border border-slate-200/80 bg-slate-50/60 px-14px py-10px md:col-span-3 dark:border-slate-700/80 dark:bg-slate-800/40"
                      >
                        <div class="flex items-center justify-between gap-10px">
                          <StdFieldLabel
                            label="归一化双轨"
                            tip="第 20 项：开启后可按预设规则同时保留原值与归一化值，系统自动反转 DE 内部标识符作为倒序归一化编码"
                          />
                          <NSwitch
                            size="small"
                            :value="form.normFlag === '1'"
                            @update:value="v => handleNormFlagChange(v ? '1' : '0')"
                          />
                        </div>

                        <div
                          v-if="form.normFlag === '1'"
                          class="mt-12px grid grid-cols-1 gap-x-14px gap-y-12px border-t border-slate-200/70 pt-12px md:grid-cols-3 dark:border-slate-700/70"
                        >
                          <NFormItem class="md:col-span-2" :show-feedback="false">
                            <template #label>
                              <StdFieldLabel label="归一化算子" tip="选择平台预置的数据归一化转换算子" />
                            </template>
                            <NSelect
                              v-model:value="form.normRuleType"
                              :options="NORM_RULE_OPTIONS"
                              clearable
                              size="small"
                              placeholder="选择归一化算子"
                              @update:value="runFormalCheck"
                            />
                          </NFormItem>

                          <NFormItem :show-feedback="false">
                            <template #label>
                              <StdFieldLabel label="倒序编码" tip="由内部标识符自动反转生成，用于标识归一化伴生字段" />
                            </template>
                            <NInput
                              :value="form.normCode"
                              disabled
                              size="small"
                              placeholder="自动生成"
                              class="font-mono"
                            />
                          </NFormItem>

                          <NFormItem class="md:col-span-3" :show-feedback="false">
                            <template #label>
                              <StdFieldLabel label="归一化说明" tip="补充说明归一化处理口径与原值保留规则" />
                            </template>
                            <NInput
                              v-model:value="form.normRuleDesc"
                              size="small"
                              placeholder="补充说明归一化转换与原值保留口径..."
                            />
                          </NFormItem>
                        </div>
                      </div>
                    </div>
                  </section>
                </div>
              </NTabPane>

              <!-- 页签二：关系与管理（管理信息 · 分类与关系 · 跨单位融合） -->
              <NTabPane name="manage" :tab="manageCount > 0 ? `关系与管理 (${manageCount})` : '关系与管理'">
                <div class="flex flex-col gap-24px pt-6px">
                  <!-- 分组 1：管理信息 -->
                  <section>
                    <div
                      class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <span class="h-14px w-3px rounded-full bg-primary" />
                      <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">管理信息</span>
                    </div>

                    <div class="grid grid-cols-1 gap-x-18px gap-y-14px md:grid-cols-2">
                      <NFormItem required :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="提交机构" tip="第 23 项：默认自动带出当前登录人所属部门" />
                        </template>
                        <NInput v-model:value="form.submitOrg" placeholder="默认当前所属部门" @blur="runFormalCheck" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="注册机构" tip="第 24 项：负责形式审查与标准登记的注册管理机构" />
                        </template>
                        <NInput v-model:value="form.registerOrg" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="主要起草人" tip="第 25 项：默认自动带出当前登录人姓名" />
                        </template>
                        <NInput v-model:value="form.drafter" placeholder="默认当前登录人" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="标准依据文档" tip="关联引用的国家标准、行业标准或地方规范文件" />
                        </template>
                        <NSelect
                          v-model:value="form.docId"
                          :options="docOptions"
                          filterable
                          clearable
                          placeholder="选择引用的标准依据文档"
                        />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="当前状态" tip="第 22 项：遵循标准变更审批生命周期自动流转" />
                        </template>
                        <NTag :type="STD_STATUS_TAG_MAP[form.status] || 'default'" :bordered="false" size="medium">
                          {{ form.status || '原始' }}
                        </NTag>
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="批准日期" tip="第 26 项：终审批准生效后由系统自动写入 YYYYMMDD" />
                        </template>
                        <NInput
                          v-model:value="form.approveDate"
                          :disabled="!deId"
                          placeholder="终审通过后自动写入"
                          class="font-mono"
                        />
                      </NFormItem>

                      <NFormItem class="md:col-span-2" :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="备注" tip="第 29 项：补充填写使用说明、版本变更注意事项等附加信息" />
                        </template>
                        <NInput
                          v-model:value="form.remark"
                          type="textarea"
                          :rows="2"
                          placeholder="可选填写补充备注..."
                        />
                      </NFormItem>
                    </div>
                  </section>

                  <!-- 分组 2：分类与数据元关系 -->
                  <section>
                    <div
                      class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <span class="h-14px w-3px rounded-full bg-primary" />
                      <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">分类与语义关系</span>
                    </div>

                    <div class="grid grid-cols-1 gap-x-18px gap-y-14px md:grid-cols-2">
                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="分类方案" tip="第 13 项：数据元归属的主题分类标准体系名称" />
                        </template>
                        <NInput v-model:value="form.classScheme" placeholder="如：GB/T 7027 公安基础分类" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="分类方案值" tip="第 14 项：数据元在分类方案下的具体类目代码或名称" />
                        </template>
                        <NInput v-model:value="form.classValue" placeholder="如：01 人员基础信息" />
                      </NFormItem>
                    </div>

                    <div
                      class="mt-14px rounded-8px border border-slate-200/80 bg-slate-50/50 p-12px dark:border-slate-700/80 dark:bg-slate-800/30"
                    >
                      <div class="mb-10px flex items-center justify-between">
                        <StdFieldLabel
                          label="数据元关系"
                          tip="第 15 项：支持 Derive-from / Compose-of / Replace-of / Link-with；声明 Link-with 强配对后逻辑模型编译时会自动检查成对完整性"
                        />
                        <NButton size="tiny" secondary type="primary" @click="addRelationRow">+ 添加关系</NButton>
                      </div>
                      <div v-if="form.relationsJson?.length === 0" class="py-6px text-12px text-slate-400">
                        暂未配置关联数据元关系
                      </div>
                      <div v-else class="flex flex-col gap-8px">
                        <div v-for="(rel, idx) in form.relationsJson" :key="idx" class="grid grid-cols-12 gap-8px">
                          <div class="col-span-3">
                            <NSelect v-model:value="rel.relationType" :options="RELATION_TYPE_OPTIONS" size="small" />
                          </div>
                          <div class="col-span-5">
                            <NSelect
                              :value="rel.targetDeId"
                              :options="targetDeOptions"
                              filterable
                              placeholder="选择目标数据元"
                              size="small"
                              @update:value="v => handleRelationTargetChange(rel, v)"
                            />
                          </div>
                          <div class="col-span-3">
                            <NInput v-model:value="rel.remark" placeholder="关系说明" size="small" />
                          </div>
                          <div class="col-span-1 flex items-center justify-end">
                            <NButton size="tiny" quaternary type="error" @click="form.relationsJson.splice(idx, 1)">
                              删除
                            </NButton>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>

                  <!-- 分组 3：跨单位融合编码 -->
                  <section>
                    <div
                      class="mb-14px flex items-center justify-between border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <div class="flex items-center gap-8px">
                        <span class="h-14px w-3px rounded-full bg-primary" />
                        <StdFieldLabel
                          label="跨单位融合编码"
                          tip="第 27~28 项：涉及网安、技侦、政法委、检法等跨单位协同共享时，维护对应的融合编码映射"
                        />
                      </div>
                      <NButton size="tiny" secondary type="primary" @click="addFusionRow">+ 添加融合单位</NButton>
                    </div>

                    <div v-if="form.fusionsJson?.length === 0" class="py-6px text-12px text-slate-400">
                      暂未配置跨单位融合编码映射
                    </div>
                    <div v-else class="flex flex-col gap-8px">
                      <div v-for="(fus, idx) in form.fusionsJson" :key="idx" class="grid grid-cols-12 gap-8px">
                        <div class="col-span-4">
                          <NSelect
                            v-model:value="fus.orgType"
                            :options="FUSION_ORG_OPTIONS"
                            size="small"
                            @update:value="v => handleFusionOrgChange(fus, v)"
                          />
                        </div>
                        <div class="col-span-7">
                          <NInput
                            v-model:value="fus.code"
                            placeholder="融合编码（如：B020005 / ZFW_GMSFHM）"
                            size="small"
                            class="font-mono"
                            @blur="runFormalCheck"
                          />
                        </div>
                        <div class="col-span-1 flex items-center justify-end">
                          <NButton size="tiny" quaternary type="error" @click="form.fusionsJson.splice(idx, 1)">
                            删除
                          </NButton>
                        </div>
                      </div>
                    </div>
                  </section>
                </div>
              </NTabPane>

              <!-- 页签三：治理规则（安全分级脱敏 + 清洗/UDF 规则链） -->
              <NTabPane name="governance" :tab="governanceCount > 0 ? `治理规则 (${governanceCount})` : '治理规则'">
                <div class="flex flex-col gap-24px pt-6px">
                  <!-- 分组 1：安全分级与脱敏 -->
                  <section>
                    <div
                      class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <span class="h-14px w-3px rounded-full bg-primary" />
                      <StdFieldLabel
                        label="安全分级与脱敏联动"
                        tip="关联平台分类分级规则后，自动预填下方 4 项默认安全属性，并在物理列贯标时按策略自动正向派生"
                      />
                    </div>

                    <div class="grid grid-cols-1 gap-x-18px gap-y-14px md:grid-cols-3">
                      <NFormItem class="md:col-span-2" :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="关联分类分级规则"
                            tip="直连现网分类分级规则库，选中即自动预填字段分类、敏感度、记录密级与脱敏策略"
                          />
                        </template>
                        <NSelect
                          v-model:value="form.classificationRuleId"
                          :options="clsRuleOptions"
                          filterable
                          clearable
                          placeholder="选择分类分级规则（可选）"
                          @update:value="handleClassificationRuleChange"
                        />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel
                            label="安全派生策略"
                            tip="当物理表字段落标绑定此数据元时，控制是否自动将安全属性同步至物理列"
                          />
                        </template>
                        <NSelect v-model:value="form.securityDerivePolicy" :options="SECURITY_DERIVE_POLICY_OPTIONS" />
                      </NFormItem>
                    </div>

                    <div
                      class="mt-14px grid grid-cols-1 gap-x-14px gap-y-12px rounded-8px border border-slate-200/80 bg-slate-50/60 p-12px md:grid-cols-4 dark:border-slate-700/80 dark:bg-slate-800/40"
                    >
                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="字段分类" tip="默认字段分类编码（01~16、99），如 01 个人身份标识" />
                        </template>
                        <NInput v-model:value="form.defaultFieldCategory" placeholder="如：01" size="small" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="敏感度分级" tip="默认敏感度级别编码（01~08），如 02 身份数据" />
                        </template>
                        <NInput v-model:value="form.defaultSensitivityCategory" placeholder="如：02" size="small" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="记录密级" tip="记录级敏感度编码（01~99），01 为最高敏感" />
                        </template>
                        <NInput v-model:value="form.defaultRecordSensitivity" placeholder="如：01" size="small" />
                      </NFormItem>

                      <NFormItem :show-feedback="false">
                        <template #label>
                          <StdFieldLabel label="脱敏策略" tip="默认脱敏算法标识，如 ID_CARD、MOBILE_PHONE、NAME" />
                        </template>
                        <NInput v-model:value="form.defaultMaskStrategy" placeholder="如：ID_CARD" size="small" />
                      </NFormItem>
                    </div>
                  </section>

                  <!-- 分组 2：清洗与 UDF 规则链 -->
                  <section>
                    <div
                      class="mb-14px flex flex-wrap items-center justify-between gap-8px border-b border-slate-100 pb-8px dark:border-slate-800"
                    >
                      <div class="flex items-center gap-8px">
                        <span class="h-14px w-3px rounded-full bg-primary" />
                        <StdFieldLabel
                          label="清洗与 UDF 规则链"
                          tip="按「转码前预清洗 → 转码后复核 → 出库脱敏」有序编排，支持 Doris / PG / DM8 / Spark 多引擎 SQL 实时编译预览"
                        />
                      </div>
                      <NSpace size="small">
                        <NSelect
                          v-model:value="previewDialect"
                          :options="DIALECT_OPTIONS"
                          size="small"
                          class="w-116px"
                        />
                        <NButton size="small" secondary :loading="compileLoading" @click="previewCompiledRuleChain">
                          预览 SQL
                        </NButton>
                        <NButton size="small" type="primary" secondary @click="addRuleBindingRow">+ 添加规则</NButton>
                      </NSpace>
                    </div>

                    <div
                      v-if="ruleBindings.length === 0"
                      class="rounded-8px border border-dashed border-slate-200 py-20px text-center text-12px text-slate-400 dark:border-slate-700"
                    >
                      暂未绑定清洗或 UDF 规则步骤
                    </div>
                    <div v-else class="flex flex-col gap-8px">
                      <div
                        v-for="(rb, idx) in ruleBindings"
                        :key="idx"
                        class="grid grid-cols-12 items-center gap-8px rounded-6px border border-slate-200/80 p-8px dark:border-slate-700"
                      >
                        <div class="col-span-1 text-center font-mono font-semibold text-12px text-slate-500">
                          #{{ idx + 1 }}
                        </div>
                        <div class="col-span-4">
                          <NSelect v-model:value="rb.ruleId" :options="udfRuleOptions" filterable size="small" />
                        </div>
                        <div class="col-span-3">
                          <NSelect v-model:value="rb.triggerStage" :options="TRIGGER_STAGE_OPTIONS" size="small" />
                        </div>
                        <div class="col-span-2">
                          <NSelect v-model:value="rb.onErrorPolicy" :options="ON_ERROR_POLICY_OPTIONS" size="small" />
                        </div>
                        <div class="col-span-2 flex justify-end gap-2px">
                          <NButton size="tiny" quaternary :disabled="idx === 0" @click="moveRuleRow(idx, -1)">
                            上移
                          </NButton>
                          <NButton
                            size="tiny"
                            quaternary
                            :disabled="idx === ruleBindings.length - 1"
                            @click="moveRuleRow(idx, 1)"
                          >
                            下移
                          </NButton>
                          <NButton size="tiny" quaternary type="error" @click="ruleBindings.splice(idx, 1)">删</NButton>
                        </div>
                      </div>
                    </div>

                    <div
                      v-if="compiledSql"
                      class="mt-10px whitespace-pre-wrap rounded-6px bg-slate-900 p-10px font-mono text-11px text-emerald-300"
                    >
                      {{ compiledSql }}
                    </div>
                  </section>
                </div>
              </NTabPane>
            </NTabs>
          </div>
        </NSpin>

        <template #footer>
          <div class="flex w-full flex-wrap items-center justify-between gap-10px">
            <!-- 左侧：紧凑的形式校验弹窗胶囊，不再占用表单正文空间 -->
            <NPopover trigger="click" placement="top-start" :width="460">
              <template #trigger>
                <NButton size="small" quaternary @click="!formalReport && runFormalCheck()">
                  <span class="inline-flex items-center gap-6px text-12px">
                    <span
                      class="inline-block h-7px w-7px rounded-full"
                      :class="
                        !formalReport
                          ? 'bg-slate-400'
                          : formalReport.passed
                            ? formalReport.warningCount > 0
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                            : 'bg-rose-500'
                      "
                    />
                    <span v-if="!formalReport">形式校验</span>
                    <span v-else-if="formalReport.passed">
                      形式校验通过{{ formalReport.warningCount > 0 ? `（${formalReport.warningCount} 项提醒）` : '' }}
                    </span>
                    <span v-else class="text-rose-600 dark:text-rose-400">
                      形式校验：{{ formalReport.errorCount }} 项待修正
                    </span>
                  </span>
                </NButton>
              </template>

              <div class="flex flex-col gap-10px">
                <div class="flex items-center justify-between">
                  <span class="font-semibold text-13px">前置形式校验（6 项）</span>
                  <NButton size="tiny" secondary type="primary" @click="runFormalCheck">重新校验</NButton>
                </div>
                <div v-if="!formalReport" class="py-8px text-12px text-slate-400">
                  请先填写中文名称或标识符后点击「重新校验」
                </div>
                <div v-else class="flex flex-col gap-6px">
                  <div
                    v-for="item in formalReport.items"
                    :key="item.code"
                    class="flex items-start gap-8px text-12px leading-relaxed"
                  >
                    <NTag
                      size="tiny"
                      :bordered="false"
                      :type="item.level === 'PASS' ? 'success' : item.level === 'WARN' ? 'warning' : 'error'"
                      class="mt-2px shrink-0"
                    >
                      {{ item.level === 'PASS' ? '通过' : item.level === 'WARN' ? '提醒' : '错误' }}
                    </NTag>
                    <div class="min-w-0">
                      <span class="font-medium text-slate-700 dark:text-slate-200">{{ item.label }}：</span>
                      <span class="text-slate-500 dark:text-slate-400">{{ item.message }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </NPopover>

            <NSpace size="small">
              <NButton size="small" @click="show = false">取消</NButton>
              <NButton
                v-if="!isStandardStatus && !resubmitOrder"
                size="small"
                :loading="saving"
                @click="handleSubmit(false)"
              >
                暂存草稿
              </NButton>
              <NButton size="small" type="primary" :loading="saving" @click="handleSubmit(true)">
                {{ isStandardStatus ? '提交变更审批' : resubmitOrder ? '重新提交审批' : '提交审批' }}
              </NButton>
            </NSpace>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 物理字段抽取预填弹窗 -->
    <NModal v-model:show="extractModalShow" preset="card" title="从物理表字段抽取预填" class="w-720px">
      <div class="flex flex-col gap-12px">
        <div class="grid grid-cols-12 gap-8px">
          <div class="col-span-9">
            <NInput
              v-model:value="physKeyword"
              placeholder="输入物理表名、列名或中文注释关键词..."
              size="small"
              clearable
              class="w-full"
              @keyup.enter="searchPhysicalCols"
              @clear="searchPhysicalCols"
            />
          </div>
          <div class="col-span-3">
            <NButton size="small" type="primary" block :loading="physLoading" @click="searchPhysicalCols">
              搜索物理列
            </NButton>
          </div>
        </div>
        <NSpin :show="physLoading">
          <div class="max-h-360px flex flex-col gap-6px overflow-y-auto">
            <div
              v-for="col in physColumns"
              :key="String(col.columnId)"
              class="flex items-center justify-between rounded-6px border border-slate-200 px-12px py-8px text-12px dark:border-slate-700"
            >
              <div class="min-w-0 pr-10px">
                <div class="flex flex-wrap items-center gap-6px font-mono font-semibold">
                  <span>{{ col.tableName }}.{{ col.columnName }}</span>
                  <NTag size="tiny" :bordered="false">
                    {{ col.dataType }}{{ col.dataLength ? `(${col.dataLength})` : '' }}
                  </NTag>
                  <NTag v-if="col.recognizedEntityType" size="tiny" type="warning" :bordered="false">
                    已识别：{{ col.recognizedEntityType }}
                  </NTag>
                </div>
                <div class="mt-2px text-slate-500">注释：{{ col.displayComment || '-' }}</div>
              </div>
              <NButton
                size="tiny"
                type="primary"
                secondary
                class="shrink-0"
                @click="applyPhysicalColumnExtract(col.columnId)"
              >
                抽取预填
              </NButton>
            </div>
            <NEmpty v-if="!physLoading && physColumns.length === 0" description="未找到匹配的物理表字段" />
          </div>
        </NSpin>
      </div>
    </NModal>
  </div>
</template>
