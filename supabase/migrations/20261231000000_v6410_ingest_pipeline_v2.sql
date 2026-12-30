-- v6.41.0: staged ingest pipeline (fetch -> queue -> process -> publish).
-- 1) ingest_queue: one row per new source item with a clear state machine
--    (queued -> processing -> done | failed) and a categorized outcome.
-- 2) ingest_source_state: per-source incremental cursor + watermark + source
--    lock + failure backoff (no concurrent run on the same source).
-- 3) Atomic RPCs: enqueue with early dedupe (URL key + content hash + queue id),
--    fair claim per source, idempotent finish, retry with backoff.
-- 4) Admin alert helper: notify_system_alert() with cooldown, and
--    check_zero_publish_alert() for "valid new items but zero publish".
-- Idempotent: safe to run more than once. Apply after 20261229010000_v6365.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1) Tables
-- ============================================================================
create table if not exists public.ingest_queue (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ingest_sources(id) on delete cascade,
  external_id text not null,
  canonical_url text not null,
  content_hash text not null default '',
  feed_item jsonb not null default '{}'::jsonb,
  state text not null default 'queued' check (state in ('queued','processing','done','failed')),
  outcome text check (outcome is null or outcome in ('published','pending_review','rejected','blocked','duplicate','skipped')),
  reason_code text,
  listing_id uuid,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  queued_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (source_id, external_id)
);
create index if not exists ingest_queue_due_idx on public.ingest_queue(state, next_attempt_at);
create index if not exists ingest_queue_source_state_idx on public.ingest_queue(source_id, state);
create index if not exists ingest_queue_content_hash_idx on public.ingest_queue(content_hash);
create index if not exists ingest_queue_finished_idx on public.ingest_queue(finished_at desc);
create index if not exists ingest_queue_listing_idx on public.ingest_queue(listing_id) where listing_id is not null;

create table if not exists public.ingest_source_state (
  source_id uuid primary key references public.ingest_sources(id) on delete cascade,
  watermark timestamptz,
  cursor jsonb not null default '{}'::jsonb,
  consecutive_failures integer not null default 0,
  backoff_until timestamptz,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text,
  locked_until timestamptz,
  locked_by text,
  updated_at timestamptz not null default now()
);
create index if not exists ingest_source_state_retry_idx on public.ingest_source_state(backoff_until, last_attempt_at);

-- Content fingerprint check before fetching details: index the stored hash.
create index if not exists listings_content_hash_idx on public.listings ((fields->>'contentHash'));

alter table public.ingest_queue enable row level security;
alter table public.ingest_source_state enable row level security;
drop policy if exists "ingest_queue_admin_read" on public.ingest_queue;
create policy "ingest_queue_admin_read" on public.ingest_queue
  for select to authenticated using (public.is_admin());
drop policy if exists "ingest_source_state_admin_read" on public.ingest_source_state;
create policy "ingest_source_state_admin_read" on public.ingest_source_state
  for select to authenticated using (public.is_admin());
revoke all on public.ingest_queue, public.ingest_source_state from anon, authenticated;
grant select on public.ingest_queue, public.ingest_source_state to authenticated;
grant all on public.ingest_queue, public.ingest_source_state to service_role;

do $$
begin
  begin
    alter publication supabase_realtime add table public.ingest_queue;
  exception when others then null;
  end;
end $$;

-- Seed the per-source cursor from the old app_config/ingest_cursor value.
do $$
declare v jsonb;
begin
  begin
    select value into v from public.app_config where key = 'ingest_cursor' limit 1;
  exception when others then v := null;
  end;
  if v is not null and jsonb_typeof(v) = 'object' then
    insert into public.ingest_source_state(source_id, cursor, updated_at)
    select s.id, x.value, now()
    from public.ingest_sources s
    join jsonb_each(v) x on x.key = s.id::text
    where jsonb_typeof(x.value) = 'object'
    on conflict (source_id) do nothing;
  end if;
end $$;

