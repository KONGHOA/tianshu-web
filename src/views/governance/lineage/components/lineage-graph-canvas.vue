<script setup lang="ts">
import { computed, markRaw, nextTick, ref, shallowRef, watch } from 'vue';
import { graphlib, layout as dagreLayout } from '@dagrejs/dagre';
import { type Edge, MarkerType, type Node, VueFlow, useVueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';
import '@vue-flow/minimap/dist/style.css';
import { toPng } from 'html-to-image';
import type { SelectOption } from 'naive-ui';
import { fetchGetLineageGraph, fetchParseLineageViews } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import LineageEdgeDrawer from './lineage-edge-drawer.vue';
import LineageEditDrawer from './lineage-edit-drawer.vue';
import LineageSqlParseModal from './lineage-sql-parse-modal.vue';
import LineageTableNode, { type LineageNodeCardData } from './lineage-table-node.vue';

defineOptions({ name: 'LineageGraphCanvas' });

interface Props {
  tableId?: CommonType.IdType | null;
  fqn?: string;
  objectType?: string;
  dsId?: CommonType.IdType | null;
  dsType?: string;
  dbName?: string;
  schemaName?: string;
  height?: string;
  editable?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  tableId: null,
  fqn: '',
  objectType: 'TABLE',
  dsId: null,
  dsType: '',
  dbName: '',
  schemaName: '',
  height: '620px',
  editable: true
});

const emit = defineEmits<{
  (e: 'drillTable', tableId: CommonType.IdType, dsId?: CommonType.IdType | null): void;
  (e: 'graphLoaded', graph: Api.Governance.LineageGraph): void;
}>();

const { hasAuth } = useAuth();
const flowId = `tianshu-lineage-${Math.random().toString(36).slice(2, 9)}`;
const { fitView } = useVueFlow(flowId);

const nodeTypes: Record<string, any> = {
  lineageTable: markRaw(LineageTableNode)
};

const canvasContainerRef = ref<HTMLElement | null>(null);
const loading = ref(false);
const parsingView = ref(false);
const exportingPng = ref(false);
const isFullscreen = ref(false);

const upstreamDepth = ref(2);
const downstreamDepth = ref(2);
const showColumns = ref(false);
const showSecurity = ref(true);
const showHealth = ref(true);

const activeTarget = ref<{ tableId?: CommonType.IdType | null; fqn?: string }>({
  tableId: props.tableId,
  fqn: props.fqn
});

const graphData = ref<Api.Governance.LineageGraph | null>(null);
const flowNodes = shallowRef<Node<LineageNodeCardData>[]>([]);
const flowEdges = shallowRef<Edge[]>([]);

const selectedColumnKey = ref('');
const highlightedColumnKeys = ref<Set<string>>(new Set());
const highlightedNodeIds = ref<Set<string>>(new Set());
const jumpTargetNodeId = ref<string | null>(null);

// 边详情抽屉
const edgeDrawerShow = ref(false);
const selectedEdge = ref<Api.Governance.LineageEdge | null>(null);

// 手工维护边抽屉
const editDrawerShow = ref(false);
const editAnchorNode = ref<Api.Governance.LineageNode | null>(null);
const editDefaultDirection = ref<'UPSTREAM' | 'DOWNSTREAM'>('DOWNSTREAM');

// SQL 在线解析弹窗
const sqlModalShow = ref(false);

const canEdit = computed(() => props.editable && hasAuth('governance:lineage:edit'));
const canParse = computed(() => hasAuth('governance:lineage:parse'));

const depthOptions: SelectOption[] = [
  { label: '1 层', value: 1 },
  { label: '2 层', value: 2 },
  { label: '3 层', value: 3 },
  { label: '4 层', value: 4 },
  { label: '5 层', value: 5 }
];

const nodeMap = computed(() => {
  const m = new Map<string, Api.Governance.LineageNode>();
  (graphData.value?.nodes || []).forEach(n => m.set(n.nodeId, n));
  return m;
});

const rootNode = computed(() => {
  if (!graphData.value) return null;
  return nodeMap.value.get(graphData.value.rootNodeId) || graphData.value.nodes[0] || null;
});

const isShiftedFocus = computed(() => {
  if (props.tableId && activeTarget.value.tableId) {
    return String(props.tableId) !== String(activeTarget.value.tableId);
  }
  if (props.fqn && activeTarget.value.fqn) {
    return props.fqn !== activeTarget.value.fqn;
  }
  return Boolean(activeTarget.value.fqn && !props.fqn && props.tableId && !activeTarget.value.tableId);
});

