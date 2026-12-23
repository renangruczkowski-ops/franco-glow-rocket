CREATE TABLE public.legacy_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('customers', 'orders')),
  checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  source_label text NOT NULL DEFAULT '' CHECK (char_length(source_label) <= 120),
  file_rows integer NOT NULL CHECK (file_rows >= 0),
  inserted_rows integer NOT NULL DEFAULT 0,
  updated_rows integer NOT NULL DEFAULT 0,
  unchanged_rows integer NOT NULL DEFAULT 0,
  duplicate_rows integer NOT NULL DEFAULT 0,
  imported_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, checksum)
);

CREATE TABLE public.legacy_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE CHECK (char_length(source_key) BETWEEN 1 AND 400),
  source_position integer,
  display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 200),
  email_normalized text CHECK (email_normalized IS NULL OR (email_normalized = lower(email_normalized) AND char_length(email_normalized) <= 254)),
  status text NOT NULL CHECK (status IN ('active', 'blocked', 'pending', 'unknown')),
  status_original text NOT NULL DEFAULT '' CHECK (char_length(status_original) <= 200),
  total_displayed_cents bigint CHECK (total_displayed_cents IS NULL OR total_displayed_cents >= 0),
  source_ref text CHECK (source_ref IS NULL OR char_length(source_ref) <= 400),
  auth_link text NOT NULL DEFAULT 'none' CHECK (auth_link = 'none'),
  first_batch_id uuid NOT NULL REFERENCES public.legacy_import_batches(id),
  last_batch_id uuid NOT NULL REFERENCES public.legacy_import_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX legacy_customers_email_idx ON public.legacy_customers (email_normalized);
CREATE INDEX legacy_customers_status_idx ON public.legacy_customers (status, source_position);
CREATE INDEX legacy_customers_first_batch_idx ON public.legacy_customers (first_batch_id);
CREATE INDEX legacy_customers_last_batch_idx ON public.legacy_customers (last_batch_id);

CREATE TABLE public.legacy_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE CHECK (char_length(source_key) BETWEEN 1 AND 80),
  order_number text NOT NULL CHECK (char_length(order_number) BETWEEN 1 AND 80),
  status_original text NOT NULL DEFAULT '' CHECK (char_length(status_original) <= 80),
  payment_original text NOT NULL DEFAULT '' CHECK (char_length(payment_original) <= 80),
  payment_method text NOT NULL DEFAULT '' CHECK (char_length(payment_method) <= 80),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  environment text NOT NULL CHECK (environment IN ('production', 'sandbox', 'unknown')),
  environment_original text NOT NULL DEFAULT '' CHECK (char_length(environment_original) <= 80),
  ordered_at timestamptz,
  ordered_at_original text NOT NULL DEFAULT '' CHECK (char_length(ordered_at_original) <= 80),
  customer_email_normalized text,
  email_link_proof text,
  CHECK (customer_email_normalized IS NULL OR email_link_proof IS NOT NULL),
  first_batch_id uuid NOT NULL REFERENCES public.legacy_import_batches(id),
  last_batch_id uuid NOT NULL REFERENCES public.legacy_import_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX legacy_orders_ordered_at_idx ON public.legacy_orders (ordered_at DESC NULLS LAST, source_key);
CREATE INDEX legacy_orders_status_idx ON public.legacy_orders (status_original);
CREATE INDEX legacy_orders_email_idx ON public.legacy_orders (customer_email_normalized);
CREATE INDEX legacy_orders_first_batch_idx ON public.legacy_orders (first_batch_id);
CREATE INDEX legacy_orders_last_batch_idx ON public.legacy_orders (last_batch_id);

CREATE TABLE public.legacy_import_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('customers', 'orders')),
  checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  line_no integer NOT NULL CHECK (line_no >= 0),
  code text NOT NULL CHECK (code ~ '^[a-z_]{1,40}$'),
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX legacy_import_issues_created_idx ON public.legacy_import_issues (created_at DESC);

