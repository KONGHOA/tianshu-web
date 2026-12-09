/**
 * Namespace Api.Metadata
 *
 * 天枢元数据中心后端接口类型契约（批次 1）
 */
declare namespace Api {
  namespace Metadata {
    type SourceCategory = 'DATABASE' | 'SEARCH' | 'MESSAGING' | 'STORAGE' | 'NOSQL';
    type ConnectStatus = '0' | '1' | '2';

    interface FormFieldOption {
      label: string;
      value: string;
      [key: string]: unknown;
    }

    interface FormFieldSchema {
      key: string;
      label: string;
      component: 'input' | 'number' | 'password' | 'select' | 'switch' | 'textarea' | 'kv';
      group: 'basic' | 'auth' | 'advanced';
      required: boolean;
      secret: boolean;
      endpointIdentity: boolean;
      defaultValue?: any;
      placeholder?: string;
      helpText?: string;
      options?: FormFieldOption[];
      visibleWhenKey?: string;
      visibleWhenValue?: string;
    }

    interface TestConnectionStepDef {
      code: string;
      name: string;
      description: string;
      category: 'GATE' | 'CAPABILITY';
      mandatory: boolean;
      shortCircuit: boolean;
    }

    interface TestConnectionStepResult {
      code: string;
      name: string;
      category: 'GATE' | 'CAPABILITY';
      mandatory: boolean;
      status: 'PASSED' | 'WARNING' | 'FAILED' | 'SKIPPED';
      durationMs: number;
      summary?: string;
      errorMessage?: string;
      remediation?: string;
    }

    interface TestConnectionResult {
      passed: boolean;
      overallStatus: 'PASSED' | 'PASSED_WITH_WARNINGS' | 'FAILED';
      totalDurationMs: number;
      serverVersion?: string;
      message: string;
      steps: TestConnectionStepResult[];
    }

    interface DatasourceTypeMeta {
      sourceCategory: SourceCategory;
      sourceCategoryLabel: string;
      dsType: string;
      displayName: string;
      description: string;
      defaultPort: number;
      supported: boolean;
      formSchema: FormFieldSchema[];
      testSteps: TestConnectionStepDef[];
    }

    type OrgScopeMode = 'SINGLE' | 'MULTI';

    interface DatasourceCategory {
      categoryId: CommonType.IdType;
      parentId: CommonType.IdType;
      ancestors?: string;
      rootCode?: string;
      levelDepth?: number;
      categoryName: string;
      categoryCode: string;
      catalogL1Code?: string;
      colorToken?: string;
      iconName?: string;
      isBuiltin?: '0' | '1';
      status?: string;
      orderNum: number;
      remark?: string;
      datasourceCount: number;
      directDatasourceCount?: number;
      tableCount?: number;
      children: DatasourceCategory[];
    }

    type OrgCategory = DatasourceCategory;

    type DatasourceCategoryOperateParams = CommonType.RecordNullable<{
      categoryId: CommonType.IdType;
      parentId: CommonType.IdType;
      categoryName: string;
      categoryCode: string;
      colorToken: string;
      iconName: string;
      orderNum: number;
      remark: string;
    }>;

    interface OrgCategoryDryRun {
      dryRun: boolean;
      targetCategoryId?: CommonType.IdType | null;
      targetCategoryCode?: string;
      targetCategoryName?: string;
      targetRootCode?: string;
      effectiveSource?: string;
      affectedInheritedSchemas: number;
      affectedInheritedTables: number;
      preservedManualSchemas: number;
      preservedManualTables: number;
      resetManualTables: number;
      totalAffectedTables: number;
    }

    interface OrgCategoryUpdateParams {
      categoryId?: CommonType.IdType | null;
      categoryCode?: string;
      resetToInherit?: boolean;
      resetManualChildren?: boolean;
      dryRun?: boolean;
    }

    interface ResolvedOrgCategory {
      categoryId?: CommonType.IdType | null;
      categoryCode: string;
      categoryName: string;
      rootCode: string;
      catalogL1Code?: string;
      colorToken?: string;
      source: string;
      explicitOrgCatId?: CommonType.IdType | null;
    }

    interface DatasourceStats {
      totalCount: number;
      onlineCount: number;
      offlineCount: number;
      untestedCount: number;
      disabledCount?: number;
      avgGaCompleteness: number;
      totalTableCount?: number;
      categoryDistribution: Record<string, number>;
      typeDistribution: Record<string, number>;
    }

    type Datasource = Common.CommonRecord<{
      dsId: CommonType.IdType;
      dsName: string;
      sourceCategory: SourceCategory;
      dsType: string;
      dsTypeLabel?: string;
      categoryId?: CommonType.IdType | null;
      categoryName?: string;
      categoryCode?: string;
      rootCode?: string;
      categoryColorToken?: string;
      orgScopeMode?: OrgScopeMode;
      connSummary: string;
      connConfig?: Record<string, any>;
      connectStatus: ConnectStatus;
      lastTestTime?: string;
      lastTestResult?: TestConnectionResult | null;
      filterConfig?: Record<string, any> | null;
      status: Common.EnableStatus;
      appId?: CommonType.IdType | null;
      appName?: string;
      appCode?: string;
      providerCode?: string;
      ownerOrgCode?: string;
      ownerOrgName?: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      sourceTypeCode?: string;
      acquireModeCode?: string;
      collectRegionCode?: string;
      defaultSensitivityLevel?: string;
      updateCycleCode?: string;
      provideMode?: string;
      contactName?: string;
      contactPhone?: string;
      gaCompletenessScore: number;
      tableCount?: number;
      lastSyncTime?: string;
      lastSyncStatus?: string;
      syncEnabled?: string;
      lastProbeLatencyMs?: number;
      lastProbeError?: string;
      remark?: string;
    }>;

