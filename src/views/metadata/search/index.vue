<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { fetchGlobalSearchTables } from '@/service/api/metadata';
import SearchFacetSidebar from './modules/search-facet-sidebar.vue';
import SearchPreviewPanel from './modules/search-preview-panel.vue';
import SearchResultCard from './modules/search-result-card.vue';
import { GOVERNANCE_STATUS_LABELS, OBJECT_TYPE_LABELS, tokenizeKeyword } from './utils';

defineOptions({
  name: 'MetadataSearch'
});

const UNGRADED_BUCKET = '__UNGRADED__';
const UNCATEGORIZED_BUCKET = '__UNCATEGORIZED__';

const route = useRoute();
const router = useRouter();

// 查询条件状态
const keyword = ref('');
const searchScope = ref<Api.Metadata.GlobalSearchScope>('ALL');
const orgCategoryIds = ref<string[]>([]);
const dsTypes = ref<string[]>([]);
const dsIds = ref<string[]>([]);
const securityLevelIds = ref<string[]>([]);
const ungradedOnly = ref(false);
const dataCategoryIds = ref<string[]>([]);
const uncategorizedOnly = ref(false);
const objectTypes = ref<string[]>([]);
const governanceFilters = ref<string[]>([]);
const tagIds = ref<string[]>([]);
const sortCombo = ref('RELEVANCE:DESC');
const pageNum = ref(1);
const pageSize = ref(20);

// 展示与交互状态
const loading = ref(false);
const total = ref(0);
const rows = ref<Api.Metadata.GlobalSearchItem[]>([]);
const facets = ref<Api.Metadata.GlobalSearchFacets | null>(null);
const selectedItem = ref<Api.Metadata.GlobalSearchItem | null>(null);
const previewPreferredTab = ref<'overview' | 'columns' | 'lineage'>('overview');
const sidebarVisible = ref(true);
const previewClosedByUser = ref(false);

let latestRequestId = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

const keywordTokens = computed(() => tokenizeKeyword(keyword.value));

const sortOptions = [
  { label: '按相关度排序', value: 'RELEVANCE:DESC' },
  { label: '按行数从高到低', value: 'ROW_COUNT:DESC' },
  { label: '按存储从大到小', value: 'STORAGE_BYTES:DESC' },
  { label: '按字段数从多到少', value: 'COLUMN_COUNT:DESC' },
  { label: '按最近同步时间', value: 'LAST_SYNC_TIME:DESC' },
  { label: '按表名 A-Z', value: 'TABLE_NAME:ASC' }
];

interface ActiveChip {
  key: string;
  groupLabel: string;
  valueLabel: string;
  remove: () => void;
}

function findBucketLabel(list: Api.Metadata.GlobalSearchFacetBucket[] | undefined, value: string, fallback = value) {
  return list?.find(b => b.value === value)?.label || fallback;
}

