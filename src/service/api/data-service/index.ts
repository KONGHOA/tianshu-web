import { notifySessionExpired, request } from '@/service/request';
import { getServiceBaseURL } from '@/utils/service';
import { localStg } from '@/utils/storage';

// ==================== 1. 服务规约与服务开发发布 ====================

export function fetchGetServiceSpecs(serviceTypeCode?: string) {
  return request<Api.DataService.ServiceSpec[]>({
    url: '/service/spec/list',
    method: 'get',
    params: { serviceTypeCode }
  });
}

export function fetchSaveServiceSpec(data: Api.DataService.ServiceSpec) {
  return request<Api.DataService.ServiceSpec>({
    url: '/service/spec',
    method: 'post',
    data
  });
}

export function fetchGetApiServiceList(params: {
  keyword?: string;
  publishStatus?: string | null;
  serviceTypeCode?: string | null;
  serviceGroup?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.ApiService>>({
    url: '/service/api/list',
    method: 'get',
    params
  });
}

export function fetchGetPublishedServiceOptions() {
  return request<Api.DataService.ApiService[]>({
    url: '/service/api/published-options',
    method: 'get'
  });
}

export function fetchGetApiServiceDetail(serviceId: CommonType.IdType) {
  return request<Api.DataService.ApiService>({
    url: `/service/api/${serviceId}`,
    method: 'get'
  });
}

export function fetchDraftServiceFromCatalog(resourceId: CommonType.IdType) {
  return request<Api.DataService.ApiService>({
    url: `/service/api/draft-from-catalog/${resourceId}`,
    method: 'post'
  });
}

export function fetchSaveApiService(data: Api.DataService.ApiService) {
  return request<Api.DataService.ApiService>({
    url: '/service/api',
    method: 'post',
    data
  });
}

export function fetchPublishApiService(serviceId: CommonType.IdType, changeNote?: string) {
  return request<Api.DataService.ApiService>({
    url: `/service/api/${serviceId}/publish`,
    method: 'post',
    data: { changeNote }
  });
}

export function fetchOfflineApiService(serviceId: CommonType.IdType) {
  return request<Api.DataService.ApiService>({
    url: `/service/api/${serviceId}/offline`,
    method: 'post'
  });
}

export function fetchRevokeApiService(serviceId: CommonType.IdType) {
  return request<Api.DataService.ApiService>({
    url: `/service/api/${serviceId}/revoke`,
    method: 'post'
  });
}

export function fetchDeleteApiService(serviceId: CommonType.IdType) {
  return request<boolean>({
    url: `/service/api/${serviceId}`,
    method: 'delete'
  });
}

export function fetchGetApiServiceVersions(serviceId: CommonType.IdType) {
  return request<Api.DataService.ApiVersion[]>({
    url: `/service/api/${serviceId}/versions`,
    method: 'get'
  });
}

export function fetchRollbackApiServiceVersion(serviceId: CommonType.IdType, versionNo: number) {
  return request<Api.DataService.ApiService>({
    url: `/service/api/${serviceId}/rollback/${versionNo}`,
    method: 'post'
  });
}

export function fetchExportServiceOpenApi(serviceId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: `/service/api/${serviceId}/openapi`,
    method: 'get'
  });
}

export function fetchTryRunApiService(
  serviceId: CommonType.IdType,
  data: {
    appId?: CommonType.IdType | null;
    deptCode?: string;
    roleCodes?: string[];
    maxSensitivityLevel?: string;
    allowedAcquireModes?: string[];
    pageNum?: number;
    pageSize?: number;
    sortField?: string;
    sortOrder?: string;
    params?: Record<string, any>;
  }
) {
  return request<Api.DataService.ExecutionResult>({
    url: `/service/api/${serviceId}/try-run`,
    method: 'post',
    data
  });
}

export function fetchGetServiceSubjectProfile() {
  return request<Api.DataService.SubjectGuardProfile>({
    url: '/service/api/subject-profile',
    method: 'get'
  });
}

// ==================== 2. 消费应用凭证、功能树与服务授权 ====================

