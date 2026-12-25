<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { DataTableColumns, DataTableProps } from 'naive-ui';
import {
  NButton,
  NCollapse,
  NCollapseItem,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NEmpty,
  NForm,
  NFormItem,
  NFormItemGi,
  NGrid,
  NInput,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NSwitch,
  NTag
} from 'naive-ui';
import {
  fetchDeleteMonitorEngine,
  fetchMonitorDsResources,
  fetchMonitorEngineOverview,
  fetchMonitorZetaRuntime,
  fetchSaveMonitorEngine,
  fetchTestAllMonitorEngines,
  fetchTestMonitorEngine
} from '@/service/api/monitor/engine';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'MonitorEngine' });

type EngineTab = 'clusters' | 'zeta' | 'ds';
type TypeFilter = 'ALL' | Api.MonitorEngine.EngineType;
type HealthFilter = 'ALL' | 'ONLINE' | 'ABNORMAL';

const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const canManage = computed(() => hasAuth('monitor:engine:manage') || hasAuth('integration:cluster:manage'));
const canProbe = computed(
  () => hasAuth('monitor:engine:probe') || hasAuth('monitor:engine:manage') || hasAuth('integration:cluster:manage')
);

const activeTab = ref<EngineTab>('clusters');
const loading = ref(false);
const batchTesting = ref(false);
const testingId = ref<CommonType.IdType | null>(null);
const savingCluster = ref(false);

const typeFilter = ref<TypeFilter>('ALL');
const healthFilter = ref<HealthFilter>('ALL');
const keyword = ref('');

const summary = ref<Api.MonitorEngine.PlatformEngineSummary>({
  totalClusters: 0,
  onlineClusters: 0,
  offlineClusters: 0,
  unknownClusters: 0,
  zetaClusters: 0,
  dsClusters: 0,
  dorisCount: 0,
  dorisOnlineCount: 0
});
const clusters = ref<Api.MonitorEngine.EngineCluster[]>([]);
const dorisEngines = ref<Api.MonitorEngine.DorisEngineSummary[]>([]);

// 运行态监控（Zeta / DS）
const selectedZetaId = ref<CommonType.IdType | null>(null);
const zetaLoading = ref(false);
const zetaRuntime = ref<Api.MonitorEngine.ZetaRuntimeSnapshot | null>(null);

const selectedDsId = ref<CommonType.IdType | null>(null);
const dsLoading = ref(false);
const dsResources = ref<Api.MonitorEngine.DsClusterResources | null>(null);

// 注册 / 编辑抽屉
const drawerShow = ref(false);
const dsResourceFetching = ref(false);
const modalDsResources = ref<Api.MonitorEngine.DsClusterResources | null>(null);
const clusterForm = reactive({
  clusterId: null as CommonType.IdType | null,
  clusterCode: '',
  clusterName: '',
  engineType: 'SEATUNNEL_ZETA' as Api.MonitorEngine.EngineType,
  endpointUrl: 'http://127.0.0.1:8081',
  token: '',
  username: '',
  password: '',
  shadeIdentifier: 'sm4',
  zetaClusterName: 'tianshu-zeta',
  projectName: 'tianshu_integration',
  projectCode: '',
  workerGroup: 'default',
  tenantCode: 'default',
  environmentCode: '',
  warningGroupId: '',
  rawExtraConfig: {} as Record<string, any>,
  isDefault: '0' as '0' | '1',
  status: '1' as '0' | '1',
  remark: ''
});

const zetaClusters = computed(() => clusters.value.filter(c => c.engineType === 'SEATUNNEL_ZETA'));
const dsClusters = computed(() => clusters.value.filter(c => c.engineType === 'DOLPHINSCHEDULER'));

const filteredClusters = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return clusters.value.filter(c => {
    if (typeFilter.value !== 'ALL' && c.engineType !== typeFilter.value) return false;
    if (healthFilter.value === 'ONLINE' && c.healthStatus !== 'ONLINE') return false;
    if (healthFilter.value === 'ABNORMAL' && c.healthStatus === 'ONLINE') return false;
    if (!kw) return true;
    return (
      (c.clusterName || '').toLowerCase().includes(kw) ||
      (c.clusterCode || '').toLowerCase().includes(kw) ||
      (c.endpointUrl || '').toLowerCase().includes(kw)
    );
  });
});

const abnormalClusterCount = computed(
  () => Number(summary.value.offlineClusters || 0) + Number(summary.value.unknownClusters || 0)
);

const dsProjectOptions = computed(() => {
  const src = modalDsResources.value || dsResources.value;
  const list = Array.isArray(src?.projects) ? src.projects : [];
  return list.map(p => ({
    label: String(p.name || p.code),
    value: String(p.name || p.code),
    code: String(p.code || '')
  }));
});

const dsTenantOptions = computed(() => {
  const src = modalDsResources.value || dsResources.value;
  const list = Array.isArray(src?.tenants) ? src.tenants : [];
  return list.map(t => {
    const code = String(t.tenantCode || '');
    return { label: code, value: code };
  });
});

const dsWorkerGroupOptions = computed(() => {
  const src = modalDsResources.value || dsResources.value;
  const list = Array.isArray(src?.workerGroups) ? src.workerGroups : [];
  return list.map(w => {
    const name = typeof w === 'string' ? w : String(w?.name || '');
    return { label: name, value: name };
  });
});

const dsAlertGroupOptions = computed(() => {
  const src = modalDsResources.value || dsResources.value;
  const list = Array.isArray(src?.alertGroups) ? src.alertGroups : [];
  return list.map(a => ({ label: String(a.groupName || a.id), value: String(a.id || '') }));
});

// 解析 Zeta 运行态结构化指标（兼容 SeaTunnel 2.3.x 与 3.x 字段命名）
const zetaSummaryMetrics = computed(() => {
  const ov = (zetaRuntime.value?.overview || {}) as Record<string, any>;
  const workers = Array.isArray(zetaRuntime.value?.workers) ? zetaRuntime.value.workers : [];
  const nodes = Array.isArray(zetaRuntime.value?.nodes) ? zetaRuntime.value.nodes : [];
  const runningJobs = ov.runningJobs ?? ov.runningJobCount ?? ov.running ?? 0;
  const finishedJobs = ov.finishedJobs ?? ov.finishedJobCount ?? ov.finished ?? 0;
  const failedJobs = ov.failedJobs ?? ov.failedJobCount ?? ov.failed ?? 0;
  const version = ov.projectVersion ?? ov.version ?? zetaRuntime.value?.cluster?.engineVersion ?? '—';
  const workerCount = workers.length || nodes.length || ov.workers || 0;
  return {
    runningJobs,
    finishedJobs,
    failedJobs,
    workerCount,
    version: String(version || '—')
  };
});

