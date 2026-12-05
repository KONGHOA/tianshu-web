import { request } from '@/service/request';

// ==================== 全景与 233 运维态势 ====================

export function fetchIntOverview(range: Api.Integration.OverviewRange = 'today') {
  return request<Api.Integration.OverviewDashboard>({
    url: '/integration/overview',
    method: 'get',
    params: { range }
  });
}

export function fetchExportIntAppendixA(format: 'xlsx' | 'csv' = 'xlsx') {
  return request<Blob, 'blob'>({
    url: '/integration/overview/export',
    method: 'get',
    params: { format },
    responseType: 'blob'
  });
}

// ==================== 引擎集群管理（SeaTunnel Zeta / DolphinScheduler 3.4.3） ====================

export function fetchIntClusterList(engineType?: string) {
  return request<Api.Integration.EngineCluster[]>({
    url: '/integration/cluster/list',
    method: 'get',
    params: engineType ? { engineType } : undefined
  });
}

export function fetchSaveIntCluster(data: Record<string, any>) {
  return request<Api.Integration.EngineCluster>({
    url: '/integration/cluster',
    method: 'post',
    data
  });
}

export function fetchDeleteIntCluster(clusterId: CommonType.IdType) {
  return request<void>({
    url: `/integration/cluster/${clusterId}`,
    method: 'delete'
  });
}

export function fetchTestIntCluster(clusterId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: `/integration/cluster/${clusterId}/test`,
    method: 'post'
  });
}

export function fetchIntZetaRuntime(clusterId?: CommonType.IdType | null) {
  return request<Record<string, any>>({
    url: '/integration/cluster/zeta/runtime',
    method: 'get',
    params: clusterId ? { clusterId } : undefined
  });
}

export function fetchIntZetaOptionRules(params: {
  clusterId?: CommonType.IdType | null;
  pluginType?: string;
  pluginName?: string;
}) {
  return request<{
    source: string;
    pluginType: string;
    pluginName: string;
    options?: Array<{ key: string; type: string; required: boolean; defaultValue: any; description: string }>;
    plugins?: Record<string, any>;
  }>({
    url: '/integration/cluster/zeta/option-rules',
    method: 'get',
    params: {
      clusterId: params.clusterId || undefined,
      pluginType: params.pluginType || 'source',
      pluginName: params.pluginName || undefined
    }
  });
}

export function fetchIntDsResources(clusterId?: CommonType.IdType | null) {
  return request<Record<string, any>>({
    url: '/integration/cluster/ds/resources',
    method: 'get',
    params: clusterId ? { clusterId } : undefined
  });
}

// ==================== 虚拟表 Schema（Kafka / FTP / SFTP / HTTP / S3） ====================

