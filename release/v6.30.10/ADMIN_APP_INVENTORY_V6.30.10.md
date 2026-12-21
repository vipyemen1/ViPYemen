# جرد أقسام تطبيق الأدمن — v6.30.10

20 قسماً، بلا تكرار، وكل بطاقة تفتح شاشتها الحقيقية داخل التطبيق (`AdminMaster` راوتر محلي + زر رجوع).

| # | القسم (التسمية الجديدة) | الشاشة | مصدر البيانات (نفس جداول/RPC الويب) | الإجراءات التنفيذية | ما ينقصه مقارنة بويب الأدمن |
|---|---|---|---|---|---|
| 1 | نظرة عامة | `AdminDashboard.js` | `listings, ads, offers, profiles, orders, publishing_logs` | تحديث، تسجيل خروج | لا روابط تنقل سريعة من البطاقات إلى الأقسام (الويب يمرر setTab)، بلا رسوم بيانية |
| 2 | لوحة الكنترول | `ControlScreen.js` | `listings` (counts), `ads`, `offers`, `profiles`, `employer_ratings`, `match_suggestions`, `app_config/live_notices`, `followups`, `telegram-admin.getChannelHealth` | تحديث، فحص القناة، نشر إشعار مباشر، أرشفة القديم الآن، بناء فهرس البحث، بحث سريع | الويب يعرض timeline من 14 يوماً ويقسّم الأقسام؛ التطبيق يعرض الإحصاءات والإجراءات دون timeline |
| 3 | إعلانات التوظيف | `ListingsScreen.js` (jobs) | `listings` (origin=user, category=jobs) | تحديث، بحث/فلاتر، قبول ونشر (+إشعار +تيليجرام +message_id)، رفض، أرشفة، توثيق الرقم، تعديل، حذف | الويب فيه نافذة مراجعة متقدمة (PublishStudio، مدة النشر، PDF العقود، طلب تعديل) |
| 4 | طلبات التوظيف (المتقدمون) | `ApplicationsScreen.js` → `RecordsScreen.js` | `job_applications` | تحديث، بحث/فلاتر حالة، قائمة مختصرة، مقابلة، تعيين، رفض، تعديل، حذف | لا نموذج إضافة يدوي (الويب يعرض/يعدّل الحالات) |
| 5 | طلبات العقارات | `ListingsScreen.js` (real_estate) | `listings` (category=real_estate/realestate) | مثل 3 | مثل 3 |
| 6 | طلبات التسويق الإلكتروني | `ListingsScreen.js` (emarket) | `listings` (category=e_marketing/emarket) | مثل 3 | مثل 3 |
| 7 | طلبات البرمجيات | `ListingsScreen.js` (software) | `listings` (category=software) | مثل 3 | مثل 3 |
| 8 | الأرشيف | `ListingsScreen.js` (all, archived) | `listings` (status=archived) | تحديث، بحث، إعادة قبول ونشر، تعديل، حذف | لا إجراء استعادة مستقل (قبول ونشر يعيد الإدراج) |
| 9 | العمليات | `OperationsScreen.js` → `RecordsScreen.js` | `operations` | تحديث، بحث/حالة، إنشاء، تعديل، بدء/إكمال/إلغاء، أرشفة/فك أرشفة، حذف | مطابق للويب |
| 10 | طلبات العملاء | `RequestsScreen.js` | `requests`, `contact_messages` | تحديث، بحث/فلترة، تغيير حالة الطلب، إضافة ملاحظة، حذف، تغيير حالة رسائل التواصل | لا إرسال رد خارجي (بريد/واتساب) |
| 11 | إدارة الإعلانات والعروض | `PromotionsScreen.js` | `promotion_publishers, promotion_verifications, promotion_replies, offers, ads, contact_messages`, `auto-ingest.sync`, `telegram-admin.publishManual` | تحديث، سحب الآن، نشر تلغرام، CRUD ناشرين، ردود، تحقق جديد/تحديث/كنس 48س، حالة عروض/إعلانات | لا إرسال تلقائي للردود عبر قنوات خارجية |
| 12 | الإعلانات الترويجية | `AdsScreen.js` | `ads`, `telegram-admin.repush` | تحديث، بحث/فلترة، إنشاء، تعديل، تفعيل/إيقاف/أرشفة، نشر تلغرام، حذف | حقول المعلن متاحة في شاشة النشر اليدوي لا في نموذج الإعلان هنا |
| 13 | العروض | `OffersScreen.js` | `offers`, `telegram-admin.repush` | تحديث، بحث/فلترة، إنشاء، تعديل، نشر/أرشفة، تمييز، نشر تلغرام، حذف | مطابق للويب |
| 14 | الإشعارات | `NotificationsScreen.js` | `notifications` | تحديث، بحث، إرسال إشعار (عنوان/نص/تصنيف/جمهور)، تفاصيل، حذف | لا إشعارات push خارجية (جدول in-app فقط) |
| 15 | بيانات العملاء | `ClientsScreen.js` | `followups` | تحديث، إحصاءات، بحث/تصنيف، إضافة عميل يدوي، تغيير الحالة/السبب/الملاحظة، حذف | مطابق للويب |
| 16 | الحملات البريدية | `EmailCampaignsScreen.js` | `email_campaigns`, `email_subscribers` | تحديث، إنشاء/تعديل/حذف حملة، تغيير حالة، إدارة المشتركين | الإرسال الفعلي يتطلب `RESEND_API_KEY` (رسالة NOT_CONFIGURED صريحة) |
| 17 | التوثيق الإلكتروني والعقود | `ContractsScreen.js` → `RecordsScreen.js` | `contracts` | تحديث، بحث/حالة، إنشاء عقد، توقيع، تم الدفع، إلغاء، أرشفة، تعديل، حذف | الويب فيه تسجيل صوتي وتوليد PDF وعرض voice_url |
| 18 | النشر اليدوي في القنوات | `PublishingScreen.js` + `TelegramCard.js` | `ads, offers, publishing_logs`, `telegram-admin` (getChannelSetup/Health/Switches/saveTelegram/sendTest/publishManual/repush/...) | إنشاء ونشر إعلان/عرض فوراً، تبديل الحالة، تم البيع/أرشفة، حذف، **حفظ معرف القناة + getChat**، **إرسال تجريبي**، نشر يدوي، إيقاف/استئناف، أوامر، ويبهوك | يوتيوب غير مهيأ، تعديل ملف البوت مقيد بـ ADMIN_IDS |
| 19 | المصادر وإخفاء الهوية | `AutoIngestScreen.js` | `ingest_sources, ingest_logs, ingest_blocklist, listings(pending_review), app_config/anonymity`, `auto-ingest.sync`, `telegram-admin.getChannelHealth/publishListing` | تشغيل السحب اليدوي، إضافة/تعديل/تفعيل/حذف مصدر، ربط بطلب، مراجعة المعلّق (قبول+إشعار+تلغرام / رفض / حذف)، المحظورات، **ضبط إخفاء الهوية وحفظه** | لا تحرير جماعي متقدم (نفس وظائف الويب الأساسية) |
| 20 | قسم المطور | `SettingsScreen.js` | `profiles(admin), app_config`, `telegram-admin` | حفظ (صيانة/روابط متجر/رسالة تحديث)، حفظ كل مفتاح app_config، إضافة/تحديث مفتاح، فحص/حفظ قناة تلغرام وإرسال تجريبي | إدارة المشرفين والتكاملات الخارجية للقراءة فقط (لا أزرار وهمية؛ تحتاج service role) |

## إصلاحات v6.30.10 في تطبيق الأدمن
- الراوتر المحلي داخل `AdminMaster` يضمن فتح كل بطاقة؛ لا اعتماد على أسماء مسارات الـstack.
- إزالة تكرار «طلبات التوظيف» (أصبحت «إعلانات التوظيف» و«طلبات التوظيف (المتقدمون)» في التطبيق والويب).
- حالات تحميل (`ActivityIndicator`) وفراغ (نصوص واضحة) وخطأ (`ErrorState` + إعادة المحاولة) في الشاشات.
- إزالة الأزرار الوهمية من «قسم المطور» (فريق الإدارة والتكاملات صارت معلومات للقراءة فقط).
