<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import {
  fetchConfirmStdColumnMapping,
  fetchDiscoverCodeSets,
  fetchExemptStdColumnMapping,
  fetchGetTableClassificationResults,
  fetchRecommendTableColumnMappings,
  fetchStdCodeSets,
  fetchStdDataElements,
  fetchStdQualifiers,
  fetchStdTableColumnCompliance,
  fetchTriggerClassificationScan,
  fetchUnbindStdColumnMapping
} from '@/service/api/governance';
import {
  fetchAckColumnSourceComment,
  fetchResetColumnComment,
  fetchUpdateColumnBusinessMeaning,
  fetchUpdateColumnComment,
  fetchUpdateColumnGovernance
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { COMPLIANCE_STATUS_MAP, MAPPING_SOURCE_LABEL_MAP } from '@/views/governance/standard/components/std-constants';
import CodeMappingWorkbenchDrawer from '@/views/governance/standard/components/code-mapping-workbench-drawer.vue';
import { formatColumnType } from '../utils';
import BusinessMeaningCell from './business-meaning-cell.vue';
import ColumnCommentImportModal from './column-comment-import-modal.vue';
import CommentInlineCell from './comment-inline-cell.vue';

defineOptions({ name: 'TableColumnsTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const router = useRouter();
const { hasAuth } = useAuth();
const { options: fieldCategoryOptions, record: fieldCategoryRecord } = useDict('meta_ga_field_category', true);
const { options: sensitivityCategoryOptions, record: sensitivityCategoryRecord } = useDict(
  'meta_ga_sensitivity_category',
  true
);

const canEdit = computed(() => hasAuth('metadata:catalog:edit'));
const canMapColumn = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:edit']));
const canUnbindColumn = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:remove']));

type ColumnFilterMode = 'ALL' | 'UNMAPPED' | 'SUGGESTED' | 'MODIFIED' | 'EMPTY' | 'DRIFT';

const keyword = ref('');
const filterMode = ref<ColumnFilterMode>('ALL');
const savingColId = ref<string | null>(null);
const savingMeaningColId = ref<string | null>(null);
const scanningTable = ref(false);
const recommending = ref(false);
const batchAdopting = ref(false);
const actionColId = ref<string | null>(null);
const triggerLineageScan = ref(false);
const importModalVisible = ref(false);

const complianceMap = ref<Record<string, Api.GovernanceStandard.StdColumnComplianceVo>>({});
const candidatesMap = ref<Record<string, Api.GovernanceStandard.StdAlignCandidateItem[]>>({});
const recognitionMap = ref<Record<string, Api.Metadata.ClassificationResult>>({});

// 懒加载已发布标准词典（仅首次打开选标弹窗时请求）
const stdDictsLoaded = ref(false);
const stdDictsLoading = ref(false);
const deList = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const dqList = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const csList = ref<Api.GovernanceStandard.StdCodeSet[]>([]);

const deOptions = computed(() =>
  deList.value.map(de => ({
    label: `${de.internalId} · ${de.cnName}${de.identifier ? ` (${de.identifier})` : ''}`,
    value: de.deId
  }))
);
const dqOptions = computed(() =>
  dqList.value.map(dq => ({
    label: `${dq.internalId} · ${dq.cnName}${dq.identifier ? ` (${dq.identifier})` : ''}`,
    value: dq.dqId
  }))
);
const csOptions = computed(() =>
  csList.value.map(cs => ({
    label: `${cs.codeSetCode} · ${cs.codeSetName}`,
    value: cs.codeSetId
  }))
);

async function ensureStdDictsLoaded() {
  if (stdDictsLoaded.value || stdDictsLoading.value) return;
  stdDictsLoading.value = true;
  try {
    const [deRes, dqRes, csRes] = await Promise.all([
      fetchStdDataElements({ status: '标准' }),
      fetchStdQualifiers({ status: '标准' }),
      fetchStdCodeSets()
    ]);
    if (!deRes.error && deRes.data) deList.value = deRes.data;
    if (!dqRes.error && dqRes.data) dqList.value = dqRes.data;
    if (!csRes.error && csRes.data) csList.value = csRes.data;
    stdDictsLoaded.value = true;
  } finally {
    stdDictsLoading.value = false;
  }
}

// 分类分级标注弹窗
const govModalVisible = ref(false);
const govSaving = ref(false);
const govForm = reactive<{
  columnId: CommonType.IdType | null;
  columnName: string;
  fieldCategoryCode: string | null;
  sensitivityCategoryCode: string | null;
}>({
  columnId: null,
  columnName: '',
  fieldCategoryCode: null,
  sensitivityCategoryCode: null
});

// 原地标准落标 / 选标改标弹窗
const alignModalVisible = ref(false);
const alignSaving = ref(false);
const alignUnbinding = ref(false);
const codeSetDiscovering = ref(false);
const codeSetDiscoverCandidates = ref<Api.GovernanceStandard.CodeSetDiscoverCandidate[]>([]);
const codeMapDrawerShow = ref(false);
const alignForm = reactive<{
  mappingId: CommonType.IdType | null;
  columnId: CommonType.IdType | null;
  columnName: string;
  columnComment: string;
  currentSource: string;
  confirmStatus: string;
  deId: CommonType.IdType | null;
  dqIdsJson: CommonType.IdType[];
  codeSetId: CommonType.IdType | null;
  remark: string;
  recommendedTop1DeId: CommonType.IdType | null;
  recommendedScore: number | null;
}>({
  mappingId: null,
  columnId: null,
  columnName: '',
  columnComment: '',
  currentSource: '',
  confirmStatus: 'UNMAPPED',
  deId: null,
  dqIdsJson: [],
  codeSetId: null,
  remark: '',
  recommendedTop1DeId: null,
  recommendedScore: null
});

const activeModalCandidates = computed<Api.GovernanceStandard.StdAlignCandidateItem[]>(() => {
  if (!alignForm.columnId) return [];
  return candidatesMap.value[String(alignForm.columnId)] || [];
});

async function loadStdCompliance() {
  const tableId = props.tableDetail?.tableId;
  if (!tableId) {
    complianceMap.value = {};
    recognitionMap.value = {};
    return;
  }
  const [compRes, recRes] = await Promise.allSettled([
    fetchStdTableColumnCompliance(tableId),
    fetchGetTableClassificationResults(tableId)
  ]);

  if (compRes.status === 'fulfilled' && !compRes.value.error && compRes.value.data) {
    const next: Record<string, Api.GovernanceStandard.StdColumnComplianceVo> = {};
    for (const item of compRes.value.data) {
      next[String(item.columnId)] = item;
    }
    complianceMap.value = next;
  } else {
    complianceMap.value = {};
  }

  if (recRes.status === 'fulfilled' && !recRes.value.error && recRes.value.data) {
    const nextRec: Record<string, Api.Metadata.ClassificationResult> = {};
    for (const item of recRes.value.data) {
      const key = String(item.columnId);
      if (!nextRec[key] || (nextRec[key].reviewStatus !== 'PENDING' && item.reviewStatus === 'PENDING')) {
        nextRec[key] = item;
      }
    }
    recognitionMap.value = nextRec;
  } else {
    recognitionMap.value = {};
  }
}

watch(
  () => props.tableDetail.tableId,
  () => {
    candidatesMap.value = {};
    loadStdCompliance();
  }
);

onMounted(loadStdCompliance);

function openQuarantineCenter() {
  router.push({
    path: '/standard/compliance',
    query: {
      tab: 'quarantine',
      tableId: String(props.tableDetail.tableId)
    }
  });
}

function openClassificationCenter(tab: 'ledger' | 'review' = 'review') {
  router.push({
    path: '/governance/classification',
    query: { tab }
  });
}

function openGovModal(col: Api.Metadata.MetaColumn) {
  const comp = complianceMap.value[String(col.columnId)];
  govForm.columnId = col.columnId;
  govForm.columnName = col.columnName;
  govForm.fieldCategoryCode = col.fieldCategoryCode || null;
  govForm.sensitivityCategoryCode = comp?.sensitivityCategoryCode || col.sensitivityCategoryCode || null;
  govModalVisible.value = true;
}

async function handleSaveColumnGov() {
  if (!govForm.columnId) return;
  govSaving.value = true;
  try {
    const { error } = await fetchUpdateColumnGovernance(govForm.columnId, {
      fieldCategoryCode: govForm.fieldCategoryCode || '',
      sensitivityCategoryCode: govForm.sensitivityCategoryCode || ''
    });
    if (!error) {
      window.$message?.success(`字段「${govForm.columnName}」分类分级已更新`);
      govModalVisible.value = false;
      emit('updated');
      loadStdCompliance();
    }
  } finally {
    govSaving.value = false;
  }
}

async function handleRecommendTable() {
  if (!props.tableDetail.tableId) return;
  recommending.value = true;
  try {
    const { data, error } = await fetchRecommendTableColumnMappings(props.tableDetail.tableId);
    if (!error && data) {
      const nextMap: Record<string, Api.GovernanceStandard.StdColumnComplianceVo> = {};
      const nextCandidates: Record<string, Api.GovernanceStandard.StdAlignCandidateItem[]> = {};
      let sugCnt = 0;
      for (const item of data) {
        const key = String(item.columnId);
        nextMap[key] = item;
        if (item.candidates?.length) {
          nextCandidates[key] = item.candidates;
        }
        if (item.confirmStatus === 'SUGGESTED') sugCnt += 1;
      }
      complianceMap.value = nextMap;
      candidatesMap.value = nextCandidates;
      window.$message?.success(
        sugCnt > 0
          ? `智能对标推荐完成，发现 ${sugCnt} 列待审推荐，可直接行内采纳或批量确认`
          : '智能对标推荐完成，当前无新增待审推荐项'
      );
    }
  } finally {
    recommending.value = false;
  }
}

async function openAlignModal(col: Api.Metadata.MetaColumn) {
  const comp = complianceMap.value[String(col.columnId)];
  const cands = candidatesMap.value[String(col.columnId)] || [];
  const top1 = cands[0] || null;
  alignForm.mappingId = comp?.mappingId ?? null;
  alignForm.columnId = col.columnId;
  alignForm.columnName = col.columnName;
  alignForm.columnComment = col.displayComment || col.displayName || col.sourceComment || '';
  alignForm.currentSource = comp?.mappingSource || '';
  alignForm.confirmStatus = comp?.confirmStatus || 'UNMAPPED';
  alignForm.deId = comp?.deId ?? top1?.deId ?? null;
  const resolvedDqs = comp?.dqIdsJson?.length ? comp.dqIdsJson : comp?.dqId ? [comp.dqId] : top1?.dqIds || [];
  alignForm.dqIdsJson = [...resolvedDqs];
  alignForm.codeSetId = comp?.codeSetId ?? top1?.codeSetId ?? null;
  alignForm.remark = '';
  alignForm.recommendedTop1DeId =
    top1?.deId ?? (comp?.confirmStatus === 'SUGGESTED' ? (comp.deId ?? null) : null);
  alignForm.recommendedScore =
    top1?.confidenceScore ?? (comp?.confirmStatus === 'SUGGESTED' ? (comp.confidenceScore ?? null) : null);
  codeSetDiscoverCandidates.value = [];
  alignModalVisible.value = true;
  await ensureStdDictsLoaded();
}

async function handleDiscoverAlignCodeSets() {
  if (!alignForm.columnId) return;
  codeSetDiscovering.value = true;
  try {
    const { data, error } = await fetchDiscoverCodeSets({
      columnId: alignForm.columnId,
      hintName: `${alignForm.columnName} ${alignForm.columnComment || ''}`.trim(),
      allowLiveSample: true,
      topK: 3
    });
    if (!error && data) {
      codeSetDiscoverCandidates.value = data.candidates || [];
      if (!data.candidates?.length) {
        window.$message?.info('未在全量标准代码集中找到高匹配推荐');
      }
    }
  } finally {
    codeSetDiscovering.value = false;
  }
}

function applyCandidateToForm(cand: Api.GovernanceStandard.StdAlignCandidateItem) {
  alignForm.deId = cand.deId;
  alignForm.dqIdsJson = cand.dqIds?.length ? [...cand.dqIds] : [];
  alignForm.codeSetId = cand.codeSetId ?? null;
}

async function handleConfirmAlignModal() {
  if (!alignForm.columnId || !alignForm.deId) {
    window.$message?.warning('请选择标准数据元');
    return;
  }
  alignSaving.value = true;
  try {
    const isAcceptTop1 =
      alignForm.recommendedTop1DeId != null && String(alignForm.recommendedTop1DeId) === String(alignForm.deId);
    const { data, error } = await fetchConfirmStdColumnMapping({
      mappingId: alignForm.mappingId,
      columnId: alignForm.columnId,
      deId: alignForm.deId,
      dqId: alignForm.dqIdsJson[0] ?? null,
      dqIdsJson: alignForm.dqIdsJson,
      codeSetId: alignForm.codeSetId,
      mappingSource: 'MANUAL',
      triggerLineageSecurityScan: triggerLineageScan.value,
      remark: alignForm.remark.trim() || undefined,
      recommendedTop1DeId: alignForm.recommendedTop1DeId,
      recommendedScore: alignForm.recommendedScore,
      actionType: isAcceptTop1 ? 'ACCEPT_TOP1' : 'MANUAL_OVERRIDE'
    });
    if (!error) {
      window.$message?.success(
        `字段「${alignForm.columnName}」已落标${data?.securityDerived ? '并自动派生安全分类' : ''}`
      );
      alignModalVisible.value = false;
      emit('updated');
      await loadStdCompliance();
    }
  } finally {
    alignSaving.value = false;
  }
}

async function handleQuickAdopt(col: Api.Metadata.MetaColumn, comp: Api.GovernanceStandard.StdColumnComplianceVo) {
  if (!comp.deId) return;
  actionColId.value = String(col.columnId);
  try {
    const dqIds = comp.dqIdsJson?.length ? comp.dqIdsJson : comp.dqId ? [comp.dqId] : [];
    const { data, error } = await fetchConfirmStdColumnMapping({
      mappingId: comp.mappingId,
      columnId: col.columnId,
      deId: comp.deId,
      dqId: dqIds[0] ?? null,
      dqIdsJson: dqIds,
      codeSetId: comp.codeSetId ?? null,
      mappingSource: comp.mappingSource || 'AUTO_RECOMMEND',
      triggerLineageSecurityScan: triggerLineageScan.value,
      recommendedTop1DeId: comp.deId,
      recommendedScore: comp.confidenceScore ?? null,
      actionType: 'ACCEPT_TOP1'
    });
    if (!error) {
      window.$message?.success(
        `字段「${col.columnName}」已采纳落标${data?.securityDerived ? '并自动派生安全分类' : ''}`
      );
      emit('updated');
      await loadStdCompliance();
    }
  } finally {
    actionColId.value = null;
  }
}

async function handleQuickExempt(col: Api.Metadata.MetaColumn, comp: Api.GovernanceStandard.StdColumnComplianceVo) {
  if (!comp.mappingId) return;
  actionColId.value = String(col.columnId);
  try {
    const { error } = await fetchExemptStdColumnMapping(comp.mappingId, '人工标记误报豁免');
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」已标记豁免，后续推荐不再重复提示`);
      await loadStdCompliance();
    }
  } finally {
    actionColId.value = null;
  }
}

async function handleUnbindAlignModal() {
  if (!alignForm.mappingId) return;
  alignUnbinding.value = true;
  try {
    const { error } = await fetchUnbindStdColumnMapping(alignForm.mappingId);
    if (!error) {
      window.$message?.success(`字段「${alignForm.columnName}」已解除标准绑定`);
      alignModalVisible.value = false;
      emit('updated');
      await loadStdCompliance();
    }
  } finally {
    alignUnbinding.value = false;
  }
}

const highConfidenceSuggestedList = computed(() =>
  Object.values(complianceMap.value).filter(
    item => item.confirmStatus === 'SUGGESTED' && item.deId && Number(item.confidenceScore ?? 0) >= 85
  )
);

async function handleBatchAdoptHighConfidence() {
  const targets = highConfidenceSuggestedList.value;
  if (targets.length === 0) return;
  batchAdopting.value = true;
  let ok = 0;
  try {
    for (let i = 0; i < targets.length; i += 1) {
      const comp = targets[i];
      if (!comp.deId) continue;
      const dqIds = comp.dqIdsJson?.length ? comp.dqIdsJson : comp.dqId ? [comp.dqId] : [];
      const isLast = i === targets.length - 1;
      const { error } = await fetchConfirmStdColumnMapping({
        mappingId: comp.mappingId,
        columnId: comp.columnId,
        deId: comp.deId,
        dqId: dqIds[0] ?? null,
        dqIdsJson: dqIds,
        codeSetId: comp.codeSetId ?? null,
        mappingSource: comp.mappingSource || 'AUTO_RECOMMEND',
        triggerLineageSecurityScan: isLast && triggerLineageScan.value,
        recommendedTop1DeId: comp.deId,
        recommendedScore: comp.confidenceScore ?? null,
        actionType: 'ACCEPT_TOP1'
      });
      if (!error) ok += 1;
    }
    if (ok > 0) {
      window.$message?.success(`已批量采纳 ${ok} 列高置信推荐并回写安全分类`);
      emit('updated');
      await loadStdCompliance();
    }
  } finally {
    batchAdopting.value = false;
  }
}

async function handleScanCurrentTable() {
  if (!props.tableDetail.tableId || !props.tableDetail.dsId) return;
  scanningTable.value = true;
  try {
    const { error } = await fetchTriggerClassificationScan({
      scopeType: 'TABLE',
      dsId: props.tableDetail.dsId,
      tableId: props.tableDetail.tableId,
      scanMode: 'SAMPLE',
      sampleRowsLimit: 2000,
      async: false
    });
    if (!error) {
      window.$message?.success('已完成该表敏感字段识别，可点击待审标签前往审核');
      await loadStdCompliance();
    }
  } finally {
    scanningTable.value = false;
  }
}

const allColumns = computed(() => props.tableDetail.columns || []);

const modifiedCount = computed(() => allColumns.value.filter(c => Boolean(c.commentModified)).length);
const emptyCommentCount = computed(() => allColumns.value.filter(c => !(c.displayComment || '').trim()).length);
const commentedCount = computed(() => allColumns.value.length - emptyCommentCount.value);
const meaningCount = computed(() => allColumns.value.filter(c => Boolean((c.businessMeaning || '').trim())).length);
const driftCount = computed(() => allColumns.value.filter(c => c.sourceCommentChanged === '1').length);

function resolveColConfirmStatus(c: Api.Metadata.MetaColumn) {
  const comp = complianceMap.value[String(c.columnId)];
  if (comp?.confirmStatus) return comp.confirmStatus;
  return c.stdDeCode ? 'CONFIRMED' : 'UNMAPPED';
}

const stdConfirmedCount = computed(
  () => allColumns.value.filter(c => resolveColConfirmStatus(c) === 'CONFIRMED').length
);
const suggestedCount = computed(
  () => allColumns.value.filter(c => resolveColConfirmStatus(c) === 'SUGGESTED').length
);
const unmappedCount = computed(
  () => allColumns.value.filter(c => resolveColConfirmStatus(c) === 'UNMAPPED').length
);
const totalOpenDirtyCount = computed(() =>
  Object.values(complianceMap.value).reduce((sum, item) => sum + (item.openDirtyCount || 0), 0)
);

function handleStdPillClick() {
  if (suggestedCount.value > 0) {
    filterMode.value = filterMode.value === 'SUGGESTED' ? 'ALL' : 'SUGGESTED';
  } else if (unmappedCount.value > 0) {
    filterMode.value = filterMode.value === 'UNMAPPED' ? 'ALL' : 'UNMAPPED';
  } else {
    filterMode.value = 'ALL';
  }
}

const filteredColumns = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return allColumns.value.filter(col => {
    const st = resolveColConfirmStatus(col);
    if (filterMode.value === 'UNMAPPED' && st !== 'UNMAPPED') return false;
    if (filterMode.value === 'SUGGESTED' && st !== 'SUGGESTED') return false;
    if (filterMode.value === 'MODIFIED' && !col.commentModified) return false;
    if (filterMode.value === 'EMPTY' && (col.displayComment || '').trim()) return false;
    if (filterMode.value === 'DRIFT' && col.sourceCommentChanged !== '1') return false;
    if (!kw) return true;
    const comp = complianceMap.value[String(col.columnId)];
    return (
      col.columnName.toLowerCase().includes(kw) ||
      (col.displayComment || '').toLowerCase().includes(kw) ||
      (col.sourceComment || '').toLowerCase().includes(kw) ||
      (col.businessMeaning || '').toLowerCase().includes(kw) ||
      (comp?.deCnName || '').toLowerCase().includes(kw) ||
      (comp?.deInternalId || '').toLowerCase().includes(kw) ||
      formatColumnType(col).toLowerCase().includes(kw)
    );
  });
});

async function handleSaveColumnComment(col: Api.Metadata.MetaColumn, comment: string) {
  savingColId.value = String(col.columnId);
  try {
    const { error } = await fetchUpdateColumnComment(col.columnId, comment);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」注释已更新`);
      emit('updated');
    }
  } finally {
    savingColId.value = null;
  }
}

async function handleResetColumnComment(col: Api.Metadata.MetaColumn) {
  savingColId.value = String(col.columnId);
  try {
    const { error } = await fetchResetColumnComment(col.columnId);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」已还原为物理原注释`);
      emit('updated');
    }
  } finally {
    savingColId.value = null;
  }
}

async function handleAckColumnSourceComment(col: Api.Metadata.MetaColumn) {
  savingColId.value = String(col.columnId);
  try {
    const { error } = await fetchAckColumnSourceComment(col.columnId);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」已保留当前注释`);
      emit('updated');
    }
  } finally {
    savingColId.value = null;
  }
}

