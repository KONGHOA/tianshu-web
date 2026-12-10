<script setup lang="ts">
import { onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';

defineOptions({ name: 'GovernanceStandardRedirect' });

const route = useRoute();
const router = useRouter();

const TAB_TARGET_MAP: Record<string, { path: string; tab?: string }> = {
  elements: { path: '/standard/assets', tab: 'elements' },
  qualifiers: { path: '/standard/assets', tab: 'qualifiers' },
  codeSets: { path: '/standard/assets', tab: 'codeSets' },
  publicItems: { path: '/standard/modeling', tab: 'publicItems' },
  logicalModels: { path: '/standard/modeling', tab: 'logicalModels' },
  ruleSandbox: { path: '/standard/modeling', tab: 'ruleSandbox' },
  compliance: { path: '/metadata/search' },
  mapping: { path: '/standard/compliance', tab: 'mapping' },
  quarantine: { path: '/standard/compliance', tab: 'quarantine' },
  approval: { path: '/standard/approval', tab: 'approval' },
  archive: { path: '/standard/approval', tab: 'archive' }
};

onMounted(() => {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  const qTableId = typeof route.query.tableId === 'string' ? route.query.tableId.trim() : '';
  const qOrderId = typeof route.query.orderId === 'string' ? route.query.orderId.trim() : '';

  let target = TAB_TARGET_MAP[qTab];
  if (qTableId && (!target || qTab === 'compliance')) {
    target = { path: '/metadata/explorer', tab: 'columns' };
  } else if (!target) {
    if (qOrderId) {
      target = { path: '/standard/approval', tab: 'approval' };
    } else {
      target = { path: '/standard/overview' };
    }
  }

  const nextQuery: Record<string, string> = {};
  if (target.tab) nextQuery.tab = target.tab;
  if (qTableId) nextQuery.tableId = qTableId;
  if (qOrderId) nextQuery.orderId = qOrderId;

  router.replace({ path: target.path, query: nextQuery });
});
</script>

<template>
  <div class="min-h-320px flex-center">
    <NSpin description="正在跳转至数据标准中心..." />
  </div>
</template>
