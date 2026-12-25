<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import {
  NAlert,
  NButton,
  NCheckboxGroup,
  NCheckbox,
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
  NSpace,
  NTabPane,
  NTabs,
  NTag,
  useMessage
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteAppFunction,
  fetchGetActiveConsumerOptions,
  fetchGetAppFunctions,
  fetchGetConsumerList,
  fetchGetGrantCompensations,
  fetchGetGrantList,
  fetchGetPublishedServiceOptions,
  fetchRetryGrantCompensation,
  fetchRevokeGrant,
  fetchRotateConsumerSecret,
  fetchSaveAppFunction,
  fetchSaveConsumerCredential,
  fetchSaveGrant,
  fetchUpdateConsumerStatus
} from '@/service/api/data-service';
import { fetchGetApplicationOptions } from '@/service/api/metadata/application';

defineOptions({ name: 'ServiceConsumer' });

const message = useMessage();

const activeTab = ref<'credentials' | 'grants' | 'functions'>('credentials');

// ==================== 基础下拉选项 ====================
const metaApps = ref<Api.Metadata.Application[]>([]);
const activeConsumers = ref<Api.DataService.AppCredential[]>([]);
const publishedServices = ref<Api.DataService.ApiService[]>([]);

const appOptions = computed(() =>
  metaApps.value.map(a => ({
    label: `${a.appName} (${a.appCode || a.appId})`,
    value: a.appId as CommonType.IdType
  }))
);

const consumerAppOptions = computed(() =>
  activeConsumers.value.map(c => ({
    label: `${c.appName} (${c.appCode})`,
    value: c.appId as CommonType.IdType
  }))
);

const serviceOptions = computed(() =>
  publishedServices.value.map(s => ({
    label: `${s.serviceName} (${s.httpMethod} /open/ds${s.apiPath})`,
    value: s.serviceId as CommonType.IdType
  }))
);

const sensitivityOptions = [
  { label: '01 绝密核心级', value: '01' },
  { label: '02 高敏重要级', value: '02' },
  { label: '03 受控敏感级', value: '03' },
  { label: '04 内部受限级', value: '04' },
  { label: '05 内部一般级', value: '05' },
  { label: '06 公开共享级', value: '06' }
];

const acquireModeOptions = [
  { label: '侦控渠道 (01)', value: '01' },
  { label: '管控渠道 (02)', value: '02' },
  { label: '管理渠道 (03)', value: '03' },
  { label: '公开渠道 (04)', value: '04' }
];

const usageSceneOptions = [
  { label: '移动警务 (01)', value: '01' },
  { label: '云桌面 (02)', value: '02' },
  { label: '接入网 (03)', value: '03' },
  { label: '核心网 (04)', value: '04' }
];

const privacyOptions = [
  { label: '公民身份信息 (01)', value: '01' },
  { label: '对象定位轨迹 (02)', value: '02' },
  { label: '个人高隐私 (03)', value: '03' },
  { label: '侦查手段泄露 (04)', value: '04' },
  { label: '敏感内容信息 (05)', value: '05' },
  { label: '国家秘密 (06)', value: '06' }
];

// ==================== Tab 1: 应用凭证 ====================
const credLoading = ref(false);
const credKeyword = ref('');
const credentials = ref<Api.DataService.AppCredential[]>([]);

const credModalVisible = ref(false);
const credSaving = ref(false);
const credForm = ref<Api.DataService.AppCredential>({
  appId: null,
  signAlg: 'SM3_HMAC',
  authModes: 'OAUTH2,SIGN',
  ipWhitelist: '127.0.0.1',
  tokenTtlSec: 7200,
  maxQps: 100,
  dailyQuota: 100000,
  maxSensitivityLevel: '05',
  allowedAcquireModes: '03,04',
  deployZone: '公安信息网',
  securityOwnerName: '',
  securityOwnerPolice: '',
  credStatus: 'ACTIVE'
});
const credAuthModesList = ref<string[]>(['OAUTH2', 'SIGN']);
const credAcquireList = ref<string[]>(['03', '04']);

// 一次性密钥交付弹窗
const secretModalVisible = ref(false);
const deliveredSecret = ref<{ appName: string; appKey: string; appSecret: string } | null>(null);

// ==================== Tab 2: 服务调用授权 ====================
const grantLoading = ref(false);
const grantAppFilter = ref<CommonType.IdType | null>(null);
const grants = ref<Api.DataService.AppServiceGrant[]>([]);
const pendingCompensations = ref<Api.DataService.GrantCompensation[]>([]);
const retryModalVisible = ref(false);
const retrySubmitting = ref(false);
const activeComp = ref<Api.DataService.GrantCompensation | null>(null);
const retryForm = ref<{ consumerAppId: CommonType.IdType | null; targetServiceId: CommonType.IdType | null }>({
  consumerAppId: null,
  targetServiceId: null
});