REVOKE ALL ON public.legacy_import_batches, public.legacy_customers, public.legacy_orders, public.legacy_import_issues FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legacy_import_batches, public.legacy_customers, public.legacy_orders, public.legacy_import_issues TO service_role;
ALTER TABLE public.legacy_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_import_issues ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.legacy_import_commit_service(p_actor uuid, p_kind text, p_checksum text, p_label text, p_rows jsonb, p_duplicates integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_batch uuid;
  v_n integer;
  v_ins integer := 0;
  v_upd integer := 0;
  v_found integer := 0;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_actor AND role::text = 'super_admin') THEN
    RAISE EXCEPTION 'LEGACY_IMPORT_FORBIDDEN';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('customers', 'orders') THEN RAISE EXCEPTION 'LEGACY_IMPORT_KIND'; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'LEGACY_IMPORT_FORMAT'; END IF;
  v_n := jsonb_array_length(p_rows);
  IF v_n < 1 OR v_n > 5000 THEN RAISE EXCEPTION 'LEGACY_IMPORT_SIZE'; END IF;
  IF (SELECT count(DISTINCT r->>'source_key') FROM jsonb_array_elements(p_rows) r) <> v_n THEN
    RAISE EXCEPTION 'LEGACY_IMPORT_DUPLICATE_KEY';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('legacy_import:' || p_kind));
  SELECT id INTO v_batch FROM public.legacy_import_batches WHERE kind = p_kind AND checksum = p_checksum;
  IF FOUND THEN
    RETURN jsonb_build_object('already_imported', true, 'batch_id', v_batch, 'inserted', 0, 'updated', 0, 'unchanged', v_n);
  END IF;

  INSERT INTO public.legacy_import_batches (kind, checksum, source_label, file_rows, duplicate_rows, imported_by)
  VALUES (p_kind, p_checksum, left(coalesce(p_label, ''), 120), v_n + greatest(coalesce(p_duplicates, 0), 0), greatest(coalesce(p_duplicates, 0), 0), p_actor)
  RETURNING id INTO v_batch;

  IF p_kind = 'customers' THEN
    WITH src AS (
      SELECT * FROM jsonb_to_recordset(p_rows) AS x(source_key text, source_position integer, display_name text, email_normalized text, status text, status_original text, total_displayed_cents bigint, source_ref text)
    ), up AS (
      INSERT INTO public.legacy_customers AS c (source_key, source_position, display_name, email_normalized, status, status_original, total_displayed_cents, source_ref, first_batch_id, last_batch_id)
      SELECT source_key, source_position, coalesce(display_name, ''), email_normalized, status, coalesce(status_original, ''), total_displayed_cents, source_ref, v_batch, v_batch FROM src
      ON CONFLICT (source_key) DO UPDATE SET
        source_position = EXCLUDED.source_position, display_name = EXCLUDED.display_name, email_normalized = EXCLUDED.email_normalized,
        status = EXCLUDED.status, status_original = EXCLUDED.status_original, total_displayed_cents = EXCLUDED.total_displayed_cents,
        source_ref = EXCLUDED.source_ref, last_batch_id = EXCLUDED.last_batch_id, updated_at = now()
      WHERE (c.source_position, c.display_name, c.email_normalized, c.status, c.status_original, c.total_displayed_cents, c.source_ref)
        IS DISTINCT FROM (EXCLUDED.source_position, EXCLUDED.display_name, EXCLUDED.email_normalized, EXCLUDED.status, EXCLUDED.status_original, EXCLUDED.total_displayed_cents, EXCLUDED.source_ref)
      RETURNING (c.first_batch_id = v_batch) AS is_new
    )
    SELECT count(*) FILTER (WHERE is_new), count(*) FILTER (WHERE NOT is_new) INTO v_ins, v_upd FROM up;
    SELECT count(*) INTO v_found FROM public.legacy_customers WHERE source_key IN (SELECT r->>'source_key' FROM jsonb_array_elements(p_rows) r);
  ELSE
    WITH src AS (
      SELECT * FROM jsonb_to_recordset(p_rows) AS x(source_key text, order_number text, status_original text, payment_original text, payment_method text, total_cents bigint, environment text, environment_original text, ordered_at timestamptz, ordered_at_original text)
    ), up AS (
      INSERT INTO public.legacy_orders AS o (source_key, order_number, status_original, payment_original, payment_method, total_cents, environment, environment_original, ordered_at, ordered_at_original, first_batch_id, last_batch_id)
      SELECT source_key, order_number, coalesce(status_original, ''), coalesce(payment_original, ''), coalesce(payment_method, ''), total_cents, environment, coalesce(environment_original, ''), ordered_at, coalesce(ordered_at_original, ''), v_batch, v_batch FROM src
      ON CONFLICT (source_key) DO UPDATE SET
        order_number = EXCLUDED.order_number, status_original = EXCLUDED.status_original, payment_original = EXCLUDED.payment_original,
        payment_method = EXCLUDED.payment_method, total_cents = EXCLUDED.total_cents, environment = EXCLUDED.environment,
        environment_original = EXCLUDED.environment_original, ordered_at = EXCLUDED.ordered_at, ordered_at_original = EXCLUDED.ordered_at_original,
        last_batch_id = EXCLUDED.last_batch_id, updated_at = now()
      WHERE (o.order_number, o.status_original, o.payment_original, o.payment_method, o.total_cents, o.environment, o.environment_original, o.ordered_at, o.ordered_at_original)
        IS DISTINCT FROM (EXCLUDED.order_number, EXCLUDED.status_original, EXCLUDED.payment_original, EXCLUDED.payment_method, EXCLUDED.total_cents, EXCLUDED.environment, EXCLUDED.environment_original, EXCLUDED.ordered_at, EXCLUDED.ordered_at_original)
      RETURNING (o.first_batch_id = v_batch) AS is_new
    )
    SELECT count(*) FILTER (WHERE is_new), count(*) FILTER (WHERE NOT is_new) INTO v_ins, v_upd FROM up;
    SELECT count(*) INTO v_found FROM public.legacy_orders WHERE source_key IN (SELECT r->>'source_key' FROM jsonb_array_elements(p_rows) r);
  END IF;

  IF v_found <> v_n THEN RAISE EXCEPTION 'LEGACY_IMPORT_COUNT_MISMATCH'; END IF;

  UPDATE public.legacy_import_batches SET inserted_rows = v_ins, updated_rows = v_upd, unchanged_rows = v_n - v_ins - v_upd WHERE id = v_batch;
  INSERT INTO public.admin_audit_log (actor_user_id, action, entity_type, entity_id, after_data)
  VALUES (p_actor, 'legacy_import.commit', 'legacy_import_batch', v_batch::text,
    jsonb_build_object('kind', p_kind, 'checksum', p_checksum, 'rows', v_n, 'inserted', v_ins, 'updated', v_upd, 'unchanged', v_n - v_ins - v_upd));

  RETURN jsonb_build_object('already_imported', false, 'batch_id', v_batch, 'inserted', v_ins, 'updated', v_upd, 'unchanged', v_n - v_ins - v_upd);