    type DatasourceSearchParams = CommonType.RecordNullable<{
      categoryId: CommonType.IdType;
      sourceCategory: SourceCategory;
      dsType: string;
      connectStatus: ConnectStatus;
      status: Common.EnableStatus;
      appId: CommonType.IdType;
      dsName: string;
      keyword: string;
    }> &
      Api.Common.CommonSearchParams;

    type DatasourceOperateParams = CommonType.RecordNullable<{
      dsId: CommonType.IdType;
      dsName: string;
      sourceCategory: SourceCategory;
      dsType: string;
      categoryId: CommonType.IdType;
      orgScopeMode: OrgScopeMode;
      connConfig: Record<string, any>;
      filterConfig: Record<string, any>;
      connectStatus: ConnectStatus;
      status: Common.EnableStatus;
      appId: CommonType.IdType;
      providerCode: string;
      ownerOrgCode: string;
      ownerOrgName: string;
      manageOrgCode: string;
      manageOrgName: string;
      sourceTypeCode: string;
      acquireModeCode: string;
      collectRegionCode: string;
      defaultSensitivityLevel: string;
      updateCycleCode: string;
      provideMode: string;
      contactName: string;
      contactPhone: string;
      remark: string;
      ignoreDeletedDuplicate: boolean;
    }>;

    interface DatasourceReferenceItem {
      category: string;
      label: string;
      count: number;
      samples: string[];
    }

    interface DatasourceReferenceSummary {
      dsId: CommonType.IdType;
      dsName: string;
      dsType?: string;
      connSummary?: string;
      tableCount: number;
      lineageEdgeCount: number;
      procTaskCount: number;
      intJobCount: number;
      scheduleCount: number;
      totalReferences: number;
      blocked: boolean;
      warningMessage: string;
      items: DatasourceReferenceItem[];
    }

    interface OrphanTableAuditItem {
      dsId: CommonType.IdType;
      dsName: string;
      dsType?: string;
      connSummary?: string;
      inRecycleBin: boolean;
      totalTableCount: number;
      activeTableCount: number;
      offlineTableCount: number;
      sampleTables: string[];
    }

    interface DatasourceTestParams {
      dsId?: CommonType.IdType | null;
      dsType: string;
      connConfig?: Record<string, any> | null;
    }

    interface DatasourceProbeAllResult {
      total: number;
      probed: number;
      skippedBackoff: number;
      online: number;
      offline: number;
      durationMs: number;
      probeTime: string;
    }

    type DatasourceList = Common.PaginatingQueryRecord<Datasource>;

    type Application = Common.CommonRecord<{
      appId: CommonType.IdType;
      appCode: string;
      appName: string;
      appDesc?: string;
      ownerOrgCode: string;
      ownerOrgName?: string;
      manageOrgCode: string;
      manageOrgName?: string;
      appCategoryCode: string;
      authLevelCodes?: string;
      inUseFlag: string;
      archType: string;
      accessUrl?: string;
      usageSceneCodes?: string;
      onlineDate?: string;
      offlineDate?: string;
      builderOrg?: string;
      opsOrg?: string;
      privacyCategories?: string;
      remark?: string;
      datasourceCount: number;
    }>;

    type ApplicationSearchParams = CommonType.RecordNullable<{
      appCode: string;
      appName: string;
      ownerOrgCode: string;
      appCategoryCode: string;
      inUseFlag: string;
      archType: string;
    }> &
      Api.Common.CommonSearchParams;

    type ApplicationOperateParams = CommonType.RecordNullable<{
      appId: CommonType.IdType;
      appCode: string;
      appName: string;
      appDesc: string;
      ownerOrgCode: string;
      ownerOrgName: string;
      manageOrgCode: string;
      manageOrgName: string;
      appCategoryCode: string;
      authLevelCodes: string;
      inUseFlag: string;
      archType: string;
      accessUrl: string;
      usageSceneCodes: string;
      onlineDate: string;
      offlineDate: string;
      builderOrg: string;
      opsOrg: string;
      privacyCategories: string;
      remark: string;
    }>;

    type ApplicationList = Common.PaginatingQueryRecord<Application>;

    // ==================== 批次 2：元数据目录、双轨治理、版本 Diff、日数据量与定时调度 ====================

    type TreeNodeType = 'DATASOURCE' | 'DATABASE' | 'SCHEMA' | 'TABLE';
    type VolumeAnomalyFlag = 'NORMAL' | 'ZERO_DROP' | 'SHARP_DROP' | 'SHARP_SPIKE' | 'STALE';
    type CommentOrigin = 'GOVERNED' | 'SOURCE' | 'EMPTY';
    type SyncMode = 'FULL' | 'NEW_TABLES_ONLY' | 'TABLE_SCOPED';
    type SyncStatus = 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED';

