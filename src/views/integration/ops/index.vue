<script setup lang="ts">
import { onActivated, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';

defineOptions({ name: 'IntegrationOpsRedirect' });

const route = useRoute();
const router = useRouter();

function redirectToUnified() {
  const tab = String(route.query.tab || '').toLowerCase();
  const restQuery = { ...route.query };
  delete restQuery.tab;

  if (tab === 'schedules' || tab === 'watermarks') {
    router.replace({
      path: '/ops/schedules',
      query: { domain: 'INTEGRATION', ...restQuery }
    });
    return;
  }
  if (tab === 'gates' || tab === 'probes') {
    router.replace({
      path: '/ops/alerts',
      query: { tab: 'gates', ...restQuery }
    });
    return;
  }
  if (tab === 'alerts' || tab === 'rules') {
    router.replace({
      path: '/ops/alerts',
      query: { tab: tab === 'rules' ? 'rules' : 'events', ...restQuery }
    });
    return;
  }
  router.replace({
    path: '/ops/instances',
    query: { domain: 'INTEGRATION', ...restQuery }
  });
}

onMounted(redirectToUnified);
onActivated(redirectToUnified);
</script>

<template>
  <div class="flex h-full items-center justify-center text-13px text-slate-400">正在前往统一任务运维中心…</div>
</template>