END;
$$;

CREATE FUNCTION public.legacy_history_summary_service()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'customers', jsonb_build_object(
      'total', (SELECT count(*) FROM public.legacy_customers),
      'by_status', coalesce((SELECT jsonb_object_agg(status, n) FROM (SELECT status, count(*) n FROM public.legacy_customers GROUP BY status) s), '{}'::jsonb),
      'total_displayed_cents', coalesce((SELECT sum(total_displayed_cents) FROM public.legacy_customers), 0)),
    'orders', jsonb_build_object(
      'total', (SELECT count(*) FROM public.legacy_orders),
      'by_status', coalesce((SELECT jsonb_object_agg(status_original, n) FROM (SELECT status_original, count(*) n FROM public.legacy_orders GROUP BY status_original) s), '{}'::jsonb),
      'by_environment', coalesce((SELECT jsonb_object_agg(environment, n) FROM (SELECT environment, count(*) n FROM public.legacy_orders GROUP BY environment) s), '{}'::jsonb),
      'total_cents', coalesce((SELECT sum(total_cents) FROM public.legacy_orders), 0)));
$$;

REVOKE ALL ON FUNCTION public.legacy_import_commit_service(uuid, text, text, text, jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.legacy_history_summary_service() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_import_commit_service(uuid, text, text, text, jsonb, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.legacy_history_summary_service() TO service_role;