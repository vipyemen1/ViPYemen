// Local PGlite test for scripts/urgent-cleanup-v6310.sql + preview (simulation, not production).
// Verifies: non-listing URL paths -> rejected; real incomplete listings -> pending_review;
// category rules mirror the quality gate (jobs need no image/price); healthy kept;
// pauses sources + sets automation_control, queues telegram_delete, returns report,
// and is idempotent (second run changes 0, no errors, no duplicate jobs).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};
const q = async (sql) => (await db.exec(sql)).at(-1)?.rows ?? [];

await db.exec(`
create schema if not exists auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create table public.profiles (id uuid primary key references auth.users(id), email text, role text default 'user', status text default 'active');
create or replace function public.is_admin() returns boolean language sql stable as $$ select false $$;
create table public.app_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_by uuid, updated_at timestamptz not null default now());
create table public.ads (id uuid primary key default gen_random_uuid(), title text, message text, is_active boolean default true, created_at timestamptz default now(), expires_at timestamptz);
create table public.offers (id uuid primary key default gen_random_uuid(), title text, description text, status text default 'active', image_url text, original_price numeric, offer_price numeric, discount_percent numeric, is_featured boolean default false, video_url text, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, title text, body text, type text, link text, payload jsonb default '{}'::jsonb, read boolean default false, created_at timestamptz default now());
create table public.orders (id uuid primary key default gen_random_uuid(), status text, created_at timestamptz default now());
create table public.contracts (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
create table public.messages (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
create table public.reports (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
create table public.operations (id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
create table public.ingest_sources (id uuid primary key default gen_random_uuid(), name text, url text unique, category text, type text, is_active boolean default true, last_run_at timestamptz, last_status text, created_at timestamptz default now());
create table public.ingest_logs (id uuid primary key default gen_random_uuid(), source_id uuid, run_at timestamptz default now(), status text, items_found int, items_new int, error text);
create table public.ingest_blocklist (id uuid primary key default gen_random_uuid(), keyword text unique, reason text);
create table public.followups (id uuid primary key default gen_random_uuid(), full_name text, phone text, created_at timestamptz default now());
create table public.job_applications (id uuid primary key default gen_random_uuid(), job_id uuid, applicant_name text, phone text, email text, cv_url text, status text default 'new', created_at timestamptz default now(), updated_at timestamptz default now());
create table public.publishing_logs (id uuid primary key default gen_random_uuid(), status text, created_at timestamptz default now());
create table public.finance (id uuid primary key default gen_random_uuid(), amount numeric, created_at timestamptz default now());
create table public.releases (id uuid primary key default gen_random_uuid(), version text, notes text, created_at timestamptz default now());
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant all on schema public to service_role;
`);

// Minimal production-shaped schema (same columns/constraints the cleanup script uses)
await db.exec(`
create table public.listings (
  id uuid primary key default gen_random_uuid(), title text, description text, category text,
  status text not null default 'active', price numeric, currency text default 'YER', city text,
  image_url text, source_url text, source_name text, origin text not null default 'auto_ingest',
  dedupe_key text, admin_note text, fields jsonb not null default '{}'::jsonb,
  contact_name text, contact_phone text, contact_whatsapp text, contact_email text,
  phone_verified boolean not null default false, updated_at timestamptz not null default now(),
  archived_at timestamptz, platform_visible_days integer not null default 30,
  expires_at timestamptz, published_at timestamptz default now(), created_at timestamptz default now(),
  telegram_message_id bigint, telegram_published_at timestamptz,
  constraint listings_status_check check (status in ('active','pending_review','expired','sold','hired','vacant','archived','blocked','rejected'))
);
create table public.system_jobs (
  id uuid primary key default gen_random_uuid(), job_type text not null,
  payload jsonb not null default '{}'::jsonb, dedupe_key text,
  status text not null default 'pending', attempts integer not null default 0,
  max_attempts integer not null default 5, run_at timestamptz not null default now(),
  locked_at timestamptz, locked_by text, last_error text, result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index system_jobs_dedupe_uidx on public.system_jobs(dedupe_key) where dedupe_key is not null;
create or replace function public.enqueue_system_job(
  p_job_type text, p_payload jsonb default '{}'::jsonb, p_dedupe_key text default null, p_run_at timestamptz default now()
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.system_jobs(job_type, payload, dedupe_key, run_at)
  values (p_job_type, coalesce(p_payload,'{}'::jsonb), nullif(btrim(coalesce(p_dedupe_key,'')),''), coalesce(p_run_at, now()))
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  select id into v_id from public.system_jobs where dedupe_key = btrim(p_dedupe_key) limit 1;
  return v_id;
end $$;
grant execute on function public.enqueue_system_job(text,jsonb,text,timestamptz) to anon, authenticated, service_role;
`);

