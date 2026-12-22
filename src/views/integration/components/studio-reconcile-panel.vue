<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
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

const LOG_TYPE_LABEL: Record<string, string> = {
  WRITE_OFF: '人工审批销账',
  RESEND: '发起差异补采',
  DIFF_DETECTED: '检出数据差异',
  MISMATCH: '检出条数差异',
  AUTO_WRITE_OFF: '守恒自动销账',
  RECONCILE_PASS: '核账校验一致'
};

const billStats = computed(() => {
  const total = bills.value.length;
  const writtenOff = bills.value.filter(b => b.billStatus === 'WRITTEN_OFF').length;
  const failed = bills.value.filter(b => b.billStatus === 'FAILED').length;
  const zeroDiff = bills.value.filter(b => Number(b.diffCount || 0) === 0).length;
  const rate = total > 0 ? `${Math.round((zeroDiff / total) * 100)}%` : '—';
  return { total, writtenOff, failed, rate };
});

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

function copyBillNo(billNo: string) {
  if (!billNo) return;
  navigator.clipboard?.writeText(billNo);
  window.$message?.success('已复制对账单号');
}

const columns: DataTableColumns<Api.Integration.ReconcileBill> = [
  {
    title: '对账单号',
    key: 'providerBillNo',
    minWidth: 215,
    render: row =>
      h('div', { class: 'flex flex-col gap-2px min-w-0' }, [
        h('div', { class: 'flex items-center gap-6px min-w-0' }, [
          h(
            'span',
            {
              class: 'truncate font-mono text-12px font-600 text-[#0F172A] dark:text-[#F1F5F9]',
              title: row.providerBillNo
            },
            row.providerBillNo
          ),
          h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              class: '!px-4px shrink-0',
              onClick: (e: MouseEvent) => {
                e.stopPropagation();
                copyBillNo(row.providerBillNo);
              }
            },
            () => '复制'
          )
        ]),
        h(
          'span',
          {
            class: 'truncate font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]',
            title: row.accepterBillNo
          },
          row.accepterBillNo
        )
      ])
  },
  {
    title: '对账阶段',
    key: 'stage',
    width: 112,
    render: row =>
      h(NTag, { size: 'tiny', bordered: false, type: row.stage === 'STANDARD' ? 'warning' : 'info' }, () =>
        row.stage === 'STANDARD' ? '加工守恒' : '贴源接入'
      )
  },
  {
    title: '供方 / 接方',
    key: 'providerAccepter',
    width: 148,
    align: 'right',
    render: row =>
      h(
        'span',
        { class: 'font-mono text-12.5px text-[#0F172A] tabular-nums dark:text-[#F1F5F9]' },
        `${Number(row.providerCount || 0).toLocaleString('zh-CN')} / ${Number(row.accepterCount || 0).toLocaleString('zh-CN')}`
      )
  },
  {
    title: '去重 / 隔离',
    key: 'dedupProblem',
    width: 118,
    align: 'right',
    render: row =>
      h(
        'span',
        { class: 'font-mono text-12px text-[#526074] tabular-nums dark:text-[#98A2B3]' },
        `${Number(row.dedupCount || 0).toLocaleString('zh-CN')} / ${Number(row.problemCount || 0).toLocaleString('zh-CN')}`
      )
  },
  {
    title: '差值 Δ',
    key: 'diffCount',
    width: 96,
    align: 'right',
    render: row => {
      const zero = Number(row.diffCount || 0) === 0;
      return h(
        'span',
        {
          class: zero
            ? 'inline-block rd-full bg-[#ECFDF5] px-8px py-1px font-mono text-12px font-600 text-[#047857] tabular-nums dark:bg-emerald-500/18 dark:text-emerald-300'
            : 'inline-block rd-full bg-[#FEF2F2] px-8px py-1px font-mono text-12px font-600 text-[#C81E2B] tabular-nums dark:bg-rose-500/18 dark:text-rose-300'
        },
        zero ? '0' : String(row.diffCount)
      );
    }
  },
  {
    title: '状态与差异分类',
    key: 'billStatus',
    width: 162,
    render: row => {
      const st = RECONCILE_STATUS_TAG[row.billStatus] || { label: row.billStatus, type: 'default' as const };
      return h('div', { class: 'flex flex-wrap items-center gap-6px' }, [
        h(NTag, { size: 'tiny', bordered: false, type: st.type }, () => st.label),
        row.diffCategory
          ? h(
              'span',
              { class: 'text-11.5px text-[#C81E2B] dark:text-rose-300' },
              DIFF_CATEGORY_LABEL[row.diffCategory] || row.diffCategory
            )
          : null
      ]);
    }
  },
  {
    title: '对账时间',
    key: 'reconcileTime',
    width: 152,
    render: row =>
      h('span', { class: 'font-mono text-12px text-[#526074] dark:text-[#98A2B3]' }, row.reconcileTime || '-')
  },
  {
    title: '操作',
    key: 'actions',
    width: 168,
    render: row =>
      h(NSpace, { size: 4, wrap: false }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openBillDetail(row) },
          () => '诊断'
        ),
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
  <div class="h-full flex flex-col gap-12px overflow-hidden">
    <div
      v-if="!jobId"
      class="flex flex-1 items-center justify-center rd-12px border border-[#0F172A]/[0.08] bg-white p-32px dark:border-white/10 dark:bg-[#161922]"
    >
      <NEmpty description="请先保存当前同步任务后即可在本工作台直接发起数据对账" />
    </div>

    <template v-else>
      <!-- 顶部 4 格轻量对账概览条 -->
      <div class="grid shrink-0 grid-cols-2 gap-10px sm:grid-cols-4">
        <div
          class="rd-10px border border-[#0F172A]/[0.08] bg-white px-14px py-10px shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
        >
          <div class="text-12px text-[#526074] dark:text-[#98A2B3]">历史对账单</div>
          <div class="mt-3px font-mono text-20px text-[#0F172A] font-600 leading-none tabular-nums dark:text-[#F1F5F9]">
            {{ billStats.total }}
          </div>
        </div>
        <div
          class="rd-10px border border-[#0F172A]/[0.08] bg-white px-14px py-10px shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
        >
          <div class="text-12px text-[#526074] dark:text-[#98A2B3]">已核销闭环</div>
          <div
            class="mt-3px font-mono text-20px text-[#047857] font-600 leading-none tabular-nums dark:text-emerald-400"
          >
            {{ billStats.writtenOff }}
          </div>
        </div>
        <div
          class="rd-10px border border-[#0F172A]/[0.08] bg-white px-14px py-10px shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
        >
          <div class="text-12px text-[#526074] dark:text-[#98A2B3]">异常差异待处置</div>
          <div
            class="mt-3px font-mono text-20px font-600 leading-none tabular-nums"
            :class="billStats.failed > 0 ? 'text-[#C81E2B] dark:text-rose-400' : 'text-[#0F172A] dark:text-[#F1F5F9]'"
          >
            {{ billStats.failed }}
          </div>
        </div>
        <div
          class="rd-10px border border-[#0F172A]/[0.08] bg-white px-14px py-10px shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
        >
          <div class="flex items-center gap-4px text-12px text-[#526074] dark:text-[#98A2B3]">
            <span>守恒一致率</span>
            <IntTermHelp term="conservation_213" />
          </div>
          <div class="mt-3px font-mono text-20px text-[#2563EB] font-600 leading-none tabular-nums dark:text-blue-400">
            {{ billStats.rate }}
          </div>
        </div>
      </div>

      <!-- 主表格面板 -->
      <section
        class="min-h-0 flex flex-1 flex-col overflow-hidden rd-12px border border-[#0F172A]/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
      >
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-10px border-b border-[#0F172A]/[0.06] px-16px py-10px dark:border-white/8"
        >
          <div class="flex items-center gap-6px text-13px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
            <IntTermHelp term="reconcile_213" label="本任务数据对账台账" />
          </div>
          <NSpace size="small" align="center">
            <NButton size="small" type="primary" secondary :loading="executing" @click="triggerReconcile('INGEST')">
              <template #icon><icon-carbon-add class="text-14px" /></template>
              发起贴源对账
            </NButton>
            <NButton size="small" secondary :loading="executing" @click="triggerReconcile('STANDARD')">
              <template #icon><icon-carbon-add class="text-14px" /></template>
              发起加工守恒对账
            </NButton>
            <NButton size="small" quaternary :loading="loading" @click="loadBills">
              <template #icon><icon-carbon-renew class="text-14px" /></template>
              刷新
            </NButton>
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
              统一对账中心
              <template #icon><icon-carbon-arrow-up-right class="text-14px" /></template>
            </NButton>
          </NSpace>
        </div>

        <div class="min-h-0 flex-1 overflow-auto p-12px">
          <NDataTable
            size="small"
            :loading="loading"
            :columns="columns"
            :data="bills"
            :row-key="r => r.billId"
            :scroll-x="1040"
          />
        </div>
      </section>
    </template>

    <NDrawer v-model:show="detailDrawerShow" width="min(680px, 92vw)">
      <NDrawerContent :title="`对账差异诊断 · ${selectedBill?.providerBillNo || ''}`" closable>
        <template v-if="selectedBill">
          <NDescriptions bordered size="small" :column="2" label-placement="left">
            <NDescriptionsItem label="供方单号">
              <span class="font-mono text-12px">{{ selectedBill.providerBillNo }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="接方单号">
              <span class="font-mono text-12px">{{ selectedBill.accepterBillNo }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="供 / 接条数">
              <span class="font-mono tabular-nums">
                {{ selectedBill.providerCount }} / {{ selectedBill.accepterCount }}
              </span>
            </NDescriptionsItem>
            <NDescriptionsItem label="去重 / 脏行 / 差异">
              <span class="font-mono tabular-nums">
                {{ selectedBill.dedupCount }} / {{ selectedBill.problemCount }} / {{ selectedBill.diffCount }}
              </span>
            </NDescriptionsItem>
            <NDescriptionsItem label="对账耗时">
              <span class="font-mono tabular-nums">{{ selectedBill.reconcileLatencyMs }} ms</span>
            </NDescriptionsItem>
            <NDescriptionsItem>
              <template #label>
                <IntTermHelp term="scsbdh" label="原失败对账单号" />
              </template>
              <span class="font-mono text-12px">{{ selectedBill.prevFailBillNo || '无' }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="结论说明" :span="2">{{ selectedBill.resultDesc || '-' }}</NDescriptionsItem>
          </NDescriptions>
          <NDivider title-placement="left">
            <span class="text-12.5px text-[#526074]">差异定位、缺失主键抽样与处置轨迹</span>
          </NDivider>
          <NEmpty v-if="!diffLogs.length" size="small" description="暂无差异日志" />
          <NTimeline v-else>
            <NTimelineItem
              v-for="lg in diffLogs"
              :key="lg.logId"
              :type="
                lg.logType === 'WRITE_OFF' || lg.logType === 'AUTO_WRITE_OFF'
                  ? 'success'
                  : lg.logType === 'RESEND'
                    ? 'warning'
                    : 'error'
              "
              :title="`${LOG_TYPE_LABEL[lg.logType] || lg.logType}${lg.diffKeySummary ? ` · ${lg.diffKeySummary}` : ''}`"
              :time="lg.occurTime"
            >
              <div class="text-12.5px text-[#526074] dark:text-[#98A2B3]">{{ lg.detailMsg }}</div>
              <div v-if="lg.sampleDiffPksJson?.length" class="mt-6px flex flex-wrap items-center gap-4px">
                <span class="text-11.5px text-[#C81E2B]">抽样差异主键：</span>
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
