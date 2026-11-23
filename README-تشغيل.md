# ViP Yemen — التشغيل بنقرة واحدة

## الأمر الوحيد الذي تحتاجه

افتح الجهاز ثم شغّل:

```
start.bat        (ويندوز)
bash start.sh    (ماك / لينكس)
```

هذا كل شيء. الملف يشغّل تلقائياً: PocketBase المحلي، ثم عامل المزامنة، ثم موقع الويب، ويفتح المتصفح على `http://127.0.0.1:4173`.

للتشغيل التلقائي مع بدء ويندوز (مرة واحدة فقط):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
```

بعدها يصبح كل شيء تلقائياً: بمجرد فتح الكمبيوتر يعمل PocketBase والمزامنة والموقع.

---

## ماذا يعني «مزدوج» بالضبط

| الحالة | من يخدم الموقع والتطبيق | هل يفقد شيئاً؟ |
|---|---|---|
| الكمبيوتر شغال | PocketBase المحلي (2 ثانية) | لا — أسرع مسار |
| الكمبيوتر طافي و Render شغال | PocketBase على Render (2 ثانية) | لا — نسخة كاملة على قرص دائم |
| الاثنان طافيان | Supabase (آخر ملاذ) | لا — القراءة تعمل، والكتابات تُحفظ في Upstash وتُزامن لاحقاً |

قيمة `start.bat` ليست شرطاً لبقاء الموقع: الموقع المنشور على Vercel والتطبيق يعملان دائماً من السحابة. دور الكمبيوتر هو الطبقة الأسرع والمصدر الأساسي للبيانات.

---

## إعداد لمرة واحدة

1. **Render**: أنشئ Blueprint من المستودع — سيقرأ `render.yaml` وينشئ خدمة `vipyemen-pocketbase` من `pocketbase/Dockerfile`.
   - أضف من لوحة Render: `PB_ADMIN_EMAIL` و`PB_ADMIN_PASSWORD`.
   - القرص الدائم يُركّب على `/pb_data`. **(قرص Render الدائم وعدم النوم يتطلبان خطة مدفوعة؛ الخطة المجانية تنام بعد ~15 دقيقة ولا تقبل قرصاً.)**
2. **الكمبيوتر**: انسخ `env.example` إلى `.env` واملأ القيم من لوحاتك (لا تُكتب القيم هنا أبداً)، ثم:
   ```
   npm ci
   npm run pb:bootstrap
   npm run system:status
   ```
3. **Vercel**: لا تحتاج أي متغير — العنوان الافتراضي هو خدمة Render الرسمية `https://vi-p-yemen-v3.onrender.com`. لتغييره أو تعطيله: `POCKETBASE_RENDER_URL=...` أو `POCKETBASE_REMOTE_DISABLED=1`.

---

## اختبار الحالات الثلاث

```
npm run system:status
```

- **الكمبيوتر شغال**: `pocketbase.local = ok` و`active_layer = PocketBase محلي`.
- **الكمبيوتر طافي**: أوقف PocketBase المحلي فقط (`scripts\stop.bat`) ثم أعد الفحص — يجب أن يتحول `active_layer` إلى `PocketBase على Render`.
- **الاثنان طافيان**: أغلق Render أيضاً — يجب أن يظهر `Supabase (الاحتياطي)` و`queue` يحتفظ بالعمليات. أعد تشغيل PocketBase ثم شغّل `npm run sync:once` وستُطبَّق العمليات المؤجلة.

فحص المسار الحقيقي للقراءة:

```
curl "https://vi-p-yemen.vercel.app/api/public-cache?kind=ad"
```

الحقل `source` في الاستجابة يخبرك أي طبقة خدمت الطلب.

---

## المزامنة

```
npm run sync        # حلقة مستمرة كل 30 ثانية
npm run sync:once   # تمريرة واحدة
```

