<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NButton, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchApplyNerSuggestions, fetchGetTableProfile, fetchTriggerTableProfile } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatCount } from '../utils';
import ColumnProfileDrawer from './column-profile-drawer.vue';

defineOptions({ name: 'TableProfileTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const { download } = useDownload();

const loading = ref(false);
const profiling = ref(false);
const applying = ref(false);
const overview = ref<Api.Metadata.TableProfileOverview | null>(null);

const profileMode = ref<Api.Metadata.ProfileMode>('DEEP');
const samplePolicy = ref<Api.Metadata.SamplePolicy>('AUTO_DYNAMIC');
const enableNer = ref(true);
const showPartitionFilter = ref(false);
const filterCol = ref<string | null>(null);
const filterOp = ref<Api.Metadata.FilterOperator>('EQ');
const filterVal = ref('');
const filterValEnd = ref('');

const drawerVisible = ref(false);
const activeCol = ref<Api.Metadata.ColumnProfile | null>(null);

const profileModeOptions = [
  { label: '深度探查（标量 + TopN + 直方图 + 210实体）', value: 'DEEP' },
  { label: '基础探查（Single-Pass 极速标量）', value: 'BASIC' }
];

const samplePolicyOptions = [
  { label: '智能动态采样（≤10万全量）', value: 'AUTO_DYNAMIC' },
  { label: '全量精确扫描', value: 'FULL' },
  { label: '固定抽样 10 万行', value: 'STATIC_ROWS' }
];

const operatorOptions = [
  { label: '等于 (=)', value: 'EQ' },
  { label: '大于等于 (>=)', value: 'GTE' },
  { label: '小于等于 (<=)', value: 'LTE' },
  { label: '区间 (BETWEEN)', value: 'BETWEEN' },
  { label: '模糊 (LIKE)', value: 'LIKE' },
  { label: '多值 (IN)', value: 'IN' }
];

const columnSelectOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: `${c.columnName} (${c.dataType})`,
    value: c.columnName
  }))
);

