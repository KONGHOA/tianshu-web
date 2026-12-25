<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchGetLineageOverview } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import LineageGraphCanvas from './components/lineage-graph-canvas.vue';
import LineageCatalogPanel from './modules/lineage-catalog-panel.vue';
import MacroTopologyPanel from './modules/macro-topology-panel.vue';
import ParseCenterPanel from './modules/parse-center-panel.vue';
import SecurityAlertPanel from './modules/security-alert-panel.vue';

defineOptions({ name: 'GovernanceLineage' });

useDict('gov_org_layer');
useDict('gov_lineage_source');
useDict('gov_lineage_transform');
useDict('gov_lineage_risk_type');

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const canOpenExplorer = hasAuth('metadata:catalog:list');

const activeTab = ref<'macro' | 'catalog' | 'security' | 'parse'>('macro');
const overviewLoading = ref(false);
const overview = ref<Api.Governance.LineageOverview | null>(null);

const macroRef = ref<InstanceType<typeof MacroTopologyPanel> | null>(null);
const catalogRef = ref<InstanceType<typeof LineageCatalogPanel> | null>(null);
const securityRef = ref<InstanceType<typeof SecurityAlertPanel> | null>(null);

// 右侧滑出式血缘图谱抽屉（无需离开总览页即可深度探索单表血缘）
const graphDrawerShow = ref(false);
const drawerTable = ref<{
  tableId: CommonType.IdType;
  dsId?: CommonType.IdType | null;
  dsType?: string;
  tableName?: string;
  objectType?: string;
} | null>(null);

async function loadOverview() {
  overviewLoading.value = true;
  try {
    const { data, error } = await fetchGetLineageOverview();
    if (!error && data) {
      overview.value = data;
    }
  } finally {
    overviewLoading.value = false;
  }
}

function refreshAll() {
  loadOverview();
  macroRef.value?.reload();
  catalogRef.value?.reload();
  securityRef.value?.reload();
}

function handleFilterCatalogFromMacro(filter: { orgLayerCode?: string; dsId?: string; keyword?: string }) {
  activeTab.value = 'catalog';
  setTimeout(() => {
    catalogRef.value?.applyExternalFilter(filter);
  }, 60);
}

function handleInspectCatalogRow(row: Api.Governance.LineageCatalogRow) {
  drawerTable.value = {
    tableId: row.tableId,
    dsId: row.dsId,
    dsType: row.dsType,
    tableName: row.tableName,
    objectType: row.objectType
  };
  graphDrawerShow.value = true;
}

function handleInspectAlertTable(tableId: CommonType.IdType, tableName?: string) {
  drawerTable.value = {
    tableId,
    tableName: tableName || String(tableId)
  };
  graphDrawerShow.value = true;
}

function handleOpenExplorer(row: { tableId: CommonType.IdType; dsId?: CommonType.IdType | null }) {
  if (!row.dsId) {
    window.$message?.info('该资产暂缺数据源上下文，已保留在当前图谱抽屉查看');
    return;
  }
  router.push({
    path: '/metadata/explorer',
    query: {
      dsId: String(row.dsId),
      tableId: String(row.tableId),
      tab: 'lineage'
    }
  });
}

function handleDrillFromDrawer(tableId: CommonType.IdType, dsId?: CommonType.IdType | null) {
  if (dsId) {
    graphDrawerShow.value = false;
    handleOpenExplorer({ tableId, dsId });
  } else {
    drawerTable.value = { tableId, tableName: String(tableId) };
  }
}

