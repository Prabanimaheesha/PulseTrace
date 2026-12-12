import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarRange, RotateCcw } from 'lucide-react';
import type { FilterState, TimeBucket } from '../types/pulsetrace';

interface TimeSeriesChartProps {
  buckets: TimeBucket[];
  activeTimeWindow: FilterState['timeWindow'];
  onSelectTimeWindow: (window: FilterState['timeWindow']) => void;
}

export function TimeSeriesChart({ buckets, activeTimeWindow, onSelectTimeWindow }: TimeSeriesChartProps) {
  const [dragStartLabel, setDragStartLabel] = useState<string | null>(null);
  const [dragEndLabel, setDragEndLabel] = useState<string | null>(null);

  const chartData = buckets.map((b) => ({
    ...b,
    critErr: b.error + b.critical,
  }));

  const anomalySpans = (() => {
    const spans: { x1: string; x2: string }[] = [];
    let start: string | null = null;
    let prev: string | null = null;
    for (const b of buckets) {
      if (b.isAnomaly) {
        if (!start) start = b.label;
        prev = b.label;
      } else if (start && prev) {
        spans.push({ x1: start, x2: prev });
        start = null;
        prev = null;
      }
    }
    if (start && prev) spans.push({ x1: start, x2: prev });
    return spans;
  })();

  const handleMouseDown = (state: { activeLabel?: string } | null) => {
    if (state?.activeLabel) {
      setDragStartLabel(state.activeLabel);
      setDragEndLabel(state.activeLabel);
    }
  };

  const handleMouseMove = (state: { activeLabel?: string } | null) => {
    if (dragStartLabel && state?.activeLabel) {
      setDragEndLabel(state.activeLabel);
    }
  };

  const handleMouseUp = () => {
    if (dragStartLabel && dragEndLabel) {
      const idxA = buckets.findIndex((b) => b.label === dragStartLabel);
      const idxB = buckets.findIndex((b) => b.label === dragEndLabel);
      if (idxA !== -1 && idxB !== -1) {
        const lo = Math.min(idxA, idxB);
        const hi = Math.max(idxA, idxB);
        onSelectTimeWindow({
          startMs: buckets[lo].startMs,
          endMs: buckets[hi].endMs,
          label: `${buckets[lo].label} – ${buckets[hi].label}`,
        });
      }
    }
    setDragStartLabel(null);
    setDragEndLabel(null);
  };

  return (
    <div className="rounded-xl bg-[#131722] border border-[#262E40] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Event Volume &amp; Anomaly Timeline</h2>
          <p className="text-xs text-[#94A3B8]">
            Click and drag across any spike to filter the event log to that exact time window
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="hidden sm:flex items-center gap-3 text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" /> Info/OK
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" /> Warn
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#EF4444]" /> Error/Crit
            </span>
          </div>

          {activeTimeWindow && (
            <button
              type="button"
              onClick={() => onSelectTimeWindow(null)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#3B82F6]/15 hover:bg-[#3B82F6]/25 text-[#3B82F6] border border-[#3B82F6]/40 text-xs font-mono cursor-pointer transition-colors"
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>{activeTimeWindow.label ?? 'Brushed Window'}</span>
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className="h-[260px] w-full select-none">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
          >
            <CartesianGrid stroke="#262E40" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={{ stroke: '#262E40' }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: '#1C2230', fillOpacity: 0.6 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload as TimeBucket & { critErr: number };
                return (
                  <div className="rounded-lg bg-[#0B0E14] border border-[#262E40] p-2.5 text-xs shadow-xl space-y-1 font-mono">
                    <div className="font-semibold text-[#F1F5F9] flex items-center justify-between gap-4">
                      <span>{d.label}</span>
                      {d.isAnomaly && (
                        <span className="px-1.5 py-0.5 rounded bg-[#EF4444]/20 text-[#EF4444] text-[10px]">
                          ANOMALY Z={d.zScore}σ
                        </span>
                      )}
                    </div>
                    <div className="text-[#10B981]">Info/OK: {d.info.toLocaleString()}</div>
                    <div className="text-[#F59E0B]">Warn: {d.warn.toLocaleString()}</div>
                    <div className="text-[#EF4444]">Error/Crit: {d.critErr.toLocaleString()}</div>
                    {d.avgLatencyMs !== null && (
                      <div className="text-[#94A3B8]">Avg Latency: {d.avgLatencyMs}ms</div>
                    )}
                  </div>
                );
              }}
            />

            {/* Red anomaly highlight bands */}
            {anomalySpans.map((span, i) => (
              <ReferenceArea
                key={`${span.x1}-${i}`}
                x1={span.x1}
                x2={span.x2}
                fill="#EF4444"
                fillOpacity={0.14}
                stroke="#EF4444"
                strokeOpacity={0.35}
              />
            ))}

            {/* Active drag selection */}
            {dragStartLabel && dragEndLabel && (
              <ReferenceArea x1={dragStartLabel} x2={dragEndLabel} fill="#3B82F6" fillOpacity={0.25} />
            )}

            <Bar dataKey="info" stackId="a" fill="#10B981" radius={[0, 0, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="warn" stackId="a" fill="#F59E0B" radius={[0, 0, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="critErr" stackId="a" fill="#EF4444" radius={[2, 2, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
