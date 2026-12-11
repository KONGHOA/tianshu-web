<script setup lang="tsx">
import { computed, onMounted, ref, watch } from 'vue';
import { NButton, NCheckbox, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchCheckProcAlignConflict,
  fetchListApprovedDataElements,
  fetchListApprovedQualifiers,
  fetchRecommendProcAlign
} from '@/service/api/processing';
import {
  fetchConfirmSourceDictRel,
  fetchDiscoverCodeSets,
  fetchDiscoverSourceDictForTable,
  fetchListTableSourceDictRels,
  fetchRejectSourceDictRel,
  fetchStdCodeSets
} from '@/service/api/governance';
import {
  fetchGetProfileExecution,
  fetchGetTableDetail,
  fetchGetTableProfile,
  fetchTriggerTableProfile
} from '@/service/api/metadata';
import ColumnProfileCard from '@/components/business/column-profile-card.vue';
import TableSampleTab from '@/views/metadata/explorer/modules/table-sample-tab.vue';
import StdDeFormDrawer from '@/views/governance/standard/components/de-form-drawer.vue';
import StdDqFormDrawer from '@/views/governance/standard/components/dq-form-drawer.vue';
import CodeMappingWorkbenchDrawer from '@/views/governance/standard/components/code-mapping-workbench-drawer.vue';
import ProcAlignConflictModal from './align-conflict-modal.vue';
import ProcCleanRuleChainDrawer from './clean-rule-chain-drawer.vue';

defineOptions({ name: 'ProcStep2DataAlign' });

interface Props {
  task: Api.Processing.ProcTask;
}

const props = defineProps<Props>();
const columns = defineModel<Api.Processing.ProcTaskColumn[]>('columns', { required: true });
const emit = defineEmits<{
  (e: 'requestSaveDraft'): void;
}>();

// 仅加载「管理员已审批生效(STANDARD)」的数据元与限定词（严格审批门禁）
const approvedDes = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const approvedDqs = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);

const recommending = ref(false);
const recommendMap = ref<Record<string, Api.Processing.AlignRecommendItem>>({});

// 筛选与抽屉状态
const alignFilter = ref<'ALL' | 'UNALIGNED' | 'ALIGNED' | 'ATTENTION'>('ALL');
const activeColKey = ref<string>('');
const configDrawerShow = ref(false);
const sampleModalShow = ref(false);

// 探查状态
const profileLoading = ref(false);
const profileTriggering = ref(false);
const tableProfile = ref<Api.Metadata.TableProfileOverview | null>(null);
const tableDetail = ref<Api.Metadata.MetaTableDetail | null>(null);

// 共识冲突预警弹窗
const conflictModalShow = ref(false);
const currentConflict = ref<Api.Processing.ConflictCheckResult | null>(null);
const pendingConflictCol = ref<Api.Processing.ProcTaskColumn | null>(null);
const pendingConflictChosenDe = ref<Api.GovernanceStandard.StdDataElement | null>(null);

// 清洗规则链抽屉
const ruleDrawerShow = ref(false);
const ruleDrawerCol = ref<Api.Processing.ProcTaskColumn | null>(null);

// 码值映射工作台抽屉（复用 Usagi 三桶 + 全上下文透传）
const codeMapDrawerShow = ref(false);
const codeMapDefaultCodeSetId = ref<CommonType.IdType | null>(null);
const codeMapDefaultColumnId = ref<CommonType.IdType | null>(null);
const codeMapDefaultColumnLabel = ref('');
const codeMapDefaultSourceSetId = ref<CommonType.IdType | null>(null);
const codeMapTargetCol = ref<Api.Processing.ProcTaskColumn | null>(null);

// 客户源字典表自动配对（方向A）与字段级代码集反推
const dictRelLoading = ref(false);
const tableSourceDictRels = ref<Api.GovernanceStandard.ColSourceDictRelVo[]>([]);
const colDiscovering = ref(false);
const colDiscoverResult = ref<Api.GovernanceStandard.StdCodeSetDiscoverVo | null>(null);

const sourceDictRelByColId = computed(() => {
  const map: Record<string, Api.GovernanceStandard.ColSourceDictRelVo> = {};
  for (const r of tableSourceDictRels.value) {
    const key = String(r.columnId);
    if (!map[key] || (map[key].confirmStatus !== 'CONFIRMED' && r.confirmStatus === 'CONFIRMED')) {
      map[key] = r;
    }
  }
  return map;
});

// 申请新建数据元 / 限定词抽屉（严格走审批流程）
const newDeDrawerShow = ref(false);
const newDqDrawerShow = ref(false);
const applyingCol = ref<Api.Processing.ProcTaskColumn | null>(null);

const deOptions = computed(() =>
  approvedDes.value.map(d => ({
    label: `${d.cnName} (${d.internalId || d.identifier || ''})`,
    value: d.deId
  }))
);

const dqOptions = computed(() =>
  approvedDqs.value.map(q => ({
    label: `${q.cnName}${q.identifier ? ` [${q.identifier}]` : ''}`,
    value: q.dqId
  }))
);

const codeSetOptions = computed(() =>
  codeSets.value.map(c => ({
    label: `${c.codeSetName} (${c.codeSetCode})`,
    value: c.codeSetId
  }))
);

const profileMap = computed<Record<string, Api.Metadata.ColumnProfile>>(() => {
  const m: Record<string, Api.Metadata.ColumnProfile> = {};
  for (const p of tableProfile.value?.columns || []) {
    if (p.columnName) {
      m[p.columnName.toLowerCase()] = p;
    }
  }
  return m;
});

const businessCols = computed(() => columns.value.filter(c => c.isPublicCol !== '1'));

function getColProfile(col: Api.Processing.ProcTaskColumn): Api.Metadata.ColumnProfile | null {
  return profileMap.value[col.sourceColName.toLowerCase()] || null;
}

