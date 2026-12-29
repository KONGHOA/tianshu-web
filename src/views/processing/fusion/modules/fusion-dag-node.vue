<script setup lang="ts">
import { computed } from 'vue';
import { Handle, Position } from '@vue-flow/core';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';

defineOptions({ name: 'FusionDagNode' });

export interface FusionDagNodeData {
  kind: 'START' | 'SOURCE' | 'DOMAIN_GROUP' | 'MERGE';
  title: string;
  subtitle?: string;
  branchId?: CommonType.IdType | null;
  branchCode?: string;
  nodeType?: 'SOURCE_EXTRACT' | 'CUSTOM_SQL' | string;
  dsType?: string;
  domainLabel?: string;
  roleCount?: number;
  roleLabel?: string;
  mappedRatio?: string;
  authorityWeight?: number;
  enabled?: boolean;
  status?: string;
  durationMs?: number;
  rowCount?: number;
  errorMessage?: string;
  dimmed?: boolean;
  selected?: boolean;
  // START / MERGE / GROUP 扩展统计
  maxParallelBranches?: number;
  maxPerDatasource?: number;
  barrierPolicy?: string;
  scheduleSummary?: string;
  targetTableReady?: boolean;
  writeModeLabel?: string;
  groupTotal?: number;
  groupSuccess?: number;
  groupRunning?: number;
  groupFailed?: number;
  groupExpanded?: boolean;
}

const props = defineProps<{
  data: FusionDagNodeData;
}>();

const emit = defineEmits<{
  (e: 'toggleGroup', domainLabel: string): void;
}>();

const statusMeta = computed(() => {
  const st = (props.data.status || '').toUpperCase();
  if (st === 'RUNNING') {
    return {
      dot: 'bg-sky-500 animate-pulse',
      ring: 'border-sky-500/55 shadow-[0_0_0_2px_rgba(14,165,233,0.16)]',
      label: '运行中',
      tone: 'text-sky-600 dark:text-sky-300'
    };
  }
  if (st === 'SUCCESS' || st === 'REUSED') {
    return {
      dot: 'bg-emerald-500',
      ring: 'border-emerald-500/40',
      label: st === 'REUSED' ? '已复用' : '成功',
      tone: 'text-emerald-600 dark:text-emerald-300'
    };
  }
  if (st === 'FAILED') {
    return {
      dot: 'bg-rose-500',
      ring: 'border-rose-500/65 shadow-[0_0_0_2px_rgba(244,63,94,0.16)]',
      label: '失败',
      tone: 'text-rose-600 dark:text-rose-300'
    };
  }
  if (st === 'WAITING') {
    return {
      dot: 'bg-amber-400',
      ring: 'border-amber-400/45',
      label: '排队中',
      tone: 'text-amber-600 dark:text-amber-300'
    };
  }
  return {
    dot: 'bg-slate-300 dark:bg-slate-600',
    ring: 'border-[var(--proc-border-strong)]',
    label: '待执行',
    tone: 'proc-ink-3'
  };
});

