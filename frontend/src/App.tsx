import { useEffect, useState } from 'react';
import { AnomalyFeed } from './components/AnomalyFeed';
import { Breakdowns } from './components/Breakdowns';
import { DashboardHeader } from './components/DashboardHeader';
import { Dropzone } from './components/Dropzone';
import { KpiGrid } from './components/KpiGrid';
import { LogDetailDrawer } from './components/LogDetailDrawer';
import { TimeSeriesChart } from './components/TimeSeriesChart';
import { TopNav } from './components/TopNav';
import { VirtualLogTable } from './components/VirtualLogTable';
import { useLogFilters } from './hooks/useLogFilters';
import type {
  AnalysisResponse,
  AnomalyInsight,
  ProcessingStage,
  SampleDatasetInfo,
  UnifiedEvent,
} from './types/pulsetrace';
import { exportFilteredCsv, exportFilteredJson, exportIncidentMarkdown } from './utils/exportReport';

const FALLBACK_SAMPLES: SampleDatasetInfo[] = [
  {
    id: 'ecommerce-nginx',
    title: 'E-Commerce Nginx Traffic Spike',
    subtitle: '25,000 access log lines with 502 Bad Gateway bursts, checkout latency degradation & DDoS flood',
    format: 'nginx',
    eventCountLabel: '25,000 lines',
    anomalyTag: '502 Burst + DDoS',
    filename: 'ecommerce-nginx-spike.log',
  },
  {
    id: 'microservices-jsonl',
    title: 'Microservices JSONL Trace',
    subtitle: '15,000 structured JSONL spans capturing a cascading DB connection pool timeout',
    format: 'jsonl',
    eventCountLabel: '15,000 lines',
    anomalyTag: 'DB Timeout Cascade',
    filename: 'microservices-trace.jsonl',
  },
  {
    id: 'suspicious-pcap',
    title: 'Suspicious Network Capture',
    subtitle: '5,000 binary Ethernet/IPv4/TCP/UDP packets featuring a stealth SYN flood & port scan',
    format: 'pcap',
    eventCountLabel: '5,000 packets',
    anomalyTag: 'SYN Flood & Scan',
    filename: 'suspicious-capture.pcap',
  },
];

