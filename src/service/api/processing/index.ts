import { request } from '@/service/request';

// ==================== 1. 数据处理任务与五步向导 ====================

export function fetchGetProcTasks(params?: {
  keyword?: string;
  status?: string | null;
  processMode?: string | null;
  taskMode?: string | null;
  viewScope?: string | null;
  groupId?: CommonType.IdType | null;
  orgCategoryId?: CommonType.IdType | null;
  orgLayerCode?: string | null;
  dependencyMode?: string | null;
  onlyAbnormal?: boolean;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Processing.ProcTaskList>({
    url: '/processing/task/page',
    method: 'get',
    params
  });
}

export function fetchGetProcMirrorTree(params?: { viewScope?: string | null }) {
  return request<Api.Processing.MirrorTreeResult>({
    url: '/processing/task/mirror-tree',
    method: 'get',
    params
  });
}

export function fetchGetProcFusionOrgTree(params?: { viewScope?: string | null }) {
  return request<Api.Processing.FusionOrgTreeResult>({
    url: '/processing/task/fusion-org-tree',
    method: 'get',
    params
  });
}

export function fetchGetProcShapeCounts(params?: {
  taskMode?: string;
  viewScope?: string | null;
  groupId?: CommonType.IdType | null;
  orgCategoryId?: CommonType.IdType | null;
  keyword?: string;
  status?: string | null;
  onlyAbnormal?: boolean;
}) {
  return request<Api.Processing.ProcShapeCounts>({
    url: '/processing/task/shape-counts',
    method: 'get',
    params
  });
}

export function fetchGetUnstandardizedTables(params?: {
  viewScope?: string | null;
  groupId?: CommonType.IdType | null;
  keyword?: string;
  runShape?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Processing.UnstandardizedTableList>({
    url: '/processing/task/unstandardized-tables',
    method: 'get',
    params
  });
}

export function fetchBatchCreateStdTasks(data: Api.Processing.ProcBatchCreateStdBo) {
  return request<{
    createdCount: number;
    skippedCount: number;
    failedCount: number;
    createdTasks: Array<Record<string, any>>;
    skippedJobIds: CommonType.IdType[];
    failedItems: Array<Record<string, any>>;
  }>({
    url: '/processing/task/batch-create-std',
    method: 'post',
    data
  });
}

export function fetchQuickSearchProcTasks(params: { taskMode?: string; keyword?: string; viewScope?: string | null }) {
  return request<{ elapsedMs: number; items: Api.Processing.ProcTask[] }>({
    url: '/processing/task/quick-search',
    method: 'get',
    params
  });
}

export function fetchGetProcTaskPipeline(taskId: CommonType.IdType) {
  return request<Api.Processing.ProcPipelineStrip>({
    url: `/processing/task/${taskId}/pipeline`,
    method: 'get'
  });
}

export function fetchUpdateProcTaskDependency(
  taskId: CommonType.IdType,
  data: Api.Processing.ProcTaskDependencyUpdateBo
) {
  return request<Api.Processing.ProcPipelineStrip>({
    url: `/processing/task/${taskId}/dependency`,
    method: 'put',
    data
  });
}

export function fetchChainRunProcTask(taskId: CommonType.IdType, data?: { bizDate?: string }) {
  return request<Api.Processing.ProcChainRunResult>({
    url: `/processing/task/${taskId}/chain-run`,
    method: 'post',
    data: data || {}
  });
}

export function fetchHandoverProcTaskOwners(data: {
  taskIds: CommonType.IdType[];
  toOwnerUserId: CommonType.IdType;
  reason: string;
  taskMode?: string;
  handoverMode?: string;
}) {
  return request<{ affectedCount: number; toOwnerName: string; logId: CommonType.IdType }>({
    url: '/processing/task/handover-owners',
    method: 'post',
    data
  });
}

export function fetchListProcHandoverLogs(params?: { taskMode?: string }) {
  return request<Api.Processing.ProcHandoverLogItem[]>({
    url: '/processing/task/handover-logs',
    method: 'get',
    params
  });
}

export function fetchBatchScheduleProcTasks(data: { taskIds: CommonType.IdType[]; enabled: boolean }) {
  return request<{ successCount: number; failedCount: number; failedItems: Array<Record<string, any>> }>({
    url: '/processing/task/batch-schedule',
    method: 'post',
    data
  });
}

export function fetchBatchDeleteProcTasks(data: { taskIds: CommonType.IdType[] }) {
  return request<{ successCount: number; failedCount: number; failedItems: Array<Record<string, any>> }>({
    url: '/processing/task/batch-delete',
    method: 'post',
    data
  });
}

export function fetchGetProcSourceTables(params?: {
  scope?: 'INGESTED' | 'ALL';
  dsId?: CommonType.IdType | null;
  keyword?: string;
}) {
  return request<Api.Processing.SelectableSourceTable[]>({
    url: '/processing/task/source-tables',
    method: 'get',
    params
  });
}

export function fetchListProcDorisDatabases(dsId: CommonType.IdType) {
  return request<string[]>({
    url: '/processing/task/doris-databases',
    method: 'get',
    params: { dsId }
  });
}

export function fetchGetProcTaskDetail(taskId: CommonType.IdType) {
  return request<Api.Processing.ProcTaskDetail>({
    url: `/processing/task/${taskId}`,
    method: 'get'
  });
}

export function fetchGetProcTaskTranscodeReport(taskId: CommonType.IdType) {
  return request<Api.Processing.ProcTaskTranscodeReport>({
    url: `/processing/task/${taskId}/transcode-report`,
    method: 'get'
  });
}

export function fetchSampleProcTaskTranscodeReport(taskId: CommonType.IdType) {
  return request<Api.Processing.ProcTaskTranscodeReport>({
    url: `/processing/task/${taskId}/transcode-report/sample`,
    method: 'post'
  });
}

export function fetchSaveProcTaskDraft(data: {
  task: Api.Processing.ProcTask;
  columns?: Api.Processing.ProcTaskColumn[];
  targetDdl?: Api.Processing.ProcTaskTargetDdl | null;
  syncMetaTableGovernance?: boolean;
}) {
  return request<Api.Processing.ProcTaskDetail>({
    url: '/processing/task/draft',
    method: 'post',
    data
  });
}

export function fetchCompileProcTargetDdl(taskId: CommonType.IdType, ddlCfg?: Api.Processing.ProcTaskTargetDdl) {
  return request<Api.Processing.DorisDdlCompileResult>({
    url: `/processing/task/${taskId}/compile-ddl`,
    method: 'post',
    data: ddlCfg
  });
}

export function fetchExecuteProcTargetDdl(
  taskId: CommonType.IdType,
  ddlCfg: Api.Processing.ProcTaskTargetDdl,
  saveAsLogicalModel = true
) {
  return request<Api.Processing.ProcTaskTargetDdl>({
    url: `/processing/task/${taskId}/execute-ddl`,
    method: 'post',
    params: { saveAsLogicalModel },
    data: ddlCfg
  });
}

export function fetchCompileProcSql(taskId: CommonType.IdType) {
  return request<Api.Processing.CompiledSqlResult>({
    url: `/processing/task/${taskId}/compile-sql`,
    method: 'post'
  });
}

export function fetchDryRunProcTask(taskId: CommonType.IdType) {
  return request<Api.Processing.DryRunResult>({
    url: `/processing/task/${taskId}/dry-run`,
    method: 'post'
  });
}

export function fetchPreviewProcCron(cronExpr: string, count = 5) {
  return request<string[]>({
    url: '/processing/task/cron/preview',
    method: 'get',
    params: { cronExpr, count }
  });
}

export function fetchPublishProcTask(taskId: CommonType.IdType, publishRemark?: string, enableSchedule = false) {
  return request<Api.Processing.ProcTaskVersion>({
    url: `/processing/task/${taskId}/publish`,
    method: 'post',
    params: { publishRemark, enableSchedule }
  });
}

export function fetchRunProcTaskNow(
  taskId: CommonType.IdType,
  params?: { watermarkStart?: string; watermarkEnd?: string; partitionSpec?: string }
) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/task/${taskId}/run`,
    method: 'post',
    params
  });
}

export function fetchToggleProcSchedule(taskId: CommonType.IdType, online: boolean) {
  return request<Api.Processing.ProcTask>({
    url: `/processing/task/${taskId}/schedule/${online}`,
    method: 'put'
  });
}

export function fetchDeleteProcTask(taskId: CommonType.IdType) {
  return request<void>({
    url: `/processing/task/${taskId}`,
    method: 'delete'
  });
}

// ==================== 2. 智能语义对标、群体共识冲突预警与自学习 ====================

export function fetchRecommendProcAlign(tableId: CommonType.IdType, businessDomain?: string) {
  return request<Api.Processing.AlignRecommendItem[]>({
    url: `/processing/align/recommend/${tableId}`,
    method: 'post',
    params: { businessDomain }
  });
}

export function fetchCheckProcAlignConflict(data: Record<string, any>) {
  return request<Api.Processing.ConflictCheckResult>({
    url: '/processing/align/conflict/check',
    method: 'post',
    data
  });
}

export function fetchSubmitProcAlignFeedback(data: Record<string, any>) {
  return request<void>({
    url: '/processing/align/feedback',
    method: 'post',
    data
  });
}

export function fetchSubmitProcAlignFeedbackBatch(data: Array<Record<string, any>>) {
  return request<number>({
    url: '/processing/align/feedback/batch',
    method: 'post',
    data
  });
}

export function fetchListApprovedDataElements(keyword?: string) {
  return request<Api.GovernanceStandard.StdDataElement[]>({
    url: '/processing/align/approved-elements',
    method: 'get',
    params: { keyword }
  });
}

export function fetchListApprovedQualifiers(keyword?: string) {
  return request<Api.GovernanceStandard.StdQualifier[]>({
    url: '/processing/align/approved-qualifiers',
    method: 'get',
    params: { keyword }
  });
}

export function fetchGetProcAlignMetrics() {
  return request<Record<string, any>>({
    url: '/processing/align/metrics',
    method: 'get'
  });
}

export function fetchListProcSynonyms(params?: { status?: string; keyword?: string }) {
  return request<Array<Record<string, any>>>({
    url: '/processing/align/synonyms',
    method: 'get',
    params
  });
}

export function fetchApproveProcSynonym(synonymId: CommonType.IdType) {
  return request<void>({
    url: `/processing/align/synonyms/${synonymId}/approve`,
    method: 'put'
  });
}

export function fetchListProcConsensus(params?: { keyword?: string; isContextException?: string }) {
  return request<Api.Processing.AlignConsensusItem[]>({
    url: '/processing/align/consensus',
    method: 'get',
    params
  });
}

export function fetchRebuildProcConsensus() {
  return request<Api.Processing.ConsensusRebuildResult>({
    url: '/processing/align/consensus/rebuild',
    method: 'post'
  });
}

// ==================== 3. 数据处理对账（复用统一标化守恒内核） ====================

export function fetchGetProcReconcileSummary() {
  return request<Record<string, any>>({
    url: '/processing/reconcile/summary',
    method: 'get'
  });
}

export function fetchGetProcReconcileBills(params?: {
  taskId?: CommonType.IdType | null;
  billStatus?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Common.PaginatingQueryRecord<Record<string, any>>>({
    url: '/processing/reconcile/bills',
    method: 'get',
    params
  });
}

export function fetchRunProcReconcileForInstance(instanceId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: `/processing/reconcile/run/${instanceId}`,
    method: 'post'
  });
}

export function fetchWriteOffProcReconcileBill(billId: CommonType.IdType, opinion?: string) {
  return request<Record<string, any>>({
    url: `/processing/reconcile/bill/${billId}/write-off`,
    method: 'post',
    params: { opinion }
  });
}

export function fetchListProcReconcileRules(taskId?: CommonType.IdType | null) {
  return request<Array<Record<string, any>>>({
    url: '/processing/reconcile/rules',
    method: 'get',
    params: { taskId }
  });
}

export function fetchSaveProcReconcileRule(data: Record<string, any>) {
  return request<Record<string, any>>({
    url: '/processing/reconcile/rules',
    method: 'post',
    data
  });
}

// ==================== 4. 数据处理任务运维 ====================

export function fetchGetProcOpsOverview() {
  return request<Record<string, any>>({
    url: '/processing/ops/overview',
    method: 'get'
  });
}

export function fetchGetProcInstances(params?: {
  taskId?: CommonType.IdType | null;
  status?: string | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.Processing.ProcTaskInstanceList>({
    url: '/processing/ops/instances',
    method: 'get',
    params
  });
}

export function fetchGetProcInstanceDetail(instanceId: CommonType.IdType) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/ops/instance/${instanceId}`,
    method: 'get'
  });
}

