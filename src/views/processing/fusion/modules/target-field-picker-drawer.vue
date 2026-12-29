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
import { useThemeStore } from '@/store/modules/theme';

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
const themeStore = useThemeStore();
const activeTab = ref<'table' | 'model' | 'element'>(props.initialTab);

// Tab 1: 从已标化表选择已绑定已审批数据元字段
const tableKeyword = ref('');
const loadingTables = ref(false);
const stdTables = ref<Api.Processing.FusionSelectableTable[]>([]);
const selectedTableId = ref<CommonType.IdType | null>(null);
const loadingTableCols = ref(false);
const tableColsVo = ref<Api.Processing.FusionTableColumnsVo | null>(null);
const checkedTableColIds = ref<string[]>([]);

// Tab 2: 从标准逻辑模型导入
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

// Tab 3: 从已审批数据元库选择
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

function inferTargetTypeFromDe(de: Api.GovernanceStandard.StdDataElement): string {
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
      targetDataType: inferTargetTypeFromDe(d),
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
  <NDrawer :show="show" width="min(860px, 94vw)" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent title="添加目标标准表字段（仅限已审批生效标准数据元）" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <div
          class="flex items-start gap-2 rounded-lg border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200"
        >
          <icon-carbon-checkmark-filled class="mt-0.5 shrink-0 text-14px" />
          <span>
            <strong>严格标准准入：</strong>
            仅展示在「数据标准中心」已正式审批生效的标准数据元字段；未注册或审批中的数据元不会出现。
          </span>
        </div>

        <div class="proc-segmented w-full">
          <button
            type="button"
            class="proc-seg-btn flex-1 justify-center"
            :class="{ 'is-selected': activeTab === 'table' }"
            @click="activeTab = 'table'"
          >
            1. 从已标准化表选字段
          </button>
          <button
            type="button"
            class="proc-seg-btn flex-1 justify-center"
            :class="{ 'is-selected': activeTab === 'model' }"
            @click="activeTab = 'model'"
          >
            2. 从标准逻辑模型导入
          </button>
          <button
            type="button"
            class="proc-seg-btn flex-1 justify-center"
            :class="{ 'is-selected': activeTab === 'element' }"
            @click="activeTab = 'element'"
          >
            3. 从已审批数据元库选择
          </button>
        </div>

        <!-- Tab 1: 已标准化表 -->
        <div v-if="activeTab === 'table'" class="grid grid-cols-12 gap-3">
          <div class="proc-card col-span-5 flex flex-col gap-2 p-2.5">
            <NInput
              v-model:value="tableKeyword"
              size="small"
              clearable
              placeholder="搜索已标准化物理表..."
              @keyup.enter="loadStdTables"
            />
            <NSpin :show="loadingTables">
              <div class="max-h-[460px] space-y-1.5 overflow-auto pr-1">
                <div
                  v-for="t in stdTables"
                  :key="String(t.tableId)"
                  class="cursor-pointer rounded-lg border px-2.5 py-2 text-xs transition-colors"
                  :class="
                    String(selectedTableId) === String(t.tableId)
                      ? 'border-[var(--proc-accent)] bg-[var(--proc-accent-soft)]'
                      : 'border-transparent bg-[var(--proc-bg-recessed)] hover:border-[var(--proc-border-strong)]'
                  "
                  @click="selectStdTable(t.tableId)"
                >
                  <div class="flex items-center justify-between gap-1">
                    <span class="truncate font-mono font-semibold proc-ink-1">{{ t.tableName }}</span>
                    <span class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px] proc-tabular">
                      {{ t.approvedStdColCount }} 标列
                    </span>
                  </div>
                  <div class="mt-0.5 truncate text-[11.5px] proc-ink-3">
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

          <div class="proc-card col-span-7 flex flex-col gap-2 p-2.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold proc-ink-1">
                已审批标准列
                <span v-if="tableColsVo" class="font-normal proc-ink-3">
                  （{{ tableColsVo.columns.length }} / 共 {{ tableColsVo.totalColumnCount }} 列，未审列已隐藏）
                </span>
              </span>
              <button
                v-if="tableColsVo?.columns.length"
                type="button"
                class="cursor-pointer border-0 bg-transparent text-xs text-[var(--proc-accent)] hover:underline"
                @click="toggleTableAll"
              >
                全选 / 反选
              </button>
            </div>
            <NSpin :show="loadingTableCols">
              <NCheckboxGroup v-model:value="checkedTableColIds" class="max-h-[430px] space-y-1.5 overflow-auto pr-1">
                <div
                  v-for="col in tableColsVo?.columns || []"
                  :key="String(col.columnId)"
                  class="flex items-center justify-between rounded-lg border border-[var(--proc-border)] px-2.5 py-1.5 text-xs"
                >
                  <NCheckbox
                    :value="String(col.columnId)"
                    :disabled="existingLowerSet.has(col.columnName.toLowerCase())"
                  >
                    <div class="flex flex-col">
                      <div class="flex items-center gap-1.5">
                        <span class="font-mono font-semibold proc-ink-1">{{ col.columnName }}</span>
                        <span class="proc-ink-2">{{ col.deCnName || col.comment }}</span>
                        <span
                          v-if="existingLowerSet.has(col.columnName.toLowerCase())"
                          class="proc-pill proc-pill-neutral !px-1.5 !py-0 !text-[10.5px]"
                        >
                          已在目标表
                        </span>
                      </div>
                      <div class="mt-0.5 flex items-center gap-2 text-[11px] proc-ink-3">
                        <span class="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400">
                          <icon-carbon-checkmark class="text-11px" />
                          {{ col.deInternalId }}
                        </span>
                        <span class="font-mono">{{ col.recommendedDorisType }}</span>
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
              <button
                type="button"
                class="proc-primary-btn"
                :disabled="!checkedTableColIds.length"
                @click="confirmAddFromTable"
              >
                加入目标表结构 ({{ checkedTableColIds.length }})
              </button>
            </div>
          </div>
        </div>

        <!-- Tab 2: 逻辑模型 -->
        <div v-else-if="activeTab === 'model'" class="grid grid-cols-12 gap-3">
          <div class="proc-card col-span-5 flex flex-col gap-2 p-2.5">
            <NInput v-model:value="modelKeyword" size="small" clearable placeholder="搜索标准逻辑模型..." />
            <NSpin :show="loadingModels">
              <div class="max-h-[460px] space-y-1.5 overflow-auto pr-1">
                <div
                  v-for="m in filteredModels.slice(0, 80)"
                  :key="String(m.modelId)"
                  class="cursor-pointer rounded-lg border px-2.5 py-2 text-xs transition-colors"
                  :class="
                    String(selectedModelId) === String(m.modelId)
                      ? 'border-[var(--proc-accent)] bg-[var(--proc-accent-soft)]'
                      : 'border-transparent bg-[var(--proc-bg-recessed)] hover:border-[var(--proc-border-strong)]'
                  "
                  @click="selectModel(m.modelId)"
                >
                  <div class="truncate font-semibold proc-ink-1">{{ m.modelName }}</div>
                  <div class="mt-0.5 truncate font-mono text-[11px] proc-ink-3">
                    {{ m.modelCode }} · {{ m.fieldCount || 0 }} 字段
                  </div>
                </div>
              </div>
            </NSpin>
          </div>

          <div class="proc-card col-span-7 flex flex-col gap-2 p-2.5">
            <div v-if="skippedModelFieldCount > 0" class="text-xs text-amber-700 dark:text-amber-400">
              已自动过滤该模型中 {{ skippedModelFieldCount }} 个未完成标准化审批的数据元字段。
            </div>
            <NSpin :show="loadingModelFields">
              <NCheckboxGroup v-model:value="checkedModelColNames" class="max-h-[430px] space-y-1.5 overflow-auto pr-1">
                <div
                  v-for="f in modelFields"
                  :key="f.targetColName"
                  class="flex items-center justify-between rounded-lg border border-[var(--proc-border)] px-2.5 py-1.5 text-xs"
                >
                  <NCheckbox :value="f.targetColName" :disabled="existingLowerSet.has(f.targetColName.toLowerCase())">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-mono font-semibold proc-ink-1">{{ f.targetColName }}</span>
                      <span class="proc-ink-2">{{ f.targetColComment }}</span>
                      <span class="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                        <icon-carbon-checkmark class="text-11px" />
                        {{ f.deInternalId }}
                      </span>
                      <span class="font-mono text-[11px] proc-ink-3">{{ f.targetDataType }}</span>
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
              <button
                type="button"
                class="proc-primary-btn"
                :disabled="!checkedModelColNames.length"
                @click="confirmAddFromModel"
              >
                导入选中字段 ({{ checkedModelColNames.length }})
              </button>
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
              placeholder="输入中文名、英文标识符或数据元编码检索（仅已审批生效标准）"
              @keyup.enter="loadApprovedDes"
            />
            <button type="button" class="proc-tool-btn" @click="loadApprovedDes">搜索</button>
          </div>
          <NSpin :show="loadingDes">
            <NCheckboxGroup v-model:value="checkedDeIds" class="max-h-[440px] space-y-1.5 overflow-auto pr-1">
              <div
                v-for="d in filteredApprovedDes"
                :key="String(d.deId)"
                class="flex items-center justify-between rounded-lg border border-[var(--proc-border)] px-3 py-1.5 text-xs"
              >
                <NCheckbox :value="String(d.deId)">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px] font-mono">
                      <icon-carbon-checkmark class="text-11px" />
                      {{ d.internalId }}
                    </span>
                    <span class="font-medium proc-ink-1">{{ d.cnName }}</span>
                    <span class="font-mono proc-ink-2">{{ d.identifier || '-' }}</span>
                    <span class="font-mono text-[11px] proc-ink-3">{{ d.dataType }} {{ d.dataFormat || '' }}</span>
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
            <button
              type="button"
              class="proc-primary-btn"
              :disabled="!checkedDeIds.length"
              @click="confirmAddFromElements"
            >
              添加选中数据元 ({{ checkedDeIds.length }})
            </button>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex w-full items-center justify-between text-xs proc-ink-2">
          <span>找不到所需标准字段？须先在数据标准中心注册并审批通过后方可在本页面选用</span>
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-medium text-[var(--proc-accent)] hover:underline"
            @click="openStandardCenterNewTab"
          >
            <span>前往数据标准中心注册新数据元</span>
            <icon-carbon-arrow-up-right class="text-13px" />
          </button>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
