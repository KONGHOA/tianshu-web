<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { InputInst } from 'naive-ui';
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
const loadError = ref('');
const total = ref(0);
const rows = ref<Api.Metadata.GlobalSearchItem[]>([]);
const facets = ref<Api.Metadata.GlobalSearchFacets | null>(null);
const selectedItem = ref<Api.Metadata.GlobalSearchItem | null>(null);
const previewPreferredTab = ref<'overview' | 'columns' | 'lineage'>('overview');
const sidebarVisible = ref(true);
const previewClosedByUser = ref(false);
const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1440);
const searchInputRef = ref<InputInst | null>(null);
const searchFocused = ref(false);

let latestRequestId = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

// 1366x768 视口扣除侧栏后内容区约 1114px，1480 以下自动切换抽屉检查器防止中间结果流挤压
const isCompactInspector = computed(() => viewportWidth.value < 1480);
const showInlineInspector = computed(() => !isCompactInspector.value && Boolean(selectedItem.value));
const showDrawerInspector = computed({
  get: () => isCompactInspector.value && Boolean(selectedItem.value),
  set: (val: boolean) => {
    if (!val) handleClosePreview();
  }
});

const keywordTokens = computed(() => tokenizeKeyword(keyword.value));

const scopeSegments: Array<{ label: string; value: Api.Metadata.GlobalSearchScope }> = [
  { label: '全部', value: 'ALL' },
  { label: '搜表', value: 'TABLE' },
  { label: '搜字段', value: 'COLUMN' }
];

const sortOptions = [
  { label: '相关度优先', value: 'RELEVANCE:DESC' },
  { label: '行数从高到低', value: 'ROW_COUNT:DESC' },
  { label: '存储从大到小', value: 'STORAGE_BYTES:DESC' },
  { label: '字段数从多到少', value: 'COLUMN_COUNT:DESC' },
  { label: '最近同步时间', value: 'LAST_SYNC_TIME:DESC' },
  { label: '表名 A–Z', value: 'TABLE_NAME:ASC' }
];

const searchPlaceholder = computed(() => {
  if (searchScope.value === 'TABLE') return '搜索全平台表名、中文展示名、注释或业务含义（空格分隔多词）';
  if (searchScope.value === 'COLUMN') return '反查包含指定字段名或字段注释的数据表（空格分隔多词）';
  return '搜索全平台表名、注释、业务含义或字段名（按 / 聚焦，空格分隔多词）';
});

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
  loadError.value = '';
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

      if (rows.value.length === 0) {
        selectedItem.value = null;
      } else if (!previewClosedByUser.value && !isCompactInspector.value) {
        const keep = selectedItem.value
          ? rows.value.find(r => String(r.tableId) === String(selectedItem.value?.tableId))
          : null;
        selectedItem.value = keep || rows.value[0];
      } else if (selectedItem.value) {
        const refreshed = rows.value.find(r => String(r.tableId) === String(selectedItem.value?.tableId));
        if (refreshed) selectedItem.value = refreshed;
      }
    } else if (error) {
      loadError.value = String(
        (error as any)?.response?.data?.msg || (error as any)?.message || '元数据检索服务暂不可用'
      );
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

function handleScopeChange(nextScope: Api.Metadata.GlobalSearchScope) {
  if (searchScope.value === nextScope) return;
  searchScope.value = nextScope;
  triggerSearch(true, true);
}

function handleKeywordInput() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    triggerSearch(true, true);
  }, 260);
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

function handleToggleInspector() {
  if (selectedItem.value) {
    handleClosePreview();
  } else if (rows.value.length > 0) {
    handleSelectCard(rows.value[0]);
  }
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

function moveSelection(delta: number) {
  if (!rows.value.length) return;
  const currIdx = selectedItem.value
    ? rows.value.findIndex(r => String(r.tableId) === String(selectedItem.value?.tableId))
    : -1;
  const nextIdx = currIdx < 0 ? 0 : Math.max(0, Math.min(rows.value.length - 1, currIdx + delta));
  previewClosedByUser.value = false;
  selectedItem.value = rows.value[nextIdx];
  const el = document.getElementById(`search-row-${rows.value[nextIdx].tableId}`);
  el?.scrollIntoView({ block: 'nearest' });
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableTarget(e.target)) {
    e.preventDefault();
    searchInputRef.value?.focus();
    return;
  }
  if (e.key === 'Escape') {
    if (searchFocused.value) {
      searchInputRef.value?.blur();
      return;
    }
    if (selectedItem.value) {
      handleClosePreview();
    }
    return;
  }
  if (!isEditableTarget(e.target) && rows.value.length > 0) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSelection(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSelection(-1);
    }
  }
}

