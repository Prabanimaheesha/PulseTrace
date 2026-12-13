# Beginner's Guide to PulseTrace

Welcome to **PulseTrace**! This guide walks you through what PulseTrace does, how to run it on your computer, how to use the dashboard, and how the codebase is organized—even if you are new to log analysis, network packets, or full-stack TypeScript apps.

---

## 1. What Is PulseTrace?

**PulseTrace** is a browser-based **log and network packet analyzer**. Instead of reading tens of thousands of raw text lines or binary network packets by hand, you upload a file (or click a built-in demo), and PulseTrace turns it into:
- **Summary metrics (KPIs):** total events, error rate, latency percentiles (P50/P95/P99), and unique source IPs.
- **Interactive charts:** traffic over time, HTTP status codes or network protocols, and busiest IPs/endpoints.
- **Automatic anomaly alerts:** spikes in errors, rapid flood/port-scan bursts, and slow endpoints—computed with math directly in code (no external AI APIs).
- **A fast event table:** smoothly scrolls through 100,000+ rows in the browser.

### What "Stateless & Database-Free" Means
PulseTrace has **no database and no user login**. When you upload a file:
1. The backend reads it as a memory stream (up to **50 MB**).
2. It parses and analyzes the events in RAM.
3. It sends compressed JSON back to your browser and forgets the file immediately—nothing is saved to disk.

---

## 2. Prerequisites

Before running PulseTrace locally, make sure you have:
- **Node.js** (v22 or newer recommended; tested on Node v24.11.1) and **npm** (installed with Node.js).
- **Docker** (optional, only needed if you want to build and run the containerized version).

Check your versions in a terminal:
```bash
node -v
npm -v
```

---

## 3. How to Run PulseTrace

### Option A: Development Mode (Best if you are editing code)
Development mode runs the **backend** (port `4000`) and **frontend** (port `5173`) separately with automatic reload when you edit files.

1. **Install dependencies** (only needed the first time):
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. **Start the backend** in terminal 1:
   ```bash
   npm run dev:backend
   ```
3. **Start the frontend** in terminal 2:
   ```bash
   npm run dev:frontend
   ```
4. Open **`http://localhost:5173`** in your browser. Vite automatically forwards `/api/*` requests to the backend on port `4000` (configured in `frontend/vite.config.ts`).

### Option B: Production Single-Server Mode (Best for trying it out)
In production mode, the frontend is compiled into static files (`frontend/dist`) and served directly by the Fastify backend on one port.

```bash
npm run build
npm run start
```
Then open **`http://localhost:4000`** in your browser.

### Option C: Docker Container
The root `Dockerfile` uses a multi-stage build (excluded files are listed in `.dockerignore` such as `node_modules` and `dist` folders, while keeping `backend/samples/*.log` bundled):

```bash
docker build -t pulsetrace .
docker run -p 4000:4000 pulsetrace
```
Then open **`http://localhost:4000`**.

---

## 4. Using the Dashboard (Step by Step)

### Step 1: Load Data (Landing Screen)
You have two ways to start:
- **Click one of the 3 built-in demo cards** (no file required):
  1. **E-Commerce Nginx Traffic Spike** (`25,000 lines`) — web server access logs with a 502 Bad Gateway burst, DDoS flood, and slow checkout endpoint.
  2. **Microservices JSONL Trace** (`15,000 lines`) — structured JSON logs showing a database connection pool timeout cascade.
  3. **Suspicious Network Capture** (`5,000 packets`) — a real binary `.pcap` file containing a SYN flood and port scan from `185.220.101.47`.
- **Upload your own file** (up to **50 MB**) by dragging and dropping onto the dropzone or clicking to browse. Supported formats:
  - `.log` / `.txt` (Nginx or Apache access & error logs)
  - `.jsonl` / `.ndjson` (newline-delimited JSON logs)
  - `.csv` / `.tsv` (comma- or tab-separated logs with headers)
  - `.pcap` (standard libpcap binary network captures)

### Step 2: Read the Top KPIs
Once loaded, the top 4 cards show:
1. **Total Events / Packets** and throughput (`req/s` or `pkt/s`), unique source IPs, and total bytes.
2. **Error Rate** (turns red if above `5%`) with a mini sparkline trend.
3. **P95 Latency** (the response time that 95% of requests beat) for web/JSONL logs, or **Avg Packet Size** for `.pcap` captures.
4. **Detected Anomalies** — click this card to scroll straight to the **Automated Insights** panel.

### Step 3: Explore Trends & Anomalies
- **Time-Series Chart:** Bars are stacked by severity (`Info/OK` in green, `Warn` in yellow, `Error/Crit` in red). Red shaded bands mark time buckets flagged as statistical anomalies.
  - **Tip (Brush & Zoom):** Click and drag horizontally across any spike on the chart to filter the event table below to that exact time window.
- **Automated Insights Panel:** Lists plain-English descriptions of detected anomalies. Click **`Filter to Anomaly`** on any card to isolate the matching IP, endpoint, or time window.
- **Breakdowns:** Click any slice in the **Status / Protocol** donut chart or any bar in **Top Source IPs / Endpoints** to filter the raw log table.

