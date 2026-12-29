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
import { useThemeStore } from '@/store/modules/theme';
import {
  createProcTableThemeOverrides,
  formatAcquireMode,
  formatRetentionPeriod,
  formatShareType,
  formatUpdateCycle
} from '../../utils/proc-copy';

defineOptions({ name: 'ProcStep1SourceAttr' });

const task = defineModel<Api.Processing.ProcTask>('task', { required: true });
const emit = defineEmits<{
  (e: 'sourceSelected', source: Api.Processing.SelectableSourceTable): void;
}>();

const themeStore = useThemeStore();
const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

const scope = ref<'INGESTED' | 'ALL'>('INGESTED');
const searchKeyword = ref('');
const loadingTables = ref(false);
const sourceTables = ref<Api.Processing.SelectableSourceTable[]>([]);
const catalogModalShow = ref(false);

// 渐进披露开关：合规属性默认折叠，若缺失采集手段或安全定级则自动展开提醒
const complianceExpanded = ref(false);
const advancedExpanded = ref(false);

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
  { label: '侦控采集', value: '01' },
  { label: '管控采集', value: '02' },
  { label: '管理采集', value: '03' },
  { label: '公开采集', value: '04' }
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
  { label: '每日更新', value: 'T' },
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

const missingComplianceCount = computed(() => {
  let count = 0;
  if (!task.value.stdAcquireModeCode) count += 1;
  if (!task.value.stdSecurityLevelId && !task.value.stdSensitivityLevel) count += 1;
  if (!task.value.stdShareType) count += 1;
  return count;
});

