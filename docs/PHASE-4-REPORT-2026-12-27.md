# تقرير المرحلة 4 — الإصدار الذهبي 6.36.1 (2026-12-27)

## 1) الهدف
إصدار حزمة متكاملة `6.36.1` (versionCode `6360001`) تشمل تطبيقات Android (APK + AAB) للمستخدم والأدمن، iOS، Windows NSIS، PWA/المصدر، وثائق المتاجر وسياسة الخصوصية، مع نشر تلقائي في GitHub Releases وPages.

## 2) أسماء الأسرار الفعلية (بدون إنشاء أي سر جديد)
فُحصت أسماء الأسرار الموجودة في المستودع (أسماء فقط، دون قيم) فتبيّن:
- موجودة: `ANDROID_KEYSTORE_B64` (المفتاح، 4936 حرفاً)، `STOREPASSWORD`، `KEYPASSWORD`، `KEYALIAS`، `EXPO_PUBLIC_SUPABASE_URL`، `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- غير موجودة: كل أسماء `VIP_*` التي افترضها workaround سابق.
- البيئات `github-actions` و`github-pages` و`Preview` و`Production`: لا تحتوي أسرار keystore.

## 3) تعديل مسارات العمل والسكربتات
- `.github/workflows/release.yml`: job المستخدم يستخدم `ANDROID_KEYSTORE_B64: ${{ secrets.ANDROID_KEYSTORE_B64 }}`، وجob الأدمن يستخدم نفس السر؛ الاسم المستعار `secrets.ANDROID_KEY_ALIAS || secrets.KEYALIAS`؛ كلمتا المرور `secrets.STOREPASSWORD` و`secrets.KEYPASSWORD`.
- عُمّمت التسمية الفعلية على `release-hotfix.yml` و`release-aab-hotfix.yml` و`build-admin-apk.yml` و`release-full.yml` و`upload-aab-hotfix.yml` و`codemagic.yaml`.
- `native/scripts/configure-android.mjs` و`apps/admin-app/scripts/configure-android.mjs` و`apps/admin-app/android/app/build.gradle`: المتغيرات الداخلية أصبحت `ANDROID_KEYSTORE_B64`، `ANDROID_KEYSTORE_FILE`، `ANDROID_STORE_PASSWORD`، `ANDROID_KEY_ALIAS`، `ANDROID_KEY_PASSWORD`.
- `.github/scripts/build-admin-apk.sh`: يستخدم الأسماء الفعلية نفسها.
- `.github/workflows/secret-presence-check.yml` (تشخيص مؤقت) حُذف من فرع `diag/secrets-check`.
- التحقق من البصمة لم يتغير: SHA-256 `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B` وSHA-1 `C6F7D4A709771EDC9BB190A6CB6E5B2955BD113F`، ويفشل البناء إذا اختلفت.

## 4) التحقق المنفذ
- `node scripts/sync-version.mjs --check`: نجح (6.36.1 / 6360001 لكل الملفات).
- `node scripts/sync-store-listing-version.mjs`: نجح.
- `npm run -s store:check`: نجح (حدود المتاجر، رابط الخصوصية، الإصدار).
- `bash scripts/scan-secrets.sh`: نجح (لا مفاتيح متعقبة).
- YAML لـ `release.yml` و`auto-cleanup-storage.yml`: صالح.
- `npm ci` ثم `npm run -s typecheck`: نجح؛ `npx vite build`: نجح.
- `check-admin-contracts`: 153 إجراءً مستخدماً كلها في السجل وتنجح؛ `check-admin-api-coverage --strict`: 153/153؛ `check-admin-app-sections`: 21 قسماً و17 شاشة.
- فحص حي عام (REST anon): 3 إعلانات منشورة على الأقل ظاهرة مع صور؛ لم يتوفر حساب أدمن لتنفيذ تعديل حي على إعلان حقيقي.

## 5) ما لم يُتحقق منه بعد
- تشغيل `release.yml` للوسم `v6.36.1` لم يبدأ بعد وقت كتابة هذا التقرير؛ يبدأ تلقائياً بعد دمج PR على main. يلزم التحقق من نجاح jobs: web، android، admin، windows، ios، publish، ثم وجود الأصول وبصمة التوقيع في سجل خطوة التحقق.
- Render يحتاج إعادة نشر من لوحته.
- اختبار التطبيقات على جهاز/محاكي غير متاح في بيئة الفحص.
