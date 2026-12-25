import { request } from '@/service/request';

// ==================== 总览 & 210/231 安全分类规则选项 ====================

export function fetchStdOverview() {
  return request<Api.GovernanceStandard.StdOverview>({
    url: '/governance/standard/overview',
    method: 'get'
  });
}

export function fetchStdClassificationRules() {
  return request<Api.GovernanceStandard.ClassificationRuleOption[]>({
    url: '/governance/standard/classification-rules',
    method: 'get'
  });
}

// ==================== 标准依据文档 ====================

export function fetchStdDocuments(params?: { keyword?: string; docType?: string; status?: string }) {
  return request<Api.GovernanceStandard.StdDocument[]>({
    url: '/governance/standard/document/list',
    method: 'get',
    params
  });
}

export function fetchSaveStdDocument(data: Partial<Api.GovernanceStandard.StdDocument>) {
  return request<Api.GovernanceStandard.StdDocument>({
    url: '/governance/standard/document',
    method: 'post',
    data
  });
}

export function fetchDeleteStdDocument(docId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/document/${docId}`,
    method: 'delete'
  });
}

// ==================== 标准代码集与码值明细 ====================

export function fetchStdCodeSets(params?: {
  keyword?: string;
  stdLevel?: string;
  status?: string;
  structureType?: string;
}) {
  return request<Api.GovernanceStandard.StdCodeSet[]>({
    url: '/governance/standard/code-set/list',
    method: 'get',
    params
  });
}

export function fetchStdCodeSetPage(params?: {
  keyword?: string;
  stdLevel?: string;
  status?: string;
  structureType?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceStandard.StdCodeSetPage>({
    url: '/governance/standard/code-set/page',
    method: 'get',
    params
  });
}

export function fetchStdCodeSetDetail(codeSetId: CommonType.IdType, metaOnly = false) {
  return request<Api.GovernanceStandard.StdCodeSetDetail>({
    url: `/governance/standard/code-set/${codeSetId}`,
    method: 'get',
    params: metaOnly ? { metaOnly: true } : undefined
  });
}

export function fetchStdCodeItemPage(
  codeSetId: CommonType.IdType,
  params?: { keyword?: string; pageNum?: number; pageSize?: number }
) {
  return request<Api.GovernanceStandard.StdCodeItemPage>({
    url: `/governance/standard/code-set/${codeSetId}/items/page`,
    method: 'get',
    params
  });
}

export function fetchSaveStdCodeSet(data: Record<string, any>) {
  return request<Record<string, any>>({
    url: '/governance/standard/code-set',
    method: 'post',
    data
  });
}

export function fetchSubmitStdCodeSet(
  codeSetId: CommonType.IdType,
  params?: { reason?: string; resubmitOrderId?: CommonType.IdType }
) {
  return request<Api.GovernanceStandard.StdChangeOrder>({
    url: `/governance/standard/code-set/${codeSetId}/submit`,
    method: 'post',
    params
  });
}

export function fetchDeleteStdCodeSet(codeSetId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/code-set/${codeSetId}`,
    method: 'delete'
  });
}

export function fetchSaveStdCodeItem(data: Record<string, any>) {
  return request<Api.GovernanceStandard.StdCodeItem>({
    url: '/governance/standard/code-set/item',
    method: 'post',
    data
  });
}

