const fs = require('fs');
const p = 'documind-3d/Jenkinsfile';
let c = fs.readFileSync(p, 'utf8');
fs.writeFileSync(p + '.bak', c);
const crlf = c.includes('\r\n');
let n = crlf ? c.replace(/\r\n/g, '\n') : c;

if (!/options\s*\{/.test(n)) {
  n = n.replace(/(\n\s*stages\s*\{)/, "\n    options {\n        timeout(time: 60, unit: 'MINUTES')\n        buildDiscarder(logRotator(numToKeepStr: '15'))\n    }\n$1");
  console.log('[OK] timeout + buildDiscarder added');
} else {
  console.log('[SKIP] options block already present');
}

const before = (n.match(/\bnpm ci\b/g) || []).length;
n = n.replace(/\bnpm ci\b(?!\s+--cache)/g, 'npm ci --cache /var/jenkins_home/.npm-cache --prefer-offline');
const after = (n.match(/--cache \/var\/jenkins_home\/.npm-cache/g) || []).length;
console.log('[OK] npm ci patched: ' + after + '/' + before + ' occurrences');

if (crlf) n = n.replace(/\n/g, '\r\n');
fs.writeFileSync(p, n, 'utf8');
