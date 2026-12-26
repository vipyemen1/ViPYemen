# تقرير تنظيف تجريبي كامل — v6.40.0 (قراءة فقط)

- التاريخ (UTC): 2026-12-26T01:58:07.950Z
- الوضع: DRY_RUN_READ_ONLY — لا أرشفة ولا حذف ولا جدولة ولا أي write. كل العمليات قراءة فقط.
- الحالات: {"active":59,"pending_review":12,"rejected":185,"archived":210,"blocked":6,"expired":0,"sold":0,"hired":0,"vacant":0,"ingest_sources":22,"ingest_logs":168,"publishing_logs":0,"notifications":236,"ads":0,"offers":0,"requests":0}
- حسب القسم: {"jobs":248,"real_estate":176,"e_marketing":48,"software":0,"offers":0}
- مرشحات الأرشفة (منتهية/منتهية الصلاحية/بلا تحديث 60 يوماً): 0 — لن تُؤرشف.
- pending_review أقدم من 30 يوماً: 0
- مرشحات الاحتفاظ (عدّ فقط، لا حذف): {"ingest_logs_older_30d":0,"ingest_logs_older_90d":0,"publishing_logs_older_90d":0,"archived_listings_older_7d":0,"event_warehouse_older_180d":null,"public_cache_expired":null}
- حجم قاعدة البيانات: 20 MB (21392531 بايت)
- التخزين: listing-images: 421 ملف / 72 MB (أقدم من 90 يوماً: 0)
- الصور اليتيمة في listing-images: 163 ملف / 30 MB
- أخطاء: retention event_warehouse_older_180d: 400: {"code":"22P02","details":null,"hint":null,"message":"invalid input syntax for type double precision: \"2026-06-29T01:58:25.850Z\""} | retention public_cache_expired: 400: {"code":"42703","details":null,"hint":null,"message":"column public_cache.id does not exist"}

## جدول المرشحين للأرشفة (اقتراح فقط — لم يُنفذ)

| # | id | العنوان | القسم | أسباب الاقتراح |
|---|---|---|---|---|
| — | لا مرشحين حالياً | — | — | — |

## pending_review أقدم من 30 يوماً (اقتراح مراجعة)

| # | id | العنوان | المصدر | أُنشئ | ملاحظة |
|---|---|---|---|---|---|
| — | لا صفوف | — | — | — | — |

## عدّادات الاحتفاظ (سياسة التنظيف الحالية)

| العنصر | العدد | خطأ |
|---|---|---|
| ingest_logs_older_30d | 0 |  |
| ingest_logs_older_90d | 0 |  |
| publishing_logs_older_90d | 0 |  |
| archived_listings_older_7d | 0 |  |
| event_warehouse_older_180d | — | 400: {"code":"22P02","details":null,"hint":null,"message":"invalid input syntax for type double precision: \"2026-06-29T01:58:25.850Z\""} |
| public_cache_expired | — | 400: {"code":"42703","details":null,"hint":null,"message":"column public_cache.id does not exist"} |

## أكبر الجداول حجماً

| الجدول | الحجم | بايت |
|---|---|---|
| listings | 1520 kB | 1556480 |
| objects | 896 kB | 917504 |
| admin_audit_logs | 816 kB | 835584 |
| public_cache | 456 kB | 466944 |
| event_warehouse | 272 kB | 278528 |
| users | 248 kB | 253952 |
| notifications | 216 kB | 221184 |
| refresh_tokens | 160 kB | 163840 |
| automation_runs | 160 kB | 163840 |
| system_jobs | 136 kB | 139264 |
| subscription | 128 kB | 131072 |
| sessions | 128 kB | 131072 |
| one_time_tokens | 120 kB | 122880 |
| schema_migrations | 112 kB | 114688 |
| ingest_logs | 104 kB | 106496 |

## استخدام التخزين

| bucket | ملفات | بايت | الحجم | أقدم من 90 يوماً |
|---|---|---|---|---|
| listing-images | 421 | 76017720 | 72 MB | 0 |

## الإعدادات المقروءة

```json
[
  {
    "key": "automation_control",
    "value": {
      "reason": "hrajye trial, quarantine on",
      "paused_at": "2026-12-25T17:50:53.489806+00:00",
      "paused_by": "v6315_hrajye_trial",
      "paused_source_ids": [
        "f053fa59-b3d3-4671-a140-c846565e2557",
        "255a1459-2f93-40d3-a8f1-a129f8cbdbad",
        "b6e63f3b-2ce0-4d59-891f-c8968a50e6fe",
        "0ec5d21f-eaff-4c54-ae8c-284d71dbac8f",
        "de349464-7e3e-43d9-bdd5-2d8734884e77",
        "051c85f8-cbc1-407c-9b55-ec6104c609f0",
        "b4f84132-4ad3-4e3f-b630-1b0f632a9876",
        "481c979f-80bd-4ce4-b68e-503b4f3ae1f4"
      ],
      "auto_publish_paused": false,
      "ingest_quarantine_mode": true
    }
  }
]
```

## غير مقيس / أخطاء
- retention event_warehouse_older_180d: 400: {"code":"22P02","details":null,"hint":null,"message":"invalid input syntax for type double precision: \"2026-06-29T01:58:25.850Z\""}
- retention public_cache_expired: 400: {"code":"42703","details":null,"hint":null,"message":"column public_cache.id does not exist"}

- لم يُنفذ أي أرشفة أو حذف أو جدولة جديدة في هذه الدفعة.
