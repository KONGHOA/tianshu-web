declare namespace Api {
  namespace GovernanceOverview {
    interface DimensionCfg {
      cfgId?: CommonType.IdType;
      dimensionCode: string;
      dimensionName: string;
      weightPct: number;
      targetScore: number;
      warnThreshold: number;
      redlinePenaltyPerHit: number;
      maxRedlinePenalty: number;
      formulaDesc?: string;
      sortOrder?: number;
      enabled: string;
    }

    interface HealthSnapshot {
      snapshotId: CommonType.IdType;
      statDate: string;
      scopeType: 'GLOBAL' | 'ORG' | 'DATASOURCE' | 'TABLE';
      scopeKey: string;
      scopeName: string;
      totalScore: number;
      dcmmLevel: 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
      qualityScore: number;
      standardScore: number;
      securityScore: number;
      lifecycleScore: number;
      opsScore: number;
      redlineDeduction: number;
      assetCount: number;
      openIncidentCount: number;
      detailJson?: string;
      calcTime?: string;
    }

    interface DimensionCard {
      dimensionCode: string;
      dimensionName: string;
      weightPct: number;
      score: number;
      targetScore: number;
      warnThreshold: number;
      gapToTarget: number;
      status: 'HEALTHY' | 'WARN' | 'ALERT';
      formulaDesc?: string;
    }

    interface DeductionItem {
      dimensionCode: string;
      title: string;
      count: number;
      level: 'ERROR' | 'WARN' | 'INFO';
      impactText: string;
      routePath: string;
      actionLabel: string;
    }

    interface PanoramaResp {
      globalSnapshot: HealthSnapshot | null;
      dcmmLabel: string;
      scoreDelta: number | null;
      dimensions: DimensionCard[];
      deductions: DeductionItem[];
      factors: Record<string, number | null>;
      trend: HealthSnapshot[];
      orgLeaderboard: HealthSnapshot[];
      datasourceLeaderboard: HealthSnapshot[];
    }

    interface TableDrilldownItem {
      tableId: CommonType.IdType;
      dsId: CommonType.IdType;
      tableName: string;
      displayName?: string;
      orgLayerCode?: string;
      gradingStatus: string;
      hasComment: boolean;
      hasOwner: boolean;
      dqcScore: number | null;
      openIncidents: number;
      lifecycleFindings: number;
      healthScore: number;
      dcmmLevel: string;
    }

    interface OpsStageItem {
      order: number;
      name: string;
      metric: string;
      status: 'HEALTHY' | 'WARN' | 'ALERT';
      sub: string;
    }

    interface HeartbeatSnapshot {
      heartbeatId: CommonType.IdType;
      bucketTime: string;
      ingestDeltaRows: number;
      processDeltaRows: number;
      serviceCallCount: number;
      ingestBacklogRows: number;
      processBacklogRows: number;
      storageBacklogRows: number;
      backlogFiles: number;
      backlogBytes: number;
      loadLevel: 'GREEN' | 'ORANGE' | 'RED';
      activeChannels: number;
      healthyChannels: number;
    }

    interface ChannelProbeSummary {
      dsId?: CommonType.IdType;
      targetName: string;
      status: string;
      latencyMs: number;
      deltaRows: number;
      backlogRows: number;
      loadLevel: string;
    }

    interface OpsMonitorResp {
      stages: OpsStageItem[];
      latestHeartbeat: HeartbeatSnapshot | null;
      heartbeats: HeartbeatSnapshot[];
      orangeThreshold: number;
      redThreshold: number;
      channelProbes: ChannelProbeSummary[];
      lineageLinkedFaultTasks: number;
      reconcileStats: {
        totalBills: number;
        passedBills: number;
        failedBills: number;
        totalDiffRows: number;
      };
    }

    interface OpsReportRecord {
      reportId: CommonType.IdType;
      reportNo: string;
      reportType: 'RESOURCE_CAPACITY' | 'RECONCILE_INTEGRITY' | 'NON_NULL_RATE' | 'STANDARDIZATION_ANALYSIS';
      reportTitle: string;
      statStartDate: string;
      statEndDate: string;
      exportFormat: string;
      rowCount: number;
      summaryJson?: string;
      payloadJson?: string;
      generatedBy: string;
      generatedTime: string;
    }

    interface AuditLogRow {
      operId: CommonType.IdType;
      operName: string;
      deptName?: string;
      operTime: string;
      moduleTitle: string;
      businessType: number;
      businessTypeLabel: string;
      requestMethod: string;
      operUrl: string;
      method: string;
      operIp: string;
      operLocation: string;
      status: number;
      resultLabel: string;
      costTime: number;
      errorMsg?: string;
    }

    interface OpsAuditResp {
      stats: {
        totalCount: number;
        successCount: number;
        failCount: number;
        operatorCount: number;
        ipCount: number;
        avgCostMs: number;
      };
      moduleDistribution: Array<{
        moduleTitle: string;
        totalCount: number;
        successCount: number;
        failCount: number;
      }>;
      operatorLeaderboard: Array<{
        operName: string;
        totalCount: number;
        failCount: number;
        avgCostMs: number;
      }>;
      total: number;
      rows: AuditLogRow[];
    }
  }

  namespace HomeDashboard {
    interface GlobalMetricsData {
      activeDatasources: number;
      onlineDatasources: number;
      totalTables: number;
      totalRows: number;
      totalStorageBytes: number;
      catalogCount: number;
      todayIngestRows: number;
      totalIngestWriteRows: number;
      ingestSuccessRate: number | null;
      reconcilePassRate: number | null;
      healthScore: number | null;
      qualityScore: number | null;
      dcmmLevel: string;
      dcmmLabel: string;
      dqcRuleCount: number;
      openIncidentCount: number;
      totalServiceCalls: number;
      todayServiceCalls: number;
      publishedServices: number;
      serviceSuccessRate: number | null;
    }

    interface AssetDistItem {
      name: string;
      value: number;
      percent: string;
      color: string;
    }

    interface TrendWindowData {
      labels: string[];
      dirtyIntercept: number[];
      problemIntercept: number[];
      dedupIntercept: number[];
    }

    interface HotServiceItem {
      serviceId: CommonType.IdType;
      name: string;
      domain: string;
      calls: number;
      successRate: number | null;
      protocolMode: string;
    }

    interface LineageScene {
      key: string;
      label: string;
      nodes: Array<{ name: string; entityType: string; role: string }>;
      edges: Array<{ from: string; to: string }>;
    }

    interface HomeResp {
      generatedAt: string;
      globalMetrics: GlobalMetricsData;
      pipelineNodes: Record<string, string>;
      assetDistribution: AssetDistItem[];
      qualityTrend: {
        '7d': TrendWindowData;
        '30d': TrendWindowData;
      };
      hotServices: HotServiceItem[];
      lineageSpotlight: {
        totalActiveEdges: number;
        openSecurityAlerts: number;
        scenes: LineageScene[];
      };
    }
  }
}
