<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { getOrgCategoryColorStyle } from '@/hooks/business/org-category';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';

defineOptions({ name: 'SearchFacetSidebar' });

const UNGRADED_BUCKET = '__UNGRADED__';
const UNCATEGORIZED_BUCKET = '__UNCATEGORIZED__';

interface Props {
  facets: Api.Metadata.GlobalSearchFacets | null;
  loading?: boolean;
  orgCategoryIds: string[];
  dsTypes: string[];
  dsIds: string[];
  securityLevelIds: string[];
  ungradedOnly: boolean;
  dataCategoryIds: string[];
  uncategorizedOnly: boolean;
  objectTypes: string[];
  governanceFilters: string[];
  tagIds: string[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'toggleOrgCategory', val: string): void;
  (e: 'toggleDsType', val: string): void;
  (e: 'toggleDatasource', val: string): void;
  (e: 'toggleSecurityLevel', val: string): void;
  (e: 'toggleDataCategory', val: string): void;
  (e: 'toggleObjectType', val: string): void;
  (e: 'toggleGovernance', val: string): void;
  (e: 'toggleTag', val: string): void;
  (e: 'clearAll'): void;
}>();

const dsSearchKeyword = ref('');
const showAllDatasources = ref(false);
const showAllDataCategories = ref(false);

const DEFAULT_VISIBLE_LIMIT = 6;

const expanded = reactive<Record<string, boolean>>({
  orgCategories: true,
  dsTypes: true,
  datasources: true,
  securityLevels: true,
  governanceStatuses: true,
  objectTypes: false,
  dataCategories: false,
  tags: false
});

const activeFilterCount = computed(
  () =>
    props.orgCategoryIds.length +
    props.dsTypes.length +
    props.dsIds.length +
    props.securityLevelIds.length +
    (props.ungradedOnly ? 1 : 0) +
    props.dataCategoryIds.length +
    (props.uncategorizedOnly ? 1 : 0) +
    props.objectTypes.length +
    props.governanceFilters.length +
    props.tagIds.length
);

const filteredDatasources = computed(() => {
  const list = props.facets?.datasources || [];
  const kw = dsSearchKeyword.value.trim().toLowerCase();
  if (!kw) return list;
  return list.filter(b => b.label.toLowerCase().includes(kw));
});

const visibleDatasources = computed(() => {
  const list = filteredDatasources.value;
  if (showAllDatasources.value || dsSearchKeyword.value.trim() || list.length <= DEFAULT_VISIBLE_LIMIT) {
    return list;
  }
  const head = list.slice(0, DEFAULT_VISIBLE_LIMIT);
  const headValues = new Set(head.map(b => b.value));
  const extraSelected = list.filter(b => !headValues.has(b.value) && props.dsIds.includes(b.value));
  return [...head, ...extraSelected];
});

const hiddenDatasourceCount = computed(() =>
  Math.max(0, filteredDatasources.value.length - visibleDatasources.value.length)
);

const allDataCategories = computed(() => props.facets?.dataCategories || []);

const visibleDataCategories = computed(() => {
  const list = allDataCategories.value;
  if (showAllDataCategories.value || list.length <= DEFAULT_VISIBLE_LIMIT) {
    return list;
  }
  const head = list.slice(0, DEFAULT_VISIBLE_LIMIT);
  const headValues = new Set(head.map(b => b.value));
  const extraSelected = list.filter(b => !headValues.has(b.value) && isDataCatSelected(b.value));
  return [...head, ...extraSelected];
});

const hiddenDataCategoryCount = computed(() =>
  Math.max(0, allDataCategories.value.length - visibleDataCategories.value.length)
);

function toggleGroup(key: string) {
  expanded[key] = !expanded[key];
}

function isSecuritySelected(val: string) {
  if (val === UNGRADED_BUCKET) return props.ungradedOnly;
  return props.securityLevelIds.includes(val);
}

function isDataCatSelected(val: string) {
  if (val === UNCATEGORIZED_BUCKET) return props.uncategorizedOnly;
  return props.dataCategoryIds.includes(val);
}

function orgDotColor(token?: string | null) {
  return getOrgCategoryColorStyle(token || 'slate').dot;
}
</script>

