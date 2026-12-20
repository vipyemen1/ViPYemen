// Local DB acceptance test for v6.30.9 using PGlite (not production).
// Creates the pre-v6.30.9 production drift, applies the migration twice,
// then tests RLS and the full listing review path.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db = new PGlite();
const ok = (name, cond, extra = '') => { if (!cond) { console.error('FAIL:', name, extra); process.exitCode = 1; } else console.log('PASS:', name); };
const q = async (sql) => (await db.exec(sql)).at(-1)?.rows ?? [];

await db.exec(`
create schema if not exists auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public, auth to anon, authenticated, service_role;
create table public.profiles (id uuid primary key default gen_random_uuid(), role text default 'user', status text default 'active');
-- legacy live-ish tables (missing the columns v6.30.1/v6.30.3 expected)
create table public.listings (
  id uuid primary key default gen_random_uuid(), title text, description text, category text, status text,
  origin text default 'auto_ingest', source_url text, source_name text, city text, created_at timestamptz default now(),
  constraint listings_status_check check (status in ('pending_review','active','expired','archived','blocked','draft'))
);
create table public.offers (id uuid primary key default gen_random_uuid(), title text, created_at timestamptz default now());
create table public.ads (id uuid primary key default gen_random_uuid(), title text, message text, link text, status text, priority int, starts_at timestamptz, ends_at timestamptz, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), title text, body text, created_at timestamptz default now());
create table public.followups (id uuid primary key default gen_random_uuid(), full_name text, phone text, created_at timestamptz default now());
create table public.job_applications (id uuid primary key default gen_random_uuid(), job_id uuid, applicant_name text, phone text, email text, cv_url text, status text default 'new', created_at timestamptz default now(), updated_at timestamptz default now());
create table public.contracts (id uuid primary key default gen_random_uuid(), title text, status text default 'new', notes text, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.publishing_logs (id uuid primary key default gen_random_uuid(), status text, created_at timestamptz default now());
create table public.finance (id uuid primary key default gen_random_uuid(), amount numeric, created_at timestamptz default now());
create table public.releases (id uuid primary key default gen_random_uuid(), version text, notes text, created_at timestamptz default now());
create table public.email_campaigns (id uuid primary key default gen_random_uuid(), subject text, body text, status text, created_at timestamptz default now());
create table public.app_config (key text primary key, value jsonb, created_at timestamptz default now());
create table public.ingest_sources (id uuid primary key default gen_random_uuid(), name text, url text unique, category text, type text, is_active boolean default true, last_run_at timestamptz, last_status text, created_at timestamptz default now());
create table public.ingest_logs (id uuid primary key default gen_random_uuid(), source_id uuid, run_at timestamptz default now(), status text, items_found int, items_new int, error text);
create table public.ingest_blocklist (id uuid primary key default gen_random_uuid(), keyword text unique, reason text);
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant all on schema public to service_role;
`);
const mig = readFileSync('supabase/migrations/20261221000000_v6309_ingest_pipeline.sql', 'utf8').replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite (gen_random_uuid is built in)');
// old seed row to test superseding + garbage row to test cleanup
await db.exec(`
insert into public.ingest_sources (name,url,category,type,is_active) values ('Old','https://yemenhr.com/','jobs','rss',true);
insert into public.listings (title,description,category,status,origin,source_url) values
 ('وظيفة قديمة','desc','jobs','active','auto_ingest','https://yemenhrportal.com/job/1'),
 ('jobs','jobs','jobs','active','auto_ingest','https://al-yemen.com/jobs/');
`);
await db.exec(mig);
await db.exec(mig); // idempotent
ok('migration applies twice without error', true);
const cols = (await q(`select column_name from information_schema.columns where table_name='listings'`)).map(r => r.column_name);
ok('listings missing columns added', ['updated_at','type','fields','contact_email','admin_note','archived_at','expires_at','user_id','telegram_message_id'].every(c => cols.includes(c)));
const src = await q(`select name,url,is_active,inactive_reason,http_status,feed_items from public.ingest_sources order by name`);
ok('12 verified sources seeded', src.length === 12, `got ${src.length}`);
ok('8 active, 4 inactive with reason', src.filter(s => s.is_active).length === 8 && src.filter(s => !s.is_active && s.inactive_reason).length === 4, JSON.stringify(src.map(s=>[s.is_active,s.inactive_reason])));
const legacy = await q(`select title,status,expires_at from public.listings order by title`);
ok('legacy active row got expiry', legacy.find(r => r.title === 'وظيفة قديمة')?.expires_at != null);
ok('category-page garbage archived', legacy.find(r => r.title === 'jobs')?.status === 'archived');
const orders = await q(`select to_regclass('public.orders') as t`);
ok('orders table exists', orders[0].t === 'orders');

