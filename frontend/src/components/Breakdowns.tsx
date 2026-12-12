import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { DistributionItem, TopEndpointItem, TopSourceItem } from '../types/pulsetrace';
import { formatBytes } from '../utils/exportReport';

interface BreakdownsProps {
  isPcap: boolean;
  hasLatency: boolean;
  distribution: DistributionItem[];
  topSources: TopSourceItem[];
  topEndpoints: TopEndpointItem[];
  activeStatusOrProtocol: string | null;
  activeSourceIp: string | null;
  activeEndpoint: string | null;
  onSelectStatusOrProtocol: (val: string | null) => void;
  onSelectSourceIp: (ip: string | null) => void;
  onSelectEndpoint: (ep: string | null) => void;
}

const CATEGORY_COLORS: Record<DistributionItem['category'], string[]> = {
  ok: ['#10B981', '#059669', '#34D399'],
  warn: ['#F59E0B', '#D97706', '#FBBF24'],
  crit: ['#EF4444', '#DC2626', '#F87171'],
  info: ['#3B82F6', '#60A5FA', '#818CF8'],
};

export function Breakdowns({
  isPcap,
  hasLatency,
  distribution,
  topSources,
  topEndpoints,
  activeStatusOrProtocol,
  activeSourceIp,
  activeEndpoint,
  onSelectStatusOrProtocol,
  onSelectSourceIp,
  onSelectEndpoint,
}: BreakdownsProps) {
  const [activeTab, setActiveTab] = useState<'sources' | 'endpoints'>('sources');

  const colorCounts: Record<string, number> = { ok: 0, warn: 0, crit: 0, info: 0 };
  const sliceColors = distribution.map((d) => {
    const idx = colorCounts[d.category] % CATEGORY_COLORS[d.category].length;
    colorCounts[d.category]++;
    return CATEGORY_COLORS[d.category][idx];
  });

  const maxSourceCount = Math.max(1, ...topSources.map((s) => s.count));
  const maxEndpointCount = Math.max(1, ...topEndpoints.map((e) => e.count));

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 4 Columns: Status / Protocol Donut */}
      <div className="lg:col-span-4 rounded-xl bg-[#131722] border border-[#262E40] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              {isPcap ? 'Protocol Distribution' : 'HTTP Status Distribution'}
            </h2>
            <p className="text-xs text-[#94A3B8]">Click a segment to filter table</p>
          </div>
          {activeStatusOrProtocol && (
            <button
              type="button"
              onClick={() => onSelectStatusOrProtocol(null)}
              className="text-[11px] font-mono text-[#3B82F6] hover:underline cursor-pointer"
            >
              Clear ({activeStatusOrProtocol})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 items-center gap-3 flex-1">
          <div className="h-[180px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={distribution}
                  dataKey="count"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={74}
                  paddingAngle={2}
                  stroke="#131722"
                  strokeWidth={2}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const name = entry?.name as string | undefined;
                    if (!name) return;
                    onSelectStatusOrProtocol(activeStatusOrProtocol === name ? null : name);
                  }}
                >
                  {distribution.map((item, idx) => (
                    <Cell
                      key={item.name}
                      fill={sliceColors[idx]}
                      opacity={activeStatusOrProtocol && activeStatusOrProtocol !== item.name ? 0.35 : 1}
                      className="cursor-pointer outline-none"
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload as DistributionItem;
                    return (
                      <div className="rounded-md bg-[#0B0E14] border border-[#262E40] px-2.5 py-1.5 text-xs font-mono text-[#F1F5F9]">
                        {item.name}: {item.count.toLocaleString()} ({item.percentage}%)
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5">
            {distribution.slice(0, 6).map((item, idx) => {
              const isActive = activeStatusOrProtocol === item.name;
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => onSelectStatusOrProtocol(isActive ? null : item.name)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                    isActive ? 'bg-[#3B82F6]/20 text-[#F1F5F9]' : 'hover:bg-[#1C2230] text-[#94A3B8]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: sliceColors[idx] }} />
                    <span className="text-[#F1F5F9] truncate">{item.name}</span>
                  </span>
                  <span className="tabular-nums shrink-0">{item.percentage}%</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 8 Columns: Top Source IPs / Endpoints */}
      <div className="lg:col-span-8 rounded-xl bg-[#131722] border border-[#262E40] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              {activeTab === 'sources' ? 'Top Source IPs' : isPcap ? 'Top Destination Ports' : 'Top Endpoints'}
            </h2>
            <p className="text-xs text-[#94A3B8]">Click any row to filter raw events</p>
          </div>

          <div className="inline-flex rounded-lg bg-[#0B0E14] p-0.5 border border-[#262E40]">
            <button
              type="button"
              onClick={() => setActiveTab('sources')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'sources' ? 'bg-[#1C2230] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Source IPs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('endpoints')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'endpoints' ? 'bg-[#1C2230] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {isPcap ? 'Destinations' : 'Endpoints'}
            </button>
          </div>
        </div>

        {activeTab === 'sources' ? (
          <div className="space-y-2">
            {topSources.slice(0, 6).map((src) => {
              const pctWidth = Math.max(4, Math.round((src.count / maxSourceCount) * 100));
              const isSelected = activeSourceIp === src.source;
              return (
                <button
                  key={src.source}
                  type="button"
                  onClick={() => onSelectSourceIp(isSelected ? null : src.source)}
                  className={`w-full text-left rounded-lg p-2 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50'
                      : 'bg-[#0B0E14]/70 border-[#262E40]/70 hover:bg-[#1C2230]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono mb-1.5">
                    <span className="text-[#F1F5F9] font-medium truncate">{src.source}</span>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="text-[#94A3B8]">{formatBytes(src.totalBytes)}</span>
                      <span className={src.errorRate > 20 ? 'text-[#EF4444]' : 'text-[#94A3B8]'}>
                        {src.errorRate}% err
                      </span>
                      <span className="text-[#F1F5F9] font-semibold w-16 text-right">
                        {src.count.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#1C2230] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${src.errorRate > 20 ? 'bg-[#EF4444]' : 'bg-[#3B82F6]'}`}
                      style={{ width: `${pctWidth}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {topEndpoints.slice(0, 6).map((ep) => {
              const pctWidth = Math.max(4, Math.round((ep.count / maxEndpointCount) * 100));
              const isSelected = activeEndpoint === ep.destination;
              return (
                <button
                  key={ep.destination}
                  type="button"
                  onClick={() => onSelectEndpoint(isSelected ? null : ep.destination)}
                  className={`w-full text-left rounded-lg p-2 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50'
                      : 'bg-[#0B0E14]/70 border-[#262E40]/70 hover:bg-[#1C2230]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono mb-1.5">
                    <span className="text-[#F1F5F9] font-medium truncate">{ep.destination}</span>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      {hasLatency && ep.p95LatencyMs !== null && (
                        <span className="text-[#F59E0B]">P95 {ep.p95LatencyMs}ms</span>
                      )}
                      <span className={ep.errorRate > 15 ? 'text-[#EF4444]' : 'text-[#94A3B8]'}>
                        {ep.errorRate}% err
                      </span>
                      <span className="text-[#F1F5F9] font-semibold w-16 text-right">
                        {ep.count.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#1C2230] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${ep.errorRate > 15 ? 'bg-[#EF4444]' : 'bg-[#10B981]'}`}
                      style={{ width: `${pctWidth}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
