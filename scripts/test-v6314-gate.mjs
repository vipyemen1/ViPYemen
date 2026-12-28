// Local tests for v6.31.4: strict ingest rejection gate, no title/description
// fallback, quarantine status, honest ingest counters, cleanup SQL and DB migration.
// Uses PGlite simulation only (not production).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};
const q = async (db, sql) => (await db.exec(sql)).at(-1)?.rows ?? [];

// ── 1) Strict rejection gate (shared edge quality.ts) ───────────────────────
if (!existsSync('/tmp/quality_v6314.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/quality_v6314.mjs'], { stdio: 'inherit' });
}
const Q = await import(pathToFileURL('/tmp/quality_v6314.mjs').href);
const baseReal = {
  title: 'شقة مفروشة للبيع في شارع الستين',
  description: 'شقة ثلاث غرف وصالة مع مصعد قريبة من الخدمات والمواصلات العامة',
  category: 'real_estate', price: 50000, city: 'صنعاء',
  image_url: 'https://cdn.example.com/a.jpg',
  fields: { propertyType: 'شقة', area: '120' },
  source_url: 'https://sakank.com/ar/property/SA-REAL01',
};
ok('complete real-estate item passes strict gate', Q.ingestRejectionReasons(baseReal).length === 0, JSON.stringify(Q.ingestRejectionReasons(baseReal)));
ok('complete real-estate item passes existing quality gate', Q.listingQualityMissing(baseReal).length === 0, JSON.stringify(Q.listingQualityMissing(baseReal)));

let reasons = Q.ingestRejectionReasons({ ...baseReal, title: '' });
ok('empty title rejected', reasons.some((r) => r.includes('العنوان فارغ')), JSON.stringify(reasons));
reasons = Q.ingestRejectionReasons({ ...baseReal, title: 'SA BFA56A', description: 'SA BFA56A', price: null, city: 'اليمن', image_url: null, fields: {} });
ok('code title SA BFA56A rejected', reasons.some((r) => r.includes('كود/معرّف')), JSON.stringify(reasons));
ok('title = description rejected', reasons.some((r) => r.includes('مطابق للعنوان')), JSON.stringify(reasons));
ok('missing image rejected', reasons.some((r) => r.includes('لا توجد صورة صالحة')), JSON.stringify(reasons));
ok('missing price rejected', reasons.some((r) => r.includes('لا يوجد سعر')), JSON.stringify(reasons));
ok('generic country-only city rejected', reasons.some((r) => r.includes('الموقع عام')), JSON.stringify(reasons));
ok('missing source_url rejected', Q.ingestRejectionReasons({ ...baseReal, source_url: '' }).some((r) => r.includes('رابط المصدر مفقود')));
reasons = Q.ingestRejectionReasons({ ...baseReal, title: 'قصير' });
ok('too-short title rejected', reasons.some((r) => r.includes('أقصر من الحد الأدنى')), JSON.stringify(reasons));
reasons = Q.ingestRejectionReasons({ ...baseReal, image_url: null, fields: { ...baseReal.fields, images: [] } });
ok('real-estate without image rejected', reasons.some((r) => r.includes('لا توجد صورة صالحة')), JSON.stringify(reasons));
reasons = Q.ingestRejectionReasons({ ...baseReal, description: 'شقة جميلة للبيع في شارع الستين، السعر عند التواصل مع المالك مباشرة', price: null });
ok('explicit "عند التواصل" accepted as price alternative', Q.ingestRejectionReasons({ ...baseReal, description: 'شقة جميلة للبيع في شارع الستين، السعر عند التواصل مع المالك مباشرة', price: null }).length === 0, JSON.stringify(reasons));

