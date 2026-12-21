CREATE OR REPLACE FUNCTION public.refresh_automatic_digital_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 UPDATE public.orders o SET status=o.status FROM public.order_items oi WHERE oi.id=NEW.order_item_id AND o.id=oi.order_id AND o.created_at >= '2026-10-09T18:20:17Z'::timestamptz AND o.payment_status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery') AND NOT EXISTS(SELECT 1 FROM public.payment_attempts a WHERE a.order_id=o.id AND a.external_reference LIKE 'asaas%');
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refresh_automatic_digital_completion() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_automatic_digital_completion() TO service_role;
CREATE TRIGGER deliveries_refresh_automatic_completion AFTER INSERT OR UPDATE OF status,secure_payload ON public.order_item_deliveries FOR EACH ROW EXECUTE FUNCTION public.refresh_automatic_digital_completion();