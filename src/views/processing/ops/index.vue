<script setup lang="ts">
import { onActivated, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';

defineOptions({ name: 'ProcessingOpsRedirect' });

const route = useRoute();
const router = useRouter();

function redirectToUnified() {
  const tab = String(route.query.tab || '').toLowerCase();
  const restQuery = { ...route.query };
  delete restQuery.tab;

  if (tab === 'schedules' || tab === 'watermarks') {
    router.replace({
      path: '/ops/schedules',
      query: { domain: 'PROCESSING', ...restQuery }
    });
    return;
  }
  router.replace({
    path: '/ops/instances',
    query: { domain: 'PROCESSING', ...restQuery }
  });
}

onMounted(redirectToUnified);
onActivated(redirectToUnified);
</script>

<template>
  <div class="flex h-full items-center justify-center text-13px text-slate-600 dark:text-slate-300">
    正在前往统一任务运维中心…
  </div>
</template>
