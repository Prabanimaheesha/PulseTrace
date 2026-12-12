import type { Readable } from 'node:stream';
import type { LogFormat, UnifiedEvent } from '../types.js';
import { detectTextFormat, isPcapMagic, isPcapNgMagic } from './detect.js';
import { StreamingPcapParser } from './pcapParser.js';
import { parseNginxOrApacheLine } from './nginxParser.js';
import { parseJsonlLine } from './jsonlParser.js';
import { type CsvSchema, inferCsvSchema, parseCsvLine } from './csvParser.js';

export interface StreamParseResult {
  format: LogFormat;
  events: UnifiedEvent[];
  unparsedCount: number;
  bytesRead: number;
}

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB hard cap

export async function parseStreamToEvents(stream: Readable, filename = ''): Promise<StreamParseResult> {
  let detectedFormat: LogFormat | null = null;
  let pcapParser: StreamingPcapParser | null = null;
  let csvSchema: CsvSchema | null = null;

  let bytesRead = 0;
  let nextId = 1;
  let unparsedCount = 0;
  let lastTimestampMs = Date.now();
  const events: UnifiedEvent[] = [];

  // Buffering for text format detection on first chunk(s)
  let textRemainder = '';
  const pendingDetectionLines: string[] = [];
  let isBinaryChecked = false;

  const processTextLine = (rawLine: string) => {
    const line = rawLine.replace(/\r$/, '');
    if (line.trim().length === 0) return;

    let ev: UnifiedEvent;
    if (detectedFormat === 'jsonl') {
      ev = parseJsonlLine(line, nextId++, lastTimestampMs);
    } else if (detectedFormat === 'csv') {
      if (!csvSchema) {
        csvSchema = inferCsvSchema(line);
        if (csvSchema.hasHeader) {
          return; // Skip header row
        }
      }
      ev = parseCsvLine(line, nextId++, csvSchema, lastTimestampMs);
    } else {
      ev = parseNginxOrApacheLine(line, nextId++, lastTimestampMs);
    }

    lastTimestampMs = ev.timestampMs;
    if (ev.severity === 'UNKNOWN') unparsedCount++;
    events.push(ev);
  };

  for await (const rawChunk of stream) {
    const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
    bytesRead += chunk.length;
    if (bytesRead > MAX_BYTES) {
      throw new Error('File exceeds the 50 MB maximum upload limit.');
    }

    if (!isBinaryChecked && chunk.length > 0) {
      isBinaryChecked = true;
      if (isPcapNgMagic(chunk)) {
        throw new Error('PCAPNG format detected. Please export/convert to standard .pcap (libpcap) format.');
      }
      if (isPcapMagic(chunk) || filename.toLowerCase().endsWith('.pcap')) {
        if (isPcapMagic(chunk)) {
          detectedFormat = 'pcap';
          pcapParser = new StreamingPcapParser();
        }
      }
    }

    if (detectedFormat === 'pcap' && pcapParser) {
      pcapParser.push(chunk, (ev) => {
        events.push(ev);
      });
      continue;
    }

    // Text streaming path
    textRemainder += chunk.toString('utf8');
    let newlineIdx = textRemainder.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = textRemainder.slice(0, newlineIdx);
      textRemainder = textRemainder.slice(newlineIdx + 1);

      if (!detectedFormat) {
        if (line.trim().length > 0) {
          pendingDetectionLines.push(line);
        }
        if (pendingDetectionLines.length >= 20) {
          detectedFormat = detectTextFormat(pendingDetectionLines, filename);
          for (const pending of pendingDetectionLines) {
            processTextLine(pending);
          }
          pendingDetectionLines.length = 0;
        }
      } else {
        processTextLine(line);
      }

      newlineIdx = textRemainder.indexOf('\n');
    }
  }

  // Flush remaining text lines
  if (detectedFormat === 'pcap' && pcapParser) {
    unparsedCount = pcapParser.getUnparsedCount();
  } else {
    if (textRemainder.trim().length > 0) {
      if (!detectedFormat) {
        pendingDetectionLines.push(textRemainder);
      } else {
        processTextLine(textRemainder);
      }
    }

    if (!detectedFormat && pendingDetectionLines.length > 0) {
      detectedFormat = detectTextFormat(pendingDetectionLines, filename);
      for (const pending of pendingDetectionLines) {
        processTextLine(pending);
      }
      pendingDetectionLines.length = 0;
    }
  }

  return {
    format: detectedFormat ?? 'unknown',
    events,
    unparsedCount,
    bytesRead,
  };
}
