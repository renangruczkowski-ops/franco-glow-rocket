ALTER TABLE public.products ADD COLUMN IF NOT EXISTS visible boolean NOT NULL DEFAULT true;
ALTER TABLE public.product_categories ADD COLUMN IF NOT EXISTS visible boolean NOT NULL DEFAULT true;
ALTER TABLE public.product_categories ADD COLUMN IF NOT EXISTS previous_slugs text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.track_category_slug() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.slug IS DISTINCT FROM OLD.slug AND OLD.slug IS NOT NULL THEN
    NEW.previous_slugs := array_remove(array(SELECT DISTINCT unnest(coalesce(OLD.previous_slugs,'{}') || OLD.slug)), NEW.slug);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS track_category_slug ON public.product_categories;
CREATE TRIGGER track_category_slug BEFORE UPDATE OF slug ON public.product_categories FOR EACH ROW EXECUTE FUNCTION public.track_category_slug();

CREATE OR REPLACE FUNCTION public.storefront_catalog() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object(
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon_key', c.icon_key, 'sort_order', c.sort_order, 'aliases', to_jsonb(c.previous_slugs)) ORDER BY c.sort_order, c.name)
      FROM public.product_categories c WHERE c.active = true AND c.visible = true
    ), '[]'::jsonb),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'category', coalesce(c.slug, p.category), 'platform', p.platform, 'name', p.name,
        'description', p.description, 'price_cents', p.price_cents, 'compare_at_cents', p.compare_at_cents,
        'stock', greatest(p.stock, 0), 'attributes', p.attributes, 'updated_at', p.updated_at, 'available', p.active
      ) ORDER BY p.id)
      FROM public.products p
      LEFT JOIN public.product_categories c ON c.id = p.category_id
      WHERE p.visible = true AND p.archived_at IS NULL AND (c.id IS NULL OR (c.active = true AND c.visible = true))
    ), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.product_is_public(_id bigint, _require_available boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.products p LEFT JOIN public.product_categories c ON c.id = p.category_id
    WHERE p.id = _id AND p.visible AND p.archived_at IS NULL AND (NOT _require_available OR p.active)
      AND (c.id IS NULL OR (c.active AND c.visible))
  )
$$;
REVOKE ALL ON FUNCTION public.product_is_public(bigint, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.product_is_public(bigint, boolean) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Public can view active products" ON public.products;
CREATE POLICY "Public can view visible products" ON public.products FOR SELECT TO anon, authenticated
  USING (public.product_is_public(id, false));
DROP POLICY IF EXISTS "Active categories public" ON public.product_categories;
CREATE POLICY "Visible categories public" ON public.product_categories FOR SELECT TO anon, authenticated
  USING (active = true AND visible = true);
DROP POLICY IF EXISTS "Public product images" ON public.product_images;
CREATE POLICY "Public product images" ON public.product_images FOR SELECT TO anon, authenticated
  USING (public.product_is_public(product_id, false));

CREATE OR REPLACE FUNCTION public.guard_order_item_product() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND NOT public.product_is_public(NEW.product_id, true) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_PURCHASABLE' USING HINT = 'Produto oculto, indisponível ou arquivado.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_order_item_product ON public.order_items;
CREATE TRIGGER guard_order_item_product BEFORE INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.guard_order_item_product();