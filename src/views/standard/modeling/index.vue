<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
import LogicalModelPanel from '@/views/governance/standard/modules/logical-model-panel.vue';
import PublicItemPanel from '@/views/governance/standard/modules/public-item-panel.vue';
import RuleUdfSandboxPanel from '@/views/governance/standard/modules/rule-udf-sandbox-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';
import '../components/standard-workspace.css';

defineOptions({ name: 'StandardModeling' });

useStandardDicts();

type ModelingTabKey = 'publicItems' | 'logicalModels' | 'ruleSandbox';
const VALID_TABS = new Set<ModelingTabKey>(['publicItems', 'logicalModels', 'ruleSandbox']);

const route = useRoute();
const { hasAuth } = useAuth();
const { overviewLoading, refreshStandardContext } = useStandardContext();

const activeTab = ref<ModelingTabKey>('publicItems');
const publicItemRef = ref<InstanceType<typeof PublicItemPanel> | null>(null);
const logicalModelRef = ref<InstanceType<typeof LogicalModelPanel> | null>(null);
const ruleRef = ref<InstanceType<typeof RuleUdfSandboxPanel> | null>(null);

const tabs: Array<{ key: ModelingTabKey; label: string }> = [
  { key: 'publicItems', label: '公共数据项' },
  { key: 'logicalModels', label: '逻辑模型' },
  { key: 'ruleSandbox', label: '清洗规则' }
];

const primaryAction = computed(() => {
  if (activeTab.value === 'logicalModels') {
    return {
      label: '新建逻辑模型',
      allowed: hasAuth(['governance:standard:add', 'governance:standard:edit'])
    };
  }
  if (activeTab.value === 'ruleSandbox') {
    return { label: '注册清洗规则', allowed: hasAuth(['governance:standard:rule', 'governance:standard:edit']) };
  }
  return { label: '新建公共数据项', allowed: hasAuth(['governance:standard:add', 'governance:standard:edit']) };
});

function handlePrimaryCreate() {
  if (activeTab.value === 'publicItems') publicItemRef.value?.openCreate();
  else if (activeTab.value === 'logicalModels') logicalModelRef.value?.openCreateModel();
  else ruleRef.value?.openCreateRule();
}

function handleRefreshActive() {
  refreshStandardContext(true);
  if (activeTab.value === 'publicItems') publicItemRef.value?.reload();
  else if (activeTab.value === 'logicalModels') logicalModelRef.value?.reload();
  else ruleRef.value?.reload();
}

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
    <!-- 一体化文档命令头：标题与单主按钮 + 无缝页签栏 -->
    <header class="dict-shell shrink-0 overflow-hidden">
      <div class="min-h-52px flex flex-wrap items-center justify-between gap-10px px-16px py-10px">
        <h1 class="m-0 text-16px text-slate-900 font-600 leading-22px dark:text-slate-100">模型与规则设计</h1>

        <div class="flex items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="dict-action-icon dict-focusable"
                aria-label="刷新当前列表"
                :disabled="overviewLoading"
                @click="handleRefreshActive"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': overviewLoading }" />
              </button>
            </template>
            刷新当前列表
          </NTooltip>

          <button
            v-if="primaryAction.allowed"
            type="button"
            class="dict-primary-btn dict-focusable"
            @click="handlePrimaryCreate"
          >
            <icon-carbon-add class="text-15px" />
            <span>{{ primaryAction.label }}</span>
          </button>
        </div>
      </div>

      <div class="dict-tabbar px-16px">
        <div role="tablist" aria-label="模型与规则分类" class="flex items-center gap-22px overflow-x-auto">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.key"
            class="dict-tab-btn"
            :class="{ 'is-active': activeTab === tab.key }"
            @click="activeTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>
    </header>

    <section class="dict-panel shrink-0 p-16px">
      <PublicItemPanel v-if="activeTab === 'publicItems'" ref="publicItemRef" @changed="handleChanged" />
      <LogicalModelPanel v-else-if="activeTab === 'logicalModels'" ref="logicalModelRef" @changed="handleChanged" />
      <RuleUdfSandboxPanel v-else ref="ruleRef" @changed="handleChanged" />
    </section>
  </div>
</template>
