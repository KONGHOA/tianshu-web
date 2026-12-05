import { request } from '@/service/request';

/** 触发单表全量精确数据探查（默认全表扫描，支持选列与分区裁剪） */
export function fetchTriggerTableProfile(data: Api.Metadata.ProfileTriggerParams) {
  return request<Api.Metadata.ProfileExecution>({
    url: '/metadata/profile/trigger',
    method: 'post',
    data
  });
}

/** 查询单次数据探查执行实时状态与进度 */
export function fetchGetProfileExecution(execId: CommonType.IdType) {
  return request<Api.Metadata.ProfileExecution>({
    url: `/metadata/profile/execution/${execId}`,
    method: 'get'
  });
}

/** 中止正在运行的数据探查任务 */
export function fetchCancelProfileExecution(execId: CommonType.IdType) {
  return request<void>({
    url: `/metadata/profile/execution/${execId}/cancel`,
    method: 'post'
  });
}

/** 获取表级最新数据探查画像总览与全部列指标 */
export function fetchGetTableProfile(tableId: CommonType.IdType, params?: { maskSensitiveTopN?: boolean }) {
  return request<Api.Metadata.TableProfileOverview>({
    url: `/metadata/profile/table/${tableId}`,
    method: 'get',
    params
  });
}

/** 获取单列近 N 日历史探查快照（兼容保留） */
export function fetchGetColumnProfileHistory(columnId: CommonType.IdType, days = 30) {
  return request<Api.Metadata.ColumnHistoryPoint[]>({
    url: `/metadata/profile/column/${columnId}/history`,
    method: 'get',
    params: { days }
  });
}

/** 一键采纳 210 命名实体识别对应的 231 建议（兼容保留） */
export function fetchApplyNerSuggestions(tableId: CommonType.IdType, data?: Api.Metadata.ApplyNerSuggestionParams) {
  return request<number>({
    url: `/metadata/profile/table/${tableId}/apply-ner-suggestions`,
    method: 'post',
    data: data || {}
  });
}

/** 分页查询数据探查执行流水 */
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

/** 查询单表定时探查任务配置 */
export function fetchGetTableProfileTask(tableId: CommonType.IdType) {
  return request<Api.Metadata.ProfileTask>({
    url: `/metadata/profile/task/table/${tableId}`,
    method: 'get'
  });
}

/** 保存或启停单表定时探查任务配置 */
export function fetchSaveTableProfileTask(data: Api.Metadata.ProfileTaskOperateParams) {
  return request<Api.Metadata.ProfileTask>({
    url: '/metadata/profile/task',
    method: 'put',
    data
  });
}

/** 实时动态脱敏样例预览（硬性 LIMIT <= 50，查询时逐值实时内容脱敏） */
export function fetchPreviewTableSample(tableId: CommonType.IdType, data?: Api.Metadata.SamplePreviewParams) {
  return request<Api.Metadata.SamplePreviewResult>({
    url: `/metadata/profile/table/${tableId}/sample`,
    method: 'post',
    data: data || { limit: 20 }
  });
}
