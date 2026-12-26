<script setup lang="ts">
import { computed, markRaw, nextTick, ref, shallowRef, watch } from 'vue';
import { graphlib, layout as dagreLayout } from '@dagrejs/dagre';
import { type Edge, MarkerType, type Node, VueFlow, useVueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';
import { fetchGetLineageMacroGraph } from '@/service/api/governance';
import { useThemeStore } from '@/store/modules/theme';
import MacroGroupNode, { type MacroNodeCardData } from '../components/macro-group-node.vue';

defineOptions({ name: 'MacroTopologyPanel' });

const emit = defineEmits<{
  (e: 'filterCatalog', filter: { orgLayerCode?: string; dsId?: string; keyword?: string }): void;
}>();

const flowId = `tianshu-macro-${Math.random().toString(36).slice(2, 9)}`;
const { fitView } = useVueFlow(flowId);
const themeStore = useThemeStore();

const nodeTypes: Record<string, any> = {
  macroGroup: markRaw(MacroGroupNode)
};

const lens = ref<Api.Governance.LineageMacroLens>('ORG_LAYER');
const loading = ref(false);
const macroData = ref<Api.Governance.LineageMacroGraph | null>(null);
const flowNodes = shallowRef<Node<MacroNodeCardData>[]>([]);
const flowEdges = shallowRef<Edge[]>([]);

const selectedEdge = ref<Api.Governance.MacroEdge | null>(null);
const edgeDetailVisible = ref(false);

const lensOptions: { label: string; value: Api.Governance.LineageMacroLens; desc: string }[] = [
  {
    label: '数据组织分类',
    value: 'ORG_LAYER',
    desc: '来源业务库 → 汇聚库 → 原始库 → 资源库 → 主题库 → 知识库 → 业务/专题库 → 业务要素索引库'
  },
  { label: '数据源跨库流向', value: 'DATASOURCE', desc: '展示跨数据库实例、异构存储引擎之间的宏观数据流动与跨库风险' },
  { label: '业务应用系统视角', value: 'APPLICATION', desc: '展示元数据表与业务应用系统间的汇聚与消费关系' },
  { label: '警务业务域视角', value: 'DOMAIN', desc: '按公安业务分类域聚合血缘链路，洞察跨警种数据共享态势' }
];

const currentLensDesc = computed(() => lensOptions.find(o => o.value === lens.value)?.desc || '');

const nodeMap = computed(() => {
  const m = new Map<string, Api.Governance.MacroNode>();
  (macroData.value?.nodes || []).forEach(n => m.set(n.id, n));
  return m;
});

function handleSelectMacroNode(node: Api.Governance.MacroNode) {
  if (lens.value === 'ORG_LAYER' && node.id && node.id.startsWith('layer:')) {
    emit('filterCatalog', { orgLayerCode: node.id.slice('layer:'.length) });
  } else if (lens.value === 'DATASOURCE' && node.id && node.id.startsWith('ds:')) {
    emit('filterCatalog', { dsId: node.id.slice('ds:'.length) });
  } else {
    emit('filterCatalog', { keyword: node.label });
  }
}

function layoutMacroGraph() {
  const data = macroData.value;
  if (!data || data.nodes.length === 0) {
    flowNodes.value = [];
    flowEdges.value = [];
    return;
  }

  const g = new graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'LR', nodesep: 44, ranksep: 130, marginx: 32, marginy: 32 });

  const W = 210;
  const H = 92;

  const sortedNodes = [...data.nodes].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  sortedNodes.forEach(n => {
    g.setNode(n.id, { width: W, height: H });
  });
  data.edges.forEach(e => {
    if (g.hasNode(e.fromId) && g.hasNode(e.toId)) {
      g.setEdge(e.fromId, e.toId);
    }
  });

  dagreLayout(g);

  // 若无边时按 order 横向顺序排开（防止六库初始全部竖堆在一列）
  const hasEdges = data.edges.length > 0;
  flowNodes.value = sortedNodes.map((n, idx) => {
    const pos = g.node(n.id);
    const x = hasEdges && pos ? Math.round(pos.x - W / 2) : idx * (W + 46);
    const y = hasEdges && pos ? Math.round(pos.y - H / 2) : 60;
    return {
      id: n.id,
      type: 'macroGroup',
      position: { x, y },
      data: {
        node: n,
        onSelect: handleSelectMacroNode
      }
    };
  });

  const dark = themeStore.darkMode;
  flowEdges.value = data.edges.map(e => {
    const stroke = e.hasSecurityRisk ? (dark ? '#fb7185' : '#f43f5e') : dark ? '#60a5fa' : '#0e42d2';
    const label =
      e.columnEdgeCount > 0 ? `${e.tableEdgeCount} 表边 · ${e.columnEdgeCount} 列` : `${e.tableEdgeCount} 表边`;
    return {
      id: e.id,
      source: e.fromId,
      target: e.toId,
      sourceHandle: 'out',
      targetHandle: 'in',
      type: 'smoothstep',
      animated: e.hasSecurityRisk,
      label: e.hasSecurityRisk ? `${label} · 安全风险` : label,
      labelStyle: {
        fontSize: '11px',
        fontWeight: e.hasSecurityRisk ? 700 : 500,
        fill: e.hasSecurityRisk ? (dark ? '#fda4af' : '#e11d48') : dark ? '#cbd5e1' : '#334155'
      },
      labelBgStyle: {
        fill: e.hasSecurityRisk ? (dark ? '#3a1924' : '#fff1f2') : dark ? '#1e2432' : '#f8fafc',
        fillOpacity: 0.94
      },
      labelBgPadding: [8, 4],
      labelBgBorderRadius: 6,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: stroke,
        width: 18,
        height: 18
      },
      style: {
        stroke,
        strokeWidth: Math.min(4.2, 1.8 + Math.log2(Math.max(1, e.tableEdgeCount)) * 0.7),
        strokeDasharray: e.hasSecurityRisk ? '6 4' : undefined
      },
      data: { raw: e }
    };
  });

  nextTick(() => {
    setTimeout(() => {
      fitView({ padding: 0.22, maxZoom: 1.05, duration: 280 });
    }, 60);
  });
}

