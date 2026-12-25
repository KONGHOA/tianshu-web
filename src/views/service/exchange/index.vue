<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import {
  NAlert,
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NEmpty,
  NForm,
  NFormItem,
  NGi,
  NGrid,
  NInput,
  NInputNumber,
  NModal,
  NPagination,
  NPopconfirm,
  NSelect,
  NSpace,
  NSwitch,
  NTag,
  useMessage
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import {
  downloadExchangePackageZip,
  fetchCreatePushJob,
  fetchDeleteSubscription,
  fetchExecutePushJobNow,
  fetchGenerateExchangePackage,
  fetchGetActiveConsumerOptions,
  fetchGetApiServiceList,
  fetchGetBusSessionList,
  fetchGetExchangeJobList,
  fetchGetMcpToolCatalog,
  fetchGetSubscriptionList,
  fetchSaveSubscription,
  fetchStartPushJob,
  fetchStopPushJob,
  fetchTestMcpTool,
  fetchToggleMcpEnabled,
  fetchTriggerCompareSubscription,
  fetchUpdateSubscriptionStatus,
  fetchVerifyWatermark
} from '@/service/api/data-service';

defineOptions({ name: 'ServiceExchange' });

const themeStore = useThemeStore();

const message = useMessage();
const { hasAuth } = useAuth();

type TabKey = 'push' | 'subscription' | 'bus' | 'mcp';
const activeTab = ref<TabKey>('push');

const tabOptions: Array<{ key: TabKey; label: string }> = [
  { key: 'push', label: '定时推送与交换包' },
  { key: 'subscription', label: '比对订阅管理' },
  { key: 'bus', label: '总线互联会话' },
  { key: 'mcp', label: '智能体工具协议' }
];

// ==================== 基础下拉选项 ====================
const allServices = ref<Api.DataService.ApiService[]>([]);
const activeConsumers = ref<Api.DataService.AppCredential[]>([]);

const serviceOptions = computed(() =>
  allServices.value.map(s => ({
    label: `${s.serviceName} (${s.apiPath})`,
    value: s.serviceId as CommonType.IdType
  }))
);

const consumerOptions = computed(() =>
  activeConsumers.value.map(c => ({
    label: `${c.appName || c.appCode} (${c.appCode || c.appId})`,
    value: c.appId as CommonType.IdType
  }))
);

// ==================== 1. 定时推送与交换包 ====================
const jobLoading = ref(false);
const jobs = ref<Api.DataService.ExchangeJob[]>([]);
const jobTotal = ref(0);
const jobQuery = reactive({ keyword: '', jobStatus: null as string | null, pageNum: 1, pageSize: 15 });

const pushModalVisible = ref(false);
const pushSaving = ref(false);
const pushForm = reactive({
  serviceId: null as CommonType.IdType | null,
  appId: null as CommonType.IdType | null,
  periodSeconds: 3600,
  callbackServiceBsf: '',
  watermarkEnabled: true,
  executeImmediately: true
});

const quickExportModalVisible = ref(false);
const quickExportServiceId = ref<CommonType.IdType | null>(null);
const quickExportAppId = ref<CommonType.IdType | null>(null);
const quickExportLoading = ref(false);

// ==================== 2. 比对订阅 ====================
const subLoading = ref(false);
const subs = ref<Api.DataService.CompareSubscription[]>([]);
const subTotal = ref(0);
const subQuery = reactive({ keyword: '', subStatus: null as string | null, pageNum: 1, pageSize: 15 });

const subModalVisible = ref(false);
const subSaving = ref(false);
const subForm = reactive<Api.DataService.CompareSubscription>({
  subName: '',
  serviceId: null,
  appId: null,
  matchKeysJson: '["sfzh","xm"]',
  callbackUrl: '',
  callbackServiceBsf: '',
  watermarkEnabled: '1',
  remark: ''
});

const compareResultVisible = ref(false);
const compareResult = ref<Record<string, any> | null>(null);

// ==================== 3. 总线互联会话 ====================
const busLoading = ref(false);
const busSessions = ref<Api.DataService.BusSession[]>([]);
const busTotal = ref(0);
const busQuery = reactive({
  keyword: '',
  direction: null as string | null,
  sessionStatus: null as string | null,
  pageNum: 1,
  pageSize: 15
});

const busDetailVisible = ref(false);
const activeBusSession = ref<Api.DataService.BusSession | null>(null);
const parsedBusTrace = computed<Array<{ node: string; status: string; atMs: number }>>(() => {
  const raw = activeBusSession.value?.fivePointTraceJson;
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
});

// ==================== 4. AI MCP 智能体工具 ====================
const mcpLoading = ref(false);
const mcpTools = ref<Api.DataService.McpToolDefinition[]>([]);
const getMcpMeta = (tool: Api.DataService.McpToolDefinition) => tool['_meta'];
const mcpEnabledCount = computed(() => mcpTools.value.filter(t => getMcpMeta(t)?.mcpEnabled === '1').length);

const mcpDrawerVisible = ref(false);
const activeMcpTool = ref<Api.DataService.McpToolDefinition | null>(null);
const mcpArgsText = ref('{\n  "pageNum": 1,\n  "pageSize": 5,\n  "codeMode": "1"\n}');
const mcpTesting = ref(false);
const mcpTestOutput = ref<Record<string, any> | null>(null);

// ==================== 5. 隐形数字水印溯源校验 ====================
const wmModalVisible = ref(false);
const wmInputText = ref('');
const wmChecking = ref(false);
const wmResult = ref<Api.DataService.WatermarkVerification | null>(null);

// ==================== 数据加载 ====================
async function loadBaseOptions() {
  const [svcRes, appRes] = await Promise.all([
    fetchGetApiServiceList({ pageNum: 1, pageSize: 200 }),
    fetchGetActiveConsumerOptions()
  ]);
  allServices.value = svcRes.data?.rows || [];
  activeConsumers.value = appRes.data || [];
  if (!quickExportServiceId.value && allServices.value.length > 0) {
    quickExportServiceId.value = allServices.value[0].serviceId ?? null;
  }
}

async function loadJobs() {
  jobLoading.value = true;
  try {
    const res = await fetchGetExchangeJobList({
      keyword: jobQuery.keyword.trim() || undefined,
      jobStatus: jobQuery.jobStatus || undefined,
      pageNum: jobQuery.pageNum,
      pageSize: jobQuery.pageSize
    });
    jobs.value = res.data?.rows || [];
    jobTotal.value = res.data?.total || 0;
  } finally {
    jobLoading.value = false;
  }
}

async function loadSubscriptions() {
  subLoading.value = true;
  try {
    const res = await fetchGetSubscriptionList({
      keyword: subQuery.keyword.trim() || undefined,
      subStatus: subQuery.subStatus || undefined,
      pageNum: subQuery.pageNum,
      pageSize: subQuery.pageSize
    });
    subs.value = res.data?.rows || [];
    subTotal.value = res.data?.total || 0;
  } finally {
    subLoading.value = false;
  }
}

async function loadBusSessions() {
  busLoading.value = true;
  try {
    const res = await fetchGetBusSessionList({
      keyword: busQuery.keyword.trim() || undefined,
      direction: busQuery.direction || undefined,
      sessionStatus: busQuery.sessionStatus || undefined,
      pageNum: busQuery.pageNum,
      pageSize: busQuery.pageSize
    });
    busSessions.value = res.data?.rows || [];
    busTotal.value = res.data?.total || 0;
  } finally {
    busLoading.value = false;
  }
}

async function loadMcpTools() {
  mcpLoading.value = true;
  try {
    const res = await fetchGetMcpToolCatalog();
    mcpTools.value = res.data || [];
  } finally {
    mcpLoading.value = false;
  }
}

function handleSwitchTab(tab: TabKey) {
  activeTab.value = tab;
  if (tab === 'push') loadJobs();
  else if (tab === 'subscription') loadSubscriptions();
  else if (tab === 'bus') loadBusSessions();
  else if (tab === 'mcp') loadMcpTools();
}

// ==================== 推送与交换包操作 ====================
async function handleCreatePushJob() {
  if (!pushForm.serviceId) {
    message.warning('请选择目标数据服务');
    return;
  }
  pushSaving.value = true;
  try {
    const res = await fetchCreatePushJob({
      serviceId: pushForm.serviceId,
      appId: pushForm.appId,
      periodSeconds: pushForm.periodSeconds,
      callbackServiceBsf: pushForm.callbackServiceBsf.trim() || undefined,
      watermarkEnabled: pushForm.watermarkEnabled,
      executeImmediately: pushForm.executeImmediately
    });
    if (!res.error) {
      message.success('定时推送任务已创建并启动');
      pushModalVisible.value = false;
      await loadJobs();
    }
  } finally {
    pushSaving.value = false;
  }
}

async function handleQuickExportPackage() {
  if (!quickExportServiceId.value) {
    message.warning('请选择目标数据服务');
    return;
  }
  quickExportLoading.value = true;
  try {
    const res = await fetchGenerateExchangePackage(quickExportServiceId.value, {}, quickExportAppId.value);
    if (!res.error && res.data) {
      message.success(`已生成标准零压缩交换包 ${res.data.jobNo}`);
      quickExportModalVisible.value = false;
      await loadJobs();
    }
  } finally {
    quickExportLoading.value = false;
  }
}

async function handleExecutePushNow(job: Api.DataService.ExchangeJob) {
  const res = await fetchExecutePushJobNow(job.jobId);
  if (!res.error && res.data) {
    message.success(`任务 ${job.jobNo} 已完成打包（${res.data.totalRows} 行 / ${res.data.bcpFileCount} 分片）`);
    await loadJobs();
  }
}

async function handleTogglePush(job: Api.DataService.ExchangeJob) {
  const isRunning = job.jobStatus === 'RUNNING';
  const res = isRunning ? await fetchStopPushJob(job.jobId) : await fetchStartPushJob(job.jobId);
  if (!res.error) {
    message.success(isRunning ? '已停止定时推送' : '已恢复定时推送');
    await loadJobs();
  }
}

async function handleDownloadZip(job: Api.DataService.ExchangeJob) {
  try {
    await downloadExchangePackageZip(job.jobId, job.jobNo);
    message.success(`正在下载 ${job.jobNo}.zip`);
  } catch (err: any) {
    message.error(err?.message || '下载交换包失败');
  }
}

// ==================== 比对订阅操作 ====================
function openNewSubModal() {
  subForm.subId = undefined;
  subForm.subName = '';
  subForm.serviceId = allServices.value[0]?.serviceId ?? null;
  subForm.appId = null;
  subForm.matchKeysJson = '["sfzh","xm"]';
  subForm.callbackUrl = '';
  subForm.callbackServiceBsf = '';
  subForm.watermarkEnabled = '1';
  subForm.remark = '';
  subModalVisible.value = true;
}

async function handleSaveSub() {
  if (!subForm.subName.trim() || !subForm.serviceId) {
    message.warning('请填写订阅名称并选择目标服务');
    return;
  }
  if (!subForm.appId) {
    message.warning('请选择订阅消费应用（用于安全许可级校验与隐形水印归属）');
    return;
  }
  subSaving.value = true;
  try {
    const res = await fetchSaveSubscription({ ...subForm });
    if (!res.error) {
      message.success('比对订阅已保存');
      subModalVisible.value = false;
      await loadSubscriptions();
    }
  } finally {
    subSaving.value = false;
  }
}

async function handleToggleSubStatus(row: Api.DataService.CompareSubscription) {
  if (!row.subId) return;
  const next = row.subStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
  const res = await fetchUpdateSubscriptionStatus(row.subId, next);
  if (!res.error) {
    message.success(next === 'ACTIVE' ? '订阅已恢复运行' : '订阅已暂停');
    await loadSubscriptions();
  }
}

async function handleDeleteSub(row: Api.DataService.CompareSubscription) {
  if (!row.subId) return;
  const res = await fetchDeleteSubscription(row.subId);
  if (!res.error) {
    message.success('订阅已删除');
    await loadSubscriptions();
  }
}

async function handleTriggerCompare(row: Api.DataService.CompareSubscription) {
  if (!row.subId) return;
  const res = await fetchTriggerCompareSubscription(row.subId, {});
  if (!res.error && res.data) {
    compareResult.value = res.data;
    compareResultVisible.value = true;
    await loadSubscriptions();
  }
}

// ==================== MCP 与水印操作 ====================
async function handleToggleMcp(tool: Api.DataService.McpToolDefinition, val: boolean) {
  const meta = getMcpMeta(tool);
  const res = await fetchToggleMcpEnabled(meta.serviceId, val);
  if (!res.error) {
    message.success(
      val ? `已开启 ${meta.serviceName} 的智能体工具暴露` : `已关闭 ${meta.serviceName} 的智能体工具暴露`
    );
    await loadMcpTools();
  }
}

function openMcpDrawer(tool: Api.DataService.McpToolDefinition) {
  activeMcpTool.value = tool;
  mcpTestOutput.value = null;
  mcpDrawerVisible.value = true;
}

async function handleRunMcpSandbox() {
  if (!activeMcpTool.value) return;
  let parsedArgs: Record<string, any> = {};
  try {
    parsedArgs = JSON.parse(mcpArgsText.value || '{}');
  } catch {
    message.error('测试参数必须是合法的 JSON 对象');
    return;
  }
  mcpTesting.value = true;
  try {
    const res = await fetchTestMcpTool(getMcpMeta(activeMcpTool.value).serviceId, parsedArgs);
    if (!res.error && res.data) {
      mcpTestOutput.value = res.data;
    }
  } finally {
    mcpTesting.value = false;
  }
}

async function handleVerifyWatermark() {
  if (!wmInputText.value) {
    message.warning('请粘贴待溯源核验的文本内容');
    return;
  }
  wmChecking.value = true;
  try {
    const res = await fetchVerifyWatermark(wmInputText.value);
    if (!res.error && res.data) {
      wmResult.value = res.data;
    }
  } finally {
    wmChecking.value = false;
  }
}

function copyText(txt: string, label: string) {
  navigator.clipboard?.writeText(txt).then(() => message.success(`已复制${label}`));
}

// ==================== 表格列定义 ====================
const jobColumns: DataTableColumns<Api.DataService.ExchangeJob> = [
  {
    title: '任务编号',
    key: 'jobNo',
    width: 210,
    render: row => h('span', { class: 'font-mono text-12px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]' }, row.jobNo)
  },
  {
    title: '任务类型',
    key: 'jobType',
    width: 112,
    render: row =>
      h(
        NTag,
        {
          size: 'tiny',
          bordered: false,
          type: row.jobType === 'DATA_PUSH' ? 'info' : row.jobType === 'ASYNC_QUERY' ? 'success' : 'default'
        },
        {
          default: () =>
            row.jobType === 'DATA_PUSH' ? '定时推送' : row.jobType === 'ASYNC_QUERY' ? '异步查询' : '手动生成'
        }
      )
  },
  {
    title: '标准投递路径',
    key: 'sftpTargetPath',
    minWidth: 210,
    ellipsis: { tooltip: true },
    render: row =>
      h(
        'span',
        { class: 'font-mono text-11px text-[#6e6e73] dark:text-[#8e8e93]' },
        row.sftpTargetPath || '本地交换包仓库'
      )
  },
  {
    title: '分片 / 行数',
    key: 'totalRows',
    width: 120,
    align: 'right',
    render: row =>
      h(
        'span',
        { class: 'tabular-nums text-12px' },
        `${row.bcpFileCount ?? 0} 片 / ${(row.totalRows ?? 0).toLocaleString('zh-CN')} 行`
      )
  },
  {
    title: '周期 / 执行次数',
    key: 'periodSeconds',
    width: 125,
    align: 'right',
    render: row =>
      h(
        'span',
        { class: 'tabular-nums text-12px text-[#4b5563] dark:text-[#a1a1aa]' },
        row.periodSeconds ? `${row.periodSeconds}s · ${row.runCount ?? 0} 次` : `单次`
      )
  },
  {
    title: '隐形水印',
    key: 'watermarkDigest',
    width: 96,
    render: row =>
      row.watermarkDigest
        ? h(NTag, { size: 'tiny', bordered: false, type: 'success' }, { default: () => '已植入' })
        : h('span', { class: 'text-12px text-[#9ca3af]' }, '-')
  },
  {
    title: '状态',
    key: 'jobStatus',
    width: 96,
    render: row => {
      const map: Record<string, { label: string; type: 'success' | 'info' | 'warning' | 'default' }> = {
        RUNNING: { label: '运行中', type: 'info' },
        COMPLETED: { label: '已就绪', type: 'success' },
        STOPPED: { label: '已停止', type: 'default' }
      };
      const cfg = map[row.jobStatus] || { label: row.jobStatus, type: 'warning' };
      return h(NTag, { size: 'tiny', bordered: false, type: cfg.type }, { default: () => cfg.label });
    }
  },
  {
    title: '最近执行',
    key: 'lastRunTime',
    width: 158,
    render: row =>
      h('span', { class: 'tabular-nums text-12px text-[#6e6e73]' }, row.lastRunTime || row.createTime || '-')
  },
  {
    title: '操作',
    key: 'actions',
    width: 210,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 4 }, () => [
        row.jobType === 'DATA_PUSH' && hasAuth('service:push:manage')
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, type: 'primary', onClick: () => handleExecutePushNow(row) },
              { default: () => '立即执行' }
            )
          : null,
        row.jobType === 'DATA_PUSH' && hasAuth('service:push:manage')
          ? h(
              NButton,
              {
                size: 'tiny',
                quaternary: true,
                type: row.jobStatus === 'RUNNING' ? 'warning' : 'success',
                onClick: () => handleTogglePush(row)
              },
              { default: () => (row.jobStatus === 'RUNNING' ? '停止' : '启动') }
            )
          : null,
        row.zipFilePath
          ? h(
              NButton,
              { size: 'tiny', secondary: true, type: 'primary', onClick: () => handleDownloadZip(row) },
              { default: () => '下载 ZIP' }
            )
          : null
      ])
  }
];