export function fetchBackfillProcTask(
  taskId: CommonType.IdType,
  params?: { watermarkStart?: string; watermarkEnd?: string; partitionSpec?: string }
) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/ops/task/${taskId}/backfill`,
    method: 'post',
    params
  });
}

export function fetchResetProcWatermark(taskId: CommonType.IdType, newWatermark: string) {
  return request<void>({
    url: `/processing/ops/task/${taskId}/watermark`,
    method: 'put',
    params: { newWatermark }
  });
}

export function fetchSyncProcTaskLineage(taskId: CommonType.IdType, instanceId?: CommonType.IdType) {
  return request<Api.Processing.LineageSyncResponse>({
    url: `/processing/ops/task/${taskId}/sync-lineage`,
    method: 'post',
    params: instanceId != null ? { instanceId } : undefined
  });
}

// ==================== 5. 多表融合矩阵设计器（Fusion Matrix Designer） ====================

export function fetchListFusionTables(params?: {
  targetDsId?: CommonType.IdType | null;
  keyword?: string;
  onlyStandardized?: boolean;
}) {
  return request<Api.Processing.FusionSelectableTable[]>({
    url: '/processing/fusion/tables',
    method: 'get',
    params
  });
}

export function fetchGetFusionTableColumns(
  tableId: CommonType.IdType,
  params?: { targetDsId?: CommonType.IdType | null; onlyApprovedStd?: boolean }
) {
  return request<Api.Processing.FusionTableColumnsVo>({
    url: `/processing/fusion/table/${tableId}/columns`,
    method: 'get',
    params
  });
}

export function fetchGetFusionLogicalModelFields(modelId: CommonType.IdType) {
  return request<{
    fields: Array<{
      deId: CommonType.IdType;
      deInternalId: string;
      deCnName: string;
      targetColName: string;
      targetColComment: string;
      targetDataType: string;
      targetNullable: '0' | '1';
      codeSetId?: CommonType.IdType | null;
      sjxbh?: string;
    }>;
    skippedUnapprovedCount: number;
  }>({
    url: `/processing/fusion/logical-model/${modelId}/approved-fields`,
    method: 'get'
  });
}

export function fetchGetFusionDetail(taskId: CommonType.IdType) {
  return request<Api.Processing.ProcFusionDetail>({
    url: `/processing/fusion/${taskId}`,
    method: 'get'
  });
}

export function fetchSaveFusionDraft(data: {
  task: Api.Processing.ProcTask;
  targetColumns: Api.Processing.ProcTaskColumn[];
  branches: Api.Processing.ProcFusionBranch[];
  cells: Api.Processing.ProcFusionCell[];
  targetDdl?: Api.Processing.ProcTaskTargetDdl | null;
}) {
  return request<Api.Processing.ProcFusionDetail>({
    url: '/processing/fusion/draft',
    method: 'post',
    data
  });
}

export function fetchSuggestFusionJoins(data: {
  leftTableId: CommonType.IdType;
  leftAlias?: string;
  rightTableId: CommonType.IdType;
}) {
  return request<Api.Processing.FusionJoinSuggestItem[]>({
    url: '/processing/fusion/suggest-joins',
    method: 'post',
    data
  });
}

export function fetchAutoMapFusionBranch(data: {
  targetColumns: Api.Processing.ProcTaskColumn[];
  branch: Api.Processing.ProcFusionBranch;
  existingCells?: Api.Processing.ProcFusionCell[];
  overwriteExisting?: boolean;
}) {
  return request<Api.Processing.ProcFusionCell[]>({
    url: '/processing/fusion/auto-map-branch',
    method: 'post',
    data
  });
}

export function fetchCheckFusionCompliance(data: {
  task: Api.Processing.ProcTask;
  targetColumns: Api.Processing.ProcTaskColumn[];
  branches: Api.Processing.ProcFusionBranch[];
}) {
  return request<Api.Processing.FusionCompliance>({
    url: '/processing/fusion/check-compliance',
    method: 'post',
    data
  });
}

export function fetchCompileFusionSql(taskId: CommonType.IdType) {
  return request<Api.Processing.CompiledSqlResult>({
    url: `/processing/fusion/${taskId}/compile-sql`,
    method: 'post'
  });
}

export function fetchDryRunFusion(taskId: CommonType.IdType, branchId?: CommonType.IdType | null) {
  return request<Api.Processing.DryRunResult>({
    url: `/processing/fusion/${taskId}/dry-run`,
    method: 'post',
    params: branchId != null ? { branchId } : undefined
  });
}

export function fetchCompileFusionDdl(taskId: CommonType.IdType, ddlCfg?: Api.Processing.ProcTaskTargetDdl) {
  return request<Api.Processing.DorisDdlCompileResult>({
    url: `/processing/fusion/${taskId}/compile-ddl`,
    method: 'post',
    data: ddlCfg
  });
}

export function fetchExecuteFusionDdl(
  taskId: CommonType.IdType,
  ddlCfg: Api.Processing.ProcTaskTargetDdl,
  saveAsLogicalModel = true
) {
  return request<Api.Processing.ProcTaskTargetDdl>({
    url: `/processing/fusion/${taskId}/execute-ddl`,
    method: 'post',
    params: { saveAsLogicalModel },
    data: ddlCfg
  });
}

export function fetchPublishFusionTask(taskId: CommonType.IdType, publishRemark?: string, enableSchedule = false) {
  return request<Api.Processing.ProcTaskVersion>({
    url: `/processing/fusion/${taskId}/publish`,
    method: 'post',
    params: { publishRemark, enableSchedule }
  });
}

export function fetchRunFusionTaskNow(
  taskId: CommonType.IdType,
  params?: { watermarkStart?: string; watermarkEnd?: string; partitionSpec?: string }
) {
  return request<Api.Processing.ProcTaskInstance>({
    url: `/processing/fusion/${taskId}/run`,
    method: 'post',
    params
  });
}

// ==================== 8. 主题按标准要素倒排发现与大规模 DAG 编排 ====================

export function fetchListThemeTemplates() {
  return request<Api.Processing.ThemeTemplate[]>({
    url: '/processing/fusion/theme/templates',
    method: 'get'
  });
}

export function fetchDiscoverThemeSources(data: {
  taskId?: CommonType.IdType | null;
  targetDsId?: CommonType.IdType | null;
  anchorRule?: Api.Processing.ThemeAnchorRule;
  requiredAnchorDeGroups?: CommonType.IdType[][];
  requiredAnchorDeCodes?: string[];
  optionalDeIds?: CommonType.IdType[];
  targetColumns?: Array<{
    targetColName: string;
    targetColComment?: string;
    deId?: CommonType.IdType | null;
    deInternalId?: string;
    targetDataType?: string;
    roleHint?: string;
    anchorGroupId?: string;
    matchDeIds?: CommonType.IdType[];
    matchDeCodes?: string[];
    multiHitStrategy?: Api.Processing.ThemeMultiHitStrategy;
  }>;
  allowedOrgLayers?: string[];
  excludeInternalOfficerRoles?: boolean;
  expandEquivalenceFamily?: boolean;
  onlyNewSources?: boolean;
  keyword?: string;
}) {
  return request<Api.Processing.ThemeElementDiscoveryResult>({
    url: '/processing/fusion/theme/discover',
    method: 'post',
    data
  });
}

export function fetchAutoGenerateThemeFusion(data: {
  taskId?: CommonType.IdType | null;
  task?: Api.Processing.ProcTask;
  targetColumns?: Api.Processing.ProcTaskColumn[];
  discoveryRuleJson?: Record<string, any> | null;
  dagLayoutJson?: Record<string, any> | null;
  enableDagMode?: boolean;
  selectedSources: Array<{
    tableId: CommonType.IdType;
    branchName?: string;
    enabledRoleSlotKeys?: string[];
    authorityWeight?: number;
    sourceDomainLabel?: string;
    incrementalCol?: string;
    eventTimeCol?: string;
  }>;
}) {
  return request<Api.Processing.ProcFusionDetail>({
    url: '/processing/fusion/theme/auto-generate',
    method: 'post',
    data
  });
}

export function fetchGetThemeDagStatus(taskId: CommonType.IdType, instanceId?: CommonType.IdType | null) {
  return request<Api.Processing.ThemeDagStatus>({
    url: `/processing/fusion/theme/${taskId}/dag-status`,
    method: 'get',
    params: instanceId != null ? { instanceId } : undefined
  });
}

export function fetchRunThemeDag(
  taskId: CommonType.IdType,
  data?: {
    runMode?: 'RUN_ALL' | 'RETRY_FAILED' | 'RUN_SINGLE_BRANCH' | 'RUN_SELECTED_BRANCHES';
    baseInstanceId?: CommonType.IdType | null;
    branchId?: CommonType.IdType | null;
    branchIds?: CommonType.IdType[];
    runDownstreamMerge?: boolean;
    maxParallelBranches?: number;
    maxPerDatasource?: number;
    watermarkStart?: string;
    watermarkEnd?: string;
    partitionSpec?: string;
  }
) {
  return request<Api.Processing.ThemeDagStatus>({
    url: `/processing/fusion/theme/${taskId}/dag-run`,
    method: 'post',
    data: data || { runMode: 'RUN_ALL' }
  });
}

export function fetchUpdateThemeDagConfig(
  taskId: CommonType.IdType,
  data: {
    executionMode?: 'SINGLE_QUERY' | 'DAG_PARTITIONED';
    dagLayoutJson?: Record<string, any>;
  }
) {
  return request<Record<string, any>>({
    url: `/processing/fusion/theme/${taskId}/dag-config`,
    method: 'put',
    data
  });
}

export function fetchGetThemeBranchLog(taskId: CommonType.IdType, branchId: CommonType.IdType) {
  return request<Api.Processing.ProcThemeBranchInstance | null>({
    url: `/processing/fusion/theme/${taskId}/branch/${branchId}/log`,
    method: 'get'
  });
}

export function fetchToggleThemeBranch(taskId: CommonType.IdType, branchId: CommonType.IdType, enabled: boolean) {
  return request<Api.Processing.ProcFusionBranch>({
    url: `/processing/fusion/theme/${taskId}/branch/${branchId}/toggle`,
    method: 'post',
    data: { enabled }
  });
}

export function fetchUpdateThemeBranchRoles(
  taskId: CommonType.IdType,
  branchId: CommonType.IdType,
  data: {
    roleSlotsJson?: Array<Record<string, any>>;
    authorityWeight?: number;
    sourceDomainLabel?: string;
  }
) {
  return request<Api.Processing.ProcFusionBranch>({
    url: `/processing/fusion/theme/${taskId}/branch/${branchId}/roles`,
    method: 'post',
    data
  });
}

export function fetchPreviewThemeBranchSql(taskId: CommonType.IdType, branchId: CommonType.IdType) {
  return request<Api.Processing.ThemeBranchSqlPreview>({
    url: `/processing/fusion/theme/${taskId}/branch/${branchId}/preview-sql`,
    method: 'get'
  });
}

export function fetchUpdateThemeBranchSql(
  taskId: CommonType.IdType,
  branchId: CommonType.IdType,
  data: {
    nodeType: 'SOURCE_EXTRACT' | 'CUSTOM_SQL';
    customSql?: string;
  }
) {
  return request<Api.Processing.ThemeBranchSqlPreview>({
    url: `/processing/fusion/theme/${taskId}/branch/${branchId}/sql`,
    method: 'put',
    data
  });
}

export function fetchDryRunThemeBranchSql(taskId: CommonType.IdType, branchId: CommonType.IdType, selectSql?: string) {
  return request<Api.Processing.DryRunResult>({
    url: `/processing/fusion/theme/${taskId}/branch/${branchId}/dry-run-sql`,
    method: 'post',
    data: selectSql ? { selectSql } : {}
  });
}

export function fetchPreviewThemeMergeSql(taskId: CommonType.IdType) {
  return request<Api.Processing.ThemeMergeSqlPreview>({
    url: `/processing/fusion/theme/${taskId}/merge/preview-sql`,
    method: 'get'
  });
}

export function fetchUpdateFusionSchedule(
  taskId: CommonType.IdType,
  data: {
    triggerMode?: 'MANUAL' | 'CRON';
    cronExpr?: string;
    retryTimes?: number;
    missedFirePolicy?: 'SKIP' | 'FIRE_ONCE';
    scheduleOnline?: boolean;
    barrierPolicy?: 'ALL_SUCCESS' | 'PARTIAL_ALLOW' | 'EVENT_INCREMENTAL';
    maxParallelBranches?: number;
    maxPerDatasource?: number;
    writeMode?: 'PARTITION_OVERWRITE' | 'FULL_OVERWRITE' | 'INCREMENTAL_APPEND';
    targetPartitionMode?: 'AUTO_ROUTE' | 'AUTO_DYNAMIC' | 'EXPLICIT';
    targetPartitionExpr?: string;
  }
) {
  return request<Api.Processing.ThemeFusionScheduleResult>({
    url: `/processing/fusion/theme/${taskId}/schedule`,
    method: 'put',
    data
  });
}
