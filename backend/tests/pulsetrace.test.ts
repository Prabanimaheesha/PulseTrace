import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { analyzeEvents } from '../src/engine/aggregator.js';
import { parseStreamToEvents } from '../src/parsers/streamPipeline.js';
import { buildServer } from '../src/server.js';

test('parses mixed nginx logs and counts malformed lines without crashing', async () => {
  const raw = [
    '10.0.0.1 - - [12/Dec/2026:14:00:01 +0000] "GET /api/health HTTP/1.1" 200 128 "-" "curl/8.0" 0.012',
    'THIS IS A GARBAGE MALFORMED LOG LINE',
    '192.168.1.45 - - [12/Dec/2026:14:00:02 +0000] "POST /api/v1/checkout HTTP/1.1" 502 4096 "-" "Mozilla/5.0" 1.420',
  ].join('\n');

  const stream = Readable.from([Buffer.from(raw, 'utf8')]);
  const parsed = await parseStreamToEvents(stream, 'test-nginx.log');

  assert.equal(parsed.format, 'nginx');
  assert.equal(parsed.events.length, 3);
  assert.equal(parsed.unparsedCount, 1);
  assert.equal(parsed.events[0].severity, 'INFO');
  assert.equal(parsed.events[0].latencyMs, 12);
  assert.equal(parsed.events[1].severity, 'UNKNOWN');
  assert.equal(parsed.events[2].severity, 'CRITICAL');
  assert.equal(parsed.events[2].statusOrFlag, '502');
  assert.equal(parsed.events[2].latencyMs, 1420);
});

test('parses CSV logs with header mapping', async () => {
  const csv = [
    'timestamp,level,source,endpoint,method,status,latencyMs,bytes',
    '2026-12-12T10:00:00Z,INFO,10.1.1.5,/users,GET,200,15,512',
    '2026-12-12T10:00:01Z,ERROR,10.1.1.9,/pay,POST,500,820,256',
  ].join('\n');

  const parsed = await parseStreamToEvents(Readable.from([Buffer.from(csv)]), 'events.csv');
  assert.equal(parsed.format, 'csv');
  assert.equal(parsed.events.length, 2);
  assert.equal(parsed.events[1].severity, 'ERROR');
  assert.equal(parsed.events[1].latencyMs, 820);
});

test('streams binary PCAP across tiny 13-byte chunk boundaries cleanly', async () => {
  // Build a minimal valid PCAP with 2 Ethernet/IPv4/TCP packets
  const globalHdr = Buffer.alloc(24);
  globalHdr.writeUInt32LE(0xa1b2c3d4, 0);
  globalHdr.writeUInt16LE(2, 4);
  globalHdr.writeUInt16LE(4, 6);
  globalHdr.writeUInt32LE(65535, 16);
  globalHdr.writeUInt32LE(1, 20); // Ethernet

  const makePkt = (srcLast: number, flags: number) => {
    const frame = Buffer.alloc(54); // 14 eth + 20 ipv4 + 20 tcp
    frame.writeUInt16BE(0x0800, 12);
    frame[14] = 0x45;
    frame.writeUInt16BE(40, 16);
    frame[23] = 6; // TCP
    frame.set([10, 0, 0, srcLast], 26);
    frame.set([172, 16, 0, 1], 30);
    frame.writeUInt16BE(50000, 34);
    frame.writeUInt16BE(443, 36);
    frame[46] = 0x50;
    frame[47] = flags;
    const hdr = Buffer.alloc(16);
    hdr.writeUInt32LE(1765560000 + srcLast, 0);
    hdr.writeUInt32LE(0, 4);
    hdr.writeUInt32LE(frame.length, 8);
    hdr.writeUInt32LE(frame.length, 12);
    return Buffer.concat([hdr, frame]);
  };

  const fullPcap = Buffer.concat([globalHdr, makePkt(1, 0x02), makePkt(2, 0x10)]);
  const tinyChunks: Buffer[] = [];
  for (let i = 0; i < fullPcap.length; i += 13) {
    tinyChunks.push(fullPcap.subarray(i, i + 13));
  }

  const parsed = await parseStreamToEvents(Readable.from(tinyChunks), 'tiny.pcap');
  assert.equal(parsed.format, 'pcap');
  assert.equal(parsed.events.length, 2);
  assert.equal(parsed.events[0].source, '10.0.0.1');
  assert.equal(parsed.events[0].statusOrFlag, 'SYN');
  assert.equal(parsed.events[1].statusOrFlag, 'ACK');
});

test('Fastify sample routes and multipart /api/analyze return expected metrics and anomalies', async () => {
  const app = await buildServer();

  const healthRes = await app.inject({ method: 'GET', url: '/api/health' });
  assert.equal(healthRes.statusCode, 200);

  // 1. E-Commerce Nginx sample
  const nginxRes = await app.inject({ method: 'GET', url: '/api/samples/ecommerce-nginx' });
  assert.equal(nginxRes.statusCode, 200);
  const nginxBody = nginxRes.json();
  assert.equal(nginxBody.meta.totalEvents, 25000);
  assert.equal(nginxBody.meta.format, 'nginx');
  assert.ok(nginxBody.anomalies.some((a: { type: string }) => a.type === 'SPIKE'));
  assert.ok(nginxBody.anomalies.some((a: { type: string }) => a.type === 'BRUTE_FORCE_OR_SCAN'));
  assert.ok(nginxBody.anomalies.some((a: { type: string }) => a.type === 'LATENCY_DEGRADATION'));

  // 2. Microservices JSONL sample
  const jsonlRes = await app.inject({ method: 'GET', url: '/api/samples/microservices-jsonl' });
  assert.equal(jsonlRes.statusCode, 200);
  const jsonlBody = jsonlRes.json();
  assert.equal(jsonlBody.meta.totalEvents, 15000);
  assert.equal(jsonlBody.meta.format, 'jsonl');
  assert.ok(jsonlBody.anomalies.length >= 1);

  // 3. Suspicious PCAP sample
  const pcapRes = await app.inject({ method: 'GET', url: '/api/samples/suspicious-pcap' });
  assert.equal(pcapRes.statusCode, 200);
  const pcapBody = pcapRes.json();
  assert.equal(pcapBody.meta.totalEvents, 5000);
  assert.equal(pcapBody.meta.format, 'pcap');
  assert.equal(pcapBody.meta.isPcap, true);
  assert.ok(pcapBody.anomalies.some((a: { sourceIp?: string }) => a.sourceIp === '185.220.101.47'));

  // 4. Multipart upload to /api/analyze
  const boundary = '----PulseTraceTestBoundary';
  const payload = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="file"; filename="custom.jsonl"',
    'Content-Type: application/json',
    '',
    '{"timestamp":"2026-12-12T12:00:00Z","level":"INFO","source":"10.0.0.5","endpoint":"/ping","method":"GET","status":200,"latencyMs":10,"bytes":100}',
    '{"timestamp":"2026-12-12T12:00:05Z","level":"ERROR","source":"10.0.0.6","endpoint":"/pay","method":"POST","status":503,"latencyMs":900,"bytes":250}',
    `--${boundary}--`,
    '',
  ].join('\r\n');

  const uploadRes = await app.inject({
    method: 'POST',
    url: '/api/analyze',
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload,
  });
  assert.equal(uploadRes.statusCode, 200);
  const uploadBody = uploadRes.json();
  assert.equal(uploadBody.meta.totalEvents, 2);
  assert.equal(uploadBody.meta.format, 'jsonl');
  assert.equal(uploadBody.kpis.errorCount, 1);

  await app.close();
});
