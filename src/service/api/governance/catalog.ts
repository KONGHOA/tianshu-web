import { request } from '@/service/request';

// ==================== 1. 编目工作台 ====================

export function fetchGetCatalogWorkbenchSummary() {
  return request<Api.GovernanceCatalog.WorkbenchSummary>({
    url: '/governance/catalog/resources/summary',
    method: 'get'
  });
}

export function fetchGetUncatalogedTables(params: {
  dsId?: CommonType.IdType | null;
  orgLayerCode?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceCatalog.UncatalogedTableItem>>({
    url: '/governance/catalog/resources/uncataloged-tables',
    method: 'get',
    params
  });
}

export function fetchPreCatalogFromTables(tableIds: CommonType.IdType[]) {
  return request<{ createdCount: number; skippedCount: number; createdIds: CommonType.IdType[] }>({
    url: '/governance/catalog/resources/pre-catalog',
    method: 'post',
    data: { tableIds }
  });
}

export function fetchGetCatalogWorkbenchList(params: {
  lifecycleStatus?: string | null;
  orgL1Code?: string | null;
  dsId?: CommonType.IdType | null;
  driftOnly?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceCatalog.CatalogResourceListItem>>({
    url: '/governance/catalog/resources/list',
    method: 'get',
    params
  });
}

export function fetchGetCatalogResourceDetail(resourceId: CommonType.IdType, trackView = false) {
  return request<Api.GovernanceCatalog.CatalogResourceDetail>({
    url: `/governance/catalog/resources/${resourceId}`,
    method: 'get',
    params: { trackView }
  });
}

export function fetchGetCatalogSummaryByTable(tableId: CommonType.IdType) {
  return request<Api.GovernanceCatalog.CatalogTableSummary>({
    url: `/governance/catalog/resources/by-table/${tableId}`,
    method: 'get'
  });
}

export function fetchSaveCatalogResource(data: Api.GovernanceCatalog.CatalogResourceSaveParams) {
  return request<CommonType.IdType>({
    url: '/governance/catalog/resources',
    method: 'post',
    data
  });
}

export function fetchValidateCatalogResource(
  data?: Api.GovernanceCatalog.CatalogResourceSaveParams,
  resourceId?: CommonType.IdType | null
) {
  return request<Api.GovernanceCatalog.VerifyReport>({
    url: '/governance/catalog/resources/validate',
    method: 'post',
    params: resourceId ? { resourceId } : undefined,
    data
  });
}

export function fetchDeleteCatalogDraft(resourceId: CommonType.IdType) {
  return request<void>({
    url: `/governance/catalog/resources/${resourceId}`,
    method: 'delete'
  });
}

// ==================== 2. 六态生命周期审批 ====================

export function fetchGetCatalogOrders(params: {
  orderStatus?: string | null;
  actionType?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceCatalog.CatalogChangeOrder>>({
    url: '/governance/catalog/orders/list',
    method: 'get',
    params
  });
}

export function fetchGetCatalogOrderDetail(orderId: CommonType.IdType) {
  return request<Api.GovernanceCatalog.CatalogChangeOrder>({
    url: `/governance/catalog/orders/${orderId}`,
    method: 'get'
  });
}

export function fetchSubmitCatalogOrder(data: Api.GovernanceCatalog.CatalogOrderSubmitParams) {
  return request<CommonType.IdType>({
    url: '/governance/catalog/orders/submit',
    method: 'post',
    data
  });
}

export function fetchApproveCatalogOrder(orderId: CommonType.IdType, comment?: string) {
  return request<void>({
    url: `/governance/catalog/orders/${orderId}/approve`,
    method: 'post',
    data: { comment: comment || '' }
  });
}

export function fetchRejectCatalogOrder(orderId: CommonType.IdType, comment: string) {
  return request<void>({
    url: `/governance/catalog/orders/${orderId}/reject`,
    method: 'post',
    data: { comment }
  });
}

export function fetchWithdrawCatalogOrder(orderId: CommonType.IdType) {
  return request<void>({
    url: `/governance/catalog/orders/${orderId}/withdraw`,
    method: 'post'
  });
}

// ==================== 3. 数据资源超市 ====================

export function fetchSearchCatalogMarketplace(
  data: Api.GovernanceCatalog.MarketplaceQueryParams,
  params?: { pageNum?: number; pageSize?: number }
) {
  return request<Api.GovernanceCatalog.MarketplaceSearchResult>({
    url: '/governance/catalog/marketplace/search',
    method: 'post',
    params,
    data
  });
}

export function fetchPreviewCatalogSample(resourceId: CommonType.IdType, limit = 10) {
  return request<Api.GovernanceCatalog.SamplePreviewResult>({
    url: `/governance/catalog/marketplace/${resourceId}/sample`,
    method: 'get',
    params: { limit }
  });
}

export function fetchToggleCatalogFavorite(resourceId: CommonType.IdType) {
  return request<{ favorited: boolean; favCount: number }>({
    url: `/governance/catalog/marketplace/${resourceId}/favorite`,
    method: 'post'
  });
}

export function fetchRateCatalogResource(resourceId: CommonType.IdType, score: number, feedback?: string) {
  return request<void>({
    url: `/governance/catalog/marketplace/${resourceId}/rate`,
    method: 'post',
    data: { score, feedback: feedback || '' }
  });
}

// ==================== 4. 活跃目录健康与漂移巡检 ====================

export function fetchRefreshCatalogHealth(dsId?: CommonType.IdType | null) {
  return request<Api.GovernanceCatalog.CatalogRefreshHealthResult>({
    url: '/governance/catalog/resources/refresh-health',
    method: 'post',
    params: dsId ? { dsId } : undefined
  });
}

// ==================== 5. 共享使用申请与审批闭环 ====================

export function fetchGetCatalogApplies(params: {
  applyStatus?: string | null;
  accessChannel?: string | null;
  mineOnly?: boolean;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceCatalog.CatalogApply>>({
    url: '/governance/catalog/applies/list',
    method: 'get',
    params
  });
}

export function fetchGetCatalogApplyDetail(applyId: CommonType.IdType) {
  return request<Api.GovernanceCatalog.CatalogApply>({
    url: `/governance/catalog/applies/${applyId}`,
    method: 'get'
  });
}

export function fetchSubmitCatalogApply(data: Api.GovernanceCatalog.CatalogApplyCreateParams) {
  return request<Api.GovernanceCatalog.CatalogApply>({
    url: '/governance/catalog/applies',
    method: 'post',
    data
  });
}

export function fetchApproveCatalogApply(
  applyId: CommonType.IdType,
  data?: Api.GovernanceCatalog.CatalogApplyReviewParams
) {
  return request<void>({
    url: `/governance/catalog/applies/${applyId}/approve`,
    method: 'post',
    data: data || {}
  });
}

export function fetchRejectCatalogApply(
  applyId: CommonType.IdType,
  data: Api.GovernanceCatalog.CatalogApplyReviewParams
) {
  return request<void>({
    url: `/governance/catalog/applies/${applyId}/reject`,
    method: 'post',
    data
  });
}

export function fetchRevokeCatalogApply(applyId: CommonType.IdType, comment?: string) {
  return request<void>({
    url: `/governance/catalog/applies/${applyId}/revoke`,
    method: 'post',
    data: { comment: comment || '' }
  });
}

// ==================== 6. 目录运营监控驾驶舱 ====================

export function fetchGetCatalogMonitorOverview(days = 30) {
  return request<Api.GovernanceCatalog.CatalogMonitorOverview>({
    url: '/governance/catalog/monitor/overview',
    method: 'get',
    params: { days }
  });
}

// ==================== 7. 三级联动汇聚与离线同步包 ====================

export function fetchGetCatalogSyncSummary() {
  return request<Api.GovernanceCatalog.CatalogSyncSummary>({
    url: '/governance/catalog/sync/summary',
    method: 'get'
  });
}

export function fetchGetCatalogSyncLogs(params: {
  syncStatus?: string | null;
  syncDirection?: string | null;
  actionType?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceCatalog.CatalogSyncLog>>({
    url: '/governance/catalog/sync/list',
    method: 'get',
    params
  });
}

export function fetchTriggerCatalogConverge(data?: { resourceIds?: CommonType.IdType[]; targetNodeCode?: string }) {
  return request<{ enqueuedCount: number; dispatchedCount: number; failedCount: number }>({
    url: '/governance/catalog/sync/converge',
    method: 'post',
    data: data || {}
  });
}

export function fetchRetryCatalogSync(syncId: CommonType.IdType) {
  return request<Api.GovernanceCatalog.CatalogSyncLog>({
    url: `/governance/catalog/sync/${syncId}/retry`,
    method: 'post'
  });
}

export function fetchExportCatalogOfflinePackage(data?: {
  resourceIds?: CommonType.IdType[];
  targetNodeCode?: string;
}) {
  return request<Blob, 'blob'>({
    url: '/governance/catalog/sync/package/export',
    method: 'post',
    data: data || {},
    responseType: 'blob'
  });
}

export function fetchImportCatalogOfflinePackage(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return request<Api.GovernanceCatalog.CatalogSyncImportResult>({
    url: '/governance/catalog/sync/package/import',
    method: 'post',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data', repeatSubmit: false }
  });
}

// ==================== 8. 数据服务资源 M:N 绑定维护 ====================

export function fetchGetCatalogServiceBindings(params: {
  resourceId?: CommonType.IdType | null;
  serviceStatus?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Api.GovernanceCatalog.CatalogServiceBindItem>>({
    url: '/governance/catalog/services/list',
    method: 'get',
    params
  });
}

export function fetchSaveCatalogServiceBinding(data: Api.GovernanceCatalog.CatalogServiceBindParams) {
  return request<CommonType.IdType>({
    url: '/governance/catalog/services',
    method: 'post',
    data
  });
}

export function fetchToggleCatalogServiceStatus(relId: CommonType.IdType, status: '0' | '1') {
  return request<void>({
    url: `/governance/catalog/services/${relId}/status`,
    method: 'put',
    params: { status }
  });
}

export function fetchDeleteCatalogServiceBinding(relId: CommonType.IdType) {
  return request<void>({
    url: `/governance/catalog/services/${relId}`,
    method: 'delete'
  });
}

// ==================== 9. FastExcel 批量编目模板与导入导出 ====================

export function fetchDownloadCatalogExcelTemplate() {
  return request<Blob, 'blob'>({
    url: '/governance/catalog/resources/excel/template',
    method: 'get',
    responseType: 'blob'
  });
}

export function fetchExportCatalogExcel(resourceIds?: CommonType.IdType[]) {
  return request<Blob, 'blob'>({
    url: '/governance/catalog/resources/excel/export',
    method: 'post',
    data: resourceIds || [],
    responseType: 'blob'
  });
}

export function fetchImportCatalogExcel(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return request<Api.GovernanceCatalog.CatalogExcelImportResult>({
    url: '/governance/catalog/resources/excel/import',
    method: 'post',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data', repeatSubmit: false }
  });
}
