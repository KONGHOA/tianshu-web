import { request } from '@/service/request';

/** 分页查询来源应用系统（GADSJ 234） */
export function fetchGetApplicationList(params?: Api.Metadata.ApplicationSearchParams) {
  return request<Api.Metadata.ApplicationList>({
    url: '/metadata/application/list',
    method: 'get',
    params
  });
}

/** 获取来源应用系统下拉选项 */
export function fetchGetApplicationOptions() {
  return request<Api.Metadata.Application[]>({
    url: '/metadata/application/options',
    method: 'get'
  });
}

/** 获取来源应用系统详情 */
export function fetchGetApplicationDetail(appId: CommonType.IdType) {
  return request<Api.Metadata.Application>({
    url: `/metadata/application/${appId}`,
    method: 'get'
  });
}

/** 新增来源应用系统 */
export function fetchCreateApplication(data: Api.Metadata.ApplicationOperateParams) {
  return request<boolean>({
    url: '/metadata/application',
    method: 'post',
    data
  });
}

/** 修改来源应用系统 */
export function fetchUpdateApplication(data: Api.Metadata.ApplicationOperateParams) {
  return request<boolean>({
    url: '/metadata/application',
    method: 'put',
    data
  });
}

/** 批量删除来源应用系统 */
export function fetchBatchDeleteApplication(appIds: CommonType.IdType[]) {
  return request<boolean>({
    url: `/metadata/application/${appIds.join(',')}`,
    method: 'delete'
  });
}