const subColumns: DataTableColumns<Api.DataService.CompareSubscription> = [
  {
    title: '订阅编号',
    key: 'subNo',
    width: 195,
    render: row =>
      h('span', { class: 'font-mono text-12px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]' }, row.subNo || '-')
  },
  { title: '订阅名称', key: 'subName', minWidth: 180, ellipsis: { tooltip: true } },
  { title: '目标数据服务', key: 'serviceName', minWidth: 170, ellipsis: { tooltip: true } },
  {
    title: '消费应用',
    key: 'appName',
    width: 140,
    render: row => h('span', { class: 'text-12px' }, row.appName || '控制台通用')
  },
  {
    title: '隐形水印',
    key: 'watermarkEnabled',
    width: 90,
    render: row =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: row.watermarkEnabled === '1' ? 'success' : 'default' },
        { default: () => (row.watermarkEnabled === '1' ? '已开启' : '关闭') }
      )
  },
  {
    title: '累计命中',
    key: 'totalMatchedCount',
    width: 96,
    align: 'right',
    render: row =>
      h('span', { class: 'tabular-nums font-500 text-12px' }, (row.totalMatchedCount ?? 0).toLocaleString('zh-CN'))
  },
  {
    title: '状态',
    key: 'subStatus',
    width: 88,
    render: row =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: row.subStatus === 'ACTIVE' ? 'success' : 'default' },
        { default: () => (row.subStatus === 'ACTIVE' ? '运行中' : row.subStatus === 'PAUSED' ? '已暂停' : '已退订') }
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 210,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 4 }, () => [
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            type: 'primary',
            disabled: row.subStatus !== 'ACTIVE',
            onClick: () => handleTriggerCompare(row)
          },
          { default: () => '比对试跑' }
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => handleToggleSubStatus(row) },
          { default: () => (row.subStatus === 'ACTIVE' ? '暂停' : '恢复') }
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => handleDeleteSub(row) },
          {
            trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
            default: () => '确认删除该比对订阅任务？'
          }
        )
      ])
  }
];

