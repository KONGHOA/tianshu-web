import { request } from '@/service/request';

// ==================== 1. 数据处理任务与五步向导 ====================

export function fetchGetProcTasks(params?: {
  keyword?: string;
  status?: string | null;
  processMode?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Processing.ProcTaskList>({
    url: '/processing/task/page',
    method: 'get',
    params
  });
}

export function fetchGetProcSourceTables(params?: {
  scope?: 'INGESTED' | 'ALL';
  dsId?: CommonType.IdType | null;
  keyword?: string;
}) {
  return request<Api.Processing.SelectableSourceTable[]>({
    url: '/processing/task/source-tables',
    method: 'get',
    params
  });
}

export function fetchListProcDorisDatabases(dsId: CommonType.IdType) {
  return request<string[]>({
    url: '/processing/task/doris-databases',
    method: 'get',
    params: { dsId }
  });
}

export function fetchGetProcTaskDetail(taskId: CommonType.IdType) {
  return request<Api.Processing.ProcTaskDetail>({
    url: `/processing/task/${taskId}`,
    method: 'get'
  });
}

export function fetchSaveProcTaskDraft(data: {
  task: Api.Processing.ProcTask;
  columns?: Api.Processing.ProcTaskColumn[];
  targetDdl?: Api.Processing.ProcTaskTargetDdl | null;
  syncMetaTableGovernance?: boolean;
}) {
  return request<Api.Processing.ProcTaskDetail>({
    url: '/processing/task/draft',
    method: 'post',
    data
  });
}

export function fetchCompileProcTargetDdl(taskId: CommonType.IdType, ddlCfg?: Api.Processing.ProcTaskTargetDdl) {
  return request<Api.Processing.DorisDdlCompileResult>({
    url: `/processing/task/${taskId}/compile-ddl`,
    method: 'post',
    data: ddlCfg
  });
}

export function fetchExecuteProcTargetDdl(
  taskId: CommonType.IdType,
  ddlCfg: Api.Processing.ProcTaskTargetDdl,
  saveAsLogicalModel = true
) {
  return request<Api.Processing.ProcTaskTargetDdl>({
    url: `/processing/task/${taskId}/execute-ddl`,
    method: 'post',
    params: { saveAsLogicalModel },
    data: ddlCfg
  });
}

export function fetchCompileProcSql(taskId: CommonType.IdType) {
  return request<Api.Processing.CompiledSqlResult>({
    url: `/processing/task/${taskId}/compile-sql`,
    method: 'post'
  });
}

export function fetchDryRunProcTask(taskId: CommonType.IdType) {
  return request<Api.Processing.DryRunResult>({
    url: `/processing/task/${taskId}/dry-run`,
    method: 'post'
  });
}

export function fetchPreviewProcCron(cronExpr: string, count = 5) {
  return request<string[]>({
    url: '/processing/task/cron/preview',
    method: 'get',
    params: { cronExpr, count }
  });
}

export function fetchPublishProcTask(taskId: CommonType.IdType, publishRemark?: string, enableSchedule = false) {
  return request<Api.Processing.ProcTaskVersion>({
    url: `/processing/task/${taskId}/publish`,
    method: 'post',
    params: { publishRemark, enableSchedule }
  });
}

export function fetchRunProcTaskNow(
  taskId: CommonType.IdType,
  params?: { watermarkStart?: string; watermarkEnd?: string; partitionSpec?: string }
) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/task/${taskId}/run`,
    method: 'post',
    params
  });
}

export function fetchToggleProcSchedule(taskId: CommonType.IdType, online: boolean) {
  return request<Api.Processing.ProcTask>({
    url: `/processing/task/${taskId}/schedule/${online}`,
    method: 'put'
  });
}

export function fetchDeleteProcTask(taskId: CommonType.IdType) {
  return request<void>({
    url: `/processing/task/${taskId}`,
    method: 'delete'
  });
}

// ==================== 2. 智能语义对标、群体共识冲突预警与自学习 ====================

export function fetchRecommendProcAlign(tableId: CommonType.IdType, businessDomain?: string) {
  return request<Api.Processing.AlignRecommendItem[]>({
    url: `/processing/align/recommend/${tableId}`,
    method: 'post',
    params: { businessDomain }
  });
}

export function fetchCheckProcAlignConflict(data: Record<string, any>) {
  return request<Api.Processing.ConflictCheckResult>({
    url: '/processing/align/conflict/check',
    method: 'post',
    data
  });
}

export function fetchSubmitProcAlignFeedback(data: Record<string, any>) {
  return request<void>({
    url: '/processing/align/feedback',
    method: 'post',
    data
  });
}

export function fetchSubmitProcAlignFeedbackBatch(data: Array<Record<string, any>>) {
  return request<number>({
    url: '/processing/align/feedback/batch',
    method: 'post',
    data
  });
}

export function fetchListApprovedDataElements(keyword?: string) {
  return request<Api.GovernanceStandard.StdDataElement[]>({
    url: '/processing/align/approved-elements',
    method: 'get',
    params: { keyword }
  });
}

export function fetchListApprovedQualifiers(keyword?: string) {
  return request<Api.GovernanceStandard.StdQualifier[]>({
    url: '/processing/align/approved-qualifiers',
    method: 'get',
    params: { keyword }
  });
}

export function fetchGetProcAlignMetrics() {
  return request<Record<string, any>>({
    url: '/processing/align/metrics',
    method: 'get'
  });
}

export function fetchListProcSynonyms(params?: { status?: string; keyword?: string }) {
  return request<Array<Record<string, any>>>({
    url: '/processing/align/synonyms',
    method: 'get',
    params
  });
}

export function fetchApproveProcSynonym(synonymId: CommonType.IdType) {
  return request<void>({
    url: `/processing/align/synonyms/${synonymId}/approve`,
    method: 'put'
  });
}

export function fetchListProcConsensus(params?: { keyword?: string; isContextException?: string }) {
  return request<Api.Processing.AlignConsensusItem[]>({
    url: '/processing/align/consensus',
    method: 'get',
    params
  });
}

export function fetchRebuildProcConsensus() {
  return request<Api.Processing.ConsensusRebuildResult>({
    url: '/processing/align/consensus/rebuild',
    method: 'post'
  });
}

// ==================== 3. 数据处理对账（复用统一标化守恒内核） ====================

export function fetchGetProcReconcileSummary() {
  return request<Record<string, any>>({
    url: '/processing/reconcile/summary',
    method: 'get'
  });
}

export function fetchGetProcReconcileBills(params?: {
  taskId?: CommonType.IdType | null;
  billStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Record<string, any>>>({
    url: '/processing/reconcile/bills',
    method: 'get',
    params
  });
}

export function fetchRunProcReconcileForInstance(instanceId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: `/processing/reconcile/run/${instanceId}`,
    method: 'post'
  });
}

export function fetchWriteOffProcReconcileBill(billId: CommonType.IdType, opinion?: string) {
  return request<Record<string, any>>({
    url: `/processing/reconcile/bill/${billId}/write-off`,
    method: 'post',
    params: { opinion }
  });
}

export function fetchListProcReconcileRules(taskId?: CommonType.IdType | null) {
  return request<Array<Record<string, any>>>({
    url: '/processing/reconcile/rules',
    method: 'get',
    params: { taskId }
  });
}

export function fetchSaveProcReconcileRule(data: Record<string, any>) {
  return request<Record<string, any>>({
    url: '/processing/reconcile/rules',
    method: 'post',
    data
  });
}

// ==================== 4. 数据处理任务运维 ====================

export function fetchGetProcOpsOverview() {
  return request<Record<string, any>>({
    url: '/processing/ops/overview',
    method: 'get'
  });
}

export function fetchGetProcInstances(params?: {
  taskId?: CommonType.IdType | null;
  status?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Processing.ProcTaskInstanceList>({
    url: '/processing/ops/instances',
    method: 'get',
    params
  });
}

export function fetchGetProcInstanceDetail(instanceId: CommonType.IdType) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/ops/instance/${instanceId}`,
    method: 'get'
  });
}

export function fetchBackfillProcTask(
  taskId: CommonType.IdType,
  params?: { watermarkStart?: string; watermarkEnd?: string; partitionSpec?: string }
) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/ops/task/${taskId}/backfill`,
    method: 'post',
    params
  });
}

export function fetchResetProcWatermark(taskId: CommonType.IdType, newWatermark: string) {
  return request<void>({
    url: `/processing/ops/task/${taskId}/watermark`,
    method: 'put',
    params: { newWatermark }
  });
}

export function fetchSyncProcTaskLineage(taskId: CommonType.IdType, instanceId?: CommonType.IdType) {
  return request<Api.Processing.LineageSyncResponse>({
    url: `/processing/ops/task/${taskId}/sync-lineage`,
    method: 'post',
    params: instanceId != null ? { instanceId } : undefined
  });
}
