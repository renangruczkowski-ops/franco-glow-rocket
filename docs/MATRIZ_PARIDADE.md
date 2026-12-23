# Matriz de paridade

Atualizada em 19/12/2026. Estados: **OK** (existe e foi exercitado com evidência), **Tela OK** (abre igual ao observado; gravação não exercitada nesta rodada), **Bloqueado** (falta dado, chave ou autorização), **Diferença** (diverge do legado).

Responsáveis: Franco (Super Admin, dono dos dados e chaves), Renan (Admin, operação), Agente (código e testes).

| Módulo | Item | Estado | Evidência | O que falta / dono |
|---|---|---|---|---|
| Acesso | Visitante não entra em /admin, /dashboard, /checkout | OK | Navegação sem sessão → /login (18/12) | — |
| Acesso | Admin comum não abre Central de Logs | OK | Renan vê "Acesso restrito" | — |
| Acesso | Super Admin (Franco) | Bloqueado | Convite não aberto | Franco abrir o convite |
| Acesso | Tela de nova senha pelo link do e-mail | Tela OK | Publicada 17/12 | Renan confirmar com link real |
| Painel | Períodos, cards, alertas, APIs | Tela OK | Aberto sem erro; mostra zero/"Não configurado" | Dados reais |
| Painel/Financeiro | Mesmo cálculo de receita | OK | Testes de `finance-metrics` | — |
| Analytics / Comportamento | Períodos, CSV, filtros | Tela OK | Aberto sem erro; 42 eventos reais da cópia | — |
| Produtos | Lista, filtros, cadastro, categorias | OK (cadastro de teste) | #290 criado em Sandbox, oculto, editado e excluído na tela; 3 auditorias; base confirma zero restante | Categorias preservadas, sem criar as seis pendentes |
| Produtos | Visível × disponível para compra | OK | Regra no banco + testes de catálogo | — |
| Categorias | 6 citadas no roteiro e ausentes | Aguardando confirmação | Dono decidiu em 18/12 não criar sem comprovação | Nome, ordem e endereço reais de cada uma |
| BMs com Gastos | Admin (Estoque/Vendidos/Novo ativo) e vitrine | OK (cadastro de teste) | Rascunho invisível criado, editado e removido pela tela como Renan | Dados reais via Notion ou cadastro |
| Notion | Sincronização | Bloqueado | Sem conexão | Franco emitir o link de configuração |
| Estoque | Disputa da última unidade | OK | Teste Sandbox 18/12: 1 criado, 1 recusado | — |
| Estoque | Compra com estoque zerado recusada | OK | Teste Sandbox 18/12 | — |
| Estoque | Importação em lote com prévia | OK | Tela testada como Renan (grade e texto), publicada | — |
| Estoque | Lote duplicado, incompleto, ambiente errado | OK | Teste de serviço + tela | — |
| Estoque | Unidades reais de #213/#214/#223/#228 | Bloqueado | Estoque 0 | Franco cadastrar pela tela |
| Pedidos | Abas reais/Sandbox/todas, CSV | Tela OK | Aberto; 7 pedidos de teste | — |
| Checkout | Pagamento só pelo aviso autenticado do provedor | OK | Asaas Sandbox: entregue em ~9 s; sem token → 401 | — |
| Checkout | Aviso repetido não duplica entrega | OK | Teste Sandbox 18/12 | — |
| Checkout | Pix vencido devolve a unidade uma vez | OK | Teste Sandbox 18/12 | — |
| Checkout | Pix real (Sicoob/Asaas produção) | Bloqueado | Sem chaves de produção | Franco |
| Cupons | Regras (validade, limite, restrição, conta) | OK | Serviço 18/12; cupom inativo criado, editado e removido na tela 19/12, com opcionais vazios | Cadastro dos cupons reais: Franco |
| Financeiro | 9 abas | Parcial | Campanha, nível e premiação inativos criados, editados e apagados pela tela; opcionais corrigidos | Saldo e crédito não movimentados: livro imutável não permite limpeza completa |
| Financeiro | Crédito manual só com origem registrada | OK | Regra no banco (livro imutável) + testes | — |
| Cobranças PIX | Quem pode pagar; provedor | Tela OK | Aberto | — |
| Binance Pay | Configuração | Bloqueado | Não configurado | Franco |
| Proxy | Admin, página pública, Minhas proxies, teste | Tela OK | Abertos | Fornecedor desligado; homologação |
| SMS Brasil | 5 abas | Tela OK | Aberto; em preparação | Fornecedor não homologado |
| Clientes | Lista, Nova conta | Tela OK | Aberto | Contas reais: sem exportação |
| Suporte | Admin e cliente | OK | Atendimento privado do Renan aberto, respondido pelo Admin, lido e encerrado; mensagens/aviso/chamado removidos por IDs. Resposta rápida inativa criada/editada/removida | — |
| Parcerias | 4 abas | OK (parceiro de teste) | Parceiro rascunho criado, editado e apagado; listas opcionais vazias corrigidas | Fornecedores/solicitações/indicações não gravados |
| Banners Home | Carrossel de visitantes | OK | Banner inativo criado, editado e removido na tela; quatro banners reais preservados | — |
| Banners cliente | Tela própria | OK | Banner inativo criado, editado e removido na tela; zero remanescente | Artes reais: Franco |
| Visibilidade | Ordem, prévia, salvar | Tela OK | Nenhum controle público alterado nesta rodada | Teste real altera imediatamente o site; precisa de ambiente isolado ou autorização específica, fora de cadastros ocultos apagáveis |
| Avaliações e perguntas | Moderação | Tela OK | 0 pendentes | — |
| Destaques de Ofertas | Carrossel | Tela OK | Aberto | — |
| Integrações | APIs e Fornecedores | Tela OK | 6 APIs "não configurado" | Chaves: Franco |
| Configurações do site | 3 abas | Parcial | Horário de atendimento salvo pela tela com o mesmo texto; base confirmou valor preservado | Outros controles não alterados |
| Segurança | 6 abas | Tela OK | Aberto | Verificação em duas etapas do painel: desligada |
| Área do cliente | 15 itens do menu | Tela OK | Todos abrem | — |
| Público | Home, Loja, BMs | OK | Igual ao oficial em categorias, produtos, preços | Estoque de 4 produtos |
| Testes automáticos | Suíte do projeto | OK | 976 testes em 138 arquivos passaram após as correções (19/12 00:38 UTC) | — |

