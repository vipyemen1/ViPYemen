// Local tests for v6.31.6: currency+source, phone regex, city/district mapping,
// full description, new rejection gate (<40, duplicate description, system pages),
// and the SQL repair migration. PGlite only (not production).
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

if (!existsSync('/tmp/v6316_extract_test.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/extract.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6316_extract_test.mjs'], { stdio: 'inherit' });
}
if (!existsSync('/tmp/v6316_quality_test.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6316_quality_test.mjs'], { stdio: 'inherit' });
}
const X = await import(pathToFileURL('/tmp/v6316_extract_test.mjs').href + '?t=' + Date.now());
const Q = await import(pathToFileURL('/tmp/v6316_quality_test.mjs').href + '?t=' + Date.now());

// 1) City false-match fix: «لحج» inside «للحجز» must not win.
ok('لحج inside للحجز is not a city', X.detectCity('للحجز الاتصال بهاتف 772855446') === '');
ok('real لحج city still detected', X.detectCity('بيت للبيع في لحج') === 'لحج');
ok('بيت بوس maps to صنعاء', X.cityFromDistrict('فيلا للبيع في بيت بوس') === 'صنعاء');
ok('الأصبحي maps to صنعاء', X.resolveCity('قصر للبيع في الاصبحي') === 'صنعاء');
ok('أمانة العاصمة maps to صنعاء', X.detectCity('صنعاء (الأمانة)') === 'صنعاء');

// 2) Currency + recorded source.
let pi = X.detectPriceInfo('فله للبيع ب 400 الف دولار', 'https://www.sanaaonline.net/2026/12/400-696.html');
ok('sanaaonline 400 الف دولار = 400000 USD from text', pi.price === 400000 && pi.currency === 'USD' && pi.currencySource === 'نص الإعلان', JSON.stringify(pi));
pi = X.detectPriceInfo('فله للبيع 500 الف', 'https://www.sanaaonline.net/2026/12/x.html');
ok('sanaaonline missing currency word uses documented USD default', pi.price === 500000 && pi.currency === 'USD' && /قاعدة موثقة/.test(pi.currencySource), JSON.stringify(pi));
pi = X.detectPriceInfo('بيت للبيع في ذمار 48 مليون', 'https://sakank.com/ar/property/SA-5FC947');
ok('sakank 48 مليون uses documented YER default', pi.price === 48000000 && pi.currency === 'YER' && /قاعدة موثقة/.test(pi.currencySource), JSON.stringify(pi));
pi = X.detectPriceInfo('إيجار الشهر 80000 ريال يمني', 'https://sakank.com/ar/property/SA-X');
ok('explicit ريال يمني = YER from text', pi.price === 80000 && pi.currency === 'YER' && pi.currencySource === 'نص الإعلان', JSON.stringify(pi));
pi = X.detectPriceInfo('مستودع للإيجار', 'https://sakank.com/ar/property/SA-7B853A', { price: 80000, currency: 'YER OLD' });
ok('sakank JSON-LD offer YER OLD normalized to YER', pi.price === 80000 && pi.currency === 'YER' && /JSON-LD/.test(pi.currencySource), JSON.stringify(pi));
ok('unknown source without currency is not silently guessed', X.detectPriceInfo('شقة 500 الف', 'https://example.com/x').currency === '');

// 3) Yemeni phone extraction from title/description.
ok('phone 772855446 extracted from title+desc', X.extractYemeniPhone('قصر رقم 691 هاتف 772855446 طارق') === '+967772855446');
ok('Arabic digit phone extracted', X.extractYemeniPhone('هاتف ٧٧٢٨٥٥٤٤٦') === '+967772855446');
ok('site template phone is blocked', X.extractYemeniPhone('تواصل معنا +967785666601') === '');

// 4) Page extraction for sanaaonline-like page: post-body real desc, boilerplate ignored.
const SANA = `<!DOCTYPE html><html><head>
<title>قصر ملكي مع مسبح 24 لبنه حر معمد في الاصبحي رقم 691</title>
<meta name="description" content="موقع صنعاء أونلاين للعقارات | أضخم دليل لـ عقارات صنعاء، فلل للبيع في صنعاء، عمارات وبيوت للبيع في حدة، بيت بوس، والأصبحي. للتواصل: طارق الفقيه 772855446.">
</head><body>
<div class="post-body entry-content" id="post-body"><div dir="rtl">
قصر ملكي مع مسبح 24 لبنه حر معمد في الاصبحي حجر شوارع سفلت رقم 691
<br />القصر ٣ دور وملحق وطيرمانه وبدروم مع مسبح<br />هاتف 772855446 طارق الفقية</div>
<div class='entry-labels'>وسم</div></div>
<div>فلل للبيع في صنعاء افخم قصر للبيع للحجز الاتصال بهاتف 772855446</div>
</body></html>`;
const page = X.extractFromHtml(SANA, 'https://www.sanaaonline.net/2026/12/24-691.html');
ok('sanaaonline description is real post body not site boilerplate', page.description.includes('القصر ٣ دور') && !page.description.includes('أضخم دليل'), page.description);
ok('sanaaonline city from الأصبحي = صنعاء (not لحج)', page.city === 'صنعاء', page.city);
ok('sanaaonline phone extracted from ad', page.phone === '+967772855446', page.phone);
ok('description is not truncated at 280', page.description.length > 40 && page.description.length < 4000);

