<script setup lang="ts">
import { computed } from 'vue';
import { NSelect } from 'naive-ui';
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
  if (!props.deName) return '暂未选择标准数据项';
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
  <div class="proc-recessed flex flex-col gap-3 p-3.5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span class="text-xs font-semibold proc-ink-1">标准数据项配置</span>
        <span class="text-[11.5px] proc-ink-3">0~2 个限定词 + 1 个标准数据元</span>
      </div>
      <div class="flex items-center gap-1.5">
        <button type="button" class="proc-tool-btn !h-6.5 !px-2 !text-[11.5px]" @click="emit('requestNewDq')">
          + 申请限定词
        </button>
        <button type="button" class="proc-tool-btn !h-6.5 !px-2 !text-[11.5px]" @click="emit('requestNewDe')">
          + 申请数据元
        </button>
      </div>
    </div>

    <!-- 实时组合预览条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-3 py-2"
    >
      <div class="min-w-0 flex flex-wrap items-center gap-1.5">
        <template v-if="dqNames?.length">
          <span v-for="dq in dqNames" :key="dq" class="proc-pill proc-pill-accent !px-2 !py-0 !text-xs">
            {{ dq }}
          </span>
          <span class="text-xs proc-ink-3">+</span>
        </template>
        <span class="text-xs font-semibold" :class="deName ? 'proc-ink-1' : 'proc-ink-3'">
          {{ deName || '请选择核心数据元' }}
        </span>
      </div>
      <div v-if="deName" class="flex shrink-0 items-center gap-1.5 font-mono text-[11.5px]">
        <span class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[11px] font-semibold">
          {{ itemIdent || targetColName }}
        </span>
        <span v-if="targetDataType" class="proc-ink-3">{{ targetDataType }}</span>
      </div>
    </div>

    <!-- 审批阻断提示或编辑下拉 -->
    <div
      v-if="pendingApproval"
      class="flex items-start gap-2 rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
    >
      <icon-carbon-time class="mt-0.5 shrink-0 text-14px" />
      <span>
        已提交新标准「{{ pendingDeName || '待审数据元' }}」报批（单号
        {{ pendingDeOrderId || '-' }}），审批通过后将自动生效。
      </span>
    </div>

    <div v-else class="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
      <div class="sm:col-span-5">
        <div class="mb-1 text-[11.5px] proc-ink-2">限定词（可选，最多 2 个）</div>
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
        <div class="mb-1 text-[11.5px] proc-ink-2">核心标准数据元（已审批生效）</div>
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

    <div v-if="deName" class="text-xs proc-ink-2">
      标准数据项名称：
      <span class="font-medium proc-ink-1">{{ composedName }}</span>
    </div>
  </div>
</template>
