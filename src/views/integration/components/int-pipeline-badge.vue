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

const sourceShortDs = computed(() => {
  const raw = props.sourceDsName || sourceParts.value.db || props.sourceType;
  return raw.replace(/^公安数仓\s*[·・-]\s*/, '');
});

const targetShortDs = computed(() => {
  const raw = props.targetDsName || targetParts.value.db || props.targetType;
  return raw.replace(/^公安数仓\s*[·・-]\s*/, '');
});
</script>

<template>
  <NTooltip placement="top" :delay="160">
    <template #trigger>
      <!-- Apple 轻量双轨链路：微边框图标托底 + 更充裕的表名展示宽度，聚焦源表 → 目标表瞬时扫读 -->
      <div class="inline-flex max-w-full items-center gap-7px">
        <!-- 源端节点 -->
        <div class="min-w-0 max-w-156px flex items-center gap-6px">
          <span
            class="int-pipe-icon shrink-0 border border-[#0F172A]/[0.06] bg-[#F8FAFC] dark:border-white/10 dark:bg-white/[0.06]"
          >
            <DatasourceTypeIcon :type="sourceType" :size="14" :framed="false" />
          </span>
          <div class="min-w-0 flex flex-col leading-tight">
            <span class="truncate font-mono text-12px text-[#0F172A] font-600 dark:text-slate-100">
              {{ sourceParts.table }}
            </span>
            <span class="mt-2px truncate text-11.5px text-[#526074] dark:text-[#98A2B3]">
              {{ sourceShortDs }}
            </span>
          </div>
        </div>

        <!-- 极简流向箭头（仅实时流保留呼吸绿点） -->
        <div class="flex shrink-0 items-center gap-2px px-1px select-none" aria-hidden="true">
          <span v-if="isStreaming" class="int-pulse-dot h-5px w-5px rd-full bg-[#0F8A43] dark:bg-emerald-400" />
          <svg
            class="h-13px w-13px"
            :class="isStreaming ? 'text-[#0F8A43] dark:text-emerald-400' : 'text-[#94A3B8] dark:text-slate-500'"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M2 8h11" />
            <path d="M9.5 4.5 13 8l-3.5 3.5" />
          </svg>
        </div>

        <!-- 目标端节点 -->
        <div class="min-w-0 max-w-164px flex items-center gap-6px">
          <span
            class="int-pipe-icon shrink-0 border border-[#0F172A]/[0.06] bg-[#F8FAFC] dark:border-white/10 dark:bg-white/[0.06]"
          >
            <DatasourceTypeIcon :type="targetType" :size="14" :framed="false" />
          </span>
          <div class="min-w-0 flex flex-col leading-tight">
            <span class="truncate font-mono text-12px text-[#0F172A] font-500 dark:text-slate-100">
              {{ targetParts.table }}
            </span>
            <span class="mt-2px truncate text-11.5px text-[#526074] dark:text-[#98A2B3]">
              {{ targetShortDs }}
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
.int-pipe-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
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
