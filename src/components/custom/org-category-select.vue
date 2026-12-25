<script setup lang="ts">
import { computed, h } from 'vue';
import type { TreeSelectOption } from 'naive-ui';
import { getOrgCategoryColorStyle, normalizeOrgCategoryCode, useOrgCategoryTree } from '@/hooks/business/org-category';

defineOptions({
  name: 'OrgCategorySelect'
});

interface Props {
  /** 绑定值字段：'code' 返回 categoryCode（适合表/标准/加工/血缘）；'id' 返回 categoryId（适合数据源绑定） */
  valueField?: 'code' | 'id';
  /** 是否仅允许选择 8 大内置一级分类 */
  level1Only?: boolean;
  /** 占位提示 */
  placeholder?: string;
  size?: 'small' | 'medium' | 'large';
  clearable?: boolean;
  disabled?: boolean;
  filterable?: boolean;
  /** 是否显示资产统计角标（ds/table） */
  showCount?: 'none' | 'datasource' | 'table';
}

const props = withDefaults(defineProps<Props>(), {
  valueField: 'code',
  level1Only: false,
  placeholder: '选择数据组织分类',
  size: 'small',
  clearable: true,
  disabled: false,
  filterable: true,
  showCount: 'none'
});

const modelValue = defineModel<CommonType.IdType | null>('value', { default: null });

const { tree } = useOrgCategoryTree(true);

const normalizedValue = computed<string | null>({
  get() {
    if (modelValue.value === null || modelValue.value === undefined || modelValue.value === '') {
      return null;
    }
    if (props.valueField === 'code') {
      return normalizeOrgCategoryCode(String(modelValue.value));
    }
    return String(modelValue.value);
  },
  set(val) {
    if (val === null || val === undefined || val === '') {
      modelValue.value = null;
      return;
    }
    modelValue.value = val;
  }
});

interface OrgTreeOption extends TreeSelectOption {
  colorToken?: string;
  countText?: string;
  children?: OrgTreeOption[];
}

const treeOptions = computed<OrgTreeOption[]>(() => {
  const toOption = (node: Api.Metadata.OrgCategory): OrgTreeOption => {
    const key = props.valueField === 'id' ? String(node.categoryId) : node.categoryCode;
    const countVal =
      props.showCount === 'datasource'
        ? node.datasourceCount
        : props.showCount === 'table'
          ? (node.tableCount ?? 0)
          : undefined;
    const option: OrgTreeOption = {
      key,
      label: node.categoryName,
      colorToken: node.colorToken || 'slate',
      countText: countVal !== undefined ? String(countVal) : undefined
    };
    if (!props.level1Only && node.children?.length) {
      option.children = node.children.map(toOption);
    }
    return option;
  };
  return tree.value.map(toOption);
});

function renderLabel({ option }: { option: TreeSelectOption }) {
  const opt = option as OrgTreeOption;
  const style = getOrgCategoryColorStyle(opt.colorToken);
  return h('span', { class: 'inline-flex items-center gap-6px min-w-0' }, [
    h('span', {
      class: 'inline-block w-7px h-7px rd-full shrink-0',
      style: { backgroundColor: style.dot }
    }),
    h('span', { class: 'truncate' }, String(opt.label || '')),
    opt.countText !== undefined
      ? h('span', { class: 'ml-auto text-11px font-mono opacity-60 tabular-nums' }, opt.countText)
      : null
  ]);
}
</script>

<template>
  <NTreeSelect
    v-model:value="normalizedValue"
    :options="treeOptions"
    :placeholder="placeholder"
    :size="size"
    :clearable="clearable"
    :disabled="disabled"
    :filterable="filterable"
    :render-label="renderLabel"
    default-expand-all
    consistent-menu-width
  />
</template>
