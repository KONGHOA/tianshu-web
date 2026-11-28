<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchAdoptTableSourceComment,
  fetchGetTableVolume,
  fetchUpdateTableGovernance
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatBytes, formatBytesDelta, formatCount, formatDelta } from '../utils';

defineOptions({ name: 'TableOverviewTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const themeStore = useThemeStore();

const sensitivityOptions = [
  { label: '01 - 公开级', value: '01' },
  { label: '10 - 内部级', value: '10' },
  { label: '30 - 普通级', value: '30' },
  { label: '50 - 敏感级', value: '50' },
  { label: '70 - 高敏感级', value: '70' },
  { label: '90 - 核心绝密级', value: '90' }
];

const saving = ref(false);
const adopting = ref(false);
const volLoading = ref(false);
const days = ref(30);
const tableVolume = ref<Api.Metadata.TableVolumeTrend | null>(null);

const form = ref<Api.Metadata.TableGovernanceOperateParams>({
  displayName: '',
  businessComment: '',
  businessDomain: '',
  recordSensitivityLevel: '',
  acquireModeCode: '',
  catalogResourceCode: ''
});

function syncFormFromDetail(detail: Api.Metadata.MetaTableDetail) {
  form.value = {
    displayName: detail.displayName || '',
    businessComment: detail.businessComment || '',
    businessDomain: detail.businessDomain || '',
    recordSensitivityLevel: detail.recordSensitivityLevel || '',
    acquireModeCode: detail.acquireModeCode || '',
    catalogResourceCode: detail.catalogResourceCode || ''
  };
}

interface TooltipItem {
  axisValue?: string;
  marker?: string;
  seriesName?: string;
  value?: number | { value?: number };
}

function buildChartOption(): ECOption {
  const isDark = themeStore.darkMode;
  const series = tableVolume.value?.dailySeries || [];
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  const totalColor = isDark ? '#60a5fa' : '#0E42D2';
  const deltaColor = '#f97316';

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line' },
      formatter: (params: unknown) => {
        const items = (Array.isArray(params) ? params : [params]) as TooltipItem[];
        const lines = items.map(item => {
          const rawVal = typeof item.value === 'object' && item.value !== null ? item.value.value : item.value;
          const num = Number(rawVal ?? 0);
          const prefix = item.seriesName?.includes('净增') && num > 0 ? '+' : '';
          return `${item.marker ?? ''}${item.seriesName ?? ''}：<b>${prefix}${num.toLocaleString('zh-CN')}</b> 行`;
        });
        return [items[0]?.axisValue ?? '', ...lines].join('<br/>');
      }
    },
    legend: { top: 0, textStyle: { color: textColor } },
    grid: { left: 56, right: 24, top: 36, bottom: 26 },
    xAxis: {
      type: 'category',
      boundaryGap: series.length <= 1,
      data: series.map(s => s.dataDate),
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      name: '行数',
      nameTextStyle: { color: textColor },
      axisLabel: {
        color: textColor,
        fontSize: 11,
        formatter: (v: number) =>
          Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(v % 10000 === 0 ? 0 : 1)}万` : String(v)
      },
      splitLine: { lineStyle: { color: splitColor } }
    },
    series: [
      {
        name: '表总行数',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        data: series.map(s => s.rowCount),
        lineStyle: { width: 2.5, color: totalColor },
        itemStyle: { color: totalColor },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: isDark ? 'rgba(96,165,250,0.22)' : 'rgba(14,66,210,0.16)' },
              { offset: 1, color: isDark ? 'rgba(96,165,250,0.01)' : 'rgba(14,66,210,0.01)' }
            ]
          }
        }
      },
      {
        name: '每日净增',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: deltaColor, type: 'dashed' },
        itemStyle: { color: deltaColor },
        data: series.map(s => ({
          value: s.rowDelta,
          itemStyle: { color: s.rowDelta < 0 ? '#f43f5e' : deltaColor }
        }))
      }
    ]
  };
}

const { domRef: chartRef, updateOptions } = useEcharts(buildChartOption);

async function loadTableVolume() {
  if (!props.tableDetail?.tableId) return;
  volLoading.value = true;
  try {
    const { data, error } = await fetchGetTableVolume(props.tableDetail.tableId, days.value);
    if (!error && data) {
      tableVolume.value = data;
      await updateOptions(() => buildChartOption());
    }
  } finally {
    volLoading.value = false;
  }
}

async function handleSaveGovernance() {
  saving.value = true;
  try {
    const { error } = await fetchUpdateTableGovernance(props.tableDetail.tableId, form.value);
    if (!error) {
      window.$message?.success('表级人工治理信息已保存（后续元数据同步将永久保护不覆盖）');
      emit('updated');
    }
  } finally {
    saving.value = false;
  }
}

async function handleAdoptSourceComment() {
  adopting.value = true;
  try {
    const { error } = await fetchAdoptTableSourceComment(props.tableDetail.tableId);
    if (!error) {
      window.$message?.success('已采纳源库最新物理注释至业务说明并清除预警');
      emit('updated');
    }
  } finally {
    adopting.value = false;
  }
}

const dailyColumns = computed<DataTableColumns<Api.Metadata.TableDailyVolumePoint>>(() => [
  { key: 'dataDate', title: '统计日期', width: 112 },
  {
    key: 'rowCount',
    title: '当日行数',
    align: 'right',
    render: row => <span class="tabular-nums">{formatCount(row.rowCount)}</span>
  },
  {
    key: 'rowDelta',
    title: '日净增行',
    align: 'right',
    render: row => (
      <span
        class={[
          'tabular-nums font-600',
          row.rowDelta > 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : row.rowDelta < 0
              ? 'text-rose-500'
              : 'text-slate-400'
        ]}
      >
        {formatDelta(row.rowDelta)}
      </span>
    )
  },
  {
    key: 'rowDeltaRate',
    title: '日环比',
    align: 'right',
    render: row => <span class="tabular-nums">{row.rowDeltaRate ?? 0}%</span>
  },
  {
    key: 'storageBytes',
    title: '存储容量',
    align: 'right',
    render: row => <span class="tabular-nums">{formatBytes(row.storageBytes)}</span>
  },
  {
    key: 'storageDelta',
    title: '容量日变',
    align: 'right',
    render: row => <span class="text-slate-500 tabular-nums">{formatBytesDelta(row.storageDelta)}</span>
  },
  {
    key: 'anomalyFlag',
    title: '波动状态',
    width: 96,
    align: 'center',
    render: row => <DictTag size="small" value={row.anomalyFlag} dictCode="meta_volume_anomaly" />
  }
]);

const reversedDailySeries = computed(() => [...(tableVolume.value?.dailySeries || [])].reverse());

watch(
  () => props.tableDetail,
  val => {
    if (val) {
      syncFormFromDetail(val);
      loadTableVolume();
    }
  },
  { immediate: true }
);

watch(days, () => loadTableVolume());

watch(
  () => themeStore.darkMode,
  () => updateOptions(() => buildChartOption())
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 源注释已变预警条 -->
    <NAlert
      v-if="tableDetail.sourceCommentChanged === '1'"
      type="warning"
      title="检测到源库物理表注释已发生变更（人工业务说明已被双轨机制保护未覆盖）"
    >
      <div class="mt-4px flex flex-col gap-6px text-12px">
        <div>
          <span class="font-600">当前人工业务说明：</span>
          <span>{{ tableDetail.businessComment || '（空）' }}</span>
        </div>
        <div>
          <span class="font-600">源库最新物理注释：</span>
          <span class="text-amber-700 dark:text-amber-300">{{ tableDetail.sourceComment || '（空）' }}</span>
        </div>
        <div v-if="hasAuth('metadata:catalog:edit')" class="mt-4px">
          <NButton size="tiny" type="warning" :loading="adopting" @click="handleAdoptSourceComment">
            一键采纳最新物理注释
          </NButton>
        </div>
      </div>
    </NAlert>

    <!-- 双轨元数据信息：左侧物理轨 + 右侧人工治理轨 -->
    <NGrid :cols="2" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
      <NGridItem span="2 l:1">
        <NCard size="small" :bordered="false" title="物理技术元数据（机扫自动维护）" class="h-full card-wrapper">
          <NDescriptions label-placement="left" :column="2" size="small" bordered>
            <NDescriptionsItem label="所属数据源">{{ tableDetail.dsName }}</NDescriptionsItem>
            <NDescriptionsItem label="库 / Schema">
              {{ tableDetail.dbName }} / {{ tableDetail.schemaName }}
            </NDescriptionsItem>
            <NDescriptionsItem label="当前行数">
              <span class="font-600 tabular-nums">{{ formatCount(tableDetail.rowCount) }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="存储容量">
              <span class="font-600 tabular-nums">{{ formatBytes(tableDetail.storageBytes) }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="活跃列数">{{ tableDetail.columnCount }}</NDescriptionsItem>
            <NDescriptionsItem label="语义版本">
              <NTag size="small" :bordered="false" type="primary">v{{ tableDetail.versionLabel }}</NTag>
            </NDescriptionsItem>
            <NDescriptionsItem label="全限定名 FQN" :span="2">
              <span class="break-all text-12px font-mono">{{ tableDetail.fqn }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="物理原注释" :span="2">
              <span class="text-12px text-slate-600 dark:text-slate-300">
                {{ tableDetail.sourceComment || '（源库未填写表注释）' }}
              </span>
            </NDescriptionsItem>
            <NDescriptionsItem label="最近同步时间" :span="2">
              {{ tableDetail.lastSyncTime || '-' }}
            </NDescriptionsItem>
          </NDescriptions>
        </NCard>
      </NGridItem>

      <NGridItem span="2 l:1">
        <NCard size="small" :bordered="false" class="h-full card-wrapper">
          <template #header>
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-6px text-14px font-600">
                <span>人工业务治理轨（机扫永不覆盖）</span>
                <NTag
                  size="tiny"
                  :bordered="false"
                  :type="tableDetail.commentOrigin === 'GOVERNED' ? 'primary' : 'default'"
                >
                  {{
                    tableDetail.commentOrigin === 'GOVERNED'
                      ? '人工核定'
                      : tableDetail.commentOrigin === 'SOURCE'
                        ? '沿用物理注释'
                        : '待补充'
                  }}
                </NTag>
              </div>
              <NButton
                v-if="hasAuth('metadata:catalog:edit')"
                size="tiny"
                type="primary"
                :loading="saving"
                @click="handleSaveGovernance"
              >
                保存治理信息
              </NButton>
            </div>
          </template>

          <NForm label-placement="left" label-width="96" size="small">
            <NFormItem label="业务中文名">
              <NInput
                v-model:value="form.displayName"
                placeholder="如：实有人口基础登记表"
                :disabled="!hasAuth('metadata:catalog:edit')"
              />
            </NFormItem>
            <NFormItem label="业务口径说明">
              <NInput
                v-model:value="form.businessComment"
                type="textarea"
                :rows="2"
                placeholder="填写业务含义、口径与更新说明（优先于物理注释展示）"
                :disabled="!hasAuth('metadata:catalog:edit')"
              />
            </NFormItem>
            <NGrid :cols="2" :x-gap="10">
              <NGridItem>
                <NFormItem label="所属业务域">
                  <NInput
                    v-model:value="form.businessDomain"
                    placeholder="如：治安 / 刑侦 / 交管"
                    :disabled="!hasAuth('metadata:catalog:edit')"
                  />
                </NFormItem>
              </NGridItem>
              <NGridItem>
                <NFormItem label="记录敏感级别">
                  <NSelect
                    v-model:value="form.recordSensitivityLevel"
                    :options="sensitivityOptions"
                    clearable
                    placeholder="GADSJ 231"
                    :disabled="!hasAuth('metadata:catalog:edit')"
                  />
                </NFormItem>
              </NGridItem>
              <NGridItem>
                <NFormItem label="获取方式">
                  <NSelect
                    v-model:value="form.acquireModeCode"
                    :options="acquireModeOptions"
                    clearable
                    placeholder="01~04"
                    :disabled="!hasAuth('metadata:catalog:edit')"
                  />
                </NFormItem>
              </NGridItem>
              <NGridItem>
                <NFormItem label="目录资源编码">
                  <NInput
                    v-model:value="form.catalogResourceCode"
                    placeholder="资源目录编码"
                    :disabled="!hasAuth('metadata:catalog:edit')"
                  />
                </NFormItem>
              </NGridItem>
            </NGrid>
          </NForm>
        </NCard>
      </NGridItem>
    </NGrid>

    <!-- 单表每日数据量变化 ECharts 6 双轴图 + 明细表 -->
    <NCard size="small" :bordered="false" class="card-wrapper">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex items-center gap-8px text-14px font-600">
            <span>单表每日数据量变化趋势</span>
            <DictTag
              v-if="tableVolume?.latestAnomalyFlag"
              size="small"
              :value="tableVolume.latestAnomalyFlag"
              dict-code="meta_volume_anomaly"
            />
          </div>
          <NRadioGroup v-model:value="days" size="small">
            <NRadioButton :value="7">近 7 天</NRadioButton>
            <NRadioButton :value="30">近 30 天</NRadioButton>
            <NRadioButton :value="90">近 90 天</NRadioButton>
          </NRadioGroup>
        </div>
      </template>

      <NSpin :show="volLoading">
        <NEmpty
          v-if="!volLoading && (!tableVolume || tableVolume.dailySeries.length === 0)"
          description="暂无该表每日数据量快照，请先启用日统计并同步"
          class="py-32px"
        />
        <template v-else>
          <div ref="chartRef" class="h-240px w-full" />
          <NDataTable
            size="small"
            class="mt-12px"
            :columns="dailyColumns"
            :data="reversedDailySeries"
            :row-key="r => r.dataDate"
            :max-height="240"
          />
        </template>
      </NSpin>
    </NCard>
  </div>
</template>
