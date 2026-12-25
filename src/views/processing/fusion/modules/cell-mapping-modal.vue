<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetFusionTableColumns } from '@/service/api/processing';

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

const loadingCols = ref(false);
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
  const targetDeId = props.targetCol?.deId ? String(props.targetCol.deId) : '';
  const targetName = (props.targetCol?.targetColName || '').toLowerCase();
  return [...cols].sort((a, b) => {
    const aDe =
      targetDeId && String(a.deId || '') === targetDeId ? 2 : a.columnName.toLowerCase() === targetName ? 1 : 0;
    const bDe =
      targetDeId && String(b.deId || '') === targetDeId ? 2 : b.columnName.toLowerCase() === targetName ? 1 : 0;
    return bDe - aDe;
  });
});

const exprTemplates = [
  { label: '字符串拼接 CONCAT', snippet: "CONCAT(t0.`col1`, '-', t0.`col2`)" },
  { label: '空值兜底 COALESCE', snippet: "COALESCE(t0.`col1`, t1.`col2`, '')" },
  { label: '去空格转大写 UPPER(TRIM)', snippet: 'UPPER(TRIM(t0.`col1`))' },
  { label: '子串截取 SUBSTR', snippet: 'SUBSTR(t0.`col1`, 1, 6)' },
  { label: '条件分支 CASE WHEN', snippet: "CASE WHEN t0.`col1` IS NOT NULL THEN '1' ELSE '0' END" }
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
  // 切换关联表别名时，若原列名在新表中不存在，优先自动选中同 DE 或同名列，否则清空防止误提交旧表列名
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
      window.$message?.warning('请输入安全的 Doris SQL 表达式');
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
    :style="{ width: '680px' }"
    :title="`单元格映射 · ${targetCol?.targetColName || ''} (${targetCol?.deCnName || targetCol?.targetColComment || ''}) ← ${branch?.branchName || ''}`"
    @update:show="emit('update:show', $event)"
  >
    <div
      v-if="targetCol"
      class="mb-3 flex flex-wrap items-center gap-2 rounded-md bg-slate-50 px-3 py-1.5 text-xs dark:bg-neutral-900"
    >
      <NTag size="tiny" type="success" :bordered="false">✓ {{ targetCol.deInternalId || '标准DE' }}</NTag>
      <span>
        目标类型：
        <strong class="font-mono">{{ targetCol.targetDataType }}</strong>
      </span>
      <span class="text-neutral-400">·</span>
      <span>
        当前分支：
        <strong>{{ branch?.branchCode }} ({{ branch?.mainTableName }})</strong>
      </span>
    </div>

    <NRadioGroup v-model:value="mode" size="small" class="mb-3 !flex w-full">
      <NRadioButton value="COL" class="flex-1 text-center">主表 / 关联表字段</NRadioButton>
      <NRadioButton value="CONSTANT" class="flex-1 text-center">固定常量</NRadioButton>
      <NRadioButton value="EXPRESSION" class="flex-1 text-center">SQL 表达式</NRadioButton>
      <NRadioButton value="NULL_VAL" class="flex-1 text-center">显式置空 (NULL)</NRadioButton>
    </NRadioGroup>

    <NSpin :show="loadingCols">
      <!-- 模式 1：选字段 -->
      <div v-if="mode === 'COL'" class="space-y-2.5">
        <div class="flex flex-wrap gap-1.5">
          <NButton
            v-for="g in aliasGroups"
            :key="g.alias"
            size="tiny"
            :type="selectedAlias === g.alias ? 'primary' : 'default'"
            :secondary="selectedAlias !== g.alias"
            @click="handleSelectAlias(g.alias)"
          >
            {{ g.alias }} · {{ g.tableName }} {{ g.isMain ? '(主表)' : '(JOIN)' }}
          </NButton>
        </div>

        <div
          class="max-h-[300px] space-y-1 overflow-auto rounded-lg border border-slate-200 p-2 dark:border-neutral-800"
        >
          <div
            v-for="col in sortedColumnsInActiveGroup"
            :key="String(col.columnId)"
            class="flex cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-xs transition"
            :class="
              selectedColName === col.columnName
                ? 'bg-primary/12 text-primary font-medium'
                : 'hover:bg-slate-100 dark:hover:bg-neutral-800'
            "
            @click="selectedColName = col.columnName"
          >
            <div class="flex items-center gap-2">
              <span class="font-mono font-semibold">{{ col.columnName }}</span>
              <span class="text-neutral-500">{{ col.deCnName || col.comment }}</span>
              <NTag
                v-if="targetCol?.deId && col.deId && String(targetCol.deId) === String(col.deId)"
                size="tiny"
                type="success"
                :bordered="false"
              >
                同 DE 精准匹配
              </NTag>
            </div>
            <span class="font-mono text-[11px] text-neutral-400">{{ col.rawDataType || col.dataType }}</span>
          </div>
          <NEmpty v-if="!sortedColumnsInActiveGroup.length" size="small" description="该表无可用物理列" />
        </div>
      </div>

      <!-- 模式 2：固定常量 -->
      <div v-else-if="mode === 'CONSTANT'" class="space-y-2">
        <div class="text-xs text-neutral-500">
          适用于多源融合的来源标记、业务类型编码等固定值（编译时自动安全转义与类型 CAST）
        </div>
        <NInput v-model:value="constantValue" placeholder="如：旅馆住宿 / 01 / 430100" />
        <div class="flex flex-wrap gap-1.5 pt-1">
          <NButton v-if="branch?.branchName" size="tiny" secondary @click="constantValue = branch.branchName">
            填入分支名：{{ branch.branchName }}
          </NButton>
          <NButton v-if="branch?.mainTableName" size="tiny" secondary @click="constantValue = branch.mainTableName">
            填入主表名：{{ branch.mainTableName }}
          </NButton>
        </div>
      </div>

      <!-- 模式 3：安全 SQL 表达式 -->
      <div v-else-if="mode === 'EXPRESSION'" class="space-y-2.5">
        <NInput
          v-model:value="expressionSql"
          type="textarea"
          :rows="3"
          class="font-mono text-xs"
          placeholder="示例：CONCAT(t0.`lgdm`, '-', t0.`fjh`) 或 COALESCE(t1.`xm`, t0.`lkxm`)"
        />
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-neutral-400">常用模板：</span>
          <NButton
            v-for="tpl in exprTemplates"
            :key="tpl.label"
            size="tiny"
            secondary
            @click="expressionSql = tpl.snippet"
          >
            {{ tpl.label }}
          </NButton>
        </div>
        <div class="max-h-32 overflow-auto rounded border border-slate-200 p-2 dark:border-neutral-800">
          <div class="mb-1 text-[11px] text-neutral-400">点击下方字段快速插入表达式：</div>
          <div class="flex flex-wrap gap-1">
            <template v-for="g in aliasGroups" :key="g.alias">
              <NTag
                v-for="c in g.columns.slice(0, 20)"
                :key="`${g.alias}-${c.columnName}`"
                size="tiny"
                class="cursor-pointer hover:opacity-80"
                :type="g.isMain ? 'success' : 'info'"
                :bordered="false"
                @click="insertColIntoExpr(g.alias, c.columnName)"
              >
                {{ g.alias }}.{{ c.columnName }}
              </NTag>
            </template>
          </div>
        </div>
      </div>

      <!-- 模式 4：显式置空 -->
      <NAlert v-else type="info" :bordered="false" class="text-xs">
        该分支不提供「{{ targetCol?.targetColName }}」字段，编译时将显式生成
        <code class="font-mono">CAST(NULL AS {{ targetCol?.targetDataType || 'VARCHAR(255)' }})</code>
        以保障 UNION ALL 列结构严格对齐。
      </NAlert>
    </NSpin>

    <template #footer>
      <NSpace justify="end">
        <NButton size="small" @click="emit('update:show', false)">取消</NButton>
        <NButton size="small" type="primary" @click="handleConfirm">确认映射</NButton>
      </NSpace>
    </template>
  </NModal>
</template>
