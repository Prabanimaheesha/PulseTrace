import type { Severity, UnifiedEvent } from '../types.js';

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

// Fast CLF parser: 12/Dec/2026:18:04:22 +0000
const CLF_DATE_RE = /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?:\s+([+-]\d{4}))?$/;

// Nginx error log date: 2026/12/12 18:04:22
const NGINX_ERR_DATE_RE = /^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/;

export function parseTimestampMs(raw: string | number | undefined | null, fallbackMs = Date.now()): number {
  if (raw === undefined || raw === null || raw === '') return fallbackMs;

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Heuristic: < 1e11 is seconds, otherwise ms
    return raw < 1e11 ? Math.round(raw * 1000) : Math.round(raw);
  }

  const str = String(raw).trim();
  if (!str) return fallbackMs;

  // Numeric string
  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    if (Number.isFinite(num)) {
      return num < 1e11 ? Math.round(num * 1000) : Math.round(num);
    }
  }

  const clf = CLF_DATE_RE.exec(str);
  if (clf) {
    const day = Number(clf[1]);
    const month = MONTHS[clf[2]];
    const year = Number(clf[3]);
    const hour = Number(clf[4]);
    const min = Number(clf[5]);
    const sec = Number(clf[6]);
    if (month !== undefined) {
      let utcMs = Date.UTC(year, month, day, hour, min, sec);
      if (clf[7]) {
        const sign = clf[7][0] === '-' ? -1 : 1;
        const tzHours = Number(clf[7].slice(1, 3));
        const tzMins = Number(clf[7].slice(3, 5));
        const offsetMs = sign * (tzHours * 60 + tzMins) * 60_000;
        utcMs -= offsetMs;
      }
      return utcMs;
    }
  }

  const nginxErr = NGINX_ERR_DATE_RE.exec(str);
  if (nginxErr) {
    return Date.UTC(
      Number(nginxErr[1]),
      Number(nginxErr[2]) - 1,
      Number(nginxErr[3]),
      Number(nginxErr[4]),
      Number(nginxErr[5]),
      Number(nginxErr[6]),
    );
  }

  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? parsed : fallbackMs;
}

export function severityFromHttpStatus(status: number): Severity {
  if (status >= 500) return status === 502 || status === 503 || status === 504 ? 'CRITICAL' : 'ERROR';
  if (status >= 400) return 'WARN';
  if (status >= 100) return 'INFO';
  return 'UNKNOWN';
}

export function normalizeSeverity(raw: unknown, statusCode?: number): Severity {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (upper === 'CRITICAL' || upper === 'FATAL' || upper === 'CRIT' || upper === 'EMERG' || upper === 'ALERT') {
      return 'CRITICAL';
    }
    if (upper === 'ERROR' || upper === 'ERR' || upper === 'SEVERE') {
      return 'ERROR';
    }
    if (upper === 'WARN' || upper === 'WARNING' || upper === 'NOTICE') {
      return 'WARN';
    }
    if (upper === 'INFO' || upper === 'DEBUG' || upper === 'TRACE' || upper === 'OK') {
      return 'INFO';
    }
  }
  if (typeof statusCode === 'number' && Number.isFinite(statusCode) && statusCode > 0) {
    return severityFromHttpStatus(statusCode);
  }
  return 'INFO';
}

export function createUnknownEvent(id: number, raw: string, fallbackMs: number): UnifiedEvent {
  return {
    id,
    timestamp: new Date(fallbackMs).toISOString(),
    timestampMs: fallbackMs,
    severity: 'UNKNOWN',
    source: '-',
    destination: '-',
    protocolOrMethod: '-',
    statusOrFlag: 'UNPARSED',
    latencyMs: null,
    bytes: Buffer.byteLength(raw, 'utf8'),
    raw,
  };
}
