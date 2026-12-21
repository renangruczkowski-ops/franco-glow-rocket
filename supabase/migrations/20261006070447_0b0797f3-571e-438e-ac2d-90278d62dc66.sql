CREATE TABLE public.coupon_product_rules (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  discount_cents_per_unit BIGINT NOT NULL CHECK (discount_cents_per_unit > 0),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, product_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupon_product_rules TO authenticated;
GRANT ALL ON public.coupon_product_rules TO service_role;
ALTER TABLE public.coupon_product_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Somente Admin gerencia regras de cupom por produto" ON public.coupon_product_rules FOR ALL TO authenticated USING (public.is_super_admin(auth.uid()) OR public.has_role(auth.uid(), 'finance_manager')) WITH CHECK (public.is_super_admin(auth.uid()) OR public.has_role(auth.uid(), 'finance_manager'));
CREATE TRIGGER coupon_product_rules_set_updated_at BEFORE UPDATE ON public.coupon_product_rules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

UPDATE public.coupons
SET description = 'Cupom pessoal do Ragnar: R$ 50,00/un no produto 213 e R$ 7,00/un no produto 214.',
    discount_kind = 'fixed',
    discount_value = 0,
    active = true
WHERE code = 'RAGNAR10' AND restricted_user_id = '358ba676-cc1c-4687-9c50-c7d5d890f95d';

INSERT INTO public.coupon_product_rules (coupon_id, product_id, discount_cents_per_unit)
SELECT c.id, 213, 5000 FROM public.coupons c WHERE c.code = 'RAGNAR10'
ON CONFLICT (coupon_id, product_id) DO UPDATE SET discount_cents_per_unit = 5000;
INSERT INTO public.coupon_product_rules (coupon_id, product_id, discount_cents_per_unit)
SELECT c.id, 214, 700 FROM public.coupons c WHERE c.code = 'RAGNAR10'
ON CONFLICT (coupon_id, product_id) DO UPDATE SET discount_cents_per_unit = 700;