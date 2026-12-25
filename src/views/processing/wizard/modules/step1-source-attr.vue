<script setup lang="tsx">
import { computed, onMounted, ref, watch } from 'vue';
import type { DataTableColumns, SelectOption } from 'naive-ui';
import { fetchGetProcSourceTables } from '@/service/api/processing';
import {
  fetchGetAssetTagList,
  fetchGetDataCategoryTree,
  fetchGetSecurityLevelList
} from '@/service/api/governance/classification';
import { useDict } from '@/hooks/business/dict';

defineOptions({ name: 'ProcStep1SourceAttr' });

const task = defineModel<Api.Processing.ProcTask>('task', { required: true });
const emit = defineEmits<{
  (e: 'sourceSelected', source: Api.Processing.SelectableSourceTable): void;
}>();

const scope = ref<'INGESTED' | 'ALL'>('INGESTED');
const searchKeyword = ref('');
const loadingTables = ref(false);
const sourceTables = ref<Api.Processing.SelectableSourceTable[]>([]);
const catalogModalShow = ref(false);

// 表级标准字典与目录（严格对齐后端 sys_dict_type 真相源，防止非标英文脏值回写 meta_table）
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const { options: shareTypeOptions } = useDict('meta_share_type');
const { options: retentionOptions } = useDict('meta_retention_period');
const { options: updateCycleOptions } = useDict('meta_ga_update_cycle');

const categoryTree = ref<Api.GovernanceClassification.DataCategoryTreeNode[]>([]);
const securityLevels = ref<Api.GovernanceClassification.SecurityLevel[]>([]);
const assetTags = ref<Api.GovernanceClassification.AssetTag[]>([]);

const securityLevelOptions = computed(() =>
  securityLevels.value
    .filter(lv => lv.levelId != null)
    .map(lv => ({
      label: `${lv.levelCode} · ${lv.levelName}${lv.nationalTier ? ` (${lv.nationalTier})` : ''}`,
      value: lv.levelId as CommonType.IdType
    }))
);

const tagOptions = computed(() =>
  assetTags.value
    .filter(t => t.tagId != null)
    .map(t => ({
      label: t.tagName,
      value: t.tagId as CommonType.IdType
    }))
);

const defaultAcquireModes = [
  { label: '侦控', value: '01' },
  { label: '管控', value: '02' },
  { label: '管理', value: '03' },
  { label: '公开', value: '04' }
];
const defaultShareTypes = [
  { label: '无条件共享', value: 'UNCONDITIONAL' },
  { label: '有条件共享', value: 'CONDITIONAL' },
  { label: '不予共享', value: 'NO_SHARE' }
];
const defaultRetentions = [
  { label: '永久保存', value: 'PERMANENT' },
  { label: '保存 10 年', value: '10Y' },
  { label: '保存 5 年', value: '5Y' },
  { label: '保存 3 年', value: '3Y' },
  { label: '保存 1 年', value: '1Y' },
  { label: '保存 180 天', value: '180D' }
];
const defaultUpdateCycles = [
  { label: '实时更新', value: 'SS' },
  { label: '每分钟', value: 'F' },
  { label: '每小时', value: 'XS' },
  { label: '每日更新 (T+1)', value: 'T' },
  { label: '每周更新', value: 'Z' },
  { label: '每月更新', value: 'Y' },
  { label: '不定期更新', value: 'GXZQ_BDS' },
  { label: '不更新', value: 'BGX' }
];

const effAcquireModes = computed(() =>
  acquireModeOptions.value.length ? acquireModeOptions.value : defaultAcquireModes
);
const effShareTypes = computed(() => (shareTypeOptions.value.length ? shareTypeOptions.value : defaultShareTypes));
const effRetentions = computed(() => (retentionOptions.value.length ? retentionOptions.value : defaultRetentions));
const effUpdateCycles = computed(() =>
  updateCycleOptions.value.length ? updateCycleOptions.value : defaultUpdateCycles
);

const selectedTable = computed(
  () => sourceTables.value.find(t => String(t.tableId) === String(task.value.sourceTableId ?? '')) || null
);

const sourceSelectOptions = computed<SelectOption[]>(() => {
  const list: SelectOption[] = sourceTables.value.map(t => ({
    label: `${t.tableName}${t.displayName && t.displayName !== t.tableName ? ` · ${t.displayName}` : ''} (${t.dsName || ''}${t.dbName ? ` / ${t.dbName}` : ''})`,
    value: t.tableId,
    raw: t
  }));
  if (
    task.value.sourceTableId != null &&
    !list.some(opt => String(opt.value) === String(task.value.sourceTableId))
  ) {
    list.unshift({
      label: `${task.value.sourceTableName || task.value.sourceTableId} (${task.value.sourceDsName || ''}${task.value.sourceDbName ? ` / ${task.value.sourceDbName}` : ''})`,
      value: task.value.sourceTableId
    });
  }
  return list;
});

