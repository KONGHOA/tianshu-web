import { request } from '@/service/request';

/** 资产树第 1 层：数据源列表 */
export function fetchTreeDatasources() {
  return request<Api.Metadata.CatalogTreeNode[]>({
    url: '/metadata/catalog/tree/datasources',
    method: 'get'
  });
}

/** 资产树第 2 层：指定数据源下活跃数据库列表 */
export function fetchTreeDatabases(dsId: CommonType.IdType) {
  return request<Api.Metadata.CatalogTreeNode[]>({
    url: `/metadata/catalog/tree/databases/${dsId}`,
    method: 'get'
  });
}

/** 资产树第 3 层：指定数据库下活跃 Schema 列表 */
export function fetchTreeSchemas(dbId: CommonType.IdType) {
  return request<Api.Metadata.CatalogTreeNode[]>({
    url: `/metadata/catalog/tree/schemas/${dbId}`,
    method: 'get'
  });
}

/** 资产树第 4 层：指定 Schema 下活跃表/视图列表 */
export function fetchTreeTables(schemaId: CommonType.IdType) {
  return request<Api.Metadata.CatalogTreeNode[]>({
    url: `/metadata/catalog/tree/tables/${schemaId}`,
    method: 'get'
  });
}

/** 全局快速检索表资产 */
export function fetchSearchCatalogTables(keyword: string, dsId?: CommonType.IdType | null) {
  return request<Api.Metadata.CatalogTreeNode[]>({
    url: '/metadata/catalog/tree/search',
    method: 'get',
    params: { keyword, dsId: dsId || undefined }
  });
}

/** 分层列表：查询数据源下全部活跃数据库及聚合规模信息 */
export function fetchCatalogDatabases(dsId: CommonType.IdType, keyword?: string) {
  return request<Api.Metadata.MetaDatabaseItem[]>({
    url: '/metadata/catalog/databases',
    method: 'get',
    params: { dsId, keyword: keyword || undefined }
  });
}

/** 分层列表：查询数据源或数据库下全部活跃 Schema 及聚合规模信息 */
export function fetchCatalogSchemas(params: {
  dsId?: CommonType.IdType | null;
  dbId?: CommonType.IdType | null;
  keyword?: string;
}) {
  return request<Api.Metadata.MetaSchemaItem[]>({
    url: '/metadata/catalog/schemas',
    method: 'get',
    params: {
      dsId: params.dsId || undefined,
      dbId: params.dbId || undefined,
      keyword: params.keyword || undefined
    }
  });
}

/** 分层列表：分页查询指定作用域下全部活跃表与视图的完整元数据 */
export function fetchCatalogTables(params: Api.Metadata.MetaTablePageQueryParams) {
  return request<Api.Metadata.MetaTableList>({
    url: '/metadata/catalog/tables',
    method: 'get',
    params
  });
}

/** 获取表完整双轨详情（含列字典与标签） */
export function fetchGetTableDetail(tableId: CommonType.IdType) {
  return request<Api.Metadata.MetaTableDetail>({
    url: `/metadata/catalog/table/${tableId}`,
    method: 'get'
  });
}

/** 获取表/视图 DDL 建表语句（源库实时优先 + 元数据离线兜底，支持 SOURCE / GOVERNED 注释口径） */
export function fetchGetTableDdl(tableId: CommonType.IdType, commentMode: Api.Metadata.DdlCommentMode = 'SOURCE') {
  return request<Api.Metadata.TableDdlResult>({
    url: `/metadata/catalog/table/${tableId}/ddl`,
    method: 'get',
    params: { commentMode }
  });
}

/** 更新表级人工治理轨 */
export function fetchUpdateTableGovernance(
  tableId: CommonType.IdType,
  data: Api.Metadata.TableGovernanceOperateParams
) {
  return request<boolean>({
    url: `/metadata/catalog/table/${tableId}/governance`,
    method: 'put',
    data
  });
}

/** 一键采纳表级最新物理注释 */
export function fetchAdoptTableSourceComment(tableId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/catalog/table/${tableId}/adopt-source-comment`,
    method: 'post'
  });
}

/** 更新字段级人工治理与 231/201 贯标信息 */
export function fetchUpdateColumnGovernance(
  columnId: CommonType.IdType,
  data: Api.Metadata.ColumnGovernanceOperateParams
) {
  return request<boolean>({
    url: `/metadata/catalog/column/${columnId}/governance`,
    method: 'put',
    data
  });
}

/** 一键采纳字段级最新物理注释 */
export function fetchAdoptColumnSourceComment(columnId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/catalog/column/${columnId}/adopt-source-comment`,
    method: 'post'
  });
}