const grantModalVisible = ref(false);
const grantSaving = ref(false);
const grantForm = ref<Api.DataService.AppServiceGrant>({
  appId: null,
  serviceId: null,
  grantedColumnsJson: '[]',
  allowedQueryColumnsJson: '[]',
  derivationExemptCodes: '',
  maskRequirement: '',
  customQps: null,
  customDailyQuota: null,
  grantStatus: 'ACTIVE'
});

// ==================== Tab 3: 应用功能权限树 ====================
const funcLoading = ref(false);
const funcAppId = ref<CommonType.IdType | null>(null);
const functions = ref<Api.DataService.AppFunction[]>([]);

const funcModalVisible = ref(false);
const funcSaving = ref(false);
const funcForm = ref<Api.DataService.AppFunction>({
  appId: '',
  funcCode: '',
  funcName: '',
  funcDesc: '',
  parentFuncCode: '',
  usageSceneCodes: '03',
  privacyCategories: '',
  resourceStatus: '1'
});
const funcSceneList = ref<string[]>(['03']);
const funcPrivacyList = ref<string[]>([]);

function splitCsv(val?: string) {
  return (val || '')
    .split(/[,，\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function copyText(text: string, label: string) {
  navigator.clipboard?.writeText(text);
  message.success(`${label}已复制到剪贴板`);
}

async function loadMeta() {
  const [appRes, consRes, svcRes] = await Promise.all([
    fetchGetApplicationOptions(),
    fetchGetActiveConsumerOptions(),
    fetchGetPublishedServiceOptions()
  ]);
  if (!appRes.error && appRes.data) metaApps.value = appRes.data;
  if (!consRes.error && consRes.data) activeConsumers.value = consRes.data;
  if (!svcRes.error && svcRes.data) publishedServices.value = svcRes.data;
}

async function loadCredentials() {
  credLoading.value = true;
  try {
    const { data, error } = await fetchGetConsumerList({
      keyword: credKeyword.value || undefined,
      pageNum: 1,
      pageSize: 100
    });
    if (!error && data) credentials.value = data.rows || [];
  } finally {
    credLoading.value = false;
  }
}

function openCreateCredential() {
  credForm.value = {
    appId: null,
    signAlg: 'SM3_HMAC',
    authModes: 'OAUTH2,SIGN',
    ipWhitelist: '127.0.0.1',
    tokenTtlSec: 7200,
    maxQps: 100,
    dailyQuota: 100000,
    maxSensitivityLevel: '05',
    allowedAcquireModes: '03,04',
    deployZone: '公安信息网',
    securityOwnerName: '',
    securityOwnerPolice: '',
    credStatus: 'ACTIVE'
  };
  credAuthModesList.value = ['OAUTH2', 'SIGN'];
  credAcquireList.value = ['03', '04'];
  credModalVisible.value = true;
}

function openEditCredential(row: Api.DataService.AppCredential) {
  credForm.value = { ...row };
  credAuthModesList.value = splitCsv(row.authModes);
  credAcquireList.value = splitCsv(row.allowedAcquireModes);
  credModalVisible.value = true;
}

async function handleSaveCredential() {
  if (!credForm.value.appId) {
    message.warning('请选择关联的消费应用');
    return;
  }
  credSaving.value = true;
  try {
    credForm.value.authModes = credAuthModesList.value.join(',') || 'OAUTH2,SIGN';
    credForm.value.allowedAcquireModes = credAcquireList.value.join(',') || '03,04';
    const { data, error } = await fetchSaveConsumerCredential(credForm.value);
    if (!error && data) {
      credModalVisible.value = false;
      message.success('消费应用凭证已保存');
      if (data.appSecretPlain) {
        deliveredSecret.value = {
          appName: data.appName || '',
          appKey: data.appKey || '',
          appSecret: data.appSecretPlain
        };
        secretModalVisible.value = true;
      }
      await Promise.all([loadCredentials(), loadMeta()]);
    }
  } finally {
    credSaving.value = false;
  }
}

async function handleRotateSecret(row: Api.DataService.AppCredential) {
  if (!row.credId) return;
  const { data, error } = await fetchRotateConsumerSecret(row.credId);
  if (!error && data?.appSecretPlain) {
    deliveredSecret.value = {
      appName: data.appName || '',
      appKey: data.appKey || '',
      appSecret: data.appSecretPlain
    };
    secretModalVisible.value = true;
    message.success('密钥已轮换，旧密钥立即失效');
  }
}

async function handleToggleCredStatus(row: Api.DataService.AppCredential) {
  if (!row.credId) return;
  const next = row.credStatus === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
  const { error } = await fetchUpdateConsumerStatus(row.credId, next);
  if (!error) {
    message.success(next === 'ACTIVE' ? '凭证已恢复启用' : '凭证已冻结');
    await Promise.all([loadCredentials(), loadMeta()]);
  }
}

const credColumns: DataTableColumns<Api.DataService.AppCredential> = [
  {
    title: '消费应用',
    key: 'appName',
    minWidth: 180,
    render: row =>
      h('div', {}, [
        h('div', { class: 'font-600 text-13.5px text-[#1d1d1f] dark:text-[#f5f5f7]' }, row.appName),
        h('div', { class: 'font-mono text-11.5px text-[#6e6e73] dark:text-[#a1a1a6]' }, row.appCode || '')
      ])
  },
  {
    title: 'AppKey / 认证模式',
    key: 'appKey',
    minWidth: 210,
    render: row =>
      h('div', {}, [
        h(
          'div',
          {
            class: 'cursor-pointer font-mono text-12px text-[#0071e3] dark:text-[#0a84ff]',
            onClick: () => copyText(row.appKey || '', 'AppKey')
          },
          row.appKey
        ),
        h('div', { class: 'mt-2px text-11px text-[#6e6e73] dark:text-[#a1a1a6]' }, `${row.authModes} · ${row.signAlg}`)
      ])
  },
  {
    title: '许可敏感上限 / 渠道 / 网络域',
    key: 'maxSensitivityLevel',
    width: 195,
    render: row =>
      h('div', {}, [
        h(NSpace, { size: 4 }, () => [
          h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => `敏感级 ≥ ${row.maxSensitivityLevel}`),
          h(NTag, { size: 'tiny', bordered: false }, () => `渠道 ${row.allowedAcquireModes}`)
        ]),
        h(
          'div',
          { class: 'mt-3px text-11px text-[#6e6e73] dark:text-[#a1a1a6] tabular-nums' },
          `${row.deployZone || '公安信息网'} · Token ${row.tokenTtlSec ?? 7200}s`
        )
      ])
  },
  {
    title: 'QPS / 日配额',
    key: 'maxQps',
    width: 150,
    align: 'right',
    render: row =>
      h('div', { class: 'tabular-nums text-12.5px' }, [
        h('div', {}, `${row.maxQps} 次/秒`),
        h(
          'div',
          { class: 'text-11px text-[#6e6e73] dark:text-[#a1a1a6]' },
          `${(row.dailyQuota || 0).toLocaleString()} / 日`
        )
      ])
  },
  {
    title: '已授服务',
    key: 'grantedServiceCount',
    width: 90,
    align: 'right',
    render: row => h('span', { class: 'tabular-nums font-600' }, String(row.grantedServiceCount ?? 0))
  },
  {
    title: '状态',
    key: 'credStatus',
    width: 90,
    render: row =>
      h(
        NTag,
        {
          size: 'small',
          bordered: false,
          type: row.credStatus === 'ACTIVE' ? 'success' : row.credStatus === 'FROZEN' ? 'warning' : 'error'
        },
        () => (row.credStatus === 'ACTIVE' ? '启用' : row.credStatus === 'FROZEN' ? '已冻结' : '已吊销')
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 220,
    render: row =>
      h(NSpace, { size: 6 }, () => [
        h(NButton, { size: 'tiny', secondary: true, onClick: () => openEditCredential(row) }, () => '配置'),
        h(
          NPopconfirm,
          { onPositiveClick: () => handleRotateSecret(row) },
          {
            trigger: () => h(NButton, { size: 'tiny', secondary: true, type: 'warning' }, () => '轮换密钥'),
            default: () => '轮换后旧密钥将立即失效，是否继续？'
          }
        ),
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            type: row.credStatus === 'ACTIVE' ? 'error' : 'success',
            onClick: () => handleToggleCredStatus(row)
          },
          () => (row.credStatus === 'ACTIVE' ? '冻结' : '启用')
        )
      ])
  }
];

// ==================== Tab 2: 授权台账 ====================
async function loadGrants() {
  grantLoading.value = true;
  try {
    const [grantRes, compRes] = await Promise.all([
      fetchGetGrantList({
        appId: grantAppFilter.value || undefined,
        pageNum: 1,
        pageSize: 100
      }),
      fetchGetGrantCompensations('PENDING')
    ]);
    if (!grantRes.error && grantRes.data) grants.value = grantRes.data.rows || [];
    if (!compRes.error && compRes.data) pendingCompensations.value = compRes.data || [];
  } finally {
    grantLoading.value = false;
  }
}

function openRetryCompensation(comp: Api.DataService.GrantCompensation) {
  activeComp.value = comp;
  retryForm.value = {
    consumerAppId: comp.consumerAppId ?? null,
    targetServiceId: comp.targetServiceId ?? null
  };
  retryModalVisible.value = true;
}

async function handleRetryCompensation() {
  if (!activeComp.value?.compId) return;
  if (!retryForm.value.consumerAppId) {
    message.warning('请选择消费方应用后再执行补偿开通');
    return;
  }
  retrySubmitting.value = true;
  try {
    const { error } = await fetchRetryGrantCompensation(activeComp.value.compId, {
      consumerAppId: retryForm.value.consumerAppId,
      targetServiceId: retryForm.value.targetServiceId
    });
    if (!error) {
      retryModalVisible.value = false;
      message.success('授权补偿开通成功，已自动回填目录申请单');
      await Promise.all([loadGrants(), loadCredentials()]);
    }
  } finally {
    retrySubmitting.value = false;
  }
}

function openCreateGrant() {
  grantForm.value = {
    appId: null,
    serviceId: null,
    grantedColumnsJson: '[]',
    allowedQueryColumnsJson: '[]',
    derivationExemptCodes: '',
    maskRequirement: '',
    customQps: null,
    customDailyQuota: null,
    grantStatus: 'ACTIVE'
  };
  grantModalVisible.value = true;
}

async function handleSaveGrant() {
  if (!grantForm.value.appId || !grantForm.value.serviceId) {
    message.warning('请选择消费应用和目标已发布数据服务');
    return;
  }
  grantSaving.value = true;
  try {
    const { error } = await fetchSaveGrant(grantForm.value);
    if (!error) {
      grantModalVisible.value = false;
      message.success('服务调用授权已生效');
      await Promise.all([loadGrants(), loadCredentials()]);
    }
  } finally {
    grantSaving.value = false;
  }
}

async function handleRevokeGrant(row: Api.DataService.AppServiceGrant) {
  if (!row.grantId) return;
  const { error } = await fetchRevokeGrant(row.grantId);
  if (!error) {
    message.success('已吊销该应用的调用授权');
    await Promise.all([loadGrants(), loadCredentials()]);
  }
}

const grantColumns: DataTableColumns<Api.DataService.AppServiceGrant> = [
  {
    title: '消费应用',
    key: 'appName',
    minWidth: 160,
    render: row =>
      h('div', {}, [
        h('div', { class: 'font-600 text-13px' }, row.appName || String(row.appId)),
        h('div', { class: 'font-mono text-11px text-[#6e6e73]' }, row.appCode || '')
      ])
  },
  {
    title: '授权数据服务',
    key: 'serviceName',
    minWidth: 200,
    render: row =>
      h('div', {}, [
        h('div', { class: 'font-600 text-13px' }, row.serviceName || String(row.serviceId)),
        h('div', { class: 'font-mono text-11px text-[#6e6e73]' }, row.apiPath ? `/open/ds${row.apiPath}` : '')
      ])
  },
  {
    title: '授权来源',
    key: 'grantSource',
    width: 175,
    render: row => {
      const isCatalog = row.grantSource === 'CATALOG_APPROVAL' || Boolean(row.applyId);
      return h('div', {}, [
        h(NTag, { size: 'tiny', bordered: false, type: isCatalog ? 'info' : 'default' }, () =>
          isCatalog ? '目录审批自动开通' : '管理员手工授信'
        ),
        row.applyNo
          ? h('div', { class: 'mt-2px font-mono text-11px text-[#6e6e73] dark:text-[#a1a1a6]' }, row.applyNo)
          : null
      ]);
    }
  },
  {
    title: '推导豁免 / 专属 QPS',
    key: 'derivationExemptCodes',
    width: 170,
    render: row =>
      h('div', { class: 'text-12px text-[#6e6e73] dark:text-[#a1a1a6]' }, [
        h('div', {}, row.derivationExemptCodes ? `豁免规则：${row.derivationExemptCodes}` : '按默认 18 条推导拦截'),
        h('div', { class: 'tabular-nums' }, row.customQps ? `专属 QPS：${row.customQps}` : '沿用应用默认 QPS')
      ])
  },
  {
    title: '状态',
    key: 'grantStatus',
    width: 90,
    render: row =>
      h(NTag, { size: 'small', bordered: false, type: row.grantStatus === 'ACTIVE' ? 'success' : 'error' }, () =>
        row.grantStatus === 'ACTIVE' ? '有效' : '已吊销'
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 100,
    render: row =>
      row.grantStatus === 'ACTIVE'
        ? h(
            NPopconfirm,
            { onPositiveClick: () => handleRevokeGrant(row) },
            {
              trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, () => '吊销'),
              default: () => '确认吊销该应用对此数据服务的调用权限？'
            }
          )
        : h('span', { class: 'text-12px text-[#6e6e73]' }, '—')
  }
];

// ==================== Tab 3: 应用功能目录树 ====================
async function loadFunctions() {
  funcLoading.value = true;
  try {
    const { data, error } = await fetchGetAppFunctions(funcAppId.value || undefined);
    if (!error && data) functions.value = data;
  } finally {
    funcLoading.value = false;
  }
}

function openCreateFunction() {
  funcForm.value = {
    appId: funcAppId.value || metaApps.value[0]?.appId || '',
    funcCode: '',
    funcName: '',
    funcDesc: '',
    parentFuncCode: '',
    usageSceneCodes: '03',
    privacyCategories: '',
    resourceStatus: '1'
  };
  funcSceneList.value = ['03'];
  funcPrivacyList.value = [];
  funcModalVisible.value = true;
}

async function handleSaveFunction() {
  if (!funcForm.value.appId || !funcForm.value.funcCode || !funcForm.value.funcName) {
    message.warning('请填写所属应用、功能编码与功能名称');
    return;
  }
  funcSaving.value = true;
  try {
    funcForm.value.usageSceneCodes = funcSceneList.value.join(',') || '03';
    funcForm.value.privacyCategories = funcPrivacyList.value.join(',');
    const { error } = await fetchSaveAppFunction(funcForm.value);
    if (!error) {
      funcModalVisible.value = false;
      message.success('应用功能条目已保存');
      await loadFunctions();
    }
  } finally {
    funcSaving.value = false;
  }
}

async function handleDeleteFunction(row: Api.DataService.AppFunction) {
  if (!row.funcId) return;
  const { error } = await fetchDeleteAppFunction(row.funcId);
  if (!error) {
    message.success('已删除功能条目');
    await loadFunctions();
  }
}

const funcColumns: DataTableColumns<Api.DataService.AppFunction> = [
  {
    title: '功能编码',
    key: 'funcCode',
    width: 150,
    render: r => h('span', { class: 'font-mono text-12px' }, r.funcCode)
  },
  { title: '功能名称', key: 'funcName', minWidth: 160, render: r => h('span', { class: 'font-600' }, r.funcName) },
  { title: '上级编码', key: 'parentFuncCode', width: 130, render: r => r.parentFuncCode || '根节点' },
  {
    title: '运行网络场景',
    key: 'usageSceneCodes',
    width: 180,
    render: r =>
      h(NSpace, { size: 4 }, () =>
        splitCsv(r.usageSceneCodes).map(code => {
          const opt = usageSceneOptions.find(o => o.value === code);
          return h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => opt?.label || code);
        })
      )
  },
  {
    title: '涉及隐私与安全类别',
    key: 'privacyCategories',
    minWidth: 200,
    render: r => {
      const list = splitCsv(r.privacyCategories);
      if (!list.length) return h('span', { class: 'text-12px text-[#6e6e73]' }, '不涉及敏感隐私');
      return h(NSpace, { size: 4 }, () =>
        list.map(code => {
          const opt = privacyOptions.find(o => o.value === code);
          return h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => opt?.label || code);
        })
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 90,
    render: r =>
      h(
        NPopconfirm,
        { onPositiveClick: () => handleDeleteFunction(r) },
        {
          trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, () => '删除'),
          default: () => '确认删除该功能模块记录？'
        }
      )
  }
];

