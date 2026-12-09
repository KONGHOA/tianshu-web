<script setup lang="ts">
import { computed } from 'vue';
import OrgCategoryBadge from '@/components/custom/org-category-badge.vue';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';
import { formatBytes, formatCount } from '../../explorer/utils';
import { OBJECT_TYPE_LABELS, buildTablePathSegments, splitHighlightSegments } from '../utils';

defineOptions({ name: 'SearchResultCard' });

interface Props {
  item: Api.Metadata.GlobalSearchItem;
  tokens: string[];
  selected?: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'select', item: Api.Metadata.GlobalSearchItem): void;
  (e: 'selectColumns', item: Api.Metadata.GlobalSearchItem): void;
  (e: 'openExplorer', item: Api.Metadata.GlobalSearchItem, tab?: string): void;
}>();

const pathSegments = computed(() => buildTablePathSegments(props.item));
const tableNameSegments = computed(() => splitHighlightSegments(props.item.tableName, props.tokens));
const displayNameSegments = computed(() => splitHighlightSegments(props.item.displayName, props.tokens));
const summaryText = computed(() => props.item.effectiveComment || props.item.businessMeaning || '');
const summarySegments = computed(() => splitHighlightSegments(summaryText.value, props.tokens));

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    emit('openExplorer', props.item, 'overview');
  } else if (e.key === ' ') {
    e.preventDefault();
    emit('select', props.item);
  }
}
</script>

