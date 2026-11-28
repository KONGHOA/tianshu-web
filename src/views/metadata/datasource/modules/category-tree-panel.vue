<script setup lang="tsx">
import { computed, ref } from 'vue';
import { NButton, NPopconfirm } from 'naive-ui';
import type { TreeOption } from 'naive-ui';
import {
  fetchCreateDatasourceCategory,
  fetchDeleteDatasourceCategory,
  fetchUpdateDatasourceCategory
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';

defineOptions({
  name: 'CategoryTreePanel'
});

interface Props {
  categories: Api.Metadata.DatasourceCategory[];
  totalCount: number;
  loading?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  loading: false
});

const selectedCategoryId = defineModel<CommonType.IdType | null>('selectedId', {
  default: null
});

interface Emits {
  (e: 'refresh'): void;
}

const emit = defineEmits<Emits>();

const { hasAuth } = useAuth();
const pattern = ref('');

const modalVisible = ref(false);
const modalType = ref<'add' | 'edit'>('add');
const submitting = ref(false);
const { formRef, validate, restoreValidation } = useNaiveForm();
const { createRequiredRule } = useFormRules();

const formModel = ref<Api.Metadata.DatasourceCategoryOperateParams>({
  categoryId: null,
  parentId: 0,
  categoryName: '',
  categoryCode: '',
  orderNum: 0,
  remark: ''
});

const rules = {
  categoryName: createRequiredRule('分类名称不能为空'),
  categoryCode: createRequiredRule('分类编码不能为空')
};

function mapNodes(list: Api.Metadata.DatasourceCategory[]): TreeOption[] {
  return list.map(item => ({
    key: String(item.categoryId),
    label: item.categoryName,
    raw: item,
    children: item.children?.length ? mapNodes(item.children) : undefined
  }));
}

const treeOptions = computed<TreeOption[]>(() => [
  {
    key: 'ALL',
    label: '全部数据源',
    isAll: true,
    count: props.totalCount
  },
  ...mapNodes(props.categories)
]);

const selectedKeys = computed(() => [selectedCategoryId.value ? String(selectedCategoryId.value) : 'ALL']);

function handleSelectKeys(keys: Array<string | number>) {
  const key = keys[0];
  if (!key || key === 'ALL') {
    selectedCategoryId.value = null;
    return;
  }
  selectedCategoryId.value = String(key);
}

function openAddModal(parentId: CommonType.IdType = 0) {
  modalType.value = 'add';
  formModel.value = {
    categoryId: null,
    parentId,
    categoryName: '',
    categoryCode: '',
    orderNum: 0,
    remark: ''
  };
  restoreValidation();
  modalVisible.value = true;
}

function openEditModal(item: Api.Metadata.DatasourceCategory) {
  modalType.value = 'edit';
  formModel.value = {
    categoryId: item.categoryId,
    parentId: item.parentId,
    categoryName: item.categoryName,
    categoryCode: item.categoryCode,
    orderNum: item.orderNum,
    remark: item.remark || ''
  };
  restoreValidation();
  modalVisible.value = true;
}

async function handleSubmit() {
  await validate();
  submitting.value = true;
  try {
    const { error } =
      modalType.value === 'add'
        ? await fetchCreateDatasourceCategory(formModel.value)
        : await fetchUpdateDatasourceCategory(formModel.value);
    if (!error) {
      window.$message?.success(modalType.value === 'add' ? '新增分类成功' : '更新分类成功');
      modalVisible.value = false;
      emit('refresh');
    }
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(categoryId: CommonType.IdType) {
  const { error } = await fetchDeleteDatasourceCategory(categoryId);
  if (!error) {
    window.$message?.success('删除分类成功');
    if (String(selectedCategoryId.value) === String(categoryId)) {
      selectedCategoryId.value = null;
    }
    emit('refresh');
  }
}

function renderSuffix({ option }: { option: TreeOption }) {
  if (option.isAll) {
    return (
      <span class="rd-full bg-primary/10 px-6px py-1px text-11px text-primary font-600 tabular-nums">
        {option.count as number}
      </span>
    );
  }
  const raw = option.raw as Api.Metadata.DatasourceCategory | undefined;
  if (!raw) {
    return null;
  }
  return (
    <div class="inline-flex items-center gap-4px" onClick={(e: MouseEvent) => e.stopPropagation()}>
      <span class="text-11px text-slate-400 tabular-nums">{raw.datasourceCount || 0}</span>
      {hasAuth('metadata:category:manage') && (
        <>
          <NButton text size="tiny" type="primary" onClick={() => openEditModal(raw)}>
            改
          </NButton>
          <NPopconfirm onPositiveClick={() => handleDelete(raw.categoryId)}>
            {{
              default: () => `确认删除分类「${raw.categoryName}」？`,
              trigger: () => (
                <NButton text size="tiny" type="error">
                  删
                </NButton>
              )
            }}
          </NPopconfirm>
        </>
      )}
    </div>
  );
}

const parentCategoryOptions = computed(() => [
  { label: '顶级分类', value: 0 },
  ...props.categories.map(c => ({ label: c.categoryName, value: c.categoryId }))
]);
</script>

<template>
  <NCard size="small" :bordered="false" class="h-full card-wrapper">
    <template #header>
      <div class="flex items-center justify-between gap-6px">
        <span class="text-14px font-600">数据源分类</span>
        <NButton v-if="hasAuth('metadata:category:manage')" size="tiny" type="primary" ghost @click="openAddModal(0)">
          新增
        </NButton>
      </div>
    </template>

    <NInput v-model:value="pattern" size="small" placeholder="检索分类..." clearable class="mb-10px" />

    <NSpin :show="loading">
      <NTree
        block-line
        selectable
        default-expand-all
        :pattern="pattern"
        :data="treeOptions"
        :selected-keys="selectedKeys"
        :render-suffix="renderSuffix"
        @update:selected-keys="handleSelectKeys"
      />
    </NSpin>

    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="modalType === 'add' ? '新增数据源分类' : '编辑数据源分类'"
      class="w-420px"
    >
      <NForm ref="formRef" :model="formModel" :rules="rules" label-placement="left" :label-width="84" size="small">
        <NFormItem label="上级分类" path="parentId">
          <NSelect v-model:value="formModel.parentId" :options="parentCategoryOptions" />
        </NFormItem>
        <NFormItem label="分类名称" path="categoryName">
          <NInput v-model:value="formModel.categoryName" placeholder="如 公安内部" />
        </NFormItem>
        <NFormItem label="分类编码" path="categoryCode">
          <NInput v-model:value="formModel.categoryCode" placeholder="如 GA_INTERNAL" />
        </NFormItem>
        <NFormItem label="排序" path="orderNum">
          <NInputNumber v-model:value="formModel.orderNum" :min="0" class="w-full" />
        </NFormItem>
        <NFormItem label="备注" path="remark">
          <NInput v-model:value="formModel.remark" type="textarea" :rows="2" placeholder="可选说明" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="modalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="submitting" @click="handleSubmit">保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </NCard>
</template>
