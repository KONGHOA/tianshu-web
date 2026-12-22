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
  <span class="inline-flex items-center gap-2px align-middle">
    <slot>
      <span v-if="label">{{ label }}</span>
    </slot>
    <NPopover trigger="click" :placement="placement" :z-index="2600">
      <template #trigger>
        <button
          type="button"
          :aria-label="`查看「${entry.title}」说明`"
          :title="`点击查看「${entry.title}」说明`"
          class="group inline-flex h-18px w-18px shrink-0 cursor-pointer items-center justify-center border-0 rd-full bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          @click.stop
        >
          <span
            class="inline-flex h-14px w-14px items-center justify-center rd-full border border-[#CBD5E1]/80 bg-[#F8FAFC] text-10px text-[#526074] font-600 leading-none transition-colors group-hover:border-[#2563EB]/60 group-hover:bg-[#EFF6FF] group-hover:text-[#2563EB] dark:border-white/20 dark:bg-white/8 dark:text-[#98A2B3] dark:group-hover:border-blue-400/70 dark:group-hover:bg-blue-500/20 dark:group-hover:text-blue-300"
          >
            ?
          </span>
        </button>
      </template>
      <div class="max-w-280px text-left" @click.stop>
        <div class="text-12.5px text-[#0F172A] font-600 leading-snug dark:text-slate-100">
          {{ entry.title }}
        </div>
        <div class="mt-4px text-12px text-[#526074] leading-relaxed dark:text-[#98A2B3]">
          {{ entry.desc }}
        </div>
      </div>
    </NPopover>
  </span>
</template>
