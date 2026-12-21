-- P2.1 Categorias canônicas derivadas dos próprios produtos (idempotente)
INSERT INTO public.product_categories (slug, name, description, active, sort_order)
SELECT p.category AS slug,
       initcap(replace(p.category, '-', ' ')) AS name,
       'Categoria gerada a partir do catálogo atual.' AS description,
       true,
       row_number() OVER (ORDER BY p.category) * 10
FROM (SELECT DISTINCT category FROM public.products WHERE category IS NOT NULL AND btrim(category) <> '') p
ON CONFLICT (slug) DO NOTHING;

UPDATE public.products pr
SET category_id = pc.id
FROM public.product_categories pc
WHERE pc.slug = pr.category
  AND (pr.category_id IS NULL OR pr.category_id <> pc.id);

-- ROLLBACK (manual):
-- UPDATE public.products SET category_id = NULL;
-- DELETE FROM public.product_categories WHERE description = 'Categoria gerada a partir do catálogo atual.';
