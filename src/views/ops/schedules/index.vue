<script setup lang="tsx">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NSwitch, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchPreviewTaskOpsCron,
  fetchResetTaskOpsWatermark,
  fetchTaskOpsAssignableUsers,
  fetchTaskOpsSchedules,
  fetchTaskOpsWatermarkLogs,
  fetchToggleTaskOpsSchedule,
  fetchTriggerIntegrationComplement,
  fetchTriggerTaskOpsNow,
  fetchUpdateTaskOpsCron,
  fetchUpdateTaskOpsOwner
} from '@/service/api/ops/task';
import {
  formatOpsDateTime,
  formatOpsShortTime,
  useOpsPermissions,
  useOpsViewScope
} from '../composables/use-ops-view-scope';

defineOptions({ name: 'TaskOpsSchedulesPage' });

const route = useRoute();
const router = useRouter();
const { viewScope, scopeOptions, setViewScope, syncScopeFromServer } = useOpsViewScope();
const { canControlDomain, canToggleDomain, canResetWatermarkDomain } = useOpsPermissions();

const bizDomain = ref<Api.TaskOps.BizDomain>('ALL');
const todayState = ref<Api.TaskOps.TodayRunStatus | ''>('');
const scheduleStatus = ref<string | null>(null);
const keyword = ref('');
const loading = ref(false);
const rows = ref<Api.TaskOps.UnifiedSchedule[]>([]);
const stateCounts = ref<Record<string, number>>({});
const togglingId = ref<CommonType.IdType | null>(null);
const triggeringId = ref<CommonType.IdType | null>(null);

// Cron 编辑与预览弹窗
const cronModalShow = ref(false);
const cronTarget = ref<Api.TaskOps.UnifiedSchedule | null>(null);
const cronInput = ref('');
const cronPreviewTimes = ref<string[]>([]);
const cronPreviewLoading = ref(false);
const cronSaving = ref(false);

const cronPresets = [
  { label: '每日 02:00', expr: '0 0 2 * * ?' },
  { label: '每小时整点', expr: '0 0 * * * ?' },
  { label: '每 30 分钟', expr: '0 0/30 * * * ?' },
  { label: '每日 00:30', expr: '0 30 0 * * ?' }
];

// 水位安全重置弹窗（带必填审计理由 + 留痕列表）
const wmModalShow = ref(false);
const wmTarget = ref<Api.TaskOps.UnifiedSchedule | null>(null);
const wmNewValue = ref('');
const wmReason = ref('');
const wmSaving = ref(false);
const wmLogs = ref<Api.TaskOps.WatermarkAuditLog[]>([]);
const wmLogsLoading = ref(false);

// 责任人交接弹窗
const ownerModalShow = ref(false);
const ownerTarget = ref<Api.TaskOps.UnifiedSchedule | null>(null);
const ownerUserId = ref<CommonType.IdType | null>(null);
const ownerSaving = ref(false);
const assignableUsers = ref<Api.TaskOps.AssignableUser[]>([]);

// 离线同步日历历史补数弹窗
const compModalShow = ref(false);
const compTarget = ref<Api.TaskOps.UnifiedSchedule | null>(null);
const compForm = ref({
  startDate: '',
  endDate: '',
  discreteDates: '',
  parallel: false,
  parallelism: 2
});
const compDateRange = computed<[string, string] | null>({
  get: (): [string, string] | null =>
    compForm.value.startDate && compForm.value.endDate
      ? ([compForm.value.startDate, compForm.value.endDate] as [string, string])
      : null,
  set: (val: [string, string] | null) => {
    compForm.value.startDate = val?.[0] || '';
    compForm.value.endDate = val?.[1] || '';
  }
});
const compSubmitting = ref(false);

const todayStatePills: Array<{ key: Api.TaskOps.TodayRunStatus | ''; label: string; countKey: string }> = [
  { key: '', label: '全部任务', countKey: 'TOTAL' },
  { key: 'RUNNING', label: '运行中', countKey: 'RUNNING' },
  { key: 'FAILED', label: '今日异常', countKey: 'FAILED' },
  { key: 'SUCCESS', label: '今日成功', countKey: 'SUCCESS' },
  { key: 'PENDING_TODAY', label: '今日待触发', countKey: 'PENDING_TODAY' },
  { key: 'PAUSED', label: '调度已暂停', countKey: 'PAUSED' }
];

