const fs = require('fs');
const path = require('path');
const root = process.cwd();
let ok = true;

function patch(rel, find, replace, label) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) { console.log('[FAIL] ' + label + ' - file missing'); ok = false; return; }
  const orig = fs.readFileSync(p, 'utf8');
  const crlf = orig.includes('\r\n');
  let c = crlf ? orig.replace(/\r\n/g, '\n') : orig;
  if (c.includes(replace)) { console.log('[SKIP] ' + label + ' (already applied)'); return; }
  if (!c.includes(find)) { console.log('[FAIL] ' + label + ' - anchor not found'); ok = false; return; }
  c = c.replace(find, replace);
  if (crlf) c = c.replace(/\n/g, '\r\n');
  fs.writeFileSync(p, c, 'utf8');
  console.log('[OK] ' + label);
}

// ===== 1. NEW: src/worker/metrics.ts =====
fs.writeFileSync(path.join(root, 'src/worker/metrics.ts'), [
  "import type { Queue } from 'bullmq'",
  "import { Counter, Gauge, Histogram } from 'prom-client'",
  "import { registry } from '../lib/metrics'",
  "",
  "export const jobsProcessed = new Counter({",
  "  name: 'documind_jobs_processed_total',",
  "  help: 'Finished job attempts by outcome (ready, skipped, retried, failed)',",
  "  labelNames: ['outcome'] as const,",
  "  registers: [registry],",
  "})",
  "",
  "export const jobDuration = new Histogram({",
  "  name: 'documind_job_duration_seconds',",
  "  help: 'Job attempt duration',",
  "  buckets: [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120],",
  "  registers: [registry],",
  "})",
  "",
  "export function registerQueueGauge(queue: Pick<Queue, 'getJobCounts'>) {",
  "  new Gauge({",
  "    name: 'documind_queue_jobs',",
  "    help: 'Jobs in the queue by state',",
  "    labelNames: ['state'] as const,",
  "    registers: [registry],",
  "    async collect() {",
  "      try {",
  "        const counts = await Promise.race([",
  "          queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),",
  "          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),",
  "        ])",
  "        for (const [state, n] of Object.entries(counts)) this.set({ state }, n)",
  "      } catch {",
  "        this.reset()",
  "      }",
  "    },",
  "  })",
  "}",
  ""
].join('\n'));
console.log('[OK] created src/worker/metrics.ts');

// ===== 2. Controller patches =====
patch('src/controllers/documents.controller.ts',
  "import { documentRepository, chunkRepository } from '../repositories'",
  "import { documentRepository, chunkRepository } from '../repositories'\nimport { documentsUploaded, questionsAsked } from '../lib/metrics'",
  'controller-import');

patch('src/controllers/documents.controller.ts',
  "  res.status(201).json({ data: toDocumentDto(record) })",
  "  documentsUploaded.inc()\n  res.status(201).json({ data: toDocumentDto(record) })",
  'controller-upload-counter');

patch('src/controllers/documents.controller.ts',
  "  const result = await answerQuestion({ userId: user.id, documentId: id, question }, ragDeps)\n  res.setHeader('Cache-Control', 'no-store')",
  "  const result = await answerQuestion({ userId: user.id, documentId: id, question }, ragDeps)\n  questionsAsked.inc({ mode: result.mode })\n  res.setHeader('Cache-Control', 'no-store')",
  'controller-question-counter');

// ===== 3. createWorker patches =====
patch('src/worker/createWorker.ts',
  "import { recordFailure } from './failureHandling'",
  "import { recordFailure } from './failureHandling'\nimport { jobDuration, jobsProcessed } from './metrics'",
  'worker-import');

patch('src/worker/createWorker.ts',
  "    async (job) => {\n      const attempt = job.attemptsMade + 1\n      console.log(`[worker] job ${job.id} start (document ${job.data.documentId}, attempt ${attempt})`)\n      return processDocument({ documentId: job.data.documentId, attempt }, cfg.deps)\n    },",
  "    async (job) => {\n      const attempt = job.attemptsMade + 1\n      console.log(`[worker] job ${job.id} start (document ${job.data.documentId}, attempt ${attempt})`)\n      const stop = jobDuration.startTimer()\n      try {\n        return await processDocument({ documentId: job.data.documentId, attempt }, cfg.deps)\n      } finally {\n        stop()\n      }\n    },",
  'worker-processor-timer');

patch('src/worker/createWorker.ts',
  "      .then((outcome) => console.warn(`[worker] job ${job.id} failed (attempt ${job.attemptsMade}/${maxAttempts}) -> ${outcome}: ${err.message}`))",
  "      .then((outcome) => {\n        jobsProcessed.inc({ outcome: outcome === 'requeued' ? 'retried' : outcome })\n        console.warn(`[worker] job ${job.id} failed (attempt ${job.attemptsMade}/${maxAttempts}) -> ${outcome}: ${err.message}`)\n      })",
  'worker-failed-counter');

patch('src/worker/createWorker.ts',
  "  worker.on('completed', (job, result: unknown) => console.log(`[worker] job ${job.id} completed:`, JSON.stringify(result)))",
  "  worker.on('completed', (job, result: unknown) => {\n    jobsProcessed.inc({ outcome: (result as { outcome?: string }).outcome ?? 'ready' })\n    console.log(`[worker] job ${job.id} completed:`, JSON.stringify(result))\n  })",
  'worker-completed-counter');

