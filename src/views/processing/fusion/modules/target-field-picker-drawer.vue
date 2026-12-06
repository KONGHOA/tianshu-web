<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  fetchGetFusionLogicalModelFields,
  fetchGetFusionTableColumns,
  fetchListApprovedDataElements,
  fetchListFusionTables
} from '@/service/api/processing';
import { fetchStdLogicalModels } from '@/service/api/governance/standard';

defineOptions({ name: 'FusionTargetFieldPickerDrawer' });

interface Props {
  show: boolean;
  initialTab?: 'table' | 'model' | 'element';
  targetDsId?: CommonType.IdType | null;
  existingColNames: string[];
}

const props = withDefaults(defineProps<Props>(), {
  initialTab: 'table',
  targetDsId: null
});

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'addColumns', cols: Api.Processing.ProcTaskColumn[]): void;
}>();

const router = useRouter();
const activeTab = ref<'table' | 'model' | 'element'>(props.initialTab);

// Tab 1: 从已标化表选择已绑定已审批 DE 字段
const tableKeyword = ref('');
const loadingTables = ref(false);
const stdTables = ref<Api.Processing.FusionSelectableTable[]>([]);
const selectedTableId = ref<CommonType.IdType | null>(null);
const loadingTableCols = ref(false);
const tableColsVo = ref<Api.Processing.FusionTableColumnsVo | null>(null);
const checkedTableColIds = ref<string[]>([]);

// Tab 2: 从标准逻辑模型导入（仅导入已审批 DE 字段）
const modelKeyword = ref('');
const loadingModels = ref(false);
const logicalModels = ref<Api.GovernanceStandard.StdLogicalModel[]>([]);
const selectedModelId = ref<CommonType.IdType | null>(null);
const loadingModelFields = ref(false);
const modelFields = ref<
  Array<{
    deId: CommonType.IdType;
    deInternalId: string;
    deCnName: string;
    targetColName: string;
    targetColComment: string;
    targetDataType: string;
    targetNullable: '0' | '1';
    codeSetId?: CommonType.IdType | null;
    sjxbh?: string;
  }>
>([]);
const skippedModelFieldCount = ref(0);
const checkedModelColNames = ref<string[]>([]);

// Tab 3: 从已审批数据元库选择 (status = '标准')
const deKeyword = ref('');
const loadingDes = ref(false);
const approvedDes = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const checkedDeIds = ref<string[]>([]);

const existingLowerSet = computed(() => new Set(props.existingColNames.map(n => n.trim().toLowerCase())));

const filteredModels = computed(() => {
  const kw = modelKeyword.value.trim().toLowerCase();
  if (!kw) return logicalModels.value;
  return logicalModels.value.filter(
    m => (m.modelName || '').toLowerCase().includes(kw) || (m.modelCode || '').toLowerCase().includes(kw)
  );
});

const filteredApprovedDes = computed(() => {
  const kw = deKeyword.value.trim().toLowerCase();
  const list = !kw
    ? approvedDes.value
    : approvedDes.value.filter(
        d =>
          (d.cnName || '').toLowerCase().includes(kw) ||
          (d.internalId || '').toLowerCase().includes(kw) ||
          (d.identifier || '').toLowerCase().includes(kw)
      );
  return list.slice(0, 150);
});

function inferDorisTypeFromDe(de: Api.GovernanceStandard.StdDataElement): string {
  const dt = (de.dataType || '').toLowerCase();
  const fmt = (de.dataFormat || '').trim();
  if (dt === 'date') return 'DATE';
  if (dt === 'datetime' || dt === 'timestamp') return 'DATETIME';
  if (dt === 'boolean') return 'BOOLEAN';
  const m = fmt.match(/[a-z]+\.{0,2}(\d+)(?:\s*,\s*(\d+))?/i);
  if (dt === 'numeric') {
    if (m) {
      const p = Number(m[1]);
      const s = m[2] ? Number(m[2]) : 0;
      if (s > 0) return `DECIMAL(${Math.min(Math.max(p, s + 2), 38)}, ${Math.min(s, 10)})`;
      return p <= 9 ? 'INT' : 'BIGINT';
    }
    return 'DECIMAL(18, 2)';
  }
  if (m) {
    const n = Number(m[1]);
    const ascii = /^n|^an/i.test(fmt);
    const bytes = ascii ? Math.max(n, 4) : Math.min(Math.max(n * 3, 16), 65533);
    return `VARCHAR(${bytes})`;
  }
  return 'VARCHAR(255)';
}

