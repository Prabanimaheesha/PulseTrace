import { Activity, Github, ShieldCheck } from 'lucide-react';

interface TopNavProps {
  onLogoClick?: () => void;
}

export function TopNav({ onLogoClick }: TopNavProps) {
  return (
    <header className="h-14 border-b border-[#262E40] bg-[#0B0E14]/95 backdrop-blur-sm sticky top-0 z-30">
      <div className="max-w-[1600px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onLogoClick}
            className="flex items-center gap-2.5 text-left group cursor-pointer focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-[#3B82F6]/15 border border-[#3B82F6]/40 flex items-center justify-center text-[#3B82F6] group-hover:bg-[#3B82F6]/25 transition-colors">
              <Activity className="w-4 h-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-[#F1F5F9]">PulseTrace</span>
          </button>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium font-mono bg-[#1C2230] text-[#94A3B8] border border-[#262E40]">
            v1.0 Stateless
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div
            className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25"
            title="100% Stateless: Files are processed in volatile memory and never stored."
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>100% Stateless: Processed in volatile memory, never stored</span>
          </div>
          <div className="flex md:hidden items-center gap-1 px-2.5 py-1 rounded-full text-[11px] bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25">
            <ShieldCheck className="w-3 h-3" />
            <span>Zero-DB</span>
          </div>
          <a
            href="https://github.com/pulsetrace/pulsetrace"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9] bg-[#131722] hover:bg-[#1C2230] border border-[#262E40] transition-colors"
          >
            <Github className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
        </div>
      </div>
    </header>
  );
}
