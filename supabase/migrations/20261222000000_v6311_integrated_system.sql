-- v6.31.0: one integrated system.
-- 1) Reliable automation queue (system_jobs) with atomic claim, retry with
--    backoff and dead-letter after max_attempts. No lost job, no double publish.
-- 2) DB triggers make the cross-party flow independent of the client:
--    user submits -> admin notification; admin approves -> user notification
--    + one telegram_publish job; reject/block -> user notification.
-- 3) Automation run log (automation_runs) + system_health() for the admin
--    monitoring screen (DB, realtime, Telegram, sources, runs, queue, errors).
-- 4) Audit triggers on sensitive tables (admin_audit_logs).
-- 5) Realtime publication for every key table + tightened notifications RLS.
-- Idempotent: safe to run more than once. Apply after 20261221020000_v6310.

create extension if not exists pgcrypto;

-- ============================================================================
-- 0) Defensive columns / tables (live schema may be older)
-- ============================================================================
create table if not exists public.admin_audit_logs (
  id bigserial primary key,
  actor_id uuid,
  actor_email text,
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs(created_at desc);
alter table public.admin_audit_logs enable row level security;
drop policy if exists "admin_audit_logs_admin_read" on public.admin_audit_logs;
create policy "admin_audit_logs_admin_read" on public.admin_audit_logs
  for select to authenticated using (public.is_admin());

alter table public.ingest_sources add column if not exists fail_count integer not null default 0;
alter table public.ingest_sources add column if not exists last_status text;
alter table public.ingest_sources add column if not exists last_run_at timestamptz;
alter table public.notifications add column if not exists status text not null default 'sent';
alter table public.notifications add column if not exists updated_at timestamptz not null default now();

-- ============================================================================
-- 1) Automation queue
-- ============================================================================
create table if not exists public.system_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text,
  status text not null default 'pending' check (status in ('pending','running','done','failed')),
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists system_jobs_dedupe_uidx on public.system_jobs(dedupe_key) where dedupe_key is not null;
create index if not exists system_jobs_status_run_idx on public.system_jobs(status, run_at);
create index if not exists system_jobs_type_created_idx on public.system_jobs(job_type, created_at desc);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  run_type text not null,
  status text not null default 'ok' check (status in ('ok','warning','error')),
  summary jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists automation_runs_type_started_idx on public.automation_runs(run_type, started_at desc);
create index if not exists automation_runs_created_idx on public.automation_runs(created_at desc);

alter table public.system_jobs enable row level security;
alter table public.automation_runs enable row level security;
drop policy if exists "system_jobs_admin_read" on public.system_jobs;
create policy "system_jobs_admin_read" on public.system_jobs for select to authenticated using (public.is_admin());
drop policy if exists "automation_runs_admin_read" on public.automation_runs;
create policy "automation_runs_admin_read" on public.automation_runs for select to authenticated using (public.is_admin());
revoke all on public.system_jobs, public.automation_runs from anon, authenticated;
grant select on public.system_jobs, public.automation_runs to authenticated;
grant all on public.system_jobs, public.automation_runs to service_role;

create or replace function public.enqueue_system_job(
  p_job_type text,
  p_payload jsonb default '{}'::jsonb,
  p_dedupe_key text default null,
  p_run_at timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(btrim(p_job_type), '') = '' then
    raise exception 'job_type_required';
  end if;
  insert into public.system_jobs(job_type, payload, dedupe_key, run_at)
  values (p_job_type, coalesce(p_payload, '{}'::jsonb), nullif(btrim(coalesce(p_dedupe_key, '')), ''), coalesce(p_run_at, now()))
  on conflict (dedupe_key) where dedupe_key is not null do nothing;

  if p_dedupe_key is not null and btrim(p_dedupe_key) <> '' then
    select id into v_id from public.system_jobs where dedupe_key = btrim(p_dedupe_key) limit 1;
  else
    select id into v_id from public.system_jobs
      where job_type = p_job_type and status in ('pending','running') and payload = coalesce(p_payload, '{}'::jsonb)
      order by created_at desc limit 1;
  end if;
  return v_id;
end;
$$;

-- Atomically claim due jobs. Stale running jobs (worker crashed) are reclaimed.
create or replace function public.claim_system_jobs(p_limit int default 10, p_worker text default 'worker')
returns setof public.system_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select j.id from public.system_jobs j
    where (j.status = 'pending' and j.run_at <= now())
       or (j.status = 'running' and j.locked_at < now() - interval '5 minutes')
    order by j.run_at asc
    limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update skip locked
  )
  update public.system_jobs j
     set status = 'running',
         locked_at = now(),
         locked_by = coalesce(p_worker, 'worker'),
         attempts = j.attempts + 1,
         updated_at = now()
    from candidates c
   where j.id = c.id
  returning j.*;
