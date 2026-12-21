CREATE TABLE IF NOT EXISTS public.home_hero_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eyebrow text NOT NULL CHECK (char_length(eyebrow) BETWEEN 1 AND 60),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 300),
  cta_label text NOT NULL DEFAULT 'Conferir ativos' CHECK (char_length(cta_label) BETWEEN 1 AND 40),
  category_slug text NOT NULL DEFAULT '' CHECK (char_length(category_slug) <= 60),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.home_hero_banners TO anon, authenticated;
GRANT ALL ON public.home_hero_banners TO service_role;
ALTER TABLE public.home_hero_banners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Active home banners are public" ON public.home_hero_banners;
CREATE POLICY "Active home banners are public" ON public.home_hero_banners
  FOR SELECT TO anon, authenticated USING (active = true);
DROP TRIGGER IF EXISTS home_hero_banners_set_updated_at ON public.home_hero_banners;
CREATE TRIGGER home_hero_banners_set_updated_at BEFORE UPDATE ON public.home_hero_banners
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.home_hero_banners (eyebrow, title, body, category_slug, sort_order)
SELECT * FROM (VALUES
  ('Meta Ads', 'Estruturas prontas para escalar', 'Perfis, BMs e páginas selecionados para diferentes operações.', 'facebook', 1),
  ('Google Ads', 'Contas com e sem histórico', 'Escolha a opção ideal e confira a disponibilidade em tempo real.', 'google', 2),
  ('TikTok', 'TikTok Ads e Shop', 'Ativos verificados para colocar sua próxima campanha em movimento.', 'tiktok', 3),
  ('Infraestrutura', 'Proxies e e-mails', 'A base que sua operação precisa, reunida em um só lugar.', 'proxy', 4)
) v(eyebrow, title, body, category_slug, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.home_hero_banners);