export type Severity = 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL' | 'UNKNOWN';

export type LogFormat = 'nginx' | 'apache' | 'jsonl' | 'csv' | 'pcap' | 'unknown';

export interface UnifiedEvent {
  id: number;
  timestamp: string;
  timestampMs: number;
  severity: Severity;
  source: string;
  destination: string;
  protocolOrMethod: string;
  statusOrFlag: string;
  latencyMs: number | null;
  bytes: number;
  raw: string;
}

export interface TimeBucket {
  bucketIndex: number;
  startMs: number;
  endMs: number;
  label: string;
  total: number;
  info: number;
  warn: number;
  error: number;
  critical: number;
  unknown: number;
  avgLatencyMs: number | null;
  bytes: number;
  isAnomaly: boolean;
  zScore: number;
}

export type AnomalyType = 'SPIKE' | 'BRUTE_FORCE_OR_SCAN' | 'LATENCY_DEGRADATION';

export interface AnomalyInsight {
  id: string;
  type: AnomalyType;
  severity: 'WARN' | 'CRITICAL';
  title: string;
  description: string;
  startMs?: number;
  endMs?: number;
  sourceIp?: string;
  endpoint?: string;
  metricValue: number;
}

export interface DistributionItem {
  name: string;
  count: number;
  percentage: number;
  category: 'ok' | 'warn' | 'crit' | 'info';
}

export interface TopSourceItem {
  source: string;
  count: number;
  errorCount: number;
  errorRate: number;
  totalBytes: number;
}

export interface TopEndpointItem {
  destination: string;
  count: number;
  errorCount: number;
  errorRate: number;
  p95LatencyMs: number | null;
  avgBytes: number;
}

export interface AnalysisMeta {
  filename: string;
  format: LogFormat;
  fileSizeBytes: number;
  parseTimeMs: number;
  totalEvents: number;
  unparsedCount: number;
  hasLatency: boolean;
  isPcap: boolean;
  minTimestampMs: number;
  maxTimestampMs: number;
}

export interface AnalysisKpis {
  totalEvents: number;
  throughputPerSec: number;
  errorCount: number;
  errorRate: number;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  p99LatencyMs: number | null;
  avgPacketBytes: number;
  totalBytes: number;
  uniqueSources: number;
}

export interface AnalysisResponse {
  meta: AnalysisMeta;
  kpis: AnalysisKpis;
  timeSeries: TimeBucket[];
  anomalies: AnomalyInsight[];
  statusDistribution: DistributionItem[];
  topSources: TopSourceItem[];
  topEndpoints: TopEndpointItem[];
  events: UnifiedEvent[];
}

export interface SampleDatasetInfo {
  id: string;
  title: string;
  subtitle: string;
  format: LogFormat;
  eventCountLabel: string;
  anomalyTag: string;
  filename: string;
}

export interface FilterState {
  search: string;
  severity: 'ALL' | Severity;
  sourceIp: string | null;
  endpoint: string | null;
  statusOrProtocol: string | null;
  timeWindow: { startMs: number; endMs: number; label?: string } | null;
}

export type ProcessingStage = 'idle' | 'uploading' | 'detecting' | 'analyzing' | 'rendering';
