// v6.33.0 one-shot: apply the mandatory publish quality gate to the 11
// pending_review hrajye.com listings only. Passers become active; the rest
// stay pending_review with exact hold reasons. Never deletes, never touches
// app_config or other sources. Uses the service role key.
import { mkdirSync, writeFileSync } from 'node:fs';

const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function rest(path) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const res = await fetch(`${URL_BASE}/functions/v1/auto-ingest`, {
  method: 'POST', headers,
  body: JSON.stringify({ action: 'gate_pending', source_host: 'hrajye.com', limit: 50 }),
});
const runText = await res.text();
let runJson = null;
try { runJson = JSON.parse(runText); } catch { /* keep text */ }
console.log(`gate_pending HTTP=${res.status}`);
if (!res.ok || runJson?.ok !== true) throw new Error(`gate_pending failed: ${res.status} ${runText.slice(0, 400)}`);

await new Promise((r) => setTimeout(r, 1000));
const counts = {};
for (const st of ['pending_review', 'rejected', 'archived', 'blocked', 'active']) {
  const r = await fetch(`${URL_BASE}/rest/v1/listings?select=id&status=eq.${st}`, { headers: { ...headers, Prefer: 'count=exact', Range: '0-0' } });
  counts[st] = Number((r.headers.get('content-range') || '').split('/')[1] || 0) || 0;
}
const active = await rest('listings?select=id,title,category,price,currency,city,image_url,created_at,published_at,expires_at,source_url&status=eq.active&order=created_at.asc&limit=100');
const cfg = await rest('app_config?select=key,value&key=in.(automation_control,auto_publish_paused,ingest_quarantine_mode)');

const gate = runJson.gate;
const payload = { at: new Date().toISOString(), gate, counts, active_count: active.length, active, app_config: cfg };
mkdirSync('release/v6.33.0', { recursive: true });
writeFileSync('release/v6.33.0/GATE_HRJYE_REPORT.json', JSON.stringify(payload, null, 2));

const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 160);
const mark = (b) => (b ? '✅' : '❌');
let md = '# v6.33.0 — أول تشغيل لبوابة الجودة على 11 إعلاناً حراجياً معلقاً\n\n';
md += `- التاريخ (UTC): ${payload.at}\n`;
md += `- HTTP: ${res.status} ، ok: ${runJson?.ok === true}\n`;
md += `- المضيف المستهدف: ${gate.source_host} فقط\n`;
md += `- النتائج: فُحص ${gate.checked} — نُشر ${gate.published} — بقي في الحجر ${gate.held}\n`;
md += `- الحالات بعد التشغيل: ${JSON.stringify(counts)}\n`;
md += `- app_config بعد التشغيل: ${JSON.stringify(cfg)}\n\n`;
md += '| # | العنوان | الصورة | الوصف ≥40 | عنوان عربي | السعر/النطاق | لا تكرار | القرار | السبب إن حُجز |\n|---|---|---|---|---|---|---|---|---|\n';
gate.items.forEach((it, i) => {
  const chk = (k) => it.checks.find((c) => c.key === k);
  md += `| ${i + 1} | ${esc(it.title)} | ${mark(chk('image')?.ok)} | ${mark(chk('description')?.ok)} | ${mark(chk('title')?.ok)} | ${mark(chk('price')?.ok)} | ${mark(chk('duplicate')?.ok)} | ${it.decision === 'published' ? 'نُشر (active)' : 'بقي pending_review'} | ${esc(it.decision === 'held' ? it.reasons.join('، ') : '—')} |\n`;
});
md += '\n## تفاصيل شرط السعر لكل إعلان\n\n';
gate.items.forEach((it, i) => {
  const p = it.checks.find((c) => c.key === 'price');
  md += `${i + 1}. **${esc(it.title)}** — ${esc(it.price ?? 'null')} ${esc(it.currency ?? '')} — ${esc(p?.detail || '')}\n`;
});
md += '\n## الإعلانات المنشورة (active)\n\n';
md += '| # | id | العنوان | الرابط الحي |\n|---|---|---|---|\n';
active.forEach((a, i) => {
  const path = a.category === 'jobs' ? 'job' : a.category === 'real_estate' ? 'property' : 'offer';
  md += `| ${i + 1} | ${a.id} | ${esc(a.title)} | https://vi-p-yemen.vercel.app/${path}/${a.id} |\n`;
});
md += '\n- لا حذف، لا تغيير على auto_publish_paused=true ولا ingest_quarantine_mode=true، ولم يُلمس أي صف من sanaaonline أو sakank.\n';
writeFileSync('release/v6.33.0/GATE_HRJYE_REPORT.md', md);
console.log(JSON.stringify({ counts, published: gate.published, held: gate.held, active_count: active.length }));
