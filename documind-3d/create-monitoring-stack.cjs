const fs = require('fs');
const path = require('path');
const root = process.cwd();
let ok = true;

function mk(rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  console.log('[OK] ' + rel);
}

// ===== 1. Prometheus config =====
mk('deploy/monitoring/prometheus/prometheus.yml', [
  'global:',
  '  scrape_interval: 15s',
  '  evaluation_interval: 15s',
  '',
  'rule_files:',
  '  - /etc/prometheus/alerts.yml',
  '',
  'scrape_configs:',
  '  - job_name: prometheus',
  '    static_configs: [{ targets: ["localhost:9090"] }]',
  '  - job_name: api',
  '    static_configs: [{ targets: ["api:4000"] }]',
  '  - job_name: worker',
  '    static_configs: [{ targets: ["worker:4100"] }]',
  '  - job_name: node',
  '    static_configs: [{ targets: ["node-exporter:9100"] }]',
  ''
].join('\n'));

// ===== 2. Alert rules =====
mk('deploy/monitoring/prometheus/alerts.yml', [
  'groups:',
  '  - name: documind',
  '    rules:',
  '      - alert: TargetDown',
  '        expr: up == 0',
  '        for: 2m',
  '        labels: { severity: critical }',
  '        annotations: { summary: "{{ $labels.job }} ({{ $labels.instance }}) scrape nahi ho raha" }',
  '',
  '      - alert: ApiHighErrorRate',
  '        expr: sum(rate(http_requests_total{job="api",status=~"5.."}[5m])) / sum(rate(http_requests_total{job="api"}[5m])) > 0.05',
  '        for: 5m',
  '        labels: { severity: critical }',
  '        annotations: { summary: "API 5xx rate 5% se upar" }',
  '',
  '      - alert: ApiHighLatencyP95',
  '        expr: histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{job="api",route!~".*/questions",route!="/api/v1/documents"}[5m]))) > 1',
  '        for: 5m',
  '        labels: { severity: warning }',
  '        annotations: { summary: "API p95 latency 1s se upar" }',
  '',
  '      - alert: EventLoopLag',
  '        expr: nodejs_eventloop_lag_p99_seconds{job=~"api|worker"} > 0.5',
  '        for: 5m',
  '        labels: { severity: warning }',
  '        annotations: { summary: "{{ $labels.job }} ka event loop atka hua hai" }',
  '',
  '      - alert: QueueBacklog',
  '        expr: sum(documind_queue_jobs{state="waiting"}) > 20',
  '        for: 10m',
  '        labels: { severity: warning }',
  '        annotations: { summary: "Queue mein 20+ jobs 10 minute se wait kar rahi hain (worker chal raha hai?)" }',
  '',
  '      - alert: JobsFailing',
  '        expr: sum(increase(documind_jobs_processed_total{outcome="failed"}[30m])) > 3',
  '        for: 0m',
  '        labels: { severity: warning }',
  '        annotations: { summary: "30 minute mein 3+ jobs permanently fail hui" }',
  '',
  '      - alert: HostMemoryHigh',
  '        expr: 100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) > 90',
  '        for: 10m',
  '        labels: { severity: warning }',
  '        annotations: { summary: "Host memory 90% se upar" }',
  '',
  '      - alert: HostDiskLow',
  '        expr: 100 * node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"} / node_filesystem_size_bytes{mountpoint="/",fstype!~"tmpfs|overlay"} < 15',
  '        for: 10m',
  '        labels: { severity: critical }',
  '        annotations: { summary: "Root disk 15% se kam khali" }',
  '',
  '      - alert: HostCpuHigh',
  '        expr: 100 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100 > 85',
  '        for: 15m',
  '        labels: { severity: warning }',
  '        annotations: { summary: "Host CPU 15 minute se 85% se upar" }',
  ''
].join('\n'));

// ===== 3. Grafana datasource =====
mk('deploy/monitoring/grafana/provisioning/datasources/prometheus.yml', [
  'apiVersion: 1',
  'datasources:',
  '  - name: Prometheus',
  '    uid: prometheus',
  '    type: prometheus',
  '    access: proxy',
  '    url: http://prometheus:9090',
  '    isDefault: true',
  '    editable: false',
  ''
].join('\n'));