const cleanup = readFileSync('scripts/urgent-cleanup-v6310.sql', 'utf8');

await db.exec(`
insert into public.ingest_sources (id, name, url, category, type, is_active) values
 ('a0000000-0000-0000-0000-000000000001','src-1','https://sakank.com/feed','real_estate','rss',true),
 ('a0000000-0000-0000-0000-000000000002','src-2','https://yemenhr.com/feed','jobs','rss',true),
 ('a0000000-0000-0000-0000-000000000003','src-off','https://example.com/feed','jobs','rss',false);
`);

const ins = async (id, title, status, extra = {}) => {
  const base = {
    id, title, status, category: 'real_estate', origin: 'auto_ingest',
    description: 'وصف عربي تفصيلي للعقار', price: 50000, city: 'صنعاء',
    image_url: 'https://cdn.example.com/a.jpg', source_url: 'https://sakank.com/p/' + id,
    source_name: 'sakank', fields: JSON.stringify({ propertyType: 'شقة', area: '120' }),
    published_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 10 * 86400000).toISOString(),
  };
  const row = { ...base, ...extra };
  const cols = Object.keys(row);
  const vals = cols.map((_, i) => '$' + (i + 1));
  await db.query(`insert into public.listings (${cols.join(',')}) values (${vals.join(',')})`, cols.map((c) => row[c]));
};

