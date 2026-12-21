ALTER TABLE public.notion_sync_items ADD COLUMN IF NOT EXISTS missing_since timestamptz;
COMMENT ON COLUMN public.notion_sync_items.missing_since IS 'Item não apareceu numa leitura completa do Notion; não é prova de venda.';
COMMENT ON COLUMN public.notion_sync_items.sold_at IS 'Venda confirmada no Notion (categoria VENDIDOS ou status Done).';