const activeChips = computed<ActiveChip[]>(() => {
  const chips: ActiveChip[] = [];
  for (const id of orgCategoryIds.value) {
    chips.push({
      key: `org:${id}`,
      groupLabel: '组织分类',
      valueLabel: findBucketLabel(facets.value?.orgCategories, id),
      remove: () => toggleArrayItem(orgCategoryIds.value, id)
    });
  }
  for (const t of dsTypes.value) {
    chips.push({
      key: `dsType:${t}`,
      groupLabel: '引擎',
      valueLabel: findBucketLabel(facets.value?.dsTypes, t, t.toUpperCase()),
      remove: () => toggleArrayItem(dsTypes.value, t)
    });
  }
  for (const id of dsIds.value) {
    chips.push({
      key: `ds:${id}`,
      groupLabel: '数据源',
      valueLabel: findBucketLabel(facets.value?.datasources, id),
      remove: () => toggleArrayItem(dsIds.value, id)
    });
  }
  for (const id of securityLevelIds.value) {
    chips.push({
      key: `sec:${id}`,
      groupLabel: '安全级别',
      valueLabel: findBucketLabel(facets.value?.securityLevels, id),
      remove: () => toggleArrayItem(securityLevelIds.value, id)
    });
  }
  if (ungradedOnly.value) {
    chips.push({
      key: 'sec:ungraded',
      groupLabel: '安全级别',
      valueLabel: '未定级',
      remove: () => {
        ungradedOnly.value = false;
        triggerSearch(true);
      }
    });
  }
  for (const id of dataCategoryIds.value) {
    chips.push({
      key: `cat:${id}`,
      groupLabel: '业务分类',
      valueLabel: findBucketLabel(facets.value?.dataCategories, id),
      remove: () => toggleArrayItem(dataCategoryIds.value, id)
    });
  }
  if (uncategorizedOnly.value) {
    chips.push({
      key: 'cat:uncat',
      groupLabel: '业务分类',
      valueLabel: '未分类',
      remove: () => {
        uncategorizedOnly.value = false;
        triggerSearch(true);
      }
    });
  }
  for (const obj of objectTypes.value) {
    chips.push({
      key: `obj:${obj}`,
      groupLabel: '对象类型',
      valueLabel: OBJECT_TYPE_LABELS[obj] || obj,
      remove: () => toggleArrayItem(objectTypes.value, obj)
    });
  }
  for (const gov of governanceFilters.value) {
    chips.push({
      key: `gov:${gov}`,
      groupLabel: '治理状态',
      valueLabel: GOVERNANCE_STATUS_LABELS[gov] || gov,
      remove: () => toggleArrayItem(governanceFilters.value, gov)
    });
  }
  for (const id of tagIds.value) {
    chips.push({
      key: `tag:${id}`,
      groupLabel: '标签',
      valueLabel: `#${findBucketLabel(facets.value?.tags, id)}`,
      remove: () => toggleArrayItem(tagIds.value, id)
    });
  }
  return chips;
});

function parseQueryArray(val: unknown): string[] {
  if (!val) return [];
  const raw = Array.isArray(val) ? val.join(',') : String(val);
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function hydrateFromUrlQuery() {
  const q = route.query;
  keyword.value = typeof q.q === 'string' ? q.q : '';
  const sc = typeof q.scope === 'string' ? q.scope.toUpperCase() : 'ALL';
  searchScope.value = sc === 'TABLE' || sc === 'COLUMN' ? sc : 'ALL';
  orgCategoryIds.value = parseQueryArray(q.org);
  dsTypes.value = parseQueryArray(q.dsType);
  dsIds.value = parseQueryArray(q.ds);
  securityLevelIds.value = parseQueryArray(q.sec);
  ungradedOnly.value = q.ungraded === '1';
  dataCategoryIds.value = parseQueryArray(q.cat);
  uncategorizedOnly.value = q.uncat === '1';
  objectTypes.value = parseQueryArray(q.obj);
  governanceFilters.value = parseQueryArray(q.gov);
  tagIds.value = parseQueryArray(q.tag);
  if (typeof q.sort === 'string' && q.sort.includes(':')) {
    sortCombo.value = q.sort;
  }
  const p = Number(q.page);
  pageNum.value = Number.isFinite(p) && p >= 1 ? Math.floor(p) : 1;
}

function syncUrlQuery() {
  const next: Record<string, string> = {};
  if (keyword.value.trim()) next.q = keyword.value.trim();
  if (searchScope.value !== 'ALL') next.scope = searchScope.value;
  if (orgCategoryIds.value.length) next.org = orgCategoryIds.value.join(',');
  if (dsTypes.value.length) next.dsType = dsTypes.value.join(',');
  if (dsIds.value.length) next.ds = dsIds.value.join(',');
  if (securityLevelIds.value.length) next.sec = securityLevelIds.value.join(',');
  if (ungradedOnly.value) next.ungraded = '1';
  if (dataCategoryIds.value.length) next.cat = dataCategoryIds.value.join(',');
  if (uncategorizedOnly.value) next.uncat = '1';
  if (objectTypes.value.length) next.obj = objectTypes.value.join(',');
  if (governanceFilters.value.length) next.gov = governanceFilters.value.join(',');
  if (tagIds.value.length) next.tag = tagIds.value.join(',');
  if (sortCombo.value !== 'RELEVANCE:DESC') next.sort = sortCombo.value;
  if (pageNum.value > 1) next.page = String(pageNum.value);
  router.replace({ path: route.path, query: next });
}

async function executeSearch(includeFacets = true) {
  const reqId = ++latestRequestId;
  loading.value = true;
  const [sortBy, sortOrder] = sortCombo.value.split(':') as [Api.Metadata.GlobalSearchSortBy, 'ASC' | 'DESC'];

  try {
    const { data, error } = await fetchGlobalSearchTables({
      keyword: keyword.value.trim() || undefined,
      searchScope: searchScope.value,
      orgCategoryIds: orgCategoryIds.value.length ? orgCategoryIds.value : undefined,
      dsTypes: dsTypes.value.length ? dsTypes.value : undefined,
      dsIds: dsIds.value.length ? dsIds.value : undefined,
      securityLevelIds: securityLevelIds.value.length ? securityLevelIds.value : undefined,
      ungradedOnly: ungradedOnly.value || undefined,
      dataCategoryIds: dataCategoryIds.value.length ? dataCategoryIds.value : undefined,
      uncategorizedOnly: uncategorizedOnly.value || undefined,
      objectTypes: objectTypes.value.length ? objectTypes.value : undefined,
      governanceFilters: governanceFilters.value.length ? governanceFilters.value : undefined,
      tagIds: tagIds.value.length ? tagIds.value : undefined,
      sortBy,
      sortOrder,
      pageNum: pageNum.value,
      pageSize: pageSize.value,
      includeFacets
    });
    if (reqId !== latestRequestId) return;
    if (!error && data) {
      total.value = data.total || 0;
      rows.value = data.rows || [];
      if (includeFacets && data.facets) {
        facets.value = data.facets;
      }

      // 桌面宽屏自动选中首条或保持当前选中项，实现类似 OpenMetadata 的无感右侧速览
      if (rows.value.length === 0) {
        selectedItem.value = null;
      } else if (!previewClosedByUser.value && window.innerWidth >= 1200) {
        const keep = selectedItem.value
          ? rows.value.find(r => String(r.tableId) === String(selectedItem.value?.tableId))
          : null;
        selectedItem.value = keep || rows.value[0];
      } else if (selectedItem.value) {
        const refreshed = rows.value.find(r => String(r.tableId) === String(selectedItem.value?.tableId));
        if (refreshed) selectedItem.value = refreshed;
      }
    }
  } finally {
    if (reqId === latestRequestId) {
      loading.value = false;
    }
  }
}

function triggerSearch(resetPage = true, includeFacets = true) {
  if (resetPage) pageNum.value = 1;
  syncUrlQuery();
  executeSearch(includeFacets);
}

function handleKeywordInput() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    triggerSearch(true, true);
  }, 280);
}