interface ZetaNodeRow {
  key: string;
  address: string;
  role: string;
  cpuUsage: string;
  memoryUsage: string;
  slots: string;
  status: string;
}

const zetaNodeRows = computed<ZetaNodeRow[]>(() => {
  const rawNodes =
    Array.isArray(zetaRuntime.value?.nodes) && zetaRuntime.value.nodes.length
      ? zetaRuntime.value.nodes
      : Array.isArray(zetaRuntime.value?.workers)
        ? zetaRuntime.value.workers
        : [];
  return rawNodes.map((n: any, idx: number) => {
    const host = n?.host || n?.address || n?.memberAddress || `node-${idx + 1}`;
    const port = n?.port ? `:${n.port}` : '';
    const isMaster = Boolean(
      n?.isMaster ||
      String(n?.role || '')
        .toUpperCase()
        .includes('MASTER')
    );
    const cpu = n?.['cpu.percent'] ?? n?.cpuUsage ?? n?.cpu ?? '—';
    const memUsed = n?.['heap.memory.used'] ?? n?.memoryUsed;
    const memMax = n?.['heap.memory.max'] ?? n?.memoryMax;
    const mem = memUsed && memMax ? `${memUsed} / ${memMax}` : String(n?.memoryUsage || n?.memory || '—');
    const slots =
      n?.assignedSlots !== undefined || n?.totalSlots !== undefined
        ? `${n?.assignedSlots ?? 0} / ${n?.totalSlots ?? 0}`
        : String(n?.slots || '—');
    return {
      key: `${host}${port}-${idx}`,
      address: String(host).includes(':') ? String(host) : `${host}${port}`,
      role: isMaster ? 'Master / 协调节点' : 'Worker / 执行节点',
      cpuUsage: String(cpu),
      memoryUsage: mem,
      slots,
      status: n?.isLiteMember ? '轻量节点' : '运行中'
    };
  });
});

const zetaNodeColumns: DataTableColumns<ZetaNodeRow> = [
  { title: '节点地址', key: 'address', minWidth: 180 },
  { title: '节点角色', key: 'role', width: 160 },
  { title: 'Slot 分配', key: 'slots', width: 130 },
  { title: 'CPU 负载', key: 'cpuUsage', width: 120 },
  { title: '堆内存占用', key: 'memoryUsage', minWidth: 160 },
  { title: '状态', key: 'status', width: 96 }
];

const dsWorkerList = computed(() => {
  const list = Array.isArray(dsResources.value?.workerGroups) ? dsResources.value.workerGroups : [];
  return list.map(w => (typeof w === 'string' ? w : String(w?.name || 'default')));
});

const dsProjectList = computed(() => (Array.isArray(dsResources.value?.projects) ? dsResources.value.projects : []));

const dsTenantList = computed(() => (Array.isArray(dsResources.value?.tenants) ? dsResources.value.tenants : []));

const dsAlertGroupList = computed(() =>
  Array.isArray(dsResources.value?.alertGroups) ? dsResources.value.alertGroups : []
);

const dsEnvList = computed(() =>
  Array.isArray(dsResources.value?.environments) ? dsResources.value.environments : []
);

const tableThemeOverrides = computed<DataTableProps['themeOverrides']>(() =>
  themeStore.darkMode
    ? {
        thColor: '#232327',
        thTextColor: '#98a2b3',
        thFontWeight: '500',
        thPaddingSmall: '9px 14px',
        tdPaddingSmall: '10px 14px',
        tdColor: '#1c1c1e',
        tdColorHover: '#24252a',
        borderColor: 'rgba(255, 255, 255, 0.08)'
      }
    : {
        thColor: '#f8fafc',
        thTextColor: '#526074',
        thFontWeight: '500',
        thPaddingSmall: '9px 14px',
        tdPaddingSmall: '10px 14px',
        tdColor: '#ffffff',
        tdColorHover: '#f8fafc',
        borderColor: 'rgba(15, 23, 42, 0.07)'
      }
);

function formatShortTime(raw?: string | null): string {
  if (!raw) return '尚未探活';
  const s = String(raw).replace('T', ' ');
  return s.length >= 16 ? s.slice(5, 16) : s;
}

function engineLabel(type: Api.MonitorEngine.EngineType): string {
  return type === 'SEATUNNEL_ZETA' ? '同步计算引擎' : '定时调度引擎';
}

function statusMeta(status?: string) {
  if (status === 'ONLINE') {
    return {
      label: '在线',
      dot: 'bg-[#0F8A43] dark:bg-emerald-400',
      cls: 'text-[#0F8A43] dark:text-emerald-400'
    };
  }
  if (status === 'OFFLINE') {
    return {
      label: '离线',
      dot: 'bg-[#C81E2B] dark:bg-rose-400',
      cls: 'rd-6px bg-[#C81E2B]/10 px-7px py-1.5px text-[#C81E2B] font-600 dark:bg-rose-500/20 dark:text-rose-300'
    };
  }
  if (status === 'DEGRADED') {
    return {
      label: '降级',
      dot: 'bg-[#B45309] dark:bg-amber-400',
      cls: 'text-[#B45309] font-500 dark:text-amber-300'
    };
  }
  return {
    label: '未探测',
    dot: 'bg-[#94A3B8] dark:bg-slate-500',
    cls: 'text-[#526074] dark:text-[#98A2B3]'
  };
}

function clusterConfigSummary(c: Api.MonitorEngine.EngineCluster): string {
  const extra = c.extraConfigJson || {};
  if (c.engineType === 'SEATUNNEL_ZETA') {
    const alg = String(extra.shadeIdentifier || 'sm4').toUpperCase();
    const id = extra.clusterName ? `标识 ${extra.clusterName}` : '默认集群';
    return `${id} · ${alg} 配置加密`;
  }
  const proj = extra.projectName || 'tianshu_integration';
  const wg = extra.workerGroup || 'default';
  const tenant = extra.tenantCode || 'default';
  return `项目 ${proj} · 租户 ${tenant} · 分组 ${wg}`;
}

async function loadOverview() {
  loading.value = true;
  try {
    const { data, error } = await fetchMonitorEngineOverview();
    if (!error && data) {
      summary.value = data.summary || summary.value;
      clusters.value = data.clusters || [];
      dorisEngines.value = data.dorisEngines || [];
      if (!selectedZetaId.value && zetaClusters.value.length) {
        selectedZetaId.value = zetaClusters.value[0].clusterId;
      }
      if (!selectedDsId.value && dsClusters.value.length) {
        selectedDsId.value = dsClusters.value[0].clusterId;
      }
    }
  } finally {
    loading.value = false;
  }
}

