CREATE TABLE public.proxy_connection_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.proxy_subscriptions(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  supplier_proxy_id text NOT NULL,
  ok boolean NOT NULL,
  exit_ip text,
  latency_ms integer,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX proxy_connection_tests_sub_idx ON public.proxy_connection_tests (subscription_id, created_at DESC);
GRANT SELECT ON public.proxy_connection_tests TO authenticated;
GRANT ALL ON public.proxy_connection_tests TO service_role;
ALTER TABLE public.proxy_connection_tests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads own proxy tests" ON public.proxy_connection_tests FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY "Admins read proxy tests" ON public.proxy_connection_tests FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));