<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CodeSetPanel from '@/views/governance/standard/modules/code-set-panel.vue';
import DataElementPanel from '@/views/governance/standard/modules/data-element-panel.vue';
import QualifierPanel from '@/views/governance/standard/modules/qualifier-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';
import '../components/standard-workspace.css';

defineOptions({ name: 'StandardAssets' });

useStandardDicts();

type AssetsTabKey = 'elements' | 'qualifiers' | 'codeSets';
const VALID_TABS = new Set<AssetsTabKey>(['elements', 'qualifiers', 'codeSets']);

const route = useRoute();
const router = useRouter();
const { overviewLoading, overview, refreshStandardContext } = useStandardContext();

const activeTab = ref<AssetsTabKey>('elements');
const deRef = ref<InstanceType<typeof DataElementPanel> | null>(null);
const dqRef = ref<InstanceType<typeof QualifierPanel> | null>(null);
const codeSetRef = ref<InstanceType<typeof CodeSetPanel> | null>(null);

const totalDictCount = computed(
  () =>
    (overview.value?.deTotalCount ?? 0) + (overview.value?.dqTotalCount ?? 0) + (overview.value?.codeSetTotalCount ?? 0)
);

const tabs = computed<Array<{ key: AssetsTabKey; label: string; count: number }>>(() => [
  { key: 'elements', label: '数据元', count: overview.value?.deTotalCount ?? 0 },
  { key: 'qualifiers', label: '限定词', count: overview.value?.dqTotalCount ?? 0 },
  { key: 'codeSets', label: '代码集', count: overview.value?.codeSetTotalCount ?? 0 }
]);

const primaryActionLabel = computed(() => {
  if (activeTab.value === 'qualifiers') return '注册限定词';
  if (activeTab.value === 'codeSets') return '新增代码集';
  return '注册数据元';
});

function handlePrimaryCreate() {
  if (activeTab.value === 'elements') deRef.value?.openCreate();
  else if (activeTab.value === 'qualifiers') dqRef.value?.openCreate();
  else if (activeTab.value === 'codeSets') codeSetRef.value?.openCreate();
}

function handleRefreshActive() {
  refreshStandardContext(true);
  if (activeTab.value === 'elements') deRef.value?.reload();
  else if (activeTab.value === 'qualifiers') dqRef.value?.reload();
  else if (activeTab.value === 'codeSets') codeSetRef.value?.reload();
}

async function applyRouteQuery() {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (VALID_TABS.has(qTab as AssetsTabKey)) {
    activeTab.value = qTab as AssetsTabKey;
  }
  const qAction = typeof route.query.action === 'string' ? route.query.action : '';
  if (qAction === 'create') {
    await nextTick();
    setTimeout(() => {
      handlePrimaryCreate();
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
    <!-- 一体化文档命令头：标题与单主按钮 + 无缝标准页签栏 -->
    <header class="dict-shell shrink-0 overflow-hidden">
      <div class="min-h-52px flex flex-wrap items-center justify-between gap-10px px-16px py-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <h1 class="m-0 text-16px text-slate-900 font-600 leading-22px dark:text-slate-100">基础数据标准</h1>
          <span class="dict-count-pill tabular-nums">共 {{ totalDictCount }} 项</span>
        </div>

        <div class="flex items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="dict-action-icon dict-focusable"
                aria-label="刷新基础数据标准"
                :disabled="overviewLoading"
                @click="handleRefreshActive"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': overviewLoading }" />
              </button>
            </template>
            刷新当前列表
          </NTooltip>

          <button type="button" class="dict-primary-btn dict-focusable" @click="handlePrimaryCreate">
            <icon-carbon-add class="text-15px" />
            <span>{{ primaryActionLabel }}</span>
          </button>
        </div>
      </div>

      <div class="dict-tabbar px-16px">
        <div role="tablist" aria-label="基础数据标准分类" class="flex items-center gap-22px overflow-x-auto">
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
            <span>{{ tab.label }}</span>
            <span class="dict-count-pill !px-6px !py-0 tabular-nums">{{ tab.count }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- 标准内容工作区 -->
    <section class="dict-panel shrink-0 p-16px">
      <DataElementPanel
        v-if="activeTab === 'elements'"
        ref="deRef"
        @changed="handleChanged"
        @view-order="handleViewOrder"
      />
      <QualifierPanel
        v-else-if="activeTab === 'qualifiers'"
        ref="dqRef"
        @changed="handleChanged"
        @view-order="handleViewOrder"
      />
      <CodeSetPanel
        v-else-if="activeTab === 'codeSets'"
        ref="codeSetRef"
        @changed="handleChanged"
        @view-order="handleViewOrder"
      />
    </section>
  </div>
</template>
