<script setup lang="tsx">
import { computed, onMounted, ref, watch } from 'vue';
import { NTag } from 'naive-ui';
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

// 公安表级标准字典与目录
const { options: orgLayerOptions } = useDict('meta_org_layer');
const { options: acquireModeOptions } = useDict('meta_acquire_mode');
const { options: shareTypeOptions } = useDict('proc_share_type');
const { options: retentionOptions } = useDict('proc_retention_period');
const { options: updateCycleOptions } = useDict('meta_update_cycle');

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

const defaultOrgLayers = [
  { label: '原始贴源层 (ODS)', value: 'ODS' },
  { label: '标准明细层 (DWD)', value: 'DWD' },
  { label: '主题汇总层 (DWS)', value: 'DWS' },
  { label: '专题应用层 (ADS)', value: 'ADS' }
];
const defaultAcquireModes = [
  { label: '侦控', value: 'ZHENKONG' },
  { label: '管控', value: 'GUANKONG' },
  { label: '管理', value: 'GUANLI' },
  { label: '公开', value: 'GONGKAI' }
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
  { label: '实时更新', value: 'REALTIME' },
  { label: '每小时', value: 'HOURLY' },
  { label: '每日更新 (T+1)', value: 'DAILY' },
  { label: '每周更新', value: 'WEEKLY' },
  { label: '每月更新', value: 'MONTHLY' }
];

const effOrgLayers = computed(() => (orgLayerOptions.value.length ? orgLayerOptions.value : defaultOrgLayers));
const effAcquireModes = computed(() => (acquireModeOptions.value.length ? acquireModeOptions.value : defaultAcquireModes));
const effShareTypes = computed(() => (shareTypeOptions.value.length ? shareTypeOptions.value : defaultShareTypes));
const effRetentions = computed(() => (retentionOptions.value.length ? retentionOptions.value : defaultRetentions));
const effUpdateCycles = computed(() => (updateCycleOptions.value.length ? updateCycleOptions.value : defaultUpdateCycles));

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
    return <span class="font-mono text-xs">{String(option.label ?? '')}</span>;
  }
  return (
    <div class="flex w-full items-center justify-between gap-3 py-0.5">
      <div class="flex min-w-0 items-center gap-2">
        <span class="font-mono text-xs font-semibold text-slate-800 dark:text-neutral-100">{row.tableName}</span>
        {row.displayName && row.displayName !== row.tableName && (
          <span class="truncate text-xs text-slate-500">{row.displayName}</span>
        )}
      </div>
      <div class="flex shrink-0 items-center gap-2 text-[11px] text-slate-400">
        <span>
          {row.dsName || '-'} / {row.dbName || '-'}
        </span>
        <NTag size="tiny" bordered={false} type="info">
          {row.columnCount} 列
        </NTag>
      </div>
    </div>
  );
}

