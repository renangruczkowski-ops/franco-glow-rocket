CREATE TABLE IF NOT EXISTS public.section_visibility (
  key text PRIMARY KEY,
  label text NOT NULL,
  group_name text NOT NULL,
  route text,
  description text,
  visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.section_visibility TO anon, authenticated;
GRANT ALL ON public.section_visibility TO service_role;
ALTER TABLE public.section_visibility ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Visibility is public" ON public.section_visibility;
CREATE POLICY "Visibility is public" ON public.section_visibility FOR SELECT TO anon, authenticated USING (true);
DROP TRIGGER IF EXISTS section_visibility_set_updated_at ON public.section_visibility;
CREATE TRIGGER section_visibility_set_updated_at BEFORE UPDATE ON public.section_visibility FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
INSERT INTO public.section_visibility (key,label,group_name,route,description,sort_order) VALUES
 ('loja','Loja','Site público','/loja','Menu, rodapé, busca e plataformas da Home',10),
 ('bms-com-gastos','BMs com Gastos','Site público','/bms-com-gastos','Menu, rodapé e prévia de estoque na Home',20),
 ('mais-vendidos','Mais vendidos','Site público','/mais-vendidos','Menu, rodapé e seção da Home',30),
 ('sms','SMS','Site público','/sms','Menu "Mais" e menu móvel',40),
 ('email-temporario','E-mail Temporário','Site público','/email-temporario','Menu e rodapé',50),
 ('conteudos-gratuitos','Conteúdos Gratuitos','Site público','/conteudos-gratuitos','Menu, rodapé e /conteudos',60),
 ('mentorias','Mentorias','Site público','/mentorias','Menu e rodapé',70),
 ('ferramentas','Ferramentas','Site público','/ferramentas','Menu e rodapé',80),
 ('parcerias','Parcerias','Site público','/parcerias','Menu, rodapé e páginas de parceiros',90),
 ('venda-conosco','Venda conosco','Site público','/venda-conosco','Menu, rodapé e chamada na Home',100),
 ('link.youtube','Link do YouTube','Links externos',NULL,'Menu "Mais", menu móvel e rodapé',110),
 ('link.instagram','Link do Instagram','Links externos',NULL,'Cabeçalho e rodapé',120),
 ('link.comunidade','Link da Comunidade','Links externos',NULL,'Rodapé',130),
 ('dashboard.favoritos','Favoritos','Painel do cliente','/dashboard/favoritos','Menu do painel e menu da conta',200),
 ('dashboard.carteira','Carteira','Painel do cliente','/dashboard/carteira','Menu do painel e menu da conta',210),
 ('dashboard.beneficios','Benefícios','Painel do cliente','/dashboard/beneficios','Menu do painel',220),
 ('dashboard.indique-e-ganhe','Indique e Ganhe','Painel do cliente','/dashboard/indique-e-ganhe','Menu do painel',230),
 ('dashboard.cashback','Cashback','Painel do cliente','/dashboard/cashback','Menu do painel',240),
 ('dashboard.premiacoes','Pontos e premiações','Painel do cliente','/dashboard/premiacoes','Menu do painel',250),
 ('dashboard.fornecedor','Sou fornecedor','Painel do cliente','/dashboard/fornecedor','Menu do painel',260)
ON CONFLICT (key) DO NOTHING;
-- Rollback: DROP TABLE IF EXISTS public.section_visibility;