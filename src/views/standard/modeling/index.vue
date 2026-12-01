<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import LogicalModelPanel from '@/views/governance/standard/modules/logical-model-panel.vue';
import PublicItemPanel from '@/views/governance/standard/modules/public-item-panel.vue';
import RuleUdfSandboxPanel from '@/views/governance/standard/modules/rule-udf-sandbox-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';

defineOptions({ name: 'StandardModeling' });

useStandardDicts();

type ModelingTabKey = 'publicItems' | 'logicalModels' | 'ruleSandbox';
const VALID_TABS = new Set<ModelingTabKey>(['publicItems', 'logicalModels', 'ruleSandbox']);

const route = useRoute();
const { refreshStandardContext } = useStandardContext();

const activeTab = ref<ModelingTabKey>('publicItems');
const publicItemRef = ref<InstanceType<typeof PublicItemPanel> | null>(null);
const logicalModelRef = ref<InstanceType<typeof LogicalModelPanel> | null>(null);
const ruleRef = ref<InstanceType<typeof RuleUdfSandboxPanel> | null>(null);

function applyRouteQuery() {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (VALID_TABS.has(qTab as ModelingTabKey)) {
    activeTab.value = qTab as ModelingTabKey;
  }
}

function handleChanged() {
  refreshStandardContext(true);
  publicItemRef.value?.reload();
  logicalModelRef.value?.reload();
  ruleRef.value?.reload();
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
        <NTabPane name="publicItems" tab="公共数据项词库（胶囊组装）">
          <PublicItemPanel ref="publicItemRef" @changed="handleChanged" />
        </NTabPane>
        <NTabPane name="logicalModels" tab="业务标准集 / 逻辑模型与 DDL">
          <LogicalModelPanel ref="logicalModelRef" @changed="handleChanged" />
        </NTabPane>
        <NTabPane name="ruleSandbox" tab="清洗规则 / 多引擎 UDF 与 201 沙盒">
          <RuleUdfSandboxPanel ref="ruleRef" @changed="handleChanged" />
        </NTabPane>
      </NTabs>
    </NCard>
  </div>
</template>