-- ============================================================================
-- 2) Enqueue: early dedupe by external id, URL key and content hash
-- ============================================================================
create or replace function public.ingest_enqueue_items(p_source_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_received int := 0;
  v_enqueued int := 0;
  v_ids jsonb := '[]'::jsonb;
begin
  if p_source_id is null then
    return jsonb_build_object('received', 0, 'enqueued', 0, 'duplicates', 0, 'queued_ids', '[]'::jsonb);
  end if;

  with input as (
    select distinct on (x->>'external_id')
           nullif(btrim(coalesce(x->>'external_id', '')), '') as external_id,
           coalesce(nullif(btrim(coalesce(x->>'canonical_url', '')), ''), x->>'external_id') as canonical_url,
           coalesce(x->>'dedupe_key', '') as dedupe_key,
           coalesce(x->>'content_hash', '') as content_hash,
           coalesce(x->'feed_item', '{}'::jsonb) as feed_item
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
    where nullif(btrim(coalesce(x->>'external_id', '')), '') is not null
  ),
  fresh as (
    select i.* from input i
    where not exists (
        select 1 from public.ingest_queue q
        where q.source_id = p_source_id and q.external_id = i.external_id
      )
      and not exists (
        select 1 from public.ingest_queue q
        where q.content_hash <> '' and q.content_hash = i.content_hash and q.source_id <> p_source_id
      )
      and not exists (
        select 1 from public.listings l
        where i.dedupe_key <> '' and l.dedupe_key = i.dedupe_key
      )
      and not exists (
        select 1 from public.listings l
        where i.content_hash <> '' and l.fields->>'contentHash' = i.content_hash
      )
  ),
  ins as (
    insert into public.ingest_queue(source_id, external_id, canonical_url, content_hash, feed_item, reason_code)
    select p_source_id, external_id, canonical_url, content_hash, feed_item, 'new'
    from fresh
    on conflict (source_id, external_id) do nothing
    returning id
  )
  select (select count(*) from input),
         (select count(*) from ins),
         coalesce((select jsonb_agg(id) from ins), '[]'::jsonb)
    into v_received, v_enqueued, v_ids;

  return jsonb_build_object(
    'received', v_received,
    'enqueued', v_enqueued,
    'duplicates', greatest(v_received - v_enqueued, 0),
    'queued_ids', v_ids
  );
end;
$$;

-- ============================================================================
-- 3) Source lock + fair claim: oldest attempt first, one source per call
-- ============================================================================
create or replace function public.ingest_claim_source(p_worker text default 'worker', p_ttl_seconds int default 180, p_source_id uuid default null)
returns table (source_id uuid, watermark timestamptz, cursor jsonb, source jsonb)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ttl int := greatest(30, least(coalesce(p_ttl_seconds, 180), 900));
begin
  return query
  with candidate as (
    select s.id
    from public.ingest_sources s
    left join public.ingest_source_state st on st.source_id = s.id
    where s.is_active
      -- Dedicated parsers handle these hosts on their own action.
      and coalesce(s.url, '') not ilike '%yemenhr.com%'
      and coalesce(s.url, '') not ilike '%al-yemen.com%'
      and coalesce(s.url, '') not ilike '%ye.alaqarya.com%'
      and (p_source_id is null or s.id = p_source_id)
      and (st.backoff_until is null or st.backoff_until <= now())
      and (st.locked_until is null or st.locked_until < now())
    order by coalesce(st.last_attempt_at, 'epoch'::timestamptz) asc, s.id asc
    limit 1
    for update of s skip locked
  ),
  upd as (
    insert into public.ingest_source_state(source_id, locked_until, locked_by, last_attempt_at, updated_at)
    select c.id, now() + make_interval(secs => v_ttl), coalesce(nullif(btrim(p_worker), ''), 'worker'), now(), now()
    from candidate c
    on conflict (source_id) do update
      set locked_until = excluded.locked_until,
          locked_by = excluded.locked_by,
          last_attempt_at = excluded.last_attempt_at,
          updated_at = now()
    returning source_id, watermark, cursor
  )
  select u.source_id, u.watermark, u.cursor, to_jsonb(s)
  from upd u
  join public.ingest_sources s on s.id = u.source_id;
end;
$$;