// ── 2) Static checks on auto-ingest ─────────────────────────────────────────
const ingest = readFileSync('supabase/functions/auto-ingest/index.ts', 'utf8');
ok('v6.36.3: auto-ingest direct publish enabled behind quality gate', /const DIRECT_PUBLISH_ENABLED = true;/.test(ingest));
ok('no titleFromUrl fallback call remains', !/titleFromUrl\s*\(/.test(ingest));
ok('no summarize(description,title) fallback remains', !/summarize\s*\(/.test(ingest));
ok('auto-ingest uses strict ingestRejectionReasons gate', /ingestRejectionReasons\(draftRow\)/.test(ingest));
ok('rejected item is stored with clear admin_note and rejected status', /status = blockedWord \? "blocked" : rejectReasons\.length > 0 \? "rejected"/.test(ingest));
ok('new item cannot be active while DIRECT_PUBLISH_ENABLED is false', /const canDirectPublish = DIRECT_PUBLISH_ENABLED &&/.test(ingest));
ok('missing source link is recorded as rejected', /رابط المصدر مفقود/.test(ingest));
ok('counters split published/pending/rejected/duplicate', /published: stats\.published/.test(ingest) && /rejected: stats\.rejected/.test(ingest) && /pending: stats\.pending/.test(ingest) && /skipped_duplicate: stats\.skipped_duplicate/.test(ingest));
ok('ingest logs tolerate new columns before migration', /insertIngestLog/.test(ingest) && /pending\|rejected\|published/.test(ingest));

// ── 3) Cleanup SQL + preview on live-like rows ──────────────────────────────
{
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create table public.app_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
    create table public.ingest_sources (id uuid primary key default gen_random_uuid(), name text, url text, category text, type text, is_active boolean default true, last_run_at timestamptz, last_status text, created_at timestamptz default now(), inactive_reason text);
    create table public.listings (
      id uuid primary key default gen_random_uuid(), title text, description text, category text,
      status text not null default 'active', price numeric, currency text default 'YER', city text,
      image_url text, source_url text, source_name text, origin text not null default 'auto_ingest',
      dedupe_key text, admin_note text, fields jsonb not null default '{}'::jsonb,
      updated_at timestamptz not null default now(), archived_at timestamptz,
      expires_at timestamptz, published_at timestamptz default now(), created_at timestamptz default now(),
      telegram_message_id bigint, telegram_published_at timestamptz
    );
    create table public.system_jobs (
      id uuid primary key default gen_random_uuid(), job_type text not null,
      payload jsonb not null default '{}'::jsonb, dedupe_key text,
      status text not null default 'pending', created_at timestamptz default now(), updated_at timestamptz default now()
    );
    create unique index system_jobs_dedupe_uidx on public.system_jobs(dedupe_key) where dedupe_key is not null;
    insert into public.app_config(key, value) values ('automation_control', '{"auto_publish_paused":false}'::jsonb);
    insert into public.ingest_sources(name, url, is_active) values ('سكنك', 'https://sakank.com/sitemap-properties.xml', true), ('حراج اليمن', 'https://hrajye.com', true);
  `);
  const insert = async (row) => {
    const cols = Object.keys(row).map((k) => `"${k}"`).join(',');
    const ph = Object.keys(row).map((_, i) => `$${i + 1}`).join(',');
    await db.query(`insert into public.listings (${cols}) values (${ph})`, Object.values(row));
  };
  await insert({ id: '00000000-0000-0000-0000-000000000001', title: 'SA BFA56A', description: 'SA BFA56A', category: 'real_estate', status: 'active', price: null, city: 'اليمن', image_url: null, source_url: 'https://sakank.com/en/property/SA-BFA56A', source_name: 'سكنك', fields: '{}', telegram_message_id: 777 });
  await insert({ id: '00000000-0000-0000-0000-000000000002', title: 'SA A0CD70', description: 'SA A0CD70', category: 'real_estate', status: 'active', price: null, city: 'اليمن', image_url: null, source_url: 'https://sakank.com/ar/property/SA-A0CD70', source_name: 'سكنك', fields: '{}' });
  await insert({ id: '00000000-0000-0000-0000-000000000003', title: 'خدمة VIP في صنعاء', description: 'خدمة VIP في صنعاء', category: 'e_marketing', status: 'active', price: null, city: 'صنعاء', image_url: null, source_url: 'https://hrajye.com/141/abc', source_name: 'حراج اليمن', fields: '{}' });
  await insert({ id: '00000000-0000-0000-0000-000000000004', title: 'كيف تكتب سيرة ذاتية', description: 'خطوات كتابة سيرة ذاتية جيدة', category: 'jobs', status: 'active', price: null, city: 'اليمن', image_url: null, source_url: 'https://yemenhrportal.com/2018/02/23/cv', source_name: 'البوابة', fields: '{}' });
  await insert({ id: '00000000-0000-0000-0000-000000000005', title: 'شقة مفروشة للبيع في شارع الستين', description: 'شقة ثلاث غرف وصالة مع مصعد قرب الخدمات', category: 'real_estate', status: 'active', price: 50000, city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg', source_url: 'https://sakank.com/ar/property/SA-GOOD01', source_name: 'سكنك', fields: JSON.stringify({ propertyType: 'شقة', area: '120' }) });

  const previewSql = readFileSync('scripts/preview-empty-listings-v6314.sql', 'utf8');
  const preview = await q(db, previewSql);
  const summary = preview.find((r) => r.item && String(r.item).includes('المطابقة للأنماط'));
  const badPreview = preview.filter((r) => r.section === 'قائمة');
  ok('preview finds the 4 bad listings', badPreview.length === 4, `found ${badPreview.length}`);
  ok('preview report says 4 bad listings', summary && String(summary.detail) === '4', JSON.stringify(summary));
  ok('preview does not change data', (await q(db, `select count(*)::int as n from public.listings where status='active'`))[0].n === 5);
  ok('preview lists telegram message for deletion', badPreview.some((r) => String(r.listing_id) === '00000000-0000-0000-0000-000000000001' && Number(r.telegram_message_id) === 777));

  const cleanupSql = readFileSync('scripts/urgent-cleanup-empty-v6314.sql', 'utf8');
  await db.exec(cleanupSql);
  const after = await q(db, `select id, status, admin_note, fields from public.listings order by id`);
  const byId = Object.fromEntries(after.map((r) => [r.id, r]));
  ok('cleanup hides SA BFA56A as rejected with reason', byId['00000000-0000-0000-0000-000000000001'].status === 'rejected' && /SA BFA56A|عنوان كود|الوصف مطابق/.test(byId['00000000-0000-0000-0000-000000000001'].admin_note), JSON.stringify(byId['00000000-0000-0000-0000-000000000001']));
  ok('cleanup hides SA A0CD70 as rejected', byId['00000000-0000-0000-0000-000000000002'].status === 'rejected');
  ok('cleanup hides title=description row as rejected', byId['00000000-0000-0000-0000-000000000003'].status === 'rejected');
  ok('cleanup hides blog article as rejected', byId['00000000-0000-0000-0000-000000000004'].status === 'rejected' && /مقال/.test(byId['00000000-0000-0000-0000-000000000004'].admin_note));
  ok('cleanup keeps complete real-estate row active', byId['00000000-0000-0000-0000-000000000005'].status === 'active');
  ok('cleanup sets auto_publish_paused=true', (await q(db, `select value from public.app_config where key='automation_control'`))[0].value.auto_publish_paused === true);
  ok('cleanup pauses active sources', (await q(db, `select count(*)::int as n from public.ingest_sources where is_active=true`))[0].n === 0);
  ok('cleanup queues telegram_delete for published bad row', (await q(db, `select count(*)::int as n from public.system_jobs where job_type='telegram_delete'`))[0].n === 1);
  const second = await db.exec(cleanupSql);
  const secondReport = second.at(-1)?.rows ?? [];
  const hiddenSecond = secondReport.find((r) => r['البند / العنوان'] === 'عدد الصفوف المخفية في هذا التشغيل');
  ok('cleanup is idempotent (second run hides 0)', hiddenSecond && String(hiddenSecond['التفاصيل / السبب']) === '0', JSON.stringify(hiddenSecond));
}

// ── 4) Migration v6.31.4: force pause, counters, trigger, rejected bypass ───
{
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create table public.app_config (id bigint primary key, key text, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
    create table public.ingest_sources (id uuid primary key default gen_random_uuid(), name text, url text, category text, type text, is_active boolean default true);
    create table public.ingest_logs (id uuid primary key default gen_random_uuid(), source_id uuid, run_at timestamptz default now(), fetched int not null default 0, inserted int not null default 0, skipped_duplicate int not null default 0, blocked int not null default 0, error text);
    create table public.listings (
      id uuid primary key default gen_random_uuid(), title text, description text, category text,
      status text not null default 'pending_review', price numeric, currency text default 'YER', city text,
      image_url text, fields jsonb not null default '{}'::jsonb, source_url text, source_name text,
      origin text not null default 'auto_ingest', contact_phone text, contact_whatsapp text,
      telegram_message_id bigint, telegram_published_at timestamptz, published_at timestamptz,
      expires_at timestamptz, updated_at timestamptz not null default now(), created_at timestamptz default now()
    );
    insert into public.app_config(id, key, value) values (1, 'automation_control', '{"auto_publish_paused":false}'::jsonb);
  `);
  const migration = readFileSync('supabase/migrations/20261224000000_v6314_ingest_quarantine.sql', 'utf8').replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');
  await db.exec(migration);
  await db.exec(migration);
  ok('v6.31.4 migration applies twice', true);
  ok('migration forces auto_publish_paused=true even when false', (await q(db, `select value from public.app_config where key='automation_control'`))[0].value.auto_publish_paused === true);
  ok('migration adds ingest_logs counters', (await q(db, `select column_name from information_schema.columns where table_name='ingest_logs' and column_name in ('pending','rejected','published')`)).length === 3);
  ok('migration adds rejected_paths column', (await q(db, `select column_name from information_schema.columns where table_name='ingest_sources' and column_name='rejected_paths'`)).length === 1);

  const tryInsert = async (status, extra = {}) => {
    const row = {
      title: 'شقة مفروشة للبيع في شارع الستين', description: 'شقة ثلاث غرف وصالة مع مصعد قرب الخدمات',
      category: 'real_estate', price: 50000, city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg',
      fields: JSON.stringify({ propertyType: 'شقة', area: '120' }), status, ...extra,
    };
    const cols = Object.keys(row); const ph = cols.map((_, i) => '$' + (i + 1));
    try { await db.query(`insert into public.listings (${cols.join(',')}) values (${ph.join(',')})`, cols.map((k) => row[k])); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  };
  let r = await tryInsert('active');
  ok('complete real item can be active', r.ok, r.error || '');
  r = await tryInsert('active', { title: 'SA BFA56A', description: 'SA BFA56A', price: null, city: 'اليمن', image_url: null, fields: '{}' });
  ok('code/empty item blocked from active by DB trigger', !r.ok && /QUALITY_GATE/.test(r.error || ''), r.error);
  r = await tryInsert('active', { title: 'شقة للبيع في صنعاء', description: 'شقة جميلة قرب الخدمات', image_url: null });
  ok('real-estate without image blocked from active', !r.ok && /صورة واحدة/.test(r.error || ''), r.error);
  r = await tryInsert('rejected', { title: 'SA BFA56A', description: 'SA BFA56A', category: 'real_estate', price: null, city: 'اليمن', image_url: null, fields: '{}', admin_note: 'بوابة الجودة — مرفوض: عنوان كود' });
  ok('rejected item is accepted into rejected list', r.ok, r.error || '');
  r = await tryInsert('pending_review', { title: 'SA BFA56A', description: 'SA BFA56A', category: 'real_estate', price: null, city: 'اليمن', image_url: null, fields: '{}' });
  ok('quarantined pending_review allowed and hidden from public', r.ok, r.error || '');
}

console.log(failed ? 'RESULT: FAIL' : 'RESULT: ALL PASS');
process.exit(failed ? 1 : 0);
