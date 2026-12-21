-- Restaura o vínculo dos planos de Proxy de PRODUÇÃO com o fornecedor: o slug real já estava salvo em
-- options.supplier_info.supplier_slug, mas a coluna supplier_slug (usada pela entrega automática) estava nula.
-- Somente planos de produção (is_qa = false): planos QA nunca podem ter vínculo com o fornecedor,
-- e a coluna supplier_slug é única (QA e produção compartilham o mesmo slug em options).
UPDATE public.proxy_plans
SET supplier_slug = options->'supplier_info'->>'supplier_slug',
    updated_at = now()
WHERE is_qa = false
  AND supplier_slug IS NULL
  AND options->'supplier_info'->>'supplier_slug' IS NOT NULL
  AND options->'supplier_info'->>'supplier_slug' <> '';