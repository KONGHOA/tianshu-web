<script setup lang="ts">
import { h, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { type DataTableColumns, NButton, NSpace, NTag } from 'naive-ui';
import {
  fetchExecuteIntReconcile,
  fetchIntReconcileBillPage,
  fetchIntReconcileDiffLogs,
  fetchResendIntReconcileBill,
  fetchWriteOffIntReconcileBill
} from '@/service/api/integration';
import { DIFF_CATEGORY_LABEL, RECONCILE_STATUS_TAG } from './int-constants';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'StudioReconcilePanel' });

const props = defineProps<{
  jobId: CommonType.IdType | null;
}>();

const router = useRouter();

const loading = ref(false);
const executing = ref(false);
const bills = ref<Api.Integration.ReconcileBill[]>([]);
const selectedBill = ref<Api.Integration.ReconcileBill | null>(null);
const diffLogs = ref<Api.Integration.ReconcileDiffLog[]>([]);
const detailDrawerShow = ref(false);

const actionModalShow = ref(false);
const actionMode = ref<'resend' | 'writeoff'>('resend');
const actionBill = ref<Api.Integration.ReconcileBill | null>(null);
const actionReason = ref('');
const actionSubmitting = ref(false);
const resendingBillId = ref<string | null>(null);

async function loadBills() {
  if (!props.jobId) {
    bills.value = [];
    return;
  }
  loading.value = true;
  try {
    const { data, error } = await fetchIntReconcileBillPage({ jobId: props.jobId, pageNum: 1, pageSize: 30 });
    if (!error && data) {
      bills.value = data.rows || [];
    }
  } finally {
    loading.value = false;
  }
}

async function triggerReconcile(stage: 'INGEST' | 'STANDARD') {
  if (!props.jobId) return;
  executing.value = true;
  try {
    const { data, error } = await fetchExecuteIntReconcile({
      jobId: props.jobId,
      stage,
      method: 'IMMEDIATE'
    });
    if (!error && data) {
      window.$message?.success(`已生成 40 位对账单 ${data.providerBillNo}（${data.billStatus}）`);
      loadBills();
    }
  } finally {
    executing.value = false;
  }
}

async function openBillDetail(bill: Api.Integration.ReconcileBill) {
  selectedBill.value = bill;
  detailDrawerShow.value = true;
  const { data, error } = await fetchIntReconcileDiffLogs(bill.billId);
  if (!error && data) diffLogs.value = data;
}

function openActionModal(bill: Api.Integration.ReconcileBill, mode: 'resend' | 'writeoff') {
  actionBill.value = bill;
  actionMode.value = mode;
  actionReason.value =
    mode === 'resend'
      ? `账单 ${bill.providerBillNo} 存在差异（Δ=${bill.diffCount}），在工作台内发起补采重发`
      : `已核验账单 ${bill.providerBillNo} 差异原因并审批核销`;
  actionModalShow.value = true;
}

async function handleQuickResend(bill: Api.Integration.ReconcileBill) {
  const key = String(bill.billId);
  if (resendingBillId.value) return;
  resendingBillId.value = key;
  try {
    const reason = `账单 ${bill.providerBillNo} 存在差异（Δ=${bill.diffCount}），在工作台内发起补采重发`;
    const { data, error } = await fetchResendIntReconcileBill(bill.billId, reason);
    if (!error) {
      const instId = data?.instanceId ? `（补采实例 #${data.instanceId}）` : '';
      window.$message?.success(`已触发补采重发${instId}并关联原失败对账单号`);
      await loadBills();
    }
  } finally {
    resendingBillId.value = null;
  }
}

async function confirmAction() {
  if (!actionBill.value) return;
  if (!actionReason.value.trim()) {
    window.$message?.warning('请填写操作原因或审批意见');
    return;
  }
  actionSubmitting.value = true;
  try {
    if (actionMode.value === 'resend') {
      const { error } = await fetchResendIntReconcileBill(actionBill.value.billId, actionReason.value.trim());
      if (!error) {
        window.$message?.success('已触发补采重发并关联原失败对账单号');
        actionModalShow.value = false;
        loadBills();
      }
    } else {
      const { error } = await fetchWriteOffIntReconcileBill(actionBill.value.billId, actionReason.value.trim());
      if (!error) {
        window.$message?.success(`账单 ${actionBill.value.providerBillNo} 已完成销账`);
        actionModalShow.value = false;
        loadBills();
      }
    }
  } finally {
    actionSubmitting.value = false;
  }
}