const busColumns: DataTableColumns<Api.DataService.BusSession> = [
  {
    title: '发生时间',
    key: 'createTime',
    width: 160,
    render: row => h('span', { class: 'tabular-nums text-12px text-[#6e6e73]' }, row.createTime || '-')
  },
  {
    title: '会话标识 / 报文流水号',
    key: 'busSessionId',
    minWidth: 230,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h(
          'span',
          { class: 'font-mono text-12px font-500 text-[#1d1d1f] dark:text-[#f5f5f7] truncate' },
          row.busSessionId
        ),
        h('span', { class: 'font-mono text-11px text-[#6e6e73] truncate' }, row.busPacketSeq)
      ])
  },
  {
    title: '方向',
    key: 'direction',
    width: 82,
    render: row =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: row.direction === 'SEND' ? 'info' : 'success' },
        { default: () => (row.direction === 'SEND' ? '发包' : '收包') }
      )
  },
  {
    title: '节点流向',
    key: 'senderNodeCode',
    minWidth: 190,
    ellipsis: { tooltip: true },
    render: row =>
      h(
        'span',
        { class: 'font-mono text-11px text-[#4b5563] dark:text-[#a1a1aa]' },
        `${row.senderNodeCode || '-'} → ${row.receiverNodeCode || '-'}`
      )
  },
  {
    title: '消费应用 / 警员',
    key: 'appName',
    width: 150,
    render: row =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'text-12px truncate' }, row.appName || row.appCode || '-'),
        h('span', { class: 'text-11px text-[#6e6e73] truncate' }, row.sreName || '应用直连')
      ])
  },
  {
    title: 'SM3 摘要',
    key: 'payloadDigestSm3',
    width: 130,
    render: row =>
      h(
        'span',
        { class: 'font-mono text-11px text-[#6e6e73]' },
        row.payloadDigestSm3 ? `${row.payloadDigestSm3.slice(0, 12)}…` : '-'
      )
  },
  {
    title: '耗时 / 状态',
    key: 'sessionStatus',
    width: 135,
    render: row =>
      h('div', { class: 'flex items-center gap-6px' }, [
        h(
          NTag,
          { size: 'tiny', bordered: false, type: row.sessionStatus === 'DELIVERED' ? 'success' : 'error' },
          { default: () => (row.sessionStatus === 'DELIVERED' ? '已送达' : '校验失败') }
        ),
        h('span', { class: 'tabular-nums text-11px text-[#6e6e73]' }, `${row.latencyMs ?? 0} ms`)
      ])
  },
  {
    title: '操作',
    key: 'action',
    width: 88,
    fixed: 'right',
    render: row =>
      h(
        NButton,
        {
          size: 'tiny',
          quaternary: true,
          type: 'primary',
          onClick: () => {
            activeBusSession.value = row;
            busDetailVisible.value = true;
          }
        },
        { default: () => '查看轨迹' }
      )
  }
];

