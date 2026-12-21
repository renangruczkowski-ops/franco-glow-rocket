ALTER TABLE public.bm_stock
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS asset_type text NOT NULL DEFAULT 'meta_ads',
  ADD COLUMN IF NOT EXISTS year integer,
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tier smallint,
  ADD COLUMN IF NOT EXISTS promo_price_cents bigint,
  ADD COLUMN IF NOT EXISTS promo_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS offer_of_day boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_asset_type_chk CHECK (asset_type IN ('meta_ads','google_ads','bm_disparo','perfis','paginas','proxys','tiktok_ads','shopify_payments'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_status_chk CHECK (status IN ('draft','published','sold'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_tier_chk CHECK (tier IS NULL OR tier BETWEEN 1 AND 5);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.bm_stock ADD CONSTRAINT bm_stock_promo_chk CHECK (promo_price_cents IS NULL OR promo_price_cents >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

UPDATE public.bm_stock SET
  asset_type = CASE WHEN category = 'GOOGLE ADS' THEN 'google_ads' WHEN category = 'BM API DO WHATSAPP' THEN 'bm_disparo' ELSE 'meta_ads' END,
  status = CASE WHEN category = 'VENDIDOS' THEN 'sold' ELSE 'published' END
WHERE slug IS NULL;

UPDATE public.bm_stock SET slug =
  trim(both '-' from left(regexp_replace(lower(translate(title,'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),'[^a-z0-9]+','-','g'),60))
  || '-' || left(replace(id::text,'-',''),6)
WHERE slug IS NULL;

ALTER TABLE public.bm_stock ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bm_stock_slug_key ON public.bm_stock(slug);

DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='bm_stock' AND cmd='SELECT' LOOP
    EXECUTE format('DROP POLICY %I ON public.bm_stock', p.policyname);
  END LOOP;
END $$;
CREATE POLICY "Public reads visible non-draft BMs" ON public.bm_stock FOR SELECT TO anon, authenticated
  USING (visible AND status <> 'draft');

/* rollback:
ALTER TABLE public.bm_stock DROP COLUMN slug, DROP COLUMN asset_type, DROP COLUMN year, DROP COLUMN verified, DROP COLUMN tier,
  DROP COLUMN promo_price_cents, DROP COLUMN promo_ends_at, DROP COLUMN offer_of_day, DROP COLUMN status, DROP COLUMN details;
*/