-- Read-only live verification. Run in Supabase SQL Editor (no writes, no DDL).
-- Use it after applying 20261230000000_v6409 and 20261231000000_v6410, and
-- once before applying to see the real live state.

-- 1) Function privileges on the live database (who can execute what).
with fns(fn) as (values
  ('public.system_health()'),
  ('public.system_health_raw()'),
  ('public.publish_health()'),
  ('public.publish_health_raw()'),
  ('public.cleanup_ads_offers_lifecycle()'),
  ('public.check_publish_stall()'),
  ('public.run_cleanup_now()'),
  ('public.is_active_admin()'),
  ('public.is_admin()'),
  ('public.cleanup_listings_lifecycle()'),
  ('public.ingest_enqueue_items(uuid,jsonb)'),
  ('public.ingest_claim_source(text,integer,uuid)'),
  ('public.ingest_release_source(uuid,text,boolean,text,timestamptz,jsonb,integer,integer)'),
  ('public.ingest_claim_items(text,integer,integer,integer)'),
  ('public.ingest_finish_item(uuid,text,uuid,text)'),
  ('public.ingest_fail_item(uuid,text,text)'),
  ('public.ingest_queue_stats()'),
  ('public.notify_system_alert(text,text,text,jsonb,integer)'),
  ('public.check_zero_publish_alert(integer)'),
  ('public.ingest_active_candidates(text,text,text,integer)'),
  ('public.ingest_quota_state()'),
  ('public.check_quota_alerts()'),
  ('public.cleanup_automation_logs()')
)
select fns.fn,
       p.oid::regprocedure::text            as signature,
       pg_get_userbyid(p.proowner)          as owner,
       p.prosecdef                          as security_definer,
       coalesce(r.rolname, 'PUBLIC')        as grantee,
       x.privilege_type
from fns
left join pg_proc p on p.oid = to_regprocedure(fns.fn)
left join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x on true
left join pg_roles r on r.oid = x.grantee
where p.oid is not null
order by fns.fn, grantee;

-- 2) RLS policies on the tables in scope (app_config, open insert tables,
--    pipeline tables, sensitive tables).
select schemaname, tablename, policyname, cmd, roles,
       qual as using_expression, with_check as check_expression
from pg_policies
where schemaname = 'public'
  and tablename in (
    'app_config','login_attempts','cleanup_logs','email_subscribers',
    'ingest_queue','ingest_source_state','system_jobs','automation_runs',
    'listings','notifications','secure_docs'
  )
order by tablename, policyname;

-- 3) RLS enabled per table.
select c.relname,
       c.relrowsecurity  as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'app_config','login_attempts','cleanup_logs','email_subscribers',
    'ingest_queue','ingest_source_state','system_jobs','automation_runs',
    'listings','notifications','secure_docs'
  )
order by c.relname;

-- 4) Confirm the admin guard is present in the live wrapper bodies.
select p.oid::regprocedure::text as fn,
       position('admin_required' in p.prosrc) > 0 as has_admin_guard
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('system_health', 'publish_health', 'system_health_raw', 'publish_health_raw')
order by 1;

-- 5) Tables granted to anon/authenticated directly (catches stray table grants).
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated', 'PUBLIC')
  and table_name in ('ingest_queue','ingest_source_state','system_jobs','automation_runs')
order by table_name, grantee, privilege_type;

-- 6) pg_cron jobs (returns null when the extension is not installed; read-only).
select case
         when to_regclass('cron.job') is not null then
           query_to_xml('select jobname, schedule, active, command from cron.job order by jobname', true, true, '')
         else null
       end as pg_cron_jobs;
