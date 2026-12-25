<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchBatchExtractSourceDicts,
  fetchPreviewGroupedDict,
  fetchResolveSourceSystem,
  fetchScanSourceDictCandidates
} from '@/service/api/governance';

defineOptions({ name: 'SourceDictScanModal' });

interface Props {
  datasources: Array<{ dsId: CommonType.IdType; dsName: string; dsType: string }>;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ (e: 'extracted'): void }>();

interface EditableCandidate extends Api.GovernanceStandard.DictTableCandidate {
  checked: boolean;
  extractMode: 'SINGLE_TABLE' | 'GROUPED_DICT';
  codeColName: string;
  nameColName: string;
  typeColName: string;
  parentColName: string;
  setName: string;
  selectedGroups: Array<{ typeValue: string; displayName: string }>;
}

const selectedDsId = ref<CommonType.IdType | null>(null);
const scanKeyword = ref('');
const sourceSystemCode = ref('');
const sourceSystemName = ref('');
const scanning = ref(false);
const extracting = ref(false);
const candidates = ref<EditableCandidate[]>([]);

// 大杂烩总字典表分组预览弹窗
const groupDrawerShow = ref(false);
const activeGroupCand = ref<EditableCandidate | null>(null);
const groupKeyword = ref('');
const groupLoading = ref(false);
const groupPreview = ref<Api.GovernanceStandard.GroupedDictPreview | null>(null);
const checkedGroupVals = ref<string[]>([]);

const datasourceOptions = computed(() =>
  props.datasources.map(d => ({
    label: `${d.dsName} (${d.dsType})`,
    value: d.dsId
  }))
);

const totalSelectedSummary = computed(() => {
  let singleTables = 0;
  let groupedItems = 0;
  for (const c of candidates.value) {
    if (c.extractMode === 'SINGLE_TABLE' && c.checked) {
      singleTables += 1;
    } else if (c.extractMode === 'GROUPED_DICT' && c.selectedGroups.length > 0) {
      groupedItems += c.selectedGroups.length;
    }
  }
  return { singleTables, groupedItems, total: singleTables + groupedItems };
});

const filteredPreviewGroups = computed(() => {
  const list = groupPreview.value?.groups || [];
  const kw = groupKeyword.value.trim().toLowerCase();
  if (!kw) return list;
  return list.filter(g => g.typeValue.toLowerCase().includes(kw) || (g.displayName || '').toLowerCase().includes(kw));
});

watch(show, val => {
  if (val && !selectedDsId.value && props.datasources.length > 0) {
    selectedDsId.value = props.datasources[0].dsId;
  }
});

watch(selectedDsId, async dsId => {
  candidates.value = [];
  if (!dsId) return;
  const { data, error } = await fetchResolveSourceSystem({ dsId });
  if (!error && data) {
    sourceSystemCode.value = data.sourceSystemCode;
    sourceSystemName.value = data.sourceSystemName;
  }
  await handleScan();
});

async function handleScan() {
  if (!selectedDsId.value) {
    window.$message?.warning('请先选择待扫描的数据源');
    return;
  }
  scanning.value = true;
  try {
    const { data, error } = await fetchScanSourceDictCandidates({
      dsId: selectedDsId.value,
      keyword: scanKeyword.value.trim() || undefined
    });
    if (!error && data) {
      candidates.value = data.map(c => ({
        ...c,
        checked: c.suggestedMode === 'SINGLE_TABLE' && !c.alreadyImported && c.dictConfidence >= 65,
        extractMode: c.suggestedMode === 'GROUPED_DICT' ? 'GROUPED_DICT' : 'SINGLE_TABLE',
        codeColName: c.suggestedCodeCol || c.allColumns[0] || '',
        nameColName: c.suggestedNameCol || c.allColumns[1] || c.allColumns[0] || '',
        typeColName: c.suggestedTypeCol || '',
        parentColName: c.suggestedParentCol || '',
        setName: c.tableComment || c.tableName,
        selectedGroups: []
      }));
    }
  } finally {
    scanning.value = false;
  }
}

async function openGroupPreview(cand: EditableCandidate) {
  if (!cand.typeColName || !cand.codeColName || !cand.nameColName) {
    window.$message?.warning('请先在当前行指定分组列、码值列与中文含义列');
    return;
  }
  activeGroupCand.value = cand;
  groupKeyword.value = '';
  checkedGroupVals.value = cand.selectedGroups.map(g => g.typeValue);
  groupPreview.value = null;
  groupDrawerShow.value = true;
  await loadGroupPreview();
}

