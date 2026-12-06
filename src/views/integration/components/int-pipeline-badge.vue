<script setup lang="ts">
import { computed } from 'vue';
import { NTooltip } from 'naive-ui';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';

defineOptions({ name: 'IntPipelineBadge' });

interface Props {
  sourceType?: string;
  sourceName?: string;
  targetType?: string;
  targetName?: string;
  syncType?: string;
  jobMode?: string;
}

const props = withDefaults(defineProps<Props>(), {
  sourceType: 'postgresql',
  sourceName: '—',
  targetType: 'doris',
  targetName: '—',
  syncType: 'INCREMENT',
  jobMode: 'BATCH'
});

const modeLabel = computed(() => {
  if (props.jobMode === 'MULTI_TABLE') return '整库多表';
  if (props.jobMode === 'STREAMING' || props.syncType === 'CDC') return '变更数据捕获（CDC）';
  if (props.syncType === 'FULL') return '全量同步';
  return '增量水位同步';
});

/** 列表内隐藏 schema. 前缀释放表名可视空间，完整路径在 Tooltip 与速览抽屉展示 */
function shortTableName(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '未绑定';
  const dotIdx = s.lastIndexOf('.');
  return dotIdx > 0 && dotIdx < s.length - 1 ? s.slice(dotIdx + 1) : s;
}

const displaySource = computed(() => shortTableName(props.sourceName));
const displayTarget = computed(() => shortTableName(props.targetName));
</script>

<template>
  <NTooltip placement="top" :delay="160">
    <template #trigger>
      <div class="w-full grid grid-cols-[minmax(0,1fr)_18px_minmax(0,1fr)] items-center gap-6px">
        <span class="min-w-0 flex items-center gap-6px">
          <DatasourceTypeIcon :type="sourceType" :size="16" :framed="false" class="shrink-0" />
          <span class="truncate font-mono text-12.5px text-[#17171A] dark:text-slate-100">
            {{ displaySource }}
          </span>
        </span>

        <span aria-hidden="true" class="text-center text-12px text-[#94A3B8] select-none dark:text-slate-500">→</span>

        <span class="min-w-0 flex items-center gap-6px">
          <DatasourceTypeIcon :type="targetType" :size="16" :framed="false" class="shrink-0" />
          <span class="truncate font-mono text-12.5px text-[#475569] dark:text-slate-300">
            {{ displayTarget }}
          </span>
        </span>
      </div>
    </template>
    <div class="max-w-440px font-mono text-12px leading-relaxed">
      <div>源端（{{ sourceType }}）：{{ sourceName || '未绑定' }}</div>
      <div>目标（{{ targetType }}）：{{ targetName || '未绑定' }}</div>
      <div class="mt-2px opacity-80">同步模式：{{ modeLabel }}</div>
    </div>
  </NTooltip>
</template>