export function fetchGetConsumerList(params: {
  keyword?: string;
  credStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.AppCredential>>({
    url: '/service/consumer/list',
    method: 'get',
    params
  });
}

export function fetchGetActiveConsumerOptions() {
  return request<Api.DataService.AppCredential[]>({
    url: '/service/consumer/active-options',
    method: 'get'
  });
}

export function fetchSaveConsumerCredential(data: Api.DataService.AppCredential) {
  return request<Api.DataService.AppCredential>({
    url: '/service/consumer',
    method: 'post',
    data
  });
}

export function fetchRotateConsumerSecret(credId: CommonType.IdType) {
  return request<Api.DataService.AppCredential>({
    url: `/service/consumer/${credId}/rotate-secret`,
    method: 'post'
  });
}

export function fetchUpdateConsumerStatus(credId: CommonType.IdType, status: string) {
  return request<boolean>({
    url: `/service/consumer/${credId}/status/${status}`,
    method: 'put'
  });
}

export function fetchGetAppFunctions(appId?: CommonType.IdType) {
  return request<Api.DataService.AppFunction[]>({
    url: '/service/function/list',
    method: 'get',
    params: { appId }
  });
}

export function fetchSaveAppFunction(data: Api.DataService.AppFunction) {
  return request<Api.DataService.AppFunction>({
    url: '/service/function',
    method: 'post',
    data
  });
}

export function fetchDeleteAppFunction(funcId: CommonType.IdType) {
  return request<boolean>({
    url: `/service/function/${funcId}`,
    method: 'delete'
  });
}

export function fetchGetGrantList(params: {
  appId?: CommonType.IdType | null;
  serviceId?: CommonType.IdType | null;
  grantStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.AppServiceGrant>>({
    url: '/service/grant/list',
    method: 'get',
    params
  });
}

export function fetchSaveGrant(data: Api.DataService.AppServiceGrant) {
  return request<Api.DataService.AppServiceGrant>({
    url: '/service/grant',
    method: 'post',
    data
  });
}

export function fetchRevokeGrant(grantId: CommonType.IdType) {
  return request<boolean>({
    url: `/service/grant/${grantId}/revoke`,
    method: 'post'
  });
}

export function fetchGetGrantCompensations(compStatus?: string) {
  return request<Api.DataService.GrantCompensation[]>({
    url: '/service/grant/compensations',
    method: 'get',
    params: { compStatus }
  });
}

export function fetchRetryGrantCompensation(
  compId: CommonType.IdType,
  data?: { consumerAppId?: CommonType.IdType | null; targetServiceId?: CommonType.IdType | null }
) {
  return request<Api.DataService.AppServiceGrant>({
    url: `/service/grant/compensations/${compId}/retry`,
    method: 'post',
    data: data || {}
  });
}

// ==================== 3. 安全策略、脱敏算子与裁决沙箱 ====================

export function fetchGetMaskAlgorithms(enabled?: string) {
  return request<Api.DataService.MaskAlgorithm[]>({
    url: '/service/mask-algorithm/list',
    method: 'get',
    params: { enabled }
  });
}

export function fetchSaveMaskAlgorithm(data: Api.DataService.MaskAlgorithm) {
  return request<Api.DataService.MaskAlgorithm>({
    url: '/service/mask-algorithm',
    method: 'post',
    data
  });
}

export function fetchDeleteMaskAlgorithm(algId: CommonType.IdType) {
  return request<boolean>({
    url: `/service/mask-algorithm/${algId}`,
    method: 'delete'
  });
}

export function fetchPreviewMaskAlgorithm(data: { spiType: string; paramsJson: string; sampleInput: string }) {
  return request<{ input: string; output: string }>({
    url: '/service/mask-algorithm/preview',
    method: 'post',
    data
  });
}

export function fetchGetSecurityPolicies(params?: { policyType?: string; enabled?: string }) {
  return request<Api.DataService.SecPolicy[]>({
    url: '/service/policy/list',
    method: 'get',
    params
  });
}

export function fetchSaveSecurityPolicy(data: Api.DataService.SecPolicy) {
  return request<Api.DataService.SecPolicy>({
    url: '/service/policy',
    method: 'post',
    data
  });
}

export function fetchToggleSecurityPolicy(policyId: CommonType.IdType, enabled: string) {
  return request<boolean>({
    url: `/service/policy/${policyId}/toggle/${enabled}`,
    method: 'put'
  });
}

export function fetchDeleteSecurityPolicy(policyId: CommonType.IdType) {
  return request<boolean>({
    url: `/service/policy/${policyId}`,
    method: 'delete'
  });
}

export function fetchSimulateSecurityPolicy(data: {
  appId?: CommonType.IdType | null;
  serviceId: CommonType.IdType;
  scene?: string;
  deptCode?: string;
  roleCodes?: string[];
  maxSensitivityLevel?: string;
  allowedAcquireModes?: string[];
  whereColumns?: string[];
  sampleRow?: Record<string, any>;
}) {
  return request<Api.DataService.PolicySimulateResult>({
    url: '/service/policy/simulate',
    method: 'post',
    data
  });
}

// ==================== 4. 运行监控、全链路审计与标准交换包 ====================

export function fetchGetMonitorOverview(params: {
  range?: '24h' | '7d' | '30d';
  serviceId?: CommonType.IdType | null;
  appId?: CommonType.IdType | null;
}) {
  return request<Api.DataService.MonitorOverview>({
    url: '/service/monitor/overview',
    method: 'get',
    params
  });
}

export function fetchGetAuditLogList(params: Api.DataService.AuditQueryParams) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.GatewayAuditLog>>({
    url: '/service/monitor/audit/list',
    method: 'get',
    params
  });
}

export function fetchGetAuditLogDetail(logId: CommonType.IdType) {
  return request<Api.DataService.GatewayAuditLog>({
    url: `/service/monitor/audit/${logId}`,
    method: 'get'
  });
}

export function fetchGetExchangeJobList(params: {
  keyword?: string;
  jobStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.ExchangeJob>>({
    url: '/service/exchange/jobs/list',
    method: 'get',
    params
  });
}

export function fetchGenerateExchangePackage(
  serviceId: CommonType.IdType,
  params?: Record<string, any>,
  appId?: CommonType.IdType | null
) {
  const payload = { ...params };
  if (appId !== undefined && appId !== null && appId !== '') {
    payload.appId = appId;
  }
  return request<Api.DataService.ExchangeJob>({
    url: `/service/exchange/jobs/generate/${serviceId}`,
    method: 'post',
    params: appId !== undefined && appId !== null && appId !== '' ? { appId } : undefined,
    data: payload
  });
}

function getApiBaseUrl() {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  return getServiceBaseURL(import.meta.env, isHttpProxy).baseURL;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

async function parseDownloadErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (text) {
      const json = JSON.parse(text) as { code?: number | string; msg?: string };
      if (String(json?.code) === '401') {
        await notifySessionExpired();
      }
      if (json?.msg) {
        return json.msg;
      }
    }
  } catch {
    // 非 JSON 响应忽略解析错误
  }
  return fallback;
}

/**
 * 多格式审计日志导出（xlsx / csv / json，使用认证头直下并检测 401/业务错误 JSON 防止保存损坏文件）
 */
export async function exportAuditLogFile(
  query: Api.DataService.AuditQueryParams,
  format: 'xlsx' | 'csv' | 'json'
): Promise<void> {
  const baseURL = getApiBaseUrl();
  const res = await fetch(`${baseURL}/service/monitor/audit/export?format=${encodeURIComponent(format)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${localStg.get('token')}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID!,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(query || {})
  });
  if (res.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    throw new Error(await parseDownloadErrorMessage(res, `导出失败 (HTTP ${res.status})`));
  }
  if (format !== 'json' && contentType.includes('application/json')) {
    throw new Error(await parseDownloadErrorMessage(res, '导出审计日志失败，服务端返回了异常消息'));
  }
  const blob = await res.blob();
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  triggerBlobDownload(blob, `tianshu_service_audit_${stamp}.${format}`);
}

/**
 * 下载标准零压缩交换包 ZIP（严格拦截 HTTP 404/401 及伪 200 JSON，杜绝写出 72 字节损坏 zip）
 */
export async function downloadExchangePackageZip(jobId: CommonType.IdType, jobNo: string): Promise<void> {
  const baseURL = getApiBaseUrl();
  const res = await fetch(`${baseURL}/service/exchange/jobs/${jobId}/download`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${localStg.get('token')}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID!
    }
  });
  if (res.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || contentType.includes('application/json')) {
    throw new Error(await parseDownloadErrorMessage(res, `下载交换包失败 (HTTP ${res.status})`));
  }
  const blob = await res.blob();
  if (blob.size < 22) {
    throw new Error('服务端返回的交换包内容异常（文件长度不足有效 ZIP 头部）');
  }
  triggerBlobDownload(blob, `${jobNo || `exchange_${jobId}`}.zip`);
}

// ==================== 5. Phase 3：定时推送、比对订阅、总线互联、水印溯源与 MCP ====================

export function fetchCreatePushJob(data: {
  serviceId: CommonType.IdType;
  appId?: CommonType.IdType | null;
  periodSeconds?: number;
  callbackServiceBsf?: string;
  destConfigJson?: string;
  watermarkEnabled?: boolean;
  executeImmediately?: boolean;
}) {
  return request<Api.DataService.ExchangeJob>({
    url: '/service/push/jobs',
    method: 'post',
    data
  });
}

export function fetchExecutePushJobNow(jobId: CommonType.IdType) {
  return request<Api.DataService.ExchangeJob>({
    url: `/service/push/jobs/${jobId}/execute`,
    method: 'post'
  });
}

export function fetchStartPushJob(jobId: CommonType.IdType) {
  return request<Api.DataService.ExchangeJob>({
    url: `/service/push/jobs/${jobId}/start`,
    method: 'post'
  });
}

export function fetchStopPushJob(jobId: CommonType.IdType) {
  return request<Api.DataService.ExchangeJob>({
    url: `/service/push/jobs/${jobId}/stop`,
    method: 'post'
  });
}

export function fetchGetSubscriptionList(params: {
  keyword?: string;
  subStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.CompareSubscription>>({
    url: '/service/subscription/list',
    method: 'get',
    params
  });
}

export function fetchSaveSubscription(data: Api.DataService.CompareSubscription) {
  return request<Api.DataService.CompareSubscription>({
    url: '/service/subscription',
    method: 'post',
    data
  });
}

export function fetchUpdateSubscriptionStatus(subId: CommonType.IdType, status: string) {
  return request<Api.DataService.CompareSubscription>({
    url: `/service/subscription/${subId}/status/${status}`,
    method: 'put'
  });
}

export function fetchDeleteSubscription(subId: CommonType.IdType) {
  return request<boolean>({
    url: `/service/subscription/${subId}`,
    method: 'delete'
  });
}

export function fetchTriggerCompareSubscription(subId: CommonType.IdType, params?: Record<string, any>) {
  return request<Record<string, any>>({
    url: `/service/subscription/${subId}/trigger`,
    method: 'post',
    data: params || {}
  });
}

export function fetchGetBusSessionList(params: {
  keyword?: string;
  direction?: string | null;
  sessionStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.DataService.BusSession>>({
    url: '/service/bus/sessions/list',
    method: 'get',
    params
  });
}

export function fetchGetMcpToolCatalog() {
  return request<Api.DataService.McpToolDefinition[]>({
    url: '/service/mcp/tools',
    method: 'get'
  });
}

export function fetchToggleMcpEnabled(serviceId: CommonType.IdType, enabled: boolean) {
  return request<Api.DataService.ApiService>({
    url: `/service/mcp/tools/${serviceId}/toggle/${enabled}`,
    method: 'put'
  });
}

export function fetchTestMcpTool(serviceId: CommonType.IdType, args?: Record<string, any>) {
  return request<Record<string, any>>({
    url: `/service/mcp/tools/${serviceId}/test`,
    method: 'post',
    data: args || {}
  });
}

export function fetchVerifyWatermark(text: string) {
  return request<Api.DataService.WatermarkVerification>({
    url: '/service/watermark/verify',
    method: 'post',
    data: { text }
  });
}