async function loadStdTables() {
  loadingTables.value = true;
  try {
    const res = await fetchListFusionTables({
      targetDsId: props.targetDsId,
      keyword: tableKeyword.value.trim() || undefined,
      onlyStandardized: true
    });
    if (!res.error && res.data) {
      stdTables.value = res.data;
      if (res.data.length && !selectedTableId.value) {
        await selectStdTable(res.data[0].tableId);
      }
    }
  } finally {
    loadingTables.value = false;
  }
}

async function selectStdTable(tableId: CommonType.IdType) {
  selectedTableId.value = tableId;
  checkedTableColIds.value = [];
  loadingTableCols.value = true;
  try {
    // 严格传 onlyApprovedStd: true，服务端只透出已审批标准态 DE 绑定列
    const res = await fetchGetFusionTableColumns(tableId, {
      targetDsId: props.targetDsId,
      onlyApprovedStd: true
    });
    if (!res.error && res.data) {
      tableColsVo.value = res.data;
    }
  } finally {
    loadingTableCols.value = false;
  }
}

async function loadLogicalModels() {
  if (logicalModels.value.length > 0) return;
  loadingModels.value = true;
  try {
    const res = await fetchStdLogicalModels({ status: '标准' });
    if (!res.error && res.data) {
      logicalModels.value = res.data;
    }
  } finally {
    loadingModels.value = false;
  }
}

async function selectModel(modelId: CommonType.IdType) {
  selectedModelId.value = modelId;
  checkedModelColNames.value = [];
  loadingModelFields.value = true;
  try {
    const res = await fetchGetFusionLogicalModelFields(modelId);
    if (!res.error && res.data) {
      modelFields.value = res.data.fields || [];
      skippedModelFieldCount.value = res.data.skippedUnapprovedCount || 0;
      checkedModelColNames.value = modelFields.value
        .filter(f => !existingLowerSet.value.has(f.targetColName.toLowerCase()))
        .map(f => f.targetColName);
    }
  } finally {
    loadingModelFields.value = false;
  }
}

async function loadApprovedDes() {
  loadingDes.value = true;
  try {
    const res = await fetchListApprovedDataElements(deKeyword.value.trim() || undefined);
    if (!res.error && res.data) {
      approvedDes.value = res.data;
    }
  } finally {
    loadingDes.value = false;
  }
}

function toggleTableAll() {
  const cols = (tableColsVo.value?.columns || []).filter(c => !existingLowerSet.value.has(c.columnName.toLowerCase()));
  if (checkedTableColIds.value.length === cols.length) {
    checkedTableColIds.value = [];
  } else {
    checkedTableColIds.value = cols.map(c => String(c.columnId));
  }
}

function confirmAddFromTable() {
  const selected = (tableColsVo.value?.columns || []).filter(c =>
    checkedTableColIds.value.includes(String(c.columnId))
  );
  if (!selected.length) {
    window.$message?.warning('请至少勾选 1 个已审批标准字段');
    return;
  }
  const newCols: Api.Processing.ProcTaskColumn[] = selected.map(c => ({
    sourceColName: c.columnName.toLowerCase(),
    targetColName: c.columnName.toLowerCase(),
    targetColComment: c.deCnName || c.comment || c.columnName,
    targetDataType: c.recommendedDorisType || 'VARCHAR(255)',
    targetNullable: (c.isNullable === '0' ? '0' : '1') as '0' | '1',
    included: '1',
    isPublicCol: '0',
    isKeyCol: (c.isPk === '1' ? '1' : '0') as '0' | '1',
    deId: c.deId,
    deInternalId: c.deInternalId,
    deCnName: c.deCnName,
    codeSetId: c.codeSetId,
    stdApprovalStatus: 'APPROVED'
  }));
  emit('addColumns', newCols);
  checkedTableColIds.value = [];
  emit('update:show', false);
}

