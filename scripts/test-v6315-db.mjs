// Local tests for v6.31.5: hrajye ad-page extraction, URL dedupe normalization,
// source category mapping, non-listing exclusion, and the trial migration.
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

if (!existsSync('/tmp/v6315_extract_test.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/extract.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6315_extract_test.mjs'], { stdio: 'inherit' });
}
if (!existsSync('/tmp/v6315_quality_test.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6315_quality_test.mjs'], { stdio: 'inherit' });
}
const X = await import(pathToFileURL('/tmp/v6315_extract_test.mjs').href + '?t=' + Date.now());
const Q = await import(pathToFileURL('/tmp/v6315_quality_test.mjs').href + '?t=' + Date.now());

// Minimal hrajye page fixture with the same structure as the live site.
const FIXTURE = `<!DOCTYPE html><html lang="ar" dir="rtl"><head>
<title>بكج استوديو منزلي متكامل | حراج اليمن</title>
<meta property="og:title" content="بكج استوديو منزلي متكامل | حراج اليمن">
<meta property="og:description" content="بكج استوديو منزلي متكامل - [اجهزة غير مصنفة] ضمن الفئة الرئيسية [أجهزة إلكترونية]، وموقع السلعة في (أمانة العاصمة) وتحديداً في مديرية (أزال)">
<meta property="og:image" content="https://hrajye.com/uploads/logo.png">
</head><body>
<a href="tel:+967775556045">اتصال</a>
<div class="ad-desc lh-lg">
بكج استوديو منزلي متكامل - [<a href="https://hrajye.com/tags/144/x">اجهزة غير مصنفة</a>] ضمن الفئة الرئيسية [<a href="https://hrajye.com/tags/1/x">أجهزة إلكترونية</a>]، وموقع السلعة في (<a href="https://hrajye.com/city/x">أمانة العاصمة</a>) وتحديداً في مديرية (<a href="https://hrajye.com/city/y">أزال</a>).<br />
💰 السعر المطلوب : 14900 ر.ي (قابل للتفاوض)<br />
✍️ ملاحظات وتفاصيل إضافية من المعلن:<br />
يصلح للمحتوى المنزلي مع مايك احترافي ومكسر صوت V800 وضمان سنة كاملة.</div>
<div class="image-stack"><img src="https://i.ibb.co/abc/img.webp"></div>
</body></html>`;

const page = X.extractFromHtml(FIXTURE, 'https://hrajye.com/144/test-slug');
ok('hrajye title strips site suffix', page.title === 'بكج استوديو منزلي متكامل', page.title);
ok('hrajye description differs from title and removes boilerplate', page.description.includes('14900') && page.description.includes('مايك احترافي') && !page.description.includes('ضمن الفئة الرئيسية'), page.description);
ok('hrajye price parsed', page.price === 14900 && page.currency === 'YER', JSON.stringify({ p: page.price, c: page.currency }));
ok('hrajye city normalized from أمانة العاصمة to صنعاء', page.city === 'صنعاء', page.city);
ok('hrajye district parsed', page.district === 'أزال', page.district);
ok('hrajye real image extracted (not logo)', page.images[0] === 'https://i.ibb.co/abc/img.webp', JSON.stringify(page.images));
ok('hrajye phone extracted', page.phone.includes('967775556045'), page.phone);
ok('hrajye source category parsed', page.sourceCategory === 'أجهزة إلكترونية' && page.sourceSubcategory === 'اجهزة غير مصنفة', JSON.stringify({ a: page.sourceCategory, b: page.sourceSubcategory }));
ok('source category maps electronics to e_marketing', X.categoryFromSourceCategory('أجهزة إلكترونية') === 'e_marketing');
ok('Anker source category أجهزة منزلية ومطبخ maps to e_marketing', X.categoryFromSourceCategory('أجهزة منزلية ومطبخ') === 'e_marketing');
ok('laptop source category أجهزة كمبيوتر maps to e_marketing', X.categoryFromSourceCategory('أجهزة كمبيوتر') === 'e_marketing');
ok('jobs source category maps to jobs', X.categoryFromSourceCategory('وظائف شاغرة') === 'jobs');
ok('villas source category maps to real_estate', X.categoryFromSourceCategory('فلل للبيع') === 'real_estate');

const draft = {
  title: page.title, description: page.description, category: 'e_marketing',
  price: page.price, currency: page.currency, city: page.city,
  image_url: page.images[0], contact_phone: page.phone,
  fields: { imageUrl: page.images[0], images: page.images, district: page.district, sourceCategory: page.sourceCategory },
  source_url: 'https://hrajye.com/144/test-slug',
};
ok('extracted hrajye item passes strict gate (pending_review eligible)', Q.ingestRejectionReasons(draft).length === 0, JSON.stringify(Q.ingestRejectionReasons(draft)));

// URL normalization before dedupe
ok('sakank /ar and /en share one canonical key', X.canonicalSourceKey('https://sakank.com/ar/property/SA-123') === X.canonicalSourceKey('https://sakank.com/en/property/SA-123'));
ok('sakank /en locale detected', X.urlLocale('https://sakank.com/en/property/SA-123') === 'en' && X.urlLocale('https://sakank.com/ar/property/SA-123') === 'ar');
ok('hrajye slug variants share one canonical key by ID', X.canonicalSourceKey('https://hrajye.com/125/Anker') === 'hrajye.com/125' && X.canonicalSourceKey('https://hrajye.com/125/') === 'hrajye.com/125');
ok('hrajye id fallback url derived', X.hrajyeIdUrl('https://hrajye.com/125/Anker-SOLIX-F2000') === 'https://hrajye.com/125/');

