<script setup lang="ts">
import type { IntTermKey } from './int-constants';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'IntKpiStrip' });

export interface IntKpiCardItem {
  key: string;
  label: string;
  term?: IntTermKey;
  value: string | number;
  unit?: string;
  subLabel?: string;
  badgeText?: string;
  badgeTone?: 'primary' | 'success' | 'warning' | 'error' | 'muted';
  tone?: 'primary' | 'success' | 'warning' | 'error';
  icon?: 'tasks' | 'stream' | 'rows' | 'check' | 'alert' | 'speed' | 'cluster';
  clickable?: boolean;
  active?: boolean;
}

defineProps<{
  items: IntKpiCardItem[];
}>();

const emit = defineEmits<{
  (e: 'select', key: string): void;
}>();

function iconToneClass(tone?: string) {
  switch (tone) {
    case 'success':
      return 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-300';
    case 'warning':
      return 'bg-amber-500/12 text-amber-600 dark:bg-amber-500/18 dark:text-amber-300';
    case 'error':
      return 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/18 dark:text-rose-300';
    default:
      return 'bg-[#0e42d2]/10 text-[#0e42d2] dark:bg-blue-500/18 dark:text-blue-300';
  }
}

function badgeToneClass(tone?: string) {
  switch (tone) {
    case 'success':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'warning':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    case 'error':
      return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
    case 'primary':
      return 'border-[#0e42d2]/25 bg-[#0e42d2]/10 text-[#0e42d2] dark:border-blue-400/30 dark:bg-blue-500/16 dark:text-blue-300';
    default:
      return 'border-slate-300/60 bg-slate-100 text-slate-600 dark:border-white/12 dark:bg-white/6 dark:text-slate-300';
  }
}
</script>

<template>
  <section class="grid grid-cols-1 gap-12px sm:grid-cols-2 xl:grid-cols-4">
    <div
      v-for="item in items"
      :key="item.key"
      class="group relative overflow-hidden rd-12px border bg-white px-16px py-14px shadow-sm transition-all duration-250 dark:bg-[#181b22]"
      :class="[
        item.clickable ? 'cursor-pointer hover:-translate-y-2px hover:shadow-md' : '',
        item.active
          ? 'border-[#0e42d2] ring-1 ring-[#0e42d2]/30 dark:border-blue-400'
          : 'border-slate-200/90 hover:border-[#0e42d2]/45 dark:border-white/10 dark:hover:border-blue-400/40'
      ]"
      @click="item.clickable && emit('select', item.key)"
    >
      <!-- 右下角轻量几何水印 -->
      <svg
        class="pointer-events-none absolute -bottom-10px -right-10px h-72px w-72px text-slate-900 opacity-[0.045] transition-all duration-300 group-hover:scale-110 group-hover:opacity-[0.09] dark:text-white"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <template v-if="item.icon === 'stream'">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </template>
        <template v-else-if="item.icon === 'rows'">
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        </template>
        <template v-else-if="item.icon === 'check'">
          <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
          <path d="M22 4L12 14.01l-3-3" />
        </template>
        <template v-else-if="item.icon === 'alert'">
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </template>
        <template v-else>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </template>
      </svg>

      <div class="relative z-10 flex items-center gap-14px">
        <div
          class="h-40px w-40px flex shrink-0 items-center justify-center rd-10px transition-transform duration-250 group-hover:scale-105"
          :class="iconToneClass(item.tone)"
        >
          <svg class="h-20px w-20px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
            <template v-if="item.icon === 'stream'">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </template>
            <template v-else-if="item.icon === 'rows'">
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
              <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
            </template>
            <template v-else-if="item.icon === 'check'">
              <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
              <path d="M22 4L12 14.01l-3-3" />
            </template>
            <template v-else-if="item.icon === 'alert'">
              <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </template>
            <template v-else-if="item.icon === 'speed'">
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 15 15" />
            </template>
            <template v-else>
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </template>
          </svg>
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-3px text-12px text-slate-500 font-500 dark:text-slate-400">
            <span class="truncate">{{ item.label }}</span>
            <IntTermHelp v-if="item.term" :term="item.term" />
          </div>
          <div class="mt-4px flex flex-wrap items-baseline gap-6px">
            <span class="text-23px text-slate-800 font-700 leading-none tracking-tight tabular-nums dark:text-slate-50">
              {{ item.value }}
            </span>
            <span v-if="item.unit" class="text-12px text-slate-400">{{ item.unit }}</span>
            <span
              v-if="item.badgeText"
              class="rd-full border px-7px py-1px text-10.5px font-600 leading-tight"
              :class="badgeToneClass(item.badgeTone)"
            >
              {{ item.badgeText }}
            </span>
          </div>
          <div v-if="item.subLabel" class="mt-4px truncate text-11px text-slate-400 dark:text-slate-400">
            {{ item.subLabel }}
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
