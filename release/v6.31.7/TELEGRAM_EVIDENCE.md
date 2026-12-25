# ViP Yemen v6.31.7 — أدلة تيليجرام وبيانات pending_review

- وقت الفحص: 2026-12-25T17:16:19.343Z
- لا توكن مكتوب في هذا التقرير.

## 1) المصدر وقت التشغيل

- كود الدوال يقرأ `Deno.env.get("TELEGRAM_CHANNEL_ID")` (Supabase Edge Functions). لا يقرأ Vercel ولا GitHub.
- Supabase Secrets (Management API): متاحة.
- أسماء الأسرار الموجودة: ADMIN_CHAT_ID, ADMIN_IDS, APPROVED_BOT_DESCRIPTION, Cloud URL, EMAIL_FROM, FACEBOOK_ACCESS_TOKEN, FACEBOOK_APP_SECRET, FACEBOOK_PAGE_ACCESS_TOKEN, FACEBOOK_PAGE_ID, FACEBOOK_PAGE_NAME, GEMINI_API_KEY, HTTP Actions URL, SUPABASE_ANON_KEY, SUPABASE_DB_URL, SUPABASE_JWKS, SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, TELEGRAM_CHAT_ID, UPSTASH_REDIS_REST_TOKEN, UPSTASH_REDIS_REST_URL, WELCOME_WEBHOOK_SECRET
- TELEGRAM_BOT_TOKEN في Supabase Secrets: نعم · في GitHub Secrets: نعم · التوكن المستعمل في الفحص: Supabase Secrets:TELEGRAM_BOT_TOKEN
- TELEGRAM_CHANNEL_ID في Supabase Secrets: `705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848` (المطبّع: `705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848`)
- TELEGRAM_CHAT_ID القديم في Supabase Secrets: `705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848`
- GitHub Secrets TELEGRAM_CHANNEL_ID: `-1004412018825` · TELEGRAM_CHAT_ID: `-1004412018825`

## 2) getMe و getChat (نص النتيجة كما أعادها تيليجرام)

- اسم البوت: Not Found
- getMe الخام: `{"ok":false,"error_code":404,"description":"Not Found"}`

| المصدر | المعرّف المستعمل | getChat | العنوان | getChatMember | مشرف؟ |
|---|---|---|---|---|---|
| Supabase Secrets TELEGRAM_CHANNEL_ID | `705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848` | {"ok":false,"error_code":404,"description":"Not Found"} | — | — | لا |
| GitHub secret TELEGRAM_CHANNEL_ID | `-1004412018825` | {"ok":false,"error_code":404,"description":"Not Found"} | — | — | لا |
| Hardcoded legacy test value | `-100441201882` | {"ok":false,"error_code":404,"description":"Not Found"} | — | — | لا |

- نتيجة getChat للمعرّف المخزن في Supabase Secrets (`705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848`): `{"ok":false,"error_code":404,"description":"Not Found"}`
- نتيجة getChat للمعرّف الصحيح `-1004412018825`: `{"ok":false,"error_code":404,"description":"Not Found"}`
- getChatMember للبوت في القناة الصحيحة: `null` · مشرف؟ لا

## 3) telegram_health قبل/بعد

قبل:
```json
{
  "last_error": {
    "at": "2026-12-23T22:49:32.134Z",
    "text": "تعذّر التحقق من القناة (chat not found). تأكد من معرف القناة: يجب أن يبدأ بـ -100 وأن البوت مضاف كمشرف في القناة.",
    "listing_id": null
  },
  "updated_at": "2026-12-23T22:49:32.420Z"
}
```