function applyRouteQuery() {
  const qDomain = String(route.query.domain || '').toUpperCase();
  if (qDomain === 'INTEGRATION' || qDomain === 'PROCESSING' || qDomain === 'ALL') {
    bizDomain.value = qDomain as Api.TaskOps.BizDomain;
  }
}

async function loadSchedules() {
  loading.value = true;
  try {
    const { data, error } = await fetchTaskOpsSchedules({
      bizDomain: bizDomain.value,
      viewScope: viewScope.value,
      todayState: todayState.value || undefined,
      scheduleStatus: scheduleStatus.value || undefined,
      keyword: keyword.value.trim() || undefined
    });
    if (!error && data) {
      rows.value = data.rows || [];
      stateCounts.value = data.stateCounts || {};
      syncScopeFromServer(data);
    }
  } finally {
    loading.value = false;
  }
}

function handleScopeChange(val: Api.TaskOps.ViewScope) {
  setViewScope(val);
  loadSchedules();
}

function handleDomainChange(val: Api.TaskOps.BizDomain) {
  bizDomain.value = val;
  loadSchedules();
}

async function handleToggle(row: Api.TaskOps.UnifiedSchedule, online: boolean) {
  if (online && !row.cronExpr) {
    window.$message?.warning('请先为该任务配置定时 Cron 表达式后再上线调度');
    openCronModal(row);
    return;
  }
  togglingId.value = row.taskId;
  try {
    const { error } = await fetchToggleTaskOpsSchedule(row.bizDomain, row.taskId, {
      online,
      cronExpr: row.cronExpr
    });
    if (!error) {
      window.$message?.success(online ? `已上线「${row.taskName}」定时调度` : `已暂停「${row.taskName}」定时调度`);
      await loadSchedules();
    }
  } finally {
    togglingId.value = null;
  }
}

async function handleTriggerNow(row: Api.TaskOps.UnifiedSchedule) {
  triggeringId.value = row.taskId;
  try {
    const { error } = await fetchTriggerTaskOpsNow(row.bizDomain, row.taskId);
    if (!error) {
      window.$message?.success(`已手动触发「${row.taskName}」立即执行`);
      await loadSchedules();
    }
  } finally {
    triggeringId.value = null;
  }
}

// ==================== Cron 弹窗 ====================

async function openCronModal(row: Api.TaskOps.UnifiedSchedule) {
  cronTarget.value = row;
  cronInput.value = row.cronExpr || '0 0 2 * * ?';
  cronPreviewTimes.value = [];
  cronModalShow.value = true;
  await previewCronNow();
}

async function previewCronNow() {
  if (!cronInput.value.trim()) {
    cronPreviewTimes.value = [];
    return;
  }
  cronPreviewLoading.value = true;
  try {
    const { data, error } = await fetchPreviewTaskOpsCron(cronInput.value.trim(), 5);
    if (!error && data) {
      cronPreviewTimes.value = data;
    } else {
      cronPreviewTimes.value = [];
    }
  } finally {
    cronPreviewLoading.value = false;
  }
}

async function saveCron() {
  if (!cronTarget.value || !cronInput.value.trim()) return;
  cronSaving.value = true;
  try {
    const { error } = await fetchUpdateTaskOpsCron(
      cronTarget.value.bizDomain,
      cronTarget.value.taskId,
      cronInput.value.trim()
    );
    if (!error) {
      window.$message?.success('定时 Cron 表达式已更新');
      cronModalShow.value = false;
      await loadSchedules();
    }
  } finally {
    cronSaving.value = false;
  }
}

// ==================== 水位安全重置弹窗 ====================

