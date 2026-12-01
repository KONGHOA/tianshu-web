<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import ApprovalWorkbenchPanel from '@/views/governance/standard/modules/approval-workbench-panel.vue';
import ArchivePanel from '@/views/governance/standard/modules/archive-panel.vue';
import StdIdentityBar from '../components/std-identity-bar.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';

defineOptions({ name: 'StandardApproval' });

useStandardDicts();

type ApprovalTabKey = 'approval' | 'archive';
const VALID_TABS = new Set<ApprovalTabKey>(['approval', 'archive']);

const route = useRoute();
const { overview, userAuth, hasApprovalPower, refreshStandardContext } = useStandardContext();

const activeTab = ref<ApprovalTabKey>('approval');
const approvalRef = ref<InstanceType<typeof ApprovalWorkbenchPanel> | null>(null);
const archiveRef = ref<InstanceType<typeof ArchivePanel> | null>(null);

const approvalTabTitle = computed(() => {
  if (hasApprovalPower.value) {
    return `GA/T 541 审批工作台 (待我审 ${overview.value?.myTodoOrderCount ?? 0})`;
  }
  const ret = overview.value?.myReturnedOrderCount ?? 0;
  return ret > 0 ? `我的标准申报与进度 (退回待改 ${ret})` : '我的标准申报与进度';
});

async function applyRouteQuery() {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (VALID_TABS.has(qTab as ApprovalTabKey)) {
    activeTab.value = qTab as ApprovalTabKey;
  }
  const qOrderId = typeof route.query.orderId === 'string' ? route.query.orderId.trim() : '';
  if (qOrderId) {
    activeTab.value = 'approval';
    await nextTick();
    setTimeout(() => approvalRef.value?.focusOrder(qOrderId), 80);
  }
}

function handleChanged() {
  refreshStandardContext(true);
  approvalRef.value?.reload();
  archiveRef.value?.reload();
}

watch(() => route.query, applyRouteQuery);

onMounted(() => {
  refreshStandardContext(true);
  applyRouteQuery();
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <NCard size="small" :bordered="false" class="card-wrapper flex-1" content-class="!p-14px">
      <NTabs v-model:value="activeTab" type="line" animated>
        <template #suffix>
          <StdIdentityBar />
        </template>
        <NTabPane name="approval" :tab="approvalTabTitle">
          <ApprovalWorkbenchPanel ref="approvalRef" :user-auth="userAuth" @changed="handleChanged" />
        </NTabPane>
        <NTabPane name="archive" :tab="`永久历史归档库 (${overview?.archiveTotalCount ?? 0})`">
          <ArchivePanel ref="archiveRef" />
        </NTabPane>
      </NTabs>
    </NCard>
  </div>
</template>