export function fetchDeleteStdCodeItem(itemId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/code-set/item/${itemId}`,
    method: 'delete'
  });
}

// ==================== 公安数据元（全量 29 属性 + 三大绑定） ====================

export function fetchStdDataElements(params?: {
  keyword?: string;
  status?: string;
  dataType?: string;
  repTerm?: string;
  codeSetId?: CommonType.IdType | null;
  docId?: CommonType.IdType | null;
  hasSecurityRule?: boolean;
}) {
  return request<Api.GovernanceStandard.StdDataElement[]>({
    url: '/governance/standard/data-element/list',
    method: 'get',
    params
  });
}

export function fetchStdDataElementPage(params?: {
  keyword?: string;
  status?: string;
  dataType?: string;
  repTerm?: string;
  codeSetId?: CommonType.IdType | null;
  docId?: CommonType.IdType | null;
  hasSecurityRule?: boolean;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceStandard.StdDataElementPage>({
    url: '/governance/standard/data-element/page',
    method: 'get',
    params
  });
}

export function fetchStdDataElementSummary(params?: {
  keyword?: string;
  status?: string;
  dataType?: string;
  repTerm?: string;
  codeSetId?: CommonType.IdType | null;
  docId?: CommonType.IdType | null;
  hasSecurityRule?: boolean;
}) {
  return request<Api.GovernanceStandard.StdDataElementSummary>({
    url: '/governance/standard/data-element/summary',
    method: 'get',
    params
  });
}

export function fetchStdDataElementDetail(deId: CommonType.IdType, previewDialect = 'doris') {
  return request<Api.GovernanceStandard.StdDataElementDetail>({
    url: `/governance/standard/data-element/${deId}`,
    method: 'get',
    params: { previewDialect }
  });
}

export function fetchAutoFillDe(data: {
  cnName: string;
  selectedSyllables?: string[];
  excludeId?: CommonType.IdType | null;
}) {
  return request<Api.GovernanceStandard.AutoFillResult>({
    url: '/governance/standard/data-element/auto-fill',
    method: 'post',
    data
  });
}

export function fetchFormalCheckDe(data: Record<string, any>) {
  return request<Api.GovernanceStandard.FormalCheckReport>({
    url: '/governance/standard/data-element/formal-check',
    method: 'post',
    data
  });
}

export function fetchSearchPhysicalColumns(keyword?: string) {
  return request<Api.GovernanceStandard.PhysicalColumnOption[]>({
    url: '/governance/standard/data-element/physical-columns',
    method: 'get',
    params: { keyword }
  });
}

export function fetchExtractPhysicalColumn(columnId: CommonType.IdType) {
  return request<Api.GovernanceStandard.PhysicalColumnExtract>({
    url: `/governance/standard/data-element/extract-column/${columnId}`,
    method: 'get'
  });
}

export function fetchSaveStdDataElement(data: Record<string, any>) {
  return request<Record<string, any>>({
    url: '/governance/standard/data-element',
    method: 'post',
    data
  });
}

export function fetchSubmitStdDataElement(
  deId: CommonType.IdType,
  params?: { reason?: string; resubmitOrderId?: CommonType.IdType }
) {
  return request<Api.GovernanceStandard.StdChangeOrder>({
    url: `/governance/standard/data-element/${deId}/submit`,
    method: 'post',
    params
  });
}

export function fetchDeleteStdDataElement(deId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/data-element/${deId}`,
    method: 'delete'
  });
}

// ==================== 公安限定词（全量 16 属性 + 最短不重消歧） ====================

export function fetchStdQualifiers(params?: {
  keyword?: string;
  status?: string;
  category?: string;
  docId?: CommonType.IdType | null;
}) {
  return request<Api.GovernanceStandard.StdQualifier[]>({
    url: '/governance/standard/qualifier/list',
    method: 'get',
    params
  });
}

