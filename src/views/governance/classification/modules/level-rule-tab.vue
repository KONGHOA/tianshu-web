<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { NButton, NPopconfirm, NSwitch, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteClassificationRule,
  fetchDeleteDerivationRule,
  fetchDeleteRecordGradingRule,
  fetchDeleteSecurityLevel,
  fetchDeleteTableGradingRule,
  fetchGetClassificationRuleList,
  fetchGetDerivationRules,
  fetchGetRecordGradingRules,
  fetchGetTableGradingRules,
  fetchSaveDerivationRule,
  fetchSaveRecordGradingRule,
  fetchSaveSecurityLevel,
  fetchSaveTableGradingRule,
  fetchTestRecordGrading,
  fetchToggleClassificationRule,
  fetchToggleDerivationRule,
  fetchToggleRecordGradingRule,
  fetchToggleSecurityLevel,
  fetchToggleTableGradingRule
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import RuleOperateDrawer from './rule-operate-drawer.vue';
import RuleTesterModal from './rule-tester-modal.vue';

defineOptions({ name: 'LevelRuleTab' });

interface Props {
  securityLevels: Api.GovernanceClassification.SecurityLevel[];
  validators: Api.Metadata.EntityValidatorMeta[];
  refreshTick: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const { hasAuth } = useAuth();
const { options: tierOptions } = useDict('gov_national_tier');
const { options: recordRuleTypeOptions } = useDict('gov_record_rule_type');
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const { options: categoryOptions } = useDict('meta_entity_category');
useDict('meta_cls_match_mode');
useDict('meta_mask_strategy');
useDict('meta_ga_field_category');
useDict('meta_ga_sensitivity_category');

const canManage = computed(
  () =>
    hasAuth('governance:classification:manage') ||
    hasAuth('metadata:classification:rule:manage')
);

const subTab = ref<'levels' | 'tableRules' | 'recordRules' | 'derivation' | 'entityRules'>('levels');

const levelOptions = computed(() =>
  props.securityLevels
    .filter(lv => lv.levelId)
    .map(lv => ({ label: `${lv.levelCode} ${lv.levelName}`, value: String(lv.levelId) }))
);

const levelMapById = computed(() => {
  const m = new Map<string, Api.GovernanceClassification.SecurityLevel>();
  for (const lv of props.securityLevels) {
    if (lv.levelId) m.set(String(lv.levelId), lv);
  }
  return m;
});

// ==================== 1. 双轨安全级别 ====================
const levelModalVisible = ref(false);
const levelSaving = ref(false);
const levelForm = reactive<Api.GovernanceClassification.SecurityLevel>({
  levelId: null,
  levelCode: '',
  levelName: '',
  levelRank: 1,
  nationalTier: 'GENERAL',
  gaLevelCode: '05',
  gaLevelMin: 60,
  gaLevelMax: 89,
  impactObject: '',
  impactDegree: '',
  requireEncrypt: '0',
  requireMask: '0',
  requireApprovalExport: '0',
  colorHex: '#0284c7',
  description: '',
  enabled: '1'
});

function openLevelModal(row?: Api.GovernanceClassification.SecurityLevel) {
  if (row) {
    Object.assign(levelForm, { ...row, levelId: row.levelId ? String(row.levelId) : null });
  } else {
    Object.assign(levelForm, {
      levelId: null,
      levelCode: '',
      levelName: '',
      levelRank: 3,
      nationalTier: 'GENERAL',
      gaLevelCode: '03',
      gaLevelMin: 30,
      gaLevelMax: 59,
      impactObject: '',
      impactDegree: '',
      requireEncrypt: '0',
      requireMask: '1',
      requireApprovalExport: '0',
      colorHex: '#d97706',
      description: '',
      enabled: '1'
    });
  }
  levelModalVisible.value = true;
}

async function saveLevel() {
  if (!levelForm.levelCode.trim() || !levelForm.levelName.trim()) {
    window.$message?.warning('级别编码与业务展示名称不能为空');
    return;
  }
  if (!levelForm.gaLevelCode?.trim()) {
    window.$message?.warning('请填写默认记录级编码');
    return;
  }
  levelSaving.value = true;
  try {
    const { error } = await fetchSaveSecurityLevel({ ...levelForm });
    if (!error) {
      window.$message?.success('安全级别配置已保存');
      levelModalVisible.value = false;
      emit('changed');
    }
  } finally {
    levelSaving.value = false;
  }
}

async function toggleLevel(row: Api.GovernanceClassification.SecurityLevel, v: boolean) {
  if (!row.levelId) return;
  const { error } = await fetchToggleSecurityLevel(row.levelId, v ? '1' : '0');
  if (!error) emit('changed');
}

async function deleteLevel(row: Api.GovernanceClassification.SecurityLevel) {
  if (!row.levelId) return;
  const { error } = await fetchDeleteSecurityLevel(row.levelId);
  if (!error) {
    window.$message?.success('已删除自定义安全级别');
    emit('changed');
  }
}

const levelColumns = computed<DataTableColumns<Api.GovernanceClassification.SecurityLevel>>(() => [
  {
    key: 'levelCode',
    title: '安全级别',
    width: 155,
    render: row => (
      <span
        class="inline-flex items-center rd-4px px-8px py-2px text-12px text-white font-600"
        style={{ backgroundColor: row.colorHex || '#0284c7' }}
      >
        {row.levelCode} {row.levelName}
      </span>
    )
  },
  {
    key: 'nationalTier',
    title: '法定分类层级',
    width: 110,
    align: 'center',
    render: row => <DictTag size="small" value={row.nationalTier} dictCode="gov_national_tier" />
  },
  {
    key: 'gaMapping',
    title: '记录级映射区间',
    width: 140,
    render: row => (
      <span class="text-12px font-mono tabular-nums">
        默认 {row.gaLevelCode} ({row.gaLevelMin}~{row.gaLevelMax})
      </span>
    )
  },
  {
    key: 'baseline',
    title: '保护基线',
    width: 210,
    render: row => (
      <div class="flex flex-wrap gap-4px">
        {row.requireEncrypt === '1' && <NTag size="tiny" bordered={false} type="error">强制加密</NTag>}
        {row.requireMask === '1' && <NTag size="tiny" bordered={false} type="warning">强制脱敏</NTag>}
        {row.requireApprovalExport === '1' && <NTag size="tiny" bordered={false} type="info">导出审批</NTag>}
        {row.requireEncrypt !== '1' && row.requireMask !== '1' && row.requireApprovalExport !== '1' && (
          <span class="text-12px text-slate-400">常规内网访问</span>
        )}
      </div>
    )
  },
  { key: 'impactObject', title: '受侵害影响对象', minWidth: 180, ellipsis: { tooltip: true } },
  { key: 'description', title: '定级口径说明', minWidth: 220, ellipsis: { tooltip: true } },
  {
    key: 'enabled',
    title: '启用',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch size="small" value={row.enabled === '1'} disabled={!canManage.value} onUpdateValue={v => toggleLevel(row, v)} />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 115,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="primary" onClick={() => openLevelModal(row)}>
            编辑
          </NButton>
          {row.isBuiltin !== '1' && (
            <NPopconfirm onPositiveClick={() => deleteLevel(row)}>
              {{
                trigger: () => (
                  <NButton text size="tiny" type="error">
                    删除
                  </NButton>
                ),
                default: () => `确认删除「${row.levelName}」？`
              }}
            </NPopconfirm>
          )}
        </div>
      ) : (
        '-'
      )
  }
]);

// ==================== 2. 表级与重要/核心数据自动定级规则 ====================
const tblRuleLoading = ref(false);
const tblRules = ref<Api.GovernanceClassification.TableGradingRule[]>([]);
const tblRuleModalVisible = ref(false);
const tblRuleSaving = ref(false);
const tblRuleForm = reactive<Api.GovernanceClassification.TableGradingRule>({
  ruleId: null,
  ruleName: '',
  targetLevelId: null,
  matchAcquireModes: '',
  matchFieldCategories: '',
  matchSensCategories: '',
  minDistinctCategories: 0,
  minRowCount: 0,
  priority: 50,
  enabled: '1',
  remark: ''
});

async function loadTableRules() {
  tblRuleLoading.value = true;
  try {
    const { data, error } = await fetchGetTableGradingRules();
    if (!error && data) tblRules.value = data;
  } finally {
    tblRuleLoading.value = false;
  }
}

function openTableRuleModal(row?: Api.GovernanceClassification.TableGradingRule) {
  if (row) {
    Object.assign(tblRuleForm, {
      ...row,
      ruleId: row.ruleId ? String(row.ruleId) : null,
      targetLevelId: row.targetLevelId ? String(row.targetLevelId) : null
    });
  } else {
    Object.assign(tblRuleForm, {
      ruleId: null,
      ruleName: '',
      targetLevelId: levelOptions.value[3]?.value || null,
      matchAcquireModes: '',
      matchFieldCategories: '',
      matchSensCategories: '',
      minDistinctCategories: 0,
      minRowCount: 100000,
      priority: 60,
      enabled: '1',
      remark: ''
    });
  }
  tblRuleModalVisible.value = true;
}

async function saveTableRule() {
  if (!tblRuleForm.ruleName.trim() || !tblRuleForm.targetLevelId) {
    window.$message?.warning('规则名称与命中赋予级别不能为空');
    return;
  }
  tblRuleSaving.value = true;
  try {
    const { error } = await fetchSaveTableGradingRule({ ...tblRuleForm });
    if (!error) {
      window.$message?.success('表级自动定级规则已保存');
      tblRuleModalVisible.value = false;
      await loadTableRules();
    }
  } finally {
    tblRuleSaving.value = false;
  }
}

async function toggleTableRule(row: Api.GovernanceClassification.TableGradingRule, v: boolean) {
  if (!row.ruleId) return;
  const { error } = await fetchToggleTableGradingRule(row.ruleId, v ? '1' : '0');
  if (!error) row.enabled = v ? '1' : '0';
}

async function deleteTableRule(row: Api.GovernanceClassification.TableGradingRule) {
  if (!row.ruleId) return;
  const { error } = await fetchDeleteTableGradingRule(row.ruleId);
  if (!error) {
    window.$message?.success('已删除表级定级规则');
    await loadTableRules();
  }
}

const tblRuleColumns = computed<DataTableColumns<Api.GovernanceClassification.TableGradingRule>>(() => [
  { key: 'priority', title: '优先级', width: 72, align: 'center' },
  {
    key: 'ruleName',
    title: '规则名称',
    width: 240,
    render: row => (
      <div class="flex items-center gap-6px">
        <span class="truncate">{row.ruleName}</span>
        {row.isBuiltin === '1' && (
          <NTag size="tiny" bordered={false} type="info">
            预置
          </NTag>
        )}
      </div>
    )
  },
  {
    key: 'targetLevelId',
    title: '命中赋予级别',
    width: 135,
    render: row => {
      const lv = row.targetLevelId ? levelMapById.value.get(String(row.targetLevelId)) : undefined;
      return lv ? (
        <span
          class="inline-flex items-center rd-4px px-7px py-1px text-12px text-white font-600"
          style={{ backgroundColor: lv.colorHex || '#0284c7' }}
        >
          {lv.levelCode} {lv.levelName}
        </span>
      ) : (
        '-'
      );
    }
  },
  {
    key: 'conditions',
    title: '触发条件（渠道 / 字段 / 规模阈值）',
    minWidth: 260,
    render: row => (
      <div class="flex flex-wrap gap-4px text-12px">
        {row.matchAcquireModes && <NTag size="tiny" bordered={false}>渠道:{row.matchAcquireModes}</NTag>}
        {row.matchFieldCategories && <NTag size="tiny" bordered={false} type="info">字段分类:{row.matchFieldCategories}</NTag>}
        {row.matchSensCategories && <NTag size="tiny" bordered={false} type="warning">敏感度:{row.matchSensCategories}</NTag>}
        {(row.minDistinctCategories ?? 0) > 0 && (
          <NTag size="tiny" bordered={false} type="error">≥{row.minDistinctCategories}类敏感要素</NTag>
        )}
        {(row.minRowCount ?? 0) > 0 && (
          <NTag size="tiny" bordered={false} type="error">规模≥{row.minRowCount?.toLocaleString()}行</NTag>
        )}
      </div>
    )
  },
  { key: 'remark', title: '说明', minWidth: 180, ellipsis: { tooltip: true } },
  {
    key: 'enabled',
    title: '启用',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch size="small" value={row.enabled === '1'} disabled={!canManage.value} onUpdateValue={v => toggleTableRule(row, v)} />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 115,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="primary" onClick={() => openTableRuleModal(row)}>
            编辑
          </NButton>
          {row.isBuiltin !== '1' && (
            <NPopconfirm onPositiveClick={() => deleteTableRule(row)}>
              {{
                trigger: () => (
                  <NButton text size="tiny" type="error">
                    删除
                  </NButton>
                ),
                default: () => '确认删除该规则？'
              }}
            </NPopconfirm>
          )}
        </div>
      ) : (
        '-'
      )
  }
]);

