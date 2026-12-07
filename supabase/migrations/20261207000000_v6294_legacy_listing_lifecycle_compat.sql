-- Repair legacy ads/offers tables before the lifecycle cleanup RPC runs.
-- Earlier installations may have created these tables from the original schema;
-- CREATE TABLE IF NOT EXISTS does not add columns or update their status checks.

ALTER TABLE public.ads
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Replace legacy status checks with the values used by the current application
-- and lifecycle cleanup. Preserve legacy ads marked inactive.
DO $$
DECLARE
  target_table regclass;
  status_attnum smallint;
  check_name text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY['public.ads'::regclass, 'public.offers'::regclass]
  LOOP
    SELECT attnum INTO status_attnum
    FROM pg_attribute
    WHERE attrelid = target_table AND attname = 'status' AND NOT attisdropped;

    IF status_attnum IS NOT NULL THEN
      FOR check_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = target_table
          AND contype = 'c'
          AND conkey @> ARRAY[status_attnum]
      LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', target_table, check_name);
      END LOOP;
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.ads
  ADD CONSTRAINT ads_status_lifecycle_check
  CHECK (status IN ('draft', 'active', 'scheduled', 'paused', 'archived', 'expired', 'inactive'));
ALTER TABLE public.offers
  ADD CONSTRAINT offers_status_lifecycle_check
  CHECK (status IN ('draft', 'published', 'scheduled', 'expired', 'archived'));

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ads_updated_at ON public.ads;
CREATE TRIGGER trg_ads_updated_at
  BEFORE UPDATE ON public.ads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_offers_updated_at ON public.offers;
CREATE TRIGGER trg_offers_updated_at
  BEFORE UPDATE ON public.offers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

NOTIFY pgrst, 'reload schema';
