<script setup lang="ts">
import { toRaw } from 'vue';
import { jsonClone } from '@sa/utils';
import { useNaiveForm } from '@/hooks/common/form';
import { $t } from '@/locales';
import { CLEARANCE_LEVEL_OPTIONS } from '../../shared/rbac-helpers';

defineOptions({
  name: 'UserSearch'
});

interface Emits {
  (e: 'reset'): void;
  (e: 'search'): void;
}

const emit = defineEmits<Emits>();

const { formRef, validate, restoreValidation } = useNaiveForm();

const model = defineModel<Api.System.UserSearchParams>('model', { required: true });

const defaultModel = jsonClone(toRaw(model.value));

function resetModel() {
  Object.assign(model.value, jsonClone(defaultModel));
}

async function reset() {
  await restoreValidation();
  resetModel();
  emit('reset');
}

async function search() {
  await validate();
  emit('search');
}
</script>

<template>
  <NCard :bordered="false" size="small" class="table-search card-wrapper">
    <NCollapse>
      <NCollapseItem :title="$t('common.search')" name="user-search">
        <NForm ref="formRef" :model="model" label-placement="left" :label-width="76">
          <NGrid responsive="screen" item-responsive>
            <NFormItemGi span="24 s:12 m:6" label="账号/姓名" path="nickName" class="pr-20px">
              <NInput v-model:value="model.nickName" placeholder="请输入姓名或昵称" clearable />
            </NFormItemGi>
            <NFormItemGi span="24 s:12 m:6" label="警号" path="policeNo" class="pr-20px">
              <NInput v-model:value="model.policeNo" placeholder="请输入警号" clearable />
            </NFormItemGi>
            <NFormItemGi span="24 s:12 m:6" label="所属警种" path="policeCategory" class="pr-20px">
              <DictSelect
                v-model:value="model.policeCategory"
                placeholder="全部警种"
                dict-code="gov_catalog_police_biz"
                clearable
              />
            </NFormItemGi>
            <NFormItemGi span="24 s:12 m:6" label="安全许可" path="clearanceLevel" class="pr-20px">
              <NSelect
                v-model:value="model.clearanceLevel"
                :options="CLEARANCE_LEVEL_OPTIONS"
                placeholder="全部许可级别"
                clearable
              />
            </NFormItemGi>
            <NFormItemGi span="24 s:12 m:6" label="登录账号" path="userName" class="pr-20px">
              <NInput v-model:value="model.userName" placeholder="请输入登录账号" clearable />
            </NFormItemGi>
            <NFormItemGi span="24 s:12 m:6" label="账号状态" path="status" class="pr-20px">
              <DictSelect
                v-model:value="model.status"
                placeholder="全部状态"
                dict-code="sys_normal_disable"
                clearable
              />
            </NFormItemGi>
            <NFormItemGi span="24 s:24 m:12" class="pr-20px">
              <NSpace class="w-full" justify="end">
                <NButton @click="reset">
                  <template #icon>
                    <icon-ic-round-refresh class="text-icon" />
                  </template>
                  {{ $t('common.reset') }}
                </NButton>
                <NButton type="primary" ghost @click="search">
                  <template #icon>
                    <icon-ic-round-search class="text-icon" />
                  </template>
                  {{ $t('common.search') }}
                </NButton>
              </NSpace>
            </NFormItemGi>
          </NGrid>
        </NForm>
      </NCollapseItem>
    </NCollapse>
  </NCard>
</template>

<style scoped></style>
