GRANT EXECUTE ON FUNCTION public.reserve_inventory_items_service(integer, integer, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_inventory_reservations_service() TO service_role;
GRANT EXECUTE ON FUNCTION public.deliver_inventory_item_service(uuid, text) TO service_role;