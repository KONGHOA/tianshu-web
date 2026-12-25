<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import {
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NEmpty,
  NGi,
  NGrid,
  NInput,
  NPagination,
  NSelect,
  NSkeleton,
  NSpace,
  NTag,
  NTooltip,
  useMessage
} from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import {
  downloadExchangePackageZip,
  exportAuditLogFile,
  fetchGenerateExchangePackage,
  fetchGetActiveConsumerOptions,
  fetchGetApiServiceList,
  fetchGetAuditLogDetail,
  fetchGetAuditLogList,
  fetchGetExchangeJobList,
  fetchGetMonitorOverview
} from '@/service/api/data-service';

defineOptions({ name: 'ServiceMonitor' });

const message = useMessage();
const { hasAuth } = useAuth();
const themeStore = useThemeStore();

// ==================== 全局筛选与时间窗口 ====================
const activeRange = ref<'24h' | '7d' | '30d'>('24h');
const filterServiceId = ref<CommonType.IdType | null>(null);
const filterAppId = ref<CommonType.IdType | null>(null);

const rangeOptions: Array<{ label: string; value: '24h' | '7d' | '30d' }> = [
  { label: '近 24 小时', value: '24h' },
  { label: '近 7 天', value: '7d' },
  { label: '近 30 天', value: '30d' }
];

const allServices = ref<Api.DataService.ApiService[]>([]);
const activeConsumers = ref<Api.DataService.AppCredential[]>([]);

const serviceOptions = computed(() =>
  allServices.value.map(s => ({
    label: s.serviceName,
    value: s.serviceId as CommonType.IdType
  }))
);

const consumerOptions = computed(() =>
  activeConsumers.value.map(c => ({
    label: c.appName || c.appCode || String(c.appId),
    value: c.appId as CommonType.IdType
  }))
);

// ==================== 监控总览数据 ====================
const overviewLoading = ref(false);
const overview = ref<Api.DataService.MonitorOverview | null>(null);

const kpis = computed(() => overview.value?.kpis);
const healthRows = computed(() => overview.value?.serviceHealthRows || []);
const recentAnomalies = computed(() => overview.value?.recentAnomalies || []);
const trendBuckets = computed(() => overview.value?.trendBuckets || []);
const topRegions = computed(() => overview.value?.topRegions || []);
const topApps = computed(() => overview.value?.topApps || []);

const maxTrendCalls = computed(() =>
  Math.max(1, ...trendBuckets.value.map(b => Math.max(b.currentCalls || 0, b.prevCalls || 0)))
);

const overallHealthy = computed(() => (kpis.value?.degradedServiceCount || 0) === 0);

// ==================== 8 维全链路审计日志 ====================
const auditLoading = ref(false);
const auditRows = ref<Api.DataService.GatewayAuditLog[]>([]);
const auditTotal = ref(0);
const exportingFormat = ref<string | null>(null);

const auditQuery = reactive<Api.DataService.AuditQueryParams>({
  keyword: '',
  successFlag: null,
  protocolMode: null,
  resultStatusCode: null,
  clientIp: '',
  region: '',
  pageNum: 1,
  pageSize: 15
});

const successFlagOptions = [
  { label: '全部结果', value: '' },
  { label: '调用成功', value: '1' },
  { label: '调用失败 / 拦截', value: '0' }
];

const protocolModeOptions = [
  { label: '全部协议', value: '' },
  { label: 'REST 开放网关', value: 'REST' },
  { label: '标准数据总线', value: 'GA251' },
  { label: '双协议并行', value: 'DUAL' }
];

const statusCodeOptions = [
  { label: '全部状态码', value: '' },
  { label: '000 · 正常放行', value: '000' },
  { label: '0303 · 部分授权裁剪', value: '0303' },
  { label: '301 · 认证未通过', value: '301' },
  { label: '302 · 安全策略拒绝', value: '302' },
  { label: '292 · 限流或配额拦截', value: '292' },
  { label: '101 · 参数校验异常', value: '101' },
  { label: '201 · 服务执行异常', value: '201' }
];

const exportMenuOptions: DropdownOption[] = [
  { label: '导出 Excel 工作簿 (.xlsx)', key: 'xlsx' },
  { label: '导出标准表格 (.csv)', key: 'csv' },
  { label: '导出结构化数据 (.json)', key: 'json' }
];

// ==================== 五点链路追踪抽屉 ====================
const traceDrawerVisible = ref(false);
const traceLoading = ref(false);
const activeAuditDetail = ref<Api.DataService.GatewayAuditLog | null>(null);

const parsedTraceNodes = computed<Array<{ node: string; status: string; atMs: number }>>(() => {
  const raw = activeAuditDetail.value?.bus5pointTraceJson;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
});

// ==================== 标准交换包中心抽屉 ====================
const exchangeDrawerVisible = ref(false);
const exchangeLoading = ref(false);
const exchangeGenerating = ref(false);
const exchangeJobs = ref<Api.DataService.ExchangeJob[]>([]);
const exchangeTotal = ref(0);
const exchangePageNum = ref(1);
const exchangeKeyword = ref('');
const generateTargetServiceId = ref<CommonType.IdType | null>(null);
const generateTargetAppId = ref<CommonType.IdType | null>(null);

// ==================== 数据加载逻辑 ====================
async function loadBaseOptions() {
  const [svcRes, appRes] = await Promise.all([
    fetchGetApiServiceList({ pageNum: 1, pageSize: 200 }),
    fetchGetActiveConsumerOptions()
  ]);
  allServices.value = svcRes.data?.rows || [];
  activeConsumers.value = appRes.data || [];
  if (!generateTargetServiceId.value && allServices.value.length > 0) {
    generateTargetServiceId.value = allServices.value[0].serviceId ?? null;
  }
}

async function loadOverview() {
  overviewLoading.value = true;
  try {
    const res = await fetchGetMonitorOverview({
      range: activeRange.value,
      serviceId: filterServiceId.value,
      appId: filterAppId.value
    });
    if (!res.error && res.data) {
      overview.value = res.data;
    }
  } finally {
    overviewLoading.value = false;
  }
}

