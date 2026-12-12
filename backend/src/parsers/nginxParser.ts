import type { UnifiedEvent } from '../types.js';
import { createUnknownEvent, normalizeSeverity, parseTimestampMs, severityFromHttpStatus } from './utils.js';

// Matches Nginx / Apache Combined & Common logs, with optional trailing request_time (e.g. 0.142 or rt=0.142 or 142ms)
const ACCESS_LOG_RE =
  /^(\S+)\s+(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+"([A-Z]+)\s+([^"\s]+)(?:\s+([^"]+))?"\s+(\d{3})\s+(\d+|-)(?:\s+"([^"]*)"\s+"([^"]*)")?(?:\s+(.*))?$/;

// Matches Nginx error log: 2026/12/12 18:04:22 [error] 123#0: *456 message, client: 1.2.3.4, ... request: "GET /x HTTP/1.1"
const NGINX_ERR_RE =
  /^(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2})\s+\[([a-zA-Z]+)\]\s+\d+#\d+:\s+(?:\*\d+\s+)?(.+)$/;

// Matches Apache error log: [Sat Dec 12 18:04:22.120 2026] [core:error] [pid 123] [client 1.2.3.4:5555] message
const APACHE_ERR_RE =
  /^\[([^\]]+)\]\s+\[([^\]]+)\]\s+(?:\[pid\s+\d+[^\]]*\]\s+)?(?:\[client\s+([^:\]]+)(?::\d+)?\]\s+)?(.+)$/;

const LATENCY_KV_RE = /(?:rt|request_time|upstream_response_time|latency|duration)=([0-9.]+)(ms|s)?/i;
const TRAILING_NUM_RE = /^([0-9]+(?:\.[0-9]+)?)(ms|s)?(?:\s|$)/i;

function extractLatencyMs(tail: string | undefined): number | null {
  if (!tail) return null;
  const trimmed = tail.trim();
  if (!trimmed || trimmed === '-') return null;

  const kv = LATENCY_KV_RE.exec(trimmed);
  if (kv) {
    const val = Number(kv[1]);
    if (!Number.isFinite(val)) return null;
    if (kv[2]?.toLowerCase() === 'ms') return Math.round(val * 100) / 100;
    // Nginx request_time is in seconds (e.g. 0.045 or 1.420)
    return Math.round(val * 1000 * 100) / 100;
  }

  const numMatch = TRAILING_NUM_RE.exec(trimmed);
  if (numMatch) {
    const val = Number(numMatch[1]);
    if (!Number.isFinite(val)) return null;
    if (numMatch[2]?.toLowerCase() === 'ms') return Math.round(val * 100) / 100;
    if (numMatch[2]?.toLowerCase() === 's') return Math.round(val * 1000 * 100) / 100;
    // Heuristic: Nginx $request_time is usually decimal seconds (e.g. 0.012, 1.500)
    return val <= 60 ? Math.round(val * 1000 * 100) / 100 : Math.round(val * 100) / 100;
  }

  return null;
}

export function parseNginxOrApacheLine(line: string, id: number, lastTimestampMs: number): UnifiedEvent {
  const accessMatch = ACCESS_LOG_RE.exec(line);
  if (accessMatch) {
    const source = accessMatch[1];
    const timestampMs = parseTimestampMs(accessMatch[4], lastTimestampMs);
    const method = accessMatch[5];
    const destination = accessMatch[6];
    const status = Number(accessMatch[8]);
    const bytes = accessMatch[9] === '-' ? 0 : Number(accessMatch[9]) || 0;
    const latencyMs = extractLatencyMs(accessMatch[12]);

    return {
      id,
      timestamp: new Date(timestampMs).toISOString(),
      timestampMs,
      severity: severityFromHttpStatus(status),
      source,
      destination,
      protocolOrMethod: method,
      statusOrFlag: String(status),
      latencyMs,
      bytes,
      raw: line,
    };
  }

  const nginxErr = NGINX_ERR_RE.exec(line);
  if (nginxErr) {
    const timestampMs = parseTimestampMs(nginxErr[1], lastTimestampMs);
    const level = nginxErr[2];
    const msg = nginxErr[3];
    const clientMatch = /client:\s+([^\s,]+)/.exec(msg);
    const reqMatch = /request:\s+"([A-Z]+)\s+([^"\s]+)/.exec(msg);

    return {
      id,
      timestamp: new Date(timestampMs).toISOString(),
      timestampMs,
      severity: normalizeSeverity(level),
      source: clientMatch?.[1] ?? 'nginx',
      destination: reqMatch?.[2] ?? 'error-log',
      protocolOrMethod: reqMatch?.[1] ?? 'ERR',
      statusOrFlag: level.toUpperCase(),
      latencyMs: null,
      bytes: Buffer.byteLength(line, 'utf8'),
      raw: line,
    };
  }

  const apacheErr = APACHE_ERR_RE.exec(line);
  if (apacheErr) {
    const timestampMs = parseTimestampMs(apacheErr[1], lastTimestampMs);
    const levelParts = apacheErr[2].split(':');
    const level = levelParts[levelParts.length - 1];
    return {
      id,
      timestamp: new Date(timestampMs).toISOString(),
      timestampMs,
      severity: normalizeSeverity(level),
      source: apacheErr[3] ?? 'apache',
      destination: levelParts[0] ?? 'httpd',
      protocolOrMethod: 'ERR',
      statusOrFlag: level.toUpperCase(),
      latencyMs: null,
      bytes: Buffer.byteLength(line, 'utf8'),
      raw: line,
    };
  }

  return createUnknownEvent(id, line, lastTimestampMs);
}