// ==================== 3. 行级动态定级规则 + 沙箱试算 ====================
const recRuleLoading = ref(false);
const recRules = ref<Api.GovernanceClassification.RecordGradingRule[]>([]);
const recModalVisible = ref(false);
const recSaving = ref(false);
const recConfigText = ref('{}');
const recForm = reactive<Api.GovernanceClassification.RecordGradingRule>({
  ruleId: null,
  ruleName: '',
  ruleType: 'KEYWORD',
  targetFieldCategories: '',
  matchAcquireModes: '',
  matchConfig: {},
  targetGaLevel: '01',
  targetLevelId: null,
  priority: 50,
  enabled: '1',
  remark: ''
});

// 行级定级沙箱试算状态
const sandboxAcquireMode = ref<string | null>('01');
const sandboxIdCard = ref('11010119900101001X');
const sandboxRelation = ref('同住');
const sandboxRemark = ref('常规核查记录');
const sandboxLoading = ref(false);
const sandboxResult = ref<Api.GovernanceClassification.RecordGradingTestResult | null>(null);

async function loadRecordRules() {
  recRuleLoading.value = true;
  try {
    const { data, error } = await fetchGetRecordGradingRules();
    if (!error && data) recRules.value = data;
  } finally {
    recRuleLoading.value = false;
  }
}

