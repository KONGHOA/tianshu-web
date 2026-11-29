<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchCreateDatasource,
  fetchGetApplicationOptions,
  fetchGetDatasourceDetail,
  fetchTestDatasourceConnection,
  fetchUpdateDatasource
} from '@/service/api/metadata';
import { useDict } from '@/hooks/business/dict';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';
import DynamicConnForm from '../../components/dynamic-conn-form.vue';
import StepTestPanel from '../../components/step-test-panel.vue';

defineOptions({
  name: 'DatasourceWizardDrawer'
});

interface Props {
  operateType: NaiveUI.TableOperateType;
  dsId?: CommonType.IdType | null;
  initialDsType?: string | null;
  initialCategoryId?: CommonType.IdType | null;
  typeMetas: Api.Metadata.DatasourceTypeMeta[];
  categories: Api.Metadata.DatasourceCategory[];
}

const props = defineProps<Props>();

interface Emits {
  (e: 'submitted'): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', { default: false });

const { options: sourceTypeOptions } = useDict('meta_ga_source_type');
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const { options: updateCycleOptions } = useDict('meta_ga_update_cycle');
const { options: provideModeOptions } = useDict('meta_ga_provide_mode');

const currentStep = ref(1);
const loadingDetail = ref(false);
const testing = ref(false);
const submitting = ref(false);
const testResult = ref<Api.Metadata.TestConnectionResult | null>(null);
const appOptions = ref<Api.Metadata.Application[]>([]);
const originalConnSnapshot = ref<Record<string, any>>({});

const dynamicConnFormRef = ref<InstanceType<typeof DynamicConnForm> | null>(null);
const { formRef: basicFormRef, validate: validateBasic, restoreValidation: restoreBasic } = useNaiveForm();
const { createRequiredRule } = useFormRules();

const formModel = ref<Api.Metadata.DatasourceOperateParams>(createDefaultModel());
const filterText = ref({
  schemaIncludes: '',
  schemaExcludes: '',
  tableIncludes: '',
  tableExcludes: ''
});

function createDefaultModel(): Api.Metadata.DatasourceOperateParams {
  return {
    dsId: null,
    dsName: '',
    sourceCategory: 'DATABASE',
    dsType: 'postgresql',
    categoryId: null,
    connConfig: {},
    filterConfig: {},
    connectStatus: '0',
    status: '0',
    appId: null,
    providerCode: '',
    ownerOrgCode: '',
    ownerOrgName: '',
    manageOrgCode: '',
    manageOrgName: '',
    sourceTypeCode: null,
    acquireModeCode: null,
    collectRegionCode: '',
    defaultSensitivityLevel: '',
    updateCycleCode: null,
    provideMode: 'PULL',
    contactName: '',
    contactPhone: '',
    remark: ''
  };
}

const basicRules = {
  dsName: createRequiredRule('数据源名称不能为空')
};

const groupedTypes = computed(() => {
  const groups = new Map<string, { label: string; items: Api.Metadata.DatasourceTypeMeta[] }>();
  for (const item of props.typeMetas) {
    if (!groups.has(item.sourceCategory)) {
      groups.set(item.sourceCategory, { label: item.sourceCategoryLabel, items: [] });
    }
    groups.get(item.sourceCategory)!.items.push(item);
  }
  return Array.from(groups.entries()).map(([code, g]) => ({ code, ...g }));
});

const activeTypeMeta = computed(() => props.typeMetas.find(t => t.dsType === formModel.value.dsType) || null);

const categorySelectOptions = computed(() => {
  const result: Array<{ label: string; value: CommonType.IdType }> = [];
  const walk = (nodes: Api.Metadata.DatasourceCategory[], prefix = '') => {
    for (const n of nodes) {
      result.push({ label: prefix ? `${prefix} / ${n.categoryName}` : n.categoryName, value: n.categoryId });
      if (n.children?.length) {
        walk(n.children, prefix ? `${prefix} / ${n.categoryName}` : n.categoryName);
      }
    }
  };
  walk(props.categories);
  return result;
});

const appSelectOptions = computed(() =>
  appOptions.value.map(a => ({
    label: `${a.appName} (${a.appCode})`,
    value: a.appId
  }))
);

const endpointChanged = computed(() => {
  if (props.operateType !== 'edit' || !activeTypeMeta.value) {
    return false;
  }
  const conn = formModel.value.connConfig || {};
  for (const field of activeTypeMeta.value.formSchema) {
    if (!field.endpointIdentity) continue;
    const oldVal = String(originalConnSnapshot.value[field.key] ?? '').trim();
    const newVal = String(conn[field.key] ?? '').trim();
    if (oldVal !== newVal) {
      return true;
    }
  }
  return false;
});

/** 实时计算 10 项 GA 治理属性合规完整度（与后端算法完全对齐） */
const liveGaScore = computed(() => {
  const m = formModel.value;
  let filled = 0;
  if (m.appId) filled++;
  if (m.ownerOrgCode?.trim()) filled++;
  if (m.manageOrgCode?.trim()) filled++;
  if (m.sourceTypeCode) filled++;
  if (m.acquireModeCode) filled++;
  if (m.collectRegionCode?.trim()) filled++;
  if (m.defaultSensitivityLevel?.trim()) filled++;
  if (m.updateCycleCode) filled++;
  if (m.provideMode) filled++;
  if (m.contactName?.trim() && m.contactPhone?.trim()) filled++;
  return filled * 10;
});

function initDefaultsForType(meta: Api.Metadata.DatasourceTypeMeta) {
  const cfg: Record<string, any> = {};
  for (const field of meta.formSchema) {
    if (field.defaultValue !== undefined && field.defaultValue !== null) {
      cfg[field.key] = field.defaultValue;
    } else if (field.component === 'switch') {
      cfg[field.key] = false;
    } else if (field.component === 'number') {
      cfg[field.key] = meta.defaultPort;
    } else {
      cfg[field.key] = '';
    }
  }
  formModel.value.sourceCategory = meta.sourceCategory;
  formModel.value.dsType = meta.dsType;
  formModel.value.connConfig = cfg;
  testResult.value = null;
}

function handleSelectType(meta: Api.Metadata.DatasourceTypeMeta) {
  if (!meta.supported) {
    window.$message?.info(`「${meta.displayName}」已在两级 SPI 架构预留扩展位，将于二期开放接入`);
    return;
  }
  if (props.operateType === 'edit') {
    return;
  }
  initDefaultsForType(meta);
}

function handleAppSelect(appId: CommonType.IdType | null) {
  formModel.value.appId = appId;
  if (!appId) return;
  const app = appOptions.value.find(a => String(a.appId) === String(appId));
  if (!app) return;
  if (!formModel.value.ownerOrgCode) {
    formModel.value.ownerOrgCode = app.ownerOrgCode;
    formModel.value.ownerOrgName = app.ownerOrgName || '';
  }
  if (!formModel.value.manageOrgCode) {
    formModel.value.manageOrgCode = app.manageOrgCode;
    formModel.value.manageOrgName = app.manageOrgName || '';
  }
}

async function handleRunTest() {
  await dynamicConnFormRef.value?.validate();
  testing.value = true;
  testResult.value = null;
  try {
    const { data, error } = await fetchTestDatasourceConnection({
      dsId: props.operateType === 'edit' ? formModel.value.dsId : null,
      dsType: formModel.value.dsType || 'postgresql',
      connConfig: formModel.value.connConfig || {}
    });
    if (!error && data) {
      testResult.value = data;
      formModel.value.connectStatus = data.passed ? '1' : '2';
    }
  } finally {
    testing.value = false;
  }
}

async function handleNextStep() {
  if (currentStep.value === 1) {
    if (!activeTypeMeta.value?.supported) {
      window.$message?.warning('请选择已支持的数据源类型');
      return;
    }
    currentStep.value = 2;
    return;
  }
  if (currentStep.value === 2) {
    await dynamicConnFormRef.value?.validate();
    currentStep.value = 3;
    return;
  }
  if (currentStep.value === 3) {
    await validateBasic();
    currentStep.value = 4;
  }
}

function parseLines(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map(s => s.trim())
    .filter(Boolean);
}

async function handleSubmit() {
  await validateBasic();
  submitting.value = true;
  try {
    const payload: Api.Metadata.DatasourceOperateParams = {
      ...formModel.value,
      filterConfig: {
        schemaIncludes: parseLines(filterText.value.schemaIncludes),
        schemaExcludes: parseLines(filterText.value.schemaExcludes),
        tableIncludes: parseLines(filterText.value.tableIncludes),
        tableExcludes: parseLines(filterText.value.tableExcludes)
      }
    };
    const { error } =
      props.operateType === 'add' ? await fetchCreateDatasource(payload) : await fetchUpdateDatasource(payload);
    if (!error) {
      window.$message?.success(props.operateType === 'add' ? '新增数据源成功' : '修改数据源成功');
      visible.value = false;
      emit('submitted');
    }
  } finally {
    submitting.value = false;
  }
}

async function loadInitialData() {
  const { data: apps } = await fetchGetApplicationOptions();
  appOptions.value = apps || [];

  formModel.value = createDefaultModel();
  filterText.value = { schemaIncludes: '', schemaExcludes: '', tableIncludes: '', tableExcludes: '' };
  testResult.value = null;
  originalConnSnapshot.value = {};
  restoreBasic();

  if (props.operateType === 'edit' && props.dsId) {
    currentStep.value = 2;
    loadingDetail.value = true;
    try {
      const { data } = await fetchGetDatasourceDetail(props.dsId);
      if (data) {
        formModel.value = {
          dsId: data.dsId,
          dsName: data.dsName,
          sourceCategory: data.sourceCategory,
          dsType: data.dsType,
          categoryId: data.categoryId ?? null,
          connConfig: { ...data.connConfig },
          filterConfig: data.filterConfig || {},
          connectStatus: data.connectStatus,
          status: data.status,
          appId: data.appId ?? null,
          providerCode: data.providerCode || '',
          ownerOrgCode: data.ownerOrgCode || '',
          ownerOrgName: data.ownerOrgName || '',
          manageOrgCode: data.manageOrgCode || '',
          manageOrgName: data.manageOrgName || '',
          sourceTypeCode: data.sourceTypeCode || null,
          acquireModeCode: data.acquireModeCode || null,
          collectRegionCode: data.collectRegionCode || '',
          defaultSensitivityLevel: data.defaultSensitivityLevel || '',
          updateCycleCode: data.updateCycleCode || null,
          provideMode: data.provideMode || 'PULL',
          contactName: data.contactName || '',
          contactPhone: data.contactPhone || '',
          remark: data.remark || ''
        };
        originalConnSnapshot.value = { ...data.connConfig };
        testResult.value = data.lastTestResult || null;
        const fc = data.filterConfig || {};
        filterText.value = {
          schemaIncludes: Array.isArray(fc.schemaIncludes) ? fc.schemaIncludes.join(', ') : '',
          schemaExcludes: Array.isArray(fc.schemaExcludes) ? fc.schemaExcludes.join(', ') : '',
          tableIncludes: Array.isArray(fc.tableIncludes) ? fc.tableIncludes.join(', ') : '',
          tableExcludes: Array.isArray(fc.tableExcludes) ? fc.tableExcludes.join(', ') : ''
        };
      }
    } finally {
      loadingDetail.value = false;
    }
  } else {
    const presetMeta = props.initialDsType
      ? props.typeMetas.find(t => t.supported && t.dsType === props.initialDsType)
      : null;
    if (presetMeta) {
      initDefaultsForType(presetMeta);
      currentStep.value = 2;
    } else {
      currentStep.value = 1;
      const firstSupported = props.typeMetas.find(t => t.supported);
      if (firstSupported) {
        initDefaultsForType(firstSupported);
      }
    }
    if (props.initialCategoryId !== undefined && props.initialCategoryId !== null) {
      formModel.value.categoryId = props.initialCategoryId;
    }
  }
}

watch(visible, val => {
  if (val) {
    loadInitialData();
  }
});
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    :title="operateType === 'add' ? '新建数据源向导' : '编辑数据源配置'"
    :mask-closable="false"
    :bordered="false"
    class="w-960px max-w-92vw"
    segmented
    content-class="max-h-72vh overflow-y-auto"
  >
    <NSpin :show="loadingDetail">
      <NSteps :current="currentStep" size="small" class="mb-20px">
        <NStep title="选择类型" description="两级异构 SPI" />
        <NStep title="连接与诊断" description="动态表单与分步测连" />
        <NStep title="基础与过滤" description="名称、分类与规则" />
        <NStep title="GA 治理属性" description="选填 · 合规完整度" />
      </NSteps>

