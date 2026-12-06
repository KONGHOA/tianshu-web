declare namespace Api {
  namespace GovernanceClassification {
    type NationalTier = 'GENERAL' | 'IMPORTANT' | 'CORE';
    type GradingStatus = 'UNGRADED' | 'AUTO_DRAFT' | 'CONFIRMED' | 'LOCKED';
    type CategoryType = 'POLICE_DOMAIN' | 'RESOURCE_LIB' | 'ELEMENT_TAG';
    type RecordRuleType = 'SENSITIVE_ROSTER' | 'KEYWORD' | 'VALUE_RANGE' | 'ACQUIRE_OVERLAY';
    type DriftType = 'NEW_SENSITIVE_COLUMN' | 'LEVEL_ESCALATED' | 'SCALE_THRESHOLD_EXCEEDED' | 'COLUMN_SHIFT';

    interface LevelDistItem {
      levelId: CommonType.IdType;
      levelCode: string;
      levelName: string;
      nationalTier: NationalTier | string;
      colorHex: string;
      tableCount: number;
    }

    interface OverviewStats {
      totalTables: number;
      gradedTables: number;
      coverageRate: number;
      generalCount: number;
      importantCount: number;
      coreCount: number;
      pendingReviewCount: number;
      openDriftCount: number;
      activeTaskCount: number;
      exceptionCount: number;
      levelDistribution: LevelDistItem[];
    }

    interface SecurityLevel {
      levelId?: CommonType.IdType | null;
      levelCode: string;
      levelName: string;
      levelRank: number;
      nationalTier: NationalTier | string;
      gaLevelCode: string;
      gaLevelMin: number;
      gaLevelMax: number;
      impactObject?: string;
      impactDegree?: string;
      requireEncrypt?: '0' | '1';
      requireMask?: '0' | '1';
      requireApprovalExport?: '0' | '1';
      colorHex?: string;
      description?: string;
      isBuiltin?: '0' | '1';
      enabled?: '0' | '1';
    }

    interface DataCategory {
      categoryId?: CommonType.IdType | null;
      parentId: CommonType.IdType;
      ancestors?: string;
      categoryType: CategoryType | string;
      categoryCode: string;
      categoryName: string;
      defaultLevelId?: CommonType.IdType | null;
      defaultMaskStrategy?: string;
      sortOrder?: number;
      enabled?: '0' | '1';
      remark?: string;
    }

    interface DataCategoryTreeNode extends DataCategory {
      categoryId: CommonType.IdType;
      defaultLevelCode?: string;
      defaultLevelName?: string;
      defaultLevelColor?: string;
      boundTableCount: number;
      children?: DataCategoryTreeNode[];
    }

    interface AssetGradingLedgerItem {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      dbName?: string;
      schemaName?: string;
      tableName: string;
      tableComment?: string;
      rowCount?: number;
      categoryId?: CommonType.IdType | null;
      categoryName?: string;
      securityLevelId?: CommonType.IdType | null;
      levelCode?: string;
      levelName?: string;
      levelColor?: string;
      nationalTier?: string;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
      gradingStatus: GradingStatus | string;
      gradingSource?: string;
      gradingBasis?: string;
      sensitiveColCount: number;
      pendingReviewCount: number;
      tags: Api.Metadata.MetaTagItem[];
      updateTime?: string;
    }

    type AssetGradingLedgerList = Common.PaginatingQueryRecord<AssetGradingLedgerItem>;

    interface LedgerQueryParams extends Api.Common.CommonSearchParams {
      dsId?: CommonType.IdType | null;
      categoryId?: CommonType.IdType | null;
      securityLevelId?: CommonType.IdType | null;
      nationalTier?: string | null;
      gradingStatus?: string | null;
      keyword?: string;
    }

    interface TableGradingConfirmParams {
      tableIds: CommonType.IdType[];
      categoryId?: CommonType.IdType | null;
      securityLevelId?: CommonType.IdType | null;
      acquireModeCode?: string;
      lock?: boolean;
      gradingBasis?: string;
      tagIds?: CommonType.IdType[];
    }

    interface TableGradingRule {
      ruleId?: CommonType.IdType | null;
      ruleName: string;
      targetLevelId: CommonType.IdType | null;
      matchAcquireModes?: string;
      matchFieldCategories?: string;
      matchSensCategories?: string;
      minDistinctCategories?: number;
      minRowCount?: number;
      priority?: number;
      enabled?: '0' | '1';
      isBuiltin?: '0' | '1';
      remark?: string;
    }

    interface RecordGradingRule {
      ruleId?: CommonType.IdType | null;
      ruleName: string;
      ruleType: RecordRuleType | string;
      targetFieldCategories?: string;
      matchAcquireModes?: string;
      matchConfig?: Record<string, any>;
      targetGaLevel: string;
      targetLevelId?: CommonType.IdType | null;
      priority?: number;
      enabled?: '0' | '1';
      isBuiltin?: '0' | '1';
      remark?: string;
    }

    interface RecordGradingTestParams {
      acquireModeCode?: string;
      fieldValues: Record<string, string>;
    }

    interface RecordGradingTestResult {
      targetGaLevel: string;
      levelCode: string;
      levelName: string;
      nationalTier: string;
      levelColor: string;
      matchedRuleNames: string[];
      explanations: string[];
    }

    interface DerivationRule {
      ruleId?: CommonType.IdType | null;
      ruleCode: string;
      fromCatCode: string;
      fromCatName: string;
      toCatCode: string;
      toCatName: string;
      riskLevel: string;
      riskDesc: string;
      isBuiltin?: '0' | '1';
      enabled?: '0' | '1';
      sortOrder?: number;
      remark?: string;
    }

    interface ClassificationTask {
      taskId?: CommonType.IdType | null;
      taskName: string;
      dsId: CommonType.IdType | null;
      dsName?: string;
      scopeType: 'DATASOURCE' | 'DATABASE' | 'SCHEMA';
      dbId?: CommonType.IdType | null;
      schemaId?: CommonType.IdType | null;
      scanMode: 'SAMPLE' | 'META_ONLY';
      incrementalOnly: '0' | '1';
      sampleRowsLimit: number;
      cronExpr: string;
      autoGradeTable: '0' | '1';
      enabled: '0' | '1';
      lastRunTime?: string;
      lastRunStatus?: string;
      lastExecId?: CommonType.IdType | null;
      lastDriftCount?: number;
      nextRunTime?: string;
      remark?: string;
    }

    interface ClassificationDrift {
      driftId: CommonType.IdType;
      taskId?: CommonType.IdType | null;
      execId?: CommonType.IdType | null;
      dsId: CommonType.IdType;
      dsName?: string;
      tableId: CommonType.IdType;
      tableName?: string;
      columnId?: CommonType.IdType | null;
      columnName?: string;
      driftType: DriftType | string;
      severity: 'HIGH' | 'MEDIUM' | 'LOW' | string;
      beforeValue?: string;
      afterValue?: string;
      driftSummary?: string;
      handleStatus: 'OPEN' | 'RESOLVED' | 'IGNORED' | string;
      handledTime?: string;
      handleRemark?: string;
      createTime?: string;
    }

    type ClassificationDriftList = Common.PaginatingQueryRecord<ClassificationDrift>;

    interface ClassificationException {
      exceptionId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      tableId: CommonType.IdType;
      tableName?: string;
      columnId: CommonType.IdType;
      columnName?: string;
      ruleCode: string;
      ruleName?: string;
      reason?: string;
      createdByName?: string;
      createTime?: string;
    }

    type ClassificationExceptionList = Common.PaginatingQueryRecord<ClassificationException>;

    interface AssetTag {
      tagId?: CommonType.IdType | null;
      tagName: string;
      tagCode: string;
      tagGroup: string;
      color?: string;
      remark?: string;
    }
  }
}