<template>
  <article
    role="option"
    tabindex="0"
    :aria-selected="Boolean(selected)"
    class="result-row group relative cursor-pointer rd-10px px-16px py-13px transition-colors"
    :class="{ 'is-selected': selected }"
    @click="emit('select', item)"
    @keydown="onKeydown"
  >
    <!-- 选中态左侧 3px 主题指示条（不依赖颜色叠加繁杂外框） -->
    <span v-if="selected" class="result-accent-bar" aria-hidden="true" />

    <!-- 行 1：资产路径面包屑（自动隐去虚拟 default）+ 精简语义徽标（组织分类 + 安全级别） -->
    <div class="flex flex-wrap items-center justify-between gap-x-10px gap-y-4px">
      <div class="min-w-0 flex flex-1 items-center gap-7px">
        <DatasourceTypeIcon :type="item.dsType || 'postgresql'" :size="16" class="shrink-0" />
        <div class="min-w-0 flex items-center gap-4px truncate text-12px text-#5A6577 dark:text-#94A3B8">
          <template v-for="(seg, idx) in pathSegments" :key="`${seg}-${idx}`">
            <span v-if="idx > 0" class="select-none opacity-55">/</span>
            <span class="truncate" :class="idx === 0 ? 'font-500 text-#475569 dark:text-#B0BAC9' : 'font-mono'">
              {{ seg }}
            </span>
          </template>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-6px">
        <OrgCategoryBadge
          v-if="item.orgCategoryId || item.orgCategoryCode"
          size="xs"
          :category-id="item.orgCategoryId"
          :code="item.orgCategoryCode"
          :name="item.orgCategoryName"
          :color-token="item.orgCategoryColorToken"
        />
        <span
          v-if="item.securityLevelName"
          class="inline-flex items-center rd-5px border px-6px py-1px text-11.5px font-500 leading-tight"
          :style="{
            borderColor: `${item.securityLevelColor || '#475569'}40`,
            backgroundColor: `${item.securityLevelColor || '#475569'}12`,
            color: item.securityLevelColor || '#334155'
          }"
        >
          {{ item.securityLevelCode || item.securityLevelName }}
        </span>
        <span
          v-else
          class="inline-flex items-center rd-5px bg-slate-100 px-6px py-1px text-11.5px text-#5A6577 font-500 dark:bg-white/8 dark:text-#94A3B8"
        >
          未定级
        </span>
        <span
          v-if="item.objectType && item.objectType !== 'TABLE'"
          class="inline-flex items-center rd-5px bg-sky-500/10 px-6px py-1px text-11.5px text-sky-700 font-500 dark:text-sky-300"
        >
          {{ OBJECT_TYPE_LABELS[item.objectType] || item.objectType }}
        </span>
      </div>
    </div>

    <!-- 行 2：物理表名（等宽字重）+ 中文展示名 + 悬停/选中显露「浏览 ↗」 -->
    <div class="mt-6px flex items-baseline justify-between gap-12px">
      <div class="min-w-0 flex flex-1 flex-wrap items-baseline gap-x-8px gap-y-2px">
        <span
          class="truncate text-14.5px text-#111827 font-600 font-mono tracking--0.01em dark:text-#F3F4F6"
          :title="item.tableName"
        >
          <template v-for="(seg, idx) in tableNameSegments" :key="idx">
            <mark v-if="seg.hit" class="search-mark">{{ seg.text }}</mark>
            <template v-else>{{ seg.text }}</template>
          </template>
        </span>

        <span
          v-if="item.displayName"
          class="truncate text-13px text-#475569 font-500 dark:text-#B0BAC9"
          :title="item.displayName"
        >
          <template v-for="(seg, idx) in displayNameSegments" :key="idx">
            <mark v-if="seg.hit" class="search-mark">{{ seg.text }}</mark>
            <template v-else>{{ seg.text }}</template>
          </template>
        </span>
      </div>

      <button
        type="button"
        class="result-open-btn inline-flex shrink-0 cursor-pointer items-center gap-3px rd-6px border-0 bg-transparent px-7px py-3px text-12px text-primary font-500 transition-opacity"
        :class="selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'"
        @click.stop="emit('openExplorer', item, 'overview')"
      >
        <span>进入浏览</span>
        <icon-carbon-arrow-up-right class="text-13px" />
      </button>
    </div>

    <!-- 行 3：表注释/业务含义摘要 -->
    <p
      class="m-0 mt-4px truncate text-12.5px leading-relaxed"
      :class="summaryText ? 'text-#475569 dark:text-#B0BAC9' : 'text-#5A6577/85 dark:text-#94A3B8/85'"
      :title="summaryText"
    >
      <template v-if="summaryText">
        <template v-for="(seg, idx) in summarySegments" :key="idx">
          <mark v-if="seg.hit" class="search-mark">{{ seg.text }}</mark>
          <template v-else>{{ seg.text }}</template>
        </template>
      </template>
      <template v-else>暂无业务注释</template>
    </p>

    <!-- 行 4（Signature 记忆点）：命中字段带，仅在字段命中时显现，点击直达右侧字段页签 -->
    <div
      v-if="item.matchedColumns && item.matchedColumns.length > 0"
      class="matched-col-ribbon mt-9px flex flex-wrap items-center gap-6px rd-7px px-10px py-6px"
      @click.stop="emit('selectColumns', item)"
    >
      <span class="inline-flex items-center gap-4px text-11.5px text-amber-800 font-600 dark:text-amber-300">
        <icon-carbon-column class="text-13px" />
        <span>命中字段</span>
      </span>
      <NTooltip v-for="col in item.matchedColumns" :key="String(col.columnId)" trigger="hover">
        <template #trigger>
          <button
            type="button"
            class="matched-col-chip inline-flex max-w-210px cursor-pointer items-center gap-5px rd-5px px-7px py-2px text-11.5px font-mono transition-colors"
            @click.stop="emit('selectColumns', item)"
          >
            <span v-if="col.isPk === '1'" class="text-10.5px text-amber-700 font-700 dark:text-amber-300">PK</span>
            <span class="truncate">
              <template v-for="(seg, sIdx) in splitHighlightSegments(col.columnName, tokens)" :key="sIdx">
                <mark v-if="seg.hit" class="search-mark">{{ seg.text }}</mark>
                <template v-else>{{ seg.text }}</template>
              </template>
            </span>
            <span v-if="col.comment" class="max-w-76px truncate text-11px text-#5A6577 font-sans dark:text-#94A3B8">
              {{ col.comment }}
            </span>
          </button>
        </template>
        <div class="text-12px">
          <div class="font-600 font-mono">{{ col.columnName }} ({{ col.dataType || '-' }})</div>
          <div v-if="col.comment" class="mt-2px opacity-90">{{ col.comment }}</div>
          <div class="mt-3px text-11px opacity-75">点击在右侧检查器定位全部字段</div>
        </div>
      </NTooltip>
    </div>

    <!-- 行 5：安静高对比元数据指标与治理信号（去冗余彩色胶囊噪音） -->
    <div
      class="mt-9px flex flex-wrap items-center justify-between gap-x-12px gap-y-4px text-12px text-#5A6577 dark:text-#94A3B8"
    >
      <div class="flex flex-wrap items-center gap-x-8px gap-y-2px tabular-nums">
        <span>{{ item.columnCount ?? 0 }} 列</span>
        <span aria-hidden="true" class="opacity-45">·</span>
        <span>{{ formatCount(item.rowCount) }} 行</span>
        <template v-if="item.storageBytes && item.storageBytes > 0">
          <span aria-hidden="true" class="opacity-45">·</span>
          <span>{{ formatBytes(item.storageBytes) }}</span>
        </template>
        <template v-if="item.dataCategoryName">
          <span aria-hidden="true" class="opacity-45">·</span>
          <span class="truncate">{{ item.dataCategoryName }}</span>
        </template>
      </div>

      <div class="flex flex-wrap items-center gap-x-10px gap-y-2px text-11.5px">
        <span
          v-if="item.cataloged"
          class="inline-flex items-center gap-4px text-emerald-700 font-500 dark:text-emerald-400"
        >
          <span class="h-5px w-5px rd-full bg-current" aria-hidden="true" />
          <span>已编目</span>
        </span>
        <span v-if="item.profiled" class="inline-flex items-center gap-4px text-sky-700 font-500 dark:text-sky-400">
          <span class="h-5px w-5px rd-full bg-current" aria-hidden="true" />
          <span>已探查</span>
        </span>
        <span
          v-if="item.hasLineage"
          class="inline-flex items-center gap-4px text-violet-700 font-500 dark:text-violet-400"
        >
          <span class="h-5px w-5px rd-full bg-current" aria-hidden="true" />
          <span>有血缘</span>
        </span>
        <span
          v-for="tag in (item.tags || []).slice(0, 2)"
          :key="String(tag.tagId)"
          class="text-#5A6577 dark:text-#94A3B8"
        >
          #{{ tag.tagName }}
        </span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.result-row {
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  background-color: transparent;
}

