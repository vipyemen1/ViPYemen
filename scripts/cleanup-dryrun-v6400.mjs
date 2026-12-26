// v6.40.0 — Cleanup FULL DRY-RUN (READ-ONLY). Measures everything, changes nothing.
// No archive, no delete, no schedule. REST reads + read-only SELECT via Management API.
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const MGMT_TOKEN = String(process.env.SUPABASE_ACCESS_TOKEN || '').trim();
const REF = String(process.env.SUPABASE_PROJECT_REF || 'yubjinfqrrikxpcuwdum').trim();
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const NOW = new Date();
const DAY = 86400000;
const ymd = (d) => d.toISOString().slice(0, 10);
const out = {
  mode: 'DRY_RUN_READ_ONLY', at: NOW.toISOString(),
  counts: {}, counts_by_category: {}, archive_candidates: { total: 0, items: [] },
  pending_stale_30d: { total: 0, items: [] },
  retention: {}, db: { measured: false, error: null, size: null, top_tables: [] },
  storage: { measured: false, error: null, buckets: [], orphans: null, orphans_error: null },
  errors: [], not_measured: [],
};

async function rest(path) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, { headers: H });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
async function count(path) {
  try {
    const res = await fetch(`${BASE}/rest/v1/${path}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
    if (!res.ok) return { value: null, error: `${res.status}: ${(await res.text()).slice(0, 200)}` };
    const cr = res.headers.get('content-range') || '';
    const n = Number(cr.split('/')[1] || NaN);
    return { value: Number.isFinite(n) ? n : 0, error: null };
  } catch (e) { return { value: null, error: String(e?.message || e).slice(0, 200) }; }
}
async function mgmtSelect(sql) {
  if (!/^\s*(select|with)\b/i.test(sql)) throw new Error('refused: only read-only SELECT allowed');
  if (!MGMT_TOKEN) throw new Error('SUPABASE_ACCESS_TOKEN missing');
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`management ${res.status}: ${text.slice(0, 400)}`);
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

async function main() {
  // ---------- 1) Counts ----------
  for (const s of ['active', 'pending_review', 'rejected', 'archived', 'blocked', 'expired', 'sold', 'hired', 'vacant']) {
    const r = await count(`listings?select=id&status=eq.${s}`);
    if (r.error) out.errors.push(`count listings ${s}: ${r.error}`);
    out.counts[s] = r.value;
  }
  for (const c of ['jobs', 'real_estate', 'e_marketing', 'software', 'offers']) {
    const r = await count(`listings?select=id&category=eq.${c}`);
    out.counts_by_category[c] = r.value;
  }
  for (const t of ['ingest_sources', 'ingest_logs', 'publishing_logs', 'notifications', 'ads', 'offers', 'requests']) {
    const r = await count(`${t}?select=id`);
    out.counts[t] = r.error ? null : r.value;
    if (r.error) out.errors.push(`count ${t}: ${r.error}`);
  }

  // ---------- 2) Archive candidates (read-only suggestions) ----------
  const active = await rest('listings?select=id,title,status,category,source_url,created_at,updated_at,expires_at,fields&status=eq.active&order=updated_at.asc&limit=1000');
  const staleCutoff = Date.now() - 60 * DAY;
  const today = ymd(NOW);
  for (const r of active || []) {
    const reasons = [];
    const dl = String(r?.fields?.deadline || r?.fields?.lastApplyDate || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dl) && dl < today) reasons.push(`انتهى آخر موعد ${dl}`);
    if (r.expires_at && Date.parse(r.expires_at) < NOW.getTime()) reasons.push(`انتهت صلاحية النشر ${String(r.expires_at).slice(0, 10)}`);
    const upd = Date.parse(r.updated_at || r.created_at || '');
    if (Number.isFinite(upd) && upd < staleCutoff) reasons.push(`بلا تحديث 60 يوماً (آخر ${String(r.updated_at || r.created_at).slice(0, 10)})`);
    if (reasons.length) out.archive_candidates.items.push({ id: r.id, title: r.title, category: r.category, reasons, source_url: r.source_url });
  }
  out.archive_candidates.total = out.archive_candidates.items.length;

  const pend = await rest('listings?select=id,title,category,source_name,source_url,created_at,updated_at,admin_note&status=eq.pending_review&order=created_at.asc&limit=1000');
  const pendCutoff = Date.now() - 30 * DAY;
  for (const r of pend || []) {
    const c = Date.parse(r.created_at || r.updated_at || '');
    if (Number.isFinite(c) && c < pendCutoff) out.pending_stale_30d.items.push({ id: r.id, title: r.title, category: r.category, created_at: r.created_at, source_name: r.source_name, admin_note: r.admin_note });
  }
  out.pending_stale_30d.total = out.pending_stale_30d.items.length;

  // ---------- 3) Retention candidates (counts only; nothing removed) ----------
  const iso = (days) => encodeURIComponent(new Date(Date.now() - days * DAY).toISOString());
  // event_warehouse.created_at is epoch milliseconds (double precision).
  const epochMsCutoff = Date.now() - 180 * DAY;
  // public_cache policy prunes old generations (keep max generation per kind).
  let cacheExpired = { value: null, error: null };
  try {
    const rows = await rest('public_cache?select=cache_key,kind,generation&limit=5000');
    const maxGen = new Map();
    for (const r of rows || []) maxGen.set(r.kind, Math.max(maxGen.get(r.kind) ?? -Infinity, Number(r.generation)));
    cacheExpired = { value: (rows || []).filter((r) => Number(r.generation) < (maxGen.get(r.kind) ?? 0)).length, error: null };
  } catch (e) { cacheExpired = { value: null, error: String(e?.message || e).slice(0, 200) }; }
  out.retention = {
    ingest_logs_older_30d: await count(`ingest_logs?select=id&run_at=lt.${iso(30)}`),
    ingest_logs_older_90d: await count(`ingest_logs?select=id&run_at=lt.${iso(90)}`),
    publishing_logs_older_90d: await count(`publishing_logs?select=id&created_at=lt.${iso(90)}`),
    archived_listings_older_7d: await count(`listings?select=id&status=eq.archived&updated_at=lt.${iso(7)}`),
    event_warehouse_older_180d: await count(`event_warehouse?select=id&created_at=lt.${epochMsCutoff}`),
    public_cache_expired: cacheExpired,
  };
  for (const [k, v] of Object.entries(out.retention)) {
    if (v?.error) out.errors.push(`retention ${k}: ${v.error}`);
  }
  let cfg = [];
  try { cfg = await rest('app_config?select=key,value&key=in.(automation_control,telegram_channel_state)'); } catch (e) { out.errors.push(`app_config: ${String(e?.message || e).slice(0, 200)}`); }
  out.app_config = cfg;

  // ---------- 4) DB size + table sizes (read-only SELECT) ----------
  if (!MGMT_TOKEN) {
    out.db.error = 'SUPABASE_ACCESS_TOKEN missing';
    out.storage.error = 'SUPABASE_ACCESS_TOKEN missing';
    out.storage.orphans_error = 'SUPABASE_ACCESS_TOKEN missing';
  } else {
    try {
      const q = await mgmtSelect("select pg_database_size(current_database())::bigint as db_bytes, pg_size_pretty(pg_database_size(current_database())) as db_pretty");
      out.db.size = Array.isArray(q) ? q[0] : q;
      out.db.measured = true;
    } catch (e) { out.db.error = String(e?.message || e); }
    try {
      out.db.top_tables = await mgmtSelect("select relname, pg_total_relation_size(relid)::bigint as bytes, pg_size_pretty(pg_total_relation_size(relid)) as pretty from pg_catalog.pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 15");
    } catch (e) { out.errors.push(`db top tables: ${String(e?.message || e).slice(0, 300)}`); }

    // ---------- 5) Storage usage + orphan images ----------
    try {
      out.storage.buckets = await mgmtSelect("select bucket_id, count(*)::int as objects, coalesce(sum((metadata->>'size')::bigint),0) as bytes, pg_size_pretty(coalesce(sum((metadata->>'size')::bigint),0)) as pretty, count(*) filter (where created_at < now() - interval '90 days')::int as older_90d from storage.objects group by bucket_id order by bytes desc");
      out.storage.measured = true;
    } catch (e) { out.storage.error = String(e?.message || e); }
    try {
      const orphanSql = `with refs as (
        select coalesce(image_url,'') || ' ' || coalesce(fields::text,'') as txt from public.listings
      )
      select count(*)::int as orphans, coalesce(sum((o.metadata->>'size')::bigint),0) as orphan_bytes, pg_size_pretty(coalesce(sum((o.metadata->>'size')::bigint),0)) as orphan_pretty
      from storage.objects o
      where o.bucket_id = 'listing-images'
        and not exists (select 1 from refs r where r.txt like '%' || o.name || '%')`;
      const q = await mgmtSelect(orphanSql);
      out.storage.orphans = Array.isArray(q) ? q[0] : q;
    } catch (e) { out.storage.orphans_error = String(e?.message || e); }
  }

  out.not_measured = [];
  if (!out.db.measured) out.not_measured.push('حجم قاعدة البيانات: ' + (out.db.error || 'غير متاح'));
  if (!out.storage.measured) out.not_measured.push('حجم التخزين: ' + (out.storage.error || 'غير متاح'));
  if (!out.storage.orphans) out.not_measured.push('الصور اليتيمة: ' + (out.storage.orphans_error || 'غير متاح'));
}

try { await main(); } catch (e) { out.errors.push(String(e?.stack || e).slice(0, 1500)); }

// ---- Report ----
mkdirSync('release/v6.40.0', { recursive: true });
writeFileSync('release/v6.40.0/CLEANUP_DRY_RUN.json', JSON.stringify(out, null, 2));
const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 180);
let md = `# تقرير تنظيف تجريبي كامل — v6.40.0 (قراءة فقط)\n\n- التاريخ (UTC): ${out.at}\n- الوضع: DRY_RUN_READ_ONLY — لا أرشفة ولا حذف ولا جدولة ولا أي write. كل العمليات قراءة فقط.\n`;
md += `- الحالات: ${JSON.stringify(out.counts)}\n- حسب القسم: ${JSON.stringify(out.counts_by_category)}\n`;
md += `- مرشحات الأرشفة (منتهية/منتهية الصلاحية/بلا تحديث 60 يوماً): ${out.archive_candidates.total} — لن تُؤرشف.\n`;
md += `- pending_review أقدم من 30 يوماً: ${out.pending_stale_30d.total}\n`;
md += `- مرشحات الاحتفاظ (عدّ فقط، لا حذف): ${JSON.stringify(Object.fromEntries(Object.entries(out.retention).map(([k, v]) => [k, v?.value ?? null])))}\n`;
md += `- حجم قاعدة البيانات: ${out.db.size?.db_pretty || 'غير متاح'}${out.db.size?.db_bytes ? ` (${out.db.size.db_bytes} بايت)` : ''}\n`;
md += `- التخزين: ${out.storage.buckets?.length ? out.storage.buckets.map((b) => `${b.bucket_id}: ${b.objects} ملف / ${b.pretty} (أقدم من 90 يوماً: ${b.older_90d})`).join('؛ ') : 'غير متاح'}\n`;
md += `- الصور اليتيمة في listing-images: ${out.storage.orphans ? `${out.storage.orphans.orphans} ملف / ${out.storage.orphans.orphan_pretty}` : 'غير متاح'}\n`;
md += `- أخطاء: ${out.errors.length ? out.errors.map(esc).join(' | ') : 'لا شيء'}\n\n`;

md += `## جدول المرشحين للأرشفة (اقتراح فقط — لم يُنفذ)\n\n| # | id | العنوان | القسم | أسباب الاقتراح |\n|---|---|---|---|---|\n`;
if (!out.archive_candidates.items.length) md += `| — | لا مرشحين حالياً | — | — | — |\n`;
out.archive_candidates.items.forEach((x, i) => { md += `| ${i + 1} | ${x.id} | ${esc(x.title)} | ${x.category} | ${esc(x.reasons.join('، '))} |\n`; });

md += `\n## pending_review أقدم من 30 يوماً (اقتراح مراجعة)\n\n| # | id | العنوان | المصدر | أُنشئ | ملاحظة |\n|---|---|---|---|---|---|\n`;
if (!out.pending_stale_30d.items.length) md += `| — | لا صفوف | — | — | — | — |\n`;
out.pending_stale_30d.items.forEach((x, i) => { md += `| ${i + 1} | ${x.id} | ${esc(x.title)} | ${esc(x.source_name)} | ${x.created_at} | ${esc(x.admin_note)} |\n`; });

md += `\n## عدّادات الاحتفاظ (سياسة التنظيف الحالية)\n\n| العنصر | العدد | خطأ |\n|---|---|---|\n`;
for (const [k, v] of Object.entries(out.retention)) md += `| ${k} | ${v?.value ?? '—'} | ${esc(v?.error)} |\n`;

md += `\n## أكبر الجداول حجماً\n\n| الجدول | الحجم | بايت |\n|---|---|---|\n`;
for (const t of out.db.top_tables || []) md += `| ${t.relname} | ${t.pretty} | ${t.bytes} |\n`;

md += `\n## استخدام التخزين\n\n| bucket | ملفات | بايت | الحجم | أقدم من 90 يوماً |\n|---|---|---|---|---|\n`;
for (const b of out.storage.buckets || []) md += `| ${esc(b.bucket_id)} | ${b.objects} | ${b.bytes} | ${esc(b.pretty)} | ${b.older_90d} |\n`;

md += `\n## الإعدادات المقروءة\n\n\`\`\`json\n${JSON.stringify(out.app_config || [], null, 2)}\n\`\`\`\n`;
md += `\n## غير مقيس / أخطاء\n`;
if (!out.not_measured.length && !out.errors.length) md += `- لا شيء.\n`;
for (const n of out.not_measured) md += `- ${esc(n)}\n`;
for (const e of out.errors) md += `- ${esc(e)}\n`;
md += `\n- لم يُنفذ أي أرشفة أو حذف أو جدولة جديدة في هذه الدفعة.\n`;
writeFileSync('release/v6.40.0/CLEANUP_DRY_RUN.md', md);
console.log('done', { counts: out.counts, archive: out.archive_candidates.total, errors: out.errors.length });
