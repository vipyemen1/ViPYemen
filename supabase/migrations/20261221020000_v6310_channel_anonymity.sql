-- v6.30.10: Telegram channel id normalization + default anonymity config.
-- 1) Channel ids: a positive channel/supergroup id that starts with 100 becomes
--    negative (100441201882 -> -100441201882). Applied on read and save in the
--    edge functions, and here for existing stored rows.
-- 2) app_config/anonymity default is seeded so the feature works without manual setup.
-- 3) notifications.status column used by the admin app is added if missing.

create extension if not exists pgcrypto;

alter table public.app_config add column if not exists updated_at timestamptz not null default now();
alter table public.notifications add column if not exists status text not null default 'sent';
alter table public.notifications add column if not exists updated_at timestamptz not null default now();

create or replace function public.normalize_telegram_chat_id(p_value text)
returns text language plpgsql immutable as $$
declare
  v text;
  m text;
begin
  v := btrim(coalesce(p_value, ''));
  if v = '' then return null; end if;
  v := regexp_replace(v, '\s+', '', 'g');
  m := substring(v from 't\.me/([A-Za-z0-9_]+)');
  if m is not null then return '@' || lower(m); end if;
  if left(v, 1) = '@' then return '@' || lower(substring(v from 2)); end if;
  if left(v, 1) = '+' then v := substring(v from 2); end if;
  if v ~ '^[0-9]+$' then
    v := regexp_replace(v, '^0+(?=[0-9])', '');
    if left(v, 3) = '100' and length(v) >= 10 then return '-' || v; end if;
    return v;
  end if;
  return v;
end;
$$;

-- Fix existing rows: telegram_channel and any telegram/channel-like app_config object.
do $$
declare
  r record;
  v jsonb;
  k text;
  new_arr jsonb;
begin
  for r in
    select key, value from public.app_config
    where jsonb_typeof(value) = 'object'
      and (key ilike '%telegram%' or key ilike '%channel%')
  loop
    v := r.value;
    foreach k in array array['chat_id', 'chatId', 'channel_id', 'channelId'] loop
      if v ? k and jsonb_typeof(v -> k) = 'string' then
        v := jsonb_set(v, array[k], to_jsonb(public.normalize_telegram_chat_id(v ->> k)));
      end if;
    end loop;
    foreach k in array array['chat_ids', 'chatIds'] loop
      if v ? k and jsonb_typeof(v -> k) = 'array' then
        select jsonb_agg(public.normalize_telegram_chat_id(x) order by ord)
          into new_arr
          from jsonb_array_elements_text(v -> k) with ordinality as t(x, ord)
          where public.normalize_telegram_chat_id(x) is not null;
        v := jsonb_set(v, array[k], coalesce(new_arr, '[]'::jsonb));
      end if;
    end loop;
    if v is distinct from r.value then
      update public.app_config set value = v, updated_at = now() where key = r.key;
    end if;
  end loop;
end;
$$;

-- Seed the default anonymity config; keep any existing custom keys.
-- Live app_config.key has no unique constraint, so ON CONFLICT (key) fails
-- with 42P10. Update existing rows, then insert only when the key is missing.
update public.app_config
   set value = jsonb_build_object(
         'enabled', true,
         'hide_source_name', true,
         'hide_source_url', true,
         'display_label', 'مصدر موثوق'
       ) || case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end,
       updated_at = now()
 where key = 'anonymity';

insert into public.app_config (key, value, updated_at)
select 'anonymity',
       jsonb_build_object(
         'enabled', true,
         'hide_source_name', true,
         'hide_source_url', true,
         'display_label', 'مصدر موثوق',
         'updated_at', now()
       ),
       now()
where not exists (select 1 from public.app_config where key = 'anonymity');
