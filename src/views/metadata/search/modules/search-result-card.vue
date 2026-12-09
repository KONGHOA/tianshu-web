<script setup lang="ts">
import { computed } from 'vue';
import OrgCategoryBadge from '@/components/custom/org-category-badge.vue';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';
import { formatBytes, formatCount } from '../../explorer/utils';
import { MATCH_AREA_LABELS, OBJECT_TYPE_LABELS, buildTablePathSegments, splitHighlightSegments } from '../utils';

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

const primaryMatchBadges = computed(() => {
  const areas = props.item.matchAreas || [];
  return areas.slice(0, 2).map(a => MATCH_AREA_LABELS[a] || a);
});
</script>

<template>
  <article
    class="group cursor-pointer rd-8px border px-14px py-11px transition-all"
    :class="
      selected
        ? 'border-primary/70 bg-primary/4 shadow-sm ring-1 ring-primary/20 dark:bg-primary/10'
        : 'border-slate-200/80 bg-white hover:border-primary/40 hover:shadow-xs dark:border-white/10 dark:bg-#18181c dark:hover:border-primary/40'
    "
    @click="emit('select', item)"
  >
    <!-- 行 1：引擎图标 + 简洁路径面包屑（自动隐去虚拟 default）+ 数据组织分类 + 安全级别 -->
    <div class="flex flex-wrap items-center justify-between gap-x-8px gap-y-4px">
      <div class="min-w-0 flex flex-1 items-center gap-6px">
        <DatasourceTypeIcon :type="item.dsType || 'postgresql'" :size="16" class="shrink-0" />
        <div class="min-w-0 flex items-center gap-4px truncate text-11.5px text-slate-500 dark:text-slate-400">
          <template v-for="(seg, idx) in pathSegments" :key="`${seg}-${idx}`">
            <span v-if="idx > 0" class="select-none text-slate-300 dark:text-slate-600">/</span>
            <span class="truncate" :class="idx === 0 ? 'font-500 text-slate-600 dark:text-slate-300' : 'font-mono'">
              {{ seg }}
            </span>
          </template>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-5px">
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
          class="inline-flex items-center gap-4px rd-4px border px-6px py-1px text-11px font-500 leading-tight"
          :style="{
            borderColor: `${item.securityLevelColor || '#64748b'}44`,
            backgroundColor: `${item.securityLevelColor || '#64748b'}14`,
            color: item.securityLevelColor || '#475569'
          }"
        >
          {{ item.securityLevelCode || item.securityLevelName }}
        </span>
        <NTag
          v-else
          size="tiny"
          :bordered="false"
          class="!bg-slate-100 !text-slate-500 dark:!bg-white/8 dark:!text-slate-400"
        >
          未定级
        </NTag>
        <NTag
          v-if="item.objectType && item.objectType !== 'TABLE'"
          size="tiny"
          :bordered="false"
          :type="item.objectType === 'MATERIALIZED_VIEW' ? 'warning' : 'info'"
        >
          {{ OBJECT_TYPE_LABELS[item.objectType] || item.objectType }}
        </NTag>
      </div>
    </div>

    <!-- 行 2：物理表名 + 中文展示名 + 右侧跳转「进入元数据浏览」 -->
    <div class="mt-6px flex items-baseline justify-between gap-10px">
      <div class="min-w-0 flex flex-1 flex-wrap items-baseline gap-x-8px gap-y-2px">
        <span class="truncate text-14.5px text-slate-900 font-700 font-mono dark:text-slate-50" :title="item.tableName">
          <template v-for="(seg, idx) in tableNameSegments" :key="idx">
            <mark
              v-if="seg.hit"
              class="rd-2px bg-amber-200/80 px-1px text-slate-900 dark:bg-amber-500/35 dark:text-amber-100"
            >
              {{ seg.text }}
            </mark>
            <template v-else>{{ seg.text }}</template>
          </template>
        </span>

        <span
          v-if="item.displayName"
          class="truncate text-12.5px text-slate-600 font-500 dark:text-slate-300"
          :title="item.displayName"
        >
          <template v-for="(seg, idx) in displayNameSegments" :key="idx">
            <mark
              v-if="seg.hit"
              class="rd-2px bg-amber-200/80 px-1px text-slate-900 dark:bg-amber-500/35 dark:text-amber-100"
            >
              {{ seg.text }}
            </mark>
            <template v-else>{{ seg.text }}</template>
          </template>
        </span>

        <span
          v-for="badge in primaryMatchBadges"
          :key="badge"
          class="rd-3px bg-primary/8 px-5px py-1px text-10.5px text-primary/90 font-500"
        >
          {{ badge }}
        </span>
      </div>

      <NButton
        text
        size="tiny"
        type="primary"
        class="shrink-0 opacity-85 transition-opacity group-hover:opacity-100"
        @click.stop="emit('openExplorer', item, 'overview')"
      >
        <span class="flex items-center gap-3px text-12px">
          <span>进入元数据浏览</span>
          <icon-carbon-arrow-up-right class="text-12px" />
        </span>
      </NButton>
    </div>

    <!-- 行 3：业务/源库注释摘要 -->
    <div
      class="mt-4px truncate text-12px leading-relaxed"
      :class="summaryText ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 italic'"
      :title="summaryText"
    >
      <template v-if="summaryText">
        <template v-for="(seg, idx) in summarySegments" :key="idx">
          <mark
            v-if="seg.hit"
            class="rd-2px bg-amber-200/80 px-1px text-slate-900 dark:bg-amber-500/35 dark:text-amber-100"
          >
            {{ seg.text }}
          </mark>
          <template v-else>{{ seg.text }}</template>
        </template>
      </template>
      <template v-else>暂无业务或源库注释</template>
    </div>

    <!-- 行 4：字段命中摘要条（仅当关键词命中列时展示，点击直达右侧字段页签） -->
    <div
      v-if="item.matchedColumns && item.matchedColumns.length > 0"
      class="mt-7px flex flex-wrap items-center gap-5px rd-6px bg-amber-50/75 px-8px py-5px dark:bg-amber-500/10"
      @click.stop="emit('selectColumns', item)"
    >
      <span class="inline-flex items-center gap-3px text-11px text-amber-700 font-600 dark:text-amber-300">
        <icon-carbon-column class="text-12px" />
        <span>命中字段</span>
      </span>
      <NTooltip v-for="col in item.matchedColumns" :key="String(col.columnId)" trigger="hover">
        <template #trigger>
          <span
            class="inline-flex max-w-190px cursor-pointer items-center gap-4px rd-4px border border-amber-200/80 bg-white px-6px py-1px text-11px text-slate-700 font-mono transition-colors hover:border-amber-400 dark:border-amber-400/25 dark:bg-#1f1f24 dark:text-slate-200"
          >
            <span v-if="col.isPk === '1'" class="text-10px text-amber-500 font-700">PK</span>
            <span class="truncate">
              <template v-for="(seg, sIdx) in splitHighlightSegments(col.columnName, tokens)" :key="sIdx">
                <mark
                  v-if="seg.hit"
                  class="rd-2px bg-amber-200/90 px-1px text-slate-900 dark:bg-amber-500/40 dark:text-amber-100"
                >
                  {{ seg.text }}
                </mark>
                <template v-else>{{ seg.text }}</template>
              </template>
            </span>
            <span v-if="col.comment" class="max-w-72px truncate text-10px text-slate-400 font-sans">
              {{ col.comment }}
            </span>
          </span>
        </template>
        <div class="text-12px">
          <div class="font-600 font-mono">{{ col.columnName }} ({{ col.dataType || '-' }})</div>
          <div v-if="col.comment" class="mt-2px opacity-85">{{ col.comment }}</div>
          <div class="mt-2px text-11px opacity-70">点击在右侧预览全部字段</div>
        </div>
      </NTooltip>
    </div>

    <!-- 行 5：轻量指标 + 治理状态徽章 + 标签 -->
    <div class="mt-8px flex flex-wrap items-center justify-between gap-x-10px gap-y-4px text-11.5px text-slate-400">
      <div class="flex flex-wrap items-center gap-x-10px gap-y-2px tabular-nums">
        <span>{{ item.columnCount ?? 0 }} 列</span>
        <span>{{ formatCount(item.rowCount) }} 行</span>
        <span v-if="item.storageBytes && item.storageBytes > 0">{{ formatBytes(item.storageBytes) }}</span>
        <span v-if="item.dataCategoryName" class="text-slate-500 dark:text-slate-400">
          分类：{{ item.dataCategoryName }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-5px">
        <span
          v-if="item.cataloged"
          class="inline-flex items-center gap-3px rd-4px bg-emerald-500/10 px-6px py-1px text-10.5px text-emerald-600 font-500 dark:text-emerald-400"
        >
          已编目
        </span>
        <span
          v-if="item.profiled"
          class="inline-flex items-center gap-3px rd-4px bg-sky-500/10 px-6px py-1px text-10.5px text-sky-600 font-500 dark:text-sky-400"
        >
          已探查
        </span>
        <span
          v-if="item.hasLineage"
          class="inline-flex items-center gap-3px rd-4px bg-violet-500/10 px-6px py-1px text-10.5px text-violet-600 font-500 dark:text-violet-400"
        >
          有血缘
        </span>
        <span
          v-for="tag in (item.tags || []).slice(0, 3)"
          :key="String(tag.tagId)"
          class="rd-4px bg-slate-100 px-5px py-1px text-10.5px text-slate-600 dark:bg-white/8 dark:text-slate-300"
        >
          #{{ tag.tagName }}
        </span>
      </div>
    </div>
  </article>
</template>
