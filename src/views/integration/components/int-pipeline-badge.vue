<script setup lang="ts">
import { computed } from 'vue';
import { NTooltip } from 'naive-ui';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';

defineOptions({ name: 'IntPipelineBadge' });

interface Props {
  sourceType?: string;
  sourceDsName?: string;
  sourceName?: string;
  targetType?: string;
  targetDsName?: string;
  targetName?: string;
  syncType?: string;
  jobMode?: string;
}

const props = withDefaults(defineProps<Props>(), {
  sourceType: 'postgresql',
  sourceDsName: '',
  sourceName: '—',
  targetType: 'doris',
  targetDsName: '',
  targetName: '—',
  syncType: 'INCREMENT',
  jobMode: 'BATCH'
});

const isStreaming = computed(() => props.jobMode === 'STREAMING' || props.syncType === 'CDC');

const modeShort = computed(() => {
  if (props.jobMode === 'MULTI_TABLE') return '整库';
  if (isStreaming.value) return '实时流';
  if (props.syncType === 'FULL') return '全量';
  return '增量';
});

const modeLabel = computed(() => {
  if (props.jobMode === 'MULTI_TABLE') return '整库多表同步';
  if (isStreaming.value) return '变更数据捕获（CDC 实时流）';
  if (props.syncType === 'FULL') return '全量离线同步';
  return '增量水位同步';
});

function splitTablePath(raw?: string): { db: string; table: string } {
  const s = (raw || '').trim();
  if (!s) return { db: '', table: '未绑定' };
  const dotIdx = s.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < s.length - 1) {
    return { db: s.slice(0, dotIdx), table: s.slice(dotIdx + 1) };
  }
  return { db: '', table: s };
}

const sourceParts = computed(() => splitTablePath(props.sourceName));
const targetParts = computed(() => splitTablePath(props.targetName));

const sourceSubLabel = computed(() => {
  if (props.sourceDsName && sourceParts.value.db) return `${props.sourceDsName} · ${sourceParts.value.db}`;
  return props.sourceDsName || sourceParts.value.db || props.sourceType;
});

const targetSubLabel = computed(() => {
  if (props.targetDsName && targetParts.value.db) return `${props.targetDsName} · ${targetParts.value.db}`;
  return props.targetDsName || targetParts.value.db || props.targetType;
});
</script>

<template>
  <NTooltip placement="top" :delay="160">
    <template #trigger>
      <!-- 紧凑自然宽度排布：绝不被宽列拉伸撕裂，源端→模式→目标端始终浑然一体 -->
      <div class="inline-flex max-w-full items-center gap-8px py-2px">
        <!-- 源端节点 -->
        <div class="int-endpoint min-w-0 max-w-176px flex items-center gap-7px">
          <span class="int-pipe-icon shrink-0">
            <DatasourceTypeIcon :type="sourceType" :size="15" :framed="false" />
          </span>
          <div class="min-w-0 flex flex-col leading-tight">
            <span class="truncate font-mono text-12.5px text-[#0F172A] font-600 dark:text-slate-100">
              {{ sourceParts.table }}
            </span>
            <span class="mt-2px truncate text-11px text-[#526074] dark:text-[#98A2B3]">
              {{ sourceSubLabel }}
            </span>
          </div>
        </div>

        <!-- 紧凑管道连接器 -->
        <div class="flex shrink-0 items-center gap-3px select-none" aria-hidden="true">
          <span class="h-1px w-8px bg-[#CBD5E1] dark:bg-white/22" />
          <span
            class="inline-flex items-center gap-4px rd-full px-7px py-1.5px text-11px font-500 leading-14px"
            :class="
              isStreaming
                ? 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/18 dark:text-emerald-300'
                : 'bg-[#F1F5F9] text-[#475569] dark:bg-white/[0.08] dark:text-[#CBD5E1]'
            "
          >
            <span v-if="isStreaming" class="int-pulse-dot h-5px w-5px rd-full bg-[#0F8A43] dark:bg-emerald-400" />
            {{ modeShort }}
          </span>
          <svg
            class="h-12px w-12px text-[#64748B] dark:text-[#98A2B3]"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M2 8h10.5" />
            <path d="M9.5 4.5 13 8l-3.5 3.5" />
          </svg>
        </div>

        <!-- 目标端节点 -->
        <div class="int-endpoint min-w-0 max-w-188px flex items-center gap-7px">
          <span class="int-pipe-icon shrink-0">
            <DatasourceTypeIcon :type="targetType" :size="15" :framed="false" />
          </span>
          <div class="min-w-0 flex flex-col leading-tight">
            <span class="truncate font-mono text-12.5px text-[#1E293B] font-500 dark:text-slate-100">
              {{ targetParts.table }}
            </span>
            <span class="mt-2px truncate text-11px text-[#526074] dark:text-[#98A2B3]">
              {{ targetSubLabel }}
            </span>
          </div>
        </div>
      </div>
    </template>

    <div class="max-w-440px flex flex-col gap-3px font-mono text-12px leading-relaxed">
      <div>源端：{{ sourceDsName ? `${sourceDsName} · ` : '' }}{{ sourceName || '未绑定' }}</div>
      <div>目标：{{ targetDsName ? `${targetDsName} · ` : '' }}{{ targetName || '未绑定' }}</div>
      <div class="mt-2px font-sans text-11.5px opacity-85">同步方式：{{ modeLabel }}</div>
    </div>
  </NTooltip>
</template>

<style scoped>
.int-endpoint {
  padding: 5px 9px 5px 6px;
  border-radius: 8px;
  background-color: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

:global(.dark) .int-endpoint {
  background-color: rgba(255, 255, 255, 0.035);
  border-color: rgba(255, 255, 255, 0.08);
}

.int-pipe-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.07);
}

:global(.dark) .int-pipe-icon {
  background-color: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
}

.int-pulse-dot {
  animation: int-soft-pulse 2.2s ease-in-out infinite;
}

@keyframes int-soft-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.42;
  }
}

@media (prefers-reduced-motion: reduce) {
  .int-pulse-dot {
    animation: none;
  }
}
</style>