    interface CatalogTreeNode {
      key: string;
      nodeType: TreeNodeType;
      id: CommonType.IdType;
      dsId?: CommonType.IdType;
      dbId?: CommonType.IdType;
      schemaId?: CommonType.IdType;
      label: string;
      subLabel?: string;
      dsType?: string;
      objectType?: string;
      status?: string;
      connectStatus?: ConnectStatus;
      childCount?: number;
      rowCount?: number;
      hasCommentChanged?: boolean;
      anomalyFlag?: VolumeAnomalyFlag;
      versionLabel?: string;
      fqn?: string;
      isLeaf: boolean;
    }

    interface MetaDatabaseItem {
      dbId: CommonType.IdType;
      dsId: CommonType.IdType;
      dbName: string;
      isDefault: '0' | '1';
      fqn: string;
      sourceComment?: string;
      businessComment?: string;
      displayComment?: string;
      status: string;
      schemaCount: number;
      tableCount: number;
      viewCount: number;
      totalRows: number;
      totalStorageBytes: number;
      lastSyncTime?: string;
    }

    interface MetaSchemaItem {
      schemaId: CommonType.IdType;
      dsId: CommonType.IdType;
      dbId: CommonType.IdType;
      dbName: string;
      schemaName: string;
      fqn: string;
      sourceComment?: string;
      businessComment?: string;
      displayComment?: string;
      orgLayerCode?: string;
      explicitOrgCatId?: CommonType.IdType | null;
      effectiveOrgCatId?: CommonType.IdType | null;
      orgCategoryName?: string;
      orgRootCode?: string;
      orgColorToken?: string;
      orgCatSource?: string;
      orgCatSourceLabel?: string;
      status: string;
      tableCount: number;
      viewCount: number;
      totalRows: number;
      totalStorageBytes: number;
      lastSyncTime?: string;
    }

    interface MetaTableListItem {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      dbId: CommonType.IdType;
      dbName: string;
      schemaId: CommonType.IdType;
      schemaName: string;
      tableName: string;
      objectType: string;
      fqn: string;
      orgLayerCode?: string;
      explicitOrgCatId?: CommonType.IdType | null;
      effectiveOrgCatId?: CommonType.IdType | null;
      orgCategoryName?: string;
      orgRootCode?: string;
      orgColorToken?: string;
      orgCatSource?: string;
      orgCatSourceLabel?: string;
      displayName?: string;
      sourceComment?: string;
      businessComment?: string;
      businessMeaning?: string;
      displayComment?: string;
      commentOrigin: CommentOrigin;
      commentModified?: boolean;
      commentUpdatedBy?: CommonType.IdType;
      commentUpdatedByName?: string;
      commentUpdatedTime?: string;
      sourceCommentChanged?: '0' | '1';
      hasColCommentChanged?: boolean;
      businessDomain?: string;
      recordSensitivityLevel?: string;
      columnCount: number;
      rowCount: number;
      storageBytes: number;
      versionLabel: string;
      status: string;
      latestRowDelta?: number;
      latestRowDeltaRate?: number;
      latestStorageDelta?: number;
      latestAnomalyFlag?: VolumeAnomalyFlag;
      lastSyncTime?: string;
    }

    type MetaTablePageQueryParams = CommonType.RecordNullable<{
      dsId: CommonType.IdType;
      dbId: CommonType.IdType;
      schemaId: CommonType.IdType;
      orgCategoryId: CommonType.IdType;
      orgLayerCode: string;
      keyword: string;
      objectType: string;
      onlyCommentChanged: '1';
      sortBy: 'tableName' | 'rowCount' | 'storageBytes' | 'columnCount' | 'lastSyncTime';
      sortOrder: 'asc' | 'desc';
    }> &
      Api.Common.CommonSearchParams;

    type MetaTableList = Common.PaginatingQueryRecord<MetaTableListItem>;

    interface MetaColumn {
      columnId: CommonType.IdType;
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      columnName: string;
      ordinalPosition: number;
      dataType: string;
      rawDataType: string;
      dataLength?: number | null;
      dataPrecision?: number | null;
      dataScale?: number | null;
      isNullable: '0' | '1';
      isPk: '0' | '1';
      defaultValue?: string;
      sourceComment?: string;
      sourceCommentChanged?: '0' | '1';
      status: string;
      displayName?: string;
      businessComment?: string;
      businessMeaning?: string;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      stdDeCode?: string;
      stdDqCode?: string;
      sjxbh?: string;
      isEffective?: '0' | '1';
      recognizedEntityType?: string;
      commentUpdatedBy?: CommonType.IdType;
      commentUpdatedByName?: string;
      commentUpdatedTime?: string;
      displayComment?: string;
      commentOrigin: CommentOrigin;
      commentModified?: boolean;
    }

    interface MetaTagItem {
      tagId: CommonType.IdType;
      tagName: string;
      tagCode: string;
      tagGroup: string;
      color: string;
      tagSource: 'MANUAL' | 'AUTO' | 'SYSTEM';
    }

