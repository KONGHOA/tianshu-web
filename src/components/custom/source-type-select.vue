<script setup lang="ts">
import { computed, h, ref, watch } from 'vue';
import type { SelectOption } from 'naive-ui';
import { useDict } from '@/hooks/business/dict';

defineOptions({
  name: 'SourceTypeSelect'
});

interface Props {
  l1Placeholder?: string;
  l2Placeholder?: string;
  size?: 'tiny' | 'small' | 'medium' | 'large';
  clearable?: boolean;
  disabled?: boolean;
  /** 允许在二级框输入自定义五位扩展码（如电信/物联网细分子类） */
  tag?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  l1Placeholder: '一级数据来源',
  l2Placeholder: '选择二级分类（可搜索）',
  size: 'small',
  clearable: true,
  disabled: false,
  tag: false
});

const modelValue = defineModel<string | null>('value', { default: null });

const { options: rawDictOptions } = useDict('meta_ga_source_type');

const L1_GROUPS: Array<{ code: string; name: string; stripPrefix: string }> = [
  { code: '01', name: '公安执法与执勤数据', stripPrefix: '公安-' },
  { code: '02', name: '互联网数据', stripPrefix: '互联网-' },
  { code: '03', name: '电信数据', stripPrefix: '电信-' },
  { code: '04', name: '物联网数据', stripPrefix: '物联网-' },
  { code: '05', name: '视频数据', stripPrefix: '视频-' },
  { code: '06', name: '行业数据', stripPrefix: '行业-' },
  { code: '99', name: '其它数据', stripPrefix: '' }
];

const L1_MAP = new Map(L1_GROUPS.map(item => [item.code, item]));

const selectedL1 = ref<string | null>(null);
let internalMutating = false;

interface CodedOption extends SelectOption {
  value: string;
  label: string;
  code: string;
}

const l1Options = computed<CodedOption[]>(() =>
  L1_GROUPS.map(group => ({
    value: group.code,
    label: group.name,
    code: group.code
  }))
);

function buildL2Options(l1Code: string | null): CodedOption[] {
  if (!l1Code) return [];
  const meta = L1_MAP.get(l1Code);
  const stripPrefix = meta?.stripPrefix || '';
  const list: CodedOption[] = [];
  for (const item of rawDictOptions.value) {
    const code = String(item.value || '').trim();
    if (!code) continue;
    const prefix = code.slice(0, 2);
    const bucket = L1_MAP.has(prefix) ? prefix : '99';
    if (bucket !== l1Code) continue;
    const rawLabel = String(item.label || code);
    const shortLabel = stripPrefix && rawLabel.startsWith(stripPrefix) ? rawLabel.slice(stripPrefix.length) : rawLabel;
    list.push({
      value: code,
      label: shortLabel || rawLabel,
      code
    });
  }
  return list;
}

const l2Options = computed<CodedOption[]>(() => buildL2Options(selectedL1.value));

const computedL2Placeholder = computed(() => {
  if (!selectedL1.value) return '请先选择一级来源';
  if (l2Options.value.length > 0) {
    return `${props.l2Placeholder}（共 ${l2Options.value.length} 项）`;
  }
  return props.l2Placeholder;
});

watch(
  modelValue,
  val => {
    if (internalMutating) return;
    const code = String(val || '').trim();
    if (!code) {
      selectedL1.value = null;
      return;
    }
    const prefix = code.slice(0, 2);
    selectedL1.value = L1_MAP.has(prefix) ? prefix : '99';
  },
  { immediate: true, flush: 'sync' }
);

function handleL1Change(l1: string | null) {
  selectedL1.value = l1 || null;
  internalMutating = true;
  try {
    if (!l1) {
      modelValue.value = null;
      return;
    }
    const children = buildL2Options(l1);
    if (children.length === 1) {
      modelValue.value = children[0].value;
      return;
    }
    const current = String(modelValue.value || '').trim();
    if (!current || current.slice(0, 2) !== l1) {
      modelValue.value = null;
    }
  } finally {
    internalMutating = false;
  }
}

function handleL2Change(val: string | null) {
  internalMutating = true;
  try {
    modelValue.value = val || null;
  } finally {
    internalMutating = false;
  }
}

function filterByLabelOrCode(pattern: string, option: SelectOption) {
  const kw = pattern.trim().toLowerCase();
  if (!kw) return true;
  const opt = option as CodedOption;
  return (
    String(opt.label || '')
      .toLowerCase()
      .includes(kw) ||
    String(opt.code || opt.value || '')
      .toLowerCase()
      .includes(kw)
  );
}

function renderCodedLabel(option: SelectOption) {
  const opt = option as CodedOption;
  const code = String(opt.code || opt.value || '');
  const label = String(opt.label || code);
  return h('div', { class: 'flex items-center justify-between gap-8px w-full min-w-0' }, [
    h('span', { class: 'truncate' }, label),
    code && code !== label ? h('span', { class: 'shrink-0 text-11px font-mono opacity-55 tabular-nums' }, code) : null
  ]);
}
</script>

<template>
  <div class="grid grid-cols-2 w-full gap-8px">
    <NSelect
      :value="selectedL1"
      :options="l1Options"
      :placeholder="props.l1Placeholder"
      :size="props.size"
      :clearable="props.clearable"
      :disabled="props.disabled"
      :filter="filterByLabelOrCode"
      :render-label="renderCodedLabel"
      filterable
      consistent-menu-width
      @update:value="handleL1Change"
    />
    <NSelect
      :value="modelValue || null"
      :options="l2Options"
      :placeholder="computedL2Placeholder"
      :size="props.size"
      :clearable="props.clearable"
      :disabled="props.disabled || !selectedL1"
      :tag="props.tag"
      :filter="filterByLabelOrCode"
      :render-label="renderCodedLabel"
      filterable
      consistent-menu-width
      @update:value="handleL2Change"
    />
  </div>
</template>
