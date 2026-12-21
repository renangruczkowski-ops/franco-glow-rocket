CREATE OR REPLACE FUNCTION public.confirm_wallet_topup_service(
  _topup_id uuid,
  _received_cents bigint,
  _provider_status text
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
  SELECT private.confirm_wallet_topup(_topup_id, _received_cents, _provider_status)
$$;
REVOKE ALL ON FUNCTION public.confirm_wallet_topup_service(uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_wallet_topup_service(uuid,bigint,text) TO service_role;