    interface MetaTableDetail {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      dbId: CommonType.IdType;
      dbName: string;
      schemaId: CommonType.IdType;
      schemaName: string;
      tableName: string;
      objectType: string;
      fqn: string;
      sourceComment?: string;
      sourceCommentChanged?: '0' | '1';
      rowCount: number;
      storageBytes: number;
      columnCount: number;
      partitionKeys?: string;
      versionMajor: number;
      versionMinor: number;
      versionLabel: string;
      status: string;
      displayName?: string;
      businessComment?: string;
      businessMeaning?: string;
      businessDomain?: string;
      ownerUserId?: CommonType.IdType | null;
      deptId?: CommonType.IdType | null;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
      catalogResourceCode?: string;
      orgLayerCode?: string;
      orgLayerManual?: string;
      explicitOrgCatId?: CommonType.IdType | null;
      effectiveOrgCatId?: CommonType.IdType | null;
      orgCategoryName?: string;
      orgRootCode?: string;
      orgColorToken?: string;
      orgCatSource?: string;
      orgCatSourceLabel?: string;
      schemaOrgLayerCode?: string;
      schemaOrgCategoryName?: string;
      dsOrgScopeMode?: OrgScopeMode;
      dsOrgCategoryName?: string;
      categoryId?: CommonType.IdType | null;
      securityLevelId?: CommonType.IdType | null;
      nationalTier?: string;
      gradingStatus?: string;
      gradingSource?: string;
      gradingBasis?: string;
      shareType?: string;
      shareCondition?: string;
      retentionPeriod?: string;
      updateCycleCode?: string;
      usageRestriction?: string;
      commentUpdatedBy?: CommonType.IdType;
      commentUpdatedByName?: string;
      commentUpdatedTime?: string;
      lastSyncTime?: string;
      displayComment?: string;
      commentOrigin: CommentOrigin;
      commentModified?: boolean;
      latestDataDate?: string;
      latestRowDelta?: number;
      latestRowDeltaRate?: number;
      latestStorageDelta?: number;
      latestAnomalyFlag?: VolumeAnomalyFlag;
      columns: MetaColumn[];
      tags: MetaTagItem[];
    }

    interface TableGovernanceOperateParams {
      displayName?: string;
      businessComment?: string;
      businessMeaning?: string;
      businessDomain?: string;
      ownerUserId?: CommonType.IdType | null;
      deptId?: CommonType.IdType | null;
      recordSensitivityLevel?: string;
      acquireModeCode?: string;
      catalogResourceCode?: string;
      orgLayerCode?: string;
      orgLayerManual?: string;
      explicitOrgCatId?: CommonType.IdType | null;
      resetOrgCategoryToInherit?: boolean;
      categoryId?: CommonType.IdType | null;
      securityLevelId?: CommonType.IdType | null;
      nationalTier?: string;
      gradingStatus?: string;
      gradingSource?: string;
      gradingBasis?: string;
    }

    interface ColumnGovernanceOperateParams {
      displayName?: string;
      businessComment?: string;
      businessMeaning?: string;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      stdDeCode?: string;
      stdDqCode?: string;
      sjxbh?: string;
    }

    interface ColumnCommentImportResult {
      totalRows: number;
      updatedTableCount: number;
      updatedColumnCount: number;
      affectedTableCount: number;
      skippedBlankCount: number;
      skippedUnchangedCount: number;
      unmatchedCount: number;
      unmatchedItems: string[];
      warnings: string[];
    }

    type DdlCommentMode = 'SOURCE' | 'GOVERNED';

    interface TableDdlResult {
      tableId: CommonType.IdType;
      tableName: string;
      objectType: string;
      dialect: string;
      dialectLabel: string;
      commentMode: DdlCommentMode;
      source: 'LIVE_DB' | 'METADATA_FALLBACK';
      fallbackReason?: string;
      ddl: string;
      indexCount: number;
      constraintCount: number;
      hasGovernedComments: boolean;
      durationMs: number;
    }

    interface MetaTableVersion {
      versionId: CommonType.IdType;
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      execId?: CommonType.IdType;
      versionMajor: number;
      versionMinor: number;
      versionLabel: string;
      isMajor: '0' | '1';
      changeSummary?: Record<string, any>;
      columnCount: number;
      createTime: string;
    }

    interface ColumnSnapshotItem {
      columnName: string;
      ordinalPosition?: number;
      dataType: string;
      rawDataType: string;
      dataLength?: number | null;
      dataPrecision?: number | null;
      dataScale?: number | null;
      isNullable: string;
      isPk: string;
      defaultValue?: string;
      sourceComment?: string;
    }

    interface DiffColumnItem {
      columnName: string;
      diffType: 'ADDED' | 'DELETED' | 'MODIFIED' | 'UNCHANGED';
      breaking: boolean;
      changedFields: string[];
      before?: ColumnSnapshotItem | null;
      after?: ColumnSnapshotItem | null;
    }

    interface MetaVersionDiff {
      tableId: CommonType.IdType;
      tableName: string;
      fromVersionId: CommonType.IdType;
      fromVersionLabel: string;
      toVersionId: CommonType.IdType;
      toVersionLabel: string;
      addedCount: number;
      deletedCount: number;
      modifiedCount: number;
      unchangedCount: number;
      breakingCount: number;
      items: DiffColumnItem[];
    }

    interface MetaSchemaChange {
      changeId: CommonType.IdType;
      execId?: CommonType.IdType;
      dsId: CommonType.IdType;
      tableId?: CommonType.IdType;
      columnId?: CommonType.IdType;
      tableName?: string;
      entityType: string;
      entityName: string;
      changeType: string;
      isBreaking: '0' | '1';
      versionLabel?: string;
      changeBefore?: Record<string, any> | null;
      changeAfter?: Record<string, any> | null;
      changeTime: string;
    }