async function loadAuditLogs() {
  auditLoading.value = true;
  try {
    const res = await fetchGetAuditLogList({
      ...auditQuery,
      serviceId: filterServiceId.value,
      appId: filterAppId.value,
      successFlag: auditQuery.successFlag || undefined,
      protocolMode: auditQuery.protocolMode || undefined,
      resultStatusCode: auditQuery.resultStatusCode || undefined,
      keyword: auditQuery.keyword?.trim() || undefined,
      clientIp: auditQuery.clientIp?.trim() || undefined,
      region: auditQuery.region?.trim() || undefined
    });
    auditRows.value = res.data?.rows || [];
    auditTotal.value = res.data?.total || 0;
  } finally {
    auditLoading.value = false;
  }
}

async function refreshAll() {
  await Promise.all([loadOverview(), loadAuditLogs()]);
}

function handleRangeChange(range: '24h' | '7d' | '30d') {
  if (activeRange.value === range) return;
  activeRange.value = range;
  loadOverview();
}

function handleGlobalFilterChange() {
  auditQuery.pageNum = 1;
  refreshAll();
}

function handleSearchAudit() {
  auditQuery.pageNum = 1;
  loadAuditLogs();
}

function handleResetAuditFilters() {
  auditQuery.keyword = '';
  auditQuery.successFlag = null;
  auditQuery.protocolMode = null;
  auditQuery.resultStatusCode = null;
  auditQuery.clientIp = '';
  auditQuery.region = '';
  auditQuery.pageNum = 1;
  loadAuditLogs();
}

function focusServiceInAudit(serviceId?: CommonType.IdType) {
  if (!serviceId) return;
  filterServiceId.value = filterServiceId.value === serviceId ? null : serviceId;
  auditQuery.pageNum = 1;
  refreshAll();
}

function focusRegionInAudit(regionName: string) {
  auditQuery.region = auditQuery.region === regionName ? '' : regionName;
  auditQuery.pageNum = 1;
  loadAuditLogs();
}

function focusAppInAudit(appId?: CommonType.IdType) {
  if (!appId) return;
  filterAppId.value = filterAppId.value === appId ? null : appId;
  auditQuery.pageNum = 1;
  refreshAll();
}

async function openTraceDrawer(logId?: CommonType.IdType) {
  if (!logId) return;
  traceDrawerVisible.value = true;
  traceLoading.value = true;
  try {
    const res = await fetchGetAuditLogDetail(logId);
    if (!res.error && res.data) {
      activeAuditDetail.value = res.data;
    }
  } finally {
    traceLoading.value = false;
  }
}

async function handleExportFormat(key: string | number) {
  const fmt = String(key) as 'xlsx' | 'csv' | 'json';
  exportingFormat.value = fmt;
  try {
    await exportAuditLogFile(
      {
        ...auditQuery,
        serviceId: filterServiceId.value,
        appId: filterAppId.value,
        successFlag: auditQuery.successFlag || undefined,
        protocolMode: auditQuery.protocolMode || undefined,
        resultStatusCode: auditQuery.resultStatusCode || undefined
      },
      fmt
    );
    message.success(`已导出 ${fmt.toUpperCase()} 安全审计文件`);
  } catch (err: any) {
    message.error(err?.message || '导出审计日志失败');
  } finally {
    exportingFormat.value = null;
  }
}

// ==================== 标准交换包中心 ====================
async function openExchangeDrawer() {
  exchangeDrawerVisible.value = true;
  await loadExchangeJobs();
}

async function loadExchangeJobs() {
  exchangeLoading.value = true;
  try {
    const res = await fetchGetExchangeJobList({
      keyword: exchangeKeyword.value.trim() || undefined,
      pageNum: exchangePageNum.value,
      pageSize: 10
    });
    exchangeJobs.value = res.data?.rows || [];
    exchangeTotal.value = res.data?.total || 0;
  } finally {
    exchangeLoading.value = false;
  }
}

async function handleGeneratePackage() {
  if (!generateTargetServiceId.value) {
    message.warning('请先选择目标数据服务');
    return;
  }
  exchangeGenerating.value = true;
  try {
    const res = await fetchGenerateExchangePackage(generateTargetServiceId.value, {}, generateTargetAppId.value);
    if (!res.error && res.data) {
      message.success(
        `已生成标准零压缩交换包 ${res.data.jobNo}（${res.data.totalRows} 行 / ${res.data.bcpFileCount} 分片）`
      );
      await loadExchangeJobs();
    }
  } finally {
    exchangeGenerating.value = false;
  }
}

async function handleDownloadPackage(job: Api.DataService.ExchangeJob) {
  try {
    await downloadExchangePackageZip(job.jobId, job.jobNo);
    message.success(`开始下载交换包 ${job.jobNo}.zip`);
  } catch (err: any) {
    message.error(err?.message || '下载交换包失败');
  }
}

// ==================== 格式化与语义辅助 ====================
function formatNum(n?: number | null) {
  return (n ?? 0).toLocaleString('zh-CN');
}

function formatProtocolLabel(mode?: string) {
  if (mode === 'GA251') return '标准总线';
  if (mode === 'DUAL') return '双协议';
  return 'REST';
}

function formatStatusLabel(code?: string, success?: string) {
  if (code === '0303') return '部分裁剪';
  if (code === '301') return '认证失败';
  if (code === '302') return '策略拦截';
  if (code === '292') return '限流拦截';
  if (code === '101') return '参数异常';
  if (code === '201' || code === '9900') return '执行失败';
  return success === '1' ? '放行' : '失败';
}

function statusTagType(code?: string, success?: string): 'success' | 'warning' | 'error' | 'default' {
  if (code === '0303') return 'warning';
  if (success === '1') return 'success';
  return 'error';
}

function bucketBarClass(status: Api.DataService.HealthBucket['status']) {
  if (status === 'DOWN') return 'bg-[#dc2626] dark:bg-[#ef4444]';
  if (status === 'DEGRADED') return 'bg-[#d97706] dark:bg-[#f59e0b]';
  if (status === 'OK') return 'bg-[#16a34a]/75 dark:bg-[#22c55e]/70';
  return 'bg-black/[0.08] dark:bg-white/[0.10]';
}

