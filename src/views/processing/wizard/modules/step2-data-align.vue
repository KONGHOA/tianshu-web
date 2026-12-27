<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NButton, NCheckbox, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchCheckProcAlignConflict,
  fetchListApprovedDataElements,
  fetchListApprovedQualifiers,
  fetchRecommendProcAlign,
  fetchSubmitProcAlignFeedback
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
import AlignEvidenceCapsules from '../components/align-evidence-capsules.vue';
import AlignDataitemComposer from '../components/align-dataitem-composer.vue';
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

// 仅加载「管理员已审批生效」的标准数据元、限定词与代码集
const approvedDes = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const approvedDqs = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const standardsLoaded = ref(false);

const recommending = ref(false);
const recommendMap = ref<Record<string, Api.Processing.AlignRecommendItem>>({});
const inferredModelName = ref('');
const lastAutoAlignedTableId = ref<string>('');

// 异常优先分级筛选与抽屉状态
const alignFilter = ref<'NEED_CONFIRM' | 'SOFT_REVIEW' | 'AUTO_DECIDED' | 'ALL'>('ALL');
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

// 码值映射工作台抽屉
const codeMapDrawerShow = ref(false);
const codeMapDefaultCodeSetId = ref<CommonType.IdType | null>(null);
const codeMapDefaultColumnId = ref<CommonType.IdType | null>(null);
const codeMapDefaultColumnLabel = ref('');
const codeMapDefaultSourceSetId = ref<CommonType.IdType | null>(null);
const codeMapTargetCol = ref<Api.Processing.ProcTaskColumn | null>(null);

// 客户源字典表自动配对与字段级代码集反推
const dictRelLoading = ref(false);
const tableSourceDictRels = ref<Api.GovernanceStandard.ColSourceDictRelVo[]>([]);
const colDiscovering = ref(false);
const colDiscoverResult = ref<Api.GovernanceStandard.StdCodeSetDiscoverVo | null>(null);

// 申请新建数据元 / 限定词抽屉
const newDeDrawerShow = ref(false);
const newDqDrawerShow = ref(false);
const applyingCol = ref<Api.Processing.ProcTaskColumn | null>(null);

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

function getColRecommend(col: Api.Processing.ProcTaskColumn): Api.Processing.AlignRecommendItem | null {
  return recommendMap.value[col.sourceColName.toLowerCase()] || null;
}

function resolveColTier(col: Api.Processing.ProcTaskColumn): Api.Processing.DecisionTier {
  if (col.included === '0') return 'AUTO_DECIDED';
  if (col.stdApprovalStatus === 'PENDING_APPROVAL' || col.stdApprovalStatus === 'RETURNED' || col.stdApprovalStatus === 'REJECTED') {
    return 'NEED_CONFIRM';
  }
  const rec = getColRecommend(col);
  if (rec?.evidenceConcordance === 'CONFLICT' && col.decisionTier !== 'USER_CONFIRMED') {
    return 'NEED_CONFIRM';
  }
  if (col.deId == null) {
    return 'NEED_CONFIRM';
  }
  if (col.decisionTier === 'USER_CONFIRMED') return 'USER_CONFIRMED';
  if (col.decisionTier === 'AUTO_DECIDED') return 'AUTO_DECIDED';
  if (col.decisionTier === 'SOFT_REVIEW') return 'SOFT_REVIEW';
  if (rec?.decisionTier === 'AUTO_DECIDED') return 'AUTO_DECIDED';
  if (rec?.decisionTier === 'SOFT_REVIEW') return 'SOFT_REVIEW';
  return 'USER_CONFIRMED';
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
    cnName: col.deCnName || hit?.cnName || col.deInternalId || '',
    internalId: col.deInternalId || hit?.internalId || '',
    identifier: hit?.identifier || ''
  };
}

function resolveCodeSetDisplay(col: Api.Processing.ProcTaskColumn) {
  const hit = col.codeSetId != null ? codeSets.value.find(c => String(c.codeSetId) === String(col.codeSetId)) : undefined;
  const code = col.codeSetCode || hit?.codeSetCode || '';
  const name = col.codeSetName || hit?.codeSetName || '';
  return code && name ? `${code} · ${name}` : code || name || '已绑定码表';
}

function formatItemIdentForCol(col: Api.Processing.ProcTaskColumn): string {
  if (col.itemIdent) return col.itemIdent;
  const dqParts: string[] = [];
  for (const dqId of col.dqIdsJson || []) {
    const q = approvedDqs.value.find(x => String(x.dqId) === String(dqId));
    if (q?.identifier) dqParts.push(q.identifier.toLowerCase());
  }
  const de = approvedDes.value.find(d => String(d.deId) === String(col.deId ?? ''));
  const dePart = de?.identifier || de?.internalId || '';
  if (!dePart) return col.targetColName || '';
  return dqParts.length ? `${dqParts.join('_')}_${dePart}` : dePart;
}

const pendingApprovalCols = computed(() =>
  businessCols.value.filter(c => c.included !== '0' && c.stdApprovalStatus && c.stdApprovalStatus !== 'APPROVED')
);

