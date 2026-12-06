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

export function showErrorMsg(state: RequestInstanceState | undefined, message: string, options?: MessageOptions) {
  const safeMsg = message?.trim();
  if (!safeMsg) return;

  if (!state) {
    window.$message?.error(safeMsg, options);
    return;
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

    window.$message?.error(safeMsg, options);
  }
}
