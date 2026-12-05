import { request } from '@/service/request';

/** 获取数据源分类树 */
export function fetchGetDatasourceCategoryTree() {
  return request<Api.Metadata.DatasourceCategory[]>({
    url: '/metadata/category/tree',
    method: 'get'
  });
}

/** 新增数据源分类 */
export function fetchCreateDatasourceCategory(data: Api.Metadata.DatasourceCategoryOperateParams) {
  return request<boolean>({
    url: '/metadata/category',
    method: 'post',
    data
  });
}

/** 修改数据源分类 */
export function fetchUpdateDatasourceCategory(data: Api.Metadata.DatasourceCategoryOperateParams) {
  return request<boolean>({
    url: '/metadata/category',
    method: 'put',
    data
  });
}

/** 删除数据源分类 */
export function fetchDeleteDatasourceCategory(categoryId: CommonType.IdType) {
  return request<boolean>({
    url: `/metadata/category/${categoryId}`,
    method: 'delete'
  });
}
