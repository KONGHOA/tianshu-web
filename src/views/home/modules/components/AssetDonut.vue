<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';

defineOptions({
  name: 'AssetDonut'
});

const props = defineProps<{
  items: Api.HomeDashboard.AssetDistItem[];
}>();

const router = useRouter();
const themeStore = useThemeStore();

const levelData = computed(() => props.items || []);
const totalCount = computed(() => levelData.value.reduce((acc, i) => acc + Number(i.value || 0), 0));

function buildOption(): ECOption {
  const isDark = themeStore.darkMode;
  const rows = levelData.value;
  return {
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c} 张表 ({d}%)'
    },
    color: rows.map(item => item.color),
    series: [
      {
        name: '数据敏感分级',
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
          formatter: `{total|${totalCount.value}}\n{sub|活跃物理表}`,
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
        emphasis: { scale: true, scaleSize: 6 },
        labelLine: { show: false },
        data: rows.map(item => ({ value: item.value, name: item.name }))
      }
    ]
  };
}

const { domRef, updateOptions } = useEcharts(() => buildOption());

watch([() => themeStore.darkMode, levelData], () => {
  updateOptions(() => buildOption());
});
</script>

<template>
  <div class="h-full min-h-380px flex flex-col">
    <div class="mb-8px flex items-center justify-between">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-emerald-500/12 text-emerald-500">
          <SvgIcon icon="ph:shield-star-duotone" class="text-18px" />
        </div>
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">资产敏感分级占比</span>
      </div>
      <NTag
        size="small"
        :bordered="false"
        type="info"
        class="cursor-pointer"
        @click="router.push('/governance/classification')"
      >
        敏感分级
      </NTag>
    </div>

    <div ref="domRef" class="min-h-210px w-full flex-1"></div>

    <div class="mt-8px grid grid-cols-2 gap-8px">
      <div
        v-for="item in levelData"
        :key="item.name"
        class="flex items-center justify-between rd-8px bg-slate-50 px-10px py-7px text-12px dark:bg-white/4"
      >
        <div class="min-w-0 flex items-center gap-6px">
          <span class="h-8px w-8px shrink-0 rd-full" :style="{ backgroundColor: item.color }"></span>
          <span class="truncate text-slate-700 font-500 dark:text-slate-200">{{ item.name }}</span>
        </div>
        <div class="flex shrink-0 items-baseline gap-4px tabular-nums">
          <span class="text-slate-800 font-700 dark:text-slate-100">{{ item.value }}</span>
          <span class="text-11px text-slate-400">{{ item.percent }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
