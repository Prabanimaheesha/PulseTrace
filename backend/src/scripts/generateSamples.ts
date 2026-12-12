import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES_DIR = path.resolve(__dirname, '../../samples');

// Deterministic PRNG (Mulberry32) so sample files are reproducible
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatClfDate(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mmm = MONTHS[d.getUTCMonth()];
  const yyyy = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${dd}/${mmm}/${yyyy}:${hh}:${mm}:${ss} +0000`;
}

function generateEcommerceNginx(outPath: string): void {
  const rng = createRng(4201);
  const totalLines = 25_000;
  const startMs = Date.UTC(2026, 11, 12, 14, 0, 0);
  const spanMs = 30 * 60 * 1000; // 30 minutes

  const normalIps = Array.from({ length: 65 }, (_, i) => `10.24.${Math.floor(i / 20) + 1}.${(i % 20) + 10}`);
  const ddosIps = ['198.51.100.44', '203.0.113.89', '192.0.2.177'];
  const endpoints = [
    { path: '/api/v1/products', method: 'GET', baseLat: 0.025, bytes: 2400 },
    { path: '/api/v1/catalog/featured', method: 'GET', baseLat: 0.032, bytes: 4820 },
    { path: '/api/v1/cart', method: 'GET', baseLat: 0.028, bytes: 1120 },
    { path: '/api/v1/cart/items', method: 'POST', baseLat: 0.055, bytes: 640 },
    { path: '/api/v1/auth/session', method: 'GET', baseLat: 0.018, bytes: 420 },
    { path: '/static/app.bundle.js', method: 'GET', baseLat: 0.008, bytes: 48200 },
    { path: '/api/v1/checkout', method: 'POST', baseLat: 0.24, bytes: 1540 },
  ];
  const agents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 Safari/605.1.15',
    'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/133.0',
  ];

  // Spike window: minute 16 to minute 19 (indices ~13,300 to 16,300)
  const lines: string[] = [];
  for (let i = 0; i < totalLines; i++) {
    const progress = i / totalLines;
    let tsMs = startMs + Math.floor(progress * spanMs + rng() * 120);

    // Compress spike burst into tight timestamps for realistic Z-score & 10s flood detection
    const inBurst = i >= 13_400 && i < 15_900;
    if (inBurst) {
      // Concentrate 2,500 requests into a 40-second window around 14:16:00 - 14:16:40
      tsMs = startMs + 16 * 60 * 1000 + Math.floor(((i - 13_400) / 2500) * 40_000);
    }

    let ip = normalIps[Math.floor(rng() * normalIps.length)];
    let ep = endpoints[Math.floor(rng() * endpoints.length)];
    let status = 200;
    let rtSec = ep.baseLat * (0.6 + rng() * 0.9);
    let bytes = Math.round(ep.bytes * (0.8 + rng() * 0.4));

    if (inBurst && rng() < 0.78) {
      ip = ddosIps[Math.floor(rng() * ddosIps.length)];
      ep = endpoints[6]; // /api/v1/checkout
      const r = rng();
      status = r < 0.68 ? 502 : r < 0.88 ? 504 : 503;
      rtSec = 1.1 + rng() * 2.4;
      bytes = 512 + Math.floor(rng() * 380);
    } else if (ep.path === '/api/v1/checkout') {
      // Checkout experiences latency degradation even outside main burst
      rtSec = 0.19 + rng() * 0.35;
      if (rng() < 0.04) status = 500;
    } else {
      const r = rng();
      if (r < 0.012) status = 404;
      else if (r < 0.02) status = 429;
      else if (r < 0.023) status = 500;
    }

    const ua = agents[Math.floor(rng() * agents.length)];
    const rtFormatted = rtSec.toFixed(3);
    lines.push(
      `${ip} - - [${formatClfDate(tsMs)}] "${ep.method} ${ep.path} HTTP/1.1" ${status} ${bytes} "-" "${ua}" ${rtFormatted}`,
    );
  }

  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
}

function generateMicroservicesJsonl(outPath: string): void {
  const rng = createRng(9007);
  const totalLines = 15_000;
  const startMs = Date.UTC(2026, 11, 12, 18, 10, 0);
  const spanMs = 20 * 60 * 1000;

  const services = [
    { service: 'api-gateway', dest: '/graphql', method: 'POST', baseMs: 18 },
    { service: 'auth-service', dest: '/internal/verify-jwt', method: 'POST', baseMs: 9 },
    { service: 'catalog-service', dest: '/internal/items/search', method: 'GET', baseMs: 24 },
    { service: 'order-service', dest: '/internal/orders/create', method: 'POST', baseMs: 42 },
    { service: 'payment-service', dest: '/internal/payments/charge', method: 'POST', baseMs: 85 },
    { service: 'inventory-db', dest: 'pg://inventory-primary:5432/reserve', method: 'QUERY', baseMs: 14 },
  ];

  const lines: string[] = [];
  for (let i = 0; i < totalLines; i++) {
    const progress = i / totalLines;
    let tsMs = startMs + Math.floor(progress * spanMs);

    // DB timeout cascade from index 9,200 to 10,900 (~18 seconds concentrated)
    const inCascade = i >= 9200 && i < 10_900;
    if (inCascade) {
      tsMs = startMs + 12 * 60 * 1000 + Math.floor(((i - 9200) / 1700) * 18_000);
    }

    let svc = services[Math.floor(rng() * services.length)];
    let level = 'INFO';
    let status = 200;
    let latencyMs = Math.round(svc.baseMs * (0.6 + rng() * 0.9) * 10) / 10;
    let message = 'Request completed';

    if (inCascade && rng() < 0.72) {
      const pick = rng();
      if (pick < 0.45) {
        svc = services[5]; // inventory-db
        level = 'CRITICAL';
        status = 504;
        latencyMs = Math.round((2800 + rng() * 2200) * 10) / 10;
        message = 'ConnectionPoolExhausted: timeout acquiring connection after 3000ms';
      } else if (pick < 0.78) {
        svc = services[3]; // order-service
        level = 'ERROR';
        status = 502;
        latencyMs = Math.round((1900 + rng() * 1400) * 10) / 10;
        message = 'Upstream dependency inventory-db failed with DEADLINE_EXCEEDED';
      } else {
        svc = services[4]; // payment-service
        level = 'ERROR';
        status = 503;
        latencyMs = Math.round((1400 + rng() * 900) * 10) / 10;
        message = 'CircuitBreakerOpen: downstream order reservation unavailable';
      }
    } else if (svc.service === 'payment-service') {
      latencyMs = Math.round((95 + rng() * 140) * 10) / 10;
      if (rng() < 0.02) {
        level = 'WARN';
        status = 402;
        message = 'Payment declined by issuing bank';
      }
    } else if (rng() < 0.015) {
      level = 'WARN';
      status = 429;
      message = 'Rate limit threshold approached';
    }

    const bytes = 220 + Math.floor(rng() * 1800);
    const traceId = `tr_${(100000 + i).toString(16)}`;
    lines.push(
      JSON.stringify({
        timestamp: new Date(tsMs).toISOString(),
        level,
        service: svc.service,
        method: svc.method,
        endpoint: svc.dest,
        status,
        latencyMs,
        bytes,
        traceId,
        message,
      }),
    );
  }

  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
}

function writeIpv4(buf: Buffer, offset: number, ip: string): void {
  const parts = ip.split('.').map(Number);
  buf[offset] = parts[0];
  buf[offset + 1] = parts[1];
  buf[offset + 2] = parts[2];
  buf[offset + 3] = parts[3];
}

function buildEthernetIpv4Packet(params: {
  srcIp: string;
  dstIp: string;
  proto: 6 | 17 | 1;
  srcPort?: number;
  dstPort?: number;
  tcpFlags?: number;
  icmpType?: number;
  icmpCode?: number;
  payloadLen?: number;
}): Buffer {
  const payloadLen = params.payloadLen ?? 0;
  const transportLen = params.proto === 6 ? 20 : params.proto === 17 ? 8 : 8;
  const ipTotalLen = 20 + transportLen + payloadLen;
  const frameLen = 14 + ipTotalLen;

  const pkt = Buffer.alloc(frameLen);

  // Ethernet II header (14 bytes)
  pkt.set([0x00, 0x1b, 0x21, 0xbb, 0x4e, 0x01], 0); // dst MAC
  pkt.set([0x52, 0x54, 0x00, 0x12, 0x34, 0x56], 6); // src MAC
  pkt.writeUInt16BE(0x0800, 12); // IPv4

  // IPv4 header (20 bytes at offset 14)
  pkt[14] = 0x45; // version 4, IHL 5
  pkt[15] = 0x00;
  pkt.writeUInt16BE(ipTotalLen, 16);
  pkt.writeUInt16BE(0x1a2b, 18); // ID
  pkt.writeUInt16BE(0x4000, 20); // Don't fragment
  pkt[22] = 64; // TTL
  pkt[23] = params.proto;
  pkt.writeUInt16BE(0, 24); // checksum placeholder
  writeIpv4(pkt, 26, params.srcIp);
  writeIpv4(pkt, 30, params.dstIp);

  const tOff = 34;
  if (params.proto === 6) {
    // TCP header
    pkt.writeUInt16BE(params.srcPort ?? 44321, tOff);
    pkt.writeUInt16BE(params.dstPort ?? 443, tOff + 2);
    pkt.writeUInt32BE(0x10000001, tOff + 4); // seq
    pkt.writeUInt32BE(0x00000000, tOff + 8); // ack
    pkt[tOff + 12] = 0x50; // data offset 5 (20 bytes)
    pkt[tOff + 13] = params.tcpFlags ?? 0x10; // flags
    pkt.writeUInt16BE(65535, tOff + 14); // window
  } else if (params.proto === 17) {
    // UDP header
    pkt.writeUInt16BE(params.srcPort ?? 51234, tOff);
    pkt.writeUInt16BE(params.dstPort ?? 53, tOff + 2);
    pkt.writeUInt16BE(8 + payloadLen, tOff + 4);
  } else {
    // ICMP
    pkt[tOff] = params.icmpType ?? 8;
    pkt[tOff + 1] = params.icmpCode ?? 0;
  }

  return pkt;
}

function generateSuspiciousPcap(outPath: string): void {
  const rng = createRng(7331);
  const totalPackets = 5_000;
  const startSec = Math.floor(Date.UTC(2026, 11, 12, 19, 0, 0) / 1000);

  const chunks: Buffer[] = [];

  // 24-byte PCAP Global Header (little-endian microseconds, Ethernet linkType = 1)
  const globalHdr = Buffer.alloc(24);
  globalHdr.writeUInt32LE(0xa1b2c3d4, 0);
  globalHdr.writeUInt16LE(2, 4); // major
  globalHdr.writeUInt16LE(4, 6); // minor
  globalHdr.writeInt32LE(0, 8); // thiszone
  globalHdr.writeUInt32LE(0, 12); // sigfigs
  globalHdr.writeUInt32LE(65535, 16); // snaplen
  globalHdr.writeUInt32LE(1, 20); // LINKTYPE_ETHERNET
  chunks.push(globalHdr);

  const internalClients = ['10.0.1.12', '10.0.1.18', '10.0.1.24', '10.0.2.15', '10.0.2.31', '10.0.3.9'];
  const servers = ['172.16.10.5', '172.16.10.8', '172.16.10.22'];
  const attackerIp = '185.220.101.47';
  const scanPorts = [21, 22, 23, 25, 80, 110, 143, 443, 445, 3306, 3389, 5432, 6379, 8080, 8443, 9200];

  for (let i = 0; i < totalPackets; i++) {
    let secOffset = Math.floor((i / totalPackets) * 180); // 3-minute capture
    let usec = Math.floor(rng() * 999_999);

    // SYN flood + port scan burst: packets 2,400 to 3,450 compressed into 8 seconds around t+90s
    const inAttack = i >= 2400 && i < 3450;
    let pkt: Buffer;

    if (inAttack && rng() < 0.88) {
      const burstOffset = ((i - 2400) / 1050) * 8;
      secOffset = 90 + Math.floor(burstOffset);
      usec = Math.floor((burstOffset % 1) * 1_000_000);

      const targetPort = scanPorts[i % scanPorts.length];
      const isRstReply = rng() < 0.22;
      if (isRstReply) {
        // Server responds with RST-ACK to closed port
        pkt = buildEthernetIpv4Packet({
          srcIp: servers[0],
          dstIp: attackerIp,
          proto: 6,
          srcPort: targetPort,
          dstPort: 40000 + (i % 10000),
          tcpFlags: 0x14, // RST-ACK
          payloadLen: 0,
        });
      } else {
        // Attacker fires pure SYN probes across ports
        pkt = buildEthernetIpv4Packet({
          srcIp: attackerIp,
          dstIp: servers[0],
          proto: 6,
          srcPort: 40000 + (i % 10000),
          dstPort: targetPort,
          tcpFlags: 0x02, // SYN
          payloadLen: 0,
        });
      }
    } else {
      const client = internalClients[Math.floor(rng() * internalClients.length)];
      const server = servers[Math.floor(rng() * servers.length)];
      const r = rng();
      if (r < 0.55) {
        // Normal TLS/HTTP TCP traffic (ACK / PSH-ACK)
        const dstPort = rng() < 0.75 ? 443 : 80;
        pkt = buildEthernetIpv4Packet({
          srcIp: client,
          dstIp: server,
          proto: 6,
          srcPort: 49152 + Math.floor(rng() * 15000),
          dstPort,
          tcpFlags: rng() < 0.5 ? 0x18 : 0x10,
          payloadLen: 64 + Math.floor(rng() * 900),
        });
      } else if (r < 0.88) {
        // DNS / UDP traffic
        const isDns = rng() < 0.7;
        pkt = buildEthernetIpv4Packet({
          srcIp: client,
          dstIp: isDns ? '172.16.0.2' : server,
          proto: 17,
          srcPort: 50000 + Math.floor(rng() * 10000),
          dstPort: isDns ? 53 : 443,
          payloadLen: 42 + Math.floor(rng() * 180),
        });
      } else {
        // ICMP health check or occasional unreachable
        pkt = buildEthernetIpv4Packet({
          srcIp: client,
          dstIp: server,
          proto: 1,
          icmpType: rng() < 0.85 ? 8 : 3,
          icmpCode: 0,
          payloadLen: 32,
        });
      }
    }

    const pktHdr = Buffer.alloc(16);
    pktHdr.writeUInt32LE(startSec + secOffset, 0);
    pktHdr.writeUInt32LE(usec, 4);
    pktHdr.writeUInt32LE(pkt.length, 8);
    pktHdr.writeUInt32LE(pkt.length, 12);
    chunks.push(pktHdr, pkt);
  }

  fs.writeFileSync(outPath, Buffer.concat(chunks));
}

fs.mkdirSync(SAMPLES_DIR, { recursive: true });
generateEcommerceNginx(path.join(SAMPLES_DIR, 'ecommerce-nginx-spike.log'));
generateMicroservicesJsonl(path.join(SAMPLES_DIR, 'microservices-trace.jsonl'));
generateSuspiciousPcap(path.join(SAMPLES_DIR, 'suspicious-capture.pcap'));
console.log('Generated all 3 PulseTrace sample datasets in', SAMPLES_DIR);
