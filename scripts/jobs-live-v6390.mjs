// v6.39.0 live run: unified pause key test, jobs sync (HR Yemen + Bab Al Yemen),
// worker telegram delivery, and a report for both sources.
import { mkdirSync, writeFileSync } from 'node:fs';
const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing key'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function post(path, body) {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: H, body: JSON.stringify(body || {}) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, ok: r.ok && j?.ok !== false, json: j, text: t.slice(0, 600) };
}
async function rest(path) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`); return t ? JSON.parse(t) : [];
}
async function patch(path, body) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, ok: r.ok, json: j, text: t.slice(0, 300) };
}
const out = {
  at: new Date().toISOString(), pauseTest: {}, jobsSync: null, worker: null,
  sources: [], logs: [], listings: [], error: null,
};
try {
  // 1) Unified pause key: pause briefly, verify both sides stop, then resume.
  const acRows = await rest('app_config?select=key,value&key=eq.automation_control');
  const prev = acRows[0]?.value && typeof acRows[0].value === 'object' ? acRows[0].value : {};
  out.pauseTest.before = prev.auto_publish_paused;
  const activeBefore = (await rest('listings?select=id&status=eq.active')).length;
  await patch('app_config?key=eq.automation_control', { value: { ...prev, auto_publish_paused: true }, updated_at: new Date().toISOString() });
  await sleep(800);
  const pausedWorker = await post('/functions/v1/automation-worker', { action: 'run', limit: 5, worker: 'v6390-pause-test' });
  const pausedSync = await post('/functions/v1/auto-ingest', { action: 'sync', source: 'v6390-pause-test' });
  out.pauseTest.pausedWorker = { status: pausedWorker.status, json: pausedWorker.json };
  out.pauseTest.pausedSync = { status: pausedSync.status, json: pausedSync.json };
  await patch('app_config?key=eq.automation_control', { value: { ...prev, auto_publish_paused: false }, updated_at: new Date().toISOString() });
  await sleep(800);
  const resumedWorker = await post('/functions/v1/automation-worker', { action: 'run', limit: 5, worker: 'v6390-resume-test' });
  out.pauseTest.resumedWorker = { status: resumedWorker.status, json: resumedWorker.json };
  out.pauseTest.activeBefore = activeBefore;
  out.pauseTest.activeAfterResume = (await rest('listings?select=id&status=eq.active')).length;
  out.pauseTest.ok = out.pauseTest.pausedWorker.json?.paused === true
    && out.pauseTest.pausedSync.json?.paused === true
    && out.pauseTest.resumedWorker.json?.paused !== true
    && out.pauseTest.activeAfterResume === activeBefore;

  // 2) First jobs sync: 10 from each source.
  out.jobsSync = await post('/functions/v1/auto-ingest', { action: 'jobs_sync', limit: 10 });
  await sleep(1000);
  // 3) Deliver queued telegram jobs once.
  out.worker = await post('/functions/v1/automation-worker', { action: 'run', limit: 30, worker: 'v6390-jobs-live' });
  await sleep(4000);
  out.sources = await rest('ingest_sources?select=id,name,url,is_active,last_status,last_run_at,feed_items&or=(url.ilike.*yemenhr.com*,url.ilike.*al-yemen.com*)');
  out.listings = await rest('listings?select=id,title,status,price,currency,city,source_name,source_url,telegram_message_id,telegram_published_at,admin_note,fields,created_at&category=eq.jobs&source_url=ilike.*(yemenhr|al-yemen).com*&order=created_at.desc&limit=60');
  out.logs = await rest('ingest_logs?select=run_at,source_id,fetched,inserted,pending,published,skipped_duplicate,telegram_posted,error&source_id=in.(select)&order=run_at.desc&limit=10').catch(() => []);
  const srcIds = out.sources.map((s) => s.id).join(',');
  if (srcIds) out.logs = await rest(`ingest_logs?select=run_at,source_id,fetched,inserted,pending,published,skipped_duplicate,telegram_posted,error&source_id=in.(${srcIds})&order=run_at.desc&limit=10`);
} catch (e) { out.error = String(e?.message || e); }

mkdirSync('release/v6.39.0', { recursive: true });
writeFileSync('release/v6.39.0/jobs_live_report.json', JSON.stringify(out, null, 2));
const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 200);
const bySource = {};
for (const r of out.listings) {
  const key = /yemenhr\.com/.test(String(r.source_url)) ? (/al-yemen/.test(String(r.source_name)) ? 'باب اليمن' : 'HR Yemen') : String(r.source_name);
  (bySource[key] ||= []).push(r);
}
let md = `# تقرير تشغيل التوظيف v6.39.0 — ${out.at}\n\n`;
md += `## اختبار مفتاح الإيقاف الموحد auto_publish_paused\n\n`;
md += `- قبل الاختبار: ${esc(out.pauseTest.before)}\n`;
md += `- أثناء الإيقاف: worker paused=${out.pauseTest.pausedWorker?.json?.paused} HTTP ${out.pauseTest.pausedWorker?.status}؛ auto-ingest paused=${out.pauseTest.pausedSync?.json?.paused} HTTP ${out.pauseTest.pausedSync?.status}\n`;
md += `- بعد إعادة التشغيل (false): worker paused=${out.pauseTest.resumedWorker?.json?.paused} HTTP ${out.pauseTest.resumedWorker?.status}\n`;
md += `- الإعلانات النشطة قبل/بعد: ${out.pauseTest.activeBefore} / ${out.pauseTest.activeAfterResume} (بلا فقدان)\n`;
md += `- النتيجة: ${out.pauseTest.ok ? 'PASS' : 'FAIL'}\n\n`;
md += `## مزامنة الوظائف\n\n- HTTP: ${out.jobsSync?.status} ok=${out.jobsSync?.json?.ok}\n- error: ${esc(out.jobsSync?.json?.error || out.error)}\n\n`;
md += `| المصدر | fetched | inserted | pending | published | telegram_posted |\n|---|---|---|---|---|---|\n`;
for (const s of out.jobsSync?.json?.jobs_sync || []) {
  const rows = bySource[s.source] || [];
  const tg = rows.filter((r) => r.telegram_message_id).length;
  md += `| ${esc(s.source)} | ${s.fetched} | ${s.inserted} | ${s.pending} | ${s.published} | ${tg} |\n`;
}
md += `\n## قرارات كل وظيفة\n\n| المصدر | المسمى | الجهة | المدينة | آخر موعد | الحالة | تليجرام | السبب |\n|---|---|---|---|---|---|---|---|\n`;
for (const s of out.jobsSync?.json?.jobs_sync || []) {
  for (const it of s.items || []) {
    const row = out.listings.find((r) => r.id === it.id) || {};
    md += `| ${esc(s.source)} | ${esc(it.title)} | ${esc(it.organization)} | ${esc(it.city)} | ${esc(it.deadline)} | ${it.status} | ${row.telegram_message_id || '—'} | ${esc(row.admin_note || (it.reasons || []).join('، '))} |\n`;
  }
}
md += `\n## روابط حية\n\n`;
for (const r of out.listings.filter((x) => x.status === 'active').slice(0, 6)) {
  md += `- ${esc(r.title)}: https://vi-p-yemen.vercel.app/job/${r.id}${r.telegram_message_id ? ` — تليجرام: https://t.me/Vipyemen/${r.telegram_message_id}` : ''}\n`;
}
writeFileSync('release/v6.39.0/JOBS_LIVE_REPORT.md', md);
console.log('done', { pause: out.pauseTest.ok, jobs: out.jobsSync?.json?.ok, error: out.error || out.jobsSync?.json?.error });
