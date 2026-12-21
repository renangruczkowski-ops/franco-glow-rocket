CREATE TABLE public.delivery_format_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  unit_type TEXT,
  separator TEXT NOT NULL,
  unit_separator TEXT,
  fields JSONB NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.delivery_format_models TO authenticated;
GRANT ALL ON public.delivery_format_models TO service_role;
ALTER TABLE public.delivery_format_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY "catalog admins read delivery format models"
ON public.delivery_format_models FOR SELECT TO authenticated
USING (
  public.is_super_admin(auth.uid())
  OR public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'catalog_manager')
  OR public.has_role(auth.uid(), 'content_manager')
);