import { notifySessionExpired, request } from '@/service/request';
import { getServiceBaseURL } from '@/utils/service';
import { localStg } from '@/utils/storage';

function getApiBaseUrl(): string {
  const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
  return getServiceBaseURL(import.meta.env, isHttpProxy).baseURL;
}

export function fetchUnifiedReconcileSummary(params?: {
  bizDomain?: Api.GovernanceReconcile.BizDomain;
  stage?: string;
}) {
  return request<Api.GovernanceReconcile.UnifiedSummary>({
    url: '/governance/reconcile/summary',
    method: 'get',
    params
  });
}

export function fetchUnifiedReconcileOwners(bizDomain: Api.GovernanceReconcile.BizDomain = 'ALL') {
  return request<Api.GovernanceReconcile.OwnerOption[]>({
    url: '/governance/reconcile/owners',
    method: 'get',
    params: { bizDomain }
  });
}

export function fetchUnifiedReconcileBillPage(params?: {
  bizDomain?: Api.GovernanceReconcile.BizDomain;
  stage?: string;
  billStatus?: string;
  ownerId?: CommonType.IdType;
  keyword?: string;
  upstreamBillNo?: string;
  pageNum?: number;
  pageSize?: number;
}) {
  return request<Api.GovernanceReconcile.ReconcileBillPage>({
    url: '/governance/reconcile/bills',
    method: 'get',
    params
  });
}

export function fetchUnifiedReconcileLogs(billId: CommonType.IdType) {
  return request<Api.GovernanceReconcile.ReconcileDiffLog[]>({
    url: `/governance/reconcile/bill/${billId}/logs`,
    method: 'get'
  });
}

export function fetchUnifiedReconcileChain(billId: CommonType.IdType) {
  return request<Api.GovernanceReconcile.BillChain>({
    url: `/governance/reconcile/bill/${billId}/chain`,
    method: 'get'
  });
}

export function fetchUnifiedReconcileProblems(
  billId: CommonType.IdType,
  params?: { pageNum?: number; pageSize?: number }
) {
  return request<Api.GovernanceReconcile.ProblemRecordsPage>({
    url: `/governance/reconcile/bill/${billId}/problems`,
    method: 'get',
    params
  });
}

export function fetchExecuteUnifiedReconcile(data: {
  bizDomain: 'INTEGRATION' | 'PROCESSING';
  ownerId: CommonType.IdType;
  stage?: string;
  method?: string;
  condition?: string;
  dedupCount?: number | null;
  problemCount?: number | null;
}) {
  return request<Api.GovernanceReconcile.ReconcileBill>({
    url: '/governance/reconcile/execute',
    method: 'post',
    data
  });
}

export function fetchResendUnifiedReconcileBill(billId: CommonType.IdType, reason?: string) {
  return request<{
    billId: CommonType.IdType;
    bizDomain: string;
    triggeredInstanceId?: CommonType.IdType;
    message: string;
  }>({
    url: `/governance/reconcile/bill/${billId}/resend`,
    method: 'post',
    data: { reason }
  });
}

export function fetchWriteOffUnifiedReconcileBill(billId: CommonType.IdType, opinion?: string) {
  return request<Api.GovernanceReconcile.ReconcileBill>({
    url: `/governance/reconcile/bill/${billId}/write-off`,
    method: 'post',
    data: { opinion }
  });
}

export function fetchUnifiedReconcileRules(params?: {
  bizDomain?: Api.GovernanceReconcile.BizDomain;
  ownerId?: CommonType.IdType;
  stage?: string;
}) {
  return request<Api.GovernanceReconcile.ReconcileRule[]>({
    url: '/governance/reconcile/rules',
    method: 'get',
    params
  });
}

export function fetchSaveUnifiedReconcileRule(data: Partial<Api.GovernanceReconcile.ReconcileRule>) {
  return request<Api.GovernanceReconcile.ReconcileRule>({
    url: '/governance/reconcile/rules',
    method: 'post',
    data
  });
}

export function fetchDeleteUnifiedReconcileRule(ruleId: CommonType.IdType) {
  return request<void>({
    url: `/governance/reconcile/rules/${ruleId}`,
    method: 'delete'
  });
}

/**
 * 下载统一对账台账或标准报文（csv / json / xml）
 */
export async function exportUnifiedReconcileFile(
  params: {
    bizDomain?: Api.GovernanceReconcile.BizDomain;
    stage?: string;
    billStatus?: string;
    ownerId?: CommonType.IdType;
    keyword?: string;
  },
  format: 'csv' | 'json' | 'xml' = 'csv'
): Promise<void> {
  const qs = new URLSearchParams();
  qs.set('format', format);
  if (params.bizDomain) qs.set('bizDomain', params.bizDomain);
  if (params.stage) qs.set('stage', params.stage);
  if (params.billStatus) qs.set('billStatus', params.billStatus);
  if (params.ownerId !== undefined && params.ownerId !== null && params.ownerId !== '') {
    qs.set('ownerId', String(params.ownerId));
  }
  if (params.keyword) qs.set('keyword', params.keyword);

  const baseURL = getApiBaseUrl();
  const res = await fetch(`${baseURL}/governance/reconcile/export?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${localStg.get('token')}`,
      Clientid: import.meta.env.VITE_APP_CLIENT_ID!
    }
  });
  if (res.status === 401) {
    await notifySessionExpired();
    throw new Error('登录状态已过期，请重新登录');
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || (format !== 'json' && contentType.includes('application/json'))) {
    let msg = `导出失败 (HTTP ${res.status})`;
    try {
      const text = await res.text();
      const json = JSON.parse(text) as { msg?: string };
      if (json?.msg) msg = json.msg;
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `数据对账台账_${stamp}.${format}`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}
