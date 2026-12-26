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

// ==================== 4. Phase 2：行内受控编辑与写变更审批单 ====================

export function fetchPreviewInlineDml(data: Api.Workbench.DmlEditPreviewParams) {
  return request<Api.Workbench.DmlEditPreviewResp>({
    url: '/workbench/change/dml/preview',
    method: 'post',
    data
  });
}

export function fetchSubmitChangeTicket(data: Api.Workbench.ChangeTicketSubmitParams) {
  return request<Api.Workbench.ChangeTicket>({
    url: '/workbench/change/tickets',
    method: 'post',
    data
  });
}

export function fetchWorkbenchChangeTickets(params?: {
  status?: string | null;
  ticketType?: string | null;
  dsId?: CommonType.IdType | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Workbench.ChangeTicketPageResp>({
    url: '/workbench/change/tickets',
    method: 'get',
    params
  });
}

export function fetchReviewChangeTicket(
  ticketId: CommonType.IdType,
  data: { approved: boolean; reviewComment?: string }
) {
  return request<Api.Workbench.ChangeTicket>({
    url: `/workbench/change/tickets/${ticketId}/review`,
    method: 'post',
    data
  });
}

export function fetchCancelChangeTicket(ticketId: CommonType.IdType) {
  return request<Api.Workbench.ChangeTicket>({
    url: `/workbench/change/tickets/${ticketId}/cancel`,
    method: 'post'
  });
}

export function fetchExecuteChangeTicket(ticketId: CommonType.IdType) {
  return request<Api.Workbench.ChangeTicket>({
    url: `/workbench/change/tickets/${ticketId}/execute`,
    method: 'post',
    timeout: 65000
  });
}

// ==================== 5. Phase 2：贯标可视化建表与 Schema 结构比对 ====================

export function fetchSuggestDataElements(keyword?: string) {
  return request<Api.Workbench.DataElementSuggest[]>({
    url: '/workbench/design/elements/suggest',
    method: 'get',
    params: keyword ? { keyword } : undefined
  });
}

export function fetchRecommendedPublicFields(orgLayerCode?: string) {
  return request<Api.Workbench.ColumnDesignItem[]>({
    url: '/workbench/design/public-fields',
    method: 'get',
    params: orgLayerCode ? { orgLayerCode } : undefined
  });
}

export function fetchPreviewTableDdl(data: Api.Workbench.TableDesignParams) {
  return request<Api.Workbench.TableDdlPreviewResp>({
    url: '/workbench/design/ddl/preview',
    method: 'post',
    data
  });
}

export function fetchCompareSchemas(data: Api.Workbench.SchemaDiffParams) {
  return request<Api.Workbench.SchemaDiffResp>({
    url: '/workbench/design/schema-diff',
    method: 'post',
    data
  });
}

// ==================== 6. Phase 2：6 维质检批量导入与 SHA-256 对账 ====================

async function postWorkbenchImportMultipart<T>(
  endpoint: string,
  params: {
    dsId: CommonType.IdType;
    dbName?: string;
    schemaName?: string;
    tableName: string;
    mappingJson?: string;
    file: File;
  }
): Promise<T> {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  const { baseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);
  const fd = new FormData();
  fd.append('dsId', String(params.dsId));
  if (params.dbName) fd.append('dbName', params.dbName);
  if (params.schemaName) fd.append('schemaName', params.schemaName);
  fd.append('tableName', params.tableName);
  if (params.mappingJson) fd.append('mappingJson', params.mappingJson);
  fd.append('file', params.file);

  const resp = await fetch(`${baseURL}${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${localStg.get('token') || ''}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID || ''
    },
    body: fd
  });
  if (resp.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  const json = await resp.json().catch(() => null);
  if (!resp.ok || (json && json.code !== 200)) {
    throw new Error(json?.msg || `批量导入请求失败 (HTTP ${resp.status})`);
  }
  return json?.data as T;
}

export function fetchPreviewBatchImport(params: {
  dsId: CommonType.IdType;
  dbName?: string;
  schemaName?: string;
  tableName: string;
  mappingJson?: string;
  file: File;
}) {
  return postWorkbenchImportMultipart<Api.Workbench.ImportPreviewResp>('/workbench/import/preview', params);
}

export function fetchCommitBatchImport(params: {
  dsId: CommonType.IdType;
  dbName?: string;
  schemaName?: string;
  tableName: string;
  mappingJson?: string;
  file: File;
}) {
  return postWorkbenchImportMultipart<Api.Workbench.ImportJob>('/workbench/import/commit', params);
}

export function fetchWorkbenchImportJobs(params?: {
  dsId?: CommonType.IdType | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.Workbench.ImportJob>>({
    url: '/workbench/import/jobs',
    method: 'get',
    params
  });
}

// ==================== 7. Phase 3：ER 实体关系图谱 ====================

export function fetchWorkbenchErGraph(params: {
  dsId?: CommonType.IdType | null;
  schemaName?: string;
  diagramId?: CommonType.IdType | null;
  includeInferred?: boolean;
}) {
  return request<Api.Workbench.ErGraphResp>({
    url: '/workbench/er/graph',
    method: 'get',
    params
  });
}

export function fetchWorkbenchErDiagrams(dsId?: CommonType.IdType | null) {
  return request<Api.Workbench.ErDiagramItem[]>({
    url: '/workbench/er/diagrams',
    method: 'get',
    params: dsId ? { dsId } : undefined
  });
}

export function fetchSaveWorkbenchErDiagram(data: {
  diagramId?: CommonType.IdType | null;
  diagramName: string;
  dsId: CommonType.IdType;
  dbName?: string;
  schemaName?: string;
  scopeType?: Api.Workbench.ScopeType;
  positionsJson?: string;
  virtualEdgesJson?: string;
  hiddenTablesJson?: string;
}) {
  return request<Api.Workbench.ErDiagramItem>({
    url: '/workbench/er/diagrams',
    method: 'post',
    data
  });
}

export function fetchDeleteWorkbenchErDiagram(diagramId: CommonType.IdType) {
  return request<void>({
    url: `/workbench/er/diagrams/${diagramId}`,
    method: 'delete'
  });
}

export function fetchExportWorkbenchErDdl(params: {
  dsId?: CommonType.IdType | null;
  schemaName?: string;
  diagramId?: CommonType.IdType | null;
}) {
  return request<string>({
    url: '/workbench/er/export-ddl',
    method: 'get',
    params
  });
}

// ==================== 8. Phase 3：观者隔离自助 BI 看板 ====================

export function fetchWorkbenchBiDashboards() {
  return request<Api.Workbench.BiDashboard[]>({
    url: '/workbench/bi/dashboards',
    method: 'get'
  });
}

export function fetchSaveWorkbenchBiDashboard(data: {
  dashboardId?: CommonType.IdType | null;
  title: string;
  description?: string;
  scopeType?: Api.Workbench.ScopeType;
  refreshIntervalSec?: number;
  layoutJson?: string;
}) {
  return request<Api.Workbench.BiDashboard>({
    url: '/workbench/bi/dashboards',
    method: 'post',
    data
  });
}

export function fetchDeleteWorkbenchBiDashboard(dashboardId: CommonType.IdType) {
  return request<void>({
    url: `/workbench/bi/dashboards/${dashboardId}`,
    method: 'delete'
  });
}

export function fetchWorkbenchBiCharts(dashboardId: CommonType.IdType) {
  return request<Api.Workbench.BiChart[]>({
    url: `/workbench/bi/dashboards/${dashboardId}/charts`,
    method: 'get'
  });
}

export function fetchSaveWorkbenchBiChart(data: {
  chartId?: CommonType.IdType | null;
  dashboardId: CommonType.IdType;
  title: string;
  chartType: Api.Workbench.BiChartType | string;
  dsId: CommonType.IdType;
  dbName?: string;
  schemaName?: string;
  sqlText: string;
  xField?: string;
  yFields?: string[];
  seriesField?: string;
  colSpan?: number;
  heightPx?: number;
  sortOrder?: number;
  optionsJson?: string;
}) {
  return request<Api.Workbench.BiChart>({
    url: '/workbench/bi/charts',
    method: 'post',
    data
  });
}

export function fetchDeleteWorkbenchBiChart(chartId: CommonType.IdType) {
  return request<void>({
    url: `/workbench/bi/charts/${chartId}`,
    method: 'delete'
  });
}

export function fetchQueryWorkbenchBiChart(chartId: CommonType.IdType) {
  return request<Api.Workbench.BiChartQueryResp>({
    url: `/workbench/bi/charts/${chartId}/query`,
    method: 'post',
    timeout: 60000
  });
}

export function fetchPreviewWorkbenchBiChart(data: {
  dsId: CommonType.IdType;
  dbName?: string;
  schemaName?: string;
  sqlText: string;
  maxRows?: number;
}) {
  return request<Api.Workbench.BiChartQueryResp>({
    url: '/workbench/bi/charts/preview',
    method: 'post',
    data,
    timeout: 60000
  });
}

// ==================== 9. Phase 4：纯内网 AI SQL 副驾、模型纳管与安全审计 ====================

export function fetchWorkbenchAiModels(enabledOnly = false) {
  return request<Api.Workbench.AiModelCfg[]>({
    url: '/workbench/ai/models',
    method: 'get',
    params: { enabledOnly }
  });
}

export function fetchSaveWorkbenchAiModel(data: Api.Workbench.AiModelSaveParams) {
  return request<Api.Workbench.AiModelCfg>({
    url: '/workbench/ai/models',
    method: 'post',
    data
  });
}

export function fetchDeleteWorkbenchAiModel(modelId: CommonType.IdType) {
  return request<void>({
    url: `/workbench/ai/models/${modelId}`,
    method: 'delete'
  });
}

export function fetchTestWorkbenchAiModel(modelId: CommonType.IdType) {
  return request<Api.Workbench.AiModelTestResp>({
    url: `/workbench/ai/models/${modelId}/test`,
    method: 'post',
    timeout: 15000
  });
}

export function fetchWorkbenchAiChat(data: Api.Workbench.AiChatParams) {
  return request<Api.Workbench.AiChatResp>({
    url: '/workbench/ai/chat',
    method: 'post',
    data,
    timeout: 90000
  });
}

export function fetchWorkbenchAiAuditPage(params?: {
  operatorName?: string;
  taskMode?: string | null;
  execStatus?: string | null;
  keyword?: string;
  days?: number;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Workbench.AiAuditPageResp>({
    url: '/workbench/ai/audit/page',
    method: 'get',
    params
  });
}