<template>
  <aside aria-label="分面筛选侧栏" class="facet-sidebar h-full w-252px flex shrink-0 flex-col overflow-hidden">
    <!-- 侧栏顶部栏（所有操作置于顶部，遵循 macOS 侧栏规范） -->
    <div class="facet-sidebar-head flex shrink-0 items-center justify-between px-14px py-10px">
      <div class="flex items-center gap-6px">
        <span class="text-12px text-#475569 font-600 tracking-wide dark:text-#B0BAC9">筛选条件</span>
        <span
          v-if="activeFilterCount > 0"
          class="min-w-18px inline-flex items-center justify-center rd-999px bg-primary px-6px py-1px text-11px text-white font-600 tabular-nums"
        >
          {{ activeFilterCount }}
        </span>
      </div>
      <button
        v-if="activeFilterCount > 0"
        type="button"
        class="cursor-pointer border-0 bg-transparent px-4px py-2px text-12px text-primary font-500 transition-opacity hover:opacity-75"
        @click="emit('clearAll')"
      >
        清空
      </button>
    </div>

    <!-- 唯一单轴 macOS 悬浮细滚动条（杜绝同向嵌套滚动条） -->
    <div class="min-h-0 flex-1 overflow-hidden">
      <NScrollbar class="h-full" content-class="px-10px py-8px">
        <NSpin :show="Boolean(loading) && !facets">
          <div class="flex flex-col gap-8px">
            <!-- 1. 数据组织分类 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.orgCategories"
                @click="toggleGroup('orgCategories')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>数据组织分类</span>
                  <span v-if="orgCategoryIds.length" class="text-primary tabular-nums">
                    ({{ orgCategoryIds.length }})
                  </span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.orgCategories ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.orgCategories" class="mt-3px flex flex-col gap-2px">
                <button
                  v-for="bucket in facets?.orgCategories || []"
                  :key="bucket.value"
                  type="button"
                  class="facet-row"
                  :class="[
                    bucket.levelDepth === 2 ? '!pl-20px' : '',
                    orgCategoryIds.includes(bucket.value) ? 'is-selected' : '',
                    bucket.count === 0 && !orgCategoryIds.includes(bucket.value) ? 'is-zero' : ''
                  ]"
                  :aria-pressed="orgCategoryIds.includes(bucket.value)"
                  @click="emit('toggleOrgCategory', bucket.value)"
                >
                  <span class="min-w-0 flex items-center gap-7px">
                    <span
                      class="h-7px w-7px shrink-0 rd-full"
                      :style="{ backgroundColor: orgDotColor(bucket.color) }"
                    />
                    <span class="truncate">{{ bucket.label }}</span>
                  </span>
                  <span class="flex shrink-0 items-center gap-5px">
                    <icon-carbon-checkmark
                      v-if="orgCategoryIds.includes(bucket.value)"
                      class="text-13px text-primary"
                    />
                    <span class="facet-count">{{ bucket.count }}</span>
                  </span>
                </button>
              </div>
            </section>

            <!-- 2. 数据源引擎 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.dsTypes"
                @click="toggleGroup('dsTypes')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>数据源引擎</span>
                  <span v-if="dsTypes.length" class="text-primary tabular-nums">({{ dsTypes.length }})</span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.dsTypes ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.dsTypes" class="mt-3px flex flex-col gap-2px">
                <div
                  v-if="!(facets?.dsTypes || []).length"
                  class="px-8px py-4px text-12px text-#5A6577 dark:text-#94A3B8"
                >
                  暂无可筛引擎
                </div>
                <button
                  v-for="bucket in facets?.dsTypes || []"
                  :key="bucket.value"
                  type="button"
                  class="facet-row"
                  :class="{ 'is-selected': dsTypes.includes(bucket.value) }"
                  :aria-pressed="dsTypes.includes(bucket.value)"
                  @click="emit('toggleDsType', bucket.value)"
                >
                  <span class="min-w-0 flex items-center gap-7px">
                    <DatasourceTypeIcon :type="bucket.value" :size="15" class="shrink-0" />
                    <span class="truncate">{{ bucket.label }}</span>
                  </span>
                  <span class="flex shrink-0 items-center gap-5px">
                    <icon-carbon-checkmark v-if="dsTypes.includes(bucket.value)" class="text-13px text-primary" />
                    <span class="facet-count">{{ bucket.count }}</span>
                  </span>
                </button>
              </div>
            </section>

            <!-- 3. 数据源 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.datasources"
                @click="toggleGroup('datasources')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>数据源</span>
                  <span v-if="dsIds.length" class="text-primary tabular-nums">({{ dsIds.length }})</span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.datasources ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.datasources" class="mt-4px flex flex-col gap-5px">
                <NInput
                  v-if="(facets?.datasources || []).length > 6"
                  v-model:value="dsSearchKeyword"
                  size="tiny"
                  clearable
                  placeholder="筛选数据源名称..."
                />
                <div class="flex flex-col gap-2px">
                  <div
                    v-if="!filteredDatasources.length"
                    class="px-8px py-4px text-12px text-#5A6577 dark:text-#94A3B8"
                  >
                    暂无匹配数据源
                  </div>
                  <button
                    v-for="bucket in visibleDatasources"
                    :key="bucket.value"
                    type="button"
                    class="facet-row"
                    :class="{ 'is-selected': dsIds.includes(bucket.value) }"
                    :aria-pressed="dsIds.includes(bucket.value)"
                    :title="bucket.label"
                    @click="emit('toggleDatasource', bucket.value)"
                  >
                    <span class="min-w-0 flex items-center gap-7px">
                      <DatasourceTypeIcon :type="bucket.extra || 'postgresql'" :size="14" class="shrink-0" />
                      <span class="truncate">{{ bucket.label }}</span>
                    </span>
                    <span class="flex shrink-0 items-center gap-5px">
                      <icon-carbon-checkmark v-if="dsIds.includes(bucket.value)" class="text-13px text-primary" />
                      <span class="facet-count">{{ bucket.count }}</span>
                    </span>
                  </button>
                  <button
                    v-if="
                      hiddenDatasourceCount > 0 ||
                      (showAllDatasources &&
                        filteredDatasources.length > DEFAULT_VISIBLE_LIMIT &&
                        !dsSearchKeyword.trim())
                    "
                    type="button"
                    class="facet-more-btn"
                    @click="showAllDatasources = !showAllDatasources"
                  >
                    {{ hiddenDatasourceCount > 0 ? `展开其余 ${hiddenDatasourceCount} 项` : '收起部分数据源' }}
                  </button>
                </div>
              </div>
            </section>

            <!-- 4. 安全级别 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.securityLevels"
                @click="toggleGroup('securityLevels')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>安全级别</span>
                  <span v-if="securityLevelIds.length + (ungradedOnly ? 1 : 0) > 0" class="text-primary tabular-nums">
                    ({{ securityLevelIds.length + (ungradedOnly ? 1 : 0) }})
                  </span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.securityLevels ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.securityLevels" class="mt-3px flex flex-col gap-2px">
                <button
                  v-for="bucket in facets?.securityLevels || []"
                  :key="bucket.value"
                  type="button"
                  class="facet-row"
                  :class="{ 'is-selected': isSecuritySelected(bucket.value) }"
                  :aria-pressed="isSecuritySelected(bucket.value)"
                  @click="emit('toggleSecurityLevel', bucket.value)"
                >
                  <span class="min-w-0 flex items-center gap-7px">
                    <span
                      class="h-7px w-7px shrink-0 rd-full"
                      :style="{ backgroundColor: bucket.color || '#64748b' }"
                    />
                    <span class="truncate">{{ bucket.label }}</span>
                  </span>
                  <span class="flex shrink-0 items-center gap-5px">
                    <icon-carbon-checkmark v-if="isSecuritySelected(bucket.value)" class="text-13px text-primary" />
                    <span class="facet-count">{{ bucket.count }}</span>
                  </span>
                </button>
              </div>
            </section>

            <!-- 5. 治理完备度 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.governanceStatuses"
                @click="toggleGroup('governanceStatuses')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>治理完备度</span>
                  <span v-if="governanceFilters.length" class="text-primary tabular-nums">
                    ({{ governanceFilters.length }})
                  </span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.governanceStatuses ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.governanceStatuses" class="mt-3px flex flex-col gap-2px">
                <button
                  v-for="bucket in facets?.governanceStatuses || []"
                  :key="bucket.value"
                  type="button"
                  class="facet-row"
                  :class="[
                    governanceFilters.includes(bucket.value) ? 'is-selected' : '',
                    bucket.count === 0 && !governanceFilters.includes(bucket.value) ? 'is-zero' : ''
                  ]"
                  :aria-pressed="governanceFilters.includes(bucket.value)"
                  @click="emit('toggleGovernance', bucket.value)"
                >
                  <span class="truncate">{{ bucket.label }}</span>
                  <span class="flex shrink-0 items-center gap-5px">
                    <icon-carbon-checkmark
                      v-if="governanceFilters.includes(bucket.value)"
                      class="text-13px text-primary"
                    />
                    <span class="facet-count">{{ bucket.count }}</span>
                  </span>
                </button>
              </div>
            </section>

            <!-- 6. 对象类型 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.objectTypes || objectTypes.length > 0"
                @click="toggleGroup('objectTypes')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>对象类型</span>
                  <span v-if="objectTypes.length" class="text-primary tabular-nums">({{ objectTypes.length }})</span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.objectTypes || objectTypes.length > 0 ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.objectTypes || objectTypes.length > 0" class="mt-3px flex flex-col gap-2px">
                <button
                  v-for="bucket in facets?.objectTypes || []"
                  :key="bucket.value"
                  type="button"
                  class="facet-row"
                  :class="{ 'is-selected': objectTypes.includes(bucket.value) }"
                  :aria-pressed="objectTypes.includes(bucket.value)"
                  @click="emit('toggleObjectType', bucket.value)"
                >
                  <span class="truncate">{{ bucket.label }}</span>
                  <span class="flex shrink-0 items-center gap-5px">
                    <icon-carbon-checkmark v-if="objectTypes.includes(bucket.value)" class="text-13px text-primary" />
                    <span class="facet-count">{{ bucket.count }}</span>
                  </span>
                </button>
              </div>
            </section>

            <!-- 7. 业务分类目录 -->
            <section class="facet-group pb-8px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.dataCategories || dataCategoryIds.length > 0 || uncategorizedOnly"
                @click="toggleGroup('dataCategories')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>业务分类目录</span>
                  <span
                    v-if="dataCategoryIds.length + (uncategorizedOnly ? 1 : 0) > 0"
                    class="text-primary tabular-nums"
                  >
                    ({{ dataCategoryIds.length + (uncategorizedOnly ? 1 : 0) }})
                  </span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="
                    expanded.dataCategories || dataCategoryIds.length > 0 || uncategorizedOnly ? '' : '-rotate-90'
                  "
                />
              </button>
              <div
                v-show="expanded.dataCategories || dataCategoryIds.length > 0 || uncategorizedOnly"
                class="mt-3px flex flex-col gap-2px"
              >
                <button
                  v-for="bucket in visibleDataCategories"
                  :key="bucket.value"
                  type="button"
                  class="facet-row"
                  :class="{ 'is-selected': isDataCatSelected(bucket.value) }"
                  :aria-pressed="isDataCatSelected(bucket.value)"
                  @click="emit('toggleDataCategory', bucket.value)"
                >
                  <span class="truncate">{{ bucket.label }}</span>
                  <span class="flex shrink-0 items-center gap-5px">
                    <icon-carbon-checkmark v-if="isDataCatSelected(bucket.value)" class="text-13px text-primary" />
                    <span class="facet-count">{{ bucket.count }}</span>
                  </span>
                </button>
                <button
                  v-if="
                    hiddenDataCategoryCount > 0 ||
                    (showAllDataCategories && allDataCategories.length > DEFAULT_VISIBLE_LIMIT)
                  "
                  type="button"
                  class="facet-more-btn"
                  @click="showAllDataCategories = !showAllDataCategories"
                >
                  {{ hiddenDataCategoryCount > 0 ? `展开其余 ${hiddenDataCategoryCount} 项` : '收起部分分类' }}
                </button>
              </div>
            </section>

            <!-- 8. 治理标签 -->
            <section v-if="(facets?.tags || []).length > 0 || tagIds.length > 0" class="pb-4px">
              <button
                type="button"
                class="facet-group-btn flex w-full cursor-pointer items-center justify-between rd-6px border-0 bg-transparent px-6px py-5px text-left"
                :aria-expanded="expanded.tags || tagIds.length > 0"
                @click="toggleGroup('tags')"
              >
                <span class="flex items-center gap-5px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                  <span>治理标签</span>
                  <span v-if="tagIds.length" class="text-primary tabular-nums">({{ tagIds.length }})</span>
                </span>
                <icon-carbon-chevron-down
                  class="text-13px text-#5A6577 transition-transform dark:text-#94A3B8"
                  :class="expanded.tags || tagIds.length > 0 ? '' : '-rotate-90'"
                />
              </button>
              <div v-show="expanded.tags || tagIds.length > 0" class="mt-5px flex flex-wrap gap-5px px-4px">
                <button
                  v-for="bucket in facets?.tags || []"
                  :key="bucket.value"
                  type="button"
                  class="facet-tag-pill inline-flex cursor-pointer items-center gap-4px rd-999px px-9px py-3px text-11.5px transition-colors"
                  :class="{ 'is-selected': tagIds.includes(bucket.value) }"
                  :aria-pressed="tagIds.includes(bucket.value)"
                  @click="emit('toggleTag', bucket.value)"
                >
                  <span>#{{ bucket.label }}</span>
                  <span class="text-11px opacity-75 tabular-nums">{{ bucket.count }}</span>
                </button>
              </div>
            </section>
          </div>
        </NSpin>
      </NScrollbar>
    </div>
  </aside>
