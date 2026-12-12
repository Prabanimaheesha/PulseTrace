import { AlertOctagon, Clock, Filter, ShieldAlert, Zap } from 'lucide-react';
import type { AnomalyInsight } from '../types/pulsetrace';

interface AnomalyFeedProps {
  anomalies: AnomalyInsight[];
  onFilterToAnomaly: (anomaly: AnomalyInsight) => void;
}

export function AnomalyFeed({ anomalies, onFilterToAnomaly }: AnomalyFeedProps) {
  const getIcon = (type: AnomalyInsight['type']) => {
    if (type === 'SPIKE') return <Zap className="w-4 h-4 text-[#EF4444] shrink-0" />;
    if (type === 'BRUTE_FORCE_OR_SCAN') return <ShieldAlert className="w-4 h-4 text-[#EF4444] shrink-0" />;
    return <Clock className="w-4 h-4 text-[#F59E0B] shrink-0" />;
  };

  return (
    <div id="anomaly-insights-panel" className="rounded-xl bg-[#131722] border border-[#262E40] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Automated Insights</h2>
          <p className="text-xs text-[#94A3B8]">Algorithmic anomaly detection</p>
        </div>
        <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-[#1C2230] text-[#F1F5F9] border border-[#262E40]">
          {anomalies.length}
        </span>
      </div>

      {anomalies.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-lg bg-[#0B0E14] border border-[#262E40]/60">
          <AlertOctagon className="w-6 h-6 text-[#10B981] mb-2" />
          <p className="text-sm font-medium text-[#F1F5F9]">No Anomalies Detected</p>
          <p className="text-xs text-[#94A3B8] mt-1">
            Traffic volume, error rates, and endpoint latencies remain within normal Z-score baselines.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[268px] overflow-y-auto pr-1">
          {anomalies.map((item) => (
            <div
              key={item.id}
              className={`rounded-lg p-3 border space-y-2 ${
                item.severity === 'CRITICAL'
                  ? 'bg-[#EF4444]/[0.07] border-[#EF4444]/35'
                  : 'bg-[#F59E0B]/[0.07] border-[#F59E0B]/35'
              }`}
            >
              <div className="flex items-start gap-2">
                <div className="mt-0.5">{getIcon(item.type)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#F1F5F9] truncate">{item.title}</h3>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${
                        item.severity === 'CRITICAL'
                          ? 'bg-[#EF4444]/20 text-[#EF4444]'
                          : 'bg-[#F59E0B]/20 text-[#F59E0B]'
                      }`}
                    >
                      {item.severity}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">{item.description}</p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onFilterToAnomaly(item)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium bg-[#1C2230] hover:bg-[#3B82F6] text-[#F1F5F9] border border-[#262E40] hover:border-[#3B82F6] transition-colors cursor-pointer"
                >
                  <Filter className="w-3 h-3" />
                  <span>Filter to Anomaly</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