function formatDur(ms?: number) {
  if (!ms || ms <= 0) return '';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
</script>

<template>
  <!-- 1. 顶部触发与并发槽位控制入口节点（双击配置调度与并发） -->
  <div
    v-if="data.kind === 'START'"
    class="dag-node-card flex min-w-[288px] cursor-pointer items-center justify-between gap-3 rounded-full border border-[var(--proc-accent-border)] bg-[var(--proc-bg-surface)] px-4 py-2 shadow-sm transition-all hover:shadow-md"
    :class="{ 'opacity-30': data.dimmed, 'ring-2 ring-[var(--proc-accent)]': data.selected }"
    title="双击配置定时调度、上游联动与并发槽位"
  >
    <div class="flex items-center gap-2">
      <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--proc-accent)] text-white">
        <icon-carbon-play-filled-alt class="text-12px" />
      </span>
      <div>
        <div class="flex items-center gap-1.5 text-xs font-semibold proc-ink-1">
          <span>{{ data.title }}</span>
          <span
            v-if="data.scheduleSummary"
            class="rounded-full bg-[var(--proc-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--proc-accent)]"
          >
            {{ data.scheduleSummary }}
          </span>
        </div>
        <div class="font-mono text-[10.5px] proc-ink-3">
          并发 {{ data.maxParallelBranches || 6 }} · 单库 {{ data.maxPerDatasource || 2 }} · 双击配调度
        </div>
      </div>
    </div>
    <Handle type="source" :position="Position.Bottom" class="!h-2 !w-2 !bg-[var(--proc-accent)]" />
  </div>

  <!-- 2. 按来源域折叠汇总节点（40+ 源表时一键降噪） -->
  <div
    v-else-if="data.kind === 'DOMAIN_GROUP'"
    class="dag-node-card w-[264px] cursor-pointer rounded-xl border bg-[var(--proc-bg-surface)] p-3 shadow-sm transition-all hover:border-[var(--proc-accent)]"
    :class="[
      data.groupFailed && data.groupFailed > 0 ? 'border-rose-500/60' : 'border-[var(--proc-border-strong)]',
      { 'opacity-25': data.dimmed }
    ]"
    @click.stop="emit('toggleGroup', data.domainLabel || data.title)"
  >
    <Handle type="target" :position="Position.Top" class="!h-2 !w-2 !bg-slate-400" />
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <icon-carbon-folders class="shrink-0 text-14px text-[var(--proc-accent)]" />
        <span class="truncate text-xs font-semibold proc-ink-1">{{ data.title }}</span>
      </div>
      <span
        class="rounded-full bg-[var(--proc-accent-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--proc-accent)]"
      >
        {{ data.groupTotal || 0 }} 表
      </span>
    </div>
    <div class="mt-2 flex items-center justify-between text-[11px] proc-tabular">
      <div class="flex items-center gap-2 font-mono">
        <span class="text-emerald-600 dark:text-emerald-300">成功 {{ data.groupSuccess || 0 }}</span>
        <span v-if="(data.groupRunning || 0) > 0" class="text-sky-600 dark:text-sky-300">
          运行 {{ data.groupRunning }}
        </span>
        <span v-if="(data.groupFailed || 0) > 0" class="font-semibold text-rose-600 dark:text-rose-300">
          失败 {{ data.groupFailed }}
        </span>
      </div>
      <span class="text-[10.5px] text-[var(--proc-accent)]">点击展开 ▾</span>
    </div>
    <Handle type="source" :position="Position.Bottom" class="!h-2 !w-2 !bg-slate-400" />
  </div>

  <!-- 3. 底部 Stage 2 主题汇聚与裁决节点（双击查看目标建表态与汇聚 SQL） -->
  <div
    v-else-if="data.kind === 'MERGE'"
    class="dag-node-card w-[320px] cursor-pointer rounded-xl border-2 bg-[var(--proc-bg-surface)] px-3.5 py-2.5 shadow-md transition-all hover:border-[var(--proc-accent)]"
    :class="[statusMeta.ring, data.selected ? 'ring-2 ring-[var(--proc-accent)]' : '', { 'opacity-25': data.dimmed }]"
    title="双击查看目标建表状态、分区写入策略与 Stage 2 汇聚 SQL"
  >
    <Handle type="target" :position="Position.Top" class="!h-2.5 !w-2.5 !bg-[var(--proc-accent)]" />
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span
          class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--proc-accent-soft)] text-[var(--proc-accent)]"
        >
          <icon-carbon-data-vis4 class="text-14px" />
        </span>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="truncate text-xs font-semibold proc-ink-1">{{ data.title }}</span>
            <span
              class="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold"
              :class="
                data.targetTableReady
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              "
            >
              {{ data.targetTableReady ? '已建表' : '待建表' }}
            </span>
          </div>
          <div class="truncate font-mono text-[10.5px] proc-ink-3">{{ data.subtitle }}</div>
        </div>
      </div>
      <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium" :class="statusMeta.tone">
        <span class="h-1.5 w-1.5 rounded-full" :class="statusMeta.dot" />
        {{ statusMeta.label }}
      </span>
    </div>
    <div
      class="mt-2 flex items-center justify-between border-t border-[var(--proc-border)] pt-1.5 text-[10.5px] proc-ink-3"
    >
      <span>{{ data.writeModeLabel || '敏感级就高 · 双击看SQL' }}</span>
      <span v-if="data.rowCount !== undefined && data.rowCount > 0" class="font-mono font-semibold proc-ink-1">
        {{ data.rowCount.toLocaleString() }} 行
      </span>
      <span v-else class="text-[10px] text-[var(--proc-accent)]">双击建表 / 看SQL</span>
    </div>
  </div>

  <!-- 4. Stage 1 标准源表独立原子抽取节点（1 物理源表 = 1 节点，双击直接预览或自定义编辑 SQL） -->
  <div
    v-else
    class="dag-node-card w-[232px] cursor-pointer rounded-xl border bg-[var(--proc-bg-surface)] px-3 py-2 shadow-sm transition-all hover:border-[var(--proc-accent)]"
    :class="[
      statusMeta.ring,
      data.selected ? 'ring-2 ring-[var(--proc-accent)]' : '',
      data.enabled === false ? 'border-dashed opacity-55' : '',
      { 'opacity-20': data.dimmed }
    ]"
    title="单击选中 · 双击预览或自定义编辑该节点 SQL"
  >
    <Handle type="target" :position="Position.Top" class="!h-1.5 !w-1.5 !bg-slate-400" />
    <div class="flex items-start justify-between gap-1.5">
      <div class="flex min-w-0 items-center gap-1.5">
        <DatasourceTypeIcon :type="data.dsType || 'doris'" :size="15" class="shrink-0" />
        <span class="truncate text-xs font-semibold proc-ink-1" :title="data.title">{{ data.title }}</span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <span
          v-if="data.nodeType === 'CUSTOM_SQL'"
          class="rounded bg-amber-500/15 px-1 py-0.5 text-[9.5px] font-semibold text-amber-700 dark:text-amber-300"
        >
          自定义SQL
        </span>
        <span class="mt-0.5 h-2 w-2 shrink-0 rounded-full" :class="statusMeta.dot" :title="statusMeta.label" />
      </div>
    </div>

    <div class="mt-1 flex items-center justify-between gap-1 font-mono text-[10.5px] proc-ink-3">
      <span class="truncate" :title="data.subtitle">{{ data.subtitle }}</span>
      <span v-if="data.mappedRatio" class="shrink-0 proc-tabular">{{ data.mappedRatio }}</span>
    </div>

    <div class="mt-1.5 flex items-center justify-between gap-1 border-t border-[var(--proc-border)] pt-1 text-[10px]">
      <span
        v-if="(data.roleCount || 0) > 1"
        class="truncate rounded bg-amber-500/12 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300"
        :title="data.roleLabel"
      >
        含 {{ data.roleCount }} 角色
      </span>
      <span v-else class="truncate proc-ink-3">{{ data.roleLabel || '主实体' }}</span>

      <span class="shrink-0 font-mono proc-tabular" :class="statusMeta.tone">
        <template v-if="data.enabled === false">已停用</template>
        <template v-else-if="data.status === 'FAILED'">失败</template>
        <template v-else-if="data.rowCount !== undefined && data.rowCount > 0">
          {{ data.rowCount.toLocaleString() }}行{{
            formatDur(data.durationMs) ? ` · ${formatDur(data.durationMs)}` : ''
          }}
        </template>
        <template v-else>{{ statusMeta.label }}</template>
      </span>
    </div>
    <Handle type="source" :position="Position.Bottom" class="!h-1.5 !w-1.5 !bg-slate-400" />
  </div>
</template>
