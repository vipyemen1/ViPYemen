# v6.32.0 — أحدث صف في ingest_logs بعد إصلاح revive_error وتقدّم sitemap

- وقت التشغيل (UTC): 2026-12-25T19:55:30.225Z
- HTTP لدالة auto-ingest: 200
- ok: true

| الحقل | القيمة |
|---|---|
| id | "b6e4ec2d-cc6a-43b5-b23f-6656688f0805" |
| run_at | "2026-12-25T19:53:51.483+00:00" |
| source_id | "b6e63f3b-2ce0-4d59-891f-c8968a50e6fe" |
| run_id | "3b4309dd-eb30-404c-a95d-8d1fca638c53" |
| fetched | 41 |
| inserted | 7 |
| pending | 6 |
| rejected | 0 |
| published | 0 |
| blocked | 1 |
| skipped_duplicate | 15 |
| skipped_non_listing | 0 |
| skip_reasons | {"محظور سابقاً بلا تغيير":4,"مرفوض سابقاً بلا تغيير":9} |
| reject_reasons | {"لا توجد صورة صالحة":1,"الوصف أقصر من 40 حرفاً":2,"لا يوجد سعر ولا وصف حقيقي":6,"العنوان ليس عربياً وصفياً":1} |
| error | null |

## الصف الكامل (JSON)

```json
{
  "id": "b6e4ec2d-cc6a-43b5-b23f-6656688f0805",
  "source_id": "b6e63f3b-2ce0-4d59-891f-c8968a50e6fe",
  "run_at": "2026-12-25T19:53:51.483+00:00",
  "fetched": 41,
  "inserted": 7,
  "skipped_duplicate": 15,
  "blocked": 1,
  "error": null,
  "run_id": "3b4309dd-eb30-404c-a95d-8d1fca638c53",
  "telegram_posted": 0,
  "telegram_errors": 0,
  "pending": 6,
  "rejected": 0,
  "published": 0,
  "skipped_non_listing": 0,
  "skip_reasons": {
    "محظور سابقاً بلا تغيير": 4,
    "مرفوض سابقاً بلا تغيير": 9
  },
  "reject_reasons": {
    "لا توجد صورة صالحة": 1,
    "الوصف أقصر من 40 حرفاً": 2,
    "لا يوجد سعر ولا وصف حقيقي": 6,
    "العنوان ليس عربياً وصفياً": 1
  }
}
```