function renderSourceOptionLabel(option: SelectOption) {
  const row = option.raw as Api.Processing.SelectableSourceTable | undefined;
  if (!row) {
    return <span class="text-xs font-mono">{String(option.label ?? '')}</span>;
  }
  return (
    <div class="w-full flex items-center justify-between gap-3 py-0.5">
      <div class="min-w-0 flex items-center gap-2">
        <span class="text-xs text-slate-800 font-semibold font-mono dark:text-neutral-100">{row.tableName}</span>
        {row.displayName && row.displayName !== row.tableName && (
          <span class="truncate text-xs text-slate-500 dark:text-neutral-400">{row.displayName}</span>
        )}
      </div>
      <div class="flex shrink-0 items-center gap-2 text-[11px] text-slate-400 tabular-nums">
        <span>
          {row.dsName || '-'} / {row.dbName || '-'}
        </span>
        <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 font-mono dark:bg-neutral-800 dark:text-neutral-300">
          {row.columnCount} 列
        </span>
      </div>
    </div>
  );
}

const tableColumns = computed<DataTableColumns<Api.Processing.SelectableSourceTable>>(() => [
  {
    title: '源表名称 / 业务中文名',
    key: 'tableName',
    minWidth: 240,
    render: row => {
      const isSelected = String(row.tableId) === String(task.value.sourceTableId ?? '');
      return (
        <div class="flex flex-col gap-0.5 py-0.5">
          <div class="flex items-center gap-2">
            <span class="text-xs text-slate-800 font-semibold font-mono dark:text-neutral-100">{row.tableName}</span>
            {isSelected && (
              <span class="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] text-primary font-medium dark:bg-blue-950/60">
                <span class="h-1.5 w-1.5 rounded-full bg-primary" />
                当前已选
              </span>
            )}
          </div>
          <span class="truncate text-xs text-slate-500 dark:text-neutral-400">{row.displayName || '—'}</span>
        </div>
      );
    }
  },
  {
    title: '数据源 / 库名',
    key: 'dsName',
    width: 190,
    render: row => (
      <div class="text-xs">
        <div class="text-slate-700 dark:text-neutral-200">{row.dsName || '—'}</div>
        <div class="text-[11px] text-slate-400 font-mono">{row.dbName || '—'}</div>
      </div>
    )
  },
  {
    title: '接入来源 / 探查概览',
    key: 'sourceIntJobName',
    width: 230,
    render: row => (
      <div class="flex flex-col gap-0.5 text-xs">
        <span class="truncate text-slate-600 dark:text-neutral-300">{row.sourceIntJobName || '元数据目录登记'}</span>
        <span class="text-[11px] text-slate-400 tabular-nums">
          {row.columnCount} 列 · {Number(row.rowCount || 0).toLocaleString('zh-CN')} 行
          {row.lastProfileDate ? ` · 已探查 (${row.lastProfileDate})` : ' · 未探查'}
        </span>
      </div>
    )
  }
]);

async function loadSourceTables() {
  loadingTables.value = true;
  try {
    const res = await fetchGetProcSourceTables({
      scope: scope.value,
      keyword: searchKeyword.value.trim() || undefined
    });
    if (!res.error && res.data) {
      sourceTables.value = res.data;
      const missingSelectedInIngested =
        scope.value === 'INGESTED' &&
        !searchKeyword.value &&
        (res.data.length === 0 ||
          (task.value.sourceTableId != null &&
            !res.data.some(t => String(t.tableId) === String(task.value.sourceTableId))));
      if (missingSelectedInIngested) {
        scope.value = 'ALL';
        const allRes = await fetchGetProcSourceTables({ scope: 'ALL' });
        if (!allRes.error && allRes.data) sourceTables.value = allRes.data;
      }
    }
  } finally {
    loadingTables.value = false;
  }
}

async function loadGovOptions() {
  const [catRes, lvRes, tagRes] = await Promise.all([
    fetchGetDataCategoryTree(),
    fetchGetSecurityLevelList('1'),
    fetchGetAssetTagList()
  ]);
  if (!catRes.error && catRes.data) categoryTree.value = catRes.data;
  if (!lvRes.error && lvRes.data) securityLevels.value = lvRes.data;
  if (!tagRes.error && tagRes.data) assetTags.value = tagRes.data;
}

