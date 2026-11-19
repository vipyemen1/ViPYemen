# دليل الإصدار — ViP Yemen

**الإصدار الحالي:** `6.20.5` / `6200005`

هذا الدليل يشرح إنشاء إصدار جديد ورفعه آلياً إلى GitHub Releases، مع بناء
تطبيقات Android وiOS الأصلية وحزمة الويب.

---

## 1. ما الذي يبنيه سير العمل

عند دفع وسم `v*` يعمل `.github/workflows/release.yml` ويُنشئ:

| الأصل | الوصف |
|---|---|
| `vip-yemen-native.apk` | Android موقّع للتثبيت المباشر |
| `vip-yemen-native.aab` | حزمة Google Play |
| `vip-yemen-native.ipa` | iOS غير موقّع |
| `vip-yemen-web-pwa-<tag>.zip` | بناء الويب/PWA |
| `vip-yemen-source-<tag>.zip` | الكود المصدري الكامل |
| ملفات `.md` و`.json` | الوثائق وقائمة المتجر |

التطبيق الأصلي في `native/` (React Native + Expo). لا WebView ولا Capacitor.

---

## 2. خطوات الإصدار

### أ) حدّث الإصدار

في الملفات التالية:

- `package.json`
- `native/package.json`
- `native/app.json` (`version`, `android.versionCode`, `ios.buildNumber`)

القاعدة:

```
versionCode = MAJOR × 1,000,000 + MINOR × 10,000 + PATCH
6.20.4      = 6200004
```

ثم:

```bash
npm run store:sync
npm run store:check
```

### ب) افحص محلياً

```bash
cd native && npx tsc --noEmit && npx expo-doctor
cd .. && npx tsc -b --noEmit
npm run guard:anonymity
```

### ج) التزم وأطلق الوسم

```bash
git add package.json package-lock.json native/package.json native/package-lock.json \
  native/app.json store-listing.json <بقية ملفات التغيير>
git commit -m "release: v6.20.4"
git tag v6.20.4
git push origin main
git push origin v6.20.4
```

### د) تابع البناء

```bash
gh run list --workflow=release.yml --limit 5
gh run watch <run-id>
```

ينتظر `publish-release` اكتمال Web + Android + iOS ثم ينشر الإصدار.

---

## 3. بعد النشر

- تحقق من:
  - `https://github.com/vipyemen1/ViPYemen/releases/tag/v6.20.4`
  - `https://vipyemen1.github.io/ViPYemen/apps/`
  - `https://github.com/vipyemen1/ViPYemen/releases/latest/download/vip-yemen-native.apk`
- ارفع `vip-yemen-native.aab` إلى Google Play Console.
- ارفع `vip-yemen-native.ipa` بعد توقيعه إلى App Store Connect.
- أعد نشر الويب على Vercel / Render عند الحاجة.

---

## 4. Codemagic (احتياطي)

`codemagic.yaml` يبني نفس التطبيق الأصلي:

- `android-native` → APK + AAB
- `ios-native-unsigned` → IPA غير موقّع
- `ios-native-signed` → App Store IPA بعد إضافة الشهادة

اربط المستودع من Codemagic → Add application → GitHub، وأضف
`keystore_reference` في Code signing identities.

---

## 5. ملاحظات

- لا تضع كلمات مرور التوقيع في المستودع.
- لا ترفع APK إلى Google Play؛ استخدم AAB.
- iOS يحتاج شهادة Apple وProvisioning Profile للنشر.
- PWA يتحدث تلقائياً عبر service worker.
- نفس الحزمة `com.vip.yemen` لكل الإصدارات، لذا يُثبَّت التحديث فوق القديم.

---

**© 2026 ViP Yemen — جميع الحقوق محفوظة للمهندس علي درهم الدحان.**
