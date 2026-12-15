-- Bot profile protection audit log for v6.30.3-hotfix1.
-- Written only by the telegram-admin edge function using the service role.
create table if not exists public.bot_profile_audit (
  id uuid primary key default gen_random_uuid(),
  actor text,
  action text not null,
  field text,
  old_value text,
  new_value text,
  ok boolean not null default true,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists bot_profile_audit_created_at_idx
  on public.bot_profile_audit (created_at desc);

alter table public.bot_profile_audit enable row level security;

-- No public policies: the service role writes and reads this table only.
