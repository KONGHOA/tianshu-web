<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetFusionTableColumns } from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';

defineOptions({ name: 'FusionCellMappingModal' });

interface Props {
  show: boolean;
  targetCol: Api.Processing.ProcTaskColumn | null;
  branch: Api.Processing.ProcFusionBranch | null;
  cell: Api.Processing.ProcFusionCell | null;
  targetDsId?: CommonType.IdType | null;
}

const props = withDefaults(defineProps<Props>(), {
  targetDsId: null
});

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'save', cell: Api.Processing.ProcFusionCell): void;
}>();

const themeStore = useThemeStore();
const loadingCols = ref(false);
const colSearch = ref('');
const mode = ref<'COL' | 'CONSTANT' | 'EXPRESSION' | 'NULL_VAL'>('COL');
const selectedAlias = ref('t0');
const selectedColName = ref<string | null>(null);
const constantValue = ref('');
const expressionSql = ref('');

interface AliasGroup {
  alias: string;
  tableId: CommonType.IdType;
  tableName: string;
  isMain: boolean;
  columns: Api.Processing.FusionTableColumnItem[];
}

const aliasGroups = ref<AliasGroup[]>([]);

const activeGroup = computed(
  () => aliasGroups.value.find(g => g.alias === selectedAlias.value) || aliasGroups.value[0]
);

const sortedColumnsInActiveGroup = computed(() => {
  const cols = activeGroup.value?.columns || [];
  const kw = colSearch.value.trim().toLowerCase();
  const filtered = kw
    ? cols.filter(
        c =>
          c.columnName.toLowerCase().includes(kw) ||
          (c.deCnName || '').toLowerCase().includes(kw) ||
          (c.comment || '').toLowerCase().includes(kw)
      )
    : cols;
  const targetDeId = props.targetCol?.deId ? String(props.targetCol.deId) : '';
  const targetName = (props.targetCol?.targetColName || '').toLowerCase();
  return [...filtered].sort((a, b) => {
    const aDe =
      targetDeId && String(a.deId || '') === targetDeId ? 2 : a.columnName.toLowerCase() === targetName ? 1 : 0;
    const bDe =
      targetDeId && String(b.deId || '') === targetDeId ? 2 : b.columnName.toLowerCase() === targetName ? 1 : 0;
    return bDe - aDe;
  });
});

const exprTemplates = [
  { label: '文本拼接', snippet: "CONCAT(t0.`col1`, '-', t0.`col2`)" },
  { label: '空值回退', snippet: "COALESCE(t0.`col1`, t1.`col2`, '')" },
  { label: '去空格转大写', snippet: 'UPPER(TRIM(t0.`col1`))' },
  { label: '截取子串', snippet: 'SUBSTR(t0.`col1`, 1, 6)' },
  { label: '条件分支', snippet: "CASE WHEN t0.`col1` IS NOT NULL THEN '1' ELSE '0' END" }
];

async function loadBranchTables() {
  if (!props.branch) return;
  loadingCols.value = true;
  try {
    const reqs: Array<{ alias: string; tableId: CommonType.IdType; tableName: string; isMain: boolean }> = [
      {
        alias: props.branch.mainTableAlias || 't0',
        tableId: props.branch.mainTableId,
        tableName: props.branch.mainTableName,
        isMain: true
      }
    ];
    for (const j of props.branch.joinsJson || []) {
      if (j.tableId) {
        reqs.push({ alias: j.alias, tableId: j.tableId, tableName: j.tableName, isMain: false });
      }
    }
    const results = await Promise.all(
      reqs.map(async r => {
        const res = await fetchGetFusionTableColumns(r.tableId, {
          targetDsId: props.targetDsId,
          onlyApprovedStd: false
        });
        return {
          ...r,
          columns: !res.error && res.data ? res.data.columns : []
        };
      })
    );
    aliasGroups.value = results;
  } finally {
    loadingCols.value = false;
  }
}

function handleSelectAlias(alias: string) {
  selectedAlias.value = alias;
  const grp = aliasGroups.value.find(g => g.alias === alias);
  if (!grp) {
    selectedColName.value = null;
    return;
  }
  if (selectedColName.value && grp.columns.some(c => c.columnName === selectedColName.value)) {
    return;
  }
  const targetDeId = props.targetCol?.deId ? String(props.targetCol.deId) : '';
  const targetName = (props.targetCol?.targetColName || '').toLowerCase();
  const autoHit =
    (targetDeId ? grp.columns.find(c => String(c.deId || '') === targetDeId) : null) ||
    grp.columns.find(c => c.columnName.toLowerCase() === targetName) ||
    null;
  selectedColName.value = autoHit ? autoHit.columnName : null;
}

function insertColIntoExpr(alias: string, colName: string) {
  const token = `${alias}.\`${colName}\``;
  expressionSql.value = expressionSql.value ? `${expressionSql.value}${token}` : token;
}

