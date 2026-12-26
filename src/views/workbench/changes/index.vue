<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NTag, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchCancelChangeTicket,
  fetchExecuteChangeTicket,
  fetchReviewChangeTicket,
  fetchWorkbenchChangeTickets
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';

defineOptions({
  name: 'WorkbenchChangeTickets'
});

const message = useMessage();
const { hasAuth } = useAuth();

const canApprove = computed(() => hasAuth('workbench:change:approve'));
const canExecute = computed(() => hasAuth('workbench:change:execute'));

const loading = ref(false);
const statusFilter = ref<string | null>(null);
const typeFilter = ref<string | null>(null);
const keyword = ref('');
const page = ref(1);
const pageData = ref<Api.Workbench.ChangeTicketPageResp | null>(null);

const detailVisible = ref(false);
const detailRow = ref<Api.Workbench.ChangeTicket | null>(null);

const reviewModalVisible = ref(false);
const reviewTarget = ref<Api.Workbench.ChangeTicket | null>(null);
const reviewApproved = ref(true);
const reviewComment = ref('');
const reviewing = ref(false);
const executingId = ref<CommonType.IdType | null>(null);

const typeLabelMap: Record<string, string> = {
  DDL_CREATE: '贯标建表',
  DDL_ALTER: '结构变更',
  DDL_DIFF: '比对同步',
  DML_EDIT: '行内改数'
};

const statusMetaMap: Record<string, { label: string; type: 'default' | 'info' | 'success' | 'warning' | 'error' }> = {
  PENDING: { label: '待审核', type: 'warning' },
  APPROVED: { label: '待执行', type: 'info' },
  EXECUTED: { label: '已执行', type: 'success' },
  REJECTED: { label: '已驳回', type: 'error' },
  FAILED: { label: '执行失败', type: 'error' },
  CANCELLED: { label: '已撤回', type: 'default' }
};

const riskMetaMap: Record<string, { label: string; type: 'success' | 'warning' | 'error' }> = {
  LOW: { label: '低风险', type: 'success' },
  MEDIUM: { label: '中风险', type: 'warning' },
  HIGH: { label: '高风险', type: 'error' }
};

const parsedLineageImpacts = computed<Api.Workbench.LineageImpactBrief[]>(() => {
  if (!detailRow.value?.lineageImpactJson) return [];
  try {
    return JSON.parse(detailRow.value.lineageImpactJson);
  } catch {
    return [];
  }
});

const parsedDiffRows = computed<Record<string, any>[]>(() => {
  if (!detailRow.value?.beforeAfterDiffJson) return [];
  try {
    return JSON.parse(detailRow.value.beforeAfterDiffJson);
  } catch {
    return [];
  }
});

async function loadTickets() {
  loading.value = true;
  try {
    const { data, error } = await fetchWorkbenchChangeTickets({
      status: statusFilter.value,
      ticketType: typeFilter.value,
      keyword: keyword.value.trim() || undefined,
      pageNum: page.value,
      pageSize: 15
    });
    if (!error && data) {
      pageData.value = data;
    }
  } finally {
    loading.value = false;
  }
}

function openReviewModal(row: Api.Workbench.ChangeTicket, approve: boolean) {
  reviewTarget.value = row;
  reviewApproved.value = approve;
  reviewComment.value = '';
  reviewModalVisible.value = true;
}

async function submitReview() {
  if (!reviewTarget.value) return;
  reviewing.value = true;
  try {
    const { error } = await fetchReviewChangeTicket(reviewTarget.value.ticketId, {
      approved: reviewApproved.value,
      reviewComment: reviewComment.value.trim() || (reviewApproved.value ? '复核通过' : '复核驳回')
    });
    if (!error) {
      message.success(reviewApproved.value ? '变更审批单已批准' : '变更审批单已驳回');
      reviewModalVisible.value = false;
      await loadTickets();
      if (detailRow.value?.ticketId === reviewTarget.value.ticketId) {
        const refreshed = pageData.value?.rows.find(r => r.ticketId === detailRow.value?.ticketId);
        if (refreshed) detailRow.value = refreshed;
      }
    }
  } finally {
    reviewing.value = false;
  }
}

