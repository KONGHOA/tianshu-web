<script setup lang="tsx">
import { computed, onMounted, ref, watch } from 'vue';
import { NButton, NCheckbox, NSpace, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchCheckProcAlignConflict,
  fetchListApprovedDataElements,
  fetchListApprovedQualifiers,
  fetchRecommendProcAlign
} from '@/service/api/processing';
import { fetchStdCodeSets } from '@/service/api/governance';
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

// 码值映射工作台抽屉（复用 Usagi 三桶）
const codeMapDrawerShow = ref(false);
const codeMapDefaultCodeSetId = ref<CommonType.IdType | null>(null);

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
  configDrawerShow.value = true;
}

function stepColumn(delta: number) {
  const list = filteredBusinessCols.value;
  if (!list.length) return;
  const cur = selectedColIndex.value;
  const next = cur < 0 ? 0 : Math.min(list.length - 1, Math.max(0, cur + delta));
  activeColKey.value = list[next].sourceColName;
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
    window.$message?.info('当前没有未对标且置信度 ≥85% 的推荐项，请先点击「一键智能语义对标」');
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
  codeMapDefaultCodeSetId.value = col.codeSetId ?? null;
  codeMapDrawerShow.value = true;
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

// 100% 全宽清爽总览表：仅直接呈现高价值指标、对标结果与快捷采纳，全部编辑表单收拢至右侧抽屉
const overviewColumns = computed<DataTableColumns<Api.Processing.ProcTaskColumn>>(() => [
  {
    title: '入标',
    key: 'included',
    width: 58,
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
    width: 165,
    render: row => {
      const rec = recommendMap.value[row.sourceColName.toLowerCase()];
      const excluded = row.included === '0';
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5">
          <div class="flex min-w-0 items-center gap-1.5">
            <span
              class={
                excluded
                  ? 'truncate font-mono text-xs text-slate-400 line-through'
                  : 'truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-100'
              }
              title={row.sourceColName}
            >
              {row.sourceColName}
            </span>
            <span class="shrink-0 rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/10 dark:text-slate-400">
              {row.sourceDataType || '-'}
            </span>
          </div>
          <div class="flex min-w-0 items-center gap-1.5">
            {row.sourceColComment ? (
              <span class="truncate text-[11px] text-slate-500" title={row.sourceColComment}>
                {row.sourceColComment}
              </span>
            ) : (
              <span class="text-[11px] text-slate-300">—</span>
            )}
            {!excluded && rec?.consensusSummary && (
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <NTag size="tiny" type="success" bordered={false} class="shrink-0">
                      共识
                    </NTag>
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
    title: '探查指标（空值 / 唯一值）',
    key: 'profileSummary',
    width: 195,
    render: row => {
      const prof = getColProfile(row);
      if (!prof || !prof.dataDate) {
        return <span class="text-xs text-slate-400">暂未探查</span>;
      }
      const nullHigh = (prof.nullRate ?? 0) > 10;
      const blankHigh = (prof.blankRate ?? 0) > 0;
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5 font-mono text-[11.5px] tabular-nums">
          <div class="flex items-center gap-1.5 whitespace-nowrap">
            <span class="text-slate-400">空值</span>
            <span class={nullHigh ? 'font-semibold text-rose-600' : 'text-slate-700 dark:text-slate-200'}>
              {prof.nullRate ?? 0}%
            </span>
            {blankHigh && (
              <span class="rounded bg-rose-50 px-1 py-0.5 text-[10px] text-rose-600 dark:bg-rose-950/40">
                空串 {prof.blankRate}%
              </span>
            )}
          </div>
          <div class="flex items-center gap-1.5 whitespace-nowrap">
            <span class="text-slate-400">唯一</span>
            <span class="font-semibold text-primary">{prof.distinctRate ?? 0}%</span>
            <span class="text-[11px] text-slate-400">({Number(prof.distinctCount ?? 0).toLocaleString('zh-CN')})</span>
          </div>
        </div>
      );
    }
  },
  {
    title: '标准数据元与智能推荐',
    key: 'deSummary',
    minWidth: 220,
    render: row => {
      const rec = recommendMap.value[row.sourceColName.toLowerCase()];
      const top = rec?.candidates?.[0];
      const moreCnt = Math.max(0, (rec?.candidates?.length || 0) - 1);

      if (row.included === '0') {
        return (
          <NTag size="small" bordered={false}>
            已剔除（不落标准表）
          </NTag>
        );
      }

      if (row.stdApprovalStatus === 'PENDING_APPROVAL') {
        return (
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <NTag size="small" type="warning" bordered={false} class="max-w-full">
                  <span class="block max-w-[190px] truncate">⏳ 审批中：{row.pendingDeName || '新标准申请'}</span>
                </NTag>
              ),
              default: () => `审批单号 ${row.pendingDeOrderId || ''} 待管理员终审，通过后自动回填解锁`
            }}
          </NTooltip>
        );
      }

      if (row.stdApprovalStatus === 'RETURNED' || row.stdApprovalStatus === 'REJECTED') {
        return (
          <NTag size="small" type="error" bordered={false} class="max-w-full">
            <span class="block max-w-[190px] truncate">已退回：{row.pendingRejectReason || '请重新配置'}</span>
          </NTag>
        );
      }

      if (row.deId != null) {
        const deInfo = resolveDeDisplay(row);
        return (
          <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5">
            <div class="flex min-w-0 items-center gap-1.5">
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              <span class="truncate text-xs font-semibold text-slate-800 dark:text-slate-100" title={deInfo.cnName}>
                {deInfo.cnName}
              </span>
            </div>
            {deInfo.internalId && (
              <span class="truncate pl-3 font-mono text-[11px] text-slate-400">{deInfo.internalId}</span>
            )}
          </div>
        );
      }

      if (top) {
        return (
          <div class="min-w-0 flex flex-wrap items-center gap-1.5 overflow-hidden py-0.5" onClick={e => e.stopPropagation()}>
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <NTag size="small" bordered={false} type={top.confidenceScore >= 85 ? 'info' : 'default'}>
                    <span class="block max-w-[155px] truncate">
                      推荐：{top.deCnName} {Math.round(top.confidenceScore)}%
                    </span>
                  </NTag>
                ),
                default: () =>
                  `${top.matchReason}${top.priorConfirmCount ? ` · 历史确认 ${top.priorConfirmCount} 次` : ''}`
              }}
            </NTooltip>
            <NButton size="tiny" type="primary" secondary onClick={() => adoptCandidate(row, top)}>
              采纳
            </NButton>
            {moreCnt > 0 && <span class="text-[11px] text-slate-400">+{moreCnt}</span>}
          </div>
        );
      }

      return <span class="text-xs text-slate-400">待对标</span>;
    }
  },
  {
    title: '限定词',
    key: 'dqSummary',
    width: 115,
    render: row => {
      const names = row.dqNamesJson || [];
      if (row.included === '0' || !names.length) {
        return <span class="text-xs text-slate-300">—</span>;
      }
      return (
        <div class="min-w-0 flex flex-wrap gap-1 overflow-hidden py-0.5">
          {names.map(dq => (
            <NTag key={dq} size="tiny" bordered={false} type="info" class="max-w-full">
              <span class="block max-w-[92px] truncate" title={dq}>
                {dq}
              </span>
            </NTag>
          ))}
        </div>
      );
    }
  },
  {
    title: '代码集与清洗规则',
    key: 'codeAndClean',
    width: 215,
    render: row => {
      if (row.included === '0') {
        return <span class="text-xs text-slate-300">—</span>;
      }
      const ruleCnt = (row.cleanRulesJson || []).length;
      const suggestCnt = recommendMap.value[row.sourceColName.toLowerCase()]?.cleaningSuggestions?.length || 0;
      const csLabel = row.codeSetId ? resolveCodeSetDisplay(row) : '';
      return (
        <div class="min-w-0 flex flex-col gap-1 overflow-hidden py-0.5">
          {row.codeSetId && (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <NTag size="tiny" type="info" bordered={false} class="max-w-full self-start">
                    <span class="block max-w-[180px] truncate">{csLabel}</span>
                  </NTag>
                ),
                default: () => csLabel
              }}
            </NTooltip>
          )}
          <div class="flex flex-wrap items-center gap-1.5">
            <NTag size="tiny" bordered={false} type={ruleCnt > 0 ? 'primary' : 'default'}>
              清洗 {ruleCnt} 步
            </NTag>
            {suggestCnt > 0 && ruleCnt === 0 && (
              <NTag size="tiny" bordered={false} type="warning">
                建议 +{suggestCnt}
              </NTag>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '数据项',
    key: 'targetColName',
    width: 190,
    render: row => {
      if (row.included === '0') {
        return <span class="text-xs text-slate-300">—</span>;
      }
      const aligned = row.deId != null && row.stdApprovalStatus === 'APPROVED';
      const subText = row.targetColComment ? `${row.targetColComment} · ${row.targetDataType}` : row.targetDataType;
      return (
        <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden py-0.5 text-xs">
          <span
            class={
              aligned
                ? 'truncate font-mono font-semibold text-emerald-700 dark:text-emerald-400'
                : 'truncate font-mono text-slate-600 dark:text-slate-300'
            }
            title={row.targetColName}
          >
            {row.targetColName}
          </span>
          <span class="truncate font-mono text-[10.5px] text-slate-400" title={subText}>
            {subText}
          </span>
        </div>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 96,
    fixed: 'right',
    align: 'center',
    render: row => (
      <div onClick={e => e.stopPropagation()}>
        <NButton size="tiny" type="primary" quaternary onClick={() => openColumnDrawer(row)}>
          配置 / 详情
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
    <!-- 顶部统一智能工作栏 -->
    <NCard size="small" :bordered="true" class="rounded-xl">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <NSpace align="center" :size="8">
          <NButton size="small" type="primary" :loading="recommending" @click="runSemanticRecommend">
            一键智能语义对标
          </NButton>
          <NButton size="small" type="success" secondary @click="batchAdoptHighConfidence">
            一键采纳高置信项 (≥85%)
          </NButton>
          <NDivider vertical />
          <NButton size="small" secondary :loading="profileTriggering" @click="triggerLiveProfile">
            立即实时探查
          </NButton>
          <NButton size="small" quaternary type="primary" @click="sampleModalShow = true">查看源表脱敏样例</NButton>
        </NSpace>

        <div class="flex flex-wrap items-center gap-3">
          <NRadioGroup v-model:value="alignFilter" size="small">
            <NRadioButton value="ALL">全部 ({{ businessCols.length }})</NRadioButton>
            <NRadioButton value="UNALIGNED">
              未对标 ({{ Math.max(0, alignedStats.total - alignedStats.aligned) }})
            </NRadioButton>
            <NRadioButton value="ALIGNED">已对标 ({{ alignedStats.aligned }})</NRadioButton>
            <NRadioButton value="ATTENTION">需关注 ({{ attentionCount }})</NRadioButton>
          </NRadioGroup>

          <div
            class="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1 dark:border-neutral-800 dark:bg-neutral-900/50"
          >
            <span class="text-xs font-medium text-slate-600 dark:text-slate-300">
              对标进度
              <span class="font-mono font-semibold text-primary">
                {{ alignedStats.aligned }}/{{ alignedStats.total }}
              </span>
            </span>
            <div class="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div
                class="h-full rounded-full bg-emerald-500 transition-all duration-300"
                :style="{ width: `${alignedStats.rate}%` }"
              />
            </div>
            <span class="font-mono text-[11px] text-slate-500 tabular-nums">{{ alignedStats.rate }}%</span>
          </div>

          <NTag v-if="alignedStats.pending > 0" size="small" type="warning" :bordered="false">
            ⏳ {{ alignedStats.pending }} 项待审批
          </NTag>
        </div>
      </div>

      <NAlert v-if="alignedStats.pending > 0" type="warning" :bordered="false" class="mt-2.5 rounded-lg text-xs">
        当前有
        <strong>{{ alignedStats.pending }}</strong>
        个字段关联了尚未审批通过的新增数据元或限定词。您可以安全保存任务草稿；在管理员完成标准审批前，系统将锁定后续物理建表与正式发布，审批通过后会自动回填解锁。
      </NAlert>
      <div
        v-else-if="alignedStats.total === 0 || alignedStats.aligned < alignedStats.total"
        class="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-1.5 text-xs text-slate-600 dark:border-blue-900/40 dark:bg-blue-950/25 dark:text-slate-300"
      >
        <span>
          <strong class="text-primary">全字段标准化门禁：</strong>
          所有勾选「入标」的字段须 100% 完成数据元对标后才可进入第 3
          步建表与发布（无需落表的冗余字段可取消左侧勾选剔除，随时支持「暂存草稿」）。
        </span>
        <span v-if="alignedStats.excluded > 0" class="shrink-0 text-[11px] text-slate-400">
          已剔除 {{ alignedStats.excluded }} 列
        </span>
      </div>
    </NCard>

    <!-- 100% 全宽清爽总览表：直接透出核心探查指标 + 对标状态 + 快捷采纳 -->
    <NCard size="small" title="字段对标与质量概览" :bordered="true" class="rounded-xl">
      <template #header-extra>
        <span class="text-xs text-slate-400">
          点击任意字段行或右侧「配置 / 详情」打开配置与深度探查抽屉 · 高置信推荐支持行内一键采纳
        </span>
      </template>

      <NSpin :show="profileLoading">
        <NDataTable
          :columns="overviewColumns"
          :data="filteredBusinessCols"
          :row-key="row => row.sourceColName"
          :scroll-x="1260"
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
    </NCard>

    <!-- 右侧滑出式：单字段完整配置 + 深度探查画像抽屉（支持上一列 / 下一列连续核对） -->
    <NDrawer v-model:show="configDrawerShow" :width="640" placement="right">
      <NDrawerContent v-if="selectedColumn" closable>
        <template #header>
          <div class="flex w-full items-center justify-between gap-3 pr-4">
            <div class="flex min-w-0 items-center gap-2">
              <span class="font-mono text-sm font-semibold text-slate-800 dark:text-slate-100">
                {{ selectedColumn.sourceColName }}
              </span>
              <NTag size="tiny" :bordered="false" type="info">{{ selectedColumn.sourceDataType }}</NTag>
              <span v-if="selectedColumn.sourceColComment" class="truncate text-xs text-slate-400">
                {{ selectedColumn.sourceColComment }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <span class="mr-1 font-mono text-xs text-slate-400">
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
          <!-- 分区 1：AI Top-3 推荐候选卡片 -->
          <div
            v-if="selectedColRecommend?.candidates?.length && selectedColumn.stdApprovalStatus !== 'PENDING_APPROVAL'"
            class="rounded-lg border border-blue-100 bg-blue-50/40 p-3 dark:border-blue-900/40 dark:bg-blue-950/20"
          >
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                智能语义 Top-3 推荐（点选即采纳）
              </span>
              <span v-if="selectedColRecommend.consensusSummary" class="text-[11px] text-emerald-600">
                {{ selectedColRecommend.consensusSummary }}
              </span>
            </div>
            <div class="grid grid-cols-1 gap-2">
              <div
                v-for="cand in selectedColRecommend.candidates.slice(0, 3)"
                :key="String(cand.deId)"
                class="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 transition-colors"
                :class="
                  String(selectedColumn.deId) === String(cand.deId)
                    ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/30'
                    : 'border-slate-200/80 bg-white hover:border-primary/50 dark:border-neutral-800 dark:bg-neutral-900/70'
                "
                @click="adoptCandidate(selectedColumn, cand)"
              >
                <div class="flex min-w-0 flex-col gap-0.5">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {{ String(selectedColumn.deId) === String(cand.deId) ? '✓ ' : '' }}{{ cand.deCnName }}
                    </span>
                    <span v-if="cand.deInternalId" class="font-mono text-[11px] text-slate-400">
                      {{ cand.deInternalId }}
                    </span>
                  </div>
                  <span class="truncate text-[11px] text-slate-500">{{ cand.matchReason }}</span>
                </div>
                <NTag size="small" :bordered="false" :type="cand.confidenceScore >= 85 ? 'success' : 'default'">
                  {{ Math.round(cand.confidenceScore) }}%
                </NTag>
              </div>
            </div>
          </div>

          <!-- 分区 2：标准对标、代码集与清洗配置表单 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="mb-3 flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">标准化对标与规则绑定</span>
              <div class="flex items-center gap-2">
                <NButton size="tiny" quaternary type="primary" @click="openNewDeDrawer(selectedColumn)">
                  + 申请新数据元
                </NButton>
                <NButton size="tiny" quaternary type="primary" @click="openNewDqDrawer(selectedColumn)">
                  + 申请新限定词
                </NButton>
              </div>
            </div>

            <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3">
              <NFormItem label="标准数据元（仅已审批生效）">
                <div v-if="selectedColumn.stdApprovalStatus === 'PENDING_APPROVAL'" class="w-full">
                  <NAlert type="warning" :bordered="false" class="rounded-lg text-xs">
                    ⏳ 已提交新数据元「{{ selectedColumn.pendingDeName || '新标准申请' }}」待管理员审批（单号
                    {{ selectedColumn.pendingDeOrderId || '-' }}），审批通过后将自动回填解锁。
                  </NAlert>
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

              <NFormItem label="标准代码集与码值映射">
                <div class="flex w-full items-center gap-2">
                  <NSelect
                    filterable
                    clearable
                    :value="selectedColumn.codeSetId ?? null"
                    :options="codeSetOptions"
                    placeholder="可选，绑定后自动生成转码校验逻辑"
                    class="flex-1"
                    @update:value="val => handleSelectCodeSet(selectedColumn!, val)"
                  />
                  <NButton
                    v-if="selectedColumn.codeSetId"
                    size="small"
                    secondary
                    type="info"
                    @click="openCodeMapWorkbench(selectedColumn)"
                  >
                    码值映射对照
                  </NButton>
                </div>
              </NFormItem>

              <NFormItem label="字段清洗规则链">
                <div class="flex w-full flex-col gap-2">
                  <div
                    class="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900/70"
                  >
                    <div class="flex flex-wrap gap-1">
                      <template v-if="(selectedColumn.cleanRulesJson || []).length">
                        <NTag
                          v-for="(r, idx) in selectedColumn.cleanRulesJson"
                          :key="`${idx}_${r.ruleCode}`"
                          size="tiny"
                          type="primary"
                          :bordered="false"
                        >
                          {{ idx + 1 }}. {{ r.ruleName || r.ruleCode }}
                        </NTag>
                      </template>
                      <span v-else class="text-xs text-slate-400">暂未配置清洗规则</span>
                    </div>
                    <NButton size="tiny" type="primary" secondary @click="openRuleDrawer(selectedColumn)">
                      配置规则链
                    </NButton>
                  </div>

                  <!-- 探查驱动清洗建议 -->
                  <div
                    v-if="selectedColRecommend?.cleaningSuggestions?.length"
                    class="rounded-md border border-amber-200/80 bg-amber-50/40 p-2.5 dark:border-amber-900/40 dark:bg-amber-950/20"
                  >
                    <div class="mb-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      探查驱动清洗建议（一键采纳）
                    </div>
                    <div class="flex flex-col gap-1.5">
                      <div
                        v-for="s in selectedColRecommend.cleaningSuggestions"
                        :key="s.ruleCode"
                        class="flex items-center justify-between gap-2 rounded bg-white/90 px-2.5 py-1.5 text-xs dark:bg-neutral-900/80"
                      >
                        <div class="flex min-w-0 flex-col">
                          <span class="font-medium text-slate-700 dark:text-slate-200">{{ s.ruleName }}</span>
                          <span class="text-[11px] text-slate-400">{{ s.reason }}</span>
                        </div>
                        <NButton size="tiny" type="primary" secondary @click="addCleaningSuggestionToSelected(s)">
                          一键采纳
                        </NButton>
                      </div>
                    </div>
                  </div>
                </div>
              </NFormItem>

              <!-- 数据项实时派生结果 -->
              <div
                class="flex items-center justify-between rounded-md border border-emerald-200/70 bg-emerald-50/50 px-3 py-2 text-xs dark:border-emerald-900/40 dark:bg-emerald-950/25"
              >
                <div class="flex items-center gap-2">
                  <span class="text-slate-500">数据项：</span>
                  <span class="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {{ selectedColumn.targetColName }}
                  </span>
                  <span class="font-mono text-[11px] text-slate-500">{{ selectedColumn.targetDataType }}</span>
                </div>
                <span v-if="selectedColumn.targetColComment" class="truncate text-[11px] text-slate-500">
                  {{ selectedColumn.targetColComment }}
                </span>
              </div>
            </NForm>
          </div>

          <!-- 分区 3：深度数据探查画像（完整 4 格指标 + Top-8 高频值分布） -->
          <div>
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">完整数据探查画像</span>
              <NButton size="tiny" quaternary type="primary" :loading="profileTriggering" @click="triggerLiveProfile">
                刷新探查
              </NButton>
            </div>
            <ColumnProfileCard :column="selectedColProfile" :std-max-length="selectedDeMaxLen" />
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 独立宽屏弹窗：源表脱敏样例（告别窄栏挤压） -->
    <NModal v-model:show="sampleModalShow" preset="card" title="源表动态脱敏样例预览" class="w-[980px] max-w-[94vw]">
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

    <!-- 复用码值映射工作台抽屉 -->
    <CodeMappingWorkbenchDrawer v-model:show="codeMapDrawerShow" :default-code-set-id="codeMapDefaultCodeSetId" />

    <!-- 复用标准数据元 / 限定词新建申请抽屉（严走审批闭环，自动带出当前聚焦列） -->
    <StdDeFormDrawer
      v-model:show="newDeDrawerShow"
      :default-column-id="applyingCol?.sourceColumnId ?? null"
      @saved="handleNewDeSubmitted"
    />
    <StdDqFormDrawer v-model:show="newDqDrawerShow" @saved="handleNewDqSubmitted" />
  </div>
</template>

<style scoped>
:deep(.align-overview-table .n-data-table-td) {
  overflow: hidden;
  vertical-align: middle;
}

:deep(.align-active-row td) {
  background-color: rgba(37, 99, 235, 0.06) !important;
}

:deep(.align-active-row td:first-child) {
  box-shadow: inset 3px 0 0 #2563eb;
}

:deep(.align-excluded-row td) {
  opacity: 0.52;
}
</style>
