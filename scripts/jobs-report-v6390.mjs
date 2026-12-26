// v6.39.0 read-only verification report for the 10 published jobs.
// Holds one HR Yemen row whose city was parsed from navigation noise (Saudi job).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing key'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
async function rest(path) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`); return t ? JSON.parse(t) : [];
}
async function patch(path, body) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) });
  const t = await r.text(); return { status: r.status, ok: r.ok, text: t.slice(0, 200) };
}
const at = new Date().toISOString();
const out = { at, held: null, listings: [], logs: [], sources: [], errors: [] };
try {
  // Hold the row with the noisy city (Saudi-based job parsed wrongly).
  out.held = await patch(`listings?category=eq.jobs&status=eq.active&city=like.*Jobs%20in*`, {
    status: 'pending_review', expires_at: null,
    admin_note: 'محجوز v6.39.0 — خطأ محلل المدينة (الوظيفة في السعودية وليست في اليمن)؛ لا حذف، بانتظار قرار المالك',
    updated_at: at,
  });
  await rest('listings?select=id&category=eq.jobs&status=eq.active&city=ilike.*Bakil*'); // sanity
  out.listings = await rest('listings?select=id,title,status,city,source_name,source_url,telegram_message_id,telegram_published_at,admin_note,fields,created_at&category=eq.jobs&created_at=gte.' + encodeURIComponent(new Date(Date.now() - 6 * 3600 * 1000).toISOString()) + '&order=created_at.desc&limit=60');
  const ids = [...new Set(out.listings.map((r) => r.source_url).filter(Boolean))];
  out.sources = await rest('ingest_sources?select=id,name,url,is_active,last_status,last_run_at,feed_items&name=in.(HR%20Yemen,%D8%A8%D8%A7%D8%A8%20%D8%A7%D9%84%D9%8A%D9%85%D9%86)');
  const sid = out.sources.map((s) => s.id).join(',');
  if (sid) out.logs = await rest(`ingest_logs?select=run_at,source_id,fetched,inserted,pending,published,skipped_duplicate,telegram_posted,error&source_id=in.(${sid})&order=run_at.desc&limit=10`);
} catch (e) { out.errors.push(String(e?.message || e)); }

mkdirSync('release/v6.39.0', { recursive: true });
writeFileSync('release/v6.39.0/jobs_verify.json', JSON.stringify(out, null, 2));
const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 180);
let md = `# تقرير تشغيل التوظيف v6.39.0 — ${at}\n\n`;
const prevPath = 'release/v6.39.0/jobs_live_report.json';
let live = null;
try { live = JSON.parse(readFileSync(prevPath, 'utf8')); } catch {}
if (live) {
  md += `## اختبار مفتاح الإيقاف الموحد auto_publish_paused\n\n`;
  md += `- أثناء الإيقاف: worker paused=${live.pauseTest?.pausedWorker?.json?.paused} HTTP ${live.pauseTest?.pausedWorker?.status}؛ auto-ingest paused=${live.pauseTest?.pausedSync?.json?.paused} HTTP ${live.pauseTest?.pausedSync?.status}\n`;
  md += `- بعد إعادة التشغيل (false): worker paused=${live.pauseTest?.resumedWorker?.json?.paused} HTTP ${live.pauseTest?.resumedWorker?.status}\n`;
  md += `- الإعلانات النشطة قبل/بعد: ${live.pauseTest?.activeBefore} / ${live.pauseTest?.activeAfterResume}\n`;
  md += `- النتيجة: ${live.pauseTest?.ok ? 'PASS' : 'FAIL'}\n\n`;
  md += `## جدول المصادر (أول تشغيل: 10 من كل مصدر)\n\n`;
  md += `| المصدر | fetched | inserted | pending | published (نشط الآن) | telegram_posted | أسباب حجز الباقي |\n|---|---|---|---|---|---|---|\n`;
  for (const s of live.jobsSync?.json?.jobs_sync || []) {
    const rows = out.listings.filter((r) => r.source_name === s.source);
    const pub = rows.filter((r) => r.status === 'active').length;
    const pend = rows.filter((r) => r.status === 'pending_review').length;
    const tg = rows.filter((r) => r.telegram_message_id).length;
    const reasons = Object.entries(s.held_reasons || {}).map(([k, v]) => `${k}: ${v}`).join('؛ ') + (out.held?.ok && s.source === 'HR Yemen' ? '؛ خطأ مدينة (محجوز بعد التشغيل): 1' : '');
    md += `| ${esc(s.source)} | ${s.fetched} | ${s.inserted} | ${pend} | ${pub} | ${tg} | ${esc(reasons)} |\n`;
  }
}
md += `\n## قرارات كل وظيفة (آخر 6 ساعات)\n\n| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |\n|---|---|---|---|---|---|---|---|\n`;
for (const r of out.listings) {
  const f = r.fields || {};
  md += `| ${esc(r.source_name)} | ${esc(r.title)} | ${esc(f.company)} | ${esc(r.city)} | ${esc(f.deadline)} | ${r.status} | ${r.telegram_message_id || '—'} | ${esc(r.admin_note)} |\n`;
}
md += `\n## روابط حية (3 وظائف على الأقل)\n\n`;
for (const r of out.listings.filter((x) => x.status === 'active').slice(0, 5)) {
  md += `- ${esc(r.title)} — https://vi-p-yemen.vercel.app/job/${r.id}${r.telegram_message_id ? ` — تليجرام: https://t.me/Vipyemen/${r.telegram_message_id}` : ''} — المصدر: ${esc(r.source_url)}\n`;
}
md += `\n## سجل الإرسال لتليجرام\n\n| message_id | العنوان | وقت الإرسال |\n|---|---|---|\n`;
for (const r of out.listings.filter((x) => x.telegram_message_id)) md += `| ${r.telegram_message_id} | ${esc(r.title)} | ${esc(r.telegram_published_at)} |\n`;
md += `\n## المصادر وسجلات الجلب\n\n`;
for (const s of out.sources) md += `- ${esc(s.name)} (${esc(s.url)}) active=${s.is_active} status=${esc(s.last_status)} last_run=${esc(s.last_run_at)} feed_items=${s.feed_items}\n`;
for (const l of out.logs) md += `- log ${esc(l.run_at)} source=${l.source_id} fetched=${l.fetched} inserted=${l.inserted} pending=${l.pending} published=${l.published} skipped_dup=${l.skipped_duplicate} tg=${l.telegram_posted} error=${esc(l.error)}\n`;
md += `\n## ReliefWeb والأمم المتحدة\n\n- ReliefWeb API تعيد 403 لأن appname غير معتمد؛ بانتظار اعتماد المالك appname. الأمم المتحدة محظورة تشغيلياً حتى وصوله.\n`;
writeFileSync('release/v6.39.0/JOBS_LIVE_REPORT.md', md);
console.log('report', out.listings.length, 'held', out.held?.ok, out.errors);
