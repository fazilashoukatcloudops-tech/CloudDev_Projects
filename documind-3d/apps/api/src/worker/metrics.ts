import type { Queue } from 'bullmq'
import { Counter, Gauge, Histogram } from 'prom-client'
import { registry } from '../lib/metrics'

export const jobsProcessed = new Counter({
  name: 'documind_jobs_processed_total',
  help: 'Finished job attempts by outcome (ready, skipped, retried, failed)',
  labelNames: ['outcome'] as const,
  registers: [registry],
})

export const jobDuration = new Histogram({
  name: 'documind_job_duration_seconds',
  help: 'Job attempt duration',
  buckets: [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120],
  registers: [registry],
})

export function registerQueueGauge(queue: Pick<Queue, 'getJobCounts'>) {
  new Gauge({
    name: 'documind_queue_jobs',
    help: 'Jobs in the queue by state',
    labelNames: ['state'] as const,
    registers: [registry],
    async collect() {
      try {
        const counts = await Promise.race([
          queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),
        ])
        for (const [state, n] of Object.entries(counts)) this.set({ state }, n)
      } catch {
        this.reset()
      }
    },
  })
}