async function loadZetaRuntime() {
  zetaLoading.value = true;
  try {
    const { data, error } = await fetchMonitorZetaRuntime(selectedZetaId.value);
    if (!error && data) {
      zetaRuntime.value = data;
    }
  } finally {
    zetaLoading.value = false;
  }
}

async function loadDsResources() {
  dsLoading.value = true;
  try {
    const { data, error } = await fetchMonitorDsResources(selectedDsId.value);
    if (!error && data) {
      dsResources.value = data;
    }
  } finally {
    dsLoading.value = false;
  }
}

function handleSwitchTab(tab: EngineTab) {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  if (tab === 'zeta') {
    loadZetaRuntime();
  } else if (tab === 'ds') {
    loadDsResources();
  }
}

function inspectClusterRuntime(c: Api.MonitorEngine.EngineCluster) {
  if (c.engineType === 'SEATUNNEL_ZETA') {
    selectedZetaId.value = c.clusterId;
    activeTab.value = 'zeta';
    loadZetaRuntime();
  } else {
    selectedDsId.value = c.clusterId;
    activeTab.value = 'ds';
    loadDsResources();
  }
}

async function handleTestOne(c: Api.MonitorEngine.EngineCluster) {
  testingId.value = c.clusterId;
  try {
    const { data, error } = await fetchTestMonitorEngine(c.clusterId);
    if (!error && data) {
      if (data.connected) {
        window.$message?.success(`连通正常：${c.clusterName}${data.version ? ` (${data.version})` : ''}`);
      } else {
        window.$message?.warning(`未连通：${data.message || '请确认服务端口与网络可达'}`);
      }
      await loadOverview();
      if (activeTab.value === 'zeta' && c.engineType === 'SEATUNNEL_ZETA') loadZetaRuntime();
      if (activeTab.value === 'ds' && c.engineType === 'DOLPHINSCHEDULER') loadDsResources();
    }
  } finally {
    testingId.value = null;
  }
}

async function handleTestAll() {
  batchTesting.value = true;
  try {
    const { data, error } = await fetchTestAllMonitorEngines();
    if (!error && Array.isArray(data)) {
      const okCnt = data.filter(r => r.connected).length;
      window.$message?.info(`批量探活完成：在线 ${okCnt} / ${data.length}`);
      await loadOverview();
    }
  } finally {
    batchTesting.value = false;
  }
}

