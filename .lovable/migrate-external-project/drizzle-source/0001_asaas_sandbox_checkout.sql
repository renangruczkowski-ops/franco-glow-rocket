-- Sandbox orders may use hidden sandbox-only products (never visible in the store).
CREATE OR REPLACE FUNCTION public.guard_order_item_product()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.product_id IS NOT NULL AND NOT private.product_is_public(NEW.product_id, true) THEN
    IF EXISTS (SELECT 1 FROM public.orders o JOIN public.products p ON p.id = NEW.product_id
               WHERE o.id = NEW.order_id AND o.environment = 'sandbox' AND p.is_sandbox AND p.active AND p.archived_at IS NULL) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'PRODUCT_NOT_PURCHASABLE' USING HINT = 'Produto oculto, indisponível ou arquivado.';
  END IF;
  RETURN NEW;
END $function$;

-- One open Asaas sandbox charge per order; one attempt per Asaas payment id.
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_sbx_order_uq
  ON public.payment_attempts(order_id) WHERE method = 'pix' AND environment = 'sandbox' AND external_reference LIKE 'asaas-sbx%' AND status IN ('pending','confirmed');
CREATE UNIQUE INDEX IF NOT EXISTS payment_attempts_asaas_sbx_ref_uq
  ON public.payment_attempts(external_reference) WHERE external_reference LIKE 'asaas-sbx%';