end;
$$;

create or replace function public.complete_system_job(p_id uuid, p_result jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.system_jobs
     set status = 'done', result = coalesce(p_result, '{}'::jsonb), last_error = null,
         locked_at = null, locked_by = null, updated_at = now()
   where id = p_id;
  return jsonb_build_object('ok', found);
end;
$$;

create or replace function public.fail_system_job(p_id uuid, p_error text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_job public.system_jobs; v_status text; v_delay int := 0;
begin
  select * into v_job from public.system_jobs where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if coalesce(v_job.attempts, 0) >= coalesce(v_job.max_attempts, 5) then
    v_status := 'failed';
  else
    v_status := 'pending';
    v_delay := least(3600, 60 * power(2, greatest(coalesce(v_job.attempts, 1) - 1, 0)))::int;
  end if;
  update public.system_jobs
     set status = v_status,
         last_error = left(coalesce(p_error, 'unknown'), 500),
         run_at = case when v_status = 'pending' then now() + make_interval(secs => v_delay) else run_at end,
         locked_at = null, locked_by = null, updated_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true, 'status', v_status, 'attempts', v_job.attempts,
    'next_run_at', case when v_status = 'pending' then now() + make_interval(secs => v_delay) else null end);
end;
$$;

create or replace function public.record_automation_run(
  p_run_type text,
  p_status text default 'ok',
  p_summary jsonb default '{}'::jsonb,
  p_error text default null,
  p_started_at timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.automation_runs(run_type, status, summary, error, started_at, finished_at)
  values (coalesce(nullif(btrim(p_run_type), ''), 'unknown'),
          case when p_status in ('ok','warning','error') then p_status else 'ok' end,
          coalesce(p_summary, '{}'::jsonb), left(p_error, 500), coalesce(p_started_at, now()), now())
  returning id into v_id;
  return v_id;
end;
$$;

-- Manual cleanup from the admin screen: admin only, records an automation run.
create or replace function public.run_cleanup_now()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_result jsonb; v_err text; v_ok boolean := true;
begin
  begin
    if not coalesce(public.is_admin(), false) then
      raise exception 'ADMIN_ONLY' using errcode = '42501';
    end if;
  exception when others then
    -- If called by service_role there is no auth context; allow that path.
    if current_setting('role', true) <> 'service_role' and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
      raise;
    end if;
  end;
  begin
    v_result := public.cleanup_listings_lifecycle();
  exception when others then
    v_ok := false; v_err := sqlerrm;
    v_result := jsonb_build_object('error', sqlerrm);
  end;
  perform public.record_automation_run('cleanup', case when v_ok then 'ok' else 'error' end, v_result, v_err);
  return jsonb_build_object('ok', v_ok, 'result', v_result, 'error', v_err);
end;
$$;

-- ============================================================================
-- 2) Lifecycle triggers: one integrated flow for user / admin / Telegram
-- ============================================================================
create or replace function public.on_listing_lifecycle_change()
returns trigger
language plpgsql security definer set search_path = public as $$
declare v_kind text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending_review' and coalesce(new.origin, 'user') = 'user' then
      if not exists (
        select 1 from public.notifications
        where payload->>'listing_id' = new.id::text and payload->>'kind' = 'listing_pending'
      ) then
        insert into public.notifications(title, message, category, target_type, payload, status, created_at, updated_at)
        values ('إعلان جديد بانتظار المراجعة',
                '«' || left(coalesce(new.title, 'إعلان'), 80) || '» — ' || coalesce(new.category, '') || coalesce(' — ' || nullif(new.city, ''), ''),
                'system', 'all',
                jsonb_build_object('listing_id', new.id::text, 'kind', 'listing_pending', 'category', new.category),
                'sent', now(), now());
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'active' and old.status <> 'active' then
      if not exists (
        select 1 from public.notifications
        where payload->>'listing_id' = new.id::text and payload->>'kind' = 'listing_published'
      ) then
        insert into public.notifications(title, message, category, target_type, payload, status, created_at, updated_at)
        values ('تم نشر إعلانك',
                'تم قبول ونشر «' || left(coalesce(new.title, 'إعلانك'), 80) || '» على منصة ViP Yemen.',
                case when new.category in ('jobs','real_estate','e_marketing','software') then new.category else 'general' end,
                'all',
                jsonb_build_object('listing_id', new.id::text, 'kind', 'listing_published'),
                'sent', now(), now());
      end if;
      -- One job per listing ever (unique dedupe_key). Worker skips if already posted.
      perform public.enqueue_system_job(
        'telegram_publish',
        jsonb_build_object('listing_id', new.id::text),
        'telegram:listing:' || new.id::text
      );
    end if;

    if new.status in ('rejected', 'blocked') and old.status in ('pending_review', 'active') then
      v_kind := case when new.status = 'blocked' then 'listing_blocked' else 'listing_rejected' end;
      insert into public.notifications(title, message, category, target_type, target_user_id, payload, status, created_at, updated_at)
      values (case when new.status = 'blocked' then 'تم حظر إعلانك' else 'تم رفض إعلانك' end,
              case when coalesce(new.admin_note, '') <> '' then left(new.admin_note, 300)
                   else 'راجع الشروط والأحكام ثم يمكنك إرسال إعلان جديد.' end,
              'system',
              case when new.user_id is null then 'all' else 'user' end,
              new.user_id,
              jsonb_build_object('listing_id', new.id::text, 'kind', v_kind),
              'sent', now(), now());
    end if;
  end if;
  return new;
end;
$$;

-- ============================================================================
-- 3) Audit trigger on sensitive tables
-- ============================================================================
create or replace function public.audit_admin_change()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_id text := coalesce(v_new->>'id', v_old->>'id', v_new->>'key', v_old->>'key');
  v_actor uuid := null;
  v_email text := null;
