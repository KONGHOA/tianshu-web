<script setup lang="tsx">
import { computed, h, ref, watch } from 'vue';
import type { DropdownOption } from 'naive-ui';
import IconCarbonAdd from '~icons/carbon/add';
import IconCarbonEdit from '~icons/carbon/edit';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
import { fetchCreateOrgCategory, fetchDeleteOrgCategory, fetchUpdateOrgCategory } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { getOrgCategoryColorStyle, useOrgCategoryTree } from '@/hooks/business/org-category';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({
  name: 'CategoryTreePanel'
});

interface Props {
  categories: Api.Metadata.OrgCategory[];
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
const themeStore = useThemeStore();
const { refresh: refreshGlobalTree } = useOrgCategoryTree(false);
const pattern = ref('');
const collapsedIds = ref<Set<string>>(new Set());
let defaultCollapseInitialized = false;

/** 渐进披露：首次加载时仅自动展开包含活跃数据源的一级分类，空子分支默认收起减少侧栏视觉噪点 */
watch(
  () => props.categories,
  list => {
    if (defaultCollapseInitialized || !list.length) return;
    defaultCollapseInitialized = true;
    const selectedStr = selectedCategoryId.value ? String(selectedCategoryId.value) : null;
    const next = new Set<string>();
    for (const node of list) {
      if (!node.children?.length) continue;
      const hasActiveChild = node.children.some(
        ch => (ch.datasourceCount || 0) > 0 || (selectedStr !== null && String(ch.categoryId) === selectedStr)
      );
      if (!hasActiveChild) {
        next.add(String(node.categoryId));
      }
    }
    collapsedIds.value = next;
  },
  { immediate: true }
);

const modalVisible = ref(false);
const modalType = ref<'add' | 'edit'>('add');
const editingBuiltin = ref(false);
const submitting = ref(false);
const { formRef, validate, restoreValidation } = useNaiveForm();
const { createRequiredRule } = useFormRules();

const formModel = ref<Api.Metadata.DatasourceCategoryOperateParams>({
  categoryId: null,
  parentId: null,
  categoryName: '',
  categoryCode: '',
  orderNum: 0,
  remark: ''
});

const rules = {
  parentId: {
    validator: (_rule: unknown, val: unknown) => {
      if (editingBuiltin.value) return true;
      return val !== null && val !== undefined && String(val) !== '0' && String(val) !== '';
    },
    message: '请选择所属一级数据组织分类',
    trigger: ['change', 'blur']
  },
  categoryName: createRequiredRule('分类名称不能为空'),
  categoryCode: createRequiredRule('分类编码不能为空')
};

interface FlatCategoryRow {
  item: Api.Metadata.OrgCategory;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

function filterTree(nodes: Api.Metadata.OrgCategory[], kw: string): Api.Metadata.OrgCategory[] {
  if (!kw) return nodes;
  const result: Api.Metadata.OrgCategory[] = [];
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

  const walk = (list: Api.Metadata.OrgCategory[], depth: number) => {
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

/** 仅允许在 8 大内置一级数据组织分类下新建/归属二级子分类 */
const level1ParentOptions = computed(() =>
  props.categories.map(c => ({
    label: c.categoryName,
    value: String(c.categoryId)
  }))
);

const isAllSelected = computed(() => selectedCategoryId.value === null || selectedCategoryId.value === undefined);

function isSelected(categoryId: CommonType.IdType) {
  return !isAllSelected.value && String(selectedCategoryId.value) === String(categoryId);
}

function isBuiltinNode(item: Api.Metadata.OrgCategory) {
  return item.isBuiltin === '1' || item.levelDepth === 1 || String(item.parentId) === '0';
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

function resolveDefaultParentId(): CommonType.IdType | null {
  if (selectedCategoryId.value) {
    const sel = String(selectedCategoryId.value);
    const directRoot = props.categories.find(c => String(c.categoryId) === sel);
    if (directRoot) return String(directRoot.categoryId);
    const parentOfChild = props.categories.find(c => c.children?.some(ch => String(ch.categoryId) === sel));
    if (parentOfChild) return String(parentOfChild.categoryId);
  }
  return props.categories[0] ? String(props.categories[0].categoryId) : null;
}

function openAddModal(parentId?: CommonType.IdType | null) {
  modalType.value = 'add';
  editingBuiltin.value = false;
  formModel.value = {
    categoryId: null,
    parentId: parentId ? String(parentId) : resolveDefaultParentId(),
    categoryName: '',
    categoryCode: '',
    orderNum: 0,
    remark: ''
  };
  restoreValidation();
  modalVisible.value = true;
}

function openEditModal(item: Api.Metadata.OrgCategory) {
  modalType.value = 'edit';
  editingBuiltin.value = item.isBuiltin === '1';
  formModel.value = {
    categoryId: item.categoryId,
    parentId: item.isBuiltin === '1' ? 0 : String(item.parentId),
    categoryName: item.categoryName,
    categoryCode: item.categoryCode,
    orderNum: item.orderNum,
    remark: item.remark || ''
  };
  restoreValidation();
  modalVisible.value = true;
}

function getRowActionOptions(item: Api.Metadata.OrgCategory): DropdownOption[] {
  const builtin = isBuiltinNode(item);
  const options: DropdownOption[] = [];
  if (builtin) {
    options.push({
      label: '新增二级子分类',
      key: 'add-child',
      icon: () => h(IconCarbonAdd, { class: 'text-14px' })
    });
  }
  options.push({
    label: builtin ? '编辑说明与排序' : '编辑子分类',
    key: 'edit',
    icon: () => h(IconCarbonEdit, { class: 'text-14px' })
  });
  if (!builtin) {
    options.push(
      { type: 'divider', key: 'd1' },
      {
        label: '删除子分类',
        key: 'delete',
        icon: () => h(IconCarbonTrashCan, { class: 'text-14px text-[#BE123C] dark:text-[#FB7185]' }),
        props: { class: '!text-[#BE123C] dark:!text-[#FB7185]' }
      }
    );
  }
  return options;
}

function confirmDelete(item: Api.Metadata.OrgCategory) {
  window.$dialog?.warning({
    title: '删除二级数据组织分类',
    content: `确认删除子分类「${item.categoryName}」？若分类下存在数据源、库(Schema)或资产表引用，系统将自动拦截保护。`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      await handleDelete(item.categoryId);
    }
  });
}

function handleRowMenuSelect(key: string, item: Api.Metadata.OrgCategory) {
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
        ? await fetchCreateOrgCategory(formModel.value)
        : await fetchUpdateOrgCategory(formModel.value);
    if (!error) {
      window.$message?.success(modalType.value === 'add' ? '新增二级分类成功' : '更新分类成功');
      modalVisible.value = false;
      await refreshGlobalTree();
      emit('refresh');
    }
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(categoryId: CommonType.IdType) {
  const { error } = await fetchDeleteOrgCategory(categoryId);
  if (!error) {
    window.$message?.success('删除子分类成功');
    if (String(selectedCategoryId.value) === String(categoryId)) {
      selectedCategoryId.value = null;
    }
    await refreshGlobalTree();
    emit('refresh');
  }
}
</script>

<template>
  <nav
    aria-label="数据组织分类"
    class="ds-cat-panel h-full flex flex-col overflow-hidden"
    :class="[
      { 'is-dark': themeStore.darkMode },
      embedded
        ? 'bg-transparent'
        : 'rd-12px border border-[var(--ds-border,#e5e7eb)] bg-[var(--ds-surface-subtle,#f8f9fb)]'
    ]"
  >
    <!-- 顶部栏：极简 macOS Finder 侧栏标题与操作 -->
    <div class="flex shrink-0 items-center justify-between px-12px pb-6px pt-12px">
      <div class="flex items-center gap-5px">
        <span class="text-11.5px text-[var(--ds-ink-tertiary,#596373)] font-600 tracking-wider">数据组织分类</span>
        <NTooltip trigger="hover">
          <template #trigger>
            <icon-carbon-information
              class="cursor-help text-12.5px text-[var(--ds-ink-tertiary,#596373)] opacity-70 transition-opacity hover:opacity-100"
            />
          </template>
          预置 8
          大标准一级分类（不可删改编码），支持在任意一级分类下新建自定义二级子分类，全平台元数据与治理中心共享同一分类树。
        </NTooltip>
      </div>
      <NTooltip v-if="hasAuth('metadata:category:manage')" trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="新增二级子分类"
            class="ds-focus-ring h-24px w-24px flex cursor-pointer items-center justify-center rd-6px border border-transparent bg-transparent text-[var(--ds-ink-secondary,#4b5563)] transition-colors hover:border-[var(--ds-border,#e5e7eb)] hover:bg-[var(--ds-surface,#ffffff)] hover:text-[var(--ds-accent,#1d4ed8)]"
            @click="openAddModal()"
          >
            <icon-carbon-add class="text-15px" />
          </button>
        </template>
        新增二级子分类
      </NTooltip>
    </div>

    <!-- 搜索框 -->
    <div class="shrink-0 px-10px pb-8px pt-2px">
      <NInput
        v-model:value="pattern"
        size="small"
        placeholder="筛选组织分类"
        clearable
        aria-label="筛选组织分类"
        class="ds-cat-search"
      >
        <template #prefix>
          <icon-carbon-search class="text-13px text-[var(--ds-ink-tertiary,#596373)]" />
        </template>
      </NInput>
    </div>

    <div v-if="loadError" class="shrink-0 px-10px pb-8px">
      <NAlert type="error" :bordered="false" class="text-12px">
        <div class="flex flex-col gap-6px">
          <span>{{ loadError }}</span>
          <div>
            <NButton size="tiny" type="error" secondary @click="emit('refresh')">重新加载分类</NButton>
          </div>
        </div>
      </NAlert>
    </div>

    <!-- 唯一单轴 macOS 悬浮细滚动条（彻底替代原生 Windows 粗滚动条） -->
    <div class="min-h-0 flex-1 overflow-hidden">
      <NScrollbar class="h-full" content-class="px-8px pb-12px pt-2px">
        <NSpin :show="loading" class="min-h-160px">
          <div role="tree" aria-label="数据组织分类树" class="flex flex-col gap-1.5px text-12.5px">
            <!-- 根节点：全部数据源 -->
            <div
              role="treeitem"
              :aria-selected="isAllSelected"
              tabindex="0"
              class="ds-focus-ring group mb-4px min-h-32px flex cursor-pointer items-center justify-between gap-6px rd-8px px-10px py-5px transition-colors"
              :class="
                isAllSelected
                  ? 'bg-[var(--ds-accent-soft,#eff4ff)] text-[var(--ds-accent,#1d4ed8)] font-600'
                  : 'text-[var(--ds-ink-primary,#111827)] hover:bg-[var(--ds-surface-hover,#f3f5f8)]'
              "
              @click="selectAll"
              @keydown.enter.prevent="selectAll"
              @keydown.space.prevent="selectAll"
            >
              <div class="min-w-0 flex items-center gap-7px">
                <icon-carbon-layers
                  class="shrink-0 text-14px"
                  :class="isAllSelected ? 'text-[var(--ds-accent,#1d4ed8)]' : 'text-[var(--ds-ink-tertiary,#596373)]'"
                />
                <span class="truncate">全部数据源</span>
              </div>
              <span
                class="shrink-0 text-11.5px font-mono tabular-nums"
                :class="
                  isAllSelected ? 'text-[var(--ds-accent,#1d4ed8)] font-600' : 'text-[var(--ds-ink-tertiary,#596373)]'
                "
              >
                {{ totalCount }}
              </span>
            </div>

            <div
              v-if="!loading && !loadError && flatRows.length === 0"
              class="py-20px text-center text-12px text-[var(--ds-ink-tertiary,#596373)]"
            >
              {{ pattern.trim() ? '无匹配数据组织分类' : '暂无数据组织分类' }}
            </div>

            <!-- 两级数据组织分类树节点 -->
            <div
              v-for="row in flatRows"
              :key="String(row.item.categoryId)"
              role="treeitem"
              :aria-selected="isSelected(row.item.categoryId)"
              :aria-expanded="row.hasChildren ? row.expanded : undefined"
              tabindex="0"
              class="ds-focus-ring group min-h-30px flex cursor-pointer items-center justify-between gap-4px rd-7px py-4px pr-6px transition-colors"
              :style="{ paddingLeft: `${6 + row.depth * 14}px` }"
              :class="
                isSelected(row.item.categoryId)
                  ? 'bg-[var(--ds-accent-soft,#eff4ff)] text-[var(--ds-accent,#1d4ed8)] font-600'
                  : row.depth === 0
                    ? 'text-[var(--ds-ink-primary,#111827)] hover:bg-[var(--ds-surface-hover,#f3f5f8)]'
                    : 'text-[var(--ds-ink-secondary,#4b5563)] hover:bg-[var(--ds-surface-hover,#f3f5f8)] hover:text-[var(--ds-ink-primary,#111827)]'
              "
              @click="selectCategory(row.item.categoryId)"
              @keydown.enter.prevent="selectCategory(row.item.categoryId)"
              @keydown.space.prevent="selectCategory(row.item.categoryId)"
            >
              <div class="min-w-0 flex flex-1 items-center gap-5px">
                <button
                  v-if="row.hasChildren"
                  type="button"
                  :aria-label="row.expanded ? '收起子分类' : '展开子分类'"
                  :aria-expanded="row.expanded"
                  class="ds-focus-ring h-18px w-18px flex shrink-0 cursor-pointer items-center justify-center rd-5px border-0 bg-transparent p-0 text-[var(--ds-ink-tertiary,#596373)] transition-colors hover:bg-black/6 dark:hover:bg-white/10"
                  @click.stop="toggleExpand(row.item.categoryId)"
                >
                  <icon-carbon-chevron-right
                    class="ds-caret text-12px transition-transform"
                    :class="row.expanded ? 'rotate-90' : ''"
                  />
                </button>
                <span v-else class="w-18px shrink-0" />

                <span
                  v-if="(row.item.datasourceCount || 0) > 0 || isSelected(row.item.categoryId)"
                  class="h-6px w-6px shrink-0 rd-full"
                  :class="row.depth > 0 ? 'opacity-75' : ''"
                  :style="{ backgroundColor: getOrgCategoryColorStyle(row.item.colorToken).dot }"
                />
                <span
                  v-else
                  class="h-6px w-6px shrink-0 rd-full border border-[var(--ds-border-strong,#d1d5db)] bg-transparent opacity-60"
                />
                <span
                  class="truncate"
                  :class="[
                    row.depth === 0 ? 'font-500' : 'text-12px',
                    (row.item.datasourceCount || 0) === 0 && !isSelected(row.item.categoryId)
                      ? 'opacity-65 group-hover:opacity-100'
                      : ''
                  ]"
                  :title="
                    row.item.remark
                      ? `${row.item.categoryName}：${row.item.remark}`
                      : row.item.isBuiltin === '1'
                        ? `${row.item.categoryName}（系统内置一级分类）`
                        : row.item.categoryName
                  "
                >
                  {{ row.item.categoryName }}
                </span>
              </div>

              <div class="flex shrink-0 items-center gap-1px" @click.stop>
                <NTooltip trigger="hover">
                  <template #trigger>
                    <span
                      class="px-4px text-11.5px font-mono tabular-nums"
                      :class="[
                        isSelected(row.item.categoryId)
                          ? 'text-[var(--ds-accent,#1d4ed8)] font-600'
                          : (row.item.datasourceCount || 0) > 0
                            ? 'text-[var(--ds-ink-secondary,#4b5563)]'
                            : 'text-[var(--ds-ink-tertiary,#596373)] opacity-45'
                      ]"
                    >
                      {{ row.item.datasourceCount || 0 }}
                    </span>
                  </template>
                  <span>{{ row.item.datasourceCount || 0 }} 个数据源 · {{ row.item.tableCount || 0 }} 张活跃表</span>
                </NTooltip>
                <NDropdown
                  v-if="hasAuth('metadata:category:manage')"
                  trigger="click"
                  placement="bottom-end"
                  :options="getRowActionOptions(row.item)"
                  @select="key => handleRowMenuSelect(String(key), row.item)"
                >
                  <button
                    type="button"
                    :aria-label="`管理分类 ${row.item.categoryName}`"
                    title="分类操作"
                    class="ds-focus-ring h-22px w-22px flex cursor-pointer items-center justify-center rd-5px border-0 bg-transparent text-[var(--ds-ink-tertiary,#596373)] opacity-0 transition-opacity group-focus-within:opacity-100 hover:bg-black/6 hover:text-[var(--ds-ink-primary,#111827)] group-hover:opacity-100 dark:hover:bg-white/10"
                  >
                    <icon-carbon-overflow-menu-horizontal class="text-13px" />
                  </button>
                </NDropdown>
              </div>
            </div>
          </div>
        </NSpin>
      </NScrollbar>
    </div>