export function fetchStdQualifierPage(params?: {
  keyword?: string;
  status?: string;
  category?: string;
  docId?: CommonType.IdType | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceStandard.StdQualifierPage>({
    url: '/governance/standard/qualifier/page',
    method: 'get',
    params
  });
}

export function fetchStdQualifierSummary(params?: {
  keyword?: string;
  status?: string;
  category?: string;
  docId?: CommonType.IdType | null;
}) {
  return request<Api.GovernanceStandard.StdQualifierSummary>({
    url: '/governance/standard/qualifier/summary',
    method: 'get',
    params
  });
}

export function fetchAutoFillDq(data: {
  cnName: string;
  selectedSyllables?: string[];
  excludeId?: CommonType.IdType | null;
}) {
  return request<Api.GovernanceStandard.AutoFillResult>({
    url: '/governance/standard/qualifier/auto-fill',
    method: 'post',
    data
  });
}

export function fetchFormalCheckDq(data: Record<string, any>) {
  return request<Api.GovernanceStandard.FormalCheckReport>({
    url: '/governance/standard/qualifier/formal-check',
    method: 'post',
    data
  });
}

export function fetchSaveStdQualifier(data: Record<string, any>) {
  return request<Record<string, any>>({
    url: '/governance/standard/qualifier',
    method: 'post',
    data
  });
}

export function fetchSubmitStdQualifier(
  dqId: CommonType.IdType,
  params?: { reason?: string; resubmitOrderId?: CommonType.IdType }
) {
  return request<Api.GovernanceStandard.StdChangeOrder>({
    url: `/governance/standard/qualifier/${dqId}/submit`,
    method: 'post',
    params
  });
}

export function fetchDeleteStdQualifier(dqId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/qualifier/${dqId}`,
    method: 'delete'
  });
}

// ==================== 清洗规则、多引擎 UDF 注册中心 & 201 归一化沙盒 ====================

export function fetchStdUdfRules(params?: {
  ruleCategory?: string;
  implType?: string;
  keyword?: string;
  enabled?: string;
}) {
  return request<Api.GovernanceStandard.StdUdfRule[]>({
    url: '/governance/standard/rule-registry/list',
    method: 'get',
    params
  });
}

export function fetchSaveStdUdfRule(data: Record<string, any>) {
  return request<Api.GovernanceStandard.StdUdfRule>({
    url: '/governance/standard/rule-registry',
    method: 'post',
    data
  });
}

export function fetchDeleteStdUdfRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/rule-registry/${ruleId}`,
    method: 'delete'
  });
}

export function fetchRunStdRuleSandbox(data: {
  dialect?: string;
  tableName?: string;
  columnName?: string;
  rawValue?: string;
  normRuleType?: string;
  internalId?: string;
  deId?: CommonType.IdType | null;
  ruleBindings?: Api.GovernanceStandard.RuleBindingItem[];
}) {
  return request<Api.GovernanceStandard.RuleSandboxResponse>({
    url: '/governance/standard/rule-registry/sandbox',
    method: 'post',
    data
  });
}

// ==================== GA/T 541 审批工作台、账户真实审批权限 & 永久归档库 ====================

export function fetchMyStdApprovalAuth() {
  return request<Api.GovernanceStandard.StdUserApprovalAuth>({
    url: '/governance/standard/approval/my-permissions',
    method: 'get'
  });
}

export function fetchStdApprovalOrders(params?: {
  scope?: 'MY_TODO' | 'MY_SUBMITTED' | 'ALL';
  orderStatus?: string;
  requiredRole?: string;
  targetType?: string;
  keyword?: string;
}) {
  return request<Api.GovernanceStandard.StdChangeOrder[]>({
    url: '/governance/standard/approval/list',
    method: 'get',
    params
  });
}

export function fetchStdApprovalDecision(
  orderId: CommonType.IdType,
  data: { action: 'APPROVE' | 'RETURN' | 'REJECT'; opinion?: string }
) {
  return request<Api.GovernanceStandard.StdChangeOrder>({
    url: `/governance/standard/approval/${orderId}/decision`,
    method: 'post',
    data
  });
}

export function fetchStdWithdrawOrder(orderId: CommonType.IdType, reason?: string) {
  return request<Api.GovernanceStandard.StdChangeOrder>({
    url: `/governance/standard/approval/${orderId}/withdraw`,
    method: 'post',
    params: { reason }
  });
}

export function fetchStdDeprecate(data: {
  targetType: Api.GovernanceStandard.StdTargetType;
  targetId: CommonType.IdType;
  replaceTargetId?: CommonType.IdType | null;
  reason: string;
}) {
  return request<Api.GovernanceStandard.StdChangeOrder>({
    url: '/governance/standard/approval/deprecate',
    method: 'post',
    data
  });
}

export function fetchStdArchives(params?: { targetType?: string; finalStatus?: string; keyword?: string }) {
  return request<Api.GovernanceStandard.StdArchive[]>({
    url: '/governance/standard/archive/list',
    method: 'get',
    params
  });
}

// ==================== 批次 2：客户非标码表池、智能落码、双引擎转码与 232 脏码隔离 ====================

export function fetchStdSourceCodeSets(params?: { sourceSystemCode?: string; status?: string; keyword?: string }) {
  return request<Api.GovernanceStandard.StdSourceCodeSet[]>({
    url: '/governance/standard/mapping/source-code-set/list',
    method: 'get',
    params
  });
}

