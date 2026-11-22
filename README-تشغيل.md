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
- الخطوة المطلوبة مرة واحدة: افتح `https://vi-p-yemen-v3.onrender.com/_/` وأنشئ حساب المشرف (أو سجّل الدخول إن كان موجوداً)، ثم على جهازك:
  ```
  set POCKETBASE_ADMIN_EMAIL=...   (أو export على ماك/لينكس)
  set POCKETBASE_ADMIN_PASSWORD=...
  npm run pb:bootstrap
  npm run sync
  ```
  بعدها تمتلئ `public_cache` والإعلانات تلقائياً من Supabase، ويصبح مسار القراءة: كمبيوترك ← Render ← Supabase.
- تنبيه: `plan: free` مع `disk` غير مسموح في Render؛ إمّا خطة مدفوعة للقرص وعدم النوم، أو قبول أن الخدمة تنام وتفقد بياناتها عند إعادة النشر.

## ملاحظات صريحة

- PocketBase المحلي لا يمكن الوصول إليه من Vercel إلا عبر نفق عام (Cloudflare Tunnel). بدونه، الطبقة الأولى على Vercel هي Render أو Supabase.
- «بدون توقف أبداً» يتحقق فقط إذا كانت خدمة Render على خطة لا تنام ولها قرص دائم. على الخطة المجانية تنام الخدمة، وحينها يخدم Supabase بلا أي خطأ ظاهر للمستخدم.