async function loadGroupPreview() {
  const cand = activeGroupCand.value;
  if (!cand) return;
  groupLoading.value = true;
  try {
    const { data, error } = await fetchPreviewGroupedDict({
      tableId: cand.tableId,
      typeColName: cand.typeColName,
      codeColName: cand.codeColName,
      nameColName: cand.nameColName
    });
    if (!error && data) {
      groupPreview.value = data;
      if (checkedGroupVals.value.length === 0) {
        checkedGroupVals.value = data.groups
          .filter(g => !g.alreadyImported)
          .slice(0, 20)
          .map(g => g.typeValue);
      }
    }
  } finally {
    groupLoading.value = false;
  }
}

function selectAllFilteredGroups() {
  const next = new Set(checkedGroupVals.value);
  for (const g of filteredPreviewGroups.value) {
    next.add(g.typeValue);
  }
  checkedGroupVals.value = Array.from(next);
}

function clearGroupSelection() {
  checkedGroupVals.value = [];
}

function confirmGroupSelection() {
  const cand = activeGroupCand.value;
  if (!cand || !groupPreview.value) return;
  const byVal = new Map(groupPreview.value.groups.map(g => [g.typeValue, g]));
  cand.selectedGroups = checkedGroupVals.value
    .map(v => {
      const hit = byVal.get(v);
      return hit ? { typeValue: hit.typeValue, displayName: hit.displayName || hit.typeValue } : null;
    })
    .filter((x): x is { typeValue: string; displayName: string } => x !== null);
  groupDrawerShow.value = false;
}

async function handleBatchExtract() {
  if (!selectedDsId.value) return;
  const items: Parameters<typeof fetchBatchExtractSourceDicts>[0]['items'] = [];
  for (const c of candidates.value) {
    if (c.extractMode === 'SINGLE_TABLE' && c.checked) {
      if (!c.codeColName || !c.nameColName) {
        window.$message?.warning(`字典表 [${c.tableName}] 请指定码值列与名称列`);
        return;
      }
      items.push({
        tableId: c.tableId,
        extractMode: 'SINGLE_TABLE',
        codeColName: c.codeColName,
        nameColName: c.nameColName,
        parentColName: c.parentColName || undefined,
        setName: c.setName || c.tableComment || c.tableName
      });
    } else if (c.extractMode === 'GROUPED_DICT' && c.selectedGroups.length > 0) {
      items.push({
        tableId: c.tableId,
        extractMode: 'GROUPED_DICT',
        typeColName: c.typeColName,
        codeColName: c.codeColName,
        nameColName: c.nameColName,
        parentColName: c.parentColName || undefined,
        groups: c.selectedGroups
      });
    }
  }
  if (items.length === 0) {
    window.$message?.warning('请至少勾选 1 张独立字典表，或为总字典表勾选至少 1 个分组');
    return;
  }

  extracting.value = true;
  try {
    const { data, error } = await fetchBatchExtractSourceDicts({
      dsId: selectedDsId.value,
      sourceSystemCode: sourceSystemCode.value.trim() || undefined,
      sourceSystemName: sourceSystemName.value.trim() || undefined,
      items
    });
    if (!error && data) {
      const truncNote = data.truncatedCount > 0 ? `，其中 ${data.truncatedCount} 套超过 5000 项已截断` : '';
      window.$message?.success(
        `批量抽取完成：新增 ${data.createdCount} 套、更新 ${data.updatedCount} 套非标码表，已自动推荐 Top-3 标准代码集${truncNote}`
      );
      if (data.warnings?.length) {
        window.$message?.warning(data.warnings[0]);
      }
      emit('extracted');
      show.value = false;
    }
  } finally {
    extracting.value = false;
  }
}
</script>

