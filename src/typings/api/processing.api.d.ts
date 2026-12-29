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
      executionMode?: 'SINGLE_QUERY' | 'DAG_PARTITIONED' | string;
      discoveryRuleJson?: Record<string, any> | null;
      dagLayoutJson?: Record<string, any> | null;
      stagingDetailTableName?: string;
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
      dependencyMode?: 'EVENT_AFTER_SUCCESS' | 'WATERMARK_MICRO_BATCH' | 'CRON' | 'MANUAL' | string;
      microBatchIntervalMin?: number;
      lastDependencyStatus?: string;
      lastDependencyMsg?: string;
      currentStep?: number;
      currentVersion?: number;
      status?: TaskStatus | string;
      lastRunTime?: string;
      lastRunStatus?: string;
      lastReconcileStatus?: string;
      ownerUserId?: CommonType.IdType | null;
      ownerName?: string;
      remark?: string;
      sourceDsDeleted?: boolean;
      targetDsDeleted?: boolean;
      sourceDsType?: string;
      targetDsType?: string;
      codeColCount?: number;
      measuredCodeColCount?: number;
      untranslatedCodeColCount?: number;
      codeTranslationRate?: number | null;
      totalCodeUntranslatedRows?: number;
      upstreamJobName?: string;
      upstreamRunShape?: string;
      upstreamSyncType?: string;
      upstreamLastRunStatus?: string;
      upstreamLastRunTime?: string;
      upstreamGroupId?: CommonType.IdType | null;
      upstreamGroupBreadcrumb?: string;
      dependencyEnabled?: '0' | '1';
      requireReconcilePass?: '0' | '1';
      skipIfZeroRows?: '0' | '1';
      onUpstreamFailed?: string;
      failureWaitMinutes?: number;
      downstreamCount?: number;
      fusionBranchCount?: number;
      fusionReadyUpstreamCount?: number;
      fusionTotalUpstreamCount?: number;
      todayTargetRows?: number;
      newCandidateSourceCount?: number;
      dagSuccessBranchCount?: number;
      dagFailedBranchCount?: number;
      dagTotalBranchCount?: number;
      createTime?: string;
      updateTime?: string;
    }

    interface MirrorTreeNode {
      groupId: CommonType.IdType;
      parentId: CommonType.IdType;
      groupName: string;
      groupType: string;
      levelDepth: number;
      stdCount: number;
      unstandardizedCount: number;
      abnormalCount: number;
      children?: MirrorTreeNode[];
    }

    interface MirrorTreeResult {
      totalStdCount: number;
      totalUnstandardizedCount: number;
      tree: MirrorTreeNode[];
    }

    interface FusionOrgTreeNode {
      categoryId: CommonType.IdType;
      parentId: CommonType.IdType;
      categoryName: string;
      rootCode: string;
      levelDepth: number;
      colorToken?: string;
      taskCount: number;
      abnormalCount: number;
      children?: FusionOrgTreeNode[];
    }

    interface FusionOrgTreeResult {
      totalCount: number;
      tree: FusionOrgTreeNode[];
    }

    interface ProcShapeCounts {
      all: number;
      eventAfterSuccess: number;
      watermarkMicroBatch: number;
      cron: number;
      manual: number;
      onlineTasks: number;
      abnormalTasks: number;
      unstandardizedCount: number;
      todayTargetRows: number;
      maxAllowedScope?: 'MINE' | 'DEPT' | 'ALL' | string;
    }

    interface UnstandardizedTableItem {
      jobId: CommonType.IdType;
      jobCode: string;
      jobName: string;
      runShape: string;
      syncType: string;
      isRealtime: boolean;
      publishStatus: string;
      lastRunStatus: string;
      lastRunTime?: string;
      todayRows: number;
      sourceDsId?: CommonType.IdType | null;
      sourceDsName?: string;
      sourceDsType?: string;
      sourceTableName?: string;
      targetDsId?: CommonType.IdType | null;
      targetDsName?: string;
      targetDsType?: string;
      targetTableId?: CommonType.IdType | null;
      targetTableName?: string;
      metaReady: boolean;
      groupId?: CommonType.IdType | null;
      groupBreadcrumb?: string;
      ownerUserId?: CommonType.IdType | null;
      ownerName?: string;
      recommendedDependencyMode: string;
      recommendedTargetTableName: string;
    }

    type UnstandardizedTableList = Common.PaginatingQueryRecord<UnstandardizedTableItem>;

    interface ProcBatchCreateStdBo {
      intJobIds: CommonType.IdType[];
      dependencyMode?: string;
      microBatchIntervalMin?: number;
      requireReconcilePass?: boolean;
      skipIfZeroRows?: boolean;
      autoAlign?: boolean;
      targetDsId?: CommonType.IdType | null;
      targetDbName?: string;
      targetTablePrefix?: string;
      ownerUserId?: CommonType.IdType | null;
    }

    interface ProcTaskDependencyUpdateBo {
      upstreamIntJobId?: CommonType.IdType | null;
      unbindUpstream?: boolean;
      dependencyMode?: string;
      microBatchIntervalMin?: number;
      onUpstreamFailed?: string;
      failureWaitMinutes?: number;
      requireReconcilePass?: boolean;
      skipIfZeroRows?: boolean;
      enabled?: boolean;
      cronExpr?: string;
    }

    interface ProcPipelineNode {
      edgeId?: CommonType.IdType;
      domain?: string;
      taskId: CommonType.IdType;
      taskCode?: string;
      taskName: string;
      taskMode?: string;
      runShape?: string;
      syncType?: string;
      isRealtime?: boolean;
      publishStatus?: string;
      status?: string;
      lastRunStatus?: string;
      lastRunTime?: string;
      todayRows?: number;
      cronExpr?: string;
      dependencyMode?: string;
      enabled?: boolean;
      assetTableFqn?: string;
      depStatus?: string;
      depMessage?: string;
    }

    interface ProcPipelineStrip {
      current: {
        taskId: CommonType.IdType;
        taskCode: string;
        taskName: string;
        taskMode: string;
        status: string;
        sourceTable: string;
        targetTable: string;
        lastRunStatus: string;
        lastRunTime?: string;
        lastDependencyStatus: string;
        lastDependencyMsg?: string;
      };
      upstreams: ProcPipelineNode[];
      downstreams: ProcPipelineNode[];
      policy: {
        upstreamIntJobId?: CommonType.IdType | null;
        dependencyMode: string;
        microBatchIntervalMin: number;
        onUpstreamFailed: string;
        failureWaitMinutes: number;
        requireReconcilePass: boolean;
        skipIfZeroRows: boolean;
        enabled: boolean;
        cronExpr?: string;
      };
      latestChainRun?: {
        chainRunId: string;
        syncInstanceId?: CommonType.IdType | null;
        syncStatus: string;
        syncWriteRows: number;
        syncStartTime?: string;
        syncEndTime?: string;
        syncErrorMsg?: string;
        stdInstanceId?: CommonType.IdType | null;
        stdStatus: string;
        stdTargetRows: number;
        stdErrorMsg?: string;
      } | null;
    }

    interface ProcHandoverLogItem {
      logId: CommonType.IdType;
      taskMode: string;
      handoverMode: string;
      fromOwnerUserId?: CommonType.IdType | null;
      fromOwnerName?: string;
      toOwnerUserId: CommonType.IdType;
      toOwnerName: string;
      affectedCount: number;
      reason: string;
      operatorName?: string;
      operateTime?: string;
    }

    interface ProcChainRunResult {
      chainRunId: string;
      taskId: CommonType.IdType;
      upstreamJobId: CommonType.IdType;
      upstreamJobName: string;
      syncInstanceId?: CommonType.IdType | null;
      syncStatus: string;
      message: string;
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
      /** 限定词角色签名与可读标签 */
      roleDqSignature?: string;
      roleDqLabel?: string;
      /** 一表多角色槽位配置（1 张物理表 = 1 个 DAG 节点，内部按限定词裂变） */
      roleSlotsJson?: Array<Record<string, any>>;
      sourceDomainLabel?: string;
      authorityWeight?: number;
      nodeType?: 'SOURCE_EXTRACT' | 'CUSTOM_SQL' | string;
      customSql?: string;
      lastRunStatus?: string;
      lastRunTime?: string;
      lastRunDurationMs?: number;
      lastRunRows?: number;
      lastErrorMsg?: string;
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

    // ==================== 主题按标准要素倒排发现与大规模 DAG 编排 ====================

    type ThemeAnchorLogicOp = 'AND' | 'OR';
    type ThemeMultiHitStrategy = 'COALESCE_PRIORITY' | 'UNION_ALL_EXPAND';

    interface ThemeAnchorGroup {
      groupId: string;
      label?: string;
      groupOp: ThemeAnchorLogicOp;
      deIds: CommonType.IdType[];
      deCodes?: string[];
      targetColName?: string;
      multiHitStrategy?: ThemeMultiHitStrategy;
    }

    interface ThemeAnchorRule {
      rootOp: ThemeAnchorLogicOp;
      groups: ThemeAnchorGroup[];
    }

    interface ThemeTemplateColumn {
      targetColName: string;
      targetColComment: string;
      deId: CommonType.IdType;
      deInternalId?: string;
      deCnName?: string;
      targetDataType: string;
      isKeyCol: '0' | '1';
      survivorshipPolicy?: string;
      requiredAnchor: boolean;
      roleHint?: string;
      anchorGroupId?: string;
      matchDeIds?: CommonType.IdType[];
      multiHitStrategy?: ThemeMultiHitStrategy;
    }

    interface ThemeTemplate {
      templateCode: string;
      templateName: string;
      categoryName: string;
      description: string;
      recommendedTableName: string;
      recommendedFusionStrategy: string;
      dedupKeyCols: string[];
      requiredAnchorDeGroups: CommonType.IdType[][];
      requiredAnchorLabels: string[];
      defaultAnchorRule?: ThemeAnchorRule | null;
      targetColumns: ThemeTemplateColumn[];
      defaultDagLayout?: Record<string, any>;
    }

    interface ThemeMatchedColumn {
      columnId?: CommonType.IdType | null;
      columnName: string;
      displayName?: string;
      dataType?: string;
      deId?: CommonType.IdType | null;
      deCode?: string;
      deName?: string;
      dqLabel?: string;
      inheritedFromMain?: boolean;
      recommendedExpr?: string | null;
    }

    interface ThemeRoleSlot {
      slotKey: string;
      roleDqSignature: string;
      roleLabel: string;
      enabled: boolean;
      internalOfficer: boolean;
      columnMappings: Record<string, ThemeMatchedColumn>;
      matchedAnchorCount: number;
      matchedExplain?: string;
      nonNullFilterCols?: string[];
    }

    interface ThemeCandidateTable {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      dsType?: string;
      dbName?: string;
      schemaName?: string;
      tableName: string;
      displayName: string;
      orgLayerCode?: string;
      sourceDomainLabel?: string;
      sensitivityLevel?: string;
      rowCount?: number;
      sameDorisAsTarget?: boolean;
      alreadyInTask?: boolean;
      matchCategory: 'EXACT_SINGLE_ROLE' | 'EXACT_MULTI_ROLE' | 'OFFICER_ONLY' | 'CROSS_ROLE_RELATION' | string;
      matchSummary?: string;
      activeRoleCount: number;
      autoMappedCount: number;
      totalTargetColCount: number;
      recommendedAuthorityWeight: number;
      recommendedEventTimeCol?: string;
      recommendedIncrementalCol?: string;
      roleSlots: ThemeRoleSlot[];
      excludedOfficerSlots: ThemeRoleSlot[];
      crossRoleWarnings: string[];
    }

    interface ThemeElementDiscoveryResult {
      elapsedMs: number;
      scannedTableCount: number;
      matchedTableCount: number;
      newMatchedTableCount: number;
      excludedOrCrossRoleCount: number;
      expandedAnchorLabels: string[];
      ruleFormulaDisplay?: string;
      candidates: ThemeCandidateTable[];
    }

    interface ProcThemeBranchInstance {
      branchInstId: CommonType.IdType;
      taskId: CommonType.IdType;
      parentInstanceId: CommonType.IdType;
      branchId?: CommonType.IdType | null;
      branchCode: string;
      branchName?: string;
      nodeStage: 'STAGE1_EXTRACT' | 'STAGE2_MERGE' | string;
      sourceDsId?: CommonType.IdType | null;
      sourceTableId?: CommonType.IdType | null;
      sourceTableName?: string;
      status: 'WAITING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'REUSED' | string;
      attemptNo?: number;
      reusedFromInstId?: CommonType.IdType | null;
      srcRowCount: number;
      targetRowCount: number;
      filteredRowCount: number;
      quarantineRowCount: number;
      executedSql?: string;
      execLog?: string;
      errorMessage?: string;
      startTime?: string;
      endTime?: string;
      durationMs: number;
    }

    interface ThemeDagStatus {
      taskId: CommonType.IdType;
      taskCode?: string;
      taskName: string;
      executionMode: 'SINGLE_QUERY' | 'DAG_PARTITIONED' | string;
      stagingDetailTableName?: string;
      dagLayoutJson?: Record<string, any> | null;
      discoveryRuleJson?: Record<string, any> | null;
      parentInstance?: ProcTaskInstance | null;
      totalBranches: number;
      enabledBranches: number;
      waitingCount: number;
      runningCount: number;
      successCount: number;
      reusedCount: number;
      failedCount: number;
      skippedCount: number;
      mergeStatus?: string;
      mergeDurationMs?: number;
      mergeRowCount?: number;
      mergeErrorMessage?: string;
      newCandidateSourceCount: number;
      branchInstances: ProcThemeBranchInstance[];
    }

    interface ThemeBranchExpectedCol {
      colName: string;
      comment: string;
      dataType?: string;
      isKeyCol?: boolean;
    }

    interface ThemeBranchSqlPreview {
      branchId: CommonType.IdType;
      branchCode: string;
      branchName: string;
      nodeType: 'SOURCE_EXTRACT' | 'CUSTOM_SQL' | string;
      customSql: string;
      autoBusinessSelectSql: string;
      effectiveBusinessSelectSql: string;
      fullInsertSql: string;
      detailTableRef: string;
      sourceSensitivity?: string;
      expectedBusinessCols: ThemeBranchExpectedCol[];
      warnings: string[];
    }

    interface ThemeMergeSqlPreview {
      taskId: CommonType.IdType;
      targetTableRef: string;
      detailTableRef: string;
      targetTableReady: boolean;
      physicalExists: boolean;
      ddlExecuteStatus?: string;
      partitionEnabled: boolean;
      writeMode: string;
      targetPartitionMode: 'AUTO_ROUTE' | 'AUTO_DYNAMIC' | 'EXPLICIT' | string;
      targetPartitionExpr: string;
      fusionStrategy: string;
      dedupKeyCols: string[];
      stage2MainSql: string;
      latestMergeLog?: ProcThemeBranchInstance | null;
      warnings: string[];
    }

    interface ThemeFusionScheduleResult {
      task: ProcTask;
      nextFireTimes: string[];
    }
  }
}
