import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { RotateCcw, SearchX } from 'lucide-react';
import type { Severity, UnifiedEvent } from '../types/pulsetrace';
import { formatTimeShort } from '../utils/exportReport';

interface VirtualLogTableProps {
  events: UnifiedEvent[];
  totalCount: number;
  isPcap: boolean;
  hasLatency: boolean;
  filterDurationMs: number;
  selectedEventId: number | null;
  onSelectEvent: (ev: UnifiedEvent) => void;
  onResetFilters: () => void;
}

function severityBadgeClass(severity: Severity): string {
  switch (severity) {
    case 'CRITICAL':
      return 'bg-[#EF4444]/20 text-[#EF4444] border-[#EF4444]/40';
    case 'ERROR':
      return 'bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/30';
    case 'WARN':
      return 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30';
    case 'INFO':
      return 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30';
    default:
      return 'bg-[#1C2230] text-[#94A3B8] border-[#262E40]';
  }
}

export function VirtualLogTable({
  events,
  totalCount,
  isPcap,
  hasLatency,
  filterDurationMs,
  selectedEventId,
  onSelectEvent,
  onResetFilters,
}: VirtualLogTableProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: events.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 38,
    overscan: 18,
  });

  return (
    <section className="rounded-xl bg-[#131722] border border-[#262E40] overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-[#262E40] flex flex-wrap items-center justify-between gap-2 bg-[#131722]">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-[#F1F5F9]">
            {isPcap ? 'Packet Capture Explorer' : 'Raw Event Log Explorer'}
          </h2>
          <span className="px-2 py-0.5 rounded text-xs font-mono tabular-nums bg-[#1C2230] text-[#94A3B8] border border-[#262E40]">
            Showing {events.length.toLocaleString()} of {totalCount.toLocaleString()}
          </span>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
          Local filter: {filterDurationMs}ms · Click any row to inspect
        </span>
      </div>

      {events.length === 0 ? (
        <div className="py-16 px-4 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#1C2230] border border-[#262E40] flex items-center justify-center text-[#94A3B8]">
            <SearchX className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#F1F5F9]">No matching events found</p>
            <p className="text-xs text-[#94A3B8] mt-1">
              Your current search, severity, IP, or time-brush filters returned 0 rows.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset All Filters</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            {/* Sticky Table Header */}
            <div className="grid grid-cols-[120px_130px_150px_100px_1fr_110px] gap-2 px-4 py-2 bg-[#1C2230] border-b border-[#262E40] text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <div>Timestamp</div>
              <div>{isPcap ? 'Severity / Flag' : 'Severity / Status'}</div>
              <div>Source IP</div>
              <div>{isPcap ? 'Protocol' : 'Method'}</div>
              <div>{isPcap ? 'Destination' : 'Endpoint / Message'}</div>
              <div className="text-right">{hasLatency && !isPcap ? 'Latency / Size' : 'Size'}</div>
            </div>

            {/* Virtualized Scroll Viewport */}
            <div ref={parentRef} className="h-[460px] overflow-y-auto relative">
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const ev = events[vRow.index];
                  const isSelected = ev.id === selectedEventId;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onSelectEvent(ev)}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      className={`grid grid-cols-[120px_130px_150px_100px_1fr_110px] gap-2 px-4 items-center text-left text-xs font-mono border-b border-[#262E40]/50 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#3B82F6]/15 text-[#F1F5F9]'
                          : vRow.index % 2 === 0
                            ? 'bg-[#0B0E14]/40 hover:bg-[#1C2230]'
                            : 'bg-[#131722] hover:bg-[#1C2230]'
                      }`}
                    >
                      <span className="text-[#94A3B8] tabular-nums truncate" title={ev.timestamp}>
                        {formatTimeShort(ev.timestamp)}
                      </span>

                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold truncate ${severityBadgeClass(
                            ev.severity,
                          )}`}
                        >
                          {ev.statusOrFlag}
                        </span>
                      </span>

                      <span className="text-[#F1F5F9] truncate">{ev.source}</span>

                      <span className="text-[#3B82F6] font-medium truncate">{ev.protocolOrMethod}</span>

                      <span className="text-[#F1F5F9]/90 truncate">{ev.destination}</span>

                      <span className="text-right tabular-nums text-[#94A3B8] truncate">
                        {ev.latencyMs !== null ? `${ev.latencyMs}ms` : `${ev.bytes} B`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
