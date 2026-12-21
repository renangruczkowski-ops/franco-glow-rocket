CREATE OR REPLACE FUNCTION public.asaas_prd_recovery_candidates(p_limit integer DEFAULT 10)
RETURNS SETOF public.payment_attempts LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT a.* FROM public.payment_attempts a JOIN public.orders o ON o.id=a.order_id
 WHERE a.environment='production' AND o.environment='production' AND o.created_at >= '2026-10-09T18:30:00Z'::timestamptz
 AND a.external_reference LIKE 'asaas-prd%' AND a.method='pix'
 AND (a.failure_reason IS NULL OR a.failure_reason LIKE 'Criação indeterminada%')
 AND ((a.status='pending' AND o.status='awaiting_payment') OR
 (a.status='confirmed' AND o.status IN ('paid','processing','awaiting_delivery','delivered') AND
 EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id) AND (
 NOT EXISTS(SELECT 1 FROM public.order_items oi LEFT JOIN public.products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.delivery_type IS DISTINCT FROM 'digital_stock') OR EXISTS (
 SELECT 1 FROM public.order_items oi JOIN public.products p ON p.id=oi.product_id
 LEFT JOIN public.order_item_deliveries d ON d.order_item_id=oi.id
 WHERE oi.order_id=o.id AND p.delivery_type='digital_stock'
 AND (d.id IS NULL OR d.status IS DISTINCT FROM 'delivered' OR d.environment IS DISTINCT FROM o.environment OR NOT public.digital_delivery_complete(d.secure_payload,oi.quantity))))))
 ORDER BY a.created_at,a.id LIMIT greatest(1,least(p_limit,100));
$$;