<script setup lang="tsx">
import { computed, onActivated, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDropdown, NSwitch, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import IconCarbonActivity from '~icons/carbon/activity';
import IconCarbonChartBar from '~icons/carbon/chart-bar';
import IconCarbonFlowData from '~icons/carbon/flow-data';
import IconCarbonOverflowMenuHorizontal from '~icons/carbon/overflow-menu-horizontal';
import IconCarbonPlay from '~icons/carbon/play';
import IconCarbonTime from '~icons/carbon/time';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
import { useAuth } from '@/hooks/business/auth';
import {
  fetchApproveProcSynonym,
  fetchDeleteProcTask,
  fetchGetProcAlignMetrics,
  fetchGetProcOpsOverview,
  fetchGetProcTaskDetail,
  fetchGetProcTasks,
  fetchListProcConsensus,
  fetchListProcSynonyms,
  fetchRebuildProcConsensus,
  fetchRunProcTaskNow,
  fetchSyncProcTaskLineage,
  fetchToggleProcSchedule
} from '@/service/api/processing';
import ProcTaskTranscodeReportDrawer from '../components/task-transcode-report-drawer.vue';

defineOptions({ name: 'ProcessingTasksPage' });

const router = useRouter();
const { hasAuth } = useAuth();
const canAdd = computed(() => hasAuth('processing:task:add'));
const canRemove = computed(() => hasAuth('processing:task:remove'));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const canRun = computed(() => hasAuth('processing:task:run'));
const canOpsControl = computed(() => hasAuth('processing:ops:control'));

const loading = ref(false);
const runningTaskId = ref<CommonType.IdType | null>(null);
const syncingLineageTaskId = ref<CommonType.IdType | null>(null);

const keyword = ref('');
const statusFilter = ref<string | null>(null);
const taskModeFilter = ref<string>('');
const pageNum = ref(1);
const pageSize = ref(15);
const total = ref(0);
const taskList = ref<Api.Processing.ProcTask[]>([]);

const opsOverview = ref<Record<string, any>>({});
const alignMetrics = ref<Record<string, any>>({});

// 语义词林与生效群体共识库管理抽屉
const synonymDrawerShow = ref(false);
const knowledgeDrawerTab = ref<'consensus' | 'synonyms'>('consensus');
const synonymLoading = ref(false);
const synonymKeyword = ref('');
const synonymStatus = ref<string | null>(null);
const synonymList = ref<Array<Record<string, any>>>([]);

const consensusLoading = ref(false);
const consensusRebuilding = ref(false);
const consensusKeyword = ref('');
const consensusTypeFilter = ref<string | null>(null);
const consensusList = ref<Api.Processing.AlignConsensusItem[]>([]);

// 版本历史抽屉
const versionDrawerShow = ref(false);
const versionLoading = ref(false);
const versionTaskName = ref('');
const versionList = ref<Api.Processing.ProcTaskVersion[]>([]);
const activeVersionId = ref<CommonType.IdType | null>(null);
const activeSqlTab = ref<'main' | 'reconcile' | 'quarantine'>('main');
const copiedSql = ref(false);

// 已发布任务代码字段翻译率抽屉
const transcodeDrawerShow = ref(false);
const transcodeTaskId = ref<CommonType.IdType | null>(null);
const transcodeTaskName = ref('');

function isPublishedTask(row: Api.Processing.ProcTask) {
  if ((row.currentVersion ?? 0) > 0) return true;
  return row.status === 'PUBLISHED' || row.status === 'ONLINE' || row.status === 'OFFLINE';
}

function openTranscodeReport(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  transcodeTaskId.value = row.taskId;
  transcodeTaskName.value = row.taskName;
  transcodeDrawerShow.value = true;
}

let searchTimer: number | null = null;
let copyResetTimer: number | null = null;

const statusOptions = [
  { label: '草稿编辑中', value: 'DRAFT' },
  { label: '待标准审批', value: 'DRAFT_WAITING_STD' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '调度上线', value: 'ONLINE' },
  { label: '调度下线', value: 'OFFLINE' }
];

const hasActiveFilter = computed(() => Boolean(keyword.value.trim() || statusFilter.value || taskModeFilter.value));

const waitingApprovalCount = computed(() => Number(opsOverview.value.waitingApprovalTasks ?? 0));
const circuitBrokenCount = computed(() => Number(opsOverview.value.circuitBrokenInstances ?? 0));
const candidateSynonymCount = computed(() => Number(alignMetrics.value.autoLearnedCandidateCount ?? 0));

const activeVersion = computed<Api.Processing.ProcTaskVersion | null>(() => {
  if (!versionList.value.length) return null;
  if (activeVersionId.value != null) {
    const matched = versionList.value.find(v => String(v.versionId) === String(activeVersionId.value));
    if (matched) return matched;
  }
  return versionList.value[0];
});

const activeVersionSqlContent = computed(() => {
  const v = activeVersion.value;
  if (!v) return '';
  if (activeSqlTab.value === 'reconcile') return v.reconcileSql || '-- 当前版本未生成守恒对账 SQL';
  if (activeSqlTab.value === 'quarantine') return v.quarantineSql || '-- 当前版本未生成脏数据隔离 SQL';
  return v.mainSql || '-- 当前版本无主执行 SQL';
});

function formatCompactTime(ts?: string) {
  if (!ts) return '';
  return ts.length >= 16 ? ts.slice(5, 16) : ts;
}

function renderTaskStatusBadge(status?: string) {
  const map: Record<string, { dot: string; text: string; bg: string; label: string }> = {
    ONLINE: {
      dot: 'bg-emerald-500',
      text: 'text-emerald-700 dark:text-emerald-300',
      bg: 'bg-emerald-50/90 dark:bg-emerald-950/40',
      label: '调度上线'
    },
    PUBLISHED: {
      dot: 'bg-blue-500',
      text: 'text-blue-700 dark:text-blue-300',
      bg: 'bg-blue-50/90 dark:bg-blue-950/40',
      label: '已发布'
    },
    DRAFT_WAITING_STD: {
      dot: 'bg-amber-500',
      text: 'text-amber-700 dark:text-amber-300',
      bg: 'bg-amber-50/90 dark:bg-amber-950/40',
      label: '待审标准'
    },
    OFFLINE: {
      dot: 'bg-slate-400',
      text: 'text-slate-600 dark:text-neutral-400',
      bg: 'bg-slate-100/90 dark:bg-neutral-800/80',
      label: '已下线'
    },
    DRAFT: {
      dot: 'bg-slate-300 dark:bg-neutral-500',
      text: 'text-slate-600 dark:text-neutral-400',
      bg: 'bg-slate-100/80 dark:bg-neutral-800/70',
      label: '草稿'
    }
  };
  const cfg = map[status || 'DRAFT'] || map.DRAFT;
  return (
    <span class={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${cfg.bg} ${cfg.text}`}>
      <span class={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function renderRunStatusInline(status?: string) {
  const map: Record<string, { dot: string; text: string; label: string }> = {
    SUCCESS: { dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400', label: '成功' },
    FAILED: { dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', label: '失败' },
    RUNNING: { dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400', label: '运行中' },
    CIRCUIT_BROKEN: { dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400', label: '异常熔断' },
    PENDING: { dot: 'bg-slate-400', text: 'text-slate-500 dark:text-neutral-400', label: '待执行' }
  };
  const cfg = map[status || ''] || { dot: 'bg-slate-400', text: 'text-slate-500', label: status || '-' };
  return (
    <span class={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.text}`}>
      <span class={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function renderReconcileInline(status?: string) {
  if (!status) return null;
  const map: Record<string, { text: string; label: string }> = {
    PASSED: { text: 'text-emerald-600 dark:text-emerald-400', label: '守恒平账' },
    FAILED: { text: 'text-rose-600 dark:text-rose-400', label: '对账差异' },
    WRITTEN_OFF: { text: 'text-amber-600 dark:text-amber-400', label: '人工核销' }
  };
  const cfg = map[status] || { text: 'text-slate-500', label: status };
  return (
    <>
      <span class="text-slate-300 dark:text-neutral-700">·</span>
      <span class={`text-[11px] font-medium ${cfg.text}`}>{cfg.label}</span>
    </>
  );
}

function getRowOverflowOptions(row: Api.Processing.ProcTask): DropdownOption[] {
  const options: DropdownOption[] = [];
  if (row.taskId) {
    options.push({
      label: '查看运行记录',
      key: 'opsInstances',
      icon: () => <IconCarbonActivity class="text-14px text-sky-600" />
    });
  }
  if (isPublishedTask(row) && (row.codeColCount ?? 0) > 0) {
    options.push({
      label: '查看代码字段翻译率',
      key: 'transcodeReport',
      icon: () => <IconCarbonChartBar class="text-14px text-primary" />
    });
  }
  if (canOpsControl.value && row.targetTableName) {
    options.push({
      label: syncingLineageTaskId.value === row.taskId ? '正在补报血缘...' : '补报血缘与元数据',
      key: 'syncLineage',
      disabled: syncingLineageTaskId.value === row.taskId,
      icon: () => <IconCarbonFlowData class="text-14px text-slate-500" />
    });
  }
  if (canRemove.value) {
    if (options.length > 0) {
      options.push({ type: 'divider', key: 'divider-delete' });
    }
    options.push({
      label: () => <span class="text-rose-600 dark:text-rose-400">删除任务</span>,
      key: 'delete',
      icon: () => <IconCarbonTrashCan class="text-14px text-rose-500" />
    });
  }
  return options;
}

function handleOverflowSelect(key: string, row: Api.Processing.ProcTask) {
  if (key === 'opsInstances' && row.taskId) {
    router.push({
      path: '/ops/instances',
      query: { domain: 'PROCESSING', taskId: String(row.taskId), taskName: row.taskName || '', timePreset: 'LAST_7D' }
    });
    return;
  }
  if (key === 'transcodeReport') {
    openTranscodeReport(row);
    return;
  }
  if (key === 'syncLineage') {
    handleSyncLineage(row);
    return;
  }
  if (key === 'delete') {
    confirmDelete(row);
  }
}

function confirmDelete(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  if (window.$dialog) {
    window.$dialog.warning({
      title: '确认删除数据处理任务',
      content: `删除任务「${row.taskName}」后不可恢复，该任务已沉淀的对标共识将同步回收。`,
      positiveText: '确认删除',
      negativeText: '取消',
      onPositiveClick: () => handleDelete(row)
    });
    return;
  }
  handleDelete(row);
}

const columns = computed<DataTableColumns<Api.Processing.ProcTask>>(() => [
  {
    title: '任务名称 / 编码',
    key: 'taskName',
    minWidth: 260,
    render: row => {
      const isFusion = row.taskMode === 'FUSION_MATRIX';
      return (
        <div class="min-w-0 flex flex-col gap-1 py-0.5">
          <div class="flex items-center gap-2">
            <span
              class={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                isFusion
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300'
              }`}
            >
              {isFusion ? '多表融合' : '单表标化'}
            </span>
            <button
              type="button"
              title={row.taskName}
              class="min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[13px] text-slate-900 font-medium transition-colors dark:text-neutral-100 hover:text-primary"
              onClick={() => openTaskEditor(row)}
            >
              {row.taskName}
            </button>
          </div>
          <div class="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
            <span class="truncate">{row.taskCode || '-'}</span>
            {row.processMode === 'REALTIME' && (
              <span class="rounded bg-sky-50 px-1 py-0 text-[10px] text-sky-600 font-sans dark:bg-sky-950/60 dark:text-sky-300">
                实时流式
              </span>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '源表 → 目标标准表',
    key: 'tables',
    minWidth: 290,
    render: row => {
      const srcPath = `${row.sourceDbName ? `${row.sourceDbName}.` : ''}${row.sourceTableName || '-'}`;
      const tgtPath = `${row.targetDbName ? `${row.targetDbName}.` : ''}${row.targetTableName || '待建模'}`;
      return (
        <div class="min-w-0 flex flex-col gap-1 py-0.5 text-xs">
          <div class="flex items-center gap-1.5">
            <span class="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500 font-medium dark:bg-neutral-800 dark:text-neutral-400">
              源
            </span>
            <span class="truncate text-slate-600 font-mono dark:text-neutral-300" title={srcPath}>
              {srcPath}
            </span>
            {row.sourceDsDeleted && (
              <span class="shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-600 font-medium dark:bg-rose-950/60 dark:text-rose-300">
                源已删
              </span>
            )}
          </div>
          <div class="flex items-center gap-1.5">
            <span class="shrink-0 rounded bg-emerald-50 px-1 text-[10px] text-emerald-700 font-medium dark:bg-emerald-950/60 dark:text-emerald-400">
              标
            </span>
            <span
              class={`truncate font-mono ${
                row.targetTableName
                  ? 'text-slate-800 dark:text-neutral-100'
                  : 'text-slate-400 italic dark:text-neutral-500'
              }`}
              title={tgtPath}
            >
              {tgtPath}
            </span>
            {row.targetDsDeleted && (
              <span class="shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-600 font-medium dark:bg-rose-950/60 dark:text-rose-300">
                目标源已删
              </span>
            )}
            {row.targetTableName && (
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <span
                      class={`inline-flex shrink-0 cursor-help items-center gap-1 text-[11px] ${
                        row.targetTableId
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <span
                        class={`h-1.5 w-1.5 rounded-full ${row.targetTableId ? 'bg-emerald-500' : 'bg-amber-500'}`}
                      />
                      {row.targetTableId ? '血缘就绪' : '待注册'}
                    </span>
                  ),
                  default: () =>
                    row.targetTableId
                      ? `目标标准表已注册元数据目录 (ID: ${row.targetTableId})`
                      : '目标表尚未关联元数据目录，发布建表或在更多菜单点击「补报血缘」可自动注册并补链'
                }}
              </NTooltip>
            )}
          </div>
        </div>
      );
    }
  },
  {
    title: '状态 / 版本',
    key: 'status',
    width: 138,
    render: row => (
      <div class="flex items-center gap-2">
        {renderTaskStatusBadge(row.status)}
        <span class="rounded bg-slate-100/90 px-1.5 py-0.5 text-[11px] text-slate-500 font-mono tabular-nums dark:bg-neutral-800 dark:text-neutral-400">
          v{row.currentVersion || 0}
        </span>
      </div>
    )
  },
  {
    title: '定时调度',
    key: 'scheduleStatus',
    width: 142,
    render: row => (
      <div class="flex items-center gap-2">
        <NSwitch
          size="small"
          value={row.scheduleStatus === 'ONLINE'}
          disabled={
            (!canPublish.value && !hasAuth('processing:ops:control')) ||
            !row.currentVersion ||
            row.status === 'DRAFT' ||
            row.status === 'DRAFT_WAITING_STD'
          }
          onUpdateValue={val => handleToggleSchedule(row, val)}
        />
        <span
          class="truncate text-xs text-slate-500 font-mono dark:text-neutral-400"
          title={row.triggerMode === 'CRON' ? row.cronExpr || '-' : '仅手动触发'}
        >
          {row.triggerMode === 'CRON' ? row.cronExpr || '-' : '仅手动'}
        </span>
      </div>
    )
  },
  {
    title: '最近运行 / 对账',
    key: 'lastRun',
    width: 184,
    render: row => {
      if (!row.lastRunStatus && !row.lastRunTime) {
        return <span class="text-xs text-slate-400 dark:text-neutral-500">未执行</span>;
      }
      return (
        <div class="flex flex-col gap-0.5 py-0.5">
          <div class="flex items-center gap-1.5">
            {renderRunStatusInline(row.lastRunStatus)}
            <button
              type="button"
              title="查看该任务的统一数据对账单"
              class="cursor-pointer border-0 bg-transparent p-0 hover:underline"
              onClick={() =>
                router.push({
                  path: '/governance/reconcile',
                  query: { domain: 'PROCESSING', ownerId: String(row.taskId) }
                })
              }
            >
              {renderReconcileInline(row.lastReconcileStatus)}
            </button>
          </div>
          <span class="text-[11px] text-slate-400 font-mono tabular-nums dark:text-neutral-500">
            {row.lastRunTime || '—'}
          </span>
        </div>
      );
    }
  },
  {
    title: '代码翻译率',
    key: 'codeTranslationRate',
    width: 168,
    render: row => {
      if (!isPublishedTask(row)) {
        return <span class="text-xs text-slate-400 dark:text-neutral-500">未发布</span>;
      }
      const codeCols = Number(row.codeColCount ?? 0);
      if (codeCols <= 0) {
        return <span class="text-xs text-slate-400 dark:text-neutral-500">无代码列</span>;
      }
      const rate = row.codeTranslationRate;
      const untrCols = Number(row.untranslatedCodeColCount ?? 0);
      if (rate === null || rate === undefined) {
        return (
          <button
            type="button"
            class="group flex w-full cursor-pointer flex-col gap-0.5 rounded-md border-0 bg-transparent px-1.5 py-1 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-neutral-800/70"
            onClick={() => openTranscodeReport(row)}
          >
            <span class="text-xs font-medium text-primary group-hover:underline">待运行统计</span>
            <span class="text-[11px] text-slate-500 tabular-nums dark:text-neutral-400">
              {codeCols} 个代码列 · 点击查看
            </span>
          </button>
        );
      }
      const rateCls =
        rate < 85
          ? 'text-rose-600 dark:text-rose-400'
          : rate < 98
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-emerald-600 dark:text-emerald-400';
      const barCls = rate < 85 ? 'bg-rose-500' : rate < 98 ? 'bg-amber-500' : 'bg-emerald-500';
      return (
        <button
          type="button"
          title="点击查看本任务各代码字段翻译率与未翻译原值"
          class="group flex w-full cursor-pointer flex-col gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-neutral-800/70"
          onClick={() => openTranscodeReport(row)}
        >
          <div class="flex items-baseline justify-between gap-1.5 tabular-nums">
            <span class={`font-mono text-13px font-semibold ${rateCls}`}>{Number(rate).toFixed(1)}%</span>
            <span class="text-[11px] text-slate-500 group-hover:text-primary dark:text-neutral-400">明细 →</span>
          </div>
          <div class="h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-neutral-800">
            <div class={`h-full rounded-full ${barCls}`} style={{ width: `${Math.min(100, Math.max(0, rate))}%` }} />
          </div>
          <div class="text-[11px] text-slate-500 tabular-nums dark:text-neutral-400">
            {codeCols} 列 ·{' '}
            {untrCols > 0 ? (
              <span class="font-medium text-rose-600 dark:text-rose-400">{untrCols} 列待补码</span>
            ) : (
              <span class="text-emerald-600 dark:text-emerald-400">全部达标</span>
            )}
          </div>
        </button>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 196,
    align: 'right',
    fixed: 'right',
    render: row => {
      const overflowOptions = getRowOverflowOptions(row);
      const runDisabled = !row.currentVersion || row.status === 'DRAFT_WAITING_STD';
      return (
        <div class="inline-flex items-center justify-end gap-1">
          <NButton size="small" secondary type="primary" onClick={() => openTaskEditor(row)}>
            {row.taskMode === 'FUSION_MATRIX' ? '设计器' : '配置向导'}
          </NButton>
          {canRun.value && (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <NButton
                    size="small"
                    quaternary
                    circle
                    aria-label={`立即运行 ${row.taskName}`}
                    loading={runningTaskId.value === row.taskId}
                    disabled={runDisabled}
                    onClick={() => handleRunNow(row)}
                  >
                    {{ icon: () => <IconCarbonPlay class="text-15px text-slate-600 dark:text-neutral-300" /> }}
                  </NButton>
                ),
                default: () =>
                  !row.currentVersion
                    ? '请先发布任务后再执行'
                    : row.status === 'DRAFT_WAITING_STD'
                      ? '存在待审批的新数据元/限定词，审批通过后自动解锁'
                      : '立即运行并自动对账'
              }}
            </NTooltip>
          )}
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <NButton
                  size="small"
                  quaternary
                  circle
                  aria-label={`查看 ${row.taskName} 版本快照`}
                  onClick={() => openVersions(row)}
                >
                  {{ icon: () => <IconCarbonTime class="text-15px text-slate-600 dark:text-neutral-300" /> }}
                </NButton>
              ),
              default: () => `发布版本快照${row.currentVersion ? ` (当前 v${row.currentVersion})` : ''}`
            }}
          </NTooltip>
          {overflowOptions.length > 0 && (
            <NDropdown
              trigger="click"
              placement="bottom-end"
              options={overflowOptions}
              onSelect={key => handleOverflowSelect(String(key), row)}
            >
              <NButton size="small" quaternary circle aria-label={`更多操作：${row.taskName}`}>
                {{
                  icon: () => (
                    <IconCarbonOverflowMenuHorizontal class="text-15px text-slate-600 dark:text-neutral-300" />
                  )
                }}
              </NButton>
            </NDropdown>
          )}
        </div>
      );
    }
  }
]);