بعد:
```json
{
  "last_error": {
    "at": "2026-12-25T17:16:19.343Z",
    "text": "Not Found (code 404)",
    "listing_id": null,
    "channel_id": "705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848",
    "channel_ids": [
      "705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848"
    ],
    "channel_source": "env:TELEGRAM_CHANNEL_ID",
    "env_var": "TELEGRAM_CHANNEL_ID"
  },
  "updated_at": "2026-12-25T17:16:19.343Z",
  "channel_id": "705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848",
  "channel_ids": [
    "705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848"
  ],
  "channel_source": "env:TELEGRAM_CHANNEL_ID",
  "channel_env_var": "TELEGRAM_CHANNEL_ID",
  "checked_at": "2026-12-25T17:16:19.343Z",
  "last_check": {
    "at": "2026-12-25T17:16:19.343Z",
    "channel_id": "705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848",
    "channel_ids": [
      "705355b4e2c72dc6ac54a1ed30b3321346531d5c98934434f5215e453b739848"
    ],
    "channel_source": "env:TELEGRAM_CHANNEL_ID",
    "storage": "Supabase Secrets",
    "env_var": "TELEGRAM_CHANNEL_ID",
    "bot_username": null,
    "get_chat_ok": false,
    "chat_title": null,
    "is_admin": false,
    "bot_status": "unknown",
    "error": "Not Found (code 404)"
  },
  "verified_channel": {
    "channel_id": "-1004412018825",
    "get_chat_ok": false,
    "chat_title": null,
    "is_admin": false,
    "bot_status": "unknown",
    "error": "Not Found (code 404)"
  }
}
```

## 4) حالة قاعدة البيانات

- حسب الحالة: {"blocked":5,"rejected":198,"archived":210,"pending_review":25}
- pending_review حسب المصدر: {"sanaaonline.net":21,"sakank.com":4}
- pending_review حسب العملة: {"USD":21,"YER":4}
- pending_review حسب المدينة: {"صنعاء":23,"ذمار":2}
- بلا هاتف: بيت للبيع ذمار - بيت للبيع في ذمار 48 مليون؛ شقة للإيجار صنعاء (الأمانة) - شقة عائلية للإيجار غرفتان وصالة شارع هايل؛ أرض للبيع ذمار - ارض للبيع من المالك مباشره في ذمار قريب خط الحسينيه؛ شقة للإيجار صنعاء (الأمانة) - شقة عائلية للإيجار في شارع هايل الرئيسي
- وصف أقل من 40 حرفاً: 0
- مرفوض في دفعة v6.31.6: 18

## 5) جدول pending_review (25)

