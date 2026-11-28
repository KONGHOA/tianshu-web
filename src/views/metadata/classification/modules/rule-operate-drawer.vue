<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { FormInst, FormRules } from 'naive-ui';
import { fetchCreateClassificationRule, fetchUpdateClassificationRule } from '@/service/api/metadata';
import { useDict } from '@/hooks/business/dict';

defineOptions({ name: 'RuleOperateDrawer' });

interface Props {
  operateType: 'add' | 'edit';
  rowData?: Api.Metadata.ClassificationRule | null;
  validators: Api.Metadata.EntityValidatorMeta[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'submitted'): void;
  (e: 'openTest', rule: Api.Metadata.ClassificationRuleOperateParams): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const { options: categoryOptions } = useDict('meta_entity_category');
const { options: matchModeOptions } = useDict('meta_cls_match_mode');
const { options: fieldCategoryOptions } = useDict('meta_ga_field_category');
const { options: sensitivityOptions } = useDict('meta_ga_sensitivity_category');
const { options: maskStrategyOptions } = useDict('meta_mask_strategy');

const formRef = ref<FormInst | null>(null);
const submitting = ref(false);

const contentMatchTypeOptions = [
  { label: '内置真校验器 (BUILTIN_VALIDATOR)', value: 'BUILTIN_VALIDATOR' },
  { label: '整值正则匹配 (REGEX_EXACT)', value: 'REGEX_EXACT' },
  { label: '自由文本包含提取 (REGEX_CONTAINS)', value: 'REGEX_CONTAINS' },
  { label: '枚举词表精确命中 (DICT_SET)', value: 'DICT_SET' }
];

const validatorOptions = computed(() =>
  props.validators.map(v => ({
    label: `${v.name} (${v.code})`,
    value: v.code
  }))
);

const isBuiltinEdit = computed(() => props.operateType === 'edit' && props.rowData?.isBuiltin === '1');
const drawerTitle = computed(() =>
  props.operateType === 'add' ? '新建自定义公安实体规则' : `编辑实体规则 — ${props.rowData?.ruleName || ''}`
);

function createDefaultModel(): Api.Metadata.ClassificationRuleOperateParams {
  return {
    ruleId: null,
    ruleCode: '',
    ruleName: '',
    entityCategory: 'CUSTOM',
    matchMode: 'CONTENT_OR_META',
    contentMatchType: 'REGEX_EXACT',
    contentPattern: '',
    validatorCode: '',
    columnNamePattern: '',
    columnCommentPattern: '',
    targetDataTypes: 'VARCHAR,TEXT,BIGINT',
    skipPk: '1',
    hitThreshold: 60,
    mixedAlertThreshold: 1,
    mixedMinHits: 3,
    fieldCategoryCode: '',
    sensitivityCategoryCode: '',
    maskStrategy: 'GENERIC',
    priority: 100,
    enabled: '1',
    remark: ''
  };
}

const model = reactive<Api.Metadata.ClassificationRuleOperateParams>(createDefaultModel());

const selectedValidatorDesc = computed(() => {
  const hit = props.validators.find(v => v.code === model.validatorCode);
  return hit?.description || '';
});

const rules: FormRules = {
  ruleCode: [
    { required: true, message: '请输入规则唯一编码', trigger: ['input', 'blur'] },
    {
      pattern: /^[A-Z][A-Z0-9_]{1,63}$/,
      message: '需大写字母开头，仅含大写字母、数字与下划线（2~64位）',
      trigger: ['input', 'blur']
    }
  ],
  ruleName: [{ required: true, message: '请输入规则名称', trigger: ['input', 'blur'] }],
  entityCategory: [{ required: true, message: '请选择实体分组', trigger: 'change' }],
  matchMode: [{ required: true, message: '请选择匹配模式', trigger: 'change' }]
};

const showContentConfig = computed(() => model.matchMode !== 'META_ONLY');
const showMetaConfig = computed(() => model.matchMode !== 'CONTENT_ONLY');

const contentPatternLabel = computed(() => {
  if (model.contentMatchType === 'BUILTIN_VALIDATOR') return '可选内容提取正则（自由文本子串抽取）';
  if (model.contentMatchType === 'DICT_SET') return '枚举词表（逗号或换行分隔）';
  return '内容正则表达式';
});

const contentPatternPlaceholder = computed(() => {
  if (model.contentMatchType === 'BUILTIN_VALIDATOR') {
    return '可选，如 (?<![0-9A-Za-z])[1-9]\\d{16}[0-9Xx](?![0-9A-Za-z])，用于从备注长文本抽取候选串再过真校验器';
  }
  if (model.contentMatchType === 'DICT_SET') {
    return '多个词条以英文/中文逗号或换行分隔，例如：刑事案件,行政案件,交通肇事';
  }
  if (model.contentMatchType === 'REGEX_CONTAINS') {
    return '匹配包含的局部正则，例如：JQ\\d{10}';
  }
  return '整值匹配正则，例如：^JQ2026\\d{6}$';
});

function syncFormFromProps() {
  Object.assign(model, createDefaultModel());
  if (props.operateType === 'edit' && props.rowData) {
    Object.assign(model, {
      ruleId: props.rowData.ruleId,
      ruleCode: props.rowData.ruleCode,
      ruleName: props.rowData.ruleName,
      entityCategory: props.rowData.entityCategory || 'CUSTOM',
      matchMode: props.rowData.matchMode || 'CONTENT_OR_META',
      contentMatchType:
        props.rowData.matchMode === 'META_ONLY' ? 'NONE' : props.rowData.contentMatchType || 'REGEX_EXACT',
      contentPattern: props.rowData.contentPattern || '',
      validatorCode: props.rowData.validatorCode || '',
      columnNamePattern: props.rowData.columnNamePattern || '',
      columnCommentPattern: props.rowData.columnCommentPattern || '',
      targetDataTypes: props.rowData.targetDataTypes || 'VARCHAR,TEXT,BIGINT',
      skipPk: props.rowData.skipPk || '1',
      hitThreshold: Number(props.rowData.hitThreshold ?? 60),
      mixedAlertThreshold: Number(props.rowData.mixedAlertThreshold ?? 0),
      mixedMinHits: Number(props.rowData.mixedMinHits ?? 3),
      fieldCategoryCode: props.rowData.fieldCategoryCode || '',
      sensitivityCategoryCode: props.rowData.sensitivityCategoryCode || '',
      maskStrategy: props.rowData.maskStrategy || 'GENERIC',
      priority: Number(props.rowData.priority ?? 100),
      enabled: props.rowData.enabled || '1',
      remark: props.rowData.remark || ''
    });
  }
}

function buildPayload(): Api.Metadata.ClassificationRuleOperateParams {
  return {
    ...model,
    ruleCode: model.ruleCode.trim().toUpperCase(),
    contentMatchType: model.matchMode === 'META_ONLY' ? 'NONE' : model.contentMatchType
  };
}

async function handleSubmit() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  submitting.value = true;
  try {
    const payload = buildPayload();
    const { error } =
      props.operateType === 'add'
        ? await fetchCreateClassificationRule(payload)
        : await fetchUpdateClassificationRule(payload);
    if (!error) {
      window.$message?.success(props.operateType === 'add' ? '自定义公安实体规则已创建' : '实体识别规则已更新');
      visible.value = false;
      emit('submitted');
    }
  } finally {
    submitting.value = false;
  }
}