const complianceSummaryText = computed(() => {
  const acquire = formatAcquireMode(task.value.stdAcquireModeCode, effAcquireModes.value);
  const levelHit = securityLevels.value.find(lv => String(lv.levelId) === String(task.value.stdSecurityLevelId ?? ''));
  const levelLabel = levelHit
    ? `${levelHit.levelCode} ${levelHit.levelName}`
    : task.value.stdSensitivityLevel || '待定级';
  const share = formatShareType(task.value.stdShareType);
  const retention = formatRetentionPeriod(task.value.stdRetentionPeriod, effRetentions.value);
  const cycle = formatUpdateCycle(task.value.stdUpdateCycleCode, effUpdateCycles.value);
  return `${acquire} · ${levelLabel} · ${share} · ${retention} · ${cycle}`;
});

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
        <span class="text-xs font-semibold font-mono proc-ink-1">{row.tableName}</span>
        {row.displayName && row.displayName !== row.tableName && (
          <span class="truncate text-xs proc-ink-2">{row.displayName}</span>
        )}
      </div>
      <div class="flex shrink-0 items-center gap-2 text-[11.5px] proc-ink-3 proc-tabular">
        <span>
          {row.dsName || '-'} / {row.dbName || '-'}
        </span>
        <span class="proc-pill proc-pill-neutral !px-1.5 !py-0 !text-[10.5px] font-mono">{row.columnCount} 列</span>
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
            <span class="text-xs font-semibold font-mono proc-ink-1">{row.tableName}</span>
            {isSelected && <span class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[10.5px]">当前已选</span>}
          </div>
          <span class="truncate text-xs proc-ink-2">{row.displayName || '—'}</span>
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
        <div class="proc-ink-1">{row.dsName || '—'}</div>
        <div class="text-[11.5px] font-mono proc-ink-3">{row.dbName || '—'}</div>
      </div>
    )
  },
  {
    title: '接入来源 / 探查概览',
    key: 'sourceIntJobName',
    width: 230,
    render: row => (
      <div class="flex flex-col gap-0.5 text-xs">
        <span class="truncate proc-ink-2">{row.sourceIntJobName || '元数据目录登记'}</span>
        <span class="text-[11.5px] proc-ink-3 proc-tabular">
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

  if (!task.value.taskName) {
    task.value.taskName = `${row.displayName || row.tableName}_数据标准化`;
  }
  task.value.stdDisplayName = row.displayName || row.tableName;
  task.value.stdBusinessMeaning = row.businessMeaning || task.value.stdBusinessMeaning || '';
  const inheritedLayer = (row as Record<string, any>).orgLayerCode;
  task.value.stdOrgLayerCode = inheritedLayer || task.value.stdOrgLayerCode || 'RESOURCE';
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

  if (!task.value.targetTableName) {
    const cleanName = row.tableName.replace(/^(ods_|raw_|src_)/i, '');
    task.value.targetTableName = `dwd_std_${cleanName}`;
  }

  // 若选表后合规必填属性仍有缺失，温和展开合规折叠区提示补齐
  if (missingComplianceCount.value > 0) {
    complianceExpanded.value = true;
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
  <div class="mx-auto flex max-w-[1180px] flex-col gap-4">
    <!-- 统一浮空单画布：纵向清晰三节流（源头表选择 → 目标标准表基础信息 → 合规与公共数据项） -->
    <div class="proc-elevated-sheet divide-y divide-[var(--proc-border)] overflow-hidden">
      <!-- 区块 1：来源数据表 -->
      <section class="p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-baseline gap-2.5">
            <h2 class="proc-section-title">来源数据表</h2>
            <span class="text-xs proc-ink-3">选择待标准化的物理表，系统将自动继承目录分类与安全属性</span>
          </div>
          <div class="flex items-center gap-2">
            <div class="proc-segmented !h-7">
              <button
                type="button"
                class="proc-seg-btn !h-6 !text-xs"
                :class="{ 'is-selected': scope === 'INGESTED' }"
                @click="
                  scope = 'INGESTED';
                  loadSourceTables();
                "
              >
                已接入来源表
              </button>
              <button
                type="button"
                class="proc-seg-btn !h-6 !text-xs"
                :class="{ 'is-selected': scope === 'ALL' }"
                @click="
                  scope = 'ALL';
                  loadSourceTables();
                "
              >
                全部元数据表
              </button>
            </div>
            <button type="button" class="proc-ghost-btn !h-7 !text-xs" @click="catalogModalShow = true">
              <icon-carbon-list class="text-14px" />
              <span>浏览全部目录</span>
            </button>
          </div>
        </div>

        <NSelect
          :value="task.sourceTableId ?? null"
          size="medium"
          filterable
          :loading="loadingTables"
          :options="sourceSelectOptions"
          :render-label="renderSourceOptionLabel"
          placeholder="输入物理表名、业务中文名或数据源检索..."
          @update:value="handleSelectById"
        />

        <!-- 横向精简源表画像条（零冗余灰框墙） -->
        <div
          v-if="selectedTable || task.sourceTableName"
          class="proc-recessed mt-3.5 grid grid-cols-2 gap-4 px-4 py-3 text-xs lg:grid-cols-4"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 text-[11px] proc-ink-3">
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span>{{ selectedTable?.dsName || task.sourceDsName || '来源数据源' }}</span>
            </div>
            <div
              class="mt-1 truncate font-mono text-[13px] font-semibold proc-ink-1"
              :title="
                selectedTable
                  ? `${selectedTable.dbName}.${selectedTable.tableName}`
                  : `${task.sourceDbName || ''}.${task.sourceTableName}`
              "
            >
              {{
                selectedTable
                  ? `${selectedTable.dbName}.${selectedTable.tableName}`
                  : `${task.sourceDbName || ''}.${task.sourceTableName}`
              }}
            </div>
            <div
              v-if="selectedTable?.displayName && selectedTable.displayName !== selectedTable.tableName"
              class="mt-0.5 truncate text-[11.5px] proc-ink-2"
            >
              {{ selectedTable.displayName }}
            </div>
          </div>

          <div class="proc-tabular">
            <div class="text-[11px] proc-ink-3">字段 / 数据规模</div>
            <div class="mt-1 font-mono text-[13px] font-semibold proc-ink-1">
              {{ selectedTable ? `${selectedTable.columnCount} 列` : '—' }}
              <span class="mx-1 font-normal proc-ink-3">·</span>
              {{ selectedTable ? `${Number(selectedTable.rowCount || 0).toLocaleString('zh-CN')} 行` : '—' }}
            </div>
          </div>

          <div>
            <div class="text-[11px] proc-ink-3">最近质量探查</div>
            <div class="mt-1 font-medium proc-ink-1">
              {{ selectedTable?.lastProfileDate || '待在下一步探查' }}
            </div>
          </div>

          <div class="min-w-0">
            <div class="text-[11px] proc-ink-3">来源系统 / 接入链路</div>
            <div class="mt-1 flex items-center gap-1.5">
              <span
                v-if="task.sourceSystemCode"
                class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[11px] font-mono"
              >
                {{ task.sourceSystemCode }}
              </span>
              <span class="truncate proc-ink-2">
                {{ selectedTable?.sourceIntJobName || '元数据目录登记' }}
              </span>
            </div>
          </div>
        </div>

        <div v-else class="proc-recessed mt-3.5 flex items-center justify-center gap-2 px-4 py-6 text-xs proc-ink-3">
          <icon-carbon-data-table class="text-16px" />
          <span>请选择一张来源物理表以自动继承业务中文名、分类目录与安全定级</span>
        </div>
      </section>

      <!-- 区块 2：目标标准表基础信息 -->
      <section class="p-5">
        <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div class="flex flex-wrap items-baseline gap-2.5">
            <h2 class="proc-section-title">目标标准表基础信息</h2>
            <span class="text-xs text-emerald-700 dark:text-emerald-400">（修改目录与治理属性不会触发物理重建表）</span>
          </div>
        </div>

        <NForm label-placement="top" size="small" :show-feedback="false">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <NFormItem label="数据处理任务名称" required>
              <NInput v-model:value="task.taskName" placeholder="如：治安人口信息数据标准化" />
            </NFormItem>
            <NFormItem label="标准表业务中文名" required>
              <NInput v-model:value="task.stdDisplayName" placeholder="如：标准实有人口基础信息表" />
            </NFormItem>
            <NFormItem label="目标数据组织分类">
              <OrgCategorySelect
                v-model:value="task.stdOrgLayerCode"
                value-field="code"
                :clearable="false"
                placeholder="选择数据组织分类"
              />
            </NFormItem>
            <NFormItem label="业务资源分类目录">
              <NTreeSelect
                v-model:value="task.stdCategoryId"
                :options="categoryTree"
                key-field="categoryId"
                label-field="categoryName"
                children-field="children"
                clearable
                filterable
                placeholder="选择业务资源分类目录"
              />
            </NFormItem>
          </div>
        </NForm>
      </section>

      <!-- 区块 3：合规治理与公共数据项（渐进披露折叠区，默认清净、一键展开） -->
      <section class="p-5">
        <div class="mb-3.5 flex flex-wrap items-baseline gap-2.5">
          <h2 class="proc-section-title">合规治理与公共数据项</h2>
          <span class="text-xs proc-ink-3">已默认继承安全定级与标准公共数据项规则，按需展开修订</span>
        </div>

        <NForm label-placement="top" size="small" :show-feedback="false" class="flex flex-col gap-3">
          <div class="proc-disclosure">
            <button
              type="button"
              class="proc-disclosure-trigger"
              :aria-expanded="complianceExpanded"
              @click="complianceExpanded = !complianceExpanded"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="text-[13px] font-semibold proc-ink-1">合规、定级与共享属性</span>
                  <span v-if="missingComplianceCount > 0" class="proc-pill proc-pill-warn !px-1.5 !py-0 !text-[11px]">
                    建议完善 {{ missingComplianceCount }} 项
                  </span>
                  <span v-else class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[11px]">已自动继承</span>
                </div>
                <div class="mt-0.5 truncate text-xs proc-ink-3">{{ complianceSummaryText }}</div>
              </div>
              <icon-carbon-chevron-down
                class="shrink-0 text-15px proc-ink-2 transition-transform"
                :class="{ 'rotate-180': complianceExpanded }"
              />
            </button>

            <div
              v-if="complianceExpanded"
              class="flex flex-col gap-3.5 border-t border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-4"
            >
              <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <NFormItem label="数据获取方式">
                  <NSelect
                    v-model:value="task.stdAcquireModeCode"
                    :options="effAcquireModes"
                    placeholder="选择获取方式"
                  />
                </NFormItem>
                <NFormItem label="安全敏感级别">
                  <NSelect
                    v-model:value="task.stdSecurityLevelId"
                    :options="securityLevelOptions"
                    clearable
                    placeholder="选择安全级别"
                  />
                </NFormItem>
                <NFormItem label="共享开放类型">
                  <NSelect v-model:value="task.stdShareType" :options="effShareTypes" placeholder="选择共享类型" />
                </NFormItem>
              </div>

              <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <NFormItem label="存储周期">
                  <NSelect
                    v-model:value="task.stdRetentionPeriod"
                    :options="effRetentions"
                    placeholder="选择存储周期"
                  />
                </NFormItem>
                <NFormItem label="更新周期">
                  <NSelect
                    v-model:value="task.stdUpdateCycleCode"
                    :options="effUpdateCycles"
                    placeholder="选择更新周期"
                  />
                </NFormItem>
                <NFormItem label="资产治理标签">
                  <NSelect
                    v-model:value="task.stdTagIdsJson"
                    multiple
                    filterable
                    clearable
                    :options="tagOptions"
                    placeholder="可多选标签"
                  />
                </NFormItem>
              </div>

              <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <NFormItem label="定级依据说明">
                  <NInput v-model:value="task.stdGradingBasis" placeholder="如：含个人身份信息，按内部敏感业务定级" />
                </NFormItem>
                <NFormItem v-if="task.stdShareType === 'CONDITIONAL'" label="有条件共享前提">
                  <NInput v-model:value="task.stdShareCondition" placeholder="如：须经办案单位审批授权并脱敏展示" />
                </NFormItem>
                <NFormItem v-else label="使用限制说明">
                  <NInput v-model:value="task.stdUsageRestriction" placeholder="如：仅限内网研判分析，禁止批量导出" />
                </NFormItem>
              </div>

              <NFormItem label="业务含义与数据范围说明">
                <NInput
                  v-model:value="task.stdBusinessMeaning"
                  type="textarea"
                  :rows="2"
                  placeholder="简述该标准表的业务产生环节、主体粒度及用途范围"
                />
              </NFormItem>
            </div>
          </div>

          <div class="proc-disclosure">
            <button
              type="button"
              class="proc-disclosure-trigger"
              :aria-expanded="advancedExpanded"
              @click="advancedExpanded = !advancedExpanded"
            >
              <div class="min-w-0 flex-1">
                <div class="text-[13px] font-semibold proc-ink-1">高级与公共数据项设置</div>
                <div class="mt-0.5 truncate text-xs proc-ink-3">
                  来源系统 {{ task.sourceSystemCode || '自动识别' }} · 公共数据项
                  {{ task.includePublicCols === '1' ? '已开启' : '已关闭' }} · 原始数据项留存
                  {{ task.includeDualTrackCols === '1' ? '已开启' : '已关闭' }}
                </div>
              </div>
              <icon-carbon-chevron-down
                class="shrink-0 text-15px proc-ink-2 transition-transform"
                :class="{ 'rotate-180': advancedExpanded }"
              />
            </button>

            <div
              v-if="advancedExpanded"
              class="flex flex-col gap-3.5 border-t border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-4"
            >
              <NFormItem label="源业务系统编码（多系统同名不同义码值精准隔离）">
                <NInput
                  v-model:value="task.sourceSystemCode"
                  placeholder="系统自动溯源，可按需微调"
                  class="font-mono"
                />
              </NFormItem>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div class="proc-recessed flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div class="min-w-0">
                    <div class="text-xs font-semibold proc-ink-1">自动补充 6 项公共数据项</div>
                    <div class="mt-0.5 text-[11.5px] proc-ink-3">
                      主记录标识、来源系统、采集地、入库时间、敏感级别、备注
                    </div>
                  </div>
                  <NSwitch v-model:value="task.includePublicCols" checked-value="1" unchecked-value="0" size="small" />
                </div>

                <div class="proc-recessed flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div class="min-w-0">
                    <div class="text-xs font-semibold proc-ink-1">保留原始数据项</div>
                    <div class="mt-0.5 text-[11.5px] proc-ink-3">保留清洗转码前的原始值，便于质量溯源与审计复核</div>
                  </div>
                  <NSwitch
                    v-model:value="task.includeDualTrackCols"
                    checked-value="1"
                    unchecked-value="0"
                    size="small"
                  />
                </div>
              </div>
            </div>
          </div>
        </NForm>
      </section>
    </div>

    <!-- 按需浏览目录弹窗 -->
    <NModal v-model:show="catalogModalShow" preset="card" title="选择来源数据表" class="max-w-[94vw] w-[860px]">
      <div class="proc-studio-scope" :class="{ 'is-dark': themeStore.darkMode }">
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
                <icon-carbon-search class="text-14px proc-ink-3" />
              </template>
            </NInput>
            <button type="button" class="proc-tool-btn !h-7" @click="loadSourceTables">搜索</button>
          </div>

          <div class="proc-segmented">
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': scope === 'INGESTED' }"
              @click="
                scope = 'INGESTED';
                loadSourceTables();
              "
            >
              已接入来源表
            </button>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': scope === 'ALL' }"
              @click="
                scope = 'ALL';
                loadSourceTables();
              "
            >
              全部元数据表
            </button>
          </div>
        </div>

        <NDataTable
          :loading="loadingTables"
          :columns="tableColumns"
          :data="sourceTables"
          :row-key="row => row.tableId"
          :bordered="false"
          :theme-overrides="tableThemeOverrides"
          size="small"
          :max-height="440"
          :row-props="
            row => ({
              style: 'cursor: pointer;',
              onClick: () => handleSelectRow(row)
            })
          "
        />
      </div>
    </NModal>
  </div>
</template>
