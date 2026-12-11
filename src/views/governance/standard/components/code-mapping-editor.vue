<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchBatchConfirmCrosswalk,
  fetchExportCoFillExcel,
  fetchImportCoFillExcel,
  fetchPreviewMaskedSamples
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'CodeMappingEditor' });

interface Props {
  sniffResp: Api.GovernanceStandard.StdSniffMatchVo | null;
  loading?: boolean;
  sourceSystemCode: string;
  sourceSetId?: CommonType.IdType | null;
  emptyHint?: string;
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  sourceSetId: null,
  emptyHint: '请先在左侧选择目标标准代码集，系统将自动生成原值与标准码值的映射关系'
});

const emit = defineEmits<{
  (e: 'saved'): void;
}>();

const { hasAuth } = useAuth();
const canSave = computed(() => hasAuth('governance:standard:mapping'));
const canExport = computed(() => hasAuth(['governance:standard:export', 'governance:standard:mapping']));
const canImport = computed(() => hasAuth(['governance:standard:import', 'governance:standard:mapping']));

interface EditableRow extends Api.GovernanceStandard.MatchProposal {
  checked: boolean;
  editAction: 'MAP' | 'KEEP_RAW' | 'DIRTY_ISOLATE';
  editTargetCode: string;
}

const rows = ref<EditableRow[]>([]);
const filterMode = ref<'ALL' | 'MATCHED' | 'REVIEW' | 'UNMATCHED'>('ALL');
const saving = ref(false);
const importing = ref(false);
const importFileInput = ref<HTMLInputElement | null>(null);

// 脱敏样例透视弹窗
const sampleShow = ref(false);
const sampleLoading = ref(false);
const sampleValue = ref('');
const sampleRows = ref<Record<string, any>[]>([]);

watch(
  () => props.sniffResp,
  resp => {
    filterMode.value = 'ALL';
    if (!resp?.summary?.proposals) {
      rows.value = [];
      return;
    }
    rows.value = resp.summary.proposals.map(p => {
      const action =
        p.suggestedAction === 'KEEP_RAW' || p.suggestedAction === 'DIRTY_ISOLATE' ? p.suggestedAction : 'MAP';
      return {
        ...p,
        // 自动匹配项默认勾选，需核对/未匹配项默认不自动勾，避免误保存
        checked: p.bucket === 'HIGH_CONFIDENCE' && !p.guardFlagged,
        editAction: action,
        editTargetCode: p.suggestedTargetCode || ''
      };
    });
  },
  { immediate: true }
);

const stdCodeOptions = computed(() =>
  (props.sniffResp?.stdItems || [])
    .filter(i => i.validFlag === '1')
    .map(i => ({
      label: `${i.codeValue} · ${i.codeName}`,
      value: i.codeValue
    }))
);

const stats = computed(() => {
  let matched = 0;
  let review = 0;
  let unmatched = 0;
  let checked = 0;
  for (const r of rows.value) {
    if (r.bucket === 'HIGH_CONFIDENCE' && !r.guardFlagged) matched += 1;
    else if (r.bucket === 'LOW_DIRTY') unmatched += 1;
    else review += 1;
    if (r.checked) checked += 1;
  }
  return { total: rows.value.length, matched, review, unmatched, checked };
});

const filteredRows = computed(() => {
  if (filterMode.value === 'ALL') return rows.value;
  if (filterMode.value === 'MATCHED') return rows.value.filter(r => r.bucket === 'HIGH_CONFIDENCE' && !r.guardFlagged);
  if (filterMode.value === 'UNMATCHED') return rows.value.filter(r => r.bucket === 'LOW_DIRTY');
  return rows.value.filter(r => r.bucket === 'MEDIUM_REVIEW' || (r.bucket === 'HIGH_CONFIDENCE' && r.guardFlagged));
});

const allChecked = computed(() => filteredRows.value.length > 0 && filteredRows.value.every(r => r.checked));
const someChecked = computed(() => filteredRows.value.some(r => r.checked) && !allChecked.value);

function toggleAll(val: boolean) {
  for (const r of filteredRows.value) {
    r.checked = val;
  }
}

function handlePickTarget(row: EditableRow, codeVal: string | null) {
  if (codeVal) {
    row.editAction = 'MAP';
    row.editTargetCode = codeVal;
    row.checked = true;
  } else {
    row.editTargetCode = '';
  }
}

