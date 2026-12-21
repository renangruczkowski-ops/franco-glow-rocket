# Auditoria do legado × cópia (Franco Glow Rocket)

Data: 18/12/2026 (noite, horário de Brasília). Fonte do legado: roteiro "Prompt Mestre — Reconstrução integral" (levantamento em tela do painel original, só leitura) e o site público https://francocontingencia.com. Fonte da cópia: código deste projeto (importado do arquivo `franco-rocket-glow-main.zip`), banco do Lovable Cloud e navegação real na prévia.

Legenda: **Observado** = visto na tela do original segundo o roteiro. **Conferido** = aberto na cópia nesta auditoria. **Não verificado** = depende de acesso, credencial ou dado que a cópia não tem.

## Como a conferência foi feita
- Painel: cada uma das 25 entradas do menu foi aberta com a conta Admin do Renan (somente leitura; nenhum botão de gravação acionado). Registrados: título, abas, botões e erros de tela.
- Área do cliente: 14 páginas abertas com a mesma conta.
- Público: Home, Loja, BMs com Gastos, Mais vendidos, E-mail temporário, Proxy, Parcerias, Mentorias, Ferramentas, Venda conosco, Checkout e um produto, com e sem sessão.
- Visitante: `/admin`, `/admin/estoque`, `/dashboard`, `/dashboard/carteira` e `/checkout` redirecionam para `/login`.
- Home e Loja do site oficial comparadas com a cópia (categorias, contagens e produtos).

## Rotas do painel (legado → cópia)
| # | Entrada do menu (observado) | Rota na cópia | Abas/controles conferidos | Situação |
|---|---|---|---|---|
| 1 | Painel | `/admin` | 7/30/90 dias; Evolução; Financeiro e fidelidade; Alertas; Base cadastrada; APIs | Conferido |
| 2 | Analytics | `/admin/analytics` | 7d/30d/90d, CSV | Conferido |
| 3 | Comportamento dos visitantes | `/admin/comportamento` | Hoje / 7 / 30 dias | Conferido |
| 4 | Produtos e categorias | `/admin/produtos` | Abas Produtos e Categorias; Cadastrar produto; paginação | Conferido |
| 5 | BMs com Gastos | `/admin/bms` | Abas Estoque e Vendidos com contador; Novo ativo | Conferido (0 ativos) |
| 6 | Ver vitrine BMs | `/bms-com-gastos` | Vitrine pública | Conferido (vazia, igual ao oficial hoje) |
| 7 | Sincronização Notion | `/admin/notion` | Regras e Webhook do Notion | Conferido; conexão não configurada |
| 8 | Estoque | `/admin/estoque` | Comprar e ligar; Atualizar estoque; PIX só Sicoob: desligado; Cadastrar lote de estoque | Conferido (botão de lote é acréscimo aprovado pelo dono) |
| 9 | Pedidos | `/admin/pedidos` | Compras reais / Testes (Sandbox) / Todas; Exportar CSV | Conferido |
| 10 | Proxy | `/admin/proxy` | Planos, finalidades, pedidos | Conferido; fornecedor desligado |
| 11 | SMS Brasil | `/admin/sms` | Ativações, Relatórios, Configurações, Registros, Demonstração QA; Atualizar; Exportar | Conferido; em preparação |
| 12 | Clientes | `/admin/clientes` | Busca; Nova conta | Conferido |
| 13 | Suporte | `/admin/suporte` | Filtros; Nova resposta | Conferido (corrigido aviso de montagem da tela) |
| 14 | Financeiro | `/admin/financeiro` | 9 abas: Visão geral, Recargas em análise, Carteira, Cupons, Campanhas de bônus, Níveis, Benefícios, Premiações, Pagamentos | Conferido |
| 15 | Cobranças PIX | `/admin/cobrancas-pix` | Ligado para todos / Só Admin / Desligado; Sicoob / Asaas; Preparação controlada Asaas | Conferido |
| 16 | Binance Pay (USDT) | `/admin/binance` | Cotação, Salvar, Testar conexão | Conferido; não configurado |
| 17 | Parcerias e afiliados | `/admin/parcerias` | Parceiros, Fornecedores, Solicitações, Indicações; Adicionar | Conferido |
| 18 | Banners da Home (visitantes) | `/admin/banners-home` | Novo banner | Conferido (4 banners) |
| 19 | Banners do cliente logado | `/admin/conteudo` | Novo banner | Conferido (0 banners) |
| 20 | Visibilidade das seções | `/admin/visibilidade` | Ordem da Home; Ver prévia; Cancelar; Salvar e aplicar; Conferir (Proxy) | Conferido |
| 21 | Avaliações e perguntas | `/admin/avaliacoes` | Perguntas e Avaliações com pendentes | Conferido |
| 22 | Destaques de Ofertas | `/admin/aparencia-ofertas` | Configurações do carrossel | Conferido |
| 23 | Integrações | `/admin/integracoes` | APIs e Fornecedores | Conferido; 6 APIs "não configurado" |
| 24 | Configurações do site | `/admin/configuracoes` | Textos e links, Menu do cliente, Sistema | Conferido |
| 25 | Controle de administradores / Segurança e logs | `/admin/seguranca` | Alertas e ataque, Panorama, Administradores, Permissões, Logs administrativos, Atividades de conta | Conferido |
| extra | Central de Logs | `/admin/logs` | Só Super Admin | Renan (Admin) vê "Acesso restrito", como previsto |

