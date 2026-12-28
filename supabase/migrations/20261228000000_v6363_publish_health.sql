-- v6.36.3: fix the silent publishing stop and add publishing health.
-- 1) Re-enable quality-gated auto-publish (explicit kill switch only).
-- 2) publish_health(): last successful publish per section + stall alerts.
-- Idempotent: safe to run more than once.

create extension if not exists pgcrypto;

-- 1) Auto-publish is ON by default. Admin can still stop it by setting
--    app_config/automation_control.auto_publish_paused = true.
--    ingestion itself is never stopped by this key (new items go to review).
update public.app_config
   set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end)
               || jsonb_build_object(
                    'auto_publish_paused', false,
                    'gate_auto_publish', true,
                    'ingest_quarantine_mode', false,
                    'paused_by', null,
                    'reason', 'v6.36.3: quality-gated auto-publish enabled'
                  ),
       updated_at = now()
 where key = 'automation_control';

do $$
declare
  v_value jsonb := jsonb_build_object(
    'auto_publish_paused', false,
    'gate_auto_publish', true,
    'ingest_quarantine_mode', false,
    'reason', 'v6.36.3: quality-gated auto-publish enabled'
  );
  v_has_id boolean;
  v_id_type text;
  v_id bigint;
begin
  if exists (select 1 from public.app_config where key = 'automation_control') then
    return;
  end if;
  select exists(
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_config' and column_name = 'id'
  ) into v_has_id;
  if not v_has_id then
    insert into public.app_config (key, value, updated_at)
    values ('automation_control', v_value, now());
    return;
  end if;
  select data_type into v_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'app_config' and column_name = 'id';
  if v_id_type = 'uuid' then
    insert into public.app_config (id, key, value, updated_at)
    values (gen_random_uuid(), 'automation_control', v_value, now());
  elsif v_id_type in ('text', 'character varying') then
    insert into public.app_config (id, key, value, updated_at)
    values (gen_random_uuid()::text, 'automation_control', v_value, now());
  else
    execute 'select coalesce(max(id), 0) + 1 from public.app_config' into v_id;
    execute 'insert into public.app_config (id, key, value, updated_at) values ($1, $2, $3, $4)'
      using v_id, 'automation_control', v_value, now();
  end if;
end $$;

-- 2) Publishing health: one source of truth for web and admin app.
create or replace function public.publish_health()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sections jsonb := '[]'::jsonb;
  v_rows jsonb;
  v_last_ingest timestamptz;
  v_last_ingest_status text;
  v_last_ingest_err text;
  v_paused boolean := false;
  v_any_recent boolean := false;
  v_alerts jsonb := '[]'::jsonb;
  v_stalled boolean;
  r record;
begin
  for r in
    select * from (values
      ('jobs', 'إعلانات التوظيف'),
      ('real_estate', 'العقارات'),
      ('e_marketing', 'التسويق الإلكتروني'),
      ('software', 'البرمجيات')
    ) as t(key, label)
  loop
    select jsonb_build_object(
      'key', r.key,
      'label', r.label,
      'last_published_at', max(coalesce(published_at, created_at)),
      'active_count', count(*) filter (where status = 'active')
    ) into v_rows
    from public.listings
    where status = 'active'
      and (
        category = r.key
        or (r.key = 'e_marketing' and category in ('emarket', 'emarketing', 'marketing', 'e-marketing'))
        or (r.key = 'real_estate' and category in ('realestate', 'real-estate', 'aqar'))
      );

    v_rows := jsonb_set(v_rows, '{status}', to_jsonb(
      case
        when (v_rows->>'last_published_at') is null then 'red'
        when ((v_rows->>'last_published_at')::timestamptz < now() - interval '24 hours') then 'red'
        when ((v_rows->>'last_published_at')::timestamptz < now() - interval '6 hours') then 'amber'
        else 'green'
      end));
    if (v_rows->>'status') <> 'red' then v_any_recent := true; end if;
    v_sections := v_sections || jsonb_build_array(v_rows);
  end loop;

  select started_at, status, error into v_last_ingest, v_last_ingest_status, v_last_ingest_err
  from public.automation_runs where run_type = 'auto_ingest' order by started_at desc limit 1;

  begin
    select coalesce((value->>'auto_publish_paused')::boolean, false) into v_paused
    from public.app_config where key = 'automation_control';
  exception when others then v_paused := false; end;
  v_paused := coalesce(v_paused, false);

  v_stalled := (not v_any_recent) or v_last_ingest is null or v_last_ingest < now() - interval '90 minutes' or v_paused;
  if not v_any_recent then v_alerts := v_alerts || to_jsonb('لا يوجد نشر جديد ناجح خلال آخر 24 ساعة'::text); end if;
  if v_last_ingest is null then v_alerts := v_alerts || to_jsonb('لم يُسجَّل أي تشغيل جلب بعد'::text);
  elsif v_last_ingest < now() - interval '90 minutes' then v_alerts := v_alerts || to_jsonb('آخر تشغيل جلب أقدم من 90 دقيقة'::text); end if;
  if v_paused then v_alerts := v_alerts || to_jsonb('النشر التلقائي موقوف بمفتاح auto_publish_paused'::text); end if;

  return jsonb_build_object(
    'ok', true,
    'checked_at', now(),
    'sections', v_sections,
    'stalled', v_stalled,
    'alerts', v_alerts,
    'auto_publish_paused', v_paused,
    'last_ingest_at', v_last_ingest,
    'last_ingest_status', v_last_ingest_status,
    'last_ingest_error', v_last_ingest_err
  );
end;
$$;

revoke all on function public.publish_health() from public, anon;
grant execute on function public.publish_health() to authenticated, service_role;

-- 3) Admin alert helper: called by the cron/automation so a stall is never silent.
create or replace function public.check_publish_stall()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_health jsonb := public.publish_health();
  v_recent int;
  v_inserted int := 0;
  a record;
begin
  if coalesce((v_health->>'stalled')::boolean, false) is not true then
    return jsonb_build_object('ok', true, 'stalled', false, 'notified', 0);
  end if;
  select count(*) into v_recent from public.notifications
   where payload->>'kind' = 'publish_stalled' and created_at > now() - interval '6 hours';
  if v_recent > 0 then
    return jsonb_build_object('ok', true, 'stalled', true, 'notified', 0, 'reason', 'already_notified');
  end if;
  for a in select id from public.profiles where role = 'admin' and status = 'active' limit 50 loop
    insert into public.notifications(title, message, category, target_type, target_user_id, status, payload)
    values (
      'تنبيه: توقف النشر التلقائي',
      'النشر متوقف أو متأخر. ' || coalesce(v_health->>'alerts', '[]'),
      'system', 'user', a.id, 'sent',
      jsonb_build_object('kind', 'publish_stalled', 'health', v_health)
    );
    v_inserted := v_inserted + 1;
  end loop;
  return jsonb_build_object('ok', true, 'stalled', true, 'notified', v_inserted, 'health', v_health);
end;
$$;

revoke all on function public.check_publish_stall() from public, anon, authenticated;
grant execute on function public.check_publish_stall() to service_role;

notify pgrst, 'reload schema';
