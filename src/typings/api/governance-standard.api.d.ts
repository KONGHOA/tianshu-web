declare namespace Api {
  namespace GovernanceStandard {
    type StdStatus = '原始' | '草案' | '征求意见' | '报批' | '标准' | '未批准' | '废止';
    type StdTargetType = 'DE' | 'DQ' | 'CODE_SET';
    type StdActionType = 'CREATE' | 'CHANGE' | 'DEPRECATE';
    type StdOrderStatus = 'PENDING' | 'RETURNED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
    type StdRole = 'A3' | 'A2.1' | 'A2.2' | 'A1';
    type StdDataType = 'string' | 'numeric' | 'date' | 'datetime' | 'timestamp' | 'time' | 'boolean' | 'binary';
    type StdValueDomainType = 'CODE_SET' | 'REFERENCE' | 'INLINE_ENUM' | 'RULE_EXPR' | 'NONE';
    type StdRuleCategory = 'CLEAN' | 'VALIDATE' | 'MASK' | 'CUSTOM_UDF';
    type StdImplType = 'BUILTIN_OP' | 'SQL_EXPR' | 'ENGINE_UDF';
    type StdTriggerStage = 'PRE_TRANSCODE' | 'POST_VALIDATE' | 'EXPORT_MASK';
    type StdOnErrorPolicy = 'ROUTE_232_QUARANTINE' | 'KEEP_RAW' | 'SET_NULL' | 'ABORT';
    type StdSecurityDerivePolicy = 'AUTO_FILL_EMPTY' | 'FORCE_OVERRIDE' | 'MANUAL_REVIEW';

    interface PinyinCharOption {
      ch: string;
      options: string[];
      selected: string;
    }

    interface AutoFillResult {
      cnPinyin: string;
      identifier: string;
      conflicted: boolean;
      trace: string;
      charOptions: PinyinCharOption[];
    }

    interface FormalCheckItem {
      code: string;
      label: string;
      passed: boolean;
      level: 'PASS' | 'WARN' | 'ERROR';
      message: string;
    }

    interface FormalCheckReport {
      passed: boolean;
      errorCount: number;
      warningCount: number;
      items: FormalCheckItem[];
    }

    interface DiffItem {
      field: string;
      label: string;
      category: string;
      mandatory: boolean;
      before: string;
      after: string;
    }

    interface AuditLogItem {
      time: string;
      role: string;
      operator: string;
      action: string;
      fromStage: string;
      toStage: string;
      opinion: string;
    }

    interface DeRelationItem {
      relationType: string;
      targetDeId?: CommonType.IdType | null;
      targetInternalId?: string;
      targetCnName?: string;
      remark?: string;
    }

    interface DeFusionItem {
      orgType: string;
      orgLabel?: string;
      code: string;
    }

    interface UdfParamDef {
      name: string;
      label: string;
      type: string;
      defaultValue?: string;
      required?: boolean;
    }

    interface StdOverview {
      documentCount: number;
      codeSetTotalCount: number;
      codeSetStandardCount: number;
      codeItemTotalCount: number;
      deTotalCount: number;
      deStandardCount: number;
      dqTotalCount: number;
      dqStandardCount: number;
      udfRuleCount: number;
      pendingOrderCount: number;
      returnedOrderCount: number;
      myTodoOrderCount: number;
      myReturnedOrderCount: number;
      archiveTotalCount: number;
      deWithCodeSetCount: number;
      deWithRuleChainCount: number;
      deWithSecurityRuleCount: number;
      crosswalkMappingCount?: number;
      sourceCodeSetCount?: number;
      approvalMode: string;
    }

    interface StdUserApprovalAuth {
      userId?: CommonType.IdType | null;
      username: string;
      nickname: string;
      deptName: string;
      superAdmin: boolean;
      canSubmit: boolean;
      canManageRules: boolean;
      approvalRoles: string[];
      roleLabels: string[];
    }

    interface StdDocument {
      docId: CommonType.IdType;
      docCode: string;
      docName: string;
      docType: string;
      publishOrg?: string;
      publishDate?: string;
      effectiveDate?: string;
      expireDate?: string;
      status: string;
      filePath?: string;
      summary?: string;
      remark?: string;
      createTime?: string;
    }

    interface StdCodeSet {
      codeSetId: CommonType.IdType;
      codeSetCode: string;
      codeSetName: string;
      stdRef?: string;
      docId?: CommonType.IdType | null;
      stdLevel: string;
      structureType: 'FLAT' | 'TREE' | string;
      codeLengthRule?: string;
      majorVer: number;
      minorVer: number;
      status: StdStatus | string;
      ownerOrg?: string;
      submitOrg?: string;
      registerOrg?: string;
      drafter?: string;
      approveDate?: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      transcodeMode: 'AUTO' | 'INLINE_CASE' | 'LOOKUP_JOIN' | string;
      lookupThreshold: number;
      unmatchedDefaultPolicy: string;
      fallbackCodeValue?: string;
      description?: string;
      remark?: string;
      itemCount: number;
      refCount: number;
      updateTime?: string;
      activeOrderId?: CommonType.IdType | null;
      activeOrderNo?: string;
      activeOrderStage?: string;
      activeOrderStatus?: StdOrderStatus | string;
      activeOrderAction?: StdActionType | string;
      activeOrderRequiredRole?: string;
    }

    interface StdCodeItem {
      itemId: CommonType.IdType;
      codeSetId: CommonType.IdType;
      codeValue: string;
      codeName: string;
      enName?: string;
      shortName?: string;
      parentCodeValue?: string;
      levelNo: number;
      fullPath?: string;
      validFlag: '0' | '1';
      successorCode?: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      sortNum: number;
      description?: string;
      remark?: string;
    }

    interface CodeItemTreeNode {
      item: StdCodeItem;
      children: CodeItemTreeNode[];
    }

    interface RefDeSummary {
      deId: CommonType.IdType;
      internalId: string;
      cnName: string;
      identifier: string;
      versionLabel: string;
      status: string;
    }

    interface StdCodeSetDetail {
      codeSet: StdCodeSet;
      docCode?: string;
      docName?: string;
      items: StdCodeItem[];
      itemTree: CodeItemTreeNode[];
      referencingElements: RefDeSummary[];
      formalCheckReport: FormalCheckReport;
      activeOrderId?: CommonType.IdType | null;
      activeOrderStage?: string;
      activeOrderStatus?: string;
    }

    interface StdDataElement {
      deId: CommonType.IdType;
      internalId: string;
      legacyId?: string;
      cnName: string;
      enName?: string;
      cnPinyin?: string;
      identifier: string;
      contextDesc?: string;
      majorVer: number;
      minorVer: number;
      dictVer?: string;
      synonyms?: string;
      description: string;
      objectClass: string;
      propertyTerm: string;
      appConstraint?: string;
      classScheme?: string;
      classValue?: string;
      relationsJson?: DeRelationItem[];
      repTerm: string;
      dataType: StdDataType | string;
      dataFormat: string;
      valueDomainType: StdValueDomainType | string;
      codeSetId?: CommonType.IdType | null;
      valueDomainDesc?: string;
      normFlag: '0' | '1';
      normRuleType?: string;
      normCode?: string;
      normRuleDesc?: string;
      unit?: string;
      status: StdStatus | string;
      submitOrg: string;
      registerOrg?: string;
      drafter?: string;
      approveDate?: string;
      fusionsJson?: DeFusionItem[];
      remark?: string;
      docId?: CommonType.IdType | null;
      classificationRuleId?: CommonType.IdType | null;
      defaultFieldCategory?: string;
      defaultSensitivityCategory?: string;
      defaultRecordSensitivity?: string;
      defaultMaskStrategy?: string;
      securityDerivePolicy?: StdSecurityDerivePolicy | string;
      refCount: number;
      updateTime?: string;
      activeOrderId?: CommonType.IdType | null;
      activeOrderNo?: string;
      activeOrderStage?: string;
      activeOrderStatus?: StdOrderStatus | string;
      activeOrderAction?: StdActionType | string;
      activeOrderRequiredRole?: string;
    }

    interface RuleBindingItem {
      relId?: CommonType.IdType | null;
      ruleId: CommonType.IdType;
      ruleCode?: string;
      ruleName?: string;
      ruleCategory?: string;
      implType?: string;
      funcSignature?: string;
      triggerStage: StdTriggerStage | string;
      sortOrder: number;
      paramsJson?: Record<string, any>;
      onErrorPolicy: StdOnErrorPolicy | string;
      enabled?: '0' | '1';
      remark?: string;
    }

    interface CompiledRuleChain {
      dialect: string;
      columnExpr: string;
      preTranscodeExpr: string;
      postValidateCondition: string;
      exportMaskExpr: string;
      onErrorPolicy: string;
      compiledSelectSql: string;
      stepNotes: string[];
    }

    interface StdDataElementDetail {
      dataElement: StdDataElement;
      versionLabel: string;
      docCode?: string;
      docName?: string;
      codeSetCode?: string;
      codeSetName?: string;
      codeSetVersion?: string;
      classificationRuleCode?: string;
      classificationRuleName?: string;
      ruleBindings: RuleBindingItem[];
      compiledPreview?: CompiledRuleChain | null;
      formalCheckReport: FormalCheckReport;
      activeOrderId?: CommonType.IdType | null;
      activeOrderStage?: string;
      activeOrderStatus?: string;
    }

    type StdDataElementPage = Api.Common.PaginatingQueryRecord<StdDataElement>;
    type StdCodeSetPage = Api.Common.PaginatingQueryRecord<StdCodeSet>;
    type StdCodeItemPage = Api.Common.PaginatingQueryRecord<StdCodeItem>;
    type StdQualifierPage = Api.Common.PaginatingQueryRecord<StdQualifier>;
    type StdPublicItemPage = Api.Common.PaginatingQueryRecord<StdPublicItemVo>;
    type StdLogicalModelPage = Api.Common.PaginatingQueryRecord<StdLogicalModel>;

    interface StdDataElementSummary {
      total: number;
      published: number;
      publishedChanging: number;
      reviewing: number;
      draft: number;
      rejected: number;
      deprecated: number;
      withCodeSet: number;
      withSecurity: number;
    }

    interface StdQualifierSummary {
      total: number;
      published: number;
      publishedChanging: number;
      reviewing: number;
      draft: number;
      rejected: number;
      deprecated: number;
      disambiguated: number;
    }

    interface StdQualifier {
      dqId: CommonType.IdType;
      internalId: string;
      cnName: string;
      cnPinyin?: string;
      identifier: string;
      category?: string;
      synonyms?: string;
      description: string;
      disambigNote?: string;
      majorVer: number;
      minorVer: number;
      status: StdStatus | string;
      submitOrg: string;
      registerOrg?: string;
      drafter?: string;
      approveDate?: string;
      docId?: CommonType.IdType | null;
      remark?: string;
      refCount: number;
      updateTime?: string;
      activeOrderId?: CommonType.IdType | null;
      activeOrderNo?: string;
      activeOrderStage?: string;
      activeOrderStatus?: StdOrderStatus | string;
      activeOrderAction?: StdActionType | string;
      activeOrderRequiredRole?: string;
    }

    interface StdUdfRule {
      ruleId: CommonType.IdType;
      ruleCode: string;
      ruleName: string;
      ruleCategory: StdRuleCategory | string;
      implType: StdImplType | string;
      validatorCode?: string;
      dialectImplJson?: Record<string, string>;
      jarUri?: string;
      className?: string;
      funcSignature?: string;
      paramSchemaJson?: UdfParamDef[];
      sampleInput?: string;
      sampleOutput?: string;
      isBuiltin: '0' | '1';
      enabled: '0' | '1';
      description?: string;
      remark?: string;
      updateTime?: string;
    }

    interface StdChangeOrder {
      orderId: CommonType.IdType;
      orderNo: string;
      targetType: StdTargetType | string;
      targetId: CommonType.IdType;
      targetInternalId: string;
      targetName: string;
      actionType: StdActionType | string;
      stage: string;
      requiredRole: StdRole | string;
      orderStatus: StdOrderStatus | string;
      baseVersion?: string;
      proposedVersion?: string;
      changeReason?: string;
      snapshotBefore?: Record<string, any>;
      snapshotAfter?: Record<string, any>;
      diffOps?: DiffItem[];
      formalCheckReport?: FormalCheckReport;
      replaceTargetId?: CommonType.IdType | null;
      approvalMode: string;
      auditLogs?: AuditLogItem[];
      submitterName?: string;
      submitOrg?: string;
      submittedTime?: string;
      finishedTime?: string;
      createBy?: CommonType.IdType | null;
      createTime?: string;
    }

    interface StdArchive {
      archiveId: CommonType.IdType;
      orderId?: CommonType.IdType | null;
      targetType: StdTargetType | string;
      targetId: CommonType.IdType;
      internalId: string;
      cnName: string;
      versionLabel: string;
      finalStatus: string;
      reason?: string;
      replacedBy?: string;
      snapshotJson: Record<string, any>;
      codeItemsSnapshot?: Record<string, any>[];
      auditLogs?: AuditLogItem[];
      archivedByName?: string;
      archivedTime: string;
    }

    interface ClassificationRuleOption {
      ruleId: CommonType.IdType;
      ruleCode: string;
      ruleName: string;
      entityCategory: string;
      validatorCode?: string;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      suggestedRecordSensitivity?: string;
      maskStrategy?: string;
    }

    interface PhysicalColumnOption {
      columnId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName: string;
      columnName: string;
      dataType?: string;
      dataLength?: number;
      displayComment?: string;
      stdDeCode?: string;
      recognizedEntityType?: string;
    }

    interface PhysicalColumnExtract {
      columnId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName: string;
      columnName: string;
      cnName: string;
      cnPinyin: string;
      identifier: string;
      description: string;
      objectClass: string;
      propertyTerm: string;
      repTerm: string;
      dataType: string;
      dataFormat: string;
      suggestedClassificationRuleId?: CommonType.IdType | null;
      defaultFieldCategory?: string;
      defaultSensitivityCategory?: string;
      defaultRecordSensitivity?: string;
      defaultMaskStrategy?: string;
      charOptions: PinyinCharOption[];
    }

    interface SandboxStepTrace {
      stepIndex: number;
      stage: string;
      ruleCode: string;
      ruleName: string;
      implType: string;
      inputValue: string;
      outputValue: string;
      valid: boolean;
      note: string;
    }

    interface SandboxResult {
      rawValue: string;
      cleanedValue: string;
      validatePassed: boolean;
      maskedValue: string;
      finalFlag: string;
      traces: SandboxStepTrace[];
    }

    interface RuleSandboxResponse {
      rawValue?: string;
      normRuleType?: string;
      normalizedValue?: string;
      reversedNormCode?: string;
      compiledChain?: CompiledRuleChain | null;
      sandboxResult?: SandboxResult | null;
    }

    // ==================== 批次 2：智能落码、双引擎转码与 232 脏码隔离 ====================

    type MappingAction = 'MAP' | 'DIRTY_ISOLATE' | 'KEEP_RAW';
    type MatchBucket = 'HIGH_CONFIDENCE' | 'MEDIUM_REVIEW' | 'LOW_DIRTY';
    type QuarantineHandleStatus = 'OPEN' | 'MAPPED_FIXED' | 'PROMOTED' | 'DISMISSED';

    interface SourceCodeItemEntry {
      code: string;
      name?: string;
      count?: number;
    }

    interface StdSourceCodeSet {
      sourceSetId: CommonType.IdType;
      sourceSystemCode: string;
      sourceSystemName?: string;
      dsId?: CommonType.IdType | null;
      sourceTableId?: CommonType.IdType | null;
      extractMode?: 'MANUAL' | 'SINGLE_TABLE' | 'GROUPED_DICT' | 'EXCEL' | string;
      typeColName?: string;
      typeColValue?: string;
      codeColName?: string;
      nameColName?: string;
      parentColName?: string;
      setName: string;
      rawTableName?: string;
      suggestedCodeSetId?: CommonType.IdType | null;
      promotedCodeSetId?: CommonType.IdType | null;
      itemsJson?: SourceCodeItemEntry[];
      suggestedCandidatesJson?: Array<{
        codeSetId: CommonType.IdType;
        codeSetCode: string;
        codeSetName: string;
        totalScore: number;
        valueHitRatio?: number;
        nameHitRatio?: number;
        matchReason?: string;
        matchedSamples?: string[];
      }>;
      itemCount: number;
      truncated?: '0' | '1' | string;
      status: 'PENDING' | 'MAPPED' | 'PROMOTED' | string;
      remark?: string;
      updateTime?: string;
    }

    interface StdCodeMapping {
      mappingId: CommonType.IdType;
      codeSetId: CommonType.IdType;
      sourceSystemCode: string;
      dsId?: CommonType.IdType | null;
      sourceCode: string;
      sourceCodeNorm: string;
      sourceName?: string;
      targetCode?: string;
      mappingAction: MappingAction | string;
      matchLevel?: string;
      confidenceScore?: number;
      guardFlagged?: '0' | '1';
      sampleCount?: number;
      sampleRatio?: number;
      confirmStatus: 'SUGGESTED' | 'CONFIRMED' | string;
      remark?: string;
      updateTime?: string;
    }

    interface StdCodeSynonymKb {
      kbId: CommonType.IdType;
      codeSetId: CommonType.IdType;
      sourceTokenNorm: string;
      targetCode: string;
      hitCount: number;
      sourceOrigin: 'SEED' | 'HUMAN_CONFIRMED' | string;
      remark?: string;
      updateTime?: string;
    }

    interface CandidateOption {
      codeValue: string;
      codeName: string;
      score: number;
      matchHint: string;
    }

    interface MatchProposal {
      sourceCode: string;
      sourceCodeNorm: string;
      sourceName?: string;
      sampleCount: number;
      sampleRatio: number;
      bucket: MatchBucket | string;
      suggestedAction: MappingAction | string;
      suggestedTargetCode?: string;
      suggestedTargetName?: string;
      matchLevel: string;
      confidenceScore: number;
      guardFlagged: boolean;
      reason: string;
      topCandidates: CandidateOption[];
    }

    interface MatchBatchSummary {
      totalSampleRows: number;
      highBucketRows: number;
      highCoverageRatio: number;
      top10CoverageRatio: number;
      totalDistinctCount: number;
      highBucketCount: number;
      mediumBucketCount: number;
      lowBucketCount: number;
      guardFlaggedCount: number;
      proposals: MatchProposal[];
    }

    interface StdSniffMatchVo {
      sniffSource: 'PROFILE_TOP_N' | 'DEEP_DB_SCAN' | 'SOURCE_CODE_SET' | 'MANUAL_PASTE' | string;
      codeSetId: CommonType.IdType;
      codeSetCode: string;
      codeSetName: string;
      sourceSystemCode: string;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      columnId?: CommonType.IdType | null;
      tableName?: string;
      columnName?: string;
      fallbackCodeValue?: string;
      matchedSourceSetId?: CommonType.IdType | null;
      matchedSourceSetName?: string;
      summary: MatchBatchSummary;
      stdItems: StdCodeItem[];
    }

    interface CodeSetDiscoverCandidate {
      candidateKind?: 'STANDARD' | 'SOURCE' | string;
      sourceSetId?: CommonType.IdType | null;
      sourceSystemCode?: string;
      rawTableName?: string;
      codeSetId?: CommonType.IdType | null;
      codeSetCode: string;
      codeSetName: string;
      stdLevel?: string;
      structureType?: string;
      itemCount: number;
      totalScore: number;
      valueHitRatio: number;
      nameHitRatio: number;
      semanticScore: number;
      matchedSamples?: string[];
      matchReason: string;
    }

    interface StdCodeSetDiscoverVo {
      sampleSource: 'PROFILE_TOP_N' | 'LIVE_SAMPLE' | 'SOURCE_CODE_SET' | 'MANUAL_PASTE' | 'NAME_ONLY' | string;
      distinctValueCount: number;
      matchedSourceSetId?: CommonType.IdType | null;
      matchedSourceSetName?: string;
      candidates: CodeSetDiscoverCandidate[];
    }

    interface DiagnosedValueRow {
      rawValue: string;
      sourceName?: string;
      count: number;
      ratio: number;
      hitType: 'STD_DIRECT' | 'CROSSWALK_MAP' | 'UNTRANSLATED' | string;
      targetCode?: string;
      targetName?: string;
      suggestedTargetCode?: string;
      suggestedTargetName?: string;
      reason: string;
    }

    interface StdFieldDiagnosisVo {
      sampleSource: 'PROFILE_TOP_N' | 'LIVE_SAMPLE' | 'MANUAL_PASTE' | string;
      sampled: boolean;
      samplingNote?: string;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      columnId?: CommonType.IdType | null;
      tableName?: string;
      columnName?: string;
      sourceSystemCode: string;
      codeSetId: CommonType.IdType;
      codeSetCode: string;
      codeSetName: string;
      matchedSourceSetId?: CommonType.IdType | null;
      matchedSourceSetName?: string;
      nonNullRows: number;
      stdDirectRows: number;
      crosswalkMappedRows: number;
      untranslatedRows: number;
      translationRate?: number | null;
      stdDirectRate: number;
      crosswalkMappedRate: number;
      untranslatedRate: number;
      totalDistinctCount: number;
      stdDirectDistinctCount: number;
      crosswalkMappedDistinctCount: number;
      untranslatedDistinctCount: number;
      observedCoverageRatio: number;
      untranslatedValues: DiagnosedValueRow[];
      matchedValues: DiagnosedValueRow[];
    }

    interface ResolvedSourceSystem {
      sourceSystemCode: string;
      sourceSystemName: string;
      effectiveDsId?: CommonType.IdType | null;
      twoHopResolved: boolean;
    }

    interface DictTableCandidate {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      tableName: string;
      tableComment?: string;
      rowCount: number;
      columnCount: number;
      suggestedMode: 'SINGLE_TABLE' | 'GROUPED_DICT' | string;
      dictConfidence: number;
      reason: string;
      suggestedTypeCol?: string;
      suggestedCodeCol?: string;
      suggestedNameCol?: string;
      suggestedParentCol?: string;
      allColumns: string[];
      alreadyImported: boolean;
    }

    interface DictGroupItem {
      typeValue: string;
      displayName: string;
      itemCount: number;
      samplePairs: string[];
      alreadyImported: boolean;
    }

    interface GroupedDictPreview {
      tableId: CommonType.IdType;
      tableName: string;
      totalGroupCount: number;
      overGroupLimit: boolean;
      warningMessage?: string;
      groups: DictGroupItem[];
    }

    interface BatchExtractResult {
      createdCount: number;
      updatedCount: number;
      truncatedCount: number;
      failedCount: number;
      warnings: string[];
      sourceSetIds: CommonType.IdType[];
    }

    interface ColSourceDictRelVo {
      relId: CommonType.IdType;
      dsId?: CommonType.IdType | null;
      tableId: CommonType.IdType;
      tableName: string;
      tableComment?: string;
      columnId: CommonType.IdType;
      columnName: string;
      columnComment?: string;
      sourceSetId: CommonType.IdType;
      sourceSystemCode: string;
      sourceSetName: string;
      rawTableName?: string;
      typeColValue?: string;
      dictItemCount: number;
      suggestedCodeSetId?: CommonType.IdType | null;
      inclusionRatio: number;
      reverseCoverage: number;
      confidenceScore: number;
      matchReason: string;
      confirmStatus: 'SUGGESTED' | 'CONFIRMED' | 'REJECTED' | string;
    }

    interface TranscodeCompileResult {
      dialect: string;
      resolvedMode: 'INLINE_CASE' | 'LOOKUP_JOIN' | string;
      threshold: number;
      flattenedRowCount: number;
      routingReason: string;
      ruleChainAttached: boolean;
      transcodeSelectSql: string;
      crosswalkTableDdl: string;
      quarantineTableDdl: string;
      quarantineInsertSql: string;
      reconciliationSql: string;
      replayFixSql: string;
    }

    interface MaterializeResult {
      targetLabel: string;
      tableName: string;
      codeSetCode: string;
      sourceSystemCode: string;
      rowCount: number;
      durationMs: number;
    }

    interface StdDirtyQuarantine {
      quarantineId: CommonType.IdType;
      codeSetId: CommonType.IdType;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      columnId?: CommonType.IdType | null;
      tableName?: string;
      columnName?: string;
      sourceSystemCode: string;
      rawValue: string;
      rawValueNorm: string;
      quarantineType: 'DIRTY_ISOLATE' | 'RAW_PENDING' | string;
      occurrenceCount: number;
      occurrenceRatio?: number;
      totalInputRows?: number;
      maskedSamplesJson?: Record<string, any>[];
      handleStatus: QuarantineHandleStatus | string;
      fixMappingId?: CommonType.IdType | null;
      handleOpinion?: string;
      lastDetectedTime?: string;
      handledTime?: string;
    }

    interface StdQuarantineStats {
      openDirtyCount: number;
      openDirtyRows: number;
      openRawPendingCount: number;
      openRawPendingRows: number;
      fixedCount: number;
      promotedCount: number;
      dismissedCount: number;
      totalInputRows: number;
    }

    interface CoFillImportResult {
      totalRows: number;
      importedCount: number;
      mappedCount: number;
      dirtyCount: number;
      keepRawCount: number;
      skippedErrors: string[];
    }

    // ==================== 批次 3：公共数据项词库、业务标准集/逻辑模型与物理列智能贯标 ====================

    interface StdPublicItem {
      itemId: CommonType.IdType;
      itemCode: string;
      deId: CommonType.IdType;
      dqIdsJson?: CommonType.IdType[];
      qualifierSignature?: string;
      itemName: string;
      itemIdent: string;
      synonymUsed?: string;
      defaultNotNull: '0' | '1';
      defaultMulti: '0' | '1';
      multiSep?: string;
      multiMaxLen?: number | null;
      description?: string;
      defaultQuery: '0' | '1';
      defaultSubscribe: '0' | '1';
      matchModesJson?: string[];
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      validFlag: '0' | '1';
      remark?: string;
      updateTime?: string;
    }

    interface StdPublicItemVo {
      item: StdPublicItem;
      deInternalId?: string;
      deCnName?: string;
      deIdentifier?: string;
      dataType?: string;
      dataFormat?: string;
      codeSetId?: CommonType.IdType | null;
      codeSetCode?: string;
      dqInternalIds: string[];
      dqNames: string[];
      modelRefCount: number;
    }

    interface StdLogicalModel {
      modelId: CommonType.IdType;
      modelCode: string;
      modelName: string;
      businessDomain?: string;
      orgLayerCode?: string;
      refStandards?: string;
      docId?: CommonType.IdType | null;
      versionLabel: string;
      status: 'DRAFT' | 'PUBLISHED' | 'DEPRECATED' | string;
      ownerOrg?: string;
      description?: string;
      remark?: string;
      fieldCount: number;
      updateTime?: string;
    }

    interface StdModelField {
      fieldId: CommonType.IdType;
      modelId: CommonType.IdType;
      publicItemId?: CommonType.IdType | null;
      deId: CommonType.IdType;
      dqIdsJson?: CommonType.IdType[];
      parentGroupDqId?: CommonType.IdType | null;
      sjxbh?: string;
      itemName: string;
      itemIdent: string;
      customIdentFlag: '0' | '1';
      isNotNull: '0' | '1';
      isMulti: '0' | '1';
      multiSep?: string;
      constraintDesc?: string;
      isQuery: '0' | '1';
      isSubscribe: '0' | '1';
      matchModesJson?: string[];
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      description?: string;
      sortNum: number;
    }

    interface EnrichedModelField {
      field: StdModelField;
      deInternalId?: string;
      deCnName?: string;
      deIdentifier?: string;
      dataType?: string;
      dataFormat?: string;
      codeSetCode?: string;
      normFlag?: '0' | '1';
      normCode?: string;
      dqInternalIds: string[];
      dqNames: string[];
    }

    interface LinkWithViolation {
      violationType: 'MISSING_PAIR' | 'NON_ADJACENT' | string;
      sourceFieldId: CommonType.IdType;
      sourceDeId: CommonType.IdType;
      sourceDeInternalId: string;
      sourceDeName: string;
      targetDeId: CommonType.IdType;
      targetDeInternalId: string;
      targetDeName: string;
      sourceDqIds: CommonType.IdType[];
      message: string;
    }

    interface StdLogicalModelDetail {
      model: StdLogicalModel;
      fields: EnrichedModelField[];
      linkWithViolations: LinkWithViolation[];
    }

    interface ModelDdlCompileResult {
      dialect: string;
      tableName: string;
      businessFieldCount: number;
      generatedColumnCount: number;
      linkWithViolations: LinkWithViolation[];
      ddlSql: string;
    }

    interface StdAlignCandidateItem {
      deId: CommonType.IdType;
      deInternalId?: string;
      deCnName?: string;
      deIdentifier?: string;
      deDataType?: string;
      deDataFormat?: string;
      codeSetId?: CommonType.IdType | null;
      codeSetCode?: string;
      codeSetName?: string;
      dqIds?: CommonType.IdType[];
      dqNames?: string[];
      publicItemId?: CommonType.IdType | null;
      confidenceScore?: number;
      matchSource?: string;
      matchReason?: string;
      priorConfirmCount?: number;
      priorDistinctUsers?: number;
      lastConfirmUserName?: string;
    }

    interface StdColumnComplianceVo {
      mappingId?: CommonType.IdType | null;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      columnId: CommonType.IdType;
      columnName: string;
      dataType?: string;
      dataLength?: number | null;
      displayComment?: string;
      deId?: CommonType.IdType | null;
      deInternalId?: string;
      deCnName?: string;
      deIdentifier?: string;
      deDataType?: string;
      deDataFormat?: string;
      dqId?: CommonType.IdType | null;
      dqInternalId?: string;
      dqCnName?: string;
      dqIdsJson?: CommonType.IdType[];
      dqInternalIds?: string[];
      dqNames?: string[];
      codeSetId?: CommonType.IdType | null;
      codeSetCode?: string;
      codeSetName?: string;
      sjxbh?: string;
      mappingSource?:
        | 'PROC_AUTO'
        | 'MANUAL'
        | 'AUTO_KB'
        | 'AUTO_RECOMMEND'
        | 'MODEL_INHERIT'
        | 'CLASSIFICATION_LINK'
        | string;
      sourceTaskId?: CommonType.IdType | null;
      confirmStatus?: 'UNMAPPED' | 'SUGGESTED' | 'CONFIRMED' | 'EXEMPTED' | string;
      confidenceScore?: number;
      matchReason?: string;
      complianceStatus?: 'PENDING' | 'COMPLIANT' | 'WARN' | 'NON_COMPLIANT' | string;
      securityDerived?: '0' | '1';
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      recognizedEntityType?: string;
      openDirtyCount: number;
      candidates?: StdAlignCandidateItem[];
    }
  }
}
