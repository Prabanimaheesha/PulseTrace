import { Activity, AlertTriangle, Clock, ShieldAlert } from 'lucide-react';
import type { AnalysisKpis, AnalysisMeta, TimeBucket } from '../types/pulsetrace';
import { formatBytes } from '../utils/exportReport';

interface KpiGridProps {
  kpis: AnalysisKpis;
  meta: AnalysisMeta;
  timeSeries: TimeBucket[];
  anomalyCount: number;
  onJumpToAnomalies: () => void;
}

function ErrorSparkline({ buckets, isHigh }: { buckets: TimeBucket[]; isHigh: boolean }) {
  if (buckets.length < 2) return null;
  const values = buckets.map((b) => b.error + b.critical);
  const maxVal = Math.max(1, ...values);
  const w = 120;
  const h = 28;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - (v / maxVal) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-24 h-7 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={isHigh ? '#EF4444' : '#10B981'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function KpiGrid({ kpis, meta, timeSeries, anomalyCount, onJumpToAnomalies }: KpiGridProps) {
  const isErrorHigh = kpis.errorRate > 5;

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {/* Card 1: Total Events / Packets */}
      <div className="rounded-xl bg-[#131722] border border-[#262E40] p-4 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between text-xs text-[#94A3B8]">
          <span>{meta.isPcap ? 'Total Packets' : 'Total Events'}</span>
          <Activity className="w-4 h-4 text-[#3B82F6]" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold font-mono tabular-nums text-[#F1F5F9]">
            {kpis.totalEvents.toLocaleString()}
          </span>
          <span className="text-xs font-mono tabular-nums text-[#3B82F6]">
            {kpis.throughputPerSec.toLocaleString()} {meta.isPcap ? 'pkt/s' : 'req/s'}
          </span>
        </div>
        <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums flex items-center justify-between">
          <span>{kpis.uniqueSources.toLocaleString()} unique source IPs</span>
          <span>{formatBytes(kpis.totalBytes)}</span>
        </div>
      </div>

      {/* Card 2: Error Rate */}
      <div
        className={`rounded-xl bg-[#131722] border p-4 flex flex-col justify-between gap-2 ${
          isErrorHigh ? 'border-[#EF4444]/60 bg-[#EF4444]/[0.04]' : 'border-[#262E40]'
        }`}
      >
        <div className="flex items-center justify-between text-xs text-[#94A3B8]">
          <span>{meta.isPcap ? 'RST / Threat Rate' : 'Error Rate'}</span>
          <AlertTriangle className={`w-4 h-4 ${isErrorHigh ? 'text-[#EF4444]' : 'text-[#10B981]'}`} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-2xl font-bold font-mono tabular-nums ${
              isErrorHigh ? 'text-[#EF4444]' : 'text-[#10B981]'
            }`}
          >
            {kpis.errorRate.toFixed(1)}%
          </span>
          <ErrorSparkline buckets={timeSeries} isHigh={isErrorHigh} />
        </div>
        <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums flex items-center justify-between">
          <span>{kpis.errorCount.toLocaleString()} error events</span>
          {meta.unparsedCount > 0 && <span>{meta.unparsedCount} unparsed</span>}
        </div>
      </div>

      {/* Card 3: P95 Latency or Avg Packet Size */}
      <div className="rounded-xl bg-[#131722] border border-[#262E40] p-4 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between text-xs text-[#94A3B8]">
          <span>{meta.hasLatency && kpis.p95LatencyMs !== null ? 'P95 Latency' : 'Avg Packet Size'}</span>
          <Clock className="w-4 h-4 text-[#F59E0B]" />
        </div>
        {meta.hasLatency && kpis.p95LatencyMs !== null ? (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-[#F1F5F9]">
                {kpis.p95LatencyMs.toLocaleString()} <span className="text-sm font-normal text-[#94A3B8]">ms</span>
              </span>
              <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                P99: {kpis.p99LatencyMs?.toLocaleString()}ms
              </span>
            </div>
            <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
              Median (P50): {kpis.p50LatencyMs?.toLocaleString()}ms
            </div>
          </>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-[#F1F5F9]">
                {kpis.avgPacketBytes.toLocaleString()} <span className="text-sm font-normal text-[#94A3B8]">B</span>
              </span>
              <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                Total: {formatBytes(kpis.totalBytes)}
              </span>
            </div>
            <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
              Wire length average across capture
            </div>
          </>
        )}
      </div>

      {/* Card 4: Detected Anomalies */}
      <button
        type="button"
        onClick={onJumpToAnomalies}
        className={`text-left rounded-xl bg-[#131722] border p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
          anomalyCount > 0
            ? 'border-[#EF4444]/50 hover:border-[#EF4444] hover:bg-[#1C2230]'
            : 'border-[#262E40] hover:border-[#3B82F6]/50'
        }`}
      >
        <div className="flex items-center justify-between text-xs text-[#94A3B8] w-full">
          <span>Detected Anomalies</span>
          <ShieldAlert className={`w-4 h-4 ${anomalyCount > 0 ? 'text-[#EF4444]' : 'text-[#10B981]'}`} />
        </div>
        <div className="flex items-baseline justify-between gap-2 w-full">
          <span
            className={`text-2xl font-bold font-mono tabular-nums ${
              anomalyCount > 0 ? 'text-[#EF4444]' : 'text-[#10B981]'
            }`}
          >
            {anomalyCount}
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-medium ${
              anomalyCount > 0
                ? 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30'
                : 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
            }`}
          >
            {anomalyCount > 0 ? 'Inspect Insights ↓' : 'Baseline Healthy'}
          </span>
        </div>
        <div className="text-[11px] text-[#94A3B8]">
          Z-score &gt; 2.5σ · 10s flood · 3× P95 latency
        </div>
      </button>
    </section>
  );
}