      <!-- Step 1: 选择连接大类与具体数据源类型（仿 OpenMetadata 居中三列官方图标网格） -->
      <div v-show="currentStep === 1" class="flex flex-col gap-18px">
        <div v-for="group in groupedTypes" :key="group.code">
          <div class="mb-10px flex items-center gap-8px">
            <span class="text-13px text-slate-700 font-600 dark:text-slate-200">{{ group.label }}</span>
            <NTag size="tiny" :bordered="false">{{ group.code }}</NTag>
          </div>
          <div class="grid grid-cols-1 gap-12px md:grid-cols-3 sm:grid-cols-2">
            <div
              v-for="meta in group.items"
              :key="meta.dsType"
              class="relative flex items-center gap-12px rd-10px border p-14px transition-all"
              :class="[
                meta.supported
                  ? formModel.dsType === meta.dsType
                    ? 'cursor-pointer border-primary bg-primary/6 ring-1 ring-primary/30 shadow-sm'
                    : 'cursor-pointer border-slate-200/85 bg-white hover:border-primary/60 hover:shadow-xs dark:border-white/10 dark:bg-white/3'
                  : 'cursor-not-allowed border-dashed border-slate-200/70 opacity-60 dark:border-white/8'
              ]"
              @click="handleSelectType(meta)"
            >
              <DatasourceTypeIcon :type="meta.dsType" :size="44" />
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-6px">
                  <span class="truncate text-13px text-slate-800 font-600 dark:text-slate-100">
                    {{ meta.displayName }}
                  </span>
                  <NTag v-if="!meta.supported" size="tiny" :bordered="false" type="default">规划中</NTag>
                  <NTag v-else-if="formModel.dsType === meta.dsType" size="tiny" :bordered="false" type="primary">
                    已选
                  </NTag>
                </div>
                <div class="mt-4px line-clamp-2 text-11px text-slate-500 leading-16px dark:text-slate-400">
                  {{ meta.description }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Step 2: 动态表单 + 分步短路测试 -->
      <div v-show="currentStep === 2" class="flex flex-col gap-14px">
        <div
          v-if="activeTypeMeta"
          class="flex items-center justify-between rd-10px border border-slate-200/80 bg-slate-50/70 px-12px py-8px dark:border-white/10 dark:bg-white/4"
        >
          <div class="flex items-center gap-10px">
            <DatasourceTypeIcon :type="activeTypeMeta.dsType" :size="32" />
            <div>
              <div class="text-13px text-slate-800 font-600 dark:text-slate-100">
                {{ activeTypeMeta.displayName }}
              </div>
              <div class="text-11px text-slate-500 dark:text-slate-400">{{ activeTypeMeta.description }}</div>
            </div>
          </div>
          <NButton size="small" type="primary" :loading="testing" @click="handleRunTest">分步测试连接</NButton>
        </div>

        <DynamicConnForm
          v-if="activeTypeMeta"
          ref="dynamicConnFormRef"
          v-model="formModel.connConfig!"
          :schema="activeTypeMeta.formSchema"
          :is-edit="operateType === 'edit'"
          :endpoint-changed="endpointChanged"
        />

        <StepTestPanel
          v-if="activeTypeMeta"
          :step-defs="activeTypeMeta.testSteps"
          :result="testResult"
          :loading="testing"
        />
      </div>

      <!-- Step 3: 基础信息与同步过滤 -->
      <div v-show="currentStep === 3">
        <NForm ref="basicFormRef" :model="formModel" :rules="basicRules" label-placement="top" size="small">
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="数据源名称" path="dsName">
              <NInput v-model:value="formModel.dsName" placeholder="如 省厅治安旅馆业业务库" clearable />
            </NFormItemGi>
            <NFormItemGi label="所属分类" path="categoryId">
              <NSelect
                v-model:value="formModel.categoryId"
                :options="categorySelectOptions"
                placeholder="选择归属分类（可选）"
                clearable
              />
            </NFormItemGi>
            <NFormItemGi label="启用状态" path="status">
              <NRadioGroup v-model:value="formModel.status">
                <NRadio value="0">启用</NRadio>
                <NRadio value="1">停用</NRadio>
              </NRadioGroup>
            </NFormItemGi>
            <NFormItemGi label="备注" path="remark">
              <NInput v-model:value="formModel.remark" placeholder="业务用途、负责人或接入说明" clearable />
            </NFormItemGi>
          </NGrid>

          <NDivider title-placement="left">元数据同步过滤规则（选填，逗号或换行分隔正则/名称）</NDivider>
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="包含 Schema">
              <NInput
                v-model:value="filterText.schemaIncludes"
                type="textarea"
                :rows="2"
                placeholder="留空采集全部业务 Schema，如 public, biz_*"
              />
            </NFormItemGi>
            <NFormItemGi label="排除 Schema">
              <NInput
                v-model:value="filterText.schemaExcludes"
                type="textarea"
                :rows="2"
                placeholder="系统 Schema 已自动排除，可追加如 tmp_*"
              />
            </NFormItemGi>
            <NFormItemGi label="包含表名">
              <NInput
                v-model:value="filterText.tableIncludes"
                type="textarea"
                :rows="2"
                placeholder="如 t_hotel_*, sys_*"
              />
            </NFormItemGi>
            <NFormItemGi label="排除表名">
              <NInput
                v-model:value="filterText.tableExcludes"
                type="textarea"
                :rows="2"
                placeholder="如 *_bak, *_tmp"
              />
            </NFormItemGi>
          </NGrid>
        </NForm>
      </div>

      <!-- Step 4: GA 政法治理属性（默认选填 + 合规完整度实时计算） -->
      <div v-show="currentStep === 4">
        <div
          class="mb-14px flex items-center justify-between gap-12px rd-10px border border-slate-200/80 bg-slate-50/80 px-14px py-10px dark:border-white/10 dark:bg-white/4"
        >
          <div>
            <div class="text-13px text-slate-800 font-600 dark:text-slate-100">
              GA/DSJ 234 · 230 · 213 · 240 · 231 治理属性（本步选填，可随时补录）
            </div>
            <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
              关联应用系统后自动回填事权与管理单位；待正式目录编目或数据接入前再做强校验。
            </div>
          </div>
          <div class="w-160px shrink-0">
            <div class="mb-4px flex justify-between text-12px tabular-nums">
              <span class="text-slate-500 dark:text-slate-400">合规完整度</span>
              <span class="text-primary font-700">{{ liveGaScore }}%</span>
            </div>
            <NProgress
              type="line"
              :percentage="liveGaScore"
              :show-indicator="false"
              :status="liveGaScore >= 80 ? 'success' : liveGaScore >= 50 ? 'warning' : 'default'"
            />
          </div>
        </div>

        <NForm :model="formModel" label-placement="top" size="small">
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="关联来源应用系统（GADSJ 234）" :span="2">
              <NSelect
                :value="formModel.appId"
                :options="appSelectOptions"
                filterable
                clearable
                placeholder="选择已在「来源应用系统」登记的主档（选中自动回填事权/管理单位）"
                @update:value="handleAppSelect"
              />
            </NFormItemGi>
            <NFormItemGi label="事权单位代码（GA/T 380 / 信用码）">
              <NInput v-model:value="formModel.ownerOrgCode" placeholder="如 430000000000" clearable />
            </NFormItemGi>
            <NFormItemGi label="事权单位名称">
              <NInput v-model:value="formModel.ownerOrgName" placeholder="如 湖南省公安厅治安总队" clearable />
            </NFormItemGi>
            <NFormItemGi label="管理单位代码（GA/T 380 12位）">
              <NInput v-model:value="formModel.manageOrgCode" placeholder="如 430000000000" clearable />
            </NFormItemGi>
            <NFormItemGi label="管理单位名称">
              <NInput v-model:value="formModel.manageOrgName" placeholder="如 湖南省公安厅大数据中心" clearable />
            </NFormItemGi>
            <NFormItemGi label="数据来源分类（GADSJ 230 五位两级码）">
              <NSelect
                v-model:value="formModel.sourceTypeCode"
                :options="sourceTypeOptions"
                filterable
                clearable
                placeholder="选择来源分类"
              />
            </NFormItemGi>
            <NFormItemGi label="数据获取方式（GADSJ 230/231）">
              <NSelect
                v-model:value="formModel.acquireModeCode"
                :options="acquireModeOptions"
                clearable
                placeholder="侦控 / 管控 / 管理 / 公开"
              />
            </NFormItemGi>
            <NFormItemGi label="采集地行政区划代码（GADSJ 240 6位）">
              <NInput v-model:value="formModel.collectRegionCode" placeholder="如 430100（长沙市）" clearable />
            </NFormItemGi>
            <NFormItemGi label="默认记录敏感级别（GADSJ 231: 01~99）">
              <NInput
                v-model:value="formModel.defaultSensitivityLevel"
                placeholder="数值越小越敏感，如 01 / 30 / 50"
                clearable
              />
            </NFormItemGi>
            <NFormItemGi label="更新周期（GADSJ 230）">
              <NSelect
                v-model:value="formModel.updateCycleCode"
                :options="updateCycleOptions"
                clearable
                placeholder="选择更新周期"
              />
            </NFormItemGi>
            <NFormItemGi label="接入提供方式（GADSJ 210）">
              <NSelect
                v-model:value="formModel.provideMode"
                :options="provideModeOptions"
                clearable
                placeholder="主动拉取 / 被动接收"
              />
            </NFormItemGi>
            <NFormItemGi label="数据提供方联系人">
              <NInput v-model:value="formModel.contactName" placeholder="联系人姓名" clearable />
            </NFormItemGi>
            <NFormItemGi label="联系人电话">
              <NInput v-model:value="formModel.contactPhone" placeholder="联系电话或警务通号" clearable />
            </NFormItemGi>
            <NFormItemGi label="数据提供方编号（GADSJ 213 SJTGFBH）" :span="2">
              <NInput
                v-model:value="formModel.providerCode"
                placeholder="留空且填写事权单位代码时自动生成 DP-单位代码-5位流水"
                clearable
              />
            </NFormItemGi>
          </NGrid>
        </NForm>
      </div>
    </NSpin>

    <template #footer>
      <div class="w-full flex items-center justify-between">
        <NButton v-if="currentStep > (operateType === 'edit' ? 2 : 1)" size="small" @click="currentStep--">
          上一步
        </NButton>
        <span v-else></span>
        <NSpace>
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton v-if="currentStep < 4" size="small" type="primary" @click="handleNextStep">下一步</NButton>
          <NButton
            v-if="currentStep >= 3"
            size="small"
            :type="currentStep === 4 ? 'primary' : 'default'"
            :loading="submitting"
            @click="handleSubmit"
          >
            {{ currentStep === 3 ? '直接保存（跳过 GA 选填）' : '保存数据源' }}
          </NButton>
        </NSpace>
      </div>
    </template>
  </NModal>
</template>
