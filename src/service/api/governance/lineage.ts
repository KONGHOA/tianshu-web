import { request } from '@/service/request';

/** 查询单表/单实体上下游血缘图谱 */
export function fetchGetLineageGraph(params: {
  tableId?: CommonType.IdType | null;
  fqn?: string;
  upstreamDepth?: number;
  downstreamDepth?: number;
  edgeCategory?: string;
  includeColumns?: boolean;
}) {
  return request<Api.Governance.LineageGraph>({
    url: '/governance/lineage/graph',
    method: 'get',
    params: {
      ...params,
      tableId: params.tableId || undefined,
      fqn: params.fqn || undefined
    }
  });
}

/** 变更影响分析与上游溯源列表（表级/字段级） */
export function fetchAnalyzeLineageImpact(data: Api.Governance.LineageImpactQueryParams) {
  return request<Api.Governance.LineageImpactItem[]>({
    url: '/governance/lineage/impact',
    method: 'post',
    data
  });
}

/** 导出变更影响评估 CSV 报告（Blob） */
export function fetchExportLineageImpactCsv(data: Api.Governance.LineageImpactQueryParams) {
  return request<Blob, 'blob'>({
    url: '/governance/lineage/impact/export',
    method: 'post',
    data,
    responseType: 'blob'
  });
}

/** 手工新增或更新血缘边 */
export function fetchSaveLineageEdge(data: Api.Governance.LineageEdgeSaveParams) {
  return request<Api.Governance.LineageEdge>({
    url: '/governance/lineage/edge',
    method: 'post',
    data
  });
}

/** 删除指定血缘边 */
export function fetchDeleteLineageEdge(edgeId: CommonType.IdType) {
  return request<void>({
    url: `/governance/lineage/edge/${edgeId}`,
    method: 'delete'
  });
}

/** 获取数据血缘总览 KPI 与库层分布态势 */
export function fetchGetLineageOverview() {
  return request<Api.Governance.LineageOverview>({
    url: '/governance/lineage/overview',
    method: 'get'
  });
}

/** 获取 4 视角宏观聚合血缘拓扑 */
export function fetchGetLineageMacroGraph(lens: Api.Governance.LineageMacroLens = 'ORG_LAYER') {
  return request<Api.Governance.LineageMacroGraph>({
    url: '/governance/lineage/macro',
    method: 'get',
    params: { lens }
  });
}

/** 全域血缘资产多维分页检索 */
export function fetchPageLineageCatalog(params: {
  dsId?: CommonType.IdType | null;
  orgLayerCode?: string | null;
  keyword?: string;
  coverageFilter?: string | null;
  sourceType?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Governance.LineageCatalogList>({
    url: '/governance/lineage/catalog',
    method: 'get',
    params: {
      ...params,
      dsId: params.dsId || undefined,
      orgLayerCode: params.orgLayerCode || undefined,
      coverageFilter: params.coverageFilter || undefined,
      sourceType: params.sourceType || undefined,
      keyword: params.keyword || undefined
    }
  });
}

/** SQL 脚本在线解析（支持预览与落库） */
export function fetchParseLineageSql(data: Api.Governance.LineageSqlParseParams) {
  return request<Api.Governance.LineageSqlPreview>({
    url: '/governance/lineage/parse/sql',
    method: 'post',
    data
  });
}

/** 批量或单视图 DDL 自动血缘解析 */
export function fetchParseLineageViews(data?: { dsId?: CommonType.IdType | null; tableId?: CommonType.IdType | null }) {
  return request<Api.Governance.LineageParseJob>({
    url: '/governance/lineage/parse/views',
    method: 'post',
    data: data || {}
  });
}

/** 分页查询血缘解析流水 */
export function fetchPageLineageParseJobs(params?: { pageNum?: number; pageSize?: number }) {
  return request<Api.Governance.LineageParseJobList>({
    url: '/governance/lineage/parse/jobs',
    method: 'get',
    params
  });
}

/** 执行全域 GADSJ 231 血缘安全传播合规扫描 */
export function fetchScanLineageSecurityAlerts() {
  return request<{ detectedCount: number }>({
    url: '/governance/lineage/security/scan',
    method: 'post'
  });
}

/** 分页查询 231 安全传播预警台账 */
export function fetchPageLineageSecurityAlerts(params?: {
  riskType?: string | null;
  handleStatus?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Governance.LineageSecurityAlertList>({
    url: '/governance/lineage/security/alerts',
    method: 'get',
    params: {
      ...params,
      riskType: params?.riskType || undefined,
      handleStatus: params?.handleStatus || undefined,
      keyword: params?.keyword || undefined
    }
  });
}

/** 处理 231 血缘安全预警 */
export function fetchHandleLineageSecurityAlert(
  alertId: CommonType.IdType,
  data: Api.Governance.LineageAlertHandleParams
) {
  return request<void>({
    url: `/governance/lineage/security/alerts/${alertId}/handle`,
    method: 'put',
    data
  });
}

/** 更新表的公安数据组织库层编码（传空字符串清除表级覆写并恢复继承 Schema/自动推断） */
export function fetchUpdateTableOrgLayer(tableId: CommonType.IdType, orgLayerCode: string) {
  return request<void>({
    url: `/governance/lineage/table/${tableId}/org-layer`,
    method: 'put',
    params: { orgLayerCode }
  });
}

/** 按 Schema 标注公安数据组织库层（所属表及后续新增表自动继承） */
export function fetchUpdateSchemaOrgLayer(
  schemaId: CommonType.IdType,
  orgLayerCode: string,
  resetTableOverrides = false
) {
  return request<{ affectedTables: number }>({
    url: `/governance/lineage/schema/${schemaId}/org-layer`,
    method: 'put',
    params: { orgLayerCode, resetTableOverrides }
  });
}

/** 检索可选血缘实体节点（表/视图/234应用） */
export function fetchSearchLineageEntities(params: {
  entityType?: string;
  keyword?: string;
  dsId?: CommonType.IdType | null;
}) {
  return request<Api.Governance.LineageNode[]>({
    url: '/governance/lineage/entities/search',
    method: 'get',
    params: {
      entityType: params.entityType || 'TABLE',
      keyword: params.keyword || undefined,
      dsId: params.dsId || undefined
    }
  });
}
