<script setup lang="ts">
import { useDict } from '@/hooks/business/dict';
import { $t } from '@/locales';

defineOptions({
  name: 'ApplicationSearch'
});

interface Emits {
  (e: 'reset'): void;
  (e: 'search'): void;
}

const emit = defineEmits<Emits>();

const model = defineModel<Api.Metadata.ApplicationSearchParams>('model', { required: true });

const { options: categoryOptions } = useDict('meta_ga_app_category');
const { options: archOptions } = useDict('meta_ga_arch_type');
</script>

<template>
  <NCard :bordered="false" size="small" class="card-wrapper">
    <NForm :model="model" label-placement="left" :label-width="84" size="small">
      <NGrid responsive="screen" item-responsive :x-gap="14">
        <NFormItemGi span="24 s:12 m:6" label="应用名称" path="appName">
          <NInput v-model:value="model.appName" placeholder="请输入应用名称" clearable @keyup.enter="emit('search')" />
        </NFormItemGi>
        <NFormItemGi span="24 s:12 m:6" label="应用编号" path="appCode">
          <NInput v-model:value="model.appCode" placeholder="YYXTBH" clearable @keyup.enter="emit('search')" />
        </NFormItemGi>
        <NFormItemGi span="24 s:12 m:5" label="应用分类" path="appCategoryCode">
          <NSelect v-model:value="model.appCategoryCode" :options="categoryOptions" placeholder="全部分类" clearable />
        </NFormItemGi>
        <NFormItemGi span="24 s:12 m:4" label="架构类型" path="archType">
          <NSelect v-model:value="model.archType" :options="archOptions" placeholder="全部" clearable />
        </NFormItemGi>
        <NFormItemGi span="24 s:12 m:3">
          <NSpace class="w-full" justify="end">
            <NButton size="small" @click="emit('reset')">{{ $t('common.reset') }}</NButton>
            <NButton size="small" type="primary" ghost @click="emit('search')">{{ $t('common.search') }}</NButton>
          </NSpace>
        </NFormItemGi>
      </NGrid>
    </NForm>
  </NCard>
</template>
