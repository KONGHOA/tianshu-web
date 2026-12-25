<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { NButton, NDataTable, NInput, NModal, NSelect, NTabPane, NTabs } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchHandoverIntJobOwners, fetchIntJobHandoverLogs } from '@/service/api/integration';

const props = defineProps<{
  show: boolean;
  mode: 'SELECTED' | 'BY_FILTER' | 'BY_GROUP';
  selectedJobIds: CommonType.IdType[];
  groupId?: CommonType.IdType | null;
  groupName?: string;
  filter?: Api.Integration.JobFilterCriteria;
  totalMatchingCount: number;
  owners: Api.Integration.JobOwnerOption[];
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'done'): void;
}>();

const activeTab = ref<'execute' | 'logs'>('execute');
const submitting = ref(false);
const logsLoading = ref(false);
const logs = ref<Api.Integration.JobOwnerHandoverLog[]>([]);

const form = reactive({
  toOwnerUserId: null as string | null,
  reason: ''
});

const ownerSelectOptions = computed(() =>
  props.owners.map(o => ({
    label: o.deptName ? `${o.nickName}（${o.deptName}）` : `${o.nickName}（${o.userName}）`,
    value: String(o.userId)
  }))
);

const scopeSummaryText = computed(() => {
  if (props.mode === 'BY_GROUP') {
    return `整目录交接：将目录「${props.groupName || props.groupId}」及其子目录下全部可见任务移交`;
  }
  if (props.mode === 'BY_FILTER') {
    return `跨页全选筛选：服务端将按当前筛选条件批量移交全部 ${props.totalMatchingCount.toLocaleString('zh-CN')} 条可见任务`;
  }
  return `已勾选明细：将移交选中的 ${props.selectedJobIds.length} 条同步任务`;
});

const logColumns: DataTableColumns<Api.Integration.JobOwnerHandoverLog> = [
  {
    title: '交接时间',
    key: 'createTime',
    width: 158,
    render: row => (row.createTime ? String(row.createTime).replace('T', ' ').slice(0, 19) : '—')
  },
  {
    title: '模式',
    key: 'handoverMode',
    width: 96,
    render: row => {
      if (row.handoverMode === 'BY_FILTER') return '全量筛选';
      if (row.handoverMode === 'BY_GROUP') return '整组交接';
      return '勾选明细';
    }
  },
  {
    title: '原责任人 → 新责任人',
    key: 'owners',
    minWidth: 160,
    render: row => `${row.fromOwnerName || '—'} → ${row.toOwnerName}`
  },
  {
    title: '影响任务数',
    key: 'affectedCount',
    width: 96,
    align: 'right'
  },
  {
    title: '交接事由',
    key: 'reason',
    minWidth: 180,
    ellipsis: { tooltip: true }
  }
];

watch(
  () => props.show,
  visible => {
    if (visible) {
      activeTab.value = 'execute';
      form.toOwnerUserId = null;
      form.reason = '';
    }
  }
);

watch(activeTab, tab => {
  if (tab === 'logs') {
    loadLogs();
  }
});

async function loadLogs() {
  logsLoading.value = true;
  try {
    const { data, error } = await fetchIntJobHandoverLogs({ pageNum: 1, pageSize: 30 });
    if (!error && data) {
      logs.value = data.rows || [];
    }
  } finally {
    logsLoading.value = false;
  }
}

async function handleSubmit() {
  if (!form.toOwnerUserId) {
    window.$message?.warning('请选择新责任人');
    return;
  }
  if (!form.reason.trim()) {
    window.$message?.warning('请填写交接事由以便审计留痕');
    return;
  }
  submitting.value = true;
  try {
    const picked = props.owners.find(o => String(o.userId) === String(form.toOwnerUserId));
    const { data, error } = await fetchHandoverIntJobOwners({
      mode: props.mode,
      jobIds: props.mode === 'SELECTED' ? props.selectedJobIds : undefined,
      groupId: props.mode === 'BY_GROUP' ? props.groupId : undefined,
      filter: props.mode === 'BY_FILTER' ? props.filter : undefined,
      toOwnerUserId: form.toOwnerUserId,
      toOwnerName: picked?.nickName || undefined,
      reason: form.reason.trim()
    });
    if (!error && data) {
      window.$message?.success(`已完成责任人交接，共更新 ${data.affectedCount} 条任务（告警路由已自动切换）`);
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
    title="任务责任人批量交接"
    style="width: 660px; max-width: 94vw"
    @update:show="emit('update:show', $event)"
  >
    <NTabs v-model:value="activeTab" type="line" size="small">
      <NTabPane name="execute" tab="执行交接">
        <div class="flex flex-col gap-14px pt-8px">
          <div
            class="rd-10px border border-primary/25 bg-primary/[0.06] px-14px py-10px text-12.5px text-[#0F172A] dark:border-primary/35 dark:bg-primary/14 dark:text-slate-100"
          >
            <div class="font-600">{{ scopeSummaryText }}</div>
            <div class="mt-4px text-11.5px text-[#526074] dark:text-[#98A2B3]">
              交接完成后，任务失败站内信与告警通知将自动定向推送给新责任人，并写入不可篡改审计台账。
            </div>
          </div>

          <div class="flex flex-col gap-5px">
            <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
              接任责任人
              <span class="text-[#C81E2B]">*</span>
            </span>
            <NSelect
              v-model:value="form.toOwnerUserId"
              :options="ownerSelectOptions"
              filterable
              placeholder="按姓名或部门搜索新责任人"
            />
          </div>

          <div class="flex flex-col gap-5px">
            <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
              交接事由（必填审计字段）
              <span class="text-[#C81E2B]">*</span>
            </span>
            <NInput
              v-model:value="form.reason"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-count
              placeholder="例如：原责任人岗位调整/离职，统一移交至治安总队数据值班专员"
            />
          </div>
        </div>
      </NTabPane>

      <NTabPane name="logs" tab="交接审计台账">
        <div class="pt-6px">
          <NDataTable
            size="small"
            :loading="logsLoading"
            :columns="logColumns"
            :data="logs"
            :max-height="320"
            :bordered="false"
          />
        </div>
      </NTabPane>
    </NTabs>

    <template v-if="activeTab === 'execute'" #footer>
      <div class="flex items-center justify-end gap-8px">
        <NButton size="small" @click="emit('update:show', false)">取消</NButton>
        <NButton size="small" type="primary" :loading="submitting" @click="handleSubmit">确认批量交接</NButton>
      </div>
    </template>
  </NModal>
</template>
