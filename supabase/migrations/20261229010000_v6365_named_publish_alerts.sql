-- v6.36.5: named publish-stall alerts.
-- Every red section in publish_health() now creates an alert with its name.
-- Idempotent: safe to run more than once.
create or replace function public.check_publish_stall()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_health jsonb := public.publish_health();
  v_sections jsonb := coalesce(v_health->'sections', '[]'::jsonb);
  v_recent int;
  v_inserted int := 0;
  v_sections_alerted int := 0;
  a record;
  s jsonb;
  v_label text;
  v_key text;
begin
  -- Per-admin summary alert when publishing is stalled.
  if coalesce((v_health->>'stalled')::boolean, false) is true then
    select count(*) into v_recent from public.notifications
     where payload->>'kind' = 'publish_stalled' and created_at > now() - interval '6 hours';
    if v_recent = 0 then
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
    end if;
  end if;

  -- One named alert per red section (throttled 6h per section).
  for s in select value from jsonb_array_elements(v_sections) loop
    if coalesce(s->>'status', '') = 'red' then
      v_key := coalesce(s->>'key', 'unknown');
      v_label := coalesce(s->>'label', v_key);
      select count(*) into v_recent from public.notifications
       where payload->>'kind' = 'publish_section_red'
         and payload->>'section' = v_key
         and created_at > now() - interval '6 hours';
      if v_recent = 0 then
        for a in select id from public.profiles where role = 'admin' and status = 'active' limit 50 loop
          insert into public.notifications(title, message, category, target_type, target_user_id, status, payload)
          values (
            'تنبيه: قسم أحمر — ' || v_label,
            'القسم «' || v_label || '» أحمر: لا يوجد نشر ناجح خلال 24 ساعة أو لا يوجد إعلان منشور. آخر نشر: ' ||
              coalesce(s->>'last_published_at', 'لا يوجد') || ' — عدد المنشور: ' || coalesce(s->>'active_count', '0'),
            'system', 'user', a.id, 'sent',
            jsonb_build_object('kind', 'publish_section_red', 'section', v_key, 'label', v_label, 'last_published_at', s->>'last_published_at', 'active_count', s->>'active_count')
          );
          v_inserted := v_inserted + 1;
        end loop;
        v_sections_alerted := v_sections_alerted + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'stalled', coalesce((v_health->>'stalled')::boolean, false), 'notified', v_inserted, 'red_sections_alerted', v_sections_alerted, 'health', v_health);
end;
$$;

revoke all on function public.check_publish_stall() from public, anon, authenticated;
grant execute on function public.check_publish_stall() to service_role;

notify pgrst, 'reload schema';
