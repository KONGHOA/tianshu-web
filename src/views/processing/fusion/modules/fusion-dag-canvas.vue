<script setup lang="ts">
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { graphlib, layout as dagreLayout } from '@dagrejs/dagre';
import { type Edge, MarkerType, type Node, VueFlow, useVueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';
import '@vue-flow/minimap/dist/style.css';
import {
  NButton,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NEmpty,
  NInput,
  NInputNumber,
  NPopover,
  NSelect,
  NSpin,
  NSwitch,
  NTabPane,
  NTabs,
  NTag
} from 'naive-ui';
import type { DropdownOption } from 'naive-ui';
import {
  fetchDryRunThemeBranchSql,
  fetchGetThemeBranchLog,
  fetchGetThemeDagStatus,
  fetchPreviewThemeBranchSql,
  fetchPreviewThemeMergeSql,
  fetchRunThemeDag,
  fetchToggleThemeBranch,
  fetchUpdateThemeBranchRoles,
  fetchUpdateThemeBranchSql,
  fetchUpdateThemeDagConfig
} from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';
import FusionDagNode, { type FusionDagNodeData } from './fusion-dag-node.vue';

defineOptions({ name: 'FusionDagCanvas' });

interface Props {
  task: Api.Processing.ProcTask;
  targetColumns: Api.Processing.ProcTaskColumn[];
  branches: Api.Processing.ProcFusionBranch[];
  cells: Api.Processing.ProcFusionCell[];
  ddlReady?: boolean;
  canEdit: boolean;
  canRun: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'openDiscover'): void;
  (e: 'openDdl'): void;
  (e: 'openSchedule'): void;
  (e: 'editBranchInMatrix', branch: Api.Processing.ProcFusionBranch): void;
  (e: 'openBranchJoin', branch: Api.Processing.ProcFusionBranch): void;
  (e: 'removeBranch', branch: Api.Processing.ProcFusionBranch): void;
  (e: 'refreshTask'): void;
}>();

const themeStore = useThemeStore();
const flowId = `tianshu-theme-dag-${Math.random().toString(36).slice(2, 8)}`;
const { fitView } = useVueFlow(flowId);

const nodeTypes: Record<string, any> = {
  fusionDagNode: markRaw(FusionDagNode)
};

// DAG 布局与并发池配置
const layoutMode = ref<'GRID_BUS' | 'GROUP_COLLAPSE' | 'DAGRE'>('GRID_BUS');
const gridCols = ref(6);
const maxParallelBranches = ref(6);
const maxPerDatasource = ref(2);
const barrierPolicy = ref<'ALL_SUCCESS' | 'PARTIAL_ALLOW' | 'EVENT_INCREMENTAL'>('ALL_SUCCESS');
const savedPositions = ref<Record<string, { x: number; y: number }>>({});
const expandedDomains = ref<Set<string>>(new Set());

// 筛选与探索树状态
const statusFilter = ref<'ALL' | 'FAILED' | 'RUNNING' | 'SUCCESS' | 'DISABLED'>('ALL');
const treeKeyword = ref('');
const selectedBranchCode = ref<string | null>(null);

// 运行态数据与 SSE 增量补丁
const loadingStatus = ref(false);
const runningDag = ref(false);
const dagStatus = ref<Api.Processing.ThemeDagStatus | null>(null);
const liveNodePatch = ref<Record<string, Partial<Api.Processing.ProcThemeBranchInstance>>>({});

// 右键菜单状态
const ctxMenuShow = ref(false);
const ctxMenuX = ref(0);
const ctxMenuY = ref(0);
const ctxBranch = ref<Api.Processing.ProcFusionBranch | null>(null);

// 720px 右侧源表节点 SQL 工作室、多角色与日志抽屉
const inspectorShow = ref(false);
const inspectorTab = ref<'sql' | 'config' | 'log'>('sql');
const inspectedBranch = ref<Api.Processing.ProcFusionBranch | null>(null);
const loadingBranchLog = ref(false);
const branchLogDetail = ref<Api.Processing.ProcThemeBranchInstance | null>(null);
const savingBranchMeta = ref(false);
const editWeight = ref(60);
const editDomain = ref('');
const editRoleSlots = ref<Array<Record<string, any>>>([]);

// 源表节点 SQL 预览 / 自定义纯 SELECT 编辑 / 20 行试跑状态
const loadingBranchSql = ref(false);
const savingBranchSql = ref(false);
const dryRunningBranchSql = ref(false);
const branchSqlPreview = ref<Api.Processing.ThemeBranchSqlPreview | null>(null);
const editNodeType = ref<'SOURCE_EXTRACT' | 'CUSTOM_SQL'>('SOURCE_EXTRACT');
const editCustomSql = ref('');
const showFullWrappedSql = ref(false);
const branchSqlDryRun = ref<Api.Processing.DryRunResult | null>(null);

// Stage 2 主题汇聚节点详情抽屉状态（双击 MERGE 节点打开）
const mergeInspectorShow = ref(false);
const loadingMergePreview = ref(false);
const mergePreview = ref<Api.Processing.ThemeMergeSqlPreview | null>(null);
const selectedNodeId = ref<string | null>(null);

const flowNodes = shallowRef<Node<FusionDagNodeData>[]>([]);
const flowEdges = shallowRef<Edge[]>([]);

const barrierPolicyOptions = [
  { label: '严控全成功汇聚（1 表失败阻断汇聚）', value: 'ALL_SUCCESS' },
  { label: '允许局部容错汇聚（失败表入重试队列）', value: 'PARTIAL_ALLOW' },
  { label: '上游事件驱动单源增量局部合并', value: 'EVENT_INCREMENTAL' }
];

// 从 task.dagLayoutJson 水合布局与并发设置
function hydrateLayoutFromTask() {
  const cfg = props.task.dagLayoutJson || {};
  if (cfg.layoutMode === 'GRID_BUS' || cfg.layoutMode === 'GROUP_COLLAPSE' || cfg.layoutMode === 'DAGRE') {
    layoutMode.value = cfg.layoutMode;
  } else {
    layoutMode.value = props.branches.length > 40 ? 'GROUP_COLLAPSE' : 'GRID_BUS';
  }
  gridCols.value = Number(cfg.gridCols || 6);
  maxParallelBranches.value = Number(cfg.maxParallelBranches || 6);
  maxPerDatasource.value = Number(cfg.maxPerDatasource || 2);
  if (cfg.barrierPolicy === 'PARTIAL_ALLOW' || cfg.barrierPolicy === 'EVENT_INCREMENTAL') {
    barrierPolicy.value = cfg.barrierPolicy;
  } else {
    barrierPolicy.value = 'ALL_SUCCESS';
  }
  savedPositions.value = cfg.nodePositions && typeof cfg.nodePositions === 'object' ? { ...cfg.nodePositions } : {};
}

// 合并静态 branch + 最近执行实例 + SSE 实时补丁
function resolveBranchRuntime(br: Api.Processing.ProcFusionBranch) {
  const inst = dagStatus.value?.branchInstances?.find(
    i =>
      i.nodeStage === 'STAGE1_EXTRACT' &&
      ((br.branchId && String(i.branchId) === String(br.branchId)) || i.branchCode === br.branchCode)
  );
  const patch = liveNodePatch.value[br.branchCode] || {};
  return {
    status: patch.status || inst?.status || br.lastRunStatus || '',
    durationMs: patch.durationMs ?? inst?.durationMs ?? br.lastRunDurationMs ?? 0,
    rowCount: patch.targetRowCount ?? inst?.targetRowCount ?? br.lastRunRows ?? 0,
    errorMessage: patch.errorMessage ?? inst?.errorMessage ?? br.lastErrorMsg ?? ''
  };
}