const tierCounts = computed(() => {
  const active = businessCols.value.filter(c => c.included !== '0');
  let needConfirm = 0;
  let softReview = 0;
  let autoDecided = 0;
  let userConfirmed = 0;
  let aligned = 0;

  for (const col of active) {
    const tier = resolveColTier(col);
    if (tier === 'NEED_CONFIRM') needConfirm++;
    else if (tier === 'SOFT_REVIEW') softReview++;
    else if (tier === 'AUTO_DECIDED') autoDecided++;
    else userConfirmed++;

    if (col.deId != null && col.stdApprovalStatus === 'APPROVED') {
      aligned++;
    }
  }
  const excluded = businessCols.value.length - active.length;
  const rate = active.length ? Math.round((aligned / active.length) * 100) : 0;
  return {
    total: active.length,
    aligned,
    excluded,
    pending: pendingApprovalCols.value.length,
    rate,
    needConfirm,
    softReview,
    autoDecided: autoDecided + userConfirmed
  };
});

const filteredBusinessCols = computed(() => {
  if (alignFilter.value === 'NEED_CONFIRM') {
    return businessCols.value.filter(c => c.included !== '0' && resolveColTier(c) === 'NEED_CONFIRM');
  }
  if (alignFilter.value === 'SOFT_REVIEW') {
    return businessCols.value.filter(c => c.included !== '0' && resolveColTier(c) === 'SOFT_REVIEW');
  }
  if (alignFilter.value === 'AUTO_DECIDED') {
    return businessCols.value.filter(c => {
      if (c.included === '0') return false;
      const t = resolveColTier(c);
      return t === 'AUTO_DECIDED' || t === 'USER_CONFIRMED';
    });
  }
  return businessCols.value;
});