function handleTabChange(val: 'credentials' | 'grants' | 'functions') {
  activeTab.value = val;
  if (val === 'grants') loadGrants();
  if (val === 'functions') loadFunctions();
}

onMounted(async () => {
  await loadMeta();
  await loadCredentials();
});
</script>

<template>
  <div class="flex h-full flex-col gap-12px bg-[#f5f5f7] p-16px dark:bg-[#141416]">
    <!-- 顶部静谧工具栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rounded-14px border border-black/[0.06] bg-white/85 px-18px py-12px backdrop-blur-md dark:border-white/[0.08] dark:bg-[#1c1c1e]/85"
    >
      <div>
        <div class="text-17px font-600 tracking-[-0.01em] text-[#1d1d1f] dark:text-[#f5f5f7]">应用接入与授权</div>
        <div class="text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
          消费方应用国密凭据签发 · IP/QPS/敏感级准入配额 · 目录审批自动联动服务授权
        </div>
      </div>
      <div class="flex gap-8px">
        <NButton v-if="activeTab === 'credentials'" size="small" type="primary" @click="openCreateCredential">
          签发应用凭证
        </NButton>
        <NButton v-if="activeTab === 'grants'" size="small" type="primary" @click="openCreateGrant">
          新增服务授权
        </NButton>
        <NButton v-if="activeTab === 'functions'" size="small" type="primary" @click="openCreateFunction">
          登记应用功能
        </NButton>
      </div>
    </div>

    <div
      class="flex min-h-0 flex-1 flex-col rounded-14px border border-black/[0.06] bg-white p-16px dark:border-white/[0.08] dark:bg-[#1c1c1e]"
    >
      <NTabs :value="activeTab" type="segment" size="small" @update:value="handleTabChange">
        <NTabPane name="credentials" tab="接入凭证与安全配额">
          <div class="my-12px flex items-center justify-between gap-10px">
            <div class="flex gap-8px">
              <NInput
                v-model:value="credKeyword"
                size="small"
                clearable
                class="w-260px"
                placeholder="搜索应用名 / 编号 / AppKey / 责任人..."
                @keyup.enter="loadCredentials"
                @clear="loadCredentials"
              />
              <NButton size="small" secondary @click="loadCredentials">检索</NButton>
            </div>
            <span class="text-12px tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
              已接入应用 {{ credentials.length }} 个
            </span>
          </div>
          <NDataTable
            size="small"
            :bordered="false"
            :loading="credLoading"
            :columns="credColumns"
            :data="credentials"
          />
        </NTabPane>

        <NTabPane name="grants" tab="应用服务调用授权">
          <NAlert
            v-if="pendingCompensations.length > 0"
            type="warning"
            :bordered="false"
            class="my-10px"
            :title="`检测到 ${pendingCompensations.length} 条目录审批联动授信待补偿记录`"
          >
            <div class="mt-6px flex flex-col gap-6px">
              <div
                v-for="comp in pendingCompensations"
                :key="String(comp.compId)"
                class="flex flex-wrap items-center justify-between gap-8px rounded-8px bg-white/70 px-10px py-6px text-12px dark:bg-black/20"
              >
                <div class="min-w-0 flex-1">
                  <span class="font-mono font-600">{{ comp.applyNo || `申请单#${comp.applyId}` }}</span>
                  <span class="mx-6px text-[#6e6e73]">·</span>
                  <span class="font-mono">{{ comp.resourceBsf || `资源#${comp.resourceId}` }}</span>
                  <div class="mt-2px text-11.5px text-amber-800 dark:text-amber-300">
                    原因：{{ comp.failReason || '自动开通授权失败' }}（已重试 {{ comp.retryCount ?? 0 }} 次）
                  </div>
                </div>
                <NButton size="tiny" type="primary" secondary @click="openRetryCompensation(comp)">
                  补全并重发开通
                </NButton>
              </div>
            </div>
          </NAlert>
          <div class="my-12px flex items-center justify-between gap-10px">
            <div class="flex gap-8px">
              <NSelect
                v-model:value="grantAppFilter"
                size="small"
                clearable
                filterable
                class="w-260px"
                :options="consumerAppOptions"
                placeholder="按消费应用筛选"
                @update:value="loadGrants"
              />
              <NButton size="small" secondary @click="loadGrants">刷新</NButton>
            </div>
            <span class="text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
              数据资源超市共享申请审批通过后将自动写入本授权台账
            </span>
          </div>
          <NDataTable size="small" :bordered="false" :loading="grantLoading" :columns="grantColumns" :data="grants" />
        </NTabPane>

        <NTabPane name="functions" tab="应用功能权限树">
          <div class="my-12px flex items-center gap-8px">
            <NSelect
              v-model:value="funcAppId"
              size="small"
              clearable
              filterable
              class="w-280px"
              :options="appOptions"
              placeholder="筛选指定应用系统功能目录"
              @update:value="loadFunctions"
            />
            <NButton size="small" secondary @click="loadFunctions">查询</NButton>
          </div>
          <NDataTable
            v-if="functions.length"
            size="small"
            :bordered="false"
            :loading="funcLoading"
            :columns="funcColumns"
            :data="functions"
          />
          <NEmpty v-else class="py-48px" description="暂无应用功能模块登记，点击右上角「登记应用功能」新增" />
        </NTabPane>
      </NTabs>
    </div>

    <!-- 签发/编辑消费应用凭证弹窗 -->
    <NModal
      v-model:show="credModalVisible"
      preset="card"
      :title="credForm.credId ? '编辑应用接入凭证与安全边界' : '签发消费应用接入凭证'"
      class="w-680px max-w-[92vw]"
      :mask-closable="false"
    >
      <NForm :model="credForm" label-placement="top" size="small">
        <NGrid :cols="24" :x-gap="12">
          <NGi :span="14">
            <NFormItem label="消费应用主档" required>
              <NSelect
                v-model:value="credForm.appId"
                filterable
                :disabled="Boolean(credForm.credId)"
                :options="appOptions"
                placeholder="选择已登记的警务业务应用系统"
              />
            </NFormItem>
          </NGi>
          <NGi :span="10">
            <NFormItem label="默认签名算法">
              <NSelect
                v-model:value="credForm.signAlg"
                :options="[
                  { label: '国密 SM3-HMAC（推荐）', value: 'SM3_HMAC' },
                  { label: '标准 HMAC-SHA256', value: 'HMAC_SHA256' }
                ]"
              />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="允许认证模式">
              <NCheckboxGroup v-model:value="credAuthModesList">
                <NSpace>
                  <NCheckbox value="OAUTH2" label="OAuth2 令牌" />
                  <NCheckbox value="SIGN" label="HMAC 签名直连" />
                  <NCheckbox value="PKI" label="PKI 证书" />
                </NSpace>
              </NCheckboxGroup>
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="允许访问数据获取渠道">
              <NCheckboxGroup v-model:value="credAcquireList">
                <NSpace>
                  <NCheckbox v-for="opt in acquireModeOptions" :key="opt.value" :value="opt.value" :label="opt.label" />
                </NSpace>
              </NCheckboxGroup>
            </NFormItem>
          </NGi>
          <NGi :span="8">
            <NFormItem label="允许最高敏感级（越小越密）">
              <NSelect v-model:value="credForm.maxSensitivityLevel" :options="sensitivityOptions" />
            </NFormItem>
          </NGi>
          <NGi :span="8">
            <NFormItem label="应用 QPS 上限">
              <NInputNumber v-model:value="credForm.maxQps" :min="1" :max="10000" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi :span="8">
            <NFormItem label="每日调用配额">
              <NInputNumber v-model:value="credForm.dailyQuota" :min="0" :max="100000000" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="OAuth2 令牌有效期（秒，默认 7200）">
              <NInputNumber v-model:value="credForm.tokenTtlSec" :min="60" :max="86400" :step="300" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="部署网络域（deployZone）">
              <NSelect
                v-model:value="credForm.deployZone"
                filterable
                tag
                :options="[
                  { label: '公安信息网', value: '公安信息网' },
                  { label: '视频专网', value: '视频专网' },
                  { label: '移动警务接入网', value: '移动警务接入网' },
                  { label: '政务外网边界区', value: '政务外网边界区' }
                ]"
              />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="来源 IP / CIDR 白名单（留空不限，支持逗号分隔）">
              <NInput v-model:value="credForm.ipWhitelist" class="font-mono" placeholder="如 10.20.0.0/16, 127.0.0.1" />
            </NFormItem>
          </NGi>
          <NGi :span="6">
            <NFormItem label="安全责任人">
              <NInput v-model:value="credForm.securityOwnerName" placeholder="姓名" />
            </NFormItem>
          </NGi>
          <NGi :span="6">
            <NFormItem label="责任人警号">
              <NInput v-model:value="credForm.securityOwnerPolice" class="font-mono" placeholder="警号" />
            </NFormItem>
          </NGi>
        </NGrid>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="credModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="credSaving" @click="handleSaveCredential">保存并生效</NButton>
        </div>
      </template>
    </NModal>

    <!-- 一次性明文密钥交付弹窗 -->
    <NModal v-model:show="secretModalVisible" preset="card" title="一次性接入密钥安全交付" class="w-560px max-w-[92vw]">
      <div v-if="deliveredSecret" class="flex flex-col gap-12px">
        <NAlert type="warning" :bordered="false">
          AppSecret 已采用国密 SM4 加密存库，平台不保留明文。本弹窗关闭后将无法再次查看，请立即安全留存。
        </NAlert>
        <div class="rounded-10px bg-[#f5f5f7] p-12px font-mono text-12.5px dark:bg-white/[0.05]">
          <div class="flex items-center justify-between py-4px">
            <span class="text-[#6e6e73]">AppKey:</span>
            <span class="cursor-pointer font-600 text-[#0071e3]" @click="copyText(deliveredSecret.appKey, 'AppKey')">
              {{ deliveredSecret.appKey }}
            </span>
          </div>
          <div class="flex items-center justify-between py-4px">
            <span class="text-[#6e6e73]">AppSecret:</span>
            <span
              class="cursor-pointer font-600 text-rose-600 dark:text-rose-400"
              @click="copyText(deliveredSecret.appSecret, 'AppSecret')"
            >
              {{ deliveredSecret.appSecret }}
            </span>
          </div>
        </div>
        <div class="rounded-10px bg-[#141416] p-12px font-mono text-11.5px text-emerald-300">
          curl -X POST http://localhost:8080/open/oauth2/token -H "Content-Type: application/json" -d '{"client_id":"{{
            deliveredSecret.appKey
          }}","client_secret":"{{ deliveredSecret.appSecret }}"}'
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end">
          <NButton size="small" type="primary" @click="secretModalVisible = false">我已安全保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 新增服务授权弹窗 -->
    <NModal v-model:show="grantModalVisible" preset="card" title="新增应用服务调用授权" class="w-580px max-w-[92vw]">
      <NForm :model="grantForm" label-placement="top" size="small">
        <NFormItem label="消费应用" required>
          <NSelect
            v-model:value="grantForm.appId"
            filterable
            :options="consumerAppOptions"
            placeholder="选择已签发凭证的应用"
          />
        </NFormItem>
        <NFormItem label="目标已发布数据服务" required>
          <NSelect
            v-model:value="grantForm.serviceId"
            filterable
            :options="serviceOptions"
            placeholder="选择已发布服务"
          />
        </NFormItem>
        <NGrid :cols="24" :x-gap="12">
          <NGi :span="12">
            <NFormItem label="专属 QPS（留空沿用默认）">
              <NInputNumber v-model:value="grantForm.customQps" :min="1" :max="5000" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="推导规则豁免码（逗号分隔如 01,03）">
              <NInput v-model:value="grantForm.derivationExemptCodes" class="font-mono" placeholder="默认不豁免" />
            </NFormItem>
          </NGi>
        </NGrid>
        <NFormItem label="允许返回字段白名单（JSON 数组，留空表示按策略受控全量）">
          <NInput v-model:value="grantForm.grantedColumnsJson" class="font-mono" placeholder='["id","name","mobile"]' />
        </NFormItem>
        <NFormItem label="脱敏与合规要求说明">
          <NInput v-model:value="grantForm.maskRequirement" placeholder="例如：仅限专案协查，身份证需脱敏展示" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="grantModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="grantSaving" @click="handleSaveGrant">确认授权</NButton>
        </div>
      </template>
    </NModal>

    <!-- 登记应用功能弹窗 -->
    <NModal v-model:show="funcModalVisible" preset="card" title="登记应用功能权限目录" class="w-580px max-w-[92vw]">
      <NForm :model="funcForm" label-placement="top" size="small">
        <NFormItem label="所属应用系统" required>
          <NSelect v-model:value="funcForm.appId" filterable :options="appOptions" />
        </NFormItem>
        <NGrid :cols="24" :x-gap="12">
          <NGi :span="12">
            <NFormItem label="功能编码" required>
              <NInput v-model:value="funcForm.funcCode" class="font-mono" placeholder="如 FUNC_PERSON_SEARCH" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="功能名称" required>
              <NInput v-model:value="funcForm.funcName" placeholder="如 人员综合研判查询" />
            </NFormItem>
          </NGi>
        </NGrid>
        <NFormItem label="使用网络场景">
          <NCheckboxGroup v-model:value="funcSceneList">
            <NSpace>
              <NCheckbox v-for="o in usageSceneOptions" :key="o.value" :value="o.value" :label="o.label" />
            </NSpace>
          </NCheckboxGroup>
        </NFormItem>
        <NFormItem label="涉及数据安全隐私类别">
          <NCheckboxGroup v-model:value="funcPrivacyList">
            <NSpace>
              <NCheckbox v-for="o in privacyOptions" :key="o.value" :value="o.value" :label="o.label" />
            </NSpace>
          </NCheckboxGroup>
        </NFormItem>
        <NFormItem label="功能业务说明">
          <NInput v-model:value="funcForm.funcDesc" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="funcModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="funcSaving" @click="handleSaveFunction">保存</NButton>
        </div>
      </template>
    </NModal>

    <!-- 授权补偿重试弹窗 -->
    <NModal v-model:show="retryModalVisible" preset="card" title="目录审批授权补偿重发" class="w-540px max-w-[92vw]">
      <div v-if="activeComp" class="mb-12px rounded-10px bg-[#f5f5f7] p-10px text-12px dark:bg-white/[0.04]">
        <div class="font-600">
          {{ activeComp.applyNo || `申请单 #${activeComp.applyId}` }} ·
          {{ activeComp.resourceBsf || `资源 #${activeComp.resourceId}` }}
        </div>
        <div class="mt-4px text-amber-700 dark:text-amber-300">失败原因：{{ activeComp.failReason }}</div>
      </div>
      <NForm label-placement="top" size="small">
        <NFormItem label="消费方应用" required>
          <NSelect
            v-model:value="retryForm.consumerAppId"
            filterable
            :options="consumerAppOptions"
            placeholder="选择已签发凭证的消费应用"
          />
        </NFormItem>
        <NFormItem label="目标已发布数据服务（留空自动匹配目录关联服务）">
          <NSelect
            v-model:value="retryForm.targetServiceId"
            clearable
            filterable
            :options="serviceOptions"
            placeholder="可选：显式指定目标服务"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="retryModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="retrySubmitting" @click="handleRetryCompensation">
            立即补偿开通授权
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