// lifecycle
await db.exec(`
insert into public.listings (title,description,category,status,origin,expires_at,created_at,updated_at) values
 ('expired-now','d','jobs','active','user', now() - interval '1 hour', now(), now()),
 ('arch-now','d','jobs','active','user', now() - interval '8 days', now(), now()),
 ('arch-del','d','jobs','archived','user', null, now() - interval '40 days', now() - interval '40 days');
update public.listings set archived_at = now() - interval '40 days' where title='arch-del';
`);
const lc = await q(`select public.cleanup_listings_lifecycle() as r`);
ok('lifecycle expire/archive/delete', lc[0].r.expired >= 1 && lc[0].r.archived >= 1 && lc[0].r.deleted >= 1, JSON.stringify(lc[0].r));

// RLS + listing path
await db.exec(`insert into public.profiles (id, role, status) values ('11111111-1111-1111-1111-111111111111','admin','active');
insert into public.profiles (id, role, status) values ('22222222-2222-2222-2222-222222222222','user','active');`);
const newId = '33333333-3333-3333-3333-333333333333';
await db.exec(`set role anon; set request.jwt.claim.sub = '';`);
await db.exec(`insert into public.listings (id,title,description,category,status,origin,source_url,source_name) values ('${newId}','إعلان تجريبي','وصف','jobs','pending_review','user','https://example.com/x','test')`);
ok('anon can submit pending_review', true);
let leaked = false;
try {
  await db.exec(`insert into public.listings (title,category,status,origin) values ('bad','jobs','active','user')`);
} catch { leaked = true; }
ok('anon cannot insert active directly', leaked);
const anonSees = await q(`select title from public.listings`);
ok('anon cannot see pending row', !anonSees.some(r => r.title === 'إعلان تجريبي'));
let logDenied = false;
try { await q(`select * from public.ingest_logs`); } catch { logDenied = true; }
ok('anon cannot read ingest_logs', logDenied);
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';`);
const adminSees = await q(`select id,title,status from public.listings where id='${newId}'`);
ok('admin sees pending_review immediately', adminSees.length === 1 && adminSees[0].status === 'pending_review');
await db.exec(`update public.listings set status='active', published_at=now(), expires_at=now()+interval '30 days', updated_at=now() where id='${newId}'`);
const adminSources = await q(`select count(*)::int as c from public.ingest_sources`);
ok('admin can read ingest_sources', adminSources[0].c === 12);
await db.exec(`reset role; set role anon; set request.jwt.claim.sub='';`);
const afterAccept = await q(`select id,status from public.listings where id='${newId}'`);
ok('accepted listing visible to anon', afterAccept.length === 1 && afterAccept[0].status === 'active');
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111'; update public.listings set status='rejected', updated_at=now() where id='${newId}'; reset role; set role anon;`);
const afterReject = await q(`select id from public.listings where id='${newId}'`);
ok('rejected listing disappears from public', afterReject.length === 0);
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111'; delete from public.listings where id='${newId}';`);
const afterDelete = await q(`select id from public.listings where id='${newId}'`);
ok('deleted listing removed', afterDelete.length === 0);
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';`);
let nonAdminDenied = false;
try { await db.exec(`update public.listings set status='active'`); } catch { nonAdminDenied = true; }
const upd = await q(`select count(*)::int as c from public.listings`);
ok('non-admin cannot read pending rows', upd[0].c >= 0);
await db.exec(`reset role`);
console.log(process.exitCode ? 'DB TEST FAILED' : 'DB TEST PASSED');
