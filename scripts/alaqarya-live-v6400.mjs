// v6.40.0 — Alaqarya (ye.alaqarya.com) controlled first run:
// 10 items with the approved 8-item strict real-estate completeness gate.
// Uses the dedicated alaqarya_sync action (offers page Nuxt data, because the
// sitemap.xml only contains http://localhost links). Passers are published and
// sent to Telegram once via the queue worker. Never deletes any listing.
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const HOST = 'ye.alaqarya.com';
const UA = 'ViPYemenBot/2.0 (+https://vipyemen.app)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rest(path) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${path}: ${t.slice(0, 400)}`);
  return t ? JSON.parse(t) : [];
}
async function fn(name, body) {
  const r = await fetch(`${BASE}/functions/v1/${name}`, { method: 'POST', headers: H, body: JSON.stringify(body || {}) });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch { /* keep text */ }
  return { status: r.status, ok: r.ok && j?.ok !== false, json: j, text: t.slice(0, 2000) };
}

const out = {
  at: new Date().toISOString(),
  mode: 'ALAQQARYA_FIRST_RUN_V6400',
  source: null,
  source_before: [],
  probe: {},
  sync_calls: [],
  gate: null,
  worker: null,
  rows: [],
  live_checks: [],
  ingest_logs: [],
  error: null,
  errors: [],
};

const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 200);
const mark = (b) => (b ? '✅' : '❌');

async function probe(url, accept) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, signal: ctrl.signal });
    clearTimeout(timer);
    const body = await res.text();
    return {
      url, http: res.status, ok: res.ok, bytes: body.length,
      content_type: res.headers.get('content-type') || '',
      loc_count: (body.match(/<loc>/gi) || []).length,
      offer_links: [...new Set(Array.from(body.matchAll(/\/ar\/offers\/(\d+)/g)).map((m) => m[1]))].length,
      localhost_locs: (body.match(/<loc>http:\/\/localhost/gi) || []).length,
      snippet: res.ok ? body.slice(0, 300) : body.slice(0, 700),
    };
  } catch (e) { return { url, http: 0, ok: false, error: String(e?.message || e) }; }
}

async function main() {
  const sources = await rest(`ingest_sources?select=id,name,url,category,type,is_active,fail_count,last_status,last_run_at&or=(url.ilike.*alaqarya*)&order=created_at.asc`);
  out.source_before = sources.map((s) => ({ id: s.id, name: s.name, url: s.url, is_active: s.is_active, fail_count: s.fail_count, last_status: s.last_status }));
  const target = sources.find((s) => /sitemap\.xml/i.test(String(s.url || ''))) || sources[0] || null;
  out.source = target ? { id: target.id, name: target.name, url: target.url } : null;

  out.probe.sitemap = await probe('https://ye.alaqarya.com/sitemap.xml', 'application/xml,text/xml,*/*');
  out.probe.offers = await probe('https://ye.alaqarya.com/ar/offers', 'text/html,*/*');

  // First run: dedicated Alaqarya parser, at most 3 passes to reach 10 new items.
  let inserted = 0;
  for (let pass = 1; pass <= 3; pass++) {
    if (inserted >= 10) break;
    const remaining = Math.max(1, 10 - inserted);
    const r = await fn('auto-ingest', { action: 'alaqarya_sync', limit: remaining });
    out.sync_calls.push({ pass, status: r.status, ok: r.ok, json: r.json, text: r.ok ? null : r.text });
    if (!r.ok || !r.json?.ok) { out.errors.push(`alaqarya_sync pass ${pass}: HTTP ${r.status} ${r.text}`); break; }
    const st = r.json?.alaqarya_sync || {};
    if (st.error) out.errors.push(`alaqarya_sync pass ${pass}: ${st.error}`);
    inserted += Number(st.inserted || 0);
    if (Number(st.inserted || 0) === 0) break;
    await sleep(1200);
  }
  out.inserted_total = inserted;

  // Apply the approved 8-item completeness gate to pending Alaqarya rows.
  const g = await fn('auto-ingest', { action: 'gate_pending', source_host: HOST, profile: 'strict_real_estate', limit: 50 });
  out.gate = { status: g.status, ok: g.ok, json: g.json, text: g.ok ? null : g.text };
  if (!g.ok || g.json?.ok !== true) out.errors.push(`gate_pending: HTTP ${g.status} ${g.text}`);

  // Deliver queued Telegram posts once.
  const w = await fn('automation-worker', { action: 'run', limit: 20, worker: 'v6400-alaqarya' });
  out.worker = { status: w.status, ok: w.ok, json: w.json, text: w.ok ? null : w.text };
  if (!w.ok) out.errors.push(`automation-worker: HTTP ${w.status} ${w.text}`);
  await sleep(2500);

  out.rows = await rest(`listings?select=id,title,status,category,price,currency,city,image_url,contact_phone,source_name,source_url,telegram_message_id,telegram_published_at,admin_note,fields,created_at,updated_at&category=eq.real_estate&source_url=ilike.*alaqarya*&order=created_at.desc&limit=80`);
  out.source_after = await rest(`ingest_sources?select=id,name,url,is_active,fail_count,last_status,last_run_at&or=(url.ilike.*alaqarya*)`);
  try {
    out.ingest_logs = await rest(`ingest_logs?select=run_at,source_id,fetched,inserted,pending,published,rejected,blocked,skipped_duplicate,telegram_posted,error&source_id=eq.${target?.id}&order=run_at.desc&limit=10`);
  } catch (e) { out.errors.push(`ingest_logs: ${String(e?.message || e).slice(0, 200)}`); }

  // Live HTTP checks for up to 3 newly published pages.
  const publishedIds = new Set((out.gate?.json?.gate?.items || []).filter((i) => i.decision === 'published').map((i) => i.id));
  const activeNew = out.rows.filter((r) => r.status === 'active' && (!publishedIds.size || publishedIds.has(r.id))).slice(0, 3);
  for (const r of activeNew) {
    const url = `https://vi-p-yemen.vercel.app/property/${r.id}`;
    let check = { id: r.id, url, http: 0, ok: false };
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      const html = await res.text();
      check = { id: r.id, url, http: res.status, ok: res.ok, bytes: html.length, has_root: /id="root"/.test(html) || /application\/ld\+json/.test(html) };
    } catch (e) { check.error = String(e?.message || e); }
    out.live_checks.push(check);
  }
}

