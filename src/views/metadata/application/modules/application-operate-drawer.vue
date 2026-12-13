<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchCreateApplication, fetchUpdateApplication } from '@/service/api/metadata';
import { useDict } from '@/hooks/business/dict';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';

defineOptions({
  name: 'ApplicationOperateDrawer'
});

interface Props {
  operateType: NaiveUI.TableOperateType;
  rowData?: Api.Metadata.Application | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'submitted'): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', { default: false });

const { options: categoryOptions } = useDict('meta_ga_app_category');
const { options: authLevelOptions } = useDict('meta_ga_auth_level');
const { options: archTypeOptions } = useDict('meta_ga_arch_type');
const { options: usageSceneOptions } = useDict('meta_ga_usage_scene');
const { options: privacyOptions } = useDict('meta_ga_privacy_category');

const { formRef, validate, restoreValidation } = useNaiveForm();
const { createRequiredRule } = useFormRules();
const submitting = ref(false);

const model = ref<Api.Metadata.ApplicationOperateParams>(createDefaultModel());
const authLevelArr = ref<string[]>(['01']);
const usageSceneArr = ref<string[]>(['04']);
const privacyArr = ref<string[]>([]);

function createDefaultModel(): Api.Metadata.ApplicationOperateParams {
  return {
    appId: null,
    appCode: '',
    appName: '',
    appDesc: '',
    ownerOrgCode: '',
    ownerOrgName: '',
    manageOrgCode: '',
    manageOrgName: '',
    appCategoryCode: '01',
    authLevelCodes: '01',
    inUseFlag: '1',
    archType: '1',
    accessUrl: '',
    usageSceneCodes: '04',
    onlineDate: '',
    offlineDate: '',
    builderOrg: '',
    opsOrg: '',
    privacyCategories: '',
    remark: ''
  };
}

const rules = {
  appName: createRequiredRule('应用系统名称不能为空'),
  ownerOrgCode: createRequiredRule('事权单位代码不能为空'),
  manageOrgCode: createRequiredRule('管理单位代码不能为空'),
  appCategoryCode: createRequiredRule('应用系统分类不能为空')
};

const isAdd = computed(() => props.operateType === 'add');
const title = computed(() => (isAdd.value ? '新增来源应用系统' : '编辑来源应用系统'));
const submitLabel = computed(() => (isAdd.value ? '确认新增' : '保存修改'));

const onlineDateValue = computed<string | null>({
  get: () => (model.value.onlineDate ? String(model.value.onlineDate) : null),
  set: val => {
    model.value.onlineDate = val || '';
  }
});

const canCopyOwnerOrg = computed(() => Boolean(model.value.ownerOrgCode?.trim() || model.value.ownerOrgName?.trim()));

function handleCopyOwnerToManage() {
  if (model.value.ownerOrgCode?.trim()) {
    model.value.manageOrgCode = model.value.ownerOrgCode.trim();
  }
  if (model.value.ownerOrgName?.trim()) {
    model.value.manageOrgName = model.value.ownerOrgName.trim();
  }
}

function splitCodes(val?: string | null) {
  return val
    ? val
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : [];
}

function normalizeArchType(val?: string | null): string {
  const raw = (val || '').trim();
  if (!raw) return '1';
  const upper = raw.toUpperCase();
  if (upper === 'B/S' || upper === 'BS' || upper === 'B/S 架构') return '1';
  if (upper === 'C/S' || upper === 'CS' || upper === 'C/S 架构') return '2';
  return raw;
}

function initForm() {
  model.value = createDefaultModel();
  if (props.operateType === 'edit' && props.rowData) {
    Object.assign(model.value, props.rowData);
    model.value.archType = normalizeArchType(props.rowData.archType);
  }
  authLevelArr.value = splitCodes(model.value.authLevelCodes);
  usageSceneArr.value = splitCodes(model.value.usageSceneCodes);
  privacyArr.value = splitCodes(model.value.privacyCategories);
  restoreValidation();
}

