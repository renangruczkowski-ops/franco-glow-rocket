CREATE OR REPLACE FUNCTION private.product_is_public(_id bigint, _require_available boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products p LEFT JOIN public.product_categories c ON c.id = p.category_id
    WHERE p.id = _id AND p.visible AND p.archived_at IS NULL AND (NOT _require_available OR p.active)
      AND (c.id IS NULL OR (c.active AND c.visible))
  )
$$;
REVOKE ALL ON FUNCTION private.product_is_public(bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.product_is_public(bigint, boolean) TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA private TO anon;

DROP POLICY IF EXISTS "Public can view visible products" ON public.products;
CREATE POLICY "Public can view visible products" ON public.products FOR SELECT TO anon, authenticated USING (private.product_is_public(id, false));
DROP POLICY IF EXISTS "Public product images" ON public.product_images;
CREATE POLICY "Public product images" ON public.product_images FOR SELECT TO anon, authenticated USING (private.product_is_public(product_id, false));

CREATE OR REPLACE FUNCTION public.guard_order_item_product() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND NOT private.product_is_public(NEW.product_id, true) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_PURCHASABLE' USING HINT = 'Produto oculto, indisponível ou arquivado.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_order_item_product() FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.product_is_public(bigint, boolean);