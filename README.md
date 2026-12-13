# PulseTrace — Automated Log & Packet Analyzer Dashboard

![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5.2-000000?style=flat-square&logo=fastify&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ED?style=flat-square&logo=docker&logoColor=white)
![Architecture](https://img.shields.io/badge/Storage-100%25_Stateless_RAM-10B981?style=flat-square)

**PulseTrace** is a stateless, zero-database, full-stack log and network packet analyzer engineered for instant observability. Upload raw web server logs (`Nginx`, `Apache`), structured application traces (`JSONL`/`NDJSON`), tabular logs (`CSV`/`TSV`), or binary packet captures (`.pcap`)—or launch one of three bundled incident datasets in a single click—to visualize traffic spikes, latency degradation, HTTP/protocol distributions, and security scan bursts in seconds.

> **Zero Friction & Zero Retention:** Built with a single-pass RAM-only streaming pipeline—files up to **50 MB** are parsed, aggregated, and returned as compressed JSON without authentication, external APIs, or disk/database persistence.

---

## Key Features

- **Multi-Format Auto-Detection & Binary `.pcap` Dissection:**
  - Automatically detects format via binary magic bytes (`0xa1b2c3d4` / `0xd4c3b2a1` / nanosecond `.pcap`) or by sampling the first 20 non-empty text lines.
  - Custom chunk-boundary-safe binary `.pcap` dissector supporting Ethernet II, Raw IP, Linux SLL, and Loopback link types across IPv4/IPv6, TCP flags (`SYN`, `ACK`, `RST`, `FIN`, `PSH`), UDP/DNS/QUIC, and ICMP.
  - Resilient to malformed lines (tracked under `unparsedCount` with `severity: "UNKNOWN"`).
- **Algorithmic Anomaly Detection (No External AI APIs):**
  - **Traffic & Error Spikes:** Dynamic 30–60 equidistant time buckets flagging error surges exceeding $\mu + 2.5\sigma$.
  - **Brute-Force & Port Scan Detection:** Sliding 10-second window per source IP flagging $> 100$ requests/packets with $> 50\%$ failure or pure TCP `SYN` ratio.
  - **Latency Degradation:** Flags endpoints whose P95 latency exceeds $3\times$ the global median (`P50`).
- **Observability Dark-Mode Dashboard:**
  - **Interactive Time-Series Chart:** Stacked severity bars with red anomaly bands and click-and-drag brush selection to cross-filter raw events.
  - **60fps Virtualized Explorer:** Powered by `@tanstack/react-virtual` to scroll smoothly through 100,000+ events, paired with a slide-over raw/JSON inspector drawer (`Esc` to close).
  - **Instant Local Filtering & Exports:** Client-side search and `/regex/` filtering (`/` or `Ctrl/Cmd+K`), severity toggles, and one-click exports (`.md` Incident Summary, `.csv`, `.json`).
- **3 One-Click Demo Datasets (Bundled):**
  1. **E-Commerce Nginx Traffic Spike** (`25,000` lines — 502 Bad Gateway bursts, checkout latency degradation & DDoS flood)
  2. **Microservices JSONL Trace** (`15,000` lines — cascading database connection pool timeouts)
  3. **Suspicious Network Capture** (`5,000` binary packets — stealth SYN flood & port scan)

---

## Stateless RAM-Only System Architecture

PulseTrace processes every upload in volatile memory using a **Stateless Stream-to-JSON Pipeline**. No temporary files are written to disk, and server memory is eligible for garbage collection as soon as the HTTP response completes.

```text
+-----------------------------------------------------------------------------------+
|                               BROWSER (React 19 SPA)                              |
|  Drag & Drop (<=50MB) / Sample Picker                                             |
|        |                                                                          |
|        v  POST /api/analyze (multipart/form-data) or GET /api/samples/:id         |
+--------|--------------------------------------------------------------------------+
         |
         v
+-----------------------------------------------------------------------------------+
|                        FASTIFY API SERVER (Volatile RAM Only)                     |
|                                                                                   |
|  [1. Stream Guard] ──> Enforces 50 MB limit on incoming byte chunks               |
|         |                                                                         |
|         v                                                                         |
|  [2. Auto-Detector] ──> Magic bytes (.pcap) OR first 20 text lines                |
|         |                                                                         |
|         +---> Binary .pcap ----> StreamingPcapParser (chunk-safe L2/L3/L4)        |
|         +---> Nginx / Apache --> Regex Access & Error Stream Parser               |
|         +---> JSONL / NDJSON --> Structured Field Normalizer                      |
|         +---> CSV / TSV -------> Header-Inferred Delimited Parser                 |
|         |                                                                         |
|         v  UnifiedEvent[] (normalized in-memory event stream)                     |
|  [3. O(N) Aggregator & Anomaly Engine]                                            |
|         |-- KPIs (Throughput, Error %, P50/P95/P99 Latency, Unique IPs)           |
|         |-- 30-60 Equidistant Time Buckets + Z-Score Spikes (mu + 2.5 sigma)      |
|         |-- 10s Sliding Window Per-IP Burst / SYN Scan Detector                   |
|         '-- Endpoint P95 Latency Degradation (> 3x global median)                 |
|         |                                                                         |
|         v  @fastify/compress (gzip / brotli JSON payload)                         |
|  [4. Response Sent -> Ephemeral Buffers Immediately Garbage Collected]            |
+---------|-------------------------------------------------------------------------+
          |
          v
+-----------------------------------------------------------------------------------+
|                     CLIENT-SIDE INTERACTIVE ANALYSIS (Browser RAM)                |
|  KPI Grid -> Recharts Brush/Zoom -> Anomaly Cards -> TanStack Virtual Table       |
|  Local <50ms Regex & Cross-Filtering  |  Export .md Incident Report / .csv / .json|
+-----------------------------------------------------------------------------------+
```

> **Measured Benchmark:** Parsing and analyzing **100,000 Nginx log lines (~17.16 MB)** end-to-end via `POST /api/analyze` completes in **353 ms** parse/engine time (`803 ms` total request round-trip).

---

## Project Structure

```text
PulseTrace/
├── backend/
│   ├── samples/                  # Bundled .log, .jsonl, and .pcap demo datasets
│   ├── src/
│   │   ├── parsers/              # Auto-detection, Nginx/Apache, JSONL, CSV, binary PCAP
│   │   ├── engine/               # Single-pass O(N) aggregator & anomaly detector
│   │   ├── routes/               # /api/health, /api/samples/:id, /api/analyze
│   │   ├── scripts/              # Deterministic sample dataset generator
│   │   └── server.ts             # Fastify server (compression, multipart limits, static UI)
│   └── tests/                    # Unit & Fastify API integration tests
├── frontend/
│   └── src/
│       ├── components/           # Dropzone, KpiGrid, TimeSeriesChart, AnomalyFeed, VirtualLogTable
│       ├── hooks/                # Local client-side search, regex & cross-filter hook
│       └── utils/                # Client-side Markdown, CSV & JSON report exporter
├── Dockerfile                    # Multi-stage build serving frontend via Fastify backend
├── BEGINNER_GUIDE.md             # Detailed walkthrough for newcomers
└── package.json                  # Monorepo dev, build, start & test scripts
```

---

## Getting Started

### Prerequisites
- **Node.js** `v22+` and **npm** (or **Docker** for containerized deployment)

### Option 1: Run Locally (Production Single-Server Mode)

1. **Install dependencies** for both packages:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. **Build frontend & backend**:
   ```bash
   npm run build
   ```
3. **Start the server**:
   ```bash
   npm run start
   ```
4. Open **`http://localhost:4000`** in your browser.

### Option 2: Run Locally (Development Mode with Hot Reload)

1. Install dependencies (if not already installed):
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Start the Fastify API server (`http://localhost:4000`) and Vite dev server (`http://localhost:5173`) in separate terminals:
   ```bash
   npm run dev:backend
   ```
   ```bash
   npm run dev:frontend
   ```
3. Open **`http://localhost:5173`** (Vite proxies `/api/*` requests to port `4000`).

### Option 3: Run via Docker (Single Deployable Container)

The multi-stage [Dockerfile](file:///d:/projects/PulseTrace/Dockerfile) compiles the React frontend and Fastify backend, bundles the sample datasets, and runs a slim Node 22 Alpine image with a built-in `/api/health` check.

```bash
docker build -t pulsetrace .
docker run -p 4000:4000 pulsetrace
```
Then open **`http://localhost:4000`**.

---

## API Endpoints & Scripts

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Health and stateless status check |
| `/api/samples` | `GET` | Lists metadata for the 3 bundled demo datasets |
| `/api/samples/:id` | `GET` | Streams & analyzes a bundled sample (`ecommerce-nginx`, `microservices-jsonl`, `suspicious-pcap`) |
| `/api/analyze` | `POST` | Multipart file upload (`<= 50 MB`) streamed in RAM and returned as compressed JSON |

### Useful Commands
```bash
npm run test                                # Run backend unit & Fastify API integration tests
npm --prefix backend run generate-samples   # Regenerate the 3 bundled demo datasets
```

New to the codebase? Check out [BEGINNER_GUIDE.md](file:///d:/projects/PulseTrace/BEGINNER_GUIDE.md) for a step-by-step tour of the UI and backend modules.
