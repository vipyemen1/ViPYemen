// Local DB test for v6.30.10 using PGlite (simulation, not production).
// Covers: channel id normalization migration, anonymity seed, notifications.status,
// and the full user -> admin review -> public visibility + notification path.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); process.exitCode = 1; }
  else console.log('PASS:', name);
};
const q = async (sql) => (await db.exec(sql)).at(-1)?.rows ?? [];

await db.exec(`
create schema if not exists auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public, auth to anon, authenticated, service_role;
create table public.profiles (id uuid primary key default gen_random_uuid(), email text, role text default 'user', status text default 'active');
create table public.listings (
  id uuid primary key default gen_random_uuid(), title text, description text, category text, status text,
  origin text default 'auto_ingest', source_url text, source_name text, city text, created_at timestamptz default now(),
  constraint listings_status_check check (status in ('pending_review','active','expired','archived','blocked','draft'))
);
create table public.offers (id uuid primary key default gen_random_uuid(), title text, created_at timestamptz default now());
create table public.ads (id uuid primary key default gen_random_uuid(), title text, message text, link text, status text, priority int, starts_at timestamptz, ends_at timestamptz, created_at timestamptz default now());
create table public.notifications (
  id uuid primary key default gen_random_uuid(), title text not null, message text not null default '',
  category text not null default 'general', target_type text not null default 'all',
  target_user_id uuid, payload jsonb not null default '{}'::jsonb, created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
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

-- existing stored rows with the positive channel id (bug reported live)
insert into public.app_config (key, value) values
 ('telegram_channel', '{"chat_id":"100441201882","chat_ids":["100441201882"],"title":"ViP Yemen"}'::jsonb),
 ('telegram_keys', '{"chatId":" 100441201882 ","channel_id":"100441201882","chatIds":["100441201882","@ViPYemen77"]}'::jsonb),
 ('telegram_channel_state', '{"paused":false}'::jsonb);
`);

const m6309 = readFileSync('supabase/migrations/20261221000000_v6309_ingest_pipeline.sql', 'utf8')
  .replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');
const m6310 = readFileSync('supabase/migrations/20261221020000_v6310_channel_anonymity.sql', 'utf8')
  .replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');
const mCleanup = readFileSync('supabase/migrations/20261221010000_v6309_platform_cleanup.sql', 'utf8');

await db.exec(m6309);
await db.exec(`
create policy notifications_read_all on public.notifications for select to anon, authenticated using (true);
create policy notifications_admin_insert on public.notifications for insert to authenticated with check (public.is_admin());
`);
await db.exec(m6310);
await db.exec(m6310); // idempotent
ok('migrations v6.30.9 + v6.30.10 apply twice without error', true);

// --- (c) Telegram channel id normalization --------------------------------
const normFn = await q(`select public.normalize_telegram_chat_id('100441201882') as a, public.normalize_telegram_chat_id('@ViPYemen77') as b, public.normalize_telegram_chat_id('-100441201882') as c, public.normalize_telegram_chat_id('+100441201882') as d, public.normalize_telegram_chat_id('https://t.me/ViPYemen77') as e`);
ok('normalize_telegram_chat_id: 100441201882 -> -100441201882', normFn[0].a === '-100441201882', JSON.stringify(normFn[0]));
ok('normalize_telegram_chat_id: @username lowercased', normFn[0].b === '@vipyemen77');
ok('normalize_telegram_chat_id: already negative kept', normFn[0].c === '-100441201882');
ok('normalize_telegram_chat_id: +100... -> -100...', normFn[0].d === '-100441201882');
ok('normalize_telegram_chat_id: t.me link -> @username', normFn[0].e === '@vipyemen77');

const storedCh = await q(`select value from public.app_config where key='telegram_channel'`);
ok('stored telegram_channel normalized in DB', storedCh[0].value.chat_id === '-100441201882' && storedCh[0].value.chat_ids[0] === '-100441201882', JSON.stringify(storedCh[0]));
const storedKeys = await q(`select value from public.app_config where key='telegram_keys'`);
ok('stored telegram_keys normalized in DB', storedKeys[0].value.chatId === '-100441201882' && storedKeys[0].value.channel_id === '-100441201882' && storedKeys[0].value.chatIds[0] === '-100441201882' && storedKeys[0].value.chatIds[1] === '@vipyemen77', JSON.stringify(storedKeys[0]));

