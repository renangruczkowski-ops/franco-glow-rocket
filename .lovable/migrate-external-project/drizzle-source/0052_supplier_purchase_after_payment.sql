ALTER TABLE public.clonezin_purchases ADD COLUMN IF NOT EXISTS order_id uuid;
ALTER TABLE public.clonezin_purchases ALTER COLUMN units DROP NOT NULL;
ALTER TABLE public.clonezin_purchases DROP CONSTRAINT clonezin_purchases_status_check;
ALTER TABLE public.clonezin_purchases ADD CONSTRAINT clonezin_purchases_status_check CHECK (status = ANY (ARRAY['claimed','bought','imported','review']));
CREATE UNIQUE INDEX IF NOT EXISTS clonezin_purchases_order_product_key ON public.clonezin_purchases (order_id, product_id) WHERE order_id IS NOT NULL;