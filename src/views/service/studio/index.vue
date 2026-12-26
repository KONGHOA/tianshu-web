<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  NAlert,
  NButton,
  NCollapse,
  NCollapseItem,
  NDataTable,
  NEmpty,
  NForm,
  NFormItem,
  NGi,
  NGrid,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NSelect,
  NSpin,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  NTooltip,
  useMessage
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteApiService,
  fetchDraftServiceFromCatalog,
  fetchExportServiceOpenApi,
  fetchGetActiveConsumerOptions,
  fetchGetApiServiceList,
  fetchGetApiServiceVersions,
  fetchGetServiceSpecs,
  fetchGetServiceSubjectProfile,
  fetchOfflineApiService,
  fetchPublishApiService,
  fetchRevokeApiService,
  fetchRollbackApiServiceVersion,
  fetchSaveApiService,
  fetchTryRunApiService
} from '@/service/api/data-service';
import { fetchGetCatalogWorkbenchList } from '@/service/api/governance/catalog';
import { fetchGetDatasourceList } from '@/service/api/metadata/datasource';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';

defineOptions({ name: 'ServiceStudio' });

const message = useMessage();

// ==================== 左侧服务列表与筛选 ====================
const listLoading = ref(false);
const services = ref<Api.DataService.ApiService[]>([]);
const totalServices = ref(0);
const filterKeyword = ref('');
const filterStatus = ref<string>('');
const activeServiceId = ref<CommonType.IdType | null>(null);

// ==================== 参考下拉选项 ====================
const specs = ref<Api.DataService.ServiceSpec[]>([]);
const datasources = ref<Api.Metadata.Datasource[]>([]);
const activeConsumers = ref<Api.DataService.AppCredential[]>([]);

// ==================== 编辑表单 ====================
const saving = ref(false);
const publishing = ref(false);
const activeTab = ref<'design' | 'tryrun' | 'openapi' | 'versions'>('design');

function createBlankService(): Api.DataService.ApiService {
  return {
    serviceName: '',
    serviceDesc: '',
    serviceGroup: '通用查询服务',
    specId: specs.value[0]?.specId ?? null,
    serviceTypeCode: '0100',
    protocolMode: 'DUAL',
    buildMode: 'SQL',
    httpMethod: 'POST',
    apiPath: '/v1/demo/query',
    dsId: datasources.value[0]?.dsId ?? null,
    sqlTemplate:
      'SELECT *\nFROM sys_user\n<where>\n  <if test="isNotBlank(params[\'userName\'])">\n    AND user_name = #{userName}\n  </if>\n</where>',
    reqSchemaJson: '[{"name":"userName","cnName":"用户名","dataType":"VARCHAR","required":false}]',
    respSchemaJson: '[]',
    sortWhitelistJson: '[]',
    txEnabled: '0',
    cacheTtlSec: 0,
    maxReturnRows: 1000,
    defaultQps: 50,
    declaredSensitivityLevel: '03',
    mcpEnabled: '0',
    publishStatus: 'DRAFT',
    publishedVersion: 0,
    registerOrgCode: '430000000000'
  };
}

const form = ref<Api.DataService.ApiService>(createBlankService());
const isNewDraft = computed(() => !form.value.serviceId);
const isUnboundSqlService = computed(() => !form.value.resourceId && !form.value.sourceTableId);
const isTryRunBlockedByStatus = computed(
  () => form.value.publishStatus === 'REVOKED' || form.value.publishStatus === 'OFFLINE'
);

// ==================== 发布备注弹窗 ====================
const publishModalVisible = ref(false);
const publishNote = ref('');

// ==================== 从目录一键生成弹窗 ====================
const catalogModalVisible = ref(false);
const catalogLoading = ref(false);
const catalogKeyword = ref('');
const catalogList = ref<Api.GovernanceCatalog.CatalogResourceListItem[]>([]);

// ==================== 在线试跑与安全裁决追踪 ====================
const tryRunning = ref(false);
const tryRunForm = reactive({
  appId: null as CommonType.IdType | null,
  deptCode: '430000000000',
  maxSensitivityLevel: '05',
  pageNum: 1,
  pageSize: 10,
  paramsText: '{}'
});
const tryRunResult = ref<Api.DataService.ExecutionResult | null>(null);
const subjectProfile = ref<Api.DataService.SubjectGuardProfile | null>(null);

const ACQUIRE_MODE_LABELS: Record<string, string> = {
  '01': '侦控',
  '02': '管控',
  '03': '管理',
  '04': '公开'
};

function formatSubjectGuardText(profile: Api.DataService.SubjectGuardProfile) {
  const modes =
    profile.allowedAcquireModes?.length === 4
      ? '全获取方式'
      : (profile.allowedAcquireModes || []).map(m => ACQUIRE_MODE_LABELS[m] || m).join('/') || '公开';
  const prefix = profile.vendorRestricted ? '驻场试跑受限' : '试跑安全上限';
  const exportHint = profile.canBatchExport ? '' : ' · 禁批导出';
  const expiry = profile.validUntil ? ` · 至 ${profile.validUntil}` : '';
  return `${prefix}：${profile.clearanceLevel}（最高敏级 ${profile.maxGaSensitivityLevel}）· ${modes}${exportHint}${expiry}`;
}

