CREATE TABLE IF NOT EXISTS public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  from_status text,
  to_status text,
  description text,
  actor_user_id uuid,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON public.order_events(order_id, created_at desc);
GRANT SELECT ON public.order_events TO authenticated;
GRANT ALL ON public.order_events TO service_role;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view events from their own orders" ON public.order_events FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_events.order_id AND o.user_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  method text not null,
  amount_cents bigint not null default 0,
  status text not null default 'pending' CHECK (status = ANY (ARRAY['pending','confirmed','failed','cancelled','refunded'])),
  external_reference text,
  failure_reason text,
  environment text not null default 'production' CHECK (environment = ANY (ARRAY['production','sandbox'])),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS payment_attempts_order_idx ON public.payment_attempts(order_id, created_at desc);
GRANT ALL ON public.payment_attempts TO service_role;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Payment attempts denied to clients" ON public.payment_attempts FOR SELECT TO authenticated USING (false);
CREATE TRIGGER payment_attempts_set_updated_at BEFORE UPDATE ON public.payment_attempts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();