const fs = require('fs');
const path = require('path');
const root = process.cwd();

// ---------- NEW FILE: src/lib/metrics.ts ----------
const metricsLib = `import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client'

// Apna registry: tests aur worker ek hi jagah se import karte hain
export const registry = new Registry()
collectDefaultMetrics({ register: registry })

export const httpRequests = new Counter({
  name: 'http_requests_total',
  help: 'HTTP requests by method, route pattern and status code',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
})

export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
  registers: [registry],
})

export const documentsUploaded = new Counter({
  name: 'documind_documents_uploaded_total',
  help: 'Accepted document uploads',
  registers: [registry],
})

export const questionsAsked = new Counter({
  name: 'documind_questions_total',
  help: 'AI questions by answer mode',
  labelNames: ['mode'] as const,
  registers: [registry],
})
`;
fs.writeFileSync(path.join(root, 'src/lib/metrics.ts'), metricsLib);
console.log('[OK] created src/lib/metrics.ts');

// ---------- NEW FILE: src/middleware/metrics.ts ----------
const metricsMw = `import type { Request, RequestHandler } from 'express'
import { httpDuration, httpRequests, registry } from '../lib/metrics'

// Cardinality control: raw URL kabhi label nahi banta
export function routeLabel(req: Request): string {
  const path = req.route?.path
  if (typeof path !== 'string') return 'unmatched'
  return req.baseUrl + (path === '/' ? '' : path) || '/'
}

export const metricsMiddleware: RequestHandler = (req, res, next) => {
  const stop = httpDuration.startTimer()
  res.on('finish', () => {
    const labels = { method: req.method, route: routeLabel(req), status: String(res.statusCode) }
    httpRequests.inc(labels)
    stop(labels)
  })
  next()
}

export const metricsHandler: RequestHandler = async (_req, res) => {
  res.setHeader('Content-Type', registry.contentType)
  res.setHeader('Cache-Control', 'no-store')
  res.end(await registry.metrics())
}
`;
fs.writeFileSync(path.join(root, 'src/middleware/metrics.ts'), metricsMw);
console.log('[OK] created src/middleware/metrics.ts');

// ---------- PATCH: src/config/env.ts ----------
const envPath = path.join(root, 'src/config/env.ts');
let envC = fs.readFileSync(envPath, 'utf8');
const envFind = "  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),";
if (!envC.includes(envFind)) { console.log('[FAIL] env.ts: BCRYPT_ROUNDS anchor not found'); process.exit(1); }
if (!envC.includes('METRICS_ENABLED')) {
  envC = envC.replace(envFind, envFind + "\n  METRICS_ENABLED: z\n    .enum(['true', 'false'])\n    .default('true')\n    .transform((v) => v === 'true'),");
  fs.writeFileSync(envPath, envC);
  console.log('[OK] patched src/config/env.ts (METRICS_ENABLED)');
} else {
  console.log('[SKIP] env.ts already has METRICS_ENABLED');
}

// ---------- PATCH: src/app.ts ----------
const appPath = path.join(root, 'src/app.ts');
let appC = fs.readFileSync(appPath, 'utf8');
if (appC.includes('metricsMiddleware')) {
  console.log('[SKIP] app.ts already wired');
} else {
  // 1. Add import after cors import (or after last import)
  if (!appC.includes("./middleware/metrics")) {
    const corsRe = /^import\s+[^\n]*from\s+['"]cors['"][^\n]*$/m;
    if (corsRe.test(appC)) {
      appC = appC.replace(corsRe, (m) => m + "\nimport { metricsHandler, metricsMiddleware } from './middleware/metrics'");
      console.log('[OK] app.ts: import added after cors');
    } else {
      const lastImport = [...appC.matchAll(/^import\s+[^\n]*$/gm)].pop();
      if (lastImport) {
        const pos = lastImport.index + lastImport[0].length;
        appC = appC.slice(0, pos) + "\nimport { metricsHandler, metricsMiddleware } from './middleware/metrics'" + appC.slice(pos);
        console.log('[OK] app.ts: import added after last import');
      } else {
        console.log('[FAIL] app.ts: no import section found');
        process.exit(1);
      }
    }
  }
  // 2. Insert metrics wiring before first app.use
  const wiring = "\n// metrics (register /metrics BEFORE middleware so it isn't self-counted)\nif (env.METRICS_ENABLED) app.get('/metrics', metricsHandler)\napp.use(metricsMiddleware)\n";
  let anchor = appC.indexOf("app.use(express.json");
  if (anchor < 0) {
    const firstUse = appC.match(/^app\.use\(/m);
    if (firstUse) anchor = firstUse.index;
  }
  if (anchor < 0) {
    console.log('[FAIL] app.ts: no app.use() found to anchor wiring');
    process.exit(1);
  }
  appC = appC.slice(0, anchor) + wiring + appC.slice(anchor);
  fs.writeFileSync(appPath, appC);
  console.log('[OK] app.ts: metrics wiring inserted');
}

console.log('[DONE] Step 1 files created/patched');