// ==================== OpenAPI 3.0 与版本历史 ====================
const openApiLoading = ref(false);
const openApiJson = ref('');
const versionsLoading = ref(false);
const versions = ref<Api.DataService.ApiVersion[]>([]);

const serviceTypeOptions = [
  { label: '查询检索 (0100)', value: '0100' },
  { label: '比对订阅 (0200)', value: '0200' },
  { label: '模型分析 (0300)', value: '0300' },
  { label: '数据推送 (0400)', value: '0400' },
  { label: '数据鉴权 (0500)', value: '0500' },
  { label: '数据操作 (0600)', value: '0600' },
  { label: '服务管理 (0700)', value: '0700' },
  { label: '其它服务 (0800)', value: '0800' }
];

const protocolModeOptions = [
  { label: '双协议兼容（推荐）', value: 'DUAL' },
  { label: '通用 REST 分页接口', value: 'REST' },
  { label: '标准总线协议', value: 'GA251' }
];

const methodOptions = [
  { label: 'POST', value: 'POST' },
  { label: 'GET', value: 'GET' },
  { label: 'PUT', value: 'PUT' },
  { label: 'DELETE', value: 'DELETE' }
];

const sensitivityOptions = [
  { label: '01 绝密核心级', value: '01' },
  { label: '02 高敏重要级', value: '02' },
  { label: '03 受控敏感级', value: '03' },
  { label: '04 内部受限级', value: '04' },
  { label: '05 内部一般级', value: '05' },
  { label: '06 公开共享级', value: '06' }
];

const tryRunSensitivityOptions = computed(() => {
  const profile = subjectProfile.value;
  if (!profile || profile.superAdmin) {
    return sensitivityOptions;
  }
  const ceiling = Number.parseInt(profile.maxGaSensitivityLevel || '06', 10);
  return sensitivityOptions.map(opt => {
    const lv = Number.parseInt(opt.value, 10);
    return {
      ...opt,
      disabled: Number.isFinite(ceiling) && Number.isFinite(lv) && lv < ceiling
    };
  });
});

const specOptions = computed(() =>
  specs.value.map(s => ({ label: `${s.specName} (${s.specBsf})`, value: s.specId as CommonType.IdType }))
);

const dsOptions = computed(() =>
  datasources.value.map(d => ({
    label: `${d.dsName} (${(d.dsType || '').toUpperCase()})`,
    value: d.dsId as CommonType.IdType
  }))
);

const selectedDsDialect = computed(() => {
  const hit = datasources.value.find(d => String(d.dsId) === String(form.value.dsId));
  return hit?.dsType || 'postgresql';
});

const consumerOptions = computed(() =>
  activeConsumers.value.map(c => ({
    label: `${c.appName} (${c.appCode})`,
    value: c.appId as CommonType.IdType
  }))
);

const tryRunTableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const cols = tryRunResult.value?.columns || [];
  const maskedSet = new Set(tryRunResult.value?.maskedColumns || []);
  return cols.map(col => ({
    title: maskedSet.has(col) ? `${col} [脱敏]` : col,
    key: col,
    ellipsis: { tooltip: true },
    minWidth: 120,
    render: row => (row[col] === null || row[col] === undefined ? '—' : String(row[col]))
  }));
});

function statusMeta(status?: string) {
  switch (status) {
    case 'PUBLISHED':
      return { label: '已发布', type: 'success' as const, dot: 'bg-emerald-500' };
    case 'OFFLINE':
      return { label: '已下线', type: 'warning' as const, dot: 'bg-amber-500' };
    case 'REVOKED':
      return { label: '已注销', type: 'error' as const, dot: 'bg-rose-500' };
    default:
      return { label: '草稿', type: 'default' as const, dot: 'bg-slate-400' };
  }
}

function outcomeTagType(outcome: string) {
  if (outcome === 'PASS') return 'success';
  if (outcome === 'DENY') return 'error';
  if (outcome === 'PRUNE' || outcome === 'MASK' || outcome === 'WARN') return 'warning';
  return 'default';
}

async function loadMetaOptions() {
  const [specRes, dsRes, consumerRes] = await Promise.all([
    fetchGetServiceSpecs(),
    fetchGetDatasourceList({ pageNum: 1, pageSize: 100 }),
    fetchGetActiveConsumerOptions()
  ]);
  if (!specRes.error && specRes.data) specs.value = specRes.data;
  if (!dsRes.error && dsRes.data) datasources.value = dsRes.data.rows || [];
  if (!consumerRes.error && consumerRes.data) activeConsumers.value = consumerRes.data;
}

async function loadServices(selectId?: CommonType.IdType | null) {
  listLoading.value = true;
  try {
    const { data, error } = await fetchGetApiServiceList({
      keyword: filterKeyword.value || undefined,
      publishStatus: filterStatus.value || undefined,
      pageNum: 1,
      pageSize: 100
    });
    if (!error && data) {
      services.value = data.rows || [];
      totalServices.value = data.total || 0;
      const targetId = selectId ?? activeServiceId.value;
      const found = targetId ? services.value.find(s => String(s.serviceId) === String(targetId)) : null;
      if (found) {
        selectService(found);
      } else if (services.value.length > 0 && !isNewDraft.value) {
        selectService(services.value[0]);
      }
    }
  } finally {
    listLoading.value = false;
  }
}

