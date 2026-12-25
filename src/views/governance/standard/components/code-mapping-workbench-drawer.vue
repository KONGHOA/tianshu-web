<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchBatchConfirmCrosswalk,
  fetchDiscoverCodeSets,
  fetchExportCoFillExcel,
  fetchImportCoFillExcel,
  fetchPreviewMaskedSamples,
  fetchResolveSourceSystem,
  fetchSearchPhysicalColumns,
  fetchSniffAndMatchCodes,
  fetchStdCodeSets,
  fetchStdSourceCodeSets
} from '@/service/api/governance';
import { fetchGetApplicationOptions } from '@/service/api/metadata/application';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'StdCodeMappingWorkbenchDrawer' });

interface Props {
  defaultCodeSetId?: CommonType.IdType | null;
  defaultSourceSetId?: CommonType.IdType | null;
  defaultColumnId?: CommonType.IdType | null;
  defaultColumnLabel?: string;
  defaultSourceSystemCode?: string;
  autoSniff?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  defaultCodeSetId: null,
  defaultSourceSetId: null,
  defaultColumnId: null,
  defaultColumnLabel: '',
  defaultSourceSystemCode: '',
  autoSniff: false
});

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{
  (e: 'saved'): void;
  (e: 'codeSetSelected', codeSetId: CommonType.IdType): void;
}>();
const { hasAuth } = useAuth();
const canBatchConfirm = computed(() => hasAuth('governance:standard:mapping'));
const canExportCoFill = computed(() => hasAuth(['governance:standard:export', 'governance:standard:mapping']));
const canImportCoFill = computed(() => hasAuth(['governance:standard:import', 'governance:standard:mapping']));

const sniffMode = ref<'column' | 'sourceSet' | 'manual'>('column');
const codeSetId = ref<CommonType.IdType | null>(null);
const sourceSystemCode = ref('SYS_GA_BIZ');
const columnId = ref<CommonType.IdType | null>(null);
const sourceSetId = ref<CommonType.IdType | null>(null);
const deepSample = ref(false);
const DEFAULT_MANUAL_SAMPLE = '1,5000\nM,2200\n男,1500\n430122,400\n保密枚举,180\n@@ERR,60';
const manualText = ref(DEFAULT_MANUAL_SAMPLE);

const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const sourceSets = ref<Api.GovernanceStandard.StdSourceCodeSet[]>([]);
const applications = ref<Api.Metadata.Application[]>([]);
const physCols = ref<Api.GovernanceStandard.PhysicalColumnOption[]>([]);
const physKeyword = ref('');
const searchingCols = ref(false);

const configCollapsed = ref(false);
const configError = ref('');
const sniffing = ref(false);
const confirming = ref(false);
const discovering = ref(false);
const discoverResp = ref<Api.GovernanceStandard.StdCodeSetDiscoverVo | null>(null);
const sniffResp = ref<Api.GovernanceStandard.StdSniffMatchVo | null>(null);
const activeBucket = ref<'ALL' | 'HIGH_CONFIDENCE' | 'MEDIUM_REVIEW' | 'LOW_DIRTY'>('ALL');

interface EditableProposalRow extends Api.GovernanceStandard.MatchProposal {
  checked: boolean;
  editAction: string;
  editTargetCode: string;
}

const editableRows = ref<EditableProposalRow[]>([]);

// 脱敏上下文行样本透视弹窗
const sampleModalShow = ref(false);
const sampleLoading = ref(false);
const sampleTargetVal = ref('');
const sampleRows = ref<Record<string, any>[]>([]);

// FastExcel 协填回导
const importing = ref(false);
const importFileInput = ref<HTMLInputElement | null>(null);

const selectedCodeSet = computed(
  () => codeSets.value.find(c => String(c.codeSetId) === String(codeSetId.value ?? '')) || null
);

const selectedColumn = computed(
  () => physCols.value.find(c => String(c.columnId) === String(columnId.value ?? '')) || null
);

const selectedSourceSet = computed(
  () => sourceSets.value.find(s => String(s.sourceSetId) === String(sourceSetId.value ?? '')) || null
);

const sourceSystemOptions = computed(() => {
  const seen = new Set<string>(['*']);
  const opts: Array<{ label: string; value: string }> = [{ label: '* · 全局通用（所有系统默认继承）', value: '*' }];
  for (const app of applications.value) {
    if (app.appCode && !seen.has(app.appCode)) {
      seen.add(app.appCode);
      opts.push({ label: `${app.appCode} · ${app.appName}`, value: app.appCode });
    }
  }
  for (const s of sourceSets.value) {
    const code = s.sourceSystemCode?.trim();
    if (code && !seen.has(code)) {
      seen.add(code);
      opts.push({ label: s.sourceSystemName ? `${code} · ${s.sourceSystemName}` : code, value: code });
    }
  }
  const cur = sourceSystemCode.value?.trim();
  if (cur && !seen.has(cur)) {
    opts.push({ label: cur, value: cur });
  }
  return opts;
});

const validStdCodeOptions = computed(() =>
  (sniffResp.value?.stdItems || [])
    .filter(i => i.validFlag === '1')
    .map(i => ({
      label: `${i.codeValue} · ${i.codeName}`,
      value: i.codeValue
    }))
);

const filteredRows = computed(() => {
  if (activeBucket.value === 'ALL') return editableRows.value;
  return editableRows.value.filter(r => r.bucket === activeBucket.value);
});

const allFilteredChecked = computed(() => filteredRows.value.length > 0 && filteredRows.value.every(r => r.checked));

const someFilteredChecked = computed(() => filteredRows.value.some(r => r.checked) && !allFilteredChecked.value);

const coveredRatioPercent = computed(() => {
  const total = sniffResp.value?.summary.totalSampleRows || 0;
  if (total <= 0) return 0;
  let covered = 0;
  for (const r of editableRows.value) {
    if (r.checked && (r.editAction !== 'MAP' || r.editTargetCode)) {
      covered += r.sampleCount || 0;
    }
  }
  return Math.min(100, Math.round((covered / total) * 1000) / 10);
});

