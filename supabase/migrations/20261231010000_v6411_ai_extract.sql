-- v6.42.0: AI listing extraction gateway (Poe) — usage log + feature config.
-- 1) ai_usage: one row per call (who, when, duration, success/failure code).
--    Written only by the ai-extract-listing Edge Function (service_role).
--    Admins can read it; anon/authenticated cannot write it.
-- 2) app_config/ai_extract: feature switch, model name, daily limit and max
--    text length. The Edge Function reads this row on every call, so the
--    switch in the admin app takes effect immediately.
-- Idempotent: safe to run more than once. Apply after 20261231000000_v6410.

create table if not exists public.ai_usage (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null default 'extract_listing',
  model text,
  duration_ms integer not null default 0,
  success boolean not null default false,
  error_code text,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_created_idx on public.ai_usage(user_id, created_at desc);
create index if not exists ai_usage_created_idx on public.ai_usage(created_at desc);

alter table public.ai_usage enable row level security;

drop policy if exists "ai_usage_admin_read" on public.ai_usage;
create policy "ai_usage_admin_read" on public.ai_usage
  for select to authenticated using (public.is_admin());

revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;
grant usage, select on sequence public.ai_usage_id_seq to service_role;

-- Seed the feature config once. Works with both app_config schemas
-- (key primary key, or integer id primary key with no default).
do $$
declare
  v_cfg jsonb := jsonb_build_object(
    'enabled', true,
    'model', 'gemini-3.5-flash-lite',
    'daily_limit', 30,
    'max_chars', 8000
  );
  v_id bigint;
begin
  if not exists (select 1 from public.app_config where key = 'ai_extract') then
    begin
      insert into public.app_config(key, value) values ('ai_extract', v_cfg);
    exception when others then
      begin
        select coalesce(max(id), 0) + 1 into v_id from public.app_config;
        insert into public.app_config(id, key, value) values (v_id, 'ai_extract', v_cfg);
      exception when others then
        null;
      end;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';