export function fetchIntVirtualTablePage(params?: {
  keyword?: string;
  connectorType?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Integration.VirtualTablePage>({
    url: '/integration/virtual-table/page',
    method: 'get',
    params
  });
}

export function fetchIntVirtualTableList(connectorType?: string) {
  return request<Api.Integration.VirtualTable[]>({
    url: '/integration/virtual-table/list',
    method: 'get',
    params: connectorType ? { connectorType } : undefined
  });
}

export function fetchSaveIntVirtualTable(data: Partial<Api.Integration.VirtualTable>) {
  return request<Api.Integration.VirtualTable>({
    url: '/integration/virtual-table',
    method: 'post',
    data
  });
}

export function fetchDeleteIntVirtualTable(vtableId: CommonType.IdType) {
  return request<void>({
    url: `/integration/virtual-table/${vtableId}`,
    method: 'delete'
  });
}

// ==================== 数据接入作业（向导 / 画布 / 模板 / 发布 / 运行） ====================

export function fetchIntJobPage(params?: {
  keyword?: string;
  jobMode?: string;
  pipelineStage?: string;
  publishStatus?: string;
  submitChannel?: string;
  lastRunStatus?: string;
  mineOnly?: boolean;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Integration.JobPage>({
    url: '/integration/job/page',
    method: 'get',
    params
  });
}

export function fetchIntJobSummary() {
  return request<Api.Integration.JobSummary>({
    url: '/integration/job/summary',
    method: 'get'
  });
}

export function fetchIntJobTemplates() {
  return request<Api.Integration.JobTemplate[]>({
    url: '/integration/job/templates',
    method: 'get'
  });
}

export function fetchIntJobDetail(jobId: CommonType.IdType) {
  return request<Api.Integration.JobDetail>({
    url: `/integration/job/${jobId}`,
    method: 'get'
  });
}

export function fetchIntJobVersions(jobId: CommonType.IdType) {
  return request<Api.Integration.JobVersion[]>({
    url: `/integration/job/${jobId}/versions`,
    method: 'get'
  });
}

export function fetchPreviewIntCompile(data: Record<string, any>) {
  return request<Api.Integration.CompilePreviewResult>({
    url: '/integration/job/preview-compile',
    method: 'post',
    data
  });
}

export function fetchDryRunIntJob(data: Record<string, any>) {
  return request<Api.Integration.DryRunPreviewResult>({
    url: '/integration/job/dry-run',
    method: 'post',
    data
  });
}

export function fetchCreateTargetFromModel(data: {
  modelId: CommonType.IdType;
  targetDsId?: CommonType.IdType | null;
  targetSchema?: string;
  includeGa240?: boolean;
  includeDualTrack?: boolean;
  executeDdl?: boolean;
}) {
  return request<Record<string, any>>({
    url: '/integration/job/create-target-from-model',
    method: 'post',
    data
  });
}

export function fetchSaveIntJob(data: Record<string, any>) {
  return request<Api.Integration.JobDetail>({
    url: '/integration/job/save',
    method: 'post',
    data
  });
}

export function fetchPublishIntJob(jobId: CommonType.IdType, syncToDolphin = true, onlineSchedule = false) {
  return request<Api.Integration.JobDetail>({
    url: `/integration/job/${jobId}/publish`,
    method: 'post',
    params: { syncToDolphin, onlineSchedule }
  });
}

export function fetchOfflineIntJob(jobId: CommonType.IdType) {
  return request<void>({
    url: `/integration/job/${jobId}/offline`,
    method: 'post'
  });
}

export function fetchRollbackIntJob(jobId: CommonType.IdType, versionNo: number) {
  return request<Api.Integration.JobDetail>({
    url: `/integration/job/${jobId}/rollback/${versionNo}`,
    method: 'post'
  });
}

export function fetchRunIntJob(jobId: CommonType.IdType, bizDate?: string) {
  return request<Api.Integration.JobInstance>({
    url: `/integration/job/${jobId}/run`,
    method: 'post',
    params: bizDate ? { bizDate } : undefined
  });
}

export function fetchDeleteIntJob(jobId: CommonType.IdType) {
  return request<void>({
    url: `/integration/job/${jobId}`,
    method: 'delete'
  });
}

// ==================== GA/DSJ 213 双段数据对账中心 ====================

export function fetchIntReconcileRules(jobId?: CommonType.IdType | null) {
  return request<Api.Integration.ReconcileRule[]>({
    url: '/integration/reconcile/rule/list',
    method: 'get',
    params: jobId ? { jobId } : undefined
  });
}

export function fetchSaveIntReconcileRule(data: Partial<Api.Integration.ReconcileRule>) {
  return request<Api.Integration.ReconcileRule>({
    url: '/integration/reconcile/rule',
    method: 'post',
    data
  });
}

export function fetchDeleteIntReconcileRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/integration/reconcile/rule/${ruleId}`,
    method: 'delete'
  });
}

export function fetchIntReconcileBillPage(params?: {
  stage?: string;
  billStatus?: string;
  jobId?: CommonType.IdType | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Integration.ReconcileBillPage>({
    url: '/integration/reconcile/bill/page',
    method: 'get',
    params
  });
}

export function fetchIntReconcileSummary(stage?: string) {
  return request<Api.Integration.ReconcileSummary>({
    url: '/integration/reconcile/summary',
    method: 'get',
    params: stage ? { stage } : undefined
  });
}

export function fetchGa213StandardProviderReport(data: Record<string, any>) {
  return request<Record<string, any>>({
    url: '/integration/reconcile/standard/provider-report',
    method: 'post',
    data
  });
}

export function fetchGa213StandardBill(billNo: string, format: 'json' | 'xml' = 'json') {
  if (format === 'xml') {
    return request<string, 'text'>({
      url: `/integration/reconcile/standard/bill/${encodeURIComponent(billNo)}`,
      method: 'get',
      params: { format },
      responseType: 'text'
    });
  }
  return request<any>({
    url: `/integration/reconcile/standard/bill/${encodeURIComponent(billNo)}`,
    method: 'get',
    params: { format }
  });
}

export function fetchGa213StandardStats(stage?: string, format: 'json' | 'xml' = 'json') {
  if (format === 'xml') {
    return request<string, 'text'>({
      url: '/integration/reconcile/standard/stats',
      method: 'get',
      params: { stage: stage || undefined, format },
      responseType: 'text'
    });
  }
  return request<any>({
    url: '/integration/reconcile/standard/stats',
    method: 'get',
    params: { stage: stage || undefined, format }
  });
}

export function fetchGa213StandardExceptions(limit = 50, format: 'json' | 'xml' = 'json') {
  if (format === 'xml') {
    return request<string, 'text'>({
      url: '/integration/reconcile/standard/exceptions',
      method: 'get',
      params: { limit, format },
      responseType: 'text'
    });
  }
  return request<any>({
    url: '/integration/reconcile/standard/exceptions',
    method: 'get',
    params: { limit, format }
  });
}

export function fetchGa213StandardWriteOff(billNo: string, opinion?: string) {
  return request<Record<string, any>>({
    url: `/integration/reconcile/standard/write-off/${encodeURIComponent(billNo)}`,
    method: 'post',
    data: { opinion }
  });
}

export function fetchIntReconcileDiffLogs(billId: CommonType.IdType) {
  return request<Api.Integration.ReconcileDiffLog[]>({
    url: `/integration/reconcile/bill/${billId}/logs`,
    method: 'get'
  });
}

export function fetchExecuteIntReconcile(data: {
  jobId: CommonType.IdType;
  instanceId?: CommonType.IdType | null;
  stage?: string;
  method?: string;
  condition?: string;
  dedupCount?: number;
  problemCount?: number;
}) {
  return request<Api.Integration.ReconcileBill>({
    url: '/integration/reconcile/execute',
    method: 'post',
    data
  });
}

export function fetchResendIntReconcileBill(billId: CommonType.IdType, reason?: string) {
  return request<Record<string, any>>({
    url: `/integration/reconcile/bill/${billId}/resend`,
    method: 'post',
    data: { reason }
  });
}

export function fetchWriteOffIntReconcileBill(billId: CommonType.IdType, opinion?: string) {
  return request<Api.Integration.ReconcileBill>({
    url: `/integration/reconcile/bill/${billId}/write-off`,
    method: 'post',
    data: { opinion }
  });
}

// ==================== GA/DSJ 233 任务运维与监控 ====================

export function fetchIntInstancePage(params?: {
  jobId?: CommonType.IdType | null;
  runStatus?: string;
  triggerType?: string;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Integration.JobInstancePage>({
    url: '/integration/ops/instance/page',
    method: 'get',
    params
  });
}

export function fetchIntInstanceDetail(instanceId: CommonType.IdType) {
  return request<Api.Integration.JobInstanceDetail>({
    url: `/integration/ops/instance/${instanceId}`,
    method: 'get'
  });
}

export function fetchIntInstanceLog(instanceId: CommonType.IdType, skipLineNum = 0, limit = 500) {
  return request<Api.Integration.JobInstanceLog>({
    url: `/integration/ops/instance/${instanceId}/log`,
    method: 'get',
    params: { skipLineNum, limit }
  });
}

export function fetchIntSavepointPause(instanceId: CommonType.IdType) {
  return request<Api.Integration.JobInstance>({
    url: `/integration/ops/instance/${instanceId}/savepoint-pause`,
    method: 'post'
  });
}

export function fetchIntSavepointResume(instanceId: CommonType.IdType) {
  return request<Api.Integration.JobInstance>({
    url: `/integration/ops/instance/${instanceId}/savepoint-resume`,
    method: 'post'
  });
}

export function fetchIntStopInstance(instanceId: CommonType.IdType, force = false) {
  return request<Api.Integration.JobInstance>({
    url: `/integration/ops/instance/${instanceId}/stop`,
    method: 'post',
    params: { force }
  });
}

export function fetchIntRerunInstance(instanceId: CommonType.IdType, recoverFailureOnly = false) {
  return request<Api.Integration.JobInstance>({
    url: `/integration/ops/instance/${instanceId}/rerun`,
    method: 'post',
    params: { recoverFailureOnly }
  });
}

export function fetchIntComplement(
  jobId: CommonType.IdType,
  data: { startDate?: string; endDate?: string; discreteDates?: string; parallel?: boolean; parallelism?: number }
) {
  return request<Record<string, any>>({
    url: `/integration/ops/job/${jobId}/complement`,
    method: 'post',
    data
  });
}

export function fetchIntToggleSchedule(
  jobId: CommonType.IdType,
  data: { online: boolean; cronExpr?: string; missedFirePolicy?: string }
) {
  return request<Record<string, any>>({
    url: `/integration/ops/job/${jobId}/schedule`,
    method: 'post',
    data
  });
}

export function fetchIntPreviewCron(cronExpr: string, dsClusterId?: CommonType.IdType | null) {
  return request<string[]>({
    url: '/integration/ops/cron/preview',
    method: 'get',
    params: { cronExpr, dsClusterId: dsClusterId || undefined }
  });
}

export function fetchIntWatermarks(jobId?: CommonType.IdType | null) {
  return request<Api.Integration.JobWatermark[]>({
    url: '/integration/ops/watermark/list',
    method: 'get',
    params: jobId ? { jobId } : undefined
  });
}

export function fetchResetIntWatermark(watermarkId: CommonType.IdType, cursorValue: string, reason: string) {
  return request<Api.Integration.JobWatermark>({
    url: `/integration/ops/watermark/${watermarkId}/reset`,
    method: 'post',
    data: { cursorValue, reason }
  });
}

export function fetchIntGateEvents(handleStatus?: string, jobId?: CommonType.IdType | null) {
  return request<Api.Integration.SchemaGateEvent[]>({
    url: '/integration/ops/gate/list',
    method: 'get',
    params: { handleStatus: handleStatus || undefined, jobId: jobId || undefined }
  });
}

export function fetchHandleIntGateEvent(eventId: CommonType.IdType, handleStatus: string, opinion: string) {
  return request<Api.Integration.SchemaGateEvent>({
    url: `/integration/ops/gate/${eventId}/handle`,
    method: 'post',
    data: { handleStatus, opinion }
  });
}

export function fetchIntProbeLogs(probeType?: string, limit = 50) {
  return request<Api.Integration.ChannelProbeLog[]>({
    url: '/integration/ops/probe/list',
    method: 'get',
    params: { probeType: probeType || undefined, limit }
  });
}

export function fetchRunIntProbeNow() {
  return request<Api.Integration.ChannelProbeLog[]>({
    url: '/integration/ops/probe/run',
    method: 'post'
  });
}

export function fetchIntAlertRules(alertCategory?: string) {
  return request<Api.Integration.AlertRule[]>({
    url: '/integration/ops/alert/rule/list',
    method: 'get',
    params: alertCategory ? { alertCategory } : undefined
  });
}

export function fetchSaveIntAlertRule(data: Partial<Api.Integration.AlertRule>) {
  return request<Api.Integration.AlertRule>({
    url: '/integration/ops/alert/rule',
    method: 'post',
    data
  });
}

export function fetchDeleteIntAlertRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/integration/ops/alert/rule/${ruleId}`,
    method: 'delete'
  });
}

export function fetchIntAlertEventPage(params?: {
  handleStatus?: string;
  severity?: string;
  alertCategory?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Integration.AlertEventPage>({
    url: '/integration/ops/alert/event/page',
    method: 'get',
    params
  });
}

export function fetchHandleIntAlertEvent(eventId: CommonType.IdType, handleStatus: string, opinion: string) {
  return request<Api.Integration.AlertEvent>({
    url: `/integration/ops/alert/event/${eventId}/handle`,
    method: 'post',
    data: { handleStatus, opinion }
  });
}
