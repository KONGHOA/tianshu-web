import { request } from '@/service/request';

/** 获取全部支持及规划的数据源类型与动态表单 Schema */
export function fetchGetDatasourceTypes() {
  return request<Api.Metadata.DatasourceTypeMeta[]>({
    url: '/metadata/datasource/types',
    method: 'get'
  });
}

/** 获取数据源管理统计概览 */
export function fetchGetDatasourceStats() {
  return request<Api.Metadata.DatasourceStats>({
    url: '/metadata/datasource/stats',
    method: 'get'
  });
}

/** 分页查询数据源列表 */
export function fetchGetDatasourceList(params?: Api.Metadata.DatasourceSearchParams) {
  return request<Api.Metadata.DatasourceList>({
    url: '/metadata/datasource/list',
    method: 'get',
    params
  });
}

/** 获取数据源详情（密钥脱敏） */
export function fetchGetDatasourceDetail(dsId: CommonType.IdType) {
  return request<Api.Metadata.Datasource>({
    url: `/metadata/datasource/${dsId}`,
    method: 'get'
  });
}

/** 分步短路连接测试 */
export function fetchTestDatasourceConnection(data: Api.Metadata.DatasourceTestParams) {
  return request<Api.Metadata.TestConnectionResult>({
    url: '/metadata/datasource/test-connection',
    method: 'post',
    data
  });
}

/** 立即对全部启用数据源并发执行一次轻量探活 */
export function fetchProbeAllDatasources() {
  return request<Api.Metadata.DatasourceProbeAllResult>({
    url: '/metadata/datasource/probe-all',
    method: 'post'
  });
}

/** 新增数据源 */
export function fetchCreateDatasource(data: Api.Metadata.DatasourceOperateParams) {
  return request<CommonType.IdType>({
    url: '/metadata/datasource',
    method: 'post',
    data
  });
}

/** 修改数据源 */
export function fetchUpdateDatasource(data: Api.Metadata.DatasourceOperateParams) {
  return request<boolean>({
    url: '/metadata/datasource',
    method: 'put',
    data
  });
}

/** 启停数据源 */
export function fetchChangeDatasourceStatus(dsId: CommonType.IdType, status: Api.Common.EnableStatus) {
  return request<boolean>({
    url: '/metadata/datasource/changeStatus',
    method: 'put',
    data: { dsId, status }
  });
}

/** 删除前全域引用影响面预检 */
export function fetchInspectDatasourceReferences(dsId: CommonType.IdType) {
  return request<Api.Metadata.DatasourceReferenceSummary>({
    url: `/metadata/datasource/${dsId}/references`,
    method: 'get'
  });
}

/** 批量删除数据源（存在引用时须传 force=true 且提供完整 confirmName） */
export function fetchBatchDeleteDatasource(
  dsIds: CommonType.IdType[],
  params?: { force?: boolean; confirmName?: string }
) {
  return request<boolean>({
    url: `/metadata/datasource/${dsIds.join(',')}`,
    method: 'delete',
    params
  });
}

/** 查询数据源回收站 */
export function fetchListDatasourceRecycleBin() {
  return request<Api.Metadata.Datasource[]>({
    url: '/metadata/datasource/recycle-bin',
    method: 'get'
  });
}

/** 从回收站一键还原数据源 */
export function fetchRestoreDatasource(dsId: CommonType.IdType) {
  return request<Api.Metadata.Datasource>({
    url: `/metadata/datasource/${dsId}/restore`,
    method: 'put'
  });
}

/** 孤儿元数据巡检 */
export function fetchListOrphanTableAudit() {
  return request<Api.Metadata.OrphanTableAuditItem[]>({
    url: '/metadata/datasource/orphan-audit',
    method: 'get'
  });
}