export function App() {
  const [samples, setSamples] = useState<SampleDatasetInfo[]>(FALLBACK_SAMPLES);
  const [stage, setStage] = useState<ProcessingStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<UnifiedEvent | null>(null);

  const {
    filters,
    setFilters,
    resetFilters,
    hasActiveFilters,
    filteredEvents,
    filterDurationMs,
    regexError,
  } = useLogFilters(analysis?.events ?? [], analysis?.meta.isPcap ?? false);

  useEffect(() => {
    fetch('/api/samples')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.samples?.length) setSamples(data.samples);
      })
      .catch(() => {
        // Keep fallback sample metadata if backend isn't reachable yet
      });
  }, []);

  const runWithStageFeedback = async (fetcher: () => Promise<Response>) => {
    setError(null);
    setStage('uploading');
    const t1 = setTimeout(() => setStage((s) => (s === 'uploading' ? 'detecting' : s)), 120);
    const t2 = setTimeout(() => setStage((s) => (s === 'detecting' ? 'analyzing' : s)), 260);

    try {
      const res = await fetcher();
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Analysis failed with status ${res.status}`);
      }
      setStage('rendering');
      resetFilters();
      setSelectedEvent(null);
      setAnalysis(body as AnalysisResponse);
      setStage('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error analyzing file.');
      setStage('idle');
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
    }
  };

  const handleFileSelected = (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    void runWithStageFeedback(() =>
      fetch('/api/analyze', {
        method: 'POST',
        body: formData,
      }),
    );
  };

  const handleSampleSelected = (sampleId: string) => {
    void runWithStageFeedback(() => fetch(`/api/samples/${encodeURIComponent(sampleId)}`));
  };

  const handleFilterToAnomaly = (anomaly: AnomalyInsight) => {
    setFilters((prev) => ({
      ...prev,
      severity: 'ALL',
      search: '',
      statusOrProtocol: null,
      sourceIp: anomaly.sourceIp ?? null,
      endpoint: anomaly.endpoint ?? null,
      timeWindow:
        anomaly.startMs !== undefined && anomaly.endMs !== undefined
          ? {
              startMs: anomaly.startMs,
              endMs: anomaly.endMs,
              label: anomaly.title,
            }
          : null,
    }));
  };

  const handleResetToUpload = () => {
    setAnalysis(null);
    setSelectedEvent(null);
    setError(null);
    setStage('idle');
    resetFilters();
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F1F5F9]">
      <TopNav onLogoClick={handleResetToUpload} />

      {!analysis ? (
        <Dropzone
          samples={samples}
          stage={stage}
          error={error}
          onFileSelected={handleFileSelected}
          onSampleSelected={handleSampleSelected}
        />
      ) : (
        <>
          <DashboardHeader
            meta={analysis.meta}
            filters={filters}
            regexError={regexError}
            hasActiveFilters={hasActiveFilters}
            onSearchChange={(search) => setFilters((p) => ({ ...p, search }))}
            onSeverityChange={(severity) => setFilters((p) => ({ ...p, severity }))}
            onClearIp={() => setFilters((p) => ({ ...p, sourceIp: null }))}
            onClearEndpoint={() => setFilters((p) => ({ ...p, endpoint: null }))}
            onClearStatus={() => setFilters((p) => ({ ...p, statusOrProtocol: null }))}
            onClearTimeWindow={() => setFilters((p) => ({ ...p, timeWindow: null }))}
            onResetAll={resetFilters}
            onExportCsv={() => exportFilteredCsv(filteredEvents, analysis.meta.filename)}
            onExportJson={() => exportFilteredJson(filteredEvents, analysis.meta.filename)}
            onExportMarkdown={() => exportIncidentMarkdown(analysis, filteredEvents.length)}
            onUploadNew={handleResetToUpload}
          />

          <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-5 space-y-5">
            {/* Row 1: Executive KPI Grid */}
            <KpiGrid
              kpis={analysis.kpis}
              meta={analysis.meta}
              timeSeries={analysis.timeSeries}
              anomalyCount={analysis.anomalies.length}
              onJumpToAnomalies={() => {
                document.getElementById('anomaly-insights-panel')?.scrollIntoView({ behavior: 'smooth' });
              }}
            />

            {/* Row 2: Visual Telemetry & Anomaly Insights (12-Column Grid) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8">
                <TimeSeriesChart
                  buckets={analysis.timeSeries}
                  activeTimeWindow={filters.timeWindow}
                  onSelectTimeWindow={(timeWindow) => setFilters((p) => ({ ...p, timeWindow }))}
                />
              </div>
              <div className="lg:col-span-4">
                <AnomalyFeed anomalies={analysis.anomalies} onFilterToAnomaly={handleFilterToAnomaly} />
              </div>
            </section>

            {/* Row 3: Breakdowns (12-Column Grid) */}
            <Breakdowns
              isPcap={analysis.meta.isPcap}
              hasLatency={analysis.meta.hasLatency}
              distribution={analysis.statusDistribution}
              topSources={analysis.topSources}
              topEndpoints={analysis.topEndpoints}
              activeStatusOrProtocol={filters.statusOrProtocol}
              activeSourceIp={filters.sourceIp}
              activeEndpoint={filters.endpoint}
              onSelectStatusOrProtocol={(statusOrProtocol) =>
                setFilters((p) => ({ ...p, statusOrProtocol }))
              }
              onSelectSourceIp={(sourceIp) => setFilters((p) => ({ ...p, sourceIp }))}
              onSelectEndpoint={(endpoint) => setFilters((p) => ({ ...p, endpoint }))}
            />

            {/* Row 4: Virtualized Log & Packet Explorer */}
            <VirtualLogTable
              events={filteredEvents}
              totalCount={analysis.events.length}
              isPcap={analysis.meta.isPcap}
              hasLatency={analysis.meta.hasLatency}
              filterDurationMs={filterDurationMs}
              selectedEventId={selectedEvent?.id ?? null}
              onSelectEvent={setSelectedEvent}
              onResetFilters={resetFilters}
            />
          </main>

          <LogDetailDrawer event={selectedEvent} onClose={() => setSelectedEvent(null)} />
        </>
      )}
    </div>
  );
}

export default App;
