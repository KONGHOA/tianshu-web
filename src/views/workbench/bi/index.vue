<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useMessage } from 'naive-ui';
import { fetchTreeDatasources } from '@/service/api/metadata';
import {
  fetchDeleteWorkbenchBiChart,
  fetchDeleteWorkbenchBiDashboard,
  fetchPreviewWorkbenchBiChart,
  fetchSaveWorkbenchBiChart,
  fetchSaveWorkbenchBiDashboard,
  fetchWorkbenchBiCharts,
  fetchWorkbenchBiDashboards
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';
import BiChartCard from './components/bi-chart-card.vue';

defineOptions({
  name: 'WorkbenchSelfServiceBi'
});

const message = useMessage();
const { hasAuth } = useAuth();
const canManageBi = computed(() => hasAuth('workbench:bi:manage'));

const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);
const dashboards = ref<Api.Workbench.BiDashboard[]>([]);
const activeDashboardId = ref<CommonType.IdType | null>(null);
const charts = ref<Api.Workbench.BiChart[]>([]);
const loadingDashboards = ref(false);
const loadingCharts = ref(false);
const refreshTick = ref(0);
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

// 新建/编辑看板弹窗
const dashModalVisible = ref(false);
const savingDash = ref(false);
const dashForm = ref<{
  dashboardId: CommonType.IdType | null;
  title: string;
  description: string;
  scopeType: Api.Workbench.ScopeType;
  refreshIntervalSec: number;
}>({
  dashboardId: null,
  title: '',
  description: '',
  scopeType: 'PERSONAL',
  refreshIntervalSec: 0
});

// 图表编排抽屉
const chartDrawerVisible = ref(false);
const savingChart = ref(false);
const previewingChart = ref(false);
const previewResp = ref<Api.Workbench.BiChartQueryResp | null>(null);
const chartForm = ref<{
  chartId: CommonType.IdType | null;
  title: string;
  chartType: Api.Workbench.BiChartType;
  dsId: CommonType.IdType | null;
  schemaName: string;
  sqlText: string;
  xField: string;
  yFields: string[];
  colSpan: number;
  heightPx: number;
  sortOrder: number;
}>({
  chartId: null,
  title: '',
  chartType: 'BAR',
  dsId: null,
  schemaName: 'public',
  sqlText: '',
  xField: '',
  yFields: [],
  colSpan: 6,
  heightPx: 320,
  sortOrder: 0
});

const chartTypeOptions: Array<{ label: string; value: Api.Workbench.BiChartType }> = [
  { label: '柱状图 (BAR)', value: 'BAR' },
  { label: '折线图 (LINE)', value: 'LINE' },
  { label: '面积图 (AREA)', value: 'AREA' },
  { label: '饼图 (PIE)', value: 'PIE' },
  { label: '环形图 (DONUT)', value: 'DONUT' },
  { label: '横向条形 (H-BAR)', value: 'HORIZONTAL_BAR' },
  { label: 'KPI 指标卡', value: 'KPI' },
  { label: '散点图 (SCATTER)', value: 'SCATTER' },
  { label: '漏斗图 (FUNNEL)', value: 'FUNNEL' },
  { label: '明细表格 (TABLE)', value: 'TABLE' }
];

const activeDashboard = computed(
  () => dashboards.value.find(d => String(d.dashboardId) === String(activeDashboardId.value)) || null
);

const dsOptions = computed(() =>
  datasources.value.map(d => ({
    label: `${d.label} (${(d.dsType || 'DB').toUpperCase()})`,
    value: d.id
  }))
);

const previewColumnOptions = computed(() =>
  (previewResp.value?.columns || []).map(c => ({ label: c.name, value: c.name }))
);

const previewChartStub = computed<Api.Workbench.BiChart>(() => ({
  chartId: chartForm.value.chartId || 'preview',
  dashboardId: activeDashboardId.value || 'preview',
  title: chartForm.value.title || '实时预览图表',
  chartType: chartForm.value.chartType,
  dsId: chartForm.value.dsId || '',
  schemaName: chartForm.value.schemaName,
  sqlText: chartForm.value.sqlText,
  xField: chartForm.value.xField,
  yFieldsJson: JSON.stringify(chartForm.value.yFields || []),
  colSpan: chartForm.value.colSpan,
  heightPx: 260,
  sortOrder: 0
}));

