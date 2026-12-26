# v6.40.0 — فشل فحص حماية الحقول الإدارية (تفصيل كامل)

- الوقت: 2026-12-26T02:20:31Z
- التقرير الرئيسي: `release/v6.40.0/MODERATION_LIVE_REPORT.md` و`MODERATION_LIVE_REPORT.json`
- نتيجة SQL: نُفذ الملف المعتمد `release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql` كما هو (HTTP 201).
- الفحوص الناجحة: تنفيذ SQL، إنشاء عرض وحجزه pending_review، منع المستخدم من تغيير الحالة (HTTP 403 RLS)، اعتماد الأدمن، نشر الأدمن، الحذف اليدوي بسبب، تسجيل الحذف مرة واحدة، وسجل الرقابة غير قابل للتعديل.

## الفحص الفاشل: منع المستخدم من تعديل الحقول الإدارية

- الحساب: `moderation-test-1798251635155@example.org` (دور user، HTTP 200 لحفظ العرض).
- المحاولة: PATCH على `user_promotions` للحقول `admin_note` و`rejection_reason` بحساب المستخدم العادي.
- النتيجة الفعلية: **HTTP 200 ونجح التعديل** (بدلاً من رفض 400/403).
- الأثر في سجل الرقابة: صف action=`edit` بواسطة المستخدم نفسه:
  - entity_id: `6a5f979a-5830-4573-b4f8-951d5d54f621`
  - قبل/بعد: pending_review / pending_review
  - changes: `{"admin_note":true,"rejection_reason":true}`
  - actor_id: `7bda22ca-d44f-44c1-884f-8b11bc78cae5`
- السبب الجذري في الدالة المعتمدة `guard_user_promotion_update`:
  ```sql
  if public.is_admin() or auth.role() = 'service_role' or current_user in ('service_role','postgres') then return new; end if;
  ```
  الدالة `security definer`، لذا `current_user` داخلها = مالك الدالة (postgres) دائماً، فيتحقق شرط `current_user in (...)` لكل المستخدمين وتُعاد new بلا أي حماية. الحالة محمية فقط بـ RLS (تغيير status مرفوض 403)، أما admin_note وrejection_reason فبإمكان المستخدم تعديلهما.
- الإصلاح المقترح (لم يُنفَّذ): `release/v6.40.0/GUARD_FIX_DRAFT.sql` — حذف شرط `current_user` والاعتماد على `auth.role() = 'service_role'` فقط. يحتاج «معتمد نفّذ» قبل تنفيذه.
