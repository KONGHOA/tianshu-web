declare namespace Api {
  namespace Integration {
    interface EngineCluster {
      clusterId: CommonType.IdType;
      clusterCode: string;
      clusterName: string;
      engineType: 'SEATUNNEL_ZETA' | 'DOLPHINSCHEDULER' | string;
      endpointUrl: string;
      authConfig?: Record<string, any>;
      extraConfigJson?: Record<string, any>;
      isDefault: '0' | '1';
      status: '0' | '1';
      healthStatus: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN' | string;
      engineVersion?: string;
      lastCheckTime?: string;
      lastCheckMsg?: string;
      remark?: string;
      updateTime?: string;
    }

    interface OssConfigOption {
      ossConfigId: CommonType.IdType;
      configKey: string;
      bucketName: string;
      prefix?: string;
      endpoint: string;
      domain?: string;
      isHttps: boolean;
      region?: string;
      accessPolicy?: string;
      status: '0' | '1' | string;
      isDefault: boolean;
      remark?: string;
    }

    type PublicColumnValueMode =
      | 'PK_HASH'
      | 'UUID'
      | 'UNIX_SECONDS'
      | 'NOW_TIMESTAMP'
      | 'NOW_DATETIME14'
      | 'CONST'
      | 'SYSTEM_VAR'
      | 'SQL_EXPR';

    type PublicColumnConflictPolicy = 'RENAME_MANAGED' | 'KEEP_SOURCE' | 'OVERWRITE_SOURCE' | 'FAIL_FAST';

    interface PublicColumnRule {
      colKey?: string;
      columnName: string;
      displayName?: string;
      enabled?: boolean;
      dataType: string;
      valueMode: PublicColumnValueMode | string;
      constValue?: string;
      varName?: string;
      fallbackValue?: string;
      pkColumns?: string;
      algorithm?: string;
      sqlExpr?: string;
      conflictPolicy?: PublicColumnConflictPolicy | 'INHERIT' | string;
      conflictAlias?: string;
    }

    interface PublicColumnsConfig {
      enabled: boolean;
      templateCode?: string;
      defaultConflictPolicy: PublicColumnConflictPolicy | string;
      conflictRenamePrefix: string;
      columns: PublicColumnRule[];
      runtimeVars?: Record<string, string>;
    }

    interface PublicColumnTemplate {
      templateId: CommonType.IdType;
      templateCode: string;
      templateName: string;
      templateDesc?: string;
      defaultConflictPolicy: PublicColumnConflictPolicy | string;
      conflictRenamePrefix: string;
      columnsJson: PublicColumnRule[];
      isBuiltin: '0' | '1';
      isDefault: '0' | '1';
      orderNum: number;
      remark?: string;
      createTime?: string;
      updateTime?: string;
    }

    interface PublicColumnTemplateSaveBo {
      templateId?: CommonType.IdType | null;
      templateCode?: string;
      templateName: string;
      templateDesc?: string;
      defaultConflictPolicy?: PublicColumnConflictPolicy | string;
      conflictRenamePrefix?: string;
      columnsJson: PublicColumnRule[];
      isDefault?: '0' | '1';
      orderNum?: number;
      remark?: string;
    }

    interface VirtualTableField {
      name: string;
      type: string;
      comment?: string;
      nullable?: boolean;
    }

    interface VirtualTable {
      vtableId: CommonType.IdType;
      dsId?: CommonType.IdType | null;
      connectorType: 'KAFKA' | 'FTP' | 'SFTP' | 'HTTP' | 'S3' | string;
      virtualDb: string;
      virtualTableName: string;
      displayName?: string;
      formatType: string;
      fieldsJson: VirtualTableField[];
      connectorPropsJson?: Record<string, any>;
      remark?: string;
      updateTime?: string;
    }

    type VirtualTablePage = CommonType.PaginatingQueryRecord<VirtualTable>;

    interface JobDefinition {
      jobId: CommonType.IdType;
      jobCode: string;
      jobName: string;
      jobDesc?: string;
      jobMode: 'BATCH' | 'STREAMING' | 'MULTI_TABLE' | string;
      executionMode?: 'ONCE' | 'PERIODIC' | 'REALTIME' | string;
      runShape?: 'ONCE' | 'FULL' | 'INCREMENT' | 'REALTIME' | string;
      pipelineStage: 'INGEST_ODS' | 'STREAM_FUSED' | 'STD_PROCESS' | string;
      creationMode: 'WIZARD' | 'CANVAS' | string;
      submitChannel: 'DOLPHIN_ZETA_REST' | 'DOLPHIN_NATIVE_SEATUNNEL' | 'ZETA_DIRECT' | 'LOCAL_FALLBACK' | string;
      sourceDsId?: CommonType.IdType | null;
      sourceTableId?: CommonType.IdType | null;
      sourceVtableId?: CommonType.IdType | null;
      sourceTableName?: string;
      targetDsId?: CommonType.IdType | null;
      targetTableId?: CommonType.IdType | null;
      targetTableName?: string;
      logicalModelId?: CommonType.IdType | null;
      resourceCode?: string;
      syncType: 'FULL' | 'INCREMENT' | 'CDC' | string;
      incrementColumn?: string;
      incrementType?: string;
      ga211ReadStrategyJson?: Record<string, any>;
      schemaGatePolicy: 'GATE_STOP' | 'EVOLVE' | 'IGNORE' | string;
      parallelism: number;
      checkpointIntervalMs: number;
      readLimitRps: number;
      readLimitBps: number;
      dirtyPolicy: 'ROUTE_TO_TABLE' | 'SKIP' | 'FAIL' | string;
      dirtyMaxRows: number;
      injectGa240Cols: '0' | '1';
      zetaClusterId?: CommonType.IdType | null;
      dsClusterId?: CommonType.IdType | null;
      dsProjectCode?: CommonType.IdType | null;
      dsWorkflowCode?: CommonType.IdType | null;
      dsScheduleId?: number | null;
      cronExpr?: string;
      missedFirePolicy?: string;
      scheduleStatus: 'ONLINE' | 'OFFLINE' | string;
      publishStatus: 'DRAFT' | 'PUBLISHED' | 'OFFLINE' | string;
      publishedVersion: number;
      draftVersion: number;
      reconcileEnabled: '0' | '1';
      lineageEnabled: '0' | '1';
      lastInstanceId?: CommonType.IdType | null;
      lastRunStatus?: string;
      lastRunTime?: string;
      todayRows: number;
      todayDirtyRows: number;
      ownerUserId?: CommonType.IdType | null;
      ownerName?: string;
      groupId?: CommonType.IdType | null;
      groupPath?: string;
      groupAssignMode?: 'AUTO' | 'PINNED' | string;
      sourceAppId?: CommonType.IdType | null;
      importBatchId?: CommonType.IdType | null;
      sourceDsName?: string;
      sourceDsType?: string;
      targetDsName?: string;
      targetDsType?: string;
      sourceAppName?: string;
      groupName?: string;
      groupBreadcrumb?: string;
      tags?: JobTag[];
      downstreamStdCount?: number;
      downstreamStdTaskId?: CommonType.IdType | null;
      downstreamStdMode?: string;
      createBy?: CommonType.IdType | null;
      createByName?: string;
      createDept?: CommonType.IdType | null;
      createDeptName?: string;
      createTime?: string;
      updateBy?: CommonType.IdType | null;
      updateByName?: string;
      remark?: string;
      updateTime?: string;
    }

    type JobPage = CommonType.PaginatingQueryRecord<JobDefinition>;

    interface JobScopeMeta {
      requestedScope?: string | null;
      effectiveScope: 'MINE' | 'DEPT' | 'ALL' | string;
      maxAllowedScope: 'MINE' | 'DEPT' | 'ALL' | string;
      defaultScope: 'MINE' | 'DEPT' | 'ALL' | string;
      superAdmin: boolean;
    }

    interface JobSummary {
      totalJobs: number;
      publishedJobs: number;
      draftJobs?: number;
      offlineJobs?: number;
      failedJobs?: number;
      runningJobs?: number;
      dsManagedJobs: number;
      zetaStreamJobs: number;
      todayRows: number;
      todayDirtyRows: number;
      scope?: JobScopeMeta;
    }

    interface JobGroupNode {
      groupId: CommonType.IdType;
      parentId: CommonType.IdType;
      groupCode: string;
      groupName: string;
      groupPath: string;
      levelDepth: number;
      groupType: 'ORG_DOMAIN' | 'APPLICATION' | 'DATASOURCE' | 'CUSTOM_PACK' | string;
      originMode: 'AUTO' | 'MANUAL' | string;
      refOrgCatId?: CommonType.IdType | null;
      refAppId?: CommonType.IdType | null;
      refDsId?: CommonType.IdType | null;
      defaultOwnerUserId?: CommonType.IdType | null;
      defaultOwnerName?: string;
      directJobCount: number;
      subtreeJobCount: number;
      failedJobCount: number;
      onlineJobCount: number;
      onceJobCount?: number;
      fullJobCount?: number;
      incrementJobCount?: number;
      realtimeJobCount?: number;
      isBuiltin: '0' | '1';
      orderNum: number;
      remark?: string;
      children?: JobGroupNode[];
    }

    interface JobGroupTreeResult {
      tree: JobGroupNode[];
      totalJobs: number;
      failedJobs: number;
      onlineJobs: number;
      scope: JobScopeMeta;
    }

    interface JobAutoGroupPreview {
      sourceDsId: CommonType.IdType;
      sourceDsName: string;
      sourceDsType: string;
      l1Name: string;
      l2Name: string;
      l3Name: string;
      fullBreadcrumb: string;
      existingJobCount: number;
      projectedJobCount: number;
      suggestSplitBySchema: boolean;
      defaultOwnerUserId?: CommonType.IdType | null;
      defaultOwnerName?: string;
    }

    type RunShapeKey = 'ALL' | 'ONCE' | 'FULL' | 'INCREMENT' | 'REALTIME';

    interface JobShapeCounts {
      ALL: number;
      ONCE: number;
      FULL: number;
      INCREMENT: number;
      REALTIME: number;
      source?: 'PRE_AGGREGATED' | 'LIVE_FACET' | 'EMPTY' | string;
    }

    interface JobTag {
      tagId: CommonType.IdType;
      tagCode: string;
      tagName: string;
      tagCategory: 'SLA' | 'BIZ' | 'OPS' | string;
      colorToken: string;
      tagScope?: 'GLOBAL' | 'DEPT' | string;
      ownerDeptId?: CommonType.IdType | null;
      ownerDeptName?: string;
      status?: 'ACTIVE' | 'DEPRECATED' | string;
      boundJobCount?: number;
      canManage?: boolean;
      isSystem: '0' | '1';
      orderNum: number;
      remark?: string;
      jobCount?: number;
    }

    interface JobTagQuotaMeta {
      globalUsed: number;
      globalLimit: number;
      deptUsed: number;
      deptLimit: number;
      totalActiveUsed: number;
      totalActiveLimit: number;
      isGlobalAdmin: boolean;
      currentDeptId?: CommonType.IdType | null;
      currentDeptName?: string;
    }

    interface JobTagGovernanceResult {
      tags: JobTag[];
      quota: JobTagQuotaMeta;
    }

    interface JobTagAuditLog {
      auditId: CommonType.IdType;
      tagId: CommonType.IdType;
      tagCode?: string;
      tagName?: string;
      actionType: 'CREATE' | 'UPDATE' | 'DEACTIVATE' | 'REACTIVATE' | 'MERGE' | 'DELETE' | 'RESTORE' | string;
      targetTagId?: CommonType.IdType | null;
      affectedJobCount: number;
      affectedJobIdsJson?: string[];
      reason?: string;
      operatorName?: string;
      createTime?: string;
    }

    type JobTagAuditLogPage = CommonType.PaginatingQueryRecord<JobTagAuditLog>;

    interface JobQuickSearchItem {
      jobId: CommonType.IdType;
      jobCode: string;
      jobName: string;
      sourceTableName?: string;
      targetTableName?: string;
      sourceDsName?: string;
      sourceDsType?: string;
      targetDsName?: string;
      groupId?: CommonType.IdType | null;
      groupBreadcrumb?: string;
      ownerName?: string;
      executionMode?: string;
      runShape?: string;
      publishStatus: string;
      lastRunStatus?: string;
      lastRunTime?: string;
    }

    interface JobFilterCriteria {
      viewScope?: string;
      groupId?: CommonType.IdType | null;
      tagId?: CommonType.IdType | null;
      runShape?: string;
      keyword?: string;
      jobMode?: string;
      pipelineStage?: string;
      publishStatus?: string;
      submitChannel?: string;
      lastRunStatus?: string;
      onlyFailed?: boolean;
      importBatchId?: CommonType.IdType | null;
    }

    interface JobOwnerOption {
      userId: CommonType.IdType;
      userName: string;
      nickName: string;
      deptId?: CommonType.IdType | null;
      deptName?: string;
    }

    interface JobOwnerHandoverLog {
      handoverId: CommonType.IdType;
      handoverMode: 'SELECTED' | 'BY_FILTER' | 'BY_GROUP' | string;
      fromOwnerUserId?: CommonType.IdType | null;
      fromOwnerName?: string;
      toOwnerUserId: CommonType.IdType;
      toOwnerName: string;
      affectedCount: number;
      filterSnapshotJson?: Record<string, any>;
      reason: string;
      createTime?: string;
    }

    type JobOwnerHandoverLogPage = CommonType.PaginatingQueryRecord<JobOwnerHandoverLog>;

    interface JobBatchImportTableItem {
      sourceTableId?: CommonType.IdType | null;
      schemaName?: string;
      sourceTableName: string;
      targetTableName?: string;
      jobName?: string;
      tableComment?: string;
    }

    interface JobBatchImportResult {
      importBatchId: CommonType.IdType;
      createdCount: number;
      createdJobIds: CommonType.IdType[];
      splitBySchema: boolean;
      groupId?: CommonType.IdType | null;
      groupBreadcrumb?: string;
      executionMode?: string;
      runShape?: string;
    }

    interface DagNode {
      id: string;
      type: string;
      label: string;
      x?: number;
      y?: number;
      config: Record<string, any>;
    }

    interface DagEdge {
      id: string;
      from: string;
      to: string;
      portType?: 'main' | 'error';
    }

    interface JobVersion {
      versionId: CommonType.IdType;
      jobId: CommonType.IdType;
      versionNo: number;
      versionStatus: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | string;
      wizardConfigJson?: Record<string, any>;
      dagNodesJson?: DagNode[];
      dagEdgesJson?: DagEdge[];
      fieldMappingsJson?: Array<Record<string, any>>;
      hoconTemplate?: string;
      dsDagPayloadJson?: Record<string, any>;
      changeRemark?: string;
      publishedTime?: string;
      publishedBy?: string;
      createTime?: string;
    }

    interface JobDetail {
      job: JobDefinition;
      latestVersion?: JobVersion | null;
      watermarks: JobWatermark[];
      publishMessage?: string;
      dsSynced?: boolean;
      scheduleOnline?: boolean;
      publishDegraded?: boolean;
    }

    interface JobTemplate {
      templateCode: string;
      name: string;
      jobMode: string;
      pipelineStage: string;
      submitChannel: string;
      desc: string;
      nodes: DagNode[];
      edges: DagEdge[];
    }

    interface ColumnSchemaItem {
      name: string;
      type: string;
      comment: string;
      originTag: string;
    }

    interface NodeSchemaState {
      nodeId: string;
      nodeType: string;
      label: string;
      inputColumns: ColumnSchemaItem[];
      outputColumns: ColumnSchemaItem[];
      errorOutputColumns: ColumnSchemaItem[];
    }

    interface CompilePreviewResult {
      validation: {
        valid: boolean;
        errors: string[];
        warnings: string[];
        topoOrder: string[];
      };
      schemas: Record<string, NodeSchemaState>;
      hocon: string;
      nodeSnippets?: Record<string, string>;
      dsPayload: Record<string, any>;
      synthesizedNodes: DagNode[];
      synthesizedEdges: DagEdge[];
    }

    interface DryRunPreviewResult {
      sampleOrigin: 'LIVE_JDBC' | 'LIVE_JDBC_EMPTY' | 'MOCK_FALLBACK' | 'MOCK_SCHEMA' | string;
      fallbackReason?: string | null;
      sampleCount: number;
      beforeColumns: string[];
      afterColumns: string[];
      beforeRows: Array<Record<string, any>>;
      afterRows: Array<Record<string, any>>;
      dirtyRows: Array<Record<string, any>>;
      elapsedMs: number;
      summary: string;
      publicColumnWarnings?: string[];
      publicColumnErrors?: string[];
    }

    interface JobWatermark {
      watermarkId: CommonType.IdType;
      jobId: CommonType.IdType;
      tableKey: string;
      cursorColumn: string;
      cursorType: string;
      cursorValue: string;
      prevCursorValue?: string;
      lastBatchNo?: string;
      lastSyncRows: number;
      lockVersion: number;
      resetReason?: string;
      updateTime?: string;
    }

    interface JobInstance {
      instanceId: CommonType.IdType;
      jobId: CommonType.IdType;
      jobCode: string;
      jobName: string;
      jobVersion: number;
      batchNo: string;
      triggerType: string;
      submitChannel: string;
      bizDate?: string;
      dsWorkflowInstanceId?: CommonType.IdType | null;
      dsTaskInstanceId?: CommonType.IdType | null;
      zetaJobId?: string;
      runStatus: string;
      startTime?: string;
      endTime?: string;
      durationMs: number;
      readRows: number;
      writeRows: number;
      committedRows: number;
      dirtyRows: number;
      readBytes: number;
      writeBytes: number;
      savepointPath?: string;
      watermarkStart?: string;
      watermarkEnd?: string;
      reconcileBillId?: CommonType.IdType | null;
      reconcileStatus?: string;
      lineageSynced?: string;
      renderedHoconMasked?: string;
      execLogExcerpt?: string;
      errorMsg?: string;
    }

    type JobInstancePage = CommonType.PaginatingQueryRecord<JobInstance>;

    interface JobMetricsHistory {
      metricId: CommonType.IdType;
      instanceId: CommonType.IdType;
      sampleTime: string;
      readRows: number;
      writeRows: number;
      readQps: number;
      writeQps: number;
      readBps: number;
      writeBps: number;
      bpRatio: number;
      transformBusyRatio: number;
      checkpointCompleted: number;
      checkpointFailed: number;
    }

    interface ReconcileRule {
      ruleId?: CommonType.IdType;
      jobId: CommonType.IdType;
      ruleName: string;
      reconcileStage: 'INGEST' | 'STANDARD' | string;
      reconcileMethod: 'IMMEDIATE' | 'SCHEDULED' | 'INVENTORY' | string;
      checkCount: '0' | '1';
      checkSize: '0' | '1';
      checkFingerprint: '0' | '1';
      fingerprintAlgo: 'MD5' | 'SHA1' | string;
      fingerprintColumns?: string;
      pkColumn?: string;
      dedupTableName?: string;
      problemTableName?: string;
      toleranceCount: number;
      toleranceRatio: number;
      autoWriteOff: '0' | '1';
      autoResendEnabled: '0' | '1';
      maxResendTimes: number;
      inventoryCron?: string;
      providerAdmin?: string;
      providerPhone?: string;
      accepterAdmin?: string;
      accepterPhone?: string;
      enabled: '0' | '1';
      remark?: string;
    }

    interface ReconcileBill {
      billId: CommonType.IdType;
      ruleId?: CommonType.IdType | null;
      jobId: CommonType.IdType;
      instanceId?: CommonType.IdType | null;
      stage: 'INGEST' | 'STANDARD' | string;
      providerBillNo: string;
      accepterBillNo: string;
      providerCode: string;
      accepterCode: string;
      resourceCode?: string;
      sourceName?: string;
      sourceType?: string;
      sourceLocation?: string;
      providerCount: number;
      accepterCount: number;
      dedupCount: number;
      problemCount: number;
      diffCount: number;
      providerSizeMb: number;
      accepterSizeMb: number;
      providerFingerprint?: string;
      accepterFingerprint?: string;
      fingerprintType?: string;
      startRecordId?: string;
      endRecordId?: string;
      reconcileCondition?: string;
      reconcileMethod?: string;
      billType?: string;
      billStatus: 'UNRECONCILED' | 'MATCHED' | 'FAILED' | 'WRITTEN_OFF' | 'SUPERSEDED' | string;
      diffCategory?: string;
      prevFailBillNo?: string;
      providerSendTime?: string;
      accepterRecvTime?: string;
      reconcileTime?: string;
      reconcileLatencyMs: number;
      resendCount: number;
      exceptionCount: number;
      writeOffCount: number;
      writeOffTime?: string;
      writeOffBy?: string;
      resultDesc?: string;
      providerAdmin?: string;
      providerPhone?: string;
      accepterAdmin?: string;
      accepterPhone?: string;
    }

    type ReconcileBillPage = CommonType.PaginatingQueryRecord<ReconcileBill>;

    interface ReconcileDiffLog {
      logId: CommonType.IdType;
      billId: CommonType.IdType;
      logType: string;
      diffKeySummary?: string;
      sampleDiffPksJson?: string[];
      triggeredInstanceId?: CommonType.IdType | null;
      operatorName?: string;
      detailMsg?: string;
      occurTime: string;
    }

    interface JobInstanceDetail {
      instance: JobInstance;
      metricsHistory: JobMetricsHistory[];
      zetaJobInfo?: Record<string, any>;
      checkpoints?: Record<string, any>;
      realtimeEdges?: Record<string, any>;
      realtimeVertices?: Record<string, any>;
      dsTasks?: Record<string, any>;
      zetaLiveError?: string;
      dsLiveError?: string;
    }

    interface JobInstanceLog {
      instanceId: CommonType.IdType;
      runStatus: string;
      source: 'DOLPHINSCHEDULER' | 'SEATUNNEL_ZETA' | 'TIANSHU_LOCAL' | string;
      lineNum: number;
      message: string;
    }

    interface ReconcileSummary {
      totalBills: number;
      writtenOffCount: number;
      matchedCount: number;
      failedCount: number;
      supersededCount: number;
      unreconciledCount?: number;
      passRate: number;
      avgLatencyMs: number;
      totalProviderRows: number;
      totalAccepterRows: number;
    }

    interface SchemaGateEvent {
      eventId: CommonType.IdType;
      jobId: CommonType.IdType;
      instanceId?: CommonType.IdType | null;
      sourceTableId?: CommonType.IdType | null;
      sourceTableName?: string;
      changeSummary: string;
      diffColumnsJson?: Array<Record<string, any>>;
      actionTaken: string;
      savepointPath?: string;
      handleStatus: 'OPEN' | 'PROBED' | 'RESOLVED' | 'IGNORED' | string;
      handleOpinion?: string;
      handledBy?: string;
      handledTime?: string;
      createTime?: string;
    }

    interface AlertRule {
      ruleId?: CommonType.IdType;
      ruleName: string;
      alertCategory: string;
      severity: 'INFO' | 'WARN' | 'CRITICAL' | string;
      scopeJobId?: CommonType.IdType | null;
      conditionJson: Record<string, any>;
      notifyChannels: string;
      silenceMinutes: number;
      enabled: '0' | '1';
      remark?: string;
    }

    interface AlertEvent {
      eventId: CommonType.IdType;
      ruleId?: CommonType.IdType | null;
      jobId?: CommonType.IdType | null;
      instanceId?: CommonType.IdType | null;
      billId?: CommonType.IdType | null;
      alertCategory: string;
      severity: string;
      title: string;
      content: string;
      handleStatus: string;
      handledBy?: string;
      handleOpinion?: string;
      firedTime: string;
      resolvedTime?: string;
    }

    type AlertEventPage = CommonType.PaginatingQueryRecord<AlertEvent>;

    interface ChannelProbeLog {
      probeId: CommonType.IdType;
      dsId?: CommonType.IdType | null;
      jobId?: CommonType.IdType | null;
      targetName: string;
      probeType: string;
      status: string;
      consecutiveFailCount: number;
      latencyMs: number;
      deltaRows: number;
      backlogRows: number;
      loadLevel: 'GREEN' | 'ORANGE' | 'RED' | string;
      detailMsg?: string;
      probeTime: string;
    }

    type OverviewRange = '1h' | '6h' | 'today';

    interface OverviewKpi {
      totalJobs: number;
      publishedJobs: number;
      runningInstances: number;
      todayExecutions: number;
      finishedInstances: number;
      successInstances: number;
      failedInstances: number;
      todaySuccessRate: number;
      todayReadRows: number;
      todayWriteRows: number;
      yesterdaySameTimeWriteRows: number;
      yesterdaySameTimeReadRows: number;
      todayDirtyRows: number;
      backlogRows: number;
      backlogRatio: number;
      reconcilePassRate: number;
      reconciledBills: number;
      unreconciledBills: number;
      failedBills: number;
      avgReconcileLatencyMs: number;
      openAlertCount: number;
      openGateCount: number;
      activeDatasourceCount: number;
      totalChannels: number;
      onlineChannels: number;
      avgProbeLatencyMs?: number | null;
      p75ProbeLatencyMs?: number | null;
      appendixCompliantCount: number;
      appendixTotalCount: number;
      attentionTotalCount: number;
      attentionP0Count: number;
      attentionP1Count: number;
      attentionP2Count: number;
    }

    interface OverviewAttentionItem {
      id: string;
      severity: 'P0' | 'P1' | 'P2' | string;
      category:
        | 'ENGINE_OFFLINE'
        | 'CHANNEL_DOWN'
        | 'CHANNEL_SLOW'
        | 'SCHEMA_GATE'
        | 'JOB_FAILED'
        | 'RECONCILE_FAILED'
        | 'ALERT_OPEN'
        | string;
      badge: string;
      targetName: string;
      targetCode?: string;
      metricFact: string;
      detail?: string;
      actionType:
        | 'TEST_CLUSTER'
        | 'PROBE_NOW'
        | 'OPEN_GATE'
        | 'RERUN_INSTANCE'
        | 'OPEN_JOB'
        | 'RESEND_BILL'
        | 'RESOLVE_ALERT'
        | string;
      refId?: CommonType.IdType | null;
      jobId?: CommonType.IdType | null;
      occurredAt?: string;
    }

    interface OverviewUptimeSlot {
      state: 'up' | 'degraded' | 'down' | 'none';
      time: string;
      latencyMs?: number | null;
      detail?: string;
    }

    interface OverviewChannelUptime {
      key: string;
      refId: CommonType.IdType;
      name: string;
      subType: string;
      currentStatus: 'UP' | 'DEGRADED' | 'DOWN' | 'UNKNOWN' | string;
      latestLatencyMs?: number | null;
      uptimePct?: number | null;
      probeCount: number;
      consecutiveFailCount: number;
      lastCheckTime?: string;
      lastCheckMsg?: string;
      slots: OverviewUptimeSlot[];
    }

    interface OverviewPipelineNode {
      seq: number;
      name: string;
      qps: number;
      metricValue?: number;
      metricLabel?: string;
      backlog: number;
      loadLevel: 'GREEN' | 'ORANGE' | 'RED';
    }

    interface OverviewTrendPoint {
      time: string;
      deltaRows: number;
      prevDeltaRows: number;
      backlogRows: number;
      latencyMs?: number | null;
      isPartial?: boolean;
    }

    interface OverviewTopJob {
      jobId: CommonType.IdType;
      jobCode: string;
      jobName: string;
      jobMode: string;
      publishStatus: string;
      lastRunStatus?: string;
      lastInstanceId?: CommonType.IdType | null;
      todayRows: number;
      todayDirtyRows: number;
      sharePct: number;
    }

    interface OverviewAppendixAKpi {
      code: string;
      name: string;
      description?: string;
      currentValue: string;
      targetValue: string;
      status: 'COMPLIANT' | 'WARN' | string;
    }

    interface OverviewDashboard {
      generatedAt?: string;
      generatedEpochMs?: number;
      range?: OverviewRange;
      kpi: OverviewKpi;
      attentionItems: OverviewAttentionItem[];
      channelUptime: OverviewChannelUptime[];
      pipelineNodes: OverviewPipelineNode[];
      heartbeatSeries: OverviewTrendPoint[];
      topJobs: OverviewTopJob[];
      clusters: EngineCluster[];
      reconcileSummary: ReconcileSummary;
      appendixAKpis: OverviewAppendixAKpi[];
    }
  }
}
