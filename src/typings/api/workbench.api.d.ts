declare namespace Api {
  namespace Workbench {
    type ScopeType = 'PERSONAL' | 'TEAM';
    type CodeMode = '0' | '1' | '2';
    type ExportFormat = 'CSV' | 'XLSX' | 'JSON' | 'INSERT' | 'MARKDOWN' | 'BCP_ZIP';
    type ExecStatus = 'SUCCESS' | 'BLOCKED' | 'FAILED' | 'CANCELLED';

    interface SubjectBrief {
      clearanceLevel: string;
      allowedAcquireModes: string[];
      vendorRestricted: boolean;
      canExport: boolean;
      maxPageSize: number;
    }

    interface ColBrief {
      name: string;
      dataType: string;
      comment: string;
      pk: boolean;
    }

    interface TableBrief {
      tableId: CommonType.IdType;
      dbName: string;
      schemaName: string;
      tableName: string;
      displayName: string;
      orgLayerCode: string;
      sensitivityLevel: string;
      columns: ColBrief[];
    }

    interface SchemaContextResp {
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      tables: TableBrief[];
    }

    interface SqlExecuteParams {
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      sql: string;
      queryId?: string;
      pageNum?: number;
      pageSize?: number;
      codeMode?: CodeMode;
      explainOnly?: boolean;
      continueOnError?: boolean;
    }

    interface SqlExportParams {
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      sql: string;
      format: ExportFormat;
      codeMode?: CodeMode;
      maxRows?: number;
      fileName?: string;
    }

    interface ColumnHeader {
      name: string;
      label: string;
      dataType: string;
      comment: string;
      primaryKey: boolean;
      masked: boolean;
      maskStrategy: string;
      dictTranslated: boolean;
    }

    interface StatementResult {
      index: number;
      sql: string;
      executedSql?: string;
      status: ExecStatus;
      message: string;
      explain: boolean;
      durationMs: number;
      pageNum: number;
      pageSize: number;
      returnedRows: number;
      hasMore: boolean;
      maxSensitivityLevel?: string;
      hitTables: string[];
      prunedColumns: string[];
      maskedColumns: string[];
      watermarkApplied: boolean;
      columns: ColumnHeader[];
      rows: Record<string, any>[];
      warnings: string[];
    }

    interface SqlExecuteResp {
      queryId: string;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      totalDurationMs: number;
      subjectBrief: SubjectBrief;
      results: StatementResult[];
    }

    interface ScriptFolder {
      folderId: CommonType.IdType;
      parentId: CommonType.IdType;
      folderName: string;
      scopeType: ScopeType;
      ownerUserId: CommonType.IdType;
      sortOrder: number;
      createTime?: string;
    }

    interface ScriptItem {
      scriptId: CommonType.IdType;
      folderId: CommonType.IdType;
      scriptName: string;
      dsId?: CommonType.IdType | null;
      dbName?: string;
      schemaName?: string;
      sqlContent: string;
      scopeType: ScopeType;
      ownerUserId: CommonType.IdType;
      ownerName?: string;
      pinned: string;
      description?: string;
      updateTime?: string;
    }

    interface PinnedAsset {
      pinId: CommonType.IdType;
      userId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      dbName: string;
      schemaName: string;
      tableName: string;
      tableId?: CommonType.IdType | null;
      assetType: string;
      createTime?: string;
    }

    interface SqlAuditLog {
      auditId: CommonType.IdType;
      queryId: string;
      operatorId?: CommonType.IdType;
      operatorName?: string;
      deptName?: string;
      clientIp?: string;
      clientLocation?: string;
      dsId?: CommonType.IdType;
      dsName?: string;
      dbName?: string;
      schemaName?: string;
      actionType: 'QUERY' | 'EXPLAIN' | 'EXPORT' | string;
      sqlText?: string;
      sqlHash?: string;
      hitTables?: string;
      maxSensitivityLevel?: string;
      maskedColCount: number;
      prunedColCount: number;
      rowCount: number;
      durationMs: number;
      execStatus: ExecStatus | string;
      errorMsg?: string;
      execTime?: string;
    }

    interface AuditOverviewResp {
      totalCount: number;
      successCount: number;
      blockedCount: number;
      failedCount: number;
      exportCount: number;
      operatorCount: number;
      avgDurationMs: number;
      total: number;
      rows: SqlAuditLog[];
    }

    // ==================== Phase 2: 受控写变更审批、贯标建表比对与批量质检导入 ====================

    type TicketType = 'DDL_CREATE' | 'DDL_ALTER' | 'DDL_DIFF' | 'DML_EDIT';
    type TicketStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXECUTED' | 'FAILED' | 'CANCELLED';

    interface DmlRowUpdateItem {
      pkValues: Record<string, any>;
      beforeValues?: Record<string, any>;
      afterValues: Record<string, any>;
    }

    interface DmlEditPreviewParams {
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      tableName: string;
      inserts?: Record<string, any>[];
      updates?: DmlRowUpdateItem[];
      deletes?: Record<string, any>[];
    }

    interface DmlEditPreviewResp {
      allowed: boolean;
      denyReason?: string;
      dsName?: string;
      orgLayerCode?: string;
      riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | string;
      insertCount: number;
      updateCount: number;
      deleteCount: number;
      lineageImpactCount: number;
      generatedSql?: string;
      diffRows?: Record<string, any>[];
      warnings?: string[];
    }

    interface ChangeTicketSubmitParams {
      ticketType: TicketType | string;
      title: string;
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      tableName?: string;
      tableId?: CommonType.IdType | null;
      orgLayerCode?: string;
      sqlScript: string;
      beforeAfterDiffJson?: string;
      stdComplianceScore?: number;
      submitReason?: string;
    }

    interface ChangeTicket {
      ticketId: CommonType.IdType;
      ticketNo: string;
      ticketType: TicketType | string;
      title: string;
      dsId: CommonType.IdType;
      dsName: string;
      dbName?: string;
      schemaName?: string;
      tableName?: string;
      orgLayerCode?: string;
      sqlScript: string;
      beforeAfterDiffJson?: string;
      stdComplianceScore: number;
      lineageImpactCount: number;
      lineageImpactJson?: string;
      riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | string;
      status: TicketStatus | string;
      submitterId: CommonType.IdType;
      submitterName: string;
      submitReason?: string;
      reviewerId?: CommonType.IdType | null;
      reviewerName?: string;
      reviewComment?: string;
      reviewTime?: string;
      execTime?: string;
      affectedRows: number;
      execDurationMs: number;
      execError?: string;
      createTime?: string;
    }

    interface ChangeTicketPageResp {
      totalCount: number;
      pendingCount: number;
      approvedCount: number;
      executedCount: number;
      rejectedOrFailedCount: number;
      total: number;
      rows: ChangeTicket[];
    }

    interface DataElementSuggest {
      sourceType: 'ELEMENT' | 'PUBLIC_ITEM' | string;
      code: string;
      cnName: string;
      suggestedColumnName: string;
      dataType: string;
      length?: number | null;
      scale?: number | null;
      defaultNotNull?: boolean;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      maskStrategy?: string;
      description?: string;
    }

    interface ColumnDesignItem {
      columnName: string;
      originalColumnName?: string;
      dataType: string;
      length?: number | null;
      scale?: number | null;
      primaryKey?: boolean;
      nullable?: boolean;
      defaultValue?: string;
      comment?: string;
      stdDeCode?: string;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
    }

    interface IndexDesignItem {
      indexName: string;
      unique?: boolean;
      columns: string[];
    }

    interface TableDesignParams {
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      existingTableId?: CommonType.IdType | null;
      tableName: string;
      tableComment?: string;
      orgLayerCode?: string;
      columns: ColumnDesignItem[];
      indexes?: IndexDesignItem[];
    }

    interface ComplianceCheckItem {
      ruleName: string;
      passed: boolean;
      score: number;
      maxScore: number;
      detail: string;
    }

    interface LineageImpactBrief {
      hop: number;
      tableName: string;
      displayName?: string;
      dsName?: string;
      orgLayerLabel?: string;
      recordSensitivityLevel?: string;
    }

    interface TableDdlPreviewResp {
      mode: 'CREATE' | 'ALTER' | string;
      dialect: string;
      writeBlocked: boolean;
      blockReason?: string;
      ddlSql: string;
      complianceScore: number;
      complianceChecks: ComplianceCheckItem[];
      lineageImpactCount: number;
      lineageImpacts: LineageImpactBrief[];
      riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | string;
    }

    interface SchemaDiffParams {
      sourceDsId: CommonType.IdType;
      sourceSchemaName?: string;
      sourceTableName?: string;
      targetDsId: CommonType.IdType;
      targetSchemaName?: string;
      targetTableName?: string;
    }

    interface ColumnDiffItem {
      columnName: string;
      diffType: 'ADDED' | 'REMOVED' | 'MODIFIED' | string;
      sourceSpec: string;
      targetSpec: string;
      detail: string;
    }

    interface TableDiffItem {
      tableName: string;
      diffType: 'ADDED' | 'REMOVED' | 'MODIFIED' | 'IDENTICAL' | string;
      summary: string;
      columnDiffs: ColumnDiffItem[];
    }

    interface SchemaDiffResp {
      sourceLabel: string;
      targetLabel: string;
      targetDialect: string;
      addedTableCount: number;
      removedTableCount: number;
      modifiedTableCount: number;
      identicalTableCount: number;
      tableDiffs: TableDiffItem[];
      migrationDdl: string;
    }

    interface ImportColumnMapping {
      sourceHeader: string;
      targetColumn: string;
      targetDataType?: string;
      targetNotNull?: boolean;
      targetPk?: boolean;
      autoMatched?: boolean;
    }

    interface DirtyRowIssue {
      rowIndex: number;
      columnName: string;
      dimension: string;
      reason: string;
    }

    interface ImportPreviewResp {
      writeBlocked: boolean;
      blockReason?: string;
      fileName: string;
      fileFormat: string;
      fileSizeBytes: number;
      fileSha256: string;
      totalRows: number;
      validRows: number;
      dirtyRows: number;
      sourceHeaders: string[];
      columnMappings: ImportColumnMapping[];
      dirtyIssues: DirtyRowIssue[];
      sampleRows: Record<string, any>[];
    }

    interface ImportJob {
      jobId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName: string;
      dbName?: string;
      schemaName?: string;
      tableName: string;
      fileName: string;
      fileFormat: string;
      fileSizeBytes: number;
      fileSha256: string;
      totalRows: number;
      validRows: number;
      dirtyRows: number;
      importedRows: number;
      columnMappingJson?: string;
      dirtyReportJson?: string;
      status: 'COMPLETED' | 'PARTIAL_DIRTY' | 'BLOCKED' | 'FAILED' | string;
      errorMsg?: string;
      operatorName: string;
      durationMs: number;
      createTime?: string;
    }

    // ==================== Phase 3: ER 实体关系图谱与观者隔离自助 BI 看板 ====================

    interface ErColumn {
      columnName: string;
      dataType: string;
      dataLength?: number | null;
      primaryKey: boolean;
      nullable: boolean;
      foreignKey: boolean;
      comment?: string;
    }

    interface ErTableNode {
      tableId: CommonType.IdType;
      tableName: string;
      displayName?: string;
      schemaName?: string;
      orgLayerCode?: string;
      sensitivityLevel?: string;
      columns: ErColumn[];
    }

    interface ErEdge {
      id: string;
      sourceTable: string;
      sourceColumn: string;
      targetTable: string;
      targetColumn: string;
      edgeType: 'PHYSICAL' | 'VIRTUAL' | 'INFERRED' | string;
      constraintName?: string;
      relationType?: string;
    }

    interface ErGraphResp {
      diagramId?: CommonType.IdType | null;
      diagramName: string;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      schemaName: string;
      fkSourceMode: string;
      elapsedMs: number;
      tableCount: number;
      physicalFkCount: number;
      virtualEdgeCount: number;
      inferredEdgeCount: number;
      nodes: ErTableNode[];
      edges: ErEdge[];
      savedPositions?: Record<string, { x: number; y: number }>;
    }

    interface ErDiagramItem {
      diagramId: CommonType.IdType;
      diagramName: string;
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      scopeType: ScopeType;
      ownerUserId?: CommonType.IdType;
      ownerName?: string;
      positionsJson?: string;
      virtualEdgesJson?: string;
      updateTime?: string;
    }

    type BiChartType =
      | 'KPI'
      | 'BAR'
      | 'LINE'
      | 'AREA'
      | 'PIE'
      | 'DONUT'
      | 'HORIZONTAL_BAR'
      | 'SCATTER'
      | 'FUNNEL'
      | 'TABLE';

    interface BiDashboard {
      dashboardId: CommonType.IdType;
      title: string;
      description?: string;
      scopeType: ScopeType;
      refreshIntervalSec: number;
      ownerUserId?: CommonType.IdType;
      ownerName?: string;
      layoutJson?: string;
      updateTime?: string;
    }

    interface BiChart {
      chartId: CommonType.IdType;
      dashboardId: CommonType.IdType;
      title: string;
      chartType: BiChartType | string;
      dsId: CommonType.IdType;
      dbName?: string;
      schemaName?: string;
      sqlText: string;
      xField: string;
      yFieldsJson: string;
      seriesField?: string;
      colSpan: number;
      heightPx: number;
      sortOrder: number;
      optionsJson?: string;
    }

    interface BiChartQueryResp {
      allowed: boolean;
      message?: string;
      durationMs: number;
      returnedRows: number;
      maxSensitivityLevel?: string;
      maskedColumns?: string[];
      prunedColumns?: string[];
      watermarkApplied: boolean;
      viewerWatermark: string;
      columns: ColumnHeader[];
      rows: Record<string, any>[];
    }

    // ==================== Phase 4: 纯内网 AI SQL 副驾、模型纳管与安全审计 ====================

    type AiProviderType = 'VLLM' | 'OLLAMA' | 'OPENAI_COMPAT' | 'LOCAL_RULE';
    type AiTaskMode = 'NL2SQL' | 'EXPLAIN' | 'OPTIMIZE' | 'FIX' | 'CONVERT';

    interface AiModelCfg {
      modelId: CommonType.IdType;
      modelName: string;
      providerType: AiProviderType | string;
      endpointUrl: string;
      modelCode: string;
      temperature: number;
      maxTokens: number;
      timeoutMs: number;
      isDefault: '0' | '1' | string;
      status: '0' | '1' | string;
      remark?: string;
      hasApiKey?: boolean;
      apiKeyMasked?: string;
      updateTime?: string;
    }

    interface AiModelSaveParams {
      modelId?: CommonType.IdType | null;
      modelName: string;
      providerType: AiProviderType | string;
      endpointUrl?: string;
      modelCode?: string;
      apiKey?: string;
      temperature?: number;
      maxTokens?: number;
      timeoutMs?: number;
      isDefault?: '0' | '1';
      status?: '0' | '1';
      remark?: string;
    }

    interface AiModelTestResp {
      reachable: boolean;
      providerType: string;
      endpointUrl: string;
      latencyMs: number;
      message: string;
    }

    interface AiChatParams {
      modelId?: CommonType.IdType | null;
      dsId?: CommonType.IdType | null;
      dbName?: string;
      schemaName?: string;
      taskMode: AiTaskMode;
      targetDialect?: string;
      prompt?: string;
      currentSql?: string;
      errorMessage?: string;
      selectedTables?: string[];
    }

    interface AiChatResp {
      aiAuditId?: CommonType.IdType | null;
      taskMode: AiTaskMode | string;
      modelId?: CommonType.IdType | null;
      modelName: string;
      execMode: 'REMOTE_LLM' | 'OFFLINE_HEURISTIC' | string;
      promptMasked: string;
      piiMaskedInPrompt: boolean;
      zeroSampleRowsGuaranteed: boolean;
      authorizedTableCount: number;
      authorizedTableNames: string[];
      generatedSql: string;
      sqlReadonlyPassed: boolean;
      sqlSecurityMessage: string;
      explanation: string;
      optimizationHints: string[];
      promptTokens: number;
      completionTokens: number;
      durationMs: number;
    }

    interface AiAuditLog {
      aiAuditId: CommonType.IdType;
      operatorId?: CommonType.IdType;
      operatorName?: string;
      deptName?: string;
      clientIp?: string;
      dsId?: CommonType.IdType | null;
      dsName?: string;
      modelId?: CommonType.IdType | null;
      modelName?: string;
      taskMode: AiTaskMode | string;
      promptMasked?: string;
      schemaSummary?: string;
      generatedSql?: string;
      explanation?: string;
      sqlReadonlyPassed: '0' | '1' | string;
      execMode: 'REMOTE_LLM' | 'OFFLINE_HEURISTIC' | string;
      promptTokens: number;
      completionTokens: number;
      durationMs: number;
      execStatus: 'SUCCESS' | 'BLOCKED' | 'FAILED' | string;
      errorMsg?: string;
      createTime?: string;
    }

    interface AiAuditPageResp {
      totalCount: number;
      successCount: number;
      blockedCount: number;
      failedCount: number;
      remoteLlmCount: number;
      offlineEngineCount: number;
      total: number;
      rows: AiAuditLog[];
    }
  }
}
