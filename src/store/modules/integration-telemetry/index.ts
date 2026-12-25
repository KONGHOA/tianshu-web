import { reactive, ref } from 'vue';
import { defineStore } from 'pinia';
import { SetupStoreId } from '@/enum';

const MAX_TRACKED_INSTANCES = 20;
const MAX_LOGS_PER_INSTANCE = 200;

function trimInstanceMap<T>(record: Record<string, T>) {
  const keys = Object.keys(record);
  if (keys.length <= MAX_TRACKED_INSTANCES) return;
  const overflow = keys.length - MAX_TRACKED_INSTANCES;
  for (let i = 0; i < overflow; i += 1) {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete record[keys[i]];
  }
}

function resolveInstanceKey(payload: Record<string, unknown>): string {
  const raw = payload.instanceId ?? payload.jobId ?? 'global';
  return String(raw);
}

/**
 * 数据集成运维遥测实时流（心跳/吞吐指标/日志片段）
 * 与用户通知中心物理隔离，防止运维遥测污染顶栏通知铃铛
 */
export const useIntegrationTelemetryStore = defineStore(SetupStoreId.IntegrationTelemetry, () => {
  const latestHeartbeat = ref<Record<string, unknown> | null>(null);
  const metricsByInstance = reactive<Record<string, Record<string, unknown>>>({});
  const logsByInstance = reactive<Record<string, string[]>>({});

  function pushHeartbeat(payload: Record<string, unknown>) {
    latestHeartbeat.value = payload;
  }

  function pushMetrics(payload: Record<string, unknown>) {
    const key = resolveInstanceKey(payload);
    metricsByInstance[key] = payload;
    trimInstanceMap(metricsByInstance);
  }

  function pushLog(payload: Record<string, unknown>) {
    const key = resolveInstanceKey(payload);
    const chunk = String(payload.chunk ?? payload.content ?? payload.message ?? '');
    if (!chunk) return;
    if (!logsByInstance[key]) {
      logsByInstance[key] = [];
      trimInstanceMap(logsByInstance);
    }
    const list = logsByInstance[key];
    list.push(chunk);
    if (list.length > MAX_LOGS_PER_INSTANCE) {
      list.splice(0, list.length - MAX_LOGS_PER_INSTANCE);
    }
  }

  function clearAll() {
    latestHeartbeat.value = null;
    Object.keys(metricsByInstance).forEach(k => {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete metricsByInstance[k];
    });
    Object.keys(logsByInstance).forEach(k => {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete logsByInstance[k];
    });
  }

  return {
    latestHeartbeat,
    metricsByInstance,
    logsByInstance,
    pushHeartbeat,
    pushMetrics,
    pushLog,
    clearAll
  };
});
