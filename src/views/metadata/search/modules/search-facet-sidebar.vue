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
  <aside
    class="h-full w-248px flex shrink-0 flex-col overflow-hidden rd-8px border border-slate-200/80 bg-white dark:border-white/10 dark:bg-#18181c"
  >
    <!-- 侧栏顶标题 -->
    <div
      class="flex shrink-0 items-center justify-between border-b border-slate-100 px-12px py-10px dark:border-white/8"
    >
      <div class="flex items-center gap-6px">
        <icon-carbon-filter class="text-14px text-primary" />
        <span class="text-13px text-slate-800 font-600 dark:text-slate-100">分面筛选</span>
        <NTag v-if="activeFilterCount > 0" size="tiny" :bordered="false" type="primary" round>
          {{ activeFilterCount }}
        </NTag>
      </div>
      <NButton v-if="activeFilterCount > 0" text size="tiny" type="primary" @click="emit('clearAll')">清空</NButton>
    </div>

    <!-- 独立滚动分面列表 -->
    <div class="flex-1 overflow-y-auto px-8px py-8px">
      <NSpin :show="Boolean(loading) && !facets">
        <div class="flex flex-col gap-6px">
          <!-- 1. 数据组织分类 -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('orgCategories')"
            >
              <span class="flex items-center gap-4px">
                <span>数据组织分类</span>
                <span v-if="orgCategoryIds.length" class="text-11px text-primary font-600">
                  ({{ orgCategoryIds.length }})
                </span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.orgCategories ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.orgCategories" class="mt-4px flex flex-col gap-2px">
              <button
                v-for="bucket in facets?.orgCategories || []"
                :key="bucket.value"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                :class="[
                  bucket.levelDepth === 2 ? 'pl-18px' : '',
                  orgCategoryIds.includes(bucket.value)
                    ? 'bg-primary/10 text-primary font-600'
                    : bucket.count === 0
                      ? 'bg-transparent text-slate-400 hover:bg-slate-50 dark:text-slate-500 dark:hover:bg-white/5'
                      : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                ]"
                @click="emit('toggleOrgCategory', bucket.value)"
              >
                <span class="min-w-0 flex items-center gap-6px">
                  <span class="h-7px w-7px shrink-0 rd-full" :style="{ backgroundColor: orgDotColor(bucket.color) }" />
                  <span class="truncate">{{ bucket.label }}</span>
                </span>
                <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>

          <!-- 2. 数据源引擎 -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('dsTypes')"
            >
              <span class="flex items-center gap-4px">
                <span>数据源引擎</span>
                <span v-if="dsTypes.length" class="text-11px text-primary font-600">({{ dsTypes.length }})</span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.dsTypes ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.dsTypes" class="mt-4px flex flex-col gap-2px">
              <div v-if="!(facets?.dsTypes || []).length" class="px-6px py-4px text-11px text-slate-400">
                暂无可筛引擎
              </div>
              <button
                v-for="bucket in facets?.dsTypes || []"
                :key="bucket.value"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                :class="
                  dsTypes.includes(bucket.value)
                    ? 'bg-primary/10 text-primary font-600'
                    : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                "
                @click="emit('toggleDsType', bucket.value)"
              >
                <span class="min-w-0 flex items-center gap-6px">
                  <DatasourceTypeIcon :type="bucket.value" :size="15" class="shrink-0" />
                  <span class="truncate">{{ bucket.label }}</span>
                </span>
                <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>

          <!-- 3. 数据源 -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('datasources')"
            >
              <span class="flex items-center gap-4px">
                <span>数据源</span>
                <span v-if="dsIds.length" class="text-11px text-primary font-600">({{ dsIds.length }})</span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.datasources ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.datasources" class="mt-4px flex flex-col gap-4px">
              <NInput
                v-if="(facets?.datasources || []).length > 6"
                v-model:value="dsSearchKeyword"
                size="tiny"
                clearable
                placeholder="快筛数据源..."
              />
              <div class="max-h-180px flex flex-col gap-2px overflow-y-auto">
                <div v-if="!filteredDatasources.length" class="px-6px py-4px text-11px text-slate-400">
                  暂无匹配数据源
                </div>
                <button
                  v-for="bucket in filteredDatasources"
                  :key="bucket.value"
                  type="button"
                  class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                  :class="
                    dsIds.includes(bucket.value)
                      ? 'bg-primary/10 text-primary font-600'
                      : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                  "
                  :title="bucket.label"
                  @click="emit('toggleDatasource', bucket.value)"
                >
                  <span class="min-w-0 flex items-center gap-6px">
                    <DatasourceTypeIcon :type="bucket.extra || 'postgresql'" :size="14" class="shrink-0" />
                    <span class="truncate">{{ bucket.label }}</span>
                  </span>
                  <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
                </button>
              </div>
            </div>
          </section>

          <!-- 4. 安全级别（含未定级空值筛查） -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('securityLevels')"
            >
              <span class="flex items-center gap-4px">
                <span>安全级别</span>
                <span
                  v-if="securityLevelIds.length + (ungradedOnly ? 1 : 0) > 0"
                  class="text-11px text-primary font-600"
                >
                  ({{ securityLevelIds.length + (ungradedOnly ? 1 : 0) }})
                </span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.securityLevels ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.securityLevels" class="mt-4px flex flex-col gap-2px">
              <button
                v-for="bucket in facets?.securityLevels || []"
                :key="bucket.value"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                :class="
                  isSecuritySelected(bucket.value)
                    ? 'bg-primary/10 text-primary font-600'
                    : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                "
                @click="emit('toggleSecurityLevel', bucket.value)"
              >
                <span class="min-w-0 flex items-center gap-6px">
                  <span class="h-7px w-7px shrink-0 rd-full" :style="{ backgroundColor: bucket.color || '#64748b' }" />
                  <span class="truncate">{{ bucket.label }}</span>
                </span>
                <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>

          <!-- 5. 治理状态（含待治理空值项） -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('governanceStatuses')"
            >
              <span class="flex items-center gap-4px">
                <span>治理完备度</span>
                <span v-if="governanceFilters.length" class="text-11px text-primary font-600">
                  ({{ governanceFilters.length }})
                </span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.governanceStatuses ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.governanceStatuses" class="mt-4px flex flex-col gap-2px">
              <button
                v-for="bucket in facets?.governanceStatuses || []"
                :key="bucket.value"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                :class="
                  governanceFilters.includes(bucket.value)
                    ? 'bg-primary/10 text-primary font-600'
                    : bucket.count === 0
                      ? 'bg-transparent text-slate-400 hover:bg-slate-50 dark:text-slate-500 dark:hover:bg-white/5'
                      : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                "
                @click="emit('toggleGovernance', bucket.value)"
              >
                <span class="truncate">{{ bucket.label }}</span>
                <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>

          <!-- 6. 对象类型 -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('objectTypes')"
            >
              <span class="flex items-center gap-4px">
                <span>对象类型</span>
                <span v-if="objectTypes.length" class="text-11px text-primary font-600">
                  ({{ objectTypes.length }})
                </span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.objectTypes || objectTypes.length > 0 ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.objectTypes || objectTypes.length > 0" class="mt-4px flex flex-col gap-2px">
              <button
                v-for="bucket in facets?.objectTypes || []"
                :key="bucket.value"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                :class="
                  objectTypes.includes(bucket.value)
                    ? 'bg-primary/10 text-primary font-600'
                    : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                "
                @click="emit('toggleObjectType', bucket.value)"
              >
                <span class="truncate">{{ bucket.label }}</span>
                <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>

          <!-- 7. 业务分类目录（含未分类空值筛查） -->
          <section class="border-b border-slate-100 pb-6px dark:border-white/6">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('dataCategories')"
            >
              <span class="flex items-center gap-4px">
                <span>业务分类目录</span>
                <span
                  v-if="dataCategoryIds.length + (uncategorizedOnly ? 1 : 0) > 0"
                  class="text-11px text-primary font-600"
                >
                  ({{ dataCategoryIds.length + (uncategorizedOnly ? 1 : 0) }})
                </span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.dataCategories || dataCategoryIds.length > 0 || uncategorizedOnly ? '' : '-rotate-90'"
              />
            </button>
            <div
              v-show="expanded.dataCategories || dataCategoryIds.length > 0 || uncategorizedOnly"
              class="mt-4px max-h-180px flex flex-col gap-2px overflow-y-auto"
            >
              <button
                v-for="bucket in facets?.dataCategories || []"
                :key="bucket.value"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-6px rd-5px border-0 px-6px py-4px text-left text-12px transition-colors"
                :class="
                  isDataCatSelected(bucket.value)
                    ? 'bg-primary/10 text-primary font-600'
                    : 'bg-transparent text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/6'
                "
                @click="emit('toggleDataCategory', bucket.value)"
              >
                <span class="truncate">{{ bucket.label }}</span>
                <span class="shrink-0 text-11px text-slate-400 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>

          <!-- 8. 治理标签 -->
          <section v-if="(facets?.tags || []).length > 0 || tagIds.length > 0" class="pb-4px">
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between rd-4px border-0 bg-transparent px-4px py-4px text-left text-12px text-slate-700 font-600 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/6"
              @click="toggleGroup('tags')"
            >
              <span class="flex items-center gap-4px">
                <span>治理标签</span>
                <span v-if="tagIds.length" class="text-11px text-primary font-600">({{ tagIds.length }})</span>
              </span>
              <icon-carbon-chevron-down
                class="text-13px text-slate-400 transition-transform"
                :class="expanded.tags || tagIds.length > 0 ? '' : '-rotate-90'"
              />
            </button>
            <div v-show="expanded.tags || tagIds.length > 0" class="mt-4px flex flex-wrap gap-4px px-4px">
              <button
                v-for="bucket in facets?.tags || []"
                :key="bucket.value"
                type="button"
                class="inline-flex cursor-pointer items-center gap-4px rd-999px border px-8px py-2px text-11px transition-colors"
                :class="
                  tagIds.includes(bucket.value)
                    ? 'border-primary bg-primary/10 text-primary font-600'
                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-primary/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                "
                @click="emit('toggleTag', bucket.value)"
              >
                <span>{{ bucket.label }}</span>
                <span class="text-10px opacity-70 tabular-nums">{{ bucket.count }}</span>
              </button>
            </div>
          </section>
        </div>
      </NSpin>
    </div>
  </aside>
</template>
