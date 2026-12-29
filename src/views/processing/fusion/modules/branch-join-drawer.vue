<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetFusionTableColumns, fetchSuggestFusionJoins } from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'FusionBranchJoinDrawer' });

interface Props {
  show: boolean;
  branch: Api.Processing.ProcFusionBranch | null;
  availableTables: Api.Processing.FusionSelectableTable[];
  targetDsId?: CommonType.IdType | null;
  initialTab?: 'join' | 'where' | 'basic';
}

const props = withDefaults(defineProps<Props>(), {
  targetDsId: null,
  initialTab: 'join'
});

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'save', branch: Api.Processing.ProcFusionBranch): void;
}>();

const themeStore = useThemeStore();
const activeTab = ref<'join' | 'where' | 'basic'>('join');
const localBranch = ref<Api.Processing.ProcFusionBranch | null>(null);
const tableColsCache = ref<Record<string, Api.Processing.FusionTableColumnsVo>>({});
const joinSuggestions = ref<Record<number, Api.Processing.FusionJoinSuggestItem[]>>({});
const loadingSuggest = ref<Record<number, boolean>>({});

const joinTypeOptions = [
  { label: '左关联（保留主表防丢数）', value: 'LEFT' },
  { label: '内关联（仅保留双向匹配）', value: 'INNER' },
  { label: '右关联', value: 'RIGHT' },
  { label: '全外关联', value: 'FULL OUTER' }
];

const alignFuncOptions = [
  { label: '原值直连', value: 'NONE' },
  { label: '去除首尾空格', value: 'TRIM' },
  { label: '转大写并去空格', value: 'UPPER_TRIM' },
  { label: '统一转大写', value: 'UPPER' },
  { label: '统一转小写', value: 'LOWER' }
];

const whereOpOptions = [
  { label: '等于 (=)', value: '=' },
  { label: '不等于 (<>)', value: '<>' },
  { label: '大于 (>)', value: '>' },
  { label: '大于等于 (>=)', value: '>=' },
  { label: '小于 (<)', value: '<' },
  { label: '小于等于 (<=)', value: '<=' },
  { label: '模糊匹配', value: 'LIKE' },
  { label: '属于列表（逗号分隔）', value: 'IN' },
  { label: '不属于列表', value: 'NOT IN' },
  { label: '为空', value: 'IS NULL' },
  { label: '非空', value: 'IS NOT NULL' }
];

const tableSelectOptions = computed(() =>
  props.availableTables.map(t => ({
    label: `${t.sameDorisAsTarget ? '[同库]' : '[跨源]'} ${t.dbName ? `${t.dbName}.` : ''}${t.tableName}${t.displayName ? ` (${t.displayName})` : ''}`,
    value: String(t.tableId)
  }))
);

const mountedAliasOptions = computed(() => {
  if (!localBranch.value) return [];
  const opts = [
    {
      label: `${localBranch.value.mainTableAlias || 't0'} · ${localBranch.value.mainTableName} (主表)`,
      value: localBranch.value.mainTableAlias || 't0',
      tableId: localBranch.value.mainTableId
    }
  ];
  for (const j of localBranch.value.joinsJson || []) {
    opts.push({
      label: `${j.alias} · ${j.tableName || '待选表'} (${formatJoinTypeLabel(j.joinType)})`,
      value: j.alias,
      tableId: j.tableId
    });
  }
  return opts;
});

function formatJoinTypeLabel(t?: string) {
  if (t === 'INNER') return '内关联';
  if (t === 'RIGHT') return '右关联';
  if (t === 'FULL OUTER') return '全关联';
  return '左关联';
}

async function ensureTableCols(tableId?: CommonType.IdType | null) {
  if (!tableId) return null;
  const key = String(tableId);
  if (tableColsCache.value[key]) return tableColsCache.value[key];
  const res = await fetchGetFusionTableColumns(tableId, { targetDsId: props.targetDsId, onlyApprovedStd: false });
  if (!res.error && res.data) {
    tableColsCache.value[key] = res.data;
    return res.data;
  }
  return null;
}

function getColOptionsForAlias(alias: string) {
  const target = mountedAliasOptions.value.find(o => o.value === alias);
  if (!target?.tableId) return [];
  const vo = tableColsCache.value[String(target.tableId)];
  if (!vo) return [];
  return vo.columns.map(c => ({
    label: `${c.columnName}${c.deCnName ? ` (${c.deCnName})` : c.comment ? ` (${c.comment})` : ''}`,
    value: c.columnName
  }));
}

