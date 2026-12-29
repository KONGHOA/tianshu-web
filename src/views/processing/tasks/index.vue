<script setup lang="tsx">
import { computed, onActivated, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDropdown, NSwitch, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import IconCarbonActivity from '~icons/carbon/activity';
import IconCarbonChartBar from '~icons/carbon/chart-bar';
import IconCarbonEdit from '~icons/carbon/edit';
import IconCarbonFlowData from '~icons/carbon/flow-data';
import IconCarbonOverflowMenuHorizontal from '~icons/carbon/overflow-menu-horizontal';
import IconCarbonPlay from '~icons/carbon/play';
import IconCarbonTime from '~icons/carbon/time';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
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
import ProcSqlViewer from '../components/proc-sql-viewer.vue';
import ProcTaskTranscodeReportDrawer from '../components/task-transcode-report-drawer.vue';
import {
  createProcTableThemeOverrides,
  formatEngineType,
  formatRunStatus,
  formatScheduleSummary
} from '../utils/proc-copy';
import '../styles/processing-studio.css';

defineOptions({ name: 'ProcessingTasksPage' });

const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const canAdd = computed(() => hasAuth('processing:task:add'));
const canRemove = computed(() => hasAuth('processing:task:remove'));
const canPublish = computed(() => hasAuth('processing:task:publish'));
const canRun = computed(() => hasAuth('processing:task:run'));
const canOpsControl = computed(() => hasAuth('processing:ops:control'));

const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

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

// 已发布任务代码字段翻译率抽屉
const transcodeDrawerShow = ref(false);
const transcodeTaskId = ref<CommonType.IdType | null>(null);
const transcodeTaskName = ref('');

let searchTimer: number | null = null;

const statusOptions = [
  { label: '草稿编辑中', value: 'DRAFT' },
  { label: '待标准审批', value: 'DRAFT_WAITING_STD' },
  { label: '已发布', value: 'PUBLISHED' },
  { label: '调度上线', value: 'ONLINE' },
  { label: '调度下线', value: 'OFFLINE' }
];

const modeSegments = [
  { label: '全部模式', value: '' },
  { label: '单表标准化', value: 'SINGLE_STD' },
  { label: '多表融合', value: 'FUSION_MATRIX' }
] as const;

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
  if (activeSqlTab.value === 'reconcile') return v.reconcileSql || '-- 当前版本未生成数据对账脚本';
  if (activeSqlTab.value === 'quarantine') return v.quarantineSql || '-- 当前版本未生成问题库分流脚本';
  return v.mainSql || '-- 当前版本暂无主处理脚本';
});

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

function formatCompactTime(ts?: string) {
  if (!ts) return '';
  return ts.length >= 16 ? ts.slice(5, 16) : ts;
}