-- Release the source after a fetch attempt. Success advances the watermark
-- and cursor and resets failures. Failure sets a growing backoff and keeps
-- the old cursor so the next attempt resumes from the same place.
create or replace function public.ingest_release_source(
  p_source_id uuid,
  p_worker text default 'worker',
  p_ok boolean default true,
  p_error_code text default null,
  p_watermark timestamptz default null,
  p_cursor jsonb default null,
  p_http_status int default null,
  p_feed_items int default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_failures int;
  v_backoff timestamptz;
  v_code text := left(coalesce(nullif(btrim(p_error_code), ''), 'unknown'), 120);
begin
  if p_ok then
    insert into public.ingest_source_state as st (source_id, watermark, cursor, consecutive_failures, backoff_until, last_success_at, last_error_code, locked_until, locked_by, updated_at)
    values (p_source_id, p_watermark, coalesce(p_cursor, '{}'::jsonb), 0, null, now(), null, null, null, now())
    on conflict (source_id) do update
      set watermark = greatest(st.watermark, excluded.watermark),
          cursor = case when p_cursor is not null then p_cursor else st.cursor end,
          consecutive_failures = 0,
          backoff_until = null,
          last_success_at = now(),
          last_error_code = null,
          locked_until = null,
          locked_by = null,
          updated_at = now();

    update public.ingest_sources
       set last_run_at = now(), last_checked_at = now(), last_status = 'ok',
           fail_count = 0, http_status = coalesce(p_http_status, http_status),
           feed_items = coalesce(p_feed_items, feed_items)
     where id = p_source_id;

    return jsonb_build_object('ok', true, 'source_id', p_source_id, 'watermark', p_watermark);
  end if;

  insert into public.ingest_source_state as st (source_id, consecutive_failures, backoff_until, last_error_code, locked_until, locked_by, updated_at)
  values (p_source_id, 1, now() + interval '5 minutes', v_code, null, null, now())
  on conflict (source_id) do update
    set consecutive_failures = st.consecutive_failures + 1,
        backoff_until = now() + least(
          interval '6 hours',
          make_interval(secs => 300 * power(2, least(st.consecutive_failures, 7)))
        ),
        last_error_code = v_code,
        locked_until = null,
        locked_by = null,
        updated_at = now()
  returning consecutive_failures, backoff_until into v_failures, v_backoff;

  update public.ingest_sources
     set last_run_at = now(), last_checked_at = now(), last_status = v_code,
         fail_count = v_failures
   where id = p_source_id;

  return jsonb_build_object('ok', true, 'source_id', p_source_id, 'failures', v_failures, 'backoff_until', v_backoff, 'error_code', v_code);
end;
$$;

-- ============================================================================
-- 4) Queue: fair claim, idempotent finish, retry with backoff
-- ============================================================================
create or replace function public.ingest_claim_items(
  p_worker text default 'worker',
  p_limit int default 8,
  p_per_source int default 3,
  p_ttl_seconds int default 180
) returns setof public.ingest_queue
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 8), 25));
  v_per int := greatest(1, least(coalesce(p_per_source, 3), 10));
  v_ttl int := greatest(30, least(coalesce(p_ttl_seconds, 180), 900));
begin
  -- Fair claim without window functions (FOR UPDATE is not allowed with them):
  -- an item is eligible only when fewer than v_per due items of the same
  -- source come before it. Ordering is (next_attempt_at, queued_at, id).
  return query
  with picked as (
    select q.id
    from public.ingest_queue q
    where q.next_attempt_at <= now()
      and (
        q.state = 'queued'
        or (q.state = 'processing' and q.locked_at < now() - make_interval(secs => v_ttl))
      )
      and (
        select count(*)
        from public.ingest_queue q2
        where q2.source_id = q.source_id
          and q2.id <> q.id
          and q2.next_attempt_at <= now()
          and (
            q2.state = 'queued'
            or (q2.state = 'processing' and q2.locked_at < now() - make_interval(secs => v_ttl))
          )
          and (q2.next_attempt_at, q2.queued_at, q2.id) < (q.next_attempt_at, q.queued_at, q.id)
      ) < v_per
    order by q.next_attempt_at asc, q.queued_at asc, q.id asc
    limit v_limit
    for update of q skip locked
  )
  update public.ingest_queue q
     set state = 'processing',
         locked_at = now(),
         locked_by = coalesce(nullif(btrim(p_worker), ''), 'worker'),
         attempts = q.attempts + 1,
         started_at = coalesce(q.started_at, now()),
         updated_at = now()
    from picked p
   where q.id = p.id
  returning q.*;
end;
$$;