function openRecordRuleModal(row?: Api.GovernanceClassification.RecordGradingRule) {
  if (row) {
    Object.assign(recForm, {
      ...row,
      ruleId: row.ruleId ? String(row.ruleId) : null,
      targetLevelId: row.targetLevelId ? String(row.targetLevelId) : null
    });
    recConfigText.value = JSON.stringify(row.matchConfig || {}, null, 2);
  } else {
    Object.assign(recForm, {
      ruleId: null,
      ruleName: '',
      ruleType: 'KEYWORD',
      targetFieldCategories: '06,15,99',
      matchAcquireModes: '',
      matchConfig: { keywords: ['绝密', '特情'] },
      targetGaLevel: '01',
      targetLevelId: null,
      priority: 50,
      enabled: '1',
      remark: ''
    });
    recConfigText.value = JSON.stringify({ keywords: ['绝密', '特情'] }, null, 2);
  }
  recModalVisible.value = true;
}

async function saveRecordRule() {
  if (!recForm.ruleName.trim() || !recForm.ruleType) {
    window.$message?.warning('规则名称与规则类型不能为空');
    return;
  }
  if (!recForm.targetGaLevel?.trim()) {
    window.$message?.warning('请填写命中赋予记录级');
    return;
  }
  let parsedConfig: Record<string, any> = {};
  try {
    const raw = JSON.parse(recConfigText.value || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      window.$message?.warning('匹配配置必须是合法的 JSON 对象');
      return;
    }
    parsedConfig = raw;
  } catch {
    window.$message?.warning('匹配配置必须是合法的 JSON 对象');
    return;
  }
  recSaving.value = true;
  try {
    const { error } = await fetchSaveRecordGradingRule({ ...recForm, matchConfig: parsedConfig });
    if (!error) {
      window.$message?.success('行级动态定级规则已保存');
      recModalVisible.value = false;
      await loadRecordRules();
    }
  } finally {
    recSaving.value = false;
  }
}