function handleConfirm() {
  if (!props.targetCol || !props.branch) return;
  const out: Api.Processing.ProcFusionCell = {
    cellId: props.cell?.cellId,
    taskId: props.branch.taskId,
    taskColId: props.targetCol.taskColId,
    branchId: props.branch.branchId,
    targetColName: props.targetCol.targetColName,
    branchCode: props.branch.branchCode,
    mappingMode: 'NULL_VAL',
    castNeeded: '0',
    validationStatus: 'OK',
    validationMsg: ''
  };

  if (mode.value === 'COL') {
    if (!selectedColName.value || !activeGroup.value) {
      window.$message?.warning('请选择一个来源字段');
      return;
    }
    const picked = activeGroup.value.columns.find(c => c.columnName === selectedColName.value);
    out.mappingMode = activeGroup.value.isMain ? 'MAIN_COL' : 'JOIN_COL';
    out.sourceTableAlias = activeGroup.value.alias;
    out.sourceTableId = activeGroup.value.tableId;
    out.sourceColumnId = picked?.columnId;
    out.sourceColName = selectedColName.value;
    out.sourceDataType = picked?.rawDataType || picked?.dataType || '';
  } else if (mode.value === 'CONSTANT') {
    out.mappingMode = 'CONSTANT';
    out.constantValue = constantValue.value;
  } else if (mode.value === 'EXPRESSION') {
    if (!expressionSql.value.trim()) {
      window.$message?.warning('请输入安全的计算表达式');
      return;
    }
    out.mappingMode = 'EXPRESSION';
    out.expressionSql = expressionSql.value.trim();
  } else {
    out.mappingMode = 'NULL_VAL';
  }

  emit('save', out);
  emit('update:show', false);
}

