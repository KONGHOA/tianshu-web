import { request } from '@/service/request';

// ==================== 1. 敏感字段识别规则库 ====================

export function fetchGetClassificationRuleList(params?: Api.Metadata.ClassificationRuleQueryParams) {
  return request<Api.Metadata.ClassificationRule[]>({
    url: '/governance/classification/rule/list',
    method: 'get',
    params
  });
}

export function fetchGetClassificationValidators() {
  return request<Api.Metadata.EntityValidatorMeta[]>({
    url: '/governance/classification/rule/validators',
    method: 'get'
  });
}

export function fetchCreateClassificationRule(data: Api.Metadata.ClassificationRuleOperateParams) {
  return request<CommonType.IdType>({
    url: '/governance/classification/rule',
    method: 'post',
    data
  });
}

export function fetchUpdateClassificationRule(data: Api.Metadata.ClassificationRuleOperateParams) {
  return request<void>({
    url: '/governance/classification/rule',
    method: 'put',
    data
  });
}

export function fetchToggleClassificationRule(ruleId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/classification/rule/${ruleId}/enabled/${enabled}`,
    method: 'put'
  });
}

export function fetchDeleteClassificationRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/rule/${ruleId}`,
    method: 'delete'
  });
}

export function fetchTestClassificationRule(data: Api.Metadata.ClassificationRuleTestParams) {
  return request<Api.Metadata.ClassificationRuleTestResult>({
    url: '/governance/classification/rule/test',
    method: 'post',
    data
  });
}

// ==================== 2. 敏感识别扫描与审核 ====================

export function fetchTriggerClassificationScan(data: Api.Metadata.ClassificationScanParams) {
  return request<Api.Metadata.ClassificationExecution>({
    url: '/governance/classification/scan',
    method: 'post',
    data
  });
}

export function fetchGetClassificationExecution(execId: CommonType.IdType) {
  return request<Api.Metadata.ClassificationExecution>({
    url: `/governance/classification/execution/${execId}`,
    method: 'get'
  });
}

export function fetchCancelClassificationExecution(execId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/execution/${execId}/cancel`,
    method: 'post'
  });
}

export function fetchGetClassificationExecutions(params?: {
  dsId?: CommonType.IdType | null;
  tableId?: CommonType.IdType | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Metadata.ClassificationExecutionList>({
    url: '/governance/classification/executions',
    method: 'get',
    params
  });
}

export function fetchGetClassificationResults(params?: Api.Metadata.ClassificationResultQueryParams) {
  return request<Api.Metadata.ClassificationResultList>({
    url: '/governance/classification/results',
    method: 'get',
    params
  });
}

export function fetchGetTableClassificationResults(tableId: CommonType.IdType) {
  return request<Api.Metadata.ClassificationResult[]>({
    url: `/governance/classification/table/${tableId}/results`,
    method: 'get'
  });
}

export function fetchReviewClassificationResults(data: Api.Metadata.ClassificationReviewParams) {
  return request<number>({
    url: '/governance/classification/review',
    method: 'post',
    data
  });
}

// ==================== 3. 治理总览与资产定级台账 ====================

export function fetchGetClassificationOverview() {
  return request<Api.GovernanceClassification.OverviewStats>({
    url: '/governance/classification/overview',
    method: 'get'
  });
}

export function fetchGetAssetGradingLedger(params?: Api.GovernanceClassification.LedgerQueryParams) {
  return request<Api.GovernanceClassification.AssetGradingLedgerList>({
    url: '/governance/classification/ledger/page',
    method: 'get',
    params
  });
}

export function fetchAutoGradeTables(params?: { dsId?: CommonType.IdType | null; forceOverrideLocked?: boolean }) {
  return request<Record<string, number>>({
    url: '/governance/classification/ledger/auto-grade',
    method: 'post',
    params
  });
}

export function fetchConfirmTableGrading(data: Api.GovernanceClassification.TableGradingConfirmParams) {
  return request<number>({
    url: '/governance/classification/ledger/confirm',
    method: 'post',
    data
  });
}

// ==================== 4. 业务分类目录树与治理标签 ====================

export function fetchGetDataCategoryTree(categoryType?: string) {
  return request<Api.GovernanceClassification.DataCategoryTreeNode[]>({
    url: '/governance/classification/category/tree',
    method: 'get',
    params: { categoryType }
  });
}

export function fetchGetDataCategoryList(params?: { categoryType?: string; enabled?: string }) {
  return request<Api.GovernanceClassification.DataCategory[]>({
    url: '/governance/classification/category/list',
    method: 'get',
    params
  });
}

export function fetchSaveDataCategory(data: Api.GovernanceClassification.DataCategory) {
  return request<CommonType.IdType>({
    url: '/governance/classification/category',
    method: 'post',
    data
  });
}

export function fetchDeleteDataCategory(categoryId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/category/${categoryId}`,
    method: 'delete'
  });
}

export function fetchBindTablesToCategory(
  categoryId: CommonType.IdType,
  tableIds: CommonType.IdType[],
  inheritDefaultLevel = true
) {
  return request<number>({
    url: `/governance/classification/category/${categoryId}/bind-tables`,
    method: 'post',
    params: { inheritDefaultLevel },
    data: tableIds
  });
}

export function fetchGetAssetTagList(params?: { tagGroup?: string; keyword?: string }) {
  return request<Api.GovernanceClassification.AssetTag[]>({
    url: '/governance/classification/tag/list',
    method: 'get',
    params
  });
}

