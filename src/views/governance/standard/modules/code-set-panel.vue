<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  fetchDeleteStdCodeItem,
  fetchDeleteStdCodeSet,
  fetchSaveStdCodeItem,
  fetchSaveStdCodeSet,
  fetchStdCodeItemPage,
  fetchStdCodeSetDetail,
  fetchStdCodeSetPage,
  fetchStdDeprecate,
  fetchStdDocuments,
  fetchSubmitStdCodeSet
} from '@/service/api/governance';
import { useAuthStore } from '@/store/modules/auth';
import { STD_STATUS_TAG_MAP, formatPendingReviewLabel } from '../components/std-constants';

defineOptions({ name: 'StdCodeSetPanel' });

const emit = defineEmits<{
  (e: 'changed'): void;
  (e: 'viewOrder', orderId: CommonType.IdType): void;
}>();

const authStore = useAuthStore();

const loading = ref(false);
const detailLoading = ref(false);
const itemsLoading = ref(false);
const keyword = ref('');
const statusFilter = ref<string | null>(null);
const stdLevelFilter = ref<string | null>(null);
const csPageNum = ref(1);
const csPageSize = ref(15);
const csTotal = ref(0);
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const selectedId = ref<CommonType.IdType | null>(null);
const detail = ref<Api.GovernanceStandard.StdCodeSetDetail | null>(null);
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
const docsLoaded = ref(false);
const viewMode = ref<'flat' | 'tree'>('flat');

// 右侧码值明细服务端分页
const itemKeyword = ref('');
const itemPageNum = ref(1);
const itemPageSize = ref(20);
const itemTotal = ref(0);
const pagedItems = ref<Api.GovernanceStandard.StdCodeItem[]>([]);

// 代码集主档编辑弹窗
const csModalShow = ref(false);
const csSaving = ref(false);
const csForm = ref<Record<string, any>>({});
const csSubmitAttempted = ref(false);
const csServerError = ref('');
const csCodeInputRef = ref<{ focus?: () => void } | null>(null);
const csNameInputRef = ref<{ focus?: () => void } | null>(null);
const csReasonInputRef = ref<{ focus?: () => void } | null>(null);

// 码值明细编辑弹窗
const itemModalShow = ref(false);
const itemSaving = ref(false);
const itemForm = ref<Record<string, any>>({});
const itemSubmitAttempted = ref(false);
const itemServerError = ref('');
const codeValueServerError = ref('');
const codeValueInputRef = ref<{ focus?: () => void } | null>(null);
const codeNameInputRef = ref<{ focus?: () => void } | null>(null);

// 废止确认弹窗
const deprecateShow = ref(false);
const deprecateReason = ref('');
const deprecateError = ref('');
const deprecateInputRef = ref<{ focus?: () => void } | null>(null);

const liveDuplicateCodeSet = computed(() => {
  const code = String(csForm.value.codeSetCode ?? '').trim();
  if (!code) return null;
  return (
    codeSets.value.find(
      c => String(c.codeSetCode ?? '').trim() === code && String(c.codeSetId) !== String(csForm.value.codeSetId ?? '')
    ) || null
  );
});

const csCodeError = computed(() => {
  const code = String(csForm.value.codeSetCode ?? '').trim();
  if (liveDuplicateCodeSet.value) {
    return `代码集编码「${code}」已存在（名称：${liveDuplicateCodeSet.value.codeSetName}），请勿重复录入`;
  }
  if (csSubmitAttempted.value && !code) {
    return '请填写代码集唯一编码';
  }
  return '';
});

const csNameError = computed(() => {
  if (csSubmitAttempted.value && !String(csForm.value.codeSetName ?? '').trim()) {
    return '请填写代码集中文名';
  }
  return '';
});

const csReasonError = computed(() => {
  if (csSubmitAttempted.value && csForm.value.status === '标准' && !String(csForm.value.changeReason ?? '').trim()) {
    return '标准态代码集变更必须填写 GA/T 541 变更理由';
  }
  return '';
});

const csBannerError = computed(
  () => csCodeError.value || csNameError.value || csReasonError.value || csServerError.value
);

const liveDuplicateItem = computed(() => {
  const val = String(itemForm.value.codeValue ?? '').trim();
  if (!val) return null;
  return (
    pagedItems.value.find(
      i => String(i.codeValue ?? '').trim() === val && String(i.itemId) !== String(itemForm.value.itemId ?? '')
    ) || null
  );
});

const codeValueError = computed(() => {
  const val = String(itemForm.value.codeValue ?? '').trim();
  if (liveDuplicateItem.value) {
    return `该代码集下码值「${val}」已存在（含义：${liveDuplicateItem.value.codeName}），请勿重复录入`;
  }
  if (codeValueServerError.value) {
    return codeValueServerError.value;
  }
  if (itemSubmitAttempted.value && !val) {
    return '请填写标准码值';
  }
  return '';
});

const codeNameError = computed(() => {
  if (itemSubmitAttempted.value && !String(itemForm.value.codeName ?? '').trim()) {
    return '请填写码值中文含义';
  }
  return '';
});

const itemTopologyError = computed(() => {
  const val = String(itemForm.value.codeValue ?? '').trim();
  if (!val) return '';
  if (detail.value?.codeSet.structureType === 'TREE' && String(itemForm.value.parentCodeValue ?? '').trim() === val) {
    return `父级码值不能指向自身「${val}」（树形结构防成环校验）`;
  }
  if (itemForm.value.validFlag === '0' && String(itemForm.value.successorCode ?? '').trim() === val) {
    return `历史废止继任归并码不能指向自身「${val}」`;
  }
  return '';
});

