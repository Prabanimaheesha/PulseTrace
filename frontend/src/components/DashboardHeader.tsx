import { useEffect, useRef, useState } from 'react';
import { Download, FileText, Search, Upload, X } from 'lucide-react';
import type { AnalysisMeta, FilterState, Severity } from '../types/pulsetrace';

interface DashboardHeaderProps {
  meta: AnalysisMeta;
  filters: FilterState;
  regexError: string | null;
  hasActiveFilters: boolean;
  onSearchChange: (val: string) => void;
  onSeverityChange: (sev: 'ALL' | Severity) => void;
  onClearIp: () => void;
  onClearEndpoint: () => void;
  onClearStatus: () => void;
  onClearTimeWindow: () => void;
  onResetAll: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onUploadNew: () => void;
}

const SEVERITY_PILLS: ('ALL' | Severity)[] = ['ALL', 'INFO', 'WARN', 'ERROR', 'CRITICAL'];

export function DashboardHeader({
  meta,
  filters,
  regexError,
  hasActiveFilters,
  onSearchChange,
  onSeverityChange,
  onClearIp,
  onClearEndpoint,
  onClearStatus,
  onClearTimeWindow,
  onResetAll,
  onExportCsv,
  onExportJson,
  onExportMarkdown,
  onUploadNew,
}: DashboardHeaderProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="sticky top-14 z-20 bg-[#0B0E14]/95 backdrop-blur-sm border-b border-[#262E40]">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Active File Badge + Parse Time */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#131722] border border-[#262E40]">
              <FileText className="w-3.5 h-3.5 text-[#3B82F6]" />
              <span className="text-xs font-mono font-medium text-[#F1F5F9]">{meta.filename}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-[#1C2230] text-[#94A3B8]">
                {meta.format}
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#10B981]">
              Parsed {meta.totalEvents.toLocaleString()} events in {meta.parseTimeMs}ms
            </span>
          </div>

          {/* Actions: Export + Upload New */}
          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#131722] hover:bg-[#1C2230] text-[#F1F5F9] border border-[#262E40] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#94A3B8]" />
                <span>Export Report</span>
              </button>

              {exportOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-52 rounded-lg bg-[#131722] border border-[#262E40] shadow-xl py-1 z-20 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        onExportMarkdown();
                        setExportOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#1C2230] text-[#F1F5F9] cursor-pointer"
                    >
                      Incident Summary (.md)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExportCsv();
                        setExportOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#1C2230] text-[#F1F5F9] cursor-pointer"
                    >
                      Filtered Events (.csv)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExportJson();
                        setExportOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#1C2230] text-[#F1F5F9] cursor-pointer"
                    >
                      Filtered Events (.json)
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onUploadNew}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload New File</span>
            </button>
          </div>
        </div>

        {/* Search + Severity Pills */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={filters.search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder='Filter by IP, endpoint, status, or /regex/ (Press "/" or Ctrl+K)'
              className={`w-full pl-9 pr-8 py-1.5 rounded-lg bg-[#131722] border text-xs font-mono text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none transition-colors ${
                regexError
                  ? 'border-[#EF4444]'
                  : 'border-[#262E40] focus:border-[#3B82F6]'
              }`}
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-[#131722] p-1 rounded-lg border border-[#262E40]">
            {SEVERITY_PILLS.map((sev) => {
              const active = filters.severity === sev;
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => onSeverityChange(sev)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                    active
                      ? sev === 'CRITICAL' || sev === 'ERROR'
                        ? 'bg-[#EF4444] text-white'
                        : sev === 'WARN'
                          ? 'bg-[#F59E0B] text-black'
                          : 'bg-[#3B82F6] text-white'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1C2230]'
                  }`}
                >
                  {sev}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active cross-filter chips */}
        {(filters.sourceIp || filters.endpoint || filters.statusOrProtocol || filters.timeWindow || regexError) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {regexError && <span className="text-[#EF4444] font-mono">Regex error: {regexError}</span>}
            {filters.sourceIp && (
              <button
                type="button"
                onClick={onClearIp}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3B82F6]/15 text-[#3B82F6] border border-[#3B82F6]/35 font-mono cursor-pointer"
              >
                IP: {filters.sourceIp} <X className="w-3 h-3" />
              </button>
            )}
            {filters.endpoint && (
              <button
                type="button"
                onClick={onClearEndpoint}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3B82F6]/15 text-[#3B82F6] border border-[#3B82F6]/35 font-mono cursor-pointer"
              >
                Endpoint: {filters.endpoint} <X className="w-3 h-3" />
              </button>
            )}
            {filters.statusOrProtocol && (
              <button
                type="button"
                onClick={onClearStatus}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3B82F6]/15 text-[#3B82F6] border border-[#3B82F6]/35 font-mono cursor-pointer"
              >
                Status/Proto: {filters.statusOrProtocol} <X className="w-3 h-3" />
              </button>
            )}
            {filters.timeWindow && (
              <button
                type="button"
                onClick={onClearTimeWindow}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3B82F6]/15 text-[#3B82F6] border border-[#3B82F6]/35 font-mono cursor-pointer"
              >
                Window: {filters.timeWindow.label ?? 'Custom'} <X className="w-3 h-3" />
              </button>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetAll}
                className="text-[#94A3B8] hover:text-[#F1F5F9] underline cursor-pointer ml-1"
              >
                Reset all
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
