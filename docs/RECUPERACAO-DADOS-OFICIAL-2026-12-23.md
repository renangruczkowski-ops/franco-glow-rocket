# Recuperação de dados do site oficial da Franco — 23/12/2026

## Resultado confirmado

Origem: painel administrativo autorizado em francocontingencia.com.
Destino: Franco Glow Rocket, Lovable Supabase ID olobenqtizjxaplllvbb.
Importados como histórico privado (NÃO contas, pedidos, pagamentos ou entregas operacionais):
- 212 clientes únicos, 74 ativos, 104 bloqueados e 34 pendentes.
- 145 pedidos únicos de produção: 90 completed, 6 delivered, 3 awaiting_delivery, 15 awaiting_payment, 31 cancelled.
- 2 lotes com contagem reconciliada. Tabelas: legacy_import_batches, legacy_customers e legacy_orders.
- 9 produtos antigos ausentes restaurados em products, todos ocultos, estoque 0: 217, 218, 219, 220, 221, 229, 278, 279, 281.
- Catálogo final: 14 produtos públicos, 9 produtos ocultos, 1 produto teste.

## Evidência e privacidade

Arquivos sensíveis (não versionar): C:\Users\Michele\Documents\Franco-Security\dados-privados-migracao-2026-12-23\
- clientes-oficial-captura-ui.csv (212 registros, contém dados pessoais)
- pedidos-oficial-exportacao-nativa.csv (145)
- pedidos-oficial-detalhes-sem-segredos.csv (20, parcial)
- produtos-oficial-admin.csv (23 produtos)
- estoque-oficial-quantidades.csv (25 disponíveis)
- estoque-dpapi/product-*.dpapi (25 unidades em 6 produtos, criptografia DPAPI associada à conta Windows)
- manifestos com hashes SHA-256.
NÃO publicar, copiar para GitHub, expor em API pública ou enviar arquivos com credenciais a chat.
No banco destino, tabelas legacy com RLS e sem concessões a anon/authenticated. NÃO usar o histórico como faturamento operacional.

## Mapeamento histórico

legacy_customers: source_key=franco-original:customer:<email>; auth_link='none'; sem auth.users.
legacy_orders: source_key=franco-original:order:<número>; customer_email_normalized é NULL por faltar evidência do vínculo no CSV original.
Campos de estado, valor em centavos, origem e datas são preservados; nenhuma cobrança ou baixa de estoque é criada.
Lotes: 212/212 e 145/145 inseridos, 0 problemas verificados. Nenhum vínculo autenticado criado.

## Diferenças ainda pendentes

- Clientes: contas originais e suas credenciais NÃO transferidas; recuperação de acesso precisará dos UUIDs / Auth exportados com autorização e fluxo de reativação controlado.
- Pedidos: não há vínculo cliente/pedido nem order_items/entregas detalhadas para todos os 145 no CSV nativo; 20 detalhes capturados apenas para auditoria.
- Inventário: 25 unidades individuais guardadas sob DPAPI no PC. NÃO alterar product.stock isoladamente: precisa de restauração atômica de inventory_batches/items via serviço autorizado.
- Chamados (75 no painel original em 21/12), cupons, carteira, fidelidade, pagamentos, suporte, fornecedores e serviços externos ainda sem exportação integral.
- Lovable AI interrompido por falta de créditos depois de criar migração 0013_legacy_history_staging.sql. Interface de upload de CSV e abas de histórico admin NÃO implementadas ainda. Código do Lovable e GitHub possuem histórias divergentes e exigem reconciliação antes de deploy.
- Site publicado NÃO foi atualizado.
- Revisar histórico de importação e bater as contagens periodicamente; migrar apenas por operação autenticada de Super Admin com transação/idempotência.

## Controle de mudança

Migração SQL 0013 copiada do commit Lovable 759442298c965c6c8ba064d78ae65b18e2d7632d para manter no repositório de recuperação como referência. Ela JÁ FOI APLICADA no banco Lovable. Não reaplicar manualmente em produção.