const itemBannerError = computed(
  () => codeValueError.value || codeNameError.value || itemTopologyError.value || itemServerError.value
);

watch(
  () => [itemForm.value.codeValue, itemForm.value.codeName],
  () => {
    itemServerError.value = '';
    codeValueServerError.value = '';
  }
);

watch(
  () => [csForm.value.codeSetCode, csForm.value.codeSetName, csForm.value.changeReason],
  () => {
    csServerError.value = '';
  }
);

watch(deprecateReason, val => {
  if (deprecateError.value && val.trim()) {
    deprecateError.value = '';
  }
});

const statusOptions = [
  { label: '全部状态', value: '' },
  { label: '标准', value: '标准' },
  { label: '原始', value: '原始' },
  { label: '草案', value: '草案' },
  { label: '废止', value: '废止' }
];

const stdLevelOptions = [
  { label: '全部级别', value: '' },
  { label: '国标 GB', value: 'GB' },
  { label: '公安行标 GA', value: 'GA' },
  { label: '政法专标 ZFW', value: 'ZFW' },
  { label: '地方标准 DB', value: 'DB' },
  { label: '平台扩展 EXT', value: 'EXT' }
];

const transcodeModeOptions = [
  { label: 'AUTO (≤50走CASE WHEN，>50或树形走维表JOIN)', value: 'AUTO' },
  { label: 'INLINE_CASE (强制内联 CASE WHEN)', value: 'INLINE_CASE' },
  { label: 'LOOKUP_JOIN (强制维表 LEFT JOIN)', value: 'LOOKUP_JOIN' }
];

const unmatchedPolicyOptions = [
  { label: 'DIRTY_ISOLATE (送 232 脏码隔离库)', value: 'DIRTY_ISOLATE' },
  { label: 'KEEP_RAW (原值暂留观察池)', value: 'KEEP_RAW' },
  { label: 'FALLBACK_CODE (转兜底标准码)', value: 'FALLBACK_CODE' }
];

const validParentOptions = computed(() =>
  pagedItems.value.map(i => ({
    label: `${i.codeValue} · ${i.codeName}`,
    value: i.codeValue
  }))
);

const validSuccessorOptions = computed(() =>
  pagedItems.value
    .filter(i => i.validFlag === '1')
    .map(i => ({
      label: `${i.codeValue} · ${i.codeName}`,
      value: i.codeValue
    }))
);

async function ensureDocsLoaded() {
  if (docsLoaded.value) return;
  const dRes = await fetchStdDocuments();
  if (!dRes.error && dRes.data) {
    docs.value = dRes.data;
    docsLoaded.value = true;
  }
}

async function loadList() {
  loading.value = true;
  try {
    const csRes = await fetchStdCodeSetPage({
      keyword: keyword.value.trim() || undefined,
      status: statusFilter.value || undefined,
      stdLevel: stdLevelFilter.value || undefined,
      pageNum: csPageNum.value,
      pageSize: csPageSize.value
    });
    if (!csRes.error && csRes.data) {
      codeSets.value = csRes.data.rows || [];
      csTotal.value = Number(csRes.data.total || 0);
      if (codeSets.value.length > 0 && !codeSets.value.some(c => String(c.codeSetId) === String(selectedId.value))) {
        await selectCodeSet(codeSets.value[0].codeSetId);
      } else if (codeSets.value.length > 0 && selectedId.value) {
        await selectCodeSet(selectedId.value);
      } else {
        selectedId.value = null;
        detail.value = null;
        pagedItems.value = [];
        itemTotal.value = 0;
      }
    }
  } finally {
    loading.value = false;
  }
}

function handleCsSearch() {
  csPageNum.value = 1;
  loadList();
}

async function loadCodeItems(targetId?: CommonType.IdType) {
  const id = targetId ?? selectedId.value;
  if (!id) return;
  itemsLoading.value = true;
  try {
    const { data, error } = await fetchStdCodeItemPage(id, {
      keyword: itemKeyword.value.trim() || undefined,
      pageNum: itemPageNum.value,
      pageSize: itemPageSize.value
    });
    if (!error && data) {
      pagedItems.value = data.rows || [];
      itemTotal.value = Number(data.total || 0);
    }
  } finally {
    itemsLoading.value = false;
  }
}

function handleItemSearch() {
  itemPageNum.value = 1;
  loadCodeItems();
}

function handleItemPageSizeChange(size: number) {
  itemPageSize.value = size;
  itemPageNum.value = 1;
  loadCodeItems();
}

async function selectCodeSet(id: CommonType.IdType) {
  const changed = String(selectedId.value) !== String(id);
  selectedId.value = id;
  if (changed) {
    itemKeyword.value = '';
    itemPageNum.value = 1;
  }
  detailLoading.value = true;
  try {
    const [detailRes] = await Promise.all([fetchStdCodeSetDetail(id, true), loadCodeItems(id)]);
    if (!detailRes.error && detailRes.data) {
      detail.value = detailRes.data;
      if (changed) {
        viewMode.value = detailRes.data.codeSet.structureType === 'TREE' ? 'tree' : 'flat';
      }
    }
  } finally {
    detailLoading.value = false;
  }
}