export function fetchStdSourceCodeSetDetail(sourceSetId: CommonType.IdType) {
  return request<Api.GovernanceStandard.StdSourceCodeSet>({
    url: `/governance/standard/mapping/source-code-set/${sourceSetId}`,
    method: 'get'
  });
}

export function fetchExtractColumnToSourceCodeSet(params: {
  columnId: CommonType.IdType;
  suggestedCodeSetId?: CommonType.IdType | null;
  forceLiveSample?: boolean;
}) {
  return request<Api.GovernanceStandard.StdSourceCodeSet>({
    url: '/governance/standard/mapping/source-code-set/extract-from-column',
    method: 'post',
    params
  });
}

export function fetchSaveStdSourceCodeSet(data: Record<string, any>) {
  return request<Api.GovernanceStandard.StdSourceCodeSet>({
    url: '/governance/standard/mapping/source-code-set',
    method: 'post',
    data
  });
}

export function fetchDeleteStdSourceCodeSet(sourceSetId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/mapping/source-code-set/${sourceSetId}`,
    method: 'delete'
  });
}

export function fetchPromoteStdSourceCodeSet(
  sourceSetId: CommonType.IdType,
  data: { codeSetCode?: string; codeSetName?: string; stdLevel?: string; submitForApproval?: boolean }
) {
  return request<Record<string, any>>({
    url: `/governance/standard/mapping/source-code-set/${sourceSetId}/promote`,
    method: 'post',
    data
  });
}

export function fetchSniffAndMatchCodes(data: {
  codeSetId: CommonType.IdType;
  sourceSystemCode?: string;
  columnId?: CommonType.IdType | null;
  sourceSetId?: CommonType.IdType | null;
  deepSample?: boolean;
  manualValues?: Array<{ sourceCode: string; sourceName?: string; sampleCount?: number }>;
}) {
  return request<Api.GovernanceStandard.StdSniffMatchVo>({
    url: '/governance/standard/mapping/sniff',
    method: 'post',
    data
  });
}

export function fetchPreviewMaskedSamples(data: {
  columnId: CommonType.IdType;
  rawValue: string;
  deId?: CommonType.IdType | null;
  limit?: number;
}) {
  return request<Record<string, any>[]>({
    url: '/governance/standard/mapping/sample-rows',
    method: 'post',
    data
  });
}

export function fetchDiscoverCodeSets(data: {
  columnId?: CommonType.IdType | null;
  sourceSetId?: CommonType.IdType | null;
  hintName?: string;
  manualValues?: Array<{ sourceCode: string; sourceName?: string; sampleCount?: number }>;
  allowLiveSample?: boolean;
  forceLiveSample?: boolean;
  scope?: 'STANDARD' | 'SOURCE' | 'ALL';
  nameFilter?: string;
  topK?: number;
}) {
  return request<Api.GovernanceStandard.StdCodeSetDiscoverVo>({
    url: '/governance/standard/mapping/discover-code-sets',
    method: 'post',
    data
  });
}

export function fetchDiagnoseFieldTranslation(data: {
  codeSetId: CommonType.IdType;
  columnId?: CommonType.IdType | null;
  sourceSystemCode?: string;
  forceLiveSample?: boolean;
  distinctLimit?: number;
  manualValues?: Array<{ sourceCode: string; sourceName?: string; sampleCount?: number }>;
}) {
  return request<Api.GovernanceStandard.StdFieldDiagnosisVo>({
    url: '/governance/standard/mapping/diagnose-field',
    method: 'post',
    data
  });
}

export function fetchResolveSourceSystem(params: {
  tableId?: CommonType.IdType | null;
  dsId?: CommonType.IdType | null;
  hintIntJobId?: CommonType.IdType | null;
}) {
  return request<Api.GovernanceStandard.ResolvedSourceSystem>({
    url: '/governance/standard/mapping/resolve-source-system',
    method: 'get',
    params
  });
}

export function fetchScanSourceDictCandidates(params: { dsId: CommonType.IdType; keyword?: string }) {
  return request<Api.GovernanceStandard.DictTableCandidate[]>({
    url: '/governance/standard/mapping/source-code-set/scan-candidates',
    method: 'get',
    params
  });
}

export function fetchPreviewGroupedDict(data: {
  tableId: CommonType.IdType;
  typeColName: string;
  codeColName: string;
  nameColName: string;
  typeLabelColName?: string;
  masterTypeTableId?: CommonType.IdType | null;
  keyword?: string;
}) {
  return request<Api.GovernanceStandard.GroupedDictPreview>({
    url: '/governance/standard/mapping/source-code-set/preview-groups',
    method: 'post',
    data
  });
}

export function fetchBatchExtractSourceDicts(data: {
  dsId: CommonType.IdType;
  sourceSystemCode?: string;
  sourceSystemName?: string;
  items: Array<{
    tableId: CommonType.IdType;
    extractMode: 'SINGLE_TABLE' | 'GROUPED_DICT' | string;
    codeColName: string;
    nameColName: string;
    parentColName?: string;
    typeColName?: string;
    groups?: Array<{ typeValue: string; displayName: string }>;
    setName?: string;
  }>;
}) {
  return request<Api.GovernanceStandard.BatchExtractResult>({
    url: '/governance/standard/mapping/source-code-set/batch-extract',
    method: 'post',
    data
  });
}

export function fetchDiscoverSourceDictForTable(tableId: CommonType.IdType, allowLiveSample = true) {
  return request<Api.GovernanceStandard.ColSourceDictRelVo[]>({
    url: `/governance/standard/mapping/source-dict-rel/discover-for-table/${tableId}`,
    method: 'post',
    params: { allowLiveSample }
  });
}

export function fetchDiscoverSourceDictForDict(
  sourceSetId: CommonType.IdType,
  params?: { targetDsId?: CommonType.IdType | null; allowLiveSample?: boolean }
) {
  return request<Api.GovernanceStandard.ColSourceDictRelVo[]>({
    url: `/governance/standard/mapping/source-dict-rel/discover-for-dict/${sourceSetId}`,
    method: 'post',
    params
  });
}

export function fetchListTableSourceDictRels(tableId: CommonType.IdType) {
  return request<Api.GovernanceStandard.ColSourceDictRelVo[]>({
    url: `/governance/standard/mapping/source-dict-rel/table/${tableId}`,
    method: 'get'
  });
}

export function fetchListDictSourceDictRels(sourceSetId: CommonType.IdType) {
  return request<Api.GovernanceStandard.ColSourceDictRelVo[]>({
    url: `/governance/standard/mapping/source-dict-rel/dict/${sourceSetId}`,
    method: 'get'
  });
}

export function fetchConfirmSourceDictRel(relId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/mapping/source-dict-rel/${relId}/confirm`,
    method: 'post'
  });
}

