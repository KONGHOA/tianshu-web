import { request } from '@/service/request';

/** 全平台元数据联合检索与字段反查（6 级词法排序 + 8 维自排除分面） */
export function fetchGlobalSearchTables(data: Api.Metadata.GlobalSearchQueryParams) {
  return request<Api.Metadata.GlobalSearchResult>({
    url: '/metadata/search/tables',
    method: 'post',
    data
  });
}
