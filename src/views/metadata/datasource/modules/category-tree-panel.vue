<script setup lang="tsx">
import { computed, h, ref } from 'vue';
import type { DropdownOption } from 'naive-ui';
import IconCarbonAdd from '~icons/carbon/add';
import IconCarbonEdit from '~icons/carbon/edit';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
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
  loadError?: string;
  embedded?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  loadError: '',
  embedded: false
});

const selectedCategoryId = defineModel<CommonType.IdType | null>('selectedId', {
  default: null
});

interface Emits {
  (e: 'refresh'): void;
  (e: 'selected'): void;
}

const emit = defineEmits<Emits>();

const { hasAuth } = useAuth();
const pattern = ref('');
const collapsedIds = ref<Set<string>>(new Set());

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

interface FlatCategoryRow {
  item: Api.Metadata.DatasourceCategory;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

function filterTree(nodes: Api.Metadata.DatasourceCategory[], kw: string): Api.Metadata.DatasourceCategory[] {
  if (!kw) return nodes;
  const result: Api.Metadata.DatasourceCategory[] = [];
  for (const node of nodes) {
    const matchedChildren = node.children?.length ? filterTree(node.children, kw) : [];
    const selfMatch = node.categoryName.toLowerCase().includes(kw) || node.categoryCode.toLowerCase().includes(kw);
    if (selfMatch || matchedChildren.length > 0) {
      result.push({
        ...node,
        children: matchedChildren
      });
    }
  }
  return result;
}

const flatRows = computed<FlatCategoryRow[]>(() => {
  const kw = pattern.value.trim().toLowerCase();
  const source = filterTree(props.categories, kw);
  const rows: FlatCategoryRow[] = [];

  const walk = (list: Api.Metadata.DatasourceCategory[], depth: number) => {
    for (const item of list) {
      const key = String(item.categoryId);
      const hasChildren = Boolean(item.children && item.children.length > 0);
      const expanded = kw ? true : !collapsedIds.value.has(key);
      rows.push({ item, depth, hasChildren, expanded });
      if (hasChildren && expanded) {
        walk(item.children, depth + 1);
      }
    }
  };

  walk(source, 0);
  return rows;
});

const parentCategoryOptions = computed(() => {
  const options: Array<{ label: string; value: CommonType.IdType }> = [{ label: '顶级分类', value: 0 }];
  const editingId = formModel.value.categoryId ? String(formModel.value.categoryId) : '';

  const walk = (list: Api.Metadata.DatasourceCategory[], prefix = '') => {
    for (const c of list) {
      if (editingId && String(c.categoryId) === editingId) continue;
      const label = prefix ? `${prefix} / ${c.categoryName}` : c.categoryName;
      options.push({ label, value: c.categoryId });
      if (c.children?.length) {
        walk(c.children, label);
      }
    }
  };

  walk(props.categories);
  return options;
});

const isAllSelected = computed(() => selectedCategoryId.value === null || selectedCategoryId.value === undefined);

function isSelected(categoryId: CommonType.IdType) {
  return !isAllSelected.value && String(selectedCategoryId.value) === String(categoryId);
}

function selectAll() {
  selectedCategoryId.value = null;
  emit('selected');
}

function selectCategory(categoryId: CommonType.IdType) {
  selectedCategoryId.value = String(categoryId);
  emit('selected');
}

function toggleExpand(categoryId: CommonType.IdType) {
  const key = String(categoryId);
  const next = new Set(collapsedIds.value);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  collapsedIds.value = next;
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

function getRowActionOptions(): DropdownOption[] {
  return [
    {
      label: '添加子分类',
      key: 'add-child',
      icon: () => h(IconCarbonAdd, { class: 'text-14px' })
    },
    {
      label: '编辑分类',
      key: 'edit',
      icon: () => h(IconCarbonEdit, { class: 'text-14px' })
    },
    { type: 'divider', key: 'd1' },
    {
      label: '删除分类',
      key: 'delete',
      icon: () => h(IconCarbonTrashCan, { class: 'text-14px text-[#BE123C] dark:text-[#FB7185]' }),
      props: { class: '!text-[#BE123C] dark:!text-[#FB7185]' }
    }
  ];
}

function confirmDelete(item: Api.Metadata.DatasourceCategory) {
  window.$dialog?.warning({
    title: '删除数据源分类',
    content: `确认删除分类「${item.categoryName}」？若分类下存在子分类或已挂载数据源，系统将自动拦截保护。`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      await handleDelete(item.categoryId);
    }
  });
}

function handleRowMenuSelect(key: string, item: Api.Metadata.DatasourceCategory) {
  if (key === 'add-child') {
    openAddModal(item.categoryId);
  } else if (key === 'edit') {
    openEditModal(item);
  } else if (key === 'delete') {
    confirmDelete(item);
  }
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
</script>

<template>
  <nav
    aria-label="数据源分类目录"
    class="ds-cat-panel h-full flex flex-col overflow-hidden"
    :class="
      embedded
        ? 'bg-transparent'
        : 'rd-12px border border-[var(--ds-border,#e5e7eb)] bg-[var(--ds-surface-subtle,#f8f9fb)]'
    "
  >
    <!-- 顶部栏 -->
    <div class="flex shrink-0 items-center justify-between border-b border-[var(--ds-border,#e5e7eb)] px-14px py-11px">
      <span class="text-13px text-[var(--ds-ink-primary,#111827)] font-600 tracking-wide">分类目录</span>
      <NTooltip v-if="hasAuth('metadata:category:manage')" trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="新增分类"
            class="ds-focus-ring h-28px w-28px flex cursor-pointer items-center justify-center rd-7px border border-[var(--ds-border,#e5e7eb)] bg-[var(--ds-surface,#ffffff)] text-[var(--ds-ink-secondary,#4b5563)] transition-colors hover:border-[var(--ds-accent,#1d4ed8)] hover:text-[var(--ds-accent,#1d4ed8)]"
            @click="openAddModal(0)"
          >
            <icon-carbon-add class="text-16px" />
          </button>
        </template>
        新增分类
      </NTooltip>
    </div>

    <!-- 搜索与纯净两级分类树 -->
    <div class="min-h-0 flex flex-1 flex-col gap-10px p-10px">
      <NInput v-model:value="pattern" size="small" placeholder="筛选分类" clearable aria-label="筛选分类">
        <template #prefix>
          <icon-carbon-search class="text-13px text-[var(--ds-ink-tertiary,#596373)]" />
        </template>
      </NInput>

      <!-- 加载失败显性错误与重试态 -->
      <NAlert v-if="loadError" type="error" :bordered="false" class="text-12px">
        <div class="flex flex-col gap-6px">
          <span>{{ loadError }}</span>
          <div>
            <NButton size="tiny" type="error" secondary @click="emit('refresh')">重新加载分类</NButton>
          </div>
        </div>
      </NAlert>

      <NSpin :show="loading" class="min-h-180px flex-1 overflow-y-auto">
        <div role="tree" aria-label="数据源分类树" class="flex flex-col gap-2px text-13px">
          <!-- 根节点：全部数据源 -->
          <div
            role="treeitem"
            :aria-selected="isAllSelected"
            tabindex="0"
            class="ds-focus-ring group min-h-34px flex cursor-pointer items-center justify-between gap-6px rd-8px px-10px py-6px transition-colors"
            :class="
              isAllSelected
                ? 'bg-[var(--ds-accent-soft,#eff4ff)] text-[var(--ds-accent,#1d4ed8)] font-600'
                : 'text-[var(--ds-ink-primary,#111827)] hover:bg-[var(--ds-surface-hover,#f3f5f8)]'
            "
            @click="selectAll"
            @keydown.enter.prevent="selectAll"
            @keydown.space.prevent="selectAll"
          >
            <div class="min-w-0 flex items-center gap-8px">
              <icon-carbon-folder-open
                class="shrink-0 text-15px"
                :class="isAllSelected ? 'text-[var(--ds-accent,#1d4ed8)]' : 'text-[var(--ds-ink-tertiary,#596373)]'"
              />
              <span class="truncate">全部数据源</span>
            </div>
            <span
              class="shrink-0 text-12px font-mono tabular-nums"
              :class="isAllSelected ? 'text-[var(--ds-accent,#1d4ed8)]' : 'text-[var(--ds-ink-tertiary,#596373)]'"
            >
              {{ totalCount }}
            </span>
          </div>

          <!-- 空态 -->
          <div
            v-if="!loading && !loadError && flatRows.length === 0"
            class="py-20px text-center text-12px text-[var(--ds-ink-tertiary,#596373)]"
          >
            {{ pattern.trim() ? '无匹配分类' : '暂无自定义分类' }}
          </div>

          <!-- 递归缩进树节点 -->
          <div
            v-for="row in flatRows"
            :key="String(row.item.categoryId)"
            role="treeitem"
            :aria-selected="isSelected(row.item.categoryId)"
            :aria-expanded="row.hasChildren ? row.expanded : undefined"
            tabindex="0"
            class="ds-focus-ring group min-h-34px flex cursor-pointer items-center justify-between gap-4px rd-8px py-5px pr-6px transition-colors"
            :style="{ paddingLeft: `${10 + row.depth * 14}px` }"
            :class="
              isSelected(row.item.categoryId)
                ? 'bg-[var(--ds-accent-soft,#eff4ff)] text-[var(--ds-accent,#1d4ed8)] font-600'
                : 'text-[var(--ds-ink-primary,#111827)] hover:bg-[var(--ds-surface-hover,#f3f5f8)]'
            "
            @click="selectCategory(row.item.categoryId)"
            @keydown.enter.prevent="selectCategory(row.item.categoryId)"
            @keydown.space.prevent="selectCategory(row.item.categoryId)"
          >
            <div class="min-w-0 flex flex-1 items-center gap-4px">
              <button
                v-if="row.hasChildren"
                type="button"
                :aria-label="row.expanded ? '收起子分类' : '展开子分类'"
                :aria-expanded="row.expanded"
                class="ds-focus-ring h-24px w-24px flex shrink-0 cursor-pointer items-center justify-center rd-6px border-0 bg-transparent p-0 text-[var(--ds-ink-tertiary,#596373)] transition-colors hover:bg-black/6 dark:hover:bg-white/10"
                @click.stop="toggleExpand(row.item.categoryId)"
              >
                <icon-carbon-chevron-right
                  class="ds-caret text-13px transition-transform"
                  :class="row.expanded ? 'rotate-90' : ''"
                />
              </button>
              <span v-else class="w-12px shrink-0" />

              <icon-carbon-folder
                class="mr-2px shrink-0 text-15px"
                :class="
                  isSelected(row.item.categoryId)
                    ? 'text-[var(--ds-accent,#1d4ed8)]'
                    : 'text-[var(--ds-ink-tertiary,#596373)]'
                "
              />
              <span class="truncate" :title="row.item.categoryName">{{ row.item.categoryName }}</span>
            </div>

            <div class="flex shrink-0 items-center gap-2px" @click.stop>
              <span
                class="px-4px text-12px font-mono tabular-nums"
                :class="
                  isSelected(row.item.categoryId)
                    ? 'text-[var(--ds-accent,#1d4ed8)]'
                    : 'text-[var(--ds-ink-tertiary,#596373)]'
                "
              >
                {{ row.item.datasourceCount || 0 }}
              </span>
              <NDropdown
                v-if="hasAuth('metadata:category:manage')"
                trigger="click"
                placement="bottom-end"
                :options="getRowActionOptions()"
                @select="key => handleRowMenuSelect(String(key), row.item)"
              >
                <button
                  type="button"
                  :aria-label="`管理分类 ${row.item.categoryName}`"
                  title="分类操作"
                  class="ds-focus-ring h-24px w-24px flex cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--ds-ink-tertiary,#596373)] opacity-0 transition-opacity group-focus-within:opacity-100 hover:bg-black/6 hover:text-[var(--ds-ink-primary,#111827)] group-hover:opacity-100 dark:hover:bg-white/10"
                >
                  <icon-carbon-overflow-menu-horizontal class="text-14px" />
                </button>
              </NDropdown>
            </div>
          </div>
        </div>
      </NSpin>
    </div>

    <!-- 新增 / 编辑分类弹窗 -->
    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="modalType === 'add' ? '新增数据源分类' : '编辑数据源分类'"
      class="w-440px"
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
  </nav>
</template>

<style scoped>
.ds-focus-ring:focus-visible {
  outline: 2px solid var(--ds-accent, #1d4ed8);
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .ds-caret {
    transition: none !important;
  }
}
</style>