async function handleSaveColumnMeaning(col: Api.Metadata.MetaColumn, meaning: string) {
  savingMeaningColId.value = String(col.columnId);
  try {
    const { error } = await fetchUpdateColumnBusinessMeaning(col.columnId, meaning);
    if (!error) {
      window.$message?.success(`字段「${col.columnName}」业务含义已更新`);
      emit('updated');
    }
  } finally {
    savingMeaningColId.value = null;
  }
}

function sourceLabel(src?: string) {
  if (!src) return '';
  return MAPPING_SOURCE_LABEL_MAP[src] || src;
}

const columns = computed<DataTableColumns<Api.Metadata.MetaColumn>>(() => [
  {
    key: 'ordinalPosition',
    title: '#',
    width: 48,
    align: 'center'
  },
  {
    key: 'columnName',
    title: '字段名',
    minWidth: 190,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        <span class="text-13px font-600 font-mono">{row.columnName}</span>
        {row.isPk === '1' && (
          <span class="inline-flex shrink-0" title="主键约束">
            <NTag size="tiny" bordered={false} type="warning">
              PK
            </NTag>
          </span>
        )}
        {row.isNullable === '0' && (
          <span class="inline-flex shrink-0" title="非空约束">
            <NTag size="tiny" bordered={false} type="info">
              NN
            </NTag>
          </span>
        )}
      </div>
    )
  },
  {
    key: 'dataType',
    title: '字段类型',
    width: 145,
    render: row => (
      <NTooltip trigger="hover">
        {{
          trigger: () => (
            <span class="text-12px text-slate-600 font-mono dark:text-slate-300">{formatColumnType(row)}</span>
          ),
          default: () => `规范类型：${row.dataType}`
        }}
      </NTooltip>
    )
  },
  {
    key: 'isNullable',
    title: '可空',
    width: 64,
    align: 'center',
    render: row =>
      row.isNullable === '0' ? (
        <span class="text-12px text-slate-700 font-600 dark:text-slate-200">否</span>
      ) : (
        <span class="explorer-muted text-12px">是</span>
      )
  },
  {
    key: 'displayComment',
    title: '字段注释',
    minWidth: 200,
    render: row => (
      <CommentInlineCell
        displayComment={row.displayComment || row.displayName || ''}
        sourceComment={row.sourceComment || ''}
        commentModified={Boolean(row.commentModified)}
        sourceCommentChanged={row.sourceCommentChanged}
        updatedByName={row.commentUpdatedByName || ''}
        updatedTime={row.commentUpdatedTime || ''}
        editable={canEdit.value}
        saving={savingColId.value === String(row.columnId)}
        placeholder="暂无注释"
        onSave={(val: string) => handleSaveColumnComment(row, val)}
        onReset={() => handleResetColumnComment(row)}
        onAckSourceChange={() => handleAckColumnSourceComment(row)}
      />
    )
  },
  {
    key: 'businessMeaning',
    title: '业务含义',
    minWidth: 200,
    render: row => (
      <BusinessMeaningCell
        value={row.businessMeaning || ''}
        editable={canEdit.value}
        saving={savingMeaningColId.value === String(row.columnId)}
        placeholder="点击补充业务理解..."
        onSave={(val: string) => handleSaveColumnMeaning(row, val)}
      />
    )
  },
  {
    key: 'stdCompliance',
    title: '标准落标 / 分类分级 / 异常码值',
    minWidth: 340,
    render: row => {
      const comp = complianceMap.value[String(row.columnId)];
      const rec = recognitionMap.value[String(row.columnId)];
      const status = resolveColConfirmStatus(row);
      const deCode = comp?.deInternalId || row.stdDeCode || '';
      const dqNames = comp?.dqNames?.length ? comp.dqNames : comp?.dqCnName ? [comp.dqCnName] : [];
      const sjxbh = comp?.sjxbh || row.sjxbh || '';
      const fieldCatCode = row.fieldCategoryCode || '';
      const sensCode = comp?.sensitivityCategoryCode || row.sensitivityCategoryCode || '';
      const dirtyCount = comp?.openDirtyCount || 0;
      const isRowBusy = actionColId.value === String(row.columnId);
      const complianceMeta = comp?.complianceStatus ? COMPLIANCE_STATUS_MAP[comp.complianceStatus] : null;
      const hasComplianceWarn = comp?.complianceStatus === 'WARN' || comp?.complianceStatus === 'NON_COMPLIANT';

      return (
        <div class="flex flex-col gap-4px">
          <div class="flex flex-wrap items-center gap-4px">
            {status === 'CONFIRMED' && deCode ? (
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <button
                      type="button"
                      class="explorer-focusable inline-flex cursor-pointer items-center gap-4px border-0 bg-transparent p-0"
                      onClick={() => canMapColumn.value && openAlignModal(row)}
                    >
                      <NTag size="tiny" bordered={false} type="primary">
                        {deCode}
                        {comp?.deCnName ? ` ${comp.deCnName}` : ''}
                      </NTag>
                      {comp?.mappingSource === 'PROC_AUTO' && (
                        <NTag size="tiny" bordered={false} type="info">
                          加工自动
                        </NTag>
                      )}
                      {hasComplianceWarn && complianceMeta && (
                        <NTag size="tiny" bordered={false} type={complianceMeta.type}>
                          {complianceMeta.label}
                        </NTag>
                      )}
                    </button>
                  ),
                  default: () => (
                    <div class="flex flex-col gap-2px text-12px">
                      <div>
                        标准数据元：{deCode} {comp?.deCnName || ''}
                      </div>
                      {dqNames.length > 0 && <div>限定词：{dqNames.join(' / ')}</div>}
                      {comp?.codeSetCode && (
                        <div>
                          代码集：{comp.codeSetCode} {comp.codeSetName || ''}
                        </div>
                      )}
                      {sjxbh && <div>数据项编码：{sjxbh}</div>}
                      {complianceMeta && <div>合规评估：{complianceMeta.label}</div>}
                      {comp?.mappingSource && <div>落标来源：{sourceLabel(comp.mappingSource)}</div>}
                      {comp?.matchReason && <div>说明：{comp.matchReason}</div>}
                      {canMapColumn.value && <div class="mt-2px opacity-75">点击可原地改标或解绑</div>}
                    </div>
                  )
                }}
              </NTooltip>
            ) : status === 'SUGGESTED' && comp && deCode ? (
              <div class="flex flex-wrap items-center gap-4px">
                <NTooltip trigger="hover">
                  {{
                    trigger: () => (
                      <NTag size="tiny" bordered={false} type="warning">
                        推荐: {comp.deCnName || deCode}
                        {comp.confidenceScore != null ? ` ${Math.round(Number(comp.confidenceScore))}%` : ''}
                      </NTag>
                    ),
                    default: () => (
                      <div class="flex flex-col gap-2px text-12px">
                        <div>
                          推荐数据元：{deCode} {comp.deCnName || ''}
                        </div>
                        {dqNames.length > 0 && <div>拆解限定词：{dqNames.join(' / ')}</div>}
                        <div>来源：{sourceLabel(comp.mappingSource)}</div>
                        {comp.matchReason && <div>匹配依据：{comp.matchReason}</div>}
                      </div>
                    )
                  }}
                </NTooltip>
                {canMapColumn.value && (
                  <>
                    <NButton
                      size="tiny"
                      text
                      type="success"
                      loading={isRowBusy}
                      onClick={() => handleQuickAdopt(row, comp)}
                    >
                      采纳
                    </NButton>
                    <NButton
                      size="tiny"
                      text
                      type="default"
                      disabled={isRowBusy}
                      onClick={() => handleQuickExempt(row, comp)}
                    >
                      豁免
                    </NButton>
                    <NButton size="tiny" text type="primary" disabled={isRowBusy} onClick={() => openAlignModal(row)}>
                      更换
                    </NButton>
                  </>
                )}
              </div>
            ) : status === 'EXEMPTED' ? (
              <button
                type="button"
                class="explorer-focusable explorer-muted inline-flex cursor-pointer items-center gap-4px border-0 bg-transparent p-0 text-12px hover:text-primary"
                title="已标记误报豁免，点击可重新选标或解除豁免"
                onClick={() => canMapColumn.value && openAlignModal(row)}
              >
                <NTag size="tiny" bordered={false}>
                  已豁免
                </NTag>
                {canMapColumn.value && <span>重选</span>}
              </button>
            ) : canMapColumn.value ? (
              <button
                type="button"
                class="explorer-focusable explorer-muted cursor-pointer border-0 bg-transparent p-0 text-12px hover:text-primary"
                onClick={() => openAlignModal(row)}
              >
                + 选标
              </button>
            ) : (
              <span class="explorer-muted text-12px">未落标</span>
            )}

            {dqNames.length > 0 && status === 'CONFIRMED' && (
              <NTag size="tiny" bordered={false} type="default">
                {dqNames.join('·')}
              </NTag>
            )}
            {comp?.codeSetCode && (
              <NTag size="tiny" bordered={false} type="success">
                {comp.codeSetCode}
              </NTag>
            )}
          </div>

          <div class="flex flex-wrap items-center gap-4px">
            {fieldCatCode && (
              <NTag size="tiny" bordered={false} type="info">
                {fieldCategoryRecord.value[fieldCatCode] || `分类:${fieldCatCode}`}
              </NTag>
            )}
            {sensCode && (
              <NTag size="tiny" bordered={false} type={sensCode === '01' ? 'default' : 'error'}>
                {sensitivityCategoryRecord.value[sensCode] || `敏感:${sensCode}`}
              </NTag>
            )}
            {rec?.reviewStatus === 'PENDING' && (
              <span class="inline-flex cursor-pointer" onClick={() => openClassificationCenter('review')}>
                <NTag size="tiny" bordered={false} type="warning">
                  待审识别:{rec.ruleName || rec.ruleCode}
                </NTag>
              </span>
            )}
            {dirtyCount > 0 && (
              <span class="inline-flex cursor-pointer" onClick={() => openQuarantineCenter()}>
                <NTag size="tiny" round type="error">
                  异常码值 {dirtyCount}
                </NTag>
              </span>
            )}
            {canEdit.value && (
              <NButton text size="tiny" type="primary" onClick={() => openGovModal(row)}>
                分级标注
              </NButton>
            )}
          </div>
        </div>
      );
    }
  }
]);

