DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sandbox_exec') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.reserve_inventory_items_service(integer, integer, uuid, integer) TO sandbox_exec';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.expire_inventory_reservations_service() TO sandbox_exec';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.deliver_inventory_item_service(uuid, text) TO sandbox_exec';
  END IF;
END $$;