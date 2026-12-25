<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  fetchBindColumnToSourceDict,
  fetchCompileTranscodeSql,
  fetchConfirmSourceDictRel,
  fetchDeleteStdCrosswalk,
  fetchDeleteStdSourceCodeSet,
  fetchDeleteStdSynonymKb,
  fetchDiagnoseFieldTranslation,
  fetchDiscoverCodeSets,
  fetchDiscoverSourceDictForDict,
  fetchExtractColumnToSourceCodeSet,
  fetchListDictSourceDictRels,
  fetchMaterializeCrosswalk,
  fetchPromoteStdSourceCodeSet,
  fetchRejectSourceDictRel,
  fetchResolveSourceSystem,
  fetchSaveStdSourceCodeSet,
  fetchSniffAndMatchCodes,
  fetchStdCodeSetDetail,
  fetchStdCodeSets,
  fetchStdCrosswalkMappings,
  fetchStdDataElements,
  fetchStdSourceCodeSetDetail,
  fetchStdSourceCodeSets,
  fetchStdSynonymKb
} from '@/service/api/governance';
import { fetchGetApplicationOptions } from '@/service/api/metadata/application';
import { fetchCatalogTables, fetchGetTableDetail } from '@/service/api/metadata/catalog';
import { fetchGetDatasourceList } from '@/service/api/metadata/datasource';
import { useAuth } from '@/hooks/business/auth';
import CodeMappingEditor from '../components/code-mapping-editor.vue';
import SourceDictScanModal from '../components/source-dict-scan-modal.vue';
import { DIALECT_OPTIONS } from '../components/std-constants';

defineOptions({ name: 'StdMappingTranscodePanel' });

interface Props {
  mode?: 'field' | 'source' | 'saved';
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'field'
});

const emit = defineEmits<{
  (e: 'changed'): void;
  (e: 'switchMode', mode: 'field' | 'source' | 'saved'): void;
}>();

const { hasAuth } = useAuth();
const canMapping = computed(() => hasAuth('governance:standard:mapping'));
const canSaveSource = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:add']));
const canPromoteSource = computed(() => hasAuth(['governance:standard:publish', 'governance:standard:mapping']));
const canRemoveSource = computed(() => hasAuth('governance:standard:remove'));

// ==================== 共享基础元数据 ====================
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const dataElements = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const datasources = ref<Array<{ dsId: CommonType.IdType; dsName: string; dsType: string }>>([]);
const applications = ref<Api.Metadata.Application[]>([]);
const sourceSets = ref<Api.GovernanceStandard.StdSourceCodeSet[]>([]);
const crosswalks = ref<Api.GovernanceStandard.StdCodeMapping[]>([]);
const synonyms = ref<Api.GovernanceStandard.StdCodeSynonymKb[]>([]);

const codeSetOptions = computed(() =>
  codeSets.value.map(c => ({
    label: `${c.codeSetName}（${c.codeSetCode}）`,
    value: c.codeSetId
  }))
);

const appNameByCode = computed(() => {
  const map = new Map<string, string>();
  for (const app of applications.value) {
    if (app.appCode) map.set(app.appCode, app.appName);
  }
  return map;
});

const sourceSystemOptions = computed(() => {
  const seen = new Set<string>(['*']);
  const opts: Array<{ label: string; value: string }> = [{ label: '* · 所有系统通用', value: '*' }];
  for (const app of applications.value) {
    if (app.appCode && !seen.has(app.appCode)) {
      seen.add(app.appCode);
      opts.push({ label: `${app.appName} (${app.appCode})`, value: app.appCode });
    }
  }
  for (const s of sourceSets.value) {
    const code = s.sourceSystemCode?.trim();
    if (code && !seen.has(code)) {
      seen.add(code);
      opts.push({ label: s.sourceSystemName ? `${s.sourceSystemName} (${code})` : code, value: code });
    }
  }
  for (const r of crosswalks.value) {
    const code = r.sourceSystemCode?.trim();
    if (code && !seen.has(code)) {
      seen.add(code);
      opts.push({ label: code, value: code });
    }
  }
  return opts;
});

function getCodeSetName(id?: CommonType.IdType | null) {
  if (!id) return '—';
  const f = codeSets.value.find(c => String(c.codeSetId) === String(id));
  return f ? `${f.codeSetName}（${f.codeSetCode}）` : String(id);
}

// ==================== 视图 1：字段查代码集（数据源 → 数据表 → 字段三级联动） ====================
const fieldInputMode = ref<'column' | 'paste'>('column');
const selectedDsId = ref<CommonType.IdType | null>(null);
const selectedTableId = ref<CommonType.IdType | null>(null);
const selectedColId = ref<CommonType.IdType | null>(null);
const loadingTables = ref(false);
const dsTables = ref<Api.Metadata.MetaTableListItem[]>([]);
const loadingCols = ref(false);
const tableColumns = ref<Api.Metadata.MetaColumn[]>([]);
const fieldSourceSystem = ref('*');
const fieldDeepSample = ref(false);
const fieldScope = ref<'ALL' | 'STANDARD' | 'SOURCE'>('ALL');
const fieldNameFilter = ref('');
const pasteHintName = ref('');
const pasteText = ref('0,男,500\n1,女,480');

const fieldDiscovering = ref(false);
const fieldDiscoverResp = ref<Api.GovernanceStandard.StdCodeSetDiscoverVo | null>(null);
const fieldChosenCandidate = ref<Api.GovernanceStandard.CodeSetDiscoverCandidate | null>(null);
const fieldChosenCodeSetId = ref<CommonType.IdType | null>(null);
const fieldDiagLoading = ref(false);
const fieldDiagResp = ref<Api.GovernanceStandard.StdFieldDiagnosisVo | null>(null);
const fieldDiagTab = ref<'untranslated' | 'matched' | 'stdItems'>('untranslated');
const selectedStdCodeItems = ref<Api.GovernanceStandard.StdCodeItem[]>([]);
const loadingStdCodeItems = ref(false);
const stdItemKeyword = ref('');
const bindingSourceRel = ref(false);
const extractingFieldSource = ref(false);
const loadingSourceDetail = ref(false);
const matchedFieldSourceDetail = ref<Api.GovernanceStandard.StdSourceCodeSet | null>(null);

const filteredStdCodeItems = computed(() => {
  const kw = stdItemKeyword.value.trim().toLowerCase();
  const list = selectedStdCodeItems.value;
  if (!kw) return list.slice(0, 300);
  return list
    .filter(it => it.codeValue.toLowerCase().includes(kw) || (it.codeName || '').toLowerCase().includes(kw))
    .slice(0, 300);
});

const FIELD_SCOPE_OPTIONS: Array<{ label: string; value: 'ALL' | 'STANDARD' | 'SOURCE' }> = [
  { label: '全部', value: 'ALL' },
  { label: '仅标准', value: 'STANDARD' },
  { label: '仅非标', value: 'SOURCE' }
];

const SAMPLE_SOURCE_LABEL: Record<string, string> = {
  LIVE_SAMPLE: '实时抽样源库',
  PROFILE_TOP_N: '已有画像缓存',
  MANUAL_PASTE: '手动样例',
  SOURCE_CODE_SET: '非标码表',
  NAME_ONLY: '仅按名称'
};

const fieldScopeHeading = computed(() => {
  if (fieldScope.value === 'STANDARD') return '最匹配的标准代码集';
  if (fieldScope.value === 'SOURCE') return '最匹配的非标码表';
  return '最匹配的代码集';
});

const datasourceOptions = computed(() =>
  datasources.value.map(d => ({
    label: `${d.dsName} (${d.dsType})`,
    value: d.dsId
  }))
);

const dsTableOptions = computed(() => {
  const schemas = new Set(dsTables.value.map(t => t.schemaName).filter(Boolean));
  const showSchema = schemas.size > 1;
  return dsTables.value.map(t => {
    const comment = t.displayComment || t.displayName || t.sourceComment || '';
    const displayTbl = showSchema && t.schemaName ? `${t.schemaName}.${t.tableName}` : t.tableName;
    return {
      label: `${displayTbl}${comment ? ` · ${comment}` : ''}`,
      value: t.tableId
    };
  });
});

const tableColOptions = computed(() =>
  tableColumns.value.map(c => {
    const comment = c.displayComment || c.displayName || c.sourceComment || '';
    return {
      label: `${c.columnName}${comment ? ` · ${comment}` : ''}${c.dataType ? ` (${c.dataType})` : ''}`,
      value: c.columnId
    };
  })
);

const matchedFieldSourceSet = computed(() => {
  const cand = fieldChosenCandidate.value;
  if (!cand || cand.candidateKind !== 'SOURCE' || !cand.sourceSetId) return null;
  if (
    matchedFieldSourceDetail.value &&
    String(matchedFieldSourceDetail.value.sourceSetId) === String(cand.sourceSetId)
  ) {
    return matchedFieldSourceDetail.value;
  }
  return sourceSets.value.find(s => String(s.sourceSetId) === String(cand.sourceSetId)) || null;
});

const matchedFieldSourceItems = computed(() => (matchedFieldSourceSet.value?.itemsJson || []).slice(0, 200));

function getCandidateKey(cand: Api.GovernanceStandard.CodeSetDiscoverCandidate) {
  return cand.candidateKind === 'SOURCE'
    ? `SOURCE:${String(cand.sourceSetId ?? cand.codeSetName)}`
    : `STANDARD:${String(cand.codeSetId ?? cand.codeSetCode)}`;
}

function isFieldCandidateSelected(cand: Api.GovernanceStandard.CodeSetDiscoverCandidate) {
  if (fieldChosenCandidate.value) {
    return getCandidateKey(fieldChosenCandidate.value) === getCandidateKey(cand);
  }
  return cand.candidateKind !== 'SOURCE' && String(fieldChosenCodeSetId.value ?? '') === String(cand.codeSetId ?? '');
}

function clearFieldResult() {
  fieldDiscoverResp.value = null;
  fieldDiagResp.value = null;
  fieldChosenCandidate.value = null;
  fieldChosenCodeSetId.value = null;
  matchedFieldSourceDetail.value = null;
  selectedStdCodeItems.value = [];
  stdItemKeyword.value = '';
}

async function loadTablesForDatasource(dsId: CommonType.IdType, keyword?: string) {
  loadingTables.value = true;
  try {
    const { data, error } = await fetchCatalogTables({
      dsId,
      keyword: keyword?.trim() || null,
      pageNum: 1,
      pageSize: 200
    });
    if (String(selectedDsId.value ?? '') !== String(dsId)) return;
    dsTables.value = !error && data?.rows ? data.rows : [];
  } finally {
    if (String(selectedDsId.value ?? '') === String(dsId)) {
      loadingTables.value = false;
    }
  }
}

async function handleSelectDatasource(dsId: CommonType.IdType | null) {
  selectedDsId.value = dsId;
  selectedTableId.value = null;
  selectedColId.value = null;
  dsTables.value = [];
  tableColumns.value = [];
  clearFieldResult();
  if (!dsId) return;
  await loadTablesForDatasource(dsId);
}

function handleSearchTables(keyword: string) {
  if (!selectedDsId.value) return;
  loadTablesForDatasource(selectedDsId.value, keyword);
}

async function handleSelectTable(tableId: CommonType.IdType | null) {
  selectedTableId.value = tableId;
  selectedColId.value = null;
  tableColumns.value = [];
  clearFieldResult();
  if (!tableId) return;

  loadingCols.value = true;
  try {
    const [detailRes, sysRes] = await Promise.all([
      fetchGetTableDetail(tableId),
      fetchResolveSourceSystem({ tableId })
    ]);
    if (String(selectedTableId.value ?? '') !== String(tableId)) return;
    if (!detailRes.error && detailRes.data?.columns) {
      tableColumns.value = detailRes.data.columns;
    }
    if (!sysRes.error && sysRes.data?.sourceSystemCode) {
      fieldSourceSystem.value = sysRes.data.sourceSystemCode;
    }
  } finally {
    if (String(selectedTableId.value ?? '') === String(tableId)) {
      loadingCols.value = false;
    }
  }
}

