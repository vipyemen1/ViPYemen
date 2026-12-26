import { mkdirSync, writeFileSync } from 'node:fs'; // v6.38.0 live recheck
const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing key'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
async function post(path, body) {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: H, body: JSON.stringify(body || {}) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, ok: r.ok && j?.ok !== false, json: j, text: t.slice(0, 500) };
}
async function rest(path) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t.slice(0,300)}`); return t ? JSON.parse(t) : [];
}
const out = { at: new Date().toISOString(), reprocess: null, gate: null, worker: null, rows: [], active: null, error: null };
try {
  out.reprocess = await post('/functions/v1/auto-ingest', { action: 'reprocess_pending', limit: 30, source_host: 'sakank.com', force: true });
  await new Promise(r => setTimeout(r, 1000));
  out.gate = await post('/functions/v1/auto-ingest', { action: 'gate_pending', source_host: 'sakank.com', profile: 'strict_real_estate', limit: 50 });
  await new Promise(r => setTimeout(r, 1000));
  out.worker = await post('/functions/v1/automation-worker', { action: 'run', limit: 10, worker: 'v6380-live-fix' });
  await new Promise(r => setTimeout(r, 1500));
  out.rows = await rest('listings?select=id,title,status,price,currency,contact_phone,source_url,telegram_message_id,telegram_published_at,admin_note,fields&source_url=like.*sakank.com*&order=created_at.asc');
  out.active = await rest('listings?select=id,title,status,telegram_message_id,image_url&status=eq.active&order=telegram_published_at.desc.nullslast&limit=40');
} catch (e) { out.error = String(e?.message || e); }
mkdirSync('release/v6.38.0', { recursive: true });
writeFileSync('release/v6.38.0/sakank_fix.json', JSON.stringify(out, null, 2));
const esc = v => String(v ?? '').replace(/\|/g,'\\|').replace(/\n/g,' ').slice(0,160);
let md = `# إصلاح سكنك v6.38.0 — ${out.at}\n\n- reprocess: HTTP ${out.reprocess?.status} ${JSON.stringify(out.reprocess?.json)?.slice(0,300)}\n- gate: HTTP ${out.gate?.status} ok=${out.gate?.json?.ok} checked=${out.gate?.json?.gate?.checked} published=${out.gate?.json?.gate?.published} held=${out.gate?.json?.gate?.held}\n- worker: HTTP ${out.worker?.status} ${JSON.stringify(out.worker?.json)?.slice(0,400)}\n- error: ${esc(out.error)}\n\n## صفوف سكنك\n\n| العنوان | الحالة | السعر | العملة | الهاتف | تليجرام | السبب |\n|---|---|---|---|---|---|---|\n`;
for (const r of out.rows.filter(x => ['pending_review','active'].includes(x.status))) md += `| ${esc(r.title)} | ${r.status} | ${r.price ?? ''} | ${esc(r.currency)} | ${esc(r.contact_phone)} | ${r.telegram_message_id || '—'} | ${esc(r.admin_note)} |\n`;
writeFileSync('release/v6.38.0/sakank_fix.md', md);
console.log('done', out.gate?.json?.gate?.published, out.error);