- ثنائية الاتجاه: PocketBase → Supabase و Supabase → PocketBase، بمؤشرات محفوظة في Upstash.
- كل كتابة تفشل تُوضع في طابور `vip:sync:ops`، وتُعاد تلقائياً، وبعد 5 محاولات تُنقل إلى `vip:sync:dlq` (محدودة بـ1000 عنصر).
- لا تكرار: كل صف يحمل `external_id` فريداً، والكتابة `upsert` لا `insert`.

## الملفات

| الملف | الدور |
|---|---|
| `lib/db-client.js` | سلسلة الفشل الثلاثية + قراءة/كتابة PocketBase و Supabase |
| `lib/upstash-queue.js` | الطابور + الكاش + المؤشرات (TTL دائم، حدود صارمة) |
| `workers/sync-worker.js` | المزامنة ثنائية الاتجاه |
| `supabase_schema.sql` | `external_id` + `ratings` + `sync_state` + فهارس + RLS |
| `pocketbase_schema.json` | مخطط PocketBase الكامل |
| `scripts/pb-bootstrap.mjs` | إنشاء المجموعات الناقصة فقط |
| `pocketbase/Dockerfile` | صورة PocketBase لـ Render |
| `scripts/serve.mjs` | سيرفر الموقع المحلي + وكيل `/api` |
| `env.example` | أسماء المتغيرات فقط (أدوات المستودع تحجب تسمية `.env.example`) |

## خدمة Render الحالية (vi-p-yemen-v3)

- المستودع: `vipyemen1/vi-p-yemen-server`، الصورة تبني PocketBase **0.23.0** والقرص على `/pb/pb_data`.
- الفحص الحيّ: `GET /api/health` → 200. لكن النسخة **بلا أي Collections** بعد، لذا لا تخدم قراءة حتى تُنشأ مخططاتها.
- تنبيه: `plan: free` مع `disk` غير مسموح في Render؛ إمّا خطة مدفوعة للقرص وعدم النوم، أو قبول أن الخدمة تنام وتفقد بياناتها عند إعادة النشر.

### إنشاء حساب المشرف على Render (مرة واحدة)

PocketBase ≥0.23 يرفض إنشاء أول مشرف بلا مصادقة (يرد `403 Only superusers can perform this action`)، لذلك يُنشأ من entrypoint عند الإقلاع. ملفاته جاهزة في `pocketbase/render-server/` داخل هذا المستودع.

1. **انسخ الملفين إلى مستودع السيرفر** (`vipyemen1/vi-p-yemen-server`): `entrypoint.sh` و`Dockerfile` من `pocketbase/render-server/`. (أو امنح تطبيق Freebuff صلاحية على ذلك المستودع ليدفعها تلقائياً.)
2. **المتغيرات في Render وليس في GitHub**: Render → خدمة `vi-p-yemen-v3` → **Environment** → أضف `PB_ADMIN_EMAIL` و`PB_ADMIN_PASSWORD`. أسرار GitHub Secrets **لا تُحقن** في حاويات Render، فهي للـ Actions فقط.
3. **Deploy**: بعد الحفظ أعد النشر. ابحث في **Logs** عن `[pb] superuser ready`. عندها يفتح `https://vi-p-yemen-v3.onrender.com/_/` بالبريد وكلمة المرور المضبوطين، ويُنشأ ملف `.admin-provisioned` فلا تُغيَّر كلمة المرور عند أي إعادة تشغيل لاحقة (غيّرها من داخل اللوحة متى شئت).
4. **بعد إنشاء الحساب** شغّل من جهازك:
   ```
   set POCKETBASE_ADMIN_EMAIL=...
   set POCKETBASE_ADMIN_PASSWORD=...
   npm run pb:bootstrap
   npm run sync:once
   ```
   فيمتلئ `public_cache` وتصبح الطبقة الثانية تخدم القراءة فعلياً.

