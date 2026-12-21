CREATE TABLE public.clonezin_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id text NOT NULL UNIQUE,
  product_id integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  units jsonb NOT NULL,
  status text NOT NULL DEFAULT 'bought' CHECK (status IN ('bought','imported')),
  actor uuid,
  last_error text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  imported_at timestamptz
);
GRANT ALL ON public.clonezin_purchases TO service_role;
REVOKE ALL ON public.clonezin_purchases FROM anon, authenticated;
ALTER TABLE public.clonezin_purchases ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.clonezin_purchases IS 'Service-role only: supplier purchases saved before stock import so a failed import is retried without buying again.';