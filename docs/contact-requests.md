# طلبات العملاء وربط الطالب بالمعلن — ViP Yemen

> الإصدار: v6.14.14 · الوحدة: `src/convex/requests.ts` · الواجهة: `src/components/admin/AdminRequests.tsx`

## ١) كيف يصل الطلب؟

1. الزائر يفتح أي إعلان **منشور** في الويب أو التطبيق (وظيفة، عقار، منتج، خدمة برمجية).
2. يضغط زر الطلب المناسب لقسمه:
   - `أنا أطلب هذا العقار` (العقارات)
   - `أنا أطلب هذا المنتج` (التسويق الإلكتروني)
   - `أنا أطلب هذه الخدمة` (البرمجيات)
   - `أنا أطلب هذه الوظيفة` / `أريد توظيف هذا المتقدم` (التوظيف)
3. يُدخل اسمه ورقمه ورسالته (اختياري) → `requests.create`.

## ٢) ماذا يُحفظ؟

سجل في جدول `contactRequests` يحتوي:

| المجموعة | الحقول |
|---|---|
| الإعلان | `submissionId` · `submissionTitle` · `category` · `type` · `price` · `currency` |
| **لقطة المعلن** | `advertiserName` · `advertiserPhone` · `advertiserEmail` · `advertiserAddress` · `advertiserLocation` |
| الطالب | `requesterName` · `requesterPhone` · `requesterNote` |
| الإدارة | `status` · `linkMethod` · `linkedAt` · `linkedBy` · `handledBy` · `adminNote` · `notes[]` |

اللقطة تُحفظ **وقت الطلب** ولا تتغير: لو عدّل المعلن إعلانه أو حُذف أو أُرشف،
يبقى التواصل ممكناً من داخل اللوحة.

## ٣) دورة الحالة

`new` → `contacted` → `linked` → `closed` (أو `declined`).

- **ربط الطالب بالمعلن**: يفتح واتساب المعلن برسالة تحمل اسم الطالب ورقمه
  وملاحظته، ثم يسجّل `linked` + `linkMethod=whatsapp` + من نفّذ ومتى.
- **بيانات المعلن للطالب**: يفتح واتساب الطالب برسالة تحمل اسم المعلن وهاتفه
  وعنوانه ومنطقته، ويسجّل الربط من الجهة الأخرى.
- **ملاحظة متابعة**: تُضاف إلى `notes[]` وتظهر أسفل الطلب (آخر ٤ ملاحظات).

منع التكرار: نفس الرقم على نفس الإعلان خلال **٣٠ دقيقة** = طلب واحد
(`duplicate: true`)، فلا تتضاعف الإشعارات عند إعادة الإرسال.

## ٤) الخصوصية والقسم ١١

- الدالة العامة الوحيدة `create` تُعيد `{ ok: true }` فقط.
- كل قراءات `contactRequests` خلف `requireAdmin` — لا استعلام عام يقدر على
  قراءة طلب أو بيانات معلن أو رقمه.
- لا يُضاف أي حقل مصدر داخلي (`internalSourceRef` / `sourceUrl` / `sourceId`)
  إلى أي واجهة عامة؛ الطلب يستخدم بيانات الوكيل الظاهرة على الإعلان نفسه.

## ٥) التوافق الخلفي

`ingest.requestContact` (الذي يستدعيه التطبيق المثبّت على إصدارات ≤ 6.14.13)
أصبح يستدعي `registerContactRequest` نفسها، فيبقى العميل القديم يعمل ويظهر
طلبه في مركز الطلبات الجديد بلا أي تحديث إجباري.

## ٦) التحقق

```bash
CONVEX_IGNORE_SUSPICIOUS_ENV_VARS=1 npx convex codegen
bun tsc -b --noEmit
npm run guard:anonymity
npm run store:check
bun run build
```
