declare namespace Api {
  namespace GovernanceReconcile {
    type BizDomain = 'ALL' | 'INTEGRATION' | 'PROCESSING';
    type ReconcileStage = 'INGEST' | 'STANDARD';
    type ReconcileMethod = 'IMMEDIATE' | 'SCHEDULED' | 'INVENTORY';
    type BillStatus = 'UNRECONCILED' | 'MATCHED' | 'FAILED' | 'WRITTEN_OFF' | 'SUPERSEDED';

    interface OwnerOption {
      bizDomain: 'INTEGRATION' | 'PROCESSING';
      ownerId: CommonType.IdType;
      ownerCode: string;
      ownerName: string;
      sourceTable: string;
      targetTable: string;
    }

    interface SummaryBucket {
      totalBills: number;
      writtenOffCount: number;
      matchedCount: number;
      failedCount: number;
      supersededCount: number;
      unreconciledCount: number;
      passRate: number;
      avgLatencyMs: number;
      totalProviderRows: number;
      totalAccepterRows: number;
      totalDedupRows: number;
      totalProblemRows: number;
      totalFilteredRows: number;
    }

    interface UnifiedSummary extends SummaryBucket {
      integrationBills?: number;
      processingBills?: number;
      integrationFailedCount?: number;
      processingFailedCount?: number;
      integrationSummary?: SummaryBucket;
      processingSummary?: SummaryBucket;
    }

    interface ReconcileBill {
      billId: CommonType.IdType;
      ruleId?: CommonType.IdType;
      bizDomain: 'INTEGRATION' | 'PROCESSING' | string;
      jobId?: CommonType.IdType;
      procTaskId?: CommonType.IdType;
      instanceId?: CommonType.IdType;
      stage: ReconcileStage | string;
      providerBillNo: string;
      accepterBillNo: string;
      providerCode: string;
      accepterCode: string;
      resourceCode: string;
      sourceName: string;
      sourceType: string;
      sourceLocation: string;
      targetLocation: string;
      providerCount: number;
      accepterCount: number;
      dedupCount: number;
      problemCount: number;
      filteredCount: number;
      diffCount: number;
      providerSizeMb: number;
      accepterSizeMb: number;
      providerFingerprint: string;
      accepterFingerprint: string;
      fingerprintType: string;
      startRecordId: string;
      endRecordId: string;
      reconcileCondition: string;
      reconcileMethod: string;
      billType: string;
      billStatus: BillStatus | string;
      diffCategory: string;
      prevFailBillNo: string;
      upstreamBillNo: string;
      providerSendTime?: string;
      accepterRecvTime?: string;
      reconcileTime?: string;
      reconcileLatencyMs: number;
      resendCount: number;
      exceptionCount: number;
      writeOffCount: number;
      writeOffTime?: string;
      writeOffBy?: string;
      resultDesc: string;
      providerAdmin?: string;
      providerPhone?: string;
      accepterAdmin?: string;
      accepterPhone?: string;
      ownerId?: CommonType.IdType;
      ownerCode?: string;
      ownerName?: string;
      routePath?: string;
      routeQuery?: Record<string, string>;
    }

    interface ReconcileBillPage {
      total: number;
      rows: ReconcileBill[];
    }

    interface ReconcileRule {
      ruleId?: CommonType.IdType;
      bizDomain: 'INTEGRATION' | 'PROCESSING';
      jobId?: CommonType.IdType;
      procTaskId?: CommonType.IdType;
      ownerId?: CommonType.IdType;
      ownerCode?: string;
      ownerName?: string;
      sourceTable?: string;
      targetTable?: string;
      ruleName: string;
      reconcileStage: string;
      reconcileMethod: string;
      checkCount: string;
      checkSize: string;
      checkFingerprint: string;
      fingerprintAlgo: string;
      fingerprintColumns: string;
      pkColumn: string;
      dedupTableName: string;
      problemTableName: string;
      toleranceCount: number;
      toleranceRatio: number;
      autoWriteOff: string;
      autoResendEnabled: string;
      maxResendTimes: number;
      inventoryCron?: string;
      providerAdmin: string;
      providerPhone: string;
      accepterAdmin: string;
      accepterPhone: string;
      enabled: string;
      remark: string;
    }

    interface ReconcileDiffLog {
      logId: CommonType.IdType;
      billId: CommonType.IdType;
      logType: string;
      diffKeySummary: string;
      sampleDiffPksJson: string[];
      triggeredInstanceId?: CommonType.IdType;
      operatorName: string;
      detailMsg: string;
      occurTime: string;
    }

    interface BillChain {
      current: ReconcileBill;
      upstreamBill?: ReconcileBill | null;
      downstreamBills: ReconcileBill[];
      resendHistory: ReconcileBill[];
      supersededBy: ReconcileBill[];
    }

    interface ProblemRecordRow {
      sourceTableId: string;
      sourceTablePath: string;
      originalData: string;
      validationErrors: string;
      createTime: string;
    }

    interface ProblemRecordsPage {
      rows: ProblemRecordRow[];
      total: number;
      supported: boolean;
      problemTable?: string;
      batchNo?: string;
      warning?: string;
    }
  }
}
