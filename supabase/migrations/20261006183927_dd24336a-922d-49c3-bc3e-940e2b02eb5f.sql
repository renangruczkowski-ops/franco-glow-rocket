REVOKE EXECUTE ON FUNCTION public.guard_product_sandbox_flag() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_inventory_environment() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_sandbox_order_service(uuid,uuid,bigint,integer,text) FROM PUBLIC, anon, authenticated;