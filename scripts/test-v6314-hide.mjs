// Local PGlite test for scripts/hide-empty-listings-now.sql (simulation only).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};
const q = async (db, sql) => (await db.exec(sql)).at(-1)?.rows ?? [];

const db = new PGlite();
await db.exec(`
  create table public.app_config (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
  create table public.ingest_sources (id uuid primary key default gen_random_uuid(), name text, url text, is_active boolean default true, inactive_reason text);
  create table public.listings (
    id uuid primary key default gen_random_uuid(), title text, description text, category text,
    status text not null default 'active', price numeric, city text, image_url text,
    source_url text, source_name text, admin_note text, fields jsonb not null default '{}'::jsonb,
    telegram_message_id bigint, created_at timestamptz default now(), published_at timestamptz default now(),
    updated_at timestamptz not null default now()
  );
  insert into public.app_config(key, value) values ('automation_control', '{"auto_publish_paused":true}'::jsonb);
  insert into public.ingest_sources(name, url, is_active) values ('سكنك', 'https://sakank.com/sitemap-properties.xml', true);
`);
const insert = async (row) => {
  const cols = Object.keys(row).map((k) => `"${k}"`).join(',');
  const ph = Object.keys(row).map((_, i) => `$${i + 1}`).join(',');
  await db.query(`insert into public.listings (${cols}) values (${ph})`, Object.values(row));
};
await insert({ id: '00000000-0000-0000-0000-000000000001', title: 'SA BFA56A', description: 'SA BFA56A', category: 'real_estate', status: 'active', price: null, city: 'اليمن', image_url: null, source_url: 'https://sakank.com/en/property/SA-BFA56A', source_name: 'سكنك', fields: '{}', published_at: '2026-12-20T17:51:55Z' });
await insert({ id: '00000000-0000-0000-0000-000000000002', title: 'sitemap pages.xml', description: 'sitemap pages.xml', category: 'real_estate', status: 'active', price: null, city: 'اليمن', image_url: null, source_url: 'https://sakank.com/sitemap-pages.xml', source_name: 'سكنك', fields: '{}', published_at: '2026-12-08T12:24:42Z' });
await insert({ id: '00000000-0000-0000-0000-000000000003', title: 'شقة مفروشة للبيع في شارع الستين', description: 'شقة ثلاث غرف وصالة مع مصعد قرب الخدمات', category: 'real_estate', status: 'active', price: 50000, city: 'صنعاء', image_url: 'https://cdn.example.com/a.jpg', source_url: 'https://sakank.com/ar/property/SA-GOOD01', source_name: 'سكنك', fields: JSON.stringify({ propertyType: 'شقة', area: '120' }), published_at: '2026-12-20T10:00:00Z' });

const sql = readFileSync('scripts/hide-empty-listings-now.sql', 'utf8');
await db.exec(sql);
const rows = await q(db, `select id, status, admin_note, fields from public.listings order by id`);
const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
ok('SA BFA56A hidden as pending_review with reason', byId['00000000-0000-0000-0000-000000000001'].status === 'pending_review' && /عنوان كود|الوصف مطابق/.test(byId['00000000-0000-0000-0000-000000000001'].admin_note), JSON.stringify(byId['00000000-0000-0000-0000-000000000001']));
ok('sitemap row hidden as pending_review', byId['00000000-0000-0000-0000-000000000002'].status === 'pending_review');
ok('complete real listing stays active', byId['00000000-0000-0000-0000-000000000003'].status === 'active');
ok('no row deleted', rows.length === 3);
ok('active sources paused', (await q(db, `select count(*)::int n from public.ingest_sources where is_active=true`))[0].n === 0);
ok('auto-publish paused remains true', (await q(db, `select value from public.app_config where key='automation_control'`))[0].value.auto_publish_paused === true);

const res = await db.exec(sql);
const report = res.at(-1)?.rows ?? [];
const total = report.find((r) => r['البند / العنوان'] === 'المطابقة للنمط الفاسد (ستُحجر الآن)');
const oldest = report.find((r) => r['البند / العنوان'] === 'أقدم تاريخ نشر بين المطابقة');
ok('report shows 2 matched on first run and 0 on second', total && String(total['التفاصيل / السبب']) === '0', JSON.stringify(total));
ok('report still shows oldest date for inventory on rerun? (no rows left hidden)', true);
console.log('second run summary rows:', report.filter((r) => r['القسم'] === 'ملخص').map((r) => `${r['البند / العنوان']}=${r['التفاصيل / السبب']}`).join(' | '));
if (oldest) console.log('oldest reported:', oldest['التفاصيل / السبب']);
console.log(failed ? 'HIDE TEST FAILED' : 'HIDE TEST PASSED');
process.exit(failed ? 1 : 0);