function selectService(svc: Api.DataService.ApiService) {
  activeServiceId.value = svc.serviceId ?? null;
  form.value = { ...svc };
  tryRunResult.value = null;
  openApiJson.value = '';
  versions.value = [];
  if (activeTab.value === 'openapi') loadOpenApi();
  if (activeTab.value === 'versions') loadVersions();
}

function handleNewBlank() {
  activeServiceId.value = null;
  form.value = createBlankService();
  activeTab.value = 'design';
  tryRunResult.value = null;
}

async function openCatalogPicker() {
  catalogModalVisible.value = true;
  await loadCatalogResources();
}

async function loadCatalogResources() {
  catalogLoading.value = true;
  try {
    const { data, error } = await fetchGetCatalogWorkbenchList({
      keyword: catalogKeyword.value || undefined,
      pageNum: 1,
      pageSize: 30
    });
    if (!error && data) {
      catalogList.value = data.rows || [];
    }
  } finally {
    catalogLoading.value = false;
  }
}

async function handleGenerateFromCatalog(resourceId: CommonType.IdType) {
  const { data, error } = await fetchDraftServiceFromCatalog(resourceId);
  if (!error && data) {
    activeServiceId.value = null;
    form.value = { ...data };
    activeTab.value = 'design';
    catalogModalVisible.value = false;
    message.success('已依据数据资源目录自动生成参数化服务草稿，请核对后保存发布');
  }
}

async function handleSave() {
  if (!form.value.serviceName?.trim()) {
    message.warning('请输入数据服务名称');
    return;
  }
  saving.value = true;
  try {
    const { data, error } = await fetchSaveApiService(form.value);
    if (!error && data) {
      message.success('数据服务配置已保存');
      await loadServices(data.serviceId);
    }
  } finally {
    saving.value = false;
  }
}

function openPublishModal() {
  if (!form.value.serviceId) {
    message.warning('请先保存草稿后再执行发布');
    return;
  }
  if (isUnboundSqlService.value && !form.value.declaredSensitivityLevel) {
    message.warning('未绑定目录资源或物理表的 SQL 直写服务，发布前必须声明资源敏感级别（01~06）');
    return;
  }
  publishNote.value = `发布版本 v${(form.value.publishedVersion || 0) + 1}`;
  publishModalVisible.value = true;
}

async function confirmPublish() {
  if (!form.value.serviceId) return;
  publishing.value = true;
  try {
    const { data, error } = await fetchPublishApiService(form.value.serviceId, publishNote.value);
    if (!error && data) {
      publishModalVisible.value = false;
      message.success(`服务已热发布上线（当前版本 v${data.publishedVersion}），并已同步目录关联`);
      await loadServices(data.serviceId);
    }
  } finally {
    publishing.value = false;
  }
}

async function handleOffline() {
  if (!form.value.serviceId) return;
  const { data, error } = await fetchOfflineApiService(form.value.serviceId);
  if (!error && data) {
    message.success('服务已下线，外部网关路由已停用');
    await loadServices(data.serviceId);
  }
}

async function handleRevoke() {
  if (!form.value.serviceId) return;
  const { data, error } = await fetchRevokeApiService(form.value.serviceId);
  if (!error && data) {
    message.success('服务已注销');
    await loadServices(data.serviceId);
  }
}

async function handleDelete() {
  if (!form.value.serviceId) return;
  const { error } = await fetchDeleteApiService(form.value.serviceId);
  if (!error) {
    message.success('数据服务已删除');
    activeServiceId.value = null;
    form.value = createBlankService();
    await loadServices();
  }
}

async function handleTryRun() {
  if (!form.value.serviceId) {
    message.warning('请先保存服务后再执行在线试跑');
    return;
  }
  let parsedParams: Record<string, any> = {};
  try {
    parsedParams = tryRunForm.paramsText.trim() ? JSON.parse(tryRunForm.paramsText) : {};
  } catch {
    message.error('试跑参数不是合法的 JSON 对象');
    return;
  }
  tryRunning.value = true;
  try {
    const { data, error } = await fetchTryRunApiService(form.value.serviceId, {
      appId: tryRunForm.appId,
      deptCode: tryRunForm.deptCode,
      maxSensitivityLevel: tryRunForm.maxSensitivityLevel,
      pageNum: tryRunForm.pageNum,
      pageSize: tryRunForm.pageSize,
      params: parsedParams
    });
    if (!error && data) {
      tryRunResult.value = data;
      if (data.httpStatus === 200) {
        message.success(`试跑完成：返回 ${data.returnedRows} 行，耗时 ${data.totalMs} ms`);
      } else {
        message.warning(`安全管线返回 ${data.statusCode}：${data.message}`);
      }
    }
  } finally {
    tryRunning.value = false;
  }
}

async function loadOpenApi() {
  if (!form.value.serviceId) return;
  openApiLoading.value = true;
  try {
    const { data, error } = await fetchExportServiceOpenApi(form.value.serviceId);
    if (!error && data) {
      openApiJson.value = JSON.stringify(data, null, 2);
    }
  } finally {
    openApiLoading.value = false;
  }
}

async function loadVersions() {
  if (!form.value.serviceId) return;
  versionsLoading.value = true;
  try {
    const { data, error } = await fetchGetApiServiceVersions(form.value.serviceId);
    if (!error && data) {
      versions.value = data;
    }
  } finally {
    versionsLoading.value = false;
  }
}