async function handleSubmit() {
  await validate();
  submitting.value = true;
  try {
    const payload: Api.Metadata.ApplicationOperateParams = {
      ...model.value,
      authLevelCodes: authLevelArr.value.join(','),
      usageSceneCodes: usageSceneArr.value.join(','),
      privacyCategories: privacyArr.value.join(',')
    };
    const { error } = isAdd.value ? await fetchCreateApplication(payload) : await fetchUpdateApplication(payload);
    if (!error) {
      window.$message?.success(isAdd.value ? '新增应用系统成功' : '应用系统信息已更新');
      visible.value = false;
      emit('submitted');
    }
  } finally {
    submitting.value = false;
  }
}

watch(visible, val => {
  if (val) {
    initForm();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" :width="660">
    <NDrawerContent closable :native-scrollbar="false">
      <template #header>
        <div class="flex flex-col gap-2px">
          <span class="text-15px text-slate-900 font-600 dark:text-slate-100">{{ title }}</span>
          <span class="drawer-muted text-12px font-normal">
            维护接入业务系统的身份编号、权属单位、安全特征与部署运维台账
          </span>
        </div>
      </template>

      <NForm
        ref="formRef"
        :model="model"
        :rules="rules"
        label-placement="top"
        size="small"
        class="flex flex-col gap-14px"
      >
        <!-- 分组 1：基础身份 -->
        <section class="drawer-group">
          <h3 class="drawer-group-title">基础身份</h3>
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="应用系统名称" path="appName">
              <NInput v-model:value="model.appName" placeholder="如 湖南省旅馆业治安管理系统" clearable />
            </NFormItemGi>
            <NFormItemGi label="应用系统编号" path="appCode">
              <NInput v-model:value="model.appCode" placeholder="留空自动生成 A-事权单位-4位流水" clearable />
            </NFormItemGi>
            <NFormItemGi label="应用系统分类" path="appCategoryCode">
              <NSelect v-model:value="model.appCategoryCode" :options="categoryOptions" placeholder="请选择应用分类" />
            </NFormItemGi>
            <NFormItemGi label="架构类型与在用状态">
              <div class="w-full flex items-center gap-10px">
                <NSelect
                  v-model:value="model.archType"
                  :options="archTypeOptions"
                  placeholder="架构类型"
                  class="min-w-0 flex-1"
                />
                <div class="drawer-segmented shrink-0" role="group" aria-label="在用状态">
                  <button
                    type="button"
                    class="drawer-seg-btn"
                    :class="{ 'is-selected': model.inUseFlag === '1' }"
                    @click="model.inUseFlag = '1'"
                  >
                    在用
                  </button>
                  <button
                    type="button"
                    class="drawer-seg-btn"
                    :class="{ 'is-selected': model.inUseFlag === '0' }"
                    @click="model.inUseFlag = '0'"
                  >
                    未用
                  </button>
                </div>
              </div>
            </NFormItemGi>
            <NFormItemGi label="应用系统说明" :span="2" class="!pb-0">
              <NInput
                v-model:value="model.appDesc"
                type="textarea"
                :rows="2"
                placeholder="概述业务能力、数据覆盖范围与接入注意事项"
              />
            </NFormItemGi>
          </NGrid>
        </section>

        <!-- 分组 2：权属与管理单位 -->
        <section class="drawer-group">
          <div class="mb-10px flex items-center justify-between gap-8px">
            <h3 class="drawer-group-title !mb-0">权属与管理单位</h3>
            <NButton text size="tiny" type="primary" :disabled="!canCopyOwnerOrg" @click="handleCopyOwnerToManage">
              管理单位同事权单位
            </NButton>
          </div>
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="事权单位代码（12 位）" path="ownerOrgCode">
              <NInput v-model:value="model.ownerOrgCode" placeholder="如 430000000000" clearable />
            </NFormItemGi>
            <NFormItemGi label="事权单位名称">
              <NInput v-model:value="model.ownerOrgName" placeholder="如 湖南省公安厅" clearable />
            </NFormItemGi>
            <NFormItemGi label="管理单位代码（12 位）" path="manageOrgCode" class="!pb-0">
              <NInput v-model:value="model.manageOrgCode" placeholder="如 430000000000" clearable />
            </NFormItemGi>
            <NFormItemGi label="管理单位名称" class="!pb-0">
              <NInput v-model:value="model.manageOrgName" placeholder="如 湖南省公安厅科信总队" clearable />
            </NFormItemGi>
          </NGrid>
        </section>

        <!-- 分组 3：安全与使用特征 -->
        <section class="drawer-group">
          <h3 class="drawer-group-title">安全与使用特征</h3>
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="认证级别（多选）">
              <NSelect
                v-model:value="authLevelArr"
                :options="authLevelOptions"
                multiple
                clearable
                placeholder="请选择"
              />
            </NFormItemGi>
            <NFormItemGi label="业务使用场景（多选）">
              <NSelect
                v-model:value="usageSceneArr"
                :options="usageSceneOptions"
                multiple
                clearable
                placeholder="请选择"
              />
            </NFormItemGi>
            <NFormItemGi label="涉及安全隐私类别（多选）" :span="2" class="!pb-0">
              <NSelect
                v-model:value="privacyArr"
                :options="privacyOptions"
                multiple
                clearable
                placeholder="按实际业务涉及情况选择"
              />
            </NFormItemGi>
          </NGrid>
        </section>

        <!-- 分组 4：部署与运维信息 -->
        <section class="drawer-group">
          <h3 class="drawer-group-title">部署与运维信息</h3>
          <NGrid :cols="2" :x-gap="14">
            <NFormItemGi label="上线日期">
              <NDatePicker
                v-model:formatted-value="onlineDateValue"
                type="date"
                value-format="yyyy-MM-dd"
                clearable
                placeholder="选择上线日期"
                class="w-full"
              />
            </NFormItemGi>
            <NFormItemGi label="应用访问地址">
              <NInput v-model:value="model.accessUrl" placeholder="内网访问地址 URL" clearable />
            </NFormItemGi>
            <NFormItemGi label="承建单位名称" class="!pb-0">
              <NInput v-model:value="model.builderOrg" placeholder="应用开发或集成承建单位" clearable />
            </NFormItemGi>
            <NFormItemGi label="运维单位名称" class="!pb-0">
              <NInput v-model:value="model.opsOrg" placeholder="日常保障与运维责任单位" clearable />
            </NFormItemGi>
          </NGrid>
        </section>
      </NForm>

      <template #footer>
        <div class="w-full flex items-center justify-end gap-8px">
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="submitting" @click="handleSubmit">{{ submitLabel }}</NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.drawer-muted {
  color: #5a6577;
}

.dark .drawer-muted {
  color: #94a3b8;
}

.drawer-group {
  padding: 14px 16px 6px;
  border-radius: 10px;
  background-color: #fafbfd;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .drawer-group {
  background-color: rgba(255, 255, 255, 0.03);
  border-color: rgba(255, 255, 255, 0.08);
}

.drawer-group-title {
  margin: 0 0 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  letter-spacing: 0.01em;
}

.dark .drawer-group-title {
  color: #e2e8f0;
}

.drawer-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 28px;
  border-radius: 7px;
  background-color: #eef2f6;
}

.dark .drawer-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.drawer-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.dark .drawer-seg-btn {
  color: #b0bac9;
}

.drawer-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.dark .drawer-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.drawer-seg-btn:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: 1px;
}

@media (prefers-reduced-motion: reduce) {
  .drawer-seg-btn {
    transition: none !important;
  }
}
</style>