// ── العينة القديمة: 7 إعلانات عقارية حقيقية ناقصة ──
await ins('11111111-0000-0000-0000-000000000001', 'yemen real estate', 'active', {
  description: 'yemen real estate yemen real estate', price: null, city: 'اليمن', image_url: null,
  telegram_message_id: 901, source_url: 'https://sakank.com/p/target',
});
await ins('11111111-0000-0000-0000-000000000002', 'Apartment for sale in Sanaa', 'active', {
  description: 'Apartment for sale in Sanaa', image_url: null,
  price: null, city: 'صنعاء', telegram_message_id: 902, source_url: 'https://sakank.com/p/en',
});
await ins('11111111-0000-0000-0000-000000000003', 'شقة سكنية للبيع في حدة', 'active', { image_url: null, source_url: 'https://sakank.com/p/noimg' });
await ins('11111111-0000-0000-0000-000000000004', 'أرض للبيع في مأرب', 'active', { price: null, source_url: 'https://sakank.com/p/noprice' });
await ins('11111111-0000-0000-0000-000000000005', 'فيلا للبيع', 'active', { city: 'اليمن', fields: '{}', source_url: 'https://sakank.com/p/geo' });
await ins('11111111-0000-0000-0000-000000000006', 'شقة للإيجار في عدن', 'active', {
  description: 'شقة للإيجار في عدن — شقة للإيجار في عدن', source_url: 'https://sakank.com/p/dup',
});
await ins('11111111-0000-0000-0000-000000000007', 'منزل تجريبي للاختبار', 'active', { source_url: 'https://sakank.com/p/demo' });
// ── سليم ──
await ins('11111111-0000-0000-0000-000000000008', 'شقة مفروشة للبيع في شارع الستين', 'active', {
  description: 'شقة ثلاث غرف وصالة مع مصعد في شارع الستين', source_url: 'https://sakank.com/p/ok1',
  fields: JSON.stringify({ propertyType: 'شقة', area: '120' }),
});
await ins('11111111-0000-0000-0000-000000000009', 'بيت شعبي للبيع في صنعاء القديمة', 'active', {
  description: 'بيت شعبي قديم، السعر عند التواصل مع المالك', price: null, source_url: 'https://sakank.com/p/ok2',
  fields: JSON.stringify({ area: '200' }),
});
await ins('11111111-0000-0000-0000-000000000010', 'أرض مميزة للبيع في حضرموت', 'sold', {
  source_url: 'https://sakank.com/p/ok3', fields: JSON.stringify({ area: '300' }),
});
await ins('11111111-0000-0000-0000-000000000011', 'عمارة سكنية للبيع في تعز', 'active', {
  image_url: null, fields: JSON.stringify({ images: ['https://cdn.example.com/x.jpg'], area: '400' }),
  source_url: 'https://sakank.com/p/ok4',
});
await ins('11111111-0000-0000-0000-000000000012', 'yemen real estate', 'pending_review', {
  price: null, city: 'اليمن', image_url: null, source_url: 'https://sakank.com/p/pending',
});
// ── صفحات موقع غير إعلانية (مسار الرابط) → rejected ──
await ins('11111111-0000-0000-0000-000000000013', 'شقق للبيع في صنعاء', 'active', {
  source_url: 'https://sakank.com/tags/apartments', telegram_message_id: 904,
});
await ins('11111111-0000-0000-0000-000000000014', 'شركة عقارية', 'active', { source_url: 'https://yemenhr.com/companies/acme' });
await ins('11111111-0000-0000-0000-000000000015', 'من نحن', 'active', { source_url: 'https://sakank.com/about-us' });
await ins('11111111-0000-0000-0000-000000000016', 'بحث العقارات', 'active', { source_url: 'https://sakank.com/find-properties' });
await ins('11111111-0000-0000-0000-000000000017', 'مقال عن الشراء', 'active', { source_url: 'https://sakank.com/blog/how-to-buy' });
await ins('11111111-0000-0000-0000-000000000018', 'وظائف', 'active', { source_url: 'https://yemenhr.com/jobs', category: 'jobs' });
await ins('11111111-0000-0000-0000-000000000019', 'منح دراسية', 'active', { source_url: 'https://yemenhr.com/grants', category: 'jobs' });
await ins('11111111-0000-0000-0000-000000000026', 'وسوم عربية', 'active', { source_url: 'https://sakank.com/ar/tags/عقارات' });
// 27) find-properties بأي عمق → rejected
await ins('11111111-0000-0000-0000-000000000027', 'شقق للبيع في صنعاء', 'active', {
  source_url: 'https://sakank.com/find-properties/apartments?city=sanaa',
});
// 28) hrajye.com/city/* → rejected
await ins('11111111-0000-0000-0000-000000000028', 'عقارات صنعاء', 'active', {
  category: 'e_marketing', source_url: 'https://hrajye.com/city/sanaa',
});
// 29) صفحة قسم hrajye /92/ → rejected
await ins('11111111-0000-0000-0000-000000000029', 'عقارات اليمن', 'active', {
  category: 'e_marketing', source_url: 'https://hrajye.com/92/عقارات-اليمن',
});
// 30) إعلان حقيقي /115/ → يبقى active
await ins('11111111-0000-0000-0000-000000000030', 'جوال جديد للبيع في صنعاء', 'active', {
  category: 'e_marketing', description: 'جوال جديد بالكرتون لم يستخدم نهائياً',
  city: 'صنعاء', price: 300, fields: '{}', source_url: 'https://hrajye.com/115/12345',
});
// 31) إعلان حقيقي /141/ → يبقى active
await ins('11111111-0000-0000-0000-000000000031', 'لابتوب مستعمل للبيع في عدن', 'active', {
  category: 'e_marketing', description: 'لابتوب مستعمل بحالة جيدة مع الشاحن',
  city: 'عدن', price: 400, fields: '{}', source_url: 'https://hrajye.com/141/67890',
});
// 32-33) زوج sakank بنفس الكود SA-777 عربي/إنجليزي:
// العربية ناقصة الصورة → pending_review، الإنجليزية → rejected «مكرر لغة»
await ins('11111111-0000-0000-0000-000000000032', 'شقة للبيع في حدة', 'active', {
  image_url: null, source_url: 'https://sakank.com/ar/property/SA-777',
});
await ins('11111111-0000-0000-0000-000000000033', 'Apartment for sale in Hadda', 'active', {
  description: 'Apartment for sale in Hadda, Sanaa, with elevator',
  source_url: 'https://sakank.com/property/SA-777', telegram_message_id: 906,
});
// ── إعلانات حقيقية حسب القسم ──
// 20) وظيفة مكتملة بلا صورة وبلا سعر → تبقى active
await ins('11111111-0000-0000-0000-000000000020', 'مطلوب مهندس مدني', 'active', {
  category: 'jobs', description: 'خبرة ثلاث سنوات للعمل في مشروع صنعاء لدى شركة مقاولات', city: 'صنعاء',
  price: null, image_url: null, fields: JSON.stringify({ profession: 'مهندس مدني' }),
  source_url: 'https://yemenhr.com/jobs/123-civil-engineer', telegram_message_id: 905,
});
// 21) وظيفة بلا مدينة → pending_review
await ins('11111111-0000-0000-0000-000000000021', 'مطلوب محاسب', 'active', {
  category: 'jobs', description: 'خبرة سنتين للعمل بدوام كامل في شركة محاسبة', city: 'اليمن',
  price: null, image_url: null, fields: JSON.stringify({ profession: 'محاسب' }),
  source_url: 'https://yemenhr.com/jobs/456-accountant', telegram_message_id: 903,
});
// 22) إعلان تسويقي مكتمل → يبقى active
await ins('11111111-0000-0000-0000-000000000022', 'جوال جديد للبيع في عدن', 'active', {
  category: 'e_marketing', description: 'جوال جديد بالكرتون لم يستخدم نهائياً', city: 'عدن', price: 300,
  fields: '{}', source_url: 'https://hrajye.com/ads/99-phone',
});
// 23) إعلان تسويقي بلا صورة → pending_review
await ins('11111111-0000-0000-0000-000000000023', 'جوال مستعمل للبيع في عدن', 'active', {
  category: 'e_marketing', description: 'جوال مستعمل بحالة ممتازة مع الشاحن', city: 'عدن', price: 250,
  image_url: null, fields: '{}', source_url: 'https://hrajye.com/ads/100-phone',
});
// 24) عقار ناقص المساحة فقط → pending_review
await ins('11111111-0000-0000-0000-000000000024', 'شقة للبيع في حدة', 'active', {
  fields: JSON.stringify({ propertyType: 'شقة' }), source_url: 'https://sakank.com/p/noarea',
});