function getDeMaxLen(col: Api.Processing.ProcTaskColumn | null): number | null {
  if (!col?.deId) return null;
  const de = approvedDes.value.find(d => String(d.deId) === String(col.deId));
  if (!de?.dataFormat) return null;
  const m = de.dataFormat.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function resolveDeDisplay(col: Api.Processing.ProcTaskColumn) {
  const hit = col.deId != null ? approvedDes.value.find(d => String(d.deId) === String(col.deId)) : undefined;
  return {
    cnName: col.deCnName || hit?.cnName || col.deInternalId || '已绑定数据元',
    internalId: col.deInternalId || hit?.internalId || ''
  };
}

function resolveCodeSetDisplay(col: Api.Processing.ProcTaskColumn) {
  const hit = col.codeSetId != null ? codeSets.value.find(c => String(c.codeSetId) === String(col.codeSetId)) : undefined;
  const code = col.codeSetCode || hit?.codeSetCode || '';
  const name = col.codeSetName || hit?.codeSetName || '';
  return code && name ? `${code} · ${name}` : code || name || '已绑定码表';
}

function hasQualityAttention(col: Api.Processing.ProcTaskColumn): boolean {
  if (col.included === '0') return false;
  const prof = getColProfile(col);
  const rec = recommendMap.value[col.sourceColName.toLowerCase()];
  const maxLen = getDeMaxLen(col);
  const lenOverflow = Boolean(maxLen && prof?.maxLen && Number(prof.maxLen) > maxLen);
  const hasBlankOrHighNull = Boolean(prof && ((prof.blankRate ?? 0) > 0 || (prof.nullRate ?? 0) > 10));
  const hasUnboundSuggest = Boolean(
    rec?.cleaningSuggestions?.length && !(col.cleanRulesJson && col.cleanRulesJson.length > 0)
  );
  return lenOverflow || hasBlankOrHighNull || hasUnboundSuggest || col.stdApprovalStatus === 'PENDING_APPROVAL';
}

const attentionCount = computed(() => businessCols.value.filter(hasQualityAttention).length);

const filteredBusinessCols = computed(() => {
  if (alignFilter.value === 'ALIGNED') {
    return businessCols.value.filter(c => c.included !== '0' && c.deId != null && c.stdApprovalStatus === 'APPROVED');
  }
  if (alignFilter.value === 'UNALIGNED') {
    return businessCols.value.filter(c => c.included !== '0' && (c.deId == null || c.stdApprovalStatus !== 'APPROVED'));
  }
  if (alignFilter.value === 'ATTENTION') {
    return businessCols.value.filter(hasQualityAttention);
  }
  return businessCols.value;
});

const pendingApprovalCols = computed(() =>
  businessCols.value.filter(c => c.included !== '0' && c.stdApprovalStatus && c.stdApprovalStatus !== 'APPROVED')
);

const alignedStats = computed(() => {
  const active = businessCols.value.filter(c => c.included !== '0');
  const excluded = businessCols.value.length - active.length;
  const aligned = active.filter(c => c.deId != null && c.stdApprovalStatus === 'APPROVED');
  const rate = active.length ? Math.round((aligned.length / active.length) * 100) : 0;
  return { total: active.length, aligned: aligned.length, excluded, pending: pendingApprovalCols.value.length, rate };
});

const selectedColumn = computed(
  () => businessCols.value.find(c => c.sourceColName === activeColKey.value) || businessCols.value[0] || null
);

const selectedColDictRel = computed(() => {
  if (!selectedColumn.value?.sourceColumnId) return null;
  return sourceDictRelByColId.value[String(selectedColumn.value.sourceColumnId)] || null;
});

const selectedColIndex = computed(() => {
  if (!selectedColumn.value) return -1;
  return filteredBusinessCols.value.findIndex(c => c.sourceColName === selectedColumn.value?.sourceColName);
});

const selectedColProfile = computed<Api.Metadata.ColumnProfile | null>(() =>
  selectedColumn.value ? getColProfile(selectedColumn.value) : null
);

const selectedColRecommend = computed<Api.Processing.AlignRecommendItem | null>(() => {
  if (!selectedColumn.value) return null;
  return recommendMap.value[selectedColumn.value.sourceColName.toLowerCase()] || null;
});

const selectedDeMaxLen = computed<number | null>(() => getDeMaxLen(selectedColumn.value));

function openColumnDrawer(col: Api.Processing.ProcTaskColumn) {
  activeColKey.value = col.sourceColName;
  colDiscoverResult.value = null;
  configDrawerShow.value = true;
}

function stepColumn(delta: number) {
  const list = filteredBusinessCols.value;
  if (!list.length) return;
  const cur = selectedColIndex.value;
  const next = cur < 0 ? 0 : Math.min(list.length - 1, Math.max(0, cur + delta));
  activeColKey.value = list[next].sourceColName;
  colDiscoverResult.value = null;
}

function buildCurrentFingerprint(col: Api.Processing.ProcTaskColumn) {
  const prof = getColProfile(col);
  if (!prof) return { dataType: col.sourceDataType || '' };
  return {
    dataType: col.sourceDataType || '',
    minLen: prof.minLen,
    maxLen: prof.maxLen,
    nullRate: prof.nullRate != null ? Number(Number(prof.nullRate).toFixed(2)) : null,
    distinctRate: prof.distinctRate != null ? Number(Number(prof.distinctRate).toFixed(2)) : null
  };
}

function deriveStandardColName(col: Api.Processing.ProcTaskColumn) {
  const dqParts: string[] = [];
  for (const dqId of col.dqIdsJson || []) {
    const q = approvedDqs.value.find(x => String(x.dqId) === String(dqId));
    if (q?.identifier) dqParts.push(q.identifier.toLowerCase());
  }
  const de = approvedDes.value.find(d => String(d.deId) === String(col.deId ?? ''));
  const dePart = (de?.identifier || de?.internalId || col.sourceColName).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const combined = dqParts.length ? `${dqParts.join('_')}_${dePart}` : dePart;
  col.targetColName = combined;
  if (de) {
    const dqCn = (col.dqNamesJson || []).join('');
    col.targetColComment = `${dqCn}${de.cnName}`;
    col.targetDataType = mapDeTypeToDoris(de.dataType, de.dataFormat);
  }
}

function mapDeTypeToDoris(deType?: string, format?: string): string {
  const t = (deType || '').toUpperCase();
  if (t.includes('INT') || t === 'N') return 'BIGINT';
  if (t.includes('DEC') || t.includes('NUM') || t === 'F') return 'DECIMAL(18,4)';
  if (t.includes('DATETIME') || t === 'DT') return 'DATETIME';
  if (t === 'DATE' || t === 'D') return 'DATE';
  const m = (format || '').match(/(\d+)/);
  const len = m ? Math.min(2048, Math.max(32, Number(m[1]) * 3)) : 128;
  return `VARCHAR(${len})`;
}

async function handleSelectDe(col: Api.Processing.ProcTaskColumn, deId: CommonType.IdType | null) {
  if (!deId) {
    col.deId = null;
    col.deInternalId = '';
    col.deCnName = '';
    col.stdApprovalStatus = 'APPROVED';
    return;
  }
  const de = approvedDes.value.find(d => String(d.deId) === String(deId));
  if (!de) return;

  // 实时触发群体共识冲突预警校验（编辑已发布任务纠错时透传 taskId 自动排除自身历史贡献）
  const checkRes = await fetchCheckProcAlignConflict({
    taskId: props.task.taskId,
    tableId: props.task.sourceTableId,
    tableName: props.task.sourceTableName,
    columnId: col.sourceColumnId,
    sourceColName: col.sourceColName,
    sourceColComment: col.sourceColComment,
    sourceDataType: col.sourceDataType,
    chosenDeId: de.deId,
    chosenDqIds: col.dqIdsJson || [],
    profileFingerprint: buildCurrentFingerprint(col)
  });

  if (!checkRes.error && checkRes.data?.hasConflict) {
    pendingConflictCol.value = col;
    pendingConflictChosenDe.value = de;
    currentConflict.value = checkRes.data;
    conflictModalShow.value = true;
    return;
  }

  applyDeToColumn(col, de, 'MANUAL', 100, '人工选定标准数据元');
  col.conflictStatus = 'NONE';
  col.conflictReason = '';
}

function applyDeToColumn(
  col: Api.Processing.ProcTaskColumn,
  de: Api.GovernanceStandard.StdDataElement,
  source: string,
  confidence: number,
  reason: string
) {
  col.deId = de.deId;
  col.deInternalId = de.internalId || '';
  col.deCnName = de.cnName;
  col.alignSource = source;
  col.alignConfidence = confidence;
  col.alignReason = reason;
  col.stdApprovalStatus = 'APPROVED';
  col.pendingDeOrderId = null;
  col.pendingDeName = '';
  if (de.codeSetId && !col.codeSetId) {
    col.codeSetId = de.codeSetId;
    const cs = codeSets.value.find(c => String(c.codeSetId) === String(de.codeSetId));
    if (cs) {
      col.codeSetCode = cs.codeSetCode;
      col.codeSetName = cs.codeSetName;
    }
  }
  deriveStandardColName(col);
}

function handleSelectDqs(col: Api.Processing.ProcTaskColumn, dqIds: CommonType.IdType[]) {
  col.dqIdsJson = dqIds;
  col.dqNamesJson = dqIds
    .map(id => approvedDqs.value.find(q => String(q.dqId) === String(id))?.cnName || '')
    .filter(Boolean);
  deriveStandardColName(col);
}

function handleSelectCodeSet(col: Api.Processing.ProcTaskColumn, codeSetId: CommonType.IdType | null) {
  col.codeSetId = codeSetId;
  const cs = codeSets.value.find(c => String(c.codeSetId) === String(codeSetId ?? ''));
  col.codeSetCode = cs?.codeSetCode || '';
  col.codeSetName = cs?.codeSetName || '';
}

async function handleAdoptConsensus(consensus: Api.Processing.PriorConsensusItem) {
  const col = pendingConflictCol.value;
  if (!col) return;
  const de = approvedDes.value.find(d => String(d.deId) === String(consensus.priorDeId));
  if (de) {
    if (consensus.priorDqIds?.length) {
      col.dqIdsJson = consensus.priorDqIds;
      col.dqNamesJson = consensus.priorDqNames || [];
    }
    applyDeToColumn(col, de, 'CONSENSUS_KB', 98, `采纳历史群体共识（${consensus.confirmCount}次确认）`);
    col.conflictStatus = 'RESOLVED_ADOPTED';
    col.conflictReason = '采纳历史群体共识';
    window.$message?.success(`已采纳历史群体共识，切换为「${de.cnName}」`);
  }
}

async function handleConfirmException(reason: string) {
  const col = pendingConflictCol.value;
  const de = pendingConflictChosenDe.value;
  if (!col || !de) return;
  applyDeToColumn(col, de, 'MANUAL_OVERRIDE', 100, `业务特例确认：${reason}`);
  col.conflictStatus = 'RESOLVED_EXCEPTION';
  col.conflictReason = reason;
  window.$message?.info('已按业务特例保留当前选择（任务发布后将隔离存储，不污染全局共识）');
}

async function handleIgnoreConflict() {
  const col = pendingConflictCol.value;
  const de = pendingConflictChosenDe.value;
  if (!col || !de) return;
  applyDeToColumn(col, de, 'MANUAL', 100, '忽略共识提醒并保留当前选择');
  col.conflictStatus = 'IGNORED';
  col.conflictReason = '忽略共识冲突提醒';
}

async function runSemanticRecommend() {
  if (!props.task.sourceTableId) {
    window.$message?.warning('请先在第 1 步选择源表');
    return;
  }
  recommending.value = true;
  try {
    const res = await fetchRecommendProcAlign(props.task.sourceTableId, props.task.stdOrgLayerCode || undefined);
    if (!res.error && res.data) {
      const map: Record<string, Api.Processing.AlignRecommendItem> = {};
      for (const item of res.data) {
        map[item.columnName.toLowerCase()] = item;
      }
      recommendMap.value = map;
      window.$message?.success(`智能语义对标完成，已为 ${res.data.length} 个字段生成 Top-3 候选推荐与清洗建议`);
    }
  } finally {
    recommending.value = false;
  }
}

async function adoptCandidate(col: Api.Processing.ProcTaskColumn, cand: Api.Processing.AlignCandidateItem) {
  let de = approvedDes.value.find(d => String(d.deId) === String(cand.deId));
  if (!de) {
    de = {
      deId: cand.deId,
      internalId: cand.deInternalId,
      cnName: cand.deCnName,
      identifier: cand.deIdentifier,
      dataType: cand.deDataType || 'C',
      dataFormat: cand.deDataFormat || '',
      codeSetId: cand.codeSetId ?? null,
      status: '标准'
    } as Api.GovernanceStandard.StdDataElement;
    approvedDes.value = [...approvedDes.value, de];
  }
  if (cand.dqIds?.length) {
    col.dqIdsJson = cand.dqIds;
    col.dqNamesJson = cand.dqNames || [];
  }
  applyDeToColumn(col, de, cand.matchSource || 'AUTO_SEMANTIC', Math.round(cand.confidenceScore), cand.matchReason);
  col.conflictStatus = 'NONE';
  col.conflictReason = '';
  if (cand.inheritedCleanRules?.length && !(col.cleanRulesJson || []).length) {
    col.cleanRulesJson = JSON.parse(JSON.stringify(cand.inheritedCleanRules));
  }
  window.$message?.success(`字段 ${col.sourceColName} 已对标为「${de.cnName}」（发布后沉淀至全局共识）`);
}

function batchAdoptHighConfidence() {
  let count = 0;
  const skippedReasons: string[] = [];
  for (const col of businessCols.value) {
    if (col.included === '0' || col.deId || col.stdApprovalStatus === 'PENDING_APPROVAL') continue;
    const rec = recommendMap.value[col.sourceColName.toLowerCase()];
    const top = rec?.candidates?.[0];
    if (!top || Number(top.confidenceScore || 0) < 85) continue;
    let de = approvedDes.value.find(d => String(d.deId) === String(top.deId));
    if (!de) {
      de = {
        deId: top.deId,
        internalId: top.deInternalId,
        cnName: top.deCnName,
        identifier: top.deIdentifier,
        dataType: top.deDataType || 'C',
        dataFormat: top.deDataFormat || '',
        codeSetId: top.codeSetId ?? null,
        status: '标准'
      } as Api.GovernanceStandard.StdDataElement;
      approvedDes.value = [...approvedDes.value, de];
    }
    if (top.dqIds?.length) {
      col.dqIdsJson = top.dqIds;
      col.dqNamesJson = top.dqNames || [];
    }
    applyDeToColumn(col, de, top.matchSource || 'AUTO_SEMANTIC', Math.round(top.confidenceScore), top.matchReason);
    col.conflictStatus = 'NONE';
    col.conflictReason = '';
    if (top.inheritedCleanRules?.length && !(col.cleanRulesJson || []).length) {
      col.cleanRulesJson = JSON.parse(JSON.stringify(top.inheritedCleanRules));
    }
    count++;
  }
  const lowConfCols = businessCols.value.filter(col => {
    if (col.included === '0' || col.deId || col.stdApprovalStatus === 'PENDING_APPROVAL') return false;
    const top = recommendMap.value[col.sourceColName.toLowerCase()]?.candidates?.[0];
    return top && Number(top.confidenceScore || 0) < 85;
  });
  if (lowConfCols.length) {
    skippedReasons.push(`${lowConfCols.length} 列置信度低于 85% 需人工复核`);
  }
  if (count > 0) {
    const suffix = skippedReasons.length ? `（跳过：${skippedReasons.join('；')}）` : '';
    window.$message?.success(`已一键采纳 ${count} 个高置信(≥85%)推荐字段，任务发布上线后将自动沉淀至全局共识库${suffix}`);
  } else if (skippedReasons.length) {
    window.$message?.info(`暂无可自动采纳的 ≥85% 未对标字段（${skippedReasons.join('；')}）`);
  } else {
    window.$message?.info('当前没有未对标且置信度 ≥85% 的推荐项，请先点击「智能语义对标」');
  }
}

function addCleaningSuggestionToSelected(s: Api.Processing.CleaningSuggestion) {
  const col = selectedColumn.value;
  if (!col) return;
  const rules = [...(col.cleanRulesJson || [])];
  if (rules.some(r => r.ruleCode === s.ruleCode)) {
    window.$message?.info(`字段 ${col.sourceColName} 已绑定清洗规则「${s.ruleName}」`);
    return;
  }
  rules.push({
    ruleCode: s.ruleCode,
    ruleName: s.ruleName,
    triggerStage: s.triggerStage || 'PRE_TRANSCODE',
    onErrorPolicy: 'QUARANTINE',
    params: s.suggestedParams || {}
  });
  col.cleanRulesJson = rules;
  window.$message?.success(`已为字段「${col.sourceColName}」添加清洗规则：${s.ruleName}`);
}

function openNewDeDrawer(col?: Api.Processing.ProcTaskColumn | null) {
  applyingCol.value = col || selectedColumn.value;
  newDeDrawerShow.value = true;
}

function openNewDqDrawer(col?: Api.Processing.ProcTaskColumn | null) {
  applyingCol.value = col || selectedColumn.value;
  newDqDrawerShow.value = true;
}

function handleNewDeSubmitted(payload?: Record<string, any>) {
  const col = applyingCol.value;
  const orderId = payload?.order?.orderId ?? payload?.orderId ?? null;
  const deName = payload?.dataElement?.cnName || payload?.cnName || '待审批新数据元';
  if (col && orderId) {
    col.stdApprovalStatus = 'PENDING_APPROVAL';
    col.pendingDeOrderId = orderId;
    col.pendingDeName = deName;
    col.deId = null;
    window.$message?.warning(
      `新数据元「${deName}」已提交管理员审批（单号 ${orderId}）。已标记为审批中并自动暂存草稿，审批通过后将自动回填解锁。`
    );
    emit('requestSaveDraft');
  } else {
    loadApprovedStandards();
  }
}

function handleNewDqSubmitted(payload?: Record<string, any>) {
  const col = applyingCol.value;
  const orderId = payload?.order?.orderId ?? payload?.orderId ?? null;
  const dqName = payload?.qualifier?.cnName || payload?.cnName || '';
  if (col && orderId) {
    col.stdApprovalStatus = 'PENDING_APPROVAL';
    col.pendingDqOrderIdsJson = [...(col.pendingDqOrderIdsJson || []), orderId];
    window.$message?.warning(
      `新限定词「${dqName}」已提交管理员审批（单号 ${orderId}）。已标记为审批中并自动暂存草稿，审批通过后将自动挂载解锁。`
    );
    emit('requestSaveDraft');
  } else {
    loadApprovedStandards();
  }
}

function openRuleDrawer(col: Api.Processing.ProcTaskColumn) {
  ruleDrawerCol.value = col;
  ruleDrawerShow.value = true;
}

function handleSaveRuleChain(rules: Api.Processing.CleanRuleStep[]) {
  if (ruleDrawerCol.value) {
    ruleDrawerCol.value.cleanRulesJson = rules;
  }
}

function openCodeMapWorkbench(col: Api.Processing.ProcTaskColumn) {
  const rel = col.sourceColumnId ? sourceDictRelByColId.value[String(col.sourceColumnId)] : null;
  codeMapTargetCol.value = col;
  codeMapDefaultCodeSetId.value = col.codeSetId ?? rel?.suggestedCodeSetId ?? null;
  codeMapDefaultColumnId.value = col.sourceColumnId ?? null;
  codeMapDefaultColumnLabel.value = `${props.task.sourceTableName || ''}.${col.sourceColName}`;
  codeMapDefaultSourceSetId.value = null;
  codeMapDrawerShow.value = true;
}

function handleWorkbenchCodeSetSelected(csId: CommonType.IdType) {
  if (codeMapTargetCol.value && csId) {
    handleSelectCodeSet(codeMapTargetCol.value, csId);
  }
}

async function loadTableSourceDictRels() {
  if (!props.task.sourceTableId) {
    tableSourceDictRels.value = [];
    return;
  }
  const { data, error } = await fetchListTableSourceDictRels(props.task.sourceTableId);
  if (!error && data) {
    tableSourceDictRels.value = data;
  }
}

async function handleDiscoverTableSourceDicts() {
  if (!props.task.sourceTableId) {
    window.$message?.warning('请先在第 1 步选择源表');
    return;
  }
  dictRelLoading.value = true;
  try {
    const { data, error } = await fetchDiscoverSourceDictForTable(props.task.sourceTableId, true);
    if (!error && data) {
      tableSourceDictRels.value = data;
      window.$message?.success(
        data.length > 0
          ? `客户源字典配对完成，共为 ${data.length} 个字段找到关联源字典表`
          : '未在客户非标码表池中发现与当前表值域匹配的源字典，可先去码值转码治理批量扫描客户字典表'
      );
    }
  } finally {
    dictRelLoading.value = false;
  }
}

async function handleConfirmColDictRel(rel: Api.GovernanceStandard.ColSourceDictRelVo) {
  const { error } = await fetchConfirmSourceDictRel(rel.relId);
  if (!error) {
    rel.confirmStatus = 'CONFIRMED';
    window.$message?.success(`已确认关联源字典「${rel.sourceSetName}」，后续反推与落码将自动融合其中文含义`);
  }
}

async function handleRejectColDictRel(rel: Api.GovernanceStandard.ColSourceDictRelVo) {
  const { error } = await fetchRejectSourceDictRel(rel.relId);
  if (!error) {
    tableSourceDictRels.value = tableSourceDictRels.value.filter(r => String(r.relId) !== String(rel.relId));
    window.$message?.info('已驳回该源字典配对建议');
  }
}

async function handleDiscoverSelectedColCodeSets() {
  const col = selectedColumn.value;
  if (!col) return;
  colDiscovering.value = true;
  try {
    const { data, error } = await fetchDiscoverCodeSets({
      columnId: col.sourceColumnId ?? null,
      hintName: `${col.sourceColName} ${col.sourceColComment || ''}`.trim(),
      allowLiveSample: true,
      topK: 5
    });
    if (!error && data) {
      colDiscoverResult.value = data;
      if (!data.candidates?.length) {
        window.$message?.info('未在全量标准代码集中找到高匹配推荐，可打开非标转码工作台手工选定或升格扩展代码集');
      }
    }
  } finally {
    colDiscovering.value = false;
  }
}

async function loadApprovedStandards() {
  const [deRes, dqRes, csRes] = await Promise.all([
    fetchListApprovedDataElements(),
    fetchListApprovedQualifiers(),
    fetchStdCodeSets()
  ]);
  if (!deRes.error && deRes.data) approvedDes.value = deRes.data;
  if (!dqRes.error && dqRes.data) approvedDqs.value = dqRes.data;
  if (!csRes.error && csRes.data) codeSets.value = csRes.data;
}

async function loadTableProfileAndDetail() {
  if (!props.task.sourceTableId) return;
  profileLoading.value = true;
  try {
    const [profRes, detailRes] = await Promise.all([
      fetchGetTableProfile(props.task.sourceTableId, { maskSensitiveTopN: true }),
      fetchGetTableDetail(props.task.sourceTableId)
    ]);
    if (!profRes.error && profRes.data) tableProfile.value = profRes.data;
    if (!detailRes.error && detailRes.data) tableDetail.value = detailRes.data;
  } finally {
    profileLoading.value = false;
  }
}

async function triggerLiveProfile() {
  if (!props.task.sourceTableId) return;
  profileTriggering.value = true;
  try {
    const res = await fetchTriggerTableProfile({ tableId: props.task.sourceTableId });
    if (!res.error && res.data?.execId) {
      window.$message?.info('已触发实时全表数据探查，正在等待探查结果回传...');
      const execId = res.data.execId;
      for (let i = 0; i < 15; i++) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        const stRes = await fetchGetProfileExecution(execId);
        const st = stRes.data?.status;
        if (st === 'SUCCESS' || st === 'FAILED' || st === 'CANCELLED') {
          break;
        }
      }
      await loadTableProfileAndDetail();
      window.$message?.success('数据探查结果已刷新');
    }
  } finally {
    profileTriggering.value = false;
  }
}