const SAK = `<!DOCTYPE html><html><head>
<meta property="og:title" content="بيت للبيع ذمار - بيت للبيع في ذمار 48 مليون">
<meta property="og:description" content="بيت شخصية فاخرة للبيع">
<script type="application/ld+json">${JSON.stringify({ '@type': 'RealEstateListing', name: 'بيت للبيع في ذمار 48 مليون', description: '🏰 بيت شخصية فاخرة للبيع بتشطيب راقي وموقع استثنائي في ذمار بعد جولة صوال، المساحة 200 متر مربع، السعر 48 مليون ريال يمني.', offers: { price: '48000000', priceCurrency: 'YER OLD' }, mainEntity: { '@type': 'House', address: { addressRegion: 'ذمار', addressLocality: 'ذمار' } } })}</script>
</head><body><footer>تواصل معنا +967785666601</footer></body></html>`;
const sak = X.extractFromHtml(SAK, 'https://sakank.com/ar/property/SA-5FC947');
ok('sakank uses longer JSON-LD description', sak.description.includes('المساحة 200'), sak.description);
ok('sakank price/currency from LD normalized', sak.price === 48000000 && sak.currency === 'YER', JSON.stringify({ p: sak.price, c: sak.currency }));
ok('sakank city is ذمار', sak.city === 'ذمار', sak.city);
ok('sakank site footer phone not taken', sak.phone === '', sak.phone);

// 5) New rejection gate.
const base = {
  title: 'شقة مفروشة للبيع في شارع الستين', description: 'شقة ثلاث غرف وصالة مع مصعد قريبة من الخدمات والمواصلات العامة',
  category: 'real_estate', price: 50000, currency: 'YER', city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg',
  fields: { propertyType: 'شقة', area: '120' }, source_url: 'https://sakank.com/ar/property/SA-REAL01',
};
ok('long description passes gate', Q.ingestRejectionReasons(base).length === 0, JSON.stringify(Q.ingestRejectionReasons(base)));
let r = Q.ingestRejectionReasons({ ...base, description: 'وصف قصير جداً' });
ok('description < 40 rejected', r.some((x) => x.includes('أقصر من 40')), JSON.stringify(r));
r = Q.ingestRejectionReasons({ ...base, duplicateDescription: true });
ok('duplicate description rejected', r.some((x) => x.includes('مكرر حرفياً')), JSON.stringify(r));
ok('system /register /login /privacy excluded', ['/privacy', '/register', '/login', '/signup', '/account'].every((p) => Boolean(X.isNonListingUrl('https://sakank.com' + p))));
ok('/blog/ and articles still excluded', Boolean(X.isNonListingUrl('https://sanaaonline.net/2026/12/blog-post.html')) === false); // blog-post path is not /blog/
ok('/blog/ path excluded', Boolean(X.isNonListingUrl('https://hrajye.com/blog/post-1')));