function onResize() {
  viewportWidth.value = window.innerWidth;
  if (viewportWidth.value < 960) {
    sidebarVisible.value = false;
  }
}

onMounted(() => {
  hydrateFromUrlQuery();
  onResize();
  executeSearch(true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer);
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('resize', onResize);
});
</script>

<template>
  <div class="min-h-580px flex-col-stretch overflow-hidden lt-sm:overflow-auto">
    <section class="search-shell min-h-0 flex flex-1 flex-col overflow-hidden rd-12px">
      <!-- 顶部统一功能工具栏（Regular 轻磨砂层，与内容区以 1px 细线分隔） -->
      <header class="search-toolbar shrink-0 px-16px py-11px">
        <div class="flex flex-wrap items-center gap-10px">
          <!-- 左侧边栏切换按钮 -->
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="search-icon-btn h-34px w-34px inline-flex shrink-0 cursor-pointer items-center justify-center rd-8px border-0 transition-colors"
                :class="sidebarVisible ? 'is-active' : ''"
                :aria-pressed="sidebarVisible"
                :aria-label="sidebarVisible ? '收起分面筛选侧栏' : '展开分面筛选侧栏'"
                @click="sidebarVisible = !sidebarVisible"
              >
                <icon-carbon-filter class="text-16px" />
              </button>
            </template>
            {{ sidebarVisible ? '收起分面筛选栏' : '展开分面筛选栏' }}
          </NTooltip>

          <!-- Spotlight 风格核心搜索框 -->
          <div
            class="search-field-wrap min-w-260px flex flex-1 items-center rd-10px px-10px transition-all"
            :class="{ 'is-focused': searchFocused }"
          >
            <icon-carbon-search class="mr-8px shrink-0 text-16px text-#5A6577 dark:text-#94A3B8" />
            <NInput
              ref="searchInputRef"
              v-model:value="keyword"
              size="medium"
              :bordered="false"
              clearable
              :placeholder="searchPlaceholder"
              class="search-bare-input flex-1"
              @focus="searchFocused = true"
              @blur="searchFocused = false"
              @input="handleKeywordInput"
              @keyup.enter="handleImmediateSearch"
              @clear="handleImmediateSearch"
            />
            <kbd
              v-if="!keyword && !searchFocused"
              class="ml-6px hidden shrink-0 select-none rd-5px border border-slate-300/80 bg-white/80 px-6px py-1px text-11px text-#5A6577 font-mono sm:inline-block dark:border-white/15 dark:bg-white/8 dark:text-#94A3B8"
            >
              /
            </kbd>
          </div>

          <!-- Apple 风格分段范围控件（全部 | 搜表 | 搜字段） -->
          <div
            role="radiogroup"
            aria-label="检索范围"
            class="search-segmented inline-flex shrink-0 items-center rd-9px p-3px"
          >
            <button
              v-for="seg in scopeSegments"
              :key="seg.value"
              type="button"
              role="radio"
              :aria-checked="searchScope === seg.value"
              class="search-seg-btn h-28px cursor-pointer rd-7px border-0 px-12px text-12.5px font-500 transition-all"
              :class="searchScope === seg.value ? 'is-selected' : ''"
              @click="handleScopeChange(seg.value)"
            >
              {{ seg.label }}
            </button>
          </div>

          <!-- 排序下拉 -->
          <NSelect
            v-model:value="sortCombo"
            size="small"
            :options="sortOptions"
            aria-label="结果排序方式"
            class="shrink-0 !w-142px"
            @update:value="triggerSearch(true, false)"
          />

          <!-- 右侧检查器切换按钮 -->
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="search-icon-btn h-34px w-34px inline-flex shrink-0 cursor-pointer items-center justify-center rd-8px border-0 transition-colors"
                :class="selectedItem ? 'is-active' : ''"
                :disabled="!rows.length && !selectedItem"
                :aria-pressed="Boolean(selectedItem)"
                :aria-label="selectedItem ? '关闭右侧速览检查器' : '打开右侧速览检查器'"
                @click="handleToggleInspector"
              >
                <icon-carbon-information class="text-16px" />
              </button>
            </template>
            {{ selectedItem ? '收起速览检查器 (Esc)' : '打开速览检查器' }}
          </NTooltip>
        </div>

        <!-- 次级状态与已选筛选 Token 条 -->
        <div class="mt-9px flex flex-wrap items-center justify-between gap-x-12px gap-y-6px">
          <div class="flex flex-wrap items-center gap-6px">
            <span class="text-12px text-#5A6577 dark:text-#94A3B8">
              共找到
              <strong class="mx-3px text-13px text-#111827 font-600 tabular-nums dark:text-#F3F4F6">{{ total }}</strong>
              张资产表
            </span>

            <template v-if="activeChips.length > 0">
              <span class="mx-2px h-12px w-1px bg-slate-200 dark:bg-white/12" aria-hidden="true" />
              <span
                v-for="chip in activeChips"
                :key="chip.key"
                class="search-token inline-flex items-center gap-4px rd-999px px-9px py-2px text-12px"
              >
                <span class="text-#5A6577 dark:text-#94A3B8">{{ chip.groupLabel }}</span>
                <span class="text-#111827 font-500 dark:text-#F3F4F6">{{ chip.valueLabel }}</span>
                <button
                  type="button"
                  class="ml-1px h-16px w-16px inline-flex cursor-pointer items-center justify-center rd-full border-0 bg-transparent text-#5A6577 transition-colors hover:bg-black/8 hover:text-#111827 dark:text-#94A3B8 dark:hover:bg-white/12 dark:hover:text-white"
                  :aria-label="`移除筛选：${chip.groupLabel} ${chip.valueLabel}`"
                  @click="chip.remove()"
                >
                  <icon-carbon-close class="text-11px" />
                </button>
              </span>
            </template>
          </div>

          <div class="flex items-center gap-12px">
            <span class="hidden text-11.5px text-#5A6577 xl:inline dark:text-#94A3B8">↑↓ 切换预览 · Esc 关闭</span>
            <button
              v-if="keyword.trim() || activeChips.length > 0"
              type="button"
              class="cursor-pointer border-0 bg-transparent px-4px py-2px text-12px text-primary font-500 transition-opacity hover:opacity-75"
              @click="handleResetAll"
            >
              重置全部
            </button>
          </div>
        </div>
      </header>

      <!-- 三栏一体 Split View（以 1px 细线分隔，零冗余嵌套外框） -->
      <div class="min-h-0 flex flex-1 overflow-hidden">
        <!-- 左栏：8 维自排除分面侧栏 -->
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

        <!-- 中栏：纯白高对比资产结果流 -->
        <main class="search-results-pane min-w-0 flex flex-1 flex-col overflow-hidden">
          <NSpin :show="loading" class="min-h-0 flex-1 overflow-hidden" content-class="h-full flex flex-col">
            <NScrollbar class="h-full" content-class="px-12px py-10px">
              <div role="listbox" aria-label="元数据检索结果列表">
                <div v-if="!loading && loadError" class="flex flex-col items-center justify-center py-84px text-center">
                  <NAlert type="error" title="元数据检索失败" class="max-w-440px text-left">
                    <div>{{ loadError }}</div>
                    <NButton size="tiny" type="primary" secondary class="mt-10px" @click="executeSearch(true)">
                      重新检索
                    </NButton>
                  </NAlert>
                </div>

                <div
                  v-else-if="!loading && rows.length === 0"
                  class="flex flex-col items-center justify-center py-96px text-center"
                >
                  <div
                    class="mb-14px h-48px w-48px flex items-center justify-center rd-14px bg-slate-100 text-#5A6577 dark:bg-white/8 dark:text-#94A3B8"
                  >
                    <icon-carbon-search class="text-22px" />
                  </div>
                  <div class="text-14.5px text-#111827 font-600 dark:text-#F3F4F6">未找到匹配的元数据资产</div>
                  <div class="mt-6px max-w-360px text-12.5px text-#5A6577 leading-relaxed dark:text-#94A3B8">
                    可尝试缩短关键词、切换「全部」范围，或移除部分左侧筛选条件扩大检索面。
                  </div>
                  <NButton
                    v-if="keyword.trim() || activeChips.length > 0"
                    size="small"
                    type="primary"
                    secondary
                    class="mt-16px"
                    @click="handleResetAll"
                  >
                    清空关键词与筛选条件
                  </NButton>
                </div>

                <div v-else class="flex flex-col gap-4px">
                  <SearchResultCard
                    v-for="item in rows"
                    :id="`search-row-${item.tableId}`"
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
            </NScrollbar>
          </NSpin>

          <!-- 底部简洁分页栏 -->
          <footer v-if="total > 0" class="search-footer flex shrink-0 items-center justify-between px-16px py-9px">
            <span class="text-12px text-#5A6577 tabular-nums dark:text-#94A3B8">
              显示第 {{ (pageNum - 1) * pageSize + 1 }}–{{ Math.min(pageNum * pageSize, total) }} 条，共 {{ total }} 条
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
          </footer>
        </main>

        <!-- 右栏：宽屏常驻 macOS 风格检查器 -->
        <SearchPreviewPanel
          v-if="showInlineInspector"
          :item="selectedItem"
          :tokens="keywordTokens"
          :preferred-tab="previewPreferredTab"
          @close="handleClosePreview"
          @open-explorer="handleOpenExplorer"
          @open-lineage-node="handleOpenLineageNode"
        />
      </div>

      <!-- 窄屏自适应检查器抽屉（保持内容列舒适可读宽度） -->
      <NDrawer v-model:show="showDrawerInspector" :width="420" placement="right">
        <SearchPreviewPanel
          v-if="selectedItem"
          :item="selectedItem"
          :tokens="keywordTokens"
          :preferred-tab="previewPreferredTab"
          in-drawer
          @close="handleClosePreview"
          @open-explorer="handleOpenExplorer"
          @open-lineage-node="handleOpenLineageNode"
        />
      </NDrawer>
    </section>
  </div>
