<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { NTooltip, NVirtualList } from 'naive-ui';
import {
  DE_FACETS,
  DQ_FACETS,
  searchCodeSets,
  searchDataElements,
  searchQualifiers
} from './use-standard-catalog-search';
import type {
  CatalogSortBy,
  DeFacetKey,
  DqFacetKey,
  IndexedCodeSet,
  IndexedDe,
  IndexedDq
} from './use-standard-catalog-search';

defineOptions({ name: 'StdInlinePickerPopover' });

export type InlinePickerMode = 'DE' | 'DQ' | 'CODESET';

export interface AnchorRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
}

interface Props {
  show: boolean;
  mode: InlinePickerMode;
  anchorRect: AnchorRect | null;
  activeColumn: Api.Processing.ProcTaskColumn | null;
  activeRecommend: Api.Processing.AlignRecommendItem | null;
  deIndex: IndexedDe[];
  dqIndex: IndexedDq[];
  codeSetIndex: IndexedCodeSet[];
  codeSetById: Record<string, Api.GovernanceStandard.StdCodeSet>;
  recentDeIds: string[];
  recentDqIds: string[];
  isDark?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isDark: false
});

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'selectDe', deId: CommonType.IdType | null): void;
  (e: 'applyCandidate', candidate: Api.Processing.AlignCandidateItem, rankIndex: number): void;
  (e: 'toggleDq', dqId: CommonType.IdType): void;
  (e: 'clearDqs'): void;
  (e: 'selectCodeSet', codeSetId: CommonType.IdType | null): void;
  (e: 'requestNewDe'): void;
  (e: 'requestNewDq'): void;
}>();

const panelRef = ref<HTMLElement | null>(null);
const searchInputRef = ref<HTMLInputElement | null>(null);
const keyword = ref('');
const deFacet = ref<DeFacetKey>('ALL');
const dqFacet = ref<DqFacetKey>('ALL');
const sortBy = ref<CatalogSortBy>('FREQ');
const activeIdx = ref(0);

const PANEL_WIDTH = 524;
const PANEL_EST_HEIGHT = 480;

