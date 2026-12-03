<script setup lang="ts">
import { computed } from 'vue';
import { Handle, Position } from '@vue-flow/core';
import { getOperatorLabel } from './int-constants';

defineOptions({ name: 'StFlowNode' });

export interface StNodeCardData {
  type: string;
  label: string;
  role: 'source' | 'transform' | 'police' | 'validator' | 'sink';
  summary?: string;
  outColCount?: number;
  errColCount?: number;
  selected?: boolean;
}

const props = defineProps<{
  id: string;
  data: StNodeCardData;
}>();

const isSource = computed(() => props.data.role === 'source');
const isSink = computed(() => props.data.role === 'sink');
const isValidator = computed(() => props.data.type === 'DataValidator' || props.data.role === 'validator');

const accentStyle = computed(() => {
  switch (props.data.role) {
    case 'source':
      return {
        topBar: 'bg-[#0e42d2]',
        border: 'border-slate-200/90 dark:border-white/15',
        badgeBg: 'bg-[#0e42d2]/10 text-[#0e42d2] dark:bg-blue-500/20 dark:text-blue-300',
        roleLabel: '输入源'
      };
    case 'police':
      return {
        topBar: 'bg-amber-500',
        border: 'border-amber-300/80 dark:border-amber-500/35',
        badgeBg: 'bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
        roleLabel: '标准落标'
      };
    case 'validator':
      return {
        topBar: 'bg-orange-500',
        border: 'border-orange-300/80 dark:border-orange-500/35',
        badgeBg: 'bg-orange-500/12 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300',
        roleLabel: '质量门禁'
      };
    case 'sink':
      return props.data.type === 'ProblemSink'
        ? {
            topBar: 'bg-rose-500',
            border: 'border-rose-300/80 dark:border-rose-500/35',
            badgeBg: 'bg-rose-500/12 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
            roleLabel: '问题隔离库'
          }
        : {
            topBar: 'bg-emerald-500',
            border: 'border-emerald-300/80 dark:border-emerald-500/35',
            badgeBg: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
            roleLabel: '输出目标'
          };
    default:
      return {
        topBar: 'bg-indigo-500',
        border: 'border-indigo-200/90 dark:border-indigo-500/30',
        badgeBg: 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
        roleLabel: '清洗转换'
      };
  }
});
</script>

<template>
  <div
    class="relative min-w-220px max-w-260px overflow-hidden rd-12px border bg-white shadow-sm transition-all dark:bg-[#181b22]"
    :class="[
      accentStyle.border,
      data.selected ? 'border-[#0e42d2] ring-2 ring-[#0e42d2]/25 shadow-md dark:border-blue-400' : 'hover:shadow'
    ]"
  >
    <!-- 顶部品牌色条 -->
    <div class="h-3.5px w-full" :class="accentStyle.topBar" />

    <div class="px-12px py-9px">
      <!-- 左侧输入桩 -->
      <Handle
        v-if="!isSource"
        id="in"
        type="target"
        :position="Position.Left"
        class="!h-10px !w-10px !border-2 !border-white !bg-slate-400"
      />

      <div class="flex items-center justify-between gap-6px">
        <span class="rd-5px px-6px py-1px text-10px font-700" :class="accentStyle.badgeBg">
          {{ accentStyle.roleLabel }}
        </span>
        <span class="truncate text-10px text-slate-400">{{ getOperatorLabel(data.type) }}</span>
      </div>

      <div class="mt-6px truncate text-13px text-slate-800 font-700 dark:text-slate-100">
        {{ data.label }}
      </div>

      <div v-if="data.summary" class="mt-3px truncate font-mono text-11px text-slate-500 dark:text-slate-400">
        {{ data.summary }}
      </div>

      <div
        class="mt-7px flex items-center justify-between border-t border-slate-100 pt-5px text-10px text-slate-400 dark:border-white/8"
      >
        <span class="font-mono">输出 {{ data.outColCount ?? 0 }} 列</span>
        <span v-if="isValidator" class="font-600 text-rose-600 dark:text-rose-300">合规 / 脏旁路</span>
        <span v-else class="font-mono">{{ id }}</span>
      </div>

      <!-- 常规右侧出口 -->
      <Handle
        v-if="!isSink && !isValidator"
        id="main"
        type="source"
        :position="Position.Right"
        class="!h-10px !w-10px !border-2 !border-white !bg-[#0e42d2]"
      />

      <!-- DataValidator 双出口：合规主流(绿) + 脏数据旁路(红) -->
      <template v-if="isValidator">
        <Handle
          id="main"
          type="source"
          :position="Position.Right"
          :style="{ top: '36%' }"
          class="!h-11px !w-11px !border-2 !border-white !bg-emerald-500"
        />
        <Handle
          id="error"
          type="source"
          :position="Position.Right"
          :style="{ top: '76%' }"
          class="!h-11px !w-11px !border-2 !border-white !bg-rose-500"
        />
        <span class="pointer-events-none absolute right-14px top-30% text-9.5px text-emerald-600 font-700">合规</span>
        <span class="pointer-events-none absolute right-14px top-70% text-9.5px text-rose-600 font-700">脏旁路</span>
      </template>
    </div>
  </div>
</template>
