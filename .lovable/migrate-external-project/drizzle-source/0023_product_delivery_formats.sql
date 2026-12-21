CREATE TABLE public.product_delivery_formats (
  product_id bigint PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  separator text NOT NULL CHECK (char_length(separator) BETWEEN 1 AND 5),
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'array'),
  confirmed boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.product_delivery_formats IS 'Formato confirmado das unidades entregues por produto (nomes, ordem e campos protegidos). Somente leitura de apresentação; nunca altera entregas.';
GRANT ALL ON public.product_delivery_formats TO service_role;
ALTER TABLE public.product_delivery_formats ENABLE ROW LEVEL SECURITY;