const consensusColumns = computed<DataTableColumns<Api.Processing.AlignConsensusItem>>(() => [
  {
    title: '源字段 (归一化)',
    key: 'sourceColNorm',
    width: 158,
    render: row => (
      <div class="min-w-0 leading-snug">
        <div class="truncate text-xs text-slate-800 font-medium font-mono dark:text-neutral-100">
          {row.sourceColNorm}
        </div>
        {row.sourceCommentNorm && (
          <div class="truncate text-[11px] text-slate-400 dark:text-neutral-500" title={row.sourceCommentNorm}>
            {row.sourceCommentNorm}
          </div>
        )}
      </div>
    )
  },
  {
    title: '共识目标数据元与限定词',
    key: 'targetDeName',
    minWidth: 210,
    render: row => (
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs text-slate-800 font-medium dark:text-neutral-100">{row.targetDeName}</span>
        {row.targetDeCode && (
          <span class="text-[11px] text-slate-400 font-mono dark:text-neutral-500">{row.targetDeCode}</span>
        )}
        {(row.targetDqNamesJson || []).map(dq => (
          <span
            key={dq}
            class="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700 font-medium dark:bg-blue-950/60 dark:text-blue-300"
          >
            {dq}
          </span>
        ))}
      </div>
    )
  },
  {
    title: '类型',
    key: 'isContextException',
    width: 96,
    render: row => {
      const isExc = row.isContextException === '1';
      return (
        <span
          class={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${
            isExc
              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
          }`}
        >
          <span class={`h-1.5 w-1.5 rounded-full ${isExc ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          {isExc ? '业务特例' : '全局共识'}
        </span>
      );
    }
  },
  {
    title: '支撑度',
    key: 'confirmCount',
    width: 112,
    render: row => (
      <span class="text-xs text-slate-600 tabular-nums dark:text-neutral-300">
        {row.confirmCount} 任务 · {row.distinctUserCount} 人
      </span>
    )
  },
  {
    title: '支撑源表',
    key: 'confirmedTableNamesJson',
    minWidth: 150,
    ellipsis: { tooltip: true },
    render: row => {
      const tables = row.confirmedTableNamesJson?.length
        ? row.confirmedTableNamesJson.join('、')
        : row.lastConfirmTableName || '—';
      return <span class="text-xs text-slate-500 font-mono dark:text-neutral-400">{tables}</span>;
    }
  },
  {
    title: '信任分',
    key: 'trustScore',
    width: 78,
    align: 'right',
    render: row => {
      const pct = Math.round(Number(row.trustScore || 0) * 100);
      const tone =
        pct >= 85
          ? 'text-emerald-700 dark:text-emerald-400'
          : pct >= 60
            ? 'text-slate-700 dark:text-neutral-300'
            : 'text-amber-600 dark:text-amber-400';
      return <span class={`text-xs font-mono font-semibold tabular-nums ${tone}`}>{pct}%</span>;
    }
  }
]);

const synonymColumns = computed<DataTableColumns<Record<string, any>>>(() => [
  {
    title: '规范词簇',
    key: 'clusterName',
    minWidth: 180,
    render: row => (
      <div class="min-w-0 leading-snug">
        <div class="truncate text-xs text-slate-800 font-medium dark:text-neutral-100">{row.clusterName || '-'}</div>
        <div class="truncate text-[11px] text-slate-400 font-mono dark:text-neutral-500">{row.clusterCode || '-'}</div>
      </div>
    )
  },
  {
    title: '同义 / 简称 / 缩写',
    key: 'termRaw',
    minWidth: 160,
    render: row => <span class="text-xs text-slate-800 font-medium font-mono dark:text-neutral-100">{row.termRaw}</span>
  },
  {
    title: '角色',
    key: 'termRole',
    width: 96,
    render: row => (
      <span class="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 font-medium dark:bg-neutral-800 dark:text-neutral-300">
        {row.termRole === 'MODIFIER' ? '限定修饰' : row.termRole === 'ABBR' ? '拼音缩写' : '核心词'}
      </span>
    )
  },
  {
    title: '权重',
    key: 'weight',
    width: 72,
    align: 'right',
    render: row => <span class="text-xs text-slate-600 font-mono tabular-nums dark:text-neutral-300">{row.weight}</span>
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: row => {
      const isActive = row.status === 'ACTIVE';
      return (
        <span
          class={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${
            isActive
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
          }`}
        >
          <span class={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          {isActive ? '已生效' : '候选待审'}
        </span>
      );
    }
  },
  {
    title: '操作',
    key: 'action',
    width: 96,
    align: 'right',
    render: row =>
      row.status === 'CANDIDATE' ? (
        <NButton size="tiny" type="primary" secondary onClick={() => handleApproveSynonym(row.synonymId)}>
          审核生效
        </NButton>
      ) : (
        <span class="text-xs text-slate-400 dark:text-neutral-500">已启用</span>
      )
  }
]);

async function loadData() {
  loading.value = true;
  try {
    const [taskRes, opsRes, metricRes] = await Promise.all([
      fetchGetProcTasks({
        keyword: keyword.value.trim() || undefined,
        status: statusFilter.value || undefined,
        taskMode: taskModeFilter.value || undefined,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      }),
      fetchGetProcOpsOverview(),
      fetchGetProcAlignMetrics()
    ]);
    if (!taskRes.error && taskRes.data) {
      taskList.value = taskRes.data.rows || [];
      total.value = Number(taskRes.data.total || 0);
    }
    if (!opsRes.error && opsRes.data) opsOverview.value = opsRes.data;
    if (!metricRes.error && metricRes.data) alignMetrics.value = metricRes.data;
  } finally {
    loading.value = false;
  }
}

function openWizard(taskId?: CommonType.IdType | null) {
  if (taskId) {
    router.push({ name: 'processing_wizard', query: { taskId: String(taskId) } });
  } else {
    router.push({ name: 'processing_wizard' });
  }
}

function openFusionDesigner(taskId?: CommonType.IdType | null) {
  if (taskId) {
    router.push({ name: 'processing_fusion', query: { taskId: String(taskId) } });
  } else {
    router.push({ name: 'processing_fusion', query: { mode: 'new' } });
  }
}

function openTaskEditor(row: Api.Processing.ProcTask) {
  if (row.taskMode === 'FUSION_MATRIX') {
    openFusionDesigner(row.taskId);
  } else {
    openWizard(row.taskId);
  }
}

async function handleToggleSchedule(row: Api.Processing.ProcTask, online: boolean) {
  if (!row.taskId) return;
  const res = await fetchToggleProcSchedule(row.taskId, online);
  if (!res.error) {
    window.$message?.success(online ? '定时调度已上线生效' : '定时调度已下线暂停');
    await loadData();
  }
}

async function handleRunNow(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  runningTaskId.value = row.taskId;
  try {
    const res = await fetchRunProcTaskNow(row.taskId);
    if (!res.error && res.data) {
      window.$message?.success(`批次 ${res.data.batchNo} 执行完成，状态：${res.data.status}`);
      await loadData();
    }
  } finally {
    runningTaskId.value = null;
  }
}

async function handleDelete(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  const res = await fetchDeleteProcTask(row.taskId);
  if (!res.error) {
    window.$message?.success('任务已删除');
    await loadData();
  }
}

async function openVersions(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  versionTaskName.value = row.taskName;
  versionDrawerShow.value = true;
  versionLoading.value = true;
  versionList.value = [];
  activeVersionId.value = null;
  activeSqlTab.value = 'main';
  copiedSql.value = false;
  try {
    const res = await fetchGetProcTaskDetail(row.taskId);
    if (!res.error && res.data) {
      versionList.value = res.data.versions || [];
      activeVersionId.value = versionList.value[0]?.versionId ?? null;
    }
  } finally {
    versionLoading.value = false;
  }
}

function selectVersion(v: Api.Processing.ProcTaskVersion) {
  activeVersionId.value = v.versionId;
  activeSqlTab.value = 'main';
  copiedSql.value = false;
}

async function copyActiveSql() {
  const sql = activeVersionSqlContent.value;
  if (!sql || sql.startsWith('-- ')) return;
  try {
    await navigator.clipboard.writeText(sql);
    copiedSql.value = true;
    window.$message?.success('已复制 SQL 到剪贴板');
    if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
    copyResetTimer = window.setTimeout(() => {
      copiedSql.value = false;
    }, 1800);
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

async function openSynonymDrawer(initialTab: 'consensus' | 'synonyms' = 'consensus', onlyCandidates = false) {
  knowledgeDrawerTab.value = initialTab;
  if (onlyCandidates) {
    synonymStatus.value = 'CANDIDATE';
  }
  synonymDrawerShow.value = true;
  await Promise.all([loadConsensus(), loadSynonyms()]);
}

function filterPendingApproval() {
  if (waitingApprovalCount.value <= 0) return;
  statusFilter.value = statusFilter.value === 'DRAFT_WAITING_STD' ? null : 'DRAFT_WAITING_STD';
  handleSearch();
}

async function loadConsensus() {
  consensusLoading.value = true;
  try {
    const res = await fetchListProcConsensus({
      keyword: consensusKeyword.value.trim() || undefined,
      isContextException: consensusTypeFilter.value || undefined
    });
    if (!res.error && res.data) consensusList.value = res.data;
  } finally {
    consensusLoading.value = false;
  }
}

async function handleRebuildConsensus() {
  consensusRebuilding.value = true;
  try {
    const res = await fetchRebuildProcConsensus();
    if (!res.error && res.data) {
      window.$message?.success(
        `共识库校准完成：已基于 ${res.data.activePublishedTaskCount} 个生效任务更新 ${res.data.upsertedCount} 条共识，清理失效/误标记录 ${res.data.removedCount} 条`
      );
      await Promise.all([loadConsensus(), loadData()]);
    }
  } finally {
    consensusRebuilding.value = false;
  }
}

async function loadSynonyms() {
  synonymLoading.value = true;
  try {
    const res = await fetchListProcSynonyms({
      status: synonymStatus.value || undefined,
      keyword: synonymKeyword.value.trim() || undefined
    });
    if (!res.error && res.data) synonymList.value = res.data;
  } finally {
    synonymLoading.value = false;
  }
}

async function handleApproveSynonym(synonymId: CommonType.IdType) {
  const res = await fetchApproveProcSynonym(synonymId);
  if (!res.error) {
    window.$message?.success('候选同义词已审核并入活跃词林');
    await Promise.all([loadSynonyms(), loadData()]);
  }
}

async function handleSyncLineage(row: Api.Processing.ProcTask) {
  if (!row.taskId) return;
  syncingLineageTaskId.value = row.taskId;
  try {
    const res = await fetchSyncProcTaskLineage(row.taskId);
    if (!res.error && res.data) {
      if (res.data.synced) {
        const extra = res.data.backfilledInstances > 0 ? `，同步回补 ${res.data.backfilledInstances} 个历史批次` : '';
        window.$message?.success(`${res.data.message}${extra}`);
      } else {
        window.$message?.warning(res.data.message || '目标标准表尚未就绪，暂未生成血缘');
      }
      await loadData();
    }
  } finally {
    syncingLineageTaskId.value = null;
  }
}

function handleSearch() {
  pageNum.value = 1;
  loadData();
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    handleSearch();
  }, 300);
}

function handleResetFilters() {
  keyword.value = '';
  statusFilter.value = null;
  taskModeFilter.value = '';
  handleSearch();
}

onMounted(() => {
  loadData();
});

onActivated(() => {
  loadData();
});

onBeforeUnmount(() => {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
});
</script>

<template>
  <div class="proc-tasks-page flex flex-col gap-3.5 p-4">
    <!-- 顶部 4 卡克制指标条 -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div
        class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-neutral-800 dark:bg-neutral-950"
      >
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
          <span>处理任务总数</span>
          <icon-carbon-flow-data class="text-15px text-slate-400 dark:text-neutral-500" />
        </div>
        <div class="mt-2 flex items-baseline gap-2">
          <span class="text-2xl text-slate-900 font-semibold tracking-tight tabular-nums dark:text-neutral-100">
            {{ opsOverview.totalTasks ?? total ?? 0 }}
          </span>
          <span class="text-xs text-slate-400 dark:text-neutral-500">
            调度上线 {{ opsOverview.onlineScheduleTasks ?? 0 }} 个
          </span>
        </div>
      </div>

      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            class="flex flex-col justify-between rounded-xl border bg-white px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors dark:bg-neutral-950"
            :class="
              waitingApprovalCount > 0
                ? 'cursor-pointer border-amber-300/90 hover:border-amber-400 dark:border-amber-800/70'
                : 'cursor-default border-slate-200/90 dark:border-neutral-800'
            "
            @click="filterPendingApproval"
          >
            <div class="w-full flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
              <span>待标准审批</span>
              <icon-carbon-warning-alt
                class="text-15px"
                :class="waitingApprovalCount > 0 ? 'text-amber-500' : 'text-slate-400 dark:text-neutral-500'"
              />
            </div>
            <div class="mt-2 flex items-baseline gap-2">
              <span
                class="text-2xl font-semibold tracking-tight tabular-nums"
                :class="
                  waitingApprovalCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-900 dark:text-neutral-100'
                "
              >
                {{ waitingApprovalCount }}
              </span>
              <span class="truncate text-xs text-slate-400 dark:text-neutral-500">
                {{ waitingApprovalCount > 0 ? '点击筛选待审任务' : '无待办阻塞' }}
              </span>
            </div>
          </button>
        </template>
        新申请的数据元或限定词审批通过后，对应草稿任务将自动解锁发布与执行
      </NTooltip>

      <div
        class="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-neutral-800 dark:bg-neutral-950"
      >
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
          <span>今日执行 (成功 / 总计)</span>
          <icon-carbon-play class="text-15px text-slate-400 dark:text-neutral-500" />
        </div>
        <div class="mt-2 flex items-baseline justify-between gap-2">
          <div class="flex items-baseline gap-1 font-semibold tracking-tight tabular-nums">
            <span class="text-2xl text-slate-900 dark:text-neutral-100">
              {{ opsOverview.todaySuccessInstances ?? 0 }}
            </span>
            <span class="text-sm text-slate-300 font-normal dark:text-neutral-600">/</span>
            <span class="text-base text-slate-500 font-medium dark:text-neutral-400">
              {{ opsOverview.todayInstances ?? 0 }}
            </span>
          </div>
          <span
            class="text-xs tabular-nums"
            :class="
              circuitBrokenCount > 0
                ? 'text-amber-600 font-medium dark:text-amber-400'
                : 'text-slate-400 dark:text-neutral-500'
            "
          >
            熔断 {{ circuitBrokenCount }} 次
          </span>
        </div>
      </div>

      <button
        type="button"
        class="group flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors dark:border-neutral-800 dark:bg-neutral-950"
        :class="
          canPublish
            ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/50 dark:hover:border-neutral-700 dark:hover:bg-neutral-900/50'
            : 'cursor-default'
        "
        @click="canPublish && openSynonymDrawer('consensus')"
      >
        <div class="w-full flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
          <span>对标共识知识库</span>
          <icon-carbon-arrow-up-right
            v-if="canPublish"
            class="text-14px text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary group-hover:-translate-y-0.5"
          />
          <icon-carbon-data-vis4 v-else class="text-15px text-slate-400 dark:text-neutral-500" />
        </div>
        <div class="mt-2 flex items-baseline justify-between gap-2">
          <div class="flex items-baseline gap-1.5">
            <span class="text-2xl text-slate-900 font-semibold tracking-tight tabular-nums dark:text-neutral-100">
              {{ alignMetrics.globalKbCount ?? 0 }}
            </span>
            <span class="text-xs text-slate-400 dark:text-neutral-500">
              词林 {{ alignMetrics.activeSynonymCount ?? 0 }}
            </span>
          </div>
          <span
            v-if="candidateSynonymCount > 0"
            class="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700 font-medium tabular-nums dark:bg-amber-950/60 dark:text-amber-300"
          >
            待审 {{ candidateSynonymCount }}
          </span>
          <span v-else class="text-xs text-slate-400 tabular-nums dark:text-neutral-500">
            {{
              Number(alignMetrics.evaluatedFeedbackCount ?? 0) > 0
                ? `Top-1 ${Number(alignMetrics.top1AcceptRate ?? 0).toFixed(0)}%`
                : '待积累反馈'
            }}
          </span>
        </div>
      </button>
    </div>

    <!-- 任务清单主工作区 -->
    <section
      class="shrink-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-neutral-800 dark:bg-neutral-950"
    >
      <!-- 顶部标题与操作栏 -->
      <header
        class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-3 dark:border-neutral-800"
      >
        <div class="flex items-center gap-2.5">
          <h1 class="m-0 text-[15px] text-slate-900 font-semibold tracking-tight dark:text-neutral-100">
            数据处理任务
          </h1>
          <span
            class="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 font-mono tabular-nums dark:bg-neutral-800 dark:text-neutral-400"
          >
            {{ total }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <NButton v-if="canPublish" size="small" quaternary @click="openSynonymDrawer('consensus')">
            <template #icon>
              <icon-carbon-data-vis4 />
            </template>
            共识与词林
            <span v-if="candidateSynonymCount > 0" class="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
          </NButton>
          <div v-if="canPublish && canAdd" class="mx-0.5 h-4 w-px bg-slate-200 dark:bg-neutral-700" />
          <NButton v-if="canAdd" size="small" secondary @click="openFusionDesigner()">
            <template #icon>
              <icon-carbon-table-split />
            </template>
            新建多表融合
          </NButton>
          <NButton v-if="canAdd" size="small" type="primary" @click="openWizard()">
            <template #icon>
              <icon-carbon-add />
            </template>
            新建单表标化
          </NButton>
        </div>
      </header>

      <!-- 轻量筛选栏 -->
      <div
        class="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40"
      >
        <div class="flex flex-wrap items-center gap-2">
          <NRadioGroup v-model:value="taskModeFilter" size="small" @update:value="handleSearch">
            <NRadioButton value="">全部模式</NRadioButton>
            <NRadioButton value="SINGLE_STD">单表标化</NRadioButton>
            <NRadioButton value="FUSION_MATRIX">多表融合</NRadioButton>
          </NRadioGroup>

          <NSelect
            v-model:value="statusFilter"
            size="small"
            clearable
            placeholder="任务状态"
            :options="statusOptions"
            :style="{ width: '136px' }"
            @update:value="handleSearch"
          />

          <NInput
            v-model:value="keyword"
            size="small"
            clearable
            placeholder="搜索任务名、编码或表名"
            :style="{ width: '240px' }"
            @input="handleKeywordInput"
            @clear="handleSearch"
            @keyup.enter="handleSearch"
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-slate-400" />
            </template>
          </NInput>

          <NButton v-if="hasActiveFilter" size="small" quaternary @click="handleResetFilters">
            <template #icon>
              <icon-carbon-reset />
            </template>
            重置
          </NButton>
        </div>

        <NTooltip trigger="hover">
          <template #trigger>
            <NButton size="small" quaternary circle aria-label="刷新任务列表" :loading="loading" @click="loadData">
              <template #icon>
                <icon-carbon-renew />
              </template>
            </NButton>
          </template>
          刷新任务列表
        </NTooltip>
      </div>

      <!-- 主数据表 -->
      <NDataTable
        :loading="loading"
        :columns="columns"
        :data="taskList"
        :row-key="row => row.taskId"
        :bordered="false"
        :scroll-x="1080"
        size="small"
        class="proc-tasks-table"
      />

      <!-- 底部分页条 -->
      <div class="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 dark:border-neutral-800/80">
        <span class="text-xs text-slate-400 tabular-nums dark:text-neutral-500">共 {{ total }} 个任务</span>
        <NPagination
          v-model:page="pageNum"
          v-model:page-size="pageSize"
          size="small"
          :item-count="total"
          show-size-picker
          :page-sizes="[10, 15, 30, 50]"
          @update:page="loadData"
          @update:page-size="handleSearch"
        />
      </div>
    </section>

    <!-- 侧边抽屉 1：对标共识与语义词林 -->
    <NDrawer v-model:show="synonymDrawerShow" :width="900" placement="right">
      <NDrawerContent title="对标共识与行业语义词林" closable :native-scrollbar="false">
        <!-- 抽屉顶部 3 项精简统计条 -->
        <div class="mb-3.5 grid grid-cols-3 gap-2.5">
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">生效群体共识</div>
            <div class="mt-0.5 flex items-baseline gap-1.5">
              <span class="text-lg text-slate-900 font-semibold tabular-nums dark:text-neutral-100">
                {{ alignMetrics.globalKbCount ?? consensusList.length }}
              </span>
              <span class="text-[11px] text-slate-400">
                一致率 {{ Number(alignMetrics.consensusAdoptRate ?? 100).toFixed(0) }}%
              </span>
            </div>
          </div>

          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">活跃行业词林</div>
            <div class="mt-0.5 flex items-baseline gap-1.5">
              <span class="text-lg text-slate-900 font-semibold tabular-nums dark:text-neutral-100">
                {{ alignMetrics.activeSynonymCount ?? 0 }}
              </span>
              <span class="text-[11px] text-slate-400">
                Top-1 采纳 {{ Number(alignMetrics.top1AcceptRate ?? 0).toFixed(1) }}%
              </span>
            </div>
          </div>

          <button
            type="button"
            class="rounded-lg border px-3.5 py-2.5 text-left transition-colors"
            :class="
              candidateSynonymCount > 0
                ? 'cursor-pointer border-amber-300/90 bg-amber-50/60 hover:border-amber-400 dark:border-amber-800/60 dark:bg-amber-950/30'
                : 'cursor-default border-slate-200/80 bg-slate-50/70 dark:border-neutral-800 dark:bg-neutral-900/60'
            "
            @click="candidateSynonymCount > 0 && openSynonymDrawer('synonyms', true)"
          >
            <div class="text-[11px] text-slate-500 dark:text-neutral-400">待审候选同义词</div>
            <div class="mt-0.5 flex items-baseline gap-1.5">
              <span
                class="text-lg font-semibold tabular-nums"
                :class="
                  candidateSynonymCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-900 dark:text-neutral-100'
                "
              >
                {{ candidateSynonymCount }}
              </span>
              <span class="text-[11px] text-slate-400">
                {{ candidateSynonymCount > 0 ? '点击审核生效' : '暂无待审' }}
              </span>
            </div>
          </button>
        </div>

        <NTabs v-model:value="knowledgeDrawerTab" type="line" size="small" animated>
          <NTabPane name="consensus" :tab="`生效群体共识 (${consensusList.length})`">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div class="flex flex-wrap items-center gap-2">
                <NInput
                  v-model:value="consensusKeyword"
                  size="small"
                  clearable
                  placeholder="搜索字段名、注释、数据元或支撑表"
                  :style="{ width: '250px' }"
                  @clear="loadConsensus"
                  @keyup.enter="loadConsensus"
                >
                  <template #prefix>
                    <icon-carbon-search class="text-14px text-slate-400" />
                  </template>
                </NInput>
                <NSelect
                  v-model:value="consensusTypeFilter"
                  size="small"
                  clearable
                  placeholder="全部类型"
                  :style="{ width: '120px' }"
                  :options="[
                    { label: '全局共识', value: '0' },
                    { label: '业务特例', value: '1' }
                  ]"
                  @update:value="loadConsensus"
                />
                <NButton size="small" secondary @click="loadConsensus">查询</NButton>
              </div>

              <NPopconfirm @positive-click="handleRebuildConsensus">
                <template #trigger>
                  <NTooltip trigger="hover">
                    <template #trigger>
                      <NButton size="small" secondary :loading="consensusRebuilding">
                        <template #icon>
                          <icon-carbon-renew />
                        </template>
                        重建共识
                      </NButton>
                    </template>
                    以现存已发布任务为真相源全量校准，自动清理草稿与已删除任务的失效记录
                  </NTooltip>
                </template>
                将基于当前所有未删除的已发布数据处理任务全量校准共识库，是否继续？
              </NPopconfirm>
            </div>

            <NDataTable
              :loading="consensusLoading"
              :columns="consensusColumns"
              :data="consensusList"
              :row-key="row => row.kbId"
              :bordered="false"
              size="small"
              :max-height="560"
            />
          </NTabPane>

          <NTabPane name="synonyms" :tab="`行业语义词林 (${synonymList.length})`">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div class="flex flex-wrap items-center gap-2">
                <NInput
                  v-model:value="synonymKeyword"
                  size="small"
                  clearable
                  placeholder="搜索规范词、简称、缩写或词簇"
                  :style="{ width: '250px' }"
                  @clear="loadSynonyms"
                  @keyup.enter="loadSynonyms"
                >
                  <template #prefix>
                    <icon-carbon-search class="text-14px text-slate-400" />
                  </template>
                </NInput>
                <NSelect
                  v-model:value="synonymStatus"
                  size="small"
                  clearable
                  placeholder="全部状态"
                  :style="{ width: '124px' }"
                  :options="[
                    { label: '候选待审', value: 'CANDIDATE' },
                    { label: '已生效', value: 'ACTIVE' }
                  ]"
                  @update:value="loadSynonyms"
                />
                <NButton size="small" secondary @click="loadSynonyms">查询</NButton>
              </div>
              <span class="text-[11px] text-slate-400 dark:text-neutral-500">
                多人一致共识自动提炼候选词，审核后即时生效
              </span>
            </div>

            <NDataTable
              :loading="synonymLoading"
              :columns="synonymColumns"
              :data="synonymList"
              :row-key="row => row.synonymId"
              :bordered="false"
              size="small"
              :max-height="560"
            />
          </NTabPane>
        </NTabs>
      </NDrawerContent>
    </NDrawer>

    <!-- 侧边抽屉 2：发布版本快照 -->
    <NDrawer v-model:show="versionDrawerShow" :width="780" placement="right">
      <NDrawerContent :title="`发布版本快照 · ${versionTaskName}`" closable :native-scrollbar="false">
        <NSpin :show="versionLoading">
          <NEmpty v-if="!versionLoading && !versionList.length" description="当前任务尚未发布正式版本" class="py-12" />

          <div v-else-if="activeVersion" class="flex flex-col gap-3.5">
            <!-- 紧凑版本切换条 -->
            <div class="flex flex-wrap items-center gap-2">
              <button
                v-for="(v, idx) in versionList"
                :key="v.versionId"
                type="button"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors"
                :class="
                  String(v.versionId) === String(activeVersion.versionId)
                    ? 'border-primary/40 bg-primary/8 text-primary font-medium'
                    : 'border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-900'
                "
                @click="selectVersion(v)"
              >
                <span class="font-mono font-semibold">v{{ v.versionNo }}</span>
                <span
                  v-if="idx === 0"
                  class="rounded bg-emerald-50 px-1 text-[10px] text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  最新
                </span>
                <span class="text-[11px] font-mono opacity-65">{{ formatCompactTime(v.createTime) }}</span>
              </button>
            </div>

            <!-- 当前版本元数据摘要 -->
            <div
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60"
            >
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-neutral-300">
                <span>
                  版本
                  <strong class="ml-1 text-slate-900 font-mono dark:text-neutral-100">
                    v{{ activeVersion.versionNo }}
                  </strong>
                </span>
                <span>
                  发布人
                  <strong class="ml-1 text-slate-800 font-medium dark:text-neutral-200">
                    {{ activeVersion.publishedByName || '系统' }}
                  </strong>
                </span>
                <span class="text-slate-400 font-mono tabular-nums dark:text-neutral-500">
                  {{ activeVersion.createTime || '—' }}
                </span>
              </div>
              <span
                v-if="activeVersion.engineType"
                class="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-600 font-mono dark:bg-neutral-800 dark:text-neutral-400"
              >
                {{ activeVersion.engineType }}
              </span>
              <div
                v-if="activeVersion.publishRemark"
                class="w-full border-t border-slate-200/70 pt-2 text-slate-500 dark:border-neutral-800 dark:text-neutral-400"
              >
                说明：{{ activeVersion.publishRemark }}
              </div>
            </div>

            <!-- 暗色 SQL 快照面板 -->
            <div class="overflow-hidden rounded-lg border border-slate-700 bg-slate-900">
              <div
                class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-800 px-3.5 py-2"
              >
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    class="cursor-pointer rounded border-0 px-2 py-0.5 text-xs transition-colors"
                    :class="
                      activeSqlTab === 'main'
                        ? 'bg-slate-700 text-slate-100 font-medium'
                        : 'bg-transparent text-slate-400 hover:text-slate-200'
                    "
                    @click="activeSqlTab = 'main'"
                  >
                    主执行 SQL
                  </button>
                  <button
                    v-if="activeVersion.reconcileSql"
                    type="button"
                    class="cursor-pointer rounded border-0 px-2 py-0.5 text-xs transition-colors"
                    :class="
                      activeSqlTab === 'reconcile'
                        ? 'bg-slate-700 text-slate-100 font-medium'
                        : 'bg-transparent text-slate-400 hover:text-slate-200'
                    "
                    @click="activeSqlTab = 'reconcile'"
                  >
                    守恒对账 SQL
                  </button>
                  <button
                    v-if="activeVersion.quarantineSql"
                    type="button"
                    class="cursor-pointer rounded border-0 px-2 py-0.5 text-xs transition-colors"
                    :class="
                      activeSqlTab === 'quarantine'
                        ? 'bg-slate-700 text-slate-100 font-medium'
                        : 'bg-transparent text-slate-400 hover:text-slate-200'
                    "
                    @click="activeSqlTab = 'quarantine'"
                  >
                    脏数据隔离 SQL
                  </button>
                </div>

                <NButton size="tiny" quaternary class="!text-slate-200" @click="copyActiveSql">
                  <template #icon>
                    <icon-carbon-checkmark v-if="copiedSql" class="text-emerald-400" />
                    <icon-carbon-copy v-else />
                  </template>
                  {{ copiedSql ? '已复制' : '复制 SQL' }}
                </NButton>
              </div>
              <pre class="proc-sql-viewer">{{ activeVersionSqlContent }}</pre>
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 已发布任务代码字段翻译率专属抽屉 -->
    <ProcTaskTranscodeReportDrawer
      v-model:show="transcodeDrawerShow"
      :task-id="transcodeTaskId"
      :task-name="transcodeTaskName"
      @changed="loadData"
    />
  </div>
</template>

<style scoped>
.proc-tasks-table :deep(.n-data-table-th) {
  font-size: 12px;
  font-weight: 500;
  color: rgb(100 116 139);
  background-color: transparent;
}

.proc-tasks-table :deep(.n-data-table-td) {
  padding-top: 10px;
  padding-bottom: 10px;
}

.dark .proc-tasks-table :deep(.n-data-table-th) {
  color: rgb(163 163 163);
}

.proc-sql-viewer {
  margin: 0;
  max-height: 480px;
  overflow: auto;
  white-space: pre-wrap;
  padding: 16px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.65;
  color: rgb(110 231 183);
}
</style>