async function openCreateCodeSet() {
  ensureDocsLoaded();
  csSubmitAttempted.value = false;
  csServerError.value = '';
  const user = authStore.userInfo.user;
  csForm.value = {
    codeSetId: null,
    codeSetCode: '',
    codeSetName: '',
    stdRef: '',
    docId: null,
    stdLevel: 'GA',
    structureType: 'FLAT',
    codeLengthRule: 'c2',
    ownerOrg: user?.deptName || '湖南省公安厅科信总队',
    submitOrg: user?.deptName || '湖南省公安厅',
    registerOrg: '湖南省公安厅数据标准注册中心',
    drafter: user?.nickName || user?.userName || '',
    effectiveFrom: '',
    effectiveTo: '',
    transcodeMode: 'AUTO',
    lookupThreshold: 50,
    unmatchedDefaultPolicy: 'DIRTY_ISOLATE',
    fallbackCodeValue: '',
    description: '',
    remark: '',
    changeReason: ''
  };
  csModalShow.value = true;
}

async function openEditCodeSet() {
  if (!detail.value) return;
  ensureDocsLoaded();
  csSubmitAttempted.value = false;
  csServerError.value = '';
  csForm.value = { ...detail.value.codeSet, changeReason: '' };
  csModalShow.value = true;
}

async function handleSaveCodeSet(submitForApproval: boolean) {
  csSubmitAttempted.value = true;
  csServerError.value = '';
  if (csCodeError.value) {
    window.$message?.error(csCodeError.value, { duration: 5000, closable: true });
    csCodeInputRef.value?.focus?.();
    return;
  }
  if (csNameError.value) {
    window.$message?.warning(csNameError.value, { duration: 4000, closable: true });
    csNameInputRef.value?.focus?.();
    return;
  }
  if (csReasonError.value) {
    window.$message?.warning(csReasonError.value, { duration: 4000, closable: true });
    csReasonInputRef.value?.focus?.();
    return;
  }
  csSaving.value = true;
  try {
    const { data, error } = await fetchSaveStdCodeSet({ ...csForm.value, submitForApproval });
    if (error) {
      csServerError.value =
        (error as any)?.response?.data?.msg || (error as any)?.message || '保存代码集失败，请核对输入';
      return;
    }
    window.$message?.success(
      data?.mode === 'STAGING_CHANGE_ORDER'
        ? '标准代码集已生成 GA/T 541 Staging 变更单（主表零脏写）'
        : '标准代码集已保存'
    );
    csModalShow.value = false;
    if (data?.codeSet?.codeSetId) {
      selectedId.value = data.codeSet.codeSetId;
    }
    await loadList();
    emit('changed');
  } finally {
    csSaving.value = false;
  }
}

async function handleSubmitApproval() {
  if (!detail.value) return;
  const { error } = await fetchSubmitStdCodeSet(detail.value.codeSet.codeSetId, { reason: '提交 GA/T 541 审批' });
  if (!error) {
    window.$message?.success('代码集已提交 GA/T 541 审批流程');
    await selectCodeSet(detail.value.codeSet.codeSetId);
    emit('changed');
  }
}

async function handleDeleteCodeSet() {
  if (!detail.value) return;
  const { error } = await fetchDeleteStdCodeSet(detail.value.codeSet.codeSetId);
  if (!error) {
    window.$message?.success('代码集已删除');
    selectedId.value = null;
    await loadList();
    emit('changed');
  }
}

async function handleConfirmDeprecate() {
  deprecateError.value = '';
  if (!detail.value || !deprecateReason.value.trim()) {
    deprecateError.value = '请填写代码集废止理由与影响评估后再提交';
    window.$message?.warning(deprecateError.value, { duration: 4000, closable: true });
    deprecateInputRef.value?.focus?.();
    return;
  }
  const { error } = await fetchStdDeprecate({
    targetType: 'CODE_SET',
    targetId: detail.value.codeSet.codeSetId,
    reason: deprecateReason.value.trim()
  });
  if (!error) {
    window.$message?.success('已发起代码集废止审批（待技术评审 → 终审批准）');
    deprecateShow.value = false;
    deprecateReason.value = '';
    deprecateError.value = '';
    await selectCodeSet(detail.value.codeSet.codeSetId);
    emit('changed');
  }
}

function openCreateItem() {
  if (!detail.value) return;
  itemSubmitAttempted.value = false;
  itemServerError.value = '';
  codeValueServerError.value = '';
  itemForm.value = {
    itemId: null,
    codeSetId: detail.value.codeSet.codeSetId,
    codeValue: '',
    codeName: '',
    enName: '',
    shortName: '',
    parentCodeValue: '',
    validFlag: '1',
    successorCode: '',
    effectiveFrom: '',
    effectiveTo: '',
    sortNum: ((detail.value.codeSet.itemCount || itemTotal.value) + 1) * 10,
    description: '',
    remark: ''
  };
  itemModalShow.value = true;
}

function openEditItem(item: Api.GovernanceStandard.StdCodeItem) {
  itemSubmitAttempted.value = false;
  itemServerError.value = '';
  codeValueServerError.value = '';
  itemForm.value = { ...item };
  itemModalShow.value = true;
}

