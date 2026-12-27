<script setup lang="ts">
import { computed } from 'vue';
import { NButton, NSelect } from 'naive-ui';
import type { SelectOption } from 'naive-ui';

defineOptions({ name: 'AlignDataitemComposer' });

interface Props {
  deId?: CommonType.IdType | null;
  dqIds?: CommonType.IdType[];
  dqNames?: string[];
  deName?: string;
  itemIdent?: string;
  targetColName?: string;
  targetDataType?: string;
  pendingApproval?: boolean;
  pendingDeName?: string;
  pendingDeOrderId?: CommonType.IdType | null;
  deOptions: SelectOption[];
  dqOptions: SelectOption[];
}

const props = withDefaults(defineProps<Props>(), {
  deId: null,
  dqIds: () => [],
  dqNames: () => [],
  deName: '',
  itemIdent: '',
  targetColName: '',
  targetDataType: '',
  pendingApproval: false,
  pendingDeName: '',
  pendingDeOrderId: null
});

const emit = defineEmits<{
  (e: 'update:deId', val: CommonType.IdType | null): void;
  (e: 'update:dqIds', val: CommonType.IdType[]): void;
  (e: 'requestNewDe'): void;
  (e: 'requestNewDq'): void;
}>();

const composedName = computed(() => {
  if (!props.deName) return '未组装标准数据项';
  const dqs = props.dqNames || [];
  return dqs.length ? `${dqs.join('_')}_${props.deName}` : props.deName;
});

function onUpdateDqs(val: Array<string | number> | null) {
  emit('update:dqIds', (val || []).slice(0, 2));
}

function onUpdateDe(val: string | number | null) {
  emit('update:deId', val ?? null);
}
</script>

<template>
  <div
    class="flex flex-col gap-3 rounded-xl border border-slate-200/90 bg-slate-50/45 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span class="text-xs text-slate-800 font-semibold dark:text-neutral-100">标准数据项组合</span>
        <span class="text-[11px] text-slate-400 dark:text-neutral-500">0~2 个限定词 + 1 个标准数据元</span>
      </div>
      <div class="flex items-center gap-1">
        <NButton size="tiny" quaternary @click="emit('requestNewDq')">+ 申请限定词</NButton>
        <NButton size="tiny" quaternary @click="emit('requestNewDe')">+ 申请数据元</NButton>
      </div>
    </div>

    <!-- 实时组合预览条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <div class="min-w-0 flex flex-wrap items-center gap-1.5">
        <template v-if="dqNames?.length">
          <span
            v-for="dq in dqNames"
            :key="dq"
            class="rounded-md bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 font-medium dark:bg-indigo-950/60 dark:text-indigo-300"
          >
            {{ dq }}
          </span>
          <span class="text-xs text-slate-400">+</span>
        </template>
        <span
          class="text-xs font-semibold"
          :class="deName ? 'text-slate-900 dark:text-neutral-100' : 'text-slate-400 dark:text-neutral-500'"
        >
          {{ deName || '请选择核心数据元' }}
        </span>
      </div>
      <div v-if="deName" class="flex shrink-0 items-center gap-1.5 text-[11px] font-mono">
        <span
          class="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 font-semibold dark:bg-emerald-950/50 dark:text-emerald-300"
        >
          {{ itemIdent || targetColName }}
        </span>
        <span v-if="targetDataType" class="text-slate-400 dark:text-neutral-500">{{ targetDataType }}</span>
      </div>
    </div>

    <!-- 审批阻断提示或编辑下拉 -->
    <div
      v-if="pendingApproval"
      class="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-300"
    >
      <icon-carbon-time class="mt-0.5 shrink-0 text-14px" />
      <span>
        已提交新标准「{{ pendingDeName || '待审数据元' }}」审批（单号
        {{ pendingDeOrderId || '-' }}），审批通过后自动回填解锁。
      </span>
    </div>

    <div v-else class="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
      <div class="sm:col-span-5">
        <div class="mb-1 text-[11px] text-slate-500 dark:text-neutral-400">限定词（可选，最多 2 个）</div>
        <NSelect
          multiple
          filterable
          clearable
          size="small"
          :max-tag-count="2"
          :value="dqIds || []"
          :options="dqOptions"
          placeholder="如：户籍地址、报警人"
          @update:value="onUpdateDqs"
        />
      </div>
      <div class="sm:col-span-7">
        <div class="mb-1 text-[11px] text-slate-500 dark:text-neutral-400">核心标准数据元（已审批生效）</div>
        <NSelect
          filterable
          clearable
          size="small"
          :value="deId ?? null"
          :options="deOptions"
          placeholder="搜索名称、标识符或编码"
          @update:value="onUpdateDe"
        />
      </div>
    </div>

    <div v-if="deName" class="text-[11px] text-slate-500 dark:text-neutral-400">
      规范标准数据项：
      <span class="text-slate-700 font-medium dark:text-neutral-200">{{ composedName }}</span>
    </div>
  </div>
</template>