const checkedStats = computed(() => {
  let total = 0;
  let map = 0;
  let dirty = 0;
  let keepRaw = 0;
  for (const r of editableRows.value) {
    if (!r.checked) continue;
    total += 1;
    if (r.editAction === 'MAP') map += 1;
    else if (r.editAction === 'DIRTY_ISOLATE') dirty += 1;
    else keepRaw += 1;
  }
  return { total, map, dirty, keepRaw };
});

const checkedCount = computed(() => checkedStats.value.total);

const currentStep = computed(() => {
  if (!sniffResp.value) return 1;
  if (checkedCount.value > 0) return 3;
  return 2;
});

function parseManualValues() {
  return manualText.value
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const parts = line.split(/[,，\t]/).map(s => s.trim());
      return {
        sourceCode: parts[0],
        sourceName: parts.length >= 3 ? parts[1] : '',
        sampleCount: Number(parts.length >= 3 ? parts[2] : parts[1]) || 10
      };
    });
}

const parsedManualCount = computed(() => parseManualValues().length);

const sniffSourceSummary = computed(() => {
  if (sniffMode.value === 'column') {
    return selectedColumn.value
      ? `${selectedColumn.value.tableName}.${selectedColumn.value.columnName}`
      : sniffResp.value?.tableName && sniffResp.value?.columnName
        ? `${sniffResp.value.tableName}.${sniffResp.value.columnName}`
        : '物理列嗅探';
  }
  if (sniffMode.value === 'sourceSet') {
    return selectedSourceSet.value ? selectedSourceSet.value.setName : '非标码表池';
  }
  return `手工粘贴演练 (${parsedManualCount.value} 项)`;
});

watch([codeSetId, sniffMode, columnId, sourceSetId, manualText], () => {
  configError.value = '';
});

async function initData() {
  configError.value = '';
  configCollapsed.value = false;
  discoverResp.value = null;
  const [csRes, srcRes, colRes, appRes] = await Promise.all([
    fetchStdCodeSets(),
    fetchStdSourceCodeSets(),
    fetchSearchPhysicalColumns(),
    fetchGetApplicationOptions()
  ]);
  if (!csRes.error && csRes.data) {
    codeSets.value = csRes.data;
  }
  if (!srcRes.error && srcRes.data) {
    sourceSets.value = srcRes.data;
  }
  if (!appRes.error && appRes.data) {
    applications.value = appRes.data;
  }
  if (!colRes.error && colRes.data) {
    physCols.value = colRes.data;
  }

  if (props.defaultSourceSystemCode?.trim()) {
    sourceSystemCode.value = props.defaultSourceSystemCode.trim();
  }

  if (props.defaultSourceSetId) {
    sniffMode.value = 'sourceSet';
    sourceSetId.value = props.defaultSourceSetId;
    columnId.value = null;
    const hitSrc = sourceSets.value.find(s => String(s.sourceSetId) === String(props.defaultSourceSetId));
    if (hitSrc?.sourceSystemCode && !props.defaultSourceSystemCode?.trim()) {
      sourceSystemCode.value = hitSrc.sourceSystemCode;
    }
  } else if (props.defaultColumnId) {
    sniffMode.value = 'column';
    columnId.value = props.defaultColumnId;
    sourceSetId.value = null;
    if (!physCols.value.some(c => String(c.columnId) === String(props.defaultColumnId))) {
      const [tbl, col] = (props.defaultColumnLabel || '').split('.');
      physCols.value = [
        {
          columnId: props.defaultColumnId,
          tableId: '',
          tableName: tbl || '当前源表',
          columnName: col || props.defaultColumnLabel || String(props.defaultColumnId),
          displayComment: '来自当前上下文'
        },
        ...physCols.value
      ];
    }
  } else {
    sniffMode.value = 'column';
    sourceSetId.value = null;
  }

  if (props.defaultCodeSetId) {
    codeSetId.value = props.defaultCodeSetId;
  } else if (props.defaultColumnId || props.defaultSourceSetId) {
    codeSetId.value = null;
  } else {
    codeSetId.value = codeSets.value[0]?.codeSetId || null;
  }

  sniffResp.value = null;
  editableRows.value = [];

  if (props.defaultCodeSetId && (props.defaultColumnId || props.defaultSourceSetId) && props.autoSniff) {
    await handleSniff();
  } else if (!props.defaultCodeSetId && (props.defaultColumnId || props.defaultSourceSetId)) {
    await handleDiscoverCodeSets();
  }
}

watch(columnId, async newColId => {
  if (!newColId || props.defaultSourceSystemCode?.trim()) return;
  const col = physCols.value.find(c => String(c.columnId) === String(newColId));
  if (!col?.tableId) return;
  const { data, error } = await fetchResolveSourceSystem({ tableId: col.tableId });
  if (!error && data?.sourceSystemCode) {
    sourceSystemCode.value = data.sourceSystemCode;
  }
});

async function handleDiscoverCodeSets() {
  configError.value = '';
  const payload: Parameters<typeof fetchDiscoverCodeSets>[0] = {
    allowLiveSample: true,
    topK: 5
  };
  if (sniffMode.value === 'column') {
    if (!columnId.value) {
      configError.value = '请先选择待分析的物理列，或切换至非标码表/手工粘贴模式后再智能推荐代码集';
      window.$message?.warning(configError.value);
      return;
    }
    payload.columnId = columnId.value;
  } else if (sniffMode.value === 'sourceSet') {
    if (!sourceSetId.value) {
      configError.value = '请先选择客户非标码表后再推荐最匹配的标准代码集';
      window.$message?.warning(configError.value);
      return;
    }
    payload.sourceSetId = sourceSetId.value;
  } else {
    const manualValues = parseManualValues();
    if (!manualValues.length) {
      configError.value = '请先在下方文本域输入至少一行源值样本（如：0,男,500）';
      window.$message?.warning(configError.value);
      return;
    }
    payload.manualValues = manualValues;
  }

  discovering.value = true;
  try {
    const { data, error } = await fetchDiscoverCodeSets(payload);
    if (!error && data) {
      discoverResp.value = data;
      if (!data.candidates?.length) {
        window.$message?.info('未在全量标准代码集中找到明显匹配项，可手工选择代码集或先将客户码表升格为扩展代码集');
      }
    }
  } finally {
    discovering.value = false;
  }
}

