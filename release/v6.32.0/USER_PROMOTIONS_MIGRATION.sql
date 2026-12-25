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
  promotion_id uuid not null references public.user_promotions(id) on delete restrict,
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

-- 4) تسجيل رقابة على listings (v6.36.0: يستثني auto_ingest تماماً؛ الحذف اليدوي يسجله function فقط)
-- تم التحقق من المخطط الفعلي: listings فيه origin (default 'auto_ingest')، admin_note، image_url،
-- fields jsonb، updated_at (migrations 20261208000000 و20261209000000 و20261221000000).
create or replace function public.log_listing_moderation()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_action text;
  v_before text;
  v_after text;
  v_origin text;
  v_changes jsonb := '{}'::jsonb;
begin
  -- v6.36.0: الإدخال الآلي والجلب لا يُسجلان (يمنع تضخم الجدول).
  if tg_op = 'INSERT' then return new; end if;
  v_origin := coalesce(case when tg_op = 'DELETE' then old.origin else new.origin end, '');
  if v_origin = 'auto_ingest' then
    -- auto_ingest لا يُسجل إلا الحذف غير المتوقع (لا يُحذف عادة).
    if tg_op <> 'DELETE' then return coalesce(new, old); end if;
    insert into public.moderation_audit_log(entity_type, entity_id, actor_id, action, status_before, status_after, reason)
    values ('listing', old.id::text, auth.uid(), 'delete_auto_forbidden', old.status, null, 'auto_ingest');
    return old;
  end if;
  if tg_op = 'DELETE' then
    -- الحذف اليدوي يُسجل مرة واحدة داخل delete_manual_listing؛ لا نكرره هنا.
    return old;
  end if;
  if new.status is distinct from old.status then
    v_action := 'status_change'; v_before := old.status; v_after := new.status;
  else
    if new.title is distinct from old.title then v_changes := v_changes || jsonb_build_object('title', jsonb_build_object('from', old.title, 'to', new.title)); end if;
    if new.description is distinct from old.description then v_changes := v_changes || jsonb_build_object('description', true); end if;
    if new.price is distinct from old.price then v_changes := v_changes || jsonb_build_object('price', jsonb_build_object('from', old.price, 'to', new.price)); end if;
    if new.currency is distinct from old.currency then v_changes := v_changes || jsonb_build_object('currency', jsonb_build_object('from', old.currency, 'to', new.currency)); end if;
    if new.city is distinct from old.city then v_changes := v_changes || jsonb_build_object('city', jsonb_build_object('from', old.city, 'to', new.city)); end if;
    if new.image_url is distinct from old.image_url then v_changes := v_changes || jsonb_build_object('image_url', true); end if;
    if new.admin_note is distinct from old.admin_note then v_changes := v_changes || jsonb_build_object('admin_note', jsonb_build_object('from', old.admin_note, 'to', new.admin_note)); end if;
    if v_changes = '{}'::jsonb then return new; end if;
    v_action := 'edit'; v_before := old.status; v_after := new.status;
  end if;
  insert into public.moderation_audit_log(entity_type, entity_id, actor_id, action, status_before, status_after, reason, changes)
  values ('listing', new.id::text, auth.uid(), v_action, v_before, v_after, new.admin_note, v_changes);
  return new;
end;
$$;

drop trigger if exists trg_moderation_log_listings on public.listings;
create trigger trg_moderation_log_listings
  after update or delete on public.listings
  for each row execute function public.log_listing_moderation();

