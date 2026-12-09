import { request } from '@/service/request';

/** 获取全平台统一「数据组织分类」树（8大内置一级 + 自定义二级，含子树数据源数与活跃表数） */
export function fetchGetOrgCategoryTree() {
  return request<Api.Metadata.OrgCategory[]>({
    url: '/metadata/org-category/tree',
    method: 'get'
  });
}

/** 新增自定义二级数据组织分类 */
export function fetchCreateOrgCategory(data: Api.Metadata.DatasourceCategoryOperateParams) {
  return request<boolean>({
    url: '/metadata/org-category',
    method: 'post',
    data
  });
}

/** 修改数据组织分类 */
export function fetchUpdateOrgCategory(data: Api.Metadata.DatasourceCategoryOperateParams) {
  return request<boolean>({
    url: '/metadata/org-category',
    method: 'put',
    data
  });
}

/** 删除自定义二级数据组织分类 */
export function fetchDeleteOrgCategory(categoryId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/org-category/${categoryId}`,
    method: 'delete'
  });
}

/** 预演修改数据源数据组织分类或归属模式的影响范围 */
export function fetchPreviewDatasourceOrgCategoryChange(
  dsId: CommonType.IdType,
  params: { categoryId?: CommonType.IdType | null; orgScopeMode?: Api.Metadata.OrgScopeMode }
) {
  return request<Api.Metadata.OrgCategoryDryRun>({
    url: `/metadata/org-category/datasource/${dsId}/preview`,
    method: 'get',
    params: {
      categoryId: params.categoryId ?? undefined,
      orgScopeMode: params.orgScopeMode || 'SINGLE'
    }
  });
}

/** 更新或预演 Schema 级数据组织分类（支持恢复继承与守卫保护） */
export function fetchUpdateSchemaOrgCategory(schemaId: CommonType.IdType, data: Api.Metadata.OrgCategoryUpdateParams) {
  return request<Api.Metadata.OrgCategoryDryRun>({
    url: `/metadata/org-category/schema/${schemaId}`,
    method: 'put',
    data
  });
}

/** 更新单表数据组织分类（支持人工覆写或一键恢复继承上级） */
export function fetchUpdateTableOrgCategory(tableId: CommonType.IdType, data: Api.Metadata.OrgCategoryUpdateParams) {
  return request<Api.Metadata.ResolvedOrgCategory>({
    url: `/metadata/org-category/table/${tableId}`,
    method: 'put',
    data
  });
}

// 兼容导出别名（避免历史页面导入路径断裂）
export const fetchGetDatasourceCategoryTree = fetchGetOrgCategoryTree;
export const fetchCreateDatasourceCategory = fetchCreateOrgCategory;
export const fetchUpdateDatasourceCategory = fetchUpdateOrgCategory;
export const fetchDeleteDatasourceCategory = fetchDeleteOrgCategory;
