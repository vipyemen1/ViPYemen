// v6.40.0 — Alaqarya (ye.alaqarya.com) controlled first run:
// 10 items with the approved 8-item strict real-estate completeness gate.
// Passers are published and delivered to Telegram once via the queue worker.
// Never deletes any listing. Restores the source active flag after the batch.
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
async function patch(path, body) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch { /* keep text */ }
  return { status: r.status, ok: r.ok, json: j, text: t.slice(0, 600) };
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
  probe: null,
  sync_calls: [],
  source_after: null,
  gate: null,
  worker: null,
  rows: [],
  telegram_jobs: [],
  live_checks: [],
  ingest_logs: [],
  error: null,
  errors: [],
};

const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 200);
const mark = (b) => (b ? '✅' : '❌');

async function main() {
  // 1) Locate Alaqarya sources and prepare exactly one active sitemap source for this batch.
  const sources = await rest(`ingest_sources?select=id,name,url,category,type,is_active,fail_count,last_status,last_run_at&or=(url.ilike.*alaqarya*)&order=created_at.asc`);
  out.source_before = sources.map((s) => ({ id: s.id, name: s.name, url: s.url, is_active: s.is_active, fail_count: s.fail_count, last_status: s.last_status }));
  if (!sources.length) throw new Error('لا يوجد صف مصدر للعقارية في ingest_sources');
  const target = sources.find((s) => /sitemap\.xml/i.test(String(s.url || ''))) || sources[0];
  out.source = { id: target.id, name: target.name, url: target.url, prev_active: target.is_active, prev_fail_count: target.fail_count };
  // Activate only the chosen sitemap source (temporary), keep the others inactive.
  for (const s of sources) {
    if (s.id === target.id) {
      const p = await patch(`ingest_sources?id=eq.${s.id}`, { is_active: true, fail_count: 0, last_status: 'v6400_alaqarya_first_run' });
      if (!p.ok) out.errors.push(`activate ${s.id}: HTTP ${p.status} ${p.text}`);
    } else if (s.is_active) {
      const p = await patch(`ingest_sources?id=eq.${s.id}`, { is_active: false });
      if (!p.ok) out.errors.push(`deactivate duplicate ${s.id}: HTTP ${p.status} ${p.text}`);
    }
  }

  // 2) Direct read-only probe of the sitemap for exact bad-source evidence.
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    const res = await fetch(target.url, { headers: { 'User-Agent': UA, Accept: 'application/xml,text/xml,*/*' }, signal: ctrl.signal });
    clearTimeout(timer);
    const body = await res.text();
    out.probe = {
      url: target.url, http: res.status, ok: res.ok, bytes: body.length,
      content_type: res.headers.get('content-type') || '',
      loc_count: (body.match(/<loc>/gi) || []).length,
      snippet: res.ok ? body.slice(0, 300) : body.slice(0, 600),
    };
  } catch (e) {
    out.probe = { url: target.url, http: 0, ok: false, error: String(e?.message || e) };
  }

  // 3) First run: targeted sync, at most 3 passes to reach 10 processed items
  // (the edge function stops gracefully near its time budget).
  let inserted = 0;
  for (let pass = 1; pass <= 3; pass++) {
    const r = await fn('auto-ingest', { action: 'sync', source_host: HOST, no_cleanup: true });
    out.sync_calls.push({ pass, status: r.status, ok: r.ok, json: r.json, text: r.ok ? null : r.text });
    const res0 = r.json?.results?.[0];
    if (!r.ok || !r.json?.ok) {
      out.errors.push(`sync pass ${pass}: HTTP ${r.status} ${r.text}`);
      break;
    }
    if (r.json?.paused) { out.errors.push(`sync pass ${pass}: paused (${r.json?.skipped || 'auto_publish_paused'})`); break; }
    if (!res0) { out.errors.push(`sync pass ${pass}: لا نتيجة مصدر (only_host=${r.json?.only_host})`); break; }
    if (res0.error) out.errors.push(`sync pass ${pass}: ${res0.error}`);
    inserted += Number(res0.inserted || 0);
    if (inserted >= 10) break;
    if (res0.error || Number(res0.inserted || 0) === 0) break;
    await sleep(1500);
  }
  out.inserted_total = inserted;

  // 4) Restore the source flags to their previous state so the scheduled sync
  // does not fetch more than this approved first batch.
  for (const s of sources) {
    const prev = out.source_before.find((x) => x.id === s.id);
    if (!prev) continue;
    const restore = s.id === target.id
      ? { is_active: prev.is_active === true, fail_count: prev.fail_count ?? 0 }
      : { is_active: prev.is_active === true };
    const p = await patch(`ingest_sources?id=eq.${s.id}`, restore);
    if (!p.ok) out.errors.push(`restore ${s.id}: HTTP ${p.status} ${p.text}`);
  }
  out.source_after = await rest(`ingest_sources?select=id,name,url,is_active,fail_count,last_status,last_run_at&or=(url.ilike.*alaqarya*)`);

  // 5) Apply the approved 8-item completeness gate to pending Alaqarya rows.
  const g = await fn('auto-ingest', { action: 'gate_pending', source_host: HOST, profile: 'strict_real_estate', limit: 50 });
  out.gate = { status: g.status, ok: g.ok, json: g.json, text: g.ok ? null : g.text };
  if (!g.ok || g.json?.ok !== true) out.errors.push(`gate_pending: HTTP ${g.status} ${g.text}`);

  // 6) Deliver queued Telegram posts once.
  const w = await fn('automation-worker', { action: 'run', limit: 20, worker: 'v6400-alaqarya' });
  out.worker = { status: w.status, ok: w.ok, json: w.json, text: w.ok ? null : w.text };
  if (!w.ok) out.errors.push(`automation-worker: HTTP ${w.status} ${w.text}`);
  await sleep(2500);

  // 7) Collect rows, jobs, ingest logs.
  out.rows = await rest(`listings?select=id,title,status,category,price,currency,city,image_url,contact_phone,source_name,source_url,telegram_message_id,telegram_published_at,admin_note,fields,created_at,updated_at&category=eq.real_estate&source_url=ilike.*alaqarya*&order=created_at.desc&limit=80`);
  try {
    out.telegram_jobs = await rest(`system_jobs?select=id,job_type,status,payload,created_at,updated_at&job_type=eq.telegram_publish&order=created_at.desc&limit=20`);
  } catch (e) { out.errors.push(`system_jobs: ${String(e?.message || e).slice(0, 200)}`); }
  try {
    out.ingest_logs = await rest(`ingest_logs?select=run_at,source_id,fetched,inserted,pending,published,rejected,blocked,skipped_duplicate,telegram_posted,error&source_id=eq.${target.id}&order=run_at.desc&limit=10`);
  } catch (e) { out.errors.push(`ingest_logs: ${String(e?.message || e).slice(0, 200)}`); }

  // 8) Live HTTP checks for up to 3 newly published pages.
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
const itemById = new Map(out.rows.map((r) => [r.id, r]));
let md = `# تقرير أول تشغيل للعقارية (ye.alaqarya.com) — v6.40.0\n\n- التاريخ (UTC): ${out.at}\n- الوضع: أول 10 إعلانات بمعيار الاكتمال الثماني (strict_real_estate) — نشر المجتاز فقط، ولا حذف.\n`;
md += `- المصدر المستخدم: ${esc(out.source?.name)} — ${esc(out.source?.url)} (id: ${out.source?.id || '—'})\n`;
md += `- فحص المصدر المباشر (sitemap): HTTP ${out.probe?.http ?? '—'}${out.probe?.ok ? ` — ${out.probe?.bytes} بايت — ${out.probe?.loc_count} رابط` : ''}${out.probe?.error ? ` — ${esc(out.probe?.error)}` : ''}\n`;
if (out.probe && !out.probe.ok) md += `- مقتطف الرد: \`${esc(out.probe.snippet || out.probe.error || '')}\`\n`;
md += `- مرات sync: ${out.sync_calls.length} — إجمالي inserted: ${out.inserted_total ?? 0}\n`;
md += `- gate: HTTP ${out.gate?.status ?? '—'} — فُحص ${out.gate?.json?.gate?.checked ?? 0} — نُشر ${out.gate?.json?.gate?.published ?? 0} — بقي ${out.gate?.json?.gate?.held ?? 0}\n`;
md += `- automation-worker: HTTP ${out.worker?.status ?? '—'} ok=${out.worker?.json?.ok} done=${out.worker?.json?.done ?? '—'} failed=${out.worker?.json?.failed ?? '—'} skipped=${out.worker?.json?.skipped_count ?? '—'}\n`;
md += `- أخطاء: ${out.errors.length ? out.errors.map(esc).join(' | ') : 'لا شيء'}\n`;
if (out.error) md += `- خطأ عام: \`${esc(out.error).slice(0, 800)}\`\n`;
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
  md += `| — | لا توجد صفوف فُحصت (انظر أخطاء المصدر أعلاه) | — | — | — | — |\n`;
} else {
  gateItems.forEach((it, i) => {
    const chk = (k) => it.checks?.find((c) => c.key === k);
    const sig = cols.map((k) => mark(chk(k)?.ok === true)).join(' ');
    const held = it.decision === 'published' ? '—' : (it.reasons || []).map(esc).join('، ');
    md += `| ${i + 1} | ${esc(it.title)} | ${it.id} | ${it.decision === 'published' ? 'نُشر (active)' : 'بقي pending_review'} | ${sig} | ${held} |\n`;
  });
}
md += `\n## تفاصيل الصفوف المخزنة للعقارية\n\n| id | العنوان | الحالة | السعر | العملة | المدينة | تليجرام id | وقت تليجرام | admin_note |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const r of out.rows.filter((x) => ['active', 'pending_review'].includes(x.status))) {
  md += `| ${r.id} | ${esc(r.title)} | ${r.status} | ${r.price ?? ''} | ${esc(r.currency)} | ${esc(r.city)} | ${r.telegram_message_id || '—'} | ${r.telegram_published_at || '—'} | ${esc(r.admin_note)} |\n`;
}
md += `\n## تليجرام (مرة واحدة عبر الطابور)\n\n| id | العنوان | message_id | وقت النشر | رابط تليجرام |\n|---|---|---|---|---|\n`;
const withTg = out.rows.filter((r) => r.telegram_message_id);
if (!withTg.length) md += `| — | لا منشورات جديدة أُرسلت | — | — | — |\n`;
for (const r of withTg) md += `| ${r.id} | ${esc(r.title)} | ${r.telegram_message_id} | ${r.telegram_published_at} | https://t.me/Vipyemen/${r.telegram_message_id} |\n`;
md += `\n## الروابط الحية (حتى 3)\n\n`;
if (!out.live_checks.length) md += `- لا توجد روابط منشورة جديدة للفحص (نُشر ${out.gate?.json?.gate?.published ?? 0}).\n`;
for (const c of out.live_checks) md += `- ${c.url} — HTTP ${c.http}${c.ok ? ' ✅' : ' ❌'}\n`;
md += `\n## سجلات الجلب (ingest_logs)\n\n| الوقت | fetched | inserted | pending | published | skipped_dup | telegram_posted | error |\n|---|---|---|---|---|---|---|---|\n`;
for (const l of out.ingest_logs) md += `| ${l.run_at} | ${l.fetched} | ${l.inserted} | ${l.pending ?? ''} | ${l.published ?? ''} | ${l.skipped_duplicate} | ${l.telegram_posted ?? ''} | ${esc(l.error)} |\n`;
md += `\n## ردود sync الخام (للتوثيق)\n\n`;
out.sync_calls.forEach((c) => {
  const r0 = c.json?.results?.[0];
  md += `- محاولة ${c.pass}: HTTP ${c.status} — ${r0 ? `fetched=${r0.fetched} inserted=${r0.inserted} pending=${r0.pending} rejected=${r0.rejected} skipped_dup=${r0.skipped_duplicate} error=${esc(r0.error)}` : esc(c.text || JSON.stringify(c.json)?.slice(0, 400))}\n`;
});
if (out.gate && !out.gate.ok) md += `\n## رد gate_pending الخام\n\n\`\`\`\n${String(out.gate.text || '').slice(0, 3000)}\n\`\`\`\n`;
writeFileSync('release/v6.40.0/ALAQQARYA_REPORT.md', md);
console.log('done', { inserted: out.inserted_total, checked: out.gate?.json?.gate?.checked, published: out.gate?.json?.gate?.published, errors: out.errors.length });
