import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { BACKEND_ERROR_CODE, REQUEST_CANCELED_CODE, createFlatRequest } from '@sa/axios';
import { useAuthStore } from '@/store/modules/auth';
import { clearAuthStorage } from '@/store/modules/auth/shared';
import { localStg, sessionStg } from '@/utils/storage';
import { getServiceBaseURL } from '@/utils/service';
import { decryptBase64, decryptWithAes, encryptBase64, encryptWithAes, generateAesKey } from '@/utils/crypto';
import { decrypt, encrypt } from '@/utils/jsencrypt';
import {
  extractRequestErrorMessage,
  getAuthorization,
  handleExpiredRequest,
  markRequestErrorNotified,
  showErrorMsg
} from './shared';
import type { RequestInstanceState } from './type';

const encryptHeader = import.meta.env.VITE_HEADER_FLAG || 'encrypt-key';
const isHttpProxy = import.meta.env.DEV && import.meta.env.VITE_HTTP_PROXY === 'Y';
const { baseURL } = getServiceBaseURL(import.meta.env, isHttpProxy);

/** 独立会话失效处理锁（避免重复跳转或永久死锁） */
let isHandlingAuthExpired = false;

/**
 * 统一会话过期处理：立即清理本地凭证、取消在途请求、显式弹出提示并跳转至登录页
 * （同时供 Axios 拦截器与 fetch 二进制下载共用）
 */
export async function notifySessionExpired(message = '登录状态已过期，请重新登录') {
  const authStore = useAuthStore();

  clearAuthStorage();
  request.cancelAllRequest();

  if (isHandlingAuthExpired) {
    return;
  }

  const isOnLoginPage = window.location.pathname?.startsWith('/login');
  isHandlingAuthExpired = true;

  try {
    if (!isOnLoginPage) {
      window.$message?.warning(message, { duration: 3500 });
    }
    await authStore.resetStore();
    if (!window.location.pathname?.startsWith('/login')) {
      const redirect = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      window.location.assign(`/login?redirect=${redirect}`);
    }
  } finally {
    isHandlingAuthExpired = false;
  }
}

async function handleSessionExpired(_options: { preferModal: boolean; wasLoggedIn: boolean }) {
  await notifySessionExpired('登录状态已过期，请重新登录');
}

