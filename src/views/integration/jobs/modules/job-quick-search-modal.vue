<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { NModal, NSpin } from 'naive-ui';
import { fetchIntJobQuickSearch } from '@/service/api/integration';
import { useThemeStore } from '@/store/modules/theme';

const props = defineProps<{
  show: boolean;
  viewScope?: string;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'select', item: Api.Integration.JobQuickSearchItem): void;
}>();

const themeStore = useThemeStore();
const inputRef = ref<HTMLInputElement | null>(null);
const keyword = ref('');
const loading = ref(false);
const results = ref<Api.Integration.JobQuickSearchItem[]>([]);
const activeIndex = ref(0);
const elapsedMs = ref<number | null>(null);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let reqSeq = 0;

watch(
  () => props.show,
  visible => {
    if (visible) {
      activeIndex.value = 0;
      nextTick(() => {
        inputRef.value?.focus();
        inputRef.value?.select();
      });
      if (keyword.value.trim()) {
        runSearch(keyword.value.trim());
      }
    }
  }
);

function handleInput() {
  if (debounceTimer) clearTimeout(debounceTimer);
  const kw = keyword.value.trim();
  if (!kw) {
    results.value = [];
    elapsedMs.value = null;
    return;
  }
  debounceTimer = setTimeout(() => {
    runSearch(kw);
  }, 180);
}

async function runSearch(kw: string) {
  const seq = ++reqSeq;
  loading.value = true;
  const started = performance.now();
  try {
    const { data, error } = await fetchIntJobQuickSearch({
      keyword: kw,
      viewScope: props.viewScope || undefined,
      limit: 15
    });
    if (seq !== reqSeq) return;
    if (!error && data) {
      results.value = data;
      activeIndex.value = 0;
      elapsedMs.value = Math.max(1, Math.round(performance.now() - started));
    }
  } finally {
    if (seq === reqSeq) loading.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (!results.value.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeIndex.value = (activeIndex.value + 1) % results.value.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeIndex.value = (activeIndex.value - 1 + results.value.length) % results.value.length;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const target = results.value[activeIndex.value];
    if (target) choose(target);
  }
}

const SHAPE_BADGE: Record<string, { label: string; cls: string }> = {
  ONCE: { label: '一次性任务', cls: 'bg-[#B45309]/12 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300' },
  FULL: { label: '全量任务', cls: 'bg-primary/10 text-primary dark:bg-primary/22 dark:text-sky-300' },
  INCREMENT: { label: '增量任务', cls: 'bg-violet-500/12 text-violet-700 dark:bg-violet-500/22 dark:text-violet-300' },
  REALTIME: { label: '实时任务', cls: 'bg-[#0F8A43]/12 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300' }
};

function resolveShapeBadge(shape?: string) {
  return SHAPE_BADGE[(shape || 'FULL').toUpperCase()] || SHAPE_BADGE.FULL;
}

function choose(item: Api.Integration.JobQuickSearchItem) {
  emit('select', item);
  emit('update:show', false);
}

function close() {
  emit('update:show', false);
}

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer);
});
</script>

