<script setup lang="tsx">
import { computed, nextTick, watch } from 'vue';
import type { DataTableColumns } from 'naive-ui';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import { formatCount } from '../utils';

defineOptions({ name: 'ColumnProfileDrawer' });

interface Props {
  column: Api.Metadata.ColumnProfile | null;
}

const props = defineProps<Props>();

const visible = defineModel<boolean>('visible', { default: false });

const themeStore = useThemeStore();

const TOPN_UNSUPPORTED_TYPES = new Set(['JSON', 'JSONB', 'BINARY', 'BLOB', 'BYTEA', 'TEXT', 'CLOB', 'UUID']);

const drawerTitle = computed(() => {
  if (!props.column) return '字段画像分布详情';
  const cmt = (props.column.displayComment || props.column.displayName || '').trim();
  return cmt
    ? `字段画像分布详情 — ${cmt} (${props.column.columnName})`
    : `字段画像分布详情 — ${props.column.columnName}`;
});

const topNSkipReason = computed(() => {
  const col = props.column;
  if (!col || !col.dataDate) return '尚未完成数据画像探查';
  if (col.isPk === '1') return '主键列无需统计 TopN 高频值分布';
  const dt = (col.dataType || '').toUpperCase();
  if (TOPN_UNSUPPORTED_TYPES.has(dt)) return '大文本 / 复合对象 / UUID 列已自动跳过 TopN 统计';
  const scanned = Number(col.scannedRows ?? 0);
  const distinct = Number(col.distinctCount ?? 0);
  if (scanned <= 0 || distinct <= 0) return '当前列暂无有效非空数据';
  const strictlyUnique =
    col.duplicateCount !== null && col.duplicateCount !== undefined
      ? Number(col.duplicateCount) <= 0
      : Number(col.distinctRate ?? 0) >= 100;
  if (strictlyUnique) return '唯一率达 100%（无重复值），无需统计 TopN 高频值分布';
  return '未检测到重复出现的高频值';
});

const topNList = computed(() => {
  const list = props.column?.topNValues || [];
  if (!list.length) return [];
  // 兜底保护：主键或 100% 唯一列不展示伪 TopN
  if (props.column?.isPk === '1') return [];
  if (
    props.column?.duplicateCount !== null &&
    props.column?.duplicateCount !== undefined &&
    Number(props.column.duplicateCount) <= 0
  ) {
    return [];
  }
  return list;
});

const hasTopN = computed(() => topNList.value.length > 0);

const topNChartHeight = computed(() => Math.max(160, Math.min(300, topNList.value.length * 28 + 48)));

interface TopNTableRow extends Api.Metadata.ProfileTopNItem {
  __rankKey: string;
}

const topNTableRows = computed<TopNTableRow[]>(() =>
  topNList.value.map((item, idx) => ({
    ...item,
    __rankKey: `${idx}_${item.value}`
  }))
);

const topNTableColumns: DataTableColumns<TopNTableRow> = [
  {
    key: 'rank',
    title: '排名',
    width: 60,
    align: 'center',
    render: (_row, idx) => <span class="text-12px text-slate-400 tabular-nums">{idx + 1}</span>
  },
  {
    key: 'value',
    title: '高频值',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => <span class="text-12.5px font-mono">{row.value || '(空)'}</span>
  },
  {
    key: 'count',
    title: '出现频次',
    width: 110,
    align: 'right',
    render: row => <span class="text-12.5px font-600 font-mono tabular-nums">{formatCount(row.count)}</span>
  },
  {
    key: 'ratio',
    title: '占比',
    width: 96,
    align: 'right',
    render: row => <span class="text-12.5px text-primary font-600 font-mono tabular-nums">{row.ratio}%</span>
  }
];

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildTopNOption(): ECOption {
  const isDark = themeStore.darkMode;
  const list = [...topNList.value].reverse();
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const arr = Array.isArray(params) ? params : [params];
        const first = arr[0] as { dataIndex?: number } | undefined;
        const item = first?.dataIndex !== undefined ? list[first.dataIndex] : undefined;
        if (!item) return '';
        const label = escapeHtml(String(item.value ?? '') || '(空)');
        return `<div style="max-width:300px;white-space:normal;word-break:break-all;"><b>${label}</b><br/>出现频次：${Number(item.count || 0).toLocaleString('zh-CN')}<br/>占比：${item.ratio ?? 0}%</div>`;
      }
    },
    grid: { left: 118, right: 36, top: 12, bottom: 24 },
    xAxis: {
      type: 'value',
      axisLabel: { color: textColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitColor } }
    },
    yAxis: {
      type: 'category',
      data: list.map(i => (i.value.length > 16 ? `${i.value.slice(0, 16)}…` : i.value || '(空)')),
      axisLabel: { color: textColor, fontSize: 11 }
    },
    series: [
      {
        name: '出现频次',
        type: 'bar',
        barMaxWidth: 16,
        data: list.map(i => i.count),
        itemStyle: { color: '#0E42D2', borderRadius: [0, 4, 4, 0] }
      }
    ]
  };
}

