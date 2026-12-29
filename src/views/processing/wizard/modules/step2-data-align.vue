<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NCheckbox, NDropdown, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import { useThemeStore } from '@/store/modules/theme';
import { createProcTableThemeOverrides, sanitizeAlignReason } from '../../utils/proc-copy';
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
  fetchPreviewTableSample,
  fetchTriggerTableProfile
} from '@/service/api/metadata';
import ColumnProfileCard from '@/components/business/column-profile-card.vue';
import TableSampleTab from '@/views/metadata/explorer/modules/table-sample-tab.vue';
import StdDeFormDrawer from '@/views/governance/standard/components/de-form-drawer.vue';
import StdDqFormDrawer from '@/views/governance/standard/components/dq-form-drawer.vue';
import CodeMappingWorkbenchDrawer from '@/views/governance/standard/components/code-mapping-workbench-drawer.vue';
import AlignEvidenceCapsules from '../components/align-evidence-capsules.vue';
import AlignDataitemComposer from '../components/align-dataitem-composer.vue';
import StdInlinePickerPopover from '../components/std-inline-picker-popover.vue';
import type { AnchorRect, InlinePickerMode } from '../components/std-inline-picker-popover.vue';
import StdCatalogDockPanel from '../components/std-catalog-dock-panel.vue';
import {
  buildCodeSetIndex,
  buildDeIndex,
  buildDqIndex,
  computeSampleColumnStats,
  isLikelyKeyColumn,
  resolveEffectiveColumnQuality
} from '../components/use-standard-catalog-search';
import type { ColumnSampleStat, EffectiveColumnQuality } from '../components/use-standard-catalog-search';
import ProcAlignConflictModal from './align-conflict-modal.vue';
import ProcCleanRuleChainDrawer from './clean-rule-chain-drawer.vue';

defineOptions({ name: 'ProcStep2DataAlign' });

interface Props {
  task: Api.Processing.ProcTask;
  ddlReady?: boolean;
}

type AlignQueueFilter = 'NEED_CONFIRM' | 'SOFT_REVIEW' | 'CONFIRMED' | 'EXCLUDED' | 'ALL';
type NullSortOrder = 'NONE' | 'DESC' | 'ASC';

interface UndoEntry {
  message: string;
  snapshots: Array<{
    sourceColName: string;
    included?: '0' | '1';
    deId?: CommonType.IdType | null;
    deInternalId?: string;
    deCnName?: string;
    dqIdsJson?: CommonType.IdType[];
    dqNamesJson?: string[];
    itemIdent?: string;
    itemName?: string;
    targetColName?: string;
    targetColComment?: string;
    targetDataType?: string;
    codeSetId?: CommonType.IdType | null;
    codeSetCode?: string;
    codeSetName?: string;
    decisionTier?: Api.Processing.DecisionTier | string;
    alignSource?: string;
    alignConfidence?: number;
    alignReason?: string;
  }>;
}

const EXCLUDE_REASON_PRESETS = ['空值率过高', '系统冗余技术列', '业务暂不需要', '已合并至其他字段'];

const props = withDefaults(defineProps<Props>(), {
  ddlReady: false
});
const columns = defineModel<Api.Processing.ProcTaskColumn[]>('columns', { required: true });
const emit = defineEmits<{
  (e: 'requestSaveDraft'): void;
}>();

const themeStore = useThemeStore();
const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

// 仅加载「管理员已审批生效」的标准数据元、限定词与代码集
const approvedDes = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const approvedDqs = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const standardsLoaded = ref(false);

const recommending = ref(false);
const recommendMap = ref<Record<string, Api.Processing.AlignRecommendItem>>({});
const inferredModelName = ref('');
const lastAutoAlignedTableId = ref<string>('');

// 队列筛选、表格内检索、空值率排序
const alignFilter = ref<AlignQueueFilter>('ALL');
const tableKeyword = ref('');
const nullSortOrder = ref<NullSortOrder>('NONE');
const activeColKey = ref<string>('');

// 右侧可停靠「标准库速查」检查器（默认收起确保主画布 100% 舒展，点顶栏或按 \ 键按需滑出）
const catalogDockOpen = ref(false);

// 单实例共享行内检索浮层
const inlinePickerShow = ref(false);
const inlinePickerMode = ref<InlinePickerMode>('DE');
const inlinePickerColName = ref('');
const inlinePickerAnchor = ref<AnchorRect | null>(null);
const recentDeIds = ref<string[]>([]);
const recentDqIds = ref<string[]>([]);

// 高级配置抽屉与样例弹窗
const configDrawerShow = ref(false);
const sampleModalShow = ref(false);

// 全量探查 + 即时抽样双层质量态
const profileLoading = ref(false);
const sampleLoading = ref(false);
const profileTriggering = ref(false);
const tableProfile = ref<Api.Metadata.TableProfileOverview | null>(null);
const tableDetail = ref<Api.Metadata.MetaTableDetail | null>(null);
const sampleStatsMap = ref<Record<string, ColumnSampleStat>>({});
const sampleRowCount = ref(0);

// 5 秒可撤销操作条
const undoStack = ref<UndoEntry[]>([]);
const undoBannerMsg = ref('');
let undoBannerTimer: ReturnType<typeof setTimeout> | null = null;

// 历史对标一致性提醒弹窗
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

// 来源字典代码集配对与代码集推荐
const dictRelLoading = ref(false);
const tableSourceDictRels = ref<Api.GovernanceStandard.ColSourceDictRelVo[]>([]);
const colDiscovering = ref(false);
const colDiscoverResult = ref<Api.GovernanceStandard.StdCodeSetDiscoverVo | null>(null);

// 申请新建数据元 / 限定词抽屉
const newDeDrawerShow = ref(false);
const newDqDrawerShow = ref(false);
const applyingCol = ref<Api.Processing.ProcTaskColumn | null>(null);

// 预构建标准库五维检索索引（1,500+ 数据元 / 1,300+ 限定词 <3ms 过滤）
const deIndex = computed(() => buildDeIndex(approvedDes.value));
const dqIndex = computed(() => buildDqIndex(approvedDqs.value));
const codeSetIndex = computed(() => buildCodeSetIndex(codeSets.value));

const deById = computed<Record<string, Api.GovernanceStandard.StdDataElement>>(() => {
  const m: Record<string, Api.GovernanceStandard.StdDataElement> = {};
  for (const d of approvedDes.value) m[String(d.deId)] = d;
  return m;
});

const dqById = computed<Record<string, Api.GovernanceStandard.StdQualifier>>(() => {
  const m: Record<string, Api.GovernanceStandard.StdQualifier> = {};
  for (const q of approvedDqs.value) m[String(q.dqId)] = q;
  return m;
});

const codeSetById = computed<Record<string, Api.GovernanceStandard.StdCodeSet>>(() => {
  const m: Record<string, Api.GovernanceStandard.StdCodeSet> = {};
  for (const c of codeSets.value) m[String(c.codeSetId)] = c;
  return m;
});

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
    label: `${d.cnName} (${d.identifier || d.internalId || ''})`,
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

function getColQuality(col: Api.Processing.ProcTaskColumn): EffectiveColumnQuality {
  const key = col.sourceColName.toLowerCase();
  return resolveEffectiveColumnQuality(profileMap.value[key], sampleStatsMap.value[key]);
}

function getColRecommend(col: Api.Processing.ProcTaskColumn): Api.Processing.AlignRecommendItem | null {
  return recommendMap.value[col.sourceColName.toLowerCase()] || null;
}

function resolveColTier(col: Api.Processing.ProcTaskColumn): Api.Processing.DecisionTier {
  if (col.included === '0') return 'AUTO_DECIDED';
  if (
    col.stdApprovalStatus === 'PENDING_APPROVAL' ||
    col.stdApprovalStatus === 'RETURNED' ||
    col.stdApprovalStatus === 'REJECTED'
  ) {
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
  const de = deById.value[String(col.deId)];
  if (!de?.dataFormat) return null;
  const m = de.dataFormat.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function resolveDeDisplay(col: Api.Processing.ProcTaskColumn) {
  const hit = col.deId != null ? deById.value[String(col.deId)] : undefined;
  return {
    cnName: col.deCnName || hit?.cnName || col.deInternalId || '',
    internalId: col.deInternalId || hit?.internalId || '',
    identifier: hit?.identifier || '',
    dataFormat: hit?.dataFormat || '',
    description: hit?.description || ''
  };
}

function resolveCodeSetDisplay(col: Api.Processing.ProcTaskColumn) {
  const hit = col.codeSetId != null ? codeSetById.value[String(col.codeSetId)] : undefined;
  const code = col.codeSetCode || hit?.codeSetCode || '';
  const name = col.codeSetName || hit?.codeSetName || '';
  return name || code || '已绑定代码集';
}

function formatItemIdentForCol(col: Api.Processing.ProcTaskColumn): string {
  if (col.itemIdent) return col.itemIdent;
  const dqParts: string[] = [];
  for (const dqId of col.dqIdsJson || []) {
    const q = dqById.value[String(dqId)];
    if (q?.identifier) dqParts.push(q.identifier.toLowerCase());
  }
  const de = col.deId != null ? deById.value[String(col.deId)] : undefined;
  const dePart = de?.identifier || de?.internalId || '';
  if (!dePart) return col.targetColName || '';
  return dqParts.length ? `${dqParts.join('_')}_${dePart}` : dePart;
}

function resolveItemDisplayName(col: Api.Processing.ProcTaskColumn): string {
  if (col.itemName) return col.itemName;
  const deName = resolveDeDisplay(col).cnName;
  if (!deName) return '';
  const dqs = (col.dqNamesJson || []).filter(Boolean);
  return dqs.length ? `${dqs.join('_')}_${deName}` : deName;
}

function sanitizeEvidenceTags(tags: Api.Processing.AlignEvidenceTag[]): Api.Processing.AlignEvidenceTag[] {
  return (tags || []).map(t => ({
    ...t,
    label: sanitizeAlignReason(t.label)
      .replace(/^标准数据项直配$/, '标准项精确匹配')
      .replace(/^模型字段直配$/, '业务模型匹配')
      .replace(/^复合数据项别名直配$/, '常用简写匹配')
      .replace(/^实体识别锚定$/, '按敏感内容识别')
      .replace(/^敏感实体锚定$/, '按敏感内容识别')
      .replace(/^实体类型反推$/, '按内容类型识别')
      .replace(/^历史共识/, '历史已对标')
      .replace(/^表级防重协调$/, '防重名调整')
      .replace(/^同表竞争告警$/, '同表重名提醒')
      .replace(/^类型硬冲突$/, '数据类型冲突'),
    detail: sanitizeAlignReason(t.detail)
  }));
}

/** 仅当字段注释存在且不与物理列名重复时展示副标题，消除重复双行噪音 */
function resolveMeaningfulComment(col: Api.Processing.ProcTaskColumn): string {
  const comment = (col.sourceColComment || '').trim();
  if (!comment) return '';
  if (comment.toLowerCase() === (col.sourceColName || '').trim().toLowerCase()) return '';
  return comment;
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
    confirmed: autoDecided + userConfirmed
  };
});