create or replace function public.ingest_finish_item(
  p_id uuid,
  p_outcome text,
  p_listing_id uuid default null,
  p_reason_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_outcome text := case when p_outcome in ('published','pending_review','rejected','blocked','duplicate','skipped') then p_outcome else 'skipped' end;
begin
  update public.ingest_queue
     set state = 'done',
         outcome = v_outcome,
         listing_id = coalesce(p_listing_id, listing_id),
         reason_code = left(coalesce(p_reason_code, v_outcome), 200),
         finished_at = now(),
         locked_at = null,
         locked_by = null,
         last_error = null,
         updated_at = now()
   where id = p_id and state in ('processing', 'queued');
  return jsonb_build_object('ok', found, 'outcome', v_outcome);
end;
$$;

create or replace function public.ingest_fail_item(
  p_id uuid,
  p_error_code text default 'processing_error',
  p_error text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.ingest_queue;
  v_state text;
  v_next timestamptz;
  v_delay int;
begin
  select * into v_row from public.ingest_queue where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  if coalesce(v_row.attempts, 0) >= coalesce(v_row.max_attempts, 3) then
    v_state := 'failed';
    v_next := v_row.next_attempt_at;
  else
    v_state := 'queued';
    v_delay := least(3600, 60 * power(4, greatest(coalesce(v_row.attempts, 1) - 1, 0)))::int;
    v_next := now() + make_interval(secs => v_delay);
  end if;

  update public.ingest_queue
     set state = v_state,
         reason_code = left(coalesce(nullif(btrim(p_error_code), ''), 'processing_error'), 200),
         last_error = left(coalesce(p_error, 'unknown'), 500),
         next_attempt_at = v_next,
         finished_at = case when v_state = 'failed' then now() else null end,
         locked_at = null,
         locked_by = null,
         updated_at = now()
   where id = p_id;

  return jsonb_build_object('ok', true, 'state', v_state, 'attempts', v_row.attempts, 'next_attempt_at', case when v_state = 'queued' then v_next else null end);
end;
$$;

create or replace function public.ingest_queue_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v jsonb;
begin
  select jsonb_build_object(
    'generated_at', now(),
    'queued', count(*) filter (where state = 'queued'),
    'processing', count(*) filter (where state = 'processing'),
    'done', count(*) filter (where state = 'done'),
    'failed', count(*) filter (where state = 'failed'),
    'due_now', count(*) filter (where state = 'queued' and next_attempt_at <= now()),
    'oldest_queued_at', min(queued_at) filter (where state = 'queued'),
    'oldest_queued_age_minutes', case when min(queued_at) filter (where state = 'queued') is null then null
      else round((extract(epoch from now() - min(queued_at) filter (where state = 'queued')) / 60.0)::numeric)::int end,
    'outcomes_24h', coalesce((
      select jsonb_object_agg(coalesce(outcome, 'none'), c)
      from (
        select outcome, count(*) c from public.ingest_queue
        where state = 'done' and finished_at > now() - interval '24 hours'
        group by outcome
      ) o
    ), '{}'::jsonb),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('source_id', source_id, 'queued', queued, 'processing', processing, 'failed', failed, 'done_24h', done_24h))
      from (
        select source_id,
               count(*) filter (where state = 'queued') queued,
               count(*) filter (where state = 'processing') processing,
               count(*) filter (where state = 'failed') failed,
               count(*) filter (where state = 'done' and finished_at > now() - interval '24 hours') done_24h
        from public.ingest_queue
        group by source_id
        order by count(*) desc
        limit 10
      ) s
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_id', s.id,
        'watermark', st.watermark,
        'last_success_at', st.last_success_at,
        'last_attempt_at', st.last_attempt_at,
        'consecutive_failures', coalesce(st.consecutive_failures, 0),
        'backoff_until', st.backoff_until,
        'last_error_code', st.last_error_code
      ) order by st.last_attempt_at desc nulls last)
      from public.ingest_sources s
      left join public.ingest_source_state st on st.source_id = s.id
      where s.is_active
    ), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;

