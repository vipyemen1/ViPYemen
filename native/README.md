# ViP Yemen — التطبيق الأصلي (React Native / Expo)

هذا المجلد هو **التطبيق الأصلي** لمنصة ViP Yemen. الواجهات مبنية بـ React Native/Expo
وتُعرض بعناصر native حقيقية، وليست WebView أو غلاف Capacitor.

## الهوية

- الحزمة: `com.vip.yemen`
- الإصدار الحالي: `6.20.5` / `6200005`
- مفتاح التوقيع: نفس مفتاح الإصدارات السابقة
  (`FDAE0D2593F79646DD077C2352D1682CBE9FCC3D27172A6D8EF9153EA765F48B`)
- الملكية: المهندس علي درهم الدحان — جميع الحقوق محفوظة.

## نفس بيانات المنصة

التطبيق يستخدم نفس نشر Convex ونفس استعلامات الويب عبر `makeFunctionReference`،
بدون API وسيط أو نسخة بيانات منفصلة. المتغير المطلوب وقت البناء:

```bash
EXPO_PUBLIC_CONVEX_URL=https://<deployment>.convex.cloud
```

## التشغيل

```bash
cd native
npm ci
npx expo prebuild --platform android
npm run android
```

## فحص الأنواع والحزمة

```bash
cd native
npx tsc --noEmit
npx expo export --platform android
```

## البناء الموقّع

سير العمل `.github/workflows/release.yml` يبني Android وiOS على وسوم `v*`.
لبناء Android محلياً:

```bash
cd native
VIP_VERSION_NAME=6.20.4 VIP_VERSION_CODE=6200004 npm run version:set
npx expo prebuild --platform android --no-install --clean
VIP_KEYSTORE_FILE="$PWD/android/keystore/vipyemen-release.p12" \
VIP_KEYSTORE_PASSWORD="<secret>" VIP_KEY_ALIAS="vipyemen" \
VIP_KEY_PASSWORD="<secret>" VIP_VERSION_NAME=6.20.4 \
VIP_VERSION_CODE=6200004 npm run android:configure
cd android && ./gradlew assembleRelease bundleRelease
```

لا تُكتب كلمات المرور في المستودع. في CI تأتي من GitHub Secrets:
`ANDROID_KEYSTORE_B64` و`ANDROID_KEYSTORE_PASSWORD` و`ANDROID_KEY_ALIAS`
و`ANDROID_KEY_PASSWORD`.

## ما هو أصلي وما هو ويب

- **أصلي:** الرئيسية، الأقسام، البحث الشامل، القنوات الرسمية، التفاصيل،
  العروض، التقييمات، المفضلة، نموذج التقديم، OTP، رفع الملفات، التوقيع
  المرسوم، التحقق الحيوي، المدفوعات وسندات الدفع، المحادثات الخاصة، حذف
  البيانات، وضع الطوارئ.
- **ويب:** لوحة التحكم الكاملة، العقود، الأرشفة، إدارة العمليات — حسب اختيار
  «تطبيق عام أصلي + الإدارة على الويب».

## iOS

يُبنى IPA من كود native عبر Xcode. التوقيع للنشر في App Store يحتاج
`APPLE_CERTIFICATE_B64` و`APPLE_CERTIFICATE_PASSWORD` و`APPLE_PROVISIONING_PROFILE_B64`
و`APPLE_TEAM_ID`. يبقى البناء المحلي اليدوي بلا توقيع للاختبار فقط؛ أما إصدار
GitHub فيلزم الأسرار الأربعة ويتوقف إذا تعذر إنشاء IPA موقّع والتحقق منه.
