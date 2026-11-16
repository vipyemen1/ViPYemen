# APP SECURITY — ViP Yemen

الطبقة الأمنية للتطبيق والمنصة، موثّقة على أربع طبقات: **حزمة أندرويد** ·
**التوقيع والتحديث** · **واجهة الويب/PWA** · **الخادم والمصادقة**.

> ملاحظة صريحة: لا توجد حزمة تُصنَّف «غير قابلة للاختراق» مطلقاً. المعمارية
> هنا ترفع حاجز الهندسة العكسية والنسخ العشوائي إلى أقصى حد ممكن تقنياً،
> وتنقل كل ما يملك قيمة حقيقية (البيانات، المفاتيح، الصلاحيات) إلى الخادم
> حيث لا تصله أداة فك تحليل. الحد الفاصل موثّق في القسم الأخير.

---

## 1) حزمة أندرويد — تعتيم R8 وتعسير الهندسة العكسية

الملفات: `android/app/build.gradle` · `android/app/proguard-rules.pro` ·
`android/gradle.properties`

| الضبط | القيمة | الأثر |
|---|---|---|
| `minifyEnabled` | `true` | اختصار أسماء الأصناف والحقول والدوال |
| `shrinkResources` | `true` | قصّ الموارد غير المستخدمة من الحزمة |
| `proguard-android-optimize.txt` | مُفعّل | تمريرات تحسين إضافية على bytecode |
| `-repackageclasses 'a'` | مُفعّل | كل الأصناف تُعاد تسميتها إلى حزمة واحدة بأسماء قصيرة |
| `-allowaccessmodification` | مُفعّل | إتاحة تعديل وصولات الأصناف = مساحة أوسع لإعادة التسمية |
| `-overloadaggressively` | مُفعّل | تداخل أسماء الرموز بأقصى درجة مسموحة |
| `-renamesourcefileattribute SourceFile` | مُفعّل | مسار ملف المصدر الأصلي مخفي في كل سجلات الأعطال |
| `android.enableR8.fullMode` | `false` | الوضع غير العدواني: التعتيم كاملاً دون تمريرات قد تلمس ما يعتمد عليه Capacitor وقت التشغيل |

النتيجة المُتحقَّق منها: الحزمة نزلت من **5.6MB → 2.9MB** مع بقاء التطبيق
يعمل (اسم الحزمة `com.vip.yemen`، `versionCode 6110000`).

### ما الذي يبقى محفوظاً ولماذا؟
قواعد `-keep` ليست ثغرة، بل ضرورة تشغيل للتطبيق الهجين:

```proguard
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keepclassmembers class * { @com.getcapacitor.annotation.PluginMethod <methods>; }
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }
-keep public class * extends com.getcapacitor.Plugin { *; }
-keep class com.vip.yemen.** { *; }
-keep class capacitor.nativebiometric.** { *; }
```

جسر JavaScript بين WebView و Capacitor يعمل بالانعكاس، فحذفه يُعطّل
التطبيق؛ أما **كود المنصة** (العقود، الترميز، قواعد النشر) فهو TS/JS
مُتحقَّق داخل `dist/` ولا يعتمد على تعتيم الـ bytecode، وحمايته من النسخ
تتم في طبقة الويب (القسم 3).

### صلاحيات الحزمة (最小)
`AndroidManifest.xml` يطلب ثلاث صلاحيات فقط، وكلها مبرَّرة:
- `INTERNET` — الاتصال بـ Convex/Supabase.
- `USE_BIOMETRIC` + `USE_FINGERPRINT` — بوابة البصمة/الوجه للوحة التحكم.

لا صلاحيات للميكروفون، الكاميرا، الموقع، الاتصال، القراءة، أو الإدارة —
أي أداة تحليل تجد حزمة بلا صلاحيات خطرة أصلاً.

### طبقة أمان الشبكة (Network Security Config)

الملف: `android/app/src/main/res/xml/network_security_config.xml` (مُوصول بـ
`android:networkSecurityConfig` في `AndroidManifest.xml`):

| الضبط | الأثر الأمني |
|---|---|
| `cleartextTrafficPermitted="false"` في `base-config` | أي محاولة ربط بـ HTTP تُرفض على مستوى النظام قبل أن يصل الطلب — لا تسريب محتمل عبر شبكة مفتوحة. |
| `trust-anchors: certificates src="system"` فقط | شهادة CA يثبتها المستخدم على الجهاز (أدوات اعتراض TLS مثل Charles/Fiddler) **لا تُعتمد** لفك تشفير TLS، فيبقى المرور مشفّراً أمام أي تنصت محلي. |
| لا توجد فتحات `domain-config` استثنائية | لا يوجد نطاق مُباح خارج السياسة — القاعدة واحدة لكل النطاقات. |

