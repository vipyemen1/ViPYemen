-- ============================================================================
-- v6.35.0 draft — user promotions + strict moderation (NEEDS OWNER APPROVAL)
-- لم يُنفَّذ. لا يُنفَّذ إلا بعد موافقة المالك الصريحة على هذا النص.
-- لا حذف لإعلانات المصادر المجلوبة (أرشفة فقط). الحذف لليدوي المخالف فقط.
-- يعتمد على الجداول القائمة: listings, notifications, admin_audit_logs,
-- ingest_logs, profiles, is_admin(), set_updated_at().
-- ============================================================================

begin;

-- 1) طلبات العروض اليدوية من المستخدمين
create table if not exists public.user_promotions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text not null,
  images jsonb not null default '[]'::jsonb,
  price numeric,
  currency text,
  city text,
  contact_phone text,
  duration_days integer not null default 7 check (duration_days between 1 and 90),
  -- الأقسام الفعلية في الكود: /jobs, /real-estate, /emarket (e_marketing|emarket),
  -- /software, /offers. general احتياطي قديم.
  category text not null check (category in ('jobs','real_estate','e_marketing','emarket','software','offers','general')),
  constraint user_promotions_price_currency_check check (price is not null or currency is null),
  listing_id uuid references public.listings(id) on delete set null,
  -- v6.35.0: needs_edit أُضيفت لدورة الحياة.
  status text not null default 'pending_review'
    check (status in ('pending_review','needs_edit','approved','rejected','published','archived')),
  rejection_reason text,
  admin_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_promotions_status_created_idx on public.user_promotions(status, created_at desc);
create index if not exists user_promotions_category_idx on public.user_promotions(category, status);
create index if not exists user_promotions_user_idx on public.user_promotions(user_id, created_at desc);

drop trigger if exists trg_user_promotions_updated_at on public.user_promotions;
create trigger trg_user_promotions_updated_at
  before update on public.user_promotions
  for each row execute function public.set_updated_at();

-- 2) سجل نشر كامل
create table if not exists public.user_promotion_publish_log (
  id bigserial primary key,
  promotion_id uuid not null references public.user_promotions(id) on delete cascade,
  channel text not null,
  target text,
  status text not null default 'sent' check (status in ('sent','failed','pending')),
  message_id text,
  direct_link text,
  error_message text,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now()
);
create index if not exists user_promotion_publish_log_promo_idx on public.user_promotion_publish_log(promotion_id, published_at desc);

-- 3) v6.35.0: سجل رقابة غير قابل للتعديل أو الحذف
create table if not exists public.moderation_audit_log (
  id bigserial primary key,
  entity_type text not null check (entity_type in ('listing','promotion')),
  entity_id text not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  action text not null,
  status_before text,
  status_after text,
  reason text,
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists moderation_audit_entity_idx on public.moderation_audit_log(entity_type, entity_id, created_at desc);
create index if not exists moderation_audit_created_idx on public.moderation_audit_log(created_at desc);

create or replace function public.moderation_audit_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'moderation_audit_log is append-only';
end;
$$;

drop trigger if exists trg_moderation_audit_no_update on public.moderation_audit_log;
create trigger trg_moderation_audit_no_update
  before update or delete on public.moderation_audit_log
  for each row execute function public.moderation_audit_immutable();

alter table public.moderation_audit_log enable row level security;
drop policy if exists moderation_audit_admin_read on public.moderation_audit_log;
create policy moderation_audit_admin_read on public.moderation_audit_log
  for select to authenticated using (public.is_admin());
-- الإدخال فقط عبر service_role أو الدوال security definer أدناه.

-- 4) تسجيل تلقائي لأي تغيير حالة/حذف على listings
create or replace function public.log_listing_moderation()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_action text;
  v_before text;
  v_after text;
  v_changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    v_action := 'create'; v_before := null; v_after := new.status;
  elsif tg_op = 'DELETE' then
    v_action := 'delete'; v_before := old.status; v_after := null;
  else
    if new.status is distinct from old.status then
      v_action := 'status_change'; v_before := old.status; v_after := new.status;
    elsif new.title is distinct from old.title then v_changes := v_changes || jsonb_build_object('title', jsonb_build_object('from', old.title, 'to', new.title));
    end if;
    if new.description is distinct from old.description then v_changes := v_changes || jsonb_build_object('description', true); end if;
    if new.price is distinct from old.price then v_changes := v_changes || jsonb_build_object('price', jsonb_build_object('from', old.price, 'to', new.price)); end if;
    if new.currency is distinct from old.currency then v_changes := v_changes || jsonb_build_object('currency', jsonb_build_object('from', old.currency, 'to', new.currency)); end if;
    if new.city is distinct from old.city then v_changes := v_changes || jsonb_build_object('city', jsonb_build_object('from', old.city, 'to', new.city)); end if;
    if new.image_url is distinct from old.image_url then v_changes := v_changes || jsonb_build_object('image_url', true); end if;
    if v_action is null and v_changes = '{}'::jsonb then return new; end if;
    if v_action is null then v_action := 'edit'; v_before := old.status; v_after := new.status; end if;
  end if;
  insert into public.moderation_audit_log(entity_type, entity_id, actor_id, action, status_before, status_after, reason, changes)
  values ('listing', coalesce(new.id, old.id)::text, auth.uid(), v_action, v_before, v_after,
          coalesce(new.admin_note, old.admin_note), v_changes);
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_moderation_log_listings on public.listings;
create trigger trg_moderation_log_listings
  after insert or update or delete on public.listings
  for each row execute function public.log_listing_moderation();

