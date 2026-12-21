CREATE TABLE public.notion_sync_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notion_page_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT,
  price_cents BIGINT,
  info TEXT NOT NULL DEFAULT '',
  available BOOLEAN NOT NULL DEFAULT true,
  moved_bm_stock_id UUID REFERENCES public.bm_stock(id) ON DELETE SET NULL,
  moved_at TIMESTAMPTZ,
  moved_by UUID,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notion_sync_items_available_idx ON public.notion_sync_items (available, moved_bm_stock_id);
GRANT ALL ON public.notion_sync_items TO service_role;
ALTER TABLE public.notion_sync_items ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.notion_sync_items IS 'Área de espera dos produtos vindos do Notion: ficam separados do catálogo até a equipe mover para os produtos (bm_stock). Acesso somente via service role (painel Admin).'