function resolveMergeRuntime() {
  const patch = liveNodePatch.value.THEME_MERGE || {};
  return {
    status: patch.status || dagStatus.value?.mergeStatus || props.task.lastRunStatus || '',
    durationMs: patch.durationMs ?? dagStatus.value?.mergeDurationMs ?? 0,
    rowCount: patch.targetRowCount ?? dagStatus.value?.mergeRowCount ?? 0,
    errorMessage: patch.errorMessage ?? dagStatus.value?.mergeErrorMessage ?? ''
  };
}

function resolveMappedRatio(br: Api.Processing.ProcFusionBranch) {
  const activeCols = props.targetColumns.filter(c => c.included !== '0' && c.isPublicCol !== '1');
  if (!activeCols.length) return '';
  const mapped = props.cells.filter(
    c =>
      ((br.branchId && String(c.branchId) === String(br.branchId)) || c.branchCode === br.branchCode) &&
      c.mappingMode &&
      c.mappingMode !== 'UNMAPPED' &&
      c.mappingMode !== 'NULL_VAL'
  ).length;
  return `${Math.min(mapped, activeCols.length)}/${activeCols.length}`;
}

// 统计计数
const summaryCounts = computed(() => {
  let success = 0;
  let running = 0;
  let failed = 0;
  let disabled = 0;
  for (const br of props.branches) {
    if (br.enabled === '0') {
      disabled++;
      continue;
    }
    const st = resolveBranchRuntime(br).status.toUpperCase();
    if (st === 'SUCCESS' || st === 'REUSED') success++;
    else if (st === 'RUNNING' || st === 'WAITING') running++;
    else if (st === 'FAILED') failed++;
  }
  return { total: props.branches.length, success, running, failed, disabled };
});

// 按来源域分组（供左侧探索树与按域折叠视图复用）
const groupedByDomain = computed(() => {
  const kw = treeKeyword.value.trim().toLowerCase();
  const map = new Map<string, Api.Processing.ProcFusionBranch[]>();
  for (const br of props.branches) {
    const dom = br.sourceDomainLabel?.trim() || br.mainDsName?.trim() || '标准来源域';
    if (
      kw &&
      !br.branchName.toLowerCase().includes(kw) &&
      !br.mainTableName.toLowerCase().includes(kw) &&
      !dom.toLowerCase().includes(kw)
    ) {
      continue;
    }
    if (!map.has(dom)) map.set(dom, []);
    map.get(dom)!.push(br);
  }
  return Array.from(map.entries()).map(([domain, list]) => {
    let ok = 0;
    let run = 0;
    let fail = 0;
    for (const b of list) {
      const st = resolveBranchRuntime(b).status.toUpperCase();
      if (st === 'SUCCESS' || st === 'REUSED') ok++;
      else if (st === 'RUNNING') run++;
      else if (st === 'FAILED') fail++;
    }
    return { domain, list, total: list.length, success: ok, running: run, failed: fail };
  });
});

function matchesStatusFilter(br: Api.Processing.ProcFusionBranch) {
  if (statusFilter.value === 'ALL') return true;
  if (statusFilter.value === 'DISABLED') return br.enabled === '0';
  const st = resolveBranchRuntime(br).status.toUpperCase();
  if (statusFilter.value === 'FAILED') return st === 'FAILED';
  if (statusFilter.value === 'RUNNING') return st === 'RUNNING' || st === 'WAITING';
  if (statusFilter.value === 'SUCCESS') return st === 'SUCCESS' || st === 'REUSED';
  return true;
}

// 核心构图函数：支持 6 列网格总线（超越参考图、零假串行边）、按来源域折叠、Dagre 层次拓扑
function rebuildGraph() {
  const nodes: Node<FusionDagNodeData>[] = [];
  const edges: Edge[] = [];
  const edgeStroke = themeStore.darkMode ? '#475569' : '#94a3b8';

  const startId = 'node_start';
  const mergeId = 'node_merge';

  const mergeRt = resolveMergeRuntime();
  const scheduleSummary = (() => {
    if (props.task.scheduleStatus === 'ONLINE' && props.task.cronExpr) return '定时调度中';
    if (barrierPolicy.value === 'EVENT_INCREMENTAL') return '上游事件驱动';
    if (props.task.triggerMode === 'CRON' && props.task.cronExpr) return '定时待上线';
    return '手动触发';
  })();

  const writeModeLabel = (() => {
    const wm = props.task.writeMode || 'PARTITION_OVERWRITE';
    const pm = String(props.task.fusionConfigJson?.targetPartitionMode || 'AUTO_ROUTE').toUpperCase();
    if (wm === 'FULL_OVERWRITE') return '全量覆盖 · 敏感级就高';
    if (wm === 'INCREMENTAL_APPEND') return '追加合并 · 敏感级就高';
    if (pm === 'AUTO_DYNAMIC') return '动态分区覆写(*) · 就高';
    if (pm === 'EXPLICIT')
      return `分区覆写(${props.task.fusionConfigJson?.targetPartitionExpr || 'p${biz_date_compact}'})`;
    return '自动路由/主键合并 · 就高';
  })();

  const startNode: Node<FusionDagNodeData> = {
    id: startId,
    type: 'fusionDagNode',
    position: { x: 0, y: 0 },
    data: {
      kind: 'START',
      title: '主题编排触发入口',
      maxParallelBranches: maxParallelBranches.value,
      maxPerDatasource: maxPerDatasource.value,
      scheduleSummary,
      selected: selectedNodeId.value === startId
    }
  };

  const mergeNode: Node<FusionDagNodeData> = {
    id: mergeId,
    type: 'fusionDagNode',
    position: { x: 0, y: 0 },
    data: {
      kind: 'MERGE',
      title: '主题汇聚与裁决',
      subtitle: `${props.task.targetDbName ? `${props.task.targetDbName}.` : ''}${props.task.targetTableName || '待建目标表'}`,
      status: mergeRt.status,
      durationMs: mergeRt.durationMs,
      rowCount: mergeRt.rowCount,
      errorMessage: mergeRt.errorMessage,
      barrierPolicy: barrierPolicy.value,
      targetTableReady: Boolean(props.ddlReady),
      writeModeLabel,
      selected: selectedNodeId.value === mergeId
    }
  };

  // 构建中间层节点（按域折叠 OR 展开全部源表节点）
  const middleNodes: Node<FusionDagNodeData>[] = [];
  if (layoutMode.value === 'GROUP_COLLAPSE') {
    for (const grp of groupedByDomain.value) {
      if (expandedDomains.value.has(grp.domain)) {
        for (const br of grp.list) {
          middleNodes.push(buildSourceNode(br, grp.domain));
        }
      } else {
        const gId = `group_${grp.domain}`;
        const dimmed =
          (statusFilter.value === 'FAILED' && grp.failed === 0) ||
          (statusFilter.value === 'RUNNING' && grp.running === 0);
        middleNodes.push({
          id: gId,
          type: 'fusionDagNode',
          position: { x: 0, y: 0 },
          data: {
            kind: 'DOMAIN_GROUP',
            title: grp.domain,
            domainLabel: grp.domain,
            groupTotal: grp.total,
            groupSuccess: grp.success,
            groupRunning: grp.running,
            groupFailed: grp.failed,
            dimmed
          }
        });
      }
    }
  } else {
    // 按来源域有序排列，使同一域源表自然聚拢在相邻网格位置
    for (const grp of groupedByDomain.value) {
      for (const br of grp.list) {
        middleNodes.push(buildSourceNode(br, grp.domain));
      }
    }
  }

  // 计算坐标布局
  if (layoutMode.value === 'DAGRE') {
    const g = new graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({ rankdir: 'TB', nodesep: 28, ranksep: 68 });
    g.setNode(startId, { width: 280, height: 54 });
    g.setNode(mergeId, { width: 300, height: 86 });
    for (const mn of middleNodes) {
      g.setNode(mn.id, { width: mn.data?.kind === 'DOMAIN_GROUP' ? 264 : 224, height: 80 });
      g.setEdge(startId, mn.id);
      g.setEdge(mn.id, mergeId);
    }
    dagreLayout(g);
    const sp = g.node(startId);
    startNode.position = { x: sp.x - 140, y: sp.y - 27 };
    const mp = g.node(mergeId);
    mergeNode.position = { x: mp.x - 150, y: mp.y - 43 };
    for (const mn of middleNodes) {
      const p = g.node(mn.id);
      mn.position = savedPositions.value[mn.id] || { x: p.x - 112, y: p.y - 40 };
    }
  } else {
    // 6 列规整网格总线排布（视觉整齐度超越参考图，且零虚假串行依赖边）
    const cols = Math.max(1, Math.min(8, layoutMode.value === 'GROUP_COLLAPSE' ? 4 : gridCols.value));
    const cardW = layoutMode.value === 'GROUP_COLLAPSE' ? 280 : 244;
    const cardH = 104;
    const effectiveCols = Math.min(cols, Math.max(1, middleNodes.length));
    const totalW = effectiveCols * cardW;
    const rows = Math.max(1, Math.ceil(middleNodes.length / effectiveCols));

    startNode.position = { x: totalW / 2 - 140, y: 16 };
    middleNodes.forEach((mn, idx) => {
      const col = idx % effectiveCols;
      const row = Math.floor(idx / effectiveCols);
      mn.position = savedPositions.value[mn.id] || {
        x: col * cardW + 10,
        y: 124 + row * cardH
      };
    });
    mergeNode.position = {
      x: totalW / 2 - 150,
      y: 124 + rows * cardH + 46
    };
  }

  nodes.push(startNode, ...middleNodes, mergeNode);

  // 构建正交束状连线（全部逻辑并行，单表失败绝不阻塞其他源表）
  for (const mn of middleNodes) {
    const isErr = mn.data?.status === 'FAILED' || (mn.data?.groupFailed || 0) > 0;
    const isRun = mn.data?.status === 'RUNNING' || (mn.data?.groupRunning || 0) > 0;
    const isDim = Boolean(mn.data?.dimmed);
    const strokeColor = isErr ? '#f43f5e' : isRun ? '#0ea5e9' : edgeStroke;

    edges.push({
      id: `e_start_${mn.id}`,
      source: startId,
      target: mn.id,
      type: 'smoothstep',
      animated: isRun,
      style: { stroke: strokeColor, strokeWidth: isErr || isRun ? 1.8 : 1.1, opacity: isDim ? 0.16 : 0.72 },
      markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: strokeColor }
    });
    edges.push({
      id: `e_${mn.id}_merge`,
      source: mn.id,
      target: mergeId,
      type: 'smoothstep',
      animated: isRun,
      style: { stroke: strokeColor, strokeWidth: isErr || isRun ? 1.8 : 1.1, opacity: isDim ? 0.16 : 0.72 },
      markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: strokeColor }
    });
  }

  flowNodes.value = nodes;
  flowEdges.value = edges;
}

