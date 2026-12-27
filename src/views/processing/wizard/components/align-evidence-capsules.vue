<script setup lang="ts">
import { computed } from 'vue';
import { NTooltip } from 'naive-ui';

defineOptions({ name: 'AlignEvidenceCapsules' });

interface Props {
  tags?: Api.Processing.AlignEvidenceTag[];
  conflictAlert?: string;
  maxVisible?: number;
}

const props = withDefaults(defineProps<Props>(), {
  tags: () => [],
  conflictAlert: '',
  maxVisible: 3
});

const visibleTags = computed(() => {
  const list: Api.Processing.AlignEvidenceTag[] = [];
  if (props.conflictAlert) {
    list.push({
      channel: 'CONFLICT',
      label: '存在冲突',
      detail: props.conflictAlert,
      tone: 'error'
    });
  }
  for (const t of props.tags || []) {
    if (!t?.label) continue;
    if (t.channel === 'CONFLICT' && props.conflictAlert) continue;
    list.push(t);
  }
  return list.slice(0, props.maxVisible);
});

function toneClass(tone?: string) {
  if (tone === 'error') {
    return 'bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800/70';
  }
  if (tone === 'warning') {
    return 'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/70';
  }
  if (tone === 'success') {
    return 'bg-emerald-50/90 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-950/45 dark:text-emerald-300 dark:ring-emerald-800/60';
  }
  return 'bg-slate-100/90 text-slate-600 ring-slate-200/70 dark:bg-neutral-800/90 dark:text-neutral-300 dark:ring-neutral-700/70';
}
</script>

<template>
  <div v-if="visibleTags.length" class="flex flex-wrap items-center gap-1">
    <NTooltip v-for="(tag, idx) in visibleTags" :key="`${tag.channel}_${idx}`" trigger="hover">
      <template #trigger>
        <span
          class="inline-flex max-w-[138px] cursor-help items-center gap-1 truncate rounded px-1.5 py-0.5 text-[10.5px] font-medium ring-1 ring-inset"
          :class="toneClass(tag.tone)"
        >
          <span
            class="h-1.5 w-1.5 shrink-0 rounded-full"
            :class="
              tag.tone === 'error'
                ? 'bg-rose-500'
                : tag.tone === 'warning'
                  ? 'bg-amber-500'
                  : tag.tone === 'success'
                    ? 'bg-emerald-500'
                    : 'bg-slate-400'
            "
          />
          <span class="truncate">{{ tag.label }}</span>
        </span>
      </template>
      <div class="max-w-[280px] text-xs leading-relaxed">
        {{ tag.detail || tag.label }}
      </div>
    </NTooltip>
  </div>
</template>