    type SchemaChangeSearchParams = CommonType.RecordNullable<{
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      versionLabel: string;
      isBreaking: '0' | '1';
      changeType: string;
      keyword: string;
    }> &
      Api.Common.CommonSearchParams;

    type SchemaChangeList = Common.PaginatingQueryRecord<MetaSchemaChange>;

    interface VolumeDailyPoint {
      dataDate: string;
      activeTableCount: number;
      totalRows: number;
      totalRowDelta: number;
      totalRowDeltaRate: number;
      totalStorageBytes: number;
      totalStorageDelta: number;
      updatedTableCount: number;
      activeRate: number;
      anomalyTableCount: number;
    }

    interface TableVolumeRankItem {
      tableId: CommonType.IdType;
      dbId: CommonType.IdType;
      schemaId: CommonType.IdType;
      tableName: string;
      displayName?: string;
      fqn: string;
      dataDate: string;
      rowCount: number;
      rowDelta: number;
      rowDeltaRate: number;
      storageBytes: number;
      storageDelta: number;
      anomalyFlag: VolumeAnomalyFlag;
    }

    interface DatasourceVolumeTrend {
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      dbId?: CommonType.IdType | null;
      dbName?: string;
      days: number;
      latestDate: string;
      activeTableCount: number;
      totalRows: number;
      totalRowDelta: number;
      totalRowDeltaRate: number;
      totalStorageBytes: number;
      totalStorageDelta: number;
      updatedTableCount: number;
      activeRate: number;
      anomalyTableCount: number;
      dailySeries: VolumeDailyPoint[];
      topDeltaTables: TableVolumeRankItem[];
      anomalyTables: TableVolumeRankItem[];
    }

    interface TableDailyVolumePoint {
      dataDate: string;
      rowCount: number;
      rowDelta: number;
      rowDeltaRate: number;
      storageBytes: number;
      storageDelta: number;
      countSource?: string;
      anomalyFlag: VolumeAnomalyFlag;
    }

    interface TableVolumeTrend {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      tableName: string;
      displayName?: string;
      fqn: string;
      days: number;
      latestDate: string;
      latestRowCount: number;
      latestRowDelta: number;
      latestRowDeltaRate: number;
      latestStorageBytes: number;
      latestStorageDelta: number;
      latestAnomalyFlag: VolumeAnomalyFlag;
      dailySeries: TableDailyVolumePoint[];
    }

    interface SyncTriggerParams {
      dsId: CommonType.IdType;
      syncMode?: SyncMode;
      collectStats?: boolean;
      async?: boolean;
      dbName?: string;
      schemaName?: string;
      tableName?: string;
    }

    interface SyncTask {
      taskId?: CommonType.IdType | null;
      dsId: CommonType.IdType;
      dsName?: string;
      taskName: string;
      syncMode: SyncMode;
      cronExpr: string;
      collectStats: '0' | '1';
      enabled: '0' | '1';
      lastRunTime?: string;
      lastRunStatus?: string;
      nextRunTime?: string;
      remark?: string;
      schedulerMode: 'LOCAL' | 'SNAILJOB';
    }

    interface SyncTaskOperateParams {
      dsId: CommonType.IdType;
      taskName?: string;
      syncMode: SyncMode;
      cronExpr: string;
      collectStats: '0' | '1';
      enabled: '0' | '1';
      remark?: string;
    }

    interface SyncExecution {
      execId: CommonType.IdType;
      taskId?: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      triggerType: 'MANUAL' | 'SCHEDULE' | 'SNAILJOB';
      syncMode: SyncMode;
      status: SyncStatus;
      isFirstSync?: '0' | '1';
      totalTables: number;
      addedTables: number;
      updatedTables: number;
      offlineTables: number;
      reactivatedTables: number;
      skippedTables: number;
      breakingChanges: number;
      failedTables: number;
      failedStage?: string;
      failedSchema?: string;
      failedTable?: string;
      errorMessage?: string;
      startTime?: string;
      endTime?: string;
      durationMs?: number;
      createTime?: string;
    }

    type SyncExecutionSearchParams = CommonType.RecordNullable<{
      dsId: CommonType.IdType;
      status: SyncStatus;
      triggerType: string;
    }> &
      Api.Common.CommonSearchParams;

    type SyncExecutionList = Common.PaginatingQueryRecord<SyncExecution>;

    // ==================== 批次 3：GADSJ 210 数据探查画像、8 类命名实体与脱敏样例预览 ====================

    type ProfileMode = 'FULL' | 'BASIC' | 'DEEP';
    type SamplePolicy = 'FULL' | 'PARTITION' | 'AUTO_DYNAMIC' | 'STATIC_ROWS';
    type FilterOperator =
      | 'EQ'
      | 'NE'
      | 'GT'
      | 'GTE'
      | 'LT'
      | 'LTE'
      | 'BETWEEN'
      | 'IN'
      | 'LIKE'
      | 'IS_NULL'
      | 'IS_NOT_NULL';

    interface PartitionFilterParams {
      columnName?: string | null;
      operator?: FilterOperator | null;
      value?: string | null;
      valueEnd?: string | null;
      values?: string[] | null;
    }

