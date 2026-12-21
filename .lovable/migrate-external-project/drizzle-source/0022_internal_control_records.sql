CREATE TABLE public.internal_control_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id bigint NULL,
  inventory_item_id uuid NULL,
  name text NOT NULL DEFAULT '',
  platform text NULL,
  identifier text NULL,
  batch_label text NULL,
  status text NOT NULL DEFAULT 'stored' CHECK (status IN ('stored','review','not_for_sale')),
  notes text NULL,
  archived_at timestamptz NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.internal_control_records IS 'Anotações internas do Admin; nunca alteram estoque vendável.';
CREATE UNIQUE INDEX internal_control_records_item_active ON public.internal_control_records(inventory_item_id) WHERE inventory_item_id IS NOT NULL AND archived_at IS NULL;
GRANT ALL ON public.internal_control_records TO service_role;
REVOKE ALL ON public.internal_control_records FROM anon, authenticated;
ALTER TABLE public.internal_control_records ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER internal_control_records_updated BEFORE UPDATE ON public.internal_control_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();