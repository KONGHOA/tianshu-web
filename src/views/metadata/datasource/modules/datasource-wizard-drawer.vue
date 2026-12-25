<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchCreateDatasource,
  fetchGetApplicationOptions,
  fetchGetDatasourceDetail,
  fetchPreviewDatasourceOrgCategoryChange,
  fetchTestDatasourceConnection,
  fetchTriggerMetadataSync,
  fetchUpdateDatasource
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { useOrgCategoryTree } from '@/hooks/business/org-category';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';
import DynamicConnForm from '../../components/dynamic-conn-form.vue';
import StepTestPanel from '../../components/step-test-panel.vue';
import SourceTypeSelect from '@/components/custom/source-type-select.vue';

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

const { hasAuth } = useAuth();
const themeStore = useThemeStore();
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');
const autoSyncAfterCreate = ref(true);

const currentStep = ref(1);
const loadingDetail = ref(false);
const testing = ref(false);
const submitting = ref(false);
const testResult = ref<Api.Metadata.TestConnectionResult | null>(null);
const appOptions = ref<Api.Metadata.Application[]>([]);
const originalConnSnapshot = ref<Record<string, any>>({});
const testedConnSignature = ref<string | null>(null);
const deletedDuplicateHint = ref('');
const originalOrgSnapshot = ref<{ categoryId: CommonType.IdType | null; orgScopeMode: Api.Metadata.OrgScopeMode }>({
  categoryId: null,
  orgScopeMode: 'SINGLE'
});
const cascadePreview = ref<Api.Metadata.OrgCategoryDryRun | null>(null);
const previewLoading = ref(false);
const { refresh: refreshGlobalOrgTree } = useOrgCategoryTree(false);

const typeKeyword = ref('');
const activeTypeCategory = ref<string | null>(null);
const showFilterRules = ref(false);

const dynamicConnFormRef = ref<InstanceType<typeof DynamicConnForm> | null>(null);
const { formRef: basicFormRef, validate: validateBasic, restoreValidation: restoreBasic } = useNaiveForm();
const { formRef: govFormRef, validate: validateGov, restoreValidation: restoreGov } = useNaiveForm();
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
    categoryId: 100001,
    orgScopeMode: 'SINGLE',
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
    provideMode: null,
    contactName: '',
    contactPhone: '',
    ignoreDeletedDuplicate: false,
    remark: ''
  };
}

function buildConnSignature(cfg?: Record<string, any> | null): string {
  if (!cfg) return '';
  const keys = Object.keys(cfg).sort();
  const normalized: Record<string, string> = {};
  for (const k of keys) {
    normalized[k] = String(cfg[k] ?? '').trim();
  }
  return JSON.stringify(normalized);
}

const basicRules = {
  dsName: createRequiredRule('数据源名称不能为空')
};

const isSingleScope = computed(() => (formModel.value.orgScopeMode || 'SINGLE') !== 'MULTI');

const govRules = computed<Record<string, App.Global.FormRule[]>>(() => {
  const required = isSingleScope.value;
  return {
    sourceTypeCode: required
      ? [{ required: true, message: '请选择数据资源来源类型（一级与二级）', trigger: ['change', 'blur'] }]
      : [],
    acquireModeCode: required ? [{ required: true, message: '请选择数据获取方式', trigger: ['change', 'blur'] }] : [],
    collectRegionCode: [
      ...(required ? [{ required: true, message: '请输入默认采集地行政区划代码', trigger: ['input', 'blur'] }] : []),
      {
        validator: (_rule, value: string) => {
          const text = String(value || '').trim();
          if (!text) return true;
          return /^\d{6}$/.test(text) ? true : new Error('请输入 6 位数字行政区划代码（如 430100）');
        },
        trigger: ['input', 'blur']
      }
    ],
    defaultSensitivityLevel: [
      ...(required ? [{ required: true, message: '请输入默认记录敏感级别（01~99）', trigger: ['input', 'blur'] }] : []),
      {
        validator: (_rule, value: string) => {
          const text = String(value || '').trim();
          if (!text) return true;
          return /^(0[1-9]|[1-9]\d)$/.test(text) ? true : new Error('请输入 01~99 两位敏感级别（如 05、50）');
        },
        trigger: ['input', 'blur']
      }
    ]
  };
});

const wizardSteps = [
  { step: 1, title: '选择引擎' },
  { step: 2, title: '连接与测试' },
  { step: 3, title: '基础与过滤' },
  { step: 4, title: '来源与权属' }
];

const minStep = computed(() => (props.operateType === 'edit' ? 2 : 1));

const typeCategoryTabs = computed(() => {
  const map = new Map<string, { code: string; label: string; total: number; supported: number }>();
  for (const item of props.typeMetas) {
    const existing = map.get(item.sourceCategory);
    if (existing) {
      existing.total += 1;
      if (item.supported) existing.supported += 1;
    } else {
      map.set(item.sourceCategory, {
        code: item.sourceCategory,
        label: item.sourceCategoryLabel,
        total: 1,
        supported: item.supported ? 1 : 0
      });
    }
  }
  return Array.from(map.values());
});