    <!-- 新增 / 编辑数据组织分类弹窗 -->
    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="
        modalType === 'add' ? '新增二级数据组织分类' : editingBuiltin ? '编辑内置一级分类说明' : '编辑二级数据组织分类'
      "
      class="w-450px"
    >
      <NForm ref="formRef" :model="formModel" :rules="rules" label-placement="left" :label-width="92" size="small">
        <NFormItem v-if="!editingBuiltin" label="所属一级分类" path="parentId">
          <NSelect
            v-model:value="formModel.parentId"
            :options="level1ParentOptions"
            placeholder="请选择归属的一级数据组织分类"
          />
        </NFormItem>
        <NFormItem label="分类名称" path="categoryName">
          <NInput v-model:value="formModel.categoryName" placeholder="如 刑侦业务系统 / 人口主题 / 反诈专题" />
        </NFormItem>
        <NFormItem label="分类编码" path="categoryCode">
          <NInput
            v-model:value="formModel.categoryCode"
            :disabled="editingBuiltin"
            placeholder="如 SOURCE_XZ / TOPIC_POP"
          />
        </NFormItem>
        <NFormItem label="显示排序" path="orderNum">
          <NInputNumber v-model:value="formModel.orderNum" :min="0" class="w-full" />
        </NFormItem>
        <NFormItem label="业务定位" path="remark">
          <NInput
            v-model:value="formModel.remark"
            type="textarea"
            :rows="2"
            placeholder="可选，说明该分类承载的数据范围"
          />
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
.ds-cat-panel {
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
}

.ds-cat-panel.is-dark {
  --ds-surface: #181c24;
  --ds-surface-subtle: #14171f;
  --ds-surface-hover: rgba(255, 255, 255, 0.06);
  --ds-border: rgba(255, 255, 255, 0.09);
  --ds-border-strong: rgba(255, 255, 255, 0.16);
  --ds-ink-primary: #f1f5f9;
  --ds-ink-secondary: #cbd5e1;
  --ds-ink-tertiary: #94a3b8;
  --ds-accent: #60a5fa;
  --ds-accent-soft: rgba(59, 130, 246, 0.18);
}

.ds-cat-search :deep(.n-input-wrapper) {
  border-radius: 8px;
}

.ds-cat-search {
  --n-border-radius: 8px;
  --n-color: rgba(15, 23, 42, 0.04);
  --n-color-focus: var(--ds-surface, #ffffff);
  --n-border: 1px solid transparent;
  --n-border-hover: 1px solid var(--ds-border-strong, #d1d5db);
}

.ds-cat-panel.is-dark .ds-cat-search {
  --n-color: rgba(255, 255, 255, 0.06);
  --n-color-focus: #1f242e;
}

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