// 高空值列实时统计（驱动顶栏一键排除提示条）
const highNullSummary = computed(() => {
  let fullNull = 0;
  let high95 = 0;
  let high90 = 0;
  let high80 = 0;
  let source: 'PROFILE' | 'SAMPLE' | 'NONE' = 'NONE';
  let scannedRows = 0;

  for (const col of businessCols.value) {
    if (col.included === '0') continue;
    const q = getColQuality(col);
    if (q.source !== 'NONE' && source === 'NONE') {
      source = q.source;
      scannedRows = q.scannedRows;
    }
    if (q.effectiveNullRate == null) continue;
    if (q.effectiveNullRate >= 100) fullNull++;
    if (q.effectiveNullRate >= 95) high95++;
    if (q.effectiveNullRate >= 90) high90++;
    if (q.effectiveNullRate >= 80) high80++;
  }
  return { fullNull, high95, high90, high80, source, scannedRows };
});

const batchExcludeDropdownOptions = computed<DropdownOption[]>(() => [
  {
    label: `排除空值 ≥ 95%（${highNullSummary.value.high95} 列）`,
    key: '95',
    disabled: highNullSummary.value.high95 === 0
  },
  {
    label: `排除空值 ≥ 90%（${highNullSummary.value.high90} 列）`,
    key: '90',
    disabled: highNullSummary.value.high90 === 0
  },
  {
    label: `排除空值 ≥ 80%（${highNullSummary.value.high80} 列）`,
    key: '80',
    disabled: highNullSummary.value.high80 === 0
  }
]);

const filteredBusinessCols = computed(() => {
  let list = businessCols.value;
  if (alignFilter.value === 'NEED_CONFIRM') {
    list = list.filter(c => c.included !== '0' && resolveColTier(c) === 'NEED_CONFIRM');
  } else if (alignFilter.value === 'SOFT_REVIEW') {
    list = list.filter(c => c.included !== '0' && resolveColTier(c) === 'SOFT_REVIEW');
  } else if (alignFilter.value === 'CONFIRMED') {
    list = list.filter(c => {
      if (c.included === '0') return false;
      const t = resolveColTier(c);
      return t === 'AUTO_DECIDED' || t === 'USER_CONFIRMED';
    });
  } else if (alignFilter.value === 'EXCLUDED') {
    list = list.filter(c => c.included === '0');
  }

  const kw = tableKeyword.value.trim().toLowerCase();
  if (kw) {
    list = list.filter(c => {
      const deInfo = resolveDeDisplay(c);
      const dqs = (c.dqNamesJson || []).join(' ');
      const hay = `${c.sourceColName} ${c.sourceColComment || ''} ${deInfo.cnName} ${deInfo.identifier} ${deInfo.internalId} ${dqs} ${c.codeSetName || ''}`.toLowerCase();
      return hay.includes(kw);
    });
  }

  if (nullSortOrder.value !== 'NONE') {
    const dir = nullSortOrder.value === 'DESC' ? -1 : 1;
    list = [...list].sort((a, b) => {
      const qa = getColQuality(a).effectiveNullRate;
      const qb = getColQuality(b).effectiveNullRate;
      const va = qa == null ? -1 : qa;
      const vb = qb == null ? -1 : qb;
      return (va - vb) * dir;
    });
  }

  return list;
});

const selectedColumn = computed(
  () =>
    filteredBusinessCols.value.find(c => c.sourceColName === activeColKey.value) ||
    businessCols.value.find(c => c.sourceColName === activeColKey.value) ||
    filteredBusinessCols.value[0] ||
    businessCols.value[0] ||
    null
);

