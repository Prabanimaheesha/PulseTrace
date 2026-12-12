import type { LogFormat } from '../types.js';

const PCAP_MAGIC_NUMBERS = new Set([
  0xa1b2c3d4, // big-endian us
  0xd4c3b2a1, // little-endian us
  0xa1b23c4d, // big-endian ns
  0x4d3cb2a1, // little-endian ns
]);

const PCAPNG_MAGIC = 0x0a0d0d0a;

export function isPcapMagic(header: Buffer): boolean {
  if (header.length < 4) return false;
  const magicBE = header.readUInt32BE(0);
  return PCAP_MAGIC_NUMBERS.has(magicBE) || magicBE === PCAPNG_MAGIC;
}

export function isPcapNgMagic(header: Buffer): boolean {
  if (header.length < 4) return false;
  return header.readUInt32BE(0) === PCAPNG_MAGIC;
}

const NGINX_ACCESS_HINT = /^\S+\s+\S+\s+\S+\s+\[[^\]]+\]\s+"[A-Z]+\s+[^"]+"\s+\d{3}\s+/;
const NGINX_ERROR_HINT = /^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2}\s+\[(emerg|alert|crit|error|warn|notice|info|debug)\]/i;
const APACHE_ERROR_HINT = /^\[[^\]]+\]\s+\[[^\]]+\]\s+(?:\[pid\s+\d+[^\]]*\]\s+)?/;

export function detectTextFormat(sampleLines: string[], filename = ''): LogFormat {
  const nonEmpty = sampleLines
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 20);

  if (nonEmpty.length === 0) {
    const ext = filename.toLowerCase();
    if (ext.endsWith('.jsonl') || ext.endsWith('.ndjson')) return 'jsonl';
    if (ext.endsWith('.csv') || ext.endsWith('.tsv')) return 'csv';
    if (ext.endsWith('.pcap')) return 'pcap';
    return 'unknown';
  }

  let jsonCount = 0;
  let nginxCount = 0;
  let apacheErrCount = 0;
  let csvCount = 0;

  for (const line of nonEmpty) {
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          jsonCount++;
          continue;
        }
      } catch {
        // Not valid JSON
      }
    }

    if (NGINX_ACCESS_HINT.test(line) || NGINX_ERROR_HINT.test(line)) {
      nginxCount++;
      continue;
    }

    if (APACHE_ERROR_HINT.test(line)) {
      apacheErrCount++;
      continue;
    }

    if (line.includes(',') || line.includes('\t')) {
      csvCount++;
    }
  }

  const total = nonEmpty.length;
  if (jsonCount / total >= 0.5) return 'jsonl';
  if (nginxCount / total >= 0.4) {
    return filename.toLowerCase().includes('apache') ? 'apache' : 'nginx';
  }
  if (apacheErrCount / total >= 0.4) return 'apache';
  if (csvCount / total >= 0.6 || filename.toLowerCase().endsWith('.csv') || filename.toLowerCase().endsWith('.tsv')) {
    return 'csv';
  }

  // Fallback by extension if sample lines are noisy
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) return 'jsonl';
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) return 'csv';
  if (lower.endsWith('.log') || lower.endsWith('.txt')) return 'nginx';

  return 'unknown';
}
