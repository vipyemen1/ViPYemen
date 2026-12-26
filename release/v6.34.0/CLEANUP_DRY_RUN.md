# v6.34.0 — تقرير تنظيف تجريبي (dry-run، قراءة فقط)

- التاريخ: 2026-12-26T02:51:54.849Z
- الوضع: لا حذف ولا أرشفة. قراءة فقط.
- الحالات: {"active":61,"pending_review":20,"rejected":185,"archived":210,"blocked":6}
- مرشحات الأرشفة (منتهية/بلا تحديث 60 يوماً): 0 (لن تُؤرشف في الوضع التجريبي)
- ingest_logs أقدم من 90 يوماً: غير متاح — publishing_logs: 0
- app_config: [{"key":"automation_control","value":{"reason":"hrajye trial, quarantine on","paused_at":"2026-12-25T17:50:53.489806+00:00","paused_by":"v6315_hrajye_trial","paused_source_ids":["f053fa59-b3d3-4671-a140-c846565e2557","255a1459-2f93-40d3-a8f1-a129f8cbdbad","b6e63f3b-2ce0-4d59-891f-c8968a50e6fe","0ec5d21f-eaff-4c54-ae8c-284d71dbac8f","de349464-7e3e-43d9-bdd5-2d8734884e77","051c85f8-cbc1-407c-9b55-ec6104c609f0","b4f84132-4ad3-4e3f-b630-1b0f632a9876","481c979f-80bd-4ce4-b68e-503b4f3ae1f4"],"auto_publish_paused":false,"ingest_quarantine_mode":true}}]

| # | id | العنوان | سبب الأرشفة المقترح |
|---|---|---|---|

## غير مقيس في هذه النسخة
- حجم قاعدة البيانات (يحتاج SQL/RPC)
- حجم التخزين والصور اليتيمة (يحتاج Storage API وجرد الصور)

الخطوة التالية: اعتماد المالك للتشغيل الفعلي الأول، ثم التفعيل التلقائي.
