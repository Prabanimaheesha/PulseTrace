import type { UnifiedEvent } from '../types.js';
import { createUnknownEvent, normalizeSeverity, parseTimestampMs } from './utils.js';

export interface CsvSchema {
  delimiter: string;
  hasHeader: boolean;
  tsIdx: number;
  sevIdx: number;
  srcIdx: number;
  dstIdx: number;
  protoIdx: number;
  statusIdx: number;
  latencyIdx: number;
  bytesIdx: number;
}

export function splitDelimitedLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function findColumn(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const idx = headers.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function inferCsvSchema(firstLine: string): CsvSchema {
  const tabCount = (firstLine.match(/\t/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const cols = splitDelimitedLine(firstLine, delimiter).map((c) => c.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const hasHeader = cols.some((c) =>
    ['timestamp', 'time', 'date', 'ts', 'ip', 'source', 'src', 'status', 'level', 'severity', 'method', 'path', 'url'].includes(
      c,
    ),
  );

  if (hasHeader) {
    return {
      delimiter,
      hasHeader: true,
      tsIdx: findColumn(cols, ['timestamp', 'ts', 'time', 'date', 'datetime']),
      sevIdx: findColumn(cols, ['severity', 'level', 'lvl']),
      srcIdx: findColumn(cols, ['source', 'src', 'clientip', 'ip', 'remoteaddr', 'host']),
      dstIdx: findColumn(cols, ['destination', 'dst', 'endpoint', 'path', 'url', 'uri', 'target']),
      protoIdx: findColumn(cols, ['protocol', 'method', 'proto']),
      statusIdx: findColumn(cols, ['status', 'statuscode', 'code', 'flag']),
      latencyIdx: findColumn(cols, ['latencyms', 'latency', 'durationms', 'duration', 'responsetime']),
      bytesIdx: findColumn(cols, ['bytes', 'size', 'length']),
    };
  }

  return {
    delimiter,
    hasHeader: false,
    tsIdx: 0,
    sevIdx: 1,
    srcIdx: 2,
    dstIdx: 3,
    protoIdx: 4,
    statusIdx: 5,
    latencyIdx: 6,
    bytesIdx: 7,
  };
}

export function parseCsvLine(line: string, id: number, schema: CsvSchema, lastTimestampMs: number): UnifiedEvent {
  const cols = splitDelimitedLine(line, schema.delimiter);
  if (cols.length < 2) {
    return createUnknownEvent(id, line, lastTimestampMs);
  }

  const tsRaw = schema.tsIdx >= 0 ? cols[schema.tsIdx] : undefined;
  const timestampMs = parseTimestampMs(tsRaw, lastTimestampMs);

  const statusRaw = schema.statusIdx >= 0 ? cols[schema.statusIdx] : undefined;
  const statusNum = statusRaw ? Number(statusRaw) : NaN;
  const hasStatusNum = Number.isFinite(statusNum) && statusNum >= 100 && statusNum < 600;

  const sevRaw = schema.sevIdx >= 0 ? cols[schema.sevIdx] : undefined;
  const severity = normalizeSeverity(sevRaw, hasStatusNum ? statusNum : undefined);

  const source = (schema.srcIdx >= 0 && cols[schema.srcIdx]) || 'unknown';
  const destination = (schema.dstIdx >= 0 && cols[schema.dstIdx]) || '-';
  const protocolOrMethod = ((schema.protoIdx >= 0 && cols[schema.protoIdx]) || 'CSV').toUpperCase();
  const statusOrFlag = statusRaw || sevRaw || severity;

  let latencyMs: number | null = null;
  if (schema.latencyIdx >= 0 && cols[schema.latencyIdx]) {
    const val = Number(cols[schema.latencyIdx]);
    if (Number.isFinite(val) && val >= 0) latencyMs = Math.round(val * 100) / 100;
  }

  let bytes = Buffer.byteLength(line, 'utf8');
  if (schema.bytesIdx >= 0 && cols[schema.bytesIdx]) {
    const val = Number(cols[schema.bytesIdx]);
    if (Number.isFinite(val) && val >= 0) bytes = Math.round(val);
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
