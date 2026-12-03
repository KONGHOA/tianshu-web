<script setup lang="ts">
import { computed, h, ref } from 'vue';
import { type DataTableColumns, NButton, NDataTable, NDrawer, NDrawerContent, NSpace } from 'naive-ui';

defineOptions({ name: 'OverviewAppendixDrawer' });

const props = defineProps<{
  show: boolean;
  rows: Api.Integration.OverviewAppendixAKpi[];
  compliantCount: number;
  exporting: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'export', format: 'xlsx' | 'csv'): void;
}>();

const filterMode = ref<'ALL' | 'WARN'>('ALL');

const warnCount = computed(() => Math.max(0, props.rows.length - props.compliantCount));

const filteredRows = computed(() => {
  if (filterMode.value === 'WARN') {
    return props.rows.filter(r => r.status !== 'COMPLIANT' && r.status !== 'PASS');
  }
  return props.rows;
});

const columns: DataTableColumns<Api.Integration.OverviewAppendixAKpi> = [
  {
    title: '编码',
    key: 'code',
    width: 68,
    render: r => h('span', { class: 'font-mono text-12px text-slate-500 tabular-nums dark:text-slate-400' }, r.code)
  },
  {
    title: '表 A.1 考核指标',
    key: 'name',
    width: 185,
    ellipsis: { tooltip: true }
  },
  {
    title: '指标口径',
    key: 'description',
    minWidth: 190,
    ellipsis: { tooltip: true },
    render: r => h('span', { class: 'text-12px text-slate-500 dark:text-slate-400' }, r.description || '—')
  },
  {
    title: '实测值',
    key: 'currentValue',
    width: 145,
    align: 'right',
    ellipsis: { tooltip: true },
    render: r =>
      h(
        'span',
        { class: 'font-mono text-12.5px font-600 text-slate-900 tabular-nums dark:text-slate-100' },
        r.currentValue
      )
  },
  {
    title: '部标目标',
    key: 'targetValue',
    width: 110,
    align: 'right',
    render: r => h('span', { class: 'text-12px text-slate-500 tabular-nums dark:text-slate-400' }, r.targetValue)
  },
  {
    title: '结论',
    key: 'status',
    width: 86,
    align: 'right',
    render: r => {
      const ok = r.status === 'COMPLIANT' || r.status === 'PASS';
      return h(
        'span',
        {
          class: ok
            ? 'inline-flex items-center gap-3px text-12px text-[#009A29] dark:text-emerald-400'
            : 'inline-flex items-center gap-3px rd-full bg-[#D25F00]/12 px-7px py-1px text-11.5px font-600 text-[#D25F00] dark:bg-amber-500/20 dark:text-amber-300'
        },
        ok ? '✓ 达标' : '▲ 需关注'
      );
    }
  }
];
</script>

<template>
  <NDrawer :show="show" :width="900" class="max-w-[94vw]" @update:show="emit('update:show', $event)">
    <NDrawerContent title="GA/DSJ 233-2019 附录 A · 25 项官方考核指标" closable>
      <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
        <div class="inline-flex rd-8px bg-slate-900/[0.045] p-2px dark:bg-white/[0.07]">
          <button
            type="button"
            class="cursor-pointer border-0 rd-6px px-10px py-4px text-12px transition-colors"
            :class="
              filterMode === 'ALL'
                ? 'bg-white text-slate-900 font-500 shadow-xs dark:bg-[#2a2c34] dark:text-slate-100'
                : 'bg-transparent text-slate-500 dark:text-slate-400'
            "
            @click="filterMode = 'ALL'"
          >
            全部 {{ rows.length }}
          </button>
          <button
            type="button"
            class="cursor-pointer border-0 rd-6px px-10px py-4px text-12px transition-colors"
            :class="
              filterMode === 'WARN'
                ? 'bg-white text-[#D25F00] font-600 shadow-xs dark:bg-[#2a2c34] dark:text-amber-300'
                : 'bg-transparent text-slate-500 dark:text-slate-400'
            "
            @click="filterMode = 'WARN'"
          >
            需关注 {{ warnCount }}
          </button>
        </div>

        <NSpace size="small">
          <NButton size="small" type="primary" :loading="exporting" @click="emit('export', 'xlsx')">
            导出 Excel (.xlsx)
          </NButton>
          <NButton size="small" secondary :loading="exporting" @click="emit('export', 'csv')">导出 CSV</NButton>
        </NSpace>
      </div>

      <NDataTable
        size="small"
        :columns="columns"
        :data="filteredRows"
        :row-key="r => r.code"
        :scroll-x="780"
        :pagination="false"
      />
    </NDrawerContent>
  </NDrawer>
</template>
