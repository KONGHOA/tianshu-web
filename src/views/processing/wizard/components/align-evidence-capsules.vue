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
  if (tone === 'error') return 'proc-pill-err';
  if (tone === 'warning') return 'proc-pill-warn';
  if (tone === 'success') return 'proc-pill-ok';
  return 'proc-pill-neutral';
}
</script>

<template>
  <div v-if="visibleTags.length" class="flex flex-wrap items-center gap-1">
    <NTooltip v-for="(tag, idx) in visibleTags" :key="`${tag.channel}_${idx}`" trigger="hover">
      <template #trigger>
        <span class="proc-pill max-w-[144px] cursor-help !px-1.5 !py-0 !text-[11px]" :class="toneClass(tag.tone)">
          <span
            class="h-1.5 w-1.5 shrink-0 rounded-full"
            :class="
              tag.tone === 'error'
                ? 'bg-rose-600 dark:bg-rose-400'
                : tag.tone === 'warning'
                  ? 'bg-amber-600 dark:bg-amber-400'
                  : tag.tone === 'success'
                    ? 'bg-emerald-600 dark:bg-emerald-400'
                    : 'bg-slate-500 dark:bg-slate-400'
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