onMounted(() => {
  loadOverview();
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (qTab === 'macro' || qTab === 'catalog' || qTab === 'security' || qTab === 'parse') {
    activeTab.value = qTab;
  }
  const qTableId = typeof route.query.tableId === 'string' ? route.query.tableId.trim() : '';
  if (qTableId) {
    const qDsId = typeof route.query.dsId === 'string' && route.query.dsId.trim() ? route.query.dsId.trim() : null;
    const qTableName =
      typeof route.query.tableName === 'string' && route.query.tableName.trim()
        ? route.query.tableName.trim()
        : qTableId;
    drawerTable.value = {
      tableId: qTableId,
      dsId: qDsId,
      tableName: qTableName
    };
    graphDrawerShow.value = true;
  }
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 顶部 5 维治理态势 KPI 卡 -->
    <NSpin :show="overviewLoading">
      <div class="grid grid-cols-1 gap-12px md:grid-cols-2 xl:grid-cols-5">
        <!-- KPI 1: 血缘覆盖率 -->
        <NCard size="small" :bordered="false" class="card-wrapper" content-class="!px-16px !py-14px">
          <div class="flex items-center justify-between text-12px text-slate-500">
            <span>血缘覆盖率</span>
            <icon-carbon-data-vis-4 class="text-16px text-primary" />
          </div>
          <div class="mt-8px flex items-baseline gap-6px">
            <span class="text-24px text-primary font-700 font-mono">
              {{ overview ? `${overview.coverageRate}%` : '-' }}
            </span>
          </div>
          <div class="mt-6px text-11.5px text-slate-400">
            已覆盖 {{ overview?.lineageCoveredTables ?? 0 }} / {{ overview?.totalActiveTables ?? 0 }} 张活跃表
          </div>
        </NCard>

        <!-- KPI 2: 表与列级血缘规模 -->
        <NCard size="small" :bordered="false" class="card-wrapper" content-class="!px-16px !py-14px">
          <div class="flex items-center justify-between text-12px text-slate-500">
            <span>血缘链路规模</span>
            <icon-carbon-flow-data class="text-16px text-emerald-500" />
          </div>
          <div class="mt-8px flex items-baseline gap-8px">
            <span class="text-24px text-slate-900 font-700 font-mono dark:text-slate-50">
              {{ overview?.totalTableEdges ?? 0 }}
            </span>
            <span class="text-12px text-emerald-600 font-500 dark:text-emerald-400">
              +{{ overview?.totalColumnEdges ?? 0 }} 列映射
            </span>
          </div>
          <div class="mt-6px text-11.5px text-slate-400">
            含跨数据源血缘 {{ overview?.crossDatasourceEdges ?? 0 }} 条
          </div>
        </NCard>

        <!-- KPI 3: GADSJ 231 安全传播预警 -->
        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper cursor-pointer transition-shadow hover:shadow-md"
          content-class="!px-16px !py-14px"
          @click="activeTab = 'security'"
        >
          <div class="flex items-center justify-between text-12px text-slate-500">
            <span>安全传播风险</span>
            <icon-carbon-security class="text-16px text-rose-500" />
          </div>
          <div class="mt-8px flex items-baseline gap-8px">
            <span
              class="text-24px font-700 font-mono"
              :class="(overview?.openSecurityAlerts ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'"
            >
              {{ overview?.openSecurityAlerts ?? 0 }}
            </span>
            <span v-if="(overview?.highRiskAlerts ?? 0) > 0" class="text-11.5px text-rose-500 font-600">
              高危 {{ overview?.highRiskAlerts }}
            </span>
          </div>
          <div class="mt-6px text-11.5px text-slate-400">
            降密 {{ overview?.downgradeAlertCount ?? 0 }} · 外溢 {{ overview?.acquireLeakAlertCount ?? 0 }} · 推导
            {{ overview?.derivationAlertCount ?? 0 }}
          </div>
        </NCard>

        <!-- KPI 4: 异常源表波及面 -->
        <NCard size="small" :bordered="false" class="card-wrapper" content-class="!px-16px !py-14px">
          <div class="flex items-center justify-between text-12px text-slate-500">
            <span>异常源表波及面</span>
            <icon-carbon-warning-alt class="text-16px text-amber-500" />
          </div>
          <div class="mt-8px flex items-baseline gap-6px">
            <span
              class="text-24px font-700 font-mono"
              :class="
                (overview?.abnormalImpactedTables ?? 0) > 0 ? 'text-amber-600' : 'text-slate-900 dark:text-slate-50'
              "
            >
              {{ overview?.abnormalImpactedTables ?? 0 }}
            </span>
            <span class="text-12px text-slate-400">张下游表</span>
          </div>
          <div class="mt-6px text-11.5px text-slate-400">上游断流/骤增异常实时传导统计</div>
        </NCard>

        <!-- KPI 5: 视图自动解析覆盖 -->
        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper cursor-pointer transition-shadow hover:shadow-md"
          content-class="!px-16px !py-14px"
          @click="activeTab = 'parse'"
        >
          <div class="flex items-center justify-between text-12px text-slate-500">
            <span>视图 DDL 自动解析</span>
            <icon-carbon-flash class="text-16px text-sky-500" />
          </div>
          <div class="mt-8px flex items-baseline gap-6px">
            <span class="text-24px text-slate-900 font-700 font-mono dark:text-slate-50">
              {{ overview?.parsedViews ?? 0 }}
            </span>
            <span class="text-13px text-slate-400 font-mono">/ {{ overview?.totalViews ?? 0 }}</span>
          </div>
          <div class="mt-6px text-11.5px text-slate-400">点击进入自动化解析与接入中心</div>
        </NCard>
      </div>
    </NSpin>

    <!-- 主功能 4 页签工作区 -->
    <NCard size="small" :bordered="false" class="card-wrapper flex-1" content-class="!px-16px !py-12px">
      <NTabs v-model:value="activeTab" type="line" animated>
        <NTabPane name="macro" tab="宏观血缘拓扑">
          <MacroTopologyPanel ref="macroRef" @filter-catalog="handleFilterCatalogFromMacro" />
        </NTabPane>

        <NTabPane name="catalog" tab="全域血缘资产检索">
          <LineageCatalogPanel
            ref="catalogRef"
            @inspect-lineage="handleInspectCatalogRow"
            @open-explorer="handleOpenExplorer"
            @updated="refreshAll"
          />
        </NTabPane>

        <NTabPane name="security">
          <template #tab>
            <div class="flex items-center gap-6px">
              <span>数据安全传播预警</span>
              <NTag v-if="(overview?.openSecurityAlerts ?? 0) > 0" size="tiny" :bordered="false" type="error" round>
                {{ overview?.openSecurityAlerts }}
              </NTag>
            </div>
          </template>
          <SecurityAlertPanel ref="securityRef" @inspect-table="handleInspectAlertTable" @changed="refreshAll" />
        </NTabPane>

        <NTabPane name="parse" tab="自动解析与接入中心">
          <ParseCenterPanel @parsed="refreshAll" />
        </NTabPane>
      </NTabs>
    </NCard>

    <!-- 全景图谱右侧预览抽屉 -->
    <NDrawer v-model:show="graphDrawerShow" width="84vw" placement="right">
      <NDrawerContent closable :native-scrollbar="false">
        <template #header>
          <div class="flex items-center justify-between gap-12px pr-24px">
            <div class="flex items-center gap-8px">
              <icon-carbon-flow-data class="text-18px text-primary" />
              <span class="font-700 font-mono">{{ drawerTable?.tableName || '数据血缘图谱' }}</span>
              <span class="text-12px text-slate-400 font-400">交互式上下游血缘深度探索</span>
            </div>
            <NButton
              v-if="drawerTable?.dsId && canOpenExplorer"
              size="tiny"
              type="primary"
              secondary
              @click="handleOpenExplorer(drawerTable)"
            >
              <template #icon>
                <icon-carbon-arrow-up-right class="text-13px" />
              </template>
              进入元数据浏览
            </NButton>
          </div>
        </template>

        <LineageGraphCanvas
          v-if="drawerTable"
          :table-id="drawerTable.tableId"
          :ds-id="drawerTable.dsId"
          :ds-type="drawerTable.dsType"
          :object-type="drawerTable.objectType"
          height="calc(100vh - 150px)"
          @drill-table="handleDrillFromDrawer"
        />
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