async function openWatermarkModal(row: Api.TaskOps.UnifiedSchedule) {
  wmTarget.value = row;
  wmNewValue.value = row.watermarkValue || '';
  wmReason.value = '';
  wmLogs.value = [];
  wmModalShow.value = true;
  wmLogsLoading.value = true;
  try {
    const { data, error } = await fetchTaskOpsWatermarkLogs(row.bizDomain, row.taskId);
    if (!error && data) wmLogs.value = data;
  } finally {
    wmLogsLoading.value = false;
  }
}

async function submitResetWatermark() {
  if (!wmTarget.value) return;
  if (!wmReason.value.trim()) {
    window.$message?.warning('请填写重置增量水位的审计理由');
    return;
  }
  wmSaving.value = true;
  try {
    const { error } = await fetchResetTaskOpsWatermark(wmTarget.value.bizDomain, wmTarget.value.taskId, {
      watermarkId: wmTarget.value.watermarkId,
      newWatermark: wmNewValue.value.trim(),
      reason: wmReason.value.trim()
    });
    if (!error) {
      window.$message?.success('增量水位已安全重置并记录审计留痕');
      wmModalShow.value = false;
      await loadSchedules();
    }
  } finally {
    wmSaving.value = false;
  }
}

// ==================== 责任人交接弹窗 ====================

async function openOwnerModal(row: Api.TaskOps.UnifiedSchedule) {
  ownerTarget.value = row;
  ownerUserId.value = row.ownerUserId ?? null;
  ownerModalShow.value = true;
  if (assignableUsers.value.length === 0) {
    const { data, error } = await fetchTaskOpsAssignableUsers();
    if (!error && data) assignableUsers.value = data;
  }
}

const ownerOptions = computed(() =>
  assignableUsers.value.map(u => ({
    label: `${u.nickName || u.userName}${u.deptName ? `（${u.deptName}）` : ''}`,
    value: u.userId
  }))
);

async function submitOwnerChange() {
  if (!ownerTarget.value || !ownerUserId.value) {
    window.$message?.warning('请选择新责任人');
    return;
  }
  ownerSaving.value = true;
  try {
    const { error } = await fetchUpdateTaskOpsOwner(
      ownerTarget.value.bizDomain,
      ownerTarget.value.taskId,
      ownerUserId.value
    );
    if (!error) {
      window.$message?.success('任务责任人已交接');
      ownerModalShow.value = false;
      await loadSchedules();
    }
  } finally {
    ownerSaving.value = false;
  }
}

// ==================== 离线同步历史补数弹窗 ====================

function openComplementModal(row: Api.TaskOps.UnifiedSchedule) {
  compTarget.value = row;
  const todayStr = new Date().toISOString().slice(0, 10);
  compForm.value = {
    startDate: todayStr,
    endDate: todayStr,
    discreteDates: '',
    parallel: false,
    parallelism: 2
  };
  compModalShow.value = true;
}

async function submitComplement() {
  if (!compTarget.value) return;
  compSubmitting.value = true;
  try {
    const { data, error } = await fetchTriggerIntegrationComplement({
      jobId: compTarget.value.taskId,
      ...compForm.value
    });
    if (!error) {
      window.$message?.success(data?.message || '历史补数任务已提交');
      compModalShow.value = false;
      await loadSchedules();
    }
  } finally {
    compSubmitting.value = false;
  }
}

function goTaskInstances(row: Api.TaskOps.UnifiedSchedule) {
  router.push({
    path: '/ops/instances',
    query: {
      domain: row.bizDomain,
      taskId: String(row.taskId),
      taskName: row.taskName,
      timePreset: 'LAST_7D'
    }
  });
}

function goUpstreamInstances(row: Api.TaskOps.UnifiedSchedule) {
  if (!row.upstreamIntJobId) return;
  router.push({
    path: '/ops/instances',
    query: {
      domain: 'INTEGRATION',
      taskId: String(row.upstreamIntJobId),
      taskName: row.upstreamIntJobName || '',
      timePreset: 'LAST_7D'
    }
  });
}