const floatingStyle = computed(() => {
  if (!props.anchorRect || typeof window === 'undefined') {
    return { top: '120px', left: '120px', width: `${PANEL_WIDTH}px` };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(PANEL_WIDTH, vw - 24);
  let left = props.anchorRect.left;
  if (left + width > vw - 12) {
    left = Math.max(12, vw - width - 12);
  }
  const spaceBelow = vh - props.anchorRect.bottom - 12;
  const placeAbove = spaceBelow < 360 && props.anchorRect.top > spaceBelow;
  const top = placeAbove
    ? Math.max(12, props.anchorRect.top - Math.min(PANEL_EST_HEIGHT, props.anchorRect.top - 12) - 6)
    : Math.min(vh - 320, props.anchorRect.bottom + 6);

  return {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`
  };
});

const selectedDeIdStr = computed(() => (props.activeColumn?.deId != null ? String(props.activeColumn.deId) : ''));
const selectedDqIdSet = computed(() => new Set((props.activeColumn?.dqIdsJson || []).map(String)));
const selectedCodeSetIdStr = computed(() =>
  props.activeColumn?.codeSetId != null ? String(props.activeColumn.codeSetId) : ''
);

const selectedDqItems = computed(() => {
  const ids = (props.activeColumn?.dqIdsJson || []).map(String);
  return ids.map(id => props.dqIndex.find(item => item.idStr === id)).filter((x): x is IndexedDq => Boolean(x));
});

const filteredDes = computed(() => searchDataElements(props.deIndex, keyword.value, deFacet.value, sortBy.value));
const filteredDqs = computed(() => searchQualifiers(props.dqIndex, keyword.value, dqFacet.value, sortBy.value));
const filteredCodeSets = computed(() => searchCodeSets(props.codeSetIndex, keyword.value, sortBy.value));

const currentListLength = computed(() => {
  if (props.mode === 'DE') return filteredDes.value.length;
  if (props.mode === 'DQ') return filteredDqs.value.length;
  return filteredCodeSets.value.length;
});

const topCandidates = computed(() => (props.activeRecommend?.candidates || []).slice(0, 3));

const recentDes = computed(() =>
  props.recentDeIds
    .map(id => props.deIndex.find(item => item.idStr === id))
    .filter((x): x is IndexedDe => Boolean(x))
    .slice(0, 5)
);

const recentDqs = computed(() =>
  props.recentDqIds
    .map(id => props.dqIndex.find(item => item.idStr === id))
    .filter((x): x is IndexedDq => Boolean(x))
    .slice(0, 6)
);

const recommendedDqs = computed(() => {
  const seen = new Set<string>();
  const list: IndexedDq[] = [];
  for (const cand of topCandidates.value) {
    for (const dqId of cand.dqIds || []) {
      const idStr = String(dqId);
      if (seen.has(idStr)) continue;
      const found = props.dqIndex.find(item => item.idStr === idStr);
      if (found) {
        seen.add(idStr);
        list.push(found);
      }
    }
  }
  return list;
});

const modeTitle = computed(() => {
  if (props.mode === 'DE') return '选择标准数据元';
  if (props.mode === 'DQ') return '选择限定词（最多 2 个）';
  return '选择标准代码集';
});

const searchPlaceholder = computed(() => {
  if (props.mode === 'DE') return '输入中文名、拼音首字母、DE编号、同义词或定义...';
  if (props.mode === 'DQ') return '输入限定词中文名、拼音、DQ编号或分类...';
  return '输入代码集名称、编码或说明...';
});

function close() {
  emit('update:show', false);
}

function handlePickDe(item: IndexedDe) {
  emit('selectDe', item.raw.deId);
  close();
}

function handlePickCandidate(cand: Api.Processing.AlignCandidateItem, idx: number) {
  emit('applyCandidate', cand, idx);
  close();
}

function handleToggleDq(item: IndexedDq) {
  emit('toggleDq', item.raw.dqId);
}

function handlePickCodeSet(item: IndexedCodeSet) {
  emit('selectCodeSet', item.raw.codeSetId);
  close();
}

function handleSearchKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (currentListLength.value > 0) {
      activeIdx.value = Math.min(currentListLength.value - 1, activeIdx.value + 1);
    }
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (currentListLength.value > 0) {
      activeIdx.value = Math.max(0, activeIdx.value - 1);
    }
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (props.mode === 'DE' && filteredDes.value[activeIdx.value]) {
      handlePickDe(filteredDes.value[activeIdx.value]);
    } else if (props.mode === 'DQ' && filteredDqs.value[activeIdx.value]) {
      handleToggleDq(filteredDqs.value[activeIdx.value]);
    } else if (props.mode === 'CODESET' && filteredCodeSets.value[activeIdx.value]) {
      handlePickCodeSet(filteredCodeSets.value[activeIdx.value]);
    }
  }
}

function handleOutsideMousedown(e: MouseEvent) {
  if (!props.show) return;
  const target = e.target as Node | null;
  if (!target) return;
  if (panelRef.value?.contains(target)) return;
  close();
}

watch(
  () => [props.show, props.mode, props.activeColumn?.sourceColName],
  ([show]) => {
    if (show) {
      keyword.value = '';
      deFacet.value = 'ALL';
      dqFacet.value = 'ALL';
      activeIdx.value = 0;
      nextTick(() => {
        searchInputRef.value?.focus();
      });
    }
  }
);

watch([keyword, deFacet, dqFacet, sortBy], () => {
  activeIdx.value = 0;
});

onMounted(() => {
  document.addEventListener('mousedown', handleOutsideMousedown, true);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleOutsideMousedown, true);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      ref="panelRef"
      class="proc-studio-scope proc-popover-surface fixed z-[2200] flex flex-col overflow-hidden"
      :class="{ 'is-dark': isDark }"
      :style="floatingStyle"
      role="dialog"
      :aria-label="modeTitle"
      @mousedown.stop
    >
      <!-- 顶部上下文栏（排序切换融入顶栏，让下方分类胶囊单行舒展） -->
      <div class="flex items-center justify-between gap-2 border-b border-[var(--proc-border)] px-3.5 py-2.5">
        <div class="min-w-0 flex items-center gap-1.5 text-xs">
          <span class="font-semibold proc-ink-1">{{ modeTitle }}</span>
          <span v-if="activeColumn" class="truncate font-mono text-[11px] proc-ink-3">
            · {{ activeColumn.sourceColName }}
            <template
              v-if="activeColumn.sourceColComment && activeColumn.sourceColComment !== activeColumn.sourceColName"
            >
              ({{ activeColumn.sourceColComment }})
            </template>
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <button
            type="button"
            class="proc-ghost-btn !h-6 !px-1.5 !text-[11px]"
            title="切换排序方式"
            @click="sortBy = sortBy === 'FREQ' ? 'CODE' : 'FREQ'"
          >
            {{ sortBy === 'FREQ' ? '常用优先' : '编号排序' }}
          </button>
          <button
            v-if="mode === 'DE' && selectedDeIdStr"
            type="button"
            class="proc-ghost-btn !h-6 !px-1.5 !text-[11px] !text-rose-700 dark:!text-rose-400"
            @click="
              emit('selectDe', null);
              close();
            "
          >
            清空
          </button>
          <button
            v-if="mode === 'DQ' && selectedDqItems.length"
            type="button"
            class="proc-ghost-btn !h-6 !px-1.5 !text-[11px] !text-rose-700 dark:!text-rose-400"
            @click="emit('clearDqs')"
          >
            清空
          </button>
          <button
            v-if="mode === 'CODESET' && selectedCodeSetIdStr"
            type="button"
            class="proc-ghost-btn !h-6 !px-1.5 !text-[11px] !text-rose-700 dark:!text-rose-400"
            @click="
              emit('selectCodeSet', null);
              close();
            "
          >
            清空
          </button>
          <button type="button" class="proc-ghost-btn is-icon !h-6 !w-6" aria-label="关闭选择器" @click="close">
            <icon-carbon-close class="text-14px" />
          </button>
        </div>
      </div>

      <!-- macOS 柔光搜索栏 + 单行分类胶囊 -->
      <div class="border-b border-[var(--proc-border)] px-3.5 py-2.5">
        <div class="proc-search-pill !h-8 w-full">
          <icon-carbon-search class="shrink-0 text-14px proc-ink-3" />
          <input
            ref="searchInputRef"
            v-model="keyword"
            type="text"
            class="min-w-0 flex-1 border-0 bg-transparent text-xs outline-none proc-ink-1 placeholder:text-[var(--proc-ink-3)]"
            :placeholder="searchPlaceholder"
            @keydown="handleSearchKeydown"
          />
          <button
            v-if="keyword"
            type="button"
            class="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent proc-ink-3 hover:proc-ink-1"
            aria-label="清除搜索词"
            @click="
              keyword = '';
              searchInputRef?.focus();
            "
          >
            <icon-carbon-close class="text-12px" />
          </button>
          <span class="shrink-0 font-mono text-[11px] proc-ink-3 proc-tabular">{{ currentListLength }} 项</span>
        </div>

        <!-- 已选限定词（仅 DQ 模式） -->
        <div v-if="mode === 'DQ'" class="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
          <span class="proc-ink-3">已选 ({{ selectedDqItems.length }}/2)：</span>
          <span
            v-for="(item, idx) in selectedDqItems"
            :key="item.idStr"
            class="proc-pill proc-pill-accent !py-0 !text-[11px]"
          >
            <span>{{ idx + 1 }}. {{ item.raw.cnName }}</span>
            <span v-if="item.raw.identifier" class="font-mono opacity-80">{{ item.raw.identifier }}</span>
            <button
              type="button"
              class="ml-0.5 inline-flex cursor-pointer items-center border-0 bg-transparent p-0 text-current opacity-80 hover:opacity-100"
              aria-label="移除限定词"
              @click="handleToggleDq(item)"
            >
              <icon-carbon-close class="text-11px" />
            </button>
          </span>
          <span v-if="!selectedDqItems.length" class="proc-ink-3">未挂载（直接点选下方限定词，按点击顺序拼接）</span>
        </div>

        <!-- 单行横向分类筛选胶囊（告别两行参差换行） -->
        <div v-if="mode === 'DE'" class="proc-no-scrollbar mt-2 flex flex-nowrap items-center gap-0.5 overflow-x-auto">
          <button
            v-for="f in DE_FACETS"
            :key="f.key"
            type="button"
            class="shrink-0 cursor-pointer rounded-full border-0 px-2 py-0.5 text-[11px] transition-colors"
            :class="
              deFacet === f.key
                ? 'bg-[var(--proc-accent-soft)] font-semibold text-[var(--proc-accent)]'
                : 'bg-transparent proc-ink-2 hover:bg-[var(--proc-bg-hover)] hover:proc-ink-1'
            "
            @click="deFacet = f.key"
          >
            {{ f.label }}
          </button>
        </div>
        <div
          v-else-if="mode === 'DQ'"
          class="proc-no-scrollbar mt-2 flex flex-nowrap items-center gap-0.5 overflow-x-auto"
        >
          <button
            v-for="f in DQ_FACETS"
            :key="f.key"
            type="button"
            class="shrink-0 cursor-pointer rounded-full border-0 px-2 py-0.5 text-[11px] transition-colors"
            :class="
              dqFacet === f.key
                ? 'bg-[var(--proc-accent-soft)] font-semibold text-[var(--proc-accent)]'
                : 'bg-transparent proc-ink-2 hover:bg-[var(--proc-bg-hover)] hover:proc-ink-1'
            "
            @click="dqFacet = f.key"
          >
            {{ f.label }}
          </button>
        </div>
        <div v-else class="mt-2 text-[11px] proc-ink-3">按代码集名称、编码或说明实时过滤</div>
      </div>

      <!-- 智能推荐与最近选用快捷区（未输入搜索词时置顶，减少大海捞针） -->
      <div
        v-if="!keyword.trim() && mode === 'DE' && (topCandidates.length || recentDes.length)"
        class="border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3.5 py-2"
      >
        <div v-if="topCandidates.length" class="mb-1.5">
          <div class="mb-1 text-[11px] font-medium proc-ink-3">为当前字段推荐</div>
          <div class="flex flex-col gap-1">
            <button
              v-for="(cand, idx) in topCandidates"
              :key="`${cand.deId}_${(cand.dqIds || []).join(',')}`"
              type="button"
              class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2.5 py-1.5 text-left text-xs transition-colors hover:border-[var(--proc-accent-border)] hover:bg-[var(--proc-accent-soft)]"
              @click="handlePickCandidate(cand, idx)"
            >
              <div class="min-w-0 flex items-center gap-1.5">
                <span class="font-mono text-[10.5px] proc-ink-3">{{ idx + 1 }}</span>
                <span
                  v-for="dqName in cand.dqNames || []"
                  :key="dqName"
                  class="proc-pill proc-pill-accent !px-1 !py-0 !text-[10.5px]"
                >
                  {{ dqName }}
                </span>
                <span class="truncate font-semibold proc-ink-1">{{ cand.deCnName }}</span>
                <span class="shrink-0 font-mono text-[10.5px] proc-ink-3">
                  {{ cand.itemIdent || cand.deIdentifier }}
                </span>
              </div>
              <span
                class="shrink-0 font-mono text-[11px] font-semibold text-emerald-700 proc-tabular dark:text-emerald-400"
              >
                {{ Math.round(cand.confidenceScore) }}%
              </span>
            </button>
          </div>
        </div>
        <div v-if="recentDes.length" class="flex flex-wrap items-center gap-1">
          <span class="text-[11px] proc-ink-3">最近选用：</span>
          <button
            v-for="it in recentDes"
            :key="it.idStr"
            type="button"
            class="cursor-pointer rounded-full border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2 py-0.5 text-[11px] proc-ink-2 transition-colors hover:border-[var(--proc-accent-border)] hover:proc-ink-1"
            @click="handlePickDe(it)"
          >
            {{ it.raw.cnName }}
          </button>
        </div>
      </div>

      <div
        v-if="!keyword.trim() && mode === 'DQ' && (recommendedDqs.length || recentDqs.length)"
        class="border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3.5 py-2"
      >
        <div v-if="recommendedDqs.length" class="mb-1 flex flex-wrap items-center gap-1">
          <span class="text-[11px] font-medium proc-ink-3">本字段推荐：</span>
          <button
            v-for="it in recommendedDqs"
            :key="it.idStr"
            type="button"
            class="cursor-pointer rounded-full border px-2 py-0.5 text-[11px] transition-colors"
            :class="
              selectedDqIdSet.has(it.idStr)
                ? 'border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] font-semibold text-[var(--proc-accent)]'
                : 'border-[var(--proc-border)] bg-[var(--proc-bg-surface)] proc-ink-1 hover:border-[var(--proc-accent-border)]'
            "
            @click="handleToggleDq(it)"
          >
            {{ it.raw.cnName }}
            <span v-if="it.raw.identifier" class="ml-0.5 font-mono text-[10px] opacity-75">
              {{ it.raw.identifier }}
            </span>
          </button>
        </div>
        <div v-if="recentDqs.length" class="flex flex-wrap items-center gap-1">
          <span class="text-[11px] proc-ink-3">常用/最近：</span>
          <button
            v-for="it in recentDqs"
            :key="it.idStr"
            type="button"
            class="cursor-pointer rounded-full border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2 py-0.5 text-[11px] proc-ink-2 transition-colors hover:border-[var(--proc-accent-border)] hover:proc-ink-1"
            @click="handleToggleDq(it)"
          >
            {{ it.raw.cnName }}
          </button>
        </div>
      </div>

      <!-- 虚拟滚动标准列表（1,500+ 项零卡顿） -->
      <div class="min-h-0 flex-1 bg-[var(--proc-bg-surface)]">
        <template v-if="mode === 'DE'">
          <NVirtualList
            v-if="filteredDes.length"
            style="max-height: 276px"
            :item-size="58"
            :items="filteredDes"
            key-field="idStr"
          >
            <template #default="{ item, index }">
              <NTooltip trigger="hover" placement="right" :delay="450">
                <template #trigger>
                  <button
                    type="button"
                    class="flex h-[58px] w-full cursor-pointer flex-col justify-center gap-0.5 border-0 border-b border-[var(--proc-border)] px-3 text-left transition-colors"
                    :class="[
                      item.idStr === selectedDeIdStr
                        ? 'bg-[var(--proc-ok-soft)]'
                        : index === activeIdx
                          ? 'bg-[var(--proc-accent-soft)]'
                          : 'bg-transparent hover:bg-[var(--proc-bg-hover)]'
                    ]"
                    @mouseenter="activeIdx = index"
                    @click="handlePickDe(item)"
                  >
                    <div class="flex w-full items-center justify-between gap-2">
                      <div class="min-w-0 flex items-center gap-1.5">
                        <span class="truncate text-xs font-semibold proc-ink-1">{{ item.raw.cnName }}</span>
                        <span
                          v-if="item.raw.identifier"
                          class="proc-pill proc-pill-neutral shrink-0 !px-1.5 !py-0 !text-[10.5px] font-mono"
                        >
                          {{ item.raw.identifier }}
                        </span>
                        <span class="shrink-0 font-mono text-[10.5px] proc-ink-3">{{ item.raw.internalId }}</span>
                      </div>
                      <div class="flex shrink-0 items-center gap-1.5">
                        <span v-if="item.raw.codeSetId" class="proc-pill proc-pill-accent !px-1 !py-0 !text-[10px]">
                          代码集
                        </span>
                        <span
                          v-if="item.raw.dataFormat || item.raw.dataType"
                          class="font-mono text-[10.5px] proc-ink-3"
                        >
                          {{ item.raw.dataFormat || item.raw.dataType }}
                        </span>
                        <icon-carbon-checkmark
                          v-if="item.idStr === selectedDeIdStr"
                          class="text-13px text-emerald-700 dark:text-emerald-400"
                        />
                      </div>
                    </div>
                    <div class="w-full truncate text-[11px] proc-ink-2">
                      {{ item.raw.description || item.raw.valueDomainDesc || item.raw.synonyms || '标准数据元' }}
                    </div>
                  </button>
                </template>
                <div class="max-w-[300px] space-y-1 text-xs">
                  <div class="font-semibold">{{ item.raw.cnName }}（{{ item.raw.internalId }}）</div>
                  <div v-if="item.raw.description">{{ item.raw.description }}</div>
                  <div v-if="item.raw.synonyms">同义词：{{ item.raw.synonyms }}</div>
                  <div v-if="item.raw.valueDomainDesc">值域说明：{{ item.raw.valueDomainDesc }}</div>
                  <div v-if="item.raw.codeSetId && codeSetById[String(item.raw.codeSetId)]">
                    关联代码集：{{ codeSetById[String(item.raw.codeSetId)].codeSetName }}
                  </div>
                </div>
              </NTooltip>
            </template>
          </NVirtualList>
          <div v-else class="flex flex-col items-center justify-center gap-1.5 py-10 text-xs proc-ink-3">
            <span>未找到匹配的标准数据元</span>
            <button
              type="button"
              class="proc-tool-btn is-active !h-7 !text-xs"
              @click="
                emit('requestNewDe');
                close();
              "
            >
              申请新建标准数据元
            </button>
          </div>
        </template>

        <template v-else-if="mode === 'DQ'">
          <NVirtualList
            v-if="filteredDqs.length"
            style="max-height: 276px"
            :item-size="56"
            :items="filteredDqs"
            key-field="idStr"
          >
            <template #default="{ item, index }">
              <button
                type="button"
                class="flex h-[56px] w-full cursor-pointer flex-col justify-center gap-0.5 border-0 border-b border-[var(--proc-border)] px-3 text-left transition-colors"
                :class="[
                  selectedDqIdSet.has(item.idStr)
                    ? 'bg-[var(--proc-accent-soft)]'
                    : index === activeIdx
                      ? 'bg-[var(--proc-bg-hover)]'
                      : 'bg-transparent hover:bg-[var(--proc-bg-hover)]'
                ]"
                @mouseenter="activeIdx = index"
                @click="handleToggleDq(item)"
              >
                <div class="flex w-full items-center justify-between gap-2">
                  <div class="min-w-0 flex items-center gap-1.5">
                    <span class="truncate text-xs font-semibold proc-ink-1">{{ item.raw.cnName }}</span>
                    <span
                      v-if="item.raw.identifier"
                      class="proc-pill proc-pill-neutral shrink-0 !px-1.5 !py-0 !text-[10.5px] font-mono"
                    >
                      {{ item.raw.identifier }}
                    </span>
                    <span class="shrink-0 font-mono text-[10.5px] proc-ink-3">{{ item.raw.internalId }}</span>
                  </div>
                  <div class="flex shrink-0 items-center gap-1.5">
                    <span class="proc-pill proc-pill-neutral !px-1.5 !py-0 !text-[10px]">{{ item.categoryLabel }}</span>
                    <icon-carbon-checkmark
                      v-if="selectedDqIdSet.has(item.idStr)"
                      class="text-13px text-[var(--proc-accent)]"
                    />
                  </div>
                </div>
                <div class="w-full truncate text-[11px] proc-ink-2">
                  {{ item.raw.description || item.raw.disambigNote || item.raw.synonyms || '标准数据元限定词' }}
                </div>
              </button>
            </template>
          </NVirtualList>
          <div v-else class="flex flex-col items-center justify-center gap-1.5 py-10 text-xs proc-ink-3">
            <span>未找到匹配的限定词</span>
            <button
              type="button"
              class="proc-tool-btn is-active !h-7 !text-xs"
              @click="
                emit('requestNewDq');
                close();
              "
            >
              申请新建限定词
            </button>
          </div>
        </template>

        <template v-else>
          <NVirtualList
            v-if="filteredCodeSets.length"
            style="max-height: 296px"
            :item-size="54"
            :items="filteredCodeSets"
            key-field="idStr"
          >
            <template #default="{ item, index }">
              <button
                type="button"
                class="flex h-[54px] w-full cursor-pointer flex-col justify-center gap-0.5 border-0 border-b border-[var(--proc-border)] px-3 text-left transition-colors"
                :class="[
                  item.idStr === selectedCodeSetIdStr
                    ? 'bg-[var(--proc-ok-soft)]'
                    : index === activeIdx
                      ? 'bg-[var(--proc-accent-soft)]'
                      : 'bg-transparent hover:bg-[var(--proc-bg-hover)]'
                ]"
                @mouseenter="activeIdx = index"
                @click="handlePickCodeSet(item)"
              >
                <div class="flex w-full items-center justify-between gap-2">
                  <div class="min-w-0 flex items-center gap-1.5">
                    <span class="truncate text-xs font-semibold proc-ink-1">{{ item.raw.codeSetName }}</span>
                    <span class="proc-pill proc-pill-neutral shrink-0 !px-1.5 !py-0 !text-[10.5px] font-mono">
                      {{ item.raw.codeSetCode }}
                    </span>
                  </div>
                  <div class="flex shrink-0 items-center gap-1.5">
                    <span class="font-mono text-[10.5px] proc-ink-3 proc-tabular">
                      {{ item.raw.itemCount || 0 }} 项
                    </span>
                    <icon-carbon-checkmark
                      v-if="item.idStr === selectedCodeSetIdStr"
                      class="text-13px text-emerald-700 dark:text-emerald-400"
                    />
                  </div>
                </div>
                <div class="w-full truncate text-[11px] proc-ink-2">
                  {{ item.raw.description || '规范化字典代码集' }}
                </div>
              </button>
            </template>
          </NVirtualList>
          <div v-else class="py-10 text-center text-xs proc-ink-3">未找到匹配的标准代码集</div>
        </template>
      </div>

      <!-- 底部快捷键提示 + 新建标准入口 -->
      <div
        class="flex items-center justify-between gap-2 border-t border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3 py-1.5 text-[11px]"
      >
        <span class="proc-ink-3">↑↓ 移动 · Enter 选中 · Esc 关闭</span>
        <div class="flex items-center gap-2">
          <button
            v-if="mode === 'DE'"
            type="button"
            class="cursor-pointer border-0 bg-transparent font-medium text-[var(--proc-accent)] hover:underline"
            @click="
              emit('requestNewDe');
              close();
            "
          >
            + 申请新数据元
          </button>
          <button
            v-if="mode === 'DQ'"
            type="button"
            class="cursor-pointer border-0 bg-transparent font-medium text-[var(--proc-accent)] hover:underline"
            @click="
              emit('requestNewDq');
              close();
            "
          >
            + 申请新限定词
          </button>
          <button
            v-if="mode === 'DQ'"
            type="button"
            class="proc-tool-btn is-active !h-6 !px-2 !text-[11px]"
            @click="close"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