async function handleExecute(row: Api.Workbench.ChangeTicket) {
  executingId.value = row.ticketId;
  try {
    const { data, error } = await fetchExecuteChangeTicket(row.ticketId);
    if (!error && data) {
      message.success(
        `变更单 ${data.ticketNo} 已原子提交执行（耗时 ${data.execDurationMs} ms，影响 ${data.affectedRows} 行）`
      );
      await loadTickets();
    }
  } finally {
    executingId.value = null;
  }
}

async function handleCancel(row: Api.Workbench.ChangeTicket) {
  const { error } = await fetchCancelChangeTicket(row.ticketId);
  if (!error) {
    message.success(`变更单 ${row.ticketNo} 已撤回`);
    await loadTickets();
  }
}

const columns: DataTableColumns<Api.Workbench.ChangeTicket> = [
  {
    title: '变更单号',
    key: 'ticketNo',
    width: 175,
    render: r => h('span', { class: 'font-mono text-12px font-600' }, r.ticketNo)
  },
  {
    title: '类型',
    key: 'ticketType',
    width: 92,
    render: r =>
      h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => typeLabelMap[r.ticketType] || r.ticketType)
  },
  { title: '变更摘要', key: 'title', minWidth: 200, ellipsis: { tooltip: true } },
  {
    title: '目标库表',
    key: 'dsName',
    width: 170,
    ellipsis: { tooltip: true },
    render: r => (r.tableName ? `${r.dsName} / ${r.tableName}` : r.dsName)
  },
  {
    title: '风险 / 贯标 / 血缘',
    key: 'riskLevel',
    width: 165,
    render: r => {
      const rm = riskMetaMap[r.riskLevel] || { label: r.riskLevel, type: 'warning' };
      return h('div', { class: 'flex flex-wrap items-center gap-4px' }, [
        h(NTag, { size: 'tiny', bordered: false, type: rm.type }, () => rm.label),
        r.stdComplianceScore > 0
          ? h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => `${r.stdComplianceScore}分`)
          : null,
        r.lineageImpactCount > 0
          ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => `影响${r.lineageImpactCount}表`)
          : null
      ]);
    }
  },
  {
    title: '状态',
    key: 'status',
    width: 86,
    render: r => {
      const sm = statusMetaMap[r.status] || { label: r.status, type: 'default' };
      return h(NTag, { size: 'tiny', bordered: false, type: sm.type }, () => sm.label);
    }
  },
  {
    title: '提交人 / 审核人',
    key: 'submitterName',
    width: 130,
    render: r => `${r.submitterName} / ${r.reviewerName || '—'}`
  },
  { title: '提交时间', key: 'createTime', width: 158 },
  {
    title: '操作',
    key: 'actions',
    width: 210,
    fixed: 'right',
    render: row =>
      h('div', { class: 'flex items-center gap-6px' }, [
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            type: 'primary',
            onClick: () => {
              detailRow.value = row;
              detailVisible.value = true;
            }
          },
          () => '详情'
        ),
        row.status === 'PENDING' && canApprove.value
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, type: 'success', onClick: () => openReviewModal(row, true) },
              () => '批准'
            )
          : null,
        row.status === 'PENDING' && canApprove.value
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, type: 'error', onClick: () => openReviewModal(row, false) },
              () => '驳回'
            )
          : null,
        row.status === 'APPROVED' && canExecute.value
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handleExecute(row) },
              {
                trigger: () =>
                  h(
                    NButton,
                    {
                      size: 'tiny',
                      type: 'primary',
                      secondary: true,
                      loading: executingId.value === row.ticketId
                    },
                    () => '原子执行'
                  ),
                default: () => `确认在目标库单事务执行变更单 ${row.ticketNo}？执行失败将自动全量回滚。`
              }
            )
          : null,
        row.status === 'PENDING'
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handleCancel(row) },
              {
                trigger: () => h(NButton, { size: 'tiny', quaternary: true }, () => '撤回'),
                default: () => `确认撤回待审核变更单 ${row.ticketNo}？`
              }
            )
          : null
      ])
  }
];

