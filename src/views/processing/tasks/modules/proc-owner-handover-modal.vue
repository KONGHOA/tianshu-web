<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { NButton, NDataTable, NInput, NModal, NSelect, NTabPane, NTabs } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchIntJobOwnerOptions } from '@/service/api/integration';
import { fetchHandoverProcTaskOwners, fetchListProcHandoverLogs } from '@/service/api/processing';

defineOptions({ name: 'ProcOwnerHandoverModal' });

const props = defineProps<{
  show: boolean;
  taskMode: 'SINGLE_STD' | 'FUSION_MATRIX';
  taskIds: CommonType.IdType[];
  initialTab?: 'handover' | 'logs';
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'done'): void;
}>();

const activeTab = ref<'handover' | 'logs'>('handover');
const submitting = ref(false);
const logsLoading = ref(false);
const owners = ref<Api.Integration.JobOwnerOption[]>([]);
const logs = ref<Api.Processing.ProcHandoverLogItem[]>([]);

const form = reactive({
  toOwnerUserId: null as string | null,
  reason: ''
});

const ownerOptions = computed(() =>
  owners.value.map(o => ({
    label: o.deptName ? `${o.nickName}（${o.deptName}）` : o.nickName,
    value: String(o.userId)
  }))
);

async function loadMeta() {
  const [ownerRes, logRes] = await Promise.all([
    fetchIntJobOwnerOptions(),
    fetchListProcHandoverLogs({ taskMode: props.taskMode })
  ]);
  if (!ownerRes.error && ownerRes.data) owners.value = ownerRes.data;
  if (!logRes.error && logRes.data) logs.value = logRes.data;
}

watch(
  () => props.show,
  val => {
    if (val) {
      activeTab.value = props.initialTab || (props.taskIds.length > 0 ? 'handover' : 'logs');
      form.toOwnerUserId = null;
      form.reason = '';
      logsLoading.value = true;
      loadMeta().finally(() => {
        logsLoading.value = false;
      });
    }
  }
);

async function handleSubmit() {
  if (!props.taskIds.length) {
    window.$message?.warning('请先在列表中勾选需要交接的任务');
    return;
  }
  if (!form.toOwnerUserId) {
    window.$message?.warning('请选择新责任人');
    return;
  }
  if (!form.reason.trim()) {
    window.$message?.warning('请填写交接审计事由');
    return;
  }
  submitting.value = true;
  try {
    const res = await fetchHandoverProcTaskOwners({
      taskIds: props.taskIds,
      toOwnerUserId: form.toOwnerUserId,
      reason: form.reason.trim(),
      taskMode: props.taskMode,
      handoverMode: 'SELECTED'
    });
    if (!res.error && res.data) {
      window.$message?.success(`已成功将 ${res.data.affectedCount} 个任务转交至 ${res.data.toOwnerName}`);
      emit('update:show', false);
      emit('done');
    }
  } finally {
    submitting.value = false;
  }
}

const logColumns: DataTableColumns<Api.Processing.ProcHandoverLogItem> = [
  { title: '交接时间', key: 'operateTime', width: 150 },
  { title: '原责任人', key: 'fromOwnerName', width: 110, render: r => r.fromOwnerName || '—' },
  { title: '新责任人', key: 'toOwnerName', width: 100 },
  { title: '任务数', key: 'affectedCount', width: 72, align: 'right' },
  { title: '审计事由', key: 'reason', ellipsis: { tooltip: true } },
  { title: '操作人', key: 'operatorName', width: 90 }
];
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="任务责任人交接与审计台账"
    style="width: min(700px, 94vw)"
    @update:show="v => emit('update:show', v)"
  >
    <NTabs v-model:value="activeTab" type="line" size="small">
      <NTabPane name="handover" :tab="`批量转交 (${taskIds.length})`">
        <div class="flex flex-col gap-3.5 pt-2 text-xs">
          <div class="proc-recessed px-3.5 py-2.5 proc-ink-2">
            当前已选
            <strong class="proc-ink-1">{{ taskIds.length }}</strong>
            个{{ taskMode === 'FUSION_MATRIX' ? '多表融合' : '单表标准化' }}任务，交接后将自动写入不可篡改审计台账。
          </div>

          <div class="grid grid-cols-[96px_1fr] items-center gap-y-3">
            <span class="proc-ink-2">目标责任人</span>
            <NSelect
              v-model:value="form.toOwnerUserId"
              filterable
              size="small"
              placeholder="请选择接手责任人"
              :options="ownerOptions"
            />

            <span class="proc-ink-2">交接事由</span>
            <NInput
              v-model:value="form.reason"
              type="textarea"
              :rows="3"
              placeholder="例如：岗位调整 / 专题移交 / 值班接管（必填，用于离岗审计溯源）"
            />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <NButton size="small" @click="emit('update:show', false)">取消</NButton>
            <NButton
              size="small"
              type="primary"
              :disabled="!taskIds.length"
              :loading="submitting"
              @click="handleSubmit"
            >
              确认转交
            </NButton>
          </div>
        </div>
      </NTabPane>

      <NTabPane name="logs" :tab="`交接审计台账 (${logs.length})`">
        <NDataTable
          :loading="logsLoading"
          :columns="logColumns"
          :data="logs"
          :row-key="r => r.logId"
          size="small"
          :bordered="false"
          :max-height="360"
        />
      </NTabPane>
    </NTabs>
  </NModal>
</template>