function getParentAliasOptionsForJoin(joinIdx: number) {
  if (!localBranch.value) return [];
  const opts = [
    {
      label: `${localBranch.value.mainTableAlias || 't0'} · ${localBranch.value.mainTableName}`,
      value: localBranch.value.mainTableAlias || 't0'
    }
  ];
  for (let i = 0; i < joinIdx; i++) {
    const prev = localBranch.value.joinsJson[i];
    if (prev) {
      opts.push({ label: `${prev.alias} · ${prev.tableName || prev.alias}`, value: prev.alias });
    }
  }
  return opts;
}

function addJoinTable() {
  if (!localBranch.value) return;
  const nextIdx = (localBranch.value.joinsJson?.length || 0) + 1;
  const alias = `t${nextIdx}`;
  localBranch.value.joinsJson.push({
    alias,
    joinType: 'LEFT',
    parentAlias: localBranch.value.mainTableAlias || 't0',
    tableId: '',
    tableName: '',
    onConditions: [
      {
        leftAlias: localBranch.value.mainTableAlias || 't0',
        leftCol: '',
        operator: '=',
        rightAlias: alias,
        rightCol: '',
        leftFunc: 'NONE',
        rightFunc: 'NONE'
      }
    ],
    preDedupEnabled: false,
    preDedupKeyCols: [],
    preDedupOrderCol: '',
    preDedupOrderDir: 'DESC'
  });
}

function handleTogglePreDedup(join: Api.Processing.FusionJoinSpec, enabled: boolean) {
  join.preDedupEnabled = enabled;
  if (enabled) {
    if (!join.preDedupOrderDir) join.preDedupOrderDir = 'DESC';
    if (!join.preDedupKeyCols?.length) {
      const derived = (join.onConditions || []).map(c => c.rightCol).filter(Boolean);
      join.preDedupKeyCols = Array.from(new Set(derived));
    }
  }
}

function removeJoinTable(idx: number) {
  localBranch.value?.joinsJson.splice(idx, 1);
}

async function handleSelectJoinTable(idx: number, tableIdStr: string) {
  if (!localBranch.value) return;
  const join = localBranch.value.joinsJson[idx];
  const found = props.availableTables.find(t => String(t.tableId) === tableIdStr);
  if (!join || !found) return;
  join.tableId = found.tableId;
  join.dsId = found.dsId;
  join.dsName = found.dsName;
  join.dbName = found.dbName;
  join.schemaName = found.schemaName;
  join.tableName = found.tableName;
  await ensureTableCols(found.tableId);
  await triggerSuggestJoinKeys(idx);
}

async function triggerSuggestJoinKeys(idx: number) {
  if (!localBranch.value) return;
  const join = localBranch.value.joinsJson[idx];
  if (!join?.tableId) return;
  const parentAlias = join.parentAlias || localBranch.value.mainTableAlias || 't0';
  const parentTableId =
    parentAlias === (localBranch.value.mainTableAlias || 't0')
      ? localBranch.value.mainTableId
      : localBranch.value.joinsJson.find(j => j.alias === parentAlias)?.tableId;
  if (!parentTableId) return;

  loadingSuggest.value[idx] = true;
  try {
    await Promise.all([ensureTableCols(parentTableId), ensureTableCols(join.tableId)]);
    const res = await fetchSuggestFusionJoins({
      leftTableId: parentTableId,
      leftAlias: parentAlias,
      rightTableId: join.tableId
    });
    if (!res.error && res.data) {
      joinSuggestions.value[idx] = res.data;
      if (res.data.length > 0 && (!join.onConditions.length || !join.onConditions[0].leftCol)) {
        const top = res.data[0];
        join.onConditions = [
          {
            leftAlias: top.leftAlias || parentAlias,
            leftCol: top.leftCol,
            operator: '=',
            rightAlias: join.alias,
            rightCol: top.rightCol,
            leftFunc: 'NONE',
            rightFunc: 'NONE'
          }
        ];
      }
    }
  } finally {
    loadingSuggest.value[idx] = false;
  }
}