    interface ProfileTriggerParams {
      tableId: CommonType.IdType;
      profileMode?: ProfileMode;
      samplePolicy?: SamplePolicy;
      sampleRowsLimit?: number;
      enableNer?: boolean;
      async?: boolean;
      includeColumnIds?: CommonType.IdType[] | null;
      partitionFilter?: PartitionFilterParams | null;
    }

    interface ProfileTask {
      taskId?: CommonType.IdType | null;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName?: string;
      taskName: string;
      cronExpr?: string;
      enabled: '0' | '1';
      partitionFilter?: PartitionFilterParams | null;
      includeColumnIds?: CommonType.IdType[] | null;
      lastRunTime?: string;
      lastRunStatus?: string;
      nextRunTime?: string;
      schedulerMode?: 'LOCAL' | 'SNAILJOB';
      remark?: string;
    }

    interface ProfileTaskOperateParams {
      tableId: CommonType.IdType;
      taskName?: string;
      cronExpr?: string;
      enabled: '0' | '1';
      partitionFilter?: PartitionFilterParams | null;
      includeColumnIds?: CommonType.IdType[] | null;
      remark?: string;
    }

    interface ProfileTopNItem {
      value: string;
      count: number;
      ratio: number;
    }

    interface ProfileHistogramBucket {
      label: string;
      lower: number;
      upper: number;
      count: number;
      ratio: number;
    }

    interface ColumnProfile {
      colProfileId?: CommonType.IdType;
      tableId: CommonType.IdType;
      columnId: CommonType.IdType;
      columnName: string;
      ordinalPosition: number;
      dataType: string;
      rawDataType: string;
      isNullable?: '0' | '1';
      isPk: '0' | '1';
      displayName?: string;
      displayComment?: string;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      recognizedEntityType?: string;
      dataDate?: string;
      scannedRows?: number;
      validCount?: number;
      nullCount?: number;
      nullRate?: number;
      nullRateDelta?: number;
      blankCount?: number;
      blankRate?: number;
      validRate?: number;
      distinctCount?: number;
      distinctRate?: number;
      uniqueCount?: number;
      duplicateCount?: number;
      minVal?: string;
      maxVal?: string;
      avgVal?: number | null;
      sumVal?: number | null;
      stddevVal?: number | null;
      varianceVal?: number | null;
      zeroCount?: number;
      negativeCount?: number;
      minLen?: number | null;
      maxLen?: number | null;
      avgLen?: number | null;
      topNValues?: ProfileTopNItem[] | null;
      histogram?: ProfileHistogramBucket[] | null;
      quantiles?: Record<string, number> | null;
      namedEntities?: Record<string, any> | null;
      qualityMetrics?: Record<string, any> | null;
      suggestedFieldCategoryCode?: string;
      suggestedSensitivityCategoryCode?: string;
      hasPendingNerSuggestion: boolean;
      profileTime?: string;
    }

    interface TableProfileOverview {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      tableName: string;
      displayName?: string;
      fqn: string;
      hasProfile: boolean;
      emptyTable?: boolean;
      partitionFiltered?: boolean;
      scopeSummary?: string;
      latestDataDate?: string;
      profileTime?: string;
      totalRows: number;
      sampleRows: number;
      sampleRate: number;
      columnCount: number;
      qualityScore: number;
      completenessScore: number;
      uniquenessScore: number;
      validityScore: number;
      qualitySummary?: Record<string, any>;
      nerDetectedCount: number;
      pendingSuggestionCount: number;
      columns: ColumnProfile[];
    }

    interface ColumnHistoryPoint {
      dataDate: string;
      scannedRows: number;
      validCount: number;
      nullCount: number;
      nullRate: number;
      blankRate: number;
      distinctRate: number;
      distinctCount: number;
    }

    interface ApplyNerSuggestionParams {
      columnIds?: CommonType.IdType[];
      overwriteExisting?: boolean;
    }

    interface ProfileExecution {
      execId: CommonType.IdType;
      taskId?: CommonType.IdType;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName?: string;
      triggerType: string;
      profileMode: ProfileMode;
      samplePolicy: SamplePolicy;
      status: 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';
      totalColumns: number;
      completedColumns?: number;
      stageMessage?: string;
      scopeSummary?: string;
      scannedRows: number;
      sampleRate: number;
      qualityScore: number;
      nerDetectedColumns: number;
      errorMessage?: string;
      startTime?: string;
      endTime?: string;
      durationMs?: number;
      createTime?: string;
    }

    type ProfileExecutionList = Common.PaginatingQueryRecord<ProfileExecution>;

    interface SamplePreviewParams {
      limit?: number;
    }

    interface SampleColumnMeta {
      columnId: CommonType.IdType;
      columnName: string;
      displayName?: string;
      displayComment?: string;
      businessMeaning?: string;
      dataType: string;
      rawDataType?: string;
      isNullable?: '0' | '1';
      isPk?: '0' | '1';
      masked: boolean;
      maskStrategy: string;
      maskReason?: string;
    }

    interface SamplePreviewResult {
      tableId: CommonType.IdType;
      tableName: string;
      limit: number;
      returnedRows: number;
      maskedColumnCount: number;
      durationMs: number;
      columns: SampleColumnMeta[];
      rows: Array<Record<string, any>>;
    }

