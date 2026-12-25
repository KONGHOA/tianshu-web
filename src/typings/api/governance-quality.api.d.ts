declare namespace Api {
  namespace GovernanceQuality {
    type DimensionCode = 'COMPLETENESS' | 'VALIDITY' | 'ACCURACY' | 'UNIQUENESS' | 'TIMELINESS' | 'BUSINESS_LOGIC';
    type SuiteType = 'BASIC' | 'LOGICAL';
    type SampleMode = 'FULL' | 'LIMIT' | 'RATIO' | 'TIME_WINDOW';
    type ResultStatus = 'PASS' | 'WARN' | 'FAIL' | 'NOT_EVALUATED';
    type AlertMode = 'ON_EXCEED' | 'ON_APPEAR';

    interface ParamSchemaField {
      key: string;
      label: string;
      type: 'text' | 'textarea' | 'number' | 'column' | 'select';
      required?: boolean;
      placeholder?: string;
      options?: Array<{ label: string; value: string }>;
    }

    interface RuleTemplate {
      templateId: CommonType.IdType;
      templateCode: string;
      templateName: string;
      dimensionCode: DimensionCode | string;
      checkItemCode: string;
      metricLevel: 'TABLE' | 'COLUMN' | 'CROSS_TABLE' | 'CUSTOM_SQL' | string;
      direction: 'POSITIVE' | 'NEGATIVE' | string;
      suitableTypes: string;
      defaultExpectedType: string;
      defaultFormulaType: string;
      defaultOperator: string;
      defaultWarnThreshold?: number | null;
      defaultFailThreshold: number;
      paramSchemaJson: string;
      sqlTemplateDesc?: string;
      remark?: string;
    }

    interface Suite {
      suiteId: CommonType.IdType;
      suiteCode: string;
      suiteName: string;
      suiteType: SuiteType | string;
      dsId?: CommonType.IdType | null;
      dsName?: string;
      dsType?: string;
      tableId?: CommonType.IdType | null;
      tableName?: string;
      catalogResourceId?: CommonType.IdType | null;
      catalogBsf?: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      sampleMode: SampleMode | string;
      sampleLimit?: number;
      sampleRatio?: number;
      sampleTimeCol?: string;
      sampleWindowHours?: number;
      filterJson?: string;
      cronExpr?: string;
      scheduleEnabled: '0' | '1';
      sampleRetentionDays: number;
      alertEnabled: '0' | '1';
      alertChannels?: string;
      alertReceivers?: string;
      feedbackTargetsJson?: string;
      lastExecId?: CommonType.IdType | null;
      lastExecTime?: string;
      lastExecStatus?: string;
      lastScore?: number | null;
      nextRunTime?: string | null;
      remark?: string;
      ruleCount?: number;
      enabledRuleCount?: number;
      rules?: Rule[];
      updateTime?: string;
    }

    interface SuiteSaveParams {
      suiteId?: CommonType.IdType | null;
      suiteCode?: string;
      suiteName: string;
      suiteType: SuiteType | string;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      catalogBsf?: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      sampleMode?: SampleMode | string;
      sampleLimit?: number;
      sampleRatio?: number;
      sampleTimeCol?: string;
      sampleWindowHours?: number;
      filterJson?: string;
      cronExpr?: string;
      scheduleEnabled?: '0' | '1';
      sampleRetentionDays?: number;
      alertEnabled?: '0' | '1';
      alertChannels?: string;
      alertReceivers?: string;
      feedbackTargetsJson?: string;
      remark?: string;
      ruleIds?: CommonType.IdType[];
    }

    interface Rule {
      ruleId: CommonType.IdType;
      ruleCode: string;
      ruleName: string;
      templateCode: string;
      dimensionCode: DimensionCode | string;
      checkItemCode: string;
      metricLevel: string;
      direction: string;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName: string;
      columnId?: CommonType.IdType | null;
      columnName?: string;
      catalogBsf?: string;
      catalogItemCode?: string;
      sourceOrigin: 'MANUAL' | 'STD_DERIVED' | 'CATALOG_DERIVED' | string;
      stdElementId?: CommonType.IdType | null;
      stdCodeSetId?: CommonType.IdType | null;
      paramsJson: string;
      filterJson?: string;
      dimensionColumn?: string;
      expectedType: string;
      expectedValue?: number | null;
      formulaType: string;
      operatorType: string;
      warnThreshold?: number | null;
      failThreshold: number;
      alertMode: AlertMode | string;
      weight: number;
      autoCloseIncident: '0' | '1';
      enabled: '0' | '1';
      errDescription?: string;
      fixSuggestion?: string;
      remark?: string;
      updateTime?: string;
    }

    interface RuleSaveParams {
      ruleId?: CommonType.IdType | null;
      suiteId?: CommonType.IdType | null;
      ruleCode?: string;
      ruleName?: string;
      templateCode: string;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      columnId?: CommonType.IdType | null;
      columnName?: string;
      paramsJson?: string;
      filterJson?: string;
      dimensionColumn?: string;
      expectedType?: string;
      expectedValue?: number | null;
      formulaType?: string;
      operatorType?: string;
      warnThreshold?: number | null;
      failThreshold?: number;
      alertMode?: AlertMode | string;
      weight?: number;
      autoCloseIncident?: '0' | '1';
      enabled?: '0' | '1';
      errDescription?: string;
      fixSuggestion?: string;
      remark?: string;
    }

    interface DryRunParams {
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      templateCode: string;
      columnName?: string;
      paramsJson?: string;
      filterJson?: string;
      dimensionColumn?: string;
      expectedType?: string;
      expectedValue?: number | null;
      formulaType?: string;
      operatorType?: string;
      warnThreshold?: number | null;
      failThreshold?: number;
      alertMode?: string;
      sampleLimit?: number;
    }

    interface DryRunResult {
      resultStatus: ResultStatus | string;
      score: number;
      totalRows: number;
      actualValue?: number | null;
      expectedValue?: number | null;
      calculatedValue?: number | null;
      alertTriggered: boolean;
      executedSql?: string;
      inspectionSql?: string;
      errorMsg?: string;
      durationMs: number;
      columns: Array<{ columnName: string; columnComment: string }>;
      samples: Record<string, any>[];
    }

    interface DerivePreviewItem {
      candidateKey: string;
      ruleName: string;
      templateCode: string;
      templateName: string;
      dimensionCode: string;
      checkItemCode: string;
      columnId?: CommonType.IdType | null;
      columnName?: string;
      columnComment?: string;
      sourceOrigin: string;
      sourceBasis: string;
      paramsJson: string;
      warnThreshold?: number | null;
      failThreshold?: number | null;
      errDescription?: string;
      fixSuggestion?: string;
      alreadyExists: boolean;
    }

    interface Execution {
      execId: CommonType.IdType;
      execNo: string;
      suiteId: CommonType.IdType;
      suiteName: string;
      suiteType: string;
      execMode: string;
      triggerBy?: string;
      totalRules: number;
      passedRules: number;
      warnRules: number;
      failedRules: number;
      notEvaluatedRules: number;
      compiledSqlCount: number;
      score: number;
      execStatus: string;
      alertTriggered: '0' | '1';
      alertSummary?: string;
      feedbackStatus: string;
      feedbackLogJson?: string;
      startTime: string;
      endTime?: string;
      durationMs: number;
      errorMsg?: string;
    }

    interface ExecutionResult {
      resultId: CommonType.IdType;
      execId: CommonType.IdType;
      suiteId: CommonType.IdType;
      ruleId: CommonType.IdType;
      ruleName: string;
      templateCode: string;
      dimensionCode: string;
      checkItemCode: string;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName: string;
      columnName?: string;
      totalRows: number;
      actualValue?: number | null;
      expectedValue?: number | null;
      calculatedValue?: number | null;
      score: number;
      resultStatus: ResultStatus | string;
      alertMode?: string;
      alertTriggered: '0' | '1';
      appliedThresholdJson?: string;
      dimensionBreakdownJson?: string;
      executedSql?: string;
      inspectionSql?: string;
      maskedSamplesJson?: string;
      sampleCount: number;
      sampleExpireTime?: string;
      samplePurged: '0' | '1';
      errorMsg?: string;
      durationMs: number;
    }

    interface ExecutionDetail {
      execution: Execution;
      results: ExecutionResult[];
      dimensionSummary: Array<{
        dimensionCode: string;
        label: string;
        ruleCount: number;
        failedCount: number;
        avgScore: number | null;
      }>;
      pushdownCompressionDesc: string;
    }

    interface SamplePage {
      allowed: boolean;
      denyReason?: string;
      pageNum: number;
      pageSize: number;
      totalHint: number;
      columns: Array<{ columnName: string; columnComment: string; masked: boolean; maskReason?: string }>;
      rows: Record<string, any>[];
      inspectionSql?: string;
    }

    interface MetricHistory {
      metricId: CommonType.IdType;
      trackType: string;
      processStage: string;
      gaTableType: string;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      catalogBsf?: string;
      catalogItemCode?: string;
      metricTime: string;
      periodStartTime?: string;
      periodEndTime?: string;
      expectedRows?: number;
      actualRows?: number;
      checkedRows?: number;
      errorRows?: number;
      metricValue?: number;
      metricScore?: number;
    }

    interface KnowledgeItem {
      kbId?: CommonType.IdType | null;
      kbCode?: string;
      title: string;
      dimensionCode: string;
      checkItemCode: string;
      templateCode?: string;
      ruleId?: CommonType.IdType | null;
      problemDesc: string;
      rootCause?: string;
      solutionGuide: string;
      referenceCount?: number;
      status?: string;
      updateTime?: string;
    }

    interface SubjectProfile {
      clearanceLevel: string;
      maxGaSensitivity: string;
      vendorRestricted: boolean;
      sampleAccessMode: string;
      guardSummary: string;
    }

    interface BatchDeriveResult {
      processedTables: number;
      createdRules: number;
      skippedRules: number;
      message?: string;
      details: Array<{
        tableId: CommonType.IdType;
        suiteId: CommonType.IdType;
        createdCount: number;
        skippedCount: number;
      }>;
    }

    interface Overview {
      globalScore: number | null;
      latestScoreDate?: string | null;
      scoreDelta: number | null;
      totalSuites: number;
      activeSuites: number;
      totalRules: number;
      enabledRules: number;
      stdDerivedRules: number;
      todayExecCount: number;
      todayFailedRules: number;
      unpurgedSampleCount: number;
      knowledgeCount: number;
      dimensionScores: Array<{ dimensionCode: string; label: string; score: number | null }>;
      dailyTrend: Array<{
        date: string;
        score: number;
        checkedRows: number;
        errorRows: number;
        failedRules: number;
      }>;
      lowScoreTables: Array<{
        tableId: CommonType.IdType;
        tableName: string;
        score: number;
        checkedRules: number;
        failedRules: number;
        totalErrorRows: number;
        scoreDate: string;
      }>;
      realtimeSummary: {
        reportCount24h: number;
        checkedRows24h: number;
        errorRows24h: number;
        passRate24h: number | null;
      };
    }

    type SuiteList = Api.Common.PaginatingQueryRecord<Suite>;
    type RuleList = Api.Common.PaginatingQueryRecord<Rule>;
    type ExecutionList = Api.Common.PaginatingQueryRecord<Execution>;
    type MetricHistoryList = Api.Common.PaginatingQueryRecord<MetricHistory>;
    type KnowledgeList = Api.Common.PaginatingQueryRecord<KnowledgeItem>;
  }
}
