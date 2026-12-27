# تقرير تنظيف تجريبي كامل — v6.40.0 (قراءة فقط)

- التاريخ (UTC): 2026-12-27T19:14:38.127Z
- الوضع: DRY_RUN_READ_ONLY — لا أرشفة ولا حذف ولا جدولة ولا أي write. كل العمليات قراءة فقط.
- الحالات: {"active":94,"pending_review":21,"rejected":184,"archived":210,"blocked":6,"expired":0,"sold":0,"hired":0,"vacant":0,"ingest_sources":22,"ingest_logs":326,"publishing_logs":0,"notifications":251,"ads":0,"offers":0,"requests":0}
- حسب القسم: {"jobs":280,"real_estate":186,"e_marketing":49,"software":0,"offers":0}
- مرشحات الأرشفة (منتهية/منتهية الصلاحية/بلا تحديث 60 يوماً): 5 — لن تُؤرشف.
- pending_review أقدم من 30 يوماً: 0
- مرشحات الاحتفاظ (عدّ فقط، لا حذف): {"ingest_logs_older_30d":0,"ingest_logs_older_90d":0,"publishing_logs_older_90d":0,"archived_listings_older_7d":0,"event_warehouse_older_180d":0,"public_cache_expired":0}
- حجم قاعدة البيانات: 22 MB (23153811 بايت)
- التخزين: listing-images: 483 ملف / 80 MB (أقدم من 90 يوماً: 0)
- الصور اليتيمة في listing-images: 169 ملف / 31 MB
- أخطاء: لا شيء

## جدول المرشحين للأرشفة (اقتراح فقط — لم يُنفذ)

| # | id | العنوان | القسم | أسباب الاقتراح |
|---|---|---|---|---|
| 1 | 5fa63779-b4ca-434d-a18e-51af3dae2643 | وظيفة Field Protection Project Assistant لدى NAHR — Hajjah \| Posted: 22 Dec | jobs | انتهى آخر موعد 2026-12-26 |
| 2 | 539b1690-0495-46d3-b819-a188ee891fd8 | وظيفة Field FSL Project Assistant لدى NAHR — Hajjah \| Posted: 22 Dec | jobs | انتهى آخر موعد 2026-12-26 |
| 3 | 53bda0dd-0cc4-4106-b443-b9da7cf05c3a | وظيفة Field Protection Project Coordinator لدى NAHR — Hajjah \| Posted: 22 Dec | jobs | انتهى آخر موعد 2026-12-26 |
| 4 | b5601e64-20e5-4a5b-ac38-ca2d26a61ea5 | وظيفة Finance Officer – Budgeting and Reporting لدى Action for Humanity — Aden \| Posted: 21 Dec | jobs | انتهى آخر موعد 2026-12-26 |
| 5 | 6bb2bdd9-3803-4d57-aa9c-cd8cbfccad88 | مختص شؤون قانونية / محامي | jobs | انتهى آخر موعد 2026-12-26 |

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
| event_warehouse_older_180d | 0 |  |
| public_cache_expired | 0 |  |

## أكبر الجداول حجماً

| الجدول | الحجم | بايت |
|---|---|---|
| listings | 1888 kB | 1933312 |
| admin_audit_logs | 1808 kB | 1851392 |
| objects | 960 kB | 983040 |
| public_cache | 456 kB | 466944 |
| automation_runs | 280 kB | 286720 |
| event_warehouse | 272 kB | 278528 |
| users | 248 kB | 253952 |
| notifications | 216 kB | 221184 |
| ingest_logs | 168 kB | 172032 |
| refresh_tokens | 160 kB | 163840 |
| system_jobs | 152 kB | 155648 |
| sessions | 128 kB | 131072 |
| one_time_tokens | 120 kB | 122880 |
| app_config | 112 kB | 114688 |
| schema_migrations | 112 kB | 114688 |

## استخدام التخزين

| bucket | ملفات | بايت | الحجم | أقدم من 90 يوماً |
|---|---|---|---|---|
| listing-images | 483 | 84402115 | 80 MB | 0 |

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
- لا شيء.

- لم يُنفذ أي أرشفة أو حذف أو جدولة جديدة في هذه الدفعة.