const { domRef: topNRef, updateOptions: updateTopN } = useEcharts(buildTopNOption);

async function refreshTopNChart() {
  if (!visible.value || !hasTopN.value) return;
  await nextTick();
  await updateTopN(() => buildTopNOption());
}

watch(
  () => [visible.value, props.column?.columnId, topNList.value.length],
  () => {
    refreshTopNChart();
  }
);

watch(
  () => themeStore.darkMode,
  () => {
    refreshTopNChart();
  }
);
</script>

<template>
  <NDrawer v-model:show="visible" :width="720" display-directive="show" @after-enter="refreshTopNChart">
    <NDrawerContent :title="drawerTitle" closable body-content-class="flex-col-stretch gap-14px">
      <template v-if="column">
        <!-- 字段基础统计摘要（每项指标独立展示不合并） -->
        <NDescriptions label-placement="left" :column="3" size="small" bordered>
          <NDescriptionsItem label="字段名">
            <div class="flex flex-wrap items-center gap-4px">
              <span class="font-600 font-mono">{{ column.columnName }}</span>
              <NTag
                v-if="column.isPk === '1'"
                size="tiny"
                :bordered="false"
                type="warning"
                title="主键约束 (PRIMARY KEY)"
              >
                PK
              </NTag>
              <NTag
                v-if="column.isNullable === '0'"
                size="tiny"
                :bordered="false"
                type="info"
                title="非空约束 (NOT NULL)"
              >
                NN
              </NTag>
            </div>
          </NDescriptionsItem>
          <NDescriptionsItem label="字段注释">
            {{ column.displayComment || column.displayName || '-' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="是否主键">{{ column.isPk === '1' ? '是' : '否' }}</NDescriptionsItem>
          <NDescriptionsItem label="字段类型">
            <span class="font-mono">{{ column.rawDataType || column.dataType }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem label="扫描行数">{{ formatCount(column.scannedRows) }}</NDescriptionsItem>
          <NDescriptionsItem label="有效行数">{{ formatCount(column.validCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="空串数量">{{ formatCount(column.blankCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="空串率">{{ column.blankRate ?? 0 }}%</NDescriptionsItem>
          <NDescriptionsItem label="空值数量">{{ formatCount(column.nullCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="空值率">{{ column.nullRate ?? 0 }}%</NDescriptionsItem>
          <NDescriptionsItem label="去重数量">{{ formatCount(column.distinctCount) }}</NDescriptionsItem>
          <NDescriptionsItem label="唯一率">{{ column.distinctRate ?? 0 }}%</NDescriptionsItem>
          <NDescriptionsItem label="最小值">{{ column.minVal || '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="最大值">{{ column.maxVal || '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="最小长度">{{ column.minLen ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="最大长度">{{ column.maxLen ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="平均长度">{{ column.avgLen ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="均值">{{ column.avgVal ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="标准差">{{ column.stddevVal ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="零值数量">{{ column.zeroCount ?? '-' }}</NDescriptionsItem>
          <NDescriptionsItem label="负值数量">{{ column.negativeCount ?? '-' }}</NDescriptionsItem>
        </NDescriptions>

        <!-- TopN 高频值分布（采用 v-show 保持容器稳定，彻底杜绝切换列后图表空白） -->
        <NCard size="small" title="TopN 高频值分布">
          <NEmpty v-if="!hasTopN" :description="topNSkipReason" class="py-24px" />
          <div v-show="hasTopN" class="flex-col-stretch gap-12px">
            <div ref="topNRef" class="w-full" :style="{ height: `${topNChartHeight}px` }" />
            <NDataTable
              size="small"
              striped
              :bordered="false"
              :columns="topNTableColumns"
              :data="topNTableRows"
              :row-key="r => r.__rankKey"
            />
          </div>
        </NCard>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
