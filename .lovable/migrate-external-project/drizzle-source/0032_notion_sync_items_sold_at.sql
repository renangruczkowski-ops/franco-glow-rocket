ALTER TABLE public.notion_sync_items ADD COLUMN IF NOT EXISTS sold_at timestamptz;
COMMENT ON COLUMN public.notion_sync_items.sold_at IS 'Quando o item sumiu da base do Notion (= vendido).';