function handleSelectById(tableId: CommonType.IdType | null) {
  if (tableId == null) return;
  const row = sourceTables.value.find(t => String(t.tableId) === String(tableId));
  if (row) {
    handleSelectRow(row);
  }
}

function handleSelectRow(row: Api.Processing.SelectableSourceTable) {
  task.value.sourceTableId = row.tableId;
  task.value.sourceDsId = row.dsId;
  task.value.sourceDsName = row.dsName;
  task.value.sourceDbName = row.dbName;
  task.value.sourceTableName = row.tableName;
  task.value.sourceIntJobId = row.sourceIntJobId ?? null;
  task.value.sourceSystemCode = row.sourceSystemCode || `DS_${row.dsId}`;

  // 自动继承/回填表级标准属性（用户仍可人工修订）
  if (!task.value.taskName) {
    task.value.taskName = `${row.displayName || row.tableName}_标化加工`;
  }
  task.value.stdDisplayName = row.displayName || row.tableName;
  task.value.stdBusinessMeaning = row.businessMeaning || task.value.stdBusinessMeaning || '';
  task.value.stdOrgLayerCode = 'RESOURCE';
  if (row.acquireModeCode) task.value.stdAcquireModeCode = row.acquireModeCode;
  if (row.categoryId) task.value.stdCategoryId = row.categoryId;
  if (row.securityLevelId) task.value.stdSecurityLevelId = row.securityLevelId;
  if (row.nationalTier) task.value.stdNationalTier = row.nationalTier;
  if (row.recordSensitivityLevel) task.value.stdSensitivityLevel = row.recordSensitivityLevel;
  if (row.shareType) task.value.stdShareType = row.shareType;
  if (row.shareCondition) task.value.stdShareCondition = row.shareCondition;
  if (row.retentionPeriod) task.value.stdRetentionPeriod = row.retentionPeriod;
  if (row.updateCycleCode) task.value.stdUpdateCycleCode = row.updateCycleCode;
  if (row.usageRestriction) task.value.stdUsageRestriction = row.usageRestriction;

  // 目标标准表默认命名为 dwd_std_<源表名>
  if (!task.value.targetTableName) {
    const cleanName = row.tableName.replace(/^(ods_|raw_|src_)/i, '');
    task.value.targetTableName = `dwd_std_${cleanName}`;
  }

  catalogModalShow.value = false;
  emit('sourceSelected', row);
}

watch(
  () => task.value.stdSecurityLevelId,
  newId => {
    const hit = securityLevels.value.find(lv => String(lv.levelId) === String(newId ?? ''));
    if (hit) {
      task.value.stdNationalTier = hit.nationalTier || '';
      task.value.stdSensitivityLevel = hit.levelCode || '';
    }
  }
);

onMounted(() => {
  loadSourceTables();
  loadGovOptions();
});
</script>