function buildSourceNode(br: Api.Processing.ProcFusionBranch, domainLabel: string): Node<FusionDagNodeData> {
  const rt = resolveBranchRuntime(br);
  const roleCount = Array.isArray(br.roleSlotsJson) ? br.roleSlotsJson.filter(s => s && s.enabled !== false).length : 1;
  return {
    id: `br_${br.branchCode}`,
    type: 'fusionDagNode',
    position: { x: 0, y: 0 },
    data: {
      kind: 'SOURCE',
      title: br.branchName || br.mainTableName,
      subtitle: br.mainTableName,
      branchId: br.branchId,
      branchCode: br.branchCode,
      nodeType: br.nodeType || 'SOURCE_EXTRACT',
      dsType: br.mainDsName?.toLowerCase().includes('pg') ? 'postgresql' : 'doris',
      domainLabel,
      roleCount: Math.max(1, roleCount),
      roleLabel: br.roleDqLabel || '主实体',
      mappedRatio: resolveMappedRatio(br),
      authorityWeight: br.authorityWeight ?? 60,
      enabled: br.enabled !== '0',
      status: rt.status,
      durationMs: rt.durationMs,
      rowCount: rt.rowCount,
      errorMessage: rt.errorMessage,
      dimmed: !matchesStatusFilter(br),
      selected: selectedBranchCode.value === br.branchCode
    }
  };
}

function handleToggleGroup(domainLabel: string) {
  const next = new Set(expandedDomains.value);
  if (next.has(domainLabel)) next.delete(domainLabel);
  else next.add(domainLabel);
  expandedDomains.value = next;
  rebuildGraph();
}

function handleFocusBranchFromTree(br: Api.Processing.ProcFusionBranch) {
  selectedBranchCode.value = br.branchCode;
  if (layoutMode.value === 'GROUP_COLLAPSE') {
    const dom = br.sourceDomainLabel?.trim() || br.mainDsName?.trim() || '标准来源域';
    if (!expandedDomains.value.has(dom)) {
      const next = new Set(expandedDomains.value);
      next.add(dom);
      expandedDomains.value = next;
    }
  }
  rebuildGraph();
  nextTick(() => {
    fitView({ nodes: [`br_${br.branchCode}`], duration: 350, padding: 0.9 });
  });
}

function handleNodeClick({ node }: { node: Node<FusionDagNodeData> }) {
  ctxMenuShow.value = false;
  if (node.data?.kind === 'DOMAIN_GROUP') {
    handleToggleGroup(node.data.domainLabel || node.data.title);
    return;
  }
  selectedNodeId.value = node.id;
  selectedBranchCode.value = node.data?.kind === 'SOURCE' ? (node.data.branchCode ?? null) : null;
  rebuildGraph();
}

function handleNodeDoubleClick({ node }: { node: Node<FusionDagNodeData> }) {
  ctxMenuShow.value = false;
  if (node.data?.kind === 'DOMAIN_GROUP') {
    handleToggleGroup(node.data.domainLabel || node.data.title);
    return;
  }
  if (node.data?.kind === 'START') {
    emit('openSchedule');
    return;
  }
  if (node.data?.kind === 'MERGE') {
    openMergeInspector();
    return;
  }
  if (node.data?.kind === 'SOURCE' && node.data.branchCode) {
    const br = props.branches.find(b => b.branchCode === node.data!.branchCode);
    if (br) openBranchInspector(br, 'sql');
  }
}

async function openMergeInspector() {
  selectedNodeId.value = 'node_merge';
  mergeInspectorShow.value = true;
  if (!props.task.taskId) return;
  loadingMergePreview.value = true;
  try {
    const res = await fetchPreviewThemeMergeSql(props.task.taskId);
    if (!res.error && res.data) {
      mergePreview.value = res.data;
    }
  } finally {
    loadingMergePreview.value = false;
  }
}

function handleNodeContextMenu({ event, node }: { event: MouseEvent | TouchEvent; node: Node<FusionDagNodeData> }) {
  if (node.data?.kind !== 'SOURCE' || !node.data.branchCode) return;
  event.preventDefault();
  const br = props.branches.find(b => b.branchCode === node.data!.branchCode);
  if (!br) return;
  ctxBranch.value = br;
  if ('clientX' in event) {
    ctxMenuX.value = event.clientX;
    ctxMenuY.value = event.clientY;
  }
  ctxMenuShow.value = true;
}