const inlinePickerColumn = computed(
  () => businessCols.value.find(c => c.sourceColName === inlinePickerColName.value) || selectedColumn.value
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

// ========== 撤销机制（5 秒浮条 + Ctrl+Z） ==========
function snapshotCol(col: Api.Processing.ProcTaskColumn) {
  return {
    sourceColName: col.sourceColName,
    included: col.included,
    deId: col.deId,
    deInternalId: col.deInternalId,
    deCnName: col.deCnName,
    dqIdsJson: col.dqIdsJson ? [...col.dqIdsJson] : [],
    dqNamesJson: col.dqNamesJson ? [...col.dqNamesJson] : [],
    itemIdent: col.itemIdent,
    itemName: col.itemName,
    targetColName: col.targetColName,
    targetColComment: col.targetColComment,
    targetDataType: col.targetDataType,
    codeSetId: col.codeSetId,
    codeSetCode: col.codeSetCode,
    codeSetName: col.codeSetName,
    decisionTier: col.decisionTier,
    alignSource: col.alignSource,
    alignConfidence: col.alignConfidence,
    alignReason: col.alignReason
  };
}

function pushUndo(cols: Api.Processing.ProcTaskColumn[], message: string) {
  if (!cols.length) return;
  undoStack.value.push({
    message,
    snapshots: cols.map(snapshotCol)
  });
  if (undoStack.value.length > 15) {
    undoStack.value.shift();
  }
  undoBannerMsg.value = message;
  if (undoBannerTimer) clearTimeout(undoBannerTimer);
  undoBannerTimer = setTimeout(() => {
    undoBannerMsg.value = '';
  }, 5200);
}

function performUndo() {
  const entry = undoStack.value.pop();
  if (!entry) return;
  for (const snap of entry.snapshots) {
    const col = businessCols.value.find(c => c.sourceColName === snap.sourceColName);
    if (!col) continue;
    Object.assign(col, snap);
  }
  undoBannerMsg.value = '';
  if (undoBannerTimer) clearTimeout(undoBannerTimer);
  window.$message?.info(`已撤销：${entry.message}`);
}

function recordRecentDe(deId?: CommonType.IdType | null) {
  if (deId == null) return;
  const s = String(deId);
  recentDeIds.value = [s, ...recentDeIds.value.filter(x => x !== s)].slice(0, 8);
}

function recordRecentDq(dqId?: CommonType.IdType | null) {
  if (dqId == null) return;
  const s = String(dqId);
  recentDqIds.value = [s, ...recentDqIds.value.filter(x => x !== s)].slice(0, 8);
}

function openInlinePicker(col: Api.Processing.ProcTaskColumn, mode: InlinePickerMode, e?: MouseEvent) {
  activeColKey.value = col.sourceColName;
  inlinePickerColName.value = col.sourceColName;
  inlinePickerMode.value = mode;
  const target = (e?.currentTarget || e?.target) as HTMLElement | null;
  if (target?.getBoundingClientRect) {
    const r = target.getBoundingClientRect();
    inlinePickerAnchor.value = {
      top: r.top,
      left: r.left,
      bottom: r.bottom,
      right: r.right,
      width: r.width,
      height: r.height
    };
  } else {
    inlinePickerAnchor.value = { top: 200, left: 420, bottom: 232, right: 620, width: 200, height: 32 };
  }
  inlinePickerShow.value = true;
}

function openColumnDrawer(col: Api.Processing.ProcTaskColumn) {
  activeColKey.value = col.sourceColName;
  colDiscoverResult.value = null;
  inlinePickerShow.value = false;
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

function cycleNullSort() {
  if (nullSortOrder.value === 'NONE') nullSortOrder.value = 'DESC';
  else if (nullSortOrder.value === 'DESC') nullSortOrder.value = 'ASC';
  else nullSortOrder.value = 'NONE';
}

function buildCurrentFingerprint(col: Api.Processing.ProcTaskColumn) {
  const q = getColQuality(col);
  if (q.source === 'NONE') return { dataType: col.sourceDataType || '' };
  return {
    dataType: col.sourceDataType || '',
    maxLen: q.maxLen,
    nullRate: q.effectiveNullRate != null ? Number(Number(q.effectiveNullRate).toFixed(2)) : null
  };
}

function deriveStandardColName(col: Api.Processing.ProcTaskColumn) {
  const dqParts: string[] = [];
  for (const dqId of col.dqIdsJson || []) {
    const q = dqById.value[String(dqId)];
    if (q?.identifier) dqParts.push(q.identifier.toLowerCase());
  }
  const de = col.deId != null ? deById.value[String(col.deId)] : undefined;
  const dePart = (de?.identifier || de?.internalId || col.sourceColName).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const combined = dqParts.length ? `${dqParts.join('_')}_${dePart}` : dePart;
  col.targetColName = combined;
  if (de) {
    const dqCn = (col.dqNamesJson || []).join('_');
    col.itemIdent = dqParts.length
      ? `${dqParts.join('_')}_${de.identifier || dePart.toUpperCase()}`
      : de.identifier || dePart.toUpperCase();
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
  extra?: {
    conflictPriorDeId?: CommonType.IdType;
    conflictPriorUser?: string;
    conflictReason?: string;
    markContextException?: boolean;
  }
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
    const cs = codeSetById.value[String(de.codeSetId)];
    if (cs) {
      col.codeSetCode = cs.codeSetCode;
      col.codeSetName = cs.codeSetName;
    }
  }
  deriveStandardColName(col);
  recordRecentDe(de.deId);
}

function applyCandidateToColumn(
  col: Api.Processing.ProcTaskColumn,
  cand: Api.Processing.AlignCandidateItem,
  rec: Api.Processing.AlignRecommendItem | null,
  tier: Api.Processing.DecisionTier
) {
  let de = deById.value[String(cand.deId)];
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
  applyDeToColumn(
    col,
    de,
    cand.matchSource || 'AUTO_ITEM',
    Number(cand.confidenceScore || 0),
    sanitizeAlignReason(cand.matchReason),
    tier
  );
  if (cand.itemIdent) col.itemIdent = cand.itemIdent;
  if (cand.itemName) col.itemName = cand.itemName;
  col.scoreBreakdownJson = cand.scoreBreakdown || {};
  col.evidenceTagsJson = sanitizeEvidenceTags(cand.evidenceTags || rec?.evidenceTags || []);
  col.conflictStatus = 'NONE';
  col.conflictReason = '';
  if (cand.inheritedCleanRules?.length && !(col.cleanRulesJson || []).length) {
    col.cleanRulesJson = JSON.parse(JSON.stringify(cand.inheritedCleanRules));
  }
}

async function handleSelectDe(col: Api.Processing.ProcTaskColumn, deId: CommonType.IdType | null) {
  if (!deId) {
    pushUndo([col], `已清空「${col.sourceColName}」的数据元`);
    col.deId = null;
    col.deInternalId = '';
    col.deCnName = '';
    col.itemIdent = '';
    col.itemName = '';
    col.decisionTier = 'NEED_CONFIRM';
    col.stdApprovalStatus = 'APPROVED';
    return;
  }
  const de = deById.value[String(deId)];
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

  pushUndo([col], `已将「${col.sourceColName}」对标为「${de.cnName}」`);
  applyDeToColumn(col, de, 'MANUAL', 100, '已人工确认对标', 'USER_CONFIRMED');
  col.conflictStatus = 'NONE';
  col.conflictReason = '';

  const recTop1 = getColRecommend(col)?.candidates?.[0];
  const isTop1 = recTop1 && String(recTop1.deId) === String(de.deId) && sameIdList(recTop1.dqIds, col.dqIdsJson);
  fireAlignFeedback(col, de.deId, col.dqIdsJson || [], isTop1 ? 'ACCEPT_TOP1' : 'MANUAL_OVERRIDE');
}

function handleSelectDqs(col: Api.Processing.ProcTaskColumn, dqIds: CommonType.IdType[]) {
  const limited = dqIds.slice(0, 2);
  pushUndo([col], `已调整「${col.sourceColName}」的限定词`);
  col.dqIdsJson = limited;
  col.dqNamesJson = limited.map(id => dqById.value[String(id)]?.cnName || '').filter(Boolean);
  col.publicItemId = null;
  for (const id of limited) recordRecentDq(id);
  if (col.deId != null) {
    col.decisionTier = 'USER_CONFIRMED';
    deriveStandardColName(col);
    const recTop1 = getColRecommend(col)?.candidates?.[0];
    const isTop1 = recTop1 && String(recTop1.deId) === String(col.deId) && sameIdList(recTop1.dqIds, limited);
    fireAlignFeedback(col, col.deId, limited, isTop1 ? 'ACCEPT_TOP1' : 'MANUAL_OVERRIDE');
  }
}

function handleToggleDq(col: Api.Processing.ProcTaskColumn, dqId: CommonType.IdType) {
  const cur = [...(col.dqIdsJson || [])];
  const idx = cur.findIndex(id => String(id) === String(dqId));
  if (idx >= 0) {
    cur.splice(idx, 1);
    handleSelectDqs(col, cur);
    return;
  }
  if (cur.length >= 2) {
    window.$message?.warning('单个标准数据项最多挂载 2 个限定词，请先移除一个再添加');
    return;
  }
  cur.push(dqId);
  handleSelectDqs(col, cur);
}

function handleSelectCodeSet(col: Api.Processing.ProcTaskColumn, codeSetId: CommonType.IdType | null) {
  pushUndo([col], codeSetId ? `已为「${col.sourceColName}」绑定代码集` : `已清空「${col.sourceColName}」的代码集`);
  col.codeSetId = codeSetId;
  const cs = codeSetId != null ? codeSetById.value[String(codeSetId)] : undefined;
  col.codeSetCode = cs?.codeSetCode || '';
  col.codeSetName = cs?.codeSetName || '';
}

function formatExcludeReason(col: Api.Processing.ProcTaskColumn, customReason?: string): string {
  if (customReason) return `不对标：${customReason}`;
  const q = getColQuality(col);
  if (q.effectiveNullRate != null && q.effectiveNullRate >= 90) {
    return `不对标：空值率过高 (${q.effectiveNullRate}%)`;
  }
  return '不对标：人工排除';
}

function parseExcludeReasonTag(col: Api.Processing.ProcTaskColumn): string {
  const r = (col.alignReason || '').trim();
  if (!r) return '空值率过高';
  return r.replace(/^不对标[：:]\s*/, '');
}

function toggleColumnIncluded(col: Api.Processing.ProcTaskColumn, include: boolean, customReason?: string) {
  if (!include) {
    if (isLikelyKeyColumn(col)) {
      window.$message?.warning(
        `提醒：「${col.sourceColName}」疑似主键或关键业务标识，已为您设为不对标；若属误操作可点底部撤销或随时恢复。`
      );
    }
    const reasonText = formatExcludeReason(col, customReason);
    pushUndo([col], `已将「${col.sourceColName}」设为不对标（${reasonText.replace(/^不对标[：:]\s*/, '')}）`);
    col.included = '0';
    col.alignReason = reasonText;
    advanceFocusAfterAction();
  } else {
    pushUndo([col], `已恢复「${col.sourceColName}」参与标准化`);
    col.included = '1';
    if ((col.alignReason || '').startsWith('不对标')) {
      col.alignReason = '';
    }
  }
}

function updateExcludedReason(col: Api.Processing.ProcTaskColumn, preset: string) {
  const q = getColQuality(col);
  if (preset === '空值率过高' && q.effectiveNullRate != null) {
    col.alignReason = `不对标：空值率过高 (${q.effectiveNullRate}%)`;
  } else {
    col.alignReason = `不对标：${preset}`;
  }
}

function batchExcludeByNullThreshold(threshold: number) {
  const targets = businessCols.value.filter(col => {
    if (col.included === '0') return false;
    const q = getColQuality(col);
    return q.effectiveNullRate != null && q.effectiveNullRate >= threshold;
  });
  if (!targets.length) {
    window.$message?.info(`当前没有空值率 ≥ ${threshold}% 的待对标字段`);
    return;
  }
  const keyCols = targets.filter(isLikelyKeyColumn);
  const msg =
    threshold >= 100
      ? `已一键将 ${targets.length} 个全空字段设为不对标`
      : `已批量将 ${targets.length} 个空值率 ≥ ${threshold}% 的字段设为不对标`;
  pushUndo(targets, msg);
  for (const col of targets) {
    const q = getColQuality(col);
    col.included = '0';
    col.alignReason = `不对标：空值率过高 (${q.effectiveNullRate ?? threshold}%)`;
  }
  if (keyCols.length) {
    window.$message?.warning(
      `${msg}（其中 ${keyCols.map(c => c.sourceColName).join('、')} 疑似关键标识，可在「不对标」队列核对恢复）`
    );
  }
}

function batchConfirmAllSoftReview() {
  const targets = businessCols.value.filter(
    col => col.included !== '0' && col.deId != null && resolveColTier(col) === 'SOFT_REVIEW'
  );
  if (!targets.length) {
    window.$message?.info('当前没有待复核字段');
    return;
  }
  pushUndo(targets, `已批量确认 ${targets.length} 个待复核字段的对标结果`);
  for (const col of targets) {
    col.decisionTier = 'USER_CONFIRMED';
    if (col.deId != null) {
      fireAlignFeedback(col, col.deId, col.dqIdsJson || [], 'ACCEPT_TOP1');
    }
  }
  if (alignFilter.value === 'SOFT_REVIEW') {
    alignFilter.value = tierCounts.value.needConfirm > 0 ? 'NEED_CONFIRM' : 'ALL';
  }
}

function advanceFocusAfterAction() {
  if (filteredBusinessCols.value.length > 0) {
    if (!filteredBusinessCols.value.some(c => c.sourceColName === activeColKey.value)) {
      activeColKey.value = filteredBusinessCols.value[0].sourceColName;
    }
  } else if (alignFilter.value === 'NEED_CONFIRM' || alignFilter.value === 'SOFT_REVIEW') {
    alignFilter.value = tierCounts.value.needConfirm > 0 ? 'NEED_CONFIRM' : 'ALL';
  }
}

async function handleAdoptConsensus(consensus: Api.Processing.PriorConsensusItem) {
  const col = pendingConflictCol.value;
  if (!col) return;
  const de = deById.value[String(consensus.priorDeId)];
  if (de) {
    pushUndo([col], `已沿用历史对标「${de.cnName}」`);
    col.dqIdsJson = consensus.priorDqIds?.length ? [...consensus.priorDqIds] : [];
    col.dqNamesJson = consensus.priorDqNames?.length ? [...consensus.priorDqNames] : [];
    applyDeToColumn(col, de, 'CONSENSUS_KB', 98, `沿用历史对标记录（已确认 ${consensus.confirmCount} 次）`, 'USER_CONFIRMED');
    col.conflictStatus = 'RESOLVED_ADOPTED';
    col.conflictReason = '沿用历史对标记录';
    fireAlignFeedback(col, de.deId, col.dqIdsJson, 'CONFLICT_ADOPT_CONSENSUS', {
      conflictPriorDeId: consensus.priorDeId,
      conflictPriorUser: consensus.lastConfirmUserName,
      conflictReason: '沿用历史对标记录'
    });
    window.$message?.success(`已沿用历史对标，切换为「${col.itemName || de.cnName}」`);
  }
}

async function handleConfirmException(reason: string) {
  const col = pendingConflictCol.value;
  const de = pendingConflictChosenDe.value;
  if (!col || !de) return;
  pushUndo([col], `已按业务特例将「${col.sourceColName}」对标为「${de.cnName}」`);
  applyDeToColumn(col, de, 'MANUAL_OVERRIDE', 100, `业务特例确认：${reason}`, 'USER_CONFIRMED');
  col.conflictStatus = 'RESOLVED_EXCEPTION';
  col.conflictReason = reason;
  fireAlignFeedback(col, de.deId, col.dqIdsJson || [], 'CONFLICT_KEEP_EXCEPTION', {
    markContextException: true,
    conflictReason: reason
  });
  window.$message?.info('已按业务特例保留当前对标（仅作用于本表，不影响其他表自动对标）');
}

async function handleIgnoreConflict() {
  const col = pendingConflictCol.value;
  const de = pendingConflictChosenDe.value;
  if (!col || !de) return;
  pushUndo([col], `已保留「${col.sourceColName}」对标为「${de.cnName}」`);
  applyDeToColumn(col, de, 'MANUAL', 100, '已人工确认保留当前标准数据项', 'USER_CONFIRMED');
  col.conflictStatus = 'IGNORED';
  col.conflictReason = '忽略历史一致性提醒';
  fireAlignFeedback(col, de.deId, col.dqIdsJson || [], 'MANUAL_OVERRIDE');
}

async function runSmartAutoAlign(isManualTrigger = false) {
  if (!props.task.sourceTableId) {
    if (isManualTrigger) window.$message?.warning('请先在第 1 步选择来源表');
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

        if (top1) {
          col.recommendedTop1DeId = top1.deId;
          col.recommendedTop1DqIdsJson = top1.dqIds || [];
          col.recommendedScore = Number(top1.confidenceScore || 0);
        }

        const alreadyUserConfirmed = col.deId != null && col.decisionTier === 'USER_CONFIRMED' && !isManualTrigger;
        if (alreadyUserConfirmed) continue;

        if (col.deId != null && !isManualTrigger) {
          if (rec?.evidenceTags?.length && !(col.evidenceTagsJson || []).length) {
            col.evidenceTagsJson = sanitizeEvidenceTags(rec.evidenceTags);
          }
          continue;
        }

        if (rec?.autoApplied && top1) {
          const tier = (rec.decisionTier === 'AUTO_DECIDED' ? 'AUTO_DECIDED' : 'SOFT_REVIEW') as Api.Processing.DecisionTier;
          applyCandidateToColumn(col, top1, rec, tier);
          autoFilled++;
        } else {
          if (isManualTrigger && col.decisionTier !== 'USER_CONFIRMED') {
            col.decisionTier = 'NEED_CONFIRM';
          } else if (col.deId == null) {
            col.decisionTier = 'NEED_CONFIRM';
          }
          if (rec?.evidenceTags?.length) {
            col.evidenceTagsJson = sanitizeEvidenceTags(rec.evidenceTags);
          }
        }
      }

      alignFilter.value = tierCounts.value.needConfirm > 0 ? 'NEED_CONFIRM' : 'ALL';
      if (filteredBusinessCols.value.length) {
        activeColKey.value = filteredBusinessCols.value[0].sourceColName;
      }

      if (isManualTrigger || autoFilled > 0) {
        const modelHint = modelLabel ? `（匹配业务模型：${modelLabel}）` : '';
        if (tierCounts.value.needConfirm === 0) {
          window.$message?.success(`自动对标完成：全部 ${tierCounts.value.total} 个字段均已匹配标准数据项${modelHint}`);
        } else {
          window.$message?.success(
            `自动对标完成：已匹配 ${tierCounts.value.aligned}/${tierCounts.value.total} 列，余 ${tierCounts.value.needConfirm} 列待人工确认${modelHint}`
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
  const label = cand.itemDisplayName || cand.itemName || cand.deCnName;
  pushUndo([col], `已确认「${col.sourceColName}」→「${label}」`);
  applyCandidateToColumn(col, cand, rec, 'USER_CONFIRMED');
  const actionType = rankIndex === 0 ? 'ACCEPT_TOP1' : 'ACCEPT_TOPK';
  fireAlignFeedback(col, cand.deId, cand.dqIds || [], actionType);
  advanceFocusAfterAction();
}

function confirmSoftReviewColumn(col: Api.Processing.ProcTaskColumn) {
  pushUndo([col], `已确认「${col.sourceColName}」的对标结果`);
  col.decisionTier = 'USER_CONFIRMED';
  if (col.deId != null) {
    fireAlignFeedback(col, col.deId, col.dqIdsJson || [], 'ACCEPT_TOP1');
  }
  advanceFocusAfterAction();
}

function addCleaningSuggestionToSelected(s: Api.Processing.CleaningSuggestion) {
  const col = selectedColumn.value;
  if (!col) return;
  const rules = [...(col.cleanRulesJson || [])];
  if (rules.some(r => r.ruleCode === s.ruleCode)) {
    window.$message?.info(`字段 ${col.sourceColName} 已配置清洗规则「${s.ruleName}」`);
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
  const deName = payload?.dataElement?.cnName || payload?.cnName || '待审新数据元';
  if (col && orderId) {
    col.stdApprovalStatus = 'PENDING_APPROVAL';
    col.pendingDeOrderId = orderId;
    col.pendingDeName = deName;
    col.deId = null;
    col.decisionTier = 'NEED_CONFIRM';
    window.$message?.warning(`新数据元「${deName}」已提交报批（单号 ${orderId}），审批通过后将自动生效。`);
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
    window.$message?.warning(`新限定词「${dqName}」已提交报批（单号 ${orderId}），审批通过后将自动生效。`);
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
        data.length > 0 ? `已为 ${data.length} 个字段匹配到来源字典代码集` : '暂未发现匹配的来源字典代码集'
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
    window.$message?.success(`已确认关联来源字典「${rel.sourceSetName}」`);
  }
}

async function handleRejectColDictRel(rel: Api.GovernanceStandard.ColSourceDictRelVo) {
  const { error } = await fetchRejectSourceDictRel(rel.relId);
  if (!error) {
    tableSourceDictRels.value = tableSourceDictRels.value.filter(r => String(r.relId) !== String(rel.relId));
    window.$message?.info('已取消该来源字典关联');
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
        window.$message?.info('暂未自动匹配到高相关标准代码集，可在标准库中直接检索选择');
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
  sampleStatsMap.value = {};
  sampleRowCount.value = 0;
  try {
    const [profRes, detailRes] = await Promise.all([
      fetchGetTableProfile(props.task.sourceTableId, { maskSensitiveTopN: true }),
      fetchGetTableDetail(props.task.sourceTableId)
    ]);
    if (!profRes.error && profRes.data) tableProfile.value = profRes.data;
    if (!detailRes.error && detailRes.data) tableDetail.value = detailRes.data;

    const hasPersistedProfile = Boolean(tableProfile.value?.columns?.some(c => Boolean(c.dataDate)));
    if (!hasPersistedProfile && tableDetail.value) {
      loadLiveSampleStats(props.task.sourceTableId);
    }
  } finally {
    profileLoading.value = false;
  }
}

async function loadLiveSampleStats(tableId: CommonType.IdType) {
  sampleLoading.value = true;
  try {
    const res = await fetchPreviewTableSample(tableId, { limit: 50 });
    if (!res.error && res.data?.rows?.length) {
      sampleStatsMap.value = computeSampleColumnStats(res.data);
      sampleRowCount.value = res.data.rows.length;
    }
  } catch {
    // 抽样失败不阻断对标主流程
  } finally {
    sampleLoading.value = false;
  }
}

async function triggerLiveProfile() {
  if (!props.task.sourceTableId) return;
  profileTriggering.value = true;
  try {
    const res = await fetchTriggerTableProfile({ tableId: props.task.sourceTableId });
    if (!res.error && res.data?.execId) {
      window.$message?.info('已启动全量数据探查，请稍候...');
      const execId = res.data.execId;
      for (let i = 0; i < 15; i++) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        const stRes = await fetchGetProfileExecution(execId);
        const st = stRes.data?.status;
        if (st === 'SUCCESS' || st === 'FAILED' || st === 'CANCELLED') break;
      }
      await loadTableProfileAndDetail();
      window.$message?.success('全量数据探查结果已更新');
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

function handleKeydown(e: KeyboardEvent) {
  if (
    inlinePickerShow.value ||
    conflictModalShow.value ||
    sampleModalShow.value ||
    newDeDrawerShow.value ||
    newDqDrawerShow.value
  ) {
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.value.length > 0) {
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea') {
      e.preventDefault();
      performUndo();
      return;
    }
  }
  const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable) {
    return;
  }
  if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
    e.preventDefault();
    stepColumn(1);
    return;
  }
  if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
    e.preventDefault();
    stepColumn(-1);
    return;
  }
  if (e.key === '\\') {
    e.preventDefault();
    handleToggleCatalogDock();
    return;
  }
  const col = selectedColumn.value;
  if (!col) return;

  if (e.key === 'Enter' && col.included !== '0' && resolveColTier(col) === 'SOFT_REVIEW') {
    e.preventDefault();
    confirmSoftReviewColumn(col);
    return;
  }
  if (e.key === 'e' || e.key === 'E') {
    if (col.included !== '0') {
      e.preventDefault();
      openInlinePicker(col, 'DE');
    }
    return;
  }
  if (e.key === 'q' || e.key === 'Q') {
    if (col.included !== '0') {
      e.preventDefault();
      openInlinePicker(col, 'DQ');
    }
    return;
  }
  if (e.key === 'x' || e.key === 'X') {
    e.preventDefault();
    toggleColumnIncluded(col, col.included === '0');
    return;
  }
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    if (resolveColTier(col) !== 'NEED_CONFIRM') return;
    const rec = getColRecommend(col);
    const idx = Number(e.key) - 1;
    const cand = rec?.candidates?.[idx];
    if (cand) {
      e.preventDefault();
      confirmCandidate(col, cand, idx);
    }
  }
}

function handleToggleCatalogDock() {
  catalogDockOpen.value = !catalogDockOpen.value;
}

/** 克制的内联状态文字（去掉彩色方框胶囊，以细圆点 + 清晰色阶表达状态，不与限定词抢视线） */
function renderInlineStatusMeta(col: Api.Processing.ProcTaskColumn) {
  const tier = resolveColTier(col);
  const rec = getColRecommend(col);
  if (rec?.evidenceConcordance === 'CONFLICT' && tier === 'NEED_CONFIRM') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-rose-700 dark:text-rose-400">
        <span class="h-1.5 w-1.5 rounded-full bg-rose-600 dark:bg-rose-400" />
        存疑待研判
      </span>
    );
  }
  if (tier === 'NEED_CONFIRM') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
        <span class="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
        待对标
      </span>
    );
  }
  if (tier === 'SOFT_REVIEW') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--proc-accent)]">
        <span class="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
        待复核
      </span>
    );
  }
  if (tier === 'USER_CONFIRMED') {
    return (
      <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
        已确认
      </span>
    );
  }
  return (
    <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
      <span class="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
      自动对标
    </span>
  );
}