<template>
  <NModal :show="show" :mask-closable="true" transform-origin="center" @update:show="emit('update:show', $event)">
    <div
      class="quick-palette w-620px max-w-[94vw] overflow-hidden rd-14px"
      :class="{ 'is-dark': themeStore.darkMode }"
      role="dialog"
      aria-label="任务毫秒直达搜索面板"
    >
      <!-- 搜索输入条 -->
      <div class="flex items-center gap-10px border-b border-[#0F172A]/[0.08] px-16px py-12px dark:border-white/10">
        <icon-carbon-search class="shrink-0 text-18px text-primary" />
        <input
          ref="inputRef"
          v-model="keyword"
          type="text"
          class="min-w-0 flex-1 border-0 bg-transparent text-14px text-[#0F172A] outline-none placeholder:text-[#94A3B8] dark:text-slate-100"
          placeholder="输入表名、任务名、编码、源库名或责任人，回车直达详情…"
          @input="handleInput"
          @keydown="handleKeydown"
        />
        <NSpin v-if="loading" :size="14" />
        <kbd
          class="cursor-pointer rd-5px border border-[#0F172A]/12 bg-[#F1F5F9] px-6px py-2px font-mono text-11px text-[#64748B] dark:border-white/12 dark:bg-white/8 dark:text-slate-300"
          @click="close"
        >
          ESC
        </kbd>
      </div>

      <!-- 结果列表 -->
      <div class="max-h-390px overflow-y-auto py-6px">
        <div
          v-if="!keyword.trim()"
          class="flex flex-col items-center gap-6px px-20px py-32px text-center text-12.5px text-[#64748B] dark:text-[#98A2B3]"
        >
          <div>支持毫秒级全文模糊定位任意单表同步任务（Top 15）</div>
          <div class="text-11.5px opacity-80">试试输入：rkxx、ajb、INT-JOB-0002、旅馆</div>
        </div>

        <div
          v-else-if="!loading && results.length === 0"
          class="px-20px py-32px text-center text-13px text-[#64748B] dark:text-[#98A2B3]"
        >
          在当前权限视角下未找到匹配「{{ keyword.trim() }}」的同步任务
        </div>

        <button
          v-for="(item, idx) in results"
          :key="String(item.jobId)"
          type="button"
          class="palette-item w-full"
          :class="{ 'is-active': idx === activeIndex }"
          @mouseenter="activeIndex = idx"
          @click="choose(item)"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-3px text-left">
            <div class="flex items-center gap-8px">
              <span class="truncate text-13.5px text-[#0F172A] font-600 dark:text-slate-100">{{ item.jobName }}</span>
              <span class="shrink-0 font-mono text-11.5px text-[#64748B] dark:text-[#98A2B3]">
                {{ item.jobCode }}
              </span>
              <span
                class="shrink-0 rd-4px px-5px py-0.5px text-10.5px font-500"
                :class="resolveShapeBadge(item.runShape).cls"
              >
                {{ resolveShapeBadge(item.runShape).label }}
              </span>
              <span
                v-if="item.lastRunStatus === 'FAILED'"
                class="shrink-0 rd-4px bg-[#C81E2B]/12 px-5px py-0.5px text-10.5px text-[#C81E2B] font-600 dark:bg-rose-500/20 dark:text-rose-300"
              >
                失败
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-x-8px gap-y-2px text-11.5px text-[#526074] dark:text-[#98A2B3]">
              <span class="font-mono">{{ item.sourceTableName || '—' }} → {{ item.targetTableName || '—' }}</span>
              <span v-if="item.groupBreadcrumb" class="truncate opacity-80">{{ item.groupBreadcrumb }}</span>
            </div>
          </div>

          <div class="flex shrink-0 flex-col items-end gap-2px text-11.5px text-[#64748B] dark:text-[#98A2B3]">
            <span>{{ item.ownerName || '系统' }}</span>
            <span class="text-10.5px opacity-75">回车直达 ↵</span>
          </div>
        </button>
      </div>

      <!-- 底部快捷键与耗时提示 -->
      <div
        class="flex items-center justify-between border-t border-[#0F172A]/[0.07] bg-[#F8FAFC] px-16px py-8px text-11px text-[#64748B] dark:border-white/8 dark:bg-white/[0.03] dark:text-[#98A2B3]"
      >
        <div class="flex items-center gap-12px">
          <span>↑↓ 选择</span>
          <span>↵ 打开任务速览</span>
          <span>ESC 关闭</span>
        </div>
        <span v-if="elapsedMs !== null" class="font-mono tabular-nums">
          命中 {{ results.length }} 条 · {{ elapsedMs }} ms
        </span>
      </div>
    </div>
  </NModal>
</template>

<style scoped>
.quick-palette {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.12);
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.22);
}

.quick-palette.is-dark {
  background-color: #1f1f23;
  border-color: rgba(255, 255, 255, 0.14);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
}

.palette-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 16px;
  border: 0;
  background: transparent;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.palette-item.is-active {
  background-color: rgba(var(--primary-color), 0.08);
}

.quick-palette.is-dark .palette-item.is-active {
  background-color: rgba(var(--primary-color), 0.2);
}
</style>