async function handleOpenSandbox() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  emit('openTest', buildPayload());
}

watch(visible, show => {
  if (show) {
    syncFormFromProps();
  }
});

watch(
  () => model.matchMode,
  mode => {
    if (mode === 'META_ONLY') {
      model.contentMatchType = 'NONE';
    } else if (model.contentMatchType === 'NONE') {
      model.contentMatchType = 'REGEX_EXACT';
    }
  }
);
</script>

<template>
  <NDrawer v-model:show="visible" :width="640" display-directive="show">
    <NDrawerContent :title="drawerTitle" closable :native-scrollbar="false">
      <NAlert v-if="isBuiltinEdit" type="info" size="small" class="mb-12px">
        系统预置规则的编码不可更改（保证与内置字典一致），其余匹配正则、双阈值、231 映射与脱敏策略均可按业务自由调优。
      </NAlert>

      <NForm ref="formRef" :model="model" :rules="rules" label-placement="top" size="small">
        <NDivider title-placement="left" class="!my-8px">基础信息</NDivider>
        <NGrid :cols="2" :x-gap="12">
          <NGridItem>
            <NFormItem label="规则编码 (大写)" path="ruleCode">
              <NInput
                v-model:value="model.ruleCode"
                :disabled="isBuiltinEdit"
                placeholder="如 CUSTOM_CASE_NO"
                @update:value="v => (model.ruleCode = v.toUpperCase())"
              />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="规则名称" path="ruleName">
              <NInput v-model:value="model.ruleName" placeholder="如 警情编号 / 涉案资金账号" />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="实体分组" path="entityCategory">
              <NSelect v-model:value="model.entityCategory" :options="categoryOptions" placeholder="选择分组" />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="评估优先级（越小越先）" path="priority">
              <NInputNumber v-model:value="model.priority" :min="1" :max="9999" class="w-full" />
            </NFormItem>
          </NGridItem>
        </NGrid>

        <NDivider title-placement="left" class="!my-8px">匹配规则与内容真校验器</NDivider>
        <NGrid :cols="2" :x-gap="12">
          <NGridItem>
            <NFormItem label="匹配模式" path="matchMode">
              <NSelect v-model:value="model.matchMode" :options="matchModeOptions" />
            </NFormItem>
          </NGridItem>
          <NGridItem v-if="showContentConfig">
            <NFormItem label="内容匹配类型" path="contentMatchType">
              <NSelect v-model:value="model.contentMatchType" :options="contentMatchTypeOptions" />
            </NFormItem>
          </NGridItem>
        </NGrid>

        <NFormItem
          v-if="showContentConfig && model.contentMatchType === 'BUILTIN_VALIDATOR'"
          label="选择内置真校验器"
          path="validatorCode"
        >
          <div class="w-full flex flex-col gap-4px">
            <NSelect
              v-model:value="model.validatorCode"
              :options="validatorOptions"
              filterable
              placeholder="选择 12 类内置国标/国际强校验算法"
            />
            <span v-if="selectedValidatorDesc" class="text-11px text-slate-400">{{ selectedValidatorDesc }}</span>
          </div>
        </NFormItem>

        <NFormItem v-if="showContentConfig" :label="contentPatternLabel" path="contentPattern">
          <NInput
            v-model:value="model.contentPattern"
            type="textarea"
            :rows="2"
            :placeholder="contentPatternPlaceholder"
            class="font-mono"
          />
        </NFormItem>

        <NGrid v-if="showMetaConfig" :cols="2" :x-gap="12">
          <NGridItem>
            <NFormItem label="物理列名正则（不区分大小写）" path="columnNamePattern">
              <NInput
                v-model:value="model.columnNamePattern"
                placeholder="如 (?i)(sfzh|gmsfhm|id_card)"
                class="font-mono"
              />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="列注释/中文名关键词正则" path="columnCommentPattern">
              <NInput v-model:value="model.columnCommentPattern" placeholder="如 (身份证|证件号|警号)" />
            </NFormItem>
          </NGridItem>
        </NGrid>

        <NGrid :cols="3" :x-gap="12">
          <NGridItem :span="2">
            <NFormItem label="适用数据类型（逗号分隔）" path="targetDataTypes">
              <NInput v-model:value="model.targetDataTypes" placeholder="VARCHAR,TEXT,BIGINT" class="font-mono" />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="自动跳过主键列" path="skipPk">
              <NSwitch v-model:value="model.skipPk" checked-value="1" unchecked-value="0" />
            </NFormItem>
          </NGridItem>
        </NGrid>

        <NDivider title-placement="left" class="!my-8px">双阈值裁定策略</NDivider>
        <NGrid :cols="3" :x-gap="12">
          <NGridItem>
            <NFormItem label="主命中阈值 (%)" path="hitThreshold">
              <NInputNumber v-model:value="model.hitThreshold" :min="1" :max="100" :step="5" class="w-full" />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="混杂预警阈值 (%)" path="mixedAlertThreshold">
              <NInputNumber v-model:value="model.mixedAlertThreshold" :min="0" :max="100" :step="0.5" class="w-full" />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="混杂最少命中条数" path="mixedMinHits">
              <NInputNumber v-model:value="model.mixedMinHits" :min="1" :max="1000" class="w-full" />
            </NFormItem>
          </NGridItem>
        </NGrid>

        <NDivider title-placement="left" class="!my-8px">GADSJ 231 分级推荐与动态脱敏联动</NDivider>
        <NGrid :cols="3" :x-gap="12">
          <NGridItem>
            <NFormItem label="推荐 231 字段分类" path="fieldCategoryCode">
              <NSelect
                v-model:value="model.fieldCategoryCode"
                :options="fieldCategoryOptions"
                clearable
                filterable
                placeholder="17 类字段分类"
              />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="推荐 231 敏感度" path="sensitivityCategoryCode">
              <NSelect
                v-model:value="model.sensitivityCategoryCode"
                :options="sensitivityOptions"
                clearable
                filterable
                placeholder="8 类敏感度分级"
              />
            </NFormItem>
          </NGridItem>
          <NGridItem>
            <NFormItem label="样例预览脱敏策略" path="maskStrategy">
              <NSelect v-model:value="model.maskStrategy" :options="maskStrategyOptions" placeholder="脱敏遮罩策略" />
            </NFormItem>
          </NGridItem>
        </NGrid>

        <NFormItem label="规则说明备注" path="remark">
          <NInput v-model:value="model.remark" type="textarea" :rows="2" placeholder="填写业务适用场景或校验口径说明" />
        </NFormItem>
      </NForm>

      <template #footer>
        <div class="w-full flex items-center justify-between">
          <NButton size="small" secondary type="info" @click="handleOpenSandbox">在线沙箱试算</NButton>
          <div class="flex items-center gap-8px">
            <NButton size="small" @click="visible = false">取消</NButton>
            <NButton size="small" type="primary" :loading="submitting" @click="handleSubmit">保存规则</NButton>
          </div>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