function renderNullBar(row: Api.Processing.ProcTaskColumn) {
  const q = getColQuality(row);
  if (q.source === 'NONE') {
    if (sampleLoading.value || profileLoading.value) {
      return <span class="text-[11px] proc-ink-3">测算中</span>;
    }
    return (
      <NTooltip trigger="hover">
        {{
          trigger: () => <span class="cursor-help font-mono text-xs proc-ink-3">—</span>,
          default: () => '暂无探查数据，可点击顶栏「全量探查」获取字段空值率与分布'
        }}
      </NTooltip>
    );
  }

  const rate = q.effectiveNullRate ?? 0;
  const isFullNull = rate >= 100;
  const isHighNull = rate >= 90 && !isFullNull;
  const isMidNull = rate >= 10 && rate < 90;

  const textClass = isFullNull
    ? 'text-rose-700 dark:text-rose-400 font-semibold'
    : isHighNull
      ? 'text-amber-700 dark:text-amber-400 font-semibold'
      : isMidNull
        ? 'proc-ink-1 font-medium'
        : 'proc-ink-2';

  const barColor = isFullNull
    ? 'bg-rose-600 dark:bg-rose-400'
    : isHighNull
      ? 'bg-amber-500 dark:bg-amber-400'
      : isMidNull
        ? 'bg-blue-500 dark:bg-blue-400'
        : 'bg-emerald-600 dark:bg-emerald-400';

  const nonEmptyPct = Math.max(0, 100 - rate);

  return (
    <NTooltip trigger="hover">
      {{
        trigger: () => (
          <div class="flex w-full flex-col gap-1">
            <div class="flex items-baseline justify-between gap-1">
              <span class={`font-mono text-[12px] leading-none proc-tabular ${textClass}`}>
                {isFullNull ? '全空' : `${rate}%`}
              </span>
              {q.source === 'SAMPLE' && (
                <span class="text-[9.5px] leading-none proc-ink-3">抽</span>
              )}
            </div>
            <div class="h-[3px] w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div
                class={`h-full rounded-full transition-all ${barColor}`}
                style={{ width: `${isFullNull ? 100 : Math.max(8, isHighNull ? rate : nonEmptyPct)}%` }}
              />
            </div>
          </div>
        ),
        default: () => (
          <div class="space-y-1 text-xs">
            <div class="font-semibold">
              {q.source === 'PROFILE'
                ? `全量探查（扫描 ${q.scannedRows.toLocaleString()} 行）`
                : `即时抽样估算（前 ${q.scannedRows} 行脱敏样本）`}
            </div>
            <div>
              综合空值率：{rate}%（NULL {q.nullRate ?? 0}% · 空串 {q.blankRate ?? 0}%）
            </div>
            <div>有值率：{Math.max(0, Math.round((100 - rate) * 10) / 10)}%</div>
            {q.distinctCount != null && <div>去重值数量：{q.distinctCount.toLocaleString()}</div>}
            {q.maxLen != null && <div>实测最大长度：{q.maxLen} 字符</div>}
            {rate >= 90 && <div class="text-amber-300">空值率较高，可取消左侧勾选设为「不对标」</div>}
          </div>
        )
      }}
    </NTooltip>
  );
}