const jumpOptions = computed<SelectOption[]>(() =>
  (graphData.value?.nodes || []).map(n => ({
    label: n.displayName && n.displayName !== n.name ? `${n.name}（${n.displayName}）` : n.name,
    value: n.nodeId
  }))
);

const selectedEdgeFromNode = computed(() =>
  selectedEdge.value ? nodeMap.value.get(selectedEdge.value.fromNodeId) || null : null
);
const selectedEdgeToNode = computed(() =>
  selectedEdge.value ? nodeMap.value.get(selectedEdge.value.toNodeId) || null : null
);
const hasOfflineNodes = computed(() => (graphData.value?.nodes || []).some(n => n.entityStatus === 'OFFLINE'));

function buildColumnHighlight(startKey: string) {
  if (!startKey || !graphData.value) {
    highlightedColumnKeys.value = new Set();
    highlightedNodeIds.value = new Set();
    return;
  }

  // 构建列级双向邻接表，支持端到端高亮整条列级链路
  const forward = new Map<string, Set<string>>();
  const backward = new Map<string, Set<string>>();

  const addLink = (map: Map<string, Set<string>>, a: string, b: string) => {
    let set = map.get(a);
    if (!set) {
      set = new Set();
      map.set(a, set);
    }
    set.add(b);
  };

  for (const edge of graphData.value.edges) {
    for (const item of edge.columnsLineage || []) {
      const toName = item.toColumn?.columnName?.toLowerCase();
      if (!toName) continue;
      const toKey = `${edge.toNodeId}:${toName}`;
      for (const fromCol of item.fromColumns || []) {
        const fromName = fromCol.columnName?.toLowerCase();
        if (!fromName) continue;
        const fromKey = `${edge.fromNodeId}:${fromName}`;
        addLink(forward, fromKey, toKey);
        addLink(backward, toKey, fromKey);
      }
    }
  }

  const visited = new Set<string>([startKey]);
  const bfs = (adj: Map<string, Set<string>>) => {
    const queue = [startKey];
    const seen = new Set<string>([startKey]);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nxt of adj.get(cur) || []) {
        if (!seen.has(nxt)) {
          seen.add(nxt);
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
  };
  bfs(forward);
  bfs(backward);

  const nodes = new Set<string>();
  visited.forEach(k => {
    const splitIdx = k.lastIndexOf(':');
    if (splitIdx > 0) {
      nodes.add(k.slice(0, splitIdx));
    }
  });

  highlightedColumnKeys.value = visited;
  highlightedNodeIds.value = nodes;
}

function handleSelectColumn(nodeId: string, colName: string) {
  const key = `${nodeId}:${colName.toLowerCase()}`;
  if (selectedColumnKey.value === key) {
    selectedColumnKey.value = '';
    buildColumnHighlight('');
  } else {
    selectedColumnKey.value = key;
    buildColumnHighlight(key);
  }
  rebuildFlowElements(false);
}

function clearColumnSelection() {
  if (!selectedColumnKey.value) return;
  selectedColumnKey.value = '';
  buildColumnHighlight('');
  rebuildFlowElements(false);
}

function handleFocusNode(node: Api.Governance.LineageNode) {
  selectedColumnKey.value = '';
  buildColumnHighlight('');
  if (node.entityId && ['TABLE', 'VIEW'].includes(String(node.entityType))) {
    activeTarget.value = { tableId: node.entityId, fqn: '' };
  } else {
    activeTarget.value = { tableId: null, fqn: node.fqn };
  }
  loadGraph();
}

function handleResetFocus() {
  selectedColumnKey.value = '';
  buildColumnHighlight('');
  activeTarget.value = { tableId: props.tableId, fqn: props.fqn };
  loadGraph();
}

function handleExpandDirection(_node: Api.Governance.LineageNode, direction: 'UPSTREAM' | 'DOWNSTREAM') {
  if (direction === 'UPSTREAM') {
    upstreamDepth.value = Math.min(5, upstreamDepth.value + 1);
  } else {
    downstreamDepth.value = Math.min(5, downstreamDepth.value + 1);
  }
}

function handleOpenAddLineage(node: Api.Governance.LineageNode | null, direction: 'UPSTREAM' | 'DOWNSTREAM') {
  if (!node) return;
  editAnchorNode.value = node;
  editDefaultDirection.value = direction;
  editDrawerShow.value = true;
}

function handleOpenTableDetail(node: Api.Governance.LineageNode) {
  if (node.entityId && ['TABLE', 'VIEW'].includes(String(node.entityType))) {
    emit('drillTable', node.entityId, node.dsId);
  }
}

function getRenderedVisibleColumnSet(node: Api.Governance.LineageNode): Set<string> {
  const cols = node.columns || [];
  const lineageCols = cols.filter(c => c.hasLineage);
  const chosen = (lineageCols.length > 0 ? lineageCols : cols).slice(0, 12);
  return new Set(chosen.map(c => c.columnName.toLowerCase()));
}

function estimateNodeHeight(node: Api.Governance.LineageNode): number {
  const base =
    showSecurity.value && (node.recordSensitivityLevel || node.acquireModeCode || node.hasSecurityRisk) ? 124 : 98;
  if (!showColumns.value || !node.columns || node.columns.length === 0) {
    return base;
  }
  const lineageCount = node.columns.filter(c => c.hasLineage).length;
  const shownCount = Math.min(lineageCount > 0 ? lineageCount : node.columns.length, 12);
  return base + 42 + shownCount * 24;
}

function rebuildFlowElements(shouldFitView = true) {
  const g = graphData.value;
  if (!g) {
    flowNodes.value = [];
    flowEdges.value = [];
    return;
  }

  const dagreGraph = new graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: 'LR',
    nodesep: 42,
    ranksep: showColumns.value ? 156 : 124,
    marginx: 36,
    marginy: 36
  });

  const NODE_WIDTH = 276;
  const visibleColsByNode = new Map<string, Set<string>>();

  for (const n of g.nodes) {
    const h = estimateNodeHeight(n);
    dagreGraph.setNode(n.nodeId, { width: NODE_WIDTH, height: h });
    visibleColsByNode.set(n.nodeId, getRenderedVisibleColumnSet(n));
  }

  for (const e of g.edges) {
    if (dagreGraph.hasNode(e.fromNodeId) && dagreGraph.hasNode(e.toNodeId)) {
      dagreGraph.setEdge(e.fromNodeId, e.toNodeId);
    }
  }

  dagreLayout(dagreGraph);

  const hasColFilter = Boolean(selectedColumnKey.value);

  flowNodes.value = g.nodes.map(n => {
    const pos = dagreGraph.node(n.nodeId) || { x: 200, y: 160, height: 100 };
    const dimmed = hasColFilter && !highlightedNodeIds.value.has(n.nodeId);
    return {
      id: n.nodeId,
      type: 'lineageTable',
      position: {
        x: Math.round(pos.x - NODE_WIDTH / 2),
        y: Math.round(pos.y - (pos.height || 100) / 2)
      },
      data: {
        node: n,
        showColumns: showColumns.value,
        showSecurity: showSecurity.value,
        showHealth: showHealth.value,
        selectedColumnKey: selectedColumnKey.value,
        highlightedColumnKeys: highlightedColumnKeys.value,
        dimmed,
        editable: canEdit.value,
        onFocusNode: handleFocusNode,
        onExpandDirection: handleExpandDirection,
        onSelectColumn: handleSelectColumn,
        onAddLineage: handleOpenAddLineage,
        onOpenTableDetail: handleOpenTableDetail
      }
    };
  });

  const builtEdges: Edge[] = [];
  for (const e of g.edges) {
    const fromNodeObj = nodeMap.value.get(e.fromNodeId);
    const toNodeObj = nodeMap.value.get(e.toNodeId);
    const isOfflineEdge = fromNodeObj?.entityStatus === 'OFFLINE' || toNodeObj?.entityStatus === 'OFFLINE';
    const isRisk = showSecurity.value && Boolean(e.securityRisks && e.securityRisks.length > 0);
    const colItems = e.columnsLineage || [];
    const tableLabelParts: string[] = [];
    if (e.pipelineName) {
      tableLabelParts.push(e.pipelineName.length > 16 ? `${e.pipelineName.slice(0, 16)}…` : e.pipelineName);
    } else if (e.sourceType === 'VIEW_DDL') {
      tableLabelParts.push(e.pipelineType === 'MATERIALIZED_VIEW' ? '物化视图DDL' : '视图DDL');
    } else if (e.sourceType === 'MANUAL') {
      tableLabelParts.push('手工');
    } else if (e.sourceType === 'PROCESSING') {
      tableLabelParts.push('数据处理');
    } else if (e.sourceType === 'SQL_PARSE' || e.sourceType === 'DS_SQL_AST') {
      tableLabelParts.push('SQL');
    }
    if (colItems.length > 0) {
      tableLabelParts.push(`${colItems.length}列`);
    }
    if (isOfflineEdge) {
      tableLabelParts.push('悬空引用');
    }
    if (isRisk) {
      tableLabelParts.push('安全风险');
    }

    const dark = useThemeStore().darkMode;
    const baseStroke = isRisk
      ? dark
        ? '#fb7185'
        : '#f43f5e'
      : isOfflineEdge
        ? dark
          ? '#fbbf24'
          : '#f59e0b'
        : dark
          ? '#60a5fa'
          : '#0e42d2';
    const muteTableEdge = showColumns.value && colItems.length > 0;

    builtEdges.push({
      id: `tbl-${e.edgeId}-${e.fromNodeId}-${e.toNodeId}`,
      source: e.fromNodeId,
      target: e.toNodeId,
      sourceHandle: 'table-out',
      targetHandle: 'table-in',
      type: 'smoothstep',
      animated: isRisk && !muteTableEdge,
      label: tableLabelParts.join(' · '),
      labelStyle: {
        fontSize: '10px',
        fontWeight: isRisk || isOfflineEdge ? 700 : 500,
        fill: isRisk
          ? dark
            ? '#fda4af'
            : '#e11d48'
          : isOfflineEdge
            ? dark
              ? '#fcd34d'
              : '#b45309'
            : dark
              ? '#cbd5e1'
              : '#475569'
      },
      labelBgStyle: {
        fill: isRisk
          ? dark
            ? '#3a1924'
            : '#fff1f2'
          : isOfflineEdge
            ? dark
              ? '#322714'
              : '#fffbeb'
            : dark
              ? '#1e2432'
              : '#f8fafc',
        fillOpacity: 0.94
      },
      labelBgPadding: [6, 3],
      labelBgBorderRadius: 4,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: muteTableEdge ? (dark ? '#64748b' : '#94a3b8') : baseStroke,
        width: 16,
        height: 16
      },
      style: {
        stroke: muteTableEdge ? (dark ? '#475569' : '#cbd5e1') : baseStroke,
        strokeWidth: muteTableEdge ? 1.15 : isRisk ? 2.2 : 1.75,
        strokeDasharray: isRisk || isOfflineEdge || muteTableEdge ? '5 4' : undefined,
        opacity: hasColFilter ? 0.25 : muteTableEdge ? 0.6 : 0.92
      },
      data: { rawEdge: e }
    });

    if (showColumns.value && colItems.length > 0) {
      const fromVisible = visibleColsByNode.get(e.fromNodeId) || new Set<string>();
      const toVisible = visibleColsByNode.get(e.toNodeId) || new Set<string>();

      colItems.forEach((item, itemIdx) => {
        const toCol = item.toColumn?.columnName?.toLowerCase();
        if (!toCol) return;
        const toKey = `${e.toNodeId}:${toCol}`;
        const toHandle = toVisible.has(toCol) ? `col-in:${toCol}` : 'table-in';

        (item.fromColumns || []).forEach((fc, fcIdx) => {
          const fromCol = fc.columnName?.toLowerCase();
          if (!fromCol) return;
          const fromKey = `${e.fromNodeId}:${fromCol}`;
          const fromHandle = fromVisible.has(fromCol) ? `col-out:${fromCol}` : 'table-out';

          const isHighlighted =
            hasColFilter && highlightedColumnKeys.value.has(fromKey) && highlightedColumnKeys.value.has(toKey);
          const colStroke = isHighlighted ? '#0e42d2' : isRisk ? '#fb7185' : '#10b981';

          builtEdges.push({
            id: `col-${e.edgeId}-${itemIdx}-${fcIdx}-${fromCol}-${toCol}`,
            source: e.fromNodeId,
            target: e.toNodeId,
            sourceHandle: fromHandle,
            targetHandle: toHandle,
            type: 'smoothstep',
            animated: isHighlighted,
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: colStroke,
              width: 12,
              height: 12
            },
            style: {
              stroke: colStroke,
              strokeWidth: isHighlighted ? 2.4 : 1.35,
              opacity: hasColFilter ? (isHighlighted ? 1 : 0.14) : 0.82
            },
            data: { rawEdge: e }
          });
        });
      });
    }
  }

  flowEdges.value = builtEdges;

  if (shouldFitView) {
    nextTick(() => {
      setTimeout(() => {
        fitView({ padding: 0.22, maxZoom: 1.08, duration: 280 });
      }, 60);
    });
  }
}