    // ==================== 批次 4：独立 210 公安实体识别与 231 分级可配置规则中心 ====================

    type EntityCategory =
      | 'PERSON_IDENTITY'
      | 'CONTACT'
      | 'FINANCE'
      | 'VEHICLE'
      | 'NETWORK_DEVICE'
      | 'POLICE_BUSINESS'
      | 'CUSTOM';

    type ClassificationMatchMode = 'CONTENT_ONLY' | 'META_ONLY' | 'CONTENT_OR_META' | 'CONTENT_AND_META';
    type ClassificationContentMatchType = 'BUILTIN_VALIDATOR' | 'REGEX_EXACT' | 'REGEX_CONTAINS' | 'DICT_SET' | 'NONE';
    type ClassificationMatchLevel = 'DETECTED' | 'MIXED_RISK' | 'META_SUGGESTED' | 'NOT_MATCHED';
    type ClassificationReviewStatus = 'PENDING' | 'ACCEPTED' | 'IGNORED';
    type ClassificationScanMode = 'SAMPLE' | 'META_ONLY';
    type ClassificationScopeType = 'TABLE' | 'SCHEMA' | 'DATABASE' | 'DATASOURCE';
    type ClassificationExecStatus = 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'PARTIAL_SUCCESS' | 'FAILED' | 'CANCELLED';

    interface EntityValidatorMeta {
      code: string;
      name: string;
      description: string;
    }

    interface ClassificationRule {
      ruleId: CommonType.IdType;
      ruleCode: string;
      ruleName: string;
      entityCategory: EntityCategory;
      isBuiltin: '0' | '1';
      matchMode: ClassificationMatchMode;
      contentMatchType: ClassificationContentMatchType;
      contentPattern?: string;
      validatorCode?: string;
      columnNamePattern?: string;
      columnCommentPattern?: string;
      targetDataTypes?: string;
      skipPk: '0' | '1';
      hitThreshold: number;
      mixedAlertThreshold: number;
      mixedMinHits: number;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      maskStrategy: string;
      priority: number;
      enabled: '0' | '1';
      remark?: string;
      createTime?: string;
      updateTime?: string;
    }

    interface ClassificationRuleQueryParams {
      keyword?: string;
      entityCategory?: string | null;
      matchMode?: string | null;
      enabled?: string | null;
      isBuiltin?: string | null;
    }

    interface ClassificationRuleOperateParams {
      ruleId?: CommonType.IdType | null;
      ruleCode: string;
      ruleName: string;
      entityCategory: string;
      matchMode: ClassificationMatchMode;
      contentMatchType: ClassificationContentMatchType;
      contentPattern?: string;
      validatorCode?: string;
      columnNamePattern?: string;
      columnCommentPattern?: string;
      targetDataTypes?: string;
      skipPk: '0' | '1';
      hitThreshold: number;
      mixedAlertThreshold: number;
      mixedMinHits: number;
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      maskStrategy: string;
      priority: number;
      enabled: '0' | '1';
      remark?: string;
    }

    interface ClassificationRuleTestParams {
      rule: ClassificationRuleOperateParams;
      columnName?: string;
      columnComment?: string;
      dataType?: string;
      isPk?: '0' | '1';
      sampleValues: string[];
    }

    interface ClassificationRuleTestLineResult {
      rawValue: string;
      matched: boolean;
      extractedToken?: string;
      maskedPreview?: string;
    }

    interface ClassificationRuleTestResult {
      matchLevel: ClassificationMatchLevel;
      matchSource: string;
      metaMatched: boolean;
      sampleSize: number;
      hitCount: number;
      hitRate: number;
      lineResults: ClassificationRuleTestLineResult[];
    }

    interface ClassificationScanParams {
      scopeType: ClassificationScopeType;
      dsId?: CommonType.IdType | null;
      dbId?: CommonType.IdType | null;
      schemaId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      scanMode: ClassificationScanMode;
      sampleRowsLimit?: number;
      async?: boolean;
      autoGradeTable?: boolean;
    }

    interface ClassificationExecution {
      execId: CommonType.IdType;
      scopeType: ClassificationScopeType;
      dsId: CommonType.IdType;
      dsName?: string;
      dbId?: CommonType.IdType | null;
      schemaId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      tableName?: string;
      scanMode: ClassificationScanMode;
      sampleRowsLimit: number;
      status: ClassificationExecStatus;
      totalTables: number;
      completedTables: number;
      totalColumns: number;
      scannedRows: number;
      detectedColumns: number;
      mixedRiskColumns: number;
      failedTables: number;
      errorMessage?: string;
      startTime?: string;
      endTime?: string;
      durationMs?: number;
      createTime?: string;
    }

    type ClassificationExecutionList = Common.PaginatingQueryRecord<ClassificationExecution>;

