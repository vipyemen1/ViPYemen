// v6.36.3 acceptance check: printing publishing health + today's new active
// listings. Needs SUPABASE_SERVICE_ROLE_KEY (never printed).
const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

// Sanitize every value that comes from the network before printing it
// (no newlines/control characters, bounded length) to avoid log injection.
function clean(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 200);
}

async function get(path) {
  const res = await fetch(`${URL_BASE}${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${clean(path)} HTTP ${res.status}: ${clean(text).slice(0, 200)}`);
  return JSON.parse(text);
}

const health = await get('/rest/v1/rpc/publish_health');
console.log('publish_health:', JSON.stringify(health, null, 2));

const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const rows = await get(`/rest/v1/listings?select=id,title,category,status,published_at,created_at&status=eq.active&published_at=gte.${encodeURIComponent(since)}&order=published_at.desc&limit=20`);
const list = Array.isArray(rows) ? rows : [];
console.log(`\nactive listings published in last 24h: ${list.length}`);
for (const r of list) {
  console.log(`- [${clean(r.category)}] ${clean(r.published_at || r.created_at)} — ${clean(r.title)}`);
}
const ok = health?.ok === true && !health?.stalled;
console.log(ok ? '\nRESULT: publishing healthy (not stalled).' : '\nRESULT: publishing stalled or unhealthy — see alerts above.');
process.exit(ok ? 0 : 2);