const groupedTypes = computed(() => {
  const kw = typeKeyword.value.trim().toLowerCase();
  const groups = new Map<string, { label: string; items: Api.Metadata.DatasourceTypeMeta[]; supportedCount: number }>();

  for (const item of props.typeMetas) {
    if (activeTypeCategory.value && item.sourceCategory !== activeTypeCategory.value) {
      continue;
    }
    if (kw) {
      const hay = `${item.displayName} ${item.dsType} ${item.description || ''}`.toLowerCase();
      if (!hay.includes(kw)) continue;
    }
    if (!groups.has(item.sourceCategory)) {
      groups.set(item.sourceCategory, {
        label: item.sourceCategoryLabel,
        items: [],
        supportedCount: 0
      });
    }
    const g = groups.get(item.sourceCategory)!;
    g.items.push(item);
    if (item.supported) {
      g.supportedCount += 1;
    }
  }

  return Array.from(groups.entries()).map(([code, g]) => ({
    code,
    label: g.label,
    supportedCount: g.supportedCount,
    items: [...g.items].sort((a, b) => Number(Boolean(b.supported)) - Number(Boolean(a.supported)))
  }));
});

const activeTypeMeta = computed(() => props.typeMetas.find(t => t.dsType === formModel.value.dsType) || null);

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

const activeFilterRuleCount = computed(() => {
  let count = 0;
  if (filterText.value.schemaIncludes.trim()) count += 1;
  if (filterText.value.schemaExcludes.trim()) count += 1;
  if (filterText.value.tableIncludes.trim()) count += 1;
  if (filterText.value.tableExcludes.trim()) count += 1;
  return count;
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
    window.$message?.info(`「${meta.displayName}」将在后续版本开放接入`);
    return;
  }
  if (props.operateType === 'edit') {
    return;
  }
  initDefaultsForType(meta);
}

function handleDoubleClickType(meta: Api.Metadata.DatasourceTypeMeta) {
  if (!meta.supported || props.operateType === 'edit') return;
  initDefaultsForType(meta);
  currentStep.value = 2;
}

function canJumpToStep(step: number): boolean {
  if (step === currentStep.value) return false;
  if (props.operateType === 'edit') {
    return step >= 2;
  }
  return step < currentStep.value;
}

function handleJumpStep(step: number) {
  if (canJumpToStep(step)) {
    currentStep.value = step;
  }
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
  try {
    await dynamicConnFormRef.value?.validate();
  } catch {
    return;
  }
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
      testedConnSignature.value = buildConnSignature(formModel.value.connConfig);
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
    try {
      await dynamicConnFormRef.value?.validate();
    } catch {
      return;
    }
    currentStep.value = 3;
    return;
  }
  if (currentStep.value === 3) {
    try {
      await validateBasic();
    } catch {
      return;
    }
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
  // 全步骤串联校验：任一步骤缺失均自动跳转对应步骤聚焦报错，杜绝跳步漏校验或隐藏 DOM 静默失败
  try {
    await dynamicConnFormRef.value?.validate();
  } catch {
    currentStep.value = 2;
    window.$message?.warning('请先完善连接参数配置');
    return;
  }
  try {
    await validateBasic();
  } catch {
    currentStep.value = 3;
    window.$message?.warning('请先完善基础身份信息');
    return;
  }
  try {
    await validateGov();
  } catch {
    currentStep.value = 4;
    window.$message?.warning('请先完善来源与权属必填项');
    return;
  }

  submitting.value = true;
  try {
    const curSig = buildConnSignature(formModel.value.connConfig);
    const needResetConnectStatus =
      props.operateType === 'edit' && endpointChanged.value && testedConnSignature.value !== curSig;

    const payload: Api.Metadata.DatasourceOperateParams = {
      ...formModel.value,
      connectStatus: needResetConnectStatus ? null : formModel.value.connectStatus,
      ignoreDeletedDuplicate: props.operateType === 'add' ? Boolean(formModel.value.ignoreDeletedDuplicate) : undefined,
      orgScopeMode: formModel.value.orgScopeMode || 'SINGLE',
      categoryId: formModel.value.orgScopeMode === 'MULTI' ? null : formModel.value.categoryId,
      filterConfig: {
        schemaIncludes: parseLines(filterText.value.schemaIncludes),
        schemaExcludes: parseLines(filterText.value.schemaExcludes),
        tableIncludes: parseLines(filterText.value.tableIncludes),
        tableExcludes: parseLines(filterText.value.tableExcludes)
      }
    };
    const { data: createdDsId, error } =
      props.operateType === 'add' ? await fetchCreateDatasource(payload) : await fetchUpdateDatasource(payload);
    if (!error) {
      deletedDuplicateHint.value = '';
      if (
        props.operateType === 'add' &&
        autoSyncAfterCreate.value &&
        createdDsId &&
        typeof createdDsId !== 'boolean' &&
        hasAuth('metadata:sync:execute')
      ) {
        await fetchTriggerMetadataSync({ dsId: createdDsId, syncMode: 'FULL', async: true });
        window.$message?.success('数据源已保存并自动触发首次元数据同步');
      } else {
        window.$message?.success(props.operateType === 'add' ? '新增数据源成功' : '修改数据源成功');
      }
      await refreshGlobalOrgTree();
      visible.value = false;
      emit('submitted');
    } else if (props.operateType === 'add') {
      const errMsg = String((error as any)?.response?.data?.msg || (error as any)?.message || '');
      if (errMsg.includes('回收站') || errMsg.includes('忽略回收站历史源')) {
        deletedDuplicateHint.value = errMsg;
      }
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
  testedConnSignature.value = null;
  deletedDuplicateHint.value = '';
  typeKeyword.value = '';
  activeTypeCategory.value = null;
  showFilterRules.value = false;
  restoreBasic();
  restoreGov();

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
          categoryId: data.categoryId !== null && data.categoryId !== undefined ? String(data.categoryId) : null,
          orgScopeMode: data.orgScopeMode || 'SINGLE',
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
          provideMode: data.provideMode || null,
          contactName: data.contactName || '',
          contactPhone: data.contactPhone || '',
          remark: data.remark || ''
        };
        originalConnSnapshot.value = { ...data.connConfig };
        originalOrgSnapshot.value = {
          categoryId: data.categoryId !== null && data.categoryId !== undefined ? String(data.categoryId) : null,
          orgScopeMode: data.orgScopeMode || 'SINGLE'
        };
        cascadePreview.value = null;
        testResult.value = data.lastTestResult || null;
        const fc = data.filterConfig || {};
        filterText.value = {
          schemaIncludes: Array.isArray(fc.schemaIncludes) ? fc.schemaIncludes.join(', ') : '',
          schemaExcludes: Array.isArray(fc.schemaExcludes) ? fc.schemaExcludes.join(', ') : '',
          tableIncludes: Array.isArray(fc.tableIncludes) ? fc.tableIncludes.join(', ') : '',
          tableExcludes: Array.isArray(fc.tableExcludes) ? fc.tableExcludes.join(', ') : ''
        };
        showFilterRules.value = Boolean(
          filterText.value.schemaIncludes ||
          filterText.value.schemaExcludes ||
          filterText.value.tableIncludes ||
          filterText.value.tableExcludes
        );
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
      formModel.value.categoryId = String(props.initialCategoryId);
    } else if (props.categories[0]) {
      formModel.value.categoryId = String(props.categories[0].categoryId);
    }
    cascadePreview.value = null;
  }
}