بديل بلا تعديل الملفات: Render → Settings → **Docker Command** = 
`/bin/sh -c "/pb/pocketbase superuser upsert $PB_ADMIN_EMAIL $PB_ADMIN_PASSWORD --dir=/pb/pb_data; exec /pb/pocketbase serve --http=0.0.0.0:8090 --dir=/pb/pb_data"` مع نفس متغيري البيئة.

## المسار الذي لا يعتمد على Convex (Supabase أولاً)

- `GET /api/public-settings` يقرأ جدول `settings` في Supabase بمفاتيح بيضاء
  (`brandName`, `androidDownloadUrl`, `iosDownloadUrl`, `appStores`, …) بلا أي
  اعتماد على Convex. يحتاج فقط `SUPABASE_URL` + `SUPABASE_ANON_KEY`
  (أو `SUPABASE_SERVICE_ROLE_KEY`). عند غيابها يعيد `settings: {}` بدل الخطأ
  وتعمل الواجهة بالقيم الافتراضية المضمّنة.
- جدول `settings` يُنشأ ويُبذر من `supabase_schema.sql` (مفتاح/قيمة JSONB،
  قراءة عامة، كتابة لـ`service_role` فقط).
- الويب يقرأ الإعدادات من Convex إن كان حياً، وإلا يتحول تلقائياً إلى
  `/api/public-settings`، وكذلك تطبيق الجوال (`loadRemoteStores`) — فيتغير
  متجر التوجيه من بيانات Supabase بلا بناء جديد.

## خطة الكمبيوتر كسيرفر أساسي (عند تشغيله لاحقاً)

الهدف: PocketBase على جهازك = الطبقة الأولى، Render = الثانية، Supabase = الثالثة، والطابور على Upstash لا يفقد شيئاً.

1. **تثبيت PocketBase محلياً** (مرة واحدة): `powershell -ExecutionPolicy Bypass -File scripts/install-pocketbase.ps1`
   ثم أنشئ مشرف الجهاز: `.\pocketbase\pocketbase.exe superuser upsert البريد كلمة_المرور --dir=.\pocketbase\pb_data`
2. **المخطط**: `npm run pb:bootstrap` (ينشئ المجموعات الثماني الناقصة فقط، آمن للتكرار).
3. **التشغيل اليومي**: `start.bat` — يشغّل PocketBase + الموقع المحلي + عامل المزامنة.
4. **التشغيل التلقائي مع ويندوز**: `powershell -ExecutionPolicy Bypass -File scripts/install-autostart.ps1` (مهمة مجدولة عند تسجيل الدخول).
5. **التحقق**: `npm run system:status` → `active_layer = PocketBase محلي` و`pocketbase_health.local = ok`.
6. **وصول Vercel إلى جهازك**: PocketBase المحلي غير قابل للوصول من الإنترنت مباشرة. إن أردت أن يخدمه الموقع السحابي فعلاً فأنشئ نفقاً عاماً (Cloudflare Tunnel) وحدّد `POCKETBASE_URL` على عنوانه؛ بدونه يبدأ Vercel من Render ثم Supabase بلا أي خطأ للمستخدم.
7. **عند إطفاء الجهاز**: لا تفعل شيئاً — المهلة 2000ms تُسقط الطبقة الأولى تلقائياً وينتقل الطلب إلى Render/Supabase، والعمليات تُحفظ في `vip:sync:ops`.
8. **عند عودته**: `npm run sync` (أو `start.bat`) يعيد تطبيق العمليات المؤجلة بمؤشرات Upstash وبـ`external_id` فريد — بلا فقدان ولا تكرار.

## ملاحظات صريحة

- PocketBase المحلي لا يمكن الوصول إليه من Vercel إلا عبر نفق عام (Cloudflare Tunnel). بدونه، الطبقة الأولى على Vercel هي Render أو Supabase.
- «بدون توقف أبداً» يتحقق فقط إذا كانت خدمة Render على خطة لا تنام ولها قرص دائم. على الخطة المجانية تنام الخدمة، وحينها يخدم Supabase بلا أي خطأ ظاهر للمستخدم.