</template>

<style scoped>
.facet-sidebar {
  background-color: #f6f8fb;
  border-right: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .facet-sidebar {
  background-color: #161618;
  border-right-color: rgba(255, 255, 255, 0.09);
}

.facet-sidebar-head {
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
}

.dark .facet-sidebar-head {
  border-bottom-color: rgba(255, 255, 255, 0.07);
}

.facet-group {
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
}

.dark .facet-group {
  border-bottom-color: rgba(255, 255, 255, 0.06);
}

.facet-group-btn:hover {
  background-color: rgba(15, 23, 42, 0.04);
}

.dark .facet-group-btn:hover {
  background-color: rgba(255, 255, 255, 0.05);
}

.facet-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 29px;
  padding: 4px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #1f2937;
  font-size: 12.5px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;
}

.dark .facet-row {
  color: #e5e7eb;
}

.facet-row:hover {
  background-color: rgba(15, 23, 42, 0.05);
}

.dark .facet-row:hover {
  background-color: rgba(255, 255, 255, 0.07);
}

.facet-row.is-zero {
  color: #64748b;
}

.dark .facet-row.is-zero {
  color: #828d9e;
}

.facet-row.is-selected {
  background-color: rgb(var(--primary-color) / 0.11);
  color: rgb(var(--primary-color));
  font-weight: 600;
}

