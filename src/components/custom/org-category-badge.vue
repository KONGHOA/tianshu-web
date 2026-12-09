<script setup lang="ts">
import { computed } from 'vue';
import { getOrgCategoryColorStyle, getOrgCategorySourceLabel, useOrgCategoryTree } from '@/hooks/business/org-category';

defineOptions({
  name: 'OrgCategoryBadge'
});

interface Props {
  code?: string | null;
  categoryId?: CommonType.IdType | null;
  /** 服务端已回传的分类中文名（优先使用，缺失时自动从分类树 O(1) 查找） */
  name?: string | null;
  /** 服务端已回传的色标（优先使用） */
  colorToken?: string | null;
  /** 生效来源枚举（TABLE_MANUAL / PROC_PUBLISHED / SCHEMA_INHERITED / DS_INHERITED / RULE / AUTO） */
  source?: string | null;
  /** 来源中文提示 */
  sourceLabel?: string | null;
  /** 是否在徽章旁渲染来源小图标与悬停提示 */
  showSource?: boolean;
  /** 综合数仓多库模式标识 */
  multiScope?: boolean;
  size?: 'xs' | 'sm';
  fallback?: string;
}

const props = withDefaults(defineProps<Props>(), {
  code: '',
  categoryId: null,
  name: '',
  colorToken: '',
  source: '',
  sourceLabel: '',
  showSource: false,
  multiScope: false,
  size: 'sm',
  fallback: '未归类'
});

const { findByCode, findById } = useOrgCategoryTree(true);

const matchedNode = computed(() => findById(props.categoryId) || findByCode(props.code));

const displayLabel = computed(() => {
  if (props.multiScope) return '综合数仓（多库共用）';
  if (props.name) return props.name;
  if (matchedNode.value) return matchedNode.value.categoryName;
  if (props.code) return props.code;
  return props.fallback;
});

const colorStyle = computed(() => {
  if (props.multiScope) return getOrgCategoryColorStyle('cyan');
  const token = props.colorToken || matchedNode.value?.colorToken || 'slate';
  return getOrgCategoryColorStyle(token);
});

const resolvedSourceLabel = computed(() => {
  if (props.sourceLabel) return props.sourceLabel;
  return getOrgCategorySourceLabel(props.source);
});

const isManualOverride = computed(() => {
  const s = (props.source || '').toUpperCase();
  return s === 'TABLE_MANUAL' || s === 'TABLE' || s === 'SCHEMA_MANUAL' || s === 'PROC_PUBLISHED';
});
</script>

<template>
  <NTooltip v-if="showSource && resolvedSourceLabel" trigger="hover">
    <template #trigger>
      <span
        class="inline-flex max-w-full items-center gap-5px rd-6px border font-500 leading-none whitespace-nowrap"
        :class="size === 'xs' ? 'px-6px py-2px text-11px' : 'px-8px py-3px text-12px'"
        :style="{
          backgroundColor: colorStyle.bg,
          color: colorStyle.text,
          borderColor: colorStyle.border
        }"
      >
        <span class="h-6px w-6px shrink-0 rd-full" :style="{ backgroundColor: colorStyle.dot }" />
        <span class="truncate">{{ displayLabel }}</span>
        <span
          v-if="isManualOverride"
          class="ml-1px inline-block h-5px w-5px shrink-0 rd-full bg-current opacity-60"
          title="显式覆写"
        />
      </span>
    </template>
    <span>归类来源：{{ resolvedSourceLabel }}</span>
  </NTooltip>
  <span
    v-else
    class="inline-flex max-w-full items-center gap-5px rd-6px border font-500 leading-none whitespace-nowrap"
    :class="size === 'xs' ? 'px-6px py-2px text-11px' : 'px-8px py-3px text-12px'"
    :style="{
      backgroundColor: colorStyle.bg,
      color: colorStyle.text,
      borderColor: colorStyle.border
    }"
  >
    <span class="h-6px w-6px shrink-0 rd-full" :style="{ backgroundColor: colorStyle.dot }" />
    <span class="truncate">{{ displayLabel }}</span>
  </span>
</template>