/**
 * 自适应零重叠列布局（数据元 / 限定词 / 标准数据项三列独立清晰呈现）：
 * - 常规全宽态（右侧速查栏收起）：7 列清爽排版（源字段 / 空值率 / 数据元 / 限定词 / 标准数据项 / 代码集与清洗 / 操作），总宽 1040px，1366/1440 零横滚；
 * - 分栏态（右侧 316px 标准库速查栏展开）：保持数据元/限定词/标准数据项三列独立，将代码集轻巧折叠入标准数据项次行，总宽 808px，0px 溢出！
 */
const overviewColumns = computed<DataTableColumns<Api.Processing.ProcTaskColumn>>(() => {
  const compact = catalogDockOpen.value;

  const cols: DataTableColumns<Api.Processing.ProcTaskColumn> = [
    {
      title: '序号',
      key: 'rowIndex',
      width: compact ? 60 : 64,
      align: 'center',
      render: (_row, rowIndex) => (
        <span class="font-mono text-[11.5px] proc-ink-3 proc-tabular">{rowIndex + 1}</span>
      )
    },
    {
      title: '源字段',
      key: 'sourceColName',
      width: compact ? 152 : 172,
      render: row => {
        const excluded = row.included === '0';
        const comment = resolveMeaningfulComment(row);
        const q = getColQuality(row);
        return (
          <div class="flex min-w-0 items-start gap-2.5">
            <div class="pt-0.5" onClick={e => e.stopPropagation()}>
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <NCheckbox
                      checked={!excluded}
                      onUpdateChecked={val => toggleColumnIncluded(row, val)}
                    />
                  ),
                  default: () => (excluded ? '已不对标（勾选恢复标准化）' : '参与标准化（取消则设为不对标）')
                }}
              </NTooltip>
            </div>
            <div class="min-w-0 flex flex-1 flex-col gap-0.5 overflow-hidden">
              <div class="min-w-0 flex items-baseline gap-1.5">
                <span
                  class={
                    excluded
                      ? 'truncate text-[13px] font-mono proc-ink-3 line-through'
                      : 'truncate text-[13px] font-semibold font-mono proc-ink-1'
                  }
                  title={row.sourceColName}
                >
                  {row.sourceColName}
                </span>
                <span class="shrink-0 font-mono text-[10.5px] proc-ink-3">
                  {row.sourceDataType || ''}
                </span>
              </div>
              {comment && (
                <span class="truncate text-[11.5px] proc-ink-2" title={comment}>
                  {comment}
                </span>
              )}
              {q.sampleValues.length > 0 && (
                <NTooltip trigger="hover" placement="bottom-start">
                  {{
                    trigger: () => (
                      <div class="mt-0.5 flex items-center gap-1 overflow-hidden">
                        {q.sampleValues.slice(0, 2).map((val, idx) => (
                          <span
                            key={idx}
                            class="max-w-[74px] truncate rounded bg-[var(--proc-bg-recessed)] px-1.5 py-0 text-[10.5px] font-mono proc-ink-3"
                          >
                            {val}
                          </span>
                        ))}
                      </div>
                    ),
                    default: () => (
                      <div class="max-w-[260px] space-y-1 text-xs">
                        <div class="font-semibold">
                          脱敏样例分布（{q.source === 'PROFILE' ? '全量探查' : `抽样 ${q.scannedRows} 行`}）
                        </div>
                        {q.topValues.slice(0, 6).map((item, i) => (
                          <div key={i} class="flex items-center justify-between gap-3 font-mono text-[11px]">
                            <span class="truncate">{item.value}</span>
                            <span class="shrink-0 opacity-80">{item.ratio}%</span>
                          </div>
                        ))}
                      </div>
                    )
                  }}
                </NTooltip>
              )}
            </div>
          </div>
        );
      }
    },
    {
      title: () => (
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap border-0 bg-transparent p-0 text-xs font-semibold proc-ink-3 hover:proc-ink-1"
          title="点击按空值率排序"
          onClick={cycleNullSort}
        >
          <span>空值率</span>
          <span class="font-mono text-[10px]">
            {nullSortOrder.value === 'DESC' ? '↓' : nullSortOrder.value === 'ASC' ? '↑' : '⇅'}
          </span>
        </button>
      ),
      key: 'nullRate',
      width: compact ? 86 : 88,
      render: row => renderNullBar(row)
    },
    {
      title: '数据元',
      key: 'dataElement',
      width: compact ? 192 : 236,
      render: row => {
        if (row.included === '0') {
          return <span class="text-xs proc-ink-3">—</span>;
        }
        if (row.stdApprovalStatus === 'PENDING_APPROVAL') {
          return (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <span class="proc-pill proc-pill-warn max-w-full">
                    <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600 dark:bg-amber-400" />
                    <span class="truncate">待审 · {row.pendingDeName || '新数据元'}</span>
                  </span>
                ),
                default: () => `报批单号 ${row.pendingDeOrderId || ''} 待管理员终审，审批通过后将自动生效`
              }}
            </NTooltip>
          );
        }

        const rec = getColRecommend(row);
        const tier = resolveColTier(row);
        const topCands = rec?.candidates?.slice(0, 2) || [];
        const q = getColQuality(row);
        const maxStdLen = getDeMaxLen(row);
        const lenOverflow = Boolean(maxStdLen && q.maxLen && q.maxLen > maxStdLen);

        if (row.deId != null && tier !== 'NEED_CONFIRM') {
          const deInfo = resolveDeDisplay(row);
          const subMeta = [deInfo.identifier || deInfo.internalId, deInfo.dataFormat].filter(Boolean).join(' · ');
          const shortDesc = !compact && deInfo.description ? deInfo.description : '';
          return (
            <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden">
              <div class="min-w-0 flex items-center gap-1">
                <button
                  type="button"
                  class="proc-inline-editable group/de text-left text-[13px] font-semibold proc-ink-1"
                  title={
                    deInfo.description
                      ? `${deInfo.cnName}：${deInfo.description}（点击更换数据元）`
                      : '点击搜索更换标准数据元（快捷键 E）'
                  }
                  onClick={e => {
                    e.stopPropagation();
                    openInlinePicker(row, 'DE', e);
                  }}
                >
                  <span class="truncate">{deInfo.cnName}</span>
                  <icon-carbon-chevron-down class="shrink-0 text-11px proc-ink-3 opacity-55 transition-opacity group-hover/de:opacity-100" />
                </button>
              </div>
              <div class="min-w-0 flex items-center gap-1.5">
                {subMeta && <span class="shrink-0 font-mono text-[11px] proc-ink-3">{subMeta}</span>}
                {shortDesc && (
                  <span class="truncate text-[11px] proc-ink-3" title={shortDesc}>
                    · {shortDesc}
                  </span>
                )}
                {lenOverflow && (
                  <NTooltip trigger="hover">
                    {{
                      trigger: () => (
                        <span class="proc-pill proc-pill-err shrink-0 !px-1 !py-0 !text-[10px]">
                          超长 {q.maxLen}&gt;{maxStdLen}
                        </span>
                      ),
                      default: () => `实测最大长度 ${q.maxLen} 字符，超出标准上限 ${maxStdLen}`
                    }}
                  </NTooltip>
                )}
              </div>
            </div>
          );
        }

        return (
          <div class="min-w-0 flex flex-col gap-1 overflow-hidden" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              class="inline-flex w-fit max-w-full cursor-pointer items-center gap-1 rounded-md border-0 bg-[var(--proc-accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--proc-accent)] transition-opacity hover:opacity-85"
              onClick={e => openInlinePicker(row, 'DE', e)}
            >
              <span class="truncate">选择数据元</span>
              <icon-carbon-chevron-down class="shrink-0 text-11px" />
            </button>
            {topCands.length > 0 && (
              <div class="flex flex-wrap items-center gap-1">
                {topCands.map((cand, idx) => (
                  <button
                    key={`${cand.deId}_${(cand.dqIds || []).join(',')}`}
                    type="button"
                    class="proc-tool-btn !h-5.5 max-w-[164px] !px-1.5 !text-[11px]"
                    title={`${cand.itemName || cand.deCnName} (${cand.itemIdent || cand.deIdentifier})`}
                    onClick={() => confirmCandidate(row, cand, idx)}
                  >
                    <span class="truncate">{cand.deCnName}</span>
                    <span class="shrink-0 font-mono text-[10px] proc-ink-3 proc-tabular">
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
      title: '限定词',
      key: 'qualifiers',
      width: compact ? 118 : 136,
      render: row => {
        if (row.included === '0') {
          return <span class="text-xs proc-ink-3">—</span>;
        }
        const dqIds = row.dqIdsJson || [];
        const dqNames = row.dqNamesJson || [];
        return (
          <div class="min-w-0 flex flex-wrap items-center gap-1" onClick={e => e.stopPropagation()}>
            {dqIds.map((dqId, idx) => {
              const dqObj = dqById.value[String(dqId)];
              const label = dqNames[idx] || dqObj?.cnName || String(dqId);
              return (
                <span
                  key={String(dqId)}
                  class="proc-pill proc-pill-accent max-w-[104px] cursor-pointer gap-1 !px-1.5 !py-0 !text-[11px]"
                  title={`${label}${dqObj?.identifier ? ` (${dqObj.identifier})` : ''}（点击编辑限定词）`}
                  onClick={e => openInlinePicker(row, 'DQ', e)}
                >
                  <span class="truncate">{label}</span>
                  <button
                    type="button"
                    class="inline-flex cursor-pointer items-center border-0 bg-transparent p-0 text-current opacity-70 hover:opacity-100"
                    aria-label={`移除限定词 ${label}`}
                    onClick={e => {
                      e.stopPropagation();
                      handleToggleDq(row, dqId);
                    }}
                  >
                    ×
                  </button>
                </span>
              );
            })}
            {dqIds.length < 2 && (
              <button
                type="button"
                class="proc-inline-editable !m-0 !px-2 !py-0.5 text-[11.5px] proc-ink-3"
                title="为此字段挂载限定词（快捷键 Q）"
                onClick={e => openInlinePicker(row, 'DQ', e)}
              >
                <span>{dqIds.length === 0 ? '+ 添加' : '+'}</span>
              </button>
            )}
          </div>
        );
      }
    },
    {
      title: '标准数据项',
      key: 'dataItem',
      minWidth: compact ? 184 : 200,
      render: row => {
        if (row.included === '0') {
          const currentReason = parseExcludeReasonTag(row);
          return (
            <div class="flex flex-wrap items-center gap-2 text-xs" onClick={e => e.stopPropagation()}>
              <span class="proc-ink-3">不对标 · {currentReason}</span>
              <NDropdown
                trigger="click"
                options={EXCLUDE_REASON_PRESETS.map(r => ({ label: r, key: r }))}
                onSelect={key => updateExcludedReason(row, String(key))}
              >
                <button
                  type="button"
                  class="cursor-pointer border-0 bg-transparent p-0 text-[11.5px] proc-ink-3 underline-offset-2 hover:proc-ink-1 hover:underline"
                >
                  修改原因
                </button>
              </NDropdown>
              <button
                type="button"
                class="cursor-pointer border-0 bg-transparent p-0 text-[11.5px] font-medium text-[var(--proc-accent)] hover:underline"
                onClick={() => toggleColumnIncluded(row, true)}
              >
                恢复
              </button>
            </div>
          );
        }

        if (row.stdApprovalStatus === 'PENDING_APPROVAL') {
          return <span class="text-xs proc-ink-3">待审批生效</span>;
        }

        const rec = getColRecommend(row);
        const tier = resolveColTier(row);
        const csLabel = row.codeSetId ? resolveCodeSetDisplay(row) : '';

        if (row.deId == null || tier === 'NEED_CONFIRM') {
          return (
            <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden">
              <div class="flex items-center gap-1.5">{renderInlineStatusMeta(row)}</div>
              {rec?.conflictAlert && (
                <span class="truncate text-[11px] font-medium text-rose-700 dark:text-rose-400" title={rec.conflictAlert}>
                  {sanitizeAlignReason(rec.conflictAlert)}
                </span>
              )}
            </div>
          );
        }

        const itemName = resolveItemDisplayName(row);
        const targetIdent = row.targetColName || formatItemIdentForCol(row);
        const rawTags = (rec?.evidenceTags?.length ? rec.evidenceTags : row.evidenceTagsJson) || [];
        const cleanTags = sanitizeEvidenceTags(rawTags);
        const cleanReason = sanitizeAlignReason(row.alignReason);

        return (
          <div class="min-w-0 flex flex-col gap-0.5 overflow-hidden">
            {/* 第一行：最终合成标准数据项中文名 + 简洁核验状态点 */}
            <div class="min-w-0 flex items-center gap-2">
              <span class="truncate text-[12.5px] font-medium proc-ink-1" title={itemName}>
                {itemName}
              </span>
              {renderInlineStatusMeta(row)}
            </div>
            {/* 第二行：落地目标列名与类型（仅在有真实依据/冲突时附加微标签，彻底静音套话） */}
            <div class="min-w-0 flex flex-wrap items-center gap-1.5 text-[11px]">
              {targetIdent && <span class="truncate font-mono proc-ink-2">{targetIdent}</span>}
              {!compact && row.targetDataType && (
                <span class="shrink-0 font-mono text-[10.5px] proc-ink-3">{row.targetDataType}</span>
              )}
              {cleanTags.length > 0 ? (
                <AlignEvidenceCapsules tags={cleanTags} conflictAlert={rec?.conflictAlert || ''} maxVisible={2} />
              ) : cleanReason ? (
                <span class="truncate proc-ink-3" title={cleanReason}>
                  · {cleanReason}
                </span>
              ) : null}
              {compact && (
                <>
                  <span class="proc-ink-3">·</span>
                  <button
                    type="button"
                    class="cursor-pointer truncate border-0 bg-transparent p-0 text-[11px] text-[var(--proc-accent)] hover:underline"
                    onClick={e => {
                      e.stopPropagation();
                      openInlinePicker(row, 'CODESET', e);
                    }}
                  >
                    {csLabel ? `码表：${csLabel}` : '+ 码表'}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      }
    }
  ];

  // 全宽模式独立展示「代码集与清洗」列
  if (!compact) {
    cols.push({
      title: '代码集与清洗',
      key: 'codeAndClean',
      width: 148,
      render: row => {
        if (row.included === '0') {
          return <span class="text-xs proc-ink-3">—</span>;
        }
        const ruleCnt = (row.cleanRulesJson || []).length;
        const suggestCnt = getColRecommend(row)?.cleaningSuggestions?.length || 0;
        const csLabel = row.codeSetId ? resolveCodeSetDisplay(row) : '';
        const dictRel = row.sourceColumnId ? sourceDictRelByColId.value[String(row.sourceColumnId)] : null;
        return (
          <div class="flex min-w-0 flex-col gap-0.5 overflow-hidden" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              class={`max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left text-xs transition-colors hover:text-[var(--proc-accent)] ${
                row.codeSetId ? 'font-medium proc-ink-1' : 'proc-ink-3'
              }`}
              title={csLabel ? `${csLabel}（点击更换代码集）` : '点击绑定标准代码集'}
              onClick={e => openInlinePicker(row, 'CODESET', e)}
            >
              {csLabel || '+ 绑定代码集'}
            </button>
            {(ruleCnt > 0 || suggestCnt > 0 || dictRel) && (
              <div class="flex items-center gap-1.5 text-[11px]">
                {ruleCnt > 0 && <span class="font-medium text-[var(--proc-accent)]">清洗 {ruleCnt} 步</span>}
                {suggestCnt > 0 && ruleCnt === 0 && (
                  <span class="font-medium text-amber-700 dark:text-amber-400">建议 +{suggestCnt}</span>
                )}
                {dictRel && (
                  <span class="truncate proc-ink-3" title={dictRel.sourceSetName}>
                    来源字典
                  </span>
                )}
              </div>
            )}
          </div>
        );
      }
    });
  }

  // 极简清爽操作列（无 fixed 悬浮遮挡，仅待复核突出「确认」，其余操作以柔和图标收纳）
  cols.push({
    title: '操作',
    key: 'actions',
    width: compact ? 108 : 110,
    align: 'right',
    render: row => {
      const excluded = row.included === '0';
      const tier = resolveColTier(row);
      const q = getColQuality(row);
      const isHighNull = !excluded && q.effectiveNullRate != null && q.effectiveNullRate >= 90;

      return (
        <div class="inline-flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
          {!excluded && tier === 'SOFT_REVIEW' && (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <button
                    type="button"
                    class="inline-flex h-6.5 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-md border-0 bg-[var(--proc-accent-soft)] px-2 text-[11.5px] font-semibold text-[var(--proc-accent)] transition-opacity hover:opacity-85"
                    onClick={() => confirmSoftReviewColumn(row)}
                  >
                    确认
                  </button>
                ),
                default: () => '确认该字段自动对标无误（快捷键 Enter）'
              }}
            </NTooltip>
          )}
          {isHighNull && (
            <button
              type="button"
              class="inline-flex h-6.5 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-md border-0 bg-[var(--proc-warn-soft)] px-2 text-[11.5px] font-medium text-amber-800 transition-opacity hover:opacity-85 dark:text-amber-300"
              onClick={() => toggleColumnIncluded(row, false)}
            >
              不对标
            </button>
          )}
          {excluded && (
            <button
              type="button"
              class="inline-flex h-6.5 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-md border-0 bg-transparent px-1.5 text-[11.5px] font-medium text-[var(--proc-accent)] hover:bg-[var(--proc-accent-soft)]"
              onClick={() => toggleColumnIncluded(row, true)}
            >
              恢复
            </button>
          )}
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <button
                  type="button"
                  class="proc-row-icon-btn !h-7 !w-7"
                  aria-label="高级配置（清洗规则链、代码值映射、详细探查）"
                  onClick={() => openColumnDrawer(row)}
                >
                  <icon-carbon-settings-adjust class="text-14px" />
                </button>
              ),
              default: () => '高级配置（清洗规则链、代码值映射、详细探查）'
            }}
          </NTooltip>
        </div>
      );
    }
  });

  return cols;
});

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
  if (undoBannerTimer) clearTimeout(undoBannerTimer);
});
</script>

