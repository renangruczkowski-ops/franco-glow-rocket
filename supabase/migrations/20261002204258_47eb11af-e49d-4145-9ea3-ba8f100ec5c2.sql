DO $$ BEGIN CREATE TYPE public.bm_sale_mode AS ENUM ('ready_delivery','whatsapp_only'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.bm_stock ADD COLUMN IF NOT EXISTS sale_mode public.bm_sale_mode;
UPDATE public.bm_stock SET sale_mode = 'whatsapp_only' WHERE sale_mode IS NULL;
ALTER TABLE public.bm_stock ALTER COLUMN sale_mode SET NOT NULL;