export const request = createFlatRequest(
  {
    baseURL,
    'axios-retry': {
      retries: 0
    }
  },
  {
    defaultState: {
      errMsgStack: [],
      refreshTokenPromise: null
    } as RequestInstanceState,
    transform(response: AxiosResponse<App.Service.Response<any>>) {
      // 二进制数据则直接返回
      if (response.request.responseType === 'blob' || response.request.responseType === 'arraybuffer') {
        return response.data;
      }

      if (response.data.rows) {
        return response.data;
      }

      return response.data.data;
    },
    async onRequest(config) {
      const isToken = config.headers?.isToken === false;
      // set token
      const token = localStg.get('token');
      if (token && !isToken) {
        const Authorization = getAuthorization();
        Object.assign(config.headers, { Authorization });
      }

      // 客户端 ID
      config.headers.Clientid = import.meta.env.VITE_APP_CLIENT_ID;
      // 对应国际化资源文件后缀
      config.headers['Content-Language'] = (localStg.get('lang') || 'zh-CN').replace('-', '_');

      handleRepeatSubmit(config);

      handleEncrypt(config);

      // FormData数据去请求头Content-Type
      if (config.data instanceof FormData) {
        delete config.headers['Content-Type'];
      }

      return config;
    },
    isBackendSuccess(response) {
      // when the backend response code is "0000"(default), it means the request is success
      // to change this logic by yourself, you can modify the `VITE_SERVICE_SUCCESS_CODE` in `.env` file
      if (import.meta.env.VITE_APP_ENCRYPT === 'Y' && response.headers[encryptHeader]) {
        const keyStr = response.headers[encryptHeader];
        const data = String(response.data);
        const base64Str = decrypt(keyStr);
        const aesKey = decryptBase64(base64Str.toString());
        const decryptData = decryptWithAes(data, aesKey);
        response.data = JSON.parse(decryptData);
      }
      const rawData: unknown = response.data;
      if (typeof rawData === 'string' && rawData.trim().startsWith('{')) {
        try {
          response.data = JSON.parse(rawData);
        } catch {
          return false;
        }
      }
      return String(response.data?.code) === import.meta.env.VITE_SERVICE_SUCCESS_CODE;
    },
    async onBackendFail(response, instance) {
      const responseCode = String(response.data?.code ?? '');
      const wasLoggedIn = Boolean(localStg.get('token'));

      const logoutCodes = import.meta.env.VITE_SERVICE_LOGOUT_CODES?.split(',') || [];
      const modalLogoutCodes = import.meta.env.VITE_SERVICE_MODAL_LOGOUT_CODES?.split(',') || [];

      if (modalLogoutCodes.includes(responseCode)) {
        await handleSessionExpired({ preferModal: true, wasLoggedIn });
        return null;
      }

      if (logoutCodes.includes(responseCode)) {
        await handleSessionExpired({ preferModal: false, wasLoggedIn });
        return null;
      }

      // 业务码 403（Sa-Token 权限拒绝，HTTP 200 + code=403）：直接在响应失败钩子显式弹出可关闭提示
      if (responseCode === '403') {
        const msg =
          typeof response.data?.msg === 'string' && response.data.msg.trim()
            ? response.data.msg.trim()
            : '没有访问权限，请联系管理员授权';
        showErrorMsg(request.state, msg, {
          duration: 6000,
          closable: true,
          keepAliveOnHover: true
        });
        return null;
      }

      // when the backend response code is in `expiredTokenCodes`, it means the token is expired, and refresh token
      // the api `refreshToken` can not return error code in `expiredTokenCodes`, otherwise it will be a dead loop, should return `logoutCodes` or `modalLogoutCodes`
      const expiredTokenCodes = import.meta.env.VITE_SERVICE_EXPIRED_TOKEN_CODES?.split(',') || [];
      if (expiredTokenCodes.includes(responseCode)) {
        const success = await handleExpiredRequest(request.state);
        if (success) {
          const Authorization = getAuthorization();
          Object.assign(response.config.headers, { Authorization });

          return instance.request(response.config) as Promise<AxiosResponse>;
        }
      }

      return null;
    },
    async onError(error) {
      // when the request is fail, you can show error message
      if (error.code === REQUEST_CANCELED_CODE) {
        return;
      }

      // 兼容网关或服务端直接返回真实 HTTP 401 的场景
      if (error.response?.status === 401) {
        const wasLoggedIn = Boolean(localStg.get('token'));
        await handleSessionExpired({ preferModal: true, wasLoggedIn });
        return;
      }

      const responseData = error.response?.data as { code?: number | string; msg?: string } | undefined;
      const backendErrorCode = String(responseData?.code ?? '');
      const backendMessage = typeof responseData?.msg === 'string' ? responseData.msg.trim() : '';

      let message = backendMessage || error.message;

      // 兼容网关或服务端直接返回真实 HTTP 403 的场景
      if (error.response?.status === 403) {
        if (
          showErrorMsg(request.state, backendMessage || '没有访问权限，请联系管理员授权', {
            duration: 6000,
            closable: true,
            keepAliveOnHover: true
          })
        ) {
          markRequestErrorNotified(error);
        }
        return;
      }

      // 业务码 403 已在 onBackendFail 显式提示，避免重复弹窗
      if (error.code === BACKEND_ERROR_CODE && backendErrorCode === '403') {
        markRequestErrorNotified(error);
        return;
      }

      if (error.code === BACKEND_ERROR_CODE) {
        message = backendMessage || extractRequestErrorMessage(error, message);
      }

      const logoutCodes = import.meta.env.VITE_SERVICE_LOGOUT_CODES?.split(',') || [];
      const modalLogoutCodes = import.meta.env.VITE_SERVICE_MODAL_LOGOUT_CODES?.split(',') || [];
      if (logoutCodes.includes(backendErrorCode) || modalLogoutCodes.includes(backendErrorCode)) {
        return;
      }

      // when the token is expired, refresh token and retry request, so no need to show error message
      const expiredTokenCodes = import.meta.env.VITE_SERVICE_EXPIRED_TOKEN_CODES?.split(',') || [];
      if (expiredTokenCodes.includes(backendErrorCode)) {
        return;
      }

      if (
        showErrorMsg(request.state, message, {
          duration: 5000,
          closable: true,
          keepAliveOnHover: true
        })
      ) {
        markRequestErrorNotified(error);
      }
    }
  }
);

function handleRepeatSubmit(config: InternalAxiosRequestConfig) {
  // 是否需要防止数据重复提交
  const isRepeatSubmit = config.headers?.repeatSubmit === false;

  if (!isRepeatSubmit && (config.method === 'post' || config.method === 'put')) {
    const requestObj = {
      url: config.url!,
      data: typeof config.data === 'object' ? JSON.stringify(config.data) : config.data,
      time: new Date().getTime()
    };
    const sessionObj = sessionStg.get('sessionObj');
    if (!sessionObj) {
      sessionStg.set('sessionObj', requestObj);
    } else {
      const s_url = sessionObj.url; // 请求地址
      const s_data = sessionObj.data; // 请求数据
      const s_time = sessionObj.time; // 请求时间
      const interval = 500; // 间隔时间(ms)，小于此时间视为重复提交
      if (s_data === requestObj.data && requestObj.time - s_time < interval && s_url === requestObj.url) {
        const message = '数据正在处理，请勿重复提交';
        // eslint-disable-next-line no-console
        console.warn(`[${s_url}]: ${message}`);
        throw new Error(message);
      }
      sessionStg.set('sessionObj', requestObj);
    }
  }
}

function handleEncrypt(config: InternalAxiosRequestConfig) {
  // 是否需要加密
  const isEncrypt = config.headers?.isEncrypt === 'true';

  if (import.meta.env.VITE_APP_ENCRYPT === 'Y') {
    // 当开启参数加密
    if (isEncrypt && (config.method === 'post' || config.method === 'put')) {
      // 生成一个 AES 密钥
      const aesKey = generateAesKey();
      config.headers[encryptHeader] = encrypt(encryptBase64(aesKey));
      config.data =
        typeof config.data === 'object'
          ? encryptWithAes(JSON.stringify(config.data), aesKey)
          : encryptWithAes(config.data, aesKey);
    }
  }
}