begin
  if tg_table_name = 'listings' and tg_op = 'INSERT' and coalesce(v_new->>'origin', '') <> 'user' then
    return new;
  end if;
  begin v_actor := auth.uid(); exception when others then v_actor := null; end;
  if v_actor is not null then
    begin select email into v_email from public.profiles where id = v_actor; exception when others then v_email := null; end;
  end if;
  insert into public.admin_audit_logs(actor_id, actor_email, action, entity_type, entity_id, details)
  values (v_actor, v_email, tg_table_name || '.' || lower(tg_op), tg_table_name, v_id,
          jsonb_strip_nulls(jsonb_build_object(
            'old_status', v_old->>'status', 'new_status', v_new->>'status',
            'old_title', left(v_old->>'title', 80), 'new_title', left(v_new->>'title', 80),
            'key', coalesce(v_new->>'key', v_old->>'key')
          )));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['listings','offers','ads','contracts','requests','operations','app_config','ingest_sources','notifications','email_campaigns','profiles'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_audit_%I on public.%I', t, t);
      execute format('create trigger trg_audit_%I after insert or update or delete on public.%I for each row execute function public.audit_admin_change()', t, t);
    end if;
  end loop;

  if to_regclass('public.listings') is not null then
    execute 'drop trigger if exists trg_listing_lifecycle on public.listings';
    execute 'create trigger trg_listing_lifecycle after insert or update of status on public.listings for each row execute function public.on_listing_lifecycle_change()';
  end if;
end $$;

-- ============================================================================
-- 4) Notifications RLS: public sees all-audience and own; admin sees all.
-- ============================================================================
alter table public.notifications enable row level security;
drop policy if exists "notifications_read" on public.notifications;
drop policy if exists "notifications_read_all" on public.notifications;
drop policy if exists "notifications_public_read" on public.notifications;
create policy "notifications_public_read" on public.notifications for select to anon, authenticated
  using (
    target_type = 'all'
    or target_user_id = auth.uid()
    or coalesce(public.is_admin(), false)
  );
