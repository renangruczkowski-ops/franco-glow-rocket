REVOKE EXECUTE ON FUNCTION public.storefront_catalog() FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.storefront_catalog() TO service_role;