// Dry-run preview must report the same classification and change nothing.
const preview = readFileSync('scripts/urgent-cleanup-preview-v6310.sql', 'utf8');
let pout;
try { pout = await db.exec(preview); } catch (e) { console.error('PREVIEW ERROR:', e.message, e.detail || '', e.where || ''); process.exit(1); }
const prows = pout.at(-1)?.rows ?? [];
const phidden = prows.filter((r) => r['القسم'] === 'مخفي');
const psum = Object.fromEntries(prows.filter((r) => r['القسم'] === 'ملخص').map((r) => [r['البند / العنوان'], r['التفاصيل / السبب']]));
const pbytype = Object.fromEntries(prows.filter((r) => r['القسم'] === 'حسب نوع الرابط').map((r) => [r['البند / العنوان'], Number(r['التفاصيل / السبب'])]));
ok('preview returns 23 flagged rows', phidden.length === 23, String(phidden.length));
ok('preview: 11 real incomplete -> pending_review', psum['سيُحوَّل إلى pending_review (إعلانات حقيقية ناقصة فقط)'] === '11', JSON.stringify(psum));
ok('preview: 12 non-listing/duplicate -> rejected', psum['سيُحوَّل إلى rejected (ليست إعلاناً أو مكرر لغة)'] === '12', JSON.stringify(psum));
ok('preview: 1 language duplicate', psum['منها نسخ إنجليزية مكررة (مكرر لغة)'] === '1', JSON.stringify(psum));
ok('preview: backfill-eligible count = 11', psum['إعلانات حقيقية ناقصة لها source_url صالح للـbackfill'] === '11', JSON.stringify(psum));
ok('preview counts 2 sources to pause', psum['مصادر تلقائية نشطة سيتم إيقافها مؤقتاً'] === '2', JSON.stringify(psum));
ok('preview counts 5 telegram delete jobs', psum['رسائل قناة مجدولة للحذف (إن وُجد جدول system_jobs)'] === '5', JSON.stringify(psum));
ok('preview keeps 7 healthy active', psum['سيبقى سليماً منشوراً (active وغير منتهي)'] === '7', JSON.stringify(psum));
ok('preview breakdown by link type has tag pages', pbytype['غير إعلان — صفحة وسوم'] === 2, JSON.stringify(pbytype));
ok('preview breakdown has language duplicate', pbytype['مكرر لغة (نسخة إنجليزية)'] === 1, JSON.stringify(pbytype));
ok('preview breakdown shows real ads', pbytype['إعلان (رابط إعلان)'] === 11, JSON.stringify(pbytype));
ok('preview nested find-properties -> rejected', phidden.some((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000027' && r['الإجراء الجديد'] === 'rejected'), JSON.stringify(phidden.find((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000027')));
ok('preview hrajye city -> rejected', phidden.some((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000028' && r['الإجراء الجديد'] === 'rejected'));
ok('preview hrajye section 92 -> rejected', phidden.some((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000029' && r['الإجراء الجديد'] === 'rejected'));
ok('preview hrajye real ads 115/141 kept', !phidden.some((r) => ['11111111-0000-0000-0000-000000000030', '11111111-0000-0000-0000-000000000031'].includes(r['معرّف الإعلان'])));
ok('preview Arabic SA-777 -> pending_review', phidden.some((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000032' && r['الإجراء الجديد'] === 'pending_review'));
ok('preview English SA-777 -> rejected (dup language)', phidden.some((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000033' && r['الإجراء الجديد'] === 'rejected' && /مكرر لغة/.test(String(r['التفاصيل / السبب']))), JSON.stringify(phidden.find((r) => r['معرّف الإعلان'] === '11111111-0000-0000-0000-000000000033')));
const pCats = prows.filter((r) => r['القسم'] === 'حسب التصنيف');
const pDomains = prows.filter((r) => r['القسم'] === 'حسب المصدر/النطاق');
ok('preview has category breakdown rows', pCats.length >= 3, JSON.stringify(pCats.map((r) => r['البند / العنوان'])));
ok('preview has domain breakdown rows', pDomains.length >= 3, JSON.stringify(pDomains.map((r) => r['البند / العنوان'])));
const pActive = (await q(`select count(*)::int as n from public.listings where status='active' and id::text like '11111111%'`))[0].n;
ok('preview changes nothing (still 30 active before cleanup)', pActive === 30, String(pActive));
ok('preview creates no system_jobs', (await q(`select count(*)::int as n from public.system_jobs`))[0].n === 0);
ok('preview leaves sources active', (await q(`select count(*)::int as n from public.ingest_sources where is_active`))[0].n === 2);
ok('preview leaves automation_control empty', (await q(`select count(*)::int as n from public.app_config where key='automation_control'`))[0].n === 0);

let out1;
try { out1 = await db.exec(cleanup); } catch (e) { console.error('CLEANUP RUN 1 ERROR:', e.message, e.detail || '', e.where || ''); process.exit(1); }
const rows1 = out1.at(-1)?.rows ?? [];
const changed1 = rows1.filter((r) => r['القسم'] === 'مخفي');
const summary1 = Object.fromEntries(rows1.filter((r) => r['القسم'] === 'ملخص').map((r) => [r['البند / العنوان'], r['التفاصيل / السبب']]));
console.log('--- report rows:', rows1.length);
console.table(rows1.map((r) => ({ section: r['القسم'], item: r['البند / العنوان'], detail: String(r['التفاصيل / السبب']).slice(0, 60) })));

const changedIds = changed1.map((r) => r['معرّف الإعلان']).sort();
const rejectedIds = changed1.filter((r) => r['الإجراء الجديد'] === 'rejected').map((r) => r['معرّف الإعلان']);
const pendingIds = changed1.filter((r) => r['الإجراء الجديد'] === 'pending_review').map((r) => r['معرّف الإعلان']);
ok('target demo listing -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000001'));
ok('English raw listing -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000002'));
ok('no-image property -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000003'));
ok('no-price property -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000004'));
ok('generic-location property -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000005'));
ok('duplicate-title property -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000006'));
ok('demo-word property -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000007'));
ok('missing-area property -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000024'));
ok('incomplete job (no city) -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000021'));
ok('e_marketing without image -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000023'));
ok('tag page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000013'));
ok('company page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000014'));
ok('about page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000015'));
ok('find-properties page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000016'));
ok('blog page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000017'));
ok('jobs index page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000018'));
ok('grants page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000019'));
ok('locale-prefixed tag page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000026'));
ok('nested find-properties page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000027'));
ok('hrajye city page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000028'));
ok('hrajye section 92 page -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000029'));
ok('English SA-777 duplicate -> rejected', rejectedIds.includes('11111111-0000-0000-0000-000000000033'));
ok('hrajye real ad 115 kept active', !changedIds.includes('11111111-0000-0000-0000-000000000030'));
ok('hrajye real ad 141 kept active', !changedIds.includes('11111111-0000-0000-0000-000000000031'));
ok('Arabic SA-777 incomplete -> pending_review', pendingIds.includes('11111111-0000-0000-0000-000000000032'));
ok('complete job without image/price stays active (not flagged)', !changedIds.includes('11111111-0000-0000-0000-000000000020'));
ok('complete e_marketing stays active (not flagged)', !changedIds.includes('11111111-0000-0000-0000-000000000022'));
ok('healthy real-estate kept (8,9,10,11)', !changedIds.some((id) => ['0008','0009','0010','0011'].some((s) => id.endsWith(s))), changedIds.join(','));
ok('pending listing untouched', !changedIds.includes('11111111-0000-0000-0000-000000000012'));
ok('pending_review count = 11 in report', summary1['عدد الإعلانات الحقيقية الناقصة المحوّلة إلى pending_review'] === '11', summary1['عدد الإعلانات الحقيقية الناقصة المحوّلة إلى pending_review']);
ok('rejected count = 12 in report', summary1['عدد الصفوف المحوّلة إلى rejected (ليست إعلاناً أو مكرر لغة)'] === '12', summary1['عدد الصفوف المحوّلة إلى rejected (ليست إعلاناً أو مكرر لغة)']);
ok('language duplicates = 1 in report', summary1['منها نسخ إنجليزية مكررة (مكرر لغة)'] === '1', summary1['منها نسخ إنجليزية مكررة (مكرر لغة)']);
ok('total modified = 23 in report', summary1['إجمالي الصفوف المعدّلة في هذا التشغيل'] === '23', summary1['إجمالي الصفوف المعدّلة في هذا التشغيل']);
ok('healthy remaining active = 7', summary1['عدد السليم الباقي منشوراً (active)'] === '7', summary1['عدد السليم الباقي منشوراً (active)']);
ok('healthy sold kept as sold = 1', summary1['عدد السليم من غير active (sold/hired/vacant) الذي بقي كما هو'] === '1', JSON.stringify(summary1));