const columns: DataTableColumns<Api.Integration.ReconcileBill> = [
  {
    title: '对账单号',
    key: 'providerBillNo',
    minWidth: 260,
    render: row =>
      h('div', { class: 'font-mono text-11.5px flex flex-col gap-2px' }, [
        h('span', { class: 'font-600 text-slate-800 dark:text-slate-100' }, row.providerBillNo),
        h('span', { class: 'text-slate-400' }, row.accepterBillNo)
      ])
  },
  {
    title: '阶段',
    key: 'stage',
    width: 115,
    render: row =>
      h(NTag, { size: 'tiny', type: row.stage === 'STANDARD' ? 'warning' : 'info' }, () =>
        row.stage === 'STANDARD' ? '加工守恒对账' : '贴源接入对账'
      )
  },
  {
    title: '供方 / 接方 / 去重 / 问题 / 差值',
    key: 'counts',
    minWidth: 220,
    render: row =>
      h('div', { class: 'font-mono text-12px tabular-nums' }, [
        h(
          'span',
          {},
          `供 ${row.providerCount} · 接 ${row.accepterCount} · 去重 ${row.dedupCount} · 脏 ${row.problemCount} `
        ),
        h(
          'span',
          { class: row.diffCount === 0 ? 'text-emerald-600 font-700' : 'text-rose-600 font-700' },
          `(Δ=${row.diffCount})`
        )
      ])
  },
  {
    title: '状态 / 差异分类',
    key: 'billStatus',
    width: 155,
    render: row => {
      const st = RECONCILE_STATUS_TAG[row.billStatus] || { label: row.billStatus, type: 'default' as const };
      return h('div', { class: 'flex items-center gap-6px' }, [
        h(NTag, { size: 'tiny', type: st.type }, () => st.label),
        row.diffCategory
          ? h('span', { class: 'text-11px text-rose-600' }, DIFF_CATEGORY_LABEL[row.diffCategory] || row.diffCategory)
          : null
      ]);
    }
  },
  {
    title: '对账时间',
    key: 'reconcileTime',
    width: 155
  },
  {
    title: '操作',
    key: 'actions',
    width: 185,
    render: row =>
      h(NSpace, { size: 4, wrap: false }, () => [
        h(NButton, { size: 'tiny', type: 'info', quaternary: true, onClick: () => openBillDetail(row) }, () => '诊断'),
        row.billStatus === 'FAILED'
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'warning',
                quaternary: true,
                loading: resendingBillId.value === String(row.billId),
                disabled: Boolean(resendingBillId.value),
                'data-testid': 'btn-resend-bill',
                onClick: (e: MouseEvent) => {
                  e.stopPropagation();
                  handleQuickResend(row);
                }
              },
              () => '补采'
            )
          : null,
        row.billStatus === 'MATCHED' || row.billStatus === 'FAILED'
          ? h(
              NButton,
              { size: 'tiny', type: 'success', quaternary: true, onClick: () => openActionModal(row, 'writeoff') },
              () => '销账'
            )
          : null
      ])
  }
];

watch(() => props.jobId, loadBills);
onMounted(loadBills);

defineExpose({ reload: loadBills });
</script>