const canScanClassification = computed(
  () => hasAuth('metadata:classification:scan') || hasAuth('governance:classification:list')
);

const columnToolOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [];
  if (canScanClassification.value) {
    opts.push({
      key: 'scan',
      label: scanningTable.value ? '敏感字段识别中...' : '敏感字段识别',
      disabled: scanningTable.value
    });
  }
  return opts;
});

function handleColumnToolSelect(key: string | number) {
  if (key === 'scan') {
    handleScanCurrentTable();
  }
}
</script>

<template>
  <section class="explorer-panel flex-col-stretch gap-12px p-16px">
    <!-- 第 1 行：标题 + 覆盖摘要 + 原地智能对标与治理工具 -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-10px">
        <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">字段结构明细</h3>
        <span class="explorer-muted text-12px tabular-nums">
          注释 {{ commentedCount }}/{{ allColumns.length }} · 业务含义 {{ meaningCount }}/{{ allColumns.length }}
        </span>
        <button
          type="button"
          class="explorer-focusable inline-flex cursor-pointer items-center rd-full border-0 bg-primary/10 px-8px py-2px text-12px text-primary font-500 tabular-nums transition-colors hover:bg-primary/16"
          title="点击切换筛选未落标或待审推荐字段"
          @click="handleStdPillClick"
        >
          标准落标 {{ stdConfirmedCount }}/{{ allColumns.length }}
        </button>
        <button
          v-if="totalOpenDirtyCount > 0"
          type="button"
          class="explorer-focusable inline-flex cursor-pointer items-center gap-4px rd-full border-0 bg-rose-500/12 px-8px py-2px text-12px text-rose-600 font-600 tabular-nums transition-colors hover:bg-rose-500/18 dark:text-rose-400"
          title="存在待处置的异常码值隔离项，点击前往码值转码治理处置"
          @click="openQuarantineCenter"
        >
          <span class="h-6px w-6px rd-full bg-rose-500" />
          异常码值 {{ totalOpenDirtyCount }}
        </button>
        <span
          v-if="modifiedCount > 0"
          class="inline-flex items-center gap-5px rd-full bg-amber-500/12 px-8px py-2px text-12px text-amber-700 font-500 tabular-nums dark:bg-amber-400/15 dark:text-amber-300"
          title="悬停单元格可溯源物理原注释"
        >
          <span class="h-6px w-6px rd-full bg-amber-500" />
          已修订 {{ modifiedCount }} 列
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <NButton v-if="canMapColumn" size="small" type="primary" :loading="recommending" @click="handleRecommendTable">
          <template #icon>
            <icon-carbon-flash class="text-14px" />
          </template>
          智能对标推荐
        </NButton>
        <NButton v-if="canEdit" size="small" secondary @click="importModalVisible = true">
          <template #icon>
            <icon-carbon-upload class="text-14px" />
          </template>
          导入注释
        </NButton>
        <NDropdown
          v-if="columnToolOptions.length > 0"
          trigger="click"
          placement="bottom-end"
          :options="columnToolOptions"
          @select="handleColumnToolSelect"
        >
          <NButton size="small" secondary :loading="scanningTable">
            治理工具
            <icon-carbon-chevron-down class="ml-4px text-13px" />
          </NButton>
        </NDropdown>
      </div>
    </div>

    <!-- 待审推荐批量审阅条（仅存在 SUGGESTED 推荐时显示） -->
    <div
      v-if="suggestedCount > 0 && canMapColumn"
      class="flex flex-wrap items-center justify-between gap-10px border border-amber-200 rounded-10px bg-amber-50/75 px-12px py-8px dark:border-amber-500/30 dark:bg-amber-500/10"
      role="status"
    >
      <div class="flex flex-wrap items-center gap-10px text-12px">
        <span class="text-amber-800 font-600 tabular-nums dark:text-amber-300">
          当前有 {{ suggestedCount }} 列待审智能推荐
          <template v-if="highConfidenceSuggestedList.length > 0">
            （其中 {{ highConfidenceSuggestedList.length }} 列置信度 ≥ 85%）
          </template>
        </span>
        <NCheckbox v-model:checked="triggerLineageScan" size="small">落标同步触发血缘安全扫描</NCheckbox>
      </div>
      <div class="flex items-center gap-8px">
        <NButton
          v-if="highConfidenceSuggestedList.length > 0"
          size="tiny"
          type="primary"
          :loading="batchAdopting"
          @click="handleBatchAdoptHighConfidence"
        >
          采纳高置信推荐 ({{ highConfidenceSuggestedList.length }})
        </NButton>
        <NButton size="tiny" secondary @click="filterMode = filterMode === 'SUGGESTED' ? 'ALL' : 'SUGGESTED'">
          {{ filterMode === 'SUGGESTED' ? '显示全部列' : '仅看待审推荐' }}
        </NButton>
      </div>
    </div>

    <!-- 第 2 行：状态分段快筛 + 搜索框 -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="explorer-segmented" role="group" aria-label="字段状态筛选">
        <button
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'ALL' }"
          @click="filterMode = 'ALL'"
        >
          全部 ({{ allColumns.length }})
        </button>
        <button
          v-if="suggestedCount > 0"
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'SUGGESTED' }"
          @click="filterMode = 'SUGGESTED'"
        >
          待审推荐 ({{ suggestedCount }})
        </button>
        <button
          v-if="unmappedCount > 0"
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'UNMAPPED' }"
          @click="filterMode = 'UNMAPPED'"
        >
          未落标 ({{ unmappedCount }})
        </button>
        <button
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'MODIFIED' }"
          @click="filterMode = 'MODIFIED'"
        >
          已修订 ({{ modifiedCount }})
        </button>
        <button
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'EMPTY' }"
          @click="filterMode = 'EMPTY'"
        >
          暂无注释 ({{ emptyCommentCount }})
        </button>
        <button
          v-if="driftCount > 0"
          type="button"
          class="explorer-seg-btn"
          :class="{ 'is-selected': filterMode === 'DRIFT' }"
          @click="filterMode = 'DRIFT'"
        >
          源已变 ({{ driftCount }})
        </button>
      </div>

      <NInput
        v-model:value="keyword"
        size="small"
        clearable
        placeholder="搜索字段名 / 注释 / 标准数据元"
        class="shrink-0 !w-250px"
      >
        <template #prefix>
          <icon-carbon-search class="explorer-muted text-13px" />
        </template>
      </NInput>
    </div>

    <div class="explorer-table-wrap">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :single-line="false"
        :columns="columns"
        :data="filteredColumns"
        :row-key="r => r.columnId"
        :scroll-x="1480"
        :max-height="560"
      />
    </div>

    <ColumnCommentImportModal
      v-model:visible="importModalVisible"
      scope="table"
      :table-id="tableDetail.tableId"
      :target-name="tableDetail.tableName"
      @imported="emit('updated')"
    />

    <!-- 原地选标 / 改标弹窗（含 Top-3 智能推荐候选与多限定词绑定） -->
    <NModal
      v-model:show="alignModalVisible"
      preset="card"
      :title="`字段标准落标 · ${alignForm.columnName}`"
      class="!w-620px"
    >
      <div class="flex-col-stretch gap-12px">
        <div
          v-if="alignForm.currentSource === 'PROC_AUTO'"
          class="border border-blue-200 rounded-8px bg-blue-50/75 px-12px py-8px text-12px text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300"
        >
          该列当前由数据处理任务自动落标；如手工改标保存，将锁定为人工落标，后续加工任务重发不再覆盖。
        </div>

        <div
          v-if="activeModalCandidates.length > 0"
          class="border border-slate-200 rounded-10px bg-slate-50/75 p-10px dark:border-white/10 dark:bg-white/4"
        >
          <div class="explorer-muted mb-8px text-12px font-500">智能推荐候选（点击一键填入）</div>
          <div class="flex-col-stretch gap-6px">
            <button
              v-for="(cand, idx) in activeModalCandidates"
              :key="String(cand.deId)"
              type="button"
              class="explorer-focusable flex cursor-pointer items-start justify-between gap-8px border rounded-8px px-10px py-8px text-left transition-colors"
              :class="
                String(alignForm.deId) === String(cand.deId)
                  ? 'border-primary bg-primary/6'
                  : 'border-slate-200 bg-white hover:border-primary/40 dark:border-white/10 dark:bg-white/3'
              "
              @click="applyCandidateToForm(cand)"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-6px text-12.5px">
                  <span class="text-slate-900 font-600 dark:text-slate-100">#{{ idx + 1 }} {{ cand.deCnName }}</span>
                  <span class="text-primary font-mono">{{ cand.deInternalId }}</span>
                  <span v-if="cand.dqNames?.length" class="explorer-muted">限定词：{{ cand.dqNames.join(' / ') }}</span>
                </div>
                <div class="explorer-muted mt-2px text-12px">
                  {{ sourceLabel(cand.matchSource) }}
                  <template v-if="cand.matchReason">· {{ cand.matchReason }}</template>
                </div>
              </div>
              <span class="shrink-0 text-12px text-primary font-600 tabular-nums">
                {{ cand.confidenceScore != null ? `${Math.round(Number(cand.confidenceScore))}%` : '-' }}
              </span>
            </button>
          </div>
        </div>

        <NSpin :show="stdDictsLoading">
          <NForm label-placement="top" size="small">
            <NFormItem label="标准数据元（仅展示已发布标准）" required>
              <NSelect
                v-model:value="alignForm.deId"
                filterable
                :options="deOptions"
                placeholder="搜索数据元编号、中文名或标识符"
              />
            </NFormItem>
            <NFormItem label="有序限定词（可多选，按先后顺序生效）">
              <NSelect
                v-model:value="alignForm.dqIdsJson"
                multiple
                filterable
                clearable
                :options="dqOptions"
                placeholder="可选，如：户籍 / 现住 / 嫌疑人"
              />
            </NFormItem>
            <NFormItem label="关联代码集（留空自动继承数据元代码集）">
              <div class="w-full flex flex-col gap-6px">
                <div class="w-full flex items-center gap-6px">
                  <NSelect
                    v-model:value="alignForm.codeSetId"
                    filterable
                    clearable
                    :options="csOptions"
                    placeholder="留空默认继承数据元绑定代码集，或点右侧 AI 推荐"
                    class="min-w-0 flex-1"
                  />
                  <NButton
                    size="small"
                    type="info"
                    secondary
                    :loading="codeSetDiscovering"
                    @click="handleDiscoverAlignCodeSets"
                  >
                    AI 推荐
                  </NButton>
                  <NButton size="small" secondary @click="codeMapDrawerShow = true">非标转码</NButton>
                </div>
                <div v-if="codeSetDiscoverCandidates.length > 0" class="flex flex-wrap gap-6px">
                  <NButton
                    v-for="cand in codeSetDiscoverCandidates"
                    :key="String(cand.codeSetId)"
                    size="tiny"
                    :type="String(alignForm.codeSetId ?? '') === String(cand.codeSetId) ? 'primary' : 'default'"
                    secondary
                    @click="alignForm.codeSetId = cand.codeSetId ?? null"
                  >
                    {{ cand.codeSetCode }} · {{ cand.codeSetName }} ({{ cand.totalScore }}分)
                  </NButton>
                </div>
              </div>
            </NFormItem>
            <NFormItem label="备注">
              <NInput v-model:value="alignForm.remark" placeholder="可选，说明落标或改标依据" />
            </NFormItem>
            <NCheckbox v-model:checked="triggerLineageScan" size="small">落标完成后同步触发血缘安全传播扫描</NCheckbox>
          </NForm>
        </NSpin>
      </div>

      <template #footer>
        <div class="flex items-center justify-between gap-8px">
          <div>
            <NPopconfirm v-if="alignForm.mappingId && canUnbindColumn" @positive-click="handleUnbindAlignModal">
              <template #trigger>
                <NButton size="small" quaternary type="error" :loading="alignUnbinding">解绑标准</NButton>
              </template>
              确认解除字段「{{ alignForm.columnName }}」的标准绑定？解除后将清空该列标准编码。
            </NPopconfirm>
          </div>
          <div class="flex items-center gap-8px">
            <NButton size="small" @click="alignModalVisible = false">取消</NButton>
            <NButton size="small" type="primary" :loading="alignSaving" @click="handleConfirmAlignModal">
              确认落标
            </NButton>
          </div>
        </div>
      </template>
    </NModal>

    <!-- 字段分类分级标注弹窗 -->
    <NModal
      v-model:show="govModalVisible"
      preset="card"
      :title="`标注字段分类分级 · ${govForm.columnName}`"
      class="!w-480px"
    >
      <NForm label-placement="left" :label-width="104" size="small">
        <NFormItem label="字段类别">
          <NSelect
            v-model:value="govForm.fieldCategoryCode"
            clearable
            filterable
            :options="fieldCategoryOptions"
            placeholder="请选择字段类别"
          />
        </NFormItem>
        <NFormItem label="敏感分类">
          <NSelect
            v-model:value="govForm.sensitivityCategoryCode"
            clearable
            filterable
            :options="sensitivityCategoryOptions"
            placeholder="请选择敏感分类"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="govModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="govSaving" @click="handleSaveColumnGov">保存标注</NButton>
        </div>
      </template>
    </NModal>

    <CodeMappingWorkbenchDrawer
      v-model:show="codeMapDrawerShow"
      :default-code-set-id="alignForm.codeSetId"
      :default-column-id="alignForm.columnId"
      :default-column-label="`${tableDetail.tableName}.${alignForm.columnName}`"
      :auto-sniff="Boolean(alignForm.codeSetId && alignForm.columnId)"
      @code-set-selected="id => (alignForm.codeSetId = id)"
    />
  </section>
</template>
