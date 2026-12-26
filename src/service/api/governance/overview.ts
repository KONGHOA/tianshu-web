import { notifySessionExpired, request } from '@/service/request';
import { localStg } from '@/utils/storage';
import { getServiceBaseURL } from '@/utils/service';

// ==================== 1. 首页驾驶舱真数聚合 ====================

export function fetchGetHomeDashboard() {
  return request<Api.HomeDashboard.HomeResp>({
    url: '/governance/dashboard/home',
    method: 'get'
  });
}

// ==================== 2. 五维治理健康体检与 DCMM 记分卡 ====================

export function fetchGetGovernancePanorama(trendDays = 14) {
  return request<Api.GovernanceOverview.PanoramaResp>({
    url: '/governance/overview/panorama',
    method: 'get',
    params: { trendDays }
  });
}

export function fetchRecalculateHealth() {
  return request<Record<string, any>>({
    url: '/governance/overview/recalculate',
    method: 'post'
  });
}

export function fetchGetHealthDimensions() {
  return request<Api.GovernanceOverview.DimensionCfg[]>({
    url: '/governance/overview/dimensions',
    method: 'get'
  });
}

export function fetchSaveHealthDimensions(data: Api.GovernanceOverview.DimensionCfg[]) {
  return request<void>({
    url: '/governance/overview/dimensions',
    method: 'put',
    data
  });
}

export function fetchGetHealthTableDrilldown(dsId?: CommonType.IdType | null) {
  return request<Api.GovernanceOverview.TableDrilldownItem[]>({
    url: '/governance/overview/drilldown/tables',
    method: 'get',
    params: dsId ? { dsId } : undefined
  });
}

// ==================== 3. GA/DSJ 233 运维监控、心跳与四类标准报表 ====================

export function fetchGetOpsMonitor(recentHours = 24) {
  return request<Api.GovernanceOverview.OpsMonitorResp>({
    url: '/governance/overview/ops/monitor',
    method: 'get',
    params: { recentHours }
  });
}

export function fetchCollectOpsHeartbeat() {
  return request<Api.GovernanceOverview.HeartbeatSnapshot>({
    url: '/governance/overview/ops/heartbeat/collect',
    method: 'post'
  });
}

export function fetchGetOpsReportPage(params?: { reportType?: string | null; pageNum?: number; pageSize?: number }) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceOverview.OpsReportRecord>>({
    url: '/governance/overview/ops/reports',
    method: 'get',
    params
  });
}

export function fetchGenerateOpsReport(data: { reportType: string; startDate?: string; endDate?: string }) {
  return request<Api.GovernanceOverview.OpsReportRecord>({
    url: '/governance/overview/ops/reports/generate',
    method: 'post',
    data
  });
}

export function fetchGetOpsReportDetail(reportId: CommonType.IdType) {
  return request<Api.GovernanceOverview.OpsReportRecord>({
    url: `/governance/overview/ops/reports/${reportId}`,
    method: 'get'
  });
}

export function fetchDeleteOpsReport(reportId: CommonType.IdType) {
  return request<void>({
    url: `/governance/overview/ops/reports/${reportId}`,
    method: 'delete'
  });
}

/** 离线多格式导出 GA/DSJ 233 运维报表（XLSX / CSV / JSON / HTML / XML） */
export async function downloadOpsReportFile(
  reportId: CommonType.IdType,
  format: 'XLSX' | 'CSV' | 'JSON' | 'HTML' | 'XML',
  fallbackFilename: string
) {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  const { baseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);
  const url = `${baseURL}/governance/overview/ops/reports/${reportId}/export?format=${encodeURIComponent(format)}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${localStg.get('token') || ''}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID || ''
    }
  });
  if (resp.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  if (!resp.ok) {
    throw new Error(`报表导出失败 (HTTP ${resp.status})`);
  }
  const blob = await resp.blob();
  const ext = format.toLowerCase();
  const fileName = fallbackFilename.endsWith(`.${ext}`) ? fallbackFilename : `${fallbackFilename}.${ext}`;
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(blobUrl);
}

// ==================== 4. 八维运维日志审计与离线导出 ====================

export interface OpsAuditQueryParams {
  moduleKeyword?: string;
  operName?: string;
  businessType?: number | null;
  operIp?: string;
  operLocation?: string;
  status?: number | null;
  days?: number;
  pageNum?: number;
  pageSize?: number;
}

export function fetchGetOpsAudit(params?: OpsAuditQueryParams) {
  return request<Api.GovernanceOverview.OpsAuditResp>({
    url: '/governance/overview/ops/audit',
    method: 'get',
    params
  });
}

/** 离线导出八维运维审计日志（CSV / XLSX / JSON） */
export async function downloadOpsAuditFile(
  params: Omit<OpsAuditQueryParams, 'pageNum' | 'pageSize'>,
  format: 'CSV' | 'XLSX' | 'JSON'
) {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  const { baseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);
  const query = new URLSearchParams();
  if (params.moduleKeyword) query.set('moduleKeyword', params.moduleKeyword);
  if (params.operName) query.set('operName', params.operName);
  if (params.businessType !== undefined && params.businessType !== null) {
    query.set('businessType', String(params.businessType));
  }
  if (params.operIp) query.set('operIp', params.operIp);
  if (params.operLocation) query.set('operLocation', params.operLocation);
  if (params.status !== undefined && params.status !== null) query.set('status', String(params.status));
  query.set('days', String(params.days || 30));
  query.set('format', format);

  const url = `${baseURL}/governance/overview/ops/audit/export?${query.toString()}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${localStg.get('token') || ''}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID || ''
    }
  });
  if (resp.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  if (!resp.ok) {
    throw new Error(`审计日志导出失败 (HTTP ${resp.status})`);
  }
  const blob = await resp.blob();
  const ext = format.toLowerCase();
  const fileName = `tianshu_ops_audit_${params.days || 30}d.${ext}`;
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(blobUrl);
}