async function runRecordSandbox() {
  sandboxLoading.value = true;
  try {
    const fieldValues: Record<string, string> = {};
    if (sandboxIdCard.value.trim()) fieldValues['01'] = sandboxIdCard.value.trim();
    if (sandboxRelation.value.trim()) fieldValues['04'] = sandboxRelation.value.trim();
    if (sandboxRemark.value.trim()) fieldValues['06'] = sandboxRemark.value.trim();
    const { data, error } = await fetchTestRecordGrading({
      acquireModeCode: sandboxAcquireMode.value || '',
      fieldValues
    });
    if (!error && data) {
      sandboxResult.value = data;
    }
  } finally {
    sandboxLoading.value = false;
  }
}

const recRuleColumns = computed<DataTableColumns<Api.GovernanceClassification.RecordGradingRule>>(() => [
  { key: 'priority', title: '优先级', width: 72, align: 'center' },
  {
    key: 'ruleName',
    title: '规则名称',
    width: 230,
    render: row => (
      <div class="flex items-center gap-6px">
        <span class="truncate">{row.ruleName}</span>
        {row.isBuiltin === '1' && (
          <NTag size="tiny" bordered={false} type="info">
            预置
          </NTag>
        )}
      </div>
    )
  },
  {
    key: 'ruleType',
    title: '规则类型',
    width: 130,
    render: row => <DictTag size="small" value={row.ruleType} dictCode="gov_record_rule_type" />
  },
  { key: 'targetFieldCategories', title: '适用字段分类', width: 130 },
  {
    key: 'targetGaLevel',
    title: '命中赋级',
    width: 95,
    align: 'center',
    render: row => <NTag size="small" bordered={false} type="error">级别 {row.targetGaLevel}</NTag>
  },
  { key: 'remark', title: '业务说明', minWidth: 200, ellipsis: { tooltip: true } },
  {
    key: 'enabled',
    title: '启用',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.enabled === '1'}
        disabled={!canManage.value}
        onUpdateValue={async v => {
          if (!row.ruleId) return;
          const { error } = await fetchToggleRecordGradingRule(row.ruleId, v ? '1' : '0');
          if (!error) row.enabled = v ? '1' : '0';
        }}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 115,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="primary" onClick={() => openRecordRuleModal(row)}>
            编辑
          </NButton>
          {row.isBuiltin !== '1' && (
            <NPopconfirm
              onPositiveClick={async () => {
                if (!row.ruleId) return;
                const { error } = await fetchDeleteRecordGradingRule(row.ruleId);
                if (!error) {
                  window.$message?.success('已删除行级定级规则');
                  await loadRecordRules();
                }
              }}
            >
              {{
                trigger: () => (
                  <NButton text size="tiny" type="error">
                    删除
                  </NButton>
                ),
                default: () => '确认删除该行级定级规则？'
              }}
            </NPopconfirm>
          )}
        </div>
      ) : (
        '-'
      )
  }
]);

// ==================== 4. 关联推导风控规则（18条标准关系） ====================
const derivLoading = ref(false);
const derivRules = ref<Api.GovernanceClassification.DerivationRule[]>([]);
const derivModalVisible = ref(false);
const derivSaving = ref(false);
const derivForm = reactive<Api.GovernanceClassification.DerivationRule>({
  ruleId: null,
  ruleCode: '',
  fromCatCode: '',
  fromCatName: '',
  toCatCode: '',
  toCatName: '',
  riskLevel: 'HIGH',
  riskDesc: '',
  enabled: '1',
  sortOrder: 100
});

async function loadDerivationRules() {
  derivLoading.value = true;
  try {
    const { data, error } = await fetchGetDerivationRules();
    if (!error && data) derivRules.value = data;
  } finally {
    derivLoading.value = false;
  }
}

function openDerivModal(row?: Api.GovernanceClassification.DerivationRule) {
  if (row) {
    Object.assign(derivForm, { ...row, ruleId: row.ruleId ? String(row.ruleId) : null });
  } else {
    Object.assign(derivForm, {
      ruleId: null,
      ruleCode: '',
      fromCatCode: '11',
      fromCatName: '网络身份',
      toCatCode: '01',
      toCatName: '个人证件',
      riskLevel: 'HIGH',
      riskDesc: '',
      enabled: '1',
      sortOrder: 100
    });
  }
  derivModalVisible.value = true;
}

async function saveDerivRule() {
  if (
    !derivForm.ruleCode.trim() ||
    !derivForm.fromCatCode.trim() ||
    !derivForm.fromCatName.trim() ||
    !derivForm.toCatCode.trim() ||
    !derivForm.toCatName.trim()
  ) {
    window.$message?.warning('规则编号、起始分类与目标分类信息均不能为空');
    return;
  }
  derivSaving.value = true;
  try {
    const { error } = await fetchSaveDerivationRule({ ...derivForm });
    if (!error) {
      window.$message?.success('关联推导风控规则已保存');
      derivModalVisible.value = false;
      await loadDerivationRules();
    }
  } finally {
    derivSaving.value = false;
  }
}