function gridColClass(span: number) {
  if (span >= 12) return 'lg:col-span-12';
  if (span >= 8) return 'lg:col-span-8';
  if (span <= 4) return 'lg:col-span-4';
  return 'lg:col-span-6';
}

function resetAutoRefreshTimer() {
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
  const sec = activeDashboard.value?.refreshIntervalSec || 0;
  if (sec >= 15) {
    autoRefreshTimer = setInterval(() => {
      refreshTick.value += 1;
    }, sec * 1000);
  }
}

async function loadDashboards(preferId?: CommonType.IdType | null) {
  loadingDashboards.value = true;
  try {
    const { data, error } = await fetchWorkbenchBiDashboards();
    if (!error && data) {
      dashboards.value = data;
      const target = preferId ?? activeDashboardId.value;
      const hit = target ? data.find(d => String(d.dashboardId) === String(target)) : null;
      if (hit) {
        activeDashboardId.value = hit.dashboardId;
      } else if (data.length > 0) {
        activeDashboardId.value = data[0].dashboardId;
      } else {
        activeDashboardId.value = null;
        charts.value = [];
      }
      if (activeDashboardId.value) {
        await loadCharts(activeDashboardId.value);
      }
    }
  } finally {
    loadingDashboards.value = false;
  }
}

async function loadCharts(dashboardId: CommonType.IdType) {
  loadingCharts.value = true;
  try {
    const { data, error } = await fetchWorkbenchBiCharts(dashboardId);
    if (!error && data) {
      charts.value = data;
    }
  } finally {
    loadingCharts.value = false;
  }
}

function openCreateDashboardModal() {
  dashForm.value = {
    dashboardId: null,
    title: '',
    description: '',
    scopeType: 'PERSONAL',
    refreshIntervalSec: 0
  };
  dashModalVisible.value = true;
}

function openEditDashboardModal() {
  if (!activeDashboard.value) return;
  dashForm.value = {
    dashboardId: activeDashboard.value.dashboardId,
    title: activeDashboard.value.title,
    description: activeDashboard.value.description || '',
    scopeType: activeDashboard.value.scopeType,
    refreshIntervalSec: activeDashboard.value.refreshIntervalSec || 0
  };
  dashModalVisible.value = true;
}

async function submitSaveDashboard() {
  if (!dashForm.value.title.trim()) {
    message.warning('请输入看板标题');
    return;
  }
  savingDash.value = true;
  try {
    const { data, error } = await fetchSaveWorkbenchBiDashboard({
      dashboardId: dashForm.value.dashboardId,
      title: dashForm.value.title.trim(),
      description: dashForm.value.description.trim(),
      scopeType: dashForm.value.scopeType,
      refreshIntervalSec: dashForm.value.refreshIntervalSec
    });
    if (!error && data) {
      dashModalVisible.value = false;
      message.success('自助 BI 看板已保存');
      await loadDashboards(data.dashboardId);
    }
  } finally {
    savingDash.value = false;
  }
}

async function handleDeleteDashboard() {
  if (!activeDashboardId.value) return;
  const { error } = await fetchDeleteWorkbenchBiDashboard(activeDashboardId.value);
  if (!error) {
    message.success('看板及其图表已删除');
    activeDashboardId.value = null;
    await loadDashboards();
  }
}

function openAddChartDrawer() {
  if (!activeDashboardId.value) {
    message.warning('请先创建并选择一个 BI 看板');
    return;
  }
  const online = datasources.value.find(d => d.status === 'ONLINE') || datasources.value[0];
  chartForm.value = {
    chartId: null,
    title: '',
    chartType: 'BAR',
    dsId: online?.id ?? null,
    schemaName: 'public',
    sqlText: 'SELECT qqdw, COUNT(*) AS total_cnt\nFROM public.hcqq\nGROUP BY qqdw\nORDER BY total_cnt DESC\nLIMIT 15',
    xField: '',
    yFields: [],
    colSpan: 6,
    heightPx: 320,
    sortOrder: charts.value.length
  };
  previewResp.value = null;
  chartDrawerVisible.value = true;
}