drop policy if exists "notifications_admin_insert" on public.notifications;
create policy "notifications_admin_insert" on public.notifications for insert to authenticated
  with check (public.is_admin());
drop policy if exists "notifications_admin_update" on public.notifications;
create policy "notifications_admin_update" on public.notifications for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "notifications_admin_delete" on public.notifications;
create policy "notifications_admin_delete" on public.notifications for delete to authenticated
  using (public.is_admin());
grant select on public.notifications to anon, authenticated;

-- ============================================================================
-- 5) Realtime publication for all key tables (ignore if publication is absent)
-- ============================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'listings','offers','ads','notifications','app_config','requests','operations',
    'contracts','followups','job_applications','email_campaigns','profiles',
    'ingest_sources','system_jobs','automation_runs','publishing_logs','promotion_verifications'
  ] loop
    if to_regclass('public.' || t) is not null then
      begin
        execute format('alter table public.%I replica identity full', t);
      exception when others then null;
      end;
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception when others then null;
      end;
    end if;
  end loop;
end $$;

-- ============================================================================
-- 6) system_health(): single source of truth for the monitoring screen
-- ============================================================================
create or replace function public.system_health()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_realtime jsonb;
  v_tg jsonb; v_chan jsonb; v_paused boolean := false;
  v_sources jsonb; v_fail_sources jsonb;
  v_runs jsonb; v_queue jsonb; v_errors jsonb := '[]'::jsonb;
  v_audit jsonb;
  v_components jsonb := '[]'::jsonb;
  v_tg_status text := 'amber'; v_tg_detail text := 'لم يُضبط البوت أو القناة بعد';
  v_src_status text := 'amber'; v_src_detail text := '';
  v_rt_status text := 'green'; v_rt_detail text := '';
  v_auto_status text := 'amber'; v_auto_detail text := '';
  v_last record;
  v_last_success timestamptz; v_last_error timestamptz;
  v_stale_pending int := 0;
