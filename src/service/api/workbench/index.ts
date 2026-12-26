import { notifySessionExpired, request } from '@/service/request';
import { localStg } from '@/utils/storage';
import { getServiceBaseURL } from '@/utils/service';

// ==================== 1. SQL 执行、计划、取消与 Schema 补全 ====================

export function fetchWorkbenchSubjectProfile() {
  return request<Api.Workbench.SubjectBrief>({
    url: '/workbench/sql/subject-profile',
    method: 'get'
  });
}

export function fetchWorkbenchSchemaContext(dsId: CommonType.IdType) {
  return request<Api.Workbench.SchemaContextResp>({
    url: `/workbench/sql/schema-context/${dsId}`,
    method: 'get'
  });
}

export function fetchWorkbenchExecuteSql(data: Api.Workbench.SqlExecuteParams) {
  return request<Api.Workbench.SqlExecuteResp>({
    url: '/workbench/sql/execute',
    method: 'post',
    data,
    timeout: 60000
  });
}

export function fetchWorkbenchExplainSql(data: Api.Workbench.SqlExecuteParams) {
  return request<Api.Workbench.SqlExecuteResp>({
    url: '/workbench/sql/explain',
    method: 'post',
    data,
    timeout: 30000
  });
}

export function fetchWorkbenchCancelQuery(queryId: string) {
  return request<boolean>({
    url: `/workbench/sql/cancel/${encodeURIComponent(queryId)}`,
    method: 'post'
  });
}

export function fetchWorkbenchFormatSql(data: { dsType?: string; sql: string }) {
  return request<string>({
    url: '/workbench/sql/format',
    method: 'post',
    data
  });
}

/** 离线导出工作台 SQL 结果集（CSV / XLSX / JSON / INSERT / MARKDOWN / BCP_ZIP） */
export async function downloadWorkbenchExportFile(params: Api.Workbench.SqlExportParams) {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  const { baseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);
  const url = `${baseURL}/workbench/sql/export`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStg.get('token') || ''}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID || ''
    },
    body: JSON.stringify(params)
  });
  if (resp.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  if (!resp.ok) {
    let errText = `结果集导出失败 (HTTP ${resp.status})`;
    try {
      const json = await resp.json();
      if (json?.msg) errText = json.msg;
    } catch {
      // ignore
    }
    throw new Error(errText);
  }
  const blob = await resp.blob();
  const extMap: Record<Api.Workbench.ExportFormat, string> = {
    CSV: 'csv',
    XLSX: 'xlsx',
    JSON: 'json',
    INSERT: 'sql',
    MARKDOWN: 'md',
    BCP_ZIP: 'zip'
  };
  const ext = extMap[params.format] || 'csv';
  const base = params.fileName?.trim() || `tianshu_query_${Date.now()}`;
  const fileName = base.endsWith(`.${ext}`) ? base : `${base}.${ext}`;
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

// ==================== 2. 目录、脚本、置顶与执行历史 ====================

export function fetchWorkbenchFolders(scopeType?: string) {
  return request<Api.Workbench.ScriptFolder[]>({
    url: '/workbench/folders',
    method: 'get',
    params: scopeType ? { scopeType } : undefined
  });
}

export function fetchSaveWorkbenchFolder(data: {
  folderId?: CommonType.IdType | null;
  parentId?: CommonType.IdType;
  folderName: string;
  scopeType?: Api.Workbench.ScopeType;
  sortOrder?: number;
}) {
  return request<Api.Workbench.ScriptFolder>({
    url: '/workbench/folders',
    method: 'post',
    data
  });
}

export function fetchDeleteWorkbenchFolder(folderId: CommonType.IdType) {
  return request<void>({
    url: `/workbench/folders/${folderId}`,
    method: 'delete'
  });
}

export function fetchWorkbenchScripts(params?: {
  scopeType?: string;
  folderId?: CommonType.IdType;
  dsId?: CommonType.IdType;
  keyword?: string;
}) {
  return request<Api.Workbench.ScriptItem[]>({
    url: '/workbench/scripts',
    method: 'get',
    params
  });
}

export function fetchSaveWorkbenchScript(data: {
  scriptId?: CommonType.IdType | null;
  folderId?: CommonType.IdType;
  scriptName: string;
  dsId?: CommonType.IdType | null;
  dbName?: string;
  schemaName?: string;
  sqlContent: string;
  scopeType?: Api.Workbench.ScopeType;
  pinned?: string;
  description?: string;
}) {
  return request<Api.Workbench.ScriptItem>({
    url: '/workbench/scripts',
    method: 'post',
    data
  });
}

export function fetchDeleteWorkbenchScript(scriptId: CommonType.IdType) {
  return request<void>({
    url: `/workbench/scripts/${scriptId}`,
    method: 'delete'
  });
}

export function fetchWorkbenchPins() {
  return request<Api.Workbench.PinnedAsset[]>({
    url: '/workbench/pins',
    method: 'get'
  });
}

export function fetchToggleWorkbenchPin(data: {
  dsId: CommonType.IdType;
  dsName?: string;
  dbName?: string;
  schemaName?: string;
  tableName?: string;
  tableId?: CommonType.IdType | null;
  assetType?: string;
}) {
  return request<boolean>({
    url: '/workbench/pins/toggle',
    method: 'post',
    data
  });
}

export function fetchWorkbenchHistory(params?: {
  dsId?: CommonType.IdType | null;
  execStatus?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.Workbench.SqlAuditLog>>({
    url: '/workbench/history',
    method: 'get',
    params
  });
}

// ==================== 3. 全局八维 SQL 安全审计 ====================

export interface WorkbenchAuditQueryParams {
  operatorName?: string;
  dsId?: CommonType.IdType | null;
  actionType?: string | null;
  execStatus?: string | null;
  clientIp?: string;
  keyword?: string;
  days?: number;
  pageNum?: number;
  pageSize?: number;
}

export function fetchWorkbenchAuditPage(params?: WorkbenchAuditQueryParams) {
  return request<Api.Workbench.AuditOverviewResp>({
    url: '/workbench/audit/page',
    method: 'get',
    params
  });
}

export async function downloadWorkbenchAuditFile(
  params: Omit<WorkbenchAuditQueryParams, 'pageNum' | 'pageSize'>,
  format: 'CSV' | 'XLSX' | 'JSON'
) {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  const { baseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);
  const query = new URLSearchParams();
  if (params.operatorName) query.set('operatorName', params.operatorName);
  if (params.dsId) query.set('dsId', String(params.dsId));
  if (params.actionType) query.set('actionType', params.actionType);
  if (params.execStatus) query.set('execStatus', params.execStatus);
  if (params.clientIp) query.set('clientIp', params.clientIp);
  if (params.keyword) query.set('keyword', params.keyword);
  query.set('days', String(params.days || 30));
  query.set('format', format);

  const resp = await fetch(`${baseURL}/workbench/audit/export?${query.toString()}`, {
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
    throw new Error(`SQL 审计日志导出失败 (HTTP ${resp.status})`);
  }
  const blob = await resp.blob();
  const ext = format.toLowerCase();
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `tianshu_wb_sql_audit_${params.days || 30}d.${ext}`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(blobUrl);
}
