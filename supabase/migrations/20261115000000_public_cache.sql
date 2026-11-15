-- ViP Yemen — public read cache (Supabase read-primary layer)
--
-- Convex remains the transactional write system, but public listing reads can
-- be served from Supabase first. This table contains ONLY payloads produced by
-- the public Convex queries (no admin notes, originals, source URLs, or private
-- contact details for jobs), so it is safe to expose through anon SELECT and a
-- thin server-side proxy.
--
-- Populated by convex/supabasePrimary.ts. A generation number makes each sync
-- atomic from the reader's point of view: new rows are upserted first, then old
-- generations are deleted.

CREATE TABLE IF NOT EXISTS public.public_cache (
  cache_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('submission', 'offer', 'ad', 'release')),
  category TEXT,
  payload JSONB NOT NULL,
  generation BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_cache_kind_category
  ON public.public_cache(kind, category);
CREATE INDEX IF NOT EXISTS idx_public_cache_generation
  ON public.public_cache(generation);

ALTER TABLE public.public_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read public cache" ON public.public_cache;
CREATE POLICY "Public can read public cache" ON public.public_cache
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Service role full access public cache" ON public.public_cache;
CREATE POLICY "Service role full access public cache" ON public.public_cache
  FOR ALL USING (auth.role() = 'service_role');

GRANT SELECT ON public.public_cache TO anon, authenticated;

COMMENT ON TABLE public.public_cache IS
  'ViP Yemen public read cache — public-safe Convex payloads for Supabase-first reads';
