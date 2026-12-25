import { request } from '@/service/request';

// ==================== 1. 质量总览、主体样本安全边界与规则模板库 ====================

export function fetchGetDqcSubjectProfile() {
  return request<Api.GovernanceQuality.SubjectProfile>({
    url: '/governance/quality/subject-profile',
    method: 'get'
  });
}

export function fetchGetDqcOverview(days = 14) {
  return request<Api.GovernanceQuality.Overview>({
    url: '/governance/quality/overview',
    method: 'get',
    params: { days }
  });
}

export function fetchGetDqcTemplates(params?: { dimensionCode?: string; metricLevel?: string }) {
  return request<Api.GovernanceQuality.RuleTemplate[]>({
    url: '/governance/quality/templates',
    method: 'get',
    params
  });
}

// ==================== 2. 检查集管理（Basic / Logical） ====================

export function fetchGetDqcSuitePage(params?: {
  suiteType?: string | null;
  dsId?: CommonType.IdType | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceQuality.SuiteList>({
    url: '/governance/quality/suites/page',
    method: 'get',
    params
  });
}

export function fetchGetDqcSuiteDetail(suiteId: CommonType.IdType) {
  return request<Api.GovernanceQuality.Suite>({
    url: `/governance/quality/suites/${suiteId}`,
    method: 'get'
  });
}

export function fetchSaveDqcSuite(data: Api.GovernanceQuality.SuiteSaveParams) {
  return request<CommonType.IdType>({
    url: '/governance/quality/suites',
    method: 'post',
    data
  });
}

export function fetchToggleDqcSuiteSchedule(suiteId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/quality/suites/${suiteId}/schedule`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchDeleteDqcSuite(suiteId: CommonType.IdType) {
  return request<void>({
    url: `/governance/quality/suites/${suiteId}`,
    method: 'delete'
  });
}

// ==================== 3. 可执行质量规则与一键标准派生 ====================

export function fetchGetDqcRulePage(params?: {
  dsId?: CommonType.IdType | null;
  tableId?: CommonType.IdType | null;
  dimensionCode?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceQuality.RuleList>({
    url: '/governance/quality/rules/page',
    method: 'get',
    params
  });
}

export function fetchSaveDqcRule(data: Api.GovernanceQuality.RuleSaveParams) {
  return request<CommonType.IdType>({
    url: '/governance/quality/rules',
    method: 'post',
    data
  });
}

export function fetchToggleDqcRule(ruleId: CommonType.IdType, enabled: '0' | '1') {
  return request<void>({
    url: `/governance/quality/rules/${ruleId}/toggle`,
    method: 'put',
    params: { enabled }
  });
}

export function fetchDeleteDqcRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/quality/rules/${ruleId}`,
    method: 'delete'
  });
}

export function fetchPreviewDeriveDqcRules(data: {
  dsId?: CommonType.IdType | null;
  tableId: CommonType.IdType;
  includeCatalogRequired?: boolean;
  includePkUnique?: boolean;
}) {
  return request<Api.GovernanceQuality.DerivePreviewItem[]>({
    url: '/governance/quality/rules/derive/preview',
    method: 'post',
    data: { ...data, previewOnly: true }
  });
}

export function fetchCommitDeriveDqcRules(data: {
  dsId?: CommonType.IdType | null;
  tableId: CommonType.IdType;
  suiteId?: CommonType.IdType | null;
  includeCatalogRequired?: boolean;
  includePkUnique?: boolean;
  selectedKeys?: string[];
}) {
  return request<{ suiteId: CommonType.IdType; createdCount: number; skippedCount: number }>({
    url: '/governance/quality/rules/derive/commit',
    method: 'post',
    data: { ...data, previewOnly: false }
  });
}

export function fetchBatchCommitDeriveDqcRules(data?: {
  tableIds?: CommonType.IdType[];
  includeCatalogRequired?: boolean;
  includePkUnique?: boolean;
}) {
  return request<Api.GovernanceQuality.BatchDeriveResult>({
    url: '/governance/quality/rules/derive/batch-commit',
    method: 'post',
    data: data || {}
  });
}

// ==================== 4. 执行、试运行、脱敏样本下钻、销毁与三方反馈 ====================

export function fetchRunDqcSuiteNow(suiteId: CommonType.IdType) {
  return request<Api.GovernanceQuality.ExecutionDetail>({
    url: `/governance/quality/suites/${suiteId}/run`,
    method: 'post'
  });
}

export function fetchDryRunDqcRule(data: Api.GovernanceQuality.DryRunParams) {
  return request<Api.GovernanceQuality.DryRunResult>({
    url: '/governance/quality/rules/dry-run',
    method: 'post',
    data
  });
}

export function fetchGetDqcExecutionPage(params?: {
  suiteId?: CommonType.IdType | null;
  execMode?: string | null;
  execStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceQuality.ExecutionList>({
    url: '/governance/quality/executions/page',
    method: 'get',
    params
  });
}

export function fetchGetDqcExecutionDetail(execId: CommonType.IdType) {
  return request<Api.GovernanceQuality.ExecutionDetail>({
    url: `/governance/quality/executions/${execId}`,
    method: 'get'
  });
}

export function fetchDrillDownDqcSamples(resultId: CommonType.IdType, pageNum = 1, pageSize = 20) {
  return request<Api.GovernanceQuality.SamplePage>({
    url: `/governance/quality/results/${resultId}/samples`,
    method: 'get',
    params: { pageNum, pageSize }
  });
}

export function fetchPurgeDqcSamples(params?: { resultId?: CommonType.IdType; execId?: CommonType.IdType }) {
  return request<number>({
    url: '/governance/quality/samples/purge',
    method: 'post',
    params
  });
}

export function fetchRecordDqcFeedback(
  execId: CommonType.IdType,
  data: { targetRoles: string[]; receivers?: string; feedbackNote?: string }
) {
  return request<void>({
    url: `/governance/quality/executions/${execId}/feedback`,
    method: 'post',
    data
  });
}

// ==================== 5. GA/DSJ 232 双轨 9 表时序指标与知识库 ====================

export function fetchGetDqcMetricPage(params?: {
  trackType?: string | null;
  gaTableType?: string | null;
  catalogBsf?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceQuality.MetricHistoryList>({
    url: '/governance/quality/metrics/page',
    method: 'get',
    params
  });
}

export function fetchGetDqcKbPage(params?: {
  dimensionCode?: string | null;
  keyword?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceQuality.KnowledgeList>({
    url: '/governance/quality/kb/page',
    method: 'get',
    params
  });
}

export function fetchSaveDqcKb(data: Api.GovernanceQuality.KnowledgeItem) {
  return request<CommonType.IdType>({
    url: '/governance/quality/kb',
    method: 'post',
    data
  });
}

export function fetchDeleteDqcKb(kbId: CommonType.IdType) {
  return request<void>({
    url: `/governance/quality/kb/${kbId}`,
    method: 'delete'
  });
}
