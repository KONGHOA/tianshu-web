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
    // 编辑模式下且端点未变时，密钥字段允许保持掩码或留空以复用原密文
    if (props.isEdit && field.secret && !props.endpointChanged) {
      continue;
    }
    if (field.secret) {
      rules[field.key] = {
        required: true,
        trigger: ['blur', 'change'],
        validator(_rule, val) {
          const text = String(val ?? '').trim();
          if (!text) {
            return new Error(`${field.label}不能为空`);
          }
          if (text === '********') {
            return new Error(
              props.isEdit && props.endpointChanged
                ? '连接端点已变更，请重新输入真实密码（不可提交脱敏占位符）'
                : `${field.label}不能提交脱敏占位符`
            );
          }
          return true;
        }
      };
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
  <NForm
    ref="formRef"
    :model="model"
    :rules="formRules"
    label-placement="top"
    size="small"
    class="flex flex-col gap-12px"
  >
    <NAlert v-if="isEdit && endpointChanged" type="warning" :bordered="false" class="text-12.5px">
      检测到主机、端口、目标库或账号已发生变更，为保障连接凭据安全，请重新输入密码后再测试或保存。
    </NAlert>

    <!-- 分组卡片 1：基础连接参数 -->
    <section
      v-if="basicFields.length > 0"
      class="rd-10px border border-[var(--ds-border,#e5e7eb)] bg-[var(--ds-surface,#ffffff)] p-14px"
    >
      <div class="mb-10px flex items-center justify-between">
        <span class="text-12.5px text-[var(--ds-ink-secondary,#4b5563)] font-600">基础连接参数</span>
        <span class="text-12px text-[var(--ds-ink-tertiary,#596373)] font-mono tabular-nums">
          {{ basicFields.length }} 项
        </span>
      </div>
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
            class="w-full font-mono"
          />
          <NSelect
            v-else-if="field.component === 'select'"
            v-model:value="model[field.key]"
            :options="field.options || []"
            :placeholder="field.placeholder"
          />
          <NInput
            v-else-if="field.component === 'textarea'"
            v-model:value="model[field.key]"
            type="textarea"
            :rows="2"
            :placeholder="field.placeholder"
            class="font-mono"
          />
          <NInput
            v-else
            v-model:value="model[field.key]"
            :placeholder="field.placeholder"
            clearable
            class="font-mono"
          />
        </NFormItemGi>
      </NGrid>
    </section>

    <!-- 分组卡片 2：身份认证凭据 -->
    <section
      v-if="authFields.length > 0"
      class="rd-10px border border-[var(--ds-border,#e5e7eb)] bg-[var(--ds-surface,#ffffff)] p-14px"
    >
      <div class="mb-10px flex items-center justify-between">
        <span class="text-12.5px text-[var(--ds-ink-secondary,#4b5563)] font-600">身份认证凭据</span>
        <span class="text-12px text-[var(--ds-ink-tertiary,#596373)]">凭据落库加密存储</span>
      </div>
      <NGrid :cols="2" :x-gap="14">
        <NFormItemGi v-for="field in authFields" :key="field.key" :label="field.label" :path="field.key">
          <NInput
            v-if="field.component === 'password'"
            v-model:value="model[field.key]"
            type="password"
            show-password-on="click"
            autocomplete="new-password"
            :placeholder="isEdit && !endpointChanged ? '保持原密文，如需修改请重新输入' : field.placeholder"
            clearable
          />
          <NInput v-else v-model:value="model[field.key]" :placeholder="field.placeholder" clearable />
        </NFormItemGi>
      </NGrid>
    </section>

    <!-- 分组卡片 3：可折叠高级连接选项（渐进披露） -->
    <section
      v-if="advancedFields.length > 0"
      class="overflow-hidden rd-10px border border-[var(--ds-border,#e5e7eb)] bg-[var(--ds-surface,#ffffff)]"
    >
      <button
        type="button"
        :aria-expanded="showAdvanced"
        class="ds-form-focus min-h-40px w-full flex cursor-pointer items-center justify-between border-0 bg-[var(--ds-surface-subtle,#f8f9fb)] px-14px py-8px text-left transition-colors hover:bg-[var(--ds-surface-hover,#f3f5f8)]"
        @click="showAdvanced = !showAdvanced"
      >
        <div class="flex items-center gap-6px">
          <icon-carbon-chevron-right
            class="ds-form-caret text-14px text-[var(--ds-ink-tertiary,#596373)] transition-transform"
            :class="showAdvanced ? 'rotate-90' : ''"
          />
          <span class="text-12.5px text-[var(--ds-ink-secondary,#4b5563)] font-600">高级连接选项</span>
          <span class="text-12px text-[var(--ds-ink-tertiary,#596373)] font-mono tabular-nums">
            （{{ advancedFields.length }} 项选填）
          </span>
        </div>
        <span class="text-12px text-[var(--ds-accent,#1d4ed8)] font-500">
          {{ showAdvanced ? '收起' : '展开配置' }}
        </span>
      </button>

      <div v-show="showAdvanced" class="border-t border-[var(--ds-border,#e5e7eb)] px-14px pb-4px pt-14px">
        <NGrid :cols="2" :x-gap="14">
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
      </div>
    </section>
  </NForm>
</template>

<style scoped>
.ds-form-focus:focus-visible {
  outline: 2px solid var(--ds-accent, #1d4ed8);
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .ds-form-caret {
    transition: none !important;
  }
}
</style>
