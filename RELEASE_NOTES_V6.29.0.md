# ViP Yemen V6.29.0

## المرجع
- المرجع السليم للتوقيع/الحزمة/البصمة: **V6.27.4** (`com.vip.yemen`, نفس Keystore/Fingerprint).
- تطبيق الأدمن: `com.vipyemen.admin` (منفصل، نفس Keystore، غير مخصص للنشر للمستخدمين).

## إصلاحات حرجة
- إصلاح انهيار تطبيق المستخدم عند الفتح (إزالة بقايا ConvexProvider من `native/app/_layout.tsx`).
- إصلاح/توضيح خطأ دخول الأدمن عند فقدان جدول `public.profiles` أو تأخر schema cache (PGRST205): رسالة واضحة + migration إصلاحي.
- استمرار إزالة Convex من مسارات المصدر الفعلية واعتماد Supabase (Auth/DB/Realtime/RLS).

## Supabase (مهم)
إذا ظهر خطأ: `Could not find the table 'public.profiles' in the schema cache` (PGRST205):
1. افتح Supabase Dashboard من الهاتف > SQL Editor.
2. شغّل ملف `supabase/migrations/20261205000000_v6280_init.sql` (إن لم يكن مطبقاً) ثم شغّل:
   `supabase/migrations/20261206000000_v6290_fix_profiles_schema_cache.sql`
3. تأكد من وجود صف الأدمن:
   `select id,email,role,status from public.profiles where lower(email)='vipyemen1@outlook.com';`

## الأمان/القواعد
- بدون `SUPABASE_SERVICE_ROLE_KEY` في أي كود عميل.
- مفاتيح العميل فقط: `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- لا روابط GitHub/تحميل APK داخل تطبيق المستخدم.

## البناء والنشر
- CI/Release/Admin workflows تعمل عبر GitHub Actions.
- لا يتم نشر إصدار فارغ بدون أصول موقعة.
