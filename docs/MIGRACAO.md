# Migração dos dados reais

## Situação em 18/12/2026
O projeto original não está acessível neste espaço de trabalho. O que existe é o arquivo de código (`franco-rocket-glow-main.zip`), que traz estrutura e migrações, **sem dados**. Nenhum dado real foi migrado além do catálogo já presente (15 produtos, 6 categorias, textos do site, banners, níveis e benefícios). Nada foi inventado.

## Mapa por entidade
| Entidade | Tabelas de destino | Na cópia hoje | Fonte necessária | Estado |
|---|---|---|---|---|
| Catálogo | `products`, `product_categories`, `product_images` | 15 / 6 | Já presente; conferido com o site oficial | Feito |
| Estoque digital | `inventory_batches`, `inventory_items` | Só o produto de teste #289 | Unidades de #213 (3), #214 (3), #223 (8), #228 (5) coladas pelo Franco em Admin › Estoque › Cadastrar lote | Bloqueado |
| BMs com gastos | `bm_stock`, `notion_sync_*` | 0 | Conexão do Notion ou cadastro manual | Bloqueado |
| Cupons | `coupons`, `coupon_product_rules` | 0 | Lista: código, tipo, valor, validade, limites, restrições | Bloqueado |
| Clientes | contas + `profiles`, `customer_identity` | 4 contas (equipe/teste) | Exportação de nome/e-mail; senhas nunca são migradas — cada cliente redefine pelo e-mail | Bloqueado |
| Pedidos e entregas | `orders`, `order_items`, `order_item_deliveries` | 7 de teste | Exportação autorizada do original | Bloqueado |
| Carteira e fidelidade | `wallet_ledger`, `loyalty_points_ledger` | vazio | Extrato por cliente, conciliado | Bloqueado |
| Suporte | `support_tickets`, `support_messages` | 0 | Exportação | Bloqueado |
| Avaliações/perguntas | `product_reviews`, `product_questions` | 0 | Exportação | Bloqueado |
| Parceiros/fornecedores | `partners`, `suppliers`, `supplier_profiles` | 2 / 0 | Exportação | Parcial |
| Conteúdo | `site_settings`, `home_hero_banners`, `faq_entries`, `customer_menu_items` | 63 / 4 / 4 / 10 | Já presente | Feito (textos fora da Home não comparados) |
| Analytics | `analytics_events` | 42 (só da cópia) | Não se migra; histórico anterior fica zerado | Decidido |

## Regras de qualquer importação
1. Conteúdo de entrega (logins, links, códigos) nunca passa pelo chat nem por arquivo anexado: entra só pela tela de lote, com análise prévia.
2. Simulação antes de gravar; lote com qualquer problema é recusado inteiro.
3. Segunda execução não duplica (impressão digital por unidade; chave de idempotência nos serviços).
4. Prévia e site publicado usam a mesma base: lote em Produção aparece na vitrine na hora — por isso cada importação real precisa de autorização do dono.
5. Depois de importar: conferir total por produto com o original e registrar aqui.

## Relatório de execução
| Data | Entidade | Exportado | Validado | Importado | Rejeitado | Observação |
|---|---|---|---|---|---|---|
| 18/12 | Estoque (teste) | — | 3 fictícias | 3 no #289 Sandbox | lotes duplicado/incompleto recusados | Só teste, fora da vitrine real |

## O que pedir ao responsável pelo original
- Contagem e unidades por produto (cadastradas por ele na tela).
- Lista de cupons ativos e regras.
- Acesso de leitura à base do Notion das BMs (link de configuração emitido pelo Super Admin).
- Se possível, exportação oficial do banco do projeto original (Mais › Banco de dados › Exportar dados, no projeto antigo) guardada em local privado.
