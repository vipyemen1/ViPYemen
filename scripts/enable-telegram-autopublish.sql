-- ViP Yemen v6.31.2 — تفعيل النشر التلقائي على قناة تيليجرام وإعادة تشغيل المصادر الموقوفة مؤقتاً.
-- آمن لإعادة التشغيل. لا يحذف أي شيء. يعمل مع مخطط app_config الحالي (المفتاح الأساسي id).

do $$
declare
  v_id bigint;
  v_value jsonb;
  v_has_id boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_config' and column_name = 'id'
  ) into v_has_id;

  -- 1) فك إيقاف النشر التلقائي مع الحفاظ على بقية الإعدادات
  select id, coalesce(value, '{}'::jsonb) into v_id, v_value
  from public.app_config where key = 'automation_control' limit 1;

  if v_id is not null then
    update public.app_config
       set value = coalesce(v_value, '{}'::jsonb) || jsonb_build_object('auto_publish_paused', false),
           updated_at = now()
     where id = v_id;
  elsif v_has_id then
    select coalesce(max(id), 0) + 1 into v_id from public.app_config;
    insert into public.app_config (id, key, value, updated_at)
    values (v_id, 'automation_control', jsonb_build_object('auto_publish_paused', false), now());
  else
    insert into public.app_config (key, value, updated_at)
    values ('automation_control', jsonb_build_object('auto_publish_paused', false), now());
  end if;

  -- 2) إعادة تشغيل المصادر التي أوقفها التنظيف العاجل فقط
  update public.ingest_sources
     set is_active = true,
         inactive_reason = null
   where is_active = false
     and inactive_reason = 'متوقف مؤقتاً: تنظيف عاجل قبل بوابة الجودة';

  -- 3) فك إيقاف القناة إن كانت موقوفة
  select id, coalesce(value, '{}'::jsonb) into v_id, v_value
  from public.app_config where key = 'telegram_channel_state' limit 1;
  if v_id is not null then
    update public.app_config
       set value = coalesce(v_value, '{}'::jsonb) || jsonb_build_object('paused', false),
           updated_at = now()
     where id = v_id;
  end if;
end $$;

-- تحقق:
select key, value from public.app_config where key in ('automation_control', 'telegram_channel_state');
select count(*) as active_sources from public.ingest_sources where is_active = true;
