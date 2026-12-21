-- Vitrine pública: somente colunas editoriais seguras (sem custo, fornecedor ou origem).
-- Rollback: DROP FUNCTION IF EXISTS public.storefront_catalog();
CREATE OR REPLACE FUNCTION public.storefront_catalog()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'description', c.description, 'icon_key', c.icon_key, 'sort_order', c.sort_order) ORDER BY c.sort_order, c.name)
      FROM public.product_categories c WHERE c.active = true
    ), '[]'::jsonb),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'category', coalesce(c.slug, p.category), 'platform', p.platform, 'name', p.name,
        'description', p.description, 'price_cents', p.price_cents, 'compare_at_cents', p.compare_at_cents,
        'stock', greatest(p.stock, 0), 'attributes', p.attributes, 'updated_at', p.updated_at
      ) ORDER BY p.id)
      FROM public.products p
      LEFT JOIN public.product_categories c ON c.id = p.category_id
      WHERE p.active = true AND p.archived_at IS NULL AND (c.id IS NULL OR c.active = true)
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.storefront_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.storefront_catalog() TO anon, authenticated, service_role;