# دليل iOS وApp Store — ViP Yemen

**آخر تحديث:** نوفمبر 2026 · **الإصدار:** `6.20.5` / `6200005`

التطبيق الأصلي موجود في `native/` ويُبنى بـ Expo / React Native.
مسار البناء الحالي لا يستخدم Capacitor أو WebView.

---

## 1. البنية

| المسار | الوصف |
|---|---|
| `native/app/` | شاشات Expo Router |
| `native/src/` | الثيم والمكونات وطبقة Convex |
| `native/app.json` | إعداد Expo وBundle ID وbuildNumber |
| `native/ios/` | مشروع Xcode المولّد (يُنشأ ويُستبدل بـ `expo prebuild`) |
| `native/assets/` | الأيقونة وSplash |

- Bundle ID: `com.vip.yemen`
- buildNumber: `6200005`
- MinimumOSVersion: `16.4`
- الجهات: iPhone وiPad (`supportsTablet: true`)

---

## 2. المتطلبات

- macOS + Xcode 26.4 أو أحدث (Expo SDK 58).
- CocoaPods.
- حساب Apple Developer Program.
- شهادة **Apple Distribution**.
- App ID في Certificates, Identifiers & Profiles.
- Provisioning Profile من نوع **App Store** للحزمة `com.vip.yemen`.
- Team ID.
- App Store Connect access (API key أو حساب).

---

## 3. بناء IPA غير موقّع

```bash
cd native
npm ci --ignore-scripts
npx expo prebuild --platform ios --no-install --clean
cd ios && pod install --repo-update

WORKSPACE=$(find . -maxdepth 1 -name '*.xcworkspace' -type d | head -1)
xcodebuild -workspace "$WORKSPACE" -scheme "${WORKSPACE%.xcworkspace}" \
  -configuration Release -sdk iphoneos \
  -destination "generic/platform=iOS" \
  -archivePath "$PWD/build/ViPYemen.xcarchive" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  archive

mkdir -p build/Payload
cp -R build/ViPYemen.xcarchive/Products/Applications/*.app build/Payload/
cd build && zip -qry ../vip-yemen-native.ipa Payload
```

هذه الحزمة تُستخدم للاختبار أو لإعادة التوقيع، ولا تُقبل في App Store.

---

## 4. بناء IPA موقّع للنشر

### عبر Xcode

1. افتح `native/ios/*.xcworkspace`.
2. Signing & Capabilities → Team = فريقك.
3. Bundle Identifier = `com.vip.yemen`.
4. اختر **Any iOS Device (arm64)**.
5. Product → Archive.
6. Organizer → Distribute App → App Store Connect → Upload.

### عبر Codemagic

استخدم `workflow: ios-native-signed` في `codemagic.yaml` بعد إضافة:

- Apple distribution certificate
- Provisioning profile للحزمة
- App Store Connect integration

الـworkflow يبني Archive ثم IPA عبر `xcode-project build-ipa`.

### عبر GitHub Actions

سير `.github/workflows/release.yml` يبني IPA موقّعاً لتوزيع App Store عبر
`xcodebuild -exportArchive` عند تشغيل إصدار موسوم. يتطلب الأسرار
`APPLE_CERTIFICATE_B64` و`APPLE_CERTIFICATE_PASSWORD` و
`APPLE_PROVISIONING_PROFILE_B64` و`APPLE_TEAM_ID` في GitHub Actions. يتحقق
السير من توقيع Apple Distribution والفريق ومعرّف الحزمة وملف التوزيع؛ إذا
غاب توقيع صالح يفشل إصدار المتجر ولا يرفق IPA غير موقّع على أنه جاهز للرفع.

---

## 5. App Store Connect

1. My Apps → **+** → New App.
2. Platform: iOS · Name: `ViP Yemen` · Bundle ID: `com.vip.yemen`.
3. SKU: `vip-yemen-ios`.
4. أكمل:
   - Privacy Policy: `https://vi-p-yemen.vercel.app/privacy`
   - Support: `https://vi-p-yemen.vercel.app/emergency`
   - Marketing: `https://vi-p-yemen.vercel.app`
5. أضف الوصف والكلمات المفتاحية من `store-listing.json`.
6. ارفع لقطات iPhone وiPad (مطلوبة لأن iPad مدعوم).
7. أكمل App Privacy.
8. ارفع IPA ثم أرسل للمراجعة.

### Review Notes المقترحة

> ViP Yemen is a Yemeni classifieds platform for jobs, real estate, marketplace
> and software services. Listings are reviewed by the platform before publishing.
> Private match conversations open only through a valid link issued by the
> platform. The full administration dashboard is web-only. No account is
> required to browse.

---

## 6. App Privacy

| النوع | البيانات | مرتبطة بالمستخدم | الغرض |
|---|---|---|---|
| Contact Info | الاسم، الهاتف، البريد | نعم | تشغيل الخدمة والتواصل |
| User Content | صور ومستندات مرفوعة | نعم | عرض الإعلان والتوثيق |
| Identifiers | معرّفات الجلسة/الجهاز | حسب الحالة | الأمان ومنع الإساءة |
| Diagnostics | تقارير أعطال | لا | الاستقرار |

- لا تتبّع عبر التطبيقات أو المواقع.
- لا بيع للبيانات.
- لا إعلانات طرف ثالث.

---

## 7. أخطاء شائعة

| الخطأ | السبب | الحل |
|---|---|---|
| `No such module 'ExpoModulesCore'` | pods قديمة | `pod install --repo-update` |
| `Signing requires a development team` | Team غير محدد | اختر Team في Xcode أو مرّر `DEVELOPMENT_TEAM` |
| `Provisioning profile doesn't match` | Bundle ID مختلف | تأكد أن البروفايل لـ `com.vip.yemen` |
| `Invalid Bundle - MinimumOSVersion` | إصدار Xcode قديم | استخدم Xcode 26.4+ |
| رفض بسبب Privacy | روابط ناقصة | تحقق من `/privacy` و`/data-deletion` |
| IPA غير مقبول | غير موقّع | استخدم Archive موقّع بتوزيع App Store |

---

## 8. بعد النشر

- اختبر التحديث فوق نسخة قديمة (نفس Bundle ID).
- راقب Crash Reports في Xcode Organizer.
- حدّث buildNumber لكل رفع جديد.
- أبقِ `native/app.json` و`store-listing.json` متطابقين.

---

**© 2026 ViP Yemen — جميع الحقوق محفوظة للمهندس علي درهم الدحان.**
