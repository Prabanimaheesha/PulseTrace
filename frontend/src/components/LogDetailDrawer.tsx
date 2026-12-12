import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { UnifiedEvent } from '../types/pulsetrace';

interface LogDetailDrawerProps {
  event: UnifiedEvent | null;
  onClose: () => void;
}

export function LogDetailDrawer({ event, onClose }: LogDetailDrawerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, onClose]);

  if (!event) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(event.raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  let parsedRawJson: Record<string, unknown> | null = null;
  if (event.raw.trim().startsWith('{')) {
    try {
      parsedRawJson = JSON.parse(event.raw);
    } catch {
      parsedRawJson = null;
    }
  }

  const normalizedTree = {
    id: event.id,
    timestamp: event.timestamp,
    severity: event.severity,
    source: event.source,
    destination: event.destination,
    protocolOrMethod: event.protocolOrMethod,
    statusOrFlag: event.statusOrFlag,
    latencyMs: event.latencyMs,
    bytes: event.bytes,
    ...(parsedRawJson ? { originalPayload: parsedRawJson } : {}),
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        className="w-full max-w-xl h-full bg-[#131722] border-l border-[#262E40] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#262E40] flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[#F1F5F9]">Event #{event.id.toLocaleString()}</h3>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#1C2230] text-[#94A3B8] border border-[#262E40]">
                {event.severity}
              </span>
            </div>
            <p className="text-xs font-mono text-[#94A3B8] mt-0.5">{event.timestamp}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1C2230] transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Raw Line */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                Raw Log / Packet Line
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#1C2230] hover:bg-[#3B82F6] text-[#F1F5F9] border border-[#262E40] transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Raw'}</span>
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-[#0B0E14] border border-[#262E40] text-xs font-mono text-[#F1F5F9] whitespace-pre-wrap break-all leading-relaxed">
              {event.raw}
            </pre>
          </div>

          {/* Normalized Schema JSON Tree */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              Normalized Event Schema
            </span>
            <pre className="p-3.5 rounded-lg bg-[#0B0E14] border border-[#262E40] text-xs font-mono text-[#94A3B8] overflow-x-auto leading-relaxed">
              {JSON.stringify(normalizedTree, null, 2)}
            </pre>
          </div>
        </div>
      </aside>
    </div>
  );
}