`minSdkVersion = 24` فسياسة الشبكة سارية على كل جهاز يُثبَّت عليه التطبيق،
وتعمل جنباً إلى جنب مع `usesCleartextTraffic="false"`.

### تتبّع WebView عن بُعد — مغلق في نسخ الإنتاج

Capacitor يستدعي `WebView.setWebContentsDebuggingEnabled(...)` حسب
`CapConfig.java:286`، والقيمة الافتراضية مشتقّة من `FLAG_DEBUGGABLE`:
بناءً عليه فإن نسخة الإRelease غير قابلة للتصحيح، فلا تعمل أدوات
`chrome://inspect` على الحزمة الموقّعة — وهو الشرط الأساسي لمنع
التفكيك الحيّ لواجهة التطبيق.

---

## 2) التوقيع والتحديث فوق النسخة القديمة

- التوقيع **v1 (JAR) + v2** مُفعَّلان صراحةً (`enableV1Signing` /
  `enableV2Signing`) — ماسح أمان MIUI وبعض الأجهزة يقرأ الحزمة عبر v1
  وإغفاله يُسبّب `INSTALL_FAILED_VERIFICATION_TIMEOUT (-22)`.
- نفس الشهادة الرسمية لكل إصدار (المفتاح في `android/keystore/`):

| البصمة | القيمة |
|---|---|
| SHA-256 | `FD:AE:0D:25:93:F7:96:46:DD:07:7C:23:52:D1:68:2C:BE:9F:CC:3D:27:17:2A:6D:8E:F9:15:3E:A7:65:F4:8B` |
| SHA-1 | `C6:F7:D4:A7:…:BD:11:3F` |
| Subject | `C=YE, ST=Sanaa, L=Sanaa, O=ViP Yemen, OU=Mobile Development, CN=ViP Yemen` |

- لذلك **الترقية فوق النسخة القديمة مباشرة** دون حذفها: التوقيع متطابق و
  `versionCode` أعلى (`6110000` > `6100090`).
- التحقق من أي حزمة:
  ```bash
  apksigner verify --print-certs app-release.apk
  keytool -printcert -jarfile app-release.apk
  ```

> ⚠️ **قيد أمني يجب معالجته قبل Google Play:** مفتاح التوقيع
> `android/keystore/vipyemen-release.p12` محفوظ في المستودع العام، وسير
> العمل يحتوي كلمة مرور احتياطية ثابتة تُستخدم عند غياب أسرار GitHub.
> هذا مقبول فقط للتوزيع المباشر عبر GitHub Releases، وليس لمفتاح رفع
> Google Play. الإصلاح الصحيح: تدوير كلمة مرور الخزنة، وحفظ
> `ANDROID_KEYSTORE_B64` و`ANDROID_KEYSTORE_PASSWORD` و`ANDROID_KEY_ALIAS`
> و`ANDROID_KEY_PASSWORD` في GitHub Secrets، ثم حذف المسار الاحتياطي.
> لم يُنفَّذ التدوير هنا لعدم امتلاك صلاحية إدارة أسرار المستودع.

---

## 3) طبقة الويب / PWA

**رؤوس HTTP** (`vercel.json` · `netlify.toml` · `render.yaml` · `public/_headers`):
- `Content-Security-Policy` مقيّدة (`default-src 'self'`، `frame-ancestors 'none'`،
  `connect-src` محصور في `*.convex.cloud` / `*.supabase.co` / قنوات النشر فقط).
