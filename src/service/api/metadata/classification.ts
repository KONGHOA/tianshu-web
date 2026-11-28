import { request } from '@/service/request';

// ==================== 210 公安实体规则库 ====================

/** 查询公安实体识别规则列表 */
export function fetchGetClassificationRuleList(params?: Api.Metadata.ClassificationRuleQueryParams) {
  return request<Api.Metadata.ClassificationRule[]>({
    url: '/metadata/classification/rule/list',
    method: 'get',
    params
  });
}

/** 获取全部内置真校验器插件清单 */
export function fetchGetClassificationValidators() {
  return request<Api.Metadata.EntityValidatorMeta[]>({
    url: '/metadata/classification/rule/validators',
    method: 'get'
  });
}

/** 新增自定义公安实体识别规则 */
export function fetchCreateClassificationRule(data: Api.Metadata.ClassificationRuleOperateParams) {
  return request<CommonType.IdType>({
    url: '/metadata/classification/rule',
    method: 'post',
    data
  });
}

/** 修改公安实体识别规则 */
export function fetchUpdateClassificationRule(data: Api.Metadata.ClassificationRuleOperateParams) {
  return request<void>({
    url: '/metadata/classification/rule',
    method: 'put',
    data
  });
}

/** 启停公安实体识别规则 */
export function fetchToggleClassificationRule(ruleId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/metadata/classification/rule/${ruleId}/enabled/${enabled}`,
    method: 'put'
  });
}

/** 删除自定义公安实体规则 */
export function fetchDeleteClassificationRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/metadata/classification/rule/${ruleId}`,
    method: 'delete'
  });
}

/** 在线规则沙箱试算 */
export function fetchTestClassificationRule(data: Api.Metadata.ClassificationRuleTestParams) {
  return request<Api.Metadata.ClassificationRuleTestResult>({
    url: '/metadata/classification/rule/test',
    method: 'post',
    data
  });
}

// ==================== 独立实体识别扫描与 231 分级审核 ====================

/** 触发实体识别扫描（SAMPLE 抽样或 META_ONLY 零扫表） */
export function fetchTriggerClassificationScan(data: Api.Metadata.ClassificationScanParams) {
  return request<Api.Metadata.ClassificationExecution>({
    url: '/metadata/classification/scan',
    method: 'post',
    data
  });
}

/** 查询单次扫描执行实时状态与进度 */
export function fetchGetClassificationExecution(execId: CommonType.IdType) {
  return request<Api.Metadata.ClassificationExecution>({
    url: `/metadata/classification/execution/${execId}`,
    method: 'get'
  });
}

/** 中止正在运行的实体识别扫描任务 */
export function fetchCancelClassificationExecution(execId: CommonType.IdType) {
  return request<void>({
    url: `/metadata/classification/execution/${execId}/cancel`,
    method: 'post'
  });
}

/** 分页查询实体识别扫描执行流水 */
export function fetchGetClassificationExecutions(params?: {
  dsId?: CommonType.IdType | null;
  tableId?: CommonType.IdType | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Metadata.ClassificationExecutionList>({
    url: '/metadata/classification/executions',
    method: 'get',
    params
  });
}

/** 分页查询实体识别结论与待审核 231 建议 */
export function fetchGetClassificationResults(params?: Api.Metadata.ClassificationResultQueryParams) {
  return request<Api.Metadata.ClassificationResultList>({
    url: '/metadata/classification/results',
    method: 'get',
    params
  });
}

/** 查询单表全部实体识别结论与 231 建议 */
export function fetchGetTableClassificationResults(tableId: CommonType.IdType) {
  return request<Api.Metadata.ClassificationResult[]>({
    url: `/metadata/classification/table/${tableId}/results`,
    method: 'get'
  });
}

/** 批量审核 231 分级建议（ACCEPT / IGNORE / RESET） */
export function fetchReviewClassificationResults(data: Api.Metadata.ClassificationReviewParams) {
  return request<number>({
    url: '/metadata/classification/review',
    method: 'post',
    data
  });
}
