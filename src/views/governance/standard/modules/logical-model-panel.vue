<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchBatchImportPublicItemsToModel,
  fetchCompileModelDdl,
  fetchDeleteStdLogicalModel,
  fetchDeleteStdModelField,
  fetchFixModelLinkWithPairs,
  fetchSaveStdLogicalModel,
  fetchSaveStdModelField,
  fetchStdDataElements,
  fetchStdLogicalModelDetail,
  fetchStdLogicalModelPage,
  fetchStdPublicItems,
  fetchStdQualifiers
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useOrgCategoryTree } from '@/hooks/business/org-category';
import { MATCH_MODE_OPTIONS, MODEL_DDL_DIALECT_OPTIONS, MODEL_STATUS_OPTIONS } from '../components/std-constants';

defineOptions({ name: 'LogicalModelPanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();
const router = useRouter();
const { hasAuth } = useAuth();
const { resolveName: resolveOrgCategoryName } = useOrgCategoryTree(true);
const canEditModel = computed(() => hasAuth(['governance:standard:add', 'governance:standard:edit']));
const canRemoveModel = computed(() => hasAuth('governance:standard:remove'));

const loadingModels = ref(false);
const loadingDetail = ref(false);
const fixingLinkWith = ref(false);
const keyword = ref('');
const filterLayer = ref<string | null>(null);
const modelPageNum = ref(1);
const modelPageSize = ref(15);
const modelTotal = ref(0);
const models = ref<Api.GovernanceStandard.StdLogicalModel[]>([]);
const selectedModelId = ref<CommonType.IdType | null>(null);
const detail = ref<Api.GovernanceStandard.StdLogicalModelDetail | null>(null);
const fieldKeyword = ref('');
const fieldPageNum = ref(1);
const fieldPageSize = ref(20);

const filteredFields = computed(() => {
  const list = detail.value?.fields || [];
  const q = fieldKeyword.value.trim().toLowerCase();
  if (!q) return list;
  return list.filter(
    f =>
      f.field.itemName?.toLowerCase().includes(q) ||
      f.field.itemIdent?.toLowerCase().includes(q) ||
      f.field.sjxbh?.toLowerCase().includes(q) ||
      f.deCnName?.toLowerCase().includes(q) ||
      f.deInternalId?.toLowerCase().includes(q) ||
      f.codeSetCode?.toLowerCase().includes(q)
  );
});

const pagedFields = computed(() => {
  const start = (fieldPageNum.value - 1) * fieldPageSize.value;
  return filteredFields.value.slice(start, start + fieldPageSize.value);
});

watch(
  () => filteredFields.value.length,
  len => {
    const maxPage = Math.max(1, Math.ceil(len / fieldPageSize.value));
    if (fieldPageNum.value > maxPage) fieldPageNum.value = maxPage;
  }
);

function handleFieldKeywordUpdate() {
  fieldPageNum.value = 1;
}

function handleFieldPageSizeChange(size: number) {
  fieldPageSize.value = size;
  fieldPageNum.value = 1;
}

function launchModelIntegration() {
  if (!detail.value?.model) return;
  router.push({
    path: '/integration/jobs',
    query: {
      action: 'create',
      modelId: String(detail.value.model.modelId),
      jobName: `${detail.value.model.modelName} 标化落库接入`
    }
  });
}

const deList = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const dqList = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const publicItems = ref<Api.GovernanceStandard.StdPublicItemVo[]>([]);
const dictsLoaded = ref(false);

// 主档弹窗
const modelModalShow = ref(false);
const savingModel = ref(false);
const modelForm = reactive<{
  modelId: CommonType.IdType | null;
  modelCode: string;
  modelName: string;
  businessDomain: string;
  orgLayerCode: string;
  refStandards: string;
  versionLabel: string;
  status: string;
  ownerOrg: string;
  description: string;
}>({
  modelId: null,
  modelCode: '',
  modelName: '',
  businessDomain: '',
  orgLayerCode: 'RESOURCE',
  refStandards: '',
  versionLabel: '1.0',
  status: 'DRAFT',
  ownerOrg: '湖南省公安厅科信总队',
  description: ''
});

// 字段弹窗
const fieldModalShow = ref(false);
const savingField = ref(false);
const fieldForm = reactive<{
  fieldId: CommonType.IdType | null;
  deId: CommonType.IdType | null;
  dqIdsJson: CommonType.IdType[];
  customItemIdent: string;
  isNotNull: '0' | '1';
  isMulti: '0' | '1';
  multiSep: string;
  constraintDesc: string;
  isQuery: '0' | '1';
  isSubscribe: '0' | '1';
  matchModesJson: string[];
  description: string;
  sortNum: number | null;
}>({
  fieldId: null,
  deId: null,
  dqIdsJson: [],
  customItemIdent: '',
  isNotNull: '0',
  isMulti: '0',
  multiSep: ';',
  constraintDesc: '',
  isQuery: '0',
  isSubscribe: '0',
  matchModesJson: ['01'],
  description: '',
  sortNum: null
});

// 批量引入公共数据项弹窗
const importModalShow = ref(false);
const importingItems = ref(false);
const selectedPublicItemIds = ref<CommonType.IdType[]>([]);

// 四方言 DDL 抽屉
const ddlDrawerShow = ref(false);
const compilingDdl = ref(false);
const ddlDialect = ref('postgres');
const includeGa240 = ref(true);
const includeDualTrack = ref(true);
const ddlResult = ref<Api.GovernanceStandard.ModelDdlCompileResult | null>(null);

const deOptions = computed(() =>
  deList.value.map(de => ({ label: `${de.internalId} · ${de.cnName} (${de.identifier})`, value: de.deId }))
);
const dqOptions = computed(() =>
  dqList.value.map(dq => ({ label: `${dq.internalId} · ${dq.cnName} (${dq.identifier})`, value: dq.dqId }))
);
const publicItemOptions = computed(() =>
  publicItems.value.map(pi => ({
    label: `${pi.item.itemCode} · ${pi.item.itemName} (${pi.item.itemIdent})`,
    value: pi.item.itemId
  }))
);

async function loadDicts() {
  if (dictsLoaded.value) return;
  const [deRes, dqRes, piRes] = await Promise.all([
    fetchStdDataElements(),
    fetchStdQualifiers(),
    fetchStdPublicItems()
  ]);
  if (!deRes.error && deRes.data) deList.value = deRes.data;
  if (!dqRes.error && dqRes.data) dqList.value = dqRes.data;
  if (!piRes.error && piRes.data) publicItems.value = piRes.data;
  dictsLoaded.value = true;
}

async function reload() {
  loadingModels.value = true;
  try {
    const res = await fetchStdLogicalModelPage({
      keyword: keyword.value.trim() || undefined,
      orgLayerCode: filterLayer.value || undefined,
      pageNum: modelPageNum.value,
      pageSize: modelPageSize.value
    });
    if (!res.error && res.data) {
      models.value = res.data.rows || [];
      modelTotal.value = Number(res.data.total || 0);
      if (selectedModelId.value && !models.value.some(m => String(m.modelId) === String(selectedModelId.value))) {
        selectedModelId.value = null;
        detail.value = null;
      }
      if (!selectedModelId.value && models.value.length > 0) {
        await selectModel(models.value[0].modelId);
      } else if (selectedModelId.value) {
        await selectModel(selectedModelId.value);
      }
    }
  } finally {
    loadingModels.value = false;
  }
}

function handleSearch() {
  modelPageNum.value = 1;
  reload();
}

let keywordTimer: ReturnType<typeof setTimeout> | null = null;
function handleKeywordInput() {
  if (keywordTimer) clearTimeout(keywordTimer);
  keywordTimer = setTimeout(handleSearch, 280);
}
onBeforeUnmount(() => {
  if (keywordTimer) clearTimeout(keywordTimer);
});

const MODEL_STATUS_META: Record<string, { label: string; dot: string }> = {
  DRAFT: { label: '草稿', dot: '#94A3B8' },
  PUBLISHED: { label: '已发布', dot: '#16A34A' },
  DEPRECATED: { label: '已废止', dot: '#DC2626' }
};
function modelStatusMeta(status?: string) {
  return MODEL_STATUS_META[status || ''] || { label: status || '-', dot: '#94A3B8' };
}
const modelStatusOptions = MODEL_STATUS_OPTIONS.map(o => ({ ...o, label: modelStatusMeta(o.value).label }));

async function selectModel(modelId: CommonType.IdType) {
  const isModelChanged = String(selectedModelId.value) !== String(modelId);
  selectedModelId.value = modelId;
  if (isModelChanged) {
    fieldKeyword.value = '';
    fieldPageNum.value = 1;
  }
  loadingDetail.value = true;
  try {
    const res = await fetchStdLogicalModelDetail(modelId);
    if (!res.error && res.data) {
      detail.value = res.data;
    }
  } finally {
    loadingDetail.value = false;
  }
}

function openCreateModel() {
  modelForm.modelId = null;
  modelForm.modelCode = '';
  modelForm.modelName = '';
  modelForm.businessDomain = '治安人口';
  modelForm.orgLayerCode = 'RESOURCE';
  modelForm.refStandards = 'GA/DSJ 201-2019, GA/DSJ 230-2019';
  modelForm.versionLabel = '1.0';
  modelForm.status = 'DRAFT';
  modelForm.ownerOrg = '湖南省公安厅科信总队';
  modelForm.description = '';
  modelModalShow.value = true;
}

function openEditModel(m: Api.GovernanceStandard.StdLogicalModel) {
  modelForm.modelId = m.modelId;
  modelForm.modelCode = m.modelCode;
  modelForm.modelName = m.modelName;
  modelForm.businessDomain = m.businessDomain || '';
  modelForm.orgLayerCode = m.orgLayerCode || 'RESOURCE';
  modelForm.refStandards = m.refStandards || '';
  modelForm.versionLabel = m.versionLabel || '1.0';
  modelForm.status = m.status || 'DRAFT';
  modelForm.ownerOrg = m.ownerOrg || '';
  modelForm.description = m.description || '';
  modelModalShow.value = true;
}

async function handleSaveModel() {
  if (!modelForm.modelCode.trim() || !modelForm.modelName.trim()) {
    window.$message?.warning('请填写模型编码与中文名称');
    return;
  }
  savingModel.value = true;
  try {
    const res = await fetchSaveStdLogicalModel({ ...modelForm });
    if (!res.error && res.data) {
      window.$message?.success('逻辑模型已保存');
      modelModalShow.value = false;
      selectedModelId.value = res.data.modelId;
      await reload();
      emit('changed');
    }
  } finally {
    savingModel.value = false;
  }
}

const modelMoreOptions = computed(() => [
  { label: '基于模型发起接入', key: 'integrate' },
  ...(canEditModel.value ? [{ label: '编辑模型信息', key: 'edit' }] : []),
  ...(canRemoveModel.value
    ? [
        { type: 'divider', key: 'd1' },
        { label: '删除模型', key: 'delete' }
      ]
    : [])
]);

function handleModelMoreSelect(key: string) {
  const model = detail.value?.model;
  if (!model) return;
  if (key === 'integrate') launchModelIntegration();
  else if (key === 'edit') openEditModel(model);
  else if (key === 'delete') {
    window.$dialog?.warning({
      title: '删除逻辑模型',
      content: `确认删除「${model.modelName}」及其全部字段？此操作不可恢复。`,
      positiveText: '删除',
      negativeText: '取消',
      onPositiveClick: () => handleDeleteModel(model.modelId)
    });
  }
}

async function handleDeleteModel(modelId: CommonType.IdType) {
  const res = await fetchDeleteStdLogicalModel(modelId);
  if (!res.error) {
    window.$message?.success('逻辑模型已删除');
    if (String(selectedModelId.value) === String(modelId)) {
      selectedModelId.value = null;
      detail.value = null;
    }
    await reload();
    emit('changed');
  }
}

async function openCreateField() {
  if (!selectedModelId.value) return;
  await loadDicts();
  fieldForm.fieldId = null;
  fieldForm.deId = deList.value[0]?.deId ?? null;
  fieldForm.dqIdsJson = [];
  fieldForm.customItemIdent = '';
  fieldForm.isNotNull = '0';
  fieldForm.isMulti = '0';
  fieldForm.multiSep = ';';
  fieldForm.constraintDesc = '';
  fieldForm.isQuery = '0';
  fieldForm.isSubscribe = '0';
  fieldForm.matchModesJson = ['01'];
  fieldForm.description = '';
  fieldForm.sortNum = null;
  fieldModalShow.value = true;
}

async function openEditField(ef: Api.GovernanceStandard.EnrichedModelField) {
  await loadDicts();
  const f = ef.field;
  fieldForm.fieldId = f.fieldId;
  fieldForm.deId = f.deId;
  fieldForm.dqIdsJson = [...(f.dqIdsJson || [])];
  fieldForm.customItemIdent = f.customIdentFlag === '1' ? f.itemIdent : '';
  fieldForm.isNotNull = f.isNotNull || '0';
  fieldForm.isMulti = f.isMulti || '0';
  fieldForm.multiSep = f.multiSep || ';';
  fieldForm.constraintDesc = f.constraintDesc || '';
  fieldForm.isQuery = f.isQuery || '0';
  fieldForm.isSubscribe = f.isSubscribe || '0';
  fieldForm.matchModesJson = f.matchModesJson?.length ? [...f.matchModesJson] : ['01'];
  fieldForm.description = f.description || '';
  fieldForm.sortNum = f.sortNum;
  fieldModalShow.value = true;
}

async function handleSaveField() {
  const modelId = selectedModelId.value;
  if (!modelId || !fieldForm.deId) {
    window.$message?.warning('请选择关联标准数据元');
    return;
  }
  savingField.value = true;
  try {
    const res = await fetchSaveStdModelField({
      ...fieldForm,
      modelId
    });
    if (!res.error) {
      window.$message?.success(
        fieldForm.fieldId ? '字段已更新（更换数据元时已重新核发数据项编码）' : '字段已添加并核发数据项编码'
      );
      fieldModalShow.value = false;
      await selectModel(modelId);
      await reload();
      emit('changed');
    }
  } finally {
    savingField.value = false;
  }
}

async function handleDeleteField(fieldId: CommonType.IdType) {
  const modelId = selectedModelId.value;
  const res = await fetchDeleteStdModelField(fieldId);
  if (!res.error && modelId) {
    window.$message?.success('字段已移除');
    await selectModel(modelId);
    await reload();
    emit('changed');
  }
}

async function openImportPublicItems() {
  await loadDicts();
  selectedPublicItemIds.value = [];
  importModalShow.value = true;
}

async function handleBatchImport() {
  const modelId = selectedModelId.value;
  if (!modelId || selectedPublicItemIds.value.length === 0) {
    window.$message?.warning('请至少勾选一个公共数据项');
    return;
  }
  importingItems.value = true;
  try {
    const res = await fetchBatchImportPublicItemsToModel(modelId, selectedPublicItemIds.value);
    if (!res.error && res.data) {
      detail.value = res.data;
      importModalShow.value = false;
      window.$message?.success(`已批量引入 ${selectedPublicItemIds.value.length} 个公共数据项并核发数据项编码`);
      await reload();
      emit('changed');
    }
  } finally {
    importingItems.value = false;
  }
}

async function handleFixLinkWith() {
  const modelId = selectedModelId.value;
  if (!modelId) return;
  fixingLinkWith.value = true;
  try {
    const res = await fetchFixModelLinkWithPairs(modelId);
    if (!res.error && res.data) {
      detail.value = res.data;
      window.$message?.success('已补齐缺失的强关联字段并调整为相邻顺序');
      await reload();
      emit('changed');
    }
  } finally {
    fixingLinkWith.value = false;
  }
}

async function openCompileDdl() {
  ddlDrawerShow.value = true;
  await runCompileDdl();
}

async function runCompileDdl() {
  const modelId = selectedModelId.value;
  if (!modelId) return;
  compilingDdl.value = true;
  try {
    const res = await fetchCompileModelDdl(modelId, {
      dialect: ddlDialect.value,
      includeGa240CommonCols: includeGa240.value,
      includeDualTrackCols: includeDualTrack.value
    });
    if (!res.error && res.data) {
      ddlResult.value = res.data;
    }
  } finally {
    compilingDdl.value = false;
  }
}

async function copyDdlSql() {
  if (!ddlResult.value?.ddlSql) return;
  await navigator.clipboard.writeText(ddlResult.value.ddlSql);
  window.$message?.success('建表语句已复制到剪贴板');
}

const fieldColumns = computed<DataTableColumns<Api.GovernanceStandard.EnrichedModelField>>(() => [
  {
    title: '序号',
    key: 'index',
    width: 56,
    align: 'center',
    render: (_r, rowIndex) =>
      h(
        'span',
        { class: 'dict-muted font-mono text-12px tabular-nums' },
        (fieldPageNum.value - 1) * fieldPageSize.value + rowIndex + 1
      )
  },
  {
    title: '数据项名称 / 物理列名',
    key: 'itemName',
    minWidth: 200,
    render: r =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h('div', { class: 'flex items-center gap-6px' }, [
          h('span', { class: 'font-semibold text-13px' }, r.field.itemName),
          r.field.isNotNull === '1'
            ? h(NTag, { size: 'tiny', type: 'warning', bordered: false }, { default: () => '非空' })
            : null
        ]),
        h('span', { class: 'font-mono text-12px text-primary' }, r.field.itemIdent)
      ])
  },
  {
    title: '数据项编码',
    key: 'sjxbh',
    width: 195,
    render: r => h('span', { class: 'dict-muted font-mono text-12px' }, r.field.sjxbh || '-')
  },
  {
    title: '绑定标准（限定词 / 数据元 / 代码集）',
    key: 'std',
    minWidth: 210,
    render: r =>
      h('div', { class: 'flex flex-wrap gap-4px' }, [
        ...r.dqNames.map((n, i) =>
          h(
            NTag,
            { size: 'tiny', type: 'info', bordered: false, key: i },
            { default: () => `${r.dqInternalIds[i]} ${n}` }
          )
        ),
        h(
          NTag,
          { size: 'tiny', type: 'primary', bordered: false },
          { default: () => `${r.deInternalId || ''} ${r.deCnName || ''}` }
        ),
        r.codeSetCode
          ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, { default: () => r.codeSetCode })
          : null,
        r.normFlag === '1'
          ? h(
              NTag,
              { size: 'tiny', type: 'warning', bordered: false },
              { default: () => `双轨归一 ${r.normCode || ''}` }
            )
          : null
      ])
  },
  {
    title: '类型 / 格式',
    key: 'dataType',
    width: 120,
    render: r => h('span', { class: 'font-mono text-12px' }, `${r.dataType || '-'} (${r.dataFormat || '-'})`)
  },
  ...(canEditModel.value || canRemoveModel.value
    ? [
        {
          title: '操作',
          key: 'actions',
          width: 120,
          render: (r: Api.GovernanceStandard.EnrichedModelField) =>
            h(NSpace, { size: 4 }, () => [
              canEditModel.value
                ? h(
                    NButton,
                    { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEditField(r) },
                    { default: () => '编辑' }
                  )
                : null,
              canRemoveModel.value
                ? h(
                    NPopconfirm,
                    { onPositiveClick: () => handleDeleteField(r.field.fieldId) },
                    {
                      trigger: () =>
                        h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '移除' }),
                      default: () => '确认移除该逻辑模型字段？'
                    }
                  )
                : null
            ])
        }
      ]
    : [])
]);