try { await main(); } catch (e) { out.error = String(e?.stack || e); out.errors.push(String(e?.message || e)); }

// ---- Report ----
mkdirSync('release/v6.40.0', { recursive: true });
writeFileSync('release/v6.40.0/alaqarya_report.json', JSON.stringify(out, null, 2));

const gateItems = out.gate?.json?.gate?.items || [];
const lastSync = out.sync_calls.map((c) => c.json?.alaqarya_sync).filter(Boolean).slice(-1)[0] || null;
let md = `# تقرير أول تشغيل للعقارية (ye.alaqarya.com) — v6.40.0\n\n- التاريخ (UTC): ${out.at}\n- الوضع: أول 10 إعلانات بمعيار الاكتمال الثماني (strict_real_estate) — نشر المجتاز فقط، ولا حذف.\n`;
md += `- المصدر: ${esc(out.source?.name)} — ${esc(out.source?.url)} (id: ${out.source?.id || '—'})\n`;
md += `- فحص sitemap.xml: HTTP ${out.probe.sitemap?.http ?? '—'} — روابط localhost: ${out.probe.sitemap?.localhost_locs ?? '—'} من ${out.probe.sitemap?.loc_count ?? '—'} (لذلك لا يصلح Sitemap).\n`;
md += `- فحص صفحة العروض /ar/offers: HTTP ${out.probe.offers?.http ?? '—'} — ${out.probe.offers?.bytes ?? 0} بايت — روابط عروض: ${out.probe.offers?.offer_links ?? 0}\n`;
md += `- محلل العقارية: مرات ${out.sync_calls.length} — إجمالي inserted: ${out.inserted_total ?? 0}${lastSync ? ` — fetched=${lastSync.fetched} inspected=${lastSync.inspected} skipped_existing=${lastSync.skipped_existing}` : ''}\n`;
md += `- gate: HTTP ${out.gate?.status ?? '—'} — فُحص ${out.gate?.json?.gate?.checked ?? 0} — نُشر ${out.gate?.json?.gate?.published ?? 0} — بقي ${out.gate?.json?.gate?.held ?? 0}\n`;
md += `- automation-worker: HTTP ${out.worker?.status ?? '—'} ok=${out.worker?.json?.ok} done=${out.worker?.json?.done ?? '—'} failed=${out.worker?.json?.failed ?? '—'} skipped=${out.worker?.json?.skipped ?? out.worker?.json?.skipped_count ?? '—'}\n`;
md += `- أخطاء: ${out.errors.length ? out.errors.map(esc).join(' | ') : 'لا شيء'}\n`;
if (out.error) md += `- خطأ عام: \`${esc(out.error).slice(0, 800)}\`\n`;
if (out.probe.sitemap && !out.probe.sitemap.ok) md += `- مقتطف sitemap: \`${esc(out.probe.sitemap.snippet || out.probe.sitemap.error || '')}\`\n`;
if (out.probe.offers && !out.probe.offers.ok) md += `- مقتطف صفحة العروض: \`${esc(out.probe.offers.snippet || out.probe.offers.error || '')}\`\n`;

md += `\n## حالة المصدر قبل/بعد\n\n| id | الاسم | URL | نشط قبل | نشط بعد | آخر حالة |\n|---|---|---|---|---|---|\n`;
for (const b of out.source_before) {
  const a = (out.source_after || []).find((x) => x.id === b.id) || {};
  md += `| ${b.id} | ${esc(b.name)} | ${esc(b.url)} | ${b.is_active} | ${a.is_active ?? '—'} | ${esc(a.last_status)} |\n`;
}

