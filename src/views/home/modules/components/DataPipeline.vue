<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { useRouter } from 'vue-router';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';

defineOptions({
  name: 'DataPipeline'
});

const props = defineProps<{
  nodeMetrics?: Record<string, string>;
}>();

const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const svgUid = useId();
const arrowId = `pipe-arrow-${svgUid}`;
const arrowActiveId = `pipe-arrow-active-${svgUid}`;

interface PipelineNode {
  id: string;
  stage: number;
  title: string;
  sub: string;
  metric: string;
  route: string;
  perm: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  darkColor: string;
}

interface PipelineEdge {
  from: string;
  to: string;
  dashed?: boolean;
}

const stages = [
  { index: 0, label: '数据接入', en: '源端汇聚', x: 24, w: 162, color: '#2563EB' },
  { index: 1, label: '数据处理', en: '加工清洗', x: 230, w: 170, color: '#06B6D4' },
  { index: 2, label: '数据组织分类', en: '八大分类', x: 444, w: 170, color: '#F59E0B' },
  { index: 3, label: '数据服务', en: '开放共享', x: 658, w: 178, color: '#6366F1' }
];

const baseNodes: Omit<PipelineNode, 'metric'>[] = [
  // 数据接入
  {
    id: 'n1',
    stage: 0,
    title: '数据探查',
    sub: '源端嗅探',
    route: '/metadata/datasource',
    perm: 'metadata:datasource:list',
    x: 34,
    y: 58,
    w: 142,
    h: 46,
    color: '#2563EB',
    darkColor: '#60A5FA'
  },
  {
    id: 'n2',
    stage: 0,
    title: '数据定义',
    sub: '元模型注册',
    route: '/metadata/explorer',
    perm: 'metadata:catalog:list',
    x: 34,
    y: 120,
    w: 142,
    h: 46,
    color: '#2563EB',
    darkColor: '#60A5FA'
  },
  {
    id: 'n3',
    stage: 0,
    title: '数据读取',
    sub: '批流同步',
    route: '/integration/jobs',
    perm: 'integration:job:list',
    x: 34,
    y: 182,
    w: 142,
    h: 46,
    color: '#2563EB',
    darkColor: '#60A5FA'
  },
  {
    id: 'n4',
    stage: 0,
    title: '数据对账',
    sub: '数据核对稽核',
    route: '/governance/reconcile',
    perm: 'governance:reconcile:list',
    x: 34,
    y: 244,
    w: 142,
    h: 46,
    color: '#2563EB',
    darkColor: '#60A5FA'
  },
  // 数据处理
  {
    id: 'n5',
    stage: 1,
    title: '数据清洗',
    sub: '去重 / 过滤 / 转换',
    route: '/processing/tasks',
    perm: 'processing:task:list',
    x: 240,
    y: 74,
    w: 150,
    h: 56,
    color: '#0891B2',
    darkColor: '#22D3EE'
  },
  {
    id: 'n6',
    stage: 1,
    title: '数据标识',
    sub: '落标 / 分级 / 打标',
    route: '/standard/overview',
    perm: 'governance:standard:list',
    x: 240,
    y: 154,
    w: 150,
    h: 56,
    color: '#0891B2',
    darkColor: '#22D3EE'
  },
  {
    id: 'n7',
    stage: 1,
    title: '数据分发',
    sub: '路由 / 脱敏 / 推送',
    route: '/processing/tasks',
    perm: 'processing:task:list',
    x: 240,
    y: 234,
    w: 150,
    h: 56,
    color: '#0891B2',
    darkColor: '#22D3EE'
  },
  // 数据组织分类（全链路 8 大分类汇聚视图）
  {
    id: 'n8',
    stage: 2,
    title: '汇聚 / 原始库',
    sub: '多源接入与原貌留存',
    route: '/metadata/datasource',
    perm: 'metadata:datasource:list',
    x: 454,
    y: 58,
    w: 150,
    h: 46,
    color: '#0284C7',
    darkColor: '#38BDF8'
  },
  {
    id: 'n9',
    stage: 2,
    title: '资源库',
    sub: '标准化公共明细资产',
    route: '/metadata/datasource',
    perm: 'metadata:datasource:list',
    x: 454,
    y: 120,
    w: 150,
    h: 46,
    color: '#4F46E5',
    darkColor: '#818CF8'
  },
  {
    id: 'n10',
    stage: 2,
    title: '主题 / 知识库',
    sub: '要素融合宽表与知识图谱',
    route: '/metadata/datasource',
    perm: 'metadata:datasource:list',
    x: 454,
    y: 182,
    w: 150,
    h: 46,
    color: '#7C3AED',
    darkColor: '#A78BFA'
  },
  {
    id: 'n11',
    stage: 2,
    title: '专题 / 要素索引',
    sub: '实战应用与全局秒级索引',
    route: '/metadata/datasource',
    perm: 'metadata:datasource:list',
    x: 454,
    y: 244,
    w: 150,
    h: 46,
    color: '#059669',
    darkColor: '#34D399'
  },
  // 数据服务
  {
    id: 'n12',
    stage: 3,
    title: '查询检索',
    sub: '开放通用接口网关',
    route: '/service/studio',
    perm: 'service:api:list',
    x: 668,
    y: 74,
    w: 158,
    h: 56,
    color: '#4F46E5',
    darkColor: '#818CF8'
  },
  {
    id: 'n13',
    stage: 3,
    title: '业务协同',
    sub: '订阅比对与交换',
    route: '/service/exchange',
    perm: 'service:exchange:list',
    x: 668,
    y: 154,
    w: 158,
    h: 56,
    color: '#4F46E5',
    darkColor: '#818CF8'
  },
  {
    id: 'n14',
    stage: 3,
    title: '目录共享',
    sub: '数据资源超市',
    route: '/catalog/marketplace',
    perm: 'governance:catalog:list',
    x: 668,
    y: 234,
    w: 158,
    h: 56,
    color: '#4F46E5',
    darkColor: '#818CF8'
  }
];

