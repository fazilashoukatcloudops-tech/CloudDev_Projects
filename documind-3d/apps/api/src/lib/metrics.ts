import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client'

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