md += `\n## جدول قرارات البوابة (كل صف فُحص)\n\n`;
const cols = ['image', 'description', 'title', 'price', 'duplicate', 'images3', 'district', 'propertyType', 'purpose', 'area', 'contact', 'description60', 'fresh30'];
const labels = { image: 'صورة', description: 'وصف', title: 'عنوان', price: 'سعر', duplicate: 'تكرار', images3: '3صور', district: 'حي', propertyType: 'نوع', purpose: 'غرض', area: 'مساحة', contact: 'تواصل', description60: 'وصف60', fresh30: 'حديث30' };
md += `| # | العنوان | id | القرار | ${cols.map((c) => labels[c]).join(' ')} | أسباب الحجز |\n|---|---|---|---|${cols.map(() => '---').join('|')}|---|\n`;
if (!gateItems.length) {
  md += `| — | لا توجد صفوف فُحصت (انظر الأخطاء أعلاه) | — | — | — | — |\n`;
} else {
  gateItems.forEach((it, i) => {
    const chk = (k) => it.checks?.find((c) => c.key === k);
    const sig = cols.map((k) => mark(chk(k)?.ok === true)).join(' ');
    const held = it.decision === 'published' ? '—' : (it.reasons || []).map(esc).join('، ');
    md += `| ${i + 1} | ${esc(it.title)} | ${it.id} | ${it.decision === 'published' ? 'نُشر (active)' : 'بقي pending_review'} | ${sig} | ${held} |\n`;
  });
}

md += `\n## تفاصيل الصفوف المخزنة للعقارية (10)\n\n| id | العنوان | الحالة | السعر | العملة | المدينة | الحي | المساحة | صور المصدر | صور مخزنة | تليجرام id | admin_note |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
for (const r of out.rows.filter((x) => ['active', 'pending_review'].includes(x.status))) {
  md += `| ${r.id} | ${esc(r.title)} | ${r.status} | ${r.price ?? ''} | ${esc(r.currency)} | ${esc(r.city)} | ${esc(r.fields?.district)} | ${esc(r.fields?.area)} | ${r.fields?.sourceImagesCount ?? '—'} | ${(r.fields?.images || []).length} | ${r.telegram_message_id || '—'} | ${esc(r.admin_note)} |\n`;
}

md += `\n## تليجرام (مرة واحدة عبر الطابور)\n\n| id | العنوان | message_id | وقت النشر | رابط تليجرام |\n|---|---|---|---|---|\n`;
const withTg = out.rows.filter((r) => r.telegram_message_id);
if (!withTg.length) md += `| — | لا منشورات جديدة أُرسلت | — | — | — |\n`;
for (const r of withTg) md += `| ${r.id} | ${esc(r.title)} | ${r.telegram_message_id} | ${r.telegram_published_at} | https://t.me/Vipyemen/${r.telegram_message_id} |\n`;

md += `\n## الروابط الحية (حتى 3)\n\n`;
if (!out.live_checks.length) md += `- لا توجد روابط منشورة جديدة للفحص (نُشر ${out.gate?.json?.gate?.published ?? 0} من أصل ${out.gate?.json?.gate?.checked ?? 0}).\n`;
for (const c of out.live_checks) md += `- ${c.url} — HTTP ${c.http}${c.ok ? ' ✅' : ' ❌'}\n`;

md += `\n## سجلات الجلب (ingest_logs)\n\n| الوقت | fetched | inserted | pending | published | skipped_dup | telegram_posted | error |\n|---|---|---|---|---|---|---|---|\n`;
for (const l of out.ingest_logs) md += `| ${l.run_at} | ${l.fetched} | ${l.inserted} | ${l.pending ?? ''} | ${l.published ?? ''} | ${l.skipped_duplicate} | ${l.telegram_posted ?? ''} | ${esc(l.error)} |\n`;

md += `\n## ردود alaqarya_sync الخام (للتوثيق)\n\n`;
out.sync_calls.forEach((c) => {
  const s = c.json?.alaqarya_sync;
  md += `- محاولة ${c.pass}: HTTP ${c.status} — ${s ? `fetched=${s.fetched} inspected=${s.inspected} inserted=${s.inserted} pending=${s.pending} skipped_existing=${s.skipped_existing} reasons=${esc(JSON.stringify(s.held_reasons))} error=${esc(s.error)}` : esc(c.text || JSON.stringify(c.json)?.slice(0, 400))}\n`;
});
if (out.gate && !out.gate.ok) md += `\n## رد gate_pending الخام\n\n\`\`\`\n${String(out.gate.text || '').slice(0, 3000)}\n\`\`\`\n`;
writeFileSync('release/v6.40.0/ALAQQARYA_REPORT.md', md);
console.log('done', { inserted: out.inserted_total, checked: out.gate?.json?.gate?.checked, published: out.gate?.json?.gate?.published, errors: out.errors.length });