async function applyDiscoveredCodeSet(cand: Api.GovernanceStandard.CodeSetDiscoverCandidate) {
  if (!cand.codeSetId) return;
  codeSetId.value = cand.codeSetId;
  emit('codeSetSelected', cand.codeSetId);
  await handleSniff();
}

async function searchCols() {
  searchingCols.value = true;
  try {
    const { data, error } = await fetchSearchPhysicalColumns(physKeyword.value.trim() || undefined);
    if (!error && data) {
      physCols.value = data;
    }
  } finally {
    searchingCols.value = false;
  }
}

function toggleAllFiltered(val: boolean) {
  for (const r of filteredRows.value) {
    r.checked = val;
  }
}

function clearAllSelection() {
  for (const r of editableRows.value) {
    r.checked = false;
  }
}

async function handleSniff() {
  configError.value = '';
  if (!codeSetId.value) {
    configError.value = '请先选择目标标准代码集';
    window.$message?.warning(configError.value);
    return;
  }
  if (sniffMode.value === 'column' && !columnId.value) {
    configError.value = '请选择待嗅探的物理表字段（或切换至「非标码表池 / 手工粘贴演练」模式）';
    window.$message?.warning(configError.value);
    return;
  }
  if (sniffMode.value === 'sourceSet' && !sourceSetId.value) {
    configError.value = '请选择客户非标码表';
    window.$message?.warning(configError.value);
    return;
  }
  const manualValues = sniffMode.value === 'manual' ? parseManualValues() : undefined;
  if (sniffMode.value === 'manual' && (!manualValues || manualValues.length === 0)) {
    configError.value = '请先在下方文本域输入至少一行源野码演练数据（如：M,2200）';
    window.$message?.warning(configError.value);
    return;
  }
  sniffing.value = true;
  try {
    const { data, error } = await fetchSniffAndMatchCodes({
      codeSetId: codeSetId.value,
      sourceSystemCode: sourceSystemCode.value.trim() || '*',
      columnId: sniffMode.value === 'column' ? columnId.value : null,
      sourceSetId: sniffMode.value === 'sourceSet' ? sourceSetId.value : null,
      deepSample: sniffMode.value === 'column' ? deepSample.value : false,
      manualValues
    });
    if (!error && data) {
      sniffResp.value = data;
      sourceSystemCode.value = data.sourceSystemCode || sourceSystemCode.value;
      editableRows.value = (data.summary.proposals || []).map(p => ({
        ...p,
        // 绿桶无护栏默认预勾选；黄桶/红桶需显式点击确认
        checked: p.bucket === 'HIGH_CONFIDENCE' && !p.guardFlagged,
        editAction: p.suggestedAction || 'MAP',
        editTargetCode: p.suggestedTargetCode || ''
      }));
      activeBucket.value = 'ALL';
      configCollapsed.value = true;
      window.$message?.success(
        `嗅探完成(${data.sniffSource})：共 ${data.summary.totalDistinctCount} 项，绿桶 ${data.summary.highBucketCount} / 黄桶 ${data.summary.mediumBucketCount} / 红桶 ${data.summary.lowBucketCount}`
      );
    }
  } finally {
    sniffing.value = false;
  }
}

function selectAllHighBucket() {
  for (const r of editableRows.value) {
    if (r.bucket === 'HIGH_CONFIDENCE' && !r.guardFlagged) {
      r.checked = true;
    }
  }
}

function markAllLowBucket(action: 'DIRTY_ISOLATE' | 'KEEP_RAW') {
  for (const r of editableRows.value) {
    if (r.bucket === 'LOW_DIRTY') {
      r.editAction = action;
      r.editTargetCode = '';
      r.checked = true;
    }
  }
}

function pickCandidate(row: EditableProposalRow, codeVal: string) {
  row.editAction = 'MAP';
  row.editTargetCode = codeVal;
  row.checked = true;
}

async function openSamplePreview(row: EditableProposalRow) {
  if (!sniffResp.value?.columnId) {
    window.$message?.info('脱敏上下文行样本透视仅对物理库表字段嗅探可用');
    return;
  }
  sampleTargetVal.value = row.sourceCode;
  sampleRows.value = [];
  sampleModalShow.value = true;
  sampleLoading.value = true;
  try {
    const { data, error } = await fetchPreviewMaskedSamples({
      columnId: sniffResp.value.columnId,
      rawValue: row.sourceCode,
      limit: 5
    });
    if (!error && data) {
      sampleRows.value = data;
    }
  } finally {
    sampleLoading.value = false;
  }
}

async function handleBatchConfirm() {
  if (!sniffResp.value) return;
  const selected = editableRows.value.filter(r => r.checked);
  if (selected.length === 0) {
    window.$message?.warning('请至少勾选一条待确认的映射记录');
    return;
  }
  const missingTarget = selected.find(r => r.editAction === 'MAP' && !r.editTargetCode);
  if (missingTarget) {
    window.$message?.warning(`源值[${missingTarget.sourceCode}]选择了落码映射(MAP)，请指定标准码值`);
    return;
  }
  confirming.value = true;
  try {
    const { data, error } = await fetchBatchConfirmCrosswalk({
      codeSetId: sniffResp.value.codeSetId,
      sourceSystemCode: sourceSystemCode.value.trim() || '*',
      dsId: sniffResp.value.dsId,
      tableId: sniffResp.value.tableId,
      columnId: sniffResp.value.columnId,
      tableName: sniffResp.value.tableName,
      columnName: sniffResp.value.columnName,
      sourceSetId: sniffMode.value === 'sourceSet' ? sourceSetId.value : null,
      totalInputRows: sniffResp.value.summary.totalSampleRows,
      items: selected.map(r => ({
        sourceCode: r.sourceCode,
        sourceName: r.sourceName,
        targetCode: r.editTargetCode,
        mappingAction: r.editAction,
        matchLevel: r.matchLevel,
        confidenceScore: r.confidenceScore,
        guardFlagged: r.guardFlagged,
        sampleCount: r.sampleCount,
        sampleRatio: r.sampleRatio
      }))
    });
    if (!error && data) {
      window.$message?.success(
        `批量审签完成：落码 ${data.mappedCount} 条（反哺同义词 ${data.synonymLearnedCount} 条），异常码值隔离 ${data.dirtyIsolatedCount} 条，原值暂留 ${data.keepRawCount} 条`
      );
      emit('saved');
      show.value = false;
    }
  } finally {
    confirming.value = false;
  }
}

