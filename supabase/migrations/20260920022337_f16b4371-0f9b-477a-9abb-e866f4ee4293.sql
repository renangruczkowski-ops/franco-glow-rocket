
-- Seed editable site settings with the values currently hardcoded in the app
INSERT INTO public.site_settings (key, group_name, label, is_public, value) VALUES
  ('social.instagram','links','Instagram',true,to_jsonb('https://instagram.com/contingenciafranco'::text)),
  ('social.youtube','links','YouTube',true,to_jsonb(''::text)),
  ('support.whatsapp','links','WhatsApp de atendimento',true,to_jsonb('https://wa.me/5547999087742'::text)),
  ('community.url','links','Comunidade no WhatsApp',true,to_jsonb('https://chat.whatsapp.com/BYeYgKoGYqkHtUF6EP9lzB'::text)),
  ('bms.notion_embed','links','Notion incorporado (BMs com Gastos)',true,to_jsonb('https://antique-appeal-c7b.notion.site/ebd//369dc30a318d80418d6df87e00d45edb?v=369dc30a318d8001b7d5000c61954f21'::text)),
  ('bms.notion_public','links','Notion público (BMs com Gastos)',true,to_jsonb('https://antique-appeal-c7b.notion.site/ebd//369dc30a318d80418d6df87e00d45edb?v=369dc30a318d8001b7d5000c61954f21'::text)),
  ('home.hero_eyebrow','home','Home — linha superior',true,to_jsonb('Marketplace de ativos digitais'::text)),
  ('home.hero_title','home','Home — título',true,to_jsonb('Sua operação pronta para'::text)),
  ('home.hero_highlight','home','Home — destaque do título',true,to_jsonb('continuar crescendo.'::text)),
  ('home.hero_subtitle','home','Home — subtítulo',true,to_jsonb('Encontre os ativos certos para anúncios, contingência e infraestrutura. Consulte o estoque e monte seu carrinho sem precisar entrar.'::text)),
  ('bms.page_title','conteudo','BMs com Gastos — título',true,to_jsonb('BMs com Gastos'::text)),
  ('bms.page_description','conteudo','BMs com Gastos — descrição',true,to_jsonb('Consulte a lista atualizada de BMs com gastos direto do nosso Notion.'::text))
ON CONFLICT (key) DO UPDATE SET
  value = COALESCE(NULLIF(public.site_settings.value, 'null'::jsonb), EXCLUDED.value),
  label = EXCLUDED.label,
  group_name = EXCLUDED.group_name,
  is_public = EXCLUDED.is_public;

-- Complete role permission matrix using the colon naming already stored
INSERT INTO public.role_permissions (role, permission)
SELECT r.role::public.app_role, p.permission
FROM (VALUES
  ('admin','dashboard:read'),('admin','catalog:read'),('admin','catalog:write'),('admin','inventory:read'),('admin','inventory:write'),
  ('admin','orders:read'),('admin','orders:write'),('admin','customers:read'),('admin','customers:write'),('admin','finance:read'),
  ('admin','finance:write'),('admin','content:write'),('admin','partners:write'),('admin','security:read'),('admin','support:write'),
  ('catalog_manager','dashboard:read'),('catalog_manager','catalog:read'),('catalog_manager','catalog:write'),('catalog_manager','inventory:read'),('catalog_manager','inventory:write'),
  ('order_manager','dashboard:read'),('order_manager','orders:read'),('order_manager','orders:write'),('order_manager','inventory:read'),('order_manager','customers:read'),
  ('finance_manager','dashboard:read'),('finance_manager','finance:read'),('finance_manager','finance:write'),('finance_manager','orders:read'),('finance_manager','customers:read'),
  ('content_manager','dashboard:read'),('content_manager','content:write'),('content_manager','catalog:read'),('content_manager','partners:write'),
  ('security_manager','dashboard:read'),('security_manager','security:read'),('security_manager','security:write'),('security_manager','customers:read'),
  ('support_agent','dashboard:read'),('support_agent','support:write'),('support_agent','customers:read'),('support_agent','orders:read')
) AS p(role, permission)
JOIN (SELECT unnest(enum_range(NULL::public.app_role))::text AS role) r ON r.role = p.role
WHERE NOT EXISTS (
  SELECT 1 FROM public.role_permissions rp WHERE rp.role::text = p.role AND rp.permission = p.permission
);