function handleNodeClick(node: PipelineNode) {
  if (hasAuth(node.perm)) {
    router.push(node.route);
  }
}

const nodes = computed<PipelineNode[]>(() =>
  baseNodes.map(n => ({
    ...n,
    metric: props.nodeMetrics?.[n.id] || '—'
  }))
);

const edges: PipelineEdge[] = [
  { from: 'n1', to: 'n5' },
  { from: 'n2', to: 'n5' },
  { from: 'n3', to: 'n6' },
  { from: 'n4', to: 'n7' },
  { from: 'n5', to: 'n8' },
  { from: 'n5', to: 'n9' },
  { from: 'n6', to: 'n10' },
  { from: 'n7', to: 'n11' },
  { from: 'n8', to: 'n12' },
  { from: 'n9', to: 'n12' },
  { from: 'n10', to: 'n13' },
  { from: 'n11', to: 'n14' }
];

const nodeMap = computed(() => new Map(nodes.value.map(n => [n.id, n])));
const activeNodeId = ref<string | null>(null);

const activeRelated = computed(() => {
  if (!activeNodeId.value) return null;
  const visited = new Set<string>([activeNodeId.value]);
  // 向上游回溯
  let frontier = [activeNodeId.value];
  while (frontier.length) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const e of edges) {
        if (e.to === id && !visited.has(e.from)) {
          visited.add(e.from);
          next.push(e.from);
        }
      }
    }
    frontier = next;
  }
  // 向下游追踪
  frontier = [activeNodeId.value];
  while (frontier.length) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const e of edges) {
        if (e.from === id && !visited.has(e.to)) {
          visited.add(e.to);
          next.push(e.to);
        }
      }
    }
    frontier = next;
  }
  return visited;
});

const activeNode = computed(() => (activeNodeId.value ? nodeMap.value.get(activeNodeId.value) : null));

