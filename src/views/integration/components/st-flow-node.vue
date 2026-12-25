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
        rail: 'bg-[#2563EB] dark:bg-blue-400',
        badge: 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-blue-500/18 dark:text-blue-300',
        roleLabel: '输入源'
      };
    case 'police':
      return {
        rail: 'bg-[#7C3AED] dark:bg-violet-400',
        badge: 'bg-[#F5F3FF] text-[#6D28D9] dark:bg-violet-500/18 dark:text-violet-300',
        roleLabel: '标准落标'
      };
    case 'validator':
      return {
        rail: 'bg-[#D97706] dark:bg-amber-400',
        badge: 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-500/18 dark:text-amber-300',
        roleLabel: '质量门禁'
      };
    case 'sink':
      return props.data.type === 'ProblemSink'
        ? {
            rail: 'bg-[#C81E2B] dark:bg-rose-400',
            badge: 'bg-[#FEF2F2] text-[#C81E2B] dark:bg-rose-500/18 dark:text-rose-300',
            roleLabel: '问题隔离库'
          }
        : {
            rail: 'bg-[#047857] dark:bg-emerald-400',
            badge: 'bg-[#ECFDF5] text-[#047857] dark:bg-emerald-500/18 dark:text-emerald-300',
            roleLabel: '输出目标'
          };
    default:
      return {
        rail: 'bg-[#0284C7] dark:bg-sky-400',
        badge: 'bg-[#F0F9FF] text-[#0369A1] dark:bg-sky-500/18 dark:text-sky-300',
        roleLabel: '清洗转换'
      };
  }
});
</script>

<template>
  <div
    class="group relative min-w-236px max-w-276px rd-11px border border-[#0F172A]/[0.09] bg-white pl-3.5px transition-all dark:border-white/12 dark:bg-[#161922]"
    :class="
      data.selected
        ? 'border-[#2563EB] ring-2 ring-[#2563EB]/22 shadow-[0_6px_18px_rgba(37,99,235,0.14)] dark:border-blue-400 dark:ring-blue-400/25'
        : 'shadow-[0_1px_3px_rgba(15,23,42,0.06)] hover:border-[#0F172A]/20 hover:shadow-[0_4px_12px_rgba(15,23,42,0.09)] dark:hover:border-white/24'
    "
  >
    <!-- 左侧语义竖条 -->
    <div class="absolute bottom-0 left-0 top-0 w-3.5px rd-l-10px" :class="accentStyle.rail" />

    <!-- 左侧输入桩 -->
    <Handle
      v-if="!isSource"
      id="in"
      type="target"
      :position="Position.Left"
      class="!h-10px !w-10px !border-2 !border-white !bg-[#64748B] dark:!border-[#161922]"
    />

    <div class="px-12px py-10px">
      <!-- 顶部角色徽章 + 算子业务名 -->
      <div class="flex items-center justify-between gap-8px">
        <span
          class="inline-flex items-center gap-4px rd-full px-7px py-1.5px text-11.5px font-600 leading-none"
          :class="accentStyle.badge"
        >
          <icon-carbon-data-base v-if="data.role === 'source'" class="text-11.5px" />
          <icon-carbon-security v-else-if="data.role === 'police'" class="text-11.5px" />
          <icon-carbon-warning-alt v-else-if="data.role === 'validator'" class="text-11.5px" />
          <icon-carbon-data-table v-else-if="data.role === 'sink'" class="text-11.5px" />
          <icon-carbon-flow-data v-else class="text-11.5px" />
          <span>{{ accentStyle.roleLabel }}</span>
        </span>
        <span class="truncate text-11.5px text-[#526074] dark:text-[#98A2B3]">
          {{ getOperatorLabel(data.type) }}
        </span>
      </div>

      <!-- 节点标题 -->
      <div class="mt-7px truncate text-13.5px text-[#0F172A] font-600 leading-snug dark:text-[#F1F5F9]">
        {{ data.label }}
      </div>

      <!-- 节点配置摘要 -->
      <div v-if="data.summary" class="mt-3px truncate font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">
        {{ data.summary }}
      </div>

      <!-- DataValidator 双出口指示行（清晰对齐左右 Handle，杜绝文字压盖） -->
      <div
        v-if="isValidator"
        class="mt-8px flex flex-col gap-5px border-t border-[#0F172A]/[0.06] pt-7px dark:border-white/8"
      >
        <div class="flex items-center justify-between text-11.5px">
          <span class="font-mono text-[#526074] tabular-nums dark:text-[#98A2B3]">
            输出 {{ data.outColCount ?? 0 }} 列
          </span>
          <span
            class="inline-flex items-center gap-4px rd-full bg-[#ECFDF5] px-7px py-1px text-11.5px text-[#047857] font-600 dark:bg-emerald-500/18 dark:text-emerald-300"
          >
            合规主流
          </span>
        </div>
        <div class="flex items-center justify-between text-11.5px">
          <span class="font-mono text-[#526074] tabular-nums dark:text-[#98A2B3]">
            {{ data.errColCount ? `诊断 ${data.errColCount} 列` : '异常隔离' }}
          </span>
          <span
            class="inline-flex items-center gap-4px rd-full bg-[#FEF2F2] px-7px py-1px text-11.5px text-[#C81E2B] font-600 dark:bg-rose-500/18 dark:text-rose-300"
          >
            脏数据旁路
          </span>
        </div>
      </div>

      <!-- 常规节点底栏 -->
      <div
        v-else
        class="mt-8px flex items-center justify-between border-t border-[#0F172A]/[0.06] pt-6px text-11.5px text-[#526074] dark:border-white/8 dark:text-[#98A2B3]"
      >
        <span class="font-mono tabular-nums">输出 {{ data.outColCount ?? 0 }} 列</span>
        <span class="font-mono opacity-0 transition-opacity group-hover:opacity-100">{{ id }}</span>
      </div>
    </div>

    <!-- 常规右侧出口 -->
    <Handle
      v-if="!isSink && !isValidator"
      id="main"
      type="source"
      :position="Position.Right"
      class="!h-10px !w-10px !border-2 !border-white !bg-[#2563EB] dark:!border-[#161922] dark:!bg-blue-400"
    />

    <!-- DataValidator 双出口：与底部两行微胶囊垂直居中精确对齐 -->
    <template v-if="isValidator">
      <Handle
        id="main"
        type="source"
        :position="Position.Right"
        :style="{ bottom: '38px', top: 'auto' }"
        class="!h-11px !w-11px !border-2 !border-white !bg-[#047857] dark:!border-[#161922] dark:!bg-emerald-400"
      />
      <Handle
        id="error"
        type="source"
        :position="Position.Right"
        :style="{ bottom: '13px', top: 'auto' }"
        class="!h-11px !w-11px !border-2 !border-white !bg-[#C81E2B] dark:!border-[#161922] dark:!bg-rose-400"
      />
    </template>
  </div>
</template>
