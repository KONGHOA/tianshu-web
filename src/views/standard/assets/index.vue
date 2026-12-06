<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CodeSetPanel from '@/views/governance/standard/modules/code-set-panel.vue';
import DataElementPanel from '@/views/governance/standard/modules/data-element-panel.vue';
import QualifierPanel from '@/views/governance/standard/modules/qualifier-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';

defineOptions({ name: 'StandardAssets' });

useStandardDicts();

type AssetsTabKey = 'elements' | 'qualifiers' | 'codeSets';
const VALID_TABS = new Set<AssetsTabKey>(['elements', 'qualifiers', 'codeSets']);

const route = useRoute();
const router = useRouter();
const { overview, refreshStandardContext } = useStandardContext();

const activeTab = ref<AssetsTabKey>('elements');
const deRef = ref<InstanceType<typeof DataElementPanel> | null>(null);
const dqRef = ref<InstanceType<typeof QualifierPanel> | null>(null);
const codeSetRef = ref<InstanceType<typeof CodeSetPanel> | null>(null);

async function applyRouteQuery() {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (VALID_TABS.has(qTab as AssetsTabKey)) {
    activeTab.value = qTab as AssetsTabKey;
  }
  const qAction = typeof route.query.action === 'string' ? route.query.action : '';
  if (qAction === 'create') {
    await nextTick();
    setTimeout(() => {
      if (activeTab.value === 'elements') deRef.value?.openCreate();
      else if (activeTab.value === 'qualifiers') dqRef.value?.openCreate();
      else if (activeTab.value === 'codeSets') codeSetRef.value?.openCreate();
    }, 60);
    const nextQuery = { ...route.query };
    delete nextQuery.action;
    router.replace({ query: nextQuery });
  }
}

function handleChanged() {
  refreshStandardContext(true);
  deRef.value?.reload();
  dqRef.value?.reload();
  codeSetRef.value?.reload();
}

function handleViewOrder(orderId: CommonType.IdType) {
  router.push({
    path: '/standard/approval',
    query: { tab: 'approval', orderId: String(orderId) }
  });
}

watch(() => route.query, applyRouteQuery);

onMounted(() => {
  refreshStandardContext(false);
  applyRouteQuery();
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <NCard size="small" :bordered="false" class="card-wrapper flex-1" content-class="!p-14px">
      <NTabs v-model:value="activeTab" type="line" animated>
        <NTabPane name="elements" :tab="`数据元 (${overview?.deTotalCount ?? 0})`">
          <DataElementPanel ref="deRef" @changed="handleChanged" @view-order="handleViewOrder" />
        </NTabPane>
        <NTabPane name="qualifiers" :tab="`限定词 (${overview?.dqTotalCount ?? 0})`">
          <QualifierPanel ref="dqRef" @changed="handleChanged" @view-order="handleViewOrder" />
        </NTabPane>
        <NTabPane name="codeSets" :tab="`代码集 (${overview?.codeSetTotalCount ?? 0})`">
          <CodeSetPanel ref="codeSetRef" @changed="handleChanged" @view-order="handleViewOrder" />
        </NTabPane>
      </NTabs>
    </NCard>
  </div>
</template>