Outras rotas internas que existem no código e não estão no menu observado: `/admin/asaas-sandbox`, `/admin/controle-interno`, `/admin/estoque-bms`, `/admin/webhooks`, `/admin/previa-retirada`, `/admin/visualizar/$userId`, `/admin/cms`, `/admin/home`, `/admin/conteudos`, `/admin/categorias`. Não foram comparadas com o original (não constam do levantamento).

## Área do cliente (observado → cópia)
Todos os 15 itens do menu observado existem e abrem: Início `/`, Painel `/dashboard`, Central de ativos `/dashboard/ativos`, Meus pedidos `/dashboard/pedidos`, Favoritos, Carteira, Mensagens/Suporte, Meu perfil, Configurações, Segurança, Ajuda (as 4 perguntas observadas), Minhas mentorias, Indique e Ganhe, Minhas proxies `/dashboard/proxy` (8 filtros observados) e Teste de proxy `/dashboard/proxy/teste`. Atalhos Comprar proxy e saldo presentes no topo.

## Público
- Home: mesmas 6 categorias e contagens do oficial (Ferramentas/Automação 3, Facebook BM 8, Facebook Perfil 2, Instagram 0, Google Ads 1, Páginas antigas 0) e mesma lista de mais vendidos.
- Loja: 14 produtos visíveis nos dois sites; preços e botões iguais (conferência de 18/12).
- BMs com Gastos: "Nenhum ativo encontrado" nos dois.

## Diferenças encontradas
| Item | Legado | Cópia | Tratamento |
|---|---|---|---|
| Estoque de #213, #214, #223, #228 | 3, 3, 8, 5 | 0 | Bloqueado: depende do Franco cadastrar as unidades na tela de lote (nunca pelo chat) |
| Categorias TikTok Ads, TikTok Shop, WhatsApp API, Proxies, Gmail, Outlook | Citadas no painel | Não existem; também não aparecem no site oficial público | Aguardando confirmação (decisão do dono em 18/12: não criar antes de comprovadas; a tela Produtos e categorias › Nova categoria já permite cadastrá-las depois) |
| Cupons | Existem no original (quantidade não informada) | 0 | Bloqueado: sem exportação |
| BMs com gastos / vendidos | Histórico no original | 0 | Bloqueado: sem exportação nem Notion conectado |
| Clientes, pedidos, carteiras, chamados, avaliações | Reais | Só 4 contas e 7 pedidos de teste | Bloqueado: sem exportação; ver MIGRACAO.md |
| Integrações (Sicoob, Asaas produção, Binance, Notion, ProxyBR, SMS, Gmail) | Algumas ativas | Só Asaas Sandbox tem chave | Bloqueado: o dono cadastra as chaves em Configurações do projeto › Segredos |
| Botão "Cadastrar lote de estoque" | Não existia | Existe | Acréscimo aprovado e publicado em 18/12 |

## Não verificado
- Comportamento dos botões de gravação de cada módulo dentro do original (o levantamento foi só leitura).
- Telas do original com outros papéis (gestor de catálogo, financeiro etc.).
- Central de Logs e ações exclusivas de Super Admin na cópia: a conta do Franco ainda não foi confirmada.
- Qualquer integração real em produção.