    interface ClassificationResult {
      resultId: CommonType.IdType;
      execId?: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      tableId: CommonType.IdType;
      tableName?: string;
      columnId: CommonType.IdType;
      columnName: string;
      columnDisplayName?: string;
      columnDataType?: string;
      currentFieldCategoryCode?: string;
      currentSensitivityCategoryCode?: string;
      ruleId: CommonType.IdType;
      ruleCode: string;
      ruleName: string;
      entityCategory?: string;
      matchLevel: ClassificationMatchLevel;
      matchSource: string;
      sampleSize: number;
      hitCount: number;
      hitRate: number;
      maskedSamples?: string[] | null;
      breakdown?: Record<string, any> | null;
      hitDetails?: Array<{
        ruleId?: CommonType.IdType;
        ruleCode?: string;
        ruleName?: string;
        matchLevel?: string;
        matchSource?: string;
        hitCount?: number;
        hitRate?: number;
        suggestedFieldCategoryCode?: string;
        suggestedSensitivityCategoryCode?: string;
        suggestedMaskStrategy?: string;
      }> | null;
      sourceType?: string;
      suggestedFieldCategoryCode?: string;
      suggestedSensitivityCategoryCode?: string;
      suggestedMaskStrategy?: string;
      reviewStatus: ClassificationReviewStatus;
      reviewedBy?: CommonType.IdType | null;
      reviewedTime?: string;
      reviewRemark?: string;
      scanTime?: string;
    }

    type ClassificationResultQueryParams = CommonType.RecordNullable<{
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      ruleCode: string;
      matchLevel: ClassificationMatchLevel;
      reviewStatus: ClassificationReviewStatus;
      keyword: string;
    }> &
      Api.Common.CommonSearchParams;

    type ClassificationResultList = Common.PaginatingQueryRecord<ClassificationResult>;

    interface ClassificationReviewParams {
      resultIds: CommonType.IdType[];
      action: 'ACCEPT' | 'IGNORE' | 'RESET';
      overwriteExisting?: boolean;
      reviewRemark?: string;
      addToException?: boolean;
    }

    type GlobalSearchScope = 'ALL' | 'TABLE' | 'COLUMN';

    type GlobalSearchSortBy =
      | 'RELEVANCE'
      | 'ROW_COUNT'
      | 'STORAGE_BYTES'
      | 'COLUMN_COUNT'
      | 'LAST_SYNC_TIME'
      | 'TABLE_NAME';

    interface GlobalSearchQueryParams {
      keyword?: string;
      searchScope?: GlobalSearchScope;
      orgCategoryIds?: CommonType.IdType[];
      dsTypes?: string[];
      dsIds?: CommonType.IdType[];
      objectTypes?: string[];
      securityLevelIds?: CommonType.IdType[];
      ungradedOnly?: boolean;
      dataCategoryIds?: CommonType.IdType[];
      uncategorizedOnly?: boolean;
      tagIds?: CommonType.IdType[];
      governanceFilters?: string[];
      sortBy?: GlobalSearchSortBy;
      sortOrder?: 'ASC' | 'DESC';
      pageNum?: number;
      pageSize?: number;
      includeFacets?: boolean;
    }

    interface GlobalSearchTagPill {
      tagId: CommonType.IdType;
      tagName: string;
      color?: string | null;
    }

    interface GlobalSearchMatchedColumn {
      columnId: CommonType.IdType;
      columnName: string;
      displayName?: string | null;
      comment?: string | null;
      dataType?: string | null;
      isPk?: string | null;
      exactMatch?: boolean;
    }

    interface GlobalSearchItem {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      dbId?: CommonType.IdType | null;
      dbName?: string | null;
      dbIsDefault?: string | null;
      schemaId?: CommonType.IdType | null;
      schemaName?: string | null;
      tableName: string;
      objectType: string;
      fqn?: string | null;
      displayName?: string | null;
      effectiveComment?: string | null;
      sourceComment?: string | null;
      businessComment?: string | null;
      businessMeaning?: string | null;
      rowCount?: number | null;
      storageBytes?: number | null;
      columnCount?: number | null;
      lastSyncTime?: string | null;
      orgCategoryId?: CommonType.IdType | null;
      orgCategoryName?: string | null;
      orgCategoryCode?: string | null;
      orgCategoryRootCode?: string | null;
      orgCategoryColorToken?: string | null;
      securityLevelId?: CommonType.IdType | null;
      securityLevelCode?: string | null;
      securityLevelName?: string | null;
      securityLevelColor?: string | null;
      gradingStatus?: string | null;
      nationalTier?: string | null;
      dataCategoryId?: CommonType.IdType | null;
      dataCategoryName?: string | null;
      cataloged?: boolean;
      catalogStatus?: string | null;
      profiled?: boolean;
      hasLineage?: boolean;
      tags?: GlobalSearchTagPill[];
      score?: number;
      matchAreas?: string[];
      matchedColumns?: GlobalSearchMatchedColumn[];
    }

    interface GlobalSearchFacetBucket {
      value: string;
      label: string;
      code?: string | null;
      color?: string | null;
      count: number;
      parentId?: string | null;
      levelDepth?: number | null;
      extra?: string | null;
    }

    interface GlobalSearchFacets {
      orgCategories: GlobalSearchFacetBucket[];
      dsTypes: GlobalSearchFacetBucket[];
      datasources: GlobalSearchFacetBucket[];
      securityLevels: GlobalSearchFacetBucket[];
      dataCategories: GlobalSearchFacetBucket[];
      objectTypes: GlobalSearchFacetBucket[];
      governanceStatuses: GlobalSearchFacetBucket[];
      tags: GlobalSearchFacetBucket[];
    }

    interface GlobalSearchResult {
      total: number;
      pageNum: number;
      pageSize: number;
      rows: GlobalSearchItem[];
      facets?: GlobalSearchFacets | null;
    }
  }
}
