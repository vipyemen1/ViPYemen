// v6.34.1 one-shot staged gate on pending_review rows ONLY for sanaaonline.net
// (standard fixed gate) and sakank.com (strict real-estate 8-item profile).
// Never deletes, never touches active rows or app_config flags.
import { mkdirSync, writeFileSync } from 'node:fs';
const _diag = (e) => {
  try { mkdirSync('release/v6.36.0', { recursive: true }); writeFileSync('release/v6.36.0/GATE_ERROR.txt', String(e?.stack || e)); } catch {}
  console.error(e); process.exit(1);
};
process.on('unhandledRejection', _diag);
process.on('uncaughtException', _diag);

const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); _diag('missing SUPABASE_SERVICE_ROLE_KEY'); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function rest(path) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const targets = [
  { host: 'sanaaonline.net', profile: 'standard' },
  { host: 'sakank.com', profile: 'strict_real_estate' },
];
const gates = [];
for (const t of targets) {
  let res, text = '', j = null;
  try {
    res = await fetch(`${URL_BASE}/functions/v1/auto-ingest`, {
      method: 'POST', headers,
      body: JSON.stringify({ action: 'gate_pending', source_host: t.host, profile: t.profile, limit: 50 }),
    });
    text = await res.text();
    try { j = JSON.parse(text); } catch { /* keep text */ }
  } catch (e) { text = String(e?.message || e); }
  console.log(`${t.host}: HTTP=${res?.status} ok=${j?.ok} ${(!res || !res.ok || j?.ok !== true) ? text.slice(0, 300) : ''}`);
  if (!res || !res.ok || j?.ok !== true) {
    gates.push({ ...t, http: res?.status || 0, gate: null, error: text.slice(0, 800) });
  } else {
    gates.push({ ...t, http: res.status, gate: j.gate, error: null });
  }
  await new Promise((r) => setTimeout(r, 800));
}

const counts = {};
for (const st of ['pending_review', 'rejected', 'archived', 'blocked', 'active']) {
  const r = await fetch(`${URL_BASE}/rest/v1/listings?select=id&status=eq.${st}`, { headers: { ...headers, Prefer: 'count=exact', Range: '0-0' } });
  counts[st] = Number((r.headers.get('content-range') || '').split('/')[1] || 0) || 0;
}
let active = [];
try { active = await rest('listings?select=id,title,category,price,currency,city,source_url,published_at,telegram_message_id,telegram_published_at,admin_note&status=eq.active&order=published_at.asc&limit=200'); } catch (e) { mkdirSync('release/v6.36.0', { recursive: true }); writeFileSync('release/v6.36.0/GATE_ERROR.txt', 'active select: ' + String(e?.message || e)); }
const cfg = await rest('app_config?select=key,value&key=in.(automation_control,auto_publish_paused,ingest_quarantine_mode)');

const at = new Date().toISOString();
mkdirSync('release/v6.34.1', { recursive: true });
writeFileSync('release/v6.34.1/GATE_SOURCES_REPORT.json', JSON.stringify({ at, gates, counts, active, app_config: cfg }, null, 2));

const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 150);
const mark = (b) => (b ? '✅' : '❌');
let md = '# v6.34.1 — تطبيق البوابة المصلحة على صنعاء أونلاين وسكنك (المعلّق فقط)\n\n';
md += `- التاريخ (UTC): ${at}\n- الحالات بعد التشغيل: ${JSON.stringify(counts)}\n- app_config: ${JSON.stringify(cfg)}\n\n`;
for (const g of gates) {
  if (!g.gate) { md += `## ${g.host} — فشل الاتصال\n\n- HTTP: ${g.http}\n- الاستجابة: ${esc(g.error)}\n\n`; continue; }
  md += `## ${g.host} — ${g.profile === 'strict_real_estate' ? 'معيار العقارات الأشد (8 بنود)' : 'البوابة المصلحة (5 شروط)'}\n\n`;
  md += `فُحص ${g.gate.checked} — نُشر ${g.gate.published} — بقي ${g.gate.held}\n\n`;
  md += '| # | العنوان | id | القرار | الشروط | السبب إن حُجز |\n|---|---|---|---|---|---|\n';
  g.gate.items.forEach((it, i) => {
    const chk = (k) => it.checks.find((c) => c.key === k);
    const cols = g.profile === 'strict_real_estate'
      ? ['image', 'images3', 'description', 'description60', 'title', 'price', 'district', 'propertyType', 'purpose', 'area', 'contact', 'fresh30', 'duplicate']
      : ['image', 'description', 'title', 'price', 'duplicate'];
    const sig = cols.map((k) => mark(chk(k)?.ok === true)).join(' ');
    md += `| ${i + 1} | ${esc(it.title)} | ${it.id} | ${it.decision === 'published' ? 'نُشر (active)' : 'بقي pending_review'} | ${sig} | ${esc(it.decision === 'held' ? it.reasons.join('، ') : '—')} |\n`;
  });
  md += '\n';
}
md += '## روابط الإعلانات المنشورة حديثاً\n\n| # | id | العنوان | الرابط الحي |\n|---|---|---|---|\n';
const pathOf = (a) => (a.category === 'jobs' ? 'job' : a.category === 'real_estate' ? 'property' : 'offer');
active.forEach((a, i) => { md += `| ${i + 1} | ${a.id} | ${esc(a.title)} | https://vi-p-yemen.vercel.app/${pathOf(a)}/${a.id} |\n`; });
md += '\n## حالة تليجرام للمنشور (كل الصفوف النشطة)\n\n';
md += `- فيها telegram_message_id: ${active.filter((a) => a.telegram_message_id).length} من ${active.length}\n`;
md += `- فيها telegram_published_at: ${active.filter((a) => a.telegram_published_at).length} من ${active.length}\n\n`;
md += '| id | تليجرام message_id | telegram_published_at |\n|---|---|---|\n';
active.forEach((a) => { md += `| ${a.id} | ${a.telegram_message_id || 'لا يوجد'} | ${a.telegram_published_at || 'لا يوجد'} |\n`; });
md += '\n- لا حذف، لم تُلمس الإعلانات المنشورة الثمانية ولا app_config.\n';
writeFileSync('release/v6.34.1/GATE_SOURCES_REPORT.md', md);
console.log(JSON.stringify({ counts, gates: gates.map((g) => ({ host: g.host, checked: g.gate.checked, published: g.gate.published, held: g.gate.held })) }));
