CREATE OR REPLACE FUNCTION public.import_inventory_batch_service(p_actor uuid,p_product integer,p_label text,p_environment text,p_source text,p_units jsonb,p_skipped integer DEFAULT 0,p_ip text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $fn$
DECLARE bid uuid; sb boolean; n integer; stamp timestamptz:=clock_timestamp();
BEGIN
IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=p_actor AND account_status='active') OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p_actor AND (r.role='super_admin' OR EXISTS(SELECT 1 FROM public.role_permissions rp WHERE rp.role=r.role AND rp.permission='inventory:write'))) THEN RAISE EXCEPTION 'Acesso restrito.'; END IF;
IF p_environment NOT IN ('production','sandbox') OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 120 OR p_source IS NULL OR length(btrim(p_source)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Dados do lote inválidos'; END IF;
IF jsonb_typeof(p_units) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Unidades inválidas'; END IF;
n:=jsonb_array_length(p_units); IF n<1 OR n>2000 THEN RAISE EXCEPTION 'Quantidade de unidades inválida'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_units) u WHERE jsonb_typeof(u->'value') IS DISTINCT FROM 'string' OR length(btrim(u->>'value')) NOT BETWEEN 1 AND 8000 OR coalesce(u->>'fp','') !~ '^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'Unidade inválida'; END IF;
SELECT is_sandbox INTO sb FROM public.products WHERE id=p_product FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
IF coalesce(sb,false) IS DISTINCT FROM (p_environment='sandbox') THEN RAISE EXCEPTION 'INVENTORY_ENVIRONMENT_MISMATCH'; END IF;
INSERT INTO public.inventory_batches(product_id,label,environment,status,source,created_by) VALUES(p_product,p_label,p_environment,'active',p_source,p_actor) RETURNING id INTO bid;
INSERT INTO public.inventory_items(batch_id,product_id,status,secret_payload,fingerprint,created_at) SELECT bid,p_product,'available',jsonb_build_object('value',u->>'value'),u->>'fp',stamp+ordinality*interval '1 millisecond' FROM jsonb_array_elements(p_units) WITH ORDINALITY AS x(u,ordinality);
INSERT INTO public.inventory_movements(inventory_item_id,product_id,batch_id,from_status,to_status,actor_user_id,reason) SELECT id,p_product,bid,NULL,'available',p_actor,'importação de lote' FROM public.inventory_items WHERE batch_id=bid;
INSERT INTO public.admin_audit_log(actor_user_id,action,entity_type,entity_id,after_data,ip) VALUES(p_actor,'inventory.batch.import','inventory',bid::text,jsonb_build_object('label',p_label,'imported',n,'skipped',greatest(coalesce(p_skipped,0),0),'environment',p_environment),p_ip);
RETURN jsonb_build_object('id',bid,'imported',n);
END $fn$;
REVOKE ALL ON FUNCTION public.import_inventory_batch_service(uuid,integer,text,text,text,jsonb,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.import_inventory_batch_service(uuid,integer,text,text,text,jsonb,integer,text) TO service_role;