-- 5) حذف اليدوي المخالف فقط: المجلوب يُرفض الحذف ويُوجَّه للأرشفة
create or replace function public.delete_manual_listing(p_listing_id uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_origin text; v_status text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select origin, status into v_origin, v_status from public.listings where id = p_listing_id;
  if not found then raise exception 'listing not found'; end if;
  if coalesce(v_origin, '') = 'auto_ingest' then
    raise exception 'auto-ingested listings are archived, never deleted';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason is required'; end if;
  insert into public.moderation_audit_log(entity_type, entity_id, actor_id, action, status_before, status_after, reason)
  values ('listing', p_listing_id::text, auth.uid(), 'delete_manual', v_status, null, p_reason);
  delete from public.listings where id = p_listing_id;
  return true;
end;
$$;
revoke all on function public.delete_manual_listing(uuid, text) from public;
grant execute on function public.delete_manual_listing(uuid, text) to authenticated;

-- 6) RLS: اليدوي المعلّق لا يظهر إلا لصاحبه أو الأدمن؛ الجمهور يرى active فقط
alter table public.user_promotions enable row level security;
alter table public.user_promotion_publish_log enable row level security;

drop policy if exists user_promotions_select_own on public.user_promotions;
create policy user_promotions_select_own on public.user_promotions
  for select using (user_id = auth.uid());

drop policy if exists user_promotions_insert_own on public.user_promotions;
create policy user_promotions_insert_own on public.user_promotions
  for insert with check (user_id = auth.uid() and status = 'pending_review');

drop policy if exists user_promotions_update_own_pending on public.user_promotions;
create policy user_promotions_update_own_pending on public.user_promotions
  for update using (user_id = auth.uid() and status in ('pending_review','needs_edit'))
  with check (user_id = auth.uid() and status in ('pending_review','needs_edit'));

drop policy if exists user_promotions_admin_all on public.user_promotions;
create policy user_promotions_admin_all on public.user_promotions
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists user_promotion_publish_log_admin on public.user_promotion_publish_log;
create policy user_promotion_publish_log_admin on public.user_promotion_publish_log
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists user_promotion_publish_log_select_own on public.user_promotion_publish_log;
create policy user_promotion_publish_log_select_own on public.user_promotion_publish_log
  for select using (exists (select 1 from public.user_promotions p where p.id = promotion_id and p.user_id = auth.uid()));

-- 7) إشعار المستخدم بالنتيجة (آمن: لا يُفشل تغيير الحالة)
create or replace function public.notify_user_promotion_result()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then return new; end if;
  if new.status is distinct from old.status and new.status in ('needs_edit','approved','rejected','published','archived') then
    begin
      if to_regclass('public.notifications') is not null then
        insert into public.notifications(title, message, category, target_type, target_user_id, payload, created_at)
        values (
          case new.status
            when 'needs_edit' then 'مطلوب تعديل عرضك'
            when 'approved' then 'تم قبول عرضك'
            when 'rejected' then 'تم رفض عرضك'
            when 'published' then 'تم نشر عرضك'
            when 'archived' then 'تمت أرشفة عرضك'
          end,
          coalesce(new.rejection_reason, new.admin_note, ''),
          'promotion', 'user', new.user_id,
          jsonb_build_object('promotion_id', new.id, 'status', new.status), now()
        );
      end if;
    exception when others then
      raise warning 'notify_user_promotion_result skipped: %', sqlerrm;
    end;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_user_promotion_result on public.user_promotions;
create trigger trg_notify_user_promotion_result
  after update on public.user_promotions
  for each row execute function public.notify_user_promotion_result();

commit;
