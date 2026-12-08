declare namespace Api {
  namespace GovernanceIncident {
    type IncidentState = 'ACTIVE' | 'RESOLVED';
    type IncidentStage =
      | 'TRIAGE'
      | 'ASSIGNED'
      | 'IN_PROGRESS'
      | 'PENDING_VERIFY'
      | 'AUTO_RESOLVED'
      | 'FIXED'
      | 'FALSE_POSITIVE';
    type Severity = 'P0' | 'P1' | 'P2' | 'P3';

    interface Incident {
      incidentId: CommonType.IdType;
      incidentNo: string;
      dedupKey: string;
      sourceType: string;
      sourceRefId?: CommonType.IdType | null;
      sourceRefCode?: string;
      severity: Severity | string;
      state: IncidentState | string;
      stage: IncidentStage | string;
      title: string;
      description?: string;
      dsId?: CommonType.IdType | null;
      tableId?: CommonType.IdType | null;
      tableName?: string;
      columnName?: string;
      ownerUserId?: CommonType.IdType | null;
      ownerName?: string;
      assigneeUserId?: CommonType.IdType | null;
      assigneeName?: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      dueTime?: string;
      firstResponseTime?: string;
      resolvedTime?: string;
      lastDetectedTime?: string;
      recurrenceCount: number;
      verifyFailCount: number;
      failureReasonType?: string;
      fixPlan?: string;
      knowledgeId?: CommonType.IdType | null;
      autoClosable: '0' | '1';
      createTime?: string;
    }

    interface IncidentLog {
      logId: CommonType.IdType;
      incidentId: CommonType.IdType;
      actionType: string;
      fromStage?: string;
      toStage?: string;
      operatorName?: string;
      comment?: string;
      createTime: string;
    }

    interface IncidentDetail {
      incident: Incident;
      logs: IncidentLog[];
      overdue: boolean;
    }

    interface Overview {
      activeCount: number;
      highSeverityActiveCount: number;
      overdueActiveCount: number;
      resolvedCount: number;
      autoResolvedCount: number;
      closureRate: number | null;
      avgMttaHours: number | null;
      avgMttrHours: number | null;
      sourceDistribution: Array<{ sourceType: string; label: string; activeCount: number; totalCount: number }>;
      severityDistribution: Array<{ severity: string; activeCount: number; resolvedCount: number }>;
    }

    type IncidentList = Api.Common.PaginatingQueryRecord<Incident>;
  }

  namespace GovernanceLifecycle {
    interface Overview {
      totalActiveTables: number;
      openFindings: number;
      zombieCount: number;
      emptyCount: number;
      unownedCount: number;
      overdueCount: number;
      inactiveCycleCount: number;
      noCommentCount: number;
      reclaimableBytes: number;
      activeTableRate: number | null;
    }

    interface Finding {
      findingId: CommonType.IdType;
      findingKey: string;
      findingType: string;
      dsId: CommonType.IdType;
      dsName?: string;
      tableId: CommonType.IdType;
      tableName: string;
      orgLayerCode?: string;
      manageOrgCode?: string;
      ownerUserId?: CommonType.IdType | null;
      rowCount: number;
      storageBytes: number;
      updateCycleCode?: string;
      retentionPeriod?: string;
      inactiveDays: number;
      evidenceJson: string;
      recommendAction: string;
      handleStatus: 'OPEN' | 'TICKETED' | 'RESOLVED' | 'EXEMPTED' | string;
      incidentId?: CommonType.IdType | null;
      lastDetectedTime?: string;
      handleRemark?: string;
    }

    interface DataContract {
      contractId?: CommonType.IdType | null;
      contractCode?: string;
      contractName: string;
      dsId?: CommonType.IdType | null;
      tableId: CommonType.IdType;
      tableName?: string;
      catalogBsf?: string;
      ownerUserId?: CommonType.IdType | null;
      ownerName?: string;
      schemaSpecJson?: string;
      semanticsSpecJson?: string;
      dqcSuiteId?: CommonType.IdType | null;
      slaSpecJson?: string;
      lastRunId?: CommonType.IdType | null;
      lastRunTime?: string;
      lastStatus?: string;
      enabled?: '0' | '1';
      remark?: string;
    }

    interface DataContractRun {
      runId: CommonType.IdType;
      contractId: CommonType.IdType;
      overallStatus: string;
      schemaStatus: string;
      semanticsStatus: string;
      qualityStatus: string;
      slaStatus: string;
      detailJson: string;
      incidentId?: CommonType.IdType | null;
      durationMs: number;
      runTime: string;
    }

    interface ComplianceForm {
      formId?: CommonType.IdType | null;
      formCode?: string;
      formName: string;
      formType: 'COMPLETION' | 'VERIFICATION' | string;
      scopeFilterJson?: string;
      promptsJson?: string;
      dueTime?: string;
      status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED' | string;
      totalTasks?: number;
      completedTasks?: number;
      remark?: string;
    }

    interface ComplianceTask {
      taskId: CommonType.IdType;
      formId: CommonType.IdType;
      dsId: CommonType.IdType;
      tableId: CommonType.IdType;
      tableName: string;
      manageOrgCode?: string;
      manageOrgName?: string;
      assigneeUserId?: CommonType.IdType | null;
      assigneeName?: string;
      taskStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | string;
      answersJson: string;
      submittedTime?: string;
      createTime?: string;
    }

    type FindingList = Api.Common.PaginatingQueryRecord<Finding>;
    type ContractList = Api.Common.PaginatingQueryRecord<DataContract>;
    type FormList = Api.Common.PaginatingQueryRecord<ComplianceForm>;
    type TaskList = Api.Common.PaginatingQueryRecord<ComplianceTask>;
  }
}
