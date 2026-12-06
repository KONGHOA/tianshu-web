<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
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
import {
  MATCH_MODE_OPTIONS,
  MODEL_DDL_DIALECT_OPTIONS,
  MODEL_STATUS_OPTIONS,
  ORG_LAYER_OPTIONS
} from '../components/std-constants';

defineOptions({ name: 'LogicalModelPanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();
const router = useRouter();
const { hasAuth } = useAuth();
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
  orgLayerCode: 'RESOURCE_241',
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

async function selectModel(modelId: CommonType.IdType) {
  selectedModelId.value = modelId;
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
  modelForm.orgLayerCode = 'RESOURCE_241';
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
  modelForm.orgLayerCode = m.orgLayerCode || 'RESOURCE_241';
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
        fieldForm.fieldId ? '字段已更新（若变更 DE 已自动重发 SJXBH）' : '字段已添加并核发 SJXBH'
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
      window.$message?.success(`已批量引入 ${selectedPublicItemIds.value.length} 个公共数据项并核发 SJXBH`);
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
      window.$message?.success('已完成 Link-with 强配对就近补齐与相邻重排');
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
  window.$message?.success('DDL 脚本已复制到剪贴板');
}

const fieldColumns = computed<DataTableColumns<Api.GovernanceStandard.EnrichedModelField>>(() => [
  {
    title: '序',
    key: 'sortNum',
    width: 55,
    align: 'center',
    render: r => r.field.sortNum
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
            ? h(NTag, { size: 'tiny', type: 'warning', bordered: false }, { default: () => 'NN' })
            : null
        ]),
        h('span', { class: 'font-mono text-12px text-primary' }, r.field.itemIdent)
      ])
  },
  {
    title: 'GA/DSJ 230 SJXBH',
    key: 'sjxbh',
    width: 195,
    render: r => h('span', { class: 'font-mono text-11px text-slate-600 dark:text-slate-300' }, r.field.sjxbh || '-')
  },
  {
    title: '绑定标准 DE / DQ / 码表',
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
              { default: () => `双轨归一:${r.normCode || ''}` }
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
                    { size: 'tiny', secondary: true, type: 'primary', onClick: () => openEditField(r) },
                    { default: () => '改' }
                  )
                : null,
              canRemoveModel.value
                ? h(
                    NPopconfirm,
                    { onPositiveClick: () => handleDeleteField(r.field.fieldId) },
                    {
                      trigger: () =>
                        h(NButton, { size: 'tiny', secondary: true, type: 'error' }, { default: () => '删' }),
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
  <div class="grid grid-cols-1 gap-12px xl:grid-cols-12">
    <!-- 左侧：业务标准集 / 逻辑模型主档列表 -->
    <div class="flex-col-stretch gap-10px xl:col-span-4">
      <div class="flex items-center justify-between gap-8px">
        <div class="flex items-center gap-6px">
          <span class="font-semibold text-13px text-slate-700 dark:text-slate-200">逻辑模型目录</span>
          <NTag size="tiny" type="info" :bordered="false">{{ modelTotal }}</NTag>
        </div>
        <NButton v-if="canEditModel" size="small" type="primary" @click="openCreateModel">+ 新建模型</NButton>
      </div>

      <div class="flex flex-wrap items-center gap-6px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索模型名 / 编码..."
          class="flex-1"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        />
        <NSelect
          v-model:value="filterLayer"
          size="small"
          clearable
          placeholder="六库层级"
          :options="ORG_LAYER_OPTIONS"
          class="!w-130px"
          @update:value="handleSearch"
        />
      </div>

      <NSpin :show="loadingModels">
        <div class="max-h-520px flex-col-stretch gap-8px overflow-y-auto pr-4px">
          <div
            v-for="m in models"
            :key="String(m.modelId)"
            class="cursor-pointer rounded-8px border p-10px transition-all"
            :class="
              String(selectedModelId) === String(m.modelId)
                ? 'border-primary bg-primary/5 shadow-sm'
                : 'border-slate-200 hover:border-primary/40 dark:border-slate-700'
            "
            @click="selectModel(m.modelId)"
          >
            <div class="flex items-center justify-between gap-6px">
              <span class="font-semibold text-13px">{{ m.modelName }}</span>
              <NTag size="tiny" :type="m.status === 'PUBLISHED' ? 'success' : 'info'" bordered>{{ m.status }}</NTag>
            </div>
            <div class="mt-4px flex flex-wrap items-center gap-6px text-11px text-slate-500">
              <span class="font-mono text-primary">{{ m.modelCode }}</span>
              <span>
                · {{ ORG_LAYER_OPTIONS.find(o => o.value === m.orgLayerCode)?.label || m.orgLayerCode || '02 资源库' }}
              </span>
              <span>· {{ m.fieldCount ?? 0 }} 字段</span>
            </div>
            <div class="mt-6px flex items-center justify-between">
              <span class="text-11px text-slate-400">v{{ m.versionLabel }} · {{ m.businessDomain || '通用域' }}</span>
              <NSpace v-if="canEditModel || canRemoveModel" size="small" @click.stop>
                <NButton v-if="canEditModel" size="tiny" text type="primary" @click="openEditModel(m)">编辑</NButton>
                <NPopconfirm v-if="canRemoveModel" @positive-click="handleDeleteModel(m.modelId)">
                  <template #trigger>
                    <NButton size="tiny" text type="error">删除</NButton>
                  </template>
                  确认删除逻辑模型「{{ m.modelName }}」及其全部字段？
                </NPopconfirm>
              </NSpace>
            </div>
          </div>

          <NEmpty v-if="!loadingModels && models.length === 0" description="暂无逻辑模型" />
        </div>
        <div v-if="modelTotal > modelPageSize" class="mt-10px flex items-center justify-between gap-6px">
          <span class="text-11px text-slate-400">共 {{ modelTotal }} 个模型</span>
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
    </div>

    <!-- 右侧：模型字段明细 + 动态 Link-with 体检 + 4 方言 DDL 编译 -->
    <div class="flex-col-stretch gap-10px xl:col-span-8">
      <NSpin :show="loadingDetail">
        <template v-if="detail">
          <div
            class="flex flex-wrap items-center justify-between gap-8px rounded-8px bg-slate-50 p-10px dark:bg-slate-800/50"
          >
            <div>
              <div class="flex items-center gap-8px">
                <span class="font-semibold text-15px">{{ detail.model.modelName }}</span>
                <NTag size="tiny" type="primary" bordered>{{ detail.model.modelCode }}</NTag>
                <NTag size="tiny" type="info" bordered>
                  {{
                    ORG_LAYER_OPTIONS.find(o => o.value === detail?.model.orgLayerCode)?.label ||
                    detail.model.orgLayerCode
                  }}
                </NTag>
              </div>
              <div class="mt-2px text-12px text-slate-500">
                {{ detail.model.description || '按业务模型规范组装标准集，自动核发数据项编码并校验强关联字段成对相邻' }}
              </div>
            </div>
            <NSpace size="small">
              <NButton v-if="canEditModel" size="small" type="info" secondary @click="openImportPublicItems">
                批量引入公共数据项
              </NButton>
              <NButton v-if="canEditModel" size="small" type="primary" secondary @click="openCreateField">
                + 组装字段
              </NButton>
              <NButton size="small" type="success" secondary @click="launchModelIntegration">基于模型发起接入</NButton>
              <NButton size="small" type="primary" @click="openCompileDdl">编译四方言 DDL</NButton>
            </NSpace>
          </div>

          <!-- 动态 Link-with 体检预警条 -->
          <NAlert
            v-if="detail.linkWithViolations.length > 0"
            type="warning"
            :title="`动态强关联体检发现 ${detail.linkWithViolations.length} 项配对违规（要求强关联数据元成对相邻）`"
            class="mt-10px"
          >
            <div class="flex flex-col gap-6px">
              <div v-for="(v, i) in detail.linkWithViolations" :key="i" class="text-12px">
                <NTag size="tiny" :type="v.violationType === 'MISSING_PAIR' ? 'error' : 'warning'" class="mr-6px">
                  {{ v.violationType === 'MISSING_PAIR' ? '缺失配对' : '未相邻' }}
                </NTag>
                {{ v.message }}
              </div>
              <div v-if="canEditModel" class="mt-4px">
                <NButton size="tiny" type="warning" :loading="fixingLinkWith" @click="handleFixLinkWith">
                  一键自动补齐缺失配对并相邻重排
                </NButton>
              </div>
            </div>
          </NAlert>
          <NAlert v-else type="success" class="mt-10px" title="动态 Link-with 强配对与相邻顺序校验通过（0 项违规）" />

          <NDataTable
            class="mt-10px"
            size="small"
            striped
            :columns="fieldColumns"
            :data="detail.fields"
            :row-key="r => r.field.fieldId"
            :scroll-x="880"
          />
        </template>
        <NEmpty v-else description="请在左侧选择或新建一个逻辑模型" class="py-60px" />
      </NSpin>
    </div>

    <!-- 新建/编辑逻辑模型主档弹窗 -->
    <NModal
      v-model:show="modelModalShow"
      preset="card"
      :title="modelForm.modelId ? '编辑逻辑模型' : '新建逻辑模型'"
      class="!w-620px"
    >
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 gap-x-12px md:grid-cols-2">
          <NFormItem label="模型唯一编码（映射物理建议表名）" required>
            <NInput v-model:value="modelForm.modelCode" placeholder="如：dwd_ga_person_base" />
          </NFormItem>
          <NFormItem label="模型中文名称" required>
            <NInput v-model:value="modelForm.modelName" placeholder="如：实有人口标准资源表" />
          </NFormItem>
          <NFormItem label="公安六库层级">
            <NSelect v-model:value="modelForm.orgLayerCode" :options="ORG_LAYER_OPTIONS" />
          </NFormItem>
          <NFormItem label="业务主题域 / 警种">
            <NInput v-model:value="modelForm.businessDomain" placeholder="如：治安人口 / 刑侦 / 交管" />
          </NFormItem>
          <NFormItem label="版本号">
            <NInput v-model:value="modelForm.versionLabel" placeholder="1.0" />
          </NFormItem>
          <NFormItem label="模型状态">
            <NSelect v-model:value="modelForm.status" :options="MODEL_STATUS_OPTIONS" />
          </NFormItem>
          <NFormItem label="责任单位">
            <NInput v-model:value="modelForm.ownerOrg" />
          </NFormItem>
          <NFormItem label="引用标准文号汇总">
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
      :title="fieldForm.fieldId ? '编辑模型字段' : '组装模型字段'"
      class="!w-640px"
    >
      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 gap-x-12px md:grid-cols-2">
          <NFormItem label="关联标准数据元（切换将重发数据项编码）" required>
            <NSelect v-model:value="fieldForm.deId" filterable :options="deOptions" />
          </NFormItem>
          <NFormItem label="有序限定词链 (DQ)">
            <NSelect v-model:value="fieldForm.dqIdsJson" multiple filterable clearable :options="dqOptions" />
          </NFormItem>
          <NFormItem label="人工覆写标识符（留空自动拼装并防重）">
            <NInput v-model:value="fieldForm.customItemIdent" placeholder="可选，留空自动生成" />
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
            非空 (NOT NULL)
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
    <NModal v-model:show="importModalShow" preset="card" title="从公共数据项词库批量引入" class="!w-580px">
      <div class="mb-8px text-12px text-slate-500">
        选择需要复用的公共数据项，将自动核发全新不可变数据项编码并执行同表标识符防重：
      </div>
      <NSelect
        v-model:value="selectedPublicItemIds"
        multiple
        filterable
        clearable
        :options="publicItemOptions"
        placeholder="搜索并多选公共数据项..."
      />
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="importModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="importingItems" @click="handleBatchImport">
            确认批量引入
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 四方言 DDL 编译预览抽屉 -->
    <NDrawer v-model:show="ddlDrawerShow" width="760">
      <NDrawerContent title="四方言标准建表 DDL 编译器（PG16 / Doris / DM8 / MySQL）" closable>
        <div class="flex-col-stretch gap-12px">
          <div class="flex flex-wrap items-center justify-between gap-10px">
            <NSpace align="center">
              <NSelect
                v-model:value="ddlDialect"
                size="small"
                :options="MODEL_DDL_DIALECT_OPTIONS"
                class="!w-160px"
                @update:value="runCompileDdl"
              />
              <NCheckbox v-model:checked="includeGa240" @update:checked="runCompileDdl">
                标准管理公共列（6 列）
              </NCheckbox>
              <NCheckbox v-model:checked="includeDualTrack" @update:checked="runCompileDdl">
                _raw / _std_flag / _norm 双轨列
              </NCheckbox>
            </NSpace>
            <NButton size="small" type="primary" secondary @click="copyDdlSql">复制 DDL</NButton>
          </div>

          <NSpin :show="compilingDdl">
            <div v-if="ddlResult" class="flex-col-stretch gap-8px">
              <div class="flex flex-wrap gap-8px text-12px text-slate-500">
                <NTag size="small" type="primary" bordered>表名: {{ ddlResult.tableName }}</NTag>
                <NTag size="small" type="info" bordered>业务字段: {{ ddlResult.businessFieldCount }}</NTag>
                <NTag size="small" type="success" bordered>编译总列数: {{ ddlResult.generatedColumnCount }}</NTag>
              </div>
              <pre
                class="max-h-520px overflow-auto rounded-8px bg-slate-900 p-14px text-12px text-emerald-300 font-mono leading-relaxed"
                >{{ ddlResult.ddlSql }}</pre
              >
            </div>
          </NSpin>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
