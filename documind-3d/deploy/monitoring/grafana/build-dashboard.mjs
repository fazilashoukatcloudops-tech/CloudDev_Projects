// Usage: node deploy/monitoring/grafana/build-dashboard.mjs  -> dashboards/documind.json (commit karo)
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ds = { type: 'prometheus', uid: 'prometheus' }
let nextId = 1

function panel({ type = 'timeseries', title, x, y, w = 8, h = 8, unit = 'short', queries, thresholds }) {
  const defaults = { unit }
  if (thresholds) defaults.thresholds = { mode: 'absolute', steps: thresholds }
  return {
    id: nextId++,
    type,
    title,
    datasource: ds,
    gridPos: { x, y, w, h },
    fieldConfig: { defaults, overrides: [] },
    options:
      type === 'stat'
        ? { reduceOptions: { calcs: ['lastNotNull'], fields: '', values: false }, colorMode: 'value', graphMode: 'area', textMode: 'auto' }
        : { legend: { displayMode: 'list', placement: 'bottom' }, tooltip: { mode: 'multi' } },
    targets: queries.map(([expr, legendFormat = ''], i) => ({
      datasource: ds, expr, legendFormat, refId: String.fromCharCode(65 + i),
    })),
  }
}

const API = 'http_requests_total{job="api"}'
const q = (p) => `histogram_quantile(${p}, sum by (le) (rate(http_request_duration_seconds_bucket{job="api"}[5m])))`
const good = (v) => [{ color: 'red', value: null }, { color: 'green', value: v }]
const bad = (warn, crit) => [{ color: 'green', value: null }, { color: 'orange', value: warn }, { color: 'red', value: crit }]

const panels = [
  // Row 1: stats
  panel({ type: 'stat', title: 'Targets up', x: 0, y: 0, w: 4, h: 4, unit: 'percentunit', thresholds: good(1), queries: [['sum(up) / count(up)']] }),
  panel({ type: 'stat', title: 'Requests / s', x: 4, y: 0, w: 4, h: 4, unit: 'reqps', queries: [[`sum(rate(${API}[5m]))`]] }),
  panel({ type: 'stat', title: '5xx error %', x: 8, y: 0, w: 4, h: 4, unit: 'percent', thresholds: bad(1, 5),
    queries: [['100 * sum(rate(http_requests_total{job="api",status=~"5.."}[5m])) / sum(rate(http_requests_total{job="api"}[5m]))']] }),
  panel({ type: 'stat', title: 'p95 latency', x: 12, y: 0, w: 4, h: 4, unit: 's', thresholds: bad(0.5, 1), queries: [[q(0.95)]] }),
  panel({ type: 'stat', title: 'Queue waiting', x: 16, y: 0, w: 4, h: 4, thresholds: bad(10, 20), queries: [['sum(documind_queue_jobs{state="waiting"})']] }),
  panel({ type: 'stat', title: 'Uploads (24h)', x: 20, y: 0, w: 4, h: 4, queries: [['sum(increase(documind_documents_uploaded_total[24h]))']] }),

  // Row 2: traffic
  panel({ title: 'Requests/s by route', x: 0, y: 4, unit: 'reqps', queries: [[`sum by (route) (rate(${API}[5m]))`, '{{route}}']] }),
  panel({ title: 'Latency p50 / p95 / p99', x: 8, y: 4, unit: 's', queries: [[q(0.5), 'p50'], [q(0.95), 'p95'], [q(0.99), 'p99']] }),
  panel({ title: 'Responses by status', x: 16, y: 4, unit: 'reqps', queries: [[`sum by (status) (rate(${API}[5m]))`, '{{status}}']] }),

  // Row 3: processes
  panel({ title: 'API memory', x: 0, y: 12, unit: 'bytes',
    queries: [['process_resident_memory_bytes{job="api"}', 'rss'], ['nodejs_heap_size_used_bytes{job="api"}', 'heap used']] }),
  panel({ title: 'Event loop lag p99', x: 8, y: 12, unit: 's', queries: [['nodejs_eventloop_lag_p99_seconds{job=~"api|worker"}', '{{job}}']] }),
  panel({ title: 'Worker memory', x: 16, y: 12, unit: 'bytes', queries: [['process_resident_memory_bytes{job="worker"}', 'rss']] }),

  // Row 4: queue
  panel({ title: 'Queue depth', x: 0, y: 20, queries: [['sum by (state) (documind_queue_jobs)', '{{state}}']] }),
  panel({ title: 'Jobs / minute by outcome', x: 8, y: 20, queries: [['sum by (outcome) (rate(documind_jobs_processed_total[5m])) * 60', '{{outcome}}']] }),
  panel({ title: 'Job duration p95', x: 16, y: 20, unit: 's',
    queries: [['histogram_quantile(0.95, sum by (le) (rate(documind_job_duration_seconds_bucket[5m])))', 'p95']] }),

  // Row 5: host
  panel({ title: 'Host CPU %', x: 0, y: 28, unit: 'percent', queries: [['100 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100', 'cpu']] }),
  panel({ title: 'Host memory used %', x: 8, y: 28, unit: 'percent', queries: [['100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)', 'memory']] }),
  panel({ title: 'Root disk used %', x: 16, y: 28, unit: 'percent',
    queries: [['100 - 100 * node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{mountpoint="/",fstype!~"tmpfs|overlay"}', 'disk']] }),

  // Row 6
  panel({ title: 'AI questions (15m) by mode', x: 0, y: 36, w: 12, queries: [['sum by (mode) (increase(documind_questions_total[15m]))', '{{mode}}']] }),
  panel({ title: 'Load average', x: 12, y: 36, w: 12, queries: [['node_load1', '1m'], ['node_load5', '5m']] }),
]

const dashboard = {
  uid: 'documind-overview',
  title: 'DocuMind Overview',
  tags: ['documind'],
  timezone: 'browser',
  schemaVersion: 39,
  version: 1,
  editable: false,
  graphTooltip: 1,
  refresh: '10s',
  time: { from: 'now-1h', to: 'now' },
  annotations: { list: [] },
  templating: { list: [] },
  links: [],
  panels,
}

const out = join(dirname(fileURLToPath(import.meta.url)), 'dashboards', 'documind.json')
writeFileSync(out, JSON.stringify(dashboard, null, 2) + '\n')
console.log(`wrote ${out} (${panels.length} panels)`)
