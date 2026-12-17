import type { MessageOptions } from 'naive-ui';
import { useAuthStore } from '@/store/modules/auth';
import { localStg } from '@/utils/storage';
import type { RequestInstanceState } from './type';

export function getAuthorization() {
  const token = localStg.get('token');
  const Authorization = token ? `Bearer ${token}` : null;

  return Authorization;
}

/** refresh token */
async function handleRefreshToken() {
  const { resetStore } = useAuthStore();

  // const rToken = localStg.get('refreshToken') || '';
  // const { error, data } = await fetchRefreshToken(rToken);
  // if (!error) {
  //   localStg.set('token', data.token);
  //   localStg.set('refreshToken', data.refreshToken);
  //   return true;
  // }

  resetStore();

  return false;
}

export async function handleExpiredRequest(state: RequestInstanceState) {
  if (!state.refreshTokenPromise) {
    state.refreshTokenPromise = handleRefreshToken();
  }

  const success = await state.refreshTokenPromise;

  setTimeout(() => {
    state.refreshTokenPromise = null;
  }, 1000);

  return success;
}

const notifiedRequestErrors = new WeakSet<object>();

export function markRequestErrorNotified(error: unknown) {
  if (error && typeof error === 'object') {
    notifiedRequestErrors.add(error);
  }
}

export function isRequestErrorNotified(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && notifiedRequestErrors.has(error));
}

export function extractRequestErrorMessage(error: unknown, fallback = '操作失败，请稍后重试'): string {
  if (!error) return fallback;
  if (typeof error === 'string') {
    const trimmed = error.trim();
    return trimmed || fallback;
  }
  if (typeof error === 'object') {
    const errObj = error as {
      message?: unknown;
      response?: { data?: { msg?: unknown; message?: unknown } | string };
    };
    const respData = errObj.response?.data;
    if (respData && typeof respData === 'object') {
      const backendMsg = typeof respData.msg === 'string' ? respData.msg.trim() : '';
      if (backendMsg) return backendMsg;
      const altMsg = typeof respData.message === 'string' ? respData.message.trim() : '';
      if (altMsg) return altMsg;
    } else if (typeof respData === 'string' && respData.trim()) {
      try {
        const parsed = JSON.parse(respData) as { msg?: unknown; message?: unknown };
        if (typeof parsed.msg === 'string' && parsed.msg.trim()) return parsed.msg.trim();
        if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
      } catch {
        // 非 JSON 字符串忽略并回落至 error.message
      }
    }
    const rawMsg = typeof errObj.message === 'string' ? errObj.message.trim() : '';
    if (rawMsg && rawMsg !== 'the backend request error') {
      return rawMsg;
    }
  }
  return fallback;
}

export function showErrorMsg(
  state: RequestInstanceState | undefined,
  message: string,
  options?: MessageOptions
): boolean {
  const safeMsg = message?.trim();
  if (!safeMsg || !window.$message?.error) return false;

  if (!state) {
    window.$message.error(safeMsg, options);
    return true;
  }

  if (!state.errMsgStack?.length) {
    state.errMsgStack = [];
  }

  const isExist = state.errMsgStack.includes(safeMsg);

  if (!isExist) {
    state.errMsgStack.push(safeMsg);

    // 仅对 800ms 内的并发同源报错去重，避免用户主动二次点击时被 5 秒长去重窗静默吞错
    setTimeout(() => {
      state.errMsgStack = state.errMsgStack.filter(msg => msg !== safeMsg);
    }, 800);

    window.$message.error(safeMsg, options);
  }
  return true;
}