async function handleSaveItem() {
  itemSubmitAttempted.value = true;
  itemServerError.value = '';
  codeValueServerError.value = '';
  if (codeValueError.value) {
    window.$message?.error(codeValueError.value, { duration: 5000, closable: true });
    codeValueInputRef.value?.focus?.();
    return;
  }
  if (codeNameError.value) {
    window.$message?.warning(codeNameError.value, { duration: 4000, closable: true });
    codeNameInputRef.value?.focus?.();
    return;
  }
  if (itemTopologyError.value) {
    window.$message?.error(itemTopologyError.value, { duration: 5000, closable: true });
    return;
  }
  itemSaving.value = true;
  try {
    const { error } = await fetchSaveStdCodeItem(itemForm.value);
    if (error) {
      const msg = (error as any)?.response?.data?.msg || (error as any)?.message || '保存码值失败，请核对输入';
      itemServerError.value = msg;
      if (msg.includes('已存在') || msg.includes('码值')) {
        codeValueServerError.value = msg;
        codeValueInputRef.value?.focus?.();
      }
      return;
    }
    window.$message?.success('码值明细已保存');
    itemModalShow.value = false;
    if (selectedId.value) await selectCodeSet(selectedId.value);
    emit('changed');
  } finally {
    itemSaving.value = false;
  }
}

async function handleDeleteItem(itemId: CommonType.IdType) {
  const { error } = await fetchDeleteStdCodeItem(itemId);
  if (!error) {
    window.$message?.success('码值已删除');
    if (selectedId.value) await selectCodeSet(selectedId.value);
    emit('changed');
  }
}

const displayRows = computed(() =>
  pagedItems.value.map(item => ({
    item,
    depth: viewMode.value === 'tree' ? Math.max(0, (item.levelNo || 1) - 1) : 0
  }))
);

defineExpose({ reload: loadList, openCreate: openCreateCodeSet });

onMounted(loadList);
</script>

