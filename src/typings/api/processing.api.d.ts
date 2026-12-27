declare namespace Api {
  namespace Processing {
    type ProcessMode = 'OFFLINE' | 'REALTIME';
    type TaskMode = 'SINGLE_STD' | 'FUSION_MATRIX';
    type FusionStrategy = 'UNION_ALL_ONLY' | 'ROW_PRIORITY_DEDUP' | 'FIELD_SURVIVORSHIP';
    type SurvivorshipPolicy =
      | 'SOURCE_PRIORITY'
      | 'LATEST_NON_NULL'
      | 'EARLIEST_NON_NULL'
      | 'HIGHEST_SECURITY'
      | 'LONGEST_NON_NULL'
      | 'AGG_MAX'
      | 'AGG_MIN'
      | 'AGG_SUM'
      | 'AGG_COUNT'
      | 'AGG_COUNT_DISTINCT'
      | 'AGG_CONCAT_DISTINCT';
    type FusionMappingMode = 'MAIN_COL' | 'JOIN_COL' | 'CONSTANT' | 'EXPRESSION' | 'NULL_VAL' | 'UNMAPPED';
    type WriteMode = 'PARTITION_OVERWRITE' | 'INCREMENTAL_APPEND' | 'FULL_OVERWRITE';
    type TaskStatus = 'DRAFT' | 'DRAFT_WAITING_STD' | 'PUBLISHED' | 'ONLINE' | 'OFFLINE';
    type InstanceStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'STOPPED' | 'CIRCUIT_BROKEN';
    type DorisModel = 'UNIQUE' | 'DUPLICATE' | 'AGGREGATE';
    type StdApprovalStatus = 'APPROVED' | 'PENDING_APPROVAL' | 'RETURNED' | 'REJECTED';
    type DecisionTier = 'AUTO_DECIDED' | 'SOFT_REVIEW' | 'NEED_CONFIRM' | 'USER_CONFIRMED';

    interface AlignEvidenceTag {
      channel: string;
      label: string;
      detail?: string;
      tone?: 'success' | 'info' | 'warning' | 'error' | string;
    }

    interface SelectableSourceTable {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      dbName: string;
      tableName: string;
      displayName: string;
      rowCount: number;
      columnCount: number;
      orgLayerCode?: string;
      acquireModeCode?: string;
      recordSensitivityLevel?: string;
      securityLevelId?: CommonType.IdType | null;
      nationalTier?: string;
      categoryId?: CommonType.IdType | null;
      shareType?: string;
      shareCondition?: string;
      retentionPeriod?: string;
      updateCycleCode?: string;
      usageRestriction?: string;
      businessMeaning?: string;
      sourceIntJobId?: CommonType.IdType | null;
      sourceIntJobName?: string;
      sourceSystemCode?: string;
      sourceSystemName?: string;
      lastProfileDate?: string;
      lastSyncTime?: string;
    }

    interface ProcTask {
      taskId?: CommonType.IdType | null;
      taskCode?: string;
      taskName: string;
      taskMode?: TaskMode | string;
      processMode: ProcessMode | string;
      engineType?: string;
      fusionConfigJson?: Record<string, any>;
      sourceDsId?: CommonType.IdType | null;
      sourceDsName?: string;
      sourceDbName?: string;
      sourceSchemaName?: string;
      sourceTableId: CommonType.IdType | null;
      sourceTableName?: string;
      sourceSystemCode?: string;
      sourceIntJobId?: CommonType.IdType | null;
      targetDsId?: CommonType.IdType | null;
      targetDsName?: string;
      targetDbName?: string;
      targetTableId?: CommonType.IdType | null;
      targetTableName?: string;
      logicalModelId?: CommonType.IdType | null;
      stdDisplayName?: string;
      stdBusinessMeaning?: string;
      stdOrgLayerCode?: string;
      stdCategoryId?: CommonType.IdType | null;
      stdAcquireModeCode?: string;
      stdSecurityLevelId?: CommonType.IdType | null;
      stdNationalTier?: string;
      stdSensitivityLevel?: string;
      stdGradingBasis?: string;
      stdShareType?: string;
      stdShareCondition?: string;
      stdRetentionPeriod?: string;
      stdUpdateCycleCode?: string;
      stdUsageRestriction?: string;
      stdOwnerUserId?: CommonType.IdType | null;
      stdTagIdsJson?: CommonType.IdType[];
      includePublicCols?: '0' | '1';
      includeDualTrackCols?: '0' | '1';
      publicColDefaultsJson?: Record<string, any>;
      writeMode?: WriteMode | string;
      incrementalCol?: string;
      lastWatermarkValue?: string;
      dedupEnabled?: '0' | '1';
      dedupConfigJson?: Record<string, any>;
      dirtyCircuitThreshold?: number;
      maxErrorRowsPerBatch?: number;
      customSqlOverride?: '0' | '1';
      compiledMainSql?: string;
      compiledQuarantineSql?: string;
      compiledReconcileSql?: string;
      compiledCrosswalkSql?: string;
      triggerMode?: string;
      cronExpr?: string;
      scheduleStatus?: string;
      retryTimes?: number;
      timeoutMinutes?: number;
      missedFirePolicy?: string;
      upstreamIntJobId?: CommonType.IdType | null;
      currentStep?: number;
      currentVersion?: number;
      status?: TaskStatus | string;
      lastRunTime?: string;
      lastRunStatus?: string;
      lastReconcileStatus?: string;
      remark?: string;
      sourceDsDeleted?: boolean;
      targetDsDeleted?: boolean;
      codeColCount?: number;
      measuredCodeColCount?: number;
      untranslatedCodeColCount?: number;
      codeTranslationRate?: number | null;
      totalCodeUntranslatedRows?: number;
      createTime?: string;
      updateTime?: string;
    }

    type ProcTaskList = Common.PaginatingQueryRecord<ProcTask>;

    interface CleanRuleStep {
      ruleId?: CommonType.IdType | null;
      ruleCode: string;
      ruleName: string;
      triggerStage: string;
      onErrorPolicy: string;
      params?: Record<string, any>;
    }

    interface ProcTaskColumn {
      taskColId?: CommonType.IdType | null;
      taskId?: CommonType.IdType | null;
      sourceColumnId?: CommonType.IdType | null;
      sourceColName: string;
      sourceColComment?: string;
      sourceDataType?: string;
      sourceDataLength?: number | null;
      included?: '0' | '1';
      isPublicCol?: '0' | '1';
      isDerivedNameCol?: '0' | '1';
      deId?: CommonType.IdType | null;
      deInternalId?: string;
      deCnName?: string;
      dqIdsJson?: CommonType.IdType[];
      dqNamesJson?: string[];
      publicItemId?: CommonType.IdType | null;
      sjxbh?: string;
      alignSource?: string;
      alignConfidence?: number;
      alignReason?: string;
      decisionTier?: DecisionTier | string;
      scoreBreakdownJson?: Record<string, number>;
      evidenceTagsJson?: AlignEvidenceTag[];
      recommendedTop1DeId?: CommonType.IdType | null;
      recommendedTop1DqIdsJson?: CommonType.IdType[];
      recommendedScore?: number | null;
      itemIdent?: string;
      itemName?: string;
      stdApprovalStatus?: StdApprovalStatus | string;
      pendingDeOrderId?: CommonType.IdType | null;
      pendingDeName?: string;
      pendingDqOrderIdsJson?: CommonType.IdType[];
      pendingRejectReason?: string;
      conflictStatus?: string;
      conflictReason?: string;
      codeSetId?: CommonType.IdType | null;
      codeSetCode?: string;
      codeSetName?: string;
      unmatchedCodePolicy?: string;
      fallbackCodeValue?: string;
      cleanRulesJson?: CleanRuleStep[];
      keepRawCompanion?: '0' | '1';
      targetColName: string;
      targetColComment?: string;
      targetDataType: string;
      targetNullable?: '0' | '1';
      targetDefaultValue?: string;
      targetAggType?: string;
      isKeyCol?: '0' | '1';
      keyOrder?: number;
      isPartitionCol?: '0' | '1';
      isBucketCol?: '0' | '1';
      indexType?: string;
      sortOrder?: number;
      survivorshipPolicy?: string;
      survivorshipOrderCol?: string;
    }

    interface ProcTaskTargetDdl {
      ddlId?: CommonType.IdType | null;
      taskId?: CommonType.IdType | null;
      targetDsId?: CommonType.IdType | null;
      targetDbName?: string;
      targetTableName?: string;
      dialect?: string;
      tableModel?: DorisModel | string;
      enableMow?: '0' | '1';
      keyColumnsJson?: string[];
      partitionConfigJson?: Record<string, any>;
      bucketColumnsJson?: string[];
      bucketNum?: number;
      indexConfigJson?: Array<{ columnName: string; indexType: string }>;
      replicationNum?: number;
      extraPropertiesJson?: Record<string, any>;
      compiledDdl?: string;
      executeStatus?: string;
      executeMessage?: string;
      executedTime?: string;
    }

    interface ProcTaskVersion {
      versionId: CommonType.IdType;
      taskId: CommonType.IdType;
      versionNo: number;
      processMode: string;
      engineType: string;
      mainSql?: string;
      quarantineSql?: string;
      reconcileSql?: string;
      crosswalkSql?: string;
      publishRemark?: string;
      publishedByName?: string;
      createTime?: string;
    }

    interface ProcTaskDetail {
      task: ProcTask;
      columns: ProcTaskColumn[];
      latestDdl?: ProcTaskTargetDdl | null;
      versions: ProcTaskVersion[];
      pendingApprovalCount: number;
      rejectedApprovalCount: number;
      alignedColumnCount: number;
      totalBusinessColumnCount: number;
      sourceDsDeleted?: boolean;
      targetDsDeleted?: boolean;
      sourceDsStatusMsg?: string;
      targetDsStatusMsg?: string;
      pendingApprovalItems: Array<Record<string, any>>;
    }

    interface AlignCandidateItem {
      deId: CommonType.IdType;
      deInternalId: string;
      deCnName: string;
      deIdentifier: string;
      deDataType?: string;
      deDataFormat?: string;
      codeSetId?: CommonType.IdType | null;
      codeSetCode?: string;
      codeSetName?: string;
      dqIds: CommonType.IdType[];
      dqNames: string[];
      dqIdentifiers?: string[];
      publicItemId?: CommonType.IdType | null;
      publicItemCode?: string;
      itemName?: string;
      itemDisplayName?: string;
      itemIdent?: string;
      confidenceScore: number;
      matchSource: string;
      matchReason: string;
      decisionTier?: DecisionTier | string;
      margin?: number;
      concordance?: 'CONCORDANT' | 'SINGLE_MODAL' | 'CONFLICT' | string;
      collisionWarning?: string;
      scoreBreakdown?: Record<string, number>;
      evidenceTags?: AlignEvidenceTag[];
      priorConfirmCount?: number;
      priorDistinctUsers?: number;
      lastConfirmUserName?: string;
      inheritedCleanRules?: CleanRuleStep[];
    }

    interface CleaningSuggestion {
      ruleCode: string;
      ruleName: string;
      triggerStage: string;
      reason: string;
      suggestedParams?: Record<string, any>;
    }

    interface AlignRecommendItem {
      columnId: CommonType.IdType;
      columnName: string;
      columnComment?: string;
      dataType?: string;
      detectedSemanticCluster?: string;
      parsedHeadTerm?: string;
      parsedModifiers: string[];
      decisionTier?: DecisionTier | string;
      autoApplied?: boolean;
      top1Margin?: number;
      evidenceConcordance?: 'CONCORDANT' | 'SINGLE_MODAL' | 'CONFLICT' | string;
      conflictAlert?: string;
      inferredModelName?: string;
      inferredDomain?: string;
      evidenceTags?: AlignEvidenceTag[];
      candidates: AlignCandidateItem[];
      cleaningSuggestions: CleaningSuggestion[];
      consensusSummary?: string;
    }

    interface PriorConsensusItem {
      kbId: CommonType.IdType;
      matchDimension: string;
      priorDeId: CommonType.IdType;
      priorDeCode?: string;
      priorDeName: string;
      priorDqIds: CommonType.IdType[];
      priorDqNames: string[];
      priorCodeSetId?: CommonType.IdType | null;
      confirmCount: number;
      distinctUserCount: number;
      trustScore?: number;
      lastConfirmUserName: string;
      lastConfirmTableName?: string;
      lastConfirmTime?: string;
      confirmedTableNames: string[];
      priorProfileFingerprint?: Record<string, any>;
    }

    interface ConflictCheckResult {
      hasConflict: boolean;
      sourceColName: string;
      sourceColComment?: string;
      chosenDeId: CommonType.IdType;
      chosenDeName: string;
      warningMessage: string;
      priorConsensuses: PriorConsensusItem[];
      currentProfileFingerprint?: Record<string, any>;
    }

    interface DorisDdlCompileResult {
      valid: boolean;
      compiledDdl: string;
      tableAlreadyExists: boolean;
      alterDdl?: string;
      recommendedReplicationNum: number;
      recommendedBuckets: number;
      dynamicRetentionDays?: number | null;
      orderedKeyColumns: string[];
      orderedAllColumns: string[];
      errors: string[];
      warnings: string[];
      addedColumnsInAlter: string[];
    }

    interface CompiledSqlResult {
      engineType: string;
      mainSql: string;
      quarantineSql: string;
      reconcileSql: string;
      crosswalkSql: string;
      dryRunPreviewSql: string;
      needCrosswalkSync: boolean;
      inlineCodeSetCount: number;
      lookupCodeSetCount: number;
      cleanRuleColumnCount: number;
      warnings: string[];
    }

    interface DryRunResult {
      success: boolean;
      executionMode: string;
      message: string;
      durationMs: number;
      sampleCount: number;
      validCount: number;
      dirtyCount: number;
      previewSql: string;
      outputColumns: string[];
      rows: Array<Record<string, any>>;
      branchStats?: Array<{
        branchCode: string;
        branchName: string;
        mainRawCount?: number;
        rawCount: number;
        keptCount: number;
        inflationRatio?: number;
        inflationAlert?: boolean;
      }>;
    }

    interface TaskUntranslatedValueItem {
      rawValue: string;
      count: number;
      ratio: number;
    }

    interface TaskCodeColumnMetric {
      taskColId?: CommonType.IdType | null;
      sourceColumnId?: CommonType.IdType | null;
      sourceColName?: string;
      targetColName: string;
      targetColComment?: string;
      codeSetId: CommonType.IdType;
      codeSetCode?: string;
      codeSetName?: string;
      metricSource: 'ELT_RUNTIME' | 'LIVE_CHECK' | 'PROFILE_ESTIMATE' | 'UNMEASURED' | string;
      nonNullRows: number;
      translatedRows: number;
      untranslatedRows: number;
      translationRate?: number | null;
      untranslatedDistinctCnt: number;
      measuredTime?: string | null;
      topUntranslatedValues: TaskUntranslatedValueItem[];
    }

    interface InstanceTranscodeMetricsSnapshot {
      sourceSystemCode?: string;
      codeColCount: number;
      measuredColCount: number;
      untranslatedColCount: number;
      totalNonNullRows: number;
      totalTranslatedRows: number;
      totalUntranslatedRows: number;
      overallRate?: number | null;
      columns: TaskCodeColumnMetric[];
    }

    interface ProcTaskTranscodeReport {
      taskId: CommonType.IdType;
      taskCode?: string;
      taskName: string;
      taskMode?: string;
      status?: string;
      currentVersion?: number;
      sourceDsId?: CommonType.IdType | null;
      sourceTableId?: CommonType.IdType | null;
      sourceTableName?: string;
      targetDbName?: string;
      targetTableName?: string;
      sourceSystemCode?: string;
      latestInstanceId?: CommonType.IdType | null;
      latestBatchNo?: string | null;
      latestMeasuredTime?: string | null;
      metricSource: 'ELT_RUNTIME' | 'LIVE_CHECK' | 'PROFILE_ESTIMATE' | 'UNMEASURED' | string;
      targetRate: number;
      overallTranslationRate?: number | null;
      codeColCount: number;
      measuredColCount: number;
      compliantColCount: number;
      untranslatedColCount: number;
      totalNonNullRows: number;
      totalTranslatedRows: number;
      totalUntranslatedRows: number;
      totalUntranslatedDistinctCnt: number;
      columns: TaskCodeColumnMetric[];
    }

    interface ProcTaskInstance {
      instanceId: CommonType.IdType;
      taskId: CommonType.IdType;
      taskCode?: string;
      taskName?: string;
      versionNo: number;
      batchNo: string;
      processMode: string;
      triggerType: string;
      status: InstanceStatus | string;
      engineExecId?: string;
      watermarkStart?: string;
      watermarkEnd?: string;
      partitionSpec?: string;
      srcRowCount: number;
      targetRowCount: number;
      dedupRowCount: number;
      problemRowCount: number;
      filteredRowCount: number;
      dirtyRate: number;
      executedSql?: string;
      reconcileBillId?: CommonType.IdType | null;
      reconcileStatus?: string;
      lineageSynced?: '0' | '1';
      lineageMessage?: string;
      errorMessage?: string;
      logSummary?: string;
      transcodeMetricsJson?: InstanceTranscodeMetricsSnapshot | null;
      startTime?: string;
      endTime?: string;
      durationMs: number;
      createTime?: string;
    }

    type ProcTaskInstanceList = Common.PaginatingQueryRecord<ProcTaskInstance>;

    interface LineageSyncResponse {
      synced: boolean;
      targetTableId?: CommonType.IdType | null;
      columnCount: number;
      backfilledInstances: number;
      message: string;
    }

    interface AlignConsensusItem {
      kbId: CommonType.IdType;
      sourceColNorm: string;
      sourceCommentNorm?: string;
      semanticCluster?: string;
      dataTypeFamily?: string;
      businessDomain?: string;
      isContextException: '0' | '1';
      targetDeId: CommonType.IdType;
      targetDeCode?: string;
      targetDeName: string;
      targetDqIdsJson?: CommonType.IdType[];
      targetDqNamesJson?: string[];
      targetCodeSetId?: CommonType.IdType | null;
      confirmCount: number;
      distinctUserCount: number;
      confirmedTableNamesJson?: string[];
      trustScore?: number;
      lastConfirmUserName?: string;
      lastConfirmTableName?: string;
      lastConfirmTime?: string;
      exceptionReason?: string;
    }

    interface ConsensusRebuildResult {
      activePublishedTaskCount: number;
      upsertedCount: number;
      removedCount: number;
    }

    // ==================== 多表融合矩阵设计器 ====================

    interface FusionJoinCondition {
      leftAlias: string;
      leftCol: string;
      operator: string;
      rightAlias: string;
      rightCol: string;
      leftFunc?: string;
      rightFunc?: string;
    }

    interface FusionJoinSpec {
      alias: string;
      joinType: 'LEFT' | 'INNER' | 'RIGHT' | 'FULL OUTER' | string;
      parentAlias: string;
      dsId?: CommonType.IdType | null;
      dsName?: string;
      dbName?: string;
      schemaName?: string;
      tableId: CommonType.IdType;
      tableName: string;
      onConditions: FusionJoinCondition[];
      extraOnSql?: string;
      preDedupEnabled?: boolean;
      preDedupKeyCols?: string[];
      preDedupOrderCol?: string;
      preDedupOrderDir?: 'DESC' | 'ASC';
      remark?: string;
    }

    interface FusionWhereCondition {
      logic: 'AND' | 'OR';
      tableAlias: string;
      columnName: string;
      operator: string;
      value?: string;
    }

    interface ProcFusionBranch {
      branchId?: CommonType.IdType | null;
      taskId?: CommonType.IdType | null;
      branchCode: string;
      branchName: string;
      priorityOrder: number;
      enabled: '0' | '1';
      mainDsId?: CommonType.IdType | null;
      mainDsName?: string;
      mainDbName?: string;
      mainSchemaName?: string;
      mainTableId: CommonType.IdType;
      mainTableName: string;
      mainTableAlias: string;
      joinsJson: FusionJoinSpec[];
      whereConditionsJson: FusionWhereCondition[];
      whereClause?: string;
      incrementalCol?: string;
      eventTimeCol?: string;
      sourceTagValue?: string;
      remark?: string;
      /** 后端按归一化物理端点计算的同库下推标识 */
      sameDorisAsTarget?: boolean;
    }

    interface ProcFusionCell {
      cellId?: CommonType.IdType | null;
      taskId?: CommonType.IdType | null;
      taskColId?: CommonType.IdType | null;
      branchId?: CommonType.IdType | null;
      targetColName?: string;
      branchCode?: string;
      mappingMode: FusionMappingMode | string;
      sourceTableAlias?: string;
      sourceTableId?: CommonType.IdType | null;
      sourceColumnId?: CommonType.IdType | null;
      sourceColName?: string;
      sourceDataType?: string;
      constantValue?: string;
      expressionSql?: string;
      castNeeded?: '0' | '1';
      validationStatus?: 'OK' | 'WARN' | 'ERROR' | string;
      validationMsg?: string;
      remark?: string;
    }

    interface FusionComplianceFinding {
      riskType: string;
      riskLevel: string;
      riskTitle: string;
      riskSummary: string;
      lineagePath?: string[];
      riskDetail?: Record<string, any>;
    }

    interface FusionCompliance {
      recommendedSensitivityLevel: string;
      recommendedAcquireMode: string;
      sourceTableCount: number;
      hasBlockingRisk: boolean;
      findings: FusionComplianceFinding[];
    }

    interface FusionJoinSuggestItem {
      leftAlias: string;
      leftCol: string;
      rightCol: string;
      matchedDeId?: CommonType.IdType | null;
      matchedDeCode?: string;
      matchedDeName?: string;
      confidence: number;
      reason: string;
    }

    interface FusionSelectableTable {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      dbName: string;
      schemaName?: string;
      tableName: string;
      displayName?: string;
      orgLayerCode?: string;
      rowCount?: number;
      columnCount?: number;
      approvedStdColCount: number;
      sameDorisAsTarget: boolean;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
    }

    interface FusionTableColumnItem {
      columnId: CommonType.IdType;
      columnName: string;
      comment?: string;
      dataType?: string;
      rawDataType?: string;
      dataLength?: number | null;
      isNullable?: string;
      isPk?: string;
      deId?: CommonType.IdType | null;
      deInternalId?: string;
      deCnName?: string;
      deIdentifier?: string;
      deDataType?: string;
      deDataFormat?: string;
      codeSetId?: CommonType.IdType | null;
      recommendedDorisType?: string;
      approvedStd: boolean;
      publicCol: boolean;
    }

    interface FusionTableColumnsVo {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      dbName: string;
      schemaName?: string;
      tableName: string;
      displayName?: string;
      sameDorisAsTarget: boolean;
      totalColumnCount: number;
      approvedStdColumnCount: number;
      columns: FusionTableColumnItem[];
    }

    interface ProcFusionDetail {
      task: ProcTask;
      targetColumns: ProcTaskColumn[];
      branches: ProcFusionBranch[];
      cells: ProcFusionCell[];
      latestDdl?: ProcTaskTargetDdl | null;
      versions: ProcTaskVersion[];
      compliance?: FusionCompliance | null;
      targetDsDeleted?: boolean;
      targetDsStatusMsg?: string;
    }
  }
}