function parsePasteItems() {
  return pasteText.value
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => {
      const p = l.split(/[,，\t]/).map(s => s.trim());
      return {
        sourceCode: p[0],
        sourceName: p.length >= 2 && Number.isNaN(Number(p[1])) ? p[1] : '',
        sampleCount: Number(p.length >= 3 ? p[2] : Number.isNaN(Number(p[1])) ? 10 : p[1]) || 10
      };
    });
}

async function selectFieldCodeSet(csId: CommonType.IdType | null, forceLiveOverride?: boolean) {
  fieldChosenCodeSetId.value = csId;
  if (!csId) {
    fieldDiagResp.value = null;
    return;
  }
  if (fieldInputMode.value === 'column' && !selectedColId.value) return;
  const manualValues = fieldInputMode.value === 'paste' ? parsePasteItems() : undefined;
  if (fieldInputMode.value === 'paste' && (!manualValues || !manualValues.length)) return;

  const useLive = forceLiveOverride ?? fieldDeepSample.value;
  fieldDiagLoading.value = true;
  loadingStdCodeItems.value = true;
  stdItemKeyword.value = '';
  try {
    const [diagRes, detailRes] = await Promise.all([
      fetchDiagnoseFieldTranslation({
        codeSetId: csId,
        sourceSystemCode: fieldSourceSystem.value.trim() || '*',
        columnId: fieldInputMode.value === 'column' ? selectedColId.value : null,
        forceLiveSample: fieldInputMode.value === 'column' ? useLive : false,
        manualValues
      }),
      fetchStdCodeSetDetail(csId)
    ]);
    if (!diagRes.error && diagRes.data) {
      fieldDiagResp.value = diagRes.data;
      fieldDiagTab.value = (diagRes.data.untranslatedValues?.length || 0) > 0 ? 'untranslated' : 'matched';
      if (diagRes.data.sourceSystemCode) fieldSourceSystem.value = diagRes.data.sourceSystemCode;
    }
    selectedStdCodeItems.value = !detailRes.error && detailRes.data?.items ? detailRes.data.items : [];
  } finally {
    fieldDiagLoading.value = false;
    loadingStdCodeItems.value = false;
  }
}

async function handleSelectFieldCandidate(cand: Api.GovernanceStandard.CodeSetDiscoverCandidate) {
  fieldChosenCandidate.value = cand;
  if (cand.candidateKind === 'SOURCE') {
    fieldChosenCodeSetId.value = null;
    fieldDiagResp.value = null;
    matchedFieldSourceDetail.value = null;
    if (cand.sourceSetId) {
      loadingSourceDetail.value = true;
      try {
        const { data, error } = await fetchStdSourceCodeSetDetail(cand.sourceSetId);
        if (!error && data) {
          matchedFieldSourceDetail.value = data;
        }
      } finally {
        loadingSourceDetail.value = false;
      }
    }
    return;
  }
  await selectFieldCodeSet(cand.codeSetId ?? null);
}

async function handleManualPickFieldCodeSet(csId: CommonType.IdType | null) {
  fieldChosenCandidate.value = null;
  await selectFieldCodeSet(csId);
}

async function runFieldDiscovery(preferredCodeSetId?: CommonType.IdType | null) {
  clearFieldResult();

  if (fieldInputMode.value === 'column') {
    if (!selectedColId.value) return;
  } else {
    const items = parsePasteItems();
    if (!items.length && !pasteHintName.value.trim() && !fieldNameFilter.value.trim()) {
      window.$message?.warning('请输入至少一行样例值，或填写名称关键词');
      return;
    }
  }

  fieldDiscovering.value = true;
  try {
    const filterText = fieldNameFilter.value.trim() || undefined;
    const { data, error } = await fetchDiscoverCodeSets(
      fieldInputMode.value === 'column'
        ? {
            columnId: selectedColId.value,
            allowLiveSample: true,
            forceLiveSample: fieldDeepSample.value,
            scope: fieldScope.value,
            nameFilter: filterText,
            topK: 6
          }
        : {
            hintName: pasteHintName.value.trim() || undefined,
            manualValues: parsePasteItems(),
            scope: fieldScope.value,
            nameFilter: filterText,
            topK: 6
          }
    );
    if (!error && data) {
      fieldDiscoverResp.value = data;
      if (preferredCodeSetId) {
        const matchedCand = (data.candidates || []).find(
          c => c.candidateKind !== 'SOURCE' && String(c.codeSetId ?? '') === String(preferredCodeSetId)
        );
        if (matchedCand) {
          await handleSelectFieldCandidate(matchedCand);
        } else {
          await handleManualPickFieldCodeSet(preferredCodeSetId);
        }
      } else if (data.candidates?.length) {
        await handleSelectFieldCandidate(data.candidates[0]);
      }
    }
  } finally {
    fieldDiscovering.value = false;
  }
}

function handleSelectColumn(colId: CommonType.IdType | null) {
  selectedColId.value = colId;
  if (!colId) {
    clearFieldResult();
    return;
  }
  runFieldDiscovery();
}

function handleChangeFieldScope(next: 'ALL' | 'STANDARD' | 'SOURCE') {
  if (fieldScope.value === next) return;
  fieldScope.value = next;
  if (
    (fieldInputMode.value === 'column' && selectedColId.value) ||
    (fieldInputMode.value === 'paste' &&
      (parsePasteItems().length > 0 || pasteHintName.value.trim() || fieldNameFilter.value.trim()))
  ) {
    runFieldDiscovery();
  }
}

async function handleBindFieldToSourceSet(sourceSetId?: CommonType.IdType | null) {
  if (!selectedColId.value || !sourceSetId) return;
  bindingSourceRel.value = true;
  try {
    const { error } = await fetchBindColumnToSourceDict(selectedColId.value, sourceSetId);
    if (!error) {
      window.$message?.success('已将该非标码表关联到此字段，正在结合其中的中文含义重新匹配');
      await runFieldDiscovery();
    }
  } finally {
    bindingSourceRel.value = false;
  }
}

// ==================== 视图 2：非标码表转标准（左选码表 → 右自动推标准并直出映射） ====================
const sourceKeyword = ref('');
const selectedSourceSetId = ref<CommonType.IdType | null>(null);
const srcNameFilter = ref('');
const srcDiscoverLoading = ref(false);
const srcCandidates = ref<Api.GovernanceStandard.CodeSetDiscoverCandidate[]>([]);
const srcChosenCodeSetId = ref<CommonType.IdType | null>(null);
const srcSniffLoading = ref(false);
const srcSniffResp = ref<Api.GovernanceStandard.StdSniffMatchVo | null>(null);

const scanModalShow = ref(false);
const pasteModalShow = ref(false);
const pasteSaving = ref(false);
const pasteForm = ref({
  sourceSystemCode: '*',
  sourceSystemName: '',
  setName: '',
  rawTableName: '',
  itemsText: '0,男\n1,女\n2,未知'
});

// 关联业务字段抽屉
const relDrawerShow = ref(false);
const relList = ref<Api.GovernanceStandard.ColSourceDictRelVo[]>([]);
const relLoading = ref(false);
const relDiscovering = ref(false);

const filteredSourceSets = computed(() => {
  const kw = sourceKeyword.value.trim().toLowerCase();
  if (!kw) return sourceSets.value;
  return sourceSets.value.filter(
    s =>
      s.setName.toLowerCase().includes(kw) ||
      (s.sourceSystemCode || '').toLowerCase().includes(kw) ||
      (s.rawTableName || '').toLowerCase().includes(kw)
  );
});

const activeSourceSet = computed(
  () => sourceSets.value.find(s => String(s.sourceSetId) === String(selectedSourceSetId.value ?? '')) || null
);

const srcMatchedSummary = computed(() => {
  const proposals = srcSniffResp.value?.summary?.proposals || [];
  if (!proposals.length) return null;
  let high = 0;
  for (const p of proposals) {
    if (p.bucket === 'HIGH_CONFIDENCE' && !p.guardFlagged) high += 1;
  }
  return { total: proposals.length, high };
});