async function handleExportCoFill() {
  if (!sniffResp.value) return;
  const { data, error } = await fetchExportCoFillExcel({
    codeSetId: sniffResp.value.codeSetId,
    sourceSystemCode: sourceSystemCode.value.trim() || '*',
    tableName: sniffResp.value.tableName,
    columnName: sniffResp.value.columnName,
    proposals: sniffResp.value.summary.proposals
  });
  if (!error && data) {
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `天枢落码业务协填确认单_${sniffResp.value.codeSetCode}_${sourceSystemCode.value || 'ALL'}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    window.$message?.success('已导出 Excel 业务协填包（内含下拉数据有效性校验与标准参考 Sheet）');
  }
}

function triggerImportClick() {
  if (!codeSetId.value) {
    configError.value = '请先选择目标标准代码集后再回导协填包';
    window.$message?.warning(configError.value);
    return;
  }
  importFileInput.value?.click();
}

async function handleImportFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !codeSetId.value) return;
  importing.value = true;
  try {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('codeSetId', String(codeSetId.value));
    fd.append('sourceSystemCode', sourceSystemCode.value.trim() || '*');
    if (sniffResp.value?.dsId) fd.append('dsId', String(sniffResp.value.dsId));
    if (sniffResp.value?.tableId) fd.append('tableId', String(sniffResp.value.tableId));
    if (sniffResp.value?.columnId) fd.append('columnId', String(sniffResp.value.columnId));
    if (sniffResp.value?.tableName) fd.append('tableName', sniffResp.value.tableName);
    if (sniffResp.value?.columnName) fd.append('columnName', sniffResp.value.columnName);
    const { data, error } = await fetchImportCoFillExcel(fd);
    if (!error && data) {
      window.$message?.success(
        `协填包回导完成：成功落库 ${data.importedCount}/${data.totalRows} 行（MAP ${data.mappedCount} / 脏码隔离 ${data.dirtyCount} / 原值暂留 ${data.keepRawCount}）`
      );
      if (data.skippedErrors?.length) {
        window.$message?.warning(`有 ${data.skippedErrors.length} 行被跳过：${data.skippedErrors[0]}`);
      }
      emit('saved');
    }
  } finally {
    importing.value = false;
    input.value = '';
  }
}

watch(show, val => {
  if (val) initData();
});
</script>

<template>
  <div>
    <NDrawer v-model:show="show" width="min(1140px, 95vw)" placement="right" :mask-closable="false">
      <NDrawerContent closable body-content-style="display: flex; flex-direction: column; height: 100%; padding: 16px;">
        <template #header>
          <div class="flex flex-wrap items-center justify-between gap-10px pr-28px">
            <div class="flex flex-wrap items-center gap-8px">
              <span class="font-semibold text-15px">非标码值映射配置</span>
              <span class="text-12px text-slate-500">推荐标准代码集并配置原值到标准值的转换关系</span>
            </div>
            <div class="hidden items-center gap-6px text-11px md:flex">
              <span
                class="rounded-full px-8px py-2px font-medium"
                :class="
                  currentStep === 1
                    ? 'bg-primary text-white'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                "
              >
                1. 选目标与来源
              </span>
              <span class="text-slate-300">→</span>
              <span
                class="rounded-full px-8px py-2px font-medium"
                :class="
                  currentStep === 2
                    ? 'bg-primary text-white'
                    : currentStep > 2
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                "
              >
                2. 核对映射
              </span>
              <span class="text-slate-300">→</span>
              <span
                class="rounded-full px-8px py-2px font-medium"
                :class="currentStep === 3 ? 'bg-primary text-white' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'"
              >
                3. 保存生效
              </span>
            </div>
          </div>
        </template>

        <div class="min-h-0 flex flex-1 flex-col gap-12px overflow-hidden">
          <!-- 隐藏的协填回导文件选择器 -->
          <input
            v-if="canImportCoFill"
            ref="importFileInput"
            type="file"
            accept=".xlsx,.xls"
            class="hidden"
            @change="handleImportFileChange"
          />

          <!-- 1. 嗅探参数配置区（结果态支持一键折叠，释放审签表格视口） -->
          <div
            v-if="sniffResp && configCollapsed"
            class="flex flex-wrap items-center justify-between gap-10px rounded-8px border border-slate-200/90 bg-slate-50/80 px-14px py-10px dark:border-slate-700/80 dark:bg-slate-800/50"
          >
            <div class="flex flex-wrap items-center gap-10px text-12px">
              <span class="font-medium text-slate-500">当前对标任务</span>
              <NTag size="small" type="primary" :bordered="false" class="font-mono">
                {{ selectedCodeSet?.codeSetCode || sniffResp.codeSetCode }} ·
                {{ selectedCodeSet?.codeSetName || sniffResp.codeSetName }}
              </NTag>
              <span class="text-slate-400">←</span>
              <span class="font-mono font-semibold text-slate-700 dark:text-slate-200">{{ sniffSourceSummary }}</span>
              <NTag size="small" :bordered="false">{{ sourceSystemCode || '*' }}</NTag>
              <NTag size="tiny" type="info" :bordered="false">来源：{{ sniffResp.sniffSource }}</NTag>
              <NTag v-if="sniffResp.matchedSourceSetName" size="tiny" type="success" :bordered="false">
                已融合客户源字典：{{ sniffResp.matchedSourceSetName }}
              </NTag>
            </div>
            <NSpace size="small">
              <NButton size="tiny" secondary @click="configCollapsed = false">修改参数</NButton>
              <NButton size="tiny" type="primary" secondary :loading="sniffing" @click="handleSniff">重新嗅探</NButton>
              <NButton v-if="canImportCoFill" size="tiny" secondary :loading="importing" @click="triggerImportClick">
                回导协填包
              </NButton>
            </NSpace>
          </div>

          <div
            v-else
            class="rounded-8px border border-slate-200/90 bg-slate-50/70 p-14px dark:border-slate-700/80 dark:bg-slate-800/40"
          >
            <!-- 第一行：对标目标与采集方式（严格 12 栅格，互不挤压） -->
            <div class="grid grid-cols-1 gap-12px md:grid-cols-12">
              <NFormItem
                label="目标标准代码集（不知道？点右侧 AI 反推）"
                required
                class="md:col-span-5"
                :show-feedback="false"
              >
                <div class="flex w-full items-center gap-6px">
                  <NSelect
                    v-model:value="codeSetId"
                    :options="codeSets.map(c => ({ label: `${c.codeSetCode} · ${c.codeSetName}`, value: c.codeSetId }))"
                    filterable
                    clearable
                    placeholder="选择标准代码集，或点击右侧智能反推"
                    size="small"
                    class="min-w-0 flex-1"
                  />
                  <NButton size="small" type="info" secondary :loading="discovering" @click="handleDiscoverCodeSets">
                    AI 推荐
                  </NButton>
                </div>
              </NFormItem>
              <NFormItem label="源业务系统（* 为全局通用）" class="md:col-span-3" :show-feedback="false">
                <NSelect
                  v-model:value="sourceSystemCode"
                  :options="sourceSystemOptions"
                  filterable
                  tag
                  placeholder="选择来源系统或选 * 全局"
                  size="small"
                  class="w-full"
                />
              </NFormItem>
              <NFormItem label="数据来源" class="md:col-span-4" :show-feedback="false">
                <NRadioGroup v-model:value="sniffMode" size="small" class="w-full">
                  <NRadioButton value="column">数据库字段</NRadioButton>
                  <NRadioButton value="sourceSet">客户非标码表</NRadioButton>
                  <NRadioButton value="manual">手动粘贴</NRadioButton>
                </NRadioGroup>
              </NFormItem>
            </div>

            <!-- 第二行：按采集方式自适应展开的专属配置区 -->
            <div class="mt-12px border-t border-slate-200/80 pt-12px dark:border-slate-700/70">
              <div v-if="sniffMode === 'column'" key="mode-column" class="grid grid-cols-1 gap-12px md:grid-cols-12">
                <NFormItem label="表名 / 列名检索过滤" class="md:col-span-4" :show-feedback="false">
                  <NInputGroup class="w-full">
                    <NInput
                      v-model:value="physKeyword"
                      clearable
                      placeholder="输入表名或列名按回车..."
                      size="small"
                      @keyup.enter="searchCols"
                      @clear="searchCols"
                    />
                    <NButton size="small" secondary :loading="searchingCols" @click="searchCols">筛选</NButton>
                  </NInputGroup>
                </NFormItem>
                <NFormItem label="待嗅探物理表字段" required class="md:col-span-8" :show-feedback="false">
                  <NSelect
                    v-model:value="columnId"
                    :options="
                      physCols.map(c => ({
                        label: `${c.tableName}.${c.columnName}（${c.displayComment || '无注释'}）`,
                        value: c.columnId
                      }))
                    "
                    filterable
                    clearable
                    placeholder="请选择物理字段（默认零扫库直读元数据 Top-N 剖析画像）"
                    size="small"
                    class="w-full"
                  />
                </NFormItem>
              </div>

              <div v-else-if="sniffMode === 'sourceSet'" key="mode-sourceSet">
                <NFormItem label="客户非标码表" required :show-feedback="false">
                  <NSelect
                    v-model:value="sourceSetId"
                    :options="
                      sourceSets.map(s => ({
                        label: `[${s.sourceSystemCode}] ${s.setName}（${s.itemCount} 项）`,
                        value: s.sourceSetId
                      }))
                    "
                    filterable
                    clearable
                    placeholder="选择客户非标码表，一次性完成整表五级自动对标"
                    size="small"
                    class="w-full"
                  />
                </NFormItem>
              </div>

              <div v-else key="mode-manual">
                <div class="mb-6px flex flex-wrap items-center justify-between gap-8px text-12px">
                  <span class="text-slate-600 dark:text-slate-300">
                    手工粘贴源野码清单（每行格式：
                    <code class="rounded bg-slate-200/70 px-4px py-1px font-mono text-11px dark:bg-slate-700">
                      原始码值,行数
                    </code>
                    或
                    <code class="rounded bg-slate-200/70 px-4px py-1px font-mono text-11px dark:bg-slate-700">
                      原始码值,源码含义,行数
                    </code>
                    ）
                  </span>
                  <div class="flex items-center gap-10px">
                    <NTag size="tiny" type="info" :bordered="false">已解析 {{ parsedManualCount }} 项</NTag>
                    <NButton text size="tiny" type="primary" @click="manualText = DEFAULT_MANUAL_SAMPLE">
                      填入示例
                    </NButton>
                    <NButton text size="tiny" @click="manualText = ''">清空</NButton>
                  </div>
                </div>
                <NInput
                  v-model:value="manualText"
                  type="textarea"
                  :rows="4"
                  placeholder="每行输入一条野码，例如：&#10;1,5000&#10;M,男性,2200&#10;@@ERR,60"
                  size="small"
                  class="font-mono"
                />
              </div>
            </div>

            <!-- 第三行：独立底部操作条（左为采样选项/说明，右为操作按钮） -->
            <div
              class="mt-12px flex flex-wrap items-center justify-between gap-10px border-t border-slate-200/70 pt-10px dark:border-slate-700/70"
            >
              <div class="flex items-center gap-10px text-12px text-slate-500">
                <template v-if="sniffMode === 'column'">
                  <NCheckbox v-model:checked="deepSample" class="whitespace-nowrap">
                    强制深度全量采样（直连源库抽样上限 500 枚举，绕过画像缓存）
                  </NCheckbox>
                </template>
                <template v-else-if="sniffMode === 'sourceSet'">
                  <span>整表读取所选非标码表全部码值，一次性输出五级匹配与三桶分拣建议</span>
                </template>
                <template v-else>
                  <span>离线演练模式：直接对粘贴清单执行五级智能匹配，不访问物理源库</span>
                </template>
              </div>
              <NSpace size="small">
                <NButton v-if="sniffResp" size="small" quaternary @click="configCollapsed = true">收起参数</NButton>
                <NButton v-if="canImportCoFill" size="small" secondary :loading="importing" @click="triggerImportClick">
                  回导协填包 (.xlsx)
                </NButton>
                <NButton size="small" type="primary" :loading="sniffing" @click="handleSniff">生成映射建议</NButton>
              </NSpace>
            </div>

            <!-- AI 全量代码集反推 Top-5 候选卡片（破解“不知道对应哪个代码集”的先有鸡问题） -->
            <div
              v-if="discoverResp?.candidates?.length"
              class="mt-12px rounded-8px border border-sky-200/90 bg-sky-50/55 p-10px dark:border-sky-800/70 dark:bg-sky-950/25"
            >
              <div class="mb-8px flex flex-wrap items-center justify-between gap-8px text-12px">
                <div class="flex flex-wrap items-center gap-8px">
                  <span class="font-semibold text-sky-900 dark:text-sky-200">
                    全量标准代码集智能推荐 Top-{{ discoverResp.candidates.length }}（点选即套用并自动嗅探）
                  </span>
                  <NTag size="tiny" type="info" :bordered="false">
                    {{ discoverResp.sampleSource }} · {{ discoverResp.distinctValueCount }} 个样本值
                  </NTag>
                  <NTag v-if="discoverResp.matchedSourceSetName" size="tiny" type="success" :bordered="false">
                    已自动融合客户源字典：{{ discoverResp.matchedSourceSetName }}
                  </NTag>
                </div>
                <NButton text size="tiny" @click="discoverResp = null">收起推荐</NButton>
              </div>
              <div class="grid grid-cols-1 gap-8px md:grid-cols-2">
                <button
                  v-for="(cand, idx) in discoverResp.candidates"
                  :key="String(cand.codeSetId)"
                  type="button"
                  class="flex cursor-pointer flex-col gap-4px rounded-6px border bg-white px-10px py-8px text-left transition-all hover:border-primary dark:bg-slate-900/70"
                  :class="
                    String(codeSetId ?? '') === String(cand.codeSetId)
                      ? 'border-primary ring-1 ring-primary/30'
                      : 'border-slate-200 dark:border-slate-700'
                  "
                  @click="applyDiscoveredCodeSet(cand)"
                >
                  <div class="flex items-center justify-between gap-8px">
                    <div class="min-w-0 truncate text-12.5px font-semibold text-slate-800 dark:text-slate-100">
                      <span class="mr-4px font-mono text-primary">#{{ idx + 1 }}</span>
                      <span class="font-mono">{{ cand.codeSetCode }}</span>
                      · {{ cand.codeSetName }}
                    </div>
                    <NTag
                      size="tiny"
                      :bordered="false"
                      :type="cand.totalScore >= 75 ? 'success' : cand.totalScore >= 50 ? 'info' : 'warning'"
                    >
                      {{ cand.totalScore }} 分
                    </NTag>
                  </div>
                  <div class="text-11px text-slate-500 dark:text-slate-400">
                    {{ cand.matchReason }}
                  </div>
                  <div
                    v-if="cand.matchedSamples?.length"
                    class="truncate font-mono text-11px text-emerald-700 dark:text-emerald-400"
                  >
                    命中示例：{{ cand.matchedSamples.slice(0, 3).join(' ｜ ') }}
                  </div>
                </button>
              </div>
            </div>

            <!-- 行内配置校验错误提示 -->
            <div
              v-if="configError"
              role="alert"
              aria-live="assertive"
              class="mt-10px rounded-6px border border-rose-300 bg-rose-50 px-12px py-6px text-12px font-medium text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {{ configError }}
            </div>
          </div>

          <!-- 2. 嗅探结果：三桶 KPI 分拣卡 + 80/20 覆盖率 + 批量动作 + 吸顶审签明细表 -->
          <template v-if="sniffResp">
            <!-- 分桶卡片 & 覆盖率进度 -->
            <div class="grid grid-cols-2 gap-10px md:grid-cols-12">
              <div
                class="cursor-pointer rounded-8px border p-10px transition-all md:col-span-2"
                :class="
                  activeBucket === 'ALL'
                    ? 'border-primary bg-primary/5 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/40'
                "
                @click="activeBucket = 'ALL'"
              >
                <div class="text-11px text-slate-500">全部野码</div>
                <div class="mt-4px font-bold text-20px text-slate-800 dark:text-slate-100">
                  {{ sniffResp.summary.totalDistinctCount }}
                </div>
              </div>

              <div
                class="cursor-pointer rounded-8px border p-10px transition-all md:col-span-2"
                :class="
                  activeBucket === 'HIGH_CONFIDENCE'
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-xs dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900/40'
                "
                @click="activeBucket = 'HIGH_CONFIDENCE'"
              >
                <div class="flex items-center gap-6px text-11px text-emerald-700 dark:text-emerald-400">
                  <span class="inline-block h-7px w-7px rounded-full bg-emerald-500" />
                  <span>绿桶 · 高置信</span>
                </div>
                <div class="mt-4px font-bold text-20px text-emerald-600">
                  {{ sniffResp.summary.highBucketCount }}
                </div>
              </div>

              <div
                class="cursor-pointer rounded-8px border p-10px transition-all md:col-span-2"
                :class="
                  activeBucket === 'MEDIUM_REVIEW'
                    ? 'border-amber-500 bg-amber-50/70 shadow-xs dark:bg-amber-950/30'
                    : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-700 dark:bg-slate-900/40'
                "
                @click="activeBucket = 'MEDIUM_REVIEW'"
              >
                <div class="flex items-center gap-6px text-11px text-amber-700 dark:text-amber-400">
                  <span class="inline-block h-7px w-7px rounded-full bg-amber-500" />
                  <span>黄桶 · 护栏/复核</span>
                </div>
                <div class="mt-4px font-bold text-20px text-amber-600">
                  {{ sniffResp.summary.mediumBucketCount }}
                </div>
              </div>

              <div
                class="cursor-pointer rounded-8px border p-10px transition-all md:col-span-2"
                :class="
                  activeBucket === 'LOW_DIRTY'
                    ? 'border-rose-500 bg-rose-50/70 shadow-xs dark:bg-rose-950/30'
                    : 'border-slate-200 bg-white hover:border-rose-300 dark:border-slate-700 dark:bg-slate-900/40'
                "
                @click="activeBucket = 'LOW_DIRTY'"
              >
                <div class="flex items-center gap-6px text-11px text-rose-700 dark:text-rose-400">
                  <span class="inline-block h-7px w-7px rounded-full bg-rose-500" />
                  <span>红桶 · 疑似脏码</span>
                </div>
                <div class="mt-4px font-bold text-20px text-rose-600">
                  {{ sniffResp.summary.lowBucketCount }}
                </div>
              </div>

              <div
                class="col-span-2 flex-col justify-center rounded-8px border border-slate-200 bg-white px-12px py-8px md:col-span-4 dark:border-slate-700 dark:bg-slate-900/40"
              >
                <div class="mb-4px flex items-center justify-between text-11px text-slate-500">
                  <span>已勾选覆盖样本行数（80/20 聚焦）</span>
                  <b class="font-mono text-13px text-primary">{{ coveredRatioPercent }}%</b>
                </div>
                <NProgress type="line" :percentage="coveredRatioPercent" :show-indicator="false" :height="7" />
                <div class="mt-4px flex items-center justify-between text-11px text-slate-400">
                  <span>总样本 {{ sniffResp.summary.totalSampleRows }} 行</span>
                  <span>已勾选 {{ checkedCount }} / {{ editableRows.length }} 项</span>
                </div>
              </div>
            </div>

            <!-- 批量分拣工具栏 -->
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <NSpace size="small">
                <NButton size="tiny" type="success" secondary @click="selectAllHighBucket">一键勾选全部绿桶</NButton>
                <NButton size="tiny" type="error" secondary @click="markAllLowBucket('DIRTY_ISOLATE')">
                  红桶全标异常隔离
                </NButton>
                <NButton size="tiny" type="warning" secondary @click="markAllLowBucket('KEEP_RAW')">
                  红桶全标原值暂留
                </NButton>
                <NButton size="tiny" quaternary :disabled="checkedCount === 0" @click="clearAllSelection">
                  清空勾选
                </NButton>
              </NSpace>
              <NSpace size="small">
                <NButton v-if="canExportCoFill" size="tiny" type="info" secondary @click="handleExportCoFill">
                  导出 Excel 业务协填包
                </NButton>
              </NSpace>
            </div>

            <!-- 审签明细表（占满剩余视口高度，表头吸顶） -->
            <div class="min-h-0 flex-1 overflow-auto rounded-8px border border-slate-200 dark:border-slate-700">
              <NTable size="small" :bordered="false" :single-line="false">
                <thead class="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800">
                  <tr>
                    <th class="w-44px text-center">
                      <NCheckbox
                        :checked="allFilteredChecked"
                        :indeterminate="someFilteredChecked"
                        @update:checked="toggleAllFiltered"
                      />
                    </th>
                    <th class="w-175px">源系统野码 / 频次</th>
                    <th class="w-120px">置信与分桶</th>
                    <th class="w-145px">三态处置动作</th>
                    <th class="w-265px">目标标准码值 & Top-3 候选</th>
                    <th>匹配依据 / 防瞎猜告警</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in filteredRows"
                    :key="row.sourceCode"
                    :class="row.guardFlagged ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''"
                  >
                    <td class="text-center">
                      <NCheckbox v-model:checked="row.checked" />
                    </td>
                    <td>
                      <div class="flex flex-wrap items-center gap-6px">
                        <span class="font-mono font-bold text-13px">{{ row.sourceCode }}</span>
                        <NButton
                          v-if="sniffResp.columnId"
                          size="tiny"
                          quaternary
                          type="info"
                          @click="openSamplePreview(row)"
                        >
                          脱敏样本
                        </NButton>
                      </div>
                      <div class="mt-2px text-11px text-slate-500">
                        <span v-if="row.sourceName">{{ row.sourceName }} ·</span>
                        {{ row.sampleCount }} 行 ({{ (row.sampleRatio * 100).toFixed(1) }}%)
                      </div>
                    </td>
                    <td>
                      <NTag
                        size="tiny"
                        :type="
                          row.bucket === 'HIGH_CONFIDENCE'
                            ? 'success'
                            : row.bucket === 'MEDIUM_REVIEW'
                              ? 'warning'
                              : 'error'
                        "
                      >
                        {{ row.confidenceScore }}% · {{ row.matchLevel }}
                      </NTag>
                      <div v-if="row.guardFlagged" class="mt-4px">
                        <NTag size="tiny" type="error" :bordered="false">防瞎猜护栏</NTag>
                      </div>
                    </td>
                    <td>
                      <NSelect
                        v-model:value="row.editAction"
                        size="tiny"
                        :options="[
                          { label: '落码映射 (MAP)', value: 'MAP' },
                          { label: '异常码值隔离', value: 'DIRTY_ISOLATE' },
                          { label: '原值暂留观察', value: 'KEEP_RAW' }
                        ]"
                        @update:value="row.checked = true"
                      />
                    </td>
                    <td>
                      <template v-if="row.editAction === 'MAP'">
                        <NSelect
                          v-model:value="row.editTargetCode"
                          :options="validStdCodeOptions"
                          filterable
                          clearable
                          size="tiny"
                          placeholder="选择目标标准码值"
                          @update:value="row.checked = true"
                        />
                        <div
                          v-if="row.topCandidates?.length || sniffResp.fallbackCodeValue"
                          class="mt-4px flex flex-wrap gap-4px"
                        >
                          <NTag
                            v-for="cand in row.topCandidates"
                            :key="cand.codeValue"
                            size="tiny"
                            class="cursor-pointer"
                            :type="row.editTargetCode === cand.codeValue ? 'primary' : 'default'"
                            @click="pickCandidate(row, cand.codeValue)"
                          >
                            {{ cand.codeValue }}:{{ cand.codeName }}
                          </NTag>
                          <NTag
                            v-if="sniffResp.fallbackCodeValue"
                            size="tiny"
                            type="warning"
                            class="cursor-pointer"
                            @click="pickCandidate(row, sniffResp.fallbackCodeValue!)"
                          >
                            兜底({{ sniffResp.fallbackCodeValue }})
                          </NTag>
                        </div>
                      </template>
                      <span v-else class="text-11px text-slate-400">
                        {{ row.editAction === 'KEEP_RAW' ? '主表保留原值并标原值暂留' : '旁路写入异常码值隔离台账' }}
                      </span>
                    </td>
                    <td class="text-11px text-slate-600 leading-relaxed dark:text-slate-300">
                      {{ row.reason }}
                    </td>
                  </tr>
                </tbody>
              </NTable>
              <NEmpty v-if="filteredRows.length === 0" description="当前分桶下暂无记录" class="py-36px" />
            </div>
          </template>

          <!-- 3. 初始态结构化指引区（取代空旷留白） -->
          <div
            v-else
            class="flex flex-1 flex-col items-center justify-center rounded-8px border border-dashed border-slate-200 bg-white/60 p-24px dark:border-slate-700/80 dark:bg-slate-900/20"
          >
            <div class="mb-16px text-center">
              <div class="font-semibold text-14px text-slate-700 dark:text-slate-200">
                配置上方参数并点击「开始嗅探匹配」，自动产出五级匹配与三桶分拣建议
              </div>
              <div class="mt-4px text-12px text-slate-400">
                支持物理表零扫库 Top-N 画像、客户非标码表池及离线手工演练三种接入模式
              </div>
            </div>

            <div class="grid w-full max-w-880px grid-cols-1 gap-12px md:grid-cols-3">
              <div
                class="rounded-8px border border-slate-200/80 bg-slate-50/60 p-14px dark:border-slate-700/70 dark:bg-slate-800/40"
              >
                <div class="mb-6px flex items-center gap-6px">
                  <span
                    class="inline-flex h-20px w-20px items-center justify-center rounded-full bg-primary/15 font-mono font-bold text-11px text-primary"
                  >
                    1
                  </span>
                  <span class="font-semibold text-13px text-slate-700 dark:text-slate-200">零扫库高频野码提取</span>
                </div>
                <p class="text-12px text-slate-500 leading-relaxed dark:text-slate-400">
                  优先直读元数据剖析画像 Top-N 分布，零源库压力秒级取样；必要时可按需开启 500 枚举深度采样。
                </p>
              </div>

              <div
                class="rounded-8px border border-slate-200/80 bg-slate-50/60 p-14px dark:border-slate-700/70 dark:bg-slate-800/40"
              >
                <div class="mb-6px flex items-center gap-6px">
                  <span
                    class="inline-flex h-20px w-20px items-center justify-center rounded-full bg-amber-500/15 font-mono font-bold text-11px text-amber-600"
                  >
                    2
                  </span>
                  <span class="font-semibold text-13px text-slate-700 dark:text-slate-200">五级匹配与防瞎猜护栏</span>
                </div>
                <p class="text-12px text-slate-500 leading-relaxed dark:text-slate-400">
                  按精确码值、历史同义词、名称相似度逐级匹配；数字黑盒码自动触发防瞎猜护栏，阻断同码异义误落标。
                </p>
              </div>

              <div
                class="rounded-8px border border-slate-200/80 bg-slate-50/60 p-14px dark:border-slate-700/70 dark:bg-slate-800/40"
              >
                <div class="mb-6px flex items-center gap-6px">
                  <span
                    class="inline-flex h-20px w-20px items-center justify-center rounded-full bg-emerald-500/15 font-mono font-bold text-11px text-emerald-600"
                  >
                    3
                  </span>
                  <span class="font-semibold text-13px text-slate-700 dark:text-slate-200">三桶审签与离线协填</span>
                </div>
                <p class="text-12px text-slate-500 leading-relaxed dark:text-slate-400">
                  绿桶高置信一键批量确认，黄桶支持透视脱敏行样本辅助研判，红桶可直入异常码值隔离或导出协填包。
                </p>
              </div>
            </div>
          </div>
        </div>

        <template #footer>
          <div class="flex w-full flex-wrap items-center justify-between gap-10px">
            <div class="flex flex-wrap items-center gap-8px text-12px text-slate-500">
              <span>
                已勾选
                <b class="text-slate-800 dark:text-slate-100">{{ checkedStats.total }}</b>
                条决策
              </span>
              <template v-if="checkedStats.total > 0">
                <NTag size="tiny" type="success" :bordered="false">落码 {{ checkedStats.map }}</NTag>
                <NTag size="tiny" type="error" :bordered="false">异常隔离 {{ checkedStats.dirty }}</NTag>
                <NTag size="tiny" type="warning" :bordered="false">原值暂留 {{ checkedStats.keepRaw }}</NTag>
              </template>
              <span class="text-11px text-slate-400">（确认落码将自动沉淀至跨源同义词知识库）</span>
            </div>
            <NSpace>
              <NButton size="small" @click="show = false">关闭</NButton>
              <NButton
                v-if="canBatchConfirm"
                size="small"
                type="primary"
                :disabled="!sniffResp || checkedCount === 0"
                :loading="confirming"
                @click="handleBatchConfirm"
              >
                批量确认写入转码映射与隔离台账
              </NButton>
            </NSpace>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 脱敏行样本透视弹窗 -->
    <NModal
      v-model:show="sampleModalShow"
      preset="card"
      :title="`黑盒野码 [${sampleTargetVal}] 脱敏上下文样本（限流 5 条）`"
      class="w-860px"
    >
      <NAlert type="info" :bordered="false" class="mb-8px text-12px">
        已自动依据现网智能分类分级识别与实时脱敏策略隐藏同行身份证号、手机号、姓名、住址、密码等全部敏感列。
      </NAlert>
      <NSpin :show="sampleLoading">
        <div v-if="sampleRows.length > 0" class="overflow-x-auto">
          <NTable size="small" :bordered="false">
            <thead>
              <tr>
                <th v-for="col in Object.keys(sampleRows[0])" :key="col" class="font-mono text-11px">{{ col }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, idx) in sampleRows" :key="idx">
                <td v-for="col in Object.keys(sampleRows[0])" :key="col" class="font-mono text-12px">{{ r[col] }}</td>
              </tr>
            </tbody>
          </NTable>
        </div>
        <NEmpty v-else description="未能抽取到对应野码的行样本" />
      </NSpin>
    </NModal>
  </div>
</template>