export function fetchSaveAssetTag(data: Api.GovernanceClassification.AssetTag) {
  return request<CommonType.IdType>({
    url: '/governance/classification/tag',
    method: 'post',
    data
  });
}

export function fetchDeleteAssetTag(tagId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/tag/${tagId}`,
    method: 'delete'
  });
}

export function fetchBindEntityTags(data: {
  entityType?: 'TABLE' | 'COLUMN';
  entityId: CommonType.IdType;
  tagIds: CommonType.IdType[];
}) {
  return request<void>({
    url: '/governance/classification/tag/bind',
    method: 'post',
    data
  });
}

// ==================== 5. 双轨安全级别、表级/行级定级规则与关联推导风控 ====================

export function fetchGetSecurityLevelList(enabled?: string) {
  return request<Api.GovernanceClassification.SecurityLevel[]>({
    url: '/governance/classification/level/list',
    method: 'get',
    params: { enabled }
  });
}

export function fetchSaveSecurityLevel(data: Api.GovernanceClassification.SecurityLevel) {
  return request<CommonType.IdType>({
    url: '/governance/classification/level',
    method: 'post',
    data
  });
}

export function fetchToggleSecurityLevel(levelId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/classification/level/${levelId}/toggle`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchDeleteSecurityLevel(levelId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/level/${levelId}`,
    method: 'delete'
  });
}

export function fetchGetTableGradingRules(enabled?: string) {
  return request<Api.GovernanceClassification.TableGradingRule[]>({
    url: '/governance/classification/grading-rule/list',
    method: 'get',
    params: { enabled }
  });
}

export function fetchSaveTableGradingRule(data: Api.GovernanceClassification.TableGradingRule) {
  return request<CommonType.IdType>({
    url: '/governance/classification/grading-rule',
    method: 'post',
    data
  });
}

export function fetchToggleTableGradingRule(ruleId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/classification/grading-rule/${ruleId}/toggle`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchDeleteTableGradingRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/grading-rule/${ruleId}`,
    method: 'delete'
  });
}

export function fetchGetRecordGradingRules(params?: { ruleType?: string; enabled?: string }) {
  return request<Api.GovernanceClassification.RecordGradingRule[]>({
    url: '/governance/classification/record-rule/list',
    method: 'get',
    params
  });
}

export function fetchSaveRecordGradingRule(data: Api.GovernanceClassification.RecordGradingRule) {
  return request<CommonType.IdType>({
    url: '/governance/classification/record-rule',
    method: 'post',
    data
  });
}

export function fetchToggleRecordGradingRule(ruleId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/classification/record-rule/${ruleId}/toggle`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchDeleteRecordGradingRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/record-rule/${ruleId}`,
    method: 'delete'
  });
}

export function fetchTestRecordGrading(data: Api.GovernanceClassification.RecordGradingTestParams) {
  return request<Api.GovernanceClassification.RecordGradingTestResult>({
    url: '/governance/classification/record-rule/test',
    method: 'post',
    data
  });
}

export function fetchGetDerivationRules(params?: { keyword?: string; enabled?: string }) {
  return request<Api.GovernanceClassification.DerivationRule[]>({
    url: '/governance/classification/derivation-rule/list',
    method: 'get',
    params
  });
}

export function fetchSaveDerivationRule(data: Api.GovernanceClassification.DerivationRule) {
  return request<CommonType.IdType>({
    url: '/governance/classification/derivation-rule',
    method: 'post',
    data
  });
}

export function fetchToggleDerivationRule(ruleId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/classification/derivation-rule/${ruleId}/toggle`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchDeleteDerivationRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/derivation-rule/${ruleId}`,
    method: 'delete'
  });
}

// ==================== 6. 定时巡检、敏感漂移监测与误报例外名单 ====================

export function fetchGetClassificationTasks(params?: { dsId?: CommonType.IdType | null; enabled?: string }) {
  return request<Api.GovernanceClassification.ClassificationTask[]>({
    url: '/governance/classification/task/list',
    method: 'get',
    params
  });
}

export function fetchSaveClassificationTask(data: Api.GovernanceClassification.ClassificationTask) {
  return request<CommonType.IdType>({
    url: '/governance/classification/task',
    method: 'post',
    data
  });
}

export function fetchToggleClassificationTask(taskId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/classification/task/${taskId}/toggle`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchRunClassificationTask(taskId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: `/governance/classification/task/${taskId}/run`,
    method: 'post'
  });
}

export function fetchDeleteClassificationTask(taskId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/task/${taskId}`,
    method: 'delete'
  });
}

export function fetchGetClassificationDrifts(params?: {
  dsId?: CommonType.IdType | null;
  driftType?: string | null;
  handleStatus?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceClassification.ClassificationDriftList>({
    url: '/governance/classification/drift/page',
    method: 'get',
    params
  });
}

export function fetchHandleClassificationDrift(
  driftId: CommonType.IdType,
  handleStatus: 'RESOLVED' | 'IGNORED',
  handleRemark?: string
) {
  return request<void>({
    url: `/governance/classification/drift/${driftId}/handle`,
    method: 'put',
    params: { handleStatus, handleRemark }
  });
}

export function fetchGetClassificationExceptions(params?: {
  dsId?: CommonType.IdType | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceClassification.ClassificationExceptionList>({
    url: '/governance/classification/exception/page',
    method: 'get',
    params
  });
}

export function fetchRemoveClassificationException(exceptionId: CommonType.IdType) {
  return request<void>({
    url: `/governance/classification/exception/${exceptionId}`,
    method: 'delete'
  });
}
