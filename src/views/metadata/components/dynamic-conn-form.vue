<script setup lang="ts">
import { computed, ref } from 'vue';
import type { FormInst, FormRules } from 'naive-ui';

defineOptions({
  name: 'DynamicConnForm'
});

interface Props {
  schema: Api.Metadata.FormFieldSchema[];
  isEdit?: boolean;
  endpointChanged?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isEdit: false,
  endpointChanged: false
});

const model = defineModel<Record<string, any>>('modelValue', {
  default: () => ({})
});

const formRef = ref<FormInst | null>(null);
const showAdvanced = ref(false);

function isVisible(field: Api.Metadata.FormFieldSchema) {
  if (!field.visibleWhenKey) {
    return true;
  }
  return String(model.value[field.visibleWhenKey] ?? '') === String(field.visibleWhenValue ?? '');
}

const basicFields = computed(() => props.schema.filter(f => f.group === 'basic' && isVisible(f)));
const authFields = computed(() => props.schema.filter(f => f.group === 'auth' && isVisible(f)));
const advancedFields = computed(() => props.schema.filter(f => f.group === 'advanced' && isVisible(f)));

const formRules = computed<FormRules>(() => {
  const rules: FormRules = {};
  for (const field of props.schema) {
    if (!isVisible(field) || !field.required) {
      continue;
    }
    // 编辑模式下且端点未变时，密钥字段允许保持掩码或留空以复用原 SM4 密文
    if (props.isEdit && field.secret && !props.endpointChanged) {
      continue;
    }
    rules[field.key] = {
      required: true,
      type: field.component === 'number' ? 'number' : 'string',
      message: `${field.label}不能为空`,
      trigger: ['blur', 'change']
    };
  }
  return rules;
});

async function validate() {
  if (!formRef.value) {
    return;
  }
  await formRef.value.validate();
}

function restoreValidation() {
  formRef.value?.restoreValidation();
}

defineExpose({
  validate,
  restoreValidation
});
</script>

<template>
  <NForm ref="formRef" :model="model" :rules="formRules" label-placement="top" size="small">
    <NAlert v-if="isEdit && endpointChanged" type="warning" :bordered="false" class="mb-12px">
      检测到主机、端口、目标库或账号已发生变更，安全护栏（ConnectionSecretsGuard）要求重新输入密码后方可测试或保存。
    </NAlert>

    <div class="mb-8px text-13px text-slate-600 font-600 dark:text-slate-300">基础连接参数</div>
    <NGrid :cols="2" :x-gap="14">
      <NFormItemGi
        v-for="field in basicFields"
        :key="field.key"
        :label="field.label"
        :path="field.key"
        :span="field.component === 'textarea' ? 2 : 1"
      >
        <NInputNumber
          v-if="field.component === 'number'"
          v-model:value="model[field.key]"
          :min="1"
          :max="65535"
          :placeholder="field.placeholder"
          class="w-full"
        />
        <NSelect
          v-else-if="field.component === 'select'"
          v-model:value="model[field.key]"
          :options="field.options || []"
          :placeholder="field.placeholder"
        />
        <NInput v-else v-model:value="model[field.key]" :placeholder="field.placeholder" clearable />
      </NFormItemGi>
    </NGrid>

    <div class="mb-8px mt-4px text-13px text-slate-600 font-600 dark:text-slate-300">身份认证凭据</div>
    <NGrid :cols="2" :x-gap="14">
      <NFormItemGi v-for="field in authFields" :key="field.key" :label="field.label" :path="field.key">
        <NInput
          v-if="field.component === 'password'"
          v-model:value="model[field.key]"
          type="password"
          show-password-on="click"
          autocomplete="new-password"
          :placeholder="isEdit && !endpointChanged ? '保持 ******** 或留空则沿用原密码' : field.placeholder"
          clearable
        />
        <NInput v-else v-model:value="model[field.key]" :placeholder="field.placeholder" clearable />
      </NFormItemGi>
    </NGrid>

    <template v-if="advancedFields.length > 0">
      <div class="mb-8px mt-4px flex items-center justify-between">
        <span class="text-13px text-slate-600 font-600 dark:text-slate-300">高级连接选项</span>
        <NButton text size="tiny" type="primary" @click="showAdvanced = !showAdvanced">
          {{ showAdvanced ? '收起' : '展开配置' }}
        </NButton>
      </div>
      <NGrid v-if="showAdvanced" :cols="2" :x-gap="14">
        <NFormItemGi v-for="field in advancedFields" :key="field.key" :label="field.label" :path="field.key">
          <NSwitch v-if="field.component === 'switch'" v-model:value="model[field.key]" />
          <NSelect
            v-else-if="field.component === 'select'"
            v-model:value="model[field.key]"
            :options="field.options || []"
            :placeholder="field.placeholder"
          />
          <NInput v-else v-model:value="model[field.key]" :placeholder="field.placeholder" clearable />
        </NFormItemGi>
      </NGrid>
    </template>
  </NForm>
</template>
