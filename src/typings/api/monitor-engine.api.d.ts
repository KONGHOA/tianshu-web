declare namespace Api {
  namespace MonitorEngine {
    type EngineType = 'SEATUNNEL_ZETA' | 'DOLPHINSCHEDULER';

    interface EngineCluster {
      clusterId: CommonType.IdType;
      clusterCode: string;
      clusterName: string;
      engineType: EngineType;
      endpointUrl: string;
      authConfig?: Record<string, any>;
      extraConfigJson?: Record<string, any>;
      isDefault: '0' | '1';
      status: '0' | '1';
      healthStatus: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
      engineVersion?: string;
      lastCheckTime?: string;
      lastCheckMsg?: string;
      remark?: string;
      updateTime?: string;
    }

    /** 面向业务中心下拉选单的最小脱敏视图（不含内网地址与凭据） */
    interface SelectableEngineCluster {
      clusterId: CommonType.IdType;
      clusterCode: string;
      clusterName: string;
      engineType: EngineType;
      isDefault: '0' | '1';
      status: '0' | '1';
      healthStatus: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
      engineVersion?: string;
      lastCheckTime?: string;
    }

    interface DorisEngineSummary {
      dsId: CommonType.IdType;
      dsName: string;
      dsType: string;
      connSummary: string;
      connectStatus: string;
      healthStatus: 'ONLINE' | 'OFFLINE' | 'UNKNOWN';
      status: string;
      orgScopeMode: string;
      lastTestTime?: string;
    }

    interface PlatformEngineSummary {
      totalClusters: number;
      onlineClusters: number;
      offlineClusters: number;
      unknownClusters: number;
      zetaClusters: number;
      dsClusters: number;
      dorisCount: number;
      dorisOnlineCount: number;
    }

    interface PlatformEngineOverview {
      summary: PlatformEngineSummary;
      clusters: EngineCluster[];
      dorisEngines: DorisEngineSummary[];
    }

    interface ClusterTestResult {
      clusterId?: CommonType.IdType;
      clusterName?: string;
      engineType?: EngineType;
      connected: boolean;
      version?: string;
      message?: string;
    }

    interface ZetaRuntimeSnapshot {
      connected: boolean;
      message?: string;
      cluster?: EngineCluster;
      overview?: Record<string, any>;
      workers?: any[];
      nodes?: any[];
    }

    interface DsClusterResources {
      connected: boolean;
      message?: string;
      cluster?: EngineCluster;
      workerGroups?: Array<string | { name?: string }>;
      projects?: Array<{ code?: CommonType.IdType; name?: string; description?: string }>;
      tenants?: Array<{ id?: CommonType.IdType; tenantCode?: string; description?: string }>;
      alertGroups?: Array<{ id?: CommonType.IdType; groupName?: string }>;
      environments?: Array<{ code?: CommonType.IdType; name?: string }>;
    }
  }
}