async function loadGraph() {
  if (!activeTarget.value.tableId && !activeTarget.value.fqn) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetLineageGraph({
      tableId: activeTarget.value.tableId || undefined,
      fqn: activeTarget.value.fqn || undefined,
      upstreamDepth: upstreamDepth.value,
      downstreamDepth: downstreamDepth.value,
      includeColumns: true
    });
    if (!error && data) {
      graphData.value = data;
      emit('graphLoaded', data);
      if (selectedColumnKey.value) {
        buildColumnHighlight(selectedColumnKey.value);
      }
      rebuildFlowElements(true);
    }
  } finally {
    loading.value = false;
  }
}

function handleEdgeClick({ edge }: { edge: Edge }) {
  const raw = edge.data?.rawEdge as Api.Governance.LineageEdge | undefined;
  if (raw) {
    selectedEdge.value = raw;
    edgeDrawerShow.value = true;
  }
}

function handleJumpNode(nodeId: string | null) {
  if (!nodeId) return;
  fitView({ nodes: [nodeId], padding: 0.45, maxZoom: 1.1, duration: 350 });
}

async function handleParseCurrentView() {
  if (!activeTarget.value.tableId) return;
  parsingView.value = true;
  try {
    const { data, error } = await fetchParseLineageViews({ tableId: activeTarget.value.tableId });
    if (!error && data) {
      window.$message?.success(
        `视图解析完成：写入表级边 ${data.tableEdgesCreated} 条，字段级映射 ${data.columnEdgesCreated} 条`
      );
      await loadGraph();
    }
  } finally {
    parsingView.value = false;
  }
}

