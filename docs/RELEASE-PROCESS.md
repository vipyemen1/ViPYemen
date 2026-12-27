# آلية الإصدار الثابتة — ViP Yemen

هذه هي الطريقة الوحيدة المعتمدة لإصدار نسخة جديدة. لا تُنشئ وسماً يدوياً ولا ترفع ملفات إصدار يدوياً.

## 1. تجهيز الإصدار

1. حدّث `VERSION` برقم الإصدار النهائي (مثال: `6.36.0`). الإصدارات من نوع `v7.*` محظورة في سير العمل.
2. شغّل:
   ```bash
   npm run version:sync      # ينسخ VERSION إلى package.json و native/app.json و apps/admin-app/app.json و apps/admin-app/package.json و apps/windows-app/package.json
   npm run store:sync        # يزامن store-listing.json مع الإصدار و versionCode
   npm run store:check       # يتحقق من حدود Google Play و App Store
   npm run version:check     # يفشل إن انحرف أي ملف
   bash scripts/scan-secrets.sh
   ```
3. أضف قسم الإصدار في `docs/PROJECT_REFERENCE.md` (يبني منه `scripts/release-notes-from-reference.mjs` ملاحظات الإصدار) وحدّث `CHANGELOG.md` وملفات `store/v<version>/`.

## 2. الدمج والإطلاق

1. ادفع التغييرات على فرع (`freebuff/...` أو `release/...`) وافتح Pull Request إلى `main`.
2. `.github/workflows/auto-merge-release.yml` يضيف وسم `release` عند تغيّر ملفات الإصدار، ينتظر نجاح `Web build and checks` و`Native app checks` ثم يدمج.
3. بعد الدمج، `.github/workflows/release-on-pr-merge.yml` يكتشف وسم `release` (وليس Dependabot ولا `major`) ويشغّل `release.yml` بوسم `v<VERSION>`.
4. `release.yml` ينشئ الوسم `v<VERSION>` ثم يبني:
   - Web: اختبارات + PWA + حزمة المصدر.
   - Android: APK و AAB موقّعان للمستخدم (`com.vip.yemen`).
   - Android Admin: APK و AAB موقّعان للأدمن (`com.vipyemen.admin`).
   - Windows: مثبّت Electron NSIS.
   - iOS: محاكي arm64 + IPA غير موقّع (يتطلب حساب Apple Developer للتوقيع).
5. `publish` ينتظر نجاح كل الوظائف **بما فيها iOS**، يفحص الحجم والمحتوى بـ `scripts/release-guard.mjs`، ينشئ `SHA256SUMS.txt`، ويرفع كل الأصول إلى GitHub Release ثم ينشرها.
6. `pages` ينشر GitHub Pages ويطلق المهام التابعة.

## 3. بعد الإصدار

```bash
gh release view v<VERSION> --json assets,url --jq '.url, (.assets[].name)'
node scripts/release-guard.mjs <مجلد-الأصول>
bash scripts/verify-release.sh <apk-user> <apk-admin> v<VERSION>
```

- تحقق من وجود `SHA256SUMS.txt` وطابق بصمة التوقيع: SHA-256 `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`، SHA-1 `C6F7D4A709771EDC9BB190A6CB6E5B2955BD113F`.
- لا تُعِد إطلاق وسم موجود؛ `release.yml` يرفض ذلك.
- Dependabot: تحديثات patch/minor تُدمج تلقائياً بعد خضرة CI عبر `.github/workflows/dependabot-auto-merge.yml`، وتحديثات major تبقى مفتوحة للمراجعة ولا تطلق إصداراً.

## 4. أسرار مطلوبة (في GitHub Secrets فقط)

- `ANDROID_KEYSTORE_BASE64`، `ANDROID_STORE_PASSWORD`، `ANDROID_KEY_ALIAS`، `ANDROID_KEY_PASSWORD` لتوقيع APK/AAB.
- `VITE_SUPABASE_URL`، `VITE_SUPABASE_ANON_KEY` (وأي مفاتيح عامة يحتاجها بناء الويب) حسب إعداد الفروع.
- `GITHUB_TOKEN` تلقائي. لا تُخزَّن أي مفاتيح في المستودع.