</template>

<style scoped>
.search-shell {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.dark .search-shell {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.search-toolbar {
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(20px) saturate(1.35);
  -webkit-backdrop-filter: blur(20px) saturate(1.35);
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .search-toolbar {
  background: rgba(28, 28, 30, 0.86);
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

@media (prefers-reduced-transparency: reduce) {
  .search-toolbar {
    background: #ffffff;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .dark .search-toolbar {
    background: #1c1c1e;
  }
}

.search-field-wrap {
  background-color: #f1f5f9;
  border: 1px solid transparent;
}

.dark .search-field-wrap {
  background-color: rgba(255, 255, 255, 0.07);
}

.search-field-wrap.is-focused {
  background-color: #ffffff;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.14);
}

.dark .search-field-wrap.is-focused {
  background-color: #242428;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.24);
}

.search-bare-input :deep(.n-input-wrapper) {
  padding-left: 0;
  padding-right: 0;
}

.search-bare-input :deep(.n-input__input-el) {
  height: 34px;
  font-size: 13.5px;
}

.search-segmented {
  background-color: #eef2f6;
}

.dark .search-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.search-seg-btn {
  background: transparent;
  color: #475569;
}

.dark .search-seg-btn {
  color: #b0bac9;
}

.search-seg-btn:hover:not(.is-selected) {
  color: #111827;
}

.dark .search-seg-btn:hover:not(.is-selected) {
  color: #f3f4f6;
}

.search-seg-btn.is-selected {
  background-color: #ffffff;
  color: #111827;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.dark .search-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.search-icon-btn {
  background-color: transparent;
  color: #475569;
}

.dark .search-icon-btn {
  color: #b0bac9;
}

.search-icon-btn:hover:not(:disabled) {
  background-color: rgba(15, 23, 42, 0.06);
  color: #111827;
}

.dark .search-icon-btn:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.09);
  color: #ffffff;
}

.search-icon-btn.is-active {
  background-color: rgb(var(--primary-color) / 0.11);
  color: rgb(var(--primary-color));
}

.search-icon-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.search-token {
  background-color: #eef2f6;
  border: 1px solid rgba(15, 23, 42, 0.07);
}

.dark .search-token {
  background-color: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.1);
}

.search-results-pane {
  background-color: #ffffff;
}

.dark .search-results-pane {
  background-color: #1c1c1e;
}

.search-footer {
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #fafbfd;
}

.dark .search-footer {
  border-top-color: rgba(255, 255, 255, 0.09);
  background-color: #18181b;
}

.search-icon-btn:focus-visible,
.search-seg-btn:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: 1px;
}

@media (prefers-reduced-motion: reduce) {
  .search-field-wrap,
  .search-seg-btn,
  .search-icon-btn {
    transition: none !important;
  }
}
</style>
