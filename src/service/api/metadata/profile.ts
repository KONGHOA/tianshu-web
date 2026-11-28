import { request } from '@/service/request';

/** 触发单表 GADSJ 210 数据探查 */
export function fetchTriggerTableProfile(data: Api.Metadata.ProfileTriggerParams) {
  return request<Api.Metadata.ProfileExecution>({
    url: '/metadata/profile/trigger',
    method: 'post',
    data
  });
}

/** 获取表级最新 210 数据探查画像总览与全部列指标 */
export function fetchGetTableProfile(tableId: CommonType.IdType) {
  return request<Api.Metadata.TableProfileOverview>({
    url: `/metadata/profile/table/${tableId}`,
    method: 'get'
  });
}

/** 获取单列近 N 日历史空值率与唯一率趋势 */
export function fetchGetColumnProfileHistory(columnId: CommonType.IdType, days = 30) {
  return request<Api.Metadata.ColumnHistoryPoint[]>({
    url: `/metadata/profile/column/${columnId}/history`,
    method: 'get',
    params: { days }
  });
}

/** 一键采纳 210 命名实体识别对应的 231 敏感分类分级建议 */
export function fetchApplyNerSuggestions(tableId: CommonType.IdType, data?: Api.Metadata.ApplyNerSuggestionParams) {
  return request<number>({
    url: `/metadata/profile/table/${tableId}/apply-ner-suggestions`,
    method: 'post',
    data: data || {}
  });
}

/** 分页查询 210 数据探查执行流水 */
export function fetchGetProfileExecutions(params?: {
  tableId?: CommonType.IdType;
  dsId?: CommonType.IdType;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Metadata.ProfileExecutionList>({
    url: '/metadata/profile/executions',
    method: 'get',
    params
  });
}

/** 实时动态脱敏样例预览（硬性 LIMIT <= 50） */
export function fetchPreviewTableSample(tableId: CommonType.IdType, data?: Api.Metadata.SamplePreviewParams) {
  return request<Api.Metadata.SamplePreviewResult>({
    url: `/metadata/profile/table/${tableId}/sample`,
    method: 'post',
    data: data || { limit: 20 }
  });
}
