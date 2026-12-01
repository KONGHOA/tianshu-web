<script setup lang="ts">
import { computed } from 'vue';
import StdFieldLabel from '@/views/governance/standard/components/std-field-label.vue';
import { useStandardContext } from './use-standard-context';

defineOptions({ name: 'StdIdentityBar' });

const STAGE_LABEL_MAP: Record<string, string> = {
  'A2.1': '形式审查',
  'A2.2': '技术评审',
  A1: '终审批准'
};

const { userAuth, hasApprovalPower } = useStandardContext();

const readableStages = computed(() => {
  const roles = userAuth.value?.approvalRoles || [];
  return roles.map(r => STAGE_LABEL_MAP[r] || r);
});
</script>

<template>
  <div class="flex flex-wrap items-center gap-6px text-12px">
    <StdFieldLabel
      label="审签权限"
      tip="遵循 GA/T 541 三级审签流程（形式审查 → 技术评审 → 终审批准）与审提分离原则，本人提交的工单不可自行审批"
      class="text-slate-500 dark:text-slate-400"
    />
    <template v-if="hasApprovalPower">
      <NTag v-for="stage in readableStages" :key="stage" size="tiny" type="primary" :bordered="false">
        {{ stage }}
      </NTag>
    </template>
    <NTag v-else size="tiny" :bordered="false">仅起草与提交</NTag>
  </div>
</template>
