<script setup lang="tsx">
import { computed } from 'vue';

defineOptions({ name: 'ColumnProfileCard' });

interface Props {
  column: Api.Metadata.ColumnProfile | null;
  stdMaxLength?: number | null;
}

const props = withDefaults(defineProps<Props>(), {
  stdMaxLength: null
});

const emit = defineEmits<{
  (e: 'inspectValue', value: string): void;
}>();

const topNList = computed(() => (props.column?.topNValues || []).slice(0, 8));
const hasTopN = computed(() => topNList.value.length > 0);
const maxTopNCount = computed(() => Math.max(1, ...topNList.value.map(i => Number(i.count || 0))));

const isLengthOverflow = computed(() => {
  if (!props.stdMaxLength || !props.column?.maxLen) return false;
  return Number(props.column.maxLen) > Number(props.stdMaxLength);
});

const extremeRangeText = computed(() => {
  if (!props.column) return '-';
  const minStr = props.column.minVal === '' ? '(空)' : (props.column.minVal ?? '-');
  const maxStr = props.column.maxVal === '' ? '(空)' : (props.column.maxVal ?? '-');
  return `${minStr} ~ ${maxStr}`;
});

function formatNum(val?: number | null) {
  if (val === null || val === undefined) return '-';
  return Number(val).toLocaleString('zh-CN');
}

function calcBarWidth(count?: number | null) {
  const pct = (Number(count || 0) / maxTopNCount.value) * 100;
  return `${Math.max(6, Math.min(100, Math.round(pct)))}%`;
}
</script>

<template>
  <div v-if="column" class="flex flex-col gap-3">
    <!-- 统一列标识头 -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-2 dark:border-blue-900/40 dark:bg-blue-950/25"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span class="font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">{{ column.columnName }}</span>
        <NTag size="tiny" :bordered="false" type="info">{{ column.dataType }}</NTag>
        <NTag v-if="column.recognizedEntityType" size="tiny" :bordered="false" type="warning">
          {{ column.recognizedEntityType }}
        </NTag>
      </div>
      <span v-if="column.dataDate" class="text-[11px] text-slate-400">探查 {{ column.dataDate }}</span>
    </div>

    <NEmpty
      v-if="!column.dataDate"
      size="small"
      description="该表尚未完成数据探查，请点击上方「立即实时探查」"
      class="py-6"
    />

    <template v-else>
      <!-- 核心质量指标 4 格 -->
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div
          class="rounded-lg border border-slate-200/70 bg-slate-50/60 px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900/50"
        >
          <div class="text-[11px] text-slate-400">空值率 / 空串率</div>
          <div class="mt-1 flex items-baseline gap-1 font-mono font-semibold tabular-nums">
            <span :class="(column.nullRate ?? 0) > 10 ? 'text-amber-600' : 'text-slate-800 dark:text-slate-100'">
              {{ column.nullRate ?? 0 }}%
            </span>
            <span class="text-[11px] font-normal text-slate-400">/</span>
            <span :class="(column.blankRate ?? 0) > 0 ? 'text-rose-600' : 'text-slate-500'">
              {{ column.blankRate ?? 0 }}%
            </span>
          </div>
        </div>

        <div
          class="rounded-lg border border-slate-200/70 bg-slate-50/60 px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900/50"
        >
          <div class="text-[11px] text-slate-400">去重基数 / 唯一率</div>
          <div class="mt-1 flex items-baseline justify-between gap-1 font-mono font-semibold tabular-nums">
            <span class="text-slate-800 dark:text-slate-100">{{ formatNum(column.distinctCount) }}</span>
            <span class="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-primary dark:bg-blue-950/50">
              {{ column.distinctRate ?? 0 }}%
            </span>
          </div>
        </div>

        <div
          class="rounded-lg border px-2.5 py-2"
          :class="
            isLengthOverflow
              ? 'border-rose-300 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-950/30'
              : 'border-slate-200/70 bg-slate-50/60 dark:border-neutral-800 dark:bg-neutral-900/50'
          "
        >
          <div class="flex items-center justify-between text-[11px] text-slate-400">
            <span>字符长度区间</span>
            <span v-if="stdMaxLength" :class="isLengthOverflow ? 'font-semibold text-rose-600' : 'text-emerald-600'">
              标准≤{{ stdMaxLength }}
            </span>
          </div>
          <div class="mt-1 flex items-baseline justify-between gap-1 font-mono font-semibold tabular-nums">
            <span class="text-slate-800 dark:text-slate-100">
              {{ column.minLen ?? '-' }} ~ {{ column.maxLen ?? '-' }}
            </span>
            <span v-if="column.avgLen" class="text-[11px] font-normal text-slate-500">均 {{ column.avgLen }}</span>
          </div>
        </div>

        <div
          class="rounded-lg border border-slate-200/70 bg-slate-50/60 px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900/50"
        >
          <div class="text-[11px] text-slate-400">值域极值（最小 ~ 最大）</div>
          <div
            class="mt-1 truncate font-mono text-xs font-medium text-slate-700 dark:text-slate-200"
            :title="extremeRangeText"
          >
            {{ extremeRangeText }}
          </div>
        </div>
      </div>

      <!-- Top-N 脱敏高频分布（清爽无截断横向条形列表，消除图表与标签重复堆叠） -->
      <div class="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
        <div class="mb-2.5 flex items-center justify-between">
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">高频值分布（敏感列已脱敏）</span>
          <span class="text-[11px] text-slate-400">扫描 {{ formatNum(column.scannedRows) }} 行</span>
        </div>

        <div v-if="hasTopN" class="flex flex-col gap-2">
          <div
            v-for="(item, idx) in topNList"
            :key="`${idx}_${item.value}`"
            class="group cursor-pointer rounded-md px-1.5 py-1 transition-colors hover:bg-slate-50 dark:hover:bg-white/5"
            @click="emit('inspectValue', String(item.value ?? ''))"
          >
            <div class="mb-1 flex items-center justify-between gap-2 text-[11.5px]">
              <span
                class="min-w-0 truncate font-mono text-slate-700 group-hover:text-primary dark:text-slate-200"
                :title="item.value || '(空)'"
              >
                {{ item.value || '(空)' }}
              </span>
              <span class="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                {{ formatNum(item.count) }} · {{ item.ratio }}%
              </span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div
                class="h-full rounded-full bg-blue-600/80 transition-all duration-300 group-hover:bg-blue-600"
                :style="{ width: calcBarWidth(item.count) }"
              />
            </div>
          </div>
        </div>
        <div v-else class="py-4 text-center text-xs text-slate-400">主键 / 高基数唯一列或大文本列不统计高频枚举值</div>
      </div>
    </template>
  </div>
  <NEmpty v-else size="small" description="请在左侧点击任意字段查看探查画像与样例" class="py-8" />
</template>
