# دليل النشر إلى Google Play وApp Store — ViP Yemen

**آخر تحديث:** نوفمبر 2026 · **الإصدار:** `6.20.5` / `6200005`

هذا الدليل يخص **التطبيق الأصلي** في `native/` (React Native + Expo).
لا يوجد WebView ولا حزمة Capacitor في مسار البناء الحالي.

---

## 1. هوية الحزمة والتوقيع

| العنصر | القيمة |
|---|---|
| اسم التطبيق | ViP Yemen |
| Android package | `com.vip.yemen` |
| iOS Bundle ID | `com.vip.yemen` |
| الإصدار الحالي | `6.20.5` |
| versionCode / buildNumber | `6200005` |
| مفتاح التوقيع | `android/keystore/vipyemen-release.p12` (PKCS12) |
| Key alias | `vipyemen` |
| شهادة APK SHA-256 | `FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B` |
| الحد الأدنى | Android 7.0 (API 24) · iOS 16.4 |
| الملكية | المهندس علي درهم الدحان — جميع الحقوق محفوظة |

> لا تُكتب كلمات مرور التوقيع في المستودع. في GitHub Actions تأتي من
> `ANDROID_KEYSTORE_B64` و`ANDROID_KEYSTORE_PASSWORD` و`ANDROID_KEY_ALIAS`
> و`ANDROID_KEY_PASSWORD`. وفي Codemagic من Code signing identities.

معادلة رقم الإصدار:

```
versionCode = MAJOR × 1,000,000 + MINOR × 10,000 + PATCH
6.20.4      = 6 × 1,000,000 + 20 × 10,000 + 3 = 6200004
```

---

## 2. بناء الملفات

### Android (APK + AAB)

```bash
cd native
npm ci --ignore-scripts
VIP_VERSION_NAME=6.20.4 VIP_VERSION_CODE=6200004 npm run version:set
npx expo prebuild --platform android --no-install --clean

export ANDROID_KEYSTORE_FILE="$PWD/android/keystore/vipyemen-release.p12"
export ANDROID_STORE_PASSWORD="<keystore-password>"
export ANDROID_KEY_ALIAS="vipyemen"
export ANDROID_KEY_PASSWORD="<key-password>"
export VIP_VERSION_NAME=6.20.4
export VIP_VERSION_CODE=6200004
npm run android:configure

cd android
./gradlew assembleRelease bundleRelease --no-daemon
```

النواتج:

- `native/android/app/build/outputs/bundle/release/app-release.aab` → Google Play
- `native/android/app/build/outputs/apk/release/app-release.apk` → تثبيت مباشر
- `native/android/app/build/outputs/mapping/release/mapping.txt` → deobfuscation

التحقق قبل الرفع:

```bash
$ANDROID_HOME/build-tools/*/apksigner verify --print-certs \
  app/build/outputs/apk/release/app-release.apk
$ANDROID_HOME/build-tools/*/aapt2 dump badging \
  app/build/outputs/apk/release/app-release.apk | head
```

يجب أن يظهر `package: name='com.vip.yemen'` و`versionCode='6200004'`
وبصمة SHA-256 أعلاه.

### iOS (IPA)

```bash
cd native
npm ci --ignore-scripts
npx expo prebuild --platform ios --no-install --clean
cd ios && pod install --repo-update
```

للبناء غير الموقّع (اختبار داخلي أو إعادة توقيع لاحق):

```bash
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

للنشر في App Store يلزم حساب Apple Developer + شهادة توزيع + Provisioning
Profile للحزمة `com.vip.yemen` + Team ID. بعد إضافتها في Codemagic أو Xcode،
استخدم مسار `ios-native-signed` / `xcode-project build-ipa` ثم ارفع عبر
Transporter أو Xcode Organizer.

---

## 3. Google Play — قائمة التحقق

1. **Play Console → Create app** بالحزمة `com.vip.yemen`.
2. ارفع `app-release.aab` في Internal testing أولاً، ثم Production.
3. أكمل **Store listing** من `store-listing.json`:
   - الاسم: `ViP Yemen — توظيف وعقارات`
   - الوصف القصير والكامل
   - أيقونة 512×512، Feature graphic 1024×500، لقطات شاشة
4. **Privacy policy:** `https://vi-p-yemen.vercel.app/privacy`
5. **Data deletion:** `https://vi-p-yemen.vercel.app/data-deletion`
6. **Data safety:** صرّح بالبيانات التي يجمعها التطبيق:
   - الاسم، الهاتف، البريد، العنوان عند إرسال إعلان أو طلب
   - الصور والمستندات التي يرفعها المستخدم
   - سجلات الأعطال والاستخدام إن كانت مفعّلة
   - لا نبيع البيانات ولا نشاركها لأغراض تسويقية خارجية
7. **Permissions:** الكاميرا، قراءة الصور، البصمة/الوجه، الاهتزاز — كلها
   مرتبطة بوظائف ظاهرة (إرفاق إعلان، توقيع إلكتروني، تنبيهات لمسية).
8. **Content rating:** أجب على الاستبيان بصدق. المنصة ليست موجهة للأطفال.
9. **Target API:** الإصدار المبني حالياً يستهدف Android 36.
10. **App access:** إن كانت بعض الشاشات تتطلب رابط محادثة خاص، اذكر ذلك في
    تعليمات المراجعة وقدّم رابط اختبار صالحاً عند الطلب.

لا تُرفع APK إلى الإنتاج؛ Google Play يتطلب AAB.

---

## 4. App Store — قائمة التحقق

