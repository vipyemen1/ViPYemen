## ViP Yemen v6.30.3

### Admin app — full web dashboard clone (20/20 tabs)

- Added the 7 missing tabs: لوحة الكنترول، طلبات التوظيف (applications)، العمليات، طلبات العملاء، إدارة الإعلانات والعروض، الحملات البريدية، التوثيق الإلكتروني والعقود.
- Completed the 7 partial tabs: نظرة عامة، الإعلانات، العروض، الإشعارات، النشر اليدوي في القنوات، المصادر وإخفاء الهوية، قسم المطور.
- Every tab has list, search, filters, details, status change and delete where the web has it.
- Telegram publish and channel health are real, through the `telegram-admin` edge function. The bot token never reaches the app.
- External services without a server secret (email, WhatsApp, OpenWA, Facebook, YouTube, service-role editor actions) return an explicit `NOT_CONFIGURED` error. No fake success.

### Release

- One release `v6.30.3` with both signed APKs.
- User `com.vip.yemen`, admin `com.vipyemen.admin`.
- versionName `6.30.3`, versionCode `6301000`.
- `v6.30.2` is untouched.

### Store package

- `store-apkpure-uptodown/` for APKPure and Uptodown only. No Google Play and no iOS files.
- Privacy policy: https://vipyemen1.github.io/ViPYemen/privacy-policy.html
