<script setup lang="ts">
import { computed, markRaw, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { graphlib, layout as dagreLayout } from '@dagrejs/dagre';
import { type Connection, type Edge, MarkerType, type Node, VueFlow, useVueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';
import '@vue-flow/minimap/dist/style.css';
import { toPng } from 'html-to-image';
import { useMessage } from 'naive-ui';
import { fetchTreeDatasources } from '@/service/api/metadata';
import {
  fetchDeleteWorkbenchErDiagram,
  fetchExportWorkbenchErDdl,
  fetchSaveWorkbenchErDiagram,
  fetchWorkbenchErDiagrams,
  fetchWorkbenchErGraph
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';
import ErTableNode, { type ErNodeCardData } from './components/er-table-node.vue';

defineOptions({
  name: 'WorkbenchErDiagram'
});

const router = useRouter();
const message = useMessage();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const canManageEr = computed(() => hasAuth('workbench:er:manage'));
const flowId = `tianshu-wb-er-${Math.random().toString(36).slice(2, 8)}`;
const { fitView, getNodes } = useVueFlow(flowId);

const nodeTypes: Record<string, any> = {
  erTable: markRaw(ErTableNode)
};

const canvasRef = ref<HTMLElement | null>(null);
const loading = ref(false);
const saving = ref(false);
const exportingPng = ref(false);
const exportingDdl = ref(false);

const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);
const selectedDsId = ref<CommonType.IdType | null>(null);
const schemaName = ref('');
const includeInferred = ref(true);

const diagrams = ref<Api.Workbench.ErDiagramItem[]>([]);
const activeDiagramId = ref<CommonType.IdType | null>(null);
const graphData = ref<Api.Workbench.ErGraphResp | null>(null);

const flowNodes = shallowRef<Node<ErNodeCardData>[]>([]);
const flowEdges = shallowRef<Edge[]>([]);
const virtualEdges = ref<Api.Workbench.ErEdge[]>([]);

// 保存布局弹窗
const saveModalVisible = ref(false);
const saveForm = ref<{ diagramName: string; scopeType: Api.Workbench.ScopeType }>({
  diagramName: '',
  scopeType: 'PERSONAL'
});

// 新增虚拟逻辑外键弹窗
const virtualModalVisible = ref(false);
const virtualForm = ref({
  sourceTable: '',
  sourceColumn: '',
  targetTable: '',
  targetColumn: '',
  relationType: 'N:1'
});

// 导出 ER DDL 抽屉
const ddlDrawerVisible = ref(false);
const exportedDdl = ref('');

const dsOptions = computed(() =>
  datasources.value.map(d => ({
    label: `${d.label} (${(d.dsType || 'DB').toUpperCase()})`,
    value: d.id
  }))
);

const tableNameOptions = computed(() =>
  (graphData.value?.nodes || []).map(n => ({ label: n.tableName, value: n.tableName }))
);

function columnOptionsOf(tableName: string) {
  const hit = graphData.value?.nodes.find(n => n.tableName === tableName);
  return (hit?.columns || []).map(c => ({ label: `${c.columnName} (${c.dataType})`, value: c.columnName }));
}

function buildDagrePositions(tables: Api.Workbench.ErTableNode[], edges: Api.Workbench.ErEdge[]) {
  const g = new graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 48, ranksep: 90 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const tbl of tables) {
    const h = Math.min(340, 68 + Math.min(10, tbl.columns.length) * 24);
    g.setNode(tbl.tableName, { width: 280, height: h });
  }
  for (const e of edges) {
    if (g.hasNode(e.sourceTable) && g.hasNode(e.targetTable)) {
      g.setEdge(e.sourceTable, e.targetTable);
    }
  }
  dagreLayout(g);

  const posMap: Record<string, { x: number; y: number }> = {};
  for (const tbl of tables) {
    const pt = g.node(tbl.tableName);
    posMap[tbl.tableName] = pt ? { x: Math.round(pt.x - 140), y: Math.round(pt.y - 80) } : { x: 40, y: 40 };
  }
  return posMap;
}

function renderFlowFromGraph(data: Api.Workbench.ErGraphResp, forceAutoLayout = false) {
  const allEdges = [...data.edges];
  const savedPos = data.savedPositions || {};
  const autoPos = buildDagrePositions(data.nodes, allEdges);

  flowNodes.value = data.nodes.map(tbl => ({
    id: tbl.tableName,
    type: 'erTable',
    position: !forceAutoLayout && savedPos[tbl.tableName] ? savedPos[tbl.tableName] : autoPos[tbl.tableName],
    data: {
      table: tbl,
      dsId: data.dsId,
      onOpenSql: (tableName: string, sch: string) => {
        router.push({
          path: '/workbench/sql',
          query: {
            dsId: String(data.dsId),
            tableName,
            schemaName: sch || undefined,
            autoRun: '1'
          }
        });
      }
    }
  }));

  flowEdges.value = allEdges.map(edge => {
    const isPhysical = edge.edgeType === 'PHYSICAL';
    const isVirtual = edge.edgeType === 'VIRTUAL';
    return {
      id: edge.id,
      source: edge.sourceTable,
      target: edge.targetTable,
      label: `${edge.sourceColumn} → ${edge.targetColumn} (${edge.relationType || 'N:1'})`,
      animated: isVirtual,
      markerEnd: MarkerType.ArrowClosed,
      style: {
        stroke: isPhysical ? '#2563eb' : isVirtual ? '#10b981' : '#94a3b8',
        strokeWidth: isPhysical ? 2.2 : 1.7,
        strokeDasharray: isPhysical ? undefined : '5,4'
      },
      labelStyle: { fontSize: '10px', fill: themeStore.darkMode ? '#cbd5e1' : '#334155' },
      labelBgStyle: { fill: themeStore.darkMode ? '#1e2025' : '#ffffff', fillOpacity: 0.9 }
    };
  });

  nextTick(() => {
    fitView({ padding: 0.16, duration: 240 });
  });
}

async function loadErGraph(diagramId?: CommonType.IdType | null) {
  if (!selectedDsId.value && !diagramId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchWorkbenchErGraph({
      dsId: selectedDsId.value,
      schemaName: schemaName.value.trim() || undefined,
      diagramId: diagramId ?? undefined,
      includeInferred: includeInferred.value
    });
    if (!error && data) {
      graphData.value = data;
      selectedDsId.value = data.dsId;
      schemaName.value = data.schemaName || '';
      activeDiagramId.value = data.diagramId ?? null;
      virtualEdges.value = (data.edges || []).filter(e => e.edgeType === 'VIRTUAL');
      renderFlowFromGraph(data, false);
    }
  } finally {
    loading.value = false;
  }
}

async function loadDiagrams() {
  const { data, error } = await fetchWorkbenchErDiagrams(selectedDsId.value);
  if (!error && data) {
    diagrams.value = data;
  }
}

function handleAutoLayout() {
  if (!graphData.value) return;
  renderFlowFromGraph(graphData.value, true);
  message.success('已按 Dagre 层次算法重新排布 ER 画布');
}

function handleConnect(conn: Connection) {
  if (!canManageEr.value) {
    message.warning('当前角色仅支持只读浏览 ER 关系图');
    return;
  }
  virtualForm.value = {
    sourceTable: conn.source || '',
    sourceColumn: columnOptionsOf(conn.source || '')[0]?.value || '',
    targetTable: conn.target || '',
    targetColumn: columnOptionsOf(conn.target || '')[0]?.value || '',
    relationType: 'N:1'
  };
  virtualModalVisible.value = true;
}

function openAddVirtualModal() {
  const first = graphData.value?.nodes[0]?.tableName || '';
  const second = graphData.value?.nodes[1]?.tableName || first;
  virtualForm.value = {
    sourceTable: first,
    sourceColumn: columnOptionsOf(first)[0]?.value || '',
    targetTable: second,
    targetColumn: columnOptionsOf(second)[0]?.value || '',
    relationType: 'N:1'
  };
  virtualModalVisible.value = true;
}

function confirmAddVirtualEdge() {
  const vf = virtualForm.value;
  if (!vf.sourceTable || !vf.sourceColumn || !vf.targetTable || !vf.targetColumn) {
    message.warning('请完整选择源表/源列与目标表/目标列');
    return;
  }
  if (vf.sourceTable === vf.targetTable && vf.sourceColumn === vf.targetColumn) {
    message.warning('源列与目标列不可完全相同');
    return;
  }
  const nextEdge: Api.Workbench.ErEdge = {
    id: `ve_${Date.now()}`,
    sourceTable: vf.sourceTable,
    sourceColumn: vf.sourceColumn,
    targetTable: vf.targetTable,
    targetColumn: vf.targetColumn,
    edgeType: 'VIRTUAL',
    constraintName: `fk_virtual_${vf.sourceTable}_${vf.targetTable}`,
    relationType: vf.relationType
  };
  virtualEdges.value = [...virtualEdges.value, nextEdge];
  if (graphData.value) {
    graphData.value = {
      ...graphData.value,
      virtualEdgeCount: virtualEdges.value.length,
      edges: [...graphData.value.edges.filter(e => e.edgeType !== 'VIRTUAL'), ...virtualEdges.value]
    };
    renderFlowFromGraph(graphData.value, false);
  }
  virtualModalVisible.value = false;
  message.success('已添加人工虚拟逻辑外键，点击「保存布局」即可持久化');
}

function removeVirtualEdge(id: string) {
  virtualEdges.value = virtualEdges.value.filter(e => e.id !== id);
  if (graphData.value) {
    graphData.value = {
      ...graphData.value,
      virtualEdgeCount: virtualEdges.value.length,
      edges: [...graphData.value.edges.filter(e => e.edgeType !== 'VIRTUAL'), ...virtualEdges.value]
    };
    renderFlowFromGraph(graphData.value, false);
  }
}

function openSaveModal() {
  if (!graphData.value) return;
  saveForm.value = {
    diagramName: graphData.value.diagramName || `${graphData.value.dsName} · ER 关系图`,
    scopeType: 'PERSONAL'
  };
  saveModalVisible.value = true;
}

async function submitSaveDiagram() {
  if (!graphData.value || !saveForm.value.diagramName.trim()) {
    message.warning('请输入 ER 图方案名称');
    return;
  }
  const posObj: Record<string, { x: number; y: number }> = {};
  for (const n of getNodes.value) {
    posObj[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
  }
  saving.value = true;
  try {
    const { data, error } = await fetchSaveWorkbenchErDiagram({
      diagramId: activeDiagramId.value,
      diagramName: saveForm.value.diagramName.trim(),
      dsId: graphData.value.dsId,
      schemaName: graphData.value.schemaName,
      scopeType: saveForm.value.scopeType,
      positionsJson: JSON.stringify(posObj),
      virtualEdgesJson: JSON.stringify(virtualEdges.value)
    });
    if (!error && data) {
      activeDiagramId.value = data.diagramId;
      saveModalVisible.value = false;
      message.success('ER 实体关系图坐标与虚拟连线已保存');
      loadDiagrams();
    }
  } finally {
    saving.value = false;
  }
}

async function handleDeleteCurrentDiagram() {
  if (!activeDiagramId.value) return;
  const { error } = await fetchDeleteWorkbenchErDiagram(activeDiagramId.value);
  if (!error) {
    message.success('已删除该 ER 布局方案');
    activeDiagramId.value = null;
    await loadDiagrams();
    await loadErGraph(null);
  }
}

async function handleExportPng() {
  if (!canvasRef.value) return;
  exportingPng.value = true;
  try {
    const dataUrl = await toPng(canvasRef.value, {
      backgroundColor: themeStore.darkMode ? '#14161a' : '#f8fafc',
      pixelRatio: 2
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${graphData.value?.dsName || 'tianshu'}_er_diagram.png`;
    a.click();
    message.success('已导出高清 ER 图 PNG');
  } catch {
    message.error('PNG 截图导出失败');
  } finally {
    exportingPng.value = false;
  }
}

async function handleExportDdl() {
  if (!selectedDsId.value) return;
  exportingDdl.value = true;
  try {
    const { data, error } = await fetchExportWorkbenchErDdl({
      dsId: selectedDsId.value,
      schemaName: schemaName.value.trim() || undefined,
      diagramId: activeDiagramId.value
    });
    if (!error && typeof data === 'string') {
      exportedDdl.value = data;
      ddlDrawerVisible.value = true;
    }
  } finally {
    exportingDdl.value = false;
  }
}

function copyExportedDdl() {
  window.navigator?.clipboard?.writeText(exportedDdl.value);
  message.success('已复制 ER 建表与外键 DDL');
}

watch(
  () => themeStore.darkMode,
  isDark => {
    flowEdges.value = flowEdges.value.map(edge => ({
      ...edge,
      labelStyle: { fontSize: '10px', fill: isDark ? '#cbd5e1' : '#334155' },
      labelBgStyle: { fill: isDark ? '#1e2025' : '#ffffff', fillOpacity: 0.92 }
    }));
  }
);

onMounted(async () => {
  const { data, error } = await fetchTreeDatasources();
  if (!error && data && data.length > 0) {
    datasources.value = data;
    const online = data.find(d => d.status === 'ONLINE') || data[0];
    selectedDsId.value = online.id;
    await Promise.all([loadDiagrams(), loadErGraph(null)]);
  }
});
</script>

<template>
  <div class="h-full min-h-620px flex flex-col gap-10px p-12px">
    <!-- 顶栏工具条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-8px rd-10px border border-slate-200/80 bg-white px-14px py-8px dark:border-white/10 dark:bg-[#18191c]"
    >
      <div class="flex flex-wrap items-center gap-8px">
        <span class="text-14px text-slate-900 font-600 dark:text-slate-100">ER 实体关系图</span>
        <NSelect
          v-model:value="selectedDsId"
          size="small"
          filterable
          :options="dsOptions"
          class="!w-200px"
          @update:value="
            activeDiagramId = null;
            schemaName = '';
            loadDiagrams();
            loadErGraph(null);
          "
        />
        <NInput
          v-model:value="schemaName"
          size="small"
          clearable
          placeholder="Schema(默认首模式)"
          class="!w-132px"
          @keyup.enter="loadErGraph(null)"
        />
        <NSelect
          v-if="diagrams.length"
          :value="activeDiagramId"
          size="small"
          clearable
          placeholder="已存布局方案"
          class="!w-150px"
          :options="diagrams.map(d => ({ label: d.diagramName, value: d.diagramId }))"
          @update:value="val => loadErGraph(val)"
        />
        <NCheckbox v-model:checked="includeInferred" size="small" @update:checked="loadErGraph(activeDiagramId)">
          智能逻辑推断
        </NCheckbox>
        <NButton size="small" type="primary" :loading="loading" @click="loadErGraph(activeDiagramId)">刷新图谱</NButton>
      </div>

      <div class="flex flex-wrap items-center gap-6px">
        <NButton size="tiny" secondary @click="handleAutoLayout">自动排布</NButton>
        <NButton v-if="canManageEr" size="tiny" secondary @click="openAddVirtualModal">+ 虚拟外键</NButton>
        <NButton v-if="canManageEr" size="tiny" type="primary" secondary @click="openSaveModal">保存布局</NButton>
        <NPopconfirm v-if="canManageEr && activeDiagramId" @positive-click="handleDeleteCurrentDiagram">
          <template #trigger>
            <NButton size="tiny" type="error" quaternary>删方案</NButton>
          </template>
          确认删除当前已保存的 ER 图布局方案？
        </NPopconfirm>
        <NButton size="tiny" quaternary :loading="exportingDdl" @click="handleExportDdl">导出 DDL</NButton>
        <NButton size="tiny" quaternary :loading="exportingPng" @click="handleExportPng">导出 PNG</NButton>
      </div>
    </div>

    <!-- 性能与统计状态条 -->
    <div
      v-if="graphData"
      class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-slate-200/75 bg-white px-12px py-6px text-11px dark:border-white/8 dark:bg-[#18191c]"
    >
      <div class="flex flex-wrap items-center gap-8px tabular-nums">
        <NTag size="tiny" :bordered="false" type="info">
          {{ graphData.fkSourceMode === 'LIVE_SINGLE_SQL' ? '1-SQL 活库批量外键' : '元数据缓存视图' }} ·
          {{ graphData.elapsedMs }} ms
        </NTag>
        <span>
          表节点
          <b>{{ graphData.tableCount }}</b>
        </span>
        <span class="text-blue-600 dark:text-sky-400">物理外键 {{ graphData.physicalFkCount }}</span>
        <span class="text-emerald-600 dark:text-emerald-400">虚拟外键 {{ graphData.virtualEdgeCount }}</span>
        <span class="text-slate-500 dark:text-slate-400">逻辑推断 {{ graphData.inferredEdgeCount }}</span>
      </div>
      <div v-if="virtualEdges.length" class="flex flex-wrap items-center gap-6px">
        <span class="text-slate-500 dark:text-slate-400">虚拟连线：</span>
        <NTag
          v-for="ve in virtualEdges"
          :key="ve.id"
          size="tiny"
          closable
          :bordered="false"
          type="success"
          @close="removeVirtualEdge(ve.id)"
        >
          {{ ve.sourceTable }}.{{ ve.sourceColumn }} → {{ ve.targetTable }}.{{ ve.targetColumn }}
        </NTag>
      </div>
    </div>

    <!-- VueFlow 交互画布 -->
    <div
      ref="canvasRef"
      class="er-canvas-shell min-h-460px flex-1 overflow-hidden rd-10px border border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-[#14161a]"
      :class="{ 'is-dark': themeStore.darkMode }"
    >
      <NSpin :show="loading" class="h-full" content-class="h-full">
        <VueFlow
          :id="flowId"
          :nodes="flowNodes"
          :edges="flowEdges"
          :node-types="nodeTypes"
          :min-zoom="0.2"
          :max-zoom="1.8"
          class="h-full w-full"
          @connect="handleConnect"
        >
          <Background :pattern-color="themeStore.darkMode ? '#2b2f3a' : '#cbd5e1'" :gap="20" />
          <Controls />
          <MiniMap
            :mask-color="themeStore.darkMode ? 'rgba(15, 23, 42, 0.72)' : 'rgba(241, 245, 249, 0.7)'"
            :node-color="themeStore.darkMode ? '#334155' : '#cbd5e1'"
          />
        </VueFlow>
      </NSpin>
    </div>

    <!-- 添加人工虚拟逻辑外键弹窗 -->
    <NModal v-model:show="virtualModalVisible" preset="card" title="添加人工虚拟逻辑外键" class="w-480px">
      <NForm label-placement="left" label-width="82" size="small">
        <NFormItem label="源表" required>
          <NSelect v-model:value="virtualForm.sourceTable" filterable :options="tableNameOptions" />
        </NFormItem>
        <NFormItem label="源字段" required>
          <NSelect
            v-model:value="virtualForm.sourceColumn"
            filterable
            :options="columnOptionsOf(virtualForm.sourceTable)"
          />
        </NFormItem>
        <NFormItem label="目标表" required>
          <NSelect v-model:value="virtualForm.targetTable" filterable :options="tableNameOptions" />
        </NFormItem>
        <NFormItem label="目标字段" required>
          <NSelect
            v-model:value="virtualForm.targetColumn"
            filterable
            :options="columnOptionsOf(virtualForm.targetTable)"
          />
        </NFormItem>
        <NFormItem label="基数关系">
          <NRadioGroup v-model:value="virtualForm.relationType">
            <NRadio value="N:1">多对一 (N:1)</NRadio>
            <NRadio value="1:1">一对一 (1:1)</NRadio>
            <NRadio value="1:N">一对多 (1:N)</NRadio>
          </NRadioGroup>
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="virtualModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmAddVirtualEdge">确认添加</NButton>
        </div>
      </template>
    </NModal>

    <!-- 保存 ER 布局弹窗 -->
    <NModal v-model:show="saveModalVisible" preset="card" title="保存 ER 实体关系图方案" class="w-440px">
      <NForm label-placement="left" label-width="80" size="small">
        <NFormItem label="方案名称" required>
          <NInput v-model:value="saveForm.diagramName" placeholder="如 警务核心模型 ER 图" />
        </NFormItem>
        <NFormItem label="可见范围">
          <NRadioGroup v-model:value="saveForm.scopeType">
            <NRadio value="PERSONAL">个人私有</NRadio>
            <NRadio value="TEAM">团队共享</NRadio>
          </NRadioGroup>
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="saveModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="submitSaveDiagram">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- ER 导出 DDL 抽屉 -->
    <NDrawer v-model:show="ddlDrawerVisible" width="min(740px, 92vw)">
      <NDrawerContent title="ER 实体关系图导出 DDL" closable :native-scrollbar="false">
        <div class="mb-8px flex justify-end">
          <NButton size="tiny" secondary @click="copyExportedDdl">复制全部 DDL</NButton>
        </div>
        <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
          <SqlCodeEditor
            :model-value="exportedDdl"
            :dialect="graphData?.dsType || 'postgresql'"
            readonly
            min-height="420px"
          />
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
.er-canvas-shell.is-dark :deep(.vue-flow__minimap) {
  background-color: #1c1e24;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.er-canvas-shell.is-dark :deep(.vue-flow__controls) {
  background-color: #1c1e24;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.er-canvas-shell.is-dark :deep(.vue-flow__controls-button) {
  background-color: #1c1e24;
  color: #cbd5e1;
  border-bottom-color: rgba(255, 255, 255, 0.1);
}

.er-canvas-shell.is-dark :deep(.vue-flow__controls-button:hover) {
  background-color: #2b2f3a;
}
</style>
