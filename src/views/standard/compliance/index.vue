<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
import DirtyQuarantinePanel from '@/views/governance/standard/modules/dirty-quarantine-panel.vue';
import MappingTranscodePanel from '@/views/governance/standard/modules/mapping-transcode-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';
import '../components/standard-workspace.css';

defineOptions({ name: 'StandardCompliance' });

useStandardDicts();

type TranscodeTabKey = 'mapping' | 'quarantine';
const VALID_TABS = new Set<TranscodeTabKey>(['mapping', 'quarantine']);

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const canSniffMapping = computed(() => hasAuth(['governance:standard:sniff', 'governance:standard:mapping']));

const { overviewLoading, openQuarantineCount, refreshStandardContext } = useStandardContext();

const activeTab = ref<TranscodeTabKey>('mapping');
const mappingRef = ref<InstanceType<typeof MappingTranscodePanel> | null>(null);
const quarantineRef = ref<InstanceType<typeof DirtyQuarantinePanel> | null>(null);

const tabs = computed<Array<{ key: TranscodeTabKey; label: string; count?: number }>>(() => [
  { key: 'mapping', label: '智能落码与转码' },
  { key: 'quarantine', label: '异常码值隔离与回流', count: openQuarantineCount.value }
]);

async function applyRouteQuery() {
  const qTab = typeof route.query.tab === 'string' ? route.query.tab : '';
  const qTableId = typeof route.query.tableId === 'string' ? route.query.tableId.trim() : '';

  // 兼容旧链接：原物理列智能贯标已收口至元数据探索字段结构页
  if (qTab === 'compliance') {
    if (qTableId) {
      router.replace({ path: '/metadata/explorer', query: { tableId: qTableId, tab: 'columns' } });
    } else {
      router.replace({ path: '/metadata/search' });
    }
    return;
  }

  if (VALID_TABS.has(qTab as TranscodeTabKey)) {
    activeTab.value = qTab as TranscodeTabKey;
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

async function openWorkbench() {
  activeTab.value = 'mapping';
  await nextTick();
  setTimeout(() => mappingRef.value?.openWorkbench(), 40);
}

function handleRefreshActive() {
  refreshStandardContext(true);
  if (activeTab.value === 'mapping') mappingRef.value?.reload();
  else quarantineRef.value?.reload();
}

function handleChanged() {
  refreshStandardContext(true);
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
    <!-- 一体化文档命令头：码值转码治理 + 无缝双页签栏 -->
    <header class="dict-shell shrink-0 overflow-hidden">
      <div class="min-h-52px flex flex-wrap items-center justify-between gap-10px px-16px py-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <h1 class="m-0 text-16px text-slate-900 font-600 leading-22px dark:text-slate-100">码值转码治理</h1>
          <span v-if="openQuarantineCount > 0" class="dict-count-pill tabular-nums">
            待处置异常码值 {{ openQuarantineCount }}
          </span>
        </div>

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

          <button v-if="canSniffMapping" type="button" class="dict-primary-btn dict-focusable" @click="openWorkbench">
            <icon-carbon-code class="text-14px" />
            <span>智能落码工作台</span>
          </button>
        </div>
      </div>

      <div class="dict-tabbar px-16px">
        <div role="tablist" aria-label="码值转码治理分类" class="flex items-center gap-22px overflow-x-auto">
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
            <span v-if="tab.count !== undefined && tab.count > 0" class="dict-count-pill !px-6px !py-0 tabular-nums">
              {{ tab.count }}
            </span>
          </button>
        </div>
      </div>
    </header>

    <section class="dict-panel shrink-0 p-16px">
      <MappingTranscodePanel v-if="activeTab === 'mapping'" ref="mappingRef" @changed="handleChanged" />
      <DirtyQuarantinePanel v-else ref="quarantineRef" @changed="handleChanged" />
    </section>
  </div>
</template>