export function fetchRejectSourceDictRel(relId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/mapping/source-dict-rel/${relId}/reject`,
    method: 'post'
  });
}

export function fetchBindColumnToSourceDict(columnId: CommonType.IdType, sourceSetId: CommonType.IdType) {
  return request<Record<string, any>>({
    url: '/governance/standard/mapping/source-dict-rel/bind',
    method: 'post',
    params: { columnId, sourceSetId }
  });
}

export function fetchStdCrosswalkMappings(params?: {
  codeSetId?: CommonType.IdType | null;
  sourceSystemCode?: string;
  mappingAction?: string;
  confirmStatus?: string;
  keyword?: string;
}) {
  return request<Api.GovernanceStandard.StdCodeMapping[]>({
    url: '/governance/standard/mapping/crosswalk/list',
    method: 'get',
    params
  });
}

export function fetchBatchConfirmCrosswalk(data: {
  codeSetId: CommonType.IdType;
  sourceSystemCode: string;
  dsId?: CommonType.IdType | null;
  tableId?: CommonType.IdType | null;
  columnId?: CommonType.IdType | null;
  tableName?: string;
  columnName?: string;
  sourceSetId?: CommonType.IdType | null;
  totalInputRows?: number;
  items: Array<{
    sourceCode: string;
    sourceName?: string;
    targetCode?: string;
    mappingAction: string;
    matchLevel?: string;
    confidenceScore?: number;
    guardFlagged?: boolean;
    sampleCount?: number;
    sampleRatio?: number;
    remark?: string;
  }>;
}) {
  return request<Record<string, any>>({
    url: '/governance/standard/mapping/crosswalk/batch-confirm',
    method: 'post',
    data
  });
}

export function fetchDeleteStdCrosswalk(mappingId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/mapping/crosswalk/${mappingId}`,
    method: 'delete'
  });
}