const statuses = await q(`select id, status, admin_note, updated_at from public.listings where id::text like '11111111%' order by id`);
const byId = (suffix) => statuses.find((r) => r.id.endsWith(suffix));
ok('hidden listing status = pending_review (not deleted)', byId('0001').status === 'pending_review');
ok('pending_review note says ناقص', /ناقص/.test(byId('0001').admin_note || ''), byId('0001').admin_note);
ok('non-listing page status = rejected (not deleted)', byId('0013').status === 'rejected');
ok('rejected note says ليست إعلاناً', /ليست إعلاناً/.test(byId('0013').admin_note || ''), byId('0013').admin_note);
ok('rejected note has reason (tag page)', /صفحة وسوم/.test(byId('0013').admin_note || ''), byId('0013').admin_note);
ok('nested find-properties note says بحث/تصنيفات', /صفحة بحث\/تصنيفات/.test(byId('0027').admin_note || ''), byId('0027').admin_note);
ok('hrajye city note says بحث/تصنيفات', /صفحة بحث\/تصنيفات/.test(byId('0028').admin_note || ''), byId('0028').admin_note);
ok('hrajye section note says صفحة قسم', /صفحة قسم/.test(byId('0029').admin_note || ''), byId('0029').admin_note);
ok('hrajye real ad 115 stayed active', byId('0030').status === 'active');
ok('hrajye real ad 141 stayed active', byId('0031').status === 'active');
ok('Arabic SA-777 status = pending_review', byId('0032').status === 'pending_review');
ok('English SA-777 status = rejected', byId('0033').status === 'rejected');
ok('English SA-777 note says مكرر لغة', /مكرر لغة/.test(byId('0033').admin_note || '') && /sa-777/i.test(byId('0033').admin_note || ''), byId('0033').admin_note);
ok('complete job stayed active', byId('0020').status === 'active');
ok('row count unchanged (32 rows remain)', (await q(`select count(*)::int as n from public.listings`))[0].n === 32);