function openEditChartDrawer(c: Api.Workbench.BiChart) {
  let yArr: string[] = [];
  try {
    const parsed = JSON.parse(c.yFieldsJson || '[]');
    if (Array.isArray(parsed)) yArr = parsed.map(String);
  } catch {
    // ignore
  }
  chartForm.value = {
    chartId: c.chartId,
    title: c.title,
    chartType: c.chartType as Api.Workbench.BiChartType,
    dsId: c.dsId,
    schemaName: c.schemaName || '',
    sqlText: c.sqlText,
    xField: c.xField || '',
    yFields: yArr,
    colSpan: c.colSpan || 6,
    heightPx: c.heightPx || 320,
    sortOrder: c.sortOrder || 0
  };
  previewResp.value = null;
  chartDrawerVisible.value = true;
}

async function handlePreviewChart() {
  if (!chartForm.value.dsId || !chartForm.value.sqlText.trim()) {
    message.warning('请选择数据源并填写只读取数 SQL');
    return;
  }
  previewingChart.value = true;
  try {
    const { data, error } = await fetchPreviewWorkbenchBiChart({
      dsId: chartForm.value.dsId,
      schemaName: chartForm.value.schemaName.trim() || undefined,
      sqlText: chartForm.value.sqlText.trim(),
      maxRows: 200
    });
    if (!error && data) {
      previewResp.value = data;
      if (data.allowed && data.columns?.length) {
        if (!chartForm.value.xField) chartForm.value.xField = data.columns[0].name;
        if (!chartForm.value.yFields.length && data.columns.length >= 2) {
          chartForm.value.yFields = [data.columns[1].name];
        }
      }
      if (!data.allowed) {
        message.warning(data.message || '安全门禁拦截');
      }
    }
  } finally {
    previewingChart.value = false;
  }
}

async function submitSaveChart() {
  if (
    !activeDashboardId.value ||
    !chartForm.value.title.trim() ||
    !chartForm.value.dsId ||
    !chartForm.value.sqlText.trim()
  ) {
    message.warning('请完整填写图表标题、数据源与取数 SQL');
    return;
  }
  savingChart.value = true;
  try {
    const { error } = await fetchSaveWorkbenchBiChart({
      chartId: chartForm.value.chartId,
      dashboardId: activeDashboardId.value,
      title: chartForm.value.title.trim(),
      chartType: chartForm.value.chartType,
      dsId: chartForm.value.dsId,
      schemaName: chartForm.value.schemaName.trim() || undefined,
      sqlText: chartForm.value.sqlText.trim(),
      xField: chartForm.value.xField,
      yFields: chartForm.value.yFields,
      colSpan: chartForm.value.colSpan,
      heightPx: chartForm.value.heightPx,
      sortOrder: chartForm.value.sortOrder
    });
    if (!error) {
      chartDrawerVisible.value = false;
      message.success('图表组件已保存至看板');
      await loadCharts(activeDashboardId.value);
    }
  } finally {
    savingChart.value = false;
  }
}

async function handleDeleteChart(chartId: CommonType.IdType) {
  const { error } = await fetchDeleteWorkbenchBiChart(chartId);
  if (!error && activeDashboardId.value) {
    message.success('图表已移除');
    await loadCharts(activeDashboardId.value);
  }
}

watch(
  () => activeDashboard.value?.refreshIntervalSec,
  () => resetAutoRefreshTimer(),
  { immediate: true }
);

onMounted(async () => {
  const dsRes = await fetchTreeDatasources();
  if (!dsRes.error && dsRes.data) datasources.value = dsRes.data;
  await loadDashboards();
});

