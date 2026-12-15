import { request } from '@/service/request';

// ==================== 1. 统一 KPI 总览与责任人 ====================

export function fetchTaskOpsSummary(params?: { bizDomain?: Api.TaskOps.BizDomain; viewScope?: Api.TaskOps.ViewScope }) {
  return request<Api.TaskOps.UnifiedSummary>({
    url: '/ops/task/summary',
    method: 'get',
    params
  });
}

export function fetchTaskOpsAssignableUsers() {
  return request<Api.TaskOps.AssignableUser[]>({
    url: '/ops/task/owners/candidates',
    method: 'get'
  });
}

// ==================== 2. 统一运行实例与上下游链路 ====================

export function fetchTaskOpsInstances(params?: {
  bizDomain?: Api.TaskOps.BizDomain;
  viewScope?: Api.TaskOps.ViewScope;
  timePreset?: Api.TaskOps.TimePreset;
  startTime?: string;
  endTime?: string;
  subType?: Api.TaskOps.SubType | '';
  status?: string;
  keyword?: string;
  taskId?: CommonType.IdType;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.TaskOps.UnifiedInstance>>({
    url: '/ops/task/instances',
    method: 'get',
    params
  });
}

export function fetchTaskOpsInstanceDetail(bizDomain: Api.TaskOps.ConcreteBizDomain, instanceId: CommonType.IdType) {
  return request<Api.TaskOps.InstanceDetailResp>({
    url: `/ops/task/instances/${bizDomain}/${instanceId}`,
    method: 'get'
  });
}

export function fetchTaskOpsInstanceLogs(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  instanceId: CommonType.IdType,
  params?: { skipLineNum?: number; limit?: number }
) {
  return request<Api.TaskOps.InstanceLogResp>({
    url: `/ops/task/instances/${bizDomain}/${instanceId}/logs`,
    method: 'get',
    params
  });
}

export function fetchTaskOpsInstanceChain(bizDomain: Api.TaskOps.ConcreteBizDomain, instanceId: CommonType.IdType) {
  return request<Api.TaskOps.InstanceChainResp>({
    url: `/ops/task/instances/${bizDomain}/${instanceId}/chain`,
    method: 'get'
  });
}

export function fetchRerunTaskOpsInstance(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  instanceId: CommonType.IdType,
  recoverFailureOnly = false
) {
  return request<Api.TaskOps.UnifiedInstance>({
    url: `/ops/task/instances/${bizDomain}/${instanceId}/rerun`,
    method: 'post',
    params: { recoverFailureOnly }
  });
}

export function fetchStopTaskOpsInstance(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  instanceId: CommonType.IdType,
  force = false
) {
  return request<Api.TaskOps.UnifiedInstance>({
    url: `/ops/task/instances/${bizDomain}/${instanceId}/stop`,
    method: 'post',
    params: { force }
  });
}

export function fetchSavepointPauseTaskOpsInstance(instanceId: CommonType.IdType) {
  return request<Api.TaskOps.UnifiedInstance>({
    url: `/ops/task/instances/INTEGRATION/${instanceId}/savepoint`,
    method: 'post'
  });
}

export function fetchSavepointResumeTaskOpsInstance(instanceId: CommonType.IdType) {
  return request<Api.TaskOps.UnifiedInstance>({
    url: `/ops/task/instances/INTEGRATION/${instanceId}/savepoint-resume`,
    method: 'post'
  });
}

export function fetchTriggerIntegrationComplement(data: {
  jobId: CommonType.IdType;
  startDate?: string;
  endDate?: string;
  discreteDates?: string;
  parallel?: boolean;
  parallelism?: number;
}) {
  return request<Record<string, any>>({
    url: '/ops/task/instances/INTEGRATION/complement',
    method: 'post',
    data
  });
}

export function fetchSyncProcInstanceLineage(instanceId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: `/ops/task/instances/PROCESSING/${instanceId}/sync-lineage`,
    method: 'post'
  });
}

// ==================== 3. 定时调度、今日运行态与增量水位 ====================

export function fetchTaskOpsSchedules(params?: {
  bizDomain?: Api.TaskOps.BizDomain;
  viewScope?: Api.TaskOps.ViewScope;
  todayState?: Api.TaskOps.TodayRunStatus | '';
  scheduleStatus?: string;
  keyword?: string;
}) {
  return request<Api.TaskOps.ScheduleListResp>({
    url: '/ops/task/schedules',
    method: 'get',
    params
  });
}

export function fetchPreviewTaskOpsCron(cronExpr: string, count = 5) {
  return request<string[]>({
    url: '/ops/task/schedules/cron-preview',
    method: 'get',
    params: { cronExpr, count }
  });
}