<template>
  <div>
    <NModal v-model:show="show" preset="card" title="从源库导入客户码表" class="max-w-[95vw] w-[1040px]">
      <div class="flex flex-col gap-12px">
        <!-- 顶部数据源选择与归属系统 -->
        <div class="dict-filter-bar grid grid-cols-1 items-end gap-10px md:grid-cols-12">
          <NFormItem label="选择数据源" required class="md:col-span-4" :show-feedback="false">
            <NSelect
              v-model:value="selectedDsId"
              :options="datasourceOptions"
              filterable
              placeholder="选择客户业务数据源"
              size="small"
            />
          </NFormItem>
          <NFormItem label="来源系统编码（自动识别）" class="md:col-span-3" :show-feedback="false">
            <NInput v-model:value="sourceSystemCode" size="small" placeholder="自动识别来源系统" class="font-mono" />
          </NFormItem>
          <NFormItem label="搜索表名" class="md:col-span-3" :show-feedback="false">
            <NInput
              v-model:value="scanKeyword"
              size="small"
              clearable
              placeholder="如 dm_ / dict / 字典"
              @keyup.enter="handleScan"
            />
          </NFormItem>
          <div class="md:col-span-2">
            <NButton size="small" type="primary" secondary class="w-full" :loading="scanning" @click="handleScan">
              查找码表
            </NButton>
          </div>
        </div>

        <div class="dict-muted text-12.5px">
          自动识别该数据源下的独立字典表（如
          <code class="font-mono">dm_xb</code>
          ）与合表字典（如
          <code class="font-mono">sys_dict_data</code>
          ）；勾选后一键导入并自动推荐对应标准代码集。
        </div>

        <!-- 候选字典表列表 -->
        <NSpin :show="scanning">
          <div class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-460px overflow-auto">
            <NTable size="small" :bordered="false" :single-line="false">
              <thead>
                <tr>
                  <th class="w-42px text-center">选</th>
                  <th class="min-w-190px">候选字典表</th>
                  <th class="w-130px">识别模式</th>
                  <th class="w-135px">分组列（总表）</th>
                  <th class="w-130px">码值列</th>
                  <th class="w-130px">含义名称列</th>
                  <th class="w-150px">总表拆组 / 状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in candidates" :key="String(c.tableId)">
                  <td class="text-center">
                    <NCheckbox v-if="c.extractMode === 'SINGLE_TABLE'" v-model:checked="c.checked" />
                    <NTag
                      v-else
                      size="tiny"
                      :type="c.selectedGroups.length > 0 ? 'success' : 'default'"
                      :bordered="false"
                    >
                      {{ c.selectedGroups.length }}组
                    </NTag>
                  </td>
                  <td>
                    <div class="flex items-center gap-6px">
                      <span class="font-mono text-12.5px font-600 text-slate-900 dark:text-slate-100">
                        {{ c.tableName }}
                      </span>
                      <NTag v-if="c.alreadyImported" size="tiny" type="info" :bordered="false">已入池</NTag>
                    </div>
                    <div class="dict-muted mt-2px text-12px tabular-nums">
                      {{ c.tableComment || '无表注释' }} · {{ c.columnCount }} 列 / {{ c.rowCount }} 行 · 置信
                      {{ Math.round(c.dictConfidence) }}%
                    </div>
                  </td>
                  <td>
                    <NSelect
                      v-model:value="c.extractMode"
                      size="tiny"
                      :options="[
                        { label: '独立单码表', value: 'SINGLE_TABLE' },
                        { label: '按分类列拆分', value: 'GROUPED_DICT' }
                      ]"
                    />
                  </td>
                  <td>
                    <NSelect
                      v-if="c.extractMode === 'GROUPED_DICT'"
                      v-model:value="c.typeColName"
                      size="tiny"
                      filterable
                      :options="c.allColumns.map(col => ({ label: col, value: col }))"
                      placeholder="分组列"
                    />
                    <span v-else class="dict-muted text-12px">无需分组</span>
                  </td>
                  <td>
                    <NSelect
                      v-model:value="c.codeColName"
                      size="tiny"
                      filterable
                      :options="c.allColumns.map(col => ({ label: col, value: col }))"
                      placeholder="码值列"
                    />
                  </td>
                  <td>
                    <NSelect
                      v-model:value="c.nameColName"
                      size="tiny"
                      filterable
                      :options="c.allColumns.map(col => ({ label: col, value: col }))"
                      placeholder="名称列"
                    />
                  </td>
                  <td>
                    <template v-if="c.extractMode === 'GROUPED_DICT'">
                      <NButton size="tiny" type="primary" secondary @click="openGroupPreview(c)">
                        {{
                          c.selectedGroups.length > 0 ? `已选 ${c.selectedGroups.length} 组 · 调整` : '预览并勾选分组'
                        }}
                      </NButton>
                    </template>
                    <template v-else>
                      <NInput v-model:value="c.setName" size="tiny" placeholder="入池显示名称" />
                    </template>
                  </td>
                </tr>
              </tbody>
            </NTable>
            <NEmpty
              v-if="!scanning && candidates.length === 0"
              description="当前数据源未识别到疑似字典表，请确认已完成元数据同步或调整关键词"
              class="py-36px"
            />
          </div>
        </NSpin>
      </div>

      <template #footer>
        <div class="flex flex-wrap items-center justify-between gap-10px">
          <span class="dict-muted text-12.5px tabular-nums">
            已选择：
            <strong class="text-slate-900 dark:text-slate-100">{{ totalSelectedSummary.singleTables }}</strong>
            张独立字典表 +
            <strong class="text-slate-900 dark:text-slate-100">{{ totalSelectedSummary.groupedItems }}</strong>
            个总表分组
          </span>
          <NSpace size="small">
            <NButton size="small" @click="show = false">取消</NButton>
            <NButton
              size="small"
              type="primary"
              :loading="extracting"
              :disabled="totalSelectedSummary.total === 0"
              @click="handleBatchExtract"
            >
              导入并自动推荐标准代码集
            </NButton>
          </NSpace>
        </div>
      </template>
    </NModal>

    <!-- 大杂烩总字典表分组勾选抽屉 -->
    <NModal
      v-model:show="groupDrawerShow"
      preset="card"
      :title="`总字典表分组预览 · ${activeGroupCand?.tableName || ''}`"
      class="max-w-[92vw] w-[820px]"
    >
      <div class="flex flex-col gap-10px">
        <div
          v-if="groupPreview?.overGroupLimit"
          class="rounded-8px border border-amber-300 bg-amber-50 px-12px py-8px text-12.5px text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200"
        >
          {{ groupPreview.warningMessage }}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-8px">
          <NInput
            v-model:value="groupKeyword"
            size="small"
            clearable
            placeholder="搜索分组编码或中文名称..."
            class="!w-260px"
          />
          <NSpace size="small">
            <NButton size="tiny" secondary @click="selectAllFilteredGroups">全选当前筛选</NButton>
            <NButton size="tiny" quaternary @click="clearGroupSelection">清空已选</NButton>
            <NTag size="small" type="primary" :bordered="false">已勾选 {{ checkedGroupVals.length }} 组</NTag>
          </NSpace>
        </div>

        <NSpin :show="groupLoading">
          <NCheckboxGroup v-model:value="checkedGroupVals">
            <div class="dict-table-wrap dict-clean-table dict-slim-scroll max-h-380px overflow-auto">
              <NTable size="small" :bordered="false" :single-line="false">
                <thead>
                  <tr>
                    <th class="w-42px text-center">选</th>
                    <th class="w-180px">分组键 ({{ activeGroupCand?.typeColName }})</th>
                    <th class="w-160px">分组中文名</th>
                    <th class="w-80px text-right">码项数</th>
                    <th>样例预览</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="g in filteredPreviewGroups" :key="g.typeValue">
                    <td class="text-center">
                      <NCheckbox :value="g.typeValue" />
                    </td>
                    <td class="font-mono text-12.5px font-600 text-slate-900 dark:text-slate-100">
                      {{ g.typeValue }}
                      <NTag v-if="g.alreadyImported" size="tiny" type="info" :bordered="false" class="ml-4px">
                        已入池
                      </NTag>
                    </td>
                    <td class="text-12.5px">{{ g.displayName || '-' }}</td>
                    <td class="text-right font-mono text-12.5px tabular-nums">{{ g.itemCount }}</td>
                    <td class="dict-muted font-mono text-12px">
                      {{ g.samplePairs?.length ? g.samplePairs.join(' ｜ ') : '—' }}
                    </td>
                  </tr>
                </tbody>
              </NTable>
              <NEmpty
                v-if="!groupLoading && filteredPreviewGroups.length === 0"
                description="暂无匹配分组"
                class="py-28px"
              />
            </div>
          </NCheckboxGroup>
        </NSpin>
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="groupDrawerShow = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmGroupSelection">
            确认选用 ({{ checkedGroupVals.length }} 组)
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