const derivColumns = computed<DataTableColumns<Api.GovernanceClassification.DerivationRule>>(() => [
  { key: 'ruleCode', title: '编号', width: 72, align: 'center' },
  {
    key: 'pair',
    title: '有向推导关系（起始类 → 推导出目标类）',
    width: 280,
    render: row => (
      <div class="flex items-center gap-6px text-12px">
        <NTag size="tiny" bordered={false} type="info">{row.fromCatCode} {row.fromCatName}</NTag>
        <span class="text-slate-400">→</span>
        <NTag size="tiny" bordered={false} type="error">{row.toCatCode} {row.toCatName}</NTag>
      </div>
    )
  },
  {
    key: 'riskLevel',
    title: '风险等级',
    width: 90,
    align: 'center',
    render: row => (
      <NTag size="small" bordered={false} type={row.riskLevel === 'HIGH' ? 'error' : 'warning'}>
        {row.riskLevel === 'HIGH' ? '高风险' : '中风险'}
      </NTag>
    )
  },
  { key: 'riskDesc', title: '关联推导风控说明', minWidth: 260, ellipsis: { tooltip: true } },
  {
    key: 'enabled',
    title: '启用',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.enabled === '1'}
        disabled={!canManage.value}
        onUpdateValue={async v => {
          if (!row.ruleId) return;
          const { error } = await fetchToggleDerivationRule(row.ruleId, v ? '1' : '0');
          if (!error) row.enabled = v ? '1' : '0';
        }}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 110,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="primary" onClick={() => openDerivModal(row)}>
            编辑
          </NButton>
          {row.isBuiltin !== '1' && (
            <NPopconfirm
              onPositiveClick={async () => {
                if (!row.ruleId) return;
                const { error } = await fetchDeleteDerivationRule(row.ruleId);
                if (!error) await loadDerivationRules();
              }}
            >
              {{
                trigger: () => (
                  <NButton text size="tiny" type="error">
                    删除
                  </NButton>
                ),
                default: () => '确认删除自定义推导规则？'
              }}
            </NPopconfirm>
          )}
        </div>
      ) : (
        '-'
      )
  }
]);

// ==================== 5. 敏感字段识别规则库 ====================
const entityRuleLoading = ref(false);
const entityRules = ref<Api.Metadata.ClassificationRule[]>([]);
const entityQuery = reactive<Api.Metadata.ClassificationRuleQueryParams>({
  keyword: '',
  entityCategory: null,
  enabled: null
});
const drawerVisible = ref(false);
const drawerOperateType = ref<'add' | 'edit'>('add');
const editingEntityRule = ref<Api.Metadata.ClassificationRule | null>(null);
const testerVisible = ref(false);
const testingEntityRule = ref<Api.Metadata.ClassificationRuleOperateParams | null>(null);

async function loadEntityRules() {
  entityRuleLoading.value = true;
  try {
    const { data, error } = await fetchGetClassificationRuleList({
      keyword: entityQuery.keyword?.trim() || undefined,
      entityCategory: entityQuery.entityCategory || undefined,
      enabled: entityQuery.enabled || undefined
    });
    if (!error && data) entityRules.value = data;
  } finally {
    entityRuleLoading.value = false;
  }
}

function openTestEntityRule(row: Api.Metadata.ClassificationRule) {
  testingEntityRule.value = {
    ruleId: row.ruleId,
    ruleCode: row.ruleCode,
    ruleName: row.ruleName,
    entityCategory: row.entityCategory,
    matchMode: row.matchMode,
    contentMatchType: row.contentMatchType,
    contentPattern: row.contentPattern || '',
    validatorCode: row.validatorCode || '',
    columnNamePattern: row.columnNamePattern || '',
    columnCommentPattern: row.columnCommentPattern || '',
    targetDataTypes: row.targetDataTypes || 'VARCHAR,TEXT,BIGINT',
    skipPk: row.skipPk,
    hitThreshold: Number(row.hitThreshold ?? 60),
    mixedAlertThreshold: Number(row.mixedAlertThreshold ?? 0),
    mixedMinHits: Number(row.mixedMinHits ?? 3),
    fieldCategoryCode: row.fieldCategoryCode || '',
    sensitivityCategoryCode: row.sensitivityCategoryCode || '',
    maskStrategy: row.maskStrategy || 'GENERIC',
    priority: row.priority,
    enabled: row.enabled,
    remark: row.remark || ''
  };
  testerVisible.value = true;
}

