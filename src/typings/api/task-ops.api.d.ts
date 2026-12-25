declare namespace Api {
  namespace TaskOps {
    type BizDomain = 'ALL' | 'INTEGRATION' | 'PROCESSING';
    type ConcreteBizDomain = 'INTEGRATION' | 'PROCESSING';
    type ViewScope = 'MINE' | 'DEPT' | 'ALL';
    type TimePreset = 'TODAY' | 'LAST_7D' | 'LAST_30D' | 'ALL' | 'CUSTOM';
    type SubType = 'OFFLINE_SYNC' | 'STREAMING_SYNC' | 'SINGLE_STD' | 'FUSION_MATRIX';
    type TodayRunStatus = 'RUNNING' | 'FAILED' | 'SUCCESS' | 'PENDING_TODAY' | 'PAUSED';

    interface UnifiedSummary {
      bizDomain: BizDomain;
      effectiveScope: ViewScope;
      maxAllowedScope: ViewScope;
      defaultScope: ViewScope;
      superAdmin: boolean;
      runningCount: number;
      intRunningCount: number;
      procRunningCount: number;
      todaySuccessCount: number;
      todayFailedCount: number;
      todayCircuitBrokenCount: number;
      todaySuccessRate: number;
      todayProcessedRows: number;
      intTodayRows: number;
      procTodayRows: number;
      onlineScheduleCount: number;
      publishedTaskCount: number;
      intPublishedTaskCount: number;
      procPublishedTaskCount: number;
      openAlertCount: number;
      openGateCount: number;
      lastActivityTime?: string | null;
    }

    interface AssignableUser {
      userId: CommonType.IdType;
      userName: string;
      nickName: string;
      deptId?: CommonType.IdType;
      deptName?: string;
    }

    interface UnifiedInstance {
      bizDomain: ConcreteBizDomain;
      subType: SubType;
      subTypeLabel: string;
      instanceId: CommonType.IdType;
      taskId: CommonType.IdType;
      taskCode?: string;
      taskName: string;
      ownerUserId?: CommonType.IdType;
      ownerName?: string;
      createDept?: CommonType.IdType;
      triggerType?: string;
      triggerBy?: string;
      batchNo?: string;
      bizDate?: string;
      status: string;
      startTime?: string;
      endTime?: string;
      durationMs?: number;
      sourceTableName?: string;
      targetTableName?: string;
      reconcileBillId?: CommonType.IdType | null;
      reconcileStatus?: string;
      lineageSynced?: string;
      errorMsg?: string;
      upstreamIntJobId?: CommonType.IdType | null;
      domainMetrics?: Record<string, any>;
    }

    interface InstanceDetailResp {
      bizDomain: ConcreteBizDomain;
      summary: UnifiedInstance;
      detail: Record<string, any>;
    }

    interface InstanceLogResp {
      instanceId: CommonType.IdType;
      runStatus?: string;
      source?: string;
      lineNum: number;
      message: string;
      executedSql?: string;
    }

    interface ReconcileBillBrief {
      billId: CommonType.IdType;
      providerBillNo?: string;
      bizDomain?: string;
      billStatus?: string;
      sourceCount?: number;
      targetCount?: number;
      diffCount?: number;
      upstreamBillNo?: string;
    }

    interface InstanceChainResp {
      bizDomain: ConcreteBizDomain;
      current: UnifiedInstance;
      reconcileBill?: ReconcileBillBrief | null;
      upstream?: {
        jobId: CommonType.IdType;
        jobCode?: string;
        jobName?: string;
        targetTableName?: string;
        instance?: UnifiedInstance | null;
        reconcileBill?: ReconcileBillBrief | null;
      } | null;
      downstream?: Array<{
        instance: UnifiedInstance;
        reconcileBill?: ReconcileBillBrief | null;
      }>;
    }

    interface UnifiedSchedule {
      bizDomain: ConcreteBizDomain;
      subType: SubType;
      subTypeLabel: string;
      taskId: CommonType.IdType;
      taskCode?: string;
      taskName: string;
      publishStatus?: string;
      ownerUserId?: CommonType.IdType;
      ownerName?: string;
      createDept?: CommonType.IdType;
      sourceTableName?: string;
      targetTableName?: string;
      cronExpr?: string;
      scheduleStatus: 'ONLINE' | 'OFFLINE' | string;
      nextFireTime?: string;
      lastRunTime?: string;
      lastRunStatus?: string;
      todayRunStatus: TodayRunStatus;
      todayRunLabel: string;
      todaySuccessCount: number;
      todayFailedCount: number;
      todayRunningCount: number;
      watermarkId?: CommonType.IdType | null;
      watermarkColumn?: string;
      watermarkType?: string;
      watermarkValue?: string;
      watermarkUpdatedTime?: string;
      upstreamIntJobId?: CommonType.IdType | null;
      upstreamIntJobName?: string;
      supportsCron: boolean;
      supportsComplement: boolean;
      supportsWatermark: boolean;
    }

    interface ScheduleListResp {
      rows: UnifiedSchedule[];
      total: number;
      stateCounts: Record<string, number>;
      effectiveScope: ViewScope;
      maxAllowedScope: ViewScope;
      defaultScope: ViewScope;
    }

    interface WatermarkAuditLog {
      logId?: CommonType.IdType;
      taskId?: CommonType.IdType;
      prevWatermark?: string;
      newWatermark?: string;
      reason?: string;
      operatorName?: string;
      operateTime?: string;
    }

    interface AlertRule {
      ruleId?: CommonType.IdType;
      ruleName: string;
      bizDomain?: BizDomain;
      alertCategory: string;
      severity: string;
      scopeJobId?: CommonType.IdType | null;
      scopeProcTaskId?: CommonType.IdType | null;
      conditionJson?: Record<string, any>;
      notifyChannels?: string;
      silenceMinutes?: number;
      enabled?: '0' | '1';
      remark?: string;
      updateTime?: string;
    }

    interface AlertEvent {
      eventId: CommonType.IdType;
      ruleId?: CommonType.IdType;
      bizDomain: ConcreteBizDomain;
      jobId?: CommonType.IdType | null;
      procTaskId?: CommonType.IdType | null;
      taskId?: CommonType.IdType | null;
      taskName?: string;
      ownerName?: string;
      instanceId?: CommonType.IdType | null;
      billId?: CommonType.IdType | null;
      alertCategory: string;
      severity: string;
      title: string;
      content?: string;
      metricSnapshotJson?: Record<string, any>;
      handleStatus: 'OPEN' | 'ACK' | 'SILENCED' | 'RESOLVED' | string;
      handledBy?: string;
      handleOpinion?: string;
      firedTime?: string;
      resolvedTime?: string;
    }

    interface SchemaGateEvent {
      eventId: CommonType.IdType;
      jobId?: CommonType.IdType;
      instanceId?: CommonType.IdType;
      sourceTableId?: CommonType.IdType;
      sourceTableName?: string;
      changeSummary?: string;
      diffColumnsJson?: Array<Record<string, any>>;
      actionTaken?: string;
      savepointPath?: string;
      handleStatus: string;
      handledBy?: string;
      handleOpinion?: string;
      handledTime?: string;
      createTime?: string;
    }

    interface ChannelProbeLog {
      probeId?: CommonType.IdType;
      dsId?: CommonType.IdType;
      targetName?: string;
      probeType?: string;
      status: 'UP' | 'DOWN' | string;
      consecutiveFailCount?: number;
      latencyMs?: number;
      deltaRows?: number;
      backlogRows?: number;
      loadLevel?: string;
      detailMsg?: string;
      probeTime?: string;
    }
  }
}