async function handleCopyEndpoint(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    window.$message?.success('已复制接入地址');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

function openClusterDrawer(row?: Api.MonitorEngine.EngineCluster) {
  modalDsResources.value = null;
  if (row) {
    const extra = { ...row.extraConfigJson };
    Object.assign(clusterForm, {
      clusterId: row.clusterId,
      clusterCode: row.clusterCode,
      clusterName: row.clusterName,
      engineType: row.engineType,
      endpointUrl: row.endpointUrl,
      token: '',
      username: String(row.authConfig?.username || ''),
      password: '',
      shadeIdentifier: String(extra.shadeIdentifier || 'sm4'),
      zetaClusterName: String(extra.clusterName || 'tianshu-zeta'),
      projectName: String(extra.projectName || 'tianshu_integration'),
      projectCode: extra.projectCode ? String(extra.projectCode) : '',
      workerGroup: String(extra.workerGroup || 'default'),
      tenantCode: String(extra.tenantCode || 'default'),
      environmentCode: extra.environmentCode ? String(extra.environmentCode) : '',
      warningGroupId: extra.warningGroupId ? String(extra.warningGroupId) : '',
      rawExtraConfig: extra,
      isDefault: row.isDefault,
      status: row.status,
      remark: row.remark || ''
    });
  } else {
    Object.assign(clusterForm, {
      clusterId: null,
      clusterCode: '',
      clusterName: '',
      engineType: 'SEATUNNEL_ZETA' as Api.MonitorEngine.EngineType,
      endpointUrl: 'http://127.0.0.1:8081',
      token: '',
      username: '',
      password: '',
      shadeIdentifier: 'sm4',
      zetaClusterName: 'tianshu-zeta',
      projectName: 'tianshu_integration',
      projectCode: '',
      workerGroup: 'default',
      tenantCode: 'default',
      environmentCode: '',
      warningGroupId: '',
      rawExtraConfig: {},
      isDefault: '0' as '0' | '1',
      status: '1' as '0' | '1',
      remark: ''
    });
  }
  drawerShow.value = true;
}

async function fetchDsResourcesForDrawer() {
  dsResourceFetching.value = true;
  try {
    const { data, error } = await fetchMonitorDsResources(clusterForm.clusterId);
    if (!error && data) {
      modalDsResources.value = data;
      const tenants = Array.isArray(data.tenants) ? data.tenants : [];
      const workers = Array.isArray(data.workerGroups) ? data.workerGroups : [];
      const projects = Array.isArray(data.projects) ? data.projects : [];
      const alertGroups = Array.isArray(data.alertGroups) ? data.alertGroups : [];
      if (tenants.length && !clusterForm.tenantCode) {
        clusterForm.tenantCode = String(tenants[0].tenantCode || 'default');
      }
      if (workers.length && !clusterForm.workerGroup) {
        clusterForm.workerGroup = typeof workers[0] === 'string' ? workers[0] : String(workers[0]?.name || 'default');
      }
      if (projects.length) {
        const hit = projects.find(p => p.name === clusterForm.projectName) || projects[0];
        if (hit) {
          clusterForm.projectName = String(hit.name || '');
          clusterForm.projectCode = String(hit.code || '');
        }
      }
      if (alertGroups.length && !clusterForm.warningGroupId) {
        clusterForm.warningGroupId = String(alertGroups[0].id || '');
      }
      window.$message?.success(
        `已拉取调度资源：项目 ${projects.length} / 租户 ${tenants.length} / 分组 ${workers.length}`
      );
    }
  } finally {
    dsResourceFetching.value = false;
  }
}

async function submitCluster() {
  if (!clusterForm.clusterCode.trim() || !clusterForm.clusterName.trim() || !clusterForm.endpointUrl.trim()) {
    window.$message?.warning('请填写集群编码、集群名称与接入地址');
    return;
  }
  savingCluster.value = true;
  try {
    const authConfig: Record<string, any> = {};
    if (clusterForm.engineType === 'DOLPHINSCHEDULER') {
      if (clusterForm.token.trim()) authConfig.token = clusterForm.token.trim();
    } else {
      if (clusterForm.username.trim()) authConfig.username = clusterForm.username.trim();
      if (clusterForm.password.trim()) authConfig.password = clusterForm.password.trim();
    }

    const extraConfigJson: Record<string, any> = { ...clusterForm.rawExtraConfig };
    if (clusterForm.engineType === 'DOLPHINSCHEDULER') {
      extraConfigJson.projectName = clusterForm.projectName.trim() || 'tianshu_integration';
      if (clusterForm.projectCode.trim()) extraConfigJson.projectCode = clusterForm.projectCode.trim();
      extraConfigJson.workerGroup = clusterForm.workerGroup.trim() || 'default';
      extraConfigJson.tenantCode = clusterForm.tenantCode.trim() || 'default';
      if (clusterForm.environmentCode.trim()) extraConfigJson.environmentCode = clusterForm.environmentCode.trim();
      if (clusterForm.warningGroupId.trim()) extraConfigJson.warningGroupId = clusterForm.warningGroupId.trim();
    } else {
      extraConfigJson.shadeIdentifier = clusterForm.shadeIdentifier || 'sm4';
      extraConfigJson.clusterName = clusterForm.zetaClusterName.trim() || 'tianshu-zeta';
    }

    const { error } = await fetchSaveMonitorEngine({
      clusterId: clusterForm.clusterId,
      clusterCode: clusterForm.clusterCode.trim(),
      clusterName: clusterForm.clusterName.trim(),
      engineType: clusterForm.engineType,
      endpointUrl: clusterForm.endpointUrl.trim(),
      authConfig: Object.keys(authConfig).length ? authConfig : undefined,
      extraConfigJson,
      isDefault: clusterForm.isDefault,
      status: clusterForm.status,
      remark: clusterForm.remark.trim()
    });
    if (!error) {
      window.$message?.success('引擎集群配置已国密 SM4 加密保存');
      drawerShow.value = false;
      await loadOverview();
    }
  } finally {
    savingCluster.value = false;
  }
}

async function handleDeleteCluster(id: CommonType.IdType) {
  const { error } = await fetchDeleteMonitorEngine(id);
  if (!error) {
    window.$message?.success('引擎集群已删除');
    await loadOverview();
  }
}

function handleKpiClick(target: 'all' | 'online' | 'abnormal' | 'doris') {
  activeTab.value = 'clusters';
  if (target === 'all') {
    typeFilter.value = 'ALL';
    healthFilter.value = 'ALL';
  } else if (target === 'online') {
    healthFilter.value = healthFilter.value === 'ONLINE' ? 'ALL' : 'ONLINE';
  } else if (target === 'abnormal') {
    healthFilter.value = healthFilter.value === 'ABNORMAL' ? 'ALL' : 'ABNORMAL';
  } else if (target === 'doris') {
    document.getElementById('monitor-doris-strip')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function handleRefreshCurrent() {
  loadOverview();
  if (activeTab.value === 'zeta') loadZetaRuntime();
  if (activeTab.value === 'ds') loadDsResources();
}

onMounted(() => {
  loadOverview();
});

onActivated(() => {
  loadOverview();
});
</script>

<template>
  <div class="eng-page w-full flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
    <!-- 顶部标题与操作栏 -->
    <div class="eng-surface flex flex-wrap items-center justify-between gap-12px px-18px py-14px">
      <div class="min-w-0 flex flex-col gap-3px">
        <div class="flex items-center gap-8px">
          <h1 class="m-0 text-17px text-[#0F172A] font-600 tracking-tight dark:text-slate-100">计算与调度引擎</h1>
          <span class="eng-pill-muted text-11.5px">平台基础设施</span>
        </div>
        <p class="m-0 text-12.5px text-[#526074] dark:text-[#98A2B3]">
          统一纳管同步计算集群、定时调度集群及数仓计算底座，提供 SM4 凭据托管、连通性探活与节点运行态监测
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-8px">
        <NButton size="small" secondary :loading="loading" @click="handleRefreshCurrent">刷新</NButton>
        <NButton v-if="canProbe" size="small" secondary :loading="batchTesting" @click="handleTestAll">
          全部探活
        </NButton>
        <NButton v-if="canManage" size="small" type="primary" @click="openClusterDrawer()">注册引擎集群</NButton>
      </div>
    </div>

    <!-- 4 格轻量健康指标带 -->
    <div class="eng-surface eng-kpi-grid grid grid-cols-2 overflow-hidden lg:grid-cols-4">
      <button
        type="button"
        class="eng-kpi-cell"
        :class="{ 'is-active': healthFilter === 'ALL' && typeFilter === 'ALL' }"
        @click="handleKpiClick('all')"
      >
        <span class="text-12px text-[#526074] dark:text-[#98A2B3]">纳管引擎集群</span>
        <div class="mt-6px flex items-baseline gap-6px tabular-nums">
          <span class="font-mono text-22px text-[#0F172A] font-600 dark:text-slate-100">
            {{ summary.totalClusters }}
          </span>
          <span class="text-11.5px text-[#526074] dark:text-[#98A2B3]">套</span>
        </div>
        <span class="mt-4px text-11.5px text-[#64748B] dark:text-slate-400">
          同步计算 {{ summary.zetaClusters }} · 定时调度 {{ summary.dsClusters }}
        </span>
      </button>

      <button
        type="button"
        class="eng-kpi-cell"
        :class="{ 'is-active': healthFilter === 'ONLINE' }"
        @click="handleKpiClick('online')"
      >
        <span class="text-12px text-[#526074] dark:text-[#98A2B3]">在线健康集群</span>
        <div class="mt-6px flex items-baseline gap-6px tabular-nums">
          <span class="font-mono text-22px text-[#0F8A43] font-600 dark:text-emerald-400">
            {{ summary.onlineClusters }}
          </span>
          <span class="text-11.5px text-[#526074] dark:text-[#98A2B3]">/ {{ summary.totalClusters }}</span>
        </div>
        <span class="mt-4px text-11.5px text-[#64748B] dark:text-slate-400">最近一次探活连通正常</span>
      </button>

      <button
        type="button"
        class="eng-kpi-cell"
        :class="{ 'is-active': healthFilter === 'ABNORMAL', 'is-danger': summary.offlineClusters > 0 }"
        @click="handleKpiClick('abnormal')"
      >
        <span class="text-12px text-[#526074] dark:text-[#98A2B3]">离线 / 未探测</span>
        <div class="mt-6px flex items-baseline gap-6px tabular-nums">
          <span
            class="font-mono text-22px font-600"
            :class="
              summary.offlineClusters > 0 ? 'text-[#C81E2B] dark:text-rose-400' : 'text-[#0F172A] dark:text-slate-100'
            "
          >
            {{ abnormalClusterCount }}
          </span>
          <span class="text-11.5px text-[#526074] dark:text-[#98A2B3]">套</span>
        </div>
        <span class="mt-4px text-11.5px text-[#64748B] dark:text-slate-400">
          离线 {{ summary.offlineClusters }} · 未探测 {{ summary.unknownClusters }}
        </span>
      </button>

      <button type="button" class="eng-kpi-cell" @click="handleKpiClick('doris')">
        <span class="text-12px text-[#526074] dark:text-[#98A2B3]">数仓计算底座（Doris）</span>
        <div class="mt-6px flex items-baseline gap-6px tabular-nums">
          <span class="font-mono text-22px text-[#0F172A] font-600 dark:text-slate-100">
            {{ summary.dorisOnlineCount }}
          </span>
          <span class="text-11.5px text-[#526074] dark:text-[#98A2B3]">/ {{ summary.dorisCount }} 在线</span>
        </div>
        <span class="mt-4px text-11.5px text-[#64748B] dark:text-slate-400">只读联展 · 源自元数据中心</span>
      </button>
    </div>

    <!-- 主内容面板 -->
    <div class="eng-surface flex flex-col overflow-hidden">
      <!-- Segmented 导航与上下文筛选栏 -->
      <div
        class="flex flex-wrap items-center justify-between gap-10px border-b border-[#0F172A]/[0.07] px-16px py-11px dark:border-white/8"
      >
        <div class="eng-segmented" role="tablist">
          <button
            type="button"
            class="eng-seg-btn"
            :class="{ 'is-selected': activeTab === 'clusters' }"
            @click="handleSwitchTab('clusters')"
          >
            集群配置与健康
          </button>
          <button
            type="button"
            class="eng-seg-btn"
            :class="{ 'is-selected': activeTab === 'zeta' }"
            @click="handleSwitchTab('zeta')"
          >
            同步计算运行态
          </button>
          <button
            type="button"
            class="eng-seg-btn"
            :class="{ 'is-selected': activeTab === 'ds' }"
            @click="handleSwitchTab('ds')"
          >
            定时调度元资源
          </button>
        </div>

        <div v-if="activeTab === 'clusters'" class="flex flex-wrap items-center gap-8px">
          <NSelect
            v-model:value="typeFilter"
            size="small"
            style="width: 144px"
            :options="[
              { label: '全部引擎类型', value: 'ALL' },
              { label: '同步计算引擎', value: 'SEATUNNEL_ZETA' },
              { label: '定时调度引擎', value: 'DOLPHINSCHEDULER' }
            ]"
          />
          <NInput
            v-model:value="keyword"
            size="small"
            clearable
            placeholder="搜索集群名称、编码或地址"
            style="width: 220px"
          />
        </div>

        <div v-else-if="activeTab === 'zeta'" class="flex items-center gap-8px">
          <NSelect
            v-model:value="selectedZetaId"
            size="small"
            style="width: 220px"
            placeholder="选择同步计算集群"
            :options="zetaClusters.map(c => ({ label: c.clusterName, value: c.clusterId }))"
            @update:value="loadZetaRuntime"
          />
          <NButton size="small" secondary :loading="zetaLoading" @click="loadZetaRuntime">刷新监控</NButton>
        </div>

        <div v-else class="flex items-center gap-8px">
          <NSelect
            v-model:value="selectedDsId"
            size="small"
            style="width: 220px"
            placeholder="选择定时调度集群"
            :options="dsClusters.map(c => ({ label: c.clusterName, value: c.clusterId }))"
            @update:value="loadDsResources"
          />
          <NButton size="small" secondary :loading="dsLoading" @click="loadDsResources">刷新资源</NButton>
        </div>
      </div>

      <!-- Tab 1: 集群配置与健康 -->
      <NSpin v-if="activeTab === 'clusters'" :show="loading">
        <div class="flex flex-col gap-16px p-16px">
          <div v-if="!filteredClusters.length" class="py-48px">
            <NEmpty description="暂无匹配的引擎集群">
              <template #extra>
                <NButton v-if="canManage" size="small" type="primary" @click="openClusterDrawer()">
                  注册引擎集群
                </NButton>
              </template>
            </NEmpty>
          </div>

          <div v-else class="grid grid-cols-1 gap-12px xl:grid-cols-2">
            <div
              v-for="c in filteredClusters"
              :key="String(c.clusterId)"
              class="eng-card flex flex-col gap-12px p-16px"
            >
              <div class="flex items-start justify-between gap-10px">
                <div class="min-w-0 flex flex-col gap-4px">
                  <div class="flex flex-wrap items-center gap-6px">
                    <span
                      class="shrink-0 rd-4px px-6px py-1.5px text-11px font-600 leading-none"
                      :class="
                        c.engineType === 'SEATUNNEL_ZETA'
                          ? 'bg-[#0284C7]/[0.09] text-[#0284C7] dark:bg-sky-500/20 dark:text-sky-300'
                          : 'bg-[#6D28D9]/[0.09] text-[#6D28D9] dark:bg-violet-500/20 dark:text-violet-300'
                      "
                    >
                      {{ engineLabel(c.engineType) }}
                    </span>
                    <span class="truncate text-14.5px text-[#0F172A] font-600 dark:text-slate-100">
                      {{ c.clusterName }}
                    </span>
                    <NTag v-if="c.isDefault === '1'" size="tiny" :bordered="false" type="primary">默认</NTag>
                    <NTag v-if="c.status === '0'" size="tiny" :bordered="false" type="warning">已停用</NTag>
                  </div>
                  <div class="flex flex-wrap items-center gap-8px text-12px text-[#526074] dark:text-[#98A2B3]">
                    <span class="font-mono">{{ c.clusterCode }}</span>
                    <span v-if="c.engineVersion" class="font-mono">· v{{ c.engineVersion }}</span>
                    <span>· {{ clusterConfigSummary(c) }}</span>
                  </div>
                </div>

                <span
                  class="inline-flex shrink-0 items-center gap-5px whitespace-nowrap text-12.5px"
                  :class="statusMeta(c.healthStatus).cls"
                >
                  <span
                    class="h-6px w-6px shrink-0 rd-full"
                    :class="statusMeta(c.healthStatus).dot"
                    aria-hidden="true"
                  />
                  {{ statusMeta(c.healthStatus).label }}
                </span>
              </div>

              <!-- 接入地址与最近探活摘要 -->
              <div class="eng-subbox flex flex-col gap-6px px-12px py-9px">
                <div class="flex items-center justify-between gap-8px">
                  <span class="truncate font-mono text-12px text-[#0F172A] dark:text-slate-200">
                    {{ c.endpointUrl }}
                  </span>
                  <NButton size="tiny" quaternary @click="handleCopyEndpoint(c.endpointUrl)">复制地址</NButton>
                </div>
                <div
                  class="flex flex-wrap items-center justify-between gap-8px text-11.5px text-[#64748B] dark:text-slate-400"
                >
                  <span class="truncate">
                    {{ c.lastCheckMsg || (c.remark ? c.remark : '等待执行连通性探活') }}
                  </span>
                  <span class="shrink-0 font-mono tabular-nums">探活：{{ formatShortTime(c.lastCheckTime) }}</span>
                </div>
              </div>

              <!-- 底部操作栏 -->
              <div class="flex flex-wrap items-center justify-between gap-8px pt-2px">
                <span class="truncate text-11.5px text-[#64748B] dark:text-slate-400">
                  {{ c.remark || '凭据已通过国密 SM4 加密托管' }}
                </span>
                <div class="flex items-center gap-4px">
                  <NButton
                    v-if="canProbe"
                    size="tiny"
                    secondary
                    :loading="testingId === c.clusterId"
                    @click="handleTestOne(c)"
                  >
                    实时探活
                  </NButton>
                  <NButton size="tiny" quaternary type="primary" @click="inspectClusterRuntime(c)">运行详情</NButton>
                  <NButton v-if="canManage" size="tiny" quaternary @click="openClusterDrawer(c)">编辑</NButton>
                  <NPopconfirm
                    v-if="canManage"
                    positive-text="确认删除"
                    negative-text="取消"
                    @positive-click="handleDeleteCluster(c.clusterId)"
                  >
                    <template #trigger>
                      <NButton size="tiny" quaternary type="error">删除</NButton>
                    </template>
                    确认删除引擎集群「{{ c.clusterName }}」？若仍有同步任务绑定该集群将被自动拦截。
                  </NPopconfirm>
                </div>
              </div>
            </div>
          </div>

          <!-- 只读联展：数仓计算底座（Doris，单一真相源来自元数据中心） -->
          <div
            id="monitor-doris-strip"
            class="eng-subbox flex flex-col gap-10px border-t border-[#0F172A]/[0.06] p-14px dark:border-white/8"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex items-center gap-8px">
                <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">数仓计算底座（Doris）</span>
                <span class="eng-pill-muted text-11px">只读联展 · 配置归口元数据中心</span>
              </div>
              <NButton size="tiny" quaternary type="primary" @click="router.push('/metadata/datasource')">
                前往数据源管理 →
              </NButton>
            </div>

            <div v-if="!dorisEngines.length" class="text-12px text-[#64748B] dark:text-slate-400">
              尚未在元数据中心登记 Doris 数仓数据源。
            </div>
            <div v-else class="grid grid-cols-1 gap-8px md:grid-cols-2 xl:grid-cols-3">
              <div
                v-for="d in dorisEngines"
                :key="String(d.dsId)"
                class="eng-mini-card flex items-center justify-between gap-10px px-12px py-9px"
              >
                <div class="min-w-0 flex flex-col gap-2px">
                  <span class="truncate text-12.5px text-[#0F172A] font-500 dark:text-slate-100">{{ d.dsName }}</span>
                  <span class="truncate font-mono text-11.5px text-[#64748B] dark:text-slate-400">
                    {{ d.connSummary || 'Doris JDBC / StreamLoad 节点' }}
                  </span>
                </div>
                <span
                  class="inline-flex shrink-0 items-center gap-5px whitespace-nowrap text-12px"
                  :class="statusMeta(d.healthStatus).cls"
                >
                  <span class="h-6px w-6px rd-full" :class="statusMeta(d.healthStatus).dot" aria-hidden="true" />
                  {{ statusMeta(d.healthStatus).label }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </NSpin>

      <!-- Tab 2: 同步计算引擎运行态（SeaTunnel Zeta） -->
      <NSpin v-else-if="activeTab === 'zeta'" :show="zetaLoading">
        <div class="flex flex-col gap-14px p-16px">
          <div v-if="!zetaRuntime?.connected" class="py-36px">
            <NEmpty :description="zetaRuntime?.message || '同步计算引擎当前未连通，请检查服务状态后重试'">
              <template #extra>
                <NButton
                  v-if="canProbe && selectedZetaId"
                  size="small"
                  type="primary"
                  @click="
                    () => {
                      const hit = zetaClusters.find(c => c.clusterId === selectedZetaId);
                      if (hit) handleTestOne(hit);
                    }
                  "
                >
                  立即执行连通探活
                </NButton>
              </template>
            </NEmpty>
          </div>

          <template v-else>
            <div class="grid grid-cols-2 gap-10px lg:grid-cols-4">
              <div class="eng-subbox p-12px tabular-nums">
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">在线计算节点</div>
                <div class="mt-4px font-mono text-20px text-[#0F172A] font-600 dark:text-slate-100">
                  {{ zetaSummaryMetrics.workerCount }}
                </div>
              </div>
              <div class="eng-subbox p-12px tabular-nums">
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">运行中作业</div>
                <div class="mt-4px font-mono text-20px text-[#0284C7] font-600 dark:text-sky-400">
                  {{ zetaSummaryMetrics.runningJobs }}
                </div>
              </div>
              <div class="eng-subbox p-12px tabular-nums">
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">累计完成 / 失败</div>
                <div class="mt-4px font-mono text-20px text-[#0F172A] font-600 dark:text-slate-100">
                  {{ zetaSummaryMetrics.finishedJobs }}
                  <span class="text-13px text-[#C81E2B] font-500">/ {{ zetaSummaryMetrics.failedJobs }}</span>
                </div>
              </div>
              <div class="eng-subbox p-12px">
                <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">引擎版本</div>
                <div class="mt-4px truncate font-mono text-16px text-[#0F172A] font-600 dark:text-slate-100">
                  {{ zetaSummaryMetrics.version }}
                </div>
              </div>
            </div>

            <NDataTable
              size="small"
              :bordered="false"
              :single-line="true"
              :theme-overrides="tableThemeOverrides"
              :columns="zetaNodeColumns"
              :data="zetaNodeRows"
              :row-key="r => r.key"
            />

            <NCollapse>
              <NCollapseItem title="查看原始运行诊断报文（JSON）" name="zeta-raw">
                <pre class="eng-code-pre">{{ JSON.stringify(zetaRuntime, null, 2) }}</pre>
              </NCollapseItem>
            </NCollapse>
          </template>
        </div>
      </NSpin>

      <!-- Tab 3: 定时调度引擎元资源（DolphinScheduler） -->
      <NSpin v-else :show="dsLoading">
        <div class="flex flex-col gap-14px p-16px">
          <div v-if="!dsResources?.connected" class="py-36px">
            <NEmpty :description="dsResources?.message || '定时调度集群当前未连通或尚未配置访问令牌'">
              <template #extra>
                <NButton
                  v-if="canProbe && selectedDsId"
                  size="small"
                  type="primary"
                  @click="
                    () => {
                      const hit = dsClusters.find(c => c.clusterId === selectedDsId);
                      if (hit) handleTestOne(hit);
                    }
                  "
                >
                  立即执行连通探活
                </NButton>
              </template>
            </NEmpty>
          </div>

          <template v-else>
            <div class="grid grid-cols-1 gap-12px lg:grid-cols-2">
              <div class="eng-card flex flex-col gap-10px p-14px">
                <div class="flex items-center justify-between">
                  <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">
                    执行节点分组（Worker Groups）
                  </span>
                  <span class="font-mono text-11.5px text-[#526074]">{{ dsWorkerList.length }} 项</span>
                </div>
                <div v-if="!dsWorkerList.length" class="text-12px text-[#64748B]">暂无分组</div>
                <div v-else class="flex flex-wrap gap-6px">
                  <NTag v-for="wg in dsWorkerList" :key="wg" size="small" :bordered="false">{{ wg }}</NTag>
                </div>
              </div>

              <div class="eng-card flex flex-col gap-10px p-14px">
                <div class="flex items-center justify-between">
                  <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">已纳管调度项目（Projects）</span>
                  <span class="font-mono text-11.5px text-[#526074]">{{ dsProjectList.length }} 个</span>
                </div>
                <div v-if="!dsProjectList.length" class="text-12px text-[#64748B]">暂无调度项目</div>
                <div v-else class="flex flex-wrap gap-6px">
                  <NTag
                    v-for="p in dsProjectList"
                    :key="String(p.code || p.name)"
                    size="small"
                    :bordered="false"
                    type="info"
                  >
                    {{ p.name }}
                    <span v-if="p.code" class="ml-4px text-slate-500 font-mono dark:text-slate-400">
                      ({{ p.code }})
                    </span>
                  </NTag>
                </div>
              </div>

              <div class="eng-card flex flex-col gap-10px p-14px">
                <div class="flex items-center justify-between">
                  <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">调度租户（Tenants）</span>
                  <span class="font-mono text-11.5px text-[#526074]">{{ dsTenantList.length }} 个</span>
                </div>
                <div v-if="!dsTenantList.length" class="text-12px text-[#64748B]">暂无租户</div>
                <div v-else class="flex flex-wrap gap-6px">
                  <NTag v-for="t in dsTenantList" :key="String(t.id || t.tenantCode)" size="small" :bordered="false">
                    {{ t.tenantCode }}
                  </NTag>
                </div>
              </div>

              <div class="eng-card flex flex-col gap-10px p-14px">
                <div class="flex items-center justify-between">
                  <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">告警组与运行环境</span>
                  <span class="font-mono text-11.5px text-[#526074]">
                    告警组 {{ dsAlertGroupList.length }} · 环境 {{ dsEnvList.length }}
                  </span>
                </div>
                <div class="flex flex-wrap gap-6px">
                  <NTag v-for="a in dsAlertGroupList" :key="String(a.id)" size="small" :bordered="false" type="warning">
                    告警组：{{ a.groupName || a.id }}
                  </NTag>
                  <NTag v-for="e in dsEnvList" :key="String(e.code)" size="small" :bordered="false" type="success">
                    环境：{{ e.name || e.code }}
                  </NTag>
                  <span v-if="!dsAlertGroupList.length && !dsEnvList.length" class="text-12px text-[#64748B]">
                    尚未配置独立告警组或运行环境
                  </span>
                </div>
              </div>
            </div>

            <NCollapse>
              <NCollapseItem title="查看原始调度资源报文（JSON）" name="ds-raw">
                <pre class="eng-code-pre">{{ JSON.stringify(dsResources, null, 2) }}</pre>
              </NCollapseItem>
            </NCollapse>
          </template>
        </div>
      </NSpin>
    </div>

    <!-- 注册 / 编辑引擎集群抽屉 -->
    <NDrawer v-model:show="drawerShow" :width="560" placement="right">
      <NDrawerContent :title="clusterForm.clusterId ? '编辑引擎集群配置' : '注册引擎集群'" closable>
        <NForm label-placement="top" size="small">
          <NGrid :cols="2" :x-gap="12">
            <NFormItemGi label="集群编码" required>
              <NInput
                v-model:value="clusterForm.clusterCode"
                :disabled="Boolean(clusterForm.clusterId)"
                placeholder="例如 zeta-prod"
              />
            </NFormItemGi>
            <NFormItemGi label="集群名称" required>
              <NInput v-model:value="clusterForm.clusterName" placeholder="例如 天枢同步计算集群" />
            </NFormItemGi>
          </NGrid>

          <NGrid :cols="2" :x-gap="12">
            <NFormItemGi label="引擎类型" required>
              <NSelect
                v-model:value="clusterForm.engineType"
                :disabled="Boolean(clusterForm.clusterId)"
                :options="[
                  { label: '同步计算引擎（Zeta）', value: 'SEATUNNEL_ZETA' },
                  { label: '定时调度引擎（DolphinScheduler）', value: 'DOLPHINSCHEDULER' }
                ]"
              />
            </NFormItemGi>
            <NFormItemGi label="启用与默认">
              <div class="flex items-center gap-16px pt-4px">
                <div class="flex items-center gap-6px text-12.5px">
                  <NSwitch v-model:value="clusterForm.status" checked-value="1" unchecked-value="0" />
                  <span>启用</span>
                </div>
                <div class="flex items-center gap-6px text-12.5px">
                  <NSwitch v-model:value="clusterForm.isDefault" checked-value="1" unchecked-value="0" />
                  <span>设为默认</span>
                </div>
              </div>
            </NFormItemGi>
          </NGrid>

          <NFormItem label="服务接入地址" required>
            <NInput v-model:value="clusterForm.endpointUrl" placeholder="http://127.0.0.1:8081" />
          </NFormItem>

          <template v-if="clusterForm.engineType === 'SEATUNNEL_ZETA'">
            <NGrid :cols="2" :x-gap="12">
              <NFormItemGi label="计算集群标识">
                <NInput v-model:value="clusterForm.zetaClusterName" placeholder="tianshu-zeta" />
              </NFormItemGi>
              <NFormItemGi label="配置加密算法">
                <NSelect
                  v-model:value="clusterForm.shadeIdentifier"
                  :options="[
                    { label: '国密 SM4（推荐）', value: 'sm4' },
                    { label: '内置 Base64', value: 'base64' }
                  ]"
                />
              </NFormItemGi>
              <NFormItemGi label="鉴权用户名（选填）">
                <NInput v-model:value="clusterForm.username" placeholder="启用 REST 鉴权时填写" />
              </NFormItemGi>
              <NFormItemGi label="鉴权密码（SM4 加密）">
                <NInput
                  v-model:value="clusterForm.password"
                  type="password"
                  show-password-on="click"
                  placeholder="留空不修改既有密文"
                />
              </NFormItemGi>
            </NGrid>
          </template>

          <template v-else>
            <NFormItem label="调度访问令牌（SM4 加密）">
              <NInput
                v-model:value="clusterForm.token"
                type="password"
                show-password-on="click"
                placeholder="留空不修改既有访问令牌"
              />
            </NFormItem>
            <div
              class="mb-12px flex items-center justify-between gap-8px rd-8px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-12px py-8px dark:border-white/10 dark:bg-white/[0.04]"
            >
              <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
                可从已连通定时调度集群实时拉取项目、租户、分组与告警组
              </span>
              <NButton
                size="tiny"
                type="primary"
                secondary
                :loading="dsResourceFetching"
                @click="fetchDsResourcesForDrawer"
              >
                一键拉取调度资源
              </NButton>
            </div>
            <NGrid :cols="2" :x-gap="12">
              <NFormItemGi label="默认调度项目">
                <NSelect
                  v-if="dsProjectOptions.length"
                  v-model:value="clusterForm.projectName"
                  :options="dsProjectOptions"
                  filterable
                  tag
                  @update:value="(_v, opt: any) => opt?.code && (clusterForm.projectCode = opt.code)"
                />
                <NInput v-else v-model:value="clusterForm.projectName" />
              </NFormItemGi>
              <NFormItemGi label="项目编码">
                <NInput v-model:value="clusterForm.projectCode" placeholder="保存或发布时自动补齐" />
              </NFormItemGi>
              <NFormItemGi label="默认调度租户">
                <NSelect
                  v-if="dsTenantOptions.length"
                  v-model:value="clusterForm.tenantCode"
                  :options="dsTenantOptions"
                  filterable
                  tag
                />
                <NInput v-else v-model:value="clusterForm.tenantCode" />
              </NFormItemGi>
              <NFormItemGi label="默认执行节点分组">
                <NSelect
                  v-if="dsWorkerGroupOptions.length"
                  v-model:value="clusterForm.workerGroup"
                  :options="dsWorkerGroupOptions"
                  filterable
                  tag
                />
                <NInput v-else v-model:value="clusterForm.workerGroup" />
              </NFormItemGi>
              <NFormItemGi label="运行环境编码（选填）">
                <NInput v-model:value="clusterForm.environmentCode" placeholder="-1 或指定环境码" />
              </NFormItemGi>
              <NFormItemGi label="回调告警组（选填）">
                <NSelect
                  v-if="dsAlertGroupOptions.length"
                  v-model:value="clusterForm.warningGroupId"
                  :options="dsAlertGroupOptions"
                  clearable
                  filterable
                />
                <NInput v-else v-model:value="clusterForm.warningGroupId" placeholder="留空自动创建回调告警组" />
              </NFormItemGi>
            </NGrid>
          </template>

          <NFormItem label="部署备注">
            <NInput
              v-model:value="clusterForm.remark"
              type="textarea"
              :rows="2"
              placeholder="集群部署机房、用途或运维说明"
            />
          </NFormItem>
        </NForm>

        <template #footer>
          <NSpace justify="end">
            <NButton @click="drawerShow = false">取消</NButton>
            <NButton type="primary" :loading="savingCluster" @click="submitCluster">SM4 加密保存</NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
.eng-surface {
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
}

.eng-page.is-dark .eng-surface {
  border-color: rgba(255, 255, 255, 0.09);
  background-color: #1c1c1e;
  box-shadow: none;
}

.eng-pill-muted {
  display: inline-flex;
  align-items: center;
  border-radius: 6px;
  padding: 2px 7px;
  background-color: #f1f5f9;
  color: #475569;
  font-weight: 500;
}

.eng-page.is-dark .eng-pill-muted {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.eng-kpi-grid > .eng-kpi-cell {
  border-right: 1px solid rgba(15, 23, 42, 0.07);
  border-bottom: 1px solid rgba(15, 23, 42, 0.07);
}

.eng-page.is-dark .eng-kpi-grid > .eng-kpi-cell {
  border-right-color: rgba(255, 255, 255, 0.08);
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

.eng-kpi-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 13px 18px;
  border-top: 0;
  border-left: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s ease;
}

.eng-kpi-cell:hover {
  background-color: #f8fafc;
}

.eng-page.is-dark .eng-kpi-cell:hover {
  background-color: rgba(255, 255, 255, 0.03);
}

.eng-kpi-cell.is-active {
  background-color: rgba(var(--primary-color), 0.04);
}

.eng-kpi-cell.is-active::after {
  content: '';
  position: absolute;
  right: 16px;
  bottom: 0;
  left: 16px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background-color: rgb(var(--primary-color));
}

.eng-kpi-cell.is-active.is-danger::after {
  background-color: #c81e2b;
}

.eng-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 30px;
  border-radius: 8px;
  background-color: #eef2f6;
}

.eng-page.is-dark .eng-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.eng-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #475569;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.eng-page.is-dark .eng-seg-btn {
  color: #b0bac9;
}

