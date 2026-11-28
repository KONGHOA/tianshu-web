<script setup lang="ts">
import { watch } from 'vue';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';

defineOptions({
  name: 'AssetDonut'
});

const themeStore = useThemeStore();

const levelData = [
  { value: 15, name: '绝密', percent: '7.5%', color: '#EF4444' },
  { value: 25, name: '机密', percent: '12.5%', color: '#F97316' },
  { value: 40, name: '秘密', percent: '20.0%', color: '#EAB308' },
  { value: 120, name: '内部', percent: '60.0%', color: '#10B981' }
];

function buildOption(): ECOption {
  const isDark = themeStore.darkMode;
  return {
    tooltip: {
      trigger: 'item',
      formatter: '{b}资产: {c} 项 ({d}%)'
    },
    color: levelData.map(item => item.color),
    series: [
      {
        name: '数据资源分级',
        type: 'pie',
        radius: ['56%', '78%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 6,
          borderColor: isDark ? '#1c1c1e' : '#ffffff',
          borderWidth: 3
        },
        label: {
          show: true,
          position: 'center',
          formatter: '{total|200}\n{sub|分级资产项}',
          rich: {
            total: {
              fontSize: 28,
              fontWeight: 700,
              lineHeight: 34,
              color: isDark ? '#f1f5f9' : '#0f172a'
            },
            sub: {
              fontSize: 12,
              lineHeight: 20,
              color: isDark ? '#94a3b8' : '#64748b'
            }
          }
        },
        emphasis: {
          scale: true,
          scaleSize: 6
        },
        labelLine: {
          show: false
        },
        data: levelData.map(item => ({ value: item.value, name: item.name }))
      }
    ]
  };
}

const { domRef, updateOptions } = useEcharts(() => buildOption());

watch(
  () => themeStore.darkMode,
  () => {
    updateOptions(() => buildOption());
  }
);
</script>

<template>
  <div class="h-full min-h-380px flex flex-col">
    <div class="mb-8px flex items-center justify-between">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-emerald-500/12 text-emerald-500">
          <SvgIcon icon="ph:shield-star-duotone" class="text-18px" />
        </div>
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">资产分级占比</span>
      </div>
      <NTag size="small" :bordered="false" type="success">四级涉密管控</NTag>
    </div>

    <div ref="domRef" class="min-h-210px w-full flex-1"></div>

    <div class="mt-8px grid grid-cols-2 gap-8px">
      <div
        v-for="item in levelData"
        :key="item.name"
        class="flex items-center justify-between rd-8px bg-slate-50 px-12px py-8px text-13px dark:bg-white/4"
      >
        <div class="flex items-center gap-6px">
          <span class="h-8px w-8px rd-full" :style="{ backgroundColor: item.color }"></span>
          <span class="text-slate-700 font-500 dark:text-slate-200">{{ item.name }}</span>
        </div>
        <div class="flex items-baseline gap-4px tabular-nums">
          <span class="text-slate-800 font-700 dark:text-slate-100">{{ item.value }}</span>
          <span class="text-11px text-slate-400">{{ item.percent }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped></style>
