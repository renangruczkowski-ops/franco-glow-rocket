ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cpf text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_cpf_format;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_cpf_format CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$');
CREATE UNIQUE INDEX IF NOT EXISTS profiles_cpf_unique_idx ON public.profiles(cpf) WHERE cpf IS NOT NULL;

CREATE TABLE public.promotional_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eyebrow text NOT NULL DEFAULT '',
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 280),
  cta_label text NOT NULL DEFAULT 'Conferir ativos' CHECK (char_length(cta_label) BETWEEN 2 AND 40),
  destination text NOT NULL DEFAULT '/loja' CHECK (destination ~ '^/'),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.promotional_banners TO authenticated;
GRANT ALL ON public.promotional_banners TO service_role;
ALTER TABLE public.promotional_banners ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed in users can view active promotional banners" ON public.promotional_banners FOR SELECT TO authenticated USING (active = true AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at >= now()));
CREATE TRIGGER promotional_banners_set_updated_at BEFORE UPDATE ON public.promotional_banners FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.supplier_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cnpj text NOT NULL CHECK (cnpj ~ '^[0-9]{14}$'),
  legal_name text NOT NULL CHECK (char_length(legal_name) BETWEEN 2 AND 160),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','under_review','approved','rejected')),
  review_note text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id),
  UNIQUE (cnpj)
);
GRANT SELECT, INSERT ON public.supplier_applications TO authenticated;
GRANT ALL ON public.supplier_applications TO service_role;
ALTER TABLE public.supplier_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own supplier application" ON public.supplier_applications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can submit their own supplier application" ON public.supplier_applications FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'pending' AND review_note IS NULL AND reviewed_at IS NULL);
CREATE TRIGGER supplier_applications_set_updated_at BEFORE UPDATE ON public.supplier_applications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX supplier_applications_user_idx ON public.supplier_applications(user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  insert into public.profiles (user_id, username, email, phone, cpf)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '[^0-9]', '', 'g'), '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;