const entityRuleColumns = computed<DataTableColumns<Api.Metadata.ClassificationRule>>(() => [
  { key: 'priority', title: '优先级', width: 70, align: 'center' },
  {
    key: 'ruleName',
    title: '敏感特征规则',
    width: 210,
    render: row => (
      <div>
        <div class="flex items-center gap-4px">
          <span class="text-13px font-600">{row.ruleName}</span>
          <NTag size="tiny" bordered={false} type={row.isBuiltin === '1' ? 'info' : 'success'}>
            {row.isBuiltin === '1' ? '预置' : '自定义'}
          </NTag>
        </div>
        <div class="text-11px text-slate-400 font-mono">{row.ruleCode}</div>
      </div>
    )
  },
  {
    key: 'entityCategory',
    title: '分组',
    width: 110,
    render: row => <DictTag size="small" value={row.entityCategory} dictCode="meta_entity_category" />
  },
  {
    key: 'matchMode',
    title: '识别算法',
    width: 190,
    render: row => (
      <div class="flex flex-col gap-2px">
        <DictTag size="tiny" value={row.matchMode} dictCode="meta_cls_match_mode" />
        <span class="text-11px text-slate-400 font-mono">{row.validatorCode || row.contentMatchType}</span>
      </div>
    )
  },
  {
    key: 'suggested',
    title: '联动分类与脱敏',
    width: 220,
    render: row => (
      <div class="flex flex-wrap gap-4px">
        {row.fieldCategoryCode && <DictTag size="tiny" value={row.fieldCategoryCode} dictCode="meta_ga_field_category" />}
        {row.sensitivityCategoryCode && (
          <DictTag size="tiny" value={row.sensitivityCategoryCode} dictCode="meta_ga_sensitivity_category" />
        )}
        <DictTag size="tiny" value={row.maskStrategy} dictCode="meta_mask_strategy" />
      </div>
    )
  },
  {
    key: 'enabled',
    title: '启用',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.enabled === '1'}
        disabled={!canManage.value}
        onUpdateValue={async v => {
          const { error } = await fetchToggleClassificationRule(row.ruleId, v ? '1' : '0');
          if (!error) row.enabled = v ? '1' : '0';
        }}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 155,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="info" onClick={() => openTestEntityRule(row)}>
            测试
          </NButton>
          <NButton
            text
            size="tiny"
            type="primary"
            onClick={() => {
              drawerOperateType.value = 'edit';
              editingEntityRule.value = row;
              drawerVisible.value = true;
            }}
          >
            编辑
          </NButton>
          {row.isBuiltin !== '1' && (
            <NPopconfirm
              onPositiveClick={async () => {
                const { error } = await fetchDeleteClassificationRule(row.ruleId);
                if (!error) await loadEntityRules();
              }}
            >
              {{
                trigger: () => (
                  <NButton text size="tiny" type="error">
                    删除
                  </NButton>
                ),
                default: () => `确认删除规则「${row.ruleName}」？`
              }}
            </NPopconfirm>
          )}
        </div>
      ) : (
        '-'
      )
  }
]);

watch(
  () => props.refreshTick,
  () => {
    loadTableRules();
    loadRecordRules();
    loadDerivationRules();
    loadEntityRules();
  }
);

onMounted(() => {
  loadTableRules();
  loadRecordRules();
  loadDerivationRules();
  loadEntityRules();
});
</script>

