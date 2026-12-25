<script setup lang="ts">
defineOptions({ name: 'StdFieldLabel' });

interface Props {
  label: string;
  tip?: string;
}

withDefaults(defineProps<Props>(), {
  tip: ''
});
</script>

<template>
  <span class="inline-flex items-center gap-4px">
    <span v-if="label">{{ label }}</span>
    <NTooltip v-if="tip" trigger="hover" :style="{ maxWidth: '300px' }">
      <template #trigger>
        <span
          class="inline-flex h-14px w-14px cursor-help items-center justify-center rounded-full border border-slate-300/90 font-normal text-10px leading-none text-slate-400 transition-colors hover:border-primary hover:text-primary dark:border-slate-600 dark:text-slate-500"
        >
          ?
        </span>
      </template>
      <span class="text-12px leading-relaxed">{{ tip }}</span>
    </NTooltip>
  </span>
</template>
