<script setup lang="ts">
import { computed } from 'vue';
import { Handle, Position } from '@vue-flow/core';

defineOptions({ name: 'MacroGroupNode' });

export interface MacroNodeCardData {
  node: Api.Governance.MacroNode;
  onSelect?: (node: Api.Governance.MacroNode) => void;
}

const props = defineProps<{
  data: MacroNodeCardData;
}>();

const hasAlert = computed(() => (props.data.node.openAlertCount || 0) > 0);
</script>

<template>
  <div
    class="relative w-210px cursor-pointer select-none rd-10px border bg-white px-14px py-12px shadow-sm transition-all hover:shadow-md dark:bg-#1e2128"
    :class="
      hasAlert
        ? 'border-rose-400/90 shadow-[0_0_0_2px_rgba(244,63,94,0.14)] dark:border-rose-500/80'
        : 'border-slate-200/90 hover:border-primary/70 dark:border-white/12'
    "
    @click="data.onSelect?.(data.node)"
  >
    <Handle
      id="in"
      type="target"
      :position="Position.Left"
      class="!h-8px !w-8px !border-2 !border-white !bg-primary dark:!border-#1e2128"
    />
    <Handle
      id="out"
      type="source"
      :position="Position.Right"
      class="!h-8px !w-8px !border-2 !border-white !bg-primary dark:!border-#1e2128"
    />

    <div class="flex items-start justify-between gap-8px">
      <div class="min-w-0 flex-1">
        <div class="truncate text-13.5px text-slate-900 font-700 dark:text-slate-50" :title="data.node.label">
          {{ data.node.label }}
        </div>
        <div v-if="data.node.subLabel" class="mt-2px truncate text-11px text-slate-400" :title="data.node.subLabel">
          {{ data.node.subLabel }}
        </div>
      </div>
      <NTag v-if="hasAlert" size="tiny" :bordered="false" type="error" class="shrink-0">
        {{ data.node.openAlertCount }} 风险
      </NTag>
    </div>

    <div
      class="mt-10px flex items-center justify-between border-t border-slate-100 pt-8px text-11.5px dark:border-white/8"
    >
      <span class="text-slate-500">纳入资产</span>
      <span class="text-14px text-primary font-700 font-mono">{{ data.node.assetCount }}</span>
    </div>
  </div>
</template>