<template>
  <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
    <!-- 左侧标准代码集目录 -->
    <div
      class="flex flex-col gap-10px rounded-8px border border-slate-200/90 bg-slate-50/50 p-12px lg:col-span-4 dark:border-slate-700/80 dark:bg-slate-800/30"
    >
      <div class="flex items-center justify-between gap-8px">
        <div class="flex items-center gap-6px">
          <span class="font-semibold text-13px text-slate-700 dark:text-slate-200">代码集目录</span>
          <NTag size="tiny" type="info" :bordered="false">{{ csTotal }}</NTag>
        </div>
        <NButton size="small" type="primary" @click="openCreateCodeSet">+ 新增代码集</NButton>
      </div>

      <div class="flex flex-col gap-6px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索编码 / 名称 / 标准号..."
          class="w-full"
          @keyup.enter="handleCsSearch"
          @clear="handleCsSearch"
        />
        <div class="grid grid-cols-12 gap-6px">
          <div class="col-span-6">
            <NSelect
              v-model:value="statusFilter"
              size="small"
              :options="statusOptions"
              placeholder="状态"
              class="w-full"
              @update:value="handleCsSearch"
            />
          </div>
          <div class="col-span-6">
            <NSelect
              v-model:value="stdLevelFilter"
              size="small"
              :options="stdLevelOptions"
              placeholder="标准级别"
              class="w-full"
              @update:value="handleCsSearch"
            />
          </div>
        </div>
      </div>

      <NSpin :show="loading">
        <div class="max-h-520px flex flex-col gap-6px overflow-y-auto pr-2px">
          <div
            v-for="cs in codeSets"
            :key="String(cs.codeSetId)"
            class="cursor-pointer rounded-6px border p-10px transition-all"
            :class="
              String(selectedId) === String(cs.codeSetId)
                ? 'border-primary border-l-3px bg-white shadow-xs dark:bg-slate-900/70'
                : 'border-slate-200/80 bg-white/80 hover:border-primary/40 dark:border-slate-700/70 dark:bg-slate-900/30'
            "
            @click="selectCodeSet(cs.codeSetId)"
          >
            <div class="flex items-center justify-between gap-6px">
              <span class="truncate font-semibold text-13px text-slate-800 dark:text-slate-100">
                {{ cs.codeSetName }}
              </span>
              <div class="flex shrink-0 items-center gap-4px">
                <NTag
                  v-if="cs.activeOrderId"
                  size="tiny"
                  :bordered="false"
                  :type="cs.activeOrderStatus === 'RETURNED' ? 'error' : 'warning'"
                >
                  {{
                    cs.activeOrderStatus === 'RETURNED'
                      ? '退回待改'
                      : formatPendingReviewLabel(cs.activeOrderRequiredRole, cs.activeOrderStage)
                  }}
                </NTag>
                <NTag size="tiny" :bordered="false" :type="STD_STATUS_TAG_MAP[cs.status] || 'default'">
                  {{ cs.status }}
                </NTag>
              </div>
            </div>
            <div class="mt-4px flex flex-wrap items-center gap-6px text-11px text-slate-500">
              <span class="font-mono text-slate-600 dark:text-slate-300">{{ cs.codeSetCode }}</span>
              <span>V{{ cs.majorVer }}.{{ cs.minorVer }}</span>
              <NTag size="tiny" :bordered="false" :type="cs.structureType === 'TREE' ? 'info' : 'default'">
                {{ cs.structureType === 'TREE' ? '树形' : '平铺' }}
              </NTag>
              <span>{{ cs.itemCount }} 码值 · {{ cs.refCount }} DE引用</span>
            </div>
          </div>
          <NEmpty v-if="!loading && codeSets.length === 0" description="暂无标准代码集" class="py-24px" />
        </div>
        <div v-if="csTotal > csPageSize" class="mt-10px flex items-center justify-between gap-6px">
          <span class="text-11px text-slate-400">共 {{ csTotal }} 个</span>
          <NPagination
            v-model:page="csPageNum"
            :page-size="csPageSize"
            :item-count="csTotal"
            simple
            size="small"
            @update:page="loadList"
          />
        </div>
      </NSpin>
    </div>

    <!-- 右侧详情工作区 -->
    <div
      class="rounded-8px border border-slate-200/90 bg-white p-14px lg:col-span-8 dark:border-slate-700/80 dark:bg-slate-900/30"
    >
      <NSpin :show="detailLoading">
        <template v-if="detail">
          <div
            class="flex flex-wrap items-start justify-between gap-10px border-b border-slate-200/80 pb-12px dark:border-slate-700"
          >
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-8px">
                <span class="font-semibold text-16px text-slate-800 dark:text-slate-100">
                  {{ detail.codeSet.codeSetName }}
                </span>
                <NTag size="small" type="primary" :bordered="false" class="font-mono">
                  {{ detail.codeSet.codeSetCode }} · V{{ detail.codeSet.majorVer }}.{{ detail.codeSet.minorVer }}
                </NTag>
                <NTag size="small" :bordered="false" :type="STD_STATUS_TAG_MAP[detail.codeSet.status] || 'default'">
                  {{ detail.codeSet.status }}
                </NTag>
                <NTag
                  v-if="detail.activeOrderId"
                  size="small"
                  :bordered="false"
                  :type="detail.activeOrderStatus === 'RETURNED' ? 'error' : 'warning'"
                >
                  {{
                    detail.activeOrderStatus === 'RETURNED' ? '审批退回待修改' : `审批中 · ${detail.activeOrderStage}`
                  }}
                </NTag>
              </div>
              <div class="mt-8px flex flex-wrap items-center gap-6px text-11px">
                <NTag size="tiny" :bordered="false">文号：{{ detail.codeSet.stdRef || '未填' }}</NTag>
                <NTag size="tiny" :bordered="false">级别：{{ detail.codeSet.stdLevel }}</NTag>
                <NTag size="tiny" type="info" :bordered="false">
                  转码：{{ detail.codeSet.transcodeMode }} (阈值 {{ detail.codeSet.lookupThreshold }})
                </NTag>
                <NTag size="tiny" :bordered="false">
                  未命中：{{ detail.codeSet.unmatchedDefaultPolicy
                  }}{{ detail.codeSet.fallbackCodeValue ? ` · 兜底 ${detail.codeSet.fallbackCodeValue}` : '' }}
                </NTag>
              </div>
              <div v-if="detail.codeSet.description" class="mt-6px text-12px text-slate-500 dark:text-slate-300">
                {{ detail.codeSet.description }}
              </div>
            </div>

            <NSpace size="small">
              <template v-if="detail.activeOrderStatus === 'PENDING' && detail.activeOrderId">
                <NButton size="small" type="warning" secondary @click="emit('viewOrder', detail.activeOrderId)">
                  查看审批进度
                </NButton>
              </template>
              <template v-else>
                <NButton size="small" @click="openEditCodeSet">
                  {{ detail.codeSet.status === '标准' ? '发起变更审批' : '编辑属性' }}
                </NButton>
                <NButton
                  v-if="detail.codeSet.status === '原始' && !detail.activeOrderId"
                  size="small"
                  type="primary"
                  @click="handleSubmitApproval"
                >
                  提交 541 审批
                </NButton>
                <NButton
                  v-if="detail.activeOrderStatus === 'RETURNED' && detail.activeOrderId"
                  size="small"
                  type="error"
                  secondary
                  @click="emit('viewOrder', detail.activeOrderId)"
                >
                  查看退回单
                </NButton>
                <NButton
                  v-if="detail.codeSet.status === '标准' && !detail.activeOrderId"
                  size="small"
                  type="warning"
                  secondary
                  @click="
                    deprecateReason = '';
                    deprecateError = '';
                    deprecateShow = true;
                  "
                >
                  发起废止
                </NButton>
                <NPopconfirm
                  v-if="detail.codeSet.status !== '标准' && !detail.activeOrderId"
                  @positive-click="handleDeleteCodeSet"
                >
                  <template #trigger>
                    <NButton size="small" type="error" quaternary>删除</NButton>
                  </template>
                  确认删除该草稿态代码集及其所有码值？
                </NPopconfirm>
              </template>
            </NSpace>
          </div>

          <NTabs type="line" size="small" class="mt-8px">
            <NTabPane name="items" :tab="`码值明细 (${detail.codeSet.itemCount ?? itemTotal})`">
              <div class="mb-8px flex flex-wrap items-center justify-between gap-8px">
                <div class="flex flex-wrap items-center gap-8px">
                  <NRadioGroup v-model:value="viewMode" size="small">
                    <NRadioButton value="flat">平铺视图</NRadioButton>
                    <NRadioButton value="tree">树形层级视图</NRadioButton>
                  </NRadioGroup>
                  <NInput
                    v-model:value="itemKeyword"
                    size="small"
                    clearable
                    placeholder="搜索码值 / 中文含义 / 简称..."
                    class="!w-220px"
                    @keyup.enter="handleItemSearch"
                    @clear="handleItemSearch"
                  />
                  <NButton size="small" secondary @click="handleItemSearch">检索</NButton>
                </div>
                <NButton size="small" type="primary" secondary @click="openCreateItem">新增码值</NButton>
              </div>

              <NSpin :show="itemsLoading">
                <div class="overflow-x-auto rounded-6px border border-slate-200 dark:border-slate-700">
                  <NTable size="small" :bordered="false" :single-line="false">
                    <thead>
                      <tr>
                        <th class="w-54px text-center">序号</th>
                        <th class="w-140px">码值</th>
                        <th>中文含义 / 路径</th>
                        <th class="w-110px">简称 / 英文</th>
                        <th class="w-130px">状态与历史继任</th>
                        <th class="w-110px">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(row, idx) in displayRows" :key="String(row.item.itemId)">
                        <td class="text-center font-mono text-12px text-slate-400 tabular-nums">
                          {{ (itemPageNum - 1) * itemPageSize + idx + 1 }}
                        </td>
                        <td class="font-mono font-semibold text-13px">
                          <span :style="{ paddingLeft: `${row.depth * 14}px` }">
                            {{ row.depth > 0 ? '└ ' : '' }}{{ row.item.codeValue }}
                          </span>
                        </td>
                        <td>
                          <div class="font-medium text-13px">{{ row.item.codeName }}</div>
                          <div
                            v-if="row.item.fullPath && row.item.fullPath !== row.item.codeName"
                            class="text-11px text-slate-400"
                          >
                            {{ row.item.fullPath }}
                          </div>
                        </td>
                        <td class="text-12px text-slate-500">
                          {{ row.item.shortName || '-' }}
                          <div v-if="row.item.enName" class="text-11px text-slate-400">{{ row.item.enName }}</div>
                        </td>
                        <td>
                          <NTag
                            size="tiny"
                            :bordered="false"
                            :type="row.item.validFlag === '1' ? 'success' : 'warning'"
                          >
                            {{ row.item.validFlag === '1' ? '现行有效' : '历史废止' }}
                          </NTag>
                          <div v-if="row.item.successorCode" class="mt-2px font-mono text-11px text-amber-600">
                            继任 → {{ row.item.successorCode }}
                          </div>
                        </td>
                        <td>
                          <NSpace size="small">
                            <NButton size="tiny" quaternary type="primary" @click="openEditItem(row.item)">
                              编辑
                            </NButton>
                            <NPopconfirm @positive-click="handleDeleteItem(row.item.itemId)">
                              <template #trigger>
                                <NButton size="tiny" quaternary type="error">删除</NButton>
                              </template>
                              确认删除码值 {{ row.item.codeValue }}？
                            </NPopconfirm>
                          </NSpace>
                        </td>
                      </tr>
                    </tbody>
                  </NTable>
                  <NEmpty
                    v-if="!itemsLoading && displayRows.length === 0"
                    description="暂无匹配的码值数据"
                    class="py-24px"
                  />
                </div>

                <div
                  v-if="itemTotal > 0"
                  class="mt-10px flex flex-wrap items-center justify-between gap-8px text-12px text-slate-500"
                >
                  <span>
                    显示第
                    <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">
                      {{ (itemPageNum - 1) * itemPageSize + 1 }}
                    </b>
                    -
                    <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">
                      {{ Math.min(itemPageNum * itemPageSize, itemTotal) }}
                    </b>
                    条，共
                    <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ itemTotal }}</b>
                    条
                  </span>
                  <NPagination
                    v-model:page="itemPageNum"
                    v-model:page-size="itemPageSize"
                    :item-count="itemTotal"
                    :page-sizes="[20, 50, 100]"
                    show-size-picker
                    show-quick-jumper
                    size="small"
                    @update:page="() => loadCodeItems()"
                    @update:page-size="handleItemPageSizeChange"
                  />
                </div>
              </NSpin>
            </NTabPane>

            <NTabPane name="refs" :tab="`引用数据元影响清单 (${detail.referencingElements.length})`">
              <NAlert type="info" :bordered="false" class="mb-10px text-12px">
                GA/DSJ 201 升版级联规则：当本代码集经 GA/T 541 审批发布新版本时，下列所有引用数据元的版本号后缀
                <b>(x)</b>
                将自动级联更新；存在引用时本代码集严禁物理删除。
              </NAlert>
              <div
                v-if="detail.referencingElements.length > 0"
                class="overflow-x-auto rounded-6px border border-slate-200 dark:border-slate-700"
              >
                <NTable size="small" :bordered="false">
                  <thead>
                    <tr>
                      <th>内部标识符</th>
                      <th>数据元中文名</th>
                      <th>标识符</th>
                      <th>
                        <div class="inline-flex items-center gap-4px">
                          <span>当前版本 m.n.(x)</span>
                          <NTooltip trigger="hover" :style="{ maxWidth: '280px' }">
                            <template #trigger>
                              <span
                                class="inline-flex h-14px w-14px cursor-help items-center justify-center rounded-full border border-slate-300 font-normal text-10px text-slate-400 dark:border-slate-600"
                              >
                                ?
                              </span>
                            </template>
                            <div class="text-12px leading-relaxed">
                              GA/DSJ 201 规范：m.n 为数据元自身版本，括号内 (x)
                              为所引用代码集的版本号；本代码集发布新版本后，(x) 将自动级联更新。
                            </div>
                          </NTooltip>
                        </div>
                      </th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="de in detail.referencingElements" :key="String(de.deId)">
                      <td class="font-mono font-semibold text-primary">{{ de.internalId }}</td>
                      <td class="font-medium">{{ de.cnName }}</td>
                      <td class="font-mono">{{ de.identifier }}</td>
                      <td class="font-mono">V{{ de.versionLabel }}</td>
                      <td>
                        <NTag size="tiny" :bordered="false" :type="STD_STATUS_TAG_MAP[de.status] || 'default'">
                          {{ de.status }}
                        </NTag>
                      </td>
                    </tr>
                  </tbody>
                </NTable>
              </div>
              <NEmpty v-else description="当前暂无数据元引用该代码集" class="py-24px" />
            </NTabPane>
          </NTabs>
        </template>
        <NEmpty v-else description="请从左侧选择一个标准代码集查看详情" class="py-48px" />
      </NSpin>
    </div>

    <!-- 代码集主档弹窗 -->
    <NModal v-model:show="csModalShow" preset="card" title="维护标准代码集（全属性零删减）" class="w-760px">
      <div class="flex-col gap-10px">
        <div
          v-if="csBannerError"
          role="alert"
          aria-live="assertive"
          class="rounded-6px border border-rose-300 bg-rose-50 px-12px py-8px text-12px font-medium text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {{ csBannerError }}
        </div>
        <div class="grid grid-cols-2 gap-10px">
          <NFormItem
            label="代码集唯一编码"
            required
            :validation-status="csCodeError ? 'error' : undefined"
            :feedback="csCodeError || undefined"
            :show-feedback="Boolean(csCodeError)"
          >
            <NInput
              ref="csCodeInputRef"
              v-model:value="csForm.codeSetCode"
              :status="csCodeError ? 'error' : undefined"
              placeholder="如 GB_T_2261_1 或 EXT_CASE_TYPE"
              size="small"
            />
          </NFormItem>
          <NFormItem
            label="代码集中文名"
            required
            :validation-status="csNameError ? 'error' : undefined"
            :feedback="csNameError || undefined"
            :show-feedback="Boolean(csNameError)"
          >
            <NInput
              ref="csNameInputRef"
              v-model:value="csForm.codeSetName"
              :status="csNameError ? 'error' : undefined"
              placeholder="请输入代码集中文名称"
              size="small"
            />
          </NFormItem>
          <NFormItem label="标准文号" :show-feedback="false">
            <NInput v-model:value="csForm.stdRef" placeholder="如 GB/T 2261.1-2003" size="small" />
          </NFormItem>
          <NFormItem label="关联标准依据文档" :show-feedback="false">
            <NSelect
              v-model:value="csForm.docId"
              :options="docs.map(d => ({ label: `${d.docCode} · ${d.docName}`, value: d.docId }))"
              clearable
              filterable
              size="small"
            />
          </NFormItem>
          <NFormItem label="标准级别" :show-feedback="false">
            <NSelect
              v-model:value="csForm.stdLevel"
              :options="[
                { label: '国标 GB', value: 'GB' },
                { label: '公安行标 GA', value: 'GA' },
                { label: '政法专标 ZFW', value: 'ZFW' },
                { label: '地方标准 DB', value: 'DB' },
                { label: '平台扩展 EXT', value: 'EXT' }
              ]"
              size="small"
            />
          </NFormItem>
          <NFormItem label="码表结构类型" :show-feedback="false">
            <NSelect
              v-model:value="csForm.structureType"
              :options="[
                { label: '平铺枚举 (FLAT)', value: 'FLAT' },
                { label: '树形层级 (TREE)', value: 'TREE' }
              ]"
              size="small"
            />
          </NFormItem>
          <NFormItem label="长度约束规则" :show-feedback="false">
            <NInput v-model:value="csForm.codeLengthRule" placeholder="如 c1 / c2 / c6" size="small" />
          </NFormItem>
          <NFormItem label="自适应维表阈值" :show-feedback="false">
            <NInputNumber v-model:value="csForm.lookupThreshold" :min="5" :max="1000" size="small" class="w-full" />
          </NFormItem>
          <NFormItem label="转码编译模式（痛点2双引擎）" class="col-span-2" :show-feedback="false">
            <NSelect v-model:value="csForm.transcodeMode" :options="transcodeModeOptions" size="small" />
          </NFormItem>
          <NFormItem label="未命中默认处置（痛点4三态）" :show-feedback="false">
            <NSelect v-model:value="csForm.unmatchedDefaultPolicy" :options="unmatchedPolicyOptions" size="small" />
          </NFormItem>
          <NFormItem label="兜底标准码值（可选）" :show-feedback="false">
            <NInput v-model:value="csForm.fallbackCodeValue" placeholder="如 9 或 99" size="small" />
          </NFormItem>
          <NFormItem label="提交机构 (A3)" :show-feedback="false">
            <NInput v-model:value="csForm.submitOrg" size="small" />
          </NFormItem>
          <NFormItem label="归口管理单位" :show-feedback="false">
            <NInput v-model:value="csForm.ownerOrg" size="small" />
          </NFormItem>
          <NFormItem label="生效日期" :show-feedback="false">
            <NInput v-model:value="csForm.effectiveFrom" placeholder="YYYY-MM-DD" size="small" />
          </NFormItem>
          <NFormItem label="失效日期" :show-feedback="false">
            <NInput v-model:value="csForm.effectiveTo" placeholder="YYYY-MM-DD" size="small" />
          </NFormItem>
          <NFormItem label="口径说明" class="col-span-2" :show-feedback="false">
            <NInput v-model:value="csForm.description" type="textarea" :rows="2" size="small" />
          </NFormItem>
          <NFormItem
            v-if="csForm.status === '标准'"
            label="GA/T 541 变更理由"
            required
            class="col-span-2"
            :validation-status="csReasonError ? 'error' : undefined"
            :feedback="csReasonError || undefined"
            :show-feedback="Boolean(csReasonError)"
          >
            <NInput
              ref="csReasonInputRef"
              v-model:value="csForm.changeReason"
              :status="csReasonError ? 'error' : undefined"
              placeholder="请输入标准变更理由"
              size="small"
            />
          </NFormItem>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="csModalShow = false">取消</NButton>
          <NButton v-if="csForm.status !== '标准'" size="small" :loading="csSaving" @click="handleSaveCodeSet(false)">
            暂存草稿
          </NButton>
          <NButton size="small" type="primary" :loading="csSaving" @click="handleSaveCodeSet(true)">
            {{ csForm.status === '标准' ? '提交 Staging 变更审批' : '保存并提交审批' }}
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 码值明细弹窗 -->
    <NModal v-model:show="itemModalShow" preset="card" title="维护码值明细（含树形父级与历史废止继任）" class="w-600px">
      <div class="flex-col gap-10px">
        <div
          v-if="itemBannerError"
          role="alert"
          aria-live="assertive"
          class="rounded-6px border border-rose-300 bg-rose-50 px-12px py-8px text-12px font-medium text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {{ itemBannerError }}
        </div>
        <div class="grid grid-cols-2 gap-10px">
          <NFormItem
            label="标准码值"
            required
            :validation-status="codeValueError ? 'error' : undefined"
            :feedback="codeValueError || undefined"
            :show-feedback="Boolean(codeValueError)"
          >
            <NInput
              ref="codeValueInputRef"
              v-model:value="itemForm.codeValue"
              :status="codeValueError ? 'error' : undefined"
              placeholder="请输入标准码值，如 1 / 01"
              size="small"
            />
          </NFormItem>
          <NFormItem
            label="中文含义"
            required
            :validation-status="codeNameError ? 'error' : undefined"
            :feedback="codeNameError || undefined"
            :show-feedback="Boolean(codeNameError)"
          >
            <NInput
              ref="codeNameInputRef"
              v-model:value="itemForm.codeName"
              :status="codeNameError ? 'error' : undefined"
              placeholder="请输入码值中文含义"
              size="small"
            />
          </NFormItem>
          <NFormItem label="常用简称" :show-feedback="false">
            <NInput v-model:value="itemForm.shortName" size="small" />
          </NFormItem>
          <NFormItem label="英文名称" :show-feedback="false">
            <NInput v-model:value="itemForm.enName" size="small" />
          </NFormItem>
          <NFormItem
            v-if="detail?.codeSet.structureType === 'TREE'"
            label="父级码值（树形自动防成环）"
            :show-feedback="false"
          >
            <NSelect
              v-model:value="itemForm.parentCodeValue"
              :options="validParentOptions"
              clearable
              filterable
              tag
              placeholder="选择或直接输入父级码值"
              size="small"
            />
          </NFormItem>
          <NFormItem label="排序号" :show-feedback="false">
            <NInputNumber v-model:value="itemForm.sortNum" size="small" class="w-full" />
          </NFormItem>
          <NFormItem label="有效状态" :show-feedback="false">
            <NSelect
              v-model:value="itemForm.validFlag"
              :options="[
                { label: '1 现行有效', value: '1' },
                { label: '0 历史废止（需指定继任归并码）', value: '0' }
              ]"
              size="small"
            />
          </NFormItem>
          <NFormItem v-if="itemForm.validFlag === '0'" label="历史废止继任归并码" :show-feedback="false">
            <NSelect
              v-model:value="itemForm.successorCode"
              :options="validSuccessorOptions"
              clearable
              filterable
              tag
              placeholder="选择或直接输入继任码值"
              size="small"
            />
          </NFormItem>
          <NFormItem label="口径说明" class="col-span-2" :show-feedback="false">
            <NInput v-model:value="itemForm.description" type="textarea" :rows="2" size="small" />
          </NFormItem>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="itemModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="itemSaving" @click="handleSaveItem">保存码值</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 废止确认弹窗 -->
    <NModal v-model:show="deprecateShow" preset="card" title="发起 GA/T 541 代码集废止审批" class="w-480px">
      <div class="flex-col gap-10px">
        <NAlert type="warning" :bordered="false" class="text-12px">
          废止将走精简审批流程（跳过形式审查，直接进入技术评审 → 终审批准），批准后永久保留在历史归档库。
        </NAlert>
        <NInput
          ref="deprecateInputRef"
          v-model:value="deprecateReason"
          type="textarea"
          :rows="3"
          :status="deprecateError ? 'error' : undefined"
          placeholder="请输入废止理由与影响评估..."
        />
        <div
          v-if="deprecateError"
          role="alert"
          aria-live="assertive"
          class="text-12px font-medium text-rose-600 dark:text-rose-400"
        >
          {{ deprecateError }}
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="deprecateShow = false">取消</NButton>
          <NButton size="small" type="warning" @click="handleConfirmDeprecate">提交废止审批</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