### Step 4: Search, Inspect & Export
- **Instant Local Filtering:** Filtering happens entirely in browser memory (`frontend/src/hooks/useLogFilters.ts`).
  - Press **`/`** or **`Ctrl+K`** (`Cmd+K` on Mac) to focus the search bar.
  - Type plain text (like `502` or `/checkout`) or a regex surrounded by slashes (like `/50[234]/`).
  - Toggle severity pills (`ALL`, `INFO`, `WARN`, `ERROR`, `CRITICAL`).
  - If your filters return 0 rows, click **`Reset All Filters`**.
- **Row Inspector Drawer:** Click any row in the virtualized table to open the right-hand drawer showing the raw log/packet line, the normalized JSON fields, and a **`Copy Raw`** button. Press **`Esc`** to close it.
- **Export Report:** Click **`Export Report`** in the sticky header to download:
  - **Incident Summary (`.md`)** — a formatted Markdown report with KPIs, anomalies, and top talkers.
  - **Filtered Events (`.csv` or `.json`)** — only the events currently matching your filters.

---

## 5. Codebase Tour

PulseTrace is split into two main folders managed from the root `package.json`:

```text
PulseTrace/
├── package.json              # Root shortcuts (dev:backend, dev:frontend, build, start, test)
├── Dockerfile                # Multi-stage container build (frontend + backend in one image)
├── .dockerignore             # Keeps local node_modules/dist out of Docker build context
├── .gitignore                # Files excluded from Git
├── backend/
│   ├── samples/              # Generated demo .log, .jsonl, and .pcap files
│   ├── src/
│   │   ├── server.ts         # Fastify setup (CORS, gzip/brotli, 50MB multipart, static UI)
│   │   ├── types.ts          # Shared backend TypeScript interfaces (UnifiedEvent, etc.)
│   │   ├── routes/
│   │   │   └── analyze.ts    # /api/health, /api/samples, /api/samples/:id, /api/analyze
│   │   ├── parsers/
│   │   │   ├── detect.ts     # Magic-byte (.pcap) & 20-line text format auto-detection
│   │   │   ├── streamPipeline.ts # Streams chunks into the right parser (50MB guard)
│   │   │   ├── nginxParser.ts    # Nginx & Apache access/error log regex parser
│   │   │   ├── jsonlParser.ts    # Newline-delimited JSON parser
│   │   │   ├── csvParser.ts      # Header-aware CSV/TSV parser
│   │   │   ├── pcapParser.ts     # Binary Ethernet/IPv4/IPv6/TCP/UDP/ICMP dissector
│   │   │   └── utils.ts          # Date parsing & severity normalization helpers
│   │   ├── engine/
│   │   │   └── aggregator.ts     # Bucketing, percentiles & 3 anomaly detection algorithms
│   │   └── scripts/
│   │       └── generateSamples.ts # Script that builds the 3 bundled sample files
│   └── tests/
│       └── pulsetrace.test.ts    # Unit & API integration tests
└── frontend/
    └── src/
        ├── App.tsx               # Main state: switches between Dropzone and Dashboard
        ├── types/pulsetrace.ts   # Frontend TypeScript interfaces
        ├── hooks/useLogFilters.ts # Fast client-side search, regex & cross-filtering
        ├── utils/exportReport.ts # Generates .csv, .json, and .md downloads in browser
        └── components/
            ├── TopNav.tsx            # Top navigation bar + stateless privacy badge
            ├── Dropzone.tsx          # Drag-and-drop upload, stage stepper & demo cards
            ├── DashboardHeader.tsx   # Sticky search bar, severity pills & export menu
            ├── KpiGrid.tsx           # 4 executive KPI cards + error sparkline
            ├── TimeSeriesChart.tsx   # Stacked Recharts timeline with drag-to-brush
            ├── AnomalyFeed.tsx       # Automated diagnostic insight cards
            ├── Breakdowns.tsx        # Status/protocol donut + top IPs/endpoints bars
            ├── VirtualLogTable.tsx   # TanStack Virtual 60fps table for 100k+ rows
            └── LogDetailDrawer.tsx   # Slide-over raw + normalized JSON event inspector
```

### How the 3 Anomaly Rules Work (`backend/src/engine/aggregator.ts`)
1. **Error Spikes (`SPIKE`):** Groups events into 30–60 equidistant time buckets, computes the average error count ($\mu$) and standard deviation ($\sigma$), and flags buckets exceeding $\mu + 2.5\sigma$ (with at least 5 errors).
2. **Brute-Force / Port Scan (`BRUTE_FORCE_OR_SCAN`):** Slides a 10-second window across each source IP's timestamps and flags IPs sending $> 100$ requests/packets in 10 seconds where $> 50\%$ are errors, warnings, or pure TCP `SYN` packets.
3. **Latency Degradation (`LATENCY_DEGRADATION`):** Compares each endpoint's 95th-percentile latency against the global median (`p50LatencyMs`) and flags endpoints slower than $3\times$ the median (with at least 5 events).

---

## 6. Useful Maintenance Commands

- **Run backend tests:**
  ```bash
  npm run test
  ```
- **Regenerate the 3 bundled sample datasets** (writes into `backend/samples/`):
  ```bash
  npm --prefix backend run generate-samples
  ```
- **Type-check & build both frontend and backend:**
  ```bash
  npm run build
  ```