onMounted(async () => {
  await reload();
});

defineExpose({ reload, openCreateModel });
</script>

<template>
  <div class="grid grid-cols-1 items-start gap-12px xl:grid-cols-12">
    <!-- 左侧：逻辑模型目录 -->
    <aside class="dict-subpanel flex-col-stretch overflow-hidden xl:col-span-4">
      <div class="dict-subpanel-head">
        <div class="flex items-center gap-6px">
          <span class="text-13px text-slate-800 font-600 dark:text-slate-100">模型目录</span>
          <span class="dict-count-pill tabular-nums">{{ modelTotal }}</span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-6px px-12px pt-10px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索模型名 / 编码"
          class="min-w-140px flex-1"
          @input="handleKeywordInput"
          @clear="handleSearch"
        >
          <template #prefix>
            <icon-carbon-search class="dict-muted text-14px" />
          </template>
        </NInput>
        <OrgCategorySelect
          v-model:value="filterLayer"
          value-field="code"
          size="small"
          clearable
          placeholder="数据组织分类"
          class="!w-140px"
          @update:value="handleSearch"
        />
      </div>

      <NSpin :show="loadingModels">
        <NScrollbar style="max-height: 540px">
          <div class="flex-col-stretch gap-4px p-8px">
            <button
              v-for="m in models"
              :key="String(m.modelId)"
              type="button"
              class="dict-list-row"
              :class="{ 'is-active': String(selectedModelId) === String(m.modelId) }"
              :aria-pressed="String(selectedModelId) === String(m.modelId)"
              @click="selectModel(m.modelId)"
            >
              <div class="flex items-center justify-between gap-6px">
                <span class="truncate text-13px text-slate-900 font-600 dark:text-slate-100">{{ m.modelName }}</span>
                <span class="dict-muted inline-flex shrink-0 items-center gap-4px text-12px">
                  <span class="h-6px w-6px rounded-full" :style="{ backgroundColor: modelStatusMeta(m.status).dot }" />
                  {{ modelStatusMeta(m.status).label }}
                </span>
              </div>
              <div class="dict-muted mt-4px flex flex-wrap items-center gap-x-6px text-12px">
                <span class="text-primary font-mono">{{ m.modelCode }}</span>
                <span>· {{ resolveOrgCategoryName(m.orgLayerCode, null, '资源库') }}</span>
                <span class="tabular-nums">· {{ m.fieldCount ?? 0 }} 字段</span>
                <span>· v{{ m.versionLabel }}</span>
              </div>
            </button>

            <NEmpty v-if="!loadingModels && models.length === 0" description="暂无逻辑模型" class="py-40px" />
          </div>
        </NScrollbar>
        <div
          v-if="modelTotal > modelPageSize"
          class="flex items-center justify-between gap-6px border-t border-slate-100 px-12px py-8px dark:border-white/8"
        >
          <span class="dict-muted text-12px tabular-nums">共 {{ modelTotal }} 个模型</span>
          <NPagination
            v-model:page="modelPageNum"
            :page-size="modelPageSize"
            :item-count="modelTotal"
            simple
            size="small"
            @update:page="reload"
          />
        </div>
      </NSpin>
    </aside>

    <!-- 右侧：模型字段明细 -->
    <section class="dict-subpanel min-w-0 overflow-hidden xl:col-span-8">
      <NSpin :show="loadingDetail">
        <template v-if="detail">
          <div class="flex flex-wrap items-start justify-between gap-10px px-16px pb-12px pt-14px">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-8px">
                <h2 class="m-0 text-15px text-slate-900 font-600 dark:text-slate-100">{{ detail.model.modelName }}</h2>
                <span class="dict-count-pill font-mono">{{ detail.model.modelCode }}</span>
                <OrgCategoryBadge size="xs" :code="detail.model.orgLayerCode" fallback="资源库" />
                <span class="dict-muted inline-flex items-center gap-4px text-12px">
                  <span
                    class="h-6px w-6px rounded-full"
                    :style="{ backgroundColor: modelStatusMeta(detail.model.status).dot }"
                  />
                  {{ modelStatusMeta(detail.model.status).label }}
                </span>
              </div>
              <p class="dict-muted m-0 mt-4px text-12px leading-18px">
                v{{ detail.model.versionLabel }} · {{ detail.model.businessDomain || '通用域' }}
                <template v-if="detail.model.description">· {{ detail.model.description }}</template>
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-6px">
              <template v-if="canEditModel">
                <NButton size="small" secondary @click="openImportPublicItems">引入公共数据项</NButton>
                <NButton size="small" secondary @click="openCreateField">添加字段</NButton>
              </template>
              <NButton size="small" type="primary" @click="openCompileDdl">生成建表语句</NButton>
              <NDropdown
                trigger="click"
                placement="bottom-end"
                :options="modelMoreOptions"
                @select="handleModelMoreSelect"
              >
                <button type="button" class="dict-action-icon dict-focusable" aria-label="更多操作">
                  <icon-carbon-overflow-menu-horizontal class="text-15px" />
                </button>
              </NDropdown>
            </div>
          </div>

          <div class="px-16px pb-16px">
            <!-- 强关联字段体检 -->
            <div
              v-if="detail.linkWithViolations.length > 0"
              class="mb-12px border border-amber-200 rounded-10px bg-amber-50/70 px-14px py-10px dark:border-amber-500/30 dark:bg-amber-500/8"
              role="status"
            >
              <div class="flex flex-wrap items-center justify-between gap-8px">
                <span class="text-13px text-amber-800 font-600 dark:text-amber-300">
                  {{ detail.linkWithViolations.length }} 项强关联字段未成对或未相邻
                </span>
                <NButton
                  v-if="canEditModel"
                  size="tiny"
                  type="warning"
                  secondary
                  :loading="fixingLinkWith"
                  @click="handleFixLinkWith"
                >
                  一键补齐并调整顺序
                </NButton>
              </div>
              <ul class="m-0 mt-6px flex-col gap-4px p-0">
                <li
                  v-for="(v, i) in detail.linkWithViolations"
                  :key="i"
                  class="flex items-start gap-6px text-12px text-slate-700 dark:text-slate-300"
                >
                  <span
                    class="mt-5px h-6px w-6px shrink-0 rounded-full"
                    :class="v.violationType === 'MISSING_PAIR' ? 'bg-red-500' : 'bg-amber-500'"
                  />
                  <span>
                    <b class="font-600">{{ v.violationType === 'MISSING_PAIR' ? '缺失配对' : '未相邻' }}</b>
                    · {{ v.message }}
                  </span>
                </li>
              </ul>
            </div>
            <div class="dict-filter-bar mb-12px flex flex-wrap items-center justify-between gap-8px">
              <NInput
                v-model:value="fieldKeyword"
                size="small"
                clearable
                placeholder="搜索字段名 / 列名 / 数据项编码 / 数据元"
                class="!w-280px"
                @update:value="handleFieldKeywordUpdate"
              >
                <template #prefix>
                  <icon-carbon-search class="dict-muted text-14px" />
                </template>
              </NInput>
              <div class="flex flex-wrap items-center gap-12px text-12px">
                <span
                  v-if="detail.linkWithViolations.length === 0"
                  class="inline-flex items-center gap-5px text-emerald-700 dark:text-emerald-400"
                >
                  <icon-carbon-checkmark-filled class="text-14px" />
                  强关联字段均已成对且相邻
                </span>
                <span class="dict-muted tabular-nums">
                  共 {{ filteredFields.length }} 个字段
                  <template v-if="fieldKeyword.trim()">（总计 {{ detail.fields.length }}）</template>
                </span>
              </div>
            </div>

            <div class="dict-table-wrap">
              <NDataTable
                size="small"
                striped
                :bordered="false"
                :columns="fieldColumns"
                :data="pagedFields"
                :row-key="r => r.field.fieldId"
                :scroll-x="880"
              />
            </div>

            <div
              v-if="filteredFields.length > 0"
              class="dict-muted mt-12px flex flex-wrap items-center justify-between gap-8px text-12px"
            >
              <span>
                显示第
                <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">
                  {{ (fieldPageNum - 1) * fieldPageSize + 1 }}
                </b>
                -
                <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">
                  {{ Math.min(fieldPageNum * fieldPageSize, filteredFields.length) }}
                </b>
                条，共
                <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ filteredFields.length }}</b>
                个字段
              </span>
              <NPagination
                v-model:page="fieldPageNum"
                v-model:page-size="fieldPageSize"
                :item-count="filteredFields.length"
                :page-sizes="[20, 50, 100]"
                show-size-picker
                show-quick-jumper
                size="small"
                @update:page-size="handleFieldPageSizeChange"
              />
            </div>
          </div>
        </template>
        <NEmpty v-else description="请在左侧选择或新建一个逻辑模型" class="py-80px" />
      </NSpin>
    </section>

    <!-- 新建/编辑逻辑模型主档弹窗 -->
    <NModal
      v-model:show="modelModalShow"
      preset="card"
      :title="modelForm.modelId ? '编辑逻辑模型' : '新建逻辑模型'"
      class="!w-620px"
    >
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 gap-x-12px md:grid-cols-2">
          <NFormItem label="模型编码（建议与物理表名一致）" required>
            <NInput v-model:value="modelForm.modelCode" placeholder="如：dwd_ga_person_base" />
          </NFormItem>
          <NFormItem label="模型中文名称" required>
            <NInput v-model:value="modelForm.modelName" placeholder="如：实有人口标准资源表" />
          </NFormItem>
          <NFormItem label="数据组织分类">
            <OrgCategorySelect
              v-model:value="modelForm.orgLayerCode"
              value-field="code"
              :clearable="false"
              placeholder="选择数据组织分类"
            />
          </NFormItem>
          <NFormItem label="业务主题域 / 警种">
            <NInput v-model:value="modelForm.businessDomain" placeholder="如：治安人口 / 刑侦 / 交管" />
          </NFormItem>
          <NFormItem label="版本号">
            <NInput v-model:value="modelForm.versionLabel" placeholder="1.0" />
          </NFormItem>
          <NFormItem label="模型状态">
            <NSelect v-model:value="modelForm.status" :options="modelStatusOptions" />
          </NFormItem>
          <NFormItem label="责任单位">
            <NInput v-model:value="modelForm.ownerOrg" />
          </NFormItem>
          <NFormItem label="引用标准">
            <NInput v-model:value="modelForm.refStandards" />
          </NFormItem>
        </div>
        <NFormItem label="模型业务说明">
          <NInput v-model:value="modelForm.description" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="modelModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingModel" @click="handleSaveModel">保存模型</NButton>
        </div>
      </template>
    </NModal>

    <!-- 组装/编辑模型字段弹窗 -->
    <NModal
      v-model:show="fieldModalShow"
      preset="card"
      :title="fieldForm.fieldId ? '编辑模型字段' : '添加模型字段'"
      class="!w-640px"
    >
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 gap-x-12px md:grid-cols-2">
          <NFormItem label="关联数据元（更换后将重新核发数据项编码）" required>
            <NSelect v-model:value="fieldForm.deId" filterable :options="deOptions" />
          </NFormItem>
          <NFormItem label="限定词（按选择顺序拼接）">
            <NSelect v-model:value="fieldForm.dqIdsJson" multiple filterable clearable :options="dqOptions" />
          </NFormItem>
          <NFormItem label="自定义标识符（留空自动生成）">
            <NInput v-model:value="fieldForm.customItemIdent" placeholder="留空将自动拼装并去重" />
          </NFormItem>
          <NFormItem label="排序号">
            <NInputNumber v-model:value="fieldForm.sortNum" :min="0" class="w-full" placeholder="留空自动递增" />
          </NFormItem>
          <NFormItem label="匹配方式">
            <NSelect v-model:value="fieldForm.matchModesJson" multiple :options="MATCH_MODE_OPTIONS" />
          </NFormItem>
          <NFormItem label="专属业务约束">
            <NInput v-model:value="fieldForm.constraintDesc" placeholder="如：仅限现行有效证件" />
          </NFormItem>
        </div>
        <div class="mb-10px flex flex-wrap gap-16px">
          <NCheckbox
            :checked="fieldForm.isNotNull === '1'"
            @update:checked="v => (fieldForm.isNotNull = v ? '1' : '0')"
          >
            非空
          </NCheckbox>
          <NCheckbox :checked="fieldForm.isMulti === '1'" @update:checked="v => (fieldForm.isMulti = v ? '1' : '0')">
            多值项
          </NCheckbox>
          <NCheckbox :checked="fieldForm.isQuery === '1'" @update:checked="v => (fieldForm.isQuery = v ? '1' : '0')">
            查询条件
          </NCheckbox>
          <NCheckbox
            :checked="fieldForm.isSubscribe === '1'"
            @update:checked="v => (fieldForm.isSubscribe = v ? '1' : '0')"
          >
            布控订阅
          </NCheckbox>
        </div>
        <NFormItem label="字段口径说明">
          <NInput v-model:value="fieldForm.description" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="fieldModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingField" @click="handleSaveField">保存字段</NButton>
        </div>
      </template>
    </NModal>

    <!-- 批量引入公共数据项弹窗 -->
    <NModal v-model:show="importModalShow" preset="card" title="引入公共数据项" class="!w-580px">
      <div class="dict-muted mb-8px text-12px">
        选择要复用的公共数据项，引入后将自动核发数据项编码并检查同表标识符重复。
      </div>
      <NSelect
        v-model:value="selectedPublicItemIds"
        multiple
        filterable
        clearable
        :options="publicItemOptions"
        placeholder="搜索并多选公共数据项"
      />
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="importModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="importingItems" @click="handleBatchImport">确认引入</NButton>
        </div>
      </template>
    </NModal>

    <!-- 四方言 DDL 编译预览抽屉 -->
    <NDrawer v-model:show="ddlDrawerShow" width="760">
      <NDrawerContent title="生成建表语句" closable>
        <div class="flex-col-stretch gap-12px">
          <div class="dict-filter-bar flex flex-wrap items-center justify-between gap-10px">
            <div class="flex flex-wrap items-center gap-12px">
              <NSelect
                v-model:value="ddlDialect"
                size="small"
                :options="MODEL_DDL_DIALECT_OPTIONS"
                class="!w-160px"
                @update:value="runCompileDdl"
              />
              <NCheckbox v-model:checked="includeGa240" @update:checked="runCompileDdl">标准管理公共列</NCheckbox>
              <NCheckbox v-model:checked="includeDualTrack" @update:checked="runCompileDdl">
                原值与标准化双轨列
              </NCheckbox>
            </div>
            <NButton size="small" secondary :disabled="!ddlResult" @click="copyDdlSql">
              <template #icon>
                <icon-carbon-copy />
              </template>
              复制
            </NButton>
          </div>

          <NSpin :show="compilingDdl">
            <div v-if="ddlResult" class="flex-col-stretch gap-8px">
              <div class="dict-muted flex flex-wrap items-center gap-x-14px gap-y-4px text-12px">
                <span>
                  表名
                  <b class="ml-4px text-slate-800 font-mono dark:text-slate-100">{{ ddlResult.tableName }}</b>
                </span>
                <span>
                  业务字段
                  <b class="ml-4px text-slate-800 tabular-nums dark:text-slate-100">
                    {{ ddlResult.businessFieldCount }}
                  </b>
                </span>
                <span>
                  总列数
                  <b class="ml-4px text-slate-800 tabular-nums dark:text-slate-100">
                    {{ ddlResult.generatedColumnCount }}
                  </b>
                </span>
              </div>
              <pre class="dict-code-block max-h-560px">{{ ddlResult.ddlSql }}</pre>
            </div>
          </NSpin>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
