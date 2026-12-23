// Local tests for v6.31.1: quality gate (SQL trigger + JS/TS parity) and
// ingest extraction (images, price, city, area, phone strip, title dedupe).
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

// ── 1) SQL migration: trigger, override, phone strip, default pause ─────────
const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema if not exists storage;
create table storage.buckets (id text primary key, name text, public boolean default false);
create table public.app_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_by uuid, updated_at timestamptz not null default now());
create table public.ingest_sources (id uuid primary key default gen_random_uuid(), url text, rejected_paths text[]);
create table public.listings (
  id uuid primary key default gen_random_uuid(), title text, description text, category text,
  status text not null default 'pending_review', price numeric, currency text default 'YER', city text,
  image_url text, fields jsonb not null default '{}'::jsonb, source_url text, source_name text,
  origin text not null default 'auto_ingest', contact_phone text, contact_whatsapp text,
  quality_override boolean not null default false, quality_override_reason text,
  telegram_message_id bigint, telegram_published_at timestamptz,
  published_at timestamptz, expires_at timestamptz, updated_at timestamptz not null default now(),
  created_at timestamptz default now()
);
`);
// Existing listing with a phone in the title (before migration).
await db.query(`insert into public.listings (title, status, category) values ($1, 'pending_review', 'real_estate')`, ['شقة للبيع في حدة 777123456']);
const migration = readFileSync('supabase/migrations/20261223000000_v6311_quality_gate.sql', 'utf8').replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');
await db.exec(migration);
await db.exec(migration); // idempotent
ok('v6.31.1 quality migration applies twice', true);

const ctrl = (await q(db, `select value from public.app_config where key='automation_control'`))[0];
ok('auto-publish paused by default', ctrl?.value?.auto_publish_paused === true, JSON.stringify(ctrl));
const bucket = (await q(db, `select id, public from storage.buckets where id='listing-images'`))[0];
ok('listing-images bucket created', bucket?.public === true, JSON.stringify(bucket));

// Phone strip from existing title
let row = (await q(db, `select title, contact_phone from public.listings limit 1`))[0];
ok('phone stripped from existing title', !/777123456/.test(row.title) && /شقة للبيع/.test(row.title), row.title);
ok('phone moved to contact_phone', String(row.contact_phone || '').includes('777123456'), String(row.contact_phone));

const baseReal = {
  title: 'شقة مفروشة للبيع في شارع الستين', description: 'شقة ثلاث غرف وصالة مع مصعد قرب الخدمات',
  category: 'real_estate', price: 50000, city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg',
  fields: JSON.stringify({ propertyType: 'شقة', area: '120' }),
};
const tryInsert = async (status, extra = {}) => {
  const rowObj = { ...baseReal, ...extra, status };
  const cols = Object.keys(rowObj);
  const params = cols.map((_, i) => '$' + (i + 1));
  try {
    await db.query(`insert into public.listings (${cols.join(',')}) values (${params.join(',')})`, cols.map((k) => rowObj[k]));
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
};
let r = await tryInsert('active');
ok('complete real-estate can be active', r.ok, r.error || '');
r = await tryInsert('active', { title: 'yemen real estate', description: 'yemen real estate', price: null, city: 'اليمن', image_url: null, fields: '{}' });
ok('incomplete demo listing blocked by DB trigger', !r.ok && /QUALITY_GATE/.test(r.error || ''), r.error);
ok('trigger error lists missing fields in Arabic', /صورة واحدة على الأقل/.test(r.error || '') && /السعر/.test(r.error || '') && /المساحة/.test(r.error || ''), r.error);
r = await tryInsert('pending_review', { title: 'yemen real estate', description: 'yemen real estate', price: null, city: 'اليمن', image_url: null, fields: '{}' });
ok('incomplete listing allowed in pending_review', r.ok, r.error || '');
r = await tryInsert('active', { title: 'yemen real estate', description: 'yemen real estate', price: null, city: 'اليمن', image_url: null, fields: '{}', quality_override: true, quality_override_reason: 'استثناء الأدمن' });
ok('explicit admin override allows active', r.ok, r.error || '');
r = await tryInsert('active', { description: 'شقة جميلة، السعر عند التواصل مع المالك', price: null });
ok('explicit "عند التواصل" accepted instead of price', r.ok, r.error || '');
r = await tryInsert('active', { title: 'Apartment for sale in Sanaa', description: 'Apartment for sale in Sanaa city center' });
ok('raw English title blocked', !r.ok && /QUALITY_GATE/.test(r.error || ''), r.error);
r = await tryInsert('active', { category: 'jobs', title: 'مطلوب مهندس مدني', description: 'خبرة ثلاث سنوات للعمل في مشروع صنعاء', city: 'صنعاء', image_url: null, fields: JSON.stringify({ profession: 'مهندس مدني' }), price: null });
ok('complete job allowed without image (photo not required for jobs)', r.ok, r.error || '');
r = await tryInsert('active', { category: 'e_marketing', title: 'جوال للبيع', description: 'جوال جديد بالكرتون لم يستخدم', city: 'عدن', price: 300, image_url: null, fields: '{}' });
ok('e_marketing without image blocked', !r.ok && /صورة واحدة على الأقل/.test(r.error || ''), r.error);

// Legacy incomplete row already active (simulates data from before the gate).
await db.query(`alter table public.listings disable trigger trg_enforce_listing_quality`);
await db.query(`insert into public.listings (id, title, description, category, status, price, city, image_url, fields) values ('22222222-0000-0000-0000-000000000001','yemen real estate','yemen real estate','real_estate','active',null,'اليمن',null,'{}')`);
await db.query(`alter table public.listings enable trigger trg_enforce_listing_quality`);
let legacy;
try { await db.query(`update public.listings set status='archived' where id='22222222-0000-0000-0000-000000000001'`); legacy = { ok: true }; }
catch (e) { legacy = { ok: false, error: e.message }; }
ok('legacy incomplete row can be archived', legacy.ok, legacy.error || '');
try { await db.query(`update public.listings set status='pending_review' where id='22222222-0000-0000-0000-000000000001'`); legacy = { ok: true }; }
catch (e) { legacy = { ok: false, error: e.message }; }
ok('legacy incomplete row can be hidden to pending_review', legacy.ok, legacy.error || '');
await db.query(`update public.listings set status='active' where id='22222222-0000-0000-0000-000000000001'`).catch(() => {});
await db.query(`alter table public.listings disable trigger trg_enforce_listing_quality`);
await db.query(`update public.listings set status='active' where id='22222222-0000-0000-0000-000000000001'`);
await db.query(`alter table public.listings enable trigger trg_enforce_listing_quality`);
try { await db.query(`update public.listings set title='عنوان محدث للاختبار' where id='22222222-0000-0000-0000-000000000001'`); legacy = { ok: true }; }
catch (e) { legacy = { ok: false, error: e.message }; }
ok('editing content of an already-active row is allowed (no gate block)', legacy.ok, legacy.error || '');
try { await db.query(`update public.listings set status='pending_review' where id='22222222-0000-0000-0000-000000000001'`); await db.query(`update public.listings set status='active' where id='22222222-0000-0000-0000-000000000001'`); legacy = { ok: true }; }
catch (e) { legacy = { ok: false, error: e.message }; }
ok('transition pending_review -> active still blocked by gate', !legacy.ok && /QUALITY_GATE/.test(legacy.error || ''), legacy.error || 'allowed');

// ── 2) JS/TS quality parity ─────────────────────────────────────────────────
if (!existsSync('/tmp/quality_v6311.mjs')) execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/quality_v6311.mjs'], { stdio: 'inherit' });
const edgeQ = await import(pathToFileURL('/tmp/quality_v6311.mjs').href);
const adminQ = await import(pathToFileURL(process.cwd() + '/apps/admin-app/lib/listingQuality.js').href);

const samples = [
  { name: 'demo target', row: { title: 'yemen real estate', description: 'yemen real estate', category: 'real_estate', price: null, city: 'اليمن', fields: {} } },
  { name: 'complete property', row: { title: 'شقة مفروشة للبيع في شارع الستين', description: 'شقة ثلاث غرف وصالة مع مصعد قرب الخدمات', category: 'real_estate', price: 50000, city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg', fields: { propertyType: 'شقة', area: '120' } } },
  { name: 'property contact price', row: { title: 'بيت شعبي للبيع في صنعاء القديمة', description: 'بيت شعبي قديم، السعر عند التواصل مع المالك', category: 'real_estate', price: null, city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg', fields: { propertyType: 'بيت', area: '200' } } },
  { name: 'property missing area+image+type', row: { title: 'عقار للبيع', description: 'عقار للبيع في صنعاء', category: 'real_estate', price: 1000, city: 'صنعاء', fields: {} } },
  { name: 'job complete', row: { title: 'مطلوب مهندس مدني', description: 'مطلوب مهندس مدني خبرة ثلاث سنوات للعمل في صنعاء', category: 'jobs', price: null, city: 'صنعاء', fields: { profession: 'مهندس' } } },
  { name: 'raw english', row: { title: 'Apartment for sale in Sanaa', description: 'Apartment for sale in Sanaa', category: 'real_estate', price: 100, city: 'صنعاء', image_url: 'https://x.test/a.jpg', fields: { propertyType: 'شقة', area: '100' } } },
];
for (const s of samples) {
  const mEdge = edgeQ.listingQualityMissing(s.row);
  const mAdmin = adminQ.listingQualityMissing(s.row);
  ok(`quality parity: ${s.name}`, JSON.stringify(mEdge) === JSON.stringify(mAdmin), `edge=${JSON.stringify(mEdge)} admin=${JSON.stringify(mAdmin)}`);
}
ok('complete property passes all gates', edgeQ.listingQualityMissing(samples[1].row).length === 0);
ok('override bypasses gate', edgeQ.validateForPublish({ ...samples[0].row, quality_override: true }).ok === true);

// ── 3) Extraction: images, price, area, city, phone, dedupe title ───────────
if (!existsSync('/tmp/extract_v6311.mjs')) execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/extract.ts', '--bundle', '--format=esm', '--outfile=/tmp/extract_v6311.mjs'], { stdio: 'inherit' });
const X = await import(pathToFileURL('/tmp/extract_v6311.mjs').href);

const html = `<!doctype html><html><head>
<meta property="og:title" content="شقة للبيع في حدة 777123456">
<meta property="og:description" content="شقة للبيع في حدة 777123456 — ثلاث غرف وصالة قرب شارع الستين">
<meta property="og:image" content="https://cdn.sakank.com/img/apt-300x200.jpg">
<meta property="og:image" content="https://cdn.sakank.com/img/apt-1024x768.jpg">
<script type="application/ld+json">{"@type":"Apartment","name":"شقة حدة","description":"شقة ثلاث غرف وصالة","image":["https://cdn.sakank.com/img/apt-2048x1536.jpg"],"offers":{"@type":"Offer","price":85000,"priceCurrency":"YER"},"address":{"addressLocality":"صنعاء"},"floorSize":{"value":"140"}}</script>
</head><body><img srcset="https://cdn.sakank.com/img/g1-300x200.jpg 300w, https://cdn.sakank.com/img/g1-1200x800.jpg 1200w" src="https://cdn.sakank.com/img/g1-300x200.jpg"><p>شقة للبيع في حدة، المساحة 140 متر مربع، السعر 85,000 ريال، للتواصل 777123456</p></body></html>`;
const page = X.extractFromHtml(html, 'https://sakank.com/property/123');
ok('og:image extracted', page.images.some((u) => u.includes('apt.jpg')), JSON.stringify(page.images));
ok('resized og variants upgraded to original', !page.images.some((u) => /-300x200|-1024x768|-2048x1536/.test(u)), JSON.stringify(page.images));
ok('largest srcset variant upgraded to original', page.images.some((u) => u.includes('g1.jpg')), JSON.stringify(page.images));
ok('price extracted from JSON-LD (85000)', page.price === 85000, String(page.price));
ok('area extracted (140)', page.area === '140', JSON.stringify(page.area));
ok('city extracted (صنعاء)', page.city === 'صنعاء', JSON.stringify(page.city));
ok('propertyType extracted (شقة)', page.propertyType === 'شقة', JSON.stringify(page.propertyType));
ok('phone stripped from title', !/777123456/.test(X.cleanTitle('شقة للبيع في حدة 777123456')), X.cleanTitle('شقة للبيع في حدة 777123456'));
ok('title-like description stripped', X.stripTitleFromDescription('شقة للبيع في حدة — ثلاث غرف وصالة', 'شقة للبيع في حدة') === '— ثلاث غرف وصالة', X.stripTitleFromDescription('شقة للبيع في حدة — ثلاث غرف وصالة', 'شقة للبيع في حدة'));
ok('price from Arabic text with commas', X.detectPrice('السعر 85,000 ريال يمني').price === 85000);
ok('price in dollars', X.detectPrice('السعر 1200 دولار').price === 1200 && X.detectPrice('السعر 1200 دولار').currency === 'USD');
ok('price with ألف multiplier', X.detectPrice('الإيجار 50 ألف ريال').price === 50000, String(X.detectPrice('الإيجار 50 ألف ريال').price));

const rss = `<item><title>شقة للبيع</title><link>https://sakank.com/p/1</link><description>وصف</description><enclosure url="https://cdn.sakank.com/e-300x200.jpg" type="image/jpeg"/><media:content url="https://cdn.sakank.com/m-800x600.jpg" width="800"/><media:thumbnail url="https://cdn.sakank.com/t-150x150.jpg"/></item>`;
const rssImgs = X.extractItemBlockImages(rss, 'https://sakank.com/feed');
ok('RSS enclosure image extracted', rssImgs.some((u) => u.includes('e.jpg')), JSON.stringify(rssImgs));
ok('RSS media:content largest extracted', rssImgs.some((u) => u.includes('m.jpg')), JSON.stringify(rssImgs));
ok('RSS media:thumbnail extracted', rssImgs.some((u) => u.includes('t.jpg')), JSON.stringify(rssImgs));
ok('largest variant helper', X.largerImageVariant('https://x.test/a-300x200.jpg?ver=2') === 'https://x.test/a.jpg?ver=2');
ok('srcset largest helper', X.largestFromSrcset('a.jpg 300w, b.jpg 1200w, c.jpg 800w') === 'b.jpg');

