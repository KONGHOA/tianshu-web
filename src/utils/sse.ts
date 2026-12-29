import { watch } from 'vue';
import { useEventSource } from '@vueuse/core';
import { useIntegrationTelemetryStore } from '@/store/modules/integration-telemetry';
import { useNoticeStore } from '@/store/modules/notice';
import { $t } from '@/locales';
import { formatNoticeTime, mapSeverityToNoticeType, parseSsePayload } from './sse-message';
import { localStg } from './storage';

/**
 * 初始化 SSE
 *
 * @param url - SSE 地址
 */
export const initSSE = (url: string) => {
  const token = localStg.get('token');
  if (import.meta.env.VITE_APP_SSE === 'N' || !token) {
    return;
  }
  const sseUrl = `${url}?Authorization=Bearer ${token}&clientid=${import.meta.env.VITE_APP_CLIENT_ID}`;
  const { data, error } = useEventSource(sseUrl, [], {
    autoReconnect: {
      retries: 5,
      delay: 5000,
      onFailed() {
        // eslint-disable-next-line no-console
        console.warn('Failed to connect to SSE after 5 attempts.');
      }
    }
  });

  watch(error, () => {
    if (!error.value || error.value?.isTrusted) {
      return;
    }
    // eslint-disable-next-line no-console
    console.error('SSE connection error:\n', error.value);
    error.value = null;
  });

  watch(data, () => {
    if (!data.value) return;

    const parsed = parseSsePayload(data.value, key => $t(key as App.I18n.I18nKey));
    data.value = null;

    if (parsed.kind === 'telemetry') {
      const telemetryStore = useIntegrationTelemetryStore();
      if (parsed.topic === 'int_heartbeat') {
        telemetryStore.pushHeartbeat(parsed.payload);
      } else if (parsed.topic === 'int_metrics') {
        telemetryStore.pushMetrics(parsed.payload);
      } else if (parsed.topic === 'int_log') {
        telemetryStore.pushLog(parsed.payload);
      } else if (parsed.topic === 'proc_theme_dag') {
        window.dispatchEvent(new CustomEvent('tianshu:theme-dag-event', { detail: parsed.payload }));
      }
      return;
    }

    const now = formatNoticeTime();
    if (parsed.kind === 'alert') {
      useNoticeStore().addNotice({
        eventId: parsed.eventId,
        title: parsed.title,
        message: parsed.content,
        severity: parsed.severity,
        category: parsed.category,
        jobId: parsed.jobId,
        read: false,
        time: now
      });
      window.$notification?.create({
        title: parsed.title,
        content: parsed.content,
        type: mapSeverityToNoticeType(parsed.severity),
        duration: parsed.severity === 'CRITICAL' ? 6000 : 4000
      });
      return;
    }

    useNoticeStore().addNotice({
      message: parsed.content,
      read: false,
      time: now
    });
    window.$notification?.create({
      title: '消息',
      content: parsed.content,
      type: 'success',
      duration: 3000
    });
  });
};