export function fetchStdSynonymKb(params?: { codeSetId?: CommonType.IdType | null; keyword?: string }) {
  return request<Api.GovernanceStandard.StdCodeSynonymKb[]>({
    url: '/governance/standard/mapping/synonym-kb/list',
    method: 'get',
    params
  });
}

export function fetchDeleteStdSynonymKb(kbId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/mapping/synonym-kb/${kbId}`,
    method: 'delete'
  });
}

export function fetchExportCoFillExcel(data: {
  codeSetId: CommonType.IdType;
  sourceSystemCode: string;
  tableName?: string;
  columnName?: string;
  proposals: Api.GovernanceStandard.MatchProposal[];
}) {
  return request<Blob, 'blob'>({
    url: '/governance/standard/mapping/co-fill/export',
    method: 'post',
    data,
    responseType: 'blob'
  });
}

export function fetchImportCoFillExcel(formData: FormData) {
  return request<Api.GovernanceStandard.CoFillImportResult>({
    url: '/governance/standard/mapping/co-fill/import',
    method: 'post',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' }
  });
}

export function fetchCompileTranscodeSql(data: {
  codeSetId: CommonType.IdType;
  sourceSystemCode?: string;
  dialect?: string;
  tableName?: string;
  columnName?: string;
  pkColumn?: string;
  overrideMode?: string;
  deId?: CommonType.IdType | null;
}) {
  return request<Api.GovernanceStandard.TranscodeCompileResult>({
    url: '/governance/standard/mapping/transcode/compile',
    method: 'post',
    data
  });
}

export function fetchMaterializeCrosswalk(data: {
  codeSetId: CommonType.IdType;
  sourceSystemCode?: string;
  targetDsId?: CommonType.IdType | null;
  schemaName?: string;
}) {
  return request<Api.GovernanceStandard.MaterializeResult>({
    url: '/governance/standard/mapping/transcode/materialize',
    method: 'post',
    data
  });
}

export function fetchStdDirtyQuarantines(params?: {
  codeSetId?: CommonType.IdType | null;
  handleStatus?: string;
  quarantineType?: string;
  sourceSystemCode?: string;
  keyword?: string;
}) {
  return request<Api.GovernanceStandard.StdDirtyQuarantine[]>({
    url: '/governance/standard/mapping/quarantine/list',
    method: 'get',
    params
  });
}

export function fetchStdQuarantineStats(params?: { codeSetId?: CommonType.IdType | null }) {
  return request<Api.GovernanceStandard.StdQuarantineStats>({
    url: '/governance/standard/mapping/quarantine/stats',
    method: 'get',
    params
  });
}

export function fetchFixStdQuarantine(
  quarantineId: CommonType.IdType,
  data: {
    action: 'MAP_FIX' | 'PROMOTE_ITEM' | 'DISMISS';
    targetCode?: string;
    newCodeValue?: string;
    newCodeName?: string;
    opinion?: string;
  }
) {
  return request<Record<string, any>>({
    url: `/governance/standard/mapping/quarantine/${quarantineId}/fix`,
    method: 'post',
    data
  });
}

// ==================== 批次 3：公共数据项、逻辑模型与物理列智能贯标 ====================

export function fetchStdPublicItems(params?: { keyword?: string; deId?: CommonType.IdType | null }) {
  return request<Api.GovernanceStandard.StdPublicItemVo[]>({
    url: '/governance/standard/model/public-item/list',
    method: 'get',
    params
  });
}

export function fetchStdPublicItemPage(params?: {
  keyword?: string;
  deId?: CommonType.IdType | null;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceStandard.StdPublicItemPage>({
    url: '/governance/standard/model/public-item/page',
    method: 'get',
    params
  });
}

export function fetchSaveStdPublicItem(data: Record<string, any>) {
  return request<Api.GovernanceStandard.StdPublicItem>({
    url: '/governance/standard/model/public-item',
    method: 'post',
    data
  });
}

export function fetchDeleteStdPublicItem(itemId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/model/public-item/${itemId}`,
    method: 'delete'
  });
}

