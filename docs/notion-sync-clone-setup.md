# Franco Glow Rocket (copia) — integracao Notion

Este documento vale SOMENTE para o projeto GitHub `renangruczkowski-ops/franco-glow-rocket`. Nao altere o site oficial ou seu banco de producao.

## Credenciais no servidor

Cadastre os seguintes valores em **Secrets** do ambiente de implantacao da COPIA, nunca no codigo, em `.env` versionado ou no navegador.

| Chave | Objetivo |
| --- | --- |
| `NOTION_DIRECT_API_KEY` | Token renovado da integracao Notion, usado somente pelo backend. |
| `NOTION_DATA_SOURCE_ID` | ID da fonte de dados do estoque, se diferente do original. |
| `NOTION_SYNC_AUTO_ENABLED` | `true` ativa verificacao a cada 30 min; padrao seguro: desativado. |
| `NOTION_STOCK_WRITE_ENABLED` | `true` permite mover BMs ao catalogo e atualizar publicacoes; padrao seguro: desativado. |

A fonte original de referencia no codigo e `238dc30a-318d-82d5-b333-872fff5aaf43`; confirme que a integracao foi compartilhada com a fonte correta no Notion. Uma resposta HTTP 404 pode indicar falta de compartilhamento. A API usa `2025-09-03` e `POST /v1/data_sources/{id}/query`. Os tokens foram propositalmente omitidos.

O conector antigo, por compatibilidade, continua aceitando `LOVABLE_API_KEY` e `NOTION_API_KEY` quando `NOTION_DIRECT_API_KEY` nao estiver configurado; a nova integracao nao depende dele.

## Ativacao segura

1. Verifique que a copia usa um banco separado do site oficial, principalmente para pedidos, vendas e entrega.
2. Gere um token NOVO no Notion (qualquer token anteriormente enviado por chat deve ser revogado), conceda acesso a fonte de dados e armazene em Secrets do projeto da copia.
3. Configure `NOTION_STOCK_WRITE_ENABLED=false` e `NOTION_SYNC_AUTO_ENABLED=false`. No painel Admin > Sincronizacao Notion, use **Sincronizar agora**; confira totais, campos, IDs, conflitos e logs. Em modo staging, o sincronizador nao grava em `bm_stock`.
4. Se os testes reais de leitura e historico forem aprovados, configure `NOTION_SYNC_AUTO_ENABLED=true`. O cron autenticado existente `POST /api/public/cron/asaas-expire` (se estiver efetivamente agendado a cada minuto neste ambiente) executa o poll a cada 30 minutos, com trava de concorrencia em `site_settings`. Sem esse agendamento funcional, nenhuma rotina automatica e garantida.
5. **Nao habilite `NOTION_STOCK_WRITE_ENABLED=true` antes de resolver estoque compartilhado.** Se duas lojas vendem a mesma BM, devem compartilhar uma reserva/baixa atomica, ou somente uma loja pode vender. Ler o mesmo Notion nas duas NAO impede venda dupla.
6. Depois de resolver a exclusividade de estoque, habilite a escrita, valide manualmente item novo, atualizacao de preco, produto removido, produto vendido, deduplicacao e ausencia de republicacao automatica; acompanhe pelo painel de sincronizacao.
7. Se ocorrer falha, desative `NOTION_SYNC_AUTO_ENABLED` e/ou pause no Admin. Falhas de API nao removem estoque e sao registradas em `notion_sync_runs`.

## Verificacao local

Execute `node_modules/.bin/vitest run --config vitest.notion-isolated.config.ts`. Estes testes usam respostas simuladas; aprova-los NAO comprova conectividade ao Notion real ou agendamento na hospedagem.

## Limites

- O webhook original continua protegido pelas regras da aplicacao e exige configuracao/ativacao Super Admin separada.
- A automacao reutiliza um cron autenticado existente; nao instala, por conta propria, um agendador externo.
- Configurar Secrets e publicar o branch exigem acesso ao projeto de hospedagem; um commit no GitHub nao comprova implantacao.