// ── 4) Non-listing URL path rejection (v6.31.1) ──
const U = X.isNonListingUrl;
ok('URL tags rejected', U('https://sakank.com/tags/apartments') === 'صفحة وسوم', String(U('https://sakank.com/tags/apartments')));
ok('URL companies rejected', U('https://yemenhr.com/companies/acme') === 'صفحة شركة/متجر', String(U('https://yemenhr.com/companies/acme')));
ok('URL about rejected', U('https://sakank.com/about-us') === 'صفحة تعريفية', String(U('https://sakank.com/about-us')));
ok('URL find-properties rejected', U('https://sakank.com/find-properties') === 'صفحة بحث/تصنيفات', String(U('https://sakank.com/find-properties')));
ok('URL blog rejected', U('https://sakank.com/blog/how-to-buy') === 'مقال/خبر', String(U('https://sakank.com/blog/how-to-buy')));
ok('URL jobs index rejected', U('https://yemenhr.com/jobs') === 'صفحة فهرس', String(U('https://yemenhr.com/jobs')));
ok('URL grants rejected', U('https://yemenhr.com/grants') === 'صفحة منح/مناقصات', String(U('https://yemenhr.com/grants')));
ok('URL listing job allowed', U('https://yemenhr.com/jobs/123-civil-engineer') === null, String(U('https://yemenhr.com/jobs/123-civil-engineer')));
ok('URL listing property allowed', U('https://sakank.com/property/123') === null, String(U('https://sakank.com/property/123')));
ok('URL with locale prefix tags rejected', U('https://sakank.com/ar/tags/x') === 'صفحة وسوم', String(U('https://sakank.com/ar/tags/x')));
ok('URL custom per-source rejected path', U('https://sakank.com/special-offers/x', ['/special-offers']) === 'مسار مرفوض للمصدر');
ok('URL custom path does not block listings', U('https://sakank.com/property/5', ['/special-offers']) === null);
// v6.31.1 fixes: nested find-properties, sakank SA- codes, hrajye city + section pages
ok('URL find-properties one level deep rejected', U('https://sakank.com/find-properties/apartments') === 'صفحة بحث/تصنيفات', String(U('https://sakank.com/find-properties/apartments')));
ok('URL find-properties deeper with query rejected', U('https://sakank.com/find-properties/1/2?city=sanaa') === 'صفحة بحث/تصنيفات', String(U('https://sakank.com/find-properties/1/2?city=sanaa')));
ok('URL find-properties locale prefix rejected', U('https://sakank.com/ar/find-properties/apartments') === 'صفحة بحث/تصنيفات');
ok('URL sakank real ad /property/SA-xxxx allowed', U('https://sakank.com/property/SA-12345') === null, String(U('https://sakank.com/property/SA-12345')));
ok('URL sakank Arabic real ad /ar/property/SA-xxxx allowed', U('https://sakank.com/ar/property/SA-12345') === null, String(U('https://sakank.com/ar/property/SA-12345')));
ok('URL hrajye /city/ rejected', U('https://hrajye.com/city/sanaa') === 'صفحة بحث/تصنيفات', String(U('https://hrajye.com/city/sanaa')));
for (const id of ['92', '88', '76', '91', '101', '102']) {
  const u = id === '92' ? 'https://hrajye.com/92/عقارات-اليمن' : id === '88' ? 'https://hrajye.com/88/أكبر-حراج-يمني' : `https://hrajye.com/${id}/`;
  ok(`URL hrajye section /${id}/ rejected`, U(u) === 'صفحة قسم', `${u} -> ${U(u)}`);
}
ok('URL hrajye real ad /115/ allowed', U('https://hrajye.com/115/12345') === null, String(U('https://hrajye.com/115/12345')));
ok('URL hrajye real ad /141/ allowed', U('https://hrajye.com/141/67890') === null, String(U('https://hrajye.com/141/67890')));
ok('listing code extracted from sakank SA URL', X.extractListingCode('https://sakank.com/property/SA-12345') === 'sa-12345', String(X.extractListingCode('https://sakank.com/property/SA-12345')));
ok('listing code extracted from Arabic locale SA URL', X.extractListingCode('https://sakank.com/ar/property/SA-12345') === 'sa-12345', String(X.extractListingCode('https://sakank.com/ar/property/SA-12345')));
ok('listing code null for non-sakank URL', X.extractListingCode('https://hrajye.com/115/12345') === null);

console.log(failed ? 'RESULT: FAIL' : 'RESULT: ALL PASS');
process.exit(failed ? 1 : 0);
