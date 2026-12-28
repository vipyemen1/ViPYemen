// v6.36.3 acceptance check: printing publishing health + today's new active
// listings. Needs SUPABASE_SERVICE_ROLE_KEY (never printed).
const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function get(path) {
  const res = await fetch(`${URL_BASE}${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

const health = await get('/rest/v1/rpc/publish_health');
console.log('publish_health:', JSON.stringify(health, null, 2));

const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const rows = await get(`/rest/v1/listings?select=id,title,category,status,published_at,created_at&status=eq.active&published_at=gte.${encodeURIComponent(since)}&order=published_at.desc&limit=20`);
console.log(`\nactive listings published in last 24h: ${Array.isArray(rows) ? rows.length : 0}`);
for (const r of Array.isArray(rows) ? rows : []) {
  console.log(`- [${r.category}] ${r.published_at || r.created_at} — ${r.title}`);
}
const ok = health?.ok === true && !health?.stalled;
console.log(ok ? '\nRESULT: publishing healthy (not stalled).' : '\nRESULT: publishing stalled or unhealthy — see alerts above.');
process.exit(ok ? 0 : 2);
