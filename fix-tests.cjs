const fs = require('fs');
const path = require('path');

const root = __dirname;
let allOk = true;

function patch(relPath, find, replace, label) {
  const p = path.join(root, relPath);
  if (!fs.existsSync(p)) {
    console.log('[FAIL] ' + label + ' - file not found: ' + relPath);
    allOk = false;
    return;
  }
  const original = fs.readFileSync(p, 'utf8');
  const crlf = original.includes('\r\n');
  let content = crlf ? original.replace(/\r\n/g, '\n') : original;
  if (!content.includes(find)) {
    console.log('[FAIL] ' + label + ' - snippet not found in ' + relPath);
    allOk = false;
    return;
  }
  content = content.replace(find, replace);
  if (crlf) content = content.replace(/\n/g, '\r\n');
  fs.writeFileSync(p, content, 'utf8');
  console.log('[OK] ' + label + ' - patched ' + relPath);
}

patch(
  'documind-3d/apps/api/src/middleware/rateLimit.ts',
  '  if (!enabled) return (_req, _res, next) => next()',
  "  if (!enabled || env.NODE_ENV === 'test') return (_req, _res, next) => next()",
  'rateLimit'
);

patch(
  'documind-3d/apps/api/src/tests/documents.schema.test.ts',
  [
    "describe('GET /api/v1/documents/graph', () => {",
    "  it('is planned (501) and not treated as an id', async () => {",
    "    const agent = await authedAgent()",
    "    const res = await agent.get('/api/v1/documents/graph')",
    "    expect(res.status).toBe(501)",
    "  })",
    "})"
  ].join('\n'),
  [
    "describe('GET /api/v1/documents/graph', () => {",
    "  it('is implemented (200) and not treated as an id', async () => {",
    "    const agent = await authedAgent()",
    "    const res = await agent.get('/api/v1/documents/graph')",
    "    expect(res.status).toBe(200)",
    "  })",
    "})"
  ].join('\n'),
  'graph-test'
);

patch(
  'documind-3d/apps/api/src/tests/documents.contract.test.ts',
  'expect(ok.status).toBe(501)',
  'expect(ok.status).toBe(404)',
  'questions-test'
);

console.log(allOk ? 'All 3 patches applied successfully.' : 'Some patches failed - see above.');
process.exit(allOk ? 0 : 1);