begin
  -- database
  v_components := v_components || jsonb_build_array(jsonb_build_object(
    'key', 'database', 'label', 'قاعدة البيانات', 'status', 'green',
    'detail', 'متصل — ' || (select count(*)::text from information_schema.tables where table_schema = 'public') || ' جدول', 'at', now()));

  -- realtime
  begin
    select jsonb_build_object('ok', true, 'tables', coalesce(jsonb_agg(tablename order by tablename), '[]'::jsonb))
      into v_realtime
      from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public';
    if v_realtime is null then v_realtime := jsonb_build_object('ok', true, 'tables', '[]'::jsonb); end if;
  exception when others then
    v_realtime := jsonb_build_object('ok', false, 'tables', '[]'::jsonb, 'error', sqlerrm);
  end;
  if not (coalesce(v_realtime->'tables', '[]'::jsonb) @> '["listings"]'::jsonb) then
    v_rt_status := 'amber'; v_rt_detail := 'جدول listings غير مضاف إلى Realtime';
  else
    v_rt_detail := 'مفعّل على ' || jsonb_array_length(coalesce(v_realtime->'tables', '[]'::jsonb)) || ' جدول';
  end if;
  v_components := v_components || jsonb_build_array(jsonb_build_object(
    'key', 'realtime', 'label', 'التحديث اللحظي (Realtime)', 'status', v_rt_status, 'detail', v_rt_detail, 'at', now()));

  -- telegram
  select value into v_tg from public.app_config where key = 'telegram_health';
  select value into v_chan from public.app_config where key = 'telegram_channel';
  begin
    select coalesce((value->>'paused')::boolean, false) into v_paused from public.app_config where key = 'telegram_channel_state';
  exception when others then v_paused := false; end;
  v_paused := coalesce(v_paused, false);
  begin v_last_success := nullif(v_tg->'last_success'->>'at', '')::timestamptz; exception when others then v_last_success := null; end;
  begin v_last_error := nullif(v_tg->'last_error'->>'at', '')::timestamptz; exception when others then v_last_error := null; end;
  if v_paused then
    v_tg_status := 'amber'; v_tg_detail := 'نشر القناة موقوف مؤقتاً';
  elsif v_chan is null and v_tg is null then
    v_tg_status := 'amber'; v_tg_detail := 'لم تُضبط القناة أو البوت بعد';
  elsif v_last_error is not null and (v_last_success is null or v_last_error > v_last_success) then
    v_tg_status := 'red'; v_tg_detail := coalesce(v_tg->'last_error'->>'text', 'آخر عملية نشر فشلت');
  else
    v_tg_status := 'green';
    v_tg_detail := coalesce(v_chan->>'title', v_chan->>'chat_id', 'القناة مضبوطة') ||
      case when v_tg->'bot_is_admin' is not null then (case when (v_tg->>'bot_is_admin')::boolean then ' — البوت مشرف' else ' — البوت ليس مشرفاً' end) else '' end;
  end if;
  v_components := v_components || jsonb_build_array(jsonb_build_object(
    'key', 'telegram', 'label', 'بوت تيليجرام والقناة', 'status', v_tg_status, 'detail', v_tg_detail, 'at', coalesce(v_last_success, v_last_error)));

  -- sources
  select jsonb_build_object(
    'total', count(*),
    'active', count(*) filter (where is_active),
    'failing', count(*) filter (where is_active and (coalesce(fail_count, 0) >= 3 or coalesce(last_status, '') ilike 'feed_http_%' or last_status = 'telegram_chat_not_found')),
    'last_run_at', max(last_run_at)
  ) into v_sources from public.ingest_sources;
  if coalesce((v_sources->>'failing')::int, 0) > 0 then
    v_src_status := 'red';
    v_src_detail := (v_sources->>'failing') || ' مصدر يفشل من أصل ' || (v_sources->>'total');
  elsif coalesce((v_sources->>'active')::int, 0) = 0 then
    v_src_status := 'amber'; v_src_detail := 'لا توجد مصادر نشطة';
  else
    v_src_status := 'green';
    v_src_detail := (v_sources->>'active') || ' مصدر نشط من ' || (v_sources->>'total');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'last_status', last_status, 'last_run_at', last_run_at, 'fail_count', fail_count) order by last_run_at desc nulls last), '[]'::jsonb)
    into v_fail_sources
    from public.ingest_sources
    where is_active and (coalesce(fail_count, 0) >= 3 or coalesce(last_status, '') ilike 'feed_http_%' or last_status = 'telegram_chat_not_found')
    limit 5;
  v_components := v_components || jsonb_build_array(jsonb_build_object(
    'key', 'sources', 'label', 'مصادر الجلب التلقائي', 'status', v_src_status, 'detail', v_src_detail, 'at', v_sources->>'last_run_at'));

  -- automation runs (latest per type)
  select coalesce(jsonb_object_agg(run_type, row), '{}'::jsonb) into v_runs
  from (
    select distinct on (run_type) run_type, to_jsonb(a) as row
    from public.automation_runs a order by run_type, started_at desc
  ) x;

  -- queue
  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'running', count(*) filter (where status = 'running'),
    'failed', count(*) filter (where status = 'failed'),
    'done', count(*) filter (where status = 'done'),
    'next_run_at', min(run_at) filter (where status = 'pending')
  ) into v_queue from public.system_jobs;

  -- stale pending listings
  select count(*) into v_stale_pending from public.listings where status = 'pending_review' and created_at < now() - interval '7 days';

  -- automation component
  if coalesce((v_queue->>'failed')::int, 0) > 0 then
    v_auto_status := 'red'; v_auto_detail := (v_queue->>'failed') || ' مهمة فاشلة في الطابور';
  elsif v_runs ? 'auto_ingest' and (v_runs->'auto_ingest'->>'status') = 'error' then
    v_auto_status := 'red'; v_auto_detail := 'آخر تشغيل للجلب فشل: ' || coalesce(v_runs->'auto_ingest'->>'error', '');
  elsif v_runs ? 'auto_ingest' then
    v_auto_status := 'green';
    v_auto_detail := 'آخر جلب: ' || coalesce(v_runs->'auto_ingest'->>'started_at', '—') ||
      ' — ' || coalesce(v_runs->'auto_ingest'->'summary'->>'inserted', '0') || ' جديد';
  else
    v_auto_status := 'amber'; v_auto_detail := 'لم يُسجَّل تشغيل بعد — شغّل auto-ingest';
  end if;
  v_components := v_components || jsonb_build_array(jsonb_build_object(
    'key', 'automation', 'label', 'الأتمتة والطابور', 'status', v_auto_status, 'detail', v_auto_detail,
    'at', coalesce(v_runs->'auto_ingest'->>'started_at', v_runs->'worker'->>'started_at')));

  -- errors feed
  select coalesce(jsonb_agg(e order by e->>'at' desc), '[]'::jsonb) into v_errors from (
    (select jsonb_build_object('source', 'queue', 'text', coalesce(last_error, 'فشلت المهمة'), 'at', updated_at, 'job_type', job_type) e
      from public.system_jobs where status = 'failed' order by updated_at desc limit 5)
    union all
    (select jsonb_build_object('source', 'sources', 'text', coalesce(last_status, 'خطأ') || ' — ' || name, 'at', coalesce(last_run_at, now()))
      from public.ingest_sources where is_active and (coalesce(fail_count, 0) >= 3 or coalesce(last_status, '') ilike 'feed_http_%') limit 5)
    union all
    (select jsonb_build_object('source', 'automation', 'text', coalesce(error, 'خطأ'), 'at', started_at, 'run_type', run_type)
      from public.automation_runs where status = 'error' order by started_at desc limit 5)
    union all
    (select jsonb_build_object('source', 'telegram', 'text', v_tg->'last_error'->>'text', 'at', v_last_error)
      where v_last_error is not null)
  ) x;

  -- audit
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'action', action, 'entity_type', entity_type, 'entity_id', entity_id, 'actor_email', actor_email, 'at', created_at) order by created_at desc), '[]'::jsonb)
    into v_audit from public.admin_audit_logs;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'current_user', auth.uid(),
    'db', jsonb_build_object('ok', true),
    'realtime', v_realtime,
    'telegram', jsonb_build_object(
      'configured', (v_chan is not null or v_tg is not null),
      'paused', v_paused,
      'channel_id', v_chan->>'chat_id',
      'chat_ids', coalesce(v_chan->'chat_ids', '[]'::jsonb),
      'title', v_chan->>'title',
      'health', coalesce(v_tg, '{}'::jsonb),
      'last_success', v_tg->'last_success',
      'last_error', v_tg->'last_error'
    ),
    'sources', coalesce(v_sources, '{}'::jsonb),
    'failing_sources', coalesce(v_fail_sources, '[]'::jsonb),
    'runs', coalesce(v_runs, '{}'::jsonb),
    'queue', coalesce(v_queue, '{}'::jsonb),
    'failed_jobs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'job_type', job_type, 'attempts', attempts, 'last_error', last_error, 'updated_at', updated_at) order by updated_at desc) from (select * from public.system_jobs where status = 'failed' order by updated_at desc limit 10) fj), '[]'::jsonb),
    'stale_pending', v_stale_pending,
    'errors', coalesce(v_errors, '[]'::jsonb),
    'audit', coalesce(v_audit, '[]'::jsonb),
    'components', v_components
  );
