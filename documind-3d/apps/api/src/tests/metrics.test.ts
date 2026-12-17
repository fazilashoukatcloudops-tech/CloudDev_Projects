import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../app'
import { authedAgent } from './helpers'

const scrape = async () => (await request(app).get('/metrics')).text
const value = (text: string, name: string) => Number(new RegExp('^' + name + ' (\\d+)', 'm').exec(text)?.[1] ?? 0)

describe('GET /metrics', () => {
  it('exposes Prometheus text with default and http metrics', async () => {
    await request(app).get('/api/v1/health')
    const res = await request(app).get('/metrics')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toContain('text/plain')
    expect(res.text).toContain('process_cpu_user_seconds_total')
    expect(res.text).toMatch(/http_requests_total\{[^}]*route="\/api\/v1\/health"[^}]*status="200"[^}]*\} \d+/)
  })

  it('uses route patterns, never raw ids or urls', async () => {
    const agent = await authedAgent()
    const id = '3f2b8c1e-9a4d-4e6b-8c7a-1d2e3f4a5b6c'
    await agent.get('/api/v1/documents/' + id)
    await request(app).get('/api/v1/random-path-12345')
    const text = await scrape()
    expect(text).not.toContain(id)
    expect(text).not.toContain('random-path-12345')
    expect(text).toContain('route="/api/v1/documents/:id"')
    expect(text).toContain('route="unmatched"')
  })

  it('does not count its own scrapes', async () => {
    await scrape()
    expect(await scrape()).not.toContain('route="/metrics"')
  })

  it('counts accepted uploads', async () => {
    const before = value(await scrape(), 'documind_documents_uploaded_total')
    const agent = await authedAgent()
    await agent.post('/api/v1/documents').attach('file', Buffer.from('%PDF-1.4\n%x\n%%EOF\n'), {
      filename: 'm.pdf', contentType: 'application/pdf',
    })
    expect(value(await scrape(), 'documind_documents_uploaded_total')).toBe(before + 1)
  })
})
