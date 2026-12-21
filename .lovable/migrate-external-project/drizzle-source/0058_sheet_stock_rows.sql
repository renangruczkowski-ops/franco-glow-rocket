CREATE TABLE IF NOT EXISTS public.sheet_stock_rows (
  inventory_item_id uuid PRIMARY KEY REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  spreadsheet_id text NOT NULL,
  sheet_title text NOT NULL,
  row_number integer NOT NULL CHECK (row_number > 1),
  status_column text NOT NULL DEFAULT 'F',
  marked_sold_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (spreadsheet_id, sheet_title, row_number)
);
REVOKE ALL ON public.sheet_stock_rows FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sheet_stock_rows TO service_role;
ALTER TABLE public.sheet_stock_rows ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS sheet_stock_rows_pending_idx ON public.sheet_stock_rows (inventory_item_id) WHERE marked_sold_at IS NULL;