// ===== 4. worker/index.ts patches =====
patch('src/worker/index.ts',
  "import { createDocumentWorker } from './createWorker'",
  "import { createDocumentWorker } from './createWorker'\nimport { Queue } from 'bullmq'\nimport { registry } from '../lib/metrics'\nimport { registerQueueGauge } from './metrics'",
  'worker-index-imports');

patch('src/worker/index.ts',
  "const health = http.createServer((req, res) => {\n  if (req.url !== '/health') {\n    res.writeHead(404).end()\n    return\n  }\n  // Simple check: is the worker running?\n  const ok = worker.isRunning()\n  res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' })\n  res.end(JSON.stringify({ status: ok ? 'ok' : 'unavailable' }))\n})",
  "// Sirf queue ginti ke liye alag fail-fast connection\nconst countsQueue = new Queue(QUEUE_NAME, {\n  connection: redisConnection(redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false }),\n})\ncountsQueue.on('error', (err) => console.error('[worker] counts queue error:', err.message))\nregisterQueueGauge(countsQueue)\n\nconst health = http.createServer((req, res) => {\n  if (req.url === '/metrics') {\n    registry.metrics()\n      .then((b) => {\n        res.writeHead(200, { 'Content-Type': registry.contentType, 'Cache-Control': 'no-store' })\n        res.end(b)\n      })\n      .catch(() => {\n        res.writeHead(500, { 'Content-Type': 'text/plain' })\n        res.end('error')\n      })\n    return\n  }\n  if (req.url === '/live') {\n    res.writeHead(200, { 'Content-Type': 'application/json' })\n    res.end('{\"status\":\"ok\"}')\n    return\n  }\n  if (req.url !== '/health') {\n    res.writeHead(404).end()\n    return\n  }\n  const ok = worker.isRunning()\n  res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' })\n  res.end(JSON.stringify({ status: ok ? 'ok' : 'unavailable' }))\n})",
  'worker-index-health-server');

patch('src/worker/index.ts',
  "    await worker.close()\n    health.close()\n    await closeStores()",
  "    await worker.close()\n    await countsQueue.close()\n    health.close()\n    await closeStores()",
  'worker-index-shutdown');

// ===== 5. NEW: src/tests/metrics.test.ts =====
fs.writeFileSync(path.join(root, 'src/tests/metrics.test.ts'), [
  "import request from 'supertest'",
  "import { describe, expect, it } from 'vitest'",
  "import { app } from '../app'",
  "import { authedAgent } from './helpers'",
  "",
  "const scrape = async () => (await request(app).get('/metrics')).text",
  "const value = (text: string, name: string) => Number(new RegExp('^' + name + ' (\\\\d+)', 'm').exec(text)?.[1] ?? 0)",
  "",
  "describe('GET /metrics', () => {",
  "  it('exposes Prometheus text with default and http metrics', async () => {",
  "    await request(app).get('/api/v1/health')",
  "    const res = await request(app).get('/metrics')",
  "    expect(res.status).toBe(200)",
  "    expect(res.headers['content-type']).toContain('text/plain')",
  "    expect(res.text).toContain('process_cpu_user_seconds_total')",
  "    expect(res.text).toMatch(/http_requests_total\\{[^}]*route=\"\\/api\\/v1\\/health\"[^}]*status=\"200\"[^}]*\\} \\d+/)",
  "  })",
  "",
  "  it('uses route patterns, never raw ids or urls', async () => {",
  "    const agent = await authedAgent()",
  "    const id = '3f2b8c1e-9a4d-4e6b-8c7a-1d2e3f4a5b6c'",
  "    await agent.get('/api/v1/documents/' + id)",
  "    await request(app).get('/api/v1/random-path-12345')",
  "    const text = await scrape()",
  "    expect(text).not.toContain(id)",
  "    expect(text).not.toContain('random-path-12345')",
  "    expect(text).toContain('route=\"/api/v1/documents/:id\"')",
  "    expect(text).toContain('route=\"unmatched\"')",
  "  })",
  "",
  "  it('does not count its own scrapes', async () => {",
  "    await scrape()",
  "    expect(await scrape()).not.toContain('route=\"/metrics\"')",
  "  })",
  "",
  "  it('counts accepted uploads', async () => {",
  "    const before = value(await scrape(), 'documind_documents_uploaded_total')",
  "    const agent = await authedAgent()",
  "    await agent.post('/api/v1/documents').attach('file', Buffer.from('%PDF-1.4\\n%x\\n%%EOF\\n'), {",
  "      filename: 'm.pdf', contentType: 'application/pdf',",
  "    })",
  "    expect(value(await scrape(), 'documind_documents_uploaded_total')).toBe(before + 1)",
  "  })",
  "})",
  ""
].join('\n'));
console.log('[OK] created src/tests/metrics.test.ts');

console.log(ok ? '\n[DONE] Step 2 patches applied.' : '\n[FAIL] Some patches failed - see above.');
process.exit(ok ? 0 : 1);
