-- 🏭 مستودع الأحداث — طبقة التوزيع الآمنة بين Convex و Supabase
-- =================================================================
-- الدور: Convex يبقى **مصدر الحقيقة الوحيد** لكل البيانات الحيّة
-- (طلبات · عروض · إعلانات · عقود · مستخدمون · جلسات). أما هذه الطبقة
-- فتستقبل **نسخاً من السجلات التجميعية فقط** (append-only) التي تنمو بلا
-- سقف وتستهلك حصة التخزين المجانية في Convex:
--
--   emailLog · archiveLog · channelPauseLog · loginAttempts · platformUsage
--
-- القواعد:
--   1. إضافية (additive) بالكامل — لا تمسّ أي جدول قائم.
--   2. idempotent — المفتاح الفريد (source, convex_id) يجعل إعادة المحاولة
--      آمنة تماماً (upsert)، فلا تُكرَّر السجلات ولا تضيع عند انقطاع.
--   3. مغلقة أمنياً — RLS مفعّل بلا أي سياسة، وصلاحيات anon/authenticated
--      مُلغاة: الخدمة وحدها (service_role) تكتب وتقرأ. لا وصول من المتصفح.
--   4. مؤشر زمني على التصنيف لاستعلامات التحليلات والتتبّع التاريخي.

create table if not exists public.event_warehouse (
  id           bigint generated always as identity primary key,
  source       text        not null,
  convex_id    text        not null,
  created_at   double precision not null,          -- Convex _creationTime (ms)
  payload      jsonb       not null,
  mirrored_at  timestamptz not null default now(),
  unique (source, convex_id)
);

comment on table public.event_warehouse is
  'مرآة السجلات التجميعية من Convex — مصدر الحقيقة باقٍ في Convex، وهذه نسخة أرشيفية دائمة.';

create index if not exists event_warehouse_source_created_idx
  on public.event_warehouse (source, created_at desc);

-- 🔑 اسم المؤشر لا يُسبَّق بلاحقة سكيما (PostgreSQL يرفضها: "No schema name
--    can be included here") — لهذا يُكتب الاسم مجرّداً مع IF NOT EXISTS.
create index if not exists event_warehouse_payload_idx
  on public.event_warehouse using gin (payload);

-- مؤشر التقدّم لكل مصدر: يقرأ action المزامنة منه ثم يكتب ما بعده.
create table if not exists public.mirror_cursor (
  source      text primary key,
  cursor      double precision not null default 0,
  updated_at  timestamptz not null default now()
);

comment on table public.mirror_cursor is
  'نقطة تقدّم المزامنة لكل جدول: أعلى _creationTime نُسِخ حتى الآن.';

-- 🔒 إغلاق أمني: RLS مفعّل بلا سياسة = لا وصول لـ anon/authenticated،
--    وإلغاء الصلاحيات يمنع حتى الاستعلام عبر PostgREST لمن لا يملك المفتاح.
alter table public.event_warehouse enable row level security;
alter table public.mirror_cursor    enable row level security;

revoke all on public.event_warehouse from anon, authenticated;
revoke all on public.mirror_cursor    from anon, authenticated;
