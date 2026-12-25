// v6.34.0 cleanup DRY-RUN (read-only). Changes nothing, deletes nothing.
// Measures what the cleanup policy would archive/purge, plus free-plan usage signals.
import { mkdirSync, writeFileSync } from 'node:fs';

const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const NOW = new Date();
const DAY = 86400000;
const ymd = (d) => d.toISOString().slice(0, 10);

async function rest(path) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers: H });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
async function count(path) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
  if (!res.ok) return null;
  const cr = res.headers.get('content-range') || '';
  return Number(cr.split('/')[1] || NaN) || 0;
}

const statuses = ['active', 'pending_review', 'rejected', 'archived', 'blocked'];
const counts = {};
for (const s of statuses) counts[s] = await count(`listings?select=id&status=eq.${s}`);

const active = await rest('listings?select=id,title,status,category,source_url,created_at,updated_at,fields&status=eq.active&order=updated_at.asc&limit=1000');
const staleCutoff = Date.now() - 60 * DAY;
const today = ymd(NOW);
const expiry = [];
for (const r of active || []) {
  const dl = String(r?.fields?.deadline || r?.fields?.lastApplyDate || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dl) && dl < today) { expiry.push({ id: r.id, title: r.title, reason: `انتهى آخر موعد ${dl}`, source: r.source_url }); continue; }
  const upd = Date.parse(r.updated_at || r.created_at || '');
  if (Number.isFinite(upd) && upd < staleCutoff) expiry.push({ id: r.id, title: r.title, reason: `بلا تحديث 60 يوماً (آخر ${String(r.updated_at || r.created_at).slice(0, 10)})`, source: r.source_url });
}

const logs90 = { cutoff: new Date(Date.now() - 90 * DAY).toISOString() };
logs90.ingest_logs = await count(`ingest_logs?select=id&created_at=lt.${encodeURIComponent(logs90.cutoff)}`);
let publishLogs = null;
try { publishLogs = await count(`publishing_logs?select=id&created_at=lt.${encodeURIComponent(logs90.cutoff)}`); } catch { publishLogs = null; }
logs90.publishing_logs = publishLogs;

await rest('app_config?select=key,value&key=in.(auto_publish_paused,ingest_quarantine_mode,automation_control)').then((cfg) => { logs90.app_config = cfg; });

const out = {
  mode: 'DRY_RUN_READ_ONLY', at: NOW.toISOString(),
  counts,
  archive_candidates: { total: expiry.length, items: expiry },
  retention_over_90d: logs90,
  not_measured: ['حجم قاعدة البيانات (يحتاج SQL/RPC)', 'حجم التخزين والصور اليتيمة (يحتاج Storage API وجرد الصور)'],
};
mkdirSync('release/v6.34.0', { recursive: true });
writeFileSync('release/v6.34.0/CLEANUP_DRY_RUN.json', JSON.stringify(out, null, 2));
const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 120);
let md = '# v6.34.0 — تقرير تنظيف تجريبي (dry-run، قراءة فقط)\n\n';
md += `- التاريخ: ${out.at}\n- الوضع: لا حذف ولا أرشفة. قراءة فقط.\n`;
md += `- الحالات: ${JSON.stringify(counts)}\n`;
md += `- مرشحات الأرشفة (منتهية/بلا تحديث 60 يوماً): ${expiry.length} (لن تُؤرشف في الوضع التجريبي)\n`;
md += `- ingest_logs أقدم من 90 يوماً: ${logs90.ingest_logs ?? 'غير متاح'} — publishing_logs: ${logs90.publishing_logs ?? 'غير متاح'}\n`;
md += `- app_config: ${JSON.stringify(logs90.app_config)}\n\n`;
md += '| # | id | العنوان | سبب الأرشفة المقترح |\n|---|---|---|---|\n';
expiry.forEach((x, i) => { md += `| ${i + 1} | ${x.id} | ${esc(x.title)} | ${esc(x.reason)} |\n`; });
md += '\n## غير مقيس في هذه النسخة\n';
for (const n of out.not_measured) md += `- ${n}\n`;
md += '\nالخطوة التالية: اعتماد المالك للتشغيل الفعلي الأول، ثم التفعيل التلقائي.\n';
writeFileSync('release/v6.34.0/CLEANUP_DRY_RUN.md', md);
console.log(JSON.stringify({ counts, archive_candidates: expiry.length, ingest_logs: logs90.ingest_logs }));
