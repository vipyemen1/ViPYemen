// Local DB test for v6.31.0 integrated system using PGlite (simulation, not production).
// Covers: migration applies twice, lifecycle triggers (user submit -> admin
// notification; approve -> user notification + ONE telegram job; reject ->
// user notification), atomic queue claim / retry / dead-letter, audit triggers,
// notifications RLS (own vs other), system_health() shape.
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
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public, auth to anon, authenticated, service_role;
create table public.profiles (id uuid primary key default gen_random_uuid(), email text, role text default 'user', status text default 'active', created_at timestamptz default now());
create table public.listings (
  id uuid primary key default gen_random_uuid(), title text, description text, category text, status text,
  origin text default 'auto_ingest', source_url text, source_name text, city text, admin_note text,
  user_id uuid, contact_name text, contact_phone text, price numeric, published_at timestamptz,
  expires_at timestamptz, archived_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.offers (id uuid primary key default gen_random_uuid(), title text, status text default 'draft', created_at timestamptz default now());
create table public.ads (id uuid primary key default gen_random_uuid(), title text, message text, link text, status text default 'draft', priority int, starts_at timestamptz, ends_at timestamptz, created_at timestamptz default now());
create table public.notifications (
  id uuid primary key default gen_random_uuid(), title text not null, message text not null default '',
  category text not null default 'general', target_type text not null default 'all',
  target_user_id uuid, payload jsonb not null default '{}'::jsonb, created_by uuid,
  status text not null default 'sent', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.requests (id uuid primary key default gen_random_uuid(), title text, status text default 'pending', created_at timestamptz default now());
create table public.operations (id uuid primary key default gen_random_uuid(), title text, status text default 'pending', created_at timestamptz default now());
create table public.contracts (id uuid primary key default gen_random_uuid(), title text, status text default 'draft', created_at timestamptz default now());
create table public.email_campaigns (id uuid primary key default gen_random_uuid(), subject text, status text default 'draft', created_at timestamptz default now());
create table public.app_config (key text primary key, value jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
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

const m6309 = readFileSync('supabase/migrations/20261221000000_v6309_ingest_pipeline.sql', 'utf8')
  .replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');
const m6310 = readFileSync('supabase/migrations/20261221020000_v6310_channel_anonymity.sql', 'utf8')
  .replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');
const m6311 = readFileSync('supabase/migrations/20261222000000_v6311_integrated_system.sql', 'utf8')
  .replace('create extension if not exists pgcrypto;', '-- pgcrypto omitted in PGlite');

await db.exec(m6309);
await db.exec(m6310);
await db.exec(m6311);
await db.exec(m6311); // idempotent
ok('v6.31.0 migration applies twice without error', true);

// --- setup actors (triggers use auth.uid() for audit) -----------------------
await db.exec(`
insert into public.profiles (id, email, role, status) values
 ('11111111-1111-1111-1111-111111111111','admin@vip.test','admin','active'),
 ('22222222-2222-2222-2222-222222222222','user@vip.test','user','active');
`);

// --- user submits listing (pending_review) as anon role ---------------------
const listingId = '44444444-4444-4444-4444-444444444444';
await db.exec(`set role anon; set request.jwt.claim.sub = '';`);
await db.exec(`insert into public.listings (id,title,description,category,status,origin,user_id,contact_name,contact_phone,city,source_url,source_name)
values ('${listingId}','مطلوب مهندس','وصف','jobs','pending_review','user','22222222-2222-2222-2222-222222222222','أحمد','777000111','صنعاء','https://example.com/e2e','test')`);
ok('user submit succeeds as anon', true);

const pendingNotif = await q(`select * from public.notifications where payload->>'listing_id'='${listingId}' and payload->>'kind'='listing_pending'`);
ok('trigger: admin notification created for new pending listing', pendingNotif.length === 1 && pendingNotif[0].title.includes('بانتظار المراجعة'), JSON.stringify(pendingNotif[0] || {}));
await db.exec(`reset role`);
const jobsAfterInsert = await q(`select * from public.system_jobs`);
ok('trigger: no telegram job created for pending listing', jobsAfterInsert.length === 0);

await db.exec(`set role anon; set request.jwt.claim.sub = '';`);
const anonListing = await q(`select id from public.listings where id='${listingId}'`);
ok('RLS: pending listing hidden from anon', anonListing.length === 0);

// --- admin approves --------------------------------------------------------
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';`);
const reviewList = await q(`select id from public.listings where id='${listingId}' and status='pending_review'`);
ok('admin sees pending listing in review queue', reviewList.length === 1);
await db.exec(`update public.listings set status='active', published_at=now(), expires_at=now()+interval '30 days' where id='${listingId}'`);

const pubNotifs = await q(`select * from public.notifications where payload->>'listing_id'='${listingId}' and payload->>'kind'='listing_published'`);
ok('trigger: approve creates ONE publish notification', pubNotifs.length === 1 && pubNotifs[0].title === 'تم نشر إعلانك', JSON.stringify(pubNotifs));

let jobRows = await q(`select * from public.system_jobs where job_type='telegram_publish'`);
ok('trigger: approve enqueues ONE telegram_publish job', jobRows.length === 1 && jobRows[0].status === 'pending' && jobRows[0].payload.listing_id === listingId, JSON.stringify(jobRows));

// approve again / touch status -> no duplicate notification or job
await db.exec(`update public.listings set admin_note='ok' where id='${listingId}'`);
await db.exec(`update public.listings set status='active' where id='${listingId}'`);
const dupNotifs = await q(`select id from public.notifications where payload->>'listing_id'='${listingId}' and payload->>'kind'='listing_published'`);
const dupJobs = await q(`select id from public.system_jobs`);
ok('idempotent: no duplicate publish notification or job on re-save', dupNotifs.length === 1 && dupJobs.length === 1);

// --- public sees accepted listing + notification ---------------------------
await db.exec(`reset role; set role anon; set request.jwt.claim.sub='';`);
const pubListing = await q(`select id from public.listings where id='${listingId}'`);
ok('RLS: accepted listing visible to anon/user', pubListing.length === 1);
const anonNotifs = await q(`select title from public.notifications where payload->>'listing_id'='${listingId}' and payload->>'kind'='listing_published'`);
ok('RLS: public notification readable by anon', anonNotifs.length === 1);
await db.exec(`reset role; insert into public.notifications(title,message,target_type,target_user_id) values ('خاص','رسالة لمستخدم آخر','user','22222222-2222-2222-2222-222222222222');`);
await db.exec(`set role anon; set request.jwt.claim.sub='';`);
const privateForAnon = await q(`select id from public.notifications where title='خاص'`);
ok('RLS: user-targeted notification hidden from anon', privateForAnon.length === 0);
await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';`);
const privateForOwner = await q(`select id from public.notifications where title='خاص'`);
ok('RLS: user-targeted notification visible to its owner', privateForOwner.length === 1);
await db.exec(`reset role`);

// --- reject flow -> user notification --------------------------------------
const rejectedId = '55555555-5555-5555-5555-555555555555';
await db.exec(`insert into public.listings (id,title,category,status,origin,user_id,source_url) values ('${rejectedId}','إعلان مرفوض','jobs','pending_review','user','22222222-2222-2222-2222-222222222222','https://example.com/rej')`);
await db.exec(`update public.listings set status='rejected', admin_note='مخالف للشروط' where id='${rejectedId}'`);
const rejNotif = await q(`select * from public.notifications where payload->>'listing_id'='${rejectedId}' and payload->>'kind'='listing_rejected'`);
ok('trigger: reject creates user notification with reason', rejNotif.length === 1 && rejNotif[0].message.includes('مخالف') && rejNotif[0].target_user_id === '22222222-2222-2222-2222-222222222222', JSON.stringify(rejNotif[0] || {}));

// --- queue: claim / complete / retry / dead-letter --------------------------
const claim1 = await q(`select * from public.claim_system_jobs(10, 'test-worker')`);
ok('claim: worker gets the pending job exactly once (status running, attempts=1)', claim1.length === 1 && claim1[0].status === 'running' && claim1[0].attempts === 1, JSON.stringify(claim1));
const jobId = claim1[0].id;
const claim2 = await q(`select * from public.claim_system_jobs(10, 'test-worker-2')`);
ok('claim: second worker gets nothing (no double processing)', claim2.length === 0);

// failure 1 -> pending with backoff
const f1 = (await q(`select public.fail_system_job('${jobId}', 'chat not found') as r`))[0].r;
let j1 = (await q(`select * from public.system_jobs where id='${jobId}'`))[0];
ok('retry: failure 1 returns job to pending with last_error and backoff', f1.status === 'pending' && j1.status === 'pending' && j1.last_error === 'chat not found' && new Date(j1.run_at).getTime() > Date.now(), JSON.stringify(f1));

// force due, claim again, fail until max_attempts (5)
let statuses = [];
for (let i = 2; i <= 5; i += 1) {
  await db.exec(`update public.system_jobs set run_at = now() - interval '1 minute' where id='${jobId}'`);
  const c = await q(`select * from public.claim_system_jobs(10, 'w${i}')`);
  if (!c.length) { statuses.push('no-claim'); break; }
  const f = (await q(`select public.fail_system_job('${jobId}', 'err ${i}') as r`))[0].r;
  statuses.push(f.status);
}
j1 = (await q(`select * from public.system_jobs where id='${jobId}'`))[0];
ok('dead-letter: after 5 attempts job is failed (no infinite retry)', j1.status === 'failed' && j1.attempts === 5 && statuses.includes('failed'), JSON.stringify({ statuses, job: j1 }));

// success path on a new job: complete
const job2 = (await q(`select public.enqueue_system_job('telegram_publish', '{"listing_id":"abc"}'::jsonb, 'telegram:listing:abc') as id`))[0].id;
const enqDup = (await q(`select public.enqueue_system_job('telegram_publish', '{"listing_id":"abc"}'::jsonb, 'telegram:listing:abc') as id`))[0].id;
ok('dedupe: enqueue with same dedupe_key returns the same job', job2 === enqDup);
const c2 = await q(`select * from public.claim_system_jobs(10, 'w-ok')`);
await db.exec(`select public.complete_system_job('${c2[0].id}', '{"message_id": 99}'::jsonb)`);
const j2 = (await q(`select * from public.system_jobs where id='${c2[0].id}'`))[0];
ok('complete: job marked done with result', j2.status === 'done' && j2.result.message_id === 99);
const c3 = await q(`select * from public.claim_system_jobs(10, 'w-none')`);
ok('claim: done job is not claimed again', c3.length === 0);

// --- audit triggers ---------------------------------------------------------
const auditRows = await q(`select action, entity_type, details from public.admin_audit_logs where entity_type='listings' order by id`);
ok('audit: listing submit + approve + reject are logged', auditRows.length >= 3 && auditRows.some((r) => r.action === 'listings.update' && r.details.new_status === 'active') && auditRows.some((r) => r.action === 'listings.insert'), JSON.stringify(auditRows.slice(0, 4)));
await db.exec(`insert into public.app_config(key, value) values ('live_notices', '[]'::jsonb)`);
const auditCfg = await q(`select action, entity_id from public.admin_audit_logs where entity_type='app_config'`);
ok('audit: app_config change is logged', auditCfg.length >= 1, JSON.stringify(auditCfg));

// --- automation run log + cleanup rpc --------------------------------------
await db.exec(`set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';`);
const cleanupRes = (await q(`select public.run_cleanup_now() as r`))[0].r;
ok('run_cleanup_now works for admin and logs a run', cleanupRes.ok === true && cleanupRes.result.ran_at !== undefined, JSON.stringify(cleanupRes));
ok('automation_runs has a cleanup row', (await q(`select id from public.automation_runs where run_type='cleanup'`)).length === 1);
await db.exec(`reset role; set role service_role;`);
await db.exec(`select public.record_automation_run('auto_ingest','ok','{"inserted":3}'::jsonb,null,now())`);
await db.exec(`set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';`);

// --- system_health shape ----------------------------------------------------
await db.exec(`insert into public.ingest_sources(name,url,category,type,is_active,fail_count,last_status,last_run_at) values ('مصدر ناجح','https://ok.test/rss','jobs','rss',true,0,'ok',now()), ('مصدر فاشل','https://bad.test/rss','jobs','rss',true,3,'feed_http_500',now())`);
await db.exec(`insert into public.app_config(key, value) values ('telegram_channel','{"chat_id":"-100441201882","title":"ViP Yemen"}'::jsonb),('telegram_health','{"last_success":{"at":"2026-12-20T10:00:00Z","message_id":5},"last_error":{"at":"2026-12-19T10:00:00Z","text":"old"}}'::jsonb)`);
const health = (await q(`select public.system_health() as h`))[0].h;
const comps = Object.fromEntries((health.components || []).map((c) => [c.key, c]));
ok('health: has all components (db, realtime, telegram, sources, automation)', ['database', 'realtime', 'telegram', 'sources', 'automation'].every((k) => comps[k]), JSON.stringify(Object.keys(comps)));
ok('health: database green', comps.database?.status === 'green');
ok('health: telegram green because last success is newer than last error', comps.telegram?.status === 'green', JSON.stringify(comps.telegram));
ok('health: failing source turns sources red', comps.sources?.status === 'red' && health.sources.failing === 1, JSON.stringify(comps.sources));
ok('health: failed job turns automation red and appears in failed_jobs', comps.automation?.status === 'red' && health.failed_jobs.length >= 1);
ok('health: runs include auto_ingest and cleanup', !!health.runs.auto_ingest && !!health.runs.cleanup);
ok('health: errors feed includes source + queue + telegram', (health.errors || []).some((e) => e.source === 'sources') && (health.errors || []).some((e) => e.source === 'queue'));
ok('health: audit list non-empty', Array.isArray(health.audit) && health.audit.length >= 1);

// last error newer than success -> telegram red
await db.exec(`reset role; update public.app_config set value='{"last_success":{"at":"2026-12-18T10:00:00Z","message_id":5},"last_error":{"at":"2026-12-20T12:00:00Z","text":"chat not found"}}'::jsonb where key='telegram_health'`);
const health2 = (await q(`select public.system_health() as h`))[0].h;
ok('health: newer telegram error turns telegram red', health2.components.find((c) => c.key === 'telegram').status === 'red', JSON.stringify(health2.components));

// non-admin cannot run cleanup or read health
await db.exec(`set role authenticated; set request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';`);
let blocked = false;
try { await db.exec(`select public.run_cleanup_now()`); } catch { blocked = true; }
ok('security: non-admin run_cleanup_now is rejected', blocked);
await db.exec(`reset role`);

console.log(failed ? 'DB TEST v6.31.0 FAILED' : 'DB TEST v6.31.0 PASSED');
process.exit(failed);
