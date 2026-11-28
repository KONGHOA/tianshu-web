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

const title = computed(() =>
  props.operateType === 'add' ? '新增来源应用系统（GADSJ 234）' : '编辑来源应用系统（GADSJ 234）'
);

function splitCodes(val?: string | null) {
  return val
    ? val
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : [];
}

function initForm() {
  model.value = createDefaultModel();
  if (props.operateType === 'edit' && props.rowData) {
    Object.assign(model.value, props.rowData);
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
    const { error } =
      props.operateType === 'add' ? await fetchCreateApplication(payload) : await fetchUpdateApplication(payload);
    if (!error) {
      window.$message?.success(props.operateType === 'add' ? '新增应用系统成功' : '更新应用系统成功');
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
  <NDrawer v-model:show="visible" :width="640">
    <NDrawerContent :title="title" closable>
      <NForm ref="formRef" :model="model" :rules="rules" label-placement="top" size="small">
        <NGrid :cols="2" :x-gap="14">
          <NFormItemGi label="应用系统名称（YYXTMC）" path="appName">
            <NInput v-model:value="model.appName" placeholder="如 湖南省旅馆业治安管理系统" clearable />
          </NFormItemGi>
          <NFormItemGi label="应用系统编号（YYXTBH）" path="appCode">
            <NInput v-model:value="model.appCode" placeholder="留空自动生成 A-事权单位-4位流水" clearable />
          </NFormItemGi>
          <NFormItemGi label="应用系统分类（234 B.1）" path="appCategoryCode">
            <NSelect v-model:value="model.appCategoryCode" :options="categoryOptions" />
          </NFormItemGi>
          <NFormItemGi label="系统架构与在用状态">
            <div class="w-full flex items-center gap-12px">
              <NSelect v-model:value="model.archType" :options="archTypeOptions" class="flex-1" />
              <NRadioGroup v-model:value="model.inUseFlag">
                <NRadio value="1">在用</NRadio>
                <NRadio value="0">未用</NRadio>
              </NRadioGroup>
            </div>
          </NFormItemGi>
          <NFormItemGi label="事权单位代码（GA/T 380 12位）" path="ownerOrgCode">
            <NInput v-model:value="model.ownerOrgCode" placeholder="如 430000000000" clearable />
          </NFormItemGi>
          <NFormItemGi label="事权单位名称">
            <NInput v-model:value="model.ownerOrgName" placeholder="如 湖南省公安厅" clearable />
          </NFormItemGi>
          <NFormItemGi label="管理单位代码（GA/T 380 12位）" path="manageOrgCode">
            <NInput v-model:value="model.manageOrgCode" placeholder="如 430000000000" clearable />
          </NFormItemGi>
          <NFormItemGi label="管理单位名称">
            <NInput v-model:value="model.manageOrgName" placeholder="如 湖南省公安厅科信总队" clearable />
          </NFormItemGi>
          <NFormItemGi label="认证级别（234 B.2 多选）">
            <NSelect v-model:value="authLevelArr" :options="authLevelOptions" multiple clearable />
          </NFormItemGi>
          <NFormItemGi label="业务使用场景（234 B.3 多选）">
            <NSelect v-model:value="usageSceneArr" :options="usageSceneOptions" multiple clearable />
          </NFormItemGi>
          <NFormItemGi label="应用访问地址">
            <NInput v-model:value="model.accessUrl" placeholder="内网访问地址 URL" clearable />
          </NFormItemGi>
          <NFormItemGi label="上线日期">
            <NInput v-model:value="model.onlineDate" placeholder="YYYY-MM-DD" clearable />
          </NFormItemGi>
          <NFormItemGi label="承建单位名称">
            <NInput v-model:value="model.builderOrg" placeholder="选填" clearable />
          </NFormItemGi>
          <NFormItemGi label="运维单位名称">
            <NInput v-model:value="model.opsOrg" placeholder="选填" clearable />
          </NFormItemGi>
          <NFormItemGi label="涉及安全隐私类别（234 4.2 多选）" :span="2">
            <NSelect v-model:value="privacyArr" :options="privacyOptions" multiple clearable />
          </NFormItemGi>
          <NFormItemGi label="应用系统说明（YYXTSM）" :span="2">
            <NInput
              v-model:value="model.appDesc"
              type="textarea"
              :rows="2"
              placeholder="业务能力、数据覆盖与注意事项"
            />
          </NFormItemGi>
        </NGrid>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="submitting" @click="handleSubmit">保存</NButton>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
