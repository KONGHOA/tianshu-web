declare namespace Api {
  namespace GovernanceCatalog {
    type LifecycleStatus =
      | 'DRAFT'
      | 'SUBMITTED'
      | 'LOCAL_VERIFYING'
      | 'SUPERIOR_VERIFYING'
      | 'ENABLED'
      | 'DISABLED'
      | 'REVOKED'
      | 'REJECTED';

    type ActionType = 'REGISTER' | 'UPDATE' | 'DISABLE' | 'ENABLE' | 'REVOKE';
    type OrderStatus =
      | 'PENDING_REVIEW'
      | 'PENDING_LOCAL_VERIFY'
      | 'PENDING_SUPERIOR'
      | 'APPROVED'
      | 'REJECTED'
      | 'WITHDRAWN';
    type CertLevel = 'GOLDEN' | 'VERIFIED' | 'BASIC';
    type ShareType = 'UNCONDITIONAL' | 'CONDITIONAL' | 'NO_SHARE';

    interface VerifyIssue {
      severity: 'ERROR' | 'WARN';
      category: string;
      field: string;
      message: string;
    }

    interface VerifyReport {
      passed: boolean;
      score: number;
      errorCount: number;
      warnCount: number;
      issues: VerifyIssue[];
    }

    interface DiffItem {
      field: string;
      label: string;
      beforeVal: string;
      afterVal: string;
    }

    interface AuditLogItem {
      stage: string;
      action: string;
      operatorId?: CommonType.IdType | null;
      operatorName?: string;
      comment?: string;
      operateTime?: string;
    }

    interface CatalogResource {
      resourceId?: CommonType.IdType | null;
      resourceBsf?: string;
      catalogNo?: string;
      assetType?: string;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      logicalModelId?: CommonType.IdType | null;
      appId?: CommonType.IdType | null;
      appCode?: string;

      ownerOrgCode?: string;
      ownerOrgName?: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      sourceTypeCode?: string;
      acquireModeCode?: string;
      resourceLocation?: string;
      storageSubcenter?: string;
      ownerUserId?: CommonType.IdType | null;
      deptId?: CommonType.IdType | null;

      resourceName: string;
      resourceDesc?: string;
      datasetCode?: string;
      datasetName?: string;

      orgL1Code?: string;
      orgL2Code?: string;
      industryCode?: string;
      policeBizCode?: string;
      tag1?: string;
      tag2?: string;
      tag3?: string;
      tag4?: string;
      tag5?: string;

      updateCycleCode?: string;
      stockRecordScale?: string;
      stockStorageScale?: string;
      incRecordScale?: string;
      incStorageScale?: string;
      storagePeriod?: string;

      shareType?: ShareType | string;
      shareCondition?: string;
      usageRestriction?: string;
      securityLevelId?: CommonType.IdType | null;
      nationalTier?: string;
      recordSensitivityLevel?: string;

      resourceStatus?: '0' | '1';
      lifecycleStatus?: LifecycleStatus | string;
      currentVersion?: number;
      trustScore?: number;
      certLevel?: CertLevel | string;
      upstreamDriftFlag?: '0' | '1';
      upstreamDriftSummary?: string;

      viewCount?: number;
      favCount?: number;
      applyCount?: number;
      callCount?: number;
      registerTime?: string;
      lastPublishTime?: string;
      remark?: string;
      updateTime?: string;
    }

    interface CatalogResourceItem {
      itemId?: CommonType.IdType | null;
      resourceId?: CommonType.IdType | null;
      resourceBsf?: string;
      itemCode?: string;
      columnId?: CommonType.IdType | null;
      isTagItem?: '0' | '1';
      itemCnName: string;
      itemEnName?: string;
      deId?: CommonType.IdType | null;
      deInternalId?: string;
      itemIdentifier?: string;
      dataType?: string;
      isQueryCond?: '0' | '1';
      isSubscribeCond?: '0' | '1';
      matchModes?: string;
      isRequired?: '0' | '1';
      fieldCategoryCode?: string;
      sensitivityCategoryCode?: string;
      itemValidFlag?: '0' | '1';
      supersededByItemId?: CommonType.IdType | null;
      sortOrder?: number;
      registerTime?: string;
      remark?: string;
    }

    interface CatalogResourceListItem {
      resourceId: CommonType.IdType;
      resourceBsf: string;
      catalogNo?: string;
      assetType?: string;
      dsId?: CommonType.IdType | null;
      dsName?: string;
      tableId?: CommonType.IdType | null;
      tableName?: string;

      resourceName: string;
      resourceDesc?: string;
      ownerOrgCode?: string;
      ownerOrgName?: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      sourceTypeCode?: string;
      acquireModeCode?: string;
      resourceLocation?: string;
      orgL1Code?: string;
      orgL2Code?: string;
      updateCycleCode?: string;
      stockRecordScale?: string;
      stockStorageScale?: string;
      storagePeriod?: string;

      shareType?: ShareType | string;
      securityLevelId?: CommonType.IdType | null;
      levelCode?: string;
      levelName?: string;
      levelColor?: string;
      nationalTier?: string;
      recordSensitivityLevel?: string;

      resourceStatus?: '0' | '1';
      lifecycleStatus: LifecycleStatus | string;
      currentVersion?: number;
      trustScore: number;
      certLevel: CertLevel | string;
      upstreamDriftFlag?: '0' | '1';
      upstreamDriftSummary?: string;

      viewCount: number;
      favCount: number;
      applyCount: number;
      callCount: number;
      validItemCount: number;
      mappedItemCount: number;
      favorited?: boolean;

      inFlightOrderId?: CommonType.IdType | null;
      inFlightActionType?: ActionType | string | null;

      categoryNames?: string[];
      tags?: Api.Metadata.MetaTagItem[];
      /** 当前登录主体对该目录的访问状态提示 */
      accessHint?: string;
      /** 访问状态中文说明 */
      accessHintReason?: string;
      registerTime?: string;
      updateTime?: string;
    }

    interface CatalogVersionItem {
      versionId: CommonType.IdType;
      resourceId: CommonType.IdType;
      resourceBsf: string;
      versionNo: number;
      actionType: ActionType | string;
      orderId?: CommonType.IdType | null;
      publishByName?: string;
      publishTime?: string;
      remark?: string;
    }

    interface CatalogServiceBinding {
      relId: CommonType.IdType;
      resourceId: CommonType.IdType;
      resourceBsf: string;
      serviceBsf: string;
      serviceSpecBsf?: string;
      serviceName: string;
      serviceTypeCode?: string;
      serviceStatus?: '0' | '1';
      endpointUrl?: string;
      registerOrgCode?: string;
    }

    interface CatalogChangeOrder {
      orderId: CommonType.IdType;
      orderNo: string;
      resourceId: CommonType.IdType;
      resourceBsf: string;
      resourceName: string;
      actionType: ActionType | string;
      orderStatus: OrderStatus | string;
      stage?: string;
      baseVersion: number;
      proposedVersion: number;
      changeReason?: string;
      snapshotBefore?: Record<string, any>;
      snapshotAfter?: Record<string, any>;
      diffOps?: DiffItem[];
      verifyReport?: VerifyReport | null;
      auditLogs?: AuditLogItem[];
      approvalMode?: string;
      submitterId?: CommonType.IdType | null;
      submitterName?: string;
      submitOrgName?: string;
      submittedTime?: string;
      finishedTime?: string;
    }

    interface CatalogResourceDetail {
      resource: CatalogResource;
      dsName?: string;
      dbName?: string;
      schemaName?: string;
      tableName?: string;
      appName?: string;

      levelCode?: string;
      levelName?: string;
      levelColor?: string;
      gradingStatus?: string;

      categoryIds: CommonType.IdType[];
      categoryNames: string[];
      tags: Api.Metadata.MetaTagItem[];

      items: CatalogResourceItem[];
      invalidItems: CatalogResourceItem[];
      verifyReport: VerifyReport;
      trustDimensions: Record<string, number>;

      versions: CatalogVersionItem[];
      serviceBindings: CatalogServiceBinding[];
      inFlightOrder?: CatalogChangeOrder | null;

      favorited?: boolean;
      myRating?: number | null;
      avgRating?: number | null;
    }

    interface CatalogResourceSaveParams extends CatalogResource {
      categoryIds?: CommonType.IdType[];
      tagIds?: CommonType.IdType[];
      items?: CatalogResourceItem[];
    }

    interface WorkbenchSummary {
      totalActiveTables: number;
      catalogedTables: number;
      uncatalogedTables: number;
      coverageRate: number;
      totalResources: number;
      enabledCount: number;
      draftOrRejectedCount: number;
      disabledCount: number;
      pendingOrderCount: number;
      driftCount: number;
    }

    interface UncatalogedTableItem {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      dsName?: string;
      dbName?: string;
      schemaName?: string;
      tableName: string;
      tableComment?: string;
      orgLayerCode?: string;
      rowCount?: number;
      columnCount?: number;
      levelCode?: string;
      levelName?: string;
      levelColor?: string;
      gradingStatus?: string;
      mappedColumnCount: number;
      updateTime?: string;
    }

    interface FacetBucket {
      value: string;
      label: string;
      count: number;
    }

    interface MarketplaceQueryParams {
      keyword?: string;
      categoryId?: CommonType.IdType | null;
      orgL1Code?: string | null;
      sourceTypeCode?: string | null;
      securityLevelId?: CommonType.IdType | null;
      nationalTier?: string | null;
      shareType?: string | null;
      acquireModeCode?: string | null;
      updateCycleCode?: string | null;
      certLevel?: string | null;
      onlyFavorite?: boolean;
      sortBy?: 'trust' | 'hot' | 'latest' | 'views';
    }

    interface SubjectSecurityProfile {
      effectiveNow: boolean;
      superAdmin: boolean;
      vendorRestricted: boolean;
      clearanceLevel: string;
      allowedAcquireModes: string[];
      validUntil?: string | null;
    }

    interface MarketplaceSearchResult {
      rows: CatalogResourceListItem[];
      total: number;
      facets: Record<string, FacetBucket[]>;
      subjectProfile?: SubjectSecurityProfile | null;
    }

    interface CatalogOrderSubmitParams {
      resourceId: CommonType.IdType;
      actionType: ActionType;
      changeReason?: string;
      draft?: CatalogResourceSaveParams;
    }

    interface CatalogTableSummary {
      cataloged: boolean;
      resourceId?: CommonType.IdType;
      resourceBsf?: string;
      catalogNo?: string;
      resourceName?: string;
      lifecycleStatus?: LifecycleStatus | string;
      resourceStatus?: '0' | '1';
      trustScore?: number;
      certLevel?: CertLevel | string;
    }

    interface SamplePreviewResult {
      allowed: boolean;
      masked?: boolean;
      levelCode?: string;
      reason?: string;
      sample?: Api.Metadata.SamplePreviewResult;
    }

    type ApplyStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
    type AccessChannel = 'API' | 'DB_QUERY' | 'MASK_EXPORT';

    interface CatalogApply {
      applyId: CommonType.IdType;
      applyNo: string;
      resourceId: CommonType.IdType;
      resourceBsf: string;
      resourceName: string;
      applicantUserId: CommonType.IdType;
      applicantName?: string;
      applicantDeptId?: CommonType.IdType | null;
      applicantDeptName?: string;
      applyScene: string;
      accessChannel: AccessChannel | string;
      consumerAppId?: CommonType.IdType | null;
      consumerAppCode?: string;
      targetServiceId?: CommonType.IdType | null;
      linkedGrantId?: CommonType.IdType | null;
      expireDate?: string | null;
      maskRequirement?: string;
      applyStatus: ApplyStatus | string;
      reviewerId?: CommonType.IdType | null;
      reviewerName?: string;
      reviewComment?: string;
      reviewTime?: string;
      createTime?: string;
      updateTime?: string;
    }

    interface CatalogApplyCreateParams {
      resourceId: CommonType.IdType;
      applyScene: string;
      accessChannel: AccessChannel | string;
      consumerAppId?: CommonType.IdType | null;
      consumerAppCode?: string;
      targetServiceId?: CommonType.IdType | null;
      expireDate?: string | null;
      maskRequirement?: string;
    }

    interface CatalogApplyReviewParams {
      comment?: string;
      maskRequirement?: string;
    }

    interface CatalogRefreshHealthResult {
      checkedCount: number;
      updatedCount: number;
      driftCount: number;
    }

    interface MonitorTrendPoint {
      date: string;
      registerCount: number;
      updateCount: number;
      disableCount: number;
    }

    interface MonitorNameValue {
      code: string;
      label: string;
      count: number;
    }

    interface MonitorOrgContribution {
      orgCode?: string;
      orgName: string;
      totalCount: number;
      enabledCount: number;
      sharePct: number;
    }

    interface MonitorHotResource {
      resourceId: CommonType.IdType;
      resourceBsf: string;
      resourceName: string;
      ownerOrgName?: string;
      viewCount: number;
      favCount: number;
      applyCount: number;
      callCount: number;
      trustScore: number;
      certLevel: CertLevel | string;
      hotScore: number;
    }

    interface MonitorTopDataElement {
      deInternalId: string;
      sampleCnName: string;
      usageCount: number;
      resourceCount: number;
      sharePct: number;
    }

    interface MonitorHealthDimension {
      key: string;
      label: string;
      rate: number;
      targetRate: number;
      currentCount: number;
      totalCount: number;
    }

    interface MonitorDriftAlert {
      resourceId: CommonType.IdType;
      resourceBsf: string;
      resourceName: string;
      tableName?: string;
      lifecycleStatus?: string;
      upstreamDriftSummary?: string;
      updateTime?: string;
    }

    interface MonitorPendingApply {
      applyId: CommonType.IdType;
      applyNo: string;
      resourceId: CommonType.IdType;
      resourceName: string;
      applicantName?: string;
      applicantDeptName?: string;
      accessChannel?: string;
      createTime?: string;
    }

    interface CatalogMonitorOverview {
      generatedAt: string;
      totalResources: number;
      enabledCount: number;
      disabledCount: number;
      revokedCount: number;
      draftOrPendingCount: number;
      totalActiveTables: number;
      catalogedTables: number;
      coverageRate: number;
      avgTrustScore: number;
      goldenCount: number;
      verifiedCount: number;
      basicCount: number;
      mappedDeUniqueCount: number;
      totalValidItems: number;
      mappedItemsCount: number;
      deMappingRate: number;
      totalApplies: number;
      pendingApplies: number;
      approvedApplies: number;
      pendingOrderCount: number;
      driftCount: number;
      publishTrend: MonitorTrendPoint[];
      orgLayerDistribution: MonitorNameValue[];
      orgContributionTop10: MonitorOrgContribution[];
      hotResourcesTop10: MonitorHotResource[];
      topDataElementsTop10: MonitorTopDataElement[];
      healthDimensions: MonitorHealthDimension[];
      driftItems: MonitorDriftAlert[];
      pendingApplyList: MonitorPendingApply[];
    }

    type SyncStatus = 'PENDING' | 'SUCCESS' | 'RETRYING' | 'FAILED';
    type SyncDirection = 'CONVERGE_UP' | 'DISTRIBUTE_DOWN' | 'SUBSCRIBE_PULL';

    interface CatalogSyncLog {
      syncId: CommonType.IdType;
      resourceId?: CommonType.IdType | null;
      resourceBsf: string;
      versionNo: number;
      syncDirection: SyncDirection | string;
      syncMode: string;
      actionType: string;
      targetNodeCode?: string;
      syncStatus: SyncStatus | string;
      retryCount: number;
      maxRetry: number;
      nextRetryTime?: string | null;
      idempotentKey: string;
      errorMsg?: string;
      createTime?: string;
      updateTime?: string;
    }

    interface CatalogSyncSummary {
      totalCount: number;
      pendingCount: number;
      retryingCount: number;
      successCount: number;
      failedCount: number;
      localNodeCode: string;
      superiorNodeCode: string;
      remoteConfigured: boolean;
    }

    interface CatalogSyncImportResult {
      totalCount: number;
      importedCount: number;
      updatedCount: number;
      skippedCount: number;
      errors: string[];
    }

    interface CatalogServiceBindItem {
      relId: CommonType.IdType;
      resourceId: CommonType.IdType;
      resourceBsf: string;
      resourceName?: string;
      serviceBsf: string;
      serviceSpecBsf?: string;
      serviceName: string;
      serviceTypeCode?: string;
      serviceStatus: '0' | '1';
      endpointUrl?: string;
      registerOrgCode?: string;
      remark?: string;
      updateTime?: string;
    }

    interface CatalogServiceBindParams {
      relId?: CommonType.IdType | null;
      resourceId: CommonType.IdType | null;
      serviceBsf: string;
      serviceSpecBsf?: string;
      serviceName: string;
      serviceTypeCode?: string;
      serviceStatus?: '0' | '1';
      endpointUrl?: string;
      registerOrgCode?: string;
      remark?: string;
    }

    interface CatalogExcelImportRowResult {
      rowNum: number;
      resourceName: string;
      resourceBsf: string;
      verifyScore: number;
      status: 'CREATED' | 'FAILED';
      message: string;
    }

    interface CatalogExcelImportResult {
      totalRows: number;
      createdCount: number;
      failedCount: number;
      itemsImported: number;
      rowResults: CatalogExcelImportRowResult[];
    }
  }
}