onBeforeUnmount(() => {
  if (autoRefreshTimer) clearInterval(autoRefreshTimer);
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-12px p-12px">
    <!-- 顶部看板栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-10px rd-10px border border-slate-200/80 bg-white px-14px py-10px dark:border-white/10 dark:bg-[#18191c]"
    >
      <div class="flex flex-wrap items-center gap-10px">
        <span class="text-15px text-slate-900 font-600 dark:text-slate-100">自助 BI 看板</span>
        <NSelect
          :value="activeDashboardId"
          size="small"
          :loading="loadingDashboards"
          placeholder="选择或新建看板"
          class="!w-220px"
          :options="
            dashboards.map(d => ({
              label: `${d.title} (${d.scopeType === 'TEAM' ? '团队' : '个人'})`,
              value: d.dashboardId
            }))
          "
          @update:value="
            val => {
              activeDashboardId = val;
              if (val) loadCharts(val);
            }
          "
        />
        <NTag size="small" :bordered="false" type="success">观者隔离 · 实时安全过滤</NTag>
      </div>

      <div class="flex flex-wrap items-center gap-6px">
        <NButton v-if="activeDashboardId" size="small" secondary @click="refreshTick += 1">刷新全部图表</NButton>
        <NButton v-if="canManageBi && activeDashboardId" size="small" type="primary" @click="openAddChartDrawer">
          + 添加图表
        </NButton>
        <NButton v-if="canManageBi" size="small" secondary @click="openCreateDashboardModal">+ 新建看板</NButton>
        <NButton v-if="canManageBi && activeDashboardId" size="small" quaternary @click="openEditDashboardModal">
          看板设置
        </NButton>
        <NPopconfirm v-if="canManageBi && activeDashboardId" @positive-click="handleDeleteDashboard">
          <template #trigger>
            <NButton size="small" type="error" quaternary>删看板</NButton>
          </template>
          确认删除当前看板及其全部图表组件？
        </NPopconfirm>
      </div>
    </div>

    <!-- 观者安全防越权说明条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-emerald-200/80 bg-emerald-50/70 px-12px py-6px text-12px text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
    >
      <span>
        安全隔离保护：团队共享看板绝不复用创建者缓存结果，每张图表均按当前查看者身份实时执行分级拦截、动态脱敏并叠加操作者防泄密水印。
      </span>
      <span v-if="activeDashboard?.refreshIntervalSec" class="font-600 tabular-nums">
        自动刷新：每 {{ activeDashboard.refreshIntervalSec }} 秒
      </span>
    </div>

    <!-- 空看板引导或 12 列响应网格 -->
    <div
      v-if="!activeDashboardId"
      class="flex-center flex-1 flex-col gap-10px rd-10px border border-slate-200/80 bg-white py-60px dark:border-white/10 dark:bg-[#18191c]"
    >
      <div class="text-14px text-slate-700 font-600 dark:text-slate-200">尚未创建自助 BI 看板</div>
      <div class="text-12px text-slate-500 dark:text-slate-400">
        新建看板后，可直接用只读 SQL 编排柱状、折线、饼图、KPI 指标卡等 10 类可视化组件并一键共享给团队。
      </div>
      <NButton v-if="canManageBi" type="primary" size="small" @click="openCreateDashboardModal">立即新建看板</NButton>
    </div>

    <NSpin v-else :show="loadingCharts">
      <div
        v-if="!charts.length"
        class="flex-center flex-col gap-10px rd-10px border border-slate-200/80 bg-white py-56px dark:border-white/10 dark:bg-[#18191c]"
      >
        <div class="text-13px text-slate-600 dark:text-slate-300">看板「{{ activeDashboard?.title }}」暂无图表组件</div>
        <NButton v-if="canManageBi" type="primary" size="small" @click="openAddChartDrawer">+ 添加首张图表</NButton>
      </div>

      <div v-else class="grid grid-cols-1 gap-12px lg:grid-cols-12">
        <div v-for="c in charts" :key="String(c.chartId)" :class="gridColClass(c.colSpan)">
          <BiChartCard
            :chart="c"
            :can-manage="canManageBi"
            :refresh-tick="refreshTick"
            @edit="openEditChartDrawer"
            @delete="handleDeleteChart"
          />
        </div>
      </div>
    </NSpin>

    <!-- 新建/编辑看板弹窗 -->
    <NModal
      v-model:show="dashModalVisible"
      preset="card"
      :title="dashForm.dashboardId ? '编辑自助 BI 看板' : '新建自助 BI 看板'"
      class="w-480px"
    >
      <NForm label-placement="left" label-width="84" size="small">
        <NFormItem label="看板标题" required>
          <NInput v-model:value="dashForm.title" placeholder="如 核查请求分单位态势看板" />
        </NFormItem>
        <NFormItem label="业务说明">
          <NInput v-model:value="dashForm.description" type="textarea" :rows="2" placeholder="可选描述" />
        </NFormItem>
        <NFormItem label="可见范围">
          <NRadioGroup v-model:value="dashForm.scopeType">
            <NRadio value="PERSONAL">个人私有</NRadio>
            <NRadio value="TEAM">团队共享（观者隔离）</NRadio>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="自动刷新">
          <NSelect
            v-model:value="dashForm.refreshIntervalSec"
            :options="[
              { label: '关闭自动刷新', value: 0 },
              { label: '每 30 秒', value: 30 },
              { label: '每 60 秒', value: 60 },
              { label: '每 5 分钟', value: 300 }
            ]"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="dashModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingDash" @click="submitSaveDashboard">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 图表编排抽屉 -->
    <NDrawer v-model:show="chartDrawerVisible" width="min(780px, 94vw)">
      <NDrawerContent
        :title="chartForm.chartId ? '编辑图表组件' : '新增自助 BI 图表'"
        closable
        :native-scrollbar="false"
      >
        <div class="flex flex-col gap-12px">
          <div class="grid grid-cols-1 gap-10px md:grid-cols-3">
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">图表标题</div>
              <NInput v-model:value="chartForm.title" size="small" placeholder="如 各分局核查量 Top15" />
            </div>
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">图表类型</div>
              <NSelect v-model:value="chartForm.chartType" size="small" :options="chartTypeOptions" />
            </div>
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">数据源</div>
              <NSelect v-model:value="chartForm.dsId" size="small" filterable :options="dsOptions" />
            </div>
          </div>

          <div>
            <div class="mb-4px flex items-center justify-between">
              <span class="text-12px font-600">只读取数 SQL（入库前自动执行 AST 只读校验）</span>
              <NButton size="tiny" type="primary" secondary :loading="previewingChart" @click="handlePreviewChart">
                实时试跑预览
              </NButton>
            </div>
            <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
              <SqlCodeEditor v-model="chartForm.sqlText" min-height="130px" max-height="220px" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-10px md:grid-cols-4">
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">维度字段 (X)</div>
              <NSelect
                v-model:value="chartForm.xField"
                size="small"
                filterable
                tag
                :options="previewColumnOptions"
                placeholder="如 qqdw"
              />
            </div>
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">指标字段 (Y)</div>
              <NSelect
                v-model:value="chartForm.yFields"
                size="small"
                multiple
                filterable
                tag
                :options="previewColumnOptions"
                placeholder="如 total_cnt"
              />
            </div>
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">栅格宽度</div>
              <NSelect
                v-model:value="chartForm.colSpan"
                size="small"
                :options="[
                  { label: '1/3 宽 (4列)', value: 4 },
                  { label: '1/2 宽 (6列)', value: 6 },
                  { label: '2/3 宽 (8列)', value: 8 },
                  { label: '整行 (12列)', value: 12 }
                ]"
              />
            </div>
            <div>
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">高度 (px)</div>
              <NInputNumber
                v-model:value="chartForm.heightPx"
                size="small"
                :show-button="false"
                :min="220"
                :max="560"
              />
            </div>
          </div>

          <div v-if="previewResp">
            <div class="mb-6px text-12px font-600">实时观者隔离预览</div>
            <BiChartCard :chart="previewChartStub" :can-manage="false" :refresh-tick="0" :preview-data="previewResp" />
          </div>
        </div>

        <template #footer>
          <div class="flex justify-end gap-8px">
            <NButton size="small" @click="chartDrawerVisible = false">取消</NButton>
            <NButton size="small" type="primary" :loading="savingChart" @click="submitSaveChart">保存图表</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
