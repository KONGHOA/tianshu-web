export interface CompactAttentionInputItem {
  id: string;
  severity: 'P0' | 'P1' | 'P2';
  category: string;
  badge: string;
  targetName: string;
  targetCode?: string;
  metricFact: string;
  detail?: string;
  actionType: string;
  refId?: string | number | null;
  jobId?: string | number | null;
  occurredAt?: string;
}

export interface CompactAttentionResult {
  items: CompactAttentionInputItem[];
  totalBeforeLimit: number;
  collapsedChannelCount: number;
  collapsedClusterCount: number;
  dedupedAlertCount: number;
}

function toIdKey(id: string | number | null | undefined): string {
  return id === null || id === undefined ? '' : String(id);
}

/**
 * 接入总览待处置队列收敛与去重：
 * 1. 将刷屏的多条通道断连（CHANNEL_DOWN）与引擎异常（CLUSTER_DOWN）各自折叠为最多 1 条汇总入口，跳转至统一运维/引擎页排查；
 * 2. 若某任务已存在对账差异（RECONCILE_FAILED）或任务失败（JOB_FAILED），剔除同任务的重复运维告警（ALERT_OPEN），避免一因两报；
 * 3. 业务异常优先（结构门禁 > 任务失败 > 对账差异 > 其余告警 > 通道汇总），最多展示 maxItems 条确保一屏展示。
 */
export function compactOverviewAttentionItems(
  rawItems: CompactAttentionInputItem[],
  maxItems = 5
): CompactAttentionResult {
  const channelItems: CompactAttentionInputItem[] = [];
  const clusterItems: CompactAttentionInputItem[] = [];
  const businessItems: CompactAttentionInputItem[] = [];
  const alertItems: CompactAttentionInputItem[] = [];

  for (const item of rawItems || []) {
    if (item.category === 'CHANNEL_DOWN') {
      channelItems.push(item);
    } else if (item.category === 'CLUSTER_DOWN') {
      clusterItems.push(item);
    } else if (item.category === 'ALERT_OPEN') {
      alertItems.push(item);
    } else {
      businessItems.push(item);
    }
  }

  // 收集已由任务失败或对账差异覆盖的 jobId，避免同因重复告警
  const coveredJobIds = new Set<string>();
  for (const b of businessItems) {
    if (b.category === 'RECONCILE_FAILED' || b.category === 'JOB_FAILED') {
      const jk = toIdKey(b.jobId);
      if (jk) coveredJobIds.add(jk);
    }
  }

  const keptAlerts: CompactAttentionInputItem[] = [];
  let dedupedAlertCount = 0;
  for (const a of alertItems) {
    const jk = toIdKey(a.jobId);
    const isSameCauseReconcileOrFail =
      Boolean(jk) && coveredJobIds.has(jk) && /对账|失败|异常/.test(`${a.targetName} ${a.detail || ''}`);
    if (isSameCauseReconcileOrFail) {
      dedupedAlertCount += 1;
      continue;
    }
    keptAlerts.push(a);
  }

  const collapsedSummaries: CompactAttentionInputItem[] = [];
  if (clusterItems.length > 0) {
    const names = clusterItems
      .map(c => c.targetName)
      .slice(0, 3)
      .join('、');
    collapsedSummaries.push({
      id: 'summary:clusters',
      severity: 'P0',
      category: 'CLUSTER_SUMMARY',
      badge: '引擎异常',
      targetName: `${clusterItems.length} 个计算/调度引擎异常`,
      metricFact: '前往引擎监控排查',
      detail: names,
      actionType: 'OPEN_ENGINE_MONITOR',
      occurredAt: clusterItems[0].occurredAt
    });
  }
  if (channelItems.length > 0) {
    const preview = channelItems
      .map(c => c.targetName)
      .slice(0, 4)
      .join('、');
    const suffix = channelItems.length > 4 ? ` 等 ${channelItems.length} 路` : '';
    collapsedSummaries.push({
      id: 'summary:channels',
      severity: 'P2',
      category: 'CHANNEL_SUMMARY',
      badge: '源通道',
      targetName: `${channelItems.length} 路数据源通道探活异常`,
      metricFact: '已在运维中心统一监控',
      detail: `${preview}${suffix}`,
      actionType: 'OPEN_CHANNEL_PROBES',
      occurredAt: channelItems[0].occurredAt
    });
  }

  // 排序权重：结构门禁(0) > 引擎异常汇总(1) > 任务失败(2) > 对账差异(3) > 其余告警(4) > 源通道汇总(5)
  const categoryRank = (cat: string): number => {
    if (cat === 'SCHEMA_GATE') return 0;
    if (cat === 'CLUSTER_SUMMARY') return 1;
    if (cat === 'JOB_FAILED') return 2;
    if (cat === 'RECONCILE_FAILED') return 3;
    if (cat === 'ALERT_OPEN') return 4;
    return 5;
  };

  const merged = [...businessItems, ...keptAlerts, ...collapsedSummaries].sort(
    (a, b) => categoryRank(a.category) - categoryRank(b.category)
  );

  return {
    items: merged.slice(0, Math.max(1, maxItems)),
    totalBeforeLimit: merged.length,
    collapsedChannelCount: channelItems.length,
    collapsedClusterCount: clusterItems.length,
    dedupedAlertCount
  };
}