async function refreshCascadePreview() {
  if (props.operateType !== 'edit' || !formModel.value.dsId) {
    cascadePreview.value = null;
    return;
  }
  const curMode = (formModel.value.orgScopeMode || 'SINGLE') as Api.Metadata.OrgScopeMode;
  const curCat = curMode === 'MULTI' ? null : (formModel.value.categoryId ?? null);
  const changed =
    curMode !== originalOrgSnapshot.value.orgScopeMode ||
    String(curCat ?? '') !== String(originalOrgSnapshot.value.categoryId ?? '');
  if (!changed) {
    cascadePreview.value = null;
    return;
  }
  previewLoading.value = true;
  try {
    const { data, error } = await fetchPreviewDatasourceOrgCategoryChange(formModel.value.dsId, {
      categoryId: curCat,
      orgScopeMode: curMode
    });
    if (!error && data) {
      cascadePreview.value = data;
    }
  } finally {
    previewLoading.value = false;
  }
}

watch(endpointChanged, changed => {
  if (loadingDetail.value || props.operateType !== 'edit' || !changed || !activeTypeMeta.value) {
    return;
  }
  // 端点变更后自动清除掩码占位密码，促使前端立即要求输入新密码且不携带旧在线态
  const conn = formModel.value.connConfig;
  if (conn) {
    for (const field of activeTypeMeta.value.formSchema) {
      if (field.secret && String(conn[field.key] ?? '').trim() === '********') {
        conn[field.key] = '';
      }
    }
  }
});

watch(
  () => formModel.value.connConfig,
  newConn => {
    if (loadingDetail.value) return;
    const curSig = buildConnSignature(newConn);
    if (testedConnSignature.value !== null && curSig !== testedConnSignature.value) {
      testResult.value = null;
      testedConnSignature.value = null;
      formModel.value.connectStatus = props.operateType === 'edit' ? null : '0';
    } else if (props.operateType === 'edit' && endpointChanged.value && testedConnSignature.value !== curSig) {
      testResult.value = null;
      formModel.value.connectStatus = null;
    }
    deletedDuplicateHint.value = '';
    formModel.value.ignoreDeletedDuplicate = false;
  },
  { deep: true }
);

watch(
  () => formModel.value.dsName,
  () => {
    if (deletedDuplicateHint.value) {
      deletedDuplicateHint.value = '';
      formModel.value.ignoreDeletedDuplicate = false;
    }
  }
);

watch(
  () => [formModel.value.categoryId, formModel.value.orgScopeMode],
  () => {
    refreshCascadePreview();
  }
);

watch(
  () => formModel.value.orgScopeMode,
  () => {
    restoreGov();
  }
);

