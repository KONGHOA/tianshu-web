<script setup lang="tsx">
import { computed, nextTick, ref, watch } from 'vue';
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
const volumeViewMode = ref<'chart' | 'table'>('chart');
const tableVolume = ref<Api.Metadata.TableVolumeTrend | null>(null);

const effectiveTableComment = computed(() => props.tableDetail.displayComment || props.tableDetail.displayName || '');

const locationPath = computed(() =>
  [props.tableDetail.dbName, props.tableDetail.schemaName].filter(Boolean).join(' / ')
);

const syncTimeDisplay = computed(() => {
  const raw = (props.tableDetail.lastSyncTime || '').trim();
  if (!raw) return { date: '-', time: '' };
  const parts = raw.split(/\s+/);
  return {
    date: parts[0] || raw,
    time: parts[1] || ''
  };
});

const structureSummary = computed(() => {
  const cols = props.tableDetail.columns || [];
  const totalCols = cols.length || props.tableDetail.columnCount || 0;
  const pkCols = cols.filter(c => c.isPk === '1').map(c => c.columnName);
  const notNullCount = cols.filter(c => c.isNullable === '0').length;
  const commentedCount = cols.filter(c => Boolean((c.displayComment || c.displayName || '').trim())).length;
  const meaningCount = cols.filter(c => Boolean((c.businessMeaning || '').trim())).length;
  const driftCount = cols.filter(c => c.sourceCommentChanged === '1').length;
  const commentCoveragePct = totalCols > 0 ? Math.round((commentedCount * 100) / totalCols) : 0;

  return {
    totalCols,
    pkCols,
    notNullCount,
    commentedCount,
    meaningCount,
    driftCount,
    commentCoveragePct
  };
});

const dailySeries = computed(() => tableVolume.value?.dailySeries || []);
const hasDailySeries = computed(() => dailySeries.value.length > 0);
const reversedDailySeries = computed(() => [...dailySeries.value].reverse());

const latestDailyPoint = computed(() => {
  const list = dailySeries.value;
  return list.length > 0 ? list[list.length - 1] : null;
});

const periodNetDelta = computed(() => dailySeries.value.reduce((sum, item) => sum + Number(item.rowDelta || 0), 0));

interface TooltipItem {
  axisValue?: string;
  marker?: string;
  seriesName?: string;
  value?: number | { value?: number };
}

