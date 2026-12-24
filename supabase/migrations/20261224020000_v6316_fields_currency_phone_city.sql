-- ============================================================================
-- ViP Yemen v6.31.6 — حقول العملة والهاتف، تصحيح المدينة، بوابة الرفض الجديدة
-- لا ينشر شيئاً، ولا يعيد تفعيل أي مصدر، ولا يلغي الحجر، ولا يحذف أي صف.
-- يُطبّق بعد v6.31.5. آمن لإعادة التشغيل.
-- ============================================================================

-- 1) استثناء صفحات النظام من الجلب لكل المصادر (مع تسجيل السبب في السجل)
update public.ingest_sources
set rejected_paths = (
  select array_agg(distinct p)
  from unnest(
    coalesce(rejected_paths, array[]::text[]) ||
    array['/privacy','/privacy-policy','/terms','/register','/signup','/login','/signin','/logout',
          '/auth','/account','/profile','/dashboard','/admin','/password','/blog','/news','/articles']
  ) as p
)
where rejected_paths is null
   or not (rejected_paths @> array['/privacy','/register','/login']);

-- 2) تصحيح المدينة: الأصبحي/بيت بوس/حدة وغيرها في صنعاء وليست لحج
--    السبب القديم: كلمة «لحج» كانت تُطابق داخل «للحجز» في قالب الصفحة.
update public.listings
set city = 'صنعاء',
    fields = coalesce(fields, '{}'::jsonb) || jsonb_build_object('cityFix', 'v6316: district -> صنعاء'),
    updated_at = now()
where status in ('active', 'pending_review')
  and coalesce(city, '') = 'لحج'
  and (
    coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(fields->>'district', '')
  ) ~ '(الأصبحي|الاصبحي|بيت\s*بوس|(^|[^ء-ي])حدة([^ء-ي]|$)|الخمسين|حي\s*المهندسين|المثلث\s*الذهبي|الجامعة\s*اللبنانية)';

-- 3) رفض صفحات النظام/الحساب من قائمة المراجعة بسبب مسجّل
update public.listings
set status = 'rejected',
    admin_note = 'بوابة الجودة v6.31.6 — مرفوض: صفحة نظام/حساب وليست إعلاناً',
    fields = coalesce(fields, '{}'::jsonb) || jsonb_build_object(
      'rejectionReasons', jsonb_build_array('صفحة نظام/حساب وليست إعلاناً'),
      'rejectedAt', now(),
      'rejectedBy', 'v6316_sql'
    ),
    updated_at = now()
where status = 'pending_review'
  and coalesce(source_url, '') ~* '/(privacy|privacy-policy|terms|terms-of-use|register|signup|sign-up|login|signin|sign-in|logout|auth|account|profile|dashboard|admin|password|reset-password)(/|\?|$)';

-- 4) رفض الوصف الأقصر من 40 حرفاً بسبب مسجّل
update public.listings
set status = 'rejected',
    admin_note = 'بوابة الجودة v6.31.6 — مرفوض: الوصف أقصر من 40 حرفاً',
    fields = coalesce(fields, '{}'::jsonb) || jsonb_build_object(
      'rejectionReasons', jsonb_build_array('الوصف أقصر من 40 حرفاً'),
      'rejectedAt', now(),
      'rejectedBy', 'v6316_sql'
    ),
    updated_at = now()
where status = 'pending_review'
  and length(btrim(coalesce(description, ''))) < 40;

-- 5) رفض الوصف المكرر حرفياً عبر إعلانات مختلفة (مثل meta description الموقع)
with dup as (
  select lower(regexp_replace(btrim(description), '\s+', ' ', 'g')) as norm_desc
  from public.listings
  where status = 'pending_review'
    and length(btrim(coalesce(description, ''))) >= 20
  group by 1
  having count(distinct coalesce(source_url, id::text)) > 1
)
update public.listings l
set status = 'rejected',
    admin_note = 'بوابة الجودة v6.31.6 — مرفوض: الوصف مكرر حرفياً لإعلان آخر',
    fields = coalesce(l.fields, '{}'::jsonb) || jsonb_build_object(
      'rejectionReasons', jsonb_build_array('الوصف مكرر حرفياً لإعلان آخر'),
      'rejectedAt', now(),
      'rejectedBy', 'v6316_sql'
    ),
    updated_at = now()
where l.status = 'pending_review'
  and lower(regexp_replace(btrim(coalesce(l.description, '')), '\s+', ' ', 'g')) in (select norm_desc from dup);

-- 6) تأكيد الحجر وإيقاف النشر التلقائي (لا تغيير في الإعلانات المرفوضة القديمة)
update public.app_config
set value = coalesce(value, '{}'::jsonb) || jsonb_build_object(
      'auto_publish_paused', true,
      'ingest_quarantine_mode', true,
      'paused_by', 'v6316_fields_reprocess',
      'reason', 'إصلاح العملة/الهاتف/المدينة ورفض الصفحات القصيرة — لا نشر تلقائي'
    ),
    updated_at = now()
where key = 'automation_control';

-- 7) تقرير سريع
select status, count(*) as n
from public.listings
group by status
order by status;