-- 4b) سجل رقابة على user_promotions (status/edit/delete)
create or replace function public.log_promotion_moderation()
returns trigger
language plpgsql security definer set search_path = public as $$
declare v_changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then return new; end if;
  if tg_op = 'DELETE' then
    insert into public.moderation_audit_log(entity_type, entity_id, actor_id, action, status_before, status_after, reason, changes)
    values ('promotion', old.id::text, auth.uid(), 'delete', old.status, null, old.rejection_reason, jsonb_build_object('title', old.title));
    return old;
  end if;
  if new.status is distinct from old.status or new.title is distinct from old.title
     or new.description is distinct from old.description or new.price is distinct from old.price
     or new.currency is distinct from old.currency or new.city is distinct from old.city
     or new.images is distinct from old.images or new.contact_phone is distinct from old.contact_phone
     or new.category is distinct from old.category or new.duration_days is distinct from old.duration_days
     or new.listing_id is distinct from old.listing_id or new.rejection_reason is distinct from old.rejection_reason
     or new.admin_note is distinct from old.admin_note then
    if new.title is distinct from old.title then v_changes := v_changes || jsonb_build_object('title', jsonb_build_object('from', old.title, 'to', new.title)); end if;
    if new.description is distinct from old.description then v_changes := v_changes || jsonb_build_object('description', true); end if;
    if new.price is distinct from old.price then v_changes := v_changes || jsonb_build_object('price', jsonb_build_object('from', old.price, 'to', new.price)); end if;
    if new.currency is distinct from old.currency then v_changes := v_changes || jsonb_build_object('currency', jsonb_build_object('from', old.currency, 'to', new.currency)); end if;
    if new.city is distinct from old.city then v_changes := v_changes || jsonb_build_object('city', jsonb_build_object('from', old.city, 'to', new.city)); end if;
    if new.images is distinct from old.images then v_changes := v_changes || jsonb_build_object('images', true); end if;
    if new.contact_phone is distinct from old.contact_phone then v_changes := v_changes || jsonb_build_object('contact_phone', jsonb_build_object('from', old.contact_phone, 'to', new.contact_phone)); end if;
    if new.category is distinct from old.category then v_changes := v_changes || jsonb_build_object('category', jsonb_build_object('from', old.category, 'to', new.category)); end if;
    if new.duration_days is distinct from old.duration_days then v_changes := v_changes || jsonb_build_object('duration_days', jsonb_build_object('from', old.duration_days, 'to', new.duration_days)); end if;
    if new.listing_id is distinct from old.listing_id then v_changes := v_changes || jsonb_build_object('listing_id', jsonb_build_object('from', old.listing_id, 'to', new.listing_id)); end if;
    if new.rejection_reason is distinct from old.rejection_reason then v_changes := v_changes || jsonb_build_object('rejection_reason', true); end if;
    if new.admin_note is distinct from old.admin_note then v_changes := v_changes || jsonb_build_object('admin_note', true); end if;
    insert into public.moderation_audit_log(entity_type, entity_id, actor_id, action, status_before, status_after, reason, changes)
    values ('promotion', new.id::text, auth.uid(), case when new.status is distinct from old.status then 'status_change' else 'edit' end,
            old.status, new.status, coalesce(new.rejection_reason, new.admin_note), v_changes);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_moderation_log_promotions on public.user_promotions;
create trigger trg_moderation_log_promotions
  after update or delete on public.user_promotions
  for each row execute function public.log_promotion_moderation();

-- 4c) v6.36.0: تقييد تحديث المستخدم لحقول آمنة فقط ومنع تغيير listing_id/status
create or replace function public.guard_user_promotion_update()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- v6.38.0: service_role (automation/workers) is exempt from the user-update guard.
  if public.is_admin() or auth.role() = 'service_role' or current_user in ('service_role','postgres') then return new; end if;
  if new.user_id is distinct from old.user_id
     or new.listing_id is distinct from old.listing_id
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.published_at is distinct from old.published_at
     or new.expires_at is distinct from old.expires_at
     or new.created_at is distinct from old.created_at
     or new.rejection_reason is distinct from old.rejection_reason
     or new.admin_note is distinct from old.admin_note then
    raise exception 'حقول غير قابلة للتعديل من المستخدم';
  end if;
  if old.status not in ('pending_review','needs_edit') then
    raise exception 'لا يمكن تعديل عرض خارج حالتي الانتظار أو التعديل';
  end if;
  if new.status is distinct from old.status and not (old.status = 'needs_edit' and new.status = 'pending_review') then
    raise exception 'المستخدم لا يغير الحالة إلا من needs_edit إلى pending_review';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_user_promotion_update on public.user_promotions;
create trigger trg_guard_user_promotion_update
  before update on public.user_promotions
  for each row execute function public.guard_user_promotion_update();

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