const themeStore = useThemeStore();

async function handleExportPng() {
  if (!canvasContainerRef.value) return;
  exportingPng.value = true;
  try {
    const dataUrl = await toPng(canvasContainerRef.value, {
      cacheBust: true,
      pixelRatio: 2,
      backgroundColor: themeStore.darkMode ? '#14171f' : '#ffffff'
    });
    const link = document.createElement('a');
    link.download = `tianshu-lineage-${rootNode.value?.name || 'graph'}.png`;
    link.href = dataUrl;
    link.click();
    window.$message?.success('已导出血缘拓扑高清 PNG');
  } catch {
    window.$message?.error('PNG 导出失败，请稍后重试');
  } finally {
    exportingPng.value = false;
  }
}

watch(
  () => [props.tableId, props.fqn] as const,
  ([nextTableId, nextFqn]) => {
    selectedColumnKey.value = '';
    buildColumnHighlight('');
    activeTarget.value = { tableId: nextTableId ?? null, fqn: nextFqn || '' };
    loadGraph();
  },
  { immediate: true }
);

watch([upstreamDepth, downstreamDepth], () => {
  loadGraph();
});

watch([showColumns, showSecurity, showHealth, () => themeStore.darkMode], () => {
  rebuildFlowElements(showColumns.value);
});