async function loadMacro() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetLineageMacroGraph(lens.value);
    if (!error && data) {
      macroData.value = data;
      layoutMacroGraph();
    }
  } finally {
    loading.value = false;
  }
}

function handleEdgeClick({ edge }: { edge: Edge }) {
  const raw = edge.data?.raw as Api.Governance.MacroEdge | undefined;
  if (raw) {
    selectedEdge.value = raw;
    edgeDetailVisible.value = true;
  }
}

watch(
  lens,
  () => {
    loadMacro();
  },
  { immediate: true }
);

watch(
  () => themeStore.darkMode,
  () => {
    if (macroData.value) {
      layoutMacroGraph();
    }
  }
);

defineExpose({ reload: loadMacro });
</script>

<template>
  <div class="flex flex-col gap-12px">
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-10px">
        <NRadioGroup v-model:value="lens" size="small">
          <NRadioButton v-for="opt in lensOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </NRadioButton>
        </NRadioGroup>
        <span class="text-12px text-slate-400">{{ currentLensDesc }}</span>
      </div>
      <NButton size="small" secondary :loading="loading" @click="loadMacro">
        <template #icon>
          <icon-carbon-renew class="text-14px" />
        </template>
        刷新宏观拓扑
      </NButton>
    </div>

    <div
      class="relative h-520px w-full overflow-hidden rd-10px border border-slate-200/80 bg-slate-50/50 dark:border-white/10 dark:bg-#14171f"
    >
      <NSpin :show="loading" class="h-full w-full" content-class="h-full w-full">
        <NEmpty
          v-if="!loading && flowNodes.length === 0"
          description="当前视角暂无血缘流向数据，请先同步元数据并解析视图或 SQL 血缘"
          class="h-full flex items-center justify-center"
        />
        <VueFlow
          v-else
          :id="flowId"
          v-model:nodes="flowNodes"
          v-model:edges="flowEdges"
          :node-types="nodeTypes"
          :min-zoom="0.25"
          :max-zoom="1.8"
          :fit-view-on-init="true"
          class="h-full w-full"
          @edge-click="handleEdgeClick"
        >
          <Background :gap="20" :size="1" :pattern-color="themeStore.darkMode ? '#334155' : '#cbd5e1'" />
          <Controls position="bottom-left" />
        </VueFlow>
      </NSpin>

      <div
        class="pointer-events-none absolute left-12px top-12px z-10 rd-8px border border-slate-200/80 bg-white/92 px-10px py-5px text-11px text-slate-500 shadow-sm dark:border-white/10 dark:bg-#1e2128/92 dark:text-slate-300"
      >
        点击任意分组卡片可下钻筛选全域血缘资产；点击任意红/蓝流向边可查看跨层代表表对明细
      </div>
    </div>

    <NDrawer v-model:show="edgeDetailVisible" :width="440" placement="right">
      <NDrawerContent title="跨层宏观流向明细" closable>
        <div v-if="selectedEdge" class="flex flex-col gap-12px">
          <div class="flex items-center justify-between rd-8px bg-slate-50 px-12px py-10px dark:bg-white/5">
            <span class="text-13px font-700">{{ nodeMap.get(selectedEdge.fromId)?.label || selectedEdge.fromId }}</span>
            <icon-carbon-arrow-right class="text-16px text-slate-400" />
            <span class="text-13px font-700">{{ nodeMap.get(selectedEdge.toId)?.label || selectedEdge.toId }}</span>
          </div>

          <NDescriptions :column="2" size="small" bordered label-placement="left">
            <NDescriptionsItem label="表级血缘边数">{{ selectedEdge.tableEdgeCount }}</NDescriptionsItem>
            <NDescriptionsItem label="字段级映射数">{{ selectedEdge.columnEdgeCount }}</NDescriptionsItem>
            <NDescriptionsItem label="安全传播状态" :span="2">
              <NTag v-if="selectedEdge.hasSecurityRisk" size="small" :bordered="false" type="error">
                存在未处置安全传播风险
              </NTag>
              <NTag v-else size="small" :bordered="false" type="success">合规正常</NTag>
            </NDescriptionsItem>
          </NDescriptions>

          <div>
            <div class="mb-6px text-12.5px font-600">代表性血缘表对（Top 5）</div>
            <div v-if="selectedEdge.samplePairs?.length" class="flex flex-col gap-6px">
              <div
                v-for="(pair, idx) in selectedEdge.samplePairs"
                :key="idx"
                class="rd-6px border border-slate-200/80 px-10px py-7px text-12px font-mono dark:border-white/10"
              >
                {{ pair }}
              </div>
            </div>
            <NEmpty v-else size="small" description="暂无样例表对" />
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
