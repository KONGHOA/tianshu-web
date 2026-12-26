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
  }
}
