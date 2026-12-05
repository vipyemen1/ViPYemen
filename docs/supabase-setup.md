# Supabase Setup (ViP Yemen V6.28.0)

## Secrets / Env (no keys in repo)
Set these in GitHub Secrets / Vercel / Expo build env:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server/Edge Functions only, NEVER in mobile/web client)

## Database
1. Open Supabase SQL Editor.
2. Apply migration: `supabase/migrations/20261205000000_v6280_init.sql`
3. Confirm tables exist: `profiles, ads, offers, notifications, orders, app_config, publishing_logs`.
4. Confirm RLS is enabled on all tables.

## Auth
- Enable Email/Password provider.
- Create admin user in Supabase Auth.
- Set admin role in `profiles`:
```sql
update public.profiles set role='admin', status='active' where email='ADMIN_EMAIL_HERE';
```

## Realtime
Migration adds `ads, offers, notifications, app_config` to `supabase_realtime` publication.
In Supabase Dashboard also ensure Realtime is enabled for those tables.

## Storage
Migration creates public bucket `media`.
Use it for ad/offer images (admin upload flow / dashboard).

## Admin App (Expo / APK)
- Package: `com.vipyemen.admin` (separate from user app).
- Uses `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY` only.
- Build via workflow dispatch (`Build Admin APK (internal)`) with secrets configured.

## User App
- Package remains `com.vip.yemen` (golden rule).
- Reads published ads/offers/config from Supabase.
- No `SUPABASE_SERVICE_ROLE_KEY`, no admin controls.
