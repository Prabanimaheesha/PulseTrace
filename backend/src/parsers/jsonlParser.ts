import type { UnifiedEvent } from '../types.js';
import { createUnknownEvent, normalizeSeverity, parseTimestampMs } from './utils.js';

function pickFirst(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      return obj[k];
    }
  }
  return undefined;
}

export function parseJsonlLine(line: string, id: number, lastTimestampMs: number): UnifiedEvent {
  let obj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(line);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createUnknownEvent(id, line, lastTimestampMs);
    }
    obj = parsed as Record<string, unknown>;
  } catch {
    return createUnknownEvent(id, line, lastTimestampMs);
  }

  const rawTs = pickFirst(obj, ['timestamp', '@timestamp', 'ts', 'time', 'date', 'datetime', 'createdAt']);
  const timestampMs = parseTimestampMs(rawTs as string | number | undefined, lastTimestampMs);

  const rawStatus = pickFirst(obj, ['status', 'statusCode', 'status_code', 'code', 'httpStatus']);
  const numericStatus = typeof rawStatus === 'number' ? rawStatus : Number(rawStatus);
  const hasNumericStatus = Number.isFinite(numericStatus) && numericStatus >= 100 && numericStatus < 600;

  const rawLevel = pickFirst(obj, ['severity', 'level', 'lvl', 'logLevel', 'log_level']);
  const severity = normalizeSeverity(rawLevel, hasNumericStatus ? numericStatus : undefined);

  const source = String(
    pickFirst(obj, ['source', 'src', 'ip', 'clientIp', 'client_ip', 'remoteAddr', 'remote_addr', 'service', 'host']) ??
      'unknown',
  );

  const destination = String(
    pickFirst(obj, ['destination', 'endpoint', 'path', 'url', 'uri', 'target', 'route', 'operation', 'span']) ??
      pickFirst(obj, ['msg', 'message', 'event']) ??
      '-',
  );

  const protocolOrMethod = String(
    pickFirst(obj, ['protocolOrMethod', 'method', 'httpMethod', 'protocol', 'proto', 'type', 'service']) ?? 'LOG',
  ).toUpperCase();

  const statusOrFlag = String(rawStatus ?? rawLevel ?? severity);

  const rawLatency = pickFirst(obj, [
    'latencyMs',
    'latency_ms',
    'durationMs',
    'duration_ms',
    'responseTimeMs',
    'response_time_ms',
    'latency',
    'duration',
    'elapsed',
  ]);
  let latencyMs: number | null = null;
  if (rawLatency !== undefined) {
    const n = Number(rawLatency);
    if (Number.isFinite(n) && n >= 0) {
      latencyMs = Math.round(n * 100) / 100;
    }
  }

  const rawBytes = pickFirst(obj, ['bytes', 'size', 'contentLength', 'content_length', 'bodyBytesSent', 'length']);
  let bytes = 0;
  if (rawBytes !== undefined) {
    const n = Number(rawBytes);
    if (Number.isFinite(n) && n >= 0) bytes = Math.round(n);
  } else {
    bytes = Buffer.byteLength(line, 'utf8');
  }

  return {
    id,
    timestamp: new Date(timestampMs).toISOString(),
    timestampMs,
    severity,
    source,
    destination,
    protocolOrMethod,
    statusOrFlag,
    latencyMs,
    bytes,
    raw: line,
  };
}
