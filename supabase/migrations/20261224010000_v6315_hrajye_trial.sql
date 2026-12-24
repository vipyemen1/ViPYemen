-- ============================================================================
-- ViP Yemen v6.31.5 — تجربة مصدر واحد (حراجية / hrajye.com) + سجل أسباب الرفض
-- لا يعيد تفعيل أي مصدر آخر، ولا يلغي الحجر، ولا يحذف أي إعلان مرفوض.
-- ============================================================================

-- 1) سجل أسباب الرفض والاستثناء لكل تشغيل
alter table public.ingest_sources add column if not exists rejected_paths text[];
alter table public.ingest_sources add column if not exists inactive_reason text;
alter table public.ingest_sources add column if not exists fail_count integer not null default 0;
alter table public.ingest_sources add column if not exists last_status text;
alter table public.ingest_logs add column if not exists skipped_non_listing integer not null default 0;
alter table public.ingest_logs add column if not exists skip_reasons jsonb not null default '{}'::jsonb;
alter table public.ingest_logs add column if not exists reject_reasons jsonb not null default '{}'::jsonb;

-- 2) إيقاف كل المصادر غير hrajye.com
update public.ingest_sources
set is_active = false,
    inactive_reason = 'v6.31.5 — تجربة مصدر واحد: حراجية فقط'
where coalesce(url, '') not ilike '%hrajye.com%';

-- 3) دمج "حراج اليمن" و"حراجية" (كلاهما hrajye.com) في مصدر واحد:
--    نُبقي sitemap_opportunities.xml (قائمة الإعلانات فقط بلا صفحات موقع/مدونة/مدن)
update public.ingest_sources
set is_active = false,
    inactive_reason = 'مدموج مع مصدر حراجية (نفس الموقع hrajye.com)'
where coalesce(url, '') ilike '%hrajye.com%'
  and coalesce(url, '') not ilike '%sitemap_opportunities%';

update public.ingest_sources
set name = 'حراجية',
    url = 'https://hrajye.com/sitemap_opportunities.xml',
    type = 'sitemap',
    category = 'e_marketing',
    mixed = true,
    is_active = true,
    inactive_reason = null,
    fail_count = 0,
    last_status = null,
    rejected_paths = array['/blog','/news','/article','/articles','/category','/categories','/tags','/tag','/city','/static','/pages','/sitemap']
where coalesce(url, '') ilike '%hrajye.com%'
  and coalesce(url, '') ilike '%sitemap_opportunities%';

-- إن لم يكن صف حراجية موجوداً أصلاً، أنشئه
insert into public.ingest_sources (name, url, type, category, mixed, is_active, fail_count, rejected_paths)
select 'حراجية', 'https://hrajye.com/sitemap_opportunities.xml', 'sitemap', 'e_marketing', true, true, 0,
       array['/blog','/news','/article','/articles','/category','/categories','/tags','/tag','/city','/static','/pages','/sitemap']
where not exists (
  select 1 from public.ingest_sources where coalesce(url, '') ilike '%hrajye.com/sitemap_opportunities%'
);

-- 4) تأكيد الحجر وإيقاف النشر التلقائي (لا تغيير في الإعلانات المرفوضة)
insert into public.app_config (key, value, updated_at)
values ('automation_control', jsonb_build_object(
  'auto_publish_paused', true,
  'ingest_quarantine_mode', true,
  'paused_by', 'v6315_hrajye_trial',
  'paused_at', now(),
  'reason', 'تجربة مصدر واحد (حراجية) — النشر التلقائي يبقى متوقفاً حتى موافقة المستخدم'
), now())
on conflict (key) do update
set value = coalesce(public.app_config.value, '{}'::jsonb) || jsonb_build_object(
      'auto_publish_paused', true,
      'ingest_quarantine_mode', true,
      'paused_by', 'v6315_hrajye_trial',
      'paused_at', now(),
      'reason', 'تجربة مصدر واحد (حراجية) — النشر التلقائي يبقى متوقفاً حتى موافقة المستخدم'
    ),
    updated_at = now();

-- 5) تقرير الحالة
select name, url, is_active, inactive_reason
from public.ingest_sources
where coalesce(url, '') ilike '%hrajye.com%'
   or is_active = true
order by is_active desc, name;
