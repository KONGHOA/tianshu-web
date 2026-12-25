<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NButton, NModal, NRadio, NRadioGroup, NSelect } from 'naive-ui';
import { fetchMoveIntJobsGroup } from '@/service/api/integration';

const props = defineProps<{
  show: boolean;
  mode: 'SELECTED' | 'BY_FILTER' | 'BY_BATCH';
  selectedJobIds: CommonType.IdType[];
  importBatchId?: CommonType.IdType | null;
  filter?: Api.Integration.JobFilterCriteria;
  totalMatchingCount: number;
  tree: Api.Integration.JobGroupNode[];
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'done'): void;
}>();

const actionKind = ref<'PIN' | 'RESTORE_AUTO'>('PIN');
const targetGroupId = ref<string | null>(null);
const submitting = ref(false);

const targetGroupOptions = computed(() => {
  const opts: Array<{ label: string; value: string }> = [];
  const walk = (nodes: Api.Integration.JobGroupNode[], prefix: string) => {
    for (const n of nodes) {
      const pathLabel = prefix ? `${prefix} / ${n.groupName}` : n.groupName;
      // 禁止直接挂入 L1 ORG_DOMAIN（需挂入 L2/L3 或专题自定义包）
      if (!(n.levelDepth === 1 && n.groupType === 'ORG_DOMAIN')) {
        opts.push({
          label: `${pathLabel}（L${n.levelDepth}）`,
          value: String(n.groupId)
        });
      }
      if (n.children?.length) {
        walk(n.children, pathLabel);
      }
    }
  };
  walk(props.tree, '');
  return opts;
});

const scopeHint = computed(() => {
  if (props.mode === 'BY_BATCH') {
    return `按整批导入编号（${props.importBatchId}）一键纠偏目录归属`;
  }
  if (props.mode === 'BY_FILTER') {
    return `跨页全选当前筛选全部 ${props.totalMatchingCount.toLocaleString('zh-CN')} 条可见任务`;
  }
  return `已勾选 ${props.selectedJobIds.length} 条同步任务`;
});

watch(
  () => props.show,
  visible => {
    if (visible) {
      actionKind.value = 'PIN';
      targetGroupId.value = null;
    }
  }
);

async function handleConfirm() {
  const restoreAuto = actionKind.value === 'RESTORE_AUTO';
  if (!restoreAuto && !targetGroupId.value) {
    window.$message?.warning('请选择目标目录节点');
    return;
  }
  submitting.value = true;
  try {
    const { data, error } = await fetchMoveIntJobsGroup({
      mode: props.mode,
      jobIds: props.mode === 'SELECTED' ? props.selectedJobIds : undefined,
      importBatchId: props.mode === 'BY_BATCH' ? props.importBatchId : undefined,
      filter: props.mode === 'BY_FILTER' ? props.filter : undefined,
      targetGroupId: restoreAuto ? undefined : targetGroupId.value,
      restoreAuto
    });
    if (!error && data) {
      window.$message?.success(
        restoreAuto
          ? `已恢复 ${data.affectedCount} 条任务按元数据自动归位`
          : `已将 ${data.affectedCount} 条任务移动至「${data.targetGroupName || '目标目录'}」并锁定归属`
      );
      emit('update:show', false);
      emit('done');
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="批量调整任务目录归属"
    style="width: 520px; max-width: 92vw"
    @update:show="emit('update:show', $event)"
  >
    <div class="flex flex-col gap-14px">
      <div
        class="rd-10px border border-[#0F172A]/8 bg-[#F8FAFC] px-14px py-10px text-12.5px text-[#334155] dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
      >
        <div class="font-600">{{ scopeHint }}</div>
        <div class="mt-4px text-11.5px text-[#64748B] dark:text-[#98A2B3]">
          仅调整逻辑目录归属，不会影响任务编码、定时调度、增量水位、历史对账单或血缘关系。
        </div>
      </div>

      <NRadioGroup v-model:value="actionKind" class="flex flex-col gap-8px">
        <NRadio value="PIN">移入指定接入包 / 目录（自动锁定人工归属，不被元数据同步覆盖）</NRadio>
        <NRadio value="RESTORE_AUTO">解除锁定，一键按源数据源元数据恢复 3 层自动归位</NRadio>
      </NRadioGroup>

      <div v-if="actionKind === 'PIN'" class="flex flex-col gap-5px">
        <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
          目标目录 / 自定义专题包
          <span class="text-[#C81E2B]">*</span>
        </span>
        <NSelect
          v-model:value="targetGroupId"
          :options="targetGroupOptions"
          filterable
          placeholder="选择目标 L2/L3 目录或自定义专题包"
        />
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-8px">
        <NButton size="small" @click="emit('update:show', false)">取消</NButton>
        <NButton size="small" type="primary" :loading="submitting" @click="handleConfirm">确认调整</NButton>
      </div>
    </template>
  </NModal>
</template>
