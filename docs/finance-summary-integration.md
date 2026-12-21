# Somas financeiras no banco — integração pendente

Situação: o rascunho está em `docs/finance-summary-draft.sql` e **não foi aplicado**. O banco é o mesmo do preview e do site publicado. Os totais continuam calculados por `computeFinance`, em `src/lib/admin-finance.functions.ts`, que lê no máximo 1.000 linhas por consulta.

## Por que ainda não foi aplicado
- Criar a função altera o banco compartilhado com o site publicado, mesmo sendo somente leitura.
- É necessária a autorização explícita da proprietária ("pode aplicar") antes de qualquer migração.

## Requisitos antes de aplicar
1. Autorização explícita da proprietária, registrada na conversa.
2. Rascunho revisado, sem mudanças de regra:
   - **Receita:**
     - pedidos de produção (ambiente vazio conta como produção);
     - com `payment_status = confirmed`;
     - com status diferente de `cancelled`;
     - sem marca de teste (`test_purchase` booleano `true` ou `paid_with = sandbox_wallet`).
   - **Estornos:** lançamentos de produção do tipo `refund` ligados ao pedido; valor líquido nunca negativo.
   - **Carteira:** soma de todos os lançamentos de produção (posição atual).
   - **Pontos:**
     - em circulação: produção ou ambiente vazio;
     - do período: somente créditos positivos.
   - **Cupons:** regra atual mantida (contagem por data). A correção de cupons continua **pendente e separada**.
   - **Série diária:** agrupada por dia em UTC.
3. Permissões da função:
   - `SECURITY DEFINER`, com `search_path` fixo;
   - `REVOKE` de PUBLIC, anon e authenticated;
   - `GRANT EXECUTE` somente para service_role.
4. O servidor só chama a função depois de `admin(context, "finance:read")`. O Painel usa a variante silenciosa e devolve `allowed: false` sem valores.
5. Nenhum dado é inserido, alterado ou apagado pela migração.

## Passos
1. Aplicar o SQL do rascunho como migração. É só adição de função, sem tocar em tabelas.
2. Conferir no banco, por leitura, que a função existe e que anon e authenticated não podem executá-la.
3. Comparação somente leitura: rodar a função para 7, 30 e 90 dias e comparar com o cálculo atual. Hoje há menos de 1.000 linhas, então os valores devem ser idênticos. Se houver qualquer divergência, parar e não ligar a tela.
4. Ligar `computeFinance` à função:
   - substituir as leituras de pedidos, carteira, pontos e cupons pela chamada à função;
   - manter as contagens de níveis, benefícios e premiações como estão;
   - converter `series` para o formato atual (`{ day, valor }` em reais);
   - em caso de erro na função, lançar o erro "Não foi possível carregar os dados financeiros." (nunca mostrar zero).
5. Indicadores do Painel (`getAdminDashboard`): aplicar o mesmo tratamento à receita do período anterior, que hoje também está sujeita ao teto de 1.000 linhas.
6. Atualizar os testes (`finance-metrics.test.ts`) e o teste em banco descartável (mais de 1.000 registros fictícios, falha e acesso negado).
7. Conferir no navegador, no computador e no celular: períodos de 7, 30 e 90 dias, erro, acesso negado e "Tentar novamente".
8. Conferência autenticada com conta de teste autorizada: o Admin com permissão financeira vê os totais; um perfil sem permissão vê o aviso de acesso negado.
9. Não publicar sem pedido.

## Como desfazer
- **Primeiro:** reverter `computeFinance` para a leitura atual.
- **Depois, se necessário:** remover a função com uma nova migração.
- Nenhum dado é afetado.

## Já validado em banco descartável (dados fictícios)
- **Volume:** 1.800 pedidos (1.240 no período), 1.500 lançamentos de carteira, 1.300 de pontos e 1.100 cupons.
- **Totais:** todos idênticos às regras atuais; a série diária soma a receita.
- **Permissões:** anon e authenticated bloqueados; service_role executa.

## Ainda pendente
- Aplicação autorizada da função e todos os passos acima.
- Correção de cupons: contar só pedidos que entram na receita. Continua separada e em espera.
- Conferência autenticada do extrato paginado e da exportação completa.

## Conferência autenticada do extrato e da exportação — pendente

Verificação feita em 20/10/2026, somente por leitura:
- `qa_admin`, `qa_superadmin` e `qa_cliente` estão bloqueadas e banidas, sem nenhum papel administrativo.
- `qaobj013` e `qaobj013b` estão ativas, mas não têm papel administrativo e não foram autorizadas para este teste. Não servem para abrir o Financeiro.
- A única sessão disponível no ambiente é a da conta real da proprietária. Ela não foi usada.

### Requisitos para fazer a conferência
1. Uma conta de teste autorizada por escrito pela proprietária, com papel que tenha `finance:read`, e outra sem permissão financeira, para o caso de acesso negado.
2. Verificação em duas etapas configurada na conta de teste, se a regra de MFA do Admin estiver ativa.
3. Sessão criada para essa conta, sem expor senha, token ou cookie.
4. Extrato: somente leitura, que não grava auditoria. Conferir:
   - "Mostrando X–Y de N";
   - os botões Anterior e Próxima;
   - a contagem igual ao total no banco;
   - o celular e o computador.
5. Exportação: cada execução grava um registro de auditoria (`finance.wallet.export`) no banco compartilhado. Antes de exportar, é preciso:
   - autorização explícita para criar esse registro; ou
   - a mesma conferência feita em ambiente isolado com login e banco próprios.

   Conferir que o número de linhas é igual ao total de lançamentos.
6. Acesso negado: a conta sem permissão deve ver o aviso com cadeado, sem valores.
7. Não alterar saldo, permissões nem dados, e não publicar.

## Aplicado em 24/10/2026
- Função finance_summary_service aplicada (migrações 0040 e 0041), espelhando as regras atuais de finance-metrics/real-data.server, incluindo exclusão de contas de teste/equipe e de pedidos com produto de teste.
- Paridade conferida: função = cálculo atual (30d: receita 65300, 9 pagos, estornos 0, descontos 20500; 7d e 90d também conferidos).
- computeFinance ligado à função (src/lib/admin-finance.functions.ts); contagens de níveis/benefícios mantidas; erro nunca vira zero.
- Financeiro conferido no preview com Admin de teste (30 dias mostrando R$ 653,00).
- Pendente: correção separada de cupons por data e conferência autenticada do extrato/exportação.

## Extrato e exportação conferidos — 24/10, 14:44 UTC
- qa_admin existente, desbloqueada temporariamente com autorização específica e bloqueio restaurado ao final; papel Admin mantido.
- Extrato: 34 linhas, "Mostrando 1–34 de 34", página 1 de 1; Anterior e Próxima desabilitados corretamente.
- CSV: 34 registros, 2 de produção e 32 sandbox, igual à contagem do banco. O extrato/CSV contábil contém todos os ambientes identificados; não é a receita filtrada do Analytics.
- Uma auditoria finance.wallet.export confirmada no banco, às 14:44:40 UTC.
- Nenhum saldo, pedido ou estoque alterado, nenhuma cobrança ou publicação. Paginação com múltiplas páginas não exercitada com dados hospedados (há somente 34 registros).