onMounted(() => {
  loadTickets();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-12px p-12px">
    <!-- 顶部标题 -->
    <div
      class="flex flex-wrap items-center justify-between gap-10px rd-10px border border-slate-200/80 bg-white px-14px py-10px dark:border-white/10 dark:bg-[#18191c]"
    >
      <div>
        <div class="text-15px text-slate-900 font-600 dark:text-slate-100">工作台写变更审批单</div>
        <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
          注册员与审核员分离复核 · 原始库写保护 · 血缘影响清单前置审查 · 单事务原子提交与八维审计留痕
        </div>
      </div>
      <NButton size="small" secondary @click="loadTickets">刷新台账</NButton>
    </div>

    <!-- 4 项核心状态 KPI -->
    <div class="grid grid-cols-2 gap-10px lg:grid-cols-4">
      <div class="rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#18191c]">
        <div class="text-11px text-slate-500 dark:text-slate-400">待审核审批单</div>
        <div class="mt-6px text-22px text-amber-600 font-700 tabular-nums dark:text-amber-400">
          {{ pageData?.pendingCount ?? 0 }}
        </div>
      </div>
      <div class="rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#18191c]">
        <div class="text-11px text-slate-500 dark:text-slate-400">已批准待执行</div>
        <div class="mt-6px text-22px text-blue-600 font-700 tabular-nums dark:text-sky-400">
          {{ pageData?.approvedCount ?? 0 }}
        </div>
      </div>
      <div class="rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#18191c]">
        <div class="text-11px text-slate-500 dark:text-slate-400">已原子执行成功</div>
        <div class="mt-6px text-22px text-emerald-600 font-700 tabular-nums dark:text-emerald-400">
          {{ pageData?.executedCount ?? 0 }}
        </div>
      </div>
      <div class="rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#18191c]">
        <div class="text-11px text-slate-500 dark:text-slate-400">已驳回 / 回滚失败</div>
        <div class="mt-6px text-22px text-rose-600 font-700 tabular-nums dark:text-rose-400">
          {{ pageData?.rejectedOrFailedCount ?? 0 }}
        </div>
      </div>
    </div>

    <!-- 筛选条 -->
    <div
      class="flex flex-wrap items-center gap-8px rd-10px border border-slate-200/80 bg-white p-10px dark:border-white/10 dark:bg-[#18191c]"
    >
      <NSelect
        v-model:value="statusFilter"
        size="small"
        clearable
        placeholder="工单状态"
        class="!w-120px"
        :options="[
          { label: '待审核', value: 'PENDING' },
          { label: '待执行', value: 'APPROVED' },
          { label: '已执行', value: 'EXECUTED' },
          { label: '已驳回', value: 'REJECTED' },
          { label: '执行失败', value: 'FAILED' },
          { label: '已撤回', value: 'CANCELLED' }
        ]"
      />
      <NSelect
        v-model:value="typeFilter"
        size="small"
        clearable
        placeholder="变更类型"
        class="!w-120px"
        :options="[
          { label: '贯标建表', value: 'DDL_CREATE' },
          { label: '结构变更', value: 'DDL_ALTER' },
          { label: '比对同步', value: 'DDL_DIFF' },
          { label: '行内改数', value: 'DML_EDIT' }
        ]"
      />
      <NInput
        v-model:value="keyword"
        size="small"
        clearable
        placeholder="搜单号 / 标题 / 表名 / 提交人..."
        class="!w-230px"
        @keyup.enter="
          page = 1;
          loadTickets();
        "
      />
      <NButton
        size="small"
        type="primary"
        @click="
          page = 1;
          loadTickets();
        "
      >
        检索
      </NButton>
    </div>

    <!-- 台账表 -->
    <div class="rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#18191c]">
      <NDataTable
        size="small"
        :bordered="false"
        :loading="loading"
        :columns="columns"
        :data="pageData?.rows || []"
        :scroll-x="1280"
      />
      <div class="mt-10px flex justify-end">
        <NPagination
          v-model:page="page"
          :page-size="15"
          :item-count="pageData?.total || 0"
          size="small"
          @update:page="loadTickets"
        />
      </div>
    </div>

    <!-- 详情抽屉 -->
    <NDrawer v-model:show="detailVisible" width="min(760px, 94vw)">
      <NDrawerContent
        v-if="detailRow"
        :title="`写变更审批单详情 · ${detailRow.ticketNo}`"
        closable
        :native-scrollbar="false"
      >
        <div class="flex flex-col gap-12px">
          <NDescriptions :column="2" label-placement="left" bordered size="small">
            <NDescriptionsItem label="变更类型">
              {{ typeLabelMap[detailRow.ticketType] || detailRow.ticketType }}
            </NDescriptionsItem>
            <NDescriptionsItem label="工单状态">
              {{ statusMetaMap[detailRow.status]?.label || detailRow.status }}
            </NDescriptionsItem>
            <NDescriptionsItem label="目标库表">
              {{ detailRow.dsName }} / {{ detailRow.tableName || '多表结构' }}
            </NDescriptionsItem>
            <NDescriptionsItem label="风险 / 贯标">
              {{ riskMetaMap[detailRow.riskLevel]?.label || detailRow.riskLevel }} ·
              {{ detailRow.stdComplianceScore }} 分
            </NDescriptionsItem>
            <NDescriptionsItem label="提交人 / 时间">
              {{ detailRow.submitterName }} · {{ detailRow.createTime }}
            </NDescriptionsItem>
            <NDescriptionsItem label="审核人 / 意见">
              {{ detailRow.reviewerName || '待审' }} · {{ detailRow.reviewComment || '—' }}
            </NDescriptionsItem>
            <NDescriptionsItem v-if="detailRow.execTime" label="执行回执" :span="2">
              {{ detailRow.execTime }} · 影响 {{ detailRow.affectedRows }} 行 · 耗时 {{ detailRow.execDurationMs }} ms
              <span v-if="detailRow.execError" class="ml-8px text-rose-500">{{ detailRow.execError }}</span>
            </NDescriptionsItem>
          </NDescriptions>

          <div>
            <div class="mb-6px text-12px font-600">变更 SQL 脚本</div>
            <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
              <SqlCodeEditor :model-value="detailRow.sqlScript" readonly min-height="170px" max-height="280px" />
            </div>
          </div>

          <div v-if="parsedLineageImpacts.length">
            <div class="mb-6px text-12px font-600">血缘下游受影响资产清单（{{ parsedLineageImpacts.length }} 项）</div>
            <div class="flex flex-col gap-4px text-12px">
              <div
                v-for="(imp, i) in parsedLineageImpacts"
                :key="i"
                class="flex items-center justify-between rd-6px bg-amber-50/70 px-10px py-5px dark:bg-amber-500/10"
              >
                <span class="font-mono">
                  第 {{ imp.hop }} 跳 · {{ imp.tableName }} ({{ imp.displayName || imp.dsName }})
                </span>
                <NTag size="tiny" :bordered="false" type="warning">
                  {{ imp.orgLayerLabel || imp.recordSensitivityLevel || '受影响' }}
                </NTag>
              </div>
            </div>
          </div>

          <div v-if="parsedDiffRows.length">
            <div class="mb-6px text-12px font-600">行内变更前后 Diff（{{ parsedDiffRows.length }} 条）</div>
            <pre class="max-h-200px overflow-auto rd-8px bg-slate-50 p-10px text-11px font-mono dark:bg-white/5">{{
              JSON.stringify(parsedDiffRows, null, 2)
            }}</pre>
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 审核弹窗 -->
    <NModal
      v-model:show="reviewModalVisible"
      preset="card"
      :title="reviewApproved ? '批准写变更审批单' : '驳回写变更审批单'"
      class="w-460px"
    >
      <div class="flex flex-col gap-10px">
        <div class="text-12px text-slate-600 dark:text-slate-300">
          工单：
          <b>{{ reviewTarget?.ticketNo }}</b>
          — {{ reviewTarget?.title }}
        </div>
        <NInput v-model:value="reviewComment" type="textarea" :rows="3" placeholder="请输入安全合规复核意见..." />
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="reviewModalVisible = false">取消</NButton>
          <NButton size="small" :type="reviewApproved ? 'primary' : 'error'" :loading="reviewing" @click="submitReview">
            {{ reviewApproved ? '确认批准' : '确认驳回' }}
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