function handleChangeAction(row: EditableRow, action: 'MAP' | 'KEEP_RAW' | 'DIRTY_ISOLATE') {
  row.editAction = action;
  if (action !== 'MAP') {
    row.editTargetCode = '';
  }
  row.checked = true;
}

function statusMeta(row: EditableRow) {
  if (row.bucket === 'HIGH_CONFIDENCE' && !row.guardFlagged) {
    return { label: '自动匹配', dotClass: 'bg-emerald-500', textClass: 'text-emerald-700 dark:text-emerald-400' };
  }
  if (row.bucket === 'LOW_DIRTY') {
    return { label: '未匹配', dotClass: 'bg-rose-500', textClass: 'text-rose-600 dark:text-rose-400' };
  }
  return { label: '需核对', dotClass: 'bg-amber-500', textClass: 'text-amber-700 dark:text-amber-400' };
}

async function openSampleModal(row: EditableRow) {
  if (!props.sniffResp?.columnId) return;
  sampleValue.value = row.sourceCode;
  sampleRows.value = [];
  sampleShow.value = true;
  sampleLoading.value = true;
  try {
    const { data, error } = await fetchPreviewMaskedSamples({
      columnId: props.sniffResp.columnId,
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

async function handleSave() {
  if (!props.sniffResp) return;
  const selected = rows.value.filter(r => r.checked);
  if (selected.length === 0) {
    window.$message?.warning('请至少勾选一条要保存的映射关系');
    return;
  }
  const invalid = selected.find(r => r.editAction === 'MAP' && !r.editTargetCode);
  if (invalid) {
    window.$message?.warning(`原值「${invalid.sourceCode}」尚未选择对应的标准码值`);
    return;
  }
  saving.value = true;
  try {
    const { data, error } = await fetchBatchConfirmCrosswalk({
      codeSetId: props.sniffResp.codeSetId,
      sourceSystemCode: props.sourceSystemCode?.trim() || props.sniffResp.sourceSystemCode || '*',
      dsId: props.sniffResp.dsId,
      tableId: props.sniffResp.tableId,
      columnId: props.sniffResp.columnId,
      tableName: props.sniffResp.tableName,
      columnName: props.sniffResp.columnName,
      sourceSetId: props.sourceSetId ?? null,
      totalInputRows: props.sniffResp.summary.totalSampleRows,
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
        `已保存 ${selected.length} 条映射关系（转码 ${data.mappedCount}，暂留 ${data.keepRawCount}，标记异常 ${data.dirtyIsolatedCount}）`
      );
      emit('saved');
    }
  } finally {
    saving.value = false;
  }
}

async function handleExportExcel() {
  if (!props.sniffResp) return;
  const { data, error } = await fetchExportCoFillExcel({
    codeSetId: props.sniffResp.codeSetId,
    sourceSystemCode: props.sourceSystemCode?.trim() || '*',
    tableName: props.sniffResp.tableName,
    columnName: props.sniffResp.columnName,
    proposals: props.sniffResp.summary.proposals
  });
  if (!error && data) {
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `码值映射确认单_${props.sniffResp.codeSetCode}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    window.$message?.success('已导出 Excel 映射确认单');
  }
}

async function handleImportExcel(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !props.sniffResp) return;
  importing.value = true;
  try {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('codeSetId', String(props.sniffResp.codeSetId));
    fd.append('sourceSystemCode', props.sourceSystemCode?.trim() || '*');
    if (props.sniffResp.dsId) fd.append('dsId', String(props.sniffResp.dsId));
    if (props.sniffResp.tableId) fd.append('tableId', String(props.sniffResp.tableId));
    if (props.sniffResp.columnId) fd.append('columnId', String(props.sniffResp.columnId));
    if (props.sniffResp.tableName) fd.append('tableName', props.sniffResp.tableName);
    if (props.sniffResp.columnName) fd.append('columnName', props.sniffResp.columnName);
    const { data, error } = await fetchImportCoFillExcel(fd);
    if (!error && data) {
      window.$message?.success(`已导入 ${data.importedCount}/${data.totalRows} 条映射`);
      emit('saved');
    }
  } finally {
    importing.value = false;
    input.value = '';
  }
}
</script>

<template>
  <div class="flex flex-col gap-12px">
    <input
      v-if="canImport"
      ref="importFileInput"
      type="file"
      accept=".xlsx,.xls"
      class="hidden"
      @change="handleImportExcel"
    />

    <NSpin :show="loading">
      <template v-if="sniffResp">
        <!-- 顶部简洁摘要与筛选条 -->
        <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
          <div class="flex flex-wrap items-center gap-8px">
            <span class="text-13.5px font-600 text-slate-900 dark:text-slate-100">映射对照关系</span>
            <span
              class="rounded-md bg-slate-100 px-8px py-2px font-mono text-12px text-slate-700 dark:bg-white/10 dark:text-slate-200"
            >
              {{ sniffResp.codeSetCode }} · {{ sniffResp.codeSetName }}
            </span>
            <span
              v-if="sniffResp.matchedSourceSetName"
              class="inline-flex items-center gap-5px rounded-md bg-emerald-50 px-8px py-2px text-12px font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <span class="h-6px w-6px rounded-full bg-emerald-500" />
              已结合客户码表：{{ sniffResp.matchedSourceSetName }}
            </span>
          </div>

          <div class="dict-segmented" role="group" aria-label="按匹配状态筛选">
            <button
              type="button"
              :aria-pressed="filterMode === 'ALL'"
              class="dict-seg-btn"
              :class="{ 'is-selected': filterMode === 'ALL' }"
              @click="filterMode = 'ALL'"
            >
              全部 {{ stats.total }}
            </button>
            <button
              type="button"
              :aria-pressed="filterMode === 'MATCHED'"
              class="dict-seg-btn"
              :class="{ 'is-selected': filterMode === 'MATCHED' }"
              @click="filterMode = 'MATCHED'"
            >
              自动匹配 {{ stats.matched }}
            </button>
            <button
              v-if="stats.review > 0"
              type="button"
              :aria-pressed="filterMode === 'REVIEW'"
              class="dict-seg-btn"
              :class="{ 'is-selected': filterMode === 'REVIEW' }"
              @click="filterMode = 'REVIEW'"
            >
              需核对 {{ stats.review }}
            </button>
            <button
              v-if="stats.unmatched > 0"
              type="button"
              :aria-pressed="filterMode === 'UNMATCHED'"
              class="dict-seg-btn"
              :class="{ 'is-selected': filterMode === 'UNMATCHED' }"
              @click="filterMode = 'UNMATCHED'"
            >
              未匹配 {{ stats.unmatched }}
            </button>
          </div>
        </div>

        <!-- 极简 4 列对照表 -->
        <div class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-460px overflow-y-auto">
          <NTable size="small" :bordered="false" :single-line="false">
            <thead>
              <tr>
                <th class="w-42px text-center">
                  <NCheckbox :checked="allChecked" :indeterminate="someChecked" @update:checked="toggleAll" />
                </th>
                <th class="w-210px">原始码值</th>
                <th>映射为标准码值</th>
                <th class="w-105px">匹配状态</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in filteredRows" :key="row.sourceCodeNorm || row.sourceCode">
                <td class="text-center">
                  <NCheckbox v-model:checked="row.checked" />
                </td>
                <td>
                  <div class="flex flex-wrap items-center gap-6px">
                    <span class="font-mono text-13px font-600 text-slate-900 dark:text-slate-100">
                      {{ row.sourceCode }}
                    </span>
                    <span v-if="row.sourceName" class="text-12.5px text-slate-700 dark:text-slate-200">
                      {{ row.sourceName }}
                    </span>
                  </div>
                  <div class="dict-muted mt-3px flex items-center gap-8px text-12px tabular-nums">
                    <span v-if="row.sampleCount > 0">{{ row.sampleCount.toLocaleString('zh-CN') }} 条</span>
                    <button
                      v-if="sniffResp.columnId"
                      type="button"
                      class="dict-focusable cursor-pointer border-0 bg-transparent p-0 text-12px font-medium text-primary hover:underline"
                      @click="openSampleModal(row)"
                    >
                      查看样例
                    </button>
                  </div>
                </td>
                <td>
                  <div class="flex flex-col gap-6px">
                    <div class="flex flex-wrap items-center gap-6px">
                      <NSelect
                        v-if="row.editAction === 'MAP'"
                        :value="row.editTargetCode || null"
                        :options="stdCodeOptions"
                        filterable
                        clearable
                        size="small"
                        placeholder="搜索并选择对应的标准码值"
                        class="min-w-220px flex-1"
                        @update:value="val => handlePickTarget(row, val)"
                      />
                      <div
                        v-else
                        class="dict-muted flex h-28px flex-1 items-center rounded-6px bg-slate-50 px-10px text-12px dark:bg-white/5"
                      >
                        {{ row.editAction === 'KEEP_RAW' ? '保持原值不做转换' : '标记为异常码值（进入待处理异常码）' }}
                      </div>
                      <NSelect
                        :value="row.editAction"
                        size="small"
                        class="!w-108px shrink-0"
                        :options="[
                          { label: '转为标准码', value: 'MAP' },
                          { label: '保留原值', value: 'KEEP_RAW' },
                          { label: '标为异常', value: 'DIRTY_ISOLATE' }
                        ]"
                        @update:value="val => handleChangeAction(row, val)"
                      />
                    </div>
                    <!-- 需核对或未匹配时，给出 Top-3 快捷点选胶囊 -->
                    <div
                      v-if="row.editAction === 'MAP' && row.bucket !== 'HIGH_CONFIDENCE' && row.topCandidates?.length"
                      class="flex flex-wrap items-center gap-5px"
                    >
                      <span class="dict-muted text-11.5px">建议：</span>
                      <button
                        v-for="cand in row.topCandidates.slice(0, 3)"
                        :key="cand.codeValue"
                        type="button"
                        class="dict-pill-chip dict-focusable !rounded-full !px-9px !py-2px !text-11.5px"
                        @click="handlePickTarget(row, cand.codeValue)"
                      >
                        {{ cand.codeValue }} · {{ cand.codeName }}
                      </button>
                    </div>
                  </div>
                </td>
                <td>
                  <NTooltip trigger="hover">
                    <template #trigger>
                      <span
                        class="inline-flex items-center gap-6px text-12.5px font-medium"
                        :class="statusMeta(row).textClass"
                      >
                        <span class="h-7px w-7px shrink-0 rounded-full" :class="statusMeta(row).dotClass" />
                        <span>{{ statusMeta(row).label }}</span>
                      </span>
                    </template>
                    {{ row.reason || '系统自动匹配结果' }}
                  </NTooltip>
                </td>
              </tr>
            </tbody>
          </NTable>
          <NEmpty v-if="filteredRows.length === 0" description="当前筛选条件下暂无数据" class="py-30px" />
        </div>

        <!-- 底部清晰单主按钮操作条 -->
        <div
          class="mt-14px flex flex-wrap items-center justify-between gap-10px border-t border-slate-200/70 pt-14px dark:border-white/8"
        >
          <div class="dict-muted flex flex-wrap items-center gap-10px text-12.5px tabular-nums">
            <span>
              已选
              <strong class="text-slate-900 dark:text-slate-100">{{ stats.checked }}</strong>
              / {{ stats.total }} 项
            </span>
            <NButton v-if="canExport" size="small" quaternary @click="handleExportExcel">导出 Excel</NButton>
            <NButton v-if="canImport" size="small" quaternary :loading="importing" @click="importFileInput?.click()">
              导入 Excel
            </NButton>
          </div>
          <NButton v-if="canSave" size="small" type="primary" :loading="saving" @click="handleSave">
            保存映射（{{ stats.checked }}）
          </NButton>
        </div>
      </template>

      <div
        v-else
        class="dict-muted flex min-h-240px flex-col items-center justify-center rounded-10px border border-dashed border-slate-200 bg-slate-50/50 px-20px py-36px text-center text-13px dark:border-white/10 dark:bg-white/[0.02]"
      >
        {{ emptyHint }}
      </div>
    </NSpin>

    <!-- 脱敏数据样例弹窗 -->
    <NModal
      v-model:show="sampleShow"
      preset="card"
      :title="`数据样例 · 原值「${sampleValue}」（已脱敏）`"
      class="max-w-[92vw] w-[780px]"
    >
      <NSpin :show="sampleLoading">
        <div
          v-if="sampleRows.length > 0"
          class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-360px overflow-auto"
        >
          <NTable size="small" :bordered="false" :single-line="false">
            <thead>
              <tr>
                <th v-for="colKey in Object.keys(sampleRows[0])" :key="colKey" class="font-mono text-12px">
                  {{ colKey }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, idx) in sampleRows" :key="idx">
                <td v-for="colKey in Object.keys(sampleRows[0])" :key="colKey" class="font-mono text-12px">
                  {{ r[colKey] || '—' }}
                </td>
              </tr>
            </tbody>
          </NTable>
        </div>
        <NEmpty v-else-if="!sampleLoading" description="未查询到包含该值的样本记录" class="py-24px" />
      </NSpin>
    </NModal>
  </div>
</template>