<template>
  <div class="mx-auto max-w-[1120px] w-full flex flex-col gap-3.5">
    <!-- 区域 1：选择贴源数据表 -->
    <section
      class="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <div class="flex items-center gap-2">
          <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">贴源数据表</span>
          <span class="text-xs text-slate-400">选择待标准化的来源物理表</span>
        </div>
        <NRadioGroup v-model:value="scope" size="small" @update:value="loadSourceTables">
          <NRadioButton value="INGESTED">已接入贴源表</NRadioButton>
          <NRadioButton value="ALL">全部元数据表</NRadioButton>
        </NRadioGroup>
      </div>

      <div class="flex flex-col gap-3 p-4">
        <div class="flex flex-wrap items-center gap-2.5">
          <NSelect
            :value="task.sourceTableId ?? null"
            size="small"
            filterable
            :loading="loadingTables"
            :options="sourceSelectOptions"
            :render-label="renderSourceOptionLabel"
            placeholder="输入物理表名、业务中文名或数据源快速检索来源表"
            class="min-w-[280px] flex-1"
            @update:value="handleSelectById"
          />
          <NButton size="small" secondary @click="catalogModalShow = true">
            <template #icon>
              <icon-carbon-list />
            </template>
            浏览完整目录
          </NButton>
        </div>

        <!-- 已选源表信息概览条 -->
        <div
          v-if="selectedTable || task.sourceTableName"
          class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
        >
          <div class="min-w-0 flex flex-wrap items-center gap-2">
            <span
              class="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700 font-medium dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              已选源表
            </span>
            <span class="text-slate-900 font-semibold font-mono dark:text-neutral-100">
              {{
                selectedTable
                  ? `${selectedTable.dbName}.${selectedTable.tableName}`
                  : `${task.sourceDbName || ''}.${task.sourceTableName}`
              }}
            </span>
            <span
              v-if="selectedTable?.displayName && selectedTable.displayName !== selectedTable.tableName"
              class="text-slate-500 dark:text-neutral-400"
            >
              {{ selectedTable.displayName }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums dark:text-neutral-400">
            <span
              class="rounded bg-white px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200/80 dark:bg-neutral-800 dark:text-neutral-300 dark:ring-neutral-700"
            >
              {{ selectedTable?.dsName || task.sourceDsName || '数据源' }}
            </span>
            <span
              v-if="task.sourceSystemCode"
              class="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 font-mono ring-1 ring-blue-200/70 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-800/70"
            >
              来源系统：{{ task.sourceSystemCode }}
            </span>
            <template v-if="selectedTable">
              <span>{{ selectedTable.columnCount }} 列</span>
              <span class="text-slate-300 dark:text-neutral-700">·</span>
              <span>{{ Number(selectedTable.rowCount || 0).toLocaleString('zh-CN') }} 行</span>
              <span class="text-slate-300 dark:text-neutral-700">·</span>
              <span>{{ selectedTable.lastProfileDate ? `已探查 ${selectedTable.lastProfileDate}` : '未探查' }}</span>
              <template v-if="selectedTable.sourceIntJobName">
                <span class="text-slate-300 dark:text-neutral-700">·</span>
                <span class="text-slate-600 dark:text-neutral-300">{{ selectedTable.sourceIntJobName }}</span>
              </template>
            </template>
          </div>
        </div>
      </div>
    </section>

    <!-- 区域 2：表级标准化属性（扁平发丝线分组，避免多层嵌套卡片） -->
    <section
      class="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">表级标准化属性</span>
        <span class="text-xs text-slate-400">带 * 项同步回写目标表元数据与分类分级台账</span>
      </div>

      <NForm
        label-placement="top"
        size="small"
        :show-feedback="false"
        class="divide-y divide-slate-100 dark:divide-neutral-800/80"
      >
        <!-- 分组 1：基础定义 -->
        <div class="p-4">
          <div class="mb-3 text-xs text-slate-500 font-semibold tracking-wide dark:text-neutral-400">基础定义</div>
          <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <NFormItem label="数据处理任务名称" required>
              <NInput v-model:value="task.taskName" placeholder="如：涉案人员信息表标化加工" />
            </NFormItem>
            <NFormItem label="源业务系统编码（用于多系统同名不同义码值精准隔离）">
              <NInput
                v-model:value="task.sourceSystemCode"
                placeholder="自动溯源（如 SYS_ZA_LG 或 DS_101），可按需微调"
                class="font-mono"
              />
            </NFormItem>
            <NFormItem label="标准表业务中文名" required>
              <NInput v-model:value="task.stdDisplayName" placeholder="如：标准涉案人员基础信息表" />
            </NFormItem>
            <NFormItem label="业务含义与数据范围说明" class="md:col-span-2">
              <NInput
                v-model:value="task.stdBusinessMeaning"
                type="textarea"
                :rows="2"
                placeholder="简述该标准表的业务产生环节、主体粒度及用途范围"
              />
            </NFormItem>
          </div>
        </div>

        <!-- 分组 2：数据组织分类与业务目录 -->
        <div class="p-4">
          <div class="mb-3 text-xs text-slate-500 font-semibold tracking-wide dark:text-neutral-400">
            数据组织分类与业务目录
          </div>
          <div class="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            <NFormItem label="目标数据组织分类" required>
              <OrgCategorySelect
                v-model:value="task.stdOrgLayerCode"
                value-field="code"
                :clearable="false"
                placeholder="选择数据组织分类"
              />
            </NFormItem>
            <NFormItem label="业务资源分类目录" required>
              <NTreeSelect
                v-model:value="task.stdCategoryId"
                :options="categoryTree"
                key-field="categoryId"
                label-field="categoryName"
                children-field="children"
                clearable
                filterable
                placeholder="选择资源分类"
              />
            </NFormItem>
            <NFormItem label="资产治理标签">
              <NSelect
                v-model:value="task.stdTagIdsJson"
                multiple
                filterable
                clearable
                :options="tagOptions"
                placeholder="可多选治理标签"
              />
            </NFormItem>
          </div>
        </div>

        <!-- 分组 3：安全定级与共享 -->
        <div class="p-4">
          <div class="mb-3 text-xs text-slate-500 font-semibold tracking-wide dark:text-neutral-400">
            安全定级与共享合规
          </div>
          <div class="space-y-3.5">
            <div class="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              <NFormItem label="数据采集手段" required>
                <NSelect
                  v-model:value="task.stdAcquireModeCode"
                  :options="effAcquireModes"
                  placeholder="侦控 / 管控 / 管理 / 公开"
                />
              </NFormItem>
              <NFormItem label="安全敏感级别" required>
                <NSelect
                  v-model:value="task.stdSecurityLevelId"
                  :options="securityLevelOptions"
                  clearable
                  placeholder="选择 L1~L5 安全级别"
                />
              </NFormItem>
              <NFormItem label="共享开放类型" required>
                <NSelect v-model:value="task.stdShareType" :options="effShareTypes" placeholder="选择共享类型" />
              </NFormItem>
            </div>
            <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <NFormItem label="定级依据说明">
                <NInput v-model:value="task.stdGradingBasis" placeholder="如：含公民身份证号及电话，按敏感业务定级" />
              </NFormItem>
              <NFormItem v-if="task.stdShareType === 'CONDITIONAL'" label="有条件共享前提">
                <NInput v-model:value="task.stdShareCondition" placeholder="如：须经办案单位审批授权并脱敏展示" />
              </NFormItem>
              <NFormItem v-else label="使用限制说明">
                <NInput v-model:value="task.stdUsageRestriction" placeholder="如：仅限内网研判分析，禁止批量导出" />
              </NFormItem>
            </div>
          </div>
        </div>

        <!-- 分组 4：生命周期与伴生列 -->
        <div class="p-4">
          <div class="mb-3 text-xs text-slate-500 font-semibold tracking-wide dark:text-neutral-400">
            生命周期与伴生列
          </div>
          <div class="space-y-3.5">
            <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <NFormItem label="存储保存期限（联动建表动态分区回收）">
                <NSelect v-model:value="task.stdRetentionPeriod" :options="effRetentions" placeholder="选择保存期限" />
              </NFormItem>
              <NFormItem label="预期更新频率">
                <NSelect
                  v-model:value="task.stdUpdateCycleCode"
                  :options="effUpdateCycles"
                  placeholder="选择更新频率"
                />
              </NFormItem>
            </div>

            <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div
                class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/55 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/50"
              >
                <div class="min-w-0">
                  <div class="text-xs text-slate-800 font-medium dark:text-neutral-200">自动注入公共管理列</div>
                  <div class="mt-0.5 truncate text-[11px] text-slate-400 font-mono">
                    zjlid / sjlyxtfldm / cjd / xxrksj / sjmgjb / bz
                  </div>
                </div>
                <NSwitch v-model:value="task.includePublicCols" checked-value="1" unchecked-value="0" size="small" />
              </div>

              <div
                class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/55 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/50"
              >
                <div class="min-w-0">
                  <div class="text-xs text-slate-800 font-medium dark:text-neutral-200">清洗转码双轨伴生列 (_raw)</div>
                  <div class="mt-0.5 truncate text-[11px] text-slate-400">保留清洗前原值，便于质量溯源复核</div>
                </div>
                <NSwitch v-model:value="task.includeDualTrackCols" checked-value="1" unchecked-value="0" size="small" />
              </div>
            </div>
          </div>
        </div>
      </NForm>
    </section>

    <!-- 按需浏览目录弹窗 -->
    <NModal v-model:show="catalogModalShow" preset="card" title="选择来源数据表" class="max-w-[94vw] w-[860px]">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <NInput
            v-model:value="searchKeyword"
            size="small"
            clearable
            placeholder="搜索物理表名、中文名或备注"
            :style="{ width: '280px' }"
            @clear="loadSourceTables"
            @keyup.enter="loadSourceTables"
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-slate-400" />
            </template>
          </NInput>
          <NButton size="small" secondary @click="loadSourceTables">搜索</NButton>
        </div>
        <NRadioGroup v-model:value="scope" size="small" @update:value="loadSourceTables">
          <NRadioButton value="INGESTED">已接入贴源表</NRadioButton>
          <NRadioButton value="ALL">全部元数据表</NRadioButton>
        </NRadioGroup>
      </div>

      <NDataTable
        :loading="loadingTables"
        :columns="tableColumns"
        :data="sourceTables"
        :row-key="row => row.tableId"
        :bordered="false"
        size="small"
        :max-height="440"
        :row-props="
          row => ({
            style: 'cursor: pointer;',
            class: String(row.tableId) === String(task.sourceTableId ?? '') ? 'bg-primary/6' : '',
            onClick: () => handleSelectRow(row)
          })
        "
      />
    </NModal>
  </div>
</template>
