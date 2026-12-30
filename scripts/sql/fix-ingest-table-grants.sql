-- Immediate fix: remove anon/authenticated table-level grants on ingest tables.
-- Risk: anon had ALL (including TRUNCATE/REFERENCES/TRIGGER) on ingest_blocklist
-- and ingest_sources; authenticated had TRUNCATE. TRUNCATE bypasses RLS.
-- After this: anon has nothing. authenticated keeps only
-- SELECT/INSERT/UPDATE/DELETE, and the admin-only RLS policies still filter rows.
-- service_role keeps full access for Edge Functions and cron.

revoke all on table public.ingest_sources   from public, anon, authenticated;
revoke all on table public.ingest_blocklist from public, anon, authenticated;

grant select, insert, update, delete on table public.ingest_sources   to authenticated;
grant select, insert, update, delete on table public.ingest_blocklist to authenticated;

grant all on table public.ingest_sources   to service_role;
grant all on table public.ingest_blocklist to service_role;

notify pgrst, 'reload schema';
