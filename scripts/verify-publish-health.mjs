// v6.36.3 acceptance check: printing publishing health + today's new active
// listings. Needs SUPABASE_SERVICE_ROLE_KEY (never printed).
// Network values are written to a JSON report file (not logged) to avoid
// log injection (Sonar jssecurity:S5145). Only counts and fixed messages print.
import { mkdirSync, writeFileSync } from 'node:fs';

const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function get(path) {
  const res = await fetch(`${URL_BASE}${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${path.split('?')[0]}`);
  return JSON.parse(text);
}

const health = await get('/rest/v1/rpc/publish_health');
const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const rows = await get(`/rest/v1/listings?select=id,title,category,status,published_at,created_at&status=eq.active&published_at=gte.${encodeURIComponent(since)}&order=published_at.desc&limit=20`);
const list = Array.isArray(rows) ? rows : [];
const sections = Array.isArray(health?.sections) ? health.sections : [];
const ok = health?.ok === true && health?.stalled !== true;

const report = {
  generated_at: new Date().toISOString(),
  healthy: ok,
  stalled: health?.stalled === true,
  auto_publish_paused: health?.auto_publish_paused === true,
  alerts: Array.isArray(health?.alerts) ? health.alerts : [],
  last_ingest_at: health?.last_ingest_at || null,
  last_ingest_status: health?.last_ingest_status || null,
  sections: sections.map((s) => ({
    key: s.key, label: s.label, last_published_at: s.last_published_at || null,
    active_count: s.active_count ?? 0, status: s.status || 'unknown',
  })),
  active_last_24h_count: list.length,
  active_last_24h: list.map((r) => ({
    id: r.id, category: r.category, published_at: r.published_at || r.created_at, title: r.title,
  })),
};

const reportPath = 'release/publish-health-report.json';
mkdirSync('release', { recursive: true });
writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');

// Safe console summary: numbers and fixed strings only.
console.log(`publish_health sections: ${sections.length}`);
console.log(`active listings published in last 24h: ${list.length}`);
console.log(`auto_publish_paused: ${report.auto_publish_paused ? 'yes' : 'no'}`);
if (ok) console.log('RESULT: publishing healthy (not stalled).');
else console.log('RESULT: publishing stalled or unhealthy — see alerts in the report file.');
console.log(`report written: ${reportPath}`);
process.exit(ok ? 0 : 2);