const contextMenuOptions = computed<DropdownOption[]>(() => {
  const br = ctxBranch.value;
  if (!br) return [];
  const enabled = br.enabled !== '0';
  return [
    { label: '编辑 / 预览节点 SQL（双击）', key: 'sql' },
    { label: '仅运行此源表节点', key: 'runOnly', disabled: !props.canRun || !br.branchId || !enabled },
    { label: '运行此源表并刷新主题汇聚', key: 'runWithMerge', disabled: !props.canRun || !br.branchId || !enabled },
    { type: 'divider', key: 'd1' },
    { label: '查看角色槽位与权威度', key: 'config' },
    { label: '查看最近运行日志与账平', key: 'inspect' },
    { label: '配置关联表与过滤条件', key: 'join', disabled: !props.canEdit },
    { label: '在字段矩阵中精细调整', key: 'matrix' },
    { type: 'divider', key: 'd2' },
    { label: enabled ? '停用此源表节点' : '启用此源表节点', key: 'toggle', disabled: !props.canEdit || !br.branchId },
    { label: '从主题 DAG 中移出', key: 'remove', disabled: !props.canEdit }
  ];
});

async function handleContextSelect(key: string) {
  ctxMenuShow.value = false;
  const br = ctxBranch.value;
  if (!br) return;
  if (key === 'sql') {
    openBranchInspector(br, 'sql');
  } else if (key === 'config') {
    openBranchInspector(br, 'config');
  } else if (key === 'runOnly' && br.branchId) {
    await triggerDagRun({ runMode: 'RUN_SINGLE_BRANCH', branchId: br.branchId, runDownstreamMerge: false });
  } else if (key === 'runWithMerge' && br.branchId) {
    await triggerDagRun({ runMode: 'RUN_SINGLE_BRANCH', branchId: br.branchId, runDownstreamMerge: true });
  } else if (key === 'inspect') {
    openBranchInspector(br, 'log');
  } else if (key === 'join') {
    emit('openBranchJoin', br);
  } else if (key === 'matrix') {
    emit('editBranchInMatrix', br);
  } else if (key === 'toggle' && br.branchId && props.task.taskId) {
    const res = await fetchToggleThemeBranch(props.task.taskId, br.branchId, br.enabled === '0');
    if (!res.error) {
      window.$message?.success(br.enabled === '0' ? '已启用源表节点' : '已停用源表节点');
      emit('refreshTask');
    }
  } else if (key === 'remove') {
    emit('removeBranch', br);
  }
}

async function openBranchInspector(br: Api.Processing.ProcFusionBranch, tab: 'sql' | 'config' | 'log') {
  selectedNodeId.value = `br_${br.branchCode}`;
  selectedBranchCode.value = br.branchCode;
  inspectedBranch.value = br;
  inspectorTab.value = tab;
  editWeight.value = br.authorityWeight ?? 60;
  editDomain.value = br.sourceDomainLabel || '';
  editRoleSlots.value = Array.isArray(br.roleSlotsJson) ? br.roleSlotsJson.map(s => ({ ...s })) : [];
  showFullWrappedSql.value = false;
  branchSqlDryRun.value = null;
  inspectorShow.value = true;
  rebuildGraph();

  if (props.task.taskId && br.branchId) {
    loadingBranchSql.value = true;
    loadingBranchLog.value = true;
    try {
      const [sqlRes, logRes] = await Promise.all([
        fetchPreviewThemeBranchSql(props.task.taskId, br.branchId),
        fetchGetThemeBranchLog(props.task.taskId, br.branchId)
      ]);
      if (!sqlRes.error && sqlRes.data) {
        branchSqlPreview.value = sqlRes.data;
        editNodeType.value = sqlRes.data.nodeType === 'CUSTOM_SQL' ? 'CUSTOM_SQL' : 'SOURCE_EXTRACT';
        editCustomSql.value = sqlRes.data.effectiveBusinessSelectSql || sqlRes.data.autoBusinessSelectSql || '';
      }
      branchLogDetail.value = !logRes.error ? (logRes.data ?? null) : null;
    } finally {
      loadingBranchSql.value = false;
      loadingBranchLog.value = false;
    }
  }
}

function switchToCustomSqlMode() {
  editNodeType.value = 'CUSTOM_SQL';
  if (!editCustomSql.value.trim() && branchSqlPreview.value?.autoBusinessSelectSql) {
    editCustomSql.value = branchSqlPreview.value.autoBusinessSelectSql;
  }
}

async function handleSaveBranchSql(targetMode: 'SOURCE_EXTRACT' | 'CUSTOM_SQL') {
  if (!props.task.taskId || !inspectedBranch.value?.branchId) return;
  if (targetMode === 'CUSTOM_SQL' && !editCustomSql.value.trim()) {
    window.$message?.warning('请填写纯 SELECT 或 WITH 查询语句');
    return;
  }
  savingBranchSql.value = true;
  try {
    const res = await fetchUpdateThemeBranchSql(props.task.taskId, inspectedBranch.value.branchId, {
      nodeType: targetMode,
      customSql: targetMode === 'CUSTOM_SQL' ? editCustomSql.value : undefined
    });
    if (!res.error && res.data) {
      branchSqlPreview.value = res.data;
      editNodeType.value = res.data.nodeType === 'CUSTOM_SQL' ? 'CUSTOM_SQL' : 'SOURCE_EXTRACT';
      editCustomSql.value = res.data.effectiveBusinessSelectSql || res.data.autoBusinessSelectSql || '';
      window.$message?.success(
        targetMode === 'CUSTOM_SQL'
          ? '已保存节点自定义纯 SELECT SQL（平台已自动安全封箱源分区与敏感级）'
          : '已恢复为自动矩阵编译模式'
      );
      emit('refreshTask');
    }
  } finally {
    savingBranchSql.value = false;
  }
}

async function handleDryRunBranchSql() {
  if (!props.task.taskId || !inspectedBranch.value?.branchId) return;
  dryRunningBranchSql.value = true;
  try {
    const override = editNodeType.value === 'CUSTOM_SQL' ? editCustomSql.value : undefined;
    const res = await fetchDryRunThemeBranchSql(props.task.taskId, inspectedBranch.value.branchId, override);
    if (!res.error && res.data) {
      branchSqlDryRun.value = res.data;
      if (res.data.success) {
        window.$message?.success(res.data.message || `试跑通过，返回 ${res.data.sampleCount} 行样例`);
      } else {
        window.$message?.warning(res.data.message || '试跑返回列存在缺项，请检查告警');
      }
    }
  } finally {
    dryRunningBranchSql.value = false;
  }
}

async function saveBranchMeta() {
  if (!props.task.taskId || !inspectedBranch.value?.branchId) return;
  savingBranchMeta.value = true;
  try {
    const res = await fetchUpdateThemeBranchRoles(props.task.taskId, inspectedBranch.value.branchId, {
      roleSlotsJson: editRoleSlots.value,
      authorityWeight: editWeight.value,
      sourceDomainLabel: editDomain.value
    });
    if (!res.error) {
      window.$message?.success('已更新源表节点角色与权威度权重');
      emit('refreshTask');
    }
  } finally {
    savingBranchMeta.value = false;
  }
}

async function loadDagStatus() {
  if (!props.task.taskId) return;
  loadingStatus.value = true;
  try {
    const res = await fetchGetThemeDagStatus(props.task.taskId);
    if (!res.error && res.data) {
      dagStatus.value = res.data;
      liveNodePatch.value = {};
      rebuildGraph();
    }
  } finally {
    loadingStatus.value = false;
  }
}

