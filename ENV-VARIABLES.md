# ViP Yemen Platform — Environment Variables Reference
# ====================================================
# This file documents all required environment variables.
# Actual values are set in Vercel, GitHub Secrets, Supabase, and Convex Dashboard.
# NEVER commit actual secrets to the repository.

## SITE IDENTITY (public build)
- `VITE_SITE_URL` — `https://vi-p-yemen.vercel.app` (canonical origin used by SEO/route pages)
- `VITE_FINAL_DOMAIN` — `https://vi-p-yemen.vercel.app`
- `VITE_APP_NAME` — `VIP Yemen`
- `VITE_BRAND_NAME` — `VIP Yemen`
- `VITE_GITHUB_ORG` — `vipyemen1`
- `VITE_GITHUB_REPO` — `vipyemen1/ViPYemen`
- `VITE_SUPABASE_PRIMARY` — `0` (failover) أو `1` (قراءة Supabase أولاً)

## CONVEX (Primary Backend)
- `VITE_CONVEX_URL` — Backend URL (e.g., `https://xxx.convex.cloud`)
  ⚠️ يجب أن يكون رابط **`.convex.cloud`** (عنوان العميل). إن أُعطي رابط
  HTTP Actions (`.convex.site`) حوّلته سير العمل تلقائياً إلى `.convex.cloud`.
  ويُقبل أيضاً الاسم البديل `VITE_CLOUD_URL`. ويُقرأ من متغير المستودع **أو
  من الأسرار** (أيّهما وُجد). 🛡️ حماية: إن كان النشر الذي يشير إليه العنوان
  فارغاً أو لا يستجيب، تُثبَّت الحزمة تلقائياً على النشر الحيّ الحامل للبيانات
  مع تحذير صاخب وطريق إصلاح واضح في سجل التشغيل.
- `CONVEX_DEPLOY_KEY` — Deploy key for CI/CD (server-side only)
  ويُقبل الاسم البديل `VITE_CONVEX_DEPLOY_KEY` — إن وُجد المفتاحان فسير العمل
  ينشر بكلٍّ منهما ويُفضّل الذي يستهدف النشر الحيّ الحامل للبيانات.

> ⚠️ **مهم:** بدون `CONVEX_DEPLOY_KEY` لا ينفّذ سير `release.yml` أمر
> `convex deploy` على الإنتاج، فتصل تغييرات الواجهة فقط ويبقى الباك اند
> على نسخته القديمة (نقاط `/health` و`/channels` ترجع 404). أضف السر إلى
> GitHub Secrets لتصل كل التحسينات إلى الإنتاج.
>
> 🔸 **متى يُطبَّق فعلاً؟** أمر `convex deploy` موجود داخل `release.yml` وحده،
> وهذا السير يعمل **على وسم `v*` فقط** (`on: push: tags: v*`) لا على الدفع
> العادي إلى `main`. فدفع فرع main ينشر الواجهة فقط؛ ونشر الباك اند يحتاج
> وسم إصدار. أما أسرار القنوات (تيليجرام/فيسبوك/يوتيوب) فتُزامَن مع كل دفع
> إلى main عبر `convex-env-sync.yml`.

> ℹ️ **مفاتيح تيليجرام ويوتيوب** يمكن إضافتها أيضاً من لوحة التحكم:
> تبويب «النشر اليدوي في القنوات» ← بطاقة «مفاتيح تيليجرام ويوتيوب».
> الأولوية دائماً لمتغير البيئة هنا؛ وما تُحفظ في اللوحة احتياط سريع
> يعمل فوراً. الأبعد: أضف نفس القيمة في GitHub Secrets وSupabase.