const overviewColumns = computed<DataTableColumns<Api.Processing.ProcTaskColumn>>(() => [
  {
    title: '入标',
    key: 'included',
    width: 54,
    align: 'center',
    render: row => (
      <div onClick={e => e.stopPropagation()}>
        <NTooltip trigger="hover">
          {{
            trigger: () => (
              <NCheckbox
                checked={row.included !== '0'}
                onUpdateChecked={checked => {
                  row.included = checked ? '1' : '0';
                }}
              />
            ),
            default: () => (row.included !== '0' ? '参与标准化并落入目标标准表（取消勾选可剔除）' : '已剔除，不进入目标标准表')
          }}
        </NTooltip>
      </div>
    )
  },
  {
    title: '源字段',
    key: 'sourceColName',
    width: 175,
    render: row => {
      const rec = recommendMap.value[row.sourceColName.toLowerCase()];
      const excluded = row.included === '0';
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5">
          <div class="min-w-0 flex items-center gap-1.5">
            <span
              class={
                excluded
                  ? 'truncate text-xs text-slate-400 font-mono line-through'
                  : 'truncate text-xs text-slate-900 font-semibold font-mono dark:text-neutral-100'
              }
              title={row.sourceColName}
            >
              {row.sourceColName}
            </span>
            <span class="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500 font-mono dark:bg-neutral-800 dark:text-neutral-400">
              {row.sourceDataType || '-'}
            </span>
          </div>
          <div class="min-w-0 flex items-center gap-1.5">
            <span
              class="truncate text-[11px] text-slate-500 dark:text-neutral-400"
              title={row.sourceColComment || undefined}
            >
              {row.sourceColComment || '—'}
            </span>
            {!excluded && rec?.consensusSummary && (
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <span class="inline-flex shrink-0 items-center gap-1 text-[10px] text-emerald-600 font-medium dark:text-emerald-400">
                      <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      共识
                    </span>
                  ),
                  default: () => rec.consensusSummary
                }}
              </NTooltip>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '探查指标',
    key: 'profileSummary',
    width: 185,
    render: row => {
      const prof = getColProfile(row);
      if (!prof || !prof.dataDate) {
        return <span class="text-xs text-slate-400 dark:text-neutral-500">未探查</span>;
      }
      const nullHigh = (prof.nullRate ?? 0) > 10;
      const blankHigh = (prof.blankRate ?? 0) > 0;
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5 text-[11.5px] font-mono tabular-nums">
          <div class="flex items-center gap-1.5 whitespace-nowrap">
            <span class="text-slate-400 font-sans">空值</span>
            <span class={nullHigh ? 'text-rose-600 font-semibold dark:text-rose-400' : 'text-slate-700 dark:text-neutral-300'}>
              {prof.nullRate ?? 0}%
            </span>
            {blankHigh && (
              <span class="rounded bg-rose-50 px-1 py-0 text-[10px] text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                空串 {prof.blankRate}%
              </span>
            )}
          </div>
          <div class="flex items-center gap-1.5 whitespace-nowrap">
            <span class="text-slate-400 font-sans">唯一</span>
            <span class="text-slate-800 font-medium dark:text-neutral-200">{prof.distinctRate ?? 0}%</span>
            <span class="text-[11px] text-slate-400">({Number(prof.distinctCount ?? 0).toLocaleString('zh-CN')})</span>
          </div>
        </div>
      );
    }
  },
  {
    title: '标准数据元',
    key: 'deSummary',
    minWidth: 225,
    render: row => {
      const rec = recommendMap.value[row.sourceColName.toLowerCase()];
      const top = rec?.candidates?.[0];
      const moreCnt = Math.max(0, (rec?.candidates?.length || 0) - 1);

      if (row.included === '0') {
        return <span class="text-xs text-slate-400">已剔除</span>;
      }

      if (row.stdApprovalStatus === 'PENDING_APPROVAL') {
        return (
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <span class="inline-flex max-w-full items-center gap-1.5 rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-700 font-medium dark:bg-amber-950/50 dark:text-amber-300">
                  <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span class="truncate">审批中 · {row.pendingDeName || '新标准申请'}</span>
                </span>
              ),
              default: () => `审批单号 ${row.pendingDeOrderId || ''} 待管理员终审，通过后自动回填解锁`
            }}
          </NTooltip>
        );
      }

      if (row.stdApprovalStatus === 'RETURNED' || row.stdApprovalStatus === 'REJECTED') {
        return (
          <span class="inline-flex max-w-full items-center gap-1.5 rounded-md bg-rose-50 px-2 py-0.5 text-xs text-rose-700 font-medium dark:bg-rose-950/50 dark:text-rose-300">
            <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
            <span class="truncate">已退回 · {row.pendingRejectReason || '请重新配置'}</span>
          </span>
        );
      }

      if (row.deId != null) {
        const deInfo = resolveDeDisplay(row);
        return (
          <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5">
            <div class="min-w-0 flex items-center gap-1.5">
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              <span class="truncate text-xs text-slate-900 font-semibold dark:text-neutral-100" title={deInfo.cnName}>
                {deInfo.cnName}
              </span>
            </div>
            {deInfo.internalId && (
              <span class="truncate pl-3 text-[11px] text-slate-400 font-mono">{deInfo.internalId}</span>
            )}
          </div>
        );
      }

      if (top) {
        return (
          <div
            class="min-w-0 flex flex-wrap items-center gap-1.5 overflow-hidden py-0.5"
            onClick={e => e.stopPropagation()}
          >
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <span
                    class={`inline-flex max-w-[165px] items-center gap-1 truncate rounded-md px-2 py-0.5 text-xs font-medium ${
                      top.confidenceScore >= 85
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300'
                    }`}
                  >
                    <span class="truncate">{top.deCnName}</span>
                    <span class="shrink-0 font-mono text-[11px] opacity-80">{Math.round(top.confidenceScore)}%</span>
                  </span>
                ),
                default: () =>
                  `${top.matchReason}${top.priorConfirmCount ? ` · 历史确认 ${top.priorConfirmCount} 次` : ''}`
              }}
            </NTooltip>
            <NButton size="tiny" type="primary" secondary onClick={() => adoptCandidate(row, top)}>
              采纳
            </NButton>
            {moreCnt > 0 && <span class="text-[11px] text-slate-400 font-mono">+{moreCnt}</span>}
          </div>
        );
      }

      return <span class="text-xs text-slate-400 dark:text-neutral-500">待对标</span>;
    }
  },
  {
    title: '限定词',
    key: 'dqSummary',
    width: 115,
    render: row => {
      const names = row.dqNamesJson || [];
      if (row.included === '0' || !names.length) {
        return <span class="text-xs text-slate-300 dark:text-neutral-700">—</span>;
      }
      return (
        <div class="min-w-0 flex flex-wrap gap-1 overflow-hidden py-0.5">
          {names.map(dq => (
            <span
              key={dq}
              title={dq}
              class="max-w-[96px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 font-medium dark:bg-neutral-800 dark:text-neutral-300"
            >
              {dq}
            </span>
          ))}
        </div>
      );
    }
  },
  {
    title: '代码集与清洗',
    key: 'codeAndClean',
    width: 210,
    render: row => {
      if (row.included === '0') {
        return <span class="text-xs text-slate-300 dark:text-neutral-700">—</span>;
      }
      const ruleCnt = (row.cleanRulesJson || []).length;
      const suggestCnt = recommendMap.value[row.sourceColName.toLowerCase()]?.cleaningSuggestions?.length || 0;
      const csLabel = row.codeSetId ? resolveCodeSetDisplay(row) : '';
      const dictRel = row.sourceColumnId ? sourceDictRelByColId.value[String(row.sourceColumnId)] : null;
      return (
        <div class="min-w-0 flex flex-col gap-1 overflow-hidden py-0.5">
          {row.codeSetId && (
            <span class="truncate text-xs text-slate-700 font-medium dark:text-neutral-200" title={csLabel}>
              {csLabel}
            </span>
          )}
          {dictRel && (
            <span
              class={`inline-flex max-w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                dictRel.confirmStatus === 'CONFIRMED'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
              }`}
              title={dictRel.matchReason}
            >
              源字典：{dictRel.sourceSetName}
            </span>
          )}
          <div class="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              class={
                ruleCnt > 0
                  ? 'text-primary font-medium'
                  : 'text-slate-400 dark:text-neutral-500'
              }
            >
              清洗 {ruleCnt} 步
            </span>
            {suggestCnt > 0 && ruleCnt === 0 && (
              <span class="inline-flex items-center gap-1 text-amber-600 font-medium dark:text-amber-400">
                <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
                建议 +{suggestCnt}
              </span>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '目标数据项',
    key: 'targetColName',
    width: 190,
    render: row => {
      if (row.included === '0') {
        return <span class="text-xs text-slate-300 dark:text-neutral-700">—</span>;
      }
      const aligned = row.deId != null && row.stdApprovalStatus === 'APPROVED';
      const subText = row.targetColComment ? `${row.targetColComment} · ${row.targetDataType}` : row.targetDataType;
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5 text-xs">
          <span
            class={
              aligned
                ? 'truncate text-emerald-700 font-semibold font-mono dark:text-emerald-400'
                : 'truncate text-slate-600 font-mono dark:text-neutral-300'
            }
            title={row.targetColName}
          >
            {row.targetColName}
          </span>
          <span class="truncate text-[10.5px] text-slate-400 font-mono" title={subText}>
            {subText}
          </span>
        </div>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 82,
    fixed: 'right',
    align: 'right',
    render: row => (
      <div onClick={e => e.stopPropagation()}>
        <NButton size="tiny" secondary onClick={() => openColumnDrawer(row)}>
          配置
        </NButton>
      </div>
    )
  }
]);

watch(
  () => props.task.sourceTableId,
  newId => {
    if (newId) {
      loadTableProfileAndDetail();
      loadTableSourceDictRels();
    }
  },
  { immediate: true }
);

watch(
  businessCols,
  cols => {
    if (!activeColKey.value && cols.length) {
      activeColKey.value = cols[0].sourceColName;
    }
  },
  { immediate: true }
);

onMounted(() => {
  loadApprovedStandards();
});
</script>

<template>
  <div class="flex flex-col gap-3.5">
    <!-- 统一字段对标工作区 -->
    <section
      class="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <!-- 主工具栏：左侧进度与状态 · 右侧克制命令组（单一主按钮） -->
      <header
        class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">字段标准对标</span>

          <div
            class="flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/80 px-2.5 py-0.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <span class="text-slate-500 dark:text-neutral-400">对标进度</span>
            <span
              class="font-semibold font-mono tabular-nums"
              :class="
                alignedStats.total > 0 && alignedStats.aligned === alignedStats.total
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-neutral-100'
              "
            >
              {{ alignedStats.aligned }}/{{ alignedStats.total }}
            </span>
            <div class="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200 dark:bg-neutral-800">
              <div
                class="h-full rounded-full transition-all duration-300"
                :class="alignedStats.rate === 100 ? 'bg-emerald-500' : 'bg-primary'"
                :style="{ width: `${alignedStats.rate}%` }"
              />
            </div>
            <span class="text-[11px] text-slate-400 font-mono tabular-nums">{{ alignedStats.rate }}%</span>
          </div>

          <span
            v-if="alignedStats.pending > 0"
            class="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] text-amber-700 font-medium dark:bg-amber-950/60 dark:text-amber-300"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
            待审批 {{ alignedStats.pending }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <NButton size="small" quaternary :loading="profileTriggering" @click="triggerLiveProfile">
            <template #icon>
              <icon-carbon-renew />
            </template>
            实时探查
          </NButton>
          <NButton size="small" quaternary @click="sampleModalShow = true">
            <template #icon>
              <icon-carbon-list />
            </template>
            脱敏样例
          </NButton>
          <NButton size="small" quaternary :loading="dictRelLoading" @click="handleDiscoverTableSourceDicts">
            匹配客户源字典
          </NButton>
          <div class="mx-0.5 h-4 w-px bg-slate-200 dark:bg-neutral-700" />
          <NButton size="small" secondary @click="batchAdoptHighConfidence">
            <template #icon>
              <icon-carbon-checkmark />
            </template>
            采纳高置信 (≥85%)
          </NButton>
          <NButton size="small" type="primary" :loading="recommending" @click="runSemanticRecommend">
            <template #icon>
              <icon-carbon-flash />
            </template>
            智能语义对标
          </NButton>
        </div>
      </header>

      <!-- 次级筛选与门禁状态条 -->
      <div
        class="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/45 px-4 py-2 dark:border-neutral-800/80 dark:bg-neutral-900/35"
      >
        <NRadioGroup v-model:value="alignFilter" size="small">
          <NRadioButton value="ALL">全部 {{ businessCols.length }}</NRadioButton>
          <NRadioButton value="UNALIGNED">
            未对标 {{ Math.max(0, alignedStats.total - alignedStats.aligned) }}
          </NRadioButton>
          <NRadioButton value="ALIGNED">已对标 {{ alignedStats.aligned }}</NRadioButton>
          <NRadioButton value="ATTENTION">需关注 {{ attentionCount }}</NRadioButton>
        </NRadioGroup>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span
            v-if="alignedStats.total > 0 && alignedStats.aligned === alignedStats.total && alignedStats.pending === 0"
            class="inline-flex items-center gap-1.5 text-emerald-600 font-medium dark:text-emerald-400"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            全字段已达标，可进入下一步建表
          </span>
          <span v-else class="text-slate-400 dark:text-neutral-500">
            点击任意行配置详情 · 勾选「入标」字段需全部对标后方可建表
          </span>
          <span
            v-if="alignedStats.excluded > 0"
            class="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-500 tabular-nums dark:bg-neutral-800 dark:text-neutral-400"
          >
            已剔除 {{ alignedStats.excluded }} 列
          </span>
        </div>
      </div>

      <!-- 待审批阻断提醒（仅存在待审批项时展示） -->
      <div
        v-if="alignedStats.pending > 0"
        class="flex items-center gap-2 border-b border-amber-200/70 bg-amber-50/60 px-4 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/25 dark:text-amber-300"
      >
        <icon-carbon-warning-alt class="shrink-0 text-14px" />
        <span>
          当前有
          <strong>{{ alignedStats.pending }}</strong>
          个字段关联了待审批的新数据元或限定词，可先暂存草稿；审批通过后系统将自动回填解锁建表与发布。
        </span>
      </div>

      <!-- 全宽对标总览表 -->
      <NSpin :show="profileLoading">
        <NDataTable
          :columns="overviewColumns"
          :data="filteredBusinessCols"
          :row-key="row => row.sourceColName"
          :bordered="false"
          :scroll-x="1200"
          :max-height="600"
          size="small"
          class="align-overview-table"
          :row-props="
            row => ({
              style: 'cursor: pointer;',
              class: [
                configDrawerShow && row.sourceColName === activeColKey ? 'align-active-row' : '',
                row.included === '0' ? 'align-excluded-row' : ''
              ]
                .filter(Boolean)
                .join(' '),
              onClick: () => openColumnDrawer(row)
            })
          "
        />
      </NSpin>
    </section>

    <!-- 右侧滑出式：单字段完整配置 + 深度探查画像抽屉 -->
    <NDrawer v-model:show="configDrawerShow" :width="640" placement="right">
      <NDrawerContent v-if="selectedColumn" closable :native-scrollbar="false">
        <template #header>
          <div class="w-full flex items-center justify-between gap-3 pr-4">
            <div class="min-w-0 flex items-center gap-2">
              <span class="text-sm text-slate-900 font-semibold font-mono dark:text-neutral-100">
                {{ selectedColumn.sourceColName }}
              </span>
              <span
                class="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500 font-mono dark:bg-neutral-800 dark:text-neutral-400"
              >
                {{ selectedColumn.sourceDataType }}
              </span>
              <span v-if="selectedColumn.sourceColComment" class="truncate text-xs text-slate-400">
                {{ selectedColumn.sourceColComment }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <span class="mr-1 text-xs text-slate-400 font-mono tabular-nums">
                {{ selectedColIndex >= 0 ? selectedColIndex + 1 : 1 }} / {{ filteredBusinessCols.length || 1 }}
              </span>
              <NButton size="tiny" secondary :disabled="selectedColIndex <= 0" @click="stepColumn(-1)">上一列</NButton>
              <NButton
                size="tiny"
                secondary
                :disabled="selectedColIndex < 0 || selectedColIndex >= filteredBusinessCols.length - 1"
                @click="stepColumn(1)"
              >
                下一列
              </NButton>
            </div>
          </div>
        </template>

        <div class="flex flex-col gap-4">
          <!-- 分区 1：智能 Top-3 推荐候选 -->
          <div
            v-if="selectedColRecommend?.candidates?.length && selectedColumn.stdApprovalStatus !== 'PENDING_APPROVAL'"
            class="rounded-xl border border-slate-200/80 bg-slate-50/55 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/45"
          >
            <div class="mb-2.5 flex items-center justify-between gap-2">
              <span class="text-xs text-slate-700 font-semibold dark:text-neutral-200">智能语义推荐（点选即采纳）</span>
              <span
                v-if="selectedColRecommend.consensusSummary"
                class="text-[11px] text-emerald-600 dark:text-emerald-400"
              >
                {{ selectedColRecommend.consensusSummary }}
              </span>
            </div>
            <div class="grid grid-cols-1 gap-2">
              <button
                v-for="cand in selectedColRecommend.candidates.slice(0, 3)"
                :key="String(cand.deId)"
                type="button"
                class="w-full flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors"
                :class="
                  String(selectedColumn.deId) === String(cand.deId)
                    ? 'border-emerald-400/90 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/30'
                    : 'border-slate-200/90 bg-white hover:border-primary/50 dark:border-neutral-800 dark:bg-neutral-950'
                "
                @click="adoptCandidate(selectedColumn, cand)"
              >
                <div class="min-w-0 flex flex-col gap-0.5">
                  <div class="flex items-center gap-1.5">
                    <icon-carbon-checkmark-filled
                      v-if="String(selectedColumn.deId) === String(cand.deId)"
                      class="shrink-0 text-13px text-emerald-600 dark:text-emerald-400"
                    />
                    <span class="truncate text-xs text-slate-900 font-semibold dark:text-neutral-100">
                      {{ cand.deCnName }}
                    </span>
                    <span v-if="cand.deInternalId" class="text-[11px] text-slate-400 font-mono">
                      {{ cand.deInternalId }}
                    </span>
                  </div>
                  <span class="truncate text-[11px] text-slate-500 dark:text-neutral-400">{{ cand.matchReason }}</span>
                </div>
                <span
                  class="shrink-0 rounded-md px-2 py-0.5 text-xs font-mono font-semibold tabular-nums"
                  :class="
                    cand.confidenceScore >= 85
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300'
                  "
                >
                  {{ Math.round(cand.confidenceScore) }}%
                </span>
              </button>
            </div>
          </div>

          <!-- 分区 2：标准对标、代码集与清洗配置表单 -->
          <div>
            <div class="mb-2.5 flex items-center justify-between">
              <span class="text-xs text-slate-700 font-semibold dark:text-neutral-200">标准化对标与规则绑定</span>
              <div class="flex items-center gap-1.5">
                <NButton size="tiny" quaternary @click="openNewDeDrawer(selectedColumn)">+ 申请新数据元</NButton>
                <NButton size="tiny" quaternary @click="openNewDqDrawer(selectedColumn)">+ 申请新限定词</NButton>
              </div>
            </div>

            <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3">
              <NFormItem label="标准数据元（仅已审批生效）">
                <div v-if="selectedColumn.stdApprovalStatus === 'PENDING_APPROVAL'" class="w-full">
                  <div
                    class="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-300"
                  >
                    <icon-carbon-time class="mt-0.5 shrink-0 text-14px" />
                    <span>
                      已提交新数据元「{{ selectedColumn.pendingDeName || '新标准申请' }}」待审批（单号
                      {{ selectedColumn.pendingDeOrderId || '-' }}），审批通过后自动回填解锁。
                    </span>
                  </div>
                </div>
                <NSelect
                  v-else
                  filterable
                  clearable
                  :value="selectedColumn.deId ?? null"
                  :options="deOptions"
                  placeholder="搜索并选择已审批生效的标准数据元"
                  @update:value="val => handleSelectDe(selectedColumn!, val)"
                />
              </NFormItem>

              <NFormItem label="限定词（支持多限定组合）">
                <NSelect
                  multiple
                  filterable
                  clearable
                  :value="selectedColumn.dqIdsJson || []"
                  :options="dqOptions"
                  placeholder="可选，绑定后自动派生标准字段命名"
                  @update:value="val => handleSelectDqs(selectedColumn!, val)"
                />
              </NFormItem>

              <div
                v-if="selectedColDictRel"
                class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50/55 px-3 py-2 text-xs dark:border-sky-800/70 dark:bg-sky-950/25"
              >
                <div class="min-w-0 flex flex-col gap-0.5">
                  <div class="flex items-center gap-1.5 font-medium text-sky-900 dark:text-sky-200">
                    <span>客户源字典：{{ selectedColDictRel.sourceSetName }}</span>
                    <NTag
                      size="tiny"
                      :bordered="false"
                      :type="selectedColDictRel.confirmStatus === 'CONFIRMED' ? 'success' : 'warning'"
                    >
                      {{ selectedColDictRel.confirmStatus === 'CONFIRMED' ? '已确认配对' : '待确认' }}
                    </NTag>
                  </div>
                  <span class="text-[11px] text-slate-500 dark:text-neutral-400">
                    {{ selectedColDictRel.matchReason }}
                  </span>
                </div>
                <NSpace size="small">
                  <NButton
                    v-if="selectedColDictRel.confirmStatus !== 'CONFIRMED'"
                    size="tiny"
                    type="primary"
                    secondary
                    @click="handleConfirmColDictRel(selectedColDictRel)"
                  >
                    确认配对
                  </NButton>
                  <NButton size="tiny" quaternary type="error" @click="handleRejectColDictRel(selectedColDictRel)">
                    驳回
                  </NButton>
                </NSpace>
              </div>

              <NFormItem label="标准代码集与非标转码">
                <div class="w-full flex flex-col gap-2">
                  <div class="w-full flex items-center gap-2">
                    <NSelect
                      filterable
                      clearable
                      :value="selectedColumn.codeSetId ?? null"
                      :options="codeSetOptions"
                      placeholder="不知道选哪个？点右侧「智能推荐」反推全量代码集"
                      class="min-w-0 flex-1"
                      @update:value="val => handleSelectCodeSet(selectedColumn!, val)"
                    />
                    <NButton
                      size="small"
                      type="info"
                      secondary
                      :loading="colDiscovering"
                      @click="handleDiscoverSelectedColCodeSets"
                    >
                      智能推荐
                    </NButton>
                    <NButton size="small" secondary @click="openCodeMapWorkbench(selectedColumn)">非标转码</NButton>
                  </div>

                  <!-- 字段级全量标准代码集 Top-5 推荐卡片 -->
                  <div
                    v-if="colDiscoverResult?.candidates?.length"
                    class="rounded-lg border border-sky-200/80 bg-sky-50/45 p-2.5 dark:border-sky-800/60 dark:bg-sky-950/20"
                  >
                    <div class="mb-1.5 flex items-center justify-between text-[11px] text-sky-900 dark:text-sky-200">
                      <span class="font-semibold">
                        全量代码集反推 Top-{{ colDiscoverResult.candidates.length }}（点选即绑定）
                      </span>
                      <NButton text size="tiny" @click="colDiscoverResult = null">收起</NButton>
                    </div>
                    <div class="flex flex-col gap-1.5">
                      <button
                        v-for="(cand, idx) in colDiscoverResult.candidates"
                        :key="String(cand.codeSetId)"
                        type="button"
                        class="flex cursor-pointer flex-col gap-0.5 rounded-md border bg-white px-2.5 py-1.5 text-left transition-colors hover:border-primary dark:bg-neutral-950"
                        :class="
                          String(selectedColumn.codeSetId ?? '') === String(cand.codeSetId)
                            ? 'border-primary'
                            : 'border-slate-200 dark:border-neutral-800'
                        "
                        @click="cand.codeSetId && handleSelectCodeSet(selectedColumn!, cand.codeSetId)"
                      >
                        <div class="flex items-center justify-between gap-2 text-xs font-medium">
                          <span class="truncate">
                            #{{ idx + 1 }}
                            <span class="font-mono">{{ cand.codeSetCode }}</span>
                            · {{ cand.codeSetName }}
                          </span>
                          <span class="shrink-0 font-mono text-primary">{{ cand.totalScore }}分</span>
                        </div>
                        <span class="truncate text-[11px] text-slate-500">{{ cand.matchReason }}</span>
                      </button>
                    </div>
                  </div>

                  <!-- 未命中码值处置策略与兜底码 -->
                  <div v-if="selectedColumn.codeSetId" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <NSelect
                      v-model:value="selectedColumn.unmatchedCodePolicy"
                      size="small"
                      clearable
                      placeholder="未命中策略（默认继承代码集）"
                      :options="[
                        { label: '异常隔离并自动回流台账', value: 'DIRTY_ISOLATE' },
                        { label: '原值暂留继续观察', value: 'KEEP_RAW' },
                        { label: '回落指定兜底标准码', value: 'FALLBACK_CODE' }
                      ]"
                    />
                    <NInput
                      v-if="selectedColumn.unmatchedCodePolicy === 'FALLBACK_CODE'"
                      v-model:value="selectedColumn.fallbackCodeValue"
                      size="small"
                      placeholder="填写兜底标准码值（如 9 或 99）"
                      class="font-mono"
                    />
                  </div>
                </div>
              </NFormItem>

              <NFormItem label="字段清洗规则链">
                <div class="w-full flex flex-col gap-2">
                  <div
                    class="flex items-center justify-between gap-2 rounded-lg border border-slate-200/90 bg-slate-50/50 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900/50"
                  >
                    <div class="flex flex-wrap gap-1.5">
                      <template v-if="(selectedColumn.cleanRulesJson || []).length">
                        <span
                          v-for="(r, idx) in selectedColumn.cleanRulesJson"
                          :key="`${idx}_${r.ruleCode}`"
                          class="rounded bg-blue-50 px-2 py-0.5 text-[11px] text-primary font-medium dark:bg-blue-950/60"
                        >
                          {{ idx + 1 }}. {{ r.ruleName || r.ruleCode }}
                        </span>
                      </template>
                      <span v-else class="text-xs text-slate-400">暂未配置清洗规则</span>
                    </div>
                    <NButton size="tiny" secondary @click="openRuleDrawer(selectedColumn)">配置规则链</NButton>
                  </div>

                  <!-- 探查驱动清洗建议 -->
                  <div
                    v-if="selectedColRecommend?.cleaningSuggestions?.length"
                    class="rounded-lg border border-amber-200/80 bg-amber-50/40 p-2.5 dark:border-amber-900/40 dark:bg-amber-950/20"
                  >
                    <div class="mb-1.5 text-[11px] text-amber-800 font-semibold dark:text-amber-300">
                      探查驱动清洗建议
                    </div>
                    <div class="flex flex-col gap-1.5">
                      <div
                        v-for="s in selectedColRecommend.cleaningSuggestions"
                        :key="s.ruleCode"
                        class="flex items-center justify-between gap-2 rounded-md bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200/70 dark:bg-neutral-900/80 dark:ring-neutral-800"
                      >
                        <div class="min-w-0 flex flex-col">
                          <span class="text-slate-800 font-medium dark:text-neutral-200">{{ s.ruleName }}</span>
                          <span class="text-[11px] text-slate-400">{{ s.reason }}</span>
                        </div>
                        <NButton size="tiny" type="primary" secondary @click="addCleaningSuggestionToSelected(s)">
                          采纳
                        </NButton>
                      </div>
                    </div>
                  </div>
                </div>
              </NFormItem>

              <!-- 数据项实时派生结果 -->
              <div
                class="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
              >
                <div class="flex items-center gap-2">
                  <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span class="text-slate-500">派生数据项</span>
                  <span class="text-slate-900 font-semibold font-mono dark:text-neutral-100">
                    {{ selectedColumn.targetColName }}
                  </span>
                  <span
                    class="rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-500 font-mono ring-1 ring-slate-200/70 dark:bg-neutral-800 dark:text-neutral-400 dark:ring-neutral-700"
                  >
                    {{ selectedColumn.targetDataType }}
                  </span>
                </div>
                <span v-if="selectedColumn.targetColComment" class="truncate text-[11px] text-slate-500">
                  {{ selectedColumn.targetColComment }}
                </span>
              </div>
            </NForm>
          </div>

          <!-- 分区 3：深度数据探查画像 -->
          <div class="border-t border-slate-100 pt-3.5 dark:border-neutral-800/80">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs text-slate-700 font-semibold dark:text-neutral-200">完整数据探查画像</span>
              <NButton size="tiny" quaternary :loading="profileTriggering" @click="triggerLiveProfile">
                <template #icon>
                  <icon-carbon-renew />
                </template>
                刷新探查
              </NButton>
            </div>
            <ColumnProfileCard :column="selectedColProfile" :std-max-length="selectedDeMaxLen" />
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 独立宽屏弹窗：源表脱敏样例 -->
    <NModal v-model:show="sampleModalShow" preset="card" title="源表动态脱敏样例预览" class="max-w-[94vw] w-[980px]">
      <TableSampleTab v-if="tableDetail" :table-detail="tableDetail" />
      <NEmpty v-else description="请先选择源表以查看动态脱敏样例" class="py-10" />
    </NModal>

    <!-- 群体共识冲突预警弹窗 -->
    <ProcAlignConflictModal
      v-model:show="conflictModalShow"
      :conflict="currentConflict"
      @adopt-consensus="handleAdoptConsensus"
      @confirm-exception="handleConfirmException"
      @ignore="handleIgnoreConflict"
    />

    <!-- 字段清洗规则链抽屉 -->
    <ProcCleanRuleChainDrawer v-model:show="ruleDrawerShow" :column="ruleDrawerCol" @save="handleSaveRuleChain" />

    <!-- 复用码值映射工作台抽屉（透传物理列与源业务系统上下文） -->
    <CodeMappingWorkbenchDrawer
      v-model:show="codeMapDrawerShow"
      :default-code-set-id="codeMapDefaultCodeSetId"
      :default-column-id="codeMapDefaultColumnId"
      :default-column-label="codeMapDefaultColumnLabel"
      :default-source-system-code="task.sourceSystemCode || ''"
      :default-source-set-id="codeMapDefaultSourceSetId"
      :auto-sniff="Boolean(codeMapDefaultCodeSetId && codeMapDefaultColumnId)"
      @code-set-selected="handleWorkbenchCodeSetSelected"
    />

    <!-- 复用标准数据元 / 限定词新建申请抽屉 -->
    <StdDeFormDrawer
      v-model:show="newDeDrawerShow"
      :default-column-id="applyingCol?.sourceColumnId ?? null"
      @saved="handleNewDeSubmitted"
    />
    <StdDqFormDrawer v-model:show="newDqDrawerShow" @saved="handleNewDqSubmitted" />
  </div>
</template>

<style scoped>
:deep(.align-overview-table .n-data-table-th) {
  font-size: 12px;
  font-weight: 500;
  color: rgb(100 116 139);
  background-color: transparent;
}

:deep(.align-overview-table .n-data-table-td) {
  overflow: hidden;
  vertical-align: middle;
  padding-top: 9px;
  padding-bottom: 9px;
}

.dark :deep(.align-overview-table .n-data-table-th) {
  color: rgb(163 163 163);
}

:deep(.align-active-row td) {
  background-color: rgba(37, 99, 235, 0.05) !important;
}

:deep(.align-active-row td:first-child) {
  box-shadow: inset 3px 0 0 #2563eb;
}

:deep(.align-excluded-row td) {
  opacity: 0.48;
}
</style>
