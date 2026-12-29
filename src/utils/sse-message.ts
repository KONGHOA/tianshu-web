export type NoticeSeverity = 'CRITICAL' | 'WARN' | 'INFO';

export type TelemetryTopic = 'int_heartbeat' | 'int_metrics' | 'int_log' | 'proc_theme_dag';

export type ParsedSseMessage =
  | {
      kind: 'alert';
      topic: string;
      eventId?: string | number;
      category?: string;
      severity: NoticeSeverity;
      jobId?: string | number | null;
      title: string;
      content: string;
    }
  | {
      kind: 'telemetry';
      topic: TelemetryTopic;
      payload: Record<string, unknown>;
    }
  | {
      kind: 'plain';
      content: string;
    };

const TELEMETRY_TOPICS = new Set<string>(['int_heartbeat', 'int_metrics', 'int_log', 'proc_theme_dag']);

const ALERT_CATEGORY_LABEL: Record<string, string> = {
  CHANNEL_DOWN: '通道断连',
  STREAM_ANOMALY: '实时流异常',
  BATCH_DELAY: '批处理异常',
  RECONCILE_FAIL: '数据对账失败',
  RECONCILE_FAILED: '数据对账失败',
  QUALITY_BREACH: '异常脏码超阈',
  BACKLOG_HIGH: '数据积压超阈',
  JOB_FAILED: '作业执行失败',
  SCHEMA_GATE: '表结构门禁'
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * 统一通知时间戳格式：YYYY-MM-DD HH:mm:ss（如 2026-12-06 08:58:02）
 */
export function formatNoticeTime(input: Date | string = new Date()): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const match = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{1,2}):(\d{1,2})$/);
    if (match) {
      return `${match[1]}-${pad2(Number(match[2]))}-${pad2(Number(match[3]))} ${pad2(Number(match[4]))}:${pad2(Number(match[5]))}:${pad2(Number(match[6]))}`;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return trimmed;
    }
    return formatNoticeTime(parsed);
  }
  return `${input.getFullYear()}-${pad2(input.getMonth() + 1)}-${pad2(input.getDate())} ${pad2(input.getHours())}:${pad2(input.getMinutes())}:${pad2(input.getSeconds())}`;
}

/**
 * 将告警分类英文枚举转为中文标签（如 CHANNEL_DOWN -> 通道断连）
 */
export function formatAlertCategoryLabel(category?: string): string {
  if (!category) return '';
  const key = category.trim().toUpperCase();
  return ALERT_CATEGORY_LABEL[key] ?? category.trim();
}

export function normalizeSeverity(raw: unknown): NoticeSeverity {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (s === 'CRITICAL' || s === 'ERROR' || s === 'HIGH' || s === 'FATAL') {
    return 'CRITICAL';
  }
  if (s === 'WARN' || s === 'WARNING' || s === 'MEDIUM') {
    return 'WARN';
  }
  return 'INFO';
}

export function mapSeverityToNoticeType(severity?: NoticeSeverity): 'error' | 'warning' | 'info' {
  if (severity === 'CRITICAL') return 'error';
  if (severity === 'WARN') return 'warning';
  return 'info';
}

/**
 * 解析服务端 SSE 消息体：
 * - int_heartbeat / int_metrics / int_log -> 运维遥测流（静默分流，不进入用户通知铃铛）
 * - int_alert 或结构化 title/content JSON -> 业务告警通知（提取标题、正文与告警级别）
 * - 普通纯文本 -> 保留原 [dict.xxx] 替换语义
 */
export function parseSsePayload(raw: string, translateDict?: (key: string) => string): ParsedSseMessage {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        const topic = typeof obj.topic === 'string' ? obj.topic.trim() : '';

        if (TELEMETRY_TOPICS.has(topic)) {
          return {
            kind: 'telemetry',
            topic: topic as TelemetryTopic,
            payload: obj
          };
        }

        const hasStructuredFields =
          topic === 'int_alert' ||
          (typeof obj.title === 'string' && (typeof obj.content === 'string' || typeof obj.message === 'string'));

        if (hasStructuredFields) {
          const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '系统告警';
          const bodyRaw = obj.content ?? obj.message;
          const content = typeof bodyRaw === 'string' && bodyRaw.trim() ? bodyRaw.trim() : title;
          const eventId = typeof obj.eventId === 'string' || typeof obj.eventId === 'number' ? obj.eventId : undefined;
          const category = typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : undefined;
          const jobId = typeof obj.jobId === 'string' || typeof obj.jobId === 'number' ? obj.jobId : null;

          return {
            kind: 'alert',
            topic: topic || 'system_notice',
            eventId,
            category,
            severity: normalizeSeverity(obj.severity),
            jobId,
            title,
            content
          };
        }
      }
    } catch {
      // 非合法 JSON，按普通文本通知降级处理
    }
  }

  let content = raw;
  const noticeType = content.match(/\[dict\.(.*?)\]/)?.[1];
  if (noticeType && translateDict) {
    content = content.replace(`dict.${noticeType}`, translateDict(`dict.${noticeType}`));
  }
  return {
    kind: 'plain',
    content
  };
}
