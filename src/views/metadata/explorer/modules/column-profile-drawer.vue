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

const drawerTitle = computed(() => {
  if (!props.column) return '字段画像分布详情';
  const cmt = (props.column.displayComment || props.column.displayName || '').trim();
  return cmt
    ? `字段画像分布详情 — ${cmt} (${props.column.columnName})`
    : `字段画像分布详情 — ${props.column.columnName}`;
});

const topNList = computed(() => props.column?.topNValues || []);
const hasTopN = computed(() => topNList.value.length > 0);

const topNTableColumns: DataTableColumns<Api.Metadata.ProfileTopNItem> = [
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

function buildTopNOption(): ECOption {
  const isDark = themeStore.darkMode;
  const list = [...topNList.value].reverse();
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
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

watch(
  () => [visible.value, props.column?.columnId],
  async ([show]) => {
    if (show && props.column) {
      await nextTick();
      await updateTopN(() => buildTopNOption());
    }
  }
);

watch(
  () => themeStore.darkMode,
  () => {
    if (!visible.value) return;
    updateTopN(() => buildTopNOption());
  }
);
</script>

<template>
  <NDrawer v-model:show="visible" :width="720" display-directive="show">
    <NDrawerContent :title="drawerTitle" closable body-content-class="flex-col-stretch gap-14px">
      <template v-if="column">
        <!-- 字段基础统计摘要（每项指标独立展示不合并） -->
        <NDescriptions label-placement="left" :column="3" size="small" bordered>
          <NDescriptionsItem label="字段名">
            <span class="font-600 font-mono">{{ column.columnName }}</span>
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

        <!-- TopN 高频值分布（图表 + 精确明细表） -->
        <NCard size="small" title="TopN 高频值分布">
          <NEmpty v-if="!hasTopN" description="主键、超高基数列或基础档探查已自动跳过 TopN 聚合" class="py-24px" />
          <div v-else class="flex-col-stretch gap-12px">
            <div ref="topNRef" class="h-240px w-full" />
            <NDataTable
              size="small"
              striped
              :bordered="false"
              :columns="topNTableColumns"
              :data="topNList"
              :row-key="r => r.value"
            />
          </div>
        </NCard>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