## Rodada de gravação autorizada — 19/12
- Dono autorizou registros [TESTE] ocultos e apagados ao final; auditoria preservada.
- Conferência por IDs confirma zero remanescente de produto, BM, banners, parceiros, cupom, campanha, nível, premiações, atendimento/mensagens/aviso e resposta rápida.
- Correções de código: campos opcionais não anulam defaults obrigatórios no cadastro genérico; marcação HTML da lista de BMs corrigida. Somente prévia, sem publicação autorizada nesta rodada.
- Categorias, catálogo real, estoques, endereços e ordenações públicas não alterados.

## Rodada de comparação pública — 23/12/2026 (somente leitura)
Fonte: páginas públicas do oficial renderizadas com Playwright (desktop 1440×900 e mobile 390×844). Evidência: `docs/paridade/oficial-publico-2026-12-23.json` e capturas em `docs/paridade/oficial-2026-12-23/`.

| Área | Resultado | Evidência |
|---|---|---|
| Rotas públicas (17 do oficial: início, loja, BMs com Gastos, mais vendidos, e-mail temporário, parcerias, proxy, login, cadastro, painel, ajuda, suporte, 8 produtos) | **OK**: todas têm rota na cópia | `routeTree.gen.ts` |
| Menu e rodapé (Loja, BMs com Gastos, Mais vendidos, E-mail Temporário, Proxy, Parcerias, Entrar, Criar conta, Início, Área do cliente, Atendimento, Ajuda, Comunidade) | **OK**: rótulos e link da comunidade conferem | `site-footer`, `site-header`, `platform-links.ts` |
| Catálogo público | **Diferença a verificar**: oficial mostra 12 produtos; a cópia registrava 14 visíveis | consulta A18 (precisa de banco) |
| Fidelidade visual — página estática `/email-temporario` (desktop 1440×900) | **OK no código**: tipografia, cores, hero, selo, campo, chips e botões idênticos (altura 1291 px vs 1287 px no oficial) | `docs/paridade/oficial-2026-12-23/email-temporario-desktop.jpg` × `docs/paridade/copia-local-2026-12-23/email-temporario-desktop.jpg` |
| Diferenças na captura local da cópia | **Causa do ambiente, não de código**: (1) logo vem do CDN de assets do Lovable (`/__l5e/assets-v1`), ausente localmente; (2) itens do menu Loja/Mais vendidos/Proxy/Parcerias/Instagram dependem de `section_visibility` no banco; (3) aviso "nenhum fornecedor de e-mail temporário configurado" = chave do provedor ausente | confirmar com a cópia publicada/banco |
| Páginas dependentes de dados (home completa, loja, produtos, BMs) | **Não verificado**: vazias sem banco (home 1014 px vs 3788 px no oficial); títulos `<title>` de todas as 9 páginas conferem com o oficial | `docs/paridade/oficial-publico-2026-12-23.json` |
| Painel `/admin` do oficial | **Não verificado**: exige sessão autorizada no navegador do desktop | — |

## Divergências intencionais (decisão de segurança; não "corrigir" sem decisão do dono)
| Página | Oficial (23/12/2026) | Cópia | Motivo | Evidência |
|---|---|---|---|---|
| `/cadastro` | Botão "Continuar com Google"; seletor Pessoa física/jurídica; campo CPF; sem aviso | Só usuário, celular, e-mail, senha; aviso "CPF será solicitado somente antes da compra"; sem Google nem PJ no cadastro | Pedido do dono: navegação e cadastro sem CPF, CPF só na compra; só Gmail/Outlook/iCloud; celular obrigatório; criação por e-mail+senha (`docs/security-hardening/README.md`, passo 3). PF/PJ continua em "Dados do responsável", exigido na compra | `oficial-2026-12-23/cadastro-desktop.jpg` × `copia-local-2026-12-23/cadastro-desktop.jpg` |
Layout, tipografia, cores e hero do cadastro são idênticos; o logo quebrado na captura local é o CDN de assets (ver acima). Reverter qualquer item exige decisão explícita do dono.
