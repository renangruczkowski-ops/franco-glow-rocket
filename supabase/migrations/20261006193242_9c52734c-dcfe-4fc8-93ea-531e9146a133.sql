CREATE OR REPLACE FUNCTION public.is_valid_cnpj(p text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE d text := regexp_replace(coalesce(p,''),'[^0-9]','','g'); w1 int[] := '{5,4,3,2,9,8,7,6,5,4,3,2}'; w2 int[] := '{6,5,4,3,2,9,8,7,6,5,4,3,2}'; s int; r int; i int;
BEGIN
  IF length(d) <> 14 OR d ~ '^(\d)\1+$' THEN RETURN false; END IF;
  s := 0; FOR i IN 1..12 LOOP s := s + substr(d,i,1)::int * w1[i]; END LOOP; r := s % 11; IF (CASE WHEN r < 2 THEN 0 ELSE 11 - r END) <> substr(d,13,1)::int THEN RETURN false; END IF;
  s := 0; FOR i IN 1..13 LOOP s := s + substr(d,i,1)::int * w2[i]; END LOOP; r := s % 11; RETURN (CASE WHEN r < 2 THEN 0 ELSE 11 - r END) = substr(d,14,1)::int;
END $$;

CREATE TABLE public.customer_identity (
  user_id uuid PRIMARY KEY,
  person_type text NOT NULL DEFAULT 'pf' CHECK (person_type IN ('pf','pj')),
  company_name text CHECK (company_name IS NULL OR length(company_name) BETWEEN 2 AND 160),
  cnpj text CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'),
  rep_name text CHECK (rep_name IS NULL OR length(rep_name) BETWEEN 3 AND 120),
  rep_cpf text CHECK (rep_cpf IS NULL OR rep_cpf ~ '^[0-9]{11}$'),
  rep_declared_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customer_identity_cnpj_unique ON public.customer_identity (cnpj) WHERE cnpj IS NOT NULL;
GRANT SELECT ON public.customer_identity TO authenticated;
GRANT ALL ON public.customer_identity TO service_role;
ALTER TABLE public.customer_identity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads own identity" ON public.customer_identity FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE TRIGGER customer_identity_updated_at BEFORE UPDATE ON public.customer_identity FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Cadastro PJ: lê razão social/CNPJ dos metadados do cadastro quando o perfil nasce.
CREATE OR REPLACE FUNCTION public.capture_signup_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE meta jsonb; doc text;
BEGIN
  SELECT raw_user_meta_data INTO meta FROM auth.users WHERE id = NEW.user_id;
  IF meta->>'person_type' = 'pj' THEN
    doc := regexp_replace(coalesce(meta->>'cnpj',''),'[^0-9]','','g');
    IF public.is_valid_cnpj(doc) AND length(btrim(coalesce(meta->>'company_name',''))) BETWEEN 2 AND 160 THEN
      INSERT INTO public.customer_identity (user_id, person_type, company_name, cnpj)
      VALUES (NEW.user_id, 'pj', btrim(meta->>'company_name'), doc)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN unique_violation THEN RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.capture_signup_identity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_capture_identity AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.capture_signup_identity();