const SOURCE_STATUS_META: Record<string, { label: string; dot: string; text: string }> = {
  MAPPED: { label: '已对标', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
  PROMOTED: { label: '已升格', dot: 'bg-sky-500', text: 'text-sky-700 dark:text-sky-400' },
  PENDING: { label: '待对标', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' }
};

async function selectSourceSet(src: Api.GovernanceStandard.StdSourceCodeSet) {
  selectedSourceSetId.value = src.sourceSetId;
  srcNameFilter.value = '';
  srcSniffResp.value = null;
  srcCandidates.value = [];
  srcChosenCodeSetId.value = null;

  // 1. 优先复用已存 Top-3 候选；若旧记录无候选详情，立即调用全量反推引擎自动推荐
  if (src.suggestedCandidatesJson?.length) {
    srcCandidates.value = src.suggestedCandidatesJson.map(c => ({
      candidateKind: 'STANDARD',
      codeSetId: c.codeSetId,
      codeSetCode: c.codeSetCode,
      codeSetName: c.codeSetName,
      itemCount: 0,
      totalScore: c.totalScore,
      valueHitRatio: c.valueHitRatio ?? 0,
      nameHitRatio: c.nameHitRatio ?? 0,
      semanticScore: 0,
      matchReason: c.matchReason || '',
      matchedSamples: c.matchedSamples || []
    }));
  } else {
    srcDiscoverLoading.value = true;
    try {
      const { data, error } = await fetchDiscoverCodeSets({
        sourceSetId: src.sourceSetId,
        scope: 'STANDARD',
        topK: 5
      });
      if (!error && data?.candidates) {
        srcCandidates.value = data.candidates;
      }
    } finally {
      srcDiscoverLoading.value = false;
    }
  }

  // 2. 自动选中第 1 名推荐标准代码集并立刻展示完整映射关系（零额外点击）
  const firstCsId = srcCandidates.value[0]?.codeSetId || src.suggestedCodeSetId || null;
  if (firstCsId) {
    await selectSourceTargetCodeSet(firstCsId);
  }
}

async function rediscoverSourceStandards() {
  if (!activeSourceSet.value) return;
  srcDiscoverLoading.value = true;
  try {
    const { data, error } = await fetchDiscoverCodeSets({
      sourceSetId: activeSourceSet.value.sourceSetId,
      scope: 'STANDARD',
      nameFilter: srcNameFilter.value.trim() || undefined,
      topK: 5
    });
    if (!error && data) {
      srcCandidates.value = data.candidates || [];
      const firstId = srcCandidates.value[0]?.codeSetId ?? null;
      if (firstId) {
        await selectSourceTargetCodeSet(firstId);
      } else {
        srcChosenCodeSetId.value = null;
        srcSniffResp.value = null;
      }
    }
  } finally {
    srcDiscoverLoading.value = false;
  }
}

async function selectSourceTargetCodeSet(csId: CommonType.IdType | null) {
  srcChosenCodeSetId.value = csId;
  if (!csId || !activeSourceSet.value) {
    srcSniffResp.value = null;
    return;
  }
  srcSniffLoading.value = true;
  try {
    const { data, error } = await fetchSniffAndMatchCodes({
      codeSetId: csId,
      sourceSystemCode: activeSourceSet.value.sourceSystemCode || '*',
      sourceSetId: activeSourceSet.value.sourceSetId
    });
    if (!error && data) {
      srcSniffResp.value = data;
    }
  } finally {
    srcSniffLoading.value = false;
  }
}

async function handleSavePastedSourceSet() {
  if (!pasteForm.value.setName.trim()) {
    window.$message?.warning('请填写非标码表名称');
    return;
  }
  const itemsJson = pasteForm.value.itemsText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => {
      const p = l.split(/[,，\t]/).map(s => s.trim());
      return { code: p[0], name: p[1] || p[0], count: Number(p[2]) || 1 };
    });
  if (!itemsJson.length) {
    window.$message?.warning('请至少输入一条码值记录');
    return;
  }
  pasteSaving.value = true;
  try {
    const sysCode = pasteForm.value.sourceSystemCode?.trim() || '*';
    const { data, error } = await fetchSaveStdSourceCodeSet({
      sourceSystemCode: sysCode,
      sourceSystemName: pasteForm.value.sourceSystemName || appNameByCode.value.get(sysCode) || '',
      setName: pasteForm.value.setName.trim(),
      rawTableName: pasteForm.value.rawTableName.trim(),
      itemsJson
    });
    if (!error && data) {
      window.$message?.success('已保存非标码表，正在为您推荐标准代码集并生成映射');
      pasteModalShow.value = false;
      pasteForm.value.setName = '';
      pasteForm.value.rawTableName = '';
      await loadAll();
      const created = sourceSets.value.find(s => String(s.sourceSetId) === String(data.sourceSetId));
      if (created) {
        await selectSourceSet(created);
      }
    }
  } finally {
    pasteSaving.value = false;
  }
}

async function handlePromoteActiveSource() {
  if (!activeSourceSet.value) return;
  const src = activeSourceSet.value;
  const { data, error } = await fetchPromoteStdSourceCodeSet(src.sourceSetId, {
    codeSetName: src.setName,
    stdLevel: 'EXT',
    submitForApproval: true
  });
  if (!error) {
    const code = data?.codeSet?.codeSetCode || '扩展标准';
    window.$message?.success(`已申请将「${src.setName}」升格为扩展标准代码集（${code}）`);
    await loadAll();
    emit('changed');
  }
}

async function handleDeleteSourceSet(id: CommonType.IdType) {
  const { error } = await fetchDeleteStdSourceCodeSet(id);
  if (!error) {
    window.$message?.success('已删除该非标码表');
    if (String(selectedSourceSetId.value ?? '') === String(id)) {
      selectedSourceSetId.value = null;
      srcSniffResp.value = null;
      srcCandidates.value = [];
    }
    await loadAll();
    if (!selectedSourceSetId.value && sourceSets.value.length > 0) {
      await selectSourceSet(sourceSets.value[0]);
    }
  }
}

async function openRelDrawer() {
  if (!activeSourceSet.value) return;
  relDrawerShow.value = true;
  relLoading.value = true;
  try {
    const { data, error } = await fetchListDictSourceDictRels(activeSourceSet.value.sourceSetId);
    relList.value = !error && data ? data : [];
  } finally {
    relLoading.value = false;
  }
}

async function handleDiscoverRelCols(allowLiveSample: boolean) {
  if (!activeSourceSet.value) return;
  relDiscovering.value = true;
  try {
    const { data, error } = await fetchDiscoverSourceDictForDict(activeSourceSet.value.sourceSetId, {
      allowLiveSample
    });
    if (!error && data) {
      relList.value = data;
      window.$message?.success(data.length ? `找到 ${data.length} 个使用该码表的业务字段` : '暂未发现匹配的业务字段');
    }
  } finally {
    relDiscovering.value = false;
  }
}

async function handleConfirmRel(rel: Api.GovernanceStandard.ColSourceDictRelVo) {
  const { error } = await fetchConfirmSourceDictRel(rel.relId);
  if (!error) {
    rel.confirmStatus = 'CONFIRMED';
    window.$message?.success(`已确认关联：${rel.tableName}.${rel.columnName}`);
  }
}

async function handleRejectRel(rel: Api.GovernanceStandard.ColSourceDictRelVo) {
  const { error } = await fetchRejectSourceDictRel(rel.relId);
  if (!error) {
    relList.value = relList.value.filter(r => String(r.relId) !== String(rel.relId));
  }
}

// ==================== 视图 3：已保存映射台账 ====================
const savedLoading = ref(false);
const filterCodeSetId = ref<CommonType.IdType | null>(null);
const filterSysCode = ref<string | null>(null);
const filterAction = ref<string | null>(null);
const filterKeyword = ref('');

const ACTION_LABEL: Record<string, { label: string; type: 'success' | 'warning' | 'error' }> = {
  MAP: { label: '转为标准码', type: 'success' },
  KEEP_RAW: { label: '保留原值', type: 'warning' },
  DIRTY_ISOLATE: { label: '标为异常', type: 'error' }
};

async function loadSavedMappings() {
  savedLoading.value = true;
  try {
    const { data, error } = await fetchStdCrosswalkMappings({
      codeSetId: filterCodeSetId.value,
      sourceSystemCode: filterSysCode.value || undefined,
      mappingAction: filterAction.value || undefined,
      keyword: filterKeyword.value.trim() || undefined
    });
    if (!error && data) crosswalks.value = data;
  } finally {
    savedLoading.value = false;
  }
}

function resetSavedFilters() {
  filterCodeSetId.value = null;
  filterSysCode.value = null;
  filterAction.value = null;
  filterKeyword.value = '';
  loadSavedMappings();
}

async function handleDeleteCrosswalk(id: CommonType.IdType) {
  const { error } = await fetchDeleteStdCrosswalk(id);
  if (!error) {
    window.$message?.success('已删除映射记录');
    loadSavedMappings();
  }
}

// ==================== 更多工具（渐进披露抽屉：SQL 生成与同步 / 同义词词典） ====================
const sqlDrawerShow = ref(false);
const compileForm = ref({
  codeSetId: null as CommonType.IdType | null,
  sourceSystemCode: '*',
  dialect: 'doris',
  tableName: 'ods_case_person',
  columnName: 'gender_code',
  pkColumn: 'zjlid',
  overrideMode: 'AUTO',
  deId: null as CommonType.IdType | null
});
const compiling = ref(false);
const compiled = ref<Api.GovernanceStandard.TranscodeCompileResult | null>(null);
const sqlTab = ref<'transcode' | 'crosswalkDdl' | 'quarantine' | 'recon' | 'replay'>('transcode');
const matShow = ref(false);
const matLoading = ref(false);
const matForm = ref({ targetDsId: null as CommonType.IdType | null, schemaName: '' });
const matResult = ref<Api.GovernanceStandard.MaterializeResult | null>(null);

const synonymDrawerShow = ref(false);
const synFilterCodeSetId = ref<CommonType.IdType | null>(null);
const synKeyword = ref('');

const filteredSynonyms = computed(() => {
  const kw = synKeyword.value.trim().toLowerCase();
  return synonyms.value.filter(kb => {
    if (synFilterCodeSetId.value && String(kb.codeSetId) !== String(synFilterCodeSetId.value)) return false;
    if (!kw) return true;
    return (
      String(kb.sourceTokenNorm ?? '')
        .toLowerCase()
        .includes(kw) ||
      String(kb.targetCode ?? '')
        .toLowerCase()
        .includes(kw) ||
      getCodeSetName(kb.codeSetId).toLowerCase().includes(kw)
    );
  });
});

const activeSqlText = computed(() => {
  if (!compiled.value) return '';
  if (sqlTab.value === 'transcode') return compiled.value.transcodeSelectSql || '';
  if (sqlTab.value === 'crosswalkDdl') return compiled.value.crosswalkTableDdl || '';
  if (sqlTab.value === 'quarantine') {
    return `${compiled.value.quarantineTableDdl || ''}\n${compiled.value.quarantineInsertSql || ''}`.trim();
  }
  if (sqlTab.value === 'recon') return compiled.value.reconciliationSql || '';
  return compiled.value.replayFixSql || '';
});

async function handleCompileSql() {
  if (!compileForm.value.codeSetId) {
    window.$message?.warning('请选择标准代码集');
    return;
  }
  compiling.value = true;
  try {
    const { data, error } = await fetchCompileTranscodeSql({
      ...compileForm.value,
      codeSetId: compileForm.value.codeSetId,
      overrideMode: compileForm.value.overrideMode === 'AUTO' ? undefined : compileForm.value.overrideMode
    });
    if (!error && data) compiled.value = data;
  } finally {
    compiling.value = false;
  }
}

async function copyActiveSql() {
  if (!activeSqlText.value) return;
  try {
    await navigator.clipboard.writeText(activeSqlText.value);
    window.$message?.success('已复制 SQL 到剪贴板');
  } catch {
    window.$message?.warning('请手动复制文本框内容');
  }
}

async function handleMaterialize() {
  if (!compileForm.value.codeSetId) return;
  matLoading.value = true;
  try {
    const { data, error } = await fetchMaterializeCrosswalk({
      codeSetId: compileForm.value.codeSetId,
      sourceSystemCode: compileForm.value.sourceSystemCode || '*',
      targetDsId: matForm.value.targetDsId,
      schemaName: matForm.value.schemaName || undefined
    });
    if (!error && data) {
      matResult.value = data;
      window.$message?.success(`已同步 ${data.rowCount} 条对照记录至 ${data.targetLabel}`);
    }
  } finally {
    matLoading.value = false;
  }
}

async function handleDeleteSynonym(id: CommonType.IdType) {
  const { error } = await fetchDeleteStdSynonymKb(id);
  if (!error) {
    window.$message?.success('已删除同义词条目');
    await loadAll();
  }
}

// ==================== 数据加载与对外方法 ====================
async function loadMeta() {
  const [csRes, deRes, dsRes, appRes] = await Promise.all([
    fetchStdCodeSets(),
    fetchStdDataElements(),
    fetchGetDatasourceList({ pageNum: 1, pageSize: 100 } as any),
    fetchGetApplicationOptions()
  ]);
  if (!csRes.error && csRes.data) {
    codeSets.value = csRes.data;
    if (!compileForm.value.codeSetId && csRes.data.length > 0) {
      compileForm.value.codeSetId = csRes.data[0].codeSetId;
    }
  }
  if (!deRes.error && deRes.data) dataElements.value = deRes.data;
  if (!dsRes.error && dsRes.data?.rows) datasources.value = dsRes.data.rows;
  if (!appRes.error && appRes.data) applications.value = appRes.data;
}

async function loadAll() {
  const [cwRes, srcRes, synRes] = await Promise.all([
    fetchStdCrosswalkMappings({
      codeSetId: filterCodeSetId.value,
      sourceSystemCode: filterSysCode.value || undefined,
      mappingAction: filterAction.value || undefined,
      keyword: filterKeyword.value.trim() || undefined
    }),
    fetchStdSourceCodeSets(),
    fetchStdSynonymKb({})
  ]);
  if (!cwRes.error && cwRes.data) crosswalks.value = cwRes.data;
  if (!srcRes.error && srcRes.data) sourceSets.value = srcRes.data;
  if (!synRes.error && synRes.data) synonyms.value = synRes.data;
}

async function handleMappingSaved() {
  await loadAll();
  emit('changed');
}

async function handleSourceExtracted() {
  await loadAll();
  if (sourceSets.value.length > 0) {
    await selectSourceSet(sourceSets.value[0]);
  }
}

async function openSourceSetById(sourceSetId?: CommonType.IdType | null, targetCodeSetId?: CommonType.IdType | null) {
  if (!sourceSetId) return;
  let target = sourceSets.value.find(s => String(s.sourceSetId) === String(sourceSetId)) || null;
  if (!target) {
    await loadAll();
    target = sourceSets.value.find(s => String(s.sourceSetId) === String(sourceSetId)) || null;
  }
  if (!target) {
    window.$message?.warning('未找到对应的客户非标码表');
    return;
  }
  selectedSourceSetId.value = target.sourceSetId;
  emit('switchMode', 'source');
  await selectSourceSet(target);
  if (targetCodeSetId && String(srcChosenCodeSetId.value ?? '') !== String(targetCodeSetId)) {
    await selectSourceTargetCodeSet(targetCodeSetId);
  }
}

async function jumpToConvertSourceSet(sourceSetId?: CommonType.IdType | null) {
  await openSourceSetById(sourceSetId, null);
}

async function handleExtractFieldToSourceSet() {
  if (!selectedColId.value) return;
  extractingFieldSource.value = true;
  try {
    const { data, error } = await fetchExtractColumnToSourceCodeSet({
      columnId: selectedColId.value,
      suggestedCodeSetId: fieldChosenCodeSetId.value,
      forceLiveSample: fieldDeepSample.value
    });
    if (!error && data?.sourceSetId) {
      window.$message?.success('已将该字段码值提取为客户非标码表，前往「非标码表转标准」维护映射关系');
      await loadAll();
      await openSourceSetById(data.sourceSetId, fieldChosenCodeSetId.value);
      emit('changed');
    }
  } finally {
    extractingFieldSource.value = false;
  }
}

async function openFieldForDiagnosis(payload: {
  dsId?: CommonType.IdType | null;
  tableId: CommonType.IdType;
  columnId: CommonType.IdType;
  codeSetId?: CommonType.IdType | null;
}) {
  fieldInputMode.value = 'column';
  if (payload.dsId && String(selectedDsId.value ?? '') !== String(payload.dsId)) {
    await handleSelectDatasource(payload.dsId);
  } else if (payload.dsId) {
    selectedDsId.value = payload.dsId;
  }
  if (String(selectedTableId.value ?? '') !== String(payload.tableId)) {
    await handleSelectTable(payload.tableId);
  }
  selectedColId.value = payload.columnId;
  await runFieldDiscovery(payload.codeSetId ?? null);
}

watch(
  () => props.mode,
  async newMode => {
    if (newMode === 'source' && !selectedSourceSetId.value && sourceSets.value.length > 0) {
      await selectSourceSet(sourceSets.value[0]);
    }
    if (newMode === 'saved') {
      await loadSavedMappings();
    }
  }
);

function openSqlDrawer() {
  sqlDrawerShow.value = true;
  if (!compiled.value && compileForm.value.codeSetId) {
    handleCompileSql();
  }
}

function openSynonymDrawer() {
  synonymDrawerShow.value = true;
}

defineExpose({
  reload: loadAll,
  openSqlDrawer,
  openSynonymDrawer,
  openFieldForDiagnosis,
  openSourceSetById
});

onMounted(async () => {
  await loadMeta();
  await loadAll();
  if (props.mode === 'source' && sourceSets.value.length > 0) {
    await selectSourceSet(sourceSets.value[0]);
  }
});
</script>

<template>
  <div class="flex flex-col gap-12px">
    <!-- ==================== 视图 1：字段查代码集 ==================== -->
    <template v-if="mode === 'field'">
      <!-- 顶部一体化双层命令栏（一级选字段 + 二级缩圈筛选，消除外框套娃） -->
      <section class="dict-panel overflow-hidden">
        <div class="flex flex-wrap items-center gap-8px px-16px py-12px">
          <template v-if="fieldInputMode === 'column'">
            <NSelect
              :value="selectedDsId"
              :options="datasourceOptions"
              filterable
              clearable
              size="small"
              placeholder="1. 选择数据源"
              class="min-w-180px flex-1"
              @update:value="handleSelectDatasource"
            />
            <span class="dict-muted select-none text-13px" aria-hidden="true">›</span>
            <NSelect
              :value="selectedTableId"
              :options="dsTableOptions"
              :loading="loadingTables"
              :disabled="!selectedDsId"
              filterable
              remote
              clearable
              size="small"
              :placeholder="selectedDsId ? '2. 选择数据表（可输入表名搜索）' : '2. 请先选择数据源'"
              class="min-w-210px flex-1"
              @search="handleSearchTables"
              @update:value="handleSelectTable"
            />
            <span class="dict-muted select-none text-13px" aria-hidden="true">›</span>
            <NSelect
              :value="selectedColId"
              :options="tableColOptions"
              :loading="loadingCols"
              :disabled="!selectedTableId"
              filterable
              clearable
              size="small"
              :placeholder="selectedTableId ? '3. 选择字段（选完自动查找）' : '3. 请先选择数据表'"
              class="min-w-210px flex-1"
              @update:value="handleSelectColumn"
            />
            <NButton
              size="small"
              type="primary"
              :loading="fieldDiscovering"
              :disabled="!selectedColId"
              @click="() => runFieldDiscovery()"
            >
              查找代码集
            </NButton>
          </template>
          <template v-else>
            <NInput
              v-model:value="pasteHintName"
              size="small"
              placeholder="可选：字段名或中文含义（如：性别、民族）"
              class="!w-260px"
            />
            <NButton size="small" type="primary" :loading="fieldDiscovering" @click="() => runFieldDiscovery()">
              按样例值查找
            </NButton>
          </template>

          <button
            type="button"
            class="dict-focusable ml-auto shrink-0 cursor-pointer border-0 bg-transparent px-4px py-2px text-12.5px font-medium text-primary hover:underline"
            @click="fieldInputMode = fieldInputMode === 'column' ? 'paste' : 'column'"
          >
            {{ fieldInputMode === 'column' ? '手动粘贴样例值查找' : '返回选择数据库字段' }}
          </button>
        </div>

        <div v-if="fieldInputMode === 'paste'" class="px-16px pb-12px">
          <NInput
            v-model:value="pasteText"
            type="textarea"
            :rows="3"
            size="small"
            class="font-mono"
            placeholder="每行输入一个码值或「码值,含义」，例如：&#10;0,男&#10;1,女"
          />
        </div>

        <!-- 轻量查询范围与名称缩圈条（统一 .dict-segmented） -->
        <div
          class="flex flex-wrap items-center gap-10px border-t border-slate-200/70 bg-slate-50/75 px-16px py-9px dark:border-white/8 dark:bg-white/[0.025]"
        >
          <div class="inline-flex items-center gap-8px text-12.5px">
            <span class="dict-muted">查询范围</span>
            <div class="dict-segmented" role="group" aria-label="代码集查询范围">
              <button
                v-for="opt in FIELD_SCOPE_OPTIONS"
                :key="opt.value"
                type="button"
                :aria-pressed="fieldScope === opt.value"
                class="dict-seg-btn"
                :class="{ 'is-selected': fieldScope === opt.value }"
                @click="handleChangeFieldScope(opt.value)"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>
          <NInput
            v-model:value="fieldNameFilter"
            size="small"
            clearable
            placeholder="限定代码集名称，如：性别、案件（留空查全部，多词用空格分隔）"
            class="min-w-220px max-w-380px flex-1"
            @keyup.enter="() => runFieldDiscovery()"
            @clear="
              () =>
                ((fieldInputMode === 'column' && selectedColId) || fieldInputMode === 'paste') && runFieldDiscovery()
            "
          />
          <NTooltip v-if="fieldInputMode === 'column'" trigger="hover">
            <template #trigger>
              <NCheckbox
                v-model:checked="fieldDeepSample"
                size="small"
                class="ml-auto whitespace-nowrap text-12.5px"
                @update:checked="() => selectedColId && runFieldDiscovery()"
              >
                实时抽样源库
              </NCheckbox>
            </template>
            默认读取已有数据画像缓存，速度更快；勾选后跳过缓存直连源库抽样（最多 500
            个去重值），适合数据刚更新或冷门码值。
          </NTooltip>
        </div>

        <!-- 分析摘要与归属系统微条 -->
        <div
          v-if="fieldDiscoverResp"
          class="flex flex-wrap items-center justify-between gap-10px border-t border-slate-200/70 px-16px py-8px text-12px dark:border-white/8"
        >
          <div class="dict-muted flex flex-wrap items-center gap-8px">
            <span>
              已分析
              <strong class="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                {{ fieldDiscoverResp.distinctValueCount }}
              </strong>
              个去重值 · {{ SAMPLE_SOURCE_LABEL[fieldDiscoverResp.sampleSource] || fieldDiscoverResp.sampleSource }}
            </span>
            <span
              v-if="fieldDiscoverResp.matchedSourceSetName"
              class="font-medium text-emerald-700 dark:text-emerald-400"
            >
              · 已结合客户源码表「{{ fieldDiscoverResp.matchedSourceSetName }}」的中文含义
            </span>
          </div>
          <div class="dict-muted flex items-center gap-6px">
            <span>保存归属系统</span>
            <NSelect
              v-model:value="fieldSourceSystem"
              :options="sourceSystemOptions"
              filterable
              tag
              size="tiny"
              class="!w-200px"
              @update:value="() => fieldChosenCodeSetId && selectFieldCodeSet(fieldChosenCodeSetId)"
            />
          </div>
        </div>
      </section>

      <!-- 主工作区：macOS 1px 发丝线主从分栏（左推荐代码集 | 右翻译率诊断 / 非标码表详情） -->
      <NSpin :show="fieldDiscovering">
        <section
          v-if="fieldDiscoverResp || fieldChosenCodeSetId || fieldChosenCandidate"
          class="dict-panel overflow-hidden"
        >
          <div class="grid grid-cols-1 lg:grid-cols-12">
            <!-- 左栏：推荐代码集列表 -->
            <aside class="dict-split-aside flex flex-col lg:col-span-4">
              <div class="dict-split-header">
                <div class="flex items-center gap-8px">
                  <h2 class="m-0 text-13.5px font-600 text-slate-900 dark:text-slate-100">{{ fieldScopeHeading }}</h2>
                  <span v-if="fieldDiscoverResp?.candidates?.length" class="dict-count-pill tabular-nums">
                    {{ fieldDiscoverResp.candidates.length }} 项
                  </span>
                </div>
                <span class="dict-muted text-12px">点击查看诊断</span>
              </div>

              <div v-if="fieldDiscoverResp?.candidates?.length" class="flex-1">
                <button
                  v-for="(cand, idx) in fieldDiscoverResp.candidates"
                  :key="getCandidateKey(cand)"
                  type="button"
                  class="dict-split-row"
                  :class="{ 'is-active': isFieldCandidateSelected(cand) }"
                  @click="handleSelectFieldCandidate(cand)"
                >
                  <div class="flex items-start justify-between gap-8px">
                    <div class="flex min-w-0 flex-1 items-start gap-8px">
                      <span
                        class="mt-1px w-16px shrink-0 text-right font-mono text-12px font-600 tabular-nums"
                        :class="idx === 0 ? 'text-primary' : 'dict-muted'"
                      >
                        {{ idx + 1 }}
                      </span>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-6px">
                          <span
                            class="shrink-0 rounded px-5px py-1px text-11px font-semibold"
                            :class="
                              cand.candidateKind === 'SOURCE'
                                ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                            "
                          >
                            {{ cand.candidateKind === 'SOURCE' ? '非标' : '标准' }}
                          </span>
                          <span class="truncate text-13.5px font-600 text-slate-900 dark:text-slate-100">
                            {{ cand.codeSetName }}
                          </span>
                        </div>
                        <div class="dict-muted mt-3px font-mono text-12px">
                          <template v-if="cand.candidateKind === 'SOURCE'">
                            {{ cand.sourceSystemCode || '*' }}
                            <template v-if="cand.rawTableName">· {{ cand.rawTableName }}</template>
                            · {{ cand.itemCount }} 项
                          </template>
                          <template v-else>{{ cand.codeSetCode }} · {{ cand.itemCount }} 项</template>
                        </div>
                      </div>
                    </div>

                    <span
                      class="shrink-0 rounded-md px-7px py-2px font-mono text-12px font-600 tabular-nums"
                      :class="
                        cand.totalScore >= 75
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                      "
                    >
                      {{ Math.round(cand.totalScore) }}分
                    </span>
                  </div>

                  <div
                    v-if="cand.matchedSamples?.length"
                    class="ml-24px truncate rounded-6px bg-white/90 px-8px py-4px font-mono text-12px text-slate-700 ring-1 ring-slate-200/70 dark:bg-white/6 dark:text-slate-200 dark:ring-white/10"
                  >
                    {{ cand.matchedSamples.slice(0, 3).join(' · ') }}
                  </div>
                  <div class="dict-muted ml-24px text-12px">{{ cand.matchReason }}</div>
                </button>
              </div>
              <div v-else class="dict-muted flex-1 px-18px py-28px text-center text-12.5px">
                当前范围内未找到高置信匹配，可放宽名称过滤、切换查询范围，或在下方手动指定标准代码集
              </div>

              <!-- 底部兜底：手动搜索全部标准代码集 -->
              <div class="border-t border-slate-200/75 px-16px py-12px dark:border-white/8">
                <div class="dict-muted mb-6px text-12px font-medium">或手动指定其他标准代码集</div>
                <NSelect
                  :value="fieldChosenCodeSetId"
                  :options="codeSetOptions"
                  filterable
                  clearable
                  size="small"
                  placeholder="搜索全部 300+ 标准代码集..."
                  @update:value="handleManualPickFieldCodeSet"
                />
              </div>
            </aside>

            <!-- 右栏：非标码表预览 / 标准代码集翻译率诊断 -->
            <div class="dict-split-main lg:col-span-8">
              <div v-if="fieldChosenCandidate?.candidateKind === 'SOURCE'" class="flex flex-col">
                <div
                  class="flex flex-wrap items-start justify-between gap-12px border-b border-slate-200/70 px-18px py-16px dark:border-white/8"
                >
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-8px">
                      <span
                        class="rounded bg-amber-50 px-7px py-2px text-11.5px font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      >
                        客户非标码表
                      </span>
                      <h3 class="m-0 text-15px font-600 text-slate-900 dark:text-slate-100">
                        {{ fieldChosenCandidate.codeSetName }}
                      </h3>
                      <span
                        class="rounded-md bg-emerald-50 px-7px py-1px font-mono text-12px font-600 text-emerald-700 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        {{ Math.round(fieldChosenCandidate.totalScore) }}分
                      </span>
                    </div>
                    <div class="dict-muted mt-6px flex flex-wrap items-center gap-8px text-12.5px">
                      <span>
                        来源系统
                        <strong class="font-mono text-slate-800 dark:text-slate-100">
                          {{ fieldChosenCandidate.sourceSystemCode || '*' }}
                        </strong>
                      </span>
                      <span v-if="fieldChosenCandidate.rawTableName">
                        · 来源表
                        <strong class="font-mono text-slate-800 dark:text-slate-100">
                          {{ fieldChosenCandidate.rawTableName }}
                        </strong>
                      </span>
                      <span>· 共 {{ fieldChosenCandidate.itemCount }} 项</span>
                    </div>
                    <div class="dict-muted mt-4px text-12px">{{ fieldChosenCandidate.matchReason }}</div>
                    <div
                      v-if="matchedFieldSourceSet?.suggestedCodeSetId"
                      class="mt-4px text-12px font-medium text-primary"
                    >
                      已匹配标准代码集：{{ getCodeSetName(matchedFieldSourceSet.suggestedCodeSetId) }}
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-8px">
                    <NTag
                      v-if="
                        fieldInputMode === 'column' &&
                        selectedColId &&
                        String(fieldDiscoverResp?.matchedSourceSetId ?? '') ===
                          String(fieldChosenCandidate.sourceSetId ?? '')
                      "
                      size="small"
                      type="success"
                      :bordered="false"
                    >
                      已关联到此字段
                    </NTag>
                    <NButton
                      v-else-if="
                        canMapping && fieldInputMode === 'column' && selectedColId && fieldChosenCandidate.sourceSetId
                      "
                      size="small"
                      secondary
                      :loading="bindingSourceRel"
                      @click="handleBindFieldToSourceSet(fieldChosenCandidate.sourceSetId)"
                    >
                      关联到此字段
                    </NButton>
                    <NButton
                      size="small"
                      type="primary"
                      @click="jumpToConvertSourceSet(fieldChosenCandidate.sourceSetId)"
                    >
                      去转成标准码表
                    </NButton>
                  </div>
                </div>

                <div
                  v-if="fieldChosenCandidate.matchedSamples?.length"
                  class="flex flex-wrap items-center gap-6px border-b border-slate-200/70 bg-slate-50/70 px-18px py-10px text-12px dark:border-white/8 dark:bg-white/[0.025]"
                >
                  <span class="dict-muted">字段命中样本：</span>
                  <span
                    v-for="(sm, i) in fieldChosenCandidate.matchedSamples"
                    :key="i"
                    class="rounded-md bg-white px-8px py-2px font-mono text-12px text-slate-800 ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-100 dark:ring-white/12"
                  >
                    {{ sm }}
                  </span>
                </div>

                <NSpin :show="loadingSourceDetail">
                  <div class="dict-clean-table dict-slim-scroll max-h-440px overflow-y-auto">
                    <NTable size="small" :bordered="false" :single-line="false">
                      <thead>
                        <tr>
                          <th class="w-180px">非标码值</th>
                          <th>中文含义</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(it, idx) in matchedFieldSourceItems" :key="`${it.code}-${idx}`">
                          <td class="font-mono text-13px font-600 text-slate-900 dark:text-slate-100">{{ it.code }}</td>
                          <td class="text-12.5px text-slate-700 dark:text-slate-200">{{ it.name || '—' }}</td>
                        </tr>
                      </tbody>
                    </NTable>
                    <div
                      v-if="(matchedFieldSourceSet?.itemsJson?.length || 0) > 200"
                      class="dict-muted border-t border-slate-200/70 py-10px text-center text-12px dark:border-white/8"
                    >
                      仅预览前 200 项（共
                      <span>{{ matchedFieldSourceSet?.itemsJson?.length }}</span>
                      项），点击右上角「去转成标准码表」查看全量并生成标准映射
                    </div>
                  </div>
                </NSpin>
              </div>

              <!-- 命中标准代码集：代码集匹配验证与标准化入口 -->
              <NSpin v-else :show="fieldDiagLoading">
                <div v-if="fieldDiagResp" class="flex flex-col">
                  <!-- 顶部标题与操作栏 -->
                  <div
                    class="flex flex-wrap items-start justify-between gap-12px border-b border-slate-200/70 px-18px py-16px dark:border-white/8"
                  >
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-8px">
                        <span
                          class="rounded bg-sky-50 px-7px py-2px text-11.5px font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                        >
                          标准代码集匹配验证
                        </span>
                        <h3 class="m-0 text-15px font-600 text-slate-900 dark:text-slate-100">
                          {{ fieldDiagResp.codeSetName }}
                        </h3>
                        <span class="dict-muted font-mono text-12px">{{ fieldDiagResp.codeSetCode }}</span>
                      </div>
                      <div class="dict-muted mt-5px flex flex-wrap items-center gap-8px text-12.5px">
                        <span
                          v-if="fieldDiagResp.tableName && fieldDiagResp.columnName"
                          class="font-mono text-slate-700 dark:text-slate-200"
                        >
                          {{ fieldDiagResp.tableName }}.{{ fieldDiagResp.columnName }}
                        </span>
                        <span>
                          · {{ fieldDiagResp.samplingNote || SAMPLE_SOURCE_LABEL[fieldDiagResp.sampleSource] }}
                        </span>
                        <span>
                          · 归属系统
                          <strong class="font-mono text-slate-800 dark:text-slate-100">
                            {{ fieldDiagResp.sourceSystemCode }}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-8px">
                      <NButton
                        v-if="
                          fieldInputMode === 'column' && selectedColId && fieldDiagResp.sampleSource === 'PROFILE_TOP_N'
                        "
                        size="small"
                        quaternary
                        @click="() => fieldChosenCodeSetId && selectFieldCodeSet(fieldChosenCodeSetId, true)"
                      >
                        实时抽样复核
                      </NButton>
                      <NButton
                        v-if="canSaveSource && fieldInputMode === 'column' && selectedColId"
                        size="small"
                        :type="fieldDiagResp.untranslatedRows > 0 ? 'primary' : 'default'"
                        :secondary="fieldDiagResp.untranslatedRows === 0"
                        :loading="extractingFieldSource"
                        @click="handleExtractFieldToSourceSet"
                      >
                        {{ fieldDiagResp.untranslatedRows > 0 ? '去标准化未命中码值' : '收入客户码表池' }}
                      </NButton>
                    </div>
                  </div>

                  <!-- 匹配覆盖度核心视觉区：32px 焦点大数 + 三段构成条 + 清晰图例 -->
                  <div
                    class="border-b border-slate-200/70 bg-slate-50/55 px-18px py-16px dark:border-white/8 dark:bg-white/[0.02]"
                  >
                    <div class="flex flex-wrap items-end justify-between gap-12px">
                      <div class="flex flex-wrap items-baseline gap-10px tabular-nums">
                        <span
                          class="font-mono text-32px font-700 leading-none tracking-[-0.02em]"
                          :class="
                            fieldDiagResp.translationRate === null || fieldDiagResp.translationRate === undefined
                              ? 'text-slate-500'
                              : fieldDiagResp.translationRate < 85
                                ? 'text-rose-600 dark:text-rose-400'
                                : fieldDiagResp.translationRate < 95
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                          "
                        >
                          {{
                            fieldDiagResp.translationRate !== null && fieldDiagResp.translationRate !== undefined
                              ? `${fieldDiagResp.translationRate.toFixed(1)}%`
                              : '—'
                          }}
                        </span>
                        <span class="dict-muted text-12.5px">
                          代码集匹配覆盖率 · 有效样本 {{ fieldDiagResp.nonNullRows.toLocaleString() }} 行 ·
                          {{ fieldDiagResp.totalDistinctCount }} 种去重值
                        </span>
                      </div>
                      <span
                        v-if="fieldDiagResp.observedCoverageRatio < 0.999"
                        class="text-12px font-medium text-amber-700 tabular-nums dark:text-amber-300"
                      >
                        Top-10 覆盖 {{ (fieldDiagResp.observedCoverageRatio * 100).toFixed(1) }}% 有效行
                      </span>
                    </div>

                    <!-- 三段构成进度条 -->
                    <div
                      class="mt-12px flex h-8px w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10"
                    >
                      <div
                        v-if="fieldDiagResp.stdDirectRate > 0"
                        class="h-full bg-emerald-500 transition-all"
                        :style="{ width: `${fieldDiagResp.stdDirectRate}%` }"
                      />
                      <div
                        v-if="fieldDiagResp.crosswalkMappedRate > 0"
                        class="h-full bg-sky-500 transition-all"
                        :style="{ width: `${fieldDiagResp.crosswalkMappedRate}%` }"
                      />
                      <div
                        v-if="fieldDiagResp.untranslatedRate > 0"
                        class="h-full bg-rose-500 transition-all"
                        :style="{ width: `${fieldDiagResp.untranslatedRate}%` }"
                      />
                    </div>

                    <div class="mt-12px grid grid-cols-1 gap-8px text-12.5px tabular-nums sm:grid-cols-3">
                      <div class="flex items-center gap-6px">
                        <span class="h-8px w-8px shrink-0 rounded-full bg-emerald-500" />
                        <span class="dict-muted">标准码直通</span>
                        <strong class="font-mono text-slate-900 dark:text-slate-100">
                          {{ fieldDiagResp.stdDirectRate.toFixed(1) }}%
                        </strong>
                        <span class="dict-muted text-12px">({{ fieldDiagResp.stdDirectDistinctCount }}种)</span>
                      </div>
                      <div class="flex items-center gap-6px">
                        <span class="h-8px w-8px shrink-0 rounded-full bg-sky-500" />
                        <span class="dict-muted">已有映射命中</span>
                        <strong class="font-mono text-slate-900 dark:text-slate-100">
                          {{ fieldDiagResp.crosswalkMappedRate.toFixed(1) }}%
                        </strong>
                        <span class="dict-muted text-12px">({{ fieldDiagResp.crosswalkMappedDistinctCount }}种)</span>
                      </div>
                      <div class="flex items-center gap-6px">
                        <span class="h-8px w-8px shrink-0 rounded-full bg-rose-500" />
                        <span class="dict-muted">未命中待转标</span>
                        <strong
                          class="font-mono"
                          :class="
                            fieldDiagResp.untranslatedRows > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-200'
                          "
                        >
                          {{ fieldDiagResp.untranslatedRate.toFixed(1) }}%
                        </strong>
                        <span class="dict-muted text-12px">({{ fieldDiagResp.untranslatedDistinctCount }}种)</span>
                      </div>
                    </div>
                  </div>

                  <!-- 三页签明细区：未命中原值 / 已命中明细 / 标准代码项 -->
                  <div class="flex flex-col gap-12px p-18px">
                    <div class="flex flex-wrap items-center justify-between gap-8px">
                      <div class="dict-segmented" role="group" aria-label="代码集验证明细切换">
                        <button
                          type="button"
                          :aria-pressed="fieldDiagTab === 'untranslated'"
                          class="dict-seg-btn"
                          :class="{ 'is-selected': fieldDiagTab === 'untranslated' }"
                          @click="fieldDiagTab = 'untranslated'"
                        >
                          未命中原值 ({{ fieldDiagResp.untranslatedDistinctCount }})
                        </button>
                        <button
                          type="button"
                          :aria-pressed="fieldDiagTab === 'matched'"
                          class="dict-seg-btn"
                          :class="{ 'is-selected': fieldDiagTab === 'matched' }"
                          @click="fieldDiagTab = 'matched'"
                        >
                          已命中明细 ({{
                            fieldDiagResp.stdDirectDistinctCount + fieldDiagResp.crosswalkMappedDistinctCount
                          }})
                        </button>
                        <button
                          type="button"
                          :aria-pressed="fieldDiagTab === 'stdItems'"
                          class="dict-seg-btn"
                          :class="{ 'is-selected': fieldDiagTab === 'stdItems' }"
                          @click="fieldDiagTab = 'stdItems'"
                        >
                          标准代码项 ({{ selectedStdCodeItems.length }})
                        </button>
                      </div>
                      <NInput
                        v-if="fieldDiagTab === 'stdItems'"
                        v-model:value="stdItemKeyword"
                        size="tiny"
                        clearable
                        placeholder="搜索标准码值或中文名称..."
                        class="!w-210px"
                      />
                      <span v-else-if="fieldDiagResp.untranslatedRows > 0" class="dict-muted text-12px">
                        点击右上角「去标准化未命中码值」即可建立映射对照
                      </span>
                    </div>

                    <!-- 未命中原值表 -->
                    <div
                      v-if="fieldDiagTab === 'untranslated'"
                      class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-380px overflow-y-auto"
                    >
                      <NTable
                        v-if="fieldDiagResp.untranslatedValues.length > 0"
                        size="small"
                        :bordered="false"
                        :single-line="false"
                      >
                        <thead>
                          <tr>
                            <th class="w-165px">原始未命中值</th>
                            <th class="w-120px text-right">出现次数 / 占比</th>
                            <th class="w-185px">智能参考标准码</th>
                            <th>说明</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="(row, idx) in fieldDiagResp.untranslatedValues" :key="`${row.rawValue}-${idx}`">
                            <td>
                              <span class="font-mono text-13px font-600 text-rose-700 dark:text-rose-300">
                                {{ row.rawValue }}
                              </span>
                              <span v-if="row.sourceName" class="dict-muted ml-6px text-12px">
                                {{ row.sourceName }}
                              </span>
                            </td>
                            <td class="text-right font-mono text-12.5px tabular-nums">
                              <span>{{ row.count.toLocaleString() }}</span>
                              <span class="dict-muted ml-4px text-12px">({{ (row.ratio * 100).toFixed(1) }}%)</span>
                            </td>
                            <td class="text-12.5px">
                              <template v-if="row.suggestedTargetCode">
                                <span class="font-mono font-600 text-primary">{{ row.suggestedTargetCode }}</span>
                                <span v-if="row.suggestedTargetName" class="dict-muted ml-5px">
                                  {{ row.suggestedTargetName }}
                                </span>
                              </template>
                              <span v-else class="dict-muted">—</span>
                            </td>
                            <td class="dict-muted text-12px">{{ row.reason }}</td>
                          </tr>
                        </tbody>
                      </NTable>
                      <div
                        v-else
                        class="py-30px text-center text-13px font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        当前观测样本已 100% 命中该标准代码集，无需额外转码
                      </div>
                    </div>

                    <!-- 已命中明细表 -->
                    <div
                      v-else-if="fieldDiagTab === 'matched'"
                      class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-380px overflow-y-auto"
                    >
                      <NTable
                        v-if="fieldDiagResp.matchedValues.length > 0"
                        size="small"
                        :bordered="false"
                        :single-line="false"
                      >
                        <thead>
                          <tr>
                            <th class="w-150px">原始码值</th>
                            <th class="w-210px">对应标准码值</th>
                            <th class="w-110px">命中方式</th>
                            <th class="w-120px text-right">次数 / 占比</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="(row, idx) in fieldDiagResp.matchedValues" :key="`${row.rawValue}-${idx}`">
                            <td class="font-mono text-13px font-600 text-slate-900 dark:text-slate-100">
                              {{ row.rawValue }}
                            </td>
                            <td class="text-12.5px">
                              <span class="font-mono font-600 text-primary">{{ row.targetCode }}</span>
                              <span v-if="row.targetName" class="ml-6px text-slate-700 dark:text-slate-200">
                                {{ row.targetName }}
                              </span>
                            </td>
                            <td>
                              <NTag
                                size="tiny"
                                :bordered="false"
                                :type="row.hitType === 'STD_DIRECT' ? 'success' : 'info'"
                              >
                                {{ row.hitType === 'STD_DIRECT' ? '标准直通' : '已有映射' }}
                              </NTag>
                            </td>
                            <td class="text-right font-mono text-12.5px tabular-nums">
                              <span>{{ row.count.toLocaleString() }}</span>
                              <span class="dict-muted ml-4px text-12px">({{ (row.ratio * 100).toFixed(1) }}%)</span>
                            </td>
                          </tr>
                        </tbody>
                      </NTable>
                      <div v-else class="dict-muted py-30px text-center text-12.5px">暂无已命中标准码的样本值</div>
                    </div>

                    <!-- 标准代码项全量核对表（同屏查阅，无需跳页） -->
                    <NSpin v-else :show="loadingStdCodeItems">
                      <div class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-380px overflow-y-auto">
                        <NTable
                          v-if="filteredStdCodeItems.length > 0"
                          size="small"
                          :bordered="false"
                          :single-line="false"
                        >
                          <thead>
                            <tr>
                              <th class="w-160px">标准码值</th>
                              <th>中文含义</th>
                              <th class="w-90px">状态</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr v-for="it in filteredStdCodeItems" :key="String(it.itemId || it.codeValue)">
                              <td class="font-mono text-13px font-600 text-slate-900 dark:text-slate-100">
                                {{ it.codeValue }}
                              </td>
                              <td class="text-12.5px text-slate-700 dark:text-slate-200">{{ it.codeName }}</td>
                              <td>
                                <NTag
                                  size="tiny"
                                  :bordered="false"
                                  :type="it.validFlag === '1' ? 'success' : 'warning'"
                                >
                                  {{ it.validFlag === '1' ? '有效' : '废止' }}
                                </NTag>
                              </td>
                            </tr>
                          </tbody>
                        </NTable>
                        <div v-else class="dict-muted py-30px text-center text-12.5px">暂无匹配的标准代码项</div>
                        <div
                          v-if="selectedStdCodeItems.length > 300 && !stdItemKeyword.trim()"
                          class="dict-muted border-t border-slate-200/70 py-8px text-center text-12px dark:border-white/8"
                        >
                          仅展示前 300 项（共 {{ selectedStdCodeItems.length }} 项），可输入上方关键词快速检索
                        </div>
                      </div>
                    </NSpin>
                  </div>
                </div>

                <div v-else class="dict-muted flex min-h-300px items-center justify-center p-24px text-13px">
                  点击左侧任意推荐代码集，即可验证匹配覆盖情况并查阅标准代码项
                </div>
              </NSpin>
            </div>
          </div>
        </section>

        <!-- 初始引导空状态：三步清晰进度指示 + 快捷胶囊点选 -->
        <section v-else class="dict-panel flex flex-col items-center justify-center px-28px py-48px text-center">
          <!-- 三步进度胶囊条 -->
          <div
            v-if="fieldInputMode === 'column'"
            class="mb-18px flex flex-wrap items-center justify-center gap-8px text-12px"
          >
            <span
              class="inline-flex items-center gap-5px rounded-full px-10px py-3px font-medium"
              :class="
                selectedDsId
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-primary/10 text-primary'
              "
            >
              <span class="font-mono">1</span>
              <span>选数据源</span>
            </span>
            <span class="dict-muted" aria-hidden="true">→</span>
            <span
              class="inline-flex items-center gap-5px rounded-full px-10px py-3px font-medium"
              :class="
                selectedTableId
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : selectedDsId
                    ? 'bg-primary/10 text-primary'
                    : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
              "
            >
              <span class="font-mono">2</span>
              <span>选数据表</span>
            </span>
            <span class="dict-muted" aria-hidden="true">→</span>
            <span
              class="inline-flex items-center gap-5px rounded-full px-10px py-3px font-medium"
              :class="
                selectedTableId
                  ? 'bg-primary/10 text-primary'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
              "
            >
              <span class="font-mono">3</span>
              <span>选字段诊断翻译率</span>
            </span>
          </div>

          <h2 class="m-0 text-15.5px font-600 text-slate-900 dark:text-slate-100">
            依次选择数据源、数据表和字段，查出最匹配的代码集并诊断翻译率
          </h2>
          <p class="dict-muted mb-0 mt-8px max-w-540px text-13px leading-20px">
            支持按「全部 / 仅标准 /
            仅非标」和代码集名称缩圈检索；右侧直接呈现标准码直通率、已有映射命中率与高频未翻译原值，需要补码时一键转入「非标码表转标准」。
          </p>

          <!-- 第 1 步快捷点选：数据源 -->
          <div
            v-if="fieldInputMode === 'column' && !selectedDsId && datasources.length > 0"
            class="mt-22px flex max-w-740px flex-wrap items-center justify-center gap-8px"
          >
            <span class="dict-muted mb-2px w-full text-12px">点击快捷选择数据源</span>
            <button
              v-for="ds in datasources.slice(0, 8)"
              :key="String(ds.dsId)"
              type="button"
              class="dict-pill-chip dict-focusable !rounded-full"
              @click="handleSelectDatasource(ds.dsId)"
            >
              <span>{{ ds.dsName }}</span>
              <span class="dict-muted font-mono text-11.5px">{{ ds.dsType }}</span>
            </button>
          </div>

          <!-- 第 2 步快捷点选：数据表 -->
          <NSpin
            v-else-if="fieldInputMode === 'column' && selectedDsId && !selectedTableId"
            :show="loadingTables"
            class="mt-22px w-full max-w-760px"
          >
            <div v-if="dsTables.length > 0" class="flex flex-wrap items-center justify-center gap-8px">
              <span class="dict-muted mb-2px w-full text-12px">
                点击快捷选择数据表（共 {{ dsTables.length }} 张，可在上方输入表名搜索）
              </span>
              <button
                v-for="tbl in dsTables.slice(0, 12)"
                :key="String(tbl.tableId)"
                type="button"
                class="dict-pill-chip dict-focusable !rounded-full"
                @click="handleSelectTable(tbl.tableId)"
              >
                <span class="font-mono">{{ tbl.tableName }}</span>
                <span v-if="tbl.displayComment || tbl.sourceComment" class="dict-muted text-12px">
                  {{ tbl.displayComment || tbl.sourceComment }}
                </span>
              </button>
            </div>
            <div v-else-if="!loadingTables" class="dict-muted text-12.5px">
              当前数据源暂无已同步的物理表，请先在元数据中心同步表结构或切换其他数据源
            </div>
          </NSpin>

          <!-- 第 3 步快捷点选：字段 -->
          <NSpin
            v-else-if="fieldInputMode === 'column' && selectedTableId && !selectedColId"
            :show="loadingCols"
            class="mt-22px w-full max-w-760px"
          >
            <div v-if="tableColumns.length > 0" class="flex flex-wrap items-center justify-center gap-8px">
              <span class="dict-muted mb-2px w-full text-12px">
                点击该表任意字段立即查找代码集（共 {{ tableColumns.length }} 个字段）
              </span>
              <button
                v-for="col in tableColumns.slice(0, 24)"
                :key="String(col.columnId)"
                type="button"
                class="dict-pill-chip dict-focusable !rounded-full"
                @click="handleSelectColumn(col.columnId)"
              >
                <span class="font-mono">{{ col.columnName }}</span>
                <span v-if="col.displayComment || col.displayName || col.sourceComment" class="dict-muted text-12px">
                  {{ col.displayComment || col.displayName || col.sourceComment }}
                </span>
              </button>
            </div>
            <div v-else-if="!loadingCols" class="dict-muted text-12.5px">该数据表暂无字段元数据</div>
          </NSpin>
        </section>
      </NSpin>
    </template>

    <!-- ==================== 视图 2：非标码表转标准（一体化 macOS 发丝线主从分栏） ==================== -->
    <template v-else-if="mode === 'source'">
      <section class="dict-panel overflow-hidden">
        <div class="grid min-h-580px grid-cols-1 lg:grid-cols-12">
          <!-- 左侧：非标码表侧栏 -->
          <aside class="dict-split-aside flex flex-col lg:col-span-4">
            <div class="dict-split-header">
              <div class="flex items-center gap-8px">
                <h2 class="m-0 text-13.5px font-600 text-slate-900 dark:text-slate-100">客户非标码表</h2>
                <span class="dict-count-pill tabular-nums">{{ sourceSets.length }}</span>
              </div>
              <div v-if="canSaveSource" class="flex items-center gap-6px">
                <NButton size="tiny" type="primary" secondary @click="scanModalShow = true">从源库导入</NButton>
                <NButton size="tiny" secondary @click="pasteModalShow = true">粘贴新建</NButton>
              </div>
            </div>

            <div class="border-b border-slate-200/70 px-14px py-10px dark:border-white/8">
              <NInput
                v-model:value="sourceKeyword"
                size="small"
                clearable
                placeholder="搜索非标码表名称或来源系统..."
              />
            </div>

            <div class="dict-slim-scroll max-h-620px flex-1 overflow-y-auto">
              <div
                v-for="s in filteredSourceSets"
                :key="String(s.sourceSetId)"
                role="button"
                tabindex="0"
                class="dict-split-row group"
                :class="{ 'is-active': String(selectedSourceSetId ?? '') === String(s.sourceSetId) }"
                @click="selectSourceSet(s)"
                @keyup.enter="selectSourceSet(s)"
              >
                <div class="flex items-start justify-between gap-8px">
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-13.5px font-600 text-slate-900 dark:text-slate-100">{{ s.setName }}</div>
                    <div class="dict-muted mt-3px flex flex-wrap items-center gap-6px text-12px">
                      <span class="font-mono">{{ s.sourceSystemCode }}</span>
                      <span aria-hidden="true">·</span>
                      <span class="tabular-nums">{{ s.itemCount }} 项</span>
                      <span v-if="s.rawTableName" class="truncate font-mono">· {{ s.rawTableName }}</span>
                    </div>
                    <div class="mt-6px flex items-center gap-6px text-12px">
                      <span
                        class="inline-flex shrink-0 items-center gap-5px font-medium"
                        :class="SOURCE_STATUS_META[s.status]?.text || 'text-amber-700'"
                      >
                        <span
                          class="h-6px w-6px rounded-full"
                          :class="SOURCE_STATUS_META[s.status]?.dot || 'bg-amber-500'"
                        />
                        {{ SOURCE_STATUS_META[s.status]?.label || '待对标' }}
                      </span>
                      <span v-if="s.suggestedCodeSetId" class="dict-muted truncate">
                        → {{ getCodeSetName(s.suggestedCodeSetId) }}
                      </span>
                    </div>
                  </div>

                  <div
                    v-if="canRemoveSource"
                    class="shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                    @click.stop
                  >
                    <NPopconfirm @positive-click="handleDeleteSourceSet(s.sourceSetId)">
                      <template #trigger>
                        <NButton size="tiny" quaternary type="error">删除</NButton>
                      </template>
                      确认删除「{{ s.setName }}」？
                    </NPopconfirm>
                  </div>
                </div>
              </div>

              <NEmpty
                v-if="filteredSourceSets.length === 0"
                description="暂无客户非标码表，点击上方「从源库导入」或「粘贴新建」"
                class="px-16px py-42px"
              />
            </div>
          </aside>

          <!-- 右侧：推荐标准代码集 + 映射对照直出工作区 -->
          <div class="dict-split-main flex flex-col lg:col-span-8">
            <template v-if="activeSourceSet">
              <!-- 当前非标码表头栏 -->
              <div
                class="flex flex-wrap items-center justify-between gap-10px border-b border-slate-200/70 px-18px py-14px dark:border-white/8"
              >
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-8px">
                    <h3 class="m-0 text-15px font-600 text-slate-900 dark:text-slate-100">
                      {{ activeSourceSet.setName }}
                    </h3>
                    <span
                      class="rounded-md bg-slate-100 px-7px py-1px font-mono text-12px text-slate-700 dark:bg-white/10 dark:text-slate-200"
                    >
                      {{ activeSourceSet.sourceSystemCode }}
                    </span>
                    <span
                      v-if="srcMatchedSummary"
                      class="rounded-full bg-emerald-50 px-8px py-1px text-11.5px font-medium text-emerald-700 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      自动匹配 {{ srcMatchedSummary.high }} / {{ srcMatchedSummary.total }} 项
                    </span>
                    <NTag v-if="activeSourceSet.truncated === '1'" size="tiny" type="warning" :bordered="false">
                      已按上限保留 5000 项
                    </NTag>
                  </div>
                  <div class="dict-muted mt-4px text-12.5px">
                    共 {{ activeSourceSet.itemCount }} 个非标码值
                    <span v-if="activeSourceSet.rawTableName" class="ml-6px font-mono">
                      · 来源表 {{ activeSourceSet.rawTableName }}
                      <template v-if="activeSourceSet.typeColValue">
                        （{{ activeSourceSet.typeColName }}={{ activeSourceSet.typeColValue }}）
                      </template>
                    </span>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-8px">
                  <NButton size="small" secondary @click="openRelDrawer">关联业务字段</NButton>
                  <NButton
                    v-if="canPromoteSource && activeSourceSet.status !== 'PROMOTED'"
                    size="small"
                    secondary
                    @click="handlePromoteActiveSource"
                  >
                    无国标？升格为新标准
                  </NButton>
                </div>
              </div>

              <!-- 自动推荐标准代码集平滑条 -->
              <div
                class="flex flex-col gap-10px border-b border-slate-200/70 bg-slate-50/55 px-18px py-12px dark:border-white/8 dark:bg-white/[0.02]"
              >
                <div class="flex flex-wrap items-center justify-between gap-8px">
                  <span class="text-12.5px font-600 text-slate-800 dark:text-slate-100">推荐目标标准代码集</span>
                  <div class="flex flex-wrap items-center gap-6px">
                    <NInput
                      v-model:value="srcNameFilter"
                      size="tiny"
                      clearable
                      placeholder="限定标准名称，如：案件、证件"
                      class="!w-190px"
                      @keyup.enter="rediscoverSourceStandards"
                      @clear="rediscoverSourceStandards"
                    />
                    <NButton size="tiny" secondary :loading="srcDiscoverLoading" @click="rediscoverSourceStandards">
                      按范围推荐
                    </NButton>
                    <NSelect
                      :value="srcChosenCodeSetId"
                      :options="codeSetOptions"
                      filterable
                      size="tiny"
                      placeholder="或手动指定其他标准..."
                      class="!w-210px"
                      @update:value="selectSourceTargetCodeSet"
                    />
                  </div>
                </div>

                <NSpin :show="srcDiscoverLoading">
                  <div v-if="srcCandidates.length > 0" class="flex flex-wrap gap-8px">
                    <button
                      v-for="(cand, idx) in srcCandidates"
                      :key="getCandidateKey(cand)"
                      type="button"
                      :aria-pressed="String(srcChosenCodeSetId ?? '') === String(cand.codeSetId ?? '')"
                      class="dict-pill-chip dict-focusable"
                      :class="{ 'is-active': String(srcChosenCodeSetId ?? '') === String(cand.codeSetId ?? '') }"
                      @click="cand.codeSetId && selectSourceTargetCodeSet(cand.codeSetId)"
                    >
                      <span class="dict-muted font-mono text-11.5px tabular-nums">{{ idx + 1 }}</span>
                      <span>{{ cand.codeSetName }}</span>
                      <span class="dict-muted font-mono text-11.5px">{{ cand.codeSetCode }}</span>
                      <span
                        class="rounded bg-emerald-50 px-5px py-0 font-mono text-11.5px font-600 text-emerald-700 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        {{ Math.round(cand.totalScore) }}分
                      </span>
                    </button>
                  </div>
                  <div v-else-if="!srcDiscoverLoading" class="dict-muted text-12.5px">
                    暂未找到高相似度现行标准，可在右上角下拉框手动指定，或点击「无国标？升格为新标准」将其沉淀为扩展标准。
                  </div>
                </NSpin>
              </div>

              <!-- 映射对照关系编辑表 -->
              <div class="p-18px">
                <CodeMappingEditor
                  :sniff-resp="srcSniffResp"
                  :loading="srcSniffLoading"
                  :source-system-code="activeSourceSet.sourceSystemCode || '*'"
                  :source-set-id="activeSourceSet.sourceSetId"
                  empty-hint="请在上方选择一个推荐的标准代码集，系统将立即给出每条码值的映射关系"
                  @saved="handleMappingSaved"
                />
              </div>
            </template>

            <div v-else class="flex flex-1 flex-col items-center justify-center px-28px py-48px text-center">
              <h3 class="m-0 text-15.5px font-600 text-slate-900 dark:text-slate-100">从左侧选择或导入一套非标码表</h3>
              <p class="dict-muted mb-0 mt-8px max-w-440px text-13px leading-20px">
                系统会自动从全量标准代码集中找出最匹配的一项，并直接列出每条原码值对应的标准码值，微调后一键保存。
              </p>
              <div v-if="canSaveSource" class="mt-18px flex gap-8px">
                <NButton size="small" type="primary" @click="scanModalShow = true">从源库批量导入码表</NButton>
                <NButton size="small" secondary @click="pasteModalShow = true">手动粘贴非标码表</NButton>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- ==================== 视图 3：已保存映射台账 ==================== -->
    <template v-else>
      <section class="dict-panel overflow-hidden">
        <div class="dict-bar-strip flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="filterCodeSetId"
            :options="codeSetOptions"
            clearable
            filterable
            size="small"
            placeholder="按标准代码集筛选"
            class="!w-235px"
            @update:value="loadSavedMappings"
          />
          <NSelect
            v-model:value="filterSysCode"
            :options="sourceSystemOptions"
            clearable
            filterable
            size="small"
            placeholder="按来源系统筛选"
            class="!w-195px"
            @update:value="loadSavedMappings"
          />
          <NSelect
            v-model:value="filterAction"
            :options="[
              { label: '转为标准码', value: 'MAP' },
              { label: '保留原值', value: 'KEEP_RAW' },
              { label: '标为异常', value: 'DIRTY_ISOLATE' }
            ]"
            clearable
            size="small"
            placeholder="处理方式"
            class="!w-130px"
            @update:value="loadSavedMappings"
          />
          <NInput
            v-model:value="filterKeyword"
            size="small"
            clearable
            placeholder="搜索原码值或标准码..."
            class="!w-180px"
            @keyup.enter="loadSavedMappings"
          />
          <div class="ml-auto flex items-center gap-8px">
            <span class="dict-count-pill tabular-nums">共 {{ crosswalks.length }} 条</span>
            <NButton size="small" quaternary @click="resetSavedFilters">重置</NButton>
            <NButton size="small" type="primary" secondary @click="loadSavedMappings">查询</NButton>
          </div>
        </div>

        <NSpin :show="savedLoading">
          <div class="dict-clean-table overflow-x-auto">
            <NTable size="small" :bordered="false" :single-line="false">
              <thead>
                <tr>
                  <th>所属标准代码集</th>
                  <th class="w-175px">来源系统</th>
                  <th class="w-185px">原始码值</th>
                  <th class="w-145px">标准码值</th>
                  <th class="w-120px">处理方式</th>
                  <th v-if="canMapping" class="w-80px text-center">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in crosswalks" :key="String(row.mappingId)">
                  <td class="text-12.5px font-medium text-slate-900 dark:text-slate-100">
                    {{ getCodeSetName(row.codeSetId) }}
                  </td>
                  <td>
                    <span v-if="row.sourceSystemCode === '*'" class="dict-muted text-12.5px">所有系统通用</span>
                    <template v-else>
                      <div class="font-mono text-12.5px text-slate-800 dark:text-slate-100">
                        {{ row.sourceSystemCode }}
                      </div>
                      <div v-if="appNameByCode.get(row.sourceSystemCode)" class="dict-muted text-11.5px">
                        {{ appNameByCode.get(row.sourceSystemCode) }}
                      </div>
                    </template>
                  </td>
                  <td>
                    <span class="font-mono text-13px font-600 text-slate-900 dark:text-slate-100">
                      {{ row.sourceCode }}
                    </span>
                    <span v-if="row.sourceName" class="dict-muted ml-6px text-12px">{{ row.sourceName }}</span>
                  </td>
                  <td class="font-mono text-13px font-600 text-primary">{{ row.targetCode || '—' }}</td>
                  <td>
                    <NTag size="tiny" :bordered="false" :type="ACTION_LABEL[row.mappingAction]?.type || 'default'">
                      {{ ACTION_LABEL[row.mappingAction]?.label || row.mappingAction }}
                    </NTag>
                  </td>
                  <td v-if="canMapping" class="text-center">
                    <NPopconfirm @positive-click="handleDeleteCrosswalk(row.mappingId)">
                      <template #trigger>
                        <NButton size="tiny" quaternary type="error">删除</NButton>
                      </template>
                      确认删除该映射规则？
                    </NPopconfirm>
                  </td>
                </tr>
              </tbody>
            </NTable>
            <NEmpty
              v-if="!savedLoading && crosswalks.length === 0"
              description="暂无已保存的码值映射记录"
              class="py-42px"
            >
              <template #extra>
                <NSpace size="small">
                  <NButton size="small" type="primary" secondary @click="emit('switchMode', 'field')">
                    去字段查代码集
                  </NButton>
                  <NButton size="small" secondary @click="emit('switchMode', 'source')">去非标码表转标准</NButton>
                </NSpace>
              </template>
            </NEmpty>
          </div>
        </NSpin>
      </section>
    </template>

    <!-- ==================== 弹窗与渐进披露抽屉 ==================== -->

    <!-- 手动粘贴新建非标码表弹窗 -->
    <NModal v-model:show="pasteModalShow" preset="card" title="新建非标码表" class="w-540px">
      <NForm label-placement="top" size="small" :show-feedback="false" class="flex flex-col gap-12px">
        <div class="grid grid-cols-2 gap-10px">
          <NFormItem label="非标码表名称" required>
            <NInput v-model:value="pasteForm.setName" placeholder="如：旅馆业性别码表" />
          </NFormItem>
          <NFormItem label="来源业务系统（留空或 * 为通用）">
            <NSelect v-model:value="pasteForm.sourceSystemCode" :options="sourceSystemOptions" filterable tag />
          </NFormItem>
        </div>
        <NFormItem label="原物理表名（选填）">
          <NInput v-model:value="pasteForm.rawTableName" placeholder="如：dm_xb" class="font-mono" />
        </NFormItem>
        <NFormItem label="码值清单（每行一条：码值,含义）" required>
          <NInput
            v-model:value="pasteForm.itemsText"
            type="textarea"
            :rows="6"
            class="font-mono"
            placeholder="0,男&#10;1,女&#10;2,未知"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="pasteModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="pasteSaving" @click="handleSavePastedSourceSet">
            保存并自动推荐标准
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 从源库批量导入客户字典表 -->
    <SourceDictScanModal v-model:show="scanModalShow" :datasources="datasources" @extracted="handleSourceExtracted" />

    <!-- 关联业务字段抽屉 -->
    <NDrawer v-model:show="relDrawerShow" width="min(720px, 92vw)" placement="right">
      <NDrawerContent :title="`关联业务字段 · ${activeSourceSet?.setName || ''}`" closable :native-scrollbar="false">
        <div class="flex flex-col gap-12px">
          <div
            class="dict-filter-bar flex flex-wrap items-center justify-between gap-10px text-12.5px text-slate-700 dark:text-slate-200"
          >
            <span>
              自动扫描同数据源业务表，找出值域落在此码表中的字段。确认关联后，字段查代码集时会自动带出中文含义。
            </span>
            <NSpace size="small">
              <NButton
                size="tiny"
                type="primary"
                secondary
                :loading="relDiscovering"
                @click="handleDiscoverRelCols(false)"
              >
                快速扫描
              </NButton>
              <NButton size="tiny" secondary :loading="relDiscovering" @click="handleDiscoverRelCols(true)">
                深度抽样扫描
              </NButton>
            </NSpace>
          </div>
          <NSpin :show="relLoading || relDiscovering">
            <div class="dict-table-wrap dict-clean-table">
              <NTable size="small" :bordered="false" :single-line="false">
                <thead>
                  <tr>
                    <th>业务表与字段</th>
                    <th class="w-90px text-right">匹配度</th>
                    <th>匹配说明</th>
                    <th class="w-120px text-center">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="rel in relList" :key="String(rel.relId)">
                    <td>
                      <div class="font-mono text-12.5px font-600 text-slate-900 dark:text-slate-100">
                        {{ rel.tableName }}.{{ rel.columnName }}
                      </div>
                      <div class="dict-muted text-12px">{{ rel.columnComment || rel.tableComment || '—' }}</div>
                    </td>
                    <td class="text-right font-mono text-12.5px font-600 text-primary tabular-nums">
                      {{ Math.round(Number(rel.confidenceScore || 0)) }}%
                    </td>
                    <td class="text-12px text-slate-700 dark:text-slate-200">{{ rel.matchReason }}</td>
                    <td class="text-center">
                      <NSpace size="small" justify="center">
                        <NButton
                          v-if="rel.confirmStatus !== 'CONFIRMED'"
                          size="tiny"
                          type="primary"
                          secondary
                          @click="handleConfirmRel(rel)"
                        >
                          确认
                        </NButton>
                        <NTag v-else size="tiny" type="success" :bordered="false">已确认</NTag>
                        <NButton size="tiny" quaternary type="error" @click="handleRejectRel(rel)">移除</NButton>
                      </NSpace>
                    </td>
                  </tr>
                </tbody>
              </NTable>
              <NEmpty
                v-if="!relLoading && !relDiscovering && relList.length === 0"
                description="暂无关联业务字段，点击上方「快速扫描」自动查找"
                class="py-30px"
              />
            </div>
          </NSpin>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 更多工具 1：生成转码 SQL 与同步对照表抽屉 -->
    <NDrawer v-model:show="sqlDrawerShow" width="min(920px, 94vw)" placement="right">
      <NDrawerContent title="生成转码 SQL 与同步对照表" closable :native-scrollbar="false">
        <div class="flex flex-col gap-12px">
          <div class="dict-filter-bar grid grid-cols-1 gap-10px md:grid-cols-12">
            <NFormItem label="标准代码集" class="md:col-span-4" :show-feedback="false">
              <NSelect v-model:value="compileForm.codeSetId" :options="codeSetOptions" filterable size="small" />
            </NFormItem>
            <NFormItem label="来源系统" class="md:col-span-3" :show-feedback="false">
              <NSelect
                v-model:value="compileForm.sourceSystemCode"
                :options="sourceSystemOptions"
                filterable
                tag
                size="small"
              />
            </NFormItem>
            <NFormItem label="数据库方言" class="md:col-span-2" :show-feedback="false">
              <NSelect v-model:value="compileForm.dialect" :options="DIALECT_OPTIONS" size="small" />
            </NFormItem>
            <NFormItem label="生成模式" class="md:col-span-3" :show-feedback="false">
              <NSelect
                v-model:value="compileForm.overrideMode"
                :options="[
                  { label: '自动选择', value: 'AUTO' },
                  { label: '内联 CASE WHEN', value: 'INLINE_CASE' },
                  { label: '对照表 LEFT JOIN', value: 'LOOKUP_JOIN' }
                ]"
                size="small"
              />
            </NFormItem>
            <NFormItem label="关联数据元（可选）" class="md:col-span-4" :show-feedback="false">
              <NSelect
                v-model:value="compileForm.deId"
                :options="dataElements.map(d => ({ label: `${d.cnName} (${d.internalId})`, value: d.deId }))"
                clearable
                filterable
                size="small"
              />
            </NFormItem>
            <NFormItem label="物理表名" class="md:col-span-3" :show-feedback="false">
              <NInput v-model:value="compileForm.tableName" size="small" class="font-mono" />
            </NFormItem>
            <NFormItem label="物理列名" class="md:col-span-2" :show-feedback="false">
              <NInput v-model:value="compileForm.columnName" size="small" class="font-mono" />
            </NFormItem>
            <div class="flex items-end justify-end gap-6px md:col-span-3">
              <NButton size="small" type="primary" :loading="compiling" @click="handleCompileSql">生成 SQL</NButton>
              <NButton v-if="canMapping" size="small" secondary @click="matShow = true">同步对照表</NButton>
            </div>
          </div>

          <template v-if="compiled">
            <div class="dict-muted flex items-center justify-between text-12.5px">
              <span>{{ compiled.routingReason }}</span>
              <NButton size="tiny" secondary @click="copyActiveSql">复制当前 SQL</NButton>
            </div>
            <NTabs v-model:value="sqlTab" type="segment" size="small">
              <NTabPane name="transcode" tab="转码查询" />
              <NTabPane name="crosswalkDdl" tab="对照表建表" />
              <NTabPane name="quarantine" tab="异常隔离" />
              <NTabPane name="recon" tab="对账核验" />
              <NTabPane name="replay" tab="补码回流" />
            </NTabs>
            <pre class="dict-code-block dict-slim-scroll max-h-420px">{{ activeSqlText }}</pre>
          </template>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 同步对照表到目标库弹窗 -->
    <NModal v-model:show="matShow" preset="card" title="同步码值对照表至目标数仓" class="w-520px">
      <NForm label-placement="top" size="small" :show-feedback="false" class="flex flex-col gap-10px">
        <NFormItem label="目标数据源（留空同步至平台治理库）">
          <NSelect
            v-model:value="matForm.targetDsId"
            :options="datasources.map(d => ({ label: `${d.dsName} (${d.dsType})`, value: d.dsId }))"
            clearable
            filterable
            placeholder="默认：平台治理库"
          />
        </NFormItem>
        <NFormItem label="目标库 / Schema（选填）">
          <NInput v-model:value="matForm.schemaName" placeholder="留空使用默认库" />
        </NFormItem>
        <NAlert v-if="matResult" type="success" :bordered="false" class="text-12px">
          同步完成：{{ matResult.targetLabel }} · 表 {{ matResult.tableName }} · 共 {{ matResult.rowCount }} 条
        </NAlert>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="matShow = false">关闭</NButton>
          <NButton size="small" type="primary" :loading="matLoading" @click="handleMaterialize">立即同步</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 更多工具 2：同义词词典管理抽屉 -->
    <NDrawer v-model:show="synonymDrawerShow" width="min(760px, 92vw)" placement="right">
      <NDrawerContent :title="`同义词词典（${synonyms.length}）`" closable :native-scrollbar="false">
        <div class="flex flex-col gap-12px">
          <div class="flex flex-wrap gap-8px">
            <NSelect
              v-model:value="synFilterCodeSetId"
              :options="codeSetOptions"
              clearable
              filterable
              size="small"
              placeholder="按标准代码集筛选"
              class="!w-240px"
            />
            <NInput
              v-model:value="synKeyword"
              size="small"
              clearable
              placeholder="搜索同义词或标准码..."
              class="!w-200px"
            />
          </div>
          <div class="dict-table-wrap dict-clean-table">
            <NTable size="small" :bordered="false" :single-line="false">
              <thead>
                <tr>
                  <th>标准代码集</th>
                  <th class="w-150px">同义表达</th>
                  <th class="w-100px">标准码</th>
                  <th class="w-80px text-right">命中</th>
                  <th v-if="canMapping" class="w-70px text-center">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="kb in filteredSynonyms" :key="String(kb.kbId)">
                  <td class="text-12.5px">{{ getCodeSetName(kb.codeSetId) }}</td>
                  <td class="font-mono text-12.5px font-600 text-slate-900 dark:text-slate-100">
                    {{ kb.sourceTokenNorm }}
                  </td>
                  <td class="font-mono text-12.5px font-600 text-primary">{{ kb.targetCode }}</td>
                  <td class="text-right font-mono text-12px tabular-nums">{{ kb.hitCount }}</td>
                  <td v-if="canMapping" class="text-center">
                    <NPopconfirm @positive-click="handleDeleteSynonym(kb.kbId)">
                      <template #trigger>
                        <NButton size="tiny" quaternary type="error">删除</NButton>
                      </template>
                      确认删除该同义词？
                    </NPopconfirm>
                  </td>
                </tr>
              </tbody>
            </NTable>
            <NEmpty v-if="filteredSynonyms.length === 0" description="暂无同义词记录" class="py-28px" />
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