end;
$$;

-- ============================================================================
-- 7) Grants + pg_cron (only when the extension already exists)
-- ============================================================================
revoke all on function public.enqueue_system_job(text, jsonb, text, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_system_jobs(int, text) from public, anon, authenticated;
revoke all on function public.complete_system_job(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.fail_system_job(uuid, text) from public, anon, authenticated;
revoke all on function public.record_automation_run(text, text, jsonb, text, timestamptz) from public, anon, authenticated;
grant execute on function public.enqueue_system_job(text, jsonb, text, timestamptz) to service_role;
grant execute on function public.claim_system_jobs(int, text) to service_role;
grant execute on function public.complete_system_job(uuid, jsonb) to service_role;
grant execute on function public.fail_system_job(uuid, text) to service_role;
grant execute on function public.record_automation_run(text, text, jsonb, text, timestamptz) to service_role;
revoke all on function public.run_cleanup_now() from public, anon;
grant execute on function public.run_cleanup_now() to authenticated, service_role;
revoke all on function public.system_health() from public, anon;
grant execute on function public.system_health() to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(jobid) from cron.job where jobname = 'vip_cleanup_listings_every10';
    exception when others then null;
    end;
    begin
      perform cron.schedule('vip_cleanup_listings_every10', '*/10 * * * *', 'select public.cleanup_listings_lifecycle();');
    exception when others then null;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';