function applySuggestion(idx: number, s: Api.Processing.FusionJoinSuggestItem) {
  const join = localBranch.value?.joinsJson[idx];
  if (!join) return;
  const exists = join.onConditions.some(c => c.leftCol === s.leftCol && c.rightCol === s.rightCol);
  if (exists) return;
  if (join.onConditions.length === 1 && !join.onConditions[0].leftCol && !join.onConditions[0].rightCol) {
    join.onConditions[0] = {
      leftAlias: s.leftAlias,
      leftCol: s.leftCol,
      operator: '=',
      rightAlias: join.alias,
      rightCol: s.rightCol,
      leftFunc: 'NONE',
      rightFunc: 'NONE'
    };
  } else {
    join.onConditions.push({
      leftAlias: s.leftAlias,
      leftCol: s.leftCol,
      operator: '=',
      rightAlias: join.alias,
      rightCol: s.rightCol,
      leftFunc: 'NONE',
      rightFunc: 'NONE'
    });
  }
}

function addOnCondition(idx: number) {
  const join = localBranch.value?.joinsJson[idx];
  if (!join) return;
  join.onConditions.push({
    leftAlias: join.parentAlias || 't0',
    leftCol: '',
    operator: '=',
    rightAlias: join.alias,
    rightCol: '',
    leftFunc: 'NONE',
    rightFunc: 'NONE'
  });
}

function addWhereCondition() {
  if (!localBranch.value) return;
  localBranch.value.whereConditionsJson.push({
    logic: 'AND',
    tableAlias: localBranch.value.mainTableAlias || 't0',
    columnName: '',
    operator: '=',
    value: ''
  });
}

function removeWhereCondition(idx: number) {
  localBranch.value?.whereConditionsJson.splice(idx, 1);
}

function handleSave() {
  if (!localBranch.value) return;
  for (const j of localBranch.value.joinsJson || []) {
    if (!j.tableId || !j.tableName) {
      window.$message?.warning(`请为关联表 ${j.alias} 选择物理表`);
      return;
    }
    const hasValidOn = (j.onConditions || []).some(c => c.leftCol && c.rightCol) || Boolean(j.extraOnSql?.trim());
    if (!hasValidOn) {
      window.$message?.warning(`关联表 ${j.tableName} (${j.alias}) 至少需要配置 1 条关联匹配条件`);
      return;
    }
  }
  emit('save', JSON.parse(JSON.stringify(localBranch.value)));
  emit('update:show', false);
}

watch(
  () => [props.show, props.branch, props.initialTab] as const,
  async ([visible, branch, tab]) => {
    if (visible && branch) {
      activeTab.value = tab;
      localBranch.value = JSON.parse(JSON.stringify(branch));
      if (!localBranch.value!.joinsJson) localBranch.value!.joinsJson = [];
      if (!localBranch.value!.whereConditionsJson) localBranch.value!.whereConditionsJson = [];
      joinSuggestions.value = {};
      await ensureTableCols(branch.mainTableId);
      for (const j of branch.joinsJson || []) {
        if (j.tableId) await ensureTableCols(j.tableId);
      }
    }
  }
);
</script>

