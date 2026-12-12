import type {
  AnalysisKpis,
  AnalysisResponse,
  AnomalyInsight,
  DistributionItem,
  LogFormat,
  TimeBucket,
  TopEndpointItem,
  TopSourceItem,
  UnifiedEvent,
} from '../types.js';

function percentile(sorted: Float64Array, p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function formatBucketLabel(ms: number, spanMs: number): string {
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  if (spanMs > 24 * 3600 * 1000) {
    const mon = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${mon}/${day} ${hh}:${mm}`;
  }
  return spanMs <= 15 * 60 * 1000 ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
}

function formatWindowTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')} UTC`;
}

function classifyDistributionCategory(key: string, isPcap: boolean): 'ok' | 'warn' | 'crit' | 'info' {
  if (isPcap) {
    if (key.includes('ICMP') || key === 'ARP') return 'warn';
    if (key.includes('TLS') || key.includes('DNS') || key.includes('HTTP')) return 'ok';
    return 'info';
  }
  const code = Number(key);
  if (Number.isFinite(code)) {
    if (code >= 500) return 'crit';
    if (code >= 400 || code >= 300) return 'warn';
    if (code >= 200) return 'ok';
  }
  const upper = key.toUpperCase();
  if (upper.includes('CRIT') || upper.includes('ERR')) return 'crit';
  if (upper.includes('WARN')) return 'warn';
  if (upper.includes('INFO') || upper.includes('OK')) return 'ok';
  return 'info';
}

export function analyzeEvents(params: {
  events: UnifiedEvent[];
  filename: string;
  format: LogFormat;
  fileSizeBytes: number;
  unparsedCount: number;
  parseTimeMs: number;
}): AnalysisResponse {
  const { events, filename, format, fileSizeBytes, unparsedCount, parseTimeMs } = params;
  const isPcap = format === 'pcap';
  const totalEvents = events.length;

  if (totalEvents === 0) {
    const now = Date.now();
    return {
      meta: {
        filename,
        format,
        fileSizeBytes,
        parseTimeMs,
        totalEvents: 0,
        unparsedCount,
        hasLatency: false,
        isPcap,
        minTimestampMs: now,
        maxTimestampMs: now,
      },
      kpis: {
        totalEvents: 0,
        throughputPerSec: 0,
        errorCount: 0,
        errorRate: 0,
        p50LatencyMs: null,
        p95LatencyMs: null,
        p99LatencyMs: null,
        avgPacketBytes: 0,
        totalBytes: 0,
        uniqueSources: 0,
      },
      timeSeries: [],
      anomalies: [],
      statusDistribution: [],
      topSources: [],
      topEndpoints: [],
      events: [],
    };
  }

  // First pass: find time bounds, collect latency count, unique sources, totals
  let minTs = events[0].timestampMs;
  let maxTs = events[0].timestampMs;
  let totalBytes = 0;
  let errorCount = 0;
  let latencyCount = 0;

  const uniqueSources = new Set<string>();
  const statusMap = new Map<string, number>();
  const sourceStats = new Map<string, { count: number; errorCount: number; totalBytes: number; timestamps: number[]; failFlags: Uint8Array | number[] }>();
  const endpointStats = new Map<string, { count: number; errorCount: number; totalBytes: number; latencies: number[] }>();

  for (let i = 0; i < totalEvents; i++) {
    const ev = events[i];
    if (ev.timestampMs < minTs) minTs = ev.timestampMs;
    if (ev.timestampMs > maxTs) maxTs = ev.timestampMs;
    totalBytes += ev.bytes;
    if (ev.latencyMs !== null) latencyCount++;

    const isErr = ev.severity === 'ERROR' || ev.severity === 'CRITICAL';
    if (isErr) errorCount++;

    if (ev.source && ev.source !== '-') {
      uniqueSources.add(ev.source);
    }

    // Status or Protocol distribution
    const distKey = isPcap ? ev.protocolOrMethod : ev.statusOrFlag;
    statusMap.set(distKey, (statusMap.get(distKey) ?? 0) + 1);

    // Top sources tracking (also captures timestamps for 10s brute-force / SYN scan sliding window)
    const isFailOrSyn =
      isErr ||
      ev.severity === 'WARN' ||
      (isPcap && ev.statusOrFlag === 'SYN');

    let srcEntry = sourceStats.get(ev.source);
    if (!srcEntry) {
      srcEntry = { count: 0, errorCount: 0, totalBytes: 0, timestamps: [], failFlags: [] };
      sourceStats.set(ev.source, srcEntry);
    }
    srcEntry.count++;
    if (isErr || (isPcap && ev.statusOrFlag === 'SYN')) srcEntry.errorCount++;
    srcEntry.totalBytes += ev.bytes;
    srcEntry.timestamps.push(ev.timestampMs);
    (srcEntry.failFlags as number[]).push(isFailOrSyn ? 1 : 0);

    // Top endpoints tracking
    let epEntry = endpointStats.get(ev.destination);
    if (!epEntry) {
      epEntry = { count: 0, errorCount: 0, totalBytes: 0, latencies: [] };
      endpointStats.set(ev.destination, epEntry);
    }
    epEntry.count++;
    if (isErr) epEntry.errorCount++;
    epEntry.totalBytes += ev.bytes;
    if (ev.latencyMs !== null) epEntry.latencies.push(ev.latencyMs);
  }

  // Latency percentiles
  let p50LatencyMs: number | null = null;
  let p95LatencyMs: number | null = null;
  let p99LatencyMs: number | null = null;
  const hasLatency = latencyCount > 0;

  if (hasLatency) {
    const latArr = new Float64Array(latencyCount);
    let idx = 0;
    for (let i = 0; i < totalEvents; i++) {
      const l = events[i].latencyMs;
      if (l !== null) latArr[idx++] = l;
    }
    latArr.sort();
    p50LatencyMs = percentile(latArr, 50);
    p95LatencyMs = percentile(latArr, 95);
    p99LatencyMs = percentile(latArr, 99);
  }

  // Dynamic time-series bucketing (30 - 60 equidistant buckets)
  const rawSpanMs = Math.max(1, maxTs - minTs);
  const bucketCount = Math.min(60, Math.max(30, Math.round(totalEvents / 250) || 40));
  const bucketSizeMs = Math.max(1, Math.ceil(rawSpanMs / bucketCount));

  const buckets: TimeBucket[] = Array.from({ length: bucketCount }, (_, i) => {
    const startMs = minTs + i * bucketSizeMs;
    const endMs = i === bucketCount - 1 ? Math.max(maxTs, startMs + bucketSizeMs) : startMs + bucketSizeMs;
    return {
      bucketIndex: i,
      startMs,
      endMs,
      label: formatBucketLabel(startMs, rawSpanMs),
      total: 0,
      info: 0,
      warn: 0,
      error: 0,
      critical: 0,
      unknown: 0,
      avgLatencyMs: null,
      bytes: 0,
      isAnomaly: false,
      zScore: 0,
    };
  });

  const bucketLatSum = new Float64Array(bucketCount);
  const bucketLatCnt = new Uint32Array(bucketCount);

  for (let i = 0; i < totalEvents; i++) {
    const ev = events[i];
    const bIdx = Math.min(bucketCount - 1, Math.max(0, Math.floor((ev.timestampMs - minTs) / bucketSizeMs)));
    const b = buckets[bIdx];
    b.total++;
    b.bytes += ev.bytes;
    if (ev.severity === 'INFO') b.info++;
    else if (ev.severity === 'WARN') b.warn++;
    else if (ev.severity === 'ERROR') b.error++;
    else if (ev.severity === 'CRITICAL') b.critical++;
    else b.unknown++;

    if (ev.latencyMs !== null) {
      bucketLatSum[bIdx] += ev.latencyMs;
      bucketLatCnt[bIdx]++;
    }
  }

  for (let i = 0; i < bucketCount; i++) {
    if (bucketLatCnt[i] > 0) {
      buckets[i].avgLatencyMs = Math.round((bucketLatSum[i] / bucketLatCnt[i]) * 100) / 100;
    }
  }

  // Anomaly Detection Engine (Algorithmic, Z-score + Sliding Window + Latency)
  const anomalies: AnomalyInsight[] = [];

  // 1. Traffic / Error Spikes: error volume > mu + 2.5 * sigma
  const errorSeries = buckets.map((b) => b.error + b.critical);
  const meanErr = errorSeries.reduce((acc, v) => acc + v, 0) / bucketCount;
  const varianceErr = errorSeries.reduce((acc, v) => acc + (v - meanErr) ** 2, 0) / bucketCount;
  const stdDevErr = Math.sqrt(varianceErr);
  const spikeThreshold = meanErr + 2.5 * stdDevErr;

  const spikeBucketIndices: number[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const errVal = errorSeries[i];
    const z = stdDevErr > 0 ? (errVal - meanErr) / stdDevErr : 0;
    buckets[i].zScore = Math.round(z * 100) / 100;
    if (errVal > spikeThreshold && errVal >= 5) {
      buckets[i].isAnomaly = true;
      spikeBucketIndices.push(i);
    }
  }

  // Group contiguous spike buckets into incident insight cards
  if (spikeBucketIndices.length > 0) {
    let runStart = spikeBucketIndices[0];
    let runPrev = spikeBucketIndices[0];

    const flushSpikeRun = (startIdx: number, endIdx: number) => {
      const slice = buckets.slice(startIdx, endIdx + 1);
      const totalErrors = slice.reduce((s, b) => s + b.error + b.critical, 0);
      const peakBucket = slice.reduce((best, b) => (b.error + b.critical > best.error + best.critical ? b : best), slice[0]);
      const pctAboveMean = meanErr > 0 ? Math.round(((peakBucket.error + peakBucket.critical - meanErr) / meanErr) * 100) : 100;
      const startMs = buckets[startIdx].startMs;
      const endMs = buckets[endIdx].endMs;

      anomalies.push({
        id: `spike-${startIdx}-${endIdx}`,
        type: 'SPIKE',
        severity: 'CRITICAL',
        title: `Error Spike Detected (${totalErrors.toLocaleString()} errors)`,
        description: `Error volume surged ${pctAboveMean}% above baseline (Z=${peakBucket.zScore}σ) between ${formatWindowTime(startMs)} and ${formatWindowTime(endMs)}.`,
        startMs,
        endMs,
        metricValue: totalErrors,
      });
    };

    for (let i = 1; i < spikeBucketIndices.length; i++) {
      const idx = spikeBucketIndices[i];
      if (idx <= runPrev + 1) {
        runPrev = idx;
      } else {
        flushSpikeRun(runStart, runPrev);
        runStart = idx;
        runPrev = idx;
      }
    }
    flushSpikeRun(runStart, runPrev);
  }

  // 2. Brute-Force / Port Scan Detection: single source IP > 100 req/pkts in 10s window with > 50% failure/SYN ratio
  for (const [ip, stats] of sourceStats.entries()) {
    if (ip === '-' || ip === 'unknown' || stats.count <= 100) continue;

    // Pair & sort timestamps if not already monotonic
    const pairs = stats.timestamps.map((ts, idx) => ({ ts, fail: stats.failFlags[idx] }));
    pairs.sort((a, b) => a.ts - b.ts);

    let left = 0;
    let failInWindow = 0;
    let bestBurstCount = 0;
    let bestFailRatio = 0;
    let bestStartMs = 0;
    let bestEndMs = 0;

    for (let right = 0; right < pairs.length; right++) {
      failInWindow += pairs[right].fail;
      while (pairs[right].ts - pairs[left].ts > 10_000) {
        failInWindow -= pairs[left].fail;
        left++;
      }
      const winCount = right - left + 1;
      const failRatio = failInWindow / winCount;
      if (winCount > 100 && failRatio > 0.5 && winCount > bestBurstCount) {
        bestBurstCount = winCount;
        bestFailRatio = failRatio;
        bestStartMs = pairs[left].ts;
        bestEndMs = pairs[right].ts;
      }
    }

    if (bestBurstCount > 100) {
      const pct = Math.round(bestFailRatio * 100);
      anomalies.push({
        id: `scan-${ip}`,
        type: 'BRUTE_FORCE_OR_SCAN',
        severity: 'CRITICAL',
        title: isPcap ? `SYN Flood / Port Scan from ${ip}` : `Brute-Force / Flood from ${ip}`,
        description: `${ip} sent ${bestBurstCount.toLocaleString()} ${isPcap ? 'packets' : 'requests'} within 10s with ${pct}% ${isPcap ? 'SYN/RST' : 'failure'} ratio.`,
        startMs: bestStartMs,
        endMs: bestEndMs + 1,
        sourceIp: ip,
        metricValue: bestBurstCount,
      });
    }
  }

  // 3. Latency Degradation: endpoint P95 > 3x global median
  if (hasLatency && p50LatencyMs !== null && p50LatencyMs > 0) {
    const degradationLimit = p50LatencyMs * 3;
    for (const [ep, stats] of endpointStats.entries()) {
      if (stats.latencies.length < 5 || ep === '-') continue;
      const sortedEp = Float64Array.from(stats.latencies).sort();
      const epP95 = percentile(sortedEp, 95);
      if (epP95 !== null && epP95 > degradationLimit) {
        const multiplier = Math.round((epP95 / p50LatencyMs) * 10) / 10;
        anomalies.push({
          id: `lat-${ep}`,
          type: 'LATENCY_DEGRADATION',
          severity: 'WARN',
          title: `Latency Degradation on ${ep}`,
          description: `P95 latency reached ${epP95}ms (${multiplier}× global median of ${p50LatencyMs}ms across ${stats.latencies.length.toLocaleString()} events).`,
          endpoint: ep,
          metricValue: epP95,
        });
      }
    }
  }

  // Sort anomalies: CRITICAL first, then highest metricValue
  anomalies.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'CRITICAL' ? -1 : 1;
    return b.metricValue - a.metricValue;
  });

  // Distributions & Top Lists
  const statusDistribution: DistributionItem[] = Array.from(statusMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({
      name,
      count,
      percentage: Math.round((count / totalEvents) * 1000) / 10,
      category: classifyDistributionCategory(name, isPcap),
    }));

  const topSources: TopSourceItem[] = Array.from(sourceStats.entries())
    .filter(([src]) => src !== '-')
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([source, s]) => ({
      source,
      count: s.count,
      errorCount: s.errorCount,
      errorRate: Math.round((s.errorCount / s.count) * 1000) / 10,
      totalBytes: s.totalBytes,
    }));

  const topEndpoints: TopEndpointItem[] = Array.from(endpointStats.entries())
    .filter(([ep]) => ep !== '-')
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([destination, s]) => {
      let epP95: number | null = null;
      if (s.latencies.length > 0) {
        const sortedEp = Float64Array.from(s.latencies).sort();
        epP95 = percentile(sortedEp, 95);
      }
      return {
        destination,
        count: s.count,
        errorCount: s.errorCount,
        errorRate: Math.round((s.errorCount / s.count) * 1000) / 10,
        p95LatencyMs: epP95,
        avgBytes: Math.round(s.totalBytes / s.count),
      };
    });

  const spanSec = Math.max(1, (maxTs - minTs) / 1000);
  const kpis: AnalysisKpis = {
    totalEvents,
    throughputPerSec: Math.round((totalEvents / spanSec) * 10) / 10,
    errorCount,
    errorRate: Math.round((errorCount / totalEvents) * 1000) / 10,
    p50LatencyMs,
    p95LatencyMs,
    p99LatencyMs,
    avgPacketBytes: Math.round(totalBytes / totalEvents),
    totalBytes,
    uniqueSources: uniqueSources.size,
  };

  return {
    meta: {
      filename,
      format,
      fileSizeBytes,
      parseTimeMs,
      totalEvents,
      unparsedCount,
      hasLatency,
      isPcap,
      minTimestampMs: minTs,
      maxTimestampMs: maxTs,
    },
    kpis,
    timeSeries: buckets,
    anomalies: anomalies.slice(0, 12),
    statusDistribution,
    topSources,
    topEndpoints,
    events,
  };
}