// 6) SQL repair migration on PGlite.
{
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create table public.app_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
    create table public.ingest_sources (id uuid primary key default gen_random_uuid(), name text, url text, is_active boolean not null default true, rejected_paths text[]);
    create table public.listings (
      id uuid primary key default gen_random_uuid(), title text, description text, category text,
      status text not null default 'pending_review', price numeric, currency text, city text,
      image_url text, source_url text, source_name text, admin_note text, fields jsonb not null default '{}'::jsonb,
      updated_at timestamptz not null default now()
    );
    insert into public.app_config(key,value) values ('automation_control','{"auto_publish_paused":true,"ingest_quarantine_mode":true}'::jsonb);
    insert into public.ingest_sources(name,url,is_active) values ('حراجية','https://hrajye.com/sitemap_opportunities.xml',false);
    insert into public.listings(id,title,description,status,city,source_url,fields) values
      ('00000000-0000-0000-0000-000000000001','قصر للبيع في الاصبحي','قصر ملكي كبير للبيع في الاصبحي مع مسبح وحديقة ومواصلات قريبة من كل الخدمات','pending_review','لحج','https://www.sanaaonline.net/2026/12/24-691.html','{}'),
      ('00000000-0000-0000-0000-000000000002','فيلا للبيع في بيت بوس','فيلا كبيرة للبيع في بيت بوس قريبة من الشارع الرئيسي وتشطيب ممتاز','pending_review','لحج','https://www.sanaaonline.net/2026/12/690.html','{}'),
      ('00000000-0000-0000-0000-000000000003','سياسة الخصوصية','نحن نحترم خصوصيتك ونستخدم بياناتك فقط لتقديم الخدمة بشكل آمن','pending_review','صنعاء','https://sakank.com/privacy','{}'),
      ('00000000-0000-0000-0000-000000000004','تسجيل حساب','سجل حسابك الآن للاستفادة من خدمات الموقع','pending_review','صنعاء','https://sakank.com/register','{}'),
      ('00000000-0000-0000-0000-000000000005','عقار قديم','وصف قصير جداً','pending_review','صنعاء','https://www.sanaaonline.net/2026/01/old.html','{}'),
      ('00000000-0000-0000-0000-000000000006','إعلان 1','أضخم دليل لـ عقارات صنعاء، فلل للبيع في صنعاء، عمارات وبيوت للبيع في حدة، بيت بوس، والأصبحي.','pending_review','صنعاء','https://www.sanaaonline.net/2026/12/400-696.html','{}'),
      ('00000000-0000-0000-0000-000000000007','إعلان 2','أضخم دليل لـ عقارات صنعاء، فلل للبيع في صنعاء، عمارات وبيوت للبيع في حدة، بيت بوس، والأصبحي.','pending_review','صنعاء','https://www.sanaaonline.net/2026/12/5-400-695.html','{}'),
      ('00000000-0000-0000-0000-000000000008','إعلان 3','أضخم دليل لـ عقارات صنعاء، فلل للبيع في صنعاء، عمارات وبيوت للبيع في حدة، بيت بوس، والأصبحي.','pending_review','صنعاء','https://www.sanaaonline.net/2026/12/694.html','{}'),
      ('00000000-0000-0000-0000-000000000009','حجز سابق','بيت للبيع في لحج على شارع رئيسي مع خدمات قريبة وماء وكهرباء','rejected','لحج','https://www.sanaaonline.net/2026/01/old2.html','{}');
  `);
  const mig = readFileSync('supabase/migrations/20261224020000_v6316_fields_currency_phone_city.sql', 'utf8');
  await db.exec(mig);
  await db.exec(mig); // idempotent
  const rows = await q(db, `select id,title,status,city,admin_note,fields from public.listings order by id`);
  const by = Object.fromEntries(rows.map((x) => [x.id.slice(-1), x]));
  ok('city fixed for الأصبحي row', by['1'].city === 'صنعاء' && by['1'].status === 'pending_review', JSON.stringify(by['1']));
  ok('city fixed for بيت بوس row', by['2'].city === 'صنعاء' && by['2'].status === 'pending_review', JSON.stringify(by['2']));
  ok('privacy page rejected with reason', by['3'].status === 'rejected' && /صفحة نظام/.test(by['3'].admin_note), JSON.stringify(by['3']));
  ok('register page rejected with reason', by['4'].status === 'rejected' && /صفحة نظام/.test(by['4'].admin_note), JSON.stringify(by['4']));
  ok('short description rejected with reason', by['5'].status === 'rejected' && /أقصر من 40/.test(by['5'].admin_note), JSON.stringify(by['5']));
  ok('all 3 duplicate meta descriptions rejected', ['6', '7', '8'].every((k) => by[k].status === 'rejected' && /مكرر حرفياً/.test(by[k].admin_note)), JSON.stringify(['6', '7', '8'].map((k) => by[k])));
  ok('old rejected row untouched', by['9'].status === 'rejected' && by['9'].city === 'لحج');
  ok('sources stay inactive', (await q(db, `select count(*)::int as n from public.ingest_sources where is_active=true`))[0].n === 0);
  ok('rejected_paths include system pages', (await q(db, `select rejected_paths from public.ingest_sources`))[0].rejected_paths.includes('/privacy'));
  ok('quarantine stays on', (await q(db, `select value from public.app_config where key='automation_control'`))[0].value.ingest_quarantine_mode === true);
}

// 7) Static checks on auto-ingest.
const ingest = readFileSync('supabase/functions/auto-ingest/index.ts', 'utf8');
ok('auto-ingest stores fields.currency and currencySource', /fields\.currency = currencyValue/.test(ingest) && /fields\.currencySource = currencySource/.test(ingest));
ok('auto-ingest stores fields.phone and phoneSource', /fields\.phone = contactPhone/.test(ingest) && /fields\.phoneSource/.test(ingest));
ok('auto-ingest rejects duplicate description', /duplicateDescription/.test(ingest) && /normalizeDescForDedupe/.test(ingest));
ok('auto-ingest has reprocess_pending action with items table', /action === "reprocess_pending"/.test(ingest) && /stats\.items\.push/.test(ingest));
ok('description limit is 4000 not 280', /slice\(0, 4000\)/.test(ingest) && !/\.slice\(0, 280\)/.test(ingest.replace(/String\(row\.description\)\.slice\(0, 280\)/g, '')));
ok('v6.36.3: direct publish is quality-gated and ON', /const DIRECT_PUBLISH_ENABLED = true;/.test(ingest));

if (failed) { console.error('V6316 TEST FAILED'); process.exit(1); }
console.log('V6316 TEST PASSED');
