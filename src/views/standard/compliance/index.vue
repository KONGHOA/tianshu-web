<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
import ColumnCompliancePanel from '@/views/governance/standard/modules/column-compliance-panel.vue';
import DirtyQuarantinePanel from '@/views/governance/standard/modules/dirty-quarantine-panel.vue';
import MappingTranscodePanel from '@/views/governance/standard/modules/mapping-transcode-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';

defineOptions({ name: 'StandardCompliance' });

useStandardDicts();

type ComplianceTabKey = 'compliance' | 'mapping' | 'quarantine';
const VALID_TABS = new Set<ComplianceTabKey>(['compliance', 'mapping', 'quarantine']);

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const canSniffMapping = computed(() => hasAuth(['governance:standard:sniff', 'governance:standard:mapping']));

const { openQuarantineCount, refreshStandardContext } = useStandardContext();

const activeTab = ref<ComplianceTabKey>('compliance');
const initialTableId = ref<CommonType.IdType | null>(null);
const complianceRef = ref<InstanceType<typeof ColumnCompliancePanel> | null>(null);
const mappingRef = ref<InstanceType<typeof MappingTranscodePanel> | null>(null);
const quarantineRef = ref<InstanceType<typeof DirtyQuarantinePanel> | null>(null);

async function applyRouteQuery() {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (VALID_TABS.has(qTab as ComplianceTabKey)) {
    activeTab.value = qTab as ComplianceTabKey;
  }
  const qTableId = typeof route.query.tableId === 'string' ? route.query.tableId.trim() : '';
  if (qTableId) {
    initialTableId.value = qTableId;
    if (!qTab) activeTab.value = 'compliance';
    await nextTick();
    setTimeout(() => complianceRef.value?.selectTable(qTableId), 60);
  }
  const qAction = typeof route.query.action === 'string' ? route.query.action : '';
  if (qAction === 'workbench') {
    activeTab.value = 'mapping';
    await nextTick();
    setTimeout(() => mappingRef.value?.openWorkbench(), 60);
    const nextQuery = { ...route.query };
    delete nextQuery.action;
    router.replace({ query: nextQuery });
  }
}

function quickOpenWorkbench() {
  activeTab.value = 'mapping';
  setTimeout(() => mappingRef.value?.openWorkbench(), 40);
}

function handleChanged() {
  refreshStandardContext(true);
  complianceRef.value?.reload();
  mappingRef.value?.reload();
  quarantineRef.value?.reload();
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
        <template v-if="canSniffMapping && activeTab !== 'mapping'" #suffix>
          <NButton size="small" type="info" secondary @click="quickOpenWorkbench">零扫库智能落码</NButton>
        </template>
        <NTabPane name="compliance" tab="物理列智能贯标 (210/231)">
          <ColumnCompliancePanel ref="complianceRef" :initial-table-id="initialTableId" @changed="handleChanged" />
        </NTabPane>
        <NTabPane name="mapping" tab="智能落码与双引擎转码">
          <MappingTranscodePanel ref="mappingRef" @changed="handleChanged" />
        </NTabPane>
        <NTabPane name="quarantine" :tab="`232 脏码隔离与回流 (${openQuarantineCount})`">
          <DirtyQuarantinePanel ref="quarantineRef" @changed="handleChanged" />
        </NTabPane>
      </NTabs>
    </NCard>
  </div>
</template>