// ===== 4. Grafana dashboard provider =====
mk('deploy/monitoring/grafana/provisioning/dashboards/dashboards.yml', [
  'apiVersion: 1',
  'providers:',
  '  - name: documind',
  '    folder: DocuMind',
  '    type: file',
  '    disableDeletion: true',
  '    allowUiUpdates: false',
  '    options:',
  '      path: /var/lib/grafana/dashboards',
  ''
].join('\n'));

// ===== 5. compose.monitoring.yaml =====
mk('compose.monitoring.yaml', [
  'x-logging: &logging',
  '  driver: json-file',
  '  options: { max-size: "10m", max-file: "3" }',
  '',
  'services:',
  '  prometheus:',
  '    image: prom/prometheus:v2.55.1',
  '    restart: unless-stopped',
  '    logging: *logging',
  '    command:',
  '      - --config.file=/etc/prometheus/prometheus.yml',
  '      - --storage.tsdb.path=/prometheus',
  '      - --storage.tsdb.retention.time=15d',
  '      - --storage.tsdb.retention.size=2GB',
  '    ports:',
  '      - "127.0.0.1:9090:9090"',
  '    volumes:',
  '      - ./deploy/monitoring/prometheus:/etc/prometheus:ro',
  '      - promdata:/prometheus',
  '    security_opt: ["no-new-privileges:true"]',
  '    mem_limit: 384m',
  '    healthcheck:',
  '      test: ["CMD", "wget", "-q", "--spider", "http://127.0.0.1:9090/-/healthy"]',
  '      interval: 10s',
  '      timeout: 3s',
  '      retries: 5',
  '',
  '  grafana:',
  '    image: grafana/grafana-oss:11.3.1',
  '    restart: unless-stopped',
  '    logging: *logging',
  '    environment:',
  '      GF_SECURITY_ADMIN_USER: admin',
  '      GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_ADMIN_PASSWORD:-admin-change-me}',
  '      GF_USERS_ALLOW_SIGN_UP: "false"',
  '      GF_AUTH_ANONYMOUS_ENABLED: "false"',
  '      GF_ANALYTICS_REPORTING_ENABLED: "false"',
  '      GF_ANALYTICS_CHECK_FOR_UPDATES: "false"',
  '    ports:',
  '      - "127.0.0.1:3000:3000"',
  '    volumes:',
  '      - grafana_data:/var/lib/grafana',
  '      - ./deploy/monitoring/grafana/provisioning:/etc/grafana/provisioning:ro',
  '      - ./deploy/monitoring/grafana/dashboards:/var/lib/grafana/dashboards:ro',
  '    security_opt: ["no-new-privileges:true"]',
  '    depends_on:',
  '      prometheus: { condition: service_healthy }',
  '    mem_limit: 256m',
  '    healthcheck:',
  '      test: ["CMD", "wget", "-q", "--spider", "http://127.0.0.1:3000/api/health"]',
  '      interval: 15s',
  '      timeout: 3s',
  '      retries: 5',
  '',
  '  node-exporter:',
  '    image: prom/node-exporter:v1.8.2',
  '    restart: unless-stopped',
  '    logging: *logging',
  '    command: ["--path.rootfs=/host"]',
  '    pid: host',
  '    volumes:',
  '      - /:/host:ro',
  '    expose: ["9100"]',
  '    security_opt: ["no-new-privileges:true"]',
  '    mem_limit: 64m',
  '',
  'volumes:',
  '  promdata:',
  '  grafana_data:',
  ''
].join('\n'));

// ===== 6. Root package.json scripts =====
const pkgPath = path.join(root, 'package.json');
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.scripts = pkg.scripts || {};
  pkg.scripts['mon:up'] = 'docker compose -f compose.yaml -f compose.monitoring.yaml up -d';
  pkg.scripts['mon:down'] = 'docker compose -f compose.yaml -f compose.monitoring.yaml stop prometheus grafana node-exporter';
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('[OK] package.json scripts (mon:up, mon:down)');
} else {
  console.log('[FAIL] root package.json missing');
  ok = false;
}

console.log(ok ? '\n[DONE] Step 3 files created.' : '\n[FAIL] Some files missing.');
process.exit(ok ? 0 : 1);
