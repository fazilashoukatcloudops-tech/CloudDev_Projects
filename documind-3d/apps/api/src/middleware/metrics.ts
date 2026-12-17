import type { Request, RequestHandler } from 'express'
import { httpDuration, httpRequests, registry } from '../lib/metrics'

// Cardinality control: raw URL kabhi label nahi banta
export function routeLabel(req: Request): string {
  const path = req.route?.path
  if (typeof path !== 'string') return 'unmatched'
  // Fast path: baseUrl still set (shallow routers, direct routes)
  if (req.baseUrl) return req.baseUrl + (path === '/' ? '' : path) || '/'
  // Express 5: baseUrl may reset when nested routers unwind before 'finish' fires.
  // Reconstruct prefix by stripping path pattern segments from originalUrl.
  const url = req.originalUrl.split('?')[0]
  if (path === '/') return url || '/'
  const pathSegs = path.split('/').filter(Boolean)
  const urlSegs = url.split('/').filter(Boolean)
  const prefixLen = urlSegs.length - pathSegs.length
  if (prefixLen < 0) return path
  const prefix = prefixLen > 0 ? '/' + urlSegs.slice(0, prefixLen).join('/') : ''
  return (prefix + path) || '/'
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
