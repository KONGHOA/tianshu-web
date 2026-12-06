<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetFusionTableColumns, fetchSuggestFusionJoins } from '@/service/api/processing';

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

const activeTab = ref<'join' | 'where' | 'basic'>('join');
const localBranch = ref<Api.Processing.ProcFusionBranch | null>(null);
const tableColsCache = ref<Record<string, Api.Processing.FusionTableColumnsVo>>({});
const joinSuggestions = ref<Record<number, Api.Processing.FusionJoinSuggestItem[]>>({});
const loadingSuggest = ref<Record<number, boolean>>({});

const joinTypeOptions = [
  { label: 'LEFT JOIN (默认防丢数)', value: 'LEFT' },
  { label: 'INNER JOIN (严格交集)', value: 'INNER' },
  { label: 'RIGHT JOIN', value: 'RIGHT' },
  { label: 'FULL OUTER JOIN', value: 'FULL OUTER' }
];

const alignFuncOptions = [
  { label: '原值直连', value: 'NONE' },
  { label: '去空格 TRIM', value: 'TRIM' },
  { label: '大写+去空格 UPPER(TRIM)', value: 'UPPER_TRIM' },
  { label: '转大写 UPPER', value: 'UPPER' },
  { label: '转小写 LOWER', value: 'LOWER' }
];

