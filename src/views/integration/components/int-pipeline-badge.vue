<script setup lang="ts">
import { computed } from 'vue';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';

defineOptions({ name: 'IntPipelineBadge' });

interface Props {
  sourceType?: string;
  sourceName?: string;
  targetType?: string;
  targetName?: string;
  syncType?: string;
  jobMode?: string;
  compact?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  sourceType: 'postgresql',
  sourceName: '-',
  targetType: 'doris',
  targetName: '-',
  syncType: 'INCREMENT',
  jobMode: 'BATCH',
  compact: false
});

const modeLabel = computed(() => {
  if (props.jobMode === 'MULTI_TABLE') return '整库多表';
  if (props.jobMode === 'STREAMING' || props.syncType === 'CDC') return '实时 CDC';
  if (props.syncType === 'FULL') return '全量';
  return '增量';
});

const isStream = computed(() => props.jobMode === 'STREAMING' || props.syncType === 'CDC');
</script>

<template>
  <!-- 紧凑模式（用于表格列与顶部面包屑） -->
  <div v-if="compact" class="min-w-0 flex items-center gap-6px">
    <DatasourceTypeIcon :type="sourceType" :size="20" :framed="false" class="shrink-0" />
    <span class="max-w-150px truncate font-mono text-12px text-slate-700 dark:text-slate-200" :title="sourceName">
      {{ sourceName || '-' }}
    </span>
    <span
      class="shrink-0 rd-full px-6px py-1px text-10px font-600"
      :class="
        isStream
          ? 'bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
          : 'bg-[#0e42d2]/10 text-[#0e42d2] dark:bg-blue-500/20 dark:text-blue-300'
      "
    >
      {{ modeLabel }} →
    </span>
    <DatasourceTypeIcon :type="targetType" :size="20" :framed="false" class="shrink-0" />
    <span
      class="max-w-150px truncate font-mono text-12px text-[#0e42d2] font-500 dark:text-blue-300"
      :title="targetName"
    >
      {{ targetName || '-' }}
    </span>
  </div>

  <!-- 管道流视觉条（用于卡片与工作台顶部） -->
  <div
    v-else
    class="flex items-center gap-8px rd-10px border border-slate-200/80 bg-slate-50/80 px-10px py-8px dark:border-white/8 dark:bg-white/[0.03]"
  >
    <div class="min-w-0 flex flex-1 items-center gap-8px">
      <DatasourceTypeIcon :type="sourceType" :size="28" class="shrink-0" />
      <div class="min-w-0 flex-1">
        <div class="text-10px text-slate-400">源端资产</div>
        <div class="truncate font-mono text-12px text-slate-800 font-600 dark:text-slate-100" :title="sourceName">
          {{ sourceName || '未绑定源表' }}
        </div>
      </div>
    </div>

    <div class="flex shrink-0 flex-col items-center gap-2px px-4px">
      <span
        class="rd-full px-7px py-1px text-10px font-600 leading-tight"
        :class="
          isStream
            ? 'bg-amber-500/15 text-amber-700 dark:bg-amber-500/22 dark:text-amber-300'
            : 'bg-[#0e42d2]/10 text-[#0e42d2] dark:bg-blue-500/20 dark:text-blue-300'
        "
      >
        {{ modeLabel }}
      </span>
      <div class="flex items-center">
        <span class="h-1.5px w-22px bg-slate-300 dark:bg-slate-600" />
        <span class="text-10px text-slate-400 leading-none">▸</span>
      </div>
    </div>

    <div class="min-w-0 flex flex-1 items-center gap-8px">
      <DatasourceTypeIcon :type="targetType" :size="28" class="shrink-0" />
      <div class="min-w-0 flex-1">
        <div class="text-10px text-slate-400">目标落库</div>
        <div class="truncate font-mono text-12px text-[#0e42d2] font-600 dark:text-blue-300" :title="targetName">
          {{ targetName || '未绑定目标表' }}
        </div>
      </div>
    </div>
  </div>
</template>