<template>
  <div class="flex-col-stretch gap-10px">
    <div class="flex flex-wrap items-center justify-between gap-8px">
      <NRadioGroup v-model:value="subTab" size="small">
        <NRadioButton value="levels">双轨安全级别 ({{ securityLevels.length }})</NRadioButton>
        <NRadioButton value="tableRules">表级自动定级与规模跃升 ({{ tblRules.length }})</NRadioButton>
        <NRadioButton value="recordRules">行级动态定级与试算 ({{ recRules.length }})</NRadioButton>
        <NRadioButton value="derivation">关联推导风控规则 ({{ derivRules.length }})</NRadioButton>
        <NRadioButton value="entityRules">敏感字段识别规则库 ({{ entityRules.length }})</NRadioButton>
      </NRadioGroup>

      <div v-if="canManage">
        <NButton v-if="subTab === 'levels'" size="small" type="primary" @click="openLevelModal()">+ 新增级别</NButton>
        <NButton v-else-if="subTab === 'tableRules'" size="small" type="primary" @click="openTableRuleModal()">
          + 新增表级定级规则
        </NButton>
        <NButton v-else-if="subTab === 'recordRules'" size="small" type="primary" @click="openRecordRuleModal()">
          + 新增行级定级规则
        </NButton>
        <NButton v-else-if="subTab === 'derivation'" size="small" type="primary" @click="openDerivModal()">
          + 新增推导风控规则
        </NButton>
        <NButton
          v-else
          size="small"
          type="primary"
          @click="
            drawerOperateType = 'add';
            editingEntityRule = null;
            drawerVisible = true;
          "
        >
          + 新增敏感识别规则
        </NButton>
      </div>
    </div>

    <!-- 1. 双轨安全级别 -->
    <NDataTable
      v-if="subTab === 'levels'"
      size="small"
      striped
      :columns="levelColumns"
      :data="securityLevels"
      :row-key="r => String(r.levelId)"
      :scroll-x="1050"
    />

    <!-- 2. 表级自动定级与规模跃升 -->
    <NDataTable
      v-else-if="subTab === 'tableRules'"
      size="small"
      striped
      :loading="tblRuleLoading"
      :columns="tblRuleColumns"
      :data="tblRules"
      :row-key="r => String(r.ruleId)"
      :scroll-x="1050"
    />

    <!-- 3. 行级动态定级规则 + 沙箱 -->
    <div v-else-if="subTab === 'recordRules'" class="flex-col-stretch gap-12px">
      <div
        class="flex-col-stretch gap-8px rd-8px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/10 dark:bg-white/4"
      >
        <div class="flex items-center justify-between">
          <span class="text-13px font-600">行级动态定级在线试算沙箱（多规则命中按就高取严）</span>
          <NButton size="tiny" type="primary" :loading="sandboxLoading" @click="runRecordSandbox">立即试算</NButton>
        </div>
        <NGrid :cols="4" :x-gap="8" :y-gap="8" responsive="screen" item-responsive>
          <NGridItem span="4 s:2 l:1">
            <NSelect
              v-model:value="sandboxAcquireMode"
              :options="acquireModeOptions"
              size="small"
              clearable
              placeholder="数据获取渠道"
            />
          </NGridItem>
          <NGridItem span="4 s:2 l:1">
            <NInput v-model:value="sandboxIdCard" size="small" placeholder="个人证件号(分类01)" />
          </NGridItem>
          <NGridItem span="4 s:2 l:1">
            <NInput v-model:value="sandboxRelation" size="small" placeholder="关系/社会特征(分类04，如 同住)" />
          </NGridItem>
          <NGridItem span="4 s:2 l:1">
            <NInput v-model:value="sandboxRemark" size="small" placeholder="文本/备注内容(分类06，如 含敏感词)" />
          </NGridItem>
        </NGrid>
        <div v-if="sandboxResult" class="flex flex-wrap items-center gap-10px pt-4px text-12px">
          <span
            class="rd-4px px-8px py-2px text-white font-600"
            style="background-color: #0284c7"
            :style="{ backgroundColor: sandboxResult.levelColor || '#0284c7' }"
          >
            判定结果：{{ sandboxResult.levelCode }} {{ sandboxResult.levelName }} (记录级
            {{ sandboxResult.targetGaLevel }})
          </span>
          <DictTag size="small" :value="sandboxResult.nationalTier" dict-code="gov_national_tier" />
          <span class="text-slate-600 dark:text-slate-300">{{ sandboxResult.explanations.join('；') }}</span>
        </div>
      </div>

      <NDataTable
        size="small"
        striped
        :loading="recRuleLoading"
        :columns="recRuleColumns"
        :data="recRules"
        :row-key="r => String(r.ruleId)"
        :scroll-x="1000"
      />
    </div>

    <!-- 4. 关联推导风控规则 -->
    <NDataTable
      v-else-if="subTab === 'derivation'"
      size="small"
      striped
      :loading="derivLoading"
      :columns="derivColumns"
      :data="derivRules"
      :row-key="r => String(r.ruleId)"
      :scroll-x="1000"
    />

    <!-- 5. 敏感字段识别规则库 -->
    <div v-else class="flex-col-stretch gap-8px">
      <div class="flex flex-wrap items-center gap-8px">
        <NInput
          v-model:value="entityQuery.keyword"
          size="small"
          clearable
          placeholder="搜索规则名 / 编码..."
          class="!w-200px"
          @keyup.enter="loadEntityRules"
        />
        <NSelect
          v-model:value="entityQuery.entityCategory"
          :options="categoryOptions"
          size="small"
          clearable
          placeholder="实体分组"
          class="!w-150px"
          @update:value="loadEntityRules"
        />
        <NButton size="small" @click="loadEntityRules">查询</NButton>
      </div>
      <NDataTable
        size="small"
        striped
        :loading="entityRuleLoading"
        :columns="entityRuleColumns"
        :data="entityRules"
        :row-key="r => String(r.ruleId)"
        :scroll-x="1060"
      />
    </div>

    <!-- 安全级别弹窗 -->
    <NModal v-model:show="levelModalVisible" preset="card" title="维护双轨安全级别" class="w-520px">
      <NForm label-placement="left" :label-width="105" size="small">
        <NFormItem label="级别编码" required>
          <NInput v-model:value="levelForm.levelCode" placeholder="如 L4" />
        </NFormItem>
        <NFormItem label="业务展示名称" required>
          <NInput v-model:value="levelForm.levelName" placeholder="如 重要数据" />
        </NFormItem>
        <NFormItem label="法定分类层级">
          <NSelect v-model:value="levelForm.nationalTier" :options="tierOptions" />
        </NFormItem>
        <NFormItem label="严格度排序">
          <NInputNumber v-model:value="levelForm.levelRank" :min="1" :max="10" class="w-full" />
        </NFormItem>
        <NFormItem label="默认记录级编码">
          <NInput v-model:value="levelForm.gaLevelCode" placeholder="如 01~06" />
        </NFormItem>
        <NFormItem label="保护基线">
          <div class="flex items-center gap-12px">
            <NCheckbox
              :checked="levelForm.requireEncrypt === '1'"
              @update:checked="v => (levelForm.requireEncrypt = v ? '1' : '0')"
            >
              强制加密
            </NCheckbox>
            <NCheckbox
              :checked="levelForm.requireMask === '1'"
              @update:checked="v => (levelForm.requireMask = v ? '1' : '0')"
            >
              强制脱敏
            </NCheckbox>
            <NCheckbox
              :checked="levelForm.requireApprovalExport === '1'"
              @update:checked="v => (levelForm.requireApprovalExport = v ? '1' : '0')"
            >
              导出审批
            </NCheckbox>
          </div>
        </NFormItem>
        <NFormItem label="徽章颜色">
          <NColorPicker v-model:value="levelForm.colorHex" :show-alpha="false" />
        </NFormItem>
        <NFormItem label="受侵害影响对象">
          <NInput v-model:value="levelForm.impactObject" />
        </NFormItem>
        <NFormItem label="定级口径说明">
          <NInput v-model:value="levelForm.description" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="levelModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="levelSaving" @click="saveLevel">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 表级自动定级规则弹窗 -->
    <NModal v-model:show="tblRuleModalVisible" preset="card" title="维护表级自动定级与规模跃升规则" class="w-540px">
      <NForm label-placement="left" :label-width="115" size="small">
        <NFormItem label="规则名称" required>
          <NInput v-model:value="tblRuleForm.ruleName" />
        </NFormItem>
        <NFormItem label="命中赋予级别" required>
          <NSelect v-model:value="tblRuleForm.targetLevelId" :options="levelOptions" />
        </NFormItem>
        <NFormItem label="匹配获取渠道">
          <NInput v-model:value="tblRuleForm.matchAcquireModes" placeholder="逗号分隔如 01,02，空表示不限" />
        </NFormItem>
        <NFormItem label="匹配字段分类码">
          <NInput v-model:value="tblRuleForm.matchFieldCategories" placeholder="逗号分隔如 01,02,03,08" />
        </NFormItem>
        <NFormItem label="匹配敏感度码">
          <NInput v-model:value="tblRuleForm.matchSensCategories" placeholder="逗号分隔如 02,06,07,08" />
        </NFormItem>
        <NFormItem label="最少敏感要素种数">
          <NInputNumber v-model:value="tblRuleForm.minDistinctCategories" :min="0" :max="20" class="w-full" />
        </NFormItem>
        <NFormItem label="规模跃升行数阈值">
          <NInputNumber v-model:value="tblRuleForm.minRowCount" :min="0" :step="10000" class="w-full" />
        </NFormItem>
        <NFormItem label="优先级">
          <NInputNumber v-model:value="tblRuleForm.priority" :min="1" :max="999" class="w-full" />
        </NFormItem>
        <NFormItem label="说明">
          <NInput v-model:value="tblRuleForm.remark" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="tblRuleModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="tblRuleSaving" @click="saveTableRule">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 行级动态定级规则弹窗 -->
    <NModal v-model:show="recModalVisible" preset="card" title="维护行级动态定级规则" class="w-540px">
      <NForm label-placement="left" :label-width="110" size="small">
        <NFormItem label="规则名称" required>
          <NInput v-model:value="recForm.ruleName" />
        </NFormItem>
        <NFormItem label="规则类型" required>
          <NSelect v-model:value="recForm.ruleType" :options="recordRuleTypeOptions" />
        </NFormItem>
        <NFormItem label="适用字段分类码">
          <NInput v-model:value="recForm.targetFieldCategories" placeholder="逗号分隔如 01,04,06" />
        </NFormItem>
        <NFormItem label="前置获取渠道">
          <NInput v-model:value="recForm.matchAcquireModes" placeholder="如 01（空表示不限渠道）" />
        </NFormItem>
        <NFormItem label="命中赋予记录级">
          <NInput v-model:value="recForm.targetGaLevel" placeholder="如 01 / 02 / 03" />
        </NFormItem>
        <NFormItem label="匹配规则JSON">
          <NInput v-model:value="recConfigText" type="textarea" :rows="4" class="font-mono" />
        </NFormItem>
        <NFormItem label="业务说明">
          <NInput v-model:value="recForm.remark" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="recModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="recSaving" @click="saveRecordRule">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 关联推导风控规则弹窗 -->
    <NModal v-model:show="derivModalVisible" preset="card" title="维护关联推导风控规则" class="w-500px">
      <NForm label-placement="left" :label-width="105" size="small">
        <NFormItem label="规则编号" required>
          <NInput v-model:value="derivForm.ruleCode" placeholder="如 19" />
        </NFormItem>
        <NFormItem label="起始分类码/名" required>
          <div class="w-full flex gap-8px">
            <NInput v-model:value="derivForm.fromCatCode" placeholder="如 11" class="!w-90px" />
            <NInput v-model:value="derivForm.fromCatName" placeholder="如 网络身份" />
          </div>
        </NFormItem>
        <NFormItem label="目标分类码/名" required>
          <div class="w-full flex gap-8px">
            <NInput v-model:value="derivForm.toCatCode" placeholder="如 01" class="!w-90px" />
            <NInput v-model:value="derivForm.toCatName" placeholder="如 个人证件" />
          </div>
        </NFormItem>
        <NFormItem label="风险等级">
          <NSelect
            v-model:value="derivForm.riskLevel"
            :options="[
              { label: '高风险', value: 'HIGH' },
              { label: '中风险', value: 'MEDIUM' }
            ]"
          />
        </NFormItem>
        <NFormItem label="风控说明">
          <NInput v-model:value="derivForm.riskDesc" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="derivModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="derivSaving" @click="saveDerivRule">保存</NButton>
        </div>
      </template>
    </NModal>

    <RuleOperateDrawer
      v-model:visible="drawerVisible"
      :operate-type="drawerOperateType"
      :row-data="editingEntityRule"
      :validators="validators"
      @submitted="loadEntityRules"
      @open-test="
        payload => {
          testingEntityRule = payload;
          testerVisible = true;
        }
      "
    />

    <RuleTesterModal v-model:visible="testerVisible" :rule="testingEntityRule" />
  </div>
</template>