<template>
  <div
    class="relative flex h-full min-h-0 flex-1 flex-col gap-2.5 overflow-hidden bg-[var(--proc-bg-canvas)] px-3.5 py-3 xl:px-5 xl:py-3.5"
  >
    <!-- 单行浮空轻盈筛选与动作条（直接舒展在微灰画布之上，告别旧式双层横栏叠罗汉） -->
    <div class="flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-0.5">
      <!-- 左侧：Linear 风格极简下划线队列标签 + 精巧对标进度数 -->
      <div class="flex flex-wrap items-center gap-4">
        <div class="flex items-center gap-4" role="tablist" aria-label="字段对标复核队列">
          <button
            type="button"
            role="tab"
            :aria-selected="alignFilter === 'ALL'"
            class="proc-queue-tab"
            :class="{ 'is-active': alignFilter === 'ALL' }"
            @click="alignFilter = 'ALL'"
          >
            <span>全部</span>
            <span class="font-mono text-[11px] proc-ink-3 proc-tabular">{{ businessCols.length }}</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="alignFilter === 'SOFT_REVIEW'"
            class="proc-queue-tab"
            :class="{ 'is-active': alignFilter === 'SOFT_REVIEW' }"
            @click="alignFilter = 'SOFT_REVIEW'"
          >
            <span v-if="tierCounts.softReview > 0" class="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
            <span>待复核</span>
            <span
              class="font-mono text-[11px] proc-tabular"
              :class="tierCounts.softReview > 0 ? 'font-semibold text-[var(--proc-accent)]' : 'proc-ink-3'"
            >
              {{ tierCounts.softReview }}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="alignFilter === 'NEED_CONFIRM'"
            class="proc-queue-tab"
            :class="{ 'is-active': alignFilter === 'NEED_CONFIRM' }"
            @click="alignFilter = 'NEED_CONFIRM'"
          >
            <span v-if="tierCounts.needConfirm > 0" class="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
            <span>待确认</span>
            <span
              class="font-mono text-[11px] proc-tabular"
              :class="tierCounts.needConfirm > 0 ? 'font-semibold text-amber-700 dark:text-amber-400' : 'proc-ink-3'"
            >
              {{ tierCounts.needConfirm }}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="alignFilter === 'CONFIRMED'"
            class="proc-queue-tab"
            :class="{ 'is-active': alignFilter === 'CONFIRMED' }"
            @click="alignFilter = 'CONFIRMED'"
          >
            <span>已确认</span>
            <span class="font-mono text-[11px] proc-ink-3 proc-tabular">{{ tierCounts.confirmed }}</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="alignFilter === 'EXCLUDED'"
            class="proc-queue-tab"
            :class="{ 'is-active': alignFilter === 'EXCLUDED' }"
            @click="alignFilter = 'EXCLUDED'"
          >
            <span>不对标</span>
            <span class="font-mono text-[11px] proc-ink-3 proc-tabular">{{ tierCounts.excluded }}</span>
          </button>
        </div>

        <span
          v-if="ddlReady"
          class="hidden text-[11.5px] text-amber-700 2xl:inline dark:text-amber-400"
          title="当前标准表已物理创建，若调整了数据元或增减不对标字段，请在第 3 步同步变更表结构"
        >
          · 调整字段后需在第 3 步同步表结构
        </span>
        <span
          v-else-if="inferredModelName"
          class="hidden text-xs proc-ink-3 2xl:inline"
          :title="`已匹配业务模型：${inferredModelName}`"
        >
          · {{ inferredModelName }}
        </span>
      </div>

      <!-- 右侧：浮空搜索胶囊 · 批量确认 · 轻量工具动作 · 按需标准库开关 -->
      <div class="flex flex-wrap items-center gap-1.5">
        <div class="proc-canvas-search w-[184px] xl:w-[216px]">
          <icon-carbon-search class="shrink-0 text-12px proc-ink-3" />
          <input
            v-model="tableKeyword"
            type="text"
            class="min-w-0 flex-1 border-0 bg-transparent text-xs outline-none proc-ink-1 placeholder:text-[var(--proc-ink-3)]"
            placeholder="筛选字段或标准..."
          />
          <button
            v-if="tableKeyword"
            type="button"
            class="inline-flex h-4 w-4 cursor-pointer items-center justify-center border-0 bg-transparent proc-ink-3 hover:proc-ink-1"
            aria-label="清空筛选"
            @click="tableKeyword = ''"
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </div>

        <button
          v-if="tierCounts.softReview > 0"
          type="button"
          class="inline-flex h-[30px] cursor-pointer items-center gap-1 rounded-full border-0 bg-[var(--proc-accent-soft)] px-3 text-xs font-semibold text-[var(--proc-accent)] transition-opacity hover:opacity-85"
          @click="batchConfirmAllSoftReview"
        >
          <icon-carbon-checkmark class="text-13px" />
          <span>确认待复核 ({{ tierCounts.softReview }})</span>
        </button>

        <span class="mx-0.5 hidden h-4 w-px bg-[var(--proc-border-strong)] lg:inline-block" />

        <button
          type="button"
          class="proc-ghost-btn !h-[30px] !text-xs"
          :disabled="profileTriggering"
          title="扫描全表计算精确空值率与分布统计"
          @click="triggerLiveProfile"
        >
          <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': profileTriggering }" />
          <span>全量探查</span>
        </button>
        <button type="button" class="proc-ghost-btn !h-[30px] !text-xs" @click="sampleModalShow = true">
          <icon-carbon-list class="text-13px" />
          <span>脱敏样例</span>
        </button>
        <button
          type="button"
          class="proc-ghost-btn !h-[30px] !text-xs"
          :disabled="recommending"
          @click="runSmartAutoAlign(true)"
        >
          <icon-carbon-flash class="text-13px" />
          <span>{{ recommending ? '计算中...' : '重新对标' }}</span>
        </button>
        <button
          type="button"
          class="proc-ghost-btn !h-[30px] !rounded-full !px-2.5 !text-xs"
          :class="{ 'is-active': catalogDockOpen }"
          title="按需展开或收起右侧标准库速查面板（快捷键 \）"
          @click="handleToggleCatalogDock"
        >
          <icon-carbon-catalog class="text-13px" />
          <span>标准库</span>
        </button>
      </div>
    </div>

    <!-- 主画布容器：左侧浮空圆角数据表纸面 + 按需右侧独立浮空标准库速查卡 -->
    <div class="flex min-h-0 flex-1 gap-3 overflow-hidden">
      <div class="proc-elevated-sheet flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <!-- 高空值字段智能提醒条（仅检测到空值率 >=90% 或全空列时浮现） -->
        <div
          v-if="highNullSummary.high90 > 0"
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-4 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <div class="flex flex-wrap items-center gap-2">
            <icon-carbon-warning-alt class="shrink-0 text-14px" />
            <span>
              检测到
              <strong v-if="highNullSummary.fullNull > 0">{{ highNullSummary.fullNull }} 列全空 (100%)</strong>
              <template v-if="highNullSummary.fullNull > 0 && highNullSummary.high90 > highNullSummary.fullNull">
                、
              </template>
              <strong v-if="highNullSummary.high90 > highNullSummary.fullNull">
                {{ highNullSummary.high90 - highNullSummary.fullNull }} 列空值 ≥ 90%
              </strong>
              ，可直接设为「不对标」以精简目标标准表。
            </span>
            <span class="proc-pill proc-pill-neutral !py-0 !text-[10.5px]">
              {{
                highNullSummary.source === 'PROFILE'
                  ? `全量探查 ${highNullSummary.scannedRows.toLocaleString()} 行`
                  : `即时抽样 ${highNullSummary.scannedRows} 行`
              }}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              v-if="highNullSummary.fullNull > 0"
              type="button"
              class="proc-tool-btn !h-6.5 !px-2 !text-xs"
              @click="batchExcludeByNullThreshold(100)"
            >
              一键排除全空列 ({{ highNullSummary.fullNull }})
            </button>
            <NDropdown
              trigger="click"
              :options="batchExcludeDropdownOptions"
              @select="key => batchExcludeByNullThreshold(Number(key))"
            >
              <button type="button" class="proc-tool-btn !h-6.5 !px-2 !text-xs">
                <span>按空值阈值排除</span>
                <icon-carbon-chevron-down class="text-12px" />
              </button>
            </NDropdown>
          </div>
        </div>

        <!-- 新标准报批中提醒 -->
        <div
          v-if="tierCounts.pending > 0"
          class="flex shrink-0 items-center gap-2 border-b border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-4 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            当前有
            <strong>{{ tierCounts.pending }}</strong>
            个字段关联了待审批的新数据元或限定词，可先暂存草稿；审批通过后将自动生效。
          </span>
        </div>

        <NSpin
          :show="profileLoading || recommending"
          class="min-h-0 flex flex-1 flex-col overflow-hidden"
          content-class="min-h-0 flex flex-1 flex-col overflow-hidden"
        >
          <NDataTable
            :columns="overviewColumns"
            :data="filteredBusinessCols"
            :row-key="row => row.sourceColName"
            :bordered="false"
            :flex-height="true"
            :scroll-x="catalogDockOpen ? 922 : 1170"
            :theme-overrides="tableThemeOverrides"
            size="small"
            class="align-overview-table min-h-0 flex-1"
            :row-props="
              row => ({
                class: [
                  row.sourceColName === activeColKey ? 'align-active-row' : '',
                  row.included === '0' ? 'align-excluded-row' : ''
                ]
                  .filter(Boolean)
                  .join(' '),
                onClick: () => {
                  activeColKey = row.sourceColName;
                }
              })
            "
          />
        </NSpin>
      </div>

      <StdCatalogDockPanel
        v-if="catalogDockOpen"
        :active-column="selectedColumn"
        :active-recommend="selectedColRecommend"
        :de-index="deIndex"
        :dq-index="dqIndex"
        :code-set-index="codeSetIndex"
        :code-set-by-id="codeSetById"
        @close="handleToggleCatalogDock"
        @apply-de="deId => selectedColumn && handleSelectDe(selectedColumn, deId)"
        @apply-candidate="(cand, idx) => selectedColumn && confirmCandidate(selectedColumn, cand, idx)"
        @toggle-dq="dqId => selectedColumn && handleToggleDq(selectedColumn, dqId)"
        @apply-code-set="csId => selectedColumn && handleSelectCodeSet(selectedColumn, csId)"
        @request-new-de="openNewDeDrawer(selectedColumn)"
        @request-new-dq="openNewDqDrawer(selectedColumn)"
      />
    </div>

    <!-- 5 秒底部浮动撤销条 -->
    <Transition name="fade">
      <div
        v-if="undoBannerMsg"
        class="proc-popover-surface fixed bottom-5 left-1/2 z-[2100] flex -translate-x-1/2 items-center gap-3 px-4 py-2 text-xs"
      >
        <span class="proc-ink-1">{{ undoBannerMsg }}</span>
        <button
          type="button"
          class="inline-flex h-6.5 cursor-pointer items-center rounded-md border-0 bg-[var(--proc-accent-soft)] px-2.5 text-xs font-semibold text-[var(--proc-accent)] hover:opacity-85"
          @click="performUndo"
        >
          撤销 (Ctrl+Z)
        </button>
      </div>
    </Transition>

    <!-- 单实例共享行内检索浮层 -->
    <StdInlinePickerPopover
      v-model:show="inlinePickerShow"
      :mode="inlinePickerMode"
      :anchor-rect="inlinePickerAnchor"
      :active-column="inlinePickerColumn"
      :active-recommend="inlinePickerColumn ? getColRecommend(inlinePickerColumn) : null"
      :de-index="deIndex"
      :dq-index="dqIndex"
      :code-set-index="codeSetIndex"
      :code-set-by-id="codeSetById"
      :recent-de-ids="recentDeIds"
      :recent-dq-ids="recentDqIds"
      :is-dark="themeStore.darkMode"
      @select-de="deId => inlinePickerColumn && handleSelectDe(inlinePickerColumn, deId)"
      @apply-candidate="(cand, idx) => inlinePickerColumn && confirmCandidate(inlinePickerColumn, cand, idx)"
      @toggle-dq="dqId => inlinePickerColumn && handleToggleDq(inlinePickerColumn, dqId)"
      @clear-dqs="inlinePickerColumn && handleSelectDqs(inlinePickerColumn, [])"
      @select-code-set="csId => inlinePickerColumn && handleSelectCodeSet(inlinePickerColumn, csId)"
      @request-new-de="openNewDeDrawer(inlinePickerColumn)"
      @request-new-dq="openNewDqDrawer(inlinePickerColumn)"
    />

    <!-- 右侧单字段高级配置抽屉 -->
    <NDrawer v-model:show="configDrawerShow" width="min(660px, 94vw)" placement="right">
      <NDrawerContent v-if="selectedColumn" closable :native-scrollbar="false">
        <template #header>
          <div class="w-full flex items-center justify-between gap-3 pr-4">
            <div class="min-w-0 flex items-center gap-2">
              <span class="text-sm font-semibold font-mono proc-ink-1">
                {{ selectedColumn.sourceColName }}
              </span>
              <span class="proc-pill proc-pill-neutral !py-0 !text-[11px] font-mono">
                {{ selectedColumn.sourceDataType }}
              </span>
              <span v-if="resolveMeaningfulComment(selectedColumn)" class="truncate text-xs proc-ink-3">
                {{ resolveMeaningfulComment(selectedColumn) }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <span class="mr-1 text-xs font-mono proc-ink-3 proc-tabular">
                {{ selectedColIndex >= 0 ? selectedColIndex + 1 : 1 }} / {{ filteredBusinessCols.length || 1 }}
              </span>
              <button
                type="button"
                class="proc-ghost-btn !h-6.5 !px-2 !text-xs"
                :disabled="selectedColIndex <= 0"
                @click="stepColumn(-1)"
              >
                上一列
              </button>
              <button
                type="button"
                class="proc-ghost-btn !h-6.5 !px-2 !text-xs"
                :disabled="selectedColIndex < 0 || selectedColIndex >= filteredBusinessCols.length - 1"
                @click="stepColumn(1)"
              >
                下一列
              </button>
            </div>
          </div>
        </template>

        <div class="proc-studio-scope flex flex-col gap-4" :class="{ 'is-dark': themeStore.darkMode }">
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

          <div
            v-if="selectedColRecommend?.candidates?.length && selectedColumn.stdApprovalStatus !== 'PENDING_APPROVAL'"
            class="proc-recessed p-3.5"
          >
            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold proc-ink-1">推荐标准数据项（点选即生效）</span>
              <span v-if="selectedColRecommend.consensusSummary" class="text-xs text-emerald-700 dark:text-emerald-400">
                {{ sanitizeAlignReason(selectedColRecommend.consensusSummary) }}
              </span>
            </div>
            <div
              v-if="selectedColRecommend.conflictAlert"
              class="mb-2.5 rounded-lg border border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              {{ sanitizeAlignReason(selectedColRecommend.conflictAlert) }}
            </div>
            <div class="grid grid-cols-1 gap-2">
              <button
                v-for="(cand, idx) in selectedColRecommend.candidates.slice(0, 3)"
                :key="`${cand.deId}_${(cand.dqIds || []).join(',')}`"
                type="button"
                class="w-full flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors"
                :class="
                  String(selectedColumn.deId) === String(cand.deId) && sameIdList(selectedColumn.dqIdsJson, cand.dqIds)
                    ? 'border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)]'
                    : 'border-[var(--proc-border)] bg-[var(--proc-bg-surface)] hover:border-[var(--proc-accent-border)]'
                "
                @click="confirmCandidate(selectedColumn, cand, idx)"
              >
                <div class="min-w-0 flex flex-col gap-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span
                      v-for="dq in cand.dqNames || []"
                      :key="dq"
                      class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[11px]"
                    >
                      {{ dq }}
                    </span>
                    <span class="text-xs font-semibold proc-ink-1">{{ cand.deCnName }}</span>
                    <span class="font-mono text-[11.5px] proc-ink-3">{{ cand.itemIdent || cand.deIdentifier }}</span>
                  </div>
                  <AlignEvidenceCapsules :tags="sanitizeEvidenceTags(cand.evidenceTags || [])" :max-visible="3" />
                  <span class="text-xs proc-ink-2">{{ sanitizeAlignReason(cand.matchReason) }}</span>
                </div>
                <span
                  class="proc-pill shrink-0 font-mono font-semibold proc-tabular"
                  :class="cand.confidenceScore >= 88 ? 'proc-pill-ok' : 'proc-pill-neutral'"
                >
                  {{ Math.round(cand.confidenceScore) }}%
                </span>
              </button>
            </div>
          </div>

          <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3.5">
            <div
              v-if="selectedColDictRel"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] px-3 py-2 text-xs"
            >
              <div class="min-w-0 flex flex-col gap-0.5">
                <span class="font-medium proc-ink-1">来源字典代码集：{{ selectedColDictRel.sourceSetName }}</span>
                <span class="text-[11.5px] proc-ink-2">{{ selectedColDictRel.matchReason }}</span>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  v-if="selectedColDictRel.confirmStatus !== 'CONFIRMED'"
                  type="button"
                  class="proc-tool-btn is-active !h-6.5 !px-2 !text-xs"
                  @click="handleConfirmColDictRel(selectedColDictRel)"
                >
                  确认关联
                </button>
                <button
                  type="button"
                  class="proc-tool-btn !h-6.5 !px-2 !text-xs text-rose-700 dark:text-rose-400"
                  @click="handleRejectColDictRel(selectedColDictRel)"
                >
                  取消关联
                </button>
              </div>
            </div>

            <NFormItem label="标准代码集与代码值转换">
              <div class="w-full flex flex-col gap-2">
                <NSelect
                  filterable
                  clearable
                  :value="selectedColumn.codeSetId ?? null"
                  :options="codeSetOptions"
                  placeholder="选择标准代码集，或点击下方智能匹配"
                  @update:value="val => handleSelectCodeSet(selectedColumn!, val)"
                />

                <div class="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    class="proc-tool-btn is-active !h-7 !text-xs"
                    :disabled="colDiscovering"
                    @click="handleDiscoverSelectedColCodeSets"
                  >
                    {{ colDiscovering ? '匹配中...' : '智能匹配代码集' }}
                  </button>
                  <button
                    type="button"
                    class="proc-tool-btn !h-7 !text-xs"
                    @click="openCodeMapWorkbench(selectedColumn)"
                  >
                    代码值映射配置
                  </button>
                  <button
                    type="button"
                    class="proc-tool-btn !h-7 !text-xs"
                    :disabled="dictRelLoading"
                    @click="handleDiscoverTableSourceDicts"
                  >
                    {{ dictRelLoading ? '匹配中...' : '匹配来源字典' }}
                  </button>
                </div>

                <div
                  v-if="colDiscoverResult?.candidates?.length"
                  class="rounded-lg border border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] p-2.5"
                >
                  <div class="mb-1.5 flex items-center justify-between text-xs proc-ink-1">
                    <span class="font-semibold">推荐标准代码集（前 {{ colDiscoverResult.candidates.length }} 项）</span>
                    <button
                      type="button"
                      class="cursor-pointer border-0 bg-transparent text-xs proc-ink-2 hover:underline"
                      @click="colDiscoverResult = null"
                    >
                      收起
                    </button>
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <button
                      v-for="(cand, idx) in colDiscoverResult.candidates"
                      :key="String(cand.codeSetId)"
                      type="button"
                      class="flex cursor-pointer flex-col gap-0.5 rounded-md border bg-[var(--proc-bg-surface)] px-2.5 py-1.5 text-left transition-colors hover:border-[var(--proc-accent)]"
                      :class="
                        String(selectedColumn.codeSetId ?? '') === String(cand.codeSetId)
                          ? 'border-[var(--proc-accent)]'
                          : 'border-[var(--proc-border)]'
                      "
                      @click="cand.codeSetId && handleSelectCodeSet(selectedColumn!, cand.codeSetId)"
                    >
                      <div class="flex items-center justify-between gap-2 text-xs font-medium proc-ink-1">
                        <span class="truncate">
                          #{{ idx + 1 }}
                          <span class="font-mono">{{ cand.codeSetCode }}</span>
                          · {{ cand.codeSetName }}
                        </span>
                        <span class="shrink-0 font-mono text-[var(--proc-accent)] proc-tabular">
                          {{ cand.totalScore }}分
                        </span>
                      </div>
                      <span class="truncate text-[11.5px] proc-ink-2">{{ cand.matchReason }}</span>
                    </button>
                  </div>
                </div>

                <div v-if="selectedColumn.codeSetId" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <NSelect
                    v-model:value="selectedColumn.unmatchedCodePolicy"
                    size="small"
                    clearable
                    placeholder="未匹配代码处理策略（默认继承代码集）"
                    :options="[
                      { label: '转入问题库并登记待补码', value: 'DIRTY_ISOLATE' },
                      { label: '保留原值继续观察', value: 'KEEP_RAW' },
                      { label: '映射为默认标准代码', value: 'FALLBACK_CODE' }
                    ]"
                  />
                  <NInput
                    v-if="selectedColumn.unmatchedCodePolicy === 'FALLBACK_CODE'"
                    v-model:value="selectedColumn.fallbackCodeValue"
                    size="small"
                    placeholder="填写默认标准代码值（如 9 或 99）"
                    class="font-mono"
                  />
                </div>
              </div>
            </NFormItem>

            <NFormItem label="字段清洗规则链">
              <div class="w-full flex flex-col gap-2">
                <div class="proc-recessed flex items-center justify-between gap-2 px-3 py-2">
                  <div class="flex flex-wrap gap-1.5">
                    <template v-if="(selectedColumn.cleanRulesJson || []).length">
                      <span
                        v-for="(r, idx) in selectedColumn.cleanRulesJson"
                        :key="`${idx}_${r.ruleCode}`"
                        class="proc-pill proc-pill-accent !py-0 !text-[11px]"
                      >
                        {{ idx + 1 }}. {{ r.ruleName || r.ruleCode }}
                      </span>
                    </template>
                    <span v-else class="text-xs proc-ink-3">暂未配置清洗规则</span>
                  </div>
                  <button
                    type="button"
                    class="proc-tool-btn !h-6.5 !px-2.5 !text-xs"
                    @click="openRuleDrawer(selectedColumn)"
                  >
                    配置规则链
                  </button>
                </div>

                <div
                  v-if="selectedColRecommend?.cleaningSuggestions?.length"
                  class="rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] p-2.5"
                >
                  <div class="mb-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">质量异常清洗建议</div>
                  <div class="flex flex-col gap-1.5">
                    <div
                      v-for="s in selectedColRecommend.cleaningSuggestions"
                      :key="s.ruleCode"
                      class="flex items-center justify-between gap-2 rounded-md border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2.5 py-1.5 text-xs"
                    >
                      <div class="min-w-0 flex flex-col">
                        <span class="font-medium proc-ink-1">{{ s.ruleName }}</span>
                        <span class="text-[11.5px] proc-ink-3">{{ s.reason }}</span>
                      </div>
                      <button
                        type="button"
                        class="proc-tool-btn is-active !h-6.5 !px-2 !text-xs"
                        @click="addCleaningSuggestionToSelected(s)"
                      >
                        添加
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </NFormItem>
          </NForm>

          <div class="border-t border-[var(--proc-border)] pt-3.5">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold proc-ink-1">字段探查统计</span>
              <button
                type="button"
                class="proc-ghost-btn !h-6.5 !px-2 !text-xs"
                :disabled="profileTriggering"
                @click="triggerLiveProfile"
              >
                <icon-carbon-renew class="text-12px" :class="{ 'animate-spin': profileTriggering }" />
                <span>刷新全量探查</span>
              </button>
            </div>
            <ColumnProfileCard :column="selectedColProfile" :std-max-length="selectedDeMaxLen" />
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 来源表动态脱敏样例 -->
    <NModal v-model:show="sampleModalShow" preset="card" title="来源表脱敏样例预览" class="max-w-[94vw] w-[980px]">
      <TableSampleTab v-if="tableDetail" :table-detail="tableDetail" />
      <NEmpty v-else description="请先选择来源表以查看脱敏样例" class="py-10" />
    </NModal>

    <!-- 历史对标一致性提醒弹窗 -->
    <ProcAlignConflictModal
      v-model:show="conflictModalShow"
      :conflict="currentConflict"
      @adopt-consensus="handleAdoptConsensus"
      @confirm-exception="handleConfirmException"
      @ignore="handleIgnoreConflict"
    />

    <!-- 字段清洗规则链抽屉 -->
    <ProcCleanRuleChainDrawer v-model:show="ruleDrawerShow" :column="ruleDrawerCol" @save="handleSaveRuleChain" />

    <!-- 代码值映射工作台抽屉 -->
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

    <!-- 标准数据元 / 限定词新建报批抽屉 -->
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

/* 使用完全不透明的 --proc-row-active 彻底消除深浅双主题选中行透字问题 */
:deep(.align-overview-table .align-active-row td) {
  background-color: var(--proc-row-active) !important;
}

:deep(.align-overview-table .align-excluded-row td) {
  opacity: 0.56;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 180ms ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