// Non-listing exclusion with reasons
for (const u of [
  'https://hrajye.com/blog/post-1',
  'https://hrajye.com/news/item',
  'https://hrajye.com/articles/item',
  'https://hrajye.com/category/cars',
  'https://hrajye.com/categories/1',
  'https://sakank.com/sitemap.xml',
  'https://sakank.com/sitemap-properties.xml',
  'https://sakank.com/blog/post',
  'https://sakank.com/city/sanaa',
  'https://sakank.com/en/find-properties/land',
]) {
  ok('non-listing excluded: ' + u, Boolean(X.isNonListingUrl(u)));
}

// Migration on a PGlite DB
{
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create table public.app_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
    create table public.ingest_sources (
      id uuid primary key default gen_random_uuid(), name text, url text, category text, type text,
      is_active boolean not null default true, mixed boolean not null default false, fail_count int not null default 0,
      last_run_at timestamptz, last_status text, created_at timestamptz default now(), inactive_reason text, rejected_paths text[]
    );
    create table public.ingest_logs (
      id uuid primary key default gen_random_uuid(), source_id uuid, run_at timestamptz default now(),
      fetched int not null default 0, inserted int not null default 0, skipped_duplicate int not null default 0,
      blocked int not null default 0, error text
    );
    create table public.listings (
      id uuid primary key default gen_random_uuid(), title text, description text, status text not null default 'pending_review',
      source_url text, admin_note text, source_name text, fields jsonb not null default '{}'::jsonb
    );
    insert into public.ingest_sources(name,url,category,type,is_active,mixed,fail_count) values
      ('حراج اليمن','https://hrajye.com','e_marketing','sitemap',true,true,1),
      ('حراجية','https://hrajye.com/sitemap_opportunities.xml','e_marketing','sitemap',true,true,0),
      ('سكنك','https://sakank.com/sitemap.xml','real_estate','sitemap',true,false,0),
      ('الحراج اليمني','https://alharajyemen.com/sitemap.xml','e_marketing','sitemap',false,true,0);
    insert into public.app_config(key,value) values ('automation_control','{"auto_publish_paused":false}'::jsonb);
    insert into public.listings(id,title,status,source_url,source_name) values
      ('11111111-1111-1111-1111-111111111111','SA BFA56A','rejected','https://hrajye.com/125/x','حراج اليمن');
  `);
  const mig = readFileSync('supabase/migrations/20261224010000_v6315_hrajye_trial.sql', 'utf8');
  await db.exec(mig);
  const sources = await q(db, `select name, url, is_active, inactive_reason from public.ingest_sources order by name`);
  const active = sources.filter((s) => s.is_active);
  ok('migration keeps only one active source', active.length === 1, JSON.stringify(active));
  ok('active source is hrajye sitemap_opportunities', active[0] && active[0].url === 'https://hrajye.com/sitemap_opportunities.xml', JSON.stringify(active));
  const sakank = sources.find((s) => s.name === 'سكنك');
  ok('other sources stay inactive', sakank && sakank.is_active === false && /v6\.31\.5/.test(sakank.inactive_reason || ''), JSON.stringify(sakank));
  const oldHraj = sources.find((s) => s.name === 'حراج اليمن');
  ok('duplicate hrajye source merged/inactive', oldHraj && oldHraj.is_active === false && /مدموج/.test(oldHraj.inactive_reason || ''), JSON.stringify(oldHraj));
  const logs = await q(db, `select column_name from information_schema.columns where table_name='ingest_logs' and column_name in ('skipped_non_listing','skip_reasons','reject_reasons')`);
  ok('ingest_logs has skip/reject reason columns', logs.length === 3, JSON.stringify(logs));
  const ac = (await q(db, `select value from public.app_config where key='automation_control'`))[0].value;
  ok('auto_publish_paused forced true', ac.auto_publish_paused === true);
  ok('ingest_quarantine_mode forced true', ac.ingest_quarantine_mode === true);
  const rejected = await q(db, `select id, status from public.listings where id='11111111-1111-1111-1111-111111111111'`);
  ok('old rejected listing is not deleted or changed', rejected.length === 1 && rejected[0].status === 'rejected', JSON.stringify(rejected));
}

// Static checks on auto-ingest (v6.31.5 structural fixes)
const ingest = readFileSync('supabase/functions/auto-ingest/index.ts', 'utf8');
ok('auto-ingest still hard quarantines (DIRECT_PUBLISH_ENABLED=false)', /const DIRECT_PUBLISH_ENABLED = false;/.test(ingest));
ok('auto-ingest normalizes URL before dedupe', /canonicalSourceKey\(/.test(ingest) && /findExistingByUrl\(/.test(ingest));
ok('auto-ingest prefers Arabic over English locale', /incomingLocale === "en" && liveExisting\.length/.test(ingest));
ok('auto-ingest uses source category first', /categoryFromSourceCategory\(page\?\.sourceCategory/.test(ingest));
ok('auto-ingest merges duplicate hosts', /hostIndex/.test(ingest));
ok('auto-ingest records skip reasons', /skip_reasons/.test(ingest) && /bump\(stats\.skip_reasons/.test(ingest));
ok('auto-ingest re-evaluates same rejected row instead of inserting duplicate', /reusableRejected/.test(ingest));

if (failed) { console.error('V6315 TEST FAILED'); process.exit(1); }
console.log('V6315 TEST PASSED');
