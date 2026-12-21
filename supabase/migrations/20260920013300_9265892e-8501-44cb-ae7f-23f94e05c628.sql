CREATE SEQUENCE IF NOT EXISTS public.products_id_seq OWNED BY public.products.id;
SELECT setval('public.products_id_seq', GREATEST((SELECT COALESCE(MAX(id),0) FROM public.products), 1));
ALTER TABLE public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq');
GRANT USAGE, SELECT ON SEQUENCE public.products_id_seq TO service_role;