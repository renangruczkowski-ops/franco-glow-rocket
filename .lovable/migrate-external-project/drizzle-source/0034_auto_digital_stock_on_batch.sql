CREATE OR REPLACE FUNCTION public.ensure_product_digital_stock()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  -- Produto que recebe lote de unidades é sempre de entrega automática; evita pedidos pagos parados em "aguardando entrega".
  UPDATE public.products SET delivery_type='digital_stock' WHERE id=NEW.product_id AND delivery_type='manual';
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ensure_product_digital_stock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_batch_ensure_digital_stock ON public.inventory_batches;
CREATE TRIGGER trg_batch_ensure_digital_stock BEFORE INSERT ON public.inventory_batches FOR EACH ROW EXECUTE FUNCTION public.ensure_product_digital_stock();
DROP TRIGGER IF EXISTS trg_item_ensure_digital_stock ON public.inventory_items;
CREATE TRIGGER trg_item_ensure_digital_stock BEFORE INSERT ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.ensure_product_digital_stock();