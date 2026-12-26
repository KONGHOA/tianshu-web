import { request } from '@/service/request';

export function fetchGetIncidentOverview() {
  return request<Api.GovernanceIncident.Overview>({
    url: '/governance/incident/overview',
    method: 'get'
  });
}

export function fetchGetIncidentPage(params?: {
  state?: string | null;
  stage?: string | null;
  sourceType?: string | null;
  severity?: string | null;
  myTodoOnly?: boolean;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceIncident.IncidentList>({
    url: '/governance/incident/page',
    method: 'get',
    params
  });
}

export function fetchGetIncidentDetail(incidentId: CommonType.IdType) {
  return request<Api.GovernanceIncident.IncidentDetail>({
    url: `/governance/incident/${incidentId}`,
    method: 'get'
  });
}

export function fetchSyncAllGovernanceIssues() {
  return request<{
    scannedCount: number;
    createdCount: number;
    mergedCount: number;
    providerStats: Record<string, number>;
  }>({
    url: '/governance/incident/sync',
    method: 'post'
  });
}

export function fetchCreateManualIncident(data: {
  sourceType?: string;
  severity?: string;
  title: string;
  description?: string;
  dsId?: CommonType.IdType | null;
  tableId?: CommonType.IdType | null;
  tableName?: string;
  assigneeUserId?: CommonType.IdType | null;
  assigneeName?: string;
  fixPlan?: string;
}) {
  return request<CommonType.IdType>({
    url: '/governance/incident',
    method: 'post',
    data
  });
}

export function fetchAssignIncident(
  incidentId: CommonType.IdType,
  data: { assigneeUserId?: CommonType.IdType | null; assigneeName: string; severity?: string; comment?: string }
) {
  return request<void>({
    url: `/governance/incident/${incidentId}/assign`,
    method: 'put',
    data
  });
}

export function fetchUpdateIncidentProgress(
  incidentId: CommonType.IdType,
  data: { failureReasonType?: string; fixPlan?: string; comment?: string },
  submitForVerify = false
) {
  return request<void>({
    url: `/governance/incident/${incidentId}/progress`,
    method: 'put',
    params: { submitForVerify },
    data
  });
}

export function fetchVerifyIncidentAndClose(incidentId: CommonType.IdType) {
  return request<{ passed: boolean; state: string; stage: string; message: string }>({
    url: `/governance/incident/${incidentId}/verify`,
    method: 'post'
  });
}

export function fetchResolveIncidentManual(
  incidentId: CommonType.IdType,
  data?: { failureReasonType?: string; fixPlan?: string; comment?: string }
) {
  return request<void>({
    url: `/governance/incident/${incidentId}/resolve`,
    method: 'put',
    data
  });
}

export function fetchMarkIncidentFalsePositive(incidentId: CommonType.IdType, data?: { comment?: string }) {
  return request<void>({
    url: `/governance/incident/${incidentId}/false-positive`,
    method: 'put',
    data
  });
}

export function fetchPromoteIncidentToKb(incidentId: CommonType.IdType) {
  return request<CommonType.IdType>({
    url: `/governance/incident/${incidentId}/promote-kb`,
    method: 'post'
  });
}
