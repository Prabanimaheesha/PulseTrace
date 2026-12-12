import { useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  Loader2,
  Network,
  ServerCrash,
  ShieldCheck,
  UploadCloud,
  Zap,
} from 'lucide-react';
import type { ProcessingStage, SampleDatasetInfo } from '../types/pulsetrace';

interface DropzoneProps {
  samples: SampleDatasetInfo[];
  stage: ProcessingStage;
  error: string | null;
  onFileSelected: (file: File) => void;
  onSampleSelected: (sampleId: string) => void;
}

const MAX_BYTES = 50 * 1024 * 1024;
const FORMAT_BADGES = ['NGINX', 'APACHE', 'JSONL', 'CSV', 'PCAP'];

const STAGES: { key: ProcessingStage; label: string }[] = [
  { key: 'uploading', label: 'Uploading' },
  { key: 'detecting', label: 'Detecting Schema' },
  { key: 'analyzing', label: 'Running Anomaly Engine' },
  { key: 'rendering', label: 'Rendering' },
];

export function Dropzone({ samples, stage, error, onFileSelected, onSampleSelected }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isProcessing = stage !== 'idle';
  const activeStageIdx = STAGES.findIndex((s) => s.key === stage);

  const validateAndSubmit = (file: File) => {
    setLocalError(null);
    if (file.size > MAX_BYTES) {
      setLocalError(`File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Maximum supported size is 50 MB.`);
      return;
    }
    if (file.size === 0) {
      setLocalError(`File "${file.name}" is empty.`);
      return;
    }
    onFileSelected(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isProcessing) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isProcessing) return;
    const file = e.dataTransfer.files?.[0];
    if (file) validateAndSubmit(file);
  };

  const displayError = localError || error;

  const getSampleIcon = (id: string) => {
    if (id.includes('nginx')) return <ServerCrash className="w-4 h-4 text-[#EF4444]" />;
    if (id.includes('jsonl')) return <FileCode2 className="w-4 h-4 text-[#F59E0B]" />;
    return <Network className="w-4 h-4 text-[#3B82F6]" />;
  };

  return (
    <main className="min-h-[calc(100vh-56px)] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[760px] space-y-8">
        {/* Title & Subtitle */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#131722] border border-[#262E40] text-xs text-[#94A3B8]">
            <Zap className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>Single-Pass Stream Engine · Algorithmic Z-Score Anomaly Detection</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F1F5F9]">
            Instant Log &amp; Packet Telemetry
          </h1>
          <p className="text-sm sm:text-base text-[#94A3B8] max-w-xl mx-auto">
            Upload server access logs, structured JSONL traces, or raw binary <code className="font-mono text-[#F1F5F9]">.pcap</code> captures to uncover traffic spikes, latency bottlenecks, and scan bursts in seconds.
          </p>
        </div>

        {/* Hero Dropzone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !isProcessing && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isProcessing) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`relative rounded-xl border-2 border-dashed p-8 sm:p-12 text-center transition-all cursor-pointer select-none ${
            isDragging
              ? 'border-[#3B82F6] bg-[#3B82F6]/10 shadow-[0_0_30px_rgba(59,130,246,0.2)]'
              : 'border-[#262E40] bg-[#131722] hover:border-[#3B82F6]/60 hover:bg-[#1C2230]/70'
          } ${isProcessing ? 'pointer-events-none' : ''}`}
        >
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".log,.txt,.jsonl,.ndjson,.csv,.tsv,.pcap"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) validateAndSubmit(file);
              e.target.value = '';
            }}
          />

          {!isProcessing ? (
            <div className="space-y-4">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#1C2230] border border-[#262E40] flex items-center justify-center text-[#3B82F6]">
                <UploadCloud className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <p className="text-lg font-semibold text-[#F1F5F9]">
                  Drop your server logs or .pcap capture here
                </p>
                <p className="text-sm text-[#94A3B8]">
                  or <span className="text-[#3B82F6] font-medium underline underline-offset-4">browse local files</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {FORMAT_BADGES.map((fmt) => (
                  <span
                    key={fmt}
                    className="px-2.5 py-0.5 rounded text-[11px] font-mono font-medium bg-[#0B0E14] text-[#94A3B8] border border-[#262E40]"
                  >
                    {fmt}
                  </span>
                ))}
                <span className="px-2.5 py-0.5 rounded text-[11px] font-mono font-medium bg-[#3B82F6]/10 text-[#3B82F6] border border-[#3B82F6]/30">
                  Up to 50MB
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-6 py-2">
              <div className="flex items-center justify-center gap-3 text-[#F1F5F9]">
                <Loader2 className="w-6 h-6 animate-spin text-[#3B82F6]" />
                <span className="text-base font-semibold">Processing telemetry stream in memory...</span>
              </div>

              {/* Deterministic Stage Stepper */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-xl mx-auto">
                {STAGES.map((st, idx) => {
                  const isDone = idx < activeStageIdx;
                  const isActive = idx === activeStageIdx;
                  return (
                    <div
                      key={st.key}
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                        isDone
                          ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                          : isActive
                            ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#F1F5F9]'
                            : 'bg-[#0B0E14] border-[#262E40] text-[#94A3B8]/60'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : isActive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#3B82F6]" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-[#262E40] shrink-0" />
                      )}
                      <span className="truncate">{st.label}</span>
                    </div>
                  );
                })}
              </div>

              {/* Loading skeleton preview */}
              <div className="grid grid-cols-4 gap-2 pt-2 opacity-50">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="h-10 rounded-md bg-[#1C2230] animate-pulse" />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Error banner */}
        {displayError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-sm text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" />
            <span>{displayError}</span>
          </div>
        )}

        {/* Recruiter Quick-Start Bar */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">
              No log file handy? Launch an instant interactive demo:
            </p>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
              Zero retention
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isProcessing}
                onClick={() => onSampleSelected(sample.id)}
                className="group text-left p-4 rounded-xl bg-[#131722] hover:bg-[#1C2230] border border-[#262E40] hover:border-[#3B82F6]/60 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="p-1.5 rounded-md bg-[#0B0E14] border border-[#262E40]">
                      {getSampleIcon(sample.id)}
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30">
                      {sample.anomalyTag}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#F1F5F9] group-hover:text-[#3B82F6] transition-colors">
                    {sample.title}
                  </h3>
                  <p className="text-xs text-[#94A3B8] leading-relaxed line-clamp-2">{sample.subtitle}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#262E40]/70 text-[11px] font-mono text-[#94A3B8]">
                  <span>{sample.eventCountLabel}</span>
                  <span className="uppercase text-[#3B82F6] group-hover:translate-x-0.5 transition-transform">
                    Load →
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
