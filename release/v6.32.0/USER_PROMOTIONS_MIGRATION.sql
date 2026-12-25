-- مسودة هجرة v6.32.0 — الإعلانات الترويجية والعروض اليدوية من المستخدمين (بنود 4-10)
-- حالة: بانتظار موافقة المالك. لم تُنفَّذ ولا تُنفَّذ إلا بعد موافقة صريحة.
-- لا حذف لأي جدول أو صف. لا تغيير على الحجر أو إيقاف النشر التلقائي.
-- تعتمد على: public.listings، public.profiles، public.is_admin()، public.app_config.

begin;

-- 1) جدول طلبات العروض/الإعلانات اليدوية من المستخدمين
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
  -- v6.33.0: price is null => currency must be null (no currency without a price).
  -- Categories match the platform's real sections: /jobs, /real-estate, /emarket
  -- (stored as e_marketing/emarket), /software and /offers.
  category text not null check (category in ('jobs','real_estate','e_marketing','emarket','software','offers','general')),
  constraint user_promotions_price_currency_check check (price is not null or currency is null),
  listing_id uuid references public.listings(id) on delete set null,
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','rejected','published','archived')),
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

-- 2) سجل نشر كامل لكل قناة/صفحة/مجموعة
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

-- 3) RLS: المستخدم يرى طلباته فقط، الجمهور لا يرى شيئاً، الأدمن يرى الكل ويعدّل
alter table public.user_promotions enable row level security;
alter table public.user_promotion_publish_log enable row level security;

drop policy if exists user_promotions_select_own on public.user_promotions;
create policy user_promotions_select_own on public.user_promotions
  for select using (user_id = auth.uid());

drop policy if exists user_promotions_insert_own on public.user_promotions;
create policy user_promotions_insert_own on public.user_promotions
  for insert with check (user_id = auth.uid() and status = 'pending_review');

drop policy if exists user_promotions_admin_all on public.user_promotions;
create policy user_promotions_admin_all on public.user_promotions
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists user_promotion_publish_log_admin on public.user_promotion_publish_log;
create policy user_promotion_publish_log_admin on public.user_promotion_publish_log
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists user_promotion_publish_log_select_own on public.user_promotion_publish_log;
create policy user_promotion_publish_log_select_own on public.user_promotion_publish_log
  for select using (
    exists (select 1 from public.user_promotions p where p.id = promotion_id and p.user_id = auth.uid())
  );

-- 4) إشعار المستخدم بالنتيجة (يستخدم جدول الإشعارات الموجود إن وُجد)
-- v6.33.0: الإشعار لا يُفشل تحديث الحالة أبداً:
--   • يتخطى الإدخال عندما يكون user_id فارغاً (null).
--   • الإدخال محمي بـ exception handler، فأي خطأ في جدول الإشعارات يُتجاهل
--     ويُكمل تحديث الحالة بنجاح.
--   • الأعمدة تطابق جدول public.notifications الفعلي (v6280 init):
--     title, message, category, target_type, target_user_id, payload, created_at.
create or replace function public.notify_user_promotion_result()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    return new;
  end if;
  if new.status is distinct from old.status and new.status in ('approved','rejected','published','archived') then
    begin
      if to_regclass('public.notifications') is not null then
        insert into public.notifications(title, message, category, target_type, target_user_id, payload, created_at)
        values (
          case new.status
            when 'approved' then 'تم قبول عرضك'
            when 'rejected' then 'تم رفض عرضك'
            when 'published' then 'تم نشر عرضك'
            when 'archived' then 'تمت أرشفة عرضك'
            else 'تحديث عرضك'
          end,
          coalesce(new.rejection_reason, new.admin_note, ''),
          'promotion',
          'user',
          new.user_id,
          jsonb_build_object('promotion_id', new.id, 'status', new.status),
          now()
        );
      end if;
    exception when others then
      -- Never block the promotion status update because of a notification error.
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
