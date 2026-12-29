# تطبيق الأدمن — السرعة والاستقرار (2026-12-29)

## 1) حدود الأداء المكتوبة (يقبلها المطور)

| المقياس | الحد | كيف يُقاس | الحالة |
|---|---|---|---|
| إقلاع التطبيق (حتى أول شاشة) | 2000 مللي ثانية | `telemetry.markAppReady()` في `App.js` + حدث `startup` | مُعرَّف في الكود؛ **لم يُقَس على جهاز بعد** |
| ظهور أي قائمة (زمن البيانات) | 1000 مللي ثانية | `measureScreen()` في `useQuery` لكل قائمة | مُعرَّف في الكود؛ **لم يُقَس على جهاز بعد** |
| خروج مفاجئ في جلسة اختبار كاملة | 0 | `captureError()` من معالج الأخطاء العام و`ErrorBoundary` | مُعرَّف في الكود؛ **لم يُقَس على جهاز بعد** |
| بداية الإقلاع | — | `Date.now()` من تحميل الوحدة حتى `useEffect` في `App` | — |

كل تجاوز يُسجَّل حدث `budget` محلياً. إن وُضع `EXPO_PUBLIC_SENTRY_DSN` تُرسل الأحداث إلى Sentry عبر واجهة Store العادية (بدون إضافة وحدة أصلية).

## 2) أسباب البطء والثقيل والتعليق التي أُصلحت

| السبب | العلاج |
|---|---|
| كل شاشات الأدمن كانت تُحمَّل في الذاكرة عند الإقلاع (استيراد ثابت في `AdminMaster`) | تحميل كسول: `require` عند فتح القسم فقط |
| `AdminDashboard` ينزّل 6 جداول كبيرة (5000 إعلان + 1000 مستخدم) في كل تحديث | RPC واحد `admin_home_bundle()` مع بديل صغير بعدّادات `head:true`؛ ونتيجته مخزنة |
| قوائم ضخمة داخل `ScrollView` و`map` بلا افتراضية | `FlatList` مع `windowSize` و`removeClippedSubviews` و`onEndReached` |
| جلب 500–5000 صف ثم تصفية وبحث في الجهاز | صفحات من الخادم (25 صفاً) وبحث/تصفية على الخادم عبر `ilike` و`eq` و`in` |
| كل فتح شاشة يظهر فارغاً ثم ينتظر الشبكة | تخزين ذكي: قراءة فورية من الذاكرة ثم تحديث في الخلفية (stale-while-revalidate) مع حفظ في AsyncStorage |
| `useLiveRefresh` يفتح قناة Realtime لكل جدول (5 قنوات في شاشة واحدة) ويستأنف بلا حماية | قناة واحدة لكل شاشة، منع التداخل، فحص كل 60–120 ثانية، وتوقف في الخلفية |
| فحص صلاحية الأدمن (شبكة ×3) يتكرر عند كل شاشة | تخزين 60 ثانية + طلب واحد مشترك (single-flight) + تصفير عند الدخول/الخروج |
| طلبات بلا مهلة تسبب تعليقاً على الشبكة الضعيفة | `AbortController` بمهلة 20 ثانية لكل طلب Supabase |
| صور كاملة بلا تحميل كسول | `thumbUrl` يحوّل صور Supabase إلى `/render/image/public/...?width=...&quality=...` و`LazyThumb` مع مؤشر تحميل |
| لا وصول إلى قاعدة البيانات عند البحث والفرز | ترحيل فهارس: `origin/status/category/created_at`، `updated_at`، وGIN trigram على `title` و`city` و`phone` و`name` |
| خروج صامت بلا سبب | معالج أخطاء عام + `ErrorBoundary` يسجّلان الرسالة والمكدس محلياً (آخر 50 حدثاً) |

## 3) الملفات

- `apps/admin-app/lib/cache.js`: ذاكرة + AsyncStorage، مفتاح واحد بطلب واحد، إبطال بالبادئة.
- `apps/admin-app/lib/useQuery.js`: `useCachedQuery` و`usePagedList`.
- `apps/admin-app/lib/telemetry.js`: أخطاء + قياس شاشات + حدود + إرسال Sentry اختياري.
- `apps/admin-app/lib/thumbs.js`: تحويل الصور + `LazyThumb`.
- `apps/admin-app/lib/useLive.js`: قناة واحدة وتحديث غير متداخل.
- `apps/admin-app/lib/adminGuard.js`: تخزين فحص الأدمن 60 ثانية.
- `apps/admin-app/lib/supabaseClient.js`: مهلة 20 ثانية.
- `apps/admin-app/screens/AdminMaster.js`: تحميل كسول + `FlatList`.
- `apps/admin-app/screens/AdminDashboard.js`: RPC مجمّع + كاش.
- `apps/admin-app/screens/ListingsScreen.js`، `RecordsScreen.js`، `ClientsScreen.js`: صفحات من الخادم + `FlatList` + كاش + صور مصغرة.
- `apps/admin-app/screens/PromotionsScreen.js`: كاش للبيانات، ترقيم صفحات لقائمة التحكم الكامل، بحث على الخادم، صور مصغرة.
- `apps/admin-app/screens/AdsScreen.js`، `OffersScreen.js`، `NotificationsScreen.js`: كاش ذكي.
- `supabase/migrations/20261229000000_v6364_admin_perf.sql`: فهارس + `admin_home_bundle()`.
- `scripts/check-admin-app-perf.mjs`: حارس دائم لهذه البنية، مربوط بـ`npm run check:admin-app`.