const tableColumns = computed<DataTableColumns<Api.Processing.SelectableSourceTable>>(() => [
  {
    title: '源表名称 / 业务中文名',
    key: 'tableName',
    minWidth: 230,
    render: row => (
      <div class="flex flex-col">
        <div class="flex items-center gap-1.5">
          <span class="font-mono text-xs font-semibold text-neutral-800 dark:text-neutral-100">{row.tableName}</span>
          {String(row.tableId) === String(task.value.sourceTableId ?? '') && (
            <NTag size="tiny" type="primary" bordered={false}>
              已选中
            </NTag>
          )}
        </div>
        <span class="truncate text-xs text-neutral-500">{row.displayName || '-'}</span>
      </div>
    )
  },
  {
    title: '数据源 / 库名',
    key: 'dsName',
    width: 190,
    render: row => (
      <div class="text-xs">
        <div>{row.dsName || '-'}</div>
        <div class="text-[11px] text-neutral-400">{row.dbName || '-'}</div>
      </div>
    )
  },
  {
    title: '接入作业 / 探查',
    key: 'sourceIntJobName',
    width: 220,
    render: row => (
      <div class="flex flex-col gap-0.5 text-xs">
        <span class="truncate text-neutral-600 dark:text-neutral-300">{row.sourceIntJobName || '元数据目录登记'}</span>
        <span class="text-[11px] text-neutral-400">
          {row.columnCount} 列 · {Number(row.rowCount || 0).toLocaleString('zh-CN')} 行
          {row.lastProfileDate ? ` · 已探查(${row.lastProfileDate})` : ' · 未探查'}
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
      keyword: searchKeyword.value || undefined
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

  // 自动继承/回填表级标准属性（用户仍可人工修订）
  if (!task.value.taskName) {
    task.value.taskName = `${row.displayName || row.tableName}_标化加工`;
  }
  task.value.stdDisplayName = row.displayName || row.tableName;
  task.value.stdBusinessMeaning = row.businessMeaning || task.value.stdBusinessMeaning || '';
  task.value.stdOrgLayerCode = 'DWD';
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
  <div class="mx-auto flex w-full max-w-[1180px] flex-col gap-4">
    <!-- 顶部紧凑卡：选择贴源数据表（下拉检索 + 按需目录弹窗，告别左侧长列表占用） -->
    <NCard size="small" title="选择贴源数据表" :bordered="true" class="rounded-xl">
      <template #header-extra>
        <NRadioGroup v-model:value="scope" size="small" @update:value="loadSourceTables">
          <NRadioButton value="INGESTED">已接入贴源表</NRadioButton>
          <NRadioButton value="ALL">全部元数据表</NRadioButton>
        </NRadioGroup>
      </template>

      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <NSelect
            :value="task.sourceTableId ?? null"
            filterable
            :loading="loadingTables"
            :options="sourceSelectOptions"
            :render-label="renderSourceOptionLabel"
            placeholder="输入物理表名、业务中文名或数据源快速检索并选择来源表"
            class="min-w-[300px] flex-1"
            @update:value="handleSelectById"
          />
          <NButton secondary type="primary" @click="catalogModalShow = true">浏览完整表目录</NButton>
        </div>

        <!-- 已选源表信息概览条 -->
        <div
          v-if="selectedTable || task.sourceTableName"
          class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-xs dark:border-blue-900/40 dark:bg-blue-950/25"
        >
          <div class="flex flex-wrap items-center gap-2">
            <NTag size="small" type="primary" :bordered="false">已选来源表</NTag>
            <span class="font-mono font-semibold text-slate-800 dark:text-neutral-100">
              {{
                selectedTable
                  ? `${selectedTable.dbName}.${selectedTable.tableName}`
                  : `${task.sourceDbName || ''}.${task.sourceTableName}`
              }}
            </span>
            <span
              v-if="selectedTable?.displayName && selectedTable.displayName !== selectedTable.tableName"
              class="text-slate-500"
            >
              （{{ selectedTable.displayName }}）
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-neutral-400">
            <NTag size="tiny" :bordered="false">
              {{ selectedTable?.dsName || task.sourceDsName || '数据源' }}
            </NTag>
            <template v-if="selectedTable">
              <span>{{ selectedTable.columnCount }} 列</span>
              <span>·</span>
              <span>{{ Number(selectedTable.rowCount || 0).toLocaleString('zh-CN') }} 行</span>
              <span>·</span>
              <span>{{ selectedTable.lastProfileDate ? `已探查 (${selectedTable.lastProfileDate})` : '未探查' }}</span>
              <NTag v-if="selectedTable.sourceIntJobName" size="tiny" type="info" :bordered="false">
                {{ selectedTable.sourceIntJobName }}
              </NTag>
            </template>
          </div>
        </div>
      </div>
    </NCard>

    <!-- 主体卡：全宽分组登记表级标准化属性 -->
    <NCard size="small" title="填写表级标准化属性" :bordered="true" class="rounded-xl">
      <template #header-extra>
        <span class="text-xs text-slate-400">带 * 项将同步回写目标标准表元数据与分级分类台账</span>
      </template>

      <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-4">
        <!-- 分组一：基础标识与业务定义 -->
        <div
          class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-4 dark:border-neutral-800 dark:bg-neutral-900/40"
        >
          <div class="mb-3 text-xs font-semibold text-slate-700 dark:text-neutral-200">一、基础标识与业务定义</div>
          <div class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <NFormItem label="数据处理任务名称" required>
              <NInput v-model:value="task.taskName" placeholder="如：涉案人员信息表标化加工" />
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

        <!-- 分组二：数仓组织分层与资源分类 -->
        <div
          class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-4 dark:border-neutral-800 dark:bg-neutral-900/40"
        >
          <div class="mb-3 text-xs font-semibold text-slate-700 dark:text-neutral-200">二、数仓组织分层与资源分类</div>
          <div class="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            <NFormItem label="目标组织分层" required>
              <NSelect v-model:value="task.stdOrgLayerCode" :options="effOrgLayers" placeholder="选择分层" />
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

        <!-- 分组三：采集手段、安全定级与共享合规 -->
        <div
          class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-4 dark:border-neutral-800 dark:bg-neutral-900/40"
        >
          <div class="mb-3 text-xs font-semibold text-slate-700 dark:text-neutral-200">
            三、采集手段、安全定级与共享合规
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

        <!-- 分组四：存储周期与标准公共列自动注入 -->
        <div
          class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-4 dark:border-neutral-800 dark:bg-neutral-900/40"
        >
          <div class="mb-3 text-xs font-semibold text-slate-700 dark:text-neutral-200">
            四、存储周期与标准公共列自动注入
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
                class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/80"
              >
                <div>
                  <div class="text-xs font-medium text-slate-700 dark:text-neutral-200">
                    自动注入 6 大标准公共管理列
                  </div>
                  <div class="mt-0.5 font-mono text-[11px] text-slate-400">
                    zjlid、sjlyxtfldm、cjd、xxrksj、sjmgjb、bz
                  </div>
                </div>
                <NSwitch v-model:value="task.includePublicCols" checked-value="1" unchecked-value="0" size="small" />
              </div>
              <div
                class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/80"
              >
                <div>
                  <div class="text-xs font-medium text-slate-700 dark:text-neutral-200">
                    开启清洗转码双轨伴生列（_raw）
                  </div>
                  <div class="mt-0.5 text-[11px] text-slate-400">保留清洗前原值，便于全链路质量溯源复核</div>
                </div>
                <NSwitch v-model:value="task.includeDualTrackCols" checked-value="1" unchecked-value="0" size="small" />
              </div>
            </div>
          </div>
        </div>
      </NForm>
    </NCard>

    <!-- 按需浏览目录弹窗（不影响主界面清爽单栏展示） -->
    <NModal v-model:show="catalogModalShow" preset="card" title="浏览并选择来源数据表" class="w-[860px] max-w-[94vw]">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-1 gap-2">
          <NInput
            v-model:value="searchKeyword"
            size="small"
            clearable
            placeholder="输入物理表名、中文名或备注过滤"
            class="max-w-sm"
            @keyup.enter="loadSourceTables"
          />
          <NButton size="small" type="primary" secondary @click="loadSourceTables">搜索</NButton>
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
        size="small"
        :max-height="440"
        :row-props="
          row => ({
            style: 'cursor: pointer;',
            class: String(row.tableId) === String(task.sourceTableId ?? '') ? 'bg-primary/10' : '',
            onClick: () => handleSelectRow(row)
          })
        "
      />
    </NModal>
  </div>
</template>
