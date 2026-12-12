import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { analyzeEvents } from '../engine/aggregator.js';
import { parseStreamToEvents } from '../parsers/streamPipeline.js';
import { SAMPLE_CATALOG } from '../samples/catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES_DIR = path.resolve(__dirname, '../../samples');

export async function registerAnalyzeRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => {
    return { status: 'ok', stateless: true, version: '1.0.0' };
  });

  app.get('/api/samples', async () => {
    return { samples: SAMPLE_CATALOG };
  });

  app.get<{ Params: { id: string } }>('/api/samples/:id', async (request, reply) => {
    const sample = SAMPLE_CATALOG.find((s) => s.id === request.params.id);
    if (!sample) {
      return reply.code(404).send({ error: `Sample dataset '${request.params.id}' not found.` });
    }

    const filePath = path.join(SAMPLES_DIR, sample.filename);
    if (!fs.existsSync(filePath)) {
      return reply.code(500).send({ error: `Bundled sample file missing: ${sample.filename}` });
    }

    const start = performance.now();
    const stream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
    const parsed = await parseStreamToEvents(stream, sample.filename);
    const parseTimeMs = Math.max(1, Math.round(performance.now() - start));

    const result = analyzeEvents({
      events: parsed.events,
      filename: sample.filename,
      format: parsed.format,
      fileSizeBytes: parsed.bytesRead,
      unparsedCount: parsed.unparsedCount,
      parseTimeMs,
    });

    return reply.send(result);
  });

  app.post('/api/analyze', async (request, reply) => {
    const start = performance.now();

    let filePart;
    try {
      filePart = await request.file();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid multipart payload';
      const isTooLarge = msg.toLowerCase().includes('file too large') || msg.toLowerCase().includes('limit');
      return reply.code(isTooLarge ? 413 : 400).send({
        error: isTooLarge ? 'File exceeds the 50 MB maximum upload limit.' : msg,
      });
    }

    if (!filePart) {
      return reply.code(400).send({ error: 'No file uploaded. Attach a file under the multipart field.' });
    }

    try {
      const parsed = await parseStreamToEvents(filePart.file, filePart.filename || 'upload.log');
      if (filePart.file.truncated) {
        return reply.code(413).send({ error: 'File exceeds the 50 MB maximum upload limit.' });
      }

      const parseTimeMs = Math.max(1, Math.round(performance.now() - start));
      const result = analyzeEvents({
        events: parsed.events,
        filename: filePart.filename || 'upload.log',
        format: parsed.format,
        fileSizeBytes: parsed.bytesRead,
        unparsedCount: parsed.unparsedCount,
        parseTimeMs,
      });

      return reply.send(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse uploaded file';
      const code = msg.includes('50 MB') ? 413 : 422;
      return reply.code(code).send({ error: msg });
    }
  });
}