function renderTaskStatusBadge(status?: string) {
  const map: Record<string, { cls: string; dot: string; label: string }> = {
    ONLINE: { cls: 'proc-pill-ok', dot: 'bg-emerald-600 dark:bg-emerald-400', label: '调度上线' },
    PUBLISHED: { cls: 'proc-pill-accent', dot: 'bg-blue-600 dark:bg-blue-400', label: '已发布' },
    DRAFT_WAITING_STD: { cls: 'proc-pill-warn', dot: 'bg-amber-600 dark:bg-amber-400', label: '待审标准' },
    OFFLINE: { cls: 'proc-pill-neutral', dot: 'bg-slate-500 dark:bg-slate-400', label: '已下线' },
    DRAFT: { cls: 'proc-pill-neutral', dot: 'bg-slate-400 dark:bg-slate-500', label: '草稿' }
  };
  const cfg = map[status || 'DRAFT'] || map.DRAFT;
  return (
    <span class={`proc-pill !text-[11.5px] ${cfg.cls}`}>
      <span class={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function renderRunStatusInline(status?: string) {
  const map: Record<string, { dot: string; text: string; label: string }> = {
    SUCCESS: { dot: 'bg-emerald-600 dark:bg-emerald-400', text: 'text-emerald-700 dark:text-emerald-400', label: '成功' },
    FAILED: { dot: 'bg-rose-600 dark:bg-rose-400', text: 'text-rose-700 dark:text-rose-400', label: '失败' },
    RUNNING: { dot: 'bg-blue-600 dark:bg-blue-400', text: 'text-blue-700 dark:text-blue-400', label: '运行中' },
    CIRCUIT_BROKEN: { dot: 'bg-amber-600 dark:bg-amber-400', text: 'text-amber-700 dark:text-amber-400', label: '熔断' },
    PENDING: { dot: 'bg-slate-500 dark:bg-slate-400', text: 'proc-ink-2', label: '待执行' }
  };
  const cfg = map[status || ''] || { dot: 'bg-slate-500', text: 'proc-ink-2', label: formatRunStatus(status) };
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
    PASSED: { text: 'text-emerald-700 dark:text-emerald-400', label: '对账一致' },
    FAILED: { text: 'text-rose-700 dark:text-rose-400', label: '对账异常' },
    WRITTEN_OFF: { text: 'text-amber-700 dark:text-amber-400', label: '已销账' }
  };
  const cfg = map[status] || { text: 'proc-ink-2', label: status };
  return (
    <>
      <span class="proc-ink-3">·</span>
      <span class={`text-[11.5px] font-medium ${cfg.text}`}>{cfg.label}</span>
    </>
  );
}

function getRowOverflowOptions(row: Api.Processing.ProcTask): DropdownOption[] {
  const options: DropdownOption[] = [
    {
      label: `版本快照${row.currentVersion ? ` (v${row.currentVersion})` : ''}`,
      key: 'versions',
      icon: () => <IconCarbonTime class="text-14px" />
    }
  ];
  if (row.taskId) {
    options.push({
      label: '运行记录',
      key: 'opsInstances',
      icon: () => <IconCarbonActivity class="text-14px" />
    });
  }
  if (isPublishedTask(row) && (row.codeColCount ?? 0) > 0) {
    options.push({
      label: '标准代码转换率',
      key: 'transcodeReport',
      icon: () => <IconCarbonChartBar class="text-14px" />
    });
  }
  if (canOpsControl.value && row.targetTableName) {
    options.push({
      label: syncingLineageTaskId.value === row.taskId ? '正在同步血缘...' : '同步血缘与目录',
      key: 'syncLineage',
      disabled: syncingLineageTaskId.value === row.taskId,
      icon: () => <IconCarbonFlowData class="text-14px" />
    });
  }
  if (canRemove.value) {
    options.push({ type: 'divider', key: 'divider-delete' });
    options.push({
      label: () => <span class="text-rose-700 dark:text-rose-400">删除任务</span>,
      key: 'delete',
      icon: () => <IconCarbonTrashCan class="text-14px text-rose-700 dark:text-rose-400" />
    });
  }
  return options;
}

function handleOverflowSelect(key: string, row: Api.Processing.ProcTask) {
  if (key === 'versions') {
    openVersions(row);
    return;
  }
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
    minWidth: 180,
    render: row => {
      const isFusion = row.taskMode === 'FUSION_MATRIX';
      return (
        <div class="min-w-0 flex flex-col gap-0.5 py-0.5">
          <button
            type="button"
            title={row.taskName}
            class="min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[13px] font-semibold proc-ink-1 transition-colors hover:text-[var(--proc-accent)]"
            onClick={() => openTaskEditor(row)}
          >
            {row.taskName}
          </button>
          <div class="flex items-center gap-1.5 text-[11.5px] proc-ink-3">
            <span
              class={`shrink-0 rounded px-1.5 py-0 text-[11px] font-medium ${
                isFusion ? 'proc-pill-accent' : 'proc-pill-neutral'
              }`}
            >
              {isFusion ? '多表融合' : '单表标准化'}
            </span>
            <span class="truncate font-mono proc-tabular">{row.taskCode || '-'}</span>
          </div>
        </div>
      );
    }
  },
  {
    title: '源表 → 目标标准表',
    key: 'tables',
    minWidth: 210,
    render: row => {
      const srcPath = `${row.sourceDbName ? `${row.sourceDbName}.` : ''}${row.sourceTableName || '-'}`;
      const tgtPath = `${row.targetDbName ? `${row.targetDbName}.` : ''}${row.targetTableName || '待建模'}`;
      return (
        <div class="min-w-0 flex flex-col gap-1 py-0.5 text-xs">
          <div class="flex items-center gap-1.5">
            <span class="shrink-0 rounded bg-slate-100 px-1 text-[10.5px] font-medium proc-ink-2 dark:bg-white/10">
              源
            </span>
            <span class="truncate font-mono proc-ink-2" title={srcPath}>
              {srcPath}
            </span>
            {row.sourceDsDeleted && <span class="proc-pill proc-pill-err !px-1.5 !py-0 !text-[10.5px]">源已删</span>}
          </div>
          <div class="flex items-center gap-1.5">
            <span class="shrink-0 rounded bg-emerald-50 px-1 text-[10.5px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              标
            </span>
            <span
              class={`truncate font-mono ${row.targetTableName ? 'proc-ink-1' : 'proc-ink-3 italic'}`}
              title={tgtPath}
            >
              {tgtPath}
            </span>
            {row.targetDsDeleted && <span class="proc-pill proc-pill-err !px-1.5 !py-0 !text-[10.5px]">目标已删</span>}
            {row.targetTableName && (
              <NTooltip trigger="hover">
                {{
                  trigger: () => (
                    <span
                      class={`inline-flex shrink-0 cursor-help items-center gap-1 text-[11px] font-medium ${
                        row.targetTableId
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      <span
                        class={`h-1.5 w-1.5 rounded-full ${row.targetTableId ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600 dark:bg-amber-400'}`}
                      />
                      {row.targetTableId ? '血缘就绪' : '待注册'}
                    </span>
                  ),
                  default: () =>
                    row.targetTableId
                      ? `目标标准表已注册元数据目录 (ID: ${row.targetTableId})`
                      : '目标表尚未关联元数据目录，发布建表或在更多菜单点击「同步血缘与目录」可自动补全'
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
      <div class="flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
        {renderTaskStatusBadge(row.status)}
        <button
          type="button"
          title="查看历史版本快照"
          class="shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-1.5 py-0.5 text-[11px] font-mono leading-tight proc-ink-2 proc-tabular transition-colors hover:border-[var(--proc-accent-border)] hover:text-[var(--proc-accent)]"
          onClick={() => openVersions(row)}
        >
          v{row.currentVersion || 0}
        </button>
      </div>
    )
  },
  {
    title: '定时调度',
    key: 'scheduleStatus',
    width: 130,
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
          class="truncate text-xs proc-ink-2"
          title={row.triggerMode === 'CRON' ? row.cronExpr || '-' : '仅手动触发'}
        >
          {formatScheduleSummary(row)}
        </span>
      </div>
    )
  },
  {
    title: '最近运行 / 对账',
    key: 'lastRun',
    width: 138,
    render: row => {
      if (!row.lastRunStatus && !row.lastRunTime) {
        return <span class="text-xs proc-ink-3">未执行</span>;
      }
      return (
        <div class="flex flex-col gap-0.5 py-0.5">
          <div class="flex items-center gap-1">
            {renderRunStatusInline(row.lastRunStatus)}
            <button
              type="button"
              title="查看统一数据对账单"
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
          <span class="text-[11.5px] font-mono proc-ink-3 proc-tabular">{formatCompactTime(row.lastRunTime) || '—'}</span>
        </div>
      );
    }
  },
  {
    title: '代码转换率',
    key: 'codeTranslationRate',
    width: 108,
    render: row => {
      if (!isPublishedTask(row)) {
        return <span class="text-xs proc-ink-3">未发布</span>;
      }
      const codeCols = Number(row.codeColCount ?? 0);
      if (codeCols <= 0) {
        return <span class="text-xs proc-ink-3">无代码列</span>;
      }
      const rate = row.codeTranslationRate;
      const untrCols = Number(row.untranslatedCodeColCount ?? 0);
      if (rate === null || rate === undefined) {
        return (
          <button
            type="button"
            class="flex cursor-pointer flex-col items-start gap-0.5 border-0 bg-transparent p-0 text-left hover:underline"
            onClick={() => openTranscodeReport(row)}
          >
            <span class="text-xs font-medium text-[var(--proc-accent)]">待运行统计</span>
            <span class="text-[11px] proc-ink-3 proc-tabular">{codeCols} 个代码列</span>
          </button>
        );
      }
      const rateCls =
        rate < 85
          ? 'text-rose-700 dark:text-rose-400'
          : rate < 98
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-emerald-700 dark:text-emerald-400';
      const barCls = rate < 85 ? 'bg-rose-600' : rate < 98 ? 'bg-amber-600' : 'bg-emerald-600';
      return (
        <button
          type="button"
          title="查看本任务各代码字段转换率与未匹配原值"
          class="group flex w-full cursor-pointer flex-col gap-1 border-0 bg-transparent p-0 text-left"
          onClick={() => openTranscodeReport(row)}
        >
          <div class="flex items-baseline justify-between gap-1 proc-tabular">
            <span class={`font-mono text-xs font-semibold ${rateCls}`}>{Number(rate).toFixed(1)}%</span>
            <span class="text-[11px] proc-ink-3 group-hover:text-[var(--proc-accent)]">
              {untrCols > 0 ? `${untrCols}待补` : `${codeCols}列`}
            </span>
          </div>
          <div class="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
            <div class={`h-full rounded-full ${barCls}`} style={{ width: `${Math.min(100, Math.max(0, rate))}%` }} />
          </div>
        </button>
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 114,
    align: 'right',
    render: row => {
      const overflowOptions = getRowOverflowOptions(row);
      const runDisabled = !row.currentVersion || row.status === 'DRAFT_WAITING_STD';
      return (
        <div class="inline-flex items-center justify-end gap-0.5">
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <button
                  type="button"
                  class="proc-row-icon-btn is-accent"
                  aria-label={`进入 ${row.taskName} ${row.taskMode === 'FUSION_MATRIX' ? '融合设计器' : '标准化向导'}`}
                  onClick={() => openTaskEditor(row)}
                >
                  <IconCarbonEdit class="text-15px" />
                </button>
              ),
              default: () => (row.taskMode === 'FUSION_MATRIX' ? '打开融合建模工作台' : '打开标准化配置向导')
            }}
          </NTooltip>
          {canRun.value && (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <button
                    type="button"
                    class="proc-row-icon-btn"
                    aria-label={`立即运行 ${row.taskName}`}
                    disabled={runDisabled || runningTaskId.value === row.taskId}
                    onClick={() => handleRunNow(row)}
                  >
                    <IconCarbonPlay class="text-15px" />
                  </button>
                ),
                default: () =>
                  !row.currentVersion
                    ? '请先发布正式版本后再执行'
                    : row.status === 'DRAFT_WAITING_STD'
                      ? '存在待审批的新数据元或限定词，审批通过后自动解锁'
                      : '立即运行并自动完成数据对账'
              }}
            </NTooltip>
          )}
          <NDropdown
            trigger="click"
            placement="bottom-end"
            options={overflowOptions}
            onSelect={key => handleOverflowSelect(String(key), row)}
          >
            <button type="button" class="proc-row-icon-btn" aria-label={`更多操作：${row.taskName}`}>
              <IconCarbonOverflowMenuHorizontal class="text-15px" />
            </button>
          </NDropdown>
        </div>
      );
    }
  }
]);

const consensusColumns = computed<DataTableColumns<Api.Processing.AlignConsensusItem>>(() => [
  {
    title: '来源字段名',
    key: 'sourceColNorm',
    width: 158,
    render: row => (
      <div class="min-w-0 leading-snug">
        <div class="truncate text-xs font-medium font-mono proc-ink-1">{row.sourceColNorm}</div>
        {row.sourceCommentNorm && (
          <div class="truncate text-[11.5px] proc-ink-3" title={row.sourceCommentNorm}>
            {row.sourceCommentNorm}
          </div>
        )}
      </div>
    )
  },
  {
    title: '目标标准数据项',
    key: 'targetDeName',
    minWidth: 210,
    render: row => (
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs font-medium proc-ink-1">{row.targetDeName}</span>
        {row.targetDeCode && <span class="text-[11.5px] font-mono proc-ink-3">{row.targetDeCode}</span>}
        {(row.targetDqNamesJson || []).map(dq => (
          <span key={dq} class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[11px]">
            {dq}
          </span>
        ))}
      </div>
    )
  },
  {
    title: '适用范围',
    key: 'isContextException',
    width: 96,
    render: row => {
      const isExc = row.isContextException === '1';
      return (
        <span class={`proc-pill !text-[11px] ${isExc ? 'proc-pill-warn' : 'proc-pill-ok'}`}>
          <span class={`h-1.5 w-1.5 rounded-full ${isExc ? 'bg-amber-600 dark:bg-amber-400' : 'bg-emerald-600 dark:bg-emerald-400'}`} />
          {isExc ? '单表特例' : '通用经验'}
        </span>
      );
    }
  },
  {
    title: '历史确认',
    key: 'confirmCount',
    width: 112,
    render: row => (
      <span class="text-xs proc-ink-2 proc-tabular">
        {row.confirmCount} 任务 · {row.distinctUserCount} 人
      </span>
    )
  },
  {
    title: '涉及来源表',
    key: 'confirmedTableNamesJson',
    minWidth: 150,
    ellipsis: { tooltip: true },
    render: row => {
      const tables = row.confirmedTableNamesJson?.length
        ? row.confirmedTableNamesJson.join('、')
        : row.lastConfirmTableName || '—';
      return <span class="text-xs font-mono proc-ink-2">{tables}</span>;
    }
  },
  {
    title: '可信度',
    key: 'trustScore',
    width: 76,
    align: 'right',
    render: row => {
      const pct = Math.round(Number(row.trustScore || 0) * 100);
      const tone =
        pct >= 85
          ? 'text-emerald-700 dark:text-emerald-400'
          : pct >= 60
            ? 'proc-ink-1'
            : 'text-amber-700 dark:text-amber-400';
      return <span class={`text-xs font-mono font-semibold proc-tabular ${tone}`}>{pct}%</span>;
    }
  }
]);

const synonymColumns = computed<DataTableColumns<Record<string, any>>>(() => [
  {
    title: '标准概念分组',
    key: 'clusterName',
    minWidth: 180,
    render: row => (
      <div class="min-w-0 leading-snug">
        <div class="truncate text-xs font-medium proc-ink-1">{row.clusterName || '-'}</div>
        <div class="truncate text-[11.5px] font-mono proc-ink-3">{row.clusterCode || '-'}</div>
      </div>
    )
  },
  {
    title: '同义名称 / 缩写',
    key: 'termRaw',
    minWidth: 160,
    render: row => <span class="text-xs font-medium font-mono proc-ink-1">{row.termRaw}</span>
  },
  {
    title: '词类',
    key: 'termRole',
    width: 96,
    render: row => (
      <span class="proc-pill proc-pill-neutral !text-[11px]">
        {row.termRole === 'MODIFIER' ? '限定词' : row.termRole === 'ABBR' ? '拼音缩写' : '核心词'}
      </span>
    )
  },
  {
    title: '匹配权重',
    key: 'weight',
    width: 72,
    align: 'right',
    render: row => <span class="text-xs font-mono proc-ink-2 proc-tabular">{row.weight}</span>
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: row => {
      const isActive = row.status === 'ACTIVE';
      return (
        <span class={`proc-pill !text-[11px] ${isActive ? 'proc-pill-ok' : 'proc-pill-warn'}`}>
          <span class={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600 dark:bg-amber-400'}`} />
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
        <span class="text-xs proc-ink-3">已启用</span>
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
      window.$message?.success(`批次 ${res.data.batchNo} ${formatRunStatus(res.data.status)}`);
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

function openCircuitBrokenOps() {
  router.push({
    path: '/ops/instances',
    query: { domain: 'PROCESSING', status: 'CIRCUIT_BROKEN', timePreset: 'LAST_7D' }
  });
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
        `共识库校准完成：已基于 ${res.data.activePublishedTaskCount} 个生效任务更新 ${res.data.upsertedCount} 条共识，清理失效记录 ${res.data.removedCount} 条`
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
    window.$message?.success('候选同义词已审核加入业务同义词库');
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

function handleModeChange(mode: string) {
  taskModeFilter.value = mode;
  handleSearch();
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
});
</script>

<template>
  <div
    class="proc-studio-scope flex h-full min-h-0 flex-col overflow-hidden bg-[var(--proc-bg-canvas)]"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 52px 一体化现代工作台顶栏（与标准化向导保持一致的 Apple Studio 视觉语言） -->
    <header
      class="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-4 xl:px-6"
    >
      <div class="min-w-0 flex items-center gap-3">
        <div class="flex shrink-0 items-center gap-2">
          <h1 class="m-0 whitespace-nowrap text-[15px] font-semibold tracking-tight proc-ink-1">数据处理任务</h1>
          <span class="proc-pill proc-pill-neutral !rounded-full !px-2 !py-0 font-mono text-[11px] proc-tabular">
            {{ opsOverview.totalTasks ?? total ?? 0 }}
          </span>
        </div>

        <span class="hidden h-4 w-px bg-[var(--proc-border-strong)] md:inline-block" />

        <div class="hidden items-center gap-3 text-xs proc-ink-2 proc-tabular md:flex">
          <span>
            调度上线
            <strong class="ml-0.5 font-semibold proc-ink-1">{{ opsOverview.onlineScheduleTasks ?? 0 }}</strong>
          </span>
          <span class="proc-ink-3">·</span>
          <span>
            今日成功
            <strong class="ml-0.5 font-semibold proc-ink-1">{{ opsOverview.todaySuccessInstances ?? 0 }}</strong>
            <span class="proc-ink-3">/ {{ opsOverview.todayInstances ?? 0 }}</span>
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <button v-if="canPublish" type="button" class="proc-ghost-btn" @click="openSynonymDrawer('consensus')">
          <icon-carbon-data-vis4 class="text-14px" />
          <span>对标知识库</span>
          <span class="font-mono text-[11px] proc-ink-3 proc-tabular">{{ alignMetrics.globalKbCount ?? 0 }}</span>
          <span v-if="candidateSynonymCount > 0" class="h-1.5 w-1.5 rounded-full bg-amber-500" />
        </button>

        <span v-if="canPublish && canAdd" class="mx-0.5 h-4 w-px bg-[var(--proc-border-strong)]" />

        <button v-if="canAdd" type="button" class="proc-ghost-btn" @click="openFusionDesigner()">
          <icon-carbon-table-split class="text-14px" />
          <span>新建多表融合</span>
        </button>

        <button v-if="canAdd" type="button" class="proc-primary-btn !h-8 !rounded-full !px-4" @click="openWizard()">
          <icon-carbon-add class="text-15px" />
          <span>新建单表标准化</span>
        </button>
      </div>
    </header>

    <!-- 中性画布容器：顶部轻盈下划线筛选条 + 浮空圆角任务表纸面 -->
    <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-3.5 xl:px-6 xl:py-4">
      <!-- 浮于画布之上的单行轻盈筛选与状态关注条（去除厚重灰框与横条叠罗汉） -->
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-0.5">
        <div class="flex items-center gap-5" role="tablist" aria-label="任务模式筛选">
          <button
            v-for="seg in modeSegments"
            :key="seg.value"
            type="button"
            role="tab"
            :aria-selected="taskModeFilter === seg.value"
            class="proc-queue-tab"
            :class="{ 'is-active': taskModeFilter === seg.value }"
            @click="handleModeChange(seg.value)"
          >
            <span>{{ seg.label }}</span>
            <span v-if="seg.value === ''" class="font-mono text-[11px] proc-ink-3 proc-tabular">
              {{ opsOverview.totalTasks ?? total ?? 0 }}
            </span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <NSelect
            v-model:value="statusFilter"
            size="small"
            clearable
            placeholder="全部状态"
            :options="statusOptions"
            :style="{ width: '128px' }"
            @update:value="handleSearch"
          />

          <div class="proc-canvas-search w-[220px]">
            <icon-carbon-search class="shrink-0 text-13px proc-ink-3" />
            <input
              v-model="keyword"
              type="text"
              class="min-w-0 flex-1 border-0 bg-transparent text-xs outline-none proc-ink-1 placeholder:text-[var(--proc-ink-3)]"
              placeholder="搜索任务名、编码或表名..."
              @input="handleKeywordInput"
              @keyup.enter="handleSearch"
            />
            <button
              v-if="keyword"
              type="button"
              class="inline-flex h-4 w-4 cursor-pointer items-center justify-center border-0 bg-transparent proc-ink-3 hover:proc-ink-1"
              aria-label="清空搜索"
              @click="
                keyword = '';
                handleSearch();
              "
            >
              <icon-carbon-close class="text-11px" />
            </button>
          </div>

          <button
            v-if="hasActiveFilter"
            type="button"
            class="proc-ghost-btn !h-[30px] !px-2.5 !text-xs"
            @click="handleResetFilters"
          >
            <icon-carbon-reset class="text-13px" />
            <span>重置</span>
          </button>

          <button
            v-if="waitingApprovalCount > 0"
            type="button"
            class="proc-seal is-warn"
            @click="filterPendingApproval"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
            <span>待标准审批 {{ waitingApprovalCount }}</span>
          </button>

          <button v-if="circuitBrokenCount > 0" type="button" class="proc-seal is-err" @click="openCircuitBrokenOps">
            <span class="h-1.5 w-1.5 rounded-full bg-rose-600 dark:bg-rose-400" />
            <span>异常熔断 {{ circuitBrokenCount }} 次</span>
          </button>

          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="proc-ghost-btn is-icon !h-[30px] !w-[30px]"
                aria-label="刷新任务列表"
                :disabled="loading"
                @click="loadData"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新任务列表
          </NTooltip>
        </div>
      </div>

      <!-- 浮空圆角主任务纸面（含表头吸顶与受控分页底栏） -->
      <section class="proc-elevated-sheet flex min-h-0 flex-1 flex-col overflow-hidden">
        <div class="min-h-0 flex flex-1 flex-col overflow-hidden">
          <NDataTable
            :loading="loading"
            :columns="columns"
            :data="taskList"
            :row-key="row => row.taskId"
            :bordered="false"
            :flex-height="true"
            :scroll-x="1018"
            :theme-overrides="tableThemeOverrides"
            size="small"
            class="min-h-0 flex-1"
          />
        </div>

        <footer
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-5 py-2.5"
        >
          <span class="text-xs proc-ink-3 proc-tabular">共 {{ total }} 个任务</span>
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
        </footer>
      </section>
    </div>

    <!-- 侧边抽屉 1：对标知识库与同义词管理 -->
    <NDrawer v-model:show="synonymDrawerShow" width="min(900px, 94vw)" placement="right">
      <NDrawerContent title="对标知识库与业务同义词" closable :native-scrollbar="false">
        <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
          <div class="grid grid-cols-3 gap-2.5">
            <div class="proc-recessed px-3.5 py-2.5">
              <div class="text-xs proc-ink-2">历史对标经验</div>
              <div class="mt-0.5 flex items-baseline gap-2">
                <span class="text-lg font-semibold proc-ink-1 proc-tabular">
                  {{ alignMetrics.globalKbCount ?? consensusList.length }}
                </span>
                <span class="text-xs proc-ink-3 proc-tabular">
                  一致率 {{ Number(alignMetrics.consensusAdoptRate ?? 100).toFixed(0) }}%
                </span>
              </div>
            </div>

            <div class="proc-recessed px-3.5 py-2.5">
              <div class="text-xs proc-ink-2">业务同义词库</div>
              <div class="mt-0.5 flex items-baseline gap-2">
                <span class="text-lg font-semibold proc-ink-1 proc-tabular">
                  {{ alignMetrics.activeSynonymCount ?? 0 }}
                </span>
                <span class="text-xs proc-ink-3 proc-tabular">
                  首选采纳率 {{ Number(alignMetrics.top1AcceptRate ?? 0).toFixed(1) }}%
                </span>
              </div>
            </div>

            <button
              type="button"
              class="proc-recessed px-3.5 py-2.5 text-left transition-colors"
              :class="
                candidateSynonymCount > 0
                  ? 'cursor-pointer !border-[var(--proc-warn-border)] !bg-[var(--proc-warn-soft)]'
                  : 'cursor-default'
              "
              @click="candidateSynonymCount > 0 && openSynonymDrawer('synonyms', true)"
            >
              <div class="text-xs proc-ink-2">待审候选同义词</div>
              <div class="mt-0.5 flex items-baseline gap-2">
                <span
                  class="text-lg font-semibold proc-tabular"
                  :class="candidateSynonymCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'proc-ink-1'"
                >
                  {{ candidateSynonymCount }}
                </span>
                <span class="text-xs proc-ink-3">
                  {{ candidateSynonymCount > 0 ? '点击审核生效' : '暂无待审' }}
                </span>
              </div>
            </button>
          </div>

          <NTabs v-model:value="knowledgeDrawerTab" type="line" size="small" animated>
            <NTabPane name="consensus" :tab="`历史对标经验 (${consensusList.length})`">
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
                      <icon-carbon-search class="text-14px proc-ink-3" />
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
                  <button type="button" class="proc-tool-btn !h-7" @click="loadConsensus">查询</button>
                </div>

                <NPopconfirm @positive-click="handleRebuildConsensus">
                  <template #trigger>
                    <NTooltip trigger="hover">
                      <template #trigger>
                        <button type="button" class="proc-tool-btn !h-7" :disabled="consensusRebuilding">
                          <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': consensusRebuilding }" />
                          <span>重建共识</span>
                        </button>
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
                :theme-overrides="tableThemeOverrides"
                size="small"
                :max-height="540"
              />
            </NTabPane>

            <NTabPane name="synonyms" :tab="`业务同义词库 (${synonymList.length})`">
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
                      <icon-carbon-search class="text-14px proc-ink-3" />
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
                  <button type="button" class="proc-tool-btn !h-7" @click="loadSynonyms">查询</button>
                </div>
                <span class="text-xs proc-ink-3">多人一致共识自动提炼候选词，审核后即时生效</span>
              </div>

              <NDataTable
                :loading="synonymLoading"
                :columns="synonymColumns"
                :data="synonymList"
                :row-key="row => row.synonymId"
                :bordered="false"
                :theme-overrides="tableThemeOverrides"
                size="small"
                :max-height="540"
              />
            </NTabPane>
          </NTabs>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 侧边抽屉 2：发布版本快照（双主题 CodeMirror 预览） -->
    <NDrawer v-model:show="versionDrawerShow" width="min(820px, 94vw)" placement="right">
      <NDrawerContent :title="`发布版本快照 · ${versionTaskName}`" closable :native-scrollbar="false">
        <div class="proc-studio-scope" :class="{ 'is-dark': themeStore.darkMode }">
          <NSpin :show="versionLoading">
            <NEmpty
              v-if="!versionLoading && !versionList.length"
              description="当前任务尚未发布正式版本"
              class="py-12"
            />

            <div v-else-if="activeVersion" class="flex flex-col gap-3.5">
              <!-- 版本切换条 -->
              <div class="flex flex-wrap items-center gap-2">
                <button
                  v-for="(v, idx) in versionList"
                  :key="v.versionId"
                  type="button"
                  class="proc-tool-btn !h-8 !px-2.5 !text-xs"
                  :class="{ 'is-active': String(v.versionId) === String(activeVersion.versionId) }"
                  @click="selectVersion(v)"
                >
                  <span class="font-mono font-semibold">v{{ v.versionNo }}</span>
                  <span v-if="idx === 0" class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px]">最新</span>
                  <span class="font-mono text-[11px] proc-ink-3 proc-tabular">
                    {{ formatCompactTime(v.createTime) }}
                  </span>
                </button>
              </div>

              <!-- 当前版本元数据摘要 -->
              <div class="proc-recessed flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 proc-ink-2">
                  <span>
                    版本
                    <strong class="ml-1 font-mono proc-ink-1">v{{ activeVersion.versionNo }}</strong>
                  </span>
                  <span>
                    发布人
                    <strong class="ml-1 font-medium proc-ink-1">{{ activeVersion.publishedByName || '系统' }}</strong>
                  </span>
                  <span class="font-mono proc-ink-3 proc-tabular">{{ activeVersion.createTime || '—' }}</span>
                </div>
                <span v-if="activeVersion.engineType" class="proc-pill proc-pill-neutral !text-[11px]">
                  {{ formatEngineType(activeVersion.engineType) }}
                </span>
                <div
                  v-if="activeVersion.publishRemark"
                  class="w-full border-t border-[var(--proc-border)] pt-2 proc-ink-2"
                >
                  发布说明：{{ activeVersion.publishRemark }}
                </div>
              </div>

              <!-- 双主题自适应 SQL 快照面板 -->
              <ProcSqlViewer :model-value="activeVersionSqlContent" min-height="360px" max-height="560px">
                <template #header-left>
                  <div class="proc-segmented !h-6.5">
                    <button
                      type="button"
                      class="proc-seg-btn !h-5.5 !px-2 !text-[11.5px]"
                      :class="{ 'is-selected': activeSqlTab === 'main' }"
                      @click="activeSqlTab = 'main'"
                    >
                      主处理脚本
                    </button>
                    <button
                      v-if="activeVersion.reconcileSql"
                      type="button"
                      class="proc-seg-btn !h-5.5 !px-2 !text-[11.5px]"
                      :class="{ 'is-selected': activeSqlTab === 'reconcile' }"
                      @click="activeSqlTab = 'reconcile'"
                    >
                      数据对账脚本
                    </button>
                    <button
                      v-if="activeVersion.quarantineSql"
                      type="button"
                      class="proc-seg-btn !h-5.5 !px-2 !text-[11.5px]"
                      :class="{ 'is-selected': activeSqlTab === 'quarantine' }"
                      @click="activeSqlTab = 'quarantine'"
                    >
                      问题库分流脚本
                    </button>
                  </div>
                </template>
              </ProcSqlViewer>
            </div>
          </NSpin>
        </div>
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
