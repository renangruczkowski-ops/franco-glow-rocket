-- P3: idempotência de webhooks de pagamento por event_id.
-- Idempotente: usa IF NOT EXISTS. Não altera dados existentes (verificado: sem duplicados).
-- Rollback manual: DROP INDEX IF EXISTS public.payment_webhook_events_event_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS payment_webhook_events_event_id_key
  ON public.payment_webhook_events (event_id);