watch(
  () => [props.show, props.cell, props.branch] as const,
  async ([visible, cell, branch]) => {
    if (!visible || !branch) return;
    colSearch.value = '';
    await loadBranchTables();
    const curMode = (cell?.mappingMode || 'UNMAPPED').toUpperCase();
    if (curMode === 'CONSTANT') {
      mode.value = 'CONSTANT';
      constantValue.value = cell?.constantValue ?? '';
      expressionSql.value = '';
    } else if (curMode === 'EXPRESSION') {
      mode.value = 'EXPRESSION';
      expressionSql.value = cell?.expressionSql ?? '';
      constantValue.value = '';
    } else if (curMode === 'NULL_VAL') {
      mode.value = 'NULL_VAL';
      constantValue.value = '';
      expressionSql.value = '';
    } else {
      mode.value = 'COL';
      selectedAlias.value = cell?.sourceTableAlias || branch.mainTableAlias || 't0';
      selectedColName.value = cell?.sourceColName || null;
      constantValue.value = '';
      expressionSql.value = '';
    }
  }
);
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    class="max-w-[94vw] w-[680px]"
    :title="`字段映射 · ${targetCol?.targetColName || ''} (${targetCol?.deCnName || targetCol?.targetColComment || ''}) ← ${branch?.branchName || ''}`"
    @update:show="emit('update:show', $event)"
  >
    <div class="proc-studio-scope flex flex-col gap-3" :class="{ 'is-dark': themeStore.darkMode }">
      <div v-if="targetCol" class="proc-recessed flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
        <span class="proc-pill proc-pill-ok !py-0 !text-[11px]">
          <icon-carbon-checkmark class="text-12px" />
          {{ targetCol.deInternalId || '已审标准数据元' }}
        </span>
        <span class="proc-ink-2">
          目标类型：
          <strong class="font-mono proc-ink-1">{{ targetCol.targetDataType }}</strong>
        </span>
        <span class="proc-ink-3">·</span>
        <span class="proc-ink-2">
          当前分支：
          <strong class="proc-ink-1">{{ branch?.branchCode }} ({{ branch?.mainTableName }})</strong>
        </span>
      </div>

      <div class="proc-segmented w-full">
        <button
          type="button"
          class="proc-seg-btn flex-1 justify-center"
          :class="{ 'is-selected': mode === 'COL' }"
          @click="mode = 'COL'"
        >
          主表 / 关联表字段
        </button>
        <button
          type="button"
          class="proc-seg-btn flex-1 justify-center"
          :class="{ 'is-selected': mode === 'CONSTANT' }"
          @click="mode = 'CONSTANT'"
        >
          固定常量
        </button>
        <button
          type="button"
          class="proc-seg-btn flex-1 justify-center"
          :class="{ 'is-selected': mode === 'EXPRESSION' }"
          @click="mode = 'EXPRESSION'"
        >
          计算表达式
        </button>
        <button
          type="button"
          class="proc-seg-btn flex-1 justify-center"
          :class="{ 'is-selected': mode === 'NULL_VAL' }"
          @click="mode = 'NULL_VAL'"
        >
          显式置空
        </button>
      </div>

      <NSpin :show="loadingCols">
        <!-- 模式 1：选字段 -->
        <div v-if="mode === 'COL'" class="flex flex-col gap-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="g in aliasGroups"
                :key="g.alias"
                type="button"
                class="proc-tool-btn !h-7 !px-2.5 !text-xs"
                :class="{ 'is-active': selectedAlias === g.alias }"
                @click="handleSelectAlias(g.alias)"
              >
                {{ g.alias }} · {{ g.tableName }} {{ g.isMain ? '(主表)' : '(关联表)' }}
              </button>
            </div>
            <NInput
              v-model:value="colSearch"
              size="small"
              clearable
              placeholder="筛选来源字段..."
              :style="{ width: '180px' }"
            >
              <template #prefix>
                <icon-carbon-search class="text-13px proc-ink-3" />
              </template>
            </NInput>
          </div>

          <div class="max-h-[300px] space-y-1 overflow-auto rounded-lg border border-[var(--proc-border)] p-2">
            <div
              v-for="col in sortedColumnsInActiveGroup"
              :key="String(col.columnId)"
              class="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors"
              :class="
                selectedColName === col.columnName
                  ? 'bg-[var(--proc-accent-soft)] font-medium text-[var(--proc-accent)]'
                  : 'hover:bg-[var(--proc-bg-hover)]'
              "
              @click="selectedColName = col.columnName"
            >
              <div class="min-w-0 flex items-center gap-2">
                <span class="font-mono font-semibold">{{ col.columnName }}</span>
                <span class="truncate proc-ink-2">{{ col.deCnName || col.comment }}</span>
                <span
                  v-if="targetCol?.deId && col.deId && String(targetCol.deId) === String(col.deId)"
                  class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px]"
                >
                  同数据元精准匹配
                </span>
              </div>
              <span class="shrink-0 font-mono text-[11px] proc-ink-3">{{ col.rawDataType || col.dataType }}</span>
            </div>
            <NEmpty v-if="!sortedColumnsInActiveGroup.length" size="small" description="该表无匹配物理列" />
          </div>
        </div>

        <!-- 模式 2：固定常量 -->
        <div v-else-if="mode === 'CONSTANT'" class="flex flex-col gap-2.5">
          <div class="text-xs proc-ink-2">
            适用于多源融合的来源标记、业务类型编码等固定值（编译时自动安全转义并适配目标列类型）
          </div>
          <NInput v-model:value="constantValue" placeholder="如：旅馆住宿 / 01 / 430100" />
          <div class="flex flex-wrap gap-1.5">
            <button
              v-if="branch?.branchName"
              type="button"
              class="proc-tool-btn !h-7 !text-xs"
              @click="constantValue = branch.branchName"
            >
              填入分支名：{{ branch.branchName }}
            </button>
            <button
              v-if="branch?.mainTableName"
              type="button"
              class="proc-tool-btn !h-7 !text-xs"
              @click="constantValue = branch.mainTableName"
            >
              填入主表名：{{ branch.mainTableName }}
            </button>
          </div>
        </div>

        <!-- 模式 3：安全计算表达式（复用双主题 CodeMirror 6） -->
        <div v-else-if="mode === 'EXPRESSION'" class="flex flex-col gap-2.5">
          <ProcSqlViewer
            v-model="expressionSql"
            title="字段计算表达式"
            :readonly="false"
            :show-copy="false"
            min-height="110px"
            max-height="180px"
            placeholder="示例：CONCAT(t0.`lgdm`, '-', t0.`fjh`) 或 COALESCE(t1.`xm`, t0.`lkxm`)"
          />
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs proc-ink-3">常用模板：</span>
            <button
              v-for="tpl in exprTemplates"
              :key="tpl.label"
              type="button"
              class="proc-tool-btn !h-6.5 !px-2 !text-[11.5px]"
              @click="expressionSql = tpl.snippet"
            >
              {{ tpl.label }}
            </button>
          </div>
          <div class="proc-recessed max-h-32 overflow-auto p-2.5">
            <div class="mb-1.5 text-[11.5px] proc-ink-3">点击下方字段快速插入表达式：</div>
            <div class="flex flex-wrap gap-1">
              <template v-for="g in aliasGroups" :key="g.alias">
                <button
                  v-for="c in g.columns.slice(0, 20)"
                  :key="`${g.alias}-${c.columnName}`"
                  type="button"
                  class="proc-pill cursor-pointer border-0 !px-1.5 !py-0.5 !text-[11px] font-mono transition-opacity hover:opacity-80"
                  :class="g.isMain ? 'proc-pill-ok' : 'proc-pill-accent'"
                  @click="insertColIntoExpr(g.alias, c.columnName)"
                >
                  {{ g.alias }}.{{ c.columnName }}
                </button>
              </template>
            </div>
          </div>
        </div>

        <!-- 模式 4：显式置空 -->
        <div v-else class="proc-recessed p-3.5 text-xs proc-ink-2 leading-relaxed">
          该分支不提供「
          <strong class="proc-ink-1">{{ targetCol?.targetColName }}</strong>
          」字段，编译时将显式按目标类型
          <code class="font-mono proc-ink-1">{{ targetCol?.targetDataType || 'VARCHAR(255)' }}</code>
          补空，保障多路汇聚列结构严格对齐。
        </div>
      </NSpin>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <button type="button" class="proc-tool-btn" @click="emit('update:show', false)">取消</button>
        <button type="button" class="proc-primary-btn" @click="handleConfirm">确认映射</button>
      </div>
    </template>
  </NModal>
</template>
