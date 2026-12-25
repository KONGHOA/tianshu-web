<script setup lang="ts">
import { onActivated, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';

defineOptions({ name: 'IntegrationReconcile' });

const route = useRoute();
const router = useRouter();

function redirectToUnified() {
  router.replace({
    path: '/governance/reconcile',
    query: {
      domain: 'INTEGRATION',
      ...route.query
    }
  });
}

onMounted(redirectToUnified);
onActivated(redirectToUnified);
</script>

<template>
  <div class="flex h-full items-center justify-center text-13px text-slate-400">正在前往统一数据对账中心…</div>
</template>