const mcpColumns: DataTableColumns<Api.DataService.McpToolDefinition> = [
  {
    title: '数据服务名称 / 路径',
    key: 'serviceName',
    minWidth: 210,
    render: row => {
      const meta = getMcpMeta(row);
      return h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'text-13px font-500 text-[#1d1d1f] dark:text-[#f5f5f7]' }, meta.serviceName),
        h('span', { class: 'font-mono text-11px text-[#6e6e73]' }, `${meta.httpMethod} ${meta.apiPath}`)
      ]);
    }
  },
  {
    title: '标准工具名称',
    key: 'name',
    minWidth: 210,
    render: row => h('span', { class: 'font-mono text-12px text-[#0071e3] dark:text-[#60a5fa]' }, row.name)
  },
  {
    title: '协议模式 / 行上限',
    key: 'protocolMode',
    width: 150,
    render: row => {
      const meta = getMcpMeta(row);
      return h(
        'span',
        { class: 'tabular-nums text-12px text-[#6e6e73]' },
        `${meta.protocolMode || 'REST'} · ≤${meta.maxReturnRows ?? 1000} 行`
      );
    }
  },
  {
    title: '智能体暴露开关',
    key: 'mcpEnabled',
    width: 130,
    render: row =>
      h(NSwitch, {
        size: 'small',
        value: getMcpMeta(row).mcpEnabled === '1',
        disabled: !hasAuth('service:mcp:manage'),
        onUpdateValue: (val: boolean) => handleToggleMcp(row, val)
      })
  },
  {
    title: '操作',
    key: 'action',
    width: 130,
    fixed: 'right',
    render: row =>
      h(
        NButton,
        { size: 'tiny', secondary: true, type: 'primary', onClick: () => openMcpDrawer(row) },
        { default: () => 'Schema 与试跑' }
      )
  }
];