const selectedColumn = computed(
  () =>
    filteredBusinessCols.value.find(c => c.sourceColName === activeColKey.value) ||
    businessCols.value.find(c => c.sourceColName === activeColKey.value) ||
    filteredBusinessCols.value[0] ||
    businessCols.value[0] ||
    null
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

const selectedColRecommend = computed<Api.Processing.AlignRecommendItem | null>(() =>
  selectedColumn.value ? getColRecommend(selectedColumn.value) : null
);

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
    const dqCn = (col.dqNamesJson || []).join('_');
    col.itemIdent = dqParts.length ? `${dqParts.join('_')}_${de.identifier || dePart.toUpperCase()}` : de.identifier || dePart.toUpperCase();
    col.itemName = dqCn ? `${dqCn}_${de.cnName}` : de.cnName;
    col.targetColComment = dqCn ? `${(col.dqNamesJson || []).join('')}${de.cnName}` : de.cnName;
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

function fireAlignFeedback(
  col: Api.Processing.ProcTaskColumn,
  chosenDeId: CommonType.IdType,
  chosenDqIds: CommonType.IdType[],
  actionType: string,
  extra?: { conflictPriorDeId?: CommonType.IdType; conflictPriorUser?: string; conflictReason?: string; markContextException?: boolean }
) {
  const rec = getColRecommend(col);
  const recTop1 = rec?.candidates?.[0];
  const top1DeId = col.recommendedTop1DeId ?? recTop1?.deId ?? null;
  const top1DqIds = (col.recommendedTop1DqIdsJson?.length ? col.recommendedTop1DqIdsJson : recTop1?.dqIds) || [];
  const recScore = col.recommendedScore ?? recTop1?.confidenceScore ?? null;
  fetchSubmitProcAlignFeedback({
    taskId: props.task.taskId,
    tableId: props.task.sourceTableId,
    tableName: props.task.sourceTableName,
    businessDomain: props.task.stdOrgLayerCode,
    columnId: col.sourceColumnId,
    sourceColName: col.sourceColName,
    sourceColComment: col.sourceColComment,
    sourceDataType: col.sourceDataType,
    recommendedTop1DeId: top1DeId,
    recommendedTop1DqIds: top1DqIds,
    recommendedScore: recScore,
    decisionTier: rec?.decisionTier || col.decisionTier || 'NEED_CONFIRM',
    chosenDeId,
    chosenDqIds,
    chosenCodeSetId: col.codeSetId ?? null,
    actionType,
    profileFingerprint: buildCurrentFingerprint(col),
    ...extra
  }).catch(() => {
    // 反馈流水非阻塞异步入账，不打断用户对标节奏
  });
}

function sameIdList(a?: CommonType.IdType[], b?: CommonType.IdType[]) {
  const la = (a || []).map(String);
  const lb = (b || []).map(String);
  return la.length === lb.length && la.every((v, i) => v === lb[i]);
}

function applyDeToColumn(
  col: Api.Processing.ProcTaskColumn,
  de: Api.GovernanceStandard.StdDataElement,
  source: string,
  confidence: number,
  reason: string,
  tier: Api.Processing.DecisionTier = 'USER_CONFIRMED'
) {
  col.deId = de.deId;
  col.deInternalId = de.internalId || '';
  col.deCnName = de.cnName;
  col.alignSource = source;
  col.alignConfidence = confidence;
  col.alignReason = reason;
  col.decisionTier = tier;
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

function applyCandidateToColumn(
  col: Api.Processing.ProcTaskColumn,
  cand: Api.Processing.AlignCandidateItem,
  rec: Api.Processing.AlignRecommendItem | null,
  tier: Api.Processing.DecisionTier
) {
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
  col.dqIdsJson = cand.dqIds ? [...cand.dqIds] : [];
  col.dqNamesJson = cand.dqNames ? [...cand.dqNames] : [];
  col.publicItemId = cand.publicItemId ?? null;
  if (cand.codeSetId) {
    col.codeSetId = cand.codeSetId;
    col.codeSetCode = cand.codeSetCode || '';
    col.codeSetName = cand.codeSetName || '';
  }
  applyDeToColumn(col, de, cand.matchSource || 'AUTO_ITEM', Number(cand.confidenceScore || 0), cand.matchReason, tier);
  if (cand.itemIdent) col.itemIdent = cand.itemIdent;
  if (cand.itemName) col.itemName = cand.itemName;
  col.scoreBreakdownJson = cand.scoreBreakdown || {};
  col.evidenceTagsJson = cand.evidenceTags || rec?.evidenceTags || [];
  col.conflictStatus = 'NONE';
  col.conflictReason = '';
  if (cand.inheritedCleanRules?.length && !(col.cleanRulesJson || []).length) {
    col.cleanRulesJson = JSON.parse(JSON.stringify(cand.inheritedCleanRules));
  }
}

async function handleSelectDe(col: Api.Processing.ProcTaskColumn, deId: CommonType.IdType | null) {
  if (!deId) {
    col.deId = null;
    col.deInternalId = '';
    col.deCnName = '';
    col.itemIdent = '';
    col.itemName = '';
    col.decisionTier = 'NEED_CONFIRM';
    col.stdApprovalStatus = 'APPROVED';
    return;
  }
  const de = approvedDes.value.find(d => String(d.deId) === String(deId));
  if (!de) return;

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

  applyDeToColumn(col, de, 'MANUAL', 100, '人工确认标准数据项', 'USER_CONFIRMED');
  col.conflictStatus = 'NONE';
  col.conflictReason = '';

  const recTop1 = getColRecommend(col)?.candidates?.[0];
  const isTop1 = recTop1 && String(recTop1.deId) === String(de.deId) && sameIdList(recTop1.dqIds, col.dqIdsJson);
  fireAlignFeedback(col, de.deId, col.dqIdsJson || [], isTop1 ? 'ACCEPT_TOP1' : 'MANUAL_OVERRIDE');
}

function handleSelectDqs(col: Api.Processing.ProcTaskColumn, dqIds: CommonType.IdType[]) {
  col.dqIdsJson = dqIds;
  col.dqNamesJson = dqIds
    .map(id => approvedDqs.value.find(q => String(q.dqId) === String(id))?.cnName || '')
    .filter(Boolean);
  col.publicItemId = null;
  if (col.deId != null) {
    col.decisionTier = 'USER_CONFIRMED';
    deriveStandardColName(col);
    const recTop1 = getColRecommend(col)?.candidates?.[0];
    const isTop1 = recTop1 && String(recTop1.deId) === String(col.deId) && sameIdList(recTop1.dqIds, dqIds);
    fireAlignFeedback(col, col.deId, dqIds, isTop1 ? 'ACCEPT_TOP1' : 'MANUAL_OVERRIDE');
  }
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
    col.dqIdsJson = consensus.priorDqIds?.length ? [...consensus.priorDqIds] : [];
    col.dqNamesJson = consensus.priorDqNames?.length ? [...consensus.priorDqNames] : [];
    applyDeToColumn(col, de, 'CONSENSUS_KB', 98, `采纳历史群体共识（${consensus.confirmCount}次确认）`, 'USER_CONFIRMED');
    col.conflictStatus = 'RESOLVED_ADOPTED';
    col.conflictReason = '采纳历史群体共识';
    fireAlignFeedback(col, de.deId, col.dqIdsJson, 'CONFLICT_ADOPT_CONSENSUS', {
      conflictPriorDeId: consensus.priorDeId,
      conflictPriorUser: consensus.lastConfirmUserName,
      conflictReason: '采纳历史群体共识'
    });
    window.$message?.success(`已采纳历史共识，切换为「${col.itemName || de.cnName}」`);
  }
}

async function handleConfirmException(reason: string) {
  const col = pendingConflictCol.value;
  const de = pendingConflictChosenDe.value;
  if (!col || !de) return;
  applyDeToColumn(col, de, 'MANUAL_OVERRIDE', 100, `业务特例确认：${reason}`, 'USER_CONFIRMED');
  col.conflictStatus = 'RESOLVED_EXCEPTION';
  col.conflictReason = reason;
  fireAlignFeedback(col, de.deId, col.dqIdsJson || [], 'CONFLICT_KEEP_EXCEPTION', {
    markContextException: true,
    conflictReason: reason
  });
  window.$message?.info('已按业务特例保留当前标准数据项（发布后隔离存储，不污染全局共识）');
}

async function handleIgnoreConflict() {
  const col = pendingConflictCol.value;
  const de = pendingConflictChosenDe.value;
  if (!col || !de) return;
  applyDeToColumn(col, de, 'MANUAL', 100, '忽略共识提醒并保留当前选择', 'USER_CONFIRMED');
  col.conflictStatus = 'IGNORED';
  col.conflictReason = '忽略共识冲突提醒';
  fireAlignFeedback(col, de.deId, col.dqIdsJson || [], 'MANUAL_OVERRIDE');
}

/**
 * 核心：一键 / 自动进入全表五层联合决策
 * - 自动落定 Tier 1 (AUTO_DECIDED) 与 Tier 2 (SOFT_REVIEW)，免手工逐项勾选；
 * - 仅将 Tier 3 (NEED_CONFIRM) 留给人工快速复核并自动聚焦到「需确认」队列。
 */
async function runSmartAutoAlign(isManualTrigger = false) {
  if (!props.task.sourceTableId) {
    if (isManualTrigger) window.$message?.warning('请先在第 1 步选择源表');
    return;
  }
  recommending.value = true;
  try {
    const res = await fetchRecommendProcAlign(props.task.sourceTableId, props.task.stdOrgLayerCode || undefined);
    if (!res.error && res.data) {
      const map: Record<string, Api.Processing.AlignRecommendItem> = {};
      let modelLabel = '';
      for (const item of res.data) {
        map[item.columnName.toLowerCase()] = item;
        if (!modelLabel && item.inferredModelName) {
          modelLabel = item.inferredModelName;
        }
      }
      recommendMap.value = map;
      inferredModelName.value = modelLabel;

      let autoFilled = 0;

      for (const col of businessCols.value) {
        if (col.included === '0' || col.stdApprovalStatus === 'PENDING_APPROVAL') continue;
        const rec = map[col.sourceColName.toLowerCase()];
        const top1 = rec?.candidates?.[0];

        // 始终记录本次推荐 Top-1 基线（供后续真实 Top-1 准确率与负反馈闭环使用）
        if (top1) {
          col.recommendedTop1DeId = top1.deId;
          col.recommendedTop1DqIdsJson = top1.dqIds || [];
          col.recommendedScore = Number(top1.confidenceScore || 0);
        }

        // 人工已显式确认的列仅刷新推荐参照，除非用户主动清空，不覆盖人工决策
        const alreadyUserConfirmed = col.deId != null && col.decisionTier === 'USER_CONFIRMED' && !isManualTrigger;
        if (alreadyUserConfirmed) {
          continue;
        }
        // 已落标且非强制重跑时，补齐证据胶囊与展示项即可
        if (col.deId != null && !isManualTrigger) {
          if (rec?.evidenceTags?.length && !(col.evidenceTagsJson || []).length) {
            col.evidenceTagsJson = rec.evidenceTags;
          }
          continue;
        }

        if (rec?.autoApplied && top1) {
          const tier = (rec.decisionTier === 'AUTO_DECIDED' ? 'AUTO_DECIDED' : 'SOFT_REVIEW') as Api.Processing.DecisionTier;
          applyCandidateToColumn(col, top1, rec, tier);
          autoFilled++;
        } else {
          if (isManualTrigger && col.decisionTier !== 'USER_CONFIRMED') {
            // 强制重跑时若触发硬冲突或存疑，退回需确认队列
            col.decisionTier = 'NEED_CONFIRM';
          } else if (col.deId == null) {
            col.decisionTier = 'NEED_CONFIRM';
          }
          if (rec?.evidenceTags?.length) {
            col.evidenceTagsJson = rec.evidenceTags;
          }
        }
      }

      // 异常优先：存在存疑字段时默认切到「需确认」队列，0 存疑时展示「全部」
      alignFilter.value = tierCounts.value.needConfirm > 0 ? 'NEED_CONFIRM' : 'ALL';
      if (filteredBusinessCols.value.length) {
        activeColKey.value = filteredBusinessCols.value[0].sourceColName;
      }

      if (isManualTrigger || autoFilled > 0) {
        const modelHint = modelLabel ? `（命中模型：${modelLabel}）` : '';
        if (tierCounts.value.needConfirm === 0) {
          window.$message?.success(`智能成项完成：全部 ${tierCounts.value.total} 个字段已自动落定标准数据项${modelHint}`);
        } else {
          window.$message?.success(
            `智能成项完成：已自动落定 ${tierCounts.value.aligned}/${tierCounts.value.total} 列，仅 ${tierCounts.value.needConfirm} 列存疑待确认${modelHint}`
          );
        }
      }
    }
  } finally {
    recommending.value = false;
  }
}

function confirmCandidate(col: Api.Processing.ProcTaskColumn, cand: Api.Processing.AlignCandidateItem, rankIndex = 0) {
  const rec = getColRecommend(col);
  applyCandidateToColumn(col, cand, rec, 'USER_CONFIRMED');
  const actionType = rankIndex === 0 ? 'ACCEPT_TOP1' : 'ACCEPT_TOPK';
  fireAlignFeedback(col, cand.deId, cand.dqIds || [], actionType);

  const label = cand.itemDisplayName || cand.itemName || cand.deCnName;
  window.$message?.success(`已确认 ${col.sourceColName} → 「${label}」`);

  // 在「需确认」队列中确认完成后，自动把焦点移向下一待确认列
  if (alignFilter.value === 'NEED_CONFIRM' && filteredBusinessCols.value.length > 0) {
    activeColKey.value = filteredBusinessCols.value[0].sourceColName;
  } else if (alignFilter.value === 'NEED_CONFIRM' && filteredBusinessCols.value.length === 0) {
    alignFilter.value = 'ALL';
  }
}

function confirmSoftReviewColumn(col: Api.Processing.ProcTaskColumn) {
  col.decisionTier = 'USER_CONFIRMED';
  if (col.deId != null) {
    fireAlignFeedback(col, col.deId, col.dqIdsJson || [], 'ACCEPT_TOP1');
  }
  window.$message?.success(`已复核确认 ${col.sourceColName}`);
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
    col.decisionTier = 'NEED_CONFIRM';
    window.$message?.warning(
      `新数据元「${deName}」已提交管理员审批（单号 ${orderId}），审批通过后将自动回填解锁。`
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
    col.decisionTier = 'NEED_CONFIRM';
    window.$message?.warning(
      `新限定词「${dqName}」已提交管理员审批（单号 ${orderId}），审批通过后将自动挂载解锁。`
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
  if (!props.task.sourceTableId) return;
  dictRelLoading.value = true;
  try {
    const { data, error } = await fetchDiscoverSourceDictForTable(props.task.sourceTableId, true);
    if (!error && data) {
      tableSourceDictRels.value = data;
      window.$message?.success(
        data.length > 0 ? `已为 ${data.length} 个字段匹配到源字典表` : '暂未在非标码表池发现匹配源字典'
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
    window.$message?.success(`已确认关联源字典「${rel.sourceSetName}」`);
  }
}

async function handleRejectColDictRel(rel: Api.GovernanceStandard.ColSourceDictRelVo) {
  const { error } = await fetchRejectSourceDictRel(rel.relId);
  if (!error) {
    tableSourceDictRels.value = tableSourceDictRels.value.filter(r => String(r.relId) !== String(rel.relId));
    window.$message?.info('已驳回该源字典配对');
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
        window.$message?.info('未找到高匹配代码集，可打开非标转码工作台手工选定');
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
  standardsLoaded.value = true;
  maybeAutoAlignOnEntry();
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
      window.$message?.info('已触发实时数据探查，等待结果回传...');
      const execId = res.data.execId;
      for (let i = 0; i < 15; i++) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        const stRes = await fetchGetProfileExecution(execId);
        const st = stRes.data?.status;
        if (st === 'SUCCESS' || st === 'FAILED' || st === 'CANCELLED') break;
      }
      await loadTableProfileAndDetail();
      window.$message?.success('数据探查结果已刷新');
    }
  } finally {
    profileTriggering.value = false;
  }
}

function maybeAutoAlignOnEntry() {
  const tableIdKey = props.task.sourceTableId ? String(props.task.sourceTableId) : '';
  if (!tableIdKey || !standardsLoaded.value || !businessCols.value.length) return;
  if (lastAutoAlignedTableId.value === tableIdKey || recommending.value) return;

  const hasUnaligned = businessCols.value.some(
    c => c.included !== '0' && c.deId == null && c.stdApprovalStatus !== 'PENDING_APPROVAL'
  );
  lastAutoAlignedTableId.value = tableIdKey;
  if (hasUnaligned) {
    runSmartAutoAlign(false);
  } else {
    alignFilter.value = tierCounts.value.needConfirm > 0 ? 'NEED_CONFIRM' : 'ALL';
  }
}

// 键盘极速裁决快捷键：J/K 切换字段，1/2 一键采纳当前存疑字段的候选 1/2
function handleKeydown(e: KeyboardEvent) {
  if (conflictModalShow.value || sampleModalShow.value || newDeDrawerShow.value || newDqDrawerShow.value) return;
  const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable) {
    return;
  }
  if (e.key === 'j' || e.key === 'J') {
    stepColumn(1);
    return;
  }
  if (e.key === 'k' || e.key === 'K') {
    stepColumn(-1);
    return;
  }
  if (e.key === '1' || e.key === '2') {
    const col = selectedColumn.value;
    if (!col || resolveColTier(col) !== 'NEED_CONFIRM') return;
    const rec = getColRecommend(col);
    const idx = Number(e.key) - 1;
    const cand = rec?.candidates?.[idx];
    if (cand) {
      e.preventDefault();
      confirmCandidate(col, cand, idx);
    }
  }
}

function renderTierPill(col: Api.Processing.ProcTaskColumn) {
  const tier = resolveColTier(col);
  const rec = getColRecommend(col);
  if (rec?.evidenceConcordance === 'CONFLICT' && tier === 'NEED_CONFIRM') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
        <span class="h-1.5 w-1.5 rounded-full bg-rose-500" />
        冲突待核
      </span>
    );
  }
  if (tier === 'NEED_CONFIRM') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
        <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
        需确认
      </span>
    );
  }
  if (tier === 'SOFT_REVIEW') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
        <span class="h-1.5 w-1.5 rounded-full bg-sky-500" />
        弱复核
      </span>
    );
  }
  if (tier === 'USER_CONFIRMED') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        已确认
      </span>
    );
  }
  return (
    <span class="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-emerald-50/90 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
      <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      自动落定
    </span>
  );
}

