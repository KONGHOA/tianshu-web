<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { NModal } from 'naive-ui';
import { fetchQuickSearchProcTasks } from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'ProcQuickSearchModal' });

const props = defineProps<{
  show: boolean;
  taskMode: 'SINGLE_STD' | 'FUSION_MATRIX';
  viewScope?: string;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'select', task: Api.Processing.ProcTask): void;
  (e: 'openEditor', task: Api.Processing.ProcTask): void;
}>();

const themeStore = useThemeStore();
const inputRef = ref<HTMLInputElement | null>(null);
const keyword = ref('');
const loading = ref(false);
const elapsedMs = ref(0);
const items = ref<Api.Processing.ProcTask[]>([]);
const activeIndex = ref(0);
let timer: number | null = null;

async function doSearch() {
  loading.value = true;
  try {
    const res = await fetchQuickSearchProcTasks({
      taskMode: props.taskMode,
      keyword: keyword.value.trim() || undefined,
      viewScope: props.viewScope
    });
    if (!res.error && res.data) {
      items.value = res.data.items || [];
      elapsedMs.value = res.data.elapsedMs || 1;
      activeIndex.value = 0;
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.show,
  val => {
    if (val) {
      keyword.value = '';
      doSearch();
      nextTick(() => inputRef.value?.focus());
    }
  }
);

function handleInput() {
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(doSearch, 180);
}

function handleKeydown(e: KeyboardEvent) {
  if (!items.value.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeIndex.value = (activeIndex.value + 1) % items.value.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeIndex.value = (activeIndex.value - 1 + items.value.length) % items.value.length;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const hit = items.value[activeIndex.value];
    if (hit) {
      emit('update:show', false);
      emit('select', hit);
    }
  }
}
</script>

<template>
  <NModal
    :show="show"
    :bordered="false"
    style="width: min(620px, 92vw); margin-top: 8vh"
    @update:show="v => emit('update:show', v)"
  >
    <div
      class="proc-studio-scope proc-elevated-sheet overflow-hidden"
      :class="{ 'is-dark': themeStore.darkMode }"
      @keydown="handleKeydown"
    >
      <div class="flex items-center gap-2.5 border-b border-[var(--proc-border)] px-4 py-3">
        <icon-carbon-search class="shrink-0 text-16px proc-ink-3" />
        <input
          ref="inputRef"
          v-model="keyword"
          type="text"
          class="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none proc-ink-1 placeholder:text-[var(--proc-ink-3)]"
          :placeholder="
            taskMode === 'FUSION_MATRIX'
              ? '快速检索多表融合任务名、编码、主题表或责任人...'
              : '快速检索单表标准化任务名、编码、贴源表、标准表或责任人...'
          "
          @input="handleInput"
        />
        <span class="shrink-0 font-mono text-[11px] proc-ink-3 proc-tabular">{{ elapsedMs }}ms</span>
        <kbd class="rounded border border-[var(--proc-border-strong)] px-1.5 py-0.5 font-mono text-[10px] proc-ink-3">
          ESC
        </kbd>
      </div>

      <div class="max-h-[420px] overflow-y-auto p-2">
        <div v-if="loading && !items.length" class="py-8 text-center text-xs proc-ink-3">正在检索...</div>
        <div v-else-if="!items.length" class="py-8 text-center text-xs proc-ink-3">未命中相关任务</div>

        <div
          v-for="(item, idx) in items"
          :key="String(item.taskId)"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-xs transition-colors"
          :class="idx === activeIndex ? 'bg-[var(--proc-row-active)]' : 'hover:bg-[var(--proc-row-hover)]'"
          @mouseenter="activeIndex = idx"
          @click="
            emit('update:show', false);
            emit('select', item);
          "
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="truncate font-semibold proc-ink-1">{{ item.taskName }}</span>
              <span class="font-mono text-[11px] proc-ink-3">{{ item.taskCode }}</span>
            </div>
            <div class="mt-0.5 flex items-center gap-2 font-mono text-[11px] proc-ink-3">
              <span class="truncate">{{ item.sourceTableName || '—' }} → {{ item.targetTableName || '—' }}</span>
              <span v-if="item.ownerName">· {{ item.ownerName }}</span>
            </div>
          </div>
          <button
            type="button"
            class="proc-ghost-btn !h-[26px] !px-2 !text-[11px]"
            @click.stop="
              emit('update:show', false);
              emit('openEditor', item);
            "
          >
            直接编辑
          </button>
        </div>
      </div>

      <div
        class="flex items-center justify-between border-t border-[var(--proc-border)] px-4 py-2 text-[11px] proc-ink-3"
      >
        <span>↑↓ 切换 · Enter 打开速览抽屉</span>
        <span>Top 15 命中结果</span>
      </div>
    </div>
  </NModal>
</template>