function getEdgePath(edge: PipelineEdge) {
  const s = nodeMap.value.get(edge.from)!;
  const t = nodeMap.value.get(edge.to)!;
  const x1 = s.x + s.w;
  const y1 = s.y + s.h / 2;
  const x2 = t.x;
  const y2 = t.y + t.h / 2;
  const cx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
}

function isEdgeActive(edge: PipelineEdge) {
  if (!activeRelated.value) return true;
  return activeRelated.value.has(edge.from) && activeRelated.value.has(edge.to);
}

function isNodeActive(id: string) {
  if (!activeRelated.value) return true;
  return activeRelated.value.has(id);
}
</script>

<template>
  <div class="pipeline-wrap h-full min-h-380px flex flex-col" :class="{ 'is-dark': themeStore.darkMode }">
    <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <div class="flex-center h-28px w-28px rd-8px bg-blue-500/12 text-blue-500">
          <SvgIcon icon="ph:git-branch-duotone" class="text-18px" />
        </div>
        <div>
          <div class="text-16px text-slate-800 font-700 leading-tight dark:text-slate-100">大数据处理全流程链路</div>
        </div>
      </div>

      <div class="flex items-center gap-8px text-12px">
        <span
          v-if="activeNode"
          class="inline-flex items-center gap-6px rd-full bg-blue-500/12 px-10px py-2px text-blue-600 font-500 dark:text-sky-300"
        >
          <span class="h-6px w-6px rd-full" :style="{ backgroundColor: activeNode.color }"></span>
          {{ activeNode.title }} · {{ activeNode.sub }}（{{ activeNode.metric }}）
        </span>
        <span v-else class="text-slate-400">悬停任意节点高亮上下游链路</span>
      </div>
    </div>

    <!-- 交互式全流程 SVG 泳道舞台 -->
    <div class="relative flex flex-1 items-center justify-center overflow-x-auto">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 352" class="h-full min-w-540px w-full select-none">
        <defs>
          <marker :id="arrowId" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M 0 1 L 8 5 L 0 9 z" fill="#38BDF8" />
          </marker>
          <marker
            :id="arrowActiveId"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M 0 1 L 8 5 L 0 9 z" fill="#60A5FA" />
          </marker>
        </defs>

        <!-- 外围治理管控屏障虚线框 -->
        <rect
          x="8"
          y="6"
          width="844"
          height="340"
          rx="16"
          fill="none"
          :stroke="themeStore.darkMode ? 'rgba(56, 189, 248, 0.25)' : 'rgba(37, 99, 235, 0.22)'"
          stroke-width="1.4"
          stroke-dasharray="6 5"
        />

        <!-- 4 列阶段泳道底衬 -->
        <g v-for="st in stages" :key="st.index">
          <rect
            :x="st.x"
            y="18"
            :width="st.w"
            height="284"
            rx="12"
            :fill="themeStore.darkMode ? 'rgba(255, 255, 255, 0.025)' : 'rgba(241, 245, 249, 0.65)'"
            :stroke="themeStore.darkMode ? 'rgba(255, 255, 255, 0.06)' : 'rgba(226, 232, 240, 0.85)'"
            stroke-width="1"
          />
          <circle :cx="st.x + 16" cy="36" r="3.5" :fill="st.color" />
          <text
            :x="st.x + 26"
            y="40"
            :fill="themeStore.darkMode ? '#e2e8f0' : '#1e293b'"
            font-size="12"
            font-weight="700"
          >
            {{ st.label }}
          </text>
          <text
            :x="st.x + st.w - 10"
            y="40"
            text-anchor="end"
            :fill="themeStore.darkMode ? 'rgba(148,163,184,0.55)' : 'rgba(100,116,139,0.6)'"
            font-size="9"
            font-weight="600"
          >
            {{ st.en }}
          </text>
        </g>

        <!-- 动态流光贝塞尔连线 -->
        <g>
          <path
            v-for="(edge, idx) in edges"
            :key="`${edge.from}-${edge.to}`"
            :d="getEdgePath(edge)"
            fill="none"
            :stroke="isEdgeActive(edge) ? (activeNodeId ? '#2563EB' : '#38BDF8') : '#94A3B8'"
            :stroke-opacity="isEdgeActive(edge) ? (activeNodeId ? 0.92 : 0.58) : 0.14"
            :stroke-width="isEdgeActive(edge) && activeNodeId ? 2.2 : 1.5"
            class="edge-flow"
            :style="{ animationDelay: `${(idx % 4) * -0.4}s` }"
            :marker-end="isEdgeActive(edge) && activeNodeId ? `url(#${arrowActiveId})` : `url(#${arrowId})`"
          />
        </g>

        <!-- 14 个核心节点卡片 -->
        <g
          v-for="node in nodes"
          :key="node.id"
          class="transition-opacity duration-200"
          :class="hasAuth(node.perm) ? 'cursor-pointer' : 'cursor-default'"
          :opacity="isNodeActive(node.id) ? 1 : 0.28"
          @mouseenter="activeNodeId = node.id"
          @mouseleave="activeNodeId = null"
          @click="handleNodeClick(node)"
        >
          <rect
            :x="node.x"
            :y="node.y"
            :width="node.w"
            :height="node.h"
            rx="9"
            :fill="themeStore.darkMode ? '#142038' : '#FFFFFF'"
            :stroke="
              activeNodeId === node.id
                ? themeStore.darkMode
                  ? node.darkColor
                  : node.color
                : `${themeStore.darkMode ? node.darkColor : node.color}66`
            "
            :stroke-width="activeNodeId === node.id ? 2 : 1.2"
          />
          <!-- 左侧色条 -->
          <rect
            :x="node.x + 1"
            :y="node.y + 8"
            width="3.5"
            :height="node.h - 16"
            rx="2"
            :fill="themeStore.darkMode ? node.darkColor : node.color"
          />
          <text
            :x="node.x + 13"
            :y="node.y + (node.h > 50 ? 22 : 19)"
            :fill="themeStore.darkMode ? '#f1f5f9' : '#0f172a'"
            font-size="12"
            font-weight="700"
          >
            {{ node.title }}
          </text>
          <text
            :x="node.x + 13"
            :y="node.y + (node.h > 50 ? 41 : 36)"
            :fill="themeStore.darkMode ? '#94a3b8' : '#64748b'"
            font-size="10"
          >
            {{ node.sub }}
          </text>
          <text
            :x="node.x + node.w - 10"
            :y="node.y + (node.h > 50 ? 22 : 19)"
            text-anchor="end"
            :fill="themeStore.darkMode ? node.darkColor : node.color"
            font-size="10"
            font-weight="600"
          >
            {{ node.metric }}
          </text>
        </g>

        <!-- 底部管控屏障徽标带 -->
        <rect
          x="210"
          y="314"
          width="440"
          height="24"
          rx="12"
          :fill="themeStore.darkMode ? 'rgba(37, 99, 235, 0.22)' : 'rgba(239, 246, 255, 0.95)'"
          :stroke="themeStore.darkMode ? 'rgba(96, 165, 250, 0.35)' : 'rgba(147, 197, 253, 0.7)'"
          stroke-width="1"
        />
        <text
          x="430"
          y="330"
          text-anchor="middle"
          :fill="themeStore.darkMode ? '#93c5fd' : '#1d4ed8'"
          font-size="11"
          font-weight="600"
          letter-spacing="1.2"
        >
          全流程数据治理管控屏障（标准规范 · 质量核查 · 资产血缘 · 安全合规）
        </text>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.edge-flow {
  stroke-dasharray: 5 4;
  animation: pipeDash 1.8s linear infinite;
}

@keyframes pipeDash {
  from {
    stroke-dashoffset: 18;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .edge-flow {
    animation: none;
  }
}
</style>
