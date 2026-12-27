# دليل البناء — ViP Yemen

## القاعدة الذهبية (غير قابلة للكسر)
- لا تغيّر اسم حزمة تطبيق المستخدمين: `com.vip.yemen`.
- لا تغيّر Keystore / التوقيع / البصمة.
- أي تغيير يكسر تحديثات المتجر.

## تطبيق المستخدمين (المنشور)
- المصدر: `native/` (Expo React Native).
- Package: `com.vip.yemen` (Android/iOS bundle كما هو).
- التوقيع: نفس keystore المستخدم في V6.25.0 (البصمة SHA-256 مسجلة في `android/keystore/KEYSTORE-README.md`).

### البناء المحلي (موصى به للإصدار النهائي)
1. ثبّت Node + Android SDK/Java 21.
2. `cd native && npm ci`
3. ضبط الإصدار: `VIP_VERSION_NAME=X.Y.Z VIP_VERSION_CODE=XXXXXXX npm run version:set`
4. `npx expo prebuild --platform android --no-install --clean`
5. انسخ keystore الرسمي إلى `native/android/keystore/` واضبط متغيرات `ANDROID_KEYSTORE_*`.
6. `cd android && ./gradlew assembleRelease bundleRelease`

> تحذير: لا تبني APK من الهاتف. لا تستخدم GitHub Actions بدون الأسرار/keystore الصحيحة. أي بناء يجب أن ينتج نفس التوقيع.

## تطبيق الأدمن (خاص، غير منشور)
- المصدر: `apps/admin-app/`.
- Package: `com.vipyemen.admin` (مختلف عن المستخدمين).
- لا يُرفع للمتاجر العامة. يوزع داخلياً فقط.
- يستخدم نفس سياسة التوقيع المؤسسي حسب الإعداد المعتمد.

## قبل الرفع
- تحقق من packageId وversionCode وsignature.
- لا ترفع إصدار بدون APK/AAB موقّع جاهز.
