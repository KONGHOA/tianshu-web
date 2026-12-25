declare namespace Api {
  namespace DataService {
    interface ServiceSpec {
      specId?: CommonType.IdType;
      specBsf?: string;
      specName: string;
      specDesc?: string;
      serviceTypeCode?: string;
      specLangCode?: string;
      provisionModeCode?: string;
      specDocContent?: string;
      returnCodesJson?: string;
      specStatus?: string;
      registerOrgCode?: string;
      registerOrgName?: string;
      remark?: string;
    }

    interface ApiService {
      serviceId?: CommonType.IdType;
      serviceBsf?: string;
      specId?: CommonType.IdType | null;
      serviceSpecBsf?: string;
      resourceId?: CommonType.IdType | null;
      resourceBsf?: string;
      serviceName: string;
      serviceDesc?: string;
      serviceGroup?: string;
      serviceTypeCode?: string;
      protocolMode?: string;
      buildMode?: string;
      httpMethod: string;
      apiPath: string;
      dsId?: CommonType.IdType | null;
      sourceTableId?: CommonType.IdType | null;
      sourceTableName?: string;
      sqlTemplate?: string;
      wizardConfigJson?: string;
      reqSchemaJson?: string;
      respSchemaJson?: string;
      sortWhitelistJson?: string;
      endpointsJson?: string;
      proxyTargetUrl?: string;
      txEnabled?: string;
      cacheTtlSec?: number;
      maxReturnRows?: number;
      defaultQps?: number;
      declaredSensitivityLevel?: string | null;
      mcpEnabled?: string;
      publishStatus?: string;
      publishedVersion?: number;
      registerOrgCode?: string;
      remark?: string;
      createTime?: string;
      updateTime?: string;
    }

    interface ApiVersion {
      versionId: CommonType.IdType;
      serviceId: CommonType.IdType;
      versionNo: number;
      snapshotJson: string;
      changeNote?: string;
      publishedBy?: CommonType.IdType;
      publishedByName?: string;
      publishedTime?: string;
    }

    interface AppCredential {
      credId?: CommonType.IdType;
      appId: CommonType.IdType | null;
      appCode?: string;
      appName?: string;
      appKey?: string;
      appSecretPlain?: string;
      signAlg?: string;
      authModes?: string;
      pkiCertSn?: string;
      pkiSubjectDn?: string;
      ipWhitelist?: string;
      tokenTtlSec?: number;
      maxQps?: number;
      dailyQuota?: number;
      maxSensitivityLevel?: string;
      allowedAcquireModes?: string;
      deployZone?: string;
      securityOwnerName?: string;
      securityOwnerPolice?: string;
      credStatus?: string;
      remark?: string;
      grantedServiceCount?: number;
      updateTime?: string;
    }

    interface AppFunction {
      funcId?: CommonType.IdType;
      appId: CommonType.IdType;
      appCode?: string;
      funcCode: string;
      funcName: string;
      funcDesc?: string;
      parentFuncCode?: string;
      usageSceneCodes?: string;
      privacyCategories?: string;
      resourceStatus?: string;
      remark?: string;
    }

    interface AppServiceGrant {
      grantId?: CommonType.IdType;
      appId: CommonType.IdType | null;
      serviceId: CommonType.IdType | null;
      applyId?: CommonType.IdType | null;
      grantedColumnsJson?: string;
      allowedQueryColumnsJson?: string;
      derivationExemptCodes?: string;
      maskRequirement?: string;
      customQps?: number | null;
      customDailyQuota?: number | null;
      validFrom?: string | null;
      validTo?: string | null;
      grantStatus?: string;
      remark?: string;
      appName?: string;
      appCode?: string;
      serviceName?: string;
      serviceBsf?: string;
      apiPath?: string;
      applyNo?: string;
      grantSource?: 'CATALOG_APPROVAL' | 'MANUAL' | string;
    }

    interface GrantCompensation {
      compId: CommonType.IdType;
      applyId?: CommonType.IdType | null;
      applyNo?: string;
      resourceId?: CommonType.IdType | null;
      resourceBsf?: string;
      consumerAppId?: CommonType.IdType | null;
      targetServiceId?: CommonType.IdType | null;
      compStatus: 'PENDING' | 'RESOLVED' | 'IGNORED' | string;
      failReason?: string;
      retryCount?: number;
      linkedGrantId?: CommonType.IdType | null;
      createTime?: string;
    }

    interface MaskAlgorithm {
      algId?: CommonType.IdType;
      algCode: string;
      algName: string;
      spiType: string;
      paramsJson?: string;
      sampleInput?: string;
      sampleOutput?: string;
      isBuiltin?: string;
      enabled?: string;
      remark?: string;
    }

    interface SecPolicyItem {
      itemId?: CommonType.IdType;
      policyId?: CommonType.IdType;
      effect: string;
      subjectsJson: string;
      actionsJson: string;
      conditionSpel?: string;
      maskAlgCode?: string;
      rowFilterTemplate?: string;
      sortOrder?: number;
      remark?: string;
    }

    interface SecPolicy {
      policyId?: CommonType.IdType;
      policyCode?: string;
      policyName: string;
      policyType: 'ACCESS' | 'DATA_MASK' | 'ROW_FILTER';
      priority: number;
      matchScope: 'TAG' | 'RESOURCE' | 'SERVICE' | 'GLOBAL';
      resourceMatcherJson: string;
      sceneCodes: string;
      denyAllElse?: string;
      validFrom?: string | null;
      validTo?: string | null;
      enabled?: string;
      remark?: string;
      items?: SecPolicyItem[];
      updateTime?: string;
    }

    interface TraceStep {
      stage: string;
      outcome: 'PASS' | 'WARN' | 'DENY' | 'MASK' | 'PRUNE';
      summary: string;
      policyId?: CommonType.IdType;
    }

    interface PolicyDecision {
      allowed: boolean;
      statusCode: string;
      reason: string;
      partialAuth: boolean;
      hitPolicyIds: CommonType.IdType[];
      prunedColumns: string[];
      columnMaskAlgorithms: Record<string, string>;
      rowFilterTemplates: string[];
      derivationFindings: string[];
      traceSteps: TraceStep[];
    }

    interface ExecutionResult {
      httpStatus: number;
      busPacketSeq: string;
      statusCode: string;
      message: string;
      partialAuth: boolean;
      totalMs: number;
      dbMs: number;
      returnedRows: number;
      filteredRows: number;
      columns: string[];
      rows: Record<string, any>[];
      prunedColumns: string[];
      maskedColumns: string[];
      compiledSqlPreview?: string;
      decision?: PolicyDecision;
      fivePointTrace?: Array<{ node: string; status: string; atMs: number }>;
    }

    interface PolicySimulateResult {
      decision: PolicyDecision;
      recordGrading?: {
        targetGaLevel?: string;
        levelCode?: string;
        levelName?: string;
        nationalTier?: string;
        matchedRuleNames?: string[];
        explanations?: string[];
      };
      rowHiddenBySensitivity: boolean;
      beforeRow: Record<string, any>;
      afterRow: Record<string, any>;
    }

    // ==================== Phase 2：运行监控、审计日志与交换包 ====================

    interface MonitorKpiSummary {
      totalCalls: number;
      prevTotalCalls: number;
      callsDeltaPct: number | null;
      successRate: number;
      prevSuccessRate: number;
      successRateDeltaPp: number | null;
      avgLatencyMs: number;
      p95LatencyMs: number;
      prevAvgLatencyMs: number;
      latencyDeltaPct: number | null;
      securityActionCount: number;
      prevSecurityActionCount: number;
      blockedCalls: number;
      maskedCalls: number;
      partialAuthCalls: number;
      publishedServiceCount: number;
      healthyServiceCount: number;
      degradedServiceCount: number;
    }

    interface HealthBucket {
      label: string;
      calls: number;
      fails: number;
      avgMs: number;
      status: 'OK' | 'DEGRADED' | 'DOWN' | 'IDLE';
    }

    interface ServiceHealthRow {
      serviceId?: CommonType.IdType;
      serviceName: string;
      serviceBsf?: string;
      apiPath?: string;
      protocolMode?: string;
      totalCalls: number;
      failCalls: number;
      uptimePct: number;
      avgMs: number;
      p95Ms: number;
      overallStatus: 'OK' | 'DEGRADED' | 'DOWN' | 'IDLE';
      buckets: HealthBucket[];
    }

    interface MonitorAnomalyItem {
      logId?: CommonType.IdType;
      busPacketSeq?: string;
      serviceName: string;
      appName: string;
      clientIp?: string;
      sourceRegionName?: string;
      httpStatus?: number;
      resultStatusCode?: string;
      totalMs: number;
      severity: 'CRITICAL' | 'WARNING';
      reason: string;
      invokeTime: string;
    }

    interface TrendBucket {
      label: string;
      currentCalls: number;
      prevCalls: number;
      failCalls: number;
      avgMs: number;
    }

    interface RankedBreakdownItem {
      id?: CommonType.IdType;
      name: string;
      code?: string;
      calls: number;
      failCalls: number;
      avgMs: number;
      sharePct: number;
    }

    interface MonitorOverview {
      range: '24h' | '7d' | '30d';
      windowStart: string;
      windowEnd: string;
      generatedAt: string;
      kpis: MonitorKpiSummary;
      serviceHealthRows: ServiceHealthRow[];
      recentAnomalies: MonitorAnomalyItem[];
      trendBuckets: TrendBucket[];
      topRegions: RankedBreakdownItem[];
      topApps: RankedBreakdownItem[];
    }

    interface GatewayAuditLog {
      logId: CommonType.IdType;
      busPacketSeq?: string;
      serviceId?: CommonType.IdType;
      serviceBsf?: string;
      serviceName?: string;
      apiPath?: string;
      httpMethod?: string;
      appId?: CommonType.IdType;
      appCode?: string;
      appName?: string;
      sreName?: string;
      sreIdcardMasked?: string;
      sreDeptCode?: string;
      srePkiCode?: string;
      clientIp?: string;
      sourceRegionCode?: string;
      sourceRegionName?: string;
      actionType?: string;
      protocolMode?: string;
      reqParamsMasked?: string;
      resultStatusCode?: string;
      httpStatus?: number;
      successFlag?: string;
      totalMs?: number;
      dbMs?: number;
      returnedRows?: number;
      filteredRows?: number;
      prunedColumns?: string;
      maskedColumns?: string;
      hitPolicyIds?: string;
      bus5pointTraceJson?: string;
      errorMsg?: string;
      invokeTime?: string;
    }

    interface AuditQueryParams {
      startTime?: string;
      endTime?: string;
      serviceId?: CommonType.IdType | null;
      appId?: CommonType.IdType | null;
      resultStatusCode?: string | null;
      successFlag?: string | null;
      protocolMode?: string | null;
      actionType?: string | null;
      clientIp?: string;
      region?: string;
      keyword?: string;
      pageNum?: number;
      pageSize?: number;
    }

    interface ExchangeJob {
      jobId: CommonType.IdType;
      jobNo: string;
      jobType: string;
      serviceId?: CommonType.IdType;
      appId?: CommonType.IdType;
      taskId?: string;
      querySnapshotJson?: string;
      callbackServiceBsf?: string;
      zipFilePath?: string;
      bcpFileCount?: number;
      totalRows?: number;
      jobStatus: string;
      errorMsg?: string;
      periodSeconds?: number;
      lastRunTime?: string;
      nextRunTime?: string;
      runCount?: number;
      watermarkDigest?: string;
      sftpTargetPath?: string;
      createTime?: string;
    }

    // ==================== Phase 3：总线互联、比对订阅、隐形水印与 AI MCP ====================

    interface BusSession {
      sessionId: CommonType.IdType;
      busPacketSeq: string;
      busSessionId: string;
      direction: 'SEND' | 'RECEIVE';
      serviceBsf?: string;
      senderNodeCode?: string;
      receiverNodeCode?: string;
      appId?: CommonType.IdType;
      appCode?: string;
      appName?: string;
      sreName?: string;
      sreDeptCode?: string;
      payloadDigestSm3?: string;
      payloadSummary?: string;
      statusCode?: string;
      sessionStatus: string;
      latencyMs?: number;
      fivePointTraceJson?: string;
      errorMsg?: string;
      createTime?: string;
    }

    interface CompareSubscription {
      subId?: CommonType.IdType;
      subNo?: string;
      subName: string;
      serviceId: CommonType.IdType | null;
      serviceBsf?: string;
      serviceName?: string;
      appId?: CommonType.IdType | null;
      appCode?: string;
      appName?: string;
      matchKeysJson?: string;
      callbackUrl?: string;
      callbackServiceBsf?: string;
      watermarkEnabled?: string;
      subStatus?: string;
      lastMatchTime?: string;
      totalMatchedCount?: number;
      remark?: string;
      createTime?: string;
    }

    interface McpToolDefinition {
      name: string;
      description: string;
      inputSchema: Record<string, any>;
      annotations?: Record<string, any>;
      _meta: {
        serviceId: CommonType.IdType;
        serviceBsf?: string;
        serviceName: string;
        apiPath: string;
        httpMethod: string;
        protocolMode?: string;
        mcpEnabled: string;
        maxReturnRows?: number;
      };
    }

    interface WatermarkVerification {
      found: boolean;
      digestValid: boolean;
      version?: string;
      matchGranularity?: 'CELL' | 'LINE' | 'BATCH' | string;
      contentValid?: boolean;
      signatureValid?: boolean;
      totalLines?: number;
      checkedLines?: number;
      passedLines?: number;
      failedLines?: number;
      failedLineSamples?: string[];
      rawPayload?: string;
      recipient?: string;
      jobNo?: string;
      issuedAt?: string;
      contentHash?: string;
      sm3Short?: string;
      warningMsg?: string;
    }

    interface SubjectGuardProfile {
      clearanceLevel: string;
      maxGaSensitivityLevel: string;
      allowedAcquireModes: string[];
      vendorRestricted: boolean;
      canBatchExport: boolean;
      superAdmin: boolean;
      deptCode?: string;
      validUntil?: string;
    }
  }
}
