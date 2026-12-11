<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DirtyQuarantinePanel from '@/views/governance/standard/modules/dirty-quarantine-panel.vue';
import MappingTranscodePanel from '@/views/governance/standard/modules/mapping-transcode-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';
import '../components/standard-workspace.css';

defineOptions({ name: 'StandardCompliance' });

useStandardDicts();

type MainTabKey = 'field' | 'source' | 'saved' | 'quarantine';
const VALID_TABS = new Set<MainTabKey>(['field', 'source', 'saved', 'quarantine']);

const route = useRoute();
const router = useRouter();

const { overview, overviewLoading, openQuarantineCount, refreshStandardContext } = useStandardContext();

const activeTab = ref<MainTabKey>('field');
const mappingRef = ref<InstanceType<typeof MappingTranscodePanel> | null>(null);
const quarantineRef = ref<InstanceType<typeof DirtyQuarantinePanel> | null>(null);

const headerAssetSummary = computed(() => {
  const ov = overview.value;
  if (!ov) return '';
  const parts: string[] = [];
  if (ov.crosswalkMappingCount !== undefined) parts.push(`已固化映射 ${ov.crosswalkMappingCount} 条`);
  if (ov.sourceCodeSetCount !== undefined) parts.push(`客户码表 ${ov.sourceCodeSetCount} 套`);
  return parts.join(' · ');
});

const tabs = computed<Array<{ key: MainTabKey; label: string; count?: number }>>(() => [
  { key: 'field', label: '字段查代码集' },
  { key: 'source', label: '非标码表转标准' },
  { key: 'saved', label: '已保存映射' },
  { key: 'quarantine', label: '待处理异常码', count: openQuarantineCount.value }
]);

const moreToolOptions = [
  { label: '生成转码 SQL / 同步对照表', key: 'sql' },
  { label: '同义词词典管理', key: 'synonym' }
];

async function handleSelectMoreTool(key: string) {
  if (activeTab.value === 'quarantine') {
    activeTab.value = 'field';
    await nextTick();
  }
  if (key === 'sql') {
    mappingRef.value?.openSqlDrawer();
  } else if (key === 'synonym') {
    mappingRef.value?.openSynonymDrawer();
  }
}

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

  if (qTab === 'mapping' || qTab === 'overview') {
    activeTab.value = 'field';
  } else if (VALID_TABS.has(qTab as MainTabKey)) {
    activeTab.value = qTab as MainTabKey;
  }

  const qAction = typeof route.query.action === 'string' ? route.query.action : '';
  if (qAction === 'workbench') {
    activeTab.value = 'field';
    const nextQuery = { ...route.query };
    delete nextQuery.action;
    router.replace({ query: nextQuery });
  }

  // 支持从「已发布治理任务翻译率抽屉」深链直达某套非标码表进行转标准
  const qSourceSetId = typeof route.query.sourceSetId === 'string' ? route.query.sourceSetId.trim() : '';
  const qCodeSetId = typeof route.query.codeSetId === 'string' ? route.query.codeSetId.trim() : '';
  if (qSourceSetId) {
    activeTab.value = 'source';
    await nextTick();
    await mappingRef.value?.openSourceSetById(qSourceSetId, qCodeSetId || null);
  }
}

function handleRefreshActive() {
  refreshStandardContext(true);
  if (activeTab.value === 'quarantine') quarantineRef.value?.reload();
  else mappingRef.value?.reload();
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
    <!-- 聚焦数据标准化的 4 页签工作台顶栏：字段查代码集 → 非标码表转标准 → 已保存映射 → 待处理异常码 -->
    <header class="dict-shell shrink-0 overflow-hidden">
      <div class="min-h-52px flex flex-wrap items-center justify-between gap-10px px-18px py-11px">
        <div class="flex flex-wrap items-center gap-10px">
          <h1 class="m-0 text-16px text-slate-900 font-600 leading-22px tracking-[-0.01em] dark:text-slate-100">
            码值转码治理
          </h1>
          <span v-if="headerAssetSummary" class="dict-count-pill tabular-nums">
            {{ headerAssetSummary }}
          </span>
        </div>

        <div class="flex items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="dict-action-icon dict-focusable"
                aria-label="刷新数据"
                :disabled="overviewLoading"
                @click="handleRefreshActive"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': overviewLoading }" />
              </button>
            </template>
            刷新当前数据
          </NTooltip>

          <NDropdown trigger="click" placement="bottom-end" :options="moreToolOptions" @select="handleSelectMoreTool">
            <button type="button" class="dict-action-btn dict-focusable">
              <icon-carbon-overflow-menu-horizontal class="text-14px" />
              <span>更多工具</span>
            </button>
          </NDropdown>
        </div>
      </div>

      <div class="dict-tabbar px-18px">
        <div role="tablist" aria-label="码值转码功能导航" class="flex items-center gap-24px overflow-x-auto">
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
            <span
              v-if="tab.count !== undefined && tab.count > 0"
              class="rounded-full bg-rose-50 px-6px py-0 text-11.5px font-semibold text-rose-600 tabular-nums dark:bg-rose-950/60 dark:text-rose-300"
            >
              {{ tab.count }}
            </span>
          </button>
        </div>
      </div>
    </header>

    <main class="flex flex-col gap-12px">
      <MappingTranscodePanel
        v-show="activeTab !== 'quarantine'"
        ref="mappingRef"
        :mode="activeTab === 'quarantine' ? 'field' : activeTab"
        @changed="handleChanged"
        @switch-mode="m => (activeTab = m)"
      />
      <DirtyQuarantinePanel v-if="activeTab === 'quarantine'" ref="quarantineRef" @changed="handleChanged" />
    </main>
  </div>
</template>
