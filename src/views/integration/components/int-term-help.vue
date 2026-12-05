<script setup lang="ts">
import { computed } from 'vue';
import { NPopover } from 'naive-ui';
import { INT_TERM_GLOSSARY, type IntTermKey } from './int-constants';

defineOptions({ name: 'IntTermHelp' });

const props = withDefaults(
  defineProps<{
    term: IntTermKey;
    label?: string;
    placement?: 'top' | 'bottom' | 'left' | 'right' | 'top-start' | 'bottom-start';
  }>(),
  {
    label: undefined,
    placement: 'top'
  }
);

const entry = computed(() => INT_TERM_GLOSSARY[props.term]);
</script>

<template>
  <span class="inline-flex items-center gap-3px align-middle">
    <slot>
      <span v-if="label">{{ label }}</span>
    </slot>
    <NPopover trigger="click" :placement="placement" :z-index="2600">
      <template #trigger>
        <button
          type="button"
          :aria-label="`查看「${entry.title}」解释`"
          :title="`点击查看「${entry.title}」解释`"
          class="inline-flex h-15px w-15px shrink-0 cursor-pointer items-center justify-center rd-full border border-slate-300/95 bg-slate-100/80 p-0 text-10px text-slate-500 font-700 leading-none transition-colors hover:border-[#0E42D2]/60 hover:bg-[#0E42D2]/10 hover:text-[#0E42D2] focus-visible:outline-2 focus-visible:outline-[#0E42D2] dark:border-white/22 dark:bg-white/8 dark:text-slate-400 dark:hover:border-blue-400/60 dark:hover:bg-blue-500/20 dark:hover:text-blue-300"
          @click.stop
        >
          ?
        </button>
      </template>
      <div class="max-w-280px text-left" @click.stop>
        <div class="text-12.5px text-slate-900 font-600 leading-snug dark:text-slate-100">
          {{ entry.title }}
        </div>
        <div class="mt-4px text-12px text-slate-600 leading-relaxed dark:text-slate-300">
          {{ entry.desc }}
        </div>
      </div>
    </NPopover>
  </span>
</template>
