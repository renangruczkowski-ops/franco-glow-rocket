CREATE TABLE public.bm_stock_delivery (
  bm_stock_id uuid PRIMARY KEY REFERENCES public.bm_stock(id) ON DELETE CASCADE,
  bm_external_id text NOT NULL,
  bm_name text NOT NULL,
  admin_invite_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.bm_stock_delivery TO service_role;
REVOKE ALL ON public.bm_stock_delivery FROM anon, authenticated;
ALTER TABLE public.bm_stock_delivery ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.bm_stock_delivery IS 'Private BM delivery data (invite links). Service role only; never exposed to clients.';