const ctrl = (await q(`select value from public.app_config where key='automation_control'`))[0].value;
ok('automation_control.auto_publish_paused = true', ctrl.auto_publish_paused === true, JSON.stringify(ctrl));
ok('paused_source_ids recorded (2 sources)', Array.isArray(ctrl.paused_source_ids) && ctrl.paused_source_ids.length === 2, JSON.stringify(ctrl.paused_source_ids));
ok('all ingest sources paused (0 active)', (await q(`select count(*)::int as n from public.ingest_sources where is_active`))[0].n === 0);

const jobs = await q(`select job_type, payload, dedupe_key, status from public.system_jobs`);
const delJobs = jobs.filter((j) => j.job_type === 'telegram_delete').map((j) => JSON.parse(JSON.stringify(j.payload)));
ok('telegram_delete queued for target', delJobs.some((p) => p.listing_id === '11111111-0000-0000-0000-000000000001' && p.message_id === 901), JSON.stringify(delJobs));
ok('telegram_delete queued for raw-English listing', delJobs.some((p) => p.listing_id === '11111111-0000-0000-0000-000000000002' && p.message_id === 902));
ok('telegram_delete queued for incomplete job', delJobs.some((p) => p.listing_id === '11111111-0000-0000-0000-000000000021' && p.message_id === 903));
ok('telegram_delete queued for rejected tag page', delJobs.some((p) => p.listing_id === '11111111-0000-0000-0000-000000000013' && p.message_id === 904));
ok('telegram_delete queued for English duplicate SA-777', delJobs.some((p) => p.listing_id === '11111111-0000-0000-0000-000000000033' && p.message_id === 906));
ok('telegram_delete NOT queued for healthy job', !delJobs.some((p) => p.listing_id === '11111111-0000-0000-0000-000000000020'));

