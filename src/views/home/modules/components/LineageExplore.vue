<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';

defineOptions({
  name: 'LineageExplore'
});

const props = defineProps<{
  spotlight: Api.HomeDashboard.HomeResp['lineageSpotlight'] | null;
}>();

const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const svgUid = useId();
const arrowId = `lin-arrow-${svgUid}`;
const canLineage = computed(() => hasAuth('governance:lineage:list'));

const scenes = computed(() => props.spotlight?.scenes || []);
const activeKey = ref('');

watch(
  scenes,
  list => {
    if (list.length > 0 && !list.some(s => s.key === activeKey.value)) {
      activeKey.value = list[0].key;
    }
  },
  { immediate: true }
);

const currentScene = computed(() => scenes.value.find(s => s.key === activeKey.value) || scenes.value[0] || null);

const positionedNodes = computed(() => {
  const sc = currentScene.value;
  if (!sc) return [];
  const sources = sc.nodes.filter(n => n.role === 'SOURCE');
  const targets = sc.nodes.filter(n => n.role !== 'SOURCE');
  const out: Array<{ name: string; role: string; color: string; x: number; y: number }> = [];

  sources.slice(0, 3).forEach((n, idx) => {
    const step = sources.length <= 1 ? 78 : 24 + idx * 54;
    out.push({ name: n.name, role: '上游来源', color: '#EAB308', x: 16, y: step });
  });
  targets.slice(0, 3).forEach((n, idx) => {
    const step = targets.length <= 1 ? 78 : 24 + idx * 54;
    out.push({
      name: n.name,
      role: '下游产出',
      color: themeStore.darkMode ? '#60A5FA' : '#2563EB',
      x: 248,
      y: step
    });
  });
  return out;
});

const positionedEdges = computed(() => {
  const sc = currentScene.value;
  if (!sc) return [];
  const map = new Map(positionedNodes.value.map(n => [n.name, n]));
  return sc.edges
    .map(e => {
      const f = map.get(e.from);
      const t = map.get(e.to);
      if (!f || !t) return null;
      const x1 = f.x + 150;
      const y1 = f.y + 21;
      const x2 = t.x;
      const y2 = t.y + 21;
      const cx = (x1 + x2) / 2;
      return `M ${x1} ${y1} C ${cx} ${y1} ${cx} ${y2} ${x2} ${y2}`;
    })
    .filter((d): d is string => Boolean(d));
});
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
      <NTag
        size="small"
        :bordered="false"
        :type="(spotlight?.openSecurityAlerts || 0) > 0 ? 'error' : 'success'"
        :class="canLineage ? 'cursor-pointer' : ''"
        @click="
          canLineage &&
          router.push(
            (spotlight?.openSecurityAlerts || 0) > 0 ? '/governance/lineage?tab=alerts' : '/governance/lineage'
          )
        "
      >
        {{
          (spotlight?.openSecurityAlerts || 0) > 0
            ? `安全告警 ${spotlight?.openSecurityAlerts}`
            : `活跃边 ${spotlight?.totalActiveEdges ?? 0}`
        }}
      </NTag>
    </div>

    <div
      v-if="scenes.length === 0"
      class="flex flex-1 flex-col items-center justify-center gap-8px text-13px text-slate-400"
    >
      <span>
        {{ (spotlight as any)?.restricted ? '当前视角已隐藏底层物理血缘拓扑明细' : '当前暂无已采集的活跃血缘链路' }}
      </span>
      <NButton v-if="canLineage" size="tiny" type="primary" secondary @click="router.push('/governance/lineage')">
        前往血缘分析
      </NButton>
    </div>

    <template v-else>
      <div class="mb-6px flex flex-wrap items-center gap-6px text-12px">
        <button
          v-for="item in scenes"
          :key="item.key"
          type="button"
          class="cursor-pointer rd-6px border px-8px py-2px transition-colors"
          :class="
            activeKey === item.key
              ? 'border-blue-500/40 bg-blue-500/12 text-blue-600 font-600 dark:text-sky-300'
              : 'border-slate-200/80 bg-transparent text-slate-500 dark:border-white/10 dark:text-slate-400'
          "
          @click="activeKey = item.key"
        >
          {{ item.label }}
        </button>
      </div>

      <div class="flex flex-1 items-center justify-center">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 198" class="h-full max-h-200px w-full select-none">
          <defs>
            <marker :id="arrowId" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M 0 1 L 8 5 L 0 9 z" fill="#38BDF8" />
            </marker>
            <clipPath v-for="(n, idx) in positionedNodes" :id="`${svgUid}-clip-${idx}`" :key="`clip-${idx}`">
              <rect :x="n.x + 8" :y="n.y + 2" width="136" height="38" />
            </clipPath>
          </defs>

          <g fill="none" stroke="#38BDF8" stroke-opacity="0.7" stroke-width="1.6" :marker-end="`url(#${arrowId})`">
            <path v-for="(d, idx) in positionedEdges" :key="idx" class="lin-flow" :d="d" />
          </g>

          <g v-for="(n, idx) in positionedNodes" :key="`${activeKey}-${n.name}-${n.x}`">
            <rect
              :x="n.x"
              :y="n.y"
              width="150"
              height="42"
              rx="8"
              :fill="themeStore.darkMode ? '#142038' : '#FFFFFF'"
              :stroke="`${n.color}99`"
              stroke-width="1.4"
            />
            <rect :x="n.x + 1" :y="n.y + 7" width="3" height="28" rx="1.5" :fill="n.color" />
            <g :clip-path="`url(#${svgUid}-clip-${idx})`">
              <text
                :x="n.x + 11"
                :y="n.y + 18"
                :fill="themeStore.darkMode ? '#f1f5f9' : '#0f172a'"
                font-size="10.5"
                font-weight="600"
              >
                {{ n.name }}
              </text>
              <text :x="n.x + 11" :y="n.y + 33" :fill="n.color" font-size="9.5" font-weight="500">
                {{ n.role }}
              </text>
            </g>
          </g>
        </svg>
      </div>

      <div class="mt-4px flex items-center justify-between text-11px text-slate-400">
        <span>{{ canLineage ? '点击右上角徽标进入全图血缘影响面分析' : '核心资产上下游加工链路预览' }}</span>
        <NButton v-if="canLineage" size="tiny" quaternary @click="router.push('/governance/lineage')">全量图谱</NButton>
      </div>
    </template>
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