function buildChartOption(): ECOption {
  const isDark = themeStore.darkMode;
  const series = dailySeries.value;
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

async function refreshVolumeChart() {
  if (!hasDailySeries.value || volumeViewMode.value !== 'chart') return;
  await nextTick();
  await updateOptions(() => buildChartOption());
}

async function loadTableVolume() {
  if (!props.tableDetail?.tableId) return;
  volLoading.value = true;
  try {
    const { data, error } = await fetchGetTableVolume(props.tableDetail.tableId, days.value);
    if (!error && data) {
      tableVolume.value = data;
      await refreshVolumeChart();
    }
  } finally {
    volLoading.value = false;
  }
}

async function handleCopyFqn() {
  const fqn = (props.tableDetail.fqn || '').trim();
  if (!fqn) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(fqn);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = fqn;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    window.$message?.success('已复制全限定名 FQN');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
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
  {
    key: 'dataDate',
    title: '统计日期',
    width: 116,
    render: row => <span class="text-12px text-slate-600 tabular-nums dark:text-slate-300">{row.dataDate}</span>
  },
  {
    key: 'rowCount',
    title: '当日行数',
    minWidth: 110,
    align: 'right',
    render: row => <span class="text-12.5px font-500 font-mono tabular-nums">{formatCount(row.rowCount)}</span>
  },
  {
    key: 'rowDelta',
    title: '日净增行',
    minWidth: 110,
    align: 'right',
    render: row => (
      <span
        class={[
          'text-12.5px font-mono tabular-nums font-600',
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
    minWidth: 96,
    align: 'right',
    render: row => <span class="text-12px font-mono tabular-nums">{row.rowDeltaRate ?? 0}%</span>
  },
  {
    key: 'storageBytes',
    title: '存储容量',
    minWidth: 110,
    align: 'right',
    render: row => <span class="text-12px font-mono tabular-nums">{formatBytes(row.storageBytes)}</span>
  },
  {
    key: 'storageDelta',
    title: '容量日变',
    minWidth: 110,
    align: 'right',
    render: row => <span class="text-12px text-slate-500 font-mono tabular-nums">{formatBytesDelta(row.storageDelta)}</span>
  },
  {
    key: 'anomalyFlag',
    title: '波动状态',
    width: 102,
    align: 'center',
    render: row => <DictTag size="small" value={row.anomalyFlag} dictCode="meta_volume_anomaly" />
  }
]);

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

watch(volumeViewMode, mode => {
  if (mode === 'chart') {
    refreshVolumeChart();
  }
});

watch(
  () => themeStore.darkMode,
  () => refreshVolumeChart()
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 第 1 层：4 张核心资产 KPI 卡片（与数据画像视觉同源，一眼掌握体量与同步状态） -->
    <NGrid :cols="4" :x-gap="10" :y-gap="10" responsive="screen" item-responsive>
      <!-- 1. 当前行数 -->
      <NGridItem span="4 s:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="text-12px text-slate-500 dark:text-slate-400">当前行数</div>
          <div class="mt-6px text-22px text-primary font-700 tabular-nums">
            {{ formatCount(tableDetail.rowCount) }}
          </div>
          <div class="mt-4px text-11px tabular-nums">
            <template v-if="latestDailyPoint">
              <span class="text-slate-400">最近日净增</span>
              <span
                :class="
                  latestDailyPoint.rowDelta > 0
                    ? 'text-emerald-600 font-500 dark:text-emerald-400'
                    : latestDailyPoint.rowDelta < 0
                      ? 'text-rose-500 font-500'
                      : 'text-slate-400'
                "
              >
                {{ formatDelta(latestDailyPoint.rowDelta) }}
              </span>
            </template>
            <span v-else class="text-slate-400">暂无日环比快照</span>
          </div>
        </NCard>
      </NGridItem>

      <!-- 2. 存储容量 -->
      <NGridItem span="4 s:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="text-12px text-slate-500 dark:text-slate-400">存储容量</div>
          <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ formatBytes(tableDetail.storageBytes) }}
          </div>
          <div class="mt-4px text-11px text-slate-400 tabular-nums">
            {{
              latestDailyPoint ? `最近日变 ${formatBytesDelta(latestDailyPoint.storageDelta)}` : '元数据同步自动采集'
            }}
          </div>
        </NCard>
      </NGridItem>

      <!-- 3. 字段规模 -->
      <NGridItem span="4 s:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="flex items-center justify-between gap-4px text-12px text-slate-500 dark:text-slate-400">
            <span>字段规模</span>
            <NTag v-if="structureSummary.driftCount > 0" size="tiny" :bordered="false" type="warning">
              {{ structureSummary.driftCount }} 列源注释已变
            </NTag>
          </div>
          <div class="mt-6px text-22px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ structureSummary.totalCols }}
            <span class="text-12px text-slate-400 font-normal">列</span>
          </div>
          <div class="mt-4px text-11px text-slate-400 tabular-nums">
            主键 {{ structureSummary.pkCols.length }} 列 · 非空 {{ structureSummary.notNullCount }} 列
          </div>
        </NCard>
      </NGridItem>

      <!-- 4. 最近同步 -->
      <NGridItem span="4 s:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-12px">
          <div class="flex items-center justify-between gap-4px text-12px text-slate-500 dark:text-slate-400">
            <span>最近同步</span>
            <DictTag
              v-if="tableVolume?.latestAnomalyFlag"
              size="tiny"
              :bordered="false"
              :value="tableVolume.latestAnomalyFlag"
              dict-code="meta_volume_anomaly"
            />
          </div>
          <div class="mt-6px text-20px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ syncTimeDisplay.date }}
          </div>
          <div class="mt-4px text-11px text-slate-400 tabular-nums">
            {{ syncTimeDisplay.time ? `同步时刻 ${syncTimeDisplay.time}` : '尚未执行元数据同步' }}
          </div>
        </NCard>
      </NGridItem>
    </NGrid>

    <!-- 第 2 层：左 60% 资产语义说明 / 右 40% 物理定位与结构摘要 -->
    <NGrid :cols="24" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
      <!-- 左侧：资产语义说明（表注释 + 独立业务含义上下排布，无重复顶栏按钮） -->
      <NGridItem span="24 l:14">
        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper h-full"
          content-class="flex flex-col gap-14px !p-14px"
        >
          <template #header>
            <div class="flex items-center justify-between gap-8px">
              <span class="text-14px font-600">资产语义说明</span>
              <span v-if="hasAuth('metadata:catalog:edit')" class="text-11px text-slate-400 font-normal">
                双击内容或点击右侧按钮就地维护
              </span>
            </div>
          </template>

          <div class="flex flex-col gap-6px">
            <div class="flex flex-wrap items-center justify-between gap-6px text-12px">
              <div class="flex items-center gap-6px">
                <span class="text-slate-700 font-600 dark:text-slate-200">表注释</span>
                <NTag v-if="tableDetail.sourceCommentChanged === '1'" size="tiny" :bordered="false" type="warning">
                  源注释已变
                </NTag>
                <NTag v-else-if="tableDetail.commentModified" size="tiny" :bordered="false" type="warning">已修订</NTag>
              </div>
              <span class="text-11px text-slate-400">简短表名注释 · 修订后悬停可溯源物理注释</span>
            </div>
            <CommentInlineCell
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

          <div class="flex flex-col gap-6px">
            <div class="flex flex-wrap items-center justify-between gap-6px text-12px">
              <span class="text-slate-700 font-600 dark:text-slate-200">业务含义</span>
              <span class="text-11px text-slate-400">独立存储 · 同步永不覆盖</span>
            </div>
            <BusinessMeaningCell
              :value="tableDetail.businessMeaning || ''"
              :editable="hasAuth('metadata:catalog:edit')"
              :saving="savingMeaning"
              multiline
              placeholder="暂无业务含义，点击右侧「补充」或双击写下业务用途、统计口径、上游来源与使用注意事项"
              input-placeholder="自由补充该表的业务用途、统计口径、上游来源、更新频次与注意事项"
              @save="handleSaveTableMeaning"
            />
          </div>
        </NCard>
      </NGridItem>

      <!-- 右侧：物理定位与结构摘要（极简键值清单，去除顶栏重复项，补齐物理主键、注释覆盖与 FQN 一键复制） -->
      <NGridItem span="24 l:10">
        <NCard size="small" :bordered="false" class="card-wrapper h-full" content-class="!p-14px">
          <template #header>
            <span class="text-14px font-600">物理定位与结构摘要</span>
          </template>

          <div class="flex flex-col divide-y divide-slate-100 text-12.5px dark:divide-white/6">
            <div class="flex items-center justify-between gap-12px pb-9px">
              <span class="shrink-0 text-slate-500 dark:text-slate-400">所属数据源</span>
              <span class="truncate text-right text-slate-800 font-500 dark:text-slate-100">
                {{ tableDetail.dsName || '-' }}
              </span>
            </div>

            <div class="flex items-center justify-between gap-12px py-9px">
              <span class="shrink-0 text-slate-500 dark:text-slate-400">库 / Schema</span>
              <span class="truncate text-right text-slate-700 font-mono dark:text-slate-200">
                {{ locationPath || '-' }}
              </span>
            </div>

            <div class="flex items-center justify-between gap-12px py-9px">
              <span class="shrink-0 text-slate-500 dark:text-slate-400">物理主键</span>
              <div
                v-if="structureSummary.pkCols.length > 0"
                class="min-w-0 flex flex-wrap items-center justify-end gap-4px"
              >
                <NTag size="tiny" :bordered="false" type="warning">PK</NTag>
                <span
                  v-for="pk in structureSummary.pkCols.slice(0, 3)"
                  :key="pk"
                  class="truncate text-12px text-slate-800 font-500 font-mono dark:text-slate-100"
                >
                  {{ pk }}
                </span>
                <span v-if="structureSummary.pkCols.length > 3" class="text-11px text-slate-400">
                  +{{ structureSummary.pkCols.length - 3 }}
                </span>
              </div>
              <span v-else class="text-slate-400">无物理主键</span>
            </div>

            <div class="flex items-center justify-between gap-12px py-9px">
              <span class="shrink-0 text-slate-500 dark:text-slate-400">字段注释覆盖</span>
              <div class="flex items-center gap-6px tabular-nums">
                <span class="text-slate-700 font-500 dark:text-slate-200">
                  {{ structureSummary.commentedCount }} / {{ structureSummary.totalCols }} 列
                </span>
                <span
                  class="rd-full bg-slate-100 px-6px py-1px text-11px text-slate-600 dark:bg-white/8 dark:text-slate-300"
                >
                  {{ structureSummary.commentCoveragePct }}%
                </span>
              </div>
            </div>

            <div class="flex items-center justify-between gap-12px py-9px">
              <span class="shrink-0 text-slate-500 dark:text-slate-400">字段业务含义</span>
              <span class="text-slate-700 font-500 tabular-nums dark:text-slate-200">
                {{ structureSummary.meaningCount }} / {{ structureSummary.totalCols }} 列
              </span>
            </div>

            <div class="flex flex-col gap-6px pt-9px">
              <div class="flex items-center justify-between gap-8px">
                <span class="text-slate-500 dark:text-slate-400">全限定名 FQN</span>
                <NButton text size="tiny" type="primary" @click="handleCopyFqn">
                  <template #icon>
                    <span class="i-carbon-copy text-12px" />
                  </template>
                  复制
                </NButton>
              </div>
              <div
                class="break-all rd-6px bg-slate-50 px-8px py-6px text-11.5px text-slate-600 leading-relaxed font-mono dark:bg-white/5 dark:text-slate-300"
              >
                {{ tableDetail.fqn || '-' }}
              </div>
            </div>
          </div>
        </NCard>
      </NGridItem>
    </NGrid>

    <!-- 第 3 层：每日数据量变化趋势（图 / 表同卡切换，不重复拉长页面） -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="!p-14px">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex flex-wrap items-center gap-8px">
            <span class="text-14px font-600">每日数据量变化趋势</span>
            <span
              v-if="hasDailySeries"
              class="inline-flex items-center rd-full bg-slate-100 px-8px py-2px text-11px tabular-nums dark:bg-white/8"
              :class="
                periodNetDelta > 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : periodNetDelta < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
              "
            >
              近 {{ days }} 天累计净增 {{ formatDelta(periodNetDelta) }} 行
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-8px">
            <NRadioGroup v-model:value="volumeViewMode" size="small">
              <NRadioButton value="chart">趋势图</NRadioButton>
              <NRadioButton value="table">明细表</NRadioButton>
            </NRadioGroup>
            <NRadioGroup v-model:value="days" size="small">
              <NRadioButton :value="7">近 7 天</NRadioButton>
              <NRadioButton :value="30">近 30 天</NRadioButton>
              <NRadioButton :value="90">近 90 天</NRadioButton>
            </NRadioGroup>
          </div>
        </div>
      </template>

      <NSpin :show="volLoading">
        <NEmpty
          v-if="!volLoading && !hasDailySeries"
          description="暂无该表每日数据量快照，请先启用日统计并同步"
          class="py-32px"
        />
        <div v-show="hasDailySeries && volumeViewMode === 'chart'" ref="chartRef" class="h-240px w-full" />
        <div
          v-show="hasDailySeries && volumeViewMode === 'table'"
          class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10"
        >
          <NDataTable
            size="small"
            striped
            :bordered="false"
            :single-line="false"
            :columns="dailyColumns"
            :data="reversedDailySeries"
            :row-key="r => r.dataDate"
            :scroll-x="760"
            :max-height="260"
          />
        </div>
      </NSpin>
    </NCard>
  </div>
</template>
