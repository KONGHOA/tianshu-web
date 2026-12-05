import { request } from '@/service/request';

/** 手动触发数据源元数据同步 */
export function fetchTriggerMetadataSync(data: Api.Metadata.SyncTriggerParams) {
  return request<Api.Metadata.SyncExecution>({
    url: '/metadata/sync/trigger',
    method: 'post',
    data
  });
}

/** 获取数据源定时同步调度任务配置 */
export function fetchGetSyncTask(dsId: CommonType.IdType) {
  return request<Api.Metadata.SyncTask>({
    url: `/metadata/sync/task/${dsId}`,
    method: 'get'
  });
}

/** 保存或启停数据源定时同步任务 */
export function fetchSaveSyncTask(data: Api.Metadata.SyncTaskOperateParams) {
  return request<Api.Metadata.SyncTask>({
    url: '/metadata/sync/task',
    method: 'put',
    data
  });
}

/** 分页查询同步执行流水 */
export function fetchGetSyncExecutions(params?: Api.Metadata.SyncExecutionSearchParams) {
  return request<Api.Metadata.SyncExecutionList>({
    url: '/metadata/sync/executions',
    method: 'get',
    params
  });
}

/** 查询单次同步执行详情 */
export function fetchGetSyncExecutionDetail(execId: CommonType.IdType) {
  return request<Api.Metadata.SyncExecution>({
    url: `/metadata/sync/executions/${execId}`,
    method: 'get'
  });
}