const overviewColumns = computed<DataTableColumns<Api.Processing.ProcTaskColumn>>(() => [
  {
    title: '入标',
    key: 'included',
    width: 52,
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
            default: () => (row.included !== '0' ? '参与标准化（取消可剔除）' : '已剔除，不入目标表')
          }}
        </NTooltip>
      </div>
    )
  },
  {
    title: '源字段',
    key: 'sourceColName',
    width: 185,
    render: row => {
      const excluded = row.included === '0';
      const prof = getColProfile(row);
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
            {prof?.dataDate && (
              <span class="shrink-0 text-[10px] text-slate-400 font-mono tabular-nums">
                空{prof.nullRate ?? 0}%
              </span>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '标准数据项（限定词 + 数据元）',
    key: 'dataItem',
    minWidth: 340,
    render: row => {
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
              default: () => `审批单号 ${row.pendingDeOrderId || ''} 待管理员终审，通过后自动解锁`
            }}
          </NTooltip>
        );
      }

      const rec = getColRecommend(row);
      const tier = resolveColTier(row);
      const topCands = rec?.candidates?.slice(0, 2) || [];

      // 已落定（自动落定 / 弱复核 / 已确认）直接展示标准数据项结构：[限定词] + 数据元 + 标识符
      if (row.deId != null && tier !== 'NEED_CONFIRM') {
        const deInfo = resolveDeDisplay(row);
        const dqs = row.dqNamesJson || [];
        const ident = formatItemIdentForCol(row);
        return (
          <div class="min-w-0 flex flex-col gap-1 overflow-hidden py-0.5">
            <div class="min-w-0 flex flex-wrap items-center gap-1.5">
              {renderTierPill(row)}
              {dqs.map(dq => (
                <span
                  key={dq}
                  class="max-w-[96px] truncate rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700 font-medium dark:bg-indigo-950/60 dark:text-indigo-300"
                  title={dq}
                >
                  {dq}
                </span>
              ))}
              {dqs.length > 0 && <span class="text-[11px] text-slate-400">+</span>}
              <span class="truncate text-xs text-slate-900 font-semibold dark:text-neutral-100" title={deInfo.cnName}>
                {deInfo.cnName}
              </span>
              {ident && (
                <span class="shrink-0 rounded bg-slate-100/90 px-1.5 py-0.5 text-[10.5px] text-slate-500 font-mono dark:bg-neutral-800 dark:text-neutral-400">
                  {ident}
                </span>
              )}
              {tier === 'SOFT_REVIEW' && (
                <span onClick={e => e.stopPropagation()}>
                  <NButton size="tiny" quaternary type="primary" onClick={() => confirmSoftReviewColumn(row)}>
                    无误
                  </NButton>
                </span>
              )}
            </div>
          </div>
        );
      }

      // 异常存疑（Tier 3）：内联展示冲突提示 + Top-2 复合数据项一键拍板按钮
      return (
        <div class="min-w-0 flex flex-col gap-1.5 overflow-hidden py-0.5" onClick={e => e.stopPropagation()}>
          <div class="flex flex-wrap items-center gap-1.5">
            {renderTierPill(row)}
            {rec?.conflictAlert ? (
              <span class="truncate text-[11px] text-rose-600 font-medium dark:text-rose-400" title={rec.conflictAlert}>
                {rec.conflictAlert}
              </span>
            ) : (
              <span class="text-[11px] text-slate-500 dark:text-neutral-400">
                {topCands.length ? '点选下列候选项（或按数字键 1 / 2 极速确认）' : '请点击行配置标准数据项'}
              </span>
            )}
          </div>
          {topCands.length > 0 && (
            <div class="flex flex-wrap items-center gap-1.5">
              {topCands.map((cand, idx) => (
                <button
                  key={`${cand.deId}_${(cand.dqIds || []).join(',')}`}
                  type="button"
                  class="inline-flex max-w-[260px] cursor-pointer items-center gap-1 rounded-md border border-slate-200/90 bg-white px-2 py-1 text-xs text-slate-800 transition-colors hover:border-primary hover:bg-primary/5 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-primary"
                  title={`${cand.itemName || cand.deCnName} (${cand.itemIdent || cand.deIdentifier}) · ${cand.matchReason}`}
                  onClick={() => confirmCandidate(row, cand, idx)}
                >
                  <span class="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500 font-mono dark:bg-neutral-800 dark:text-neutral-400">
                    {idx + 1}
                  </span>
                  {(cand.dqNames || []).length > 0 && (
                    <span class="shrink-0 text-[11px] text-indigo-600 font-medium dark:text-indigo-300">
                      [{cand.dqNames.join('·')}]
                    </span>
                  )}
                  <span class="truncate font-medium">{cand.deCnName}</span>
                  <span class="shrink-0 text-[10.5px] text-slate-400 font-mono tabular-nums">
                    {Math.round(cand.confidenceScore)}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
  },
  {
    title: '判定依据',
    key: 'evidence',
    width: 245,
    render: row => {
      if (row.included === '0') {
        return <span class="text-xs text-slate-300 dark:text-neutral-700">—</span>;
      }
      const rec = getColRecommend(row);
      const tags = (rec?.evidenceTags?.length ? rec.evidenceTags : row.evidenceTagsJson) || [];
      if (!tags.length && !rec?.conflictAlert) {
        return (
          <span class="truncate text-[11px] text-slate-400 dark:text-neutral-500" title={row.alignReason || undefined}>
            {row.alignReason || '—'}
          </span>
        );
      }
      return <AlignEvidenceCapsules tags={tags} conflictAlert={rec?.conflictAlert || ''} maxVisible={2} />;
    }
  },
  {
    title: '代码集与清洗',
    key: 'codeAndClean',
    width: 195,
    render: row => {
      if (row.included === '0') {
        return <span class="text-xs text-slate-300 dark:text-neutral-700">—</span>;
      }
      const ruleCnt = (row.cleanRulesJson || []).length;
      const suggestCnt = getColRecommend(row)?.cleaningSuggestions?.length || 0;
      const csLabel = row.codeSetId ? resolveCodeSetDisplay(row) : '';
      const dictRel = row.sourceColumnId ? sourceDictRelByColId.value[String(row.sourceColumnId)] : null;
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5">
          {row.codeSetId && (
            <span class="truncate text-xs text-slate-700 font-medium dark:text-neutral-200" title={csLabel}>
              {csLabel}
            </span>
          )}
          {dictRel && (
            <span class="truncate text-[10.5px] text-sky-600 dark:text-sky-400" title={dictRel.matchReason}>
              源字典：{dictRel.sourceSetName}
            </span>
          )}
          <div class="flex items-center gap-2 text-[11px]">
            <span class={ruleCnt > 0 ? 'text-primary font-medium' : 'text-slate-400 dark:text-neutral-500'}>
              清洗 {ruleCnt} 步
            </span>
            {suggestCnt > 0 && ruleCnt === 0 && (
              <span class="text-amber-600 font-medium dark:text-amber-400">建议 +{suggestCnt}</span>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 78,
    fixed: 'right',
    align: 'right',
    render: row => (
      <div onClick={e => e.stopPropagation()}>
        <NButton size="tiny" secondary onClick={() => openColumnDrawer(row)}>
          调整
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
      maybeAutoAlignOnEntry();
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
    maybeAutoAlignOnEntry();
  },
  { immediate: true }
);

onMounted(() => {
  loadApprovedStandards();
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div class="flex flex-col gap-3.5">
    <section
      class="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <!-- 极简主工具栏：左侧自动成项进度与推断模型 · 右侧克制命令组 -->
      <header
        class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">智能标准成项</span>

          <div
            class="flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/80 px-2.5 py-0.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <span class="text-slate-500 dark:text-neutral-400">已自动成项</span>
            <span
              class="font-semibold font-mono tabular-nums"
              :class="
                tierCounts.total > 0 && tierCounts.aligned === tierCounts.total
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-neutral-100'
              "
            >
              {{ tierCounts.aligned }}/{{ tierCounts.total }}
            </span>
            <div class="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200 dark:bg-neutral-800">
              <div
                class="h-full rounded-full transition-all duration-300"
                :class="tierCounts.rate === 100 ? 'bg-emerald-500' : 'bg-primary'"
                :style="{ width: `${tierCounts.rate}%` }"
              />
            </div>
            <span class="text-[11px] text-slate-400 font-mono tabular-nums">{{ tierCounts.rate }}%</span>
          </div>

          <span
            v-if="tierCounts.needConfirm > 0"
            class="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] text-amber-700 font-medium dark:bg-amber-950/60 dark:text-amber-300"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
            仅 {{ tierCounts.needConfirm }} 项存疑需确认
          </span>
          <span
            v-else-if="tierCounts.total > 0"
            class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] text-emerald-700 font-medium dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            全部自动成项
          </span>

          <span
            v-if="inferredModelName"
            class="hidden items-center gap-1 rounded-full bg-indigo-50/80 px-2.5 py-0.5 text-[11px] text-indigo-700 font-medium sm:inline-flex dark:bg-indigo-950/50 dark:text-indigo-300"
          >
            模型：{{ inferredModelName }}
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
          <div class="mx-0.5 h-4 w-px bg-slate-200 dark:bg-neutral-700" />
          <NButton size="small" type="primary" :loading="recommending" @click="runSmartAutoAlign(true)">
            <template #icon>
              <icon-carbon-flash />
            </template>
            重新智能成项
          </NButton>
        </div>
      </header>

      <!-- 异常优先四态队列切换栏 -->
      <div
        class="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/45 px-4 py-2 dark:border-neutral-800/80 dark:bg-neutral-900/35"
      >
        <NRadioGroup v-model:value="alignFilter" size="small">
          <NRadioButton value="NEED_CONFIRM">需确认 {{ tierCounts.needConfirm }}</NRadioButton>
          <NRadioButton value="SOFT_REVIEW">弱复核已落定 {{ tierCounts.softReview }}</NRadioButton>
          <NRadioButton value="AUTO_DECIDED">自动落定 {{ tierCounts.autoDecided }}</NRadioButton>
          <NRadioButton value="ALL">全部 {{ businessCols.length }}</NRadioButton>
        </NRadioGroup>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span
            v-if="tierCounts.total > 0 && tierCounts.aligned === tierCounts.total && tierCounts.pending === 0"
            class="inline-flex items-center gap-1.5 text-emerald-600 font-medium dark:text-emerald-400"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            全字段已落定标准数据项，可直接进入建标准表
          </span>
          <span v-else class="text-slate-400 dark:text-neutral-500">
            快捷键 J/K 切换字段 · 1/2 极速确认存疑候选 · 点击行可细调限定词与清洗链
          </span>
          <span
            v-if="tierCounts.excluded > 0"
            class="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-500 tabular-nums dark:bg-neutral-800 dark:text-neutral-400"
          >
            已剔除 {{ tierCounts.excluded }} 列
          </span>
        </div>
      </div>

      <!-- 待审批阻断提醒 -->
      <div
        v-if="tierCounts.pending > 0"
        class="flex items-center gap-2 border-b border-amber-200/70 bg-amber-50/60 px-4 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/25 dark:text-amber-300"
      >
        <icon-carbon-warning-alt class="shrink-0 text-14px" />
        <span>
          当前有
          <strong>{{ tierCounts.pending }}</strong>
          个字段关联了待审批的新数据元或限定词，可先暂存草稿；审批通过后自动回填解锁。
        </span>
      </div>

      <!-- 异常优先全宽成项总览表 -->
      <NSpin :show="profileLoading || recommending">
        <NDataTable
          :columns="overviewColumns"
          :data="filteredBusinessCols"
          :row-key="row => row.sourceColName"
          :bordered="false"
          :scroll-x="1100"
          :max-height="600"
          size="small"
          class="align-overview-table"
          :row-props="
            row => ({
              style: 'cursor: pointer;',
              class: [
                row.sourceColName === activeColKey ? 'align-active-row' : '',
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

    <!-- 右侧单字段精细组装与探查抽屉 -->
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
          <!-- 分区 1：复合标准数据项组合器（0~2 限定词 + 1 数据元） -->
          <AlignDataitemComposer
            :de-id="selectedColumn.deId ?? null"
            :dq-ids="selectedColumn.dqIdsJson || []"
            :dq-names="selectedColumn.dqNamesJson || []"
            :de-name="resolveDeDisplay(selectedColumn).cnName"
            :item-ident="formatItemIdentForCol(selectedColumn)"
            :target-col-name="selectedColumn.targetColName"
            :target-data-type="selectedColumn.targetDataType"
            :pending-approval="selectedColumn.stdApprovalStatus === 'PENDING_APPROVAL'"
            :pending-de-name="selectedColumn.pendingDeName"
            :pending-de-order-id="selectedColumn.pendingDeOrderId ?? null"
            :de-options="deOptions"
            :dq-options="dqOptions"
            @update:de-id="val => handleSelectDe(selectedColumn!, val)"
            @update:dq-ids="val => handleSelectDqs(selectedColumn!, val)"
            @request-new-de="openNewDeDrawer(selectedColumn)"
            @request-new-dq="openNewDqDrawer(selectedColumn)"
          />

          <!-- 分区 2：智能候选对照（支持一键切换备选数据项） -->
          <div
            v-if="selectedColRecommend?.candidates?.length && selectedColumn.stdApprovalStatus !== 'PENDING_APPROVAL'"
            class="rounded-xl border border-slate-200/80 bg-slate-50/55 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/45"
          >
            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs text-slate-700 font-semibold dark:text-neutral-200">
                引擎候选标准数据项（点选即确认并回流学习）
              </span>
              <span
                v-if="selectedColRecommend.consensusSummary"
                class="text-[11px] text-emerald-600 dark:text-emerald-400"
              >
                {{ selectedColRecommend.consensusSummary }}
              </span>
            </div>
            <div
              v-if="selectedColRecommend.conflictAlert"
              class="mb-2.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-300"
            >
              {{ selectedColRecommend.conflictAlert }}
            </div>
            <div class="grid grid-cols-1 gap-2">
              <button
                v-for="(cand, idx) in selectedColRecommend.candidates.slice(0, 3)"
                :key="`${cand.deId}_${(cand.dqIds || []).join(',')}`"
                type="button"
                class="w-full flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors"
                :class="
                  String(selectedColumn.deId) === String(cand.deId) && sameIdList(selectedColumn.dqIdsJson, cand.dqIds)
                    ? 'border-emerald-400/90 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/30'
                    : 'border-slate-200/90 bg-white hover:border-primary/50 dark:border-neutral-800 dark:bg-neutral-950'
                "
                @click="confirmCandidate(selectedColumn, cand, idx)"
              >
                <div class="min-w-0 flex flex-col gap-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span
                      v-for="dq in cand.dqNames || []"
                      :key="dq"
                      class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10.5px] text-indigo-700 font-medium dark:bg-indigo-950/60 dark:text-indigo-300"
                    >
                      {{ dq }}
                    </span>
                    <span class="text-xs text-slate-900 font-semibold dark:text-neutral-100">
                      {{ cand.deCnName }}
                    </span>
                    <span class="text-[11px] text-slate-400 font-mono">
                      {{ cand.itemIdent || cand.deIdentifier }}
                    </span>
                  </div>
                  <AlignEvidenceCapsules :tags="cand.evidenceTags || []" :max-visible="3" />
                  <span class="text-[11px] text-slate-500 dark:text-neutral-400">{{ cand.matchReason }}</span>
                </div>
                <span
                  class="shrink-0 rounded-md px-2 py-0.5 text-xs font-mono font-semibold tabular-nums"
                  :class="
                    cand.confidenceScore >= 88
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300'
                  "
                >
                  {{ Math.round(cand.confidenceScore) }}%
                </span>
              </button>
            </div>
          </div>

          <!-- 分区 3：标准代码集、源字典与清洗规则链 -->
          <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3">
            <div
              v-if="selectedColDictRel"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50/55 px-3 py-2 text-xs dark:border-sky-800/70 dark:bg-sky-950/25"
            >
              <div class="min-w-0 flex flex-col gap-0.5">
                <span class="font-medium text-sky-900 dark:text-sky-200">
                  客户源字典：{{ selectedColDictRel.sourceSetName }}
                </span>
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
                    placeholder="选定标准代码集或点右侧反推"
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
                    反推代码集
                  </NButton>
                  <NButton size="small" secondary @click="openCodeMapWorkbench(selectedColumn)">非标转码</NButton>
                  <NButton size="small" quaternary :loading="dictRelLoading" @click="handleDiscoverTableSourceDicts">
                    配对源字典
                  </NButton>
                </div>

                <div
                  v-if="colDiscoverResult?.candidates?.length"
                  class="rounded-lg border border-sky-200/80 bg-sky-50/45 p-2.5 dark:border-sky-800/60 dark:bg-sky-950/20"
                >
                  <div class="mb-1.5 flex items-center justify-between text-[11px] text-sky-900 dark:text-sky-200">
                    <span class="font-semibold">全量代码集反推 Top-{{ colDiscoverResult.candidates.length }}</span>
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
                        添加
                      </NButton>
                    </div>
                  </div>
                </div>
              </div>
            </NFormItem>
          </NForm>

          <!-- 分区 4：完整数据探查画像 -->
          <div class="border-t border-slate-100 pt-3.5 dark:border-neutral-800/80">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs text-slate-700 font-semibold dark:text-neutral-200">数据探查画像</span>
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

    <!-- 源表动态脱敏样例 -->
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

    <!-- 码值映射工作台抽屉 -->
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

    <!-- 标准数据元 / 限定词新建申请抽屉 -->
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
  background-color: transparent;
}

:deep(.align-overview-table .n-data-table-td) {
  overflow: hidden;
  vertical-align: middle;
  padding-top: 9px;
  padding-bottom: 9px;
}

:deep(.align-overview-table .align-active-row td) {
  background-color: rgba(14, 66, 210, 0.045);
}

:deep(.align-overview-table .align-excluded-row td) {
  opacity: 0.62;
}
</style>
