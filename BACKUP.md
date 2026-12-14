# BACKUP AND RECOVERY POLICY

## Database (Supabase PostgreSQL)

- Daily automatic backups are part of the Supabase project plan. Check the plan in
  Dashboard → Database → Backups and record the retention here.
- Point-in-time recovery (PITR) is an add-on on paid plans. Enable it before the listing
  volume grows past what a daily restore can lose. When enabled, the recovery window is
  7 days on the smallest PITR add-on.
- Before every migration that touches data, take a manual logical backup:

```bash
pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges -Fc -f "backup-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Never commit the dump or `SUPABASE_DB_URL`. Store dumps outside the repository.

## Storage

- Bucket `media` holds public listing images. Supabase Storage is replicated by the platform.
- Files are append-only by convention: a new upload gets a new path
  (`media/listings/<listing_id>/<uuid>.<ext>`). Replacements never overwrite a live file,
  so a CDN cache cannot serve mixed content.
- Monthly copy of the bucket index (paths and sizes) into `backups/` on a private drive.

## Restore drill

1. Create a scratch project.
2. Restore the newest dump: `pg_restore --no-owner -d "$SCRATCH_DB_URL" backup-*.dump`.
3. Apply any migration newer than the dump.
4. Run `scripts/verify-release.sh` checks and the 20-point list in `TEST-CHECKLIST.md`
   against the scratch project.
5. Delete the scratch project.

## Source and releases

- Every release ships `SHA256SUMS.txt`, so a downloaded APK can be verified offline.
- Release tags are immutable. A bad release gets a new patch version, never a replaced asset.

## Retention

| Item | Retention |
| --- | --- |
| Database daily backup | per Supabase plan (record the value) |
| PITR window | 7 days (when enabled) |
| Release assets | permanent |
| Audit logs (`admin_audit_logs`) | 12 months, then archive and prune |
| Login attempts (`admin_login_attempts`) | 90 days, then prune |
