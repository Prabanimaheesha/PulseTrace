import type { AnalysisResponse, UnifiedEvent } from '../types/pulsetrace';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimeShort(iso: string): string {
  // Fast slice for ISO-8601 "2026-12-12T18:04:22.120Z" -> "18:04:22.120"
  if (iso.length >= 23 && iso[10] === 'T') {
    return iso.slice(11, 23);
  }
  return iso;
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportFilteredJson(events: UnifiedEvent[], sourceFilename: string): void {
  const base = sourceFilename.replace(/\.[^.]+$/, '');
  triggerDownload(`${base}-filtered.json`, JSON.stringify(events, null, 2), 'application/json');
}

export function exportFilteredCsv(events: UnifiedEvent[], sourceFilename: string): void {
  const base = sourceFilename.replace(/\.[^.]+$/, '');
  const header = 'id,timestamp,severity,source,protocolOrMethod,destination,statusOrFlag,latencyMs,bytes';
  const escape = (val: string | number | null) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  const rows = events.map((ev) =>
    [
      ev.id,
      ev.timestamp,
      ev.severity,
      escape(ev.source),
      escape(ev.protocolOrMethod),
      escape(ev.destination),
      escape(ev.statusOrFlag),
      ev.latencyMs ?? '',
      ev.bytes,
    ].join(','),
  );
  triggerDownload(`${base}-filtered.csv`, [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
}

export function exportIncidentMarkdown(analysis: AnalysisResponse, filteredCount: number): void {
  const { meta, kpis, anomalies, topSources, topEndpoints } = analysis;
  const base = meta.filename.replace(/\.[^.]+$/, '');
  const lines: string[] = [
    `# PulseTrace Incident Summary Report`,
    ``,
    `- **Source File:** \`${meta.filename}\` (${meta.format.toUpperCase()}, ${formatBytes(meta.fileSizeBytes)})`,
    `- **Analyzed At:** ${new Date().toISOString()}`,
    `- **Parse Duration:** ${meta.parseTimeMs} ms`,
    `- **Events Analyzed:** ${meta.totalEvents.toLocaleString()} (Unparsed: ${meta.unparsedCount.toLocaleString()}, Currently Filtered: ${filteredCount.toLocaleString()})`,
    ``,
    `## Executive KPIs`,
    `| Metric | Value |`,
    `| :--- | :--- |`,
    `| Total Events | ${kpis.totalEvents.toLocaleString()} (${kpis.throughputPerSec} /sec) |`,
    `| Error Rate | ${kpis.errorRate}% (${kpis.errorCount.toLocaleString()} errors) |`,
    `| Unique Source IPs | ${kpis.uniqueSources.toLocaleString()} |`,
    `| Total Bandwidth | ${formatBytes(kpis.totalBytes)} (Avg ${kpis.avgPacketBytes} B/event) |`,
    kpis.p95LatencyMs !== null
      ? `| Latency (P50 / P95 / P99) | ${kpis.p50LatencyMs}ms / ${kpis.p95LatencyMs}ms / ${kpis.p99LatencyMs}ms |`
      : `| Avg Packet Size | ${kpis.avgPacketBytes} B |`,
    ``,
    `## Detected Anomalies (${anomalies.length})`,
    ...(anomalies.length === 0
      ? ['No statistical anomalies detected above baseline thresholds.']
      : anomalies.map((a, idx) => `${idx + 1}. **[${a.severity}] ${a.title}** — ${a.description}`)),
    ``,
    `## Top Source IPs`,
    `| Source | Events | Errors | Error Rate |`,
    `| :--- | ---: | ---: | ---: |`,
    ...topSources.slice(0, 5).map((s) => `| \`${s.source}\` | ${s.count.toLocaleString()} | ${s.errorCount.toLocaleString()} | ${s.errorRate}% |`),
    ``,
    `## Top Endpoints / Destinations`,
    `| Destination | Events | Errors | P95 Latency |`,
    `| :--- | ---: | ---: | ---: |`,
    ...topEndpoints
      .slice(0, 5)
      .map(
        (e) =>
          `| \`${e.destination}\` | ${e.count.toLocaleString()} | ${e.errorCount.toLocaleString()} | ${
            e.p95LatencyMs !== null ? `${e.p95LatencyMs}ms` : '-'
          } |`,
      ),
  ];

  triggerDownload(`${base}-incident-report.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
}