function confirmAddFromModel() {
  const selected = modelFields.value.filter(f => checkedModelColNames.value.includes(f.targetColName));
  if (!selected.length) {
    window.$message?.warning('请至少勾选 1 个已审批标准字段');
    return;
  }
  const newCols: Api.Processing.ProcTaskColumn[] = selected.map(f => ({
    sourceColName: f.targetColName.toLowerCase(),
    targetColName: f.targetColName.toLowerCase(),
    targetColComment: f.targetColComment || f.deCnName,
    targetDataType: f.targetDataType || 'VARCHAR(255)',
    targetNullable: f.targetNullable || '1',
    included: '1',
    isPublicCol: '0',
    isKeyCol: '0',
    deId: f.deId,
    deInternalId: f.deInternalId,
    deCnName: f.deCnName,
    codeSetId: f.codeSetId,
    sjxbh: f.sjxbh,
    stdApprovalStatus: 'APPROVED'
  }));
  emit('addColumns', newCols);
  emit('update:show', false);
}

function confirmAddFromElements() {
  const selected = approvedDes.value.filter(d => checkedDeIds.value.includes(String(d.deId)));
  if (!selected.length) {
    window.$message?.warning('请至少勾选 1 个已审批标准数据元');
    return;
  }
  const newCols: Api.Processing.ProcTaskColumn[] = selected.map(d => {
    const colName = (d.identifier || `de_${d.deId}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    return {
      sourceColName: colName,
      targetColName: colName,
      targetColComment: d.cnName,
      targetDataType: inferDorisTypeFromDe(d),
      targetNullable: '1',
      included: '1',
      isPublicCol: '0',
      isKeyCol: '0',
      deId: d.deId,
      deInternalId: d.internalId,
      deCnName: d.cnName,
      codeSetId: d.codeSetId,
      stdApprovalStatus: 'APPROVED'
    };
  });
  emit('addColumns', newCols);
  checkedDeIds.value = [];
  emit('update:show', false);
}

function openStandardCenterNewTab() {
  const resolved = router.resolve({ name: 'standard_assets' });
  window.open(resolved.href, '_blank', 'noopener,noreferrer');
}

watch(
  () => props.show,
  visible => {
    if (visible) {
      activeTab.value = props.initialTab;
      if (props.initialTab === 'table') loadStdTables();
      else if (props.initialTab === 'model') loadLogicalModels();
      else loadApprovedDes();
    }
  }
);

watch(activeTab, tab => {
  if (!props.show) return;
  if (tab === 'table' && !stdTables.value.length) loadStdTables();
  if (tab === 'model' && !logicalModels.value.length) loadLogicalModels();
  if (tab === 'element' && !approvedDes.value.length) loadApprovedDes();
});
</script>

<template>
  <NDrawer :show="show" :width="860" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent title="添加目标标准表字段（仅限已审批生效标准数据元）" closable>
      <NAlert type="success" :bordered="false" class="mb-3 text-xs">
        <strong>严格标准准入 · 零提前占位：</strong>
        仅展示并允许选择在「数据标准中心」已正式审批生效（标准态）的数据元字段；未注册或审批中的数据元不会出现在列表中。
      </NAlert>

      <NTabs v-model:value="activeTab" type="segment" size="small" class="mb-3">
        <NTabPane name="table" tab="1. 从已标化表选字段" />
        <NTabPane name="model" tab="2. 从标准逻辑模型导入" />
        <NTabPane name="element" tab="3. 从已审批数据元库选择" />
      </NTabs>

      <!-- Tab 1: 已标化表 -->
      <div v-if="activeTab === 'table'" class="grid grid-cols-12 gap-3">
        <div class="col-span-5 flex flex-col gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-neutral-800">
          <NInput
            v-model:value="tableKeyword"
            size="small"
            clearable
            placeholder="搜索已标化 DWD/DWS 表..."
            @keyup.enter="loadStdTables"
          />
          <NSpin :show="loadingTables">
            <div class="max-h-[460px] space-y-1.5 overflow-auto pr-1">
              <div
                v-for="t in stdTables"
                :key="String(t.tableId)"
                class="cursor-pointer rounded-md border px-2.5 py-2 text-xs transition"
                :class="
                  String(selectedTableId) === String(t.tableId)
                    ? 'border-primary bg-primary/8'
                    : 'border-transparent bg-slate-50/70 hover:border-slate-300 dark:bg-neutral-900'
                "
                @click="selectStdTable(t.tableId)"
              >
                <div class="flex items-center justify-between gap-1">
                  <span class="truncate font-mono font-semibold">{{ t.tableName }}</span>
                  <NTag size="tiny" type="success" :bordered="false">{{ t.approvedStdColCount }} 标列</NTag>
                </div>
                <div class="mt-0.5 truncate text-[11px] text-neutral-500">
                  {{ t.dbName || t.dsName }} {{ t.displayName ? `· ${t.displayName}` : '' }}
                </div>
              </div>
              <NEmpty
                v-if="!stdTables.length && !loadingTables"
                size="small"
                description="暂无已绑定标准数据元的物理表"
              />
            </div>
          </NSpin>
        </div>

        <div class="col-span-7 flex flex-col gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-neutral-800">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium">
              已审批标准列
              <span v-if="tableColsVo" class="text-neutral-400">
                （{{ tableColsVo.columns.length }} / 共 {{ tableColsVo.totalColumnCount }} 列，未审列已隐藏）
              </span>
            </span>
            <NButton v-if="tableColsVo?.columns.length" size="tiny" quaternary type="primary" @click="toggleTableAll">
              全选 / 反选
            </NButton>
          </div>
          <NSpin :show="loadingTableCols">
            <NCheckboxGroup v-model:value="checkedTableColIds" class="max-h-[440px] space-y-1.5 overflow-auto pr-1">
              <div
                v-for="col in tableColsVo?.columns || []"
                :key="String(col.columnId)"
                class="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5 text-xs dark:border-neutral-800"
              >
                <NCheckbox :value="String(col.columnId)" :disabled="existingLowerSet.has(col.columnName.toLowerCase())">
                  <div class="flex flex-col">
                    <div class="flex items-center gap-1.5">
                      <span class="font-mono font-semibold">{{ col.columnName }}</span>
                      <span class="text-neutral-600 dark:text-neutral-300">{{ col.deCnName || col.comment }}</span>
                      <NTag v-if="existingLowerSet.has(col.columnName.toLowerCase())" size="tiny" type="default">
                        已在目标表
                      </NTag>
                    </div>
                    <div class="mt-0.5 flex items-center gap-2 text-[11px] text-neutral-400">
                      <span class="text-emerald-600 dark:text-emerald-400">✓ {{ col.deInternalId }}</span>
                      <span>{{ col.recommendedDorisType }}</span>
                    </div>
                  </div>
                </NCheckbox>
              </div>
              <NEmpty
                v-if="tableColsVo && !tableColsVo.columns.length"
                size="small"
                description="该表无绑定已审批数据元的业务列"
              />
            </NCheckboxGroup>
          </NSpin>
          <div class="mt-auto flex justify-end pt-2">
            <NButton size="small" type="primary" :disabled="!checkedTableColIds.length" @click="confirmAddFromTable">
              加入目标表结构 ({{ checkedTableColIds.length }})
            </NButton>
          </div>
        </div>
      </div>

      <!-- Tab 2: 逻辑模型 -->
      <div v-else-if="activeTab === 'model'" class="grid grid-cols-12 gap-3">
        <div class="col-span-5 flex flex-col gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-neutral-800">
          <NInput v-model:value="modelKeyword" size="small" clearable placeholder="搜索标准逻辑模型..." />
          <NSpin :show="loadingModels">
            <div class="max-h-[460px] space-y-1.5 overflow-auto pr-1">
              <div
                v-for="m in filteredModels.slice(0, 80)"
                :key="String(m.modelId)"
                class="cursor-pointer rounded-md border px-2.5 py-2 text-xs transition"
                :class="
                  String(selectedModelId) === String(m.modelId)
                    ? 'border-primary bg-primary/8'
                    : 'border-transparent bg-slate-50/70 hover:border-slate-300 dark:bg-neutral-900'
                "
                @click="selectModel(m.modelId)"
              >
                <div class="truncate font-semibold">{{ m.modelName }}</div>
                <div class="mt-0.5 truncate font-mono text-[11px] text-neutral-400">
                  {{ m.modelCode }} · {{ m.fieldCount || 0 }} 字段
                </div>
              </div>
            </div>
          </NSpin>
        </div>

        <div class="col-span-7 flex flex-col gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-neutral-800">
          <div v-if="skippedModelFieldCount > 0" class="text-[11px] text-amber-600">
            已自动过滤该模型中 {{ skippedModelFieldCount }} 个未达标准态的数据元字段。
          </div>
          <NSpin :show="loadingModelFields">
            <NCheckboxGroup v-model:value="checkedModelColNames" class="max-h-[430px] space-y-1.5 overflow-auto pr-1">
              <div
                v-for="f in modelFields"
                :key="f.targetColName"
                class="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5 text-xs dark:border-neutral-800"
              >
                <NCheckbox :value="f.targetColName" :disabled="existingLowerSet.has(f.targetColName.toLowerCase())">
                  <div class="flex items-center gap-1.5">
                    <span class="font-mono font-semibold">{{ f.targetColName }}</span>
                    <span>{{ f.targetColComment }}</span>
                    <span class="text-[11px] text-emerald-600">✓ {{ f.deInternalId }}</span>
                    <span class="text-[11px] text-neutral-400">{{ f.targetDataType }}</span>
                  </div>
                </NCheckbox>
              </div>
              <NEmpty
                v-if="!modelFields.length && !loadingModelFields"
                size="small"
                description="请点击左侧逻辑模型预览已审字段"
              />
            </NCheckboxGroup>
          </NSpin>
          <div class="mt-auto flex justify-end pt-2">
            <NButton size="small" type="primary" :disabled="!checkedModelColNames.length" @click="confirmAddFromModel">
              导入选中字段 ({{ checkedModelColNames.length }})
            </NButton>
          </div>
        </div>
      </div>

      <!-- Tab 3: 已审批标准数据元库 -->
      <div v-else class="flex flex-col gap-2.5">
        <div class="flex items-center gap-2">
          <NInput
            v-model:value="deKeyword"
            size="small"
            clearable
            placeholder="输入中文名、英文标识符或 DE 编码检索（仅已审批通过的标准态数据元）"
            @keyup.enter="loadApprovedDes"
          />
          <NButton size="small" type="primary" secondary @click="loadApprovedDes">搜索</NButton>
        </div>
        <NSpin :show="loadingDes">
          <NCheckboxGroup v-model:value="checkedDeIds" class="max-h-[440px] space-y-1.5 overflow-auto pr-1">
            <div
              v-for="d in filteredApprovedDes"
              :key="String(d.deId)"
              class="flex items-center justify-between rounded border border-slate-100 px-3 py-1.5 text-xs dark:border-neutral-800"
            >
              <NCheckbox :value="String(d.deId)">
                <div class="flex flex-wrap items-center gap-2">
                  <NTag size="tiny" type="success" :bordered="false">✓ {{ d.internalId }}</NTag>
                  <span class="font-medium">{{ d.cnName }}</span>
                  <span class="font-mono text-neutral-500">{{ d.identifier || '-' }}</span>
                  <span class="text-[11px] text-neutral-400">{{ d.dataType }} {{ d.dataFormat || '' }}</span>
                </div>
              </NCheckbox>
            </div>
            <NEmpty
              v-if="!filteredApprovedDes.length && !loadingDes"
              size="small"
              description="未检索到已审批通过的标准数据元"
            />
          </NCheckboxGroup>
        </NSpin>
        <div class="flex justify-end pt-1">
          <NButton size="small" type="primary" :disabled="!checkedDeIds.length" @click="confirmAddFromElements">
            添加选中数据元 ({{ checkedDeIds.length }})
          </NButton>
        </div>
      </div>

      <template #footer>
        <div class="flex w-full items-center justify-between text-xs text-neutral-500">
          <span>找不到所需标准字段？须先在数据标准中心注册并审批通过后方可在本页面选用</span>
          <NButton size="tiny" type="primary" quaternary @click="openStandardCenterNewTab">
            前往数据标准中心注册新数据元 ↗
          </NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