- `X-Frame-Options: DENY` · `X-Content-Type-Options: nosniff` ·
  `Referrer-Policy: strict-origin-when-cross-origin` ·
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` —
  يمنع الرجوع إلى HTTP ويحصن النطاقات الفرعية.
- `Cross-Origin-Opener-Policy: same-origin-allow-popups` ·
  `Cross-Origin-Resource-Policy: same-origin` · `X-DNS-Prefetch-Control: off` ·
  `X-Permitted-Cross-Domain-Policies: none`.

**التواصل السريع:** رسالة واحدة/24 ساعة لكل رقم بعد تطبيعه، حد معدل
مُجزّأ في قاعدة البيانات، وفخّ بوتات صامت (honeypot). تُقرأ الرسائل من
«إدارة الإعلانات والعروض» فقط خلف `requireAdmin`، ولا يوجد استعلام عام
يعيدها.

**طبقة الحماية التفاعلية** (`src/lib/security.ts`، تُستدعى عند الإقلاع في
نسخ الإنتاج فقط):
- منع القائمة السياقية، واختصارات العرض/الحفظ (`Ctrl+S/U/P`، `Ctrl+Shift+I/J/C`)،
  والتحديد والسحب، و`view-source:`، وتضمين الصفحة داخل iframe.
- مراقبة DevTools بقياسات الأبعاد (على سطح المكتب فقط لتجنّب إنذارات كاذبة
  داخل متصفحات Telegram/WhatsApp/Facebook).
- **إعفاءات مقصودة**: محركات البحث (SEO) وبوتات معاينة القنوات تمرّ بلا حجب
  كي تبقى المنشورات تُعرض بصورة صحيحة — الحجب لا يُعطّل النشر ولا SEO.
- `isSafeOpenUrl()` — يمنع فتح روابط خارج نطاق موثوق.

**الهوية البصرية للأصول**: أيقونات، `robots.txt`، `sitemap.xml`،
`llms.txt`، وسياسة الخصوصية ضمن `public/`.

---

## 4) الخادم والمصادقة (حيث تكمن الحماية الحقيقية)

كل ما له قيمة يعيش في **Convex** (`src/convex/`) خلف المصادقة، لا في الحزمة:

- **الجلسات**: الرموز تُخزَّن كـ **بصمة SHA-256** لا كنص صريح
  (`sha256Hex(token)` في `auth.ts`) — اختراق الجهاز لا يكشف جلسة صالحة.
- **الرموز المؤقتة (OTP)**: تُخزَّن مُجزّأة بـ SHA-256 أيضًا
  (`submissions.ts`، `internal.ts`، `users.ts`).
- **اشتقاق المفاتيح**: `crypto.subtle.deriveBits` (PBKDF2) لتوليد
  مفتاح تشفير النسخ الاحتياطي بدل اشتقاقه مباشرة.
- **البصمة/الوجه للوحة التحكم** (`src/lib/biometric.ts`):
  WebAuthn platform authenticator على الويب (Touch ID / Face ID / بصمة
  أندرويد)، و BiometricPrompt الأصلي داخل التطبيق — بيانات اعتماد **مربوطة
  بالجهاز** ومسجَّلة لكل جهاز على حدة، ولا توجد مصادقة برمز عائم بديل.
- **مفاتيح القنوات** (`channelKeys.ts`) و **أسرار Supabase/Convex** تُقرأ
  في الخادم فقط؛ لا شيء منها يُشحن إلى العميل.
- **طبقات النشر**: `channelPush.ts` / `supabaseSink.ts` تعمل server-side
  وبمعزل تام عن طبقة حماية العميل.
- **سجل الأمان**: `secret-scan.yml` و `supabase-token-guard.yml` يمنعان
  تسرّب مفاتيح إلى المستودع.

---

## 5) الحد الفاصل (بصراحة)

| محمي بالكامل | محمي جزئياً (بحد أقصى ممكن من جهة العميل) |
|---|---|
| البيانات والسجلات في Convex/Supabase | واجهة العرض داخل الحزمة (تعتيم R8 + حجب التحديد/النسخ) |
| مفاتيح القنوات وأسرار النشر | كود JS المجمّع في `dist/` (قابل للقراءة نظرياً من متصفح مفتوح) |
| المصادقة والجلسات والصلاحيات | منع فتح DevTools (حاجز إزعاج لا قفل) |

أي ادعاء بـ «لا يمكن اختراقه إطلاقاً» سيكون كاذباً. ما يُنفَّذ هنا هو
المعيار الصحيح: **السرّ في الخادم، والعقدة المعروضة مجرد واجهة** — وأي
جهد هندسة عكسية على الحزمة لا ينتج إلا واجهة بلا بيانات ولا صلاحيات.

---

## فحص سريع قبل كل إصدار

```bash
bun tsc -b --noEmit                 # صحة الأنواع
node scripts/validate-store-listing.mjs
./node_modules/.bin/cap sync android
cd android && ./gradlew assembleRelease bundleRelease
apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
```

البصمة المطلوبة موثّقة أعلى في القسم 2، ومطابقتها تعني أن الترقية فوق
النسخة القديمة ستنجح دون حذفها.
