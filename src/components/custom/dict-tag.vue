<script setup lang="ts">
import { computed } from 'vue';
import { jsonClone } from '@sa/utils';
import { useDict } from '@/hooks/business/dict';
import { isNotNull } from '@/utils/common';
import { $t } from '@/locales';

defineOptions({
  name: 'DictTag',
  inheritAttrs: false
});

interface Props {
  value?: string[] | number[] | string | number;
  dictCode?: string;
  immediate?: boolean;
  dictData?: Api.System.DictData;
  [key: string]: any;
}

const props = withDefaults(defineProps<Props>(), {
  immediate: false,
  dictData: undefined,
  dictCode: '',
  value: () => []
});

const { transformDictData } = useDict(props.dictCode, props.immediate);

type NaiveTagType = 'default' | 'primary' | 'info' | 'success' | 'warning' | 'error';
const VALID_TAG_TYPES = new Set<NaiveTagType>(['default', 'primary', 'info', 'success', 'warning', 'error']);

/** 兼容 sys_dict_data 常见的 Element/若依风格 list_class='danger'，统一映射到 Naive UI 'error' */
function resolveTagType(listClass?: string | null): NaiveTagType {
  const normalized = (listClass || '').trim().toLowerCase();
  if (normalized === 'danger') return 'error';
  return VALID_TAG_TYPES.has(normalized as NaiveTagType) ? (normalized as NaiveTagType) : 'default';
}

const dictTagData = computed<Api.System.DictData[]>(() => {
  if (props.dictData) {
    const dictData = jsonClone(props.dictData);
    if (dictData.dictLabel?.startsWith(`dict.${dictData.dictType}.`)) {
      dictData.isI18n = true;
      dictData.i18nKey = dictData.dictLabel as App.I18n.I18nKey;
    }
    return [dictData];
  }
  // 避免 props.value 为 0 时，无法触发
  if (props.dictCode && isNotNull(props.value)) {
    return transformDictData(props.value) || [];
  }

  return [];
});
</script>

<template>
  <div v-if="dictTagData.length">
    <NTag
      v-for="item in dictTagData"
      :key="item.dictValue"
      class="m-1"
      :class="[item.cssClass]"
      v-bind="$attrs"
      :type="resolveTagType(item.listClass)"
    >
      {{ item.isI18n ? $t(item.i18nKey) : item.dictLabel }}
    </NTag>
  </div>
</template>

<style scoped></style>