async function handleRollback(versionNo: number) {
  if (!form.value.serviceId) return;
  const { data, error } = await fetchRollbackApiServiceVersion(form.value.serviceId, versionNo);
  if (!error && data) {
    message.success(`已回滚至 v${versionNo} 并发布为新版本 v${data.publishedVersion}`);
    await loadServices(data.serviceId);
    await loadVersions();
  }
}

function handleTabChange(val: 'design' | 'tryrun' | 'openapi' | 'versions') {
  activeTab.value = val;
  if (val === 'openapi' && form.value.serviceId) loadOpenApi();
  if (val === 'versions' && form.value.serviceId) loadVersions();
}

function copyText(text: string, label: string) {
  if (!text) return;
  navigator.clipboard?.writeText(text);
  message.success(`${label}已复制到剪贴板`);
}

async function loadSubjectProfile() {
  const { data, error } = await fetchGetServiceSubjectProfile();
  if (!error && data) {
    subjectProfile.value = data;
    if (!data.superAdmin) {
      tryRunForm.maxSensitivityLevel = data.maxGaSensitivityLevel || '05';
      if (data.deptCode) {
        tryRunForm.deptCode = data.deptCode;
      }
    }
  }
}

onMounted(async () => {
  await Promise.all([loadMetaOptions(), loadSubjectProfile()]);
  await loadServices();
});
</script>

