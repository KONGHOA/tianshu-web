<script setup lang="ts">
import { computed, ref } from 'vue';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({
  name: 'LineageExplore'
});

const themeStore = useThemeStore();

type SceneKey = 'vehicle' | 'fund' | 'person';
const scene = ref<SceneKey>('vehicle');

interface LineageNode {
  id: string;
  name: string;
  layer: string;
  color: string;
  x: number;
  y: number;
}

const scenes: Record<SceneKey, { label: string; nodes: LineageNode[] }> = {
  vehicle: {
    label: '车辆卡口',
    nodes: [
      { id: '1', name: '车辆卡口表', layer: '原始库', color: '#EAB308', x: 8, y: 78 },
      { id: '2', name: '车辆清洗表', layer: '资源库', color: '#F97316', x: 112, y: 78 },
      { id: '3', name: '同行同乘表', layer: '主题库', color: '#EF4444', x: 218, y: 26 },
      { id: '4', name: '重点车辆库', layer: '业务库', color: '#10B981', x: 218, y: 130 },
      { id: '5', name: '车辆研判API', layer: '服务层', color: '#2563EB', x: 326, y: 78 }
    ]
  },
  fund: {
    label: '资金流向',
    nodes: [
      { id: '1', name: '流水账单表', layer: '原始库', color: '#EAB308', x: 8, y: 78 },
      { id: '2', name: '账户清洗表', layer: '资源库', color: '#F97316', x: 112, y: 78 },
      { id: '3', name: '涉案资金链', layer: '主题库', color: '#EF4444', x: 218, y: 26 },
      { id: '4', name: '反洗钱宽表', layer: '业务库', color: '#10B981', x: 218, y: 130 },
      { id: '5', name: '资金追踪API', layer: '服务层', color: '#2563EB', x: 326, y: 78 }
    ]
  },
  person: {
    label: '重点人员',
    nodes: [
      { id: '1', name: '人口登记表', layer: '原始库', color: '#EAB308', x: 8, y: 78 },
      { id: '2', name: '人员标准表', layer: '资源库', color: '#F97316', x: 112, y: 78 },
      { id: '3', name: '关系图谱库', layer: '主题库', color: '#EF4444', x: 218, y: 26 },
      { id: '4', name: '重点管控库', layer: '业务库', color: '#10B981', x: 218, y: 130 },
      { id: '5', name: '人员画像API', layer: '服务层', color: '#2563EB', x: 326, y: 78 }
    ]
  }
};

const currentNodes = computed(() => scenes[scene.value].nodes);

const legendItems = [
  { label: '原始', color: '#EAB308' },
  { label: '资源', color: '#F97316' },
  { label: '主题', color: '#EF4444' },
  { label: '业务', color: '#10B981' },
  { label: '服务', color: '#2563EB' }
];
</script>

<template>
  <div class="h-full min-h-290px flex flex-col">
    <div class="mb-10px flex items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-cyan-500/12 text-cyan-500">
          <SvgIcon icon="ph:share-network-duotone" class="text-18px" />
        </div>
        <span class="text-16px text-slate-800 font-700 dark:text-slate-100">核心资产血缘探索</span>
      </div>
      <NTag size="small" type="success" :bordered="false">节点全绿</NTag>
    </div>

    <!-- 场景切换条 -->
    <div class="mb-6px flex items-center gap-6px text-12px">
      <button
        v-for="(item, key) in scenes"
        :key="key"
        type="button"
        class="cursor-pointer rd-6px border px-8px py-2px transition-colors"
        :class="
          scene === key
            ? 'border-blue-500/40 bg-blue-500/12 text-blue-600 font-600 dark:text-sky-300'
            : 'border-slate-200/80 bg-transparent text-slate-500 dark:border-white/10 dark:text-slate-400'
        "
        @click="scene = key as SceneKey"
      >
        {{ item.label }}
      </button>
    </div>

    <!-- 矢量血缘拓扑图 -->
    <div class="flex flex-1 items-center justify-center">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 198" class="h-full max-h-200px w-full select-none">
        <defs>
          <marker id="lin-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M 0 1 L 8 5 L 0 9 z" fill="#38BDF8" />
          </marker>
        </defs>

        <!-- 连线 -->
        <g fill="none" stroke="#38BDF8" stroke-opacity="0.7" stroke-width="1.6" marker-end="url(#lin-arrow)">
          <path class="lin-flow" d="M 92 99 L 110 99" />
          <path class="lin-flow" d="M 196 99 C 206 99 206 47 216 47" />
          <path class="lin-flow" d="M 196 99 C 206 99 206 151 216 151" />
          <path class="lin-flow" d="M 304 47 C 314 47 314 99 324 99" />
          <path class="lin-flow" d="M 304 151 C 314 151 314 99 324 99" />
        </g>

        <!-- 血缘节点 -->
        <g v-for="n in currentNodes" :key="`${scene}-${n.id}`">
          <rect
            :x="n.x"
            :y="n.y"
            width="84"
            height="42"
            rx="8"
            :fill="themeStore.darkMode ? '#142038' : '#FFFFFF'"
            :stroke="`${n.color}99`"
            stroke-width="1.4"
          />
          <rect :x="n.x + 1" :y="n.y + 7" width="3" height="28" rx="1.5" :fill="n.color" />
          <text
            :x="n.x + 10"
            :y="n.y + 18"
            :fill="themeStore.darkMode ? '#f1f5f9' : '#0f172a'"
            font-size="10.5"
            font-weight="600"
          >
            {{ n.name }}
          </text>
          <text :x="n.x + 10" :y="n.y + 33" :fill="n.color" font-size="9.5" font-weight="500">
            {{ n.layer }}
          </text>
        </g>
      </svg>
    </div>

    <!-- 底部四库服务图例 -->
    <div
      class="mt-4px flex flex-wrap items-center justify-center gap-12px text-12px text-slate-500 dark:text-slate-400"
    >
      <span v-for="lg in legendItems" :key="lg.label" class="inline-flex items-center gap-4px">
        <span class="h-7px w-7px rd-full" :style="{ backgroundColor: lg.color }"></span>
        {{ lg.label }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.lin-flow {
  stroke-dasharray: 4 4;
  animation: linDash 1.6s linear infinite;
}

@keyframes linDash {
  from {
    stroke-dashoffset: 16;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lin-flow {
    animation: none;
  }
}
</style>