<template>
  <NDrawer :show="show" width="min(840px, 94vw)" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent
      v-if="localBranch"
      :title="`分支配置 · ${localBranch.branchName} (${localBranch.branchCode})`"
      closable
      :native-scrollbar="false"
    >
      <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 分段页签 -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="proc-segmented">
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': activeTab === 'join' }"
              @click="activeTab = 'join'"
            >
              关联补全表 ({{ localBranch.joinsJson.length }})
            </button>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': activeTab === 'where' }"
              @click="activeTab = 'where'"
            >
              数据筛选条件 ({{ localBranch.whereConditionsJson.length }})
            </button>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': activeTab === 'basic' }"
              @click="activeTab = 'basic'"
            >
              分支基础与水位
            </button>
          </div>

          <button
            v-if="activeTab === 'join'"
            type="button"
            class="proc-tool-btn is-active !h-7.5 !text-xs"
            @click="addJoinTable"
          >
            <icon-carbon-add class="text-13px" />
            <span>挂载关联表</span>
          </button>
          <button
            v-else-if="activeTab === 'where'"
            type="button"
            class="proc-tool-btn is-active !h-7.5 !text-xs"
            @click="addWhereCondition"
          >
            <icon-carbon-add class="text-13px" />
            <span>添加筛选条件</span>
          </button>
        </div>

        <!-- Tab 1: 关联补全表 -->
        <div v-if="activeTab === 'join'" class="flex flex-col gap-3">
          <!-- 关系拓扑条 -->
          <div class="proc-recessed flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
            <span class="proc-pill proc-pill-accent font-mono">
              主表 {{ localBranch.mainTableAlias || 't0' }}: {{ localBranch.mainTableName }}
            </span>
            <template v-for="j in localBranch.joinsJson" :key="j.alias">
              <span class="font-mono text-[11.5px] proc-ink-3">
                — {{ j.parentAlias }} {{ formatJoinTypeLabel(j.joinType) }} →
              </span>
              <span class="proc-pill proc-pill-neutral font-mono">{{ j.alias }}: {{ j.tableName || '未选表' }}</span>
            </template>
          </div>

          <div v-if="!localBranch.joinsJson.length" class="proc-recessed border-dashed py-10">
            <NEmpty description="当前分支仅读取主表，点击右上角「挂载关联表」即可补充星型或链式关联维度" />
          </div>

          <div v-for="(join, jIdx) in localBranch.joinsJson" :key="join.alias" class="proc-card overflow-hidden">
            <div
              class="flex items-center justify-between gap-2 border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3.5 py-2"
            >
              <div class="flex items-center gap-2 text-xs">
                <span class="proc-pill proc-pill-accent !py-0 font-mono">{{ join.alias }}</span>
                <span class="font-semibold proc-ink-1">{{ join.tableName || '请选择关联物理表' }}</span>
              </div>
              <button
                type="button"
                class="proc-row-icon-btn is-danger"
                aria-label="移除关联表"
                @click="removeJoinTable(jIdx)"
              >
                <icon-carbon-trash-can class="text-14px" />
              </button>
            </div>

            <div class="flex flex-col gap-3 p-3.5">
              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div class="sm:col-span-4">
                  <div class="mb-1 text-[11.5px] proc-ink-2">关联方式</div>
                  <NSelect v-model:value="join.joinType" size="small" :options="joinTypeOptions" />
                </div>
                <div class="sm:col-span-3">
                  <div class="mb-1 text-[11.5px] proc-ink-2">关联基准表</div>
                  <NSelect
                    v-model:value="join.parentAlias"
                    size="small"
                    :options="getParentAliasOptionsForJoin(jIdx)"
                    @update:value="triggerSuggestJoinKeys(jIdx)"
                  />
                </div>
                <div class="sm:col-span-5">
                  <div class="mb-1 text-[11.5px] proc-ink-2">目标关联物理表</div>
                  <NSelect
                    :value="join.tableId ? String(join.tableId) : null"
                    size="small"
                    filterable
                    :options="tableSelectOptions"
                    placeholder="选择同数仓维表/事实表或外部表"
                    @update:value="val => handleSelectJoinTable(jIdx, String(val))"
                  />
                </div>
              </div>

              <!-- 基于标准数据元智能推荐关联键 -->
              <div
                v-if="join.tableId"
                class="rounded-lg border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] px-3 py-2 text-xs"
              >
                <div class="mb-1.5 flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                    <icon-carbon-flash class="text-14px" />
                    基于标准数据元智能推荐关联键
                  </span>
                  <button
                    type="button"
                    class="proc-tool-btn !h-6 !px-2 !text-[11px]"
                    :disabled="loadingSuggest[jIdx]"
                    @click="triggerSuggestJoinKeys(jIdx)"
                  >
                    {{ loadingSuggest[jIdx] ? '计算中...' : '重新推荐' }}
                  </button>
                </div>
                <div v-if="joinSuggestions[jIdx]?.length" class="flex flex-wrap gap-1.5">
                  <button
                    v-for="(s, si) in joinSuggestions[jIdx]"
                    :key="si"
                    type="button"
                    class="proc-tool-btn !h-6.5 !px-2 !text-[11.5px] font-mono"
                    @click="applySuggestion(jIdx, s)"
                  >
                    <span>{{ s.leftAlias }}.{{ s.leftCol }} = {{ join.alias }}.{{ s.rightCol }}</span>
                    <span class="font-sans text-[11px] proc-ink-3">
                      ({{ s.confidence }}% {{ s.matchedDeName || '同名' }})
                    </span>
                  </button>
                </div>
                <div v-else class="text-[11.5px] proc-ink-2">
                  未检测到同数据元高置信度关联键，请在下方手动指定匹配列
                </div>
              </div>

              <!-- 关联匹配条件列表（两行舒展排版，消除窄列挤压） -->
              <div class="flex flex-col gap-2">
                <div class="flex items-center justify-between text-xs proc-ink-2">
                  <span class="font-medium">关联匹配条件（支持多键联合与对齐清洗）</span>
                  <button type="button" class="proc-tool-btn !h-6 !px-2 !text-[11.5px]" @click="addOnCondition(jIdx)">
                    + 添加匹配键
                  </button>
                </div>

                <div
                  v-for="(cond, cIdx) in join.onConditions"
                  :key="cIdx"
                  class="proc-recessed flex flex-col gap-2 p-2.5"
                >
                  <div class="grid grid-cols-12 items-center gap-2">
                    <NSelect
                      v-model:value="cond.leftAlias"
                      size="tiny"
                      :options="getParentAliasOptionsForJoin(jIdx)"
                      class="col-span-3"
                    />
                    <NSelect
                      v-model:value="cond.leftCol"
                      size="tiny"
                      filterable
                      tag
                      :options="getColOptionsForAlias(cond.leftAlias)"
                      placeholder="左表字段"
                      class="col-span-4"
                    />
                    <div class="col-span-1 text-center font-mono text-xs font-bold proc-ink-2">=</div>
                    <NSelect
                      v-model:value="cond.rightCol"
                      size="tiny"
                      filterable
                      tag
                      :options="getColOptionsForAlias(join.alias)"
                      placeholder="右表字段"
                      class="col-span-3"
                    />
                    <div class="col-span-1 flex justify-end">
                      <button
                        type="button"
                        class="proc-row-icon-btn is-danger !h-6 !w-6"
                        aria-label="删除匹配条件"
                        :disabled="join.onConditions.length <= 1"
                        @click="join.onConditions.splice(cIdx, 1)"
                      >
                        <icon-carbon-close class="text-14px" />
                      </button>
                    </div>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <div class="flex items-center gap-1.5 text-[11px] proc-ink-3">
                      <span class="shrink-0">左键规范化</span>
                      <NSelect v-model:value="cond.leftFunc" size="tiny" :options="alignFuncOptions" class="flex-1" />
                    </div>
                    <div class="flex items-center gap-1.5 text-[11px] proc-ink-3">
                      <span class="shrink-0">右键规范化</span>
                      <NSelect v-model:value="cond.rightFunc" size="tiny" :options="alignFuncOptions" class="flex-1" />
                    </div>
                  </div>
                </div>
              </div>

              <!-- 一对多关联前去重（防记录发散） -->
              <div class="proc-recessed px-3 py-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <icon-carbon-security class="text-14px text-emerald-700 dark:text-emerald-400" />
                    <span class="font-semibold proc-ink-1">一对多关联前去重（防记录发散）</span>
                    <span v-if="join.preDedupEnabled" class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px]">
                      已启用
                    </span>
                  </div>
                  <NSwitch
                    :value="Boolean(join.preDedupEnabled)"
                    size="small"
                    @update:value="val => handleTogglePreDedup(join, Boolean(val))"
                  />
                </div>
                <div
                  v-if="join.preDedupEnabled"
                  class="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-[var(--proc-border)] pt-2.5 sm:grid-cols-12"
                >
                  <div class="sm:col-span-5">
                    <div class="mb-1 text-[11px] proc-ink-2">去重分区键（右表 {{ join.alias }} 字段）</div>
                    <NSelect
                      v-model:value="join.preDedupKeyCols"
                      size="tiny"
                      multiple
                      filterable
                      tag
                      :options="getColOptionsForAlias(join.alias)"
                      placeholder="默认取右表关联键"
                    />
                  </div>
                  <div class="sm:col-span-4">
                    <div class="mb-1 text-[11px] proc-ink-2">保新排序列（更新时间/主键）</div>
                    <NSelect
                      v-model:value="join.preDedupOrderCol"
                      size="tiny"
                      clearable
                      filterable
                      tag
                      :options="getColOptionsForAlias(join.alias)"
                      placeholder="如：gxsj / xxrksj"
                    />
                  </div>
                  <div class="sm:col-span-3">
                    <div class="mb-1 text-[11px] proc-ink-2">保留顺序</div>
                    <NSelect
                      :value="join.preDedupOrderDir || 'DESC'"
                      size="tiny"
                      :options="[
                        { label: '最新优先', value: 'DESC' },
                        { label: '最早优先', value: 'ASC' }
                      ]"
                      @update:value="val => (join.preDedupOrderDir = val as 'DESC' | 'ASC')"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 2: 数据筛选条件 -->
        <div v-else-if="activeTab === 'where'" class="flex flex-col gap-3">
          <div class="text-xs proc-ink-2">按分支过滤无效记录或限定业务子集（可引用主表及已挂载的关联表）</div>

          <div
            v-for="(cond, wIdx) in localBranch.whereConditionsJson"
            :key="wIdx"
            class="proc-recessed grid grid-cols-12 items-center gap-2 p-2.5"
          >
            <NSelect
              v-model:value="cond.logic"
              size="tiny"
              class="col-span-2"
              :disabled="wIdx === 0"
              :options="[
                { label: '且', value: 'AND' },
                { label: '或', value: 'OR' }
              ]"
            />
            <NSelect v-model:value="cond.tableAlias" size="tiny" :options="mountedAliasOptions" class="col-span-3" />
            <NSelect
              v-model:value="cond.columnName"
              size="tiny"
              filterable
              tag
              :options="getColOptionsForAlias(cond.tableAlias)"
              placeholder="筛选字段"
              class="col-span-3"
            />
            <NSelect v-model:value="cond.operator" size="tiny" :options="whereOpOptions" class="col-span-2" />
            <NInput
              v-if="cond.operator !== 'IS NULL' && cond.operator !== 'IS NOT NULL'"
              v-model:value="cond.value"
              size="tiny"
              placeholder="条件值"
              class="col-span-1"
            />
            <span v-else class="col-span-1 text-center text-xs proc-ink-3">—</span>
            <div class="col-span-1 flex justify-end">
              <button
                type="button"
                class="proc-row-icon-btn is-danger !h-6 !w-6"
                aria-label="删除条件"
                @click="removeWhereCondition(wIdx)"
              >
                <icon-carbon-close class="text-14px" />
              </button>
            </div>
          </div>

          <div class="border-t border-[var(--proc-border)] pt-3">
            <div class="mb-1.5 text-xs font-semibold proc-ink-1">高级自定义筛选表达式（可选）</div>
            <NInput
              v-model:value="localBranch.whereClause"
              type="textarea"
              :rows="3"
              class="font-mono text-xs"
              placeholder="示例：t0.rzsj >= '2026-01-01 00:00:00' AND t0.zjhm IS NOT NULL（系统内置安全语法校验）"
            />
          </div>
        </div>

        <!-- Tab 3: 基础属性与增量水位 -->
        <div v-else class="proc-card p-4">
          <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-3.5">
            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <NFormItem label="分支名称">
                <NInput v-model:value="localBranch.branchName" placeholder="如：旅馆住宿分支" />
              </NFormItem>
              <NFormItem label="来源标识标签（自动回写来源系统字段，32 字节以内）">
                <NInput v-model:value="localBranch.sourceTagValue" placeholder="如：旅馆住宿 / dwd_zalg_zs" />
              </NFormItem>
              <NFormItem label="业务事件时间列（供行级去重按最新时间排序）">
                <NSelect
                  v-model:value="localBranch.eventTimeCol"
                  clearable
                  filterable
                  tag
                  :options="getColOptionsForAlias(localBranch.mainTableAlias || 't0')"
                  placeholder="如：rzsj / wfsj"
                />
              </NFormItem>
              <NFormItem label="分支独立增量水位列（增量追加模式生效）">
                <NSelect
                  v-model:value="localBranch.incrementalCol"
                  clearable
                  filterable
                  tag
                  :options="getColOptionsForAlias(localBranch.mainTableAlias || 't0')"
                  placeholder="如：xxrksj / rzsj"
                />
              </NFormItem>
            </div>
            <NFormItem label="分支说明">
              <NInput v-model:value="localBranch.remark" placeholder="备注该分支业务口径" />
            </NFormItem>
          </NForm>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" class="proc-tool-btn" @click="emit('update:show', false)">取消</button>
          <button type="button" class="proc-primary-btn" @click="handleSave">应用分支配置</button>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