export function fetchToggleTaskOpsSchedule(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  taskId: CommonType.IdType,
  data: { online: boolean; cronExpr?: string; missedFirePolicy?: string }
) {
  return request<Record<string, any>>({
    url: `/ops/task/schedules/${bizDomain}/${taskId}/toggle`,
    method: 'put',
    data
  });
}

export function fetchUpdateTaskOpsCron(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  taskId: CommonType.IdType,
  cronExpr: string
) {
  return request<Record<string, any>>({
    url: `/ops/task/schedules/${bizDomain}/${taskId}/cron`,
    method: 'put',
    data: { cronExpr }
  });
}

export function fetchUpdateTaskOpsOwner(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  taskId: CommonType.IdType,
  ownerUserId: CommonType.IdType
) {
  return request<Record<string, any>>({
    url: `/ops/task/schedules/${bizDomain}/${taskId}/owner`,
    method: 'put',
    data: { ownerUserId }
  });
}

export function fetchTriggerTaskOpsNow(bizDomain: Api.TaskOps.ConcreteBizDomain, taskId: CommonType.IdType) {
  return request<Api.TaskOps.UnifiedInstance>({
    url: `/ops/task/schedules/${bizDomain}/${taskId}/trigger`,
    method: 'post'
  });
}

export function fetchResetTaskOpsWatermark(
  bizDomain: Api.TaskOps.ConcreteBizDomain,
  taskId: CommonType.IdType,
  data: { watermarkId?: CommonType.IdType | null; newWatermark: string; reason: string }
) {
  return request<Record<string, any>>({
    url: `/ops/task/schedules/${bizDomain}/${taskId}/watermark/reset`,
    method: 'post',
    data
  });
}

export function fetchTaskOpsWatermarkLogs(bizDomain: Api.TaskOps.ConcreteBizDomain, taskId: CommonType.IdType) {
  return request<Api.TaskOps.WatermarkAuditLog[]>({
    url: `/ops/task/schedules/${bizDomain}/${taskId}/watermark/logs`,
    method: 'get'
  });
}

// ==================== 4. 门禁、通道探活与双域告警 ====================

export function fetchTaskOpsAlertRules(params?: { bizDomain?: Api.TaskOps.BizDomain; alertCategory?: string }) {
  return request<Api.TaskOps.AlertRule[]>({
    url: '/ops/task/alerts/rules',
    method: 'get',
    params
  });
}

export function fetchSaveTaskOpsAlertRule(data: Api.TaskOps.AlertRule) {
  return request<Api.TaskOps.AlertRule>({
    url: '/ops/task/alerts/rules',
    method: 'post',
    data
  });
}

export function fetchDeleteTaskOpsAlertRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/ops/task/alerts/rules/${ruleId}`,
    method: 'delete'
  });
}

export function fetchTaskOpsAlertEvents(params?: {
  bizDomain?: Api.TaskOps.BizDomain;
  viewScope?: Api.TaskOps.ViewScope;
  handleStatus?: string;
  severity?: string;
  alertCategory?: string;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.TaskOps.AlertEvent>>({
    url: '/ops/task/alerts/events',
    method: 'get',
    params
  });
}

export function fetchHandleTaskOpsAlertEvent(
  eventId: CommonType.IdType,
  data: { handleStatus: string; opinion?: string }
) {
  return request<Api.TaskOps.AlertEvent>({
    url: `/ops/task/alerts/events/${eventId}/handle`,
    method: 'post',
    data
  });
}

export function fetchTaskOpsSchemaGates(params?: { handleStatus?: string; jobId?: CommonType.IdType }) {
  return request<Api.TaskOps.SchemaGateEvent[]>({
    url: '/ops/task/schema-gates',
    method: 'get',
    params
  });
}

export function fetchHandleTaskOpsSchemaGate(
  eventId: CommonType.IdType,
  data: { handleStatus: string; opinion?: string }
) {
  return request<Api.TaskOps.SchemaGateEvent>({
    url: `/ops/task/schema-gates/${eventId}/handle`,
    method: 'post',
    data
  });
}

export function fetchTaskOpsLatestProbes() {
  return request<Api.TaskOps.ChannelProbeLog[]>({
    url: '/ops/task/probes/latest',
    method: 'get'
  });
}

export function fetchTaskOpsProbeHistory(params?: { probeType?: string; limit?: number }) {
  return request<Api.TaskOps.ChannelProbeLog[]>({
    url: '/ops/task/probes/history',
    method: 'get',
    params
  });
}

export function fetchRunTaskOpsProbesNow() {
  return request<Api.TaskOps.ChannelProbeLog[]>({
    url: '/ops/task/probes/run',
    method: 'post'
  });
}