/** 更新表统一注释与业务含义 */
export function fetchUpdateTableComment(tableId: CommonType.IdType, comment: string) {
  return request<boolean>({
    url: `/metadata/catalog/table/${tableId}/comment`,
    method: 'put',
    data: { comment }
  });
}

/** 一键还原表注释为数据库物理原注释 */
export function fetchResetTableComment(tableId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/catalog/table/${tableId}/reset-comment`,
    method: 'post'
  });
}

/** 保留当前表注释并消除源库物理注释变动提醒 */
export function fetchAckTableSourceComment(tableId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/catalog/table/${tableId}/ack-source-comment`,
    method: 'post'
  });
}

/** 更新字段统一注释与业务含义 */
export function fetchUpdateColumnComment(columnId: CommonType.IdType, comment: string) {
  return request<boolean>({
    url: `/metadata/catalog/column/${columnId}/comment`,
    method: 'put',
    data: { comment }
  });
}

/** 一键还原字段注释为数据库物理原注释 */
export function fetchResetColumnComment(columnId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/catalog/column/${columnId}/reset-comment`,
    method: 'post'
  });
}

/** 保留当前字段注释并消除源库物理注释变动提醒 */
export function fetchAckColumnSourceComment(columnId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/catalog/column/${columnId}/ack-source-comment`,
    method: 'post'
  });
}

/** 更新表独立业务含义 */
export function fetchUpdateTableBusinessMeaning(tableId: CommonType.IdType, businessMeaning: string) {
  return request<boolean>({
    url: `/metadata/catalog/table/${tableId}/business-meaning`,
    method: 'put',
    data: { businessMeaning }
  });
}

/** 更新字段独立业务含义 */
export function fetchUpdateColumnBusinessMeaning(columnId: CommonType.IdType, businessMeaning: string) {
  return request<boolean>({
    url: `/metadata/catalog/column/${columnId}/business-meaning`,
    method: 'put',
    data: { businessMeaning }
  });
}

/** 批量导入单表字段注释（2列：字段名、字段注释） */
export function fetchImportTableColumnComments(tableId: CommonType.IdType, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return request<Api.Metadata.ColumnCommentImportResult>({
    url: `/metadata/catalog/table/${tableId}/columns/import-comments`,
    method: 'post',
    data: formData,
    headers: { repeatSubmit: false }
  });
}

/** Schema 级跨表批量导入表与字段注释（4列：表名、表注释、字段名、字段注释） */
export function fetchImportSchemaColumnComments(schemaId: CommonType.IdType, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return request<Api.Metadata.ColumnCommentImportResult>({
    url: `/metadata/catalog/schema/${schemaId}/columns/import-comments`,
    method: 'post',
    data: formData,
    headers: { repeatSubmit: false }
  });
}

/** 获取表结构 Major.Minor 版本历史时间轴 */
export function fetchGetTableVersions(tableId: CommonType.IdType) {
  return request<Api.Metadata.MetaTableVersion[]>({
    url: `/metadata/catalog/table/${tableId}/versions`,
    method: 'get'
  });
}

/** 对比表结构任意两版本快照并排 Diff */
export function fetchDiffTableVersions(tableId: CommonType.IdType, fromId: CommonType.IdType, toId: CommonType.IdType) {
  return request<Api.Metadata.MetaVersionDiff>({
    url: `/metadata/catalog/table/${tableId}/versions/diff`,
    method: 'get',
    params: { fromId, toId }
  });
}

/** 分页查询结构变更历史 */
export function fetchGetSchemaChanges(params?: Api.Metadata.SchemaChangeSearchParams) {
  return request<Api.Metadata.SchemaChangeList>({
    url: '/metadata/catalog/changes',
    method: 'get',
    params
  });
}

/** 获取整库/数据源每日数据量态势、活表率、TOP10 活跃增长表与波动异常表 */
export function fetchGetDatasourceVolume(
  dsId: CommonType.IdType,
  params?: { dbId?: CommonType.IdType | null; days?: number }
) {
  return request<Api.Metadata.DatasourceVolumeTrend>({
    url: `/metadata/catalog/volume/datasource/${dsId}`,
    method: 'get',
    params: {
      dbId: params?.dbId || undefined,
      days: params?.days ?? 30
    }
  });
}

/** 获取单表每日数据量变化趋势 */
export function fetchGetTableVolume(tableId: CommonType.IdType, days = 30) {
  return request<Api.Metadata.TableVolumeTrend>({
    url: `/metadata/catalog/volume/table/${tableId}`,
    method: 'get',
    params: { days }
  });
}