## SUPABASE (Public read replica + event archive)
- `VITE_SUPABASE_URL` — Project URL (e.g., `https://xxx.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Public anon key (safe for client)
- `SUPABASE_SERVICE_ROLE_KEY` — Admin key (server-side only)
- `VITE_SUPABASE_PRIMARY` — اختياري: `1` يجعل نسخة Supabase العامة هي
  المصدر الأول للقراءة بدل انتظار تعذّر/تباطؤ Convex. الافتراضي هو
  **failover** آمن: Convex أولاً، ثم Supabase، ثم لقطة المتصفح.
- `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` — اختياريان لتفعيل
  كاش Redis حقيقي على `/api/public-cache` (يُقبل بديل Vercel KV:
  `KV_REST_API_URL` + `KV_REST_API_TOKEN`). بدونهما يبقى كاش Vercel Edge
  و`stale-while-revalidate` فعّالين.

## AI ENGINE
- `VITE_GEMINI_KEY` — Google Gemini API key for assistant

## TELEGRAM (Channel Auto-Publishing) — Bot: @vipyemen_bot
- `TELEGRAM_BOT_TOKEN` — Bot token (default: built-in for @vipyemen_bot)
- `TELEGRAM_CHANNEL_ID` — معرف القناة الرقمي الكامل مثل `-1004412018825` (لا يُقرأ إلا من Supabase Edge Function Secrets؛ لا يوجد متغير `TELEGRAM_CHAT_ID`).
- `CONVEX_HTTP_ACTIONS_URL` — **(جديد)** رابط HTTP Actions العام للناشر، بصيغة
  `https://<deployment>.convex.site`. يبني عليه البوت رابط الردّ
  (`<base>/telegram/webhook`) عبر `setWebhook`. إن لم تُضبط، يُستنتج الرابط من
  `CONVEX_SITE_URL` مع تحويل النطاق إلى `.convex.site` تلقائياً.
  البدائل المقبولة بالاسم نفسه: `TELEGRAM_WEBHOOK_BASE_URL` · `VITE_HTTP_ACTIONS_URL` ·
  `VITE_CONVEX_SITE_URL` · `CONVEX_ACTIONS_URL` · `HTTP_ACTIONS_URL` — أيّها وُجد
  أولاً هو المستخدم.

## WHATSAPP (Channel Auto-Publishing)
- `WHATSAPP_ACCESS_TOKEN` — Cloud API access token
- `WHATSAPP_PHONE_NUMBER_ID` — Business phone number ID
- `WHATSAPP_BROADCAST_TO` — Recipient phone numbers, comma-separated
- `WHATSAPP_GROUP_ID` — **(جديد)** معرّف المجتمع/المجموعة في واتساب الخاص بالمنصة
  (أرقام فقط أو ينتهي بـ `@g.us`) — للنشر في جروب واتساب. النشر للمجموعات يتم عبر بوابة
  OpenWA المجانية لأن WhatsApp Cloud API لا يدعم المجموعات. القناة متوقفة افتراضياً حتى
  تُضبط ثم تُفعَّل من لوحة التحكم ← النشر اليدوي في القنوات.

## SUPABASE — مستودع الأحداث (طبقة التوزيع الآمنة بين Convex و Supabase)
- `SUPABASE_URL` — رابط مشروع Supabase بصيغة `https://<project-ref>.supabase.co`
  (يُقبل أيضاً الاسم البديل `VITE_SUPABASE_URL`)
  > 🔧 **معايرة تلقائية (v6.10.6):** إن ضُبط المفتاح ولم يُضبط الرابط، يستخرج
  > action المزامنة معرّف المشروع من مطالبة `ref` داخل مفتاح الخدمة ويبني
  > الرابط منه بنفسه — فلا حاجة لضبط يدوي. الأمصار الحديثة غير المبنيّة على
  > JWT (`sb_secret_*`) تحتاج ضبط `SUPABASE_URL` صراحةً.
- `SUPABASE_SERVICE_ROLE_KEY` — مفتاح الخدمة (server-side فقط، يتجاوز RLS)
  (يُقبل أيضاً `SUPABASE_SERVICE_ROLE`)

> 🧭 **التوزيع المعتمد (v6.16.0):**
> • **Convex = مصدر الحقيقة للمعاملات والكتابة** (OTP، المراجعة، المحادثة،
>   الصلاحيات). لا يتغيّر مسار كتابة واحد.
> • **Supabase = مصدر القراءة العامة + أرشيف الأحداث**: جدول
>   `public.public_cache` يحمل نفس مخرجات الاستعلامات العامة (بلا هواتف
>   وظائف/ملاحظات إدارة/مصادر داخلية)، ويُحدَّث كل 5 دقائق وعند
>   `supabasePrimary.ensurePublicCache` الأولي.
> • **قراءة أولى مستقلة:** `/api/public-cache` على Vercel يقرأ Supabase
>   بمفتاح الخدمة من الخادم؛ لا يصل المفتاح للمتصفح. عند تعذّر Convex
>   تستخدم الواجهة هذا المصدر تلقائياً بعد مهلة قصيرة، ثم لقطة المتصفح.
> • **كاش Redis حقيقي اختياري** فوق الـ endpoint عند ضبط Upstash/KV، مع
>   كاش Edge/CDN افتراضي.
> • **أرشيف الأحداث:** `emailLog` · `archiveLog` · `channelPauseLog` ·
>   `loginAttempts` · `platformUsage` في `event_warehouse` عبر cron كل
>   5 دقائق (`supabaseSink.drain`) — upsert idempotent ونقاط تقدّم.
> • المخططات: `20261025120000_event_warehouse.sql` و
>   `20261115000000_public_cache.sql`. RLS مفعّل؛ `public_cache` للقراءة
>   العامة فقط، وبقية الأرشيف للخدمة وحدها.
> • **ترحيلات CI:** Supabase CLI v3 يستخدم `db push --remote --yes`،
>   و`gen types --remote` — لا `db push` محلياً.
> • **المعايرة التلقائية:** بلا المفتاحين يسجّل الأكشن «غير مضبوط» ولا يفعل
>   شيئاً (لا خطأ، لا تأثير على التطبيق). للفحص:
>   `POST https://<deployment>.convex.cloud/api/action`
>   `{"path":"supabaseSink:testConnection","args":{},"format":"json"}`
>   والحالة الإدارية عبر `supabaseSink.mirrorStatus` (تتطلب جلسة مدير).
>
> ✅ **المشروع الحالي:** `yubjinfqrrikxpcuwdum` — الرابط يُضبط عبر السرّ
> `VITE_SUPABASE_URL` ويُزامَن تلقائياً مع كل دفع إلى main (يُقبل أيضاً
> `SUPABASE_URL` · `SUPABASE_PROJECT_URL`).
>
> 🔎 **اختيار ذاتي بين المرشحين:** يفحص سير المزامنة كل رابط مُزامَن بطلب
> خفيف إلى `/rest/v1/` ويُزامَن أول مضيف حيّ؛ وداخل النشر يفحص action
> المزامنة مرشيحين (المُزامَن ثم المستنتج من المفتاح) ويستخدم أول يعمل —
> فلا تُعطّل الطبقة برابط ميّت، ويظهر الدليل في
> `supabaseSink:testConnection` عبر ‎`urlSource`‎ و‎`probeFailures`‎.
>
> ⚠️ **مرجع ميّت محجوب:** `etgkhpasgfgeofifditu` (المشروع القديم) لم يعد
> يحلّ — إن وُجد في أي سرّ فاحذفه أو استبدله بالمرجع الحالي.

## MULTI-CLOUD FILE ARCHIVE (الأرشفة السحابية متعدّدة الأهداف)
- `STORAGE_WEBDAV_URL` — رابط مجلد WebDAV (Nextcloud / Strato / Box / IceWarp / rclone serve webdav)
- `STORAGE_WEBDAV_USER` — اسم المستخدم (يُترك فارغاً إن لم تطلب المصادقة)
- `STORAGE_WEBDAV_PASS` — كلمة المرور / رمز التطبيق
> كل ملف يُرفع يُنسخ آلياً إلى: تيليجرام (النسخة الدائمة) + جروب فيسبوك + مجتمع واتساب
> (وصف + رابط) + هذا المجلد السحابي — بمحاورات متوازية ودون إسقاط بعضها.
> انظر `CLOUD-STORAGE.md` لقائمة المزوّدين المجانيين وبيانات كل منهم.

## YOUTUBE (Video Publishing — قناة يوتيوب للمنصة)
- `YOUTUBE_CLIENT_ID` — OAuth Client ID من Google Cloud Console (Google.Apis.YouTube.v3)
- `YOUTUBE_CLIENT_SECRET` — سرّ عميل OAuth
- `YOUTUBE_REFRESH_TOKEN` — رمز التحديث الذي يُولَّد مرة واحدة عبر موافقة الحساب ويظل دائماً
> الفيديو العمودي يُحوَّل آلياً إلى صيغة يوتيوب الأفقية 16:9 داخل المتصفح قبل الرفع
> (لوحة التحكم ← النشر اليدوي في القنوات ← «نشر فيديو على قناة يوتيوب»).

## WHATSAPP — Free OpenWA Gateway (alternative to Cloud API)
Saved in Convex `settings` table from Dashboard → Settings → WhatsApp card (no env needed):
- `openwaBaseUrl` — e.g. `https://openwa.onrender.com` (self-hosted, free)
- `openwaApiKey` — `X-API-Key` created in the OpenWA dashboard (OPERATOR role)
- `openwaSessionId` — session UUID from `POST /api/sessions` (pair via QR)
Source: https://github.com/rmyndharis/OpenWA — used automatically when Meta Cloud API is not configured.

## FACEBOOK (Page + Group Auto-Publishing)
- `FACEBOOK_ACCESS_TOKEN` — Permanent **Page** Access Token with `pages_manage_posts` + `publish_to_groups` permissions
- `FACEBOOK_PAGE_ACCESS_TOKEN` — *(بديل اختياري)* توكن صفحة دائم يُلصق مباشرة — لا يحتاج App ID ولا App Secret
- `FACEBOOK_PAGE_ID` — Page numeric ID: `102672588647591` (https://facebook.com/vipyemen1)
- `FACEBOOK_PAGE_NAME` — اسم الصفحة كما يظهر في المنشورات (اختياري)
- `FACEBOOK_GROUP_ID` — Group ID: `346010664332427` (https://facebook.com/groups/346010664332427/)
- `FACEBOOK_APP_ID` — معرّف التطبيق *(يُستخرج آلياً من التوكن، والقيمة الافتراضية في الكود هي `1142667409976840` — معرّف عام وليس سرّاً)*
- `FACEBOOK_APP_SECRET` — سرّ التطبيق — **المتغير الوحيد الملزم يدوياً** لتفعيل التبديل والتجديد الذاتي (لا يُكشف أبداً ولا يمكن استنباطه)

> 🛑 **الوحيد الذي يهم للنشر هو متغيرات نشر Convex** (Convex Dashboard ← Settings ←
> Environment Variables). متغيرات GitHub/Vercel/Render تُصلح فقط واجهة الموقع ولا تصل
> إلى مُنشِر القنوات إطلاقاً — إضافة التوكن هناك لن تفعّل النشر الآلي.

### 🔄 المزامنة الآلية: أسرار المستودع ← بيئة Convex (v6.7.55)
سير عمل `Sync Convex environment (repo secrets → backend)`
(`.github/workflows/convex-env-sync.yml`) يدفع **قيم** الأسرار التالية إلى متغيرات بيئة
الناشر الحقيقية عند **كل دفع إلى main** (أو من تبويب Actions ← Run workflow) — بلا طباعة أي قيمة:
`FACEBOOK_ACCESS_TOKEN` · `FACEBOOK_PAGE_ACCESS_TOKEN` · `FACEBOOK_APP_ID` ·
`FACEBOOK_APP_SECRET` · `FACEBOOK_PAGE_ID` · `FACEBOOK_GROUP_ID` · `TELEGRAM_BOT_TOKEN` ·
`TELEGRAM_CHANNEL_ID` · `WHATSAPP_GROUP_ID` ·`YOUTUBE_CLIENT_ID` · `YOUTUBE_CLIENT_SECRET` · `YOUTUBE_REFRESH_TOKEN` ·
`SUPABASE_URL` · `SUPABASE_SERVICE_ROLE_KEY`.

**تحديث التوكن بعد تجديده:** ضع القيمة الجديدة في سرّ المستودع المطابق ثم ادفع أي تعديل
إلى main (أو اضغط Run workflow) — تُزامَن خلال ثوانٍ، وخلال 5 دقائق تستورد النظام التوكن
وتختبر النشر فعلياً ويرفع الإيقاف عن الصفحة تلقائياً. راجع الحالة في `…/site/channels`.

### How to get the Facebook Access Token:
1. Go to https://developers.facebook.com/apps → Create App → Business type
2. Add Product: Facebook Login + Pages
3. Permissions needed: `pages_manage_posts` + `pages_read_engagement` + `publish_to_groups`
4. Open Graph API Explorer → Select app **Vipyemen**
5. **IMPORTANT**: From the "User or Page" dropdown → Select **page Vipservicesyemen** (not User Token!)
6. Check all permissions → Generate token → Must include `pages_manage_posts` and `publish_to_groups`
7. Extend token: paste into https://developers.facebook.com/tools/debug/accesstoken → Extend Access Token

## ANDROID SIGNING (CI/CD)
- `ANDROID_KEYSTORE_B64` — Base64-encoded keystore
- `ANDROID_KEYSTORE_PASSWORD` — Keystore password
- `ANDROID_KEY_ALIAS` — Key alias (default: vipyemen)
- `ANDROID_KEY_PASSWORD` — Key password

## iOS SIGNING (Codemagic CI/CD)
- `APP_STORE_CONNECT_PRIVATE_KEY` — App Store Connect API key (.p8)
- `APP_STORE_CONNECT_KEY_ID` — API key ID
- `APP_STORE_CONNECT_ISSUER_ID` — Issuer ID
- `CERTIFICATE_PRIVATE_KEY` — Distribution certificate (.p12, base64)
- `CERTIFICATE_PASSWORD` — Certificate password
- `PROVISIONING_PROFILE_DATA` — Provisioning profile (base64)

---

## Convex Dashboard Setup
Set these in **Convex Dashboard → Settings → Environment Variables**:

| Variable | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | *(من @BotFather — لا تُكتب قيمته في المستودع؛ كانت قيمة قديمة مكتوبة هنا ويجب تبديلها)* |
| `TELEGRAM_CHANNEL_ID` | `-1004412018825` (Supabase Edge Function Secrets فقط) |
| `FACEBOOK_ACCESS_TOKEN` | *(your permanent PAGE token — see above. Must be Page Token, not User Token!)* |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | *(بديل: توكن صفحة دائم مباشرة — بلا حاجة لبيانات اعتماد التطبيق)* |
| `FACEBOOK_APP_ID` | `1142667409976840` *(مضبوط كافتراضي في الكود — لا حاجة لإضافته)* |
| `FACEBOOK_APP_SECRET` | *(App Secret — يُستخدم سرّياً للتبديل والتجديد الذاتي)* |
| `FACEBOOK_PAGE_ID` | `102672588647591` (numeric ID for Vipservicesyemen page) |
| `FACEBOOK_PAGE_NAME` | `Vipyemen للتوظيف والتسويق الإلكتروني والعقاري والخدمات البرمجية` |
| `FACEBOOK_GROUP_ID` | `346010664332427` |
| `WHATSAPP_ACCESS_TOKEN` | *(your WhatsApp Cloud API token)* |
| `WHATSAPP_PHONE_NUMBER_ID` | *(your WhatsApp phone number ID)* |
| `WHATSAPP_BROADCAST_TO` | *(comma-separated phone numbers)* |

## متغيّرات الإدارة المحلية (توثيق workplace-only فقط — ليستacus نشر ولا عميل)

هذا القسم يوثّق متغيّرات البيئة المخصصة لعملية التطوير المحلي فقط, ولا
تُستخدم في بناء الإصدارات ولا في عميل التطبيق.

- **الدور:** توكن فريق (Team Access Token) للوصول إلى **Convex Management API**
  للمراجعة والجرد. لا يستخدمه CI ولا الواجهة ولا الباك اند إطلاقاً — ونشر
  الإنتاج يعتمد على `CONVEX_DEPLOY_KEY` وحده (نطاق أضيق وأكثر أماناً).
- **🔧 المضيف الصحيح:** `https://api.convex.dev/v1/…` — **وليس**
  `api.convex.cloud` (ذلك المضيف يردّ 404 على مسارات الإدارة فيبدو المفتاح
  رديئاً وهو سليم — قَدْر أن يربك).

### فحوصات مفيدة (بلا طباعة أي قيمة)
```bash
# ١) صلاحية المفتاح ونوعه وفريقه

curl -sS -H "Authorization: Bearer $CONVEX_MANAGEMENT_KEY" \
  https://api.convex.dev/v1/token_details
# ٢) جرد مشاريع الفريق — يمنع أي «مشروع محرق» مجهول

curl -sS -H "Authorization: Bearer $CONVEX_MANAGEMENT_KEY" \
  https://api.convex.dev/v1/teams/<teamId>/projects
# ٣) نشرات المشروع

curl -sS -H "Authorization: Bearer $CONVEX_MANAGEMENT_KEY" \
  https://api.convex.dev/v1/projects/<projectId>/list_deployments
```

**مؤكَّد:** فريق واحد ← مشروع واحد `ViPYemen` ← نشرة واحدة
`necessary-whale-126`. لا مشاريع ولا نشرات أخرى في الحساب, فلا يوجد ما يحرق
الخطة المجانية بجانب إنتاجنا الحيّ.

> ملاحظة صيانة: سجلتُ سابقاً سطرين مكسورين (بلا `=`) في ملفّات `.env` و`.env.local`.
> لقد حذفتهما من تلك الملفّات. المفتاح الصحيح موجود ومشتقّ من مصدر آمن وليس
> من النصّ المكسور.