async function loadProfile() {
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetTableProfile(props.tableDetail.tableId);
    if (!error && data) {
      overview.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleRunProfile() {
  profiling.value = true;
  try {
    const partitionFilter: Api.Metadata.PartitionFilterParams | null =
      showPartitionFilter.value && filterCol.value && filterVal.value.trim()
        ? {
            columnName: filterCol.value,
            operator: filterOp.value,
            value: filterVal.value.trim(),
            valueEnd: filterOp.value === 'BETWEEN' ? filterValEnd.value.trim() : null
          }
        : null;

    const { data, error } = await fetchTriggerTableProfile({
      tableId: props.tableDetail.tableId,
      profileMode: profileMode.value,
      samplePolicy: samplePolicy.value,
      sampleRowsLimit: 100000,
      enableNer: enableNer.value,
      async: false,
      partitionFilter
    });
    if (!error && data) {
      if (data.status === 'SUCCESS') {
        window.$message?.success(
          `210 数据探查完成：扫描 ${formatCount(data.scannedRows)} 行，综合质量分 ${data.qualityScore}，识别 ${data.nerDetectedColumns} 列敏感实体`
        );
      } else {
        window.$message?.error(data.errorMessage || '数据探查执行失败');
      }
      await loadProfile();
      emit('updated');
    }
  } finally {
    profiling.value = false;
  }
}

async function handleApplySuggestions(columnIds?: CommonType.IdType[]) {
  applying.value = true;
  try {
    const { data, error } = await fetchApplyNerSuggestions(props.tableDetail.tableId, {
      columnIds,
      overwriteExisting: false
    });
    if (!error) {
      window.$message?.success(`已采纳 ${data ?? 0} 个字段的 GADSJ 231 敏感分类分级建议（已有人工标注未受影响）`);
      await loadProfile();
      emit('updated');
    }
  } finally {
    applying.value = false;
  }
}

async function handleExportExcel() {
  await download(
    `/metadata/profile/table/${props.tableDetail.tableId}/export`,
    {},
    `210探查报告_${props.tableDetail.tableName}.xlsx`
  );
}

function openColDrawer(col: Api.Metadata.ColumnProfile) {
  activeCol.value = col;
  drawerVisible.value = true;
}

const columns = computed<DataTableColumns<Api.Metadata.ColumnProfile>>(() => [
  { key: 'ordinalPosition', title: '#', width: 46, align: 'center' },
  {
    key: 'columnName',
    title: '字段名 / 类型',
    width: 175,
    fixed: 'left',
    render: row => (
      <div class="min-w-0">
        <div class="flex items-center gap-4px">
          <span class="truncate text-13px font-600 font-mono">{row.columnName}</span>
          {row.isPk === '1' && (
            <NTag size="tiny" bordered={false} type="warning">
              PK
            </NTag>
          )}
        </div>
        <div class="text-11px text-slate-400 font-mono">{row.rawDataType || row.dataType}</div>
      </div>
    )
  },
  {
    key: 'distributionBar',
    title: '有效 / 空串 / 空值占比',
    width: 185,
    render: row => {
      if (!row.dataDate) return <span class="text-12px text-slate-400">未探查</span>;
      const valid = Number(row.validRate ?? 0);
      const blank = Number(row.blankRate ?? 0);
      const nul = Number(row.nullRate ?? 0);
      return (
        <NTooltip trigger="hover">
          {{
            trigger: () => (
              <div class="flex flex-col gap-3px">
                <div class="h-8px w-full flex overflow-hidden rd-full bg-slate-100 dark:bg-white/10">
                  <div style={{ width: `${valid}%` }} class="bg-emerald-500" />
                  <div style={{ width: `${blank}%` }} class="bg-amber-400" />
                  <div style={{ width: `${nul}%` }} class="bg-rose-500" />
                </div>
                <div class="flex justify-between text-10px text-slate-400 tabular-nums">
                  <span>有效 {valid}%</span>
                  <span>空 {nul}%</span>
                </div>
              </div>
            ),
            default: () => `有效值: ${valid}% ｜ 空串: ${blank}% ｜ NULL: ${nul}%`
          }}
        </NTooltip>
      );
    }
  },
  {
    key: 'nullRate',
    title: '空值率 / 环比',
    width: 118,
    align: 'right',
    render: row => {
      if (!row.dataDate) return <span class="text-slate-400">-</span>;
      const delta = Number(row.nullRateDelta ?? 0);
      return (
        <div class="tabular-nums">
          <div class={['font-600', Number(row.nullRate ?? 0) >= 50 ? 'text-rose-500' : '']}>{row.nullRate ?? 0}%</div>
          {delta !== 0 && (
            <div class={['text-10px', delta > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400']}>
              {delta > 0 ? `↑+${delta}%` : `↓${delta}%`}
            </div>
          )}
        </div>
      );
    }
  },
  {
    key: 'distinctCount',
    title: '去重基数 / 唯一率',
    width: 126,
    align: 'right',
    render: row =>
      row.dataDate ? (
        <div class="tabular-nums">
          <div class="font-600">{formatCount(row.distinctCount)}</div>
          <div class="text-11px text-slate-400">{row.distinctRate ?? 0}%</div>
        </div>
      ) : (
        <span class="text-slate-400">-</span>
      )
  },
  {
    key: 'rangeStats',
    title: '极值 / 均值 / 长度',
    minWidth: 200,
    render: row => {
      if (!row.dataDate) return <span class="text-slate-400">-</span>;
      if (row.avgVal !== null && row.avgVal !== undefined) {
        return (
          <div class="text-11px tabular-nums">
            <div class="truncate">
              [{row.minVal} ~ {row.maxVal}]
            </div>
            <div class="text-slate-400">
              均值 {row.avgVal} · 零 {row.zeroCount ?? 0} · 负 {row.negativeCount ?? 0}
            </div>
          </div>
        );
      }
      if (row.maxLen !== null && row.maxLen !== undefined) {
        return (
          <div class="text-11px tabular-nums">
            <div>
              长度 {row.minLen ?? 0} ~ {row.maxLen} (均 {row.avgLen ?? 0})
            </div>
            <div class="truncate text-slate-400">{row.minVal ? `首值: ${row.minVal}` : ''}</div>
          </div>
        );
      }
      return (
        <div class="truncate text-11px text-slate-500">
          {row.minVal || row.maxVal ? `${row.minVal || '-'} ~ ${row.maxVal || '-'}` : '-'}
        </div>
      );
    }
  },
  {
    key: 'recognizedEntityType',
    title: '210 公安实体 & 231 建议',
    width: 205,
    render: row => {
      if (!row.recognizedEntityType) return <span class="text-12px text-slate-400">-</span>;
      return (
        <div class="flex flex-wrap items-center gap-4px">
          <DictTag size="small" value={row.recognizedEntityType} dictCode="meta_named_entity_type" />
          {row.hasPendingNerSuggestion && hasAuth('metadata:catalog:edit') && (
            <NButton
              size="tiny"
              type="warning"
              secondary
              loading={applying.value}
              onClick={() => handleApplySuggestions([row.columnId])}
            >
              采纳 231
            </NButton>
          )}
        </div>
      );
    }
  },
  {
    key: 'operate',
    title: '分布详情',
    width: 88,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NButton text size="tiny" type="primary" disabled={!row.dataDate} onClick={() => openColDrawer(row)}>
        分布图 →
      </NButton>
    )
  }
]);

watch(
  () => props.tableDetail?.tableId,
  () => {
    loadProfile();
  },
  { immediate: true }
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 顶部探查执行与分区裁剪控制卡 -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="flex-col-stretch gap-10px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <NSelect v-model:value="profileMode" size="small" :options="profileModeOptions" class="w-285px" />
          <NSelect v-model:value="samplePolicy" size="small" :options="samplePolicyOptions" class="w-195px" />
          <NCheckbox v-model:checked="enableNer">210 实体识别</NCheckbox>
          <NCheckbox v-model:checked="showPartitionFilter">分区裁剪</NCheckbox>
        </div>

        <div class="flex items-center gap-8px">
          <NButton
            v-if="hasAuth('metadata:profile:export') && overview?.hasProfile"
            size="small"
            secondary
            @click="handleExportExcel"
          >
            导出 210 报告 (.xlsx)
          </NButton>
          <NButton
            v-if="hasAuth('metadata:profile:execute')"
            size="small"
            type="primary"
            :loading="profiling"
            @click="handleRunProfile"
          >
            立即执行 210 探查
          </NButton>
        </div>
      </div>

      <!-- 结构化防注入分区过滤条 -->
      <div
        v-if="showPartitionFilter"
        class="flex flex-wrap items-center gap-8px rd-8px border border-slate-200/80 bg-slate-50/70 p-10px dark:border-white/10 dark:bg-white/4"
      >
        <span class="text-12px text-slate-500 font-600">结构化安全过滤：</span>
        <NSelect
          v-model:value="filterCol"
          size="small"
          clearable
          filterable
          :options="columnSelectOptions"
          placeholder="选择过滤列（白名单）"
          class="w-200px"
        />
        <NSelect v-model:value="filterOp" size="small" :options="operatorOptions" class="w-135px" />
        <NInput v-model:value="filterVal" size="small" placeholder="条件值（参数化绑定）" class="w-170px" />
        <NInput
          v-if="filterOp === 'BETWEEN'"
          v-model:value="filterValEnd"
          size="small"
          placeholder="区间结束值"
          class="w-150px"
        />
      </div>
    </NCard>

    <NSpin :show="loading || profiling">
      <!-- 未探查空态 -->
      <NCard v-if="!loading && (!overview || !overview.hasProfile)" size="small" :bordered="false" class="card-wrapper">
        <NEmpty
          description="该表尚未执行 GADSJ 210 数据探查，点击上方「立即执行 210 探查」生成完整画像"
          class="py-48px"
        >
          <template #extra>
            <NButton
              v-if="hasAuth('metadata:profile:execute')"
              size="small"
              type="primary"
              :loading="profiling"
              @click="handleRunProfile"
            >
              立即执行首次 210 探查
            </NButton>
          </template>
        </NEmpty>
      </NCard>

      <div v-else-if="overview" class="flex-col-stretch gap-12px">
        <!-- 4 项质量与实体 KPI 卡片 -->
        <NGrid :cols="4" :x-gap="12" :y-gap="10" responsive="screen" item-responsive>
          <NGridItem span="4 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper">
              <div class="text-12px text-slate-500 dark:text-slate-400">综合质量健康分 (GA 232)</div>
              <div class="mt-6px flex items-center justify-between gap-10px">
                <span class="text-24px text-primary font-700 tabular-nums">{{ overview.qualityScore }}</span>
                <div class="flex-1">
                  <NProgress
                    type="line"
                    :percentage="Number(overview.qualityScore || 0)"
                    :show-indicator="false"
                    :status="
                      Number(overview.qualityScore || 0) >= 85
                        ? 'success'
                        : Number(overview.qualityScore || 0) >= 60
                          ? 'warning'
                          : 'error'
                    "
                  />
                </div>
              </div>
            </NCard>
          </NGridItem>
          <NGridItem span="4 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper">
              <div class="text-12px text-slate-500 dark:text-slate-400">232 三类质量指标</div>
              <div class="mt-8px flex items-center justify-between text-12px tabular-nums">
                <span>
                  完整
                  <strong>{{ overview.completenessScore }}%</strong>
                </span>
                <span>
                  规范
                  <strong>{{ overview.validityScore }}%</strong>
                </span>
                <span>
                  唯一
                  <strong>{{ overview.uniquenessScore }}%</strong>
                </span>
              </div>
            </NCard>
          </NGridItem>
          <NGridItem span="4 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper">
              <div class="text-12px text-slate-500 dark:text-slate-400">探查采样规模</div>
              <div class="mt-6px flex items-baseline justify-between">
                <span class="text-22px font-700 tabular-nums">{{ formatCount(overview.sampleRows) }}</span>
                <span class="text-11px text-slate-400">
                  采样率 {{ overview.sampleRate }}% · {{ overview.latestDataDate }}
                </span>
              </div>
            </NCard>
          </NGridItem>
          <NGridItem span="4 m:2 l:1">
            <NCard size="small" :bordered="false" class="card-wrapper">
              <div class="text-12px text-slate-500 dark:text-slate-400">210 公安命名实体识别</div>
              <div class="mt-6px flex items-center justify-between gap-6px">
                <span class="text-22px text-amber-600 font-700 tabular-nums dark:text-amber-400">
                  {{ overview.nerDetectedCount }} 列
                </span>
                <NButton
                  v-if="overview.pendingSuggestionCount > 0 && hasAuth('metadata:catalog:edit')"
                  size="tiny"
                  type="warning"
                  :loading="applying"
                  @click="handleApplySuggestions()"
                >
                  一键采纳 {{ overview.pendingSuggestionCount }} 项 231 建议
                </NButton>
                <NTag v-else size="tiny" :bordered="false" type="success">231 已对齐</NTag>
              </div>
            </NCard>
          </NGridItem>
        </NGrid>

        <!-- 列级全量探查指标表 -->
        <NCard size="small" :bordered="false" title="列级探查指标与 210 实体识别明细" class="card-wrapper">
          <NDataTable
            size="small"
            :columns="columns"
            :data="overview.columns"
            :row-key="r => r.columnId"
            :scroll-x="1180"
          />
        </NCard>
      </div>
    </NSpin>

    <ColumnProfileDrawer v-model:visible="drawerVisible" :column="activeCol" />
  </div>
</template>
