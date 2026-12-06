<script setup lang="tsx">
import { computed, onActivated, onMounted, ref } from 'vue';
import { NButton, NEllipsis, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import {
  fetchGetProcReconcileBills,
  fetchGetProcReconcileSummary,
  fetchGetProcTasks,
  fetchListProcReconcileRules,
  fetchRunProcReconcileForInstance,
  fetchSaveProcReconcileRule,
  fetchWriteOffProcReconcileBill
} from '@/service/api/processing';
import DirtyQuarantinePanel from '@/views/governance/standard/modules/dirty-quarantine-panel.vue';

defineOptions({ name: 'ProcessingReconcilePage' });

const { hasAuth } = useAuth();
const canReconcileRun = computed(() => hasAuth('processing:reconcile:run'));
const canReconcileFix = computed(() => hasAuth('processing:reconcile:fix'));

const activeTab = ref<'bills' | 'quarantine' | 'rules'>('bills');

const summary = ref<Record<string, any>>({});
const taskOptions = ref<Array<{ label: string; value: CommonType.IdType }>>([]);

// Tab 1: 标化守恒对账单
const billLoading = ref(false);
const billTaskFilter = ref<CommonType.IdType | null>(null);
const billStatusFilter = ref<string | null>(null);
const billPageNum = ref(1);
const billPageSize = ref(15);
const billTotal = ref(0);
const billList = ref<Array<Record<string, any>>>([]);

// 核销弹窗
const writeOffShow = ref(false);
const writeOffTarget = ref<Record<string, any> | null>(null);
const writeOffOpinion = ref('');
const writeOffSubmitting = ref(false);

// Tab 3: 对账规则策略
const ruleLoading = ref(false);
const ruleList = ref<Array<Record<string, any>>>([]);
const ruleModalShow = ref(false);
const ruleSaving = ref(false);
const ruleForm = ref<Record<string, any>>({
  procTaskId: null,
  ruleName: '',
  checkCount: '1',
  checkFingerprint: '0',
  toleranceCount: 0,
  toleranceRatio: 0,
  autoWriteOff: '1',
  enabled: '1'
});

const kpiCards = computed(() => [
  { label: '对账账单总数', value: summary.value.totalBills ?? 0, tone: 'text-primary' },
  {
    label: '守恒平账率',
    value: `${Number(summary.value.passRate ?? 0).toFixed(1)}%`,
    tone: 'text-emerald-600'
  },
  {
    label: '异常待处置',
    value: summary.value.failedBills ?? 0,
    tone: Number(summary.value.failedBills ?? 0) > 0 ? 'text-rose-600' : 'text-neutral-600'
  },
  { label: '累计去重剔除行', value: Number(summary.value.totalDedupRows ?? 0).toLocaleString('zh-CN'), tone: 'text-sky-600' },
  {
    label: '累计隔离问题行',
    value: Number(summary.value.totalProblemRows ?? 0).toLocaleString('zh-CN'),
    tone: 'text-amber-600'
  }
]);

const billColumns = computed<DataTableColumns<Record<string, any>>>(() => [
  {
    title: '对账单号',
    key: 'providerBillNo',
    width: 280,
    render: row => {
      const billNo = row.providerBillNo || row.accepterBillNo || '-';
      return (
        <div class="text-xs leading-5">
          <NEllipsis class="max-w-260px font-mono font-medium">{billNo}</NEllipsis>
          {row.reconcileCondition && (
            <div class="text-11px text-neutral-400 font-mono">批次：{row.reconcileCondition}</div>
          )}
        </div>
      );
    }
  },
  {
    title: '源表 → 目标标准表',
    key: 'tables',
    minWidth: 230,
    render: row => (
      <div class="text-xs leading-5">
        <div class="text-neutral-600 dark:text-neutral-300">源：{row.sourceName || '-'}</div>
        <div class="text-emerald-700 dark:text-emerald-400">标：{row.sourceLocation || '-'}</div>
      </div>
    )
  },
  {
    title: '守恒明细（源读入 = 标化入库 + 去重 + 隔离）',
    key: 'conservation',
    minWidth: 300,
    render: row => (
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <NTag size="small" bordered={false}>
          源 {Number(row.providerCount ?? 0).toLocaleString('zh-CN')}
        </NTag>
        <span>=</span>
        <NTag size="small" bordered={false} type="success">
          入库 {Number(row.accepterCount ?? 0).toLocaleString('zh-CN')}
        </NTag>
        <span>+</span>
        <NTag size="small" bordered={false} type="info">
          去重 {Number(row.dedupCount ?? 0).toLocaleString('zh-CN')}
        </NTag>
        <span>+</span>
        <NTag size="small" bordered={false} type="warning">
          隔离 {Number(row.problemCount ?? 0).toLocaleString('zh-CN')}
        </NTag>
      </div>
    )
  },
  {
    title: '差异行数',
    key: 'diffCount',
    width: 96,
    render: row => (
      <span class={Number(row.diffCount || 0) !== 0 ? 'font-semibold text-rose-600' : 'text-emerald-600'}>
        {row.diffCount ?? 0}
      </span>
    )
  },
  {
    title: '对账结论',
    key: 'billStatus',
    width: 136,
    render: row => {
      const isAutoWriteOff = row.writeOffBy === 'AUTO_PROC' || row.writeOffBy === 'AUTO_GA213';
      let meta: { type: 'success' | 'info' | 'error' | 'warning' | 'default'; label: string };
      if (row.billStatus === 'WRITTEN_OFF') {
        meta = isAutoWriteOff
          ? { type: 'success', label: '守恒平账（已销账）' }
          : { type: 'warning', label: '人工核销' };
      } else if (row.billStatus === 'MATCHED') {
        meta = { type: 'info', label: '守恒平账（待销账）' };
      } else if (row.billStatus === 'FAILED') {
        meta = { type: 'error', label: '差异异常' };
      } else if (row.billStatus === 'SUPERSEDED') {
        meta = { type: 'warning', label: '已重发替代' };
      } else if (row.billStatus === 'UNRECONCILED') {
        meta = { type: 'default', label: '未对账' };
      } else {
        meta = { type: 'default', label: row.billStatus || '-' };
      }
      return (
        <NTag size="small" bordered={false} type={meta.type}>
          {meta.label}
        </NTag>
      );
    }
  },
  {
    title: '核对时间',
    key: 'reconcileTime',
    width: 165,
    render: row => <span class="font-mono text-xs">{row.reconcileTime || row.createTime || '-'}</span>
  },
  {
    title: '操作',
    key: 'actions',
    width: 160,
    fixed: 'right',
    render: row => (
      <NSpace size={4}>
        {canReconcileFix.value && (row.billStatus === 'FAILED' || row.billStatus === 'MATCHED') && (
          <NButton size="tiny" type="warning" quaternary onClick={() => openWriteOff(row)}>
            {row.billStatus === 'FAILED' ? '人工核销' : '确认销账'}
          </NButton>
        )}
        {canReconcileRun.value && row.instanceId && (
          <NButton size="tiny" type="primary" quaternary onClick={() => handleRerunReconcile(row.instanceId)}>
            复核重算
          </NButton>
        )}
        {!canReconcileFix.value && !canReconcileRun.value && <span class="text-xs text-neutral-400">仅查看</span>}
      </NSpace>
    )
  }
]);

const ruleColumns = computed<DataTableColumns<Record<string, any>>>(() => [
  { title: '策略名称', key: 'ruleName', minWidth: 180 },
  {
    title: '关联任务',
    key: 'procTaskId',
    width: 220,
    render: row => {
      const hit = taskOptions.value.find(t => String(t.value) === String(row.procTaskId));
      return hit ? hit.label : row.procTaskId || '-';
    }
  },
  {
    title: '核对级别',
    key: 'checkFingerprint',
    width: 150,
    render: row => (
      <NTag size="small" bordered={false}>
        {row.checkFingerprint === '1' ? '全量行数 + 摘要核验' : '标化行数守恒核验'}
      </NTag>
    )
  },
  {
    title: '允许差异行数',
    key: 'toleranceCount',
    width: 115,
    render: row => `${Number(row.toleranceCount ?? 0)} 行`
  },
  {
    title: '容差率 (%)',
    key: 'toleranceRatio',
    width: 105,
    render: row => `${Number(row.toleranceRatio ?? 0)}%`
  },
  {
    title: '启用状态',
    key: 'enabled',
    width: 100,
    render: row => (
      <NTag size="small" bordered={false} type={row.enabled === '1' ? 'success' : 'default'}>
        {row.enabled === '1' ? '已启用' : '已停用'}
      </NTag>
    )
  },
  {
    title: '操作',
    key: 'action',
    width: 100,
    render: row =>
      canReconcileRun.value ? (
        <NButton size="tiny" type="primary" quaternary onClick={() => openRuleModal(row)}>
          编辑
        </NButton>
      ) : (
        <span class="text-xs text-neutral-400">仅查看</span>
      )
  }
]);

async function loadSummaryAndTasks() {
  const [sumRes, taskRes] = await Promise.all([
    fetchGetProcReconcileSummary(),
    fetchGetProcTasks({ pageNum: 1, pageSize: 200 })
  ]);
  if (!sumRes.error && sumRes.data) summary.value = sumRes.data;
  if (!taskRes.error && taskRes.data) {
    taskOptions.value = (taskRes.data.rows || [])
      .filter(t => t.taskId != null)
      .map(t => ({ label: `${t.taskName} (${t.taskCode || ''})`, value: t.taskId! }));
  }
}

async function loadBills() {
  billLoading.value = true;
  try {
    const res = await fetchGetProcReconcileBills({
      taskId: billTaskFilter.value,
      billStatus: billStatusFilter.value,
      pageNum: billPageNum.value,
      pageSize: billPageSize.value
    });
    if (!res.error && res.data) {
      billList.value = res.data.rows || [];
      billTotal.value = Number(res.data.total || 0);
    }
  } finally {
    billLoading.value = false;
  }
}

async function loadRules() {
  ruleLoading.value = true;
  try {
    const res = await fetchListProcReconcileRules();
    if (!res.error && res.data) ruleList.value = res.data;
  } finally {
    ruleLoading.value = false;
  }
}

function openWriteOff(row: Record<string, any>) {
  if (!canReconcileFix.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  writeOffTarget.value = row;
  writeOffOpinion.value = '';
  writeOffShow.value = true;
}

async function submitWriteOff() {
  if (!canReconcileFix.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  if (!writeOffTarget.value?.billId) return;
  writeOffSubmitting.value = true;
  try {
    const res = await fetchWriteOffProcReconcileBill(writeOffTarget.value.billId, writeOffOpinion.value);
    if (!res.error) {
      window.$message?.success('对账差异单已完成人工核销');
      writeOffShow.value = false;
      await Promise.all([loadSummaryAndTasks(), loadBills()]);
    }
  } finally {
    writeOffSubmitting.value = false;
  }
}

async function handleRerunReconcile(instanceId: CommonType.IdType) {
  if (!canReconcileRun.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  const res = await fetchRunProcReconcileForInstance(instanceId);
  if (!res.error) {
    window.$message?.success('已重新生成守恒对账单');
    await Promise.all([loadSummaryAndTasks(), loadBills()]);
  }
}

function openRuleModal(existing?: Record<string, any>) {
  if (!canReconcileRun.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  ruleForm.value = existing
    ? {
        ...existing,
        checkCount: existing.checkCount ?? '1',
        checkFingerprint: existing.checkFingerprint ?? '0',
        toleranceCount: Number(existing.toleranceCount ?? 0),
        toleranceRatio: Number(existing.toleranceRatio ?? 0),
        autoWriteOff: existing.autoWriteOff ?? '1'
      }
    : {
        procTaskId: null,
        ruleName: '',
        checkCount: '1',
        checkFingerprint: '0',
        toleranceCount: 0,
        toleranceRatio: 0,
        autoWriteOff: '1',
        enabled: '1'
      };
  ruleModalShow.value = true;
}

async function handleSaveRule() {
  if (!canReconcileRun.value) {
    window.$message?.error('没有访问权限，请联系管理员授权', {
      duration: 6000,
      closable: true,
      keepAliveOnHover: true
    });
    return;
  }
  if (!ruleForm.value.ruleName?.trim()) {
    window.$message?.warning('请输入策略名称');
    return;
  }
  if (!ruleForm.value.procTaskId) {
    window.$message?.warning('请选择关联的数据处理任务');
    return;
  }
  ruleSaving.value = true;
  try {
    const res = await fetchSaveProcReconcileRule(ruleForm.value);
    if (!res.error) {
      window.$message?.success('对账策略已保存');
      ruleModalShow.value = false;
      await loadRules();
    }
  } finally {
    ruleSaving.value = false;
  }
}

onMounted(async () => {
  await Promise.all([loadSummaryAndTasks(), loadBills(), loadRules()]);
});

onActivated(async () => {
  await Promise.all([loadSummaryAndTasks(), loadBills()]);
});
</script>

<template>
  <div class="flex flex-col gap-4 p-4">
    <!-- 顶部 KPI -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <NCard v-for="card in kpiCards" :key="card.label" size="small" :bordered="true" class="rounded-lg">
        <div class="text-xs text-neutral-500">{{ card.label }}</div>
        <div class="mt-1 text-2xl font-semibold" :class="card.tone">{{ card.value }}</div>
      </NCard>
    </div>

    <!-- 三标签主卡（复用平台统一对账与异常码值隔离组件） -->
    <NCard size="small" :bordered="true" class="rounded-lg">
      <NTabs v-model:value="activeTab" type="line" animated>
        <NTabPane name="bills" tab="标化守恒对账单">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <NSpace>
              <NSelect
                v-model:value="billTaskFilter"
                size="small"
                clearable
                filterable
                placeholder="按处理任务筛选"
                :options="taskOptions"
                class="w-64"
                @update:value="
                  () => {
                    billPageNum = 1;
                    loadBills();
                  }
                "
              />
              <NSelect
                v-model:value="billStatusFilter"
                size="small"
                clearable
                placeholder="对账结论"
                class="w-40"
                :options="[
                  { label: '平账已销账', value: 'WRITTEN_OFF' },
                  { label: '平账待销账', value: 'MATCHED' },
                  { label: '差异异常', value: 'FAILED' },
                  { label: '已重发替代', value: 'SUPERSEDED' }
                ]"
                @update:value="
                  () => {
                    billPageNum = 1;
                    loadBills();
                  }
                "
              />
              <NButton size="small" type="primary" secondary @click="loadBills">查询</NButton>
            </NSpace>
            <span class="text-xs text-neutral-400">
              核心守恒公式：源表读入行数 = 标准表入库行数 + 窗口去重剔除行数 + 问题隔离行数
            </span>
          </div>

          <NDataTable
            :loading="billLoading"
            :columns="billColumns"
            :data="billList"
            :row-key="row => row.billId"
            :scroll-x="1320"
            size="small"
          />

          <div class="mt-3 flex justify-end">
            <NPagination
              v-model:page="billPageNum"
              v-model:page-size="billPageSize"
              :item-count="billTotal"
              show-size-picker
              :page-sizes="[10, 15, 30, 50]"
              @update:page="loadBills"
              @update:page-size="
                () => {
                  billPageNum = 1;
                  loadBills();
                }
              "
            />
          </div>
        </NTabPane>

        <NTabPane name="quarantine" tab="异常码值与问题隔离处置">
          <DirtyQuarantinePanel @changed="loadSummaryAndTasks" />
        </NTabPane>

        <NTabPane name="rules" tab="对账策略规则">
          <div class="mb-3 flex items-center justify-between">
            <span class="text-xs text-neutral-500">
              配置各数据处理任务的对账核验级别与差异容差阈值，复用平台统一对账引擎执行。
            </span>
            <NButton v-if="canReconcileRun" size="small" type="primary" @click="openRuleModal()">新增对账策略</NButton>
          </div>
          <NDataTable
            :loading="ruleLoading"
            :columns="ruleColumns"
            :data="ruleList"
            :row-key="row => row.ruleId"
            size="small"
          />
        </NTabPane>
      </NTabs>
    </NCard>

    <!-- 人工核销弹窗 -->
    <NModal v-model:show="writeOffShow" preset="card" title="人工核销差异对账单" class="w-[480px]">
      <div class="mb-3 text-xs text-neutral-500">
        对账单号：{{ writeOffTarget?.providerBillNo || writeOffTarget?.accepterBillNo || '-' }} · 差异行数：{{
          writeOffTarget?.diffCount ?? 0
        }}
      </div>
      <NInput
        v-model:value="writeOffOpinion"
        type="textarea"
        :rows="3"
        placeholder="请填写差异核查结论与人工核销说明（将写入对账审计日志）"
      />
      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="writeOffShow = false">取消</NButton>
          <NButton
            v-if="canReconcileFix"
            size="small"
            type="primary"
            :loading="writeOffSubmitting"
            @click="submitWriteOff"
          >
            确认核销
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 策略规则弹窗 -->
    <NModal v-model:show="ruleModalShow" preset="card" title="配置数据处理对账策略" class="w-[520px]">
      <NForm label-placement="left" label-width="100" size="small">
        <NFormItem label="策略名称" required>
          <NInput v-model:value="ruleForm.ruleName" placeholder="如：涉案人员表标化零误差守恒策略" />
        </NFormItem>
        <NFormItem label="关联任务" required>
          <NSelect
            v-model:value="ruleForm.procTaskId"
            clearable
            filterable
            placeholder="请选择关联的数据处理任务"
            :options="taskOptions"
          />
        </NFormItem>
        <NFormItem label="核对级别">
          <NSelect
            v-model:value="ruleForm.checkFingerprint"
            :options="[
              { label: '标化行数守恒核验', value: '0' },
              { label: '全量行数 + 关键列摘要核验', value: '1' }
            ]"
          />
        </NFormItem>
        <NFormItem label="允许差异行数">
          <NInputNumber v-model:value="ruleForm.toleranceCount" :min="0" :precision="0" class="w-full" />
        </NFormItem>
        <NFormItem label="允许容差率(%)">
          <NInputNumber v-model:value="ruleForm.toleranceRatio" :min="0" :max="100" :step="0.1" class="w-full" />
        </NFormItem>
        <NFormItem label="启用状态">
          <NSwitch v-model:value="ruleForm.enabled" checked-value="1" unchecked-value="0" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="ruleModalShow = false">取消</NButton>
          <NButton v-if="canReconcileRun" size="small" type="primary" :loading="ruleSaving" @click="handleSaveRule">
            保存策略
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
