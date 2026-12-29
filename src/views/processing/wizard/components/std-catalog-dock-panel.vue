<script setup lang="ts">
import { computed, ref } from 'vue';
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

defineOptions({ name: 'StdCatalogDockPanel' });

interface Props {
  activeColumn: Api.Processing.ProcTaskColumn | null;
  activeRecommend: Api.Processing.AlignRecommendItem | null;
  deIndex: IndexedDe[];
  dqIndex: IndexedDq[];
  codeSetIndex: IndexedCodeSet[];
  codeSetById: Record<string, Api.GovernanceStandard.StdCodeSet>;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'applyDe', deId: CommonType.IdType): void;
  (e: 'applyCandidate', candidate: Api.Processing.AlignCandidateItem, rankIndex: number): void;
  (e: 'toggleDq', dqId: CommonType.IdType): void;
  (e: 'applyCodeSet', codeSetId: CommonType.IdType): void;
  (e: 'requestNewDe'): void;
  (e: 'requestNewDq'): void;
}>();

const activeTab = ref<'DE' | 'DQ' | 'CODESET'>('DE');
const keyword = ref('');
const deFacet = ref<DeFacetKey>('ALL');
const dqFacet = ref<DqFacetKey>('ALL');
const sortBy = ref<CatalogSortBy>('FREQ');

const selectedDeIdStr = computed(() => (props.activeColumn?.deId != null ? String(props.activeColumn.deId) : ''));
const selectedDqIdSet = computed(() => new Set((props.activeColumn?.dqIdsJson || []).map(String)));
const selectedCodeSetIdStr = computed(() =>
  props.activeColumn?.codeSetId != null ? String(props.activeColumn.codeSetId) : ''
);
const canApplyToRow = computed(() => Boolean(props.activeColumn && props.activeColumn.included !== '0'));

const filteredDes = computed(() => searchDataElements(props.deIndex, keyword.value, deFacet.value, sortBy.value));
const filteredDqs = computed(() => searchQualifiers(props.dqIndex, keyword.value, dqFacet.value, sortBy.value));
const filteredCodeSets = computed(() => searchCodeSets(props.codeSetIndex, keyword.value, sortBy.value));
const topCandidates = computed(() => (props.activeRecommend?.candidates || []).slice(0, 2));

const currentCount = computed(() => {
  if (activeTab.value === 'DE') return filteredDes.value.length;
  if (activeTab.value === 'DQ') return filteredDqs.value.length;
  return filteredCodeSets.value.length;
});
</script>