const whereOpOptions = [
  { label: '=', value: '=' },
  { label: '<>', value: '<>' },
  { label: '>', value: '>' },
  { label: '>=', value: '>=' },
  { label: '<', value: '<' },
  { label: '<=', value: '<=' },
  { label: 'LIKE', value: 'LIKE' },
  { label: 'IN (逗号分隔)', value: 'IN' },
  { label: 'NOT IN', value: 'NOT IN' },
  { label: 'IS NULL', value: 'IS NULL' },
  { label: 'IS NOT NULL', value: 'IS NOT NULL' }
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
      label: `${j.alias} · ${j.tableName || '待选表'} (${j.joinType})`,
      value: j.alias,
      tableId: j.tableId
    });
  }
  return opts;
});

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
      // 若当前 ON 条件尚为空，自动一键填入 Top-1 高置信度推荐键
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
      window.$message?.warning(`关联表 ${j.tableName} (${j.alias}) 至少需要配置 1 条 ON 关联条件`);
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
  <NDrawer :show="show" :width="840" placement="right" @update:show="emit('update:show', $event)">
    <NDrawerContent
      v-if="localBranch"
      :title="`分支配置 · ${localBranch.branchName} (${localBranch.branchCode})`"
      closable
    >
      <NTabs v-model:value="activeTab" type="line" size="small" class="mb-3">
        <NTabPane name="join" :tab="`JOIN 关联表 (${localBranch.joinsJson.length})`" />
        <NTabPane name="where" :tab="`WHERE 过滤条件 (${localBranch.whereConditionsJson.length})`" />
        <NTabPane name="basic" tab="分支基础属性与水位" />
      </NTabs>

      <!-- Tab 1: JOIN 关联关系 -->
      <div v-if="activeTab === 'join'" class="space-y-3">
        <!-- 轻量关系拓扑条 -->
        <div
          class="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900"
        >
          <NTag size="small" type="primary" :bordered="false">
            主表 {{ localBranch.mainTableAlias || 't0' }}: {{ localBranch.mainTableName }}
          </NTag>
          <template v-for="j in localBranch.joinsJson" :key="j.alias">
            <span class="font-mono text-[11px] text-neutral-400">──{{ j.parentAlias }} {{ j.joinType }}→</span>
            <NTag size="small" type="info" :bordered="false">{{ j.alias }}: {{ j.tableName || '未选表' }}</NTag>
          </template>
          <NButton size="tiny" type="primary" dashed class="ml-auto" @click="addJoinTable">+ 挂载关联表 (JOIN)</NButton>
        </div>

        <NEmpty
          v-if="!localBranch.joinsJson.length"
          description="当前分支未挂载关联表（仅读取主表 t0）。点击上方「+ 挂载关联表」即可添加星型或雪花链式 JOIN。"
          class="py-8"
        />

        <NCard
          v-for="(join, jIdx) in localBranch.joinsJson"
          :key="join.alias"
          size="small"
          :bordered="true"
          class="rounded-lg"
        >
          <template #header>
            <div class="flex items-center gap-2 text-xs">
              <NTag size="small" type="info">{{ join.alias }}</NTag>
              <span class="font-medium">{{ join.tableName || '请选择关联物理表' }}</span>
            </div>
          </template>
          <template #header-extra>
            <NButton size="tiny" type="error" quaternary @click="removeJoinTable(jIdx)">移除此关联</NButton>
          </template>

          <div class="grid grid-cols-12 gap-2.5">
            <div class="col-span-3">
              <div class="mb-1 text-[11px] text-neutral-500">关联方式</div>
              <NSelect v-model:value="join.joinType" size="small" :options="joinTypeOptions" />
            </div>
            <div class="col-span-3">
              <div class="mb-1 text-[11px] text-neutral-500">上级锚点表（支持星型/链式）</div>
              <NSelect
                v-model:value="join.parentAlias"
                size="small"
                :options="getParentAliasOptionsForJoin(jIdx)"
                @update:value="triggerSuggestJoinKeys(jIdx)"
              />
            </div>
            <div class="col-span-6">
              <div class="mb-1 text-[11px] text-neutral-500">目标关联物理表</div>
              <NSelect
                :value="join.tableId ? String(join.tableId) : null"
                size="small"
                filterable
                :options="tableSelectOptions"
                placeholder="选择同库 Doris 维表/事实表或外部表"
                @update:value="val => handleSelectJoinTable(jIdx, String(val))"
              />
            </div>
          </div>

          <!-- DE 智能推荐 ON 条件胶囊 -->
          <div v-if="join.tableId" class="mt-3 rounded-md bg-emerald-50/70 px-2.5 py-2 text-xs dark:bg-emerald-950/20">
            <div class="mb-1.5 flex items-center justify-between">
              <span class="font-medium text-emerald-700 dark:text-emerald-300">
                ⚡ 基于标准数据元 (DE) 智能推荐关联键
              </span>
              <NButton size="tiny" quaternary :loading="loadingSuggest[jIdx]" @click="triggerSuggestJoinKeys(jIdx)">
                重新推荐
              </NButton>
            </div>
            <div v-if="joinSuggestions[jIdx]?.length" class="flex flex-wrap gap-1.5">
              <NButton
                v-for="(s, si) in joinSuggestions[jIdx]"
                :key="si"
                size="tiny"
                type="success"
                secondary
                @click="applySuggestion(jIdx, s)"
              >
                {{ s.leftAlias }}.{{ s.leftCol }} = {{ join.alias }}.{{ s.rightCol }}
                <span class="ml-1 opacity-75">({{ s.confidence }}% {{ s.matchedDeName || '同名' }})</span>
              </NButton>
            </div>
            <div v-else class="text-[11px] text-neutral-400">
              未检测到高置信度相同标准数据元，请在下方手动指定 ON 关联列
            </div>
          </div>

          <!-- ON 条件行列表 -->
          <div class="mt-3 space-y-2">
            <div class="flex items-center justify-between text-[11px] text-neutral-500">
              <span>ON 关联条件（支持多键联合关联与标准化对齐函数）</span>
              <NButton size="tiny" quaternary type="primary" @click="addOnCondition(jIdx)">+ 添加 ON 键</NButton>
            </div>
            <div v-for="(cond, cIdx) in join.onConditions" :key="cIdx" class="grid grid-cols-12 items-center gap-1.5">
              <NSelect
                v-model:value="cond.leftAlias"
                size="tiny"
                :options="getParentAliasOptionsForJoin(jIdx)"
                class="col-span-2"
              />
              <NSelect
                v-model:value="cond.leftCol"
                size="tiny"
                filterable
                tag
                :options="getColOptionsForAlias(cond.leftAlias)"
                placeholder="左表字段"
                class="col-span-3"
              />
              <NSelect v-model:value="cond.leftFunc" size="tiny" :options="alignFuncOptions" class="col-span-2" />
              <div class="col-span-1 text-center font-mono text-xs font-bold">=</div>
              <NSelect
                v-model:value="cond.rightCol"
                size="tiny"
                filterable
                tag
                :options="getColOptionsForAlias(join.alias)"
                placeholder="右表字段"
                class="col-span-2"
              />
              <NSelect v-model:value="cond.rightFunc" size="tiny" :options="alignFuncOptions" class="col-span-1" />
              <NButton
                size="tiny"
                type="error"
                quaternary
                class="col-span-1"
                :disabled="join.onConditions.length <= 1"
                @click="join.onConditions.splice(cIdx, 1)"
              >
                删
              </NButton>
            </div>
          </div>

          <!-- 二期：1:N 关联前去重防膨胀（Pre-Join Dedup） -->
          <div
            class="mt-3 rounded-md border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <span class="font-medium text-slate-700 dark:text-neutral-200">
                  🛡️ 1:N 关联前去重（防 JOIN 行数膨胀）
                </span>
                <NTag v-if="join.preDedupEnabled" size="tiny" type="success" :bordered="false">已启用</NTag>
              </div>
              <NSwitch
                :value="Boolean(join.preDedupEnabled)"
                size="small"
                @update:value="val => handleTogglePreDedup(join, Boolean(val))"
              />
            </div>
            <div v-if="join.preDedupEnabled" class="mt-2.5 grid grid-cols-12 gap-2">
              <div class="col-span-5">
                <div class="mb-1 text-[11px] text-neutral-500">去重分区键（右表 {{ join.alias }} 字段）</div>
                <NSelect
                  v-model:value="join.preDedupKeyCols"
                  size="tiny"
                  multiple
                  filterable
                  tag
                  :options="getColOptionsForAlias(join.alias)"
                  placeholder="默认取 ON 右表键"
                />
              </div>
              <div class="col-span-4">
                <div class="mb-1 text-[11px] text-neutral-500">保留排序列（右表更新时间/主键）</div>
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
              <div class="col-span-3">
                <div class="mb-1 text-[11px] text-neutral-500">保留方向</div>
                <NSelect
                  :value="join.preDedupOrderDir || 'DESC'"
                  size="tiny"
                  :options="[
                    { label: '最新优先 (DESC)', value: 'DESC' },
                    { label: '最早优先 (ASC)', value: 'ASC' }
                  ]"
                  @update:value="val => (join.preDedupOrderDir = val as 'DESC' | 'ASC')"
                />
              </div>
            </div>
          </div>
        </NCard>
      </div>

      <!-- Tab 2: WHERE 过滤条件 -->
      <div v-else-if="activeTab === 'where'" class="space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs text-neutral-500">
            按分支过滤废数据或限定业务子集（支持引用主表 t0 与任意关联表 t1..tk）
          </span>
          <NButton size="tiny" type="primary" secondary @click="addWhereCondition">+ 添加过滤条件</NButton>
        </div>

        <div
          v-for="(cond, wIdx) in localBranch.whereConditionsJson"
          :key="wIdx"
          class="grid grid-cols-12 items-center gap-1.5"
        >
          <NSelect
            v-model:value="cond.logic"
            size="tiny"
            class="col-span-2"
            :disabled="wIdx === 0"
            :options="[
              { label: 'AND', value: 'AND' },
              { label: 'OR', value: 'OR' }
            ]"
          />
          <NSelect v-model:value="cond.tableAlias" size="tiny" :options="mountedAliasOptions" class="col-span-3" />
          <NSelect
            v-model:value="cond.columnName"
            size="tiny"
            filterable
            tag
            :options="getColOptionsForAlias(cond.tableAlias)"
            placeholder="过滤字段"
            class="col-span-3"
          />
          <NSelect v-model:value="cond.operator" size="tiny" :options="whereOpOptions" class="col-span-2" />
          <NInput
            v-if="cond.operator !== 'IS NULL' && cond.operator !== 'IS NOT NULL'"
            v-model:value="cond.value"
            size="tiny"
            placeholder="值"
            class="col-span-1"
          />
          <span v-else class="col-span-1 text-center text-[11px] text-neutral-400">-</span>
          <NButton size="tiny" type="error" quaternary class="col-span-1" @click="removeWhereCondition(wIdx)">
            删
          </NButton>
        </div>

        <NDivider class="!my-3" />
        <div>
          <div class="mb-1 text-xs font-medium">高级 WHERE 条件表达式（可选）</div>
          <NInput
            v-model:value="localBranch.whereClause"
            type="textarea"
            :rows="3"
            class="font-mono text-xs"
            placeholder="示例：t0.rzsj >= '2026-01-01 00:00:00' AND t0.zjhm IS NOT NULL（系统内置 SQL 注入拦截校验）"
          />
        </div>
      </div>

      <!-- Tab 3: 基础属性与增量水位 -->
      <div v-else class="space-y-3">
        <NForm label-placement="top" size="small">
          <div class="grid grid-cols-2 gap-3">
            <NFormItem label="分支名称">
              <NInput v-model:value="localBranch.branchName" placeholder="如：旅馆住宿分支" />
            </NFormItem>
            <NFormItem label="来源标识标签（自动回写 sjlyxtfldm 溯源，≤32字节）">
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

      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="emit('update:show', false)">取消</NButton>
          <NButton size="small" type="primary" @click="handleSave">应用分支配置</NButton>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
