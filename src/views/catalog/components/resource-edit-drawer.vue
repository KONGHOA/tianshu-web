<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { SelectOption, TreeSelectOption } from 'naive-ui';
import {
  fetchGetCatalogResourceDetail,
  fetchSaveCatalogResource,
  fetchSubmitCatalogOrder,
  fetchValidateCatalogResource
} from '@/service/api/governance';
import { useDict } from '@/hooks/business/dict';
import SourceTypeSelect from '@/components/custom/source-type-select.vue';

defineOptions({ name: 'CatalogResourceEditDrawer' });

interface Props {
  resourceId: CommonType.IdType | null;
  /** editDraft: 编辑草稿/新建；submitUpdate: 对已上架目录发起 Staging 更新审批 */
  mode?: 'editDraft' | 'submitUpdate';
  securityLevels: Api.GovernanceClassification.SecurityLevel[];
  categoryTree: Api.GovernanceClassification.DataCategoryTreeNode[];
  tags: Api.GovernanceClassification.AssetTag[];
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'editDraft'
});

const emit = defineEmits<{
  (e: 'saved'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const { options: locationOptions } = useDict('gov_catalog_location');
const { options: orgL1Options } = useDict('gov_catalog_org_l1');
const { options: orgL2AllOptions } = useDict('gov_catalog_org_l2');
const { options: elemL1Options } = useDict('gov_catalog_tag_elem_l1');
const { options: elemL2Options } = useDict('gov_catalog_tag_elem_l2');
const { options: elemL3Options } = useDict('gov_catalog_tag_elem_l3');
const { options: attrOptions } = useDict('gov_catalog_tag_attr');
const { options: matchModeOptions } = useDict('gov_catalog_match_mode');
const { options: policeBizOptions } = useDict('gov_catalog_police_biz');
const { options: industryOptions } = useDict('gov_catalog_industry');
const { options: shareTypeOptions } = useDict('meta_share_type');
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const { options: updateCycleOptions } = useDict('meta_ga_update_cycle');

const loading = ref(false);
const saving = ref(false);
const validating = ref(false);
const activeSection = ref('source');
const updateReason = ref('');
const verifyReport = ref<Api.GovernanceCatalog.VerifyReport | null>(null);

const form = reactive<Api.GovernanceCatalog.CatalogResourceSaveParams>({
  resourceId: null,
  assetType: 'TABLE',
  resourceName: '',
  resourceDesc: '',
  ownerOrgCode: '430000000000',
  ownerOrgName: '湖南省公安厅',
  manageOrgCode: '430000000000',
  manageOrgName: '湖南省公安厅',
  sourceTypeCode: '01003',
  acquireModeCode: '03',
  appCode: '',
  resourceLocation: '02',
  storageSubcenter: '省厅数据中心',
  datasetCode: '',
  datasetName: '',
  orgL1Code: '01',
  orgL2Code: '01',
  industryCode: 'ZNB',
  policeBizCode: '03',
  tag1: '1',
  tag2: '1',
  tag3: '',
  tag4: '1',
  tag5: '',
  updateCycleCode: 'T',
  stockRecordScale: '',
  stockStorageScale: '',
  incRecordScale: '',
  incStorageScale: '',
  storagePeriod: '永久',
  shareType: 'CONDITIONAL',
  shareCondition: '',
  usageRestriction: '',
  securityLevelId: null,
  categoryIds: [],
  tagIds: [],
  items: []
});

const isUpdateMode = computed(() => props.mode === 'submitUpdate');
const isPoliceOriginalTagMode = computed(() => form.orgL1Code === '01' && form.orgL2Code === '01');

const orgL2Options = computed<SelectOption[]>(() => {
  if (!form.orgL1Code || form.orgL1Code === '06') return [];
  const prefix = `${form.orgL1Code}_`;
  return orgL2AllOptions.value
    .filter(opt => String(opt.value).startsWith(prefix))
    .map(opt => ({
      label: opt.label,
      value: String(opt.value).slice(prefix.length)
    }));
});

const levelOptions = computed<SelectOption[]>(() =>
  props.securityLevels
    .filter(lv => lv.enabled !== '0' && lv.levelId)
    .map(lv => ({ label: `${lv.levelCode} ${lv.levelName}`, value: String(lv.levelId) }))
);

const tagOptions = computed<SelectOption[]>(() =>
  props.tags.filter(t => t.tagId).map(t => ({ label: t.tagName, value: String(t.tagId) }))
);

function mapCatOptions(nodes: Api.GovernanceClassification.DataCategoryTreeNode[]): TreeSelectOption[] {
  return nodes.map(n => ({
    key: String(n.categoryId),
    label: n.categoryName,
    children: n.children?.length ? mapCatOptions(n.children) : undefined
  }));
}

const categoryTreeOptions = computed<TreeSelectOption[]>(() => mapCatOptions(props.categoryTree));

const sections = [
  { key: 'source', label: '1. 来源与权责' },
  { key: 'basic', label: '2. 基本属性与项集' },
  { key: 'classify', label: '3. 组织分类与标签' },
  { key: 'governance', label: '4. 规模周期与共享' },
  { key: 'items', label: '5. 数据项与契约' },
  { key: 'verify', label: '6. 合规核验结果' }
];

function resetNewForm() {
  Object.assign(form, {
    resourceId: null,
    resourceBsf: '',
    catalogNo: '',
    assetType: 'TABLE',
    dsId: null,
    tableId: null,
    appId: null,
    appCode: '',
    resourceName: '',
    resourceDesc: '',
    ownerOrgCode: '430000000000',
    ownerOrgName: '湖南省公安厅',
    manageOrgCode: '430000000000',
    manageOrgName: '湖南省公安厅',
    sourceTypeCode: '01003',
    acquireModeCode: '03',
    resourceLocation: '02',
    storageSubcenter: '省厅数据中心',
    datasetCode: '',
    datasetName: '',
    orgL1Code: '01',
    orgL2Code: '01',
    industryCode: 'ZNB',
    policeBizCode: '03',
    tag1: '1',
    tag2: '1',
    tag3: '',
    tag4: '1',
    tag5: '',
    updateCycleCode: 'T',
    stockRecordScale: '',
    stockStorageScale: '',
    incRecordScale: '',
    incStorageScale: '',
    storagePeriod: '永久',
    shareType: 'CONDITIONAL',
    shareCondition: '',
    usageRestriction: '',
    securityLevelId: null,
    categoryIds: [],
    tagIds: [],
    items: []
  });
  verifyReport.value = null;
  updateReason.value = '';
}

async function loadExisting() {
  if (!props.resourceId) {
    resetNewForm();
    return;
  }
  loading.value = true;
  try {
    const { data, error } = await fetchGetCatalogResourceDetail(props.resourceId, false);
    if (!error && data) {
      Object.assign(form, {
        ...data.resource,
        resourceId: data.resource.resourceId ? String(data.resource.resourceId) : null,
        securityLevelId: data.resource.securityLevelId ? String(data.resource.securityLevelId) : null,
        categoryIds: (data.categoryIds || []).map(id => String(id)),
        tagIds: (data.tags || []).map(t => String(t.tagId)),
        items: (data.items || []).map(it => ({ ...it }))
      });
      verifyReport.value = data.verifyReport || null;
      updateReason.value = '';
    }
  } finally {
    loading.value = false;
  }
}

function handleOrgL1Change(val: string) {
  if (val === '06') {
    form.orgL2Code = '';
  } else {
    const first = orgL2Options.value[0];
    form.orgL2Code = first ? String(first.value) : '';
  }
}

function addItemRow() {
  if (!form.items) form.items = [];
  form.items.push({
    itemCnName: '',
    itemEnName: '',
    deInternalId: '',
    itemIdentifier: '',
    isTagItem: '0',
    isQueryCond: '0',
    isSubscribeCond: '0',
    matchModes: '',
    isRequired: '0',
    itemValidFlag: '1'
  });
}

function removeItemRow(idx: number) {
  form.items?.splice(idx, 1);
}

function parseMatchModes(raw?: string): string[] {
  return raw ? raw.split(',').filter(Boolean) : [];
}

function updateMatchModes(item: Api.GovernanceCatalog.CatalogResourceItem, vals: string[]) {
  item.matchModes = vals.join(',');
}

async function runInstantVerify() {
  validating.value = true;
  try {
    const { data, error } = await fetchValidateCatalogResource({ ...form }, form.resourceId);
    if (!error && data) {
      verifyReport.value = data;
      activeSection.value = 'verify';
      if (data.passed) {
        window.$message?.success(`标准化合规核验通过（得分 ${data.score} 分）`);
      } else {
        window.$message?.warning(`核验发现 ${data.errorCount} 项阻断错误，请按提示逐项修正`);
      }
    }
  } finally {
    validating.value = false;
  }
}

async function handleSave() {
  if (!form.resourceName.trim()) {
    window.$message?.warning('请填写数据资源中文名称');
    activeSection.value = 'basic';
    return;
  }
  saving.value = true;
  try {
    if (isUpdateMode.value && form.resourceId) {
      if (!updateReason.value.trim()) {
        window.$message?.warning('发起目录更新审批前请填写变更理由');
        return;
      }
      const { error } = await fetchSubmitCatalogOrder({
        resourceId: form.resourceId,
        actionType: 'UPDATE',
        changeReason: updateReason.value.trim(),
        draft: { ...form }
      });
      if (!error) {
        window.$message?.success('已提交目录变更更新审批，审核通过后自动生效发布');
        visible.value = false;
        emit('saved');
      }
    } else {
      const { error } = await fetchSaveCatalogResource({ ...form });
      if (!error) {
        window.$message?.success('目录草稿已保存');
        visible.value = false;
        emit('saved');
      }
    }
  } finally {
    saving.value = false;
  }
}

watch(
  () => [visible.value, props.resourceId, props.mode],
  ([show]) => {
    if (show) {
      activeSection.value = 'source';
      loadExisting();
    }
  }
);
</script>

<template>
  <NDrawer v-model:show="visible" width="min(88vw, 1180px)" placement="right" :mask-closable="false">
    <NDrawerContent :native-scrollbar="false" closable>
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-12px pr-16px">
          <div class="flex items-center gap-10px">
            <span class="text-16px text-slate-900 font-600 dark:text-slate-100">
              {{
                isUpdateMode
                  ? '发起目录变更更新审批'
                  : form.resourceId
                    ? '编辑数据资源目录草稿'
                    : '新建数据资源目录草稿'
              }}
            </span>
            <NTag v-if="form.resourceBsf" size="small" :bordered="false" class="font-mono">
              {{ form.resourceBsf }}
            </NTag>
            <NTag v-if="verifyReport" size="small" :bordered="false" :type="verifyReport.passed ? 'success' : 'error'">
              {{ verifyReport.passed ? `合规通过 · ${verifyReport.score}分` : `阻断 ${verifyReport.errorCount} 项` }}
            </NTag>
          </div>
          <div class="flex items-center gap-8px">
            <NButton size="small" secondary :loading="validating" @click="runInstantVerify">
              <template #icon>
                <SvgIcon icon="carbon:rule-test" />
              </template>
              即时标准化核验
            </NButton>
            <NButton size="small" @click="visible = false">取消</NButton>
            <NButton size="small" type="primary" :loading="saving" @click="handleSave">
              {{ isUpdateMode ? '提交更新审批' : '保存草稿' }}
            </NButton>
          </div>
        </div>
      </template>

      <NSpin :show="loading">
        <div class="flex gap-16px">
          <!-- 左侧分组导航栏（Apple HIG Sidebar Pattern） -->
          <div class="w-180px shrink-0 flex flex-col gap-4px">
            <button
              v-for="sec in sections"
              :key="sec.key"
              type="button"
              class="flex items-center justify-between rd-8px px-12px py-9px text-left text-13px transition-colors"
              :class="
                activeSection === sec.key
                  ? 'bg-[#0E42D2]/10 text-[#0E42D2] font-600 dark:bg-[#4C7BFF]/20 dark:text-[#7da3ff]'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/6'
              "
              @click="activeSection = sec.key"
            >
              <span>{{ sec.label }}</span>
              <span
                v-if="sec.key === 'verify' && verifyReport && !verifyReport.passed"
                class="h-18px min-w-18px inline-flex items-center justify-center rd-full bg-rose-500 px-5px text-11px text-white font-600 tabular-nums"
              >
                {{ verifyReport.errorCount }}
              </span>
            </button>

            <div
              v-if="isUpdateMode"
              class="mt-12px flex flex-col gap-6px rd-10px border border-amber-200/80 bg-amber-50/70 p-10px dark:border-amber-500/20 dark:bg-amber-500/8"
            >
              <span class="text-12px text-amber-800 font-600 dark:text-amber-300">更新变更理由（必填）</span>
              <NInput
                v-model:value="updateReason"
                type="textarea"
                :rows="3"
                size="small"
                placeholder="请说明本次更新原因（审批通过前不影响现网目录展示）..."
              />
            </div>
          </div>

          <!-- 右侧结构化表单区 -->
          <div class="min-w-0 flex-1">
            <!-- 1. 来源与权责 -->
            <div
              v-show="activeSection === 'source'"
              class="rd-12px border border-slate-200/80 bg-white p-18px dark:border-white/10 dark:bg-white/[0.02]"
            >
              <div class="mb-14px text-15px text-slate-900 font-600 dark:text-slate-100">数据来源与权责主体</div>
              <NForm label-placement="top" size="small" class="grid grid-cols-1 gap-x-16px md:grid-cols-2">
                <NFormItem label="事权单位代码（12位公安机构码或18位信用代码）" required>
                  <NInput v-model:value="form.ownerOrgCode" class="font-mono" placeholder="如 430000000000" />
                </NFormItem>
                <NFormItem label="事权单位名称">
                  <NInput v-model:value="form.ownerOrgName" placeholder="如 湖南省公安厅治安管理总队" />
                </NFormItem>
                <NFormItem label="管理单位代码（12位公安机构码或18位信用代码）" required>
                  <NInput v-model:value="form.manageOrgCode" class="font-mono" placeholder="如 430000000000" />
                </NFormItem>
                <NFormItem label="管理单位名称">
                  <NInput v-model:value="form.manageOrgName" placeholder="如 湖南省公安厅科信总队" />
                </NFormItem>
                <NFormItem label="数据资源来源类型" required>
                  <SourceTypeSelect
                    :value="form.sourceTypeCode || null"
                    tag
                    l2-placeholder="选择或输入二级码"
                    @update:value="val => (form.sourceTypeCode = val || '')"
                  />
                </NFormItem>
                <NFormItem label="数据获取方式" required>
                  <NSelect
                    v-model:value="form.acquireModeCode"
                    :options="acquireModeOptions"
                    placeholder="请选择获取方式"
                  />
                </NFormItem>
                <NFormItem label="来源应用系统编号">
                  <NInput v-model:value="form.appCode" class="font-mono" placeholder="如 A-430000000000-0001" />
                </NFormItem>
                <NFormItem label="所属业务警种号段（用于生成目录分类编号）">
                  <NSelect
                    v-model:value="form.policeBizCode"
                    :options="policeBizOptions"
                    filterable
                    placeholder="选择警种号段"
                  />
                </NFormItem>
                <NFormItem label="数据资源存储位置层级" required>
                  <NSelect v-model:value="form.resourceLocation" :options="locationOptions" />
                </NFormItem>
                <NFormItem label="存储分中心名称">
                  <NInput v-model:value="form.storageSubcenter" placeholder="如 湖南省厅大数据中心" />
                </NFormItem>
              </NForm>
            </div>

            <!-- 2. 基本属性与项集 -->
            <div
              v-show="activeSection === 'basic'"
              class="rd-12px border border-slate-200/80 bg-white p-18px dark:border-white/10 dark:bg-white/[0.02]"
            >
              <div class="mb-14px text-15px text-slate-900 font-600 dark:text-slate-100">
                自身属性与对应标准数据项集
              </div>
              <NForm label-placement="top" size="small" class="grid grid-cols-1 gap-x-16px md:grid-cols-2">
                <NFormItem label="数据资源中文名称（规范：[省份][资源名称]）" required class="md:col-span-2">
                  <NInput v-model:value="form.resourceName" placeholder="如 湖南省常住人口基本信息" />
                </NFormItem>
                <NFormItem label="对应标准数据项集编码" required>
                  <NInput v-model:value="form.datasetCode" class="font-mono" placeholder="如 WA_SOURCE_0001" />
                </NFormItem>
                <NFormItem label="对应标准数据项集中文名称" required>
                  <NInput v-model:value="form.datasetName" placeholder="如 常住人口基本信息集" />
                </NFormItem>
                <NFormItem label="业务用途与内容描述" class="md:col-span-2">
                  <NInput
                    v-model:value="form.resourceDesc"
                    type="textarea"
                    :rows="4"
                    placeholder="清晰描述该数据资源的业务来源、核心字段涵盖范围、典型警务分析用途..."
                  />
                </NFormItem>
                <NFormItem label="关联多视角业务分类目录" class="md:col-span-2">
                  <NTreeSelect
                    v-model:value="form.categoryIds"
                    :options="categoryTreeOptions"
                    multiple
                    clearable
                    filterable
                    placeholder="支持同时挂接公安业务条线、资源组织库与基础要素目录"
                  />
                </NFormItem>
                <NFormItem label="资产治理标签" class="md:col-span-2">
                  <NSelect
                    v-model:value="form.tagIds"
                    :options="tagOptions"
                    multiple
                    clearable
                    filterable
                    placeholder="选择资产治理标签"
                  />
                </NFormItem>
              </NForm>
            </div>

            <!-- 3. 组织分类与五级标签 -->
            <div
              v-show="activeSection === 'classify'"
              class="rd-12px border border-slate-200/80 bg-white p-18px dark:border-white/10 dark:bg-white/[0.02]"
            >
              <div class="mb-14px text-15px text-slate-900 font-600 dark:text-slate-100">
                数据组织分类与五级目录标签
              </div>
              <NForm label-placement="top" size="small" class="grid grid-cols-1 gap-x-16px md:grid-cols-2">
                <NFormItem label="数据组织一级分类" required>
                  <NSelect v-model:value="form.orgL1Code" :options="orgL1Options" @update:value="handleOrgL1Change" />
                </NFormItem>
                <NFormItem v-if="form.orgL1Code !== '06'" label="数据组织二级分类" required>
                  <NSelect v-model:value="form.orgL2Code" :options="orgL2Options" placeholder="请选择二级分类" />
                </NFormItem>
                <NFormItem label="所属行业门类代码" required>
                  <NSelect v-model:value="form.industryCode" :options="industryOptions" filterable />
                </NFormItem>
                <NFormItem label="数据资源一级标签" required>
                  <NSelect v-if="isPoliceOriginalTagMode" v-model:value="form.tag1" :options="elemL1Options" />
                  <NInput v-else v-model:value="form.tag1" placeholder="输入或选择一级分类标签" />
                </NFormItem>
                <NFormItem label="数据资源二级标签" required>
                  <NSelect v-if="isPoliceOriginalTagMode" v-model:value="form.tag2" :options="elemL2Options" />
                  <NInput v-else v-model:value="form.tag2" placeholder="输入或选择二级分类标签" />
                </NFormItem>
                <NFormItem label="数据资源三级细目标签（选填）">
                  <NSelect
                    v-if="isPoliceOriginalTagMode"
                    v-model:value="form.tag3"
                    :options="elemL3Options"
                    clearable
                  />
                  <NInput v-else v-model:value="form.tag3" placeholder="选填" />
                </NFormItem>
                <NFormItem label="数据资源四级行为属性标签（选填）">
                  <NSelect v-if="isPoliceOriginalTagMode" v-model:value="form.tag4" :options="attrOptions" clearable />
                  <NInput v-else v-model:value="form.tag4" placeholder="选填" />
                </NFormItem>
                <NFormItem label="数据资源五级扩展标签（选填）">
                  <NInput v-model:value="form.tag5" placeholder="预留扩展业务标签" />
                </NFormItem>
              </NForm>
            </div>

            <!-- 4. 规模周期与共享安全 -->
            <div
              v-show="activeSection === 'governance'"
              class="rd-12px border border-slate-200/80 bg-white p-18px dark:border-white/10 dark:bg-white/[0.02]"
            >
              <div class="mb-14px text-15px text-slate-900 font-600 dark:text-slate-100">
                数据规模、更新周期与安全共享策略
              </div>
              <NForm label-placement="top" size="small" class="grid grid-cols-1 gap-x-16px md:grid-cols-2">
                <NFormItem label="数据资源更新周期" required>
                  <NSelect v-model:value="form.updateCycleCode" :options="updateCycleOptions" />
                </NFormItem>
                <NFormItem label="数据资源保存期限" required>
                  <NInput v-model:value="form.storagePeriod" placeholder="如 永久 / 3年 / 5年" />
                </NFormItem>
                <NFormItem label="存量数据记录规模">
                  <NInput v-model:value="form.stockRecordScale" placeholder="如 12.5万条" />
                </NFormItem>
                <NFormItem label="存量数据存储规模">
                  <NInput v-model:value="form.stockStorageScale" placeholder="如 120MB / 1.2TB" />
                </NFormItem>
                <NFormItem label="日增量记录规模">
                  <NInput v-model:value="form.incRecordScale" placeholder="如 2000条" />
                </NFormItem>
                <NFormItem label="日增量存储规模">
                  <NInput v-model:value="form.incStorageScale" placeholder="如 50MB" />
                </NFormItem>
                <NFormItem label="安全级别（与分类分级中心双轨同源）">
                  <NSelect
                    v-model:value="form.securityLevelId"
                    :options="levelOptions"
                    clearable
                    placeholder="请选择安全级别"
                  />
                </NFormItem>
                <NFormItem label="共享开放属性" required>
                  <NSelect v-model:value="form.shareType" :options="shareTypeOptions" />
                </NFormItem>
                <NFormItem label="有条件共享前置条件" class="md:col-span-2">
                  <NInput v-model:value="form.shareCondition" placeholder="如 需经业务主管部门审批并限定办案场景使用" />
                </NFormItem>
                <NFormItem label="使用限制与脱敏约束" class="md:col-span-2">
                  <NInput v-model:value="form.usageRestriction" placeholder="如 严禁明文导出公民身份证号与手机号" />
                </NFormItem>
              </NForm>
            </div>

            <!-- 5. 数据项与查询/订阅契约 -->
            <div
              v-show="activeSection === 'items'"
              class="flex-col-stretch gap-12px rd-12px border border-slate-200/80 bg-white p-18px dark:border-white/10 dark:bg-white/[0.02]"
            >
              <div class="flex items-center justify-between">
                <div>
                  <div class="text-15px text-slate-900 font-600 dark:text-slate-100">
                    数据项明细与查询/订阅契约 ({{ form.items?.length ?? 0 }})
                  </div>
                  <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
                    {{
                      isUpdateMode
                        ? '已发布数据项若变更标准数据元标识符，生效时将自动作废原编号并签发新编号（不可复用）。'
                        : '英文名称与数据项标识符须至少填写一项；开启查询或订阅时建议指定匹配方式。'
                    }}
                  </div>
                </div>
                <NButton size="small" secondary type="primary" @click="addItemRow">新增数据项</NButton>
              </div>

              <div class="max-h-480px flex flex-col gap-8px overflow-y-auto pr-4px">
                <div
                  v-for="(item, idx) in form.items"
                  :key="idx"
                  class="grid grid-cols-12 items-center gap-8px rd-8px border border-slate-200/80 bg-[#f8f9fb] p-10px dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div class="col-span-3">
                    <div class="mb-2px text-11px text-slate-500">中文名称 *</div>
                    <NInput v-model:value="item.itemCnName" size="tiny" placeholder="如 公民身份号码" />
                  </div>
                  <div class="col-span-2">
                    <div class="mb-2px text-11px text-slate-500">英文名 / 标识符 *</div>
                    <NInput v-model:value="item.itemEnName" size="tiny" class="font-mono" placeholder="gmsfhm" />
                  </div>
                  <div class="col-span-2">
                    <div class="mb-2px text-11px text-slate-500">标准数据元编号</div>
                    <NInput v-model:value="item.deInternalId" size="tiny" class="font-mono" placeholder="DE00001" />
                  </div>
                  <div class="col-span-2">
                    <div class="mb-2px text-11px text-slate-500">查询 / 订阅 / 必填</div>
                    <div class="flex items-center gap-6px pt-2px">
                      <NCheckbox
                        size="small"
                        :checked="item.isQueryCond === '1'"
                        @update:checked="v => (item.isQueryCond = v ? '1' : '0')"
                      >
                        查
                      </NCheckbox>
                      <NCheckbox
                        size="small"
                        :checked="item.isSubscribeCond === '1'"
                        @update:checked="v => (item.isSubscribeCond = v ? '1' : '0')"
                      >
                        订
                      </NCheckbox>
                      <NCheckbox
                        size="small"
                        :checked="item.isRequired === '1'"
                        @update:checked="v => (item.isRequired = v ? '1' : '0')"
                      >
                        必
                      </NCheckbox>
                    </div>
                  </div>
                  <div class="col-span-2">
                    <div class="mb-2px text-11px text-slate-500">匹配方式</div>
                    <NSelect
                      size="tiny"
                      multiple
                      :max-tag-count="1"
                      :options="matchModeOptions"
                      :value="parseMatchModes(item.matchModes)"
                      @update:value="v => updateMatchModes(item, v as string[])"
                    />
                  </div>
                  <div class="col-span-1 flex justify-end pt-14px">
                    <NButton text size="tiny" type="error" @click="removeItemRow(idx)">移除</NButton>
                  </div>
                </div>
              </div>
            </div>

            <!-- 6. 标准化核验结果 -->
            <div
              v-show="activeSection === 'verify'"
              class="flex-col-stretch gap-12px rd-12px border border-slate-200/80 bg-white p-18px dark:border-white/10 dark:bg-white/[0.02]"
            >
              <div class="flex items-center justify-between">
                <div class="text-15px text-slate-900 font-600 dark:text-slate-100">标准化合规核验结果</div>
                <NButton size="small" secondary :loading="validating" @click="runInstantVerify">重新核验</NButton>
              </div>
              <div v-if="!verifyReport" class="py-36px text-center text-13px text-slate-500">
                点击右上角「即时标准化核验」检查当前目录是否满足提交注册与发布条件。
              </div>
              <div v-else class="flex-col-stretch gap-10px">
                <NAlert :type="verifyReport.passed ? 'success' : 'error'" size="small">
                  {{
                    verifyReport.passed
                      ? `标准化核验通过（综合得分 ${verifyReport.score} 分，含 ${verifyReport.warnCount} 条优化建议），可直接提交审批。`
                      : `存在 ${verifyReport.errorCount} 项阻断错误与 ${verifyReport.warnCount} 条建议，请逐项修复后再提交审批。`
                  }}
                </NAlert>
                <div v-for="(issue, idx) in verifyReport.issues" :key="idx" class="flex items-center gap-8px text-13px">
                  <NTag size="small" :bordered="false" :type="issue.severity === 'ERROR' ? 'error' : 'warning'">
                    {{ issue.severity === 'ERROR' ? '阻断' : '建议' }}
                  </NTag>
                  <span class="font-mono text-12px text-slate-500">[{{ issue.field }}]</span>
                  <span class="text-slate-800 dark:text-slate-200">{{ issue.message }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </NSpin>
    </NDrawerContent>
  </NDrawer>
</template>