function handleFitCanvas() {
  fitView({ padding: 0.2, maxZoom: 1.1, duration: 240 });
}

defineExpose({ reload: loadGraph });
</script>

<template>
  <div
    class="flex flex-col gap-10px"
    :class="isFullscreen ? 'fixed inset-0 z-1000 bg-white p-14px dark:bg-#181a20' : ''"
  >
    <!-- 顶部专业血缘操控条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-slate-200/70 bg-slate-50/90 px-12px py-8px dark:border-white/8 dark:bg-white/4"
    >
      <div class="flex flex-wrap items-center gap-10px">
        <div class="flex items-center gap-5px text-12px text-slate-600 dark:text-slate-300">
          <span>上游</span>
          <NSelect v-model:value="upstreamDepth" size="tiny" :options="depthOptions" class="shrink-0 !w-72px" />
          <span>下游</span>
          <NSelect v-model:value="downstreamDepth" size="tiny" :options="depthOptions" class="shrink-0 !w-72px" />
        </div>

        <NDivider vertical class="!mx-0" />

        <div class="flex flex-wrap items-center gap-10px text-12px">
          <label class="flex cursor-pointer items-center gap-5px">
            <NSwitch v-model:value="showColumns" size="small" />
            <span>字段级血缘</span>
          </label>
          <label class="flex cursor-pointer items-center gap-5px">
            <NSwitch v-model:value="showSecurity" size="small" />
            <span>敏感级别透视</span>
          </label>
          <label class="flex cursor-pointer items-center gap-5px">
            <NSwitch v-model:value="showHealth" size="small" />
            <span>健康与异常态</span>
          </label>
        </div>

        <NSelect
          v-if="jumpOptions.length > 1"
          v-model:value="jumpTargetNodeId"
          size="tiny"
          filterable
          clearable
          :options="jumpOptions"
          placeholder="图内快跳节点..."
          class="shrink-0 !w-170px"
          @update:value="handleJumpNode"
        />

        <NButton v-if="isShiftedFocus" size="tiny" type="info" secondary @click="handleResetFocus">
          回到初始聚焦表
        </NButton>
        <NButton v-if="selectedColumnKey" size="tiny" type="warning" secondary @click="clearColumnSelection">
          清除字段高亮
        </NButton>
      </div>

      <div class="flex flex-wrap items-center gap-6px">
        <NButton
          v-if="canEdit && rootNode"
          size="tiny"
          type="primary"
          secondary
          @click="handleOpenAddLineage(rootNode, 'DOWNSTREAM')"
        >
          <template #icon>
            <icon-carbon-add class="text-13px" />
          </template>
          手工建边
        </NButton>

        <NButton v-if="canParse" size="tiny" secondary @click="sqlModalShow = true">
          <template #icon>
            <icon-carbon-code class="text-13px" />
          </template>
          SQL 解析
        </NButton>

        <NButton
          v-if="
            canParse &&
            (objectType === 'VIEW' ||
              objectType === 'MATERIALIZED_VIEW' ||
              rootNode?.entityType === 'VIEW' ||
              rootNode?.objectType === 'MATERIALIZED_VIEW') &&
            activeTarget.tableId
          "
          size="tiny"
          type="info"
          secondary
          :loading="parsingView"
          @click="handleParseCurrentView"
        >
          <template #icon>
            <icon-carbon-flash class="text-13px" />
          </template>
          解析视图血缘
        </NButton>

        <NButton size="tiny" secondary @click="handleFitCanvas">
          <template #icon>
            <icon-carbon-center-to-fit class="text-13px" />
          </template>
          适配画布
        </NButton>

        <NButton size="tiny" secondary :loading="exportingPng" @click="handleExportPng">
          <template #icon>
            <icon-carbon-download class="text-13px" />
          </template>
          导出 PNG
        </NButton>

        <NButton size="tiny" quaternary @click="isFullscreen = !isFullscreen">
          <template #icon>
            <icon-carbon-minimize v-if="isFullscreen" class="text-14px" />
            <icon-carbon-maximize v-else class="text-14px" />
          </template>
        </NButton>

        <NButton size="tiny" quaternary :loading="loading" @click="loadGraph">
          <template #icon>
            <icon-carbon-renew class="text-14px" />
          </template>
        </NButton>
      </div>
    </div>

    <!-- 主血缘画布容器 -->
    <div
      ref="canvasContainerRef"
      class="lineage-canvas-shell relative w-full overflow-hidden rd-10px border border-slate-200/80 bg-slate-50/50 dark:border-white/10 dark:bg-#14171f"
      :class="{ 'is-dark': themeStore.darkMode }"
      :style="{ height: isFullscreen ? 'calc(100vh - 96px)' : height }"
    >
      <NSpin :show="loading" class="h-full w-full" content-class="h-full w-full">
        <VueFlow
          :id="flowId"
          v-model:nodes="flowNodes"
          v-model:edges="flowEdges"
          :node-types="nodeTypes"
          :min-zoom="0.2"
          :max-zoom="2"
          :fit-view-on-init="true"
          class="h-full w-full"
          @edge-click="handleEdgeClick"
          @pane-click="clearColumnSelection"
        >
          <Background :gap="18" :size="1" :pattern-color="themeStore.darkMode ? '#334155' : '#cbd5e1'" />
          <Controls position="bottom-left" />
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            :mask-color="themeStore.darkMode ? 'rgba(15, 23, 42, 0.72)' : 'rgba(241, 245, 249, 0.72)'"
            :node-color="themeStore.darkMode ? '#3b82f6' : '#cbd5e1'"
          />
        </VueFlow>
      </NSpin>

      <!-- 左上角紧凑统计与图例徽标条 -->
      <div
        v-if="graphData"
        class="pointer-events-none absolute left-12px top-12px z-10 flex flex-wrap items-center gap-6px rd-8px border border-slate-200/80 bg-white/92 px-10px py-5px text-11px text-slate-600 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-#1e2128/92 dark:text-slate-300"
      >
        <span>
          节点
          <strong>{{ graphData.totalNodes }}</strong>
        </span>
        <span>·</span>
        <span>
          表边
          <strong>{{ graphData.totalEdges }}</strong>
        </span>
        <span>·</span>
        <span>
          列映射
          <strong>{{ graphData.totalColumnEdges }}</strong>
        </span>
        <span v-if="graphData.hiddenNodes > 0" class="text-amber-600 font-600">
          · 已裁剪 {{ graphData.hiddenNodes }} 节点（防炸图）
        </span>
        <span class="ml-6px inline-flex items-center gap-4px">
          <i class="h-8px w-8px inline-block rd-full bg-emerald-500" />
          上游
        </span>
        <span class="inline-flex items-center gap-4px">
          <i class="h-8px w-8px inline-block rd-full bg-primary" />
          当前
        </span>
        <span class="inline-flex items-center gap-4px">
          <i class="h-8px w-8px inline-block rd-full bg-amber-500" />
          下游
        </span>
        <span v-if="showSecurity" class="inline-flex items-center gap-4px">
          <i class="h-8px w-8px inline-block rd-full bg-rose-500" />
          安全风险
        </span>
        <span v-if="hasOfflineNodes" class="inline-flex items-center gap-4px text-rose-600 font-600 dark:text-rose-400">
          <i class="h-8px w-8px inline-block rd-full border border-rose-500 border-dashed bg-rose-100" />
          上游已下线
        </span>
      </div>

      <!-- 孤表无血缘友好引导浮层 -->
      <div
        v-if="!loading && graphData && graphData.edges.length === 0"
        class="absolute bottom-14px left-1/2 z-10 flex items-center gap-10px rd-8px border border-sky-200/90 bg-white/95 px-14px py-8px text-12px text-slate-600 shadow-md -translate-x-1/2 dark:border-sky-500/30 dark:bg-#1e2128/95 dark:text-slate-300"
      >
        <icon-carbon-flow-data class="text-16px text-primary" />
        <span>当前表暂未建立上下游血缘关系，可通过右上角「手工建边」或「SQL 解析」快速构建。</span>
      </div>
    </div>

    <!-- 抽屉与弹窗 -->
    <LineageEdgeDrawer
      v-model:show="edgeDrawerShow"
      :edge="selectedEdge"
      :from-node="selectedEdgeFromNode"
      :to-node="selectedEdgeToNode"
      @deleted="loadGraph"
    />

    <LineageEditDrawer
      v-model:show="editDrawerShow"
      :anchor-node="editAnchorNode"
      :default-direction="editDefaultDirection"
      @saved="loadGraph"
    />

    <LineageSqlParseModal
      v-model:show="sqlModalShow"
      :default-ds-id="dsId || rootNode?.dsId"
      :default-ds-type="dsType || rootNode?.dsType"
      :default-db-name="dbName || rootNode?.dbName"
      :default-schema-name="schemaName || rootNode?.schemaName"
      @committed="loadGraph"
    />
  </div>
</template>

<style scoped>
.lineage-canvas-shell.is-dark :deep(.vue-flow__minimap) {
  background-color: #161922;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.4);
}

.lineage-canvas-shell.is-dark :deep(.vue-flow__controls) {
  background-color: #1c202a;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.4);
}

.lineage-canvas-shell.is-dark :deep(.vue-flow__controls-button) {
  background-color: #1c202a;
  color: #cbd5e1;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  fill: #cbd5e1;
}

.lineage-canvas-shell.is-dark :deep(.vue-flow__controls-button:hover) {
  background-color: #293040;
  color: #f8fafc;
  fill: #f8fafc;
}

.lineage-canvas-shell.is-dark :deep(.vue-flow__controls-button svg) {
  fill: currentColor;
}
</style>