// Idempotency: second run
let out2;
try { out2 = await db.exec(cleanup); } catch (e) { console.error('CLEANUP RUN 2 ERROR:', e.message, e.detail || '', e.where || ''); process.exit(1); }
const rows2 = out2.at(-1)?.rows ?? [];
const changed2 = rows2.filter((r) => r['القسم'] === 'مخفي');
const summary2 = Object.fromEntries(rows2.filter((r) => r['القسم'] === 'ملخص').map((r) => [r['البند / العنوان'], r['التفاصيل / سبب الإخفاء'] ?? r['التفاصيل / السبب']]));
ok('second run modifies 0 rows', changed2.length === 0, String(changed2.length));
ok('second run healthy remaining still 7', summary2['عدد السليم الباقي منشوراً (active)'] === '7', JSON.stringify(summary2));
const jobs2 = await q(`select job_type, payload from public.system_jobs`);
ok('second run adds no duplicate jobs', jobs2.length === jobs.length, `${jobs2.length} vs ${jobs.length}`);
ok('second run deletes nothing', (await q(`select count(*)::int as n from public.listings`))[0].n === 32);

// Re-run after migrations when jobs were not queued the first time:
// previously hidden/rejected rows still get telegram_delete.
await db.exec(`delete from public.system_jobs`);
let out3;
try { out3 = await db.exec(cleanup); } catch (e) { console.error('CLEANUP RUN 3 ERROR:', e.message, e.detail || '', e.where || ''); process.exit(1); }
const rows3 = out3.at(-1)?.rows ?? [];
ok('third run still modifies 0', rows3.filter((r) => r['القسم'] === 'مخفي').length === 0);
const jobs3 = await q(`select job_type, payload from public.system_jobs where job_type='telegram_delete'`);
const ids3 = jobs3.map((j) => JSON.parse(JSON.stringify(j.payload)).listing_id);
ok('re-run queues telegram_delete for previously hidden target', ids3.includes('11111111-0000-0000-0000-000000000001'), JSON.stringify(ids3));
ok('re-run queues telegram_delete for previously hidden raw-English row', ids3.includes('11111111-0000-0000-0000-000000000002'), JSON.stringify(ids3));
ok('re-run queues telegram_delete for previously rejected tag page', ids3.includes('11111111-0000-0000-0000-000000000013'));
ok('re-run queues telegram_delete for previously rejected English duplicate', ids3.includes('11111111-0000-0000-0000-000000000033'));
ok('re-run queues telegram_delete for previously hidden job', ids3.includes('11111111-0000-0000-0000-000000000021'));
ok('re-run queues no delete job for healthy rows', !ids3.some((id) => ['0008','0009','0010','0011','0020','0022'].some((s) => id.endsWith(s))), JSON.stringify(ids3));

console.log(failed ? 'RESULT: FAIL' : 'RESULT: ALL PASS');
process.exit(failed ? 1 : 0);