function handleImmediateSearch() {
  if (debounceTimer) clearTimeout(debounceTimer);
  triggerSearch(true, true);
}

function toggleArrayItem(arr: string[], val: string) {
  const idx = arr.indexOf(val);
  if (idx >= 0) {
    arr.splice(idx, 1);
  } else {
    arr.push(val);
  }
  triggerSearch(true, true);
}

function handleToggleSecurityLevel(val: string) {
  if (val === UNGRADED_BUCKET) {
    ungradedOnly.value = !ungradedOnly.value;
    triggerSearch(true, true);
    return;
  }
  toggleArrayItem(securityLevelIds.value, val);
}

function handleToggleDataCategory(val: string) {
  if (val === UNCATEGORIZED_BUCKET) {
    uncategorizedOnly.value = !uncategorizedOnly.value;
    triggerSearch(true, true);
    return;
  }
  toggleArrayItem(dataCategoryIds.value, val);
}

function handleClearFilters() {
  orgCategoryIds.value = [];
  dsTypes.value = [];
  dsIds.value = [];
  securityLevelIds.value = [];
  ungradedOnly.value = false;
  dataCategoryIds.value = [];
  uncategorizedOnly.value = false;
  objectTypes.value = [];
  governanceFilters.value = [];
  tagIds.value = [];
  triggerSearch(true, true);
}

function handleResetAll() {
  keyword.value = '';
  searchScope.value = 'ALL';
  sortCombo.value = 'RELEVANCE:DESC';
  handleClearFilters();
}

function handleSelectCard(item: Api.Metadata.GlobalSearchItem) {
  previewClosedByUser.value = false;
  previewPreferredTab.value = 'overview';
  selectedItem.value = item;
}

function handleSelectCardColumns(item: Api.Metadata.GlobalSearchItem) {
  previewClosedByUser.value = false;
  previewPreferredTab.value = 'columns';
  selectedItem.value = item;
}

