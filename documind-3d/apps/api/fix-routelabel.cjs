const fs = require('fs');
const path = require('path');
const p = path.join(process.cwd(), 'src/middleware/metrics.ts');
let c = fs.readFileSync(p, 'utf8');
const crlf = c.includes('\r\n');
if (crlf) c = c.replace(/\r\n/g, '\n');

const oldFn = `export function routeLabel(req: Request): string {
  const path = req.route?.path
  if (typeof path !== 'string') return 'unmatched'
  return req.baseUrl + (path === '/' ? '' : path) || '/'
}`;

const newFn = `export function routeLabel(req: Request): string {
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
}`;

if (!c.includes(oldFn)) {
  console.log('[FAIL] old routeLabel not found');
  process.exit(1);
}
c = c.replace(oldFn, newFn);
if (crlf) c = c.replace(/\n/g, '\r\n');
fs.writeFileSync(p, c, 'utf8');
console.log('[OK] routeLabel upgraded for Express 5 baseUrl reset');