<template>
  <div class="flex min-h-full flex-col gap-12px bg-[#f5f5f7] p-16px lg:h-full dark:bg-[#141416]">
    <!-- 顶部克制毛玻璃工具栏（Apple HIG） -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rounded-14px border border-black/[0.06] bg-white/85 px-18px py-12px backdrop-blur-md dark:border-white/[0.08] dark:bg-[#1c1c1e]/85"
    >
      <div class="flex items-center gap-12px">
        <div>
          <div class="text-17px font-600 tracking-[-0.01em] text-[#1d1d1f] dark:text-[#f5f5f7]">服务开发与发布</div>
          <div class="text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
            参数化动态 SQL 编排 · 热发布版本快照 · 10 阶段安全执行管线在线调试
          </div>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-8px">
        <span
          v-if="subjectProfile"
          class="inline-flex items-center gap-6px rounded-full border px-10px py-3px text-12px font-500"
          :class="
            subjectProfile.vendorRestricted
              ? 'border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
              : 'border-emerald-300/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
          "
        >
          <span
            class="h-6px w-6px rounded-full"
            :class="subjectProfile.vendorRestricted ? 'bg-amber-500' : 'bg-emerald-500'"
          />
          {{ formatSubjectGuardText(subjectProfile) }}
        </span>
        <NButton size="small" secondary @click="openCatalogPicker">从数据资源目录生成</NButton>
        <NButton size="small" type="primary" @click="handleNewBlank">新建数据服务</NButton>
      </div>
    </div>

    <!-- 主从双栏工作台（macOS Master-Detail） -->
    <div class="grid grid-cols-1 gap-12px lg:min-h-0 lg:flex-1 lg:grid-cols-12">
      <!-- 左侧服务目录树与筛选列表 -->
      <div
        class="flex min-h-0 flex-col overflow-hidden rounded-14px border border-black/[0.06] bg-white p-14px lg:col-span-4 xl:col-span-3 dark:border-white/[0.08] dark:bg-[#1c1c1e]"
      >
        <div class="mb-10px flex flex-col gap-8px">
          <NInput
            v-model:value="filterKeyword"
            size="small"
            clearable
            placeholder="搜索服务名 / 标识符 / 路由..."
            @keyup.enter="loadServices()"
            @clear="loadServices()"
          />
          <div class="flex items-center justify-between gap-6px">
            <div class="flex flex-wrap gap-4px">
              <NButton
                v-for="st in [
                  { label: '全部', val: '' },
                  { label: '已发布', val: 'PUBLISHED' },
                  { label: '草稿', val: 'DRAFT' },
                  { label: '已下线', val: 'OFFLINE' }
                ]"
                :key="st.val"
                size="tiny"
                :type="filterStatus === st.val ? 'primary' : 'default'"
                :quaternary="filterStatus !== st.val"
                @click="
                  filterStatus = st.val;
                  loadServices();
                "
              >
                {{ st.label }}
              </NButton>
            </div>
            <span class="text-12px tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">共 {{ totalServices }} 项</span>
          </div>
        </div>

        <NSpin :show="listLoading" class="min-h-0 flex-1">
          <div
            v-if="services.length"
            class="flex max-h-280px flex-col gap-6px overflow-y-auto pr-2px lg:max-h-[calc(100vh-270px)]"
          >
            <div
              v-for="item in services"
              :key="String(item.serviceId)"
              class="cursor-pointer rounded-10px border px-12px py-10px transition-colors"
              :class="
                String(activeServiceId) === String(item.serviceId)
                  ? 'border-[#0071e3]/40 bg-[#0071e3]/[0.06] dark:border-[#0a84ff]/50 dark:bg-[#0a84ff]/[0.12]'
                  : 'border-transparent bg-[#f5f5f7]/70 hover:bg-[#f5f5f7] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]'
              "
              @click="selectService(item)"
            >
              <div class="flex items-center justify-between gap-6px">
                <div class="truncate text-13.5px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {{ item.serviceName }}
                </div>
                <NTag size="tiny" :bordered="false" :type="statusMeta(item.publishStatus).type">
                  <span class="inline-flex items-center gap-4px">
                    <span class="h-6px w-6px rounded-full" :class="statusMeta(item.publishStatus).dot" />
                    {{ statusMeta(item.publishStatus).label }}
                  </span>
                </NTag>
              </div>
              <div class="mt-4px flex items-center gap-6px font-mono text-11.5px text-[#6e6e73] dark:text-[#a1a1a6]">
                <span class="rounded bg-black/[0.06] px-5px py-1px font-600 dark:bg-white/[0.08]">
                  {{ item.httpMethod }}
                </span>
                <span class="truncate">/open/ds{{ item.apiPath }}</span>
              </div>
              <div class="mt-4px flex items-center justify-between text-11px text-[#6e6e73] dark:text-[#a1a1a6]">
                <span class="truncate font-mono">{{ item.serviceBsf }}</span>
                <span v-if="item.publishedVersion" class="tabular-nums">v{{ item.publishedVersion }}</span>
              </div>
            </div>
          </div>
          <NEmpty v-else class="py-48px" description="暂无数据服务，可点击上方从目录一键生成或新建" />
        </NSpin>
      </div>

      <!-- 右侧服务编排与在线调试主画布 -->
      <div
        class="flex min-h-0 flex-col overflow-hidden rounded-14px border border-black/[0.06] bg-white p-16px lg:col-span-8 xl:col-span-9 dark:border-white/[0.08] dark:bg-[#1c1c1e]"
      >
        <!-- 服务标题与主操作区 -->
        <div
          class="mb-12px flex flex-wrap items-center justify-between gap-10px border-b border-black/[0.06] pb-12px dark:border-white/[0.08]"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-8px">
              <span class="truncate text-16px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ form.serviceName || '新建数据服务草稿' }}
              </span>
              <NTag size="small" :bordered="false" :type="statusMeta(form.publishStatus).type">
                {{ statusMeta(form.publishStatus).label }}
              </NTag>
              <NTag v-if="form.publishedVersion" size="small" :bordered="false" type="info">
                v{{ form.publishedVersion }}
              </NTag>
            </div>
            <div
              v-if="form.serviceBsf"
              class="mt-3px flex flex-wrap items-center gap-12px text-12px text-[#6e6e73] dark:text-[#a1a1a6]"
            >
              <span class="font-mono">服务标识：{{ form.serviceBsf }}</span>
              <span v-if="form.resourceBsf" class="font-mono">绑定目录：{{ form.resourceBsf }}</span>
              <span class="font-mono">网关入口：{{ form.httpMethod }} /open/ds{{ form.apiPath }}</span>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-8px">
            <NButton size="small" :loading="saving" type="primary" secondary @click="handleSave">保存配置</NButton>
            <NButton
              v-if="form.serviceId && form.publishStatus !== 'REVOKED'"
              size="small"
              type="primary"
              @click="openPublishModal"
            >
              热发布上线
            </NButton>
            <NButton
              v-if="form.publishStatus === 'PUBLISHED'"
              size="small"
              type="warning"
              secondary
              @click="handleOffline"
            >
              下线服务
            </NButton>
            <NPopconfirm v-if="form.serviceId && form.publishStatus !== 'PUBLISHED'" @positive-click="handleDelete">
              <template #trigger>
                <NButton size="small" type="error" quaternary>删除</NButton>
              </template>
              确认永久删除该数据服务草稿？
            </NPopconfirm>
            <NPopconfirm v-if="form.serviceId && form.publishStatus === 'PUBLISHED'" @positive-click="handleRevoke">
              <template #trigger>
                <NButton size="small" type="error" quaternary>注销</NButton>
              </template>
              注销后该服务标识符将永久不可重新发布，是否继续？
            </NPopconfirm>
          </div>
        </div>

        <NTabs :value="activeTab" type="segment" size="small" @update:value="handleTabChange">
          <!-- Tab 1: SQL 与契约编排 -->
          <NTabPane name="design" tab="SQL 与契约编排">
            <div class="mt-12px pr-4px lg:max-h-[calc(100vh-310px)] lg:overflow-y-auto">
              <NForm :model="form" label-placement="top" size="small">
                <NGrid :cols="24" :x-gap="14">
                  <NGi :span="10">
                    <NFormItem label="服务名称" required>
                      <NInput v-model:value="form.serviceName" placeholder="例如：实有人口基础核验查询服务" />
                    </NFormItem>
                  </NGi>
                  <NGi :span="6">
                    <NFormItem label="服务类型">
                      <NSelect v-model:value="form.serviceTypeCode" :options="serviceTypeOptions" />
                    </NFormItem>
                  </NGi>
                  <NGi :span="8">
                    <NFormItem label="目标数据源" required>
                      <NSelect v-model:value="form.dsId" filterable :options="dsOptions" placeholder="选择底层数据源" />
                    </NFormItem>
                  </NGi>

                  <NGi :span="4">
                    <NFormItem label="请求方式">
                      <NSelect v-model:value="form.httpMethod" :options="methodOptions" />
                    </NFormItem>
                  </NGi>
                  <NGi :span="10">
                    <NFormItem label="开放网关路由路径（自动挂载 /open/ds 前缀）" required>
                      <NInput v-model:value="form.apiPath" class="font-mono" placeholder="/v1/person/query" />
                    </NFormItem>
                  </NGi>
                  <NGi :span="5">
                    <NFormItem label="协议兼容模式">
                      <NSelect v-model:value="form.protocolMode" :options="protocolModeOptions" />
                    </NFormItem>
                  </NGi>
                  <NGi :span="5">
                    <NFormItem label="业务分组">
                      <NInput v-model:value="form.serviceGroup" placeholder="如 治安管理" />
                    </NFormItem>
                  </NGi>
                  <NGi :span="12">
                    <NFormItem
                      label="声明敏感级别（未绑定目录/物理表的 SQL 直写服务发布必填）"
                      :required="isUnboundSqlService"
                    >
                      <NSelect
                        v-model:value="form.declaredSensitivityLevel"
                        clearable
                        :options="sensitivityOptions"
                        placeholder="已绑定目录物理表可留空自动继承，SQL 直写须显式声明 01~06"
                      />
                    </NFormItem>
                  </NGi>
                  <NGi :span="6">
                    <NFormItem label="写操作事务原子性">
                      <NSwitch :value="form.txEnabled === '1'" @update:value="v => (form.txEnabled = v ? '1' : '0')">
                        <template #checked>开启事务</template>
                        <template #unchecked>单句提交</template>
                      </NSwitch>
                    </NFormItem>
                  </NGi>
                  <NGi :span="6">
                    <NFormItem label="结果 Redis 缓存 TTL（秒，0 禁用）">
                      <NInputNumber v-model:value="form.cacheTtlSec" :min="0" :max="3600" class="w-full" />
                    </NFormItem>
                  </NGi>
                </NGrid>

                <NFormItem
                  label="参数化动态 SQL 模板（仅支持 #{} 预编译与 <if>/<where>/<foreach>，严禁 ${} 拼接）"
                  required
                >
                  <div class="w-full overflow-hidden rounded-8px border border-black/10 dark:border-white/12">
                    <SqlCodeEditor
                      :model-value="form.sqlTemplate || ''"
                      :dialect="selectedDsDialect"
                      min-height="200px"
                      max-height="360px"
                      placeholder="SELECT id, name FROM ..."
                      @update:model-value="val => (form.sqlTemplate = val)"
                    />
                  </div>
                </NFormItem>

                <NCollapse arrow-placement="left">
                  <NCollapseItem title="高级契约、流控与排序白名单配置（渐进披露）" name="advanced">
                    <NGrid :cols="24" :x-gap="14">
                      <NGi :span="8">
                        <NFormItem label="遵循服务规约">
                          <NSelect v-model:value="form.specId" clearable :options="specOptions" />
                        </NFormItem>
                      </NGi>
                      <NGi :span="5">
                        <NFormItem label="单次返回上限">
                          <NInputNumber v-model:value="form.maxReturnRows" :min="1" :max="10000" class="w-full" />
                        </NFormItem>
                      </NGi>
                      <NGi :span="5">
                        <NFormItem label="默认 QPS">
                          <NInputNumber v-model:value="form.defaultQps" :min="1" :max="5000" class="w-full" />
                        </NFormItem>
                      </NGi>
                      <NGi :span="6">
                        <NFormItem label="允许智能体工具暴露">
                          <NSwitch
                            :value="form.mcpEnabled === '1'"
                            @update:value="v => (form.mcpEnabled = v ? '1' : '0')"
                          />
                        </NFormItem>
                      </NGi>

                      <NGi :span="12">
                        <NFormItem label="入参契约 Schema（JSON 数组，驱动必填校验与 OpenAPI）">
                          <NInput
                            v-model:value="form.reqSchemaJson"
                            type="textarea"
                            :rows="4"
                            class="font-mono text-12px"
                          />
                        </NFormItem>
                      </NGi>
                      <NGi :span="12">
                        <NFormItem label="出参字段与分类标签 Schema（JSON 数组）">
                          <NInput
                            v-model:value="form.respSchemaJson"
                            type="textarea"
                            :rows="4"
                            class="font-mono text-12px"
                          />
                        </NFormItem>
                      </NGi>
                      <NGi :span="12">
                        <NFormItem label="允许排序列名白名单（JSON 数组，防 ORDER BY 注入）">
                          <NInput
                            v-model:value="form.sortWhitelistJson"
                            class="font-mono text-12px"
                            placeholder='["create_time","id"]'
                          />
                        </NFormItem>
                      </NGi>
                      <NGi :span="12">
                        <NFormItem label="服务业务描述">
                          <NInput v-model:value="form.serviceDesc" placeholder="描述该服务的业务用途与使用边界" />
                        </NFormItem>
                      </NGi>
                    </NGrid>
                  </NCollapseItem>
                </NCollapse>
              </NForm>
            </div>
          </NTabPane>

          <!-- Tab 2: 在线试跑与安全裁决追踪（标志性交互元素） -->
          <NTabPane name="tryrun" tab="在线试跑与安全追踪">
            <div class="mt-12px flex flex-col gap-12px pr-4px lg:max-h-[calc(100vh-310px)] lg:overflow-y-auto">
              <NAlert v-if="isTryRunBlockedByStatus" type="warning" :bordered="false">
                当前服务状态为「{{
                  statusMeta(form.publishStatus).label
                }}」，依据安全治理规范，仅草稿（DRAFT）或已发布（PUBLISHED）服务允许执行在线试跑。
              </NAlert>
              <div class="rounded-12px bg-[#f5f5f7] p-12px dark:bg-white/[0.04]">
                <div class="grid grid-cols-1 gap-10px sm:grid-cols-2 xl:grid-cols-12">
                  <div class="xl:col-span-3">
                    <div class="mb-4px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">模拟消费应用（可选）</div>
                    <NSelect
                      v-model:value="tryRunForm.appId"
                      size="small"
                      clearable
                      filterable
                      :options="consumerOptions"
                      placeholder="不选则按控制台管理员基线"
                    />
                  </div>
                  <div class="xl:col-span-3">
                    <div class="mb-4px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">模拟许可敏感级上限</div>
                    <NSelect
                      v-model:value="tryRunForm.maxSensitivityLevel"
                      size="small"
                      :options="tryRunSensitivityOptions"
                    />
                  </div>
                  <div class="xl:col-span-2">
                    <div class="mb-4px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">模拟警员单位代码</div>
                    <NInput v-model:value="tryRunForm.deptCode" size="small" class="font-mono" />
                  </div>
                  <div class="xl:col-span-2">
                    <div class="mb-4px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">每页条数</div>
                    <NInputNumber v-model:value="tryRunForm.pageSize" size="small" :min="1" :max="100" class="w-full" />
                  </div>
                  <div class="flex items-end sm:col-span-2 xl:col-span-2">
                    <NButton
                      size="small"
                      type="primary"
                      block
                      :disabled="isTryRunBlockedByStatus"
                      :loading="tryRunning"
                      @click="handleTryRun"
                    >
                      执行安全试跑
                    </NButton>
                  </div>
                  <div class="sm:col-span-2 xl:col-span-12">
                    <div class="mb-4px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">请求入参 JSON</div>
                    <NInput
                      v-model:value="tryRunForm.paramsText"
                      type="textarea"
                      :rows="2"
                      size="small"
                      class="font-mono text-12px"
                      placeholder='{"userName":"admin"}'
                    />
                  </div>
                </div>
              </div>

              <!-- 签名级交互组件：10 阶段安全裁决追踪胶囊条 -->
              <template v-if="tryRunResult">
                <div
                  class="flex flex-wrap items-center gap-8px rounded-12px border border-black/[0.06] bg-white px-14px py-10px dark:border-white/[0.08] dark:bg-white/[0.03]"
                >
                  <NTag
                    size="small"
                    :bordered="false"
                    :type="
                      tryRunResult.httpStatus === 200 ? (tryRunResult.partialAuth ? 'warning' : 'success') : 'error'
                    "
                  >
                    状态码 {{ tryRunResult.statusCode }} · {{ tryRunResult.message }}
                  </NTag>
                  <NTag size="small" :bordered="false" class="tabular-nums">
                    总耗时 {{ tryRunResult.totalMs }} ms（库 {{ tryRunResult.dbMs }} ms）
                  </NTag>
                  <NTag size="small" :bordered="false" type="info" class="tabular-nums">
                    返回 {{ tryRunResult.returnedRows }} 行
                  </NTag>
                  <NTag
                    v-if="tryRunResult.filteredRows > 0"
                    size="small"
                    :bordered="false"
                    type="warning"
                    class="tabular-nums"
                  >
                    行级敏感隐藏 {{ tryRunResult.filteredRows }} 行
                  </NTag>
                  <NTag v-if="tryRunResult.prunedColumns?.length" size="small" :bordered="false" type="error">
                    裁剪列 {{ tryRunResult.prunedColumns.length }} 个：{{ tryRunResult.prunedColumns.join(', ') }}
                  </NTag>
                  <NTag v-if="tryRunResult.maskedColumns?.length" size="small" :bordered="false" type="warning">
                    动态脱敏 {{ tryRunResult.maskedColumns.length }} 列：{{ tryRunResult.maskedColumns.join(', ') }}
                  </NTag>
                </div>

                <!-- 策略追踪明细 -->
                <div v-if="tryRunResult.decision?.traceSteps?.length" class="flex flex-wrap gap-6px">
                  <NTooltip v-for="(step, idx) in tryRunResult.decision.traceSteps" :key="idx" trigger="hover">
                    <template #trigger>
                      <NTag size="small" round :bordered="false" :type="outcomeTagType(step.outcome)">
                        {{ step.stage }} · {{ step.outcome }}
                      </NTag>
                    </template>
                    {{ step.summary }}
                  </NTooltip>
                </div>

                <NDataTable
                  v-if="tryRunResult.httpStatus === 200"
                  size="small"
                  :bordered="false"
                  :single-line="false"
                  :max-height="280"
                  :columns="tryRunTableColumns"
                  :data="tryRunResult.rows || []"
                />

                <div v-if="tryRunResult.compiledSqlPreview" class="rounded-10px bg-[#141416] px-12px py-10px">
                  <div class="mb-4px text-11px text-[#a1a1a6]">实际预编译下推 SQL（含行过滤与方言分页）</div>
                  <pre class="m-0 overflow-x-auto font-mono text-11.5px text-emerald-300">{{
                    tryRunResult.compiledSqlPreview
                  }}</pre>
                </div>
              </template>
              <NEmpty
                v-else
                class="py-36px"
                description="点击「执行安全试跑」实时观测查询结果、动态脱敏与策略裁决轨迹"
              />
            </div>
          </NTabPane>

          <!-- Tab 3: OpenAPI 3.0.3 契约预览 -->
          <NTabPane name="openapi" tab="OpenAPI 3.0 契约">
            <div class="mt-12px flex flex-col gap-10px">
              <div class="flex items-center justify-between">
                <span class="text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
                  遵循 OpenAPI 3.0.3 标准，自动附带服务资源标识符与双轨认证方案声明
                </span>
                <div class="flex gap-8px">
                  <NButton size="tiny" secondary @click="loadOpenApi">刷新生成</NButton>
                  <NButton size="tiny" type="primary" secondary @click="copyText(openApiJson, 'OpenAPI 3.0 契约')">
                    复制 JSON
                  </NButton>
                </div>
              </div>
              <NSpin :show="openApiLoading">
                <pre
                  v-if="openApiJson"
                  class="m-0 max-h-[calc(100vh-370px)] overflow-auto rounded-12px bg-[#141416] p-14px font-mono text-12px text-[#e5e5ea]"
                  >{{ openApiJson }}</pre
                >
                <NEmpty v-else class="py-48px" description="请先保存服务后再查看 OpenAPI 契约" />
              </NSpin>
            </div>
          </NTabPane>

          <!-- Tab 4: 不可变版本快照 -->
          <NTabPane name="versions" tab="版本历史">
            <div class="mt-12px">
              <NSpin :show="versionsLoading">
                <div v-if="versions.length" class="flex max-h-[calc(100vh-340px)] flex-col gap-8px overflow-y-auto">
                  <div
                    v-for="ver in versions"
                    :key="String(ver.versionId)"
                    class="flex items-center justify-between rounded-10px border border-black/[0.06] px-14px py-10px dark:border-white/[0.08]"
                  >
                    <div>
                      <div class="flex items-center gap-8px">
                        <NTag size="small" :bordered="false" type="info">v{{ ver.versionNo }}</NTag>
                        <span class="text-13px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {{ ver.changeNote || '常规版本发布' }}
                        </span>
                      </div>
                      <div class="mt-3px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
                        发布人：{{ ver.publishedByName || 'admin' }} · 时间：{{ ver.publishedTime }}
                      </div>
                    </div>
                    <NPopconfirm @positive-click="handleRollback(ver.versionNo)">
                      <template #trigger>
                        <NButton size="tiny" secondary>回滚此版本</NButton>
                      </template>
                      确认将服务配置回滚至 v{{ ver.versionNo }} 并生成新版本发布？
                    </NPopconfirm>
                  </div>
                </div>
                <NEmpty v-else class="py-48px" description="该服务尚未发布过正式版本" />
              </NSpin>
            </div>
          </NTabPane>
        </NTabs>
      </div>
    </div>

    <!-- 热发布确认弹窗 -->
    <NModal v-model:show="publishModalVisible" preset="dialog" title="热发布数据服务" :mask-closable="false">
      <div class="flex flex-col gap-10px py-8px">
        <NAlert type="info" :bordered="false">
          发布后将立即生成不可变版本快照、激活开放网关路由，并自动同步投影至数据资源目录服务关联台账。
        </NAlert>
        <NInput v-model:value="publishNote" type="textarea" :rows="3" placeholder="请输入本次发布变更说明" />
      </div>
      <template #action>
        <NButton size="small" @click="publishModalVisible = false">取消</NButton>
        <NButton size="small" type="primary" :loading="publishing" @click="confirmPublish">确认发布</NButton>
      </template>
    </NModal>

    <!-- 从数据资源目录一键生成服务弹窗 -->
    <NModal
      v-model:show="catalogModalVisible"
      preset="card"
      title="从数据资源目录一键生成服务"
      class="w-760px max-w-[92vw]"
    >
      <div class="mb-12px flex gap-8px">
        <NInput
          v-model:value="catalogKeyword"
          size="small"
          clearable
          placeholder="搜索目录名称、标识符或物理表名..."
          @keyup.enter="loadCatalogResources"
        />
        <NButton size="small" type="primary" secondary @click="loadCatalogResources">查询</NButton>
      </div>
      <NSpin :show="catalogLoading">
        <div v-if="catalogList.length" class="flex max-h-380px flex-col gap-8px overflow-y-auto">
          <div
            v-for="cat in catalogList"
            :key="String(cat.resourceId)"
            class="flex items-center justify-between gap-12px rounded-10px border border-black/[0.06] px-14px py-10px dark:border-white/[0.08]"
          >
            <div class="min-w-0">
              <div class="truncate text-13.5px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">
                {{ cat.resourceName }}
              </div>
              <div class="mt-2px font-mono text-11.5px text-[#6e6e73] dark:text-[#a1a1a6]">
                {{ cat.resourceBsf }} · {{ cat.ownerOrgName || '未分配单位' }}
              </div>
            </div>
            <NButton size="small" type="primary" secondary @click="handleGenerateFromCatalog(cat.resourceId)">
              生成草稿
            </NButton>
          </div>
        </div>
        <NEmpty v-else class="py-36px" description="未查询到已编目的数据资源目录" />
      </NSpin>
    </NModal>
  </div>
</template>