watch(visible, val => {
  if (val) {
    loadInitialData();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" placement="right" :width="820" :mask-closable="false" style="max-width: 92vw">
    <NDrawerContent
      :title="operateType === 'add' ? '新建数据源' : '编辑数据源配置'"
      closable
      body-content-style="padding: 0; min-height: 100%; display: flex; flex-direction: column;"
    >
      <div class="ds-wizard-scope flex flex-1 flex-col" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 顶部 Apple 分段式步骤轨道（吸顶常驻） -->
        <nav
          aria-label="配置步骤"
          class="sticky top-0 z-10 border-b border-[var(--ds-border)] bg-[var(--ds-surface-subtle)] px-20px py-12px"
        >
          <ol class="m-0 grid grid-cols-2 list-none gap-8px p-0 sm:grid-cols-4">
            <li v-for="item in wizardSteps" :key="item.step">
              <button
                type="button"
                :disabled="!canJumpToStep(item.step) && item.step !== currentStep"
                :aria-current="item.step === currentStep ? 'step' : undefined"
                class="ds-wiz-focus min-h-36px w-full flex items-center gap-8px rd-8px border px-10px py-6px text-left transition-colors"
                :class="[
                  item.step === currentStep
                    ? 'border-[var(--ds-accent)] bg-[var(--ds-surface)] text-[var(--ds-ink-primary)] shadow-xs'
                    : canJumpToStep(item.step)
                      ? 'cursor-pointer border-transparent bg-transparent text-[var(--ds-ink-secondary)] hover:border-[var(--ds-border)] hover:bg-[var(--ds-surface)] hover:text-[var(--ds-ink-primary)]'
                      : 'cursor-default border-transparent bg-transparent text-[var(--ds-ink-tertiary)]'
                ]"
                @click="handleJumpStep(item.step)"
              >
                <span
                  class="h-22px w-22px inline-flex shrink-0 items-center justify-center rd-full text-12px font-600 font-mono tabular-nums"
                  :class="
                    item.step < currentStep || (operateType === 'edit' && item.step === 1)
                      ? 'bg-[var(--ds-ok-soft)] text-[var(--ds-ok)]'
                      : item.step === currentStep
                        ? 'bg-[var(--ds-accent)] text-white'
                        : 'bg-[var(--ds-border)] text-[var(--ds-ink-secondary)]'
                  "
                >
                  <icon-carbon-checkmark
                    v-if="item.step < currentStep || (operateType === 'edit' && item.step === 1)"
                    class="text-13px"
                  />
                  <span v-else>{{ item.step }}</span>
                </span>
                <span
                  class="truncate text-13px"
                  :class="item.step === currentStep ? 'font-600 text-[var(--ds-ink-primary)]' : 'font-500'"
                >
                  {{ item.title }}
                </span>
              </button>
            </li>
          </ol>
        </nav>

        <!-- 主内容画布（铺满抽屉全高） -->
        <NSpin :show="loadingDetail" class="flex-1 bg-[var(--ds-canvas)] p-20px">
          <!-- Step 1: 引擎目录选择器 -->
          <div v-show="currentStep === 1" class="flex flex-col gap-16px">
            <!-- 紧凑筛选条：实时搜索 + 大类快捷切换 -->
            <div
              class="flex flex-wrap items-center justify-between gap-10px rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-12px py-9px"
            >
              <div role="group" aria-label="按连接大类筛选引擎" class="flex flex-wrap items-center gap-6px">
                <button
                  type="button"
                  :aria-pressed="activeTypeCategory === null"
                  class="ds-wiz-focus inline-flex h-28px cursor-pointer items-center gap-5px rd-7px border px-10px text-12.5px transition-colors"
                  :class="
                    activeTypeCategory === null
                      ? 'border-[var(--ds-accent)] bg-[var(--ds-accent-soft)] text-[var(--ds-accent)] font-600'
                      : 'border-transparent bg-transparent text-[var(--ds-ink-secondary)] hover:bg-[var(--ds-surface-hover)] hover:text-[var(--ds-ink-primary)]'
                  "
                  @click="activeTypeCategory = null"
                >
                  <span>全部</span>
                  <span class="text-12px font-mono tabular-nums opacity-85">{{ typeMetas.length }}</span>
                </button>
                <button
                  v-for="tab in typeCategoryTabs"
                  :key="tab.code"
                  type="button"
                  :aria-pressed="activeTypeCategory === tab.code"
                  class="ds-wiz-focus inline-flex h-28px cursor-pointer items-center gap-5px rd-7px border px-10px text-12.5px transition-colors"
                  :class="
                    activeTypeCategory === tab.code
                      ? 'border-[var(--ds-accent)] bg-[var(--ds-accent-soft)] text-[var(--ds-accent)] font-600'
                      : 'border-transparent bg-transparent text-[var(--ds-ink-secondary)] hover:bg-[var(--ds-surface-hover)] hover:text-[var(--ds-ink-primary)]'
                  "
                  @click="activeTypeCategory = activeTypeCategory === tab.code ? null : tab.code"
                >
                  <span>{{ tab.label }}</span>
                  <span class="text-12px font-mono tabular-nums opacity-85">{{ tab.total }}</span>
                </button>
              </div>

              <NInput
                v-model:value="typeKeyword"
                size="small"
                clearable
                placeholder="筛选引擎名称…"
                aria-label="筛选数据源引擎"
                class="w-200px"
              >
                <template #prefix>
                  <icon-carbon-search class="text-13px text-[var(--ds-ink-tertiary)]" />
                </template>
              </NInput>
            </div>

            <NEmpty v-if="groupedTypes.length === 0" description="未找到匹配的数据源引擎" class="py-36px" />

            <div v-for="group in groupedTypes" :key="group.code" class="flex flex-col gap-10px">
              <div class="flex items-center justify-between px-2px">
                <span class="text-13px text-[var(--ds-ink-primary)] font-600">{{ group.label }}</span>
                <span class="text-12px text-[var(--ds-ink-tertiary)] font-mono tabular-nums">
                  {{ group.supportedCount }} / {{ group.items.length }} 款可用
                </span>
              </div>

              <div class="grid grid-cols-1 gap-10px sm:grid-cols-2">
                <button
                  v-for="meta in group.items"
                  :key="meta.dsType"
                  type="button"
                  :aria-pressed="meta.supported && formModel.dsType === meta.dsType"
                  :aria-disabled="!meta.supported"
                  class="ds-wiz-focus ds-type-card relative flex items-start gap-12px rd-10px border p-14px text-left transition-colors"
                  :class="[
                    meta.supported
                      ? formModel.dsType === meta.dsType
                        ? 'cursor-pointer border-[var(--ds-accent)] bg-[var(--ds-accent-soft)]'
                        : 'cursor-pointer border-[var(--ds-border)] bg-[var(--ds-surface)] hover:border-[var(--ds-border-strong)] hover:bg-[var(--ds-surface-hover)]'
                      : 'cursor-not-allowed border-[var(--ds-border)] border-dashed bg-[var(--ds-surface-subtle)]'
                  ]"
                  @click="handleSelectType(meta)"
                  @dblclick="handleDoubleClickType(meta)"
                >
                  <DatasourceTypeIcon
                    :type="meta.dsType"
                    :size="40"
                    class="mt-1px shrink-0"
                    :class="meta.supported ? '' : 'opacity-55 grayscale'"
                  />

                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-6px">
                      <span
                        class="truncate text-13.5px font-600"
                        :class="meta.supported ? 'text-[var(--ds-ink-primary)]' : 'text-[var(--ds-ink-secondary)]'"
                      >
                        {{ meta.displayName }}
                      </span>
                      <icon-carbon-checkmark-filled
                        v-if="meta.supported && formModel.dsType === meta.dsType"
                        class="shrink-0 text-16px text-[var(--ds-accent)]"
                      />
                      <span
                        v-else-if="!meta.supported"
                        class="shrink-0 rd-4px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-5px py-1px text-11px text-[var(--ds-ink-tertiary)] font-500 leading-none"
                      >
                        规划中
                      </span>
                    </div>
                    <p class="m-0 mt-4px line-clamp-2 text-12px text-[var(--ds-ink-tertiary)] leading-17px">
                      {{ meta.description }}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div class="text-right text-12px text-[var(--ds-ink-tertiary)]">
              提示：双击已支持引擎可直接进入连接参数配置
            </div>
          </div>

          <!-- Step 2: 连接配置与分步诊断 -->
          <div v-show="currentStep === 2" class="flex flex-col gap-12px">
            <!-- 当前所选引擎上下文条 -->
            <div
              v-if="activeTypeMeta"
              class="flex flex-wrap items-center justify-between gap-12px rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-14px py-10px"
            >
              <div class="min-w-0 flex flex-1 items-center gap-12px">
                <DatasourceTypeIcon :type="activeTypeMeta.dsType" :size="34" class="shrink-0" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-8px">
                    <span class="truncate text-14px text-[var(--ds-ink-primary)] font-600">
                      {{ activeTypeMeta.displayName }}
                    </span>
                    <button
                      v-if="operateType === 'add'"
                      type="button"
                      class="ds-wiz-focus cursor-pointer border-0 bg-transparent p-0 text-12px text-[var(--ds-accent)] font-500 hover:underline"
                      @click="currentStep = 1"
                    >
                      更换引擎
                    </button>
                  </div>
                  <div class="mt-2px truncate text-12px text-[var(--ds-ink-tertiary)]">
                    {{ activeTypeMeta.description }}
                  </div>
                </div>
              </div>

              <NButton
                v-if="hasAuth('metadata:datasource:test')"
                size="small"
                secondary
                type="primary"
                :loading="testing"
                @click="handleRunTest"
              >
                <template #icon>
                  <icon-carbon-plug />
                </template>
                测试连通性
              </NButton>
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

          <!-- Step 3: 基础信息与渐进式同步过滤 -->
          <div v-show="currentStep === 3" class="flex flex-col gap-12px">
            <NForm ref="basicFormRef" :model="formModel" :rules="basicRules" label-placement="top" size="small">
              <!-- 分组卡片 1：基础身份 -->
              <section class="rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] p-14px">
                <div class="mb-10px text-12.5px text-[var(--ds-ink-secondary)] font-600">基础身份信息</div>
                <NGrid :cols="2" :x-gap="14">
                  <NFormItemGi label="数据源名称" path="dsName">
                    <NInput v-model:value="formModel.dsName" placeholder="如 省厅治安旅馆业业务库" clearable />
                  </NFormItemGi>
                  <NFormItemGi label="组织归属模式" path="orgScopeMode">
                    <NRadioGroup v-model:value="formModel.orgScopeMode" size="small">
                      <NRadio value="SINGLE">专库专源（统一归类）</NRadio>
                      <NRadio value="MULTI">综合数仓（多库共用）</NRadio>
                    </NRadioGroup>
                  </NFormItemGi>
                  <NFormItemGi v-if="formModel.orgScopeMode !== 'MULTI'" label="数据组织分类" path="categoryId">
                    <OrgCategorySelect
                      v-model:value="formModel.categoryId"
                      value-field="id"
                      :clearable="false"
                      placeholder="选择数据组织分类"
                    />
                  </NFormItemGi>
                  <NFormItemGi v-else label="数据组织分类">
                    <div
                      class="w-full rd-6px border border-sky-200/80 bg-sky-50/70 px-10px py-5px text-12px text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/30 dark:text-sky-200"
                    >
                      综合数仓不绑定单一分类，下属各库(Schema)与表按命名规则或人工标注各自归类
                    </div>
                  </NFormItemGi>
                  <NFormItemGi label="启用状态" path="status">
                    <NRadioGroup v-model:value="formModel.status">
                      <NRadio value="0">启用</NRadio>
                      <NRadio value="1">停用</NRadio>
                    </NRadioGroup>
                  </NFormItemGi>
                  <NFormItemGi label="备注" path="remark" :span="2">
                    <NInput v-model:value="formModel.remark" placeholder="业务用途、负责人或接入说明" clearable />
                  </NFormItemGi>
                </NGrid>
                <NAlert
                  v-if="cascadePreview"
                  type="info"
                  :bordered="false"
                  class="mt-6px text-12px"
                  title="数据组织分类级联影响预演（严格保护人工覆写）"
                >
                  保存后将自动同步更新
                  <strong>{{ cascadePreview.affectedInheritedSchemas }}</strong>
                  个继承库与
                  <strong>{{ cascadePreview.affectedInheritedTables }}</strong>
                  张继承表；已人工标注的
                  <strong>{{ cascadePreview.preservedManualSchemas }}</strong>
                  个库与
                  <strong>{{ cascadePreview.preservedManualTables }}</strong>
                  张表保持原归类不变。
                </NAlert>
              </section>

              <!-- 分组卡片 2：可折叠元数据同步过滤规则（渐进披露） -->
              <section class="mt-12px overflow-hidden rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)]">
                <button
                  type="button"
                  :aria-expanded="showFilterRules"
                  class="ds-wiz-focus min-h-42px w-full flex cursor-pointer items-center justify-between border-0 bg-[var(--ds-surface-subtle)] px-14px py-8px text-left transition-colors hover:bg-[var(--ds-surface-hover)]"
                  @click="showFilterRules = !showFilterRules"
                >
                  <div class="flex items-center gap-6px">
                    <icon-carbon-chevron-right
                      class="ds-wiz-caret text-14px text-[var(--ds-ink-tertiary)] transition-transform"
                      :class="showFilterRules ? 'rotate-90' : ''"
                    />
                    <span class="text-12.5px text-[var(--ds-ink-secondary)] font-600">元数据同步过滤规则</span>
                    <span
                      v-if="activeFilterRuleCount > 0"
                      class="rd-full bg-[var(--ds-accent-soft)] px-7px py-1px text-11.5px text-[var(--ds-accent)] font-600 font-mono tabular-nums"
                    >
                      已配 {{ activeFilterRuleCount }} 项
                    </span>
                    <span v-else class="text-12px text-[var(--ds-ink-tertiary)]">（选填，留空则采集全部业务表）</span>
                  </div>
                  <span class="text-12px text-[var(--ds-accent)] font-500">
                    {{ showFilterRules ? '收起' : '展开配置' }}
                  </span>
                </button>

                <div v-if="showFilterRules" class="border-t border-[var(--ds-border)] px-14px pb-6px pt-14px">
                  <div class="mb-10px text-12px text-[var(--ds-ink-tertiary)]">
                    支持逗号或换行分隔名称及通配符（如
                    <code class="font-mono">biz_*</code>
                    、
                    <code class="font-mono">*_tmp</code>
                    ）。
                  </div>
                  <NGrid :cols="2" :x-gap="14">
                    <NFormItemGi label="包含 Schema">
                      <NInput
                        v-model:value="filterText.schemaIncludes"
                        type="textarea"
                        :rows="2"
                        class="font-mono"
                        placeholder="留空采集全部业务 Schema，如 public, biz_*"
                      />
                    </NFormItemGi>
                    <NFormItemGi label="排除 Schema">
                      <NInput
                        v-model:value="filterText.schemaExcludes"
                        type="textarea"
                        :rows="2"
                        class="font-mono"
                        placeholder="系统 Schema 已自动排除，可追加如 tmp_*"
                      />
                    </NFormItemGi>
                    <NFormItemGi label="包含表名">
                      <NInput
                        v-model:value="filterText.tableIncludes"
                        type="textarea"
                        :rows="2"
                        class="font-mono"
                        placeholder="如 t_hotel_*, biz_*"
                      />
                    </NFormItemGi>
                    <NFormItemGi label="排除表名">
                      <NInput
                        v-model:value="filterText.tableExcludes"
                        type="textarea"
                        :rows="2"
                        class="font-mono"
                        placeholder="如 *_bak, *_tmp"
                      />
                    </NFormItemGi>
                  </NGrid>
                </div>
              </section>
            </NForm>
          </div>

          <!-- Step 4: 来源与权属属性 -->
          <div v-show="currentStep === 4" class="flex flex-col gap-12px">
            <div class="rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] px-14px py-11px">
              <div class="text-13.5px text-[var(--ds-ink-primary)] font-600">来源与权属属性</div>
              <div class="mt-3px text-12px text-[var(--ds-ink-tertiary)]">
                {{
                  isSingleScope
                    ? '专库专源需完整填写数据来源与分级属性；关联来源应用系统后可自动回填事权与管理单位。'
                    : '当前为综合数仓模式，数据来源与分级属性可留空，由下属库与表各自维护。'
                }}
              </div>
            </div>

            <NForm
              ref="govFormRef"
              :model="formModel"
              :rules="govRules"
              label-placement="top"
              size="small"
              class="flex flex-col gap-12px"
            >
              <!-- 分组 1：来源应用与权属单位 -->
              <section class="rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] p-14px">
                <div class="mb-10px text-12.5px text-[var(--ds-ink-secondary)] font-600">来源应用与权属单位</div>
                <NGrid :cols="2" :x-gap="14">
                  <NFormItemGi label="关联来源应用系统" :span="2">
                    <NSelect
                      :value="formModel.appId"
                      :options="appSelectOptions"
                      filterable
                      clearable
                      placeholder="选择已在「来源应用系统」登记的主档（选中自动回填事权/管理单位）"
                      @update:value="handleAppSelect"
                    />
                  </NFormItemGi>
                  <NFormItemGi label="事权单位代码（单位编码 / 信用码）">
                    <NInput
                      v-model:value="formModel.ownerOrgCode"
                      placeholder="如 430000000000"
                      clearable
                      class="font-mono"
                    />
                  </NFormItemGi>
                  <NFormItemGi label="事权单位名称">
                    <NInput v-model:value="formModel.ownerOrgName" placeholder="如 湖南省公安厅治安总队" clearable />
                  </NFormItemGi>
                  <NFormItemGi label="管理单位代码（12 位）">
                    <NInput
                      v-model:value="formModel.manageOrgCode"
                      placeholder="如 430000000000"
                      clearable
                      class="font-mono"
                    />
                  </NFormItemGi>
                  <NFormItemGi label="管理单位名称">
                    <NInput v-model:value="formModel.manageOrgName" placeholder="如 湖南省公安厅大数据中心" clearable />
                  </NFormItemGi>
                  <NFormItemGi label="数据提供方编号" :span="2">
                    <NInput
                      v-model:value="formModel.providerCode"
                      placeholder="留空且填写事权单位代码时自动生成 DP-单位代码-5位流水"
                      clearable
                      class="font-mono"
                    />
                  </NFormItemGi>
                </NGrid>
              </section>

              <!-- 分组 2：数据来源与分级属性 -->
              <section class="rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] p-14px">
                <div class="mb-10px text-12.5px text-[var(--ds-ink-secondary)] font-600">数据来源与分级属性</div>
                <div
                  v-if="!isSingleScope"
                  class="mb-10px rd-6px bg-[var(--ds-surface-subtle)] px-10px py-6px text-11.5px text-[var(--ds-ink-tertiary)]"
                >
                  当前数据源为「综合数仓」模式，库内各表来源与密级各不相同，以下属性可留空，由下属表各自维护。
                </div>
                <NGrid :cols="2" :x-gap="14">
                  <NFormItemGi label="数据资源来源类型" path="sourceTypeCode" :span="2">
                    <SourceTypeSelect v-model:value="formModel.sourceTypeCode" />
                  </NFormItemGi>
                </NGrid>
                <NGrid :cols="3" :x-gap="14">
                  <NFormItemGi label="数据获取方式" path="acquireModeCode">
                    <NSelect
                      v-model:value="formModel.acquireModeCode"
                      :options="acquireModeOptions"
                      clearable
                      placeholder="侦控 / 管控 / 管理 / 公开"
                    />
                  </NFormItemGi>
                  <NFormItemGi label="默认采集地行政区划（6 位）" path="collectRegionCode">
                    <NInput
                      v-model:value="formModel.collectRegionCode"
                      placeholder="如 430100，入库自动注入"
                      clearable
                      class="font-mono"
                    />
                  </NFormItemGi>
                  <NFormItemGi label="默认记录敏感级别（01~99）" path="defaultSensitivityLevel">
                    <NInput
                      v-model:value="formModel.defaultSensitivityLevel"
                      placeholder="越小越敏感，如 01 / 50"
                      clearable
                      class="font-mono"
                    />
                  </NFormItemGi>
                </NGrid>
              </section>

              <!-- 分组 3：数据提供方联系人 -->
              <section class="rd-10px border border-[var(--ds-border)] bg-[var(--ds-surface)] p-14px">
                <div class="mb-10px text-12.5px text-[var(--ds-ink-secondary)] font-600">数据提供方联系人</div>
                <NGrid :cols="2" :x-gap="14">
                  <NFormItemGi label="数据提供方联系人">
                    <NInput v-model:value="formModel.contactName" placeholder="联系人姓名" clearable />
                  </NFormItemGi>
                  <NFormItemGi label="联系人电话">
                    <NInput
                      v-model:value="formModel.contactPhone"
                      :placeholder="
                        operateType === 'edit' && formModel.contactPhone?.includes('*')
                          ? '保持原号码，如需修改请重新输入'
                          : '联系电话或警务通号'
                      "
                      clearable
                      class="font-mono"
                    />
                  </NFormItemGi>
                </NGrid>
              </section>
            </NForm>

            <!-- D-27: 回收站同名/同指纹防重拦截后的显式确认出口 -->
            <NAlert
              v-if="operateType === 'add' && deletedDuplicateHint"
              type="warning"
              title="检测到回收站历史同名或同端点数据源"
              class="rd-10px text-12.5px"
            >
              <div class="leading-19px">{{ deletedDuplicateHint }}</div>
              <div class="mt-8px flex items-center justify-between gap-10px">
                <NCheckbox
                  :checked="Boolean(formModel.ignoreDeletedDuplicate)"
                  size="small"
                  @update:checked="v => (formModel.ignoreDeletedDuplicate = Boolean(v))"
                >
                  忽略回收站历史源并强制新建（将分配全新数据源 ID）
                </NCheckbox>
              </div>
            </NAlert>
          </div>
        </NSpin>
      </div>

      <template #footer>
        <div
          class="ds-wizard-scope w-full flex flex-wrap items-center justify-between gap-12px"
          :class="{ 'is-dark': themeStore.darkMode }"
        >
          <div class="flex items-center gap-10px">
            <NButton v-if="currentStep > minStep" size="small" @click="currentStep--">
              <template #icon>
                <icon-carbon-arrow-left />
              </template>
              上一步
            </NButton>
            <span class="text-12px text-[var(--ds-ink-tertiary)] font-mono tabular-nums">
              步骤 {{ currentStep }} / 4
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-10px">
            <NCheckbox
              v-if="operateType === 'add' && currentStep === 4 && hasAuth('metadata:sync:execute')"
              v-model:checked="autoSyncAfterCreate"
              size="small"
            >
              保存后立即执行首次元数据同步
            </NCheckbox>
            <NSpace :size="8">
              <NButton size="small" quaternary @click="visible = false">取消</NButton>
              <NButton v-if="currentStep < 4" size="small" type="primary" @click="handleNextStep">下一步</NButton>
              <NButton v-if="currentStep === 4" size="small" type="primary" :loading="submitting" @click="handleSubmit">
                {{
                  operateType === 'add' && autoSyncAfterCreate && hasAuth('metadata:sync:execute')
                    ? '保存并同步'
                    : '保存数据源'
                }}
              </NButton>
            </NSpace>
          </div>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
/* 与数据源管理主屏对齐的语义色彩 Token（支持 Teleport 浮层与浅/深双模 WCAG AA） */
:global(.ds-wizard-scope) {
  --ds-canvas: #f5f6f8;
  --ds-surface: #ffffff;
  --ds-surface-subtle: #f8f9fb;
  --ds-surface-hover: #f3f5f8;
  --ds-border: #e5e7eb;
  --ds-border-strong: #d1d5db;
  --ds-ink-primary: #111827;
  --ds-ink-secondary: #4b5563;
  --ds-ink-tertiary: #596373;
  --ds-accent: #1d4ed8;
  --ds-accent-soft: #eff4ff;
  --ds-ok: #047857;
  --ds-ok-soft: #ecfdf5;
  --ds-ok-bar: #059669;
  --ds-warn: #b45309;
  --ds-warn-soft: #fffbeb;
  --ds-warn-bar: #d97706;
  --ds-err: #be123c;
  --ds-err-soft: #fff1f2;
  --ds-err-bar: #e11d48;
}

.ds-wizard-scope.is-dark {
  --ds-canvas: #111318;
  --ds-surface: #181b22;
  --ds-surface-subtle: #14171e;
  --ds-surface-hover: #1f242e;
  --ds-border: rgb(255 255 255 / 9%);
  --ds-border-strong: rgb(255 255 255 / 16%);
  --ds-ink-primary: #f1f5f9;
  --ds-ink-secondary: #a1adbf;
  --ds-ink-tertiary: #8b97ab;
  --ds-accent: #60a5fa;
  --ds-accent-soft: rgb(59 130 246 / 16%);
  --ds-ok: #34d399;
  --ds-ok-soft: rgb(16 185 129 / 14%);
  --ds-ok-bar: #10b981;
  --ds-warn: #fbbf24;
  --ds-warn-soft: rgb(245 158 11 / 14%);
  --ds-warn-bar: #f59e0b;
  --ds-err: #fb7185;
  --ds-err-soft: rgb(244 63 94 / 15%);
  --ds-err-bar: #f43f5e;
}

.ds-wiz-focus:focus-visible {
  outline: 2px solid var(--ds-accent);
  outline-offset: 1px;
}

@media (prefers-reduced-motion: reduce) {
  .ds-type-card,
  .ds-wiz-caret {
    transition: none !important;
  }
}
</style>