function handleClosePreview() {
  previewClosedByUser.value = true;
  selectedItem.value = null;
}

function handleOpenExplorer(item: Api.Metadata.GlobalSearchItem, tab = 'overview') {
  const query: Record<string, string> = {
    dsId: String(item.dsId),
    tableId: String(item.tableId),
    tab
  };
  if (item.dbId) query.dbId = String(item.dbId);
  if (item.schemaId) query.schemaId = String(item.schemaId);
  router.push({ path: '/metadata/explorer', query });
}

function handleOpenLineageNode(node: Api.Governance.LineageNode) {
  if (!node.dsId || !node.entityId) return;
  router.push({
    path: '/metadata/explorer',
    query: {
      dsId: String(node.dsId),
      tableId: String(node.entityId),
      tab: 'overview'
    }
  });
}

function handlePageChange(nextPage: number) {
  pageNum.value = nextPage;
  syncUrlQuery();
  executeSearch(false);
}

function handlePageSizeChange(nextSize: number) {
  pageSize.value = nextSize;
  pageNum.value = 1;
  syncUrlQuery();
  executeSearch(false);
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape' && selectedItem.value) {
    handleClosePreview();
  }
}

onMounted(() => {
  hydrateFromUrlQuery();
  executeSearch(true);
  window.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer);
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div class="h-[calc(100vh-124px)] min-h-580px flex flex-col gap-10px overflow-hidden">
    <!-- 顶部检索控制条：大搜索框 + 范围切换 + 排序 + 已选筛选胶囊 -->
    <NCard size="small" :bordered="false" class="card-wrapper shrink-0" content-class="!px-14px !py-10px">
      <div class="flex flex-wrap items-center gap-10px">
        <NTooltip trigger="hover">
          <template #trigger>
            <NButton
              size="small"
              :type="sidebarVisible ? 'primary' : 'default'"
              secondary
              @click="sidebarVisible = !sidebarVisible"
            >
              <template #icon>
                <icon-carbon-filter class="text-14px" />
              </template>
              筛选
            </NButton>
          </template>
          {{ sidebarVisible ? '收起左侧分面筛选栏' : '展开左侧分面筛选栏' }}
        </NTooltip>

        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索全平台表名、中文展示名、注释、业务含义或字段名（空格分隔多词联合检索）..."
          class="min-w-280px flex-1"
          @input="handleKeywordInput"
          @keyup.enter="handleImmediateSearch"
          @clear="handleImmediateSearch"
        >
          <template #prefix>
            <icon-carbon-search class="text-15px text-slate-400" />
          </template>
          <template #suffix>
            <NButton text size="tiny" type="primary" :loading="loading" @click="handleImmediateSearch">检索</NButton>
          </template>
        </NInput>

        <NRadioGroup v-model:value="searchScope" size="small" @update:value="triggerSearch(true, true)">
          <NRadioButton value="ALL">全部</NRadioButton>
          <NRadioButton value="TABLE">搜表</NRadioButton>
          <NRadioButton value="COLUMN">搜字段</NRadioButton>
        </NRadioGroup>

        <NSelect
          v-model:value="sortCombo"
          size="small"
          :options="sortOptions"
          class="!w-152px"
          @update:value="triggerSearch(true, false)"
        />
      </div>

      <!-- 结果摘要与已选条件胶囊行 -->
      <div class="mt-8px flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-6px">
          <span class="text-12px text-slate-500">
            共匹配
            <strong class="mx-2px text-13px text-slate-800 tabular-nums dark:text-slate-100">{{ total }}</strong>
            张数据资产表
          </span>
          <template v-if="activeChips.length > 0">
            <NDivider vertical class="!mx-2px" />
            <NTag
              v-for="chip in activeChips"
              :key="chip.key"
              size="small"
              closable
              :bordered="false"
              type="primary"
              @close="chip.remove()"
            >
              <span class="opacity-70">{{ chip.groupLabel }}：</span>
              <span>{{ chip.valueLabel }}</span>
            </NTag>
            <NButton text size="tiny" type="primary" @click="handleClearFilters">清空筛选</NButton>
          </template>
        </div>

        <div class="flex items-center gap-8px">
          <NButton
            v-if="!selectedItem && rows.length > 0"
            text
            size="tiny"
            type="primary"
            @click="handleSelectCard(rows[0])"
          >
            打开右侧速览面板
          </NButton>
          <NButton v-if="keyword.trim() || activeChips.length > 0" text size="tiny" @click="handleResetAll">
            重置全部
          </NButton>
        </div>
      </div>
    </NCard>

    <!-- 主工作区：左分面筛选 | 中命中列表 | 右速览抽屉（三栏独立滚动） -->
    <div class="min-h-0 flex flex-1 gap-10px overflow-hidden">
      <!-- 左栏：8 维自排除分面 -->
      <SearchFacetSidebar
        v-if="sidebarVisible"
        :facets="facets"
        :loading="loading"
        :org-category-ids="orgCategoryIds"
        :ds-types="dsTypes"
        :ds-ids="dsIds"
        :security-level-ids="securityLevelIds"
        :ungraded-only="ungradedOnly"
        :data-category-ids="dataCategoryIds"
        :uncategorized-only="uncategorizedOnly"
        :object-types="objectTypes"
        :governance-filters="governanceFilters"
        :tag-ids="tagIds"
        @toggle-org-category="val => toggleArrayItem(orgCategoryIds, val)"
        @toggle-ds-type="val => toggleArrayItem(dsTypes, val)"
        @toggle-datasource="val => toggleArrayItem(dsIds, val)"
        @toggle-security-level="handleToggleSecurityLevel"
        @toggle-data-category="handleToggleDataCategory"
        @toggle-object-type="val => toggleArrayItem(objectTypes, val)"
        @toggle-governance="val => toggleArrayItem(governanceFilters, val)"
        @toggle-tag="val => toggleArrayItem(tagIds, val)"
        @clear-all="handleClearFilters"
      />

      <!-- 中栏：命中卡片列表 + 底部分页条 -->
      <section
        class="min-w-0 flex flex-1 flex-col overflow-hidden rd-8px border border-slate-200/80 bg-slate-50/40 dark:border-white/10 dark:bg-#141418"
      >
        <NSpin :show="loading" class="min-h-0 flex-1" content-class="h-full flex flex-col">
          <div class="flex-1 overflow-y-auto p-10px">
            <NEmpty v-if="!loading && rows.length === 0" description="未检索到符合条件的表或字段资产" class="py-80px">
              <template #extra>
                <NButton v-if="keyword.trim() || activeChips.length > 0" size="small" @click="handleResetAll">
                  清空关键词与筛选条件
                </NButton>
              </template>
            </NEmpty>

            <div v-else class="flex flex-col gap-8px">
              <SearchResultCard
                v-for="item in rows"
                :key="String(item.tableId)"
                :item="item"
                :tokens="keywordTokens"
                :selected="Boolean(selectedItem && String(selectedItem.tableId) === String(item.tableId))"
                @select="handleSelectCard"
                @select-columns="handleSelectCardColumns"
                @open-explorer="handleOpenExplorer"
              />
            </div>
          </div>
        </NSpin>

        <!-- 底部分页条 -->
        <div
          v-if="total > 0"
          class="flex shrink-0 items-center justify-between border-t border-slate-200/70 bg-white px-12px py-8px dark:border-white/8 dark:bg-#18181c"
        >
          <span class="text-12px text-slate-400 tabular-nums">
            第 {{ (pageNum - 1) * pageSize + 1 }}–{{ Math.min(pageNum * pageSize, total) }} 条 / 共 {{ total }} 条
          </span>
          <NPagination
            :page="pageNum"
            :page-size="pageSize"
            :item-count="total"
            :page-sizes="[20, 50, 100]"
            size="small"
            show-size-picker
            @update:page="handlePageChange"
            @update:page-size="handlePageSizeChange"
          />
        </div>
      </section>

      <!-- 右栏：选中表速览面板（概览 / 字段含快搜与高亮置顶 / 1跳血缘） -->
      <SearchPreviewPanel
        v-if="selectedItem"
        :item="selectedItem"
        :tokens="keywordTokens"
        :preferred-tab="previewPreferredTab"
        @close="handleClosePreview"
        @open-explorer="handleOpenExplorer"
        @open-lineage-node="handleOpenLineageNode"
      />
    </div>
  </div>
</template>
