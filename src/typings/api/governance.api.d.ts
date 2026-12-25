declare namespace Api {
  namespace Governance {
    type LineageEntityType = 'TABLE' | 'VIEW' | 'APPLICATION_234' | 'DATA_SERVICE_250' | 'EXTERNAL_ASSET';
    type LineageEdgeCategory = 'DATA_FLOW' | 'CONTROL_FLOW';
    type LineageSourceType =
      | 'MANUAL'
      | 'VIEW_DDL'
      | 'SQL_PARSE'
      | 'DS_SQL_AST'
      | 'SEATUNNEL'
      | 'OPENLINEAGE'
      | 'APP_BINDING';
    type LineageTransformType =
      | 'DIRECT'
      | 'NORMALIZE'
      | 'CODE_MAP'
      | 'BACKFILL'
      | 'AGGREGATE'
      | 'EXTRACT'
      | 'EXPRESSION'
      | 'SERVICE_EXPOSE';
    type LineageMacroLens = 'ORG_LAYER' | 'DATASOURCE' | 'APPLICATION' | 'DOMAIN';
    type LineageRiskType = 'SENSITIVITY_DOWNGRADE' | 'ACQUIRE_MODE_LEAK' | 'DERIVATION_PAIR_RISK';
    type LineageAlertStatus = 'OPEN' | 'APPROVED_EXCEPTION' | 'RESOLVED';

    interface ColumnRef {
      columnId?: CommonType.IdType | null;
      columnName: string;
      fqn?: string;
    }

    interface ColumnLineageItem {
      fromColumns: ColumnRef[];
      toColumn: ColumnRef;
      transformType?: LineageTransformType | string;
      transformExpr?: string;
    }

    interface TempTableHop {
      fromEntity: string;
      toEntity: string;
    }

    interface LineageColumn {
      columnId?: CommonType.IdType | null;
      columnName: string;
      dataType?: string;
      isPk?: '0' | '1';
      displayComment?: string;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      stdDeCode?: string;
      sjxbh?: string;
      hasLineage: boolean;
    }

    interface LineageNode {
      nodeId: string;
      entityType: LineageEntityType | string;
      objectType?: string;
      entityStatus?: 'ACTIVE' | 'OFFLINE' | 'EXTERNAL' | string;
      entityId?: CommonType.IdType | null;
      fqn: string;
      name: string;
      displayName?: string;
      displayComment?: string;
      dsId?: CommonType.IdType | null;
      dsName?: string;
      dsType?: string;
      dsDeleted?: boolean;
      dbName?: string;
      schemaName?: string;
      orgLayerCode?: string;
      orgLayerLabel?: string;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
      appName?: string;
      ownerOrgName?: string;
      businessDomain?: string;
      versionLabel?: string;
      rowCount?: number;
      columnCount?: number;
      anomalyFlag?: string;
      hasBreakingChange?: boolean;
      hasSecurityRisk?: boolean;
      securityRiskTypes?: string[];
      direction: 'ROOT' | 'UPSTREAM' | 'DOWNSTREAM';
      depth: number;
      hasMoreUpstream?: boolean;
      hasMoreDownstream?: boolean;
      columns?: LineageColumn[];
    }

    interface LineageEdge {
      edgeId: CommonType.IdType;
      edgeIds?: CommonType.IdType[];
      fromNodeId: string;
      toNodeId: string;
      fromFqn: string;
      toFqn: string;
      edgeCategory: LineageEdgeCategory | string;
      sourceType: LineageSourceType | string;
      sourceTypes?: string[];
      transformType?: string;
      pipelineName?: string;
      pipelineType?: string;
      processCount?: number;
      healthStatus?: string;
      sqlQuery?: string;
      edgeDesc?: string;
      confidenceScore?: number;
      isVerified?: '0' | '1';
      columnsLineage?: ColumnLineageItem[];
      tempTables?: TempTableHop[];
      securityRisks?: string[];
      updateTime?: string;
    }

    interface LineageGraph {
      rootNodeId: string;
      upstreamDepth: number;
      downstreamDepth: number;
      hiddenNodes: number;
      totalNodes: number;
      totalEdges: number;
      totalColumnEdges: number;
      nodes: LineageNode[];
      edges: LineageEdge[];
    }

    interface LineageEdgeSaveParams {
      fromEntityType: LineageEntityType | string;
      fromEntityId?: CommonType.IdType | null;
      fromFqn?: string;
      fromDisplayName?: string;
      toEntityType: LineageEntityType | string;
      toEntityId?: CommonType.IdType | null;
      toFqn?: string;
      toDisplayName?: string;
      edgeCategory?: LineageEdgeCategory;
      sourceType?: LineageSourceType;
      transformType?: LineageTransformType | string;
      pipelineName?: string;
      pipelineType?: string;
      sqlQuery?: string;
      edgeDesc?: string;
      columnsLineage?: ColumnLineageItem[] | null;
    }

    interface LineageImpactQueryParams {
      tableId?: CommonType.IdType | null;
      fqn?: string;
      direction?: 'DOWNSTREAM' | 'UPSTREAM';
      granularity?: 'TABLE' | 'COLUMN';
      columnName?: string;
      maxDepth?: number;
      onlyRisk?: boolean;
      keyword?: string;
    }

    interface LineageImpactItem {
      hop: number;
      direction: 'DOWNSTREAM' | 'UPSTREAM';
      granularity: 'TABLE' | 'COLUMN';
      entityType: string;
      entityId?: CommonType.IdType | null;
      fqn: string;
      tableName: string;
      displayName?: string;
      dsName?: string;
      dsType?: string;
      orgLayerCode?: string;
      orgLayerLabel?: string;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
      appName?: string;
      ownerOrgName?: string;
      anomalyFlag?: string;
      hasBreakingChange?: boolean;
      securityRisks?: string[];
      sourceColumn?: string;
      affectedColumn?: string;
      transformType?: string;
      shortestPath?: string;
    }

    interface LineageLayerStat {
      layerCode: string;
      layerLabel: string;
      tableCount: number;
      coveredCount: number;
      openAlertCount: number;
    }

    interface LineageOverview {
      totalActiveTables: number;
      lineageCoveredTables: number;
      coverageRate: number;
      totalTableEdges: number;
      totalColumnEdges: number;
      totalViews: number;
      parsedViews: number;
      openSecurityAlerts: number;
      highRiskAlerts: number;
      downgradeAlertCount: number;
      acquireLeakAlertCount: number;
      derivationAlertCount: number;
      abnormalImpactedTables: number;
      crossDatasourceEdges: number;
      sourceDistribution: Record<string, number>;
      layerStats: LineageLayerStat[];
    }

    interface MacroNode {
      id: string;
      label: string;
      subLabel?: string;
      category: string;
      order: number;
      assetCount: number;
      openAlertCount: number;
    }

    interface MacroEdge {
      id: string;
      fromId: string;
      toId: string;
      tableEdgeCount: number;
      columnEdgeCount: number;
      hasSecurityRisk: boolean;
      samplePairs?: string[];
    }

    interface LineageMacroGraph {
      lens: LineageMacroLens | string;
      nodes: MacroNode[];
      edges: MacroEdge[];
    }

    interface LineageCatalogRow {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      dsType?: string;
      dsDeleted?: boolean;
      dbName?: string;
      schemaId?: CommonType.IdType;
      schemaName?: string;
      tableName: string;
      displayName?: string;
      objectType?: string;
      fqn: string;
      orgLayerCode?: string;
      orgLayerLabel?: string;
      orgLayerSource?: 'TABLE' | 'SCHEMA' | 'AUTO' | string;
      schemaOrgLayerCode?: string;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
      appName?: string;
      upstreamCount: number;
      downstreamCount: number;
      columnEdgeCount: number;
      openAlertCount: number;
      hasLineage: boolean;
      sourceTypes?: string[];
    }

    type LineageCatalogList = Api.Common.PaginatingQueryRecord<LineageCatalogRow>;

    interface LineageSqlParseParams {
      sqlScript: string;
      preStatements?: string[];
      postStatements?: string[];
      dialect?: string;
      dsId?: CommonType.IdType | null;
      defaultDbName?: string;
      defaultSchemaName?: string;
      pipelineName?: string;
      staticVars?: Record<string, string>;
      commitToGraph?: boolean;
    }

    interface PreviewEdge {
      fromRawName: string;
      fromFqn: string;
      fromDisplayName?: string;
      fromMatched: boolean;
      toRawName: string;
      toFqn: string;
      toDisplayName?: string;
      toMatched: boolean;
      transformType?: string;
      confidenceScore: number;
      usedFallbackParser: boolean;
      columnsLineage?: ColumnLineageItem[];
      tempTables?: TempTableHop[];
    }

    interface LineageSqlPreview {
      totalStatements: number;
      parsedStatements: number;
      failedStatements: number;
      tableEdgeCount: number;
      columnEdgeCount: number;
      committed: boolean;
      jobId?: CommonType.IdType | null;
      edges: PreviewEdge[];
      unresolvedEntities?: string[];
      errors?: string[];
    }

    interface LineageParseJob {
      jobId: CommonType.IdType;
      jobType: string;
      dsId?: CommonType.IdType | null;
      dsName?: string;
      dialect?: string;
      totalStatements: number;
      parsedStatements: number;
      failedStatements: number;
      tableEdgesCreated: number;
      columnEdgesCreated: number;
      unresolvedEntities?: string[];
      status: string;
      errorMessage?: string;
      durationMs?: number;
      startTime?: string;
      endTime?: string;
      createTime?: string;
    }

    type LineageParseJobList = Api.Common.PaginatingQueryRecord<LineageParseJob>;

    interface LineageSecurityAlert {
      alertId: CommonType.IdType;
      alertKey: string;
      riskType: LineageRiskType | string;
      riskLevel: 'HIGH' | 'MEDIUM' | string;
      targetTableId: CommonType.IdType;
      targetTableFqn: string;
      targetTableName?: string;
      targetOrgLayer?: string;
      sourceTableIds?: CommonType.IdType[];
      lineagePath?: string[];
      riskTitle: string;
      riskSummary?: string;
      riskDetail?: Record<string, any>;
      handleStatus: LineageAlertStatus | string;
      handleComment?: string;
      handledBy?: CommonType.IdType | null;
      handledTime?: string;
      lastDetectedTime?: string;
    }

    type LineageSecurityAlertList = Api.Common.PaginatingQueryRecord<LineageSecurityAlert>;

    interface LineageAlertHandleParams {
      handleStatus: LineageAlertStatus;
      handleComment?: string;
    }
  }
}
