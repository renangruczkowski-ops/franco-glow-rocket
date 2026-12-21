CREATE OR REPLACE FUNCTION public.asaas_sbx_expiry_arm()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Expiration now runs in the existing managed authenticated asaas-expire callback.
  -- Never create an unsigned callback or a second polling job.
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.asaas_sbx_expiry_arm() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asaas_sbx_expiry_arm() TO service_role;
COMMENT ON FUNCTION public.asaas_sbx_expiry_arm() IS 'Deprecated unsigned scheduler: sandbox expiry shares the existing managed authenticated minute callback; no order mutation.';