| # | العنوان | السعر | العملة | مصدر العملة | الهاتف | المدينة | الحي | طول الوصف | صورة |
|---|---|---|---|---|---|---|---|---|---|
| 1 | عمارة خيالية للبيع في حدة المدينة رقم 685 هاتف طارق الفقية | 400,000 | USD | بيانات المصدر المنظمة (JSON-LD) | +967772855446 | صنعاء | حدة المدينة | 574 | نعم |
| 2 | 2 فلل قصور مع مسابح للبيع في الاصبحي | 1,000,000 | USD | قاعدة موثقة: أسعار sanaaonline.net بالدولار الأمريكي | +967772855446 | صنعاء | الاصبحي | 399 | نعم |
| 3 | 2 فلل مع مسابح للبيع في حدة | 1,000,000 | USD | قاعدة موثقة: أسعار sanaaonline.net بالدولار الأمريكي | +967772855446 | صنعاء | حدة | 401 | نعم |
| 4 | قصر ملكي للبيع في الاصبحي رقم 680 | 900,000 | USD | نص الإعلان | +967772855446 | صنعاء | الاصبحي | 974 | نعم |
| 5 | 2 فلل قصور مع مسابح للبيع في بيت بوس المثلث الذهبي رقم 690 | 400,000 | USD | بيانات المصدر المنظمة (JSON-LD) | +967772855446 | صنعاء | بيت بوس | 329 | نعم |
| 6 | فله للبيع في حدة 7 لبن ونص رقم 683 | 320,000 | USD | نص الإعلان | +967772855446 | صنعاء | حدة | 451 | نعم |
| 7 | عمارة عملاقة حي المهندسين بيت بوس طارق الفقية رقم 684 | 900,000 | USD | نص الإعلان | +967772855446 | صنعاء | حي المهندسين | 503 | نعم |
| 8 | فله 5 ادوار مع مسبح وطيرمانه ب 400 الف دولار رقم 695 | 400,000 | USD | نص الإعلان | +967772855446 | صنعاء | حي   نوفمبر | 284 | نعم |
| 9 | عمارة للبيع في حدة المدينة | 580,000 | USD | نص الإعلان | +967772855446 | صنعاء | حدة المدينة | 901 | نعم |
| 10 | قصر ملكي بالقرب من جولة بيت بوس | 400,000 | USD | بيانات المصدر المنظمة (JSON-LD) | +967772855446 | صنعاء | بيت بوس | 1187 | نعم |
| 11 | قصر ملكي ركني على شارعين للبيع في الاصبحي | 400,000 | USD | بيانات المصدر المنظمة (JSON-LD) | +967772855446 | صنعاء | الاصبحي | 1131 | نعم |
| 12 | قصر مع مسبح للبيع في حدة المدينة | 700,000 | USD | نص الإعلان | +967772855446 | صنعاء | حدة المدينة | 237 | نعم |
| 13 | فله 9 لبن ونص للبيع بيت بوس شوارع سفلت طارق الفقية | 520,000 | USD | نص الإعلان | +967772855446 | صنعاء | بيت بوس | 926 | نعم |
| 14 | عمارة 5 طوابق للبيع في حي المهندسين بيت بوس | 450,000 | USD | نص الإعلان | +967772855446 | صنعاء | حي المهندسين | 809 | نعم |
| 15 | عمارة للبيع في الخمسين بيت بوس رقم 680 | 650,000 | USD | نص الإعلان | +967772855446 | صنعاء | الخمسين | 657 | نعم |
| 16 | فله قصر ملكي للبيع في حدة | 600,000 | USD | نص الإعلان | +967772855446 | صنعاء | حدة | 267 | نعم |
| 17 | بيت للبيع ذمار - بيت للبيع في ذمار 48 مليون | 48,000,000 | YER | قاعدة موثقة: أسعار sakank.com بالريال اليمني | — | ذمار | شارع بعرض | 478 | نعم |
| 18 | شقة للإيجار صنعاء (الأمانة) - شقة عائلية للإيجار غرفتان وصالة شارع هايل | 80,000 | YER | نص الإعلان | — | صنعاء | هايل | 296 | نعم |
| 19 | أرض للبيع ذمار - ارض للبيع من المالك مباشره في ذمار قريب خط الحسينيه | 14,000,000 | YER | بيانات المصدر المنظمة (JSON-LD) | — | ذمار | ذمار | 491 | نعم |
| 20 | شقة للإيجار صنعاء (الأمانة) - شقة عائلية للإيجار في شارع هايل الرئيسي | 120,000 | YER | بيانات المصدر المنظمة (JSON-LD) | — | صنعاء | هايل | 287 | نعم |
| 21 | عمارة للبيع في حدة ب450 الف دولار وقابل للتخفيض | 450,000 | USD | نص الإعلان | +967772855446 | صنعاء | حدة | 431 | نعم |
| 22 | فله للبيع في حدة ب 400 الف دولار رقم 696 | 400,000 | USD | نص الإعلان | +967772855446 | صنعاء | حدة | 296 | نعم |
| 23 | قصر ملكي للبيع في حدة المدينة رقم 673 | 400,000 | USD | بيانات المصدر المنظمة (JSON-LD) | +967772855446 | صنعاء | حدة المدينة | 1004 | نعم |
| 24 | فله 26 لبنه للبيع خلف الجامعة اللبنانية | 1,000,000 | USD | قاعدة موثقة: أسعار sanaaonline.net بالدولار الأمريكي | +967772855446 | صنعاء | الجامعة اللبنانية | 897 | نعم |
| 25 | فلة 11 لبنه للبيع في حي الوزير خلف الجامعة اللبنانية رقم 674 للطلب هاتف طارق الفقية | 670,000 | USD | قاعدة موثقة: أسعار sanaaonline.net بالدولار الأمريكي | +967772855446 | صنعاء | حي الوزير | 711 | نعم |
