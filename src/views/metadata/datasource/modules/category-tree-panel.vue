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

interface SourceCategoryOption {
  label: string;
  value: string;
}

interface Props {
  categories: Api.Metadata.DatasourceCategory[];
  totalCount: number;
  loading?: boolean;
  loadError?: string;
  sourceCategoryOptions?: SourceCategoryOption[];
  categoryDistribution?: Record<string, number>;
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  loadError: '',
  sourceCategoryOptions: () => [],
  categoryDistribution: () => ({})
});

const selectedCategoryId = defineModel<CommonType.IdType | null>('selectedId', {
  default: null
});

const selectedSourceCategory = defineModel<Api.Metadata.SourceCategory | null>('sourceCategory', {
  default: null
});

interface Emits {
  (e: 'refresh'): void;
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

const sourceFacets = computed(() => {
  const fallback: SourceCategoryOption[] = [
    { label: '数据库', value: 'DATABASE' },
    { label: '搜索引擎', value: 'SEARCH' },
    { label: '消息队列', value: 'MESSAGING' },
    { label: '对象存储', value: 'STORAGE' },
    { label: 'NoSQL', value: 'NOSQL' }
  ];
  const base = props.sourceCategoryOptions.length > 0 ? props.sourceCategoryOptions : fallback;
  return base.map(opt => ({
    ...opt,
    count: props.categoryDistribution?.[opt.value] || 0
  }));
});

const isAllSelected = computed(() => selectedCategoryId.value === null || selectedCategoryId.value === undefined);

function isSelected(categoryId: CommonType.IdType) {
  return !isAllSelected.value && String(selectedCategoryId.value) === String(categoryId);
}

function selectAll() {
  selectedCategoryId.value = null;
}

function selectCategory(categoryId: CommonType.IdType) {
  selectedCategoryId.value = String(categoryId);
}

function toggleSourceCategory(code: string) {
  const typed = code as Api.Metadata.SourceCategory;
  selectedSourceCategory.value = selectedSourceCategory.value === typed ? null : typed;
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
      icon: () => h(IconCarbonTrashCan, { class: 'text-14px text-rose-500' }),
      props: { class: '!text-rose-500' }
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
  <div
    class="h-full flex flex-col overflow-hidden rd-12px border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#181b22]"
  >
    <!-- 顶部卡片标题栏（对齐 Tianshu Governance Prototype） -->
    <div
      class="flex shrink-0 items-center justify-between border-b border-slate-200/80 px-16px py-12px dark:border-white/10"
    >
      <span class="text-14px text-slate-800 font-600 dark:text-slate-100">数据源分类</span>
      <NTooltip v-if="hasAuth('metadata:category:manage')" trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="新增分类"
            class="h-28px w-28px flex cursor-pointer items-center justify-center rd-6px border border-slate-200/90 bg-transparent text-slate-600 transition-colors dark:border-white/12 hover:border-primary/45 hover:bg-primary/6 hover:text-primary dark:text-slate-300"
            @click="openAddModal(0)"
          >
            <icon-carbon-add class="text-16px" />
          </button>
        </template>
        新增分类
      </NTooltip>
    </div>

    <!-- 中部：分类搜索 + 琥珀色文件夹树 -->
    <div class="min-h-0 flex flex-1 flex-col gap-10px p-12px">
      <NInput v-model:value="pattern" size="small" placeholder="搜索分类" clearable>
        <template #prefix>
          <icon-carbon-search class="text-13px text-slate-400" />
        </template>
      </NInput>

      <!-- 加载失败显性错误与重试态（BUG-06 防线） -->
      <NAlert v-if="loadError" type="error" :bordered="false" class="text-12px">
        <div class="flex flex-col gap-6px">
          <span>{{ loadError }}</span>
          <div>
            <NButton size="tiny" type="error" secondary @click="emit('refresh')">重新加载分类</NButton>
          </div>
        </div>
      </NAlert>

      <NSpin :show="loading" class="min-h-180px flex-1 overflow-y-auto">
        <div class="flex flex-col gap-2px text-12.5px">
          <!-- 根节点：全部数据源 -->
          <div
            role="button"
            tabindex="0"
            class="group flex cursor-pointer items-center justify-between gap-6px rd-8px px-10px py-8px transition-colors"
            :class="
              isAllSelected
                ? 'bg-primary/12 text-primary font-600 dark:bg-primary/20 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-white/6'
            "
            @click="selectAll"
          >
            <div class="min-w-0 flex items-center gap-8px">
              <icon-carbon-folder-open
                class="shrink-0 text-15px"
                :class="isAllSelected ? 'text-primary dark:text-blue-300' : 'text-amber-500'"
              />
              <span class="truncate">全部数据源</span>
            </div>
            <span class="shrink-0 text-12px text-slate-400 font-mono tabular-nums">{{ totalCount }}</span>
          </div>

          <!-- 空态 -->
          <div
            v-if="!loading && !loadError && flatRows.length === 0"
            class="py-18px text-center text-12px text-slate-400"
          >
            {{ pattern.trim() ? '无匹配分类' : '暂无自定义分类' }}
          </div>

          <!-- 递归缩进树节点（琥珀文件夹 + Hover 渐显 +/⋯） -->
          <div
            v-for="row in flatRows"
            :key="String(row.item.categoryId)"
            class="group flex cursor-pointer items-center justify-between gap-6px rd-8px py-8px pr-8px transition-colors"
            :style="{ paddingLeft: `${18 + row.depth * 14}px` }"
            :class="
              isSelected(row.item.categoryId)
                ? 'bg-primary/12 text-primary font-600 dark:bg-primary/20 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-white/6'
            "
            @click="selectCategory(row.item.categoryId)"
          >
            <div class="min-w-0 flex flex-1 items-center gap-6px">
              <button
                v-if="row.hasChildren"
                type="button"
                class="h-16px w-16px flex shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent p-0 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10"
                @click.stop="toggleExpand(row.item.categoryId)"
              >
                <icon-carbon-chevron-right
                  class="text-12px transition-transform"
                  :class="row.expanded ? 'rotate-90' : ''"
                />
              </button>
              <span v-else class="w-4px shrink-0" />

              <icon-carbon-folder
                class="shrink-0 text-15px"
                :class="isSelected(row.item.categoryId) ? 'text-primary dark:text-blue-300' : 'text-amber-500'"
              />
              <span class="truncate" :title="row.item.categoryName">{{ row.item.categoryName }}</span>
            </div>

            <div class="flex shrink-0 items-center gap-4px" @click.stop>
              <span class="text-12px text-slate-400 font-mono tabular-nums">{{ row.item.datasourceCount || 0 }}</span>
              <NDropdown
                v-if="hasAuth('metadata:category:manage')"
                trigger="click"
                placement="bottom-end"
                :options="getRowActionOptions()"
                @select="key => handleRowMenuSelect(String(key), row.item)"
              >
                <button
                  type="button"
                  title="分类操作"
                  class="h-22px w-22px flex cursor-pointer items-center justify-center rd-5px border-0 bg-transparent text-slate-400 opacity-0 transition-opacity hover:bg-slate-200/80 hover:text-primary group-hover:opacity-100 dark:hover:bg-white/10"
                >
                  <icon-carbon-overflow-menu-horizontal class="text-14px" />
                </button>
              </NDropdown>
            </div>
          </div>
        </div>
      </NSpin>
    </div>

    <!-- 底部紧凑连接大类分面区（贴底承托，消除侧栏留白） -->
    <div class="shrink-0 border-t border-slate-200/75 bg-slate-50/75 p-12px dark:border-white/10 dark:bg-white/[0.02]">
      <div class="mb-8px flex items-center justify-between px-4px">
        <span class="text-11.5px text-slate-500 font-600 dark:text-slate-400">连接大类筛选</span>
        <button
          v-if="selectedSourceCategory"
          type="button"
          class="cursor-pointer border-0 bg-transparent p-0 text-11px text-primary hover:underline"
          @click="selectedSourceCategory = null"
        >
          清除
        </button>
      </div>
      <div class="flex flex-wrap gap-6px">
        <button
          v-for="facet in sourceFacets"
          :key="facet.value"
          type="button"
          class="inline-flex cursor-pointer items-center gap-5px rd-full border px-9px py-3px text-11.5px transition-colors"
          :class="
            selectedSourceCategory === facet.value
              ? 'border-primary/35 bg-primary/12 text-primary font-600 dark:text-blue-300'
              : 'border-slate-200/85 bg-white text-slate-600 hover:border-primary/35 hover:text-primary dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300'
          "
          @click="toggleSourceCategory(facet.value)"
        >
          <span>{{ facet.label }}</span>
          <span class="text-11px font-mono opacity-70 tabular-nums">{{ facet.count }}</span>
        </button>
      </div>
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
  </div>
</template>