<template>
  <aside
    aria-label="标准库速查面板"
    class="proc-elevated-sheet flex h-full min-h-0 w-[316px] shrink-0 flex-col overflow-hidden"
  >
    <!-- 单行 Inspector 标题 + 当前联动源字段 -->
    <div
      class="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3.5 py-2.5"
    >
      <div class="min-w-0 flex items-center gap-1.5 text-xs">
        <span class="shrink-0 font-semibold proc-ink-1">标准库速查</span>
        <template v-if="activeColumn">
          <span class="proc-ink-3">→</span>
          <span
            class="truncate font-mono text-[11.5px] font-medium text-[var(--proc-accent)]"
            :title="
              activeColumn.sourceColComment && activeColumn.sourceColComment !== activeColumn.sourceColName
                ? `${activeColumn.sourceColName} (${activeColumn.sourceColComment})`
                : activeColumn.sourceColName
            "
          >
            {{ activeColumn.sourceColName }}
          </span>
          <span
            v-if="activeColumn.included === '0'"
            class="proc-pill proc-pill-neutral shrink-0 !px-1.5 !py-0 !text-[10px]"
          >
            已不对标
          </span>
        </template>
        <span v-else class="truncate text-[11px] proc-ink-3">点击左侧行联动</span>
      </div>
      <button
        type="button"
        class="proc-ghost-btn is-icon !h-6 !w-6"
        title="收起标准库速查栏"
        aria-label="收起标准库速查栏"
        @click="emit('close')"
      >
        <icon-carbon-close class="text-14px" />
      </button>
    </div>

    <!-- 3 大标准库切页 + macOS 凹陷搜索胶囊 + 单行分类胶囊 -->
    <div class="shrink-0 border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3 py-2.5">
      <div class="proc-segmented w-full" role="tablist" aria-label="标准库类别切换">
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'DE'"
          class="proc-seg-btn flex-1 justify-center !px-1.5 !text-[11.5px]"
          :class="{ 'is-selected': activeTab === 'DE' }"
          @click="activeTab = 'DE'"
        >
          数据元 {{ deIndex.length }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'DQ'"
          class="proc-seg-btn flex-1 justify-center !px-1.5 !text-[11.5px]"
          :class="{ 'is-selected': activeTab === 'DQ' }"
          @click="activeTab = 'DQ'"
        >
          限定词 {{ dqIndex.length }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'CODESET'"
          class="proc-seg-btn flex-1 justify-center !px-1.5 !text-[11.5px]"
          :class="{ 'is-selected': activeTab === 'CODESET' }"
          @click="activeTab = 'CODESET'"
        >
          代码集 {{ codeSetIndex.length }}
        </button>
      </div>

      <!-- 搜索框 -->
      <div class="proc-search-pill mt-2 !h-8 w-full">
        <icon-carbon-search class="shrink-0 text-13px proc-ink-3" />
        <input
          v-model="keyword"
          type="text"
          class="min-w-0 flex-1 border-0 bg-transparent text-xs outline-none proc-ink-1 placeholder:text-[var(--proc-ink-3)]"
          :placeholder="
            activeTab === 'DE'
              ? '搜名称 / 拼音 / 标识符 / DE号 / 定义'
              : activeTab === 'DQ'
                ? '搜限定词 / 拼音 / DQ号 / 分类'
                : '搜代码集名称或编码'
          "
        />
        <button
          v-if="keyword"
          type="button"
          class="inline-flex h-4 w-4 cursor-pointer items-center justify-center border-0 bg-transparent proc-ink-3 hover:proc-ink-1"
          aria-label="清空搜索"
          @click="keyword = ''"
        >
          <icon-carbon-close class="text-12px" />
        </button>
      </div>

      <!-- 单行横向分类筛选胶囊（右缘渐隐提示可横向滚动） -->
      <div
        v-if="activeTab === 'DE'"
        class="proc-no-scrollbar mt-2 flex flex-nowrap items-center gap-1 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_88%,transparent)]"
      >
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
        v-else-if="activeTab === 'DQ'"
        class="proc-no-scrollbar mt-2 flex flex-nowrap items-center gap-1 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_88%,transparent)]"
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

      <div class="mt-1.5 flex items-center justify-between text-[11px] proc-ink-3">
        <span class="font-mono proc-tabular">共 {{ currentCount }} 项</span>
        <button
          type="button"
          class="cursor-pointer border-0 bg-transparent p-0 text-[11px] proc-ink-2 hover:text-[var(--proc-accent)]"
          @click="sortBy = sortBy === 'FREQ' ? 'CODE' : 'FREQ'"
        >
          {{ sortBy === 'FREQ' ? '常用优先' : '编号升序' }}
        </button>
      </div>
    </div>

    <!-- 当前行推荐置顶区（数据元页且未输入关键词时） -->
    <div
      v-if="activeTab === 'DE' && !keyword.trim() && topCandidates.length && canApplyToRow"
      class="shrink-0 border-b border-[var(--proc-border)] px-3 py-2"
    >
      <div class="mb-1 text-[11px] font-medium proc-ink-3">为当前字段推荐</div>
      <div class="flex flex-col gap-1">
        <button
          v-for="(cand, idx) in topCandidates"
          :key="`${cand.deId}_${(cand.dqIds || []).join(',')}`"
          type="button"
          class="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2.5 py-1.5 text-left text-xs transition-colors hover:border-[var(--proc-accent-border)] hover:bg-[var(--proc-accent-soft)]"
          @click="emit('applyCandidate', cand, idx)"
        >
          <div class="min-w-0 flex flex-col">
            <div class="flex items-center gap-1">
              <span
                v-for="dqName in cand.dqNames || []"
                :key="dqName"
                class="proc-pill proc-pill-accent !px-1 !py-0 !text-[10px]"
              >
                {{ dqName }}
              </span>
              <span class="truncate font-semibold proc-ink-1">{{ cand.deCnName }}</span>
            </div>
            <span class="truncate font-mono text-[10.5px] proc-ink-3">
              {{ cand.itemIdent || cand.deIdentifier }} · {{ Math.round(cand.confidenceScore) }}%
            </span>
          </div>
          <span class="shrink-0 text-[11px] font-medium text-[var(--proc-accent)]">填入</span>
        </button>
      </div>
    </div>

    <!-- 虚拟滚动标准目录列表（整行可点击，去除每行边框按钮墙） -->
    <div class="min-h-0 flex-1 overflow-hidden bg-[var(--proc-bg-surface)]">
      <template v-if="activeTab === 'DE'">
        <NVirtualList v-if="filteredDes.length" class="h-full" :item-size="68" :items="filteredDes" key-field="idStr">
          <template #default="{ item }">
            <NTooltip trigger="hover" placement="left" :delay="450">
              <template #trigger>
                <button
                  type="button"
                  class="group flex h-[68px] w-full cursor-pointer flex-col justify-center gap-0.5 border-0 border-b border-[var(--proc-border)] bg-transparent px-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                  :class="
                    item.idStr === selectedDeIdStr ? 'bg-[var(--proc-ok-soft)]' : 'hover:bg-[var(--proc-bg-hover)]'
                  "
                  :disabled="!canApplyToRow"
                  @click="emit('applyDe', item.raw.deId)"
                >
                  <div class="flex w-full items-center justify-between gap-2">
                    <div class="min-w-0 flex items-center gap-1.5">
                      <span class="truncate text-xs font-semibold proc-ink-1">{{ item.raw.cnName }}</span>
                      <span
                        v-if="item.raw.codeSetId"
                        class="proc-pill proc-pill-accent shrink-0 !px-1 !py-0 !text-[10px]"
                      >
                        码
                      </span>
                    </div>
                    <span
                      v-if="item.idStr === selectedDeIdStr"
                      class="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                    >
                      <icon-carbon-checkmark class="text-12px" />
                      已选
                    </span>
                    <span
                      v-else
                      class="shrink-0 text-[11px] font-medium text-[var(--proc-accent)] opacity-60 transition-opacity group-hover:opacity-100"
                    >
                      填入
                    </span>
                  </div>
                  <div class="flex w-full items-center gap-1.5 font-mono text-[10.5px] proc-ink-3">
                    <span class="truncate">{{ item.raw.identifier || '-' }}</span>
                    <span>·</span>
                    <span class="shrink-0">{{ item.raw.internalId }}</span>
                    <span v-if="item.raw.dataFormat" class="ml-auto shrink-0">{{ item.raw.dataFormat }}</span>
                  </div>
                  <div class="w-full truncate text-[11px] proc-ink-2">
                    {{ item.raw.description || item.raw.valueDomainDesc || item.raw.synonyms || '—' }}
                  </div>
                </button>
              </template>
              <div class="max-w-[280px] space-y-1 text-xs">
                <div class="font-semibold">{{ item.raw.cnName }}（{{ item.raw.internalId }}）</div>
                <div v-if="item.raw.description">{{ item.raw.description }}</div>
                <div v-if="item.raw.synonyms">同义名称：{{ item.raw.synonyms }}</div>
                <div v-if="item.raw.codeSetId && codeSetById[String(item.raw.codeSetId)]">
                  关联代码集：{{ codeSetById[String(item.raw.codeSetId)].codeSetName }}
                </div>
              </div>
            </NTooltip>
          </template>
        </NVirtualList>
        <div v-else class="py-10 text-center text-xs proc-ink-3">未找到匹配的数据元</div>
      </template>

      <template v-else-if="activeTab === 'DQ'">
        <NVirtualList v-if="filteredDqs.length" class="h-full" :item-size="64" :items="filteredDqs" key-field="idStr">
          <template #default="{ item }">
            <button
              type="button"
              class="group flex h-[64px] w-full cursor-pointer flex-col justify-center gap-0.5 border-0 border-b border-[var(--proc-border)] bg-transparent px-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
              :class="
                selectedDqIdSet.has(item.idStr) ? 'bg-[var(--proc-accent-soft)]' : 'hover:bg-[var(--proc-bg-hover)]'
              "
              :disabled="!canApplyToRow"
              @click="emit('toggleDq', item.raw.dqId)"
            >
              <div class="flex w-full items-center justify-between gap-2">
                <div class="min-w-0 flex items-center gap-1.5">
                  <span class="truncate text-xs font-semibold proc-ink-1">{{ item.raw.cnName }}</span>
                  <span class="proc-pill proc-pill-neutral shrink-0 !px-1 !py-0 !text-[10px]">
                    {{ item.categoryLabel }}
                  </span>
                </div>
                <span
                  v-if="selectedDqIdSet.has(item.idStr)"
                  class="shrink-0 text-[11px] font-semibold text-[var(--proc-accent)]"
                >
                  移除
                </span>
                <span
                  v-else
                  class="shrink-0 text-[11px] font-medium text-[var(--proc-accent)] opacity-60 transition-opacity group-hover:opacity-100"
                >
                  + 添加
                </span>
              </div>
              <div class="flex w-full items-center gap-1.5 font-mono text-[10.5px] proc-ink-3">
                <span>{{ item.raw.identifier || '-' }}</span>
                <span>·</span>
                <span>{{ item.raw.internalId }}</span>
              </div>
              <div class="w-full truncate text-[11px] proc-ink-2">
                {{ item.raw.description || item.raw.disambigNote || item.raw.synonyms || '标准限定词' }}
              </div>
            </button>
          </template>
        </NVirtualList>
        <div v-else class="py-10 text-center text-xs proc-ink-3">未找到匹配的限定词</div>
      </template>

      <template v-else>
        <NVirtualList
          v-if="filteredCodeSets.length"
          class="h-full"
          :item-size="62"
          :items="filteredCodeSets"
          key-field="idStr"
        >
          <template #default="{ item }">
            <button
              type="button"
              class="group flex h-[62px] w-full cursor-pointer flex-col justify-center gap-0.5 border-0 border-b border-[var(--proc-border)] bg-transparent px-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
              :class="
                item.idStr === selectedCodeSetIdStr ? 'bg-[var(--proc-ok-soft)]' : 'hover:bg-[var(--proc-bg-hover)]'
              "
              :disabled="!canApplyToRow"
              @click="emit('applyCodeSet', item.raw.codeSetId)"
            >
              <div class="flex w-full items-center justify-between gap-2">
                <span class="truncate text-xs font-semibold proc-ink-1">{{ item.raw.codeSetName }}</span>
                <span
                  v-if="item.idStr === selectedCodeSetIdStr"
                  class="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  <icon-carbon-checkmark class="text-12px" />
                  已选
                </span>
                <span
                  v-else
                  class="shrink-0 text-[11px] font-medium text-[var(--proc-accent)] opacity-60 transition-opacity group-hover:opacity-100"
                >
                  绑定
                </span>
              </div>
              <div class="flex w-full items-center justify-between font-mono text-[10.5px] proc-ink-3">
                <span class="truncate">{{ item.raw.codeSetCode }}</span>
                <span class="shrink-0 proc-tabular">{{ item.raw.itemCount || 0 }} 项码值</span>
              </div>
              <div class="w-full truncate text-[11px] proc-ink-2">{{ item.raw.description || '规范化字典代码集' }}</div>
            </button>
          </template>
        </NVirtualList>
        <div v-else class="py-10 text-center text-xs proc-ink-3">未找到匹配的代码集</div>
      </template>
    </div>

    <!-- 底部新建标准入口 -->
    <div
      class="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3 py-2 text-[11.5px]"
    >
      <span class="proc-ink-3">点选条目直接填入当前行</span>
      <button
        v-if="activeTab === 'DQ'"
        type="button"
        class="cursor-pointer border-0 bg-transparent font-medium text-[var(--proc-accent)] hover:underline"
        @click="emit('requestNewDq')"
      >
        + 申请新限定词
      </button>
      <button
        v-else
        type="button"
        class="cursor-pointer border-0 bg-transparent font-medium text-[var(--proc-accent)] hover:underline"
        @click="emit('requestNewDe')"
      >
        + 申请新数据元
      </button>
    </div>
  </aside>
</template>