onMounted(async () => {
  await loadBaseOptions();
  await loadJobs();
});
</script>

<template>
  <div class="service-exchange-page flex flex-col gap-16px p-16px" :class="{ 'is-dark': themeStore.darkMode }">
    <!-- 顶部栏：Apple 风格四段式工作台切换器 + 水印溯源核验入口 -->
    <div class="flex flex-wrap items-center justify-between gap-12px">
      <div class="flex flex-wrap items-center gap-12px">
        <h1 class="m-0 text-18px font-600 tracking-[-0.015em] text-[#1d1d1f] dark:text-[#f5f5f7]">批量交换与推送</h1>

        <div
          class="inline-flex items-center rounded-8px border border-black/[0.08] bg-black/[0.03] p-2px dark:border-white/[0.10] dark:bg-white/[0.05]"
        >
          <button
            v-for="t in tabOptions"
            :key="t.key"
            type="button"
            class="cursor-pointer rounded-6px border-none px-12px py-5px text-12px font-500 transition-colors"
            :class="
              activeTab === t.key
                ? 'bg-white text-[#1d1d1f] shadow-sm dark:bg-white/[0.16] dark:text-white'
                : 'bg-transparent text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1aa] dark:hover:text-white'
            "
            @click="handleSwitchTab(t.key)"
          >
            {{ t.label }}
          </button>
        </div>
      </div>

      <div class="flex items-center gap-8px">
        <NButton size="small" secondary @click="wmModalVisible = true">隐形水印溯源核验</NButton>
      </div>
    </div>

    <!-- 视图 1：定时推送与零压缩交换包 -->
    <div v-if="activeTab === 'push'" class="exchange-card flex flex-col gap-12px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <NSpace size="small">
          <NInput
            v-model:value="jobQuery.keyword"
            size="small"
            clearable
            placeholder="任务编号 / 标识 / 类型"
            class="w-200px"
            @keyup.enter="loadJobs"
          />
          <NSelect
            v-model:value="jobQuery.jobStatus"
            size="small"
            clearable
            placeholder="任务状态"
            class="w-130px"
            :options="[
              { label: '运行中', value: 'RUNNING' },
              { label: '已就绪', value: 'COMPLETED' },
              { label: '已停止', value: 'STOPPED' }
            ]"
            @update:value="loadJobs"
          />
          <NButton size="small" @click="loadJobs">刷新</NButton>
        </NSpace>

        <NSpace size="small">
          <NButton size="small" secondary @click="quickExportModalVisible = true">一键生成交换包</NButton>
          <NButton v-if="hasAuth('service:push:manage')" size="small" type="primary" @click="pushModalVisible = true">
            新建定时推送
          </NButton>
        </NSpace>
      </div>

      <NDataTable
        size="small"
        :bordered="false"
        :loading="jobLoading"
        :columns="jobColumns"
        :data="jobs"
        :row-key="row => row.jobId"
        :scroll-x="1260"
      />

      <div class="flex justify-end">
        <NPagination
          v-model:page="jobQuery.pageNum"
          v-model:page-size="jobQuery.pageSize"
          size="small"
          :item-count="jobTotal"
          @update:page="loadJobs"
        />
      </div>
    </div>

    <!-- 视图 2：比对订阅管理 -->
    <div v-else-if="activeTab === 'subscription'" class="exchange-card flex flex-col gap-12px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <NSpace size="small">
          <NInput
            v-model:value="subQuery.keyword"
            size="small"
            clearable
            placeholder="订阅名称 / 编号 / 服务"
            class="w-200px"
            @keyup.enter="loadSubscriptions"
          />
          <NSelect
            v-model:value="subQuery.subStatus"
            size="small"
            clearable
            placeholder="订阅状态"
            class="w-130px"
            :options="[
              { label: '运行中', value: 'ACTIVE' },
              { label: '已暂停', value: 'PAUSED' },
              { label: '已退订', value: 'CANCELLED' }
            ]"
            @update:value="loadSubscriptions"
          />
          <NButton size="small" @click="loadSubscriptions">刷新</NButton>
        </NSpace>

        <NButton v-if="hasAuth('service:push:manage')" size="small" type="primary" @click="openNewSubModal">
          新建比对订阅
        </NButton>
      </div>

      <NDataTable
        size="small"
        :bordered="false"
        :loading="subLoading"
        :columns="subColumns"
        :data="subs"
        :row-key="row => row.subId || row.subNo || ''"
        :scroll-x="1100"
      />

      <div class="flex justify-end">
        <NPagination
          v-model:page="subQuery.pageNum"
          v-model:page-size="subQuery.pageSize"
          size="small"
          :item-count="subTotal"
          @update:page="loadSubscriptions"
        />
      </div>
    </div>

    <!-- 视图 3：总线互联会话审计 -->
    <div v-else-if="activeTab === 'bus'" class="exchange-card flex flex-col gap-12px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <NSpace size="small">
          <NInput
            v-model:value="busQuery.keyword"
            size="small"
            clearable
            placeholder="会话ID / 流水号 / 节点 / 应用"
            class="w-220px"
            @keyup.enter="loadBusSessions"
          />
          <NSelect
            v-model:value="busQuery.direction"
            size="small"
            clearable
            placeholder="传输方向"
            class="w-120px"
            :options="[
              { label: '发包 (SEND)', value: 'SEND' },
              { label: '收包 (RECEIVE)', value: 'RECEIVE' }
            ]"
            @update:value="loadBusSessions"
          />
          <NSelect
            v-model:value="busQuery.sessionStatus"
            size="small"
            clearable
            placeholder="会话状态"
            class="w-128px"
            :options="[
              { label: '已送达', value: 'DELIVERED' },
              { label: '校验失败', value: 'FAILED' }
            ]"
            @update:value="loadBusSessions"
          />
          <NButton size="small" @click="loadBusSessions">检索</NButton>
        </NSpace>

        <span class="tabular-nums text-12px text-[#6e6e73] dark:text-[#8e8e93]">
          共 {{ busTotal.toLocaleString('zh-CN') }} 条互联会话
        </span>
      </div>

      <NDataTable
        size="small"
        :bordered="false"
        :loading="busLoading"
        :columns="busColumns"
        :data="busSessions"
        :row-key="row => row.sessionId"
        :scroll-x="1180"
      />

      <div class="flex justify-end">
        <NPagination
          v-model:page="busQuery.pageNum"
          v-model:page-size="busQuery.pageSize"
          size="small"
          :item-count="busTotal"
          @update:page="loadBusSessions"
        />
      </div>
    </div>

    <!-- 视图 4：AI 智能体工具协议 (MCP) 暴露管理 -->
    <div v-else class="flex flex-col gap-12px">
      <div class="exchange-card flex flex-wrap items-center justify-between gap-12px px-16px py-12px">
        <div class="flex flex-wrap items-center gap-12px">
          <span class="text-13px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">统一安全调用端点</span>
          <code
            class="rounded-6px bg-black/[0.04] px-8px py-3px font-mono text-12px text-[#0071e3] dark:bg-white/[0.06] dark:text-[#60a5fa]"
          >
            POST /open/mcp/rpc
          </code>
          <NButton size="tiny" quaternary @click="copyText('/open/mcp/rpc', '端点地址')">复制</NButton>
        </div>

        <div class="flex items-center gap-12px tabular-nums text-12px text-[#6e6e73] dark:text-[#8e8e93]">
          <span>
            已启用工具
            <strong class="text-[#1d1d1f] dark:text-[#f5f5f7]">{{ mcpEnabledCount }}</strong>
            / {{ mcpTools.length }}
          </span>
          <NButton size="small" :loading="mcpLoading" @click="loadMcpTools">刷新</NButton>
        </div>
      </div>

      <div class="exchange-card p-16px">
        <div v-if="!mcpLoading && mcpTools.length === 0" class="py-24px">
          <NEmpty size="small" description="暂无已发布的数据服务，请先在「服务开发与发布」中发布服务" />
        </div>
        <NDataTable
          v-else
          size="small"
          :bordered="false"
          :loading="mcpLoading"
          :columns="mcpColumns"
          :data="mcpTools"
          :row-key="row => getMcpMeta(row).serviceId"
          :scroll-x="880"
        />
      </div>
    </div>

    <!-- 弹窗 1：新建定时推送任务 -->
    <NModal v-model:show="pushModalVisible" preset="card" title="新建定时数据推送任务" class="w-540px max-w-[92vw]">
      <NForm label-placement="top" size="small">
        <NGrid :cols="24" :x-gap="12">
          <NGi :span="24">
            <NFormItem label="目标数据服务" required>
              <NSelect
                v-model:value="pushForm.serviceId"
                filterable
                :options="serviceOptions"
                placeholder="选择数据服务"
              />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="接收消费应用（可选）">
              <NSelect
                v-model:value="pushForm.appId"
                clearable
                filterable
                :options="consumerOptions"
                placeholder="按应用安全密级取数"
              />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="推送周期（秒，最低 60 秒）">
              <NInputNumber v-model:value="pushForm.periodSeconds" :min="60" :step="300" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi :span="24">
            <NFormItem label="回调通知服务标识符（可选）">
              <NInput
                v-model:value="pushForm.callbackServiceBsf"
                class="font-mono"
                placeholder="选填，批次完成后通知目标回调服务"
              />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="植入隐形数字水印">
              <NSwitch v-model:value="pushForm.watermarkEnabled" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="创建后立即执行首次打包">
              <NSwitch v-model:value="pushForm.executeImmediately" />
            </NFormItem>
          </NGi>
        </NGrid>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="pushModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="pushSaving" @click="handleCreatePushJob">创建并启动</NButton>
        </div>
      </template>
    </NModal>

    <!-- 弹窗 2：一键生成标准零压缩交换包 -->
    <NModal
      v-model:show="quickExportModalVisible"
      preset="card"
      title="一键生成标准零压缩交换包"
      class="w-480px max-w-[92vw]"
    >
      <NForm label-placement="top" size="small">
        <NFormItem label="选择数据服务（强制经由全链路安全脱敏管线打包）" required>
          <NSelect v-model:value="quickExportServiceId" filterable :options="serviceOptions" />
        </NFormItem>
        <NFormItem label="消费方应用（透传安全许可级；留空将自动匹配该服务最高许可级已授权应用）">
          <NSelect
            v-model:value="quickExportAppId"
            clearable
            filterable
            :options="consumerOptions"
            placeholder="留空自动解析已授权消费应用"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="quickExportModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="quickExportLoading" @click="handleQuickExportPackage">
            立即打包
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 弹窗 3：新建比对订阅 -->
    <NModal v-model:show="subModalVisible" preset="card" title="新建比对订阅任务" class="w-540px max-w-[92vw]">
      <NForm label-placement="top" size="small">
        <NGrid :cols="24" :x-gap="12">
          <NGi :span="24">
            <NFormItem label="订阅名称" required>
              <NInput v-model:value="subForm.subName" placeholder="如 重点人员跨库动态比对" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="目标数据服务" required>
              <NSelect v-model:value="subForm.serviceId" filterable :options="serviceOptions" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="订阅消费应用" required>
              <NSelect
                v-model:value="subForm.appId"
                filterable
                :options="consumerOptions"
                placeholder="选择消费应用（必填）"
              />
            </NFormItem>
          </NGi>
          <NGi :span="24">
            <NFormItem label="比对关键字段 JSON（触发比对时将按匹配键精确/模糊筛选命中行）">
              <NInput v-model:value="subForm.matchKeysJson" class="font-mono" placeholder='["sfzh","xm"]' />
            </NFormItem>
          </NGi>
          <NGi :span="16">
            <NFormItem label="命中回调地址（可选，命中数据后自动 HTTP POST 推送 JSON）">
              <NInput v-model:value="subForm.callbackUrl" placeholder="http://..." />
            </NFormItem>
          </NGi>
          <NGi :span="8">
            <NFormItem label="结果嵌入隐形水印">
              <NSwitch
                :value="subForm.watermarkEnabled === '1'"
                @update:value="(v: boolean) => (subForm.watermarkEnabled = v ? '1' : '0')"
              />
            </NFormItem>
          </NGi>
        </NGrid>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="subModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="subSaving" @click="handleSaveSub">保存订阅</NButton>
        </div>
      </template>
    </NModal>

    <!-- 弹窗 4：比对试跑结果 -->
    <NModal
      v-model:show="compareResultVisible"
      preset="card"
      title="比对试跑与安全处置结果"
      class="w-640px max-w-[92vw]"
    >
      <div v-if="compareResult" class="flex flex-col gap-10px">
        <div class="flex flex-wrap gap-8px">
          <NTag size="small" :bordered="false" type="success">命中 {{ compareResult.matchedCount ?? 0 }} 条</NTag>
          <NTag size="small" :bordered="false" type="warning">敏感级过滤 {{ compareResult.filteredRows ?? 0 }} 条</NTag>
          <NTag v-if="compareResult.watermarkDigest" size="small" :bordered="false" type="info">
            已嵌入 v2 防伪水印 ({{ String(compareResult.watermarkDigest).slice(0, 12) }}…)
          </NTag>
          <NTag
            v-if="compareResult.callbackUrl"
            size="small"
            :bordered="false"
            :type="compareResult.callbackDelivered ? 'success' : 'error'"
          >
            {{
              compareResult.callbackDelivered
                ? `回调已送达 (HTTP ${compareResult.callbackHttpStatus}${compareResult.callbackAttempts > 1 ? ` · 第${compareResult.callbackAttempts}次重试成功` : ''})`
                : `回调失败（已尝试 ${compareResult.callbackAttempts || 1} 次）：${compareResult.callbackError || '目标不可达'}`
            }}
          </NTag>
        </div>
        <pre
          class="m-0 max-h-320px overflow-auto rounded-8px bg-black/[0.03] p-10px font-mono text-11px dark:bg-white/[0.05]"
          >{{ JSON.stringify(compareResult.rows || [], null, 2) }}</pre
        >
      </div>
    </NModal>

    <!-- 弹窗 5：隐形数字水印溯源核验 -->
    <NModal v-model:show="wmModalVisible" preset="card" title="隐形数字水印溯源核验" class="w-600px max-w-[92vw]">
      <div class="flex flex-col gap-12px">
        <div class="text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
          支持直接粘贴
          <strong>单个单元格文本</strong>
          、
          <strong>单行制表符 BCP 数据</strong>
          或
          <strong>整包多行 BCP 原文</strong>
          进行溯源与防篡改核验（整包多行将逐行核验，全部水印行通过方判定完整）。
        </div>
        <NInput
          v-model:value="wmInputText"
          type="textarea"
          :rows="5"
          placeholder="支持粘贴：单元格文本 / 单行 BCP（制表符分列）/ 整包多行 BCP 原文，系统自动识别粒度并校验 v2 正文防篡改与 HmacSM3 签名（兼容旧版 v1 样本）"
        />
        <div class="flex justify-end">
          <NButton size="small" type="primary" :loading="wmChecking" @click="handleVerifyWatermark">
            立即提取与溯源校验
          </NButton>
        </div>
        <template v-if="wmResult">
          <NAlert
            v-if="wmResult.found"
            :type="wmResult.digestValid ? (wmResult.version === 'v1' ? 'warning' : 'success') : 'error'"
            :bordered="false"
            :title="
              wmResult.digestValid
                ? wmResult.version === 'v2'
                  ? '溯源核验通过（v2 正文哈希 + 服务端 HmacSM3 双重防伪完整）'
                  : '检测到旧版 v1 兼容水印（不含正文防篡改与密钥签名）'
                : '水印防伪校验不通过（检测到正文被篡改或伪造签名）'
            "
          >
            <div class="mt-6px flex flex-wrap gap-6px">
              <NTag size="tiny" :bordered="false" type="info">版本：{{ wmResult.version || 'v1' }}</NTag>
              <NTag v-if="wmResult.matchGranularity" size="tiny" :bordered="false">
                核验粒度：{{
                  wmResult.matchGranularity === 'BATCH'
                    ? '整包多行 BCP'
                    : wmResult.matchGranularity === 'LINE'
                      ? '单行 BCP'
                      : '单单元格'
                }}
              </NTag>
              <NTag
                v-if="(wmResult.checkedLines ?? 0) > 1"
                size="tiny"
                :bordered="false"
                :type="(wmResult.failedLines ?? 0) === 0 ? 'success' : 'error'"
                class="tabular-nums"
              >
                逐行汇总：已核验 {{ wmResult.checkedLines }} 行 · 通过 {{ wmResult.passedLines }} · 异常
                {{ wmResult.failedLines }}
              </NTag>
              <NTag
                v-if="wmResult.version === 'v2' || wmResult.version === 'MIXED'"
                size="tiny"
                :bordered="false"
                :type="wmResult.contentValid ? 'success' : 'error'"
              >
                {{ wmResult.contentValid ? '正文内容未被篡改' : '正文内容已被篡改' }}
              </NTag>
              <NTag size="tiny" :bordered="false" :type="wmResult.signatureValid ? 'success' : 'error'">
                {{ wmResult.signatureValid ? '密钥签名校验通过' : '密钥签名校验失败' }}
              </NTag>
            </div>
            <div v-if="wmResult.warningMsg" class="mt-6px text-12px text-rose-600 dark:text-rose-400">
              {{ wmResult.warningMsg }}
            </div>
            <div
              v-if="wmResult.failedLineSamples?.length && (wmResult.checkedLines ?? 0) > 1"
              class="mt-6px flex flex-col gap-2px rounded-6px bg-rose-500/8 p-8px font-mono text-11.5px text-rose-700 dark:text-rose-300"
            >
              <div v-for="(item, idx) in wmResult.failedLineSamples" :key="idx">{{ item }}</div>
            </div>
            <div class="mt-6px flex flex-col gap-4px font-mono text-12px">
              <div>接收应用：{{ wmResult.recipient || '-' }}</div>
              <div>任务编号：{{ wmResult.jobNo || '-' }}</div>
              <div>签发时间：{{ wmResult.issuedAt || '-' }}</div>
              <div v-if="wmResult.contentHash">正文哈希：{{ wmResult.contentHash }}</div>
              <div>防伪签名：{{ wmResult.sm3Short || '-' }}</div>
            </div>
          </NAlert>
          <NAlert v-else type="warning" :bordered="false" title="未在输入文本中检测到隐形数字水印" />
        </template>
      </div>
    </NModal>

    <!-- 抽屉 1：总线会话五点轨迹 -->
    <NDrawer v-model:show="busDetailVisible" :width="620" placement="right">
      <NDrawerContent title="总线互联会话与五点轨迹详情" closable>
        <div v-if="activeBusSession" class="flex flex-col gap-14px">
          <div class="grid grid-cols-2 gap-10px rounded-10px bg-black/[0.03] p-12px text-12px dark:bg-white/[0.04]">
            <div>
              <div class="text-[#6e6e73]">会话标识</div>
              <div class="mt-2px font-mono font-500">{{ activeBusSession.busSessionId }}</div>
            </div>
            <div>
              <div class="text-[#6e6e73]">全局流水号</div>
              <div class="mt-2px font-mono">{{ activeBusSession.busPacketSeq }}</div>
            </div>
            <div class="col-span-2">
              <div class="text-[#6e6e73]">国密 SM3 完整性摘要</div>
              <div class="mt-2px break-all font-mono text-11px">{{ activeBusSession.payloadDigestSm3 || '-' }}</div>
            </div>
          </div>

          <div class="flex flex-col gap-6px">
            <div class="text-13px font-600">五点链路轨迹</div>
            <div
              v-for="(pt, idx) in parsedBusTrace"
              :key="idx"
              class="flex items-center justify-between rounded-8px border border-black/[0.06] px-12px py-8px text-12px dark:border-white/[0.08]"
            >
              <div class="flex items-center gap-8px">
                <span class="font-500">{{ pt.node }}</span>
                <span class="font-mono text-11px text-[#6e6e73]">{{ pt.status }}</span>
              </div>
              <span class="tabular-nums text-12px text-[#6e6e73]">+{{ pt.atMs ?? 0 }} ms</span>
            </div>
          </div>

          <div>
            <div class="mb-6px text-12px font-500 text-[#6e6e73]">脱敏后报文摘要</div>
            <pre
              class="m-0 max-h-220px overflow-auto rounded-8px bg-black/[0.03] p-10px font-mono text-11px dark:bg-white/[0.04]"
              >{{ activeBusSession.payloadSummary || '{}' }}</pre
            >
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 抽屉 2：MCP 工具 Schema 预览与安全沙箱试跑 -->
    <NDrawer v-model:show="mcpDrawerVisible" :width="680" placement="right">
      <NDrawerContent :title="`智能体工具详情 · ${activeMcpTool?.name || ''}`" closable>
        <div v-if="activeMcpTool" class="flex flex-col gap-14px">
          <div>
            <div class="mb-6px flex items-center justify-between">
              <span class="text-13px font-600">标准工具 Schema（JSON Schema）</span>
              <NButton size="tiny" quaternary @click="copyText(JSON.stringify(activeMcpTool, null, 2), '工具 Schema')">
                复制 JSON
              </NButton>
            </div>
            <pre
              class="m-0 max-h-240px overflow-auto rounded-8px bg-black/[0.03] p-10px font-mono text-11px dark:bg-white/[0.04]"
              >{{ JSON.stringify(activeMcpTool, null, 2) }}</pre
            >
          </div>

          <div class="flex flex-col gap-8px rounded-10px border border-black/[0.06] p-12px dark:border-white/[0.08]">
            <div class="flex items-center justify-between">
              <span class="text-13px font-600">安全回环沙箱试跑</span>
              <NButton size="small" type="primary" :loading="mcpTesting" @click="handleRunMcpSandbox">
                模拟智能体调用
              </NButton>
            </div>
            <NInput v-model:value="mcpArgsText" type="textarea" :rows="4" class="font-mono text-12px" />
          </div>

          <div v-if="mcpTestOutput" class="flex flex-col gap-8px">
            <div class="flex flex-wrap gap-6px">
              <NTag size="small" :bordered="false" :type="mcpTestOutput.isError ? 'error' : 'success'">
                {{ mcpTestOutput.isError ? '执行受阻' : '安全放行' }}
              </NTag>
              <NTag size="small" :bordered="false">
                返回 {{ mcpTestOutput['_meta']?.returnedRows ?? 0 }} 行 · 滤行
                {{ mcpTestOutput['_meta']?.filteredRows ?? 0 }}
              </NTag>
              <NTag size="small" :bordered="false" type="info">耗时 {{ mcpTestOutput['_meta']?.totalMs ?? 0 }} ms</NTag>
            </div>
            <pre
              class="m-0 max-h-260px overflow-auto rounded-8px bg-black/[0.03] p-10px font-mono text-11px dark:bg-white/[0.04]"
              >{{ JSON.stringify(mcpTestOutput, null, 2) }}</pre
            >
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>

<style scoped>
.exchange-card {
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  background: var(--n-card-color, #ffffff);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.service-exchange-page.is-dark .exchange-card {
  border-color: rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  box-shadow: none;
}

.tabular-nums {
  font-variant-numeric: tabular-nums;
}
</style>
