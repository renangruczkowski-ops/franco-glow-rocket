CREATE TABLE public.supplier_profiles (
  user_id uuid PRIMARY KEY,
  active boolean NOT NULL DEFAULT true,
  discount_basis_points integer NOT NULL DEFAULT 0 CHECK (discount_basis_points BETWEEN 0 AND 9000),
  admin_note text,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.supplier_profiles TO authenticated;
GRANT ALL ON public.supplier_profiles TO service_role;
ALTER TABLE public.supplier_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own supplier status" ON public.supplier_profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE TRIGGER supplier_profiles_updated_at BEFORE UPDATE ON public.supplier_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS restricted_user_id uuid;
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS eligible_category_ids text[] NOT NULL DEFAULT '{}';