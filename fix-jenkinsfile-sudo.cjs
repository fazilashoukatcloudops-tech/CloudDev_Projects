const fs = require('fs');
const p = 'documind-3d/Jenkinsfile';
let content = fs.readFileSync(p, 'utf8');
const before = content;

content = content.replace(/sh\s+(['"])docker\s+compose/g, "sh $1sudo docker compose");
content = content.replace(/sh\s+(['"])docker\s+(?!compose)/g, "sh $1sudo docker ");

if (content === before) {
  console.log('[WARN] No docker command found in Jenkinsfile - manual check needed');
  console.log('Grep for "docker" in Jenkinsfile:');
  content.split('\n').forEach((l, i) => { if (l.includes('docker')) console.log((i+1) + ': ' + l); });
  process.exit(2);
}
fs.writeFileSync(p, content, 'utf8');
console.log('[OK] Jenkinsfile patched - docker -> sudo docker');
