# Store screenshots — v6.30.3

## user/

Real screenshots of the user app UI (1080×1920), captured before this release:

- `01-home.png`
- `02-jobs.png`
- `03-real-estate.png`
- `04-offers.png`

The fifth user screenshot (listing details or the submit form) is not in this folder. The workspace has no device and no Supabase session, so it could not be captured here.

## admin/

Empty. The admin app screens require a signed-in `role='admin'` Supabase session. The workspace has no credentials and no device, so no admin screenshot could be captured.

## How to finish the set

On a device or emulator with the signed APK from release v6.30.3:

1. Open the user app at 1080×1920 and capture: listing details, then the submit form.
2. Open the admin app, sign in with an admin account, and capture:
   - لوحة الكنترول (Control)
   - طلبات العملاء (Requests)
   - الإعلانات الترويجية (Ads)
   - النشر اليدوي في القنوات (Channel publish)
   - قسم المطور (Developer)
3. Save them as `user/05-details.png` and `admin/01-control.png` … `admin/05-developer.png`.

APKPure and Uptodown accept a minimum of 3 screenshots, so the four user screenshots can be uploaded now and the rest added later.