function renderTodayStateTag(row: Api.TaskOps.UnifiedSchedule) {
  const map: Record<Api.TaskOps.TodayRunStatus, 'info' | 'error' | 'success' | 'warning' | 'default'> = {
    RUNNING: 'info',
    FAILED: 'error',
    SUCCESS: 'success',
    PENDING_TODAY: 'warning',
    PAUSED: 'default'
  };
  return (
    <div class="flex flex-col gap-2px">
      <div>
        <NTag size="small" bordered={false} type={map[row.todayRunStatus] || 'default'}>
          {row.todayRunLabel}
        </NTag>
      </div>
      {row.lastRunTime ? (
        <span class="font-mono text-11px text-slate-400">末次 {formatOpsShortTime(row.lastRunTime)}</span>
      ) : (
        <span class="text-11px text-slate-400">尚未执行</span>
      )}
    </div>
  );
}

const columns = computed<DataTableColumns<Api.TaskOps.UnifiedSchedule>>(() => [
  {
    title: '任务与链路',
    key: 'taskName',
    minWidth: 230,
    render: row => {
      const isInt = row.bizDomain === 'INTEGRATION';
      return (
        <div class="flex flex-col gap-3px py-2px">
          <div class="flex items-center gap-6px">
            <NTag size="tiny" bordered={false} type={isInt ? 'info' : 'primary'}>
              {row.subTypeLabel}
            </NTag>
            <button
              type="button"
              class="truncate border-0 bg-transparent p-0 text-left text-13px font-medium text-slate-800 hover:text-primary dark:text-slate-100"
              onClick={() => goTaskInstances(row)}
            >
              {row.taskName}
            </button>
          </div>
          <div class="truncate font-mono text-11.5px text-slate-400">
            {row.sourceTableName || '-'} → {row.targetTableName || '-'}
          </div>
        </div>
      );
    }
  },
  {
    title: '责任人',
    key: 'ownerName',
    width: 118,
    render: row => {
      const canEdit = canControlDomain(row.bizDomain);
      return (
        <div class="flex items-center gap-4px text-12.5px">
          <span class="truncate text-slate-700 dark:text-slate-200">{row.ownerName || '未分配'}</span>
          {canEdit ? (
            <NButton text size="tiny" type="primary" onClick={() => openOwnerModal(row)}>
              交接
            </NButton>
          ) : null}
        </div>
      );
    }
  },
  {
    title: '今日运行态',
    key: 'todayRunStatus',
    width: 158,
    render: row => renderTodayStateTag(row)
  },
  {
    title: '上游依赖',
    key: 'upstreamIntJobName',
    width: 150,
    render: row => {
      if (!row.upstreamIntJobId) {
        return <span class="text-12px text-slate-400">-</span>;
      }
      return (
        <NButton text size="tiny" type="info" onClick={() => goUpstreamInstances(row)}>
          {row.upstreamIntJobName || `作业 #${row.upstreamIntJobId}`} ↗
        </NButton>
      );
    }
  },
  {
    title: '定时调度与下次触发',
    key: 'cronExpr',
    minWidth: 196,
    render: row => {
      if (!row.supportsCron) {
        return <span class="text-12px text-slate-400">常驻实时流（免定时）</span>;
      }
      const online = row.scheduleStatus === 'ONLINE';
      const canTgl = canToggleDomain(row.bizDomain);
      const canEditCron = canControlDomain(row.bizDomain);
      return (
        <div class="flex flex-col gap-3px">
          <div class="flex items-center gap-8px">
            <NSwitch
              size="small"
              value={online}
              disabled={!canTgl}
              loading={togglingId.value === row.taskId}
              onUpdateValue={val => handleToggle(row, val)}
            />
            <span class="font-mono text-12px text-slate-700 dark:text-slate-200">{row.cronExpr || '未配置 Cron'}</span>
            {canEditCron ? (
              <NButton text size="tiny" type="primary" onClick={() => openCronModal(row)}>
                编辑
              </NButton>
            ) : null}
          </div>
          {row.nextFireTime ? (
            <span class="font-mono text-11px text-slate-400">下次 {formatOpsShortTime(row.nextFireTime)}</span>
          ) : (
            <span class="text-11px text-slate-400">{online ? '等待调度推算' : '未启用周期触发'}</span>
          )}
        </div>
      );
    }
  },
  {
    title: '增量水位',
    key: 'watermarkValue',
    minWidth: 170,
    render: row => {
      if (!row.supportsWatermark) {
        return <span class="text-12px text-slate-400">全量 / 覆写模式</span>;
      }
      const canReset = canResetWatermarkDomain(row.bizDomain);
      return (
        <div class="flex flex-col gap-2px text-12px">
          <div class="flex items-center gap-6px">
            <span class="truncate font-mono text-slate-700 dark:text-slate-200">
              {row.watermarkValue || '未初始化'}
            </span>
            {canReset ? (
              <NButton text size="tiny" type="warning" onClick={() => openWatermarkModal(row)}>
                重置
              </NButton>
            ) : null}
          </div>
          <span class="text-11px text-slate-400">水位列：{row.watermarkColumn || '-'}</span>
        </div>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 176,
    align: 'right',
    fixed: 'right',
    render: row => {
      const canCtrl = canControlDomain(row.bizDomain);
      return (
        <NSpace justify="end" size={6} wrap={false}>
          <NButton size="tiny" quaternary type="primary" onClick={() => goTaskInstances(row)}>
            实例
          </NButton>
          {canCtrl ? (
            <NPopconfirm onPositiveClick={() => handleTriggerNow(row)}>
              {{
                default: () => `确认立即手动触发「${row.taskName}」运行一次？`,
                trigger: () => (
                  <NButton size="tiny" quaternary loading={triggeringId.value === row.taskId}>
                    立即运行
                  </NButton>
                )
              }}
            </NPopconfirm>
          ) : null}
          {canCtrl && row.supportsComplement ? (
            <NTooltip>
              {{
                default: () => '离线贴源同步多日历补数',
                trigger: () => (
                  <NButton size="tiny" quaternary onClick={() => openComplementModal(row)}>
                    补数
                  </NButton>
                )
              }}
            </NTooltip>
          ) : null}
        </NSpace>
      );
    }
  }
]);

let firstMountHandled = false;
onMounted(() => {
  firstMountHandled = true;
  applyRouteQuery();
  loadSchedules();
});

onActivated(() => {
  if (firstMountHandled) {
    firstMountHandled = false;
    return;
  }
  applyRouteQuery();
  loadSchedules();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-12px">
    <!-- 顶部栏 -->
    <section
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/80 bg-white px-18px py-12px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <div class="flex flex-col gap-2px">
        <div class="flex items-center gap-8px">
          <h2 class="m-0 text-16px font-semibold text-slate-900 dark:text-slate-100">定时调度与水位</h2>
          <NTag size="small" :bordered="false" type="info">任务级今日运行看板</NTag>
        </div>
        <span class="text-12px text-slate-500 dark:text-slate-400">
          一任务一行核查名下全部已发布任务的今日达成态、定时策略、增量水位与责任人交接，不漏看未触发或暂停任务
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-10px">
        <NRadioGroup :value="viewScope" size="small" @update:value="handleScopeChange">
          <NRadioButton v-for="opt in scopeOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </NRadioButton>
        </NRadioGroup>
        <NButton size="small" secondary @click="router.push('/ops/instances')">查看运行实例</NButton>
        <NButton size="small" :loading="loading" @click="loadSchedules">刷新</NButton>
      </div>
    </section>

    <!-- 今日运行态分布筛选胶囊 -->
    <section class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <button
          v-for="pill in todayStatePills"
          :key="pill.key || 'ALL'"
          type="button"
          class="inline-flex cursor-pointer items-center gap-6px rd-999px border px-12px py-5px text-12.5px transition-all"
          :class="
            todayState === pill.key
              ? 'border-primary bg-primary/10 font-medium text-primary'
              : 'border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-[#1c1c1e] dark:text-slate-300'
          "
          @click="
            () => {
              todayState = pill.key;
              loadSchedules();
            }
          "
        >
          <span>{{ pill.label }}</span>
          <span class="font-mono text-12px opacity-80">{{ stateCounts[pill.countKey] ?? 0 }}</span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <NRadioGroup :value="bizDomain" size="small" @update:value="handleDomainChange">
          <NRadioButton value="ALL">全部域</NRadioButton>
          <NRadioButton value="INTEGRATION">贴源同步</NRadioButton>
          <NRadioButton value="PROCESSING">数据加工</NRadioButton>
        </NRadioGroup>
        <NSelect
          v-model:value="scheduleStatus"
          size="small"
          clearable
          placeholder="调度状态"
          :options="[
            { label: '调度已上线', value: 'ONLINE' },
            { label: '调度已暂停', value: 'OFFLINE' }
          ]"
          class="w-120px"
          @update:value="loadSchedules"
        />
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索任务名 / 表名 / 责任人"
          class="w-200px"
          @keyup.enter="loadSchedules"
          @clear="loadSchedules"
        />
      </div>
    </section>

    <!-- 调度台账表格 -->
    <section
      class="flex flex-col gap-10px rd-12px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#1c1c1e]"
    >
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="r => `${r.bizDomain}-${r.taskId}`"
        :scroll-x="1140"
        :bordered="false"
        size="small"
      />
      <div class="text-12px text-slate-400">共 {{ rows.length }} 个已发布任务</div>
    </section>

    <!-- 弹窗 1：编辑 Cron 与未来 5 次触发时间预览 -->
    <NModal v-model:show="cronModalShow" preset="card" title="编辑定时 Cron 表达式" style="width: 520px">
      <div v-if="cronTarget" class="flex flex-col gap-12px">
        <div class="text-12.5px text-slate-500">
          任务：
          <span class="font-medium text-slate-800 dark:text-slate-100">{{ cronTarget.taskName }}</span>
        </div>
        <div class="flex items-center gap-8px">
          <NInput v-model:value="cronInput" placeholder="如：0 0 2 * * ?（6/7 位 Quartz 或 5 位 Unix Cron）" />
          <NButton secondary :loading="cronPreviewLoading" @click="previewCronNow">校验预览</NButton>
        </div>
        <div class="flex flex-wrap gap-6px">
          <NButton
            v-for="p in cronPresets"
            :key="p.expr"
            size="tiny"
            quaternary
            type="primary"
            @click="
              () => {
                cronInput = p.expr;
                previewCronNow();
              }
            "
          >
            {{ p.label }} ({{ p.expr }})
          </NButton>
        </div>
        <div class="rd-8px bg-slate-50 p-10px text-12px dark:bg-white/[0.04]">
          <div class="mb-6px font-medium text-slate-600 dark:text-slate-300">未来 5 次触发时间预览</div>
          <div
            v-if="cronPreviewTimes.length > 0"
            class="flex flex-col gap-4px font-mono text-slate-700 dark:text-slate-200"
          >
            <div v-for="(t, i) in cronPreviewTimes" :key="t">{{ i + 1 }}. {{ t }}</div>
          </div>
          <div v-else class="text-slate-400">请输入合法的 Cron 表达式并点击校验预览</div>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="cronModalShow = false">取消</NButton>
          <NButton type="primary" :loading="cronSaving" @click="saveCron">保存生效</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 弹窗 2：带必填审计理由的水位安全重置 -->
    <NModal v-model:show="wmModalShow" preset="card" title="安全重置增量水位游标" style="width: 560px">
      <div v-if="wmTarget" class="flex flex-col gap-12px">
        <NAlert type="warning" :bordered="false">
          重置增量水位将改变下次增量拉取或加工的起点，请确认目标表已支持幂等去重并填写审计理由。
        </NAlert>
        <div class="grid grid-cols-2 gap-8px rd-8px bg-slate-50 p-10px text-12px dark:bg-white/[0.04]">
          <div>
            <div class="text-slate-400">目标任务</div>
            <div class="mt-2px font-medium">{{ wmTarget.taskName }}</div>
          </div>
          <div>
            <div class="text-slate-400">当前水位（列：{{ wmTarget.watermarkColumn || '-' }}）</div>
            <div class="mt-2px font-mono font-medium">{{ wmTarget.watermarkValue || '未初始化' }}</div>
          </div>
        </div>
        <NForm label-placement="top" size="small">
          <NFormItem label="新水位值">
            <NInput v-model:value="wmNewValue" placeholder="如：2026-12-01 00:00:00 或整型 ID（留空表示从头重算）" />
          </NFormItem>
          <NFormItem label="重置审计理由（必填）" required>
            <NInput
              v-model:value="wmReason"
              type="textarea"
              :rows="2"
              placeholder="例如：上游源库补录历史数据，需回退水位重跑近 3 天增量"
            />
          </NFormItem>
        </NForm>
        <div v-if="wmLogs.length > 0" class="rd-8px border border-slate-200/80 p-10px text-12px dark:border-white/10">
          <div class="mb-6px font-medium text-slate-600 dark:text-slate-300">近期重置审计留痕</div>
          <NScrollbar style="max-height: 140px">
            <div
              v-for="(l, idx) in wmLogs"
              :key="l.logId || idx"
              class="border-b border-slate-100 py-6px last:border-0 dark:border-white/5"
            >
              <div class="flex items-center justify-between font-mono text-11.5px">
                <span>{{ l.prevWatermark || '(空)' }} → {{ l.newWatermark || '(空)' }}</span>
                <span class="text-slate-400">{{ formatOpsDateTime(l.operateTime) }}</span>
              </div>
              <div class="mt-2px text-slate-500">
                理由：{{ l.reason }}
                <span v-if="l.operatorName" class="ml-6px text-slate-400">（{{ l.operatorName }}）</span>
              </div>
            </div>
          </NScrollbar>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="wmModalShow = false">取消</NButton>
          <NButton type="warning" :loading="wmSaving" @click="submitResetWatermark">确认重置</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 弹窗 3：责任人交接 -->
    <NModal v-model:show="ownerModalShow" preset="card" title="交接任务责任人" style="width: 440px">
      <div v-if="ownerTarget" class="flex flex-col gap-12px">
        <div class="text-12.5px text-slate-500">
          将任务「
          <span class="font-medium text-slate-800 dark:text-slate-100">{{ ownerTarget.taskName }}</span>
          」交接给新责任人后，该任务的日常运行实例与故障告警将归入其「我负责的」视角。
        </div>
        <NSelect v-model:value="ownerUserId" filterable placeholder="选择新责任人" :options="ownerOptions" />
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="ownerModalShow = false">取消</NButton>
          <NButton type="primary" :loading="ownerSaving" @click="submitOwnerChange">确认交接</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 弹窗 4：离线贴源同步历史补数 -->
    <NModal v-model:show="compModalShow" preset="card" title="离线同步历史日历补数" style="width: 500px">
      <div v-if="compTarget" class="flex flex-col gap-10px">
        <div class="text-12.5px text-slate-500">
          目标作业：
          <span class="font-medium text-slate-800 dark:text-slate-100">{{ compTarget.taskName }}</span>
        </div>
        <NForm label-placement="top" size="small">
          <NFormItem label="补数业务日期范围">
            <NDatePicker
              v-model:formatted-value="compDateRange"
              type="daterange"
              value-format="yyyy-MM-dd"
              clearable
              class="w-full"
            />
          </NFormItem>
          <NFormItem label="离散日期（可选，优先于区间，逗号分隔）">
            <NInput v-model:value="compForm.discreteDates" placeholder="如：2026-12-01,2026-12-03" />
          </NFormItem>
          <div class="flex items-center gap-16px">
            <NCheckbox v-model:checked="compForm.parallel">并行补数</NCheckbox>
            <NInputNumber
              v-if="compForm.parallel"
              v-model:value="compForm.parallelism"
              :min="1"
              :max="8"
              size="small"
              class="w-110px"
            />
          </div>
        </NForm>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="compModalShow = false">取消</NButton>
          <NButton type="primary" :loading="compSubmitting" @click="submitComplement">提交补数</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