.eng-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.eng-page.is-dark .eng-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
}

.eng-card {
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #ffffff;
  transition: border-color 0.16s ease;
}

.eng-card:hover {
  border-color: rgba(15, 23, 42, 0.16);
}

.eng-page.is-dark .eng-card {
  border-color: rgba(255, 255, 255, 0.09);
  background-color: rgba(255, 255, 255, 0.02);
}

.eng-page.is-dark .eng-card:hover {
  border-color: rgba(255, 255, 255, 0.18);
}

.eng-subbox {
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.06);
  background-color: #f8fafc;
}

.eng-page.is-dark .eng-subbox {
  border-color: rgba(255, 255, 255, 0.08);
  background-color: rgba(255, 255, 255, 0.03);
}

.eng-mini-card {
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.07);
  background-color: #ffffff;
}

.eng-page.is-dark .eng-mini-card {
  border-color: rgba(255, 255, 255, 0.08);
  background-color: #1c1c1e;
}

.eng-code-pre {
  margin: 0;
  max-height: 360px;
  overflow: auto;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #f8fafc;
  padding: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.55;
  color: #0f172a;
}

.eng-page.is-dark .eng-code-pre {
  border-color: rgba(255, 255, 255, 0.1);
  background-color: rgba(0, 0, 0, 0.3);
  color: #e2e8f0;
}
</style>
