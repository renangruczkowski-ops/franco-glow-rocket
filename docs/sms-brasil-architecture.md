# SMS Brasil — arquitetura e limites

## Estrutura
- `/sms`: catálogo Brasil; `/sms/ativacoes`: histórico do dono; `/sms/ativacoes/$id`: número/código; `/admin/sms`: administração e QA explícito.
- `src/lib/sms-brasil/domain.ts`: preço em centavos, normalização validada, estados e margem.
- `grizzly.server.ts`: somente servidor, fetch com timeout, URL oficial fixa, país 73, erros sem URL/chave.
- `sms-brasil.functions.ts`: sessão existente, dono, RBAC/auditoria e consultas persistidas. Nunca uma segunda carteira.
- Tabelas aditivas isolam catálogo, ativações, dados internos, favoritos e eventos. Sem alterar tabelas existentes.

## Documentação consultada (11/10/2026)
- https://api.grizzlysms.com/docs/client/swagger.json — ações, parâmetros, ACCESS_NUMBER, getStatus, getBalance; schemas completos de catálogo não especificados.
- https://grizzlysms.com/docs-old — getNumberV2 e maxPrice; exemplo currency 840 contém inconsistência textual 870. Não confiar no exemplo para câmbio.
- https://grizzlysms.com/blog/important-update-all-grizzly-sms-prices-and-balances-are-switching-to-usd — mudança USD desde 01/09/2025.
- https://grizzlysms.com/docs/tables — referência país/serviço; confirmar Brasil 73 com getCountries autenticado antes de liberar venda.

## Falhar fechado
- Estado da credencial não comprovado neste relatório; nenhum valor lido, copiado ou alterado. Não confundir consulta de nomes com conexão autenticada.
- Compras e cancelamentos externos bloqueados incondicionalmente; não basta criar chave ou alterar configuração pública.
- RPC de reserva real NÃO aplicada: outros escritores da carteira não descontam reservas SMS. Uma reserva independente permitiria gasto concorrente; débito antecipado violaria a ordem de debitar só após aquisição. Precisa integração atômica de reservas compartilhadas em todos os escritores, com aprovação de alteração financeira sensível.
- Nenhum reembolso SMS real implementado: política/timing oficiais e nova origem privada de crédito exigem validação/aprovação. Não usar admin_adjust_wallet como estorno automático nem enfraquecer guardas.
- USD→BRL e custo máximo configuráveis somente Admin financeiro com auditoria, vazios por padrão; nunca cotação inventada. Preço público permanece R$1.
- Catálogo exige verificação privada de país/contrato e lista permitida. A sincronização está bloqueada enquanto os schemas e a moeda não forem confirmados; os parsers locais são candidatos de QA, não contratos oficiais comprovados. Sem estoque fictício na vitrine.
- Timeout de aquisição é indeterminado, jamais falha definitiva liberando saldo nem nova aquisição automática. Recuperação deve conciliar a mesma referência antes de retomada.
- Prazo de 20 minutos não usado: não há prova oficial inequívoca de duração/fuso; countdown só com expires_at comprovado.
- Cancelamento não implica estorno. Recebimento/status cancelado não credita carteira.
- QA visual é exclusivamente Admin, marcado demonstração e em memória; testes locais de domínio/HTTP e PostgreSQL isolado, sem saldo ou ativações hospedadas.
- Releitura de ativações persistidas exige dono e ambiente. Atualização real de estados está bloqueada até operação atômica de estado/evento/notificação; não há polling automático ativo nem promessa de recebimento real.
- Ajustes comerciais escrevem apenas a linha de configurações com intenção auditada e invalidam a verificação do catálogo; nenhuma atualização em massa de serviços. Relatórios Admin mostram explicitamente limites e não confundem amostra com totais.

## Retomada
Validar contratos autenticados de país/catálogo, margem/cotação, protocolo de cancelamento/reembolso e reservas financeiras compartilhadas. Depois implementar aquisição com claim anterior ao fornecedor, referência idempotente e conciliação sem repetir POST/getNumber. Publicação e gastos permanecem separados da preparação.