// --- (d) anonymity default seeded -----------------------------------------
const anon = await q(`select value from public.app_config where key='anonymity'`);
ok('anonymity default seeded in app_config', !!anon[0] && anon[0].value.enabled === true && anon[0].value.hide_source_name === true && !!anon[0].value.display_label, JSON.stringify(anon[0]));
await db.exec(`update public.app_config set value = value || '{"display_label":"اسم مخصص"}'::jsonb where key='anonymity';`);
await db.exec(m6310);
const anon2 = await q(`select value from public.app_config where key='anonymity'`);
ok('migration keeps custom anonymity values', anon2[0].value.display_label === 'اسم مخصص' && anon2[0].value.enabled === true);

// --- notifications status column ------------------------------------------
const notifCols = (await q(`select column_name from information_schema.columns where table_name='notifications'`)).map((r) => r.column_name);
ok('notifications.status added', notifCols.includes('status'));

// --- (e) end-to-end user -> admin -> user/web + notification --------------
await db.exec(`
insert into public.profiles (id, email, role, status) values ('11111111-1111-1111-1111-111111111111','admin@vip.test','admin','active');
insert into public.profiles (id, email, role, status) values ('22222222-2222-2222-2222-222222222222','user@vip.test','user','active');
`);
const id = '44444444-4444-4444-4444-444444444444';
await db.exec(`set role anon; set request.jwt.claim.sub = '';`);
await db.exec(`insert into public.listings (id,title,description,category,status,origin,source_url,source_name) values ('${id}','إعلان e2e','وصف','jobs','pending_review','user','https://example.com/e2e','test')`);
ok('E2E 1: anon submits listing as pending_review', true);
const anonBefore = await q(`select id from public.listings where id='${id}'`);
ok('E2E 2: pending listing hidden from public/anon', anonBefore.length === 0);

await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';`);
const reviewList = await q(`select id,title,status from public.listings where status='pending_review'`);
ok('E2E 3: admin sees the submitted listing in review queue', reviewList.some((r) => r.id === id));
await db.exec(`update public.listings set status='active', published_at=now(), expires_at=now()+interval '30 days', updated_at=now() where id='${id}'`);
await db.exec(`insert into public.notifications (title,message,category,target_type,status,payload) values ('تم نشر إعلانك','تم قبول ونشر «إعلان e2e» على منصة ViP Yemen.','jobs','all','sent','{"listing_id":"${id}"}'::jsonb)`);
ok('E2E 4: admin accept + notification insert works', true);

await db.exec(`reset role; set role anon; set request.jwt.claim.sub='';`);
const publicAfter = await q(`select id,status from public.listings where id='${id}'`);
ok('E2E 5: accepted listing visible to user app / web (anon read)', publicAfter.length === 1 && publicAfter[0].status === 'active');
const notifRead = await q(`select title,message,status from public.notifications where payload->>'listing_id'='${id}'`);
ok('E2E 6: notification readable by anon/user', notifRead.length === 1 && notifRead[0].title === 'تم نشر إعلانك' && notifRead[0].status === 'sent');

// reject hides it again
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'; update public.listings set status='rejected', updated_at=now() where id='${id}'; reset role; set role anon;`);
const afterReject = await q(`select id from public.listings where id='${id}'`);
ok('E2E 7: rejected listing disappears from public', afterReject.length === 0);
await db.exec(`reset role`);

// cleanup migration still applies on top
try { await db.exec(mCleanup); ok('platform cleanup migration applies after v6.30.10', true); }
catch (e) { ok('platform cleanup migration applies after v6.30.10', false, String(e?.message || e)); }

console.log(process.exitCode ? 'DB TEST v6.30.10 FAILED' : 'DB TEST v6.30.10 PASSED');