.dark .result-row {
  border-bottom-color: rgba(255, 255, 255, 0.07);
}

.result-row:hover {
  background-color: #f6f8fb;
}

.dark .result-row:hover {
  background-color: rgba(255, 255, 255, 0.045);
}

.result-row.is-selected {
  background-color: rgb(var(--primary-color) / 0.065);
  border-bottom-color: transparent;
}

.dark .result-row.is-selected {
  background-color: rgb(var(--primary-color) / 0.14);
}

.result-row:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: -2px;
}

.result-accent-bar {
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background-color: rgb(var(--primary-color));
}

.result-open-btn:hover {
  background-color: rgb(var(--primary-color) / 0.1);
}

.search-mark {
  background-color: #fef08a;
  color: #111827;
  border-radius: 3px;
  padding: 0 2px;
}

.dark .search-mark {
  background-color: rgba(250, 204, 21, 0.28);
  color: #fef9c3;
}

.matched-col-ribbon {
  background-color: #fffbeb;
  border-left: 2.5px solid #d97706;
}

.dark .matched-col-ribbon {
  background-color: rgba(245, 158, 11, 0.1);
  border-left-color: #f59e0b;
}

.matched-col-chip {
  background-color: #ffffff;
  border: 1px solid rgba(217, 119, 6, 0.24);
  color: #1f2937;
}

.dark .matched-col-chip {
  background-color: rgba(28, 28, 30, 0.85);
  border-color: rgba(245, 158, 11, 0.3);
  color: #f3f4f6;
}

.matched-col-chip:hover {
  border-color: #d97706;
}

@media (prefers-reduced-motion: reduce) {
  .result-row,
  .result-open-btn,
  .matched-col-chip {
    transition: none !important;
  }
}
</style>
