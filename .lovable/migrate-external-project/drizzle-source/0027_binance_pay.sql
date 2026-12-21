CREATE TABLE IF NOT EXISTS public.binance_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_trade_no text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('order','wallet_topup')),
  user_id uuid NOT NULL,
  order_id uuid,
  topup_id uuid,
  brl_cents bigint NOT NULL CHECK (brl_cents > 0),
  usdt_amount numeric(18,2) NOT NULL CHECK (usdt_amount > 0),
  rate_brl_per_usdt numeric(12,4) NOT NULL CHECK (rate_brl_per_usdt > 0),
  prepay_id text,
  checkout_url text,
  qrcode_link text,
  qr_content text,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('creating','pending','paid','expired','cancelled','failed','review')),
  provider_status text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS binance_payments_status_idx ON public.binance_payments(status, created_at);
CREATE INDEX IF NOT EXISTS binance_payments_order_idx ON public.binance_payments(order_id);
CREATE INDEX IF NOT EXISTS binance_payments_topup_idx ON public.binance_payments(topup_id);
REVOKE ALL ON public.binance_payments FROM anon, authenticated;
GRANT ALL ON public.binance_payments TO service_role;
ALTER TABLE public.binance_payments ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS binance_payments_updated_at ON public.binance_payments;
CREATE TRIGGER binance_payments_updated_at BEFORE UPDATE ON public.binance_payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE public.binance_payments IS 'Binance Pay (USDT) charges for orders and wallet top-ups; service-role only. Rate snapshot preserved per charge.';

ALTER TABLE public.wallet_topups DROP CONSTRAINT IF EXISTS wallet_topups_provider_check;
ALTER TABLE public.wallet_topups ADD CONSTRAINT wallet_topups_provider_check CHECK (provider = ANY (ARRAY['asaas'::text, 'sicoob'::text, 'binance'::text]));