async function triggerDagRun(params: Parameters<typeof fetchRunThemeDag>[1]) {
  if (!props.task.taskId) {
    window.$message?.warning('请先点击右上角保存草稿后再运行主题 DAG');
    return;
  }
  const willRunMerge = params?.runDownstreamMerge !== false;
  if (willRunMerge && !props.ddlReady) {
    window.$dialog?.warning({
      title: '目标主题标准表尚未创建',
      content:
        '全量运行 DAG 需要先在目标数仓创建主题物理表，避免跑完全部源表后在汇聚阶段才失败。是否立即前往一键建表？',
      positiveText: '立即前往目标建表',
      negativeText: '取消',
      onPositiveClick: () => {
        emit('openDdl');
      }
    });
    return;
  }
  runningDag.value = true;
  try {
    const res = await fetchRunThemeDag(props.task.taskId, {
      ...params,
      maxParallelBranches: maxParallelBranches.value,
      maxPerDatasource: maxPerDatasource.value
    });
    if (!res.error && res.data) {
      dagStatus.value = res.data;
      liveNodePatch.value = {};
      rebuildGraph();
      emit('refreshTask');
      if (res.data.failedCount > 0) {
        window.$message?.warning(
          `主题 DAG 本批完成：${res.data.successCount + res.data.reusedCount} 路成功，${res.data.failedCount} 路失败（可点击「仅重跑失败」）`
        );
      } else {
        window.$message?.success(`主题 DAG 执行完成，汇聚写入 ${(res.data.mergeRowCount ?? 0).toLocaleString()} 行`);
      }
    }
  } finally {
    runningDag.value = false;
  }
}

async function persistDagConfig(resetCoords = false) {
  if (resetCoords) {
    savedPositions.value = {};
    rebuildGraph();
    nextTick(() => fitView({ padding: 0.16, duration: 280 }));
  }
  if (!props.task.taskId) return;
  await fetchUpdateThemeDagConfig(props.task.taskId, {
    executionMode: 'DAG_PARTITIONED',
    dagLayoutJson: {
      layoutMode: layoutMode.value,
      gridCols: gridCols.value,
      maxParallelBranches: maxParallelBranches.value,
      maxPerDatasource: maxPerDatasource.value,
      barrierPolicy: barrierPolicy.value,
      nodePositions: savedPositions.value
    }
  });
}

function handleNodeDragStop({ node }: { node: Node }) {
  savedPositions.value = {
    ...savedPositions.value,
    [node.id]: { x: Math.round(node.position.x), y: Math.round(node.position.y) }
  };
}

function handleSseDagEvent(ev: Event) {
  const detail = (ev as CustomEvent).detail as Record<string, any> | undefined;
  if (!detail || !props.task.taskId || String(detail.taskId) !== String(props.task.taskId)) return;
  const code = String(detail.branchCode || (detail.nodeStage === 'STAGE2_MERGE' ? 'THEME_MERGE' : ''));
  if (!code) return;
  liveNodePatch.value = {
    ...liveNodePatch.value,
    [code]: {
      status: detail.status,
      durationMs: detail.durationMs,
      targetRowCount: detail.targetRowCount,
      errorMessage: detail.errorMessage
    }
  };
  rebuildGraph();
}

watch(
  () => [props.task.taskId, props.branches, props.cells, themeStore.darkMode],
  () => {
    hydrateLayoutFromTask();
    rebuildGraph();
  },
  { deep: false }
);

watch([layoutMode, gridCols, statusFilter, treeKeyword], () => {
  rebuildGraph();
});

onMounted(async () => {
  hydrateLayoutFromTask();
  rebuildGraph();
  window.addEventListener('tianshu:theme-dag-event', handleSseDagEvent);
  await loadDagStatus();
  nextTick(() => fitView({ padding: 0.16, duration: 260 }));
});

onBeforeUnmount(() => {
  window.removeEventListener('tianshu:theme-dag-event', handleSseDagEvent);
});
</script>

