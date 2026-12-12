# PulseTrace — Automated Log & Packet Analyzer Dashboard

**PulseTrace** is a stateless, zero-database, full-stack log and network packet analyzer built for instant observability. Upload raw server logs (`Nginx`, `Apache`, `JSONL`, `CSV`) or binary packet captures (`.pcap`)—or launch one of the three bundled demo datasets—to immediately inspect time-series traffic spikes, statistical anomalies, latency degradation, and 100k+ virtualized raw events in volatile memory.

## Architecture

- **Stateless Stream-to-JSON Pipeline:** Files up to 50 MB are streamed via `multipart/form-data` directly into format-specific parsers (`Nginx/Apache`, `JSONL`, `CSV`, and a custom chunk-safe binary `.pcap` dissector) without touching disk or databases.
- **Single-Pass $O(N)$ Aggregation & Algorithmic Anomaly Detection:**
  - **Traffic / Error Spikes:** Dynamic 30–60 equidistant time buckets flagging error surges exceeding $\mu + 2.5\sigma$.
  - **Brute-Force / Port Scan Detection:** Sliding 10-second window per source IP flagging $> 100$ requests/packets with $> 50\%$ failure or SYN-only ratio.
  - **Latency Degradation:** Flags endpoints whose P95 latency exceeds $3\times$ the global median.
- **Observability Dark-Mode UI:** Built with React 19, TypeScript, Tailwind CSS, Recharts (with interactive brush/zoom cross-filtering), and TanStack Virtual for 60fps virtualized scrolling over massive datasets.

## Project Structure

```text
pulsetrace/
├── backend/
│   ├── samples/              # Bundled .log, .jsonl, and .pcap demo datasets
│   ├── src/
│   │   ├── parsers/          # Auto-detection, Nginx/Apache, JSONL, CSV, binary PCAP
│   │   ├── engine/           # Single-pass aggregator & anomaly detector
│   │   ├── routes/           # /api/health, /api/samples/:id, /api/analyze
│   │   └── server.ts         # Fastify server with compression, multipart limits & static UI
│   └── tests/                # Unit & API integration tests
├── frontend/
│   └── src/
│       ├── components/       # Dropzone, KpiGrid, TimeSeriesChart, AnomalyFeed, VirtualLogTable
│       ├── hooks/            # <50ms local client-side filtering & regex engine
│       └── utils/            # Client-side CSV, JSON & Markdown Incident Summary export
└── Dockerfile                # Multi-stage production container
```

## Quick Start

### Local Development
```bash
# 1. Install dependencies
npm --prefix backend install
npm --prefix frontend install

# 2. Run backend (port 4000) and frontend (port 5173)
npm run dev:backend
npm run dev:frontend
```

### Production Build & Single-Server Run
```bash
npm run build
npm run start
# Open http://localhost:4000
```

### Docker
```bash
docker build -t pulsetrace .
docker run -p 4000:4000 pulsetrace
```
