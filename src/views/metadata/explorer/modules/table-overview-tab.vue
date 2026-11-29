<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchAckTableSourceComment,
  fetchGetTableVolume,
  fetchResetTableComment,
  fetchUpdateTableBusinessMeaning,
  fetchUpdateTableComment
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatBytes, formatBytesDelta, formatCount, formatDelta } from '../utils';
import BusinessMeaningCell from './business-meaning-cell.vue';
import CommentInlineCell from './comment-inline-cell.vue';

defineOptions({ name: 'TableOverviewTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const themeStore = useThemeStore();

const savingComment = ref(false);
const savingMeaning = ref(false);
const volLoading = ref(false);
const days = ref(30);
const tableVolume = ref<Api.Metadata.TableVolumeTrend | null>(null);
const commentCellRef = ref<InstanceType<typeof CommentInlineCell> | null>(null);
const meaningCellRef = ref<InstanceType<typeof BusinessMeaningCell> | null>(null);

const effectiveTableComment = computed(() => props.tableDetail.displayComment || props.tableDetail.displayName || '');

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

async function handleSaveTableComment(comment: string) {
  savingComment.value = true;
  try {
    const { error } = await fetchUpdateTableComment(props.tableDetail.tableId, comment);
    if (!error) {
      window.$message?.success('表注释已更新');
      emit('updated');
    }
  } finally {
    savingComment.value = false;
  }
}

async function handleResetTableComment() {
  savingComment.value = true;
  try {
    const { error } = await fetchResetTableComment(props.tableDetail.tableId);
    if (!error) {
      window.$message?.success('已还原为数据库物理原注释');
      emit('updated');
    }
  } finally {
    savingComment.value = false;
  }
}

async function handleAckSourceComment() {
  savingComment.value = true;
  try {
    const { error } = await fetchAckTableSourceComment(props.tableDetail.tableId);
    if (!error) {
      window.$message?.success('已确认保留当前表注释');
      emit('updated');
    }
  } finally {
    savingComment.value = false;
  }
}

async function handleSaveTableMeaning(meaning: string) {
  savingMeaning.value = true;
  try {
    const { error } = await fetchUpdateTableBusinessMeaning(props.tableDetail.tableId, meaning);
    if (!error) {
      window.$message?.success('表业务含义已更新');
      emit('updated');
    }
  } finally {
    savingMeaning.value = false;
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
  () => props.tableDetail?.tableId,
  val => {
    if (val) {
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
    <!-- 统一表基础信息、表注释与独立业务含义卡片 -->
    <NCard size="small" :bordered="false" class="card-wrapper">
      <template #header>
        <div class="flex items-center justify-between gap-8px">
          <span class="text-14px font-600">表基础信息</span>
          <div v-if="hasAuth('metadata:catalog:edit')" class="flex items-center gap-8px">
            <NButton size="tiny" type="primary" ghost @click="commentCellRef?.openEditor()">编辑表注释</NButton>
            <NButton size="tiny" secondary @click="meaningCellRef?.openEditor()">补充业务含义</NButton>
          </div>
        </div>
      </template>

      <div class="flex flex-col gap-12px">
        <NDescriptions label-placement="left" :column="4" size="small" bordered>
          <NDescriptionsItem label="所属数据源">{{ tableDetail.dsName }}</NDescriptionsItem>
          <NDescriptionsItem label="库 / Schema">
            <span class="font-mono">{{ tableDetail.dbName }} / {{ tableDetail.schemaName }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="对象类型">
            <NTag size="small" :bordered="false" type="info">{{ tableDetail.objectType }}</NTag>
          </NDescriptionsItem>
          <NDescriptionsItem label="语义版本">
            <NTag size="small" :bordered="false" type="primary">v{{ tableDetail.versionLabel }}</NTag>
          </NDescriptionsItem>
          <NDescriptionsItem label="当前行数">
            <span class="font-600 tabular-nums">{{ formatCount(tableDetail.rowCount) }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="存储容量">
            <span class="font-600 tabular-nums">{{ formatBytes(tableDetail.storageBytes) }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="活跃列数">
            <span class="font-600 tabular-nums">{{ tableDetail.columnCount }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="最近同步时间">
            {{ tableDetail.lastSyncTime || '-' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="全限定名 FQN" :span="4">
            <span class="break-all text-12px font-mono">{{ tableDetail.fqn }}</span>
          </NDescriptionsItem>
        </NDescriptions>

        <!-- 两栏独立区：表注释（短名 + 物理注释溯源） 与 业务含义（自由补充理解与口径） -->
        <NGrid :cols="2" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
          <NGridItem span="2 l:1">
            <div class="flex flex-col gap-6px">
              <div class="flex items-center justify-between text-12px">
                <span class="text-slate-700 font-600 dark:text-slate-200">表注释</span>
                <span class="text-11px text-slate-400">简洁表名注释 · 修订后悬停可看物理原注释</span>
              </div>
              <CommentInlineCell
                ref="commentCellRef"
                :display-comment="effectiveTableComment"
                :source-comment="tableDetail.sourceComment || ''"
                :comment-modified="Boolean(tableDetail.commentModified)"
                :source-comment-changed="tableDetail.sourceCommentChanged"
                :updated-by-name="tableDetail.commentUpdatedByName || ''"
                :updated-time="tableDetail.commentUpdatedTime || ''"
                :editable="hasAuth('metadata:catalog:edit')"
                :saving="savingComment"
                multiline
                placeholder="暂无表注释，点击右侧「补充」或双击输入简洁表注释"
                @save="handleSaveTableComment"
                @reset="handleResetTableComment"
                @ack-source-change="handleAckSourceComment"
              />
            </div>
          </NGridItem>
          <NGridItem span="2 l:1">
            <div class="flex flex-col gap-6px">
              <div class="flex items-center justify-between text-12px">
                <span class="text-slate-700 font-600 dark:text-slate-200">业务含义</span>
                <span class="text-11px text-slate-400">独立存储 · 自由补充业务用途、口径与使用注意事项</span>
              </div>
              <BusinessMeaningCell
                ref="meaningCellRef"
                :value="tableDetail.businessMeaning || ''"
                :editable="hasAuth('metadata:catalog:edit')"
                :saving="savingMeaning"
                multiline
                placeholder="暂无业务含义，点击右侧「补充」或双击写下你对这张表的理解与口径说明"
                input-placeholder="自由补充该表的业务用途、统计口径、上游来源、更新频次与注意事项"
                @save="handleSaveTableMeaning"
              />
            </div>
          </NGridItem>
        </NGrid>
      </div>
    </NCard>

    <!-- 单表每日数据量变化 ECharts 6 双折线图 + 明细表 -->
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