<template>
  <div class="h-full flex flex-col gap-12px overflow-auto">
    <div
      v-if="!jobId"
      class="flex flex-1 items-center justify-center rd-12px border border-slate-200/90 bg-white p-32px dark:border-white/10 dark:bg-[#181b22]"
    >
      <NEmpty description="请先保存当前同步任务后即可在本工作台直接发起数据对账" />
    </div>

    <div
      v-else
      class="flex flex-1 flex-col gap-12px rd-12px border border-slate-200/90 bg-white p-14px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
    >
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-4px text-12.5px text-slate-600 dark:text-slate-300">
          <IntTermHelp term="reconcile_213" label="本任务专属数据对账" />
          <span>（支持贴源接入核账与</span>
          <span class="font-mono font-600">贴源总数 = 标化入库 + 去重 + 问题隔离</span>
          <IntTermHelp term="conservation_213" />
          <span>加工守恒核账）</span>
        </div>
        <NSpace size="small">
          <NButton size="small" type="primary" secondary :loading="executing" @click="triggerReconcile('INGEST')">
            + 触发贴源接入对账
          </NButton>
          <NButton size="small" type="warning" secondary :loading="executing" @click="triggerReconcile('STANDARD')">
            + 触发加工守恒对账
          </NButton>
          <NButton size="small" quaternary :loading="loading" @click="loadBills">刷新</NButton>
          <NButton
            size="small"
            quaternary
            type="primary"
            @click="
              router.push({
                path: '/governance/reconcile',
                query: { domain: 'INTEGRATION', ...(jobId ? { ownerId: String(jobId) } : {}) }
              })
            "
          >
            统一对账中心 →
          </NButton>
        </NSpace>
      </div>

      <NDataTable
        size="small"
        :loading="loading"
        :columns="columns"
        :data="bills"
        :row-key="r => r.billId"
        :scroll-x="980"
      />
    </div>

    <NDrawer v-model:show="detailDrawerShow" width="min(680px, 92vw)">
      <NDrawerContent :title="`对账差异诊断 · ${selectedBill?.providerBillNo || ''}`" closable>
        <template v-if="selectedBill">
          <NDescriptions bordered size="small" :column="2" label-placement="left">
            <NDescriptionsItem label="供方单号">{{ selectedBill.providerBillNo }}</NDescriptionsItem>
            <NDescriptionsItem label="接方单号">{{ selectedBill.accepterBillNo }}</NDescriptionsItem>
            <NDescriptionsItem label="供/接条数">
              {{ selectedBill.providerCount }} / {{ selectedBill.accepterCount }}
            </NDescriptionsItem>
            <NDescriptionsItem label="去重 / 脏行 / 差异">
              {{ selectedBill.dedupCount }} / {{ selectedBill.problemCount }} / {{ selectedBill.diffCount }}
            </NDescriptionsItem>
            <NDescriptionsItem label="对账耗时">{{ selectedBill.reconcileLatencyMs }} ms</NDescriptionsItem>
            <NDescriptionsItem>
              <template #label>
                <IntTermHelp term="scsbdh" label="原失败对账单号" />
              </template>
              {{ selectedBill.prevFailBillNo || '无' }}
            </NDescriptionsItem>
            <NDescriptionsItem label="结论说明" :span="2">{{ selectedBill.resultDesc || '-' }}</NDescriptionsItem>
          </NDescriptions>
          <NDivider title-placement="left">差异定位、缺失主键抽样与处置轨迹</NDivider>
          <NEmpty v-if="!diffLogs.length" size="small" description="暂无差异日志" />
          <NTimeline v-else>
            <NTimelineItem
              v-for="lg in diffLogs"
              :key="lg.logId"
              :type="lg.logType === 'WRITE_OFF' ? 'success' : lg.logType === 'RESEND' ? 'warning' : 'error'"
              :title="`${lg.logType} · ${lg.diffKeySummary || ''}`"
              :time="lg.occurTime"
            >
              <div class="text-12px text-slate-600 dark:text-slate-300">{{ lg.detailMsg }}</div>
              <div v-if="lg.sampleDiffPksJson?.length" class="mt-6px flex flex-wrap gap-4px">
                <span class="text-11px text-rose-500">抽样差异主键：</span>
                <NTag v-for="pk in lg.sampleDiffPksJson" :key="pk" size="tiny" type="error" :bordered="false">
                  {{ pk }}
                </NTag>
              </div>
            </NTimelineItem>
          </NTimeline>
        </template>
      </NDrawerContent>
    </NDrawer>

    <NModal
      v-model:show="actionModalShow"
      preset="card"
      :title="actionMode === 'resend' ? '触发差异补采重发' : '确认核账销账'"
      style="width: min(480px, 92vw)"
    >
      <NForm label-placement="top" size="small">
        <NFormItem :label="actionMode === 'resend' ? '补采重发原因（留存审计）' : '人工核销审批意见'" required>
          <NInput v-model:value="actionReason" type="textarea" :rows="3" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="actionModalShow = false">取消</NButton>
          <NButton
            size="small"
            :type="actionMode === 'resend' ? 'warning' : 'success'"
            :loading="actionSubmitting"
            @click="confirmAction"
          >
            {{ actionMode === 'resend' ? '确认触发补采' : '确认核销' }}
          </NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
