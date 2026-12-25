import { computed, ref } from 'vue';
import { useAuth } from '@/hooks/business/auth';
import { useAuthStore } from '@/store/modules/auth';

const STORAGE_PREFIX = 'tianshu_ops_view_scope_v1_';

function isValidScope(v: string | null | undefined): v is Api.TaskOps.ViewScope {
  return v === 'MINE' || v === 'DEPT' || v === 'ALL';
}

/**
 * 任务运维中心统一多用户视角状态管理（按 userId 记忆 + 受后端 maxAllowedScope 数据权限约束）
 */
export function useOpsViewScope() {
  const authStore = useAuthStore();

  const currentUserId = computed(() => authStore.userInfo.user?.userId ?? 'anon');
  const isSuperAdminGuess = computed(() => {
    const roles = authStore.userInfo.roles || [];
    const uid = authStore.userInfo.user?.userId;
    return String(uid) === '1' || roles.includes('superadmin') || roles.includes('admin');
  });

  function storageKey() {
    return `${STORAGE_PREFIX}${currentUserId.value}`;
  }

  function loadInitialScope(): Api.TaskOps.ViewScope {
    try {
      const saved = window.localStorage.getItem(storageKey());
      if (isValidScope(saved)) {
        return saved;
      }
    } catch {
      // 忽略存储受限环境
    }
    return isSuperAdminGuess.value ? 'ALL' : 'MINE';
  }

  const viewScope = ref<Api.TaskOps.ViewScope>(loadInitialScope());
  const maxAllowedScope = ref<Api.TaskOps.ViewScope>(isSuperAdminGuess.value ? 'ALL' : 'DEPT');

  const scopeOptions = computed<Array<{ label: string; value: Api.TaskOps.ViewScope }>>(() => {
    const opts: Array<{ label: string; value: Api.TaskOps.ViewScope }> = [{ label: '我负责的', value: 'MINE' }];
    if (maxAllowedScope.value === 'DEPT' || maxAllowedScope.value === 'ALL') {
      opts.push({ label: '本部门', value: 'DEPT' });
    }
    if (maxAllowedScope.value === 'ALL') {
      opts.push({ label: '全部', value: 'ALL' });
    }
    return opts;
  });

  function setViewScope(next: Api.TaskOps.ViewScope) {
    viewScope.value = next;
    try {
      window.localStorage.setItem(storageKey(), next);
    } catch {
      // ignore
    }
  }

  function syncScopeFromServer(resp?: {
    effectiveScope?: Api.TaskOps.ViewScope;
    maxAllowedScope?: Api.TaskOps.ViewScope;
  }) {
    if (!resp) return;
    if (resp.maxAllowedScope && isValidScope(resp.maxAllowedScope)) {
      maxAllowedScope.value = resp.maxAllowedScope;
    }
    if (resp.effectiveScope && isValidScope(resp.effectiveScope) && resp.effectiveScope !== viewScope.value) {
      viewScope.value = resp.effectiveScope;
    }
  }

  return {
    viewScope,
    maxAllowedScope,
    scopeOptions,
    setViewScope,
    syncScopeFromServer
  };
}

/**
 * 严格分域写权限守卫（零横向越权：接入与加工分别校验各自写权限码）
 */
export function useOpsPermissions() {
  const { hasAuth } = useAuth();

  const canIntControl = computed(() => hasAuth('integration:ops:control'));
  const canIntWatermark = computed(() => hasAuth('integration:ops:watermark'));
  const canIntAlert = computed(() => hasAuth('integration:ops:alert'));
  const canProcControl = computed(() => hasAuth('processing:ops:control'));
  const canProcToggle = computed(() => hasAuth('processing:ops:control') || hasAuth('processing:task:publish'));
  const canViewMonitorEngine = computed(() => hasAuth('monitor:engine:list'));

  function canControlDomain(domain?: string) {
    return domain === 'PROCESSING' ? canProcControl.value : canIntControl.value;
  }

  function canToggleDomain(domain?: string) {
    return domain === 'PROCESSING' ? canProcToggle.value : canIntControl.value;
  }

  function canResetWatermarkDomain(domain?: string) {
    return domain === 'PROCESSING' ? canProcControl.value : canIntWatermark.value;
  }

  function canHandleAlertDomain(domain?: string) {
    if (domain === 'PROCESSING') return canProcControl.value;
    if (domain === 'ALL') return canIntAlert.value && canProcControl.value;
    return canIntAlert.value;
  }

  return {
    canIntControl,
    canIntWatermark,
    canIntAlert,
    canProcControl,
    canProcToggle,
    canViewMonitorEngine,
    canControlDomain,
    canToggleDomain,
    canResetWatermarkDomain,
    canHandleAlertDomain
  };
}

export function formatOpsDateTime(val?: string | number | null): string {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatOpsShortTime(val?: string | number | null): string {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatOpsDuration(ms?: number | null): string {
  if (ms === undefined || ms === null || ms < 0) return '-';
  if (ms < 1000) return `${ms} ms`;
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${(ms / 1000).toFixed(1)} s`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return `${min}m ${remSec}s`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m`;
}

export function formatOpsCount(val?: number | null): string {
  if (val === undefined || val === null) return '0';
  return Number(val).toLocaleString('zh-CN');
}

export function getInstanceStatusMeta(status?: string): {
  type: 'success' | 'error' | 'warning' | 'info' | 'default';
  label: string;
  pulse?: boolean;
} {
  const s = (status || '').toUpperCase();
  const map: Record<
    string,
    { type: 'success' | 'error' | 'warning' | 'info' | 'default'; label: string; pulse?: boolean }
  > = {
    RUNNING: { type: 'info', label: '运行中', pulse: true },
    PENDING: { type: 'default', label: '排队中', pulse: true },
    SUCCESS: { type: 'success', label: '执行成功' },
    FAILED: { type: 'error', label: '执行失败' },
    CIRCUIT_BROKEN: { type: 'warning', label: '异常熔断' },
    PAUSED_SAVEPOINT: { type: 'warning', label: '断点暂停' },
    STOPPED: { type: 'default', label: '已停止' },
    CANCELLED: { type: 'default', label: '已取消' }
  };
  return map[s] || { type: 'default', label: status || '-' };
}

export function getTriggerLabel(trigger?: string): string {
  const t = (trigger || '').toUpperCase();
  if (t === 'SCHEDULE' || t === 'CRON') return '定时调度';
  if (t === 'COMPLEMENT' || t === 'BACKFILL') return '历史补数';
  if (t === 'MANUAL') return '手动触发';
  return trigger || '手动触发';
}
