const fs = require('fs');
const p = 'documind-3d/Jenkinsfile';
let c = fs.readFileSync(p, 'utf8');
const before = c;
c = c.replace(/sh\s+'sudo\s+docker\s+compose\s+build'/, "sh 'sudo /usr/local/bin/docker compose build'");
if (c === before) { console.log('[WARN] no match in Jenkinsfile'); process.exit(2); }
fs.writeFileSync(p, c);
console.log('[OK] Jenkinsfile patched -> absolute docker path');