-- ============================================================================
-- 5) Alerts: one helper for every scheduled failure, with cooldown
-- ============================================================================
create or replace function public.notify_system_alert(
  p_kind text,
  p_title text,
  p_message text,
  p_payload jsonb default '{}'::jsonb,
  p_cooldown_minutes int default 30
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text := left(coalesce(nullif(btrim(p_kind), ''), 'system_alert'), 80);
  v_since timestamptz := now() - make_interval(mins => greatest(1, least(coalesce(p_cooldown_minutes, 30), 1440)));
  v_recent int;
  v_inserted int := 0;
  v_payload jsonb;
  a record;
begin
  select count(*) into v_recent from public.notifications
   where payload->>'kind' = v_kind and created_at > v_since;
  if v_recent > 0 then
    return jsonb_build_object('ok', true, 'notified', 0, 'reason', 'cooldown', 'kind', v_kind);
  end if;

  v_payload := coalesce(p_payload, '{}'::jsonb) || jsonb_build_object('kind', v_kind, 'alert_at', now());

  for a in select id from public.profiles where role = 'admin' and status = 'active' limit 50 loop
    insert into public.notifications(title, message, category, target_type, target_user_id, status, payload)
    values (left(coalesce(p_title, 'تنبيه أتمتة'), 200), left(coalesce(p_message, ''), 1000), 'system', 'user', a.id, 'sent', v_payload);
    v_inserted := v_inserted + 1;
  end loop;

  if v_inserted = 0 then
    insert into public.notifications(title, message, category, target_type, status, payload)
    values (left(coalesce(p_title, 'تنبيه أتمتة'), 200), left(coalesce(p_message, ''), 1000), 'system', 'all', 'sent', v_payload);
    v_inserted := 1;
  end if;

  return jsonb_build_object('ok', true, 'notified', v_inserted, 'kind', v_kind);
end;
$$;

-- "Valid new items were published by the pipeline, but no active listing was
-- published in the window" -> alert admins. Never fires while publish is paused.
create or replace function public.check_zero_publish_alert(p_window_minutes int default 180)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window int := greatest(15, least(coalesce(p_window_minutes, 180), 1440));
  v_paused boolean := false;
  v_pipeline_published int := 0;
  v_active_published int := 0;
begin
  begin
    select coalesce((value->>'auto_publish_paused')::boolean, false) into v_paused
    from public.app_config where key = 'automation_control' limit 1;
  exception when others then v_paused := false;
  end;
  v_paused := coalesce(v_paused, false);
  if v_paused then
    return jsonb_build_object('ok', true, 'skipped', 'paused', 'alerted', false);
  end if;

  select count(*) into v_pipeline_published
  from public.ingest_queue
  where state = 'done' and outcome = 'published'
    and finished_at > now() - make_interval(mins => v_window);

  select count(*) into v_active_published
  from public.listings
  where status = 'active'
    and coalesce(published_at, created_at) > now() - make_interval(mins => v_window);

  if v_pipeline_published > 0 and v_active_published = 0 then
    return public.notify_system_alert(
      'zero_publish',
      'تنبيه: صفر نشر رغم وجود جديد صالح',
      'خط الأتمتة أنتج ' || v_pipeline_published || ' إعلاناً صالحاً للنشر خلال ' || v_window ||
        ' دقيقة، لكن لا يوجد إعلان منشور خلال الفترة نفسها. راجع سجل التشغيل.',
      jsonb_build_object('pipeline_published', v_pipeline_published, 'active_published', v_active_published, 'window_minutes', v_window),
      60
    ) || jsonb_build_object('alerted', true);
  end if;

  return jsonb_build_object('ok', true, 'alerted', false, 'pipeline_published', v_pipeline_published, 'active_published', v_active_published);
end;
$$;

-- ============================================================================
-- 6) Grants
-- ============================================================================
revoke all on function public.ingest_enqueue_items(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.ingest_claim_source(text, int, uuid) from public, anon, authenticated;
revoke all on function public.ingest_release_source(uuid, text, boolean, text, timestamptz, jsonb, int, int) from public, anon, authenticated;
revoke all on function public.ingest_claim_items(text, int, int, int) from public, anon, authenticated;
revoke all on function public.ingest_finish_item(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.ingest_fail_item(uuid, text, text) from public, anon, authenticated;
revoke all on function public.ingest_queue_stats() from public, anon, authenticated;
revoke all on function public.notify_system_alert(text, text, text, jsonb, int) from public, anon, authenticated;
revoke all on function public.check_zero_publish_alert(int) from public, anon, authenticated;

grant execute on function public.ingest_enqueue_items(uuid, jsonb) to service_role;
grant execute on function public.ingest_claim_source(text, int, uuid) to service_role;
grant execute on function public.ingest_release_source(uuid, text, boolean, text, timestamptz, jsonb, int, int) to service_role;
grant execute on function public.ingest_claim_items(text, int, int, int) to service_role;
grant execute on function public.ingest_finish_item(uuid, text, uuid, text) to service_role;
grant execute on function public.ingest_fail_item(uuid, text, text) to service_role;
grant execute on function public.ingest_queue_stats() to service_role;
grant execute on function public.notify_system_alert(text, text, text, jsonb, int) to service_role;
grant execute on function public.check_zero_publish_alert(int) to service_role;

-- ============================================================================
-- 7) Free-plan protection: quota guard, throttle state, clean logs, small
--    duplicate-check query (no full active-listings download per run).
-- ============================================================================

-- Only matching active candidates (same phone last 9 digits, same title or
-- same description). Keeps egress tiny compared to loading 2000 rows.
create or replace function public.ingest_active_candidates(
  p_title text default '',
  p_desc text default '',
  p_phone text default '',
  p_limit int default 40
) returns table (
  id uuid, title text, description text, source_url text,
  price numeric, currency text, contact_phone text, fields jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
  v_limit int := greatest(1, least(coalesce(p_limit, 40), 100));
begin
  return query
  select l.id, l.title, l.description, l.source_url,
         l.price::numeric as price, l.currency, l.contact_phone, l.fields::jsonb as fields
  from public.listings l
  where l.status = 'active'
    and (
      (length(v_phone) = 9 and right(regexp_replace(coalesce(nullif(coalesce(l.contact_phone, ''), ''), l.fields->>'phone', ''), '\D', '', 'g'), 9) = v_phone)
      or (coalesce(p_title, '') <> '' and lower(coalesce(l.title, '')) = lower(p_title))
      or (coalesce(p_desc, '') <> '' and coalesce(l.description, '') = p_desc)
    )
  order by coalesce(l.published_at, l.created_at) desc
  limit v_limit;
end;
$$;

-- Current free-plan usage as a percentage of each limit. Limits are the
-- Supabase free tier (500k Edge invocations, 5 GB egress, 500 MB database,
-- 1 GB storage). throttle: 0 normal, 2 slowdown at 70%, 3 strong slowdown at 85%.
create or replace function public.ingest_quota_state()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_db_bytes bigint := pg_database_size(current_database());
  v_storage_bytes bigint := 0;
  v_edge_calls int := 0;
  v_fetch_runs int := 0;
  v_items_30d int := 0;
  v_egress_mb numeric := 0;
  v_db_pct numeric := 0;
  v_storage_pct numeric := 0;
  v_edge_pct numeric := 0;
  v_egress_pct numeric := 0;
  v_max numeric := 0;
  v_throttle int := 0;
begin
  begin
    select coalesce(sum((metadata->>'size')::bigint), 0) into v_storage_bytes from storage.objects;
  exception when others then v_storage_bytes := 0;
  end;

  select count(*), count(*) filter (where run_type = 'ingest_fetch')
    into v_edge_calls, v_fetch_runs
  from public.automation_runs
  where started_at > now() - interval '30 days'
    and run_type in ('ingest_fetch','ingest_process','auto_ingest','worker','jobs_sync','backfill','gate_pending','alaqarya_sync','reprocess_pending','cleanup');

  select count(*) into v_items_30d
  from public.ingest_queue
  where finished_at > now() - interval '30 days';

  -- Estimate only: 1.2 MB per processed item (detail page + images + rows) and
  -- 0.05 MB per Edge invocation.
  v_egress_mb := round((v_items_30d * 1.2 + v_edge_calls * 0.05)::numeric, 1);

  v_db_pct := round((v_db_bytes::numeric / (500.0 * 1024 * 1024)) * 100, 1);
  v_storage_pct := round((v_storage_bytes::numeric / (1024.0 * 1024 * 1024)) * 100, 1);
  v_edge_pct := round((v_edge_calls::numeric / 500000.0) * 100, 2);
  v_egress_pct := round((v_egress_mb / 5120.0) * 100, 2);

  v_max := greatest(v_db_pct, v_storage_pct, v_edge_pct, v_egress_pct);
  v_throttle := case when v_max >= 85 then 3 when v_max >= 70 then 2 else 0 end;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'throttle', v_throttle,
    'max_percent', v_max,
    'metrics', jsonb_build_object(
      'edge_calls_30d', jsonb_build_object('used', v_edge_calls, 'limit', 500000, 'percent', v_edge_pct),
      'egress_mb_30d_est', jsonb_build_object('used', v_egress_mb, 'limit', 5120, 'percent', v_egress_pct),
      'db_mb', jsonb_build_object('used', round(v_db_bytes::numeric / 1048576.0, 1), 'limit', 500, 'percent', v_db_pct),
      'storage_mb', jsonb_build_object('used', round(v_storage_bytes::numeric / 1048576.0, 1), 'limit', 1024, 'percent', v_storage_pct),
      'items_done_30d', v_items_30d,
      'fetch_runs_30d', v_fetch_runs
    )
  );
end;
$$;

-- Alert admins at 70% or more of any free limit (cooldown 12h).
create or replace function public.check_quota_alerts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state jsonb := public.ingest_quota_state();
  v_max numeric := coalesce((v_state->>'max_percent')::numeric, 0);
begin
  if v_max >= 70 then
    return public.notify_system_alert(
      'quota_70',
      'تنبيه: استهلاك قريب من حد الخطة المجانية',
      'أعلى نسبة استهلاك ' || v_max || '%. التشغيل سيتباطأ تلقائياً قبل الوصول للحد.',
      jsonb_build_object('quota', v_state),
      720
    );
  end if;
  return jsonb_build_object('ok', true, 'notified', 0, 'max_percent', v_max, 'throttle', v_state->>'throttle');
end;
$$;

-- Periodic cleanup of old automation rows to keep the database small.
create or replace function public.cleanup_automation_logs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_queue int := 0; v_runs int := 0; v_logs int := 0; v_alerts int := 0; v_jobs int := 0;
begin
  delete from public.ingest_queue
  where state in ('done', 'failed')
    and coalesce(finished_at, updated_at) < now() - interval '5 days';
  get diagnostics v_queue = row_count;

  delete from public.automation_runs where started_at < now() - interval '30 days';
  get diagnostics v_runs = row_count;

  delete from public.ingest_logs where run_at < now() - interval '30 days';
  get diagnostics v_logs = row_count;

  delete from public.notifications
  where payload->>'kind' in ('selftest_alert','scheduled_run_failed','ingest_fetch_failed','ingest_fetch_partial','ingest_process_failed','zero_publish','quota_70','deploy_workflow_failed')
    and created_at < now() - interval '60 days';
  get diagnostics v_alerts = row_count;

  delete from public.system_jobs where status = 'done' and updated_at < now() - interval '30 days';
  get diagnostics v_jobs = row_count;

  return jsonb_build_object('ok', true, 'queue', v_queue, 'runs', v_runs, 'ingest_logs', v_logs, 'alerts', v_alerts, 'jobs', v_jobs);
end;
$$;

-- Index for the cleanup deletes.
create index if not exists ingest_logs_run_at_idx on public.ingest_logs(run_at);

revoke all on function public.ingest_active_candidates(text, text, text, int) from public, anon, authenticated;
revoke all on function public.ingest_quota_state() from public, anon, authenticated;
revoke all on function public.check_quota_alerts() from public, anon, authenticated;
revoke all on function public.cleanup_automation_logs() from public, anon, authenticated;
grant execute on function public.ingest_active_candidates(text, text, text, int) to service_role;
grant execute on function public.ingest_quota_state() to service_role;
grant execute on function public.check_quota_alerts() to service_role;
grant execute on function public.cleanup_automation_logs() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(jobid) from cron.job where jobname = 'vip_cleanup_automation_logs_daily';
    exception when others then null;
    end;
    begin
      perform cron.schedule('vip_cleanup_automation_logs_daily', '40 2 * * *', 'select public.cleanup_automation_logs();');
    exception when others then null;
    end;
    begin
      perform cron.unschedule(jobid) from cron.job where jobname = 'vip_quota_check_hourly';
    exception when others then null;
    end;
    begin
      perform cron.schedule('vip_quota_check_hourly', '7 * * * *', 'select public.check_quota_alerts();');
    exception when others then null;
    end;
  end if;
end $$;

-- ============================================================================
-- 8) Live v6409 verification follow-up: cleanup_listings_lifecycle still had
--    default PUBLIC execute (the old revoke did not touch PUBLIC). It is a
--    security definer function. Keep it for service_role (internal callers
--    and the service-key edge functions) and revoke it from PUBLIC/anon/
--    authenticated.
-- ============================================================================
revoke all on function public.cleanup_listings_lifecycle() from public, anon, authenticated;
grant execute on function public.cleanup_listings_lifecycle() to service_role;

notify pgrst, 'reload schema';