.dark .facet-row.is-selected {
  background-color: rgb(var(--primary-color) / 0.2);
}

.facet-count {
  font-size: 11.5px;
  color: #5a6577;
  font-variant-numeric: tabular-nums;
}

.dark .facet-count {
  color: #94a3b8;
}

.facet-row.is-selected .facet-count {
  color: rgb(var(--primary-color));
}

.facet-tag-pill {
  border: 1px solid rgba(15, 23, 42, 0.1);
  background-color: #ffffff;
  color: #334155;
}

.dark .facet-tag-pill {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.05);
  color: #d1d5db;
}

.facet-tag-pill.is-selected {
  border-color: rgb(var(--primary-color));
  background-color: rgb(var(--primary-color) / 0.12);
  color: rgb(var(--primary-color));
  font-weight: 600;
}

.facet-row:focus-visible,
.facet-group-btn:focus-visible,
.facet-tag-pill:focus-visible,
.facet-more-btn:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: -1px;
}

.facet-more-btn {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  margin-top: 2px;
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgb(var(--primary-color));
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.facet-more-btn:hover {
  background-color: rgb(var(--primary-color) / 0.08);
}

@media (prefers-reduced-motion: reduce) {
  .facet-row,
  .facet-tag-pill {
    transition: none !important;
  }
}
</style>