function overallDotClass(status: Api.DataService.ServiceHealthRow['overallStatus']) {
  if (status === 'DOWN') return 'bg-[#dc2626]';
  if (status === 'DEGRADED') return 'bg-[#d97706]';
  if (status === 'OK') return 'bg-[#16a34a]';
  return 'bg-[#9ca3af]';
}

function formatDeltaText(val?: number | null, suffix = '%') {
  if (val === null || val === undefined) return '无上期基线';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val}${suffix} 较上周期`;
}

// ==================== 表格列定义 ====================
const auditColumns: DataTableColumns<Api.DataService.GatewayAuditLog> = [
  {
    title: '调用时间',
    key: 'invokeTime',
    width: 164,
    render: row =>
      h('span', { class: 'tabular-nums text-12px text-[#4b5563] dark:text-[#a1a1aa]' }, row.invokeTime || '-')
  },
  {
    title: '服务名称 / 路径',
    key: 'serviceName',
    minWidth: 210,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h(
          'span',
          { class: 'font-500 text-13px text-[#1d1d1f] dark:text-[#f5f5f7] truncate' },
          row.serviceName || '未匹配路由'
        ),
        h('span', { class: 'font-mono text-11px text-[#6e6e73] dark:text-[#8e8e93] truncate' }, row.apiPath || '-')
      ])
  },
  {
    title: '消费应用 / 操作警员',
    key: 'appName',
    width: 170,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'text-12px text-[#1d1d1f] dark:text-[#f5f5f7] truncate' }, row.appName || '控制台试跑'),
        h(
          'span',
          { class: 'text-11px text-[#6e6e73] dark:text-[#8e8e93] truncate' },
          row.sreName ? `${row.sreName}${row.sreDeptCode ? ` · ${row.sreDeptCode}` : ''}` : '应用直连'
        )
      ])
  },
  {
    title: '来源 IP / 区域',
    key: 'clientIp',
    width: 165,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h(
          'span',
          { class: 'font-mono text-12px tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]' },
          row.clientIp || '-'
        ),
        h(
          'span',
          { class: 'text-11px text-[#6e6e73] dark:text-[#8e8e93] truncate' },
          row.sourceRegionName || '内网终端'
        )
      ])
  },
  {
    title: '协议 / 结果',
    key: 'resultStatusCode',
    width: 150,
    render: row =>
      h('div', { class: 'flex items-center gap-6px' }, [
        h(NTag, { size: 'tiny', bordered: false }, { default: () => formatProtocolLabel(row.protocolMode) }),
        h(
          NTag,
          { size: 'tiny', bordered: false, type: statusTagType(row.resultStatusCode, row.successFlag) },
          { default: () => formatStatusLabel(row.resultStatusCode, row.successFlag) }
        )
      ])
  },
  {
    title: '耗时 (总/库)',
    key: 'totalMs',
    width: 112,
    align: 'right',
    render: row =>
      h(
        'span',
        {
          class: `tabular-nums text-12px font-500 ${
            (row.totalMs || 0) >= 1000 ? 'text-[#d97706] dark:text-[#f59e0b]' : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
          }`
        },
        `${row.totalMs ?? 0} / ${row.dbMs ?? 0} ms`
      )
  },
  {
    title: '返回 / 过滤行',
    key: 'returnedRows',
    width: 110,
    align: 'right',
    render: row =>
      h(
        'span',
        { class: 'tabular-nums text-12px text-[#4b5563] dark:text-[#a1a1aa]' },
        `${row.returnedRows ?? 0} / ${row.filteredRows ?? 0}`
      )
  },
  {
    title: '安全处置',
    key: 'maskedColumns',
    width: 155,
    render: row => {
      const chips = [];
      if (row.maskedColumns) {
        const cnt = row.maskedColumns.split(',').filter(Boolean).length;
        chips.push(h(NTag, { size: 'tiny', bordered: false, type: 'info' }, { default: () => `脱敏 ${cnt} 列` }));
      }
      if (row.prunedColumns) {
        const cnt = row.prunedColumns.split(',').filter(Boolean).length;
        chips.push(h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, { default: () => `裁剪 ${cnt} 列` }));
      }
      if ((row.filteredRows || 0) > 0) {
        chips.push(
          h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, { default: () => `滤行 ${row.filteredRows}` })
        );
      }
      if (chips.length === 0) {
        return h('span', { class: 'text-12px text-[#9ca3af]' }, '常规放行');
      }
      return h('div', { class: 'flex flex-wrap gap-4px' }, chips);
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 84,
    fixed: 'right',
    render: row =>
      h(
        NButton,
        { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openTraceDrawer(row.logId) },
        { default: () => '链路追踪' }
      )
  }
];

const exchangeColumns: DataTableColumns<Api.DataService.ExchangeJob> = [
  {
    title: '交换包编号',
    key: 'jobNo',
    minWidth: 200,
    render: row => h('span', { class: 'font-mono text-12px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]' }, row.jobNo)
  },
  {
    title: '触发方式',
    key: 'jobType',
    width: 110,
    render: row =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: row.jobType === 'ASYNC_QUERY' ? 'info' : 'default' },
        { default: () => (row.jobType === 'ASYNC_QUERY' ? '异步查询' : '手动生成') }
      )
  },
  {
    title: '分片 / 行数',
    key: 'totalRows',
    width: 120,
    align: 'right',
    render: row =>
      h('span', { class: 'tabular-nums text-12px' }, `${row.bcpFileCount ?? 0} 片 / ${formatNum(row.totalRows)} 行`)
  },
  {
    title: '状态',
    key: 'jobStatus',
    width: 90,
    render: row =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: row.jobStatus === 'COMPLETED' ? 'success' : 'warning' },
        { default: () => (row.jobStatus === 'COMPLETED' ? '已就绪' : row.jobStatus) }
      )
  },
  {
    title: '生成时间',
    key: 'createTime',
    width: 160,
    render: row => h('span', { class: 'tabular-nums text-12px text-[#6e6e73]' }, row.createTime || '-')
  },
  {
    title: '操作',
    key: 'action',
    width: 100,
    render: row => {
      const hasZip = Boolean(row.zipFilePath && row.zipFilePath.trim());
      if (!hasZip) {
        return h(
          NTooltip,
          { trigger: 'hover' },
          {
            trigger: () => h(NButton, { size: 'tiny', secondary: true, disabled: true }, { default: () => '无实物包' }),
            default: () => '该交换任务尚未生成物理 ZIP 文件，无法下载'
          }
        );
      }
      return h(
        NButton,
        {
          size: 'tiny',
          type: 'primary',
          secondary: true,
          onClick: () => handleDownloadPackage(row)
        },
        { default: () => '下载 ZIP' }
      );
    }
  }
];

onMounted(async () => {
  await loadBaseOptions();
  await refreshAll();
});
</script>

<template>
  <div class="service-monitor-page flex flex-col gap-16px p-16px" :class="{ 'is-dark': themeStore.darkMode }">
    <!-- 顶部栏：状态锚点 + 时间范围分段器 + 全局筛选 + 交换包入口 -->
    <div class="flex flex-wrap items-center justify-between gap-12px">
      <div class="flex items-center gap-10px">
        <h1 class="m-0 text-18px font-600 tracking-[-0.015em] text-[#1d1d1f] dark:text-[#f5f5f7]">运行监控与审计</h1>
        <span
          class="inline-flex items-center gap-6px rounded-full px-10px py-3px text-12px font-500"
          :class="
            overallHealthy
              ? 'bg-[#16a34a]/10 text-[#15803d] dark:bg-[#22c55e]/15 dark:text-[#4ade80]'
              : 'bg-[#dc2626]/10 text-[#b91c1c] dark:bg-[#ef4444]/15 dark:text-[#f87171]'
          "
        >
          <span class="h-7px w-7px rounded-full" :class="overallHealthy ? 'bg-[#16a34a]' : 'bg-[#dc2626]'" />
          {{ overallHealthy ? '全部服务运行平稳' : `${kpis?.degradedServiceCount || 0} 项服务波动` }}
        </span>
        <span v-if="overview?.generatedAt" class="tabular-nums text-12px text-[#6e6e73] dark:text-[#8e8e93]">
          更新于 {{ overview.generatedAt.slice(11) }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <!-- Apple 风格时间范围分段器 -->
        <div
          class="inline-flex items-center rounded-8px border border-black/[0.08] bg-black/[0.03] p-2px dark:border-white/[0.10] dark:bg-white/[0.05]"
        >
          <button
            v-for="opt in rangeOptions"
            :key="opt.value"
            type="button"
            class="cursor-pointer rounded-6px border-none px-10px py-4px text-12px font-500 transition-colors"
            :class="
              activeRange === opt.value
                ? 'bg-white text-[#1d1d1f] shadow-sm dark:bg-white/[0.16] dark:text-white'
                : 'bg-transparent text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1aa] dark:hover:text-white'
            "
            @click="handleRangeChange(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>

        <NSelect
          v-model:value="filterServiceId"
          size="small"
          clearable
          filterable
          placeholder="全部数据服务"
          class="w-170px"
          :options="serviceOptions"
          @update:value="handleGlobalFilterChange"
        />

        <NSelect
          v-model:value="filterAppId"
          size="small"
          clearable
          filterable
          placeholder="全部消费应用"
          class="w-160px"
          :options="consumerOptions"
          @update:value="handleGlobalFilterChange"
        />

        <NButton v-if="hasAuth('service:exchange:manage')" size="small" secondary @click="openExchangeDrawer">
          标准交换包中心
        </NButton>

        <NButton size="small" :loading="overviewLoading || auditLoading" @click="refreshAll">刷新</NButton>
      </div>
    </div>

    <!-- Row 1: Classic Strip — 4 张克制统一结构的 KPI 卡片 -->
    <NGrid :cols="24" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
      <!-- KPI 1: 总调用量 + 迷你趋势柱 -->
      <NGi span="24 s:12 l:6">
        <div class="monitor-card flex h-116px flex-col justify-between p-16px">
          <div class="flex items-center justify-between">
            <span class="text-12px font-500 text-[#6e6e73] dark:text-[#a1a1aa]">周期调用总量</span>
            <span class="tabular-nums text-11px text-[#6e6e73] dark:text-[#8e8e93]">
              {{ formatDeltaText(kpis?.callsDeltaPct) }}
            </span>
          </div>
          <div class="flex items-end justify-between gap-10px">
            <NSkeleton v-if="overviewLoading && !overview" text class="w-90px" :height="28" />
            <span
              v-else
              class="tabular-nums text-26px font-600 leading-none tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]"
            >
              {{ formatNum(kpis?.totalCalls) }}
            </span>
            <div v-if="trendBuckets.length" class="flex h-30px items-end gap-2px">
              <div
                v-for="(tb, idx) in trendBuckets.slice(-16)"
                :key="idx"
                class="w-4px rounded-t-2px transition-all"
                :class="tb.failCalls > 0 ? 'bg-[#d97706]' : 'bg-[#0071e3]/75 dark:bg-[#0a84ff]/80'"
                :style="{ height: `${Math.max(3, Math.round((tb.currentCalls / maxTrendCalls) * 28))}px` }"
              />
            </div>
          </div>
        </div>
      </NGi>

      <!-- KPI 2: 调用成功率 -->
      <NGi span="24 s:12 l:6">
        <div class="monitor-card flex h-116px flex-col justify-between p-16px">
          <div class="flex items-center justify-between">
            <span class="text-12px font-500 text-[#6e6e73] dark:text-[#a1a1aa]">调用成功率</span>
            <span
              class="tabular-nums text-11px"
              :class="
                (kpis?.successRateDeltaPp ?? 0) < 0
                  ? 'text-[#dc2626] dark:text-[#f87171]'
                  : 'text-[#6e6e73] dark:text-[#8e8e93]'
              "
            >
              {{ formatDeltaText(kpis?.successRateDeltaPp, ' pp') }}
            </span>
          </div>
          <div class="flex items-baseline justify-between">
            <NSkeleton v-if="overviewLoading && !overview" text class="w-90px" :height="28" />
            <span
              v-else
              class="tabular-nums text-26px font-600 leading-none tracking-[-0.02em]"
              :class="
                (kpis?.successRate ?? 100) < 95
                  ? 'text-[#dc2626] dark:text-[#f87171]'
                  : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
              "
            >
              {{ (kpis?.successRate ?? 100).toFixed(1) }}%
            </span>
            <span class="tabular-nums text-12px text-[#6e6e73] dark:text-[#8e8e93]">
              已发布 {{ kpis?.publishedServiceCount ?? 0 }} 项
            </span>
          </div>
        </div>
      </NGi>

      <!-- KPI 3: 平均耗时 + P95 基线 -->
      <NGi span="24 s:12 l:6">
        <div class="monitor-card flex h-116px flex-col justify-between p-16px">
          <div class="flex items-center justify-between">
            <span class="text-12px font-500 text-[#6e6e73] dark:text-[#a1a1aa]">平均响应耗时</span>
            <span
              class="tabular-nums text-11px"
              :class="
                (kpis?.latencyDeltaPct ?? 0) > 20
                  ? 'text-[#d97706] dark:text-[#f59e0b]'
                  : 'text-[#6e6e73] dark:text-[#8e8e93]'
              "
            >
              {{ formatDeltaText(kpis?.latencyDeltaPct) }}
            </span>
          </div>
          <div class="flex items-baseline justify-between">
            <NSkeleton v-if="overviewLoading && !overview" text class="w-90px" :height="28" />
            <span
              v-else
              class="tabular-nums text-26px font-600 leading-none tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]"
            >
              {{ formatNum(kpis?.avgLatencyMs) }}
              <span class="text-13px font-400 text-[#6e6e73]">ms</span>
            </span>
            <span class="tabular-nums text-12px text-[#6e6e73] dark:text-[#8e8e93]">
              P95 {{ formatNum(kpis?.p95LatencyMs) }} ms
            </span>
          </div>
        </div>
      </NGi>

      <!-- KPI 4: 安全策略处置 -->
      <NGi span="24 s:12 l:6">
        <div class="monitor-card flex h-116px flex-col justify-between p-16px">
          <div class="flex items-center justify-between">
            <span class="text-12px font-500 text-[#6e6e73] dark:text-[#a1a1aa]">安全策略处置</span>
            <span class="tabular-nums text-11px text-[#6e6e73] dark:text-[#8e8e93]">
              上周期 {{ formatNum(kpis?.prevSecurityActionCount) }}
            </span>
          </div>
          <div class="flex items-baseline justify-between gap-6px">
            <NSkeleton v-if="overviewLoading && !overview" text class="w-70px" :height="28" />
            <span
              v-else
              class="tabular-nums text-26px font-600 leading-none tracking-[-0.02em] text-[#1d1d1f] dark:text-[#f5f5f7]"
            >
              {{ formatNum(kpis?.securityActionCount) }}
            </span>
            <div class="flex items-center gap-8px tabular-nums text-11px text-[#6e6e73] dark:text-[#8e8e93]">
              <span>拦截 {{ kpis?.blockedCalls ?? 0 }}</span>
              <span>脱敏 {{ kpis?.maskedCalls ?? 0 }}</span>
              <span>裁剪 {{ kpis?.partialAuthCalls ?? 0 }}</span>
            </div>
          </div>
        </div>
      </NGi>
    </NGrid>

    <!-- Row 2: Layout A 主焦点 — 服务健康状态板 (Status Board, 16列) + 异常与安全事件流 (8列) -->
    <NGrid :cols="24" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
      <NGi span="24 l:16">
        <div class="monitor-card flex h-full flex-col p-16px">
          <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
            <span class="text-14px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">服务健康状态板</span>
            <div class="flex items-center gap-12px text-11px text-[#6e6e73] dark:text-[#8e8e93]">
              <span class="inline-flex items-center gap-4px">
                <i class="inline-block h-7px w-7px rounded-2px bg-[#16a34a]/75" />
                正常
              </span>
              <span class="inline-flex items-center gap-4px">
                <i class="inline-block h-7px w-7px rounded-2px bg-[#d97706]" />
                波动/慢响应
              </span>
              <span class="inline-flex items-center gap-4px">
                <i class="inline-block h-7px w-7px rounded-2px bg-[#dc2626]" />
                异常
              </span>
              <span class="inline-flex items-center gap-4px">
                <i class="inline-block h-7px w-7px rounded-2px bg-black/[0.12] dark:bg-white/[0.14]" />
                无调用
              </span>
            </div>
          </div>

          <div v-if="overviewLoading && !overview" class="flex flex-col gap-10px">
            <NSkeleton v-for="i in 5" :key="i" text :height="32" />
          </div>

          <div v-else-if="healthRows.length === 0" class="flex flex-1 items-center justify-center py-28px">
            <NEmpty size="small" description="暂无已发布的数据服务运行记录" />
          </div>

          <div v-else class="flex flex-col divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            <div
              v-for="row in healthRows"
              :key="String(row.serviceId || row.serviceName)"
              class="flex cursor-pointer flex-wrap items-center gap-12px py-9px transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
              :class="
                filterServiceId && row.serviceId === filterServiceId
                  ? 'bg-[#0071e3]/[0.05] dark:bg-[#0a84ff]/[0.10]'
                  : ''
              "
              @click="focusServiceInAudit(row.serviceId)"
            >
              <!-- 左侧服务名与状态点 -->
              <div class="flex w-190px shrink-0 items-center gap-8px overflow-hidden">
                <span class="h-7px w-7px shrink-0 rounded-full" :class="overallDotClass(row.overallStatus)" />
                <span class="truncate text-13px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {{ row.serviceName }}
                </span>
              </div>

              <!-- 中央时间窗健康条带 -->
              <div class="flex min-w-160px flex-1 items-center gap-2px">
                <NTooltip v-for="(b, idx) in row.buckets" :key="idx" trigger="hover" :delay="80">
                  <template #trigger>
                    <div
                      class="h-18px flex-1 rounded-2px transition-opacity hover:opacity-80"
                      :class="bucketBarClass(b.status)"
                    />
                  </template>
                  <div class="tabular-nums text-12px">
                    <div class="font-500">{{ b.label }}</div>
                    <div>调用 {{ b.calls }} 次 · 异常 {{ b.fails }} 次</div>
                    <div v-if="b.calls > 0">平均耗时 {{ b.avgMs }} ms</div>
                  </div>
                </NTooltip>
              </div>

              <!-- 右侧对齐数值列 -->
              <div class="flex w-175px shrink-0 items-center justify-end gap-12px tabular-nums text-12px">
                <span
                  class="w-48px text-right font-500"
                  :class="
                    row.uptimePct < 95
                      ? 'text-[#dc2626] dark:text-[#f87171]'
                      : row.uptimePct < 99
                        ? 'text-[#d97706] dark:text-[#f59e0b]'
                        : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                  "
                >
                  {{ row.uptimePct.toFixed(1) }}%
                </span>
                <span class="w-54px text-right text-[#6e6e73] dark:text-[#8e8e93]">{{ row.avgMs }} ms</span>
                <span class="w-52px text-right text-[#6e6e73] dark:text-[#8e8e93]">
                  {{ formatNum(row.totalCalls) }}次
                </span>
              </div>
            </div>
          </div>
        </div>
      </NGi>

      <!-- 右侧：近期异常与安全拦截事件流 -->
      <NGi span="24 l:8">
        <div class="monitor-card flex h-full flex-col p-16px">
          <div class="mb-12px flex items-center justify-between">
            <span class="text-14px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">近期异常与安全事件</span>
            <span class="tabular-nums text-11px text-[#6e6e73] dark:text-[#8e8e93]">
              {{ recentAnomalies.length }} 条
            </span>
          </div>

          <div
            v-if="recentAnomalies.length === 0"
            class="flex flex-1 flex-col items-center justify-center gap-6px py-32px"
          >
            <span class="h-10px w-10px rounded-full bg-[#16a34a]" />
            <span class="text-13px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">当前周期无异常拦截事件</span>
            <span class="text-12px text-[#6e6e73] dark:text-[#8e8e93]">所有开放网关与总线调用均在正常阈值内</span>
          </div>

          <div v-else class="flex max-h-320px flex-col gap-6px overflow-y-auto pr-2px">
            <div
              v-for="item in recentAnomalies"
              :key="String(item.logId || item.busPacketSeq)"
              class="cursor-pointer rounded-8px border border-black/[0.06] px-10px py-8px transition-colors hover:bg-black/[0.02] dark:border-white/[0.08] dark:hover:bg-white/[0.04]"
              @click="openTraceDrawer(item.logId)"
            >
              <div class="flex items-center justify-between gap-6px">
                <div class="flex items-center gap-6px overflow-hidden">
                  <span
                    class="h-6px w-6px shrink-0 rounded-full"
                    :class="item.severity === 'CRITICAL' ? 'bg-[#dc2626]' : 'bg-[#d97706]'"
                  />
                  <span class="truncate text-12px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {{ item.serviceName }}
                  </span>
                </div>
                <span class="shrink-0 tabular-nums text-11px text-[#6e6e73] dark:text-[#8e8e93]">
                  {{ item.invokeTime.slice(11) }}
                </span>
              </div>
              <div class="mt-3px truncate text-11px text-[#4b5563] dark:text-[#a1a1aa]">
                {{ item.reason }}
              </div>
              <div class="mt-3px flex items-center justify-between text-11px text-[#6e6e73] dark:text-[#8e8e93]">
                <span class="truncate">{{ item.appName }} · {{ item.sourceRegionName }}</span>
                <span class="tabular-nums">{{ item.totalMs }} ms</span>
              </div>
            </div>
          </div>
        </div>
      </NGi>
    </NGrid>

    <!-- Row 3: 两个均等宽度的 Ranked Breakdown — 来源区域分布 & 消费应用排行 -->
    <NGrid :cols="24" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
      <NGi span="24 m:12">
        <div class="monitor-card p-16px">
          <div class="mb-12px flex items-center justify-between">
            <span class="text-14px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">来源区域调用分布</span>
            <span class="text-11px text-[#6e6e73] dark:text-[#8e8e93]">点击条目筛选审计日志</span>
          </div>
          <div v-if="topRegions.length === 0" class="py-18px">
            <NEmpty size="small" description="暂无区域分布数据" />
          </div>
          <div v-else class="flex flex-col gap-10px">
            <div
              v-for="r in topRegions"
              :key="r.name"
              class="cursor-pointer rounded-6px px-4px py-3px transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.04]"
              @click="focusRegionInAudit(r.name)"
            >
              <div class="mb-4px flex items-center justify-between text-12px">
                <span class="truncate font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">{{ r.name }}</span>
                <div class="flex items-center gap-12px tabular-nums text-[#6e6e73] dark:text-[#8e8e93]">
                  <span class="font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">{{ formatNum(r.calls) }}</span>
                  <span class="w-42px text-right">{{ r.sharePct.toFixed(1) }}%</span>
                  <span class="w-48px text-right">{{ r.avgMs }} ms</span>
                </div>
              </div>
              <div class="h-5px w-full overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                <div
                  class="h-full rounded-full bg-[#0071e3]/75 transition-all dark:bg-[#0a84ff]/80"
                  :style="{ width: `${Math.max(2, r.sharePct)}%` }"
                />
              </div>
            </div>
          </div>
        </div>
      </NGi>

      <NGi span="24 m:12">
        <div class="monitor-card p-16px">
          <div class="mb-12px flex items-center justify-between">
            <span class="text-14px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">消费应用调用排行</span>
            <span class="text-11px text-[#6e6e73] dark:text-[#8e8e93]">按周期调用次数降序</span>
          </div>
          <div v-if="topApps.length === 0" class="py-18px">
            <NEmpty size="small" description="暂无消费应用调用数据" />
          </div>
          <div v-else class="flex flex-col gap-10px">
            <div
              v-for="a in topApps"
              :key="String(a.id || a.name)"
              class="cursor-pointer rounded-6px px-4px py-3px transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.04]"
              @click="focusAppInAudit(a.id)"
            >
              <div class="mb-4px flex items-center justify-between text-12px">
                <div class="flex items-center gap-6px overflow-hidden">
                  <span class="truncate font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">{{ a.name }}</span>
                  <span v-if="a.failCalls > 0" class="tabular-nums text-11px text-[#dc2626] dark:text-[#f87171]">
                    异常 {{ a.failCalls }}
                  </span>
                </div>
                <div class="flex items-center gap-12px tabular-nums text-[#6e6e73] dark:text-[#8e8e93]">
                  <span class="font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">{{ formatNum(a.calls) }}</span>
                  <span class="w-42px text-right">{{ a.sharePct.toFixed(1) }}%</span>
                  <span class="w-48px text-right">{{ a.avgMs }} ms</span>
                </div>
              </div>
              <div class="h-5px w-full overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                <div
                  class="h-full rounded-full transition-all"
                  :class="a.failCalls > 0 ? 'bg-[#d97706]/80' : 'bg-[#34c759]/75 dark:bg-[#30d158]/75'"
                  :style="{ width: `${Math.max(2, a.sharePct)}%` }"
                />
              </div>
            </div>
          </div>
        </div>
      </NGi>
    </NGrid>

    <!-- Row 4: 8 维全链路安全审计台账 + 多格式合规导出 -->
    <div class="monitor-card flex flex-col gap-12px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div class="flex items-center gap-8px">
          <span class="text-14px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">全链路安全审计台账</span>
          <span class="tabular-nums text-12px text-[#6e6e73] dark:text-[#8e8e93]">
            共 {{ formatNum(auditTotal) }} 条
          </span>
        </div>

        <NSpace size="small" :wrap="true">
          <NInput
            v-model:value="auditQuery.keyword"
            size="small"
            clearable
            placeholder="流水号 / 服务 / 警员 / 路径"
            class="w-200px"
            @keyup.enter="handleSearchAudit"
          />
          <NSelect
            v-model:value="auditQuery.successFlag"
            size="small"
            clearable
            placeholder="执行结果"
            class="w-128px"
            :options="successFlagOptions"
            @update:value="handleSearchAudit"
          />
          <NSelect
            v-model:value="auditQuery.protocolMode"
            size="small"
            clearable
            placeholder="协议模式"
            class="w-128px"
            :options="protocolModeOptions"
            @update:value="handleSearchAudit"
          />
          <NSelect
            v-model:value="auditQuery.resultStatusCode"
            size="small"
            clearable
            placeholder="结果状态码"
            class="w-148px"
            :options="statusCodeOptions"
            @update:value="handleSearchAudit"
          />
          <NInput
            v-model:value="auditQuery.clientIp"
            size="small"
            clearable
            placeholder="来源 IP"
            class="w-120px"
            @keyup.enter="handleSearchAudit"
          />
          <NInput
            v-model:value="auditQuery.region"
            size="small"
            clearable
            placeholder="来源区域"
            class="w-120px"
            @keyup.enter="handleSearchAudit"
          />
          <NButton size="small" type="primary" @click="handleSearchAudit">检索</NButton>
          <NButton size="small" @click="handleResetAuditFilters">重置</NButton>

          <NDropdown
            v-if="hasAuth('service:audit:export')"
            trigger="click"
            :options="exportMenuOptions"
            @select="handleExportFormat"
          >
            <NButton size="small" secondary type="primary" :loading="Boolean(exportingFormat)">导出审计日志</NButton>
          </NDropdown>
        </NSpace>
      </div>

      <NDataTable
        size="small"
        :bordered="false"
        :loading="auditLoading"
        :columns="auditColumns"
        :data="auditRows"
        :row-key="row => row.logId"
        :scroll-x="1220"
      />

      <div class="flex justify-end pt-4px">
        <NPagination
          v-model:page="auditQuery.pageNum"
          v-model:page-size="auditQuery.pageSize"
          size="small"
          show-size-picker
          :item-count="auditTotal"
          :page-sizes="[15, 30, 50, 100]"
          @update:page="loadAuditLogs"
          @update:page-size="
            () => {
              auditQuery.pageNum = 1;
              loadAuditLogs();
            }
          "
        />
      </div>
    </div>

    <!-- 抽屉 1：全链路五点耗时追踪与脱敏审计明细 -->
    <NDrawer v-model:show="traceDrawerVisible" :width="680" placement="right">
      <NDrawerContent title="全链路调用追踪与安全审计明细" closable>
        <NSkeleton v-if="traceLoading" text :repeat="8" />
        <div v-else-if="activeAuditDetail" class="flex flex-col gap-16px">
          <!-- 状态摘要条 -->
          <div
            class="flex flex-wrap items-center justify-between gap-8px rounded-10px bg-black/[0.03] p-12px dark:bg-white/[0.04]"
          >
            <div class="flex flex-col gap-2px">
              <span class="text-14px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ activeAuditDetail.serviceName || activeAuditDetail.apiPath }}
              </span>
              <span class="font-mono text-11px text-[#6e6e73] dark:text-[#8e8e93]">
                流水号：{{ activeAuditDetail.busPacketSeq }}
              </span>
            </div>
            <div class="flex items-center gap-6px">
              <NTag
                size="small"
                :bordered="false"
                :type="statusTagType(activeAuditDetail.resultStatusCode, activeAuditDetail.successFlag)"
              >
                {{ formatStatusLabel(activeAuditDetail.resultStatusCode, activeAuditDetail.successFlag) }}
                ({{ activeAuditDetail.resultStatusCode || '-' }})
              </NTag>
              <NTag size="small" :bordered="false">
                总耗时 {{ activeAuditDetail.totalMs ?? 0 }} ms / 库 {{ activeAuditDetail.dbMs ?? 0 }} ms
              </NTag>
            </div>
          </div>

          <!-- 5 点总线轨迹时间轴 -->
          <div>
            <div class="mb-8px text-13px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">五点链路耗时轨迹</div>
            <div v-if="parsedTraceNodes.length === 0" class="text-12px text-[#6e6e73]">暂无分段轨迹记录</div>
            <div v-else class="flex flex-col gap-6px">
              <div
                v-for="(pt, i) in parsedTraceNodes"
                :key="i"
                class="flex items-center justify-between rounded-8px border border-black/[0.06] px-12px py-8px text-12px dark:border-white/[0.08]"
              >
                <div class="flex items-center gap-10px">
                  <span
                    class="inline-flex h-18px w-18px items-center justify-center rounded-full bg-[#0071e3]/12 text-11px font-600 text-[#0071e3] dark:bg-[#0a84ff]/20 dark:text-[#60a5fa]"
                  >
                    {{ i + 1 }}
                  </span>
                  <span class="font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">{{ pt.node }}</span>
                  <span class="font-mono text-11px text-[#6e6e73] dark:text-[#8e8e93]">{{ pt.status }}</span>
                </div>
                <span class="tabular-nums text-12px font-500 text-[#4b5563] dark:text-[#a1a1aa]">
                  +{{ pt.atMs ?? 0 }} ms
                </span>
              </div>
            </div>
          </div>

          <!-- 核心 8 维要素网格 -->
          <div
            class="grid grid-cols-2 gap-10px rounded-10px border border-black/[0.06] p-12px text-12px dark:border-white/[0.08]"
          >
            <div>
              <div class="text-[#6e6e73] dark:text-[#8e8e93]">消费应用</div>
              <div class="mt-2px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ activeAuditDetail.appName || '控制台试跑' }}
                <span v-if="activeAuditDetail.appCode" class="font-mono text-11px text-[#6e6e73]">
                  ({{ activeAuditDetail.appCode }})
                </span>
              </div>
            </div>
            <div>
              <div class="text-[#6e6e73] dark:text-[#8e8e93]">来源 IP 与归属地</div>
              <div class="mt-2px font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ activeAuditDetail.clientIp || '-' }} · {{ activeAuditDetail.sourceRegionName || '内网终端' }}
              </div>
            </div>
            <div>
              <div class="text-[#6e6e73] dark:text-[#8e8e93]">操作警员 / 证件号(脱敏)</div>
              <div class="mt-2px text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ activeAuditDetail.sreName || '-' }}
                <span v-if="activeAuditDetail.sreIdcardMasked" class="font-mono text-11px text-[#6e6e73]">
                  · {{ activeAuditDetail.sreIdcardMasked }}
                </span>
              </div>
            </div>
            <div>
              <div class="text-[#6e6e73] dark:text-[#8e8e93]">返回 / 过滤行数</div>
              <div class="mt-2px tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                返回 {{ activeAuditDetail.returnedRows ?? 0 }} 行 · 敏感级过滤
                {{ activeAuditDetail.filteredRows ?? 0 }} 行
              </div>
            </div>
            <div>
              <div class="text-[#6e6e73] dark:text-[#8e8e93]">动态脱敏字段</div>
              <div class="mt-2px font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ activeAuditDetail.maskedColumns || '无' }}
              </div>
            </div>
            <div>
              <div class="text-[#6e6e73] dark:text-[#8e8e93]">策略裁剪字段</div>
              <div class="mt-2px font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ activeAuditDetail.prunedColumns || '无' }}
              </div>
            </div>
          </div>

          <div
            v-if="activeAuditDetail.errorMsg"
            class="rounded-8px bg-[#dc2626]/8 px-12px py-10px text-12px text-[#b91c1c] dark:bg-[#ef4444]/14 dark:text-[#fca5a5]"
          >
            异常 / 拦截详情：{{ activeAuditDetail.errorMsg }}
          </div>

          <div>
            <div class="mb-6px text-12px font-500 text-[#6e6e73] dark:text-[#8e8e93]">脱敏后请求参数快照</div>
            <pre
              class="m-0 max-h-180px overflow-auto rounded-8px bg-black/[0.03] p-10px font-mono text-11px text-[#1d1d1f] dark:bg-white/[0.04] dark:text-[#e5e7eb]"
              >{{ activeAuditDetail.reqParamsMasked || '{}' }}</pre
            >
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 抽屉 2：标准零压缩数据交换包中心 -->
    <NDrawer v-model:show="exchangeDrawerVisible" :width="820" placement="right">
      <NDrawerContent title="标准数据交换包中心" closable>
        <div class="flex flex-col gap-14px">
          <div
            class="flex flex-wrap items-center justify-between gap-10px rounded-10px bg-black/[0.03] p-12px dark:bg-white/[0.04]"
          >
            <div class="flex flex-1 flex-wrap items-center gap-8px">
              <NSelect
                v-model:value="generateTargetServiceId"
                size="small"
                filterable
                placeholder="选择数据服务生成零压缩标准交换包"
                class="min-w-200px flex-1"
                :options="serviceOptions"
              />
              <NSelect
                v-model:value="generateTargetAppId"
                size="small"
                clearable
                filterable
                placeholder="消费应用（留空自动取已授权应用）"
                class="w-210px"
                :options="consumerOptions"
              />
              <NButton size="small" type="primary" :loading="exchangeGenerating" @click="handleGeneratePackage">
                生成标准交换包
              </NButton>
            </div>
            <div class="flex items-center gap-6px">
              <NInput
                v-model:value="exchangeKeyword"
                size="small"
                clearable
                placeholder="搜索任务编号"
                class="w-150px"
                @keyup.enter="loadExchangeJobs"
              />
              <NButton size="small" @click="loadExchangeJobs">刷新</NButton>
            </div>
          </div>

          <NDataTable
            size="small"
            :bordered="false"
            :loading="exchangeLoading"
            :columns="exchangeColumns"
            :data="exchangeJobs"
            :row-key="row => row.jobId"
          />

          <div class="flex justify-end">
            <NPagination
              v-model:page="exchangePageNum"
              size="small"
              :item-count="exchangeTotal"
              :page-size="10"
              @update:page="loadExchangeJobs"
            />
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
.monitor-card {
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  background: var(--n-card-color, #ffffff);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.service-monitor-page.is-dark .monitor-card {
  border-color: rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  box-shadow: none;
}

.tabular-nums {
  font-variant-numeric: tabular-nums;
}
</style>