## 4) ما يلزم لإثبات الأرقام

1. طبّق ترحيل `20261229000000_v6364_admin_perf.sql`.
2. ابنِ APK جديداً (JS المخزّن في التطبيق المثبّت حالياً قديم؛ التعديلات لا تصل إلا ببناء جديد).
3. على جهاز حقيقي شغّل جلسة كاملة؛ الأرقام تُقرأ من `global.__VipAdminPerf()` أو من أحداث `startup` و`screen_data` و`budget`.

**لم تُقَس الأرقام على جهاز في هذه البيئة** (لا جهاز متصل). الحدود مكتوبة ومفعّلة، والقياس البرمجي جاهز.

## 5) مراجعة ناقدة بعد PR #116 (تحديث 2026-12-29)

| البند | ما أُصلح | ما بقي |
|---|---|---|
| الأمان: كاش الجهاز | `clearAllCache()` تمسح الذاكرة وAsyncStorage، وتُستدعى في `adminLogout`؛ عمر أقصى 24 ساعة وحذف تلقائي للمنتهي؛ اختبار `scripts/test-admin-cache.mjs` | يحتاج اختباراً على جهاز |
| RPC إداري | `admin_home_bundle` و`admin_control_stats` تفحصان `profiles.role='admin'` و`status` في الخادم وترفضان غير الأدمن (`raise exception 'forbidden'`) | اختبار حي بمستخدم عادي يحتاج Supabase |
| فحص الأدمن | كاش 60 ثانية + single-flight + تصفير عند الدخول/الخروج | إعادة التحقق عند العودة من الخلفية |
| ErrorBoundary | حاجز لكل قسم في `AdminMaster` مع زر إعادة المحاولة + حاجز عام في `App.js` | — |
| مهلة الشبكة | 10 ثوانٍ + إعادة محاولة واحدة لطلبات القراءة فقط + رسائل عربية واضحة | — |
| الصور المصغرة | `LazyThumb` يعيد المحاولة بالرابط الأصلي مرة واحدة إذا فشل التحويل | التحقق الحي من تفعيل التحويل يحتاج رابط صورة ومفتاح مشروع |
| ثبات الصفحات | ترتيب ثانوي `id` في Listings وRecords وClients وPromotions | اختبار 3 صفحات متتالية يحتاج بيانات إنتاج |
| مؤشر البيانات القديمة | رسالة تحذير عند فشل التحديث مع بقاء البيانات المحفوظة | — |
| القوائم الست | تحويل Requests وEmailCampaigns وPublishing وHealth إلى FlatList + ترقيم من الخادم | **Settings وAutoIngest لم يتحولا بعد** — يحتاج موعد إكمال |
| Sentry | إرسال فعلي عند تعيين `EXPO_PUBLIC_SENTRY_DSN` | **لا يوجد DSN حقيقي بعد** — مطلوب من المالك قبل البناء |

### الناقص صراحة (لم يُنجز بعد)
1. SettingsScreen وAutoIngestScreen: ما زالتا تستخدمان ScrollView مع قوائم متعددة؛ تحتاجان إعادة هيكلة إلى تبويبات + FlatList + ترقيم.
2. تطبيق الترحيل على Supabase واختبار RPC بمستخدم عادي واختبار 3 صفحات: يحتاج وصولاً إلى مشروع Supabase.
3. Sentry حقيقي في APK: يحتاج DSN من حسابك.
4. قياس الأرقام (APK size، الإقلاع، زمن كل شاشة، عدد الطلبات) على جهاز حقيقي.
5. سجل تدقيق موحد لكل إجراء إداري مع بحث في التطبيق: الإجراءات الحالية تسجل في `admin_audit_logs` و`publishing_logs` جزئياً، لا كلها؛ ويحتاج شاشة بحث وترقيم.
6. جرد السيطرة الكاملة (المستخدمون، الأقسام، الحملات، المصادر) وتنبيهات مسمّاة بأسماء الأقسام الحمراء: التقرير يحددها كخطة عمل، ولم تُنفذ كلها بعد.