<template>
  <div class="flex min-h-0 flex-1 overflow-hidden">
    <!-- 左侧 228px 主题来源探索树（与三页统一的浅灰侧栏规范一致） -->
    <aside
      class="proc-tree-panel hidden min-h-0 w-[228px] shrink-0 flex-col overflow-hidden border-r border-[#0F172A]/[0.07] lg:flex dark:border-white/8"
    >
      <div class="flex shrink-0 items-center justify-between gap-2 px-12px pb-8px pt-11px">
        <span class="text-12.5px font-600 text-[#0F172A] dark:text-slate-100">主题来源表</span>
        <span class="font-mono text-11px text-[#64748B] dark:text-[#98A2B3]">{{ branches.length }}</span>
      </div>

      <div class="shrink-0 px-10px pb-8px">
        <NInput v-model:value="treeKeyword" size="tiny" clearable placeholder="搜索来源表或域…">
          <template #prefix>
            <icon-carbon-search class="text-12px text-[#64748B]" />
          </template>
        </NInput>
      </div>

      <div class="proc-tree-scroll min-h-0 flex-1 overflow-y-auto px-8px pb-10px">
        <div v-if="groupedByDomain.length === 0" class="py-10 text-center text-xs proc-ink-3">
          暂无来源表，请点击「发现源表」一键反查生成
        </div>
        <div v-for="grp in groupedByDomain" :key="grp.domain" class="mb-2">
          <div class="flex items-center justify-between px-2 py-1 text-[11px] font-semibold proc-ink-3">
            <span class="truncate">{{ grp.domain }}</span>
            <span class="font-mono">{{ grp.total }}</span>
          </div>
          <div class="flex flex-col gap-1px">
            <button
              v-for="br in grp.list"
              :key="br.branchCode"
              type="button"
              class="proc-tree-row w-full"
              :class="{ 'is-selected': selectedBranchCode === br.branchCode }"
              @click="handleFocusBranchFromTree(br)"
            >
              <span
                class="h-1.5 w-1.5 shrink-0 rounded-full"
                :class="
                  resolveBranchRuntime(br).status === 'FAILED'
                    ? 'bg-rose-500'
                    : resolveBranchRuntime(br).status === 'RUNNING'
                      ? 'bg-sky-500 animate-pulse'
                      : resolveBranchRuntime(br).status === 'SUCCESS' || resolveBranchRuntime(br).status === 'REUSED'
                        ? 'bg-emerald-500'
                        : 'bg-slate-300 dark:bg-slate-600'
                "
              />
              <span class="min-w-0 flex-1 truncate text-12px">{{ br.branchName || br.mainTableName }}</span>
              <span
                v-if="Array.isArray(br.roleSlotsJson) && br.roleSlotsJson.length > 1"
                class="shrink-0 rounded bg-amber-500/12 px-1 font-mono text-[9.5px] text-amber-700 dark:text-amber-300"
              >
                {{ br.roleSlotsJson.length }}角
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>

    <!-- 右侧大规模 DAG 画布工作区 -->
    <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <!-- 顶部 DAG 排版、状态聚光灯、并发池与运维工具条 -->
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-3.5 py-2"
      >
        <div class="flex flex-wrap items-center gap-2">
          <!-- 排版模式切换 -->
          <div class="proc-seg-track">
            <button
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': layoutMode === 'GRID_BUS' }"
              @click="
                layoutMode = 'GRID_BUS';
                persistDagConfig(true);
              "
            >
              网格总线
            </button>
            <button
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': layoutMode === 'GROUP_COLLAPSE' }"
              @click="
                layoutMode = 'GROUP_COLLAPSE';
                persistDagConfig(true);
              "
            >
              按域折叠
            </button>
            <button
              type="button"
              class="proc-seg-item"
              :class="{ 'is-selected': layoutMode === 'DAGRE' }"
              @click="
                layoutMode = 'DAGRE';
                persistDagConfig(true);
              "
            >
              层次拓扑
            </button>
          </div>

          <!-- 状态聚光灯筛选 -->
          <div class="flex items-center gap-1 text-xs">
            <button
              type="button"
              class="proc-chip-btn"
              :class="{ '!border-[var(--proc-accent-border)] !text-[var(--proc-accent)]': statusFilter === 'ALL' }"
              @click="statusFilter = 'ALL'"
            >
              全部 {{ summaryCounts.total }}
            </button>
            <button
              v-if="summaryCounts.failed > 0"
              type="button"
              class="proc-chip-btn"
              :class="{ 'is-danger-active': statusFilter === 'FAILED' }"
              @click="statusFilter = statusFilter === 'FAILED' ? 'ALL' : 'FAILED'"
            >
              仅看失败 {{ summaryCounts.failed }}
            </button>
            <button
              v-if="summaryCounts.running > 0"
              type="button"
              class="proc-chip-btn"
              @click="statusFilter = statusFilter === 'RUNNING' ? 'ALL' : 'RUNNING'"
            >
              运行中 {{ summaryCounts.running }}
            </button>
            <button
              v-if="summaryCounts.success > 0"
              type="button"
              class="proc-chip-btn"
              @click="statusFilter = statusFilter === 'SUCCESS' ? 'ALL' : 'SUCCESS'"
            >
              已成功 {{ summaryCounts.success }}
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <!-- 动态双级并发槽位池配置弹层 -->
          <NPopover trigger="click" placement="bottom-end" :width="320">
            <template #trigger>
              <button type="button" class="proc-chip-btn !h-7">
                <icon-carbon-settings-adjust class="text-13px" />
                <span>并发槽位 {{ maxParallelBranches }} · 单库 {{ maxPerDatasource }}</span>
              </button>
            </template>
            <div class="space-y-3 p-1 text-xs">
              <div class="font-semibold proc-ink-1">动态双级并发池与容错栅栏</div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <div class="mb-1 proc-ink-2">主题并发槽位上限</div>
                  <NInputNumber v-model:value="maxParallelBranches" size="small" :min="1" :max="32" />
                </div>
                <div>
                  <div class="mb-1 proc-ink-2">同源库防打爆上限</div>
                  <NInputNumber v-model:value="maxPerDatasource" size="small" :min="1" :max="8" />
                </div>
              </div>
              <div v-if="layoutMode === 'GRID_BUS'">
                <div class="mb-1 proc-ink-2">网格总线展示列数（3~8 列）</div>
                <NInputNumber v-model:value="gridCols" size="small" :min="3" :max="8" />
              </div>
              <div>
                <div class="mb-1 proc-ink-2">Stage 2 汇聚栅栏策略</div>
                <NSelect v-model:value="barrierPolicy" size="small" :options="barrierPolicyOptions" />
              </div>
              <div class="flex justify-end gap-2 pt-1">
                <NButton size="tiny" secondary @click="persistDagConfig(true)">重置自动排版</NButton>
                <NButton size="tiny" type="primary" @click="persistDagConfig(false)">应用并保存</NButton>
              </div>
            </div>
          </NPopover>

          <NButton size="small" secondary @click="emit('openDiscover')">
            <template #icon>
              <icon-carbon-radar />
            </template>
            发现源表
            <span
              v-if="(dagStatus?.newCandidateSourceCount ?? task.newCandidateSourceCount ?? 0) > 0"
              class="ml-1 rounded-full bg-amber-500/18 px-1.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300"
            >
              +{{ dagStatus?.newCandidateSourceCount ?? task.newCandidateSourceCount }}
            </span>
          </NButton>

          <NButton
            v-if="canRun && summaryCounts.failed > 0"
            size="small"
            type="error"
            secondary
            :loading="runningDag"
            @click="triggerDagRun({ runMode: 'RETRY_FAILED', runDownstreamMerge: true })"
          >
            仅重跑失败 ({{ summaryCounts.failed }})
          </NButton>

          <NButton
            v-if="canRun"
            size="small"
            type="primary"
            round
            :loading="runningDag"
            :disabled="branches.length === 0"
            @click="triggerDagRun({ runMode: 'RUN_ALL', runDownstreamMerge: true })"
          >
            <template #icon>
              <icon-carbon-play />
            </template>
            运行 DAG
          </NButton>

          <button
            type="button"
            class="proc-icon-square-btn"
            title="自适应画布缩放"
            @click="fitView({ padding: 0.16, duration: 280 })"
          >
            <icon-carbon-fit-to-screen class="text-14px" />
          </button>
        </div>
      </div>

      <!-- VueFlow 大画布区域 -->
      <div class="relative min-h-0 flex-1 overflow-hidden bg-[var(--proc-bg-recessed)]">
        <NEmpty
          v-if="branches.length === 0"
          description="尚未纳入任何标准化源表，点击上方「发现源表」即可按要素秒级扫描并自动生成 DAG"
          class="pt-20"
        >
          <template #extra>
            <NButton size="small" type="primary" round @click="emit('openDiscover')">按标准要素智能发现源表</NButton>
          </template>
        </NEmpty>

        <VueFlow
          v-else
          :id="flowId"
          v-model:nodes="flowNodes"
          v-model:edges="flowEdges"
          :node-types="nodeTypes"
          :min-zoom="0.18"
          :max-zoom="1.8"
          class="h-full w-full"
          @node-click="handleNodeClick"
          @node-double-click="handleNodeDoubleClick"
          @node-context-menu="handleNodeContextMenu"
          @node-drag-stop="handleNodeDragStop"
          @pane-click="ctxMenuShow = false"
        >
          <Background :gap="20" :pattern-color="themeStore.darkMode ? '#27272a' : '#e2e8f0'" />
          <Controls position="bottom-left" />
          <MiniMap position="bottom-right" pannable zoomable />
        </VueFlow>

        <!-- 画布底部轻量操作指引提示条 -->
        <div
          v-if="branches.length > 0"
          class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-[var(--proc-border)] bg-[var(--proc-bg-surface)]/90 px-3 py-1 text-[11px] proc-ink-3 shadow-sm backdrop-blur"
        >
          单击节点选中 · 双击节点编辑 SQL / 目标建表 / 调度配置 · 右键单节点运行
        </div>

        <!-- 右键快捷菜单 -->
        <NDropdown
          placement="bottom-start"
          trigger="manual"
          :x="ctxMenuX"
          :y="ctxMenuY"
          :options="contextMenuOptions"
          :show="ctxMenuShow"
          @clickoutside="ctxMenuShow = false"
          @select="k => handleContextSelect(String(k))"
        />
      </div>
    </div>

    <!-- 720px 右侧单源表节点 SQL 工作室、角色槽位与运行日志抽屉 -->
    <NDrawer v-model:show="inspectorShow" width="min(720px, 95vw)" placement="right">
      <NDrawerContent
        v-if="inspectedBranch"
        :title="`${inspectedBranch.branchName || inspectedBranch.mainTableName} · 节点工作台`"
        closable
        :native-scrollbar="false"
      >
        <div class="proc-studio-scope flex flex-col gap-3" :class="{ 'is-dark': themeStore.darkMode }">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 font-mono text-xs proc-ink-2">
              <NTag size="small" :bordered="false" type="info">{{ inspectedBranch.branchCode }}</NTag>
              <span>
                {{ inspectedBranch.mainDbName ? `${inspectedBranch.mainDbName}.` : ''
                }}{{ inspectedBranch.mainTableName }}
              </span>
              <NTag size="small" :bordered="false" :type="editNodeType === 'CUSTOM_SQL' ? 'warning' : 'success'">
                {{ editNodeType === 'CUSTOM_SQL' ? '自定义纯 SELECT' : '自动矩阵编译' }}
              </NTag>
            </div>
            <div class="flex items-center gap-1.5">
              <NButton
                v-if="canRun && inspectedBranch.branchId"
                size="tiny"
                type="primary"
                secondary
                :loading="runningDag"
                @click="
                  triggerDagRun({
                    runMode: 'RUN_SINGLE_BRANCH',
                    branchId: inspectedBranch.branchId,
                    runDownstreamMerge: false
                  })
                "
              >
                仅跑此源表节点
              </NButton>
              <NButton size="tiny" secondary @click="emit('editBranchInMatrix', inspectedBranch)">
                去矩阵调整映射
              </NButton>
            </div>
          </div>

          <NTabs v-model:value="inspectorTab" type="line" size="small">
            <NTabPane name="sql" tab="节点 SQL（预览 / 自定义）">
              <NSpin :show="loadingBranchSql">
                <div class="space-y-3 pt-1 text-xs">
                  <!-- 模式切换与操作栏 -->
                  <div
                    class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3 py-2"
                  >
                    <div class="text-[11px] proc-ink-2">
                      <template v-if="editNodeType === 'CUSTOM_SQL'">
                        仅需编写输出目标业务列的纯
                        <code class="font-mono font-semibold">SELECT / WITH</code>
                        ，平台自动封箱源分区与敏感级。
                      </template>
                      <template v-else>
                        当前由字段矩阵与角色槽位自动编译；点击右侧可基于预编译 SQL 开启自定义编辑。
                      </template>
                    </div>
                    <div class="flex shrink-0 items-center gap-1.5">
                      <NButton
                        v-if="canEdit && editNodeType !== 'CUSTOM_SQL'"
                        size="tiny"
                        type="warning"
                        secondary
                        @click="switchToCustomSqlMode"
                      >
                        切换为自定义 SQL 编辑
                      </NButton>
                      <NButton
                        v-if="canEdit && editNodeType === 'CUSTOM_SQL'"
                        size="tiny"
                        secondary
                        :loading="savingBranchSql"
                        @click="handleSaveBranchSql('SOURCE_EXTRACT')"
                      >
                        恢复自动编译
                      </NButton>
                    </div>
                  </div>

                  <!-- 必出业务目标列速查胶囊 -->
                  <div
                    v-if="branchSqlPreview?.expectedBusinessCols?.length"
                    class="flex flex-wrap items-center gap-1.5"
                  >
                    <span class="text-[11px] font-medium proc-ink-3">要求输出列：</span>
                    <span
                      v-for="col in branchSqlPreview.expectedBusinessCols"
                      :key="col.colName"
                      class="rounded border px-1.5 py-0.5 font-mono text-[10.5px]"
                      :class="
                        col.isKeyCol
                          ? 'border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] font-semibold text-[var(--proc-accent)]'
                          : 'border-[var(--proc-border)] bg-[var(--proc-bg-surface)] proc-ink-2'
                      "
                      :title="`${col.comment} (${col.dataType || ''})`"
                    >
                      {{ col.colName }}{{ col.isKeyCol ? '*' : '' }}
                    </span>
                  </div>

                  <div
                    v-for="(w, wi) in branchSqlPreview?.warnings || []"
                    :key="wi"
                    class="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300"
                  >
                    {{ w }}
                  </div>

                  <!-- Catppuccin SQL 编辑器（自动模式只读预览，自定义模式直接编辑） -->
                  <ProcSqlViewer
                    v-model="editCustomSql"
                    :title="editNodeType === 'CUSTOM_SQL' ? '自定义纯 SELECT 编辑区' : '预编译业务 SELECT 预览'"
                    :badge="editNodeType === 'CUSTOM_SQL' ? '纯 SELECT 自动封箱' : '与字段矩阵实时同步'"
                    :readonly="editNodeType !== 'CUSTOM_SQL' || !canEdit"
                    :tone="editNodeType === 'CUSTOM_SQL' ? 'override' : 'default'"
                    min-height="230px"
                    max-height="360px"
                  />

                  <!-- 试跑 + 完整落盘 SQL 预览 + 保存按钮 -->
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <NButton
                        v-if="canRun"
                        size="small"
                        secondary
                        :loading="dryRunningBranchSql"
                        @click="handleDryRunBranchSql"
                      >
                        <template #icon>
                          <icon-carbon-play />
                        </template>
                        试跑前 20 行
                      </NButton>
                      <NButton size="small" quaternary @click="showFullWrappedSql = !showFullWrappedSql">
                        {{ showFullWrappedSql ? '收起完整落盘 SQL' : '查看系统封箱后完整 INSERT SQL' }}
                      </NButton>
                    </div>
                    <NButton
                      v-if="canEdit && editNodeType === 'CUSTOM_SQL'"
                      size="small"
                      type="primary"
                      round
                      :loading="savingBranchSql"
                      @click="handleSaveBranchSql('CUSTOM_SQL')"
                    >
                      保存节点自定义 SQL
                    </NButton>
                  </div>

                  <!-- 展开的系统封箱后完整 Stage 1 INSERT INTO __detail 只读预览 -->
                  <ProcSqlViewer
                    v-if="showFullWrappedSql && branchSqlPreview?.fullInsertSql"
                    :model-value="branchSqlPreview.fullInsertSql"
                    title="实际落盘完整 SQL（系统自动封箱源分区与敏感级）"
                    :badge="branchSqlPreview.detailTableRef"
                    :readonly="true"
                    min-height="180px"
                    max-height="300px"
                  />

                  <!-- 20 行脱敏试跑结果 -->
                  <div
                    v-if="branchSqlDryRun"
                    class="rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-3 space-y-2"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span
                        class="text-xs font-semibold"
                        :class="
                          branchSqlDryRun.success
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-amber-700 dark:text-amber-300'
                        "
                      >
                        {{ branchSqlDryRun.message }}
                      </span>
                      <span class="font-mono text-[11px] proc-ink-3">
                        {{ branchSqlDryRun.sampleCount }} 行 · {{ branchSqlDryRun.durationMs }}ms
                      </span>
                    </div>
                    <div
                      v-if="branchSqlDryRun.rows?.length"
                      class="max-h-[200px] overflow-auto rounded border border-[var(--proc-border)]"
                    >
                      <table class="w-full border-collapse text-left font-mono text-[11px]">
                        <thead class="sticky top-0 bg-[var(--proc-bg-recessed)]">
                          <tr>
                            <th
                              v-for="col in branchSqlDryRun.outputColumns"
                              :key="col"
                              class="whitespace-nowrap border-b border-[var(--proc-border)] px-2 py-1.5 font-semibold proc-ink-2"
                            >
                              {{ col }}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr
                            v-for="(r, ri) in branchSqlDryRun.rows"
                            :key="ri"
                            class="border-b border-[var(--proc-border)]/60 last:border-0"
                          >
                            <td
                              v-for="col in branchSqlDryRun.outputColumns"
                              :key="col"
                              class="max-w-[180px] truncate whitespace-nowrap px-2 py-1 proc-ink-1"
                            >
                              {{ r[col] ?? '—' }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </NSpin>
            </NTabPane>

            <NTabPane name="config" tab="角色槽位与权威度">
              <div class="space-y-3 pt-1 text-xs">
                <div class="grid grid-cols-2 gap-2.5">
                  <div>
                    <div class="mb-1 proc-ink-2">来源权威度权重 (1~100)</div>
                    <NInputNumber v-model:value="editWeight" size="small" :min="1" :max="100" />
                  </div>
                  <div>
                    <div class="mb-1 proc-ink-2">来源域分组</div>
                    <NInput v-model:value="editDomain" size="small" placeholder="如 公安内部 / 社会资源" />
                  </div>
                </div>

                <div class="rounded-lg border border-[var(--proc-border)] p-3">
                  <div class="mb-2 font-semibold proc-ink-1">
                    表内多角色限定词槽位（共 {{ editRoleSlots.length || 1 }} 个）
                  </div>
                  <div v-if="editRoleSlots.length === 0" class="proc-ink-3">
                    当前为单角色主实体抽取模式，所有映射与矩阵视图完全同步。
                  </div>
                  <div v-else class="flex flex-col gap-2">
                    <div
                      v-for="(slot, idx) in editRoleSlots"
                      :key="String(slot.slotKey || idx)"
                      class="flex items-center justify-between rounded-lg bg-[var(--proc-bg-recessed)] px-2.5 py-2"
                    >
                      <div>
                        <div class="font-medium proc-ink-1">{{ slot.roleLabel || '主实体' }}</div>
                        <div class="font-mono text-[10.5px] proc-ink-3">
                          映射 {{ Object.keys(slot.columnMappings || {}).length }} 个目标字段
                        </div>
                      </div>
                      <NSwitch
                        :value="slot.enabled !== false"
                        size="small"
                        @update:value="val => (slot.enabled = val)"
                      />
                    </div>
                  </div>
                </div>

                <div class="flex justify-end gap-2">
                  <NButton size="small" secondary @click="emit('openBranchJoin', inspectedBranch)">
                    关联表 / WHERE 配置
                  </NButton>
                  <NButton
                    v-if="canEdit && inspectedBranch.branchId"
                    size="small"
                    type="primary"
                    :loading="savingBranchMeta"
                    @click="saveBranchMeta"
                  >
                    保存节点配置
                  </NButton>
                </div>
              </div>
            </NTabPane>

            <NTabPane name="log" tab="最近运行日志与账平">
              <NSpin :show="loadingBranchLog">
                <div v-if="!branchLogDetail" class="py-10 text-center text-xs proc-ink-3">
                  该源表节点尚未在两阶段 DAG 模式下运行过
                </div>
                <div v-else class="space-y-3 pt-1 text-xs">
                  <div class="grid grid-cols-3 gap-2">
                    <div class="proc-recessed p-2.5">
                      <div class="proc-ink-3">源表读取</div>
                      <div class="mt-0.5 font-mono text-sm font-semibold proc-ink-1">
                        {{ (branchLogDetail.srcRowCount ?? 0).toLocaleString() }}
                      </div>
                    </div>
                    <div class="proc-recessed p-2.5">
                      <div class="proc-ink-3">入源分区明细</div>
                      <div class="mt-0.5 font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-300">
                        {{ (branchLogDetail.targetRowCount ?? 0).toLocaleString() }}
                      </div>
                    </div>
                    <div class="proc-recessed p-2.5">
                      <div class="proc-ink-3">执行耗时</div>
                      <div class="mt-0.5 font-mono text-sm font-semibold proc-ink-1">
                        {{ branchLogDetail.durationMs }}ms
                      </div>
                    </div>
                  </div>

                  <div
                    v-if="branchLogDetail.errorMessage"
                    class="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-rose-700 dark:text-rose-300"
                  >
                    {{ branchLogDetail.errorMessage }}
                  </div>

                  <div>
                    <div class="mb-1 font-medium proc-ink-2">运行日志</div>
                    <pre
                      class="max-h-[180px] overflow-auto rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] p-2.5 font-mono text-[11px] proc-ink-1"
                      >{{ branchLogDetail.execLog || '无日志' }}</pre
                    >
                  </div>

                  <div v-if="branchLogDetail.executedSql">
                    <div class="mb-1 font-medium proc-ink-2">实际执行 SQL</div>
                    <pre
                      class="max-h-[220px] overflow-auto rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] p-2.5 font-mono text-[11px] proc-ink-1"
                      >{{ branchLogDetail.executedSql }}</pre
                    >
                  </div>
                </div>
              </NSpin>
            </NTabPane>
          </NTabs>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 720px 右侧 Stage 2 主题汇聚节点抽屉（双击 MERGE 节点打开：目标建表态 + 分区写入 + Stage 2 SQL 预览） -->
    <NDrawer v-model:show="mergeInspectorShow" width="min(720px, 95vw)" placement="right">
      <NDrawerContent title="Stage 2 · 主题汇聚与目标表落盘配置" closable :native-scrollbar="false">
        <NSpin :show="loadingMergePreview">
          <div class="proc-studio-scope flex flex-col gap-3.5 text-xs" :class="{ 'is-dark': themeStore.darkMode }">
            <div
              class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] p-3"
            >
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <span class="font-mono text-xs font-semibold proc-ink-1">
                    {{ mergePreview?.targetTableRef || task.targetTableName || '待配置目标表' }}
                  </span>
                  <NTag size="small" :bordered="false" :type="mergePreview?.targetTableReady ? 'success' : 'warning'">
                    {{ mergePreview?.targetTableReady ? '目标表已就绪' : '目标表尚未创建' }}
                  </NTag>
                  <NTag v-if="mergePreview?.partitionEnabled" size="small" :bordered="false" type="info">
                    动态分区表
                  </NTag>
                </div>
                <div class="text-[11px] proc-ink-3">
                  源分区明细表：
                  <code class="font-mono">{{ mergePreview?.detailTableRef || '自动创建' }}</code>
                  · 写入模式：
                  <code class="font-mono">{{ mergePreview?.writeMode || task.writeMode }}</code>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <NButton size="small" type="primary" secondary @click="emit('openDdl')">
                  {{ mergePreview?.targetTableReady ? '演进表结构' : '一键创建目标表' }}
                </NButton>
                <NButton size="small" secondary @click="emit('openSchedule')">调度与分区策略</NButton>
              </div>
            </div>

            <div
              v-for="(w, wi) in mergePreview?.warnings || []"
              :key="wi"
              class="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300"
            >
              {{ w }}
            </div>

            <ProcSqlViewer
              :model-value="mergePreview?.stage2MainSql || ''"
              title="Stage 2 主题汇聚裁决预编译 SQL（敏感级就高继承 + 权威优先）"
              :badge="mergePreview?.fusionStrategy || 'FIELD_SURVIVORSHIP'"
              :readonly="true"
              min-height="260px"
              max-height="420px"
            />

            <div
              v-if="mergePreview?.latestMergeLog"
              class="rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-3 space-y-2"
            >
              <div class="flex items-center justify-between">
                <span class="font-semibold proc-ink-1">最近一次汇聚执行记录</span>
                <span class="font-mono text-[11px] proc-ink-3">
                  实入 {{ (mergePreview.latestMergeLog.targetRowCount ?? 0).toLocaleString() }} 行 ·
                  {{ mergePreview.latestMergeLog.durationMs }}ms
                </span>
              </div>
              <pre
                class="max-h-[160px] overflow-auto rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] p-2.5 font-mono text-[11px] proc-ink-1"
                >{{ mergePreview.latestMergeLog.execLog || mergePreview.latestMergeLog.errorMessage || '无日志' }}</pre
              >
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
