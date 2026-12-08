import { request } from '@/service/request';

// ==================== 1. 生命周期与僵尸表体检 ====================

export function fetchGetLifecycleOverview() {
  return request<Api.GovernanceLifecycle.Overview>({
    url: '/governance/lifecycle/overview',
    method: 'get'
  });
}

export function fetchRunLifecycleInspect(params?: { dsId?: CommonType.IdType | null; zombieDaysThreshold?: number }) {
  return request<Record<string, any>>({
    url: '/governance/lifecycle/inspect',
    method: 'post',
    params
  });
}

export function fetchGetLifecycleFindingPage(params?: {
  findingType?: string | null;
  handleStatus?: string | null;
  dsId?: CommonType.IdType | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceLifecycle.FindingList>({
    url: '/governance/lifecycle/findings/page',
    method: 'get',
    params
  });
}

export function fetchDispatchLifecycleTicket(findingId: CommonType.IdType) {
  return request<CommonType.IdType>({
    url: `/governance/lifecycle/findings/${findingId}/ticket`,
    method: 'post'
  });
}

export function fetchExemptLifecycleFinding(findingId: CommonType.IdType, remark?: string) {
  return request<void>({
    url: `/governance/lifecycle/findings/${findingId}/exempt`,
    method: 'put',
    params: { remark }
  });
}

// ==================== 2. 轻量数据契约 ====================

export function fetchGetContractPage(params?: {
  dsId?: CommonType.IdType | null;
  lastStatus?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceLifecycle.ContractList>({
    url: '/governance/lifecycle/contracts/page',
    method: 'get',
    params
  });
}

export function fetchSaveContract(data: Api.GovernanceLifecycle.DataContract) {
  return request<CommonType.IdType>({
    url: '/governance/lifecycle/contracts',
    method: 'post',
    data
  });
}

export function fetchValidateContract(contractId: CommonType.IdType) {
  return request<Api.GovernanceLifecycle.DataContractRun>({
    url: `/governance/lifecycle/contracts/${contractId}/validate`,
    method: 'post'
  });
}

export function fetchGetContractRuns(contractId: CommonType.IdType) {
  return request<Api.GovernanceLifecycle.DataContractRun[]>({
    url: `/governance/lifecycle/contracts/${contractId}/runs`,
    method: 'get'
  });
}

export function fetchExportContractYaml(contractId: CommonType.IdType) {
  return request<string>({
    url: `/governance/lifecycle/contracts/${contractId}/yaml`,
    method: 'get'
  });
}

export function fetchDeleteContract(contractId: CommonType.IdType) {
  return request<void>({
    url: `/governance/lifecycle/contracts/${contractId}`,
    method: 'delete'
  });
}

// ==================== 3. 合规治理批量填报表单 ====================

export function fetchGetComplianceFormPage(params?: {
  formType?: string | null;
  status?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceLifecycle.FormList>({
    url: '/governance/lifecycle/forms/page',
    method: 'get',
    params
  });
}

export function fetchSaveComplianceForm(data: Api.GovernanceLifecycle.ComplianceForm) {
  return request<CommonType.IdType>({
    url: '/governance/lifecycle/forms',
    method: 'post',
    data
  });
}

export function fetchPublishComplianceForm(formId: CommonType.IdType) {
  return request<{ formId: CommonType.IdType; newlyDispatched: number; totalTasks: number }>({
    url: `/governance/lifecycle/forms/${formId}/publish`,
    method: 'post'
  });
}

export function fetchGetComplianceFormAnalytics(formId: CommonType.IdType) {
  return request<{
    form: Api.GovernanceLifecycle.ComplianceForm;
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    orgLeaderboard: Array<{ orgName: string; totalTasks: number; completedTasks: number; completionRate: number }>;
  }>({
    url: `/governance/lifecycle/forms/${formId}/analytics`,
    method: 'get'
  });
}

export function fetchGetComplianceTaskPage(params?: {
  formId?: CommonType.IdType | null;
  taskStatus?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceLifecycle.TaskList>({
    url: '/governance/lifecycle/forms/tasks/page',
    method: 'get',
    params
  });
}

export function fetchSubmitComplianceTask(
  taskId: CommonType.IdType,
  answers: Record<string, any>,
  writeBackToMetadata = true
) {
  return request<void>({
    url: `/governance/lifecycle/forms/tasks/${taskId}/submit`,
    method: 'post',
    params: { writeBackToMetadata },
    data: answers
  });
}

export function fetchDeleteComplianceForm(formId: CommonType.IdType) {
  return request<void>({
    url: `/governance/lifecycle/forms/${formId}`,
    method: 'delete'
  });
}