export function fetchStdLogicalModels(params?: { keyword?: string; orgLayerCode?: string; status?: string }) {
  return request<Api.GovernanceStandard.StdLogicalModel[]>({
    url: '/governance/standard/model/list',
    method: 'get',
    params
  });
}

export function fetchStdLogicalModelPage(params?: {
  keyword?: string;
  orgLayerCode?: string;
  status?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceStandard.StdLogicalModelPage>({
    url: '/governance/standard/model/page',
    method: 'get',
    params
  });
}

export function fetchStdLogicalModelDetail(modelId: CommonType.IdType) {
  return request<Api.GovernanceStandard.StdLogicalModelDetail>({
    url: `/governance/standard/model/${modelId}`,
    method: 'get'
  });
}

export function fetchSaveStdLogicalModel(data: Record<string, any>) {
  return request<Api.GovernanceStandard.StdLogicalModel>({
    url: '/governance/standard/model',
    method: 'post',
    data
  });
}

export function fetchDeleteStdLogicalModel(modelId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/model/${modelId}`,
    method: 'delete'
  });
}

export function fetchSaveStdModelField(data: Record<string, any>) {
  return request<Api.GovernanceStandard.StdModelField>({
    url: '/governance/standard/model/field',
    method: 'post',
    data
  });
}

export function fetchDeleteStdModelField(fieldId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/model/field/${fieldId}`,
    method: 'delete'
  });
}

export function fetchBatchImportPublicItemsToModel(modelId: CommonType.IdType, publicItemIds: CommonType.IdType[]) {
  return request<Api.GovernanceStandard.StdLogicalModelDetail>({
    url: `/governance/standard/model/${modelId}/import-public-items`,
    method: 'post',
    data: publicItemIds
  });
}

export function fetchFixModelLinkWithPairs(modelId: CommonType.IdType) {
  return request<Api.GovernanceStandard.StdLogicalModelDetail>({
    url: `/governance/standard/model/${modelId}/fix-link-with`,
    method: 'post'
  });
}

export function fetchCompileModelDdl(
  modelId: CommonType.IdType,
  params: { dialect?: string; includeGa240CommonCols?: boolean; includeDualTrackCols?: boolean }
) {
  return request<Api.GovernanceStandard.ModelDdlCompileResult>({
    url: `/governance/standard/model/${modelId}/ddl`,
    method: 'get',
    params
  });
}

export function fetchStdTableColumnCompliance(tableId: CommonType.IdType) {
  return request<Api.GovernanceStandard.StdColumnComplianceVo[]>({
    url: `/governance/standard/model/column-compliance/${tableId}`,
    method: 'get'
  });
}

export function fetchRecommendTableColumnMappings(tableId: CommonType.IdType) {
  return request<Api.GovernanceStandard.StdColumnComplianceVo[]>({
    url: `/governance/standard/model/column-compliance/${tableId}/recommend`,
    method: 'post'
  });
}

export function fetchConfirmStdColumnMapping(data: {
  mappingId?: CommonType.IdType | null;
  columnId: CommonType.IdType;
  deId: CommonType.IdType;
  dqId?: CommonType.IdType | null;
  dqIdsJson?: CommonType.IdType[];
  publicItemId?: CommonType.IdType | null;
  codeSetId?: CommonType.IdType | null;
  mappingSource?: string;
  triggerLineageSecurityScan?: boolean;
  remark?: string;
  recommendedTop1DeId?: CommonType.IdType | null;
  recommendedScore?: number | null;
  actionType?: string;
}) {
  return request<Record<string, any>>({
    url: '/governance/standard/model/column-compliance/confirm',
    method: 'post',
    data
  });
}

export function fetchExemptStdColumnMapping(mappingId: CommonType.IdType, reason?: string) {
  return request<void>({
    url: `/governance/standard/model/column-compliance/${mappingId}/exempt`,
    method: 'post',
    params: { reason }
  });
}

export function fetchUnbindStdColumnMapping(mappingId: CommonType.IdType) {
  return request<void>({
    url: `/governance/standard/model/column-compliance/${mappingId}`,
    method: 'delete'
  });
}