1. **App Store Connect → My Apps → +** بالمعرّف `com.vip.yemen`.
2. أكمل **App Information** و**Pricing** و**App Privacy**.
3. **Privacy Policy URL:** `https://vi-p-yemen.vercel.app/privacy`
4. **Support URL:** `https://vi-p-yemen.vercel.app/emergency`
5. **Marketing URL:** `https://vi-p-yemen.vercel.app`
6. ارفع IPA موقّعاً بتوزيع App Store.
7. أضف لقطات iPhone 6.9" وiPad 13" إن أبقيت `supportsTablet: true`.
8. اذكر في **Review Notes** أن التطبيق منصة إعلانات يمنية، وأن المحادثات
   الخاصة تُفتح برابط صالح، وأن الإدارة على الويب.
9. لا تضع بيانات دخول وهمية؛ إن لم توجد حسابات عامة فلا حاجة لـ demo account.

### App Privacy (إفصاح مختصر)

- **Contact Info:** الاسم، رقم الهاتف، البريد — مرتبطة بالمستخدم، لأغراض
  التشغيل وخدمة العملاء.
- **User Content:** الصور والمستندات المرفوعة — مرتبطة بالمستخدم، لعرض الإعلان
  أو التوثيق.
- **Identifiers:** معرّفات الجلسات والأجهزة عند الحاجة الأمنية.
- **Diagnostics:** إن كانت مفعّلة، لأغراض الاستقرار فقط.
- **Tracking:** لا تتبّع عبر التطبيقات أو المواقع الأخرى.

---

## 5. سياسة الخصوصية والروابط الإلزامية

| الرابط | الاستخدام |
|---|---|
| `https://vi-p-yemen.vercel.app/privacy` | سياسة الخصوصية (Google Play + App Store) |
| `https://vi-p-yemen.vercel.app/privacy-policy` | نسخة HTML ثابتة للمراجعين |
| `https://vi-p-yemen.vercel.app/data-deletion` | حذف البيانات (Google Play + Meta) |
| `https://vi-p-yemen.vercel.app/terms` | الشروط والأحكام |
| `https://vi-p-yemen.vercel.app/emergency` | الدعم والتواصل |
| `https://vipyemen1.github.io/ViPYemen/apps/` | صفحة التحميل الرسمية |

> **ملاحظة تشغيلية:** النطاق `vi-p-yemen.vercel.app` لا يملك سجل DNS عاملاً حالياً.
> استخدم رابط Vercel أعلاه في المتاجر حتى يُعاد ربط النطاق. بعد ربطه،
> استبدل الروابط في `store-listing.json` و`native/src/theme.ts` ثم أصدر نسخة جديدة.

---

## 6. ملفات المتجر الموجودة

| الملف | الاستخدام |
|---|---|
| `store-listing.json` | نصوص المتجرين + الإصدار + الروابط |
| `store-graphics/icon-512.png` | أيقونة Google Play |
| `store-graphics/feature-graphic.png` | Feature graphic |
| `store-graphics/screenshots/` | لقطات الشاشة |
| `native/assets/icon.png` | أيقونة التطبيق الأصلية |
| `native/assets/adaptive-icon.png` | أيقونة Android التكيفية |
| `PRIVACY-POLICY.md` / `PRIVACY-POLICY-APP.md` | نص السياسة |
| `IOS-APPSTORE-GUIDE.md` | تفاصيل iOS |
| `SIGNING-AND-OWNERSHIP.md` | التوقيع والملكية |

---

## 7. سير الإصدار الآلي

### GitHub Actions

```bash
git tag v6.20.4
git push origin main
git push origin v6.20.4
```

`.github/workflows/release.yml` يبني:

- PWA + ملفات المصدر
- Android APK + AAB موقّعين
- iOS IPA (غير موقّع)
- يرفعها إلى GitHub Release ثم ينشرها

### Codemagic (احتياطي)

`codemagic.yaml` يبني نفس التطبيق الأصلي:

- `android-native` → APK + AAB موقّعين
- `ios-native-unsigned` → IPA غير موقّع
- `ios-native-signed` → IPA لتوزيع App Store (يدوي بعد إضافة الشهادة)

لربط المستودع: Codemagic → Add application → GitHub → اختر
`vipyemen1/ViPYemen` → اختر `codemagic.yaml`. أضف signing identity باسم
`keystore_reference` وكلمات المرور في متغيرات البيئة.

---

## 8. الاستضافة

| المنصة | الملف | ملاحظات |
|---|---|---|
| Vercel | `vercel.json` | نشر تلقائي من المستودع |
| Render | `render.yaml` | Blueprint → static site |
| Netlify | `netlify.toml` | Build: `npm run build` · Publish: `dist` |
| EdgeOne | `edgeone.json` | Build: `npm run build` · Output: `dist` |

جميعها تخدم نفس بناء Vite ونفس نشر Convex. لا تحتاج مفاتيح إضافية في
التطبيق؛ عنوان Convex مثبت في `native/src/lib/convex.ts` مع متغير بناء اختياري
`EXPO_PUBLIC_CONVEX_URL`.

---

## 9. قبل كل إصدار

```bash
cd native && npx tsc --noEmit && npx expo-doctor
cd .. && npx tsc -b --noEmit
npm run guard:anonymity
npm run store:check
```

- [ ] رقم الإصدار في `package.json` و`native/package.json` و`app.json` و`store-listing.json` متطابق.
- [ ] `versionCode` جديد وأكبر من الإصدار السابق.
- [ ] APK موقّع بنفس البصمة.
- [ ] AAB جاهز لـ Play Console.
- [ ] سياسة الخصوصية وحذف البيانات تعملان (HTTP 200).
- [ ] لا توجد أسرار أو كلمات مرور في المستودع.
- [ ] لا توجد شارات أو إشارات مضللة في واجهة التطبيق.

---

**© 2026 ViP Yemen — جميع الحقوق محفوظة للمهندس علي درهم الدحان.**
